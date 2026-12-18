import type { EffectId, ParameterRegistry, TemplateId } from '../contracts/types'
/** Active renderers only. The other template/effect IDs are design concepts until implemented. */
export const IMPLEMENTED_TEMPLATE_IDS: readonly TemplateId[] = ['deep-sea'] as const
export const IMPLEMENTED_EFFECT_IDS: readonly EffectId[] = ['rain','fireflies','dynamic-light'] as const
export const PARAMETER_REGISTRY: ParameterRegistry = {
  "deep-sea": {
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
  },
  "luminous-reef": {},
  "starry-reverie": {},
  "afterglow-highway": {},
  "bloom-within": {},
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
