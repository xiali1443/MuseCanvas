/** Technical verification page, not a product entry. Uses production renderer, export worker and real PCM analysis. */
import {createRenderer} from '../../src/renderer'
import {PARAMETER_REGISTRY} from '../../src/renderer/registry'
import { exportProjectMedia,exportViewport } from '../../src/export'
import { createProject,addEffectCommand,ASPECTS } from '../../src/editor/projectModel'
import { applyTransaction,assertProject } from '../../src/contracts'
import type { Asset,AssetResolver,ExportSettings,Project,Renderer } from '../../src/contracts/types'
import {analyzePCM,sampleAt} from '../../src/analysis'

const contract={registry:PARAMETER_REGISTRY}
const width=1920,height=1080,duration=4,rate=16000
const assetBits=new Map<string,Blob>()
const resolver:AssetResolver=async(a,signal)=>{signal?.throwIfAborted();const blob=assetBits.get(a.id);if(!blob)throw new Error('missing test asset '+a.id);return blob}
const assert=(b:unknown,message:string)=>{if(!b)throw new Error(message)}
const b64=async(b:Blob)=>{const x=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<x.length;i+=8192)s+=String.fromCharCode(...x.subarray(i,i+8192));return btoa(s)}
const blobFromCanvas=(canvas:HTMLCanvasElement)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('fixture encode failed')),'image/png'))
function synthAudio(){
 const pcm=new Float32Array(rate*duration);const bytes=new ArrayBuffer(44+pcm.length*2),dv=new DataView(bytes),tag=(i:number,s:string)=>{for(let j=0;j<s.length;j++)dv.setUint8(i+j,s.charCodeAt(j))};
 tag(0,'RIFF');dv.setUint32(4,36+pcm.length*2,true);tag(8,'WAVE');tag(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,rate,true);dv.setUint32(28,rate*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);tag(36,'data');dv.setUint32(40,pcm.length*2,true)
 for(let i=0;i<pcm.length;i++){const t=i/rate,pulse=Math.exp(-((t%.5)/.08)),f=110+55*Math.floor(t);const value=.42*pulse*Math.sin(2*Math.PI*f*t)+.05*Math.sin(2*Math.PI*620*t);pcm[i]=value;dv.setInt16(44+i*2,Math.round(value*32767),true)}
 const blob=new Blob([bytes],{type:'audio/wav'});const asset:Asset={id:'test-audio',kind:'audio',name:'original-probe.wav',mime:'audio/wav',source:'local',byteLength:blob.size,duration};assetBits.set(asset.id,blob)
 return {asset,analysis:analyzePCM([pcm],rate)}
}
const sourceAudio=synthAudio()
async function makePhoto(){const c=document.createElement('canvas');c.width=960;c.height=540;const x=c.getContext('2d')!;const g=x.createLinearGradient(0,0,c.width,c.height);g.addColorStop(0,'#173a4f');g.addColorStop(.62,'#58717d');g.addColorStop(1,'#182a35');x.fillStyle=g;x.fillRect(0,0,c.width,c.height);x.fillStyle='#e9c58f';x.beginPath();x.arc(540,220,97,0,Math.PI*2);x.fill();x.fillStyle='#263c44';x.beginPath();x.moveTo(0,462);x.lineTo(175,255);x.lineTo(366,427);x.lineTo(555,300);x.lineTo(768,470);x.lineTo(960,340);x.lineTo(960,540);x.lineTo(0,540);x.fill();x.fillStyle='#e5f0f1';x.font='44px sans-serif';x.fillText('MuseCanvas / local image',32,80);const blob=await blobFromCanvas(c),asset:Asset={id:'test-visual',kind:'image',name:'原创测试图.png',mime:'image/png',source:'local',byteLength:blob.size,width:c.width,height:c.height};assetBits.set(asset.id,blob);return asset}
let photoAsset:Asset|undefined
async function current(kind:'scene'|'image'):Promise<Project>{
 if(kind==='image')photoAsset??=await makePhoto();
 let p=createProject(contract,{image:kind==='image'?photoAsset:null,audio:sourceAudio.asset,aspect:ASPECTS[0],id:'export-integration-'+kind,title:'真实'+(kind==='scene'?'深海':'图片')+'导出'})
 for(const e of ['rain','fireflies','dynamic-light'] as const){const op=addEffectCommand(p,e);p=applyTransaction(p,p.revision,[op],contract).project}
 assertProject(p,contract);return p
}
function settings(p:Project,format:'png'|'jpg'|'gif',longSide=1920,start=.3,end=2.3,fps=12):ExportSettings{return {format,viewport:exportViewport(p,longSide),start,end:format==='gif'?end:start,fps,quality:'balanced',motion:'normal',embedAudio:false,jpegQuality:.92}}
function factoryTracked(counter:{created:number;disposed:number;backend?:string;artStatus?:string;renderFrames?:number}){return async()=>{const actual=await createRenderer(document.createElement('canvas'),resolver);counter.created++;counter.backend=actual.getStats().backend;const wrapped:Renderer={prepare:async(...a)=>{await actual.prepare(...a);counter.artStatus=actual.getStats().artStatus},renderAt:(...a)=>{actual.renderAt(...a);counter.renderFrames=actual.getStats().renderFrameCount},readFrame:()=>actual.readFrame(),dispose:()=>{counter.disposed++;actual.dispose()}};return wrapped}}
async function directFrames(p:Project,s:ExportSettings,samples:readonly number[]){const renderer=await createRenderer(document.createElement('canvas'),resolver);try{await renderer.prepare(p);const stage=document.createElement('canvas');stage.width=s.viewport.width;stage.height=s.viewport.height;const ctx=stage.getContext('2d')!,refs=[] as {index:number,timeSec:number,b64:string}[];const indices=[...new Set([0,Math.floor(samples.length/3),Math.floor(samples.length*2/3),samples.length-1])];for(const index of indices){const t=samples[index]!;renderer.renderAt({timeSec:t,audio:sampleAt(sourceAudio.analysis,t),project:p,viewport:s.viewport,quality:s.quality,motion:s.motion,transport:'export'});ctx.clearRect(0,0,stage.width,stage.height);if(s.format==='gif'||s.format==='jpg'){ctx.fillStyle=p.canvas.background;ctx.fillRect(0,0,stage.width,stage.height)}ctx.drawImage(renderer.readFrame(),0,0);refs.push({index,timeSec:t,b64:await b64(await blobFromCanvas(stage))})}return refs}finally{renderer.dispose()}}
async function exportOne(kind:'scene'|'image',format:'png'|'jpg'|'gif',longSide:number,start=.3,end=2.3,fps=12){const p=await current(kind),s=settings(p,format,longSide,start,end,fps),counter={created:0,disposed:0},events=[] as unknown[],samples:number[]=[],energy:number[]=[],t0=performance.now();const before=JSON.stringify(p);const result=await exportProjectMedia({project:p,settings:s,rendererFactory:factoryTracked(counter),sampleAudioAt:(t)=>{samples.push(t);const a=sampleAt(sourceAudio.analysis,t);energy.push(a.energy);return a},onProgress:e=>events.push(e)});const elapsedMs=performance.now()-t0;assert(counter.created===1&&counter.disposed===1,'renderer must be owned and disposed exactly once');assert((counter as {backend?:string}).backend==='webgl2','test must exercise actual WebGL2 renderer');assert(JSON.stringify(p)===before,'export mutated source project');const references=await directFrames(p,s,samples);return {...result,blob:undefined,artifact:await b64(result.blob),references,elapsedMs,counter,events,samples,energyRange:{min:Math.min(...energy),max:Math.max(...energy)},preset:s,byteLength:result.blob.size,analysis:{duration:sourceAudio.analysis.duration,bpm:sourceAudio.analysis.bpm,confidence:sourceAudio.analysis.bpmConfidence}}}
async function cancel(){const p=await current('scene'),counter={created:0,disposed:0},signal=new AbortController(),events=[] as unknown[];let rejected='';try{await exportProjectMedia({project:p,settings:settings(p,'gif',360,.1,3.1,12),rendererFactory:factoryTracked(counter),sampleAudioAt:t=>sampleAt(sourceAudio.analysis,t),signal:signal.signal,onProgress:e=>{events.push(e);if(e.phase==='encode'&&e.completed===2)signal.abort()}})}catch(error){rejected=(error as Error).name}assert(rejected==='AbortError','expected real abort');assert(counter.created===1&&counter.disposed===1,'aborted renderer should be disposed exactly once');return {rejected,counter,events}}
;(window as unknown as {probe:unknown}).probe={exportOne,cancel}
document.getElementById('state')!.textContent='Ready (production renderer / true media exporter)'
