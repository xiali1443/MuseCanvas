import {describe,it,expect} from 'vitest'
import {PerspectiveCamera,Vector3} from 'three'
import type {SceneFrame} from '../../src/renderer/sceneTypes'
import {vinylMemories} from '../../src/scenes/vinyl-memories'
import {dustAt,layoutFor,PIVOT,RECORD,stylusAt,vinylMotion} from '../../src/scenes/vinyl-memories/motion'
function frame(over:Partial<SceneFrame>={}):SceneFrame{return {
 timeSec:7,seed:43,durationSec:120,params:{},aspect:16/9,pixelHeight:720,quality:'high',motion:'normal',
 audio:{time:7,energy:0,low:0,mid:0,high:0,onset:0,beatPulse:0,spectrum:Array(32).fill(0)},...over
}}
const loud={time:7,energy:1,low:1,mid:1,high:1,onset:1,beatPulse:1,spectrum:Array(32).fill(1)}
describe('Vinyl Memories mechanical motion',()=>{
 it('publishes honest supported actual scene controls',()=>{
  expect(vinylMemories.templateId).toBe('vinyl-memories')
  expect(vinylMemories.artStatus).toBe('approved')
  expect(vinylMemories.params.rpm).toMatchObject({kind:'enum',animatable:false})
  expect(Object.keys(vinylMemories.params)).toEqual(['rpm','lightStrength','warmth','labelColor','patina','dustDensity','audioResponse','sleeveVisible'])
 })
 it('computes the precise geometric intersection of fixed pivot arm and linear playhead groove radius',()=>{
  let previous=2
  for(let t=0;t<=120;t+=.4){
   const p=stylusAt(t,120)
   expect(Math.hypot(p.x-PIVOT.x,p.z-PIVOT.z)).toBeCloseTo(PIVOT.length,11)
   expect(Math.hypot(p.x-RECORD.x,p.z-RECORD.z)).toBeCloseTo(p.radius,11)
   expect(PIVOT.x+PIVOT.length*Math.sin(p.angle)).toBeCloseTo(p.x,11)
   expect(PIVOT.z+PIVOT.length*Math.cos(p.angle)).toBeCloseTo(p.z,11)
   expect(p.y).toBe(RECORD.top)
   expect(p.radius).toBeLessThanOrEqual(previous)
   expect(p.z).toBeGreaterThan(RECORD.z)
   previous=p.radius
  }
  expect(stylusAt(0,120).radius).toBe(RECORD.outerTrack)
  expect(stylusAt(120,120).radius).toBeCloseTo(RECORD.innerTrack)
  expect(stylusAt(-15,120)).toEqual(stylusAt(0,120))
  expect(stylusAt(300,120)).toEqual(stylusAt(120,120))
 })
 it('never invents progress without actual duration',()=>{
  for(const duration of [undefined,0,-100,NaN,Infinity])expect(stylusAt(80,duration)).toEqual(stylusAt(0,120))
 })
 it('uses actual configured 33⅓/45 rpm and independent stylus time',()=>{
  expect(vinylMotion(frame({timeSec:.9})).platter).toBeCloseTo(-Math.PI,11)
  expect(vinylMotion(frame({timeSec:2/3,params:{rpm:'45'}})).platter).toBeCloseTo(-Math.PI,11)
  expect(vinylMotion(frame({timeSec:20,params:{rpm:'45'}})).stylus).toEqual(vinylMotion(frame({timeSec:20})).stylus)
 })
 it('identical paused or seeked absolute times reproduce; real audio changes only gentle light, not mechanical speed or position',()=>{
  const a=vinylMotion(frame({timeSec:3.31})),b=vinylMotion(frame({timeSec:89.7}))
  expect(a).not.toEqual(b)
  expect(a).toEqual(vinylMotion(frame({timeSec:3.31})))
  const f=frame({audio:loud,params:{audioResponse:1}}),v=vinylMotion(f)
  expect(v.musicLift).toBeLessThanOrEqual(.085)
  expect(v.musicLift).toBeGreaterThan(.05)
  expect(v.stylus).toEqual(vinylMotion(frame()).stylus)
  expect(v.platter).toBe(vinylMotion(frame()).platter)
  expect(vinylMotion(frame({audio:loud,params:{audioResponse:0}})).musicLift).toBe(0)
  expect(vinylMotion(frame()).musicLift).toBe(0)
 })
 it('keeps the approved default path, literal silence and disabled response free of supplemental groove light',()=>{
  for(const response of [undefined,0,.15,.3]){
   const f=frame({audio:loud,params:response===undefined?{}:{audioResponse:response}})
   const m=vinylMotion(f)
   expect([m.grooveLift,m.trebleLift,m.beatLift]).toEqual([0,0,0])
   expect(m.musicLift).toBe((.76*1+.24*1)*(response??.3)*.085)
  }
  const lifts=(audio:SceneFrame['audio'])=>{
   const m=vinylMotion(frame({audio,params:{audioResponse:1}}))
   return [m.grooveLift,m.trebleLift,m.beatLift]
  }
  expect(lifts(frame().audio)).toEqual([0,0,0])
  const invalid={...loud,energy:NaN,low:Infinity,mid:-5,high:NaN}
  expect(lifts(invalid)).toEqual([0,0,0])
  // A lone onset/beat pulse must not create a flash on a silent envelope.
  const pulse={...frame().audio,onset:1,beatPulse:1}
  expect(lifts(pulse)).toEqual([0,0,0])
 })
 it('responds locally and boundedly to smoothed quiet, treble and rhythmic envelopes, without changing physical motion',()=>{
  // Representative frames diagnosed with the production analysis on C3
  // QA source PCM at t=3.16s (48 kHz input; actual browser resampling differs).
  const inputs=[
   {energy:.267,low:.222,mid:.131,high:.070},
   {energy:1,low:0,mid:0,high:1},
   {energy:.374,low:.192,mid:.323,high:0,onset:.921,beatPulse:.975},
   {energy:1,low:.808,mid:.505,high:.302}
  ]
  const motion=vinylMotion(frame())
  const lifts=inputs.map(input=>{
   const audio={...frame().audio,...input}
   const at=(response:number)=>vinylMotion(frame({audio,params:{audioResponse:response}}))
   const hi=at(1),middle=at(.65)
   expect(hi.grooveLift).toBeGreaterThan(.10)
   expect(hi.grooveLift).toBeLessThan(.24)
   expect(middle.grooveLift).toBeCloseTo(hi.grooveLift*.5,12)
   expect(middle.trebleLift).toBeCloseTo(hi.trebleLift*.5,12)
   expect(middle.beatLift).toBeCloseTo(hi.beatLift*.5,12)
   expect(at(.300001).grooveLift).toBeLessThan(.000001)
   expect(hi.platter).toBe(motion.platter)
   expect(hi.stylus).toEqual(motion.stylus)
   expect(hi.daylight).toBe(motion.daylight)
   expect(hi.trebleLift).toBeGreaterThanOrEqual(0)
   expect(hi.trebleLift).toBeLessThanOrEqual(.22)
   expect(hi.beatLift).toBeGreaterThanOrEqual(0)
   expect(hi.beatLift).toBeLessThanOrEqual(.06)
   return hi
  })
  const [quiet,treble,rhythm,peak]=lifts
  expect(treble!.grooveLift).toBeGreaterThan(quiet!.grooveLift)
  expect(treble!.trebleLift).toBeGreaterThan(quiet!.trebleLift*10)
  expect(treble!.trebleLift).toBeGreaterThan(peak!.trebleLift)
  expect(rhythm!.grooveLift).toBeGreaterThan(quiet!.grooveLift)
  expect(rhythm!.beatLift).toBeGreaterThan(.02)
  expect([quiet!.beatLift,treble!.beatLift,peak!.beatLift]).toEqual([0,0,0])
  expect(peak!.grooveLift).toBeGreaterThan(treble!.grooveLift)
 })
 it('reduced presentation freezes every autonomous time/audio channel and still honors static authored parameters',()=>{
  const a=vinylMotion(frame({timeSec:.75,motion:'reduced',audio:loud,params:{audioResponse:1}})),
    b=vinylMotion(frame({timeSec:90,motion:'reduced',params:{audioResponse:1}}))
  expect(a).toEqual(b)
  expect(a.time).toBe(0);expect(a.platter).toBe(0);expect(a.rpm).toBe(0)
  expect(a.stylus).toEqual(stylusAt(0,120))
  expect(a.daylight).toBe(0);expect(a.musicLift).toBe(0);expect([a.grooveLift,a.trebleLift,a.beatLift]).toEqual([0,0,0])
  expect(dustAt(42,2,0,true)).toEqual(dustAt(42,2,100,true))
  const normal=vinylMotion(frame({timeSec:90}))
  expect(normal.stylus.radius).toBeLessThan(a.stylus.radius)
  expect(normal.rpm).toBeCloseTo(100/3)
 })
 it('dust is seeded, deterministic, and smoothly independently changes without teleporting',()=>{
  const p=dustAt(42,4,6,false),q=dustAt(42,4,6.001,false),r=dustAt(42,5,6,false)
  expect(Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)).toBeLessThan(.001)
  expect(p).not.toEqual(r);expect(p).toEqual(dustAt(42,4,6,false));expect(p).not.toEqual(dustAt(43,4,6,false))
 })
 it('portrait and 4:5 arrange sleeve below the deck, landscape and square to its right',()=>{
  for(const aspect of [9/16,4/5]){
   const l=layoutFor(aspect);expect(l.sleeveZ).toBeGreaterThan(3);expect(l.sleeveX).toBeLessThan(1);expect(l.height*l.aspect).toBeGreaterThan(5.2)
  }
  for(const aspect of [16/9,1]){
   const l=layoutFor(aspect);expect(l.sleeveX).toBeGreaterThan(3);expect(l.sleeveZ).toBeLessThan(1.1)
  }
 })
 it('keeps the full primary disc in camera frustum in all four delivery ratios',()=>{
  for(const a of [16/9,1,4/5,9/16]){
   const l=layoutFor(a),camera=new PerspectiveCamera(28,a,.1,80)
   const d=l.height/(2*Math.tan(camera.fov*Math.PI/360)),yaw=a<.95?-.045:-.13
   camera.position.set(l.targetX+d*Math.cos(l.elevation)*yaw,d*Math.sin(l.elevation)+.46,
    l.targetZ+d*Math.cos(l.elevation)*Math.sqrt(1-yaw*yaw))
   camera.lookAt(l.targetX,.46,l.targetZ);camera.updateProjectionMatrix();camera.updateMatrixWorld()
   for(let i=0;i<360;i++){
    const t=i*Math.PI/180
    const p=new Vector3(RECORD.x+RECORD.radius*Math.cos(t),RECORD.top,RECORD.z+RECORD.radius*Math.sin(t)).project(camera)
    expect(Math.abs(p.x)).toBeLessThan(.985)
    expect(Math.abs(p.y)).toBeLessThan(.985)
   }
  }
 })

})
