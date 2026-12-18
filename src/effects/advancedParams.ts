import type {EffectId,ParamDescriptor} from '../contracts/types'

/** Independent production overlays. Distortion/edge detection require the lower-image
 * input and intentionally do not appear in this list. Keep these IDs stable. */
export const ADVANCED_EFFECT_IDS = [
 'snow','petals','bokeh','grain','stars','spectrum','meteors','fog','aurora','dust'
] as const satisfies readonly EffectId[]
export type AdvancedEffectId = typeof ADVANCED_EFFECT_IDS[number]
export const isAdvancedEffect = (id: EffectId):id is AdvancedEffectId =>
 (ADVANCED_EFFECT_IDS as readonly EffectId[]).includes(id)

const n=(label:string,def:number,min=0,max=1,step=.05):ParamDescriptor=>
 ({kind:'number',label,default:def,min,max,step,animatable:true})
const col=(def:string):ParamDescriptor=>({kind:'color',label:'颜色',default:def,animatable:true})
const controls=(density:number,speed:number,size:number,color:string,direction:number,strength:number,response:number) => ({
 density:n('数量 / 密度',density),speed:n('运动速度',speed,0,2),
 size:n('大小',size,.25,3),color:col(color),
 direction:n('方向 (°)',direction,-180,180,5),strength:n('效果强度',strength),
 audioResponse:n('音乐响应',response),
})
export const ADVANCED_EFFECT_PARAMS = {
 snow:controls(.60,.65,1,'#ECF6FF',-88,.58,.20),
 petals:controls(.52,.46,1,'#E9A9B8',-74,.68,.24),
 bokeh:controls(.56,.38,1,'#F4CB9F',24,.39,.25),
 grain:controls(.62,.55,1,'#D9C9BA',30,.28,.15),
 stars:controls(.63,.24,1,'#D2E8FF',12,.65,.32),
 spectrum:{
  density:n('频带数量 / 密度',1),size:n('频谱尺寸',1,.25,3),
  color:col('#DBCAFF'),direction:n('方向 (°)',0,-180,180,5),
  strength:n('效果强度',.84),audioResponse:n('音乐响应',1),
  layout:{kind:'enum',label:'频谱形式',options:['linear','ring','mirror'],default:'linear',animatable:false},
 },
 meteors:{
  ...controls(.64,.9,1,'#C9E8FF',-30,.78,.18),
  startOffset:n('首次出现时间 (秒)',0,0,1800,.1),
  interval:n('出现间隔 (秒)',5,2,20,.25),
  tailLength:n('拖尾长度',.20,.04,.48,.01),
 },
 fog:controls(.53,.32,1,'#B4D2DD',12,.51,.18),
 aurora:controls(.72,.32,1,'#62EAC6',0,.64,.22),
 dust:controls(.50,.36,1,'#F8DB9D',38,.57,.18),
} as const satisfies Readonly<Record<AdvancedEffectId,Readonly<Record<string,ParamDescriptor>>>>
