import { sanitizeAudioFeatures, silentFeatures } from '../contracts/audio'
import type { AudioFeatures,ExportProgress,ExportSettings,Project,Renderer,Viewport } from '../contracts/types'
import { EXPORT_LIMITS,makeFrameSchedule,safeExportFilename,validateMediaExportSettings } from './settings'
import type { MediaExportFormat,MediaExportSettings } from './settings'
import type { GifWorkerMessage,GifWorkerReply } from './gif-protocol'
export { MEDIA_EXPORT_FORMATS,EXPORT_LIMITS,makeFrameSchedule,safeExportFilename,validateMediaExportSettings,exportViewport } from './settings'
export type { MediaExportFormat,MediaExportSettings,ExportFrame } from './settings'

export type ExportArtifact=Readonly<{
  blob:Blob; filename:string; mimeType:'image/png'|'image/jpeg'|'image/gif';
  width:number;height:number; frameCount:number; durationMs:number
}>
export type ExportJob=Readonly<{
  project:Project;settings:ExportSettings;
  /** Must return a newly owned renderer using a detached canvas and the project-local AssetResolver. Never editor preview renderer. */
  rendererFactory:()=>Renderer|Promise<Renderer>;
  /** Sample the frozen actual analysis at requested seconds; required for audio-linked projects. */
  sampleAudioAt?:(timeSec:number)=>AudioFeatures;
  signal?:AbortSignal;onProgress?:(progress:ExportProgress)=>void;
}>
type Canvas=HTMLCanvasElement|OffscreenCanvas
const yieldControl=()=>new Promise<void>(resolve=>setTimeout(resolve,0))
const mimeFor={png:'image/png',jpg:'image/jpeg',gif:'image/gif'} as const
const aborted=(signal?:AbortSignal):unknown=>signal?.reason??new DOMException('用户已取消导出。','AbortError')
function freezeData<T>(value:T):T{
  // Project is JSON-only by contract; no typed arrays or media bytes in this clone.
  if(value!==null&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const v of Object.values(value))freezeData(v)}
  return value
}

/** Validate actual browser format; never hand back PNG mislabeled as JPEG. */
async function encodeCanvas(canvas:Canvas,mime:'image/png'|'image/jpeg',quality:number):Promise<Blob>{
  const blob= 'convertToBlob' in canvas
    ? await canvas.convertToBlob({type:mime,quality})
    : await new Promise<Blob>((resolve,reject)=>canvas.toBlob(result=>result?resolve(result):reject(new Error('浏览器没有生成有效图片。')),mime,quality))
  if(blob.type!==mime||blob.size<12)throw new Error('当前浏览器无法编码请求的文件格式。')
  return blob
}
async function verifySignature(blob:Blob,format:MediaExportFormat,viewport:Viewport):Promise<void>{
  const b=new Uint8Array(await blob.slice(0,24).arrayBuffer())
  const view=new DataView(b.buffer)
  if(format==='png'){
    const sig=[137,80,78,71,13,10,26,10]
    if(b.length<24||sig.some((n,i)=>b[i]!==n)||String.fromCharCode(...b.slice(12,16))!=='IHDR'||view.getUint32(16)!==viewport.width||view.getUint32(20)!==viewport.height)throw new Error('PNG 文件签名或实际尺寸不正确。')
  }else if(format==='jpg'){
    if(b[0]!==0xff||b[1]!==0xd8||b[2]!==0xff)throw new Error('JPG 文件签名不正确。')
    const end=new Uint8Array(await blob.slice(-2).arrayBuffer());if(end[0]!==0xff||end[1]!==0xd9)throw new Error('JPG 文件不完整。')
  }else{
    const sig=String.fromCharCode(...b.slice(0,6))
    if(b.length<13||!['GIF89a','GIF87a'].includes(sig)||view.getUint16(6,true)!==viewport.width||view.getUint16(8,true)!==viewport.height||new Uint8Array(await blob.slice(-1).arrayBuffer())[0]!==0x3b)throw new Error('GIF 文件签名、尺寸或尾部不正确。')
  }
}
function createReadbackCanvas(viewport:Viewport):Canvas{
  if(typeof document!=='undefined'){const canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;return canvas}
  if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(viewport.width,viewport.height)
  throw new Error('当前环境不支持本地画布导出。')
}
function callWorker(worker:Worker,message:GifWorkerMessage,transfer:Transferable[],signal?:AbortSignal):Promise<GifWorkerReply>{
  signal?.throwIfAborted()
  return new Promise<GifWorkerReply>((resolve,reject)=>{
    const cleanup=()=>{worker.removeEventListener('message',onMessage);worker.removeEventListener('error',onError);worker.removeEventListener('messageerror',onMessageError);signal?.removeEventListener('abort',onAbort)}
    const onMessage=(event:MessageEvent<GifWorkerReply>)=>{cleanup();if(event.data.type==='error')reject(new Error(event.data.message));else resolve(event.data)}
    const onError=(event:ErrorEvent)=>{cleanup();reject(new Error(event.message||'GIF 编码线程出错。'))}
    const onMessageError=()=>{cleanup();reject(new Error('GIF 编码线程返回无法读取的数据。'))}
    const onAbort=()=>{cleanup();worker.terminate();reject(aborted(signal))}
    worker.addEventListener('message',onMessage,{once:true});worker.addEventListener('error',onError,{once:true});worker.addEventListener('messageerror',onMessageError,{once:true});signal?.addEventListener('abort',onAbort,{once:true})
    try{worker.postMessage(message,transfer)}catch(error){cleanup();reject(error)}
  })
}
function safeDispose(renderer:Renderer|undefined):void{if(renderer)try{renderer.dispose()}catch{/* terminal cleanup: never mask prior encode/abort error */}}

/** Genuine P0 export. Separate renderer, immutable snapshot, fixed time samples,
 * one worker RGBA frame at a time. No upload, recorder, screenshot, or fake progress. */
export async function exportProjectMedia(job:ExportJob):Promise<ExportArtifact>{
  job.signal?.throwIfAborted()
  const project=freezeData(structuredClone(job.project))
  const settings:MediaExportSettings=validateMediaExportSettings(structuredClone(job.settings),project.duration)
  const {viewport,format,start}=settings
  if(project.audioAssetId&&!job.sampleAudioAt)throw new Error('当前工程关联音乐，但缺少已完成的音频分析，无法生成正确音画联动导出。')
  const report=(phase:ExportProgress['phase'],completed:number,total:number)=>{job.onProgress?.({phase,completed,total});job.signal?.throwIfAborted()}
  let renderer:Renderer|undefined,stage:Canvas|undefined,worker:Worker|undefined
  try{
    report('prepare',0,1)
    renderer=await job.rendererFactory()
    job.signal?.throwIfAborted()
    await renderer.prepare(project,job.signal)
    report('prepare',1,1)
    stage=createReadbackCanvas(viewport)
    const ctx=stage.getContext('2d',{willReadFrequently:format==='gif'}) as CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|null
    if(!ctx)throw new Error('无法创建导出像素缓冲。')
    const renderFrame=(timeSec:number,flatten:boolean)=>{
      job.signal?.throwIfAborted()
      const sampled=job.sampleAudioAt?.(timeSec)
      if(project.audioAssetId&&!sampled)throw new Error('关联音频在当前时间没有可用分析帧。')
      const audio=sanitizeAudioFeatures(sampled??silentFeatures(timeSec),timeSec)
      renderer!.renderAt({timeSec,audio,project,viewport,quality:settings.quality,motion:settings.motion,transport:'export'})
      // Important: copy synchronously before yielding; WebGL default framebuffers
      // need not survive the browser swap/compositor. No getContext('2d') on GL output.
      const frame=renderer!.readFrame()
      if(!frame||frame.width!==viewport.width||frame.height!==viewport.height)throw new Error('实际渲染画布尺寸与导出设置不一致。')
      ctx.clearRect(0,0,viewport.width,viewport.height)
      if(flatten){ctx.fillStyle=project.canvas.background;ctx.fillRect(0,0,viewport.width,viewport.height)}
      ctx.drawImage(frame,0,0)
      job.signal?.throwIfAborted()
    }
    let blob:Blob,frameCount=1,durationMs=0
    if(format==='png'||format==='jpg'){
      report('render',0,1);await yieldControl();job.signal?.throwIfAborted();renderFrame(start,format==='jpg')
      report('encode',0,1);blob=await encodeCanvas(stage,mimeFor[format],settings.jpegQuality)
      report('encode',1,1)
    }else{
      const schedule=makeFrameSchedule(settings);frameCount=schedule.length;durationMs=schedule.reduce((sum,f)=>sum+f.delayMs,0)
      worker=new Worker(new URL('./gif.worker.ts',import.meta.url),{type:'module'})
      for(const frame of schedule){
        report('render',frame.index,frameCount)
        await yieldControl();job.signal?.throwIfAborted();renderFrame(frame.timeSec,true)
        const rgba=ctx.getImageData(0,0,viewport.width,viewport.height).data.buffer as ArrayBuffer
        const reply=await callWorker(worker,{type:'frame',index:frame.index,width:viewport.width,height:viewport.height,delayMs:frame.delayMs,rgba},[rgba],job.signal)
        if(reply.type!=='frame'||reply.index!==frame.index)throw new Error('GIF 编码帧顺序不正确。')
        report('encode',frame.index+1,frameCount)
      }
      report('pack',0,1)
      const reply=await callWorker(worker,{type:'finish'},[],job.signal)
      if(reply.type!=='done'||!(reply.data instanceof ArrayBuffer))throw new Error('GIF 编码未生成有效文件。')
      blob=new Blob([reply.data],{type:'image/gif'})
      if(blob.size>EXPORT_LIMITS.dynamicFile)throw new Error('GIF 文件超出 80MiB，请降低导出规格。')
      report('pack',1,1)
    }
    await verifySignature(blob,format,viewport)
    job.signal?.throwIfAborted()
    const artifact:ExportArtifact={blob,filename:safeExportFilename(project.title,format),mimeType:mimeFor[format],width:viewport.width,height:viewport.height,frameCount,durationMs}
    report('complete',frameCount,frameCount)
    return artifact
  }finally{
    worker?.terminate()
    if(stage){stage.width=1;stage.height=1}
    safeDispose(renderer)
  }
}
