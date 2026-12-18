import type {ExportJob} from './index'
import {verifyProjectAsset} from '../project/media'
import {encodeNativeFrames,prepareFrameExport} from './frame-export'
import {base64Length,EXTENDED_EXPORT_LIMITS,extendedFilename} from './extended-settings'
import {parseNativeWebP} from './webp'
import {CARD_PLAYER} from './card-player'
export type CardExportJob=ExportJob & Readonly<{
 /** Exact project-local audio blob, never remote URL; ignored unless embedAudio. */
 audioBlob?:Blob;
 /** Explicit separate user acknowledgment: full original audio bytes embedded,
  * potentially extractable, participant responsible for sharing rights. */
 confirmedEmbedAudio?:boolean;
}>
export type CardExportArtifact=Readonly<{
 blob:Blob;filename:string;mimeType:'text/html';width:number;height:number;
 frameCount:number;durationMs:number;embeddedAudio:boolean;embeddedAudioBytes:number;
}>
const ESC:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
export const escapeCardHTML=(x:string)=>x.replace(/[&<>"']/g,c=>ESC[c]!)
export const safeCardJSON=(x:unknown)=>JSON.stringify(x).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))
const encoder=new TextEncoder()
function b64Bytes(bytes:Uint8Array){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
async function b64Blob(blob:Blob,signal?:AbortSignal){signal?.throwIfAborted();const bytes=new Uint8Array(await blob.arrayBuffer());signal?.throwIfAborted();return b64Bytes(bytes)}
async function scriptHash(){
 if(!globalThis.crypto?.subtle)throw new Error('当前页面缺少安全哈希能力，请在localhost或HTTPS中导出HTML音乐卡片。')
 return b64Bytes(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(CARD_PLAYER))))
}
function shell(title:string,width:number,height:number,embedded:boolean,hash:string){
 const safeTitle=escapeCardHTML(title)
 const notice=embedded?'含完整原始音源（仅播放所选区间），音源可从文件提取。仅在享有使用及分享权限时分发。':'无嵌入音频 · 真实导出画面序列'
 return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'sha256-'+hash+'\'; style-src \'unsafe-inline\'; img-src data: blob:; media-src data: blob:; connect-src \'none\'; object-src \'none\'; worker-src \'none\'; frame-src \'none\'; base-uri \'none\'; form-action \'none\'"><title>'+safeTitle+'</title><style>html{color-scheme:dark;background:#131922;color:#e7eaf0;font-family:system-ui,sans-serif}*{box-sizing:border-box}body{margin:0}main{max-width:1040px;margin:auto;padding:clamp(14px,3vw,32px);text-align:center}header{text-align:left;display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;gap:12px;color:#a7b7ce;font-size:12px;letter-spacing:.16em}h1{font-size:clamp(20px,3vw,30px);letter-spacing:-.02em;font-weight:600;overflow-wrap:anywhere;margin:12px 0 18px}canvas{display:block;max-width:100%;width:auto;height:auto;margin:auto;background:#10151b;border:1px solid #324153;border-radius:7px}section.controls{display:flex;align-items:center;gap:14px;max-width:720px;margin:18px auto}button{font:inherit;color:#101922;background:#c1dae0;border:0;border-radius:4px;padding:9px 18px;white-space:nowrap;cursor:pointer}button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible{outline:2px solid #fff;outline-offset:3px}input{flex:1;min-width:30px;accent-color:#b6d7e0}output{font-variant-numeric:tabular-nums;white-space:nowrap;font-size:12px;color:#c8d3df}p{color:#a8b7c8;line-height:1.6;font-size:13px}#status{min-height:1.6em}audio{display:none}@media(max-width:420px){section.controls{flex-wrap:wrap}output{width:100%;text-align:right}}</style></head><body><main><header><span>MUSECANVAS</span><span>离线音乐卡片</span></header><h1>'+safeTitle+'</h1><canvas id="art" width="'+width+'" height="'+height+'" aria-label="实际导出的动态视觉作品"></canvas><section class="controls"><button id="toggle" aria-pressed="false" disabled>播放</button><input id="seek" type="range" min="0" step="1" disabled aria-label="播放进度"><output id="time">0.00s</output></section><p id="status" role="status">正在准备画面…</p><p id="notice">'+notice+'</p><audio id="audio" preload="none"></audio></main><script type="application/json" id="mc-data">'
}
/** Self-contained, offline, actual rendered still sequence plus fixed playback
 * script. No executable user content and no external data references. */
export async function exportProjectCard(job:CardExportJob):Promise<CardExportArtifact>{
 const context=prepareFrameExport(job,'html'),{project,settings,frames,durationMs,report}=context,{width,height}=settings.viewport,L=EXTENDED_EXPORT_LIMITS
 const parts:BlobPart[]=[];let audio:{mime:string;base64:string}|null=null,embeddedAudioBytes=0
 try{
   report('prepare',0,1)
   if(settings.embedAudio){
     if(job.confirmedEmbedAudio!==true)throw new Error('请明确确认将完整本地音源嵌入HTML文件后再导出。')
     const asset=project.assets.find(a=>a.id===project.audioAssetId&&a.kind==='audio'),blob=job.audioBlob
     if(!asset||!(blob instanceof Blob)||blob.size<1||blob.size>L.cardAudioBytes)throw new Error('需提供当前工程的有效本地音源，最大16MiB。')
     const validated=await verifyProjectAsset(asset,blob,job.signal)
     if(validated.duration===undefined||validated.duration+.025<settings.end)throw new Error('原音源实际时长不足所选导出区间。')
     if(typeof document!=='undefined'&&!document.createElement('audio').canPlayType(validated.mime))throw new Error('当前浏览器不能播放该音频格式，请使用本地兼容音源或无声卡片。')
     embeddedAudioBytes=validated.blob.size;audio={mime:validated.mime,base64:await b64Blob(validated.blob,job.signal)}
   }
   const hash=await scriptHash();job.signal?.throwIfAborted()
   const prefix=shell(project.title,width,height,!!audio,hash)+safeCardJSON({width,height,start:settings.start,durationMs,delays:frames.map(f=>f.delayMs),audio}).slice(0,-1)+',"frames":['
   const suffix=']}</script><script>'+CARD_PLAYER+'</script></body></html>'
   let bytes=encoder.encode(prefix).byteLength+encoder.encode(suffix).byteLength
   if(bytes>L.cardBytes)throw new Error('HTML卡片内嵌音频超过文件预算。')
   parts.push(new Blob([prefix]));audio=null
   await encodeNativeFrames(job,context,async(blob,f)=>{
     // Verify actual static native format and dimensions; no arbitrary image
     // URLs or arbitrary uploaded metadata in this rendered sequence.
     await parseNativeWebP(blob,width,height);job.signal?.throwIfAborted()
     const predicted=base64Length(blob.size)+2+(f.index?1:0)
     if(bytes+predicted>L.cardBytes)throw new Error('HTML音乐卡片超过44MiB，已停止编码，请降低导出规格或关闭音频嵌入。')
     const base64=await b64Blob(blob,job.signal)
     parts.push(new Blob([f.index?',':'','"',base64,'"']));bytes+=predicted
   })
   report('pack',0,1)
   parts.push(suffix)
   const blob=new Blob(parts,{type:'text/html'})
   if(blob.size!==bytes||blob.size>L.cardBytes)throw new Error('HTML音乐卡片大小校验失败。')
   report('pack',1,1);report('complete',frames.length,frames.length)
   return {blob,filename:extendedFilename(project.title,'html'),mimeType:'text/html',width,height,frameCount:frames.length,durationMs,embeddedAudio:settings.embedAudio,embeddedAudioBytes}
 }finally{parts.length=0;audio=null}
}
