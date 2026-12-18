/** Trusted fixed source, included as a CSP-hashed script. No template string or
 * user-provided script interpolation. User data is read only as JSON/text. */
export const CARD_PLAYER = `(()=>{
'use strict';
const config=JSON.parse(document.getElementById('mc-data').textContent);
const canvas=document.getElementById('art'),ctx=canvas.getContext('2d'),toggle=document.getElementById('toggle'),seek=document.getElementById('seek'),time=document.getElementById('time'),status=document.getElementById('status'),audio=document.getElementById('audio');
const n=config.frames.length,duration=config.durationMs/1000,hasAudio=!!config.audio,start=config.start;
const ends=[];let sum=0;for(const d of config.delays){sum+=d/1000;ends.push(sum);}
const cache=new Map(),pending=new Map();
let position=0,playing=false,starting=false,raf=0,anchor=0,anchorPos=0,drawn=-1,desired=0,ready=false,audioReady=!hasAudio,failed=false,active=true,token=0;
function indexAt(t){let lo=0,hi=n-1;while(lo<hi){const mid=(lo+hi)>>1;if(t<ends[mid])hi=mid;else lo=mid+1;}return lo;}
function frameAt(i){return i===0?0:ends[i-1];}
function release(image){if(image&&typeof image.close==='function')image.close();else if(image)image.removeAttribute('src');}
function discard(){for(const [i,image] of cache){if(i!==drawn&&(i<desired-1||i>desired+4)){release(image);cache.delete(i);}}}
function decode(i){
 if(i<0||i>=n||cache.has(i)||pending.has(i)||pending.size>=3||failed||!active)return;
 const task=(async()=>{
   let image;
   if(typeof createImageBitmap==='function'){
     const binary=atob(config.frames[i]),bytes=new Uint8Array(binary.length);
     for(let j=0;j<binary.length;j++)bytes[j]=binary.charCodeAt(j);
     image=await createImageBitmap(new Blob([bytes],{type:'image/webp'}));
   }else{
     image=new Image();image.decoding='async';image.src='data:image/webp;base64,'+config.frames[i];await image.decode();
   }
   if(failed||!active||i<desired-1||i>desired+4){release(image);return;}
   if(image.width!==config.width||image.height!==config.height){release(image);throw new Error('Frame dimensions');}
   cache.set(i,image);
   if(i===desired)draw(i);
 })().catch(()=>error('无法解码卡片画面；请使用支持 WebP 的浏览器。')).finally(()=>{pending.delete(i);if(!failed)warm();});
 pending.set(i,task);
}
function warm(){discard();for(let i=desired;i<Math.min(n,desired+4);i++)decode(i);}
function draw(i){
 if(!ctx||!cache.has(i))return;
 if(drawn!==i){ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(cache.get(i),0,0);drawn=i;canvas.dataset.frameIndex=String(i);canvas.dataset.frameTime=String(frameAt(i));}
 if(!ready){ready=true;updateControls();}
}
function display(t){
 position=Math.min(duration,Math.max(0,t));desired=indexAt(position);draw(desired);warm();
 seek.value=String(Math.round(position*1000));time.textContent=position.toFixed(2)+' / '+duration.toFixed(2)+' s';
}
function updateControls(){
 toggle.disabled=failed||!ready||!audioReady||starting;seek.disabled=failed||!ready||!audioReady;
 toggle.textContent=starting?'准备播放…':playing?'暂停':position>=duration?'重播':'播放';
 toggle.setAttribute('aria-pressed',String(playing));
 if(!failed)status.textContent=!ready?'正在准备画面…':!audioReady?'正在读取本地音频…':starting?'准备播放…':playing?(hasAudio?'音乐与画面播放中':'无声动画播放中'):'已暂停';
}
function stop(atEnd){
 const wasPlaying=playing;
 if(wasPlaying&&!atEnd){
   const now=Math.min(duration,Math.max(0,hasAudio?audio.currentTime-start:anchorPos+(performance.now()-anchor)/1000));
   const i=indexAt(now);
   // A slow decode must not visibly advance an already paused frame. Snap back
   // at most to the last actually displayed frame when the desired one is late.
   if(cache.has(i)){position=now;desired=i;draw(i);}
   else if(drawn>=0){desired=drawn;position=frameAt(drawn);}
   seek.value=String(Math.round(position*1000));time.textContent=position.toFixed(2)+' / '+duration.toFixed(2)+' s';
 }
 token++;starting=false;playing=false;audio.pause();if(raf)cancelAnimationFrame(raf);raf=0;
 if(atEnd)display(duration);
 updateControls();
}
function error(message){if(failed)return;failed=true;stop(false);toggle.disabled=true;seek.disabled=true;status.textContent=message;for(const image of cache.values())release(image);cache.clear();}
function tick(now){
 if(!playing)return;
 const elapsed=hasAudio?audio.currentTime-start:anchorPos+(now-anchor)/1000;
 if(elapsed>=duration||hasAudio&&audio.ended){stop(true);return;}
 display(elapsed);raf=requestAnimationFrame(tick);
}
toggle.addEventListener('click',()=>{
 if(failed||!ready||!audioReady||starting)return;
 if(playing){stop(false);return;}
 if(position>=duration)display(0);
 const request=++token;starting=true;updateControls();
 if(hasAudio){
   try{audio.currentTime=start+position;}catch{error('音频无法定位到选定播放区间。');return;}
   audio.play().then(()=>{if(request!==token||failed){audio.pause();return;}starting=false;playing=true;updateControls();raf=requestAnimationFrame(tick);}).catch(()=>{if(request===token)error('浏览器拒绝播放或不支持此音频格式。');});
 }else{starting=false;playing=true;anchor=performance.now();anchorPos=position;updateControls();raf=requestAnimationFrame(tick);}
});
seek.addEventListener('input',()=>{if(failed)return;const requested=Number(seek.value)/1000;stop(false);display(requested);if(hasAudio){try{audio.currentTime=start+position}catch{error('无法定位嵌入音频。')}}updateControls();});
audio.addEventListener('loadedmetadata',()=>{if(!hasAudio)return;if(!Number.isFinite(audio.duration)||audio.duration+.08<start+duration){error('嵌入音频比卡片播放区间短。');return;}audioReady=true;updateControls();});
audio.addEventListener('error',()=>{if(hasAudio)error('嵌入音频无法实际播放；请检查浏览器音频格式支持。');});
audio.addEventListener('ended',()=>{if(playing)stop(true);});
audio.addEventListener('pause',()=>{if(playing&&audio.paused)stop(false);});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(playing||starting))stop(false);});
window.addEventListener('pagehide',()=>{active=false;stop(false);for(const image of cache.values())release(image);cache.clear();drawn=-1;});
window.addEventListener('pageshow',()=>{active=true;if(!failed){ready=false;display(position);updateControls();}});
if(!ctx||n<2||ends.length!==n||Math.abs(sum-duration)>.00001){error('卡片数据无效。');return;}
if(hasAudio){audio.src='data:'+config.audio.mime+';base64,'+config.audio.base64;audio.preload='metadata';audio.load();}
seek.max=String(config.durationMs);display(0);updateControls();
})();`
