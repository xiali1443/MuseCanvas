import type { AudioAnalysis, AudioFeatures, TemplateId } from '../contracts/types.js';
import { SPECTRUM_BINS } from '../contracts/audio.js';
import { FRAME_STRIDE } from './analysis.js';

export interface MutableFeatureFrame {
  time:number;energy:number;low:number;mid:number;high:number;onset:number;beatPulse:number;spectrum:Float32Array;
}
export function createFeatureFrame(time=0):MutableFeatureFrame {
  return {time,energy:0,low:0,mid:0,high:0,onset:0,beatPulse:0,spectrum:new Float32Array(SPECTRUM_BINS)};
}
function clearFrame(time:number,out:MutableFeatureFrame):MutableFeatureFrame {
  out.time=time;out.energy=0;out.low=0;out.mid=0;out.high=0;out.onset=0;out.beatPulse=0;out.spectrum.fill(0);return out;
}
const unit=(x:number)=>Number.isFinite(x)?Math.max(0,Math.min(1,x)):0;
/** One absolute-time lookup for playback, paused scrubbing, preview and media export.
 *  Pass a private reusable output to avoid allocating each RAF; omit to get independent data. */
export function sampleAt(analysis:AudioAnalysis|null|undefined,time:number,out=createFeatureFrame()):AudioFeatures {
  const t=Number.isFinite(time)?time:0;
  if(out.spectrum.length!==SPECTRUM_BINS) out.spectrum=new Float32Array(SPECTRUM_BINS);
  if(!analysis||!Number.isFinite(time)||t<0||t>=analysis.duration||!Number.isFinite(analysis.duration)||!Number.isFinite(analysis.frameStep)||analysis.frameStep<=0||analysis.frameStride!==FRAME_STRIDE||analysis.frames.length<FRAME_STRIDE||analysis.frames.length%FRAME_STRIDE!==0)return clearFrame(t,out);
  const pos=t/analysis.frameStep,count=analysis.frames.length/FRAME_STRIDE;
  const a=Math.min(count-1,Math.floor(pos)),b=Math.min(count-1,a+1),mix=Math.min(1,Math.max(0,pos-a));
  const from=a*FRAME_STRIDE,to=b*FRAME_STRIDE,frames=analysis.frames;
  function at(i:number){const x=frames[from+i]!,y=frames[to+i]!;return unit(x+(y-x)*mix);}
  out.time=t;out.energy=at(0);out.low=at(1);out.mid=at(2);out.high=at(3);out.onset=at(4);out.beatPulse=at(5);
  for(let i=0;i<SPECTRUM_BINS;i++)out.spectrum[i]=at(i+6);
  return out;
}

export type StyleRecommendation = Readonly<{templateId:TemplateId;reason:string;palette:readonly string[]}>;
/** Explicit deterministic suggestions; signals do not infer genre, emotions, or chorus labels. */
export function recommendStyles(analysis:AudioAnalysis):readonly StyleRecommendation[] {
  const {low,mid,high}=analysis.bandBalance, bpm=analysis.bpm, confident=bpm!==null&&analysis.bpmConfidence>=0.55;
  if(low+mid+high<0.01)return [{templateId:'bloom-within',reason:'音频持续能量很低或静音，建议保留自然缓慢的环境动画。',palette:['#171A24','#947FA7','#E5BCC5']}];
  const result:StyleRecommendation[]=[];
  if(low>=0.48)result.push({templateId:'luminous-reef',reason:`低频功率占比约 ${Math.round(low*100)}%，适合海生生物悠缓的游动与水下扩散。`,palette:['#03121F','#155A74','#6CC6CA']});
  if(confident&&bpm>=110)result.push({templateId:'vinyl-memories',reason:`可检测到规则脉冲，估计约 ${bpm} BPM，适合克制的唱片旋转和光影响应。`,palette:['#101821','#92DAB0','#D1E7EA']});
  if(high>=0.38)result.push({templateId:'two-moons',reason:`高频功率占比约 ${Math.round(high*100)}%，建议用星光与银河细节表现。`,palette:['#121529','#7282AA','#DBE8F4']});
  if(mid>=0.43)result.push({templateId:'bloom-within',reason:`中频功率占比约 ${Math.round(mid*100)}%，适合花瓣和材质呼吸等细节变化。`,palette:['#231A31','#B791AA','#F4D0B5']});
  if(confident&&bpm<110)result.push({templateId:'afterglow-highway',reason:`估计约 ${bpm} BPM，空间推进可以保持缓慢、连贯。`,palette:['#532A39','#CE7959','#F3BF80']});
  if(!result.length)result.push({templateId:'vinyl-memories',reason:'节拍估计不够确定或频段较均衡，建议使用稳定唱片与暖光设计，不强行节拍同步。',palette:['#25201D','#A56B4F','#D5C0A4']});
  return result.slice(0,3);
}
