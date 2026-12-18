import type {AudioAnalysis} from '../contracts'
import {FRAME_STRIDE} from '../analysis/analysis'
/** Max energy per contiguous time bin, preserving real peaks without claiming
 * absolute dB. Bounded display data; no invented values when frames are absent. */
export function energyEnvelope(analysis:AudioAnalysis,maxPoints=120):number[]{
 if(!Number.isInteger(maxPoints)||maxPoints<2||maxPoints>512||analysis.frameStride!==FRAME_STRIDE||analysis.frames.length%FRAME_STRIDE!==0||!analysis.frames.length)return []
 const n=analysis.frames.length/FRAME_STRIDE,bins=Math.min(n,maxPoints),out:number[]=[]
 for(let b=0;b<bins;b++){
  let peak=0
  for(let i=Math.floor(b*n/bins);i<Math.floor((b+1)*n/bins);i++){
   const value=analysis.frames[i*FRAME_STRIDE]??0
   if(Number.isFinite(value))peak=Math.max(peak,Math.max(0,Math.min(1,value)))
  }
  out.push(peak)
 }
 return out
}
export function formatAudioMoment(t:number){const tenths=Math.max(0,Math.round(t*10)),s=Math.floor(tenths/10),fraction=tenths%10;return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+(fraction?'.'+fraction:'')}
