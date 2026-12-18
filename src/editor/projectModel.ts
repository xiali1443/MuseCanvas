import type {Asset, Command, Effect, EffectId, Layer, Project, Scene, Transform, ValidationContext, ImageLayer, TemplateId} from '../contracts'
import { applyTransaction, assertProject, LIMITS, restoreContent, SCHEMA_VERSION } from '../contracts'
export const DEEP_ID='scene-deep'
export const EFFECTS_V02 = ['rain','fireflies','dynamic-light'] as const
export const ASPECTS = [
  {label:'16:9 横屏',width:1920,height:1080},
  {label:'1:1 封面',width:1440,height:1440},
  {label:'9:16 竖屏',width:1080,height:1920},
  {label:'4:5 竖版',width:1080,height:1350}
] as const
export type Aspect=typeof ASPECTS[number]
export const nameOf:Readonly<Record<string,string>>={
  'deep-sea':'深海来信','luminous-reef':'夜海生灵','starry-reverie':'流动的星夜',rain:'细雨',fireflies:'萤火微光','dynamic-light':'流动光影',
  'afterglow-highway':'日落公路','bloom-within':'花的独白','shattered-orbit':'破碎星辰（历史）','two-moons':'双月星穹','digital-echo':'数字回声','vinyl-memories':'黑胶时代',snow:'飘雪',petals:'花瓣飘落',bokeh:'散景光斑',grain:'胶片颗粒',ripple:'水波纹',stars:'星空粒子',spectrum:'音频频谱','edge-glow':'边缘发光',meteors:'流星',fog:'烟雾与薄雾',aurora:'极光',dust:'光尘'
}
let fallbackIds=0
export function newId(prefix:string){return prefix+'-'+(globalThis.crypto?.randomUUID?.()??('local-'+Date.now().toString(36)+'-'+ ++fallbackIds))}
export function stageTransform(canvas:{width:number;height:number}):Transform{
  return {x:canvas.width/2,y:canvas.height/2,width:canvas.width,height:canvas.height,rotation:0,opacity:1}
}
export function baseLayer(p:Pick<Project,'canvas'|'duration'>,id:string,name:string){
  return {id,name,visible:true,locked:false,transform:stageTransform(p.canvas),blendMode:'normal' as const,range:{start:0,end:p.duration},params:{}}
}
export function sceneLayer(p:Pick<Project,'canvas'|'duration'>,templateId:TemplateId='deep-sea'):Scene{
  return {...baseLayer(p,DEEP_ID,templateId==='deep-sea'?'深海来信 · 巨鲸（历史）':nameOf[templateId]??templateId),kind:'scene',templateId,seed:0x631a}
}
export function createProject(ctx:ValidationContext,options:{image?:Asset|null;audio?:Asset|null;aspect?:Aspect;title?:string;id?:string;silentDuration?:number;templateId?:TemplateId}={}):Project{
  const aspect=options.aspect??ASPECTS[0],duration=options.audio?.duration??options.silentDuration??30;
  const p:Project={schemaVersion:SCHEMA_VERSION,id:options.id??newId('project'),revision:0,title:options.title??'未命名作品',seed:0x63ca,
    canvas:{width:aspect.width,height:aspect.height,background:'#13191f'},duration,
    audioAssetId:options.audio?.id??null,assets:[...(options.image?[options.image]:[]),...(options.audio?[options.audio]:[])],
    layers:[],tracks:[],audioMappings:[],timeline:{loop:{enabled:false,start:0,end:duration}}}
  const image=options.image
  const layer:Layer=image?{...baseLayer(p,newId('image'),image.name.slice(0,100)),kind:'image',assetId:image.id,fit:'contain'}:sceneLayer(p,options.templateId)
  const result={...p,layers:[layer]}
  assertProject(result,ctx)
  return result
}
export function addEffectCommand(project:Project,effectId:EffectId):Command {
  const layer:Effect={...baseLayer(project,newId('fx'),nameOf[effectId]??effectId),
    kind:'effect',effectId,seed:(project.seed+project.revision*137+project.layers.length*719)>>>0}
  return {op:'addLayer',layer}
}
export function resetParamsCommands(project:Project,layerId:string,ctx:ValidationContext):Command[]{
  const layer=project.layers.find(l=>l.id===layerId)
  if(!layer||layer.locked||!['scene','effect'].includes(layer.kind))return []
  const key=layer.kind==='scene'?layer.templateId:layer.kind==='effect'?layer.effectId:undefined
  if(!key)return []
  return Object.entries(ctx.registry[key]).map(([k,v])=>({op:'setParam',layerId,key:k,value:v.default}))
}
export function replaceAudioCommands(project:Project,audio:Asset|null):Command[]{
  const duration=audio?.duration??30
  const ops:Command[] = []
  if(audio)ops.push({op:'putAsset',asset:audio})
  // New duration and all range-bearing layers updated before final validation.
  // Rendered v0.2 projects have no tracks/mappings; subsequent versions can offer
  // explicit trim/remap policy instead of silently deleting timed data.
  if(project.tracks.some(t=>t.frames.some(f=>f.time>duration)))throw new Error('新音频较短，请先处理超出时长的关键帧。')
  ops.push({op:'setAudio',assetId:audio?.id??null,duration})
  for(const layer of project.layers){
    if(layer.locked&&layer.range.end>duration)throw new Error('锁定层超出音频长度，请先解锁。')
    const end=layer.range.end===project.duration?duration:Math.min(layer.range.end,duration)
    const start=Math.min(layer.range.start,Math.max(0,end-.001))
    if(start!==layer.range.start||end!==layer.range.end)ops.push({op:'updateLayer',layerId:layer.id,patch:{range:{start,end}}})
  }
  ops.push({op:'updateTimeline',timeline:{loop:{enabled:false,start:0,end:duration}}})
  if(project.audioAssetId&&project.audioAssetId!==audio?.id)ops.push({op:'removeAsset',assetId:project.audioAssetId})
  return ops
}
export class ProjectHistory {
  static readonly MAX=80
  private before:Project[]=[]
  private after:Project[]=[]
  private stateValue:Project
  constructor(project:Project,private readonly context:ValidationContext){assertProject(project,context);this.stateValue=project}
  get project(){return this.stateValue}
  get canUndo(){return this.before.length>0}
  get canRedo(){return this.after.length>0}
  commit(ops:readonly Command[],prepare?:(next:Project,previous:Project)=>void){
    const result=applyTransaction(this.project,this.project.revision,ops,this.context)
    if(!result.changed)return this.project
    prepare?.(result.project,this.project)
    this.before.push(this.project)
    if(this.before.length>ProjectHistory.MAX)this.before.shift()
    this.after=[];this.stateValue=result.project;return this.stateValue
  }
  undo(prepare?:(next:Project,previous:Project)=>void){const prev=this.before.at(-1);if(!prev)return this.project;const next=restoreContent(this.project,prev,this.context);prepare?.(next,this.project);this.before.pop();this.after.push(this.project);this.stateValue=next;return this.project}
  redo(prepare?:(next:Project,previous:Project)=>void){const old=this.after.at(-1);if(!old)return this.project;const next=restoreContent(this.project,old,this.context);prepare?.(next,this.project);this.after.pop();this.before.push(this.project);this.stateValue=next;return this.project}
}
export const cleanName=(name:string,fallback:string)=> name.replace(/[\/\\\u0000-\u001f\u007f]/g,'_').trim().slice(0,255)||fallback
/** Bounded header preflight adapted from the project bundle experiment.
 * Reject oversized/unsupported raster before decoder allocation. Header is
 * not proof of validity: actual browser decode and dimension match are required.
 * JPEG scans at most 1 MiB to avoid unbounded metadata work. */
type RasterHeader={mime:'image/png'|'image/jpeg'|'image/webp';width:number;height:number}
const ascii=(a:Uint8Array,start:number,end:number)=>String.fromCharCode(...a.slice(start,end))
const pixelLimit=(width:number,height:number)=>{
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>8192||height>8192||width*height>32*1024*1024)throw new Error('图片尺寸超过本地处理上限（最长边 8192px、3277 万像素）。')
}
function header(mime:RasterHeader['mime'],width:number,height:number):RasterHeader{pixelLimit(width,height);return {mime,width,height}}
async function preflightJpeg(file:Blob):Promise<RasterHeader>{
 const a=new Uint8Array(await file.slice(0,1024*1024).arrayBuffer())
 const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf])
 let pos=2
 while(pos<a.length){
  if(a[pos++]!==0xff)break
  while(a[pos]===0xff)pos++
  const marker=a[pos++]
  if(marker===undefined||marker===0xd9||marker===0xda)break
  if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue
  if(pos+2>a.length)break
  const len=(a[pos]!<<8)|a[pos+1]!
  if(len<2||pos+len>a.length)break
  if(sof.has(marker)){
   if(len<8)throw new Error('JPEG 尺寸头无效。')
   return header('image/jpeg',(a[pos+5]!<<8)|a[pos+6]!, (a[pos+3]!<<8)|a[pos+4]!)
  }
  pos+=len
 }
 throw new Error('JPEG 未在受限头部范围内声明有效像素尺寸，请重新保存图片。')
}
export async function preflightImage(file:Blob):Promise<RasterHeader>{
 checkByteSize(file)
 const h=new Uint8Array(await file.slice(0,32).arrayBuffer()),d=new DataView(h.buffer)
 if(h.length>=24&&[137,80,78,71,13,10,26,10].every((b,i)=>h[i]===b)&&ascii(h,12,16)==='IHDR'&&d.getUint32(8)===13)
  return header('image/png',d.getUint32(16),d.getUint32(20))
 if(h[0]===255&&h[1]===216&&h[2]===255)return preflightJpeg(file)
 if(ascii(h,0,4)==='RIFF'&&ascii(h,8,12)==='WEBP'){
  if(h.length<30||d.getUint32(4,true)+8!==file.size)throw new Error('WebP 文件头或长度无效。')
  const tag=ascii(h,12,16)
  if(tag==='VP8X'){
   if(h[20]!&2)throw new Error('请选择静态 WebP 图片，不支持已有动画。')
   const u24=(i:number)=>h[i]!|(h[i+1]!<<8)|(h[i+2]!<<16)
   return header('image/webp',u24(24)+1,u24(27)+1)
  }
  if(tag==='VP8 '&&h[23]===0x9d&&h[24]===1&&h[25]===0x2a)return header('image/webp',d.getUint16(26,true)&0x3fff,d.getUint16(28,true)&0x3fff)
  if(tag==='VP8L'&&h[20]===0x2f){const bits=d.getUint32(21,true);return header('image/webp',(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1)}
  throw new Error('WebP 尺寸头无效。')
 }
 throw new Error('请选择有效的 PNG、JPEG 或 WebP 图片。')
}
export async function sniffImage(file:Blob):Promise<Asset['mime']>{return (await preflightImage(file)).mime}
export function checkByteSize(file:Blob){if(file.size<1||file.size>LIMITS.assetBytes)throw new Error('单个素材须不超过 64 MB 且非空。')}
export async function decodeImageFile(file:File):Promise<{asset:Asset;blob:Blob}>{
 const declared=await preflightImage(file),mime=declared.mime,blob=file.slice(0,file.size,mime)
 let bitmap:ImageBitmap
 try{bitmap=await createImageBitmap(blob)}catch{throw new Error('无法解码该图片，请尝试重新保存或选择有效图片。')}
 const {width,height}=bitmap;bitmap.close();pixelLimit(width,height)
 const exact=width===declared.width&&height===declared.height
 const orientationSwap=mime==='image/jpeg'&&width===declared.height&&height===declared.width
 if(!exact&&!orientationSwap)throw new Error('图片解码尺寸与文件声明不一致。')
 return {asset:{id:newId('asset'),kind:'image',name:cleanName(file.name,'image'),mime,byteLength:blob.size,source:'local',width,height},blob}
}
export async function audioMime(file:Blob):Promise<string>{
 const h=new Uint8Array(await file.slice(0,16).arrayBuffer()),s=(a:number,b:number)=>String.fromCharCode(...h.slice(a,b))
 if(s(0,4)==='RIFF'&&s(8,12)==='WAVE')return 'audio/wav'
 if(s(0,4)==='OggS')return 'audio/ogg'
 if(s(0,4)==='fLaC')return 'audio/flac'
 if(s(4,8)==='ftyp')return 'audio/mp4'
 if(h[0]===0x1a&&h[1]===0x45&&h[2]===0xdf&&h[3]===0xa3)return 'audio/webm'
 if(s(0,3)==='ID3')return 'audio/mpeg'
 if(h[0]===0xff&&(h[1]??0)>=0xe0)return ((h[1]??0)&0xf6)===0xf0?'audio/aac':'audio/mpeg'
 if(['audio/wav','audio/x-wav','audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/flac','audio/webm'].includes(file.type))return file.type
 throw new Error('音频容器不在支持的本地格式范围之内。')
}
