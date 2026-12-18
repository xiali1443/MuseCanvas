import * as THREE from 'three'
import {luminousReefScene} from '../../../src/scenes/luminous-reef'
import {LayerCompositor} from '../../../src/renderer/compositor'
import type {SceneFrame} from '../../../src/renderer/sceneTypes'
import type {AudioFeatures,RenderQuality,MotionMode,ParamValue} from '../../../src/contracts/types'
const canvas=document.querySelector<HTMLCanvasElement>('#canvas')!
const context=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true})!
if(!context)throw Error('WebGL2 required')
const gl=new THREE.WebGLRenderer({canvas,context,alpha:false,antialias:false,preserveDrawingBuffer:true})
gl.setPixelRatio(1);gl.outputColorSpace=THREE.SRGBColorSpace;gl.toneMapping=THREE.NoToneMapping;gl.autoClear=false;gl.info.autoReset=false
const compositor=new LayerCompositor(gl),scene=await luminousReefScene.prepareScene()
const defaults=Object.fromEntries(Object.entries(luminousReefScene.params).map(([k,v])=>[k,v.default]))
const feature=(t:number,intensity:number):AudioFeatures=>({time:t,energy:intensity,low:intensity,mid:intensity,high:intensity,onset:intensity,beatPulse:intensity,spectrum:Array(32).fill(intensity)})
function hash(canvas:HTMLCanvasElement){
 const c=document.createElement('canvas');c.width=canvas.width;c.height=canvas.height
 const ctx=c.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(canvas,0,0);const data=ctx.getImageData(0,0,c.width,c.height).data
 let h=0x811c9dc5;for(let i=0;i<data.length;i++)h=Math.imul(h^data[i]!,0x01000193)
 return (h>>>0).toString(16)
}
function draw(o:{width?:number;height?:number;t?:number;seed?:number;quality?:RenderQuality;motion?:MotionMode;intensity?:number;params?:Record<string,ParamValue>}={}){
 const width=o.width??1280,height=o.height??720,t=o.t??3.1
 const frame:SceneFrame={timeSec:t,seed:o.seed??42,params:{...defaults,...o.params},audio:feature(t,o.intensity??0),aspect:width/height,pixelHeight:height,quality:o.quality??'balanced',motion:o.motion??'normal'}
 compositor.resize({width,height});gl.info.reset();compositor.begin('#07152B');compositor.beginLayer()
 const details=scene.render(gl,frame)
 compositor.merge({x:width/2,y:height/2,width,height,rotation:0,opacity:1},'normal',{width,height});compositor.present()
 return {hash:hash(canvas),details,glError:context.getError(),drawCalls:gl.info.render.calls,triangles:gl.info.render.triangles,textures:gl.info.memory.textures,geometryCount:gl.info.memory.geometries,colorPrecision:compositor.colorPrecision}
}
Object.assign(window,{reefProbe:{draw,dispose(){scene.dispose();compositor.dispose();gl.dispose();gl.forceContextLoss()}}})
draw()
document.body.dataset.ready='true'
