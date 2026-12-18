import type * as THREE from 'three'
import type {AudioFeatures,MotionMode,ParamDescriptor,ParamValue,RenderQuality,TemplateId} from '../contracts/types'
import {checkAbort,loadBuiltin,type RenderImage} from './assets'

/** Immutable, already evaluated inputs shared by preview and offline export.
 * aspect/pixelHeight are layer-local; no second evaluation or transport state. */
export interface SceneFrame {
 readonly timeSec:number
 /** Actual authored project duration, when provided; never infer duration. */
 readonly durationSec?:number
 readonly seed:number
 readonly params:Readonly<Record<string,ParamValue>>
 readonly audio:AudioFeatures
 readonly aspect:number
 readonly pixelHeight:number
 readonly quality:RenderQuality
 readonly motion:MotionMode
 /** Optional authorized image from Assets; renderer owns its lifetime, never dispose here. */
 readonly cover?:RenderImage
}
export type SceneLandmark=Readonly<{x:number;y:number;z:number}>
export interface SceneRenderStats {
 readonly points:number
 readonly vertices?:number
 readonly landmarks?:Readonly<Record<string,SceneLandmark>>
 /** Optional finite real measurements, not fabricated estimates or frame-time/FPS claims. */
 readonly details?:Readonly<Record<string,number|boolean|string>>
}
/** Owns all resources allocated by one prepareScene. Scenes are instantiated
 * independently for preview and export; no cross-context mutable cache. */
export interface PreparedScene {
 /** Draw the entire scene in working linear RGB into gl's current target,
  * cleared transparent by central compositor. Its alpha is premultiplied by
  * ordinary source-over draws. Default target has no depth/stencil.
  * Do not resize the renderer/canvas, call final screen/sRGB conversion,
  * mutate project/audio inputs, use Date.now(), or leave altered target clear
  * state. If using a private depth target, restore current target, draw result
  * into it in linear RGB, and retain/dispose private resources yourself.
  * Do not call info.reset; diagnostics are measured by central renderer. */
 render(gl:THREE.WebGLRenderer,frame:SceneFrame):SceneRenderStats
 /** Idempotent; must release all GPU textures/materials/geometry/targets. */
 dispose():void
}
export interface SceneModule {
 readonly templateId:TemplateId
 readonly params:Readonly<Record<string,ParamDescriptor>>
 /** Artwork direction alone doesn't certify runtime; activation is central. */
 readonly artStatus:'provisional'|'approved'
 /** Load all required ORIGINAL bundled static sources and construct GPU primitives.
  * Do not request audio/AI APIs or remote assets. On error/abort release every
  * partially allocated resource; stale successful candidate disposed by central. */
 prepareScene(signal?:AbortSignal):Promise<PreparedScene>
}
export type SceneImages<T extends Readonly<Record<string,string>>>={readonly [K in keyof T]:RenderImage}
/** Atomic sequential local asset preparation; disposal on partial errors or abort.
 * Supply literal build-known URLs (new URL(..., import.meta.url).href), not project input.
 * After success the caller owns returned textures, including if constructor fails. */
export async function loadSceneImages<T extends Readonly<Record<string,string>>>(urls:T,signal?:AbortSignal):Promise<SceneImages<T>>{
 const out:Record<string,RenderImage>={}
 try{
  for(const [key,url] of Object.entries(urls)){
   checkAbort(signal);out[key]=await loadBuiltin(url,signal)
  }
  checkAbort(signal);return out as SceneImages<T>
 }catch(error){
  for(const image of Object.values(out))image.texture.dispose()
  throw error
 }
}
export function disposeSceneImages(images:Readonly<Record<string,RenderImage>>){for(const image of Object.values(images))image.texture.dispose()}
