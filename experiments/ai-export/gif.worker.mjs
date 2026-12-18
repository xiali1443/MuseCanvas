import { GIFEncoder, quantize, applyPalette } from './node_modules/gifenc/dist/gifenc.esm.js';
let gif=GIFEncoder(); let expected=0;
const OUTPUT_LIMIT=80*1024*1024;
self.onmessage=event=>{
  const m=event.data;
  try{
    if(m.type==='frame'){
      if(m.index!==expected++)throw new Error('GIF frame order invalid');
      const rgba=new Uint8Array(m.rgba),palette=quantize(rgba,256,{format:'rgb565'}),indexed=applyPalette(rgba,palette,'rgb565');
      gif.writeFrame(indexed,m.width,m.height,{palette,delay:m.delayMs,repeat:0,dispose:1});
      if(gif.bytesView().byteLength>OUTPUT_LIMIT)throw new Error('动画文件超过80MiB，请降低尺寸/帧率/时长');
      self.postMessage({type:'frame',index:m.index});
    }else if(m.type==='finish'){
      gif.finish();const bytes=gif.bytes();self.postMessage({type:'done',data:bytes.buffer},[bytes.buffer]);gif=GIFEncoder();expected=0;
    }else throw new Error('Unknown worker message');
  }catch(err){self.postMessage({type:'error',message:String(err?.message||err)});}
};
