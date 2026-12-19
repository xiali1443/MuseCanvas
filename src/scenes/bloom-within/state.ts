import type {ParamDescriptor} from '../../contracts/types'
import type {SceneFrame} from '../../renderer/sceneTypes'

export const bloomParams={
 petalColor:{kind:'color',label:'花瓣色',default:'#E8ABA6',animatable:true},
 openness:{kind:'number',label:'绽放程度',default:.72,min:0,max:1,step:.05,animatable:true},
 breathingSpeed:{kind:'number',label:'呼吸节律',default:.32,min:0,max:1,step:.05,animatable:true},
 edgeFlutter:{kind:'number',label:'花瓣微颤',default:.27,min:0,max:1,step:.05,animatable:true},
 backlight:{kind:'number',label:'逆光通透感',default:.66,min:0,max:1,step:.05,animatable:true},
 pollenDensity:{kind:'number',label:'花粉颗粒',default:.24,min:0,max:1,step:.05,animatable:true},
 pollenDrift:{kind:'number',label:'花粉漂移',default:.35,min:0,max:1,step:.05,animatable:true},
 audioResponse:{kind:'number',label:'音乐响应',default:.34,min:0,max:1,step:.05,animatable:true},
} as const satisfies Readonly<Record<string,ParamDescriptor>>
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n))
export const bloomRandom=(seed:number)=>{let n=(Math.trunc(seed)>>>0)+0x6D2B79F5;n=Math.imul(n^n>>>15,n|1);n^=n+Math.imul(n^n>>>7,n|61);return ((n^n>>>14)>>>0)/4294967296}
const norm=(n:number)=>Number.isFinite(n)?clamp(n,0,1):0
const smooth=(a:number,b:number,n:number)=>{const x=clamp((n-a)/(b-a),0,1);return x*x*(3-2*x)}
function getNum<K extends Exclude<keyof typeof bloomParams,'petalColor'>>(f:SceneFrame,key:K){
 const v=f.params[key],d=bloomParams[key]
 return typeof v==='number'&&Number.isFinite(v)?clamp(v,d.min,d.max):d.default
}
export function bloomFrame(f:SceneFrame){
 // Reduced motion is fully still, including intrinsic audio modulation.
 // Authored/evaluated petal color, openness and other material controls remain.
 const motion=f.motion==='reduced'?0:1
 const t=Math.max(0,Number.isFinite(f.timeSec)?f.timeSec:0)*motion
 const response=getNum(f,'audioResponse')*motion
 const low=norm(f.audio.low)*response,mid=norm(f.audio.mid)*response,high=norm(f.audio.high)*response
 // Beat is an actual, audible analyzed event; a pulse alone on silent
 // carrier data cannot create a glitter or light event.
 const carrier=smooth(.005,.05,norm(f.audio.energy))*smooth(.002,.08,Math.max(norm(f.audio.low),norm(f.audio.mid),norm(f.audio.high)))
 const beat=norm(f.audio.beatPulse)*response*carrier
 const seed=bloomRandom(f.seed+89)*Math.PI*2
 const breathSpeed=getNum(f,'breathingSpeed')
 // V1.1 broad, slow flower opening around the authored pose. The original
 // time-zero pose remains fixed, the natural cycle is clearly perceptible,
 // and zero/reduced motion still has no ambient breath.
 const breathing=(Math.sin(t*breathSpeed*1.45+seed)-Math.sin(seed))*.13*motion*Math.sqrt(breathSpeed)
 const openness=clamp(getNum(f,'openness')+breathing+.055*low,0,1)
 const flutter=getNum(f,'edgeFlutter')*(.75+.25*motion)+.10*mid
 const backlight=clamp(getNum(f,'backlight')*(1+.14*high),0,1)
 const pupil=getNum(f,'pollenDensity')
 const pollenCount=Math.floor((f.quality==='low'?52:f.quality==='balanced'?96:148)*pupil)
 const petalColor=typeof f.params.petalColor==='string'&&/^#[0-9a-fA-F]{6}$/.test(f.params.petalColor)?f.params.petalColor:bloomParams.petalColor.default
 return {t,motion,seed,openness,flutter,backlight,pollenCount,pollenDrift:getNum(f,'pollenDrift'),petalColor,low,mid,high,beat,centerLight:1+.16*beat+.13*high,colorSeed:Math.floor(f.seed)>>>0}
}

export interface BloomParticle {x:number;y:number;z:number;size:number;alpha:number}
/** Stateless, seed/time-only lifecycles. Fades to zero at wrap boundaries. */
export function bloomParticles(f:SceneFrame,state:ReturnType<typeof bloomFrame>):BloomParticle[]{
 const out:BloomParticle[]=[]
 for(let i=0;i<state.pollenCount;i++){
  const k=state.colorSeed+i*319
  const r=(j:number)=>bloomRandom(k+j*1741)
  const lifetime=12+20*r(1)
  // V1.1 make normal drift visible without adding a swarm. This retains
  // the smooth extra boost for the strong authored endpoint and the
  // original particle count, fade-to-zero lifecycles and depth order.
  const driftExcess=clamp((state.pollenDrift-.35)/.65,0,1)
  const driftLift=driftExcess*driftExcess*(3-2*driftExcess)
  const travel=state.t*state.pollenDrift*(1.62+.40*driftLift)
  const f0=r(2)+travel/lifetime
  const life=f0-Math.floor(f0)
  const angle=r(3)*Math.PI*2+life*.26+state.motion*(life-r(2))*.32
  const radius=1.18+4.25*r(4)
  const flutterPhase=r(5)*Math.PI*2
  const x=Math.cos(angle)*radius+Math.sin(travel*.23+flutterPhase)*.18+state.motion*.09*(Math.sin(travel*.23+flutterPhase)-Math.sin(flutterPhase))
  const z=Math.sin(angle)*radius*.69
  const y=-.25+r(6)*1.4+life*2.5+.06*state.high
  const envelope=Math.sin(life*Math.PI)**1.6
  const twinkle=state.motion===0?.85+.15*Math.sin(r(7)*6.28):.90+.10*Math.sin(travel*.55+r(7)*6.28)
  const sizeLift=1+.38*state.motion,visibility=(.30+.46*r(9))+state.motion*(.04+.02*r(9))
  out.push({x,y,z,size:(.0013+.0035*r(8)**2)*sizeLift*(1+.70*driftLift),alpha:Math.min(.94,envelope*twinkle*visibility*(1+.20*state.high)*(1+.15*driftLift))})
 }
 return out
}
