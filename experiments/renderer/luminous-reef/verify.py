#!/usr/bin/env python3
"""Actual independent production scene plus production compositor. Not product
entrypoint or independent QA, no hardware FPS claim."""
import json,os,sys,time,subprocess,socket
from pathlib import Path
from playwright.sync_api import sync_playwright
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
def freeport():
 s=socket.socket();s.bind(('127.0.0.1',0));p=s.getsockname()[1];s.close();return p
def run():
 port=freeport()
 vite=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
 try:
  for _ in range(80):
   if vite.poll() is not None:raise RuntimeError(vite.stdout.read())
   try:
    with socket.create_connection(('127.0.0.1',port),timeout=.3): break
   except OSError:time.sleep(.15)
  url=f'http://127.0.0.1:{port}/experiments/renderer/luminous-reef/index.html'
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ.get('MUSE_CHROMIUM','/tmp/chromium'),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
   pg=browser.new_page(viewport={'width':1280,'height':720},device_scale_factor=1)
   errors=[];requests=[]
   pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.on('console',lambda e:errors.append(e.text) if e.type=='error' else None)
   pg.on('request',lambda r: requests.append(r.url) if not r.url.startswith(f'http://127.0.0.1:{port}/') and not r.url.startswith('blob:') else None)
   pg.goto(url);pg.wait_for_selector('body[data-ready=true]',timeout=60000)
   results={}
   def draw(key,options={},capture=False):
    a=pg.evaluate('options => window.reefProbe.draw(options)',options)
    assert a['glError']==0,(key,a)
    if capture:pg.locator('#canvas').screenshot(path=str(HERE/f'{key}.png'))
    results[key]=a;return a
   a=draw('landscape',{'t':3.1},True);b=draw('later',{'t':9.4},True)
   assert a['hash']!=b['hash'];assert draw('seek-return',{'t':3.1})['hash']==a['hash']
   assert a['details']['details']['fishCount']==12
   assert draw('loud',{'t':3.1,'intensity':1})['hash']!=a['hash']
   g0=draw('audio-gate-quiet',{'t':3.1,'params':{'audioResponse':0}})
   assert draw('audio-gate-loud',{'t':3.1,'intensity':1,'params':{'audioResponse':0}})['hash']==g0['hash']
   reduced=draw('reduced',{'t':3.1,'motion':'reduced'})
   assert draw('reduced-later',{'t':14.1,'motion':'reduced','intensity':1})['hash']==reduced['hash']
   for k,v in [('mantaWingFlex',0),('mantaGlideSpeed',0),('jellyPulse',0),('jellyDrift',0),('fishSchoolDensity',0),('lightStrength',0),('creatureGlow',0),('planktonDensity',0),('reefSway',0),('waterColor','#B1A983')]:
    got=draw('param-'+k,{'t':3.1,'params':{k:v}})
    assert got['hash']!=a['hash'],k
   assert results['param-fishSchoolDensity']['details']['details']['fishCount']==0
   assert results['param-planktonDensity']['details']['details']['planktonCount']==0
   quality=draw('low-quality',{'t':3.1,'quality':'low'})
   assert quality['details']['details']['reefStrands']<a['details']['details']['reefStrands']
   assert quality['details']['details']['planktonCount']<a['details']['details']['planktonCount']
   pg.set_viewport_size({'width':390,'height':844})
   draw('portrait',{'width':390,'height':844,'t':3.1},True)
   pg.set_viewport_size({'width':720,'height':720})
   draw('square',{'width':720,'height':720,'t':3.1},True)
   assert not errors,errors
   assert not requests,requests
   pg.evaluate('window.reefProbe.dispose()')
   browser.close()
   (HERE/'verification.json').write_text(json.dumps({'status':'PASS','browser':'actual Chromium via SwiftShader; software GPU','cases':results,'pageConsoleErrors':errors,'externalRequests':requests},indent=2))
   print('PASS',len(results),'draws; 0 GL/page/console errors, 0 external requests')
 finally:
  vite.terminate()
  try:vite.wait(timeout=8)
  except subprocess.TimeoutExpired:vite.kill();vite.wait()
if __name__=='__main__':run()
