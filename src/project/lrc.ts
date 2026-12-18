import {LIMITS} from '../contracts/validate'

export interface Lyric {time:number;text:string}
export const LRC_LIMITS=Object.freeze({maxCues:5000,maxLineLength:4096,maxOffsetMs:LIMITS.durationSec*1000})
// Timestamps are leading tags, not arbitrary content inside a lyric's text.
// Plain LRC is supported; bracketed literal text after its timestamps is preserved.
const tag=/^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/
const metadata=/^\[offset:\s*([+-]?\d+)\s*\]$/i
export function analyseLRC(raw:string):{rows:Lyric[];overflow:boolean;skipped:number}{
 let offsetMs=0,overflow=false,skipped=0,tagCount=0
 const entries:{ms:number;text:string}[]=[]
 for(const source of raw.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/)){
  let line=source.trim()
  if(!line)continue
  const offset=metadata.exec(line)
  if(offset){const ms=Number(offset[1]);if(Number.isSafeInteger(ms)&&Math.abs(ms)<=LRC_LIMITS.maxOffsetMs)offsetMs=ms;else skipped++;continue}
  if(/^\[offset:/i.test(line)){skipped++;continue}
  const times:number[]=[];let matched=false
  while(true){
   const m=tag.exec(line);if(!m)break
   matched=true;if(++tagCount>LRC_LIMITS.maxCues){overflow=true;break}
   const min=Number(m[1]),sec=Number(m[2]),fraction=Number((m[3]??'').padEnd(3,'0'))
   if(sec<60)times.push(min*60000+sec*1000+fraction)
   else skipped++
   line=line.slice(m[0].length).trimStart()
  }
  if(overflow)break
  if(!times.length){if(!matched&&/^\[\d/.test(source.trim()))skipped++;continue}
  // If a second malformed time tag follows a valid one, reject that row rather
  // than display the malformed stamp itself as a lyric.
  if(/^\[\d+:/.test(line)){skipped++;continue}
  if(line.length>LRC_LIMITS.maxLineLength||entries.length+times.length>LRC_LIMITS.maxCues){overflow=true;break}
  for(const ms of times)entries.push({ms,text:line.trim()})
 }
 // Last cue for the same instant wins, including a deliberate empty cue.
 const unique=new Map<number,string>()
 for(const e of entries){
  const ms=Math.max(0,e.ms+offsetMs)
  if(ms>LIMITS.durationSec*1000){skipped++;continue}
  unique.set(ms,e.text)
 }
 return {rows:Array.from(unique,([ms,text])=>({time:ms/1000,text})).sort((a,b)=>a.time-b.time),overflow,skipped}
}
export function parseLRC(raw:string):Lyric[]{return analyseLRC(raw).rows}
export function lyricAt(rows:readonly Lyric[],time:number):Lyric|undefined{
 let lo=0,hi=rows.length
 while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid]!.time<=time)lo=mid+1;else hi=mid}
 return lo>0?rows[lo-1]:undefined
}
