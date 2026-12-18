/** Local original demo asset, sync utility for reproducible testing and an async
 * production Worker path so first-time synthesis never blocks UI interaction. */
import { generateDemoMusicBytes } from './demo-synth.js';
import { ensureNotAborted } from './decode.js';
export { DEMO_MUSIC_KEY, DEMO_MUSIC_NAME, DEMO_MUSIC_BPM, DEMO_MUSIC_DURATION, synthesizeDemoPCM } from './demo-synth.js';
let waveformCache:Uint8Array|undefined;
/** Synchronous utility, preferably use Worker-backed async entry in UI. */
export function createDemoMusicBlob():Blob{
  if(!waveformCache)waveformCache=generateDemoMusicBytes();
  return new Blob([waveformCache],{type:'audio/wav'});
}
export interface DemoMusicOptions {signal?:AbortSignal;workerFactory?:()=>Worker}
/** Abortable local synthesis. The Worker builds real WAV bytes; no network/API use.
 * Concurrent first requests may use separate workers so canceling one requester
 * never cancels another. Successful results are cached within this JS session. */
export async function createDemoMusicBlobAsync(options:DemoMusicOptions={}):Promise<Blob>{
  ensureNotAborted(options.signal);
  if(waveformCache)return new Blob([waveformCache],{type:'audio/wav'});
  if(typeof Worker==='undefined'&&!options.workerFactory){
    // Pure Node/unsupported-worker fallback; normal Vite browser uses Worker.
    await new Promise<void>(resolve=>setTimeout(resolve,0));ensureNotAborted(options.signal);return createDemoMusicBlob();
  }
  const worker=options.workerFactory?.()??new Worker(new URL('./demo.worker.ts',import.meta.url),{type:'module'});
  const bytes=await new Promise<ArrayBuffer>((resolve,reject)=>{
    let settled=false;
    const cleanup=()=>{worker.terminate();worker.onmessage=null;worker.onerror=null;worker.onmessageerror=null;options.signal?.removeEventListener('abort',abort);};
    const fail=(error:unknown)=>{if(settled)return;settled=true;cleanup();reject(error);};
    const abort=()=>fail(new DOMException('原创示例生成已取消','AbortError'));
    options.signal?.addEventListener('abort',abort,{once:true});
    if(options.signal?.aborted){abort();return;}
    worker.onmessage=(event:MessageEvent<{kind:'complete';bytes:ArrayBuffer}|{kind:'error';message:string}>)=>{
      if(settled)return;const response=event.data;
      if(response?.kind==='error'){fail(new Error(response.message));return;}
      if(response?.kind!=='complete'||!(response.bytes instanceof ArrayBuffer)||response.bytes.byteLength!==2880044){fail(new Error('原创示例音频 Worker 返回无效 WAV。'));return;}
      settled=true;cleanup();resolve(response.bytes);
    };
    worker.onerror=event=>fail(new Error(event.message||'原创示例 Worker 失败。'));
    worker.onmessageerror=()=>fail(new Error('无法读取原创示例 WAV。'));
    try{worker.postMessage({kind:'generate'});}catch(error){fail(error);}
  });
  ensureNotAborted(options.signal);waveformCache=new Uint8Array(bytes);return new Blob([waveformCache],{type:'audio/wav'});
}
