import * as THREE from 'three'
import type {SceneFrame,SceneLandmark} from '../../renderer/sceneTypes'
import {clamp,numberParam} from '../../renderer/math'
type UV=Readonly<{u:number;v:number}>
export type Vec2=Readonly<{x:number;y:number}>
export const MANTA_ANCHORS={head:{u:.59,v:.45},body:{u:.52,v:.73},leftWing:{u:.045,v:.15},rightWing:{u:.968,v:.30},tailRoot:{u:.444,v:.858}} as const
export const JELLY_ANCHORS={crown:{u:.57,v:.12},leftRim:{u:.19,v:.29},rightRim:{u:.89,v:.53},oralMid:{u:.45,v:.69},oralTip:{u:.18,v:.94}} as const
export const JELLY_TENTACLE_ANCHORS:readonly UV[]=[
 {u:.164,v:.265},{u:.188,v:.291},{u:.224,v:.316},{u:.264,v:.33},{u:.31,v:.345},{u:.357,v:.36},
 {u:.463,v:.4},{u:.59,v:.455},{u:.68,v:.49},{u:.755,v:.525},{u:.824,v:.552},{u:.894,v:.551}
]
const smooth=(a:number,b:number,x:number)=>{const q=clamp((x-a)/(b-a),0,1);return q*q*(3-2*q)}
const TAU=Math.PI*2
export interface MarineMotion {
 readonly time:number;readonly seed:number;readonly normal:number;readonly audio:number;readonly low:number;readonly mid:number;readonly high:number
 readonly speed:number;readonly wing:number;readonly jellyPulse:number;readonly jellyDrift:number;readonly reefSway:number
}
export function marineMotion(f:SceneFrame):MarineMotion{
 const normal=f.motion==='reduced'?0:1,audio=normal*numberParam(f.params,'audioResponse',.35)
 return {
  time:normal*f.timeSec,seed:f.seed,normal,audio,low:f.audio.low*audio,mid:f.audio.mid*audio,high:f.audio.high*audio,
  speed:numberParam(f.params,'mantaGlideSpeed',.64,0,2),wing:numberParam(f.params,'mantaWingFlex',.58),
  jellyPulse:numberParam(f.params,'jellyPulse',.55),jellyDrift:numberParam(f.params,'jellyDrift',.44),reefSway:numberParam(f.params,'reefSway',.36)
 }
}
const phaseFor=(m:MarineMotion,i:number)=>((m.seed%719)*.011+i*2.17)
/** Body center/head scarcely changes while fin tips undulate independently;
 * all displacements are in isolated texture-height units. */
export function deformManta(uv:UV,aspect:number,m:MarineMotion):SceneLandmark{
 const x=(uv.u-.5)*aspect,y=.5-uv.v,off=uv.u-.54,side=off<0?-1:1,
  span=smooth(.075,.46,Math.abs(off)),t=m.time*m.speed*TAU*.22+phaseFor(m,0),
  wave=Math.sin(t-2.15*span+side*.28),
  wing=m.wing*m.normal*span
 const dy=wing*(.13+.035*m.low)*wave + m.normal*.008*Math.sin(t*.82+uv.u)*smooth(.1,.35,Math.abs(uv.v-.3))
 const dx=-side*wing*.032*(1-Math.cos(t-1.3*span+side*.28))*.5
 return {x:x+dx,y:y+dy,z:wing*.065*Math.sin(t-span*2.1+side*.28)}
}
/** Tilted bell's sloped rim establishes continuous bell/oral-arm transition;
 * crown compression and lower-body waves have distinct time/weight profiles. */
export function deformJelly(uv:UV,aspect:number,m:MarineMotion,instance:number):SceneLandmark{
 const x=(uv.u-.5)*aspect,y=.5-uv.v,rim=.25+.335*uv.u,
  bell=1-smooth(rim-.035,rim+.17,uv.v),arms=smooth(rim-.015,.96,uv.v),
  p=m.time*TAU*(instance===0?.205:.173)+phaseFor(m,instance+1),
  pulse=m.normal*m.jellyPulse*(.070+.024*m.low)*Math.sin(p),
  sway=m.normal*m.jellyDrift*(.075+.017*m.mid)
 const dx=(uv.u-.54)*aspect*pulse*bell+sway*arms*Math.sin(p*.72-uv.v*5.6+uv.u*.7)
 const dy=-(uv.v-.14)*pulse*.62*bell + arms*m.normal*m.jellyPulse*.033*Math.sin(p-2.2-uv.v*1.2)
 return {x:x+dx,y:y+dy,z:pulse*bell*.12+arms*sway*.12*Math.cos(p-uv.v*3.5)}
}
export interface AnimalPlacement {readonly x:number;readonly y:number;readonly height:number;readonly angle:number}
export interface MarineLayout {
 readonly manta:AnimalPlacement;readonly jelly:readonly [AnimalPlacement,AnimalPlacement]
 readonly reef:readonly [Vec2,Vec2];readonly fishStart:Vec2;readonly fishEnd:Vec2
}
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
/** World coordinates use height=1 and x width=aspect, centered. Each
 * animal is planned independently; portrait keeps full wing tips and bells. */
export function marineLayout(aspect:number,m:MarineMotion):MarineLayout{
 const a=clamp(aspect,.12,8),wide=smooth(.65,1.6,a),phase=phaseFor(m,0),t=m.time
 // Portrait manta stretches almost full width but keeps motion/bend safety margin.
 const mh=Math.min(.335,.82*a/3)*lerp(1,.96,wide)
 const jh=Math.min(lerp(.49,.56,wide),a*.64/.914)
 const j2h=Math.min(lerp(.26,.29,wide),a*.45/.914)
 const drift=m.normal*m.jellyDrift,t1=t*.26+phaseFor(m,1),t2=t*.21+phaseFor(m,2)
 return {
  manta:{x:a*(lerp(0,.072,wide)+m.normal*.016*Math.sin(t*m.speed*.39+phase)),
   y:lerp(.335,.324,wide)+m.normal*.013*Math.sin(t*m.speed*.60+phase),height:mh,
   angle:m.normal*.025*Math.sin(t*m.speed*.30+phase)},
  jelly:[
   {x:a*lerp(-.08,-.241,wide)+drift*.018*Math.sin(t1),
    y:lerp(-.010,-.044,wide)+drift*.035*Math.sin(t1+.5),height:jh,
    angle:drift*.025*Math.sin(t1)},
   {x:a*lerp(.245,.298,wide)+drift*.018*Math.sin(t2),
    y:lerp(-.26,-.143,wide)+drift*.026*Math.cos(t2),height:j2h,
    angle:drift*.032*Math.cos(t2)}],
  fishStart:{x:a*lerp(.16,-.012,wide),y:lerp(-.055,-.04,wide)},
  fishEnd:{x:a*lerp(.34,.365,wide),y:lerp(.23,.19,wide)},
  reef:[{x:-.38*a,y:-.435},{x:.39*a,y:-.433}]
 }
}
export function toWorld(p:SceneLandmark,at:AnimalPlacement):SceneLandmark{
 const s=Math.sin(at.angle),c=Math.cos(at.angle),x=p.x*at.height,y=p.y*at.height
 return {x:at.x+x*c-y*s,y:at.y+x*s+y*c,z:p.z*at.height}
}
/** Real grid and actual positions consumed by WebGL, no alternate test geometry. */
export class AnimalGrid{
 readonly geometry:THREE.PlaneGeometry
 private readonly uv:THREE.BufferAttribute
 private readonly position:THREE.BufferAttribute
 constructor(readonly aspect:number,sx:number,sy:number){
  this.geometry=new THREE.PlaneGeometry(aspect,1,sx,sy)
  this.uv=this.geometry.getAttribute('uv') as THREE.BufferAttribute
  this.position=this.geometry.getAttribute('position') as THREE.BufferAttribute
  this.position.setUsage(THREE.DynamicDrawUsage)
  this.geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(),aspect+1)
 }
 update(deform:(uv:UV)=>SceneLandmark){
  for(let i=0;i<this.uv.count;i++){
   const p=deform({u:this.uv.getX(i),v:1-this.uv.getY(i)})
   this.position.setXYZ(i,p.x,p.y,p.z)
  }
  this.position.needsUpdate=true
 }
 get vertices(){return this.position.count}
 dispose(){this.geometry.dispose()}
}
export interface StrandVertex {readonly x:number;readonly y:number;readonly width:number;readonly alpha:number}
export function mantaTail(at:AnimalPlacement,texAspect:number,m:MarineMotion):StrandVertex[]{
 const root=toWorld(deformManta(MANTA_ANCHORS.tailRoot,texAspect,m),at),len=at.height*1.22
 const phase=m.time*m.speed*.95+phaseFor(m,0)
 return Array.from({length:40},(_,i)=>{
  const q=i/39,bend=q*q,
   x=root.x-len*(.88*q)+m.normal*m.wing*bend*len*.075*Math.sin(phase-q*3.2),
   y=root.y-len*(.38*q+.09*Math.sin(q*Math.PI))+m.normal*m.wing*bend*len*.115*Math.sin(phase-q*4.1)
  return {x,y,width:at.height*(.018*(1-q)**1.4+.0009),alpha:.72*(1-.50*q)}
 })
}
export function jellyTentacle(at:AnimalPlacement,texAspect:number,m:MarineMotion,instance:number,i:number):StrandVertex[]{
 const uv=JELLY_TENTACLE_ANCHORS[i%JELLY_TENTACLE_ANCHORS.length]!,
  root=toWorld(deformJelly(uv,texAspect,m,instance),at),phase=phaseFor(m,instance+1)+i*.71,
  len=at.height*(.29+.13*Math.sin(i*2.12+1)**2)
 return Array.from({length:25},(_,k)=>{
  const q=k/24,amp=m.normal*m.jellyDrift*at.height*.045,
   x=root.x-at.height*(.17+.08*(1-uv.u))*q+at.height*.055*q*Math.sin(q*3.4+i*.62)+amp*q*Math.sin(m.time*.87+phase-q*4.5),
   y=root.y-len*q+amp*.45*q*Math.sin(m.time*.73+phase-q*3)
  return {x,y,width:at.height*(.0024*(1-q)+.0007),alpha:(instance===0?.36:.23)*(1-q*.75)}
 })
}
