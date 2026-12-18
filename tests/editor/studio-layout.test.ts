import {describe,expect,it} from 'vitest'
import {resolveStudioLayout} from '../../src/components/studioLayout'
import {GUIDE_STEPS,GUIDE_SHORTCUTS} from '../../src/components/studioGuideContent'

describe('v0.8 desktop geometry planning',()=>{
 it('preserves artwork focus at common 1366x768 and applies panel bounds',()=>{
  const a=resolveStudioLayout({width:1366,height:768})
  expect(a).toMatchObject({left:204,right:277,timeline:215,stageWidth:885,stageHeight:451,mobile:false})
  expect(a.stageWidth).toBeGreaterThan(a.minStageWidth)
 })
 it('does not import desktop overrides into the stacked 390px view',()=>{
  expect(resolveStudioLayout({width:390,height:844,desiredLeft:310,desiredRight:385,desiredTimeline:340})).toMatchObject({mobile:true,left:0,right:0,timeline:0,stageWidth:390})
 })
 it('shrinks both maximized side panels after viewport narrows',()=>{
  const a=resolveStudioLayout({width:761,height:768,desiredLeft:310,desiredRight:385,desiredTimeline:340})
  expect(a.stageWidth).toBeGreaterThanOrEqual(a.minStageWidth)
  expect(a.left).toBeGreaterThanOrEqual(160)
  expect(a.right).toBeGreaterThanOrEqual(230)
  expect(a.stageHeight).toBeGreaterThanOrEqual(320)
 })
 it('manual resize preserves its opposite where possible',()=>{
  const a=resolveStudioLayout({width:850,height:768,desiredLeft:310,desiredRight:240,resizing:'left'})
  expect(a.right).toBe(240)
  expect(a.stageWidth).toBeGreaterThanOrEqual(a.minStageWidth)
  expect(a.left).toBeLessThan(310)
  const b=resolveStudioLayout({width:850,height:768,desiredLeft:180,desiredRight:385,resizing:'right'})
  expect(b.left).toBe(180)
  expect(b.stageWidth).toBeGreaterThanOrEqual(b.minStageWidth)
 })
 it('folded panels release their layout budget without affecting chosen opposite panel',()=>{
  const a=resolveStudioLayout({width:1366,height:768,leftCollapsed:true,desiredRight:300})
  expect(a.left).toBe(0);expect(a.right).toBe(300);expect(a.stageWidth).toBe(1066)
  const b=resolveStudioLayout({width:1366,height:768,leftCollapsed:true,rightCollapsed:true})
  expect(b.stageWidth).toBe(1366)
 })
 it('handles short screens and invalid nonfinite values without negative regions',()=>{
  for(const height of [0,120,300,480,600,768]){
   const a=resolveStudioLayout({width:900,height,desiredLeft:NaN,desiredRight:Infinity,desiredTimeline:-200})
   expect(a.timeline).toBeGreaterThanOrEqual(0);expect(a.stageHeight).toBeGreaterThanOrEqual(0)
   expect(a.stageWidth).toBeGreaterThanOrEqual(a.minStageWidth)
  }
 })
})
describe('guide copy',()=>{
 it('has four actual workflow steps and no speculative single-letter mode shortcuts',()=>{
  expect(GUIDE_STEPS.map(x=>x.number)).toEqual(['01','02','03','04'])
  expect(GUIDE_SHORTCUTS.some(x=>x.keys.includes('V')||x.keys.includes('H'))).toBe(false)
  expect(GUIDE_SHORTCUTS.every(x=>x.scope.trim().length>0)).toBe(true)
 })
})
