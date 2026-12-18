import {describe,expect,test,vi} from 'vitest'
import type {ExportSettings,Project,Renderer} from '../../src/contracts'
import {makeMillisecondSchedule,validateExtendedSettings,base64Length,extendedFilename,EXTENDED_EXPORT_LIMITS} from '../../src/export/extended-settings'
import {parseNativeWebP,muxAnimationFrame,buildAnimatedWebP,exportProjectWebP} from '../../src/export/webp'
import {exportProjectCard,safeCardJSON,escapeCardHTML} from '../../src/export/card'
import {CARD_PLAYER} from '../../src/export/card-player'
const settings=(patch:Partial<ExportSettings>={}):ExportSettings=>({format:'webp',viewport:{width:480,height:270},start:0,end:2,fps:20,quality:'balanced',motion:'normal',embedAudio:false,jpegQuality:.9,...patch})
const title=()=>'<img src=x onerror=alert(1)></script>&"\'你好'
const p:Project={schemaVersion:1,id:'p',revision:0,title:title(),seed:1,canvas:{width:480,height:270,background:'#102030'},duration:30,audioAssetId:null,assets:[],layers:[],tracks:[],audioMappings:[],timeline:{loop:{enabled:false,start:0,end:30}}}
const enc=new TextEncoder(),u24=(n:number)=>[n&255,(n>>>8)&255,(n>>>16)&255]
const chunk=(tag:string,content:number[])=>{const h=new Uint8Array(8+content.length+(content.length&1));h.set(enc.encode(tag));new DataView(h.buffer).setUint32(4,content.length,true);h.set(content,8);return h}
const riff=(chunks:Uint8Array[],mime='image/webp')=>{const size=4+chunks.reduce((s,b)=>s+b.length,0),head=new Uint8Array(12);head.set(enc.encode('RIFF'));new DataView(head.buffer).setUint32(4,size,true);head.set(enc.encode('WEBP'),8);return new Blob([head,...chunks],{type:mime})}
// Structural header test fixtures only. Full codec validity verified with browser +
// independent Pillow/libwebp actual encoded bytes in browser_actual.py.
const vp8=(w=32,h=24)=>chunk('VP8 ',[0,0,0,0x9d,1,0x2a,w&255,w>>>8,h&255,h>>>8,1,2])
const vp8l=(w=32,h=24,alpha=true)=>{const n=(w-1)|((h-1)<<14)|(alpha?0x10000000:0);return chunk('VP8L',[0x2f,n&255,n>>>8&255,n>>>16&255,n>>>24,1])}
const vp8x=(flags=0,w=32,h=24)=>chunk('VP8X',[flags,0,0,0,...u24(w-1),...u24(h-1)])
const rgba=()=>riff([vp8x(16),chunk('ALPH',[0,1]),vp8()])
describe('millisecond schedule and format budgets',()=>{
 test.each([5,10,12,15,20,24,25,30])('%s fps 30s exact duration, monotonic',fps=>{const frames=makeMillisecondSchedule({start:.3,end:30.3,fps});expect(frames.length).toBe(30*fps);expect(frames.reduce((n,f)=>n+f.delayMs,0)).toBe(30000);expect(frames.every((f,i)=>f.index===i&&Math.abs(f.timeSec-(.3+i/fps))<1e-8&&f.delayMs>=11)).toBe(true)})
 test('fractional duration no drift tiny final sliver merged',()=>{const f=makeMillisecondSchedule({start:1,end:2.004,fps:30});expect(f.length).toBe(30);expect(f.reduce((n,f)=>n+f.delayMs,0)).toBe(1004);expect(f.at(-1)?.delayMs).toBeGreaterThan(11)})
 test('zero duration and invalid FPS',()=>{expect(()=>makeMillisecondSchedule({start:0,end:0,fps:20})).toThrow();expect(()=>makeMillisecondSchedule({start:0,end:2,fps:31})).toThrow()})
 test('actual dimensions budgets',()=>{expect(()=>validateExtendedSettings(settings({viewport:{width:1300,height:400}}),30,'webp')).toThrow();expect(()=>validateExtendedSettings(settings({viewport:{width:960,height:960}}),30,'html')).toThrow()})
 test('pixel-frame work budget',()=>{expect(()=>validateExtendedSettings(settings({viewport:{width:1250,height:800},end:30,fps:30}),30,'webp')).toThrow();expect(()=>validateExtendedSettings(settings({format:'html',viewport:{width:960,height:540},end:30,fps:30}),30,'html')).toThrow()})
 test('valid short HTML and WebP',()=>{expect(validateExtendedSettings(settings(),30,'webp').format).toBe('webp');expect(validateExtendedSettings(settings({format:'html',embedAudio:true}),30,'html').format).toBe('html')})
 test('WebP cannot embed audio',()=>expect(()=>validateExtendedSettings(settings({embedAudio:true}),30,'webp')).toThrow())
 test('safe filename and base64 cap',()=>{expect(extendedFilename('CON','webp')).toBe('MuseCanvas-CON.webp');expect(extendedFilename('foo/bar','html')).toBe('foo_bar.html');expect(base64Length(1)).toBe(4);expect(base64Length(3)).toBe(4);expect(base64Length(4)).toBe(8)})
})
describe('native static header validation and real RIFF structure',()=>{
 test('VP8 lossy opaque',async()=>{const r=await parseNativeWebP(riff([vp8()]),32,24);expect(r.alpha).toBe(false);expect(r.chunks.length).toBe(1)})
 test('VP8L alpha',async()=>{const r=await parseNativeWebP(riff([vp8l()]),32,24);expect(r.alpha).toBe(true)})
 test('extended alpha',async()=>{const r=await parseNativeWebP(rgba(),32,24);expect(r.alpha).toBe(true);expect(r.chunks.length).toBe(2)})
 test('mislabeled image',async()=>await expect(parseNativeWebP(riff([vp8()],'image/png'),32,24)).rejects.toThrow())
 test('wrong dims',async()=>await expect(parseNativeWebP(riff([vp8(31,24)]),32,24)).rejects.toThrow())
 test('already animated',async()=>await expect(parseNativeWebP(riff([vp8x(2),chunk('ANIM',[0,0,0,0,0,0]),vp8()]),32,24)).rejects.toThrow())
 test('duplicate image chunk',async()=>await expect(parseNativeWebP(riff([vp8(),vp8l()]),32,24)).rejects.toThrow())
 test('truncated RIFF length',async()=>await expect(parseNativeWebP(riff([vp8()]).slice(0,-1,'image/webp'),32,24)).rejects.toThrow())
 test('invalid alpha order',async()=>await expect(parseNativeWebP(riff([vp8x(16),vp8(),chunk('ALPH',[0,1])]),32,24)).rejects.toThrow())
 test('metadata excluded',async()=>{const b=riff([vp8x(4),vp8(),chunk('XMP ',[88,77,80])]),r=await parseNativeWebP(b,32,24);expect(r.chunks.length).toBe(1)})
 test('mux full canvas, duration, no blending, alpha, infinite loop',async()=>{const a=await muxAnimationFrame(rgba(),32,24,33),b=await muxAnimationFrame(riff([vp8l()]),32,24,34),out=buildAnimatedWebP([a,b],32,24),buf=new Uint8Array(await out.arrayBuffer()),dv=new DataView(buf.buffer),tag=(i:number)=>String.fromCharCode(...buf.slice(i,i+4));expect(tag(0)).toBe('RIFF');expect(dv.getUint32(4,true)).toBe(buf.length-8);expect(tag(8)).toBe('WEBP');expect(tag(12)).toBe('VP8X');expect(buf[20]).toBe(18);expect(tag(30)).toBe('ANIM');expect(dv.getUint16(42,true)).toBe(0);expect(tag(44)).toBe('ANMF');expect(buf[64]).toBe(33);expect(buf[67]).toBe(2);expect(tag(44+a.part.size)).toBe('ANMF');expect(buf[64+a.part.size]).toBe(34);expect(out.type).toBe('image/webp')})
 test('invalid short delay rejected',async()=>await expect(muxAnimationFrame(rgba(),32,24,1)).rejects.toThrow())
 test('fabricated mux frame rejected',async()=>{const a=await muxAnimationFrame(rgba(),32,24,33);expect(()=>buildAnimatedWebP([a,{...a}],32,24)).toThrow()})
})
describe('card security and preflight',()=>{
 test('HTML and JSON cannot close script',()=>{const t=title(),e=escapeCardHTML(t),j=safeCardJSON({title:t});expect(e).not.toContain('<img');expect(j).not.toContain('</script>');expect(JSON.parse(j).title).toBe(t);expect(CARD_PLAYER).not.toContain('innerHTML');expect(CARD_PLAYER).not.toContain('fetch(')})
 test('explicit audio consent before render or audio access',async()=>{const factory=vi.fn(()=>{throw new Error('unexpected renderer')});await expect(exportProjectCard({project:p,settings:settings({format:'html',embedAudio:true}),rendererFactory:factory})).rejects.toThrow('明确确认');expect(factory).not.toHaveBeenCalled()})
 test('empty audio after consent rejected before render',async()=>{const factory=vi.fn(()=>{throw new Error('unexpected renderer')});await expect(exportProjectCard({project:p,settings:settings({format:'html',embedAudio:true}),confirmedEmbedAudio:true,rendererFactory:factory})).rejects.toThrow('有效本地音源');expect(factory).not.toHaveBeenCalled()})
 test('abort before renderer',async()=>{const ctrl=new AbortController();ctrl.abort();const factory=vi.fn(()=>{throw new Error('unexpected renderer')});await expect(exportProjectWebP({project:p,settings:settings(),rendererFactory:factory,signal:ctrl.signal})).rejects.toThrow();expect(factory).not.toHaveBeenCalled()})
 test('abort while renderer creation disposes',async()=>{const ctrl=new AbortController(),dispose=vi.fn(),renderer={prepare:vi.fn(),renderAt:vi.fn(),readFrame:vi.fn(),dispose} as unknown as Renderer;await expect(exportProjectWebP({project:p,settings:settings(),rendererFactory:async()=>{ctrl.abort();return renderer},signal:ctrl.signal})).rejects.toThrow();expect(dispose).toHaveBeenCalledTimes(1);expect(renderer.prepare).not.toHaveBeenCalled()})
 test('prepare failure disposes',async()=>{const dispose=vi.fn(),renderer={prepare:vi.fn(async()=>{throw new Error('prepare failure')}),renderAt:vi.fn(),readFrame:vi.fn(),dispose} as unknown as Renderer;await expect(exportProjectWebP({project:p,settings:settings(),rendererFactory:()=>renderer})).rejects.toThrow('prepare failure');expect(dispose).toHaveBeenCalledTimes(1)})
 test('budgets deterministic',()=>expect(EXTENDED_EXPORT_LIMITS.cardAudioBytes).toBe(16*1024*1024))
})
