/** Atomic, revision-checked shared command reducer.
 * Called by editor and AI preview/commit. The actual Project object is never mutated.
 * JSON boundary rejects prototypes, accessors, nonfinite values, unsupported fields.
 */
import type { AICommand, Asset, Command, Layer, Project, PropertyRef } from './types'
import { assertCommand, assertCommandValues, assertProject, ContractError, LIMITS } from './validate'
import type { ValidationContext } from './validate'
type Mutable<T> = T extends ReadonlyArray<infer U> ? Mutable<U>[] : T extends object ? {-readonly [K in keyof T]:Mutable<T[K]>} : T
const fail=(path:string,msg:string):never=>{throw new ContractError(path,msg)}
const forbidden=new Set(['__proto__','constructor','prototype'])
function jsonCopy(x:unknown,path='input',depth=0,budget={n:0}):unknown {
  if(++budget.n>200000||depth>32)fail(path,'structure exceeds budget')
  if(x===null||typeof x==='boolean'||typeof x==='string'){
    if(typeof x==='string'&&x.length>65536)fail(path,'string exceeds budget')
    return x
  }
  if(typeof x==='number'&&Number.isFinite(x))return x
  if(typeof x!=='object'||x===null)fail(path,'not finite JSON data')
  if(Array.isArray(x)){
    if(x.length>LIMITS.keyframes*4)fail(path,'array exceeds budget')
    if(Reflect.ownKeys(x).some(k=>typeof k!=='string'||(k!=='length'&&!/^(0|[1-9]\d*)$/.test(k))))fail(path,'unexpected array key')
    return Array.from({length:x.length},(_,i)=>{
      const d=Object.getOwnPropertyDescriptor(x,i)
      if(!d||!Object.prototype.hasOwnProperty.call(d,'value'))return fail(path,'sparse/accessor array')
      return jsonCopy(d.value,path+'['+i+']',depth+1,budget)
    })
  }
  if(![Object.prototype,null].includes(Object.getPrototypeOf(x)))fail(path,'not plain JSON object')
  const o:Record<string,unknown>={}
  for(const key of Reflect.ownKeys(x as object)){
    if(typeof key!=='string'||forbidden.has(key)||key.length>96)fail(path,'invalid key')
    const d=Object.getOwnPropertyDescriptor(x,key)!
    if(!Object.prototype.hasOwnProperty.call(d,'value'))fail(path,'accessor not allowed')
    o[key as string]=jsonCopy(d.value,path+'.'+String(key),depth+1,budget)
  }
  return o
}
const sameTarget=(a:PropertyRef,b:PropertyRef)=>a.layerId===b.layerId&&a.area===b.area&&a.key===b.key
const identical=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
function targetLayer(p:Mutable<Project>,layerId:string,unlocked=false):Mutable<Layer>{
  const l=p.layers.find(l=>l.id===layerId)
  if(!l)return fail('command.layerId','unknown layer')
  if(unlocked&&l.locked)fail('command.layerId','layer locked')
  return l
}
function removeLinked(p:Mutable<Project>,layerId:string,onlyParam=false){
  const matches=(target:PropertyRef)=>target.layerId===layerId&&(!onlyParam||target.area==='param')
  p.tracks=p.tracks.filter(t=>!matches(t.target));p.audioMappings=p.audioMappings.filter(m=>!matches(m.target))
}
/** Apply one structurally safe typed command to an isolated working copy. */
function reduce(p:Mutable<Project>,cmd:Command):void {
  switch(cmd.op){
    case 'setTitle':p.title=cmd.title;return
    case 'setCanvas':{
      const old=p.canvas,n=cmd.canvas
      // Full validation at transaction boundary; reject immediately to avoid bad arithmetic.
      if(!n||!Number.isFinite(n.width)||n.width<=0||!Number.isFinite(n.height)||n.height<=0)fail('command.canvas','invalid size')
      if(cmd.reflow==='preserve-relative'){
        const sx=n.width/old.width,sy=n.height/old.height,scale=Math.min(sx,sy)
        const factor=(key:string)=>key==='x'?sx:key==='y'?sy:key==='width'||key==='height'?scale:1
        for(const l of p.layers){
          const t=l.transform
          if(l.kind==='scene'){t.x=n.width/2;t.y=n.height/2;t.width=n.width;t.height=n.height}
          else {t.x*=sx;t.y*=sy;t.width*=scale;t.height*=scale}
        }
        // Transform tracks & mappings must use the same coordinate space, including ranges.
        for(const t of p.tracks)if(t.target.area==='transform')for(const f of t.frames)if(typeof f.value==='number')f.value*=factor(t.target.key)
        for(const m of p.audioMappings)if(m.target.area==='transform'){m.clampMin*=factor(m.target.key);m.clampMax*=factor(m.target.key)}
      }
      p.canvas={...n};return
    }
    case 'setTemplate':{
      const l=targetLayer(p,cmd.layerId,true)
      if(l.kind!=='scene')return fail('command.layerId','not a scene layer')
      const changed=l.templateId!==cmd.templateId
      l.templateId=cmd.templateId;l.params={...cmd.params};l.seed=cmd.seed
      if(changed){removeLinked(p,l.id,true);delete l.coverAssetId}
      return
    }
    case 'setSceneCover':{
      const l=targetLayer(p,cmd.layerId,true)
      if(l.kind!=='scene'||l.templateId!=='vinyl-memories')return fail('command.layerId','cover binding only supported by vinyl scene')
      if(cmd.assetId===null)delete l.coverAssetId;else l.coverAssetId=cmd.assetId
      return
    }
    case 'setLyrics':{
      const l=targetLayer(p,cmd.layerId,true)
      if(l.kind!=='text')return fail('command.layerId','lyrics binding only supported by text layer')
      if(cmd.assetId===null)delete l.lyricsAssetId;else l.lyricsAssetId=cmd.assetId
      return
    }
    case 'putAsset':{
      if(!cmd.asset||typeof cmd.asset.id!=='string')fail('command.asset','invalid asset')
      const old=p.assets.find(a=>a.id===cmd.asset.id)
      if(old){if(!identical(old,cmd.asset))fail('command.asset.id','existing id cannot be overwritten');return}
      p.assets.push({...cmd.asset} as Mutable<Asset>);return
    }
    case 'removeAsset':{
      if(!p.assets.some(a=>a.id===cmd.assetId))fail('command.assetId','unknown asset')
      // References must be explicitly cleared in the same transaction, no silent content loss.
      p.assets=p.assets.filter(a=>a.id!==cmd.assetId);return
    }
    case 'setAudio':p.audioAssetId=cmd.assetId;p.duration=cmd.duration;return
    case 'addLayer':{
      if(!cmd.layer||typeof cmd.layer.id!=='string')fail('command.layer','invalid layer')
      if(p.layers.some(l=>l.id===cmd.layer.id))fail('command.layer.id','duplicate layer id')
      const i=cmd.index??(cmd.layer.kind==='scene'?0:p.layers.length)
      if(i>p.layers.length)fail('command.index','index outside layer list')
      p.layers.splice(i,0,cmd.layer as Mutable<Layer>);return
    }
    case 'removeLayer':{
      const l=targetLayer(p,cmd.layerId,true)
      if(l.kind==='scene')fail('command.layerId','template scene requires dedicated template change/new project')
      p.layers=p.layers.filter(l=>l.id!==cmd.layerId);removeLinked(p,cmd.layerId);return
    }
    case 'updateLayer':{
      const l=targetLayer(p,cmd.layerId)
      if(l.locked&&Object.keys(cmd.patch).some(k=>!['name','visible','locked'].includes(k)))fail('command.layerId','layer locked')
      Object.assign(l,cmd.patch);return
    }
    case 'updateImage':{
      const l=targetLayer(p,cmd.layerId,true);if(l.kind!=='image')return fail('command.layerId','not an image')
      Object.assign(l,cmd.patch);return
    }
    case 'updateText':{
      const l=targetLayer(p,cmd.layerId,true);if(l.kind!=='text')return fail('command.layerId','not text')
      Object.assign(l,cmd.patch);return
    }
    case 'reorderLayer':{
      const l=targetLayer(p,cmd.layerId,true)
      if(l.kind==='scene'||cmd.index>=p.layers.length)fail('command.index','invalid layer order')
      const i=p.layers.findIndex(l=>l.id===cmd.layerId)
      p.layers.splice(i,1);p.layers.splice(cmd.index,0,l);return
    }
    case 'setParam':{
      const l=targetLayer(p,cmd.layerId,true)
      if(l.kind!=='scene'&&l.kind!=='effect')fail('command.layerId','layer has no editable registry parameters')
      l.params={...l.params,[cmd.key]:cmd.value};return
    }
    case 'upsertKeyframe':{
      if(!cmd.target||!cmd.frame)fail('command','missing keyframe target or frame')
      targetLayer(p,cmd.target.layerId,true)
      let t=p.tracks.find(t=>t.id===cmd.trackId)
      if(t&&!sameTarget(t.target,cmd.target))fail('command.trackId','existing track target cannot be changed')
      if(!t){t={id:cmd.trackId,target:cmd.target,frames:[]};p.tracks.push(t)}
      if(t.frames.some(f=>f.id!==cmd.frame.id&&f.time===cmd.frame.time))fail('command.frame.time','another frame already exists at this time')
      t.frames=t.frames.filter(f=>f.id!==cmd.frame.id);t.frames.push({...cmd.frame});t.frames.sort((a,b)=>a.time-b.time);return
    }
    case 'removeKeyframe':{
      const t=p.tracks.find(t=>t.id===cmd.trackId);if(!t)return fail('command.trackId','unknown track')
      targetLayer(p,t.target.layerId,true)
      if(!t.frames.some(f=>f.id===cmd.frameId))fail('command.frameId','unknown frame')
      t.frames=t.frames.filter(f=>f.id!==cmd.frameId);if(!t.frames.length)p.tracks=p.tracks.filter(x=>x.id!==t.id);return
    }
    case 'putMapping':{
      if(!cmd.mapping||!cmd.mapping.target)fail('command.mapping','invalid mapping')
      targetLayer(p,cmd.mapping.target.layerId,true)
      const old=p.audioMappings.find(m=>m.id===cmd.mapping.id)
      if(old)targetLayer(p,old.target.layerId,true)
      p.audioMappings=p.audioMappings.filter(m=>m.id!==cmd.mapping.id)
      p.audioMappings.push(cmd.mapping as Mutable<typeof cmd.mapping>);return
    }
    case 'removeMapping':{
      const m=p.audioMappings.find(m=>m.id===cmd.mappingId);if(!m)return fail('command.mappingId','unknown mapping')
      targetLayer(p,m.target.layerId,true);p.audioMappings=p.audioMappings.filter(m=>m.id!==cmd.mappingId);return
    }
    case 'updateTimeline':p.timeline=cmd.timeline as Mutable<Project['timeline']>;return
  }
}
export type TransactionResult=Readonly<{project:Project;changed:boolean}>
export function applyTransaction(project:Project,baseRevision:number,operations:unknown,c:ValidationContext):TransactionResult {
  // Always validate even typed caller input; revision equality checked before any work.
  assertProject(project,c)
  if(!Number.isSafeInteger(baseRevision)||baseRevision!==project.revision)fail('transaction.baseRevision','stale revision')
  const safe=jsonCopy(operations,'operations')
  if(!Array.isArray(safe)||safe.length>LIMITS.operations)fail('operations','expected bounded array')
  const next=jsonCopy(project,'project') as Mutable<Project>
  for(const [i,op] of (safe as unknown[]).entries()){
    try{assertCommand(op);assertCommandValues(op,next,c);reduce(next,op)}catch(e){if(e instanceof ContractError)fail('operations['+i+']',e.message);throw e}
  }
  assertProject(next,c)
  if(identical(project,next))return {project,changed:false}
  next.revision=project.revision+1
  assertProject(next,c)
  return {project:next,changed:true}
}
/** AI plan input is data, validation does not grant execution. UI previews result then
 * explicitly confirms at baseRevision; never auto-commits it or accepts media upload ops. */
export function previewAIPlan(project:Project,input:unknown,c:ValidationContext):{plan:AICommand;preview:TransactionResult}{
  const safe=jsonCopy(input,'ai') as Record<string,unknown>
  if(typeof safe!=='object'||safe===null||Array.isArray(safe))return fail('ai','expected plan object')
  const keys=['baseRevision','operations','summary','warnings','unsupported']
  if(Object.keys(safe).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(safe,k)))fail('ai','invalid plan shape')
  const validString=(v:unknown)=>typeof v==='string'&&v.length<=1024
  if(!validString(safe.summary)||!Array.isArray(safe.warnings)||!Array.isArray(safe.unsupported)||safe.warnings.length>30||safe.unsupported.length>30||!safe.warnings.every(validString)||!safe.unsupported.every(validString))fail('ai','invalid explanation')
  if(!Array.isArray(safe.operations)||typeof safe.baseRevision!=='number')fail('ai','invalid operations/revision')
  const forbiddenOps=new Set(['putAsset','removeAsset','setAudio','setSceneCover','setLyrics','setTitle'])
  for(const op of safe.operations as unknown[]){assertCommand(op);if(forbiddenOps.has(op.op))fail('ai.operations','operation not supported for AI content changes')}
  const plan=safe as unknown as AICommand
  return {plan,preview:applyTransaction(project,plan.baseRevision,plan.operations,c)}
}
export function restoreContent(current:Project,historical:Project,c:ValidationContext):Project{
  assertProject(current,c);assertProject(historical,c)
  if(current.id!==historical.id)fail('history','cannot restore another project')
  const next={...jsonCopy(historical,'history') as Project,revision:current.revision+1}
  assertProject(next,c);return next
}
