import * as THREE from 'three'
import type {SceneModule,PreparedScene,SceneFrame,SceneRenderStats,SceneImages,SceneLandmark} from '../../renderer/sceneTypes'
import {loadSceneImages,disposeSceneImages} from '../../renderer/sceneTypes'
import {clamp,numberParam,colorParam} from '../../renderer/math'
import {params} from './params'
import {AnimalGrid,marineMotion,marineLayout,deformManta,deformJelly,mantaTail,jellyTentacle,toWorld,MANTA_ANCHORS,JELLY_ANCHORS,type AnimalPlacement} from './geometry'
import {StrandMesh,MarinePoints,FishSchool,fishPoses,reefGeometry,plankton,planktonCount,PLANKTON_CAPACITY} from './renderables'
import {quadV,waterF,animalV,animalF} from './shaders'

export const art={
 environment:new URL('../../assets/scenes/luminous-reef/environment.webp',import.meta.url).href,
 manta:new URL('../../assets/scenes/luminous-reef/manta.png',import.meta.url).href,
 jelly:new URL('../../assets/scenes/luminous-reef/jelly.png',import.meta.url).href
} as const
type Art=SceneImages<typeof art>
function animalMaterial(texture:THREE.Texture,kind:number,depth:number):THREE.ShaderMaterial{
 return new THREE.ShaderMaterial({vertexShader:animalV,fragmentShader:animalF,transparent:true,blending:THREE.NormalBlending,
  depthTest:false,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,toneMapped:false,
  uniforms:{uTexture:{value:texture},uKind:{value:kind},uDepth:{value:depth},uTime:{value:0},uMotion:{value:1},uGlow:{value:.46},uEnergy:{value:0}}})
}
function meshAt(geometry:THREE.BufferGeometry,material:THREE.Material,order:number){
 const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;mesh.renderOrder=order;return mesh
}
function place(m:THREE.Mesh,at:AnimalPlacement){m.position.set(at.x,at.y,0);m.scale.setScalar(at.height);m.rotation.set(0,0,at.angle)}
function updateMat(mat:THREE.ShaderMaterial,t:number,motion:number,glow:number,energy:number){
 mat.uniforms.uTime!.value=t;mat.uniforms.uMotion!.value=motion;mat.uniforms.uGlow!.value=glow;mat.uniforms.uEnergy!.value=energy
}
/** User-approved simplified night marine illustration. Static authored sources
 * are independent; two deformed species and actual procedural tentacular/
 * school geometries provide distinct, deterministic motion. No full composition
 * image enters the renderer. */
export class LuminousReef implements PreparedScene{
 private readonly scene=new THREE.Scene()
 private readonly camera=new THREE.OrthographicCamera(-.5,.5,.5,-.5,.01,20)
 private readonly backgroundGeometry=new THREE.PlaneGeometry(2,2)
 private readonly backgroundMaterial:THREE.ShaderMaterial
 private readonly background:THREE.Mesh
 private readonly mantaGrid:AnimalGrid
 private readonly jellyGrids:[AnimalGrid,AnimalGrid]
 private readonly mantaMaterial:THREE.ShaderMaterial
 private readonly jellyMaterials:[THREE.ShaderMaterial,THREE.ShaderMaterial]
 private readonly mantaMesh:THREE.Mesh
 private readonly jellyMeshes:[THREE.Mesh,THREE.Mesh]
 private readonly tail=new StrandMesh(1,40,'#8CB3CB','#B8D4C5',0,24)
 private readonly jellyNearStrands=new StrandMesh(12,25,'#95B9E6','#C9DCFB',1,30)
 private readonly jellyFarStrands=new StrandMesh(12,25,'#8FB2DF','#83B8D5',1,18)
 private readonly reefStrands=new StrandMesh(60,20,'#E5AF7D','#97DDEA',2,50)
 private readonly school=new FishSchool(16)
 private readonly reefTips=new MarinePoints(64,51)
 private readonly floaters=new MarinePoints(PLANKTON_CAPACITY,55)
 private disposed=false
 constructor(private readonly images:Art){
  this.camera.position.z=3;this.camera.updateMatrixWorld()
  for(const image of [images.environment,images.manta,images.jelly]){
   image.texture.generateMipmaps=true;image.texture.minFilter=THREE.LinearMipmapLinearFilter;image.texture.magFilter=THREE.LinearFilter;image.texture.needsUpdate=true
  }
  this.backgroundMaterial=new THREE.ShaderMaterial({vertexShader:quadV,fragmentShader:waterF,depthWrite:false,depthTest:false,toneMapped:false,
   uniforms:{
    uEnvironment:{value:images.environment.texture},uFit:{value:new THREE.Vector2(1,1)},uOffset:{value:new THREE.Vector2()},
    uWater:{value:new THREE.Color(params.waterColor.default)},uDefaultWater:{value:new THREE.Color(params.waterColor.default)},
    uTime:{value:0},uMotion:{value:1},uLight:{value:.44},uEnergy:{value:0},uAspect:{value:1.777}
   }})
  this.background=meshAt(this.backgroundGeometry,this.backgroundMaterial,0)
  const ma=images.manta.width/images.manta.height,ja=images.jelly.width/images.jelly.height
  this.mantaGrid=new AnimalGrid(ma,84,28);this.jellyGrids=[new AnimalGrid(ja,42,52),new AnimalGrid(ja,32,40)]
  this.mantaMaterial=animalMaterial(images.manta.texture,0,1)
  this.jellyMaterials=[animalMaterial(images.jelly.texture,1,1),animalMaterial(images.jelly.texture,1,.57)]
  this.mantaMesh=meshAt(this.mantaGrid.geometry,this.mantaMaterial,25)
  this.jellyMeshes=[meshAt(this.jellyGrids[0].geometry,this.jellyMaterials[0],31),meshAt(this.jellyGrids[1].geometry,this.jellyMaterials[1],19)]
  this.scene.add(this.background,this.school.mesh,this.jellyFarStrands.mesh,this.jellyMeshes[1],
   this.tail.mesh,this.mantaMesh,this.jellyNearStrands.mesh,this.jellyMeshes[0],this.reefStrands.mesh,this.reefTips.points,this.floaters.points)
 }
 render(gl:THREE.WebGLRenderer,frame:SceneFrame):SceneRenderStats{
  if(this.disposed)throw Error('深海渲染资源已释放')
  const m=marineMotion(frame),a=clamp(frame.aspect,.12,8),layout=marineLayout(a,m),
   p=frame.params,light=numberParam(p,'lightStrength',.44),glow=numberParam(p,'creatureGlow',.46)
  this.camera.left=-a*.5;this.camera.right=a*.5;this.camera.top=.5;this.camera.bottom=-.5;this.camera.updateProjectionMatrix()
  const bg=this.backgroundMaterial.uniforms,ea=this.images.environment.width/this.images.environment.height
  const fitX=Math.min(1,a/ea),fitY=Math.min(1,ea/a)
  ;(bg.uFit!.value as THREE.Vector2).set(fitX,fitY)
  ;(bg.uOffset!.value as THREE.Vector2).set(Math.min(.05,(1-fitX)*.09),Math.min(.025,(1-fitY)*.09))
  ;(bg.uWater!.value as THREE.Color).set(colorParam(p,'waterColor',params.waterColor.default))
  bg.uTime!.value=m.time;bg.uMotion!.value=m.normal;bg.uLight!.value=light;bg.uEnergy!.value=m.low;bg.uAspect!.value=a
  this.mantaGrid.update(uv=>deformManta(uv,this.mantaGrid.aspect,m));place(this.mantaMesh,layout.manta)
  updateMat(this.mantaMaterial,m.time,m.normal,glow,m.low)
  const tail=mantaTail(layout.manta,this.mantaGrid.aspect,m)
  this.tail.update([tail],glow,frame.pixelHeight)
  for(const i of [0,1] as const){
   const grid=this.jellyGrids[i],at=layout.jelly[i]
   grid.update(uv=>deformJelly(uv,grid.aspect,m,i));place(this.jellyMeshes[i],at)
   updateMat(this.jellyMaterials[i],m.time,m.normal,glow,i===0?m.mid:m.high)
   const cap=frame.quality==='low'?(i===0?6:4):frame.quality==='balanced'?(i===0?10:6):(i===0?12:9)
   const curves=Array.from({length:cap},(_,n)=>jellyTentacle(at,grid.aspect,m,i,Math.floor(n*12/cap)))
   ;(i===0?this.jellyNearStrands:this.jellyFarStrands).update(curves,glow,frame.pixelHeight)
  }
  const fishCount=Math.round(numberParam(p,'fishSchoolDensity',.72)*(frame.quality==='low'?12:16))
  const fish=fishPoses(layout,frame,m,fishCount);this.school.update(fish,m,glow)
  const reef=reefGeometry(layout.reef,frame,m,glow)
  this.reefStrands.update(reef.curves,glow,frame.pixelHeight);this.reefTips.update(reef.tips,frame.pixelHeight)
  const density=numberParam(p,'planktonDensity',.25)
  this.floaters.update(plankton(frame,m,planktonCount(frame.quality,density),density),frame.pixelHeight)
  // Default scratch is transparent when called; background is opaque, all
  // others use source-over in linear RGB with stable painter order.
  gl.render(this.scene,this.camera)
  const landmarks:Record<string,SceneLandmark>={}
  for(const [name,uv] of Object.entries(MANTA_ANCHORS))landmarks['manta-'+name]=toWorld(deformManta(uv,this.mantaGrid.aspect,m),layout.manta)
  const tailEnd=tail[tail.length-1]!;landmarks['manta-tailTip']={x:tailEnd.x,y:tailEnd.y,z:0}
  for(const i of [0,1] as const)for(const [name,uv] of Object.entries(JELLY_ANCHORS))
   landmarks['jelly'+(i+1)+'-'+name]=toWorld(deformJelly(uv,this.jellyGrids[i].aspect,m,i),layout.jelly[i])
  if(fish[0])landmarks['fish-lead']={x:fish[0].x,y:fish[0].y,z:0}
  const tip=reef.tips[reef.tips.length-1]
  if(tip)landmarks['reef-tip']={x:tip.x,y:tip.y,z:0}
  const vertices=this.mantaGrid.vertices+this.jellyGrids[0].vertices+this.jellyGrids[1].vertices+
   this.tail.vertices+this.jellyNearStrands.vertices+this.jellyFarStrands.vertices+this.reefStrands.vertices+4*this.school.count
  return {points:this.reefTips.count+this.floaters.count,vertices,landmarks,details:{
   mantaVertices:this.mantaGrid.vertices,jellyNearVertices:this.jellyGrids[0].vertices,jellyFarVertices:this.jellyGrids[1].vertices,
   fishCount:this.school.count,reefStrands:reef.curves.length,planktonCount:this.floaters.count,transparentSubjectTextures:2
  }}
 }
 dispose(){
  if(this.disposed)return;this.disposed=true
  this.scene.clear();this.backgroundGeometry.dispose();this.backgroundMaterial.dispose()
  this.mantaGrid.dispose();this.mantaMaterial.dispose()
  for(const g of this.jellyGrids)g.dispose();for(const mat of this.jellyMaterials)mat.dispose()
  for(const item of [this.tail,this.jellyNearStrands,this.jellyFarStrands,this.reefStrands,this.school,this.reefTips,this.floaters])item.dispose()
  disposeSceneImages(this.images)
 }
}
export const sceneModule:SceneModule={
 templateId:'luminous-reef',params,artStatus:'approved',
 async prepareScene(signal){
  const images=await loadSceneImages(art,signal)
  try{return new LuminousReef(images)}
  catch(error){disposeSceneImages(images);throw error}
 }
}
export const luminousReefScene=sceneModule
