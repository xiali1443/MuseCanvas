import type {Timeline} from '../contracts'
export type ProjectLoop=Timeline['loop']
/** Authoring controls use a pair of temporary strings, not individual commits.
 * Empty or invalid drafts cannot alter the last valid loop or playback. */
export function loopDraft(start:string,end:string,enabled:boolean,duration:number,hasAudio:boolean):{loop:ProjectLoop|null;error:string}{
 const a=Number(start),b=Number(end),min=hasAudio?.05:.001
 if(!start.trim()||!end.trim()||![a,b,duration].every(Number.isFinite))return {loop:null,error:'请输入有效的开始和结束时间。'}
 if(a<0||b>duration||b<=a)return {loop:null,error:'区间必须位于作品时长内，且结束晚于开始。'}
 if(b-a+1e-9<min)return {loop:null,error:hasAudio?'音乐循环至少需要 50 毫秒。':'循环区间至少需要 1 毫秒。'}
 return {loop:{start:a,end:b,enabled},error:''}
}
/** Disabled project loops need not be installed into the real audio source.
 * A validated enabled range is translated into the decoded buffer's bounds.
 * The tiny epsilon permits floating-point representations of exactly 50ms
 * without silently changing any meaningful authored time. */
export function transportLoopFor(loop:ProjectLoop,audioDuration:number):ProjectLoop|null{
 if(!Number.isFinite(audioDuration)||audioDuration<=0)throw new Error('音频长度无效。')
 if(!loop.enabled)return audioDuration>=.05?{enabled:false,start:0,end:audioDuration}:null
 if(!Number.isFinite(loop.start)||!Number.isFinite(loop.end)||loop.start<0||loop.end>audioDuration+.001||loop.end-loop.start+1e-9<.05)throw new Error('循环区间至少 50 毫秒，且不能超出音频。')
 let start=loop.start,end=Math.min(audioDuration,loop.end)
 if(end-start<.05){
  // Only compensate for binary representation, not a materially clipped range.
  if(.05-(end-start)>1e-9)throw new Error('实际解码音频不足以覆盖该循环区间。')
  if(end+1e-9<=audioDuration)end+=1e-9
  else if(start>=1e-9)start-=1e-9
  else throw new Error('音频过短，无法循环播放。')
 }
 if(end-start<.05)throw new Error('音频过短，无法循环播放。')
 return {enabled:true,start,end}
}
export function playbackLoopStart(time:number,loop:ProjectLoop,duration:number){
 if(loop.enabled&&(time<loop.start||time>=loop.end))return loop.start
 return time>=duration?0:Math.max(0,time)
}
