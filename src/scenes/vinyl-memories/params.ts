import type {ParamDescriptor} from '../../contracts/types'
export const params = {
 rpm:{kind:'enum',label:'唱盘转速',default:'33⅓',options:['33⅓','45'],animatable:false},
 lightStrength:{kind:'number',label:'自然窗光',default:.65,min:0,max:1,step:.05,animatable:true},
 warmth:{kind:'number',label:'暖色温',default:.72,min:0,max:1,step:.05,animatable:true},
 labelColor:{kind:'color',label:'盘芯纸色（默认封面）',default:'#B85E39',animatable:true},
 patina:{kind:'number',label:'器物细纹',default:.62,min:0,max:1,step:.05,animatable:true},
 dustDensity:{kind:'number',label:'光中尘埃',default:.26,min:0,max:1,step:.05,animatable:true},
 audioResponse:{kind:'number',label:'音乐响应',default:.3,min:0,max:1,step:.05,animatable:true},
 sleeveVisible:{kind:'boolean',label:'显示唱片封套',default:true,animatable:false},
} as const satisfies Readonly<Record<string,ParamDescriptor>>
