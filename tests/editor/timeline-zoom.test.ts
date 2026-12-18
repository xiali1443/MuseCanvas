import {describe,it,expect} from 'vitest'
import {timelineZoomGeometry,timelineDelta} from '../../src/components/timelineZoom'
describe('real editable timeline magnification coordinates',()=>{
 it('holds visible playhead anchor while zooming',()=>{
  const result=timelineZoomGeometry({viewport:800,oldWidth:800,oldScroll:0,newZoom:2,timeFraction:.5})
  expect(result).toEqual({width:1600,scroll:400})
 })
 it('holds center if playhead is not visible',()=>{
  const result=timelineZoomGeometry({viewport:400,oldWidth:1600,oldScroll:800,newZoom:6,timeFraction:.1})
  expect(result).toEqual({width:2400,scroll:1300})
 })
 it('reset never leaves scrolled content',()=>expect(timelineZoomGeometry({viewport:400,oldWidth:2400,oldScroll:2000,newZoom:1,timeFraction:1})).toEqual({width:400,scroll:0}))
 it('clamps zoom and malformed input',()=>expect(timelineZoomGeometry({viewport:400,oldWidth:400,oldScroll:0,newZoom:99,timeFraction:1e9})).toEqual({width:2400,scroll:2000}))
 it('a drag covers the same timeline fraction independent from magnification',()=>{expect(timelineDelta(100,1000,30)).toBe(3);expect(timelineDelta(200,2000,30)).toBe(3)})
})
