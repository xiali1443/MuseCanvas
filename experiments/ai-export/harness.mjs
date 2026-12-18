import { exportAnimation,exportImage,canvasToBlob } from './export.mjs';
import { packProject,unpackProject,digest } from './bundle.mjs';
import { openProjectStore,saveRevision,loadRevision,listRecent,storageStats } from './storage.mjs';
import { renderDemoAt,createDemoFrameSource } from './demo.mjs';
import { makeCard } from './card.mjs';
import { assertProject } from '../../src/contracts/validate.ts';
import { applyTransaction } from '../../src/contracts/transaction.ts';
import registry from '../../design/renderer-params-proposal.json';
const contract={registry},validateProject=p=>assertProject(p,contract);
const dbName='mc-export-poc-v1';
const assert=(v,m)=>{if(!v)throw new Error(m);};
const equal=(a,b,m)=>assert(JSON.stringify(a)===JSON.stringify(b),m+': '+JSON.stringify(a)+' != '+JSON.stringify(b));
const b64=async b=>{const a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
function makeWav(seconds=2){const rate=16000,N=Math.round(rate*seconds),a=new ArrayBuffer(44+N*2),v=new DataView(a);const tag=(off,s)=>{for(let i=0;i<s.length;i++)v.setUint8(off+i,s.charCodeAt(i));};tag(0,'RIFF');v.setUint32(4,36+N*2,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,N*2,true);for(let i=0;i<N;i++){const t=i/rate,fade=Math.min(1,t/.03,(seconds-t)/.03),env=Math.max(0,fade);v.setInt16(44+i*2,Math.round(Math.sin(2*Math.PI*220*t)*32767*.15*env),true);}return new Blob([a],{type:'audio/wav'});}
const fixture=async()=>{
  const canvas=document.createElement('canvas');canvas.width=96;canvas.height=48;renderDemoAt(canvas,.3,{transparent:true,title:'probe'});const image=await canvasToBlob(canvas,'image/png');const audio=makeWav(2),hash=await digest(image),ah=await digest(audio);
  const im=(id,name)=>({id,kind:'image',name,mime:'image/png',byteLength:image.size,source:'local',sha256:hash,width:96,height:48});
  const project={schemaVersion:1,id:'fixture',revision:0,title:'本地工程验证',seed:47,canvas:{width:1080,height:1080,background:'#172735'},duration:2,audioAssetId:'audio',assets:[im('image-a','cover.png'),im('image-b','copy.png'),{id:'audio',kind:'audio',name:'synthetic.wav',mime:'audio/wav',byteLength:audio.size,source:'local',sha256:ah,duration:2}],layers:[{id:'scene',name:'场景',visible:true,locked:false,transform:{x:540,y:540,width:1080,height:1080,rotation:0,opacity:1},blendMode:'normal',range:{start:0,end:2},params:{},kind:'scene',templateId:'deep-sea',seed:47},{id:'cover-layer',name:'图片',visible:true,locked:false,transform:{x:540,y:540,width:1080,height:540,rotation:0,opacity:.9},blendMode:'normal',range:{start:0,end:2},params:{},kind:'image',assetId:'image-a',fit:'contain'}],tracks:[],audioMappings:[],timeline:{loop:{enabled:false,start:0,end:2}}};
  validateProject(project);return {project,blobs:new Map([['image-a',image],['image-b',image],['audio',audio]])};
};
async function validateMedia(meta,blob){if(meta.kind==='image'){const im=await createImageBitmap(blob);try{assert(im.width<=8192&&im.height<=8192&&im.width*im.height<=32*1024*1024,'decoded image budget');if(meta.width!==undefined)equal([im.width,im.height],[meta.width,meta.height],'actual bitmap dimensions');}finally{im.close();}}else if(meta.kind==='audio'){const ctx=new OfflineAudioContext(1,1,44100);const decoded=await ctx.decodeAudioData(await blob.arrayBuffer());assert(decoded.length>0,'decoded audio empty');if(meta.duration!==undefined)assert(Math.abs(decoded.duration-meta.duration)<.001,'actual audio duration');}}
async function rejected(fn,test){let err;try{await fn();}catch(e){err=e;}assert(err,test+' unexpectedly succeeded');return {name:err.name,message:err.message};}
async function dbReset(){await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(dbName);r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('DB reset blocked'));});}
window.mcProbe={
  capabilities:async()=>{const canvas=document.createElement('canvas');canvas.width=1;canvas.height=1;return {userAgent:navigator.userAgent,offscreen:typeof OffscreenCanvas!=='undefined',indexedDB:Boolean(globalThis.indexedDB),secureContext:isSecureContext,imageDecoder:typeof ImageDecoder!=='undefined',videoEncoder:typeof VideoEncoder!=='undefined',png:await canvasToBlob(canvas,'image/png').then(x=>x.type,e=>e.message),webp:await canvasToBlob(canvas,'image/webp').then(x=>x.type,e=>e.message),jpg:await canvasToBlob(canvas,'image/jpeg').then(x=>x.type,e=>e.message),estimate:await navigator.storage?.estimate?.()};},
  exports:async({duration=2,format='gif',width=320,height=240,fps=12,transparent=false}={})=>{
    const times=[],events=[],getFrameAt=createDemoFrameSource({transparent});const t0=performance.now();const r=await exportAnimation({getFrameAt:(t,v,s)=>{times.push(t);return getFrameAt(t,v,s);},format,viewport:{width,height},start:0,end:duration,fps,webpQuality:.9,onProgress:x=>events.push(x)});
    equal(times,r.schedule.map(f=>f.timeSec),'frame sample clock');assert(events.at(-1).phase==='complete','completion');return {bytes:r.blob.size,mime:r.blob.type,frameCount:r.frameCount,durationMs:r.durationMs,elapsedMs:performance.now()-t0,schedule:r.schedule,progress:events,b64:await b64(r.blob)};
  },
  stills:async()=>{const getFrameAt=createDemoFrameSource({transparent:true}),viewport={width:1080,height:1080};const a=await exportImage({getFrameAt,format:'png',viewport,timeSec:.25});const a2=await exportImage({getFrameAt,format:'png',viewport,timeSec:.25});const b=await exportImage({getFrameAt,format:'jpg',viewport,timeSec:.25,background:'#112233'});equal(await digest(a),await digest(a2),'same time exports deterministic bytes');return {png:await b64(a),jpg:await b64(b),pngHash:await digest(a),pngBytes:a.size,jpgBytes:b.size};},
  cancel:async(format='gif')=>{const c=new AbortController(),events=[],getFrameAt=createDemoFrameSource();const err=await rejected(()=>exportAnimation({getFrameAt,format,viewport:{width:320,height:240},start:0,end:4,fps:15,signal:c.signal,onProgress:e=>{events.push(e);if(e.phase==='encode'&&e.completed===3)c.abort(new DOMException('test cancel','AbortError'));}}),'cancel');assert(!events.some(x=>x.phase==='complete'),'cancel reported false complete');equal(err.name,'AbortError','cancel reason');const next=await exportAnimation({getFrameAt,format,viewport:{width:160,height:160},start:0,end:1,fps:5});return {status:'aborted-no-output',err,events,retryBytes:next.blob.size,retryFrames:next.frameCount};},
  bundleAndSave:async()=>{
    await dbReset();const {project,blobs}=await fixture(),resolve=a=>blobs.get(a.id);
    const bundle=await packProject(project,resolve,{validateProject});const unpacked=await unpackProject(bundle,{validateProject,validateMedia});equal(unpacked.project,project,'portable full Project roundtrip');equal(unpacked.manifest.records.length,2,'dedup identical asset records');equal(await digest(unpacked.assetBlobs.get('audio')),project.assets[2].sha256,'audio hash');
    const bytes=new Uint8Array(await bundle.arrayBuffer());bytes[bytes.length-20]^=1;
    const malformed=await rejected(()=>unpackProject(new Blob([bytes]),{validateProject}),'tampered payload');const trailing=await rejected(()=>unpackProject(new Blob([bundle,Uint8Array.of(1)]),{validateProject}),'trailing byte');
    const wrongVersion=new Uint8Array(await bundle.arrayBuffer());wrongVersion[8]=2;const version=await rejected(()=>unpackProject(new Blob([wrongVersion]),{validateProject}),'schema version');
    const mismime=await rejected(()=>packProject(project,a=>a.kind==='audio'?blobs.get('image-a'):blobs.get(a.id),{validateProject}),'MIME mismatch');
    const db=await openProjectStore(dbName);let stale,crash;
    try {
      const r0=await saveRevision(db,project,resolve,{validateProject});const edited=applyTransaction(project,0,[{op:'setTitle',title:'编辑后的工程'}],contract).project;const r1=await saveRevision(db,edited,resolve,{expectedRevision:0,validateProject});
      equal([r0.revision,r1.revision],[0,1],'revision pointer');stale=await rejected(()=>saveRevision(db,{...edited,revision:2},resolve,{expectedRevision:0,validateProject}),'stale revision');equal(stale.name,'RevisionConflict','optimistic stale exception');
      const before=await storageStats(db);equal(before,{heads:1,revisions:2,blobs:2},'asset dedup across revisions');
      const nextAudio=makeWav(1.5),newAsset={id:'new-audio',kind:'audio',name:'new.wav',mime:'audio/wav',byteLength:nextAudio.size,source:'local',sha256:await digest(nextAudio),duration:1.5};const rev2=applyTransaction(edited,1,[{op:'putAsset',asset:newAsset}],contract).project;const nextResolve=a=>a.id===newAsset.id?nextAudio:resolve(a);
      crash=await rejected(()=>saveRevision(db,rev2,nextResolve,{expectedRevision:1,validateProject,testAbortAfterPayload:true}),'abort before revision commit');equal(await storageStats(db),before,'atomic rollback of blob and revision head');const loaded=await loadRevision(db,'fixture',{validateProject});equal(loaded.project,edited,'latest content unchanged after failed write');const hist=await loadRevision(db,'fixture',{revision:0,validateProject});equal(hist.project,project,'prior revision remains available');
    }finally{db.close();}
    return {bundle:await b64(bundle),bundleBytes:bundle.size,savedRevision:1,verifiedProject:project,negative:{malformed,trailing,version,mismime,stale,crash},dedupRecords:2};
  },
  recovery:async()=>{const db=await openProjectStore(dbName);try{const recent=await listRecent(db);equal(recent[0].revision,1,'reopened recent revision');const loaded=await loadRevision(db,'fixture',{validateProject});equal(loaded.project.title,'编辑后的工程','reload recovered title');for(const a of loaded.project.assets)equal(await digest(loaded.assetBlobs.get(a.id)),a.sha256,'reload actual asset '+a.id);return {revision:loaded.project.revision,title:loaded.project.title,assetHashes:loaded.project.assets.map(a=>({id:a.id,sha256:a.sha256})),stats:await storageStats(db)};}finally{db.close();}},
  card:async(embedAudio=false)=>{const blob=await makeCard({title:'离线卡片 </script><img src="https://example.invalid/x">',width:320,height:240,embedAudio,audioBlob:embedAudio?makeWav(2):null,end:2});return {b64:await b64(blob),bytes:blob.size};}
};
renderDemoAt(document.getElementById('sample'),0,{title:'导出技术验证'});
document.getElementById('preview').addEventListener('click',()=>renderDemoAt(document.getElementById('sample'),.5,{title:'导出技术验证'}));
document.getElementById('status').textContent='Ready · window.mcProbe API (isolated v0.1 experiment)';
