import {describe,expect,it} from 'vitest'
import type {EffectFrame} from '../../src/effects/basic'
import {ADVANCED_EFFECT_IDS,ADVANCED_EFFECT_PARAMS,isAdvancedEffect} from '../../src/effects/advancedParams'
import {aggregateSpectrum,buildEffectInstances,INSTANCE_STRIDE,MAX_INSTANCES,meteorEvent,meteorAudioAccent,readAdvancedState} from '../../src/effects/advancedState'
import {silentFeatures} from '../../src/contracts/audio'
import {analyzePCM} from '../../src/analysis/analysis'
import {sampleAt} from '../../src/analysis/sample'
import {EFFECT_IDS,type EffectId} from '../../src/contracts/types'
import {hash01} from '../../src/renderer/math'
const frame=(id:EffectId,over:Partial<EffectFrame>={}):EffectFrame => ({
 effectId:id,seed:1934,timeSec:3,aspect:16/9,pixelHeight:720,quality:'high',motion:'normal',params:{},
 audio:silentFeatures(3),...over,
})
const loud={time:3,energy:1,low:1,mid:1,high:1,onset:1,beatPulse:1,spectrum:new Float32Array(32).fill(1)}
function build(f:EffectFrame){
 const out=new Float32Array(MAX_INSTANCES*INSTANCE_STRIDE)
 const count=buildEffectInstances(readAdvancedState(f),out)
 return Array.from(out.subarray(0,count*INSTANCE_STRIDE))
}
const sprites=['snow','petals','bokeh','stars','dust','meteors'] as const
describe('advanced independent effect invariants',()=>{
 it('registers exactly ten independent effects; sampled-image effects remain separate',()=>{
  expect(new Set(ADVANCED_EFFECT_IDS).size).toBe(10)
  for(const id of ADVANCED_EFFECT_IDS){
   expect(EFFECT_IDS).toContain(id)
   expect(isAdvancedEffect(id)).toBe(true)
   const d=ADVANCED_EFFECT_PARAMS[id]
   expect(d.density.kind).toBe('number');expect(d.strength.kind).toBe('number')
   expect(d.size.kind).toBe('number');expect(d.color.kind).toBe('color')
   expect(d.direction.kind).toBe('number');expect(d.audioResponse.kind).toBe('number')
   for(const x of Object.values(d))if(x.kind==='number') {
    expect(x.default).toBeGreaterThanOrEqual(x.min)
    expect(x.default).toBeLessThanOrEqual(x.max)
    expect(x.step).toBeGreaterThan(0)
   }
  }
  for(const id of ['ripple','edge-glow','rain','fireflies','dynamic-light'] as const) {
   expect(isAdvancedEffect(id)).toBe(false)
   expect(()=>readAdvancedState(frame(id))).toThrow()
  }
  expect(ADVANCED_EFFECT_PARAMS.spectrum.layout.options).toEqual(['linear','ring','mirror'])
 })
 it.each(sprites)('%s deterministic A→B→A native geometry and seek seed',id=>{
  const a=frame(id,{timeSec:3}),b=frame(id,{timeSec:8.72})
  const first=build(a)
  expect(first.length).toBeGreaterThan(0)
  expect(build(b)).not.toEqual(first)
  expect(build(a)).toEqual(first)
  expect(build({...a,seed:19284})).not.toEqual(first)
 })
 it.each(sprites)('%s honors actual zero-strength and zero-density and bounds',id=>{
  expect(build(frame(id,{params:{strength:0}}))).toHaveLength(0)
  expect(build(frame(id,{params:{density:0}}))).toHaveLength(0)
  for(const ratio of [.15,9/16,1,16/9,7])for(const quality of ['low','balanced','high'] as const){
   const result=build(frame(id,{timeSec:719.993,aspect:ratio,pixelHeight:4096,quality,params:{density:1,size:3,direction:180,strength:1,audioResponse:1},audio:loud}))
   expect(result.length).toBeLessThanOrEqual(MAX_INSTANCES*INSTANCE_STRIDE)
   for(let k=0;k<result.length;k+=INSTANCE_STRIDE){
    expect(result.slice(k,k+INSTANCE_STRIDE).every(Number.isFinite)).toBe(true)
    expect(result[k+2]).toBeGreaterThan(0);expect(result[k+3]).toBeGreaterThan(0)
    expect(result[k+5]).toBeGreaterThanOrEqual(0);expect(result[k+5]).toBeLessThanOrEqual(1)
   }
  }
 })
 it.each(sprites)('%s gates real audio response, and reduced native motion freezes',id=>{
  const a=frame(id,{params:{audioResponse:0}}),b=frame(id,{audio:loud,params:{audioResponse:0}})
  expect(build(a)).toEqual(build(b))
  expect(build(frame(id,{audio:loud,params:{audioResponse:1}}))).not.toEqual(build(frame(id,{params:{audioResponse:1}})))
  expect(build(frame(id,{timeSec:3,motion:'reduced'}))).toEqual(build(frame(id,{timeSec:100,motion:'reduced',audio:loud})))
 })
 it('aggregates spectrum means without fabricating or losing bins',()=>{
  const values=Float32Array.from({length:32},(_,i)=>i/31)
  expect(Array.from(aggregateSpectrum(values,32))).toEqual(Array.from(values))
  const groups=aggregateSpectrum(values,16)
  expect(groups[0]).toBeCloseTo((values[0]!+values[1]!)/2,6)
  expect(groups[15]).toBeCloseTo((values[30]!+values[31]!)/2,6)
  const zeros=aggregateSpectrum(new Float32Array(32),13)
  expect(Array.from(zeros)).toEqual(Array(13).fill(0))
  expect(()=>aggregateSpectrum(values,33)).toThrow()
 })
 it('frequency bars are geometry from real PCM analyzer data rather than labels',()=>{
  const rate=16000,samples=Float32Array.from({length:rate*3},(_,i)=>
   .5*Math.sin(2*Math.PI*220*i/rate)+.21*Math.sin(2*Math.PI*1500*i/rate))
  const analysis=analyzePCM([samples],rate),actual=sampleAt(analysis,1)
  expect(Array.from(actual.spectrum).some(v=>v>.1)).toBe(true)
  const result=build(frame('spectrum',{timeSec:1,audio:actual,params:{layout:'linear'}}))
  expect(result.length).toBeGreaterThan(0)
  expect(build(frame('spectrum'))).toHaveLength(0)
  expect(build(frame('spectrum',{audio:actual,params:{audioResponse:0}}))).toHaveLength(0)
  const heights=result.filter((_,i)=>i%INSTANCE_STRIDE===3)
  expect(Math.max(...heights)-Math.min(...heights)).toBeGreaterThan(.02)
 })
 it('spectrum uses distinct modes, unique ring directions and mirrored pairs',()=>{
  const f=frame('spectrum',{audio:loud}),linear=build(f),
   ring=build({...f,params:{layout:'ring'}}),mirror=build({...f,params:{layout:'mirror'}})
  expect(ring).not.toEqual(linear);expect(mirror).not.toEqual(ring)
  expect(linear.length).toBe(32*INSTANCE_STRIDE)
  expect(new Set(ring.filter((_,i)=>i%8===4)).size).toBe(32)
  expect(mirror.length).toBe(64*INSTANCE_STRIDE)
  for(let i=0;i<mirror.length;i+=16){
   expect(mirror[i]).toBeCloseTo(mirror[i+8]!,6);expect(mirror[i+1]).toBeCloseTo(-mirror[i+9]!,6)
  }
  expect(build({...f,quality:'low'}).length).toBe(16*INSTANCE_STRIDE)
  for(const aspect of [9/16,1,16/9])for(const direction of [-180,-90,0,35,90,180]){
   const rotated=build({...f,aspect,params:{direction}})
   for(let i=0;i<rotated.length;i+=INSTANCE_STRIDE){
    const [x,y,rx,ry,a]=rotated.slice(i,i+5) as [number,number,number,number,number]
    expect(Math.abs(x)+Math.abs(Math.cos(a)*rx)+Math.abs(Math.sin(a)*ry)).toBeLessThanOrEqual(aspect*.49)
    expect(Math.abs(y)+Math.abs(Math.sin(a)*rx)+Math.abs(Math.cos(a)*ry)).toBeLessThanOrEqual(.49)
   }
  }
  expect(build({...f,params:{layout:'unknown'}})).toEqual(linear)
  const reduced=build({...f,motion:'reduced'})
  expect(Math.max(...reduced.filter((_,i)=>i%8===3))).toBeLessThan(Math.max(...linear.filter((_,i)=>i%8===3))*.50)
 })
 it('meteor event timing, direction and trail length are separate editable inputs',()=>{
  const at=(t:number,params:EffectFrame['params']={})=>readAdvancedState(frame('meteors',{timeSec:t,params}))
  expect(meteorEvent(at(4,{startOffset:5}),0).visible).toBe(false)
  expect(meteorEvent(at(5.25,{startOffset:5}),0).visible).toBe(true)
  expect(meteorEvent(at(7.5,{startOffset:5}),0).visible).toBe(false)
  expect(meteorEvent(at(10.5,{startOffset:5,interval:5}),0)).toMatchObject({cycle:1,visible:true})
  expect(meteorEvent(at(5.25,{startOffset:5}),1).age).not.toBeCloseTo(.25,6)
  const f=frame('meteors',{timeSec:.6,params:{density:1,startOffset:0}})
  const a=build(f),b=build({...f,params:{...f.params,tailLength:.46}}),
   c=build({...f,params:{...f.params,direction:-80}})
  expect(b[2]).toBeGreaterThan(a[2]!);expect(c[4]).not.toBe(a[4])
  expect(build({...f,params:{...f.params,startOffset:7}})).toHaveLength(0)
  expect(build({...f,motion:'reduced',params:{...f.params,startOffset:7}})).toHaveLength(0)
  expect(build({...f,params:{...f.params,speed:0}})).toEqual(build({...f,timeSec:8,params:{...f.params,speed:0}}))
 })
 it('v1.0 meteor endpoint accent preserves authored default and real event timing while increasing only visible tail/alpha',()=>{
  const params={startOffset:2.5,density:.64,speed:.9,size:1,color:'#C9E8FF',direction:-30,interval:5,tailLength:.20,strength:1}
  // Exact CPU offline production-analyzer values for independent QA's
  // own quiet/loud fixture PCM at the two authored times. Not browser
  // measurements and not claimed as a pixel-level acceptance test.
  const fixtures=[
   {time:3.1,quietHigh:.00019792797684203833,quietEnergy:.00055942393373698,high:.3530620336532593,energy:.9971887469291687},
   {time:6.2,quietHigh:2.77314726737643e-10,quietEnergy:7.838023563522256e-10,high:.353056937456131,energy:.9971622228622437},
  ]
  // Legacy record formula for the same fixed authored seed/events. Assert
  // byte-identical default/zero/silence/reduced outputs before/after accent.
  const legacy=(f:EffectFrame)=>{
   const s=readAdvancedState(f),rows:number[]=[],c=Math.cos(s.angle),d=Math.sin(s.angle),length=s.tailLength*(1+.14*s.strengthAudio)
   const smooth=(x:number)=>{const q=Math.max(0,Math.min(1,x));return q*q*(3-2*q)}
   for(let i=0;i<Math.max(1,Math.round(15*s.density*s.quality));i++){
    const {cycle,age,life,visible}=meteorEvent(s,i);if(!visible)continue
    const p=age/life,fade=smooth(p/.11)*smooth((1-p)/.20);if(fade<.001)continue
    const r=(ch:number)=>hash01(s.seed,Math.imul(i+1,1000003)^cycle,ch)
    const x=(r(41)-.5)*s.aspect*.72-c*.18,y=.20+(r(42)-.5)*.35-d*.16
    const distance=age*(.13+.18*s.speed)*(.72+.48*r(43)),half=length*(.72+.48*r(44))*.62
    const tx=x+c*distance,ty=y+d*distance
    const alpha=s.strength*fade*(.55+.40*r(46))*(1+.16*s.strengthAudio)*(s.motion==='reduced'?.46:1)
    rows.push(tx-c*half*.75,ty-d*half*.75,half,.006*s.size*(.65+.48*r(45)),s.angle,Math.max(0,Math.min(1,alpha)),r(47),.8)
   }
   return Array.from(Float32Array.from(rows))
  }
  for(const a of fixtures){
   const highAudio={...silentFeatures(a.time),energy:a.energy,high:a.high,onset:0}
   const quietAudio={...silentFeatures(a.time),energy:a.quietEnergy,high:a.quietHigh,onset:0}
   const base=frame('meteors',{seed:26265,timeSec:a.time,pixelHeight:285,aspect:507/285,quality:'balanced',params,audio:highAudio})
   const active={...base,params:{...params,audioResponse:1}},quiet={...active,audio:quietAudio}
   const state=readAdvancedState(active)
   expect(state.strengthAudio).toBeCloseTo(.32*a.high,10)
   expect(meteorAudioAccent(state)).toBeGreaterThan(.15)
   const now=build(active),old=legacy(active),calm=build(quiet)
   expect(now.length).toBe(old.length);expect(now.length).toBe(calm.length);expect(now.length).toBeGreaterThan(0)
   let brighter=0
   for(let j=0;j<now.length;j+=INSTANCE_STRIDE){
    expect(now[j+2]!).toBeGreaterThan(old[j+2]!*1.045)
    for(const k of [3,4,6,7])expect(now[j+k]).toBe(old[j+k])
    const c=Math.cos(state.angle),d=Math.sin(state.angle)
    expect(now[j]!+c*now[j+2]!*.75).toBeCloseTo(old[j]!+c*old[j+2]!*.75,6)
    expect(now[j+1]!+d*now[j+2]!*.75).toBeCloseTo(old[j+1]!+d*old[j+2]!*.75,6)
    if(now[j+5]!>old[j+5]!+.02)brighter++
   }
   expect(brighter).toBeGreaterThan(0)
   for(const f of [base,{...active,params:{...params,audioResponse:.18}},{...active,params:{...params,audioResponse:0}},{...active,audio:silentFeatures(a.time)},{...active,motion:'reduced' as const}]){
    expect(meteorAudioAccent(readAdvancedState(f))).toBe(0);expect(build(f)).toEqual(legacy(f))
   }
   expect(build({...active,params:{...params,audioResponse:0}})).toEqual(build({...quiet,params:{...params,audioResponse:0}}))
   expect(build({...active,motion:'reduced'})).toEqual(build({...quiet,motion:'reduced'}))
  }
  expect(meteorAudioAccent({response:1,strengthAudio:1,motion:'normal'})).toBeLessThan(.34)
 })
 it('quality limits actual geometry; one tiny buffer is explicitly rejected',()=>{
  for(const id of ['snow','petals','bokeh','stars','dust'] as const){
   const f=frame(id,{params:{density:1}})
   expect(build({...f,quality:'low'}).length).toBeLessThan(build(f).length)
  }
  expect(()=>buildEffectInstances(readAdvancedState(frame('dust')),new Float32Array(1))).toThrow()
 })
 it('all effects sanitize boundary nonfinite and invalid enum values',()=>{
  for(const id of ADVANCED_EFFECT_IDS){
   const state=readAdvancedState(frame(id,{
    timeSec:Infinity,seed:NaN,aspect:Infinity,pixelHeight:NaN,params:{density:NaN,size:-Infinity,
     direction:1000,audioResponse:3,color:'<x>',layout:'<url>'},audio:{...loud,high:Infinity,energy:NaN,spectrum:[NaN,Infinity,-1,3]}}))
   expect(state.color).toMatch(/^#[0-9a-f]{6}$/i)
   expect(state.time).toBe(0);expect(state.angle).toBeCloseTo(Math.PI)
   expect(state.aspect).toBe(1);expect(state.pixelHeight).toBe(720);expect(state.response).toBe(1)
   expect(state.spectrum[0]).toBe(0);expect(state.spectrum[1]).toBe(0);expect(state.spectrum[2]).toBe(0);expect(state.spectrum[3]).toBe(1)
   expect(state.layout).toBe('linear')
  }
 })
})
