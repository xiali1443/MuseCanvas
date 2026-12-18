import { SILENCE_RMS } from './constants.js';

export type DetectedOnset = Readonly<{time: number; strength: number}>;
export type TempoEstimate = Readonly<{bpm: number | null; confidence: number; beats: readonly number[]}>;
const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));

/** A short-time RMS change detector used to refine long-window spectral peak timing. */
export function shortEnvelope(channels: readonly Float32Array[], sampleRate: number): {step: number; rise: Float32Array} {
  const hop = Math.max(1, Math.round(sampleRate * 0.005)), length = channels[0]!.length;
  const count = Math.ceil(length / hop), rise = new Float32Array(count);
  let previous = 0;
  for (let i = 0; i < count; i++) {
    const from = i * hop, to = Math.min(length, from + hop); let total = 0;
    for (const c of channels) for (let n = from; n < to; n++) total += c[n]! * c[n]!;
    const rms = Math.sqrt(total / Math.max(1, (to - from) * channels.length));
    const level = Math.log1p(35 * rms);
    rise[i] = Math.max(0, level - previous); previous = level;
  }
  return {step: hop / sampleRate, rise};
}

/** Local-adaptive spectral-flux peak picking. Uses measured novelty only;
 *  rejects steady-tone and quiet noise, with 140ms refractory period. */
export function detectOnsets(flux: Float32Array, rms: Float32Array, step: number, duration: number,
  envelope: ReturnType<typeof shortEnvelope>): DetectedOnset[] {
  const count = flux.length, prefix = new Float64Array(count + 1), prefixSq = new Float64Array(count + 1);
  let maximum = 0;
  for (let i = 0; i < count; i++) {
    const x = flux[i]!; prefix[i+1] = prefix[i]! + x; prefixSq[i+1] = prefixSq[i]! + x*x; maximum = Math.max(maximum, x);
  }
  if (maximum < 0.0015) return [];
  const radius = Math.max(4, Math.round(0.48 / step)), separation = 0.14;
  const candidates: Array<{time:number;strength:number}> = [];
  for (let i = 0; i < count; i++) {
    const value = flux[i]!;
    if (value < Math.max(0.0015, maximum * 0.025) || rms[i]! < SILENCE_RMS * 2) continue;
    if ((i > 0 && value < flux[i-1]!) || (i+1 < count && value <= flux[i+1]!)) continue;
    const lo = Math.max(0, i-radius), hi = Math.min(count, i+radius+1), n = hi-lo;
    const localMean = (prefix[hi]!-prefix[lo]!)/n;
    const sd = Math.sqrt(Math.max(0,(prefixSq[hi]!-prefixSq[lo]!)/n-localMean*localMean));
    if (value < localMean + 0.65 * sd || value < localMean * 1.3) continue;
    let time = i * step;
    // Refine physical onset time using shorter RMS windows if nearby measured attack exists.
    const center = Math.round(time / envelope.step), reach = Math.round(0.055 / envelope.step);
    let strongest = 0, best = center;
    for (let j = Math.max(0, center-reach); j <= Math.min(envelope.rise.length-1, center+reach); j++) {
      if (envelope.rise[j]! > strongest) { strongest = envelope.rise[j]!; best = j; }
    }
    if (strongest >= 0.025) time = Math.max(0, best * envelope.step);
    if (time >= duration) continue;
    const previous = candidates[candidates.length-1];
    if (previous && time - previous.time < separation) {
      if (value > previous.strength) candidates[candidates.length-1] = {time,strength:value};
    } else candidates.push({time,strength:value});
  }
  candidates.sort((a,b) => a.time-b.time);
  // Peak weights share a robust floor and do not turn very quiet artifacts into strong beats.
  const sorted = candidates.map(x=>x.strength).sort((a,b)=>a-b), reference = Math.max(0.015, sorted[Math.floor(sorted.length *0.9)] ?? 1);
  return candidates.map(o => ({time:o.time, strength:clamp(o.strength/reference)}));
}

/** Estimate regular pulse tempo from *actual transient* intervals and phase coherence.
 *  Neighbor intervals earn full support; a period dividing every interval into
 *  two or more steps is penalized to limit half/double-time errors. Missing beats
 *  are not invented. Confidence is a heuristic regularity/ambiguity score, not a
 *  statistical probability nor a musical downbeat classifier. */
export function estimateTempo(onsets: readonly DetectedOnset[]): TempoEstimate {
  const useful = onsets.filter(o=>Number.isFinite(o.time)&&o.strength>=0.07);
  if (useful.length < 4 || useful[useful.length-1]!.time-useful[0]!.time < 1.6) return {bpm:null,confidence:0,beats:[]};
  const intervals: Array<{value:number;weight:number}> = [];
  for (let i=1;i<useful.length;i++) {
    const gap=useful[i]!.time-useful[i-1]!.time;
    if (gap>=0.14 && gap<=3.0) intervals.push({value:gap,weight:0.2+0.8*Math.sqrt(useful[i]!.strength*useful[i-1]!.strength)});
  }
  if (intervals.length<3) return {bpm:null,confidence:0,beats:[]};
  const weightTotal=intervals.reduce((sum,x)=>sum+x.weight,0), onsetWeight=useful.reduce((sum,o)=>sum+o.strength,0);
  function rate(period:number): {period:number;score:number;coherence:number;phase:number} {
    let intervalScore=0;
    for (const x of intervals) {
      const count=Math.round(x.value/period);
      if (count<1 || count>4) continue;
      const residual=Math.abs(x.value-count*period), tolerance=Math.max(0.024,period*0.045)*Math.sqrt(count);
      intervalScore += x.weight * Math.exp(-0.5*(residual/tolerance)**2) * (count===1?1:0.62/Math.sqrt(count-1));
    }
    let sx=0,sy=0;
    for (const o of useful) {
      const angle=2*Math.PI*(o.time%period)/period;
      sx+=Math.cos(angle)*o.strength; sy+=Math.sin(angle)*o.strength;
    }
    const coherence=Math.hypot(sx,sy)/Math.max(1e-8,onsetWeight);
    let phase=Math.atan2(sy,sx)*period/(2*Math.PI);
    if (phase<0) phase+=period;
    return {period,score:0.76*(intervalScore/weightTotal)+0.24*coherence,coherence,phase};
  }
  const scored=[];
  // 48–216 BPM, broad enough for the intended genres while explicitly bounded.
  for(let p=60/216;p<=60/48;p+=0.004) scored.push(rate(p));
  scored.sort((a,b)=>b.score-a.score);
  const coarse=scored[0]!; let best=coarse;
  for(let p=Math.max(60/216,coarse.period-0.005);p<=Math.min(60/48,coarse.period+0.005);p+=0.00025) {
    const trial=rate(p); if(trial.score>best.score) best=trial;
  }
  const alternative=scored.find(x=>Math.abs(x.period/best.period-1)>0.07)?.score??0;
  const margin=clamp((best.score-alternative)/0.24), evidence=clamp((intervals.length-2)/7);
  const confidence=clamp(best.score*(0.52+0.28*evidence+0.20*margin));
  if (best.score<0.57 || confidence<0.48 || best.coherence<0.40) return {bpm:null,confidence:Math.min(0.47,confidence),beats:[]};
  // Select actual onsets near the estimated pulse phase; no interpolation across missing beats.
  const beats: number[]=[];
  for(const o of useful) {
    const m=((o.time-best.phase)%best.period+best.period)%best.period;
    if(Math.min(m,best.period-m)>Math.max(0.065,best.period*0.11)) continue;
    if(!beats.length||o.time-beats[beats.length-1]!>=best.period*0.48) beats.push(o.time);
  }
  if (beats.length<4) return {bpm:null,confidence:Math.min(0.47,confidence),beats:[]};
  return {bpm:Math.round(60/best.period*10)/10,confidence:Math.round(confidence*1000)/1000,beats};
}

/** Resolve a common octave ambiguity using independently measured bass attacks.
 * If an eighth-note arpeggio produces a 2x pulse but low-frequency attacks form
 * a strong, slower coherent grid, use that grid and keep confidence conservative.
 * The general-purpose estimate still handles tracks with no salient bass content. */
export function chooseTempo(onsets:readonly DetectedOnset[], bassFlux:Float32Array, step:number):TempoEstimate {
  const broad=estimateTempo(onsets);
  if(onsets.length<6)return broad;
  const accents=onsets.map(o=>{
    const frame=Math.round(o.time/step),reach=Math.round(.07/step);let peak=0;
    for(let i=Math.max(0,frame-reach);i<Math.min(bassFlux.length,frame+reach+1);i++)peak=Math.max(peak,bassFlux[i]!);
    return {onset:o,peak};
  });
  const ordered=accents.map(a=>a.peak).sort((a,b)=>a-b),reference=ordered[Math.floor(ordered.length*.80)]??0;
  if(reference<.045)return broad;
  const salient=accents.filter(a=>a.peak>=Math.max(.035,reference*.48)).map(a=>({time:a.onset.time,strength:clamp(a.peak/reference)}));
  if(salient.length<5||salient.length>onsets.length*.88)return broad;
  const bass=estimateTempo(salient);
  if(bass.bpm===null||bass.confidence<.61)return broad;
  const octave=broad.bpm!==null&&Math.abs(broad.bpm/bass.bpm-2)<.08;
  if(broad.bpm!==null&&!octave)return broad;
  // Keep actual pulse-aligned transients outside bass-heavy sections too.
  const period=60/bass.bpm, anchor=bass.beats[0]??salient[0]!.time, beats:number[]=[];
  for(const o of onsets){
    const m=((o.time-anchor)%period+period)%period;
    if(Math.min(m,period-m)>Math.max(.068,period*.11))continue;
    if(!beats.length||o.time-beats[beats.length-1]!>=period*.48)beats.push(o.time);
  }
  return {bpm:bass.bpm,confidence:Math.min(octave ? .86 : .82,bass.confidence),beats:beats.length>=4?beats:bass.beats};
}

/** C1 bounded pulse envelope sampled from time, independent of playback/frame history. */
export function makePulseTrack(events: readonly DetectedOnset[], frameCount:number, step:number, isBeat=false): Float32Array {
  const result = new Float32Array(frameCount), attack=0.080, decay=isBeat?0.25:0.19;
  for(const event of events) {
    // Precomputed analysis allows a 30ms anticipatory start, peak +50ms.
    const begin=event.time-0.030, peak=begin+attack, end=peak+decay;
    const amplitude=isBeat?0.72+0.28*event.strength:event.strength;
    for(let i=Math.max(0,Math.floor(begin/step));i<Math.min(frameCount,Math.ceil(end/step)+1);i++) {
      const t=i*step;
      if(t<begin||t>end) continue;
      const x=t<=peak?(t-begin)/attack:1-(t-peak)/decay;
      const v=amplitude*clamp(x)**2*(3-2*clamp(x));
      if(v>result[i]!) result[i]=v;
    }
  }
  return result;
}
