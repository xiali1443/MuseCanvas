import {describe,expect,it} from 'vitest'
import {studioHotkey,type StudioKeyInput,type StudioKeyScope} from '../../src/editor/studioHotkeys'
const key=(key:string,patch:Partial<StudioKeyInput>={})=>({key,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,repeat:false,isComposing:false,defaultPrevented:false,...patch})
const context=(scope:StudioKeyScope,patch:Partial<Parameters<typeof studioHotkey>[1]>={})=>({scope,modal:false,editor:true,preview:false,busy:false,...patch})
describe('studio keyboard context routing',()=>{
 it('deletes only deliberately focused layer or canvas selections',()=>{
  for(const scope of ['canvas','layer'] as const)expect(studioHotkey(key('Delete'),context(scope))).toBe('delete-layers')
  for(const scope of ['field','timeline','workspace','outside'] as const)expect(studioHotkey(key('Delete'),context(scope))).toBeNull()
  expect(studioHotkey(key('Delete',{repeat:true}),context('layer'))).toBe('consume')
  expect(studioHotkey(key('Delete'),context('canvas',{preview:true}))).toBe('consume')
 })
 it('does not override fields or modal shortcuts, IME, repeat and handled events',()=>{
  for(const extra of [{modal:true},{editor:false}])expect(studioHotkey(key('z',{ctrlKey:true}),context('canvas',extra))).toBeNull()
  for(const extra of [{isComposing:true},{keyCode:229},{defaultPrevented:true},{altKey:true}])expect(studioHotkey(key('Delete',extra),context('layer'))).toBeNull()
  expect(studioHotkey(key('z',{ctrlKey:true}),context('field'))).toBeNull()
 })
 it('allows undo/redo from deliberate nonfield workspace even during a preview',()=>{
  expect(studioHotkey(key('z',{ctrlKey:true}),context('canvas',{preview:true}))).toBe('undo')
  expect(studioHotkey(key('Z',{metaKey:true,shiftKey:true}),context('workspace'))).toBe('redo')
  expect(studioHotkey(key('Escape'),context('canvas',{preview:true}))).toBe('cancel-preview')
 })
 it('space plays only on focused canvas and never while busy/previewing',()=>{
  expect(studioHotkey(key(' '),context('canvas'))).toBe('play-pause')
  for(const scope of ['workspace','layer','field','timeline','outside'] as const)expect(studioHotkey(key(' '),context(scope))).toBeNull()
  expect(studioHotkey(key(' '),context('canvas',{busy:true}))).toBe('consume')
  expect(studioHotkey(key(' '),context('canvas',{preview:true}))).toBe('consume')
 })
 it('save shortcut is a real manual save only on nonfield editor focus',()=>{
  expect(studioHotkey(key('s',{ctrlKey:true}),context('workspace'))).toBe('save')
  expect(studioHotkey(key('s',{metaKey:true}),context('canvas'))).toBe('save')
  expect(studioHotkey(key('s',{ctrlKey:true}),context('field'))).toBe('save-pending-input')
  expect(studioHotkey(key('s',{ctrlKey:true}),context('workspace',{busy:true}))).toBe('save')
  expect(studioHotkey(key('s',{ctrlKey:true}),context('workspace',{preview:true}))).toBe('consume')
 })
})
