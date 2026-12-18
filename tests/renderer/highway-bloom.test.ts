import {describe,expect,it} from 'vitest'
import type {SceneFrame} from '../../src/renderer/sceneTypes'
import {silentFeatures} from '../../src/contracts/audio'
import {afterglowParams,roadFrame,projectRoad,ROAD_HORIZON,cirrusSolarExclusion,CIRRUS_SUN_MASK} from '../../src/scenes/afterglow-highway/state'
import {bloomFrame,bloomParticles,bloomParams} from '../../src/scenes/bloom-within/state'
import {makePetals,PETAL_COUNT} from '../../src/scenes/bloom-within/geometry'
import {layerGrid,layerDeform,bloomCamera,projectLayer,PETAL_LAYER_COUNT} from '../../src/scenes/bloom-within/layerGeometry'
import {petalLayers} from '../../src/scenes/bloom-within/petalLayers'

const f=(partial:Partial<SceneFrame>={}):SceneFrame=>({timeSec:5,seed:7431,params:{},audio:silentFeatures(5),aspect:16/9,pixelHeight:540,quality:'high',motion:'normal',...partial})
const loud={...silentFeatures(5),low:1,energy:1,mid:1,high:1,beatPulse:1}

describe('Afterglow Highway — fixed physical route',()=>{
 it('exposes only valid authored parameters',()=>{
  expect(Object.keys(afterglowParams)).toEqual(['driveSpeed','sunTint','sunGlow','wetness','cloudDrift','roadsideDensity','audioResponse'])
  expect(roadFrame(f()).sunTint).toBe(afterglowParams.sunTint.default)
 })
 it('fixed time and seed are independent of seeks/render order',()=>{
  const a=roadFrame(f());roadFrame(f({timeSec:90}));expect(roadFrame(f())).toEqual(a)
  expect(roadFrame(f({seed:7})).markers).not.toEqual(a.markers)
 })
 it('returns bounded camera projection and fixed horizon',()=>{
  const near=projectRoad(2,0,5,16/9),far=projectRoad(2,0,1000,16/9)
  expect(near.x).toBeGreaterThan(far.x);expect(far.y).toBeCloseTo(ROAD_HORIZON,2)
  expect(projectRoad(0,0,10,9/16).x).toBe(.5)
 })
 it('drive speed and reduced motion only change forward distance; audio not route',()=>{
  const d=roadFrame(f()),quiet=roadFrame(f({motion:'reduced'}))
  expect(quiet.travel).toBe(0)
  expect(roadFrame(f({motion:'reduced',timeSec:93,audio:loud}))).toEqual(quiet)
  expect(roadFrame(f({motion:'reduced',params:{wetness:0}})).reflection).toBe(0)
  expect(roadFrame(f({params:{driveSpeed:0}})).travel).toBe(0)
  const on=roadFrame(f({audio:loud}));expect(on.travel).toBe(d.travel);expect(on.markers).toEqual(d.markers)
  expect(on.reflection).toBeGreaterThan(d.reflection);expect(on.carPulse).toBeGreaterThan(d.carPulse)
 })
 it('all independent motion/material controls have an actual measured effect',()=>{
  expect(roadFrame(f({params:{cloudDrift:0}})).drift).toBe(0)
  expect(roadFrame(f({params:{roadsideDensity:0}})).markers).toEqual([])
  expect(roadFrame(f({params:{wetness:0}})).reflection).toBe(0)
  expect(roadFrame(f({params:{sunGlow:0}})).glow).toBe(0)
  const no=roadFrame(f({params:{audioResponse:0},audio:loud})),silent=roadFrame(f({params:{audioResponse:0}}))
  expect(no).toEqual(silent)
 })
 it('high authored reflection responds to real quiet and treble features without lowering existing beats',()=>{
  // C3 independent PCM fixture values from analyzePCM/sampleAt at 3.16s
  // (48 kHz source; browser may natively decode to another rate).
  const quiet={...silentFeatures(3.16),energy:.26700592041015625,low:.22155743837356567,high:.0699043869972229}
  const treble={...silentFeatures(3.16),energy:.9999686479568481,low:.0002691520203370601,high:.9999679327011108}
  const beat={...silentFeatures(3.16),energy:.3740653395652771,low:.19153748452663422,beatPulse:.9754889011383057}
  const peak={...silentFeatures(3.16),energy:.9999694228172302,low:.8079320192337036,high:.3024083077907562}
  const wet=afterglowParams.wetness.default
  const states=[quiet,treble,beat,peak].map(audio=>roadFrame(f({timeSec:3.16,params:{audioResponse:1},audio})))
  expect(states[0]!.reflection).toBeCloseTo(.6893265682711003,10)
  expect(states[1]!.reflection).toBeCloseTo(.7339888775231835,10)
  expect(states[2]!.reflection).toBe(wet*(1+.18*beat.low+.07*beat.beatPulse))
  expect(states[3]!.reflection).toBeCloseTo(.7812,10)
  for(const [i,audio] of [quiet,treble,beat,peak].entries()){
   const s=states[i]!,legacy=wet*(1+.18*audio.low+.07*audio.beatPulse)
   expect(s.reflection).toBeGreaterThanOrEqual(legacy)
   expect(s.reflection).toBeLessThanOrEqual(wet*1.25)
   expect(s.glow).toBe(afterglowParams.sunGlow.default*(1+.13*audio.energy))
   expect(s.carPulse).toBe(1+.18*audio.beatPulse+.08*audio.energy)
   const silent=roadFrame(f({timeSec:3.16,params:{audioResponse:1}}))
   for(const key of ['travel','markers','carX','carZ','dashZ','sunTint','drift'] as const)expect(s[key]).toEqual(silent[key])
  }
 })
 it('keeps exact legacy low/default response and exact no-audio/reduced gates',()=>{
  const profile={...silentFeatures(5),low:.23,energy:.27,high:.07,beatPulse:.19}
  const wet=afterglowParams.wetness.default
  for(const response of [0,.1,.32]){
   const s=roadFrame(f({params:{audioResponse:response},audio:profile}))
   expect(s.reflection).toBe(wet*(1+.18*(profile.low*response)+.07*(profile.beatPulse*response)))
  }
  expect(roadFrame(f({audio:profile}))).toEqual(roadFrame(f({params:{audioResponse:.32},audio:profile})))
  expect(roadFrame(f({params:{audioResponse:1}}))).toEqual(roadFrame(f({params:{audioResponse:0}})))
  expect(roadFrame(f({params:{audioResponse:1},motion:'reduced',audio:loud}))).toEqual(roadFrame(f({params:{audioResponse:1},motion:'reduced'})))
  expect(roadFrame(f({params:{audioResponse:1,wetness:0},audio:loud})).reflection).toBe(0)
  expect(roadFrame(f({params:{audioResponse:1},audio:loud})).reflection).toBe(wet*1.25)
  const invalid={...silentFeatures(5),high:Infinity,energy:NaN,low:-1,beatPulse:NaN}
  expect(roadFrame(f({params:{audioResponse:1},audio:invalid}))).toEqual(roadFrame(f({params:{audioResponse:1}})))
 })
  it('excludes only the shifted source solar cap with authored or long-travel gating',()=>{
  const value=(cloudDrift:number,motion:SceneFrame['motion']='normal',timeSec=5)=>cirrusSolarExclusion(f({params:{cloudDrift},motion,timeSec}))
  expect(cirrusSolarExclusion(f())).toBe(0)
  for(const v of [0,.2,.35,NaN,Infinity])expect(value(v)).toBe(0)
  expect(value(.375)).toBeCloseTo(.5,12)
  expect(value(.4)).toBeCloseTo(1,12)
  expect(value(1)).toBe(1)
  expect(value(1,'reduced',120)).toBe(0)
  expect(value(0,'normal',120)).toBe(0)
  for(const t of [0,3.16,6.16,12,22.5,26.4])expect(value(.35,'normal',t)).toBe(0)
  expect(value(.35,'normal',64.29)).toBe(1)
  expect(value(.2,'normal',120)).toBe(1)
  expect(value(.35,'normal',38)).toBeGreaterThan(0)
  expect(value(.35,'normal',38)).toBeLessThan(1)
  // Actual alpha-visible solar cap from original immutable cutout.
  const cap=(x:number,y:number)=>Math.hypot((x+.5-836)/941,1-(y+.5)/941-.547)
  for(const [x,y] of [[825,313],[843,313],[777,328],[892,328],[784,324],[884,324]])expect(cap(x!,y!)).toBeLessThan(CIRRUS_SUN_MASK.inner)
  expect(.121213+2/941).toBeLessThan(CIRRUS_SUN_MASK.inner)
  expect(cap(500,314)).toBeGreaterThan(CIRRUS_SUN_MASK.outer)
  expect(cap(1000,320)).toBeGreaterThan(CIRRUS_SUN_MASK.outer)
  expect(cap(836,230)).toBeGreaterThan(CIRRUS_SUN_MASK.outer)
  expect(CIRRUS_SUN_MASK.outer).toBeGreaterThan(CIRRUS_SUN_MASK.inner)
 })
  it('quality changes object counts without moving camera; invalid values use bounds or defaults',()=>{
  const high=roadFrame(f({params:{roadsideDensity:1}})),low=roadFrame(f({quality:'low',params:{roadsideDensity:1}}))
  expect(high.markers.length).toBeGreaterThan(low.markers.length)
  expect(high.carZ).toBe(low.carZ)
  const bad=roadFrame(f({params:{driveSpeed:Infinity,wetness:NaN,sunGlow:900,sunTint:'broken'}}))
  expect(bad.travel).toBeCloseTo(5*afterglowParams.driveSpeed.default);expect(bad.glow).toBeLessThanOrEqual(1)
  expect(bad.sunTint).toBe(afterglowParams.sunTint.default)
 })
})

describe('Bloom Within — deterministic petal and pollen state',()=>{
 it('defines each authored material, movement and density control',()=>{
  expect(Object.keys(bloomParams)).toEqual(['petalColor','openness','breathingSpeed','edgeFlutter','backlight','pollenDensity','pollenDrift','audioResponse'])
 })
 it('preserved 3D research geometry contains 24 separate curved topology patches',()=>{
  const hi=makePetals(50,30),lo=makePetals(23,15)
  expect(hi.attributes.position?.count).toBe(PETAL_COUNT*51*31)
  expect(hi.index?.count).toBe(PETAL_COUNT*50*30*6)
  expect(lo.attributes.position!.count).toBeLessThan(hi.attributes.position!.count)
  // A distinct shape + style per petal; vertices are posed in the vertex shader.
  const shap=hi.attributes.aShape!
  expect(shap.getX(0)).not.toBe(shap.getX(51*31))
  hi.dispose();lo.dispose()
 })
 it('default has nineteen unique individually traced surface textures and quality grids',()=>{
  expect(PETAL_LAYER_COUNT).toBe(19)
  expect(new Set(petalLayers.map(p=>p.url)).size).toBe(19)
  expect(petalLayers.filter(p=>p.name==='gold-stamens')).toHaveLength(1)
  const l=petalLayers[5]!,high=layerGrid(l,'high'),low=layerGrid(l,'low')
  expect(high.attributes.position!.count).toBeGreaterThan(low.attributes.position!.count)
  high.dispose();low.dispose()
 })
 it('actual grid mesh deformation anchors roots, varies independently by layer and keeps heart in all aspects',()=>{
  const l=petalLayers[5]!,st=bloomFrame(f())
  const root=layerDeform(l,l.rootX,l.rootY,st,5)
  expect(root.x).toBeCloseTo(l.rootX/941);expect(root.y).toBeCloseTo(1-l.rootY/941)
  const tip=layerDeform(l,l.left+l.width*.5,l.top,st,5)
  const closed=layerDeform(l,l.left+l.width*.5,l.top,bloomFrame(f({params:{openness:0}})),5)
  expect(closed).not.toEqual(tip)
  const shut=bloomFrame(f({params:{openness:0,edgeFlutter:1},timeSec:60}))
  const pinnedTop=layerDeform(l,880,0,shut,5),pinnedBottom=layerDeform(l,850,941,shut,5)
  expect(pinnedTop.y).toBeCloseTo(1);expect(pinnedTop.x).toBeCloseTo(880/941)
  expect(pinnedBottom.y).toBeCloseTo(0);expect(pinnedBottom.x).toBeCloseTo(850/941)
  expect(bloomCamera(9/16).scale).toBe(1)

  const other=layerDeform(l,l.left+l.width*.5,l.top,st,6)
  expect(other).not.toEqual(tip)
  for(const aspect of [16/9,9/16,1,4/5]){
   const pt=projectLayer(955/941,1-500/941,bloomCamera(aspect))
   expect(pt.x).toBeGreaterThan(.35);expect(pt.x).toBeLessThan(.65)
   expect(pt.y).toBeGreaterThan(.30);expect(pt.y).toBeLessThan(.70)
  }
 })
 it('controls and audio act on independent petal opening, rim, transmitted light and pollen',()=>{
  const base=bloomFrame(f()),on=bloomFrame(f({audio:loud}))
  expect(on.openness).toBeGreaterThan(base.openness);expect(on.flutter).toBeGreaterThan(base.flutter)
  expect(on.backlight).toBeGreaterThan(base.backlight);expect(on.centerLight).toBeGreaterThan(base.centerLight)
  expect(bloomFrame(f({params:{openness:0}})).openness).toBeLessThan(base.openness)
  expect(bloomFrame(f({params:{edgeFlutter:0}})).flutter).toBe(0)
  expect(bloomFrame(f({params:{backlight:0}})).backlight).toBe(0)
  expect(bloomFrame(f({params:{pollenDensity:0}})).pollenCount).toBe(0)
  expect(bloomFrame(f({params:{petalColor:'#2255AA'}})).petalColor).toBe('#2255AA')
 })
 it('zero audio response is genuinely silent, invalid params use finite defaults',()=>{
  const no=f({params:{audioResponse:0}}),l=f({params:{audioResponse:0},audio:loud})
  expect(bloomFrame(l)).toEqual(bloomFrame(no))
  const bad=bloomFrame(f({params:{openness:NaN,edgeFlutter:Infinity,backlight:-10,petalColor:'bad'}}))
  expect(Number.isFinite(bad.openness)).toBe(true);expect(bad.backlight).toBe(0);expect(bad.petalColor).toBe(bloomParams.petalColor.default)
 })
 it('particle lifecycles are seek deterministic and lower quality reduces count',()=>{
  const a=f(),s=bloomFrame(a),pts=bloomParticles(a,s);expect(pts.length).toBe(s.pollenCount);expect(pts.length).toBeGreaterThan(0)
  const other=f({timeSec:20});bloomParticles(other,bloomFrame(other))
  expect(bloomParticles(a,bloomFrame(a))).toEqual(pts)
  expect(bloomParticles(other,bloomFrame(other))).not.toEqual(pts)
  const reduced=f({motion:'reduced'}),r=bloomFrame(reduced);expect(r.t).toBe(0)
  expect(bloomFrame(f({motion:'reduced',timeSec:89,audio:loud}))).toEqual(r)
  expect(bloomFrame(f({motion:'reduced',params:{openness:0}})).openness).toBe(0)
  expect(bloomFrame(f({quality:'low'})).pollenCount).toBeLessThan(s.pollenCount)
  const frozen=f({params:{pollenDrift:0}}),frozenLater=f({timeSec:77,params:{pollenDrift:0}})
  expect(bloomParticles(frozen,bloomFrame(frozen))).toEqual(bloomParticles(frozenLater,bloomFrame(frozenLater)))
  expect(pts.every(p=>Number.isFinite(p.x+p.y+p.z+p.alpha+p.size)&&p.alpha>=0&&p.alpha<=1)).toBe(true)
  // Default small motes retain their original size; author-selected high
  // drift receives a perceptible but bounded visibility/trajectory lift.
  const maxDrift=f({params:{pollenDrift:1}}),fast=bloomParticles(maxDrift,bloomFrame(maxDrift))
  expect(fast.length).toBe(pts.length)
  expect(fast[0]!.size).toBeCloseTo(pts[0]!.size*1.70)
  expect(fast[0]!.y).not.toBe(pts[0]!.y)
  const calm=f({motion:'reduced',params:{pollenDrift:1}}),calmLater=f({motion:'reduced',timeSec:99,params:{pollenDrift:1},audio:loud})
  expect(bloomParticles(calm,bloomFrame(calm))).toEqual(bloomParticles(calmLater,bloomFrame(calmLater)))

 })
})
