#!/usr/bin/env python3
"""Independent, local-only browser capability probe (not a product benchmark)."""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import platform
import statistics
import tempfile
import threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial

from playwright.sync_api import sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass


SCRIPT = r"""async () => {
  const result={engine:{userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency,
       deviceMemory:navigator.deviceMemory??null,dpr:devicePixelRatio,platform:navigator.platform,
       secureContext:isSecureContext,view:[innerWidth,innerHeight],
       reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches}};
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;
  const gl=canvas.getContext('webgl2',{preserveDrawingBuffer:true});
  function gltest(g){
    if(!g)return {supported:false};
    const d=g.getExtension('WEBGL_debug_renderer_info');
    const s=g.createShader(g.VERTEX_SHADER);
    g.shaderSource(s,'#version 300 es\nin vec2 aPos;void main(){gl_Position=vec4(aPos,0.,1.);}');
    g.compileShader(s);
    const f=g.createShader(g.FRAGMENT_SHADER);
    g.shaderSource(f,'#version 300 es\nprecision highp float;out vec4 color;void main(){color=vec4(.25,.5,.75,1.);}');
    g.compileShader(f);
    const p=g.createProgram();g.attachShader(p,s);g.attachShader(p,f);g.linkProgram(p);g.useProgram(p);
    const b=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,b);
    g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);
    const loc=g.getAttribLocation(p,'aPos');g.enableVertexAttribArray(loc);g.vertexAttribPointer(loc,2,g.FLOAT,false,0,0);
    g.viewport(0,0,64,64);g.drawArrays(g.TRIANGLES,0,3);
    const bytes=new Uint8Array(4);g.readPixels(12,12,1,1,g.RGBA,g.UNSIGNED_BYTE,bytes);
    const linked=g.getProgramParameter(p,g.LINK_STATUS);
    return {supported:true,version:g.getParameter(g.VERSION),vendor:d?g.getParameter(d.UNMASKED_VENDOR_WEBGL):null,
      renderer:d?g.getParameter(d.UNMASKED_RENDERER_WEBGL):null,
      maxTextureSize:g.getParameter(g.MAX_TEXTURE_SIZE),maxRenderbufferSize:g.getParameter(g.MAX_RENDERBUFFER_SIZE),
      shaderCompile:g.getShaderParameter(s,g.COMPILE_STATUS)&&g.getShaderParameter(f,g.COMPILE_STATUS),
      linked,readback:Array.from(bytes),drawVerified:linked&&bytes[0]>=62&&bytes[0]<=65&&bytes[1]>=126&&bytes[1]<=129&&bytes[2]>=190&&bytes[2]<=193&&bytes[3]===255,
      error:g.getError(),extensions:g.getSupportedExtensions()};
  }
  result.webgl2=gltest(gl);
  result.webgl1=!!document.createElement('canvas').getContext('webgl');
  result.audio={context:typeof AudioContext,offlineContext:typeof OfflineAudioContext,decode:false,offlineSine:false};
  try{
    const n=4800,sr=48000,buf=new ArrayBuffer(44+n*2),v=new DataView(buf);
    const put=(off,str)=>[...str].forEach((c,i)=>v.setUint8(off+i,c.charCodeAt(0)));
    put(0,'RIFF');v.setUint32(4,36+n*2,true);put(8,'WAVE');put(12,'fmt ');v.setUint32(16,16,true);
    v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);
    v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,n*2,true);
    for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.round(16383*Math.sin(2*Math.PI*440*i/sr)),true);
    const off=new OfflineAudioContext(1,n,sr);
    const decoded=await off.decodeAudioData(buf);
    result.audio.decode=decoded.length===n&&Math.abs(decoded.duration-.1)<1e-6;
    const osc=off.createOscillator();osc.frequency.value=440;osc.connect(off.destination);osc.start(0);
    const rendered=await off.startRendering();
    const data=rendered.getChannelData(0);result.audio.offlineSine=data.length===n&&Math.abs(data[10])>.1;
    result.audio.actualAudiblePlayback='not tested by headless offline context';
  }catch(e){result.audio.error=String(e)}
  result.indexedDB={api:typeof indexedDB,roundTrip:false};
  try{
    const db=await new Promise((r,j)=>{const q=indexedDB.open('muse-qa-probe',1);q.onupgradeneeded=()=>q.result.createObjectStore('x');q.onerror=()=>j(q.error);q.onsuccess=()=>r(q.result)});
    const blob=new Blob(['MuseCanvas-QA'],{type:'application/octet-stream'});
    await new Promise((r,j)=>{const t=db.transaction('x','readwrite');t.objectStore('x').put(blob,'blob');t.oncomplete=r;t.onerror=()=>j(t.error);t.onabort=()=>j(t.error)});
    const val=await new Promise((r,j)=>{const q=db.transaction('x').objectStore('x').get('blob');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
    result.indexedDB.roundTrip=val instanceof Blob&&await val.text()==='MuseCanvas-QA';db.close();indexedDB.deleteDatabase('muse-qa-probe');
  }catch(e){result.indexedDB.error=String(e)}
  result.encoding={videoEncoder:typeof VideoEncoder,audioEncoder:typeof AudioEncoder,
      imageDecoder:typeof ImageDecoder,videoFrame:typeof VideoFrame,offscreenCanvas:typeof OffscreenCanvas,
      worker:typeof Worker,mediaRecorder:typeof MediaRecorder};
  if(typeof MediaRecorder!=='undefined')for(const type of ['video/webm','video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4','audio/webm;codecs=opus'])
    result.encoding[type]=MediaRecorder.isTypeSupported(type);
  const can=document.createElement('canvas');can.width=16;can.height=16;const c2=can.getContext('2d');
  c2.fillStyle='#2590af';c2.fillRect(0,0,16,16);
  for(const type of ['image/png','image/jpeg','image/webp','image/gif']){
    const blob=await new Promise(r=>can.toBlob(r,type));result.encoding[type]={actualMime:blob?.type??null,byteLength:blob?.size??0};
  }
  result.encoding.note='API/support probes only; static canvas WebP does not prove animated WebP; actual encode/decode separately required';
  // Scheduling baseline with no complex scene. This is not a product FPS score.
  const times=[];await new Promise(resolve=>{const tick=t=>{times.push(t);if(times.length>=121)resolve();else requestAnimationFrame(tick)};requestAnimationFrame(tick)});
  const gaps=times.slice(1).map((v,i)=>v-times[i]);const sorted=[...gaps].sort((a,b)=>a-b);
  result.idleRaf={frameIntervals: gaps.length,meanMs:gaps.reduce((a,b)=>a+b,0)/gaps.length,
      p95Ms:sorted[Math.ceil(sorted.length*.95)-1],maxMs:sorted[sorted.length-1],
      intervalsGt33ms:gaps.filter(v=>v>33).length,rawIntervalsMs:gaps,
      caveat:'Idle scheduling only; no renderer workload or human monitor verification.'};
  return result;
}"""


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--output",required=True,type=pathlib.Path)
    p.add_argument("--executable",default=os.environ.get("CHROMIUM_PATH"))
    p.add_argument("--software-gl",action="store_true",help="Explicit SwiftShader test when hardware GPU unavailable")
    a=p.parse_args()
    result={"schema":"musecanvas.environment-probe/v1","python":platform.python_version(),
            "platform":platform.platform(),"cpuCount":os.cpu_count(),
            "executable":a.executable,"softwareGlRequested":a.software_gl}
    args=["--no-sandbox"]
    if a.software_gl: args += ["--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"]
    with tempfile.TemporaryDirectory(prefix="muse-qa-") as d:
        pathlib.Path(d,"index.html").write_text("<!doctype html><meta charset=utf-8><title>MuseCanvas independent probe</title><h1>Local browser capability probe</h1>",encoding="utf-8")
        server=ThreadingHTTPServer(("127.0.0.1",0),partial(QuietHandler,directory=d))
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        try:
            with sync_playwright() as p:
                kw={"headless":True,"args":args}
                if a.executable: kw["executable_path"]=a.executable
                browser=p.chromium.launch(**kw)
                result["browserVersion"]=browser.version
                c=browser.new_context(viewport={"width":1366,"height":768},device_scale_factor=1)
                page=c.new_page();page.set_default_timeout(20000)
                errors=[];nonloop=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                page.on("request",lambda r:nonloop.append(r.url) if not r.url.startswith(f"http://127.0.0.1:{server.server_port}/") else None)
                page.goto(f"http://127.0.0.1:{server.server_port}/")
                result.update(page.evaluate(SCRIPT))
                media=c.new_page();media.emulate_media(reduced_motion="reduce")
                media.goto(f"http://127.0.0.1:{server.server_port}/")
                result["reducedMotionEmulation"]=media.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
                result["pageErrors"]=errors;result["nonLoopbackRequests"]=nonloop
                c.close();browser.close()
                result["result"]="observed"
        except Exception as e:
            result["result"]="blocked";result["error"]=str(e)
        finally:
            server.shutdown();server.server_close();thread.join(timeout=1)
    a.output.parent.mkdir(parents=True,exist_ok=True)
    a.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    abbreviated={k:v for k,v in result.items() if k not in {"webgl2","idleRaf","encoding"}}
    for key in ("webgl2","idleRaf","encoding"):
        if key in result:abbreviated[key]={k:v for k,v in result[key].items() if k not in {"rawIntervalsMs","extensions"}}
    print(json.dumps(abbreviated,ensure_ascii=False,indent=2))
    return 0 if result["result"]=="observed" else 2

if __name__=="__main__": raise SystemExit(main())
