import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {analyzePCM,FRAME_STRIDE} from '../../src/analysis/analysis.js';
import {sampleAt,createFeatureFrame,recommendStyles} from '../../src/analysis/sample.js';
import {resamplePCM,extractWaveform} from '../../src/analysis/pcm.js';
import {AudioAnalysisCache,estimateAnalysisBytes,makeAnalysisCacheKey,isValidAnalysis} from '../../src/analysis/cache.js';
import {synthesizeDemoPCM,DEMO_MUSIC_BPM} from '../../src/audio/demo.js';
import {positionForElapsed} from '../../src/audio/transport.js';
import {clickTrack,tone,energyStep,irregularTrack} from './fixtures.js';

const report:Record<string,unknown>={algorithm:[],frequency:[],timing:[],engine:process.version};
const starts=performance.now();let tests=0;
function check(title:string,fn:()=>void){fn();tests++;console.log('PASS',title);}
function nearest(times:readonly number[],t:number){return Math.min(...times.map(x=>Math.abs(x-t)));}
for(const rate of [24000,44100,48000]) for(const bpm of [60,90,120,150]) {
  check(`known ${bpm} BPM / ${rate} Hz`,()=>{
    const fixture=clickTrack(bpm,14,rate,rate===44100?'soft':'percussive',.31);
    const start=performance.now(),analysis=analyzePCM(fixture.channels,rate),elapsedMs=performance.now()-start;
    const error=analysis.bpm===null?Infinity:Math.abs(analysis.bpm-bpm)/bpm;
    const mae=analysis.beats.reduce((sum,t)=>sum+nearest(fixture.onsets,t),0)/Math.max(1,analysis.beats.length);
    const missed=fixture.onsets.filter(t=>nearest(analysis.beats,t)>.08).length;
    (report.algorithm as unknown[]).push({expected:bpm,actual:analysis.bpm,confidence:analysis.bpmConfidence,relativeError:error,meanOnsetErrorMs:mae*1000,missed,beats:analysis.beats.length,expectedBeats:fixture.onsets.length,sourceRate:rate,analysisRate:analysis.sampleRate,processingMs:elapsedMs});
    assert.ok(error<=.03,`BPM expected=${bpm} actual=${analysis.bpm}`);assert.ok(analysis.bpmConfidence>.65,`confidence ${analysis.bpmConfidence}`);
    assert.ok(mae<.06&&missed<=1,`timing mae=${mae}, missed=${missed}`);
    assert.equal(analysis.frameStride,FRAME_STRIDE);assert.equal(analysis.frameStep,.02);assert.equal(analysis.sampleRate,24000);
  });
}
for(const [frequency,band] of [[65,'low'],[800,'mid'],[6000,'high']] as const){check(`frequency dominance ${frequency} Hz`,()=>{
  const analysis=analyzePCM(tone(frequency,3,48000),48000),f=sampleAt(analysis,1.5);
  (report.frequency as unknown[]).push({frequency,expected:band,bandBalance:analysis.bandBalance,normalized:{low:f.low,mid:f.mid,high:f.high},bpm:analysis.bpm});
  assert.ok(analysis.bandBalance[band]>.96,JSON.stringify(analysis.bandBalance));assert.ok(f[band]>.8);assert.equal(analysis.bpm,null);
});}
check('silence is exact zero; no tempo, fake beat, or invented energetic section',()=>{
  const analysis=analyzePCM([new Float32Array(24000*3)],24000);assert.equal(analysis.bpm,null);assert.equal(analysis.bpmConfidence,0);assert.deepEqual(analysis.beats,[]);assert.deepEqual(analysis.highEnergySegments,[]);
  assert.ok(analysis.frames.every(x=>x===0));assert.ok(analysis.waveform.min.every(x=>x===0));assert.ok(analysis.waveform.max.every(x=>x===0));assert.deepEqual(analysis.bandBalance,{low:0,mid:0,high:0});
});
check('anti-phase stereo retains low-frequency content',()=>{
  const mono=tone(82,3,48000)[0]!,analysis=analyzePCM([mono,mono.map(x=>-x)],48000);
  assert.ok(analysis.bandBalance.low>.98);assert.ok(sampleAt(analysis,1).energy>.8);assert.ok(Math.min(...analysis.waveform.min)<-.4);assert.ok(Math.max(...analysis.waveform.max)>.4);
});
check('high-frequency rejection before 24k resampling',()=>{
 const down=resamplePCM(tone(18000,2,48000),48000)[0]!,rms=Math.sqrt(down.subarray(100,down.length-100).reduce((s,x)=>s+x*x,0)/(down.length-200));
 assert.ok(rms<.004,`${rms}`);
});
check('energy step yields measured energetic segment and bounded ramps',()=>{
  const a=analyzePCM(energyStep(),24000),before=sampleAt(a,1),after=sampleAt(a,3);let maximum=0;
  for(let i=a.frameStride;i<a.frames.length;i+=a.frameStride)maximum=Math.max(maximum,Math.abs(a.frames[i]!-a.frames[i-a.frameStride]!));
  (report.timing as unknown[]).push({name:'energy-step',before:before.energy,after:after.energy,maximumAdjacentEnergyChange:maximum,segments:a.highEnergySegments});
  assert.ok(before.energy<.15&&after.energy>.8);assert.ok(maximum<=.201);assert.ok(a.highEnergySegments.some(s=>s.start>=1.6&&s.start<3&&s.end>5&&s.end<6.5));
});
check('irregular transients never produce falsely high BPM confidence',()=>{
  const a=analyzePCM(irregularTrack(),24000);(report.timing as unknown[]).push({name:'irregular',bpm:a.bpm,confidence:a.bpmConfidence,beats:a.beats.length});assert.ok(a.bpm===null||a.bpmConfidence<.72);
});
check('absolute-time sampling/repeated seeks deterministic and invalid times zero',()=>{
  const f=clickTrack(90,8),a=analyzePCM(f.channels,f.sampleRate),b=analyzePCM(f.channels,f.sampleRate);
  assert.deepEqual(a.frames,b.frames);const first=sampleAt(a,2.345);sampleAt(a,7.8);sampleAt(a,.123);assert.deepEqual(sampleAt(a,2.345),first);
  assert.equal(sampleAt(a,-1).energy,0);assert.equal(sampleAt(a,a.duration).energy,0);assert.equal(sampleAt(a,NaN).energy,0);assert.equal(sampleAt(null,2).energy,0);
  const reuse=createFeatureFrame();assert.equal(sampleAt(a,1,reuse),reuse);assert.deepEqual(sampleAt(a,1,reuse),sampleAt(a,1));assert.ok(recommendStyles(a)[0]!.reason.length>5);
});
check('waveform actual min/max and validity',()=>{
  const w=extractWaveform([new Float32Array([-1,.2,.4,.6,-.8,.8,.01,-.5])],24000,4);assert.deepEqual(Array.from(w.min).map(x=>+x.toFixed(2)),[-1,.4,-.8,-.5]);assert.deepEqual(Array.from(w.max).map(x=>+x.toFixed(2)),[.2,.6,.8,.01]);
  assert.throws(()=>analyzePCM([],24000));assert.throws(()=>analyzePCM([new Float32Array(0)],24000));assert.throws(()=>analyzePCM([new Float32Array(1),new Float32Array(2)],24000));
});
check('cancellation at first checkpoint aborts',()=>{const c=new AbortController();c.abort();assert.throws(()=>analyzePCM(tone(440,.2),24000,{signal:c.signal}),{name:'AbortError'});});
check('sample-clock modulo survives 30-minute loop and endpoint clamp',()=>{
  const loop={enabled:true,start:2.25,end:3.0};assert.ok(Math.abs(positionForElapsed(2.48,1800.11,10,loop)-2.59)<1e-9);assert.equal(positionForElapsed(7,40,10,{...loop,enabled:false}),10);
});
check('recognize authored example 96 BPM instead of eighth-note octave; no fake beats',()=>{
  const d=synthesizeDemoPCM(),a=analyzePCM(d.channels,d.sampleRate);
  (report.algorithm as unknown[]).push({name:'original demo',expected:DEMO_MUSIC_BPM,actual:a.bpm,confidence:a.bpmConfidence,beats:a.beats.length,channels:d.channels.length,seconds:a.duration});
  assert.ok(a.bpm!==null&&Math.abs(a.bpm-DEMO_MUSIC_BPM)/DEMO_MUSIC_BPM<=.03);assert.equal(a.duration,30);assert.ok(a.beats.length<48);
});
check('bounded analysis cache rejects malformed data and evicts deterministic LRU',()=>{
  const a=analyzePCM(tone(440,1),24000),size=estimateAnalysisBytes(a),cache=new AudioAnalysisCache(size+1024);
  const x=makeAnalysisCacheKey('a'.repeat(64),24000,1,24000),y=makeAnalysisCacheKey('b'.repeat(64),24000,1,24000);
  assert.ok(x&&y&&x!==y);assert.ok(cache.put(x,a));assert.equal(cache.get(x),a);assert.ok(cache.put(y,a));assert.equal(cache.size,1);assert.equal(cache.get(x),undefined);assert.equal(cache.get(y),a);assert.ok(cache.byteLength<=cache.limitBytes);
  const malformed={...a,frames:a.frames.slice()};malformed.frames[0]=NaN;assert.equal(isValidAnalysis(malformed),false);assert.equal(cache.put(x,malformed),false);cache.clear();assert.equal(cache.size,0);
});
report.tests=tests;report.totalElapsedMs=performance.now()-starts;console.log(JSON.stringify(report,null,2));
