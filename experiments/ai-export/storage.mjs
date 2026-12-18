import { prepareBundle,checkProjectEnvelope,digest,sniff } from './bundle.mjs';
const DB_VERSION=1;
const request = r => new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||new Error('IndexedDB request failed'));});
function transactionDone(tx){return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||new Error('IndexedDB 事务已取消'));tx.onerror=()=>{};});}
function asKnownError(err){
  if(err?.name==='QuotaExceededError')return new Error('本地浏览器存储空间不足，保留现有工程；请先导出工程包');
  return err;
}
export class RevisionConflict extends Error {constructor(expected,actual){super(`工程版本冲突（预期 ${expected}, 实际 ${actual}），请先加载已保存版本`);this.name='RevisionConflict';this.expected=expected;this.actual=actual;}}
export async function openProjectStore(name='musecanvas-export-poc'){
  if(!globalThis.indexedDB)throw new Error('当前浏览器无法使用 IndexedDB，请使用工程文件导出');
  const r=indexedDB.open(name,DB_VERSION);
  r.onupgradeneeded=()=>{
    const db=r.result;
    if(!db.objectStoreNames.contains('heads'))db.createObjectStore('heads',{keyPath:'id'});
    if(!db.objectStoreNames.contains('revisions'))db.createObjectStore('revisions',{keyPath:['id','revision']});
    if(!db.objectStoreNames.contains('blobs'))db.createObjectStore('blobs',{keyPath:'sha256'});
  };
  // A tab with an old DB schema must close itself when another tab upgrades.
  const db=await new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(asKnownError(r.error));r.onblocked=()=>reject(new Error('另一个页面仍打开旧版存储，请关闭后重试'));});
  db.onversionchange=()=>db.close();
  return db;
}
export function closeProjectStore(db){db.close();}
/** New document expectedRevision=null. Existing document expectedRevision=last persisted revision. */
export async function saveRevision(db,project,resolveAsset,{expectedRevision=null,validateProject,signal,testAbortAfterPayload=false}={}){
  signal?.throwIfAborted();
  const {manifest,payload}=await prepareBundle(project,resolveAsset,{validateProject,signal});
  signal?.throwIfAborted();
  let tx;try{tx=db.transaction(['heads','revisions','blobs'],'readwrite',{durability:'strict'});}catch(e){if(e instanceof TypeError)tx=db.transaction(['heads','revisions','blobs'],'readwrite');else throw e;}
  const done=transactionDone(tx); done.catch(()=>{});
  const abort=()=>{try{tx.abort();}catch{/* already finished */}};
  signal?.addEventListener('abort',abort,{once:true});
  try {
    const heads=tx.objectStore('heads'), revisions=tx.objectStore('revisions'), blobs=tx.objectStore('blobs');
    const previous=await request(heads.get(manifest.project.id));
    const actual=previous?.revision??null;
    if(actual!==expectedRevision)throw new RevisionConflict(expectedRevision,actual);
    if(actual!==null && manifest.project.revision<=actual)throw new RevisionConflict(`>${actual}`,manifest.project.revision);
    signal?.throwIfAborted();
    for(const [sha256,{blob,byteLength,mime}] of payload){
      const existing=await request(blobs.get(sha256));
      if(existing){if(existing.byteLength!==byteLength||existing.mime!==mime)throw new Error('已存素材哈希记录异常');}
      else await request(blobs.add({sha256,blob,byteLength,mime}));
    }
    // Explicit crash simulation is PoC test-only. All preceding blob writes must be rolled back.
    if(testAbortAfterPayload)throw new Error('测试：提交头指针前取消事务');
    const p=manifest.project;
    signal?.throwIfAborted();
    await request(revisions.add({id:p.id,revision:p.revision,manifest,savedAt:Date.now()}));
    await request(heads.put({id:p.id,revision:p.revision,previousRevision:actual,title:p.title??'',savedAt:Date.now()}));
    await done;
    return {id:p.id,revision:p.revision,previousRevision:actual};
  } catch(err){abort();try{await done;}catch{}throw asKnownError(err);} finally {signal?.removeEventListener('abort',abort);}
}
export async function listRecent(db){
  const tx=db.transaction(['heads'],'readonly');const done=transactionDone(tx);done.catch(()=>{});
  const result=await request(tx.objectStore('heads').getAll());await done;
  return result.sort((a,b)=>b.savedAt-a.savedAt);
}
export async function loadRevision(db,id,{revision,validateProject,verify=true}={}){
  const tx=db.transaction(['heads','revisions','blobs'],'readonly');const done=transactionDone(tx);done.catch(()=>{});
  const head=await request(tx.objectStore('heads').get(id));
  if(!head)throw new Error('本地工程不存在');
  const rev=revision??head.revision;
  const row=await request(tx.objectStore('revisions').get([id,rev]));
  if(!row)throw new Error(`工程版本 ${rev} 缺失，上一可尝试版本 ${head.previousRevision??'无'}`);
  const project=row.manifest.project;
  checkProjectEnvelope(project,validateProject);
  const records=new Map(row.manifest.records.map(x=>[x.sha256,x]));
  const byId=new Map(),refs=new Map(row.manifest.assetRefs.map(x=>[x.id,x.sha256]));
  for(const a of project.assets){
    const sha256=refs.get(a.id), stored=await request(tx.objectStore('blobs').get(sha256));
    if(!stored || !(stored.blob instanceof Blob) || !records.has(sha256) || stored.blob.size!==a.byteLength || stored.blob.size!==records.get(sha256).byteLength)throw new Error('本地素材缺失或长度异常: '+a.id);
    byId.set(a.id,{blob:stored.blob,sha256,mime:stored.mime,meta:a});
  }
  await done;
  if(verify){
    const verified=new Set();
    for(const {blob,sha256,mime,meta} of byId.values()){
      if(await sniff(blob,meta.kind)!==mime)throw new Error('本地素材签名异常');
      if(!verified.has(sha256)){if(await digest(blob)!==sha256)throw new Error('本地素材校验失败');verified.add(sha256);}
    }
  }
  return {project,assetBlobs:new Map([...byId].map(([id,r])=>[id,r.blob])),head};
}
export async function storageStats(db){
  const tx=db.transaction(['heads','revisions','blobs'],'readonly');const done=transactionDone(tx);done.catch(()=>{});
  const [heads,revisions,blobs]=await Promise.all(['heads','revisions','blobs'].map(s=>request(tx.objectStore(s).count())));await done;
  return {heads,revisions,blobs};
}
