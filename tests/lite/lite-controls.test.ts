import {describe,expect,it} from 'vitest'
import {availableLiteLayers,canLiteSwitchScene,canQuickAdd,hasAdvancedBinding,isLayerEligible,liteSceneChoices,liteSliders,liteValueLabel} from '../../src/components/lite/liteControls'
import {IMPLEMENTED_EFFECT_IDS,IMPLEMENTED_TEMPLATE_IDS,PARAMETER_REGISTRY} from '../../src/renderer/registry'
import {applyTransaction,LIMITS,type Asset,type Project,type PropertyRef,type TemplateId,type EffectId,type Layer} from '../../src/contracts'
import {createProject,ProjectHistory,addEffectCommand,sceneLayer} from '../../src/editor/projectModel'
import {propertyCommands} from '../../src/editor/editorCommands'

const ctx={registry:PARAMETER_REGISTRY}
const scenes=['luminous-reef','afterglow-highway','bloom-within','two-moons','starry-reverie','vinyl-memories'] as const
const image:Asset={id:'image-actual',kind:'image',name:'原创图像.png',source:'local',mime:'image/png',byteLength:733,width:960,height:540}
const audio:Asset={id:'audio-actual',kind:'audio',name:'原创音乐.wav',source:'local',mime:'audio/wav',byteLength:1_440_044,duration:30}
function make(template:TemplateId='luminous-reef'){return createProject(ctx,{templateId:template,audio})}
function values(p:Project,layer=p.layers[0]!,time=3,analyzed=true){return liteSliders(p,p,layer.id,ctx.registry,time,analyzed)}
function effectProject(id:EffectId='fireflies'){
  const p=createProject(ctx,{image,audio})
  return applyTransaction(p,p.revision,[addEffectCommand(p,id)],ctx).project
}
function keys(p:Project,l=p.layers[0]!,time=3,analysis=true){return values(p,l,time,analysis).map(s=>s.target.key)}

describe('lite studio manual controls are real production authored parameters',()=>{
 it('exposes exactly the six active approved defaults, no legacy or abandoned template',()=>{
  expect(liteSceneChoices(IMPLEMENTED_TEMPLATE_IDS)).toEqual(scenes)
  expect(liteSceneChoices(['shattered-orbit','luminous-reef','digital-echo','deep-sea'])).toEqual(['luminous-reef'])
 })
 for(const templateId of scenes){
  it(`${templateId}: derives actual descriptor labels, range, step and defaults without a fake generic parameter`,()=>{
   const p=make(templateId)
   const sliders=values(p)
   expect(sliders).toHaveLength(3)
   expect(values(p,p.layers[0]!,3,false)).toHaveLength(2)
   expect(sliders.at(-1)?.target.key).toBe('audioResponse')
   for(const s of sliders){
    const descriptor=PARAMETER_REGISTRY[templateId][s.target.key]!
    expect(descriptor.kind).toBe('number')
    if(descriptor.kind!=='number')throw new Error('fake control')
    expect(s.target.layerId).toBe(p.layers[0]!.id)
    expect(s).toMatchObject({label:descriptor.label,min:descriptor.min,max:descriptor.max,step:descriptor.step,value:descriptor.default})
   }
  })
 }
 it('does not expose music response without a real analysis result',()=>{
  const p=effectProject()
  expect(keys(p,p.layers.at(-1)!,3,true)).toEqual(['strength','speed','audioResponse'])
  expect(keys(p,p.layers.at(-1)!,3,false)).toEqual(['strength','speed','opacity'])
 })
 it('uses real fallback density, not synthetic speed, for Spectrum',()=>{
  const p=effectProject('spectrum')
  expect(keys(p,p.layers.at(-1)!,3,false)).toEqual(['strength','density','opacity'])
  expect(keys(p,p.layers.at(-1)!,3,true)).toEqual(['strength','density','audioResponse'])
 })
 it('reads actual base and temporary preview value while original revision and content stay unchanged',()=>{
  const p=make(),control=values(p)[0]!
  const preview=applyTransaction(p,p.revision,propertyCommands(p,control.target,.95,3,ctx),ctx).project
  expect(liteSliders(p,preview,control.target.layerId,ctx.registry,3,true)[0]!.value).toBe(.95)
  expect(values(p)[0]!.value).toBe(control.value)
  expect(p.revision).toBe(0)
  expect(p.layers[0]!.params[control.target.key]).toBeUndefined()
  expect(liteSliders(p,{...preview,id:'wrong-other-project'},control.target.layerId,ctx.registry,3,true)[0]!.value).toBe(control.value)
 })
 it('can really commit, undo, and redo through existing history and property commands without changing identity',()=>{
  const p=make('two-moons'),control=values(p)[0]!
  const history=new ProjectHistory(p,ctx)
  const next=history.commit(propertyCommands(history.project,control.target,.9,3,ctx))
  expect(next.id).toBe(p.id)
  expect(next.revision).toBe(1)
  expect(values(next)[0]!.value).toBe(.9)
  expect(history.canUndo).toBe(true)
  const undone=history.undo()
  expect(undone.id).toBe(p.id)
  expect(values(undone)[0]!.value).toBe(control.value)
  expect(history.canRedo).toBe(true)
  expect(values(history.redo())[0]!.value).toBe(.9)
 })
 it('protects both professional keyframes and music-mapped parameters from light controls',()=>{
  const p=make()
  const light:PropertyRef={layerId:p.layers[0]!.id,area:'param',key:'lightStrength'}
  const speed:PropertyRef={layerId:p.layers[0]!.id,area:'param',key:'mantaGlideSpeed'}
  const protectedProject=applyTransaction(p,p.revision,[
   {op:'upsertKeyframe',trackId:'track-light',target:light,frame:{id:'frame-light',time:3,value:.7,easing:'linear'}},
   {op:'putMapping',mapping:{id:'mapping-speed',target:speed,feature:'energy',amount:.4,mode:'multiply',clampMin:0,clampMax:2}}
  ],ctx).project
  expect(hasAdvancedBinding(protectedProject,light)).toBe(true)
  expect(hasAdvancedBinding(protectedProject,speed)).toBe(true)
  expect(keys(protectedProject)).toEqual(['audioResponse'])
  expect(keys(protectedProject,protectedProject.layers[0]!,3,false)).toEqual([])
  expect(protectedProject.tracks[0]!.frames[0]!.value).toBe(.7)
  expect(protectedProject.audioMappings[0]!.target).toEqual(speed)
 })
 it('does not show or change an image opacity that has explicit professional animation',()=>{
  const p=createProject(ctx,{image,audio})
  const target:PropertyRef={layerId:p.layers[0]!.id,area:'transform',key:'opacity'}
  const animated=applyTransaction(p,p.revision,[{op:'upsertKeyframe',trackId:'image-track',target,frame:{id:'image-frame',time:2,value:.5,easing:'linear'}}],ctx).project
  expect(keys(p)).toEqual(['opacity'])
  expect(keys(animated)).toEqual([])
  expect(animated.tracks[0]!.target).toEqual(target)
 })
 it('filters hidden, locked, and out-of-range layers; allows exact project endpoint only if layer reaches it',()=>{
  const p=effectProject(),l=p.layers.at(-1)!
  for(const settings of [{visible:false},{locked:true},{range:{start:7,end:10}}]){
   const variant={...l,...settings} as Layer
   const changed={...p,layers:[p.layers[0]!,variant]} as Project
   expect(isLayerEligible(changed,variant,3)).toBe(false)
   expect(values(changed,variant)).toEqual([])
  }
  expect(isLayerEligible(p,l,p.duration)).toBe(true)
  expect(isLayerEligible(p,{...l,range:{start:0,end:10}} as Layer,10)).toBe(false)
  expect(isLayerEligible(p,l,p.duration+.001)).toBe(false)
 })
 it('prefers topmost eligible effect for custom artwork and preserves original image layer and original PCM asset',()=>{
  const p=effectProject('fireflies')
  const q=applyTransaction(p,p.revision,[addEffectCommand(p,'dynamic-light')],ctx).project
  const choices=availableLiteLayers(q,ctx.registry,3,true)
  expect(choices.map(l=>l.kind)).toEqual(['effect','effect','image'])
  expect(choices[0]).toMatchObject({effectId:'dynamic-light'})
  expect(q.layers[0]).toMatchObject({kind:'image',assetId:image.id})
  expect(q.audioAssetId).toBe(audio.id)
  expect(q.assets).toContainEqual(image)
  expect(q.assets).toContainEqual(audio)
 })
 it('prevents scene swapping on custom/AI artwork or image-composited project, permits unlocked scene with explicit confirmation at view boundary',()=>{
  const p=make()
  expect(canLiteSwitchScene(p)).toBe(true)
  expect(canLiteSwitchScene({...p,layers:[{...p.layers[0]!,locked:true}]})).toBe(false)
  const local=createProject(ctx,{image,audio})
  expect(canLiteSwitchScene(local)).toBe(false)
  const mixed=applyTransaction(local,local.revision,[{op:'addLayer',layer:sceneLayer(local,'luminous-reef'),index:0}],ctx).project
  expect(canLiteSwitchScene(mixed)).toBe(false)
 })
 it('quick add permits only implemented curated overlays, no duplicate or over-budget layer',()=>{
  const p=make()
  expect(canQuickAdd(p,'fireflies',IMPLEMENTED_EFFECT_IDS)).toBe(true)
  expect(canQuickAdd(p,'dynamic-light',IMPLEMENTED_EFFECT_IDS)).toBe(true)
  expect(canQuickAdd(p,'rain',IMPLEMENTED_EFFECT_IDS)).toBe(false)
  expect(canQuickAdd(p,'fireflies',[])).toBe(false)
  expect(canQuickAdd(effectProject('fireflies'),'fireflies',IMPLEMENTED_EFFECT_IDS)).toBe(false)
  expect(canQuickAdd({...p,layers:Array.from({length:LIMITS.layers},()=>p.layers[0]!)},'fireflies',IMPLEMENTED_EFFECT_IDS)).toBe(false)
 })
 it('readout accurately distinguishes normalized and dimensional/velocity controls',()=>{
  const p=make('afterglow-highway')
  expect(liteValueLabel(values(p)[0]!)).toBe('47%')
  expect(liteValueLabel(values(p)[1]!)).toBe('5.8')
 })
})
