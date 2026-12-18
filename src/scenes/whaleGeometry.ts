import * as THREE from 'three'
import type {AudioFeatures,MotionMode} from '../contracts/types'
import {clamp} from '../renderer/math'
type Vec2={x:number;y:number}
type Vertex={x:number;y:number;z:number}
export interface WhaleMotion {
 timeSec:number;speed:number;bodyFlex:number;tailStroke:number;finSway:number;audioResponse:number
 features:AudioFeatures;motion:MotionMode;seed:number
}
/** Anatomical landmarks on isolated side-view texture, normalized top-left.
 * Body center/head stable, tail and two chest flippers have independent joint pivots.
 * These anchors are explicit and will be tuned to the accepted isolated texture. */
export const WHALE_ANCHORS={
 tailPivot:{x:.235,y:.416},
 frontFinPivot:{x:.616,y:.482},frontFinTip:{x:.328,y:.863},
 farFinPivot:{x:.715,y:.541},farFinTip:{x:.678,y:.773},
 diagnostic:{head:{x:.855,y:.275},body:{x:.475,y:.525},tail:{x:.10,y:.30},fin:{x:.36,y:.80},farFin:{x:.68,y:.73}}
}
function smooth(a:number,b:number,v:number){const x=clamp((v-a)/(b-a),0,1);return x*x*(3-2*x)}
function segmentWeight(uv:Vec2,p:Vec2,tip:Vec2,aspect:number,width:number){
 const dx=(tip.x-p.x)*aspect,dy=tip.y-p.y,x=(uv.x-p.x)*aspect,y=uv.y-p.y
 const f=clamp((x*dx+y*dy)/(dx*dx+dy*dy),0,1),d=Math.hypot(x-dx*f,y-dy*f)
 return smooth(.12,.52,f)*(1-smooth(width*.50,width,d))
}
function rotate(x:number,y:number,px:number,py:number,rad:number,weight:number):Vec2{
 const c=Math.cos(rad),s=Math.sin(rad),dx=x-px,dy=y-py
 return {x:x+(px+dx*c-dy*s-x)*weight,y:y+(py+dx*s+dy*c-y)*weight}
}
/** CPU evaluation is the same geometry used by the GPU texture mesh, rather than
 * a screenshot or an alternate testing renderer. All phase from explicit time. */
export function deformWhaleVertex(uv:Vec2,aspect:number,input:WhaleMotion):Vertex{
 const reduced=input.motion==='reduced',response=reduced?0:clamp(input.audioResponse,0,1)
 const t=reduced?0:input.timeSec*input.speed
 const seed=(input.seed%197)*.032
 const phase=t*Math.PI*.47+seed
 const x=(uv.x-.5)*aspect,y=.5-uv.y
 const low=input.features.low*response,mid=input.features.mid*response
 const lag=Math.pow(1-uv.x,1.4)
 const body=input.bodyFlex*(reduced?0:1)*(.042+.024*low)*lag*Math.sin(phase-uv.x*2.65)
 let p={x:x,y:y+body}
 const tailW=1-smooth(.10,.35,uv.x)
 const tailAngle=input.tailStroke*(reduced?0:1)*(.18+.045*low)*Math.sin(phase-1.1)
 p=rotate(p.x,p.y,(WHALE_ANCHORS.tailPivot.x-.5)*aspect,.5-WHALE_ANCHORS.tailPivot.y,tailAngle,tailW)
 const fw=segmentWeight(uv,WHALE_ANCHORS.frontFinPivot,WHALE_ANCHORS.frontFinTip,aspect,.30)
 const bw=segmentWeight(uv,WHALE_ANCHORS.farFinPivot,WHALE_ANCHORS.farFinTip,aspect,.22)
 const finAngle=input.finSway*(reduced?0:1)*(.10+.025*mid)*Math.sin(phase*.76+1.2)
 const farAngle=input.finSway*(reduced?0:1)*(.085+.020*mid)*Math.sin(phase*.76-.55)
 p=rotate(p.x,p.y,(WHALE_ANCHORS.frontFinPivot.x-.5)*aspect,.5-WHALE_ANCHORS.frontFinPivot.y,finAngle,fw)
 p=rotate(p.x,p.y,(WHALE_ANCHORS.farFinPivot.x-.5)*aspect,.5-WHALE_ANCHORS.farFinPivot.y,farAngle,bw)
 const z=(reduced?0:1)*(.024*lag*input.bodyFlex*Math.sin(phase-uv.x*3)+.08*input.finSway*fw*Math.sin(phase*.76+1.2))
 return {x:p.x===0?0:p.x,y:p.y===0?0:p.y,z:z===0?0:z}
}
export class WhaleGeometry{
 readonly geometry:THREE.PlaneGeometry
 private readonly uv:THREE.BufferAttribute
 private readonly position:THREE.BufferAttribute
 constructor(readonly aspect:number,subdivX=78,subdivY=42){
  this.geometry=new THREE.PlaneGeometry(aspect,1,subdivX,subdivY)
  this.uv=this.geometry.getAttribute('uv') as THREE.BufferAttribute
  this.position=this.geometry.getAttribute('position') as THREE.BufferAttribute
  this.position.setUsage(THREE.DynamicDrawUsage)
  this.geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(),aspect+1)
 }
 update(input:WhaleMotion){
  for(let i=0;i<this.uv.count;i++){
   const p=deformWhaleVertex({x:this.uv.getX(i),y:1-this.uv.getY(i)},this.aspect,input)
   this.position.setXYZ(i,p.x,p.y,p.z)
  }
  this.position.needsUpdate=true
 }
 landmarks(input:WhaleMotion){
  return Object.fromEntries(Object.entries(WHALE_ANCHORS.diagnostic).map(([k,uv])=>[k,deformWhaleVertex(uv,this.aspect,input)]))
 }
 get vertices(){return this.position.count}
 dispose(){this.geometry.dispose()}
}
