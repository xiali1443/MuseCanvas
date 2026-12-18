import {afterEach,describe,expect,it,vi} from 'vitest'
import type {TextLayer,Transform} from '../../src/contracts/types'
import {TextTextures} from '../../src/renderer/text'
const t:Transform={x:200,y:100,width:400,height:200,rotation:0,opacity:1}
const layer:TextLayer={id:'title',name:'title',kind:'text',visible:true,locked:false,transform:t,blendMode:'normal',range:{start:0,end:30},params:{},text:'潮汐，回声',fontFamily:'sans',fontWeight:500,fontSize:42,align:'center',color:'#ffffff',stroke:'#000000',strokeWidth:0,shadowColor:'#000000',shadowBlur:0,letterSpacing:0}
function fakeDocument(){
 const draws=vi.fn()
 const make=()=>({width:300,height:150,getContext:()=>({clearRect:vi.fn(),save:vi.fn(),restore:vi.fn(),measureText:(s:string)=>({width:s.length*10}),strokeText:vi.fn(),fillText:draws})})
 vi.stubGlobal('document',{createElement:vi.fn(make)})
 return draws
}
afterEach(()=>vi.unstubAllGlobals())
describe('CanvasTexture backing dimensions',()=>{
 it('A→B→A reallocation releases each original immutable storage',()=>{
  fakeDocument();const textures=new TextTextures()
  try{
   const a=textures.render(layer,{},t,1,0)
   const disposeA=vi.fn();a.texture.addEventListener('dispose',disposeA)
   const b=textures.render(layer,{},t,.5,0)
   expect(disposeA).toHaveBeenCalledTimes(1);expect(b.texture).not.toBe(a.texture);expect(b.texture.source).not.toBe(a.texture.source)
   expect([a.canvas.width,a.canvas.height]).toEqual([400,200])
   expect([b.canvas.width,b.canvas.height]).toEqual([200,100])
   const disposeB=vi.fn();b.texture.addEventListener('dispose',disposeB)
   const ret=textures.render(layer,{},t,1,0)
   expect(disposeB).toHaveBeenCalledTimes(1);expect(ret.texture).not.toBe(a.texture)
   expect([ret.canvas.width,ret.canvas.height]).toEqual([400,200]);expect(textures.count()).toBe(1)
  }finally{textures.dispose()}
 })
 it('same dimensions preserve texture and canvas; content change updates texels',()=>{
  const draws=fakeDocument(),textures=new TextTextures()
  try{
   const a=textures.render(layer,{},t,1,0),version=a.texture.version,d=draws.mock.calls.length
   const b=textures.render(layer,{},t,1,0)
   expect(b.texture).toBe(a.texture);expect(b.canvas).toBe(a.canvas)
   expect(b.texture.version).toBe(version);expect(draws.mock.calls.length).toBe(d)
   const c=textures.render(layer,{text:'新的字'},t,1,0)
   expect(c.texture).toBe(a.texture);expect(c.texture.version).toBeGreaterThan(version)
   expect(draws.mock.calls.length).toBeGreaterThan(d)
  }finally{textures.dispose()}
 })
})
