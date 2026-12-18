import { assertExportSettings } from '../contracts/validate'
import type { ExportSettings, Project, Viewport } from '../contracts/types'

export const MEDIA_EXPORT_FORMATS = ['png','jpg','gif'] as const
export type MediaExportFormat=typeof MEDIA_EXPORT_FORMATS[number]
export type MediaExportSettings=ExportSettings & { readonly format: MediaExportFormat }
export const EXPORT_LIMITS=Object.freeze({
  staticPixels:16_000_000, staticMaxSide:4096, dynamicPixels:1_000_000, dynamicMaxSide:1280,
  maxFrames:900,maxPixelWork:260_000_000,dynamicFile:80*1024*1024,
  minDuration:1,maxDuration:30,minFps:5,maxFps:30,
})
export type ExportFrame = Readonly<{index:number; timeSec:number; delayMs:number}>

/** Fixed sample clock; GIF delays are centiseconds. Quantize cumulative boundaries
 * instead of independently rounding each delay: 24/30 fps must not drift across seconds. */
export function makeFrameSchedule({start,end,fps}:Pick<MediaExportSettings,'start'|'end'|'fps'>):readonly ExportFrame[]{
  const duration=end-start
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||duration<EXPORT_LIMITS.minDuration-1e-8||duration>EXPORT_LIMITS.maxDuration+1e-8||!Number.isInteger(fps)||fps<EXPORT_LIMITS.minFps||fps>EXPORT_LIMITS.maxFps)throw new Error('GIF 支持 1–30 秒、5–30 FPS，请修改导出区间或帧率。')
  const total=Math.round(duration*100)*10
  const frameCount=Math.ceil(duration*fps-1e-9)
  const boundaries=[0]
  for(let i=1;i<frameCount;i++)boundaries.push(Math.round(i*100/fps)*10)
  boundaries.push(total)
  // Very short final GIF delays can be arbitrarily clamped by viewers. Merge
  // last sliver into prior frame, keeping total duration within one half tick.
  if(boundaries.at(-1)!-boundaries.at(-2)!<20)boundaries.splice(boundaries.length-2,1)
  return boundaries.slice(0,-1).map((_,index)=>({index,timeSec:start+index/fps,delayMs:boundaries[index+1]!-boundaries[index]!}))
}

export function validateMediaExportSettings(settings:ExportSettings,duration:number):MediaExportSettings{
  assertExportSettings(settings,duration)
  if(!(MEDIA_EXPORT_FORMATS as readonly string[]).includes(settings.format))throw new Error('当前版本支持 PNG、JPG 和 GIF。其他导出格式尚未启用。')
  if(settings.embedAudio)throw new Error('PNG、JPG 和 GIF 不包含音频。')
  const {width,height}=settings.viewport, animated=settings.format==='gif'
  const maxSide=animated?EXPORT_LIMITS.dynamicMaxSide:EXPORT_LIMITS.staticMaxSide
  const pixelLimit=animated?EXPORT_LIMITS.dynamicPixels:EXPORT_LIMITS.staticPixels
  if(width<16||height<16||width>maxSide||height>maxSide||width*height>pixelLimit)throw new Error(animated?'GIF 尺寸超出预算：最长边 1280px、单帧不超过 100 万像素。请降低分辨率。':'静态图片尺寸超出预算：最长边 4096px、总像素不超过 1600 万。')
  if(animated){
    const schedule=makeFrameSchedule(settings)
    if(schedule.length<2||schedule.length>EXPORT_LIMITS.maxFrames||width*height*schedule.length>EXPORT_LIMITS.maxPixelWork)throw new Error('本次 GIF 导出超出渲染预算，请降低分辨率、帧率或时长。')
  }
  return settings as MediaExportSettings
}

/** Resolution presets preserve the project aspect ratio and fit within pixel/side limits. */
export function exportViewport(project:Pick<Project,'canvas'>,longSide:number):Viewport{
  const {width,height}=project.canvas
  if(!Number.isFinite(longSide)||longSide<16||longSide>4096||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new Error('画布比例或目标规格无效。')
  const scale=longSide/Math.max(width,height)
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))}
}

export function safeExportFilename(title:string,format:MediaExportFormat):string{
  let base=String(title).normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'_').trim().replace(/[. ]+$/,'')
  const encoder=new TextEncoder(),chars:string[]=[];let utf8Bytes=0
  for(const ch of base){const n=encoder.encode(ch).length;if(chars.length>=96||utf8Bytes+n>200)break;chars.push(ch);utf8Bytes+=n}
  base=chars.join('').replace(/[. ]+$/,'')||'MuseCanvas'
  if(/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test((base.split('.')[0]??'').trim()))base='MuseCanvas-'+base
  return `${base}.${format}`
}
