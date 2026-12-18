// Isolated v0.1 technical probe — NOT the production Project contract.
// All coordinates refer to the design artboard, not CSS/device pixels.
export type Point = { x:number; y:number }
export type Bounds = { left:number; top:number; right:number; bottom:number }
export type Property = 'x'|'y'|'width'|'height'|'rotation'|'opacity'
export type Ease = 'linear'|'in-out'
export interface Key { id:string; property:Property; time:number; value:number; ease:Ease }
export interface Layer {
  id:string; name:string; kind:'shape'|'text'|'image'; fill:string; text?:string
  x:number; y:number; width:number; height:number; rotation:number; opacity:number
  hidden:boolean; locked:boolean; keys:Key[]
}
export interface Project { width:number; height:number; duration:number; layers:Layer[] }
export type Command =
  | {kind:'patch'; id:string; patch:Partial<Pick<Layer,'x'|'y'|'width'|'height'|'rotation'|'opacity'|'hidden'|'locked'|'name'|'fill'|'text'>> }
  | {kind:'add'; layer:Layer}
  | {kind:'duplicate'; id:string; newId:string}
  | {kind:'remove'; ids:string[]}
  | {kind:'order'; id:string; index:number}
  | {kind:'key-add'; layerId:string; key:Key}
  | {kind:'key-move'; layerId:string; keyId:string; time:number}
  | {kind:'key-remove'; layerId:string; keyId:string}

const clone = <T>(v:T):T => structuredClone(v)
const clamp = (x:number,a:number,b:number) => Math.max(a,Math.min(b,x))
const roundTime = (n:number) => Math.round(n*1000)/1000
const finite = (n:number) => Number.isFinite(n)
const ensure: (ok:unknown,message:string) => asserts ok = (ok,message) => {if(!ok) throw new Error(message)}
const properties:Property[]=['x','y','width','height','rotation','opacity']
const equals=(a:Project,b:Project) => JSON.stringify(a)===JSON.stringify(b)
function valueFor(p:Property,v:number) {
  ensure(finite(v),'Non-finite value')
  if(p==='opacity')return clamp(v,0,1)
  if(p==='width'||p==='height')return clamp(v,8,100000)
  if(p==='rotation')return ((v+180)%360+360)%360-180
  return clamp(v,-100000,100000)
}
function getLayer(p:Project,id:string):Layer {const l=p.layers.find(l=>l.id===id);ensure(l,'Unknown layer');return l}
function checkLayer(p:Project,l:Layer) {
  ensure(l.id&&l.id.length<=128,'Invalid layer ID')
  ensure(l.name.trim()&&l.name.length<=128,'Invalid layer name')
  ensure(/^#[a-fA-F0-9]{6}$/.test(l.fill),'Invalid fill')
  ensure(l.kind==='shape'||l.kind==='text'||l.kind==='image','Invalid kind')
  ensure(typeof l.hidden==='boolean' && typeof l.locked==='boolean','Invalid flags')
  if(l.text!==undefined)ensure(typeof l.text==='string' && l.text.length<=10000,'Invalid text')
  for(const k of properties) {ensure(valueFor(k,l[k])===l[k],'Property outside bounds: '+k)}
  const ids=new Set<string>(), times=new Set<string>()
  for(const key of l.keys) {
    ensure(key.id && !ids.has(key.id),'Duplicate key ID');ids.add(key.id)
    ensure(properties.includes(key.property),'Unsupported key property')
    ensure(key.ease==='linear'||key.ease==='in-out','Unsupported interpolation')
    ensure(finite(key.time)&&key.time>=0&&key.time<=p.duration,'Key outside duration')
    ensure(valueFor(key.property,key.value)===key.value,'Invalid key value')
    const t=key.property+':'+roundTime(key.time)
    ensure(!times.has(t),'Duplicate time for same property');times.add(t)
  }
}
export function validate(p:Project) {
  ensure(finite(p.width)&&finite(p.height)&&p.width>0&&p.height>0,'Invalid artboard')
  ensure(finite(p.duration)&&p.duration>0&&p.duration<=3600,'Invalid duration')
  const ids=new Set()
  for(const l of p.layers) {ensure(!ids.has(l.id),'Duplicate layer ID');ids.add(l.id);checkLayer(p,l)}
}
export function reduce(p:Project,cmds:Command[]):Project {
  const q=clone(p)
  for(const cmd of cmds) {
    if(cmd.kind==='add') q.layers.push(clone(cmd.layer))
    else if(cmd.kind==='patch') {
      const l=getLayer(q,cmd.id)
      // A lock is UI editing protection: toggling visible/locked/name is always allowed.
      const allowed=['hidden','locked','name']
      for(const key of Object.keys(cmd.patch)) {
        ensure(allowed.includes(key)||properties.includes(key as Property)||key==='fill'||key==='text','Non-whitelisted patch')
        ensure(!l.locked||allowed.includes(key),'Layer locked')
        const k=key as keyof typeof cmd.patch
        if(properties.includes(key as Property)) l[key as Property]=valueFor(key as Property,cmd.patch[k] as number)
        else (l as unknown as Record<string,unknown>)[key]=cmd.patch[k]
      }
    } else if(cmd.kind==='duplicate') {
      const l=getLayer(q,cmd.id); ensure(!l.locked,'Layer locked')
      const next=clone(l); next.id=cmd.newId;next.name=(l.name+' 副本').slice(0,128)
      next.x=clamp(l.x+16,-100000,100000);next.y=clamp(l.y+16,-100000,100000)
      q.layers.splice(q.layers.indexOf(l)+1,0,next)
    } else if(cmd.kind==='remove') {
      for(const id of cmd.ids)ensure(!getLayer(q,id).locked,'Layer locked')
      q.layers=q.layers.filter(l=>!cmd.ids.includes(l.id))
    } else if(cmd.kind==='order') {
      const l=getLayer(q,cmd.id);ensure(!l.locked,'Layer locked')
      ensure(Number.isInteger(cmd.index)&&cmd.index>=0&&cmd.index<q.layers.length,'Invalid index')
      q.layers.splice(q.layers.indexOf(l),1);q.layers.splice(cmd.index,0,l)
    } else {
      const l=getLayer(q,cmd.layerId);ensure(!l.locked,'Layer locked')
      if(cmd.kind==='key-add')l.keys.push({...cmd.key,time:roundTime(cmd.key.time)})
      else {
        const key=l.keys.find(k=>k.id===cmd.keyId);ensure(key,'Unknown key ID')
        if(cmd.kind==='key-move')key.time=roundTime(cmd.time)
        else if(cmd.kind==='key-remove')l.keys=l.keys.filter(k=>k!==key)
      }
      l.keys.sort((a,b)=>a.time-b.time||a.property.localeCompare(b.property)||a.id.localeCompare(b.id))
    }
  }
  validate(q);return q
}

export class History {
  private current:Project
  private before:Project[]=[]
  private after:Project[]=[]
  private base:Project|null=null
  private previewed:Project|null=null
  readonly limit:number
  revision=0
  constructor(project:Project,limit=80) {
    validate(project);ensure(Number.isInteger(limit)&&limit>0,'Invalid limit')
    this.current=clone(project);this.limit=limit
  }
  get state() {return clone(this.previewed??this.current)}
  get committed() {return clone(this.current)}
  get canUndo(){return this.before.length>0}
  get canRedo(){return this.after.length>0}
  get undoDepth(){return this.before.length}
  get activeTransaction(){return this.base!==null}
  commit(cmds:Command[]) {
    ensure(!this.base,'A preview transaction is active')
    return this.accept(reduce(this.current,cmds))
  }
  begin(){ensure(!this.base,'Preview already active');this.base=clone(this.current);this.previewed=clone(this.current)}
  preview(cmds:Command[]){
    ensure(this.base,'No active preview');this.previewed=reduce(this.base,cmds)
  }
  finish(){ensure(this.base&&this.previewed,'No active preview')
    const next=this.previewed;this.base=null;this.previewed=null;return this.accept(next)}
  cancel(){this.base=null;this.previewed=null}
  undo(){this.cancel(); const prev=this.before.pop();if(!prev)return false
    this.after.push(this.current);this.current=prev;this.revision++;return true}
  redo(){this.cancel();const next=this.after.pop();if(!next)return false
    this.before.push(this.current);this.current=next;this.revision++;return true}
  private accept(next:Project) {
    if(equals(this.current,next))return false
    this.before.push(this.current);if(this.before.length>this.limit)this.before.shift()
    this.after=[];this.current=next;this.revision++;return true
  }
}

export function atTime(l:Layer,time:number):Layer {
  const q=clone(l)
  for(const prop of properties) {
    const keys=l.keys.filter(k=>k.property===prop).sort((a,b)=>a.time-b.time)
    if(!keys.length)continue
    const first=keys[0],last=keys.at(-1)!
    if(time<=first.time){q[prop]=first.value;continue}
    if(time>=last.time){q[prop]=last.value;continue}
    const b=keys.find(k=>k.time>=time)!
    const a=keys[keys.indexOf(b)-1]
    let t=(time-a.time)/(b.time-a.time)
    if(a.ease==='in-out')t=t*t*(3-2*t)
    if(prop==='rotation') {
      const delta=valueFor('rotation',b.value-a.value)
      q[prop]=valueFor(prop,a.value+delta*t)
    } else q[prop]=a.value+(b.value-a.value)*t
  }return q
}

// Artboard viewport matrix is independent of CSS and DPR.
export interface Viewport { left:number; top:number; scale:number }
export function screenToArt(v:Viewport,p:Point):Point {ensure(finite(v.scale)&&v.scale>0,'Invalid zoom');return {x:(p.x-v.left)/v.scale,y:(p.y-v.top)/v.scale}}
export function artToScreen(v:Viewport,p:Point):Point {ensure(finite(v.scale)&&v.scale>0,'Invalid zoom');return {x:v.left+p.x*v.scale,y:v.top+p.y*v.scale}}
export function layerCorners(l:Layer):Point[] {
  const rad=l.rotation*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad)
  return [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,y])=>({x:l.x+c*x*l.width-s*y*l.height,y:l.y+s*x*l.width+c*y*l.height}))
}
export function layerBounds(l:Layer):Bounds {
  const p=layerCorners(l)
  return {left:Math.min(...p.map(c=>c.x)),right:Math.max(...p.map(c=>c.x)),top:Math.min(...p.map(c=>c.y)),bottom:Math.max(...p.map(c=>c.y))}
}
export function combinedBounds(layers:Layer[]):Bounds {
  ensure(layers.length,'Empty selection')
  const a=layers.map(layerBounds)
  return {left:Math.min(...a.map(c=>c.left)),right:Math.max(...a.map(c=>c.right)),top:Math.min(...a.map(c=>c.top)),bottom:Math.max(...a.map(c=>c.bottom))}
}
export function hitTest(l:Layer,p:Point) {
  if(l.hidden||l.locked||l.opacity===0)return false
  const rad=-l.rotation*Math.PI/180,x=p.x-l.x,y=p.y-l.y
  return Math.abs(x*Math.cos(rad)-y*Math.sin(rad))<=l.width/2+1e-9 && Math.abs(x*Math.sin(rad)+y*Math.cos(rad))<=l.height/2+1e-9
}
const anchors=(a:number,b:number)=>[a,(a+b)/2,b]
function chooseSnap(moving:number[],targets:number[],tol:number):{offset:number;guide?:number} {
  let best=Infinity,result:{offset:number;guide?:number}={offset:0}
  for(const from of moving) for(const target of targets) {
    const delta=target-from,err=Math.abs(delta)
    if(err<=tol&&err<best){best=err;result={offset:delta,guide:target}}
  }return result
}
export function snapDrag(project:Project,ids:string[],desired:Point,screenTolerance:number,scale:number,snap=true){
  ensure(finite(scale)&&scale>0&&screenTolerance>=0,'Invalid snap threshold')
  ensure(finite(desired.x)&&finite(desired.y),'Invalid delta')
  const selected=project.layers.filter(l=>ids.includes(l.id)&&!l.locked&&!l.hidden)
  if(!selected.length)return {delta:{x:0,y:0},commands:[] as Command[]}
  const bounds=combinedBounds(selected)
  const tx=[0,project.width/2,project.width],ty=[0,project.height/2,project.height]
  for(const l of project.layers.filter(l=>!ids.includes(l.id)&&!l.hidden)) {
    const b=layerBounds(l);tx.push(...anchors(b.left,b.right));ty.push(...anchors(b.top,b.bottom))
  }
  const x=snap?chooseSnap(anchors(bounds.left+desired.x,bounds.right+desired.x),tx,screenTolerance/scale):{offset:0}
  const y=snap?chooseSnap(anchors(bounds.top+desired.y,bounds.bottom+desired.y),ty,screenTolerance/scale):{offset:0}
  const delta={x:desired.x+x.offset,y:desired.y+y.offset}
  return {delta,guideX:'guide' in x?x.guide:undefined,guideY:'guide' in y?y.guide:undefined,commands:selected.map(l=>({kind:'patch',id:l.id,patch:{x:l.x+delta.x,y:l.y+delta.y}}) as Command)}
}
export function scaleFromHandle(l:Layer,point:Point,ratioLock=false) {
  // Fixed opposite corner after rotation. Use original axes, no sign-flip.
  const rad=l.rotation*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad)
  const a=layerCorners(l)[0]
  const x=point.x-a.x,y=point.y-a.y
  let w=clamp(c*x+s*y,8,100000),h=clamp(-s*x+c*y,8,100000)
  if(ratioLock) {
    const k=Math.max(8/l.width,8/l.height,Math.min(100000/l.width,100000/l.height,Math.min(w/l.width,h/l.height)))
    w=l.width*k;h=l.height*k
  }return {x:a.x+(c*w-s*h)/2,y:a.y+(s*w+c*h)/2,width:w,height:h}
}
export function rotateTo(l:Layer,point:Point,snap=false) {
  let deg=Math.atan2(point.y-l.y,point.x-l.x)*180/Math.PI+90
  if(snap)deg=Math.round(deg/15)*15
  return valueFor('rotation',deg)
}
export function timelineTime(x:number,origin:number,pixelsPerSecond:number,duration:number,scroll=0) {
  ensure(finite(pixelsPerSecond)&&pixelsPerSecond>0,'Invalid timeline zoom')
  return roundTime(clamp((x-origin+scroll)/pixelsPerSecond,0,duration))
}
