import * as THREE from 'three'
import {LayerCompositor} from '../../../src/renderer/compositor'
import {ImageProcessingEffects} from '../../../src/effects/imageProcessing'
import {silentFeatures} from '../../../src/contracts/audio'
import type {EffectId,ParamValue,Transform,BlendMode} from '../../../src/contracts/types'
const canvas=document.querySelector<HTMLCanvasElement>('#art')!
const context=canvas.getContext('webgl2',{alpha:false,depth:false,antialias:false,preserveDrawingBuffer:true})!
const gl=new THREE.WebGLRenderer({canvas,context,alpha:false,preserveDrawingBuffer:true})
gl.setPixelRatio(1);gl.outputColorSpace=THREE.SRGBColorSpace;gl.toneMapping=THREE.NoToneMapping;gl.autoClear=false
gl.info.autoReset=false
const compositor=new LayerCompositor(gl),effects=new ImageProcessingEffects()
const cfg=(c:HTMLCanvasElement)=>{const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;return texture}
const make=(w:number,h:number,draw:(ctx:CanvasRenderingContext2D)=>void)=>{
 const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d')!);return cfg(c)
}
// Synthetic irregular fixture genuinely rendered through compositor.
const pattern=make(720,480,ctx=>{
 const grad=ctx.createLinearGradient(0,0,720,480);grad.addColorStop(0,'#293348');grad.addColorStop(1,'#D9B18B');ctx.fillStyle=grad;ctx.fillRect(0,0,720,480)
 for(let i=0;i<9;i++){ctx.fillStyle=i%2?'#D0E7DE':'#AF815D';ctx.fillRect(25+i*80,80+(i%3)*50,35+i*2,255)}
 ctx.fillStyle='#0B2038';ctx.beginPath();ctx.arc(360,250,85,0,Math.PI*2);ctx.fill()
})
const uniform=make(2,2,c=>{c.fillStyle='#485D70';c.fillRect(0,0,2,2)})
// Approx equal linear luminance, visibly different RGB: genuine color edge.
const chromatic=make(720,480,c=>{c.fillStyle='#E00000';c.fillRect(0,0,360,480);c.fillStyle='#008100';c.fillRect(360,0,360,480)})
// Actual premultiplied lower layer from partially transparent image over base.
const transparent=make(720,480,c=>{
 c.fillStyle='rgba(254,212,112,0.72)';c.fillRect(78,88,265,305)
 c.fillStyle='rgba(68,159,224,0.38)';c.beginPath();c.arc(410,256,146,0,Math.PI*2);c.fill()
 c.fillStyle='rgba(239,244,234,0.94)';c.fillRect(508,130,111,194)
})
const artworkImage=new Image();artworkImage.src=new URL('../../../src/assets/scenes/luminous-reef/environment.webp',import.meta.url).href;await artworkImage.decode()
const artwork=new THREE.Texture(artworkImage);artwork.colorSpace=THREE.SRGBColorSpace;artwork.minFilter=THREE.LinearFilter;artwork.generateMipmaps=false;artwork.needsUpdate=true
const sources={pattern,uniform,chromatic,transparent,artwork} as const
type Opts={id?:EffectId;time:number;params?:Record<string,ParamValue>;reduced?:boolean;energy?:number;portrait?:boolean;solid?:boolean;partial?:boolean;offstage?:boolean;tiny?:boolean;leftRegion?:boolean;fixture?:keyof typeof sources;resolution?:number;opacity?:number;blend?:BlendMode;feedback?:boolean;seed?:number;second?:EffectId}
const run=(o:Opts)=>{
 const stage=o.portrait?{width:360,height:640}:{width:720,height:480}
 const view={width:Math.round(stage.width*(o.resolution??1)),height:Math.round(stage.height*(o.resolution??1))}
 const full:Transform={x:stage.width/2,y:stage.height/2,width:stage.width,height:stage.height,rotation:0,opacity:1}
 const partial:Transform={x:stage.width*.47,y:stage.height*.48,width:stage.width*.48,height:stage.height*.48,rotation:18,opacity:1}
 const offstage:Transform={x:stage.width*.09,y:stage.height*.18,width:stage.width*.78,height:stage.height*.67,rotation:-35,opacity:1}
 const tiny:Transform={x:stage.width*.46,y:stage.height*.3,width:1.4,height:stage.height*.45,rotation:37,opacity:1}
 const leftRegion:Transform={x:stage.width*.20,y:stage.height*.48,width:stage.width*.24,height:stage.height*.33,rotation:28,opacity:1}
 const transform:Transform={...(o.partial?partial:o.offstage?offstage:o.tiny?tiny:o.leftRegion?leftRegion:full),opacity:o.opacity??1}
 const source=sources[o.fixture??(o.solid?'uniform':'pattern')]
 compositor.resize(view);gl.info.reset();compositor.begin('#132030')
 compositor.beginLayer()
 compositor.drawImage(source,source.image.width,source.image.height,stage.width/stage.height,'stretch');compositor.merge(full,'normal',stage)
 let feedbackError='',draws=0
 if(o.id){
  const draw=(id:EffectId,tryFeedback:boolean)=>{
   const lower=compositor.lowerTexture;compositor.beginLayer()
   const frame={effectId:id,timeSec:o.time,seed:o.seed??73,params:o.params??{},aspect:transform.width/transform.height,pixelHeight:view.height,quality:'high' as const,motion:o.reduced?'reduced' as const:'normal' as const,audio:{...silentFeatures(o.time),energy:o.energy??0}}
   if(tryFeedback){
    try{effects.draw(gl,frame,compositor.scratch.texture,transform,stage,view)}
    catch(error){feedbackError=error instanceof Error?error.message:String(error)}
   }
   draws+=effects.draw(gl,frame,lower,transform,stage,view);compositor.merge(transform,o.blend??'normal',stage)
  }
  draw(o.id,!!o.feedback);if(o.second)draw(o.second,false)
 }
 compositor.present()
 return {data:canvas.toDataURL('image/png'),error:context.getError(),transform,stage,view,feedbackError,draws,precision:compositor.colorPrecision}
}
Object.assign(window,{imageEffectProbe:run,imageEffectProbeDispose(){
 effects.dispose();compositor.dispose();for(const texture of Object.values(sources))texture.dispose();gl.dispose()
}})
