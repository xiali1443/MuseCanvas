import type {Project} from '../contracts/types'
import {assertProject,LIMITS} from '../contracts/validate'
import type {ValidationContext} from '../contracts/validate'
import type {AssetReference,PreparedProject,ProjectEditorState,ProjectSnapshot,SnapshotOptions,StoredBlobRecord} from './types'
import {checkAbort,ProjectStorageError,projectError} from './errors'
import {SHA256_RE,verifyProjectAsset} from './media'

export function normalizeEditorState(value:ProjectEditorState|undefined,project:Project):ProjectEditorState{
  if(value===undefined)return {timeSec:0,selectedLayerId:null,analysisEnabled:true}
  if(!value||typeof value!=='object'||!Number.isFinite(value.timeSec)||value.timeSec<0||value.timeSec>project.duration+.001||(value.selectedLayerId!==null&&typeof value.selectedLayerId!=='string')||(value.analysisEnabled!==undefined&&typeof value.analysisEnabled!=='boolean'))throw new ProjectStorageError('invalid','工程编辑位置无效。')
  const timeSec=Math.min(project.duration,value.timeSec)
  return {timeSec,selectedLayerId:project.layers.some(l=>l.id===value.selectedLayerId)?value.selectedLayerId:null,analysisEnabled:value.analysisEnabled??true}
}
function requirePlain(value:unknown,keys:readonly string[]):Record<string,unknown>{
  if(value===null||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw new ProjectStorageError('corrupt','工程记录不是纯数据对象。')
  const o=value as Record<string,unknown>
  if(Reflect.ownKeys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k))||Reflect.ownKeys(o).some(k=>typeof k!=='string'||!keys.includes(k)||!Object.getOwnPropertyDescriptor(o,k)?.hasOwnProperty('value')))throw new ProjectStorageError('corrupt','工程记录字段不完整或包含非法字段。')
  return o
}
export function assertEditorRecord(value:unknown,project:Project):ProjectEditorState{
  const hasAnalysis=Boolean(value&&typeof value==='object'&&Object.hasOwn(value,'analysisEnabled'))
  const o=requirePlain(value,hasAnalysis?['timeSec','selectedLayerId','analysisEnabled']:['timeSec','selectedLayerId'])
  if(typeof o.timeSec!=='number'||(o.selectedLayerId!==null&&typeof o.selectedLayerId!=='string')||(hasAnalysis&&typeof o.analysisEnabled!=='boolean'))throw new ProjectStorageError('corrupt','工程编辑位置字段异常。')
  return normalizeEditorState(o as ProjectEditorState,project)
}
export function validateAssetRefs(project:Project,unknownRefs:unknown):readonly AssetReference[]{
  if(!Array.isArray(unknownRefs)||unknownRefs.length!==project.assets.length||unknownRefs.length>LIMITS.assets)throw new ProjectStorageError('corrupt','工程素材引用数量异常。')
  const assets=new Map(project.assets.map(a=>[a.id,a])),seen=new Set<string>(),result:AssetReference[]=[]
  for(const candidate of unknownRefs){const r=requirePlain(candidate,['id','sha256','mime','byteLength'])
    if(typeof r.id!=='string'||seen.has(r.id)||typeof r.sha256!=='string'||!SHA256_RE.test(r.sha256)||typeof r.mime!=='string'||typeof r.byteLength!=='number'||!Number.isSafeInteger(r.byteLength)||r.byteLength<1||r.byteLength>LIMITS.assetBytes)throw new ProjectStorageError('corrupt','工程素材引用字段异常。')
    const a=assets.get(r.id);if(!a||a.byteLength!==r.byteLength||(a.sha256&&a.sha256!==r.sha256))throw new ProjectStorageError('corrupt','工程素材引用与项目元数据不匹配。')
    seen.add(r.id);result.push({id:r.id,sha256:r.sha256,mime:r.mime,byteLength:r.byteLength})
  }
  return result
}

/** Capture synchronously before any decoder, digest, IDB lock or async resolver. */
export function captureProjectSnapshot(snapshot:ProjectSnapshot,context:ValidationContext):ProjectSnapshot & {editor:ProjectEditorState}{
  try{
    assertProject(snapshot.project,context)
    const project=structuredClone(snapshot.project)
    const editor=normalizeEditorState(snapshot.editor,project)
    const assets=new Map(snapshot.assets)
    return {project,assets,editor}
  }catch(error){throw projectError(error,'invalid','工程数据未通过保存前校验。')}
}
export async function prepareProject(snapshot:ProjectSnapshot,context:ValidationContext,opts:SnapshotOptions={}):Promise<PreparedProject>{
  const frozen=captureProjectSnapshot(snapshot,context)
  const {project,editor,assets}=frozen,records=new Map<string,StoredBlobRecord>(),assetRefs:AssetReference[]=[]
  let uniqueBytes=0
  for(const a of project.assets){
    checkAbort(opts.signal)
    let blob=assets.get(a.id)
    if(!blob&&opts.resolveAsset){try{blob=await opts.resolveAsset(a,opts.signal)}catch(error){checkAbort(opts.signal);throw new ProjectStorageError('missing-asset',`缺少可读取的真实素材：${a.name}。保存未完成。`,{cause:error})}}
    checkAbort(opts.signal)
    if(!blob)throw new ProjectStorageError('missing-asset',`缺少真实素材：${a.name}。保存未完成。`)
    let verified;try{verified=await verifyProjectAsset(a,blob,opts.signal)}catch(error){throw projectError(error,'invalid',`素材 ${a.name} 未通过实际文件校验。`)}
    const {sha256,mime}=verified
    if(!records.has(sha256)){
      uniqueBytes+=verified.blob.size
      if(uniqueBytes>LIMITS.projectBytes)throw new ProjectStorageError('invalid','工程素材包总量超出本地 256MiB 限制。')
      records.set(sha256,{sha256,mime,byteLength:verified.blob.size,blob:verified.blob})
    }else{const known=records.get(sha256)!;if(known.mime!==mime||known.byteLength!==verified.blob.size)throw new ProjectStorageError('invalid','同一素材哈希出现冲突的声明。')}
    assetRefs.push({id:a.id,sha256,mime,byteLength:verified.blob.size})
  }
  checkAbort(opts.signal)
  return {project,editor,assetRefs,records}
}
export async function verifyLoadedProject(project:Project,refs:readonly AssetReference[],records:ReadonlyMap<string,StoredBlobRecord>,signal?:AbortSignal):Promise<ReadonlyMap<string,Blob>>{
  const out=new Map<string,Blob>(),map=new Map(refs.map(r=>[r.id,r]))
  for(const a of project.assets){
    checkAbort(signal);const ref=map.get(a.id),record=ref?records.get(ref.sha256):undefined
    if(!ref||!record||!(record.blob instanceof Blob))throw new ProjectStorageError('missing-asset',`已保存工程缺少素材：${a.name}。`,{recoverable:true})
    if(record.sha256!==ref.sha256||record.mime!==ref.mime||record.byteLength!==ref.byteLength||record.blob.size!==record.byteLength)throw new ProjectStorageError('corrupt',`已保存素材记录不一致：${a.name}。`,{recoverable:true})
    try{
      const info=await verifyProjectAsset(a,record.blob,signal)
      if(info.sha256!==ref.sha256||info.mime!==ref.mime)throw new ProjectStorageError('corrupt',`已保存素材哈希或类型不匹配：${a.name}。`,{recoverable:true})
      out.set(a.id,info.blob)
    }catch(error){if(error instanceof ProjectStorageError&&['aborted','unavailable'].includes(error.code))throw error;throw new ProjectStorageError('corrupt',`素材 ${a.name} 无法通过实际解码/完整性校验。`,{cause:error,recoverable:true})}
  }
  checkAbort(signal);return out
}
export function forkProject(project:Project,context:ValidationContext,kind:'import'|'recovery'='import'):Project{
  const random=globalThis.crypto?.randomUUID?.()??[...crypto.getRandomValues(new Uint32Array(4))].map(v=>v.toString(16)).join('-')
  const title=kind==='recovery'?project.title.slice(0,150)+'（恢复副本）':project.title
  const fork:Project={...structuredClone(project),id:'project-'+random,revision:0,title}
  assertProject(fork,context);return fork
}
