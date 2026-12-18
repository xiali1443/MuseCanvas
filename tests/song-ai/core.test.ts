import {beforeAll,beforeEach,afterEach,describe,expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import type {AudioAnalysis,Project,ValidationContext} from '../../src/contracts'
import type {DecodedAudio} from '../../src/audio/decode'
import {analyzePCM} from '../../src/analysis'
import {PARAMETER_REGISTRY,IMPLEMENTED_EFFECT_IDS,IMPLEMENTED_TEMPLATE_IDS} from '../../src/renderer/registry'
import {applyTransaction,evaluateProjectAt,silentFeatures} from '../../src/contracts'
import {createProject} from '../../src/editor/projectModel'
import {summarizeSong,localSongPlan,prepareSongPlan,requestSongPlan,prepareSongImage,requestSongImage,discardSongRequest,inspectSongImageBytes,validateSongVisualPlan,songVisualCommands,assertSongVisualSource} from '../../src/song-ai'
import type {SongProfile,SongVisualPlan,SongImageSize} from '../../src/song-ai'
const rate=24000,duration=4
const uri='http://127.0.0.1:10042/v1/chat/completions',imageUri='http://localhost:10042/v1/images/generations'
const key='TEST_TEMP_KEY_NEVER_STORE'
function sine(hz:number,amp=.5,seconds=duration){return Float32Array.from({length:rate*seconds},(_,i)=>amp*Math.sin(2*Math.PI*hz*i/rate))}
function decoded(channels:Float32Array[]):DecodedAudio{
 const length=channels[0]!.length
 // Structural AudioBuffer fixture supplies actual independently synthesized
 // PCM. This is a pure CPU test; no browser AudioContext is mocked as decoded.
 return {buffer:{sampleRate:rate,numberOfChannels:channels.length,length,duration:length/rate,getChannelData:(i:number)=>channels[i]!} as AudioBuffer,
  duration:length/rate,sampleRate:rate,channels:channels.length,digest:'PRIVATE_AUDIO_DIGEST'}
}
let lowPCM:Float32Array,lowAnalysis:AudioAnalysis,lowDecoded:DecodedAudio,profile:SongProfile,highProfile:SongProfile,silence:SongProfile
beforeAll(()=>{
 lowPCM=sine(95);lowAnalysis=analyzePCM([lowPCM],rate)
 lowDecoded=decoded([lowPCM]);profile=summarizeSong(lowDecoded,lowAnalysis)
 const hi=sine(6500,.29);highProfile=summarizeSong(decoded([hi]),analyzePCM([hi],rate))
 const silent=new Float32Array(rate*duration);silence=summarizeSong(decoded([silent]),analyzePCM([silent],rate))
})
const good=()=>({title:'微光诗章',description:'从实测低频功率出发，选择克制光影；画面是美术建议。',imagePrompt:'温柔的原创电影感山丘与逆光，宽广留白、青蓝薄雾，夕光，不含文字',background:'#162337',fit:'contain',
 effects:[{effectId:'dynamic-light',params:{strength:.38,speed:.65,color:'#F0C5A7'},opacity:.75,blendMode:'screen',mappings:[{key:'strength',feature:'low',amount:.25,mode:'add'}]},{effectId:'dust',params:{strength:.35,density:.5,speed:.3},opacity:.45,blendMode:'normal',mappings:[]}]})
const json=(v:unknown,init?:ResponseInit)=>new Response(JSON.stringify(v),{...init,headers:{'Content-Type':'application/json',...init?.headers}})
const result=(raw:unknown=good())=>json({choices:[{message:{content:typeof raw==='string'?raw:JSON.stringify(raw)},finish_reason:'stop'}]})
const mock=(returner:()=>Response|Promise<Response>=()=>result())=>vi.fn(async (_url:RequestInfo|URL,_opts?:RequestInit)=>returner())
const planReq=(fetcher:typeof fetch,extra?:{brief?:string;aspect?:'16:9'|'9:16'|'1:1'|'4:5'})=>prepareSongPlan({profile,aspect:extra?.aspect??'16:9',brief:extra?.brief},
 {endpoint:uri,model:'test-model',apiKey:key,fetchImpl:fetcher})
async function modelPlan():Promise<SongVisualPlan>{return requestSongPlan(planReq(mock()),{approved:true})}
const fixtures=new URL('./fixtures/',import.meta.url)
const bytes=(name:string)=>new Uint8Array(readFileSync(new URL(name,fixtures)))
const encoded=(name:string)=>Buffer.from(bytes(name)).toString('base64')
const imageReply=(name='static-square.png')=>json({created:1,data:[{b64_json:encoded(name)}]})
describe('actual local PCM and analysis summaries',()=>{
 it('derives full-channel RMS and absolute peak exactly from measured samples',()=>{
  const ref=Math.sqrt(lowPCM.reduce((a,b)=>a+b*b,0)/lowPCM.length)
  expect(profile.rms).toBeCloseTo(ref,6);expect(profile.peak).toBeCloseTo(.5,6)
  expect(profile.durationSec).toBe(duration);expect(profile.sampleRate).toBe(rate);expect(profile.channels).toBe(1)
  expect(profile.segments).toHaveLength(8);expect(profile.segments[0]!.startSec).toBe(0);expect(profile.segments.at(-1)!.endSec).toBe(duration)
  for(const s of profile.segments){expect(s.rms).toBeCloseTo(.353553,3);expect(s.meanEnergy).toBeGreaterThanOrEqual(0);expect(s.meanEnergy).toBeLessThanOrEqual(1)}
 })
 it('measures low and high frequency dominance without invented song semantics',()=>{
  expect(profile.bandPower!.low).toBeGreaterThan(.97);expect(highProfile.bandPower!.high).toBeGreaterThan(.97)
  expect(profile.tempo).toBeNull();expect(highProfile.tempo).toBeNull()
  expect(profile.analysisStatus).toBe('measured')
  expect(JSON.stringify(profile)).not.toContain('PRIVATE_AUDIO_DIGEST')
  expect(Object.isFrozen(profile.segments[0])).toBe(true)
 })
 it('does not cancel inverted stereo; retains actual channel count, not mono summation',()=>{
  const inv=Float32Array.from(lowPCM,x=>-x)
  const p=summarizeSong(decoded([lowPCM,inv]),analyzePCM([lowPCM,inv],rate))
  expect(p.rms).toBe(profile.rms);expect(p.peak).toBe(profile.peak);expect(p.channels).toBe(2);expect(p.bandPower!.low).toBeGreaterThan(.97)
 })
 it('reports silence, no tempo or artificial high-energy candidates',()=>{
  expect(silence.rms).toBe(0);expect(silence.peak).toBe(0);expect(silence.silent).toBe(true)
  expect(silence.bandPower).toEqual({low:0,mid:0,high:0});expect(silence.tempo).toBeNull();expect(silence.highEnergyCandidates).toEqual([])
 })
 it('real amplitude ramp is reflected in ordered windows, not a stock waveform',()=>{
  const x=sine(500).map((s,i)=>i<rate?0.1*s:i>=rate*3?.9*s:.3*s)
  const p=summarizeSong(decoded([x]),analyzePCM([x],rate))
  expect(p.segments[0]!.rms).toBeLessThan(p.segments[3]!.rms)
  expect(p.segments[3]!.rms).toBeLessThan(p.segments[7]!.rms)
  expect(p.highEnergyCandidates!.some(c=>c.endSec>=3.2)).toBe(true)
 })
 it('never invents missing/malformed/stale-duration band, beat or candidate data',()=>{
  for(const a of [null,{...lowAnalysis,duration:9},{...lowAnalysis,frames:new Float32Array([.2])},{...lowAnalysis,bandBalance:{low:9,mid:0,high:0}}]){
   const p=summarizeSong(lowDecoded,a)
   expect(p.analysisStatus).toBe('unavailable');expect(p.bandPower).toBeNull();expect(p.tempo).toBeNull()
   expect(p.highEnergyCandidates).toBeNull();expect(p.segments.every(s=>s.meanEnergy===null)).toBe(true);expect(p.rms).toBe(profile.rms)
   expect(()=>prepareSongPlan({profile:p,aspect:'1:1'},{endpoint:uri,model:'fake'})).toThrow('本地真实声学分析')
   expect(()=>localSongPlan(p,'1:1')).toThrow()
  }
 })
 it('rejects malformed PCM and decoded duration mismatch',()=>{
  const bad=lowPCM.slice();bad[43]=NaN
  expect(()=>summarizeSong(decoded([bad]),null)).toThrow()
  expect(()=>summarizeSong({...lowDecoded,duration:5},lowAnalysis)).toThrow()
 })
 it('only accepts genuine summarizer output for plan preparation, not extra raw metadata',()=>{
  const copied={...profile,fileName:'PRIVATE_FILENAME'}
  expect(()=>prepareSongPlan({profile:copied,aspect:'16:9'},{endpoint:uri,model:'fake'})).toThrow()
 })
})
describe('configuration + first separate one-shot text model approval',()=>{
 it.each(['http://example.com/model','https://u:p@example.com/model','https://example.com/m?q=key','https://example.com/m#fragment','javascript:alert(1)','not-url','ftp://localhost/a'])('rejects disallowed endpoint %s with zero sends',endpoint=>{
  const fetcher=mock();expect(()=>prepareSongPlan({profile,aspect:'16:9'},{endpoint,model:'m',fetchImpl:fetcher})).toThrow();expect(fetcher).not.toHaveBeenCalled()
 })
 it('freezes the true outbound JSON, sanitizes context, no private PCM/IDs or auth in body',async()=>{
  const fetcher=mock(),prepared=planReq(fetcher,{brief:'我主动填写的描述',aspect:'9:16'})
  expect(fetcher).not.toHaveBeenCalled();expect(Object.isFrozen(prepared)).toBe(true)
  const body=JSON.parse(prepared.body)
  expect(body).toMatchObject({model:'test-model',response_format:{type:'json_object'},max_tokens:3000,stream:false})
  const user=JSON.parse(body.messages[1].content)
  expect(Object.keys(user)).toEqual(['profile','brief','aspect','availableEffects']);expect(user.profile).toEqual(profile)
  expect(user.brief).toBe('我主动填写的描述');expect(Object.keys(user.availableEffects)).toHaveLength(15)
  expect(prepared.body).not.toContain('PRIVATE_AUDIO_DIGEST');expect(prepared.body).not.toContain(key)
  await expect(requestSongPlan(prepared,{approved:false})).rejects.toThrow();expect(fetcher).not.toHaveBeenCalled()
  const plan=await requestSongPlan(prepared,{approved:true})
  expect(plan.source).toBe('model');expect(plan.title).toBe('微光诗章');expect(plan.effects).toHaveLength(2)
  expect(fetcher).toHaveBeenCalledTimes(1)
  const [url,opt]=fetcher.mock.calls[0]!
  expect(url).toBe(uri);expect(opt?.body).toBe(prepared.body)
  expect(opt?.credentials).toBe('omit');expect(opt?.redirect).toBe('error');expect(opt?.cache).toBe('no-store');expect(opt?.referrerPolicy).toBe('no-referrer')
  expect(new Headers(opt?.headers).get('authorization')).toBe('Bearer '+key)
  await expect(requestSongPlan(prepared,{approved:true})).rejects.toThrow();expect(fetcher).toHaveBeenCalledTimes(1)
 })
 it('discard, counterfeit spread, and canceled-before-send are not executable',async()=>{
  const fetcher=mock(),a=planReq(fetcher),b=planReq(fetcher)
  discardSongRequest(a);await expect(requestSongPlan(a,{approved:true})).rejects.toThrow()
  await expect(requestSongPlan({...b},{approved:true})).rejects.toThrow()
  const ctrl=new AbortController();ctrl.abort()
  await expect(requestSongPlan(b,{approved:true,signal:ctrl.signal})).rejects.toThrow('取消')
  expect(fetcher).not.toHaveBeenCalled()
 })
 it('binds the default native global fetch receiver and calls only after approval',async()=>{
  const native=vi.fn(async function(this:unknown){if(this!==globalThis)throw new TypeError('Illegal invocation');return result()})
  vi.stubGlobal('fetch',native)
  try{
   const p=prepareSongPlan({profile,aspect:'16:9'},{endpoint:uri,model:'native-test'})
   expect(native).not.toHaveBeenCalled()
   await expect(requestSongPlan(p,{approved:false})).rejects.toThrow();expect(native).not.toHaveBeenCalled()
   await expect(requestSongPlan(p,{approved:true})).resolves.toMatchObject({source:'model'});expect(native).toHaveBeenCalledTimes(1)
  }finally{vi.unstubAllGlobals()}
 })
  it('concurrent double clicks cannot send twice',async()=>{
  let release:(r:Response)=>void=()=>{}
  const fetcher=mock(()=>new Promise(res=>{release=res})),p=planReq(fetcher)
  const pending=requestSongPlan(p,{approved:true})
  await expect(requestSongPlan(p,{approved:true})).rejects.toThrow()
  release(result());await expect(pending).resolves.toMatchObject({source:'model'});expect(fetcher).toHaveBeenCalledTimes(1)
 })
 it('abort and timeout suppress late response even with misbehaving transport',async()=>{
  const fetcher=mock(()=>new Promise(res=>setTimeout(()=>res(result()),50)))
  await expect(requestSongPlan(planReq(fetcher),{approved:true,timeoutMs:15})).rejects.toThrow('超时')
  const ctrl=new AbortController(),p=requestSongPlan(planReq(fetcher),{approved:true,signal:ctrl.signal})
  setTimeout(()=>ctrl.abort(),5);await expect(p).rejects.toThrow('取消');expect(fetcher).toHaveBeenCalledTimes(2)
 })
 it.each([401,403,429,500])('does not echo arbitrary service error body for HTTP %s',async(status)=>{
  const fetcher=mock(()=>json({error:key},{status})),p=planReq(fetcher)
  let message='';try{await requestSongPlan(p,{approved:true})}catch(e){message=(e as Error).message}
  expect(message).not.toBe('');expect(message).not.toContain(key);expect(fetcher).toHaveBeenCalledTimes(1)
  await expect(requestSongPlan(p,{approved:true})).rejects.toThrow()
 })
 it('rejects invalid media, too large content, malformed JSON and intentionally truncated model output',async()=>{
  const rs=[new Response('{}',{headers:{'Content-Type':'text/html'}}),json({}, {headers:{'Content-Length':'600000'}}),new Response('not json',{headers:{'Content-Type':'application/json'}}),
   json({choices:[{message:{content:JSON.stringify(good())},finish_reason:'length'}]}),
   json({choices:[{message:{content:JSON.stringify(good())},finish_reason:'content_filter'}]}),
   json({choices:[{message:{content:JSON.stringify(good())}}]}),
   json({choices:[{message:{content:JSON.stringify(good()),tool_calls:[{id:"unknown"}]},finish_reason:'stop'}]}),
   new Response(JSON.stringify({large:'X'.repeat(600000)}),{headers:{'Content-Type':'application/json'}}),
   new Response('{"choices":[],"choices":[]}',{headers:{'Content-Type':'application/json'}})
  ]
  for(const r of rs)await expect(requestSongPlan(planReq(mock(()=>r)),{approved:true})).rejects.toThrow()
 })
 it('refuses malicious, unknown and ambiguous model commands or duplicate JSON fields',async()=>{
  for(const raw of [
   {...good(),source:'local-preset'},{...good(),operations:[{op:'removeAsset'}]},{...good(),imagePrompt:'https://example.com/image.png'},
   {...good(),effects:[{...good().effects[0],effectId:'digital-echo'}]},
   {...good(),effects:[{...good().effects[0],params:{strength:3}}]},
   {...good(),effects:[{...good().effects[0],params:{notReal:.1}}]},
   {...good(),effects:[{...good().effects[0],mappings:[{key:'strength',feature:'beatPulse',amount:.2,mode:'add'}]}]},
   {...good(),effects:[{...good().effects[0],params:{strength:1},mappings:[{key:'strength',feature:'low',amount:.2,mode:'add'}]}]},
   {...good(),effects:[{...good().effects[0],params:{color:'rgb(0,0,0)'}}]},
   {...good(),effects:[{...good().effects[0],mappings:[]}]},
   JSON.stringify(good()).replace('"title":','"title":"重复","title":'),
   JSON.stringify(good()).replace('"title":','"__proto__":{},"title":')
  ])await expect(requestSongPlan(planReq(mock(()=>result(raw))),{approved:true})).rejects.toThrow()
 })
 it('edited valid plan is new immutable object; local preset is explicitly not generated',async()=>{
  const p=await modelPlan(),edited=validateSongVisualPlan({...p,title:'我编辑的标题'},profile)
  expect(edited.title).toBe('我编辑的标题');expect(p.title).not.toBe(edited.title);expect(Object.isFrozen(edited.effects[0]!.params)).toBe(true)
  const a=localSongPlan(profile,'16:9'),b=localSongPlan(highProfile,'9:16')
  expect(a.source).toBe('local-preset');expect(a.effects[0]!.effectId).toBe('dynamic-light');expect(b.effects[0]!.effectId).toBe('stars')
  const fetcher=mock();expect(()=>prepareSongImage(a,{endpoint:imageUri,model:'m',fetchImpl:fetcher},'1024x1024')).toThrow();expect(fetcher).not.toHaveBeenCalled()
 })
})
describe('actual file byte checks and independently approved image service',()=>{
 const fixturesGood=[['static-square.png','1024x1024','image/png',1024,1024],['static-landscape.jpg','1536x1024','image/jpeg',1536,1024],['progressive-landscape.jpg','1536x1024','image/jpeg',1536,1024],['static-portrait.webp','1024x1536','image/webp',1024,1536]] as const
 const bitmap=vi.fn(async (_blob:Blob)=>({width:1024,height:1024,close:vi.fn()} as unknown as ImageBitmap))
 beforeEach(()=>{bitmap.mockClear();vi.stubGlobal('createImageBitmap',bitmap)})
 afterEach(()=>vi.unstubAllGlobals())
 it.each(fixturesGood)('preflights real %s bytes and exact size', (name,size,mime,width,height)=>{
  expect(inspectSongImageBytes(bytes(name),size)).toEqual({mime,width,height})
 })
 it.each(['animated-square.png','animated-square.webp'])('denies actual animated file %s',name=>{
  expect(()=>inspectSongImageBytes(bytes(name),'1024x1024')).toThrow('不含动画')
 })
 it('rejects spoof header, wrong size, corrupt CRC and appended content before native decode',()=>{
  expect(()=>inspectSongImageBytes(bytes('static-square.png'),'1536x1024')).toThrow('尺寸')
  const png=bytes('static-square.png');png[20]=png[20]!^1;expect(()=>inspectSongImageBytes(png,'1024x1024')).toThrow()
  const appended=new Uint8Array(png.length+2);appended.set(bytes('static-square.png'));expect(()=>inspectSongImageBytes(appended,'1024x1024')).toThrow()
  expect(()=>inspectSongImageBytes(new Uint8Array(100),'1024x1024')).toThrow()
  expect(()=>inspectSongImageBytes(bytes('static-landscape.jpg').slice(0,-2),'1536x1024')).toThrow()
  const jpg=bytes('static-landscape.jpg'),concat=new Uint8Array(jpg.length*2)
  concat.set(jpg);concat.set(jpg,jpg.length);expect(()=>inspectSongImageBytes(concat,'1536x1024')).toThrow()
 })
 it('second stage exact body is only reviewed image prompt and selected size, not any audio fields',async()=>{
  const plan=await modelPlan(),fetcher=mock(()=>imageReply()),p=prepareSongImage(plan,{endpoint:imageUri,model:'image-test',apiKey:key,fetchImpl:fetcher},'1024x1024')
  expect(fetcher).not.toHaveBeenCalled();expect(JSON.parse(p.body)).toEqual({model:'image-test',prompt:plan.imagePrompt,size:'1024x1024',n:1,response_format:'b64_json'})
  await expect(requestSongImage(p,{approved:false})).rejects.toThrow();expect(fetcher).not.toHaveBeenCalled()
  const img=await requestSongImage(p,{approved:true})
  expect(img.file.type).toBe('image/png');expect(img.file.name).toBe('song-visual.png')
  // Header and bytes are real; ImageBitmap is explicitly mocked in this Node
  // suite. Independent browser QA is required to verify native decode.
  expect(Buffer.from(await img.file.arrayBuffer()).equals(Buffer.from(bytes('static-square.png')))).toBe(true)
  expect(bitmap).toHaveBeenCalledTimes(1);expect(fetcher.mock.calls[0]![1]?.body).toBe(p.body)
  expect(fetcher.mock.calls[0]![1]?.redirect).toBe('error');expect(fetcher).toHaveBeenCalledTimes(1)
  await expect(requestSongImage(p,{approved:true})).rejects.toThrow();expect(fetcher).toHaveBeenCalledTimes(1)
 })
 it('implicit base64 protocol only omits response_format, no guessed provider fallback',async()=>{
  const plan=await modelPlan(),fetcher=mock(()=>imageReply()),p=prepareSongImage(plan,{endpoint:imageUri,model:'image-test',imageResponseFormat:'implicit-b64',fetchImpl:fetcher},'1024x1024')
  expect(JSON.parse(p.body)).toEqual({model:'image-test',prompt:plan.imagePrompt,size:'1024x1024',n:1})
  await requestSongImage(p,{approved:true});expect(fetcher).toHaveBeenCalledTimes(1)
 })
 it.each(fixturesGood)('service returns original actual %s as local File after decode boundary',async(name,size,mime,width,height)=>{
  bitmap.mockResolvedValueOnce({width,height,close:vi.fn()} as unknown as ImageBitmap)
  const p=prepareSongImage(await modelPlan(),{endpoint:imageUri,model:'image',fetchImpl:mock(()=>imageReply(name))},size)
  const out=await requestSongImage(p,{approved:true})
  expect(out.mime).toBe(mime);expect(out.width).toBe(width);expect(out.height).toBe(height)
  const local=createHash('sha256').update(Buffer.from(await out.file.arrayBuffer())).digest('hex')
  expect(local).toBe(createHash('sha256').update(bytes(name)).digest('hex'))
 })
 it('never follows remote URL, URL plus valid base64, multiple or noncanonical images',async()=>{
  const plan=await modelPlan(),cases=[
   {data:[{url:'https://unknown.example/file.png'}]},{data:[{url:'https://unknown.example/',b64_json:encoded('static-square.png')}]},
   {data:[{b64_json:'data:image/png;base64,'+encoded('static-square.png')}]},
   {data:[{b64_json:encoded('static-square.png'),mime_type:'image/jpeg'}]},
   {data:[{b64_json:encoded('animated-square.png')}]},{data:[{b64_json:encoded('animated-square.webp')}]},
   {data:[{b64_json:encoded('static-landscape.jpg')}]},{data:[{b64_json:'panda1234'}]},
   {data:[{b64_json:encoded('static-square.png')},{b64_json:encoded('static-square.png')}]}
  ]
  for(const c of cases){
   const fetcher=mock(()=>json(c)),p=prepareSongImage(plan,{endpoint:imageUri,model:'image',fetchImpl:fetcher},'1024x1024')
   await expect(requestSongImage(p,{approved:true})).rejects.toThrow();expect(fetcher).toHaveBeenCalledTimes(1)
  }
  expect(bitmap).not.toHaveBeenCalled()
 })
 it('native decode failure and decoded dimension disagreement fail without File delivery',async()=>{
  const plan=await modelPlan(),p=()=>prepareSongImage(plan,{endpoint:imageUri,model:'m',fetchImpl:mock(()=>imageReply())},'1024x1024')
  bitmap.mockRejectedValueOnce(new Error('secret provider decode'))
  await expect(requestSongImage(p(),{approved:true})).rejects.toThrow('无法真实解码')
  const close=vi.fn();bitmap.mockResolvedValueOnce({width:512,height:512,close} as unknown as ImageBitmap)
  await expect(requestSongImage(p(),{approved:true})).rejects.toThrow('实际解码尺寸');expect(close).toHaveBeenCalled()
 })
 it('catch late decode cancellation and close native resources without resolving old image',async()=>{
  let complete:(b:ImageBitmap)=>void=()=>{}
  let started=false
  bitmap.mockImplementationOnce(()=>{started=true;return new Promise(resolve=>{complete=resolve})})
  const p=prepareSongImage(await modelPlan(),{endpoint:imageUri,model:'image',fetchImpl:mock(()=>imageReply())},'1024x1024')
  const ctrl=new AbortController(),work=requestSongImage(p,{approved:true,signal:ctrl.signal})
  for(let i=0;!started&&i<50;i++)await new Promise(r=>setTimeout(r,2))
  expect(started).toBe(true);ctrl.abort()
  await expect(work).rejects.toThrow('取消')
  const close=vi.fn();complete({width:1024,height:1024,close} as unknown as ImageBitmap);await new Promise(r=>setTimeout(r,1));expect(close).toHaveBeenCalled()
 })
})
describe('actual shared editor transaction and deterministic response mapping',()=>{
 const ctx:ValidationContext={registry:PARAMETER_REGISTRY,supportedEffectIds:new Set(IMPLEMENTED_EFFECT_IDS),supportedTemplateIds:new Set(IMPLEMENTED_TEMPLATE_IDS)}
 function fresh():Project{return createProject(ctx,{image:{id:'img-1',kind:'image',name:'actual.png',mime:'image/png',byteLength:bytes('static-square.png').length,source:'local',width:1024,height:1024},
 audio:{id:'audio-1',kind:'audio',name:'local.wav',mime:'audio/wav',byteLength:96000,source:'local',duration},title:'空工程',id:'test-project'})}
 it('builds one valid local-image-plus-real-effects transaction; mapping changes real resolved parameter',async()=>{
  const plan=await modelPlan(),p=fresh(),ops=songVisualCommands(p,plan,ctx)
  const a=applyTransaction(p,p.revision,ops,ctx)
  expect(a.changed).toBe(true);expect(a.project.revision).toBe(p.revision+1)
  expect(p.layers).toHaveLength(1);expect(a.project.layers.map(l=>l.kind)).toEqual(['image','effect','effect'])
  expect(a.project.audioAssetId).toBe(p.audioAssetId);expect(a.project.assets).toEqual(p.assets);expect(a.project.title).toBe(plan.title)
  expect(a.project.layers[0]).toMatchObject({kind:'image',assetId:'img-1',fit:'contain'})
  expect(a.project.audioMappings).toHaveLength(1);expect(a.project.audioMappings[0]!.target.layerId).toBe(a.project.layers[1]!.id)
  const quiet=evaluateProjectAt(a.project,2,silentFeatures(2),PARAMETER_REGISTRY,'normal')
  const loud=evaluateProjectAt(a.project,2,{...silentFeatures(2),low:1},PARAMETER_REGISTRY,'normal')
  expect(Number(loud.layers[1]!.params.strength)).toBeGreaterThan(Number(quiet.layers[1]!.params.strength))
 })
 it('ties plan to actual original decoded buffer AND analysis; same-duration replacement cannot pass',async()=>{
  const plan=await modelPlan()
  expect(()=>assertSongVisualSource(plan,lowDecoded,lowAnalysis)).not.toThrow()
  const replacement=decoded([sine(6000)])
  expect(replacement.duration).toBe(lowDecoded.duration)
  expect(()=>assertSongVisualSource(plan,replacement,lowAnalysis)).toThrow('已经更换')
  expect(()=>assertSongVisualSource(plan,lowDecoded,{...lowAnalysis})).toThrow('已经更换')
  const edited=validateSongVisualPlan({...plan,title:'编辑后仍关联原歌'},profile)
  expect(()=>assertSongVisualSource(edited,lowDecoded,lowAnalysis)).not.toThrow()
 })
 it('rejects scene/no-audio/extra layers/changed capability/stale duration; preserves source project',async()=>{
  const p=fresh(),plan=await modelPlan()
  expect(()=>songVisualCommands(createProject(ctx),plan,ctx)).toThrow()
  expect(()=>songVisualCommands({...p,duration:17},plan,ctx)).toThrow()
  expect(()=>songVisualCommands(p,plan,{...ctx,supportedEffectIds:new Set(['rain'])})).toThrow('没有实际实现')
  const changed=applyTransaction(p,p.revision,songVisualCommands(p,plan,ctx),ctx).project
  expect(()=>songVisualCommands(changed,plan,ctx)).toThrow('避免覆盖')
  expect(p.layers).toHaveLength(1)
 })
})
