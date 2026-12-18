import {describe,it,expect} from 'vitest'
import type {SceneFrame} from '../../src/renderer/sceneTypes'
import {moonMotion,moonPair,skyFraming,dynamicStars,galaxyFlowBoost,starTwinkleBoost,terrainReflectionState,moonAudioAccents} from '../../src/scenes/two-moons/geometry'
import {twoMoonsScene} from '../../src/scenes/two-moons'
const frame=(over:Partial<SceneFrame>={}):SceneFrame=>({timeSec:3.7,aspect:16/9,pixelHeight:720,seed:184,quality:'balanced',motion:'normal',
 params:{},audio:{time:3.7,energy:0,low:0,mid:0,high:0,onset:0,beatPulse:0,spectrum:Array(32).fill(0)},...over})
const loud={time:3.7,energy:1,low:1,mid:1,high:1,onset:1,beatPulse:1,spectrum:Array(32).fill(1)}
describe('new Two Moons scene (no fragmented legacy identity)',()=>{
 it('uses the new stable id and genuine controls rather than old fracture controls',()=>{
  expect(twoMoonsScene.templateId).toBe('two-moons');expect(twoMoonsScene.artStatus).toBe('approved')
  expect(Object.keys(twoMoonsScene.params)).toContain('lunarPhase');expect(Object.keys(twoMoonsScene.params)).not.toContain('fragmentDensity')
 })
 it('independent lunar paths, crater libration and fixed-time seek reproducibility',()=>{
  const f=frame(),a=moonPair(f.aspect,moonMotion(f)),b=moonPair(f.aspect,moonMotion(frame({timeSec:19})))
  expect(a).not.toEqual(b)
  expect(a.near.radius).toBeGreaterThan(a.far.radius*2.5)
  expect(a.near.x-b.near.x).not.toBeCloseTo(a.far.x-b.far.x,4)
  expect(a.near.yaw).not.toBeCloseTo(a.far.yaw,4)
  expect(moonPair(f.aspect,moonMotion(f))).toEqual(a)
 })
 it('moon phase changes actual incident lighting vector, preserves geometry',()=>{
  const a=moonPair(16/9,moonMotion(frame({params:{lunarPhase:0}}))),b=moonPair(16/9,moonMotion(frame({params:{lunarPhase:1}})))
  expect(a.near.lightZ).toBeGreaterThan(b.near.lightZ+.5)
  expect(a.far.lightZ).toBeGreaterThan(b.far.lightZ+.5)
  expect(a.near.radius).toBe(b.near.radius);expect(a.far.x).toBe(b.far.x)
  for(const p of [a.near,a.far,b.near,b.far])expect(Math.hypot(p.lightX,p.lightY,p.lightZ)).toBeCloseTo(1,6)
 })
 it('full circles remain inside standard frames with negative gap under extreme seeded motion',()=>{
  for(const aspect of [21/9,16/9,4/3,1,9/16,390/844])for(const seed of [0,8,76,2198])
   for(const timeSec of [0,1.366,6.1,13.3,26,65.4,95.1,3812])for(const scale of [0,1]){
    const motion=moonMotion(frame({aspect,seed,timeSec,audio:loud,params:{moonScale:scale,moonOrbitSpeed:2,moonLibration:1,audioResponse:1}})),p=moonPair(aspect,motion)
    for(const q of [p.near,p.far]){
     expect(Math.abs(q.x)+q.radius).toBeLessThan(aspect*.5)
     expect(Math.abs(q.y)+q.radius).toBeLessThan(.5)
    }
    expect(Math.hypot(p.near.x-p.far.x,p.near.y-p.far.y)).toBeGreaterThan(p.near.radius+p.far.radius+.015)
   }
 })
 it('zero orbit speed freezes native path; zero libration stops surface displacement',()=>{
  const base={moonOrbitSpeed:0,moonLibration:0},a=moonPair(1,moonMotion(frame({params:base,timeSec:0}))),b=moonPair(1,moonMotion(frame({params:base,timeSec:20})))
  expect(a.near.x).toBe(b.near.x);expect(a.far.y).toBe(b.far.y)
  // Native subtle light-direction motion remains intentionally separate.
  expect(a.near.yaw).toBe(0);expect(b.far.roll).toBe(0)
 })
 it('reduced intrinsic motion is repeatable and zero audioResponse gates all native audio fields',()=>{
  const a=moonMotion(frame({motion:'reduced',timeSec:0})),b=moonMotion(frame({motion:'reduced',timeSec:40,audio:loud}))
  expect(a).toEqual(b);expect(moonPair(9/16,a)).toEqual(moonPair(9/16,b))
  const quiet=moonMotion(frame({params:{audioResponse:0}})),high=moonMotion(frame({params:{audioResponse:0},audio:loud}))
  expect(quiet).toEqual(high)
  const active=moonMotion(frame({audio:loud,params:{audioResponse:1}}));expect(active.low).toBe(1)
 })
 it('portrait actual ground framing keeps the small observer and terrain in view without distortion',()=>{
  for(const aspect of [16/9,1,9/16,390/844]){
   const f=skyFraming(aspect)
   // Fixed figure in source at normalized x=.263, width about .022.
   const left=f.groundCenterX-f.groundFitX/2,right=f.groundCenterX+f.groundFitX/2
   expect(left).toBeLessThan(.25);expect(right).toBeGreaterThan(.28)
   expect(left).toBeGreaterThanOrEqual(-1e-7);expect(right).toBeLessThanOrEqual(1.000001)
   expect(f.groundScale*.198).toBeLessThan(.24)
  }
 })
 it('real sparse dynamic stars retain same indexed positions when count increases',()=>{
  const a=dynamicStars(16/9,11,83),b=dynamicStars(16/9,11,125)
  expect(a).toEqual(b.slice(0,83));expect(dynamicStars(16/9,12,83)).not.toEqual(a)
  expect(dynamicStars(16/9,11,0)).toHaveLength(0)
  for(const p of a){expect(Math.abs(p.x)).toBeLessThan(16/9*.5);expect(p.y).toBeLessThan(.5);expect(p.size).toBeGreaterThan(0);expect(p.intensity).toBeLessThan(1)}
 })
 it('galaxy upper flow preserves approved default and freezes in reduced motion',()=>{
  for(const n of [0,.25,.4])expect(galaxyFlowBoost(n,1)).toBe(0)
  expect(galaxyFlowBoost(.7,1)).toBeCloseTo(.5,6)
  expect(galaxyFlowBoost(1,1)).toBe(1)
  for(const n of [0,.4,.7,1])expect(galaxyFlowBoost(n,0)).toBe(0)
  let last=0
  for(let i=0;i<=100;i++){const b=galaxyFlowBoost(i/100,1);expect(b).toBeGreaterThanOrEqual(last);expect(b).toBeLessThanOrEqual(1);last=b}
 })
 it('high star-twinkle ramp does not alter default or reduced motion',()=>{
  for(const n of [0,.38,.5])expect(starTwinkleBoost(n,1)).toBe(0)
  expect(starTwinkleBoost(.75,1)).toBeCloseTo(.5,6);expect(starTwinkleBoost(1,1)).toBe(1)
  for(const n of [0,.38,.75,1])expect(starTwinkleBoost(n,0)).toBe(0)
  let last=0
  for(let i=0;i<=100;i++){const b=starTwinkleBoost(i/100,1);expect(b).toBeGreaterThanOrEqual(last);expect(b).toBeLessThanOrEqual(1);last=b}
 })
 it('terrain reflection supplements only upper glow, preserves approved or reduced state, uses bounded slow absolute phase',()=>{
  for(const n of [0,.16,.32]){
   expect(terrainReflectionState(n,1,3.16)).toEqual({boost:0,phase:0})
   expect(terrainReflectionState(n,1,26.4)).toEqual({boost:0,phase:0})
  }
  expect(terrainReflectionState(.66,1,3.16).boost).toBeCloseTo(.5,6)
  const a=terrainReflectionState(1,1,3.16),b=terrainReflectionState(1,1,26.4)
  expect(a.boost).toBe(1);expect(b.boost).toBe(1);expect(b.phase-a.phase).toBeCloseTo((26.4-3.16)*.115,6)
  expect(2*Math.PI/.115).toBeGreaterThan(50)
  expect(terrainReflectionState(1,1,3.16)).toEqual(a)
  expect(terrainReflectionState(1,0,3.16)).toEqual({boost:0,phase:0})
  expect(terrainReflectionState(1,0,26.4)).toEqual({boost:0,phase:0})
  let prior=0;for(let i=0;i<=100;i++){const x=terrainReflectionState(i/100,1,3.16).boost;expect(x).toBeGreaterThanOrEqual(prior);expect(x).toBeLessThanOrEqual(1);prior=x}
  const quiet=moonMotion(frame({timeSec:26.4,params:{audioResponse:0,terrainGlow:1}})),loudMotion=moonMotion(frame({timeSec:26.4,audio:loud,params:{audioResponse:0,terrainGlow:1}}))
  expect(quiet.low).toBe(0);expect(loudMotion.low).toBe(0)
  expect(terrainReflectionState(1,quiet.motion,quiet.time)).toEqual(terrainReflectionState(1,loudMotion.motion,loudMotion.time))
 })
 it('upper-authored audio accents distinctly respond to genuine low, dominant high and actual beat analyzer values without altering passed peak',()=>{
  // Offline production analysis diagnostic of the independent QA's own
  // generated t3.16 PCM fixtures, not a browser measurement or guessed beat.
  const actual=(energy:number,low:number,mid:number,high:number,onset=0,beatPulse=0)=>({...frame().audio,energy,low,mid,high,onset,beatPulse})
  const low=actual(.2670059,.2215574,.1305771,.0699044)
  const high=actual(.9999686,.0002692,0,.9999679)
  const beat=actual(.3740653,.1915375,.3233796,0,.9213656,.9754889)
  const peak=actual(.9999694,.807932,.5046579,.3024083)
  const l=moonAudioAccents(frame({audio:low,params:{audioResponse:1}}))
  const h=moonAudioAccents(frame({audio:high,params:{audioResponse:1}}))
  const b=moonAudioAccents(frame({audio:beat,params:{audioResponse:1}}))
  expect(l.lunar).toBeGreaterThan(.05);expect(l.galaxy).toBe(0);expect(l.beat).toBe(0)
  expect(h.lunar).toBeLessThan(.00001);expect(h.galaxy).toBeGreaterThan(.075);expect(h.beat).toBe(0)
  expect(b.lunar).toBeGreaterThan(.05);expect(b.galaxy).toBe(0);expect(b.beat).toBeGreaterThan(.03)
  expect(moonAudioAccents(frame({audio:peak,params:{audioResponse:1}}))).toEqual({lunar:0,galaxy:0,beat:0})
  for(const audio of [low,high,beat,peak]){
   for(const strength of [0,.1,.25])expect(moonAudioAccents(frame({audio,params:{audioResponse:strength}}))).toEqual({lunar:0,galaxy:0,beat:0})
   expect(moonAudioAccents(frame({audio,motion:'reduced',params:{audioResponse:1}}))).toEqual({lunar:0,galaxy:0,beat:0})
  }
  const noCarrier=actual(0,0,0,0,1,1)
  expect(moonAudioAccents(frame({audio:noCarrier,params:{audioResponse:1}}))).toEqual({lunar:0,galaxy:0,beat:0})
  expect(moonAudioAccents(frame({audio:actual(0,0,0,0),params:{audioResponse:1}}))).toEqual({lunar:0,galaxy:0,beat:0})
  expect(moonAudioAccents(frame({audio:actual(.37,.19,.32,0,0,0),params:{audioResponse:1}})).beat).toBe(0)
  const mid=moonAudioAccents(frame({audio:low,params:{audioResponse:.625}}))
  expect(mid.lunar).toBeCloseTo(l.lunar*.5,6)
 })
})
