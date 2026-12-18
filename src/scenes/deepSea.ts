import * as THREE from 'three'
import type {AudioFeatures,MotionMode,ParamValue,RenderQuality} from '../contracts/types'
import {colorParam,numberParam} from '../renderer/math'
import type {RenderImage} from '../renderer/assets'
import {WhaleGeometry,type WhaleMotion} from './whaleGeometry'
export interface DeepSeaFrame{
 timeSec:number;seed:number;params:Readonly<Record<string,ParamValue>>;audio:AudioFeatures;
 aspect:number;pixelHeight:number;quality:RenderQuality;motion:MotionMode
}
const quadV=`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`
const bgF=`varying vec2 vUV;uniform sampler2D uTexture;uniform vec2 uFit,uOffset;uniform vec3 uWaterColor,uDefaultWater;
void main(){vec2 p=(vUV-.5)*uFit+.5+uOffset;vec3 src=texture2D(uTexture,p).rgb;vec3 tint=clamp(uWaterColor/max(uDefaultWater,vec3(.005)),vec3(.25),vec3(3.));gl_FragColor=vec4(src*mix(vec3(1.),tint,.32),1.);}`
const whaleV=`varying vec2 vUV;void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
const whaleF=`varying vec2 vUV;uniform sampler2D uTexture;
uniform vec3 uWhaleColor,uDefaultWhale;uniform float uTime,uLight,uMotion,uEnergy;
void main(){
 vec4 pic=texture2D(uTexture,vUV);if(pic.a<.003)discard;
 float alpha=pic.a*smoothstep(.025,.24,pic.a);
 vec3 tint=clamp(uWhaleColor/max(uDefaultWhale,vec3(.008)),vec3(.25),vec3(3.));
 vec3 c=pic.rgb*mix(vec3(1.),tint,.30);
 // Project moving caustic filaments on the isolated subject mesh; no full-screen flash.
 float t=uTime*uMotion*.29;
 float lineA=abs(sin(vUV.x*35.+sin(vUV.y*25.+t)*1.35+t*.68));
 float lineB=abs(sin(vUV.y*41.+sin(vUV.x*24.-t)*1.60-t*.61));
 float caust=pow(max(0.,1.-min(lineA,lineB)),8.)*smoothstep(.17,.72,vUV.y);
 float local=.17*uLight*caust*(.83+.17*uEnergy);
 c=c*(1.+local)+vec3(.018,.042,.048)*local;
 float edge=(1.-smoothstep(.24,.86,pic.a))*.35;
 c=mix(c,vec3(dot(c,vec3(.23,.61,.16)))*vec3(.73,.92,.98),edge);
 gl_FragColor=vec4(c,alpha);
}`
const lightF=`varying vec2 vUV;uniform float uTime,uMotion,uStrength,uEnergy,uAspect,uCanyon;uniform vec2 uSource,uAxis,uFit,uOffset;
void main(){vec2 p=(vUV-uSource)*vec2(uAspect,1.);
 float t=uTime*uMotion*.12;vec2 axis=normalize(uAxis+vec2(.025*sin(t),0.));
 float along=dot(p,axis);float lateral=dot(p,vec2(-axis.y,axis.x));
 // Continuous volumetric-inspired Gaussian shafts diverge with distance
 // and dissipate smoothly into murky water instead of producing flat lobes.
 float angle=lateral/(.15+max(along,0.));
 float shafts=.52*exp(-pow((angle+.20+.018*sin(t))/.115,2.))
   +.46*exp(-pow((angle-.025+.023*cos(t*.76))/.095,2.))
   +.24*exp(-pow((angle-.23+.026*sin(t*.69+1.))/.15,2.));
 float scatter=.82+.18*sin(along*9.0+angle*3.0+t);
 float fade=smoothstep(-.09,.075,along)*exp(-max(0.,along)*2.75);
 float alpha=uStrength*(.080+.014*uEnergy)*shafts*fade*scatter;
 vec3 base=vec3(.32,.58,.69);
 // Quiet living light on two scene-attached coral colonies, sampled in source UV.
 vec2 sourceUV=(vUV-.5)*uFit+.5+uOffset;
 vec2 left=(sourceUV-vec2(.066,.165))*vec2(1.6,1.);
 vec2 right=(sourceUV-vec2(.958,.43))*vec2(1.6,1.);
 float g1=exp(-dot(left,left)*420.)*(.70+.30*sin(t*2.2));
 float g2=exp(-dot(right,right)*560.)*(.75+.25*sin(t*1.75+2.));
 float coral=uCanyon*(g1+g2)*(.024+.007*uEnergy)*uStrength;
 base=mix(base,vec3(.78,.53,.22),coral/max(.0001,alpha+coral));
 gl_FragColor=vec4(base,alpha+coral);
}`
const pointsV=`
attribute float aId;uniform float uTime,uSeed,uAspect,uHeight,uDensity,uMotion,uHigh,uKind,uCanyon;
varying float vAlpha;varying float vFacing;
float hash(float x){return fract(sin(x*127.1+12.8)*43758.5453);}
void main(){
 float id=aId+uSeed;float phase=hash(id*1.8)*6.283;float z=.35+.65*hash(id*8.2);float t=uTime*uMotion;
 vec2 p;float size;
 if(uKind<.5){
  vec2 base=vec2(hash(id*2.1),hash(id*7.8));
  p=fract(base+vec2(.017*sin(phase+t*.15),t*.005*z+.035*cos(t*.12+phase)));
  vAlpha=(.22+.28*z)*(.85+.15*sin(t*.32+phase))*(1.+.12*uHigh);
  size=(1.5+3.8*z*z)*uHeight/720.;
 }else{
  // A true separate school of distant fish along a coherent curved path.
  float g=step(.52,hash(id*13.1));float spread=hash(id*2.5);float ang=hash(id*5.3)*6.283;
  vec2 center=mix(vec2(.67,.27),vec2(.24,.64),g);
  center=mix(center,mix(vec2(.62,.42),vec2(.32,.55),g),uCanyon);
  vec2 off=vec2(cos(ang)*.18*spread,sin(ang)*.075*spread);
  p=center+off+vec2(.038*sin(t*.11+g*2.+spread),.009*sin(t*.9+phase));
  vAlpha=(.14+.33*z)*(1.+.10*uHigh);size=(11.+8.*z)*uHeight/720.*min(1.,uAspect/.92);
 }
 vec2 ed=min(p,1.-p);vAlpha*=smoothstep(0.,.075,min(ed.x,ed.y));
 vFacing=phase;gl_Position=vec4(p*2.-1.,0.,1.);
 gl_PointSize=clamp(size,1.0,18.0);
}`
const pointsF=`uniform float uKind;varying float vAlpha;varying float vFacing;
void main(){vec2 p=gl_PointCoord-.5;float a;
 if(uKind<.5){float d=length(p)*2.;a=exp(-d*d*9.)*(1.-smoothstep(.6,1.,d));}
 else {
 float r=.24*sin(vFacing),cs=cos(r),sn=sin(r);vec2 q=mat2(cs,-sn,sn,cs)*p;
 // Silhouette with fusiform body, narrow peduncle and widening fluke.
 float body=1.-smoothstep(.79,1.,length((q-vec2(.064,0.))*vec2(3.0,8.1)));
 float tailSpan=.034+.24*clamp((-q.x-.19)/.27,0.,1.);
 float tail=(1.-smoothstep(-.018,.036,abs(q.y)-tailSpan))*smoothstep(-.49,-.40,q.x)*(1.-smoothstep(-.21,-.12,q.x));
 a=max(body,tail*.77);}
 vec3 col=mix(vec3(.30,.51,.63),vec3(.48,.69,.73),.5+.35*sin(vFacing));
 gl_FragColor=vec4(col,vAlpha*a);
}`
function pointGeom(count:number){
 const g=new THREE.BufferGeometry(),coords=new Float32Array(count*3),ids=Float32Array.from({length:count},(_,i)=>i)
 g.setAttribute('position',new THREE.BufferAttribute(coords,3));g.setAttribute('aId',new THREE.BufferAttribute(ids,1));return g
}
function shader(v:string,frag:string,uniforms:THREE.ShaderMaterialParameters['uniforms'],transparent:boolean){
 return new THREE.ShaderMaterial({vertexShader:v,fragmentShader:frag,uniforms,transparent,depthTest:false,depthWrite:false,blending:transparent?THREE.NormalBlending:THREE.NoBlending,toneMapped:false})
}
/** Layered environment and actual independently deformable whale geometry;
 * assets are passed explicitly, enabling art-direction replacement without code rewrite. */
export class DeepSeaScene{
 private scene=new THREE.Scene()
 private camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,30)
 private readonly whaleGeo:WhaleGeometry
 private readonly quad=new THREE.PlaneGeometry(2,2)
 private readonly bgMat:THREE.ShaderMaterial
 private readonly whaleMat:THREE.ShaderMaterial
 private readonly lightMat:THREE.ShaderMaterial
 private readonly snowGeom=pointGeom(260)
 private readonly fishGeom=pointGeom(125)
 private readonly snowMat:THREE.ShaderMaterial
 private readonly fishMat:THREE.ShaderMaterial
 private readonly whale:THREE.Mesh
 private lastLandmarks:Record<string,{x:number;y:number;z:number}>={}
 constructor(private readonly environment:RenderImage,private readonly body:RenderImage,private readonly variant:'open'|'dream'|'canyon'='open'){
  this.camera.position.z=6
  this.whaleGeo=new WhaleGeometry(body.width/body.height)
  body.texture.generateMipmaps=true;body.texture.minFilter=THREE.LinearMipmapLinearFilter;body.texture.needsUpdate=true
  this.bgMat=shader(quadV,bgF,{uTexture:{value:environment.texture},uFit:{value:new THREE.Vector2(1,1)},uOffset:{value:new THREE.Vector2(0,0)},uWaterColor:{value:new THREE.Color('#104858')},uDefaultWater:{value:new THREE.Color('#104858')}},false)
  this.whaleMat=shader(whaleV,whaleF,{uTexture:{value:body.texture},uWhaleColor:{value:new THREE.Color('#536C79')},uDefaultWhale:{value:new THREE.Color('#536C79')},uTime:{value:0},uMotion:{value:1},uLight:{value:.4},uEnergy:{value:0}},true)
  this.lightMat=shader(quadV,lightF,{uTime:{value:0},uMotion:{value:1},uStrength:{value:.4},uEnergy:{value:0},uAspect:{value:1},uCanyon:{value:variant==='canyon'?1:0},uSource:{value:new THREE.Vector2(.23,1.06)},uAxis:{value:new THREE.Vector2(.37,-1)},uFit:{value:new THREE.Vector2(1,1)},uOffset:{value:new THREE.Vector2(0,0)}},true)
  const pointUniforms=(kind:number)=>({uTime:{value:0},uSeed:{value:0},uAspect:{value:1},uHeight:{value:720},uDensity:{value:.35},uMotion:{value:1},uHigh:{value:0},uKind:{value:kind},uCanyon:{value:variant==='canyon'?1:0}})
  this.snowMat=shader(pointsV,pointsF,pointUniforms(0),true);this.fishMat=shader(pointsV,pointsF,pointUniforms(1),true)
  const bg=new THREE.Mesh(this.quad,this.bgMat),fish=new THREE.Points(this.fishGeom,this.fishMat)
  this.whale=new THREE.Mesh(this.whaleGeo.geometry,this.whaleMat)
  const shafts=new THREE.Mesh(this.quad,this.lightMat),snow=new THREE.Points(this.snowGeom,this.snowMat)
  // Background opaque then transparent layers in explicit narrative depth order.
  for(const [order,o] of [bg,fish,this.whale,shafts,snow].entries()){o.renderOrder=order;o.frustumCulled=false;this.scene.add(o)}
 }
 render(renderer:THREE.WebGLRenderer,f:DeepSeaFrame){
  const {aspect,params,timeSec}=f
  this.camera.left=-aspect;this.camera.right=aspect;this.camera.top=1;this.camera.bottom=-1;this.camera.updateProjectionMatrix()
  const envAspect=this.environment.width/this.environment.height
  const fitX=envAspect>=aspect?aspect/envAspect:1,fitY=envAspect>=aspect?1:envAspect/aspect
  const offsetX=this.variant==='canyon'?Math.min((1-fitX)/2,Math.max(0,(1.30-aspect)/1.3)*.26):0
  ;(this.bgMat.uniforms.uFit!.value as THREE.Vector2).set(fitX,fitY)
  ;(this.bgMat.uniforms.uOffset!.value as THREE.Vector2).set(offsetX,0)
  ;(this.bgMat.uniforms.uWaterColor!.value as THREE.Color).set(colorParam(params,'waterColor','#104858'))
  ;(this.lightMat.uniforms.uFit!.value as THREE.Vector2).set(fitX,fitY)
  ;(this.lightMat.uniforms.uOffset!.value as THREE.Vector2).set(offsetX,0)
  ;(this.lightMat.uniforms.uSource!.value as THREE.Vector2).set(.5+((this.variant==='canyon'?.79:.23)-.5-offsetX)/fitX,1.06)
  ;(this.lightMat.uniforms.uAxis!.value as THREE.Vector2).set(this.variant==='canyon'?-.39:.37,-1)
  const response=numberParam(params,'audioResponse',.32),strength=numberParam(params,'lightStrength',.44),reduced=f.motion==='reduced'
  const pose:WhaleMotion={timeSec,speed:numberParam(params,'swimSpeed',.42,0,2),bodyFlex:numberParam(params,'bodyFlex',.28),tailStroke:numberParam(params,'tailStroke',.36),finSway:numberParam(params,'finSway',.24),audioResponse:response,features:f.audio,motion:f.motion,seed:f.seed}
  this.whaleGeo.update(pose);this.lastLandmarks=this.whaleGeo.landmarks(pose)
  // Portrait composes the complete independent subject diagonally rather
  // than cropping the complete panorama; short-edge margins accommodate fin motion.
  const ang=aspect<1.02?(1.02-aspect)*.78:0
  const localAspect=this.body.width/this.body.height
  const spanX=Math.cos(ang)*localAspect+Math.sin(ang),spanY=Math.sin(ang)*localAspect+Math.cos(ang)
  const desiredWidth=this.variant==='canyon'?.60:this.variant==='dream'?.86:.91
  const scale=Math.min(2*aspect*desiredWidth/spanX,1.54/spanY)
  const t=reduced?0:timeSec*pose.speed
  this.whale.scale.setScalar(scale);this.whale.rotation.set(0,.015*Math.sin(t*.29),ang+.014*Math.sin(t*.45))
  this.whale.position.set(-aspect*(this.variant==='canyon'?.10:.04)+.035*Math.sin(t*.29),(this.variant==='canyon'?.10:.025)+.035*Math.cos(t*.32),.1)
  ;(this.whaleMat.uniforms.uWhaleColor!.value as THREE.Color).set(colorParam(params,'whaleColor','#536C79'))
  this.whaleMat.uniforms.uTime!.value=timeSec;this.whaleMat.uniforms.uLight!.value=strength;this.whaleMat.uniforms.uEnergy!.value=reduced?0:f.audio.energy*response;this.whaleMat.uniforms.uMotion!.value=reduced?0:1
  this.lightMat.uniforms.uTime!.value=timeSec;this.lightMat.uniforms.uStrength!.value=strength;this.lightMat.uniforms.uEnergy!.value=reduced?0:f.audio.energy*response;this.lightMat.uniforms.uMotion!.value=reduced?0:1;this.lightMat.uniforms.uAspect!.value=aspect
  const factor=f.quality==='high'?1:f.quality==='balanced'?.67:.42
  const snow=Math.round(260*factor*numberParam(params,'planktonDensity',.28)),fish=Math.round(125*factor*numberParam(params,'fishSchoolDensity',.32))
  this.snowGeom.setDrawRange(0,snow);this.fishGeom.setDrawRange(0,fish)
  for(const m of [this.snowMat,this.fishMat]){m.uniforms.uTime!.value=timeSec;m.uniforms.uSeed!.value=(f.seed>>>0)%8192;m.uniforms.uAspect!.value=aspect;m.uniforms.uHeight!.value=f.pixelHeight;m.uniforms.uMotion!.value=reduced?0:1;m.uniforms.uHigh!.value=reduced?0:f.audio.high*response}
  renderer.render(this.scene,this.camera)
  return {vertices:this.whaleGeo.vertices,points:snow+fish,landmarks:this.lastLandmarks}
 }
 dispose(){this.whaleGeo.dispose();this.quad.dispose();this.snowGeom.dispose();this.fishGeom.dispose();for(const m of [this.bgMat,this.whaleMat,this.lightMat,this.snowMat,this.fishMat])m.dispose();this.environment.texture.dispose();this.body.texture.dispose();this.scene.clear()}
}
