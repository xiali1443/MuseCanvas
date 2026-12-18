import {EFFECT_IDS,type EffectId,type ParameterRegistry,type TemplateId} from '../contracts/types'
import {ADVANCED_EFFECT_PARAMS,ADVANCED_EFFECT_IDS} from '../effects/advancedParams'
import {imageEffectParams} from '../effects/imageProcessing'
import {ACTIVE_SCENE_MODULES,SCENE_MODULES,legacyParams} from './sceneDefinitions'
/** Active renderers only. The other template/effect IDs are design concepts until implemented. */
export const IMPLEMENTED_TEMPLATE_IDS: readonly TemplateId[] = Object.freeze(ACTIVE_SCENE_MODULES.map(m=>m.templateId))
const BASIC_EFFECT_IDS=['rain','fireflies','dynamic-light'] as const
export const IMPLEMENTED_EFFECT_IDS: readonly EffectId[] = Object.freeze(EFFECT_IDS.filter(id=>[...BASIC_EFFECT_IDS,...ADVANCED_EFFECT_IDS,'ripple','edge-glow'].includes(id)))
export const PARAMETER_REGISTRY: ParameterRegistry = {
  "deep-sea": legacyParams,
  "luminous-reef": SCENE_MODULES.get("luminous-reef")!.params,
  "starry-reverie": SCENE_MODULES.get("starry-reverie")!.params,
  "afterglow-highway": SCENE_MODULES.get("afterglow-highway")!.params,
  "bloom-within": SCENE_MODULES.get("bloom-within")!.params,
  "shattered-orbit": {},
  "two-moons": SCENE_MODULES.get("two-moons")!.params,
  "digital-echo": {},
  "vinyl-memories": SCENE_MODULES.get("vinyl-memories")!.params,
  "rain": {
    "density": {
      "kind": "number",
      "label": "数量 / 密度",
      "default": 0.48,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "speed": {
      "kind": "number",
      "label": "速度",
      "default": 1,
      "min": 0,
      "max": 2,
      "step": 0.05,
      "animatable": true
    },
    "size": {
      "kind": "number",
      "label": "大小",
      "default": 1,
      "min": 0.25,
      "max": 3,
      "step": 0.05,
      "animatable": true
    },
    "color": {
      "kind": "color",
      "label": "颜色",
      "default": "#A9D4E6",
      "animatable": true
    },
    "direction": {
      "kind": "number",
      "label": "方向（°）",
      "default": -95,
      "min": -180,
      "max": 180,
      "step": 5,
      "animatable": true
    },
    "strength": {
      "kind": "number",
      "label": "效果强度",
      "default": 0.48,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "audioResponse": {
      "kind": "number",
      "label": "音乐响应",
      "default": 0.22,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    }
  },
  "snow": ADVANCED_EFFECT_PARAMS["snow"],
  "fireflies": {
    "density": {
      "kind": "number",
      "label": "数量 / 密度",
      "default": 0.35,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "speed": {
      "kind": "number",
      "label": "速度",
      "default": 0.52,
      "min": 0,
      "max": 2,
      "step": 0.05,
      "animatable": true
    },
    "size": {
      "kind": "number",
      "label": "大小",
      "default": 1,
      "min": 0.25,
      "max": 3,
      "step": 0.05,
      "animatable": true
    },
    "color": {
      "kind": "color",
      "label": "颜色",
      "default": "#FFE6A0",
      "animatable": true
    },
    "direction": {
      "kind": "number",
      "label": "方向（°）",
      "default": 0,
      "min": -180,
      "max": 180,
      "step": 5,
      "animatable": true
    },
    "strength": {
      "kind": "number",
      "label": "效果强度",
      "default": 0.45,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "audioResponse": {
      "kind": "number",
      "label": "音乐响应",
      "default": 0.22,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    }
  },
  "petals": ADVANCED_EFFECT_PARAMS["petals"],
  "bokeh": ADVANCED_EFFECT_PARAMS["bokeh"],
  "grain": ADVANCED_EFFECT_PARAMS["grain"],
  "ripple": imageEffectParams["ripple"],
  "stars": ADVANCED_EFFECT_PARAMS["stars"],
  "spectrum": ADVANCED_EFFECT_PARAMS["spectrum"],
  "edge-glow": imageEffectParams["edge-glow"],
  "dynamic-light": {
    "color": {
      "kind": "color",
      "label": "光源色",
      "default": "#FFEBC0",
      "animatable": true
    },
    "speed": {
      "kind": "number",
      "label": "速度",
      "default": 0.55,
      "min": 0,
      "max": 2,
      "step": 0.05,
      "animatable": true
    },
    "direction": {
      "kind": "number",
      "label": "方向（°）",
      "default": 35,
      "min": -180,
      "max": 180,
      "step": 5,
      "animatable": true
    },
    "size": {
      "kind": "number",
      "label": "光斑尺寸",
      "default": 1,
      "min": 0.25,
      "max": 3,
      "step": 0.05,
      "animatable": true
    },
    "strength": {
      "kind": "number",
      "label": "效果强度",
      "default": 0.32,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    },
    "audioResponse": {
      "kind": "number",
      "label": "音乐响应",
      "default": 0.24,
      "min": 0,
      "max": 1,
      "step": 0.05,
      "animatable": true
    }
  },
  "meteors": ADVANCED_EFFECT_PARAMS["meteors"],
  "fog": ADVANCED_EFFECT_PARAMS["fog"],
  "aurora": ADVANCED_EFFECT_PARAMS["aurora"],
  "dust": ADVANCED_EFFECT_PARAMS["dust"]
}
