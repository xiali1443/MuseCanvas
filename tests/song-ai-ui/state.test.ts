import {describe,expect,it} from 'vitest'
import { SongVisualRequestGate,preferredSongImageSize,hasCurrentPreview,pngContainsAnimation } from '../../src/components/songVisualUiState'
describe('song visual wizard UI identities',()=>{
  it('discards old model results after replacing request or canceling',()=>{
    const gate=new SongVisualRequestGate(),first=gate.start('plan'),second=gate.start('image')
    expect(first.signal.aborted).toBe(true)
    expect(gate.isCurrent(first)).toBe(false)
    expect(gate.finish(first)).toBe(false)
    expect(gate.isCurrent(second)).toBe(true)
    gate.cancel()
    expect(second.signal.aborted).toBe(true)
    expect(gate.isCurrent(second)).toBe(false)
  })
  it('finished identity is never reused; unrelated late completion cannot clear new operation',()=>{
    const gate=new SongVisualRequestGate(),first=gate.start('local-image')
    expect(gate.finish(first)).toBe(true)
    const second=gate.start('plan')
    expect(gate.finish(first)).toBe(false)
    expect(gate.finish(second)).toBe(true)
    expect(gate.finish(second)).toBe(false)
  })
  it('aborts operations on repeated start, even within the same kind',()=>{
    const gate=new SongVisualRequestGate(),old=gate.start('image'),next=gate.start('image')
    expect(old.signal.aborted).toBe(true)
    expect(gate.isCurrent(old)).toBe(false);expect(gate.isCurrent(next)).toBe(true)
  })
  it('uses a supported closest still-image size for each canvas ratio',()=>{
    expect(['16:9','1:1','9:16','4:5'].map(x=>preferredSongImageSize(x as Parameters<typeof preferredSongImageSize>[0])))
      .toEqual(['1536x1024','1024x1024','1024x1536','1024x1536'])
  })
  it('identifies real PNG animation chunks, not marker strings hidden inside image payload',()=>{
    // Synthetic chunk arrangements exercise only chunk boundary recognition, not native PNG decode.
    const signature=[137,80,78,71,13,10,26,10]
    const chunk=(type:string,payload:number[]=[])=>[0,0,0,payload.length,...[...type].map(x=>x.charCodeAt(0)),...payload,0,0,0,0]
    const still=Uint8Array.from([...signature,...chunk('IDAT',[97,99,84,76]),...chunk('IEND')])
    const animated=Uint8Array.from([...signature,...chunk('acTL',[0,0,0,2]),...chunk('IEND')])
    expect(pngContainsAnimation(still)).toBe(false)
    expect(pngContainsAnimation(animated)).toBe(true)
    expect(pngContainsAnimation(Uint8Array.from([1,2,3]))).toBe(false)
  })
  it('ignores stale image load/error events after replacement, clear or revocation',()=>{
    expect(hasCurrentPreview('blob:old','blob:old')).toBe(true)
    expect(hasCurrentPreview('blob:new','blob:old')).toBe(false)
    expect(hasCurrentPreview(undefined,'blob:old')).toBe(false)
    expect(hasCurrentPreview('','')).toBe(false)
  })
})
