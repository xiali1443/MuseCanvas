<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import '../theme/index.css'
import './studio.css'
import Brand from '../theme/Brand.vue'
import Icon from '../theme/Icon.vue'
import LiveCanvas from '../components/LiveCanvas.vue'
import AudioWave from '../components/AudioWave.vue'
import SpectrumBars from '../components/SpectrumBars.vue'
import StageOverlay from '../components/StageOverlay.vue'
import TimelineEditor from '../components/TimelineEditor.vue'
import LayerInspector from '../components/LayerInspector.vue'
import LyricsInspector from '../components/LyricsInspector.vue'
import StudioAssistant from '../components/StudioAssistant.vue'
import SongVisualStudio from '../components/SongVisualStudio.vue'
import LiteStudio from '../components/LiteStudio.vue'
import type {SongVisualPlan} from '../song-ai'
import StudioGuide from '../components/StudioGuide.vue'
import AudioStory from '../components/AudioStory.vue'
import LoopRangeDialog from '../components/LoopRangeDialog.vue'
import StudioNotice from '../components/StudioNotice.vue'
import type {NoticeAction} from '../components/StudioNotice.vue'
import {resolveStudioLayout} from '../components/studioLayout'
import type {AssistantValidation} from '../ai'
import {evaluateProjectAt,type ValidationContext} from '../contracts'
import {sampleAt} from '../analysis'
import {authoredTransform,type Point} from './editorCommands'
import {CONCEPT_THUMBNAIL_LIST,CONCEPT_THUMBNAILS} from '../assets/art/catalog'
import {IMPLEMENTED_EFFECT_IDS,IMPLEMENTED_TEMPLATE_IDS,PARAMETER_REGISTRY} from '../renderer/registry'
import {DEMO_MUSIC_KEY} from '../audio'
import type {AudioFeatureKey, BlendMode, EffectId, Layer, TemplateId, ParamDescriptor, ParamValue, RenderQuality} from '../contracts'
import {ASPECTS,nameOf} from './projectModel'
import {formatTime,useStudio} from './useStudio'
const editorContext:AssistantValidation={registry:PARAMETER_REGISTRY,builtinKeys:new Set([DEMO_MUSIC_KEY]),supportedTemplateIds:new Set(IMPLEMENTED_TEMPLATE_IDS),supportedEffectIds:new Set(IMPLEMENTED_EFFECT_IDS)}
const {
 page,motion,setMotionMode,quality,rootError,recentProjects,storageState,storageError,saveError,openError,recentError,portableError,portableMessage,manualSaveAnnouncement,storageBusy,storageProgress,portableBusy,savedRevision,lastSavedAt,dirty,allowUnsavedReplace,storageConflict,saveCurrent,refreshRecent,openStored,importPortable,cancelOpen,downloadProject,saveAsCopy,photoError,audioError,photo,draftAudio,phase,progress,phaseLabel,photoBusy,initAspect,draftTemplate,draftTitle,draftBusy,analysisRecommendations,
 activeAudio,activeAnalysis,project,projectVersion,homeProject,hasUndo,hasRedo,selectedId,selectedIds,selectedLayer,selectedDefs,panel,previewReady,stageError,reportPreviewReady,reportPreviewError,dismissStageError,playing,uiTime,muted,volume,scrubbing,
 exportOpen,exportType,exportAnimated,exportBusy,exportProgress,exportStart,exportLength,exportFps,exportSize,exportAudioConsent,exportImageQuality,exportFrameEstimate,exportSettingsError,chooseExportFormat,selectExportDuration,exportError,exportSuccess,exportDimensions,exportEnd,exportPercent,
 assetResolver,startCreate,setPhoto,removePhoto,setAudio,clearAudio,demoAudio,skipAnalysis,retryAnalysis,enterEditor,createSongVisual,goHome,resumeEditor,
 undo,redo,selectLayer,changeScene,applyAssistantCommands,addEffect,setAudioMapping,removeAudioMapping,bindSceneCover,clearSceneCover,bindLyrics,clearLyrics,useAudioFilename,lyricsBusy,lyricsError,lyricsNotice,addText,addImage,addingImage,addAssetLayer,duplicateLayer,reorderLayer,reorderBy,setLayerBlend,setVisible,toggleLock,renameLayer,removeLayer,removeSelected,setTitle,setAspect,previewParam,commitParam,cancelPreview,resetParams,setImageFit,setOpacity,setProperty,setTransforms,setTransformValue,alignSelected,nudgeSelected,valueAt,setText,setRange,addKeyframe,canAnimate,moveKeyframe,editKeyframe,deleteKeyframe,
 studioClock,homeClock,pause,togglePlay,seek,beginSeek,finishSeek,setVolume,toggleMuted,toggleLoop,setLoopRegion,openExport,closeExport,runExport
}=useStudio(editorContext)
const projectFileInput=ref<HTMLInputElement|null>(null)
const homeReady=ref(false),homeError=ref(''),exportDialog=ref<HTMLDialogElement|null>(null),exportTrigger=ref<HTMLButtonElement|null>(null)
const titleInput=ref<HTMLInputElement|null>(null),createHeading=ref<HTMLElement|null>(null),homeHeading=ref<HTMLElement|null>(null),editorHeading=ref<HTMLElement|null>(null)
// The input has an authored draft separate from the committed project title.
const editorTitleDraft=ref('')
watch([()=>project.value?.id,()=>project.value?.title],([,title])=>{editorTitleDraft.value=title??''},{immediate:true})
function commitEditorTitle(){setTitle(editorTitleDraft.value);editorTitleDraft.value=project.value?.title??editorTitleDraft.value}
function editorTitleKey(e:KeyboardEvent){if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();commitEditorTitle();(e.currentTarget as HTMLInputElement).blur()}}
const homeGuideDialog=ref<InstanceType<typeof StudioGuide>|null>(null)
const assistantOpen=ref(false),assistantTrigger=ref<HTMLButtonElement|null>(null)
function showAssistant(){pause();cancelPreview();assistantOpen.value=true}
function hideAssistant(){assistantOpen.value=false;void nextTick(()=>assistantTrigger.value?.focus({preventScroll:true}))}
const editorMode=ref<'pro'|'lite'>('pro')
const songVisualOpen=ref(false),songVisualTrigger=ref<HTMLButtonElement|null>(null)
const songVisualError=ref('')
const songAspect=computed<'16:9'|'9:16'|'1:1'|'4:5'>(()=>initAspect.value.width===initAspect.value.height?'1:1':initAspect.value.width>initAspect.value.height?'16:9':initAspect.value.width/initAspect.value.height>.7?'4:5':'9:16')
function showSongVisual(){if(draftAudio.value?.analysis&&phase.value==='complete'&&!draftBusy.value&&!storageBusy.value){songVisualError.value='';songVisualOpen.value=true}}
function hideSongVisual(){if(storageBusy.value)return;songVisualOpen.value=false;void nextTick(()=>songVisualTrigger.value?.focus({preventScroll:true}))}
async function applySongVisual(result:{file:File;plan:SongVisualPlan;imageSource:'generated'|'local'}){
 if(!songVisualOpen.value||storageBusy.value||!draftAudio.value?.analysis)return
 songVisualError.value=''
 const ok=await createSongVisual(result.file,result.plan)
 if(ok)songVisualOpen.value=false
 else songVisualError.value=rootError.value||saveError.value||'未创建作品；请核对图片与方案后重试。'
}
watch(()=>draftAudio.value?.decoded,()=>{if(songVisualOpen.value&&!storageBusy.value)hideSongVisual()})
async function selectEditorMode(mode:'pro'|'lite'){
 if(mode===editorMode.value||storageBusy.value||exportBusy.value||exportOpen.value)return
 if(page.value==='editor'){
  if(document.fullscreenElement&&document.fullscreenElement===fullscreenStage.value)await document.exitFullscreen().catch(()=>{})
  pause();cancelPreview();reportPreviewReady(false)
 }
 editorMode.value=mode
 await nextTick()
 if(page.value==='editor'){
  if(mode==='pro')editorHeading.value?.focus({preventScroll:true})
  else document.querySelector<HTMLElement>('[data-testid="lite-studio"]')?.focus({preventScroll:true})
 }
}
function openLiteExport(format:'png'|'webp'|'gif'|'html'){if(!previewReady.value||exportBusy.value)return;openExport();chooseExportFormat(format);if(format!=='png'&&project.value){exportStart.value=Math.max(0,Math.min(uiTime.value,project.value.duration-5));selectExportDuration(5)}}

const photoDrop=ref(false),audioDrop=ref(false)
const availableTemplates=IMPLEMENTED_TEMPLATE_IDS
const templateOptions=computed(()=>availableTemplates.map(id=>({id,title:id==='deep-sea'?'深海巨鲸（历史技术预览）':CONCEPT_THUMBNAILS[id].title})))
const availableEffects=IMPLEMENTED_EFFECT_IDS
const effectInfo:Record<EffectId,{title:string;desc:string;symbol:'wave'|'spark'|'wand'}>={
 rain:{title:'细雨',desc:'远近雨丝 · 空间流动',symbol:'wave'},
 snow:{title:'飘雪',desc:'柔和层次 · 风向变化',symbol:'spark'},
 fireflies:{title:'萤火微光',desc:'自然漂浮 · 呼吸亮度',symbol:'spark'},
 petals:{title:'花瓣飘落',desc:'局部旋转 · 空气摆动',symbol:'wave'},
 bokeh:{title:'散景光斑',desc:'柔和焦外 · 漂浮光点',symbol:'spark'},
 grain:{title:'胶片颗粒',desc:'细微纹理 · 复古质感',symbol:'wand'},
 ripple:{title:'水波纹',desc:'底图采样 · 自然折射',symbol:'wave'},
 stars:{title:'星空粒子',desc:'远近星光 · 缓慢漂移',symbol:'spark'},
 spectrum:{title:'音频频谱',desc:'真实频段 · 三种排列',symbol:'wave'},
 'edge-glow':{title:'边缘发光',desc:'依据实际图像边缘采样',symbol:'wand'},
 'dynamic-light':{title:'流动光影',desc:'克制的局部光照变化',symbol:'wand'},
 meteors:{title:'流星',desc:'独立时段 · 可调拖尾',symbol:'spark'},
 fog:{title:'烟雾与薄雾',desc:'多层噪声场 · 缓慢流动',symbol:'wave'},
 aurora:{title:'极光',desc:'柔和帘幕 · 多层光带',symbol:'wand'},
 dust:{title:'光尘',desc:'空气微粒 · 独立纵深',symbol:'spark'}
}
const aspectIndex=computed(()=>ASPECTS.findIndex(a=>a.width===project.value?.canvas.width&&a.height===project.value?.canvas.height))
const currentScene=computed(()=>project.value?.layers.find(l=>l.kind==='scene'))
const currentConcept=computed(()=>currentScene.value?.kind==='scene'?CONCEPT_THUMBNAILS[currentScene.value.templateId]:null)
const currentCredit=computed(()=>currentScene.value?.kind==='scene'&&currentScene.value.templateId==='deep-sea'?'历史技术预览':'实时动态场景')
function updateScene(e:Event){changeScene((e.target as HTMLSelectElement).value as TemplateId)}
const trackName=computed(()=>activeAudio.value?.asset.name??'无音频 · 环境动画')
const currentPhoto=computed(()=>project.value?.layers.find(l=>l.kind==='image'))
const sourceName=computed(()=>currentScene.value?.kind==='scene'?nameOf[currentScene.value.templateId]:'自定义图像')
const selectedParamList=computed(()=>Object.entries(selectedDefs.value??{}))
const mappingOptions=computed(()=>selectedParamList.value.filter(([,d])=>d.kind==='number'&&d.animatable))
const mappingKey=ref(''),mappingFeature=ref<AudioFeatureKey>('energy'),mappingMode=ref<'add'|'multiply'>('multiply'),mappingAmount=ref(.25)
const mapFeatureList:readonly {key:AudioFeatureKey;label:string}[]=[{key:'energy',label:'整体能量'},{key:'low',label:'低频'},{key:'mid',label:'中频'},{key:'high',label:'高频'},{key:'onset',label:'起音'},{key:'beatPulse',label:'估计节拍'}]
const existingMappings=computed(()=>project.value?.audioMappings.filter(m=>m.target.layerId===selectedLayer.value?.id)??[])
watch([selectedId,mappingOptions],()=>{if(!mappingOptions.value.some(([k])=>k===mappingKey.value))mappingKey.value=mappingOptions.value[0]?.[0]??''})
watch([selectedId,mappingKey],()=>{const m=existingMappings.value.find(a=>a.target.area==='param'&&a.target.key===mappingKey.value);mappingFeature.value=m?.feature??'energy';mappingMode.value=m?.mode??'multiply';mappingAmount.value=m?.amount??.25})
function applyMapping(){if(selectedLayer.value&&mappingKey.value)setAudioMapping(selectedLayer.value.id,mappingKey.value,mappingFeature.value,mappingAmount.value,mappingMode.value)}
const coverInput=ref<HTMLInputElement|null>(null)
function pickCover(e:Event){const el=e.target as HTMLInputElement,f=el.files?.[0];if(f&&selectedLayer.value?.kind==='scene')void bindSceneCover(selectedLayer.value.id,f);el.value=''}
function enumLabel(value:string){return ({linear:'线性',ring:'环形',mirror:'镜像'} as Record<string,string>)[value]??value}

const pageGallery=ref<HTMLElement|null>(null),homeGuide=ref<HTMLElement|null>(null),mobilePane=ref<'tools'|'inspector'>('tools')
const exportPhaseNames:Record<string,string>={prepare:'准备画面',render:'渲染画面',encode:'编码',pack:'打包',complete:'完成'}
const selectedTypeName=computed(()=>selectedLayer.value?.kind==='scene'?'旗舰场景':selectedLayer.value?.kind==='effect'?'动态特效':selectedLayer.value?.kind==='image'?'图片素材':selectedLayer.value?.kind==='text'?'文字':'')
function kindIcon(l:Layer){return l.kind==='scene'?'image' as const:l.kind==='effect'?'spark' as const:l.kind==='image'?'image' as const:'type' as const}
function filePick(e:Event,kind:'image'|'audio'){
 const el=e.target as HTMLInputElement,f=el.files?.[0];if(!f)return
 if(kind==='image')void setPhoto(f);else void setAudio(f,f.name)
 el.value=''
}
function drop(e:DragEvent,kind:'image'|'audio'){photoDrop.value=false;audioDrop.value=false
 const file=e.dataTransfer?.files?.[0];if(!file)return
 if(kind==='image')void setPhoto(file);else void setAudio(file,file.name)
}
function onParamInput(e:Event,layer:Layer,key:string,d:ParamDescriptor,preview:boolean){
 const input=e.target as HTMLInputElement
 const val=d.kind==='number'?Number(input.value):d.kind==='boolean'?input.checked:input.value
 if(preview)previewParam(layer.id,key,val)
 else commitParam(layer.id,key,val)
}
function currentParam(key:string,d:ParamDescriptor):ParamValue{return selectedLayer.value?valueAt({layerId:selectedLayer.value.id,area:'param',key})??d.default:d.default}
function paramText(k:string,d:ParamDescriptor){const v=currentParam(k,d);if(typeof v==='number'){return Number(v.toFixed(2)).toString()}return String(v)}
function clickNav(section:'home'|'gallery'|'guide',event?:MouseEvent){if(section==='home'){window.scrollTo({top:0,behavior:'auto'});homeHeading.value?.focus({preventScroll:true});return}if(section==='guide'){void homeGuideDialog.value?.open('workflow',event?.currentTarget instanceof HTMLElement?event.currentTarget:undefined);return}pageGallery.value?.scrollIntoView({behavior:'auto'})}
function imageUrl(id:string){return CONCEPT_THUMBNAILS[id as keyof typeof CONCEPT_THUMBNAILS]?.url??''}
function chooseAspect(e:Event){setAspect(Number((e.target as HTMLSelectElement).value))}
function updateQuality(e:Event){quality.value=(e.target as HTMLSelectElement).value as RenderQuality}
async function documentFocus(where:'stage'|'timeline'|'layers'|'inspector'){
  if(where==='layers'){leftCollapsed.value=false;mobilePane.value='tools'}
  else if(where==='inspector'){rightCollapsed.value=false;mobilePane.value='inspector'}
  await nextTick()
  const selector=where==='stage'?'.stage-overlay':where==='timeline'?'[data-testid="timeline-seek"]':where==='layers'?'#library-panel .panel-title h2':'#inspector-panel .panel-title h2'
  const el=document.querySelector<HTMLElement|SVGSVGElement>(selector)??(where==='stage'?document.querySelector<HTMLElement>('.stage-tools button'):null)
  el?.focus({preventScroll:true});if(el&&!el.closest('.stage-panel'))el.scrollIntoView({block:'nearest',behavior:'auto'})
}
function openEffects(){panel.value='effects';mobilePane.value='tools'}
function addEffectAndInspect(which:EffectId){addEffect(which);mobilePane.value='inspector'}
const leftCollapsed=ref(false),rightCollapsed=ref(false),leftSize=ref<number|null>(null),rightSize=ref<number|null>(null),timelineSize=ref<number|null>(null)
const artPreview=ref(false),safeArea=ref(false),fullscreenStage=ref<HTMLElement|null>(null),fullscreenButton=ref<HTMLButtonElement|null>(null),isFullscreen=ref(false)
let fullscreenPending=false
function fullscreenChanged(){const was=isFullscreen.value;isFullscreen.value=!!fullscreenStage.value&&document.fullscreenElement===fullscreenStage.value;if(was&&!isFullscreen.value&&fullscreenButton.value?.isConnected)fullscreenButton.value.focus({preventScroll:true})}
async function toggleFullscreen(){
 if(fullscreenPending)return
 const stage=fullscreenStage.value
 if(!stage)return
 try{
  fullscreenPending=true
  if(document.fullscreenElement===stage){await document.exitFullscreen();return}
  if(document.fullscreenElement||!document.fullscreenEnabled||typeof stage.requestFullscreen!=='function'){rootError.value='当前浏览器不支持进入全屏预览，请使用纯净画面预览。';return}
  cancelPreview();await stage.requestFullscreen()
 }catch{rootError.value='未能切换全屏预览；可使用纯净画面预览，或按 Esc 退出系统全屏。'}
 finally{fullscreenPending=false;fullscreenChanged()}
}
function fullscreenEscape(e:KeyboardEvent){if(e.key==='Escape'&&!e.isComposing&&fullscreenStage.value&&document.fullscreenElement===fullscreenStage.value){e.preventDefault();void toggleFullscreen()}}
onMounted(()=>{document.addEventListener('fullscreenchange',fullscreenChanged);document.addEventListener('keydown',fullscreenEscape)})
onBeforeUnmount(()=>{document.removeEventListener('fullscreenchange',fullscreenChanged);document.removeEventListener('keydown',fullscreenEscape);if(fullscreenStage.value&&document.fullscreenElement===fullscreenStage.value)void document.exitFullscreen().catch(()=>{})})

const viewport=ref({width:window.innerWidth,height:window.innerHeight,visibleHeight:window.visualViewport?.height??window.innerHeight}),resizePriority=ref<'left'|'right'|undefined>(undefined)
function viewportChanged(){viewport.value={width:window.innerWidth,height:window.innerHeight,visibleHeight:window.visualViewport?.height??window.innerHeight}}
onMounted(()=>{window.addEventListener('resize',viewportChanged);window.visualViewport?.addEventListener('resize',viewportChanged)})
onBeforeUnmount(()=>{window.removeEventListener('resize',viewportChanged);window.visualViewport?.removeEventListener('resize',viewportChanged)})
const workspaceLayout=computed(()=>resolveStudioLayout({width:viewport.value.width,height:Math.max(600,viewport.value.height),desiredLeft:leftSize.value,desiredRight:rightSize.value,desiredTimeline:timelineSize.value,leftCollapsed:leftCollapsed.value,rightCollapsed:rightCollapsed.value,resizing:resizePriority.value,topChrome:144}))
const workspaceStyle=computed(()=>workspaceLayout.value.mobile?{}:{'--mc-left-width':(workspaceLayout.value.left||leftSize.value||190)+'px','--mc-inspector-width':(workspaceLayout.value.right||rightSize.value||270)+'px','--mc-timeline-height':workspaceLayout.value.timeline+'px'})
const shortMobile=computed(()=>viewport.value.width<=760&&(viewport.value.visibleHeight<620||viewport.value.height-viewport.value.visibleHeight>160))
let splitDrag:{kind:'left'|'right'|'timeline';start:number;size:number;id:number;el:HTMLElement}|null=null
function splitValue(kind:'left'|'right'|'timeline',value:number){resizePriority.value=kind==='timeline'?undefined:kind;if(kind==='left')leftSize.value=Math.max(160,Math.min(310,value));else if(kind==='right')rightSize.value=Math.max(230,Math.min(385,value));else timelineSize.value=Math.max(156,Math.min(Math.min(340,window.innerHeight*.48),value))}
function splitCurrent(kind:'left'|'right'|'timeline'){const selector=kind==='left'?'.library-panel':kind==='right'?'.inspector-panel':'.timeline-panel',box=document.querySelector(selector)?.getBoundingClientRect();return kind==='timeline'?(box?.height??220):(box?.width??260)}
function splitStart(e:PointerEvent,kind:'left'|'right'|'timeline'){if(e.button!==0)return;const el=e.currentTarget as HTMLElement;el.setPointerCapture(e.pointerId);splitDrag={kind,start:kind==='timeline'?e.clientY:e.clientX,size:splitCurrent(kind),id:e.pointerId,el};e.preventDefault()}
function splitMove(e:PointerEvent){const g=splitDrag;if(!g||g.id!==e.pointerId)return;const d=(g.kind==='timeline'?e.clientY:e.clientX)-g.start;splitValue(g.kind,g.size+(g.kind==='left'?d:-d))}
function splitFinish(cancel=false){const g=splitDrag;if(!g)return;splitDrag=null;if(cancel)splitValue(g.kind,g.size);if(g.kind==='left'||g.kind==='right'){const sizes=workspaceLayout.value;if(!leftCollapsed.value)leftSize.value=sizes.left;if(!rightCollapsed.value)rightSize.value=sizes.right;}if(g.kind==='timeline')timelineSize.value=workspaceLayout.value.timeline;resizePriority.value=undefined;if(g.el.hasPointerCapture(g.id))g.el.releasePointerCapture(g.id)}
function splitKey(e:KeyboardEvent,kind:'left'|'right'|'timeline'){const d=(e.key==='ArrowLeft'||e.key==='ArrowUp')?-12:(e.key==='ArrowRight'||e.key==='ArrowDown')?12:0;if(d){e.preventDefault();splitValue(kind,splitCurrent(kind)+(kind==='left'?d:-d));if(kind==='left'||kind==='right'){const sizes=workspaceLayout.value;if(!leftCollapsed.value)leftSize.value=sizes.left;if(!rightCollapsed.value)rightSize.value=sizes.right;}else timelineSize.value=workspaceLayout.value.timeline;resizePriority.value=undefined}}
onBeforeUnmount(()=>splitFinish())
const stageMode=ref<'select'|'pan'>('select'),stageSnap=ref(true),stageZoom=ref(1),stagePan=ref<Point>({x:0,y:0})
const stageView=computed(()=>isFullscreen.value?{x:0,y:0,zoom:1}:{x:stagePan.value.x,y:stagePan.value.y,zoom:stageZoom.value})
const evaluatedFrame=computed(()=>projectVersion.value?evaluateProjectAt(projectVersion.value,uiTime.value,sampleAt(activeAnalysis.value,uiTime.value),PARAMETER_REGISTRY,motion.value):null)
const selectedTransform=computed(()=>projectVersion.value&&selectedLayer.value?authoredTransform(projectVersion.value,selectedLayer.value,uiTime.value,editorContext):null)
const canAlign=computed(()=>!!project.value?.layers.some(l=>selectedIds.value.includes(l.id)&&!l.locked&&l.visible&&uiTime.value>=l.range.start&&(uiTime.value<l.range.end||(uiTime.value===project.value?.duration&&l.range.end===project.value.duration))))
const imageInput=ref<HTMLInputElement|null>(null),dragLayer=ref(''),dropLayer=ref(''),stageFileDrop=ref(false)
function stageDragOver(e:DragEvent){
 e.preventDefault()
 const data=e.dataTransfer,files=!!data&&Array.from(data.types).includes('Files')
 if(data)data.dropEffect=files&&!addingImage.value&&!dragLayer.value?'copy':'none'
 stageFileDrop.value=files&&!addingImage.value&&!dragLayer.value
 // A browser can suppress drop entirely when the effect is none. Report
 // unsupported text/URI drags at hover so the user gets an explicit reason.
 if(!files&&!dragLayer.value&&data&&Array.from(data.types).some(t=>t==='text/uri-list'||t==='text/plain'))rootError.value='只能拖入本地 PNG、JPEG 或 WebP 图片；不会读取外部网址。'
}
function stageDragLeave(e:DragEvent){
 const related=e.relatedTarget,host=e.currentTarget
 if(!(host instanceof Element)||!(related instanceof Node)||!host.contains(related))stageFileDrop.value=false
}
function stageDrop(e:DragEvent){
 e.preventDefault();e.stopPropagation();stageFileDrop.value=false
 if(dragLayer.value)return
 const files=e.dataTransfer?.files
 if(!files?.length){rootError.value='只能拖入本地 PNG、JPEG 或 WebP 图片；不会读取外部网址。';return}
 if(files.length!==1){rootError.value='请一次拖入一张图片，避免误导入多个文件。';return}
 if(addingImage.value){rootError.value='上一张图片仍在解码，请稍候再拖入。';return}
 // Use the same bounded signature/header/decoder validation as file input.
 void addImage(files[0]!)
}
function setZoom(value:number){stageZoom.value=Math.max(.5,Math.min(3,value));if(stageZoom.value===1)stagePan.value={x:0,y:0}}
function resetView(){stageZoom.value=1;stagePan.value={x:0,y:0};stageMode.value='select';artPreview.value=false}
function panView(point:Point){stagePan.value={x:Math.max(-1200,Math.min(1200,point.x)),y:Math.max(-900,Math.min(900,point.y))}}
function openProjectFile(e:Event){const input=e.target as HTMLInputElement,f=input.files?.[0];if(f)void importPortable(f);input.value=''}
type EditorNotice={source:'save'|'edit'|'portable'|'open'|'recent'|'download';tone:'error'|'success';title:string;actions:NoticeAction[]}
const noticeItems=computed<EditorNotice[]>(()=>{
 const all:EditorNotice[]=[]
 if(saveError.value)all.push({source:'save',tone:'error',title:saveError.value,actions:storageConflict.value?[{id:'copy',label:'保存副本',primary:true,testId:'save-as-copy'}]:[{id:'save',label:'重试保存',disabled:storageState.value==='saving'}]})
 if(rootError.value)all.push({source:'edit',tone:'error',title:rootError.value,actions:[]})
 if(portableError.value)all.push({source:'portable',tone:'error',title:portableError.value,actions:[{id:'download',label:'重新下载',disabled:portableBusy.value}]})
 if(openError.value)all.push({source:'open',tone:'error',title:openError.value,actions:[]})
 if(recentError.value)all.push({source:'recent',tone:'error',title:recentError.value,actions:[{id:'recent',label:'刷新作品'}]})
 if(portableMessage.value)all.push({source:'download',tone:'success',title:portableMessage.value,actions:[]})
 return all
})
const primaryNotice=computed(()=>noticeItems.value[0])
const noticeDetail=computed(()=>noticeItems.value.map(n=>n.title).join('\n\n'))
function dismissNotice(){switch(primaryNotice.value?.source){case'save':saveError.value='';break;case'edit':rootError.value='';break;case'portable':portableError.value='';break;case'open':openError.value='';break;case'recent':recentError.value='';break;case'download':portableMessage.value='';break}}
async function saveFromToolbar(e:MouseEvent){
 const button=e.currentTarget instanceof HTMLButtonElement?e.currentTarget:null
 const restore=button!==null&&document.activeElement===button
 await saveCurrent('manual');await nextTick()
 // Disabling a focused button while the asynchronous save runs can move
 // Chromium focus to body. Restore only that lost focus, never steal another.
 if(restore&&button?.isConnected&&!button.disabled&&(document.activeElement===document.body||document.activeElement===null))button.focus({preventScroll:true})
}
function onNoticeAction(id:string){if(id==='copy')saveAsCopy();else if(id==='save')void saveCurrent('manual');else if(id==='download')void downloadProject();else if(id==='recent')void refreshRecent()}
const localSaveLabel=computed(()=>storageState.value==='saving'?'正在本地保存':storageState.value==='error'?'保存异常':dirty.value?'未保存修改':savedRevision.value!==null?'已保存 · r'+savedRevision.value:'本地工程')
function savedDate(ms:number){return new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(ms)}
function newImageFile(e:Event){const input=e.target as HTMLInputElement,f=input.files?.[0];if(f)void addImage(f);input.value=''}
function addTextAndInspect(){addText();mobilePane.value='inspector'}
function layerClick(l:Layer,e:MouseEvent){selectLayer(l.id,e.shiftKey||e.ctrlKey||e.metaKey)}
function startLayerDrag(l:Layer,e:DragEvent){if(l.kind==='scene'||l.locked){e.preventDefault();return}dragLayer.value=l.id;if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',l.id)}}
function endLayerDrag(){dragLayer.value='';dropLayer.value=''}
function onLayerDrop(l:Layer,e:DragEvent){e.preventDefault();const p=project.value,id=dragLayer.value;endLayerDrag();if(!p||!id||id===l.id)return;reorderLayer(id,p.layers.findIndex(a=>a.id===l.id))}
function layerDragOver(l:Layer,e:DragEvent){if(dragLayer.value&&dragLayer.value!==l.id){e.preventDefault();dropLayer.value=l.id;if(e.dataTransfer)e.dataTransfer.dropEffect='move'}}
watch(()=>project.value?.id,resetView)
function downloadFormatLabel(f:string){return f==='png'?'高清 PNG':f==='jpg'?'高清 JPG':f==='gif'?'动态 GIF':f==='webp'?'动态 WebP':'HTML 音乐卡片'}
watch(page,async value=>{
 await nextTick()
 if(value!=='editor')assistantOpen.value=false
 if(value!=='create')songVisualOpen.value=false
 if(value!=='editor')window.scrollTo({top:0,behavior:'auto'})
 if(value==='create')createHeading.value?.focus({preventScroll:true})
 if(value==='editor'){mobilePane.value='tools';if(editorMode.value==='lite')document.querySelector<HTMLElement>('[data-testid="lite-studio"]')?.focus({preventScroll:true});else editorHeading.value?.focus({preventScroll:true})}
 if(value==='home')homeHeading.value?.focus({preventScroll:true})
})
watch(exportOpen,async open=>{
 await nextTick();const d=exportDialog.value
 if(open&&!d?.open){d?.showModal();d?.querySelector<HTMLElement>('#export-title')?.focus({preventScroll:true})}
 else if(!open&&d?.open){d.close();const back=exportTrigger.value;if(back?.isConnected&&!back.disabled)back.focus({preventScroll:true});else if(editorMode.value==='lite')document.querySelector<HTMLElement>('[data-testid="lite-export"]')?.focus({preventScroll:true});else editorHeading.value?.focus({preventScroll:true})}
})
function ensureCancel(e:Event){e.preventDefault();closeExport()}
</script>
<template>
 <input ref="projectFileInput" type="file" accept=".muse,.musecanvas,application/octet-stream" class="hidden-file" tabindex="-1" data-testid="project-file-input" aria-label="导入本地工程" @change="openProjectFile"/>
 <div v-if="page==='home'" class="mc-home" data-testid="home">
  <header class="home-header">
   <a class="brand-link" href="#" @click.prevent="clickNav('home')" aria-label="MuseCanvas 首页"><Brand/></a>
   <nav class="home-nav" aria-label="首页导航"><button class="home-nav-active" @click="clickNav('home')">工作室</button><button @click="clickNav('gallery')">模板</button><button @click="clickNav('guide',$event)">创作指南</button></nav>
   <div class="home-top-right"><button class="mc-button" :disabled="storageBusy" @click="projectFileInput?.click()" data-testid="open-project-file"><Icon name="folder" size="16"/> 打开工程</button><span class="home-local-pill"><Icon name="lock" size="13"/> 本地创作</span><button class="mc-button mc-button--primary" @click="startCreate(false)" :disabled="storageBusy" data-testid="new-project"><Icon name="plus"/> 新建作品</button></div>
  </header>
  <main>
   <section class="home-hero">
    <div class="hero-visual">
     <LiveCanvas :project="homeProject" :asset-resolver="assetResolver" :analysis="null" :clock="homeClock" :motion="motion" :quality="quality" label="夜海生灵实时动态场景" ambient @ready="homeReady=$event;if($event)homeError=''" @error="homeError=$event"/>
    </div>
    <div class="hero-copy">
     <p class="hero-kicker"><i/> A NEW MEDIUM FOR SOUND</p>
     <h1 class="mc-display" ref="homeHeading" tabindex="-1">让声音，<br/>有自己的形状。</h1>
     <p class="hero-text">让图像与旋律共同流动。<br/>给一首歌，做一件属于自己的动态视觉作品。</p>
     <div class="hero-actions"><button class="mc-button mc-button--primary" @click="startCreate(false)" :disabled="storageBusy" data-testid="start-creation"><Icon name="plus" size="20"/> 开始创作</button><button class="mc-button" @click="startCreate(true)" :disabled="storageBusy" data-testid="start-example"><Icon name="play" size="17"/> 体验示例</button><StudioGuide ref="homeGuideDialog" compact/></div>
     <div class="creation-mode-choice" role="group" aria-label="创作模式"><button type="button" data-testid="mode-lite" :aria-pressed="editorMode==='lite'" @click="selectEditorMode('lite')"><strong>轻量创作</strong><small>选歌 · 动效 · 一键导出</small></button><button type="button" data-testid="mode-pro" :aria-pressed="editorMode==='pro'" @click="selectEditorMode('pro')"><strong>专业编辑</strong><small>图层 · 关键帧 · 全部参数</small></button></div>
     <div class="hero-note"><Icon name="lock" size="14"/> 默认本地创作，可选 AI 服务需确认</div>
    </div>
    <div class="featured-credit">
     <span class="mc-overline">01 / FEATURED ARTWORK</span><h2>夜海生灵</h2><p class="mc-mono">Luminous Reef</p>
     <div class="live-tag"><i :class="{live:homeReady}"/>{{homeReady?(motion==='reduced'?'实时渲染 · 减少动态':'实时渲染 · 原创动态场景'):homeError?'图形预览暂不可用':'实时图形准备中'}}</div>
     <button type="button" class="hero-motion" :aria-pressed="motion==='reduced'" @click="setMotionMode(motion==='reduced'?'normal':'reduced')">{{motion==='reduced'?'恢复环境动画':'减少动态'}}</button>
    </div>
   </section>
   <section ref="pageGallery" class="home-gallery">
    <div class="home-section-heading"><div><h2>挑一束光，开始作曲</h2><p class="mc-soft">/ 视觉方向 · 从真实可运行场景开始</p></div><span class="mc-overline">ARTWORK / GALLERY</span></div>
    <div class="concept-grid">
     <article v-for="(item,i) in CONCEPT_THUMBNAIL_LIST" :key="item.id" class="concept-item">
      <div class="concept-image"><img :src="item.url" :alt="item.alt"/><span class="concept-nr">{{String(i+1).padStart(2,'0')}}</span><span class="concept-badge">{{availableTemplates.includes(item.id)?'实时可创作':'静态概念 · 开发中'}}</span></div>
      <div class="concept-meta"><div><h3>{{item.title}}</h3><p>{{item.subtitle}}</p></div><button v-if="availableTemplates.includes(item.id)" class="mc-button mc-button--quiet mc-button--icon" :aria-label="'体验 '+item.title+' 动态场景'" :data-testid="'template-'+item.id" @click="startCreate(true,item.id)"><Icon name="arrow"/></button></div>
     </article>
    </div>
   </section>
   <div class="home-gallery legacy-preview-link"><button class="mc-button mc-button--quiet" @click="startCreate(true,'deep-sea')" data-testid="start-legacy-example">打开早期巨鲸技术预览（兼容旧工程）</button></div>
   <section class="recent-works home-gallery" data-testid="recent-projects">
    <div class="home-section-heading"><div><h2>最近作品</h2><p class="mc-soft">/ 仅保存在当前浏览器 · 不上传服务器</p></div><button class="mc-button mc-button--quiet" :disabled="storageBusy" @click="refreshRecent"><Icon name="refresh" size="15"/> 刷新</button></div>
    <div v-if="storageBusy" class="local-load-status" role="status" data-testid="open-progress"><span>{{storageProgress||'读取工程'}}</span><button class="mc-button" @click="cancelOpen">取消</button></div>
    <p v-if="rootError" class="mc-error-text" role="alert">{{rootError}}</p><p v-if="saveError" class="mc-error-text" role="alert">{{saveError}}</p><p v-if="openError" class="mc-error-text" role="alert">{{openError}}</p><p v-if="recentError" class="mc-error-text" role="alert">{{recentError}}</p><p v-if="portableError" class="mc-error-text" role="alert">{{portableError}}</p>
    <label v-if="dirty&&saveError" class="unsaved-check"><input type="checkbox" v-model="allowUnsavedReplace"/> 放弃当前未保存修改并打开其他作品（建议先导出工程）</label>
    <div v-if="recentProjects.length" class="recent-grid">
     <article v-for="r in recentProjects" :key="r.id" class="recent-card" :data-testid="'recent-'+r.id">
      <div class="recent-symbol"><Icon name="file" size="23"/></div><div class="recent-meta"><h3>{{r.title}}</h3><p>{{r.width}}×{{r.height}} · {{formatTime(r.duration)}} · r{{r.revision}}</p><small>{{savedDate(r.savedAt)}} · {{r.assetCount}} 个素材</small></div><div class="recent-actions"><button class="mc-button mc-button--primary mc-button--compact" :disabled="storageBusy" @click="openStored(r.id)" :data-testid="'open-'+r.id">打开</button><button v-if="r.previousRevision!==null" class="mc-button mc-button--quiet mc-button--compact" :disabled="storageBusy" @click="openStored(r.id,true)" :data-testid="'recover-'+r.id">恢复副本</button></div>
     </article>
    </div>
    <div v-else class="recent-empty"><Icon name="folder" size="22"/><span>完成第一次本地保存后，作品将显示在这里。也可从工程文件恢复。</span></div>
   </section>
   <section ref="homeGuide" class="home-guide">
    <div v-if="project" class="continue-draft"><Icon name="clock"/><span>当前会话：<strong>{{project.title}}</strong></span><button class="mc-button mc-button--quiet" @click="resumeEditor">继续编辑 <Icon name="arrow"/></button></div><span v-else class="continue-draft"><Icon name="lock"/> 免登录 · 无须云端渲染</span>
    <div class="home-steps"><span>01 导入音乐与图像</span><i>/</i><span>02 让音乐驱动画面</span><i>/</i><span>03 编辑并导出</span></div>
   </section>
  </main>
 </div>
 <div v-else-if="page==='create'" class="mc-create" :class="{'lite-creation':editorMode==='lite'}" :data-creation-mode="editorMode" data-testid="creation">
  <header class="home-header"><button class="brand-link plain-button" @click="goHome" aria-label="返回首页"><Brand/></button><div class="create-header-label mc-overline">01 / NEW ARTWORK</div><button class="mc-button mc-button--quiet" @click="project?resumeEditor():goHome"><Icon name="left"/> {{project?'返回当前作品':'返回首页'}}</button></header>
  <main class="create-main">
   <div class="create-intro"><p class="mc-overline">LOCAL CREATION / 01</p><div class="create-intro-title"><h1 ref="createHeading" tabindex="-1">从一首歌开始。</h1><StudioGuide compact/></div><p>让照片、音乐或原创动态场景成为画面的第一层。素材默认无需联网，音乐分析完全在本地进行。</p></div>
   <form class="create-grid" @submit.prevent="enterEditor">
    <section class="create-materials">
     <div class="section-line"><h2>选择你的素材</h2><span class="mc-overline">MATERIALS</span></div>
     <div class="upload-area">
      <label class="material-drop" :class="{hover:photoDrop,filled:!!photo}" @dragover.prevent="photoDrop=true" @dragleave="photoDrop=false" @drop.prevent="drop($event,'image')">
       <input class="mc-sr-only" type="file" id="image-file" data-testid="image-upload" accept="image/png,image/jpeg,image/webp" @change="filePick($event,'image')"/>
       <img v-if="photo" :src="photo.url" :alt="photo.asset.name" class="material-photo"/>
       <Icon v-else name="image" size="29"/><strong>{{photo?'更换图片':'导入本地图片'}}</strong><small>{{photo?photo.asset.name:'拖入或选择 PNG / JPEG / WebP'}}</small><small>{{photoBusy?'正在解码图片…':photo?photo.asset.width+' × '+photo.asset.height:'可选 · 不上传时使用 '+CONCEPT_THUMBNAILS[draftTemplate].title}}</small>
      </label>
      <label class="material-drop" :class="{hover:audioDrop,filled:!!draftAudio}" @dragover.prevent="audioDrop=true" @dragleave="audioDrop=false" @drop.prevent="drop($event,'audio')">
       <input class="mc-sr-only" type="file" id="audio-file" data-testid="audio-upload" accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac,.aac,.webm" @change="filePick($event,'audio')"/>
       <Icon name="music" size="29"/><strong>{{draftAudio?'更换音乐':'导入本地音乐'}}</strong><small>{{draftAudio?draftAudio.asset.name:'拖入或选择 WAV / MP3 等'}}</small><small>{{draftAudio?formatTime(draftAudio.decoded.duration)+' · '+Math.round(draftAudio.decoded.sampleRate/1000)+' kHz':'可选 · 无音乐也能创作'}}</small>
      </label>
     </div>
     <div class="upload-actions"><button v-if="photo" class="mc-button mc-button--quiet" type="button" @click="removePhoto"><Icon name="close" size="14"/> 移除图片</button><button v-if="draftAudio||phase==='decode'||phase==='error'" class="mc-button mc-button--quiet" type="button" @click="clearAudio">移除音乐</button><button class="mc-button" type="button" :disabled="phase==='decode'||phase==='analyze'" @click="demoAudio(false)" data-testid="demo-audio"><Icon name="music" size="15"/> 使用原创示例《潮汐之间》</button></div>
     <p v-if="photoError" class="mc-error-text" role="alert">{{photoError}}</p>
     <p v-if="audioError" class="mc-error-text" role="alert">{{audioError}}</p>
     <div v-if="phase==='decode'||phase==='analyze'" class="analysis-progress" aria-live="polite" data-testid="analysis-progress">
      <div class="section-line"><strong>{{phaseLabel}}</strong><span class="mc-mono">{{phase==='decode'?'解码中':Math.round(progress*100)+'%'}}</span></div><progress v-if="phase==='analyze'" max="1" :value="progress"/><progress v-else/>
      <p class="mc-muted">{{phase==='decode'?'正在读取本地音频；不会上传。':'从真实 PCM 提取频谱、节拍和能量特征。'}}</p>
      <button class="mc-button" type="button" v-if="phase==='analyze'&&draftAudio" data-testid="skip-analysis" @click="skipAnalysis">跳过分析，保留音乐</button>
     </div>
     <div v-if="draftAudio&&phase!=='decode'&&phase!=='analyze'" class="analysis-result" data-testid="analysis-result">
      <div class="section-line"><h3>音乐分析</h3><span class="mc-overline">{{draftAudio.analysis?'LOCAL DSP / 已完成':phase==='skipped'?'已跳过':'未完成'}}</span></div>
      <template v-if="draftAudio.analysis">
       <AudioWave v-if="editorMode==='pro'" :analysis="draftAudio.analysis" :duration="draftAudio.decoded.duration"/>
       <div v-if="editorMode==='pro'" class="analysis-stats"><div><small>节拍估计</small><strong>{{draftAudio.analysis.bpm===null?'不确定':Math.round(draftAudio.analysis.bpm)+' BPM'}}</strong><span>可信度 {{Math.round(draftAudio.analysis.bpmConfidence*100)}}%</span></div><div><small>低频 / 中频 / 高频</small><strong>{{Math.round(draftAudio.analysis.bandBalance.low*100)}} / {{Math.round(draftAudio.analysis.bandBalance.mid*100)}} / {{Math.round(draftAudio.analysis.bandBalance.high*100)}}%</strong><span>相对频段功率</span></div><div><small>高能片段</small><strong>{{draftAudio.analysis.highEnergySegments.length}}</strong><span>候选片段（非副歌识别）</span></div></div>
       <AudioStory v-if="editorMode==='pro'" :analysis="draftAudio.analysis" :recommendations="analysisRecommendations" :available-templates="availableTemplates"/>
      </template>
      <template v-else><p class="mc-muted">音乐可正常播放，但不会伪造音乐特征。此时图像使用自然的环境动画。</p><button class="mc-button" type="button" @click="retryAnalysis">重新分析</button></template>
     </div>
     <section class="song-visual-entry" aria-label="歌曲专属画面"><span class="mc-overline">CREATE FROM YOUR SONG / 02</span><h3>让这首歌拥有自己的画面</h3><p>基于真实本地音乐特征，生成视觉方案；可选择自己的图片或配置 AI 生图服务。生成后图层与动效仍可编辑。</p>
      <button class="mc-button mc-button--primary" type="button" ref="songVisualTrigger" data-testid="song-visual-open" :disabled="!draftAudio?.analysis||phase!=='complete'||draftBusy||storageBusy" @click="showSongVisual"><Icon name="spark" size="18"/> 歌曲专属 AI 创作</button>
      <small v-if="!draftAudio?.analysis">先选择音乐并完成本地分析。无需使用 AI，也可以直接从六套默认模板创作。</small>
     </section>
    </section>
    <aside class="creation-summary">
     <div class="section-line"><h2>创作设置</h2><button type="button" class="mc-button mc-button--quiet mc-button--compact" data-testid="create-switch-mode" @click="selectEditorMode(editorMode==='pro'?'lite':'pro')">{{editorMode==='pro'?'切换轻量版':'切换专业版'}}</button></div>
     <div class="summary-art"><img :src="photo?.url??CONCEPT_THUMBNAILS[draftTemplate].url" :alt="photo?'本地原图预览':CONCEPT_THUMBNAILS[draftTemplate].alt"/><span>{{photo?'本地原图':'静态概念参考'}}</span></div><label v-if="!photo" class="form-field">动态场景<select class="mc-select" v-model="draftTemplate" data-testid="draft-template"><option v-for="option in templateOptions" :key="option.id" :value="option.id">{{option.title}}</option></select></label>
     <div class="summary-title"><h3>{{photo?'从我的图片创作':CONCEPT_THUMBNAILS[draftTemplate].title}}</h3><p>{{photo?'保留图片，独立叠加动态特效。':draftTemplate==='deep-sea'?'历史场景技术预览，兼容早期工程。':'实时渲染动态场景；缩略图为静态艺术参考。'}}</p></div>
     <label class="form-field">作品名称<input v-model="draftTitle" class="mc-input" maxlength="160" data-testid="project-title" required/></label>
     <label class="form-field">画布比例<select v-model="initAspect" class="mc-select" data-testid="create-aspect"><option v-for="item in ASPECTS" :key="item.label" :value="item">{{item.label}} · {{item.width}}×{{item.height}}</option></select></label>
     <div class="summary-note"><Icon name="lock"/><span>作品与素材仅保存在当前浏览器。自动保存不能替代工程备份，清理浏览器数据会移除本地作品。</span></div>
     <p v-if="rootError" class="mc-error-text" role="alert">{{rootError}}</p><p v-if="saveError" class="mc-error-text" role="alert">{{saveError}}</p><p v-if="openError" class="mc-error-text" role="alert">{{openError}}</p>
     <label v-if="dirty&&saveError" class="unsaved-check"><input type="checkbox" v-model="allowUnsavedReplace"/> 放弃当前未保存修改（建议返回导出工程）</label>
     <button class="mc-button mc-button--primary enter-editor" type="submit" :disabled="draftBusy||storageBusy" data-testid="enter-editor">{{storageBusy?storageProgress:draftBusy?'等待素材处理':'进入编辑器'}} <Icon name="arrow"/></button>
    </aside>
   </form>
  </main>
 </div>
 <LiteStudio v-else-if="page==='editor'&&project&&projectVersion&&editorMode==='lite'"
  :project="project" :project-version="projectVersion" :asset-resolver="assetResolver" :analysis="activeAnalysis" :clock="studioClock" :motion="motion" :quality="quality"
  :playing="playing" :time="uiTime" :muted="muted" :preview-ready="previewReady" :storage-state="storageState" :storage-busy="storageBusy" :portable-busy="portableBusy" :dirty="dirty" :root-error="rootError" :storage-error="storageError" :stage-error="stageError" :storage-conflict="storageConflict" :has-undo="hasUndo" :has-redo="hasRedo" :export-busy="exportBusy" :audio-name="trackName" :export-formats="['webp','png','gif','html']"
  @ready="reportPreviewReady" @error="reportPreviewError" @home="goHome" @pro="selectEditorMode('pro')" @play="togglePlay" @seek="seek" @begin-seek="beginSeek" @finish-seek="finishSeek" @mute="toggleMuted" @motion="setMotionMode" @undo="undo" @redo="redo" @save="saveFromToolbar" @download="downloadProject" @retry-save="saveCurrent('manual')" @save-copy="saveAsCopy" @dismiss-stage-error="dismissStageError" @title="setTitle" @aspect="setAspect" @scene="changeScene" @add-effect="addEffect" @edit="setProperty" @cancel-preview="cancelPreview" @export="openLiteExport"/>
 <div v-else-if="page==='editor'&&project&&projectVersion" class="mc-studio" :class="{'collapse-left':leftCollapsed,'collapse-right':rightCollapsed,'short-mobile':shortMobile}" :style="workspaceStyle" :data-mobile-pane="mobilePane" data-testid="editor">
  <header class="studio-topbar">
   <h1 ref="editorHeading" tabindex="-1" class="mc-sr-only">MuseCanvas 创作编辑器：{{project.title}}</h1>
   <div class="studio-title"><button class="plain-button brand-link" @click="goHome" aria-label="返回首页"><Brand compact/></button><i class="divider"/><input ref="titleInput" v-model="editorTitleDraft" aria-label="作品名称" class="project-title-input" @change="commitEditorTitle" @keydown="editorTitleKey" maxlength="160"/><span class="session-label local-save-label" :class="{saving:storageState==='saving',bad:storageState==='error'}" data-testid="save-status"><Icon :name="storageState==='saved'&&!dirty?'check':storageState==='error'?'alert':'lock'" size="13"/> <span class="save-label-text">{{localSaveLabel}}</span></span><StudioGuide compact :disabled="storageBusy||exportBusy" @opened="pause();cancelPreview()"/></div>
   <div class="studio-top-actions">
    <div class="toolbar-group local-project-tools"><button class="mc-button mc-button--quiet mc-button--icon" :disabled="storageState==='saving'||storageBusy" @click="saveFromToolbar" aria-label="保存工程" aria-keyshortcuts="Control+S Meta+S" title="保存到本地浏览器（Ctrl/⌘+S）" data-testid="save-project"><Icon name="file" size="17"/></button><button class="mc-button mc-button--quiet mc-button--icon" :disabled="portableBusy||storageBusy" @click="downloadProject" aria-label="下载工程文件" title="下载可再次编辑的工程文件" data-testid="download-project"><Icon :name="portableBusy?'clock':'download'" size="17"/></button></div>
    <div class="toolbar-group"><button class="mc-button mc-button--quiet mc-button--icon" :disabled="!hasUndo" @click="undo" aria-label="撤销" aria-keyshortcuts="Control+Z Meta+Z" title="撤销 Ctrl+Z" data-testid="undo"><Icon name="undo"/></button><button class="mc-button mc-button--quiet mc-button--icon" :disabled="!hasRedo" @click="redo" aria-label="重做" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" title="重做 Ctrl+Shift+Z" data-testid="redo"><Icon name="redo"/></button></div>
    <select :value="aspectIndex" aria-label="画布比例" class="mc-select ratio-select" @change="chooseAspect" data-testid="canvas-ratio"><option v-for="(a,i) in ASPECTS" :value="i" :key="a.label">{{a.label}}</option></select>
    <span class="toolbar-dim mc-mono">{{project.canvas.width}} × {{project.canvas.height}}</span>
    <button type="button" class="mc-button mc-button--quiet mc-button--compact" data-testid="pro-switch-lite" :disabled="storageBusy||exportBusy" @click="selectEditorMode('lite')">轻量版</button><button class="mc-button assistant-trigger" ref="assistantTrigger" :disabled="!previewReady||storageBusy||exportBusy" @click="showAssistant" title="AI 创作助手" aria-label="AI 创作助手" data-testid="assistant-open"><Icon name="spark" size="17"/><span>创作助手</span></button>
    <button class="mc-button mc-button--primary" ref="exportTrigger" :disabled="!previewReady" @click="openExport" data-testid="export-open"><Icon name="export" size="17"/> 导出</button>
   </div>
  </header>
  <div class="studio-modebar"><div class="modebar-left"><span class="mc-overline">PRO STUDIO / 01</span><button class="plain-icon" :aria-pressed="!leftCollapsed" aria-label="切换图层面板" title="折叠或显示图层面板" @click="leftCollapsed=!leftCollapsed" data-testid="toggle-library"><Icon name="layers" size="17"/></button><button class="plain-icon" :aria-pressed="!rightCollapsed" aria-label="切换属性面板" title="折叠或显示属性面板" @click="rightCollapsed=!rightCollapsed" data-testid="toggle-inspector"><Icon name="sliders" size="17"/></button></div><span class="studio-current-mode"><Icon name="layout" size="16"/> 专业编辑</span><span class="studio-meta"><span class="local-project-note">{{portableBusy?'正在打包工程…':dirty?'自动保存待完成':lastSavedAt?'保存于 '+savedDate(lastSavedAt):'浏览器本地存储'}}</span><i/> {{sourceName}} <b>/</b> {{currentScene?currentCredit:'实时图形工作室'}}</span></div>
  <main class="studio-workspace">
   <nav class="studio-skip-links" aria-label="跳转到编辑区域"><button type="button" @click="documentFocus('stage')">跳到画布</button><button type="button" @click="documentFocus('timeline')">跳到时间轴</button><button type="button" @click="documentFocus('layers')">跳到图层</button><button type="button" @click="documentFocus('inspector')">跳到属性</button></nav>
   <nav class="mobile-editor-tabs" aria-label="移动编辑面板"><button :aria-pressed="mobilePane==='tools'" @click="mobilePane='tools'"><Icon name="layers" size="17"/> 图层与特效</button><button :aria-pressed="mobilePane==='inspector'" @click="mobilePane='inspector'"><Icon name="sliders" size="17"/> 参数调整</button></nav>
   <aside class="library-panel" id="library-panel">
    <div class="panel-title"><h2 tabindex="-1">画廊</h2><span class="mc-overline">LIBRARY</span></div>
    <div class="pane-tabs" role="group" aria-label="素材面板选择"><button :class="{active:panel==='layers'}" :aria-pressed="panel==='layers'" @click="panel='layers'"><Icon name="layers" size="15"/> 图层</button><button :class="{active:panel==='effects'}" :aria-pressed="panel==='effects'" @click="panel='effects'"><Icon name="spark" size="15"/> 特效</button><button :class="{active:panel==='assets'}" :aria-pressed="panel==='assets'" @click="panel='assets'"><Icon name="folder" size="15"/> 素材</button></div>
    <input ref="imageInput" type="file" accept="image/png,image/jpeg,image/webp" class="hidden-file" tabindex="-1" aria-label="添加本地图片" data-testid="add-image-file" @change="newImageFile"/>
    <div class="library-scroll mc-scroll">
     <template v-if="panel==='layers'">
      <div v-if="currentConcept" class="scene-tile pro-scene-tile"><img :src="currentConcept.url" :alt="currentConcept.alt"/><span>静态概念参考</span></div>
      <label class="lib-caption">动态场景<select class="mc-select" :disabled="currentScene?.locked" :value="currentScene?.kind==='scene'?currentScene.templateId:''" aria-label="切换动态场景" data-testid="switch-scene" @change="updateScene"><option v-if="!currentScene" value="" disabled>添加场景（可选）</option><option v-for="option in templateOptions" :key="option.id" :value="option.id">{{option.title}}</option></select></label>
      <p class="lib-caption">已添加 {{project.layers.length}} 层 · 上方优先显示</p>
      <div class="studio-layer-row" v-for="layer in [...project.layers].reverse()" :key="layer.id" :class="{selected:selectedIds.includes(layer.id),hiddenLayer:!layer.visible,dropTarget:dropLayer===layer.id}" :draggable="layer.kind!=='scene'&&!layer.locked" @dragstart="startLayerDrag(layer,$event)" @dragend="endLayerDrag" @dragover="layerDragOver(layer,$event)" @drop="onLayerDrop(layer,$event)" :data-layer-id="layer.id">
       <button class="layer-select" :aria-pressed="selectedIds.includes(layer.id)" :aria-label="'选择图层 '+layer.name" @click="layerClick(layer,$event)" :data-testid="'layer-'+layer.id"><Icon :name="kindIcon(layer)" size="17"/><span>{{layer.name}}</span></button>
       <button class="plain-icon" :aria-label="(layer.visible?'隐藏 ':'显示 ')+layer.name" :title="layer.visible?'隐藏':'显示'" @click="setVisible(layer)" :data-testid="'visibility-'+layer.id"><Icon :name="layer.visible?'eye':'eyeoff'" size="15"/></button>
       <button class="plain-icon" :aria-label="(layer.locked?'解锁 ':'锁定 ')+layer.name" :title="layer.locked?'解锁':'锁定'" @click="toggleLock(layer)" :data-testid="'lock-'+layer.id"><Icon :name="layer.locked?'lock':'unlock'" size="14"/></button>
      </div>
      <div v-if="selectedLayer" class="layer-actions" aria-label="图层操作"><button class="mc-button mc-button--compact" title="上移一层" aria-label="上移一层" :disabled="selectedLayer.kind==='scene'||selectedLayer.locked||project.layers.at(-1)?.id===selectedId" @click="reorderBy(selectedLayer,1)" data-testid="layer-up">↑</button><button class="mc-button mc-button--compact" title="下移一层" aria-label="下移一层" :disabled="selectedLayer.kind==='scene'||selectedLayer.locked||project.layers.findIndex(l=>l.id===selectedId)<=(project.layers[0]?.kind==='scene'?1:0)" @click="reorderBy(selectedLayer,-1)" data-testid="layer-down">↓</button><button class="mc-button mc-button--compact" :disabled="selectedLayer.kind==='scene'||selectedLayer.locked" @click="duplicateLayer(selectedLayer)" data-testid="duplicate-layer">复制</button><button class="mc-button mc-button--compact" :disabled="!project.layers.some(l=>selectedIds.includes(l.id)&&l.kind!=='scene'&&!l.locked)" @click="removeSelected" data-testid="delete-selection">删除</button></div>
      <div class="layer-add-row"><button class="mc-button" data-testid="add-image" :disabled="addingImage" @click="imageInput?.click()"><Icon name="image" size="15"/> {{addingImage?'导入中':'图片'}}</button><button class="mc-button" data-testid="add-text" @click="addTextAndInspect"><Icon name="type" size="16"/> 文字</button></div>
      <p class="lib-caption">{{selectedIds.length>1?'已选 '+selectedIds.length+' 层':'Shift 多选 · 拖动调整顺序'}}</p>
      <button class="mc-button add-effects-link" @click="openEffects" data-testid="effects-tab"><Icon name="plus"/> 添加特效</button>
     </template>
     <template v-else-if="panel==='effects'">
      <p class="lib-caption">动态效果可叠加，参数随画面实时变化。</p>
      <button class="effect-card" v-for="e in availableEffects" :key="e" :data-testid="'add-'+e" :aria-label="'添加'+effectInfo[e]!.title" @click="addEffectAndInspect(e)"><span class="effect-symbol"><Icon :name="effectInfo[e]!.symbol" size="21"/></span><span><strong>{{effectInfo[e]!.title}}</strong><small>{{effectInfo[e]!.desc}}</small></span><Icon name="plus" size="16"/></button>
     </template>
     <template v-else>
      <div class="asset-row" v-for="a in project.assets" :key="a.id"><Icon :name="a.kind==='audio'?'music':'image'" size="16"/><span><strong>{{a.name}}</strong><small>{{a.source==='builtin'?'原创示例':'本地素材'}} · {{Math.max(.01,a.byteLength/(1024*1024)).toFixed(2)}} MB</small></span><button v-if="a.kind==='image'" class="plain-icon" :aria-label="'添加素材 '+a.name" @click="addAssetLayer(a)"><Icon name="plus" size="15"/></button></div>
      <p v-if="!project.assets.length" class="lib-caption">没有导入素材。画面依赖程序化场景与特效。</p>
      <button class="mc-button add-effects-link" @click="imageInput?.click()" :disabled="addingImage"><Icon name="plus"/> 导入图片素材</button>
     </template>
    </div>
    <div class="library-footer"><span class="mc-overline">LOCAL PROJECT</span><button class="mc-button mc-button--quiet" @click="goHome"><Icon name="home" size="15"/> 首页画廊</button></div>
   </aside>
   <section ref="fullscreenStage" class="stage-panel" :class="{portrait:project.canvas.height>project.canvas.width,'fullscreen-view':isFullscreen}" aria-label="编辑器实时画布">
    <div class="stage-tools"><div class="stage-status"><Icon name="image" size="16"/><span :class="{ready:previewReady}"><i/> {{previewReady?(currentScene?currentCredit:'实时画面'):'准备图形'}}</span></div><div class="stage-edit-tools" role="group" aria-label="画布工具"><button class="plain-icon" :aria-pressed="stageMode==='select'" title="选择和变换" aria-label="选择和变换" @click="stageMode='select'" data-testid="tool-select"><Icon name="move" size="17"/></button><button class="plain-icon" :aria-pressed="stageMode==='pan'" title="平移画布" aria-label="平移画布" @click="stageMode='pan'" data-testid="tool-pan"><Icon name="hand" size="17"/></button><button class="plain-icon" :aria-pressed="stageSnap" title="吸附对齐" aria-label="吸附对齐" @click="stageSnap=!stageSnap" data-testid="snap-toggle"><Icon name="target" size="17"/></button><button class="plain-icon" :aria-pressed="artPreview" title="纯净预览（隐藏画布编辑框）" aria-label="纯净画面预览" @click="artPreview=!artPreview" data-testid="art-preview"><Icon name="eye" size="16"/></button></div><div class="stage-tools-right"><label class="quality-label">画质 <select :value="quality" aria-label="预览画质" class="mc-select tiny-select" @change="updateQuality"><option value="low">节能</option><option value="balanced">均衡</option><option value="high">高清</option></select></label><label class="motion-control"><input type="checkbox" :checked="motion==='reduced'" @change="setMotionMode(($event.target as HTMLInputElement).checked?'reduced':'normal')" data-testid="reduce-motion"/> 减少动态</label></div></div>
    <div class="stage-preview-wrapper" :class="{'file-drop-active':stageFileDrop}" @dragover="stageDragOver" @dragleave="stageDragLeave" @drop="stageDrop" data-testid="stage-drop-surface">
      <LiveCanvas :project="projectVersion" :view-transform="stageView" :asset-resolver="assetResolver" :analysis="activeAnalysis" :clock="studioClock" :quality="quality" :motion="motion" label="作品实时画布" @ready="reportPreviewReady" @error="reportPreviewError">
       <svg v-if="safeArea&&!artPreview&&!isFullscreen" class="stage-safe-area" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-testid="safe-area-overlay"><rect x="5" y="5" width="90" height="90" vector-effect="non-scaling-stroke" class="safe-area-shadow"/><rect x="5" y="5" width="90" height="90" vector-effect="non-scaling-stroke" class="safe-area-line"/></svg>
       <StageOverlay v-if="evaluatedFrame&&!isFullscreen&&(!artPreview||stageMode==='pan')" :project="projectVersion" :committed-revision="project.revision" :frame="evaluatedFrame" :selected-ids="selectedIds" :mode="stageMode" :snap="stageSnap" :playing="playing" :ready="previewReady" :pan="stagePan" :zoom="stageZoom" @select="selectLayer" @pause="pause" @transform="setTransforms" @cancel="cancelPreview" @pan="panView" @nudge="nudgeSelected"/>
      </LiveCanvas>
      <div v-if="stageFileDrop" class="stage-drop-hint" aria-hidden="true"><Icon name="image" size="24"/> 放入本地图片 · 新建图层</div>
    </div>
    <div class="stage-caption"><span class="stage-dimensions"><Icon name="grid" size="14"/> {{project.canvas.width}} × {{project.canvas.height}}</span><div class="stage-zoom-controls"><button class="plain-icon" aria-label="缩小画布" :disabled="stageZoom<=.5" @click="setZoom(stageZoom-.25)" data-testid="zoom-out"><Icon name="minus" size="14"/></button><button class="view-percent" @click="resetView" title="适配窗口并重置平移" aria-label="重置画布视图" data-testid="zoom-reset">{{Math.round(stageZoom*100)}}%</button><button class="plain-icon" aria-label="放大画布" :disabled="stageZoom>=3" @click="setZoom(stageZoom+.25)" data-testid="zoom-in"><Icon name="plus" size="14"/></button></div><div class="stage-view-controls"><button type="button" class="plain-icon" :aria-pressed="safeArea" :title="artPreview||isFullscreen?'退出纯净或全屏预览后显示安全区':'5% 安全区参考线，不进入导出'" :disabled="artPreview||isFullscreen" aria-label="安全区参考线" data-testid="safe-area-toggle" @click="safeArea=!safeArea"><Icon name="grid" size="16"/></button><button ref="fullscreenButton" type="button" class="plain-icon" :aria-pressed="isFullscreen" :title="isFullscreen?'退出全屏预览':'全屏预览'" :aria-label="isFullscreen?'退出全屏预览':'全屏预览'" data-testid="fullscreen-toggle" @click="toggleFullscreen"><Icon :name="isFullscreen?'close':'expand'" size="17"/></button></div><span class="stage-analysis-label">{{activeAnalysis?'音乐响应已启用':activeAudio?'未分析 · 环境动画':'环境动画'}}</span></div>
    <div class="transport">
      <button class="mc-button mc-button--quiet mc-button--icon" aria-label="返回起点" @click="seek(0)" title="返回起点"><Icon name="skip" class="reverse-icon" size="18"/></button>
      <button class="transport-play" :aria-label="playing?'暂停':'播放'" @click="togglePlay" data-testid="play-pause"><Icon :name="playing?'pause':'play'" size="20"/></button>
      <button class="mc-button mc-button--quiet mc-button--icon" :class="{looping:project.timeline.loop.enabled}" :aria-pressed="project.timeline.loop.enabled" aria-label="循环播放" title="启用或关闭当前循环区间" @click="toggleLoop" data-testid="loop"><Icon name="loop" size="19"/></button>
      <LoopRangeDialog :loop="project.timeline.loop" :duration="project.duration" :has-audio="!!activeAudio" :apply="setLoopRegion"/>
      <span class="transport-time mc-mono" data-testid="playhead-time">{{formatTime(uiTime)}} <small>/ {{formatTime(project.duration)}}</small></span>
      <div class="volume-control"><button class="plain-icon" :disabled="!activeAudio" :aria-label="muted?'取消静音':'静音'" @click="toggleMuted"><Icon :name="muted?'mute':'volume'" size="18"/></button><input :disabled="!activeAudio" type="range" min="0" max="1" step=".01" :value="volume" class="mc-range volume-range" aria-label="音量" @input="setVolume(Number(($event.target as HTMLInputElement).value))"/></div>
    </div>

   </section>
   <aside class="inspector-panel" id="inspector-panel">
    <div class="panel-title"><h2 tabindex="-1">场景 · Inspector</h2><Icon name="sliders" size="16"/></div>
    <div class="ins-selected" v-if="selectedLayer"><div class="ins-thumb"><img v-if="selectedLayer.kind==='scene'" :src="imageUrl(selectedLayer.templateId)" alt="静态概念缩略图"/><Icon v-else :name="kindIcon(selectedLayer)" size="22"/></div><div><strong>{{selectedLayer.name}}</strong><small>{{selectedTypeName}}</small></div><button class="plain-icon" @click="setVisible(selectedLayer)" :aria-label="selectedLayer.visible?'隐藏所选层':'显示所选层'"><Icon :name="selectedLayer.visible?'eye':'eyeoff'" size="17"/></button></div>
    <div class="inspector-scroll mc-scroll" v-if="selectedLayer">
      <div v-if="selectedLayer.kind==='scene'&&selectedLayer.templateId==='vinyl-memories'" class="inspector-section">
       <h3>唱片封面</h3><p class="ins-note">同一张本地图像用于盘芯和唱片封套，原始文件不会上传。</p>
       <input ref="coverInput" type="file" class="hidden-file" tabindex="-1" aria-label="导入唱片封面图像" accept="image/png,image/jpeg,image/webp" data-testid="scene-cover-input" @change="pickCover"/>
       <div class="layer-add-row"><button class="mc-button mc-button--compact" :disabled="selectedLayer.locked||addingImage" @click="coverInput?.click()">{{selectedLayer.coverAssetId?'更换封面':'导入封面'}}</button><button v-if="selectedLayer.coverAssetId" class="mc-button mc-button--compact" :disabled="selectedLayer.locked" @click="clearSceneCover(selectedLayer.id)" data-testid="clear-scene-cover">恢复默认</button></div>
      </div>
      <div v-if="selectedLayer.kind==='image'" class="inspector-section">
       <h3>图像属性</h3><label class="form-field">图像适配<select :value="selectedLayer.fit" class="mc-select" aria-label="图像适配" :disabled="selectedLayer.locked" @change="setImageFit(selectedLayer,($event.target as HTMLSelectElement).value as 'cover'|'contain'|'stretch')"><option value="contain">完整包含</option><option value="cover">填满画布</option><option value="stretch">拉伸</option></select></label>
      </div>
      <div v-if="selectedParamList.length" class="inspector-section">
       <div class="ins-group-title"><h3>{{selectedLayer.kind==='scene'?'场景动态':'效果控制'}}</h3><button class="mc-button mc-button--quiet mc-button--compact" @click="resetParams(selectedLayer)" :disabled="selectedLayer.locked" aria-label="恢复默认参数"><Icon name="refresh" size="13"/> 重置</button></div>
       <p v-if="selectedLayer.kind==='effect'&&(selectedLayer.effectId==='ripple'||selectedLayer.effectId==='edge-glow')" class="ins-note">此效果采样下方已有的真实图像或场景。纯色画面没有可折射纹理或边缘时，不会凭空产生光纹。</p>
       <template v-for="[key,d] in selectedParamList" :key="selectedLayer.id+'-'+key">
        <label class="param-row" v-if="d.kind==='number'"><span class="param-label">{{d.label}} <code>{{paramText(key,d)}}</code></span><input class="mc-range" type="range" :aria-label="d.label" :data-testid="'param-'+key" :min="d.min" :max="d.max" :step="d.step" :value="currentParam(key,d)" :disabled="selectedLayer.locked||(key==='audioResponse'&&!activeAnalysis)" @input="onParamInput($event,selectedLayer!,key,d,true)" @change="onParamInput($event,selectedLayer!,key,d,false)" @pointercancel="cancelPreview"/></label>
        <label class="param-row color-param" v-else-if="d.kind==='color'"><span>{{d.label}}</span><span><code>{{paramText(key,d)}}</code><input :aria-label="d.label" type="color" :disabled="selectedLayer.locked" :data-testid="'param-'+key" :value="String(currentParam(key,d))" @change="onParamInput($event,selectedLayer!,key,d,false)"/></span></label>
        <label class="param-row check-param" v-else-if="d.kind==='boolean'"><span>{{d.label}}</span><input :aria-label="d.label" type="checkbox" :disabled="selectedLayer.locked" :checked="Boolean(currentParam(key,d))" @change="onParamInput($event,selectedLayer!,key,d,false)"/></label>
        <label class="param-row check-param" v-else><span>{{d.label}}</span><select class="mc-select" :value="currentParam(key,d)" :disabled="selectedLayer.locked" :aria-label="d.label" :data-testid="'param-'+key" @change="onParamInput($event,selectedLayer!,key,d,false)"><option v-for="option in d.options" :key="option" :value="option">{{enumLabel(option)}}</option></select></label>
       </template>
      </div>
      <div class="inspector-section"><label class="form-field">图层混合方式<select class="mc-select" :value="selectedLayer.blendMode" aria-label="图层混合方式" :disabled="selectedLayer.locked" @change="setLayerBlend(selectedLayer!,($event.target as HTMLSelectElement).value as BlendMode)" data-testid="layer-blend"><option value="normal">正常</option><option value="screen">滤色</option><option value="multiply">正片叠底</option><option value="add">线性加亮</option></select></label></div>
      <LyricsInspector v-if="selectedLayer.kind==='text'" :key="'lyrics-'+selectedLayer.id" :layer="selectedLayer" :project="projectVersion" :audio-name="activeAudio?.asset.name" :busy="lyricsBusy" :error="lyricsError?.layerId===selectedLayer.id?lyricsError.message:''" :notice="lyricsNotice?.layerId===selectedLayer.id&&lyricsNotice.assetId===selectedLayer.lyricsAssetId?lyricsNotice.message:''" @import="bindLyrics(selectedLayer!.id,$event)" @clear="clearLyrics(selectedLayer!.id)" @animation="selectedLayer?.kind==='text'&&setText(selectedLayer,{lyricAnimation:$event})" @use-filename="useAudioFilename(selectedLayer!.id)"/>
      <LayerInspector v-if="selectedTransform" :key="selectedLayer.id" :layer="selectedLayer" :project="projectVersion" :transform="selectedTransform" :multiple="selectedIds.length>1" :can-align="canAlign" :value-at="valueAt" @rename="renameLayer(selectedLayer!, $event)" @transform="(key,value,temporary)=>setTransformValue(selectedLayer!,key,value,temporary)" @range="setRange(selectedLayer!,$event)" @align="alignSelected" @text="selectedLayer?.kind==='text'&&setText(selectedLayer,$event)" @property="setProperty" @add-key="addKeyframe" @cancel="cancelPreview"/>
      <div class="inspector-section">
       <h3>音画联动</h3><p v-if="activeAnalysis" class="ins-note">真实音乐特征已连接到实时图形。{{activeAnalysis.bpm===null?'节拍估计不确定':Math.round(activeAnalysis.bpm)+' BPM · 可信度 '+Math.round(activeAnalysis.bpmConfidence*100)+'%'}}。</p><p v-else class="ins-note">无分析数据，当前场景使用自然环境运动。</p>
       <SpectrumBars :analysis="activeAnalysis" :time="uiTime"/>
       <details v-if="mappingOptions.length" class="mapping-controls"><summary>自定义参数映射</summary>
        <p class="ins-note">将实际音乐特征映射到某个可编辑数值；无分析数据时不产生响应。</p>
        <label class="form-field">参数<select v-model="mappingKey" class="mc-select" :disabled="selectedLayer.locked" data-testid="mapping-param"><option v-for="[key,d] in mappingOptions" :key="key" :value="key">{{d.label}}</option></select></label>
        <label class="form-field">音乐特征<select v-model="mappingFeature" class="mc-select" :disabled="selectedLayer.locked"><option v-for="item in mapFeatureList" :key="item.key" :value="item.key">{{item.label}}</option></select></label>
        <label class="form-field">计算方式<select v-model="mappingMode" class="mc-select" :disabled="selectedLayer.locked"><option value="multiply">按比例增强</option><option value="add">叠加数值</option></select></label>
        <label class="form-field">映射强度 {{Math.round(mappingAmount*100)}}%<input type="range" class="mc-range" min="0" max="1" step=".05" v-model.number="mappingAmount" :disabled="selectedLayer.locked"/></label>
        <button class="mc-button mc-button--compact" :disabled="selectedLayer.locked||!mappingKey" @click="applyMapping" data-testid="apply-audio-mapping">添加或更新映射</button>
        <div v-for="m in existingMappings" :key="m.id" class="mapping-row"><small>{{selectedDefs?.[m.target.key]?.label??m.target.key}} · {{mapFeatureList.find(x=>x.key===m.feature)?.label}} · {{Math.round(m.amount*100)}}%</small><button class="plain-button" :disabled="selectedLayer.locked" @click="removeAudioMapping(m.id)" :data-testid="'remove-mapping-'+m.id">移除</button></div>
       </details>
       <div class="freq-row" v-if="activeAnalysis"><span v-for="field in ['low','mid','high'] as const" :key="field"><small>{{field==='low'?'低频':field==='mid'?'中频':'高频'}}</small><i><b :style="{width:(activeAnalysis.bandBalance[field]*100)+'%'}"/></i><code>{{Math.round(activeAnalysis.bandBalance[field]*100)}}%</code></span></div>
      </div>
    </div>
    <div v-else class="inspector-scroll empty-inspector">从图层列表选择一个图层。</div>
    <div class="inspector-footer"><button v-if="selectedLayer&&selectedLayer.kind!=='scene'" class="mc-button mc-button--quiet" :disabled="selectedLayer.locked" @click="removeLayer(selectedLayer)" data-testid="remove-layer"><Icon name="delete" size="15"/> 删除层</button><button class="mc-button" @click="openEffects"><Icon name="plus" size="15"/> 添加特效</button></div>
   </aside>
   <div v-if="!leftCollapsed" class="workspace-splitter left" role="separator" tabindex="0" aria-orientation="vertical" aria-label="调整图层面板宽度" data-testid="resize-library" @pointerdown="splitStart($event,'left')" @pointermove="splitMove" @pointerup="splitFinish()" @pointercancel="splitFinish(true)" @lostpointercapture="splitFinish()" @keydown="splitKey($event,'left')"/>
   <div v-if="!rightCollapsed" class="workspace-splitter right" role="separator" tabindex="0" aria-orientation="vertical" aria-label="调整属性面板宽度" data-testid="resize-inspector" @pointerdown="splitStart($event,'right')" @pointermove="splitMove" @pointerup="splitFinish()" @pointercancel="splitFinish(true)" @lostpointercapture="splitFinish()" @keydown="splitKey($event,'right')"/>
  </main>
  <TimelineEditor :project="projectVersion" :committed="project" :selected-id="selectedId" :selected-ids="selectedIds" :analysis="activeAnalysis" :time="uiTime" :track-name="trackName" :context="editorContext" :scrubbing="scrubbing" @select="selectLayer" @pause="pause" @seek="seek" @begin-seek="beginSeek" @finish-seek="finishSeek" @cancel="cancelPreview" @add-key="addKeyframe" @move-key="moveKeyframe" @edit-key="editKeyframe" @remove-key="deleteKeyframe" @range="setRange"><template #resize><div class="timeline-splitter" role="separator" tabindex="0" aria-orientation="horizontal" aria-label="调整时间轴高度" data-testid="resize-timeline" @pointerdown="splitStart($event,'timeline')" @pointermove="splitMove" @pointerup="splitFinish()" @pointercancel="splitFinish(true)" @lostpointercapture="splitFinish()" @keydown="splitKey($event,'timeline')"/></template></TimelineEditor>
  <div class="studio-feedback" aria-label="工程状态">
   <span class="mc-sr-only" role="status">{{manualSaveAnnouncement}}</span>
   <StudioNotice v-if="primaryNotice" :key="primaryNotice.source" compact :tone="primaryNotice.tone" :title="primaryNotice.title" :detail="noticeDetail" :actions="primaryNotice.actions" dismissible :class="{'stage-error':primaryNotice.source==='edit','storage-error':primaryNotice.source==='save'}" :data-testid="primaryNotice.source==='save'?'storage-error':primaryNotice.source+'-notice'" @dismiss="dismissNotice" @action="onNoticeAction"/>
   <div v-else class="feedback-idle"><span><Icon :name="storageState==='error'?'alert':storageState==='saving'||portableBusy?'clock':'lock'" size="14"/> {{portableBusy?'正在生成本地工程备份…':storageState==='saving'?'正在本地保存作品…':storageState==='error'?'当前工程保存异常，请手动保存或下载备份':previewReady?'本地创作 · 作品与素材仅存于此浏览器':'图形准备中；编辑数据仍保留'}}</span><small>{{motion==='reduced'?'减少动态 · 同一设置用于导出':'Ctrl / ⌘ + S 保存 · 指南可查看快捷操作'}}</small></div>
  </div>
  <StudioAssistant v-if="assistantOpen" :project="project" :validation="editorContext" :selected-layer-id="selectedId" :analysis="activeAnalysis" :time="uiTime" :quality="quality" :motion="motion" :asset-resolver="assetResolver" @apply="applyAssistantCommands" @close="hideAssistant"/>
 </div>
 <SongVisualStudio v-if="songVisualOpen&&page==='create'&&draftAudio?.analysis" :decoded="draftAudio.decoded" :analysis="draftAudio.analysis" :aspect="songAspect" :applying="storageBusy" :apply-error="songVisualError" @close="hideSongVisual" @apply="applySongVisual"/>
 <dialog v-if="page==='editor'&&project" ref="exportDialog" class="studio-dialog" aria-labelledby="export-title" aria-describedby="export-description" @keydown.stop @cancel="ensureCancel" data-testid="export-dialog">
   <div class="dialog-title"><div><span class="mc-overline">OUTPUT / EXPORT</span><h2 id="export-title" tabindex="-1">让作品离开画布。</h2></div><button class="mc-button mc-button--quiet mc-button--icon" aria-label="关闭导出" @click="closeExport"><Icon name="close"/></button></div>
   <div class="export-format-list" role="group" aria-label="导出格式">
    <button v-for="f in ['png','jpg','gif','webp','html'] as const" :key="f" class="export-format-choice" :class="{active:exportType===f}" :aria-pressed="exportType===f" :disabled="exportBusy" @click="chooseExportFormat(f)" :data-testid="'export-format-'+f"><Icon :name="f==='html'?'music':f==='gif'||f==='webp'?'wave':'image'" size="20"/><span>{{downloadFormatLabel(f)}}<small>{{f==='html'?'离线播放 · 可选音频':f==='gif'||f==='webp'?'多帧 · 无音频':'当前画面'}}</small></span></button>
   </div>
   <div v-if="exportAnimated&&editorMode==='pro'" class="export-fields">
    <label class="form-field">开始（秒）<input class="mc-input" type="number" min="0" :max="project.duration" step=".1" v-model.number="exportStart" :disabled="exportBusy" data-testid="gif-start"/></label>
    <label class="form-field">时长（秒）<input class="mc-input" type="number" min="1" :max="Math.min(30,project.duration)" step=".5" v-model.number="exportLength" :disabled="exportBusy" data-testid="gif-duration"/></label>
    <label class="form-field">帧率<select class="mc-select" v-model.number="exportFps" :disabled="exportBusy"><option :value="5">5 FPS</option><option :value="10">10 FPS</option><option :value="12">12 FPS</option><option :value="15">15 FPS</option><template v-if="exportType!=='gif'"><option :value="20">20 FPS</option><option :value="24">24 FPS</option><option :value="30">30 FPS</option></template></select></label>
    <label class="form-field">长边<select class="mc-select" v-model.number="exportSize" :disabled="exportBusy"><option :value="360">360 px</option><option :value="480">480 px</option><option :value="720">720 px</option><option v-if="exportType!=='gif'" :value="960">960 px</option><option v-if="exportType==='webp'" :value="1280">1280 px</option></select></label>
   </div>
   <div v-if="exportAnimated" class="layer-add-row"><button v-if="editorMode==='lite'" class="mc-button mc-button--compact" :disabled="exportBusy" @click="selectExportDuration(5)">5 秒</button><button class="mc-button mc-button--compact" :disabled="exportBusy" @click="selectExportDuration(15)">15 秒</button><button class="mc-button mc-button--compact" :disabled="exportBusy" @click="selectExportDuration(30)">30 秒</button></div>
   <label v-if="editorMode==='pro'&&(exportType==='jpg'||exportType==='webp'||exportType==='html')" class="form-field">图像编码质量 {{Math.round(exportImageQuality*100)}}%<input type="range" class="mc-range" min=".4" max="1" step=".02" v-model.number="exportImageQuality" :disabled="exportBusy"/></label>
   <div v-if="exportType==='html'" class="export-audio-box"><label><input type="checkbox" v-model="exportAudioConsent" :disabled="!activeAudio||exportBusy" data-testid="embed-card-audio"/> 明确同意嵌入完整本地音乐文件</label><p>默认无音频；选中后，离线卡片可提取完整原始音乐文件，播放器仅播放选定区间。请确认有权分享该音源。配乐卡片推荐20–24 FPS。</p></div>
   <p v-if="exportSettingsError" class="mc-error-text" role="alert" data-testid="export-budget-error">{{exportSettingsError}}</p>
   <div class="export-info"><span>{{exportDimensions.width}} × {{exportDimensions.height}}</span><span>{{exportAnimated?Math.max(0,exportEnd-exportStart).toFixed(2)+' 秒 · 约 '+exportFrameEstimate+' 帧':'时间 '+formatTime(uiTime)}}</span><span>本地编码 · {{quality==='high'?'高清':quality==='low'?'节能':'均衡'}}画质</span></div>
   <p v-if="editorMode==='lite'&&exportAnimated" class="export-note">本次将从 {{formatTime(exportStart)}} 开始导出。更多画质、帧率及精确区间设置可切换专业编辑。</p><p id="export-description" class="export-note"><Icon name="info" size="15"/> {{exportType==='html'?'生成自包含离线动效卡片，打开后由本人控制播放；文件大小取决于实际图像和所选音频。':exportAnimated?'GIF 和动态 WebP 是无声多帧图像，使用同一实时渲染引擎逐帧采样。':'静态导出采用当前帧的原始画布分辨率，而非页面截图。'}}</p>
   <p v-if="motion==='reduced'" class="export-note"><Icon name="info" size="15"/> 本次导出将使用当前减少动态设置。</p>
   <p v-if="activeAudio&&!activeAnalysis" class="export-note"><Icon name="info" size="15"/> 已跳过或未完成分析，导出基础环境动画，不生成音乐响应数据。</p>
   <div v-if="exportBusy" class="export-progress" data-testid="export-progress"><div class="section-line"><span role="status">{{exportProgress?exportPhaseNames[exportProgress.phase]:'准备编码'}}</span><span class="mc-mono">{{exportPercent}}%</span></div><progress :value="exportPercent" max="100" aria-label="导出进度"/></div>
   <p v-if="exportError" class="mc-error-text" role="alert">{{exportError}}</p><p v-if="exportSuccess" class="export-success" role="status" data-testid="export-success"><Icon name="check" size="16"/> {{exportSuccess}}</p>
   <div class="export-dialog-actions"><button v-if="exportBusy" class="mc-button" @click="closeExport" data-testid="cancel-export">取消导出</button><button v-else class="mc-button" @click="closeExport">关闭</button><button class="mc-button mc-button--primary" :disabled="exportBusy||!!exportSettingsError||(exportAnimated&&exportEnd-exportStart<1)" @click="runExport" data-testid="download-artwork"><Icon name="download" size="18"/> {{exportBusy?'正在导出':'下载作品'}}</button></div>
 </dialog>
</template>
