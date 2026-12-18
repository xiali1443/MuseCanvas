<script setup lang="ts">
import {computed,nextTick,ref,watch} from 'vue'
import '../theme/index.css'
import './studio.css'
import Brand from '../theme/Brand.vue'
import Icon from '../theme/Icon.vue'
import LiveCanvas from '../components/LiveCanvas.vue'
import AudioWave from '../components/AudioWave.vue'
import SpectrumBars from '../components/SpectrumBars.vue'
import {CONCEPT_THUMBNAIL_LIST,CONCEPT_THUMBNAILS} from '../assets/art/catalog'
import {IMPLEMENTED_EFFECT_IDS,IMPLEMENTED_TEMPLATE_IDS,PARAMETER_REGISTRY} from '../renderer/registry'
import {DEMO_MUSIC_KEY} from '../audio'
import type {EffectId, Layer, ParamDescriptor, ParamValue, RenderQuality} from '../contracts'
import {ASPECTS,nameOf} from './projectModel'
import {formatTime,useStudio} from './useStudio'
const {
 page,motion,quality,rootError,photoError,audioError,photo,draftAudio,phase,progress,phaseLabel,photoBusy,initAspect,draftTitle,draftBusy,analysisRecommendations,
 activeAudio,activeAnalysis,project,projectVersion,homeProject,hasUndo,hasRedo,selectedId,selectedLayer,selectedDefs,panel,previewReady,stageError,reportPreviewReady,reportPreviewError,dismissStageError,playing,uiTime,muted,volume,scrubbing,
 exportOpen,exportType,exportBusy,exportProgress,exportStart,exportLength,exportFps,exportSize,exportError,exportSuccess,exportDimensions,exportEnd,exportPercent,
 assetResolver,startCreate,setPhoto,removePhoto,setAudio,clearAudio,demoAudio,skipAnalysis,retryAnalysis,enterEditor,goHome,resumeEditor,
 undo,redo,selectLayer,addEffect,setVisible,removeLayer,setTitle,setAspect,previewParam,commitParam,cancelPreview,resetParams,setImageFit,setOpacity,
 studioClock,homeClock,togglePlay,seek,beginSeek,finishSeek,setVolume,toggleMuted,toggleLoop,openExport,closeExport,runExport
}=useStudio({registry:PARAMETER_REGISTRY,builtinKeys:new Set([DEMO_MUSIC_KEY])})
const homeReady=ref(false),homeError=ref(''),exportDialog=ref<HTMLDialogElement|null>(null),exportTrigger=ref<HTMLButtonElement|null>(null)
const titleInput=ref<HTMLInputElement|null>(null),createHeading=ref<HTMLElement|null>(null)
const photoDrop=ref(false),audioDrop=ref(false)
const availableTemplates=IMPLEMENTED_TEMPLATE_IDS
const availableEffects=IMPLEMENTED_EFFECT_IDS.filter((e):e is 'rain'|'fireflies'|'dynamic-light'=>e==='rain'||e==='fireflies'||e==='dynamic-light')
const effectInfo:Record<string,{title:string;desc:string;symbol:'wave'|'spark'|'wand'}>={
 rain:{title:'细雨',desc:'层叠雨丝与空间流动',symbol:'wave'},fireflies:{title:'萤火微光',desc:'微小光点，自然漂浮',symbol:'spark'},'dynamic-light':{title:'流动光影',desc:'克制的局部光照变化',symbol:'wand'}
}
const aspectIndex=computed(()=>ASPECTS.findIndex(a=>a.width===project.value?.canvas.width&&a.height===project.value?.canvas.height))
const currentScene=computed(()=>project.value?.layers.find(l=>l.kind==='scene'))
const trackName=computed(()=>activeAudio.value?.asset.name??'无音频 · 环境动画')
const currentPhoto=computed(()=>project.value?.layers.find(l=>l.kind==='image'))
const sourceName=computed(()=>currentScene.value?.kind==='scene'?nameOf[currentScene.value.templateId]:'自定义图像')
const selectedParamList=computed(()=>Object.entries(selectedDefs.value??{}))
const pageGallery=ref<HTMLElement|null>(null),homeGuide=ref<HTMLElement|null>(null),mobilePane=ref<'tools'|'inspector'>('tools')
const rulerTicks=computed(()=>{const duration=project.value?.duration??30;const count=duration>=10?7:duration>=1?5:3;return Array.from({length:count},(_,i)=>{const time=duration*i/(count-1);const label=duration>=10?formatTime(time).slice(0,5):duration<1?formatTime(time):Math.abs(time-Math.round(time))<.001?formatTime(time).slice(0,5):formatTime(time).slice(0,7);return {time,label}})})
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
function currentParam(key:string,d:ParamDescriptor):ParamValue{return selectedLayer.value?.params[key]??d.default}
function paramText(k:string,d:ParamDescriptor){const v=currentParam(k,d);if(typeof v==='number'){return Number(v.toFixed(2)).toString()}return String(v)}
function clickNav(section:'home'|'gallery'|'guide'){if(section==='home'){window.scrollTo({top:0,behavior:'auto'});return}const el=section==='gallery'?pageGallery.value:homeGuide.value;el?.scrollIntoView({behavior:'auto'})}
function imageUrl(id:string){return CONCEPT_THUMBNAILS[id as keyof typeof CONCEPT_THUMBNAILS]?.url??''}
function chooseAspect(e:Event){setAspect(Number((e.target as HTMLSelectElement).value))}
function updateQuality(e:Event){quality.value=(e.target as HTMLSelectElement).value as RenderQuality}
function openEffects(){panel.value='effects';mobilePane.value='tools'}
function addEffectAndInspect(which:'rain'|'fireflies'|'dynamic-light'){addEffect(which);mobilePane.value='inspector'}
function downloadFormatLabel(f:string){return f==='png'?'高清 PNG':f==='jpg'?'高清 JPG':'动态 GIF'}
watch(page,async value=>{
 await nextTick()
 if(value!=='editor')window.scrollTo({top:0,behavior:'auto'})
 if(value==='create')createHeading.value?.focus({preventScroll:true})
 if(value==='editor')mobilePane.value='tools'
})
watch(exportOpen,async open=>{
 await nextTick();const d=exportDialog.value
 if(open&&!d?.open)d?.showModal()
 else if(!open&&d?.open){d.close();exportTrigger.value?.focus()}
})
function ensureCancel(e:Event){e.preventDefault();closeExport()}
</script>
<template>
 <div v-if="page==='home'" class="mc-home" data-testid="home">
  <header class="home-header">
   <a class="brand-link" href="#" @click.prevent="clickNav('home')" aria-label="MuseCanvas 首页"><Brand/></a>
   <nav class="home-nav" aria-label="首页导航"><button class="home-nav-active" @click="clickNav('home')">工作室</button><button @click="clickNav('gallery')">模板</button><button @click="clickNav('guide')">创作指南</button></nav>
   <div class="home-top-right"><span class="home-local-pill"><Icon name="lock" size="13"/> 本地创作</span><button class="mc-button mc-button--primary" @click="startCreate(false)" data-testid="new-project"><Icon name="plus"/> 新建作品</button></div>
  </header>
  <main>
   <section class="home-hero">
    <div class="hero-visual">
     <LiveCanvas :project="homeProject" :asset-resolver="assetResolver" :analysis="null" :clock="homeClock" :motion="motion" :quality="quality" label="深海来信实时技术预览" ambient @ready="homeReady=$event;if($event)homeError=''" @error="homeError=$event"/>
    </div>
    <div class="hero-copy">
     <p class="hero-kicker"><i/> A NEW MEDIUM FOR SOUND</p>
     <h1 class="mc-display">让声音，<br/>有自己的形状。</h1>
     <p class="hero-text">让图像与旋律共同流动。<br/>给一首歌，做一件属于自己的动态视觉作品。</p>
     <div class="hero-actions"><button class="mc-button mc-button--primary" @click="startCreate(false)" data-testid="start-creation"><Icon name="plus" size="20"/> 开始创作</button><button class="mc-button" @click="startCreate(true)" data-testid="start-example"><Icon name="play" size="17"/> 体验示例</button></div>
     <div class="hero-note"><Icon name="lock" size="14"/> 音乐与图像仅在此设备处理</div>
    </div>
    <div class="featured-credit">
     <span class="mc-overline">01 / FEATURED ARTWORK</span><h2>深海来信</h2><p class="mc-mono">Letters from the Deep</p>
     <div class="live-tag"><i :class="{live:homeReady}"/>{{homeReady?(motion==='reduced'?'技术预览 · 减少动态':'实时渲染 · 美术技术预览'):homeError?'图形预览暂不可用':'实时图形准备中'}}</div>
     <button type="button" class="hero-motion" :aria-pressed="motion==='reduced'" @click="motion=motion==='reduced'?'normal':'reduced'">{{motion==='reduced'?'恢复环境动画':'减少动态'}}</button>
    </div>
   </section>
   <section ref="pageGallery" class="home-gallery">
    <div class="home-section-heading"><div><h2>挑一束光，开始作曲</h2><p class="mc-soft">/ 六个视觉方向 · 从真实可运行场景开始</p></div><span class="mc-overline">ARTWORK 01 — 06</span></div>
    <div class="concept-grid">
     <article v-for="(item,i) in CONCEPT_THUMBNAIL_LIST" :key="item.id" class="concept-item">
      <div class="concept-image"><img :src="item.url" :alt="item.alt"/><span class="concept-nr">{{String(i+1).padStart(2,'0')}}</span><span class="concept-badge">{{availableTemplates.includes(item.id)?'静态概念 · 待调整':'静态概念 · 开发中'}}</span></div>
      <div class="concept-meta"><div><h3>{{item.title}}</h3><p>{{item.subtitle}}</p></div><button v-if="availableTemplates.includes(item.id)" class="mc-button mc-button--quiet mc-button--icon" :aria-label="'体验 '+item.title+' 技术预览'" :data-testid="'template-'+item.id" @click="startCreate(true)"><Icon name="arrow"/></button></div>
     </article>
    </div>
   </section>
   <section ref="homeGuide" class="home-guide">
    <div v-if="project" class="continue-draft"><Icon name="clock"/><span>当前会话：<strong>{{project.title}}</strong></span><button class="mc-button mc-button--quiet" @click="resumeEditor">继续编辑 <Icon name="arrow"/></button></div><span v-else class="continue-draft"><Icon name="lock"/> 免登录 · 无须云端渲染</span>
    <div class="home-steps"><span>01 导入音乐与图像</span><i>/</i><span>02 让音乐驱动画面</span><i>/</i><span>03 编辑并导出</span></div>
   </section>
  </main>
 </div>
 <div v-else-if="page==='create'" class="mc-create" data-testid="creation">
  <header class="home-header"><button class="brand-link plain-button" @click="goHome" aria-label="返回首页"><Brand/></button><div class="create-header-label mc-overline">01 / NEW ARTWORK</div><button class="mc-button mc-button--quiet" @click="project?resumeEditor():goHome"><Icon name="left"/> {{project?'返回当前作品':'返回首页'}}</button></header>
  <main class="create-main">
   <div class="create-intro"><p class="mc-overline">LOCAL CREATION / 01</p><h1 ref="createHeading" tabindex="-1">从一首歌开始。</h1><p>让照片、音乐，或深海中的鲸鱼，成为动态画面的第一层。素材无需联网，分析完全在本地进行。</p></div>
   <form class="create-grid" @submit.prevent="enterEditor">
    <section class="create-materials">
     <div class="section-line"><h2>选择你的素材</h2><span class="mc-overline">MATERIALS</span></div>
     <div class="upload-area">
      <label class="material-drop" :class="{hover:photoDrop,filled:!!photo}" @dragover.prevent="photoDrop=true" @dragleave="photoDrop=false" @drop.prevent="drop($event,'image')">
       <input class="mc-sr-only" type="file" id="image-file" data-testid="image-upload" accept="image/png,image/jpeg,image/webp" @change="filePick($event,'image')"/>
       <img v-if="photo" :src="photo.url" :alt="photo.asset.name" class="material-photo"/>
       <Icon v-else name="image" size="29"/><strong>{{photo?'更换图片':'导入本地图片'}}</strong><small>{{photo?photo.asset.name:'拖入或选择 PNG / JPEG / WebP'}}</small><small>{{photoBusy?'正在解码图片…':photo?photo.asset.width+' × '+photo.asset.height:'可选 · 不上传时使用深海技术场景'}}</small>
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
       <AudioWave :analysis="draftAudio.analysis" :duration="draftAudio.decoded.duration"/>
       <div class="analysis-stats"><div><small>节拍估计</small><strong>{{draftAudio.analysis.bpm===null?'不确定':Math.round(draftAudio.analysis.bpm)+' BPM'}}</strong><span>可信度 {{Math.round(draftAudio.analysis.bpmConfidence*100)}}%</span></div><div><small>低频 / 中频 / 高频</small><strong>{{Math.round(draftAudio.analysis.bandBalance.low*100)}} / {{Math.round(draftAudio.analysis.bandBalance.mid*100)}} / {{Math.round(draftAudio.analysis.bandBalance.high*100)}}%</strong><span>相对频段功率</span></div><div><small>高能片段</small><strong>{{draftAudio.analysis.highEnergySegments.length}}</strong><span>候选片段（非副歌识别）</span></div></div>
       <p v-if="analysisRecommendations.length" class="recommendation"><Icon name="spark" size="17"/><span><b>风格建议 · {{nameOf[analysisRecommendations[0]!.templateId]}}</b><br/>{{analysisRecommendations[0]!.reason}}<span v-if="!availableTemplates.includes(analysisRecommendations[0]!.templateId)" class="mc-soft">（此模板尚在开发；现在可选深海来信或图片创作。）</span></span></p>
      </template>
      <template v-else><p class="mc-muted">音乐可正常播放，但不会伪造音乐特征。此时图像使用自然的环境动画。</p><button class="mc-button" type="button" @click="retryAnalysis">重新分析</button></template>
     </div>
    </section>
    <aside class="creation-summary">
     <div class="section-line"><h2>创作设置</h2><span class="mc-overline">CANVAS</span></div>
     <div class="summary-art"><img :src="photo?.url??CONCEPT_THUMBNAILS['deep-sea'].url" :alt="photo?'本地原图预览':'深海来信静态概念图'"/><span>{{photo?'本地原图':'静态概念参考 · 待调整'}}</span></div>
     <div class="summary-title"><h3>{{photo?'从我的图片创作':'深海来信 · 巨鲸'}}</h3><p>{{photo?'保留图片，独立叠加动态特效。':'使用实时渲染的深海场景技术预览，美术方向尚待确认。'}}</p></div>
     <label class="form-field">作品名称<input v-model="draftTitle" class="mc-input" maxlength="160" data-testid="project-title" required/></label>
     <label class="form-field">画布比例<select v-model="initAspect" class="mc-select" data-testid="create-aspect"><option v-for="item in ASPECTS" :key="item.label" :value="item">{{item.label}} · {{item.width}}×{{item.height}}</option></select></label>
     <div class="summary-note"><Icon name="lock"/><span>当前版本为本地编辑会话。开始新作品将替换当前会话；未导出的作品不会被云端保存。</span></div>
     <p v-if="rootError" class="mc-error-text" role="alert">{{rootError}}</p>
     <button class="mc-button mc-button--primary enter-editor" type="submit" :disabled="draftBusy" data-testid="enter-editor">{{draftBusy?'等待素材处理':'进入编辑器'}} <Icon name="arrow"/></button>
    </aside>
   </form>
  </main>
 </div>
 <div v-else-if="page==='editor'&&project&&projectVersion" class="mc-studio" :data-mobile-pane="mobilePane" data-testid="editor">
  <header class="studio-topbar">
   <div class="studio-title"><button class="plain-button brand-link" @click="goHome" aria-label="返回首页"><Brand compact/></button><i class="divider"/><input ref="titleInput" :value="project.title" aria-label="作品名称" class="project-title-input" @change="setTitle(($event.target as HTMLInputElement).value)" maxlength="160"/><span class="session-label"><Icon name="lock" size="13"/> 本地会话</span></div>
   <div class="studio-top-actions">
    <div class="toolbar-group"><button class="mc-button mc-button--quiet mc-button--icon" :disabled="!hasUndo" @click="undo" aria-label="撤销" title="撤销 Ctrl+Z" data-testid="undo"><Icon name="undo"/></button><button class="mc-button mc-button--quiet mc-button--icon" :disabled="!hasRedo" @click="redo" aria-label="重做" title="重做 Ctrl+Shift+Z" data-testid="redo"><Icon name="redo"/></button></div>
    <select :value="aspectIndex" aria-label="画布比例" class="mc-select ratio-select" @change="chooseAspect" data-testid="canvas-ratio"><option v-for="(a,i) in ASPECTS" :value="i" :key="a.label">{{a.label}}</option></select>
    <span class="toolbar-dim mc-mono">{{project.canvas.width}} × {{project.canvas.height}}</span>
    <button class="mc-button mc-button--primary" ref="exportTrigger" :disabled="!previewReady" @click="openExport" data-testid="export-open"><Icon name="export" size="17"/> 导出</button>
   </div>
  </header>
  <div class="studio-modebar"><span class="mc-overline">STUDIO / 01</span><span class="studio-current-mode"><Icon name="layout" size="16"/> 创作画面</span><span class="studio-meta"><i/> {{sourceName}} <b>/</b> {{currentScene?'美术技术预览':'实时图形工作室'}}</span></div>
  <main class="studio-workspace">
   <nav class="mobile-editor-tabs" aria-label="移动编辑面板"><button :aria-pressed="mobilePane==='tools'" @click="mobilePane='tools'"><Icon name="layers" size="17"/> 图层与特效</button><button :aria-pressed="mobilePane==='inspector'" @click="mobilePane='inspector'"><Icon name="sliders" size="17"/> 参数调整</button></nav>
   <aside class="library-panel" id="library-panel">
    <div class="panel-title"><h2>画廊</h2><span class="mc-overline">LIBRARY</span></div>
    <div class="pane-tabs" role="group" aria-label="素材面板选择"><button :class="{active:panel==='layers'}" :aria-pressed="panel==='layers'" @click="panel='layers'"><Icon name="layers" size="15"/> 图层</button><button :class="{active:panel==='effects'}" :aria-pressed="panel==='effects'" @click="panel='effects'"><Icon name="spark" size="15"/> 特效</button><button :class="{active:panel==='assets'}" :aria-pressed="panel==='assets'" @click="panel='assets'"><Icon name="folder" size="15"/> 素材</button></div>
    <div class="library-scroll mc-scroll">
     <template v-if="panel==='layers'">
      <div v-if="currentScene" class="scene-tile"><img :src="imageUrl('deep-sea')" :alt="CONCEPT_THUMBNAILS['deep-sea'].alt"/><span>静态概念参考 · 待调整</span></div>
      <p class="lib-caption">已添加 {{project.layers.length}} 层 · 上方优先显示</p>
      <div class="studio-layer-row" v-for="layer in [...project.layers].reverse()" :key="layer.id" :class="{selected:selectedId===layer.id,hiddenLayer:!layer.visible}">
       <button class="layer-select" :aria-pressed="selectedId===layer.id" :aria-label="'选择图层 '+layer.name" @click="selectLayer(layer.id)" :data-testid="'layer-'+layer.id"><Icon :name="kindIcon(layer)" size="17"/><span>{{layer.name}}</span></button>
       <button class="plain-icon" :aria-label="(layer.visible?'隐藏 ':'显示 ')+layer.name" :title="layer.visible?'隐藏':'显示'" @click="setVisible(layer)" :data-testid="'visibility-'+layer.id"><Icon :name="layer.visible?'eye':'eyeoff'" size="15"/></button>
      </div>
      <button class="mc-button add-effects-link" @click="openEffects" data-testid="effects-tab"><Icon name="plus"/> 添加特效</button>
     </template>
     <template v-else-if="panel==='effects'">
      <p class="lib-caption">动态效果可叠加，参数随画面实时变化。</p>
      <button class="effect-card" v-for="e in availableEffects" :key="e" :data-testid="'add-'+e" :aria-label="'添加'+effectInfo[e]!.title" @click="addEffectAndInspect(e)"><span class="effect-symbol"><Icon :name="effectInfo[e]!.symbol" size="21"/></span><span><strong>{{effectInfo[e]!.title}}</strong><small>{{effectInfo[e]!.desc}}</small></span><Icon name="plus" size="16"/></button>
     </template>
     <template v-else>
      <div class="asset-row" v-for="a in project.assets" :key="a.id"><Icon :name="a.kind==='audio'?'music':'image'" size="16"/><span><strong>{{a.name}}</strong><small>{{a.source==='builtin'?'原创示例':'本地素材'}} · {{Math.max(.01,a.byteLength/(1024*1024)).toFixed(2)}} MB</small></span></div>
      <p v-if="!project.assets.length" class="lib-caption">没有导入素材。画面依赖程序化场景与特效。</p>
      <button class="mc-button add-effects-link" @click="startCreate(false)"><Icon name="plus"/> 从新素材创作</button>
     </template>
    </div>
    <div class="library-footer"><span class="mc-overline">LOCAL SESSION</span><button class="mc-button mc-button--quiet" @click="goHome"><Icon name="home" size="15"/> 首页画廊</button></div>
   </aside>
   <section class="stage-panel" :class="{portrait:project.canvas.height>project.canvas.width}" aria-label="编辑器实时画布">
    <div class="stage-tools"><div class="stage-status"><Icon name="image" size="16"/><span :class="{ready:previewReady}"><i/> {{previewReady?(currentScene?'技术预览':'实时画面'):'准备图形'}}</span></div><div class="stage-tools-right"><label class="quality-label">画质 <select :value="quality" aria-label="预览画质" class="mc-select tiny-select" @change="updateQuality"><option value="low">节能</option><option value="balanced">均衡</option><option value="high">高清</option></select></label><label class="motion-control"><input type="checkbox" :checked="motion==='reduced'" @change="motion=($event.target as HTMLInputElement).checked?'reduced':'normal'" data-testid="reduce-motion"/> 减少动态</label></div></div>
    <div class="stage-preview-wrapper">
      <LiveCanvas :project="projectVersion" :asset-resolver="assetResolver" :analysis="activeAnalysis" :clock="studioClock" :quality="quality" :motion="motion" label="作品实时画布" @ready="reportPreviewReady" @error="reportPreviewError"/>
    </div>
    <div class="stage-caption"><span><Icon name="grid" size="14"/> {{project.canvas.width}} × {{project.canvas.height}}</span><span>{{activeAnalysis?'音乐响应已启用':activeAudio?'未分析 · 环境动画':'环境动画'}}</span></div>
    <div class="transport">
      <button class="mc-button mc-button--quiet mc-button--icon" aria-label="返回起点" @click="seek(0)" title="返回起点"><Icon name="skip" class="reverse-icon" size="18"/></button>
      <button class="transport-play" :aria-label="playing?'暂停':'播放'" @click="togglePlay" data-testid="play-pause"><Icon :name="playing?'pause':'play'" size="20"/></button>
      <button class="mc-button mc-button--quiet mc-button--icon" :class="{looping:project.timeline.loop.enabled}" :aria-pressed="project.timeline.loop.enabled" aria-label="整首循环播放" @click="toggleLoop" data-testid="loop"><Icon name="loop" size="19"/></button>
      <span class="transport-time mc-mono" data-testid="playhead-time">{{formatTime(uiTime)}} <small>/ {{formatTime(project.duration)}}</small></span>
      <div class="volume-control"><button class="plain-icon" :disabled="!activeAudio" :aria-label="muted?'取消静音':'静音'" @click="toggleMuted"><Icon :name="muted?'mute':'volume'" size="18"/></button><input :disabled="!activeAudio" type="range" min="0" max="1" step=".01" :value="volume" class="mc-range volume-range" aria-label="音量" @input="setVolume(Number(($event.target as HTMLInputElement).value))"/></div>
    </div>
    <p v-if="stageError" class="stage-error" role="alert">{{stageError}} <button class="plain-button" @click="dismissStageError">关闭</button></p>
   </section>
   <aside class="inspector-panel" id="inspector-panel">
    <div class="panel-title"><h2>场景 · Inspector</h2><Icon name="sliders" size="16"/></div>
    <div class="ins-selected" v-if="selectedLayer"><div class="ins-thumb"><img v-if="selectedLayer.kind==='scene'" :src="imageUrl('deep-sea')" alt="静态概念缩略图"/><Icon v-else :name="kindIcon(selectedLayer)" size="22"/></div><div><strong>{{selectedLayer.name}}</strong><small>{{selectedTypeName}}</small></div><button class="plain-icon" @click="setVisible(selectedLayer)" :aria-label="selectedLayer.visible?'隐藏所选层':'显示所选层'"><Icon :name="selectedLayer.visible?'eye':'eyeoff'" size="17"/></button></div>
    <div class="inspector-scroll mc-scroll" v-if="selectedLayer">
      <div v-if="selectedLayer.kind==='image'" class="inspector-section">
       <h3>图像属性</h3><label class="form-field">图像适配<select :value="selectedLayer.fit" class="mc-select" aria-label="图像适配" @change="setImageFit(selectedLayer,($event.target as HTMLSelectElement).value as 'cover'|'contain'|'stretch')"><option value="contain">完整包含</option><option value="cover">填满画布</option><option value="stretch">拉伸</option></select></label>
       <label class="param-row"><span class="param-label">透明度 <code>{{Math.round(selectedLayer.transform.opacity*100)}}%</code></span><input type="range" min="0" max="1" step=".05" class="mc-range" :value="selectedLayer.transform.opacity" aria-label="图片透明度" @change="setOpacity(selectedLayer,Number(($event.target as HTMLInputElement).value))"/></label>
      </div>
      <div v-if="selectedParamList.length" class="inspector-section">
       <div class="ins-group-title"><h3>{{selectedLayer.kind==='scene'?'场景动态':'效果控制'}}</h3><button class="mc-button mc-button--quiet mc-button--compact" @click="resetParams(selectedLayer)" aria-label="恢复默认参数"><Icon name="refresh" size="13"/> 重置</button></div>
       <template v-for="[key,d] in selectedParamList" :key="selectedLayer.id+'-'+key">
        <label class="param-row" v-if="d.kind==='number'"><span class="param-label">{{d.label}} <code>{{paramText(key,d)}}</code></span><input class="mc-range" type="range" :aria-label="d.label" :data-testid="'param-'+key" :min="d.min" :max="d.max" :step="d.step" :value="currentParam(key,d)" :disabled="key==='audioResponse'&&!activeAnalysis" @input="onParamInput($event,selectedLayer!,key,d,true)" @change="onParamInput($event,selectedLayer!,key,d,false)" @pointercancel="cancelPreview"/></label>
        <label class="param-row color-param" v-else-if="d.kind==='color'"><span>{{d.label}}</span><span><code>{{paramText(key,d)}}</code><input :aria-label="d.label" type="color" :data-testid="'param-'+key" :value="String(currentParam(key,d))" @change="onParamInput($event,selectedLayer!,key,d,false)"/></span></label>
        <label class="param-row check-param" v-else-if="d.kind==='boolean'"><span>{{d.label}}</span><input :aria-label="d.label" type="checkbox" :checked="Boolean(currentParam(key,d))" @change="onParamInput($event,selectedLayer!,key,d,false)"/></label>
        <label class="param-row check-param" v-else><span>{{d.label}}</span><select class="mc-select" :value="currentParam(key,d)" :aria-label="d.label" @change="onParamInput($event,selectedLayer!,key,d,false)"><option v-for="option in d.options" :key="option" :value="option">{{option}}</option></select></label>
       </template>
      </div>
      <div class="inspector-section">
       <h3>音画联动</h3><p v-if="activeAnalysis" class="ins-note">真实音乐特征已连接到实时图形。{{activeAnalysis.bpm===null?'节拍估计不确定':Math.round(activeAnalysis.bpm)+' BPM · 可信度 '+Math.round(activeAnalysis.bpmConfidence*100)+'%'}}。</p><p v-else class="ins-note">无分析数据，当前场景使用自然环境运动。</p>
       <SpectrumBars :analysis="activeAnalysis" :time="uiTime"/>
       <div class="freq-row" v-if="activeAnalysis"><span v-for="field in ['low','mid','high'] as const" :key="field"><small>{{field==='low'?'低频':field==='mid'?'中频':'高频'}}</small><i><b :style="{width:(activeAnalysis.bandBalance[field]*100)+'%'}"/></i><code>{{Math.round(activeAnalysis.bandBalance[field]*100)}}%</code></span></div>
      </div>
    </div>
    <div v-else class="inspector-scroll empty-inspector">从图层列表选择一个图层。</div>
    <div class="inspector-footer"><button v-if="selectedLayer&&selectedLayer.kind!=='scene'" class="mc-button mc-button--quiet" @click="removeLayer(selectedLayer)" data-testid="remove-layer"><Icon name="delete" size="15"/> 删除层</button><button class="mc-button" @click="openEffects"><Icon name="plus" size="15"/> 添加特效</button></div>
   </aside>
  </main>
  <section class="timeline-panel" aria-label="音乐时间轴">
   <div class="timeline-head"><h2>时间轴 <span class="mc-overline">TIME / {{formatTime(project.duration)}}</span></h2><span class="timeline-note">拖动指针 · 固定时间采样</span><span class="mc-overline">LOCAL PCM</span></div>
   <div class="timeline-body">
    <div class="timeline-label-column"><div class="timeline-ruler-label">轨道</div><div class="timeline-audio-label"><Icon name="music" size="15"/><span :title="trackName">{{trackName}}</span></div><button v-for="l in [...project.layers].reverse()" class="timeline-label" :class="{active:l.id===selectedId}" :key="l.id" @click="selectLayer(l.id)"><Icon :name="kindIcon(l)" size="15"/><span>{{l.name}}</span></button></div>
    <div class="timeline-tracks">
     <div class="timeline-ruler"><span v-for="tick in rulerTicks" :key="tick.time">{{tick.label}}</span></div>
     <div class="timeline-audio"><AudioWave :analysis="activeAnalysis" :time="uiTime" :duration="project.duration" compact/><input type="range" class="timeline-seek" min="0" :max="project.duration" step=".001" :value="uiTime" aria-label="时间轴播放位置" data-testid="timeline-seek" @pointerdown="beginSeek" @input="seek(Number(($event.target as HTMLInputElement).value))" @pointerup="finishSeek(false)" @pointercancel="finishSeek(true)" @change="scrubbing&&finishSeek(false)" @blur="scrubbing&&finishSeek(true)"/></div>
     <div v-for="l in [...project.layers].reverse()" :key="l.id" class="timeline-track" :class="{active:l.id===selectedId}"><button :class="['track-clip',l.kind,{selected:l.id===selectedId}]" :style="{left:(100*l.range.start/project.duration)+'%',width:(100*(l.range.end-l.range.start)/project.duration)+'%',opacity:l.visible?1:.4}" @click="selectLayer(l.id)">{{l.name}}</button></div>
     <div class="timeline-indicator" :style="{left:(100*uiTime/project.duration)+'%'}" aria-hidden="true"/>
    </div>
   </div>
  </section>
  <dialog ref="exportDialog" class="studio-dialog" @cancel="ensureCancel" data-testid="export-dialog">
   <div class="dialog-title"><div><span class="mc-overline">OUTPUT / EXPORT</span><h2>让作品离开画布。</h2></div><button class="mc-button mc-button--quiet mc-button--icon" aria-label="关闭导出" @click="closeExport"><Icon name="close"/></button></div>
   <div class="export-format-list" role="group" aria-label="导出格式">
    <button v-for="f in ['png','jpg','gif'] as const" :key="f" class="export-format-choice" :class="{active:exportType===f}" :aria-pressed="exportType===f" :disabled="exportBusy" @click="exportType=f" :data-testid="'export-format-'+f"><Icon :name="f==='gif'?'wave':'image'" size="20"/><span>{{downloadFormatLabel(f)}}<small>{{f==='gif'?'多帧 · 不含音频':'当前画面'}}</small></span></button>
   </div>
   <div v-if="exportType==='gif'" class="export-fields">
    <label class="form-field">开始（秒）<input class="mc-input" type="number" min="0" :max="project.duration" step=".1" v-model.number="exportStart" :disabled="exportBusy" data-testid="gif-start"/></label>
    <label class="form-field">时长（秒）<input class="mc-input" type="number" min="1" :max="Math.min(30,project.duration)" step=".5" v-model.number="exportLength" :disabled="exportBusy" data-testid="gif-duration"/></label>
    <label class="form-field">帧率<select class="mc-select" v-model.number="exportFps" :disabled="exportBusy"><option :value="5">5 FPS</option><option :value="10">10 FPS</option><option :value="12">12 FPS</option><option :value="15">15 FPS</option></select></label>
    <label class="form-field">长边<select class="mc-select" v-model.number="exportSize" :disabled="exportBusy"><option :value="360">360 px</option><option :value="480">480 px</option><option :value="720">720 px</option></select></label>
   </div>
   <div class="export-info"><span>{{exportDimensions.width}} × {{exportDimensions.height}}</span><span>{{exportType==='gif'?Math.max(0,exportEnd-exportStart).toFixed(2)+' 秒 · '+Math.ceil(Math.max(0,exportEnd-exportStart)*exportFps)+' 帧':'时间 '+formatTime(uiTime)}}</span><span>本地编码 · {{quality==='high'?'高清':quality==='low'?'节能':'均衡'}}画质</span></div>
   <p class="export-note"><Icon name="info" size="15"/> {{exportType==='gif'?'GIF 为无声动态图片，使用相同实时图形引擎逐帧采样，按当前区间导出。':'静态导出采用当前帧的原始画布分辨率，而非页面截图。'}}</p>
   <p v-if="activeAudio&&!activeAnalysis" class="export-note"><Icon name="info" size="15"/> 已跳过或未完成分析，导出基础环境动画，不生成音乐响应数据。</p>
   <div v-if="exportBusy" class="export-progress" data-testid="export-progress" aria-live="polite"><div class="section-line"><span>{{exportProgress?exportPhaseNames[exportProgress.phase]:'准备编码'}}</span><span class="mc-mono">{{exportPercent}}%</span></div><progress :value="exportPercent" max="100"/></div>
   <p v-if="exportError" class="mc-error-text" role="alert">{{exportError}}</p><p v-if="exportSuccess" class="export-success" role="status" data-testid="export-success"><Icon name="check" size="16"/> {{exportSuccess}}</p>
   <div class="export-dialog-actions"><button v-if="exportBusy" class="mc-button" @click="closeExport" data-testid="cancel-export">取消导出</button><button v-else class="mc-button" @click="closeExport">关闭</button><button class="mc-button mc-button--primary" :disabled="exportBusy||(exportType==='gif'&&exportEnd-exportStart<1)" @click="runExport" data-testid="download-artwork"><Icon name="download" size="18"/> {{exportBusy?'正在导出':'下载作品'}}</button></div>
  </dialog>
 </div>
</template>
