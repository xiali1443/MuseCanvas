<script setup lang="ts">
import {computed} from 'vue'
import type {AudioAnalysis,TemplateId} from '../contracts'
import type {StyleRecommendation} from '../analysis/sample'
import {CONCEPT_THUMBNAILS} from '../assets/art/catalog'
import {energyEnvelope,formatAudioMoment} from './audioStoryData'
const props=defineProps<{analysis:AudioAnalysis;recommendations:readonly StyleRecommendation[];availableTemplates:readonly TemplateId[]}>()
const peaks=computed(()=>energyEnvelope(props.analysis))
const line=computed(()=>peaks.value.map((p,i)=>(peaks.value.length===1?0:i/(peaks.value.length-1)*1000).toFixed(2)+','+(100-p*95).toFixed(2)).join(' '))
const area=computed(()=>peaks.value.length?'0,100 '+line.value+' 1000,100':'')
const validSegments=computed(()=>props.analysis.highEnergySegments.filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.start>=0&&x.end>x.start&&x.end<=props.analysis.duration+.001).slice(0,6))
</script>
<template>
 <section class="audio-story" aria-label="真实音乐分析详情">
  <div class="audio-story-heading"><strong>能量曲线</strong><small>真实音频分段峰值 · 相对归一化</small></div>
  <template v-if="peaks.length"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="按真实音频分析生成的相对能量曲线，分段峰值"><path d="M0 25 H1000 M0 50 H1000 M0 75 H1000" stroke="#494052" stroke-width="1" vector-effect="non-scaling-stroke" fill="none"/><polygon :points="area" fill="#a996bd26"/><polyline :points="line" stroke="#c4acd9" stroke-width="1.6" vector-effect="non-scaling-stroke" fill="none"/></svg><div class="energy-axis"><span>0:00</span><span>{{formatAudioMoment(analysis.duration)}}</span></div></template>
  <p v-else class="audio-story-note">未取得有效能量曲线数据。</p>
  <div class="audio-story-heading"><strong>高能量候选片段</strong><small>并非歌曲副歌识别</small></div>
  <div v-if="validSegments.length" class="candidate-list"><span v-for="(seg,i) in validSegments" :key="i">{{formatAudioMoment(seg.start)}} – {{formatAudioMoment(seg.end)}}<small>相对得分 {{Math.round(seg.score*100)}}</small></span></div>
  <p v-else class="audio-story-note">没有足够明确的高能量候选片段。</p>
  <div class="audio-story-heading"><strong>建议的视觉与配色</strong><small>由真实频段及节拍估计计算</small></div>
  <article v-for="r in recommendations" :key="r.templateId" class="palette-recommend"><div><b>{{CONCEPT_THUMBNAILS[r.templateId].title}}</b><small>{{availableTemplates.includes(r.templateId)?'可创作':'静态概念'}}</small></div><p>{{r.reason}}</p><div class="swatch-set"><span v-for="color in r.palette" :key="color"><i :style="{background:color}"/><code>{{color}}</code></span></div></article>
 </section>
</template>
<style scoped>
.audio-story{border-top:1px solid #53485b;margin-top:15px;padding-top:13px;display:grid;gap:10px}
.audio-story-heading{display:flex;justify-content:space-between;gap:8px;align-items:center}.audio-story-heading strong{font-size:12px}.audio-story-heading small,.audio-story-note{font-size:11px;color:#c4b9cd}
.audio-story svg{width:100%;height:65px;border:1px solid #51465d;border-radius:6px;background:#251f2a}
.energy-axis{display:flex;justify-content:space-between;font:10px ui-monospace,monospace;color:#b9aeca;margin-top:-7px}
.candidate-list{display:flex;gap:7px;flex-wrap:wrap}.candidate-list span{display:grid;gap:3px;border:1px solid #574960;color:#e6ddeb;background:#302738;border-radius:7px;padding:6px 9px;font-size:11px}.candidate-list small{color:#c1afca}
.palette-recommend{padding:9px;border:1px solid #4d4355;background:#26212d;border-radius:8px}.palette-recommend>div:first-child{display:flex;justify-content:space-between;gap:8px;font-size:12px}.palette-recommend small,.palette-recommend p{color:#c1b5cc;font-size:11px;line-height:1.55}.palette-recommend p{margin:6px 0}
.swatch-set{display:flex;gap:8px;flex-wrap:wrap}.swatch-set span{display:flex;gap:4px;align-items:center}.swatch-set i{display:inline-block;width:17px;height:17px;border:1px solid #c4b5cf65;border-radius:3px}.swatch-set code{font-size:10px;color:#d9cede}
</style>
