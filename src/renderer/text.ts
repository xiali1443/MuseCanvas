import * as THREE from 'three'
import type { ParamValue,TextLayer,Transform } from '../contracts/types'
import { clamp } from './math'
const families:Record<TextLayer['fontFamily'],string>={sans:'Arial, "Noto Sans", "Microsoft YaHei", sans-serif',serif:'Georgia, "Noto Serif", serif',mono:'"Courier New", monospace'}
function n(r:Record<string,ParamValue>,k:string,f:number){const v=r[k];return typeof v==='number'&&Number.isFinite(v)?v:f}
function s(r:Record<string,ParamValue>,k:string,f:string){const v=r[k];return typeof v==='string'?v:f}
export interface Lyric { time:number; text:string }
export function parseLRC(raw:string):Lyric[]{
 const out:Lyric[]=[]
 for(const line of raw.split(/\r?\n/)){
  const tags=[...line.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)]
  const text=line.replace(/\[[^\]]*\]/g,'').trim()
  for(const m of tags){const min=Number(m[1]),sec=Number(m[2]),fraction=m[3]?Number('0.'+m[3]):0;if(sec<60&&min>=0&&text)out.push({time:min*60+sec+fraction,text})}
 }
 return out.sort((a,b)=>a.time-b.time)
}
export function lyricAt(rows:readonly Lyric[],time:number):Lyric|undefined{
 let lo=0,hi=rows.length
 while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid]!.time<=time)lo=mid+1;else hi=mid}
 return lo>0?rows[lo-1]:undefined
}
function glyphs(str:string):string[]{
 // Grapheme cluster iteration preserves surrogate pairs and common emoji sequences.
 if(typeof Intl.Segmenter!=='undefined')return Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(str),v=>v.segment)
 return Array.from(str)
}
function measure(ctx:CanvasRenderingContext2D,text:string,space:number):number{
 if(!space)return ctx.measureText(text).width
 const parts=glyphs(text);return parts.reduce((t,g)=>t+ctx.measureText(g).width,0)+Math.max(0,parts.length-1)*space
}
function lines(ctx:CanvasRenderingContext2D,text:string,width:number,spacing:number):string[]{
 const output:string[]=[]
 for(const line of text.split('\n')){
  if(!line){output.push('');continue}
  let current=''
  for(const part of glyphs(line)){
   if(current&&measure(ctx,current+part,spacing)>width){output.push(current);current=part}
   else current+=part
   if(output.length>=160)return output
  }
  output.push(current)
 }
 return output
}
export function drawTextCanvas(ctx:CanvasRenderingContext2D,w:number,h:number,layer:TextLayer,values:Record<string,ParamValue>,scale:number,time:number,lyric?:Lyric){
 const size=clamp(n(values,'fontSize',layer.fontSize)*scale,2,Math.max(2,4096*scale))
 const spacing=n(values,'letterSpacing',layer.letterSpacing)*scale,stroke=clamp(n(values,'strokeWidth',layer.strokeWidth)*scale,0,80)
 const text=lyric?.text??s(values,'text',layer.text);ctx.clearRect(0,0,w,h)
 ctx.save();ctx.font=layer.fontWeight+' '+size+'px '+families[layer.fontFamily];ctx.textAlign='left';ctx.textBaseline='middle'
 ctx.fillStyle=s(values,'color',layer.color);ctx.strokeStyle=s(values,'stroke',layer.stroke);ctx.lineWidth=stroke;ctx.lineJoin='round'
 const blur=clamp(n(values,'shadowBlur',layer.shadowBlur)*scale,0,80);ctx.shadowBlur=blur;ctx.shadowColor=blur?s(values,'shadowColor',layer.shadowColor):'transparent'
 const margin=Math.min(w*.18,Math.max(stroke+blur,2,Math.floor(size*.15)))
 const rows=lines(ctx,text,Math.max(1,w-2*margin),spacing)
 const lh=size*1.22
 let alpha=1,slide=0
 if(lyric&&layer.lyricAnimation&&layer.lyricAnimation!=='none'){
  const t=clamp((time-lyric.time)/.35,0,1);alpha=t*t*(3-2*t)
  if(layer.lyricAnimation==='slide')slide=(1-alpha)*size*.42
 }
 ctx.globalAlpha=alpha
 rows.forEach((line,i)=>{
  const tw=measure(ctx,line,spacing),x=layer.align==='left'?margin:layer.align==='right'?w-margin-tw:(w-tw)/2
  const y=h/2+(i-(rows.length-1)/2)*lh+slide
  if(!spacing){if(stroke>0)ctx.strokeText(line,x,y);ctx.fillText(line,x,y);return;}
  let pos=x;for(const g of glyphs(line)){if(stroke>0)ctx.strokeText(g,pos,y);ctx.fillText(g,pos,y);pos+=ctx.measureText(g).width+spacing}
 })
 ctx.restore()
}
interface Entry {canvas:HTMLCanvasElement;texture:THREE.CanvasTexture;key:string}
export class TextTextures{
 private textures=new Map<string,Entry>();private lyricsCache=new Map<string,{source:string;rows:Lyric[]}>()
 render(layer:TextLayer,values:Record<string,ParamValue>,t:Transform,scale:number,time:number,lyrics?:string){
  const resScale=Math.min(scale,2048/Math.max(1,t.width,t.height))
  const width=clamp(Math.ceil(t.width*resScale),1,2048),height=clamp(Math.ceil(t.height*resScale),1,2048)
  let e=this.textures.get(layer.id)
  // WebGL2 allocates immutable storage for a texture's original dimensions.
  // Updating an existing CanvasTexture after a backing-size change can sample
  // old texels or upload out of bounds. Preserve same-size caching, but give
  // each size change a new source/texture and release the old GPU allocation.
  if(!e||e.canvas.width!==width||e.canvas.height!==height){
   e?.texture.dispose()
   const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
   const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter
   e={canvas,texture,key:''};this.textures.set(layer.id,e)
  }
  let lyric:Lyric|undefined
  if(lyrics!==undefined){
   const id=layer.lyricsAssetId??layer.id;let cache=this.lyricsCache.get(id)
   if(cache?.source!==lyrics){cache={source:lyrics,rows:parseLRC(lyrics)};this.lyricsCache.set(id,cache)}
   lyric=lyricAt(cache.rows,time)
  }
  const key=JSON.stringify([layer.text,layer.fontFamily,layer.fontWeight,layer.align,layer.lyricAnimation,values,width,height,resScale,lyric,lyric&&layer.lyricAnimation&&layer.lyricAnimation!=='none'?Math.min(.35,time-lyric.time):0])
  if(e.key!==key){
   const ctx=e.canvas.getContext('2d');if(!ctx)throw Error('文字画布不可用')
   drawTextCanvas(ctx,width,height,layer,values,resScale,time,lyric)
   e.texture.needsUpdate=true;e.key=key
  }
  return {texture:e.texture,width,height,canvas:e.canvas}
 }
 prune(ids:Set<string>){for(const [id,e] of this.textures)if(!ids.has(id)){e.texture.dispose();this.textures.delete(id)}}
 count(){return this.textures.size}
 dispose(){for(const e of this.textures.values())e.texture.dispose();this.textures.clear();this.lyricsCache.clear()}
}
