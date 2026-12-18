import * as THREE from 'three'
import {hash01,clamp} from '../../renderer/math'
import type {SceneFrame} from '../../renderer/sceneTypes'
import type {MarineLayout,MarineMotion,StrandVertex,Vec2} from './geometry'
import {strandV,strandF,fishV,fishF,pointV,pointF} from './shaders'

/** Dynamic anti-aliased tapered ribbon meshes, actual triangle strips packed
 * into one buffer. Long strands have varying width/opacity and no GL line
 * width portability assumption. */
export class StrandMesh{
 readonly geometry=new THREE.BufferGeometry()
 readonly material:THREE.ShaderMaterial
 readonly mesh:THREE.Mesh
 private readonly positions:THREE.BufferAttribute
 private readonly alpha:THREE.BufferAttribute
 private readonly cross:THREE.BufferAttribute
 private readonly progress:THREE.BufferAttribute
 private readonly indices:THREE.BufferAttribute
 private readonly maxVertices:number
 private readonly maxIndices:number
 vertices=0
 constructor(maxStrands:number,maxSamples:number,base:string,tip:string,kind:number,order:number){
  this.maxVertices=maxStrands*maxSamples*2;this.maxIndices=maxStrands*(maxSamples-1)*6
  this.positions=new THREE.BufferAttribute(new Float32Array(this.maxVertices*3),3).setUsage(THREE.DynamicDrawUsage)
  this.alpha=new THREE.BufferAttribute(new Float32Array(this.maxVertices),1).setUsage(THREE.DynamicDrawUsage)
  this.cross=new THREE.BufferAttribute(new Float32Array(this.maxVertices),1).setUsage(THREE.DynamicDrawUsage)
  this.progress=new THREE.BufferAttribute(new Float32Array(this.maxVertices),1).setUsage(THREE.DynamicDrawUsage)
  this.indices=new THREE.BufferAttribute(new Uint16Array(this.maxIndices),1).setUsage(THREE.DynamicDrawUsage)
  for(const [name,attr] of [['position',this.positions],['aAlpha',this.alpha],['aCross',this.cross],['aProgress',this.progress]] as const)this.geometry.setAttribute(name,attr)
  this.geometry.setIndex(this.indices)
  this.material=new THREE.ShaderMaterial({vertexShader:strandV,fragmentShader:strandF,transparent:true,
   blending:THREE.NormalBlending,depthTest:false,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,toneMapped:false,
   uniforms:{uBase:{value:new THREE.Color(base)},uTip:{value:new THREE.Color(tip)},uKind:{value:kind},uGlow:{value:.5}}})
  this.mesh=new THREE.Mesh(this.geometry,this.material);this.mesh.renderOrder=order;this.mesh.frustumCulled=false
 }
 update(curves:readonly (readonly StrandVertex[])[],glow:number,pixelHeight:number){
  let n=0,idx=0
  for(const curve of curves){
   if(curve.length<2)continue
   if(n+curve.length*2>this.maxVertices||idx+(curve.length-1)*6>this.maxIndices)throw Error('海生物触须超过几何预算')
   const base=n
   for(let i=0;i<curve.length;i++){
    const p=curve[i]!,a=curve[Math.max(0,i-1)]!,b=curve[Math.min(curve.length-1,i+1)]!,dx=b.x-a.x,dy=b.y-a.y,mag=Math.max(.000001,Math.hypot(dx,dy))
    // Preserve subpixel energy without disjoint dotted lines: a soft ribbon
    // spans enough physical pixels for fragment coverage, alpha compensates thickness.
    const width=Math.max(p.width,1.75/Math.max(1,pixelHeight)),aaAlpha=p.alpha*Math.min(1,p.width/width)
    const nx=-dy/mag*width*.5,ny=dx/mag*width*.5
    for(const side of [-1,1]){
     this.positions.setXYZ(n,p.x+nx*side,p.y+ny*side,0)
     this.alpha.setX(n,aaAlpha);this.cross.setX(n,side);this.progress.setX(n,i/(curve.length-1));n++
    }
    if(i>0){const j=base+i*2;for(const k of [j-2,j-1,j,j,j-1,j+1])this.indices.setX(idx++,k)}
   }
  }
  for(const a of [this.positions,this.alpha,this.cross,this.progress,this.indices])a.needsUpdate=true
  this.geometry.setDrawRange(0,idx);this.vertices=n
  this.material.uniforms.uGlow!.value=glow;this.mesh.visible=idx>0
 }
 dispose(){this.geometry.dispose();this.material.dispose()}
}
export interface MarinePoint {readonly x:number;readonly y:number;readonly size:number;readonly alpha:number;readonly color:THREE.Color}
export class MarinePoints{
 readonly geometry=new THREE.BufferGeometry()
 readonly material:THREE.ShaderMaterial
 readonly points:THREE.Points
 private readonly positions:THREE.BufferAttribute
 private readonly sizes:THREE.BufferAttribute
 private readonly alphas:THREE.BufferAttribute
 private readonly colors:THREE.BufferAttribute
 count=0
 constructor(private readonly capacity:number,order:number){
  this.positions=new THREE.BufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage)
  this.sizes=new THREE.BufferAttribute(new Float32Array(capacity),1).setUsage(THREE.DynamicDrawUsage)
  this.alphas=new THREE.BufferAttribute(new Float32Array(capacity),1).setUsage(THREE.DynamicDrawUsage)
  this.colors=new THREE.BufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage)
  for(const [name,attr] of [['position',this.positions],['aSize',this.sizes],['aAlpha',this.alphas],['aColor',this.colors]] as const)this.geometry.setAttribute(name,attr)
  this.material=new THREE.ShaderMaterial({vertexShader:pointV,fragmentShader:pointF,transparent:true,
   blending:THREE.NormalBlending,depthTest:false,depthWrite:false,toneMapped:false,
   uniforms:{uPixelHeight:{value:720}}})
  this.points=new THREE.Points(this.geometry,this.material);this.points.frustumCulled=false;this.points.renderOrder=order
 }
 update(data:readonly MarinePoint[],pixelHeight:number){
  const n=Math.min(data.length,this.capacity)
  for(let i=0;i<n;i++){
   const p=data[i]!;this.positions.setXYZ(i,p.x,p.y,0);this.sizes.setX(i,p.size);this.alphas.setX(i,p.alpha);this.colors.setXYZ(i,p.color.r,p.color.g,p.color.b)
  }
  for(const a of [this.positions,this.sizes,this.alphas,this.colors])a.needsUpdate=true
  this.geometry.setDrawRange(0,n);this.count=n;this.material.uniforms.uPixelHeight!.value=pixelHeight;this.points.visible=n>0
 }
 dispose(){this.geometry.dispose();this.material.dispose()}
}
export type FishPose=Readonly<{x:number;y:number;size:number;angle:number;depth:number;phase:number}>
/** A fixed-size school flows coherently along a diagonal smooth, reframed arc. */
export function fishPoses(layout:MarineLayout,frame:SceneFrame,m:MarineMotion,count:number):FishPose[]{
 const d=layout.fishEnd.x-layout.fishStart.x,h=layout.fishEnd.y-layout.fishStart.y,
  angle=Math.atan2(h,d),a=clamp(frame.aspect,.12,8),out:FishPose[]=[]
 // Keep order and bounds deterministic when density changes. Jitter is indexed.
 for(let i=0;i<count;i++){
  const p=count===1?.5:i/Math.max(count-1,1),
   z=.4+.6*hash01(m.seed,i,43),l=(hash01(m.seed,i,45)-.5)*.030,
   stagger=(i%2===0?-1:1)*(.012+.016*hash01(m.seed,i,48)),
   t=m.time*.46+m.seed*.019,pn=p*6.2+i*.17,
   x=layout.fishStart.x+d*p+l+m.normal*.015*Math.sin(t+pn),
   y=layout.fishStart.y+h*p-.036*Math.sin(p*Math.PI)+stagger+m.normal*.009*Math.sin(t*.93+pn*.7)
  out.push({x,y,size:Math.min(.047+.030*z,a*.091),angle:angle+.045*Math.sin(p*4.3)+m.normal*.035*Math.sin(t+pn),
   depth:z,phase:hash01(m.seed,i,49)*Math.PI*2})
 }
 return out
}
export class FishSchool{
 readonly geometry=new THREE.InstancedBufferGeometry()
 readonly material:THREE.ShaderMaterial
 readonly mesh:THREE.Mesh
 private readonly poses:THREE.InstancedBufferAttribute
 private readonly depths:THREE.InstancedBufferAttribute
 count=0
 constructor(capacity=16){
  this.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0]),3))
  this.geometry.setAttribute('uv',new THREE.BufferAttribute(new Float32Array([0,0,1,0,1,1,0,1]),2))
  this.geometry.setIndex([0,1,2,0,2,3])
  this.poses=new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(THREE.DynamicDrawUsage)
  this.depths=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(THREE.DynamicDrawUsage)
  this.geometry.setAttribute('aPose',this.poses);this.geometry.setAttribute('aPhaseDepth',this.depths)
  this.material=new THREE.ShaderMaterial({vertexShader:fishV,fragmentShader:fishF,transparent:true,
   blending:THREE.NormalBlending,depthTest:false,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,toneMapped:false,
   uniforms:{uMotion:{value:1},uTime:{value:0},uGlow:{value:.5},uEnergy:{value:0}}})
  this.mesh=new THREE.Mesh(this.geometry,this.material);this.mesh.renderOrder=10;this.mesh.frustumCulled=false
 }
 update(data:readonly FishPose[],m:MarineMotion,glow:number){
  this.count=Math.min(data.length,this.poses.count)
  for(let i=0;i<this.count;i++){
   const p=data[i]!;this.poses.setXYZW(i,p.x,p.y,p.size,p.angle);this.depths.setXY(i,p.phase,p.depth)
  }
  this.poses.needsUpdate=true;this.depths.needsUpdate=true;this.geometry.instanceCount=this.count
  this.material.uniforms.uTime!.value=m.time;this.material.uniforms.uMotion!.value=m.normal
  this.material.uniforms.uGlow!.value=glow;this.material.uniforms.uEnergy!.value=m.mid;this.mesh.visible=this.count>0
 }
 dispose(){this.geometry.dispose();this.material.dispose()}
}
const warm=new THREE.Color('#FFE7A4'),pearl=new THREE.Color('#ADE6EF'),water=new THREE.Color('#90C4E3')
/** Each anemone is an anchored radial family of flexible translucent petals/
 * filaments. Root does not translate: nonuniform distal sway, tapered profile. */
export function reefGeometry(bases:MarineLayout['reef'],frame:SceneFrame,m:MarineMotion,glow:number):{curves:StrandVertex[][];tips:MarinePoint[]}{
 const curves:StrandVertex[][]=[],tips:MarinePoint[]=[]
 const count=frame.quality==='low'?18:frame.quality==='balanced'?26:30
 for(let k=0;k<bases.length;k++){
  const root=bases[k]!,scale=Math.min(1,frame.aspect/.90),size=(k===0?.108:.092)*scale
  tips.push({x:root.x,y:root.y+.013,size:size*.83,alpha:.45+.25*glow,color:warm})
  for(let i=0;i<count;i++){
   const u=(i+.5)/count,phase=hash01(m.seed,k*count+i,81)*Math.PI*2,
    theta=lerp(-1.40,1.40,u)+.18*Math.sin(i*2.4),r=size*(.56+.80*hash01(m.seed,k*count+i,82)),
    rootX=root.x+Math.sin(theta)*size*.175,rootY=root.y+hash01(m.seed,k*count+i,83)*size*.09,
    sway=m.normal*m.reefSway*(.14+.05*m.high)
   const line:StrandVertex[]=Array.from({length:20},(_,j)=>{
    const q=j/19,arc=Math.sin(q*Math.PI)*.19,
     x=rootX+r*(Math.sin(theta)*q+arc*Math.sin(phase+.8))+r*sway*q*q*Math.sin(m.time*.69+phase-q*2.8),
     y=rootY+r*(Math.cos(theta)*Math.sin(q*1.95)-.13*q*q)+r*sway*.35*q*q*Math.cos(m.time*.65+phase-q*3.)
    return {x,y,width:r*(.053*(1-q)+.032*Math.sin(q*Math.PI)+.009),alpha:(.48+.24*hash01(m.seed,k*count+i,84))*(1-.24*q)}
   })
   curves.push(line);const t=line[line.length-1]!
   tips.push({x:t.x,y:t.y,size:r*.099,alpha:.52+.27*glow,color:i%5===0?pearl:warm})
  }
 }
 return {curves,tips}
}
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
/** Keep authored/default density <= 0.5 exactly as the approved art. At
 * the upper half only, smoothly reveal more of the same bounded soft
 * particles, plus moderate size/contrast so the max setting is meaningful
 * even at a small editor preview. Indexed positions do not shuffle. */
export const PLANKTON_CAPACITY=160
export function planktonBoost(density:number):number{
 const x=clamp((density-.5)*2,0,1);return x*x*(3-2*x)
}
export function planktonCount(quality:SceneFrame['quality'],density:number):number{
 const d=clamp(density,0,1),boost=planktonBoost(d)
 const base=quality==='high'?90:quality==='balanced'?64:36,
  extra=quality==='high'?70:quality==='balanced'?64:36
 return Math.round(base*d+extra*boost)
}
export function plankton(frame:SceneFrame,m:MarineMotion,count:number,density=.25):MarinePoint[]{
 const rows:MarinePoint[]=[],boost=planktonBoost(density)
 for(let i=0;i<count;i++){
  const x=(hash01(m.seed,i,91)-.5)*frame.aspect*.92,
   y=(hash01(m.seed,i,92)-.5)*.86,phase=hash01(m.seed,i,93)*Math.PI*2,z=.3+.7*hash01(m.seed,i,94),
   p={x:x+m.normal*.018*Math.sin(m.time*.31+phase),y:y+m.normal*.022*Math.sin(m.time*.25+phase+1.7)}
  rows.push({...p,size:(.0025+.003*z*z)*(1+.36*boost),alpha:(.22+.23*z)*(1+m.high*.14)*(1+.24*boost),color:i%9===0?warm:water})
 }
 return rows
}
