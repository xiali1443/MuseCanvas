import {describe,expect,it} from 'vitest'
import {sceneModule} from '../../src/scenes/starry-reverie'
import {compositionForAspect,resolveStarryFrame,SOURCE_SIZE,starryParams,STARRY_V11_MOTION} from '../../src/scenes/starry-reverie/motion'
import type {SceneFrame} from '../../src/renderer/sceneTypes'
import {silentFeatures} from '../../src/contracts/audio'
import {CONCEPT_THUMBNAILS,CONCEPT_THUMBNAIL_LIST} from '../../src/assets/art/catalog'

const frame:SceneFrame={timeSec:3.1,seed:7632,params:{},audio:silentFeatures(3.1),aspect:16/9,pixelHeight:720,quality:'balanced',motion:'normal'}
const loud={...silentFeatures(3.1),energy:1,low:1,mid:1,high:1,onset:1,beatPulse:1}
const dims=[16/9,1,9/16,4/5,.2,2.5]
describe('flowing starry night independent scene',()=>{
  it('has approved artwork and stable template ID with only actual number controls',()=>{
    expect(sceneModule.templateId).toBe('starry-reverie')
    expect(sceneModule.artStatus).toBe('approved')
    expect(Object.keys(sceneModule.params)).toEqual(['skyFlow','flowSpeed','starBreath','waterFlow','audioResponse'])
    for(const descriptor of Object.values(starryParams)){
      expect(descriptor.kind).toBe('number')
      if(descriptor.kind==='number'){
        expect(descriptor.default).toBeGreaterThanOrEqual(descriptor.min)
        expect(descriptor.default).toBeLessThanOrEqual(descriptor.max)
      }
    }
  })
  it('six final static choices do not advertise legacy/abandoned themes as final',()=>{
    expect(CONCEPT_THUMBNAIL_LIST.map(x=>x.id)).toEqual(['luminous-reef','afterglow-highway','bloom-within','two-moons','starry-reverie','vinyl-memories'])
    expect(CONCEPT_THUMBNAILS['starry-reverie']).toMatchObject({title:'流动的星夜',approved:true,label:'静态概念',revision:11})
    expect(CONCEPT_THUMBNAILS['luminous-reef']).toMatchObject({approved:true,label:'静态概念'})
    expect(CONCEPT_THUMBNAILS['deep-sea'].history).toBe('legacy-preview')
    expect(CONCEPT_THUMBNAILS['digital-echo'].history).toBe('abandoned-concept')
  })
  it('panorama preserves the whole D source; square and portrait retain the moon and village/steeple using the new authored domains',()=>{
    const wide=compositionForAspect(16/9)
    expect(wide.kind).toBe('panorama')
    expect(wide.sky.width).toBe(SOURCE_SIZE.width)
    expect(Math.abs(wide.sky.height-SOURCE_SIZE.height)).toBeLessThanOrEqual(1)
    for(const aspect of [1,9/16,4/5]){
      const v=compositionForAspect(aspect)
      expect(v.kind).toBe('layered-coast')
      expect(v.sky.x-v.ground.x).toBeGreaterThan(200)
      expect(v.ground.x).toBeGreaterThanOrEqual(340)
      expect(v.ground.x+v.ground.width).toBeLessThanOrEqual(1328+1e-6)
      // Original paint samples never stretched anisotropically.
      expect(v.sky.width/v.sky.height).toBeCloseTo(aspect,10)
      expect(v.ground.width/v.ground.height).toBeCloseTo(aspect,10)
      // The whole crescent body spans about 1330..1575; its larger outer
      // painted halo can extend beyond the portrait. Actual church remains
      // inside the ground crop, including its newly separated tall spire.
      expect(1330).toBeGreaterThan(v.sky.x)
      expect(1575).toBeLessThan(v.sky.x+v.sky.width)
      expect(879).toBeGreaterThan(v.ground.x)
      expect(879).toBeLessThan(v.ground.x+v.ground.width)
    }
    for(const aspect of dims)for(const r of Object.values(compositionForAspect(aspect)).slice(1)){
      if(typeof r==='string')continue
      expect(r.x).toBeGreaterThanOrEqual(0);expect(r.y).toBeGreaterThanOrEqual(0)
      expect(r.x+r.width).toBeLessThanOrEqual(SOURCE_SIZE.width+1e-6)
      expect(r.y+r.height).toBeLessThanOrEqual(SOURCE_SIZE.height+1e-6)
    }
  })
  it('same absolute input gives identical shader uniforms regardless of seeks',()=>{
    const a=resolveStarryFrame(frame)
    const b=resolveStarryFrame({...frame,timeSec:18.5})
    expect(b.timeSec).not.toBe(a.timeSec)
    expect(resolveStarryFrame(frame)).toEqual(a)
    expect(resolveStarryFrame({...frame,seed:frame.seed+1}).seedPhase).not.toBe(a.seedPhase)
  })
  it('all true audio features are gated by native audioResponse',()=>{
    const a=resolveStarryFrame(frame),b=resolveStarryFrame({...frame,audio:loud})
    expect(b.audioLow).toBeCloseTo(.38)
    expect(b.audioMid).toBeCloseTo(.38)
    expect(b.audioHigh).toBeCloseTo(.38)
    expect(b.audioAccent).toBeCloseTo(.38)
    expect(b.timeSec).toBe(a.timeSec);expect(b.seedPhase).toBe(a.seedPhase)
    expect(resolveStarryFrame({...frame,params:{audioResponse:0}})).toEqual(resolveStarryFrame({...frame,params:{audioResponse:0},audio:loud}))
  })
  it('reduced motion freezes time, seed, all region activity, and audio response',()=>{
    const a=resolveStarryFrame({...frame,motion:'reduced'})
    const b=resolveStarryFrame({...frame,motion:'reduced',seed:3,timeSec:22.2,audio:loud})
    expect(a).toEqual(b)
    expect([a.motion,a.skyFlow,a.starBreath,a.waterFlow,a.audioLow,a.audioMid,a.audioHigh,a.audioAccent]).toEqual(Array(8).fill(0))
  })
  it('controls operate independently and malformed values do not permit unbounded input',()=>{
    const a=resolveStarryFrame({...frame,params:{skyFlow:1,flowSpeed:0}})
    expect(a.skyFlow).toBe(0)
    expect(a.starBreath).toBe(.48)
    expect(a.waterFlow).toBe(.48)
    const b=resolveStarryFrame({...frame,timeSec:Infinity,params:{skyFlow:999,flowSpeed:-10,starBreath:NaN,waterFlow:1e8,audioResponse:7},audio:{...loud,low:NaN,mid:99,high:-42,onset:2,beatPulse:-1}})
    expect(b.timeSec).toBe(0);expect(b.flowSpeed).toBe(0);expect(b.skyFlow).toBe(0)
    expect(b.starBreath).toBe(.48);expect(b.waterFlow).toBe(1)
    expect(b.audioLow).toBe(0);expect(b.audioMid).toBe(1);expect(b.audioHigh).toBe(0)
    expect(b.audioAccent).toBeCloseTo(.72)
  })

  it('v1.1 transport is materially larger by default, but bounded inside the authored region clearance',()=>{
    const t=STARRY_V11_MOTION
    const maxSky=(t.skyBasePixels+t.skyLowPixels+t.skyMidPixels)*Math.hypot(1,t.skyCrossFraction)
    const maxWater=(t.waterBasePixels+t.waterLowPixels+t.waterMidPixels)*Math.hypot(1,t.waterCrossFraction)
    // Map-authoring clearance is 12+29z / 10+22z px, with z in [0,1]
    // and mask=smoothstep(z). Add the mask texture's conservative 1-byte
    // quantization allowance and retain margin at every feather position.
    for(let i=0;i<=1000;i++){
      const z=i/1000,mask=z*z*(3-2*z)
      expect(maxSky*Math.min(1,mask+1/128)).toBeLessThan(12+29*z)
      expect(maxWater*Math.min(1,mask+1/127)).toBeLessThan(10+22*z)
    }
    const f=resolveStarryFrame(frame)
    expect(Math.pow(f.skyFlow,t.responsePower)*t.skyBasePixels).toBeGreaterThan(3*(.58*19*.5))
    expect(Math.pow(f.waterFlow,t.responsePower)*t.waterBasePixels).toBeGreaterThan(5*(.48*5.3))
    // The shader gives these amplitudes only to their respective masks;
    // real pixel/comfort/subject-stability checks are gated on later GPU QA.
  })
})
