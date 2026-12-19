import type {SceneFrame} from '../../renderer/sceneTypes'
import {clamp,hash01,numberParam} from '../../renderer/math'
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
const smooth=(a:number,b:number,t:number)=>{const q=clamp((t-a)/(b-a),0,1);return q*q*(3-2*q)}
/** Preserve the approved default and lower settings exactly. Only the upper
 * half opens a stronger localized texture-flow pass; reduced mode never does. */
export function galaxyFlowBoost(drift:number,motion:0|1):number{
 return motion*smooth(.40,1,drift)
}
/** V1.1 diffuse movement is present at the authored default rather than
 * only at the upper endpoint. The extra upper-range control is retained
 * separately, and a zero drift / reduced mode still freezes the haze. */
export function galaxyVisibleFlow(drift:number,motion:0|1):number{
 return motion*Math.sqrt(clamp(Number.isFinite(drift)?drift:0,0,1))
}
/** Keep normal/default slow star twinkle unchanged; only strong explicit
 * twinkle settings emphasize brighter individual stars. */
export function starTwinkleBoost(twinkle:number,motion:number):number{
 return motion>0?smooth(.50,1,twinkle):0
}
/** Optional authored upper terrain-glow motion. The approved <=.32 path
 * and reduced motion do not execute the supplemental reflection pass. */
export function terrainReflectionState(glow:number,motion:0|1,timeSec:number):Readonly<{boost:number;phase:number}>{
 const boost=motion*smooth(.32,1,glow)
 return {boost,phase:boost>0&&Number.isFinite(timeSec)?timeSec*.115:0}
}
/** The salt flat is an anchored surface; only its existing wet highlights
 * travel. A stronger glow raises visibility, not camera or ground motion. */
export function terrainVisibleFlow(glow:number,motion:0|1):number{
 return motion*Math.sqrt(clamp(Number.isFinite(glow)?glow:0,0,1))
}
/** Optional upper-author musical accents, each tied to an actual analyzed
 * feature. This does not replace the original author response or invent
 * rhythm: quiet/low bands affect lunar regolith, dominant high bands affect
 * silver star/galactic highlights, and real beat/onset affects the lit rim. */
export function moonAudioAccents(frame:SceneFrame):Readonly<{lunar:number;galaxy:number;beat:number}>{
 const response=numberParam(frame.params,'audioResponse',.25)
 const boost=frame.motion==='reduced'?0:smooth(.25,1,response)
 if(boost===0)return {lunar:0,galaxy:0,beat:0}
 const unit=(v:number)=>Number.isFinite(v)?clamp(v,0,1):0
 const low=unit(frame.audio.low),mid=unit(frame.audio.mid),high=unit(frame.audio.high),energy=unit(frame.audio.energy)
 // Gentle soft knee for weaker real low-frequency signals. The very strong
 // bass endpoint already had a readable response; taper extra gain to zero.
 const lunar=.085*boost*(low/(low+.12))*smooth(0,.015,low)*(1-smooth(.40,.75,low))
 const strength=low+mid+high,dominance=strength>0?high/strength:0
 const galaxy=.09*boost*(high/(high+.12))*smooth(.46,.82,dominance)
 // The precomputed actual analyzer pulses supply timing. No fabricated
 // sinusoidal beat or ambient flash, and no pulse without audible carrier.
 const pulse=Math.max(unit(frame.audio.beatPulse),.75*unit(frame.audio.onset))
 const beat=.035*boost*pulse*smooth(.015,.23,Math.max(low,mid))*smooth(.005,.10,energy)
 return {lunar,galaxy,beat}
}
export interface MoonMotion {
 readonly time:number;readonly motion:0|1;readonly seed:number;readonly phase:number;readonly scale:number;
 readonly speed:number;readonly libration:number;readonly glow:number;readonly audio:number;
 readonly low:number;readonly mid:number;readonly high:number
}
export function moonMotion(frame:SceneFrame):MoonMotion{
 const motion=frame.motion==='reduced'?0:1,gate=motion*numberParam(frame.params,'audioResponse',.25)
 return {time:motion*frame.timeSec,motion,seed:frame.seed,phase:numberParam(frame.params,'lunarPhase',.58),
  scale:numberParam(frame.params,'moonScale',.5),speed:numberParam(frame.params,'moonOrbitSpeed',.48,0,2),
  libration:numberParam(frame.params,'moonLibration',.5),glow:numberParam(frame.params,'moonLight',.54),audio:gate,
  low:frame.audio.low*gate,mid:frame.audio.mid*gate,high:frame.audio.high*gate}
}
export interface MoonPose {
 readonly x:number;readonly y:number;readonly radius:number;readonly yaw:number;readonly pitch:number;
 readonly roll:number;readonly lightX:number;readonly lightY:number;readonly lightZ:number
}
export type MoonPair=Readonly<{near:MoonPose;far:MoonPose}>
/** Fixed-time separately sized near/far lunar discs. Coordinates are in
 * stage-height units. Portrait and square retain both intact lunar silhouettes
 * and safe negative space instead of crop from one wide image. */
export function moonPair(aspect:number,m:MoonMotion):MoonPair{
 const a=clamp(aspect,.10,8),wide=smooth(.62,1.55,a),s=lerp(.78,1.22,m.scale)
 const p1=hash01(m.seed,0,60)*Math.PI*2,p2=hash01(m.seed,1,60)*Math.PI*2
 const t=m.time*m.speed
 const nr=Math.min(.184*s,a*.31),fr=Math.min(.055*s,a*.12)
 const x1=a*lerp(.115,.162,wide),x2=a*lerp(-.245,-.26,wide)
 const y1=lerp(.083,.157,wide),y2=lerp(.358,.351,wide)
 // V1.1: two different orbital ellipses. Their visible translation is
 // intentionally much slower than foreground animation, but the large
 // near disc crosses several pixels per second even in a compact 540p
 // player. Portrait clamps use the same stage-height coordinate space.
 const nearMove=m.motion*Math.min(.061,a*.053),farMove=m.motion*Math.min(.025,a*.045)
 const nearRise=m.motion*.041,farRise=m.motion*.0125
 const pose=(i:number):MoonPose=>{
  const near=i===0,phase=near?p1:p2,orbit=t*(near?.58:.33)+phase
  // Real sphere projection of an actual front-side texture; moderate libration
  // reveals nearby surface texels but does not pretend to have far-side map.
  const angle=(near?.24:.32)+m.phase*(near?1.61:1.69),incl=near?.19:.16
  const lightTilt=m.motion*.012*Math.sin(m.time*.036+phase)
  const yaw=m.motion*m.libration*(near?.145:.085)*Math.sin(t*.43+phase)
  const pitch=m.motion*m.libration*(near?.083:.055)*Math.sin(t*.31+phase*.83+1)
  const roll=m.motion*m.libration*(near?.039:.057)*Math.sin(t*.20+phase*.91)
  return {
   x:(near?x1:x2)+(near?nearMove:farMove)*Math.sin(orbit),
   // Orthogonal phase means a moon does not stop dead at horizontal
   // extrema; distinct far/near rates make their relative depth readable.
   y:(near?y1:y2)+(near?nearRise:farRise)*Math.cos(orbit),
   radius:near?nr:fr,yaw,pitch,roll,
   lightX:Math.sin(angle+lightTilt)*Math.cos(incl),lightY:Math.sin(incl),
   lightZ:Math.cos(angle+lightTilt)*Math.cos(incl)
  }
 }
 return {near:pose(0),far:pose(1)}
}
export interface SkyFraming{
 readonly fitX:number;readonly fitY:number;readonly centerX:number;readonly centerY:number
 readonly groundFitX:number;readonly groundScale:number;readonly groundCenterX:number
}
/** Reframe fixed sky + bottom-anchored independent 16:9 terrain. Keep tiny
 * observer visible in portrait rather than stretching all scene layers. */
export function skyFraming(aspect:number):SkyFraming{
 const a=clamp(aspect,.10,8),src=1672/941
 const fitX=Math.min(1,a/src),fitY=Math.min(1,src/a)
 // Keep the luminous galaxy core in the narrow composition.
 const centerX=.5+(1-fitX)*.045,centerY=.5-(1-fitY)*.025
 const wide=smooth(.62,1.55,a),groundScale=Math.max(lerp(.85,1,wide),a/src)
 const groundFitX=Math.min(1,a/(src*groundScale)),groundCenterX=clamp(lerp(.31,.5,wide),groundFitX*.5,1-groundFitX*.5)
 return {fitX,fitY,centerX,centerY,groundFitX,groundScale,groundCenterX}
}
export interface StarData {
 readonly x:number;readonly y:number;readonly phase:number;readonly rate:number;
 readonly size:number;readonly intensity:number;readonly rgb:readonly [number,number,number];readonly sparkle:number
}
/** Sparse true dynamic stars over the detailed, original static sky plate.
 * Stable seeding independent of draw count; no accumulated random physics. */
export function dynamicStars(aspect:number,seed:number,count:number):StarData[]{
 const a=clamp(aspect,.10,8)
 return Array.from({length:count},(_,i)=>{
  const rx=hash01(seed,i,70),ry=hash01(seed,i,71),r=hash01(seed,i,72),
   mag=Math.pow(r,3.6),temperature=hash01(seed,i,74)
  const color:readonly [number,number,number]=temperature<.12?[.89,.69,.56]:temperature<.48?[.48,.66,1.]:[.79,.85,1.]
  return {x:(rx-.5)*a,y:ry*.80-.30,size:.0015+.0075*mag,intensity:.17+.63*mag,
   phase:hash01(seed,i,75)*Math.PI*2,rate:.24+.55*hash01(seed,i,76),rgb:color,sparkle:r>.965?1:0}
 })
}
