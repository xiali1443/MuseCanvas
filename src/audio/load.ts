import type { AudioAnalysis } from '../contracts/types.js';
import type { AnalysisProgress } from '../analysis/analysis.js';
import type { DecodedAudio } from './decode.js';
import { decodeLocalAudio, ensureNotAborted } from './decode.js';
import type { AnalysisWorkerRequest, AnalysisWorkerResponse } from './analysis.worker.js';
import { AudioAnalysisCache, makeAnalysisCacheKey } from '../analysis/cache.js';
export const sessionAnalysisCache=new AudioAnalysisCache();

export type LoadProgress = Readonly<{phase:'decode'|'cache'|AnalysisProgress['phase'];fraction:number}>;
export interface LoadAudioOptions {signal?:AbortSignal;onProgress?:(progress:LoadProgress)=>void;waveformPoints?:number;workerFactory?:()=>Worker;cache?:AudioAnalysisCache|false}
export type LoadedAudio = DecodedAudio & Readonly<{analysis:AudioAnalysis}>;
/** Copy PCM to an isolated worker; cancellation terminates the worker, even during synchronous DSP. */
export async function analyzeDecodedAudio(decoded:DecodedAudio,options:LoadAudioOptions={}):Promise<AudioAnalysis>{
  ensureNotAborted(options.signal);
  const cache=options.cache===false?undefined:(options.cache??sessionAnalysisCache);
  const key=makeAnalysisCacheKey(decoded.digest,decoded.sampleRate,decoded.channels,decoded.buffer.length,options.waveformPoints);
  const hit=cache?.get(key);
  if(hit){options.onProgress?.({phase:'cache',fraction:1});ensureNotAborted(options.signal);return hit;}
  const channels=Array.from({length:decoded.channels},(_,i)=>new Float32Array(decoded.buffer.getChannelData(i)));
  const worker=options.workerFactory?.()??new Worker(new URL('./analysis.worker.ts',import.meta.url),{type:'module'});
  const result=await new Promise<AudioAnalysis>((resolve,reject)=>{
    let settled=false;
    function cleanup(){worker.terminate();worker.onmessage=null;worker.onerror=null;worker.onmessageerror=null;options.signal?.removeEventListener('abort',abort);}
    function fail(error:unknown){if(settled)return;settled=true;cleanup();reject(error);}
    function abort(){fail(new DOMException('音频分析已取消','AbortError'));}
    worker.onmessage=(event:MessageEvent<AnalysisWorkerResponse>)=>{
      if(settled)return;
      const response=event.data;
      if(!response){fail(new Error('音频分析 Worker 返回空结果。'));return;}
      if(response.kind==='progress'){try{options.onProgress?.(response.progress);}catch(error){fail(error);}return;}
      if(response.kind==='error'){fail(new Error(response.message));return;}
      if(response.kind==='complete'){settled=true;cleanup();resolve(response.analysis);return;}
    };
    worker.onerror=event=>fail(new Error(event.message||'音频分析 Worker 运行失败。'));
    worker.onmessageerror=()=>fail(new Error('浏览器无法读取音频分析结果。'));
    options.signal?.addEventListener('abort',abort,{once:true});
    if(options.signal?.aborted){abort();return;}
    const request:AnalysisWorkerRequest={kind:'analyze',channels,sampleRate:decoded.sampleRate,waveformPoints:options.waveformPoints};
    try{worker.postMessage(request,channels.map(x=>x.buffer as ArrayBuffer));}catch(error){fail(error);}
  });
  ensureNotAborted(options.signal);cache?.put(key,result);return result;
}
/** Single use-case entry; callers own the context and Blob/AudioBuffer, not remote services. */
export async function loadAndAnalyzeAudio(context:BaseAudioContext,file:Blob,options:LoadAudioOptions={}):Promise<LoadedAudio>{
  ensureNotAborted(options.signal);options.onProgress?.({phase:'decode',fraction:0});
  const cache=options.cache===false?undefined:(options.cache??sessionAnalysisCache);
  const decoded=await decodeLocalAudio(context,file,options.signal, Boolean(cache));
  const analysis=await analyzeDecodedAudio(decoded,{...options,onProgress:p=>options.onProgress?.({phase:p.phase,fraction:0.10+0.90*p.fraction})});
  ensureNotAborted(options.signal);return {...decoded,analysis};
}
