import type { AudioAnalysis } from '../contracts/types.js';
import { SPECTRUM_BINS } from '../contracts/audio.js';
import { ANALYSIS_RATE, FFT_SIZE, FRAME_CHANNELS, FRAME_STEP, HOP_SIZE, SILENCE_RMS, SPECTRUM_MIN_HZ, SPECTRUM_MAX_HZ } from './constants.js';
import { Radix2Fft, hannWindow } from './fft.js';
import { extractWaveform, resamplePCM, validatePCM } from './pcm.js';
import { detectOnsets, chooseTempo, makePulseTrack, shortEnvelope } from './tempo.js';

export const FRAME_STRIDE = FRAME_CHANNELS.length + SPECTRUM_BINS;
export const SPECTRUM_EDGES = Object.freeze(Array.from({length:SPECTRUM_BINS+1}, (_,i)=>SPECTRUM_MIN_HZ*(SPECTRUM_MAX_HZ/SPECTRUM_MIN_HZ)**(i/SPECTRUM_BINS)));
const clamp = (x:number,min=0,max=1)=>Math.max(min,Math.min(max,x));
const unit = (x:number)=>Number.isFinite(x)?clamp(x):0;
export type AnalysisProgress = Readonly<{phase:'prepare'|'spectrum'|'tempo'|'smooth'|'complete'; fraction:number}>;
export interface AnalyzeOptions { signal?:AbortSignal; onProgress?:(p:AnalysisProgress)=>void; waveformPoints?:number }

function quantile(values: ArrayLike<number>, q:number):number {
  if (!values.length) return 0;
  const sorted=Array.from(values).sort((a,b)=>a-b), p=clamp(q)*(sorted.length-1), lo=Math.floor(p);
  return sorted[lo]!+(sorted[Math.min(sorted.length-1,lo+1)]!-sorted[lo]!)*(p-lo);
}

/** Integrate fractional FFT-bin cells into logarithmic bands to avoid empty low bands. */
const BIN_HZ=ANALYSIS_RATE/FFT_SIZE;
const FFT_BAND_WEIGHTS = Array.from({length: FFT_SIZE/2+1},(_,k)=>{
  const lo=Math.max(0,(k-0.5)*BIN_HZ), hi=Math.min(ANALYSIS_RATE/2,(k+0.5)*BIN_HZ), result:Array<[number,number]>=[];
  for(let b=0;b<SPECTRUM_BINS;b++) {
    const overlap=Math.min(hi,SPECTRUM_EDGES[b+1]!)-Math.max(lo,SPECTRUM_EDGES[b]!);
    if(overlap>0) result.push([b,overlap/(hi-lo)]);
  }
  const low=clamp((Math.min(hi,250)-lo)/(hi-lo)), mid=clamp((Math.min(hi,4000)-Math.max(lo,250))/(hi-lo));
  return {bands:result, low,mid,high:Math.max(0,1-low-mid)};
});

const smoothed=(previous:number,target:number,attack:number,release:number,maxStep:number):number=>{
  const tau=target>previous?attack:release;
  const delta=(target-previous)*(1-Math.exp(-FRAME_STEP/tau));
  return unit(previous+clamp(delta,-maxStep,maxStep));
};

/** Candidate energetic sections, not asserted choruses. A steady signal has no relative high-energy section. */
function energeticSections(raw:Float32Array, duration:number): Array<{start:number;end:number;score:number}> {
  if(raw.length<30)return [];
  const prefix=new Float64Array(raw.length+1);
  for(let i=0;i<raw.length;i++)prefix[i+1]=prefix[i]!+raw[i]!;
  const window=Math.max(1,Math.round(0.45/FRAME_STEP)), averages=new Float32Array(raw.length);
  let sum=0,square=0;
  for(let i=0;i<raw.length;i++){
    const a=Math.max(0,i-window),b=Math.min(raw.length,i+window+1);
    averages[i]=(prefix[b]!-prefix[a]!)/(b-a);
    sum+=averages[i]!;square+=averages[i]!**2;
  }
  const mean=sum/averages.length,sd=Math.sqrt(Math.max(0,square/averages.length-mean**2));
  if(sd<0.035||mean<0.015)return [];
  const threshold=Math.max(0.16,mean+0.35*sd,quantile(averages,0.67));
  const maxGap=Math.round(0.22/FRAME_STEP), segments:Array<{start:number;end:number;score:number}>=[];
  let first=-1,last=-1,peak=0;
  const flush=()=>{if(first>=0 && (last-first+1)*FRAME_STEP>=0.55)segments.push({start:Math.min(duration,first*FRAME_STEP),end:Math.min(duration,(last+1)*FRAME_STEP),score:unit(peak)});first=-1;last=-1;peak=0;};
  for(let i=0;i<averages.length;i++){
    if(averages[i]!>=threshold){if(first<0)first=i;last=i;peak=Math.max(peak,averages[i]!);}
    else if(first>=0&&i-last>maxGap)flush();
  }
  flush();
  return segments.sort((a,b)=>b.score-a.score).slice(0,12).sort((a,b)=>a.start-b.start);
}

/** Analyze genuine PCM locally. AudioFeatures are packed at exactly 50 Hz:
 *  energy, low, mid, high, onset, beatPulse, 32 spectrum bands. All output values
 *  normalized 0..1, seconds everywhere. No wall clock or nondeterministic generation. */
export function analyzePCM(channels:readonly Float32Array[], sourceRate:number, options:AnalyzeOptions={}):AudioAnalysis {
  const duration=validatePCM(channels,sourceRate);
  const check=()=>{if(options.signal?.aborted)throw new DOMException('Audio analysis canceled','AbortError');};
  const progress=(phase:AnalysisProgress['phase'],fraction:number)=>{check();options.onProgress?.({phase,fraction});};
  progress('prepare',0);
  const waveform=extractWaveform(channels,sourceRate,options.waveformPoints);
  const pcm=resamplePCM(channels,sourceRate,ANALYSIS_RATE,check);
  progress('prepare',0.12);
  const frameCount=Math.max(2,Math.ceil(duration/FRAME_STEP)+1), raw=new Float32Array(frameCount*4), rawSpectrum=new Float32Array(frameCount*SPECTRUM_BINS);
  const rms=new Float32Array(frameCount), spectralPeak=new Float32Array(frameCount), flux=new Float32Array(frameCount), bassFlux=new Float32Array(frameCount);
  const fft=new Radix2Fft(FFT_SIZE), window=hannWindow(FFT_SIZE), windowEnergy=window.reduce((sum,x)=>sum+x*x,0), power=new Float64Array(FFT_SIZE/2+1);
  const bandPower=new Float64Array(SPECTRUM_BINS), prev=new Float32Array(SPECTRUM_BINS);
  let lowSum=0,midSum=0,highSum=0,previousEnergy=0,previousBass=0;
  for(let i=0;i<frameCount;i++) {
    if(i%64===0)progress('spectrum',0.12+0.64*i/frameCount);
    power.fill(0);bandPower.fill(0);
    const center=i*HOP_SIZE;
    // Average powers across channels, avoiding cancellation of inverted stereo.
    for(const channel of pcm) {
      fft.transformWindow(channel,center,window);
      for(let k=0;k<power.length;k++){
        const oneSided=(k===0||k===FFT_SIZE/2)?1:2;
        power[k]=power[k]!+oneSided*(fft.real[k]!**2+fft.imag[k]!**2)/(FFT_SIZE*windowEnergy*pcm.length);
      }
    }
    let low=0,mid=0,high=0,peak=0;
    // Ignore pure DC. End-user analysis based on audible frequency bins.
    for(let k=1;k<power.length;k++) {
      const p=power[k]!,w=FFT_BAND_WEIGHTS[k]!;
      low+=p*w.low;mid+=p*w.mid;high+=p*w.high;
      for(const [b,m] of w.bands)bandPower[b]=bandPower[b]!+p*m;
    }
    const level=Math.sqrt(low+mid+high), silent=level<SILENCE_RMS;
    raw[i*4]=silent?0:level;raw[i*4+1]=silent?0:Math.sqrt(low);raw[i*4+2]=silent?0:Math.sqrt(mid);raw[i*4+3]=silent?0:Math.sqrt(high);
    rms[i]=raw[i*4]!;
    if(!silent){lowSum+=low;midSum+=mid;highSum+=high;}
    let novelty=0;
    for(let k=0;k<SPECTRUM_BINS;k++) {
      const amplitude=silent?0:Math.sqrt(bandPower[k]!), compressed=Math.log1p(35*amplitude);
      novelty+=Math.max(0,compressed-prev[k]!);prev[k]=compressed;
      rawSpectrum[i*SPECTRUM_BINS+k]=amplitude;peak=Math.max(peak,amplitude);
    }
    spectralPeak[i]=peak;
    const compressedEnergy=Math.log1p(20*level);
    flux[i]=silent?0:(novelty/SPECTRUM_BINS+0.32*Math.max(0,compressedEnergy-previousEnergy));
    previousEnergy=compressedEnergy;
    const compressedBass=Math.log1p(35*Math.sqrt(low));bassFlux[i]=silent?0:Math.max(0,compressedBass-previousBass);previousBass=compressedBass;
  }
  progress('tempo',0.77);
  const onsets=detectOnsets(flux,rms,FRAME_STEP,duration,shortEnvelope(pcm,ANALYSIS_RATE)), tempo=chooseTempo(onsets,bassFlux,FRAME_STEP);
  const onsetPulse=makePulseTrack(onsets,frameCount,FRAME_STEP);
  const beatEvents=tempo.beats.map(t=>({time:t,strength:onsets.find(o=>o.time===t)?.strength??1}));
  const beatPulse=makePulseTrack(beatEvents,frameCount,FRAME_STEP,true);
  const levelReference=Math.max(0.03,quantile(rms,0.95)), spectrumReference=Math.max(0.008,quantile(spectralPeak,0.95));
  const frames=new Float32Array(frameCount*FRAME_STRIDE), domainEnergy=new Float32Array(frameCount), previous=new Float32Array(FRAME_STRIDE);
  const normLevel=(x:number)=>unit(Math.max(0,x-SILENCE_RMS)/(levelReference-SILENCE_RMS));
  const normSpectrum=(x:number)=>unit(Math.log1p(6*Math.max(0,x-SILENCE_RMS)/(spectrumReference-SILENCE_RMS))/Math.log(7));
  for(let i=0;i<frameCount;i++) {
    if(i%256===0)progress('smooth',0.83+0.16*i/frameCount);
    const offset=i*FRAME_STRIDE;
    // Gentle terminal taper ensures timeline reaching exact audio EOF does not cause a harsh jump.
    const tailT=clamp((duration-i*FRAME_STEP)/0.20),tail=tailT*tailT*(3-2*tailT);
    domainEnergy[i]=normLevel(raw[i*4]!);
    for(let j=0;j<4;j++) {
      const target=normLevel(raw[i*4+j]!);
      previous[j]=smoothed(previous[j]!,target,0.10,0.23,0.11);
      frames[offset+j]=previous[j]!*tail;
    }
    frames[offset+4]=unit(onsetPulse[i]!*tail);
    frames[offset+5]=unit(beatPulse[i]!*tail);
    for(let k=0;k<SPECTRUM_BINS;k++) {
      const j=k+6,target=normSpectrum(rawSpectrum[i*SPECTRUM_BINS+k]!);
      previous[j]=smoothed(previous[j]!,target,0.075,0.19,0.13);
      frames[offset+j]=previous[j]!*tail;
    }
  }
  const total=lowSum+midSum+highSum;
  const bandBalance=total>1e-12?{low:lowSum/total,mid:midSum/total,high:highSum/total}:{low:0,mid:0,high:0};
  const highEnergySegments=energeticSections(domainEnergy,duration);
  progress('complete',1);
  return {
    duration,sampleRate:ANALYSIS_RATE,frameStep:FRAME_STEP,frameStride:FRAME_STRIDE,frames,waveform,
    beats:tempo.beats,bpm:tempo.bpm,bpmConfidence:tempo.confidence,highEnergySegments,bandBalance,
  };
}
