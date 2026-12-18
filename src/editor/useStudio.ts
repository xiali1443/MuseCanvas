import {computed, onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue'
import type {Asset, AssetResolver, AudioAnalysis, Command, ExportFormat, ExportProgress, ExportSettings, Layer, MotionMode, ParamValue, Project, RenderQuality, ValidationContext} from '../contracts'
import {applyTransaction} from '../contracts'
import {analyzeDecodedAudio, AudioTransport, createDemoMusicBlobAsync, decodeLocalAudio, DEMO_MUSIC_KEY, DEMO_MUSIC_NAME} from '../audio'
import type {DecodedAudio} from '../audio'
import {recommendStyles,sampleAt} from '../analysis'
import {createRenderer} from '../renderer'
import {exportProjectMedia} from '../export'
import { addEffectCommand, ASPECTS, audioMime, checkByteSize, cleanName, createProject, decodeImageFile, newId, ProjectHistory, resetParamsCommands } from './projectModel'
import type {Aspect} from './projectModel'
import {useStageStatus} from './stageStatus'
export type Photo={asset:Asset;blob:Blob;url:string}
export type AudioImport={asset:Asset;blob:Blob;decoded:DecodedAudio;analysis:AudioAnalysis|null}
type Page='home'|'create'|'editor'
type Phase='idle'|'decode'|'analyze'|'complete'|'skipped'|'error'
type ExportType=Extract<ExportFormat,'png'|'jpg'|'gif'>
const initialMotion=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'reduced':'normal'
const errorMessage=(e:unknown)=>e instanceof Error?e.message:String(e)
export const formatTime=(seconds:number)=>{
 const c=Math.max(0,Math.round((Number.isFinite(seconds)?seconds:0)*100)),s=Math.floor(c/100),m=Math.floor(s/60)
 return String(m).padStart(2,'0')+':'+String(s%60).padStart(2,'0')+'.'+String(c%100).padStart(2,'0')
}
export function useStudio(validation:ValidationContext){
 const page=ref<Page>('home'),motion=ref<MotionMode>(initialMotion()),quality=ref<RenderQuality>('balanced')
 const rootError=ref(''),photoError=ref(''),audioError=ref('')
 const photo=shallowRef<Photo|null>(null),draftAudio=shallowRef<AudioImport|null>(null)
 const phase=ref<Phase>('idle'),progress=ref(0),phaseLabel=ref(''),photoBusy=ref(false)
 const initAspect=shallowRef<Aspect>(ASPECTS[0])
 const activeAudio=shallowRef<AudioImport|null>(null),project=shallowRef<Project|null>(null),preview=shallowRef<Project|null>(null)
 const projectVersion=computed(()=>preview.value??project.value)
 const hasUndo=ref(false),hasRedo=ref(false)
 const selectedId=ref(''),selectedLayer=computed(()=>projectVersion.value?.layers.find(l=>l.id===selectedId.value)??null)
 const selectedDefs=computed(()=>{ const l=selectedLayer.value; return l?.kind==='scene'?validation.registry[l.templateId]:l?.kind==='effect'?validation.registry[l.effectId]:null })
 const playing=ref(false),uiTime=ref(0),muted=ref(false),volume=ref(.7),scrubbing=ref(false)
 const {previewReady,stageError,reportPreviewReady,reportPreviewError,resetPreviewStatus,dismissStageError}=useStageStatus(rootError)
 const panel=ref<'layers'|'effects'|'assets'>('layers')
 const exportOpen=ref(false),exportType=ref<ExportType>('png'),exportBusy=ref(false),exportProgress=shallowRef<ExportProgress|null>(null)
 const exportStart=ref(0),exportLength=ref(3),exportFps=ref(10),exportSize=ref(480)
 const exportError=ref(''),exportSuccess=ref(''),exportOverall=ref(0)
 const homeProject=createProject(validation,{title:'深海来信',id:'home-studio',silentDuration:1800})
 const draftTitle=ref('未命名作品')
 let homeAnchor=performance.now(),homeOffset=0,homeFrozen=0
 const homeTime=()=>Math.min(homeProject.duration,homeOffset+(performance.now()-homeAnchor)/1000)
 watch(motion,(next)=>{if(next==='reduced')homeFrozen=homeTime();else {homeOffset=homeFrozen;homeAnchor=performance.now()}},{flush:'sync'})
 let history:ProjectHistory|null=null,ctx:AudioContext|null=null,transport:AudioTransport|null=null
 let generation=0,photoGeneration=0,decodeCtrl:AbortController|null=null,analysisCtrl:AbortController|null=null,exportCtrl:AbortController|null=null
 let dead=false,uiRaf=0,clockAnchor=0,clockOffset=0,seekResume=false
 let pendingParam:{layerId:string;key:string;value:ParamValue}|null=null
 const mediaMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
 const bytes=new Map<string,Blob>()
 const assetResolver:AssetResolver=async(asset,signal)=>{
   if(signal?.aborted)throw new DOMException('已取消','AbortError')
   const val=bytes.get(asset.id)
   if(val)return val
   if(asset.source==='builtin'&&asset.builtinKey===DEMO_MUSIC_KEY)return createDemoMusicBlobAsync({signal})
   throw new Error('缺少本地素材：'+asset.name)
 }
 const analysisRecommendations=computed(()=>draftAudio.value?.analysis?recommendStyles(draftAudio.value.analysis):[])
 const activeAnalysis=computed(()=>activeAudio.value?.analysis??null)
 const draftBusy=computed(()=>photoBusy.value||phase.value==='decode'||phase.value==='analyze')
 const exportDimensions=computed(()=>{
  const p=project.value;if(!p)return {width:1,height:1}
  if(exportType.value!=='gif')return {width:p.canvas.width,height:p.canvas.height}
  const scale=exportSize.value/Math.max(p.canvas.width,p.canvas.height)
  return {width:Math.max(2,Math.round(p.canvas.width*scale)),height:Math.max(2,Math.round(p.canvas.height*scale))}
 })
 const exportEnd=computed(()=>Math.min(project.value?.duration??0,Math.max(0,exportStart.value)+Math.max(0,exportLength.value)))
 const exportPercent=computed(()=>Math.round(exportOverall.value))
 function getCtx(){if(!ctx||ctx.state==='closed'){ctx=new AudioContext()}return ctx}
 function motionChanged(e:MediaQueryListEvent){motion.value=e.matches?'reduced':'normal'}
 function releaseOldPhoto(){if(photo.value){URL.revokeObjectURL(photo.value.url);photo.value=null}}
 function cancelAudio(){generation++;decodeCtrl?.abort();analysisCtrl?.abort();decodeCtrl=null;analysisCtrl=null}
 function clearDraft(){
  cancelAudio();photoGeneration++;photoBusy.value=false;releaseOldPhoto();draftAudio.value=null;phase.value='idle';progress.value=0;phaseLabel.value='';audioError.value='';photoError.value='';initAspect.value=ASPECTS[0];draftTitle.value='未命名作品'
 }
 async function setPhoto(file:File){
  const token=++photoGeneration;photoBusy.value=true;photoError.value=''
  try{const result=await decodeImageFile(file);if(dead||token!==photoGeneration)return;const url=URL.createObjectURL(result.blob);releaseOldPhoto();photo.value={...result,url};if(draftTitle.value==='未命名作品')draftTitle.value=file.name.replace(/\.[^.]+$/,'').slice(0,160)}
  catch(e){if(token===photoGeneration)photoError.value=errorMessage(e)+(photo.value?'；保留此前图片 '+photo.value.asset.name+'。':'')}
  finally{if(token===photoGeneration)photoBusy.value=false}
 }
 function removePhoto(){photoGeneration++;photoBusy.value=false;releaseOldPhoto();photoError.value=''}
 function clearAudio(){cancelAudio();draftAudio.value=null;phase.value='idle';progress.value=0;phaseLabel.value='';audioError.value=''}
 const phaseNames:Record<string,string>={decode:'本地解码',prepare:'准备 PCM',spectrum:'频谱计算',tempo:'节拍估计',smooth:'平滑特征',complete:'分析完成',cache:'读取本地缓存'}
 async function analyze(data:AudioImport,token:number,autoEnter=false){
   if(token!==generation||dead)return
   analysisCtrl?.abort();const ctl=new AbortController();analysisCtrl=ctl;phase.value='analyze';phaseLabel.value='准备分析';progress.value=0;audioError.value=''
   try{
    const result=await analyzeDecodedAudio(data.decoded,{signal:ctl.signal,onProgress:p=>{if(token===generation&&!ctl.signal.aborted){phaseLabel.value=phaseNames[p.phase]??p.phase;progress.value=p.fraction}}})
    if(dead||ctl.signal.aborted||token!==generation)return
    draftAudio.value={...data,analysis:result};phase.value='complete';phaseLabel.value='分析完成';progress.value=1
    if(autoEnter&&page.value==='create'&&!photoBusy.value)enterEditor()
   }catch(e){if(token===generation&&!ctl.signal.aborted){audioError.value=errorMessage(e);phase.value='error'}}
 }
 async function setAudio(blob:Blob,name:string,demo=false,autoEnter=false){
  cancelAudio();const token=generation,ctl=new AbortController();decodeCtrl=ctl
  audioError.value='';phase.value='decode';phaseLabel.value='本地解码';progress.value=0
  try{
   checkByteSize(blob);const mime=await audioMime(blob);const dataBlob=blob.slice(0,blob.size,mime)
   const decoded=await decodeLocalAudio(getCtx(),dataBlob,ctl.signal,true)
   if(dead||ctl.signal.aborted||token!==generation)return
   const asset:Asset={id:demo?'builtin-tides':newId('audio'),kind:'audio',name:cleanName(name,'audio'),mime,byteLength:dataBlob.size,duration:decoded.duration,source:demo?'builtin':'local',...(demo?{builtinKey:DEMO_MUSIC_KEY}:{}),...(decoded.digest?{sha256:decoded.digest}:{})}
   let entry:AudioImport={asset,blob:dataBlob,decoded,analysis:null}
   draftAudio.value=entry;await analyze(entry,token,autoEnter)
  }catch(e){if(dead||ctl.signal.aborted||token!==generation)return;audioError.value=errorMessage(e)+(draftAudio.value?'；保留此前音频 '+draftAudio.value.asset.name+'。':'');phase.value='error'}
 }
 function skipAnalysis(){if(!draftAudio.value||phase.value==='decode')return;analysisCtrl?.abort();analysisCtrl=null;phase.value='skipped';phaseLabel.value='已跳过分析';progress.value=0;audioError.value=''}
 function retryAnalysis(){if(draftAudio.value&&phase.value!=='decode')void analyze(draftAudio.value,generation)}
 async function demoAudio(autoEnter=false){
  cancelAudio();const token=generation,ctl=new AbortController();decodeCtrl=ctl
  phase.value='decode';phaseLabel.value='生成原创示例音乐';progress.value=0;audioError.value=''
  try{
   const blob=await createDemoMusicBlobAsync({signal:ctl.signal})
   if(dead||page.value!=='create'||ctl.signal.aborted||token!==generation)return
   await setAudio(blob,DEMO_MUSIC_NAME,true,autoEnter)
  }catch(e){if(!dead&&!ctl.signal.aborted&&token===generation){audioError.value=errorMessage(e);phase.value='error'}}
 }
 function startCreate(example=false){
  pause();clearDraft();page.value='create';rootError.value=''
  if(example){draftTitle.value='深海来信 · 潮汐之间';void demoAudio(true)}
 }
 function publish(p:Project){
  const old=project.value?.timeline.loop,next=p.timeline.loop
  if(transport&&old&&project.value?.id===p.id&&(old.enabled!==next.enabled||old.start!==next.start||old.end!==next.end)){
   // Sync real transport on undo / redo; ordinary parameter revisions must not recreate a source.
   transport.setLoop(next)
  }
  project.value=p;preview.value=null;pendingParam=null;hasUndo.value=Boolean(history?.canUndo);hasRedo.value=Boolean(history?.canRedo)
  if(!p.layers.some(l=>l.id===selectedId.value))selectedId.value=p.layers.at(-1)?.id??''
 }
 function enterEditor(){
  if(draftBusy.value)return
  try{
   const p=createProject(validation,{image:photo.value?.asset,audio:draftAudio.value?.asset,aspect:initAspect.value,title:cleanName(draftTitle.value,'未命名作品').slice(0,160)})
   transport?.dispose();transport=null;playing.value=false;activeAudio.value=draftAudio.value
   bytes.clear()
   if(photo.value)bytes.set(photo.value.asset.id,photo.value.blob)
   if(activeAudio.value){bytes.set(activeAudio.value.asset.id,activeAudio.value.blob);transport=new AudioTransport(getCtx(),activeAudio.value.decoded.buffer);transport.setMuted(muted.value);transport.setVolume(volume.value)}
   history=new ProjectHistory(p,validation);publish(p);uiTime.value=0;clockOffset=0;clockAnchor=performance.now();scrubbing.value=false;resetPreviewStatus();panel.value='layers';page.value='editor';rootError.value=''
   clearDraft()
   scheduleTick()
  }catch(e){rootError.value=errorMessage(e)}
 }
 function goHome(){pause();cancelAudio();cancelPreview();page.value='home';clearDraft();rootError.value='';resetPreviewStatus()}
 function resumeEditor(){if(project.value){clearDraft();page.value='editor';resetPreviewStatus();rootError.value='';scheduleTick()}}
 function execute(ops:readonly Command[]){
  if(!history||!project.value)return
  try{rootError.value='';publish(history.commit(ops))}
  catch(e){rootError.value=errorMessage(e);preview.value=null;pendingParam=null}
 }
 function undo(){if(!history)return;cancelPreview();try{publish(history.undo())}catch(e){rootError.value=errorMessage(e)}}
 function redo(){if(!history)return;cancelPreview();try{publish(history.redo())}catch(e){rootError.value=errorMessage(e)}}
 function selectLayer(id:string){cancelPreview();selectedId.value=id}
 function addEffect(which:'rain'|'fireflies'|'dynamic-light'){
  const p=project.value;if(!p)return
  const c=addEffectCommand(p,which);execute([c]);if(c.op==='addLayer'&&project.value?.layers.some(l=>l.id===c.layer.id)){selectedId.value=c.layer.id;panel.value='layers'}
 }
 function setVisible(l:Layer){execute([{op:'updateLayer',layerId:l.id,patch:{visible:!l.visible}}])}
 function removeLayer(l:Layer){if(l.kind!=='scene')execute([{op:'removeLayer',layerId:l.id}])}
 function setTitle(title:string){if(title.trim())execute([{op:'setTitle',title:cleanName(title,'未命名作品').slice(0,160)}])}
 function setAspect(index:number){const a=ASPECTS[index],p=project.value;if(!a||!p)return;execute([{op:'setCanvas',canvas:{width:a.width,height:a.height,background:p.canvas.background},reflow:'preserve-relative'}])}
 function previewParam(layerId:string,key:string,value:ParamValue){
  if(!project.value)return
  try{pendingParam={layerId,key,value};preview.value=applyTransaction(project.value,project.value.revision,[{op:'setParam',...pendingParam}],validation).project}
  catch(e){rootError.value=errorMessage(e);cancelPreview()}
 }
 function commitParam(layerId:string,key:string,value:ParamValue){cancelPreview();execute([{op:'setParam',layerId,key,value}])}
 function cancelPreview(){preview.value=null;pendingParam=null}
 function resetParams(l:Layer){if(project.value)execute(resetParamsCommands(project.value,l.id,validation))}
 function setImageFit(l:Layer,fit:'cover'|'contain'|'stretch'){if(l.kind==='image')execute([{op:'updateImage',layerId:l.id,patch:{fit}}])}
 function setOpacity(l:Layer,value:number){execute([{op:'updateLayer',layerId:l.id,patch:{transform:{...l.transform,opacity:value}}}])}
 function getTime(){
  if(!project.value)return 0
  if(transport)return transport.currentTime
  const t=playing.value?clockOffset+(performance.now()-clockAnchor)/1000:clockOffset
  return playing.value&&project.value.timeline.loop.enabled?project.value.timeline.loop.start+((t-project.value.timeline.loop.start)%(project.value.timeline.loop.end-project.value.timeline.loop.start)+(project.value.timeline.loop.end-project.value.timeline.loop.start))%(project.value.timeline.loop.end-project.value.timeline.loop.start):Math.max(0,Math.min(project.value.duration,t))
 }
 function studioClock(){
  const p=project.value
  return {time:transport&&!scrubbing.value?transport.visualTime:getTime(),transport:scrubbing.value?'scrubbing' as const:playing.value?'playing' as const:'paused' as const}
 }
 function homeClock(){return {time:motion.value==='reduced'?homeFrozen:homeTime(),transport:motion.value==='reduced'?'paused' as const:'playing' as const}}
 let lastUpdate=0
 function tick(ts:number){uiRaf=0;if(dead||page.value!=='editor')return
  const t=getTime()
  if((transport?.state==='ended'||(!transport&&playing.value&&!project.value?.timeline.loop.enabled&&t>= (project.value?.duration??Infinity)))&&playing.value){playing.value=false;clockOffset=t}
  if(ts-lastUpdate>32||!playing.value){uiTime.value=t;lastUpdate=ts}
  if(playing.value)scheduleTick()
 }
 function scheduleTick(){if(!uiRaf&&!dead)uiRaf=requestAnimationFrame(tick)}
 async function play(){
  if(!project.value||playing.value)return
  rootError.value=''
  try{if(transport){await transport.play();playing.value=transport.state==='playing'}else {if(clockOffset>=project.value.duration)clockOffset=0;clockAnchor=performance.now();playing.value=true};scheduleTick()}
  catch(e){rootError.value=errorMessage(e);playing.value=false}
 }
 function pause(){
  const t=getTime();transport?.pause();clockOffset=t;playing.value=false;uiTime.value=t;cancelAnimationFrame(uiRaf);uiRaf=0
 }
 function togglePlay(){if(playing.value)pause();else void play()}
 function seek(t:number){
  if(!project.value)return
  const value=Math.max(0,Math.min(project.value.duration,t));transport?.seek(value);clockOffset=value;clockAnchor=performance.now();uiTime.value=value;if(transport?.state==='ended')playing.value=false
 }
 function beginSeek(){seekResume=playing.value;pause();scrubbing.value=true}
 function finishSeek(cancel=false){scrubbing.value=false;const resume=seekResume;seekResume=false;if(resume&&!cancel)void play()}
 function toggleMuted(){muted.value=!muted.value;transport?.setMuted(muted.value)}
 function setVolume(value:number){volume.value=Math.max(0,Math.min(1,value));transport?.setVolume(volume.value)}
 function toggleLoop(){const p=project.value;if(!p)return;const loop={...p.timeline.loop,enabled:!p.timeline.loop.enabled}
   if(transport&&p.duration<.05){rootError.value='音频过短，无法循环播放。';return}
   execute([{op:'updateTimeline',timeline:{loop}}])
 }
 function openExport(){
  if(!project.value||exportBusy.value)return
  pause();cancelPreview();exportError.value='';exportSuccess.value='';exportOpen.value=true;exportType.value='png';exportStart.value=0;exportLength.value=Math.min(3,project.value.duration);exportProgress.value=null
 }
 function closeExport(){if(exportBusy.value){exportCtrl?.abort();return}exportOpen.value=false}
 async function runExport(){
   const p=project.value;if(!p||exportBusy.value)return
   const mode=exportType.value,dimensions=exportDimensions.value,st=Math.min(p.duration,Math.max(0,exportStart.value)),en=exportEnd.value
   const ctl=new AbortController();exportCtrl=ctl;exportBusy.value=true;exportProgress.value=null;exportOverall.value=0;exportError.value='';exportSuccess.value=''
   try{
    const settings:ExportSettings={format:mode,viewport:dimensions,start:mode==='gif'?st:Math.max(0,Math.min(p.duration,uiTime.value)),
     end:mode==='gif'?en:Math.max(0,Math.min(p.duration,uiTime.value)),fps:exportFps.value,quality:quality.value,motion:motion.value,embedAudio:false,jpegQuality:.92}
    const analysis=activeAnalysis.value
    const artifact=await exportProjectMedia({project:p,settings,rendererFactory:()=>createRenderer(document.createElement('canvas'),assetResolver),sampleAudioAt:t=>sampleAt(analysis,t),signal:ctl.signal,onProgress:r=>{exportProgress.value=r;const fraction=Math.max(0,Math.min(1,r.completed/Math.max(1,r.total)));const amount=r.phase==='prepare'?fraction*8:r.phase==='render'||r.phase==='encode'?8+fraction*87:r.phase==='pack'?95+fraction*4:100;exportOverall.value=Math.max(exportOverall.value,amount)}})
    if(dead||ctl.signal.aborted)return
    const url=URL.createObjectURL(artifact.blob),a=document.createElement('a');a.href=url;a.download=artifact.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
    exportSuccess.value=`${artifact.filename} · ${artifact.width}×${artifact.height} · ${Math.max(.01,artifact.blob.size/(1024*1024)).toFixed(2)} MB`
   }catch(e){exportError.value=ctl.signal.aborted?'已取消导出，未生成下载。':errorMessage(e)}
   finally{exportBusy.value=false;exportCtrl=null}
 }
 const clearPreviewOnEscape=(e:KeyboardEvent)=>{
  if(e.key==='Escape'){
   if(exportOpen.value){closeExport();return}
   if(preview.value){cancelPreview();return}
  }
  if(page.value!=='editor'||exportOpen.value||e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLSelectElement|| (e.target instanceof HTMLElement&&e.target.isContentEditable))return
  const mod=e.ctrlKey||e.metaKey
  if(mod&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)redo();else undo()}
 }
 onMounted(()=>{mediaMotion?.addEventListener('change',motionChanged);document.addEventListener('keydown',clearPreviewOnEscape)})
 onBeforeUnmount(()=>{dead=true;cancelAudio();photoGeneration++;releaseOldPhoto();exportCtrl?.abort();cancelAnimationFrame(uiRaf);transport?.dispose();if(ctx)void ctx.close().catch(()=>{});mediaMotion?.removeEventListener('change',motionChanged);document.removeEventListener('keydown',clearPreviewOnEscape);bytes.clear()})
 return {page,motion,quality,rootError,photoError,audioError,photo,draftAudio,phase,progress,phaseLabel,photoBusy,initAspect,draftTitle,draftBusy,analysisRecommendations,
 activeAudio,activeAnalysis,project,projectVersion,homeProject,hasUndo,hasRedo,selectedId,selectedLayer,selectedDefs,panel,previewReady,stageError,reportPreviewReady,reportPreviewError,dismissStageError,playing,uiTime,muted,volume,scrubbing,
 exportOpen,exportType,exportBusy,exportProgress,exportStart,exportLength,exportFps,exportSize,exportError,exportSuccess,exportDimensions,exportEnd,exportPercent,
 assetResolver,startCreate,setPhoto,removePhoto,setAudio,clearAudio,demoAudio,skipAnalysis,retryAnalysis,enterEditor,goHome,resumeEditor,
 undo,redo,selectLayer,addEffect,setVisible,removeLayer,setTitle,setAspect,previewParam,commitParam,cancelPreview,resetParams,setImageFit,setOpacity,
 studioClock,homeClock,play,pause,togglePlay,seek,beginSeek,finishSeek,setVolume,toggleMuted,toggleLoop,openExport,closeExport,runExport}
}
