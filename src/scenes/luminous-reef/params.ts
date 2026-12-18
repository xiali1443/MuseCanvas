import type {ParamDescriptor} from '../../contracts/types'
export const params = {
 waterColor:{kind:'color',label:'深海水色',default:'#245B83',animatable:true},
 creatureGlow:{kind:'number',label:'生灵流光响应',default:.46,min:0,max:1,step:.05,animatable:true},
 mantaGlideSpeed:{kind:'number',label:'魟鱼游速',default:.64,min:0,max:2,step:.05,animatable:true},
 mantaWingFlex:{kind:'number',label:'魟翼摆幅',default:.58,min:0,max:1,step:.05,animatable:true},
 jellyPulse:{kind:'number',label:'水母舒缩',default:.55,min:0,max:1,step:.05,animatable:true},
 jellyDrift:{kind:'number',label:'水母漂游',default:.44,min:0,max:1,step:.05,animatable:true},
 fishSchoolDensity:{kind:'number',label:'鱼群数量',default:.72,min:0,max:1,step:.05,animatable:true},
 lightStrength:{kind:'number',label:'动态水光',default:.44,min:0,max:1,step:.05,animatable:true},
 planktonDensity:{kind:'number',label:'微光浮游',default:.25,min:0,max:1,step:.05,animatable:true},
 reefSway:{kind:'number',label:'海葵轻摆',default:.36,min:0,max:1,step:.05,animatable:true},
 audioResponse:{kind:'number',label:'音乐响应',default:.35,min:0,max:1,step:.05,animatable:true},
} satisfies Readonly<Record<string,ParamDescriptor>>
