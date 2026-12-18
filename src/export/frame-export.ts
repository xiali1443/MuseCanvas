import {sanitizeAudioFeatures,silentFeatures} from '../contracts/audio'
import type {ExportProgress,Project,Renderer,Viewport} from '../contracts'
import type {ExportJob} from './index'
import {EXTENDED_EXPORT_LIMITS,makeMillisecondSchedule,validateExtendedSettings} from './extended-settings'
import type {ExtendedFormat,ExtendedSettings} from './extended-settings'
import type {ExportFrame} from './settings'
type Canvas=HTMLCanvasElement|OffscreenCanvas
export type FrameExportContext=Readonly<{project:Project;settings:ExtendedSettings;frames:readonly ExportFrame[];durationMs:number;report:(phase:ExportProgress['phase'],completed:number,total:number)=>void}>
const yieldNow=()=>new Promise<void>(resolve=>setTimeout(resolve,0))
function freeze<T>(x:T):T{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x)}return x}
export function prepareFrameExport(job:ExportJob,format:ExtendedFormat):FrameExportContext{
 job.signal?.throwIfAborted()
 const project=freeze(structuredClone(job.project)),settings=freeze(validateExtendedSettings(structuredClone(job.settings),project.duration,format))
 if(project.audioAssetId&&!job.sampleAudioAt)throw new Error('工程关联音乐，但没有可用音频特征采样函数。')
 const frames=freeze(makeMillisecondSchedule(settings)),durationMs=frames.reduce((n,f)=>n+f.delayMs,0)
 const report=(phase:ExportProgress['phase'],completed:number,total:number)=>{job.signal?.throwIfAborted();job.onProgress?.({phase,completed,total});job.signal?.throwIfAborted()}
 return {project,settings,frames,durationMs,report}
}
function createReadbackCanvas(viewport:Viewport):Canvas{
 if(typeof document!=='undefined'){const c=document.createElement('canvas');c.width=viewport.width;c.height=viewport.height;return c}
 if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(viewport.width,viewport.height)
 throw new Error('当前环境不支持本地画布导出。')
}
async function encodeWebP(canvas:Canvas,quality:number):Promise<Blob>{
 // Native canvas toBlob cannot be interrupted while the browser is encoding.
 // Caller checks AbortSignal immediately after it resolves, discarding results.
 const result='convertToBlob' in canvas?await canvas.convertToBlob({type:'image/webp',quality}):await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('浏览器未生成有效WebP图片。')),'image/webp',quality))
 if(result.type!=='image/webp'||result.size<20||result.size>EXTENDED_EXPORT_LIMITS.frameBytes)throw new Error('当前浏览器不能编码有效WebP，或单帧超过安全大小。')
 return result
}
/** Exactly one independent renderer and one pixel staging canvas. Do not yield
 * between renderAt and readFrame/drawImage: WebGL draw buffer may disappear.
 * Each frame fully encoded/consumed before next. Native toBlob is nonabortable;
 * cancellation discards it at the next async boundary and disposes owned state. */
export async function encodeNativeFrames(job:ExportJob,context:FrameExportContext,consume:(blob:Blob,frame:ExportFrame)=>void|Promise<void>):Promise<void>{
 let renderer:Renderer|undefined,stage:Canvas|undefined
 const {project,settings,frames,report}=context,viewport=settings.viewport
 try{
   report('prepare',0,1)
   renderer=await job.rendererFactory();job.signal?.throwIfAborted()
   await renderer.prepare(project,job.signal);report('prepare',1,1)
   stage=createReadbackCanvas(viewport)
   const ctx=stage.getContext('2d',{alpha:true}) as CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|null
   if(!ctx)throw new Error('无法创建导出像素缓冲。')
   for(const f of frames){
     report('render',f.index,frames.length);await yieldNow();job.signal?.throwIfAborted()
     const sampled=job.sampleAudioAt?.(f.timeSec)
     if(project.audioAssetId&&!sampled)throw new Error('当前帧没有可用的音乐分析特征。')
     const audio=sanitizeAudioFeatures(sampled??silentFeatures(f.timeSec),f.timeSec)
     renderer.renderAt({project,timeSec:f.timeSec,audio,viewport,quality:settings.quality,motion:settings.motion,transport:'export'})
     const actual=renderer.readFrame()
     if(!actual||actual.width!==viewport.width||actual.height!==viewport.height)throw new Error('实际渲染画布尺寸与导出设置不一致。')
     ctx.clearRect(0,0,viewport.width,viewport.height);ctx.drawImage(actual,0,0)
     job.signal?.throwIfAborted()
     const blob=await encodeWebP(stage,settings.jpegQuality);job.signal?.throwIfAborted()
     await consume(blob,f);report('encode',f.index+1,frames.length)
   }
 }finally{
   if(stage){stage.width=stage.height=1}
   if(renderer)try{renderer.dispose()}catch{/* terminal cleanup must not mask previous error */}
 }
}
