/** Independent QA: additional unknown-input, boundary and transaction invariants.
 * Run separately from implementation team's own tests:
 * node_modules/.bin/vitest run --config tests/acceptance/vitest.independent.config.ts
 */
import {describe,it,expect} from 'vitest'
import { EFFECT_IDS,TEMPLATE_IDS,validateProject,applyTransaction,previewAIPlan,assertExportSettings } from '../../src/contracts'
import type { ParameterRegistry,Project,Layer } from '../../src/contracts'
const registry=Object.fromEntries([...EFFECT_IDS,...TEMPLATE_IDS].map(v=>[v,{
  strength:{kind:'number',label:'强度',default:.4,min:0,max:1,step:.1,animatable:true},
  mode:{kind:'enum',label:'模式',default:'one',options:['one','two'],animatable:false}
}])) as unknown as ParameterRegistry
const ctx={registry,builtinKeys:new Set(['qa-example'])}
const trans={x:540,y:540,width:1080,height:1080,rotation:0,opacity:1}
const scene={id:'s',name:'QA 场景',kind:'scene',templateId:'deep-sea',seed:7,visible:true,locked:false,transform:trans,blendMode:'normal',range:{start:0,end:20},params:{strength:.4}} as Layer
const image={id:'asset-a',kind:'image',name:'orientation.png',mime:'image/png',byteLength:1024,source:'local',width:100,height:100,sha256:'a'.repeat(64)} as const
const layer={id:'img',name:'图片层',kind:'image',assetId:image.id,fit:'contain',visible:true,locked:false,transform:trans,blendMode:'normal',range:{start:0,end:20},params:{}} as Layer
function valid():Project{return structuredClone({schemaVersion:1,id:'qa-contract',revision:2,title:'独立测试',seed:17,canvas:{width:1080,height:1080,background:'#112233'},duration:20,audioAssetId:null,assets:[image],layers:[scene,layer],tracks:[],audioMappings:[],timeline:{loop:{start:0,end:20,enabled:false}}}) as Project}
const run=(p:Project,ops:unknown)=>applyTransaction(p,p.revision,ops,ctx)
const baseline=()=>({format:'gif',viewport:{width:320,height:320},start:0,end:4,fps:15,quality:'balanced',motion:'normal',embedAudio:false,jpegQuality:.92})
describe('Independent contract QA',()=>{
 it('valid fixture and rejects hidden extra keys, orphaned assets, nonfinite',()=>{
   const p=valid();expect(validateProject(p,ctx).ok).toBe(true)
   for(const invalid of [
     {...p,layers:[scene,{...layer,assetId:'missing'}]},
     {...p,assets:[{...image,source:'builtin',builtinKey:'https://example.invalid/image'}]},
     {...p,assets:[{...image,sha256:'g'.repeat(64)}]},
     {...p,canvas:{...p.canvas,width:NaN}},
     {...p,tracks:[{id:'track',target:{layerId:'s',area:'param',key:'mode'},frames:[{id:'f',time:0,value:'one',easing:'hold'}]}]}
   ])expect(validateProject(invalid,ctx).ok).toBe(false)
 })
 it('rejects unsupported operations and stale AI plans without applying first op',()=>{
   const p=valid();const before=JSON.stringify(p)
   expect(()=>run(p,[{op:'setParam',layerId:'s',key:'strength',value:.9},{op:'does-not-exist'}])).toThrow()
   expect(()=>previewAIPlan(p,{baseRevision:p.revision-1,operations:[{op:'setParam',layerId:'s',key:'strength',value:.1}],summary:'测试',warnings:[],unsupported:[]},ctx)).toThrow()
   expect(JSON.stringify(p)).toBe(before)
 })
 it('rejects arbitrary extra param object shapes on template swap (null/array)',()=>{
   for(const params of [null,[],false,'']) {
     const p=valid()
     expect(()=>run(p,[{op:'setTemplate',layerId:'s',templateId:'bloom-within',seed:9,params}])).toThrow()
   }
 })
 it('does not accept invalid intermediate param value when later overwritten',()=>{
   const p=valid()
   expect(()=>run(p,[{op:'setParam',layerId:'s',key:'strength',value:99},{op:'setParam',layerId:'s',key:'strength',value:.6}])).toThrow()
 })
 it('does not accept a transient unknown param swept away by later replacement',()=>{
   const p=valid()
   expect(()=>run(p,[{op:'setParam',layerId:'s',key:'UNKNOWN',value:1},{op:'setTemplate',layerId:'s',templateId:'bloom-within',seed:1,params:{strength:.5}}])).toThrow()
 })
 it('export rejects invalid caller duration',()=>{
   expect(()=>assertExportSettings(baseline(),NaN)).toThrow()
 })
 it('large dynamic geometry×frames does not pass unbounded total render budget silently',()=>{
   // 4096^2×1800 frames = 30,198,988,800 pixel samples / 120,795,955,200 bytes RGBA.
   // Resource policy should reject this at the contract/preflight level or require
   // explicit streaming budget proof. Current contract has only independent limits.
   expect(()=>assertExportSettings({...baseline(),viewport:{width:4096,height:4096},end:30,fps:60},30)).toThrow()
 })
})
