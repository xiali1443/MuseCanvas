import {describe,it,expect} from 'vitest'
import {PARAMETER_REGISTRY} from '../../src/renderer/registry'
import {applyTransaction,assertProject} from '../../src/contracts'
import type {Asset} from '../../src/contracts'
import {addEffectCommand,ASPECTS,cleanName,createProject,preflightImage,ProjectHistory,replaceAudioCommands,audioMime,checkByteSize} from '../../src/editor/projectModel'
const ctx={registry:PARAMETER_REGISTRY,builtinKeys:new Set(['between-tides-v1'])}
const img:Asset={id:'image-a',kind:'image',name:'local.png',mime:'image/png',byteLength:1800,source:'local',width:640,height:480}
const audio:Asset={id:'audio-a',kind:'audio',name:'local.wav',mime:'audio/wav',byteLength:44120,source:'local',duration:8.2}
const png=(width:number,height:number)=>{
 const b=new Uint8Array(33),d=new DataView(b.buffer);b.set([137,80,78,71,13,10,26,10]);d.setUint32(8,13);b.set([73,72,68,82],12);d.setUint32(16,width);d.setUint32(20,height);return new Blob([b])
}
const jpeg=(width:number,height:number)=>{
 const b=Uint8Array.from([0xff,0xd8,0xff,0xc0,0,8,8,height>>8,height&255,width>>8,width&255,0,0xff,0xd9]);return new Blob([b])
}
const webp=(width:number,height:number,animated=false)=>{
 const b=new Uint8Array(30),d=new DataView(b.buffer),str=(i:number,s:string)=>b.set(Array.from(s,x=>x.charCodeAt(0)),i);str(0,'RIFF');d.setUint32(4,b.length-8,true);str(8,'WEBP');str(12,'VP8X');d.setUint32(16,10,true);b[20]=animated?2:0;const u=(i:number,x:number)=>{b[i]=x&255;b[i+1]=(x>>8)&255;b[i+2]=(x>>16)&255};u(24,width-1);u(27,height-1);return new Blob([b])
}
describe('real editor model',()=>{
 it('creates validated scene without network or media; correct initial ranges',()=>{
  const p=createProject(ctx);expect(p.layers[0]?.kind).toBe('scene');expect(p.assets).toEqual([]);expect(p.duration).toBe(30);expect(p.layers[0]?.range).toEqual({start:0,end:30});expect(()=>assertProject(p,ctx)).not.toThrow()
 })
 it('creates image-only project with original local metadata and audio duration',()=>{
  const p=createProject(ctx,{image:img,audio,aspect:ASPECTS[2]});expect(p.layers[0]?.kind).toBe('image');expect(p.audioAssetId).toBe(audio.id);expect(p.duration).toBe(8.2);expect(p.canvas.width).toBe(1080);expect(p.canvas.height).toBe(1920)
  expect(p.layers[0]?.transform).toMatchObject({x:540,y:960,width:1080,height:1920});expect(p.assets).toEqual([img,audio]);expect(()=>assertProject(p,ctx)).not.toThrow()
 })
 it('adds true effect entities and validates actual parameter registry',()=>{
  const p=createProject(ctx,{image:img});const h=new ProjectHistory(p,ctx)
  h.commit([addEffectCommand(h.project,'rain'),addEffectCommand(h.project,'fireflies'),addEffectCommand(h.project,'dynamic-light')])
  expect(h.project.layers.length).toBe(4)
  const layer=h.project.layers[1]!
  h.commit([{op:'setParam',layerId:layer.id,key:'density',value:.6}]);expect(h.project.layers[1]?.params.density).toBe(.6)
  const rev=h.project.revision;expect(()=>h.commit([{op:'setParam',layerId:layer.id,key:'density',value:99}])).toThrow();expect(h.project.revision).toBe(rev)
 })
 it('undo and redo restore content with monotonic revision, no-op is not history',()=>{
  const p=createProject(ctx),h=new ProjectHistory(p,ctx);h.commit([{op:'setTitle',title:p.title}]);expect(h.canUndo).toBe(false)
  h.commit([{op:'setTitle',title:'编辑'}]);expect(h.project.revision).toBe(1)
  h.undo();expect(h.project.title).toBe(p.title);expect(h.project.revision).toBe(2);h.redo();expect(h.project.title).toBe('编辑');expect(h.project.revision).toBe(3)
  h.undo();h.commit([{op:'setTitle',title:'新路径'}]);expect(h.canRedo).toBe(false)
 })
 it('same baseRevision produces distinct validated transient values, committed unchanged',()=>{
  const p=createProject(ctx),h=new ProjectHistory(p,ctx),id=p.layers[0]!.id
  const one=applyTransaction(p,p.revision,[{op:'setParam',layerId:id,key:'swimSpeed',value:.3}],ctx).project
  const two=applyTransaction(p,p.revision,[{op:'setParam',layerId:id,key:'swimSpeed',value:1.2}],ctx).project
  expect(one.revision).toBe(two.revision);expect(one.layers[0]!.params.swimSpeed).not.toBe(two.layers[0]!.params.swimSpeed);expect(h.project.revision).toBe(0)
  h.commit([{op:'setParam',layerId:id,key:'swimSpeed',value:1.2}]);expect(h.project.layers[0]?.params.swimSpeed).toBe(1.2);h.undo();expect(h.project.layers[0]?.params.swimSpeed).toBeUndefined()
 })
 it('image/photo range and audio-linked new duration stay internally valid',()=>{
  const p=createProject(ctx,{image:img,audio})
  const next:Asset={...audio,id:'audio-b',duration:4}
  const out=applyTransaction(p,p.revision,replaceAudioCommands(p,next),ctx).project
  expect(out.duration).toBe(4);expect(out.layers[0]?.range.end).toBe(4);expect(out.audioAssetId).toBe('audio-b');expect(out.assets.some(a=>a.id===audio.id)).toBe(false);expect(()=>assertProject(out,ctx)).not.toThrow()
 })
 it('sets aspect ratio with scene exactly filling stage',()=>{
  const p=createProject(ctx);const a=ASPECTS[1]
  const result=applyTransaction(p,p.revision,[{op:'setCanvas',canvas:{width:a.width,height:a.height,background:p.canvas.background},reflow:'preserve-relative'}],ctx).project
  expect(result.layers[0]?.transform).toMatchObject({x:720,y:720,width:1440,height:1440})
 })
})
describe('bounded local raster input preflight',()=>{
 it('reads exact PNG dimensions without decoding',async()=>expect(await preflightImage(png(400,300))).toEqual({mime:'image/png',width:400,height:300}))
 it('rejects PNG giant and aggregate pixel budget before decode',async()=>{
  await expect(preflightImage(png(8193,1))).rejects.toThrow('尺寸')
  await expect(preflightImage(png(8192,8192))).rejects.toThrow('尺寸')
 })
 it('reads JPEG bounded SOF dimensions and rejects dimensions before decode',async()=>{
  expect(await preflightImage(jpeg(600,320))).toEqual({mime:'image/jpeg',width:600,height:320})
  await expect(preflightImage(jpeg(65535,1000))).rejects.toThrow('尺寸')
 })
 it('reads WebP extended dimensions, rejects animation/too large',async()=>{
  expect(await preflightImage(webp(321,241))).toEqual({mime:'image/webp',width:321,height:241})
  await expect(preflightImage(webp(321,241,true))).rejects.toThrow('静态')
  await expect(preflightImage(webp(8900,300))).rejects.toThrow('尺寸')
 })
 it('rejects SVG, empty, truncated and non-image regardless of claimed type',async()=>{
  await expect(preflightImage(new Blob(['<svg/>'],{type:'image/png'}))).rejects.toThrow()
  await expect(preflightImage(new Blob())).rejects.toThrow()
  await expect(preflightImage(new Blob([new Uint8Array([255,216,255])]))).rejects.toThrow()
 })
 it('normalizes file names and recognizes actual WAV header; empty guard',async()=>{
  expect(cleanName('../x\\a.png','file')).not.toMatch(/[/\\]/)
  const b=new Uint8Array(16);b.set([82,73,70,70]);b.set([87,65,86,69],8);expect(await audioMime(new Blob([b]))).toBe('audio/wav')
  expect(()=>checkByteSize(new Blob())).toThrow()
 })
})
