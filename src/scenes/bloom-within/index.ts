import * as THREE from 'three'
import {checkAbort} from '../../renderer/assets'
import {loadSceneImages,disposeSceneImages,type SceneModule,type PreparedScene,type SceneFrame,type SceneRenderStats} from '../../renderer/sceneTypes'
import {bloomParams,bloomFrame,bloomParticles} from './state'
import {petalLayers,PETAL_SOURCE_HEIGHT} from './petalLayers'
import {layerGrid,bloomCamera,layerDeform,projectLayer} from './layerGeometry'

const urls={...Object.fromEntries(petalLayers.map(p=>[p.name,p.url])),background:new URL('../../assets/scenes/bloom-within/negative-space.webp',import.meta.url).href} as Record<string,string>
const sourceH=PETAL_SOURCE_HEIGHT
const backgroundVertex=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
const backgroundFragment=`
varying vec2 vUv;uniform float uAspect;uniform vec3 uView;uniform sampler2D uNegative;
void main(){
 // Dark original-style macro negative space, independently drawn. No
 // whole-flower photograph or frozen original dust in this background.
 vec2 p=(vUv-.5)*vec2(uAspect,1.)*uView.z+uView.xy;
 vec3 c=vec3(.005,.0028,.0047);
 float soft=exp(-pow((p.x-.57)*1.95,2.)-pow((p.y-.55)*2.7,2.));
 c+=vec3(.007,.003,.006)*soft;
 float amber=exp(-pow((p.x-.48)*3.,2.)-pow((p.y-.52)*3.2,2.));
 c+=vec3(.003,.0016,.0009)*amber;
 vec2 uv=vec2(p.x*941./1672.,p.y);
 if(all(greaterThanEqual(uv,vec2(0.)))&&all(lessThanEqual(uv,vec2(1.))))c=texture2D(uNegative,uv).rgb;
 gl_FragColor=vec4(c,1.);
}`
const petalVertex=`
varying vec2 vUv;varying float vTip;
uniform vec4 uRect;
uniform vec2 uRoot;
uniform vec3 uView;
uniform float uAspect,uTime,uOpenness,uFlutter,uMotion,uRing,uPhase,uSeed,uStamen;
void main(){
 vUv=uv;
 vec2 p=uRect.xy+uv*uRect.zw;
 vec2 q=p-uRoot;vec2 original=q;
 // Source art intentionally crops outer petals at its physical edges. Keep
 // those edge vertices pinned so a macro crop or closed pose cannot expose
 // a straight cut edge / letterbox; interior surfaces still deform.
 float pin=smoothstep(0.,.065,p.x)*smoothstep(0.,.065,1672./941.-p.x)*smoothstep(0.,.065,p.y)*smoothstep(0.,.065,1.-p.y);
 float tip=pow(clamp(length(q)/.54,0.,1.),1.65);vTip=tip;
 if(uStamen>.5){
  q.x+=sin(uTime*.72+uPhase+q.y*4.)*.006*tip*uMotion;
  q.y+=sin(uTime*.38+uPhase)*.0028*tip*uMotion;
 }else{
  float bend=(uOpenness-.72)*(.065+.030*(1.-uRing))*tip;
  q+=q*bend;
  // V1.1 rooted, layered wind instead of simply moving camera/frame.
  // Soft knee keeps the maximum authored flutter bounded.
  float strength=uFlutter/(uFlutter+.25)*uMotion;
  float angle=strength*(.064-.018*uRing)*tip*sin(uTime*(.58+.020*uRing)+uPhase+q.y*4.);
  float c=cos(angle),s=sin(angle);
  q=vec2(q.x*c-q.y*s,q.x*s+q.y*c);
  float edge=tip*tip;
  float wave=sin(uTime*.79+uPhase+q.x*9.5-q.y*6.1);
  float cross=sin(uTime*.59+uPhase*.77+q.y*8.3+q.x*4.2);
  q+=vec2(wave*.0185,cross*.014)*strength*edge;
  // Continuous shared wind on the exterior petal/whorl contact belt. The
  // image layers contain narrow hidden overlap guards, not separate whole
  // petals; moving the same visible outer contour oppositely creates a
  // pale duplicate edge. Keep every layer's shared exterior point joined,
  // while independently moving actual interior petals and tips.
  vec2 g=p-vec2(955./941.,1.-535./941.);
  float rootGuard=smoothstep(.265,.43,length(g));
  float phase=uTime*.64+uSeed;
  float sharedBend=(uOpenness-.72)*.08*rootGuard;
  float a=strength*.082*rootGuard*sin(phase+g.x*4.6+g.y*2.3);
  float ca=cos(a),sa=sin(a);
  vec2 shared=vec2(g.x*ca-g.y*sa,g.x*sa+g.y*ca)-g+g*sharedBend;
  shared+=strength*rootGuard*vec2(.014*sin(phase*.91+g.x*5.8-g.y*4.),.017*sin(phase*.80-g.y*5.7+g.x*3.3+1.2));
  float belt=length((p-vec2(.996,.52))/vec2(.77,.62));
  float independent=1.-smoothstep(.48,.82,belt);
  q=original+mix(shared,q-original,independent);
 }
 q=mix(original,q,pin);
 vec2 clip=(uRoot+q-uView.xy)*2./vec2(uAspect*uView.z,uView.z);
 gl_Position=vec4(clip,0.,1.);
}`
const petalFragment=`
varying vec2 vUv;varying float vTip;
uniform sampler2D uArt;uniform vec3 uTint;
uniform float uBacklight,uStamen,uCenterLight;
void main(){
 vec4 a=texture2D(uArt,vUv);
 if(a.a<.001)discard;
 vec3 col=a.rgb;
 float l=dot(col,vec3(.2126,.7152,.0722));
 float translucence=smoothstep(.12,.72,l)*(.35+.65*vTip);
 if(uStamen>.5){col*=1.+.11*(uCenterLight-1.);}
 else{
  // Preserve approved photo-real fiber/subsurface shading exactly at
  // neutral parameters. Warm high features alter the existing lit edge
  // rather than adding white flashes or recoloring the full screen.
  col*=mix(vec3(1.),uTint,.67);
  float lit=uBacklight-.66;
  col+=vec3(.23,.122,.063)*lit*translucence;
  col*=1.+lit*.10*(.35+.65*vTip);
 }
 gl_FragColor=vec4(max(col,vec3(0.)),a.a);
}`
const dustVertex=`
attribute float aSize,aOpacity;
varying float vAlpha;
uniform vec3 uView;uniform float uAspect,uPixels;
void main(){
 float perspective=1.+position.z*.08;
 vec2 clip=(position.xy-uView.xy)*2./vec2(uAspect*uView.z,uView.z);
 gl_Position=vec4(clip,0.,1.);gl_PointSize=clamp(aSize*uPixels*3.6*perspective,1.,16.);
 vAlpha=aOpacity;
}`
const dustFragment=`
varying float vAlpha;
void main(){
 float r=length(gl_PointCoord-.5)*2.;
 float alpha=(exp(-r*r*17.)+.16*exp(-r*r*4.8))*(1.-smoothstep(.78,1.,r))*vAlpha;
 gl_FragColor=vec4(vec3(.96,.68,.34),alpha);
}`
function makeDust(material:THREE.ShaderMaterial,order:number){
 const geo=new THREE.BufferGeometry()
 const pos=new Float32Array(148*3),size=new Float32Array(148),alpha=new Float32Array(148)
 const p=new THREE.BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage),s=new THREE.BufferAttribute(size,1).setUsage(THREE.DynamicDrawUsage),a=new THREE.BufferAttribute(alpha,1).setUsage(THREE.DynamicDrawUsage)
 geo.setAttribute('position',p);geo.setAttribute('aSize',s);geo.setAttribute('aOpacity',a);geo.setDrawRange(0,0)
 const mesh=new THREE.Points(geo,material);mesh.frustumCulled=false;mesh.renderOrder=order
 return {geo,p,s,a,pos,size,alpha,mesh}
}
function prepareLayers(images:Awaited<ReturnType<typeof loadSceneImages<typeof urls>>>):PreparedScene{
 const scene=new THREE.Scene(),camera=new THREE.Camera()
 const view={value:new THREE.Vector3(.888,.5,1)},aspect={value:16/9},time={value:0},openness={value:.72},flutter={value:.27},motion={value:1},backlight={value:.66},center={value:1},tint={value:new THREE.Color(1,1,1)},seed={value:0}
 const bgGeo=new THREE.PlaneGeometry(2,2)
 const bgMat=new THREE.ShaderMaterial({vertexShader:backgroundVertex,fragmentShader:backgroundFragment,uniforms:{uView:view,uAspect:aspect,uNegative:{value:images.background?.texture}},depthTest:false,depthWrite:false,blending:THREE.NoBlending,toneMapped:false})
 const bg=new THREE.Mesh(bgGeo,bgMat);bg.frustumCulled=false;bg.renderOrder=-10;scene.add(bg)
 const layers=petalLayers.map((l,i)=>{
  const image=images[l.name];if(!image)throw Error('缺少分层花瓣 '+l.name)
  image.texture.generateMipmaps=true;image.texture.minFilter=THREE.LinearMipmapLinearFilter;image.texture.needsUpdate=true
  const geometries={high:layerGrid(l,'high'),balanced:layerGrid(l,'balanced'),low:layerGrid(l,'low')}
  const phase={value:0}
  const mat=new THREE.ShaderMaterial({vertexShader:petalVertex,fragmentShader:petalFragment,uniforms:{
   uArt:{value:image.texture},uRect:{value:new THREE.Vector4(l.left/sourceH,1-(l.top+l.height)/sourceH,l.width/sourceH,l.height/sourceH)},
   uRoot:{value:new THREE.Vector2(l.rootX/sourceH,1-l.rootY/sourceH)},uView:view,uAspect:aspect,uTime:time,
   uOpenness:openness,uFlutter:flutter,uMotion:motion,uRing:{value:l.ring/8},uPhase:phase,uSeed:seed,uStamen:{value:l.name==='gold-stamens'?1:0},
   uBacklight:backlight,uCenterLight:center,uTint:tint,
  },transparent:true,depthTest:false,depthWrite:false,side:THREE.DoubleSide,blending:THREE.NormalBlending,toneMapped:false})
  const mesh=new THREE.Mesh(geometries.high,mat);mesh.frustumCulled=false;mesh.renderOrder=i+1;scene.add(mesh)
  return {l,mesh,mat,phase,geometries}
 })
 const dustMaterial=new THREE.ShaderMaterial({vertexShader:dustVertex,fragmentShader:dustFragment,uniforms:{uView:view,uAspect:aspect,uPixels:{value:540}},depthTest:false,depthWrite:false,transparent:true,blending:THREE.NormalBlending,toneMapped:false})
 const backDust=makeDust(dustMaterial,-1),frontDust=makeDust(dustMaterial,petalLayers.length+2)
 scene.add(backDust.mesh,frontDust.mesh)
 const baseTint=new THREE.Color(bloomParams.petalColor.default),tempTint=new THREE.Color()
 let disposed=false
 return {
  render(gl:THREE.WebGLRenderer,frame:SceneFrame):SceneRenderStats{
   if(disposed)throw Error('花瓣场景已释放')
   const st=bloomFrame(frame),cam=bloomCamera(frame.aspect)
   aspect.value=cam.aspect;view.value.set(cam.cx,cam.cy,cam.scale)
   time.value=st.t;seed.value=st.seed;openness.value=st.openness;flutter.value=st.flutter;motion.value=st.motion;backlight.value=st.backlight;center.value=st.centerLight
   tempTint.set(st.petalColor)
   tint.value.setRGB(Math.max(.24,Math.min(2.1,tempTint.r/Math.max(.001,baseTint.r))),Math.max(.24,Math.min(2.1,tempTint.g/Math.max(.001,baseTint.g))),Math.max(.24,Math.min(2.1,tempTint.b/Math.max(.001,baseTint.b))))
   let vertices=4
   layers.forEach((p,i)=>{p.mesh.geometry=p.geometries[frame.quality];p.phase.value=i*2.399963+st.seed;vertices+=p.mesh.geometry.attributes.position!.count})
   const particles=bloomParticles(frame,st);let front=0,back=0
   let particleLandmark:ReturnType<typeof projectLayer>|undefined
   for(const p of particles){
    // Seeded samples live at independent world x/y/z; z chooses foreground
    // or rear dust plane and changes projected point size. Rear points are
    // truly occluded by individually transparent petal meshes.
    const x=.78+p.x*.17,y=.22+p.y*.205,z=p.z
    const isFront=z>2.3,d=isFront?frontDust:backDust,i=isFront?front++:back++
    d.pos.set([x,y,z],i*3);d.size[i]=p.size;d.alpha[i]=p.alpha*(isFront?.66:1)
    if(!particleLandmark)particleLandmark=projectLayer(x,y,cam)
   }
   for(const [d,n] of [[backDust,back],[frontDust,front]] as const){d.p.needsUpdate=true;d.s.needsUpdate=true;d.a.needsUpdate=true;d.geo.setDrawRange(0,n)}
   dustMaterial.uniforms.uPixels!.value=frame.pixelHeight
   const auto=gl.autoClear
   try{gl.autoClear=false;gl.render(scene,camera)}finally{gl.autoClear=auto}
   const sample=petalLayers[5]!,tip=layerDeform(sample,sample.left+sample.width*.5,sample.top,st,5)
   const gold=petalLayers[15]!,goldTip=layerDeform(gold,gold.left+gold.width*.4,gold.top+gold.height*.15,st,15)
   return {points:particles.length,vertices,landmarks:{
    heart:projectLayer(955/sourceH,1-500/sourceH,cam),
    petalMeshTip:projectLayer(tip.x,tip.y,cam),
    heartMeshTip:projectLayer(goldTip.x,goldTip.y,cam),
    ...(particleLandmark?{pollen:particleLandmark}:{})
   },details:{independentPetalSurfaces:petalLayers.length-1,independentStamenCluster:true,openness:st.openness,edgeFlutter:st.flutter,backlight:st.backlight,pollenCount:particles.length,foregroundDust:front,backgroundDust:back,photoLayers:true}}
  },
  dispose(){
   if(disposed)return;disposed=true;scene.clear();bgGeo.dispose();bgMat.dispose()
   for(const p of layers){for(const g of Object.values(p.geometries))g.dispose();p.mat.dispose()}
   backDust.geo.dispose();frontDust.geo.dispose();dustMaterial.dispose();disposeSceneImages(images)
  },
 }
}
export const bloomWithinScene:SceneModule={
 templateId:'bloom-within',params:bloomParams,artStatus:'approved',
 async prepareScene(signal){
  const images=await loadSceneImages(urls,signal)
  try{checkAbort(signal);return prepareLayers(images)}catch(error){disposeSceneImages(images);throw error}
 }
}
