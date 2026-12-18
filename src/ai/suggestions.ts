import type { IntentContext } from './local'
import { EFFECT_NAMES, TEMPLATE_NAMES, measuredSegments, planLocalIntent } from './local'
import { descriptorOf, previewAssistantPlan } from './preview'
export type AssistantSuggestion=Readonly<{title:string;prompt:string;reason:string}>
/** Honest, actionable suggestions based on present layers/capabilities and measured
 * audio. A suggestion itself never edits the project or initiates a model request. */
export function createAssistantSuggestions(c:IntentContext):readonly AssistantSuggestion[]{
 const options:AssistantSuggestion[]=[]
 const add=(title:string,prompt:string,reason:string)=>{
   const plan=planLocalIntent(prompt,c)
   if(!plan.unsupported.length&&previewAssistantPlan(c.project,plan,c.validation).canApply)options.push({title,prompt,reason})
 }
 const existing=new Set(c.project.layers.flatMap(l=>l.kind==='effect'?[l.effectId]:[]))
 const best=measuredSegments(c)[0]
 if(best&&c.validation.supportedEffectIds.has('meteors')&&!existing.has('meteors'))add('为高能量片段加入流星','高能量片段出现流星','根据本地真实音频分析，选取 '+best.start.toFixed(2)+'–'+best.end.toFixed(2)+' 秒的最高能量候选，不等同于副歌。')
 for(const id of ['rain','fireflies','dynamic-light','spectrum'] as const)if(c.validation.supportedEffectIds.has(id)&&!existing.has(id))add('尝试'+EFFECT_NAMES[id][0],'添加'+EFFECT_NAMES[id][0],'可编辑、可撤销的程序化特效，适合微调视觉层次。')
 const l=c.project.layers.find(l=>l.id===c.selectedLayerId)??c.project.layers.find(l=>l.kind==='scene')
 if(l&&!l.locked&&Object.hasOwn(descriptorOf(l,c.validation.registry)??{},'audioResponse')&&c.project.audioAssetId&&c.analysis)add('让图层更响应音乐','音乐响应设为50%','保留本地图层结构，增强已分析音频对模板/特效的响应。')
 if(c.project.canvas.width>c.project.canvas.height)add('尝试手机画布','改为手机壁纸的竖版','保留可编辑图层，重新适配画布比例。')
 for(const id of c.validation.supportedTemplateIds){const name=TEMPLATE_NAMES[id as keyof typeof TEMPLATE_NAMES]?.[0];if(name&&!c.project.layers.some(l=>l.kind==='scene'&&l.templateId===id))add('试试'+name,'切换模板为'+name,'切换为已实现的模板，需预览确认。');if(options.length>=5)break}
 return options.slice(0,5)
}
