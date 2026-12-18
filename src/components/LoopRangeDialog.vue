<script setup lang="ts">
import {computed,nextTick,ref,useId,watch} from 'vue'
import type {ProjectLoop} from '../editor/loopRegion'
import {loopDraft} from '../editor/loopRegion'
import Icon from '../theme/Icon.vue'
const p=defineProps<{loop:ProjectLoop;duration:number;hasAudio:boolean;apply:(loop:ProjectLoop)=>boolean}>()
const trigger=ref<HTMLButtonElement|null>(null),dialog=ref<HTMLDialogElement|null>(null),start=ref('0'),end=ref('0'),enabled=ref(false),title=useId()
const draft=computed(()=>loopDraft(start.value,end.value,enabled.value,p.duration,p.hasAudio))
const shown=computed(()=>p.loop.enabled?'循环 '+p.loop.start.toFixed(2)+' – '+p.loop.end.toFixed(2)+' 秒':'设置循环区间')
function reset(){start.value=String(p.loop.start);end.value=String(p.loop.end);enabled.value=p.loop.enabled}
async function open(){reset();dialog.value?.showModal();await nextTick();dialog.value?.querySelector<HTMLInputElement>('input[type=number]')?.focus()}
function close(){dialog.value?.close()}
function apply(){if(draft.value.loop&&p.apply(draft.value.loop))close()}
function whole(){start.value='0';end.value=String(p.duration)}
function closed(){trigger.value?.focus({preventScroll:true})}
watch(()=>p.duration,()=>{if(dialog.value?.open)reset()})
</script>
<template>
 <button ref="trigger" type="button" class="mc-button mc-button--quiet mc-button--compact loop-range-trigger" aria-haspopup="dialog" :aria-label="shown" :title="shown" data-testid="loop-range-open" @click="open"><Icon name="clock" size="15"/><span>区间</span></button>
 <dialog ref="dialog" class="loop-range-dialog" :aria-labelledby="title" data-testid="loop-range-dialog" @close="closed" @keydown.stop>
  <header><div><span class="mc-overline">TIMELINE / LOOP</span><h2 :id="title">循环区间</h2></div><button type="button" class="mc-button mc-button--quiet mc-button--icon" aria-label="关闭循环区间" @click="close"><Icon name="close" size="19"/></button></header>
  <p>先设置两个边界，再一起应用到真实播放时间轴。取消不会改变原区间。</p>
  <form @submit.prevent="apply">
   <div class="loop-drafts"><label class="form-field">开始（秒）<input class="mc-input" data-testid="loop-start" type="number" min="0" :max="duration" step="any" :value="start" @input="start=($event.target as HTMLInputElement).value"/></label><label class="form-field">结束（秒）<input class="mc-input" data-testid="loop-end" type="number" min="0" :max="duration" step="any" :value="end" @input="end=($event.target as HTMLInputElement).value"/></label></div>
   <div class="loop-options"><label><input type="checkbox" v-model="enabled" data-testid="loop-enabled"/> 启用循环</label><button type="button" class="mc-button mc-button--quiet" @click="whole">整首区间</button></div>
   <p class="loop-validation" aria-live="polite">{{draft.error||'区间有效；将作为一次可撤销的修改。'}}</p>
   <div class="loop-actions"><button type="button" class="mc-button" @click="close">取消</button><button type="submit" class="mc-button mc-button--primary" :disabled="!draft.loop" data-testid="loop-apply">应用区间</button></div>
  </form>
 </dialog>
</template>
<style scoped>
.loop-range-trigger{min-height:32px;gap:4px;padding:0 5px;font-size:10px}
.loop-range-dialog{width:min(430px,calc(100vw - 24px));max-height:calc(100dvh - 24px);background:var(--mc-panel);color:var(--mc-text);border:1px solid var(--mc-line-strong);border-radius:9px;padding:18px;overflow:auto}
.loop-range-dialog::backdrop{background:var(--mc-overlay)}
.loop-range-dialog header{display:flex;align-items:start;justify-content:space-between;gap:12px}
.loop-range-dialog h2{font:600 23px var(--mc-font-display);margin:5px 0}
.loop-range-dialog p{margin:8px 0;color:var(--mc-text-muted);font-size:12px;line-height:1.6}
.loop-drafts{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.loop-options,.loop-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:8px 0}
.loop-options label{display:flex;gap:6px;align-items:center;font-size:13px}
.loop-options input{width:17px;height:17px}
.loop-validation{min-height:36px;color:var(--mc-accent)!important}
.loop-actions{justify-content:flex-end;margin:6px 0 0}.loop-actions .mc-button{min-height:42px}
@media(max-width:760px){.loop-range-trigger{min-width:42px;min-height:44px;padding:0 4px}.loop-range-trigger span{display:none}.loop-range-dialog .mc-button,.loop-range-dialog input[type=number]{min-height:44px}.loop-options label{min-height:44px}}
</style>
