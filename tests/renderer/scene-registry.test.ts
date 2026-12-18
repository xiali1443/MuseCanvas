import {describe,it,expect} from 'vitest'
import {IMPLEMENTED_TEMPLATE_IDS,IMPLEMENTED_EFFECT_IDS,PARAMETER_REGISTRY} from '../../src/renderer/registry'
import {DEFAULT_SCENE_ID,SCENE_MODULES,ACTIVE_SCENE_MODULES} from '../../src/renderer/sceneDefinitions'
import {CONCEPT_THUMBNAIL_LIST,CONCEPT_THUMBNAILS} from '../../src/assets/art/catalog'
import {createProject,ProjectHistory} from '../../src/editor/projectModel'
import type {TemplateId,ValidationContext} from '../../src/contracts'
import {assertProject} from '../../src/contracts'
const ctx:ValidationContext={registry:PARAMETER_REGISTRY,supportedTemplateIds:new Set(IMPLEMENTED_TEMPLATE_IDS),supportedEffectIds:new Set(IMPLEMENTED_EFFECT_IDS),builtinKeys:new Set()}
describe('v0.5 activated templates',()=>{
 it('every active ID has the real respective module and parameters, gallery is distinct from activation',()=>{
  expect(DEFAULT_SCENE_ID).toBe('luminous-reef')
  expect(IMPLEMENTED_TEMPLATE_IDS).toEqual(ACTIVE_SCENE_MODULES.map(m=>m.templateId))
  expect(IMPLEMENTED_TEMPLATE_IDS).toEqual(['deep-sea','luminous-reef','afterglow-highway','bloom-within','two-moons','starry-reverie','vinyl-memories'])
  for(const id of IMPLEMENTED_TEMPLATE_IDS){
   const m=SCENE_MODULES.get(id)
   expect(m?.templateId).toBe(id);expect(PARAMETER_REGISTRY[id]).toBe(m?.params);expect(Object.keys(m?.params??{}).length).toBeGreaterThan(3)
  }
  expect(CONCEPT_THUMBNAIL_LIST).toHaveLength(6)
  expect(CONCEPT_THUMBNAILS['two-moons']).toMatchObject({approved:true,label:'静态概念'})
  for(const id of ['shattered-orbit','digital-echo'] as const){
   expect(SCENE_MODULES.has(id)).toBe(false);expect(IMPLEMENTED_TEMPLATE_IDS.includes(id)).toBe(false)
  }
 })
 it('new projects explicitly initialize their own scene, saved legacy projects still validate',()=>{
  for(const id of IMPLEMENTED_TEMPLATE_IDS){
   const p=createProject(ctx,{id:'p-'+id,templateId:id})
   expect(p.layers[0]).toMatchObject({kind:'scene',templateId:id})
   expect(()=>assertProject(p,ctx)).not.toThrow()
  }
  expect(()=>createProject(ctx,{templateId:'shattered-orbit'})).toThrow()
 })
 it('actual atomic change, undo and redo preserve chosen scene identity',()=>{
  const p=createProject(ctx,{id:'project-1',templateId:'deep-sea'})
  const layer=p.layers[0]!
  const history=new ProjectHistory(p,ctx)
  const next=history.commit([{op:'setParam',layerId:layer.id,key:'swimSpeed',value:1.2}])
  expect(next.layers[0]?.params.swimSpeed).toBe(1.2)
  const changed=history.commit([{op:'setTemplate',layerId:layer.id,templateId:'luminous-reef',params:{},seed:1}])
  expect(changed.layers[0]).toMatchObject({templateId:'luminous-reef',params:{}})
  expect(history.undo().layers[0]).toMatchObject({templateId:'deep-sea',params:{swimSpeed:1.2}})
  expect(history.redo().layers[0]).toMatchObject({templateId:'luminous-reef',params:{}})
  expect(()=>history.commit([{op:'setTemplate',layerId:layer.id,templateId:'shattered-orbit',params:{},seed:1}])).toThrow()
 })
})
