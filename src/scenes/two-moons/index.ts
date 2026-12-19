import * as THREE from 'three'
import type {SceneModule,PreparedScene,SceneFrame,SceneRenderStats,SceneImages} from '../../renderer/sceneTypes'
import {loadSceneImages,disposeSceneImages} from '../../renderer/sceneTypes'
import {clamp,numberParam,colorParam} from '../../renderer/math'
import {params} from './params'
import {moonMotion,moonPair,skyFraming,dynamicStars,galaxyFlowBoost,galaxyVisibleFlow,starTwinkleBoost,terrainReflectionState,terrainVisibleFlow,moonAudioAccents,type MoonPose} from './geometry'
import {quadV,discV,skyF,groundF,moonF,haloF,starV,starF} from './shaders'

const art={
 sky:new URL('../../assets/scenes/two-moons/sky.webp',import.meta.url).href,
 ground:new URL('../../assets/scenes/two-moons/ground.png',import.meta.url).href,
 near:new URL('../../assets/scenes/two-moons/moon-near.png',import.meta.url).href,
 far:new URL('../../assets/scenes/two-moons/moon-far.png',import.meta.url).href
} as const
type Images=SceneImages<typeof art>
function quad(geometry:THREE.BufferGeometry,mat:THREE.Material,order:number){
 const mesh=new THREE.Mesh(geometry,mat);mesh.frustumCulled=false;mesh.renderOrder=order;return mesh
}
class LunarBody{
 readonly disc:THREE.Mesh
 readonly halo:THREE.Mesh
 private readonly discMaterial:THREE.ShaderMaterial
 private readonly haloMaterial:THREE.ShaderMaterial
 // Distinct near and far crater textures and measured alpha-circle centers.
 constructor(texture:THREE.Texture,geometry:THREE.PlaneGeometry,far:boolean,order:number){
  const center=far?new THREE.Vector2(.4984,.498):new THREE.Vector2(.4976,.503)
  const radius=far?.474:.462
  this.discMaterial=new THREE.ShaderMaterial({vertexShader:discV,fragmentShader:moonF,transparent:true,
   blending:THREE.NormalBlending,depthTest:false,depthWrite:false,toneMapped:false,
   uniforms:{uDisc:{value:texture},uTextureCenter:{value:center},uTextureRadius:{value:radius},
    uLightDir:{value:new THREE.Vector3(.84,.18,.44)},uTint:{value:far?new THREE.Color('#DFE7F2'):new THREE.Color('#F3EEEB')},
    uYaw:{value:0},uPitch:{value:0},uRoll:{value:0},uBrightness:{value:.54},uEnergy:{value:0},uFar:{value:far?1:0},uLunarAccent:{value:0},uBeatAccent:{value:0}}})
  this.haloMaterial=new THREE.ShaderMaterial({vertexShader:discV,fragmentShader:haloF,transparent:true,
   blending:THREE.NormalBlending,depthTest:false,depthWrite:false,toneMapped:false,uniforms:{uStrength:{value:.54}}})
  this.halo=quad(geometry,this.haloMaterial,order);this.disc=quad(geometry,this.discMaterial,order+1)
 }
 update(p:MoonPose,brightness:number,energy:number,lunarAccent=0,beatAccent=0){
  this.halo.position.set(p.x,p.y,0);this.halo.scale.setScalar(p.radius*1.42)
  this.disc.position.set(p.x,p.y,0);this.disc.scale.setScalar(p.radius)
  const u=this.discMaterial.uniforms
  ;(u.uLightDir!.value as THREE.Vector3).set(p.lightX,p.lightY,p.lightZ)
  u.uYaw!.value=p.yaw;u.uPitch!.value=p.pitch;u.uRoll!.value=p.roll;u.uBrightness!.value=brightness;u.uEnergy!.value=energy;u.uLunarAccent!.value=lunarAccent;u.uBeatAccent!.value=beatAccent
  this.haloMaterial.uniforms.uStrength!.value=brightness+.12*energy
 }
 dispose(){this.discMaterial.dispose();this.haloMaterial.dispose()}
}
class LiveStars{
 readonly geometry=new THREE.BufferGeometry()
 readonly material:THREE.ShaderMaterial
 readonly points:THREE.Points
 private readonly positions:THREE.BufferAttribute
 private readonly data:THREE.BufferAttribute
 private readonly colors:THREE.BufferAttribute
 private readonly sparks:THREE.BufferAttribute
 private layoutKey=''
 count=0
 constructor(private readonly capacity=400){
  this.positions=new THREE.BufferAttribute(new Float32Array(capacity*3),3)
  this.data=new THREE.BufferAttribute(new Float32Array(capacity*4),4)
  this.colors=new THREE.BufferAttribute(new Float32Array(capacity*3),3)
  this.sparks=new THREE.BufferAttribute(new Float32Array(capacity),1)
  for(const [key,v] of [['position',this.positions],['aStar',this.data],['aColor',this.colors],['aSparkle',this.sparks]] as const)this.geometry.setAttribute(key,v)
  this.material=new THREE.ShaderMaterial({vertexShader:starV,fragmentShader:starF,transparent:true,
   blending:THREE.NormalBlending,depthTest:false,depthWrite:false,toneMapped:false,
   uniforms:{uTime:{value:0},uMotion:{value:1},uTwinkle:{value:.38},uTwinkleBoost:{value:0},uEnergy:{value:0},uHeight:{value:720},uHighAccent:{value:0}}})
  this.points=new THREE.Points(this.geometry,this.material);this.points.frustumCulled=false;this.points.renderOrder=10
 }
 update(frame:SceneFrame,t:number,motion:number,energy:number,highAccent=0){
  const cap=frame.quality==='high'?this.capacity:frame.quality==='balanced'?260:110,
   count=Math.round(numberParam(frame.params,'starDensity',.36)*cap),aspect=clamp(frame.aspect,.1,8)
  const key=[frame.seed,aspect,count].join('|')
  if(key!==this.layoutKey){
   const rows=dynamicStars(aspect,frame.seed,count)
   for(let i=0;i<rows.length;i++){
    const p=rows[i]!
    this.positions.setXYZ(i,p.x,p.y,0)
    this.data.setXYZW(i,p.phase,p.rate,p.size,p.intensity)
    this.colors.setXYZ(i,p.rgb[0],p.rgb[1],p.rgb[2]);this.sparks.setX(i,p.sparkle)
   }
   for(const a of [this.positions,this.data,this.colors,this.sparks])a.needsUpdate=true
   this.geometry.setDrawRange(0,count);this.layoutKey=key;this.count=count
  }
  this.points.visible=count>0
  const u=this.material.uniforms
  const twinkle=numberParam(frame.params,'starTwinkle',.38)
  u.uTime!.value=t;u.uMotion!.value=motion;u.uTwinkle!.value=twinkle;u.uTwinkleBoost!.value=starTwinkleBoost(twinkle,motion);u.uEnergy!.value=energy;u.uHeight!.value=frame.pixelHeight;u.uHighAccent!.value=highAccent
 }
 dispose(){this.geometry.dispose();this.material.dispose()}
}
/** Dual intacts moons over an independent detailed sky and anchored ground.
 * Analytic sphere normals evaluate real phases and crater texture libration
 * for separate lunar discs; not two full-frame pictures, and no fragment/impact. */
export class TwoMoonsScene implements PreparedScene{
 private readonly scene=new THREE.Scene()
 private readonly camera=new THREE.OrthographicCamera(-.5,.5,.5,-.5,.01,10)
 private readonly geometry=new THREE.PlaneGeometry(2,2)
 private readonly skyMaterial:THREE.ShaderMaterial
 private readonly groundMaterial:THREE.ShaderMaterial
 private readonly near:LunarBody
 private readonly far:LunarBody
 private readonly stars=new LiveStars()
 private disposed=false
 constructor(private readonly images:Images){
  this.camera.position.z=2;this.camera.updateMatrixWorld()
  for(const image of Object.values(images)){
   image.texture.generateMipmaps=true;image.texture.minFilter=THREE.LinearMipmapLinearFilter;image.texture.magFilter=THREE.LinearFilter;image.texture.needsUpdate=true
  }
  this.skyMaterial=new THREE.ShaderMaterial({vertexShader:quadV,fragmentShader:skyF,depthTest:false,depthWrite:false,toneMapped:false,
   uniforms:{uSky:{value:images.sky.texture},uFit:{value:new THREE.Vector2(1,1)},uCenter:{value:new THREE.Vector2(.5,.5)},
    uSkyColor:{value:new THREE.Color(params.skyColor.default)},uDefaultColor:{value:new THREE.Color(params.skyColor.default)},
    uTime:{value:0},uMotion:{value:1},uGlow:{value:.40},uDrift:{value:.40},uEnergy:{value:0},uFlowBoost:{value:0},uVisibleFlow:{value:0},uHighAccent:{value:0}}})
  this.groundMaterial=new THREE.ShaderMaterial({vertexShader:quadV,fragmentShader:groundF,transparent:true,
   depthTest:false,depthWrite:false,blending:THREE.NormalBlending,toneMapped:false,uniforms:{uGround:{value:images.ground.texture},
    uGroundFitX:{value:1},uGroundCenterX:{value:.5},uGroundScale:{value:1},uLight:{value:.32},uTime:{value:0},uMotion:{value:1},uEnergy:{value:0},uReflectionBoost:{value:0},uReflectionPhase:{value:0},uVisibleReflection:{value:0}}})
  this.far=new LunarBody(images.far.texture,this.geometry,true,20)
  this.near=new LunarBody(images.near.texture,this.geometry,false,30)
  this.scene.add(quad(this.geometry,this.skyMaterial,0),this.stars.points,this.far.halo,this.far.disc,
   this.near.halo,this.near.disc,quad(this.geometry,this.groundMaterial,50))
 }
 render(gl:THREE.WebGLRenderer,frame:SceneFrame):SceneRenderStats{
  if(this.disposed)throw Error('双月渲染资源已释放')
  const a=clamp(frame.aspect,.1,8),p=frame.params,m=moonMotion(frame),poses=moonPair(a,m),fr=skyFraming(a)
  this.camera.left=-a*.5;this.camera.right=a*.5;this.camera.updateProjectionMatrix()
  const s=this.skyMaterial.uniforms
  ;(s.uFit!.value as THREE.Vector2).set(fr.fitX,fr.fitY)
  ;(s.uCenter!.value as THREE.Vector2).set(fr.centerX,fr.centerY)
  ;(s.uSkyColor!.value as THREE.Color).set(colorParam(p,'skyColor',params.skyColor.default))
  const galaxyDrift=numberParam(p,'galaxyDrift',.40),accents=moonAudioAccents(frame)
  s.uTime!.value=m.time;s.uMotion!.value=m.motion;s.uEnergy!.value=m.mid;s.uGlow!.value=numberParam(p,'galaxyGlow',.40);s.uDrift!.value=galaxyDrift;s.uFlowBoost!.value=galaxyFlowBoost(galaxyDrift,m.motion);s.uVisibleFlow!.value=galaxyVisibleFlow(galaxyDrift,m.motion);s.uHighAccent!.value=accents.galaxy
  const g=this.groundMaterial.uniforms
  g.uGroundFitX!.value=fr.groundFitX;g.uGroundScale!.value=fr.groundScale;g.uGroundCenterX!.value=fr.groundCenterX
  const terrainGlow=numberParam(p,'terrainGlow',.32),reflection=terrainReflectionState(terrainGlow,m.motion,m.time)
  g.uLight!.value=terrainGlow;g.uTime!.value=m.time;g.uMotion!.value=m.motion;g.uEnergy!.value=m.low
  g.uReflectionBoost!.value=reflection.boost;g.uReflectionPhase!.value=reflection.phase
  g.uVisibleReflection!.value=terrainVisibleFlow(terrainGlow,m.motion)
  this.near.update(poses.near,m.glow,m.low,accents.lunar,accents.beat);this.far.update(poses.far,m.glow,m.mid)
  this.stars.update(frame,m.time,m.motion,m.high,accents.galaxy)
  gl.render(this.scene,this.camera)
  return {points:this.stars.count,vertices:4*6+this.stars.count,landmarks:{
   nearCenter:{x:poses.near.x,y:poses.near.y,z:0},farCenter:{x:poses.far.x,y:poses.far.y,z:0},
   nearLimb:{x:poses.near.x+poses.near.radius,y:poses.near.y,z:0},farLimb:{x:poses.far.x+poses.far.radius,y:poses.far.y,z:0}
  },details:{nearRadius:poses.near.radius,farRadius:poses.far.radius,
   nearYaw:poses.near.yaw,farYaw:poses.far.yaw,nearPhaseLightZ:poses.near.lightZ,farPhaseLightZ:poses.far.lightZ,
   starCount:this.stars.count,separateMoonDiscs:2,groundLayer:true,analyticSphereShading:true}}
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this.scene.clear()
  this.near.dispose();this.far.dispose();this.stars.dispose();this.skyMaterial.dispose();this.groundMaterial.dispose()
  this.geometry.dispose();disposeSceneImages(this.images)
 }
}
export const sceneModule:SceneModule={
 templateId:'two-moons',params,artStatus:'approved',async prepareScene(signal){
  const images=await loadSceneImages(art,signal)
  try{return new TwoMoonsScene(images)}catch(error){disposeSceneImages(images);throw error}
 }
}
export const twoMoonsScene=sceneModule
export default sceneModule
