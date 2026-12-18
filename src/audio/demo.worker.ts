import { generateDemoMusicBytes } from './demo-synth.js';
const scope=self as unknown as {onmessage:((event:MessageEvent<{kind:'generate'}>)=>void)|null;postMessage:(response:{kind:'complete';bytes:ArrayBuffer}|{kind:'error';message:string},transfer?:Transferable[])=>void};
scope.onmessage=event=>{
  if(event.data?.kind!=='generate')return;
  try{const bytes=generateDemoMusicBytes().buffer as ArrayBuffer;scope.postMessage({kind:'complete',bytes},[bytes]);}
  catch(error){scope.postMessage({kind:'error',message:error instanceof Error?error.message:'原创示例音频生成失败。'});}
};
