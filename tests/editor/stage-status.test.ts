import {describe,expect,it} from 'vitest'
import {ref} from 'vue'
import {useStageStatus} from '../../src/editor/stageStatus'

describe('preview notice lifecycle',()=>{
 it('clears a stale context-loss notice only after a successful ready event',()=>{
  const status=useStageStatus(ref(''))
  status.reportPreviewReady(true)
  status.reportPreviewError('context lost')
  expect(status.previewReady.value).toBe(false)
  expect(status.stageError.value).toBe('context lost')
  status.reportPreviewReady(false) // retry in progress; not a successful recovery
  expect(status.stageError.value).toBe('context lost')
  status.reportPreviewReady(true)
  expect(status.previewReady.value).toBe(true)
  expect(status.stageError.value).toBe('')
 })
 it('preserves unrelated command errors across renderer failure and recovery',()=>{
  const rootError=ref('')
  const status=useStageStatus(rootError)
  status.reportPreviewError('context lost')
  rootError.value='locked layer'
  expect(status.stageError.value).toBe('locked layer')
  status.reportPreviewReady(true)
  expect(rootError.value).toBe('locked layer')
  expect(status.stageError.value).toBe('locked layer')
  status.dismissStageError()
  expect(status.stageError.value).toBe('')
 })
 it('dismisses only the displayed notice and resets renderer state for a fresh page',()=>{
  const rootError=ref('invalid edit'),status=useStageStatus(rootError)
  status.reportPreviewError('failed canvas')
  status.dismissStageError()
  expect(status.stageError.value).toBe('failed canvas')
  status.resetPreviewStatus()
  expect(status.previewReady.value).toBe(false)
  expect(status.stageError.value).toBe('')
 })
})
