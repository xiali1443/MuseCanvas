import {describe,test,expect,vi} from 'vitest'
import {evaluateProjectAt,silentFeatures} from '../../src/contracts'
import type {Asset,Effect,Layer,ParameterRegistry,Project,Scene} from '../../src/contracts'
import {PARAMETER_REGISTRY,IMPLEMENTED_EFFECT_IDS,IMPLEMENTED_TEMPLATE_IDS} from '../../src/renderer/registry'
import {ADVANCED_EFFECT_PARAMS} from '../../src/effects/advancedParams'
import {analyzePCM,sampleAt} from '../../src/analysis'
import {ProjectHistory} from '../../src/editor/projectModel'
import {planLocalIntent,previewAssistantPlan,confirmedOperations,createAssistantSuggestions,prepareModelRequest,requestModelPreview,createChatCompletionsAdapter} from '../../src/ai'
import type {AssistantValidation,IntentContext,ModelAdapter,ModelPayload} from '../../src/ai'
const actual:AssistantValidation={registry:PARAMETER_REGISTRY,supportedTemplateIds:new Set(IMPLEMENTED_TEMPLATE_IDS),supportedEffectIds:new Set(IMPLEMENTED_EFFECT_IDS)}
// Future capability fixture uses actual descriptors but explicit test-only activation.
const registry={...PARAMETER_REGISTRY,...ADVANCED_EFFECT_PARAMS,'bloom-within':Object.keys(PARAMETER_REGISTRY['bloom-within']).length?PARAMETER_REGISTRY['bloom-within']:{bloom:{kind:'number',label:'开合状态',default:.2,min:0,max:1,step:.05,animatable:true}}} as ParameterRegistry
const context:AssistantValidation={registry,supportedTemplateIds:new Set([...IMPLEMENTED_TEMPLATE_IDS,'deep-sea','bloom-within','afterglow-highway']),supportedEffectIds:new Set([...IMPLEMENTED_EFFECT_IDS,'rain','fireflies','dynamic-light','meteors','snow','spectrum'])}
const base=(id:string,name=id)=>({id,name,visible:true,locked:false,transform:{x:960,y:540,width:1920,height:1080,rotation:0,opacity:1},blendMode:'normal' as const,range:{start:0,end:30},params:{}})
const scene=(id:Scene['templateId']='deep-sea'):Scene=>({...base('scene-private','私密图层名称'),kind:'scene',templateId:id,seed:42})
const effect=(effectId:Effect['effectId']='rain',id='rain-private',locked=false):Effect=>({...base(id,'私密雨层'),kind:'effect',effectId,seed:17,locked})
const audio:Asset={id:'private-audio',kind:'audio',name:'私人曲目.wav',mime:'audio/wav',byteLength:2048,duration:30,source:'local'}
const photo:Asset={id:'private-cover',kind:'image',name:'未发布封面.png',mime:'image/png',byteLength:512,source:'local'}
const project=(layers:readonly Layer[]=[scene()],music=false):Project=>({schemaVersion:1,id:'private-project-id',revision:0,title:'不要外传的工程名',seed:9,canvas:{width:1920,height:1080,background:'#102030'},duration:30,audioAssetId:music?audio.id:null,assets:music?[audio]:[],layers,tracks:[],audioMappings:[],timeline:{loop:{enabled:false,start:0,end:30}}})
const make=(p:Project=project(),extra:Partial<IntentContext>={}):IntentContext=>({project:p,validation:context,...extra})
const run=(prompt:string,p:Project=project(),extra:Partial<IntentContext>={})=>{const c=make(p,extra),plan=planLocalIntent(prompt,c);return previewAssistantPlan(p,plan,c.validation)}
const f=(p:Project,id:Effect['effectId'])=>p.layers.find(l=>l.kind==='effect'&&l.effectId===id)
const withRain=()=>project([scene(),effect()])
const param=(p:Project,key:string,id:Effect['effectId']='rain')=>f(p,id)?.params[key]
const modelPlan=(ops:unknown[],unsupported:string[]=[])=>JSON.stringify({baseRevision:0,operations:ops,summary:'测试模型响应',warnings:[],unsupported})
const adapter=(out:string|((payload:ModelPayload,signal:AbortSignal)=>Promise<string>)):ModelAdapter=>({destination:'https://example.invalid/v1/chat/completions',model:'test-adapter',generate:typeof out==='string'?async()=>out:out})
const rate=24000,pcm=new Float32Array(rate*30)
for(let i=0;i<pcm.length;i++){const t=i/rate,amp=(t>=8&&t<15)?0.65:0.015;pcm[i]=amp*Math.sin(i/rate*2*Math.PI*220)}
const analysis=analyzePCM([pcm],rate)
describe('Chinese natural language → canonical transaction → actual evaluation',()=>{
 test('01 single rain',()=>expect(f(run('添加雨滴').after,'rain')).toBeDefined())
 test('02 compound',()=>{
  const r=run('给这张图片加入细雨和萤火虫，整体偏深蓝色，音乐副歌时出现流星',project([scene()],true),{analysis})
  expect(r.plan.unsupported).toEqual([]);expect(f(r.after,'rain')).toBeDefined();expect(f(r.after,'fireflies')).toBeDefined();expect(r.after.layers[0]?.params.waterColor).toBe('#102A48');expect(f(r.after,'meteors')?.range).toEqual({start:analysis.highEnergySegments[0]!.start,end:analysis.highEnergySegments[0]!.end});expect(r.plan.warnings.join()).toContain('并非副歌')
 })
 test('03 small rain',()=>expect(Number(param(run('添加细雨').after,'density'))).toBeLessThan(Number(registry.rain.density?.default)))
 test('04 speed',()=>expect(param(run('雨滴速度调到1.25',withRain()).after,'speed')).toBe(1.25))
 test('05 density',()=>expect(param(run('雨滴密度设为25%',withRain()).after,'density')).toBe(.25))
 test('06 invalid percent',()=>expect(run('雨滴密度设为120%',withRain()).canApply).toBe(false))
 test('07 negative speed',()=>expect(run('雨滴速度设为-0.2',withRain()).canApply).toBe(false))
 test('08 opacity',()=>expect(f(run('雨滴透明度调到40%',withRain()).after,'rain')?.transform.opacity).toBe(.4))
 test('09 RGB',()=>expect(param(run('雨滴颜色改为#AABBCC',withRain()).after,'color')).toBe('#AABBCC'))
 test('10 tinted light',()=>expect(param(run('添加淡蓝色动态光影').after,'color','dynamic-light')).toBe('#AFCFF3'))
 test('11 delete',()=>expect(f(run('删除雨滴',withRain()).after,'rain')).toBeUndefined())
 test('12 hide',()=>expect(f(run('隐藏雨滴',withRain()).after,'rain')?.visible).toBe(false))
 test('13 locked delete',()=>expect(run('删除雨滴',project([scene(),effect('rain','locked',true)])).canApply).toBe(false))
 test('14 ambiguous duplicate',()=>expect(run('雨滴速度改为0.5',project([scene(),effect(),effect('rain','r2')])).canApply).toBe(false))
 test('15 selected duplicate',()=>expect(run('雨滴速度改为0.5',project([scene(),effect(),effect('rain','r2')]),{selectedLayerId:'r2'}).after.layers[2]?.params.speed).toBe(.5))
 test('16 interval',()=>expect(f(run('10秒到20秒添加萤火虫').after,'fireflies')?.range).toEqual({start:10,end:20}))
 test('17 Chinese time',()=>expect(f(run('前十秒加入细雨').after,'rain')?.range).toEqual({start:0,end:10}))
 test('18 invalid interval split',()=>{const r=run('25秒到35秒，添加雨滴');expect(r.canApply).toBe(false);expect(r.plan.unsupported).toHaveLength(2)})
 test('19 unknown chorus split',()=>expect(run('副歌，出现流星').canApply).toBe(false))
 test('20 no audio',()=>expect(run('高潮时出现流星',project(),{analysis}).canApply).toBe(false))
 test('21 actual measured segment evaluation',()=>{
  const r=run('高潮时出现流星',project([scene()],true),{analysis}),l=f(r.after,'meteors')!,mid=(l.range.start+l.range.end)/2
  expect(mid).toBeGreaterThan(8);expect(mid).toBeLessThan(15)
  const show=(time:number)=>evaluateProjectAt(r.after,time,silentFeatures(time),registry).layers.find(x=>x.layer.id===l.id)?.visibleAtTime
  expect(show(0)).toBe(false);expect(show(mid)).toBe(true);expect(show(25)).toBe(false)
 })
 test('22 template switch',()=>expect(run('切换模板为花的独白').after.layers[0]).toMatchObject({templateId:'bloom-within'}))
 test('23 inactive template',()=>expect(run('切换模板为花的独白',project(),{validation:{...context,supportedTemplateIds:new Set(['deep-sea'])}}).canApply).toBe(false))
 test('24 inactive effect',()=>expect(run('添加流星',project(),{validation:{...context,supportedEffectIds:new Set(['rain'])}}).canApply).toBe(false))
 test('25 flower keyframes actual interpolation',()=>{
  const a=run('前五秒保持克制，10秒到20秒让花朵逐渐绽放，结尾慢慢收拢',project([scene('bloom-within')],true))
  expect(a.plan.unsupported).toEqual([]);const track=a.after.tracks[0]!,key=track.target.key,read=(t:number)=>evaluateProjectAt(a.after,t,silentFeatures(t),registry).layers[0]!.params[key]
  expect(track.frames.map(f=>f.time)).toEqual([0,5,10,20,27,30]);expect(Number(read(15))).toBeGreaterThan(Number(read(5)));expect(Number(read(30))).toBeLessThan(Number(read(20)))
 })
 test('26 numeric ramp',()=>expect(run('从5秒到15秒，雨滴密度从20%渐变到80%',withRain()).after.tracks[0]?.frames.map(f=>[f.time,f.value])).toEqual([[5,.2],[15,.8]]))
 test('27 scoped number no global',()=>expect(run('5秒到15秒雨滴速度改为1.2',withRain()).canApply).toBe(false))
 test('28 composition',()=>{const r=run('减少粒子，放慢动画，保留原来的构图，让它更适合安静的钢琴音乐。',withRain());expect(r.canApply).toBe(true);expect(r.requiresPartialConfirmation).toBe(true);expect(r.after.layers.map(l=>l.transform)).toEqual(withRain().layers.map(l=>l.transform))})
 test('29 relative50%',()=>expect(param(run('粒子数量减少50%',withRain()).after,'density')).toBeCloseTo(Number(registry.rain.density?.default)/2))
 test('30 portrait contain',()=>{const image:Layer={...base('image'),kind:'image',assetId:photo.id,fit:'cover'},p={...project([image]),assets:[photo]},r=run('把作品改为适合手机壁纸的竖版，保证主体不被裁切。',p);expect(r.after.canvas).toMatchObject({width:1080,height:1920});expect(r.after.layers[0]).toMatchObject({fit:'contain',transform:{x:540,y:960,width:1080,height:1920}})})
 test('31 quoted text punctuation',()=>expect(run('添加文字《潮汐，回声》').after.layers.at(-1)).toMatchObject({text:'潮汐，回声'}))
 test('32 text style',()=>{const p=run('添加文字《标题》').after,r=run('文字颜色改为金色，字号调到48，字体设为衬线，字重设为600，文字左对齐',p);expect(r.plan.unsupported).toEqual([]);expect(r.after.layers.at(-1)).toMatchObject({color:'#E8C47B',fontSize:48,fontFamily:'serif',fontWeight:600,align:'left'})})
 test('33 real audio mapping evaluation',()=>{const r=run('低频控制雨滴强度',project([scene(),effect()],true),{analysis});expect(r.after.audioMappings[0]).toMatchObject({feature:'low',target:{key:'strength'}});const val=(low:number)=>evaluateProjectAt(r.after,5,{...silentFeatures(5),low},registry).layers[1]!.params.strength;expect(Number(val(1))).toBeGreaterThan(Number(val(0)))})
 test('34 blend',()=>expect(f(run('雨滴混合模式改为滤色',withRain()).after,'rain')?.blendMode).toBe('screen'))
 test('35 vague',()=>expect(run('更高级更有氛围').canApply).toBe(false))
 test('36 effect conflict',()=>expect(run('添加雨滴，删除雨滴').canApply).toBe(false))
 test('37 value conflict',()=>expect(run('雨滴速度设为1，雨滴速度设为0.4',withRain()).canApply).toBe(false))
 test('38 composition conflict',()=>expect(run('改为竖版，保留原来的构图').canApply).toBe(false))
 test('39 code request',()=>expect(run('添加雨滴，执行JavaScript代码').canApply).toBe(false))
 test('40 negated addition',()=>expect(run('不要添加雨滴').canApply).toBe(false))
 test('41 unsupported residual',()=>expect(run('雨滴速度改为1.5同时导出图片',withRain()).canApply).toBe(false))
 test('42 partial approval',()=>{const p=project(),r=run('添加细雨，更有氛围',p);expect(r.requiresPartialConfirmation).toBe(true);expect(()=>confirmedOperations(r,p,context,{confirmed:true})).toThrow();expect(confirmedOperations(r,p,context,{confirmed:true,confirmedPartial:true})).toHaveLength(1)})
 test('43 whole undo redo history',()=>{const p=project(),h=new ProjectHistory(p,context),r=run('添加雨滴和萤火虫',p);expect(()=>confirmedOperations(r,p,context,{confirmed:false})).toThrow();h.commit(confirmedOperations(r,h.project,context,{confirmed:true}));expect(h.project.layers).toHaveLength(3);expect(h.project.revision).toBe(1);expect(h.undo().layers).toEqual(p.layers);expect(h.redo().layers).toHaveLength(3);expect(()=>confirmedOperations(r,h.project,context,{confirmed:true})).toThrow()})
 test('44 consecutive revisions',()=>{const p=run('添加雨滴').after,r=run('雨滴速度调到0.5',p);expect(r.after.revision).toBe(2);expect(param(r.after,'speed')).toBe(.5)})
 test('45 existing track edit',()=>{const p=run('5秒到15秒雨滴密度从10%渐变到80%',withRain()).after;expect(run('雨滴密度设为50%',p).canApply).toBe(false)})
 test('46 suggestions all executable',()=>{const c=make(),s=createAssistantSuggestions(c);expect(s.length).toBeGreaterThan(0);for(const o of s)expect(run(o.prompt,c.project).canApply).toBe(true)})
 test('47 actual active registry',()=>{const p=project([scene(IMPLEMENTED_TEMPLATE_IDS[0]!)]);expect(run('添加雨滴',p,{validation:actual}).canApply).toBe(IMPLEMENTED_EFFECT_IDS.includes('rain'))})
 test('48 frozen preview',()=>{const p=project(),r=run('添加雨滴',p);expect(Object.isFrozen(r.plan.operations)).toBe(true);expect(()=>confirmedOperations({...r},p,context,{confirmed:true})).toThrow()})
 test('49 wrong analysis duration',()=>expect(run('副歌时出现流星',project([scene()],true),{analysis:{...analysis,duration:60}}).canApply).toBe(false))
 test('50 locked canvas reflow',()=>expect(run('改为竖版',project([scene(),effect('rain','locked',true)])).canApply).toBe(false))
})
describe('untrusted plans and model mock (zero network)',()=>{
 const raw=(operations:unknown[]):unknown=>({baseRevision:0,operations,summary:'test',warnings:[],unsupported:[]})
 test('51 code op',()=>expect(()=>previewAssistantPlan(project(),raw([{op:'execute',code:'alert(1)'}]),context)).toThrow())
 test('52 asset op',()=>expect(()=>previewAssistantPlan(project(),raw([{op:'setAudio',assetId:null,duration:30}]),context)).toThrow())
 test('53 lock op',()=>expect(()=>previewAssistantPlan(withRain(),raw([{op:'updateLayer',layerId:'rain-private',patch:{locked:true}}]),context)).toThrow())
 test('54 unknown param',()=>expect(()=>previewAssistantPlan(withRain(),raw([{op:'setParam',layerId:'rain-private',key:'fake',value:1}]),context)).toThrow())
 test('55 duplicate writes',()=>expect(()=>previewAssistantPlan(withRain(),raw([{op:'setParam',layerId:'rain-private',key:'speed',value:.5},{op:'setParam',layerId:'rain-private',key:'speed',value:1.5}]),context)).toThrow(/冲突/))
 test('56 accessor',()=>{const v=raw([]) as Record<string,unknown>;let calls=0;Object.defineProperty(v,'summary',{enumerable:true,get(){calls++;return 'bad'}});expect(()=>previewAssistantPlan(project(),v,context)).toThrow();expect(calls).toBe(0)})
 test('57 no approval',async()=>{const generate=vi.fn(async()=>modelPlan([])),p=make(),r=prepareModelRequest('添加雨滴',p,adapter(generate));await expect(requestModelPreview(r,p,{approved:false})).rejects.toThrow();expect(generate).not.toHaveBeenCalled()})
 test('58 minimized aliases and actual preview',async()=>{const p=make(project([scene(),effect()],true),{analysis}),generate=vi.fn(async(payload:ModelPayload)=>{const json=JSON.stringify(payload);for(const secret of ['private-project-id','不要外传','私人曲目','rain-private','私密图层','私密雨层','private-audio','scene-private','waveform','Float32Array'])expect(json).not.toContain(secret);return modelPlan([{op:'setParam',layerId:'layer-2',key:'speed',value:.75}])});const request=prepareModelRequest('调慢雨滴',p,adapter(generate)),r=await requestModelPreview(request,p,{approved:true});expect(param(r.after,'speed')).toBe(.75);expect(param(p.project,'speed')).toBeUndefined();await expect(requestModelPreview(request,p,{approved:true})).rejects.toThrow();expect(generate).toHaveBeenCalledTimes(1)})
 test('59 stale request',async()=>{const generate=vi.fn(async()=>modelPlan([])),p=make(),r=prepareModelRequest('添加细雨',p,adapter(generate)),next=make(run('添加细雨').after);await expect(requestModelPreview(r,next,{approved:true})).rejects.toThrow();expect(generate).not.toHaveBeenCalled()})
 test('60 timeout',async()=>{const p=make(),r=prepareModelRequest('添加细雨',p,adapter(()=>new Promise(()=>{})));await expect(requestModelPreview(r,p,{approved:true,timeoutMs:20})).rejects.toThrow('超时')})
 test('61 cancellation',async()=>{const generate=vi.fn(async()=>modelPlan([])),p=make(),r=prepareModelRequest('添加细雨',p,adapter(generate)),ctrl=new AbortController();ctrl.abort();await expect(requestModelPreview(r,p,{approved:true,signal:ctrl.signal})).rejects.toThrow('取消');expect(generate).not.toHaveBeenCalled()})
 test('62 invalid JSON',async()=>{const p=make(),r=prepareModelRequest('添加细雨',p,adapter('<not-json>'));await expect(requestModelPreview(r,p,{approved:true})).rejects.toThrow('JSON')})
 test('63 unauthorized alias',async()=>{const p=make(withRain()),r=prepareModelRequest('改雨层',p,adapter(modelPlan([{op:'setParam',layerId:'rain-private',key:'speed',value:.2}])));await expect(requestModelPreview(r,p,{approved:true})).rejects.toThrow('未知对象')})
 test('64 new layer alias',async()=>{const p=make(),r=prepareModelRequest('添加雨层',p,adapter(modelPlan([{op:'addLayer',layer:{...effect('rain','new-rain'),name:'雨滴'}},{op:'setParam',layerId:'new-rain',key:'speed',value:.7}])));const result=await requestModelPreview(r,p,{approved:true});expect(f(result.after,'rain')?.id).toMatch(/^model-layer-/);expect(param(result.after,'speed')).toBe(.7)})
 test('65 actual HTTP adapter mock',async()=>{const f=vi.fn(async(_url:RequestInfo|URL,init?:RequestInit)=>{expect(init?.credentials).toBe('omit');expect(init?.redirect).toBe('error');expect(init?.headers).toMatchObject({Authorization:'Bearer fake-test-key'});expect(init?.body).not.toContain('fake-test-key');return new Response(JSON.stringify({choices:[{message:{content:modelPlan([])},finish_reason:'stop'}]}),{status:200})});const a=createChatCompletionsAdapter({endpoint:'https://example.invalid/v1/chat/completions',model:'test-model',apiKey:'fake-test-key',fetchImpl:f as typeof fetch}),p=make(),r=prepareModelRequest('调整颜色',p,a);expect(JSON.stringify(r)).not.toContain('fake-test-key');expect(f).not.toHaveBeenCalled();await requestModelPreview(r,p,{approved:true});expect(f).toHaveBeenCalledTimes(1)})
 test('66 insecure endpoint',()=>{for(const endpoint of ['http://example.invalid','https://a:b@example.invalid/','https://example.invalid/?key=secret','javascript:alert(1)'])expect(()=>createChatCompletionsAdapter({endpoint,model:'test'})).toThrow()})
 test('67 HTTP error no body',async()=>{const fetcher=vi.fn(async()=>new Response('private secret',{status:401}));const p=make(),a=createChatCompletionsAdapter({endpoint:'https://example.invalid',model:'test',fetchImpl:fetcher as typeof fetch}),r=prepareModelRequest('修改图片',p,a);await expect(requestModelPreview(r,p,{approved:true})).rejects.toThrow('HTTP 401')})
 test('68 invalid model param',async()=>{const p=make(withRain()),r=prepareModelRequest('速度',p,adapter(modelPlan([{op:'setParam',layerId:'layer-2',key:'speed',value:99}])));await expect(requestModelPreview(r,p,{approved:true})).rejects.toThrow();expect(param(p.project,'speed')).toBeUndefined()})
 test('69 malformed model refs',async()=>{const p=make(),r=prepareModelRequest('关键帧',p,adapter(modelPlan([{op:'upsertKeyframe',trackId:'new-track',target:null,frame:null}])));await expect(requestModelPreview(r,p,{approved:true})).rejects.toThrow()})
 test('70 prototype pollution',async()=>{const p=make(),r=prepareModelRequest('调整',p,adapter('{"baseRevision":0,"summary":"","warnings":[],"unsupported":[],"operations":[{"op":"setParam","layerId":"layer-1","key":"__proto__","value":{"__proto__":{"polluted":1}}}]}'));await expect(requestModelPreview(r,p,{approved:true})).rejects.toThrow();expect(({} as {polluted?:unknown}).polluted).toBeUndefined()})
})
describe('additional boundary regression',()=>{
 test('71 overlapping keyframes reject whole plan',()=>expect(run('前十秒保持克制，8秒到15秒花朵逐渐绽放',project([scene('bloom-within')])).canApply).toBe(false))
 test('72 targeted relative',()=>expect(param(run('雨滴速度降低30%',withRain()).after,'speed')).toBeCloseTo(.7))
 test('73 duplicate effect in one phrase not repeated',()=>expect(run('添加雨和雨滴').canApply).toBe(false))
 test('74 unanalysed model chorus blocked before prepare',()=>{const gen=vi.fn(async()=>modelPlan([]));expect(()=>prepareModelRequest('副歌时添加流星',make(),adapter(gen))).toThrow();expect(gen).not.toHaveBeenCalled()})
 test('75 existing small rain now adjusts actual density',()=>expect(Number(param(run('添加小雨',withRain()).after,'density'))).toBeLessThan(Number(registry.rain.density?.default)))
})
describe('numeric evidence / ambiguous JSON',()=>{
 test('76 measured sampleAt influences mapped real parameter',()=>{
   const r=run('总能量控制雨滴强度',project([scene(),effect()],true),{analysis}),at=(t:number)=>Number(evaluateProjectAt(r.after,t,sampleAt(analysis,t),registry).layers[1]!.params.strength)
   expect(at(10)).toBeGreaterThan(at(1));console.info('AI measured oracle',JSON.stringify({segments:analysis.highEnergySegments,quietEnergy:sampleAt(analysis,1).energy,strongEnergy:sampleAt(analysis,10).energy,quietStrength:at(1),strongStrength:at(10)}))
 })
 test('77 duplicate JSON keys rejected',async()=>{const p=make(),r=prepareModelRequest('调整',p,adapter('{"baseRevision":0,"operations":[],"operations":[],"summary":"","warnings":[],"unsupported":[]}'));await expect(requestModelPreview(r,p,{approved:true})).rejects.toThrow('重复字段')})
 test('78 escaped duplicate keys rejected',async()=>{const p=make(),r=prepareModelRequest('调整',p,adapter('{"baseRevision":0,"operations":[],"summary":"","summar\\u0079":"","warnings":[],"unsupported":[]}'));await expect(requestModelPreview(r,p,{approved:true})).rejects.toThrow('重复字段')})
})
