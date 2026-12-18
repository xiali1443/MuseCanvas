import type {SceneFrame} from '../../renderer/sceneTypes'
import {clamp,hash01,numberParam} from '../../renderer/math'
import {params} from './params'
export const RECORD={x:-.61,z:.08,top:.84,radius:1.64,label:.54,outerTrack:1.55,innerTrack:.65} as const
export const PIVOT={x:1.71,z:-1.33,y:1.18,length:2.35} as const
const TAU=Math.PI*2
/** Geometric intersection between playable groove and effective tonearm circles.
 * Choose the front-facing arc. Unknown duration means no simulated playhead. */
export function stylusAt(timeSec:number,durationSec?:number){
 const progress=typeof durationSec==='number'&&Number.isFinite(durationSec)&&durationSec>0?clamp(timeSec/durationSec,0,1):0
 const radius=RECORD.outerTrack+(RECORD.innerTrack-RECORD.outerTrack)*progress
 const dx=RECORD.x-PIVOT.x,dz=RECORD.z-PIVOT.z,dist=Math.hypot(dx,dz),ux=dx/dist,uz=dz/dist
 const a=(PIVOT.length**2-radius**2+dist**2)/(2*dist),h=Math.sqrt(Math.max(0,PIVOT.length**2-a*a))
 const x=PIVOT.x+ux*a+uz*h,z=PIVOT.z+uz*a-ux*h
 return {x,z,y:RECORD.top,angle:Math.atan2(x-PIVOT.x,z-PIVOT.z),radius,progress}
}
export function vinylMotion(frame:SceneFrame){
 const quiet=frame.motion==='reduced'
 const time=quiet?0:Number.isFinite(frame.timeSec)?Math.max(0,frame.timeSec):0
 const rpm=frame.params.rpm==='45'?45:100/3
 const response=numberParam(frame.params,'audioResponse',params.audioResponse.default)
 const amplitude=clamp(Number.isFinite(frame.audio.low)?frame.audio.low:0,0,1)
 const energy=clamp(Number.isFinite(frame.audio.energy)?frame.audio.energy:0,0,1)
 // Actual configured platter rotation in normal motion. Reduced mode freezes
 // autonomous physical time at the outer-track pose; no hidden state/spin-down.
 const platter=quiet?0:-((time*(rpm/60)%1)*TAU)
 // Slow non-flashing daylight evolution; direct audio only small additional lift.
 const daylight=quiet?0:Math.sin(time*.10)*.055+Math.sin(time*.041)*.045
 const musicLift=quiet?0:(.76*amplitude+.24*energy)*response*.085
 // Above the approved default only, bring out the existing anisotropic
 // groove reflection, never the whole room. The analysis bands/energy are
 // already attack/release smoothed. A real beat only adds a very small
 // envelope-gated outer groove highlight, never a synthetic pulse.
 const extra=clamp((response-params.audioResponse.default)/(1-params.audioResponse.default),0,1)
 const mid=clamp(Number.isFinite(frame.audio.mid)?frame.audio.mid:0,0,1)
 const high=clamp(Number.isFinite(frame.audio.high)?frame.audio.high:0,0,1)
 const presence=.55*energy+.20*amplitude+.15*mid+.10*high
 const grooveLift=quiet||extra===0||presence===0?0:extra*.24*(1-Math.exp(-3*presence))
 const beat=clamp(Number.isFinite(frame.audio.beatPulse)?frame.audio.beatPulse:0,0,1)
 const trebleLift=quiet||extra===0||high===0?0:extra*.22*high*(.45+.55*energy)
 const beatLift=quiet||extra===0||energy===0||beat===0?0:extra*.06*energy*beat
 return {time,quiet,platter,rpm:quiet?0:rpm,stylus:stylusAt(time,frame.durationSec),daylight,musicLift,grooveLift,trebleLift,beatLift}
}
/** Seeded continuous airborne dust inside the left-window beam. Phase wraps
 * along a closed orbit, never teleports between frames. */
export function dustAt(seed:number,index:number,time:number,quiet:boolean){
 const originX=-4.8+hash01(seed,index,1)*3.6,originZ=-2.85+hash01(seed,index,2)*5.2,
 originY=.45+hash01(seed,index,3)*1.5
 const phase=hash01(seed,index,4)*TAU+(quiet?0:time*.13),r=.06+hash01(seed,index,5)*.11
 return {x:originX+r*Math.sin(phase),y:originY+.07*Math.cos(phase*.83),z:originZ+r*Math.cos(phase),
  opacity:.4+hash01(seed,index,6)*.6}
}
export function layoutFor(aspect:number){
 const a=clamp(aspect,.12,8),narrow=a<.95
 // Landscape: sleeve on right as in concept, portrait: angled below the deck.
 // Cap floor height by required projected width and let background breathe.
 const h=narrow?Math.max(7.45,5.70/a):a<1.25?6.20:3.99
 return narrow
 ?{aspect:a,height:h,sleeveX:.30,sleeveZ:3.26,sleeveAngle:-.12,targetX:.10,targetZ:1.09,elevation:1.08}
 :{aspect:a,height:h,sleeveX:3.72,sleeveZ:.88,sleeveAngle:-.16,targetX:a<1.25?.55:.27,targetZ:a<1.25?-.02:.06,elevation:a<1.25?.83:.71}
}
