/** Fixed-time, pure authored evaluation. Render and export use the same logic. */
import type { AudioFeatures, Easing, Keyframe, Layer, MotionMode, ParamValue, ParameterRegistry, Project, PropertyRef } from './types'
import { sanitizeAudioFeatures } from './audio'
const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v))
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
function easing(mode:Easing,t:number){const q=clamp(t,0,1);switch(mode){
  case'hold':return 0;case'linear':return q;case'ease-in':return q*q;
  case'ease-out':return 1-(1-q)*(1-q);case'ease-in-out':return q*q*(3-2*q)
}}
function mixColor(a:string,b:string,t:number){
  const mix=(i:number)=>Math.round(lerp(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),t)).toString(16).padStart(2,'0')
  return '#'+mix(1)+mix(3)+mix(5)
}
/** Uses the preceding key's easing toward the next. Before first/after last, hold endpoint.
 * Validated track frames are sorted with unique milliseconds. Binary search scales to 5000. */
export function sampleKeyframes(frames:readonly Keyframe[],time:number):ParamValue|undefined{
  if(!frames.length)return
  if(!Number.isFinite(time)||time<=frames[0]!.time)return frames[0]!.value
  if(time>=frames[frames.length-1]!.time)return frames[frames.length-1]!.value
  let low=0,high=frames.length-1
  while(high-low>1){const mid=(low+high)>>1;if(frames[mid]!.time<=time)low=mid;else high=mid}
  const a=frames[low]!,b=frames[high]!,p=easing(a.easing,(time-a.time)/(b.time-a.time))
  if(typeof a.value==='number'&&typeof b.value==='number')return lerp(a.value,b.value,p)
  if(typeof a.value==='string'&&typeof b.value==='string'&&/^#[a-f0-9]{6}$/i.test(a.value)&&/^#[a-f0-9]{6}$/i.test(b.value))return mixColor(a.value,b.value,p)
  return a.value
}
type ResolvedLayer={layer:Layer; transform:Record<string,ParamValue>; params:Record<string,ParamValue>; text:Record<string,ParamValue>; visibleAtTime:boolean}
export interface ResolvedFrame { timeSec:number; audio:AudioFeatures; layers:ResolvedLayer[] }
function defaults(l:Layer,registry:ParameterRegistry){
  const defs=l.kind==='scene'?registry[l.templateId]:l.kind==='effect'?registry[l.effectId]:undefined
  return defs?Object.fromEntries(Object.entries(defs).map(([k,v])=>[k,v.default])):{}
}
function bag(state:ResolvedLayer,target:PropertyRef){return target.area==='transform'?state.transform:target.area==='param'?state.params:state.text}
export function evaluateProjectAt(project:Project,timeSec:number,audio:AudioFeatures,registry:ParameterRegistry,motion:MotionMode='normal'):ResolvedFrame{
  const time=clamp(Number.isFinite(timeSec)?timeSec:0,0,project.duration)
  const features=sanitizeAudioFeatures(audio,time)
  const states:ResolvedLayer[]=project.layers.map((l):ResolvedLayer=>({
    layer:l,transform:{...l.transform},params:{...defaults(l,registry),...l.params},
    text:l.kind==='text'?{text:l.text,fontSize:l.fontSize,letterSpacing:l.letterSpacing,color:l.color,stroke:l.stroke,strokeWidth:l.strokeWidth,shadowColor:l.shadowColor,shadowBlur:l.shadowBlur}:{},
    visibleAtTime:l.visible&&time>=l.range.start&&(time<l.range.end||(time===project.duration&&l.range.end===project.duration))
  }))
  const map=new Map(states.map(l=>[l.layer.id,l]))
  for(const track of project.tracks){const state=map.get(track.target.layerId),v=sampleKeyframes(track.frames,time);if(state&&v!==undefined)bag(state,track.target)[track.target.key]=v}
  for(const m of project.audioMappings){
    const state=map.get(m.target.layerId);if(!state)continue
    const b=bag(state,m.target),base=b[m.target.key];if(typeof base!=='number')continue
    const a=features[m.feature]*m.amount*(motion==='reduced'?.15:1)
    const v=m.mode==='multiply'?base*(1+a):base+(m.clampMax-m.clampMin)*a
    b[m.target.key]=clamp(v,m.clampMin,m.clampMax)
  }
  return {timeSec:time,audio:features,layers:states}
}
/** The exact inclusive-start, exclusive-end sampling grid (no extra repeated endpoint). */
export function exportFrameTimes(start:number,end:number,fps:number):number[]{
  if(![start,end,fps].every(Number.isFinite)||start<0||end<=start||!Number.isInteger(fps)||fps<1||fps>60)throw new RangeError('Invalid export interval')
  const count=Math.ceil((end-start)*fps-1e-9)
  if(count<1||count>1800)throw new RangeError('Export frame budget exceeded')
  return Array.from({length:count},(_,i)=>start+i/fps)
}
