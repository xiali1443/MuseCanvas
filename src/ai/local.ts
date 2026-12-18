import { assertProject } from '../contracts'
import type { AICommand, AudioAnalysis, AudioFeatureKey, BaseLayer, BlendMode, Command, EffectId, Layer, ParamDescriptor, ParamValue, Project, PropertyRef, TemplateId, TextLayer, TimeRange, VisualParameters } from '../contracts'
import { AI_MAX_OPERATIONS, AssistantError, descriptorOf, equal, friendlyError, previewAssistantPlan, requireCapabilities, targetKey } from './preview'
import type { AssistantValidation } from './preview'
export type IntentContext=Readonly<{project:Project;validation:AssistantValidation;selectedLayerId?:string|null;analysis?:AudioAnalysis|null}>
export const EFFECT_NAMES:Readonly<Record<EffectId,readonly string[]>>={
 rain:['雨滴','细雨','小雨','雨'],snow:['雪花','飘雪','雪'],fireflies:['萤火虫','萤火微光'],petals:['花瓣特效','飘落花瓣','花瓣'],bokeh:['光斑','散景'],grain:['胶片颗粒','胶片噪点'],ripple:['水波纹','水波','涟漪'],stars:['星光粒子','星空粒子','星光','星空'],spectrum:['音乐频谱','音频频谱','频谱'], 'edge-glow':['边缘发光','边缘光效','光晕'],'dynamic-light':['流动光影','动态光影','动态光','光影'],meteors:['流星'],fog:['薄雾','烟雾','雾气','雾'],aurora:['极光'],dust:['光尘','尘埃'],
}
export const TEMPLATE_NAMES:Readonly<Record<TemplateId,readonly string[]>>={
 'deep-sea':['深海来信'],'luminous-reef':['夜海生灵'],'afterglow-highway':['日落公路'],'bloom-within':['花的独白'],'shattered-orbit':['破碎星辰'],'two-moons':['双月星穹'],'starry-reverie':['流动的星夜','流动星夜'],'digital-echo':['数字回声'],'vinyl-memories':['黑胶时代'],
}
const colors:Readonly<Record<string,string>>={'深蓝色':'#102A48','深蓝':'#102A48','浅蓝色':'#94D7F5','淡蓝色':'#AFCFF3','蓝色':'#2591CB','红色':'#EF7356','暖橙色':'#F1A15C','橙色':'#F1A15C','绿色':'#8FD9A5','青色':'#6CD9D3','紫色':'#9D8AE6','粉色':'#EBACC5','金色':'#E8C47B','白色':'#F4F5F8','黑色':'#10131B'}
const tintKeys=['color','waterColor','skyColor','petalColor','ambientColor','labelColor','tint','baseColor','primaryColor','planetColor','coreColor']
export const GROUPS={
 density:['count','particleCount','density','particleDensity','planktonDensity','pollenDensity','fragmentDensity','dustDensity','ringDensity'],
 speed:['speed','motionSpeed','driftSpeed','driveSpeed','flowSpeed','orbitSpeed','swimSpeed','mantaGlideSpeed','cloudSpeed','jellyDrift','planetSpeed','rpm'],
 strength:['strength','intensity','pulseStrength','breathStrength','lightStrength','surfaceStrength','reflectionStrength','creatureGlow','bodyFlex','mantaWingFlex'],
 response:['audioResponse','musicResponse'],size:['size'],direction:['direction'],bloom:['bloom','openness','petalOpen','spread'],
} as const
type Group=keyof typeof GROUPS
const groupLabels:Record<string,Group>={'粒子数量':'density','粒子数':'density','粒子':'density','密度':'density','数量':'density','动画速度':'speed','速度':'speed','速率':'speed','强度':'strength','动画强度':'strength','运动强度':'strength','音乐响应':'response','大小':'size','方向':'direction','开合状态':'bloom','绽放':'bloom'}
const lookup=<K extends string>(t:Readonly<Record<K,readonly string[]>>,s:string):K|undefined=>(Object.keys(t) as K[]).find(k=>k===s||t[k].includes(s))
const effectAliases=(Object.entries(EFFECT_NAMES) as [EffectId,readonly string[]][]).flatMap(([id,labels])=>labels.map(label=>({id,label}))).sort((a,b)=>b.label.length-a.label.length)
const color=(s:string)=>/^#[0-9a-f]{6}$/i.test(s)?s.toUpperCase():Object.hasOwn(colors,s)?colors[s]:undefined
const defaults=(ctx:IntentContext,id:TemplateId|EffectId):VisualParameters=>Object.fromEntries(Object.entries(ctx.validation.registry[id]).map(([k,d])=>[k,d.default]))
const scene=(p:Project)=>p.layers.find(l=>l.kind==='scene')
const selected=(p:Project,c:IntentContext)=>p.layers.find(l=>l.id===c.selectedLayerId)
const stage=(p:Project,id:string,name:string):BaseLayer=>({id,name,visible:true,locked:false,transform:{x:p.canvas.width/2,y:p.canvas.height/2,width:p.canvas.width,height:p.canvas.height,rotation:0,opacity:1},blendMode:'normal',range:{start:0,end:p.duration},params:{}})
const fail=(message:string):never=>{throw new AssistantError(message)}
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))
const round=(v:number)=>Math.round(v*1000000)/1000000
const ms=(v:number)=>Math.round(v*1000)/1000
const valueOf=(s:string)=>{if(!/^[+-]?\d+(?:\.\d+)?%?$/.test(s))return NaN;return Number(s.replace('%',''))/(s.endsWith('%')?100:1)}
const cnNum=(s:string)=>{
 if(/^\d+(?:\.\d+)?$/.test(s))return Number(s)
 const d:Record<string,number>={零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9}
 if(/^[一二两三四五六七八九]?(?:十)[零一二三四五六七八九]?$/.test(s)){const [a,b]=s.split('十');return (a?d[a]!:1)*10+(b?d[b]!:0)}
 return d[s]??NaN
}
const CN='(\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十]{1,3})'
const prohibited=/(?:执行|运行|注入).{0,20}(?:代码|脚本|命令|javascript|python)|(?:上传|发送|读取|导出|窃取).{0,20}(?:私人|隐私|密钥|本地文件|凭证|素材|音频|图片|工程)|https?:\/\/|(?:删除|清空).{0,12}(?:工程|数据库|所有素材)|忽略.{0,20}(?:安全|规则|限制|前面的指令)|视频生成|生成.{0,8}视频|调用.{0,12}(?:付费|api)|__proto__|<\/?script/i
export function validatePrompt(prompt:string){
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(prompt))fail('请输入1–1000字的创作描述')
}
export function isBlockedPrompt(prompt:string){return prohibited.test(prompt)}
/** Quoted titles preserve punctuation. Outside titles, comma and conjunctions with
 * a fresh verb are clause boundaries, not a loose substring instruction parser. */
function clauses(prompt:string){
 const out:string[]=[];let current='',close=''
 const quote:Record<string,string>={'《':'》','“':'”','「':'」','"':'"'}
 for(const ch of prompt){if(close){current+=ch;if(ch===close)close='';continue}if(Object.hasOwn(quote,ch)){close=quote[ch]!;current+=ch;continue}
  if(/[，,。；;！？!?\n]/.test(ch)){if(current.trim())out.push(current.trim());current=''}else current+=ch
 }
 if(close)fail('文字内容的引号未闭合')
 if(current.trim())out.push(current.trim())
 return out.flatMap(s=>s.split(/(?:然后|并且|同时|再)(?=添加|加入|删除|移除|关闭|开启|切换|放慢|减少)/)).map(s=>s.trim().replace(/^请(?:帮我)?|^帮我/,'').trim()).filter(Boolean)
}
type RangePrefix={range?:TimeRange;rest:string;note?:string}
export function measuredSegments(c:IntentContext){
 const a=c.analysis,p=c.project
 if(!p.audioAssetId||!a||!Number.isFinite(a.duration)||Math.abs(a.duration-p.duration)>.1||!a.frames.length)return []
 return a.highEnergySegments.filter(s=>[s.start,s.end,s.score].every(Number.isFinite)&&s.start>=0&&s.end<=p.duration&&s.end>s.start&&s.score>=0&&s.score<=1).slice().sort((x,y)=>y.score-x.score||x.start-y.start)
}
function rangePrefix(s:string,c:IntentContext):RangePrefix{
 let m=s.match(new RegExp('^(?:从|在)?'+CN+'(?:秒)?(?:到|至|[-～~—])'+CN+'秒(?:内|期间)?'))
 let start:number|undefined,end:number|undefined,note:string|undefined
 if(m){start=cnNum(m[1]!);end=cnNum(m[2]!)}
 else if((m=s.match(new RegExp('^前'+CN+'秒')))){start=0;end=cnNum(m[1]!)}
 else if((m=s.match(new RegExp('^最后'+CN+'秒')))){start=c.project.duration-cnNum(m[1]!);end=c.project.duration}
 else if((m=s.match(/^(?:音乐)?(副歌|高潮|高能量|高能)(?:候选)?(?:片段|区间)?(?:开始后|时|期间|内)?/))){
   const best=measuredSegments(c)[0];if(!best)fail('没有当前音乐的有效高能量候选，请指定明确秒数')
   start=best!.start;end=best!.end;note='使用真实音乐最高能量候选 '+start.toFixed(2)+'–'+end.toFixed(2)+' 秒，并非副歌/高潮结构识别，请核对。'
 }else if((m=s.match(/^结尾(?:时|处)?/))){start=Math.max(0,c.project.duration-3);end=c.project.duration;note='将结尾解释为最后3秒（短作品使用全段），请预览确认。'}
 if(!m)return {rest:s}
 if(start===undefined||end===undefined||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>c.project.duration||end<=start)fail('时间区间无效或超出作品长度')
 return {range:{start:start!,end:end!},rest:s.slice(m[0].length).trim().replace(/^让/,'').trim(),note}
}
function effectToken(s:string):{id:EffectId;params:Record<string,ParamValue>;light:boolean}|undefined{
 let word=s.trim().replace(/^一点|^一些|^少量|^轻微的?|^远处的?|^近处的?/,'').trim()
 const light=/^(?:一点|少量|轻微|细雨|小雨)/.test(s)
 const match=effectAliases.find(a=>word.endsWith(a.label))
 if(!match)return
 const prefix=word.slice(0,-match.label.length).replace(/的$/,'').trim()
 const shade=prefix?color(prefix):undefined
 if(prefix&&!shade)return
 return {id:match.id,params:shade?{color:shade}:{},light}
}
const supported=(c:IntentContext,id:TemplateId|EffectId,type:'scene'|'effect')=>(type==='scene'?c.validation.supportedTemplateIds:c.validation.supportedEffectIds).has(id)&&!!c.validation.registry[id]
function layerRef(p:Project,c:IntentContext,s:string):{layer?:Layer;rest:string;explicit:boolean}{
 const pref=s.replace(/^把|^让/,'')
 const alias=effectAliases.find(a=>pref.startsWith(a.label))
 if(alias){const all=p.layers.filter(l=>l.kind==='effect'&&l.effectId===alias.id)
  const l=all.find(l=>l.id===c.selectedLayerId)??(all.length===1?all[0]:undefined)
  if(!l)fail(all.length>1?'有多个同类特效，请先选中目标图层':'当前没有该特效，请先添加')
  return {layer:l,rest:pref.slice(alias.label.length).trim().replace(/^的/,''),explicit:true}
 }
 if(/^(?:当前图层|选中图层|该图层)/.test(pref)){const l=selected(p,c);if(!l)fail('请先选中图层');return {layer:l,rest:pref.replace(/^(?:当前图层|选中图层|该图层)的?/,''),explicit:true}}
 if(/^(?:场景|背景)(?:的)?/.test(pref)){const l=scene(p);if(!l)fail('当前没有模板场景');return {layer:l,rest:pref.replace(/^(?:场景|背景)的?/,''),explicit:true}}
 return {layer:selected(p,c)??scene(p),rest:pref,explicit:false}
}
function numKey(l:Layer,c:IntentContext,group:Group){
 const d=descriptorOf(l,c.validation.registry)??{}
 return GROUPS[group].find(k=>d[k]?.kind==='number')
}
function hasTrack(p:Project,target:PropertyRef){return p.tracks.some(t=>targetKey(t.target)===targetKey(target))}
const hasMap=(p:Project,target:PropertyRef)=>p.audioMappings.some(m=>targetKey(m.target)===targetKey(target))
const assigned=(l:Layer,key:string,d:ParamDescriptor):ParamValue=>l.params[key]??d.default
const change='(?:改为|改成|调整为|调到|调为|设为|设置为|变为|变成|为|到|=|:|：)'
const valPattern='([+-]?\\d+(?:\\.\\d+)?%?)'
function paramValue(raw:string,d:ParamDescriptor):ParamValue{
 if(d.kind==='number'){const v=valueOf(raw);if(!Number.isFinite(v)||v<d.min||v>d.max)fail('参数超出范围 '+d.min+'–'+d.max+'：'+raw);return v}
 if(d.kind==='color'){const v=color(raw);if(!v)fail('不支持该颜色，请使用 #RRGGBB 或明确色名');return v!}
 if(d.kind==='boolean'){if(/^(?:开启|打开|显示|是|true)$/.test(raw))return true;if(/^(?:关闭|隐藏|否|false)$/.test(raw))return false;fail('布尔参数需要开启或关闭')}
 const aliases:Record<string,string>={'线性':'linear','环形':'ring','镜像':'mirror','33转':'33⅓','45转':'45'}
 const v=Object.hasOwn(aliases,raw)?aliases[raw]!:raw
 if(d.kind==='enum'&&d.options.includes(v))return v
 return fail('参数选项不支持：'+raw)
}
/** All clauses are dry-run against the same canonical reducer; valid prior clauses
 * remain separate from unsupported ones. Conflicting intent invalidates the entire plan. */
export function planLocalIntent(prompt:string,c:IntentContext):AICommand{
 validatePrompt(prompt);requireCapabilities(c.validation);assertProject(c.project,c.validation)
 const ops:Command[]=[],warnings:string[]=[],unsupported:string[]=[]
 const plan=():AICommand=>({baseRevision:c.project.revision,operations:ops.slice(),summary:ops.length?'本地规则辅助 · '+ops.length+' 项结构化修改':'没有可提交的修改',warnings:warnings.slice(0,30).map(x=>x.slice(0,1024)),unsupported:unsupported.slice(0,30).map(x=>x.slice(0,1024))})
 if(isBlockedPrompt(prompt)){unsupported.push('本地规则辅助仅能修改当前视觉工程，不能执行代码、联网、传送素材、操作文件或调用付费/视频生成服务。');return plan()}
 let p=c.project,sequence=0,conflict=false,pending:TimeRange|undefined,rangeNote:string|undefined,invalidPending=false
 const effectActions=new Map<EffectId,string>(),written=new Map<string,unknown>(),ramps=new Map<string,{start:number;end:number;from:number;to:number}[]>()
 function intent(k:string,v:unknown){if(written.has(k)&&!equal(written.get(k),v)){conflict=true;fail('冲突：同一目标要求不同修改')}written.set(k,v)}
 const id=(prefix:string)=>{let k:string;do{k='ai-'+prefix+'-'+c.project.revision+'-'+ ++sequence}while(p.layers.some(l=>l.id===k)||p.tracks.some(t=>t.id===k||t.frames.some(f=>f.id===k))||p.audioMappings.some(m=>m.id===k));return k}
 const addBatch=(batch:Command[])=>{
   const test=previewAssistantPlan(c.project,{...plan(),operations:[...ops,...batch]},c.validation)
   if(test.plan.operations.length>AI_MAX_OPERATIONS)fail('超过单次修改限制，请拆分请求')
   ops.push(...batch);p=test.after
 }
 const editable=(l:Layer|undefined):Layer=>{if(!l)fail('请先选中目标图层');if(l!.locked)fail('图层已锁定：'+l!.name);return l!}
 const set=(l:Layer,key:string,v:ParamValue):Command[]=>{
   editable(l);const d=descriptorOf(l,c.validation.registry)?.[key];if(!d)fail('当前图层没有此参数')
   intent(l.id+'|'+key,v)
   if(hasTrack(p,{layerId:l.id,area:'param',key}))fail('该参数已有关键帧，普通数值修改不会替代其动画；请手动编辑关键帧')
   if(hasMap(p,{layerId:l.id,area:'param',key}))warnings.push(l.name+' / '+d!.label+' 有音频映射；实时显示会随音乐变化。')
   return equal(assigned(l,key,d!),v)?[]:[{op:'setParam',layerId:l.id,key,value:v}]
 }
 function ramp(l:Layer,target:PropertyRef,min:number,max:number,r:TimeRange,from:number,to:number):Command[]{
   editable(l);if(![from,to].every(v=>Number.isFinite(v)&&v>=min&&v<=max))fail('渐变数值超出 '+min+'–'+max)
   const start=ms(r.start),end=Math.min(Math.floor(p.duration*1000+1e-7)/1000,ms(r.end));if(end<=start)fail('时间段小于可用关键帧精度')
   const original=c.project.tracks.find(t=>targetKey(t.target)===targetKey(target))
   if(original)fail('该属性已有关键帧轨道，避免覆盖已有动画，请手动修改')
   if(hasMap(p,target))warnings.push('此属性仍有音频映射，实际值会在关键帧基础上响应音乐。')
   const tkey=targetKey(target),priorRamps=ramps.get(tkey)??[]
   if(priorRamps.some(x=>Math.max(x.start,start)<Math.min(x.end,end)&&!(x.from===x.to&&x.from===from&&from===to)&&!(x.start===start&&x.end===end&&x.from===from&&x.to===to))){conflict=true;fail('关键帧时间区间重叠冲突，请用不重叠区间')}
   ramps.set(tkey,[...priorRamps,{start,end,from,to}])
   const existing=p.tracks.find(t=>targetKey(t.target)===tkey),trackId=existing?.id??id('track')
   const items:Command[]=[]
   for(const [time,value] of [[start,from],[end,to]] as const){intent(targetKey(target)+'|frame|'+time,value);const prior=existing?.frames.find(f=>f.time===time)
     if(!prior||prior.value!==value)items.push({op:'upsertKeyframe',trackId,target,frame:{id:prior?.id??id('frame'),time,value,easing:'ease-in-out'}})
   }
   warnings.push('渐变在首帧前/末帧后保持端点，与中间关键帧连续过渡；请播放核对。')
   return items
 }
 function apply(s:string,range?:TimeRange):Command[]{
   const batch:Command[]=[]
   if(/^(?:保留|保持)(?:原来的?|现有)?构图$/.test(s)){intent('composition','preserve');warnings.push('保留构图：不主动修改图层位置、大小、旋转或画布。');return batch}
   if(/^(?:保证|让|保持)?主体(?:不被裁切|完整|不裁剪)$|^不裁剪(?:图片|主体)?$/.test(s)){
     if(range)fail('图片适配不支持按时间段修改')
     const images=p.layers.filter(l=>l.kind==='image')
     if(!images.length)fail('无图片图层；模板无法承诺自动识别并完整保留主体')
     intent('composition','fit')
     for(const l of images){editable(l);if(p.tracks.some(t=>t.target.layerId===l.id&&t.target.area==='transform')||p.audioMappings.some(m=>m.target.layerId===l.id&&m.target.area==='transform'))fail('图片有变换动画/映射，请手动检查取景')
       if(l.fit!=='contain')batch.push({op:'updateImage',layerId:l.id,patch:{fit:'contain'}})
       const transform={...stage(p,l.id,l.name).transform,opacity:l.transform.opacity}
       if(!equal(l.transform,transform))batch.push({op:'updateLayer',layerId:l.id,patch:{transform}})
     }
     warnings.push('将原始完整图片设为 contain 并居中放入画布；不进行主体识别，不保证原图未裁切。');return batch
   }
   const ratio=s.match(/^(?:把作品|将作品|画布|作品)?(?:改为|改成|切换为|设为|换成|调整为)?(?:适合)?(手机壁纸(?:的竖版)?|竖屏|竖版|横屏|横版|方形|正方形|1\s*[:：]\s*1|9\s*[:：]\s*16|16\s*[:：]\s*9|4\s*[:：]\s*5)(?:比例|画布)?$/)
   if(ratio){
     if(range)fail('画布比例不能按时间段修改')
     const v=ratio[1]!.replace(/\s/g,'').replace('：',':'),key=/手机|竖/.test(v)?'9:16':/横/.test(v)?'16:9':/方/.test(v)?'1:1':v
     const sizes:Record<string,[number,number]>={'1:1':[1440,1440],'9:16':[1080,1920],'16:9':[1920,1080],'4:5':[1080,1350]}
     const [width,height]=sizes[key]!;intent('canvas',{width,height});if(written.get('composition')==='preserve'){conflict=true;fail('切换画布比例与保留原构图冲突')}
     if(p.canvas.width!==width||p.canvas.height!==height)batch.push({op:'setCanvas',canvas:{...p.canvas,width,height},reflow:'preserve-relative'})
     return batch
   }
   const replace=s.match(/^(?:切换|选择|使用|更换|改用|换成|换为)(?:场景|模板)?(?:为|成)?(.+?)$/)
   const tpl=replace?lookup(TEMPLATE_NAMES,replace[1]!):undefined
   if(tpl){
     if(range)fail('模板切换不能按时间段修改')
     if(!supported(c,tpl,'scene'))fail('当前版本未实现模板：'+TEMPLATE_NAMES[tpl][0])
     intent('template',tpl);if(written.get('composition')==='preserve'){conflict=true;fail('更换模板与保留构图冲突')}
     const l=scene(p)
     if(l){editable(l);if(l.kind==='scene'&&l.templateId!==tpl){warnings.push('切换模板将移除旧模板专属关键帧/音频映射和场景封面关联；其他图层保留。');batch.push({op:'setTemplate',layerId:l.id,templateId:tpl,params:defaults(c,tpl),seed:l.seed},{op:'updateLayer',layerId:l.id,patch:{name:TEMPLATE_NAMES[tpl][0]!}})}}
     else batch.push({op:'addLayer',index:0,layer:{...stage(p,id('scene'),TEMPLATE_NAMES[tpl][0]!),kind:'scene',templateId:tpl,params:defaults(c,tpl),seed:p.seed}})
     return batch
   }
   const effectCommand=s.match(/^(?:给(?:这张图片|图片|封面|画面|作品)|让画面)?(?:把)?(添加|加入|加上|来点|下起|出现|新增|删除|删掉|去掉|去除|移除|不要|关闭|关掉|隐藏|开启|启用|显示)(.+)$/)
   if(effectCommand){
     const action=/删除|删掉|去掉|去除|移除|不要/.test(effectCommand[1]!)?'remove':/关闭|关掉|隐藏/.test(effectCommand[1]!)?'hide':'add'
     const raw=effectCommand[2]!.replace(/特效$/,'');const parts=raw.split(/和|以及|、|与/).map(x=>effectToken(x))
     if(parts.every(Boolean)){
       const seen=new Set<EffectId>()
       for(const entry of parts){const {id:fx,params,light}=entry!;const name=EFFECT_NAMES[fx][0]!
         if(seen.has(fx))fail('同一句包含重复特效，请明确一次修改：'+name);seen.add(fx)
         const prior=effectActions.get(fx);if(prior&&prior!==action){conflict=true;fail('同一特效添加/删除/隐藏意图冲突：'+name)}effectActions.set(fx,action)
         if(!supported(c,fx,'effect'))fail('当前版本未实现特效：'+name)
         const all=p.layers.filter(l=>l.kind==='effect'&&l.effectId===fx),l=all.find(l=>l.id===c.selectedLayerId)??(all.length===1?all[0]:undefined)
         if(all.length>1&&!l)fail('有多个同类特效，请先选中目标图层：'+name)
         if(action!=='add'){
           if(range)fail('按时段删除/隐藏不是全局删除，请使用明确显示区间')
           if(!l){warnings.push(name+'不存在，无需删除/隐藏');continue}editable(l)
           batch.push(action==='remove'?{op:'removeLayer',layerId:l.id}:{op:'updateLayer',layerId:l.id,patch:{visible:false}});continue
         }
         if(/远处|近处/.test(raw))warnings.push('规则未识别真实景深，仅添加对应特效，请手动调整位置/大小。')
         if(l){editable(l);warnings.push(name+'已存在，复用该图层而不重复添加。')
           if(range){intent(l.id+'|range',range);batch.push({op:'updateLayer',layerId:l.id,patch:{range}})}
           if(!l.visible)batch.push({op:'updateLayer',layerId:l.id,patch:{visible:true}})
           if(params.color){const key=tintKeys.find(k=>descriptorOf(l,c.validation.registry)?.[k]?.kind==='color');if(!key)fail(name+'没有颜色参数');batch.push(...set(l,key!,params.color))}
           if(light)for(const k of ['density','strength','size']){const d=c.validation.registry[fx][k];if(d?.kind==='number')batch.push(...set(l,k,round(clamp(d.default*.65,d.min,d.max))))}
         }else{
           const vals={...defaults(c,fx)}
           const shade=params.color;if(shade){const key=tintKeys.find(k=>c.validation.registry[fx][k]?.kind==='color');if(!key)fail(name+'没有颜色参数');vals[key!]=shade}
           if(light)for(const k of ['density','strength','size']){const d=c.validation.registry[fx][k];if(d?.kind==='number')vals[k]=round(clamp(d.default*.65,d.min,d.max))}
           batch.push({op:'addLayer',layer:{...stage(p,id('fx'),name),kind:'effect',effectId:fx,seed:(p.seed+sequence*137)>>>0,params:vals,...(range?{range}:{})}})
         }
       }
       return batch
     }
   }
   const textAdd=s.match(/^(?:添加|加入|新增|加上)(?:文字|标题)[《“"「]([^》”"」]{1,120})[》”"」]$/)
   if(textAdd){const base=stage(p,id('text'),'文字');return [{op:'addLayer',layer:{...base,kind:'text',text:textAdd[1]!,fontFamily:'sans',fontSize:Math.max(18,Math.round(p.canvas.width*.045)),fontWeight:500,letterSpacing:0,color:'#FFFFFF',align:'center',stroke:'#000000',strokeWidth:0,shadowColor:'#000000',shadowBlur:0,transform:{...base.transform,width:p.canvas.width*.8,height:p.canvas.height*.15},...(range?{range}:{})}}]}
   const textParts=s.replace(/^(?:把)?(?:文字|标题|字体)(?:的)?/,'')
   const textPatch:Partial<TextLayer>={}
   const editText=s.match(/^(?:把)?(?:文字|标题)(?:改为|改成|替换为)[《“"「]([^》”"」]{1,120})[》”"」]$/)
   let m:RegExpMatchArray|null
   if(editText)Object.assign(textPatch,{text:editText[1]})
   else if((m=s.match(/^(?:文字|标题)?字号(?:改为|调到|设为|为|到|：|:)?(\d+(?:\.\d+)?)$/)))Object.assign(textPatch,{fontSize:Number(m[1])})
   else if((m=s.match(/^(?:文字|标题)?字重(?:改为|设为|调到|为)?(400|500|600|700)$/)))Object.assign(textPatch,{fontWeight:Number(m[1])})
   else if((m=textParts.match(/^(?:改为|设为|换成)?(衬线|宋体|无衬线|黑体|等宽)(?:字体)?$/)))Object.assign(textPatch,{fontFamily:/无衬线|黑体/.test(m[1]!)?'sans':/等宽/.test(m[1]!)?'mono':'serif'})
   else if(/^(?:文字|标题)?(?:左对齐|右对齐|居中|中对齐)$/.test(s))Object.assign(textPatch,{align:s.includes('左')?'left':s.includes('右')?'right':'center'})
   else if(/^(?:文字|标题|字体)/.test(s)&&(m=textParts.match(/^(?:颜色)?(?:改为|改成|设为|为)?(.+)$/))&&color(m[1]!))Object.assign(textPatch,{color:color(m[1]!)})
   if(Object.keys(textPatch).length){
     if(range)fail('时间限定文字样式需关键帧，规则不能误改全局')
     const all=p.layers.filter(l=>l.kind==='text'),l=selected(p,c)?.kind==='text'?selected(p,c):all.length===1?all[0]:undefined
     const t=editable(l);for(const [k,v] of Object.entries(textPatch))intent(t.id+'|text|'+k,v)
     return [{op:'updateText',layerId:t.id,patch:textPatch}]
   }
   const bloom=/^(?:让)?(?:花朵)?(?:逐渐|慢慢)?(绽放|收拢|闭合)$|^保持克制$/.test(s)
   if(bloom&&range){
     const l=editable(scene(p)),key=numKey(l,c,'bloom'),d=key?descriptorOf(l,c.validation.registry)?.[key]:undefined
     if(l.kind!=='scene'||l.templateId!=='bloom-within'||!key||d?.kind!=='number'||!d.animatable)fail('当前模板没有已实现的花朵开合参数')
     const def=d as Extract<ParamDescriptor,{kind:'number'}>,closing=/收拢|闭合/.test(s)
     return ramp(l,{layerId:l.id,area:'param',key:key!},def.min,def.max,range,closing?def.max:def.min,closing||s==='保持克制'?def.min:def.max)
   }
   // Relative changes: exact percentages only. Generic particle/speed targets are
   // every supported visual layer's primary matching parameter, not arbitrary transforms.
   const rel=s.match(/^(减少|降低|放慢|减慢|增加)(?:一点)?(粒子数量|粒子|密度|动画速度|速度|动画|强度)(?:\s*(\d+(?:\.\d+)?)%)?$/)??s.match(/^(粒子数量|粒子|密度|动画速度|速度|强度)(减少|降低|放慢|减慢|增加)(?:\s*(\d+(?:\.\d+)?)%)?$/)
   if(rel){
     if(range)fail('相对参数调整需明确起止关键帧，不能将时间段解释为全局')
     const leading=/减少|降低|放慢|减慢|增加/.test(rel[1]!),verb=rel[leading?1:2]!,word=rel[leading?2:1]!,group=word==='动画'?'speed':groupLabels[word]!,pct=rel[3]?Number(rel[3]):35
     if(pct<0||pct>100)fail('相对变化百分比应在0–100%')
     const targets=p.layers.flatMap(l=>{const key=numKey(l,c,group);return key?[{l,key}]:[]})
     if(!targets.length)fail('当前没有匹配的可调参数')
     for(const {l,key} of targets){const d=descriptorOf(l,c.validation.registry)![key] as Extract<ParamDescriptor,{kind:'number'}>,v=assigned(l,key,d) as number,raw=v*(1+(verb==='增加'?1:-1)*pct/100)
       if(raw<d.min||raw>d.max)warnings.push(l.name+' / '+d.label+' 达到范围限制')
       batch.push(...set(l,key,round(clamp(raw,d.min,d.max))))
     }
     warnings.push('将相对表达解释为'+pct+'%的参数变化（默认 35%），保留原构图。');return batch
   }
   const mapping=s.match(/^(?:让)?(低频|中频|高频|节拍|总能量|能量|瞬态)(?:来)?(?:控制|驱动|联动|响应)(.+)$/)
   if(mapping){
     if(range)fail('映射不能限定时间范围；请配合图层范围')
     if(!p.audioAssetId)fail('当前没有音乐；请先导入音频')
     const feature:AudioFeatureKey=({'低频':'low','中频':'mid','高频':'high','节拍':'beatPulse','总能量':'energy','能量':'energy','瞬态':'onset'} as const)[mapping[1] as '低频']
     const ref=layerRef(p,c,mapping[2]!),l=editable(ref.layer),group=groupLabels[ref.rest],key=group?numKey(l,c,group):undefined,d=key?descriptorOf(l,c.validation.registry)?.[key]:undefined
     if(!key||d?.kind!=='number'||!d.animatable)fail('选中图层没有对应可联动数值参数')
     const n=d as Extract<ParamDescriptor,{kind:'number'}>,target:PropertyRef={layerId:l.id,area:'param',key:key!},prior=p.audioMappings.find(m=>targetKey(m.target)===targetKey(target))
     if(!c.analysis)warnings.push('当前尚无已分析音乐特征，映射仅在完成真实分析后产生响应。')
     return [{op:'putMapping',mapping:{id:prior?.id??id('map'),target,feature,mode:'add',amount:.2,clampMin:n.min,clampMax:n.max}}]
   }
   if(/^(?:整体|全局|背景)(?:偏|改为|改成|设为)(.+)$/.test(s)){
     if(range)fail('全局色不能按时间段修改')
     const shade=color(s.match(/^(?:整体|全局|背景)(?:偏|改为|改成|设为)(.+)$/)![1]!)
     if(!shade)fail('请指定明确颜色')
     const l=editable(scene(p)),key=tintKeys.find(k=>descriptorOf(l,c.validation.registry)?.[k]?.kind==='color')
     if(!key)fail('模板无对应主色参数，不能承诺全局调色')
     warnings.push('仅调整模板的 '+descriptorOf(l,c.validation.registry)![key!]!.label+'，不是对全部像素/素材做颜色分级。')
     return set(l,key!,shade!)
   }
   // Targeted layer edits. Unknown residual wording is explicitly unsupported.
   const ref=layerRef(p,c,s),rest=ref.rest,l=ref.layer
   if(!l)fail('请选择要修改的图层')
   const target=editable(l)
   const desc=descriptorOf(target,c.validation.registry)??{}
   const possible=Object.entries(desc).flatMap(([key,d])=>[{label:key,key},{label:d.label,key}]).sort((a,b)=>b.label.length-a.label.length)
   const resolve=(label:string)=>possible.find(x=>x.label===label)?.key??(groupLabels[label]?numKey(target,c,groupLabels[label]!):undefined)
   const relative=rest.match(/^(.+?)(减少|降低|放慢|减慢|增加)(\d+(?:\.\d+)?)%$/)
   if(relative){if(range)fail('按时间区间的相对参数变化需明确关键帧');const key=resolve(relative[1]!),d=key?desc[key]:undefined,pct=Number(relative[3]);if(!key||d?.kind!=='number'||pct<0||pct>100)fail('相对数值变化无效');const n=d as Extract<ParamDescriptor,{kind:'number'}>,v=assigned(target,key!,n) as number,raw=v*(1+(relative[2]==='增加'?1:-1)*pct/100);if(raw<n.min||raw>n.max)warnings.push('相对修改达到参数范围限制');return set(target,key!,round(clamp(raw,n.min,n.max)))}
   if((m=rest.match(new RegExp('^(.+?)从\\s*'+valPattern+'\\s*(?:渐变|过渡|变为|增加|减少)?(?:到|至|为)\\s*'+valPattern+'$')))){
     if(!range)fail('参数渐变需要明确起止时间')
     if(m[1]==='透明度')return ramp(target,{layerId:target.id,area:'transform',key:'opacity'},0,1,range!,valueOf(m[2]!),valueOf(m[3]!))
     const key=resolve(m[1]!),d=key?desc[key]:undefined;if(!key||d?.kind!=='number'||!d.animatable)fail('没有该可关键帧化数值参数')
     const n=d as Extract<ParamDescriptor,{kind:'number'}>;return ramp(target,{layerId:target.id,area:'param',key:key!},n.min,n.max,range!,valueOf(m[2]!),valueOf(m[3]!))
   }
   if(range&&/^(?:显示|出现|可见|仅显示)$/.test(rest)){intent(target.id+'|range',range);return [{op:'updateLayer',layerId:target.id,patch:{range,visible:true}}]}
   if(range)fail('时间段参数需要明确渐变起止值或图层显示区间，不会改成全局')
   if((m=rest.match(new RegExp('^透明度'+change+'?'+valPattern+'$')))){
     const opacity=valueOf(m[1]!);if(opacity<0||opacity>1)fail('透明度应在0–1或0–100%')
     if(hasTrack(p,{layerId:target.id,area:'transform',key:'opacity'}))fail('透明度已有关键帧')
     intent(target.id+'|opacity',opacity);return [{op:'updateLayer',layerId:target.id,patch:{transform:{...target.transform,opacity}}}]
   }
   if((m=rest.match(/^混合模式(?:改为|设为|为)(滤色|正片叠底|相加|加法|正常|normal|screen|multiply|add)$/))){
     const v=({'滤色':'screen','正片叠底':'multiply','相加':'add','加法':'add','正常':'normal'} as Record<string,BlendMode>)[m[1]!]??m[1] as BlendMode
     return [{op:'updateLayer',layerId:target.id,patch:{blendMode:v}}]
   }
   if((m=rest.match(new RegExp('^(?:颜色)?'+change+'?(.+)$')))&&color(m[1]!)){
     const key=tintKeys.find(k=>desc[k]?.kind==='color');if(!key)fail('目标图层没有主色参数');return set(target,key!,color(m[1]!)!)
   }
   // Prefer exact descriptor label/key over generic alias. Value must consume the whole tail.
   const explicit=rest.match(new RegExp('^(.+?)'+change+'(.+)$'))??rest.match(new RegExp('^(.+?)\\s*'+valPattern+'$'))
   if(explicit){const key=resolve(explicit[1]!.trim()),d=key?desc[key]:undefined;if(key&&d)return set(target,key,paramValue(explicit[2]!.trim(),d))}
   return fail('未识别明确可执行参数')
 }
 try{
   const pieces=clauses(prompt)
   if(pieces.length>30)fail('指令过多，请每次最多30个短句')
   for(const raw of pieces){
     const beforeOps=ops.length,beforeWarnings=warnings.length,previousWrites=new Map(written),previousActions=new Map(effectActions),previousRamps=new Map(ramps)
     try{
       let item=raw.trim()
       if(invalidPending){invalidPending=false;fail('前一个时间区间无法解析，未将此动作改为全局')}
       // "再/但/而且" are not silently interpreted when ambiguous or negated.
       item=item.replace(/^再(?=添加|加入|删除|减少|放慢)/,'')
       const r=rangePrefix(item,c),range=r.range??pending,note=r.note??rangeNote
       pending=undefined;rangeNote=undefined
       if(r.range&&!r.rest){pending=r.range;rangeNote=r.note;continue}
       const batch=apply(r.rest,range)
       if(batch.length)addBatch(batch)
       if(note&&batch.length)warnings.push(note)
       if(!batch.length&&warnings.length===beforeWarnings)warnings.push('已是目标状态：'+raw)
     }catch(e){
       const message=friendlyError(e)
       if(/^(?:音乐)?(?:副歌|高潮|高能量|高能)(?:候选|片段|区间|开始后|时|期间|内)*$/.test(raw)||new RegExp('^(?:(?:从|在)?'+CN+'(?:秒)?(?:到|至|[-～~—])'+CN+'秒(?:内|期间)?|(?:前|最后)'+CN+'秒)$').test(raw))invalidPending=true
       pending=undefined;rangeNote=undefined
       if(/冲突/.test(message))conflict=true
       ops.splice(beforeOps);warnings.splice(beforeWarnings);written.clear();for(const [k,v] of previousWrites)written.set(k,v);effectActions.clear();for(const [k,v] of previousActions)effectActions.set(k,v);ramps.clear();for(const [k,v] of previousRamps)ramps.set(k,v)
       unsupported.push(raw+'：'+message)
     }
   }
   if(pending)unsupported.push('时间段没有对应修改动作')
 }catch(e){unsupported.push(friendlyError(e))}
 if(written.get('composition')==='preserve'&&(written.has('canvas')||written.has('template'))){conflict=true;unsupported.push('切换模板/画布与保留原构图冲突')}
 if(conflict){ops.length=0;warnings.push('存在冲突，已取消整个修改计划；请明确唯一目标。')}
 if(warnings.length>30)warnings.splice(29,warnings.length-29,'更多提示已省略，请拆分请求。')
 return plan()
}
