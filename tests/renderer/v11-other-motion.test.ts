import { describe, expect, it } from 'vitest'
import type { SceneFrame } from '../../src/renderer/sceneTypes'
import { moonMotion, moonPair, galaxyVisibleFlow, terrainVisibleFlow, moonAudioAccents } from '../../src/scenes/two-moons/geometry'
import { bloomFrame, bloomParticles } from '../../src/scenes/bloom-within/state'
import { layerDeform, petalSeamWind } from '../../src/scenes/bloom-within/layerGeometry'
import { petalLayers } from '../../src/scenes/bloom-within/petalLayers'

const zero={time:0,energy:0,low:0,mid:0,high:0,onset:0,beatPulse:0,spectrum:Array(32).fill(0)}
const loud={...zero,energy:1,low:.82,mid:.55,high:.35,onset:.71,beatPulse:.9}
const frame=(over:Partial<SceneFrame>={}):SceneFrame=>({timeSec:1.2,aspect:16/9,pixelHeight:285,
 seed:184,quality:'balanced',motion:'normal',params:{},audio:zero,...over})
const distance=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y)
const sampleTimes=Array.from({length:8},(_,i)=>1.2+i*1.1)

describe('V1.1 Two Moons — visible motion with safe scale and boundaries',()=>{
 it('a default silent near moon travels several compact-preview pixels every sample interval',()=>{
  // Existing original native QA sampled t=1.2..6.7 seconds at 507×285.
  // Size and time are stage-height units; this is a geometry witness,
  // not a GPU pixel measurement or a claim of visual approval.
  for(const seed of [0,184,2198,26265]){
   const poses=sampleTimes.map(timeSec=>moonPair(16/9,moonMotion(frame({seed,timeSec}))))
   let path=0,farPath=0
   for(let i=1;i<poses.length;i++){
    const a=poses[i-1]!,b=poses[i]!
    expect(distance(a.near,b.near)*285).toBeGreaterThan(3)
    expect(distance(a.far,b.far)*285).toBeGreaterThan(2.5)
    path+=distance(a.near,b.near)*285;farPath+=distance(a.far,b.far)*285
   }
   expect(path).toBeGreaterThan(22);expect(farPath).toBeGreaterThan(19)
   expect(path).not.toBeCloseTo(farPath,1)
  }
 })
 it('full discs never clip or overlap even at extreme controls and arbitrary phases',()=>{
  for(const aspect of [21/9,16/9,4/3,1,4/5,9/16,390/844])for(const seed of [0,8,76,2198])
   for(let timeSec=0;timeSec<240;timeSec+=.71)for(const moonScale of [0,1]){
    const poses=moonPair(aspect,moonMotion(frame({aspect,seed,timeSec,params:{moonScale,moonOrbitSpeed:2,moonLibration:1}})))
    for(const p of [poses.near,poses.far]){
     expect(Math.abs(p.x)+p.radius).toBeLessThan(aspect/2)
     expect(Math.abs(p.y)+p.radius).toBeLessThan(.5)
    }
    expect(distance(poses.near,poses.far)).toBeGreaterThan(poses.near.radius+poses.far.radius+.015)
    expect(Math.abs(poses.near.yaw)).toBeLessThanOrEqual(.145)
   }
 })
 it('air and reflection default motion do not depend on manufactured music',()=>{
  expect(galaxyVisibleFlow(.4,1)).toBeGreaterThan(.6)
  expect(terrainVisibleFlow(.32,1)).toBeGreaterThan(.5)
  for(const f of [galaxyVisibleFlow,terrainVisibleFlow]){
   expect(f(0,1)).toBe(0);expect(f(NaN,1)).toBe(0)
   expect(f(1,1)).toBe(1)
   expect(f(1,0)).toBe(0)
   let prev=0
   for(let i=0;i<=100;i++){const v=f(i/100,1);expect(v).toBeGreaterThanOrEqual(prev);prev=v}
  }
  const a=moonMotion(frame({params:{audioResponse:0}})),b=moonMotion(frame({audio:loud,params:{audioResponse:0}}))
  expect(a).toEqual(b)
  expect(moonPair(16/9,a)).toEqual(moonPair(16/9,b))
  expect(moonAudioAccents(frame({audio:{...zero,beatPulse:1,onset:1},params:{audioResponse:1}}))).toEqual({lunar:0,galaxy:0,beat:0})
  const restA=moonMotion(frame({motion:'reduced'})),restB=moonMotion(frame({motion:'reduced',timeSec:99,audio:loud}))
  expect(restA).toEqual(restB)
  expect(moonPair(9/16,restA)).toEqual(moonPair(9/16,restB))
 })
})

describe('V1.1 Bloom Within — separately rooted petal wind and visible motes',()=>{
 it('several real outer and inner petal landmarks move perceptibly at default silent settings',()=>{
  // Measured locations inside real layer opacity masks (alpha >= 245),
  // deliberately away from the pinned source border, not arbitrary
  // points in the transparent bounding rectangles.
  const landmarks=[[1,1558,105],[4,602,128],[5,398,309],[6,237,640],[7,1606,506],[8,1412,66],
   [9,530,329],[11,1077,68],[13,1227,157],[14,1358,310],[16,534,428],[17,673,838],[18,1249,469]] as const
  const travels=landmarks.map(([i,x,y])=>{
   const l=petalLayers[i]!
   const pts=sampleTimes.map(timeSec=>layerDeform(l,x,y,bloomFrame(frame({timeSec})),i))
   let max=0
   for(const a of pts)for(const b of pts)max=Math.max(max,distance(a,b)*285)
   return max
  })
  // Independent root/pin geometry is a deterministic proxy for motion;
  // image synthesis, seam visibility and subjective acceptance remain GPU QA.
  expect(travels.filter(p=>p>4).length).toBeGreaterThanOrEqual(5)
  expect(Math.max(...travels)).toBeGreaterThan(7)
 })
 it('outer shared source seams never separate across overlapping petal surfaces',()=>{
  // Coordinates near the original lower-left and upper-right contact rims
  // implicated by C1 actual frames: rear-whorl and each overlay overlap.
  const seams=[[0,6,282,642],[0,6,375,758],[0,1,1539,76],[0,1,1568,220]] as const
  let maxTravel=0
  for(const [a,b,x,y] of seams){
   const pts=sampleTimes.map(timeSec=>{
    const st=bloomFrame(frame({timeSec})),wind=petalSeamWind(x/941,1-y/941,st)
    expect(wind.independent).toBeCloseTo(0,6)
    const p=layerDeform(petalLayers[a]!,x,y,st,a),q=layerDeform(petalLayers[b]!,x,y,st,b)
    expect(distance(p,q)).toBeLessThan(1e-10)
    return p
   })
   for(const p of pts)for(const q of pts)maxTravel=Math.max(maxTravel,distance(p,q)*285)
  }
  // Joining the shared edge must not turn it into a frozen photograph.
  expect(maxTravel).toBeGreaterThan(4)
  const st=bloomFrame(frame()),p=layerDeform(petalLayers[10]!,780,345,st,10),q=layerDeform(petalLayers[11]!,780,345,st,11)
  expect(distance(p,q)).toBeGreaterThan(.0001) // interior retains local motion
 })
 it('fixed root and source border are protected at strong movement; all-zero petal controls hold',()=>{
  for(const timeSec of sampleTimes)for(const [i,l] of petalLayers.entries()){
   const st=bloomFrame(frame({timeSec,audio:loud,params:{breathingSpeed:1,edgeFlutter:1,audioResponse:1,openness:.72}}))
   const p=layerDeform(l,l.rootX,l.rootY,st,i)
   expect(p.x).toBeCloseTo(l.rootX/941,10)
   expect(p.y).toBeCloseTo(1-l.rootY/941,10)
   for(const [x,y] of [[0,345],[1672,500],[975,0],[880,941]] as const){
    const q=layerDeform(l,x,y,st,i)
    expect(q.x).toBeCloseTo(x/941,10);expect(q.y).toBeCloseTo(1-y/941,10)
   }
  }
  const l=petalLayers[5]!,params={breathingSpeed:0,edgeFlutter:0,audioResponse:0}
  const a=layerDeform(l,548,203,bloomFrame(frame({params})),5)
  expect(layerDeform(l,548,203,bloomFrame(frame({timeSec:70,params,audio:loud})),5)).toEqual(a)
 })
 it('natural ambient motion, no carrier-free beat and fully reduced state',()=>{
  const a=bloomFrame(frame()),b=bloomFrame(frame({audio:{...zero,beatPulse:1,onset:1}}))
  expect(a).toEqual(b)
  const silent=bloomFrame(frame({params:{audioResponse:0}})),l=bloomFrame(frame({params:{audioResponse:0},audio:loud}))
  expect(l).toEqual(silent)
  const f=frame({motion:'reduced'}),g=frame({motion:'reduced',timeSec:91,audio:loud})
  expect(bloomFrame(f)).toEqual(bloomFrame(g))
  expect(bloomParticles(f,bloomFrame(f))).toEqual(bloomParticles(g,bloomFrame(g)))
 })
 it('pollen drift remains deterministic, bounded and moves at useful default scale',()=>{
  const a=frame(),b=frame({timeSec:3.4}),pa=bloomParticles(a,bloomFrame(a)),pb=bloomParticles(b,bloomFrame(b))
  expect(pa.length).toBe(pb.length)
  const traveled=pa.map((p,i)=>Math.hypot((p.x-pb[i]!.x)*.17,(p.y-pb[i]!.y)*.205)*285)
  expect(traveled.filter(d=>d>2).length).toBeGreaterThan(pa.length/2)
  const still=frame({params:{pollenDrift:0,audioResponse:0}}),later=frame({params:{pollenDrift:0,audioResponse:0},timeSec:140,audio:loud})
  expect(bloomParticles(still,bloomFrame(still))).toEqual(bloomParticles(later,bloomFrame(later)))
  expect(bloomParticles(a,bloomFrame(a))).toEqual(pa)
  for(const p of [...pa,...pb]){expect(Number.isFinite(p.x+p.y+p.z+p.size+p.alpha)).toBe(true);expect(p.alpha).toBeGreaterThanOrEqual(0);expect(p.alpha).toBeLessThanOrEqual(1)}
 })
})
