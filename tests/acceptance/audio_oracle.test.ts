import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe,it,expect} from 'vitest'
import {analyzePCM} from '../../src/analysis/analysis'
import {sampleAt} from '../../src/analysis/sample'
import type {AudioAnalysis} from '../../src/contracts/types'

/** Independent oracle created by fixture_oracle.py; do not use product analyzer
 * to calculate an expected tempo. Without the corpus, invoke the script first.
 * Run: MUSE_QA_FIXTURES=/tmp/muse-fixtures node_modules/.bin/vitest run --config tests/acceptance/vitest.audio-independent.config.ts
 */
const dir=process.env.MUSE_QA_FIXTURES
if(!dir)throw new Error('MUSE_QA_FIXTURES must point to fixture_oracle.py generated corpus (oracle.json)')
type RecordRow={file:string;durationSec:number;expectedBpm?:number|null;onsetsSec?:number[];dominantBand?:'low'|'mid'|'high';expectedPeakHz?:number}
const oracle=JSON.parse(readFileSync(join(dir,'oracle.json'),'utf8')) as {audio: RecordRow[]}
function readPcm(file:string):{channels:Float32Array[];rate:number}{
  const b=readFileSync(join(dir!,file));expect(b.toString('ascii',0,4)).toBe('RIFF');expect(b.toString('ascii',8,12)).toBe('WAVE')
  let n=12,ch=0,rate=0,format=0,bits=0,pcm:Buffer|undefined
  while(n+8<=b.length){
    const id=b.toString('ascii',n,n+4),size=b.readUInt32LE(n+4),i=n+8
    if(i+size>b.length)throw new Error('truncated fixture')
    if(id==='fmt '){format=b.readUInt16LE(i);ch=b.readUInt16LE(i+2);rate=b.readUInt32LE(i+4);bits=b.readUInt16LE(i+14)}
    if(id==='data')pcm=b.subarray(i,i+size)
    n=i+size+(size%2)
  }
  if(!pcm||format!==1||bits!==16||ch!==1||rate!==48000||pcm.length%2)throw new Error('QA fixture not expected 16-bit mono PCM')
  const samples=new Float32Array(pcm.length/2)
  for(let i=0;i<samples.length;i++)samples[i]=pcm.readInt16LE(i*2)/32768
  return {channels:[samples],rate}
}
function analyze(row:RecordRow):AudioAnalysis{
 const a=readPcm(row.file)
 const result=analyzePCM(a.channels,a.rate)
 expect(result.duration).toBeCloseTo(row.durationSec,6)
 expect(result.frameStride).toBe(38)
 expect(result.frames.length).toBe((Math.max(2,Math.ceil(row.durationSec/result.frameStep)+1))*38)
 expect(Array.from(result.frames).every(x=>Number.isFinite(x)&&x>=0&&x<=1)).toBe(true)
 expect(result.waveform.min.length).toBe(result.waveform.max.length)
 return result
}
function average(a:AudioAnalysis,start:number,end:number){
 let s=0,n=0
 for(let t=start;t<end;t+=.02){s+=sampleAt(a,t).energy;n++}
 return s/n
}
describe('Independent real PCM fixture oracle (not browser/device playback)',()=>{
 for(const row of oracle.audio.filter(x=>x.file.startsWith('rhythm-'))){
  it('known '+row.file+' within3% tempo',()=>{
    const a=analyze(row);expect(a.bpm).not.toBeNull()
    expect(Math.abs(a.bpm!-row.expectedBpm!)/row.expectedBpm!).toBeLessThanOrEqual(.03)
    expect(a.bpmConfidence).toBeGreaterThan(0)
    expect(a.beats.every((t,i)=>Number.isFinite(t)&&t>=0&&t<=a.duration&&(!i||t>a.beats[i-1]!))).toBe(true)
    console.info(JSON.stringify({file:row.file,expected:row.expectedBpm,actual:a.bpm,confidence:a.bpmConfidence,beats:a.beats.length}))
  })
 }
 it('silence does not synthesize music features or confident timing',()=>{
  const a=analyze(oracle.audio.find(x=>x.file==='silence.wav')!)
  expect(a.bpm).toBeNull();expect(a.bpmConfidence).toBe(0);expect(a.beats).toEqual([])
  expect(Array.from(a.frames).every(x=>x===0)).toBe(true)
  expect(a.bandBalance).toEqual({low:0,mid:0,high:0})
 })
 for(const row of oracle.audio.filter(x=>x.dominantBand)){
  it('real spectral band '+row.file,()=>{
   const a=analyze(row)
   expect(a.bandBalance[row.dominantBand!]).toBeGreaterThan(.8)
   expect(a.bandBalance.low+a.bandBalance.mid+a.bandBalance.high).toBeCloseTo(1,8)
   const s=sampleAt(a,2)
   expect(s[row.dominantBand!]).toBeGreaterThan(s[row.dominantBand==='low'?'high':'low'])
   console.info(JSON.stringify({file:row.file,balance:a.bandBalance}))
  })
 }
 it('actual energy step correct ordering and fixed-time sample deterministic',()=>{
  const a=analyze(oracle.audio.find(x=>x.file==='energy-step.wav')!)
  const quiet=average(a,.4,1.6),loud=average(a,2.5,3.6),returnQuiet=average(a,4.5,5.6),silent=average(a,6.5,6.9)
  expect(loud).toBeGreaterThan(quiet*4);expect(loud).toBeGreaterThan(returnQuiet*3);expect(returnQuiet).toBeGreaterThan(silent)
  const first=sampleAt(a,2.5),later=sampleAt(a,4.5),repeat=sampleAt(a,2.5)
  expect(first).toEqual(repeat);expect(first.energy).not.toBe(later.energy)
  expect(sampleAt(a,a.duration).energy).toBe(0);expect(sampleAt(a,-1).energy).toBe(0)
  console.info(JSON.stringify({fixture:'energy-step.wav',quiet,loud,returnQuiet,silent,highEnergyRegions:a.highEnergySegments}))
 })
 it('aperiodic pulses leave detectable, time-local onset feature',()=>{
  const row=oracle.audio.find(x=>x.file==='sync-pulses.wav')!,a=analyze(row)
  const onsets=row.onsetsSec!,measured=onsets.map(t=>{
    let best={t,score:0}
    for(let x=t-.12;x<=t+.12;x+=.01){let score=sampleAt(a,x).onset;if(score>best.score)best={t:x,score}}
    return {expected:t,observedLogicalPeakSec:best.t,score:best.score,featurePeakDeltaMs:(best.t-t)*1000}
  })
  // Detect logical features with independent onset times; this does not prove
  // audible physical A/V sync which requires common-timebase recorded outputs.
  expect(measured.every(x=>x.score>.1)).toBe(true)
  console.info(JSON.stringify({fixture:'sync-pulses.wav',note:'Logical analysis only, not physical A/V sync',measured}))
 })
})
