<script setup lang="ts">
import {nextTick,ref,useId} from 'vue'
import Icon from '../theme/Icon.vue'
import {GUIDE_PROJECT_NOTES,GUIDE_SHORTCUTS,GUIDE_STEPS,type GuideSection} from './studioGuideContent'
const props=withDefaults(defineProps<{initialSection?:GuideSection;compact?:boolean;disabled?:boolean}>(),{initialSection:'workflow',compact:false,disabled:false})
const emit=defineEmits<{opened:[];closed:[]}>()
const dialog=ref<HTMLDialogElement|null>(null),trigger=ref<HTMLButtonElement|null>(null),heading=ref<HTMLElement|null>(null),content=ref<HTMLElement|null>(null)
let invokedBy:HTMLElement|null=null
const section=ref<GuideSection>(props.initialSection),uid=useId()
const sections=[{id:'workflow',label:'四步创作',number:'01'},{id:'keys',label:'快捷操作',number:'02'},{id:'projects',label:'作品与备份',number:'03'}] as const
const titleId=uid+'-title',introId=uid+'-intro'
async function open(which:GuideSection=props.initialSection,invoker?:HTMLElement){
 if(props.disabled||dialog.value?.open)return
 section.value=which
 invokedBy=invoker??(document.activeElement instanceof HTMLElement&&document.activeElement!==document.body?document.activeElement:trigger.value)
 const el=dialog.value;if(!el)return
 el.showModal();emit('opened')
 await nextTick()
 // For a reading-oriented dialog, focus its heading first instead of jumping
 // to a bottom action. Native dialog owns the Tab/focus trap and Escape.
 content.value?.scrollTo({top:0,behavior:'auto'})
 heading.value?.focus({preventScroll:true})
}
function close(){if(dialog.value?.open)dialog.value.close()}
function didClose(){emit('closed');const back=invokedBy?.isConnected?invokedBy:trigger.value;if(back?.isConnected&&!back.matches(':disabled'))back.focus({preventScroll:true});invokedBy=null}
function select(which:GuideSection){section.value=which;void nextTick(()=>content.value?.scrollTo({top:0,behavior:'auto'}))}
defineExpose({open,close})
</script>
<template>
 <button ref="trigger" type="button" class="mc-button mc-button--quiet studio-guide-trigger" :class="{compact}" title="创作指南与快捷操作" aria-haspopup="dialog" :aria-controls="uid" :disabled="disabled" data-testid="studio-guide-open" @click="open()"><Icon name="info" size="17"/><span>指南</span></button>
 <dialog :id="uid" ref="dialog" class="studio-guide" :aria-labelledby="titleId" :aria-describedby="introId" data-testid="studio-guide" @close="didClose" @keydown.stop>
  <header class="guide-header">
   <div><span class="mc-overline">MUSECANVAS / FIELD NOTES</span><h2 :id="titleId" ref="heading" tabindex="-1">创作指南</h2><p :id="introId">从一幅画、一段旋律，到自己的动态作品。只在需要时阅读，随时回到创作。</p></div>
   <button type="button" class="mc-button mc-button--quiet mc-button--icon guide-close" aria-label="关闭创作指南" @click="close"><Icon name="close" size="21"/></button>
  </header>
  <div class="guide-layout">
   <div class="guide-nav" role="group" aria-label="指南主题"><button v-for="t in sections" :key="t.id" type="button" :aria-pressed="section===t.id" :data-testid="'guide-'+t.id" @click="select(t.id)"><span class="guide-tab-num mc-mono">{{t.number}}</span><span>{{t.label}}</span><Icon name="right" size="14" class="guide-tab-arrow"/></button></div>
   <div class="guide-scroll mc-scroll" ref="content">
    <template v-if="section==='workflow'">
     <h3>创作的四个时刻</h3>
     <ol class="guide-step-list">
      <li v-for="s in GUIDE_STEPS" :key="s.number"><div class="guide-step-icon"><Icon :name="s.icon" size="22"/></div><div class="guide-step-content"><div class="guide-step-title"><span class="mc-overline">{{s.number}}</span><h4>{{s.title}}</h4></div><p>{{s.description}}</p><p class="guide-hint">{{s.hint}}</p></div></li>
     </ol>
     <div class="guide-tip"><Icon name="info" size="18"/><span>在手机上，先使用画布与时间条；展开轨道或切换下方的图层、属性页签进入精细编辑。</span></div>
    </template>
    <template v-else-if="section==='keys'">
     <h3>用键盘和手势更快地编辑</h3><p class="guide-section-note">快捷操作只在对应区域生效；输入名称、数值、文本时，保留输入框自身的编辑操作。</p>
     <dl class="guide-key-list">
      <div v-for="(row,i) in GUIDE_SHORTCUTS" :key="i" class="guide-key-row"><dt><span class="guide-key-group"><kbd v-for="key in row.keys" :key="key">{{key}}</kbd></span><span v-if="row.alternate" class="guide-key-group alternate"><small>或</small><kbd v-for="key in row.alternate" :key="key">{{key}}</kbd></span></dt><dd><b>{{row.action}}</b><small>{{row.scope}}</small></dd></div>
     </dl>
    </template>
    <template v-else>
     <h3>为作品留下可编辑的原本</h3>
     <div class="guide-project-notes"><article v-for="note in GUIDE_PROJECT_NOTES" :key="note.title"><h4>{{note.title}}</h4><p>{{note.description}}</p></article></div>
    </template>
   </div>
  </div>
  <footer class="guide-footer"><span><Icon name="lock" size="15"/> 本地创作 · 不需要账号</span><button type="button" class="mc-button mc-button--primary" data-testid="studio-guide-close" @click="close">返回创作 <Icon name="arrow" size="17"/></button></footer>
 </dialog>
</template>
<style scoped>
.studio-guide-trigger{margin:0;white-space:nowrap;min-height:36px;gap:5px;padding:0 9px}
.studio-guide-trigger.compact{min-height:36px;width:36px;padding:0}.studio-guide-trigger.compact span{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.studio-guide{background:var(--mc-panel,#1e1d22);color:var(--mc-text,#f2eeee);width:min(780px,calc(100vw - 32px));max-width:unset;max-height:min(700px,calc(100dvh - 36px));padding:0;border:1px solid var(--mc-line-strong,#524c5e);border-radius:12px;box-shadow:var(--mc-shadow-dialog,0 18px 60px #09080c99);overflow:hidden}
.studio-guide[open]{display:flex;flex-direction:column}
.studio-guide::backdrop{background:var(--mc-overlay,rgba(9,8,12,.73))}
.guide-header{padding:24px 26px 17px;display:flex;justify-content:space-between;gap:18px;align-items:flex-start;flex:none;border-bottom:1px solid var(--mc-line)}
.guide-header h2{font:650 clamp(26px,4vw,34px)/1.3 var(--mc-font-display,serif);margin:5px 0 10px}
.guide-header h2:focus{outline:none}.guide-header h2:focus-visible{outline:2px solid var(--mc-focus);outline-offset:4px;border-radius:3px}
.guide-header p{font-size:14px;color:var(--mc-text-muted);line-height:1.65;margin:0;max-width:50ch}
.guide-close{flex:none}
.guide-layout{display:grid;grid-template-columns:160px minmax(0,1fr);min-height:0;flex:1;overflow:hidden}
.guide-nav{background:var(--mc-bg);display:flex;flex-direction:column;gap:5px;padding:18px 12px;border-right:1px solid var(--mc-line)}
.guide-nav button{width:100%;display:flex;align-items:center;gap:8px;text-align:left;min-height:44px;padding:0 9px;background:transparent;border:1px solid transparent;border-radius:6px;color:var(--mc-text-muted);font-size:13px}
.guide-tab-num{font-size:10px;color:var(--mc-text-soft)}
.guide-tab-arrow{margin-left:auto;opacity:.65}
.guide-nav button[aria-pressed=true]{color:var(--mc-text);background:var(--mc-selected);border-color:var(--mc-selection-border)}.guide-nav button:hover{background:var(--mc-panel-2)}
.guide-scroll{padding:20px 26px 24px;min-height:0;max-height:100%;overscroll-behavior:contain;scrollbar-gutter:stable;overflow-y:auto}
.guide-scroll h3{font-size:19px;margin:0 0 15px;font-weight:650;letter-spacing:.015em}
.guide-step-list{list-style:none;margin:0;padding:0;display:grid;gap:16px}
.guide-step-list>li{display:flex;gap:13px;align-items:flex-start;padding-bottom:15px;border-bottom:1px solid var(--mc-line)}
.guide-step-icon{width:42px;height:42px;border:1px solid var(--mc-line-strong);background:var(--mc-panel-2);color:var(--mc-accent);display:grid;place-items:center;flex:none;border-radius:7px}
.guide-step-content{min-width:0;flex:1}
.guide-step-title{display:flex;gap:7px;align-items:center}.guide-step-title h4{font-size:15px;font-weight:650;margin:0}
.guide-step-content p,.guide-project-notes p{margin:5px 0 0;color:var(--mc-text-muted);font-size:13px;line-height:1.65}
.guide-step-content .guide-hint{font-size:11px;color:var(--mc-accent);font-weight:600;margin-top:7px}
.guide-tip{display:flex;align-items:flex-start;gap:9px;margin-top:16px;color:var(--mc-text-muted);font-size:12px;line-height:1.65;background:var(--mc-panel-2);padding:12px;border:1px solid var(--mc-line-strong);border-radius:6px}
.guide-tip svg{color:var(--mc-accent);flex:none;margin-top:2px}
.guide-section-note{color:var(--mc-text-muted);font-size:13px;line-height:1.65;margin:0 0 14px}
.guide-key-list{margin:0;display:grid;gap:0}
.guide-key-row{display:grid;grid-template-columns:minmax(150px,42%) minmax(0,1fr);gap:12px;align-items:center;border-bottom:1px solid var(--mc-line);padding:10px 0}
.guide-key-row dt,.guide-key-row dd{margin:0;min-width:0;overflow-wrap:anywhere}
.guide-key-group{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.guide-key-group.alternate{margin-top:4px}
.guide-key-group small{font-size:11px;color:var(--mc-text-soft)}
.guide-key-row kbd{display:inline-flex;align-items:center;justify-content:center;padding:3px 6px;min-height:25px;border:1px solid var(--mc-border-control);background:var(--mc-panel-2);border-radius:4px;font:12px/1.3 var(--mc-font-mono);color:var(--mc-text)}
.guide-key-row dd b{display:block;font-size:13px;font-weight:600;line-height:1.45}
.guide-key-row dd small{display:block;color:var(--mc-text-muted);font-size:11px;margin-top:3px;line-height:1.45}
.guide-project-notes{display:grid;gap:15px}
.guide-project-notes article{padding:0 0 15px;border-bottom:1px solid var(--mc-line)}
.guide-project-notes h4{margin:0;color:var(--mc-accent);font-size:15px;font-weight:650}
.guide-footer{border-top:1px solid var(--mc-line);display:flex;flex:none;align-items:center;justify-content:space-between;gap:15px;padding:12px 26px}
.guide-footer>span{display:flex;align-items:center;gap:6px;color:var(--mc-text-soft);font-size:11px}
.guide-footer .mc-button{min-height:42px}
@media(max-width:600px){
 .studio-guide-trigger,.studio-guide-trigger.compact{min-height:44px;min-width:44px}
 .studio-guide{width:calc(100vw - 20px);max-height:calc(100dvh - 20px);border-radius:9px}
 .guide-header{padding:17px 16px 13px}.guide-header h2{font-size:26px;margin:3px 0 7px}.guide-header p{font-size:12px}.guide-close{min-width:44px;width:44px;height:44px}
 .guide-layout{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr);min-height:0}
 .guide-nav{flex-direction:row;padding:7px 10px;border-right:0;border-bottom:1px solid var(--mc-line);gap:4px}.guide-nav button{justify-content:center;min-width:0;flex:1;gap:4px;padding:0 4px;font-size:12px;min-height:44px}.guide-tab-arrow{display:none}.guide-tab-num{font-size:9px}
 .guide-scroll{padding:16px 15px 20px;scrollbar-gutter:auto}.guide-scroll h3{font-size:17px;margin-bottom:13px}
 .guide-step-list{gap:13px}.guide-step-list>li{gap:10px}.guide-step-icon{width:36px;height:36px}
 .guide-step-content p,.guide-project-notes p{font-size:13px}
 .guide-key-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}
 .guide-key-row kbd{font-size:11px;padding:3px 5px;min-height:23px}
 .guide-footer{padding:10px 13px max(10px,env(safe-area-inset-bottom));gap:8px}
 .guide-footer>span{font-size:10px}.guide-footer .mc-button{min-height:44px;padding:0 9px}
}
@media(prefers-reduced-motion:reduce){.studio-guide *{transition:none!important}}
</style>
