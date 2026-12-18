import type {TemplateId,ParamDescriptor} from '../contracts/types'
import type {SceneModule} from './sceneTypes'
import {checkAbort,loadBuiltin} from './assets'
import {DeepSeaScene} from '../scenes/deepSea'
import {DEEP_SEA_ART} from '../scenes/deepSeaAssets'
import {luminousReefScene} from '../scenes/luminous-reef'
import {afterglowHighwayScene} from '../scenes/afterglow-highway'
import {bloomWithinScene} from '../scenes/bloom-within'
import {twoMoonsScene} from '../scenes/two-moons'
import {sceneModule as starryReverieScene} from '../scenes/starry-reverie'
import {vinylMemories} from '../scenes/vinyl-memories'

export const legacyParams={
    "waterColor": {
      "kind": "color",
      "label": "水色",
      "default": "#104858",
      "animatable": true
    },
    "whaleColor": {
      "kind": "color",
      "label": "鲸体色",
      "default": "#536C79",
      "animatable": true
    },
    "swimSpeed": {
      "kind": "number",
      "label": "游动速度",
      "default": 0.42,
      "min": 0,
      "max": 2,
      "step": 0.05,
      "animatable": true
    },
    "bodyFlex": {
      "kind": "number",
      "label": "鲸身波动幅度",
      "default": 0.28,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "tailStroke": {
      "kind": "number",
      "label": "尾鳍拍动幅度",
      "default": 0.36,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "finSway": {
      "kind": "number",
      "label": "胸鳍摆幅",
      "default": 0.24,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "lightStrength": {
      "kind": "number",
      "label": "水下光柱强度",
      "default": 0.44,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "planktonDensity": {
      "kind": "number",
      "label": "漂浮微粒数量",
      "default": 0.28,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "fishSchoolDensity": {
      "kind": "number",
      "label": "远处鱼群密度",
      "default": 0.32,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "audioResponse": {
      "kind": "number",
      "label": "音乐响应",
      "default": 0.32,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    }
  } as const satisfies Readonly<Record<string,ParamDescriptor>>
const legacy:SceneModule={
 templateId:'deep-sea',params:legacyParams,artStatus:'provisional',
 async prepareScene(signal){
  const env=await loadBuiltin(DEEP_SEA_ART.environment,signal)
  try{
   checkAbort(signal)
   const whale=await loadBuiltin(DEEP_SEA_ART.whale,signal)
   try{checkAbort(signal);return new DeepSeaScene(env,whale,DEEP_SEA_ART.variant)}
   catch(e){whale.texture.dispose();throw e}
  }catch(e){env.texture.dispose();throw e}
 }
}
/** Single activation source: only completed renderer modules enter this list.
 * Art direction catalog is separately maintained and not a capability check. */
export const ACTIVE_SCENE_MODULES=Object.freeze([legacy,luminousReefScene,afterglowHighwayScene,bloomWithinScene,twoMoonsScene,starryReverieScene,vinylMemories] as const)
export const SCENE_MODULES:ReadonlyMap<TemplateId,SceneModule>=new Map(ACTIVE_SCENE_MODULES.map(m=>[m.templateId,m]))
export const DEFAULT_SCENE_ID:TemplateId='luminous-reef'
