import type {ParamDescriptor} from '../../contracts/types'
import type {SceneFrame} from '../../renderer/sceneTypes'

export const ROAD_HORIZON=.366
export const ROAD_EYE=.78
export const ROAD_FOCAL=1.12
export const ROAD_HALF_WIDTH=4.6
export const CIRRUS_SUN_MASK={inner:.128,outer:.155} as const
export const afterglowParams={
 driveSpeed:{kind:'number',label:'行驶速度（米/秒）',default:5.8,min:0,max:18,step:.2,animatable:true},
 sunTint:{kind:'color',label:'夕阳光色',default:'#FF8950',animatable:true},
 sunGlow:{kind:'number',label:'夕阳辉光',default:.47,min:0,max:1,step:.05,animatable:true},
 wetness:{kind:'number',label:'沥青反光',default:.63,min:0,max:1,step:.05,animatable:true},
 cloudDrift:{kind:'number',label:'云层流动',default:.35,min:0,max:1,step:.05,animatable:true},
 roadsideDensity:{kind:'number',label:'沿途参照物',default:.65,min:0,max:1,step:.05,animatable:true},
 audioResponse:{kind:'number',label:'音乐响应',default:.32,min:0,max:1,step:.05,animatable:true},
} as const satisfies Readonly<Record<string,ParamDescriptor>>

const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n))
const mod=(x:number,y:number)=>((x%y)+y)%y
function rand(seed:number){let n=(Math.trunc(seed)>>>0)+0x6D2B79F5;n=Math.imul(n^n>>>15,n|1);n^=n+Math.imul(n^n>>>7,n|61);return ((n^n>>>14)>>>0)/4294967296}
function num<K extends Exclude<keyof typeof afterglowParams,'sunTint'>>(frame:SceneFrame,k:K){
 const d=afterglowParams[k],v=frame.params[k]
 return typeof v==='number'&&Number.isFinite(v)?clamp(v,d.min,d.max):d.default
}
function feature(v:number){return Number.isFinite(v)?clamp(v,0,1):0}
// The real translated cirrus cutout includes part of the source sun. At
// high author strengths suppress the source cap; at other strengths guard
// actual large low-cloud travel to avoid a delayed duplicate in long songs.
// The approved short default witnesses (≤26.4s) and reduced state are exact.
export function cirrusSolarExclusion(frame:SceneFrame){
 if(frame.motion==='reduced')return 0
 const {default:start,step}=afterglowParams.cloudDrift,value=num(frame,'cloudDrift')
 const a=clamp((value-start)/step,0,1)
 const moved=Math.max(0,Number.isFinite(frame.timeSec)?frame.timeSec:0)*value*.012*.53
 const b=clamp((moved-.065)/.035,0,1)
 return Math.max(a*a*(3-2*a),b*b*(3-2*b))
}


export function projectRoad(x:number,height:number,z:number,aspect:number){
 return {x:.5+x*ROAD_FOCAL/(z*aspect),y:ROAD_HORIZON+(height-ROAD_EYE)*ROAD_FOCAL/z,z}
}

export interface RoadMarker {kind:'pole'|'reflector';x:number;z:number;height:number;phase:number}
export function roadFrame(frame:SceneFrame){
 // Reduced motion freezes intrinsic scene/route time and scene-specific audio
 // response; already evaluated authored parameter values still apply.
 const t=frame.motion==='reduced'?0:Math.max(0,Number.isFinite(frame.timeSec)?frame.timeSec:0)
 const seed=Math.trunc(frame.seed)
 const travel=t*num(frame,'driveSpeed')
 const response=frame.motion==='reduced'?0:num(frame,'audioResponse')
 const low=feature(frame.audio.low)*response
 const energy=feature(frame.audio.energy)*response
 const pulse=feature(frame.audio.beatPulse)*response
 const glow=clamp(num(frame,'sunGlow')*(1+.13*energy),0,1)
 const wet=num(frame,'wetness')
 // Preserve the original response through its authored default (.32). At
 // stronger author settings, weighted real energy/bands reinforce only the
 // existing asphalt reflection. The extra lift never reduces a real beat or
 // exceeds the old 25% material-response ceiling, and is zero in actual silence.
 const highAuthor=clamp((response-afterglowParams.audioResponse.default)/(1-afterglowParams.audioResponse.default),0,1)
 const legacyLift=.18*low+.07*pulse
 const materialLift=Math.min(.24,.24*low+.09*feature(frame.audio.high)*response+.075*energy*(2-energy))
 const extra=highAuthor*Math.max(0,materialLift-legacyLift)
 const reflection=wet*(1+.18*low+.07*pulse+extra)
 const drift=t*num(frame,'cloudDrift')*.012
 const density=num(frame,'roadsideDensity')
 const markers:RoadMarker[]=[]
 const poleCount=frame.quality==='low'?7:11
 const poleOffset=38+rand(seed+220)*8
 const poleSpacing=34+22*(1-density)
 // Uniform route cadence keeps a visible near reference at every drive phase.
 // Lower density physically increases spacing; only distant geometry is culled.
 if(density>0)for(let i=0;i<poleCount;i++){
  const phase=rand(seed+880+i*219)
  const z=.15+mod(poleOffset+i*poleSpacing-travel,poleCount*poleSpacing)
  markers.push({kind:'pole',x:-6.2-phase*.33,z,height:2.9+phase*.36,phase})
 }
 const reflectorCount=frame.quality==='low'?8:15
 for(let i=0;i<reflectorCount;i++){
  const phase=rand(seed+41+i*177)
  if(phase>density)continue
  const z=.15+mod(11+i*22-travel,reflectorCount*22)
  for(const side of [-1,1])markers.push({kind:'reflector',x:side*(5.03+phase*.14),z,height:.5+phase*.11,phase})
 }
 markers.sort((a,b)=>b.z-a.z)
 const carZ=66+5*Math.sin(t*.125+rand(seed+12)*2.9)
 const carX=1.55+.11*Math.sin(t*.035)
 const dashZ=.001+mod(3.55-travel,8.8)+8.8
 const color=frame.params.sunTint
 const sunTint=typeof color==='string'&&/^#[0-9a-fA-F]{6}$/.test(color)?color:afterglowParams.sunTint.default
 return {t,travel,glow,reflection,drift,markers,carZ,carX,dashZ,sunTint,carPulse:1+.18*pulse+.08*energy,low,energy,pulse}
}
