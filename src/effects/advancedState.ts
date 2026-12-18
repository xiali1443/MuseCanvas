import type {AudioFeatures,ParamValue} from '../contracts/types'
import type {EffectFrame} from './basic'
import {ADVANCED_EFFECT_PARAMS,isAdvancedEffect,type AdvancedEffectId} from './advancedParams'
import {clamp,numberParam,colorParam,hash01,fract} from '../renderer/math'

export type SpectrumLayout='linear'|'ring'|'mirror'
export interface AdvancedState{
 readonly id:AdvancedEffectId
 readonly seed:number
 readonly time:number
 readonly sourceTime:number
 readonly speed:number
 readonly aspect:number
 readonly pixelHeight:number
 readonly quality:number
 readonly density:number
 readonly size:number
 readonly color:string
 readonly angle:number
 readonly strength:number
 readonly response:number
 readonly strengthAudio:number
 readonly motion:'normal'|'reduced'
 readonly spectrum:Float32Array
 readonly layout:SpectrumLayout
 readonly startOffset:number
 readonly interval:number
 readonly tailLength:number
}
const unit=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?clamp(v,0,1):0
const finite=(v:number,fallback:number,min:number,max:number)=>Number.isFinite(v)?clamp(v,min,max):fallback
const energyFor=(id:AdvancedEffectId,f:AudioFeatures)=> {
 switch(id){
  case 'snow':case 'stars':return .78*unit(f.high)+.22*unit(f.energy)
  case 'petals':case 'dust':return .68*unit(f.mid)+.32*unit(f.energy)
  case 'meteors':return .68*unit(f.onset)+.32*unit(f.high)
  case 'fog':case 'aurora':return .65*unit(f.low)+.35*unit(f.energy)
  default:return unit(f.energy)
 }
}
/** All uniform/geometry inputs are derived from the same absolute-time frame.
 * Untrusted numeric input is bounded even when invoked independently of schema checks.
 * Reduced mode freezes native motion, muffles the REAL spectrum and suppresses flashes. */
export function readAdvancedState(f:EffectFrame):AdvancedState {
 if(!isAdvancedEffect(f.effectId))throw Error('此效果不属于高级透明叠加组')
 const id=f.effectId,desc=ADVANCED_EFFECT_PARAMS[id] as Readonly<Record<string,
  {kind:string;default:ParamValue;min?:number;max?:number}>>
 const get=(k:string,otherwise:number,min:number,max:number)=>{
  const d=desc[k]
  return numberParam(f.params,k,typeof d?.default==='number'?d.default:otherwise,d?.min??min,d?.max??max)
 }
 const t=finite(f.timeSec,0,0,86400),motion=f.motion==='reduced'?'reduced':'normal'
 const speed=get('speed',1,0,2),response=get('audioResponse',.25,0,1)
 const spectrum=new Float32Array(32)
 for(let i=0;i<32;i++) spectrum[i]=unit(f.audio.spectrum[i])*response*(motion==='reduced'?.15:1)
 const layout=f.params.layout==='ring'||f.params.layout==='mirror'?f.params.layout:'linear'
 const s:AdvancedState={
  id,seed:Number.isFinite(f.seed)?f.seed>>>0:0,time:motion==='reduced'?0:t,sourceTime:t,
  aspect:finite(f.aspect,1,1/32,32),pixelHeight:finite(f.pixelHeight,720,1,4096),
  quality:f.quality==='high'?1:f.quality==='low'?.45:.7,density:get('density',.5,0,1),
  size:get('size',1,.25,3),color:colorParam(f.params,'color',typeof desc.color?.default==='string'?desc.color.default:'#FFFFFF'),
  angle:get('direction',0,-180,180)*Math.PI/180,strength:get('strength',.4,0,1),speed,response,
  strengthAudio:motion==='reduced'?0:response*energyFor(id,f.audio),motion,spectrum,layout,
  startOffset:get('startOffset',0,0,1800),interval:get('interval',5,2,20),tailLength:get('tailLength',.20,.04,.48)
 }
 return s
}
// Interleaved instance record: world-center x/y, half-width/height (both in height
// units), angle (radians), straight alpha, heterogeneous shading variant, depth.
export const INSTANCE_STRIDE=8
export const MAX_INSTANCES=768
export type Instance=readonly [number,number,number,number,number,number,number,number]
type ParticleId='snow'|'petals'|'bokeh'|'stars'|'dust'
const counts:Record<ParticleId,number>={snow:400,petals:96,bokeh:46,stars:670,dust:300}
const TAU=Math.PI*2, smooth=(x:number)=>{const v=clamp(x,0,1);return v*v*(3-2*v)}
const wrap=(v:number,margin:number)=>fract((v+margin)/(1+2*margin))*(1+2*margin)-.5-margin
function put(out:Float32Array,i:number,x:number,y:number,rx:number,ry:number,angle:number,alpha:number,variant:number,depth:number){
 const j=i*INSTANCE_STRIDE
 out[j]=x;out[j+1]=y;out[j+2]=rx;out[j+3]=ry;out[j+4]=angle;out[j+5]=clamp(alpha,0,1);out[j+6]=variant;out[j+7]=depth
}
const margin=(radius:number,aspect:number)=>Math.max(.015,radius*1.6/Math.min(1,aspect))
/** A repeat at the same seed/time writes byte-identical geometry; all wrapping
 * takes place outside both visible boundaries (no trans-screen particle teleport). */
function particles(s:AdvancedState,id:ParticleId,out:Float32Array):number {
 const count=Math.min(MAX_INSTANCES,Math.round(counts[id]*s.density*s.quality))
 const t=s.time*s.speed,a=s.angle,c=Math.cos(a),d=Math.sin(a),audio=s.strengthAudio
 for(let i=0;i<count;i++){
  const r=(ch:number)=>hash01(s.seed,i,ch)
  const z=.09+.91*r(0)**1.64, phase=TAU*r(1), baseX=r(2),baseY=r(3),v=r(4)
  const opacity=s.strength*(.65+.2*r(5))*(1+.21*audio)
  let rx=.004,ry=.004,angle=0,x=0,y=0,alpha=opacity,variant=v
  if(id==='snow'){
   rx=(.0027+.011*z*z)*s.size;ry=rx
   const rate=.033+.11*z,sway=.012+.031*z,m=margin(rx,s.aspect)
   x=wrap(baseX+c*t*rate/s.aspect+sway*Math.sin(t*.85+phase)/s.aspect,m)*s.aspect
   y=wrap(baseY+d*t*rate+.012*Math.sin(t*.52+phase),m)
   angle=phase+t*(.15+.44*v)*(v>.5?1:-1)
   alpha*=.26+.72*z;variant=r(6)
  }else if(id==='petals'){
   ry=(.014+.034*z*z)*s.size
   const rolling=.38+.62*Math.abs(Math.cos(t*(.65+.52*z)+phase))
   rx=ry*(.46+.42*v)*rolling
   const rate=.058+.115*z, wobble=.012+.052*z,m=margin(ry,s.aspect)
   x=wrap(baseX+c*t*rate/s.aspect+wobble*Math.sin(t*(.78+.23*z)+phase)/s.aspect,m)*s.aspect
   y=wrap(baseY+d*t*rate+.021*Math.sin(t*1.14+phase),m)
   angle=phase*.55+.67*Math.sin(t*(.57+.47*z)+phase)+t*(.08+.05*v)
   alpha*=.58+.41*z;variant=rolling
  }else if(id==='bokeh'){
   rx=(.023+.092*z*z)*s.size;ry=rx
   const rate=.011+.018*z,m=margin(rx,s.aspect)
   x=wrap(baseX+c*t*rate/s.aspect+(.018+.018*z)*Math.sin(t*.25+phase),m)*s.aspect
   y=wrap(baseY+d*t*rate+(.017+.025*z)*Math.cos(t*.19+phase),m)
   angle=phase*.25
   alpha*=.23+.53*z+.09*Math.sin(t*.43+phase);variant=r(6)
  }else if(id==='stars'){
   rx=(.00165+.0090*z*z)*s.size;ry=rx
   // A distant depth field with a gentle concentration (not a uniform marching grid).
   const m=margin(rx,s.aspect),rate=.0035+.009*z
   x=wrap(baseX+c*t*rate/s.aspect+.005*Math.sin(t*.31+phase),m)*s.aspect
   const belt=(.55+.23*Math.sin(baseX*3.0))*(r(7)>.76?1:0)
   const y0=belt?belt*.65+baseY*.35:baseY
   y=wrap(y0+d*t*rate+.0028*Math.sin(t*.35+phase),m)
   const pulse=.76+.20*Math.sin(t*(.6+.7*v)+phase)+.04*Math.sin(t*1.71+3*phase)
   alpha*=pulse*(.29+.84*z);variant=r(6)
  }else {
   rx=(.002+.0086*z*z)*s.size;ry=rx
   const m=margin(rx,s.aspect),rate=.006+.028*z
   x=wrap(baseX+c*t*rate/s.aspect+(.021+.035*z)*Math.sin(t*.41+phase)/s.aspect,m)*s.aspect
   y=wrap(baseY+d*t*rate+(.012+.023*z)*Math.cos(t*.32+phase),m)
   // Lit only while crossing the soft light beam; retains independent air drift.
   const beam=Math.exp(-Math.pow((x+s.aspect*.10-.55*y)/(Math.max(.15,s.aspect*.33)),2))
   alpha*=(.08+.67*beam)*(.54+.46*z)*(.79+.21*Math.sin(t*.44+phase));variant=r(6)
  }
  // Audio softly modulates geometry and emitted amount; not position or arbitrary timing.
  const scale=1+.10*audio
  put(out,i,x,y,rx*scale,ry*scale,angle,alpha,variant,z)
 }
 return count
}

/** Real spectral samples grouped using means (no invented peaks or animated fake data).
 * Even in low quality all 32 source bins contribute. */
export function aggregateSpectrum(values:Float32Array,count:number):Float32Array {
 if(!Number.isInteger(count)||count<1||count>32)throw Error('无效的频带数量')
 const out=new Float32Array(count)
 for(let i=0;i<count;i++) {
  const from=Math.floor(i*32/count),end=Math.floor((i+1)*32/count)
  let sum=0
  for(let j=from;j<end;j++)sum+=unit(values[j])
  out[i]=sum/(end-from)
 }
 return out
}
function spectral(s:AdvancedState,out:Float32Array):number {
 if(s.density===0||s.response===0)return 0
 const n=Math.min(s.quality<=.45?16:32,Math.max(4,Math.round(32*s.density)))
 const bins=aggregateSpectrum(s.spectrum,n),c=Math.cos(s.angle),d=Math.sin(s.angle)
 // Orientation is responsive: pre-fit the local width/depth so the rotated
 // baseline never moves entirely outside a mobile portrait stage.
 const xExtent=Math.min(s.aspect/Math.max(.001,Math.abs(c)),1/Math.max(.001,Math.abs(d)))
 const yExtent=Math.min(s.aspect/Math.max(.001,Math.abs(d)),1/Math.max(.001,Math.abs(c)))
 const rawSpread=Math.min(.69*xExtent,1.36)
 const boundsX=Math.abs(c)*rawSpread*.5+Math.abs(d)*yExtent*.32
 const boundsY=Math.abs(d)*rawSpread*.5+Math.abs(c)*yExtent*.32
 const fit=Math.min(1,.46*s.aspect/Math.max(1e-5,boundsX),.46/Math.max(1e-5,boundsY))
 const spread=rawSpread*fit,pitch=spread/n,safeY=yExtent*fit
 const radius=Math.max(.012,Math.min(.185,s.aspect*.26)/Math.max(1,Math.sqrt(s.size)*.8))
 let count=0
 function bar(cx:number,cy:number,rx:number,ry:number,a:number,alpha:number,v:number){
  put(out,count++,cx*c-cy*d,cx*d+cy*c,rx,ry,a+s.angle,alpha,v,.7)
 }
 for(let i=0;i<n;i++){
  const value=bins[i]!
  if(value<.0001)continue
  const level=Math.sqrt(value)
  const halfWidth=Math.min(pitch*.34*Math.sqrt(s.size),.020)
  const length=Math.min(.30,.15*s.size,safeY*.31)*level
  const alpha=s.strength*(.48+.47*level),v=i/Math.max(1,n-1)
  if(s.layout==='ring'){
   const theta=TAU*i/n-Math.PI*1.5,barLen=Math.min(radius*.90,.11*s.size)*level
   const x=Math.cos(theta),y=Math.sin(theta)
   const halfW=Math.min(.014,Math.PI*radius/n*.53*Math.sqrt(s.size))
   bar(x*(radius+barLen/2),y*(radius+barLen/2),halfW,barLen/2,theta-Math.PI/2,alpha,v)
  }else if(s.layout==='mirror'){
   const x=(i+.5)*pitch-spread/2,halfLen=length*.56
   bar(x,halfLen,halfWidth,halfLen,0,alpha,v)
   bar(x,-halfLen,halfWidth,halfLen,Math.PI,alpha*.7,v)
  }else{
   const y=-.32*safeY+length*.5, x=(i+.5)*pitch-spread/2
   bar(x,y,halfWidth,length*.5,0,alpha,v)
  }
 }
 return count
}
/** Periodic deterministic events with independent phases and seeded origins.
 * Authored first appearance is absolute playback time, independent of speed.
 * A speed of zero freezes one composed trail pose after the authored start.
 * Reduced mode suppresses native meteor drift and uses a dim static pose. */
export function meteorEvent(s:AdvancedState,index:number):{cycle:number;age:number;life:number;visible:boolean}{
 const phase=index===0?0:hash01(s.seed,index,30)*s.interval
 const begin=s.startOffset+phase
 const held=s.motion==='reduced'||s.speed===0
 const clock=held&&s.sourceTime>=s.startOffset?s.startOffset+.58:s.sourceTime
 const relative=clock-begin
 const life=clamp(1.72/(.65+.40*s.speed),.85,2.35)
 if(relative<0)return {cycle:0,age:0,life,visible:false}
 const cycle=Math.floor(relative/s.interval),age=relative-cycle*s.interval
 return {cycle,age,life,visible:age<life}
}
/** Supplemental authored endpoint only, without changing the actual
 * band/onset weighting or the default .18 meteor appearance. The soft knee
 * preserves zero signal and avoids excessive trails at very strong onsets. */
export function meteorAudioAccent(s:Pick<AdvancedState,'response'|'strengthAudio'|'motion'>):number{
 const signal=unit(s.strengthAudio)
 if(s.motion==='reduced'||s.response<=.18||signal===0)return 0
 return smooth((s.response-.18)/.82)*(.40*signal/(signal+.18))
}
function meteors(s:AdvancedState,out:Float32Array):number{
 if(s.density===0)return 0
 const possible=Math.max(1,Math.round(15*s.density*s.quality)),widthScale=.0060*s.size
 const accent=meteorAudioAccent(s)
 // Only the already-live meteor trails receive the measured audio accent.
 // The seeded event count, life, flight tip and width are unchanged.
 const c=Math.cos(s.angle),d=Math.sin(s.angle),streakLength=s.tailLength*(1+.14*s.strengthAudio+.36*accent)
 let count=0
 for(let i=0;i<possible;i++){
  const {cycle,age,life,visible}=meteorEvent(s,i)
  if(!visible)continue
  const p=age/life,fade=smooth(p/.11)*smooth((1-p)/.20)
  if(fade<.001)continue
  const r=(ch:number)=>hash01(s.seed,Math.imul(i+1,1000003)^cycle,ch)
  // Start toward the upwind side relative to possible full 360° path.
  const x=(r(41)-.50)*s.aspect*.72-c*.18
  const y=.20+(r(42)-.5)*.35-d*.16
  const distance=age*(.13+.18*s.speed)*(.72+.48*r(43))
  const length=streakLength*(.72+.48*r(44)),half=length*.62
  const tipX=x+c*distance,tipY=y+d*distance
  const alpha=s.strength*fade*(.55+.40*r(46))*(1+.16*s.strengthAudio+.60*accent)*(s.motion==='reduced'?.46:1)
  put(out,count++,tipX-c*half*.75,tipY-d*half*.75,half,widthScale*(.65+.48*r(45)),s.angle,alpha,r(47),.8)
 }
 return count
}
export function buildEffectInstances(s:AdvancedState,out:Float32Array):number {
 if(out.length<MAX_INSTANCES*INSTANCE_STRIDE)throw Error('实例缓冲区不足')
 if(s.strength===0||s.density===0)return 0
 switch(s.id){
  case 'snow':case 'petals':case 'bokeh':case 'stars':case 'dust':return particles(s,s.id,out)
  case 'spectrum':return spectral(s,out)
  case 'meteors':return meteors(s,out)
  default:return 0
 }
}
