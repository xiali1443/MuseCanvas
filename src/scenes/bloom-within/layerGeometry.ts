import * as THREE from 'three'
import {PETAL_SOURCE_HEIGHT,PETAL_SOURCE_WIDTH,petalLayers} from './petalLayers'
import type {SceneFrame} from '../../renderer/sceneTypes'
import {bloomFrame} from './state'
export type PetalLayer=typeof petalLayers[number]
export type BloomState=ReturnType<typeof bloomFrame>
const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n))
export const PETAL_LAYER_COUNT=petalLayers.length
const smoothstep=(a:number,b:number,x:number)=>{const q=clamp((x-a)/(b-a),0,1);return q*q*(3-2*q)}
/** Outer silhouette / rear-whorl seams use one continuous localized field.
 * The exact same source point on two overlapping textures must not separate
 * and reveal the pale inpainted under-petal guard. Interior layers remain
 * independently rooted. Field vanishes at every traced root and outside
 * authored margins, and left/right tips move with distinct local phases. */
export function petalSeamWind(px:number,py:number,state:BloomState){
 const gx=px-955/941,gy=py-(1-535/941),d=Math.hypot(gx,gy)
 const rootGuard=smoothstep(.265,.43,d),strength=state.flutter/(state.flutter+.25)*state.motion
 const phase=state.t*.64+state.seed
 const bend=(state.openness-.72)*.08*rootGuard
 const angle=strength*.082*rootGuard*Math.sin(phase+gx*4.6+gy*2.3)
 const c=Math.cos(angle),s=Math.sin(angle)
 const x=(gx*c-gy*s-gx)+gx*bend+strength*.014*rootGuard*Math.sin(phase*.91+gx*5.8-gy*4.0)
 const y=(gx*s+gy*c-gy)+gy*bend+strength*.017*rootGuard*Math.sin(phase*.80-gy*5.7+gx*3.3+1.2)
 const belt=Math.hypot((px-.996)/.77,(py-.52)/.62)
 const independent=1-smoothstep(.48,.82,belt)
 return {x,y,independent}
}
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
 if(!stamen){
  const shared=petalSeamWind(px,py,state)
  // Blend source-local displacement rather than vertex position, smoothly
  // transitioning from the seam-preserving outer region to independent
  // deformation inside. Identical UV positions cannot diverge in the belt.
  qx=originalX+(qx-originalX)*shared.independent+shared.x*(1-shared.independent)
  qy=originalY+(qy-originalY)*shared.independent+shared.y*(1-shared.independent)
 }
 return {x:rootX+originalX+(qx-originalX)*pin,y:rootY+originalY+(qy-originalY)*pin}
}
export function projectLayer(x:number,y:number,camera:ReturnType<typeof bloomCamera>){
 return {x:.5+(x-camera.cx)/(camera.scale*camera.aspect),y:.5+(y-camera.cy)/camera.scale,z:0}
}
