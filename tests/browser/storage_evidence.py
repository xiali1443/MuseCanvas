"""Read actual disposable-browser IndexedDB storage and inject bounded QA faults.

No application data setters. Snapshot is read-only. The corrupt/abort helpers
are explicitly test-only operations and must be used ONLY on an isolated local
test origin+fresh Playwright profile with QA-authored media, never on user data.
"""
from __future__ import annotations
import hashlib
from pathlib import Path

DB="musecanvas-projects-v1"

SNAPSHOT_JS=r"""async (name)=>{
 if(!indexedDB.databases)throw Error('IDB inventory unavailable');
 const existing=(await indexedDB.databases()).find(d=>d.name===name);
 if(!existing)return {exists:false,heads:[],revisions:[],blobs:[]};
 const db=await new Promise((ok,bad)=>{let r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error);r.onupgradeneeded=()=>{r.transaction.abort();bad(Error('unexpected creation'))}});
 try{
  const stores=['heads','revisions','blobs'];
  const available=Array.from(db.objectStoreNames);
  if(!stores.every(s=>available.includes(s)))throw Error('missing expected stores: '+available.join(','));
  const records=await new Promise((ok,bad)=>{
    const tx=db.transaction(stores,'readonly'),out={};
    tx.oncomplete=()=>ok(out);tx.onerror=()=>bad(tx.error);tx.onabort=()=>bad(tx.error??Error('snapshot transaction aborted'));
    for(const key of stores){const req=tx.objectStore(key).getAll();req.onsuccess=()=>out[key]=req.result}
  });
  const metadata=[];
  for(const record of records.blobs){
    if(!(record.blob instanceof Blob))metadata.push({...record,blob:null,actualSha256:null,actualBytes:null});
    else{
      const bytes=await record.blob.arrayBuffer();
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
      const {blob,...rest}=record;
      metadata.push({...rest,actualSha256:hex,actualBytes:bytes.byteLength,actualMime:blob.type});
    }
  }
  return {exists:true,version:db.version,heads:records.heads,revisions:records.revisions,blobs:metadata};
 }finally{db.close()}
}"""

CORRUPT_JS=r"""async ({name,sha256})=>{
 const db=await new Promise((ok,bad)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error);r.onupgradeneeded=()=>r.transaction.abort()});
 try{
  return await new Promise((ok,bad)=>{
   const tx=db.transaction('blobs','readwrite'),s=tx.objectStore('blobs');
   tx.oncomplete=()=>ok(true);tx.onerror=()=>bad(tx.error);tx.onabort=()=>bad(tx.error??Error('fault injection aborted'));
   const get=s.get(sha256);get.onsuccess=()=>{
    if(!get.result){tx.abort();return}
    const row=get.result;
    // Deliberately change exactly one referenced QA blob, without adjusting
    // declared SHA/size. Produces tiny deterministic corrupt payload.
    s.put({...row,blob:new Blob([new Uint8Array([82,69,65,76,81,65])],{type:row.mime})});
   };
  });
 }finally{db.close()}
}"""

def snapshot(page,name=DB):
 return page.evaluate(SNAPSHOT_JS,name)

def validate_blobs(state,expected_paths=()):
 """True byte/hash equality independently versus original files, not just IDs."""
 actual=state["blobs"];assert state["exists"] and state["version"]==1,state
 assert len({r["sha256"] for r in actual})==len(actual)
 for r in actual:
  assert r["sha256"]==r["actualSha256"],r
  assert r["byteLength"]==r["actualBytes"],r
 expected={}
 for p in expected_paths:
  raw=Path(p).read_bytes();sha=hashlib.sha256(raw).hexdigest()
  expected[sha]={"name":Path(p).name,"size":len(raw)}
  assert any(r["sha256"]==sha and r["actualBytes"]==len(raw) for r in actual),(p,state)
 return {"expectedFixtureHashes":expected,"storedUniqueBlobCount":len(actual)}

def fail_one_blob(page,sha256,name=DB):
 """Inject actual corruption into disposable test IndexedDB, not user data."""
 assert len(sha256)==64 and page.url.startswith("http://127.0.0.1:")
 return page.evaluate(CORRUPT_JS,{"sha256":sha256,"name":name})
