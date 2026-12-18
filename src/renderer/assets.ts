import * as THREE from 'three'
import type {Asset,AssetResolver,Project} from '../contracts/types'
interface DecodedImage { key:string; image:HTMLImageElement; texture:THREE.Texture; width:number;height:number }
interface DecodedText { key:string;value:string }
export type RenderImage=DecodedImage
const key=(a:Asset)=>a.id+'|'+(a.sha256??[a.name,a.byteLength,a.source,a.builtinKey??''].join(':'))
export function checkAbort(signal?:AbortSignal){if(signal?.aborted)throw new DOMException('素材加载已取消','AbortError')}
/** No external URL allowed: Blob supplied by the shared local resolver. */
async function imageFromBlob(blob:Blob,signal?:AbortSignal):Promise<HTMLImageElement>{
 checkAbort(signal)
 const u=URL.createObjectURL(blob),im=new Image()
 try{
  im.src=u
  await im.decode();checkAbort(signal)
  if(im.naturalWidth<1||im.naturalHeight<1||im.naturalWidth>8192||im.naturalHeight>8192||im.naturalWidth*im.naturalHeight>32*1024*1024)throw Error('图片尺寸超出本地处理上限')
  return im
 }finally{URL.revokeObjectURL(u)}
}
export async function textureFromImage(image:HTMLImageElement):Promise<THREE.Texture>{
 const tx=new THREE.Texture(image);tx.colorSpace=THREE.SRGBColorSpace;tx.flipY=true
 tx.minFilter=THREE.LinearFilter;tx.magFilter=THREE.LinearFilter;tx.generateMipmaps=false;tx.needsUpdate=true
 return tx
}
export async function loadBuiltin(url:string,signal?:AbortSignal):Promise<DecodedImage>{
 // URLs are build-time known project-owned art files, never user input.
 checkAbort(signal);const r=await fetch(url,{signal});if(!r.ok)throw Error('无法加载内置美术素材')
 const image=await imageFromBlob(await r.blob(),signal);
 return {key:url,image,texture:await textureFromImage(image),width:image.naturalWidth,height:image.naturalHeight}
}
export class Assets{
 private images=new Map<string,DecodedImage>();private texts=new Map<string,DecodedText>();private generation=0;private disposed=false
 constructor(private readonly resolver:AssetResolver){}
 async prepare(project:Project,signal?:AbortSignal){
  if(this.disposed)throw Error('渲染器已关闭')
  const token=++this.generation,usedImages=new Set<string>(),usedTexts=new Set<string>()
  for(const layer of project.layers){
   if(layer.kind==='image')usedImages.add(layer.assetId)
   if(layer.kind==='scene'&&layer.coverAssetId)usedImages.add(layer.coverAssetId)
   if(layer.kind==='text'&&layer.lyricsAssetId)usedTexts.add(layer.lyricsAssetId)
  }
  const nextImages=new Map<string,DecodedImage>(),nextTexts=new Map<string,DecodedText>(),fresh:DecodedImage[]=[]
  const getAsset=(id:string,kind:Asset['kind'])=>{
   const a=project.assets.find(x=>x.id===id&&x.kind===kind)
   if(!a)throw Error('缺少本地素材：'+id);return a
  }
  const current=()=>{checkAbort(signal);if(this.disposed||token!==this.generation)throw new DOMException('已切换素材','AbortError')}
  try{
   for(const id of usedImages){current();const a=getAsset(id,'image'),k=key(a),old=this.images.get(id);if(old?.key===k){nextImages.set(id,old);continue}
    const blob=await this.resolver(a,signal);current()
    if(!['image/png','image/jpeg','image/webp'].includes(a.mime))throw Error('不支持的图像格式')
    const image=await imageFromBlob(blob,signal);current()
    const v={key:k,image,texture:await textureFromImage(image),width:image.naturalWidth,height:image.naturalHeight};fresh.push(v);nextImages.set(id,v)
   }
   for(const id of usedTexts){current();const a=getAsset(id,'lyrics'),k=key(a),old=this.texts.get(id);if(old?.key===k){nextTexts.set(id,old);continue}
    const blob=await this.resolver(a,signal);current()
    if(blob.size>1024*1024)throw Error('歌词文件过大')
    nextTexts.set(id,{key:k,value:await blob.text()});current()
   }
   current()
   for(const [id,old] of this.images)if(nextImages.get(id)!==old)old.texture.dispose()
   this.images=nextImages;this.texts=nextTexts
  }catch(e){for(const x of fresh)x.texture.dispose();throw e}
 }
 image(id:string):DecodedImage{const v=this.images.get(id);if(!v)throw Error('图片尚未加载');return v}
 lyrics(id:string):string{const v=this.texts.get(id);if(!v)throw Error('歌词尚未加载');return v.value}
 stat(){return {images:this.images.size,lyrics:this.texts.size}}
 dispose(){this.disposed=true;this.generation++;for(const v of this.images.values())v.texture.dispose();this.images.clear();this.texts.clear()}
}
