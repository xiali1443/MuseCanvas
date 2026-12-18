import type {AudioAnalysis,AudioFeatureKey,BlendMode,Command,EffectId,ParamValue,Project,ValidationContext} from '../contracts'
import {applyTransaction,assertProject} from '../contracts'
import {IMPLEMENTED_EFFECT_IDS,PARAMETER_REGISTRY} from '../renderer/registry'
import {baseLayer,nameOf} from '../editor/projectModel'
import {assertSongProfileSource,freezeData,requireMeasuredProfile,SongAIError} from './profile'
import type {SongProfile} from './profile'
import type {DecodedAudio} from '../audio/decode'

export const SONG_ASPECTS=['16:9','9:16','1:1','4:5'] as const
export type SongAspect=typeof SONG_ASPECTS[number]
export type SongEffectMapping=Readonly<{key:string;feature:AudioFeatureKey;amount:number;mode:'add'|'multiply'}>
export type SongVisualEffect=Readonly<{effectId:EffectId;params:Readonly<Record<string,ParamValue>>;opacity:number;blendMode:BlendMode;mappings:readonly SongEffectMapping[]}>
export type SongVisualPlan=Readonly<{
 source:'model'|'local-preset';title:string;description:string;imagePrompt:string;background:string;fit:'cover'|'contain'
 effects:readonly SongVisualEffect[]
}>
const plans=new WeakMap<SongVisualPlan,SongProfile>()
export function songProfileForPlan(plan:SongVisualPlan):SongProfile|undefined{return plans.get(plan)}
/** Call again at atomic creation after any asynchronous image decoding. It
 * rejects stale plans even if the replacement song has exactly the same duration. */
export function assertSongVisualSource(plan:SongVisualPlan,decoded:DecodedAudio,analysis:AudioAnalysis|null):void{
 const profile=plans.get(plan)
 if(!profile)throw new SongAIError('视觉方案未关联当前本地音乐，请重新准备')
 assertSongProfileSource(profile,decoded,analysis)
}
const fail=(message:string):never=>{throw new SongAIError(message)}
const features:readonly AudioFeatureKey[]=['energy','low','mid','high','onset','beatPulse']
const blends:readonly BlendMode[]=['normal','screen','multiply','add']
const forbidden=new Set(['__proto__','prototype','constructor'])
/** Own enumerable data only; imported plan is inert declarative JSON. */
function dataObject(value:unknown,label:string):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return fail(label+' 必须为JSON对象')
 for(const k of Reflect.ownKeys(value)){
  if(typeof k!=='string'||forbidden.has(k)||k.length>96||!Object.getOwnPropertyDescriptor(value,k)?.enumerable||!Object.hasOwn(Object.getOwnPropertyDescriptor(value,k)!,'value'))return fail(label+' 含禁止字段')
 }
 return value as Record<string,unknown>
}
function exact(value:unknown,keys:readonly string[],label:string){
 const r=dataObject(value,label);if(Object.keys(r).length!==keys.length||!keys.every(k=>Object.hasOwn(r,k)))return fail(label+' 字段不符合白名单');return r
}
function array(value:unknown,min:number,max:number,label:string):unknown[]{
 if(!Array.isArray(value)||value.length<min||value.length>max||Reflect.ownKeys(value).length!==value.length+1)return fail(label+' 数量超出范围')
 for(let i=0;i<value.length;i++)if(!Object.hasOwn(value,i)||!Object.hasOwn(Object.getOwnPropertyDescriptor(value,i)!,'value'))return fail(label+' 非连续JSON数组')
 return value
}
const hasURI=(s:string)=>/(?:\b(?:https?|ftp|file|data|javascript|blob):|\bwww\.|<\/?(?:script|iframe|object|embed)\b)/i.test(s)
function text(value:unknown,max:number,label:string):string{
 if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)||hasURI(value))return fail(label+' 无效、过长或含禁止链接')
 return value.trim()
}
function color(value:unknown,label:string):string{if(typeof value!=='string'||!/^#[0-9a-fA-F]{6}$/.test(value))return fail(label+' 必须使用 #RRGGBB');return value.toUpperCase()}
function num(value:unknown,min:number,max:number,label:string):number{if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)return fail(label+' 超出范围');return value}
function one<T extends string>(value:unknown,choices:readonly T[],label:string):T{
 if(typeof value!=='string'||!choices.includes(value as T))return fail(label+' 不受支持')
 return value as T
}
export function assertSongAspect(aspect:unknown):asserts aspect is SongAspect{one(aspect,SONG_ASPECTS,'画幅')}
/** Validate every field against the actual renderer, not a fixed mock catalog.
 * Return a new frozen JSON object. The known profile identity can be retained
 * for edits via validateSongVisualPlan(edited, originalProfile). */
export function validateSongVisualPlan(value:unknown,profile?:SongProfile):SongVisualPlan{
 const candidate=exact(value,['source','title','description','imagePrompt','background','fit','effects'],'视觉方案')
 const source=one(candidate.source,['model','local-preset'],'方案来源')
 const measured=profile??plans.get(value as SongVisualPlan)
 if(measured)requireMeasuredProfile(measured)
 const used=new Set<EffectId>();let mappingCount=0,moving=false
 const effects=array(candidate.effects,1,5,'特效').map((raw):SongVisualEffect=>{
  const e=exact(raw,['effectId','params','opacity','blendMode','mappings'],'特效')
  const effectId=one(e.effectId,IMPLEMENTED_EFFECT_IDS,'特效ID')
  if(used.has(effectId))return fail('重复的特效图层：'+effectId);used.add(effectId)
  const descriptors=PARAMETER_REGISTRY[effectId],supplied=dataObject(e.params,'特效参数'),params:Record<string,ParamValue>={}
  if(Object.keys(supplied).length>Object.keys(descriptors).length)return fail('参数数量超出已实现能力')
  for(const [key,v] of Object.entries(supplied)){
   if(!Object.hasOwn(descriptors,key))return fail('未实现的特效参数：'+effectId+'.'+key)
   const d=descriptors[key]!
   if(d.kind==='number')params[key]=num(v,d.min,d.max,effectId+'.'+key)
   else if(d.kind==='color')params[key]=color(v,effectId+'.'+key)
   else if(d.kind==='boolean'){if(typeof v!=='boolean')return fail(key+' 必须为布尔值');params[key]=v}
   else params[key]=one(v,d.options,effectId+'.'+key)
  }
  const seen=new Set<string>()
  const mappings=array(e.mappings,0,2,'音频映射').map((rawMapping):SongEffectMapping=>{
   const m=exact(rawMapping,['key','feature','amount','mode'],'音频映射')
   if(typeof m.key!=='string'||!Object.hasOwn(descriptors,m.key)||seen.has(m.key))return fail('音频映射目标无效或重复')
   const d=descriptors[m.key]!
   if(d.kind!=='number'||!d.animatable)return fail('音频映射仅支持真实可动画数值参数')
   seen.add(m.key)
   const feature=one(m.feature,features,'音频特征')
   if(feature==='beatPulse'&&!measured?.tempo)return fail('节拍估计置信度不足，不能使用节拍脉冲映射')
   const mode=one(m.mode,['add','multiply'],'音频映射模式'),base=Number(params[m.key]??d.default)
   if((mode==='multiply'&&base===0)||(base>=d.max&&!(mode==='multiply'&&base<0))||(mode==='multiply'&&base<=d.min&&base<0))return fail('音频映射基值已饱和，无法产生实际响应')
   mappingCount++
   return {key:m.key,feature,amount:num(m.amount,.05,.6,'音频响应幅度'),mode}
  })
  const valueOf=(key:string)=>Number(params[key]??descriptors[key]?.default??1)
  const canIncrease=(key:string)=>mappings.some(m=>m.key===key&&m.mode==='add')
  const strength=valueOf('strength'),density=valueOf('density'),speed=valueOf('speed')
  if(effectId==='meteors'&&measured&&valueOf('startOffset')>=measured.durationSec)return fail('流星首次出现时间必须在当前真实歌曲内')
  if((strength>=.08||canIncrease('strength'))&&(density>=.04||canIncrease('density'))&&(speed>=.08||canIncrease('speed')||effectId==='spectrum')&&effectId!=='grain'&&(effectId!=='spectrum'||measured?.silent===false))moving=true
  return {effectId,params,opacity:num(e.opacity,.15,1,'特效透明度'),blendMode:one(e.blendMode,blends,'图层混合方式'),mappings}
 })
 if(!mappingCount)return fail('方案至少需一项真实音乐参数映射')
 if(!moving)return fail('方案缺少实际可见的动态图层')
 const title=text(candidate.title,60,'标题');if(/[\r\n\t]/.test(title))return fail('标题必须为单行文字')
 const plan:SongVisualPlan=freezeData({source,title,description:text(candidate.description,300,'方案说明'),imagePrompt:text(candidate.imagePrompt,1600,'静态图像提示词'),
  background:color(candidate.background,'画布底色'),fit:one(candidate.fit,['cover','contain'],'图片适配'),effects})
 if(measured)plans.set(plan,measured)
 return plan
}
/** Honest local preset. Chooses by actual numeric spectral balance and level;
 * does not generate an image, use model inference, identify genre/lyrics/mood. */
export function localSongPlan(profile:SongProfile,aspect:SongAspect):SongVisualPlan{
 requireMeasuredProfile(profile);assertSongAspect(aspect)
 const b=profile.bandPower!,low=b.low>Math.max(b.mid,b.high),high=b.high>Math.max(b.mid,b.low)
 const effectId=low?'dynamic-light':high?'stars':'bokeh'
 const colorValue=low?'#C0A4DD':high?'#D0E8FF':'#F4CB9F'
 const colorBg=low?'#191524':high?'#101D2C':'#2A211C'
 return validateSongVisualPlan({source:'local-preset',title:'本地音乐响应预设',description:'按已测量的频带比例选取程序化动态效果。未调用模型、未生成图片、未推断情绪；请搭配你自己的图片。'+(profile.silent?'此音频接近静音，音乐响应可能不可见。':''),
  imagePrompt:'为 '+aspect+' 画面留出柔和光影层次与主体周围空间（本地预设构图建议，不是 AI 生图结果）',background:colorBg,fit:'contain',
  effects:[{effectId,params:{color:colorValue,strength:.45,speed:.45,audioResponse:.18},opacity:.65,blendMode:'screen',mappings:[{key:'strength',feature:low?'low':high?'high':'energy',mode:'add',amount:.22}]}]},profile)
}
/** Fresh image creation only. No scene substitution or destructive edit of
 * existing projects. Real reducer dry-run, no arbitrary commands from model. */
export function songVisualCommands(project:Project,planInput:SongVisualPlan,validation:ValidationContext):Command[]{
 const profile=plans.get(planInput),plan=validateSongVisualPlan(planInput,profile)
 if(!profile||Math.abs(profile.durationSec-project.duration)>.03)return fail('当前项目不匹配生成方案的本地音频时长')
 assertProject(project,validation)
 const image=project.layers[0]
 if(!project.audioAssetId||project.layers.length!==1||image?.kind!=='image'||image.locked||project.tracks.length||project.audioMappings.length)return fail('请先创建包含真实图片与原音乐的新工程，避免覆盖既有图层')
 const ops:Command[]=[{op:'setTitle',title:plan.title},{op:'setCanvas',canvas:{...project.canvas,background:plan.background},reflow:'preserve-pixels'},{op:'updateImage',layerId:image.id,patch:{fit:plan.fit}}]
 const used=new Set([...project.layers.map(l=>l.id),...project.assets.map(a=>a.id),project.id])
 const id=(prefix:string)=>{let i=1;while(used.has(prefix+'-'+i))i++;const result=prefix+'-'+i;used.add(result);return result}
 for(const e of plan.effects){
  if(validation.supportedEffectIds&&!validation.supportedEffectIds.has(e.effectId))return fail('当前编辑器没有实际实现此特效：'+e.effectId)
  const layerId=id('song-fx'),base=baseLayer(project,layerId,nameOf[e.effectId]??e.effectId)
  ops.push({op:'addLayer',layer:{...base,kind:'effect',effectId:e.effectId,seed:(project.seed+719*ops.length)>>>0,transform:{...base.transform,opacity:e.opacity},blendMode:e.blendMode,params:e.params}})
  for(const m of e.mappings){
   const d=validation.registry[e.effectId][m.key]
   if(!d||d.kind!=='number'||!d.animatable)return fail('当前编辑器的映射能力已改变')
   ops.push({op:'putMapping',mapping:{id:id('song-map'),target:{layerId,area:'param',key:m.key},feature:m.feature,amount:m.amount,mode:m.mode,clampMin:d.min,clampMax:d.max}})
  }
 }
 try{applyTransaction(project,project.revision,ops,validation)}catch{return fail('生成方案不能作为真实编辑事务执行，原工程未修改')}
 return ops
}
export const modelCapabilities=()=>Object.fromEntries(IMPLEMENTED_EFFECT_IDS.map(id=>[id,PARAMETER_REGISTRY[id]]))
