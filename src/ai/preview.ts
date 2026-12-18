import { assertProject, previewAIPlan, ContractError } from '../contracts'
import type { AICommand, Command, Layer, ParameterRegistry, Project, PropertyRef, ValidationContext } from '../contracts'

export const AI_MAX_OPERATIONS=64
export type AssistantValidation=ValidationContext & {readonly supportedTemplateIds:ReadonlySet<string>;readonly supportedEffectIds:ReadonlySet<string>}
export type ChangeRow=Readonly<{kind:'canvas'|'add-layer'|'remove-layer'|'template'|'layer'|'param'|'layer-order'|'keyframes'|'mapping'|'timeline';label:string;before:unknown;after:unknown}>
export type AssistantPreview=Readonly<{before:Project;after:Project;plan:AICommand;changes:readonly ChangeRow[];canApply:boolean;requiresPartialConfirmation:boolean}>
export type Confirmation=Readonly<{confirmed:boolean;confirmedPartial?:boolean}>
export class AssistantError extends Error { constructor(message:string){super(message);this.name='AssistantError'} }
export const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
export const snapshot=<T>(x:T):T=>JSON.parse(JSON.stringify(x)) as T
function freeze<T>(x:T):T{
  if(typeof x==='object'&&x!==null&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x)}
  return x
}
export function requireCapabilities(c:AssistantValidation){
  if(!c.supportedTemplateIds||!c.supportedEffectIds)throw new AssistantError('缺少当前渲染器实际支持的模板和特效列表')
}
export const descriptorOf=(layer:Layer|undefined,r:ParameterRegistry)=>layer?.kind==='scene'?r[layer.templateId]:layer?.kind==='effect'?r[layer.effectId]:undefined
export const targetKey=(t:PropertyRef)=>[t.layerId,t.area,t.key].join('|')
export function describeDiff(before:Project,after:Project,registry:ParameterRegistry):ChangeRow[]{
  const rows:ChangeRow[]=[]
  const add=(kind:ChangeRow['kind'],label:string,a:unknown,b:unknown)=>{if(!equal(a,b))rows.push({kind,label,before:a??null,after:b??null})}
  add('canvas','画布尺寸与背景',before.canvas,after.canvas)
  const old=new Map(before.layers.map(x=>[x.id,x])), next=new Map(after.layers.map(x=>[x.id,x]))
  for(const l of before.layers)if(!next.has(l.id))add('remove-layer',l.name,l,null)
  const labels={name:'名称',visible:'可见',locked:'锁定',blendMode:'混合模式',range:'时间范围',transform:'位置/大小/旋转/透明度',fit:'图片适配',text:'文字内容',fontFamily:'字体',fontSize:'字号',fontWeight:'字重',letterSpacing:'字间距',color:'颜色',align:'对齐',stroke:'描边色',strokeWidth:'描边宽度',shadowColor:'阴影色',shadowBlur:'阴影模糊',lyricAnimation:'歌词动效',coverAssetId:'唱片封面关联',seed:'确定性种子'}
  for(const l of after.layers){
    const o=old.get(l.id),d=descriptorOf(l,registry)??{}
    if(!o){add('add-layer',l.name,null,l);continue}
    if(l.kind==='scene'&&o.kind==='scene')add('template',l.name,o.templateId,l.templateId)
    for(const [key,label] of Object.entries(labels))add('layer',l.name+' / '+label,(o as unknown as Record<string,unknown>)[key],(l as unknown as Record<string,unknown>)[key])
    const prev=descriptorOf(o,registry)??{}
    for(const key of new Set([...Object.keys(prev),...Object.keys(d),...Object.keys(o.params),...Object.keys(l.params)]))add('param',l.name+' / '+(d[key]?.label??prev[key]?.label??key),o.params[key]??prev[key]?.default,l.params[key]??d[key]?.default)
  }
  add('layer-order','图层顺序',before.layers.map(l=>l.name+' · '+l.id),after.layers.map(l=>l.name+' · '+l.id))
  add('keyframes','关键帧轨道',before.tracks,after.tracks)
  add('mapping','音频参数映射',before.audioMappings,after.audioMappings)
  add('timeline','循环区间',before.timeline,after.timeline)
  return rows
}
/** Root reducer handles complete structural/semantic validation. This layer tightens
 * privileges for AI, rejects contradictory writes (even otherwise valid operations),
 * and ensures a locked layer can't change through indirect operations. */
function enforcePolicy(before:Project,after:Project,operations:readonly Command[]){
  const writes=new Map<string,string>(),removed=new Set<string>(),added=new Set<string>(),edited=new Set<string>()
  const original=new Map(before.layers.map(l=>[l.id,l]))
  const tracks=new Map(before.tracks.map(t=>[t.id,t.target.layerId]))
  const maps=new Map(before.audioMappings.map(m=>[m.id,m.target.layerId]))
  const write=(k:string,v:unknown)=>{const sig=JSON.stringify(v);if(writes.has(k)&&writes.get(k)!==sig)throw new AssistantError('计划包含相互冲突的写入：'+k);writes.set(k,sig)}
  const touch=(id:string)=>{if(removed.has(id))throw new AssistantError('不能修改同时要求删除的图层');if(original.get(id)?.locked)throw new AssistantError('图层已锁定');edited.add(id)}
  for(const op of operations){
    switch(op.op){
      case'putAsset':case'removeAsset':case'setAudio':case'setSceneCover':case'setLyrics':case'setTitle':throw new AssistantError('AI 不允许修改素材、音频或工程标题')
      case'addLayer':{
        if(added.has(op.layer.id)||removed.has(op.layer.id)||original.has(op.layer.id))throw new AssistantError('图层 ID 冲突')
        if(op.layer.locked||op.layer.kind==='image'||(op.layer.kind==='scene'&&op.layer.coverAssetId!==undefined)||(op.layer.kind==='text'&&op.layer.lyricsAssetId!==undefined))throw new AssistantError('AI 不能创建锁定图层或关联素材')
        if(op.layer.kind==='scene')write('scene-template',op.layer.templateId)
        added.add(op.layer.id);break
      }
      case'removeLayer':if(edited.has(op.layerId)||added.has(op.layerId)||removed.has(op.layerId)||original.get(op.layerId)?.locked)throw new AssistantError('删除图层与其他修改冲突或图层锁定');removed.add(op.layerId);break
      case'setTemplate':touch(op.layerId);write('scene-template',op.templateId);write(op.layerId+'|template',op);break
      case'setCanvas':write('canvas',op);break
      case'setParam':touch(op.layerId);write(op.layerId+'|param|'+op.key,op.value);break
      case'updateLayer':{
        touch(op.layerId);if(Object.hasOwn(op.patch,'locked'))throw new AssistantError('AI 不能改变锁定状态')
        for(const [k,v] of Object.entries(op.patch))write(op.layerId+'|layer|'+k,v)
        break
      }
      case'updateText':{
        touch(op.layerId);if(Object.hasOwn(op.patch,'lyricsAssetId'))throw new AssistantError('AI 不能关联歌词素材')
        for(const [k,v] of Object.entries(op.patch))write(op.layerId+'|text|'+k,v)
        break
      }
      case'updateImage':touch(op.layerId);write(op.layerId+'|fit',op.patch.fit);break
      case'reorderLayer':touch(op.layerId);write(op.layerId+'|order',op.index);break
      case'upsertKeyframe':touch(op.target.layerId);tracks.set(op.trackId,op.target.layerId);write(targetKey(op.target)+'|frame|'+op.frame.time,op.frame);write('frame-id|'+op.trackId+'|'+op.frame.id,op.frame);break
      case'removeKeyframe':{
        const id=tracks.get(op.trackId);if(id)touch(id);write('frame-id|'+op.trackId+'|'+op.frameId,null);break
      }
      case'putMapping':touch(op.mapping.target.layerId);{const prior=maps.get(op.mapping.id);if(prior)touch(prior)}maps.set(op.mapping.id,op.mapping.target.layerId);write(targetKey(op.mapping.target)+'|mapping',op.mapping);write('mapping-id|'+op.mapping.id,op.mapping);break
      case'removeMapping':{const id=maps.get(op.mappingId);if(id)touch(id);write('mapping-id|'+op.mappingId,null);break}
      case'updateTimeline':write('timeline',op.timeline);break
    }
  }
  for(const layer of before.layers)if(layer.locked){
    const a=after.layers.find(x=>x.id===layer.id)
    if(!equal(layer,a)||!equal(before.tracks.filter(t=>t.target.layerId===layer.id),after.tracks.filter(t=>t.target.layerId===layer.id))||!equal(before.audioMappings.filter(m=>m.target.layerId===layer.id),after.audioMappings.filter(m=>m.target.layerId===layer.id)))throw new AssistantError('此修改会影响锁定图层，请先手动解锁')
  }
  if(!equal(before.assets,after.assets)||before.audioAssetId!==after.audioAssetId||before.duration!==after.duration||before.title!==after.title)throw new AssistantError('AI 不允许改变工程素材或音频')
}
const validPreviews=new WeakSet<AssistantPreview>()
export function previewAssistantPlan(project:Project,plan:unknown,validation:AssistantValidation):AssistantPreview {
  requireCapabilities(validation)
  // Canonical JSON copy rejects accessors, custom prototypes, non-finite values,
  // unknown operations/fields and malformed property refs before policy inspection.
  const checked=previewAIPlan(project,plan,validation)
  if(checked.plan.operations.length>AI_MAX_OPERATIONS)throw new AssistantError('超过单次64项修改限制')
  const before=snapshot(project),after=snapshot(checked.preview.project)
  enforcePolicy(before,after,checked.plan.operations)
  const changes=describeDiff(before,after,validation.registry)
  const result:AssistantPreview=freeze({before,after,plan:checked.plan,changes,canApply:checked.preview.changed&&changes.length>0,requiresPartialConfirmation:checked.plan.unsupported.length>0})
  validPreviews.add(result);return result
}
/** Return exactly the transaction previewed. Caller invokes existing ProjectHistory.commit once.
 * Stale data, changing capability registry, fabricated preview or absent explicit consent fail closed. */
export function confirmedOperations(preview:AssistantPreview,current:Project,validation:AssistantValidation,consent:Confirmation):readonly Command[]{
  if(consent.confirmed!==true)throw new AssistantError('尚未确认修改')
  if(!validPreviews.has(preview))throw new AssistantError('无效的修改预览，请重新生成')
  if(preview.requiresPartialConfirmation&&consent.confirmedPartial!==true)throw new AssistantError('请明确确认只应用受支持部分')
  assertProject(current,validation)
  if(!preview.canApply||!equal(current,preview.before))throw new AssistantError('工程已变化或无实际修改，请重新生成预览')
  const fresh=previewAssistantPlan(current,preview.plan,validation)
  if(!fresh.canApply||!equal(preview.after,fresh.after)||!equal(preview.changes,fresh.changes))throw new AssistantError('参数能力已变化，请重新生成预览')
  return snapshot(fresh.plan.operations)
}
export const friendlyError=(error:unknown)=>error instanceof AssistantError?error.message:error instanceof ContractError?'参数或结构不符合当前工程约束：'+error.message:'无法生成安全的修改计划'
