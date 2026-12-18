/** Minimal animated WebP muxer for our own native-encoded full-size frames. No video API, no WASM codec. */
const fourcc=(b,off)=>String.fromCharCode(...b.subarray(off,off+4));
const enc=new TextEncoder();
const write24=(b,off,n)=>{if(!Number.isInteger(n)||n<0||n>0xffffff)throw new Error('WebP 24-bit field overflow');b[off]=n&255;b[off+1]=(n>>>8)&255;b[off+2]=(n>>>16)&255;};
function chunkHead(tag,bytes){if(bytes>0xffffffff)throw new Error('WebP chunk too large');const h=new Uint8Array(8);h.set(enc.encode(tag));new DataView(h.buffer).setUint32(4,bytes,true);return h;}
function chunkBlob(tag,parts,size){return new Blob([chunkHead(tag,size),...parts,...((size&1)?[new Uint8Array(1)]:[])]);}
export async function nativeFrameData(blob,width,height){
  if(!(blob instanceof Blob)||blob.type!=='image/webp'||blob.size>80*1024*1024||blob.size<20)throw new Error('浏览器没有生成有效 WebP');
  const b=new Uint8Array(await blob.arrayBuffer()),v=new DataView(b.buffer);
  if(fourcc(b,0)!=='RIFF'||fourcc(b,8)!=='WEBP'||v.getUint32(4,true)+8!==b.length)throw new Error('WebP RIFF header invalid');
  let at=12,alpha=false,alphaPart=null,bitPart=null,bitmapKind=null;
  while(at<b.length){
    if(at+8>b.length)throw new Error('WebP truncated chunk');
    const tag=fourcc(b,at),len=v.getUint32(at+4,true),lo=at+8,hi=lo+len,next=hi+(len&1);
    if(next>b.length)throw new Error('WebP chunk out of bounds');
    const data=b.subarray(lo,hi);
    if(tag==='VP8X'){
      if(len!==10||(data[0]&2))throw new Error('Not a native static WebP frame');alpha ||= Boolean(data[0]&16);
    }else if(tag==='ALPH'){
      if(alphaPart||bitPart)throw new Error('WebP alpha order invalid');alpha=true;alphaPart=blob.slice(at,next);
    }else if(tag==='VP8 '||tag==='VP8L'){
      if(bitPart)throw new Error('Duplicate WebP image data');
      let w,h;if(tag==='VP8 '){if(len<10||data[3]!==0x9d||data[4]!==0x01||data[5]!==0x2a)throw new Error('Invalid VP8 keyframe');w=(data[6]|(data[7]<<8))&0x3fff;h=(data[8]|(data[9]<<8))&0x3fff;}
      else{if(len<5||data[0]!==0x2f||alphaPart)throw new Error('Invalid VP8L frame');const bits=new DataView(data.buffer,data.byteOffset+1,4).getUint32(0,true);w=(bits&0x3fff)+1;h=((bits>>>14)&0x3fff)+1;alpha ||= Boolean(bits&0x10000000);}
      if(w!==width||h!==height)throw new Error('Native WebP frame dimensions changed');
      bitmapKind=tag;bitPart=blob.slice(at,next);
    }else if(tag==='ANIM'||tag==='ANMF')throw new Error('Unexpected animation chunk in native frame');
    // Only native pixel chunks are carried; do not copy EXIF/XMP/ICC/private metadata.
    at=next;
  }
  if(!bitPart||(alphaPart&&bitmapKind!=='VP8 '))throw new Error('WebP image data missing');
  const chunks=alphaPart?[alphaPart,bitPart]:[bitPart];return {chunks,alpha,size:chunks.reduce((n,c)=>n+c.size,0)};
}
export async function makeAnimationFrame(blob,width,height,delayMs){
  if(!Number.isInteger(delayMs)||delayMs<11||delayMs>0xffffff)throw new Error('WebP delay outside range');
  const {chunks,alpha,size}=await nativeFrameData(blob,width,height);
  const h=new Uint8Array(16);write24(h,6,width-1);write24(h,9,height-1);write24(h,12,delayMs);h[15]=2; // no alpha blending, each full-size frame directly overwrites canvas
  return {part:chunkBlob('ANMF',[h,...chunks],16+size),alpha};
}
export function buildAnimatedWebP(parts,width,height,{loop=0}={}){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>16384||height>16384||width*height>0xffffffff||!Array.isArray(parts)||parts.length<2||!Number.isInteger(loop)||loop<0||loop>65535)throw new Error('WebP animation settings invalid');
  const ext=new Uint8Array(10);ext[0]=2|(parts.some(x=>x.alpha)?16:0);write24(ext,4,width-1);write24(ext,7,height-1);
  const anim=new Uint8Array(6);new DataView(anim.buffer).setUint16(4,loop,true);
  const riffPayload=[enc.encode('WEBP'),chunkBlob('VP8X',[ext],10),chunkBlob('ANIM',[anim],6),...parts.map(x=>x.part)];
  const size=riffPayload.reduce((sum,p)=>sum+(p.size??p.byteLength),0);
  if(size>80*1024*1024)throw new Error('动画文件超过80MiB，请降低尺寸/帧率/时长');
  return new Blob([chunkHead('RIFF',size),...riffPayload],{type:'image/webp'});
}
