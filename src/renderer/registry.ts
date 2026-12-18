import type { EffectId, ParameterRegistry, TemplateId } from '../contracts/types'
import {ACTIVE_SCENE_MODULES,SCENE_MODULES,legacyParams} from './sceneDefinitions'
/** Active renderers only. The other template/effect IDs are design concepts until implemented. */
export const IMPLEMENTED_TEMPLATE_IDS: readonly TemplateId[] = Object.freeze(ACTIVE_SCENE_MODULES.map(m=>m.templateId))
export const IMPLEMENTED_EFFECT_IDS: readonly EffectId[] = ['rain','fireflies','dynamic-light'] as const
export const PARAMETER_REGISTRY: ParameterRegistry = {
  "deep-sea": legacyParams,
  "luminous-reef": SCENE_MODULES.get("luminous-reef")!.params,
  "starry-reverie": {},
  "afterglow-highway": SCENE_MODULES.get("afterglow-highway")!.params,
  "bloom-within": SCENE_MODULES.get("bloom-within")!.params,
  "shattered-orbit": {},
  "two-moons": {},
  "digital-echo": {},
  "vinyl-memories": {},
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
  "snow": {},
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
  "petals": {},
  "bokeh": {},
  "grain": {},
  "ripple": {},
  "stars": {},
  "spectrum": {},
  "edge-glow": {},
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
  "meteors": {},
  "fog": {},
  "aurora": {},
  "dust": {}
}
