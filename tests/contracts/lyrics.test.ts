import {describe,expect,it} from 'vitest'
import type {Asset,Project,TextLayer,ParameterRegistry} from '../../src/contracts'
import {applyTransaction,assertProject,previewAIPlan,restoreContent,validateProject} from '../../src/contracts'
import {analyseLRC,lyricAt,parseLRC} from '../../src/project/lrc'
import {decodeLyricsFile} from '../../src/project/lyrics'
import {verifyProjectAsset} from '../../src/project/media'
import {drawTextCanvas} from '../../src/renderer/text'

const layer:TextLayer={id:'text1',kind:'text',name:'文字',visible:true,locked:false,range:{start:0,end:30},blendMode:'normal',params:{},transform:{x:50,y:50,width:100,height:100,opacity:1,rotation:0},text:'普通文字',fontFamily:'sans',fontSize:12,fontWeight:600,letterSpacing:0,color:'#ffffff',align:'center',stroke:'#000000',strokeWidth:0,shadowColor:'#000000',shadowBlur:0}
const lyric:Asset={id:'lyrics1',kind:'lyrics',name:'original.lrc',source:'local',mime:'text/plain',byteLength:24}
const image:Asset={id:'image1',kind:'image',name:'original.png',source:'local',mime:'image/png',byteLength:24,width:12,height:12}
const p:Project={id:'project1',schemaVersion:1,revision:0,title:'原创歌词测试',seed:1,canvas:{width:640,height:360,background:'#101010'},duration:30,audioAssetId:null,assets:[image],layers:[layer],tracks:[],audioMappings:[],timeline:{loop:{start:0,end:30,enabled:false}}}
const context={registry:{} as ParameterRegistry}
const file=(content:BlobPart[],name='original.lrc',type='application/octet-stream')=>new File(content,name,{type})
const good='[00:01.00]山在呼吸\n[00:02.30][00:07]月亮 [在水中]\n[00:04]\n'
describe('real local LRC parser',()=>{
 it('supports BOM, leading multiple tags, varied fractions, literal brackets, CRLF, blank cues, exact boundaries',()=>{
  const rows=parseLRC('\uFEFF[ar:原创歌手]\r\n'+good+'[00:03.4]三\n[00:06:123]六\n[00:60.00]坏\n[31:00]越界')
  expect(rows).toEqual([{time:1,text:'山在呼吸'},{time:2.3,text:'月亮 [在水中]'},{time:3.4,text:'三'},{time:4,text:''},{time:6.123,text:'六'},{time:7,text:'月亮 [在水中]'}])
  expect(lyricAt(rows,.999)).toBeUndefined()
  expect(lyricAt(rows,1)?.text).toBe('山在呼吸')
  expect(lyricAt(rows,4)?.text).toBe('')
  expect(lyricAt(rows,8)?.text).toBe('月亮 [在水中]')
  expect(lyricAt(rows,1)?.text).toBe('山在呼吸')
 })
 it('applies one global offset (positive later, negative clamp), last duplicate wins',()=>{
  expect(parseLRC('[00:01.20]前\n[offset:+250]\n[00:01.2]后')).toEqual([{time:1.45,text:'后'}])
  expect(parseLRC('[offset:-2500]\n[00:01]甲\n[00:02]乙\n[00:04]丙')).toEqual([{time:0,text:'乙'},{time:1.5,text:'丙'}])
 })
 it('skips unsupported untimed and malformed tags, bounds complex rows',()=>{
  expect(parseLRC('[ti:标题]\nuntimed\n[00:99]bad\n[00:01][00:999]bad\n[1:02.005]好')).toEqual([{time:62.005,text:'好'}])
  expect(analyseLRC('[00:01]'+('x'.repeat(4097))).overflow).toBe(true)
  expect(analyseLRC('[00:01]A\n'.repeat(5001)).overflow).toBe(true)
 })
})
describe('verified LRC import',()=>{
 it('verifies actual UTF8 bytes, MIME, SHA256; hash mismatch detected',async()=>{
  const f=file([good]),result=await decodeLyricsFile(f,'lyrics1',30)
  expect(result.asset).toMatchObject({kind:'lyrics',source:'local',mime:'text/plain',byteLength:f.size})
  expect(result.asset.sha256).toMatch(/^[a-f0-9]{64}$/)
  expect(result.cueCount).toBe(4);expect(await result.blob.text()).toBe(good)
  expect((await verifyProjectAsset(result.asset,result.blob)).sha256).toBe(result.asset.sha256)
  await expect(verifyProjectAsset({...result.asset,sha256:'0'.repeat(64)},result.blob)).rejects.toThrow(/哈希/)
 })
 it.each([
  ['empty',[]],['too big',[new Uint8Array(1024*1024+1)]],['bad UTF8',[new Uint8Array([0xff,0xff])]],['binary',[new Uint8Array([0,2,3])]],['HTML',['[00:01]<script>bad</script>']],['missing times',['untimed']],['invalid seconds',['[00:60]bad']],['outside duration',['[00:31]late']],['blank only',['[00:01]']],['long row',['[00:01]'+('x'.repeat(4097))]]
 ] as [string,BlobPart[]][])('rejects %s without creating partial metadata',async(_label,parts)=>{await expect(decodeLyricsFile(file(parts),'lyrics1',30)).rejects.toThrow()})
 it('accepts mixed timed lyric and ignores unattested metadata or outside range',async()=>{const r=await decodeLyricsFile(file(['[ar:不作为歌手元数据]\n[00:01]好\n[00:31]late']),'lyrics1',30);expect(r.cueCount).toBe(1);expect(r.asset.name).toBe('original.lrc')})
})
describe('manual binding command and compatibility',()=>{
 it('legacy ordinary text remains valid and atomic add/bind/clear/remove works',()=>{
  assertProject(p,context)
  const bound=applyTransaction(p,0,[{op:'putAsset',asset:lyric},{op:'setLyrics',layerId:layer.id,assetId:lyric.id}],context).project
  expect(bound.layers[0]).toMatchObject({text:layer.text,lyricsAssetId:lyric.id});expect(p.assets).toHaveLength(1)
  const cleared=applyTransaction(bound,1,[{op:'setLyrics',layerId:layer.id,assetId:null},{op:'removeAsset',assetId:lyric.id}],context).project
  expect(cleared.layers[0]).toEqual(layer);expect(cleared.assets).toEqual(p.assets)
  const restored=restoreContent(cleared,bound,context);expect(restored.layers[0]).toMatchObject({lyricsAssetId:lyric.id})
 })
 it('rejects missing/wrong/locked bindings and oversized declarations, no mutation',()=>{
  const before=structuredClone(p)
  for(const bad of ['missing',image.id])expect(()=>applyTransaction(p,0,[{op:'putAsset',asset:lyric},{op:'setLyrics',layerId:layer.id,assetId:bad}],context)).toThrow()
  const locked={...p,layers:[{...layer,locked:true}]};expect(()=>applyTransaction(locked,0,[{op:'putAsset',asset:lyric},{op:'setLyrics',layerId:layer.id,assetId:lyric.id}],context)).toThrow(/lock/i)
  expect(validateProject({...p,assets:[{...lyric,byteLength:1024*1024+1}]},context).ok).toBe(false)
  expect(p).toEqual(before)
 })
 it('rejects non-text targets and explicit AI operation; removing still referenced asset fails',()=>{
  const imgLayer={id:'pic',kind:'image',name:'图片',visible:true,locked:false,range:layer.range,blendMode:'normal',params:{},transform:layer.transform,assetId:image.id,fit:'contain'} as const
  expect(()=>applyTransaction({...p,layers:[imgLayer]},0,[{op:'putAsset',asset:lyric},{op:'setLyrics',layerId:'pic',assetId:lyric.id}],context)).toThrow(/text/)
  const bound=applyTransaction(p,0,[{op:'putAsset',asset:lyric},{op:'setLyrics',layerId:layer.id,assetId:lyric.id}],context).project
  expect(()=>applyTransaction(bound,1,[{op:'removeAsset',assetId:lyric.id}],context)).toThrow()
  expect(()=>previewAIPlan(bound,{baseRevision:1,summary:'example',warnings:[],unsupported:[],operations:[{op:'setLyrics',layerId:layer.id,assetId:null}]},context)).toThrow(/not supported for AI/)
 })
})
describe('renderer actual canvas drawing inputs',()=>{
 function draw(authored:TextLayer,time:number,entry?:{text:string;time:number}){
  const ink:{text:string;alpha:number;y:number}[]=[]
  const ctx={globalAlpha:1,clearRect(){},save(){},restore(){},measureText:(s:string)=>({width:s.length*5}),fillText(t:string,_x:number,y:number){ink.push({text:t,alpha:this.globalAlpha,y})},strokeText(){}}
  drawTextCanvas(ctx as unknown as CanvasRenderingContext2D,100,100,authored,{},1,time,entry)
  return ink
 }
 it('ordinary text unaffected, bound first cue is blank, blank cue clears, real line replaces text',()=>{
  expect(draw(layer,0)[0]?.text).toBe(layer.text)
  const b={...layer,lyricsAssetId:lyric.id}
  expect(draw(b,0)).toEqual([])
  expect(draw(b,4,{text:'',time:4})).toEqual([])
  expect(draw(b,2.3,{text:'真实歌词',time:2.3})[0]?.text).toBe('真实歌词')
 })
 it('fade smoothstep and slide offset respond only to actual cue time',()=>{
  const cue={text:'月',time:2},b={...layer,lyricsAssetId:lyric.id}
  const none=draw({...b,lyricAnimation:'none'},2.175,cue)[0]!
  const fade=draw({...b,lyricAnimation:'fade'},2.175,cue)[0]!
  const slide=draw({...b,lyricAnimation:'slide'},2.175,cue)[0]!
  expect(fade.alpha).toBeCloseTo(.5);expect(fade.y).toBe(none.y)
  expect(slide.alpha).toBeCloseTo(.5);expect(slide.y).toBeGreaterThan(none.y)
  expect(draw({...b,lyricAnimation:'slide'},3,cue)).toEqual(draw({...b,lyricAnimation:'none'},3,cue))
 })
})

import {vi} from 'vitest'
import {TextTextures} from '../../src/renderer/text'
it('texture cache uses actual time in reduced motion and prunes only unreferenced lyric IDs',()=>{
 const drawn:{text:string;alpha:number;y:number}[]=[]
 const ctx={globalAlpha:1,clearRect(){},save(){},restore(){},measureText:(s:string)=>({width:s.length*5}),fillText(t:string,_x:number,y:number){drawn.push({text:t,alpha:this.globalAlpha,y})},strokeText(){}}
 const canvas={width:0,height:0,getContext:()=>ctx}
 vi.stubGlobal('document',{createElement:()=>canvas})
 try{
  const tx=new TextTextures(),l={...layer,lyricsAssetId:lyric.id,lyricAnimation:'slide' as const},source='[00:01]first\n[00:03]second'
  tx.render(l,{},l.transform,1,.5,source);expect(drawn).toHaveLength(0)
  tx.render(l,{},l.transform,1,1.1,source);expect(drawn.at(-1)?.text).toBe('first');expect(drawn.at(-1)?.alpha).toBeLessThan(1)
  tx.render(l,{},l.transform,1,1.1,source,'reduced');expect(drawn.at(-1)?.alpha).toBe(1)
  tx.render(l,{},l.transform,1,3,source,'reduced');expect(drawn.at(-1)).toMatchObject({text:'second',alpha:1})
  tx.render({...l,id:'text2',lyricsAssetId:'lyrics2'},{},l.transform,1,2,'[00:01]third')
  // No GPU allocation: CanvasTexture metadata and real parsing/paint path only.
  const cache=(tx as unknown as {lyricsCache:Map<string,unknown>}).lyricsCache
  expect([...cache.keys()]).toEqual([lyric.id,'lyrics2'])
  tx.prune(new Set(['text1']),new Set([lyric.id]))
  expect([...cache.keys()]).toEqual([lyric.id]);expect(tx.count()).toBe(1)
  tx.prune(new Set(['text1']),new Set());expect(cache.size).toBe(0)
  tx.dispose()
 }finally{vi.unstubAllGlobals()}
})
