import type {Asset} from '../contracts/types'
import {analyseLRC} from './lrc'
import {PROJECT_MEDIA_LIMITS,verifyProjectAsset} from './media'
import {checkAbort,ProjectStorageError} from './errors'

export async function decodeLyricsFile(file:File,id:string,duration:number,signal?:AbortSignal):Promise<{asset:Asset;blob:Blob;cueCount:number;skippedCount:number}>{
 if(file.size<1||file.size>PROJECT_MEDIA_LIMITS.maxLyricsBytes)throw new ProjectStorageError('invalid','歌词必须是 1MiB 以内的 UTF-8 LRC 文件，不能是空文件。')
 const name=file.name.replace(/[\\/\u0000-\u001f\u007f]/g,'_').trim().slice(0,255)
 const asset:Asset={id,kind:'lyrics',source:'local',name:!name||name==='.'||name==='..'?'歌词.lrc':name,mime:'text/plain',byteLength:file.size}
 // Do not trust the extension/browser MIME. Verify actual bytes and hash, sharing
 // the same routine used for storage and portable bundle material verification.
 const checked=await verifyProjectAsset(asset,file,signal);checkAbort(signal)
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(await checked.blob.arrayBuffer());checkAbort(signal)
 const parsed=analyseLRC(raw)
 if(parsed.overflow)throw new ProjectStorageError('invalid','歌词最多支持 5000 个时间标签，单行最多 4096 字符。')
 const inRange=parsed.rows.filter(c=>c.time<=duration)
 if(!inRange.some(c=>c.text))throw new ProjectStorageError('invalid','没有可用的定时歌词。请使用 [00:12.34]歌词 格式，并确认有非空歌词处于工程时长内。')
 return {asset:{...asset,sha256:checked.sha256},blob:checked.blob,cueCount:inRange.length,skippedCount:parsed.skipped+parsed.rows.length-inRange.length}
}
