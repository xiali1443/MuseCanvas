<script setup lang="ts">
import {computed} from 'vue'
import type {AudioAnalysis} from '../contracts'
const props=defineProps<{analysis:AudioAnalysis|null;time?:number;duration:number;compact?:boolean}>()
const path=computed(()=>{
 const a=props.analysis?.waveform
 if(!a?.max.length||!a.min.length)return ''
 const count=Math.min(480,a.min.length,a.max.length),len=Math.min(a.min.length,a.max.length)
 const pieces:string[]=[]
 for(let i=0;i<count;i++){
   const start=Math.floor(i*len/count),end=Math.max(start+1,Math.floor((i+1)*len/count))
   let low=0,high=0
   for(let j=start;j<end;j++){low=Math.min(low,a.min[j]??0);high=Math.max(high,a.max[j]??0)}
   const x=(i+.5)*1000/count
   pieces.push('M'+x.toFixed(2)+' '+(24-high*21).toFixed(2)+'V'+(24-low*21).toFixed(2))
 }
 return pieces.join(' ')
})
const pct=computed(()=>props.duration>0?Math.max(0,Math.min(100,(props.time??0)*100/props.duration)):0)
</script>
<template>
 <div class="mc-wave" :class="{compact}" :aria-label="analysis?'根据实际 PCM 生成的波形':'暂无分析波形'">
  <svg v-if="path" viewBox="0 0 1000 48" preserveAspectRatio="none" role="img" aria-label="本地音频峰值波形"><path d="M0 24H1000" stroke="currentColor" stroke-width=".3" opacity=".3"/><path :d="path" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".86" vector-effect="non-scaling-stroke"/></svg>
  <div v-else class="wave-empty"><i/><span>尚未分析音频</span></div>
  <b v-if="time!==undefined" class="wave-playhead" :style="{left:pct+'%'}"/>
 </div>
</template>
<style scoped>
.mc-wave{position:relative;height:68px;color:var(--mc-accent,#c4b5dd);overflow:hidden;background:rgba(196,181,221,.055);border:1px solid var(--mc-line,#38343e)}
.mc-wave.compact{height:37px}.mc-wave svg{display:block;width:100%;height:100%}.wave-empty{height:100%;display:grid;align-content:center;justify-items:center;font-size:11px;color:var(--mc-muted,#bfb9c4)}.wave-empty i{width:100%;height:1px;background:currentColor;opacity:.3}.wave-empty span{position:absolute;top:50%;transform:translateY(-50%);background:var(--mc-panel,#1e1d22);padding:0 12px}.wave-playhead{position:absolute;top:0;bottom:0;border-left:1px solid var(--mc-accent,#c4b5dd);pointer-events:none}
</style>
