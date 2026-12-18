import { analyzePCM } from '../analysis/analysis.js';
import type { AnalysisProgress } from '../analysis/analysis.js';
import type { AudioAnalysis } from '../contracts/types.js';
export type AnalysisWorkerRequest = Readonly<{kind:'analyze';channels:Float32Array[];sampleRate:number;waveformPoints?:number}>;
export type AnalysisWorkerResponse = Readonly<
  | {kind:'progress';progress:AnalysisProgress}
  | {kind:'complete';analysis:AudioAnalysis}
  | {kind:'error';message:string}
>;
// This module is emitted as a module worker by Vite. It has no DOM dependency.
const scope=self as unknown as {onmessage:((event:MessageEvent<AnalysisWorkerRequest>)=>void)|null;postMessage:(event:AnalysisWorkerResponse,transfer?:Transferable[])=>void};
scope.onmessage=(event)=>{
  const input=event.data;
  if(!input||input.kind!=='analyze')return;
  try {
    const analysis=analyzePCM(input.channels,input.sampleRate,{waveformPoints:input.waveformPoints,onProgress:progress=>scope.postMessage({kind:'progress',progress})});
    scope.postMessage({kind:'complete',analysis},[analysis.frames.buffer as ArrayBuffer,analysis.waveform.min.buffer as ArrayBuffer,analysis.waveform.max.buffer as ArrayBuffer]);
  }catch(error){scope.postMessage({kind:'error',message:error instanceof Error?error.message:'音频分析失败。'});}
};
