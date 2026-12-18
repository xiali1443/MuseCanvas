import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import type { GifWorkerMessage, GifWorkerReply } from './gif-protocol'
import { EXPORT_LIMITS } from './settings'

// Typed worker scope avoids leaking DOM/editor references into the encoding worker.
const scope=globalThis as unknown as {onmessage:((event:MessageEvent<GifWorkerMessage>)=>void)|null;postMessage:(message:GifWorkerReply,transfer?:Transferable[])=>void}
let encoder=GIFEncoder(),expected=0,width=0,height=0
scope.onmessage=({data:m})=>{
  try{
    if(m.type==='frame'){
      if(m.index!==expected||!Number.isInteger(m.width)||!Number.isInteger(m.height)||m.width<16||m.height<16||m.width>EXPORT_LIMITS.dynamicMaxSide||m.height>EXPORT_LIMITS.dynamicMaxSide||m.width*m.height>EXPORT_LIMITS.dynamicPixels||m.rgba.byteLength!==m.width*m.height*4||!Number.isInteger(m.delayMs)||m.delayMs<20||m.delayMs%10!==0||expected>=EXPORT_LIMITS.maxFrames)throw new Error('GIF 编码帧参数不正确。')
      if(expected===0){width=m.width;height=m.height}else if(width!==m.width||height!==m.height)throw new Error('GIF 编码过程中尺寸发生变化。')
      const rgba=new Uint8Array(m.rgba)
      const palette=quantize(rgba,256,{format:'rgb565'})
      const indexed=applyPalette(rgba,palette,'rgb565')
      encoder.writeFrame(indexed,width,height,{palette,delay:m.delayMs,repeat:0,dispose:1})
      if(encoder.bytesView().byteLength>EXPORT_LIMITS.dynamicFile)throw new Error('GIF 文件超出 80MiB，请降低导出分辨率、帧率或时长。')
      expected++
      scope.postMessage({type:'frame',index:m.index})
    }else if(m.type==='finish'){
      if(expected<2)throw new Error('GIF 没有足够的已编码帧。')
      encoder.finish()
      const bytes=encoder.bytes()
      scope.postMessage({type:'done',data:bytes.buffer},[bytes.buffer])
      // Main thread will terminate the worker. Don’t retain the old output.
      encoder=GIFEncoder();expected=0;width=0;height=0
    }
  }catch(error){scope.postMessage({type:'error',message:error instanceof Error?error.message:String(error)})}
}
