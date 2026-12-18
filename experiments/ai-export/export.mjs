import { makeAnimationFrame,buildAnimatedWebP } from './webp.mjs';
const MB=1024*1024;
export const EXPORT_LIMITS=Object.freeze({staticPixels:16_000_000,staticMaxSide:4096,dynamicPixels:1_000_000,dynamicMaxSide:1280,maxFrames:900,maxPixelWork:260_000_000,dynamicFile:80*MB,minDuration:1,maxDuration:30,maxFps:30,minFps:5});
const turn=()=>new Promise(resolve=>setTimeout(resolve,0));
const rejectAbort=signal=>signal?.reason||new DOMException('已取消导出','AbortError');
export function makeFrameSchedule({start,end,fps,format}){
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||start<0||end-start<EXPORT_LIMITS.minDuration||end-start>EXPORT_LIMITS.maxDuration||!Number.isInteger(fps)||fps<EXPORT_LIMITS.minFps||fps>EXPORT_LIMITS.maxFps||!['gif','webp'].includes(format))throw new Error('动态导出区间/帧率超出支持范围');
  const unit=format==='gif'?10:1,minDelay=format==='gif'?20:11,total=Math.round((end-start)*1000/unit)*unit;
  const count=Math.ceil((end-start)*fps-1e-9),boundaries=[0];
  for(let i=1;i<count;i++)boundaries.push(Math.round(i*1000/fps/unit)*unit);
  boundaries.push(total);
  if(boundaries.at(-1)-boundaries.at(-2)<minDelay)boundaries.splice(boundaries.length-2,1);
  return boundaries.slice(0,-1).map((_,i)=>({index:i,timeSec:start+i/fps,delayMs:boundaries[i+1]-boundaries[i]}));
}
export async function canvasToBlob(canvas,mime,quality=.9){
  let blob;if(typeof canvas.convertToBlob==='function')blob=await canvas.convertToBlob({type:mime,quality});else if(typeof canvas.toBlob==='function')blob=await new Promise((resolve,reject)=>canvas.toBlob(x=>x?resolve(x):reject(new Error('浏览器图像编码失败')),mime,quality));else throw new Error('没有可导出的画布');
  if(blob.type!==mime||blob.size<8)throw new Error('当前浏览器不支持请求的编码格式: '+mime);return blob;
}
function verifyFrame(canvas,viewport){if(!canvas||canvas.width!==viewport.width||canvas.height!==viewport.height)throw new Error('实际渲染像素尺寸与导出设置不一致');}
function validateViewport(v,animated){const l=EXPORT_LIMITS,max=animated?l.dynamicMaxSide:l.staticMaxSide,pixels=animated?l.dynamicPixels:l.staticPixels;if(!Number.isInteger(v.width)||!Number.isInteger(v.height)||v.width<16||v.height<16||v.width>max||v.height>max||v.width*v.height>pixels)throw new Error('画布像素超出导出预算');}
function makeSurface(w,h){if(typeof document!=='undefined'){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h);throw new Error('不存在浏览器绘制能力');}
function copyFrame(source,into,flattenColor){const ctx=into.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('无法读取画布');ctx.clearRect(0,0,into.width,into.height);if(flattenColor){ctx.fillStyle=flattenColor;ctx.fillRect(0,0,into.width,into.height);}ctx.drawImage(source,0,0);return ctx;}
function workerRequest(worker,msg,transfer,signal){
  signal?.throwIfAborted();return new Promise((resolve,reject)=>{
    const clean=()=>{worker.removeEventListener('message',message);worker.removeEventListener('error',error);signal?.removeEventListener('abort',aborted);};
    const message=e=>{clean();if(e.data.type==='error')reject(new Error(e.data.message));else resolve(e.data);};
    const error=e=>{clean();reject(new Error(e.message||'GIF worker error'));};
    const aborted=()=>{clean();worker.terminate();reject(rejectAbort(signal));};
    worker.addEventListener('message',message,{once:true});worker.addEventListener('error',error,{once:true});signal?.addEventListener('abort',aborted,{once:true});
    worker.postMessage(msg,transfer);
  });
}
/** getFrameAt receives exact time & requested viewport; returns actual pixel canvas. No DOM screenshot. */
export async function exportImage({getFrameAt,format,viewport,timeSec,background='#111111',jpegQuality=.92,signal,onProgress=()=>{}}){
  validateViewport(viewport,false);if(!['png','jpg'].includes(format)||!Number.isFinite(timeSec)||timeSec<0||!/^#[0-9a-f]{6}$/i.test(background)||!Number.isFinite(jpegQuality)||jpegQuality<0||jpegQuality>1)throw new Error('静态导出设置无效');
  signal?.throwIfAborted();onProgress({phase:'render',completed:0,total:1});const rendered=await getFrameAt(timeSec,viewport,signal);verifyFrame(rendered,viewport);signal?.throwIfAborted();
  const stage=makeSurface(viewport.width,viewport.height);copyFrame(rendered,stage,format==='jpg'?background:null);
  onProgress({phase:'encode',completed:0,total:1});const blob=await canvasToBlob(stage,format==='png'?'image/png':'image/jpeg',jpegQuality);signal?.throwIfAborted();onProgress({phase:'complete',completed:1,total:1});return blob;
}
export async function exportAnimation({getFrameAt,format,viewport,start,end,fps,background='#111111',webpQuality=.88,signal,onProgress=()=>{}}){
  validateViewport(viewport,true);if(!/^#[0-9a-f]{6}$/i.test(background)||!Number.isFinite(webpQuality)||webpQuality<0||webpQuality>1)throw new Error('导出背景/质量设置无效');
  const schedule=makeFrameSchedule({start,end,fps,format});if(schedule.length<2||schedule.length>EXPORT_LIMITS.maxFrames||schedule.length*viewport.width*viewport.height>EXPORT_LIMITS.maxPixelWork)throw new Error('当前设置超出动态渲染预算，请降低分辨率/帧率/时长');
  const stage=makeSurface(viewport.width,viewport.height),webpParts=[];let worker,webpBytes=0;
  const total=schedule.length;onProgress({phase:'prepare',completed:0,total});
  try{
    signal?.throwIfAborted();
    if(format==='gif')worker=new Worker(new URL('./gif.worker.mjs',import.meta.url),{type:'module'});
    for(const f of schedule){
      signal?.throwIfAborted();onProgress({phase:'render',completed:f.index,total});
      const source=await getFrameAt(f.timeSec,viewport,signal);verifyFrame(source,viewport);signal?.throwIfAborted();const ctx=copyFrame(source,stage,format==='gif'?background:null);
      if(format==='gif'){
        const rgba=ctx.getImageData(0,0,viewport.width,viewport.height).data.buffer;
        await workerRequest(worker,{type:'frame',index:f.index,width:viewport.width,height:viewport.height,delayMs:f.delayMs,rgba},[rgba],signal);
      }else{
        const blob=await canvasToBlob(stage,'image/webp',webpQuality);signal?.throwIfAborted();const part=await makeAnimationFrame(blob,viewport.width,viewport.height,f.delayMs);webpBytes+=part.part.size;if(webpBytes>EXPORT_LIMITS.dynamicFile)throw new Error('动画文件超过 80MiB，请降低导出规格');webpParts.push(part);
      }
      signal?.throwIfAborted();onProgress({phase:'encode',completed:f.index+1,total});await turn();
    }
    signal?.throwIfAborted();onProgress({phase:'pack',completed:0,total:1});
    let blob;if(format==='gif'){const result=await workerRequest(worker,{type:'finish'},[],signal);if(result.type!=='done'||!(result.data instanceof ArrayBuffer))throw new Error('GIF worker returned invalid image');blob=new Blob([result.data],{type:'image/gif'});}else blob=buildAnimatedWebP(webpParts,viewport.width,viewport.height);
    signal?.throwIfAborted();onProgress({phase:'complete',completed:total,total});return {blob,frameCount:total,durationMs:schedule.reduce((sum,f)=>sum+f.delayMs,0),schedule};
  }finally{worker?.terminate();webpParts.length=0;stage.width=1;stage.height=1;}
}
