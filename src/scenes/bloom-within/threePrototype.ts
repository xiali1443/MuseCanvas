import * as THREE from 'three'
import {loadSceneImages,disposeSceneImages,type SceneModule,type PreparedScene,type SceneFrame,type SceneRenderStats} from '../../renderer/sceneTypes'
import {checkAbort} from '../../renderer/assets'
import {bloomParams,bloomFrame,bloomParticles,bloomRandom} from './state'
import {makePetals,makeAnther,PETAL_COUNT} from './geometry'
import {petalVertex,petalFragment,quadVertex,atmosphereFragment,pollenVertex,pollenFragment,copyFragment} from './shaders'

const urls={fiber:new URL('../../assets/scenes/bloom-within/petal-fibers.webp',import.meta.url).href} as const
const CAP_STAMEN=100,CAP_POLLEN=148
const MAX_TARGET_PIXELS=3_600_000
const color=(hex:string)=>new THREE.Color(hex)
function fullscreen(geometry:THREE.BufferGeometry,material:THREE.Material,order=0){
 const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;mesh.renderOrder=order;return mesh
}
function prepareFlower(images:Awaited<ReturnType<typeof loadSceneImages<typeof urls>>>):PreparedScene{
 const fiber=images.fiber.texture
 // A procedural material data map, NOT an RGB finished photograph.
 fiber.colorSpace=THREE.NoColorSpace;fiber.wrapS=THREE.RepeatWrapping
 fiber.generateMipmaps=true;fiber.minFilter=THREE.LinearMipmapLinearFilter;fiber.needsUpdate=true
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,40)
 const uAspect={value:16/9},backlight={value:.66},center={value:1}
 const shadowMatrix={value:new THREE.Matrix4()},shadowDepth={value:null as THREE.DepthTexture|null},shadowTexel={value:1/1024}
 const pMaterial=new THREE.ShaderMaterial({
  vertexShader:petalVertex,fragmentShader:petalFragment,
  uniforms:{uFiber:{value:fiber},uShadowDepth:shadowDepth,uShadowMatrix:shadowMatrix,uShadowTexel:shadowTexel,uTime:{value:0},uOpen:{value:.72},uFlutter:{value:.27},uSeed:{value:0},uMotion:{value:1},uPetalColor:{value:color(bloomParams.petalColor.default)},uBacklight:backlight,uCenterLight:center},
  side:THREE.DoubleSide,depthTest:true,depthWrite:true,toneMapped:false
 })
 const petalGeometries={high:makePetals(50,30),balanced:makePetals(35,22),low:makePetals(23,15)}
 const petal=new THREE.Mesh(petalGeometries.high,pMaterial);petal.frustumCulled=false;scene.add(petal)
 // Explicit directional petal shadow pass. Shares the exact vertex
 // deformation uniforms/topology with the beauty pass, so shadows follow
 // opening and rippling surfaces, not a static baked illustration.
 const shadowScene=new THREE.Scene(),shadowCamera=new THREE.OrthographicCamera(-4.2,4.2,4.2,-4.2,.1,23)
 shadowCamera.position.set(-5.8,6.1,-5.0);shadowCamera.lookAt(0,.38,0);shadowCamera.updateProjectionMatrix();shadowCamera.updateMatrixWorld(true)
 shadowMatrix.value.multiplyMatrices(shadowCamera.projectionMatrix,shadowCamera.matrixWorldInverse)
 const shadowMat=new THREE.ShaderMaterial({vertexShader:petalVertex,fragmentShader:'void main(){gl_FragColor=vec4(0.);}',uniforms:pMaterial.uniforms,side:THREE.DoubleSide,depthTest:true,depthWrite:true,blending:THREE.NoBlending,toneMapped:false})
 const shadowPetal=new THREE.Mesh(petalGeometries.high,shadowMat);shadowPetal.frustumCulled=false;shadowScene.add(shadowPetal)
 let shadowTarget:THREE.WebGLRenderTarget|null=null
 function getShadow(frame:SceneFrame){
  const n=frame.quality==='high'?1280:frame.quality==='balanced'?960:640
  if(!shadowTarget){
   const depthTexture=new THREE.DepthTexture(n,n,THREE.UnsignedIntType);depthTexture.minFilter=THREE.NearestFilter;depthTexture.magFilter=THREE.NearestFilter
   shadowTarget=new THREE.WebGLRenderTarget(n,n,{type:THREE.UnsignedByteType,depthBuffer:true,stencilBuffer:false,depthTexture,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter})
  }else if(shadowTarget.width!==n)shadowTarget.setSize(n,n)
  shadowDepth.value=shadowTarget.depthTexture;shadowTexel.value=1/n
  return shadowTarget
 }

 const plane=new THREE.PlaneGeometry(2,2)
 const atmo=new THREE.ShaderMaterial({vertexShader:quadVertex,fragmentShader:atmosphereFragment,uniforms:{uAspect, uGlow:backlight},depthTest:false,depthWrite:false,blending:THREE.NoBlending,toneMapped:false})
 scene.add(fullscreen(plane,atmo,-100))
 // True depth-tested golden stamens and heart. Each curved filament comprises
 // multiple 3D segments, with individually grained and tinted anther meshes.
 const stalkGeo=new THREE.CylinderGeometry(.72,1,1,7,1)
 const antherGeo=makeAnther(),heartGeo=new THREE.SphereGeometry(1,32,16)
 const stalkMat=new THREE.MeshStandardMaterial({color:'#E0A24F',roughness:.68,metalness:.02,emissive:'#A05B21',emissiveIntensity:.09,toneMapped:false})
 const antherMat=new THREE.MeshStandardMaterial({color:'#FFFFFF',roughness:.8,metalness:.04,emissive:'#B16325',emissiveIntensity:.10,toneMapped:false})
 const heartMat=new THREE.MeshStandardMaterial({color:'#AA5E2D',roughness:.97,emissive:'#8D491B',emissiveIntensity:.14,toneMapped:false})
 const stalks=new THREE.InstancedMesh(stalkGeo,stalkMat,CAP_STAMEN*3)
 const anthers=new THREE.InstancedMesh(antherGeo,antherMat,CAP_STAMEN)
 stalks.frustumCulled=false;anthers.frustumCulled=false
 stalks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);anthers.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
 for(let i=0;i<CAP_STAMEN;i++)anthers.setColorAt(i,color('#F4B961'))
 anthers.instanceColor?.setUsage(THREE.DynamicDrawUsage)
 const heart=new THREE.Mesh(heartGeo,heartMat);heart.scale.set(.44,.13,.44);heart.position.y=.14
 scene.add(heart,stalks,anthers)
 const ambient=new THREE.HemisphereLight('#F8D9D0','#4C2F39',.76)
 const key=new THREE.DirectionalLight('#FFE0B6',2.0);key.position.set(-5.8,6.1,-5.0)
 const fill=new THREE.DirectionalLight('#FFD4C3',.8);fill.position.set(1.4,3,6)
 scene.add(ambient,key,fill)
 // Camera-depth-aware tiny drifting dust. These are independent 3D samples,
 // not sprite-sheet frames and not overlaid animated artwork.
 const particleGeo=new THREE.BufferGeometry()
 const particlePos=new Float32Array(CAP_POLLEN*3),particleSize=new Float32Array(CAP_POLLEN),particleAlpha=new Float32Array(CAP_POLLEN)
 const pp=new THREE.BufferAttribute(particlePos,3).setUsage(THREE.DynamicDrawUsage),ps=new THREE.BufferAttribute(particleSize,1).setUsage(THREE.DynamicDrawUsage),pa=new THREE.BufferAttribute(particleAlpha,1).setUsage(THREE.DynamicDrawUsage)
 particleGeo.setAttribute('position',pp);particleGeo.setAttribute('aSize',ps);particleGeo.setAttribute('aAlpha',pa);particleGeo.setDrawRange(0,0)
 const pollenMat=new THREE.ShaderMaterial({vertexShader:pollenVertex,fragmentShader:pollenFragment,uniforms:{uPixels:{value:540}},depthTest:true,depthWrite:false,transparent:true,blending:THREE.NormalBlending,toneMapped:false})
 const pollen=new THREE.Points(particleGeo,pollenMat);pollen.frustumCulled=false;pollen.renderOrder=20;scene.add(pollen)
 const copyScene=new THREE.Scene(),copyCamera=new THREE.Camera()
 const copyMat=new THREE.ShaderMaterial({vertexShader:quadVertex,fragmentShader:copyFragment,uniforms:{uTex:{value:null}},depthWrite:false,depthTest:false,blending:THREE.NoBlending,toneMapped:false})
 copyScene.add(fullscreen(plane,copyMat))
 let target:THREE.WebGLRenderTarget|null=null
 let disposed=false
 const dummy=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),delta=new THREE.Vector3()
 const from=new THREE.Vector3(),to=new THREE.Vector3(),base=new THREE.Vector3(),end=new THREE.Vector3(),headPos=new THREE.Vector3(),temp=new THREE.Vector3()
 const colorA=color('#E0A348'),colorB=color('#FFE1A0'),antherColor=color('#F1BA72')
 const clearColor=new THREE.Color()
 function resizeTarget(gl:THREE.WebGLRenderer,frame:SceneFrame){
  const requested=frame.quality==='high'?1.10:frame.quality==='balanced'?.90:.68
  const aspect=Math.max(.05,Math.min(20,frame.aspect))
  const bounded=Math.min(requested,Math.sqrt(MAX_TARGET_PIXELS/(Math.max(1,frame.pixelHeight)**2*aspect)))
  const h=Math.max(1,Math.round(frame.pixelHeight*bounded)),w=Math.max(1,Math.round(h*aspect))
  const precision=gl.extensions.has('EXT_color_buffer_float')?THREE.HalfFloatType:THREE.UnsignedByteType
  if(target?.texture.type!==precision){target?.dispose();target=null}
  if(!target){
   target=new THREE.WebGLRenderTarget(w,h,{format:THREE.RGBAFormat,type:precision,depthBuffer:true,stencilBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false,colorSpace:THREE.LinearSRGBColorSpace})
  }else if(target.width!==w||target.height!==h)target.setSize(w,h)
  copyMat.uniforms.uTex!.value=target.texture;pollenMat.uniforms.uPixels!.value=h
  return target
 }
 function updateStamens(frame:SceneFrame,state:ReturnType<typeof bloomFrame>){
  const count=frame.quality==='low'?46:frame.quality==='balanced'?72:CAP_STAMEN
  stalks.count=count*3;anthers.count=count
  // Golden angle places stamens in an organic irregular spiral, with seed
  // variation. All values are recomputed from absolute time and seed.
  for(let i=0;i<count;i++){
   const r=(j:number)=>bloomRandom(state.colorSeed+i*419+j*177)
   const angle=i*2.39996323+r(1)*.42+state.seed*.14
   const radius=.045+.39*Math.sqrt(r(2))
   const rootY=.18+.045*r(3)
   const spread=.10+.30*r(4)
   const length=.48+.66*r(5)-radius*.26
   const sway=.035*Math.sin(state.t*.48+r(6)*6.28)*state.motion+.012*state.mid
   const bend=spread*(.68+.3*state.openness)
   const cx=Math.cos(angle),sz=Math.sin(angle)
   base.set(radius*cx,rootY,radius*sz)
   end.set(base.x+(bend+sway)*cx,rootY+length,base.z+(bend+sway)*sz)
   from.copy(base)
   for(let seg=0;seg<3;seg++){
    const u=(seg+1)/3,curve=u*u*.84+u*.16
    to.set(base.x+(end.x-base.x)*curve,base.y+(end.y-base.y)*u,base.z+(end.z-base.z)*curve)
    delta.subVectors(to,from)
    const wide=(.009+.007*r(7))*(1-seg*.13)
    dummy.position.copy(from).add(to).multiplyScalar(.5)
    dummy.quaternion.setFromUnitVectors(up,temp.copy(delta).normalize())
    dummy.scale.set(wide,delta.length()*1.055,wide)
    dummy.updateMatrix();stalks.setMatrixAt(i*3+seg,dummy.matrix)
    from.copy(to)
   }
   dummy.position.copy(end);dummy.quaternion.setFromUnitVectors(up,temp.copy(delta).normalize())
   const size=.023+.021*r(8)
   dummy.scale.set(size,size*(1.30+.47*r(9)),size*.84)
   dummy.updateMatrix();anthers.setMatrixAt(i,dummy.matrix)
   anthers.setColorAt(i,antherColor.copy(colorA).lerp(colorB,r(10)*.86))
   if(i===0)headPos.copy(end)
  }
  stalks.instanceMatrix.needsUpdate=true;anthers.instanceMatrix.needsUpdate=true
  if(anthers.instanceColor)anthers.instanceColor.needsUpdate=true
  antherMat.emissiveIntensity=.10*state.centerLight;heartMat.emissiveIntensity=.14*state.centerLight
  key.intensity=2.15+.42*state.backlight;fill.intensity=.55
  return count
 }
 const landmark=(v:THREE.Vector3)=>{const p=v.clone().project(camera);return {x:.5+.5*p.x,y:.5+.5*p.y,z:p.z}}
 return {
  render(gl:THREE.WebGLRenderer,frame:SceneFrame):SceneRenderStats{
   if(disposed)throw Error('花朵场景已释放')
   const st=bloomFrame(frame);uAspect.value=frame.aspect;backlight.value=st.backlight;center.value=st.centerLight
   pMaterial.uniforms.uTime!.value=st.t;pMaterial.uniforms.uOpen!.value=st.openness;pMaterial.uniforms.uFlutter!.value=st.flutter;pMaterial.uniforms.uMotion!.value=st.motion;pMaterial.uniforms.uSeed!.value=st.seed
   ;(pMaterial.uniforms.uPetalColor!.value as THREE.Color).set(st.petalColor)
   petal.geometry=petalGeometries[frame.quality];shadowPetal.geometry=petal.geometry
   const aspect=Math.max(.05,frame.aspect)
   const height=4.30*Math.max(1,.90/aspect)
   const offset=-.78*Math.min(1,Math.max(0,(aspect-.83)/.8))
   const targetY=.58
   camera.left=-height*aspect/2;camera.right=height*aspect/2;camera.top=height/2;camera.bottom=-height/2
   camera.position.set(offset,5.9+targetY,8.6);camera.lookAt(offset,targetY,0)
   camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
   const stamenCount=updateStamens(frame,st)
   const particles=bloomParticles(frame,st)
   for(let i=0;i<particles.length;i++){
    const p=particles[i]!;particlePos.set([p.x,p.y,p.z],i*3);particleSize[i]=p.size;particleAlpha[i]=p.alpha
   }
   pp.needsUpdate=true;ps.needsUpdate=true;pa.needsUpdate=true;particleGeo.setDrawRange(0,particles.length)
   const next=resizeTarget(gl,frame),shadow=getShadow(frame),previous=gl.getRenderTarget(),autoclear=gl.autoClear,alpha=gl.getClearAlpha()
   gl.getClearColor(clearColor)
   try{
    gl.autoClear=false;gl.setClearColor(0x000000,0);gl.setRenderTarget(shadow);gl.clear(true,true,false);gl.render(shadowScene,shadowCamera)
    gl.setRenderTarget(next);gl.clear(true,true,false);gl.render(scene,camera)
    gl.setRenderTarget(previous);gl.render(copyScene,copyCamera)
   }finally{gl.setRenderTarget(previous);gl.setClearColor(clearColor,alpha);gl.autoClear=autoclear}
   const first=particles[0]
   return {points:particles.length,vertices:petal.geometry.attributes.position!.count+stamenCount*(3*stalkGeo.attributes.position!.count+antherGeo.attributes.position!.count),landmarks:{
    heart:landmark(heart.position),anther:landmark(headPos),...(first?{pollen:landmark(new THREE.Vector3(first.x,first.y,first.z))}:{})
   },details:{petals:PETAL_COUNT,stamens:stamenCount,openness:st.openness,edgeFlutter:st.flutter,backlight:st.backlight,pollenCount:particles.length,internalWidth:next.width,internalHeight:next.height,depthTested:true,deformingShadowMap:shadow.width}}
  },
  dispose(){
   if(disposed)return;disposed=true;scene.clear();copyScene.clear();shadowScene.clear();target?.dispose();target=null;shadowTarget?.dispose();shadowTarget=null;shadowDepth.value=null
   for(const g of [...Object.values(petalGeometries),plane,stalkGeo,antherGeo,heartGeo,particleGeo])g.dispose()
   for(const m of [pMaterial,shadowMat,atmo,stalkMat,antherMat,heartMat,pollenMat,copyMat])m.dispose()
   // Instanced meshes own their instanceMatrix/instanceColor GPU attributes;
   // their explicit dispose event releases renderer-side instance buffers.
   stalks.dispose();anthers.dispose();disposeSceneImages(images)
  },
 }
}
export const bloomWithin3DStudy:SceneModule={
 templateId:'bloom-within',params:bloomParams,artStatus:'approved',
 async prepareScene(signal){
  const images=await loadSceneImages(urls,signal)
  try{checkAbort(signal);return prepareFlower(images)}catch(error){disposeSceneImages(images);throw error}
 }
}
