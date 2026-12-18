import {describe,it,expect} from 'vitest';
import {analyzePCM,FRAME_STRIDE} from '../../src/analysis/analysis.js';
import {sampleAt,createFeatureFrame} from '../../src/analysis/sample.js';
import {resamplePCM,extractWaveform} from '../../src/analysis/pcm.js';
import {AudioAnalysisCache,estimateAnalysisBytes,makeAnalysisCacheKey,isValidAnalysis} from '../../src/analysis/cache.js';
import {synthesizeDemoPCM,DEMO_MUSIC_BPM,createDemoMusicBlob,createDemoMusicBlobAsync} from '../../src/audio/demo.js';
import {positionForElapsed} from '../../src/audio/transport.js';
import {clickTrack,tone,energyStep,irregularTrack} from './fixtures.js';

describe('actual offline audio analysis',()=>{
  it.each([24000,44100,48000].flatMap(rate=>[60,90,120,150].map(bpm=>[rate,bpm] as const)))('known local %d Hz %d BPM', (rate,bpm)=>{
    const fixture=clickTrack(bpm,14,rate,rate===44100?'soft':'percussive');const a=analyzePCM(fixture.channels,rate);
    expect(a.bpm).not.toBeNull();expect(Math.abs(a.bpm!-bpm)/bpm).toBeLessThanOrEqual(.03);expect(a.bpmConfidence).toBeGreaterThan(.65);
    const errors=a.beats.map(actual=>Math.min(...fixture.onsets.map(t=>Math.abs(actual-t))));expect(Math.max(...errors)).toBeLessThan(.08);
    expect(a.beats.length).toBeGreaterThanOrEqual(fixture.onsets.length-1);expect(a.frameStride).toBe(38);expect(a.frameStep).toBe(.02);expect(a.sampleRate).toBe(24000);expect(a.frames.every(x=>Number.isFinite(x)&&x>=0&&x<=1)).toBe(true);
  },20000);
  it.each([[65,'low'],[800,'mid'],[6000,'high']] as const)('actual power dominance %d Hz %s',(frequency,band)=>{
    const a=analyzePCM(tone(frequency,3,48000),48000);expect(a.bandBalance[band]).toBeGreaterThan(.96);expect(sampleAt(a,1.5)[band]).toBeGreaterThan(.8);expect(a.bpm).toBeNull();
  });
  it('silence produces no fake rhythm or features',()=>{
    const a=analyzePCM([new Float32Array(72000)],24000);expect(a.bpm).toBeNull();expect(a.bpmConfidence).toBe(0);expect(a.frames.every(x=>x===0)).toBe(true);expect(a.beats).toEqual([]);expect(a.highEnergySegments).toEqual([]);expect(a.bandBalance).toEqual({low:0,mid:0,high:0});
  });
  it('preserves anti-phase stereo energy',()=>{const mono=tone(82,3,48000)[0]!,a=analyzePCM([mono,mono.map(x=>-x)],48000);expect(a.bandBalance.low).toBeGreaterThan(.98);expect(sampleAt(a,1).energy).toBeGreaterThan(.8);});
  it('anti-alias filter removes out-of-band 18kHz before 24kHz resample',()=>{const x=resamplePCM(tone(18000,2,48000),48000)[0]!.subarray(100,47900);expect(Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length)).toBeLessThan(.004);});
  it('smoothes actual energy step with bounded 20ms increments and identifies candidate energetic section',()=>{
    const a=analyzePCM(energyStep(),24000);let m=0;for(let i=FRAME_STRIDE;i<a.frames.length;i+=FRAME_STRIDE)m=Math.max(m,Math.abs(a.frames[i]!-a.frames[i-FRAME_STRIDE]!));
    expect(m).toBeLessThanOrEqual(.201);expect(sampleAt(a,1).energy).toBeLessThan(.15);expect(sampleAt(a,3).energy).toBeGreaterThan(.8);expect(a.highEnergySegments.some(s=>s.start>=1.6&&s.start<3&&s.end>5&&s.end<6.5)).toBe(true);
  });
  it('declines strong rhythm confidence on aperiodic audio',()=>{const a=analyzePCM(irregularTrack(),24000);expect(a.bpm===null||a.bpmConfidence<.72).toBe(true);});
  it('sampleAt independent of evaluation history, handles invalid times safely',()=>{
    const f=clickTrack(90,8),a=analyzePCM(f.channels,f.sampleRate),b=analyzePCM(f.channels,f.sampleRate);expect(a.frames).toEqual(b.frames);const first=sampleAt(a,2.345);sampleAt(a,7.8);sampleAt(a,.123);expect(sampleAt(a,2.345)).toEqual(first);
    expect(sampleAt(a,-1).energy).toBe(0);expect(sampleAt(a,a.duration).energy).toBe(0);expect(sampleAt(a,NaN).energy).toBe(0);expect(sampleAt(null,2).energy).toBe(0);const reuse=createFeatureFrame();expect(sampleAt(a,1,reuse)).toBe(reuse);expect(sampleAt(a,1,reuse)).toEqual(sampleAt(a,1));
  });
  it('waveform real extrema and invalid channel lengths rejected',()=>{
    const w=extractWaveform([new Float32Array([-1,.2,.4,.6,-.8,.8,.01,-.5])],24000,4);expect(Array.from(w.min).map(x=>+x.toFixed(2))).toEqual([-1,.4,-.8,-.5]);expect(Array.from(w.max).map(x=>+x.toFixed(2))).toEqual([.2,.6,.8,.01]);
    expect(()=>analyzePCM([],24000)).toThrow();expect(()=>analyzePCM([new Float32Array(1),new Float32Array(2)],24000)).toThrow();expect(()=>analyzePCM([new Float32Array(0)],24000)).toThrow();
  });
  it('aborts before DSP when signal has been canceled',()=>{const c=new AbortController();c.abort();expect(()=>analyzePCM(tone(440,.2),24000,{signal:c.signal})).toThrow(/canceled/);});
  it('authored original demo resolves 96 BPM despite melodic eighth-note subdivisions',()=>{const d=synthesizeDemoPCM(),a=analyzePCM(d.channels,d.sampleRate);expect(a.bpm).not.toBeNull();expect(Math.abs(a.bpm!-DEMO_MUSIC_BPM)/DEMO_MUSIC_BPM).toBeLessThanOrEqual(.03);expect(a.duration).toBe(30);expect(a.beats.length).toBeLessThan(48);expect(d.channels.length).toBe(2);expect(createDemoMusicBlob().size).toBe(2880044);},20000);
  it('analysis cache validates data, tracks budget and evicts LRU',()=>{
    const a=analyzePCM(tone(440,1),24000),size=estimateAnalysisBytes(a),cache=new AudioAnalysisCache(size+1024),x=makeAnalysisCacheKey('a'.repeat(64),24000,1,24000),y=makeAnalysisCacheKey('b'.repeat(64),24000,1,24000);
    expect(x).not.toBeNull();expect(y).not.toEqual(x);expect(makeAnalysisCacheKey('a'.repeat(64),24000,1,24000,128)).not.toEqual(x);expect(cache.put(x,a)).toBe(true);expect(cache.get(x)).toBe(a);expect(cache.put(y,a)).toBe(true);expect(cache.size).toBe(1);expect(cache.get(x)).toBeUndefined();expect(cache.get(y)).toBe(a);expect(cache.byteLength).toBeLessThanOrEqual(cache.limitBytes);const bad={...a,frames:a.frames.slice()};bad.frames[0]=NaN;expect(isValidAnalysis(bad)).toBe(false);expect(cache.put(x,bad)).toBe(false);cache.clear();expect(cache.size).toBe(0);
  });
  it('async original demo preserves actual WAV and preaborted request rejects',async()=>{const a=createDemoMusicBlob(),b=await createDemoMusicBlobAsync();expect(new Uint8Array(await b.arrayBuffer())).toEqual(new Uint8Array(await a.arrayBuffer()));const c=new AbortController();c.abort();await expect(createDemoMusicBlobAsync({signal:c.signal})).rejects.toMatchObject({name:'AbortError'});},20000);
  it('sample clock modulo loop has no frame-integration drift across 30 minutes',()=>{const loop={enabled:true,start:2.25,end:3};expect(positionForElapsed(2.48,1800.11,10,loop)).toBeCloseTo(2.59,9);expect(positionForElapsed(7,40,10,{...loop,enabled:false})).toBe(10);});
});
