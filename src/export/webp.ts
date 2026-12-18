import type {ExportJob} from './index'
import {EXTENDED_EXPORT_LIMITS,extendedFilename} from './extended-settings'
import {encodeNativeFrames,prepareFrameExport} from './frame-export'

type NativeFrame=Readonly<{chunks:readonly Blob[];alpha:boolean;size:number;width:number;height:number}>
type AnimationFrame=Readonly<{part:Blob;alpha:boolean;width:number;height:number;delayMs:number}>
export type AnimatedExportArtifact=Readonly<{blob:Blob;filename:string;mimeType:'image/webp';width:number;height:number;frameCount:number;durationMs:number}>
const enc=new TextEncoder()
const fourcc=(bytes:Uint8Array,offset:number)=>String.fromCharCode(...bytes.subarray(offset,offset+4))
const read24=(b:Uint8Array,i:number)=>b[i]!|(b[i+1]!<<8)|(b[i+2]!<<16)
function write24(b:Uint8Array,i:number,n:number){if(!Number.isInteger(n)||n<0||n>0xffffff)throw new Error('WebP 24-bit field overflow');b[i]=n&255;b[i+1]=(n>>>8)&255;b[i+2]=(n>>>16)&255}
function chunkHead(tag:string,bytes:number){
 if(tag.length!==4||!Number.isSafeInteger(bytes)||bytes<0||bytes>0xffffffff)throw new Error('WebP chunk size invalid')
 const h=new Uint8Array(8);h.set(enc.encode(tag));new DataView(h.buffer).setUint32(4,bytes,true);return h
}
function chunkBlob(tag:string,parts:readonly BlobPart[],size:number){
 const blob=new Blob([chunkHead(tag,size),...parts,...((size&1)?[new Uint8Array(1)]:[])])
 if(blob.size!==8+size+(size&1))throw new Error('WebP chunk length mismatch')
 return blob
}
function validDimensions(w:number,h:number){return Number.isInteger(w)&&Number.isInteger(h)&&w>=1&&h>=1&&w<=16384&&h<=16384&&w*h<=0xffffffff}
/** Parse native *static* WebP strictly; extract only VP8/VP8L image and ALPH chunks.
 * The browser performs actual encoding. No metadata, animation or external refs
 * from caller-provided data are copied. Each frame is complete and independent. */
export async function parseNativeWebP(blob:Blob,width:number,height:number):Promise<NativeFrame>{
 if(!validDimensions(width,height)||!(blob instanceof Blob)||blob.type!=='image/webp'||blob.size<20||blob.size>EXTENDED_EXPORT_LIMITS.frameBytes)throw new Error('无效静帧 WebP')
 const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer)
 if(fourcc(bytes,0)!=='RIFF'||fourcc(bytes,8)!=='WEBP'||view.getUint32(4,true)+8!==bytes.length)throw new Error('WebP RIFF 文件签名或大小无效')
 let at=12,ext=false,extAlpha=false,alphaChunk:Blob|undefined,bitmap:Blob|undefined,alpha=false,lossless=false,count=0
 while(at<bytes.length){
   if(++count>32||at+8>bytes.length)throw new Error('WebP 静帧块过多或截断')
   const tag=fourcc(bytes,at),size=view.getUint32(at+4,true),lo=at+8,hi=lo+size,next=hi+(size&1)
   if(next>bytes.length||(size&1&&bytes[hi]!==0))throw new Error('WebP 静帧块边界或填充错误')
   const data=bytes.subarray(lo,hi)
   if(tag==='VP8X'){
     if(ext||at!==12||size!==10||(data[0]!&0xc3)!==0||data[1]!==0||data[2]!==0||data[3]!==0||read24(data,4)+1!==width||read24(data,7)+1!==height)throw new Error('非静态 WebP 或扩展头无效')
     ext=true;extAlpha=Boolean(data[0]!&16)
   }else if(tag==='ALPH'){
     if(!ext||!extAlpha||alphaChunk||bitmap||size<2||(data[0]!&0xc0)!==0)throw new Error('WebP ALPH 块无效')
     alphaChunk=blob.slice(at,next);alpha=true
   }else if(tag==='VP8 '||tag==='VP8L'){
     if(bitmap||(tag==='VP8L'&&alphaChunk))throw new Error('WebP 图像块重复或布局非法')
     let w:number,h:number
     if(tag==='VP8 '){
       if(size<10||(data[0]!&1)!==0||data[3]!==0x9d||data[4]!==1||data[5]!==0x2a)throw new Error('WebP VP8 关键帧无效')
       w=(data[6]!|data[7]!<<8)&0x3fff;h=(data[8]!|data[9]!<<8)&0x3fff
     }else{
       if(size<5||data[0]!==0x2f)throw new Error('WebP VP8L 关键帧无效')
       const bits=new DataView(bytes.buffer,lo+1,4).getUint32(0,true)
       if(bits>>>29)throw new Error('WebP VP8L 版本无效')
       w=(bits&0x3fff)+1;h=((bits>>>14)&0x3fff)+1;alpha=Boolean(bits&0x10000000);lossless=true
     }
     if(w!==width||h!==height)throw new Error('WebP 静帧尺寸不一致')
     bitmap=blob.slice(at,next)
   }else if(tag==='ANIM'||tag==='ANMF')throw new Error('不接受已经动画化的 WebP 静帧')
   // Ignore bounded non-pixel metadata rather than embedding it in animation.
   at=next
 }
 if(!bitmap||(extAlpha&&!alpha&&!lossless)||(alphaChunk&&lossless))throw new Error('WebP 图像数据或透明通道不完整')
 const chunks=alphaChunk?[alphaChunk,bitmap]:[bitmap]
 return {chunks,alpha:alpha||extAlpha,size:chunks.reduce((n,b)=>n+b.size,0),width,height}
}
const frames=new WeakSet<AnimationFrame>()
export async function muxAnimationFrame(blob:Blob,width:number,height:number,delayMs:number):Promise<AnimationFrame>{
 if(!Number.isInteger(delayMs)||delayMs<11||delayMs>0xffffff)throw new Error('WebP 帧时长无效')
 const frame=await parseNativeWebP(blob,width,height),h=new Uint8Array(16)
 // x=y=0; full-canvas dimensions; B=1 means no alpha blending, so each frame
 // replaces previous pixels including transparent ones; D=0 no disposal needed.
 write24(h,6,width-1);write24(h,9,height-1);write24(h,12,delayMs);h[15]=2
 const result=Object.freeze({part:chunkBlob('ANMF',[h,...frame.chunks],16+frame.size),alpha:frame.alpha,width,height,delayMs})
 frames.add(result);return result
}
export function buildAnimatedWebP(parts:readonly AnimationFrame[],width:number,height:number,loop=0):Blob{
 if(!validDimensions(width,height)||parts.length<2||parts.length>EXTENDED_EXPORT_LIMITS.maxFrames||!Number.isInteger(loop)||loop<0||loop>65535||parts.some(f=>!frames.has(f)||f.width!==width||f.height!==height))throw new Error('WebP 动画帧或尺寸无效')
 const ext=new Uint8Array(10);ext[0]=2|(parts.some(f=>f.alpha)?16:0);write24(ext,4,width-1);write24(ext,7,height-1)
 const anim=new Uint8Array(6);new DataView(anim.buffer).setUint16(4,loop,true)
 const body=[enc.encode('WEBP'),chunkBlob('VP8X',[ext],10),chunkBlob('ANIM',[anim],6),...parts.map(f=>f.part)]
 const size=body.reduce((n,b)=>n+(b instanceof Blob?b.size:b.byteLength),0)
 if(size+8>EXTENDED_EXPORT_LIMITS.webpBytes)throw new Error('动态 WebP 超过80MiB；请降低尺寸、帧率、时长或质量。')
 return new Blob([chunkHead('RIFF',size),...body],{type:'image/webp'})
}
/** Actual native WebP encoder + RIFF animation muxer. No video codec disguised
 * as image, no upload, exact ordered deterministic renderer frame samples. */
export async function exportProjectWebP(job:ExportJob):Promise<AnimatedExportArtifact>{
 const context=prepareFrameExport(job,'webp'),{project,settings,frames:plan,durationMs,report}=context,{width,height}=settings.viewport
 const parts:AnimationFrame[]=[];let bytes=44 // RIFF + WEBP + VP8X + ANIM
 try{
   await encodeNativeFrames(job,context,async (blob,f)=>{
     const part=await muxAnimationFrame(blob,width,height,f.delayMs);job.signal?.throwIfAborted()
     bytes+=part.part.size
     if(bytes>EXTENDED_EXPORT_LIMITS.webpBytes)throw new Error('WebP 导出超过80MiB，已停止编码，请降低规格。')
     parts.push(part)
   })
   report('pack',0,1);const blob=buildAnimatedWebP(parts,width,height)
   report('pack',1,1);report('complete',plan.length,plan.length)
   return {blob,filename:extendedFilename(project.title,'webp'),mimeType:'image/webp',width,height,frameCount:plan.length,durationMs}
 }finally{parts.length=0}
}
