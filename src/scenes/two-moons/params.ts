import type {ParamDescriptor} from '../../contracts/types'
export const params={
 skyColor:{kind:'color',label:'星穹色调',default:'#626B9B',animatable:true},
 galaxyGlow:{kind:'number',label:'银河辉光',default:.40,min:0,max:1,step:.05,animatable:true},
 galaxyDrift:{kind:'number',label:'星云流动',default:.40,min:0,max:1,step:.05,animatable:true},
 starDensity:{kind:'number',label:'动态星光数量',default:.36,min:0,max:1,step:.05,animatable:true},
 starTwinkle:{kind:'number',label:'星光微动',default:.38,min:0,max:1,step:.05,animatable:true},
 moonScale:{kind:'number',label:'双月视尺寸',default:.5,min:0,max:1,step:.05,animatable:true},
 lunarPhase:{kind:'number',label:'月相阴影',default:.58,min:0,max:1,step:.05,animatable:true},
 moonOrbitSpeed:{kind:'number',label:'双月游移速度',default:.48,min:0,max:2,step:.05,animatable:true},
 moonLibration:{kind:'number',label:'月面天平动',default:.5,min:0,max:1,step:.05,animatable:true},
 moonLight:{kind:'number',label:'月面亮度',default:.54,min:0,max:1,step:.05,animatable:true},
 terrainGlow:{kind:'number',label:'地面微光',default:.32,min:0,max:1,step:.05,animatable:true},
 audioResponse:{kind:'number',label:'音乐响应',default:.25,min:0,max:1,step:.05,animatable:true},
} satisfies Readonly<Record<string,ParamDescriptor>>
