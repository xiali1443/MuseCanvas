import * as THREE from 'three'
import {disposeSceneImages,loadSceneImages,type SceneFrame,type SceneModule,type PreparedScene,type SceneRenderStats} from '../../renderer/sceneTypes'
import {checkAbort} from '../../renderer/assets'
import {afterglowParams,roadFrame,cirrusSolarExclusion,CIRRUS_SUN_MASK,ROAD_EYE,ROAD_FOCAL,ROAD_HALF_WIDTH,ROAD_HORIZON,projectRoad} from './state'

const urls={
 valley:new URL('../../assets/scenes/afterglow-highway/valley.webp',import.meta.url).href,
 asphalt:new URL('../../assets/scenes/afterglow-highway/asphalt.webp',import.meta.url).href,
 cirrus:new URL('../../assets/scenes/afterglow-highway/cirrus.webp',import.meta.url).href,
} as const
const quadVertex=`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
const screenFragment=`
varying vec2 vUv;
uniform sampler2D uValley,uCirrus;
uniform float uAspect,uCloud,uGlow,uSeed,uCloudAmount,uCloudSolarExclusion;
uniform vec3 uTint;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
void main(){
 vec2 p=vec2((vUv.x-.5)*uAspect,vUv.y);
 vec2 uv=vec2(.5+p.x*941./1672.,vUv.y);
 vec3 c=texture2D(uValley,clamp(uv,0.,1.)).rgb;
 if(vUv.y>1.-340./941.){
  float pin=smoothstep(0.,.12,uv.x)*(1.-smoothstep(.88,1.,uv.x));
  float dx=uCloud*(vUv.y>.76?1.:.53)*pin;
  vec2 cuv=vec2(uv.x+dx*941./1672.,1.-(1.-vUv.y)*941./340.);
  if(cuv.x>=0.&&cuv.x<=1.){
   vec4 layer=texture2D(uCirrus,cuv);
   if(uCloudSolarExclusion>0.){
    // Map translated source coordinates back to the fixed original valley,
    // excluding the captured solar cap; the real stationary sun is untouched.
    vec2 sourceSun=vec2((cuv.x-.5)*1672./941.,1.-(1.-cuv.y)*340./941.-.547);
    float keep=smoothstep(${CIRRUS_SUN_MASK.inner.toFixed(3)},${CIRRUS_SUN_MASK.outer.toFixed(3)},length(sourceSun));
    layer.a*=mix(1.,keep,uCloudSolarExclusion);
   }
   c=mix(c,layer.rgb,layer.a);
  }
 }
 vec2 sun=p-vec2(0.,.547);
 float halo=exp(-dot(sun,sun)*25.)*smoothstep(.395,.50,p.y);
 c+=uTint*halo*uGlow*.055;
 // Real moving independent cirrus fields on top of the stationary clouds.
 // They are constrained to the open sky, never parallax the mountain horizon.
 vec2 cloudUV=vec2((p.x+uCloud)*3.8,p.y*92.);
 float n=.67*noise(cloudUV+vec2(uSeed,1.7))+.33*noise(cloudUV*vec2(2.3,1.4)+2.);
 float band=exp(-pow((p.y-.742)/.017,2.))*0.6+exp(-pow((p.y-.831)/.025,2.))*0.36;
 float wisps=smoothstep(.52,.83,n)*band*uCloudAmount*.16;
 c=mix(c,c*.66+vec3(.018,.009,.014),wisps);
 gl_FragColor=vec4(c,1.);
}`
const roadVertex=`
varying vec3 vWorld;
uniform float uAspect;
void main(){
 vWorld=position;
 float z=position.z;
 gl_Position=vec4(2.*${ROAD_FOCAL.toFixed(3)}*position.x/uAspect, (2.*${ROAD_HORIZON.toFixed(3)}-1.)*z+2.*${ROAD_FOCAL.toFixed(3)}*(position.y-${ROAD_EYE.toFixed(3)}),z-.13,z);
}`
const roadFragment=`
varying vec3 vWorld;
uniform sampler2D uAsphalt,uValley;
uniform float uTravel,uReflection,uGlow,uAspect,uCarX,uCarZ,uCarPulse,uSeed;
uniform vec3 uTint;
float stripe(float x,float w){float fw=max(fwidth(x),.0005);return 1.-smoothstep(w-fw,w+fw,abs(x));}
void main(){
 float x=vWorld.x,z=vWorld.z;
 vec2 uv=vec2(x,z+uTravel);
 vec3 a=texture2D(uAsphalt,uv/1.05+uSeed).rgb;
 vec3 b=texture2D(uAsphalt,vec2(uv.x*.69+uv.y*.23,uv.y*.69-uv.x*.23)/2.25).rgb;
 float aggregate=clamp(a.r*.84+b.r*.16,0.,1.);
 float facets=clamp(a.g*.78+b.g*.22,0.,1.);
 float shoulders=smoothstep(4.14,4.59,abs(x));
 float macroVariation=.76+.36*b.b;
 vec3 base=vec3(.042,.024,.026)*(.49+aggregate*.93)*macroVariation;
 base*=1.-.23*shoulders;
 // Low-angle reflected sun forms two broad glowing tracks. Actual
 // image-derived material facets and pits advect under the fixed camera.
 float reflection=.59*exp(-pow((x-.64)/.94,2.))+.59*exp(-pow((x+.64)/.94,2.))+.18*exp(-pow(x/2.9,2.));
 reflection*=.86+.14*exp(-z*.040);
 float streak=.70+.30*b.g;
 float farSoft=1.-.24*exp(-z*.021);
 vec3 reflected=uTint*reflection*uReflection*(.095+1.40*pow(facets,1.46))*farSoft*streak;
 base+=reflected*.99+uTint*.008*uGlow;
 float markWidth=.083;
 float lane=stripe(x,markWidth);
 float phase=mod(z+uTravel+1.,8.8);
 float fw=max(fwidth(z),.006);
 float dash=smoothstep(3.25-fw,3.25+fw,phase)*(1.-smoothstep(5.85-fw,5.85+fw,phase));
 // Distance filtering for dense stripes. Do not shimmer between pixels.
 dash=mix(dash,2.6/8.8,smoothstep(1.1,3.4,fw));
 float edge=stripe(abs(x)-4.32,.047);
 float worn=clamp(aggregate*.87+.25,.12,.94);
 float marking=max(edge,lane*dash)*worn;
 vec3 paint=vec3(.58,.36,.25)*( .72+.35*aggregate)+uTint*.16*uReflection;
 base=mix(base,paint,marking*.87);
 // Tail lights reflected on the road in the lane ahead, not flashing overlays.
 float taillines=exp(-pow((x-(uCarX-.62))/.17,2.))+exp(-pow((x-(uCarX+.62))/.17,2.));
 float carRef=taillines*exp(-pow((z-uCarZ+4.)/8.,2.))*(1.-smoothstep(uCarZ-1.,uCarZ+1.,z));
 base+=vec3(.48,.027,.009)*carRef*uReflection*uCarPulse*.2;
 vec2 plateUv=vec2(.5+x*${ROAD_FOCAL.toFixed(3)}/z*941./1672.,${ROAD_HORIZON.toFixed(3)}-${(ROAD_EYE*ROAD_FOCAL).toFixed(4)}/z);
 vec3 haze=texture2D(uValley,clamp(plateUv,0.,1.)).rgb;
 float aerial=1.-exp(-z*.0043);
 base=mix(base,haze,aerial*.88);
 float nearFar=smoothstep(900.,1650.,z);
 base=mix(base,haze,nearFar);
 gl_FragColor=vec4(base,1.);
}`
const fixtureVertex=`
attribute vec3 aColor;attribute float aAlpha;
varying vec3 vColor;varying float vDepth,vAlpha;
uniform float uAspect;
void main(){
 vColor=aColor;vDepth=position.z;vAlpha=aAlpha;float z=max(.01,position.z);
 gl_Position=vec4(2.*${ROAD_FOCAL.toFixed(3)}*position.x/uAspect,(2.*${ROAD_HORIZON.toFixed(3)}-1.)*z+2.*${ROAD_FOCAL.toFixed(3)}*(position.y-${ROAD_EYE.toFixed(3)}),z-.13,z);
}`
const fixtureFragment=`
varying vec3 vColor;varying float vDepth,vAlpha;
uniform sampler2D uValley;
uniform float uAspect;
void main(){
 vec3 haze=vec3(.065,.036,.033);
 vec3 col=mix(vColor,haze,1.-exp(-vDepth*.0016));
 gl_FragColor=vec4(col,vAlpha);
}`

type V=[number,number,number]
const color=(hex:string)=>new THREE.Color(hex).toArray() as V
const P=(x:number,y:number,z:number):V=>[x,y,z]
const colors={
 pole:color('#251D1E'),poleside:color('#41302B'),arm:color('#322421'),insulator:color('#745047'),
 reflector:color('#68574A'),reflectLit:color('#F6D4A8'),black:color('#2C2425'),
 car:color('#462E28'),carShadow:color('#201A1E'),glass:color('#493136'),trim:color('#A45B42'),
 lamp:color('#FF5A30'),lampEdge:color('#C32B17'),plate:color('#BA8D72'),
}
function fixtureBuilder(){
 const points:number[]=[],rgb:number[]=[],opacity:number[]=[]
 const tri=(a:V,b:V,c:V,col:V,al=[1,1,1])=>{points.push(...a,...b,...c);rgb.push(...col,...col,...col);opacity.push(...al)}
 const quad=(a:V,b:V,c:V,d:V,col:V,al=[1,1,1,1])=>{tri(a,b,c,col,[al[0]!,al[1]!,al[2]!]);tri(a,c,d,col,[al[0]!,al[2]!,al[3]!])}
 const box=(x:number,y:number,z:number,w:number,h:number,d:number,col:V,side=col)=>{
  const x0=x-w/2,x1=x+w/2,y0=y,y1=y+h,z0=z-d/2,z1=z+d/2;
  quad(P(x0,y0,z0),P(x1,y0,z0),P(x1,y1,z0),P(x0,y1,z0),col)
  quad(P(x0,y1,z0),P(x1,y1,z0),P(x1,y1,z1),P(x0,y1,z1),side)
  quad(P(x0,y0,z0),P(x0,y1,z0),P(x0,y1,z1),P(x0,y0,z1),side)
  quad(P(x1,y0,z0),P(x1,y0,z1),P(x1,y1,z1),P(x1,y1,z0),side)
 }
 return {points,rgb,opacity,quad,box,tri}
}
function buildFixtures(s:ReturnType<typeof roadFrame>,quality:SceneFrame['quality'],pixelHeight:number){
 const b=fixtureBuilder()
 if(quality!=='low'){
  const poles=s.markers.filter(p=>p.kind==='pole'&&p.z>2).sort((a,b)=>b.z-a.z)
  for(let k=0;k<poles.length-1;k++){
   const a=poles[k]!,c=poles[k+1]!
   if(Math.abs(a.z-c.z)>95)continue
   for(const dx of [-.43,.43]){
    for(let j=0;j<9;j++){
     const p=(j/9),q=(j+1)/9
     const x0=a.x+(c.x-a.x)*p+dx,x1=a.x+(c.x-a.x)*q+dx
     const y0=a.height+(c.height-a.height)*p-.13-.39*Math.sin(p*Math.PI),y1=a.height+(c.height-a.height)*q-.13-.39*Math.sin(q*Math.PI)
     const z0=a.z+(c.z-a.z)*p,z1=a.z+(c.z-a.z)*q
     // Feather world-space cable width by projected pixel size, rather
     // than binary subpixel raster coverage. Distance fading avoids dotted
     // aliasing on mountain silhouettes during forward motion.
     const e0=z0/(ROAD_FOCAL*Math.max(1,pixelHeight))*1.05,e1=z1/(ROAD_FOCAL*Math.max(1,pixelHeight))*1.05
     const c0=e0*.26,c1=e1*.26
     const fades=(z:number)=>.58*Math.max(0,Math.min(1,1-(z-35)/95))
     const a0=fades(z0),a1=fades(z1)
     if(a0+a1<.015)continue
     b.quad(P(x0-e0,y0,z0),P(x0-c0,y0,z0),P(x1-c1,y1,z1),P(x1-e1,y1,z1),colors.arm,[0,a0,a1,0])
     b.quad(P(x0-c0,y0,z0),P(x0+c0,y0,z0),P(x1+c1,y1,z1),P(x1-c1,y1,z1),colors.arm,[a0,a0,a1,a1])
     b.quad(P(x0+c0,y0,z0),P(x0+e0,y0,z0),P(x1+e1,y1,z1),P(x1+c1,y1,z1),colors.arm,[a0,0,0,a1])
    }
   }
  }
 }
 const objects=[...s.markers.map(r=>({z:r.z,kind:r.kind as 'pole'|'reflector'|'car',x:r.x,height:r.height,phase:r.phase})),{kind:'car' as const,x:s.carX,z:s.carZ,height:0,phase:0}].sort((a,b)=>b.z-a.z)
 for(const r of objects){
  const {x,z,height:h}=r
  if(z<1.6)continue
  if(r.kind==='pole'){
   // World-scale taper/silhouette, insulators, crossbars. No image billboard.
   b.box(x,0,z,.091,h,.09,colors.pole,colors.poleside)
   b.box(x,h-.22,z,1.09,.062,.08,colors.arm,colors.poleside)
   for(const xx of [-.43,.43]){b.box(x+xx,h-.16,z,.065,.08,.068,colors.insulator);if(quality!=='low')b.box(x+xx,h-.081,z,.082,.026,.079,colors.insulator)}
   b.box(x,h-.38,z,.21,.05,.06,colors.arm)
  }else if(r.kind==='reflector'){
   b.box(x,0,z,.075,h,.075,colors.reflector,colors.black)
   b.box(x,h-.15,z-.04,.084,.13,.02,colors.black)
   b.box(x,h-.09,z-.057,.066,.058,.012,colors.reflectLit)
  }else{
   // Small real car body + cabin silhouette. Its relative position is steady
   // while the road geometry / roadside passes beneath both vehicles.
   b.box(x,.28,z,1.78,.66,1.56,colors.car,colors.trim)
   const a=P(x-.74,.92,z-.35),c=P(x+.74,.92,z-.35),d=P(x+.55,1.39,z+.02),e=P(x-.55,1.39,z+.02)
   b.quad(a,c,d,e,colors.carShadow)
   b.quad(P(x-.57,1.01,z-.36),P(x+.57,1.01,z-.36),P(x+.43,1.31,z-.04),P(x-.43,1.31,z-.04),colors.glass)
   b.quad(e,d,P(x+.50,1.39,z+.8),P(x-.50,1.39,z+.8),colors.trim)
   b.box(x,.20,z-.61,1.70,.15,.21,colors.carShadow)
   for(const dx of [-.64,.64]){
    b.box(x+dx,.57,z-.815,.40,.16,.08,colors.lampEdge)
    const lamp=colors.lamp.map(c=>c*s.carPulse) as V
    b.box(x+dx,.60,z-.859,.28,.075,.018,lamp)
    b.box(x+dx,.06,z-.28,.23,.32,.64,colors.black)
   }
   b.box(x,.42,z-.826,.32,.12,.014,colors.plate)
  }
 }
 return b
}
const shader=(vertexShader:string,fragmentShader:string,uniforms:THREE.ShaderMaterialParameters['uniforms'])=>new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms,depthWrite:false,depthTest:false,side:THREE.DoubleSide,blending:THREE.NoBlending,toneMapped:false})
function mesh(geometry:THREE.BufferGeometry,material:THREE.Material,order:number){const m=new THREE.Mesh(geometry,material);m.frustumCulled=false;m.renderOrder=order;return m}
function makeScene(images:Awaited<ReturnType<typeof loadSceneImages<typeof urls>>>):PreparedScene{
 const tex=images.asphalt.texture
 tex.colorSpace=THREE.NoColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true
 const aspect={value:16/9},glow={value:0},tint={value:new THREE.Color(afterglowParams.sunTint.default)},seed={value:0}
 const sky=shader(quadVertex,screenFragment,{uValley:{value:images.valley.texture},uCirrus:{value:images.cirrus.texture},uAspect:aspect,uCloud:{value:0},uGlow:glow,uTint:tint,uSeed:seed,uCloudAmount:{value:.8},uCloudSolarExclusion:{value:0}})
 const road=shader(roadVertex,roadFragment,{uAsphalt:{value:tex},uValley:{value:images.valley.texture},uAspect:aspect,uTravel:{value:0},uReflection:{value:0},uGlow:glow,uTint:tint,uCarX:{value:0},uCarZ:{value:80},uCarPulse:{value:1},uSeed:seed})
 const props=shader(fixtureVertex,fixtureFragment,{uValley:{value:images.valley.texture},uAspect:aspect});props.transparent=true;props.blending=THREE.NormalBlending
 const skyGeo=new THREE.PlaneGeometry(2,2)
 const roadGeo=new THREE.BufferGeometry()
 const x=ROAD_HALF_WIDTH
 roadGeo.setAttribute('position',new THREE.Float32BufferAttribute([-x,0,.15,x,0,.15,x,0,1800,-x,0,1800],3))
 roadGeo.setIndex([0,1,2,0,2,3])
 const fGeo=new THREE.BufferGeometry()
 const cap=18000
 const pos=new Float32Array(cap*3),rgb=new Float32Array(cap*3),opacity=new Float32Array(cap)
 const posAttr=new THREE.BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage),colAttr=new THREE.BufferAttribute(rgb,3).setUsage(THREE.DynamicDrawUsage),alphaAttr=new THREE.BufferAttribute(opacity,1).setUsage(THREE.DynamicDrawUsage)
 fGeo.setAttribute('position',posAttr);fGeo.setAttribute('aColor',colAttr);fGeo.setAttribute('aAlpha',alphaAttr);fGeo.setDrawRange(0,0)
 const scene=new THREE.Scene(),camera=new THREE.Camera()
 scene.add(mesh(skyGeo,sky,0),mesh(roadGeo,road,1),mesh(fGeo,props,2))
 let disposed=false
 return {
  render(gl:THREE.WebGLRenderer,frame:SceneFrame):SceneRenderStats{
   if(disposed)throw Error('公路场景已释放')
   const state=roadFrame(frame)
   aspect.value=frame.aspect;glow.value=state.glow;tint.value.set(state.sunTint)
   seed.value=(Math.floor(frame.seed)>>>0)%313*.014
   sky.uniforms.uCloud!.value=state.drift
   sky.uniforms.uCloudSolarExclusion!.value=cirrusSolarExclusion(frame)
   sky.uniforms.uCloudAmount!.value=.35+.65*Math.min(1,Math.abs(state.drift)+.3)
   road.uniforms.uTravel!.value=state.travel;road.uniforms.uReflection!.value=state.reflection
   road.uniforms.uCarX!.value=state.carX;road.uniforms.uCarZ!.value=state.carZ;road.uniforms.uCarPulse!.value=state.carPulse
   const b=buildFixtures(state,frame.quality,frame.pixelHeight),count=b.points.length/3
   if(count>cap)throw Error('道路参照物超出缓冲区上限')
   pos.set(b.points,0);rgb.set(b.rgb,0);opacity.set(b.opacity,0);posAttr.needsUpdate=true;colAttr.needsUpdate=true;alphaAttr.needsUpdate=true;fGeo.setDrawRange(0,count)
   const auto=gl.autoClear
   try{gl.autoClear=false;gl.render(scene,camera)}finally{gl.autoClear=auto}
   const nearest=state.markers.filter(p=>p.kind==='pole'&&p.z>7).sort((a,b)=>a.z-b.z)[0]
   return {points:0,vertices:8+count,landmarks:{
    sun:{x:.5,y:.547,z:0},
    car:projectRoad(state.carX,.8,state.carZ,frame.aspect),
    dash:projectRoad(0,0,state.dashZ,frame.aspect),
    ...(nearest?{roadsidePole:projectRoad(nearest.x,nearest.height,nearest.z,frame.aspect)}:{})
   },details:{roadTravelM:state.travel,roadReflection:state.reflection,cloudOffset:state.drift,referenceObjects:state.markers.length,geometryRoad:true}}
  },
  dispose(){if(disposed)return;disposed=true;scene.clear();for(const g of [skyGeo,roadGeo,fGeo])g.dispose();for(const m of [sky,road,props])m.dispose();disposeSceneImages(images)}
 }
}
export const afterglowHighwayScene:SceneModule={
 templateId:'afterglow-highway',params:afterglowParams,artStatus:'approved',
 async prepareScene(signal){
  const images=await loadSceneImages(urls,signal)
  try{checkAbort(signal);return makeScene(images)}catch(error){disposeSceneImages(images);throw error}
 }
}
