<script setup lang="ts">
import {computed,nextTick,ref,watch,useId} from 'vue'
import Icon from '../theme/Icon.vue'
export type NoticeAction=Readonly<{id:string;label:string;primary?:boolean;disabled?:boolean;testId?:string}>
const props=withDefaults(defineProps<{tone?:'info'|'success'|'warning'|'error';title:string;detail?:string;actions?:readonly NoticeAction[];dismissible?:boolean;progress?:number|null;compact?:boolean}>(),{tone:'info',detail:'',actions:()=>[],dismissible:false,compact:false})
const emit=defineEmits<{action:[id:string];dismiss:[]}>()
const id=useId(),expanded=ref(false),detailDialog=ref<HTMLDialogElement|null>(null),detailTrigger=ref<HTMLButtonElement|null>(null)
async function showDetail(){if(!props.compact){expanded.value=!expanded.value;return}if(!detailDialog.value?.open){detailDialog.value?.showModal();await nextTick();detailDialog.value?.querySelector<HTMLElement>('h3')?.focus({preventScroll:true})}}
function detailClosed(){detailTrigger.value?.focus({preventScroll:true})}
const icon=computed(()=>props.tone==='success'?'check':props.tone==='warning'||props.tone==='error'?'alert':'info')
const numericProgress=computed(()=>typeof props.progress==='number'&&Number.isFinite(props.progress)?Math.max(0,Math.min(1,props.progress)):null)
watch(()=>props.title,()=>{expanded.value=false;if(detailDialog.value?.open)detailDialog.value.close()})
</script>
<template>
 <section class="studio-notice" :class="{compact}" :data-tone="tone" aria-label="工作室状态">
  <div class="notice-main">
   <Icon :name="icon" size="18" class="notice-icon"/>
   <div class="notice-copy">
    <p class="notice-title" :title="compact?title:undefined" :role="tone==='error'?'alert':'status'">{{title}}</p>
    <progress v-if="progress!==undefined" :value="numericProgress??undefined" max="1" :aria-label="title"/>
   </div>
   <div class="notice-actions">
    <button v-if="detail" ref="detailTrigger" type="button" class="mc-button mc-button--quiet mc-button--compact" :aria-expanded="compact?undefined:expanded" :aria-haspopup="compact?'dialog':undefined" :aria-controls="id" @click="showDetail">{{!compact&&expanded?'收起':'详情'}}</button>
    <button v-for="action in actions" :key="action.id" type="button" class="mc-button mc-button--compact" :class="{'mc-button--primary':action.primary}" :disabled="action.disabled" :data-testid="action.testId" @click="emit('action',action.id)">{{action.label}}</button>
    <button v-if="dismissible" type="button" class="mc-button mc-button--quiet mc-button--icon mc-button--compact" aria-label="关闭提示" @click="emit('dismiss')"><Icon name="close" size="17"/></button>
   </div>
  </div>
  <p v-if="detail&&!compact" v-show="expanded" :id="id" class="notice-detail">{{detail}}</p>
   <dialog v-if="detail&&compact" ref="detailDialog" :id="id" :aria-labelledby="id+'-title'" class="notice-dialog" @close="detailClosed" @keydown.stop>
   <div class="notice-dialog-head"><h3 :id="id+'-title'" tabindex="-1">状态详情</h3><button type="button" class="mc-button mc-button--quiet mc-button--icon" aria-label="关闭状态详情" @click="detailDialog?.close()"><Icon name="close" size="19"/></button></div>
   <p>{{detail}}</p>
   <button type="button" class="mc-button mc-button--primary" @click="detailDialog?.close()">返回创作</button>
  </dialog>
 </section>
</template>
<style scoped>
.studio-notice{--notice-color:var(--mc-info);--notice-bg:var(--mc-info-bg);color:var(--notice-color);background:var(--notice-bg);border:1px solid var(--notice-color);border-radius:6px;min-width:0;overflow:hidden}
.studio-notice[data-tone=success]{--notice-color:var(--mc-success);--notice-bg:var(--mc-success-bg)}
.studio-notice[data-tone=warning]{--notice-color:var(--mc-warning);--notice-bg:var(--mc-warning-bg)}
.studio-notice[data-tone=error]{--notice-color:var(--mc-danger);--notice-bg:var(--mc-danger-bg)}
.notice-main{display:flex;align-items:center;gap:9px;min-height:42px;padding:4px 9px}
.notice-icon{flex:none;color:var(--notice-color)}
.notice-copy{flex:1;min-width:0}
.notice-title{font-size:12px;line-height:1.5;color:var(--notice-color);margin:0;overflow-wrap:anywhere}
.notice-copy progress{display:block;width:100%;height:4px;border:0;accent-color:var(--notice-color);margin:5px 0 2px}
.notice-actions{display:flex;flex:none;align-items:center;gap:4px}
.notice-actions .mc-button{min-height:32px;font-size:11px;padding:0 7px}
.notice-actions .mc-button--icon{min-width:32px;width:32px;padding:0}
.notice-detail{border-top:1px solid color-mix(in srgb,var(--notice-color) 40%,transparent);margin:0;padding:8px 10px 10px 35px;color:var(--notice-color);font-size:12px;line-height:1.7;overflow-wrap:anywhere;white-space:pre-wrap;max-height:180px;overflow:auto}
.studio-notice.compact{border-radius:0;min-height:40px;width:100%;overflow:visible}
.studio-notice.compact .notice-main{height:40px;min-height:40px;white-space:nowrap;gap:8px;padding:0 10px}
.studio-notice.compact .notice-copy{flex:1 1 auto}
.studio-notice.compact .notice-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.studio-notice.compact .notice-actions{flex:none;gap:3px;white-space:nowrap}
.studio-notice.compact .notice-actions .mc-button{min-height:34px;padding:0 7px}
.notice-dialog{width:min(520px,calc(100vw - 22px));max-height:calc(100dvh - 24px);overflow:auto;padding:18px;color:var(--mc-text);background:var(--mc-panel);border:1px solid var(--mc-line-strong);border-radius:9px}
.notice-dialog::backdrop{background:var(--mc-overlay)}
.notice-dialog-head{display:flex;justify-content:space-between;align-items:center;gap:12px}
.notice-dialog-head h3{font-size:17px;margin:0}
.notice-dialog p{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--mc-text-muted);font-size:13px;line-height:1.7;margin:14px 0}
@media(max-width:760px){
 .notice-main{flex-wrap:wrap;min-height:44px;gap:7px}.notice-copy{flex:1 1 calc(100% - 35px)}.notice-actions{justify-content:flex-end;flex:1 1 100%;flex-wrap:wrap}.notice-actions .mc-button{min-height:44px}.notice-actions .mc-button--icon{width:44px;min-width:44px}
}
@media(max-width:760px){
 .studio-notice.compact .notice-main{height:48px;min-height:48px;flex-wrap:nowrap;gap:5px;padding:0 6px}
 .studio-notice.compact .notice-actions{flex:none;flex-wrap:nowrap;justify-content:end;gap:2px}
 .studio-notice.compact .notice-copy{flex:1 1 auto;min-width:0}
 .studio-notice.compact .notice-actions .mc-button{min-height:44px;padding:0 5px}
 .studio-notice.compact .notice-actions .mc-button--icon{min-width:44px;width:44px;padding:0}
}
</style>
