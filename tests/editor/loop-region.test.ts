import {describe,expect,it} from 'vitest'
import {loopDraft,transportLoopFor,playbackLoopStart} from '../../src/editor/loopRegion'
import {ProjectHistory,createProject} from '../../src/editor/projectModel'
import {PARAMETER_REGISTRY} from '../../src/renderer/registry'
describe('loop interval draft and real transport constraints',()=>{
 it('rejects partial, invalid, swapped or too-short values without coercing empty into zero',()=>{
  for(const [a,b] of [['','3'],['1','0'],['1','1.049'],['-1','2'],['1','31'],['x','2']])expect(loopDraft(a!,b!,true,30,true).loop).toBeNull()
  expect(loopDraft('1.15','1.2',true,30,true).loop).toEqual({start:1.15,end:1.2,enabled:true})
 })
 it('allows precise authored bounds and clips only negligible audio decode mismatch',()=>{
  expect(transportLoopFor({start:1.15,end:1.2,enabled:true},30)!.end-transportLoopFor({start:1.15,end:1.2,enabled:true},30)!.start).toBeGreaterThanOrEqual(.05)
  expect(transportLoopFor({start:1,end:4.0004,enabled:true},4)).toEqual({start:1,end:4,enabled:true})
  expect(()=>transportLoopFor({start:3.951,end:4.001,enabled:true},4)).toThrow()
  expect(transportLoopFor({start:0,end:.01,enabled:false},.01)).toBeNull()
 })
 it('real loop starts at range start if current time lies outside',()=>{
  const loop={start:2,end:5,enabled:true}
  expect(playbackLoopStart(1,loop,10)).toBe(2);expect(playbackLoopStart(6,loop,10)).toBe(2);expect(playbackLoopStart(3,loop,10)).toBe(3);expect(playbackLoopStart(10,{...loop,enabled:false},10)).toBe(0)
 })
 it('a failed runtime preparation does not mutate history or redo/undo cursor',()=>{
  const ctx={registry:PARAMETER_REGISTRY,supportedTemplateIds:undefined},p=createProject(ctx),h=new ProjectHistory(p,ctx)
  const op={op:'updateTimeline' as const,timeline:{loop:{start:1,end:5,enabled:true}}}
  const fail=()=>{throw new Error('runtime rejected')}
  expect(()=>h.commit([op],fail)).toThrow();expect(h.project).toBe(p);expect(h.canUndo).toBe(false)
  h.commit([op]);const committed=h.project
  expect(()=>h.undo(fail)).toThrow();expect(h.project).toBe(committed);expect(h.canUndo).toBe(true);expect(h.canRedo).toBe(false)
  h.undo();const undone=h.project
  expect(()=>h.redo(fail)).toThrow();expect(h.project).toBe(undone);expect(h.canRedo).toBe(true)
 })
})
