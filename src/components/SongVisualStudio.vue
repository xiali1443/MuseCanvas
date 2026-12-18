<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue'
import type {DecodedAudio} from '../audio'
import type {AudioAnalysis,AudioFeatureKey,BlendMode,ParamValue} from '../contracts'
import {nameOf,decodeImageFile} from '../editor/projectModel'
import {PARAMETER_REGISTRY} from '../renderer/registry'
import {
  summarizeSong,localSongPlan,prepareSongPlan,requestSongPlan,prepareSongImage,requestSongImage,
  validateSongVisualPlan,assertSongVisualSource,discardSongRequest,
  type SongProfile,type SongVisualPlan,type PreparedSongPlanRequest,type PreparedSongImageRequest
} from '../song-ai'
import {hasCurrentPreview,pngContainsAnimation,preferredSongImageSize,SongVisualRequestGate,type SongVisualAspect,type SongImageSize,type SongVisualOperation} from './songVisualUiState'
import Icon from '../theme/Icon.vue'

const props=defineProps<{decoded:DecodedAudio;analysis:AudioAnalysis|null;aspect:SongVisualAspect;applying?:boolean;applyError?:string}>()
type ImageSource='generated'|'local'
type PreviewImage=Readonly<{file:File;width:number;height:number;url:string;source:ImageSource;generatedPrompt?:string}>
type EffectRecipe=SongVisualPlan['effects'][number]
type MappingRecipe=EffectRecipe['mappings'][number]
const emit=defineEmits<{close:[];apply:[{file:File;plan:SongVisualPlan;imageSource:ImageSource}]}>()

const dialog=ref<HTMLDialogElement|null>(null),heading=ref<HTMLElement|null>(null),planHeading=ref<HTMLElement|null>(null),imagePreview=ref<HTMLImageElement|null>(null)
const modelEndpoint=ref(''),modelName=ref(''),modelKey=ref(''),brief=ref('')
const imageEndpoint=ref(''),imageModel=ref(''),imageKey=ref(''),imageResponseFormat=ref<'b64_json'|'implicit-b64'>('b64_json'),imageSize=ref<SongImageSize>(preferredSongImageSize(props.aspect))
const profile=shallowRef<SongProfile|null>(null),profileError=ref(''),error=ref('')
const recipe=shallowRef<SongVisualPlan|null>(null),preparedPlan=shallowRef<PreparedSongPlanRequest|null>(null),preparedImage=shallowRef<PreparedSongImageRequest|null>(null)
const preview=shallowRef<PreviewImage|null>(null),previewReady=ref(false)
const busy=ref<SongVisualOperation|null>(null),submitted=ref(false)
const sourceOption=ref<'generate'|'local'>('local')
const gate=new SongVisualRequestGate()
let previousFocus:HTMLElement|null=null
let internalKeyReset=false
const canAnalyze=computed(()=>profile.value?.analysisStatus==='measured')
const checkedRecipe=computed(()=>{
  if(!recipe.value||!profile.value)return {plan:null,error:''}
  try{return {plan:validateSongVisualPlan(recipe.value,profile.value),error:''}}
  catch(e){return {plan:null,error:message(e)}}
})
const anyRequest=computed(()=>!!preparedPlan.value||!!preparedImage.value||!!busy.value)
const previewMatches=computed(()=>!!preview.value&&((sourceOption.value==='local'&&preview.value.source==='local')||(sourceOption.value==='generate'&&preview.value.source==='generated'&&preview.value.generatedPrompt===checkedRecipe.value.plan?.imagePrompt)))
const canApply=computed(()=>!!checkedRecipe.value.plan&&previewMatches.value&&previewReady.value&&!anyRequest.value&&!props.applying&&!submitted.value)
const featureNames:Record<AudioFeatureKey,string>={energy:'总能量',low:'低频',mid:'中频',high:'高频',onset:'瞬态',beatPulse:'节拍脉冲'}
const featureOptions=computed(()=>Object.entries(featureNames).filter(([id])=>id!=='beatPulse'||!!profile.value?.tempo).map(([id,label])=>({id:id as AudioFeatureKey,label})))
const blendOptions:Readonly<{value:BlendMode;label:string}[]>=[{value:'normal',label:'正常'},{value:'screen',label:'滤色'},{value:'multiply',label:'正片叠底'},{value:'add',label:'相加'}]
const step=computed(()=>!recipe.value?1:!preview.value?2:3)
const bandPower=computed(()=>profile.value?.bandPower??null)
const imageSizeOptions=[{value:'1536x1024',label:'1536 × 1024 · 横图'},{value:'1024x1024',label:'1024 × 1024 · 方图'},{value:'1024x1536',label:'1024 × 1536 · 竖图'}] as const
const textInput=(e:Event)=>(e.target as HTMLInputElement).value
const numericInput=(e:Event)=>(e.target as HTMLInputElement).valueAsNumber
function message(e:unknown){return e instanceof Error&&e.message?e.message:'暂时无法完成操作，请调整设置后重试。'}
function count(value:number|null|undefined,digits=2){return typeof value==='number'&&Number.isFinite(value)?value.toFixed(digits):'—'}
function percent(value:number|null|undefined){return typeof value==='number'&&Number.isFinite(value)?Math.round(value*100)+'%':'—'}
function timeLabel(seconds:number){
  const s=Math.max(0,Math.floor(seconds))
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
function clearKeys(){
  internalKeyReset=true
  modelKey.value='';imageKey.value=''
  internalKeyReset=false
}
function dropImage(){
  if(preview.value)URL.revokeObjectURL(preview.value.url)
  preview.value=null;previewReady.value=false
}
function clearPrepared(){
  if(preparedPlan.value)discardSongRequest(preparedPlan.value)
  if(preparedImage.value)discardSongRequest(preparedImage.value)
  preparedPlan.value=null;preparedImage.value=null
}
function cancelRequest(){
  gate.cancel();busy.value=null;clearPrepared();clearKeys()
}
function resetRecipe(){
  cancelRequest();recipe.value=null;dropImage();sourceOption.value='local';error.value=''
}
function refreshProfile(){
  resetRecipe()
  profile.value=null;profileError.value=''
  try{profile.value=summarizeSong(props.decoded,props.analysis)}
  catch(e){profileError.value=message(e)}
  imageSize.value=preferredSongImageSize(props.aspect)
}
function close(){
  if(props.applying||submitted.value)return
  resetRecipe();dialog.value?.close();emit('close')
}
function presentPlan(plan:SongVisualPlan){
  if(!profile.value)throw Error('音乐特征已变化，请重新分析。')
  const actual=validateSongVisualPlan(plan,profile.value)
  recipe.value=actual;dropImage()
  sourceOption.value=actual.source==='model'?'generate':'local'
  error.value=''
  void nextTick(()=>planHeading.value?.focus())
}
function chooseLocal(){
  if(!profile.value||!canAnalyze.value||props.applying)return
  resetRecipe()
  try{presentPlan(localSongPlan(profile.value,props.aspect))}
  catch(e){error.value=message(e)}
}
function preparePlan(){
  if(!profile.value||!canAnalyze.value||props.applying)return
  // A new attempt invalidates previous prepared network intent. Capture key before clearing it.
  const key=modelKey.value
  resetRecipe()
  try{
    preparedPlan.value=prepareSongPlan({profile:profile.value,brief:brief.value.trim()||undefined,aspect:props.aspect},
      {endpoint:modelEndpoint.value.trim(),model:modelName.value.trim(),apiKey:key||undefined})
  }catch(e){error.value=message(e)}
}
async function sendPlan(){
  const request=preparedPlan.value
  if(!request||busy.value||props.applying)return
  preparedPlan.value=null
  const ticket=gate.start('plan');busy.value='plan';error.value=''
  try{
    const result=await requestSongPlan(request,{approved:true,signal:ticket.signal})
    if(gate.isCurrent(ticket))presentPlan(result)
  }catch(e){if(gate.isCurrent(ticket))error.value=message(e)}
  finally{if(gate.finish(ticket))busy.value=null}
}
function resetPendingImage(){
  if(preparedImage.value||busy.value==='image'||busy.value==='local-image')cancelRequest()
}
function changeSource(value:'generate'|'local'){
  if(sourceOption.value===value)return
  resetPendingImage();error.value='';sourceOption.value=value
}
function patchRecipe(patch:Partial<SongVisualPlan>){
  if(!recipe.value||props.applying)return
  resetPendingImage();error.value=''
  recipe.value={...recipe.value,...patch}
}
function updateEffect(index:number,patch:Partial<EffectRecipe>){
  if(!recipe.value)return
  patchRecipe({effects:recipe.value.effects.map((entry,i)=>i===index?{...entry,...patch}:entry)})
}
function setParam(index:number,key:string,value:ParamValue){
  const effect=recipe.value?.effects[index]
  if(!effect)return
  updateEffect(index,{params:{...effect.params,[key]:value}})
}
function setMapping(index:number,mappingIndex:number,patch:Partial<MappingRecipe>){
  const effect=recipe.value?.effects[index]
  if(!effect)return
  updateEffect(index,{mappings:effect.mappings.map((m,i)=>i===mappingIndex?{...m,...patch}:m)})
}
function removeEffect(index:number){
  if(!recipe.value||recipe.value.effects.length<=1)return
  patchRecipe({effects:recipe.value.effects.filter((_,i)=>i!==index)})
}
function prepareImage(){
  if(!checkedRecipe.value.plan||checkedRecipe.value.plan.source!=='model'||props.applying)return
  const key=imageKey.value
  cancelRequest();error.value=''
  try{
    preparedImage.value=prepareSongImage(checkedRecipe.value.plan,
      {endpoint:imageEndpoint.value.trim(),model:imageModel.value.trim(),apiKey:key||undefined,imageResponseFormat:imageResponseFormat.value},imageSize.value)
  }catch(e){error.value=message(e)}
}
function showImage(file:File,width:number,height:number,source:ImageSource,generatedPrompt?:string){
  const url=URL.createObjectURL(file)
  dropImage()
  preview.value={file,width,height,url,source,...(generatedPrompt?{generatedPrompt}:{})}
  void nextTick(()=>imagePreview.value?.focus())
}
async function sendImage(){
  const request=preparedImage.value
  if(!request||busy.value||props.applying)return
  preparedImage.value=null
  const prompt=checkedRecipe.value.plan?.imagePrompt
  if(!prompt){discardSongRequest(request);return}
  const ticket=gate.start('image');busy.value='image';error.value=''
  try{
    const result=await requestSongImage(request,{approved:true,signal:ticket.signal})
    if(gate.isCurrent(ticket))showImage(result.file,result.width,result.height,'generated',prompt)
  }catch(e){if(gate.isCurrent(ticket))error.value=message(e)}
  finally{if(gate.finish(ticket))busy.value=null}
}
async function localUpload(e:Event){
  const target=e.target as HTMLInputElement,file=target.files?.[0]
  target.value=''
  if(!file||!recipe.value||props.applying)return
  cancelRequest()
  const ticket=gate.start('local-image');busy.value='local-image';error.value=''
  try{
    // Same native preflight and decode as the editor. No network and no generated label.
    const {asset,blob}=await decodeImageFile(file)
    if(!gate.isCurrent(ticket))return
    if(asset.mime==='image/png'&&pngContainsAnimation(new Uint8Array(await blob.arrayBuffer())))throw Error('请选择静态PNG底图；不支持动画PNG（APNG）。')
    if(gate.isCurrent(ticket)){
      if(!asset.width||!asset.height)throw Error('无法取得真实图片尺寸。')
      showImage(new File([blob],asset.name,{type:asset.mime}),asset.width,asset.height,'local')
    }
  }catch(e){if(gate.isCurrent(ticket))error.value=message(e)}
  finally{if(gate.finish(ticket))busy.value=null}
}
function onImageLoaded(e:Event){
  const target=e.currentTarget as HTMLImageElement
  if(hasCurrentPreview(preview.value?.url,target.currentSrc||target.src))previewReady.value=target.naturalWidth>0&&target.naturalHeight>0
}
function onImageError(e:Event){
  const target=e.currentTarget as HTMLImageElement
  if(hasCurrentPreview(preview.value?.url,target.currentSrc||target.src)){previewReady.value=false;error.value='暂时无法显示此图片，请重新选择。'}
}
function apply(){
  if(!canApply.value||!checkedRecipe.value.plan||!preview.value)return
  const plan=checkedRecipe.value.plan,art=preview.value
  try{assertSongVisualSource(plan,props.decoded,props.analysis)}catch(e){error.value=message(e);return}
  submitted.value=true;cancelRequest()
  emit('apply',{file:art.file,plan,imageSource:art.source})
}
watch(()=>props.applying,active=>{if(!active)submitted.value=false})
watch(()=>props.applyError,value=>{if(value)submitted.value=false})
watch(()=>[props.decoded,props.analysis,props.aspect],refreshProfile,{immediate:true,flush:'sync'})
watch(brief,()=>{if(recipe.value||preparedPlan.value||busy.value==='plan')resetRecipe()},{flush:'sync'})
watch([modelEndpoint,modelName],()=>{if(preparedPlan.value||busy.value==='plan')cancelRequest()},{flush:'sync'})
watch([imageEndpoint,imageModel,imageResponseFormat],()=>{if(preparedImage.value||busy.value==='image')cancelRequest()},{flush:'sync'})
watch(modelKey,value=>{if(!internalKeyReset&&value&&(preparedPlan.value||busy.value==='plan')){const next=value;cancelRequest();internalKeyReset=true;modelKey.value=next;internalKeyReset=false}},{flush:'sync'})
watch(imageKey,value=>{if(!internalKeyReset&&value&&(preparedImage.value||busy.value==='image')){const next=value;cancelRequest();internalKeyReset=true;imageKey.value=next;internalKeyReset=false}},{flush:'sync'})
watch(imageSize,resetPendingImage,{flush:'sync'})
onMounted(async()=>{
  previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null
  await nextTick();dialog.value?.showModal();heading.value?.focus()
})
onBeforeUnmount(()=>{
  cancelRequest();dropImage();dialog.value?.close()
  const restore=previousFocus
  void nextTick(()=>{if(restore?.isConnected)restore.focus({preventScroll:true})})
})
</script>

<template>
 <Teleport to="body">
  <dialog ref="dialog" class="song-visual-dialog" data-testid="song-visual-dialog" aria-labelledby="song-visual-heading" @cancel.prevent="close">
   <header class="sv-header">
    <div class="sv-heading">
     <div class="sv-kicker"><Icon name="spark" size="15"/> AURORA ATELIER / SOUND TO IMAGE</div>
     <h2 id="song-visual-heading" ref="heading" tabindex="-1">让音乐，长出它的画面。</h2>
     <p>从真实声音特征出发，生成专属视觉方案和静态底图，再用可编辑的动态特效回应音乐。</p>
    </div>
    <button type="button" class="mc-button mc-button--quiet sv-close" aria-label="关闭音乐视觉创作" :disabled="applying" @click="close" data-testid="song-visual-close"><Icon name="close" size="19"/></button>
   </header>
   <ol class="sv-steps" aria-label="创作进度">
    <li :class="{active:step===1,done:step>1}" :aria-current="step===1?'step':undefined"><span>01</span><div><strong>声音证据</strong><small>本地真实分析</small></div></li>
    <li :class="{active:step===2,done:step>2}" :aria-current="step===2?'step':undefined"><span>02</span><div><strong>视觉方案</strong><small>可控、可编辑</small></div></li>
    <li :class="{active:step===3}" :aria-current="step===3?'step':undefined"><span>03</span><div><strong>画面素材</strong><small>生成或本地图</small></div></li>
   </ol>
   <div class="sv-scroll">
    <div v-if="!recipe" class="sv-grid">
     <section class="sv-panel sv-profile" data-testid="song-visual-profile">
      <div class="sv-section-heading"><div><p class="sv-kicker">01 / LOCAL DSP</p><h3>这首歌的声音指纹</h3></div><span class="sv-badge" :class="{warning:!canAnalyze}">{{canAnalyze?'已测量':'分析未完成'}}</span></div>
      <p class="sv-note">PCM 在本地解码，以下数值来自实际声音。不会默认上传音频原件、文件名、歌词或工程素材。</p>
      <div v-if="profile" class="sv-profile-body">
       <div class="sv-metrics">
        <div><small>时长</small><strong>{{timeLabel(profile.durationSec)}}</strong><span>{{profile.sampleRate/1000}} kHz · {{profile.channels}} 声道</span></div>
        <div><small>节拍估计</small><strong>{{profile.tempo?Math.round(profile.tempo.bpm)+' BPM':'不确定'}}</strong><span>{{profile.tempo?'可信度 '+percent(profile.tempo.confidence):'不猜测节奏'}}</span></div>
        <div><small>实际 RMS / 峰值</small><strong>{{count(profile.rms,3)}} / {{count(profile.peak,3)}}</strong><span>{{profile.silent?'静音或接近静音':'PCM 振幅测量'}}</span></div>
        <div><small>高能片段</small><strong>{{profile.highEnergyCandidates?.length??'—'}}</strong><span>候选区间 · 非副歌识别</span></div>
       </div>
       <div class="sv-data-card">
        <div class="sv-caption"><span>频段功率分布</span><span>LOW / MID / HIGH</span></div>
        <template v-if="bandPower">
         <div class="sv-band" role="img" :aria-label="'低频 '+percent(bandPower.low)+' 中频 '+percent(bandPower.mid)+' 高频 '+percent(bandPower.high)">
          <i :style="{flexGrow:bandPower.low}" class="sv-low"></i><i :style="{flexGrow:bandPower.mid}" class="sv-mid"></i><i :style="{flexGrow:bandPower.high}" class="sv-high"></i>
         </div>
         <div class="sv-band-label"><span><i class="sv-low"></i>低频 {{percent(bandPower.low)}}</span><span><i class="sv-mid"></i>中频 {{percent(bandPower.mid)}}</span><span><i class="sv-high"></i>高频 {{percent(bandPower.high)}}</span></div>
        </template>
        <p v-else class="sv-note">无可用频段统计。</p>
       </div>
       <div class="sv-data-card">
        <div class="sv-caption"><span>沿时间的实际 RMS</span><span>音量随时间变化</span></div>
        <div class="sv-energy" role="img" aria-label="按时间段测量的 PCM RMS 音量">
         <span v-for="(segment,index) in profile.segments" :key="index" :title="timeLabel(segment.startSec)+' – '+timeLabel(segment.endSec)+' · RMS '+count(segment.rms,3)"><i :style="{height:Math.min(100,Math.max(0,segment.rms*100))+'%'}"></i></span>
        </div>
        <div class="sv-caption sv-axes"><span>0:00</span><span>{{timeLabel(profile.durationSec)}}</span></div>
       </div>
       <p v-if="!canAnalyze" class="sv-inline-warning">当前只显示可测量的基础 PCM 数值。请返回并完成音乐分析后再创建音乐响应作品。</p>
      </div>
      <p v-if="profileError" role="alert" class="sv-error">{{profileError}}</p>
      <aside class="sv-local-note"><Icon name="lock" size="17"/><div><strong>音频不离开浏览器</strong><p>只有您单独确认的数值摘要与手动填写的描述才会发往所选文本服务；它不直接听原始歌曲。</p></div></aside>
     </section>

     <section class="sv-panel sv-entry">
      <div class="sv-section-heading"><div><p class="sv-kicker">02 / ART DIRECTION</p><h3>选择创作方式</h3></div><span class="sv-badge">自主配置</span></div>
      <div class="sv-option">
       <div class="sv-option-label"><Icon name="spark" size="19"/><div><strong>真实模型 · 专属视觉</strong><small>自行配置 · 两次独立确认 · 可能付费</small></div></div>
       <label class="sv-field">想要的意象 / 歌名（选填）<textarea v-model="brief" data-testid="song-visual-brief" maxlength="300" rows="3" placeholder="例如：雨后的深夜公路，像一段旧电影；也可自己填写歌名。"/></label>
       <p class="sv-note sv-brief-note">这是您主动提供的文字，不会从本地文件名或歌词自动提取。它只在确认文本请求后发送。</p>
       <label class="sv-field">文本模型完整接口地址<input v-model="modelEndpoint" class="mc-input" type="text" inputmode="url" spellcheck="false" autocomplete="off" data-testid="song-visual-model-endpoint" placeholder="https://…/chat/completions"/></label>
       <label class="sv-field">文本模型名称<input v-model="modelName" class="mc-input" autocomplete="off" spellcheck="false" data-testid="song-visual-model-name" placeholder="由你指定"/></label>
       <label class="sv-field">临时 API 密钥（若服务要求）<input v-model="modelKey" class="mc-input" type="password" autocomplete="new-password" data-testid="song-visual-model-key" placeholder="当前请求使用，不保存"/></label>
       <p class="sv-note">兼容 Chat Completions JSON 结构化响应。需要允许浏览器 CORS；没有默认模型、服务或 API 密钥。</p>
       <button type="button" class="mc-button mc-button--primary sv-wide" :disabled="!canAnalyze||!modelEndpoint.trim()||!modelName.trim()||!!busy" @click="preparePlan" data-testid="song-visual-prepare-plan">预览本次模型请求 <Icon name="arrow" size="15"/></button>
       <section v-if="preparedPlan" data-testid="song-visual-plan-request" class="sv-approval" aria-label="确认真实模型请求">
        <strong>确认文本请求（第 1 次）</strong><p>{{preparedPlan.notice}}</p>
        <dl><dt>目的地</dt><dd>{{preparedPlan.destination}}</dd><dt>模型</dt><dd>{{preparedPlan.model}}</dd></dl>
        <p>服务商可能保留请求内容并计费。确认后仅发送这一次；取消等待不保证服务商未处理或计费，不会自动重试。</p>
        <details open><summary>本次实际发送的完整 JSON</summary><pre data-testid="song-visual-plan-payload">{{preparedPlan.body}}</pre></details>
        <div class="sv-actions"><button type="button" class="mc-button" @click="cancelRequest" data-testid="song-visual-cancel-request">取消</button><button type="button" class="mc-button mc-button--primary" @click="sendPlan" data-testid="song-visual-confirm-plan">确认发送这一次</button></div>
       </section>
      </div>
      <div class="sv-option sv-option-local">
       <div class="sv-option-label"><Icon name="image" size="19"/><div><strong>本地规则 · 自有图片</strong><small>免费离线 · 不调用模型、不生成图片</small></div></div>
       <p class="sv-note">根据已测量的声学特征选择本地动态参数和映射，您自己提供底图，或关闭此窗口继续使用默认模板。</p>
       <button type="button" class="mc-button sv-wide" :disabled="!canAnalyze||!!busy" @click="chooseLocal" data-testid="song-visual-local-plan">查看本地视觉方案 <Icon name="right" size="15"/></button>
      </div>
     </section>
    </div>

    <div v-else class="sv-grid sv-working">
     <section class="sv-panel sv-recipe" data-testid="song-visual-recipe">
      <div class="sv-section-heading"><div><p class="sv-kicker">02 / ART DIRECTION</p><h3 ref="planHeading" tabindex="-1">你的视觉方案</h3></div><span class="sv-badge" data-testid="song-visual-plan-source">{{recipe.source==='model'?'模型返回':'本地规则'}}</span></div>
      <p class="sv-note">这是可编辑的方案，不是最终动态画面。确认应用后，各层和音乐响应都会在编辑器中保留真实可编辑属性。</p>
      <div class="sv-profile-mini"><Icon name="music" size="15"/><span>{{profile?timeLabel(profile.durationSec):'—'}} · {{profile?.tempo?Math.round(profile.tempo.bpm)+' BPM':'节拍不确定'}} · {{aspect}} 画布</span><button type="button" class="mc-button mc-button--quiet" @click="resetRecipe" :disabled="applying" data-testid="song-visual-reset-plan">重选方案</button></div>
      <label class="sv-field">作品名称<input class="mc-input" :value="recipe.title" maxlength="60" @input="patchRecipe({title:textInput($event)})" data-testid="song-visual-title"/></label>
      <label class="sv-field">视觉构想<textarea :value="recipe.description" maxlength="300" rows="3" @input="patchRecipe({description:textInput($event)})" data-testid="song-visual-description"/></label>
      <label class="sv-field">静态底图提示词（可编辑）<textarea :value="recipe.imagePrompt" maxlength="1600" rows="4" @input="patchRecipe({imagePrompt:textInput($event)})" data-testid="song-visual-image-prompt"/></label>
      <div class="sv-two">
       <label class="sv-field">画布底色<input type="color" :value="recipe.background" @input="patchRecipe({background:textInput($event)})" data-testid="song-visual-background"/></label>
       <label class="sv-field">图片适配<select class="mc-select" :value="recipe.fit" @change="patchRecipe({fit:textInput($event) as 'contain'|'cover'})" data-testid="song-visual-fit"><option value="contain">完整显示 · contain</option><option value="cover">铺满画布 · cover</option></select></label>
      </div>
      <div class="sv-section-heading sv-effects-heading"><div><p class="sv-kicker">MOTION / AUDIO MAPPING</p><h4>动态层 · {{recipe.effects.length}} 层</h4></div><span class="sv-note">参数可编辑</span></div>
      <article v-for="(effect,i) in recipe.effects" :key="effect.effectId+'-'+i" class="sv-effect" :data-testid="'song-visual-effect-'+i">
       <header><div><span class="sv-kicker">LAYER {{String(i+1).padStart(2,'0')}}</span><h4>{{nameOf[effect.effectId]??effect.effectId}}</h4></div><button type="button" class="mc-button mc-button--quiet" :disabled="recipe.effects.length<=1||applying" @click="removeEffect(i)" :aria-label="'移除'+(nameOf[effect.effectId]??effect.effectId)">移除</button></header>
       <div class="sv-effect-basic">
        <label class="sv-field">透明度 · {{percent(effect.opacity)}}<input type="range" min=".15" max="1" step=".01" :value="effect.opacity" @input="updateEffect(i,{opacity:numericInput($event)})" :data-testid="'song-visual-effect-opacity-'+i"/></label>
        <label class="sv-field">混合<select :value="effect.blendMode" @change="updateEffect(i,{blendMode:textInput($event) as BlendMode})" class="mc-select" :data-testid="'song-visual-effect-blend-'+i"><option v-for="blend in blendOptions" :value="blend.value" :key="blend.value">{{blend.label}}</option></select></label>
       </div>
       <details class="sv-effect-details">
        <summary>细调参数与音乐映射 <span>展开</span></summary>
        <div class="sv-parameters">
         <label v-for="(d,key) in PARAMETER_REGISTRY[effect.effectId]" :key="key" class="sv-field sv-parameter">
          {{d.label}}
          <input v-if="d.kind==='number'" class="mc-input" type="number" :min="d.min" :max="d.max" :step="d.step" :value="effect.params[key]??d.default" @change="setParam(i,key,numericInput($event))" :data-testid="'song-visual-param-'+i+'-'+key"/>
          <input v-else-if="d.kind==='color'" type="color" :value="effect.params[key]??d.default" @input="setParam(i,key,textInput($event))" :data-testid="'song-visual-param-'+i+'-'+key"/>
          <input v-else-if="d.kind==='boolean'" type="checkbox" :checked="Boolean(effect.params[key]??d.default)" @change="setParam(i,key,($event.target as HTMLInputElement).checked)" :data-testid="'song-visual-param-'+i+'-'+key"/>
          <select v-else class="mc-select" :value="effect.params[key]??d.default" @change="setParam(i,key,textInput($event))" :data-testid="'song-visual-param-'+i+'-'+key"><option v-for="o in d.options" :key="o" :value="o">{{o}}</option></select>
         </label>
        </div>
        <p class="sv-note" v-if="!effect.mappings.length">本层没有额外音频映射，可在编辑器内继续添加。</p>
        <div v-for="(mapping,mi) in effect.mappings" :key="mapping.key" class="sv-mapping">
         <strong>{{PARAMETER_REGISTRY[effect.effectId][mapping.key]?.label??mapping.key}} ← 音乐</strong>
         <label class="sv-field">真实声音特征<select class="mc-select" :value="mapping.feature" @change="setMapping(i,mi,{feature:textInput($event) as AudioFeatureKey})" :data-testid="'song-visual-mapping-feature-'+i+'-'+mi"><option v-for="feature in featureOptions" :value="feature.id" :key="feature.id">{{feature.label}}</option></select></label>
         <label class="sv-field">映射幅度 · {{count(mapping.amount)}}<input type="range" min=".05" max=".6" step=".01" :value="mapping.amount" @input="setMapping(i,mi,{amount:numericInput($event)})" :data-testid="'song-visual-mapping-amount-'+i+'-'+mi"/></label>
         <label class="sv-field">叠加方式<select class="mc-select" :value="mapping.mode" @change="setMapping(i,mi,{mode:textInput($event) as 'add'|'multiply'})"><option value="add">相加</option><option value="multiply">相乘</option></select></label>
        </div>
       </details>
      </article>
      <p v-if="checkedRecipe.error" class="sv-error" role="alert" data-testid="song-visual-recipe-error">方案需要调整：{{checkedRecipe.error}}</p>
     </section>

     <section class="sv-panel sv-image">
      <div class="sv-section-heading"><div><p class="sv-kicker">03 / ORIGINAL ARTWORK</p><h3>选择这件作品的底图</h3></div><span class="sv-badge">{{preview?'已解码':'等待图片'}}</span></div>
      <div class="sv-source-options" role="group" aria-label="底图来源">
       <button v-if="recipe.source==='model'" type="button" class="mc-button" :class="{'mc-button--primary':sourceOption==='generate'}" :aria-pressed="sourceOption==='generate'" @click="changeSource('generate')" :disabled="applying" data-testid="song-visual-use-generation"><Icon name="spark" size="15"/>生成专属图片</button>
       <button type="button" class="mc-button" :class="{'mc-button--primary':sourceOption==='local'}" :aria-pressed="sourceOption==='local'" @click="changeSource('local')" :disabled="applying" data-testid="song-visual-use-local"><Icon name="image" size="15"/>使用自己的图片</button>
      </div>
      <div v-if="sourceOption==='generate'&&recipe.source==='model'" class="sv-option sv-image-config">
       <p class="sv-note">生图是新的独立请求。只发送已确认的底图提示词、指定模型和尺寸；不重复发送音乐摘要、音频或原图。需兼容返回 base64 静态图片的接口。</p>
       <label class="sv-field">生图服务完整接口地址<input v-model="imageEndpoint" class="mc-input" type="text" inputmode="url" autocomplete="off" spellcheck="false" data-testid="song-visual-image-endpoint" placeholder="https://…/images/generations"/></label>
       <label class="sv-field">生图模型<input v-model="imageModel" class="mc-input" autocomplete="off" spellcheck="false" data-testid="song-visual-image-model" placeholder="由你指定"/></label>
       <label class="sv-field">临时生图 API 密钥（若服务要求）<input v-model="imageKey" class="mc-input" type="password" autocomplete="new-password" data-testid="song-visual-image-key" placeholder="当前请求使用，不保存"/></label>
       <label class="sv-field">请求静态图片尺寸<select class="mc-select" v-model="imageSize" data-testid="song-visual-image-size"><option v-for="option in imageSizeOptions" :key="option.value" :value="option.value">{{option.label}}</option></select></label>
       <label class="sv-field">Base64 返回协议<select class="mc-select" v-model="imageResponseFormat" data-testid="song-visual-image-response-format"><option value="b64_json">显式 response_format: b64_json</option><option value="implicit-b64">服务默认返回 base64（省略字段）</option></select></label>
       <button type="button" class="mc-button mc-button--primary sv-wide" :disabled="!checkedRecipe.plan||!imageEndpoint.trim()||!imageModel.trim()||!!busy||applying" @click="prepareImage" data-testid="song-visual-prepare-image">预览本次生图请求 <Icon name="arrow" size="15"/></button>
       <section v-if="preparedImage" class="sv-approval" data-testid="song-visual-image-request" aria-label="确认真实生图请求">
        <strong>确认生图请求（第 2 次）</strong><p>{{preparedImage.notice}}</p>
        <dl><dt>目的地</dt><dd>{{preparedImage.destination}}</dd><dt>模型</dt><dd>{{preparedImage.model}}</dd></dl>
        <p>服务商可能计费或保存提示词，将只生成一张静态图片；本次确认不授权未来请求；取消等待不保证服务商未处理或计费。</p>
        <details open><summary>本次实际发送的完整 JSON</summary><pre data-testid="song-visual-image-payload">{{preparedImage.body}}</pre></details>
        <div class="sv-actions"><button type="button" class="mc-button" @click="cancelRequest" data-testid="song-visual-cancel-request">取消</button><button type="button" class="mc-button mc-button--primary" @click="sendImage" data-testid="song-visual-confirm-image">确认生成这一次</button></div>
       </section>
      </div>
      <div v-else class="sv-option sv-option-local">
       <p class="sv-note">{{recipe.source==='local-preset'?'这是一份离线规则方案，不会调用外部模型或生图。请选择自己的静态 PNG、JPEG 或 WebP 底图。':'保留当前模型返回的视觉方案，选择自己已有的本地静态图片。不需要发送生图请求。'}}</p>
       <label class="sv-upload" :class="{disabled:!!busy||applying}"><input type="file" accept="image/png,image/jpeg,image/webp" class="mc-sr-only" data-testid="song-visual-local-upload" :disabled="!!busy||applying" @change="localUpload"/><Icon name="image" size="24"/><strong>选择本地底图</strong><small>本地真实解码 · 不上传</small></label>
      </div>
      <div class="sv-picture" :class="{populated:!!preview}">
       <template v-if="preview"><img ref="imagePreview" tabindex="-1" :key="preview.url" :src="preview.url" alt="当前真实静态底图预览" data-testid="song-visual-preview" @load="onImageLoaded" @error="onImageError"/></template>
       <div v-else class="sv-empty-picture"><Icon name="image" size="35"/><strong>从一张底图开始</strong><span>这里仅显示真实生成或真实选择的素材。</span></div>
      </div>
      <div v-if="preview" class="sv-image-meta"><div><strong data-testid="song-visual-image-source">{{preview.source==='generated'?'模型服务返回的真实静态图片':'用户选择的本地图片'}}</strong><small>{{preview.width}} × {{preview.height}} · {{Math.max(.01,preview.file.size/1024/1024).toFixed(2)}} MB</small></div><button type="button" class="mc-button mc-button--quiet" :disabled="!!busy||applying" @click="dropImage">移除</button></div>
      <p v-if="preview&&!previewMatches" role="status" class="sv-inline-warning">当前底图与新选择或修改后的提示词不匹配。已有图片仍保留；请恢复原选择或生成 / 选择新图后应用。</p>
      <aside class="sv-local-note"><Icon name="spark" size="17"/><div><strong>动态由真实渲染器完成</strong><p>底图不是 AI 视频。应用后特效和音乐响应将成为独立编辑层，可调整、撤销、导出。</p></div></aside>
     </section>
    </div>
   </div>
   <footer class="sv-footer">
    <div class="sv-footer-info">
     <p v-if="busy" role="status" data-testid="song-visual-busy"><span class="sv-progress-dot"></span>{{busy==='plan'?'等待模型返回…':busy==='image'?'等待真实图片…':'正在本地解码图片…'}}</p>
     <p v-else-if="applying" role="status">正在创建本地可编辑工程…</p>
     <p v-else-if="error||applyError" class="sv-footer-error" role="alert" data-testid="song-visual-error">{{error||applyError}}</p>
     <p v-else-if="canApply"><Icon name="check" size="15"/>底图与方案均已准备好，可以开始编辑。</p>
     <p v-else><Icon name="lock" size="15"/>未应用前不会改变现有工程。只有明确确认才发送外部请求。</p>
    </div>
    <div class="sv-actions">
     <button v-if="busy" type="button" class="mc-button" @click="cancelRequest" data-testid="song-visual-cancel-request">取消等待</button>
     <button type="button" class="mc-button" :disabled="applying" @click="close">返回默认创作</button>
     <button type="button" class="mc-button mc-button--primary" :disabled="!canApply" @click="apply" data-testid="song-visual-apply">创建我的动态作品 <Icon name="arrow" size="16"/></button>
    </div>
   </footer>
  </dialog>
 </Teleport>
</template>

<style scoped>
.song-visual-dialog{width:min(1160px,calc(100vw - 40px));max-width:calc(100vw - 40px);max-height:calc(100dvh - 52px);margin:auto;padding:0;border:1px solid var(--mc-line-strong,#524c5e);border-radius:18px;background:var(--mc-bg,#18171b);color:var(--mc-text,#f2eeee);box-shadow:var(--mc-shadow-dialog,0 20px 80px #0009);font-family:var(--mc-font-ui,system-ui,sans-serif);overflow:hidden;overscroll-behavior:contain}
.song-visual-dialog[open]{display:flex;flex-direction:column}
.song-visual-dialog::backdrop{background:var(--mc-overlay,#08090bc0)}
.song-visual-dialog *,.song-visual-dialog *::before,.song-visual-dialog *::after{box-sizing:border-box}
.song-visual-dialog :focus-visible{outline:2px solid var(--mc-focus,#e3d3ff);outline-offset:3px}
.sv-header{padding:24px 30px 16px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex:none}
.sv-heading{min-width:0}.sv-kicker{font:11px/1.45 var(--mc-font-mono,monospace);letter-spacing:.11em;text-transform:uppercase;color:var(--mc-text-soft,#a49aa9);margin:0;display:flex;align-items:center;gap:7px}
.sv-heading h2{font-family:var(--mc-font-display,serif);font-weight:500;font-size:clamp(25px,3vw,38px);line-height:1.28;margin:8px 0 6px;letter-spacing:.01em}
.sv-heading p,.sv-note,.sv-footer-info,.sv-approval p,.sv-local-note p{color:var(--mc-text-muted,#bfb9c4);font-size:12px;line-height:1.66;margin:6px 0;overflow-wrap:anywhere}
.sv-close{flex:none}
.sv-steps{list-style:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:0 30px 14px;margin:0;gap:8px;flex:none;border-bottom:1px solid var(--mc-line,#39343e)}
.sv-steps li{display:flex;min-width:0;align-items:center;gap:8px;border-top:2px solid var(--mc-line-strong,#524c5e);padding:10px 5px 2px;color:var(--mc-text-soft,#a49aa9)}
.sv-steps li>span{display:grid;place-items:center;border:1px solid var(--mc-line-strong,#524c5e);border-radius:50%;width:30px;height:30px;flex:none;font:12px var(--mc-font-mono,monospace)}
.sv-steps li.active{border-color:var(--mc-accent,#c4b5dd);color:var(--mc-text,#f2eeee)}
.sv-steps li.active>span{color:var(--mc-on-accent,#28222f);background:var(--mc-accent,#c4b5dd);border-color:var(--mc-accent,#c4b5dd)}
.sv-steps li.done{border-color:var(--mc-success,#b6dfc6)}
.sv-steps li.done>span{color:var(--mc-success,#b6dfc6);border-color:var(--mc-success,#b6dfc6)}
.sv-steps li div{min-width:0}.sv-steps li strong,.sv-steps li small{display:block;line-height:1.35}.sv-steps li strong{font-size:13px;color:inherit}.sv-steps li small{font-size:11px;margin-top:4px}
.sv-scroll{overflow:auto;min-height:0;flex:1;scrollbar-gutter:stable}
.sv-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);min-height:320px}
.sv-grid.sv-working{grid-template-columns:minmax(0,1.08fr) minmax(0,1fr)}
.sv-panel{min-width:0;padding:24px 30px 28px}.sv-panel+ .sv-panel{border-left:1px solid var(--mc-line,#39343e)}
.sv-section-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:12px}.sv-section-heading h3,.sv-section-heading h4{font-weight:550;font-size:19px;line-height:1.35;margin:5px 0 0}.sv-section-heading h4{font-size:15px}
.sv-badge{flex:none;border:1px solid var(--mc-line-strong,#524c5e);border-radius:20px;padding:4px 9px;color:var(--mc-success,#b6dfc6);font-size:11px;line-height:1.35;margin-top:3px}.sv-badge.warning{color:var(--mc-warning,#eacd9d)}
.sv-profile-body{display:grid;gap:12px;margin-top:16px}
.sv-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.sv-metrics>div,.sv-data-card{min-width:0;background:var(--mc-panel,#1e1d22);padding:14px 12px;border:1px solid var(--mc-line,#39343e);border-radius:10px}
.sv-metrics>div{display:grid;gap:6px}.sv-metrics small,.sv-metrics span,.sv-caption,.sv-band-label{font-size:11px;color:var(--mc-text-muted,#bfb9c4);line-height:1.3}.sv-metrics strong{font:600 clamp(16px,1.75vw,21px)/1.3 var(--mc-font-mono,monospace);overflow-wrap:anywhere}
.sv-caption{display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px}.sv-band{display:flex;height:12px;border-radius:5px;overflow:hidden;background:var(--mc-panel-3,#333139);margin:12px 0}.sv-band i{flex-basis:0;min-width:0}
.sv-low{background:#8ca9b4}.sv-mid{background:#c4b5dd}.sv-high{background:#dfc393}
.sv-band-label{display:flex;gap:12px;flex-wrap:wrap}.sv-band-label span{display:flex;align-items:center;gap:6px}.sv-band-label i{width:7px;height:7px;border-radius:50%}
.sv-energy{display:flex;gap:3px;height:63px;margin:12px 0 6px;border-bottom:1px solid var(--mc-line-strong,#524c5e);align-items:stretch;background:repeating-linear-gradient(to top,transparent 0,transparent 19px,var(--mc-line,#39343e) 20px,transparent 21px)}
.sv-energy>span{position:relative;flex:1;min-width:0;height:100%;display:flex;align-items:flex-end;justify-content:center}.sv-energy i{display:block;width:100%;max-width:32px;border-radius:3px 3px 0 0;background:var(--mc-accent,#c4b5dd);opacity:.85}
.sv-local-note{display:flex;gap:9px;align-items:flex-start;border-top:1px solid var(--mc-line,#39343e);padding-top:15px;margin-top:16px;color:var(--mc-text-muted,#bfb9c4)}.sv-local-note>.mc-icon{flex:none;color:var(--mc-accent,#c4b5dd);margin-top:2px}.sv-local-note strong{font-size:13px;color:var(--mc-text,#f2eeee)}
.sv-option{border:1px solid var(--mc-line-strong,#524c5e);border-radius:12px;background:var(--mc-panel,#1e1d22);padding:14px;min-width:0;margin-top:12px}.sv-option-local{background:transparent;border-color:var(--mc-line,#39343e)}
.sv-option-label{display:flex;gap:10px;align-items:center;margin-bottom:10px}.sv-option-label>.mc-icon{color:var(--mc-accent,#c4b5dd);flex:none}.sv-option-label strong,.sv-option-label small{display:block}.sv-option-label strong{font-size:14px;font-weight:550}.sv-option-label small{font-size:11px;color:var(--mc-text-muted,#bfb9c4);line-height:1.4;margin-top:4px}
.sv-field{display:grid;gap:6px;margin:10px 0;min-width:0;font-size:12px;color:var(--mc-text-muted,#bfb9c4);line-height:1.4}
.sv-field .mc-input,.sv-field .mc-select,.sv-field textarea{width:100%;min-width:0;border:1px solid var(--mc-line-strong,#524c5e);background:var(--mc-panel-2,#29272d);color:var(--mc-text,#f2eeee);border-radius:7px;font-family:inherit;font-size:13px}
.sv-field .mc-input,.sv-field .mc-select{min-height:36px;padding:7px 9px}.sv-field textarea{resize:vertical;line-height:1.55;padding:10px;min-height:70px;max-height:190px}
.sv-field input[type=color]{height:35px;width:100%;min-width:0;border:1px solid var(--mc-line-strong,#524c5e);border-radius:7px;background:var(--mc-panel-2,#29272d);padding:4px;cursor:pointer}
.sv-field input[type=range]{accent-color:var(--mc-accent,#c4b5dd);width:100%;margin:3px 0;min-width:0}.sv-field input[type=checkbox]{accent-color:var(--mc-accent,#c4b5dd);width:18px;height:18px}
.sv-wide{display:flex;justify-content:space-between;width:100%;min-width:0;gap:6px;margin-top:10px;white-space:normal}
.sv-brief-note{margin-top:-4px}
.sv-approval{margin-top:12px;background:var(--mc-warning-bg,#493928);border:1px solid #91774f;border-radius:10px;padding:12px;line-height:1.45;font-size:12px;min-width:0;overflow-wrap:anywhere}
.sv-approval>strong{font-size:14px;color:var(--mc-warning,#eacd9d);font-weight:550}.sv-approval dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 8px;margin:8px 0}.sv-approval dt{color:var(--mc-text-muted,#bfb9c4)}.sv-approval dd{margin:0;min-width:0;overflow-wrap:anywhere}
.sv-approval details{min-width:0}.sv-approval summary{cursor:pointer;color:var(--mc-warning,#eacd9d)}.sv-approval pre{overflow:auto;max-height:150px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;user-select:text;font:11px/1.5 var(--mc-font-mono,monospace);border-radius:5px;border:1px solid #756246;background:#26201a;padding:8px;margin:8px 0}
.sv-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;min-width:0}.sv-actions .mc-button{min-width:0;white-space:normal}
.sv-inline-warning,.sv-error{color:var(--mc-warning,#eacd9d);font-size:12px;line-height:1.55;padding:10px 12px;background:var(--mc-warning-bg,#493928);border-radius:7px;overflow-wrap:anywhere;margin-top:10px}
.sv-error{color:var(--mc-danger,#ffb9b0);background:var(--mc-danger-bg,#4a2c2e)}.sv-footer-error{color:var(--mc-danger,#ffb9b0);overflow-wrap:anywhere}
.sv-profile-mini{background:var(--mc-panel,#1e1d22);border:1px solid var(--mc-line,#39343e);border-radius:9px;padding:6px 9px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:var(--mc-text-muted,#bfb9c4);font-size:12px}.sv-profile-mini .mc-button{margin-left:auto}
.sv-two,.sv-effect-basic{display:grid;grid-template-columns:minmax(0,.72fr) minmax(0,1fr);gap:10px}
.sv-effects-heading{margin:18px 0 10px}
.sv-effect{background:var(--mc-panel,#1e1d22);border:1px solid var(--mc-line,#39343e);border-radius:10px;padding:12px;margin:8px 0;min-width:0}
.sv-effect header{display:flex;align-items:center;justify-content:space-between;gap:8px}.sv-effect header h4{margin:4px 0;font-weight:550;font-size:14px}.sv-effect-details>summary{cursor:pointer;font-size:12px;color:var(--mc-text-muted,#bfb9c4);padding-top:8px;border-top:1px solid var(--mc-line,#39343e)}.sv-effect-details>summary span{float:right}.sv-parameters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 8px;margin-top:5px}.sv-mapping{padding:8px;background:var(--mc-panel-2,#29272d);border:1px solid var(--mc-line,#39343e);border-radius:7px;margin-top:8px}.sv-mapping>strong{font-size:11px;color:var(--mc-accent,#c4b5dd)}
.sv-source-options{display:flex;flex-wrap:wrap;gap:8px}.sv-source-options .mc-button{white-space:normal;padding-inline:10px;min-width:0}.sv-source-options .mc-icon{flex:none}
.sv-upload{border:1px dashed var(--mc-border-control,#837b90);border-radius:9px;display:grid;justify-items:center;min-height:114px;align-content:center;gap:6px;cursor:pointer;padding:12px;color:var(--mc-text,#f2eeee);text-align:center}.sv-upload:focus-within{outline:2px solid var(--mc-focus,#e3d3ff);outline-offset:3px}.sv-upload.disabled{opacity:.6;cursor:not-allowed}.sv-upload strong{font-size:13px}.sv-upload small{font-size:11px;color:var(--mc-text-muted,#bfb9c4)}.sv-upload .mc-icon{color:var(--mc-accent,#c4b5dd)}
.sv-picture{margin-top:14px;overflow:hidden;display:grid;place-items:center;background:var(--mc-canvas,#19181d);min-height:155px;border:1px solid var(--mc-line,#39343e);border-radius:12px}.sv-empty-picture{display:grid;justify-items:center;gap:9px;padding:24px;text-align:center;color:var(--mc-accent,#c4b5dd)}.sv-empty-picture strong{font-size:14px;color:var(--mc-text,#f2eeee)}.sv-empty-picture span{font-size:11px;color:var(--mc-text-muted,#bfb9c4)}.sv-picture.populated{min-height:0}.sv-picture img{display:block;width:100%;height:auto;max-height:390px;object-fit:contain}
.sv-image-meta{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-top:8px}.sv-image-meta strong,.sv-image-meta small{display:block}.sv-image-meta strong{font-size:12px;font-weight:550}.sv-image-meta small{font-size:11px;color:var(--mc-text-muted,#bfb9c4);margin-top:4px}
.sv-footer{flex:none;display:flex;justify-content:space-between;align-items:center;padding:15px 30px;gap:14px;border-top:1px solid var(--mc-line,#39343e);background:var(--mc-bg,#18171b)}
.sv-footer-info{flex:1;min-width:0;margin:0}.sv-footer-info p{display:flex;align-items:center;gap:7px;margin:0}.sv-footer-info .mc-icon{flex:none;color:var(--mc-accent,#c4b5dd)}.sv-progress-dot{height:9px;width:9px;background:var(--mc-accent,#c4b5dd);border-radius:50%;flex:none}
@media(max-width:760px){
 .song-visual-dialog{width:calc(100vw - 16px);max-width:calc(100vw - 16px);max-height:calc(100dvh - 20px);border-radius:12px}
 .sv-header{padding:16px 13px 12px;gap:5px}.sv-heading h2{font-size:24px}.sv-heading p{font-size:11px}.sv-heading .sv-kicker{font-size:9px}
 .sv-steps{padding:0 13px 9px;gap:4px}.sv-steps li{gap:4px;padding:7px 1px 2px}.sv-steps li>span{width:22px;height:22px;font-size:10px}.sv-steps li strong{font-size:11px}.sv-steps li small{display:none}
 .sv-grid,.sv-grid.sv-working{display:block}.sv-panel{padding:16px 13px}.sv-panel+ .sv-panel{border-left:0;border-top:1px solid var(--mc-line,#39343e)}.sv-section-heading h3{font-size:18px}.sv-metrics strong{font-size:16px}
 .sv-footer{display:grid;gap:8px;padding:10px 12px}.sv-footer-info{font-size:11px}.sv-footer>.sv-actions{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px}.sv-footer>.sv-actions .mc-button{font-size:12px;padding-inline:9px;min-height:40px}.sv-footer>.sv-actions .mc-button:first-child:nth-last-child(3){grid-column:1/-1}
 .sv-field .mc-input,.sv-field .mc-select{min-height:42px}.sv-option{padding:12px}
 .sv-picture img{max-height:260px}
}
@media(max-width:360px){.sv-steps li strong{font-size:10px}.sv-metrics{gap:6px}.sv-panel{padding:14px 11px}.sv-footer>.sv-actions .mc-button{font-size:11px}.sv-heading h2{font-size:21px}}
</style>
