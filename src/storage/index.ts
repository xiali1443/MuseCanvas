import type {AssetResolver,Project} from '../contracts/types'
import type {ValidationContext} from '../contracts/validate'
import {assertProject,ContractError,LIMITS} from '../contracts/validate'
import {checkAbort,ProjectStorageError,projectError} from '../project/errors'
import {assertEditorRecord,captureProjectSnapshot,forkProject,prepareProject,validateAssetRefs,verifyLoadedProject} from '../project/snapshot'
import type {AssetReference,OpenedProject,ProjectEditorState,ProjectSnapshot,StoredBlobRecord,StoredProjectSummary} from '../project/types'
import {SHA256_RE} from '../project/media'
export {ProjectStorageError} from '../project/errors'
export type {ProjectStorageCode} from '../project/errors'
export type {OpenedProject,ProjectEditorState,ProjectSnapshot,StoredProjectSummary} from '../project/types'

export const LOCAL_PROJECT_DATABASE='musecanvas-projects-v1'
export const LOCAL_PROJECT_DB_VERSION=1
export const LOCAL_PROJECT_RETENTION=6
const BY_PROJECT='by-project'
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/
type StoreMode='manual'|'auto'
export type SaveProjectOptions=Readonly<{expectedRevision:number|null;mode:StoreMode;signal?:AbortSignal;resolveAsset?:AssetResolver}>
export type OpenProjectOptions=Readonly<{signal?:AbortSignal;revision?:number}>
export type DeleteProjectOptions=Readonly<{expectedRevision:number;signal?:AbortSignal}>
type HeadRow=StoredProjectSummary & Readonly<{lastManualRevision:number|null}>
type RevisionRow=Readonly<{id:string;revision:number;project:Project;editor:ProjectEditorState;assetRefs:readonly AssetReference[];savedAt:number;mode:StoreMode}>
type LoadedRows=Readonly<{project:Project;editor:ProjectEditorState;refs:readonly AssetReference[];records:ReadonlyMap<string,StoredBlobRecord>;head:HeadRow|null}>
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
const finiteInt=(n:unknown,min=0,max=Number.MAX_SAFE_INTEGER-1):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max
const nullableInt=(n:unknown,max=Number.MAX_SAFE_INTEGER-1)=>n===null||finiteInt(n,0,max)
const record=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))
function idCheck(id:string){if(typeof id!=='string'||!ID.test(id)||['__proto__','constructor','prototype'].includes(id))throw new ProjectStorageError('invalid','本地工程 ID 无效。')}
function summaryOf(h:HeadRow):StoredProjectSummary{return {id:h.id,title:h.title,revision:h.revision,savedAt:h.savedAt,createdAt:h.createdAt,lastManualSavedAt:h.lastManualSavedAt,previousRevision:h.previousRevision,width:h.width,height:h.height,duration:h.duration,assetCount:h.assetCount,assetBytes:h.assetBytes}}
function checkHead(value:unknown,id?:string):HeadRow{
  if(!record(value)||typeof value.id!=='string'||!ID.test(value.id)||(id!==undefined&&value.id!==id)||typeof value.title!=='string'||value.title.length<1||value.title.length>160||!finiteInt(value.revision)||!finiteInt(value.savedAt)||!finiteInt(value.createdAt)||value.savedAt<value.createdAt||!nullableInt(value.lastManualSavedAt,value.savedAt)||!nullableInt(value.previousRevision,Math.max(0,value.revision-1))||value.previousRevision===value.revision||!nullableInt(value.lastManualRevision,value.revision)||!finiteInt(value.width,1,LIMITS.canvasDimension)||!finiteInt(value.height,1,LIMITS.canvasDimension)||typeof value.duration!=='number'||!Number.isFinite(value.duration)||value.duration<.001||value.duration>LIMITS.durationSec||!finiteInt(value.assetCount,0,LIMITS.assets)||!finiteInt(value.assetBytes,0,LIMITS.projectBytes))throw new ProjectStorageError('corrupt','本地工程索引已损坏，可尝试恢复此前版本。',{recoverable:true})
  if((value.lastManualRevision===null)!==(value.lastManualSavedAt===null))throw new ProjectStorageError('corrupt','本地手动保存记录不一致。',{recoverable:true})
  return value as HeadRow
}
function request<T>(req:IDBRequest<T>):Promise<T>{return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error??new Error('IndexedDB 请求失败。'))})}
function complete(tx:IDBTransaction):Promise<void>{return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new DOMException('IndexedDB 事务已取消。','AbortError'));tx.onerror=()=>{/** onabort is the real terminal event */}})}
async function transact<T>(db:IDBDatabase,names:string[],mode:IDBTransactionMode,signal:AbortSignal|undefined,run:(tx:IDBTransaction)=>Promise<T>):Promise<T>{
  checkAbort(signal)
  let tx:IDBTransaction
  if(mode==='readwrite'){try{tx=db.transaction(names,'readwrite',{durability:'strict'})}catch(e){if(e instanceof TypeError)tx=db.transaction(names,'readwrite');else throw e}}
  else tx=db.transaction(names,'readonly')
  const done=complete(tx);void done.catch(()=>{})
  const abort=()=>{try{tx.abort()}catch{/** already completed: return committed result, not a false cancellation */}}
  signal?.addEventListener('abort',abort,{once:true})
  if(signal?.aborted)abort()
  try{
    checkAbort(signal)
    const result=await run(tx)
    await done // Only after the atomic transaction truly commits.
    return result
  }catch(error){
    abort();let txError:unknown
    try{await done}catch(e){txError=e}
    if(signal?.aborted)throw new ProjectStorageError('aborted','本地工程操作已取消，未提交本次事务。',{cause:signal.reason})
    if(txError&&typeof txError==='object'&&'name' in txError&&txError.name==='QuotaExceededError')throw projectError(txError)
    throw error
  }finally{signal?.removeEventListener('abort',abort)}
}
function openDB():Promise<IDBDatabase>{
  if(typeof indexedDB==='undefined')return Promise.reject(new ProjectStorageError('unavailable','当前浏览器不支持本地 IndexedDB 工程存储。'))
  return new Promise((resolve,reject)=>{
    let r:IDBOpenDBRequest,settled=false
    try{r=indexedDB.open(LOCAL_PROJECT_DATABASE,LOCAL_PROJECT_DB_VERSION)}catch(e){reject(projectError(e,'unavailable','无法打开本地工程数据库。'));return}
    r.onupgradeneeded=()=>{
      const db=r.result
      if(!db.objectStoreNames.contains('heads'))db.createObjectStore('heads',{keyPath:'id'})
      if(!db.objectStoreNames.contains('revisions')){const s=db.createObjectStore('revisions',{keyPath:['id','revision']});s.createIndex(BY_PROJECT,'id',{unique:false})}
      if(!db.objectStoreNames.contains('blobs'))db.createObjectStore('blobs',{keyPath:'sha256'})
    }
    r.onblocked=()=>{if(!settled){settled=true;reject(new ProjectStorageError('unavailable','其他页面仍打开旧版工程存储，请关闭其他页面后重试。'))}}
    r.onerror=()=>{if(!settled){settled=true;reject(projectError(r.error,'unavailable','无法打开本地工程数据库。'))}}
    r.onsuccess=()=>{if(settled){r.result.close();return}settled=true;resolve(r.result)}
  })
}
function readHashes(store:IDBObjectStore):Promise<Set<string>|null>{
  // Conservatively refuse GC if a damaged revision cannot enumerate its refs;
  // do not remove blobs possibly still needed by another recoverable project.
  return new Promise((resolve,reject)=>{
    const hashes=new Set<string>(),r=store.openCursor();let valid=true
    r.onerror=()=>reject(r.error??new Error('读取素材引用失败。'))
    r.onsuccess=()=>{const c=r.result;if(!c){resolve(valid?hashes:null);return}
      const raw=c.value as {assetRefs?:unknown;project?:{assets?:unknown}},refs=raw?.assetRefs,assets=raw?.project?.assets
      if(!Array.isArray(refs)||refs.length>LIMITS.assets||!Array.isArray(assets)||refs.length!==assets.length)valid=false
      else{const seen=new Set<string>(),assetIds=new Set(assets.map(a=>record(a)?a.id:undefined));for(const ref of refs){if(!record(ref)||typeof ref.id!=='string'||seen.has(ref.id)||!assetIds.has(ref.id)||typeof ref.sha256!=='string'||!SHA256_RE.test(ref.sha256))valid=false;else{seen.add(ref.id);hashes.add(ref.sha256)}}}
      c.continue()
    }
  })
}
async function collectUnusedBlobs(tx:IDBTransaction):Promise<void>{
  const hashes=await readHashes(tx.objectStore('revisions'));if(!hashes)return
  const store=tx.objectStore('blobs'),keys=await request(store.getAllKeys())
  for(const key of keys)if(typeof key==='string'&&!hashes.has(key))await request(store.delete(key))
}
async function pruneRevisions(tx:IDBTransaction,head:HeadRow):Promise<void>{
  const store=tx.objectStore('revisions'),keys=await request(store.index(BY_PROJECT).getAllKeys(head.id))
  const sorted=keys.filter((k):k is [string,number]=>Array.isArray(k)&&k[0]===head.id&&finiteInt(k[1])).sort((a,b)=>b[1]-a[1]);const retain=new Set(sorted.slice(0,LOCAL_PROJECT_RETENTION).map(k=>k[1]))
  retain.add(head.revision);if(head.previousRevision!==null)retain.add(head.previousRevision);if(head.lastManualRevision!==null)retain.add(head.lastManualRevision)
  let removed=false
  for(const key of sorted)if(!retain.has(key[1])){await request(store.delete(key));removed=true}
  if(removed)await collectUnusedBlobs(tx)
}

export class LocalProjectStore{
  private dbPromise:Promise<IDBDatabase>|undefined
  constructor(private readonly context:ValidationContext){}
  private connection():Promise<IDBDatabase>{
    if(!this.dbPromise){const p=openDB();this.dbPromise=p;p.then(db=>{if(this.dbPromise!==p){db.close();return}db.onversionchange=()=>{db.close();if(this.dbPromise===p)this.dbPromise=undefined};db.onclose=()=>{if(this.dbPromise===p)this.dbPromise=undefined}},()=>{if(this.dbPromise===p)this.dbPromise=undefined})}
    return this.dbPromise
  }
  close(){const p=this.dbPromise;this.dbPromise=undefined;if(p)void p.then(db=>db.close(),()=>{})}
  async list(signal?:AbortSignal):Promise<StoredProjectSummary[]>{
    try{checkAbort(signal);const db=await this.connection();const rows=await transact(db,['heads'],'readonly',signal,tx=>request(tx.objectStore('heads').getAll()));checkAbort(signal);return rows.map(x=>summaryOf(checkHead(x))).sort((a,b)=>b.savedAt-a.savedAt||a.id.localeCompare(b.id))}catch(error){throw projectError(error,'corrupt','读取本地最近工程失败。')}
  }
  async save(snapshot:ProjectSnapshot,opts:SaveProjectOptions):Promise<StoredProjectSummary>{
    // Capture project, editor state and all Blob handles synchronously at the request boundary.
    const saved=captureProjectSnapshot(snapshot,this.context);const {expectedRevision,mode,signal,resolveAsset}=opts
    if(!nullableInt(expectedRevision)||!['manual','auto'].includes(mode))throw new ProjectStorageError('invalid','保存基准版本或操作模式无效。')
    checkAbort(signal)
    try{
      const prepared=await prepareProject(saved,this.context,{signal,resolveAsset}),db=await this.connection();checkAbort(signal)
      const head=await transact(db,['heads','revisions','blobs'],'readwrite',signal,async tx=>{
        const heads=tx.objectStore('heads'),revisions=tx.objectStore('revisions'),blobs=tx.objectStore('blobs'),p=prepared.project
        const oldRaw=await request(heads.get(p.id)),old=oldRaw===undefined?null:checkHead(oldRaw,p.id),actual=old?.revision??null
        if(actual!==expectedRevision)throw new ProjectStorageError('conflict','本地已保存版本已变化，请重新打开工程或保存为新副本。',{actualRevision:actual,summary:old?summaryOf(old):undefined})
        if(old&&p.revision<old.revision)throw new ProjectStorageError('conflict','拒绝用旧工程修订覆盖已保存的新版。',{actualRevision:old.revision,summary:summaryOf(old)})
        const sameRevision=old!==null&&p.revision===old.revision
        if(sameRevision){
          const previous=await request(revisions.get([p.id,p.revision])) as RevisionRow|undefined
          if(!previous)throw new ProjectStorageError('corrupt','该已保存工程版本记录缺失。',{summary:summaryOf(old),recoverable:true})
          if(!same(previous.project,p)||!same(previous.assetRefs,prepared.assetRefs))throw new ProjectStorageError('conflict','相同修订包含不同工程内容，拒绝覆盖。',{actualRevision:old.revision,summary:summaryOf(old)})
        }
        for(const r of prepared.records.values()){
          checkAbort(signal)
          const existing=await request(blobs.get(r.sha256)) as StoredBlobRecord|undefined
          if(existing&&mode!=='manual'){
            if(existing.sha256!==r.sha256||existing.byteLength!==r.byteLength||existing.mime!==r.mime||!(existing.blob instanceof Blob)||existing.blob.size!==r.byteLength)throw new ProjectStorageError('corrupt','已保存素材记录异常；请尝试手动保存以重新校验并写入，或导出当前工程。',{summary:old?summaryOf(old):undefined,recoverable:true})
          }else{
            // Manual save repairs/replaces a blob with verified immutable bytes of the exact same digest.
            await request(blobs.put(r))
          }
        }
        checkAbort(signal)
        const now=Math.max(Date.now(),old?.savedAt??0),manual=mode==='manual',next:HeadRow={id:p.id,title:p.title,revision:p.revision,savedAt:now,createdAt:old?.createdAt??now,lastManualSavedAt:manual?now:old?.lastManualSavedAt??null,lastManualRevision:manual?p.revision:old?.lastManualRevision??null,previousRevision:sameRevision?old.previousRevision:actual,width:p.canvas.width,height:p.canvas.height,duration:p.duration,assetCount:p.assets.length,assetBytes:p.assets.reduce((n,a)=>n+a.byteLength,0)}
        const row:RevisionRow={id:p.id,revision:p.revision,project:p,editor:prepared.editor,assetRefs:prepared.assetRefs,savedAt:now,mode}
        await request(revisions.put(row));await request(heads.put(next))
        if(!sameRevision)await pruneRevisions(tx,next)
        checkAbort(signal)
        return next
      })
      // A late AbortSignal cannot undo an already committed transaction.
      return summaryOf(head)
    }catch(error){throw projectError(error,'invalid','本地工程保存失败。')}
  }
  private async readRows(id:string,revision:number|undefined,signal:AbortSignal|undefined,allowOrphan=false):Promise<LoadedRows>{
    idCheck(id);checkAbort(signal);if(revision!==undefined&&!finiteInt(revision))throw new ProjectStorageError('invalid','要读取的工程修订无效。')
    const db=await this.connection()
    return transact(db,['heads','revisions','blobs'],'readonly',signal,async tx=>{
      const raw=await request(tx.objectStore('heads').get(id));let head:HeadRow|null=null
      if(raw!==undefined){try{head=checkHead(raw,id)}catch(error){if(!allowOrphan)throw error}}
      if(!head&&!allowOrphan)throw new ProjectStorageError('not-found','该本地工程不存在。')
      const wanted=revision??head?.revision
      if(wanted===undefined)throw new ProjectStorageError('not-found','未找到可读取的工程修订。')
      const row=await request(tx.objectStore('revisions').get([id,wanted])) as RevisionRow|undefined
      if(!row)throw new ProjectStorageError('corrupt','工程修订数据缺失。',{summary:head?summaryOf(head):undefined,recoverable:true})
      try{
        if(row.id!==id||row.revision!==wanted||row.project.id!==id||row.project.revision!==wanted||!finiteInt(row.savedAt)||!['manual','auto'].includes(row.mode))throw new ProjectStorageError('corrupt','工程修订索引与内容不匹配。')
        assertProject(row.project,this.context)
        const editor=assertEditorRecord(row.editor,row.project),refs=validateAssetRefs(row.project,row.assetRefs),records=new Map<string,StoredBlobRecord>()
        for(const ref of refs){if(records.has(ref.sha256))continue;const blobRow=await request(tx.objectStore('blobs').get(ref.sha256)) as StoredBlobRecord|undefined;if(blobRow)records.set(ref.sha256,blobRow)}
        return {project:row.project,editor,refs,records,head}
      }catch(error){if(error instanceof ContractError&&error.message.includes('not supported by this build'))throw new ProjectStorageError('invalid','工程含有当前版本尚未支持的模板或特效，请使用兼容版本或恢复此前可用修订。',{cause:error,summary:head?summaryOf(head):undefined,recoverable:true});throw new ProjectStorageError('corrupt','工程修订结构或参数无法通过校验。',{cause:error,summary:head?summaryOf(head):undefined,recoverable:true})}
    })
  }
  async open(id:string,opts:OpenProjectOptions={}):Promise<OpenedProject>{
    try{
      const rows=await this.readRows(id,opts.revision,opts.signal)
      let assets:ReadonlyMap<string,Blob>;try{assets=await verifyLoadedProject(rows.project,rows.refs,rows.records,opts.signal)}catch(error){if(error instanceof ProjectStorageError)throw new ProjectStorageError(error.code,error.message,{cause:error,summary:rows.head?summaryOf(rows.head):undefined,recoverable:error.recoverable});throw error}
      checkAbort(opts.signal)
      // Explicit historical reads are diagnostic/read-only snapshots. Saving as current requires monotonic revision. Use recover() for editable copy.
      return {project:rows.project,assets,editor:rows.editor,summary:rows.head?summaryOf(rows.head):null,expectedRevision:rows.head?.revision??null}
    }catch(error){throw projectError(error,'corrupt','打开本地工程失败。')}
  }
  async recover(id:string,opts:{signal?:AbortSignal}={}):Promise<OpenedProject>{
    idCheck(id);checkAbort(opts.signal)
    try{
      const db=await this.connection()
      const candidates=await transact(db,['heads','revisions'],'readonly',opts.signal,async tx=>{
        const raw=await request(tx.objectStore('heads').get(id));let head:HeadRow|null=null;try{if(raw!==undefined)head=checkHead(raw,id)}catch{/** corrupted head: examine retained revisions independently */}
        const keys=await request(tx.objectStore('revisions').index(BY_PROJECT).getAllKeys(id));const revisions=keys.filter((k):k is [string,number]=>Array.isArray(k)&&k[0]===id&&finiteInt(k[1])).map(k=>k[1]).sort((a,b)=>b-a)
        return {head,revisions:revisions.filter(r=>!head||r<head.revision)}
      })
      for(const rev of candidates.revisions){
        checkAbort(opts.signal)
        try{
          const rows=await this.readRows(id,rev,opts.signal,true),assets=await verifyLoadedProject(rows.project,rows.refs,rows.records,opts.signal),project=forkProject(rows.project,this.context,'recovery')
          checkAbort(opts.signal)
          return {project,assets,editor:rows.editor,summary:null,expectedRevision:null,recoveredFrom:{id,revision:rev}}
        }catch(error){if(error instanceof ProjectStorageError&&['aborted','unavailable','quota'].includes(error.code))throw error;/* try another retained revision, never overwrite existing head */}
      }
      throw new ProjectStorageError('corrupt','没有可完整恢复的此前工程版本，请尝试导入已导出的工程备份。',{summary:candidates.head?summaryOf(candidates.head):undefined,recoverable:false})
    }catch(error){throw projectError(error,'corrupt','恢复此前工程版本失败。')}
  }
  /** Caller must obtain explicit user intent to remove a local engineering file. */
  async delete(id:string,opts:DeleteProjectOptions):Promise<void>{
    idCheck(id);if(!finiteInt(opts.expectedRevision))throw new ProjectStorageError('invalid','删除工程的基准版本无效。');checkAbort(opts.signal)
    try{
      const db=await this.connection()
      await transact(db,['heads','revisions','blobs'],'readwrite',opts.signal,async tx=>{
        const heads=tx.objectStore('heads'),r=await request(heads.get(id));if(r===undefined)throw new ProjectStorageError('not-found','该本地工程不存在。')
        const h=checkHead(r,id);if(h.revision!==opts.expectedRevision)throw new ProjectStorageError('conflict','工程已变化，请重新确认要删除的版本。',{actualRevision:h.revision,summary:summaryOf(h)})
        const revisions=tx.objectStore('revisions'),keys=await request(revisions.index(BY_PROJECT).getAllKeys(id));for(const k of keys)await request(revisions.delete(k))
        await request(heads.delete(id));await collectUnusedBlobs(tx);checkAbort(opts.signal)
      })
    }catch(error){throw projectError(error,'invalid','删除本地工程失败。')}
  }
}
const stores=new WeakMap<object,LocalProjectStore>()
export function getLocalProjectStore(context:ValidationContext):LocalProjectStore{let store=stores.get(context as object);if(!store){store=new LocalProjectStore(context);stores.set(context as object,store)}return store}
