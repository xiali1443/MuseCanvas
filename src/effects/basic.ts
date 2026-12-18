import * as THREE from 'three'
import type { AudioFeatures,EffectId,MotionMode,ParamValue,RenderQuality } from '../contracts/types'
import { colorParam,numberParam } from '../renderer/math'
export interface EffectFrame {
  effectId:EffectId;seed:number;params:Readonly<Record<string,ParamValue>>
  timeSec:number;audio:AudioFeatures;aspect:number;pixelHeight:number;quality:RenderQuality;motion:MotionMode
}
const hashGLSL=`
float hash(float n){return fract(sin(n*127.1+13.71)*43758.5453);}
float edgeFade(vec2 uv){vec2 q=min(uv,1.0-uv);return smoothstep(0.0,.045,min(q.x,q.y));}
`
const particleUniforms=()=>({
 uTime:{value:0},uSeed:{value:0},uAspect:{value:1},uPixelHeight:{value:720},
 uDensity:{value:.5},uSpeed:{value:1},uSize:{value:1},uDirection:{value:new THREE.Vector2(0,-1)},
 uStrength:{value:.4},uAudio:{value:0},uColor:{value:new THREE.Color('#ffffff')},uMotion:{value:1},
})
const uniformsSrc=`
uniform float uTime,uSeed,uAspect,uPixelHeight,uDensity,uSpeed,uSize,uStrength,uAudio,uMotion;
uniform vec2 uDirection;uniform vec3 uColor;`
const rainVertex=`${uniformsSrc}
attribute float aId,aEnd;varying float vAlpha;
${hashGLSL}
void main(){
 float id=aId+uSeed;float z=.35+.65*hash(id*3.47);
 vec2 start=vec2(hash(id*1.19),hash(id*5.28));vec2 dir=vec2(uDirection.x/max(.5,uAspect),uDirection.y);
 float rate=(.12+.48*z*z)*uSpeed*(1.+.12*uAudio)*uMotion;
 vec2 p=fract(start+dir*uTime*rate);
 float len=(.010+.055*z*z)*uSize*(.9+.12*uAudio);
 p+=dir*len*aEnd;
 vAlpha=uStrength*(.19+.52*z)*edgeFade(p)*(1.-.45*aEnd);
 gl_Position=vec4(p*2.-1.,0.,1.);
}`
const rainFragment=`uniform vec3 uColor;varying float vAlpha;void main(){gl_FragColor=vec4(uColor,vAlpha);}`
const flyVertex=`${uniformsSrc}
attribute float aId;varying float vAlpha;varying float vPulse;
${hashGLSL}
void main(){
 float id=aId+uSeed;float z=.35+.65*hash(id*5.62);
 float phase=6.283*hash(id*14.6);float t=uTime*uMotion*uSpeed;
 vec2 base=vec2(hash(id*1.91),hash(id*9.3));
 vec2 drift=vec2(.06*sin(t*.30+phase),.075*cos(t*.19+phase*1.9))+
  vec2(.024*sin(t*.71+phase*2.),.031*sin(t*.53+phase));
 vec2 directional=vec2(uDirection.x/max(.5,uAspect),uDirection.y)*.035*sin(t*.11+phase);
 vec2 p=base+drift+directional;
 float pulse=.62+.30*sin(t*(.24+.20*z)+phase)+.08*cos(t*.42+phase);
 vPulse=pulse;vAlpha=uStrength*(.30+.62*z)*(.64+.36*pulse)*edgeFade(p)*(1.+.15*uAudio);
 gl_Position=vec4(p*2.-1.,0.,1.);
 gl_PointSize=max(2.,uPixelHeight/720.*(6.+14.*z*z)*uSize*(.85+.15*pulse));
}`
const flyFragment=`uniform vec3 uColor;varying float vAlpha;varying float vPulse;
void main(){float d=length(gl_PointCoord-.5)*2.;float outer=exp(-d*d*4.)*(1.-smoothstep(.75,1.,d))*.54;
float core=exp(-d*d*28.)*.62;vec3 color=mix(uColor,vec3(1.,.94,.75),core*.24);
gl_FragColor=vec4(color,clamp(vAlpha*(outer+core),0.,.96));}`
const quadVertex=`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`
const lightFragment=`${uniformsSrc}
varying vec2 vUV;
void main(){
 vec2 p=(vUV-.5)*vec2(max(.5,uAspect),1.);
 vec2 dir=normalize(uDirection);vec2 perpendicular=vec2(-dir.y,dir.x);
 float t=uTime*uMotion*uSpeed;
 float shift=.22*sin(t*.24+uSeed*.013);
 float crossAxis=dot(p,perpendicular)-shift;
 float along=dot(p,dir);
 float width=.12+.25*uSize;
 float beam=exp(-crossAxis*crossAxis/(width*width));
 float longFade=exp(-along*along*.58);
 float texture=.76+.24*sin(crossAxis*16.0+along*4.0+t*.32);
 float opacity=beam*longFade*texture*uStrength*.35*(.86+.14*uAudio);
 gl_FragColor=vec4(uColor,clamp(opacity,0.,.39));
}`
function geometry(count:number,lines:boolean):THREE.BufferGeometry{
 const total=count*(lines?2:1),positions=new Float32Array(total*3),ids=new Float32Array(total),ends=new Float32Array(total)
 for(let i=0;i<total;i++){ids[i]=lines?Math.floor(i/2):i;ends[i]=lines?i%2:0}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(positions,3));g.setAttribute('aId',new THREE.BufferAttribute(ids,1));g.setAttribute('aEnd',new THREE.BufferAttribute(ends,1));return g
}
function shader(vertexShader:string,fragmentShader:string) {
 return new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms:particleUniforms(),transparent:true,depthTest:false,depthWrite:false,blending:THREE.NormalBlending})
}
const dummyCamera=new THREE.Camera()
/** Three real independent GPU effects, reusable across layers; no pre-rendered clips. */
export class BasicEffects{
 private scene=new THREE.Scene()
 private readonly rainGeom=geometry(300,true)
 private readonly flyGeom=geometry(190,false)
 private readonly lightGeom=new THREE.PlaneGeometry(2,2)
 private readonly rainMat=shader(rainVertex,rainFragment)
 private readonly flyMat=shader(flyVertex,flyFragment)
 private readonly lightMat=shader(quadVertex,lightFragment)
 private readonly rain=new THREE.LineSegments(this.rainGeom,this.rainMat)
 private readonly flies=new THREE.Points(this.flyGeom,this.flyMat)
 private readonly light=new THREE.Mesh(this.lightGeom,this.lightMat)
 constructor(){for(const o of [this.rain,this.flies,this.light]){o.frustumCulled=false;this.scene.add(o)}}
 draw(renderer:THREE.WebGLRenderer,f:EffectFrame):number{
  const {effectId,params}=f
  this.rain.visible=effectId==='rain';this.flies.visible=effectId==='fireflies';this.light.visible=effectId==='dynamic-light'
  const mat=effectId==='rain'?this.rainMat:effectId==='fireflies'?this.flyMat:effectId==='dynamic-light'?this.lightMat:undefined
  if(!mat)throw Error('此动态特效尚未实现')
  const u=mat.uniforms as ReturnType<typeof particleUniforms>
  const direction=numberParam(params,'direction',0,-180,180)*Math.PI/180
  u.uTime.value=f.timeSec;u.uSeed.value=(f.seed>>>0)%8192;u.uAspect.value=f.aspect;u.uPixelHeight.value=f.pixelHeight
  u.uSpeed.value=numberParam(params,'speed',.65,0,2);u.uSize.value=numberParam(params,'size',1,.25,3)
  u.uDensity.value=numberParam(params,'density',.4);u.uDirection.value.set(Math.cos(direction),Math.sin(direction))
  u.uStrength.value=numberParam(params,'strength',.42)
  const response=numberParam(params,'audioResponse',.25);u.uAudio.value=f.motion==='reduced'?0:(effectId==='rain'?f.audio.high:effectId==='fireflies'?f.audio.mid:f.audio.energy)*response
  u.uColor.value.set(colorParam(params,'color','#ffffff'));u.uMotion.value=f.motion==='reduced'?0:1
  const q=f.quality==='high'?1:f.quality==='balanced'?.67:.42
  let count=1
  if(effectId==='rain'){count=Math.round(300*q*u.uDensity.value);this.rainGeom.setDrawRange(0,count*2)}
  if(effectId==='fireflies'){count=Math.round(190*q*u.uDensity.value);this.flyGeom.setDrawRange(0,count)}
  renderer.render(this.scene,dummyCamera)
  return count
 }
 dispose(){for(const g of [this.rainGeom,this.flyGeom,this.lightGeom])g.dispose();for(const m of [this.rainMat,this.flyMat,this.lightMat])m.dispose();this.scene.clear()}
}
