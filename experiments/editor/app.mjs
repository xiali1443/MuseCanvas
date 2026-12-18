import {History, atTime, layerCorners, hitTest, snapDrag, scaleFromHandle, rotateTo, screenToArt} from './generated/core.js'
const $=id=>document.getElementById(id)
const W=600,H=400
const base={rotation:0,opacity:1,hidden:false,locked:false,keys:[]}
const h=new History({width:W,height:H,duration:20,layers:[
  {...base,id:'a',name:'形状 A',kind:'shape',fill:'#3a8795',x:180,y:150,width:150,height:100,rotation:-10},
  {...base,id:'b',name:'形状 B',kind:'shape',fill:'#dba661',x:400,y:220,width:150,height:100,rotation:15},
  {...base,id:'title',name:'文字层',kind:'text',text:'MUSE / CANVAS',fill:'#f5f3dd',x:300,y:340,width:300,height:42,rotation:0}
]})
let selection=['a'],time=0,zoom=1,snap=true,uid=1,drag=null,guides={},raf=0,playing=false,last=0,error=''
const svg=$('overlay'),art=$('art'),canvas=$('canvas'),ctx=canvas.getContext('2d'),stage=$('stage')
const formFields=['name','x','y','width','height','rotation','opacity','text']
const id=()=> 'probe-'+uid++
const num=v=>Number(v)
const fmt=n=>String(Math.round(n*1000)/1000)
function editable(p){return p.layers.filter(l=>selection.includes(l.id)&&!l.hidden&&!l.locked)}
function selected(p){return p.layers.find(x=>x.id===selection[0])}
function status(){const p=h.state; $('status').textContent=(error?error+' | ':'')+'Revision '+h.revision+' · undo '+h.undoDepth+' · '+selection.length+' selected · '+p.layers.length+' layers · '+(h.activeTransaction?'preview':'committed')}
function safe(fn){try{error='';fn()}catch(e){error=e.message} schedule()}
function commit(cmds){return h.commit(cmds)}
function updateViewport(){const r=stage.getBoundingClientRect();const baseScale=Math.max(.1,Math.min((r.width-28)/W,(r.height-32)/H));const s=baseScale*zoom;art.style.width=W*s+'px';art.style.height=H*s+'px';$('zoom-value').textContent=Math.round(s*100)+'% · 600 × 400 probe'}
function transform(){const r=art.getBoundingClientRect();return {left:r.left,top:r.top,scale:r.width/W}}
function point(e){return screenToArt(transform(),{x:e.clientX,y:e.clientY})}
function renderCanvas(p) {
  ctx.globalAlpha=1;ctx.fillStyle='#18282d';ctx.fillRect(0,0,W,H)
  // The probe uses geometric test fixtures, not flagship art.
  ctx.strokeStyle='#2b4047';ctx.lineWidth=1;for(let x=0;x<600;x+=50){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke()}
  for(let y=0;y<400;y+=50){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
  for(const l0 of p.layers){if(l0.hidden)continue;const l=atTime(l0,time);ctx.save();ctx.translate(l.x,l.y);ctx.rotate(l.rotation*Math.PI/180);ctx.globalAlpha=l.opacity;ctx.fillStyle=l.fill
    if(l.kind==='text'){ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold '+Math.min(30,l.height*.65)+'px sans-serif';ctx.fillText(l.text||'',0,0,l.width)}
    else ctx.fillRect(-l.width/2,-l.height/2,l.width,l.height)
    ctx.restore()}
}
function el(name,attrs){const e=document.createElementNS('http://www.w3.org/2000/svg',name);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e}
function renderOverlay(p){
  svg.replaceChildren()
  for(const l0 of editable(p)){const l=atTime(l0,time);const a=layerCorners(l);const polygon=el('polygon',{points:a.map(p=>p.x+','+p.y).join(' '),class:'outline'});svg.append(polygon)
    if(editable(p).length===1){
      const scale=transform().scale,sz=8/scale
      const [x,y]=[a[2].x,a[2].y];svg.append(el('rect',{x:x-sz/2,y:y-sz/2,width:sz,height:sz,class:'handle','data-handle':'resize'}))
      const rad=l.rotation*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad),ry=l.y-c*(l.height/2+20/scale),rx=l.x+s*(l.height/2+20/scale)
      svg.append(el('line',{x1:(a[0].x+a[1].x)/2,y1:(a[0].y+a[1].y)/2,x2:rx,y2:ry,class:'outline'}),el('circle',{cx:rx,cy:ry,r:sz/2,class:'handle','data-handle':'rotate'}))
    }
  }
  if(guides.x!==undefined)svg.append(el('line',{x1:guides.x,y1:0,x2:guides.x,y2:H,class:'guide'}))
  if(guides.y!==undefined)svg.append(el('line',{x1:0,y1:guides.y,x2:W,y2:guides.y,class:'guide'}))
}
function choose(id,more){
  if(!more)selection=[id];else selection=selection.includes(id)?selection.filter(x=>x!==id):[...selection,id];schedule()
}
function btn(text,fn,attrs={}){const e=document.createElement('button');e.textContent=text;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);e.addEventListener('click',fn);return e}
function renderControls(p) {
  selection=selection.filter(id=>p.layers.some(l=>l.id===id))
  const l=selected(p),edit=editable(p)
  $('layers').replaceChildren()
  for(const layer of [...p.layers].reverse()){
    const row=document.createElement('div');row.className='layer-row'
    const pick=btn(layer.name,e=>choose(layer.id,e.shiftKey),{'class':'pick','data-layer':layer.id,'aria-pressed':String(selection.includes(layer.id)),title:layer.name})
    row.append(pick,btn(layer.hidden?'显示':'隐藏',()=>safe(()=>commit([{kind:'patch',id:layer.id,patch:{hidden:!layer.hidden}}])),{'class':'lite','data-hide':layer.id,'aria-label':layer.hidden?'显示 '+layer.name:'隐藏 '+layer.name}),btn(layer.locked?'解锁':'锁定',()=>safe(()=>commit([{kind:'patch',id:layer.id,patch:{locked:!layer.locked}}])),{'class':'lite','data-lock':layer.id,'aria-label':layer.locked?'解锁 '+layer.name:'锁定 '+layer.name}))
    $('layers').append(row)
  }
  $('selected').textContent=l?selection.length===1?l.name:selection.length+' 层已选择':'尚未选择'
  for(const field of formFields){const e=$(field);const v=l&&atTime(l,time);e.disabled=!l||selection.length!==1||(l.locked&&field!=='name')||(field==='text'&&l.kind!=='text');if(document.activeElement!==e)e.value=l?(field==='name'||field==='text'?String(l[field]??''):fmt(v[field])):''}
  $('undo').disabled=!h.canUndo;$('redo').disabled=!h.canRedo;$('duplicate').disabled=edit.length!==1;$('remove').disabled=!edit.length;$('raise').disabled=edit.length!==1||p.layers.at(-1)?.id===l?.id;$('lower').disabled=edit.length!==1||p.layers[0]?.id===l?.id
  $('key-add').disabled=edit.length!==1
  $('snap').setAttribute('aria-pressed',snap);$('snap').textContent='吸附：'+(snap?'开':'关')
  $('keys').replaceChildren()
  if(l)for(const key of l.keys){
    const jump=btn(key.property+' @'+fmt(key.time)+'s='+fmt(key.value),()=>{time=key.time;playing=false;schedule()},{'data-key':key.id})
    const del=btn('删除关键帧',()=>safe(()=>commit([{kind:'key-remove',layerId:l.id,keyId:key.id}])),{'data-key-delete':key.id});del.disabled=l.locked;$('keys').append(jump,del)
  }
  $('time').textContent=time.toFixed(3)+'s';$('seek').value=String(time);$('play').textContent=playing?'暂停':'播放';status()
}
function schedule(){if(!raf)raf=requestAnimationFrame(tick)}
function tick(ts){raf=0;if(playing){if(last)time=Math.min(h.state.duration,time+(ts-last)/1000);last=ts;if(time>=h.state.duration){playing=false;last=0}}
  const p=h.state;renderCanvas(p);renderOverlay(p)
  // Keep active input/layer focus during drag and playback. Selection actions update controls once.
  if(!drag&&!playing)renderControls(p);else {$('time').textContent=time.toFixed(3)+'s';$('seek').value=String(time);status()}
  if(playing)schedule()}
function pause(){playing=false;last=0}
function keyAt(l,prop){return l.keys.find(k=>k.property===prop&&Math.abs(k.time-time)<.0005)}
function editProperty(l,prop,value){
  if(typeof value!=='number'||!l.keys.some(k=>k.property===prop))return [{kind:'patch',id:l.id,patch:{[prop]:value}}]
  const old=keyAt(l,prop)
  return old?[{kind:'key-remove',layerId:l.id,keyId:old.id},{kind:'key-add',layerId:l.id,key:{...old,value}}]:[{kind:'key-add',layerId:l.id,key:{id:id(),property:prop,time:Number(time.toFixed(3)),value,ease:'linear'}}]
}
svg.addEventListener('pointerdown',e=>{
  if(e.button!==0&&e.pointerType!=='touch')return
  pause();svg.focus({preventScroll:true})
  let p=h.state;const hit=point(e);const mode=e.target.dataset.handle
  if(!mode){
    const l=[...p.layers].reverse().find(l=>hitTest(atTime(l,time),hit));if(!l){selection=[];schedule();return}
    if(e.shiftKey){choose(l.id,true);return}
    if(!selection.includes(l.id))selection=[l.id]
  }
  const nodes=editable(p);if(!nodes.length)return
  // Moving layers whose transforms are currently animated is deliberately rejected in this
  // probe. Production creates/upserts current playhead keys in a single transaction.
  if(nodes.some(l=>l.keys.some(k=>['x','y','width','height','rotation'].includes(k.property)))){error='请从属性编辑当前关键帧。';schedule();return}
  h.begin();drag={pointer:e.pointerId,start:hit,base:p,layer:nodes[0],ids:nodes.map(l=>l.id),mode:mode||'drag'}
  svg.setPointerCapture(e.pointerId);e.preventDefault();schedule()
})
svg.addEventListener('pointermove',e=>{
  if(!drag||drag.pointer!==e.pointerId)return
  safe(()=>{const pt=point(e)
    if(drag.mode==='resize')h.preview([{kind:'patch',id:drag.layer.id,patch:scaleFromHandle(drag.layer,pt,e.shiftKey)}])
    else if(drag.mode==='rotate')h.preview([{kind:'patch',id:drag.layer.id,patch:{rotation:rotateTo(drag.layer,pt,e.shiftKey)}}])
    else {const d=snapDrag(drag.base,drag.ids,{x:pt.x-drag.start.x,y:pt.y-drag.start.y},6,transform().scale,snap&&!e.altKey);h.preview(d.commands);guides={x:d.guideX,y:d.guideY}}
  })
})
function finish(e,cancel=false){if(!drag||drag.pointer!==e.pointerId)return
  const pointer=drag.pointer;drag=null;guides={};if(cancel)h.cancel();else h.finish();if(svg.hasPointerCapture(pointer))svg.releasePointerCapture(pointer);schedule()}
svg.addEventListener('pointerup',e=>finish(e));svg.addEventListener('pointercancel',e=>finish(e,true));svg.addEventListener('lostpointercapture',e=>finish(e,true))
window.addEventListener('blur',()=>{if(drag)finish({pointerId:drag.pointer},true)})
for(const field of formFields)$(field).addEventListener('change',e=>safe(()=>{const l=selected(h.state);if(l)commit(editProperty(l,field,['name','text'].includes(field)?e.target.value:num(e.target.value)))}))
$('undo').onclick=()=>safe(()=>h.undo());$('redo').onclick=()=>safe(()=>h.redo())
$('add').onclick=()=>safe(()=>{const n=id();commit([{kind:'add',layer:{...base,id:n,name:'新文字 '+n,kind:'text',text:'新文字',fill:'#e9dbad',x:300,y:60,width:160,height:36}}]);selection=[n]})
$('duplicate').onclick=()=>safe(()=>{const l=editable(h.state)[0];if(l){const n=id();commit([{kind:'duplicate',id:l.id,newId:n}]);selection=[n]}})
function remove(){const ids=editable(h.state).map(l=>l.id);if(ids.length)commit([{kind:'remove',ids}]);selection=selection.filter(id=>!ids.includes(id))}
$('remove').onclick=()=>safe(remove)
function order(n){const p=h.state;const l=editable(p)[0];if(!l)return;const i=p.layers.findIndex(x=>x.id===l.id);const index=Math.max(0,Math.min(p.layers.length-1,i+n));commit([{kind:'order',id:l.id,index}])}
$('raise').onclick=()=>safe(()=>order(1));$('lower').onclick=()=>safe(()=>order(-1))
$('zoom-out').onclick=()=>{zoom=Math.max(.5,zoom/1.25);updateViewport();schedule()}
$('zoom-in').onclick=()=>{zoom=Math.min(2.5,zoom*1.25);updateViewport();schedule()}
$('zoom-fit').onclick=()=>{zoom=1;updateViewport();schedule()}
$('snap').onclick=()=>{snap=!snap;schedule()}
$('seek').oninput=e=>{pause();time=num(e.target.value);schedule()}
$('play').onclick=()=>{playing=!playing;last=0;if(time>=20)time=0;$('play').textContent=playing?'暂停':'播放';schedule()}
$('key-add').onclick=()=>safe(()=>{const l=editable(h.state)[0];if(!l)return;const old=keyAt(l,'opacity')
  const ops=old?[{kind:'key-remove',layerId:l.id,keyId:old.id}]:[];ops.push({kind:'key-add',layerId:l.id,key:{id:old?.id||id(),property:'opacity',time:Number(time.toFixed(3)),value:num($('key-value').value),ease:'linear'}});commit(ops)})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&drag){finish({pointerId:drag.pointer},true);e.preventDefault();return}
  if(e.target.closest('input,textarea,select,[contenteditable=true]'))return
  const mod=e.ctrlKey||e.metaKey
  if(mod&&e.key.toLowerCase()==='z'){e.preventDefault();safe(()=>e.shiftKey?h.redo():h.undo());return}
  if(mod&&e.key.toLowerCase()==='y'){e.preventDefault();safe(()=>h.redo());return}
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();safe(remove);return}
  if(e.code==='Space'&&e.target===svg){e.preventDefault();$('play').click();return}
  const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
  if(d){e.preventDefault();safe(()=>{const n=e.shiftKey?10:1;commit(editable(h.state).flatMap(l=>[...editProperty(l,'x',atTime(l,time).x+d[0]*n),...editProperty(l,'y',atTime(l,time).y+d[1]*n)]))})}
})
new ResizeObserver(()=>{updateViewport();schedule()}).observe(stage)
updateViewport();schedule()
// Technical test instrumentation isolated from product runtime.
window.probe={snapshot:()=>({project:h.state,committed:h.committed,selection:[...selection],time,revision:h.revision,undoDepth:h.undoDepth,preview:h.activeTransaction,playing,zoom,snap}),point:(x,y)=>{const v=transform();return [v.left+x*v.scale,v.top+y*v.scale]},pixel:()=>canvas.toDataURL()}
