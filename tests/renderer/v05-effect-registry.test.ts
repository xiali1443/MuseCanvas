import {describe,expect,it} from 'vitest'
import {IMPLEMENTED_EFFECT_IDS,IMPLEMENTED_TEMPLATE_IDS,PARAMETER_REGISTRY} from '../../src/renderer/registry'
import {EFFECT_IDS,evaluateProjectAt,silentFeatures} from '../../src/contracts'
import type {ValidationContext,Asset} from '../../src/contracts'
import {createProject,ProjectHistory,addEffectCommand} from '../../src/editor/projectModel'
const ctx:ValidationContext={registry:PARAMETER_REGISTRY,supportedEffectIds:new Set(IMPLEMENTED_EFFECT_IDS),supportedTemplateIds:new Set(IMPLEMENTED_TEMPLATE_IDS),builtinKeys:new Set()}
describe('v0.5 effect activation and editing contracts',()=>{
 it('all fifteen distinct effects have actual descriptor controls',()=>{
  expect(IMPLEMENTED_EFFECT_IDS).toEqual(EFFECT_IDS)
  for(const id of EFFECT_IDS){
   const params=PARAMETER_REGISTRY[id];expect(Object.keys(params).length).toBeGreaterThanOrEqual(5)
   expect(params.strength?.kind).toBe('number')
  }
 })
 it('audio mapping targets a real editable descriptor, differentiates actual feature and undoes atomically',()=>{
  const p=createProject(ctx,{id:'music-map',templateId:'luminous-reef'})
  const h=new ProjectHistory(p,ctx),c=addEffectCommand(p,'rain')
  if(c.op!=='addLayer')throw Error('fixture')
  const q=h.commit([c]),layer=c.layer.id
  const mapping={id:'map-rain',target:{area:'param' as const,key:'strength',layerId:layer},feature:'energy' as const,amount:.4,mode:'add' as const,clampMin:0,clampMax:1}
  const r=h.commit([{op:'putMapping',mapping}])
  const read=(project:typeof r,energy:number)=>evaluateProjectAt(project,2,{...silentFeatures(2),energy},PARAMETER_REGISTRY,'normal').layers.find(l=>l.layer.id===layer)?.params.strength
  expect(read(r,1)).toBeGreaterThan(Number(read(r,0)));expect(read(q,1)).toBe(read(q,0))
  expect(h.undo().audioMappings).toHaveLength(0);expect(h.redo().audioMappings).toHaveLength(1)
 })
 it('vinyl cover binding keeps real local asset reference, undo and redo restore exact binding',()=>{
  const p=createProject(ctx,{id:'vinyl-cover',templateId:'vinyl-memories'}),h=new ProjectHistory(p,ctx),l=p.layers[0]!
  const cover:Asset={id:'local-cover',kind:'image',name:'fixture.png',source:'local',mime:'image/png',byteLength:100,width:100,height:100}
  const next=h.commit([{op:'putAsset',asset:cover},{op:'setSceneCover',layerId:l.id,assetId:cover.id}])
  expect(next.layers[0]).toMatchObject({coverAssetId:cover.id})
  expect(h.undo().assets).toHaveLength(0)
  expect(h.redo().layers[0]).toMatchObject({coverAssetId:cover.id})
  const cleared=h.commit([{op:'setSceneCover',layerId:l.id,assetId:null}])
  expect(cleared.layers[0]).not.toHaveProperty('coverAssetId')
 })
})
