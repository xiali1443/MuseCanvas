import type {TemplateId} from '../contracts/types'
import {checkAbort} from './assets'
import type {PreparedScene,SceneModule} from './sceneTypes'

/** At most one scene per authored project. An instance belongs to this renderer;
 * an asynchronous stale prepare is never installed, including after dispose.
 * Retain the previous scene until the replacement is fully prepared. */
export class ScenePool {
 private generation=0
 private disposed=false
 private current?:{id:TemplateId;scene:PreparedScene}
 constructor(private readonly modules:ReadonlyMap<TemplateId,SceneModule>){}
 async prepare(id:TemplateId|undefined,signal?:AbortSignal):Promise<void>{
  const token=++this.generation
  const check=()=>{checkAbort(signal);if(this.disposed||token!==this.generation)throw new DOMException('已切换场景','AbortError')}
  check()
  if(id===this.current?.id)return
  if(id===undefined){this.current?.scene.dispose();this.current=undefined;return}
  const module=this.modules.get(id)
  if(!module||module.templateId!==id)throw Error('模板尚未动态实现')
  let candidate:PreparedScene|undefined
  try{
   candidate=await module.prepareScene(signal)
   check()
   this.current?.scene.dispose()
   this.current={id,scene:candidate}
   candidate=undefined
  }finally{candidate?.dispose()}
 }
 get(id:TemplateId):PreparedScene{
  if(this.disposed||this.current?.id!==id)throw Error('动态场景尚未准备')
  return this.current.scene
 }
 dispose(){
  if(this.disposed)return
  this.disposed=true;this.generation++
  this.current?.scene.dispose();this.current=undefined
 }
}
