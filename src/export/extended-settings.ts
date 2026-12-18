import {assertExportSettings} from '../contracts/validate'
import type {ExportSettings} from '../contracts/types'
import {safeExportFilename} from './settings'
import type {ExportFrame} from './settings'
export type ExtendedFormat='webp'|'html'
export type ExtendedSettings=ExportSettings & {readonly format:ExtendedFormat}
export const EXTENDED_EXPORT_LIMITS=Object.freeze({
 minDuration:1,maxDuration:30,minFps:5,maxFps:30,maxFrames:900,
 webpMaxSide:1280,webpMaxPixels:1_000_000,webpPixelWork:260_000_000,webpBytes:80*1024*1024,
 cardMaxSide:960,cardMaxPixels:600_000,cardPixelWork:70_000_000,cardBytes:44*1024*1024,cardAudioBytes:16*1024*1024,
 frameBytes:12*1024*1024,
})
/** Integer millisecond cumulative boundaries, no accumulated rounding drift.
 * Merge any final sub-11ms sliver: some WebP players clamp very short delays. */
export function makeMillisecondSchedule(settings:Pick<ExportSettings,'start'|'end'|'fps'>):readonly ExportFrame[]{
 const {start,end,fps}=settings,seconds=end-start,L=EXTENDED_EXPORT_LIMITS
 if(![start,end,fps].every(Number.isFinite)||start<0||seconds<L.minDuration-1e-8||seconds>L.maxDuration+1e-8||!Number.isInteger(fps)||fps<L.minFps||fps>L.maxFps)throw new Error('动态 WebP/HTML 支持1–30秒、5–30 FPS。')
 const total=Math.round(seconds*1000),count=Math.ceil(seconds*fps-1e-9),boundaries=[0]
 for(let i=1;i<count;i++)boundaries.push(Math.round(i*1000/fps))
 boundaries.push(total)
 if(boundaries.at(-1)!-boundaries.at(-2)!<11)boundaries.splice(boundaries.length-2,1)
 return boundaries.slice(0,-1).map((_,index)=>({index,timeSec:start+index/fps,delayMs:boundaries[index+1]!-boundaries[index]!}))
}
export function validateExtendedSettings(input:ExportSettings,duration:number,format:ExtendedFormat):ExtendedSettings{
 assertExportSettings(input,duration)
 if(input.format!==format)throw new Error('导出格式与编码器不匹配。')
 if(format==='webp'&&input.embedAudio)throw new Error('动态 WebP 不支持音频。')
 const {width,height}=input.viewport,L=EXTENDED_EXPORT_LIMITS,card=format==='html'
 const maxSide=card?L.cardMaxSide:L.webpMaxSide,maxPixels=card?L.cardMaxPixels:L.webpMaxPixels,maxWork=card?L.cardPixelWork:L.webpPixelWork
 if(width<16||height<16||width>maxSide||height>maxSide||width*height>maxPixels)throw new Error((card?'HTML音乐卡片':'动态WebP')+'尺寸超出预算：最长边 '+maxSide+'px、单帧不超过 '+maxPixels+' 像素。')
 const frames=makeMillisecondSchedule(input)
 if(frames.length<2||frames.length>L.maxFrames||width*height*frames.length>maxWork)throw new Error('本次导出超出像素/帧数预算，请降低分辨率、时长或帧率。')
 return input as ExtendedSettings
}
export const extendedFilename=(title:string,format:ExtendedFormat)=>safeExportFilename(title,'png').slice(0,-4)+'.'+format
export const base64Length=(bytes:number)=>4*Math.ceil(bytes/3)
