import type { EffectId, Layer, ParameterRegistry, Project, PropertyRef, TemplateId } from '../../contracts'
import { LIMITS } from '../../contracts'

/** Curated controls, not a synthetic "intensity" multiplier across unrelated art.
 * Every label, range and value is read from the actual descriptor at runtime. */
const sceneControls: Partial<Record<TemplateId, readonly string[]>> = {
  'deep-sea': ['lightStrength','swimSpeed','audioResponse'],
  'luminous-reef': ['lightStrength','mantaGlideSpeed','audioResponse'],
  'afterglow-highway': ['sunGlow','driveSpeed','audioResponse'],
  'bloom-within': ['openness','breathingSpeed','audioResponse'],
  'two-moons': ['galaxyGlow','galaxyDrift','audioResponse'],
  'starry-reverie': ['skyFlow','flowSpeed','audioResponse'],
  'vinyl-memories': ['lightStrength','warmth','audioResponse'],
}
const approvedSceneOrder = ['luminous-reef','afterglow-highway','bloom-within','two-moons','starry-reverie','vinyl-memories'] as const
export const QUICK_EFFECT_IDS = ['fireflies','dynamic-light'] as const
export type LiteExportFormat = 'png'|'webp'|'gif'|'html'
export type LiteSlider = Readonly<{
  target: PropertyRef; label: string; min:number; max:number; step:number; value:number; kind:'authored'|'opacity'
}>
const sameTarget=(a:PropertyRef,b:PropertyRef)=>a.layerId===b.layerId&&a.area===b.area&&a.key===b.key
/** Preserve explicitly authored keyframes and feature mappings: the lite editor
 * does not silently rewrite sophisticated animations or pretend mapped values
 * are plain global controls. Those targets stay in the professional editor. */
export const hasAdvancedBinding=(project:Project,target:PropertyRef)=>project.tracks.some(t=>sameTarget(t.target,target))||project.audioMappings.some(m=>sameTarget(m.target,target))
export function isLayerEligible(project:Project,layer:Layer,time:number) {
  return layer.visible&&!layer.locked&&time>=layer.range.start
    &&(time<layer.range.end||(time===project.duration&&layer.range.end===project.duration))
}
/** Values come from the authored preview project after parent transactions. If
 * preview is omitted, committed values are used. No evaluated audio animation
 * or seek-dependent sample is mistaken for a manual setting. */
export function liteSliders(
  project:Project, display:Project, layerId:string, registry:ParameterRegistry,
  time:number, analyzed:boolean,
):LiteSlider[] {
  const layer=project.layers.find(l=>l.id===layerId)
  const valueLayer=display.id===project.id?display.layers.find(l=>l.id===layerId)??layer:layer
  if(!layer||!valueLayer||!isLayerEligible(project,layer,time))return []
  const settings:LiteSlider[]=[]
  const keys=layer.kind==='scene'?sceneControls[layer.templateId]??[]:layer.kind==='effect'?['strength','speed','density','audioResponse']:[]
  const descriptors=layer.kind==='scene'?registry[layer.templateId]:layer.kind==='effect'?registry[layer.effectId]:undefined
  let mainCount=0
  for(const key of keys){
    // For overlays prefer strength and motion; density is only the fallback
    // when one is actually absent (e.g. Spectrum) or already advanced-bound.
    if(layer.kind==='effect'&&key==='density'&&mainCount>=2)continue
    if(key==='audioResponse'&&!analyzed)continue
    const def=descriptors?.[key]
    if(def?.kind!=='number')continue
    const target:PropertyRef={layerId,area:'param',key}
    if(hasAdvancedBinding(project,target))continue
    const source=valueLayer.params[key],value=typeof source==='number'&&Number.isFinite(source)?source:def.default
    settings.push({target,label:def.label,min:def.min,max:def.max,step:def.step,value:Math.max(def.min,Math.min(def.max,value)),kind:'authored'})
    if(key!=='audioResponse')mainCount++
    if(settings.length===3)break
  }
  const target:PropertyRef={layerId,area:'transform',key:'opacity'}
  if((layer.kind==='effect'||layer.kind==='image')&&settings.length<3&&!hasAdvancedBinding(project,target)){
    settings.push({target,label:'图层透明度',min:0,max:1,step:.05,value:valueLayer.transform.opacity,kind:'opacity'})
  }
  return settings
}
export function availableLiteLayers(project:Project, registry:ParameterRegistry,time:number,analyzed:boolean):Layer[]{
  // The effect nearest the viewer is the most intuitive starting point for
  // an AI/custom-image composition. Existing scene controls remain selectable.
  return [...project.layers].reverse().filter(l=>(l.kind==='effect'||l.kind==='scene'||l.kind==='image')
    &&liteSliders(project,project,l.id,registry,time,analyzed).length>0)
}
export function liteSceneChoices(implemented:readonly TemplateId[]):TemplateId[]{
  return approvedSceneOrder.filter(id=>implemented.includes(id))
}
/** Never call changeScene on a custom/local/AI picture project from lite UI.
 * Also leave professional image-overlay compositions intact. */
export function canLiteSwitchScene(project:Project):boolean{
 return project.layers.some(l=>l.kind==='scene'&&!l.locked)&&!project.layers.some(l=>l.kind==='image')
}
export function canQuickAdd(project:Project,id:EffectId,implemented:readonly EffectId[]):boolean{
 return (QUICK_EFFECT_IDS as readonly EffectId[]).includes(id)&&implemented.includes(id)&&project.layers.length<LIMITS.layers
   &&!project.layers.some(l=>l.kind==='effect'&&l.effectId===id)
}
export function liteValueLabel(slider:LiteSlider):string {
  return slider.min===0&&slider.max===1?`${Math.round(slider.value*100)}%`:String(Number(slider.value.toFixed(2)))
}
