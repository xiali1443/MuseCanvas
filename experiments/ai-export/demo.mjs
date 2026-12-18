/** Deterministic test art only, not approved MuseCanvas flagship assets. */
export function renderDemoAt(canvas,t,{transparent=false,title='MuseCanvas • 本地编码验证'}={}){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height; c.clearRect(0,0,w,h);
  if(!transparent){const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#10253D');g.addColorStop(.5,'#1E3B49');g.addColorStop(1,'#112137');c.fillStyle=g;c.fillRect(0,0,w,h);}
  const x=w*(.5+.28*Math.sin(2*Math.PI*t/2)),y=h*(.48+.17*Math.cos(2*Math.PI*t/2));
  c.fillStyle='#5FE5D4';c.beginPath();c.arc(x,y,Math.min(w,h)*.12,0,Math.PI*2);c.fill();
  c.strokeStyle='#F5A269';c.lineWidth=Math.max(2,w*.005);c.beginPath();c.ellipse(w*.5,h*.48,w*.33,h*.24,t*.4,0,Math.PI*2);c.stroke();
  for(let i=0;i<16;i++){const v=.02+.08*(.5+.5*Math.cos(i*.87+t*3.3)); c.fillStyle='#B4C8DF';c.fillRect(w*(.13+i*.045),h*.81,w*.016,h*v);}
  c.font=`${Math.max(11,Math.round(w*.035))}px sans-serif`;c.textAlign='left';c.textBaseline='top';c.fillStyle='#F4F7FB';c.fillText(title,w*.075,h*.08,w*.84);
  // Distinct corner swatches make rotation/flip/cropping independently testable.
  const s=Math.max(5,Math.round(Math.min(w,h)*.04));c.fillStyle='#FF0000';c.fillRect(0,0,s,s);c.fillStyle='#00FF00';c.fillRect(w-s,0,s,s);c.fillStyle='#0000FF';c.fillRect(0,h-s,s,s);c.fillStyle='#FFFF00';c.fillRect(w-s,h-s,s,s);
  return canvas;
}
export function createDemoFrameSource({transparent=false,title}={}){
  const canvas=document.createElement('canvas');return (t,viewport,signal)=>{signal?.throwIfAborted();if(canvas.width!==viewport.width||canvas.height!==viewport.height){canvas.width=viewport.width;canvas.height=viewport.height;}return renderDemoAt(canvas,t,{transparent,title});};
}
