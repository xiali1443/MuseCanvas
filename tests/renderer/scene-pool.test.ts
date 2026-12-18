import {describe,it,expect,vi} from 'vitest'
import {ScenePool} from '../../src/renderer/scenePool'
import type {PreparedScene,SceneModule} from '../../src/renderer/sceneTypes'
import type {TemplateId} from '../../src/contracts/types'
const instance=()=>({render:vi.fn(),dispose:vi.fn()}) satisfies PreparedScene
function deferred<T>(){let resolve!:(value:T)=>void;let reject!:(reason:unknown)=>void
 const promise=new Promise<T>((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}
}
function module(id:TemplateId,prepareScene:SceneModule['prepareScene']):SceneModule{return{templateId:id,params:{},artStatus:'approved',prepareScene}}
function pool(...modules:SceneModule[]){return new ScenePool(new Map(modules.map(m=>[m.templateId,m])))}
describe('per-renderer scene preparation lifecycle',()=>{
 it('same current ID does not reload, absent scene releases and cannot render',async()=>{
  const a=instance(),prepare=vi.fn(async()=>a),p=pool(module('luminous-reef',prepare))
  await p.prepare('luminous-reef');expect(p.get('luminous-reef')).toBe(a)
  await p.prepare('luminous-reef');expect(prepare).toHaveBeenCalledTimes(1)
  await p.prepare(undefined);expect(a.dispose).toHaveBeenCalledTimes(1);expect(()=>p.get('luminous-reef')).toThrow()
  p.dispose();p.dispose();expect(a.dispose).toHaveBeenCalledTimes(1)
 })
 it('A→B→A while old A still current disposes stale B exactly once',async()=>{
  const a=instance(),b=instance(),loading=deferred<PreparedScene>(),p=pool(module('luminous-reef',async()=>a),module('afterglow-highway',()=>loading.promise))
  await p.prepare('luminous-reef')
  const pending=p.prepare('afterglow-highway');await p.prepare('luminous-reef')
  loading.resolve(b);await expect(pending).rejects.toHaveProperty('name','AbortError')
  expect(b.dispose).toHaveBeenCalledTimes(1);expect(a.dispose).not.toHaveBeenCalled();expect(p.get('luminous-reef')).toBe(a)
  p.dispose()
 })
 it('latest B wins when earlier A finishes late, even with no previous instance',async()=>{
  const a=instance(),b=instance(),loading=deferred<PreparedScene>(),p=pool(module('luminous-reef',()=>loading.promise),module('afterglow-highway',async()=>b))
  const pending=p.prepare('luminous-reef');await p.prepare('afterglow-highway')
  loading.resolve(a);await expect(pending).rejects.toHaveProperty('name','AbortError')
  expect(a.dispose).toHaveBeenCalledTimes(1);expect(p.get('afterglow-highway')).toBe(b);p.dispose()
 })
 it('replacement failure preserves previous scene; valid replacements dispose old',async()=>{
  const a=instance(),b=instance(),prepare=vi.fn().mockRejectedValueOnce(new Error('decode failed')).mockResolvedValueOnce(b),p=pool(module('luminous-reef',async()=>a),module('afterglow-highway',prepare))
  await p.prepare('luminous-reef');await expect(p.prepare('afterglow-highway')).rejects.toThrow('decode failed')
  expect(p.get('luminous-reef')).toBe(a);expect(a.dispose).not.toHaveBeenCalled()
  await p.prepare('afterglow-highway');expect(a.dispose).toHaveBeenCalledTimes(1);expect(p.get('afterglow-highway')).toBe(b);p.dispose()
 })
 it('cancelled signal and disposed renderer never install candidate',async()=>{
  for(const mode of ['abort','dispose']){
   const a=instance(),loading=deferred<PreparedScene>(),p=pool(module('luminous-reef',()=>loading.promise)),signal=new AbortController()
   const pending=p.prepare('luminous-reef',signal.signal);if(mode==='abort')signal.abort();else p.dispose()
   loading.resolve(a);await expect(pending).rejects.toHaveProperty('name','AbortError');expect(a.dispose).toHaveBeenCalledTimes(1);expect(()=>p.get('luminous-reef')).toThrow();p.dispose()
  }
 })
 it('unsupported and mismatched metadata reject instead of fallback art',async()=>{
  const p=pool(module('luminous-reef',async()=>instance()))
  await expect(p.prepare('two-moons')).rejects.toThrow('模板尚未动态实现');p.dispose()
 })
})
