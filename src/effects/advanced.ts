import * as THREE from 'three'
import type {EffectFrame} from './basic'
import {buildEffectInstances,INSTANCE_STRIDE,MAX_INSTANCES,readAdvancedState,type AdvancedState} from './advancedState'
import {auroraFragment,fogFragment,grainFragment,particleFragment,particleVertex,quadVertex} from './advancedShaders'
export {ADVANCED_EFFECT_IDS,ADVANCED_EFFECT_PARAMS,isAdvancedEffect,type AdvancedEffectId} from './advancedParams'
export type {AdvancedState} from './advancedState'

const particles:Readonly<Record<string,number>>={snow:0,petals:1,bokeh:2,stars:3,dust:4,spectrum:5,meteors:6}
const basicUniforms=()=>({
 uTime:{value:0},uSeed:{value:0},uAspect:{value:1},uPixelHeight:{value:720},
 uDensity:{value:.5},uSpeed:{value:1},uSize:{value:1},uAngle:{value:0},
 uStrength:{value:.5},uAudio:{value:0},uQuality:{value:1},uColor:{value:new THREE.Color()},
 uEffect:{value:0},
})
function shader(vertexShader:string,fragmentShader:string){
 return new THREE.ShaderMaterial({
  vertexShader,fragmentShader,uniforms:basicUniforms(),transparent:true,
  depthTest:false,depthWrite:false,blending:THREE.NormalBlending,toneMapped:false,
 })
}
/** Real reusable overlay renderer. One instanced batch for particle/bars/trails
 * or one full-frame analytic shader draw for grain/mist/aurora. Uses the caller's
 * active target without resizing, clearing, presenting or changing any GL settings.
 * Instantiate once per renderer context; dispose once preview/export completes. */
export class AdvancedEffects {
 private readonly data=new Float32Array(MAX_INSTANCES*INSTANCE_STRIDE)
 private readonly buffer=new THREE.InstancedInterleavedBuffer(this.data,INSTANCE_STRIDE,1).setUsage(THREE.DynamicDrawUsage)
 private readonly geometry=new THREE.InstancedBufferGeometry()
 private readonly plane=new THREE.PlaneGeometry(2,2)
 private readonly particleMat=shader(particleVertex,particleFragment)
 private readonly grain=shader(quadVertex,grainFragment)
 private readonly fog=shader(quadVertex,fogFragment)
 private readonly aurora=shader(quadVertex,auroraFragment)
 private readonly sprites=new THREE.Mesh(this.geometry,this.particleMat)
 private readonly quad=new THREE.Mesh(this.plane,this.grain)
 private readonly scene=new THREE.Scene()
 private readonly camera=new THREE.Camera()
 private disposed=false
 constructor(){
  // Share immutable unit plane inputs; instanced geometry owns its attributes.
  this.geometry.setIndex(this.plane.index)
  this.geometry.setAttribute('position',this.plane.getAttribute('position'))
  this.geometry.setAttribute('uv',this.plane.getAttribute('uv'))
  for(const [name,size,offset] of [['aCenter',2,0],['aRadii',2,2],['aAngle',1,4],
   ['aOpacity',1,5],['aVariant',1,6],['aDepth',1,7]] as const)
   this.geometry.setAttribute(name,new THREE.InterleavedBufferAttribute(this.buffer,size,offset))
  this.geometry.instanceCount=0
  this.sprites.frustumCulled=false
  this.quad.frustumCulled=false
  this.scene.add(this.sprites,this.quad)
 }
 private setUniforms(mat:THREE.ShaderMaterial,s:AdvancedState,code=0){
  const u=mat.uniforms as ReturnType<typeof basicUniforms>
  u.uTime.value=s.time;u.uSeed.value=s.seed%65521;u.uAspect.value=s.aspect;u.uPixelHeight.value=s.pixelHeight
  u.uDensity.value=s.density;u.uSpeed.value=s.speed;u.uSize.value=s.size;u.uAngle.value=s.angle
  u.uStrength.value=s.strength;u.uAudio.value=s.strengthAudio;u.uQuality.value=s.quality;u.uEffect.value=code
  u.uColor.value.set(s.color)
 }
 /** Return actual number of drawn instances (a field effect is one quad) for
  * the existing renderer diagnostics. Does not claim FPS or count invisible
  * layers. The entire compositing blend/opacity/range remains caller-owned. */
 draw(gl:THREE.WebGLRenderer,f:EffectFrame):number{
  if(this.disposed)throw Error('高级动态特效资源已释放')
  const s=readAdvancedState(f)
  if(s.strength===0||s.density===0)return 0
  const code=particles[s.id]
  if(code!==undefined){
   const count=buildEffectInstances(s,this.data)
   if(!count)return 0
   this.sprites.visible=true;this.quad.visible=false
   this.geometry.instanceCount=count;this.buffer.needsUpdate=true
   this.setUniforms(this.particleMat,s,code)
   gl.render(this.scene,this.camera)
   return count
  }
  this.sprites.visible=false;this.quad.visible=true
  const mat=s.id==='grain'?this.grain:s.id==='aurora'?this.aurora:this.fog
  this.quad.material=mat;this.setUniforms(mat,s);gl.render(this.scene,this.camera)
  return 1
 }
 dispose(){
  if(this.disposed)return
  this.disposed=true;this.scene.clear()
  this.geometry.dispose();this.plane.dispose()
  for(const m of [this.particleMat,this.grain,this.fog,this.aurora])m.dispose()
 }
}
