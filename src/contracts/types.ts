/** MuseCanvas shared contract v1. All authored project data is JSON and versioned.
 * No transport state, DOM nodes, GPU handles, runtime secrets, external URLs or Blob
 * objects in the project. All time is seconds. Stage transforms are logical pixels. */
export const SCHEMA_VERSION = 1 as const
export const CONTRACT_VERSION = '0.1.0' as const
export const TEMPLATE_IDS = ['deep-sea', 'luminous-reef', 'afterglow-highway', 'bloom-within', 'shattered-orbit', 'two-moons', 'starry-reverie', 'digital-echo', 'vinyl-memories'] as const
export type TemplateId = typeof TEMPLATE_IDS[number]
export const EFFECT_IDS = ['rain', 'snow', 'fireflies', 'petals', 'bokeh', 'grain', 'ripple', 'stars', 'spectrum', 'edge-glow', 'dynamic-light', 'meteors', 'fog', 'aurora', 'dust'] as const
export type EffectId = typeof EFFECT_IDS[number]
export type Id = string
export type HexColor = string
export type ParamValue = number | string | boolean
export type VisualParameters = Readonly<Record<string, ParamValue>>
export type BlendMode = 'normal' | 'screen' | 'multiply' | 'add'
export type CanvasSize = { readonly width: number; readonly height: number; readonly background: HexColor }
export type Viewport = { readonly width: number; readonly height: number }
export type TimeRange = { readonly start: number; readonly end: number }
export type Asset = Readonly<{
  id: Id; kind: 'image' | 'audio' | 'lyrics'; name: string; mime: string; byteLength: number;
  /** Built-in keys are resolved by the bundled registry, never as arbitrary URLs. */
  source: 'local' | 'builtin'; builtinKey?: string;
  sha256?: string; width?: number; height?: number; duration?: number;
}>
export type Transform = Readonly<{
  /** Center anchor in a top-left-origin logical stage. Positive rotation clockwise. */
  x: number; y: number; width: number; height: number; rotation: number; opacity: number;
}>
export type BaseLayer = Readonly<{
  id: Id; name: string; visible: boolean; locked: boolean; transform: Transform;
  blendMode: BlendMode; range: TimeRange; params: VisualParameters;
}>
export type Scene = BaseLayer & Readonly<{ kind: 'scene'; templateId: TemplateId; seed: number; coverAssetId?:Id }>
export type Effect = BaseLayer & Readonly<{ kind: 'effect'; effectId: EffectId; seed: number }>
export type ImageLayer = BaseLayer & Readonly<{ kind: 'image'; assetId: Id; fit: 'cover' | 'contain' | 'stretch' }>
export type TextLayer = BaseLayer & Readonly<{
  kind: 'text'; text: string; fontFamily: 'sans' | 'serif' | 'mono'; fontSize: number;
  fontWeight: 400 | 500 | 600 | 700; letterSpacing: number; color: HexColor; align: 'left' | 'center' | 'right';
  stroke: HexColor; strokeWidth: number; shadowColor: HexColor; shadowBlur: number;
  lyricsAssetId?: Id; lyricAnimation?: 'none' | 'fade' | 'slide'
}>
export type Layer = Scene | Effect | ImageLayer | TextLayer
export const TRANSFORM_KEYS = ['x','y','width','height','rotation','opacity'] as const
export type TransformKey=typeof TRANSFORM_KEYS[number]
export type NumericTextKey='fontSize'|'letterSpacing'|'strokeWidth'|'shadowBlur'
/** No arbitrary property path. Param IDs must exist in the layer's registry descriptor. */
export type PropertyRef = Readonly<
  | {layerId: Id; area: 'transform'; key: TransformKey}
  | {layerId: Id; area: 'param'; key: string}
  | {layerId: Id; area: 'text'; key: NumericTextKey|'color'|'stroke'|'shadowColor'}
>
export type Easing='hold'|'linear'|'ease-in'|'ease-out'|'ease-in-out'
export type Keyframe=Readonly<{ id:Id; time:number; value:ParamValue; easing:Easing }>
export type KeyframeTrack=Readonly<{ id:Id; target:PropertyRef; frames:readonly Keyframe[] }>
export type AudioFeatureKey='energy'|'low'|'mid'|'high'|'onset'|'beatPulse'
export type AudioMapping=Readonly<{
  id:Id; target:PropertyRef; feature:AudioFeatureKey; amount:number; mode:'add'|'multiply'; clampMin:number; clampMax:number;
}>
export type Timeline=Readonly<{ loop:Readonly<TimeRange & {enabled:boolean}> }>
export type Project=Readonly<{
  schemaVersion:typeof SCHEMA_VERSION; id:Id; revision:number; title:string; seed:number;
  canvas:CanvasSize; duration:number; audioAssetId:Id|null; assets:readonly Asset[];
  /** The array is ordered bottom -> top. At most one scene layer, always bottom. */
  layers:readonly Layer[]; tracks:readonly KeyframeTrack[]; audioMappings:readonly AudioMapping[]; timeline:Timeline;
}>
export type AudioFeatures=Readonly<{
  time:number; energy:number; low:number; mid:number; high:number; onset:number; beatPulse:number;
  /** Exactly 32 normalized log frequency bins 40..10000 Hz. */
  spectrum:Float32Array|readonly number[];
}>
export type AudioAnalysis=Readonly<{
  duration:number; sampleRate:number; frameStep:number; frameStride:number;
  frames:Float32Array; waveform:Readonly<{min:Float32Array;max:Float32Array;stepSec:number}>;
  beats:readonly number[]; bpm:number|null; bpmConfidence:number;
  highEnergySegments:readonly Readonly<TimeRange & {score:number}>[];
  bandBalance:Readonly<{low:number;mid:number;high:number}>;
}>
export type RenderQuality='high'|'balanced'|'low'
export type MotionMode='normal'|'reduced'
export type TransportState='playing'|'paused'|'scrubbing'|'export'
export type RenderInput=Readonly<{
  timeSec:number; audio:AudioFeatures; project:Project; viewport:Viewport;
  quality:RenderQuality; motion:MotionMode; transport:TransportState;
}>
export type AssetResolver=(asset:Asset,signal?:AbortSignal)=>Promise<Blob>
export interface Renderer {
  /** Load/decode assets once. Abort stale prepares on template/project changes. */
  prepare(project:Project,signal?:AbortSignal):Promise<void>;
  /** Consistent scene evaluation for preview, pause/seek and offline export. */
  renderAt(input:RenderInput):void;
  /** Actual rendered pixel canvas, no editor selection affordances. Read/encode immediately. */
  readFrame():HTMLCanvasElement|OffscreenCanvas;
  dispose():void;
}
export type ExportFormat='png'|'jpg'|'gif'|'webp'|'html'|'project'|'webm'|'mp4'
export type ExportSettings=Readonly<{
  format:ExportFormat; viewport:Viewport; start:number; end:number; fps:number;
  quality:RenderQuality; motion:MotionMode; embedAudio:boolean; jpegQuality:number;
}>
export type ExportProgress=Readonly<{phase:'prepare'|'render'|'encode'|'pack'|'complete';completed:number;total:number}>
/** Transaction protocol: commands are data, not executable code. All IDs checked. */
export type Command=Readonly<
  | {op:'setTitle';title:string}
  | {op:'setCanvas';canvas:CanvasSize;reflow:'preserve-relative'|'preserve-pixels'}
  | {op:'setTemplate';layerId:Id;templateId:TemplateId;params:VisualParameters;seed:number}
  | {op:'setSceneCover';layerId:Id;assetId:Id|null}
  | {op:'setLyrics';layerId:Id;assetId:Id|null}
  | {op:'putAsset';asset:Asset}
  | {op:'removeAsset';assetId:Id}
  | {op:'setAudio';assetId:Id|null;duration:number}
  | {op:'addLayer';layer:Layer;index?:number}
  | {op:'removeLayer';layerId:Id}
  | {op:'updateLayer';layerId:Id;patch:Partial<Pick<BaseLayer,'name'|'visible'|'locked'|'transform'|'blendMode'|'range'>>}
  | {op:'updateImage';layerId:Id;patch:Partial<Pick<ImageLayer,'fit'>>}
  | {op:'updateText';layerId:Id;patch:Partial<Pick<TextLayer,'text'|'fontFamily'|'fontSize'|'fontWeight'|'letterSpacing'|'color'|'align'|'stroke'|'strokeWidth'|'shadowColor'|'shadowBlur'|'lyricsAssetId'|'lyricAnimation'>>}
  | {op:'reorderLayer';layerId:Id;index:number}
  | {op:'setParam';layerId:Id;key:string;value:ParamValue}
  | {op:'upsertKeyframe';trackId:Id;target:PropertyRef;frame:Keyframe}
  | {op:'removeKeyframe';trackId:Id;frameId:Id}
  | {op:'putMapping';mapping:AudioMapping}
  | {op:'removeMapping';mappingId:Id}
  | {op:'updateTimeline';timeline:Timeline}
>
export type AICommand=Readonly<{
  baseRevision:number; operations:readonly Command[]; summary:string;
  warnings:readonly string[]; unsupported:readonly string[];
}>
export type ParamDescriptor=Readonly<
  | {kind:'number'; label:string; default:number; min:number; max:number; step:number; animatable:boolean}
  | {kind:'color'; label:string; default:HexColor; animatable:boolean}
  | {kind:'boolean'; label:string; default:boolean; animatable:boolean}
  | {kind:'enum'; label:string; default:string; options:readonly string[]; animatable:false}
>
export type ParameterRegistry=Readonly<Record<TemplateId|EffectId,Readonly<Record<string,ParamDescriptor>>>>
