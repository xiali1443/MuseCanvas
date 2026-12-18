import { EFFECT_IDS, SCHEMA_VERSION, TEMPLATE_IDS, TRANSFORM_KEYS } from './types'
import type { Asset, Command, ExportSettings, Layer, ParameterRegistry, ParamDescriptor, ParamValue, Project, PropertyRef } from './types'

export const LIMITS = Object.freeze({ assets:96, assetBytes:64*1024*1024, projectBytes:256*1024*1024,
  layers:120, tracks:480, keyframes:5000, mappings:120, operations:100,
  canvasDimension:4096, canvasPixels:4096*4096, durationSec:1800, idLength:96,
  textLength:4096, dynamicFrames:1800 })
export interface ValidationContext {
  readonly registry: ParameterRegistry
  /** Exact compiled-in keys for built-in assets, never URI schemes or paths from imported data. */
  readonly builtinKeys?: ReadonlySet<string>
  /** Production import/editor may restrict allowed IDs to those actually supported by its renderer. */
  readonly supportedTemplateIds?: ReadonlySet<string>
  readonly supportedEffectIds?: ReadonlySet<string>
}
export class ContractError extends Error { constructor(readonly path:string, detail:string) { super(path + ': ' + detail); this.name='ContractError' } }
type Dict=Record<string,unknown>
const own=(x:object,k:string)=>Object.prototype.hasOwnProperty.call(x,k)
const unsafe=(key:string)=>['__proto__','prototype','constructor'].includes(key)
const die=(p:string,m:string):never=>{throw new ContractError(p,m)}
const object=(x:unknown,p:string,required:readonly string[],optional:readonly string[]=[]):Dict=>{
  if(typeof x!=='object'||x===null||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))return die(p,'expected a plain object')
  const d=x as Dict, allowed=new Set([...required,...optional])
  for(const key of Reflect.ownKeys(d)){
    if(typeof key!=='string'||unsafe(key)||!allowed.has(key))die(p,'unexpected key')
    if(!Object.getOwnPropertyDescriptor(d,key)?.hasOwnProperty('value'))die(p,'accessor not allowed')
  }
  for(const k of required) if(!own(d,k))die(p+'.'+k,'required')
  return d
}
const list=(x:unknown,p:string,max:number):unknown[]=>{
  if(!Array.isArray(x)||x.length>max)return die(p,'expected bounded array (max '+max+')')
  for(let i=0;i<x.length;i++){const d=Object.getOwnPropertyDescriptor(x,String(i));if(!d||!own(d,'value'))die(p,'sparse/accessor arrays not allowed')}
  if(Reflect.ownKeys(x).some(k=>typeof k!=='string'||(k!=='length'&&!/^(0|[1-9]\d*)$/.test(k))))die(p,'unexpected array key')
  return x
}
const num=(x:unknown,p:string,min:number,max:number,integer=false):number=>{
  if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max||(integer&&!Number.isInteger(x)))return die(p,'expected finite '+(integer?'integer ':'')+min+'..'+max)
  return x
}
const text=(x:unknown,p:string,max:number,min=0,multiline=false):string=>{
  if(typeof x!=='string'||x.length<min||x.length>max|| (multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(x))return die(p,'invalid text')
  return x
}
const id=(x:unknown,p:string):string=>{
  const t=text(x,p,LIMITS.idLength,1)
  if(!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(t)||unsafe(t))die(p,'invalid identifier')
  return t
}
const one=<T extends string>(x:unknown,p:string,opts:readonly T[]):T=>{
  if(typeof x!=='string'||!(opts as readonly string[]).includes(x))return die(p,'unknown enum value')
  return x as T
}
const bool=(x:unknown,p:string):boolean=>typeof x==='boolean'?x:die(p,'expected boolean')
const color=(x:unknown,p:string):string=>typeof x==='string'&&/^#[0-9a-fA-F]{6}$/.test(x)?x:die(p,'expected #RRGGBB')
const seed=(x:unknown,p:string)=>num(x,p,0,0xffffffff,true)
function range(x:unknown,p:string,duration:number,loop=false){
  const o=object(x,p,loop?['start','end','enabled']:['start','end'])
  const start=num(o.start,p+'.start',0,duration),end=num(o.end,p+'.end',0,duration)
  if(!(end>start))die(p,'range end must exceed start')
  if(loop)bool(o.enabled,p+'.enabled')
}
function dim(x:unknown,p:string,max:number=LIMITS.canvasDimension){return num(x,p,1,max,true)}
function size(x:unknown,p:string,canvas:boolean){const d=object(x,p,canvas?['width','height','background']:['width','height'])
  const w=dim(d.width,p+'.width'),h=dim(d.height,p+'.height')
  if(w*h>LIMITS.canvasPixels)die(p,'pixel budget exceeded')
  if(canvas)color(d.background,p+'.background')
  return {w,h}
}
const allowedMimes={
  image:['image/png','image/jpeg','image/webp'],
  audio:['audio/wav','audio/x-wav','audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/flac','audio/webm'],
  lyrics:['text/plain','application/octet-stream']
} as const
function assetCheck(x:unknown,p:string,c:ValidationContext):Asset{
  const d=object(x,p,['id','kind','name','mime','byteLength','source'],['builtinKey','sha256','width','height','duration'])
  id(d.id,p+'.id'); const kind=one(d.kind,p+'.kind',['image','audio','lyrics'] as const)
  const name=text(d.name,p+'.name',255,1);if(/[\\/]/.test(name)||name==='.'||name==='..')die(p+'.name','file name only')
  one(d.mime,p+'.mime',allowedMimes[kind]);num(d.byteLength,p+'.byteLength',1,kind==='lyrics'?1024*1024:LIMITS.assetBytes,true)
  const src=one(d.source,p+'.source',['local','builtin'] as const)
  if(src==='builtin'){const key=id(d.builtinKey,p+'.builtinKey');if(!c.builtinKeys?.has(key))die(p+'.builtinKey','unknown bundled asset')}
  else if(own(d,'builtinKey'))die(p+'.builtinKey','local asset cannot reference builtin or URL')
  if(own(d,'sha256')&&(typeof d.sha256!=='string'||!/[0-9a-f]{64}/.test(d.sha256)||d.sha256.length!==64))die(p+'.sha256','invalid digest')
  if(kind==='image'){
    if(own(d,'duration'))die(p+'.duration','image cannot have audio duration')
    if(own(d,'width')!==own(d,'height'))die(p,'image dimensions must appear together')
    if(own(d,'width')){const w=dim(d.width,p+'.width',8192),h=dim(d.height,p+'.height',8192);if(w*h>32*1024*1024)die(p,'decoded pixel budget exceeded')}
  }else{
    if(own(d,'width')||own(d,'height'))die(p,'only image has dimensions')
    if(kind==='lyrics'&&own(d,'duration'))die(p,'lyrics cannot have audio duration')
    if(own(d,'duration'))num(d.duration,p+'.duration',.001,LIMITS.durationSec)
  }
  return x as Asset
}
const transformBounds=(project:Project,k:string):[number,number]=>{
  const max=4*Math.max(project.canvas.width,project.canvas.height)
  switch(k){case'x':case'y':return[-max,max];case'width':case'height':return[.001,max];case'rotation':return[-3600,3600];case'opacity':return[0,1];default:return die('transform','unknown key')}
}
function transformCheck(x:unknown,p:string,project:Project){
  const d=object(x,p,TRANSFORM_KEYS)
  for(const k of TRANSFORM_KEYS){const [a,b]=transformBounds(project,k);num(d[k],p+'.'+k,a,b)}
}
function descriptor(c:ValidationContext,layer:Layer,key:string,p:string):ParamDescriptor{
  if(unsafe(key)||! /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(key))return die(p,'invalid parameter id')
  if(layer.kind!=='scene'&&layer.kind!=='effect')return die(p,'layer has no registry parameters')
  const registryId=layer.kind==='scene'?layer.templateId:layer.effectId
  const entries=c.registry[registryId]
  if(!entries||!own(entries,key))return die(p,'unregistered parameter')
  return entries[key]!
}
function valueCheck(d:ParamDescriptor,v:unknown,p:string):ParamValue{
  switch(d.kind){case'number':return num(v,p,d.min,d.max);case'boolean':return bool(v,p);case'color':return color(v,p);case'enum':return one(v,p,d.options)}
}
function paramsCheck(x:unknown,p:string,l:Layer,c:ValidationContext){
  const allowed=l.kind==='scene'?c.registry[l.templateId]:l.kind==='effect'?c.registry[l.effectId]:{}
  if(!allowed)die(p,'no parameter registry entry')
  // Sparse bags use trusted descriptor defaults. Missing keys do not hide controls.
  const d=object(x,p,[],Object.keys(allowed!))
  for(const [key,v] of Object.entries(d))valueCheck(descriptor(c,l,key,p+'.'+key),v,p+'.'+key)
}
const BASE=['id','name','visible','locked','transform','blendMode','range','params','kind']
function layerCheck(x:unknown,p:string,project:Project,assets:Map<string,Asset>,c:ValidationContext):Layer{
  if(typeof x!=='object'||x===null||Array.isArray(x))return die(p,'invalid layer')
  const kind=one(Object.getOwnPropertyDescriptor(x,'kind')?.value,p+'.kind',['scene','effect','image','text'] as const)
  const extra=kind==='scene'?['templateId','seed']:kind==='effect'?['effectId','seed']:kind==='image'?['assetId','fit']:['text','fontFamily','fontSize','fontWeight','letterSpacing','color','align','stroke','strokeWidth','shadowColor','shadowBlur']
  const d=object(x,p,[...BASE,...extra],kind==='text'?['lyricsAssetId','lyricAnimation']:kind==='scene'?['coverAssetId']:[])
  id(d.id,p+'.id');text(d.name,p+'.name',100,1);bool(d.visible,p+'.visible');bool(d.locked,p+'.locked')
  transformCheck(d.transform,p+'.transform',project);one(d.blendMode,p+'.blendMode',['normal','screen','multiply','add']);range(d.range,p+'.range',project.duration)
  if(kind==='scene'){const key=one(d.templateId,p+'.templateId',TEMPLATE_IDS);if(c.supportedTemplateIds&&!c.supportedTemplateIds.has(key))die(p+'.templateId','template not supported by this build');seed(d.seed,p+'.seed');if(own(d,'coverAssetId')&&(d.templateId!=='vinyl-memories'||assets.get(id(d.coverAssetId,p+'.coverAssetId'))?.kind!=='image'))die(p+'.coverAssetId','cover image binding requires vinyl scene and existing image asset')}
  if(kind==='effect'){const key=one(d.effectId,p+'.effectId',EFFECT_IDS);if(c.supportedEffectIds&&!c.supportedEffectIds.has(key))die(p+'.effectId','effect not supported by this build');seed(d.seed,p+'.seed')}
  if(kind==='image'){if(assets.get(id(d.assetId,p+'.assetId'))?.kind!=='image')die(p+'.assetId','missing or non-image asset');one(d.fit,p+'.fit',['cover','contain','stretch'])}
  if(kind==='text'){
    text(d.text,p+'.text',LIMITS.textLength,0,true);one(d.fontFamily,p+'.fontFamily',['sans','serif','mono']);num(d.fontSize,p+'.fontSize',4,2048)
    if(![400,500,600,700].includes(d.fontWeight as number))die(p+'.fontWeight','unsupported font weight')
    num(d.letterSpacing,p+'.letterSpacing',-64,192);color(d.color,p+'.color');one(d.align,p+'.align',['left','center','right'])
    color(d.stroke,p+'.stroke');num(d.strokeWidth,p+'.strokeWidth',0,128);color(d.shadowColor,p+'.shadowColor');num(d.shadowBlur,p+'.shadowBlur',0,256)
    if(own(d,'lyricsAssetId')&&assets.get(id(d.lyricsAssetId,p+'.lyricsAssetId'))?.kind!=='lyrics')die(p+'.lyricsAssetId','missing or non-lyrics asset')
    if(own(d,'lyricAnimation'))one(d.lyricAnimation,p+'.lyricAnimation',['none','fade','slide'])
  }
  const layer=x as Layer;paramsCheck(d.params,p+'.params',layer,c);return layer
}
type TargetSpec={type:'number';min:number;max:number;animatable:boolean}|{type:'color'|'boolean'|'enum';animatable:boolean;options?:readonly string[]}
function target(x:unknown,p:string,project:Project,layers:Map<string,Layer>,c:ValidationContext):{ref:PropertyRef;spec:TargetSpec;key:string}{
  const d=object(x,p,['layerId','area','key'])
  const layerId=id(d.layerId,p+'.layerId'),l=layers.get(layerId);if(!l)return die(p+'.layerId','unknown layer')
  const area=one(d.area,p+'.area',['transform','param','text']),key=text(d.key,p+'.key',64,1)
  let spec:TargetSpec
  if(area==='transform'){one(key,p+'.key',TRANSFORM_KEYS);const [min,max]=transformBounds(project,key);spec={type:'number',min,max,animatable:true}}
  else if(area==='param'){
    const a=descriptor(c,l,key,p+'.key')
    spec=a.kind==='number'?{type:'number',min:a.min,max:a.max,animatable:a.animatable}:{type:a.kind,animatable:a.animatable,...(a.kind==='enum'?{options:a.options}:{})}
  }else{
    if(l.kind!=='text')die(p,'text target requires text layer')
    const k=one(key,p+'.key',['fontSize','letterSpacing','strokeWidth','shadowBlur','color','stroke','shadowColor'] as const)
    const bounds:Record<string,[number,number]>={fontSize:[4,2048],letterSpacing:[-64,192],strokeWidth:[0,128],shadowBlur:[0,256]}
    spec=bounds[k]?{type:'number',min:bounds[k]![0],max:bounds[k]![1],animatable:true}:{type:'color',animatable:true}
  }
  return {ref:x as PropertyRef,spec,key:layerId+'|'+area+'|'+key}
}
function targetValue(s:TargetSpec,v:unknown,p:string):void{
  switch(s.type){case'number':num(v,p,s.min,s.max);break;case'color':color(v,p);break;case'boolean':bool(v,p);break;case'enum':one(v,p,s.options??[]);break}
}
function unique<T>(seen:Map<string,T>,key:string,val:T,p:string){if(seen.has(key))die(p,'duplicate id');seen.set(key,val)}
export function assertProject(x:unknown,c:ValidationContext):asserts x is Project{
  const d=object(x,'project',['schemaVersion','id','revision','title','seed','canvas','duration','audioAssetId','assets','layers','tracks','audioMappings','timeline'])
  if(d.schemaVersion!==SCHEMA_VERSION)die('project.schemaVersion','unsupported schema version')
  id(d.id,'project.id');num(d.revision,'project.revision',0,Number.MAX_SAFE_INTEGER-1,true);text(d.title,'project.title',160,1);seed(d.seed,'project.seed')
  size(d.canvas,'project.canvas',true);const duration=num(d.duration,'project.duration',.001,LIMITS.durationSec)
  // Safe after required fields and numeric canvas/time validations above.
  const project=x as Project
  const assets=new Map<string,Asset>();let bytes=0
  for(const [i,v] of list(d.assets,'project.assets',LIMITS.assets).entries()){
    const p='project.assets['+i+']',a=assetCheck(v,p,c);unique(assets,a.id,a,p+'.id');bytes+=a.byteLength
  }
  if(bytes>LIMITS.projectBytes)die('project.assets','total asset budget exceeded')
  if(d.audioAssetId!==null&&assets.get(id(d.audioAssetId,'project.audioAssetId'))?.kind!=='audio')die('project.audioAssetId','missing or non-audio asset')
  const audioAsset=d.audioAssetId===null?undefined:assets.get(d.audioAssetId as string)
  if(audioAsset?.duration!==undefined&&duration>audioAsset.duration+.001)die('project.duration','cannot exceed linked audio duration')
  const layers=new Map<string,Layer>()
  for(const [i,v] of list(d.layers,'project.layers',LIMITS.layers).entries()){
    const p='project.layers['+i+']',l=layerCheck(v,p,project,assets,c);unique(layers,l.id,l,p+'.id')
    if(l.kind==='scene'&&i!==0)die(p,'scene must be the single bottom layer')
  }
  const tracks=new Set<string>(),refs=new Set<string>(),frames=new Set<string>();let total=0
  for(const [i,v] of list(d.tracks,'project.tracks',LIMITS.tracks).entries()){
    const p='project.tracks['+i+']',t=object(v,p,['id','target','frames']),tid=id(t.id,p+'.id')
    if(tracks.has(tid))die(p,'duplicate track id');tracks.add(tid)
    const prop=target(t.target,p+'.target',project,layers,c);if(!prop.spec.animatable)die(p,'target is not animatable')
    if(refs.has(prop.key))die(p,'duplicate property track');refs.add(prop.key)
    const fs=list(t.frames,p+'.frames',LIMITS.keyframes);if(!fs.length)die(p,'empty keyframe track')
    let prev=-1
    for(const [j,k] of fs.entries()){
      total++;if(total>LIMITS.keyframes)die(p,'total keyframe budget exceeded')
      const fp=p+'.frames['+j+']',f=object(k,fp,['id','time','value','easing']),fid=id(f.id,fp+'.id')
      if(frames.has(fid))die(fp,'duplicate frame id');frames.add(fid)
      const time=num(f.time,fp+'.time',0,duration)
      if(Math.abs(time*1000-Math.round(time*1000))>1e-6)die(fp,'keyframe time must be on millisecond grid')
      if(time<=prev)die(fp,'keyframes must be sorted with unique times');prev=time
      const ease=one(f.easing,fp+'.easing',['hold','linear','ease-in','ease-out','ease-in-out'])
      if((prop.spec.type==='boolean'||prop.spec.type==='enum')&&ease!=='hold')die(fp,'discrete values require hold easing')
      targetValue(prop.spec,f.value,fp+'.value')
    }
  }
  const mappingIds=new Set<string>(),mapped=new Set<string>()
  for(const [i,v] of list(d.audioMappings,'project.audioMappings',LIMITS.mappings).entries()){
    const p='project.audioMappings['+i+']',m=object(v,p,['id','target','feature','amount','mode','clampMin','clampMax']),mid=id(m.id,p+'.id')
    if(mappingIds.has(mid))die(p,'duplicate mapping id');mappingIds.add(mid)
    const prop=target(m.target,p+'.target',project,layers,c);if(prop.spec.type!=='number'||!prop.spec.animatable)die(p,'mapping target must be animatable numeric')
    if(mapped.has(prop.key))die(p,'one mapping per target');mapped.add(prop.key)
    if(prop.spec.type!=='number')return die(p,'numeric required')
    const a=num(m.clampMin,p+'.clampMin',prop.spec.min,prop.spec.max),b=num(m.clampMax,p+'.clampMax',prop.spec.min,prop.spec.max)
    if(a>b)die(p,'clamp min > max')
    one(m.feature,p+'.feature',['energy','low','mid','high','onset','beatPulse']);one(m.mode,p+'.mode',['add','multiply'])
    num(m.amount,p+'.amount',0,1)
  }
  const tl=object(d.timeline,'project.timeline',['loop']);range(tl.loop,'project.timeline.loop',duration,true)
}
export function validateProject(x:unknown,c:ValidationContext):{ok:true;value:Project}|{ok:false;error:ContractError}{
  try{assertProject(x,c);return {ok:true,value:x}}catch(e){if(e instanceof ContractError)return {ok:false,error:e};throw e}
}
/** Check only structural operation shape here. Next state is validated atomically by command application. */
export function assertCommand(x:unknown):asserts x is Command{
  const v=object(x,'command',['op'],['title','canvas','reflow','layerId','templateId','params','seed','asset','assetId','duration','layer','index','patch','key','value','trackId','target','frame','frameId','mapping','mappingId','timeline'])
  // Dispatch through an own-property table to prevent constructor/prototype ops.
  const shape:Record<string,{required:string[];optional?:string[]}>={
    setTitle:{required:['title']},setCanvas:{required:['canvas','reflow']},setTemplate:{required:['layerId','templateId','params','seed']},
    setSceneCover:{required:['layerId','assetId']},setLyrics:{required:['layerId','assetId']},putAsset:{required:['asset']},removeAsset:{required:['assetId']},setAudio:{required:['assetId','duration']},
    addLayer:{required:['layer'],optional:['index']},removeLayer:{required:['layerId']},updateLayer:{required:['layerId','patch']},
    updateImage:{required:['layerId','patch']},updateText:{required:['layerId','patch']},reorderLayer:{required:['layerId','index']},
    setParam:{required:['layerId','key','value']},upsertKeyframe:{required:['trackId','target','frame']},
    removeKeyframe:{required:['trackId','frameId']},putMapping:{required:['mapping']},removeMapping:{required:['mappingId']},
    updateTimeline:{required:['timeline']}
  }
  if(typeof v.op!=='string'||unsafe(v.op)||!own(shape,v.op))die('command.op','unknown operation')
  const s=shape[v.op as string]!
  object(x,'command',['op',...s.required],s.optional)
  if(own(v,'layerId'))id(v.layerId,'command.layerId')
  if(own(v,'trackId'))id(v.trackId,'command.trackId')
  if(own(v,'frameId'))id(v.frameId,'command.frameId')
  if(own(v,'mappingId'))id(v.mappingId,'command.mappingId')
  if(own(v,'index'))num(v.index,'command.index',0,LIMITS.layers,true)
  if(v.op==='setCanvas')one(v.reflow,'command.reflow',['preserve-relative','preserve-pixels'])
  if(v.op==='updateLayer')object(v.patch,'command.patch',[],['name','visible','locked','transform','blendMode','range'])
  if(v.op==='updateImage')object(v.patch,'command.patch',[],['fit'])
  if(v.op==='updateText')object(v.patch,'command.patch',[],['text','fontFamily','fontSize','fontWeight','letterSpacing','color','align','stroke','strokeWidth','shadowColor','shadowBlur','lyricsAssetId','lyricAnimation'])
  if(v.op==='setParam')id(v.key,'command.key')
}
export function assertExportSettings(x:unknown,duration:number):asserts x is ExportSettings{
  num(duration,'duration',.001,LIMITS.durationSec)
  const d=object(x,'export',['format','viewport','start','end','fps','quality','motion','embedAudio','jpegQuality'])
  const f=one(d.format,'export.format',['png','jpg','gif','webp','html','project','webm','mp4'])
  const viewport=size(d.viewport,'export.viewport',false);const s=num(d.start,'export.start',0,duration),e=num(d.end,'export.end',0,duration)
  const fps=num(d.fps,'export.fps',1,60,true), audio=bool(d.embedAudio,'export.embedAudio')
  one(d.quality,'export.quality',['high','balanced','low']);one(d.motion,'export.motion',['normal','reduced']);num(d.jpegQuality,'export.jpegQuality',.01,1)
  if(e<s)die('export.end','end before start')
  if(['gif','webp','html','webm','mp4'].includes(f)){
    const frames=Math.ceil((e-s)*fps-1e-9)
    if(e<=s||frames>LIMITS.dynamicFrames)die('export','invalid dynamic duration/frame budget')
    // 1.2 billion total pixel samples (streamed encoder); never queue unbounded backing canvases.
    if(viewport.w*viewport.h*frames>1_200_000_000)die('export','dynamic pixel-frame budget exceeded; lower resolution, FPS or duration')
  }
  if(audio&&!['html','webm','mp4','project'].includes(f))die('export.embedAudio','this format cannot contain audio')
}

/** Type/range validation of each raw operation, even if a later command would
 * overwrite it. Referential integrity of the resulting transaction is checked
 * again at final commit; valid multi-op removal/unbinding remains atomic. */
export function assertCommandValues(cmd:Command,project:Project,c:ValidationContext):void{
  const p='command'
  const layers=new Map(project.layers.map(l=>[l.id,l]))
  const assets=new Map(project.assets.map(a=>[a.id,a]))
  const lookup=(idValue:string)=>layers.get(idValue)??die(p+'.layerId','unknown layer')
  switch(cmd.op){
    case 'setTitle':text(cmd.title,p+'.title',160,1);break
    case 'setCanvas':size(cmd.canvas,p+'.canvas',true);break
    case 'setTemplate':{
      const l=lookup(cmd.layerId);if(l.kind!=='scene')return die(p+'.layerId','expected scene')
      one(cmd.templateId,p+'.templateId',TEMPLATE_IDS);if(c.supportedTemplateIds&&!c.supportedTemplateIds.has(cmd.templateId))die(p+'.templateId','template not supported by this build');seed(cmd.seed,p+'.seed')
      paramsCheck(cmd.params,p+'.params',{...l,templateId:cmd.templateId},c);break
    }
    case 'setSceneCover':{
      const l=lookup(cmd.layerId)
      if(l.kind!=='scene'||l.templateId!=='vinyl-memories')die(p+'.layerId','expected vinyl scene')
      if(cmd.assetId!==null&&assets.get(id(cmd.assetId,p+'.assetId'))?.kind!=='image')die(p+'.assetId','expected image')
      break
    }
    case 'setLyrics':{
      const l=lookup(cmd.layerId)
      if(l.kind!=='text')die(p+'.layerId','expected text layer')
      if(cmd.assetId!==null&&assets.get(id(cmd.assetId,p+'.assetId'))?.kind!=='lyrics')die(p+'.assetId','expected lyrics')
      break
    }
    case 'putAsset':assetCheck(cmd.asset,p+'.asset',c);break
    case 'removeAsset':id(cmd.assetId,p+'.assetId');break
    case 'setAudio':if(cmd.assetId!==null&&assets.get(id(cmd.assetId,p+'.assetId'))?.kind!=='audio')die(p+'.assetId','expected audio');num(cmd.duration,p+'.duration',.001,LIMITS.durationSec);break
    case 'addLayer':layerCheck(cmd.layer,p+'.layer',project,assets,c);break
    case 'updateLayer':{
      const l=lookup(cmd.layerId),a=cmd.patch
      if(own(a,'name'))text(a.name,p+'.name',100,1)
      if(own(a,'visible'))bool(a.visible,p+'.visible')
      if(own(a,'locked'))bool(a.locked,p+'.locked')
      if(own(a,'transform'))transformCheck(a.transform,p+'.transform',project)
      if(own(a,'blendMode'))one(a.blendMode,p+'.blendMode',['normal','screen','multiply','add'])
      if(own(a,'range'))range(a.range,p+'.range',project.duration)
      void l;break
    }
    case 'updateImage':{
      const l=lookup(cmd.layerId);if(l.kind!=='image')die(p+'.layerId','expected image')
      if(own(cmd.patch,'fit'))one(cmd.patch.fit,p+'.fit',['cover','contain','stretch']);break
    }
    case 'updateText':{
      const l=lookup(cmd.layerId);if(l.kind!=='text')die(p+'.layerId','expected text')
      // Merge text property patch only after exact key allowlist checks.
      layerCheck({...l,...cmd.patch},p+'.layer',project,assets,c);break
    }
    case 'setParam':valueCheck(descriptor(c,lookup(cmd.layerId),cmd.key,p+'.key'),cmd.value,p+'.value');break
    case 'upsertKeyframe':{
      const prop=target(cmd.target,p+'.target',project,layers,c)
      if(!prop.spec.animatable)die(p+'.target','not animatable')
      const f=object(cmd.frame,p+'.frame',['id','time','value','easing']);id(f.id,p+'.frame.id')
      const time=num(f.time,p+'.frame.time',0,project.duration)
      if(Math.abs(time*1000-Math.round(time*1000))>1e-6)die(p+'.frame.time','keyframe must be on millisecond grid')
      const e=one(f.easing,p+'.frame.easing',['hold','linear','ease-in','ease-out','ease-in-out'])
      if((prop.spec.type==='boolean'||prop.spec.type==='enum')&&e!=='hold')die(p+'.frame.easing','discrete values require hold')
      targetValue(prop.spec,f.value,p+'.frame.value');break
    }
    case 'putMapping':{
      const m=object(cmd.mapping,p+'.mapping',['id','target','feature','amount','mode','clampMin','clampMax']);id(m.id,p+'.mapping.id')
      const prop=target(m.target,p+'.mapping.target',project,layers,c)
      if(prop.spec.type!=='number'||!prop.spec.animatable)return die(p+'.mapping.target','numeric animatable target required')
      const a=num(m.clampMin,p+'.mapping.clampMin',prop.spec.min,prop.spec.max),b=num(m.clampMax,p+'.mapping.clampMax',prop.spec.min,prop.spec.max)
      if(a>b)die(p+'.mapping','clamp min > max')
      num(m.amount,p+'.mapping.amount',0,1);one(m.mode,p+'.mapping.mode',['add','multiply']);one(m.feature,p+'.mapping.feature',['energy','low','mid','high','onset','beatPulse']);break
    }
    case 'updateTimeline':{const t=object(cmd.timeline,p+'.timeline',['loop']);range(t.loop,p+'.timeline.loop',project.duration,true);break}
    // Identifier/index/shape validation in assertCommand; reducer checks existence/locked status.
    case 'removeLayer':case 'reorderLayer':case 'removeKeyframe':case 'removeMapping':break
  }
}
