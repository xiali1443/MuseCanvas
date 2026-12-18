/** Independent source-level invariants; supplemental to real editor/IDB UI. */
import {describe,it,expect} from 'vitest'
import {applyTransaction,evaluateProjectAt,restoreContent,silentFeatures} from '../../src/contracts'
import type {Asset,BaseLayer,Command,Project,ImageLayer,KeyframeTrack,Easing} from '../../src/contracts'
import {PARAMETER_REGISTRY} from '../../src/renderer/registry'
const ctx={registry:PARAMETER_REGISTRY,builtinKeys:new Set<string>()}
const img=(id:string):Asset=>({id,name:id+'.png',kind:'image',mime:'image/png',byteLength:128,source:'local',width:160,height:96})
const layer=(id:string,assetId:string):ImageLayer=>({
 id,name:id,visible:true,locked:false,kind:'image',assetId,fit:'contain',transform:{x:300,y:250,width:160,height:96,rotation:0,opacity:1},blendMode:'normal',range:{start:0,end:20},params:{}
})
const p0=():Project=>({schemaVersion:1,id:'qa-project-v03',revision:10,title:'Independent v0.3',seed:7,canvas:{width:960,height:540,background:'#13191f'},duration:20,audioAssetId:null,assets:[img('asset-a'),img('asset-b')],layers:[layer('la','asset-a'),layer('lb','asset-b')],tracks:[],audioMappings:[],timeline:{loop:{start:0,end:20,enabled:false}}})
const run=(p:Project,ops:readonly Command[])=>applyTransaction(p,p.revision,ops,ctx).project
const target={layerId:'la',area:'transform',key:'x'} as const
const f=(id:string,time:number,value:number,easing:Easing='linear')=>({id,time,value,easing})
function trackCommands(easing:Easing='linear'):Command[]{return [
 {op:'upsertKeyframe',trackId:'tx',target,frame:f('kf0',1,300,easing)},
 {op:'upsertKeyframe',trackId:'tx',target,frame:f('kf1',5,700)}
]}
const actualX=(p:Project,t:number)=>evaluateProjectAt(p,t,silentFeatures(t),ctx.registry).layers.find(l=>l.layer.id==='la')!.transform.x
describe('Independent v0.3 shared authoring invariants',()=>{
 it('real authored values sample exact hand-computed linear and all easing midpoints',()=>{
  // At 3s, fraction=.5 on [1,5]; positions expected 300/500/400/600/500.
  for (const [ease,expected] of [['hold',300],['linear',500],['ease-in',400],['ease-out',600],['ease-in-out',500]] as const) {
   const p=run(p0(),trackCommands(ease));const s=JSON.stringify(p)
   expect(actualX(p,0)).toBe(300);expect(actualX(p,3)).toBe(expected);expect(actualX(p,5)).toBe(700);expect(actualX(p,18)).toBe(700)
   expect(actualX(p,3)).toBe(expected);expect(JSON.stringify(p)).toBe(s)
  }
 })
 it('keyframe moves retain identity, chronological ordering; duplicate time is atomic rejection',()=>{
  const p=run(p0(),trackCommands());const moved=run(p,[{op:'upsertKeyframe',trackId:'tx',target,frame:f('kf0',7,300)}])
  expect(moved.tracks[0]!.frames.map(k=>[k.id,k.time])).toEqual([['kf1',5],['kf0',7]])
  expect(actualX(moved,6)).toBe(500)
  const snapshot=JSON.stringify(moved)
  expect(()=>run(moved,[{op:'upsertKeyframe',trackId:'tx',target,frame:f('kf0',5,999)}])).toThrow()
  expect(JSON.stringify(moved)).toBe(snapshot)
 })
 it('deleting final key removes track and returns to base',()=>{
  const p=run(p0(),trackCommands())
  const q=run(p,[{op:'removeKeyframe',trackId:'tx',frameId:'kf0'},{op:'removeKeyframe',trackId:'tx',frameId:'kf1'}])
  expect(q.tracks).toEqual([]);expect(actualX(q,4)).toBe(300);expect(q.revision).toBe(p.revision+1)
 })
 it('remove layer cleans only its linked tracks, undo restores references without reusing stale revision',()=>{
  const p=run(p0(),trackCommands())
  const q=run(p,[{op:'removeLayer',layerId:'la'}]);expect(q.layers.map(l=>l.id)).toEqual(['lb']);expect(q.tracks).toEqual([])
  const restored=restoreContent(q,p,ctx)
  expect(restored.revision).toBe(q.revision+1);expect(restored.layers).toEqual(p.layers);expect(restored.tracks).toEqual(p.tracks)
  expect(actualX(restored,3)).toBe(500)
  expect(()=>applyTransaction(restored,p.revision,[{op:'removeLayer',layerId:'lb'}],ctx)).toThrow()
 })
 it('locked layer cannot transform, reorder or edit animation; explicit visibility/unlock remain valid',()=>{
  const p=run(run(p0(),trackCommands()),[{op:'updateLayer',layerId:'la',patch:{locked:true}}])
  const s=JSON.stringify(p)
  for(const op of [
   {op:'updateLayer',layerId:'la',patch:{transform:{...p.layers[0]!.transform,x:700}}},
   {op:'reorderLayer',layerId:'la',index:1},
   {op:'removeLayer',layerId:'la'},
   {op:'upsertKeyframe',trackId:'tx',target,frame:f('kf0',1,600)},
  ] as const)expect(()=>run(p,[op])).toThrow()
  expect(JSON.stringify(p)).toBe(s)
  const q=run(p,[{op:'updateLayer',layerId:'la',patch:{visible:false}}]);expect(q.layers[0]!.visible).toBe(false)
  const restored=run(q,[{op:'updateLayer',layerId:'la',patch:{locked:false}}]);expect(restored.layers[0]!.locked).toBe(false)
 })
 it('reflow changes base, keyframe position and dimensions consistently in logical stage coordinates',()=>{
  const p=run(p0(),trackCommands())
  const q=run(p,[{op:'setCanvas',canvas:{width:540,height:960,background:'#13191f'},reflow:'preserve-relative'}])
  // sx=.5625, sy=16/9, dimension scale=min(sx,sy); x track and centers change.
  expect(q.layers[0]!.transform.x).toBe(168.75)
  expect(q.layers[0]!.transform.y).toBeCloseTo(444.44444444,6)
  expect(q.layers[0]!.transform.width).toBe(90)
  expect(q.layers[0]!.transform.height).toBe(54)
  expect(actualX(q,3)).toBe(281.25)
  expect(p.canvas).toEqual({width:960,height:540,background:'#13191f'})
 })
 it('at most one transaction revision for multiple transform patches; unchanged project keeps same identity/revision',()=>{
  const p=p0();const t0=p.layers[0]!.transform;const t1=p.layers[1]!.transform
  const q=run(p,[
   {op:'updateLayer',layerId:'la',patch:{transform:{...t0,x:500}}},
   {op:'updateLayer',layerId:'lb',patch:{transform:{...t1,x:600}}}
  ])
  expect(q.revision).toBe(11);expect(q.layers.map(l=>l.transform.x)).toEqual([500,600])
  expect(p.layers.map(l=>l.transform.x)).toEqual([300,300])
  const unchanged=applyTransaction(q,q.revision,[{op:'updateLayer',layerId:'la',patch:{name:'la'}}],ctx)
  expect(unchanged.changed).toBe(false);expect(unchanged.project).toBe(q)
 })
})
