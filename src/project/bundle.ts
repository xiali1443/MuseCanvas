import type {Project} from '../contracts/types'
import {assertProject,ContractError,LIMITS} from '../contracts/validate'
import type {ValidationContext} from '../contracts/validate'
import {checkAbort,ProjectStorageError,projectError} from './errors'
import type {AssetReference,OpenedProject,PreparedProject,ProjectEditorState,ProjectSnapshot,SnapshotOptions,StoredBlobRecord} from './types'
import {assertEditorRecord,forkProject,prepareProject,validateAssetRefs,verifyLoadedProject} from './snapshot'
import {SHA256_RE} from './media'

const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true})
const MAGIC=enc.encode('MCANVAS\0'),HEADER=16,VERSION=1
export const PROJECT_FILE_EXT='.musecanvas'
export const PROJECT_FILE_MIME='application/x-musecanvas'
export const PROJECT_FILE_LIMITS=Object.freeze({manifestBytes:2*1024*1024,totalBytes:LIMITS.projectBytes,version:VERSION})
export type ProjectFileArtifact=Readonly<{blob:Blob;filename:string;byteLength:number;assetCount:number}>
type RecordMeta=Readonly<{sha256:string;mime:string;byteLength:number}>
type FileManifest=Readonly<{format:'MuseCanvas';version:1;project:Project;editor:ProjectEditorState;assetRefs:readonly AssetReference[];records:readonly RecordMeta[]}>
const eq=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((x,i)=>x===b[i])
function exact(value:unknown,keys:readonly string[]):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw new ProjectStorageError('invalid','工程清单必须是纯 JSON 数据。')
  const o=value as Record<string,unknown>,own=Object.keys(o)
  if(own.length!==keys.length||own.some(k=>!keys.includes(k)))throw new ProjectStorageError('invalid','工程清单字段不完整或包含额外内容。')
  return o
}
/** Bound nesting/structure before canonical validation. Never merge unknown objects. */
function boundedJSON(value:unknown,depth=0,budget={n:0}){
  if(++budget.n>200_000||depth>40)throw new ProjectStorageError('invalid','工程清单层级或对象数量超出限制。')
  if(value===null||typeof value==='string'||typeof value==='boolean')return
  if(typeof value==='number'){if(!Number.isFinite(value))throw new ProjectStorageError('invalid','工程清单包含非法数字。');return}
  if(Array.isArray(value)){for(const v of value)boundedJSON(v,depth+1,budget);return}
  if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype)throw new ProjectStorageError('invalid','工程清单不是纯 JSON。')
  for(const [k,v] of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(k))throw new ProjectStorageError('invalid','工程清单包含受禁字段。');boundedJSON(v,depth+1,budget)}
}
function filename(title:string):string{
  let base=title.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'_').trim().replace(/[. ]+$/,'')
  const chars:string[]=[];let bytes=0;for(const ch of base){const n=enc.encode(ch).length;if(chars.length>=96||bytes+n>200)break;chars.push(ch);bytes+=n}
  base=chars.join('').replace(/[. ]+$/,'')||'MuseCanvas'
  if(/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test((base.split('.')[0]??'').trim()))base='MuseCanvas-'+base
  return base+PROJECT_FILE_EXT
}
export function packPreparedProject(prepared:PreparedProject):ProjectFileArtifact{
  const manifest:FileManifest={format:'MuseCanvas',version:VERSION,project:prepared.project,editor:prepared.editor,assetRefs:prepared.assetRefs,records:Array.from(prepared.records.values(),({sha256,mime,byteLength})=>({sha256,mime,byteLength}))}
  const json=enc.encode(JSON.stringify(manifest))
  if(json.byteLength>PROJECT_FILE_LIMITS.manifestBytes)throw new ProjectStorageError('invalid','工程清单超过 2MiB。')
  const header=new Uint8Array(HEADER);header.set(MAGIC);const h=new DataView(header.buffer);h.setUint32(8,VERSION,true);h.setUint32(12,json.byteLength,true)
  const parts:BlobPart[]=[header,json];let size=HEADER+json.byteLength
  for(const record of manifest.records){const blob=prepared.records.get(record.sha256)?.blob;if(!blob||blob.size!==record.byteLength)throw new ProjectStorageError('missing-asset','工程素材打包不完整。');size+=blob.size;parts.push(blob)}
  if(size>PROJECT_FILE_LIMITS.totalBytes)throw new ProjectStorageError('invalid','整个工程文件超过 256MiB 上限。')
  const blob=new Blob(parts,{type:PROJECT_FILE_MIME});return {blob,filename:filename(prepared.project.title),byteLength:blob.size,assetCount:prepared.project.assets.length}
}
export async function exportProjectFile(snapshot:ProjectSnapshot,context:ValidationContext,opts:SnapshotOptions={}):Promise<ProjectFileArtifact>{
  try{checkAbort(opts.signal);const prepared=await prepareProject(snapshot,context,opts);checkAbort(opts.signal);return packPreparedProject(prepared)}catch(error){throw projectError(error,'invalid','生成工程文件失败。')}
}
/** Parse, validate and actually decode all assets without touching IndexedDB or editor state. */
export async function readProjectFile(file:Blob,context:ValidationContext,opts:{signal?:AbortSignal}={}):Promise<{project:Project;assets:ReadonlyMap<string,Blob>;editor:ProjectEditorState}>{
  const signal=opts.signal
  try{
    checkAbort(signal)
    if(!(file instanceof Blob)||file.size<HEADER||file.size>PROJECT_FILE_LIMITS.totalBytes)throw new ProjectStorageError('invalid','工程文件尺寸无效。')
    const bytes=new Uint8Array(await file.slice(0,HEADER).arrayBuffer()),h=new DataView(bytes.buffer)
    if(!eq(bytes.slice(0,8),MAGIC)||h.getUint32(8,true)!==VERSION)throw new ProjectStorageError('invalid','不是支持的 MuseCanvas 工程文件或文件版本。')
    const n=h.getUint32(12,true)
    if(n===0||n>PROJECT_FILE_LIMITS.manifestBytes||n+HEADER>file.size)throw new ProjectStorageError('invalid','工程清单长度异常。')
    checkAbort(signal)
    let value:unknown;try{value=JSON.parse(dec.decode(await file.slice(HEADER,HEADER+n).arrayBuffer()))}catch{throw new ProjectStorageError('invalid','工程清单不是有效 UTF-8 JSON。')}
    boundedJSON(value)
    const m=exact(value,['format','version','project','editor','assetRefs','records'])
    if(m.format!=='MuseCanvas'||m.version!==VERSION||!Array.isArray(m.records)||m.records.length>LIMITS.assets)throw new ProjectStorageError('invalid','工程容器版本或素材记录数量无效。')
    assertProject(m.project,context);const project=m.project,editor=assertEditorRecord(m.editor,project),refs=validateAssetRefs(project,m.assetRefs)
    const referenced=new Set(refs.map(r=>r.sha256)),records=new Map<string,StoredBlobRecord>();let offset=HEADER+n
    for(const raw of m.records){
      const r=exact(raw,['sha256','mime','byteLength'])
      if(typeof r.sha256!=='string'||!SHA256_RE.test(r.sha256)||!referenced.has(r.sha256)||records.has(r.sha256)||typeof r.mime!=='string'||typeof r.byteLength!=='number'||!Number.isSafeInteger(r.byteLength)||r.byteLength<1||r.byteLength>LIMITS.assetBytes||offset+r.byteLength>file.size)throw new ProjectStorageError('invalid','工程素材记录截断、重复或无效。')
      records.set(r.sha256,{sha256:r.sha256,mime:r.mime,byteLength:r.byteLength,blob:file.slice(offset,offset+r.byteLength,r.mime)});offset+=r.byteLength
    }
    if(records.size!==referenced.size||offset!==file.size)throw new ProjectStorageError('invalid','工程素材缺失或含未引用的尾部数据。')
    const assets=await verifyLoadedProject(project,refs,records,signal);checkAbort(signal)
    return {project,assets,editor}
  }catch(error){if(error instanceof ContractError&&error.message.includes('not supported by this build'))throw new ProjectStorageError('invalid','工程文件包含当前版本尚未支持的模板或特效，请使用兼容版本。',{cause:error});throw projectError(error,'invalid','无法读取或校验工程文件。')}
}
/** Imported files are copies, never overwrite another stored engineering project. */
export async function importProjectFile(file:Blob,context:ValidationContext,opts:{signal?:AbortSignal}={}):Promise<OpenedProject>{
  const data=await readProjectFile(file,context,opts);checkAbort(opts.signal)
  return {...data,project:forkProject(data.project,context,'import'),summary:null,expectedRevision:null}
}
