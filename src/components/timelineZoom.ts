export const TIMELINE_ZOOMS=[1,1.5,2,3,4,6] as const
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n))
const f=(n:number,d:number)=>Number.isFinite(n)?n:d
/** Track width is based on visible track-space (excluding pinned labels).
 * Preserve current playhead anchor when it is visible; otherwise preserve
 * center of the viewport. Zoom is view state, not a project transaction. */
export function timelineZoomGeometry(input:{viewport:number;oldWidth:number;oldScroll:number;newZoom:number;timeFraction:number}):{width:number;scroll:number}{
 const viewport=Math.max(1,f(input.viewport,1)),oldWidth=Math.max(viewport,f(input.oldWidth,viewport)),zoom=clamp(f(input.newZoom,1),1,6)
 const oldScroll=clamp(f(input.oldScroll,0),0,Math.max(0,oldWidth-viewport))
 const playhead=clamp(f(input.timeFraction,0),0,1)*oldWidth
 const anchor=playhead>=oldScroll&&playhead<=oldScroll+viewport?playhead:oldScroll+viewport*.5
 const local=anchor-oldScroll,width=Math.max(viewport,Math.round(viewport*zoom))
 const scroll=clamp(anchor/oldWidth*width-local,0,Math.max(0,width-viewport))
 return {width,scroll}
}
export function timelineDelta(dx:number,trackWidth:number,duration:number):number{
 return f(dx,0)*Math.max(0,f(duration,0))/Math.max(1,f(trackWidth,1))
}
