<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {timelineZoomGeometry,TIMELINE_ZOOMS,timelineDelta} from './timelineZoom'
import type {AudioAnalysis,Easing,Keyframe,KeyframeTrack,Layer,ParamValue,Project,PropertyRef,TimeRange,ValidationContext} from '../contracts'
import {TRANSFORM_KEYS} from '../contracts'
import {clamp,easingLabels,quantizeTime,targetLabel,transformLabels} from '../editor/editorCommands'
import {formatTime} from '../editor/useStudio'
import Icon from '../theme/Icon.vue'
import AudioWave from './AudioWave.vue'
const p=defineProps<{project:Project;committed:Project;selectedId:string;selectedIds:readonly string[];analysis:AudioAnalysis|null;time:number;trackName:string;context:ValidationContext;scrubbing:boolean}>()
const emit=defineEmits<{
 select:[id:string,additive:boolean];seek:[time:number];beginSeek:[];finishSeek:[cancel:boolean];pause:[];cancel:[];addKey:[target:PropertyRef];moveKey:[track:KeyframeTrack,frame:Keyframe,time:number,temporary:boolean];editKey:[track:KeyframeTrack,frame:Keyframe,patch:Partial<Pick<Keyframe,'easing'|'value'>>];removeKey:[track:KeyframeTrack,frame:Keyframe];range:[layer:Layer,range:TimeRange,temporary:boolean]
}>()
const mobileExpanded=ref(false),body=ref<HTMLElement|null>(null),labels=ref<HTMLElement|null>(null),zoomIndex=ref(0),trackWidth=ref(0),selectedKey=ref<{trackId:string,frameId:string}|null>(null),property=ref('transform:opacity')
const selectedLayer=computed(()=>p.project.layers.find(l=>l.id===p.selectedId))
const tracksFor=(id:string)=>p.project.tracks.filter(t=>t.target.layerId===id)
const targets=computed(()=>{
 const l=selectedLayer.value;if(!l)return []
 const base=TRANSFORM_KEYS.map(key=>({id:'transform:'+key,target:{layerId:l.id,area:'transform' as const,key},label:transformLabels[key]}))
 const list:{id:string;target:PropertyRef;label:string}[]=[...base]
 if(l.kind==='scene'||l.kind==='effect')for(const [key,d] of Object.entries(p.context.registry[l.kind==='scene'?l.templateId:l.effectId]))if(d.animatable)list.push({id:'param:'+key,target:{layerId:l.id,area:'param',key},label:d.label})
 if(l.kind==='text')for(const key of ['fontSize','letterSpacing','strokeWidth','shadowBlur','color','stroke','shadowColor'] as const)list.push({id:'text:'+key,target:{layerId:l.id,area:'text',key},label:targetLabel(p.project,{layerId:l.id,area:'text',key},p.context)})
 return list
})
const currentTarget=computed(()=>targets.value.find(t=>t.id===property.value)?.target)
const currentTrack=computed(()=>p.project.tracks.find(t=>t.id===selectedKey.value?.trackId))
const currentFrame=computed(()=>currentTrack.value?.frames.find(f=>f.id===selectedKey.value?.frameId))
const selectedLocked=computed(()=>!currentTrack.value||!!p.project.layers.find(l=>l.id===currentTrack.value?.target.layerId)?.locked)
const rulerTicks=computed(()=>{const duration=p.project.duration,base=duration>=10?7:duration>=1?5:3,count=Math.min(61,Math.round((base-1)*TIMELINE_ZOOMS[zoomIndex.value]!)+1);return Array.from({length:count},(_,i)=>{const time=duration*i/(count-1);const label=duration>=10?formatTime(time).slice(0,5):duration<1?formatTime(time):Math.abs(time-Math.round(time))<.001?formatTime(time).slice(0,5):formatTime(time).slice(0,7);return{time,label}})})
const pct=(t:number)=>100*t/p.project.duration+'%'
const zoomStyle=computed(()=>trackWidth.value>0?{'grid-template-columns':'var(--timeline-zoom-label) '+trackWidth.value+'px','--timeline-grid-step':100/Math.max(1,rulerTicks.value.length-1)+'%'}:{})
let observer:ResizeObserver|undefined
function updateTimelineGeometry(index=zoomIndex.value){
 const el=body.value,l=labels.value
 if(!el||!l)return
 const viewport=Math.max(1,el.clientWidth-l.getBoundingClientRect().width)
 const next=timelineZoomGeometry({viewport,oldWidth:trackWidth.value||viewport,oldScroll:el.scrollLeft,newZoom:TIMELINE_ZOOMS[index]!,timeFraction:p.project.duration>0?p.time/p.project.duration:0})
 if(index===zoomIndex.value&&next.width===trackWidth.value)return
 if(gesture)cancel()
 zoomIndex.value=index
 trackWidth.value=next.width
 void nextTick(()=>{if(body.value)body.value.scrollLeft=next.scroll})
}
function setTimelineZoom(index:number){cancel();updateTimelineGeometry(Math.max(0,Math.min(TIMELINE_ZOOMS.length-1,index)))}
onMounted(()=>{if(body.value&&labels.value){observer=new ResizeObserver(()=>updateTimelineGeometry());observer.observe(body.value);observer.observe(labels.value);updateTimelineGeometry()}})

const kindIcon=(l:Layer)=>l.kind==='scene'||l.kind==='image'?'image':l.kind==='text'?'type':'spark'
watch(()=>p.selectedId,()=>{if(!targets.value.some(t=>t.id===property.value))property.value=targets.value[0]?.id??'';if(currentTrack.value?.target.layerId!==p.selectedId)selectedKey.value=null})
watch(()=>p.committed.id,()=>{selectedKey.value=null;mobileExpanded.value=false;cancel();zoomIndex.value=0;if(body.value)body.value.scrollLeft=0;void nextTick(()=>updateTimelineGeometry(0))})
watch(()=>p.committed.revision,()=>{if(gesture)cancel()})
const rowWidth=(e:PointerEvent)=> (e.currentTarget as HTMLElement).closest('.timeline-track')?.getBoundingClientRect().width??1
type Gesture={id:number;el:HTMLElement;start:number;width:number;kind:'clip'|'start'|'end'|'key';layer?:Layer;track?:KeyframeTrack;frame?:Keyframe;changed:boolean;lastTime?:number;lastRange?:TimeRange}
let gesture:Gesture|null=null
function capture(e:PointerEvent,g:Omit<Gesture,'id'|'el'|'start'|'width'|'changed'>){
 if(e.button!==0||gesture)return
 const el=e.currentTarget as HTMLElement
 e.preventDefault();e.stopPropagation();el.focus({preventScroll:true});el.setPointerCapture(e.pointerId)
 gesture={...g,id:e.pointerId,el,start:e.clientX,width:rowWidth(e),changed:false}
 window.addEventListener('keydown',escape,{capture:true})
}
function startClip(e:PointerEvent,l:Layer,kind:'clip'|'start'|'end'){
 emit('select',l.id,e.ctrlKey||e.metaKey||e.shiftKey);if(l.locked||e.ctrlKey||e.metaKey||e.shiftKey)return
 emit('pause');capture(e,{kind,layer:p.committed.layers.find(a=>a.id===l.id)??l})
}
function selectKey(t:KeyframeTrack,f:Keyframe){
 if(p.selectedId!==t.target.layerId)emit('select',t.target.layerId,false)
 selectedKey.value={trackId:t.id,frameId:f.id};property.value=t.target.area+':'+t.target.key
 emit('pause');emit('seek',f.time)
}
function startKey(e:PointerEvent,t:KeyframeTrack,f:Keyframe){
 selectKey(t,f)
 if(p.project.layers.find(l=>l.id===t.target.layerId)?.locked)return
 const original=p.committed.tracks.find(a=>a.id===t.id),frame=original?.frames.find(a=>a.id===f.id)
 if(original&&frame)capture(e,{kind:'key',track:original,frame})
}
function move(e:PointerEvent){
 const g=gesture;if(!g||g.id!==e.pointerId)return
 const dx=e.clientX-g.start
 if(!g.changed&&Math.abs(dx)<3)return;g.changed=true
 const d=timelineDelta(dx,g.width,p.project.duration)
 if(g.kind==='key'&&g.track&&g.frame){
  const time=quantizeTime(g.frame.time+d,p.project.duration);g.lastTime=time
  emit('moveKey',g.track,g.frame,time,true);emit('seek',time)
 }else if(g.layer){
  const r=g.layer.range,duration=p.project.duration,min=Math.min(.01,duration),round=(v:number)=>Math.round(v*1000)/1000
  let range:TimeRange
  if(g.kind==='clip'){const length=r.end-r.start,start=clamp(round(r.start+d),0,duration-length);range={start,end:Math.min(duration,start+length)}}
  else if(g.kind==='start')range={start:clamp(round(r.start+d),0,r.end-min),end:r.end}
  else range={start:r.start,end:clamp(round(r.end+d),r.start+min,duration)}
  g.lastRange=range;emit('range',g.layer,range,true)
 }
}
function cleanup(g:Gesture){gesture=null;window.removeEventListener('keydown',escape,{capture:true});if(g.el.hasPointerCapture(g.id))g.el.releasePointerCapture(g.id)}
function finish(e:PointerEvent){
 const g=gesture;if(!g||g.id!==e.pointerId)return;cleanup(g)
 if(!g.changed)return
 if(g.kind==='key'&&g.track&&g.frame&&g.lastTime!==undefined)emit('moveKey',g.track,g.frame,g.lastTime,false)
 else if(g.layer&&g.lastRange)emit('range',g.layer,g.lastRange,false)
}
function cancel(){const g=gesture;if(g){cleanup(g);emit('cancel')}}
function escape(e:KeyboardEvent){if(e.key==='Escape'&&gesture){e.stopImmediatePropagation();e.preventDefault();cancel()}}
function moveSelectedTime(e:Event){const input=e.target as HTMLInputElement,frame=currentFrame.value,track=currentTrack.value,value=Number(input.value);if(!frame||!track)return;if(!input.value||!input.validity.valid||!Number.isFinite(value)){input.value=String(frame.time);return}emit('pause');emit('moveKey',track,frame,value,false);emit('seek',quantizeTime(value,p.project.duration))}
function editSelectedEasing(value:Easing){if(currentTrack.value&&currentFrame.value)emit('editKey',currentTrack.value,currentFrame.value,{easing:value})}
function deleteFrame(t:KeyframeTrack,f:Keyframe){
 emit('removeKey',t,f);selectedKey.value=null
 // After the deleted marker or toolbar button unmounts, focus the nearest
 // real remaining marker without changing the current playhead.
 void nextTick(()=>{
  const live=p.project.tracks.find(a=>a.id===t.id),nearest=live?.frames.reduce<Keyframe|undefined>((best,a)=>!best||Math.abs(a.time-f.time)<Math.abs(best.time-f.time)?a:best,undefined)
  const marker=nearest?body.value?.querySelector<HTMLButtonElement>('[data-testid="keyframe-'+nearest.id+'"]'):null
  if(marker)marker.focus({preventScroll:true})
  else body.value?.closest('.timeline-panel')?.querySelector<HTMLButtonElement>('[data-testid="add-keyframe"]')?.focus({preventScroll:true})
 })
}
function deleteSelected(){if(currentTrack.value&&currentFrame.value&&!selectedLocked.value)deleteFrame(currentTrack.value,currentFrame.value)}
function keyKeyboard(e:KeyboardEvent,t:KeyframeTrack,f:Keyframe){
 if(e.defaultPrevented||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||p.project.layers.find(l=>l.id===t.target.layerId)?.locked)return
 if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();e.stopPropagation();if(!e.repeat)deleteFrame(t,f)}
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();const time=quantizeTime(f.time+(e.key==='ArrowRight'?1:-1)*(e.shiftKey?1:.05),p.project.duration);emit('moveKey',t,f,time,false);emit('seek',time)}
}
function addCurrent(){if(currentTarget.value){mobileExpanded.value=true;emit('addKey',currentTarget.value)}}
function seekRuler(e:PointerEvent){if(e.button!==0)return;const b=(e.currentTarget as HTMLElement).getBoundingClientRect();emit('pause');emit('seek',clamp((e.clientX-b.left)/b.width,0,1)*p.project.duration)}
function onKeyValue(e:Event){const f=currentFrame.value,t=currentTrack.value;if(!f||!t)return;const el=e.target as HTMLInputElement;if(typeof f.value==='number'&&(!el.value||!el.validity.valid||!Number.isFinite(Number(el.value)))){el.value=String(f.value);return}const value=typeof f.value==='number'?Number(el.value):typeof f.value==='boolean'?el.checked:el.value;emit('editKey',t,f,{value})}
onBeforeUnmount(()=>{cancel();observer?.disconnect()})
</script>
<template>
 <section class="timeline-panel pro-timeline" :class="{expanded:mobileExpanded}" aria-label="音乐时间轴">
  <slot name="resize"/>
  <div class="timeline-head"><h2>时间轴 <span class="mc-overline">TIME / {{formatTime(project.duration)}}</span></h2><div class="timeline-key-tools">
    <select class="mc-select key-target" aria-label="动画属性" v-model="property" :disabled="!selectedLayer||selectedLayer.locked" data-testid="key-property"><option v-for="t in targets" :key="t.id" :value="t.id">{{t.label}}</option></select>
    <button class="mc-button mc-button--compact" :disabled="!currentTarget||selectedLayer?.locked" @click="addCurrent" data-testid="add-keyframe" title="给选中属性在当前播放位置添加关键帧"><Icon name="key" size="14"/> <span>关键帧</span></button>
   </div><div class="timeline-zoom-controls" role="group" aria-label="时间轴缩放"><button class="mc-button mc-button--compact" aria-label="缩小时间轴" :disabled="zoomIndex===0" @click="setTimelineZoom(zoomIndex-1)" data-testid="timeline-zoom-out">−</button><button class="mc-button mc-button--compact" aria-label="重置时间轴缩放" @click="setTimelineZoom(0)" data-testid="timeline-zoom-reset">{{TIMELINE_ZOOMS[zoomIndex]}}×</button><button class="mc-button mc-button--compact" aria-label="放大时间轴" :disabled="zoomIndex===TIMELINE_ZOOMS.length-1" @click="setTimelineZoom(zoomIndex+1)" data-testid="timeline-zoom-in">＋</button></div><span class="timeline-note">拖动片段、边缘或关键帧</span><button class="mc-button mc-button--compact mobile-expand-tracks" :aria-expanded="mobileExpanded" @click="mobileExpanded=!mobileExpanded">{{mobileExpanded?'收起轨道':'展开轨道'}}</button>
  </div>
  <div class="timeline-body" ref="body" :style="zoomStyle" data-testid="timeline-body">
   <div class="timeline-label-column" ref="labels">
    <div class="timeline-ruler-label">轨道</div>
    <div class="timeline-audio-label"><Icon name="music" size="15"/><span :title="trackName">{{trackName}}</span></div>
    <template v-for="l in [...project.layers].reverse()" :key="l.id">
     <button class="timeline-label" :class="{active:selectedIds.includes(l.id)}" @click="emit('select',l.id,$event.shiftKey||$event.ctrlKey||$event.metaKey)" :aria-pressed="selectedIds.includes(l.id)"><Icon :name="kindIcon(l)" size="14"/><span>{{l.name}}</span><Icon v-if="l.locked" name="lock" size="11"/></button>
     <div v-for="t in tracksFor(l.id)" :key="t.id" class="timeline-key-label"><Icon name="key" size="11"/><span>{{targetLabel(project,t.target,context)}}</span></div>
    </template>
   </div>
   <div class="timeline-tracks">
    <div class="timeline-ruler" @pointerdown="seekRuler"><span v-for="(tick,i) in rulerTicks" :key="tick.time" :class="{first:i===0,last:i===rulerTicks.length-1}" :style="{left:pct(tick.time)}">{{tick.label}}</span></div>
    <div class="timeline-audio"><AudioWave :analysis="analysis" :time="time" :duration="project.duration" compact/><input type="range" class="timeline-seek" min="0" :max="project.duration" step=".001" :value="time" aria-label="时间轴播放位置" data-testid="timeline-seek" @pointerdown="emit('beginSeek')" @input="emit('seek',Number(($event.target as HTMLInputElement).value))" @pointerup="emit('finishSeek',false)" @pointercancel="emit('finishSeek',true)" @change="scrubbing&&emit('finishSeek',false)" @blur="scrubbing&&emit('finishSeek',true)"/></div>
    <template v-for="l in [...project.layers].reverse()" :key="l.id">
     <div class="timeline-track" :class="{active:selectedIds.includes(l.id)}">
      <div :class="['track-clip',l.kind,{selected:selectedIds.includes(l.id),locked:l.locked}]" :style="{left:pct(l.range.start),width:pct(l.range.end-l.range.start),opacity:l.visible?1:.45}" :data-testid="'clip-'+l.id">
       <button class="clip-body" :aria-label="'选择或拖动 '+l.name" @click="$event.detail===0&&emit('select',l.id,false)" @pointerdown="startClip($event,l,'clip')" @pointermove="move" @pointerup="finish" @pointercancel="cancel" @lostpointercapture="cancel">{{l.name}}</button>
       <button v-if="!l.locked" class="clip-edge start" :aria-label="'调整 '+l.name+' 开始时间'" :data-testid="'clip-start-'+l.id" @pointerdown="startClip($event,l,'start')" @pointermove="move" @pointerup="finish" @pointercancel="cancel" @lostpointercapture="cancel" @keydown.left.prevent="emit('range',l,{start:Math.max(0,l.range.start-.1),end:l.range.end},false)" @keydown.right.prevent="emit('range',l,{start:Math.min(l.range.end-.001,l.range.start+.1),end:l.range.end},false)"/>
       <button v-if="!l.locked" class="clip-edge end" :aria-label="'调整 '+l.name+' 结束时间'" :data-testid="'clip-end-'+l.id" @pointerdown="startClip($event,l,'end')" @pointermove="move" @pointerup="finish" @pointercancel="cancel" @lostpointercapture="cancel" @keydown.left.prevent="emit('range',l,{start:l.range.start,end:Math.max(l.range.start+.001,l.range.end-.1)},false)" @keydown.right.prevent="emit('range',l,{start:l.range.start,end:Math.min(project.duration,l.range.end+.1)},false)"/>
      </div>
     </div>
     <div v-for="t in tracksFor(l.id)" :key="t.id" class="timeline-track timeline-key-track" :class="{active:l.id===selectedId}" :data-testid="'key-track-'+t.id">
      <button v-for="f in t.frames" :key="f.id" class="timeline-key" :class="{chosen:selectedKey?.frameId===f.id}" :style="{left:pct(f.time)}" :aria-label="targetLabel(project,t.target,context)+' '+formatTime(f.time)" :aria-pressed="selectedKey?.frameId===f.id" :data-testid="'keyframe-'+f.id" :title="String(f.value)+' · '+formatTime(f.time)" @click="$event.detail===0&&selectKey(t,f)" @pointerdown="startKey($event,t,f)" @pointermove="move" @pointerup="finish" @pointercancel="cancel" @lostpointercapture="cancel" @keydown="keyKeyboard($event,t,f)"><i/></button>
     </div>
    </template>
    <div v-if="project.timeline.loop.enabled" class="timeline-loop-region" :style="{left:pct(project.timeline.loop.start),width:pct(project.timeline.loop.end-project.timeline.loop.start)}" aria-hidden="true"/>
    <div class="timeline-indicator" :style="{left:pct(time)}" aria-hidden="true"/>
   </div>
  </div>
  <div v-if="currentFrame&&currentTrack" class="key-editor" data-testid="keyframe-editor">
   <span class="key-name">{{targetLabel(project,currentTrack.target,context)}}</span>
   <label>秒 <input class="mc-input" type="number" step=".001" min="0" :max="project.duration" :value="currentFrame.time" :disabled="selectedLocked" data-testid="key-time" @change="moveSelectedTime"/></label>
   <label>值 <input v-if="typeof currentFrame.value==='number'" class="mc-input" type="number" step="any" :value="currentFrame.value" :disabled="selectedLocked" data-testid="key-value" @change="onKeyValue"/><input v-else-if="typeof currentFrame.value==='boolean'" type="checkbox" :checked="currentFrame.value" :disabled="selectedLocked" @change="onKeyValue"/><input v-else type="color" :value="currentFrame.value" :disabled="selectedLocked" @change="onKeyValue"/></label>
   <select class="mc-select" aria-label="关键帧缓动" :value="currentFrame.easing" :disabled="selectedLocked||typeof currentFrame.value==='boolean'" data-testid="key-easing" @change="editSelectedEasing(($event.target as HTMLSelectElement).value as Easing)"><option v-for="(label,key) in easingLabels" :key="key" :value="key">{{label}}</option></select>
   <button class="mc-button mc-button--quiet mc-button--compact" :disabled="selectedLocked" @click="deleteSelected" data-testid="delete-keyframe"><Icon name="delete" size="14"/> 删除</button>
   <button class="plain-icon" aria-label="取消关键帧选择" @click="selectedKey=null"><Icon name="close" size="15"/></button>
  </div>
 </section>
</template>

<style scoped>
.timeline-zoom-controls{display:flex;gap:3px;align-items:center;flex-shrink:0}
.timeline-zoom-controls .mc-button{min-width:27px;padding:1px 5px}
.timeline-body{--timeline-zoom-label:max(130px,var(--mc-left-width));grid-template-columns:var(--timeline-zoom-label) minmax(0,1fr)}
.timeline-label-column{position:sticky;left:0;z-index:3;background:var(--mc-panel,#1c1a21)}
.timeline-tracks{min-width:0}
.timeline-track{background-image:repeating-linear-gradient(90deg,transparent 0,transparent calc(var(--timeline-grid-step,16.6667%) - 1px),var(--mc-line) calc(var(--timeline-grid-step,16.6667%) - 1px),var(--mc-line) var(--timeline-grid-step,16.6667%))}
.timeline-ruler{position:relative;padding:0;display:block}
.timeline-ruler span{position:absolute;top:50%;transform:translate(-50%,-50%);white-space:nowrap}
.timeline-ruler span.first{transform:translate(1px,-50%)}
.timeline-ruler span.last{transform:translate(-100%,-50%)}
.timeline-loop-region{position:absolute;top:0;bottom:0;border-top:3px solid #bda3db;border-inline:1px dashed #bda3db9e;background:#bda3db0c;pointer-events:none;z-index:1}
@media(max-width:760px){.timeline-body{--timeline-zoom-label:94px}.timeline-zoom-controls{gap:2px}.timeline-zoom-controls .mc-button{min-width:30px;padding:1px 4px}.pro-timeline:not(.expanded) .timeline-zoom-controls{display:none}}
</style>
