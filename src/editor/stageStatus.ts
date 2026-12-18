import {computed,ref,type Ref} from 'vue'

/** Renderer and command notices have separate lifetimes. Only a successful
 * renderer preparation clears its own notice, never unrelated edit errors. */
export function useStageStatus(rootError:Ref<string>){
 const previewReady=ref(false),canvasError=ref('')
 const stageError=computed(()=>rootError.value||canvasError.value)
 function reportPreviewReady(ready:boolean){
  previewReady.value=ready
  if(ready)canvasError.value=''
 }
 function reportPreviewError(message:string){
  previewReady.value=false
  canvasError.value=message
 }
 function resetPreviewStatus(){previewReady.value=false;canvasError.value=''}
 function dismissStageError(){
  if(rootError.value)rootError.value=''
  else canvasError.value=''
 }
 return {previewReady,stageError,reportPreviewReady,reportPreviewError,resetPreviewStatus,dismissStageError}
}
