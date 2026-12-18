<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue'
import type {AssetResolver, AudioAnalysis, MotionMode, Project, Renderer, RenderQuality, TransportState, Viewport} from '../contracts'
import { createFeatureFrame, sampleAt } from '../analysis'
import { createRenderer } from '../renderer'
const props=defineProps<{
  project:Project; assetResolver:AssetResolver; analysis:AudioAnalysis|null;
  clock:()=>{time:number;transport:TransportState}; quality:RenderQuality; motion:MotionMode;
  label:string; ambient?:boolean; viewTransform?:{x:number;y:number;zoom:number}
}>()
const emit=defineEmits<{ready:[boolean];error:[string]}>()
const cnv=ref<HTMLCanvasElement|null>(null),host=ref<HTMLElement|null>(null),visible=ref(false),prepared=ref(false),errorText=ref(''),working=ref(true)
const canvasEpoch=ref(0)
const backing=ref<Viewport>({width:480,height:270})
const ratio=computed(()=>props.project.canvas.width/props.project.canvas.height)
const aspectStyle=computed(()=>({aspectRatio: String(ratio.value),'--canvas-ratio':String(ratio.value),...(props.viewTransform?{transform:`translate(${props.viewTransform.x}px,${props.viewTransform.y}px) scale(${props.viewTransform.zoom})`,overflow:'visible'}:{})}))
let renderer:Renderer|undefined, epoch=0, prepareCtrl:AbortController|null=null, lifeCtrl:AbortController|null=null, raf=0, resizeObs:ResizeObserver|undefined, intersectObs:IntersectionObserver|undefined, dead=false, lastRender=''
const features=createFeatureFrame()
const key=computed(()=>props.project.id+'|'+props.project.assets.map(a=>a.id+':'+a.byteLength).join(',')+'|'+props.project.layers.filter(l=>l.kind==='scene').map(l=>l.templateId+':'+l.coverAssetId).join(',')+'|'+props.project.layers.filter(l=>l.kind==='text').map(l=>l.id+':'+(l.lyricsAssetId??'')).sort().join(','))
function sizeFor():Viewport{
 const el=host.value;if(!el)return backing.value
 const box=el.getBoundingClientRect(),maxCssWidth=Math.min(box.width,box.height*ratio.value)
 if(maxCssWidth<1||box.height<1)return backing.value
 const maxScale=props.quality==='low'?1:props.quality==='balanced'?1.25:1.5
 const limit=props.quality==='low'?640:props.quality==='balanced'?1100:1600
 const maxWidth=Math.min(maxCssWidth*Math.min(window.devicePixelRatio||1,maxScale),limit*Math.min(1,ratio.value))
 const width=Math.max(32,Math.round(maxWidth)),height=Math.max(32,Math.round(width/ratio.value))
 backing.value={width,height}
 return backing.value
}
function invalidate(){lastRender='';if(!raf&&!dead&&renderer&&prepared.value)raf=requestAnimationFrame(frame)}
function fail(error:unknown){errorText.value=error instanceof Error?error.message:String(error);working.value=false;prepared.value=false;emit('ready',false);emit('error',errorText.value);cancelAnimationFrame(raf);raf=0}
async function prepare(){
 if(!renderer||dead)return
 const token=++epoch;prepareCtrl?.abort(); const ctl=new AbortController();prepareCtrl=ctl;prepared.value=false;working.value=true;errorText.value='';emit('ready',false)
 try{
   await renderer.prepare(props.project,ctl.signal)
   if(dead||ctl.signal.aborted||token!==epoch)return
   prepared.value=true;lastRender=''
   // Draw immediately at the actual current time. Visibility is only a subsequent optimization.
   draw(true)
   working.value=false;emit('ready',true)
   invalidate()
 }catch(e){if(!ctl.signal.aborted&&token===epoch&&!dead)fail(e)}
}
function draw(force=false){
 if(!renderer||!prepared.value||dead)return
 const {time,transport}=props.clock(),v=backing.value
 const t=Math.max(0,Math.min(props.project.duration,time))
 const signature=props.project.revision+'/'+props.project.id+'/'+t.toFixed(4)+'/'+transport+'/'+v.width+'/'+v.height+'/'+props.quality+'/'+props.motion+'/'+(props.analysis?'analysis':'no-analysis')
 if(!force&&signature===lastRender)return
 renderer.renderAt({project:props.project,timeSec:t,audio:sampleAt(props.analysis,t,features),viewport:v,quality:props.quality,motion:props.motion,transport})
 lastRender=signature
}
function frame(){
 raf=0
 if(dead||!renderer||!prepared.value||!visible.value||document.hidden)return
 try{draw()}catch(e){fail(e);return}
 raf=requestAnimationFrame(frame)
}
function visibilityChanged(){if(document.hidden){cancelAnimationFrame(raf);raf=0}else if(visible.value)invalidate()}
async function rebuild(){
 const token=++epoch;lifeCtrl?.abort();prepareCtrl?.abort();const ctl=new AbortController();lifeCtrl=ctl
 errorText.value='';working.value=true;prepared.value=false;emit('ready',false)
 const previous=renderer;renderer=undefined;cancelAnimationFrame(raf);raf=0
 // Replace the actual element on retry. A canvas cannot reliably create a new
 // graphics context after loss; old disconnected resources can now be released.
 canvasEpoch.value++;await nextTick();previous?.dispose()
 try{
   if(dead||ctl.signal.aborted||token!==epoch)return
   const c=cnv.value
   if(!c)throw new Error('没有有效画布')
   const created=await createRenderer(c,props.assetResolver)
   if(dead||ctl.signal.aborted||token!==epoch){created.dispose();return}
   renderer=created;sizeFor();await prepare()
 }catch(e){if(!dead&&token===epoch)fail(e)}
}
watch(key,()=>{if(renderer)void prepare()})
watch([()=>props.project,()=>props.analysis,()=>props.motion,()=>props.quality],()=>{sizeFor();invalidate()})
watch(ratio,()=>{void nextTick(()=>{sizeFor();invalidate()})})
onMounted(()=>{
 if(host.value){resizeObs=new ResizeObserver(()=>{sizeFor();invalidate()});resizeObs.observe(host.value);intersectObs=new IntersectionObserver(es=>{visible.value=es.some(e=>e.isIntersecting);if(visible.value)invalidate()});intersectObs.observe(host.value)}
 document.addEventListener('visibilitychange',visibilityChanged)
 void rebuild()
})
onBeforeUnmount(()=>{dead=true;epoch++;lifeCtrl?.abort();prepareCtrl?.abort();cancelAnimationFrame(raf);resizeObs?.disconnect();intersectObs?.disconnect();document.removeEventListener('visibilitychange',visibilityChanged)})
onUnmounted(()=>{renderer?.dispose();renderer=undefined})
function contextLost(e:Event){e.preventDefault();if(!dead){epoch++;prepareCtrl?.abort();fail(new Error('图形上下文已丢失。请重新加载图形，编辑参数仍然保留。'))}}
defineExpose({retry:rebuild})
</script>
<template>
 <div ref="host" class="live-canvas-host" :data-render-ready="prepared&&!working&&!errorText?'true':'false'" :aria-label="label">
  <div class="live-canvas-ratio" :style="aspectStyle">
   <canvas :key="canvasEpoch" ref="cnv" @webglcontextlost="contextLost" :aria-label="label" class="mc-live-canvas" data-testid="live-canvas" :class="{pending:working||!!errorText}" />
   <slot v-if="prepared&&!working&&!errorText"/>
   <div v-if="errorText" class="live-canvas-status" role="alert"><b>暂时无法预览</b><p>{{errorText}}</p><button class="mc-button" type="button" @click="rebuild">重新加载图形</button></div>
   <div v-else-if="working" class="live-canvas-status" aria-live="polite"><span class="live-loader"/><span>加载实时图形</span></div>
  </div>
 </div>
</template>
<style scoped>
.live-canvas-host{height:100%;min-height:0;width:100%;min-width:0;display:grid;place-items:center;container-type:size}
.live-canvas-ratio{position:relative;width:min(100cqw,calc(100cqh * var(--canvas-ratio,1.7777778)));max-width:100%;max-height:100%;background:#101417;overflow:hidden;display:grid;place-items:center}
.mc-live-canvas{width:100%;height:100%;display:block;object-fit:contain}
.mc-live-canvas.pending{opacity:.28}
.live-canvas-status{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:10px;padding:22px;text-align:center;background:#131519e0;color:var(--mc-muted,#bfb9c4);font-size:13px}
.live-canvas-status p{max-width:90%;font-size:12px;word-break:break-word}
.live-loader{width:24px;height:24px;border:2px solid #514a5d;border-right-color:var(--mc-accent,#c4b5dd);border-radius:50%;animation:live-spin 1.3s linear infinite}
@keyframes live-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.live-loader{animation:none}}
</style>
