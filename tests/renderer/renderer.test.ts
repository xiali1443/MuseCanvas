import {describe,expect,it} from 'vitest'
import {hash01} from '../../src/renderer/math'
import {WhaleGeometry,deformWhaleVertex,WHALE_ANCHORS,type WhaleMotion} from '../../src/scenes/whaleGeometry'
import {silentFeatures} from '../../src/contracts/audio'
import {parseLRC,lyricAt} from '../../src/renderer/text'
import {PARAMETER_REGISTRY,IMPLEMENTED_EFFECT_IDS,IMPLEMENTED_TEMPLATE_IDS} from '../../src/renderer/registry'
import {EFFECT_IDS,TEMPLATE_IDS} from '../../src/contracts/types'

const neutral:WhaleMotion={timeSec:0,seed:63,speed:1,bodyFlex:0,tailStroke:0,finSway:0,audioResponse:0,features:silentFeatures(0),motion:'normal'}
const full={...neutral,bodyFlex:.9,tailStroke:.9,finSway:.9,audioResponse:1}
const loud={...silentFeatures(3),low:1,mid:1,high:1,energy:1}
const at=(key:keyof typeof WHALE_ANCHORS.diagnostic,input:WhaleMotion)=>deformWhaleVertex(WHALE_ANCHORS.diagnostic[key],2,input)
const distance=(a:{x:number;y:number;z:number},b:{x:number;y:number;z:number})=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)

describe('renderer deterministic geometry',()=>{
 it('indexed hash reproducible and bounded for many particles',()=>{
  for(let i=0;i<1000;i++){const r=hash01(381,i,2);expect(r).toBe(hash01(381,i,2));expect(r).toBeGreaterThanOrEqual(0);expect(r).toBeLessThan(1)}
  expect(hash01(381,2,0)).not.toBe(hash01(381,2,1))
 })
 it('neutral controls yield same coordinates at different times',()=>{
  for(const k of Object.keys(WHALE_ANCHORS.diagnostic) as (keyof typeof WHALE_ANCHORS.diagnostic)[])expect(at(k,neutral)).toEqual(at(k,{...neutral,timeSec:29}))
 })
 it('tailStroke independently alters caudal region, not head or front fin',()=>{
  const moving={...neutral,tailStroke:1,timeSec:2.7}
  expect(distance(at('tail',neutral),at('tail',moving))).toBeGreaterThan(.005)
  expect(at('head',neutral)).toEqual(at('head',moving))
  expect(at('fin',neutral)).toEqual(at('fin',moving))
 })
 it('finSway changes the pectoral joint zone without shifting head/tail',()=>{
  const moving={...neutral,finSway:1,timeSec:2.7}
  expect(distance(at('fin',neutral),at('fin',moving))).toBeGreaterThan(.005)
  expect(at('head',neutral)).toEqual(at('head',moving))
  expect(at('tail',neutral)).toEqual(at('tail',moving))
 })
 it('bodyFlex creates a travel wave, not a uniform translation',()=>{
  const moving={...neutral,bodyFlex:1,timeSec:2.7}
  const tailDist=distance(at('tail',neutral),at('tail',moving))
  const headDist=distance(at('head',neutral),at('head',moving))
  expect(tailDist).toBeGreaterThan(headDist)
  expect(distance(at('body',neutral),at('body',moving))).toBeGreaterThan(0)
 })
 it('native music response is adjustable, true features modulate only when response nonzero',()=>{
  const first={...full,timeSec:3,features:silentFeatures(3)}
  const second={...first,features:loud}
  expect(distance(at('tail',first),at('tail',second))).toBeGreaterThan(.00001)
  expect(at('fin',{...first,audioResponse:0})).toEqual(at('fin',{...second,audioResponse:0}))
 })
 it('reduced intrinsic motion ignores time and features',()=>{
  const first={...full,motion:'reduced' as const,timeSec:0}
  const second={...first,timeSec:3,features:loud}
  for(const k of Object.keys(WHALE_ANCHORS.diagnostic) as (keyof typeof WHALE_ANCHORS.diagnostic)[])expect(at(k,first)).toEqual(at(k,second))
 })
 it('GPU-bound real position buffer recreates identical vertices after seek',()=>{
  const mesh=new WhaleGeometry(2)
  try{
   mesh.update(full);const first=Float32Array.from(mesh.geometry.attributes.position.array as Float32Array)
   mesh.update({...full,timeSec:9});const other=Float32Array.from(mesh.geometry.attributes.position.array as Float32Array)
   expect(other).not.toEqual(first)
   mesh.update(full);expect(mesh.geometry.attributes.position.array).toEqual(first)
   expect(mesh.vertices).toBeGreaterThan(3000)
  }finally{mesh.dispose()}
 })
 it('no degenerate or flipped planar triangles in sampled normal-motion envelope',()=>{
  const mesh=new WhaleGeometry(2)
  try{
   const index=mesh.geometry.index!.array,positions=mesh.geometry.attributes.position
   let min=Infinity,where=''
   for(const seed of [1,63,6312,44449])for(const time of [0,.8,2.7,5.4,8.2,14,27,45]){
    mesh.update({...full,bodyFlex:1,tailStroke:1,finSway:1,seed,timeSec:time,features:loud})
    for(let i=0;i<index.length;i+=3){const ia=index[i]!,ib=index[i+1]!,ic=index[i+2]!
     const aX=positions.getX(ia),aY=positions.getY(ia),bX=positions.getX(ib),bY=positions.getY(ib),cX=positions.getX(ic),cY=positions.getY(ic)
     const signed=(bX-aX)*(cY-aY)-(bY-aY)*(cX-aX)
     if(signed<min){min=signed;where=JSON.stringify({seed,time,triangle:i/3,uv:[mesh.geometry.attributes.uv.getX(ia),1-mesh.geometry.attributes.uv.getY(ia)]})}
    }
   }
   expect(min,where).toBeGreaterThan(0.00001)
  }finally{mesh.dispose()}
 })
})

describe('renderer active capability/lyrics contract',()=>{
 it('explicit supported IDs are non-empty and pending IDs intentionally have no controls',()=>{
  for(const id of TEMPLATE_IDS)expect(Object.keys(PARAMETER_REGISTRY[id]).length>0).toBe(IMPLEMENTED_TEMPLATE_IDS.includes(id))
  for(const id of EFFECT_IDS)expect(Object.keys(PARAMETER_REGISTRY[id]).length>0).toBe(IMPLEMENTED_EFFECT_IDS.includes(id))
  expect(PARAMETER_REGISTRY['deep-sea']).toHaveProperty('tailStroke')
  expect(PARAMETER_REGISTRY['deep-sea']).not.toHaveProperty('pulseStrength')
 })
 it('lyric timestamps sorted, multiple stamps, exact before/after boundaries',()=>{
  const rows=parseLRC('[ar:someone]\n[00:03.50][00:10.500]光\r\n[00:00.00]鲸\n[00:61.0]invalid')
  expect(rows).toEqual([{time:0,text:'鲸'},{time:3.5,text:'光'},{time:10.5,text:'光'}])
  expect(lyricAt(rows,-.1)).toBeUndefined();expect(lyricAt(rows,3.499)?.text).toBe('鲸');expect(lyricAt(rows,3.5)?.text).toBe('光')
 })
})
