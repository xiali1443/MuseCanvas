import {createRenderer} from '../../src/renderer'
import {PARAMETER_REGISTRY,IMPLEMENTED_EFFECT_IDS,IMPLEMENTED_TEMPLATE_IDS} from '../../src/renderer/registry'
import {createProject,addEffectCommand,ASPECTS} from '../../src/editor/projectModel'
import {applyTransaction,assertProject,silentFeatures} from '../../src/contracts'
import type {Asset,AssetResolver,ExportSettings,Project,Renderer,RenderInput} from '../../src/contracts'
import {analyzePCM,sampleAt} from '../../src/analysis'
import {exportProjectWebP} from '../../src/export/webp'
import {exportProjectCard} from '../../src/export/card'
import {makeMillisecondSchedule} from '../../src/export/extended-settings'
const ctx={registry:PARAMETER_REGISTRY,supportedEffectIds:new Set(IMPLEMENTED_EFFECT_IDS),supportedTemplateIds:new Set(IMPLEMENTED_TEMPLATE_IDS)}
const blobs=new Map<string,Blob>(),resolve:AssetResolver=async(a,signal)=>{signal?.throwIfAborted();const b=blobs.get(a.id);if(!b)throw new Error('missing fixture');return b}
const assert=(ok:unknown,m:string)=>{if(!ok)throw new Error(m)}
function wave(){
 const rate=24000,duration=4,n=rate*duration,pcm=new Float32Array(n),bytes=new ArrayBuffer(44+n*2),v=new DataView(bytes)
 const tag=(at:number,s:string)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))}
 tag(0,'RIFF');v.setUint32(4,36+n*2,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,n*2,true)
 for(let i=0;i<n;i++){const t=i/rate,value=(t>=1.2&&t<2.8?.45:.08)*Math.sin(2*Math.PI*(110+Math.floor(t)*55)*t)*(.7+.3*Math.sin(2*Math.PI*2*t));pcm[i]=value;v.setInt16(44+i*2,Math.round(value*32767),true)}
 const blob=new Blob([bytes],{type:'audio/wav'}),asset:Asset={id:'ext-audio',name:'原创合成波形.wav',kind:'audio',mime:'audio/wav',source:'local',byteLength:blob.size,duration}
 blobs.set(asset.id,blob);return {asset,blob,analysis:analyzePCM([pcm],rate)}
}
const source=wave()
const png=(canvas:HTMLCanvasElement)=>new Promise<Blob>((ok,bad)=>canvas.toBlob(b=>b?ok(b):bad(new Error('PNG fixture failed')),'image/png'))
async function base64(blob:Blob){const b=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)}
async function photo(){
 const c=document.createElement('canvas');c.width=960;c.height=540;const x=c.getContext('2d')!,g=x.createLinearGradient(0,0,c.width,c.height)
 g.addColorStop(0,'#17354c');g.addColorStop(.58,'#596f7a');g.addColorStop(1,'#171b29');x.fillStyle=g;x.fillRect(0,0,c.width,c.height)
 x.fillStyle='#e3b67e';x.beginPath();x.arc(620,200,110,0,Math.PI*2);x.fill();x.fillStyle='#263c44';x.beginPath();x.moveTo(0,510);x.lineTo(180,240);x.lineTo(390,430);x.lineTo(570,280);x.lineTo(960,540);x.fill()
 x.fillStyle='#eff4f7';x.font='42px sans-serif';x.fillText('LOCAL / ORIGINAL',32,72)
 const blob=await png(c),asset:Asset={id:'ext-image',name:'本地原创测试图.png',kind:'image',mime:'image/png',source:'local',byteLength:blob.size,width:960,height:540};blobs.set(asset.id,blob);return asset
}
let photoAsset:Asset|undefined
async function fixture(kind:'scene'|'image'='image'){
 photoAsset??=await photo()
 let p=createProject(ctx,{image:photoAsset,audio:source.asset,aspect:ASPECTS[0],id:'extended-export-probe',title:'安全标题</script><img src=x onerror=alert(1)>'})
 // Main product path: real image plus real layers. Optional active scene path
 // picks current supported registry descriptor rather than assuming WIP ids.
 if(kind==='scene'){
   const templateId=IMPLEMENTED_TEMPLATE_IDS.find(id=>id==='luminous-reef')??IMPLEMENTED_TEMPLATE_IDS[0]!
   const old=p.layers[0]!
   p=applyTransaction(p,p.revision,[{op:'removeLayer',layerId:old.id},{op:'addLayer',index:0,layer:{id:'scene-fixture',kind:'scene',name:templateId,templateId,seed:860,visible:true,locked:false,transform:old.transform,range:old.range,blendMode:'normal',params:{}}}],ctx).project
 }
 for(const fx of ['rain','fireflies','dynamic-light'] as const)if(IMPLEMENTED_EFFECT_IDS.includes(fx))p=applyTransaction(p,p.revision,[addEffectCommand(p,fx)],ctx).project
 assertProject(p,ctx);return p
}
const settings=(format:'webp'|'html',embedAudio=false,opts:Partial<ExportSettings>={}):ExportSettings=>({format,viewport:{width:384,height:216},start:.5,end:2.5,fps:20,quality:'balanced',motion:'normal',embedAudio,jpegQuality:.9,...opts})
type Counter={created:number;disposed:number;renders:number;backend?:string}
const factory=(counter:Counter)=>async():Promise<Renderer>=>{
 const r=await createRenderer(document.createElement('canvas'),resolve)
 counter.created++;counter.backend=r.getStats().backend
 return {prepare:(...a)=>r.prepare(...a),renderAt:(input)=>{r.renderAt(input);counter.renders++},readFrame:()=>r.readFrame(),dispose:()=>{counter.disposed++;r.dispose()}}
}
async function reference(p:Project,s:ExportSettings){
 const r=await createRenderer(document.createElement('canvas'),resolve),c=document.createElement('canvas');c.width=s.viewport.width;c.height=s.viewport.height;const x=c.getContext('2d')!
 const schedule=makeMillisecondSchedule(s),indices=[0,Math.floor(schedule.length/3),Math.floor(2*schedule.length/3),schedule.length-1],refs=[]
 try{await r.prepare(p)
 for(const i of indices){const f=schedule[i]!;r.renderAt({project:p,timeSec:f.timeSec,audio:p.audioAssetId?sampleAt(source.analysis,f.timeSec):silentFeatures(f.timeSec),viewport:s.viewport,quality:s.quality,motion:s.motion,transport:'export'});x.clearRect(0,0,c.width,c.height);x.drawImage(r.readFrame(),0,0);refs.push({index:i,timeSec:f.timeSec,b64:await base64(await png(c))})}
 return refs}finally{r.dispose()}
}
async function run(format:'webp'|'html',embedAudio=false,kind:'scene'|'image'='image',opts:Partial<ExportSettings>={}){
 let p=await fixture(kind);if(opts.end&&opts.end>p.duration){if(embedAudio)throw new Error('long fixture is silent only');p={...p,duration:opts.end,audioAssetId:null,layers:p.layers.map(l=>({...l,range:{start:0,end:opts.end!}})),timeline:{loop:{start:0,end:opts.end,enabled:false}}};assertProject(p,ctx)}
 const s=settings(format,embedAudio,opts),counter:Counter={created:0,disposed:0,renders:0},times:number[]=[],events:unknown[]=[],energies:number[]=[],before=JSON.stringify(p),t0=performance.now()
 const job={project:p,settings:s,rendererFactory:factory(counter),sampleAudioAt:(t:number)=>{times.push(t);const a=p.audioAssetId?sampleAt(source.analysis,t):silentFeatures(t);energies.push(a.energy);return a},onProgress:(e:unknown)=>events.push(e)}
 const r=format==='webp'?await exportProjectWebP(job):await exportProjectCard({...job,confirmedEmbedAudio:embedAudio,audioBlob:source.blob})
 assert(counter.created===1&&counter.disposed===1,'exact renderer ownership');assert(counter.backend==='webgl2','real WebGL2 renderer');assert(JSON.stringify(p)===before,'snapshot mutation');assert(counter.renders===r.frameCount,'all actual render frames')
 return {...r,blob:undefined,b64:await base64(r.blob),byteLength:r.blob.size,elapsedMs:performance.now()-t0,counter,times,events,energyRange:[Math.min(...energies),Math.max(...energies)],references:await reference(p,s),settings:s,audioBytes:source.blob.size,audioSha256:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await source.blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('')}
}
/** Independent transparent renderer fixture tests the alpha mux path. Product
 * render graph has a backdrop, therefore alpha is tested separately. */
async function alpha(){
 const p={...(await fixture()),audioAssetId:null},s=settings('webp',false,{viewport:{width:160,height:96},start:0,end:1,fps:12}),counter={renders:0,disposed:0}
 const c=document.createElement('canvas');c.width=160;c.height=96;const x=c.getContext('2d')!
 const renderer:Renderer={prepare:async()=>{},renderAt:(r:RenderInput)=>{counter.renders++;x.clearRect(0,0,160,96);x.fillStyle='rgb(224,53,39)';x.fillRect(5+Math.round(r.timeSec*100),20,40,40);x.fillStyle='rgba(60,170,240,.5)';x.fillRect(80,8,60,28)},readFrame:()=>c,dispose:()=>counter.disposed++}
 const r=await exportProjectWebP({project:p,settings:s,rendererFactory:()=>renderer})
 return {...r,blob:undefined,b64:await base64(r.blob),counter}
}
async function cancel(format:'webp'|'html'){
 const p=await fixture(),s=settings(format),counter:Counter={created:0,disposed:0,renders:0},ctrl=new AbortController();let reason='',returned=false
 const job={project:p,settings:s,rendererFactory:factory(counter),sampleAudioAt:(t:number)=>sampleAt(source.analysis,t),signal:ctrl.signal,onProgress:(p:{phase:string;completed:number})=>{if(p.phase==='encode'&&p.completed===2)ctrl.abort()}}
 try{format==='webp'?await exportProjectWebP(job):await exportProjectCard(job);returned=true}catch(e){reason=(e as Error).name}
 assert(!returned&&reason==='AbortError'&&counter.renders===2&&counter.disposed===1,'cancelled output or cleanup incorrect')
 return {reason,counter,returned}
}
;(window as unknown as {extendedProbe:unknown}).extendedProbe={run,alpha,cancel}
document.getElementById('state')!.textContent='Extended export fixture ready (actual renderer)'
