import {SongAIError,freezeData} from './profile'
export type SongServiceConfig=Readonly<{endpoint:string;model:string;apiKey?:string;fetchImpl?:typeof fetch}>
export type SongRequestOptions=Readonly<{approved:boolean;signal?:AbortSignal;timeoutMs?:number}>
export type PreparedSongRequest=Readonly<{destination:string;model:string;body:string;notice:string}>
type Pending={fetcher:typeof fetch;headers:Readonly<Record<string,string>>;request:PreparedSongRequest}
const requests=new WeakMap<PreparedSongRequest,Pending>()
export function serviceConfig(config:SongServiceConfig){
 let url:URL
 try{url=new URL(config.endpoint)}catch{throw new SongAIError('请输入完整的服务端点URL')}
 const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname)
 if((url.protocol!=='https:'&&!(local&&url.protocol==='http:'))||url.username||url.password||url.search||url.hash||url.href.length>2048)throw new SongAIError('端点仅允许HTTPS或本机HTTP，不允许URL中的凭证、查询参数或片段')
 if(typeof config.model!=='string'||!config.model.trim()||config.model.length>200||/[\u0000-\u001f\u007f]/.test(config.model))throw new SongAIError('模型名称无效')
 const apiKey=config.apiKey??''
 if(typeof apiKey!=='string'||apiKey.length>4096||/[^\x21-\x7e]/.test(apiKey))throw new SongAIError('密钥格式无效')
 // WebIDL window.fetch must not be called as a property of our pending
 // request object. Bind the real global receiver while keeping injected test
 // implementations as supplied; both text and image paths share this runner.
 const nativeFetch=globalThis.fetch
 const fetcher=config.fetchImpl??(typeof nativeFetch==='function'?nativeFetch.bind(globalThis):undefined)
 if(typeof fetcher!=='function')throw new SongAIError('此环境不支持模型请求')
 return {destination:url.href,model:config.model.trim(),headers:Object.freeze({'Content-Type':'application/json',...(apiKey?{Authorization:'Bearer '+apiKey}:{})}),fetcher}
}
/** Exact request body string is shared by confirmation UI and fetch. Only
 * identity-retained immutable prepared objects can use private auth headers.
 * No persistence, no automatic retry, no redirects/ambient credentials. */
export function makeSongRequest<T extends object>(service:ReturnType<typeof serviceConfig>,body:unknown,notice:string,extra:T):Readonly<PreparedSongRequest&T>{
 const request=freezeData({...extra,destination:service.destination,model:service.model,body:JSON.stringify(body),notice})
 requests.set(request,{request,fetcher:service.fetcher,headers:service.headers});return request
}
export function discardSongRequest(prepared:PreparedSongRequest){requests.delete(prepared)}
/** JSON.parse guarantees grammar, but accepts duplicates. Refuse ambiguous
 * object keys and dangerous member names before using parsed response. */
export function parseStrictJSON(raw:string,maxLength:number):unknown{
 if(typeof raw!=='string'||raw.length>maxLength)throw new SongAIError('服务JSON响应过大')
 let parsed:unknown
 try{parsed=JSON.parse(raw)}catch{throw new SongAIError('服务未返回有效JSON')}
 let i=0,n=0
 const ws=()=>{while(i<raw.length&&/\s/.test(raw[i]!))i++}
 const str=()=>{const start=i++;while(i<raw.length){const c=raw[i++]!;if(c==='\\')i++;else if(c==='"')break}return raw.slice(start,i)}
 const visit=(depth:number)=>{
  if(depth>24||++n>50000)throw new SongAIError('服务JSON结构超出处理范围')
  ws();const c=raw[i]
  if(c==='{'){
   i++;ws();const seen=new Set<string>();if(raw[i]==='}'){i++;return}
   while(i<raw.length){ws();const key=JSON.parse(str()) as string;if(seen.has(key)||['__proto__','constructor','prototype'].includes(key))throw new SongAIError('服务JSON存在重复或禁止字段')
    seen.add(key);ws();i++;visit(depth+1);ws();if(raw[i++]==='}')return}
  }else if(c==='['){
   i++;ws();if(raw[i]===']'){i++;return}
   while(i<raw.length){visit(depth+1);ws();if(raw[i++]===']')return}
  }else if(c==='"'){i++;while(i<raw.length){const s=raw[i++]!;if(s==='\\')i++;else if(s==='"')break}}
  else{while(i<raw.length&&!/[\s,}\]]/.test(raw[i]!))i++}
 }
 visit(0);return parsed
}
async function readJSON(response:Response,maxBytes:number,signal:AbortSignal):Promise<unknown>{
 const stop=()=>{void response.body?.cancel().catch(()=>{})}
 if(!response.ok){
  stop()
  if(response.status===401||response.status===403)throw new SongAIError('服务拒绝授权，请检查服务配置与密钥')
  if(response.status===429)throw new SongAIError('服务请求额度或频率受限，请核对配置')
  throw new SongAIError('服务请求失败（HTTP '+response.status+'）')
 }
 if(!/^(?:application\/json|application\/[a-zA-Z0-9!#$&^_.+-]+\+json)(?:\s*;|$)/i.test(response.headers.get('Content-Type')??'')){stop();throw new SongAIError('服务响应不是JSON媒体类型')}
 const declared=response.headers.get('Content-Length')
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes)){stop();throw new SongAIError('服务响应超出大小限制')}
 if(!response.body)throw new SongAIError('服务返回空响应')
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,body=''
 const cancelReader=()=>{void reader.cancel().catch(()=>{})}
 signal.addEventListener('abort',cancelReader,{once:true})
 try{
  while(true){
   signal.throwIfAborted();const r=await reader.read();signal.throwIfAborted();if(r.done)break
   size+=r.value.byteLength;if(size>maxBytes)throw new SongAIError('服务响应超出大小限制')
   body+=decoder.decode(r.value,{stream:true})
  }
  body+=decoder.decode()
 }finally{signal.removeEventListener('abort',cancelReader);void reader.cancel().catch(()=>{});reader.releaseLock()}
 return parseStrictJSON(body,maxBytes)
}
/** One approved operation, including response validation/decode under same
 * abort/timeout race. A failed, canceled or timed-out request cannot be retried
 * by reusing its prepared object. No error body/secret-bearing exception echoes. */
export async function runSongRequest<T>(request:PreparedSongRequest,options:SongRequestOptions,policy:{defaultMs:number;maxMs:number;maxBytes:number},interpret:(json:unknown,signal:AbortSignal)=>Promise<T>|T):Promise<T>{
 if(options.approved!==true)throw new SongAIError('未同意发送本次请求')
 const pending=requests.get(request)
 if(!pending||pending.request!==request)throw new SongAIError('本次请求已使用、取消或无效，请重新准备')
 requests.delete(request)
 const time=options.timeoutMs??policy.defaultMs
 if(!Number.isFinite(time)||time<10||time>policy.maxMs)throw new SongAIError('请求超时设置超出范围')
 const ctrl=new AbortController(),abort=()=>ctrl.abort(new SongAIError('已取消本次请求'))
 if(options.signal?.aborted)abort()
 else options.signal?.addEventListener('abort',abort,{once:true})
 const timer=setTimeout(()=>ctrl.abort(new SongAIError('本次请求超时，未应用任何作品变更')),time)
 let rejectAbort:(reason:unknown)=>void=()=>{}
 const interrupted=new Promise<never>((_,reject)=>{rejectAbort=reject})
 const onAbort=()=>rejectAbort(ctrl.signal.reason)
 ctrl.signal.addEventListener('abort',onAbort,{once:true})
 try{
  ctrl.signal.throwIfAborted()
  const result=await Promise.race([interrupted,Promise.resolve().then(async()=>{
   ctrl.signal.throwIfAborted()
   const fetcher=pending.fetcher
   const response=await fetcher(request.destination,{method:'POST',body:request.body,headers:pending.headers,signal:ctrl.signal,
    credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'})
   ctrl.signal.throwIfAborted()
   const json=await readJSON(response,policy.maxBytes,ctrl.signal)
   ctrl.signal.throwIfAborted()
   return interpret(json,ctrl.signal)
  })])
  ctrl.signal.throwIfAborted();return result
 }catch(error){
  if(ctrl.signal.aborted)throw ctrl.signal.reason
  if(error instanceof SongAIError)throw error
  throw new SongAIError('服务连接失败或返回无效内容；没有修改作品')
 }finally{
  clearTimeout(timer);options.signal?.removeEventListener('abort',abort);ctrl.signal.removeEventListener('abort',onAbort)
 }
}
