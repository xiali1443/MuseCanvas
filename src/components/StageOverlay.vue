<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue'
import type {Project,ResolvedFrame,Transform} from '../contracts'
import {angleDelta,bounds,cornerSign,hitTest,resizeFromCorner,rotatePoint,snapDelta,type Corner,type Point} from '../editor/editorCommands'
const props=defineProps<{project:Project;committedRevision:number;frame:ResolvedFrame;selectedIds:readonly string[];mode:'select'|'pan';snap:boolean;playing:boolean;ready:boolean;pan:Point;zoom:number}>()
const emit=defineEmits<{
 select:[id:string,additive:boolean];pause:[];transform:[changes:ReadonlyMap<string,Partial<Transform>>,temporary:boolean,time:number];cancel:[];pan:[point:Point];nudge:[dx:number,dy:number]
}>()
const svg=ref<SVGSVGElement|null>(null)
const viewBox=computed(()=>`0 0 ${props.project.canvas.width} ${props.project.canvas.height}`)
const evaluated=computed(()=>props.frame.layers.filter(s=>s.visibleAtTime).map(s=>({layer:s.layer,t:{...s.layer.transform,...s.transform} as Transform})))
const selected=computed(()=>evaluated.value.filter(s=>props.selectedIds.includes(s.layer.id)))
const single=computed(()=>selected.value.length===1?selected.value[0]:undefined)
const groupBounds=computed(()=>selected.value.length>1?bounds(selected.value.map(s=>s.t)):null)
const unit=ref(1),guide=shallowRef<{x:number|null;y:number|null}>({x:null,y:null})
const handle=()=>Math.max(3,unit.value*5)
function measure(){const m=svg.value?.getScreenCTM();if(m){const scale=Math.hypot(m.a,m.b);if(scale>0)unit.value=1/scale}}
function point(e:PointerEvent):Point|null{const m=svg.value?.getScreenCTM();if(!m)return null;const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());return{x:q.x,y:q.y}}
function localCorner(t:Transform,key:Corner){const s=cornerSign[key];return{x:s.x*t.width/2,y:s.y*t.height/2}}
type Gesture={id:number;kind:'move'|'resize'|'rotate'|'pan';start:Point;screen:Point;transforms:Map<string,Transform>;time:number;projectId:string;revision:number;corner?:Corner;pan:Point;changed:boolean;last:Map<string,Partial<Transform>>}
let active:Gesture|null=null
function pointer(e:PointerEvent,kind?:Gesture['kind'],corner?:Corner){
 if(!props.ready||e.button!==0||active)return
 const q=point(e);if(!q)return
 emit('pause');measure()
 const multi=e.shiftKey||e.ctrlKey||e.metaKey
 let ids=[...props.selectedIds]
 if(props.mode==='pan'||kind==='pan'){kind='pan'}
 else if(!kind){
  // Prefer a selected layer under the cursor. Otherwise topmost unlocked
  // visible bounding box wins; the layer list always accesses covered objects.
  const hit=selected.value.slice().reverse().find(s=>hitTest(s.t,q))??evaluated.value.slice().reverse().find(s=>!s.layer.locked&&hitTest(s.t,q))??evaluated.value.slice().reverse().find(s=>hitTest(s.t,q))
  if(!hit){if(!multi)emit('select','',false);return}
  if(multi){emit('select',hit.layer.id,true);return}
  if(!ids.includes(hit.layer.id)){emit('select',hit.layer.id,false);ids=[hit.layer.id]}
  kind='move'
 }
 const transforms=new Map(evaluated.value.filter(s=>ids.includes(s.layer.id)&&!s.layer.locked).map(s=>[s.layer.id,s.t]))
 if(kind!=='pan'&&!transforms.size)return
 if((kind==='resize'||kind==='rotate')&&transforms.size!==1)return
 // Existing audio-mapped transform properties can move independent of authored
 // state. Don't bake their instantaneous modulation back into a gesture.
 if(kind!=='pan'&&props.project.audioMappings.some(m=>m.target.area==='transform'&&transforms.has(m.target.layerId)))return
 e.preventDefault();e.stopPropagation();svg.value?.focus({preventScroll:true});svg.value?.setPointerCapture(e.pointerId)
 active={id:e.pointerId,kind,start:q,screen:{x:e.clientX,y:e.clientY},transforms,time:props.frame.timeSec,projectId:props.project.id,revision:props.committedRevision,corner,pan:{...props.pan},changed:false,last:new Map()}
 window.addEventListener('keydown',escape,{capture:true})
}
function move(e:PointerEvent){
 const g=active;if(!g||g.id!==e.pointerId)return
 const screen={x:e.clientX-g.screen.x,y:e.clientY-g.screen.y}
 if(!g.changed&&Math.hypot(screen.x,screen.y)<3)return
 g.changed=true
 if(g.kind==='pan'){emit('pan',{x:g.pan.x+screen.x,y:g.pan.y+screen.y});return}
 const q=point(e);if(!q)return
 let delta={x:q.x-g.start.x,y:q.y-g.start.y}
 const changes=new Map<string,Partial<Transform>>(),ts=Array.from(g.transforms.values())
 if(g.kind==='move'){
  if(props.snap&&!e.altKey){
   const r=snapDelta(ts,delta,props.project.canvas,unit.value*7,evaluated.value.filter(s=>!g.transforms.has(s.layer.id)).map(s=>s.t));delta=r.delta;guide.value={x:r.guideX,y:r.guideY}
  }else guide.value={x:null,y:null}
  for(const [id,t] of g.transforms)changes.set(id,{x:t.x+delta.x,y:t.y+delta.y})
 }else{
  const first=g.transforms.entries().next().value;if(!first)return;const [id,t]=first
  if(g.kind==='resize'){const r=resizeFromCorner(t,delta,g.corner!,e.shiftKey||props.project.layers.find(l=>l.id===id)?.kind==='image'&&!e.altKey);changes.set(id,{x:r.x,y:r.y,width:r.width,height:r.height})}
  else{const a=t.rotation+angleDelta({x:t.x,y:t.y},g.start,q);changes.set(id,{rotation:props.snap&&e.shiftKey?Math.round(a/15)*15:a})}
 }
 g.last=changes
 emit('transform',changes,true,g.time)
}
function cleanup(g:Gesture){active=null;guide.value={x:null,y:null};window.removeEventListener('keydown',escape,{capture:true});if(svg.value?.hasPointerCapture(g.id))svg.value.releasePointerCapture(g.id)}
function finish(e:PointerEvent){const g=active;if(!g||g.id!==e.pointerId)return;cleanup(g);if(g.kind!=='pan'&&g.changed&&g.last.size)emit('transform',g.last,false,g.time)}
function cancel(){const g=active;if(!g)return;cleanup(g);if(g.kind==='pan')emit('pan',g.pan);else emit('cancel')}
function escape(e:KeyboardEvent){if(e.key==='Escape'&&active){e.preventDefault();e.stopImmediatePropagation();cancel()}}
function keyboard(e:KeyboardEvent){if(e.isComposing||e.defaultPrevented||e.keyCode===229)return;if(active&&(e.key===' '||e.key==='Delete'||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'))){e.preventDefault();e.stopPropagation();return}const dirs:Record<string,Point>={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}};const d=dirs[e.key];if(d&&props.mode==='select'){e.preventDefault();e.stopPropagation();emit('nudge',d.x*(e.shiftKey?10:1),d.y*(e.shiftKey?10:1))}}
watch([()=>props.project.id,()=>props.committedRevision,()=>props.mode,()=>props.ready],()=>{if(active)cancel()})
watch(()=>props.zoom,measure)
let ro:ResizeObserver|undefined
onMounted(()=>{measure();if(svg.value){ro=new ResizeObserver(measure);ro.observe(svg.value)}})
onBeforeUnmount(()=>{cancel();ro?.disconnect()})
</script>
<template>
 <svg ref="svg" :viewBox="viewBox" preserveAspectRatio="none" class="stage-overlay" :class="{panning:mode==='pan'}" data-testid="stage-overlay" tabindex="0" role="group" aria-label="画布选择和变换；方向键微调，Shift加速，空格播放暂停" aria-keyshortcuts="Space ArrowLeft ArrowRight ArrowUp ArrowDown Delete" @pointerdown="pointer($event)" @pointermove="move" @pointerup="finish" @pointercancel="cancel" @lostpointercapture="cancel" @keydown="keyboard" @pointerenter="measure" @focus="measure">
  <template v-if="ready&&!playing&&mode==='select'">
   <g v-for="s in selected" :key="s.layer.id" :transform="'translate('+s.t.x+' '+s.t.y+') rotate('+s.t.rotation+')'">
    <rect :x="-s.t.width/2" :y="-s.t.height/2" :width="s.t.width" :height="s.t.height" class="muse-contrast" vector-effect="non-scaling-stroke" aria-hidden="true"/>
    <rect :x="-s.t.width/2" :y="-s.t.height/2" :width="s.t.width" :height="s.t.height" class="muse-selection" :class="{locked:s.layer.locked}" vector-effect="non-scaling-stroke" :data-testid="'selection-box-'+s.layer.id"/>
   </g>
   <rect v-if="groupBounds" :x="groupBounds.left" :y="groupBounds.top" :width="groupBounds.right-groupBounds.left" :height="groupBounds.bottom-groupBounds.top" class="muse-contrast" vector-effect="non-scaling-stroke" aria-hidden="true"/>
   <rect v-if="groupBounds" :x="groupBounds.left" :y="groupBounds.top" :width="groupBounds.right-groupBounds.left" :height="groupBounds.bottom-groupBounds.top" class="muse-group-selection" vector-effect="non-scaling-stroke"/>
   <g v-if="single&&!single.layer.locked" :transform="'translate('+single.t.x+' '+single.t.y+') rotate('+single.t.rotation+')'">
    <template v-for="c in ['nw','ne','se','sw'] as const" :key="c">
     <rect class="muse-handle-hit" :x="localCorner(single.t,c).x-handle()*2.4" :y="localCorner(single.t,c).y-handle()*2.4" :width="handle()*4.8" :height="handle()*4.8" :data-testid="'resize-'+c" :style="{cursor:c==='nw'||c==='se'?'nwse-resize':'nesw-resize'}" @pointerdown.stop="pointer($event,'resize',c)"/>
     <rect class="muse-handle" :x="localCorner(single.t,c).x-handle()/2" :y="localCorner(single.t,c).y-handle()/2" :width="handle()" :height="handle()" vector-effect="non-scaling-stroke"/>
    </template>
    <path :d="'M0 '+(-single.t.height/2)+'V'+(-single.t.height/2-handle()*3)" class="muse-contrast" vector-effect="non-scaling-stroke" aria-hidden="true"/>
    <path :d="'M0 '+(-single.t.height/2)+'V'+(-single.t.height/2-handle()*3)" class="muse-selection" vector-effect="non-scaling-stroke"/>
    <circle class="muse-handle-hit rotate" cx="0" :cy="-single.t.height/2-handle()*3" :r="handle()*2" data-testid="rotate-handle" @pointerdown.stop="pointer($event,'rotate')"/>
    <circle class="muse-handle" cx="0" :cy="-single.t.height/2-handle()*3" :r="handle()*.65" vector-effect="non-scaling-stroke"/>
   </g>
   <line v-if="guide.x!==null" :x1="guide.x" :x2="guide.x" y1="0" :y2="project.canvas.height" class="muse-snap-guide" vector-effect="non-scaling-stroke"/>
   <line v-if="guide.y!==null" x1="0" :x2="project.canvas.width" :y1="guide.y" :y2="guide.y" class="muse-snap-guide" vector-effect="non-scaling-stroke"/>
  </template>
 </svg>
</template>
<style scoped>
.stage-overlay{position:absolute;inset:0;width:100%;height:100%;overflow:visible;z-index:2;touch-action:none;cursor:default;outline:none}
.stage-overlay.panning{cursor:grab}.stage-overlay.panning:active{cursor:grabbing}
.stage-overlay:focus-visible{outline:1px solid var(--mc-focus)}
.muse-contrast{fill:none;stroke:#130f18;stroke-width:3.6;pointer-events:none}
.muse-selection{fill:none;stroke:#c4b5dd;stroke-width:1.3;pointer-events:none}.muse-selection.locked{stroke:#a4a0aa;stroke-dasharray:5 3}
.muse-group-selection{fill:none;stroke:#ddd0f1;stroke-width:1.2;stroke-dasharray:4 3;pointer-events:none}
.muse-handle{fill:#f2eeee;stroke:#211829;stroke-width:1.5;pointer-events:none}
.muse-handle-hit{fill:transparent;pointer-events:all}.muse-handle-hit.rotate{cursor:grab}.muse-snap-guide{stroke:#e4c9a0;stroke-width:1;stroke-dasharray:5 3;pointer-events:none}
</style>
