import {SongAIError} from './profile'
import {songProfileForPlan,validateSongVisualPlan} from './plan'
import type {SongVisualPlan} from './plan'
import {makeSongRequest,runSongRequest,serviceConfig} from './network'
import type {PreparedSongRequest,SongRequestOptions,SongServiceConfig} from './network'

export const SONG_IMAGE_SIZES=['1024x1024','1536x1024','1024x1536'] as const
export type SongImageSize=typeof SONG_IMAGE_SIZES[number]
export type SongImageServiceConfig=SongServiceConfig&Readonly<{imageResponseFormat?:'b64_json'|'implicit-b64'}>
export type SongImageMime='image/png'|'image/jpeg'|'image/webp'
export type GeneratedSongImage=Readonly<{file:File;width:number;height:number;mime:SongImageMime}>
export type PreparedSongImageRequest=PreparedSongRequest&Readonly<{kind:'song-image';size:SongImageSize}>
type Header=Readonly<{mime:SongImageMime;width:number;height:number}>
const maxImageBytes=16*1024*1024,maxResponseBytes=24*1024*1024
const bad=():never=>{throw new SongAIError('生图服务必须返回真实、完整且不含动画的 PNG、JPEG 或 WebP 图片')}
const eq=(x:Uint8Array,offset:number,values:readonly number[])=>values.every((n,i)=>x[offset+i]===n)
const tag=(x:Uint8Array,offset:number)=>String.fromCharCode(...x.subarray(offset,offset+4))
const crcTable=Uint32Array.from({length:256},(_,i)=>{let x=i;for(let j=0;j<8;j++)x=(x&1)?(x>>>1)^0xedb88320:x>>>1;return x>>>0})
function crc(bytes:Uint8Array,start:number,end:number){let c=0xffffffff;for(let i=start;i<end;i++)c=(c>>>8)^crcTable[(c^bytes[i]!)&0xff]!;return (c^0xffffffff)>>>0}
function png(x:Uint8Array,d:DataView):Header{
 if(x.length<45)return bad()
 let pos=8,width=0,height=0,seenIDAT=false,seenEnd=false
 while(pos<x.length){
  if(pos+12>x.length)return bad()
  const size=d.getUint32(pos),type=tag(x,pos+4),end=pos+12+size
  if(end>x.length||crc(x,pos+4,end-4)!==d.getUint32(end-4))return bad()
  if(type==='acTL'||type==='fcTL'||type==='fdAT')return bad() // APNG not supported
  if(pos===8){
   if(type!=='IHDR'||size!==13)return bad()
   width=d.getUint32(pos+8);height=d.getUint32(pos+12)
  }else if(type==='IHDR')return bad()
  if(type==='IDAT')seenIDAT=true
  if(type==='IEND'){if(size!==0||end!==x.length)return bad();seenEnd=true;break}
  pos=end
 }
 if(!seenIDAT||!seenEnd)return bad()
 return {mime:'image/png',width,height}
}
function jpeg(x:Uint8Array,d:DataView):Header{
 if(x.length<20||x[x.length-2]!==0xff||x[x.length-1]!==0xd9)return bad()
 let pos=2,width=0,height=0,sawScan=false,ended=false
 // Validate real marker boundaries, including entropy byte stuffing and
 // progressive multiple scans. Do not accept concatenated JPEGs or data
 // behind the FIRST EOI. Native JPEG decode still verifies scan coefficients.
 while(pos<x.length){
  if(x[pos++]!==0xff)return bad()
  while(x[pos]===0xff)pos++
  const marker=x[pos++]!
  if(marker===0xd9){if(pos!==x.length)return bad();ended=true;break}
  if(marker===0xd8||!marker||marker===1||(marker>=0xd0&&marker<=0xd7)||pos+2>x.length)return bad()
  const n=d.getUint16(pos),end=pos+n
  if(n<2||end>x.length)return bad()
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
   if(n<11||n!==8+3*x[pos+7]!||width||d.getUint8(pos+2)!==8)return bad()
   height=d.getUint16(pos+3);width=d.getUint16(pos+5)
  }
  if(marker===0xda){
   if(!width||n<8||n!==6+2*x[pos+2]!)return bad()
   sawScan=true;pos=end
   let found=false
   while(pos<x.length){
    if(x[pos++]!==0xff)continue
    const markStart=pos-1
    while(x[pos]===0xff)pos++
    const next=x[pos]
    if(next===0||(next!==undefined&&next>=0xd0&&next<=0xd7)){pos++;continue}
    if(next===undefined)return bad()
    pos=markStart;found=true;break
   }
   if(!found)return bad()
  }else pos=end
 }
 if(!width||!height||!sawScan||!ended)return bad()
 return {mime:'image/jpeg',width,height}
}
function webp(x:Uint8Array,d:DataView):Header{
 if(x.length<30||d.getUint32(4,true)+8!==x.length||tag(x,8)!=='WEBP')return bad()
 let pos=12,width=0,height=0,extended=false,image=false
 const u24=(p:number)=>x[p]!|(x[p+1]!<<8)|(x[p+2]!<<16)
 while(pos<x.length){
  if(pos+8>x.length)return bad()
  const type=tag(x,pos),size=d.getUint32(pos+4,true),start=pos+8,end=start+size+(size&1)
  if(end>x.length)return bad()
  if(type==='ANIM'||type==='ANMF')return bad()
  if(type==='VP8X'){
   if(pos!==12||size!==10||(x[start]!&2)!==0)return bad()
   width=u24(start+4)+1;height=u24(start+7)+1;extended=true
  }else if(type==='VP8 '||type==='VP8L'){
   if(image)return bad()
   let w=0,h=0
   if(type==='VP8 '){
    if(size<10||(x[start]!&1)!==0||!eq(x,start+3,[0x9d,1,0x2a]))return bad()
    w=d.getUint16(start+6,true)&0x3fff;h=d.getUint16(start+8,true)&0x3fff
   }else{
    if(size<5||x[start]!==0x2f)return bad()
    const bits=d.getUint32(start+1,true);if((bits>>>29)!==0)return bad()
    w=(bits&0x3fff)+1;h=((bits>>>14)&0x3fff)+1
   }
   if(!w||!h||(extended&&(w!==width||h!==height)))return bad()
   width=w;height=h;image=true
  }
  pos=end
 }
 if(!image||!width||!height)return bad()
 return {mime:'image/webp',width,height}
}
/** Pure byte-level static image preflight. Full native decode still mandatory. */
export function inspectSongImageBytes(bytes:Uint8Array,size:SongImageSize):Header{
 if(!(bytes instanceof Uint8Array)||bytes.length<20||bytes.length>maxImageBytes||!SONG_IMAGE_SIZES.includes(size))return bad()
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 let header:Header
 if(eq(bytes,0,[137,80,78,71,13,10,26,10]))header=png(bytes,d)
 else if(eq(bytes,0,[0xff,0xd8,0xff]))header=jpeg(bytes,d)
 else if(tag(bytes,0)==='RIFF')header=webp(bytes,d)
 else return bad()
 const [width,height]=size.split('x').map(Number)
 if(header.width!==width||header.height!==height)throw new SongAIError('返回图片尺寸与本次明确确认的尺寸不一致')
 return header
}
function decode64(raw:unknown):Uint8Array{
 if(typeof raw!=='string'||!raw.length||raw.length>4*Math.ceil(maxImageBytes/3)||raw.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))throw new SongAIError('服务未返回支持大小内的规范 base64 图片')
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
 const pads=raw.endsWith('==')?2:raw.endsWith('=')?1:0
 if((pads===2&&alphabet.indexOf(raw[raw.length-3]!)%16!==0)||(pads===1&&alphabet.indexOf(raw[raw.length-2]!)%4!==0))throw new SongAIError('base64 图片尾部编码无效')
 const length=raw.length/4*3-pads
 if(length>maxImageBytes||length<20)return bad()
 let binary:string
 try{binary=atob(raw)}catch{return bad()}
 if(binary.length!==length)return bad()
 const bytes=new Uint8Array(length);for(let i=0;i<length;i++)bytes[i]=binary.charCodeAt(i)
 return bytes
}
export function prepareSongImage(planInput:SongVisualPlan,config:SongImageServiceConfig,size:SongImageSize):PreparedSongImageRequest{
 const profile=songProfileForPlan(planInput)
 if(!profile||planInput.source!=='model')throw new SongAIError('请先获得并核对当前歌曲的真实模型视觉方案；离线预设不生成AI图片')
 const plan=validateSongVisualPlan(planInput,profile)
 if(!SONG_IMAGE_SIZES.includes(size))throw new SongAIError('请选择支持的生成图片尺寸')
 const s=serviceConfig(config)
 const format=config.imageResponseFormat??'b64_json'
 if(format!=='b64_json'&&format!=='implicit-b64')throw new SongAIError('请选择有效的base64响应协议')
 const body={model:s.model,prompt:plan.imagePrompt,size,n:1,...(format==='b64_json'?{response_format:'b64_json'}:{})}
 return makeSongRequest(s,body,'这是独立的第二次外发授权：仅发送这里显示的图像提示词、模型与尺寸，不发送音乐或其他素材。第三方可能保存请求并计费。要求生成一张静态原创背景图，动态效果由本地编辑器实现，不调用视频模型。',{kind:'song-image' as const,size})
}
export async function requestSongImage(request:PreparedSongImageRequest,options:SongRequestOptions):Promise<GeneratedSongImage>{
 if(request?.kind!=='song-image')throw new SongAIError('无有效的图像服务请求')
 return runSongRequest(request,options,{defaultMs:90000,maxMs:120000,maxBytes:maxResponseBytes},async(json,signal)=>{
  const data=(json as {data?:unknown})?.data
  if(!Array.isArray(data)||data.length!==1||!data[0]||typeof data[0]!=='object'||Array.isArray(data[0])||Object.hasOwn(data[0],'url')||Object.keys(data[0]).some(k=>!['b64_json','mime_type','revised_prompt'].includes(k)))throw new SongAIError('图像服务须直接返回单张 base64 图片，不接受远程图片链接')
  const r=data[0] as Record<string,unknown>,bytes=decode64(r.b64_json),header=inspectSongImageBytes(bytes,request.size)
  if(Object.hasOwn(r,'mime_type')&&r.mime_type!==header.mime)throw new SongAIError('图像媒体类型与实际文件头不一致')
  signal.throwIfAborted()
  const ext=header.mime==='image/png'?'png':header.mime==='image/jpeg'?'jpg':'webp'
  const file=new File([bytes],'song-visual.'+ext,{type:header.mime})
  if(typeof globalThis.createImageBitmap!=='function')throw new SongAIError('当前环境没有原生图片解码能力')
  let bitmap:ImageBitmap
  try{bitmap=await createImageBitmap(file)}catch{throw new SongAIError('无法真实解码服务返回的图像')}
  try{signal.throwIfAborted();if(bitmap.width!==header.width||bitmap.height!==header.height)throw new SongAIError('实际解码尺寸与已确认尺寸不一致')}
  finally{bitmap.close()}
  return Object.freeze({file,width:header.width,height:header.height,mime:header.mime})
 })
}
