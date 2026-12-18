export type GifFrameMessage={type:'frame';index:number;width:number;height:number;delayMs:number;rgba:ArrayBuffer}
export type GifWorkerMessage=GifFrameMessage|{type:'finish'}
export type GifWorkerReply={type:'frame';index:number}|{type:'done';data:ArrayBuffer}|{type:'error';message:string}
