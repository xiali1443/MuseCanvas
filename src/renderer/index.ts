import * as THREE from 'three'
import type {AssetResolver,MotionMode,Project,Renderer,RenderInput,RenderQuality,Transform,TemplateId} from '../contracts/types'
import {evaluateProjectAt} from '../contracts/evaluate'
import {PARAMETER_REGISTRY,IMPLEMENTED_TEMPLATE_IDS,IMPLEMENTED_EFFECT_IDS} from './registry'
import {Assets,checkAbort} from './assets'
import {LayerCompositor} from './compositor'
import {TextTextures} from './text'
import {BasicEffects,type EffectFrame} from '../effects/basic'
import {AdvancedEffects,isAdvancedEffect} from '../effects/advanced'
import {ImageProcessingEffects} from '../effects/imageProcessing'
import {SCENE_MODULES} from './sceneDefinitions'
import {ScenePool} from './scenePool'
import type {SceneRenderStats} from './sceneTypes'
import {numberParam,colorParam,hash01,fract} from './math'
export {PARAMETER_REGISTRY,IMPLEMENTED_TEMPLATE_IDS,IMPLEMENTED_EFFECT_IDS} from './registry'

export interface RendererDiagnostics {
 backend:'webgl2'|'canvas2d';artStatus:'provisional'|'none'|'approved';prepared:boolean;
 renderFrameCount:number;quality:RenderQuality;motion:MotionMode;
 viewport:{width:number;height:number};drawCalls:number;triangles:number;geometries:number;textures:number;
 points:number;imageAssets:number;textTextures:number;submissionMs:number;
 whale?:{vertices:number;landmarks:Record<string,{x:number;y:number;z:number}>};
 scene?:{templateId:TemplateId;stats:SceneRenderStats};
 colorPrecision?:'rgba16f-linear'|'rgba8-linear';limitations?:readonly string[]
}
export interface DiagnosticRenderer extends Renderer { getStats():RendererDiagnostics }
function initialStats(backend:RendererDiagnostics['backend']):RendererDiagnostics{return {
 backend,artStatus:'none',prepared:false,renderFrameCount:0,quality:'balanced',motion:'normal',
 viewport:{width:1,height:1},drawCalls:0,triangles:0,geometries:0,textures:0,points:0,imageAssets:0,textTextures:0,submissionMs:0}}
function dimensions(input:RenderInput){
 const {width,height}=input.viewport
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>4096||height>4096||width*height>4096*4096)throw Error('画布像素尺寸超出支持范围')
 return {width,height}
}
function validateSupport(project:Project){
 for(const l of project.layers){
  if(!l.visible)continue
  if(l.kind==='scene'&&!IMPLEMENTED_TEMPLATE_IDS.includes(l.templateId))throw Error('此模板尚未动态实现，当前只有静态概念图')
  if(l.kind==='effect'&&!IMPLEMENTED_EFFECT_IDS.includes(l.effectId))throw Error('此动态特效正在开发中')
 }
}
function publishStats(canvas:HTMLCanvasElement,s:RendererDiagnostics){
 canvas.dataset.rendererMode=s.backend;canvas.dataset.artStatus=s.artStatus;canvas.dataset.rendererReady=String(s.prepared)
 canvas.dataset.renderFrameCount=String(s.renderFrameCount);canvas.dataset.renderQuality=s.quality;canvas.dataset.renderMotion=s.motion
}
function transformOf(resolved:ReturnType<typeof evaluateProjectAt>['layers'][number]):Transform{
 const t=resolved.transform,original=resolved.layer.transform
 const read=(key:keyof Transform)=>typeof t[key]==='number'&&Number.isFinite(t[key])?Number(t[key]):original[key]
 return {x:read('x'),y:read('y'),width:read('width'),height:read('height'),rotation:read('rotation'),opacity:read('opacity')}
}
class GPU implements DiagnosticRenderer{
 private readonly gl:THREE.WebGLRenderer
 private readonly compositor:LayerCompositor
 private readonly assets:Assets
 private readonly effects=new BasicEffects()
 private readonly advanced=new AdvancedEffects()
 private readonly samplingEffects=new ImageProcessingEffects()
 private readonly texts=new TextTextures()
 private readonly scenePool=new ScenePool(SCENE_MODULES)
 private stats=initialStats('webgl2')
 private prepared=false;private disposed=false;private generation=0;private lost=false
 private readonly lostHandler=(e:Event)=>{e.preventDefault();this.lost=true;this.prepared=false;this.stats.prepared=false;publishStats(this.canvas,this.stats)}
 private readonly restoredHandler=()=>{this.lost=true;this.prepared=false;this.stats.prepared=false;publishStats(this.canvas,this.stats)}
 constructor(private readonly canvas:HTMLCanvasElement,context:WebGL2RenderingContext,resolver:AssetResolver){
  this.gl=new THREE.WebGLRenderer({canvas,context,alpha:false,antialias:false,preserveDrawingBuffer:true})
  this.gl.setPixelRatio(1);this.gl.outputColorSpace=THREE.SRGBColorSpace;this.gl.toneMapping=THREE.NoToneMapping
  this.gl.autoClear=false;this.gl.info.autoReset=false
  this.compositor=new LayerCompositor(this.gl);this.assets=new Assets(resolver)
  canvas.addEventListener('webglcontextlost',this.lostHandler);canvas.addEventListener('webglcontextrestored',this.restoredHandler)
  publishStats(canvas,this.stats)
 }
 async prepare(project:Project,signal?:AbortSignal){
  this.assertActive();validateSupport(project);const generation=++this.generation
  this.prepared=false;this.stats.prepared=false;publishStats(this.canvas,this.stats)
  const needed=project.layers.find(l=>l.kind==='scene')
  const id=needed?.kind==='scene'?needed.templateId:undefined
  const current=()=>{checkAbort(signal);this.assertActive();if(generation!==this.generation)throw new DOMException('已切换项目','AbortError')}
  await this.assets.prepare(project,signal);current()
  await this.scenePool.prepare(id,signal);current()
  this.texts.prune(new Set(project.layers.filter(l=>l.kind==='text').map(l=>l.id)),new Set(project.layers.flatMap(l=>l.kind==='text'&&l.lyricsAssetId?[l.lyricsAssetId]:[])))
  this.prepared=true;this.stats.prepared=true;this.stats.artStatus=id?(SCENE_MODULES.get(id)?.artStatus??'none'):'none';publishStats(this.canvas,this.stats)
 }
 renderAt(input:RenderInput){
  this.assertActive();if(!this.prepared)throw Error('请等待素材加载完成')
  const start=performance.now(),v=dimensions(input),project=input.project
  const frame=evaluateProjectAt(project,input.timeSec,input.audio,PARAMETER_REGISTRY,input.motion)
  this.compositor.resize(v);this.gl.info.reset()
  this.compositor.begin(project.canvas.background)
  let points=0,whale:RendererDiagnostics['whale'],scene:RendererDiagnostics['scene']
  for(const item of frame.layers){
   if(!item.visibleAtTime)continue
   const t=transformOf(item);if(t.opacity<=0||t.width<=0||t.height<=0)continue
   this.compositor.beginLayer()
   const aspect=t.width/t.height,pixelHeight=Math.min(v.height,Math.max(1,t.height*v.height/project.canvas.height))
   const l=item.layer
   if(l.kind==='scene'){
    const prepared=this.scenePool.get(l.templateId)
    const rendered=prepared.render(this.gl,{timeSec:frame.timeSec,durationSec:project.duration,seed:l.seed,params:item.params,audio:frame.audio,aspect,pixelHeight,quality:input.quality,motion:input.motion,...(l.coverAssetId?{cover:this.assets.image(l.coverAssetId)}:{})})
    points+=rendered.points;scene={templateId:l.templateId,stats:rendered}
    if(l.templateId==='deep-sea'&&rendered.vertices!==undefined&&rendered.landmarks)whale={vertices:rendered.vertices,landmarks:rendered.landmarks}
   }else if(l.kind==='effect'){
    const effectFrame:EffectFrame={effectId:l.effectId,seed:l.seed,params:item.params,timeSec:frame.timeSec,audio:frame.audio,aspect,pixelHeight,quality:input.quality,motion:input.motion}
    if(isAdvancedEffect(l.effectId))points+=this.advanced.draw(this.gl,effectFrame)
    else if(l.effectId==='edge-glow'||l.effectId==='ripple')points+=this.samplingEffects.draw(this.gl,effectFrame,this.compositor.lowerTexture,t,project.canvas,v)
    else points+=this.effects.draw(this.gl,effectFrame)
   }else if(l.kind==='image'){
    const img=this.assets.image(l.assetId);this.compositor.drawImage(img.texture,img.width,img.height,aspect,l.fit)
   }else if(l.kind==='text'){
    const scale=Math.min(v.width/project.canvas.width,v.height/project.canvas.height)
    const raster=this.texts.render(l,item.text,t,scale,frame.timeSec,l.lyricsAssetId?this.assets.lyrics(l.lyricsAssetId):undefined,input.motion)
    this.compositor.drawImage(raster.texture,raster.width,raster.height,aspect,'stretch')
   }
   this.compositor.merge(t,l.blendMode,project.canvas)
  }
  this.compositor.present()
  const info=this.gl.info
  this.stats={...this.stats,prepared:true,renderFrameCount:this.stats.renderFrameCount+1,quality:input.quality,motion:input.motion,
   viewport:v,drawCalls:info.render.calls,triangles:info.render.triangles,geometries:info.memory.geometries,textures:info.memory.textures,
   imageAssets:this.assets.stat().images,textTextures:this.texts.count(),points,whale,scene,colorPrecision:this.compositor.colorPrecision,submissionMs:performance.now()-start}
  publishStats(this.canvas,this.stats)
 }
 private assertActive(){if(this.disposed)throw Error('渲染器已关闭');if(this.lost)throw Error('图形上下文已丢失，请重新加载图形')}
 readFrame(){this.assertActive();return this.canvas}
 getStats(){return structuredClone(this.stats)}
 dispose(){
  if(this.disposed)return;this.disposed=true;this.prepared=false;this.generation++
  this.canvas.removeEventListener('webglcontextlost',this.lostHandler);this.canvas.removeEventListener('webglcontextrestored',this.restoredHandler)
  this.scenePool.dispose();this.texts.dispose();this.effects.dispose();this.advanced.dispose();this.samplingEffects.dispose();this.compositor.dispose();this.assets.dispose()
  this.gl.setRenderTarget(null);this.gl.dispose()
  // Export canvas is detached, so force context release rather than consume a
  // new hardware context on every completed/cancelled independent export.
  if(!this.canvas.isConnected&&!this.lost)this.gl.forceContextLoss()
  this.stats.prepared=false;publishStats(this.canvas,this.stats)
 }
}
/** Real Canvas2D compatibility path (images, text, three simplified effects).
 * Advanced whale deformation is unavailable: explicit error rather than a
 * static image pretending to animate. UI should expose backend limitation. */
class CPU implements DiagnosticRenderer{
 private assets:Assets;private texts=new TextTextures();private disposed=false;private prepared=false;private generation=0
 private stats={...initialStats('canvas2d'),limitations:['简化2D模式：仅图片、文本、基础雨/萤火/光影，旗舰场景需要WebGL2']}
 constructor(private canvas:HTMLCanvasElement,private ctx:CanvasRenderingContext2D,resolver:AssetResolver){this.assets=new Assets(resolver);publishStats(canvas,this.stats)}
 async prepare(project:Project,signal?:AbortSignal){
  const generation=++this.generation;if(this.disposed)throw Error('渲染器已关闭')
  validateSupport(project);this.prepared=false;this.stats.prepared=false;publishStats(this.canvas,this.stats)
  if(project.layers.some(l=>l.kind==='scene'&&l.visible))throw Error('此设备缺少 WebGL2：请新建图片项目使用简化2D模式；旗舰场景需要WebGL2。')
  if(project.layers.some(l=>l.kind==='effect'&&l.visible&&!['rain','fireflies','dynamic-light'].includes(l.effectId)))throw Error('此设备缺少 WebGL2：高级动态特效需要 WebGL2，简化模式仅支持细雨、萤火与动态光。')
  await this.assets.prepare(project,signal);checkAbort(signal)
  if(this.disposed||generation!==this.generation)throw new DOMException('已切换素材','AbortError')
  this.texts.prune(new Set(project.layers.filter(l=>l.kind==='text').map(l=>l.id)),new Set(project.layers.flatMap(l=>l.kind==='text'&&l.lyricsAssetId?[l.lyricsAssetId]:[])))
  this.prepared=true;this.stats.prepared=true;publishStats(this.canvas,this.stats)
 }
 renderAt(input:RenderInput){
  if(this.disposed||!this.prepared)throw Error('素材尚未准备')
  const start=performance.now(),{project}=input,v=dimensions(input),ctx=this.ctx
  if(this.canvas.width!==v.width)this.canvas.width=v.width;if(this.canvas.height!==v.height)this.canvas.height=v.height
  ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle=project.canvas.background;ctx.fillRect(0,0,v.width,v.height)
  const frame=evaluateProjectAt(project,input.timeSec,input.audio,PARAMETER_REGISTRY,input.motion)
  ctx.scale(v.width/project.canvas.width,v.height/project.canvas.height);let points=0,drawCalls=0
  for(const item of frame.layers){if(!item.visibleAtTime)continue
   const l=item.layer,t=transformOf(item);if(t.opacity<=0)continue
   ctx.save();try{
    ctx.translate(t.x,t.y);ctx.rotate(t.rotation*Math.PI/180);ctx.globalAlpha=t.opacity
    ctx.globalCompositeOperation=l.blendMode==='add'?'lighter':l.blendMode==='normal'?'source-over':l.blendMode
    ctx.beginPath();ctx.rect(-t.width/2,-t.height/2,t.width,t.height);ctx.clip()
    if(l.kind==='scene')throw Error('2D模式不支持旗舰场景')
    if(l.kind==='image'){
     const a=this.assets.image(l.assetId),f=l.fit==='cover'?Math.max(t.width/a.width,t.height/a.height):Math.min(t.width/a.width,t.height/a.height)
     const w=l.fit==='stretch'?t.width:a.width*f,h=l.fit==='stretch'?t.height:a.height*f;ctx.drawImage(a.image,-w/2,-h/2,w,h)
    }else if(l.kind==='text'){
     const scale=Math.min(v.width/project.canvas.width,v.height/project.canvas.height),r=this.texts.render(l,item.text,t,scale,frame.timeSec,l.lyricsAssetId?this.assets.lyrics(l.lyricsAssetId):undefined,input.motion)
     ctx.drawImage(r.canvas,-t.width/2,-t.height/2,t.width,t.height)
    }else {
     if(!['rain','fireflies','dynamic-light'].includes(l.effectId))throw Error('2D模式不支持此高级动态特效，请使用支持WebGL2的设备。')
     const p=item.params,speed=numberParam(p,'speed',.6,0,2),time=input.motion==='reduced'?0:frame.timeSec*speed
     const angle=numberParam(p,'direction',0,-180,180)*Math.PI/180
     const color=colorParam(p,'color','#FFFFFF'),strength=numberParam(p,'strength',.4),size=numberParam(p,'size',1,.25,3)
     const resp=input.motion==='reduced'?0:numberParam(p,'audioResponse',.25),energy=frame.audio.energy*resp
     if(l.effectId==='dynamic-light'){
      const q=t.width*.22*size,offset=Math.sin(time*.24)*t.width*.20
      ctx.rotate(-angle);const grad=ctx.createLinearGradient(offset-q,0,offset+q,0);grad.addColorStop(0,color+'00');grad.addColorStop(.5,color+Math.round(strength*(.25+.05*energy)*255).toString(16).padStart(2,'0'));grad.addColorStop(1,color+'00')
      ctx.fillStyle=grad;ctx.fillRect(-Math.max(t.width,t.height),-Math.max(t.width,t.height),2*Math.max(t.width,t.height),2*Math.max(t.width,t.height))
     }else{
      const count=Math.round((l.effectId==='rain'?130:90)*numberParam(p,'density',.4)),unit=Math.min(t.width,t.height)/720
      points+=count;ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=Math.max(.6,unit)
      for(let i=0;i<count;i++){
       const a=hash01(l.seed,i,0),b=hash01(l.seed,i,1),z=hash01(l.seed,i,2),phase=hash01(l.seed,i,3)*Math.PI*2
       const x=l.effectId==='rain'?(fract(a+Math.cos(angle)*time*(.08+.22*z))-.5)*t.width:(a-.5+Math.sin(time*.22+phase)*.045+Math.cos(angle)*Math.sin(time*.12)*.02)*t.width
       const y=l.effectId==='rain'?(fract(b-Math.sin(angle)*time*(.10+.36*z))-.5)*t.height:(b-.5+Math.cos(time*.19+phase)*.06-Math.sin(angle)*Math.sin(time*.12)*.02)*t.height
       ctx.globalAlpha=t.opacity*strength*(.30+.45*z)*(1+.12*energy)
       ctx.beginPath()
       if(l.effectId==='rain'){const len=(8+25*z)*unit*size;ctx.moveTo(x,y);ctx.lineTo(x-Math.cos(angle)*len,y+Math.sin(angle)*len);ctx.stroke()}
       else{ctx.arc(x,y,(2+3*z)*size*unit,0,Math.PI*2);ctx.fill()}
      }
     }
    }
    drawCalls++
   }finally{ctx.restore()}
  }
  this.stats={...this.stats,prepared:true,renderFrameCount:this.stats.renderFrameCount+1,viewport:v,quality:input.quality,motion:input.motion,drawCalls,points,imageAssets:this.assets.stat().images,textTextures:this.texts.count(),submissionMs:performance.now()-start}
  publishStats(this.canvas,this.stats)
 }
 readFrame(){if(this.disposed)throw Error('渲染器已关闭');return this.canvas}
 getStats(){return structuredClone(this.stats)}
 dispose(){if(this.disposed)return;this.disposed=true;this.prepared=false;this.generation++;this.assets.dispose();this.texts.dispose();this.stats.prepared=false;publishStats(this.canvas,this.stats)}
}
export async function createRenderer(canvas:HTMLCanvasElement,assetResolver:AssetResolver):Promise<DiagnosticRenderer>{
 const attrs:WebGLContextAttributes={alpha:false,depth:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance',stencil:false}
 const context=canvas.getContext('webgl2',attrs)
 if(context)return new GPU(canvas,context,assetResolver)
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('无法建立 WebGL2 或 Canvas2D 渲染器')
 return new CPU(canvas,ctx,assetResolver)
}
