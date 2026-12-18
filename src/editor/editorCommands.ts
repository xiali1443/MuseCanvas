import type {Asset,Command,Easing,Keyframe,KeyframeTrack,Layer,ParamValue,Project,PropertyRef,TextLayer,Transform,TransformKey,ValidationContext} from '../contracts'
import {LIMITS, sampleKeyframes, TRANSFORM_KEYS} from '../contracts'
import {baseLayer,newId,stageTransform} from './projectModel'

export type Point={x:number;y:number}
export const sameTarget=(a:PropertyRef,b:PropertyRef)=>a.layerId===b.layerId&&a.area===b.area&&a.key===b.key
export const trackFor=(p:Project,target:PropertyRef)=>p.tracks.find(t=>sameTarget(t.target,target))
export const quantizeTime=(time:number,duration:number)=>Math.max(0,Math.min(Math.floor(duration*1000+1e-8),Math.round(time*1000)))/1000
export const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v))
export const layerOf=(p:Project,id:string)=>p.layers.find(l=>l.id===id)
export function makeImageLayer(p:Project,a:Asset):Layer{
 const w=a.width??p.canvas.width,h=a.height??p.canvas.height,scale=Math.min(p.canvas.width*.65/w,p.canvas.height*.65/h,1)
 return {...baseLayer(p,newId('image'),a.name.slice(0,100)),kind:'image',assetId:a.id,fit:'contain',transform:{...stageTransform(p.canvas),width:w*scale,height:h*scale}}
}
export function makeTextLayer(p:Project):TextLayer{
 const name='新建文字',fontSize=Math.round(Math.min(p.canvas.width,p.canvas.height)*.065)
 return {...baseLayer(p,newId('text'),name),kind:'text',text:'让声音有自己的形状',fontFamily:'sans',fontSize,fontWeight:600,letterSpacing:0,color:'#f2eeee',align:'center',stroke:'#18171b',strokeWidth:0,shadowColor:'#18171b',shadowBlur:6,transform:{x:p.canvas.width/2,y:p.canvas.height*.7,width:p.canvas.width*.75,height:Math.min(p.canvas.height*.3,fontSize*3),rotation:0,opacity:1}}
}
export function duplicateCommands(p:Project,id:string):{ops:Command[];id:string}{
 const l=layerOf(p,id);if(!l||l.kind==='scene'||l.locked)throw new Error('仅可复制未锁定的非场景层。')
 const cloneId=newId(l.kind),layer:Layer={...l,id:cloneId,name:l.name.slice(0,97)+' 副本',locked:false}
 const ops:Command[]=[{op:'addLayer',layer,index:p.layers.findIndex(a=>a.id===id)+1}]
 for(const t of p.tracks.filter(t=>t.target.layerId===id)){
  const trackId=newId('track'),target={...t.target,layerId:cloneId}
  for(const f of t.frames)ops.push({op:'upsertKeyframe',trackId,target,frame:{...f,id:newId('frame')}})
 }
 for(const m of p.audioMappings.filter(m=>m.target.layerId===id))ops.push({op:'putMapping',mapping:{...m,id:newId('mapping'),target:{...m.target,layerId:cloneId}}})
 if(ops.length>LIMITS.operations)throw new Error('复制层的动画关键帧太多，超过单次原子事务上限。原图层未改变。')
 return {ops,id:cloneId}
}
export function authoredValue(p:Project,target:PropertyRef,time:number,c:ValidationContext):ParamValue|undefined{
 const l=layerOf(p,target.layerId);if(!l)return
 const key=target.key,t=trackFor(p,target),sample=t?sampleKeyframes(t.frames,time):undefined
 if(sample!==undefined)return sample
 if(target.area==='transform')return l.transform[target.key]
 if(target.area==='param'&&(l.kind==='effect'||l.kind==='scene'))return l.params[key]??c.registry[l.kind==='scene'?l.templateId:l.effectId][key]?.default
 if(target.area==='text'&&l.kind==='text')return l[target.key]
}
export function targetIsAnimatable(p:Project,target:PropertyRef,c:ValidationContext){
 const l=layerOf(p,target.layerId);if(!l||l.locked)return false
 if(target.area==='transform')return true
 if(target.area==='text')return l.kind==='text'
 if(l.kind!=='scene'&&l.kind!=='effect')return false
 return c.registry[l.kind==='scene'?l.templateId:l.effectId][target.key]?.animatable===true
}
export function addKeyCommand(p:Project,target:PropertyRef,time:number,c:ValidationContext,value?:ParamValue):Command{
 if(!targetIsAnimatable(p,target,c))throw new Error('该属性无法添加关键帧。')
 const at=quantizeTime(time,p.duration),track=trackFor(p,target),old=track?.frames.find(f=>f.time===at),v=value??authoredValue(p,target,at,c)
 if(v===undefined)throw new Error('该属性不可读取。')
 return {op:'upsertKeyframe',trackId:track?.id??newId('track'),target,frame:{id:old?.id??newId('frame'),time:at,value:v,easing:old?.easing??(typeof v==='boolean'?'hold':'linear')}}
}
export function moveKeyCommand(p:Project,track:KeyframeTrack,frame:Keyframe,time:number):Command{
 const at=quantizeTime(time,p.duration)
 if(track.frames.some(f=>f.id!==frame.id&&f.time===at))throw new Error('目标时间已经存在关键帧。')
 return {op:'upsertKeyframe',trackId:track.id,target:track.target,frame:{...frame,time:at}}
}
export function editKeyCommand(track:KeyframeTrack,frame:Keyframe,change:Partial<Pick<Keyframe,'easing'|'value'>>):Command{
 return {op:'upsertKeyframe',trackId:track.id,target:track.target,frame:{...frame,...change}}
}
/** Existing track edits author a frame at the current playhead instead of changing an ignored base value. */
export function propertyCommands(p:Project,target:PropertyRef,value:ParamValue,time:number,c:ValidationContext):Command[]{
 if(trackFor(p,target))return [addKeyCommand(p,target,time,c,value)]
 const l=layerOf(p,target.layerId);if(!l)throw new Error('图层已不存在。')
 if(target.area==='transform')return [{op:'updateLayer',layerId:l.id,patch:{transform:{...l.transform,[target.key]:value}}}] as Command[]
 if(target.area==='param')return [{op:'setParam',layerId:l.id,key:target.key,value}]
 return [{op:'updateText',layerId:l.id,patch:{[target.key]:value}}] as Command[]
}
export function authoredTransform(p:Project,l:Layer,time:number,c:ValidationContext):Transform{
 return Object.fromEntries(TRANSFORM_KEYS.map(key=>[key,authoredValue(p,{layerId:l.id,area:'transform',key},time,c)??l.transform[key]])) as unknown as Transform
}
export function boundedTransform(p:Project,t:Transform):Transform{
 const max=4*Math.max(p.canvas.width,p.canvas.height),r=(n:number)=>Math.round(n*1000)/1000
 return {x:r(clamp(t.x,-max,max)),y:r(clamp(t.y,-max,max)),width:r(clamp(t.width,.001,max)),height:r(clamp(t.height,.001,max)),rotation:r(clamp(t.rotation,-3600,3600)),opacity:r(clamp(t.opacity,0,1))}
}
export function transformCommands(p:Project,changes:ReadonlyMap<string,Partial<Transform>>,time:number,c:ValidationContext):Command[]{
 const result:Command[]=[]
 for(const [id,patch] of changes){
  const l=layerOf(p,id);if(!l||l.locked)throw new Error('所选图层已锁定或不存在。')
  const baseline=authoredTransform(p,l,time,c),next=boundedTransform(p,{...baseline,...patch}),basePatch:Partial<Record<TransformKey,number>>={}
  for(const key of TRANSFORM_KEYS){
   if(!(key in patch)||Math.abs(next[key]-baseline[key])<.0005)continue
   const target={area:'transform' as const,key,layerId:id}
   if(trackFor(p,target))result.push(addKeyCommand(p,target,time,c,next[key]))
   else basePatch[key]=next[key]
  }
  if(Object.keys(basePatch).length)result.push({op:'updateLayer',layerId:id,patch:{transform:{...l.transform,...basePatch}}})
 }
 if(result.length>LIMITS.operations)throw new Error('本次变换涉及太多动画属性，未作修改。')
 return result
}
export function reorderIndex(p:Project,id:string,delta:number){
 const from=p.layers.findIndex(l=>l.id===id),l=p.layers[from]
 if(!l||l.kind==='scene'||l.locked)return undefined
 return clamp(from+delta,p.layers[0]?.kind==='scene'?1:0,p.layers.length-1)
}
export function rotatePoint(p:Point,deg:number):Point{const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return {x:p.x*c-p.y*s,y:p.x*s+p.y*c}}
export function hitTest(t:Transform,point:Point){const q=rotatePoint({x:point.x-t.x,y:point.y-t.y},-t.rotation);return Math.abs(q.x)<=t.width/2&&Math.abs(q.y)<=t.height/2}
export function corners(t:Transform):Point[]{return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sy])=>{const q=rotatePoint({x:sx!*t.width/2,y:sy!*t.height/2},t.rotation);return{x:t.x+q.x,y:t.y+q.y}})}
export function bounds(ts:readonly Transform[]){const points=ts.flatMap(corners);return {left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),bottom:Math.max(...points.map(p=>p.y))}}
export type Corner='nw'|'ne'|'se'|'sw'
export const cornerSign:Record<Corner,Point>={nw:{x:-1,y:-1},ne:{x:1,y:-1},se:{x:1,y:1},sw:{x:-1,y:1}}
/** Corner resize about fixed opposite corner in rotated local space. */
export function resizeFromCorner(t:Transform,delta:Point,corner:Corner,keepAspect:boolean):Transform{
 const sign=cornerSign[corner],q=rotatePoint(delta,-t.rotation)
 let w=Math.max(2,t.width+q.x*sign.x),h=Math.max(2,t.height+q.y*sign.y)
 if(keepAspect){const k=Math.max(2/Math.min(t.width,t.height),Math.abs(w/t.width-1)>=Math.abs(h/t.height-1)?w/t.width:h/t.height);w=t.width*k;h=t.height*k}
 const center=rotatePoint({x:(w-t.width)*sign.x/2,y:(h-t.height)*sign.y/2},t.rotation)
 return {...t,x:t.x+center.x,y:t.y+center.y,width:w,height:h}
}
export function angleDelta(center:Point,from:Point,to:Point){
 const a=Math.atan2(from.y-center.y,from.x-center.x),b=Math.atan2(to.y-center.y,to.x-center.x)
 return ((b-a)*180/Math.PI+540)%360-180
}
export function snapDelta(ts:readonly Transform[],raw:Point,stage:{width:number;height:number},threshold:number,other:readonly Transform[]=[]){
 const b=bounds(ts),x=[b.left,(b.left+b.right)/2,b.right],y=[b.top,(b.top+b.bottom)/2,b.bottom]
 const tx=[0,stage.width/2,stage.width],ty=[0,stage.height/2,stage.height]
 for(const t of other){const z=bounds([t]);tx.push(z.left,t.x,z.right);ty.push(z.top,t.y,z.bottom)}
 function candidate(from:number[],to:number[],d:number){let best=threshold,shift=0,guide:number|null=null;for(const a of from)for(const b of to){const diff=b-(a+d);if(Math.abs(diff)<best){best=Math.abs(diff);shift=diff;guide=b}}return {delta:d+shift,guide}}
 const sx=candidate(x,tx,raw.x),sy=candidate(y,ty,raw.y)
 return {delta:{x:sx.delta,y:sy.delta},guideX:sx.guide,guideY:sy.guide}
}
export type Align='left'|'center-x'|'right'|'top'|'center-y'|'bottom'
export function alignTransforms(ts:ReadonlyMap<string,Transform>,stage:{width:number;height:number},which:Align):Map<string,Partial<Transform>>{
 const all=Array.from(ts.values()),multi=all.length>1,group=multi?bounds(all):{left:0,right:stage.width,top:0,bottom:stage.height}
 return new Map(Array.from(ts,([id,t])=>{const b=bounds([t]);let d=0;switch(which){case'left':d=group.left-b.left;break;case'center-x':d=(group.left+group.right-b.left-b.right)/2;break;case'right':d=group.right-b.right;break;case'top':d=group.top-b.top;break;case'center-y':d=(group.top+group.bottom-b.top-b.bottom)/2;break;case'bottom':d=group.bottom-b.bottom;break}return [id,which==='left'||which==='right'||which==='center-x'?{x:t.x+d}:{y:t.y+d}]}))
}
export const easingLabels:Record<Easing,string>={hold:'保持',linear:'线性','ease-in':'缓入','ease-out':'缓出','ease-in-out':'缓入缓出'}
export const transformLabels:Record<TransformKey,string>={x:'位置 X',y:'位置 Y',width:'宽度',height:'高度',rotation:'旋转',opacity:'不透明度'}
export function targetLabel(p:Project,target:PropertyRef,c:ValidationContext){
 if(target.area==='transform')return transformLabels[target.key]
 if(target.area==='text')return ({fontSize:'字号',letterSpacing:'字距',strokeWidth:'描边',shadowBlur:'阴影',color:'颜色',stroke:'描边颜色',shadowColor:'阴影颜色'})[target.key]
 const l=layerOf(p,target.layerId);return l&&(l.kind==='scene'||l.kind==='effect')?c.registry[l.kind==='scene'?l.templateId:l.effectId][target.key]?.label??target.key:target.key
}
