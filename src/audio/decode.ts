import { MAX_AUDIO_BYTES, MAX_ANALYSIS_SECONDS } from '../analysis/constants.js';
import { validatePCM } from '../analysis/pcm.js';

export type DecodedAudio = Readonly<{buffer:AudioBuffer;duration:number;sampleRate:number;channels:number;digest?:string}>;
export function ensureNotAborted(signal?:AbortSignal):void {if(signal?.aborted)throw new DOMException('音频操作已取消','AbortError');}
/** Cheap best-effort metadata duration precheck to refuse common very long
 * compressed recordings before full PCM allocation. Invalid/unsupported metadata
 * falls through to authoritative Web Audio decode. Never trusts extension alone. */
async function rejectOversizeDuration(file:Blob,signal?:AbortSignal):Promise<void>{
  if(typeof Audio==='undefined'||typeof URL.createObjectURL!=='function')return;
  ensureNotAborted(signal);
  const url=URL.createObjectURL(file),media=new Audio();media.preload='metadata';
  const duration=await new Promise<number>((resolve,reject)=>{
    let done=false;const timer=setTimeout(()=>finish(NaN),1800);
    function cleanup(){clearTimeout(timer);media.onloadedmetadata=null;media.onerror=null;signal?.removeEventListener('abort',abort);media.removeAttribute('src');media.load();URL.revokeObjectURL(url);}
    function finish(value:number){if(done)return;done=true;cleanup();resolve(value);}
    function abort(){if(done)return;done=true;cleanup();reject(new DOMException('音频操作已取消','AbortError'));}
    signal?.addEventListener('abort',abort,{once:true});
    media.onloadedmetadata=()=>finish(media.duration);media.onerror=()=>finish(NaN);
    if(signal?.aborted){abort();return;}media.src=url;
  });
  ensureNotAborted(signal);
  if(Number.isFinite(duration)&&duration>MAX_ANALYSIS_SECONDS+.08)throw new RangeError(`音频时长超过 ${MAX_ANALYSIS_SECONDS} 秒本地处理限制。`);
}
/** Decode a complete local Blob with the active context, whose sample rate Web Audio
 *  applies during decode. No network or untrusted remote URL. Browser-supported encodings
 *  are discovered by actual decoding rather than guessed from file extension alone. */
export async function decodeLocalAudio(context:BaseAudioContext,file:Blob,signal?:AbortSignal,hash=false):Promise<DecodedAudio>{
  ensureNotAborted(signal);
  if(!(file instanceof Blob)||file.size<1)throw new Error('音频文件为空或无效。');
  if(file.size>MAX_AUDIO_BYTES)throw new RangeError(`音频文件超过 ${(MAX_AUDIO_BYTES/1024/1024).toFixed(0)} MB 本地处理限制。`);
  await rejectOversizeDuration(file,signal);
  const bytes=await file.arrayBuffer();ensureNotAborted(signal);
  let digest:string|undefined;
  if(hash&&globalThis.crypto?.subtle){try{const hashBytes=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes));digest=Array.from(hashBytes,x=>x.toString(16).padStart(2,'0')).join('');}catch{/* Cache is optional; do not block local decode. */}}
  ensureNotAborted(signal);
  let buffer:AudioBuffer;
  try{buffer=await context.decodeAudioData(bytes);}catch(error){
    ensureNotAborted(signal);
    const detail=error instanceof Error?error.message:'';
    throw new Error('无法解码音频。请尝试此浏览器支持的完整 WAV、MP3 或其他音频文件。'+(detail?` (${detail})`:''));
  }
  ensureNotAborted(signal);
  validatePCM(Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)),buffer.sampleRate);
  return {buffer,duration:buffer.duration,sampleRate:buffer.sampleRate,channels:buffer.numberOfChannels,digest};
}
