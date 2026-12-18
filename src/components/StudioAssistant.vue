<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue'
import type {AssetResolver,AudioAnalysis,Command,MotionMode,Project,RenderQuality} from '../contracts'
import {planLocalIntent,previewAssistantPlan,confirmedOperations,createAssistantSuggestions,createChatCompletionsAdapter,prepareModelRequest,requestModelPreview,type AssistantPreview,type AssistantValidation,type PreparedModelRequest} from '../ai'
import LiveCanvas from './LiveCanvas.vue'
import Icon from '../theme/Icon.vue'
const props=defineProps<{project:Project;validation:AssistantValidation;selectedLayerId?:string;analysis:AudioAnalysis|null;time:number;quality:RenderQuality;motion:MotionMode;assetResolver:AssetResolver}>()
const emit=defineEmits<{close:[];apply:[readonly Command[]]}>()
const dialog=ref<HTMLDialogElement|null>(null),promptBox=ref<HTMLTextAreaElement|null>(null)
const prompt=ref(''),error=ref(''),busy=ref(false),mode=ref<'local'|'model'>('local')
const preview=shallowRef<AssistantPreview|null>(null),prepared=shallowRef<PreparedModelRequest|null>(null)
const endpoint=ref(''),model=ref(''),key=ref(''),side=ref<'before'|'after'>('after'),ready=ref(false),previewError=ref('')
const ctx=computed(()=>({project:props.project,validation:props.validation,selectedLayerId:props.selectedLayerId,analysis:props.analysis}))
const suggestions=computed(()=>{try{return createAssistantSuggestions(ctx.value)}catch{return []}})
const chosenProject=computed(()=>preview.value?.[side.value]??null)
const fixedTime=computed(()=>Math.min(props.time,preview.value?.after.duration??props.project.duration))
const clock=()=>({time:fixedTime.value,transport:'paused' as const})
let ctrl:AbortController|undefined,serial=0
function showError(e:unknown){error.value=e instanceof Error?e.message:String(e)}
function clearPlan(){serial++;ctrl?.abort();ctrl=undefined;busy.value=false;preview.value=null;prepared.value=null;ready.value=false;previewError.value='';side.value='after';error.value=''}
function clearModel(){key.value='';prepared.value=null}
function close(){clearPlan();clearModel();emit('close')}
function local(){clearPlan();try{preview.value=previewAssistantPlan(props.project,planLocalIntent(prompt.value,ctx.value),props.validation)}catch(e){showError(e)}}
function prepare(){clearPlan();try{const adapter=createChatCompletionsAdapter({endpoint:endpoint.value,model:model.value,apiKey:key.value||undefined});prepared.value=prepareModelRequest(prompt.value,ctx.value,adapter);key.value=''}catch(e){showError(e)}}
async function send(){
 const item=prepared.value;if(!item||busy.value)return
 const token=++serial,signal=new AbortController();ctrl=signal;busy.value=true;error.value=''
 try{const result=await requestModelPreview(item,ctx.value,{approved:true,signal:signal.signal});if(token===serial&&!signal.signal.aborted){preview.value=result;prepared.value=null}}
 catch(e){if(token===serial&&!signal.signal.aborted){prepared.value=null;showError(e)}}
 finally{if(token===serial){busy.value=false;ctrl=undefined}}
}
function apply(partial=false){if(!preview.value?.canApply||!ready.value||side.value!=='after')return;try{const ops=confirmedOperations(preview.value,props.project,props.validation,{confirmed:true,confirmedPartial:partial});emit('apply',ops);close()}catch(e){showError(e)}}
function choose(value:'before'|'after'){if(side.value!==value){side.value=value;ready.value=false;previewError.value=''}}
function format(value:unknown){if(value===null||value===undefined)return '—';if(typeof value==='number')return Number(value.toFixed(3)).toString();if(typeof value==='string')return value;if(typeof value==='boolean')return value?'是':'否';return JSON.stringify(value)}
function chooseSuggestion(value:string){prompt.value=value;mode.value='local';local()}
watch(()=>[props.project.id,props.project.revision,props.selectedLayerId,props.analysis],()=>clearPlan())
watch(mode,()=>{clearPlan();clearModel()})
watch(prompt,()=>{if(prepared.value||preview.value||busy.value)clearPlan()},{flush:'sync'})
watch([endpoint,model],()=>{if(mode.value==='model'&&(prepared.value||preview.value||busy.value))clearPlan()},{flush:'sync'})
onMounted(async()=>{dialog.value?.showModal();await nextTick();promptBox.value?.focus()})
onBeforeUnmount(()=>{ctrl?.abort();key.value='';prepared.value=null;preview.value=null})
</script>
<template>
 <dialog ref="dialog" class="assistant-dialog" @cancel.prevent="close" aria-labelledby="assistant-title" data-testid="assistant-dialog">
  <header class="assistant-header"><div><span class="assistant-kicker">AURORA ATELIER / ASSIST</span><h2 id="assistant-title">把想法，变成可编辑的画面。</h2><p>先看真正的修改效果，再决定是否应用。</p></div><button class="mc-button mc-button--quiet" aria-label="关闭创作辅助" @click="close"><Icon name="close"/></button></header>
  <nav class="assistant-modes" aria-label="辅助方式"><button class="mc-button" :class="{'mc-button--primary':mode==='local'}" :aria-pressed="mode==='local'" @click="mode='local'" data-testid="assistant-local">本地规则 · 免费离线</button><button class="mc-button" :class="{'mc-button--primary':mode==='model'}" :aria-pressed="mode==='model'" @click="mode='model'" data-testid="assistant-model">可选真实模型</button></nav>
  <div class="assistant-body">
   <section class="assistant-editor">
    <p v-if="mode==='local'" class="assistant-note">本地规则解析明确的场景、特效、数值与时间段。不调用大模型、不上传素材。</p>
    <p v-else class="assistant-note">仅手动配置并确认本次外发后才连接模型。密钥仅当前会话使用，不保存。</p>
    <label class="form-field">描述想要的修改<textarea ref="promptBox" v-model="prompt" maxlength="1200" rows="4" placeholder="例如：加入细雨；把雨滴密度调到 25%；放慢画面" data-testid="assistant-prompt"/></label>
    <div v-if="mode==='local'" class="assistant-suggestions">
     <span class="assistant-kicker">可执行建议</span><button v-for="item in suggestions.slice(0,5)" :key="item.prompt" class="assistant-suggestion" @click="chooseSuggestion(item.prompt)"><strong>{{item.title}}</strong><small>{{item.reason}}</small></button>
    </div>
    <div v-else class="assistant-config">
     <label class="form-field">支持 JSON 的 Chat Completions 完整地址<input class="mc-input" v-model="endpoint" placeholder="https://…/v1/chat/completions" autocomplete="off"/></label>
     <label class="form-field">模型名称<input class="mc-input" v-model="model" autocomplete="off"/></label>
     <label class="form-field">临时 API 密钥<input class="mc-input" v-model="key" type="password" autocomplete="new-password"/></label>
     <p class="assistant-note">第三方可能计费或保存请求，需要该服务允许浏览器 CORS。没有预设服务。</p>
    </div>
    <button v-if="mode==='local'" class="mc-button mc-button--primary" @click="local" :disabled="!prompt.trim()||busy" data-testid="assistant-plan">准备修改方案</button>
    <button v-else class="mc-button mc-button--primary" @click="prepare" :disabled="!prompt.trim()||!endpoint.trim()||!model.trim()||busy" data-testid="assistant-prepare-model">预览本次外发内容</button>
    <section v-if="prepared" class="assistant-approval" data-testid="assistant-model-request">
     <h3>确认本次请求</h3><p>{{prepared.notice}}</p><p>目的地：{{prepared.destination}}<br/>模型：{{prepared.model}}</p>
     <details open><summary>完整发送内容</summary><pre>{{JSON.stringify(prepared.payload,null,2)}}</pre></details>
     <button class="mc-button mc-button--primary" :disabled="busy" @click="send" data-testid="assistant-confirm-model">确认发送这一次</button><button class="mc-button" @click="clearPlan">取消</button>
    </section>
    <p v-if="busy" class="assistant-note" role="status">等待模型响应… <button class="mc-button" @click="clearPlan">取消</button></p>
    <p v-if="error" class="mc-error-text" role="alert">{{error}}</p>
   </section>
   <section class="assistant-preview">
    <template v-if="preview">
     <div class="assistant-preview-top"><span class="assistant-kicker">真实画面预览 · {{fixedTime.toFixed(2)}}s</span><div role="group"><button class="mc-button" :class="{'mc-button--primary':side==='before'}" @click="choose('before')" data-testid="assistant-before">修改前</button><button class="mc-button" :class="{'mc-button--primary':side==='after'}" @click="choose('after')" data-testid="assistant-after">修改后</button></div></div>
     <div v-if="chosenProject" class="assistant-canvas" :data-testid="'assistant-canvas-'+side"><LiveCanvas :key="side+'-'+chosenProject.revision" :project="chosenProject" :asset-resolver="assetResolver" :analysis="analysis" :clock="clock" :quality="quality" :motion="motion" :label="side==='before'?'修改前真实画面':'修改后真实画面'" @ready="ready=$event;if($event)previewError=''" @error="previewError=$event"/></div>
     <p v-if="previewError" class="mc-error-text" role="alert">{{previewError}}</p>
     <h3>{{preview.plan.summary}}</h3>
     <ul class="assistant-warning" v-if="preview.plan.warnings.length||preview.plan.unsupported.length"><li v-for="(w,i) in [...preview.plan.warnings,...preview.plan.unsupported]" :key="i">{{w}}</li></ul>
     <div class="assistant-diff" role="list"><div v-for="(row,i) in preview.changes" :key="i" role="listitem"><b>{{row.label}}</b><div><code>{{format(row.before)}}</code><span>→</span><code>{{format(row.after)}}</code></div></div></div>
    </template>
    <div v-else class="assistant-empty"><Icon name="spark" size="35"/><h3>每次只做可验证的改动。</h3><p>方案准备好后，实际图形引擎在同一时间渲染修改前与修改后。原工程仍保持不变。</p></div>
   </section>
  </div>
  <footer class="assistant-footer"><p>应用后仍可在图层、参数和时间轴中继续编辑，整组修改可一次撤销。</p><button class="mc-button" @click="close">不应用</button><button v-if="preview?.requiresPartialConfirmation" class="mc-button mc-button--primary" :disabled="!preview.canApply||!ready||side!=='after'" @click="apply(true)" data-testid="assistant-partial-apply">仅应用可识别部分</button><button v-else class="mc-button mc-button--primary" :disabled="!preview?.canApply||!ready||side!=='after'" @click="apply(false)" data-testid="assistant-apply">应用整组修改</button></footer>
 </dialog>
</template>
<style scoped>
.assistant-dialog{width:min(1030px,94vw);max-height:92vh;max-width:94vw;background:#17151a;color:#ece6ef;border:1px solid #4b414f;border-radius:17px;padding:0;overflow:auto;box-shadow:0 32px 95px #000b}
.assistant-dialog::backdrop{background:#08080abf}
.assistant-header{display:flex;justify-content:space-between;align-items:flex-start;padding:22px 26px 5px;gap:18px}
.assistant-header h2{font-size:clamp(18px,3vw,27px);font-weight:500;margin:8px 0}.assistant-header p,.assistant-note,.assistant-footer p{color:#beb3c5;font-size:12px;line-height:1.65}
.assistant-kicker{font:10px/1.5 ui-monospace,monospace;letter-spacing:.13em;color:#c0afcc}
.assistant-modes{display:flex;gap:8px;flex-wrap:wrap;padding:8px 26px 14px;border-bottom:1px solid #3b3340}
.assistant-body{display:grid;grid-template-columns:minmax(260px,.8fr) minmax(0,1.2fr);gap:0}
.assistant-editor,.assistant-preview{padding:22px;min-width:0}.assistant-editor{border-right:1px solid #3b3340}
.assistant-editor textarea{width:100%;resize:vertical;min-height:84px;background:#25212b;color:#f0e9f3;border:1px solid #514658;padding:11px;border-radius:10px;font:inherit;line-height:1.5}
.assistant-suggestions{display:grid;gap:7px;margin:12px 0}
.assistant-suggestion{text-align:left;background:#211d26;color:#eee8f1;border:1px solid #41394a;border-radius:9px;display:grid;gap:4px;padding:10px;cursor:pointer}
.assistant-suggestion small{color:#c4b8cd;line-height:1.4}.assistant-config .form-field{margin-block:9px}
.assistant-preview-top{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:9px}.assistant-preview-top>div{display:flex;gap:5px}
.assistant-canvas{height:min(30vh,270px);min-height:140px;background:#110f13;border:1px solid #403447;border-radius:10px;overflow:hidden}
.assistant-preview h3{font-size:15px;line-height:1.55;margin:15px 0 8px;font-weight:500}.assistant-warning{font-size:12px;color:#e4c59d;padding-left:19px;line-height:1.6}
.assistant-diff{display:grid;gap:8px;max-height:180px;overflow:auto}.assistant-diff>div{font-size:12px;padding:8px 10px;background:#241f28;border-radius:8px}.assistant-diff>div>div{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:5px;align-items:center;margin-top:5px}
.assistant-diff code{color:#cbbdd6;overflow-wrap:anywhere;line-height:1.4;max-height:55px;overflow:auto}
.assistant-empty{min-height:280px;display:grid;align-content:center;justify-items:center;text-align:center;gap:12px;color:#c5b8cf;padding:20px}.assistant-empty p{max-width:320px;font-size:13px;line-height:1.6}
.assistant-approval{background:#352b22;border:1px solid #886b46;padding:13px;border-radius:9px;margin:10px 0;font-size:12px;line-height:1.6;overflow-wrap:anywhere}.assistant-approval pre{max-height:150px;overflow:auto;white-space:pre-wrap;word-break:break-all}.assistant-approval .mc-button{margin:6px 5px 0 0}
.assistant-footer{display:flex;justify-content:flex-end;align-items:center;gap:9px;flex-wrap:wrap;border-top:1px solid #3b3340;padding:16px 24px}.assistant-footer p{margin:0 auto 0 0;max-width:390px}
.assistant-dialog :focus-visible{outline:2px solid #c9b1dc;outline-offset:3px}
@media(max-width:680px){.assistant-header{padding:18px 15px 6px}.assistant-modes{padding:8px 15px 12px}.assistant-body{display:block}.assistant-editor,.assistant-preview{padding:15px}.assistant-editor{border-right:none;border-bottom:1px solid #3b3340}.assistant-footer{position:sticky;bottom:0;background:#17151af7;padding:12px 15px}.assistant-footer p{width:100%}.assistant-preview-top{align-items:flex-start}}
</style>
