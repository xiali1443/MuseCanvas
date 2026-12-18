import * as THREE from 'three'
import {vinylMemories} from '../../src/scenes/vinyl-memories'
import {LayerCompositor} from '../../src/renderer/compositor'
import {textureFromImage,type RenderImage} from '../../src/renderer/assets'
import type {SceneFrame} from '../../src/renderer/sceneTypes'
const canvas=document.querySelector('canvas')!
const gl=new THREE.WebGLRenderer({canvas,antialias:false,alpha:true,preserveDrawingBuffer:true})
gl.autoClear=false;gl.setPixelRatio(1)
const compositor=new LayerCompositor(gl)
const scene=await vinylMemories.prepareScene()
let cover:RenderImage|undefined
let coverDisposals=0
async function loadProbeCover(){
 const art=document.createElement('canvas');art.width=760;art.height=475
 const c=art.getContext('2d')!
 c.fillStyle='#315a82';c.fillRect(0,0,760,475)
 c.fillStyle='#f2d45a';c.beginPath();c.arc(298,224,160,0,Math.PI*2);c.fill()
 c.fillStyle='#b54c6b';c.fillRect(430,0,330,475)
 c.fillStyle='#e7eac8';c.fillRect(396,20,31,435)
 c.fillStyle='#14384e';c.font='bold 45px serif';c.textAlign='center';c.fillText('TEST ART',280,236)
 const image=new Image();image.src=art.toDataURL('image/png');await image.decode()
 cover={key:'synthetic-test-cover',image,width:image.width,height:image.height,texture:await textureFromImage(image)}
 cover.texture.addEventListener('dispose',()=>coverDisposals++)
}
await loadProbeCover()
type ProbeInput=Partial<Omit<SceneFrame,'cover'|'aspect'>> & {width?:number;height?:number;useCover?:boolean;level?:number}
const draw=(opt:ProbeInput={})=>{
 const width=opt.width??1152,height=opt.height??648,time=opt.timeSec??7.37, e=opt.level??0,
  frame:SceneFrame={timeSec:time,durationSec:120,seed:43,params:{},aspect:width/height,pixelHeight:height,
   quality:'high',motion:'normal',audio:{time,energy:e,low:e,mid:e,high:e,onset:0,beatPulse:0,spectrum:Array(32).fill(e)},...opt,
   cover:opt.useCover?cover:undefined}
 compositor.resize({width,height});compositor.begin('#15100a');compositor.beginLayer()
 const target=gl.getRenderTarget(),color=gl.getClearColor(new THREE.Color()),alpha=gl.getClearAlpha()
 const stats=scene.render(gl,frame)
 const stateOK=target===gl.getRenderTarget()&&color.equals(gl.getClearColor(new THREE.Color()))&&alpha===gl.getClearAlpha()&&!gl.autoClear
 compositor.merge({x:width/2,y:height/2,width,height,rotation:0,opacity:1},'normal',{width,height})
 compositor.present()
 return {png:canvas.toDataURL('image/png'),stats,stateOK,gpuError:gl.getContext().getError(),info:{
  geometries:gl.info.memory.geometries,textures:gl.info.memory.textures,programs:gl.info.programs?.length??0}}
}
Object.assign(window,{ready:true,draw,
 disposeProbe:()=>{scene.dispose();const borrowedCoverDisposals=coverDisposals;cover?.texture.dispose();compositor.dispose();return {geometries:gl.info.memory.geometries,textures:gl.info.memory.textures,borrowedCoverDisposals}}})
