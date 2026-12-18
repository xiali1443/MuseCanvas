import * as THREE from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import type {SceneFrame,SceneModule,PreparedScene,SceneRenderStats,SceneImages} from '../../renderer/sceneTypes'
import {loadSceneImages,disposeSceneImages} from '../../renderer/sceneTypes'
import {clamp,colorParam,numberParam} from '../../renderer/math'
import {params} from './params'
import {RECORD,PIVOT,vinylMotion,layoutFor,dustAt} from './motion'
import {surfaceF,surfaceV,dustF,dustV,copyF,copyV} from './shaders'
export const art={
 walnut:new URL('../../assets/scenes/vinyl-memories/walnut.webp',import.meta.url).href,
 brush:new URL('../../assets/scenes/vinyl-memories/brush.webp',import.meta.url).href,
 label:new URL('../../assets/scenes/vinyl-memories/default-label.webp',import.meta.url).href,
 sleeve:new URL('../../assets/scenes/vinyl-memories/default-sleeve.webp',import.meta.url).href,
} as const
type Art=SceneImages<typeof art>
const V=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z)
const circle=(r:number,segments=128)=>new THREE.CircleGeometry(r,segments)
const settle=(texture:THREE.Texture,repeat=false)=>{
 texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter
 if(repeat)texture.wrapS=texture.wrapT=THREE.RepeatWrapping
 texture.anisotropy=4;texture.needsUpdate=true
}
/** Model every moving object separately around its real-world pivot. All state
 * written at frame evaluation; no animation mixer or render-history dependence. */
export class VinylMemories implements PreparedScene{
 private readonly scene=new THREE.Scene()
 private readonly camera=new THREE.PerspectiveCamera(28,1,.1,80)
 private readonly lightCamera=new THREE.OrthographicCamera(-5.7,5.7,5.7,-5.7,.3,25)
 private readonly shadowTarget=new THREE.WebGLRenderTarget(1024,1024,{format:THREE.RGBAFormat,depthBuffer:true,stencilBuffer:false,
  minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,generateMipmaps:false})
 private readonly shadowMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.BasicDepthPacking})
 private readonly record=new THREE.Group()
 private readonly arm=new THREE.Group()
 private readonly sleeve=new THREE.Group()
 private readonly meshes=new Set<THREE.BufferGeometry>()
 private readonly materials=new Set<THREE.Material>()
 private readonly copyScene=new THREE.Scene()
 private readonly copyCamera=new THREE.Camera()
 private readonly copyMat=new THREE.ShaderMaterial({
  vertexShader:copyV,fragmentShader:copyF,uniforms:{uTexture:{value:null}},
  depthTest:false,depthWrite:false,toneMapped:false,blending:THREE.NoBlending
 })
 private target=new THREE.WebGLRenderTarget(1,1,{format:THREE.RGBAFormat,
  type:THREE.UnsignedByteType,depthBuffer:true,stencilBuffer:false,colorSpace:THREE.LinearSRGBColorSpace,
  minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false})
 private readonly shared={
  uWalnut:{value:null as THREE.Texture|null},uBrush:{value:null as THREE.Texture|null},
  uLight:{value:.65},uWarmth:{value:.72},uPatina:{value:.62},uShift:{value:0},uAudio:{value:0},uGrooveLift:{value:0},uTrebleLift:{value:0},uBeatLift:{value:0},
  uStylus:{value:new THREE.Vector3()},uSleeve:{value:new THREE.Vector3()},uSleeveVisible:{value:true},
  uLabelTint:{value:new THREE.Color(params.labelColor.default)},uShadowMap:{value:null as THREE.DepthTexture|null},
  uShadowMatrix:{value:new THREE.Matrix4()},uShadowTexel:{value:1/1024}
 }
 private labelMat?:THREE.ShaderMaterial
 private sleeveMat?:THREE.ShaderMaterial
 private readonly maxDust=80
 private readonly dustGeo=new THREE.BufferGeometry()
 private readonly dustPos=new Float32Array(this.maxDust*3)
 private readonly dustOpacity=new Float32Array(this.maxDust)
 private readonly dustMat=new THREE.ShaderMaterial({vertexShader:dustV,fragmentShader:dustF,
  uniforms:{uSize:{value:2},uAlpha:{value:.3}},transparent:true,depthTest:true,depthWrite:false,
  blending:THREE.NormalBlending,toneMapped:false})
 private readonly dust=new THREE.Points(this.dustGeo,this.dustMat)
 private disposed=false
 private vertices=0
 constructor(private readonly images:Art){
  this.shared.uWalnut.value=images.walnut.texture;this.shared.uBrush.value=images.brush.texture
  this.materials.add(this.copyMat);this.materials.add(this.dustMat);this.materials.add(this.shadowMaterial);this.meshes.add(this.dustGeo)
  this.shadowTarget.depthTexture=new THREE.DepthTexture(1024,1024,THREE.UnsignedIntType)
  this.shadowTarget.depthTexture.minFilter=this.shadowTarget.depthTexture.magFilter=THREE.NearestFilter
  this.shared.uShadowMap.value=this.shadowTarget.depthTexture
  this.lightCamera.position.copy(V(-.53,.76,-.38).normalize().multiplyScalar(12));this.lightCamera.lookAt(0,.15,0)
  this.lightCamera.updateProjectionMatrix();this.lightCamera.updateMatrixWorld()
  this.shared.uShadowMatrix.value.multiplyMatrices(this.lightCamera.projectionMatrix,this.lightCamera.matrixWorldInverse)
 }
 private mat(kind:number,tint='#d5b58a',which?:'label'|'sleeve'){
  const fallback=this.images[which??'label'].texture
  const m=new THREE.ShaderMaterial({
   vertexShader:surfaceV,fragmentShader:surfaceF,toneMapped:false,
   uniforms:{...this.shared,uKind:{value:kind},uTint:{value:new THREE.Color(tint)},
    uArt:{value:fallback},uFallbackArt:{value:fallback},uArtFit:{value:new THREE.Vector2(1,1)},
    uCover:{value:false},uLabel:{value:which==='label'}}
  })
  this.materials.add(m);return m
 }
 private mesh(parent:THREE.Object3D,geom:THREE.BufferGeometry,mat:THREE.Material,x:number,y:number,z:number){
  const m=new THREE.Mesh(geom,mat);m.position.set(x,y,z)
  this.meshes.add(geom);this.vertices+=geom.getAttribute('position').count;parent.add(m)
  return m
 }
 private rounded(p:THREE.Object3D,sx:number,sy:number,sz:number,r:number,m:THREE.Material,x:number,y:number,z:number){
  return this.mesh(p,new RoundedBoxGeometry(sx,sy,sz,3,r),m,x,y,z)
 }
 private cyl(p:THREE.Object3D,rt:number,rb:number,h:number,m:THREE.Material,x:number,y:number,z:number,segments=64){
  return this.mesh(p,new THREE.CylinderGeometry(rt,rb,h,segments,1),m,x,y,z)
 }
 private disc(p:THREE.Object3D,r:number,m:THREE.Material,x:number,y:number,z:number){
  const o=this.mesh(p,circle(r),m,x,y,z);o.rotation.x=-Math.PI/2;return o
 }
 private ring(p:THREE.Object3D,ri:number,ro:number,m:THREE.Material,x:number,y:number,z:number){
  const o=this.mesh(p,new THREE.RingGeometry(ri,ro,128),m,x,y,z);o.rotation.x=-Math.PI/2;return o
 }
 private rod(p:THREE.Object3D,a:THREE.Vector3,b:THREE.Vector3,r:number,m:THREE.Material,segments=24){
  const d=b.clone().sub(a),o=this.cyl(p,r,r,d.length(),m,(a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5,segments)
  o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o
 }
 private screw(p:THREE.Object3D,x:number,y:number,z:number,r:number,m:THREE.Material,slot:THREE.Material,angle:number){
  this.cyl(p,r,r*.90,.018,m,x,y,z,32)
  const q=this.rounded(p,r*1.44,.0035,r*.195,.0014,slot,x,y+.0105,z);q.rotation.y=angle
 }
 private radialKnurl(p:THREE.Object3D,x:number,y:number,z:number,r:number,h:number,m:THREE.Material,n:number){
  // Single real geometry of narrow raised machined sections.
  const positions:number[]=[],indices:number[]=[]
  for(let i=0;i<n;i++){
   const a=(i+.03)/n*Math.PI*2,b=a+.019
   const base=positions.length/3
   for(const [r0,y0,t] of [[r-.002,-h/2,a],[r+.009,-h/2,a],[r+.009,h/2,a],[r-.002,h/2,a],
    [r-.002,-h/2,b],[r+.009,-h/2,b],[r+.009,h/2,b],[r-.002,h/2,b]] as const)
    positions.push(r0*Math.cos(t),y0,r0*Math.sin(t))
   for(const k of [0,1,2,0,2,3,4,6,5,4,7,6,1,5,6,1,6,2,3,2,6,3,6,7])indices.push(base+k)
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(positions.length/3*2),2))
  g.setIndex(indices);g.computeVertexNormals();this.mesh(p,g,m,x,y,z)
 }
 build(){
  settle(this.images.walnut.texture,true);settle(this.images.brush.texture,true)
  settle(this.images.sleeve.texture);settle(this.images.label.texture)
  const table=this.mat(0),walnut=this.mat(1),deck=this.mat(2,'#B29069'),
   brass=this.mat(3,'#D6B681'),rim=this.mat(7,'#D0AF83'),
   darkMetal=this.mat(3,'#6B5B49'),rubber=this.mat(6,'#181715'),
   black=this.mat(6,'#101112'),cartridge=this.mat(6,'#5F3320'),
   vinyl=this.mat(4),cardboard=this.mat(6,'#AD8966'),pilot=this.mat(8,'#B95F22')
  this.labelMat=this.mat(5,'#b85e39','label')
  this.sleeveMat=this.mat(5,'#d4b18a','sleeve')
  const floor=this.mesh(this.scene,new THREE.PlaneGeometry(200,200),table,0,0,0)
  floor.rotation.x=-Math.PI/2
  // Turntable plinth on four foot isolators, lacquered walnut chassis and
  // machined inset top. Separate thin seams and fasteners for scale.
  for(const [x,z] of [[-1.96,1.59],[1.96,1.59],[-1.96,-1.59],[1.96,-1.59]] as const){
   this.cyl(this.scene,.255,.255,.10,rubber,x,.051,z,48)
   this.cyl(this.scene,.217,.241,.13,darkMetal,x,.157,z,48)
  }
  this.rounded(this.scene,4.74,.43,3.97,.095,walnut,0,.355,0)
  this.rounded(this.scene,4.67,.032,3.90,.015,darkMetal,0,.205,0)
  this.rounded(this.scene,4.48,.058,3.71,.027,deck,0,.575,0)
  this.rounded(this.scene,4.38,.011,3.61,.005,deck,0,.601,0)
  for(const [i,[x,z]] of [[-2.07,-1.65],[2.07,-1.65],[-2.07,1.65],[2.07,1.65]].entries())
   this.screw(this.scene,x!,.619,z!,.056,brass,black,.47+i*.79)
  // Lower isolation hub (stationary) vs real rotating platter and record.
  this.cyl(this.scene,1.54,1.55,.042,rubber,RECORD.x,.637,RECORD.z)
  this.record.position.set(RECORD.x,0,RECORD.z);this.scene.add(this.record)
  this.cyl(this.record,1.68,1.68,.155,rim,0,.725,0,160)
  this.cyl(this.record,1.66,1.675,.028,brass,0,.808,0,160)
  this.cyl(this.record,1.641,1.646,.021,rubber,0,.824,0,160)
  this.disc(this.record,RECORD.radius,vinyl,0,RECORD.top,0)
  this.ring(this.record,1.625,1.638,black,0,RECORD.top+.001,0)
  this.ring(this.record,.534,.568,black,0,RECORD.top+.001,0)
  this.disc(this.record,RECORD.label,this.labelMat,0,RECORD.top+.003,0)
  this.cyl(this.scene,.043,.050,.168,brass,RECORD.x,.918,RECORD.z,48)
  this.cyl(this.scene,.035,.043,.022,brass,RECORD.x,1.012,RECORD.z,48)
  // Precision speed selector, lever, pilot light and engraved markings.
  this.cyl(this.scene,.198,.215,.052,rubber,1.66,.632,1.27,72)
  this.cyl(this.scene,.172,.186,.156,brass,1.66,.725,1.27,96)
  this.radialKnurl(this.scene,1.66,.715,1.27,.183,.12,brass,68)
  this.disc(this.scene,.158,brass,1.66,.804,1.27)
  this.ring(this.scene,.151,.17,brass,1.66,.805,1.27)
  this.rounded(this.scene,.014,.004,.099,.002,black,1.66,.809,1.31)
  this.cyl(this.scene,.05,.056,.023,darkMetal,1.16,.623,1.52,32)
  this.disc(this.scene,.023,pilot,1.16,.638,1.52)
  for(let i=0;i<5;i++){
   const a=-.8+i*.4
   const p=this.rounded(this.scene,.011,.002,.047,.001,black,1.66+Math.sin(a)*.248,.609,1.27+Math.cos(a)*.248)
   p.rotation.y=a
  }
  // Tonearm fixed bearing and nested turntable pivot assembly.
  this.cyl(this.scene,.42,.43,.045,rubber,PIVOT.x,.634,PIVOT.z)
  this.cyl(this.scene,.35,.37,.092,darkMetal,PIVOT.x,.695,PIVOT.z)
  this.cyl(this.scene,.30,.31,.075,brass,PIVOT.x,.779,PIVOT.z)
  this.cyl(this.scene,.237,.25,.18,darkMetal,PIVOT.x,.891,PIVOT.z)
  this.cyl(this.scene,.155,.175,.14,brass,PIVOT.x,1.046,PIVOT.z)
  this.arm.position.set(PIVOT.x,PIVOT.y,PIVOT.z);this.scene.add(this.arm)
  this.rounded(this.arm,.36,.32,.32,.027,brass,0,0,0)
  this.rounded(this.arm,.285,.021,.252,.006,darkMetal,0,.153,0)
  this.rounded(this.arm,.255,.012,.214,.005,brass,0,.168,0)
  this.screw(this.arm,-.090,.180,-.058,.025,brass,black,.62)
  this.screw(this.arm,.090,.180,-.058,.025,brass,black,.12)
  this.cyl(this.arm,.102,.102,.41,darkMetal,0,.02,0,48).rotation.z=Math.PI/2
  for(const s of [-1,1])
   this.cyl(this.arm,.067,.081,.033,brass,s*.213,.02,0,40).rotation.z=Math.PI/2
  // Counterweight axis (-Z) and collar. Knurl follows moving arm rather than chassis.
  this.rod(this.arm,V(0,0,-.1),V(0,0,-.83),.061,darkMetal)
  const weight=new THREE.Group();weight.rotation.x=Math.PI/2;weight.position.set(0,0,-.68);this.arm.add(weight)
  this.cyl(weight,.207,.218,.24,brass,0,0,0,96)
  this.radialKnurl(weight,0,.012,0,.211,.205,brass,76)
  this.cyl(weight,.186,.207,.033,darkMetal,0,.136,0)
  // Bent, taper-resistant metal tube modeled with an actual spline;
  // stylus endpoint below cartridge coincides with the disc's top surface.
  const L=PIVOT.length
  const curve=new THREE.CatmullRomCurve3([
   V(0,0,.08),V(.015,-.018,.56),V(-.075,-.060,1.12),
   V(-.20,-.095,1.60),V(-.13,-.145,L-.55),V(-.02,-.165,L-.38)
  ])
  this.mesh(this.arm,new THREE.TubeGeometry(curve,80,.061,24,false),brass,0,0,0)
  const collar=this.rod(this.arm,V(-.037,-.162,L-.50),V(-.018,-.165,L-.34),.074,darkMetal)
  collar.rotation.z=.06
  this.rounded(this.arm,.235,.051,.46,.020,brass,-.025,-.187,L-.23)
  this.rounded(this.arm,.156,.081,.23,.011,black,0,-.248,L-.095)
  this.rounded(this.arm,.133,.058,.168,.010,cartridge,0,-.288,L-.035)
  this.rod(this.arm,V(0,-.300,L-.023),V(0,RECORD.top-PIVOT.y,L),.009,brass,16)
  this.screw(this.arm,-.070,-.152,L-.28,.026,brass,black,1.22)
  this.screw(this.arm,.024,-.152,L-.28,.026,brass,black,.22)
  for(const x of [-.069,.024])
   this.rounded(this.arm,.035,.004,.129,.002,black,x,-.158,L-.125)
  const lifter=new THREE.CatmullRomCurve3([V(.07,-.175,L-.17),V(.21,-.192,L-.13),V(.31,-.216,L-.10)])
  this.mesh(this.arm,new THREE.TubeGeometry(lifter,20,.017,8,false),brass,0,0,0)
  // Cueing lever is stationary and does not falsely follow the stylus.
  this.cyl(this.scene,.085,.092,.045,darkMetal,2.02,.626,-.83,40)
  this.rod(this.scene,V(2.02,.655,-.83),V(2.13,.96,-.98),.023,brass)
  this.cyl(this.scene,.041,.041,.074,brass,2.13,.96,-.98,32).rotation.x=.34
  // Paper jacket with edge/chamfer. Real map goes onto only the square face,
  // preserving the artwork independently of the rotating round label.
  this.rounded(this.sleeve,2.58,.045,2.58,.018,cardboard,0,.034,0)
  const face=this.mesh(this.sleeve,new THREE.PlaneGeometry(2.56,2.56),this.sleeveMat,0,.058,0)
  face.rotation.x=-Math.PI/2
  this.rounded(this.sleeve,2.55,.006,.015,.003,cardboard,0,.062,-1.28)
  this.scene.add(this.sleeve)
  this.dustGeo.setAttribute('position',new THREE.BufferAttribute(this.dustPos,3).setUsage(THREE.DynamicDrawUsage))
  this.dustGeo.setAttribute('aOpacity',new THREE.BufferAttribute(this.dustOpacity,1).setUsage(THREE.DynamicDrawUsage))
  this.dust.frustumCulled=false;this.scene.add(this.dust)
  this.mesh(this.copyScene,new THREE.PlaneGeometry(2,2),this.copyMat,0,0,0).frustumCulled=false
  return this
 }
 render(gl:THREE.WebGLRenderer,frame:SceneFrame):SceneRenderStats{
  if(this.disposed||!this.labelMat||!this.sleeveMat)throw Error('黑胶场景尚未准备或已释放')
  const m=vinylMotion(frame),layout=layoutFor(frame.aspect),p=frame.params
  this.record.rotation.y=m.platter;this.arm.rotation.y=m.stylus.angle
  this.sleeve.position.set(layout.sleeveX,0,layout.sleeveZ);this.sleeve.rotation.y=layout.sleeveAngle
  this.sleeve.visible=p.sleeveVisible!==false
  this.shared.uSleeveVisible.value=this.sleeve.visible
  this.shared.uSleeve.value.set(layout.sleeveX,layout.sleeveZ,layout.sleeveAngle)
  this.shared.uStylus.value.set(m.stylus.x,m.stylus.y,m.stylus.z)
  this.shared.uLabelTint.value.set(colorParam(p,'labelColor',params.labelColor.default))
  this.shared.uLight.value=numberParam(p,'lightStrength',params.lightStrength.default)
  this.shared.uWarmth.value=numberParam(p,'warmth',params.warmth.default)
  this.shared.uPatina.value=numberParam(p,'patina',params.patina.default)
  this.shared.uShift.value=m.daylight;this.shared.uAudio.value=m.musicLift;this.shared.uGrooveLift.value=m.grooveLift
  this.shared.uTrebleLift.value=m.trebleLift;this.shared.uBeatLift.value=m.beatLift
  for(const [mat,source] of [[this.labelMat,this.images.label],[this.sleeveMat,this.images.sleeve]] as const){
   mat.uniforms.uCover!.value=!!frame.cover
   mat.uniforms.uArt!.value=frame.cover?.texture??source.texture
   const a=frame.cover?frame.cover.width/frame.cover.height:1
   ;(mat.uniforms.uArtFit!.value as THREE.Vector2).set(Math.min(1,1/a),Math.min(1,a))
  }
  const a=layout.aspect,h=layout.height
  this.camera.aspect=a
  const d=h/(2*Math.tan(this.camera.fov*Math.PI/360)),yaw=a<.95?-.045:-.13
  this.camera.position.set(layout.targetX+d*Math.cos(layout.elevation)*yaw,d*Math.sin(layout.elevation)+.46,layout.targetZ+d*Math.cos(layout.elevation)*Math.sqrt(1-yaw*yaw))
  this.camera.lookAt(layout.targetX,.46,layout.targetZ)
  this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld()
  const density=numberParam(p,'dustDensity',params.dustDensity.default)
  const dustCount=Math.round(density*(frame.quality==='high'?this.maxDust:frame.quality==='balanced'?56:32)*(m.quiet?.5:1))
  for(let i=0;i<dustCount;i++){
   const d=dustAt(frame.seed,i,m.time,m.quiet),at=i*3
   this.dustPos[at]=d.x;this.dustPos[at+1]=d.y;this.dustPos[at+2]=d.z;this.dustOpacity[i]=d.opacity
  }
  this.dustGeo.getAttribute('position').needsUpdate=true;this.dustGeo.getAttribute('aOpacity').needsUpdate=true
  this.dustGeo.setDrawRange(0,dustCount)
  this.dustMat.uniforms.uAlpha!.value=.32*(.5+this.shared.uLight.value*.5)*(m.quiet?.6:1)
  const prior=gl.getRenderTarget(),face=gl.getActiveCubeFace(),level=gl.getActiveMipmapLevel(),autoClear=gl.autoClear
  const max=gl.capabilities.maxTextureSize
  const pixelHeight=Math.max(1,Math.min(Number.isFinite(frame.pixelHeight)?frame.pixelHeight:720,max,max/a))
  const budget=frame.quality==='low'?.65:frame.quality==='balanced'?.85:1
  const rh=Math.max(1,Math.min(max,Math.round(pixelHeight*budget))),rw=Math.max(1,Math.min(max,Math.round(rh*a)))
  this.dustMat.uniforms.uSize!.value=clamp(rh*.0031,1,5)
  const precision=gl.extensions.has('EXT_color_buffer_float')&&rw*rh<=4*1024*1024?THREE.HalfFloatType:THREE.UnsignedByteType
  if(this.target.texture.type!==precision){this.target.dispose();this.target.texture.type=precision;this.target.texture.needsUpdate=true}
  const samples=frame.quality==='low'?0:Math.min(4,gl.capabilities.maxSamples)
  if(this.target.samples!==samples){this.target.dispose();this.target.samples=samples}
  if(this.target.width!==rw||this.target.height!==rh)this.target.setSize(rw,rh)
  const shadowSize=frame.quality==='low'?512:1024
  if(this.shadowTarget.width!==shadowSize)this.shadowTarget.setSize(shadowSize,shadowSize)
  this.shared.uShadowTexel.value=1/shadowSize
  try{
   gl.autoClear=false
   this.dust.visible=false;this.scene.overrideMaterial=this.shadowMaterial
   gl.setRenderTarget(this.shadowTarget);gl.clear(true,true,false);gl.render(this.scene,this.lightCamera)
   this.scene.overrideMaterial=null;this.dust.visible=true
   gl.setRenderTarget(this.target);gl.clear(true,true,false);gl.render(this.scene,this.camera)
   gl.setRenderTarget(prior,face,level)
   this.copyMat.uniforms.uTexture!.value=this.target.texture;gl.render(this.copyScene,this.copyCamera)
  }finally{this.scene.overrideMaterial=null;this.dust.visible=true;gl.setRenderTarget(prior,face,level);gl.autoClear=autoClear}
  const landmark=(p:THREE.Vector3)=>{p.project(this.camera);return {x:p.x,y:p.y,z:p.z}}
  const labelMarker=V(RECORD.x+Math.sin(m.platter)*.37,RECORD.top+.003,RECORD.z+Math.cos(m.platter)*.37)
  return {points:dustCount,vertices:this.vertices,landmarks:{
   spindle:landmark(V(RECORD.x,1.012,RECORD.z)),needle:landmark(V(m.stylus.x,m.stylus.y,m.stylus.z)),
   pivot:landmark(V(PIVOT.x,PIVOT.y,PIVOT.z)),labelMarker:landmark(labelMarker),
   sleeveCenter:landmark(V(layout.sleeveX,.058,layout.sleeveZ))
  },details:{platterRadians:m.platter,rpm:m.rpm,needleRadius:m.stylus.radius,progress:m.stylus.progress,
   sleeveVisible:this.sleeve.visible,coverBound:!!frame.cover,windowOffset:m.daylight,musicLift:m.musicLift,grooveLift:m.grooveLift,trebleLift:m.trebleLift,beatLift:m.beatLift,
   dustCount,depthWidth:rw,depthHeight:rh}}
 }
 dispose(){
  if(this.disposed)return;this.disposed=true
  this.scene.clear();this.copyScene.clear()
  for(const m of this.materials)m.dispose()
  for(const g of this.meshes)g.dispose()
  this.target.dispose();this.shadowTarget.dispose();disposeSceneImages(this.images)
 }
}
export const vinylMemories:SceneModule={
 templateId:'vinyl-memories',params,artStatus:'approved',
 async prepareScene(signal){
  const images=await loadSceneImages(art,signal)
  let scene:VinylMemories|undefined
  try{scene=new VinylMemories(images);return scene.build()}catch(err){
   if(scene)scene.dispose();else disposeSceneImages(images)
   throw err
  }
 }
}
export default vinylMemories
