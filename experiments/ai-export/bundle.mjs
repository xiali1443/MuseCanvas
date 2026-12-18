/** v0.1 experiment only. MCANVAS container, v1, entirely data + blobs. */
export const BUNDLE_LIMITS = Object.freeze({ manifest: 2 * 1024 * 1024, asset: 64 * 1024 * 1024, total: 256 * 1024 * 1024, assets: 96, lyrics: 1024 * 1024 });
const MAGIC = new TextEncoder().encode('MCANVAS\0');
const VERSION = 1;
const HEADER_SIZE = 16;
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/;
const hashPattern = /^[0-9a-f]{64}$/;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const bytesEqual = (a,b) => a.length === b.length && a.every((x,i)=>x===b[i]);
const isPlain = v => v !== null && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const requireKeys = (obj, keys) => {
  if (!isPlain(obj) || Object.keys(obj).length !== keys.length || keys.some(k=>!Object.hasOwn(obj,k))) throw new Error('结构字段不完整或包含多余属性');
};
const text = (a,start,end) => String.fromCharCode(...a.slice(start,end));
function assertSizes(b) {
  if (!Number.isInteger(b) || b < 1 || b > BUNDLE_LIMITS.asset) throw new Error('素材体积超出限制');
}
function forbidUnsafeKeys(value, depth=0, budget={nodes:0}) {
  if (++budget.nodes > 100_000 || depth > 40) throw new Error('工程 JSON 过深或过大');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error('不允许非有限数值'); return; }
  if (Array.isArray(value)) { for(let i=0;i<value.length;i++){const d=Object.getOwnPropertyDescriptor(value,i);if(!d||!Object.hasOwn(d,'value'))throw new Error('非法数组字段');forbidUnsafeKeys(d.value,depth+1,budget);} return; }
  if (!isPlain(value)) throw new Error('工程仅可包含 JSON 数据');
  for (const k of Reflect.ownKeys(value)) {
    const d=Object.getOwnPropertyDescriptor(value,k);
    if(typeof k!=='string'||['__proto__','constructor','prototype'].includes(k)||!d||!Object.hasOwn(d,'value'))throw new Error('不安全字段');
    forbidUnsafeKeys(d.value,depth+1,budget);
  }
}
export async function digest(blob) {
  if (!(blob instanceof Blob)) throw new Error('素材不是 Blob');
  assertSizes(blob.size);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('');
}
const imageBounds=(w,h)=>{if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>8192||h>8192||w*h>32*1024*1024)throw new Error('图像像素尺寸超出安全限制');};
async function preflightJpeg(blob){
  const a=new Uint8Array(await blob.slice(0,Math.min(blob.size,1024*1024)).arrayBuffer());let pos=2;
  const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
  while(pos<a.length){if(a[pos++]!==0xff)break;while(a[pos]===0xff)pos++;const marker=a[pos++];if(marker===0xd9||marker===0xda)break;if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;if(pos+2>a.length)break;const len=(a[pos]<<8)|a[pos+1];if(len<2||pos+len>a.length)break;if(sof.has(marker)){if(len<8)throw new Error('JPEG SOF length invalid');imageBounds((a[pos+5]<<8)|a[pos+6],(a[pos+3]<<8)|a[pos+4]);return;}pos+=len;}
  throw new Error('JPEG 未在受限头部范围内声明有效像素尺寸');
}
function preflightWebP(b,blob){
  if(b.length<30||new DataView(b.buffer).getUint32(4,true)+8!==blob.size)throw new Error('WebP 声明长度无效');
  const tag=text(b,12,16);if(tag==='VP8X'){if(b[20]&2)throw new Error('工程图片输入仅支持静态WebP');const u24=i=>b[i]|(b[i+1]<<8)|(b[i+2]<<16);imageBounds(u24(24)+1,u24(27)+1);return;}
  if(tag==='VP8 '&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a){imageBounds((b[26]|b[27]<<8)&0x3fff,(b[28]|b[29]<<8)&0x3fff);return;}
  if(tag==='VP8L'&&b[20]===0x2f){const bits=new DataView(b.buffer).getUint32(21,true);imageBounds((bits&0x3fff)+1,((bits>>>14)&0x3fff)+1);return;}
  throw new Error('WebP 图像尺寸头无效');
}
/** Signature checks are not a full decoder. Production validates actual dimensions/decoding in media importer before saving. */
export async function sniff(blob,kind) {
  if (!(blob instanceof Blob)) throw new Error('素材不是 Blob');
  assertSizes(blob.size);
  const b = new Uint8Array(await blob.slice(0,32).arrayBuffer());
  if (kind === 'image') {
    if (b.length >= 24 && bytesEqual(b.slice(0,8), Uint8Array.of(137,80,78,71,13,10,26,10)) && text(b,12,16) === 'IHDR') {
      const sz = new DataView(b.buffer); const w=sz.getUint32(16),h=sz.getUint32(20);
      imageBounds(w,h);
      return 'image/png';
    }
    if (b[0]===0xff && b[1]===0xd8 && b[2]===0xff) {await preflightJpeg(blob);return 'image/jpeg';}
    if (text(b,0,4)==='RIFF' && text(b,8,12)==='WEBP') {preflightWebP(b,blob);return 'image/webp';}
  }
  if (kind === 'audio') {
    if (text(b,0,4)==='RIFF' && text(b,8,12)==='WAVE') return 'audio/wav';
    if (text(b,0,3)==='ID3' || (b[0]===0xff && (b[1]&0xe0)===0xe0 && (b[1]&0x18)!==0x08 && (b[1]&0x06)!==0 && (b[2]&0xf0)!==0xf0)) return 'audio/mpeg';
    if (text(b,4,8)==='ftyp') return 'audio/mp4';
    if (text(b,0,4)==='OggS') return 'audio/ogg';
    if (text(b,0,4)==='fLaC') return 'audio/flac';
    if (b[0]===0xff && (b[1]&0xf6)===0xf0) return 'audio/aac';
    if (bytesEqual(b.slice(0,4),Uint8Array.of(0x1a,0x45,0xdf,0xa3))) {const header = new Uint8Array(await blob.slice(0,4096).arrayBuffer());if (text(header,0,header.length).includes('webm')) return 'audio/webm';}
  }
  if (kind === 'lyrics') {
    if (blob.size > BUNDLE_LIMITS.lyrics) throw new Error('歌词超过体积限制');
    const s=dec.decode(await blob.arrayBuffer());
    if (/\x00/.test(s) || /<\s*(?:script|html|svg|iframe)\b/i.test(s)) throw new Error('歌词非纯文本');
    return 'text/plain';
  }
  throw new Error('不支持的文件签名/素材类型（不导入 SVG、HTML 或远程 URL）');
}
const mimeAliases = Object.freeze({'audio/x-wav':'audio/wav','audio/wave':'audio/wav','audio/x-m4a':'audio/mp4','image/jpg':'image/jpeg','text/lrc':'text/plain','application/lrc':'text/plain'});
const normalized = (s,kind) => kind==='lyrics'&&s==='application/octet-stream'?'text/plain':(Object.hasOwn(mimeAliases,s)?mimeAliases[s]:s);
/** Shallow structural check for contract-independent experiment. The production validator must be passed in; do not rely on this for rendering. */
export function checkProjectEnvelope(project, validateProject) {
  forbidUnsafeKeys(project);
  if (!isPlain(project) || project.schemaVersion!==1 || !idPattern.test(project.id ?? '') || !Number.isSafeInteger(project.revision) || project.revision<0 || !Array.isArray(project.assets) || project.assets.length>BUNDLE_LIMITS.assets) throw new Error('工程头/版本不受支持');
  if(typeof validateProject!=='function')throw new Error('缺少共享工程结构/参数验证器');
  validateProject(project);
  const ids = new Set();
  for (const a of project.assets) {
    if (!isPlain(a) || typeof a.id !== 'string' || !idPattern.test(a.id) || ids.has(a.id) || !['image','audio','lyrics'].includes(a.kind) || !['local','builtin'].includes(a.source) || typeof a.name!=='string' || a.name.length<1 || a.name.length>256 || typeof a.mime!=='string') throw new Error('素材元数据异常或重复 ID');
    assertSizes(a.byteLength);
    if(a.sha256!==undefined && (typeof a.sha256!=='string'||!hashPattern.test(a.sha256))) throw new Error('素材哈希格式不正确');
    if(a.source==='builtin' && !idPattern.test(a.builtinKey??'')) throw new Error('内置素材键无效');
    if (a.source==='local' && a.builtinKey!==undefined) throw new Error('本地素材不可指定内置键');
    ids.add(a.id);
  }
}
export async function prepareBundle(project,resolveAsset,{validateProject,signal}={}) {
  if (typeof resolveAsset!=='function') throw new Error('需要真实素材解析器');
  checkProjectEnvelope(project,validateProject);
  const snapshot=structuredClone(project), assetRefs=[], payload=new Map();
  let total=0;
  for (const a of snapshot.assets) {
    signal?.throwIfAborted();
    const blob=await resolveAsset(a,signal);
    const type=await sniff(blob,a.kind);
    if (normalized(a.mime,a.kind)!==type || blob.size!==a.byteLength) throw new Error('素材声明与实际内容不符: '+a.id);
    const sha256=await digest(blob);
    signal?.throwIfAborted();
    if (a.sha256 && a.sha256!==sha256) throw new Error('素材哈希校验失败: '+a.id);
    if (!payload.has(sha256)) {
      total+=blob.size;
      if(total>BUNDLE_LIMITS.total) throw new Error('素材包总量超出限制');
      payload.set(sha256,{blob:blob.slice(0,blob.size,type),mime:type,byteLength:blob.size});
    }
    assetRefs.push({id:a.id,sha256});
  }
  signal?.throwIfAborted();
  const manifest={format:'MuseCanvas',version:VERSION,project:snapshot,assetRefs,records:[...payload.entries()].map(([sha256,{mime,byteLength}])=>({sha256,mime,byteLength}))};
  return {manifest,payload};
}
export async function packProject(project,resolveAsset,opts={}) {
  const {manifest,payload}=await prepareBundle(project,resolveAsset,opts);
  const jsonBytes=enc.encode(JSON.stringify(manifest));
  if (jsonBytes.length>BUNDLE_LIMITS.manifest) throw new Error('清单过大');
  let size=HEADER_SIZE+jsonBytes.length; const blobs=[];
  for(const r of manifest.records) {const blob=payload.get(r.sha256).blob; size+=blob.size; blobs.push(blob);}
  if(size>BUNDLE_LIMITS.total) throw new Error('工程包体积过大');
  const header=new Uint8Array(HEADER_SIZE); header.set(MAGIC); const view=new DataView(header.buffer);view.setUint32(8,VERSION,true);view.setUint32(12,jsonBytes.length,true);
  opts.signal?.throwIfAborted();
  return new Blob([header,jsonBytes,...blobs],{type:'application/x-musecanvas'});
}
export async function unpackProject(file,{validateProject,signal,validateMedia}={}) {
  if (!(file instanceof Blob) || file.size<HEADER_SIZE || file.size>BUNDLE_LIMITS.total) throw new Error('工程包体积无效');
  signal?.throwIfAborted();
  const head=new Uint8Array(await file.slice(0,HEADER_SIZE).arrayBuffer()), hv=new DataView(head.buffer);
  if(!bytesEqual(head.slice(0,8),MAGIC)||hv.getUint32(8,true)!==VERSION) throw new Error('不是受支持的 MuseCanvas 工程包');
  const mlen=hv.getUint32(12,true);
  if(!mlen||mlen>BUNDLE_LIMITS.manifest||HEADER_SIZE+mlen>file.size) throw new Error('工程清单长度异常');
  let manifest;
  try {manifest=JSON.parse(dec.decode(await file.slice(HEADER_SIZE,HEADER_SIZE+mlen).arrayBuffer()));} catch {throw new Error('清单不是有效 JSON / UTF-8');}
  forbidUnsafeKeys(manifest);
  requireKeys(manifest,['format','version','project','assetRefs','records']);
  if(manifest.format!=='MuseCanvas'||manifest.version!==VERSION || !Array.isArray(manifest.assetRefs) || !Array.isArray(manifest.records) || manifest.records.length>BUNDLE_LIMITS.assets || manifest.assetRefs.length>BUNDLE_LIMITS.assets) throw new Error('工程清单版本/素材数量无效');
  checkProjectEnvelope(manifest.project,validateProject);
  const refs=new Map(), records=new Map(), idMeta=new Map(manifest.project.assets.map(a=>[a.id,a]));
  if (manifest.assetRefs.length!==idMeta.size) throw new Error('素材引用数量不匹配');
  for(const r of manifest.assetRefs){
    requireKeys(r,['id','sha256']);
    if(!idMeta.has(r.id)||refs.has(r.id)||typeof r.sha256!=='string'||!hashPattern.test(r.sha256)|| (idMeta.get(r.id).sha256 && idMeta.get(r.id).sha256!==r.sha256)) throw new Error('素材引用无效');
    refs.set(r.id,r.sha256);
  }
  let cursor=HEADER_SIZE+mlen;
  const referencedHashes=new Set(refs.values());
  for(const r of manifest.records){
    requireKeys(r,['sha256','mime','byteLength']);
    if(typeof r.sha256!=='string'||!referencedHashes.has(r.sha256)||records.has(r.sha256)||typeof r.mime!=='string') throw new Error('素材记录无效或未引用');
    assertSizes(r.byteLength);
    if(cursor+r.byteLength>file.size) throw new Error('素材记录已截断');
    records.set(r.sha256,{...r,blob:file.slice(cursor,cursor+r.byteLength,r.mime)});
    cursor+=r.byteLength;
  }
  if(records.size!==referencedHashes.size||cursor!==file.size) throw new Error('工程素材缺失/多余尾部字节');
  const assetBlobs=new Map();
  for(const a of manifest.project.assets){
    const record=records.get(refs.get(a.id));
    if(record.byteLength!==a.byteLength||normalized(a.mime,a.kind)!==record.mime) throw new Error('素材元数据与记录不一致');
    signal?.throwIfAborted();
    if(await sniff(record.blob,a.kind)!==record.mime) throw new Error('素材签名不一致');
    if(!record.verified){if(await digest(record.blob)!==record.sha256) throw new Error('工程素材完整性校验失败');record.verified=true;}
    assetBlobs.set(a.id,record.blob);
  }
  for(const a of manifest.project.assets){signal?.throwIfAborted();if(validateMedia)await validateMedia(a,assetBlobs.get(a.id),signal);else if(a.kind!=='lyrics')throw new Error('工程导入需要实际媒体解码校验器');}
  signal?.throwIfAborted();
  return {project:manifest.project,assetBlobs,manifest};
}
