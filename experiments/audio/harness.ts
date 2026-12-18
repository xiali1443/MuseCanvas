import {decodeLocalAudio,analyzeDecodedAudio,AudioTransport,createDemoMusicBlobAsync} from '../../src/audio/index.js';
import type {LoadedAudio} from '../../src/audio/index.js';
import {sampleAt,recommendStyles,createFeatureFrame} from '../../src/analysis/index.js';
const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T;
const status=get('status'), error=get('error'), progress=get<HTMLProgressElement>('progress'), phase=get('phase');
const seek=get<HTMLInputElement>('seek'), input=get<HTMLInputElement>('file'), loop=get<HTMLInputElement>('loop'), loopStart=get<HTMLInputElement>('loop-start'),loopEnd=get<HTMLInputElement>('loop-end'),mute=get<HTMLInputElement>('mute');
const play=get<HTMLButtonElement>('play'),pause=get<HTMLButtonElement>('pause'),cancel=get<HTMLButtonElement>('cancel');
const wave=get<HTMLCanvasElement>('wave'), spectrum=get<HTMLCanvasElement>('spectrum'), waveCtx=wave.getContext('2d')!, specCtx=spectrum.getContext('2d')!;
let context:AudioContext|undefined,loaded:LoadedAudio|undefined,transport:AudioTransport|undefined,controller:AbortController|undefined,generation=0,tap:AudioWorkletNode|undefined;
let tapSupported=false,tapError='';let loadMs=0;let contextTask:Promise<AudioContext>|undefined;
const audioEvents:Array<{contextTime:number;assetSec:number;peak:number}>=[], progressEvents:Array<{phase:string;fraction:number}>=[];
let lastClock=0,frameHandle=0;const features=createFeatureFrame();
const timeCode=(t:number)=>`${String(Math.floor(t/60)).padStart(2,'0')}:${(t%60).toFixed(2).padStart(5,'0')}`;
function state(next:string,label:string){status.dataset.state=next;status.textContent=label;}
function controls(ready:boolean){play.disabled=!ready;pause.disabled=!ready;seek.disabled=!ready;loop.disabled=!ready;}
function ensureContext():Promise<AudioContext>{
  if(contextTask)return contextTask;
  contextTask=(async()=>{
  context=new AudioContext({sampleRate:48000});
  try{
    await context.audioWorklet.addModule(new URL('./tap-worklet.js',import.meta.url).href);
    tap=new AudioWorkletNode(context,'muse-audio-tap',{outputChannelCount:[2]});tap.connect(context.destination);
    tap.port.onmessage=(event:MessageEvent<{contextTime:number;peak:number}>)=>{
      if(transport?.state==='playing')audioEvents.push({...event.data,assetSec:transport.timeAtContextTime(event.data.contextTime)});
      if(audioEvents.length>1000)audioEvents.shift();
    };
    tapSupported=true;
  }catch(e){tapError=e instanceof Error?e.message:String(e);}
  return context;
  })();return contextTask;
}
async function load(file:Blob|((signal:AbortSignal)=>Promise<Blob>)){
  const id=++generation;controller?.abort();transport?.dispose();transport=undefined;loaded=undefined;controller=new AbortController();controls(false);
  status.dataset.state='loading';status.textContent='正在读取本地音频';error.textContent='';progress.value=0;phase.textContent='';cancel.disabled=false;
  audioEvents.length=0;progressEvents.length=0;const start=performance.now();
  get('duration').textContent='—';get('bpm').textContent='—';get('confidence').textContent='—';get('latency').textContent='—';
  try{
    const signal=controller.signal;
    if(typeof file==='function')phase.textContent='synthesize';
    const blob=typeof file==='function'?await file(signal):file;
    const ctx=await ensureContext();
    if(id!==generation)return;
    if(signal.aborted)throw new DOMException('音频操作已取消','AbortError');
    phase.textContent='decode';progressEvents.push({phase:'decode',fraction:0});
    const decoded=await decodeLocalAudio(ctx,blob,signal,true);
    const analysis=await analyzeDecodedAudio(decoded,{signal,onProgress:p=>{if(id!==generation)return;const p2={phase:p.phase,fraction:.1+.9*p.fraction};progress.value=p2.fraction;phase.textContent=p2.phase;progressEvents.push(p2);}});
    const result:LoadedAudio={...decoded,analysis};
    if(id!==generation)return;
    if(signal.aborted)throw new DOMException('音频操作已取消','AbortError');
    loaded=result;transport=new AudioTransport(ctx,result.buffer,tap??ctx.destination);transport.setMuted(mute.checked);
    loadMs=performance.now()-start;seek.max=String(result.duration);seek.value='0';loop.checked=false;loopStart.value='0';loopEnd.value=String(Math.min(1,result.duration));
    get('duration').textContent=result.duration.toFixed(3)+'s';get('bpm').textContent=result.analysis.bpm?.toFixed(1)??'不确定';
    get('confidence').textContent=(result.analysis.bpmConfidence*100).toFixed(1)+'%';get('latency').textContent=loadMs.toFixed(1)+'ms';
    get('recommend').textContent=recommendStyles(result.analysis).map(x=>x.reason).join(' ');state('ready','分析完成');controls(true);
  }catch(e){if(id!==generation)return;state((e as Error).name==='AbortError'?'cancelled':'error',(e as Error).name==='AbortError'?'分析已取消':'分析失败');error.textContent=(e as Error).message;}
  finally{if(id===generation)cancel.disabled=true;}
}
input.addEventListener('change',()=>{const file=input.files?.[0];if(file)void load(file);});get('demo').addEventListener('click',()=>void load(signal=>createDemoMusicBlobAsync({signal})));cancel.addEventListener('click',()=>controller?.abort());
play.addEventListener('click',()=>{audioEvents.length=0;void transport?.play().catch(e=>{error.textContent=e.message;});});pause.addEventListener('click',()=>transport?.pause());
seek.addEventListener('input',()=>transport?.seek(Number(seek.value)));
// Start/end are a single draft. Editing one may be temporarily invalid while
// the other still contains its old value; do not change the checkbox on blur.
function readLoopDraft(reportError=true){
  if(!transport)return null;
  const start=loopStart.valueAsNumber,end=loopEnd.valueAsNumber;
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>transport.duration||end-start<.05){if(reportError)error.textContent='循环区间至少 50ms 且不得超出音频范围。';return null;}
  error.textContent='';return {start,end};
}
function editLoopDraft(){
  const draft=readLoopDraft(Boolean(transport?.loopRegion.enabled));
  if(!transport||!draft||!transport.loopRegion.enabled)return;
  // Active region updates only when the pair is valid; transient invalid draft
  // preserves the last committed audio loop instead of swallowing a user toggle.
  try{transport.setLoop({enabled:true,...draft});}catch(e){error.textContent=(e as Error).message;}
}
function toggleLoopDraft(){
  if(!transport)return;
  if(!loop.checked){const committed=transport.loopRegion;transport.setLoop({...committed,enabled:false});error.textContent='';return;}
  const draft=readLoopDraft();
  if(!draft){loop.checked=transport.loopRegion.enabled;return;}
  try{transport.setLoop({enabled:true,...draft});}catch(e){loop.checked=transport.loopRegion.enabled;error.textContent=(e as Error).message;}
}
loop.addEventListener('change',toggleLoopDraft);loopStart.addEventListener('change',editLoopDraft);loopEnd.addEventListener('change',editLoopDraft);mute.addEventListener('change',()=>transport?.setMuted(mute.checked));
function draw(){
  const clock=transport?.currentTime??0,visual=transport?.visualTime??0;lastClock=clock;
  const frame=sampleAt(loaded?.analysis,visual,features);
  if(transport?.state==='playing'||transport?.state==='ended')seek.value=String(clock);
  get('time').textContent=timeCode(clock);
  waveCtx.fillStyle='#101917';waveCtx.fillRect(0,0,wave.width,wave.height);
  const w=loaded?.analysis.waveform;
  if(w){waveCtx.beginPath();const center=wave.height/2,scale=wave.height*.47;
    for(let i=0;i<w.min.length;i++){const x=i/w.min.length*wave.width;waveCtx.moveTo(x,center-w.max[i]!*scale);waveCtx.lineTo(x,center-w.min[i]!*scale);}waveCtx.strokeStyle='#6b9b87';waveCtx.stroke();
    const x=clock/(loaded?.duration??1)*wave.width;waveCtx.strokeStyle='#dcf9b0';waveCtx.lineWidth=1.5;waveCtx.beginPath();waveCtx.moveTo(x,0);waveCtx.lineTo(x,wave.height);waveCtx.stroke();waveCtx.lineWidth=1;
  }
  specCtx.fillStyle='#101917';specCtx.fillRect(0,0,spectrum.width,spectrum.height);const slot=spectrum.width/frame.spectrum.length;
  for(let i=0;i<frame.spectrum.length;i++){const amount=frame.spectrum[i]??0,h=amount*spectrum.height*.83;specCtx.fillStyle=i<11?'#7eb9ab':i<26?'#87b0cc':'#d2b78a';specCtx.fillRect(i*slot+2,spectrum.height-h,slot-4,h);}
  get('features').textContent=`energy ${frame.energy.toFixed(3)} | low ${frame.low.toFixed(3)} | mid ${frame.mid.toFixed(3)} | high ${frame.high.toFixed(3)} | onset ${frame.onset.toFixed(3)} | beat ${frame.beatPulse.toFixed(3)}`;
  frameHandle=requestAnimationFrame(draw);
}
frameHandle=requestAnimationFrame(draw);
window.addEventListener('beforeunload',()=>{cancelAnimationFrame(frameHandle);controller?.abort();transport?.dispose();void context?.close();});
// Read-only QA evidence from the actual UI. No replacement of frame data, clock or decode.
Object.assign(window,{__museAudioProbe:{
  snapshot:()=>({state:status.dataset.state,phase:phase.textContent,error:error.textContent,loadMs,progress:[...progressEvents],transport:{state:transport?.state,currentTime:transport?.currentTime,visualTime:transport?.visualTime,loop:transport?.loopRegion,lastClock,contextState:context?.state},audioEvents:[...audioEvents],tapSupported,tapError,decoded:loaded?{duration:loaded.duration,sampleRate:loaded.sampleRate,channels:loaded.channels}:null,analysis:loaded?{bpm:loaded.analysis.bpm,confidence:loaded.analysis.bpmConfidence,beats:[...loaded.analysis.beats],balance:loaded.analysis.bandBalance,segments:loaded.analysis.highEnergySegments,frameStep:loaded.analysis.frameStep,frameStride:loaded.analysis.frameStride,frames:loaded.analysis.frames.length,analysisRate:loaded.analysis.sampleRate}:null}),
  sample:(t:number)=>{const f=sampleAt(loaded?.analysis,t);return {...f,spectrum:Array.from(f.spectrum)};},
}});
