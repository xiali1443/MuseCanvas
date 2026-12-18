/** UI-only operation identity. A canceled late response can never become the visible
 * recipe/artwork; the real network protocol remains in song-ai. */
export type SongVisualAspect = '16:9'|'9:16'|'1:1'|'4:5'
export type SongImageSize = '1024x1024'|'1536x1024'|'1024x1536'
export type SongVisualOperation = 'plan'|'image'|'local-image'
export type SongVisualTicket = Readonly<{kind:SongVisualOperation; signal:AbortSignal}>

export class SongVisualRequestGate {
  private current?: {ticket:SongVisualTicket;controller:AbortController}
  start(kind:SongVisualOperation):SongVisualTicket {
    this.cancel()
    const controller=new AbortController()
    const ticket=Object.freeze({kind,signal:controller.signal})
    this.current={ticket,controller}
    return ticket
  }
  isCurrent(ticket:SongVisualTicket):boolean {
    return this.current?.ticket===ticket&&!ticket.signal.aborted
  }
  finish(ticket:SongVisualTicket):boolean {
    if(!this.isCurrent(ticket))return false
    this.current=undefined
    return true
  }
  cancel() {
    const previous=this.current
    this.current=undefined
    previous?.controller.abort()
  }
}
export function preferredSongImageSize(aspect:SongVisualAspect):SongImageSize {
  return aspect==='16:9'?'1536x1024':aspect==='1:1'?'1024x1024':'1024x1536'
}
export function hasCurrentPreview(currentUrl:string|undefined,eventUrl:string):boolean {
  return !!currentUrl&&currentUrl===eventUrl
}

/** Local PNG uploads use the editor's existing native decoder. Do not let an
 * animated PNG play in the HTML preview while the renderer treats it as still. */
export function pngContainsAnimation(bytes:Uint8Array):boolean {
  if(bytes.length<8||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return false
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  for(let at=8;at+12<=bytes.length;){
    const length=d.getUint32(at),end=at+12+length
    if(end>bytes.length)break // The native decoder independently rejects malformed raster data.
    const type=String.fromCharCode(...bytes.subarray(at+4,at+8))
    if(type==='acTL'||type==='fcTL'||type==='fdAT')return true
    if(type==='IEND')break
    at=end
  }
  return false
}
