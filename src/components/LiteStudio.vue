<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,ref,watch} from 'vue'
import type {AssetResolver,AudioAnalysis,EffectId,MotionMode,Project,PropertyRef,RenderQuality,TemplateId,TransportState} from '../contracts'
import {IMPLEMENTED_EFFECT_IDS,IMPLEMENTED_TEMPLATE_IDS,PARAMETER_REGISTRY} from '../renderer/registry'
import {CONCEPT_THUMBNAILS} from '../assets/art/catalog'
import {ASPECTS} from '../editor/projectModel'
import {formatTime} from '../editor/useStudio'
import {availableLiteLayers,canLiteSwitchScene,canQuickAdd,liteSceneChoices,liteSliders,liteValueLabel,QUICK_EFFECT_IDS,type LiteSlider,type LiteExportFormat} from './lite/liteControls'
import Brand from '../theme/Brand.vue'
import Icon from '../theme/Icon.vue'
import LiveCanvas from './LiveCanvas.vue'

const props=defineProps<{
  project:Project; projectVersion:Project; assetResolver:AssetResolver; analysis:AudioAnalysis|null;
  clock:()=>{time:number;transport:TransportState}; motion:MotionMode; quality:RenderQuality;
  playing:boolean; time:number; muted:boolean; previewReady:boolean;
  storageState:'idle'|'saving'|'saved'|'error'; storageBusy:boolean; portableBusy:boolean; dirty:boolean;
  rootError:string; storageError:string; stageError:string; storageConflict:boolean;
  hasUndo:boolean; hasRedo:boolean; exportBusy:boolean;
  audioName?:string; exportFormats?: readonly LiteExportFormat[];
}>()
const emit=defineEmits<{
  ready:[boolean];error:[string];home:[];pro:[];play:[];seek:[number];beginSeek:[];finishSeek:[boolean];mute:[];motion:[MotionMode];
  undo:[];redo:[];save:[MouseEvent];download:[];retrySave:[];saveCopy:[];dismissStageError:[];title:[string];
  aspect:[number];scene:[TemplateId];addEffect:[EffectId];edit:[PropertyRef,number,boolean];cancelPreview:[];
  export:[LiteExportFormat]
}>()

const actualScene=computed(()=>props.project.layers.find(l=>l.kind==='scene'))
const hasImages=computed(()=>props.project.layers.some(l=>l.kind==='image'))
const sourceLabel=computed(()=>hasImages.value?'自定义图像':actualScene.value?.kind==='scene'?CONCEPT_THUMBNAILS[actualScene.value.templateId].title:'自由创作')
const sceneOptions=liteSceneChoices(IMPLEMENTED_TEMPLATE_IDS)
const sceneEligible=computed(()=>canLiteSwitchScene(props.project))
const busy=computed(()=>props.storageBusy||props.exportBusy)
const scenePending=ref<TemplateId|null>(null)
const scenePendingAt=ref<{id:string;revision:number}|null>(null)
function prepareScene(e:Event){
  const selected=(e.target as HTMLSelectElement).value as TemplateId
  if(!sceneEligible.value||busy.value||!sceneOptions.includes(selected)||actualScene.value?.kind!=='scene'||actualScene.value.templateId===selected){scenePending.value=null;scenePendingAt.value=null;return}
  emit('cancelPreview');scenePending.value=selected;scenePendingAt.value={id:props.project.id,revision:props.project.revision}
}
function confirmScene(){
  const pending=scenePending.value,snapshot=scenePendingAt.value
  if(!pending||!snapshot||!sceneOptions.includes(pending)||!sceneEligible.value||busy.value||props.project.id!==snapshot.id||props.project.revision!==snapshot.revision){clearScene();return}
  clearScene();emit('scene',pending)
}
function clearScene(){scenePending.value=null;scenePendingAt.value=null}
watch(()=>[props.project.id,props.project.revision],clearScene)

const options=computed(()=>availableLiteLayers(props.project,PARAMETER_REGISTRY,props.time,!!props.analysis))
const pickedLayer=ref('')
watch(()=>props.project.id,()=>{pickedLayer.value='';clearScene()},{flush:'sync'})
const currentLayer=computed(()=>options.value.find(l=>l.id===pickedLayer.value)??options.value[0])
const controls=computed(()=>currentLayer.value?liteSliders(props.project,props.projectVersion,currentLayer.value.id,PARAMETER_REGISTRY,props.time,!!props.analysis):[])
function selectLiteLayer(id:string){emit('cancelPreview');pickedLayer.value=id}
const advanced=computed(()=>props.project.tracks.length>0||props.project.audioMappings.length>0)
const easeEffects=QUICK_EFFECT_IDS.filter(id=>IMPLEMENTED_EFFECT_IDS.includes(id))
const effectsCopy:Record<(typeof QUICK_EFFECT_IDS)[number],{title:string;small:string}>={
 'fireflies':{title:'萤火微光',small:'轻盈漂浮的微光'},
 'dynamic-light':{title:'流动光影',small:'柔和的局部光照'},
}
function existingEffect(id:EffectId){return props.project.layers.find(l=>l.kind==='effect'&&l.effectId===id)}
function chooseEffect(id:EffectId){
 if(busy.value)return
 const exists=existingEffect(id)
 if(exists){if(options.value.some(l=>l.id===exists.id))selectLiteLayer(exists.id);return}
 if(!canQuickAdd(props.project,id,IMPLEMENTED_EFFECT_IDS))return
 const before=new Set(props.project.layers.map(l=>l.id));emit('cancelPreview');emit('addEffect',id)
 // Parent handles actual transaction & validates layer budget. Never assume a
 // successful command or add a phantom local layer to make the UI look active.
 void nextTick(()=>{const layer=props.project.layers.find(l=>!before.has(l.id)&&l.kind==='effect'&&l.effectId===id);if(layer)pickedLayer.value=layer.id})
}
function changeSlider(e:Event,s:LiteSlider,temporary:boolean){
  if(busy.value||!controls.value.some(c=>c.target.layerId===s.target.layerId&&c.target.key===s.target.key&&c.target.area===s.target.area)){emit('cancelPreview');return}
  const v=Number((e.target as HTMLInputElement).value)
  if(Number.isFinite(v)&&v>=s.min&&v<=s.max)emit('edit',s.target,v,temporary)
}
function chooseAspect(e:Event){
  const i=Number((e.target as HTMLSelectElement).value)
  if(Number.isInteger(i)&&ASPECTS[i]&&!busy.value){emit('cancelPreview');emit('aspect',i)}
}
const ratio=computed(()=>ASPECTS.findIndex(a=>props.project.canvas.width===a.width&&props.project.canvas.height===a.height))
const localAudioLabel=computed(()=>props.project.audioAssetId?props.audioName||props.project.assets.find(a=>a.id===props.project.audioAssetId)?.name||'本地音乐':'无音乐 · 环境动画')
const saveLabel=computed(()=>props.storageState==='error'?'保存异常':props.storageState==='saving'?'正在保存':props.dirty?'等待自动保存':props.storageState==='saved'?'已保存':'本地作品')
const formats=computed<readonly LiteExportFormat[]>(()=>props.exportFormats?.filter((f,i,all)=>all.indexOf(f)===i&&['webp','png','gif','html'].includes(f))??['png','gif'])
const currentFormat=ref<LiteExportFormat>('webp')
watch(formats,list=>{if(!list.includes(currentFormat.value))currentFormat.value=(list.includes('webp')?'webp':list.includes('gif')?'gif':list[0]) ??'png'},{immediate:true})
const exportLabels:Record<LiteExportFormat,string>={webp:'动态 WebP',png:'高清 PNG（当前帧）',gif:'动态 GIF',html:'互动音乐卡片'}
function changeFormat(e:Event){
 const f=(e.target as HTMLSelectElement).value as LiteExportFormat
 if(formats.value.includes(f))currentFormat.value=f
}
function goExport(){if(props.previewReady&&!busy.value&&formats.value.includes(currentFormat.value)){emit('cancelPreview');emit('export',currentFormat.value)}}
const titleDraft=ref(props.project.title)
watch([()=>props.project.id,()=>props.project.title],([,title])=>{titleDraft.value=title},{immediate:true})
function editTitle(){const name=titleDraft.value.trim();if(name)emit('title',name);void nextTick(()=>{titleDraft.value=props.project.title})}
function titleKey(e:KeyboardEvent){if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();editTitle();(e.currentTarget as HTMLInputElement).blur()}}
const seeking=ref(false)
function startSeek(e:PointerEvent){if(e.button===0&&!busy.value&&!seeking.value){seeking.value=true;emit('beginSeek')}}
function endSeek(cancel=false){if(seeking.value){seeking.value=false;emit('finishSeek',cancel)}}
function moveTime(e:Event){const t=Number((e.target as HTMLInputElement).value);if(Number.isFinite(t))emit('seek',Math.min(props.project.duration,Math.max(0,t)))}
onBeforeUnmount(()=>endSeek(true))
function safePro(){emit('cancelPreview');emit('pro')}
function safeHome(){emit('cancelPreview');emit('home')}
</script>

<template>
 <section class="lite-studio" tabindex="-1" aria-label="轻量创作工作室" data-testid="lite-studio" :data-project-id="project.id" :data-revision="project.revision">
  <header class="lite-topbar">
   <div class="lite-identity">
    <button type="button" class="lite-brand" aria-label="返回首页" :disabled="busy" @click="safeHome" data-testid="lite-home"><Brand compact/></button>
    <span class="lite-mode">轻量版 <span>QUICK STUDIO</span></span>
   </div>
   <div class="lite-actions">
    <span class="lite-save-label" :class="{problem:storageState==='error'}" role="status" data-testid="lite-save-status"><Icon :name="storageState==='error'?'alert':storageState==='saved'&&!dirty?'check':'lock'" size="14"/>{{saveLabel}}</span>
    <button type="button" class="mc-button mc-button--quiet mc-button--icon" aria-label="撤销" title="撤销" :disabled="!hasUndo||busy" @click="emit('undo')" data-testid="lite-undo"><Icon name="undo"/></button>
    <button type="button" class="mc-button mc-button--quiet mc-button--icon" aria-label="重做" title="重做" :disabled="!hasRedo||busy" @click="emit('redo')" data-testid="lite-redo"><Icon name="redo"/></button>
    <button type="button" class="mc-button lite-save" :disabled="storageState==='saving'||busy" @click="emit('save',$event)" data-testid="lite-save"><Icon name="file" size="16"/> <span>保存</span></button>
    <button type="button" class="mc-button lite-pro" :disabled="busy" @click="safePro" data-testid="lite-switch-pro"><Icon name="sliders" size="16"/> 专业版 <Icon name="arrow" size="15"/></button>
   </div>
  </header>
  <main class="lite-main">
   <div class="lite-heading">
    <div>
     <span class="lite-eyebrow"><i/> YOUR SONG, YOUR WORLD</span>
     <h1>让这首歌<span>，</span>有自己的画面。</h1>
     <p>看着画面，微调到你喜欢的样子，再把它带走。</p>
    </div>
    <ol class="lite-steps" aria-label="轻量创作步骤">
     <li><b><Icon name="check" size="13"/></b><span>素材</span></li>
     <li><b>2</b><span>预览</span></li>
     <li><b>3</b><span>微调</span></li>
     <li><b>4</b><span>导出</span></li>
    </ol>
   </div>
   <div v-if="stageError||storageError||rootError" class="lite-errors" aria-live="polite">
    <div v-if="stageError" class="lite-error-row" role="alert"><Icon name="alert" size="18"/><span>{{stageError}}</span><button type="button" class="mc-button mc-button--compact" @click="emit('dismissStageError')" data-testid="lite-dismiss-stage-error">关闭提示</button></div>
    <div v-if="storageError" class="lite-error-row" role="alert" data-testid="lite-storage-error"><Icon name="alert" size="18"/><span>{{storageError}}</span><button type="button" class="mc-button mc-button--compact" :disabled="storageBusy||storageState==='saving'" @click="storageConflict?emit('saveCopy'):emit('retrySave')" data-testid="lite-retry-save">{{storageConflict?'保存副本':'重试保存'}}</button></div>
    <div v-if="rootError&&rootError!==stageError&&rootError!==storageError" class="lite-error-row" role="alert"><Icon name="alert" size="18"/><span>{{rootError}}</span></div>
   </div>
   <div class="lite-grid">
    <section class="lite-work" aria-label="作品预览">
     <div class="lite-work-head">
      <div class="lite-work-info">
       <span class="lite-eyebrow">01 / NOW CREATING</span>
       <label class="mc-sr-only" for="lite-project-title">作品名称</label>
       <input id="lite-project-title" class="lite-title" v-model="titleDraft" :disabled="busy" maxlength="160" @change="editTitle" @keydown="titleKey" data-testid="lite-title"/>
       <span class="lite-track" :title="localAudioLabel"><Icon name="music" size="15"/>{{localAudioLabel}}</span>
      </div>
      <div class="lite-source"><span><i :class="{ready:previewReady}"/>{{previewReady?'实时画面':'准备图形'}}</span><small>{{sourceLabel}}</small></div>
     </div>
     <div class="lite-stage" :class="{portrait:project.canvas.height>project.canvas.width}">
      <LiveCanvas :project="projectVersion" :asset-resolver="assetResolver" :analysis="analysis" :clock="clock" :quality="quality" :motion="motion"
       label="轻量版作品实时画布" @ready="emit('ready',$event)" @error="emit('error',$event)"/>
     </div>
     <div class="lite-transport">
      <button class="lite-play" type="button" :aria-label="playing?'暂停':'播放'" :disabled="busy" @click="emit('play')" data-testid="lite-play"><Icon :name="playing?'pause':'play'" size="22"/></button>
      <div class="lite-progress">
       <input type="range" class="mc-range" min="0" :max="project.duration" step="any" :value="time" :disabled="busy" aria-label="播放进度" @pointerdown="startSeek" @pointerup="endSeek(false)" @pointercancel="endSeek(true)" @lostpointercapture="endSeek(false)" @change="endSeek(false)" @blur="endSeek(true)" @input="moveTime" data-testid="lite-seek"/>
       <div class="lite-time"><span data-testid="lite-time">{{formatTime(time)}}</span><span>{{formatTime(project.duration)}}</span></div>
      </div>
      <button type="button" class="mc-button mc-button--quiet mc-button--icon" :disabled="!project.audioAssetId||busy" :aria-label="muted?'取消静音':'静音'" :aria-pressed="muted" @click="emit('mute')" data-testid="lite-mute"><Icon :name="muted?'mute':'volume'" size="18"/></button>
     </div>
     <div class="lite-preview-foot">
      <span class="lite-analysis"><i :class="{ready:!!analysis}"/>{{analysis?'音乐响应已启用':project.audioAssetId?'尚无音乐分析':'环境动画'}}</span>
      <span class="lite-phone-save" role="status" :class="{problem:storageState==='error'}"><Icon :name="storageState==='error'?'alert':'lock'" size="12"/>{{saveLabel}}</span><label><input type="checkbox" :checked="motion==='reduced'" @change="emit('motion',($event.target as HTMLInputElement).checked?'reduced':'normal')" data-testid="lite-reduce-motion"/> 减少动态</label>
     </div>
    </section>
    <aside class="lite-sidebar" aria-label="快速调整与导出">
     <section class="lite-card">
      <div class="lite-card-heading"><span class="lite-number">01</span><div><h2>选一个画面</h2><p>保留你喜欢的视觉方向</p></div></div>
      <label v-if="sceneEligible" class="lite-field">当前模板
       <select class="mc-select" :disabled="busy" :value="scenePending??(actualScene?.kind==='scene'?actualScene.templateId:'')" @change="prepareScene" data-testid="lite-scene">
        <option v-if="actualScene?.kind==='scene'&&!sceneOptions.includes(actualScene.templateId)" :value="actualScene.templateId" disabled>当前历史模板</option>
        <option v-for="id in sceneOptions" :key="id" :value="id">{{CONCEPT_THUMBNAILS[id].title}}</option>
       </select>
      </label>
      <div v-if="scenePending" class="lite-confirm" role="status">
       <p>更换为「{{CONCEPT_THUMBNAILS[scenePending].title}}」会替换当前场景的专属参数、动画轨道或封面设置，其他图层保留，可撤销。</p>
       <div><button type="button" class="mc-button" @click="clearScene" data-testid="lite-scene-cancel">取消</button><button type="button" class="mc-button mc-button--primary" @click="confirmScene" data-testid="lite-scene-confirm">确认更换</button></div>
      </div>
      <div v-if="!sceneEligible" class="lite-current" data-testid="lite-custom-source">
       <Icon :name="hasImages?'image':'lock'" size="20"/><div><strong>{{sourceLabel}}</strong><small>{{hasImages?'你的图像会完整保留，不在此替换。':actualScene?'场景已锁定。可前往专业版解锁。':'可在专业版添加场景。'}}</small></div>
      </div>
     </section>
     <section class="lite-card">
      <div class="lite-card-heading"><span class="lite-number">02</span><div><h2>调一点动效</h2><p>真实参数，改动可撤销</p></div></div>
      <div class="lite-effects">
       <button v-for="id in easeEffects" :key="id" type="button" class="lite-effect"
        :disabled="busy||(!canQuickAdd(project,id,IMPLEMENTED_EFFECT_IDS)&&!options.some(l=>l.id===existingEffect(id)?.id))"
        @click="chooseEffect(id)" :data-testid="'lite-add-'+id">
        <Icon :name="id==='fireflies'?'spark':'wave'" size="19"/>
        <span><b>{{effectsCopy[id].title}}</b><small>{{existingEffect(id)?'已添加 · 可选中微调':effectsCopy[id].small}}</small></span>
        <Icon :name="existingEffect(id)?'check':'plus'" size="14"/>
       </button>
      </div>
      <label v-if="options.length>1" class="lite-field lite-select-layer">正在调整
       <select class="mc-select" :value="currentLayer?.id??''" :disabled="busy" @change="selectLiteLayer(($event.target as HTMLSelectElement).value)" data-testid="lite-layer-select">
        <option v-for="l in options" :key="l.id" :value="l.id">{{l.name}}</option>
       </select>
      </label>
      <p v-else-if="currentLayer" class="lite-target">正在调整 <strong>{{currentLayer.name}}</strong></p>
      <div v-if="controls.length" class="lite-sliders">
       <label v-for="s in controls" :key="s.target.area+'-'+s.target.key" class="lite-slider">
        <span><b>{{s.label}}</b><output>{{liteValueLabel(s)}}</output></span>
        <input type="range" class="mc-range" :min="s.min" :max="s.max" :step="s.step" :value="s.value" :disabled="busy" :aria-label="s.label" :data-testid="'lite-param-'+s.target.key"
         @input="changeSlider($event,s,true)" @change="changeSlider($event,s,false)" @pointercancel="emit('cancelPreview')" @keydown.esc.stop="emit('cancelPreview')"/>
       </label>
       <small v-if="motion==='reduced'" class="lite-note">已减少动态，恢复动态后可完整预览运动效果。</small>
      </div>
      <p v-else class="lite-note">当前时刻没有可直接调整的图层。添加一个动效，或去专业版继续创作。</p>
      <p v-if="advanced" class="lite-note"><Icon name="info" size="14"/> 已有关键帧和音乐映射完整保留，其专属参数在专业版编辑。</p>
     </section>
     <section class="lite-card lite-export-card">
      <div class="lite-card-heading"><span class="lite-number">03</span><div><h2>把作品带走</h2><p>选比例，导出到本地</p></div></div>
      <div class="lite-export-fields">
       <label class="lite-field">画布比例
        <select class="mc-select" :value="ratio" @change="chooseAspect" :disabled="busy" data-testid="lite-ratio">
         <option v-if="ratio===-1" :value="-1" disabled>{{project.canvas.width}}×{{project.canvas.height}}</option>
         <option v-for="(a,i) in ASPECTS" :key="a.label" :value="i">{{a.label}}</option>
        </select>
       </label>
       <label class="lite-field">导出类型
        <select class="mc-select" :value="currentFormat" @change="changeFormat" :disabled="busy" data-testid="lite-export-format">
         <option v-for="f in formats" :key="f" :value="f">{{exportLabels[f]}}</option>
        </select>
       </label>
      </div>
      <button type="button" class="mc-button mc-button--primary lite-export" :disabled="!previewReady||busy||!formats.length" @click="goExport" data-testid="lite-export"><Icon name="download" size="19"/> 导出作品 <Icon name="arrow" size="18"/></button>
      <button type="button" class="mc-button mc-button--quiet lite-backup" :disabled="portableBusy||busy" @click="emit('download')" data-testid="lite-download"><Icon name="file" size="15"/>{{portableBusy?'正在打包':'下载可编辑工程'}} </button>
      <p class="lite-note">{{currentFormat==='webp'||currentFormat==='gif'?(formats.includes('html')?'动态图片无音频；如需音乐，可另选互动音乐卡片。':'动态图片无音频。'):currentFormat==='html'?'音源默认不内嵌，需在导出时明确选择。':'静态图片使用当前帧。'}}</p>
     </section>
    </aside>
   </div>
   <footer class="lite-footer"><span><Icon name="lock" size="13"/> 本地工程 · 切换专业版保留同一作品及撤销记录</span><button type="button" class="mc-button mc-button--quiet" :disabled="busy" @click="safePro">查看完整编辑工具 <Icon name="arrow" size="15"/></button></footer>
  </main>
 </section>
</template>
<style scoped>
.lite-studio{min-height:100dvh;background:radial-gradient(ellipse at 40% 0%,#29232e77,transparent 58%),var(--mc-bg);color:var(--mc-text)}
.lite-topbar{min-height:68px;padding:12px clamp(18px,3vw,42px);border-bottom:1px solid var(--mc-line);display:flex;justify-content:space-between;align-items:center;gap:12px;max-width:1760px;margin:auto}
.lite-identity,.lite-actions{display:flex;align-items:center;gap:9px;min-width:0;flex-wrap:wrap}
.lite-brand{padding:0;border:none;background:none;display:flex;align-items:center;color:inherit}
.lite-mode{font-size:12px;font-weight:700;padding:5px 11px;margin-left:6px;border-left:1px solid var(--mc-line);color:var(--mc-accent);display:flex;align-items:center;gap:8px}
.lite-mode span{color:var(--mc-text-soft);font-size:10px;letter-spacing:.06em;font-family:var(--mc-font-mono);font-weight:500}
.lite-save-label{display:flex;gap:5px;align-items:center;color:var(--mc-text-muted);font-size:11px;padding:0 6px}
.lite-save-label.problem{color:var(--mc-danger)}
.lite-pro{border-color:var(--mc-selection-border);color:var(--mc-accent)}
.lite-main{max-width:1370px;margin:0 auto;padding:clamp(20px,3vw,35px) clamp(16px,3vw,42px) 18px}
.lite-heading{display:flex;align-items:end;justify-content:space-between;gap:22px;margin-bottom:22px}
.lite-eyebrow{font-family:var(--mc-font-mono);font-size:10px;font-weight:500;letter-spacing:.12em;color:var(--mc-text-soft);display:flex;gap:8px;align-items:center}
.lite-eyebrow i,.lite-source i,.lite-analysis i{display:inline-block;flex:none;width:7px;height:7px;background:var(--mc-accent);border-radius:50%}
.lite-heading h1{font-family:var(--mc-font-display);font-weight:600;font-size:clamp(26px,3.2vw,43px);line-height:1.28;letter-spacing:.035em;margin:7px 0 9px}
.lite-heading h1 span{color:var(--mc-accent)}
.lite-heading p{color:var(--mc-text-muted);font-size:13px;line-height:1.7}
.lite-steps{list-style:none;display:flex;align-items:center;margin:0 0 8px;padding:0;gap:8px;flex-shrink:0;color:var(--mc-text-muted);font-size:12px}
.lite-steps li{display:flex;align-items:center;gap:7px;white-space:nowrap}
.lite-steps li:not(:last-child)::after{content:'';width:18px;height:1px;display:block;background:var(--mc-line-strong)}
.lite-steps b{width:24px;height:24px;display:grid;place-items:center;border:1px solid var(--mc-line-strong);border-radius:50%;font-family:var(--mc-font-mono);font-size:12px;color:var(--mc-accent)}
.lite-steps li:first-child b{background:var(--mc-success-bg);border-color:#507763;color:var(--mc-success)}
.lite-grid{display:grid;grid-template-columns:minmax(0,1.56fr) minmax(0,1fr);gap:20px;align-items:start}
.lite-work,.lite-card{border-radius:14px;border:1px solid var(--mc-line);background:var(--mc-panel);overflow:hidden;min-width:0}
.lite-work{box-shadow:var(--mc-shadow-art)}
.lite-work-head{padding:21px 22px 16px;display:flex;align-items:start;justify-content:space-between;gap:12px;min-width:0}
.lite-work-info{min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:6px;flex:1}
.lite-title{background:none;color:var(--mc-text);border:1px solid transparent;border-radius:5px;font-size:clamp(19px,2vw,25px);padding:3px 5px;margin-left:-6px;line-height:1.2;font-weight:650;max-width:100%;width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis}
.lite-title:hover,.lite-title:focus{border-color:var(--mc-line-strong)}
.lite-track{min-width:0;width:100%;color:var(--mc-text-muted);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.lite-track .mc-icon{margin-right:6px;vertical-align:-3px}
.lite-source{display:flex;flex-direction:column;align-items:end;gap:9px;flex:none;max-width:42%;padding-top:6px}
.lite-source span{border:1px solid var(--mc-line-strong);border-radius:4px;padding:4px 7px;display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--mc-text-muted);white-space:nowrap}
.lite-source small{overflow-wrap:anywhere;color:var(--mc-text-soft);text-align:right}
.lite-source i,.lite-analysis i{background:var(--mc-text-soft)}
.lite-source i.ready,.lite-analysis i.ready{background:var(--mc-success)}
.lite-stage{height:clamp(290px,45vh,510px);min-width:0;background:#121116;display:block;padding:14px 11px;overflow:hidden;border-block:1px solid #302c36}
.lite-stage.portrait{height:clamp(340px,54vh,610px)}
.lite-transport{padding:15px 20px 8px;display:flex;align-items:center;gap:14px}
.lite-play{width:49px;height:49px;flex:none;display:grid;place-items:center;border-radius:50%;border:1px solid var(--mc-accent);background:var(--mc-accent);color:var(--mc-on-accent)}
.lite-play:enabled:hover{background:var(--mc-accent-hover)}
.lite-play:disabled{opacity:.5}
.lite-progress{min-width:0;flex:1;display:flex;flex-direction:column;gap:5px}
.lite-progress input{min-width:0;width:100%;margin:0}
.lite-time{font-size:11px;color:var(--mc-text-soft);font-family:var(--mc-font-mono);display:flex;justify-content:space-between;font-variant-numeric:tabular-nums}
.lite-preview-foot{min-height:46px;padding:8px 20px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;color:var(--mc-text-muted);font-size:11px}
.lite-analysis,.lite-preview-foot label{display:flex;align-items:center;gap:6px}
.lite-preview-foot input{accent-color:var(--mc-accent)}
.lite-phone-save{display:none}.lite-phone-save.problem{color:var(--mc-danger)}
.lite-sidebar{display:flex;flex-direction:column;gap:13px;min-width:0}
.lite-card{padding:18px 19px;display:flex;flex-direction:column;gap:12px}
.lite-card-heading{display:flex;align-items:center;gap:11px}
.lite-number{font-family:var(--mc-font-mono);font-size:12px;color:var(--mc-accent);border:1px solid #625773;border-radius:7px;display:grid;place-items:center;background:#37313f;width:35px;height:35px;flex:none}
.lite-card h2{font-size:16px;font-weight:680;line-height:1.32}
.lite-card-heading p{color:var(--mc-text-soft);font-size:11.5px;margin-top:3px}
.lite-field{display:flex;flex-direction:column;gap:6px;font-size:11px;color:var(--mc-text-muted);min-width:0}
.lite-field .mc-select{width:100%;min-width:0;font-size:13px;padding-inline:11px}
.lite-confirm{font-size:12px;line-height:1.55;color:var(--mc-warning);border:1px solid #6c583a;background:var(--mc-warning-bg);border-radius:8px;padding:11px}
.lite-confirm div{display:flex;justify-content:flex-end;gap:7px;margin-top:9px}
.lite-current{display:flex;align-items:center;gap:11px;border:1px solid var(--mc-line-strong);border-radius:8px;background:var(--mc-panel-2);padding:11px;color:var(--mc-accent)}
.lite-current div{min-width:0;display:flex;flex-direction:column;gap:4px}
.lite-current strong{font-size:13px;color:var(--mc-text);overflow-wrap:anywhere}
.lite-current small{font-size:11px;color:var(--mc-text-muted);line-height:1.5}
.lite-effects{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.lite-effect{flex:1;display:flex;align-items:center;gap:8px;padding:10px 8px;background:var(--mc-panel-2);border:1px solid var(--mc-line-strong);border-radius:8px;text-align:left;color:var(--mc-accent);min-width:0;min-height:60px}
.lite-effect>svg{flex:none}
.lite-effect span{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}
.lite-effect b{font-size:12px;line-height:1.45;font-weight:650;color:var(--mc-text)}
.lite-effect small{font-size:10px;color:var(--mc-text-soft);line-height:1.35}
.lite-effect:enabled:hover{border-color:var(--mc-selection-border);background:var(--mc-selected)}
.lite-effect:disabled{opacity:.55}
.lite-select-layer{margin-top:2px}
.lite-target{color:var(--mc-text-soft);font-size:11px;overflow-wrap:anywhere}
.lite-target strong{color:var(--mc-text-muted)}
.lite-sliders{display:flex;flex-direction:column;gap:9px}
.lite-slider{min-width:0;display:flex;flex-direction:column;gap:2px}
.lite-slider span{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--mc-text-muted);font-size:12px}
.lite-slider b{font-weight:500;overflow-wrap:anywhere}
.lite-slider output{font-size:11px;white-space:nowrap;color:var(--mc-accent);font-family:var(--mc-font-mono)}
.lite-slider input{width:100%;min-width:0;margin:0;min-height:18px}
.lite-note{font-size:11px;line-height:1.6;color:var(--mc-text-soft);overflow-wrap:anywhere}
.lite-export-card{border-color:#544964;background:linear-gradient(155deg,#29232f 0%,var(--mc-panel) 66%)}
.lite-export-fields{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:9px}
.lite-export{min-height:45px;display:flex;font-size:14px}
.lite-export>svg:last-child{margin-left:auto}
.lite-export>svg:first-child{margin-right:auto}
.lite-backup{margin-top:-4px;min-height:34px}
.lite-errors{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}
.lite-error-row{display:flex;gap:10px;align-items:center;border:1px solid #8f5553;color:var(--mc-danger);background:var(--mc-danger-bg);border-radius:8px;padding:12px;flex-wrap:wrap}
.lite-error-row span{flex:1;min-width:160px;overflow-wrap:anywhere}
.lite-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:13px 0 0;color:var(--mc-text-soft);font-size:11px}
.lite-footer span{display:flex;gap:5px;align-items:center;min-width:0}
@media(max-width:980px){.lite-grid{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)}.lite-mode span{display:none}.lite-heading{align-items:flex-start}.lite-steps{margin-top:18px;flex-wrap:wrap}.lite-main{padding-inline:18px}.lite-work-head{padding-inline:14px}.lite-card{padding:15px}.lite-effects{grid-template-columns:1fr}.lite-effect{min-height:46px}}
@media(max-width:760px){.lite-topbar{padding:10px 14px;gap:8px;align-items:flex-start}.lite-identity{flex:1}.lite-actions{justify-content:flex-end;gap:4px}.lite-save-label{display:none}.lite-phone-save{display:flex;align-items:center;gap:4px}.lite-save{min-height:36px;padding:0 8px}.lite-save span{font-size:11px}.lite-pro{min-height:36px;padding:0 8px}.lite-topbar .mc-button--icon{width:32px;min-width:32px;min-height:36px}.lite-mode{border:0;margin:0;padding:2px 0;font-size:11px}.lite-heading{display:block;margin-bottom:14px}.lite-steps{margin:15px 0 0;justify-content:space-between;gap:3px}.lite-steps li{font-size:11px;gap:4px}.lite-steps li:not(:last-child)::after{width:12px}.lite-grid{grid-template-columns:minmax(0,1fr);gap:15px}.lite-stage{height:clamp(190px,58vw,340px);padding:9px}.lite-stage.portrait{height:clamp(290px,92vw,490px)}.lite-sidebar{gap:10px}.lite-effects{grid-template-columns:repeat(2,minmax(0,1fr))}.lite-effect{min-height:53px}.lite-preview-foot{padding-inline:15px}.lite-transport{padding:12px 14px 6px}.lite-card{padding:16px}.lite-grid>*{min-width:0}.lite-source{max-width:38%}}
@media(max-width:360px){.lite-topbar{flex-wrap:wrap}.lite-identity{flex-basis:100%}.lite-actions{justify-content:space-between;width:100%}.lite-main{padding-inline:13px}.lite-steps li:not(:last-child)::after{width:7px}.lite-effects{gap:5px}.lite-effect{gap:4px;padding:8px 6px}.lite-effect>svg:first-child{width:15px!important}.lite-export-fields{grid-template-columns:1fr}.lite-source{max-width:41%}}
@media(pointer:coarse){.lite-slider input{min-height:34px}.lite-transport input{min-height:34px}.lite-topbar button{min-height:44px}.lite-preview-foot label{min-height:36px}.lite-footer button{min-height:44px}}
</style>
