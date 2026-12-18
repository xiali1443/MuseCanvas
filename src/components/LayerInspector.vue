<script setup lang="ts">
import {computed} from 'vue'
import type {Command,Layer,ParamValue,Project,PropertyRef,TextLayer,TimeRange,Transform,TransformKey} from '../contracts'
import {TRANSFORM_KEYS} from '../contracts'
import {transformLabels,type Align} from '../editor/editorCommands'
import Icon from '../theme/Icon.vue'
const p=defineProps<{layer:Layer;project:Project;transform:Transform;multiple:boolean;canAlign:boolean;valueAt:(target:PropertyRef)=>ParamValue|undefined}>()
const emit=defineEmits<{rename:[name:string];transform:[key:TransformKey,value:number,temporary:boolean];range:[range:TimeRange];align:[which:Align];text:[patch:Extract<Command,{op:'updateText'}>['patch']];property:[target:PropertyRef,value:ParamValue,temporary:boolean];addKey:[target:PropertyRef];cancel:[]}>()
const t=(key:TransformKey)=>({layerId:p.layer.id,area:'transform' as const,key})
const textTarget=(key:'fontSize'|'letterSpacing'|'strokeWidth'|'shadowBlur'|'color'|'stroke'|'shadowColor')=>({layerId:p.layer.id,area:'text' as const,key})
const max=computed(()=>4*Math.max(p.project.canvas.width,p.project.canvas.height))
const number=(e:Event)=>Number((e.target as HTMLInputElement).value)
const raw=(e:Event)=>(e.target as HTMLInputElement).value
const fmt=(v:number)=>Number(v.toFixed(2))
const transformFields=TRANSFORM_KEYS.filter(k=>k!=='opacity')
const activeKey=(target:PropertyRef)=>p.project.tracks.some(a=>a.target.layerId===target.layerId&&a.target.area===target.area&&a.target.key===target.key)
const alignButtons:{label:string;value:Align;glyph:string}[]=[{label:'左对齐',value:'left',glyph:'⇤'},{label:'水平居中',value:'center-x',glyph:'↔'},{label:'右对齐',value:'right',glyph:'⇥'},{label:'顶端对齐',value:'top',glyph:'↥'},{label:'垂直居中',value:'center-y',glyph:'↕'},{label:'底端对齐',value:'bottom',glyph:'↧'}]
function setNumber(e:Event,key:TransformKey,temporary=false){
 const input=e.target as HTMLInputElement
 if(!input.value||!input.validity.valid||!Number.isFinite(number(e))){input.value=String(fmt(p.transform[key]));return}
 emit('transform',key,number(e),temporary)
}
function editTextNumber(e:Event,key:'fontSize'|'letterSpacing'|'strokeWidth'|'shadowBlur'){const input=e.target as HTMLInputElement;if(!input.value||!input.validity.valid||!Number.isFinite(number(e))){input.value=String(p.valueAt(textTarget(key))??'');return}emit('property',textTarget(key),number(e),false)}
function editRange(e:Event,key:'start'|'end'){const input=e.target as HTMLInputElement
 if(!input.value||!Number.isFinite(number(e))||!input.validity.valid){input.value=String(p.layer.range[key]);return}
 emit('range',{...p.layer.range,[key]:number(e)})
}
</script>
<template>
 <div class="inspector-section general-layer-inspector">
  <div class="ins-group-title"><h3>图层属性</h3><span v-if="layer.locked" class="mc-overline">已锁定</span><span v-else-if="multiple" class="mc-overline">多选 · 主层属性</span></div>
  <label class="form-field">名称<input class="mc-input" :value="layer.name" maxlength="100" data-testid="layer-name" @change="emit('rename',raw($event))"/></label>
  <fieldset :disabled="layer.locked" class="layer-fields">
   <div class="transform-fields">
    <label v-for="key in transformFields" :key="key" class="transform-field"><span>{{transformLabels[key]}}</span><div class="transform-input-row"><input class="mc-input" type="number" step="any" :min="key==='width'||key==='height'?.001:key==='rotation'?-3600:-max" :max="key==='rotation'?3600:max" :value="fmt(transform[key])" :aria-label="transformLabels[key]" :data-testid="'transform-'+key" @change="setNumber($event,key)"/><button class="plain-icon add-property-key" :class="{keyed:activeKey(t(key))}" :aria-label="'添加 '+transformLabels[key]+' 关键帧'" @click="emit('addKey',t(key))" :data-testid="'key-transform-'+key"><Icon name="key" size="12"/></button></div></label>
   </div>
   <div class="opacity-line"><label class="param-row"><span class="param-label">不透明度 <code>{{Math.round(transform.opacity*100)}}%</code></span><input type="range" min="0" max="1" step=".01" class="mc-range" :value="transform.opacity" :aria-label="layer.kind==='image'?'图片透明度':'图层不透明度'" data-testid="transform-opacity" @input="setNumber($event,'opacity',true)" @change="setNumber($event,'opacity')" @pointercancel="emit('cancel')"/></label><button class="plain-icon add-property-key" :class="{keyed:activeKey(t('opacity'))}" aria-label="添加不透明度关键帧" data-testid="key-transform-opacity" @click="emit('addKey',t('opacity'))"><Icon name="key" size="14"/></button></div>
   <div class="ins-group-title range-label"><h3>可见时间 · 秒</h3></div>
   <div class="range-fields"><label class="form-field">开始<input class="mc-input" type="number" min="0" :max="layer.range.end" step="any" :value="layer.range.start" data-testid="range-start" @change="editRange($event,'start')"/></label><label class="form-field">结束<input class="mc-input" type="number" :min="layer.range.start" :max="project.duration" step="any" :value="layer.range.end" data-testid="range-end" @change="editRange($event,'end')"/></label></div>
  </fieldset>
  <div class="ins-group-title range-label"><h3>{{multiple?'对齐所选层':'对齐画布'}}</h3></div>
  <div class="align-controls"><button v-for="a in alignButtons" :key="a.value" class="mc-button mc-button--compact" :disabled="!canAlign" :title="a.label" :aria-label="a.label" :data-testid="'align-'+a.value" @click="emit('align',a.value)">{{a.glyph}}</button></div>
  <p v-if="project.tracks.some(t=>t.target.layerId===layer.id)" class="ins-note">菱形为动画属性；在当前时间修改时写入关键帧。</p>
 </div>
 <div v-if="layer.kind==='text'" class="inspector-section text-inspector">
  <h3>文字排版</h3>
  <fieldset class="layer-fields" :disabled="layer.locked">
   <label class="form-field">内容<textarea class="mc-input text-input" :value="layer.text" maxlength="4096" rows="3" data-testid="text-content" @change="emit('text',{text:raw($event)})"/></label>
   <div class="range-fields"><label class="form-field">字体<select class="mc-select" :value="layer.fontFamily" data-testid="text-font" @change="emit('text',{fontFamily:raw($event) as TextLayer['fontFamily']})"><option value="sans">无衬线</option><option value="serif">衬线</option><option value="mono">等宽</option></select></label><label class="form-field">字重<select class="mc-select" :value="layer.fontWeight" data-testid="text-weight" @change="emit('text',{fontWeight:number($event) as TextLayer['fontWeight']})"><option :value="400">常规</option><option :value="500">中等</option><option :value="600">半粗</option><option :value="700">加粗</option></select></label></div>
   <label class="form-field">对齐<select class="mc-select" :value="layer.align" data-testid="text-align" @change="emit('text',{align:raw($event) as TextLayer['align']})"><option value="left">居左</option><option value="center">居中</option><option value="right">居右</option></select></label>
   <div v-for="item in [{key:'fontSize',label:'字号',min:4,max:2048},{key:'letterSpacing',label:'字距',min:-64,max:192},{key:'strokeWidth',label:'描边',min:0,max:128},{key:'shadowBlur',label:'阴影模糊',min:0,max:256}] as const" :key="item.key" class="text-field">
    <label class="form-field">{{item.label}}<input class="mc-input" type="number" step="any" :min="item.min" :max="item.max" :value="valueAt(textTarget(item.key))" :data-testid="'text-'+item.key" @change="editTextNumber($event,item.key)"/></label><button class="plain-icon add-property-key" :class="{keyed:activeKey(textTarget(item.key))}" :aria-label="'添加 '+item.label+' 关键帧'" @click="emit('addKey',textTarget(item.key))"><Icon name="key" size="14"/></button>
   </div>
   <div v-for="item in [{key:'color',label:'文字颜色'},{key:'stroke',label:'描边颜色'},{key:'shadowColor',label:'阴影颜色'}] as const" :key="item.key" class="text-field color-field">
    <label>{{item.label}} <input type="color" :value="String(valueAt(textTarget(item.key)))" :aria-label="item.label" :data-testid="'text-'+item.key" @change="emit('property',textTarget(item.key),raw($event),false)"/></label><button class="plain-icon add-property-key" :class="{keyed:activeKey(textTarget(item.key))}" :aria-label="'添加 '+item.label+' 关键帧'" @click="emit('addKey',textTarget(item.key))"><Icon name="key" size="14"/></button>
   </div>
  </fieldset>
 </div>
</template>
