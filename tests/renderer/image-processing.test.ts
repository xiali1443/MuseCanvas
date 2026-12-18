import * as THREE from 'three'
import {describe,it,expect,vi} from 'vitest'
import {stageUV,imageEffectParams,ImageProcessingEffects} from '../../src/effects/imageProcessing'
import {silentFeatures} from '../../src/contracts/audio'
import type {EffectFrame} from '../../src/effects/basic'
const stage={width:1920,height:1080},base={x:960,y:540,width:1920,height:1080,rotation:0}
const frame=(patch:Partial<EffectFrame>={}):EffectFrame=>({effectId:'ripple',seed:25,timeSec:3.2,params:{strength:1},aspect:16/9,pixelHeight:720,quality:'balanced',motion:'normal',audio:silentFeatures(3.2),...patch})
function mockRenderer(target:THREE.WebGLRenderTarget|null,render=vi.fn()){
 return {getRenderTarget:()=>target,render} as unknown as THREE.WebGLRenderer
}
describe('underlying-image effect coordinates and controls',()=>{
 it('full stage local UV preserves texture coordinates',()=>{
  for(const uv of [[0,0],[1,1],[.25,.8],[.5,.5]] as const){const result=stageUV(uv,base,stage);expect(result[0]).toBeCloseTo(uv[0]);expect(result[1]).toBeCloseTo(uv[1])}
 })
 it('translated and resized layer samples its own underlying region',()=>{
  const t={x:480,y:270,width:960,height:540,rotation:0}
  expect(stageUV([0,0],t,stage)).toEqual([0,.5]);expect(stageUV([1,1],t,stage)).toEqual([.5,1])
 })
 it('rotated layer transforms with inverse of compositor mapping',()=>{
  const t={x:960,y:540,width:540,height:540,rotation:90};const a=stageUV([1,.5],t,stage)
  expect(a[0]).toBeCloseTo(.5);expect(a[1]).toBeCloseTo(.25)
 })
 it('arbitrary portrait/landscape and off-stage rotation roundtrip through compositor inverse',()=>{
  for(const dims of [{width:1920,height:1080},{width:1080,height:1920},{width:1080,height:1080}]){
   for(const transform of [
    {x:dims.width*.32,y:dims.height*.66,width:dims.width*.53,height:dims.height*.31,rotation:37},
    {x:-dims.width*.12,y:dims.height*.15,width:dims.width*.21,height:dims.height*1.31,rotation:-123},
    {x:dims.width*.97,y:dims.height*.92,width:dims.width*.35,height:dims.height*.58,rotation:3600}
   ])for(const uv of [[0,0],[1,1],[.31,.78],[.8,.22],[.5,.5]] as const){
    const p=stageUV(uv,transform,dims),dx=p[0]*dims.width-transform.x,dy=(1-p[1])*dims.height-transform.y
    const r=transform.rotation*Math.PI/180,c=Math.cos(r),s=Math.sin(r)
    const back=[.5+(dx*c+dy*s)/transform.width,.5-(-dx*s+dy*c)/transform.height]
    expect(back[0]).toBeCloseTo(uv[0],8);expect(back[1]).toBeCloseTo(uv[1],8)
   }
  }
 })
 it('each sampling effect has finite independently editable settings',()=>{
  for(const params of Object.values(imageEffectParams)){
   expect(Object.keys(params)).toContain('strength')
   for(const p of Object.values(params))if(p.kind==='number'){expect(Number.isFinite(p.default)).toBe(true);expect(p.default).toBeGreaterThanOrEqual(p.min);expect(p.default).toBeLessThanOrEqual(p.max)}
  }
 })
 it('feedback rejected even when strength zero, and cannot draw directly to screen',()=>{
  const effect=new ImageProcessingEffects(),target=new THREE.WebGLRenderTarget(8,8),render=vi.fn()
  try{
   expect(()=>effect.draw(mockRenderer(target,render),frame({params:{strength:0}}),target.texture,{...base,opacity:1},stage,{width:8,height:8})).toThrow('反馈')
   expect(()=>effect.draw(mockRenderer(null,render),frame(),target.texture,{...base,opacity:1},stage,{width:8,height:8})).toThrow('独立')
   expect(render).not.toHaveBeenCalled()
  }finally{effect.dispose();target.dispose()}
 })
 it('zero draw is exact transparent no-op and borrowed input is never disposed',()=>{
  const effect=new ImageProcessingEffects(),target=new THREE.WebGLRenderTarget(8,8),source=new THREE.Texture(),dispose=vi.spyOn(source,'dispose'),render=vi.fn()
  try{
   for(const effectId of ['ripple','edge-glow'] as const)expect(effect.draw(mockRenderer(target,render),frame({effectId,params:{strength:0}}),source,{...base,opacity:1},stage,{width:8,height:8})).toBe(0)
   expect(render).not.toHaveBeenCalled()
   effect.dispose();effect.dispose();expect(dispose).not.toHaveBeenCalled()
   expect(()=>effect.draw(mockRenderer(target,render),frame(),source,{...base,opacity:1},stage,{width:8,height:8})).toThrow('已释放')
  }finally{effect.dispose();target.dispose();dispose.mockRestore();source.dispose()}
 })
 it('source uniform reference is released even if GL submission fails',()=>{
  const effect=new ImageProcessingEffects(),target=new THREE.WebGLRenderTarget(8,8),source=new THREE.Texture(),dispose=vi.spyOn(source,'dispose')
  let material:THREE.ShaderMaterial|undefined
  try{
   const failing=vi.fn((scene:THREE.Scene)=>{material=(scene.children[0] as THREE.Mesh).material as THREE.ShaderMaterial;expect(material.uniforms.uInput?.value).toBe(source);throw new Error('simulated draw failure')})
   expect(()=>effect.draw(mockRenderer(target,failing),frame(),source,{...base,opacity:1},stage,{width:8,height:8})).toThrow('simulated draw failure')
   expect(material?.uniforms.uInput?.value).toBe(null);expect(dispose).not.toHaveBeenCalled()
  }finally{effect.dispose();target.dispose();dispose.mockRestore();source.dispose()}
 })
})
