<script setup lang="ts">
import {computed} from 'vue'
import type {AudioAnalysis} from '../contracts'
import {sampleAt} from '../analysis'
const props=defineProps<{analysis:AudioAnalysis|null;time:number}>()
const features=computed(()=>sampleAt(props.analysis,props.time))
const bins=computed(()=>Array.from(features.value.spectrum))
</script>
<template>
 <div class="spectrum-card" v-if="analysis">
  <div class="spectrum-caption"><span>实时频谱</span><code>40 Hz — 10 kHz</code></div>
  <svg viewBox="0 0 128 40" preserveAspectRatio="none" role="img" aria-label="当前时间从真实音乐分析采样的 32 段频谱" data-testid="actual-spectrum">
   <path d="M0 39H128" stroke="currentColor" stroke-width=".5" opacity=".45"/>
   <rect v-for="(v,i) in bins" :key="i" :x="i*4+.5" :y="39-38*v" width="3" :height="38*v" :fill="i<11?'#b1bce2':i<22?'#c4b5dd':'#e5c3b9'"/>
  </svg>
 </div>
</template>
<style scoped>
.spectrum-card{margin:9px 0;border:1px solid var(--mc-line);padding:7px;background:var(--mc-panel-2)}.spectrum-caption{display:flex;justify-content:space-between;align-items:center;gap:3px;color:var(--mc-text-muted);font-size:10px}.spectrum-caption code{color:var(--mc-text-soft);font:9px var(--mc-font-mono)}.spectrum-card svg{width:100%;height:44px;display:block;color:var(--mc-text-muted);margin-top:5px}
</style>
