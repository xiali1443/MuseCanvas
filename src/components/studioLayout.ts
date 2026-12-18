/** Pure v0.8 desktop layout adapter, intentionally independent of Vue/GPU.
 * Preserve a usable central artwork even when the viewport shrinks after
 * panels were maximized. Mobile layout is a different stacked mode. */
export type PanelKind='left'|'right'
export type StudioLayoutInput=Readonly<{
 width:number; height:number; desiredLeft?:number|null; desiredRight?:number|null;
 desiredTimeline?:number|null; leftCollapsed?:boolean; rightCollapsed?:boolean;
 resizing?:PanelKind; topChrome?:number
}>
export type StudioLayout=Readonly<{left:number;right:number;timeline:number;stageWidth:number;stageHeight:number;minStageWidth:number;mobile:boolean}>
const clamp=(x:number,min:number,max:number)=>Math.min(max,Math.max(min,x))
const finite=(x:number|null|undefined,fallback:number)=>typeof x==='number'&&Number.isFinite(x)?x:fallback
export function resolveStudioLayout(i:StudioLayoutInput):StudioLayout{
 const width=Math.max(0,finite(i.width,1366)),height=Math.max(0,finite(i.height,768))
 const top=Math.max(0,finite(i.topChrome,102))
 if(width<=760){
  // Mobile is vertically stacked; no desktop width/height overrides should
  // be inherited after a breakpoint switch.
  return {left:0,right:0,timeline:0,stageWidth:width,stageHeight:0,minStageWidth:width,mobile:true}
 }
 const lMin=i.leftCollapsed?0:160,rMin=i.rightCollapsed?0:230
 const minStageWidth=Math.min(width-lMin-rMin,Math.max(270,Math.min(420,width*.42)))
 const budget=width-minStageWidth
 let left=i.leftCollapsed?0:clamp(finite(i.desiredLeft,width>1100?width*.15:175),lMin,310)
 let right=i.rightCollapsed?0:clamp(finite(i.desiredRight,width>1100?width*.203:245),rMin,385)
 if(left+right>budget){
  // During a manual resize, preserve the other panel when possible. On
  // a viewport change, shrink adjustable extras proportionally.
  if(i.resizing==='left'){
   left=Math.max(lMin,budget-right)
   if(left+right>budget)right=Math.max(rMin,budget-left)
  }else if(i.resizing==='right'){
   right=Math.max(rMin,budget-left)
   if(left+right>budget)left=Math.max(lMin,budget-right)
  }else{
   const extras=left+right-lMin-rMin,available=Math.max(0,budget-lMin-rMin)
   const factor=extras>0?available/extras:0
   left=lMin+(left-lMin)*factor;right=rMin+(right-rMin)*factor
  }
 }
 // Round panel widths down so rounding never breaks the stage minimum.
 left=Math.floor(left);right=Math.floor(right)
 const remaining=Math.max(0,height-top)
 const stageMin=Math.min(remaining,Math.max(220,Math.min(320,remaining*.55)))
 const timelineMax=Math.min(340,Math.floor(height*.48),remaining-stageMin)
 const timelineMin=Math.min(156,Math.max(0,timelineMax))
 const timeline=Math.round(clamp(finite(i.desiredTimeline,height*.28),timelineMin,Math.max(timelineMin,timelineMax)))
 return {left,right,timeline,stageWidth:Math.max(0,width-left-right),stageHeight:Math.max(0,remaining-timeline),minStageWidth,mobile:false}
}
