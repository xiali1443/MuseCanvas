import type {AudioAnalysis} from '../contracts'
import type {DecodedAudio} from '../audio/decode'
import {FRAME_STRIDE} from '../analysis/analysis'
import {ANALYSIS_RATE,FRAME_STEP,SILENCE_RMS} from '../analysis/constants'
import {validatePCM} from '../analysis/pcm'

export type SongProfile=Readonly<{
 durationSec:number;channels:number;sampleRate:number;rms:number;peak:number;silent:boolean
 bandPower:Readonly<{low:number;mid:number;high:number}>|null
 tempo:Readonly<{bpm:number;confidence:number}>|null
 highEnergyCandidates:readonly Readonly<{startSec:number;endSec:number;score:number}>[]|null
 segments:readonly Readonly<{startSec:number;endSec:number;rms:number;meanEnergy:number|null}>[]
 analysisStatus:'measured'|'unavailable'
}>
export class SongAIError extends Error {constructor(message:string){super(message);this.name='SongAIError'}}
export function freezeData<T>(value:T):T{
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  Object.values(value).forEach(freezeData);Object.freeze(value)
 }
 return value
}
const profiles=new WeakMap<SongProfile,{buffer:AudioBuffer;analysis:AudioAnalysis|null}>()
const round=(n:number,places=6)=>Math.round(n*10**places)/10**places
const unit=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1
function measured(analysis:AudioAnalysis|null,duration:number):analysis is AudioAnalysis{
 if(!analysis||!Number.isFinite(analysis.duration)||Math.abs(analysis.duration-duration)>.03
   ||analysis.sampleRate!==ANALYSIS_RATE||analysis.frameStep!==FRAME_STEP||analysis.frameStride!==FRAME_STRIDE
   ||!(analysis.frames instanceof Float32Array)
   ||analysis.frames.length!==Math.max(2,Math.ceil(analysis.duration/FRAME_STEP)+1)*FRAME_STRIDE
   ||!analysis.bandBalance||![analysis.bandBalance.low,analysis.bandBalance.mid,analysis.bandBalance.high].every(unit)
   ||!Array.isArray(analysis.highEnergySegments)||analysis.highEnergySegments.length>12
   ||!analysis.highEnergySegments.every(s=>s&&Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.start>=0&&s.end>s.start&&s.end<=duration+.001&&unit(s.score))
   ||!Array.isArray(analysis.beats)||!unit(analysis.bpmConfidence))return false
 const sum=analysis.bandBalance.low+analysis.bandBalance.mid+analysis.bandBalance.high
 if(sum!==0&&Math.abs(sum-1)>1e-5)return false
 // Check all measured scalar feature columns used by this module, not arbitrary data.
 for(let i=0;i<analysis.frames.length;i+=FRAME_STRIDE)for(let j=0;j<6;j++)if(!unit(analysis.frames[i+j]))return false
 return true
}
/** Exactly measured channel-power RMS/peak; no downsampling, no channel
 * cancellation, no identifiers or raw waveform in the returned profile.
 * Caller must bind analysis to this decoded audio, not just its duration. */
export function summarizeSong(decoded:DecodedAudio,analysis:AudioAnalysis|null):SongProfile{
 const buffer=decoded?.buffer
 if(!buffer||typeof buffer.getChannelData!=='function'||![1,2].includes(buffer.numberOfChannels)||buffer.numberOfChannels!==decoded.channels||buffer.sampleRate!==decoded.sampleRate)throw new SongAIError('请选择已成功解码的本地音乐')
 const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i))
 if(channels.some(c=>!(c instanceof Float32Array)))throw new SongAIError('音乐PCM格式无效')
 const duration=validatePCM(channels,buffer.sampleRate),count=channels[0]!.length
 if(duration<.001||!Number.isFinite(decoded.duration)||Math.abs(decoded.duration-duration)>.001)throw new SongAIError('音乐解码时长不一致')
 const analysisOk=measured(analysis,duration),segmentCount=Math.min(8,count)
 let total=0,peak=0
 const segments:Array<{startSec:number;endSec:number;rms:number;meanEnergy:number|null}>=[]
 for(let k=0;k<segmentCount;k++){
  const begin=Math.floor(k*count/segmentCount),end=Math.floor((k+1)*count/segmentCount)
  let square=0
  for(const c of channels)for(let i=begin;i<end;i++){
   const sample=c[i]!
   if(!Number.isFinite(sample))throw new SongAIError('解码音乐存在无效PCM数值，请重新导入')
   square+=sample*sample;peak=Math.max(peak,Math.abs(sample))
  }
  total+=square
  const startSec=begin/buffer.sampleRate,endSec=end/buffer.sampleRate
  let meanEnergy:number|null=null
  if(analysisOk){
   // Assign the measured frame centers to disjoint windows; no invented
   // extrapolation if a very short window contains no measured frame.
   const lo=Math.max(0,Math.ceil(startSec/analysis.frameStep-1e-9))
   const hi=Math.min(analysis.frames.length/FRAME_STRIDE,Math.ceil(endSec/analysis.frameStep-1e-9))
   if(hi>lo){let energy=0;for(let i=lo;i<hi;i++)energy+=analysis.frames[i*FRAME_STRIDE]!;meanEnergy=round(energy/(hi-lo))}
  }
  segments.push({startSec:round(startSec),endSec:round(endSec),rms:round(Math.sqrt(square/((end-begin)*channels.length))),meanEnergy})
 }
 const rms=Math.sqrt(total/(count*channels.length))
 if(!Number.isFinite(rms)||!Number.isFinite(peak))throw new SongAIError('音乐PCM数值超出处理范围')
 const silent=rms<SILENCE_RMS
 const bpmConf=analysisOk&&analysis.bpmConfidence>=.60&&analysis.bpm!==null&&Number.isFinite(analysis.bpm)&&analysis.bpm>=48&&analysis.bpm<=216&&analysis.beats.length>=4
  &&analysis.beats.every((b,i)=>Number.isFinite(b)&&b>=0&&b<=duration&&(i===0||b>analysis.beats[i-1]!))
 const result:SongProfile=freezeData({
   durationSec:round(duration),channels:channels.length,sampleRate:buffer.sampleRate,rms:round(rms),peak:round(peak),silent,
   bandPower:analysisOk?{low:round(analysis.bandBalance.low),mid:round(analysis.bandBalance.mid),high:round(analysis.bandBalance.high)}:null,
   tempo:!silent&&bpmConf?{bpm:analysis.bpm!,confidence:round(analysis.bpmConfidence)}:null,
   highEnergyCandidates:analysisOk?analysis.highEnergySegments.map(s=>({startSec:round(s.start),endSec:round(s.end),score:round(s.score)})):null,
   segments,analysisStatus:analysisOk?'measured':'unavailable'
 })
 profiles.set(result,{buffer,analysis});return result
}
export function requireMeasuredProfile(profile:SongProfile){
 if(!profiles.has(profile)||profile.analysisStatus!=='measured')throw new SongAIError('请先完成当前歌曲的本地真实声学分析')
}

/** Non-exported raw source identities stay in a local WeakMap, never in the
 * outgoing summary. Avoid a stale same-duration track matching by length alone. */
export function assertSongProfileSource(profile:SongProfile,decoded:DecodedAudio,analysis:AudioAnalysis|null):void{
 requireMeasuredProfile(profile)
 const source=profiles.get(profile)
 if(source?.buffer!==decoded?.buffer||source.analysis!==analysis)throw new SongAIError('音乐或分析结果已经更换，请重新创建歌曲视觉方案')
}
