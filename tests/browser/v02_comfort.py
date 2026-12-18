#!/usr/bin/env python3
"""Actual user-entry rendered frame capture for v0.2 comfort/low-motion."""
from __future__ import annotations
import argparse
from pathlib import Path
import functools
import http.server
import json
import math
import subprocess
import sys
import threading
import traceback
from playwright.sync_api import sync_playwright,expect
from browser_evidence import Capture, freeze_manifest, compare, capture_canvas

p=argparse.ArgumentParser()
p.add_argument('--dist',required=True,type=Path);p.add_argument('--fixtures',required=True,type=Path)
p.add_argument('--output',required=True,type=Path);p.add_argument('--chromium',default='/tmp/chromium')
a=p.parse_args();a.dist=a.dist.resolve();a.fixtures=a.fixtures.resolve();a.output=a.output.resolve()
a.output.mkdir(parents=True,exist_ok=True)
result={"scope":"actual browser delivered frame comparison, not physical monitor/photo-sensitivity certification","distManifest":freeze_manifest(a.dist),"captures":[],"checks":[]}
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=str(a.dist)))
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}/"

def ready(page):
 expect(page.locator(".live-canvas-host")).to_have_attribute("data-render-ready","true",timeout=45000)
 page.wait_for_timeout(100)

def seek(page,t):
 page.get_by_test_id("timeline-seek").fill(format(t,'g'))
 page.wait_for_timeout(120)

def do_capture(ctx,page,name,action,guard=True):
 folder=a.output/name;box=page.get_by_test_id("live-canvas").bounding_box()
 x=math.ceil(box['x']);y=math.ceil(box['y'])
 w=math.floor(box['x']+box['width'])-x;h=math.floor(box['y']+box['height'])-y
 assert x>=0 and y>=0 and w>100 and h>100 and x+w<=1366 and y+h<=768
 with Capture(ctx,page,folder,format="jpeg") as capture:
  page.wait_for_timeout(220);action();page.wait_for_timeout(200)
 meta=json.loads((folder/"capture.json").read_text())
 if not meta["timestampValid"] or meta["error"] or meta["frameCount"]<5:
  row={"name":name,"status":"INCONCLUSIVE capture delivery","capture":meta,"guardApplied":guard}
  result["captures"].append(row);print(json.dumps(row,ensure_ascii=False),flush=True)
  return
 after=page.get_by_test_id("live-canvas").bounding_box()
 drift=max(abs(box[k]-after[k]) for k in ('x','y','width','height'))
 cmd=[sys.executable,str(Path(__file__).parents[1]/"performance"/"luminance_probe.py"),"--frames",str(folder),"--timestamps",str(folder/"timestamps.json"),"--roi",f"canvas:{x},{y},{w},{h}","--output",str(folder/"luminance.json")]
 if guard:cmd+=["--expect-no-large-jumps","full","--expect-no-large-jumps","canvas"]
 proc=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=90)
 (folder/"probe.log").write_text(proc.stdout)
 j=json.loads((folder/"luminance.json").read_text())
 stats={name:{k:v for k,v in vals.items() if k not in ('worstAdjacentFrames','largeJumps')} for name,vals in j['statistics'].items()}
 row={"name":name,"actualFrames":meta["frameCount"],"durationMs":j["durationMs"],"roi":[x,y,w,h],"layoutDriftCssPx":drift,"stats":stats,"guardApplied":guard,"gatesFailed":j["gatesFailed"],"returnCode":proc.returncode,"status":"observed","frameFormat":"jpeg quality88"}
 result['captures'].append(row);print(json.dumps(row,ensure_ascii=False),flush=True)
 assert drift<=1 and (not guard or proc.returncode==0),row

try:
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,executable_path=a.chromium,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
  result['browser']=b.version;ctx=b.new_context(viewport={'width':1366,'height':768},device_scale_factor=1)
  page=ctx.new_page();errs=[];remote=[]
  page.on('pageerror',lambda e:errs.append(str(e)));page.on('request',lambda r:remote.append(r.url) if not r.url.startswith((origin,'blob:','data:')) else None)
  page.goto(origin);page.get_by_test_id('start-creation').click()
  page.get_by_test_id('image-upload').set_input_files(str(a.fixtures/'orientation-alpha.png'));expect(page.locator('.material-photo')).to_be_visible()
  page.get_by_test_id('audio-upload').set_input_files(str(a.fixtures/'energy-step.wav'));expect(page.get_by_test_id('analysis-result')).to_contain_text('已完成',timeout=30000)
  page.get_by_test_id('enter-editor').click();ready(page)
  for fx in ('rain','fireflies','dynamic-light'):
   page.get_by_test_id('effects-tab').click();page.get_by_test_id('add-'+fx).click();page.wait_for_timeout(100)
  seek(page,1.4)
  def step_play():
   page.get_by_test_id('play-pause').click();page.wait_for_timeout(3800)
   page.get_by_test_id('play-pause').click()
  do_capture(ctx,page,'image-three-effects-real-energy-step',step_play)
  # Explicit editing toggles change authored artwork by user request; still
  # measure actual adjacent transitions but do not conflate them with playback.
  # Product should avoid high-frequency uncontrolled full-screen cycles.
  light=page.locator('.layer-select[aria-pressed=true]').get_attribute('data-testid').removeprefix('layer-')
  # Paused actions produce just discrete changed frames. Use independent
  # screenshots of three actual committed states, not a second screencast
  # session on the same paused page (which may deliver no frames).
  manual=a.output/'manual-dynamic-light-default-hide-show'
  manual.mkdir(exist_ok=True)
  box=page.get_by_test_id('live-canvas').bounding_box()
  x=math.ceil(box['x']);y=math.ceil(box['y']);w=math.floor(box['x']+box['width'])-x;h=math.floor(box['y']+box['height'])-y
  timestamps={}
  for idx in range(3):
   if idx:
    page.get_by_test_id('visibility-'+light).click();page.wait_for_timeout(250)
   name=f'frame-{idx:06d}.png';page.screenshot(path=str(manual/name))
   timestamps[name]=page.evaluate('performance.now()')
  (manual/'timestamps.json').write_text(json.dumps(timestamps))
  mproc=subprocess.run([sys.executable,str(Path(__file__).parents[1]/"performance"/"luminance_probe.py"),"--frames",str(manual),"--timestamps",str(manual/"timestamps.json"),"--roi",f"canvas:{x},{y},{w},{h}","--output",str(manual/"luminance.json")],capture_output=True,text=True,timeout=60)
  (manual/'probe.log').write_text(mproc.stdout+'\n'+mproc.stderr)
  j=json.loads((manual/'luminance.json').read_text())
  stats={name:{k:v for k,v in vals.items() if k not in ('worstAdjacentFrames','largeJumps')} for name,vals in j['statistics'].items()}
  row={"name":"manual-dynamic-light-default-hide-show","status":"three actual visible states only (not continuous)","stats":stats,"guardApplied":False}
  result["captures"].append(row);print(json.dumps(row,ensure_ascii=False),flush=True)
  # Fresh page per continuous CDP sequence; avoid restart issues.
  page.close()
  page=ctx.new_page();page.on('pageerror',lambda e:errs.append(str(e)));page.on('request',lambda r:remote.append(r.url) if not r.url.startswith((origin,'blob:','data:')) else None)
  page.goto(origin);page.get_by_test_id('start-example').click()
  expect(page.get_by_test_id('editor')).to_be_visible(timeout=45000);ready(page)
  def rapid_seek():
   for t in (2,18,1,24,8,3):
    page.get_by_test_id('timeline-seek').fill(str(t));page.wait_for_timeout(150)
  do_capture(ctx,page,'whale-rapid-seek-normal-motion',rapid_seek)
  # Respect explicit reduced motion. Project has no keyframes; rendered static
  # environmental and whale geometry should hold independent of audio/time.
  page.get_by_test_id('reduce-motion').check();page.wait_for_timeout(150)
  seek(page,1.4);capture_canvas(page,'[data-testid=live-canvas]',a.output/'reduced-t1.png')
  seek(page,8.3);capture_canvas(page,'[data-testid=live-canvas]',a.output/'reduced-t8.png')
  d=compare(a.output/'reduced-t1.png',a.output/'reduced-t8.png');assert d["MAEByte"]<.05,d
  result['checks'].append({"name":"reduced-motion stationary fixed-time replay", "actual":d})
  page.get_by_test_id('reduce-motion').uncheck();page.wait_for_timeout(150);capture_canvas(page,'[data-testid=live-canvas]',a.output/'normal-t8.png')
  d=compare(a.output/'reduced-t8.png',a.output/'normal-t8.png');assert not d['exact']
  result['checks'].append({"name":"normal versus reduced actual output", "actual":d})
  result['errors']=errs;result['remote']=remote;assert not errs and not remote,(errs,remote)
  result['allContinuousCaptureObserved']=all(r.get('status')=='observed' for r in result['captures'] if r.get('guardApplied'));result['pass']=result['allContinuousCaptureObserved'];ctx.close();b.close()
except Exception as e:
 result.update({"pass":False,"error":repr(e),"trace":traceback.format_exc()})
 raise
finally:
 (a.output/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
 server.shutdown();server.server_close()
