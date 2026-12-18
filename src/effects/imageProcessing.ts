import * as THREE from 'three'
import type {ParamDescriptor,Transform} from '../contracts/types'
import type {EffectFrame} from './basic'
import {colorParam,numberParam} from '../renderer/math'

const scalar=(label:string,defaultValue:number,min=0,max=1,step=.05):ParamDescriptor=>({kind:'number',label,default:defaultValue,min,max,step,animatable:true})
const common={
 speed:scalar('速度',.5,0,2),
 size:scalar('大小',1,.25,3),
 direction:scalar('方向（°）',25,-180,180,5),
 strength:scalar('动画强度',.35),
 audioResponse:scalar('音乐响应',.25),
}
export const imageEffectParams={
 ripple:{...common,color:{kind:'color',label:'清透水光',default:'#EAF7FF',animatable:true} as const, frequency:scalar('波纹密度',.5)},
 'edge-glow':{...common,color:{kind:'color',label:'边缘光',default:'#EDF0FF',animatable:true} as const, threshold:scalar('边缘灵敏度',.5)}
} as const satisfies Readonly<Record<'ripple'|'edge-glow',Readonly<Record<string,ParamDescriptor>>>>
export function stageUV(uv:readonly[number,number],t:Pick<Transform,'x'|'y'|'width'|'height'|'rotation'>,stage:{width:number;height:number}):[number,number]{
 const x=(uv[0]-.5)*t.width,y=(.5-uv[1])*t.height,rad=t.rotation*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad)
 return [(t.x+c*x-s*y)/stage.width,1-(t.y+s*x+c*y)/stage.height]
}
const vertex=`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`
const uniforms=`
varying vec2 vUV;uniform sampler2D uInput;
uniform vec2 uStage,uExtent,uCenter,uTexel,uDirection;
uniform float uRotation,uTime,uStrength,uSize,uSpeed,uAudio,uExtra,uSeed;
uniform vec3 uColor;
vec2 stageUV(vec2 uv){
 vec2 p=vec2(uv.x-.5,.5-uv.y)*uExtent;
 float c=cos(uRotation),s=sin(uRotation);
 vec2 world=uCenter+vec2(c*p.x-s*p.y,s*p.x+c*p.y);
 return vec2(world.x/uStage.x,1.-world.y/uStage.y);
}
vec2 bound(vec2 uv){return clamp(uv,uTexel*.5,1.-uTexel*.5);}
vec3 sampleColor(vec2 uv){vec4 p=texture2D(uInput,bound(uv));return p.rgb/max(p.a,1e-6);}
float sampleLuma(vec3 p){return dot(p,vec3(.2126,.7152,.0722));}
float mask(vec2 uv){return smoothstep(0.,.06,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));}
`
const rippleFragment=`${uniforms}
void main(){
 // Isotropic metric in layer-local logical coordinates: a portrait layer
 // cannot amplify horizontal shift just because its height is very large.
 float span=max(min(uExtent.x,uExtent.y),1e-4);
 vec2 p=(vUV-.5)*uExtent/span;
 float t=uTime*uSpeed; float f=13.+23.*uExtra;
 vec2 dir=normalize(uDirection),ortho=vec2(-dir.y,dir.x);
 float phase=uSeed*.017;
 float a=dot(p,dir)*f+t*1.2+sin(dot(p,ortho)*4.+t*.37+phase);
 float b=length(p+vec2(.13,-.24))*f*.72-t*1.5+phase;
 vec2 radial=p+vec2(.131,-.241);
 vec2 displacement=dir*cos(a)+.53*radial/max(length(radial),1e-5)*cos(b);
 // Position in local UV, then transform to compositor's lower-layer stage space.
 displacement*=.005*uSize*(.7+.3*uAudio)*span/uExtent;
 vec2 originalUV=stageUV(vUV);
 // Fade near the physical stage edge as well as the local mask so a
 // translated/rotated layer extending off-stage never smears the border.
 vec2 edge=min(originalUV,1.-originalUV)*uStage;
 float guard=smoothstep(0.,max(1.,span*.025),min(edge.x,edge.y));
 vec2 warpedUV=stageUV(vUV+displacement*mask(vUV)*guard);
 vec3 original=sampleColor(originalUV),actual=sampleColor(warpedUV);
 float contentDelta=length(actual-original);
 // Refract the real previous composited layer; the optional caustic tint
 // is only visible where actual refraction reveals color/detail.
 float glimmer=pow(max(0.,sin(a)*.5+sin(b)*.5),9.)*.13*smoothstep(.006,.15,contentDelta);
 vec3 result=mix(actual,uColor,glimmer);
 // An exactly uniform source needs no repaint: avoid tiny resampling/
 // half-float-rounding artifacts, even for rotated/scaled masks.
 float coverage=smoothstep(1e-6,5e-5,contentDelta);
 gl_FragColor=vec4(result,uStrength*mask(vUV)*coverage);
}
`
const edgeFragment=`${uniforms}
float gradientAt(vec3 l,vec3 r,vec3 b,vec3 t){
 vec3 dx=r-l,dy=t-b;
 float lum=length(vec2(sampleLuma(dx),sampleLuma(dy)));
 // Include real chromatic contours, not just grayscale differences.
 return max(lum,.48*sqrt(dot(dx,dx)+dot(dy,dy)));
}
void main(){
 vec2 uv=stageUV(vUV);
 // Radius tracks logical layer size, not export resolution. Keep only a
 // minimum texel footprint on small previews to avoid missed thin edges.
 float radius=(1.5+3.5*uSize)*min(uExtent.x,uExtent.y)/720.;
 vec2 d=max(uTexel*.85,vec2(radius)/uStage);
 vec3 l=sampleColor(uv-vec2(d.x,0.)),r=sampleColor(uv+vec2(d.x,0.));
 vec3 b=sampleColor(uv-vec2(0.,d.y)),t=sampleColor(uv+vec2(0.,d.y));
 vec3 l2=sampleColor(uv-vec2(2.*d.x,0.)),r2=sampleColor(uv+vec2(2.*d.x,0.));
 vec3 b2=sampleColor(uv-vec2(0.,2.*d.y)),t2=sampleColor(uv+vec2(0.,2.*d.y));
 float strength=gradientAt(l,r,b,t)*.72+gradientAt(l2,r2,b2,t2)*.28;
 float low=mix(.16,.015,uExtra),edge=smoothstep(low,low+.15,strength);
 vec2 local=(vUV-.5)*uExtent/max(min(uExtent.x,uExtent.y),1e-4);
 float temporal=.84+.16*sin(dot(local,uDirection)*5.+uTime*uSpeed*.6+uSeed*.01);
 float alpha=clamp(edge*uStrength*temporal*(.88+.12*uAudio)*mask(vUV),0.,1.);
 gl_FragColor=vec4(uColor,alpha);
}
`
function material(fragmentShader:string){return new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader,transparent:true,depthTest:false,depthWrite:false,blending:THREE.NormalBlending,toneMapped:false,uniforms:{
 uInput:{value:null},uStage:{value:new THREE.Vector2()},uExtent:{value:new THREE.Vector2()},uCenter:{value:new THREE.Vector2()},uTexel:{value:new THREE.Vector2()},uDirection:{value:new THREE.Vector2(1,0)},
 uRotation:{value:0},uTime:{value:0},uStrength:{value:0},uSize:{value:1},uSpeed:{value:1},uAudio:{value:0},uExtra:{value:.5},uSeed:{value:0},uColor:{value:new THREE.Color()}
}})}
/** Draw a true sampling effect into the already cleared scratch target.
 * Caller must pass previous compositor layer, never currently bound scratch. */
export class ImageProcessingEffects{
 private readonly scene=new THREE.Scene()
 private readonly camera=new THREE.Camera()
 private readonly quadGeometry=new THREE.PlaneGeometry(2,2)
 private readonly ripple=material(rippleFragment)
 private readonly edge=material(edgeFragment)
 private readonly quad=new THREE.Mesh(this.quadGeometry,this.ripple)
 private disposed=false
 constructor(){this.quad.frustumCulled=false;this.scene.add(this.quad)}
 draw(gl:THREE.WebGLRenderer,frame:EffectFrame,below:THREE.Texture,transform:Transform,stage:{width:number;height:number},viewport:{width:number;height:number}):number{
  if(this.disposed)throw Error('采样特效资源已释放')
  if(frame.effectId!=='edge-glow'&&frame.effectId!=='ripple')throw Error('Unsupported sampling effect')
  const target=gl.getRenderTarget()
  if(!target)throw Error('采样特效需要独立的已清空图层目标')
  if(target.texture===below)throw Error('采样特效不允许反馈读写同一纹理')
  const p=frame.params,strength=numberParam(p,'strength',.35,0,1)
  // Scratch is already transparent. Zero is an exact no-op and creates no
  // shader draw or allocation; still reject a feedback source above.
  if(strength===0)return 0
  const mat=frame.effectId==='ripple'?this.ripple:this.edge;this.quad.material=mat
  const u=mat.uniforms,normal=frame.motion==='normal'
  u.uInput!.value=below;u.uStage!.value.set(stage.width,stage.height);u.uExtent!.value.set(Math.max(1e-4,transform.width),Math.max(1e-4,transform.height));u.uCenter!.value.set(transform.x,transform.y)
  u.uTexel!.value.set(1/viewport.width,1/viewport.height);u.uRotation!.value=transform.rotation*Math.PI/180
  const angle=numberParam(p,'direction',25,-180,180)*Math.PI/180;u.uDirection!.value.set(Math.cos(angle),Math.sin(angle))
  u.uTime!.value=normal?frame.timeSec:0;u.uSpeed!.value=numberParam(p,'speed',.5,0,2);u.uSize!.value=numberParam(p,'size',1,.25,3);u.uStrength!.value=strength
  u.uAudio!.value=normal?frame.audio.energy*numberParam(p,'audioResponse',.25,0,1):0
  u.uExtra!.value=numberParam(p,frame.effectId==='ripple'?'frequency':'threshold',.5,0,1);u.uSeed!.value=(frame.seed>>>0)%8192
  u.uColor!.value.set(colorParam(p,'color',frame.effectId==='ripple'?'#EAF7FF':'#EDF0FF'))
  try{gl.render(this.scene,this.camera)}finally{u.uInput!.value=null}
  return 1
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.scene.clear();this.quadGeometry.dispose();this.ripple.dispose();this.edge.dispose()}
}
