import type { AudioAnalysis } from '../contracts/types.js';
import { ANALYSIS_VERSION, MAX_ANALYSIS_SECONDS, ANALYSIS_RATE, FRAME_STEP } from './constants.js';
import { FRAME_STRIDE } from './analysis.js';

/** Session-local cache key. Caller hashes actual input bytes; no path/filename inference. */
export function makeAnalysisCacheKey(digest:string|undefined,decodedSampleRate:number,channels:number,decodedLength:number,waveformPoints=2048):string|null{
  if(!digest||!/^([a-f0-9]{64})$/i.test(digest)||!Number.isFinite(decodedSampleRate)||decodedSampleRate<=0||!Number.isInteger(channels)||channels<1||channels>2||!Number.isInteger(decodedLength)||decodedLength<=0)return null;
  const points=Math.max(1,Math.min(decodedLength,Math.trunc(Number.isFinite(waveformPoints)?waveformPoints:2048),8192));
  return `v${ANALYSIS_VERSION}:${digest.toLowerCase()}:${decodedSampleRate}:${channels}:${decodedLength}:p${points}`;
}
export function estimateAnalysisBytes(data:AudioAnalysis):number{
  return data.frames.byteLength+data.waveform.min.byteLength+data.waveform.max.byteLength+data.beats.length*8+data.highEnergySegments.length*32+512;
}
/** Validate a structured-clone result before accepting into cache. Raw project
 *  import never installs arbitrary analysis frames; source audio can be reanalyzed. */
export function isValidAnalysis(data:AudioAnalysis):boolean{
  if(!data||!Number.isFinite(data.duration)||data.duration<=0||data.duration>MAX_ANALYSIS_SECONDS||data.sampleRate!==ANALYSIS_RATE||data.frameStep!==FRAME_STEP||data.frameStride!==FRAME_STRIDE||!(data.frames instanceof Float32Array)||data.frames.length%FRAME_STRIDE!==0||data.frames.length/FRAME_STRIDE!==Math.max(2,Math.ceil(data.duration/data.frameStep)+1))return false;
  if(!data.frames.every(x=>Number.isFinite(x)&&x>=0&&x<=1))return false;
  const w=data.waveform;
  if(!w||!(w.min instanceof Float32Array)||!(w.max instanceof Float32Array)||!w.min.length||w.min.length!==w.max.length||!Number.isFinite(w.stepSec)||w.stepSec<=0)return false;
  for(let i=0;i<w.min.length;i++)if(!Number.isFinite(w.min[i])||!Number.isFinite(w.max[i])||w.min[i]! < -1||w.max[i]! >1||w.min[i]! >w.max[i]!)return false;
  if(data.bpm!==null&&(!Number.isFinite(data.bpm)||data.bpm<=0))return false;
  if(!Number.isFinite(data.bpmConfidence)||data.bpmConfidence<0||data.bpmConfidence>1||!Array.isArray(data.beats)||!Array.isArray(data.highEnergySegments)||!data.bandBalance)return false;
  let previous=-Infinity;
  for(const t of data.beats){if(!Number.isFinite(t)||t<0||t>=data.duration||t<=previous)return false;previous=t;}
  for(const range of data.highEnergySegments)if(!Number.isFinite(range.start)||!Number.isFinite(range.end)||!Number.isFinite(range.score)||range.start<0||range.end<=range.start||range.end>data.duration||range.score<0||range.score>1)return false;
  const values=[data.bandBalance.low,data.bandBalance.mid,data.bandBalance.high];
  if(!values.every(x=>Number.isFinite(x)&&x>=0&&x<=1))return false;
  const total=values.reduce((s,x)=>s+x,0);return total<1e-5||Math.abs(total-1)<1e-5;
}
/** Bounded LRU; typed-array data is read-only by contract, no duplicated PCM or blobs. */
export class AudioAnalysisCache {
  private entries=new Map<string,{value:AudioAnalysis;bytes:number}>();private bytes=0;
  constructor(readonly limitBytes=24*1024*1024){if(!Number.isFinite(limitBytes)||limitBytes<1024)throw new RangeError('Invalid audio cache budget');}
  get size():number{return this.entries.size;}
  get byteLength():number{return this.bytes;}
  get(key:string|null):AudioAnalysis|undefined{
    if(!key)return undefined;const item=this.entries.get(key);if(!item)return undefined;
    this.entries.delete(key);this.entries.set(key,item);return item.value;
  }
  put(key:string|null,value:AudioAnalysis):boolean{
    if(!key||!isValidAnalysis(value))return false;
    const bytes=estimateAnalysisBytes(value);if(bytes>this.limitBytes)return false;
    const old=this.entries.get(key);if(old){this.bytes-=old.bytes;this.entries.delete(key);}
    while(this.bytes+bytes>this.limitBytes&&this.entries.size){const first=this.entries.keys().next().value;if(first===undefined)break;const item=this.entries.get(first)!;this.bytes-=item.bytes;this.entries.delete(first);}
    this.entries.set(key,{value,bytes});this.bytes+=bytes;return true;
  }
  clear():void{this.entries.clear();this.bytes=0;}
}
