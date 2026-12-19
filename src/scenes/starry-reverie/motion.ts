import type {ParamDescriptor} from '../../contracts/types'
import type {SceneFrame} from '../../renderer/sceneTypes'
import {clamp,hash01,numberParam} from '../../renderer/math'
import {sanitizeAudioFeatures} from '../../contracts/audio'

/** The immutable v1.1 concept D, 星夜·湖上沉浸, chosen by the user. Coordinates
 * below are in its actual pixel space; v1.0's coastal painting is archived. */
export const SOURCE_SIZE = {width:1672,height:941} as const
export type SourceRect=Readonly<{x:number;y:number;width:number;height:number}>
export type Composition=Readonly<{
  kind:'panorama'|'layered-coast'
  sky:SourceRect
  ground:SourceRect
}>
const W=SOURCE_SIZE.width,H=SOURCE_SIZE.height
const finite=(v:number,fallback:number)=>Number.isFinite(v)?v:fallback

/** Wide format preserves D's approved whole composition. A narrow canvas uses
 * two distinct, uniform-scale source domains: the right-hand crescent sky and
 * the central village/steeple and reflective lake. D has a lower hill skyline
 * than the v6 source, so the sky zoom is independently limited to keep the
 * sky-side samples above the actual terrain. The new skyline + spire matte
 * joins domains without introducing a cloned mountain or cropped boat seam.
 * Portrait ground crops avoid the two edge foreground subjects (left cypress,
 * near-right vessel), which are intentionally retained in the wide view. */
export function compositionForAspect(input:number):Composition {
  const a=clamp(finite(input,W/H),.06,20)
  if(a<=1.06){
    const skyScale=740, groundScale=925
    const skyW=a*skyScale, groundW=a*groundScale
    // At 9:16 the central church and far boat fit; at 4:5 include more water;
    // a square retains the left and far boats, ending before the near vessel.
    // An extra-narrow viewport stays centred on the church instead of drifting
    // to an unoccupied strip of water.
    const x=clamp(a<9/16?879-groundW*.46:660-(a-9/16)*(260/.4375),340,Math.min(W-groundW,1328-groundW))
    return {kind:'layered-coast',
      sky:{x:W-skyW,y:0,width:skyW,height:skyScale},
      ground:{x,y:H-groundScale,width:groundW,height:groundScale}}
  }
  const viewW=Math.min(W,H*a),viewH=Math.min(H,W/a)
  // Preserve the dominant right-hand golden crescent for a slightly narrower wide
  // image. Exact 16:9 differs from the discrete source by <0.1%.
  const view={x:(W-viewW)*.63,y:(H-viewH)*.43,width:viewW,height:viewH}
  return {kind:'panorama',sky:view,ground:view}
}

const control=(label:string,def:number,min=0,max=1,step=.05):ParamDescriptor=>
  ({kind:'number',label,default:def,min,max,step,animatable:true})
export const starryParams=Object.freeze({
  skyFlow:control('天空笔触流动',.58),
  flowSpeed:control('天空流动速度',.65,0,2,.05),
  starBreath:control('星环呼吸',.48),
  waterFlow:control('海面波光',.48),
  audioResponse:control('音乐响应',.38),
}) satisfies Readonly<Record<string,ParamDescriptor>>

/** v1.1 motion is calibrated in original artwork pixels, not in arbitrary
 * screen-space camera offsets. Keep the existing five property keys/ranges
 * and default values so an authored v1.0 project remains editable; the
 * stronger result comes from a different transport field, not migrated keys.
 *
 * Authoring masks provide minimum inward clearances of 12+29z (sky) and
 * 10+22z (water) pixels for mask=smoothstep(z). The maximum of each vector
 * is strictly below clearance/mask, even at all controls/audio = 1. This is
 * a second, independent guard against sampling a tree/boat into the moving
 * interior, in addition to destination-region and image-boundary feathering.
 */
export const STARRY_V11_MOTION=Object.freeze({
  responsePower:.65,
  skyBasePixels:29,skyLowPixels:3.2,skyMidPixels:2,
  skyCrossFraction:.19,skyAngularRate:1.56,
  waterBasePixels:23,waterLowPixels:2.8,waterMidPixels:1.1,
  waterCrossFraction:.19,waterAngularRate:1.72,
})

/** No transport history, frame-number accumulator or mutable audio smoothing.
 * Audio influences bounded amplitude, never t*audio-dependent phase (which
 * would make abrupt feature changes discontinuously jump the whole pose). */
export function resolveStarryFrame(f:SceneFrame){
  const reduced=f.motion==='reduced',timeSec=reduced?0:Math.max(0,finite(f.timeSec,0))
  const response=reduced?0:numberParam(f.params,'audioResponse',.38)
  const a=sanitizeAudioFeatures(f.audio,timeSec)
  const skyFlow=reduced?0:numberParam(f.params,'skyFlow',.58)
  const flowSpeed=reduced?0:numberParam(f.params,'flowSpeed',.65,0,2)
  return {
    composition:compositionForAspect(f.aspect),
    timeSec,seedPhase:reduced?0:hash01(f.seed,0,17),
    skyFlow:flowSpeed>0?skyFlow:0,flowSpeed,
    starBreath:reduced?0:numberParam(f.params,'starBreath',.48),
    waterFlow:reduced?0:numberParam(f.params,'waterFlow',.48),
    audioLow:a.low*response,audioMid:a.mid*response,audioHigh:a.high*response,
    // A brief accent is only allowed in the stars and reflected highlights.
    audioAccent:clamp(Math.max(a.beatPulse,a.onset*.72)*response,0,1),
    motion:reduced?0:1,
  } as const
}
