import * as THREE from 'three'
import {PETAL_SOURCE_HEIGHT,PETAL_SOURCE_WIDTH,petalLayers} from './petalLayers'
import type {SceneFrame} from '../../renderer/sceneTypes'
import {bloomFrame} from './state'
export type PetalLayer=typeof petalLayers[number]
export type BloomState=ReturnType<typeof bloomFrame>
const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n))
export const PETAL_LAYER_COUNT=petalLayers.length
export function bloomCamera(aspect:number){
 const blend=clamp((16/9-aspect)/1.18,0,1)
 return {cx:(PETAL_SOURCE_WIDTH/2+126*blend)/PETAL_SOURCE_HEIGHT,cy:.5,scale:1,aspect}
}
export function layerGrid(layer:PetalLayer,quality:SceneFrame['quality']){
 const spacing=quality==='high'?24:quality==='balanced'?37:58
 const cols=Math.max(5,Math.ceil(layer.width/spacing)),rows=Math.max(5,Math.ceil(layer.height/spacing))
 return new THREE.PlaneGeometry(2,2,cols,rows)
}
/** Identical analytic deformation used in shader and CPU landmark oracle.
 * Positions are normalized to source height; the root remains fixed.
 * Every patch differs by actual anchor, radius, whorl, and phase; it is
 * never a pan/scale transform of a finished flower image. */
export function layerDeform(layer:PetalLayer,x:number,y:number,state:BloomState,index:number){
 const rootX=layer.rootX/PETAL_SOURCE_HEIGHT,rootY=1-layer.rootY/PETAL_SOURCE_HEIGHT
 const px=x/PETAL_SOURCE_HEIGHT,py=1-y/PETAL_SOURCE_HEIGHT
 let qx=px-rootX,qy=py-rootY
 const originalX=qx,originalY=qy
 const smooth=(x:number)=>{const t=clamp(x/.065,0,1);return t*t*(3-2*t)}
 const pin=smooth(px)*smooth(PETAL_SOURCE_WIDTH/PETAL_SOURCE_HEIGHT-px)*smooth(py)*smooth(1-py)
 const d=Math.hypot(qx,qy),tip=clamp(d/.54,0,1)**1.65
 const phase=index*2.399963+state.seed
 const stamen=layer.name==='gold-stamens'
 const ring=layer.ring/8
 if(stamen){
  qx+=Math.sin(state.t*.72+phase+qy*4.0)*.006*tip*state.motion
  qy+=Math.sin(state.t*.38+phase)*.0028*tip*state.motion
 }else{
  const bend=(state.openness-.72)*(.065+.030*(1-ring))*tip
  qx+=qx*bend;qy+=qy*bend
  // Broad rooted wind: independently pivot a petal in its local plane,
  // with a soft amplitude knee so the stronger authored endpoint cannot
  // pull the traced textures far apart. Inner petals yield less than the
  // outer whorl; the heart, physical source border and camera stay pinned.
  const strength=state.flutter/(state.flutter+.25)*state.motion
  const angle=strength*(.064-.018*ring)*tip*Math.sin(state.t*(.58+.020*ring)+phase+qy*4)
  const c=Math.cos(angle),s=Math.sin(angle)
  ;[qx,qy]=[qx*c-qy*s,qx*s+qy*c]
  const edge=tip*tip
  const wave=Math.sin(state.t*.79+phase+qx*9.5-qy*6.1)
  const cross=Math.sin(state.t*.59+phase*.77+qy*8.3+qx*4.2)
  qx+=wave*strength*.0185*edge
  qy+=cross*strength*.014*edge
 }
 return {x:rootX+originalX+(qx-originalX)*pin,y:rootY+originalY+(qy-originalY)*pin}
}
export function projectLayer(x:number,y:number,camera:ReturnType<typeof bloomCamera>){
 return {x:.5+(x-camera.cx)/(camera.scale*camera.aspect),y:.5+(y-camera.cy)/camera.scale,z:0}
}
