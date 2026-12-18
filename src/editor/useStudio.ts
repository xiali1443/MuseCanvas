import {computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue'
import type {Asset, AssetResolver, AudioAnalysis, AudioFeatureKey, BlendMode, EffectId, Command, Easing, Keyframe, KeyframeTrack, PropertyRef, TextLayer, Transform, TimeRange, TemplateId, ExportFormat, ExportProgress, ExportSettings, Layer, MotionMode, ParamValue, Project, RenderQuality, ValidationContext} from '../contracts'
import {applyTransaction} from '../contracts'
import {analyzeDecodedAudio, AudioTransport, createDemoMusicBlobAsync, decodeLocalAudio, DEMO_MUSIC_KEY, DEMO_MUSIC_NAME} from '../audio'
import type {DecodedAudio} from '../audio'
import {recommendStyles,sampleAt} from '../analysis'
import {createRenderer,IMPLEMENTED_TEMPLATE_IDS,IMPLEMENTED_EFFECT_IDS} from '../renderer'
import {DEFAULT_SCENE_ID} from '../renderer/sceneDefinitions'
import {exportProjectMedia} from '../export'
import {exportProjectWebP} from '../export/webp'
import {exportProjectCard} from '../export/card'
import {assertSongVisualSource,songVisualCommands,type SongVisualPlan} from '../song-ai'
import {validateExtendedSettings,EXTENDED_EXPORT_LIMITS} from '../export/extended-settings'
import { addEffectCommand, ASPECTS, audioMime, checkByteSize, cleanName, createProject, decodeImageFile, newId, nameOf, sceneLayer, ProjectHistory, resetParamsCommands } from './projectModel'
import type {Aspect} from './projectModel'
import {useStageStatus} from './stageStatus'
import {decodeLyricsFile} from '../project/lyrics'
import {scopeForStudioKey,studioHotkey} from './studioHotkeys'
import {loopDraft,playbackLoopStart,transportLoopFor,type ProjectLoop} from './loopRegion'
import {getLocalProjectStore,ProjectStorageError,type OpenedProject,type ProjectSnapshot,type StoredProjectSummary} from '../storage'
import {exportProjectFile,importProjectFile} from '../project'
import {addKeyCommand,alignTransforms,authoredTransform,authoredValue,duplicateCommands,editKeyCommand,makeImageLayer,makeTextLayer,moveKeyCommand,propertyCommands,reorderIndex,targetIsAnimatable,transformCommands,type Align} from './editorCommands'
export type Photo={asset:Asset;blob:Blob;url:string}
export type AudioImport={asset:Asset;blob:Blob;decoded:DecodedAudio;analysis:AudioAnalysis|null}
type Page='home'|'create'|'editor'
type Phase='idle'|'decode'|'analyze'|'complete'|'skipped'|'error'
type ExportType=Extract<ExportFormat,'png'|'jpg'|'gif'|'webp'|'html'>
const animatedFormat=(fmt:ExportType)=>fmt==='gif'||fmt==='webp'||fmt==='html'
const MOTION_KEY='musecanvas-motion-v1'
function savedMotion():MotionMode|null{try{const v=globalThis.localStorage?.getItem(MOTION_KEY);return v==='reduced'||v==='normal'?v:null}catch{return null}}
const initialMotion=():MotionMode=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'reduced':savedMotion()??'normal'
const errorMessage=(e:unknown)=>e instanceof Error?e.message:String(e)
export const formatTime=(seconds:number)=>{
 const c=Math.max(0,Math.round((Number.isFinite(seconds)?seconds:0)*100)),s=Math.floor(c/100),m=Math.floor(s/60)
 return String(m).padStart(2,'0')+':'+String(s%60).padStart(2,'0')+'.'+String(c%100).padStart(2,'0')
}
export function useStudio(validation:ValidationContext){
 const page=ref<Page>('home'),motion=ref<MotionMode>(initialMotion()),quality=ref<RenderQuality>('balanced')
 const rootError=ref(''),photoError=ref(''),audioError=ref('')
 const storage=getLocalProjectStore(validation),recentProjects=shallowRef<readonly StoredProjectSummary[]>([]),storageState=ref<'idle'|'saving'|'saved'|'error'>('idle'),saveError=ref(''),openError=ref(''),recentError=ref(''),portableError=ref(''),portableMessage=ref(''),manualSaveAnnouncement=ref(''),storageBusy=ref(false),portableBusy=ref(false),savedRevision=ref<number|null>(null),lastSavedAt=ref<number|null>(null),allowUnsavedReplace=ref(false)
 const storageProgress=ref(''),storageConflict=ref(false)
 const storageError=computed(()=>saveError.value||openError.value||recentError.value||portableError.value)
 let saveTimer:ReturnType<typeof setTimeout>|undefined,saveFlight:Promise<boolean>|null=null,openCtrl:AbortController|null=null,portableCtrl:AbortController|null=null,listToken=0
 const photo=shallowRef<Photo|null>(null),draftAudio=shallowRef<AudioImport|null>(null)
 const phase=ref<Phase>('idle'),progress=ref(0),phaseLabel=ref(''),photoBusy=ref(false)
 const initAspect=shallowRef<Aspect>(ASPECTS[0]),draftTemplate=ref<TemplateId>(DEFAULT_SCENE_ID)
 const activeAudio=shallowRef<AudioImport|null>(null),project=shallowRef<Project|null>(null),preview=shallowRef<Project|null>(null)
 const projectVersion=computed(()=>preview.value??project.value)
 const dirty=computed(()=>!!project.value&&project.value.revision!==savedRevision.value)
 const hasUndo=ref(false),hasRedo=ref(false)
 const selectedId=ref(''),selectedIds=shallowRef<readonly string[]>([]),selectedLayer=computed(()=>projectVersion.value?.layers.find(l=>l.id===selectedId.value)??null)
 const selectedDefs=computed(()=>{ const l=selectedLayer.value; return l?.kind==='scene'?validation.registry[l.templateId]:l?.kind==='effect'?validation.registry[l.effectId]:null })
 const playing=ref(false),uiTime=ref(0),muted=ref(false),volume=ref(.7),scrubbing=ref(false)
 const savedEditorSignature=ref('')
 const editorSignature=computed(()=>project.value?[project.value.id,selectedId.value,Math.round(uiTime.value*1000),activeAudio.value?.analysis!==null].join('|'):'')
 const editorDirty=computed(()=>!!project.value&&editorSignature.value!==savedEditorSignature.value)
 const {previewReady,stageError,reportPreviewReady,reportPreviewError,resetPreviewStatus,dismissStageError}=useStageStatus(rootError)
 const panel=ref<'layers'|'effects'|'assets'>('layers')
 const exportOpen=ref(false),exportType=ref<ExportType>('png'),exportBusy=ref(false),exportProgress=shallowRef<ExportProgress|null>(null)
 const exportStart=ref(0),exportLength=ref(3),exportFps=ref(10),exportSize=ref(480),exportAudioConsent=ref(false),exportImageQuality=ref(.92)
 const exportAnimated=computed(()=>animatedFormat(exportType.value))
 const exportError=ref(''),exportSuccess=ref(''),exportOverall=ref(0)
 const homeProject=createProject(validation,{title:'夜海生灵',id:'home-studio',silentDuration:1800,templateId:DEFAULT_SCENE_ID})
 const draftTitle=ref('未命名作品')
 let homeAnchor=performance.now(),homeOffset=0,homeFrozen=0
 const homeTime=()=>Math.min(homeProject.duration,homeOffset+(performance.now()-homeAnchor)/1000)
 watch(motion,(next)=>{if(next==='reduced')homeFrozen=homeTime();else {homeOffset=homeFrozen;homeAnchor=performance.now()}},{flush:'sync'})
 let history:ProjectHistory|null=null,ctx:AudioContext|null=null,transport:AudioTransport|null=null
 let generation=0,photoGeneration=0,decodeCtrl:AbortController|null=null,analysisCtrl:AbortController|null=null,exportCtrl:AbortController|null=null
 let dead=false,uiRaf=0,clockAnchor=0,clockOffset=0,seekResume=false
 let pendingRevision:number|null=null
 const addingImage=ref(false)
 let imageGeneration=0
 const lyricsBusy=ref(false),lyricsError=shallowRef<{layerId:string;message:string}|null>(null),lyricsNotice=shallowRef<{layerId:string;assetId:string;message:string}|null>(null)
 let lyricsGeneration=0,lyricsController:AbortController|null=null
 function cancelLyrics(){lyricsGeneration++;lyricsController?.abort();lyricsController=null;lyricsBusy.value=false;lyricsError.value=null;lyricsNotice.value=null}
 const mediaMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
 const bytes=new Map<string,Blob>()
 const assetResolver:AssetResolver=async(asset,signal)=>{
   if(signal?.aborted)throw new DOMException('已取消','AbortError')
   const val=bytes.get(asset.id)
   if(val)return val
   if(asset.source==='builtin'&&asset.builtinKey===DEMO_MUSIC_KEY)return createDemoMusicBlobAsync({signal})
   throw new Error('缺少本地素材：'+asset.name)
 }
 function snapshot():ProjectSnapshot|null{
  const p=project.value;if(!p)return null
  return {project:p,assets:new Map(bytes),editor:{timeSec:Math.max(0,Math.min(p.duration,uiTime.value)),selectedLayerId:selectedId.value||null,analysisEnabled:activeAudio.value?.analysis!==null}}
 }
 async function refreshRecent(){
  const token=++listToken
  try{const items=await storage.list();if(!dead&&token===listToken){recentProjects.value=items;recentError.value=''}}
  catch(e){if(!dead&&token===listToken)recentError.value=errorMessage(e)}
 }
 function scheduleSave(){
  clearTimeout(saveTimer);saveTimer=undefined
  if(dead||!project.value||(!dirty.value&&(!editorDirty.value||playing.value||scrubbing.value))||storageBusy.value||addingImage.value||lyricsBusy.value||exportBusy.value||portableBusy.value)return
  saveTimer=setTimeout(()=>{void saveCurrent('auto')},850)
 }
 async function saveCurrent(mode:'manual'|'auto'='manual'):Promise<boolean>{
  clearTimeout(saveTimer);saveTimer=undefined
  const id=project.value?.id
  if(!id)return true
  // Serialize CAS writes from this tab. A second request captures only after the
  // first resolves, with its returned revision, never an obsolete expectedRevision.
  const pending=()=>saveFlight
  let flight=pending();while(flight){await flight;if(dead||project.value?.id!==id)return false;if(mode==='auto'&&!dirty.value&&!editorDirty.value)return true;flight=pending()}
  const snap=snapshot();if(!snap)return true
  if(mode==='auto'&&!dirty.value&&!editorDirty.value)return true
  storageState.value='saving';saveError.value='';storageConflict.value=false
  const expectedRevision=savedRevision.value,signature=editorSignature.value
  const task=(async()=>{
   try{
    const summary=await storage.save(snap,{expectedRevision,mode,resolveAsset:assetResolver})
    if(dead||project.value?.id!==id)return false
    if(mode==='manual')manualSaveAnnouncement.value='工程已保存，修订 '+summary.revision
    savedRevision.value=summary.revision;savedEditorSignature.value=signature;lastSavedAt.value=summary.savedAt;storageState.value='saved'
    const previous=recentProjects.value.filter(a=>a.id!==summary.id)
    recentProjects.value=[summary,...previous].sort((a,b)=>b.savedAt-a.savedAt)
    return true
   }catch(e){
    if(!dead&&project.value?.id===id){saveError.value=errorMessage(e);storageState.value='error';storageConflict.value=e instanceof ProjectStorageError&&e.code==='conflict'}
    return false
   }
  })()
  saveFlight=task
  let success=false;try{success=await task;return success}finally{if(saveFlight===task)saveFlight=null;if(success&&(dirty.value||editorDirty.value))scheduleSave()}
 }
 async function saveBeforeReplace(){
  if(saveFlight)await saveFlight
  if(!project.value)return true
  if(!dirty.value){if(editorDirty.value)await saveCurrent('auto');return true}
  if(await saveCurrent('auto')&&!dirty.value)return true
  if(allowUnsavedReplace.value){allowUnsavedReplace.value=false;return true}
  rootError.value='当前作品尚未成功保存。请返回编辑器保存／导出工程，或明确确认放弃未保存修改。'
  return false
 }
 function resetSavedState(revision:number|null,at:number|null){
  clearTimeout(saveTimer);saveTimer=undefined;savedRevision.value=revision;savedEditorSignature.value='';lastSavedAt.value=at
  storageState.value=revision===null?'idle':'saved';saveError.value='';openError.value='';portableError.value='';portableMessage.value='';manualSaveAnnouncement.value='';storageConflict.value=false;allowUnsavedReplace.value=false
 }
 async function openStored(id:string,restore=false){
  if(storageBusy.value||portableBusy.value||exportBusy.value)return
  await loadProject(signal=>restore?storage.recover(id,{signal}):storage.open(id,{signal}))
 }
 async function importPortable(file:File){
  if(storageBusy.value||portableBusy.value||exportBusy.value)return
  await loadProject(signal=>importProjectFile(file,validation,{signal}))
 }
 async function loadProject(load:(signal:AbortSignal)=>Promise<OpenedProject>){
  if(storageBusy.value)return
  storageBusy.value=true;storageProgress.value='检查本地作品';rootError.value='';openError.value=''
  const ctl=new AbortController();openCtrl=ctl
  try{
   if(!await saveBeforeReplace()||ctl.signal.aborted||dead)return
   const opened=await load(ctl.signal)
   if(ctl.signal.aborted||dead)return
   if(opened.project.layers.some(l=>(l.kind==='scene'&&!IMPLEMENTED_TEMPLATE_IDS.includes(l.templateId))||(l.kind==='effect'&&!IMPLEMENTED_EFFECT_IDS.includes(l.effectId))))throw new Error('工程包含此版本尚未支持的场景或特效；当前作品未替换。')
   let nextAudio:AudioImport|null=null
   const a=opened.project.assets.find(a=>a.id===opened.project.audioAssetId)
   if(a){
    const blob=opened.assets.get(a.id);if(!blob)throw new Error('工程缺少音频素材。')
    storageProgress.value='重新解码本地音乐'
    const decoded=await decodeLocalAudio(getCtx(),blob,ctl.signal,true)
    if(decoded.duration+.001<opened.project.duration)throw new Error('已保存的作品时长超出实际音频。')
    storageProgress.value='恢复音频特征'
    const analysis=opened.editor.analysisEnabled===false?null:await analyzeDecodedAudio(decoded,{signal:ctl.signal,onProgress:q=>{if(!ctl.signal.aborted)storageProgress.value='恢复音频特征 '+Math.round(q.fraction*100)+'%'}})
    nextAudio={asset:a,blob,decoded,analysis}
   }
   if(ctl.signal.aborted||dead)return
   // Build and validate new model/transport first; current session remains
   // intact if any file, decode, analysis, loop, or history step fails.
   const nextHistory=new ProjectHistory(opened.project,validation)
   const nextTransport=nextAudio?new AudioTransport(getCtx(),nextAudio.decoded.buffer):null
   try{
    if(nextTransport){
     nextTransport.setMuted(muted.value);nextTransport.setVolume(volume.value)
     const loop=opened.project.timeline.loop
     if(loop.enabled){const actual=transportLoopFor(loop,nextTransport.duration);if(actual)nextTransport.setLoop(actual)}
     nextTransport.seek(opened.editor.timeSec)
    }
   }catch(e){nextTransport?.dispose();throw e}
   pause();transport?.dispose();transport=nextTransport;activeAudio.value=nextAudio;imageGeneration++;addingImage.value=false;cancelLyrics()
   clearDraft();bytes.clear();for(const [key,blob] of opened.assets)bytes.set(key,blob)
   history=nextHistory;selectedId.value=opened.editor.selectedLayerId??opened.project.layers.at(-1)?.id??'';selectedIds.value=selectedId.value?[selectedId.value]:[]
   resetSavedState(opened.expectedRevision,opened.summary?.savedAt??null)
   // Set old project aside before publish so its loop is never compared
   // against the freshly initialized transport.
   project.value=null;publish(opened.project);uiTime.value=opened.editor.timeSec;clockOffset=uiTime.value;clockAnchor=performance.now()
   if(opened.expectedRevision!==null)savedEditorSignature.value=editorSignature.value
   scrubbing.value=false;resetPreviewStatus();panel.value='layers';page.value='editor';rootError.value='';scheduleTick()
  }catch(e){if(!ctl.signal.aborted&&!dead)openError.value=errorMessage(e)}
  finally{if(openCtrl===ctl){openCtrl=null;storageBusy.value=false;storageProgress.value='';if(dirty.value||editorDirty.value)scheduleSave()}}
 }
 function cancelOpen(){openCtrl?.abort()}
 async function downloadProject(){
  if(!project.value||portableBusy.value||storageBusy.value)return
  pause();cancelPreview();const snap=snapshot();if(!snap)return;portableBusy.value=true;portableError.value='';portableMessage.value='';const ctl=new AbortController();portableCtrl=ctl
  try{
   const result=await exportProjectFile(snap,validation,{signal:ctl.signal,resolveAsset:assetResolver})
   if(dead||ctl.signal.aborted)return
   const url=URL.createObjectURL(result.blob),a=document.createElement('a');a.href=url;a.download=result.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);portableMessage.value='已生成工程备份 · '+result.filename
  }catch(e){if(!ctl.signal.aborted&&!dead)portableError.value=errorMessage(e)}
  finally{portableBusy.value=false;portableCtrl=null;if(dirty.value||editorDirty.value)scheduleSave()}
 }
 function saveAsCopy(){
  const p=project.value;if(!p||storageBusy.value||saveFlight)return
  pause();cancelPreview()
  const copy:Project={...p,id:newId('project'),revision:0,title:(p.title.slice(0,150)+'（副本）')}
  history=new ProjectHistory(copy,validation);resetSavedState(null,null);publish(copy);void saveCurrent('manual')
 }
 function beforeUnload(e:BeforeUnloadEvent){if(dirty.value){e.preventDefault();e.returnValue=''}}
 watch(project,scheduleSave)
 watch([selectedId,uiTime,playing,scrubbing],()=>{if(!playing.value&&!scrubbing.value&&editorDirty.value)scheduleSave()})
 watch([addingImage,lyricsBusy,exportBusy,portableBusy,storageBusy],()=>{if(dirty.value||editorDirty.value)scheduleSave()})
 const analysisRecommendations=computed(()=>draftAudio.value?.analysis?recommendStyles(draftAudio.value.analysis):[])
 const activeAnalysis=computed(()=>activeAudio.value?.analysis??null)
 const draftBusy=computed(()=>photoBusy.value||phase.value==='decode'||phase.value==='analyze')
 const exportDimensions=computed(()=>{
  const p=project.value;if(!p)return {width:1,height:1}
  if(!exportAnimated.value)return {width:p.canvas.width,height:p.canvas.height}
  const scale=exportSize.value/Math.max(p.canvas.width,p.canvas.height)
  return {width:Math.max(2,Math.round(p.canvas.width*scale)),height:Math.max(2,Math.round(p.canvas.height*scale))}
 })
 const exportEnd=computed(()=>Math.min(project.value?.duration??0,Math.max(0,exportStart.value)+Math.max(0,exportLength.value)))
 const exportPercent=computed(()=>Math.round(exportOverall.value))
 const exportFrameEstimate=computed(()=>Math.ceil(Math.max(0,exportEnd.value-exportStart.value)*exportFps.value))
 const exportSettingsError=computed(()=>{
  const p=project.value,format=exportType.value
  if(!p||format!=='webp'&&format!=='html')return ''
  try{
   const embedAudio=format==='html'&&exportAudioConsent.value
   if(embedAudio&&(!activeAudio.value||activeAudio.value.blob.size>EXTENDED_EXPORT_LIMITS.cardAudioBytes))throw Error('音乐卡片音源缺失或超过16 MiB；请取消嵌入音乐或使用较小文件。')
   validateExtendedSettings({format,viewport:exportDimensions.value,start:Math.min(p.duration,Math.max(0,exportStart.value)),end:exportEnd.value,fps:exportFps.value,quality:quality.value,motion:motion.value,embedAudio,jpegQuality:exportImageQuality.value},p.duration,format)
   return ''
  }catch(e){return errorMessage(e)}
 })
 function chooseExportFormat(mode:ExportType){
  if(exportBusy.value)return
  exportType.value=mode;exportAudioConsent.value=false;exportError.value='';exportSuccess.value=''
  if(mode==='html'){exportFps.value=20;exportSize.value=360}
  else if(mode==='webp'){exportFps.value=12;exportSize.value=480}
  else if(mode==='gif'){exportFps.value=10;exportSize.value=480}
 }
 function selectExportDuration(seconds:number){if(!project.value||exportBusy.value)return;exportLength.value=Math.max(0,Math.min(30,seconds,project.value.duration-Math.max(0,exportStart.value)))}

 function getCtx(){if(!ctx||ctx.state==='closed'){ctx=new AudioContext()}return ctx}
 function setMotionMode(value:MotionMode){motion.value=value;try{globalThis.localStorage?.setItem(MOTION_KEY,value)}catch{/* restricted browser: retain this session preference */}}
 function motionChanged(e:MediaQueryListEvent){motion.value=e.matches?'reduced':savedMotion()??'normal'}
 function releaseOldPhoto(){if(photo.value){URL.revokeObjectURL(photo.value.url);photo.value=null}}
 function cancelAudio(){generation++;decodeCtrl?.abort();analysisCtrl?.abort();decodeCtrl=null;analysisCtrl=null}
 function clearDraft(){
  cancelAudio();photoGeneration++;photoBusy.value=false;releaseOldPhoto();draftAudio.value=null;phase.value='idle';progress.value=0;phaseLabel.value='';audioError.value='';photoError.value='';initAspect.value=ASPECTS[0];draftTemplate.value=DEFAULT_SCENE_ID;draftTitle.value='未命名作品'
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
 function startCreate(example=false,templateId:TemplateId=DEFAULT_SCENE_ID){
  if(storageBusy.value)return
  pause();clearDraft();page.value='create';rootError.value=''
  if(IMPLEMENTED_TEMPLATE_IDS.includes(templateId))draftTemplate.value=templateId
  if(example){draftTitle.value=(nameOf[templateId]??'夜海生灵')+' · 潮汐之间';void demoAudio(true)}
 }
 /** Prepare runtime loop before a history mutation. A rejected audio range
  * must never move the history cursor while leaving the committed project old. */
 function prepareLoop(next:Project,previous:Project){
  const old=previous.timeline.loop,loop=next.timeline.loop
  if(next.id!==previous.id||(loop.enabled===old.enabled&&loop.start===old.start&&loop.end===old.end))return
  const current=getTime()
  if(transport){
   const actual=transportLoopFor(loop,transport.duration)
   if(actual&&(old.enabled||loop.enabled)){
    try{transport.setLoop(actual)}catch(error){
     // A source restart can fail after WebAudio changed its loop. Stop and
     // restore the previously authored transport region before rejecting.
     try{transport.pause();playing.value=false;const previousLoop=transportLoopFor(old,transport.duration);if(previousLoop)transport.setLoop(previousLoop)}catch{/* Preserve the original failure; editing state remains intact. */}
     throw error
    }
   }
   uiTime.value=Math.min(next.duration,transport.currentTime);clockOffset=uiTime.value;clockAnchor=performance.now()
  }else{
   const at=playing.value?playbackLoopStart(current,loop,next.duration):Math.min(next.duration,current)
   uiTime.value=at;clockOffset=at;clockAnchor=performance.now()
  }
 }
 function publish(p:Project){
  project.value=p;preview.value=null;pendingRevision=null;hasUndo.value=Boolean(history?.canUndo);hasRedo.value=Boolean(history?.canRedo)
  selectedIds.value=selectedIds.value.filter(id=>p.layers.some(l=>l.id===id))
  if(selectedId.value&&!selectedIds.value.includes(selectedId.value))selectedId.value=selectedIds.value.at(-1)??''
 }
 async function enterEditor(){await enterEditorInternal()}
 async function createSongVisual(file:File,plan:SongVisualPlan):Promise<boolean>{return enterEditorInternal({file,plan})}
 async function enterEditorInternal(song?:{file:File;plan:SongVisualPlan}):Promise<boolean>{
  if(draftBusy.value||storageBusy.value)return false
  if(song&&(!draftAudio.value?.analysis||phase.value!=='complete')){rootError.value='请先完成所选音乐的真实本地分析。';return false}
  const nextAudio=draftAudio.value,nextAspect=initAspect.value
  storageBusy.value=true;storageProgress.value=song?'验证专属图像与动效':'保存当前作品';rootError.value=''
  try{
   if(song){if(!nextAudio?.analysis)throw Error('请先分析当前音乐。');assertSongVisualSource(song.plan,nextAudio.decoded,nextAudio.analysis)}
   const selectedPhoto=song?await decodeImageFile(song.file):photo.value
   if(dead||page.value!=='create'||draftAudio.value!==nextAudio||initAspect.value!==nextAspect)return false
   const nextTitle=song?cleanName(song.plan.title,'专属音乐作品'):cleanName(draftTitle.value,'未命名作品')
   let p=createProject(validation,{image:selectedPhoto?.asset,audio:nextAudio?.asset,aspect:nextAspect,templateId:draftTemplate.value,title:nextTitle.slice(0,160)})
   const nextHistory=new ProjectHistory(p,validation)
   if(song){if(!selectedPhoto||!nextAudio?.analysis)throw Error('没有可用的专属图像或音乐分析。');assertSongVisualSource(song.plan,nextAudio.decoded,nextAudio.analysis);p=nextHistory.commit(songVisualCommands(p,song.plan,validation))}
   storageProgress.value='保存当前作品'
   if(!await saveBeforeReplace()||dead||page.value!=='create'||draftAudio.value!==nextAudio||initAspect.value!==nextAspect){if(song&&!rootError.value)rootError.value='当前作品尚未安全保存；请处理后重试。';return false}
   const candidate=nextAudio?new AudioTransport(getCtx(),nextAudio.decoded.buffer):null
   try{candidate?.setMuted(muted.value);candidate?.setVolume(volume.value)}catch(e){candidate?.dispose();throw e}
   transport?.dispose();transport=candidate;playing.value=false;activeAudio.value=nextAudio
   bytes.clear()
   if(selectedPhoto)bytes.set(selectedPhoto.asset.id,selectedPhoto.blob)
   if(activeAudio.value)bytes.set(activeAudio.value.asset.id,activeAudio.value.blob)
   history=nextHistory;resetSavedState(null,null);selectedId.value=p.layers.at(-1)?.id??'';selectedIds.value=selectedId.value?[selectedId.value]:[];publish(p);uiTime.value=0;clockOffset=0;clockAnchor=performance.now();scrubbing.value=false;resetPreviewStatus();panel.value='layers';page.value='editor';rootError.value=''
   clearDraft();scheduleTick();return true
  }catch(e){rootError.value=errorMessage(e);return false}
  finally{storageBusy.value=false;storageProgress.value='';scheduleSave()}
 }
 function goHome(){if(storageBusy.value)return;imageGeneration++;addingImage.value=false;cancelLyrics();pause();cancelAudio();cancelPreview();page.value='home';clearDraft();rootError.value='';resetPreviewStatus();void refreshRecent()}
 function resumeEditor(){if(!storageBusy.value&&project.value){clearDraft();page.value='editor';resetPreviewStatus();rootError.value='';scheduleTick()}}
 function execute(ops:readonly Command[]){
  if(!history||!project.value)return false
  try{rootError.value='';publish(history.commit(ops,prepareLoop));return true}
  catch(e){rootError.value=errorMessage(e);cancelPreview();return false}
 }
 function applyAssistantCommands(ops:readonly Command[]){if(!ops.length||!project.value)return;pause();cancelPreview();execute(ops)}
 function undo(){if(!history)return;cancelPreview();try{publish(history.undo(prepareLoop))}catch(e){rootError.value=errorMessage(e)}}
 function redo(){if(!history)return;cancelPreview();try{publish(history.redo(prepareLoop))}catch(e){rootError.value=errorMessage(e)}}
 function selectLayer(id:string,additive=false){
  if(id&&!project.value?.layers.some(l=>l.id===id))return
  cancelPreview()
  if(!id){selectedIds.value=[];selectedId.value='';return}
  if(!additive){selectedIds.value=[id];selectedId.value=id;return}
  if(selectedIds.value.includes(id)){selectedIds.value=selectedIds.value.filter(x=>x!==id);selectedId.value=selectedIds.value.at(-1)??''}
  else{selectedIds.value=[...selectedIds.value,id];selectedId.value=id}
 }
 function selectNew(id:string){selectLayer(id);panel.value='layers'}
 function changeScene(templateId:TemplateId){
  const p=project.value
  if(!p||!IMPLEMENTED_TEMPLATE_IDS.includes(templateId))return
  const l=p.layers.find(x=>x.kind==='scene')
  if(l?.kind==='scene'){
   if(l.locked||l.templateId===templateId)return
   pause();cancelPreview()
   if(execute([{op:'setTemplate',layerId:l.id,templateId,params:{},seed:l.seed},{op:'updateLayer',layerId:l.id,patch:{name:templateId==='deep-sea'?'深海来信 · 巨鲸（历史）':nameOf[templateId]??templateId}}])){resetPreviewStatus();selectNew(l.id)}
  }else{
   pause();cancelPreview();const scene={...sceneLayer(p,templateId),id:newId('scene')}
   if(execute([{op:'addLayer',layer:scene,index:0}])){resetPreviewStatus();selectNew(scene.id)}
  }
 }
 function addEffect(which:EffectId){
  const p=project.value;if(!p)return
  const c=addEffectCommand(p,which);if(execute([c])&&c.op==='addLayer')selectNew(c.layer.id)
 }
 function setAudioMapping(layerId:string,key:string,feature:AudioFeatureKey,amount:number,mode:'add'|'multiply'){
  const p=project.value,l=p?.layers.find(a=>a.id===layerId)
  if(!p||!l||l.locked)return
  const config=l.kind==='scene'?validation.registry[l.templateId]:l.kind==='effect'?validation.registry[l.effectId]:undefined
  const desc=config?.[key];if(desc?.kind!=='number'||!desc.animatable)return
  const existing=p.audioMappings.find(m=>m.target.layerId===layerId&&m.target.area==='param'&&m.target.key===key)
  execute([{op:'putMapping',mapping:{id:existing?.id??newId('mapping'),target:{layerId,area:'param',key},feature,amount:Math.max(0,Math.min(1,amount)),mode,clampMin:desc.min,clampMax:desc.max}}])
 }
 function removeAudioMapping(id:string){execute([{op:'removeMapping',mappingId:id}])}
 async function bindSceneCover(layerId:string,file:File){
  const p=project.value,l=p?.layers.find(a=>a.id===layerId)
  if(!p||l?.kind!=='scene'||l.templateId!=='vinyl-memories'||l.locked)return
  const token=++imageGeneration;addingImage.value=true;rootError.value=''
  try{
   const result=await decodeImageFile(file),cur=project.value?.layers.find(x=>x.id===layerId)
   if(dead||token!==imageGeneration||page.value!=='editor'||project.value?.id!==p.id||cur?.kind!=='scene'||cur.templateId!=='vinyl-memories'||cur.locked)return
   bytes.set(result.asset.id,result.blob)
   if(execute([{op:'putAsset',asset:result.asset},{op:'setSceneCover',layerId,assetId:result.asset.id}]))resetPreviewStatus()
   else bytes.delete(result.asset.id)
  }catch(e){if(token===imageGeneration)rootError.value=errorMessage(e)}
  finally{if(token===imageGeneration){addingImage.value=false;scheduleSave()}}
 }
 function clearSceneCover(layerId:string){if(execute([{op:'setSceneCover',layerId,assetId:null}]))resetPreviewStatus()}
 async function bindLyrics(layerId:string,file:File){
  const p=project.value,l=p?.layers.find(a=>a.id===layerId),session=history
  if(!p||l?.kind!=='text'||l.locked||lyricsBusy.value||storageBusy.value)return
  const token=++lyricsGeneration,ctl=new AbortController();lyricsController=ctl;lyricsBusy.value=true;lyricsError.value=null;lyricsNotice.value=null
  try{
   const result=await decodeLyricsFile(file,newId('lyrics'),p.duration,ctl.signal),cur=project.value?.layers.find(x=>x.id===layerId)
   if(dead||ctl.signal.aborted||token!==lyricsGeneration||history!==session||page.value!=='editor'||project.value?.id!==p.id||cur?.kind!=='text'||cur.locked)return
   const existing=project.value.assets.find(a=>a.kind==='lyrics'&&a.sha256===result.asset.sha256&&a.name===result.asset.name&&bytes.has(a.id))
   const asset=existing??result.asset
   const notice={layerId,assetId:asset.id,message:'已导入 '+result.cueCount+' 个定时节点。'+(result.skippedCount?'已忽略 '+result.skippedCount+' 个无效或超时条目。':'')}
   // A same-file reimport is a no-op. Do not reset the stage readiness flag:
   // the renderer's preparation key has not changed and will not reprepare.
   if(existing&&cur.lyricsAssetId===asset.id){lyricsNotice.value=notice;return}
   if(!existing)bytes.set(asset.id,result.blob)
   const ops:Command[]=[...(existing?[]:[{op:'putAsset' as const,asset}]),{op:'setLyrics',layerId,assetId:asset.id}]
   if(execute(ops)){lyricsNotice.value=notice;resetPreviewStatus()}
   else{if(!existing)bytes.delete(asset.id);lyricsError.value={layerId,message:'未能绑定歌词，原内容保持不变。'}}
  }catch(e){if(!ctl.signal.aborted&&token===lyricsGeneration)lyricsError.value={layerId,message:errorMessage(e)+' 原内容保持不变。'}}
  finally{if(token===lyricsGeneration){lyricsController=null;lyricsBusy.value=false;scheduleSave()}}
 }
 function clearLyrics(layerId:string){if(execute([{op:'setLyrics',layerId,assetId:null}])){lyricsError.value=null;lyricsNotice.value=null;resetPreviewStatus()}}
 function useAudioFilename(layerId:string){
  const l=project.value?.layers.find(a=>a.id===layerId),audio=activeAudio.value?.asset
  if(l?.kind==='text'&&audio&&!l.locked)setText(l,{text:audio.name})
 }
 function addText(){
  const p=project.value;if(!p)return;const layer=makeTextLayer(p)
  if(execute([{op:'addLayer',layer}]))selectNew(layer.id)
 }
 async function addImage(file:File){
  const p=project.value;if(!p)return
  const token=++imageGeneration;addingImage.value=true;rootError.value=''
  try{
   const result=await decodeImageFile(file)
   if(dead||token!==imageGeneration||page.value!=='editor'||project.value?.id!==p.id)return
   const current=project.value,layer=makeImageLayer(current,result.asset)
   bytes.set(result.asset.id,result.blob)
   if(execute([{op:'putAsset',asset:result.asset},{op:'addLayer',layer}]))selectNew(layer.id)
   else bytes.delete(result.asset.id)
  }catch(e){if(token===imageGeneration)rootError.value=errorMessage(e)}
  finally{if(token===imageGeneration)addingImage.value=false}
 }
 function addAssetLayer(asset:Asset){
  const p=project.value;if(!p||asset.kind!=='image'||!p.assets.some(a=>a.id===asset.id))return
  const layer=makeImageLayer(p,asset);if(execute([{op:'addLayer',layer}]))selectNew(layer.id)
 }
 function duplicateLayer(l:Layer){
  const p=project.value;if(!p)return
  try{const d=duplicateCommands(p,l.id);if(execute(d.ops))selectNew(d.id)}catch(e){rootError.value=errorMessage(e)}
 }
 function reorderLayer(id:string,index:number){
  const p=project.value;if(!p)return
  const layer=p.layers.find(l=>l.id===id)
  if(!layer||layer.kind==='scene'||layer.locked)return
  const min=p.layers[0]?.kind==='scene'?1:0
  execute([{op:'reorderLayer',layerId:id,index:Math.min(p.layers.length-1,Math.max(min,index))}])
 }
 function reorderBy(l:Layer,delta:number){const p=project.value;if(!p)return;const i=reorderIndex(p,l.id,delta);if(i!==undefined)reorderLayer(l.id,i)}
 function setLayerBlend(l:Layer,blendMode:BlendMode){if(!l.locked)execute([{op:'updateLayer',layerId:l.id,patch:{blendMode}}])}
 function setVisible(l:Layer){execute([{op:'updateLayer',layerId:l.id,patch:{visible:!l.visible}}])}
 function toggleLock(l:Layer){execute([{op:'updateLayer',layerId:l.id,patch:{locked:!l.locked}}])}
 function renameLayer(l:Layer,name:string){if(name.trim())execute([{op:'updateLayer',layerId:l.id,patch:{name:cleanName(name,l.name).slice(0,100)}}])}
 function removeLayer(l:Layer){if(l.kind!=='scene'&&!l.locked)execute([{op:'removeLayer',layerId:l.id}])}
 function removeSelected(){
  const p=project.value;if(!p)return
  const selected=p.layers.filter(l=>selectedIds.value.includes(l.id)&&l.kind!=='scene'&&!l.locked)
  if(selected.length)execute(selected.map(l=>({op:'removeLayer',layerId:l.id})))
 }
 function setTitle(title:string){if(title.trim())execute([{op:'setTitle',title:cleanName(title,'未命名作品').slice(0,160)}])}
 function setAspect(index:number){const a=ASPECTS[index],p=project.value;if(!a||!p)return;execute([{op:'setCanvas',canvas:{width:a.width,height:a.height,background:p.canvas.background},reflow:'preserve-relative'}])}
 function previewCommands(ops:readonly Command[]){
  const p=project.value;if(!p)return false
  try{
   if(pendingRevision!==null&&pendingRevision!==p.revision)throw new Error('作品已更改，请重新操作。')
   pendingRevision=p.revision
   preview.value=applyTransaction(p,p.revision,ops,validation).project
   return true
  }catch(e){rootError.value=errorMessage(e);cancelPreview();return false}
 }
 function commitPreview(ops:readonly Command[]){
  if(pendingRevision!==null&&project.value?.revision!==pendingRevision){rootError.value='作品已更改，请重新操作。';cancelPreview();return false}
  cancelPreview();return execute(ops)
 }
 function cancelPreview(){preview.value=null;pendingRevision=null}
 function setProperty(target:PropertyRef,value:ParamValue,temporary=false){
  const p=project.value;if(!p)return
  if(playing.value)pause()
  try{
   const ops=propertyCommands(p,target,value,uiTime.value,validation)
   if(temporary)previewCommands(ops);else commitPreview(ops)
  }catch(e){rootError.value=errorMessage(e);cancelPreview()}
 }
 function previewParam(layerId:string,key:string,value:ParamValue){if(playing.value)pause();setProperty({layerId,area:'param',key},value,true)}
 function commitParam(layerId:string,key:string,value:ParamValue){if(playing.value)pause();setProperty({layerId,area:'param',key},value)}
 function setTransforms(changes:ReadonlyMap<string,Partial<Transform>>,temporary=false,time=uiTime.value){
  const p=project.value;if(!p)return false
  try{
   const ops=transformCommands(p,changes,time,validation)
   return temporary?previewCommands(ops):commitPreview(ops)
  }catch(e){rootError.value=errorMessage(e);cancelPreview();return false}
 }
 function setTransformValue(l:Layer,key:keyof Transform,value:number,temporary=false){
  if(playing.value)pause()
  return setTransforms(new Map([[l.id,{[key]:value}]]),temporary)
 }
 function alignSelected(which:Align){
  const p=project.value;if(!p)return;pause()
  const ts=new Map(p.layers.filter(l=>selectedIds.value.includes(l.id)&&!l.locked&&l.visible&&uiTime.value>=l.range.start&&uiTime.value<=l.range.end).map(l=>[l.id,authoredTransform(p,l,uiTime.value,validation)]))
  if(ts.size)setTransforms(alignTransforms(ts,p.canvas,which))
 }
 function nudgeSelected(dx:number,dy:number){
  const p=project.value;if(!p||!selectedIds.value.length)return;pause()
  const changes=new Map<string,Partial<Transform>>()
  for(const l of p.layers.filter(l=>selectedIds.value.includes(l.id)&&!l.locked&&l.visible&&uiTime.value>=l.range.start&&(uiTime.value<l.range.end||(uiTime.value===p.duration&&l.range.end===p.duration)))){const t=authoredTransform(p,l,uiTime.value,validation);changes.set(l.id,{x:t.x+dx,y:t.y+dy})}
  if(changes.size)setTransforms(changes)
 }
 function valueAt(target:PropertyRef){const p=projectVersion.value;return p?authoredValue(p,target,uiTime.value,validation):undefined}
 function resetParams(l:Layer){
  const p=project.value;if(!p||l.locked)return;pause()
  const ops=resetParamsCommands(p,l.id,validation).flatMap(c=>c.op==='setParam'?propertyCommands(p,{layerId:l.id,area:'param',key:c.key},c.value,uiTime.value,validation):[])
  execute(ops)
 }
 function setImageFit(l:Layer,fit:'cover'|'contain'|'stretch'){if(l.kind==='image')execute([{op:'updateImage',layerId:l.id,patch:{fit}}])}
 function setOpacity(l:Layer,value:number){setTransformValue(l,'opacity',value)}
 function setText(l:TextLayer,patch:Extract<Command,{op:'updateText'}>['patch']){execute([{op:'updateText',layerId:l.id,patch}])}
 function setRange(l:Layer,range:TimeRange,temporary=false){
  const p=project.value;if(!p||l.locked)return false
  if(!Number.isFinite(range.start)||!Number.isFinite(range.end)||range.start<0||range.end>p.duration||range.end<=range.start){rootError.value='图层时段必须在作品长度内，结束大于开始。';cancelPreview();return false}
  const ops:Command[]=[{op:'updateLayer',layerId:l.id,patch:{range}}]
  return temporary?previewCommands(ops):commitPreview(ops)
 }
 function addKeyframe(target:PropertyRef){
  const p=project.value;if(!p)return;pause()
  try{execute([addKeyCommand(p,target,uiTime.value,validation)])}catch(e){rootError.value=errorMessage(e)}
 }
 function canAnimate(target:PropertyRef){return !!project.value&&targetIsAnimatable(project.value,target,validation)}
 function moveKeyframe(track:KeyframeTrack,frame:Keyframe,time:number,temporary=false){
  const p=project.value;if(!p)return false
  try{const c=moveKeyCommand(p,track,frame,time);return temporary?previewCommands([c]):commitPreview([c])}
  catch(e){rootError.value=errorMessage(e);cancelPreview();return false}
 }
 function editKeyframe(track:KeyframeTrack,frame:Keyframe,patch:Partial<Pick<Keyframe,'easing'|'value'>>){execute([editKeyCommand(track,frame,patch)])}
 function deleteKeyframe(track:KeyframeTrack,frame:Keyframe){execute([{op:'removeKeyframe',trackId:track.id,frameId:frame.id}])}
 function getTime(){
  if(!project.value)return 0
  if(transport)return Math.min(project.value.duration,transport.currentTime)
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
  if((transport?.state==='ended'||(playing.value&&!project.value?.timeline.loop.enabled&&t>= (project.value?.duration??Infinity)))&&playing.value){pause();clockOffset=t}
  if(ts-lastUpdate>32||!playing.value){uiTime.value=t;lastUpdate=ts}
  if(playing.value)scheduleTick()
 }
 function scheduleTick(){if(!uiRaf&&!dead)uiRaf=requestAnimationFrame(tick)}
 async function play(){
  if(!project.value||playing.value)return
  rootError.value=''
  try{const p=project.value;if(transport){const current=transport,at=playbackLoopStart(current.currentTime,p.timeline.loop,p.duration);if(at!==current.currentTime)current.seek(at)
   // Entering a loop from outside it changes the actual transport immediately.
   // Publish the playhead before reporting playback, not on a later RAF.
   uiTime.value=at;await current.play();if(transport!==current)return
   uiTime.value=Math.min(p.duration,current.currentTime);playing.value=current.state==='playing'}else {clockOffset=playbackLoopStart(clockOffset,p.timeline.loop,p.duration);uiTime.value=clockOffset;clockAnchor=performance.now();playing.value=true};scheduleTick()}
  catch(e){rootError.value=errorMessage(e);playing.value=false}
 }
 function pause(){
  const t=getTime();transport?.pause();clockOffset=t;playing.value=false;uiTime.value=t;cancelAnimationFrame(uiRaf);uiRaf=0
 }
 function togglePlay(){if(playing.value)pause();else void play()}
 function seek(t:number){
  if(!project.value)return
  const p=project.value,value=Math.max(0,Math.min(p.duration,t)),loop=p.timeline.loop;transport?.seek(value);const at=playing.value&&loop.enabled&&(value<loop.start||value>=loop.end)?loop.start:value;clockOffset=at;clockAnchor=performance.now();uiTime.value=at;if(transport?.state==='ended')playing.value=false
 }
 function beginSeek(){seekResume=playing.value;pause();scrubbing.value=true}
 function finishSeek(cancel=false){scrubbing.value=false;const resume=seekResume;seekResume=false;if(resume&&!cancel)void play()}
 function toggleMuted(){muted.value=!muted.value;transport?.setMuted(muted.value)}
 function setVolume(value:number){volume.value=Math.max(0,Math.min(1,value));transport?.setVolume(volume.value)}
 function setLoopRegion(loop:ProjectLoop){
  const p=project.value;if(!p)return false
  // Disabling a previously imported short range is always valid. Enabling
  // or changing endpoints requires the stronger audio/clock authoring bound.
  if(loop.enabled||loop.start!==p.timeline.loop.start||loop.end!==p.timeline.loop.end){
   const valid=loopDraft(String(loop.start),String(loop.end),loop.enabled,p.duration,!!transport)
   if(!valid.loop){rootError.value=valid.error;return false}
  }
  return execute([{op:'updateTimeline',timeline:{loop}}])
 }
 function toggleLoop(){const p=project.value;if(p)setLoopRegion({...p.timeline.loop,enabled:!p.timeline.loop.enabled})}
 function openExport(){
  if(!project.value||exportBusy.value)return
  pause();cancelPreview();exportError.value='';exportSuccess.value='';exportOpen.value=true;exportType.value='png';exportAudioConsent.value=false;exportStart.value=0;exportLength.value=Math.min(3,project.value.duration);exportProgress.value=null
 }
 function closeExport(){if(exportBusy.value){exportCtrl?.abort();return}exportOpen.value=false}
 async function runExport(){
   const p=project.value;if(!p||exportBusy.value)return
   const mode=exportType.value,dimensions=exportDimensions.value,st=Math.min(p.duration,Math.max(0,exportStart.value)),en=exportEnd.value,dynamic=animatedFormat(mode),confirmedAudio=mode==='html'&&exportAudioConsent.value
   const ctl=new AbortController();exportCtrl=ctl;exportBusy.value=true;exportProgress.value=null;exportOverall.value=0;exportError.value='';exportSuccess.value=''
   try{
    if(exportSettingsError.value)throw Error(exportSettingsError.value)
    const settings:ExportSettings={format:mode,viewport:dimensions,start:dynamic?st:Math.max(0,Math.min(p.duration,uiTime.value)),
     end:dynamic?en:Math.max(0,Math.min(p.duration,uiTime.value)),fps:exportFps.value,quality:quality.value,motion:motion.value,embedAudio:confirmedAudio,jpegQuality:exportImageQuality.value}
    const analysis=activeAnalysis.value
    const job={project:p,settings,rendererFactory:()=>createRenderer(document.createElement('canvas'),assetResolver),sampleAudioAt:(t:number)=>sampleAt(analysis,t),signal:ctl.signal,onProgress:(r:ExportProgress)=>{exportProgress.value=r;const fraction=Math.max(0,Math.min(1,r.completed/Math.max(1,r.total)));const amount=r.phase==='prepare'?fraction*8:r.phase==='render'||r.phase==='encode'?8+fraction*87:r.phase==='pack'?95+fraction*4:100;exportOverall.value=Math.max(exportOverall.value,amount)}}
    const audioAsset=confirmedAudio?p.assets.find(a=>a.id===p.audioAssetId&&a.kind==='audio'):undefined
    if(confirmedAudio&&!audioAsset)throw Error('当前工程没有可嵌入的本地音频')
    const artifact=mode==='webp'?await exportProjectWebP(job):mode==='html'?await exportProjectCard({...job,confirmedEmbedAudio:confirmedAudio,...(audioAsset?{audioBlob:await assetResolver(audioAsset,ctl.signal)}:{})}):await exportProjectMedia(job)
    if(dead||ctl.signal.aborted)return
    const url=URL.createObjectURL(artifact.blob),a=document.createElement('a');a.href=url;a.download=artifact.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
    exportSuccess.value=`${artifact.filename} · ${artifact.width}×${artifact.height} · ${Math.max(.01,artifact.blob.size/(1024*1024)).toFixed(2)} MB`
   }catch(e){exportError.value=ctl.signal.aborted?'已取消导出，未生成下载。':errorMessage(e)}
   finally{exportBusy.value=false;exportCtrl=null}
 }
 const clearPreviewOnEscape=(e:KeyboardEvent)=>{
  const scope=scopeForStudioKey(e.target)
  const action=studioHotkey(e,{scope,modal:!!document.querySelector('dialog[open]')||exportOpen.value,editor:page.value==='editor',preview:!!preview.value,busy:storageBusy.value||portableBusy.value||exportBusy.value||storageState.value==='saving'})
  if(!action)return
  e.preventDefault()
  if(action==='undo')undo()
  else if(action==='redo')redo()
  else if(action==='cancel-preview')cancelPreview()
  else if(action==='play-pause')togglePlay()
  else if(action==='save')void saveCurrent('manual')
  else if(action==='save-pending-input'){
   const field=e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement?e.target:null
   const draft=field?.value,start=field?.selectionStart,end=field?.selectionEnd,direction=field?.selectionDirection
   rootError.value='请先完成当前字段输入（Tab 或 Enter），再保存工程。'
   // Rendering the warning must not erase a raw uncommitted field controlled
   // by its change event. Restore only the same still-focused field's draft.
   if(field&&draft!==undefined)void nextTick(()=>{
    if(!field.isConnected||document.activeElement!==field||field.value===draft)return
    field.value=draft
    if(start!==null&&start!==undefined&&end!==null&&end!==undefined)try{field.setSelectionRange(start,end,direction??undefined)}catch{/* number input */}
   })
  }
  else if(action==='delete-layers'){
   removeSelected()
   // A focused layer button may have disappeared; never fall back to an
   // arbitrary document/body shortcut context.
   if(scope==='layer')void nextTick(()=>{
    if(document.activeElement?.isConnected&&document.activeElement!==document.body)return
    const target=document.querySelector<HTMLElement>('.studio-layer-row.selected .layer-select,.studio-layer-row .layer-select')
    if(target)target.focus({preventScroll:true})
    else document.querySelector<SVGSVGElement>('.stage-overlay')?.focus({preventScroll:true})
   })
  }
 }
 onMounted(()=>{void refreshRecent();window.addEventListener('beforeunload',beforeUnload);mediaMotion?.addEventListener('change',motionChanged);document.addEventListener('keydown',clearPreviewOnEscape)})
 onBeforeUnmount(()=>{dead=true;clearTimeout(saveTimer);openCtrl?.abort();portableCtrl?.abort();window.removeEventListener('beforeunload',beforeUnload);storage.close();imageGeneration++;cancelLyrics();cancelAudio();photoGeneration++;releaseOldPhoto();exportCtrl?.abort();cancelAnimationFrame(uiRaf);transport?.dispose();if(ctx)void ctx.close().catch(()=>{});mediaMotion?.removeEventListener('change',motionChanged);document.removeEventListener('keydown',clearPreviewOnEscape);bytes.clear()})
 return {page,motion,setMotionMode,quality,rootError,recentProjects,storageState,storageError,saveError,openError,recentError,portableError,portableMessage,manualSaveAnnouncement,storageBusy,storageProgress,portableBusy,savedRevision,lastSavedAt,dirty,allowUnsavedReplace,storageConflict,saveCurrent,refreshRecent,openStored,importPortable,cancelOpen,downloadProject,saveAsCopy,photoError,audioError,photo,draftAudio,phase,progress,phaseLabel,photoBusy,initAspect,draftTemplate,draftTitle,draftBusy,analysisRecommendations,
 activeAudio,activeAnalysis,project,projectVersion,homeProject,hasUndo,hasRedo,selectedId,selectedIds,selectedLayer,selectedDefs,panel,previewReady,stageError,reportPreviewReady,reportPreviewError,dismissStageError,playing,uiTime,muted,volume,scrubbing,
 exportOpen,exportType,exportAnimated,exportBusy,exportProgress,exportStart,exportLength,exportFps,exportSize,exportAudioConsent,exportImageQuality,exportFrameEstimate,exportSettingsError,chooseExportFormat,selectExportDuration,exportError,exportSuccess,exportDimensions,exportEnd,exportPercent,
 assetResolver,startCreate,setPhoto,removePhoto,setAudio,clearAudio,demoAudio,skipAnalysis,retryAnalysis,enterEditor,createSongVisual,goHome,resumeEditor,
 undo,redo,selectLayer,changeScene,applyAssistantCommands,addEffect,setAudioMapping,removeAudioMapping,bindSceneCover,clearSceneCover,bindLyrics,clearLyrics,useAudioFilename,lyricsBusy,lyricsError,lyricsNotice,addText,addImage,addingImage,addAssetLayer,duplicateLayer,reorderLayer,reorderBy,setLayerBlend,setVisible,toggleLock,renameLayer,removeLayer,removeSelected,setTitle,setAspect,previewParam,commitParam,cancelPreview,resetParams,setImageFit,setOpacity,setProperty,setTransforms,setTransformValue,alignSelected,nudgeSelected,valueAt,setText,setRange,addKeyframe,canAnimate,moveKeyframe,editKeyframe,deleteKeyframe,
 studioClock,homeClock,play,pause,togglePlay,seek,beginSeek,finishSeek,setVolume,toggleMuted,toggleLoop,setLoopRegion,openExport,closeExport,runExport}
}
