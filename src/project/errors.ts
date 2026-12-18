import type {StoredProjectSummary} from './types'
export type ProjectStorageCode='unavailable'|'quota'|'conflict'|'not-found'|'corrupt'|'missing-asset'|'invalid'|'aborted'
/** One typed error surface for local DB, project file and media validation. */
export class ProjectStorageError extends Error{
  readonly code:ProjectStorageCode
  readonly actualRevision?:number|null
  readonly summary?:StoredProjectSummary
  readonly recoverable?:boolean
  constructor(code:ProjectStorageCode,message:string,details:{cause?:unknown;actualRevision?:number|null;summary?:StoredProjectSummary;recoverable?:boolean}={}){
    super(message,{cause:details.cause});this.name='ProjectStorageError';this.code=code;this.actualRevision=details.actualRevision;this.summary=details.summary;this.recoverable=details.recoverable
  }
}
export function checkAbort(signal?:AbortSignal){if(signal?.aborted)throw new ProjectStorageError('aborted','本地工程操作已取消。',{cause:signal.reason})}
export function projectError(error:unknown,defaultCode:ProjectStorageCode='invalid',message='本地工程操作失败。'):ProjectStorageError{
  if(error instanceof ProjectStorageError)return error
  const name=typeof error==='object'&&error!==null&&'name' in error?String(error.name):''
  if(name==='AbortError')return new ProjectStorageError('aborted','本地工程操作已取消。',{cause:error})
  if(name==='QuotaExceededError')return new ProjectStorageError('quota','浏览器本地空间不足，原已保存工程未被覆盖。请导出工程包备份或清理不需要的本地工程。',{cause:error})
  if(['SecurityError','InvalidStateError','NotAllowedError','VersionError'].includes(name))return new ProjectStorageError('unavailable','当前浏览器无法访问本地工程存储，请保留正在编辑的工程并导出备份。',{cause:error})
  return new ProjectStorageError(defaultCode,error instanceof Error&&error.message?`${message} ${error.message}`:message,{cause:error})
}
