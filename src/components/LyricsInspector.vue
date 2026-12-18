<script setup lang="ts">
import {computed,ref} from 'vue'
import type {Project,TextLayer} from '../contracts'
const p=defineProps<{layer:TextLayer;project:Project;audioName?:string;busy:boolean;error:string;notice:string}>()
const emit=defineEmits<{import:[file:File];clear:[];animation:[value:NonNullable<TextLayer['lyricAnimation']>];useFilename:[]}>()
const input=ref<HTMLInputElement>()
const bound=computed(()=>p.project.assets.find(a=>a.kind==='lyrics'&&a.id===p.layer.lyricsAssetId))
function pick(e:Event){const el=e.target as HTMLInputElement,file=el.files?.[0];if(file&&!p.layer.locked&&!p.busy)emit('import',file);el.value=''}
</script>
<template>
 <section class="inspector-section lyrics-inspector" aria-label="定时歌词">
  <h3>定时歌词 / LRC</h3>
  <p class="ins-note">导入本地 UTF-8 LRC（不超过 1MiB）。按音乐真实时间显示，例如 [00:12.34] 一句歌词。</p>
  <fieldset class="layer-fields" :disabled="layer.locked||busy">
   <input ref="input" type="file" accept=".lrc,text/plain,application/octet-stream" hidden tabindex="-1" data-testid="lyrics-input" @change="pick"/>
   <div class="layer-add-row">
    <button type="button" class="mc-button mc-button--compact" data-testid="lyrics-import" @click="input?.click()">{{busy?'校验中…':bound?'更换歌词':'导入歌词'}}</button>
    <button v-if="bound" type="button" class="mc-button mc-button--compact" data-testid="lyrics-remove" @click="emit('clear')">移除绑定</button>
   </div>
   <p v-if="bound" class="ins-note bound-name" data-testid="lyrics-bound">已绑定：{{bound.name}}</p>
   <label class="form-field">逐行效果<select class="mc-select" :value="layer.lyricAnimation??'none'" data-testid="lyrics-animation" :disabled="!bound" @change="emit('animation',($event.target as HTMLSelectElement).value as NonNullable<TextLayer['lyricAnimation']>)"><option value="none">无动画</option><option value="fade">淡入</option><option value="slide">轻微上滑淡入</option></select></label>
   <p v-if="bound" class="ins-note">首句前留白；移除绑定后恢复普通文字。减少动态模式仍按时间显示歌词，仅关闭装饰动画。</p>
   <h3>标题与歌手</h3>
   <button type="button" class="mc-button mc-button--compact" data-testid="lyrics-use-audio-filename" :disabled="!audioName" @click="emit('useFilename')">使用音频文件名</button>
   <p class="ins-note">只使用实际音频的文件名，不推测歌曲或歌手。可在下方内容中手工输入歌名、歌手或自定义文字。绑定歌词时普通文字暂不显示。</p>
  </fieldset>
  <p v-if="notice" class="ins-note" data-testid="lyrics-notice" role="status">{{notice}}</p>
  <p v-if="error" data-testid="lyrics-error" role="alert" class="lyrics-error">{{error}}</p>
 </section>
</template>
<style scoped>
.bound-name,.lyrics-error{overflow-wrap:anywhere}
.lyrics-error{font-size:.82rem;line-height:1.5;color:#ffb7ae;margin:.5rem 0}
</style>
