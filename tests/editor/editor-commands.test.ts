import {describe,expect,it} from 'vitest'
import type {Asset,Project,PropertyRef,Transform} from '../../src/contracts'
import {applyTransaction,evaluateProjectAt,silentFeatures} from '../../src/contracts'
import {PARAMETER_REGISTRY} from '../../src/renderer/registry'
import {createProject,ProjectHistory} from '../../src/editor/projectModel'
import {addKeyCommand,alignTransforms,angleDelta,authoredTransform,authoredValue,boundedTransform,corners,duplicateCommands,hitTest,makeImageLayer,makeTextLayer,moveKeyCommand,propertyCommands,quantizeTime,reorderIndex,resizeFromCorner,snapDelta,transformCommands} from '../../src/editor/editorCommands'
const ctx={registry:PARAMETER_REGISTRY}
const img:Asset={id:'image-a',kind:'image',name:'local.png',mime:'image/png',byteLength:1800,source:'local',width:640,height:480}
const commit=(p:Project,ops:Parameters<typeof applyTransaction>[2])=>applyTransaction(p,p.revision,ops,ctx).project
const t:Transform={x:500,y:400,width:200,height:100,rotation:30,opacity:1}
const initial=()=>{const p=createProject(ctx,{image:img});const l=makeTextLayer(p);return {p:commit(p,[{op:'addLayer',layer:l}]),id:l.id}}
describe('professional layer and animation command builders',()=>{
 it('creates real text and valid new photo layers using independent IDs and original aspect',()=>{
  const p=createProject(ctx,{image:img}),l=makeTextLayer(p),a=makeImageLayer(p,img)
  expect(a.kind).toBe('image');expect(a.transform.width/a.transform.height).toBeCloseTo(4/3)
  expect(l.kind).toBe('text');expect(l.text.length).toBeGreaterThan(0)
  expect(commit(p,[{op:'addLayer',layer:a},{op:'addLayer',layer:l}]).layers.length).toBe(3)
 })
 it('duplicates an entire authored layer including tracks, fresh IDs, same asset references and no hidden loss',()=>{
  let {p,id}=initial();const target:PropertyRef={layerId:id,area:'transform',key:'x'}
  p=commit(p,[addKeyCommand(p,target,0,ctx,120)])
  p=commit(p,[addKeyCommand(p,target,5,ctx,720)])
  const clone=duplicateCommands(p,id),q=commit(p,clone.ops),original=q.tracks.find(a=>a.target.layerId===id)!,dup=q.tracks.find(a=>a.target.layerId===clone.id)!
  expect(dup.id).not.toBe(original.id);expect(dup.frames.map(f=>[f.time,f.value,f.easing])).toEqual(original.frames.map(f=>[f.time,f.value,f.easing]))
  expect(dup.frames.every(f=>!original.frames.some(o=>o.id===f.id))).toBe(true)
  expect(q.layers.indexOf(q.layers.find(l=>l.id===clone.id)!)).toBe(q.layers.findIndex(l=>l.id===id)+1)
 })
 it('locked layers cannot duplicate, move or author keys; normal visibility and name allowed',()=>{
  let {p,id}=initial();p=commit(p,[{op:'updateLayer',layerId:id,patch:{locked:true}}])
  expect(()=>duplicateCommands(p,id)).toThrow();expect(()=>transformCommands(p,new Map([[id,{x:2}]]),0,ctx)).toThrow();expect(reorderIndex(p,id,1)).toBeUndefined()
  expect(()=>addKeyCommand(p,{layerId:id,area:'transform',key:'x'},0,ctx)).toThrow()
  expect(commit(p,[{op:'updateLayer',layerId:id,patch:{visible:false,name:'隐藏'}}]).layers.find(l=>l.id===id)?.visible).toBe(false)
 })
 it('does not reorder below a scene and cannot normally duplicate a scene',()=>{
  const p=createProject(ctx),l=makeTextLayer(p),q=commit(p,[{op:'addLayer',layer:l}])
  expect(()=>duplicateCommands(q,p.layers[0]!.id)).toThrow()
  expect(reorderIndex(q,l.id,-1)).toBe(1)
 })
 it('authors and samples the current keyed value rather than ignoring edits on a base property',()=>{
  let {p,id}=initial();const target:PropertyRef={layerId:id,area:'transform',key:'x'}
  p=commit(p,[addKeyCommand(p,target,0,ctx,100)]);p=commit(p,[addKeyCommand(p,target,10,ctx,900)])
  expect(authoredValue(p,target,5,ctx)).toBe(500)
  const q=commit(p,propertyCommands(p,target,650,5,ctx))
  expect(q.layers.find(l=>l.id===id)?.transform.x).toBe(p.layers.find(l=>l.id===id)?.transform.x)
  expect(q.tracks[0]?.frames.map(f=>[f.time,f.value])).toEqual([[0,100],[5,650],[10,900]])
  const state=evaluateProjectAt(q,5,silentFeatures(5),ctx.registry).layers.find(l=>l.layer.id===id)
  expect(state?.transform.x).toBe(650)
 })
 it('quantizes to millisecond grid, preserves same-time frame ID and rejects occupied keyframe move atomically',()=>{
  let {p,id}=initial();const target:PropertyRef={layerId:id,area:'transform',key:'opacity'}
  p=commit(p,[addKeyCommand(p,target,1.0004,ctx,.4)])
  const first=p.tracks[0]!.frames[0]!
  p=commit(p,[addKeyCommand(p,target,1.00049,ctx,.7)])
  expect(p.tracks[0]?.frames[0]).toMatchObject({id:first.id,time:1,value:.7})
  p=commit(p,[addKeyCommand(p,target,1.1,ctx,.9)])
  expect(()=>moveKeyCommand(p,p.tracks[0]!,p.tracks[0]!.frames[0]!,1.1)).toThrow()
  expect(quantizeTime(1.0019,1.0015)).toBe(1.001)
 })
 it('continuous transform previews do not mutate history; one commit and one undo restore both group members',()=>{
  const {p,id}=initial(),photo=p.layers[0]!,h=new ProjectHistory(p,ctx),start=JSON.stringify(p.layers)
  for(const n of [20,80,240]){
   const ops=transformCommands(p,new Map([[photo.id,{x:photo.transform.x+n}],[id,{y:500+n}]]),0,ctx)
   const preview=commit(p,ops);expect(preview.layers[0]?.transform.x).toBe(photo.transform.x+n);expect(h.canUndo).toBe(false)
  }
  h.commit(transformCommands(p,new Map([[photo.id,{x:photo.transform.x+240}],[id,{y:740}]]),0,ctx));expect(h.project.revision).toBe(p.revision+1)
  h.undo();expect(JSON.stringify(h.project.layers)).toBe(start);expect(h.canUndo).toBe(false)
 })
 it('gesture split groups keyframed x and base width without altering other keyed properties',()=>{
  let {p,id}=initial(),target:PropertyRef={layerId:id,area:'transform',key:'x'}
  p=commit(p,[addKeyCommand(p,target,0,ctx,100)]);p=commit(p,[addKeyCommand(p,target,10,ctx,300)])
  const q=commit(p,transformCommands(p,new Map([[id,{x:270,width:460}]]),5,ctx))
  const layer=q.layers.find(l=>l.id===id)!
  expect(layer.transform.width).toBe(460);expect(authoredTransform(q,layer,5,ctx).x).toBe(270);expect(q.tracks[0]?.frames).toHaveLength(3)
 })
 it('bounds finite transforms to contract limits',()=>{
  const p=createProject(ctx),r=boundedTransform(p,{x:1e8,y:-1e8,width:0,height:999999,rotation:4444,opacity:-1})
  expect(r).toEqual({x:7680,y:-7680,width:.001,height:7680,rotation:3600,opacity:0})
 })
})
describe('canvas geometry',()=>{
 it('hit tests rotated boxes in actual local stage coordinates',()=>{expect(hitTest(t,{x:500,y:400})).toBe(true);expect(hitTest(t,{x:600,y:450})).toBe(false);expect(hitTest(t,{x:580,y:446})).toBe(true)})
 it('rotated resize keeps opposite corner fixed, with optional aspect lock',()=>{
  const r=resizeFromCorner(t,{x:80,y:25},'se',true),a=corners(t)[0]!,b=corners(r)[0]!
  expect(a.x).toBeCloseTo(b.x);expect(a.y).toBeCloseTo(b.y);expect(r.width/r.height).toBeCloseTo(t.width/t.height)
 })
 it('rotation is shortest signed angle through wrap',()=>expect(angleDelta({x:0,y:0},{x:-1,y:.01},{x:-1,y:-.01})).toBeCloseTo(1.1459,3))
 it('snaps group bound to stage center/edges and another layer guide',()=>{
  const a={...t,x:100,y:100,width:40,height:40,rotation:0},b={...a,x:200},stage={width:1000,height:500}
  const result=snapDelta([a,b],{x:347,y:-79},stage,6)
  expect(result.delta).toEqual({x:350,y:-80});expect(result.guideX).toBe(500);expect(result.guideY).toBe(0)
  const other=snapDelta([a],{x:97,y:0},stage,6,[b]);expect(other.delta.x).toBe(100);expect(other.guideX).toBe(180)
 })
 it('aligns a single rotated layer to stage and multiple layers to common bound without mutation',()=>{
  const a={...t},b={...t,x:740,y:480}
  const single=alignTransforms(new Map([['a',a]]),{width:1000,height:500},'center-x')
  expect(single.get('a')?.x).toBeCloseTo(500)
  const group=alignTransforms(new Map([['a',a],['b',b]]),{width:1000,height:500},'left')
  expect(group.get('a')?.x).toBeCloseTo(500);expect(group.get('b')?.x).toBeCloseTo(500);expect(b.x).toBe(740)
 })
})
