import { assertCommand, assertProject } from '../contracts'
import type { Command, Project, PropertyRef } from '../contracts'
import { AI_MAX_OPERATIONS, AssistantError, equal, previewAssistantPlan, requireCapabilities, snapshot } from './preview'
import type { AssistantPreview } from './preview'
import { isBlockedPrompt, measuredSegments, validatePrompt } from './local'
import type { IntentContext } from './local'

/** Generic adapter returns strict plan JSON, not markdown or an arbitrary object.
 * No global fetch is used until the one-shot request is explicitly approved. */
export type ModelPayload=Readonly<{prompt:string;context:Readonly<Record<string,unknown>>;instructions:string}>
export interface ModelAdapter {
 readonly destination:string
 readonly model:string
 generate(payload:ModelPayload,signal:AbortSignal):Promise<string>
}
export const MODEL_INSTRUCTIONS=`你是MuseCanvas视觉参数规划器，仅返回一个合法JSON对象，不返回Markdown/脚本。
对象必须是 {baseRevision,operations,summary,warnings,unsupported}，baseRevision使用context.baseRevision，最多64个操作，warnings/unsupported分别最多30个简短中文字符串。
只允许这些Command：setCanvas{canvas:{width,height,background},reflow:'preserve-relative'|'preserve-pixels'}；
setTemplate{layerId,templateId,params,seed}；setParam{layerId,key,value}；addLayer{layer,index?}；removeLayer{layerId}；updateLayer{layerId,patch}；updateText{layerId,patch}；updateImage{layerId,patch:{fit}}；reorderLayer{layerId,index}；upsertKeyframe{trackId,target,frame}；removeKeyframe{trackId,frameId}；putMapping{mapping}；removeMapping{mappingId}；updateTimeline{timeline:{loop:{enabled,start,end}}}。每个操作必须包含op字段。
只使用context列出的实际模板/特效及参数描述。已存在ID必须用context的别名；新图层、轨道、关键帧、映射ID以new-开头且同类唯一。不得修改锁定图层、工程标题、素材、媒体/歌词关联、音频、网络、文件、代码。新增图层仅scene/effect/text；基础字段{id,name,visible,locked:false,transform:{x,y,width,height,rotation,opacity},blendMode:'normal'|'screen'|'multiply'|'add',range:{start,end},params:{},kind}；scene需templateId,seed；effect需effectId,seed；text需text,fontFamily:'sans'|'serif'|'mono',fontSize,fontWeight:400|500|600|700,letterSpacing,color,align:'left'|'center'|'right',stroke,strokeWidth,shadowColor,shadowBlur。场景在最底层。updateLayer.patch仅name/visible/transform/blendMode/range。updateText.patch仅text/fontFamily/fontSize/fontWeight/letterSpacing/color/align/stroke/strokeWidth/shadowColor/shadowBlur/lyricAnimation。
时间单位秒，关键帧时间精确到毫秒，范围在duration内。target={layerId,area:'param'|'transform'|'text',key}；frame={id,time,value,easing:'hold'|'linear'|'ease-in'|'ease-out'|'ease-in-out'}；mapping={id,target,feature:'energy'|'low'|'mid'|'high'|'onset'|'beatPulse',amount:0..1,mode:'add'|'multiply',clampMin,clampMax}。所有参数类型/范围/animatable从registry读取，不猜测。色值#RRGGBB。没有真实音乐候选区间时不要猜测高潮或副歌；有候选也只能描述为高能量候选并提示确认。无法理解、含冲突、无权限的需求明确列入unsupported；冲突不得提出任何操作。不要声称已执行。 `

type Kind='layer'|'track'|'frame'|'mapping'
type Maps=Record<Kind,Map<string,string>>
const mapKinds:Kind[]=['layer','track','frame','mapping']
function makeAliases(p:Project){
 const maps:Maps={layer:new Map(),track:new Map(),frame:new Map(),mapping:new Map()}
 const add=(k:Kind,id:string)=>{const alias=k+'-'+(maps[k].size+1);maps[k].set(alias,id);return alias}
 const target=(t:PropertyRef)=>({...t,layerId:[...maps.layer].find(([,id])=>id===t.layerId)![0]})
 const layers=p.layers.map(l=>{const id=add('layer',l.id)
   return {id,kind:l.kind,visible:l.visible,locked:l.locked,transform:l.transform,blendMode:l.blendMode,range:l.range,params:l.params,
     ...(l.kind==='scene'?{templateId:l.templateId,seed:l.seed}:l.kind==='effect'?{effectId:l.effectId,seed:l.seed}:l.kind==='image'?{fit:l.fit}:{fontFamily:l.fontFamily,fontSize:l.fontSize,fontWeight:l.fontWeight,letterSpacing:l.letterSpacing,color:l.color,align:l.align,stroke:l.stroke,strokeWidth:l.strokeWidth,shadowColor:l.shadowColor,shadowBlur:l.shadowBlur})}
 })
 const tracks=p.tracks.map(t=>({id:add('track',t.id),target:target(t.target),frames:t.frames.map(f=>({...f,id:add('frame',f.id)}))}))
 const audioMappings=p.audioMappings.map(m=>({...m,id:add('mapping',m.id),target:target(m.target)}))
 return {maps,layers,tracks,audioMappings}
}
export type PreparedModelRequest=Readonly<{destination:string;model:string;payload:ModelPayload;notice:string}>
type PreparedPrivate={project:Project;maps:Maps;adapter:ModelAdapter}
const pending=new WeakMap<PreparedModelRequest,PreparedPrivate>()
function immutable<T>(x:T):T{if(x&&typeof x==='object'){for(const child of Object.values(x))immutable(child);Object.freeze(x)}return x}
export function prepareModelRequest(prompt:string,c:IntentContext,adapter:ModelAdapter):PreparedModelRequest{
 validatePrompt(prompt);requireCapabilities(c.validation);assertProject(c.project,c.validation)
 if(isBlockedPrompt(prompt))throw new AssistantError('此请求超出视觉参数规划权限，不会发送给模型')
 if(/副歌|高潮|高能量/.test(prompt)&&!measuredSegments(c).length)throw new AssistantError('没有当前音乐的高能量候选，请先分析音乐或改用明确秒数，不会将副歌时间交由模型猜测')
 if(!adapter||typeof adapter.generate!=='function'||typeof adapter.destination!=='string'||!adapter.destination||typeof adapter.model!=='string'||!adapter.model)throw new AssistantError('尚未配置真实模型适配器')
 const a=makeAliases(c.project),supportedIds=[...c.validation.supportedTemplateIds,...c.validation.supportedEffectIds]
 const registry=Object.fromEntries(supportedIds.map(k=>[k,c.validation.registry[k as keyof typeof c.validation.registry]]))
 // No user filenames, titles, lyrics, layer names, persistent IDs, Blob, audio
 // frames or waveform. Explicitly include only numeric high-energy candidates.
 const context={baseRevision:c.project.revision,canvas:c.project.canvas,duration:c.project.duration,hasAudio:c.project.audioAssetId!==null,
   layers:a.layers,tracks:a.tracks,audioMappings:a.audioMappings,timeline:c.project.timeline,
   selectedLayerId:[...a.maps.layer].find(([,id])=>id===c.selectedLayerId)?.[0]??null,
   templates:[...c.validation.supportedTemplateIds],effects:[...c.validation.supportedEffectIds],registry,highEnergyCandidates:measuredSegments(c)}
 const payload:ModelPayload=snapshot({prompt,context,instructions:MODEL_INSTRUCTIONS})
 if(JSON.stringify(payload).length>200_000)throw new AssistantError('工程结构过大，请使用离线规则或精简工程后再尝试')
 const request=immutable({destination:adapter.destination,model:adapter.model,payload,notice:'仅在明确确认后发送此处列出的文字和参数。第三方模型可能保留请求并按其规则计费；不发送素材文件、歌词、工程标题或真实工程/图层标识。'})
 pending.set(request,{project:snapshot(c.project),maps:a.maps,adapter})
 return request
}
/** JSON.parse itself accepts duplicate object members. Reject that ambiguity
 * before any output can be translated. The preceding parse guarantees grammar. */
function rejectDuplicateMembers(raw:string){
 let i=0
 const ws=()=>{while(i<raw.length&&/\s/.test(raw[i]!))i++}
 function quoted(){const from=i++;while(i<raw.length){const ch=raw[i++]!;if(ch==='\\')i++;else if(ch==='"')break}return JSON.parse(raw.slice(from,i)) as string}
 function visit(depth:number){
   if(depth>24)throw new AssistantError('模型输出结构过深')
   ws();const ch=raw[i]
   if(ch==='{'){
     i++;ws();const keys=new Set<string>()
     if(raw[i]==='}'){i++;return}
     while(i<raw.length){ws();const key=quoted();if(keys.has(key))throw new AssistantError('模型JSON存在重复字段：'+key.slice(0,60));keys.add(key);ws();i++;visit(depth+1);ws();const delim=raw[i++];if(delim==='}')return}
   }else if(ch==='['){
     i++;ws();if(raw[i]===']'){i++;return}
     while(i<raw.length){visit(depth+1);ws();const delim=raw[i++];if(delim===']')return}
   }else if(ch==='"')quoted()
   else{while(i<raw.length&&!/[\s,}\]]/.test(raw[i]!))i++}
 }
 visit(0)
}
function translatePlan(raw:string,p:Project,aliases:Maps):unknown{
 if(typeof raw!=='string'||raw.length>100_000)throw new AssistantError('模型输出必须是100KB以内的JSON文本')
 let obj:unknown
 try{obj=JSON.parse(raw)}catch{throw new AssistantError('模型未返回有效JSON，请重试或切换离线规则')}
 rejectDuplicateMembers(raw)
 if(!obj||typeof obj!=='object'||Array.isArray(obj))throw new AssistantError('无效模型计划')
 const v=obj as Record<string,unknown>
 if(Object.keys(v).length!==5||!['baseRevision','operations','summary','warnings','unsupported'].every(k=>Object.hasOwn(v,k))||v.baseRevision!==p.revision||!Array.isArray(v.operations)||v.operations.length>AI_MAX_OPERATIONS)throw new AssistantError('模型计划结构或版本无效')
 // Check whole response before alias translation; reject prototype keys/depth and
 // arbitrary arrays/fields in the canonical reducer as well.
 let n=0
 function inspect(x:unknown,depth=0){if(++n>20000||depth>24)throw new AssistantError('模型输出结构过大');if(x&&typeof x==='object'){for(const [k,val] of Object.entries(x)){if(['__proto__','prototype','constructor'].includes(k))throw new AssistantError('模型输出含非法字段');inspect(val,depth+1)}}else if(typeof x==='number'&&!Number.isFinite(x))throw new AssistantError('模型输出含无效数值')}
 inspect(v)
 const used=new Set(mapKinds.flatMap(k=>[...aliases[k].values()]))
 let next=0
 const resolve=(k:Kind,alias:unknown,allowNew=false):string=>{
   if(typeof alias!=='string')throw new AssistantError('无效结构化对象标识')
   const old=aliases[k].get(alias);if(old)return old
   if(!allowNew||!/^new-[a-zA-Z0-9_-]{1,48}$/.test(alias))throw new AssistantError('模型使用了未知对象标识')
   let id:string;do{id='model-'+k+'-'+p.revision+'-'+ ++next}while(used.has(id))
   aliases[k].set(alias,id);used.add(id);return id
 }
 const target=(ref:PropertyRef):PropertyRef=>({...ref,layerId:resolve('layer',ref?.layerId)})
 const operations:Command[]=v.operations.map((value:unknown)=>{
   assertCommand(value);const op=value
   switch(op.op){
     case'putAsset':case'removeAsset':case'setAudio':case'setSceneCover':case'setLyrics':case'setTitle':throw new AssistantError('模型请求了禁用操作')
     case'addLayer':{
       if(!op.layer||typeof op.layer!=='object'||!['scene','effect','text'].includes(op.layer.kind))throw new AssistantError('模型不能自行添加素材图层')
       if(aliases.layer.has(op.layer.id))throw new AssistantError('模型重复使用图层标识')
       return {...op,layer:{...op.layer,id:resolve('layer',op.layer.id,true)}}
     }
     case'setTemplate':case'setParam':case'updateLayer':case'updateImage':case'updateText':case'reorderLayer':case'removeLayer':return {...op,layerId:resolve('layer',op.layerId)}
     case'upsertKeyframe':return {...op,trackId:resolve('track',op.trackId,true),target:target(op.target),frame:{...op.frame,id:resolve('frame',op.frame?.id,true)}}
     case'removeKeyframe':return {...op,trackId:resolve('track',op.trackId),frameId:resolve('frame',op.frameId)}
     case'putMapping':return {...op,mapping:{...op.mapping,id:resolve('mapping',op.mapping?.id,true),target:target(op.mapping?.target)}}
     case'removeMapping':return {...op,mappingId:resolve('mapping',op.mappingId)}
     case'setCanvas':case'updateTimeline':return op
   }
 })
 return {...v,operations}
}
/** One explicit authorization per prepared payload. Nothing is persisted and no
 * retries/fallback network requests occur. Model output is only a transaction preview. */
export async function requestModelPreview(request:PreparedModelRequest,current:IntentContext,options:{approved:boolean;signal?:AbortSignal;timeoutMs?:number}):Promise<AssistantPreview>{
 if(options.approved!==true)throw new AssistantError('尚未授权发送本次真实模型请求')
 const data=pending.get(request);if(!data)throw new AssistantError('此请求无效或已使用，请重新准备')
 if(!equal(data.project,current.project))throw new AssistantError('工程已变化，请重新准备模型请求')
 if(data.adapter.destination!==request.destination||data.adapter.model!==request.model)throw new AssistantError('模型配置已变化，请重新确认')
 // Confirm sanitized payload still matches current capabilities, selection and
 // analysis, not only revision. The unsent comparison request is dropped.
 const check=prepareModelRequest(request.payload.prompt,current,data.adapter)
 pending.delete(check)
 if(!equal(check.payload,request.payload))throw new AssistantError('工程上下文已变化，请重新确认请求')
 const timeout=options.timeoutMs??15000
 if(!Number.isFinite(timeout)||timeout<10||timeout>60000)throw new AssistantError('模型超时应为10–60000毫秒')
 const abort=new AbortController(),onAbort=()=>abort.abort(new AssistantError('已取消模型请求'))
 if(options.signal?.aborted)onAbort();else options.signal?.addEventListener('abort',onAbort,{once:true})
 const timer=setTimeout(()=>abort.abort(new AssistantError('真实模型请求超时')),timeout)
 let rejectAbort:((reason:unknown)=>void)|undefined
 const cancelled=new Promise<never>((_,reject)=>{rejectAbort=reject})
 const onCancelled=()=>rejectAbort?.(abort.signal.reason)
 abort.signal.addEventListener('abort',onCancelled,{once:true})
 try{
   if(abort.signal.aborted)throw abort.signal.reason
   pending.delete(request)
   const raw=await Promise.race([Promise.resolve().then(()=>{abort.signal.throwIfAborted();return data.adapter.generate(request.payload,abort.signal)}),cancelled])
   if(abort.signal.aborted)throw abort.signal.reason
   const plan=translatePlan(raw,data.project,data.maps) as {warnings:unknown;summary:unknown;[k:string]:unknown}
   if(/副歌|高潮|高能量/.test(request.payload.prompt)&&Array.isArray(plan.warnings)&&plan.warnings.length<=30){if(plan.warnings.length===30)plan.warnings.pop();plan.warnings.push('本地分析只提供高能量候选（并非副歌识别），请核对预览中的具体秒数。')}
   return previewAssistantPlan(current.project,plan,current.validation)
 }catch(error){
   // Don't echo a service's error body or arbitrary secret-bearing exception.
   if(error instanceof AssistantError)throw error
   throw new AssistantError('真实模型请求或结构校验失败；没有修改工程')
 }finally{clearTimeout(timer);options.signal?.removeEventListener('abort',onAbort);abort.signal.removeEventListener('abort',onCancelled)}
}
/** Standard JSON chat-completions-compatible endpoint; user configures full URL,
 * model and (optional for self-hosted) key. In-memory closure only, no credentials
 * in project, history or storage. CORS/HTTP failures are not bypassed. */
export function createChatCompletionsAdapter(config:{endpoint:string;model:string;apiKey?:string;fetchImpl?:typeof fetch}):ModelAdapter{
 let url:URL
 try{url=new URL(config.endpoint)}catch{throw new AssistantError('请输入完整模型端点URL')}
 const local=url.hostname==='localhost'||url.hostname==='127.0.0.1'||url.hostname==='[::1]'
 if((url.protocol!=='https:'&&!(local&&url.protocol==='http:'))||url.username||url.password||url.search||url.hash)throw new AssistantError('端点须为HTTPS（或本机HTTP），不得在URL内含凭证、查询或片段')
 const model=config.model.trim(),key=config.apiKey??''
 if(!model||model.length>200||key.length>4096||/[\r\n]/.test(key))throw new AssistantError('模型名称或密钥格式无效')
 const destination=url.href,fetcher=config.fetchImpl??globalThis.fetch
 if(typeof fetcher!=='function')throw new AssistantError('当前环境不支持模型请求')
 return Object.freeze({destination,model,async generate(payload:ModelPayload,signal:AbortSignal){
   const headers:Record<string,string>={'Content-Type':'application/json'};if(key)headers.Authorization='Bearer '+key
   const response=await fetcher(destination,{method:'POST',headers,signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',body:JSON.stringify({model,messages:[{role:'system',content:payload.instructions},{role:'user',content:JSON.stringify({prompt:payload.prompt,context:payload.context})}],response_format:{type:'json_object'},max_tokens:4096,stream:false})})
   if(!response.ok)throw new AssistantError('模型服务拒绝请求（HTTP '+response.status+'）；请检查授权、模型和额度')
   const limit=512*1024
   if(Number(response.headers.get('content-length'))>limit||!response.body)throw new AssistantError('模型响应过大或为空')
   const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let responseText='',size=0
   try{while(true){signal.throwIfAborted();const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>limit)throw new AssistantError('模型响应超过512KiB');responseText+=decoder.decode(part.value,{stream:true})}responseText+=decoder.decode()}
   finally{void reader.cancel().catch(()=>{});reader.releaseLock()}
   let result:unknown
   try{result=JSON.parse(responseText)}catch{throw new AssistantError('模型服务响应不是JSON')}
   const data=result as {choices?:{message?:{content?:unknown};finish_reason?:unknown}[]}
   const choice=data?.choices?.[0],content=choice?.message?.content
   if(typeof content!=='string'||choice?.finish_reason==='length'||choice?.finish_reason==='content_filter')throw new AssistantError('模型没有返回完整结构化文本')
   return content
 }})
}
