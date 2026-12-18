import type {AssetResolver,Project} from '../contracts/types'
import type {ValidationContext} from '../contracts/validate'

/** Local editor convenience metadata, deliberately outside authored Project. */
export type ProjectEditorState=Readonly<{timeSec:number;selectedLayerId:string|null;analysisEnabled?:boolean}>
export type ProjectSnapshot=Readonly<{project:Project;assets:ReadonlyMap<string,Blob>;editor?:ProjectEditorState}>
export type AssetReference=Readonly<{id:string;sha256:string;mime:string;byteLength:number}>
export type StoredBlobRecord=Readonly<{sha256:string;blob:Blob;mime:string;byteLength:number}>
export type PreparedProject=Readonly<{project:Project;editor:ProjectEditorState;assetRefs:readonly AssetReference[];records:ReadonlyMap<string,StoredBlobRecord>}>
export type StoredProjectSummary=Readonly<{
  id:string;title:string;revision:number;savedAt:number;createdAt:number;
  lastManualSavedAt:number|null;previousRevision:number|null;
  width:number;height:number;duration:number;assetCount:number;assetBytes:number;
}>
export type OpenedProject=Readonly<{
  project:Project;assets:ReadonlyMap<string,Blob>;editor:ProjectEditorState;
  summary:StoredProjectSummary|null;expectedRevision:number|null;
  recoveredFrom?:Readonly<{id:string;revision:number}>;
}>
export type SnapshotOptions=Readonly<{signal?:AbortSignal;resolveAsset?:AssetResolver}>
export type ProjectDataContext=ValidationContext
