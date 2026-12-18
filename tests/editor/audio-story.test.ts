import {describe,it,expect} from 'vitest'
import {energyEnvelope,formatAudioMoment} from '../../src/components/audioStoryData'
import {FRAME_STRIDE} from '../../src/analysis/analysis'
import type {AudioAnalysis} from '../../src/contracts'
function fixture(values:number[]):AudioAnalysis{
 const frames=new Float32Array(values.length*FRAME_STRIDE);values.forEach((value,i)=>frames[i*FRAME_STRIDE]=value)
 return {duration:values.length,sampleRate:24000,frameStep:1,frameStride:FRAME_STRIDE,frames,waveform:{min:new Float32Array(),max:new Float32Array(),stepSec:1},beats:[],bpm:null,bpmConfidence:0,highEnergySegments:[],bandBalance:{low:0,mid:0,high:0}}
}
describe('truthful local energy curve',()=>{
 it('keeps actual contiguous peaks without invented signal',()=>{expect(energyEnvelope(fixture([0,.25,.5,1]),2)).toEqual([.25,1]);expect(energyEnvelope(fixture([0,0,0]),2)).toEqual([0,0])})
 it('handles frames with nonfinite values and bounds the displayed data',()=>{expect(energyEnvelope(fixture([NaN,2,-1,.5]),2)).toEqual([1,.5]);expect(energyEnvelope(fixture([]))).toEqual([]);expect(energyEnvelope(fixture([0,1]),1000)).toEqual([])})
 it('formats observed timestamps',()=>{expect(formatAudioMoment(65)).toBe('1:05');expect(formatAudioMoment(2.38)).toBe('0:02.4')})
})
