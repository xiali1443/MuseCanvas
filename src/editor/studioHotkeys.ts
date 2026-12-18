export type StudioKeyScope='canvas'|'layer'|'field'|'timeline'|'workspace'|'outside'
export type StudioHotkey='undo'|'redo'|'delete-layers'|'play-pause'|'save'|'save-pending-input'|'consume'|'cancel-preview'
export type StudioKeyInput=Readonly<{key:string;ctrlKey:boolean;metaKey:boolean;altKey:boolean;shiftKey:boolean;repeat:boolean;isComposing:boolean;defaultPrevented:boolean;keyCode?:number}>
/** Keep routing pure so shortcut policy can be tested without browser state. */
export function studioHotkey(e:StudioKeyInput,ctx:{scope:StudioKeyScope;modal:boolean;editor:boolean;preview:boolean;busy:boolean}):StudioHotkey|null{
 if(!ctx.editor||ctx.modal||e.defaultPrevented||e.isComposing||e.keyCode===229||e.altKey||ctx.scope==='outside')return null
 const mod=e.ctrlKey||e.metaKey
 if(mod&&!e.shiftKey&&e.key.toLowerCase()==='s'){
  // Do not summon the browser's Save Page dialog during an authored save,
  // and never save an uncommitted text value as though it were complete.
  if(e.repeat||ctx.preview)return 'consume'
  if(ctx.scope==='field')return 'save-pending-input'
  return 'save'
 }
 if(e.key==='Escape'&&ctx.preview&&!mod)return e.repeat?'consume':'cancel-preview'
 if(ctx.scope==='field')return null
 if(mod&&e.key.toLowerCase()==='z')return e.repeat?'consume':e.shiftKey?'redo':'undo'
 if(!mod&&!e.shiftKey&&e.key==='Delete'&&(ctx.scope==='canvas'||ctx.scope==='layer'))return e.repeat||ctx.preview||ctx.busy?'consume':'delete-layers'
 if(!mod&&!e.shiftKey&&(e.key===' '||e.key==='Spacebar')&&ctx.scope==='canvas')return e.repeat||ctx.preview||ctx.busy?'consume':'play-pause'
 return null
}
export function scopeForStudioKey(target:EventTarget|null):StudioKeyScope{
 if(!(target instanceof Element))return 'outside'
 if(target.closest('input,textarea,select,[contenteditable="true"],[contenteditable=""],[role="textbox"]'))return 'field'
 if(target.closest('.timeline-panel'))return 'timeline'
 if(target.closest('.stage-overlay'))return 'canvas'
 if(target.closest('.layer-select'))return 'layer'
 if(target.closest('.mc-studio,.lite-studio'))return 'workspace'
 return 'outside'
}
