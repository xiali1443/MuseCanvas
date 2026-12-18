import * as THREE from 'three'
import type { BlendMode,Transform,Viewport } from '../contracts/types'
const vertexShader=`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`
const colorFragment=`uniform vec3 uColor;void main(){gl_FragColor=vec4(uColor,1.);}`
const layerFragment=`
varying vec2 vUV;
uniform sampler2D uBelow,uLayer;
uniform vec2 uStage,uCenter,uExtent;
uniform float uRotate,uOpacity;uniform int uBlend;
vec3 blendColor(vec3 b,vec3 s){
 if(uBlend==1)return b+s-b*s;
 if(uBlend==2)return b*s;
 if(uBlend==3)return min(vec3(1.),b+s);
 return s;
}
void main(){
 vec4 b=texture2D(uBelow,vUV);
 vec2 p=vec2(vUV.x*uStage.x,(1.-vUV.y)*uStage.y)-uCenter;
 float c=cos(uRotate),s=sin(uRotate);
 vec2 q=vec2(c*p.x+s*p.y,-s*p.x+c*p.y)/uExtent;
 vec2 uv=vec2(.5+q.x,.5-q.y);
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){gl_FragColor=b;return;}
 vec4 layer=texture2D(uLayer,uv);
 // Scratch textures are premultiplied by the source-over draws into transparent.
 float a=layer.a*clamp(uOpacity,0.,1.);
 vec3 cs=layer.rgb/max(layer.a,1e-6),cb=b.rgb/max(b.a,1e-6);
 vec3 blended=blendColor(cb,cs);
 vec3 outputRGB=b.rgb*(1.-a)+cs*a*(1.-b.a)+blended*a*b.a;
 gl_FragColor=vec4(outputRGB,a+b.a*(1.-a));
}`
const presentFragment=`varying vec2 vUV;uniform sampler2D uTexture;
void main(){gl_FragColor=texture2D(uTexture,vUV);
#include <colorspace_fragment>
}`
const imageFragment=`varying vec2 vUV;uniform sampler2D uTexture;uniform vec2 uScale;void main(){
 vec2 uv=(vUV-.5)*uScale+.5;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){gl_FragColor=vec4(0.);return;}
 gl_FragColor=texture2D(uTexture,uv);
}`
function mat(fragmentShader:string,uniforms:THREE.ShaderMaterialParameters['uniforms'],blend=false) {
 return new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:blend,depthWrite:false,depthTest:false,blending:blend?THREE.NormalBlending:THREE.NoBlending,toneMapped:false})
}
const target=(w:number,h:number,type:THREE.TextureDataType)=>new THREE.WebGLRenderTarget(w,h,{depthBuffer:false,stencilBuffer:false,format:THREE.RGBAFormat,type,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false,colorSpace:THREE.LinearSRGBColorSpace})
/** Single GL pipeline: draw each transparent layer into scratch, then inverse
 * stage transform and premultiplied compositing in linear RGB, once-present sRGB. */
export class LayerCompositor{
 scratch:THREE.WebGLRenderTarget
 private below:THREE.WebGLRenderTarget;private next:THREE.WebGLRenderTarget
 private readonly supportsHalf:boolean
 private precision:THREE.TextureDataType
 private readonly geom=new THREE.PlaneGeometry(2,2)
 private readonly camera=new THREE.Camera()
 private readonly scene=new THREE.Scene()
 private readonly fill=mat(colorFragment,{uColor:{value:new THREE.Color()}})
 private readonly composite=mat(layerFragment,{
  uBelow:{value:null},uLayer:{value:null},uStage:{value:new THREE.Vector2(1,1)},uCenter:{value:new THREE.Vector2()},
  uExtent:{value:new THREE.Vector2(1,1)},uRotate:{value:0},uOpacity:{value:1},uBlend:{value:0},
 })
 private readonly presentMat=mat(presentFragment,{uTexture:{value:null}})
 private readonly imageMat=mat(imageFragment,{uTexture:{value:null},uScale:{value:new THREE.Vector2(1,1)}},true)
 private readonly quad=new THREE.Mesh(this.geom,this.fill)
 private width=1;private height=1
 constructor(private readonly gl:THREE.WebGLRenderer){
  this.supportsHalf=gl.extensions.has('EXT_color_buffer_float')
  this.precision=this.supportsHalf?THREE.HalfFloatType:THREE.UnsignedByteType
  this.scratch=target(1,1,this.precision);this.below=target(1,1,this.precision);this.next=target(1,1,this.precision)
  this.quad.frustumCulled=false;this.scene.add(this.quad)
 }
 private draw(material:THREE.ShaderMaterial,targetBuffer:THREE.WebGLRenderTarget|null){
  this.quad.material=material;this.gl.setRenderTarget(targetBuffer);this.gl.render(this.scene,this.camera)
 }
 resize(viewport:Viewport){
  if(viewport.width===this.width&&viewport.height===this.height)return
  this.width=viewport.width;this.height=viewport.height
  this.gl.setSize(this.width,this.height,false)
  // Keep dark-water compositing precise where 16-bit float is renderable.
  // 3 full targets consume 24 bytes/pixel at half precision; cap at 4MP.
  const precision=this.supportsHalf&&this.width*this.height<=4*1024*1024?THREE.HalfFloatType:THREE.UnsignedByteType
  if(precision!==this.precision){
   for(const r of [this.scratch,this.below,this.next])r.dispose();this.precision=precision
   this.scratch=target(this.width,this.height,precision);this.below=target(this.width,this.height,precision);this.next=target(this.width,this.height,precision)
  }else for(const r of [this.scratch,this.below,this.next])r.setSize(this.width,this.height)
 }
 begin(background:string){
  ;(this.fill.uniforms.uColor!.value as THREE.Color).set(background)
  this.draw(this.fill,this.below)
 }
 beginLayer(){
  this.gl.setRenderTarget(this.scratch);this.gl.setClearColor(0x000000,0);this.gl.clear(true,false,false)
 }
 /** Image and text texture fit at layer-local aspect. Texture samples linear,
  * with alpha as uploaded; draw into cleared scratch under normal blending. */
 drawImage(texture:THREE.Texture,imageWidth:number,imageHeight:number,aspect:number,fit:'cover'|'contain'|'stretch'){
  const a=imageWidth/imageHeight
  let x=1,y=1
  if(fit==='cover'){if(a>=aspect)x=aspect/a;else y=a/aspect}
  else if(fit==='contain'){if(a>=aspect)y=a/aspect;else x=aspect/a}
  this.imageMat.uniforms.uTexture!.value=texture
  ;(this.imageMat.uniforms.uScale!.value as THREE.Vector2).set(x,y)
  this.draw(this.imageMat,this.scratch)
 }
 merge(transform:Transform,blendMode:BlendMode,stage:{width:number;height:number}){
  const u=this.composite.uniforms
  u.uBelow!.value=this.below.texture;u.uLayer!.value=this.scratch.texture
  ;(u.uStage!.value as THREE.Vector2).set(stage.width,stage.height)
  ;(u.uCenter!.value as THREE.Vector2).set(transform.x,transform.y)
  ;(u.uExtent!.value as THREE.Vector2).set(Math.max(1e-4,transform.width),Math.max(1e-4,transform.height))
  u.uRotate!.value=transform.rotation*Math.PI/180;u.uOpacity!.value=transform.opacity
  u.uBlend!.value=blendMode==='normal'?0:blendMode==='screen'?1:blendMode==='multiply'?2:3
  this.draw(this.composite,this.next);[this.below,this.next]=[this.next,this.below]
 }
 /** Read-only sampling source: never the currently bound scratch target. */
 get lowerTexture():THREE.Texture{return this.below.texture}
 get colorPrecision(){return this.precision===THREE.HalfFloatType?'rgba16f-linear' as const:'rgba8-linear' as const}
 present(){
  this.presentMat.uniforms.uTexture!.value=this.below.texture
  this.draw(this.presentMat,null)
 }
 dispose(){
  for(const t of [this.scratch,this.below,this.next])t.dispose()
  for(const m of [this.fill,this.composite,this.presentMat,this.imageMat])m.dispose()
  this.geom.dispose();this.scene.clear()
 }
}
