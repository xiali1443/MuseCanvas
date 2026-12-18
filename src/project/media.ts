import type {Asset} from '../contracts/types'
import {LIMITS} from '../contracts/validate'
import {decodeLocalAudio} from '../audio/decode'
import {checkAbort,ProjectStorageError} from './errors'

export const PROJECT_MEDIA_LIMITS=Object.freeze({maxImageEdge:8192,maxImagePixels:32*1024*1024,maxLyricsBytes:1024*1024})
export const SHA256_RE=/^[a-f0-9]{64}$/
const bytesEqual=(a:Uint8Array,b:readonly number[])=>a.length===b.length&&b.every((x,i)=>a[i]===x)
const text=(a:Uint8Array,off:number,end:number)=>String.fromCharCode(...a.slice(off,end))
const bad=(message:string,asset?:Asset):never=>{throw new ProjectStorageError('invalid',asset?`${asset.name}：${message}`:message)}
const mimeAliases:Readonly<Record<string,string>>=Object.freeze({'audio/x-wav':'audio/wav','audio/wave':'audio/wav','audio/x-m4a':'audio/mp4','image/jpg':'image/jpeg','text/lrc':'text/plain','application/lrc':'text/plain'})
export function normalizeAssetMime(mime:string,kind:Asset['kind']):string{return kind==='lyrics'&&mime==='application/octet-stream'?'text/plain':Object.hasOwn(mimeAliases,mime)?mimeAliases[mime]!:mime}
function assetSize(blob:Blob){if(!(blob instanceof Blob)||blob.size<1||blob.size>LIMITS.assetBytes)bad('素材为空或超过 64MiB 本地上限。')}
function imageBounds(w:number,h:number):void{if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>PROJECT_MEDIA_LIMITS.maxImageEdge||h>PROJECT_MEDIA_LIMITS.maxImageEdge||w*h>PROJECT_MEDIA_LIMITS.maxImagePixels)bad('图像像素尺寸超出安全上限（最长边 8192px、3277 万像素）。')}
async function preflightJpeg(blob:Blob):Promise<void>{
  const a=new Uint8Array(await blob.slice(0,Math.min(blob.size,1024*1024)).arrayBuffer());let pos=2
  const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf])
  while(pos<a.length){
    if(a[pos++]!==0xff)break
    while(a[pos]===0xff)pos++
    const marker=a[pos++]!
    if(marker===0xd9||marker===0xda)break
    if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue
    if(pos+2>a.length)break
    const len=(a[pos]!<<8)|a[pos+1]!
    if(len<2||pos+len>a.length)break
    if(sof.has(marker)){
      if(len<8)bad('JPEG SOF 长度无效。')
      imageBounds((a[pos+5]!<<8)|a[pos+6]!, (a[pos+3]!<<8)|a[pos+4]!)
      return
    }
    pos+=len
  }
  bad('JPEG 未在受限头部范围内声明有效像素尺寸。')
}
function preflightWebP(b:Uint8Array,blob:Blob):void{
  const view=new DataView(b.buffer,b.byteOffset,b.byteLength)
  if(b.length<26||view.getUint32(4,true)+8!==blob.size)bad('WebP 文件头或长度无效。')
  const chunk=text(b,12,16)
  if(chunk==='VP8X'){
    if(b.length<30)bad('WebP 扩展头无效。')
    if(b[20]!&2)bad('请选择静态 WebP 图片，不支持已有动画。')
    const u24=(i:number)=>b[i]!|(b[i+1]!<<8)|(b[i+2]!<<16)
    imageBounds(u24(24)+1,u24(27)+1);return
  }
  if(chunk==='VP8 '&&b.length>=30&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a){imageBounds((b[26]!|b[27]!<<8)&0x3fff,(b[28]!|b[29]!<<8)&0x3fff);return}
  if(chunk==='VP8L'&&b.length>=25&&b[20]===0x2f){const bits=view.getUint32(21,true);imageBounds((bits&0x3fff)+1,((bits>>>14)&0x3fff)+1);return}
  bad('WebP 像素尺寸头无效。')
}
export async function sniffProjectMedia(blob:Blob,kind:Asset['kind']):Promise<string>{
  assetSize(blob)
  const b=new Uint8Array(await blob.slice(0,32).arrayBuffer())
  if(kind==='image'){
    if(b.length>=24&&bytesEqual(b.slice(0,8),[137,80,78,71,13,10,26,10])&&text(b,12,16)==='IHDR'){
      const v=new DataView(b.buffer,b.byteOffset,b.byteLength);imageBounds(v.getUint32(16),v.getUint32(20));return 'image/png'
    }
    if(b[0]===0xff&&b[1]===0xd8&&b[2]===0xff){await preflightJpeg(blob);return 'image/jpeg'}
    if(text(b,0,4)==='RIFF'&&text(b,8,12)==='WEBP'){preflightWebP(b,blob);return 'image/webp'}
  }else if(kind==='audio'){
    if(text(b,0,4)==='RIFF'&&text(b,8,12)==='WAVE')return 'audio/wav'
    if(text(b,0,3)==='ID3')return 'audio/mpeg'
    if(b[0]===0xff&&((b[1]??0)&0xf6)===0xf0)return 'audio/aac'
    if(b[0]===0xff&&((b[1]??0)&0xe0)===0xe0&&((b[1]??0)&0x18)!==0x08&&((b[1]??0)&0x06)!==0&&((b[2]??0)&0xf0)!==0xf0)return 'audio/mpeg'
    if(text(b,4,8)==='ftyp')return 'audio/mp4'
    if(text(b,0,4)==='OggS')return 'audio/ogg'
    if(text(b,0,4)==='fLaC')return 'audio/flac'
    if(bytesEqual(b.slice(0,4),[0x1a,0x45,0xdf,0xa3])){
      const header=new Uint8Array(await blob.slice(0,4096).arrayBuffer());if(text(header,0,header.length).includes('webm'))return 'audio/webm'
    }
  }else if(kind==='lyrics'){
    if(blob.size>PROJECT_MEDIA_LIMITS.maxLyricsBytes)bad('歌词文本超过 1MiB。')
    let s:string;try{s=new TextDecoder('utf-8',{fatal:true}).decode(await blob.arrayBuffer())}catch{bad('歌词必须是有效 UTF-8 纯文本。')}
    if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s!)||/<\s*(?:script|html|svg|iframe)\b/i.test(s!))bad('歌词包含非纯文本内容。')
    return 'text/plain'
  }
  return bad('文件签名与受支持的图片、音乐或歌词格式不符。')
}

export async function sha256Blob(blob:Blob,signal?:AbortSignal):Promise<string>{
  assetSize(blob);checkAbort(signal)
  if(!globalThis.crypto?.subtle)throw new ProjectStorageError('unavailable','当前浏览器缺少安全内容哈希能力。请通过 HTTPS 或 localhost 打开 MuseCanvas。')
  const a=await blob.arrayBuffer();checkAbort(signal)
  const d=await crypto.subtle.digest('SHA-256',a);checkAbort(signal)
  return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,'0')).join('')
}

type VerifiedBlob=Readonly<{kind:Asset['kind'];mime:string;sha256:string;blob:Blob;width?:number;height?:number;duration?:number}>
// Blob is immutable; cache only completed, successfully decoded bytes. Cancellation/failure
// never caches the in-flight result; no persistent or global media copy outside local IDB.
const verified=new WeakMap<Blob,VerifiedBlob>()
async function inspectBlob(blob:Blob,kind:Asset['kind'],signal?:AbortSignal):Promise<VerifiedBlob>{
  checkAbort(signal);assetSize(blob)
  const known=verified.get(blob);if(known){if(known.kind!==kind)bad('同一素材声明了冲突的媒体类型。');return known}
  const mime=await sniffProjectMedia(blob,kind);checkAbort(signal)
  const normalized=blob.type===mime?blob:blob.slice(0,blob.size,mime);let width:number|undefined,height:number|undefined,duration:number|undefined
  if(kind==='image'){
    if(typeof createImageBitmap!=='function')throw new ProjectStorageError('unavailable','当前浏览器没有可用的本地图像解码接口，无法校验工程素材。')
    let bitmap:ImageBitmap;try{bitmap=await createImageBitmap(normalized)}catch{throw new ProjectStorageError('invalid','工程中的图片无法实际解码。')}
    try{imageBounds(bitmap.width,bitmap.height);width=bitmap.width;height=bitmap.height}finally{bitmap.close()}
    checkAbort(signal)
  }else if(kind==='audio'){
    if(typeof OfflineAudioContext!=='function')throw new ProjectStorageError('unavailable','当前浏览器没有可用的本地音频解码接口，无法校验工程素材。')
    // Validation only, never substitute this lower-rate AudioBuffer for full-rate editor playback.
    // Shared decodeLocalAudio preflights duration and bounds actual PCM.
    const context=new OfflineAudioContext(1,1,24000)
    const decoded=await decodeLocalAudio(context,normalized,signal,false);duration=decoded.duration;checkAbort(signal)
  }
  const sha256=await sha256Blob(normalized,signal)
  const result:VerifiedBlob={kind,mime,sha256,blob:normalized,...(width!==undefined?{width,height}:{}),...(duration!==undefined?{duration}:{})}
  verified.set(blob,result);if(normalized!==blob)verified.set(normalized,result)
  return result
}
export async function verifyProjectAsset(asset:Asset,blob:Blob,signal?:AbortSignal):Promise<VerifiedBlob>{
  checkAbort(signal)
  if(!(blob instanceof Blob)||blob.size!==asset.byteLength)bad('实际文件字节数与项目声明不一致。',asset)
  const info=await inspectBlob(blob,asset.kind,signal);checkAbort(signal)
  if(info.mime!==normalizeAssetMime(asset.mime,asset.kind))bad('实际文件类型与项目声明不一致。',asset)
  if(asset.sha256!==undefined&&asset.sha256!==info.sha256)bad('素材内容哈希校验失败。',asset)
  if(asset.kind==='image'&&asset.width!==undefined&&(asset.width!==info.width||asset.height!==info.height))bad('实际解码图片尺寸和项目声明不符。',asset)
  if(asset.kind==='audio'&&asset.duration!==undefined&&(info.duration===undefined||Math.abs(asset.duration-info.duration)>.025))bad('实际解码音频时长和项目声明不符。',asset)
  return info
}
