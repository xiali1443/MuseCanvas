#!/usr/bin/env python3
"""Targeted developer regression for v0.4 C2 small-preview plankton threshold.
Actual new scene and production compositor; independent product QA reruns separately."""
import base64,json,os,socket,subprocess,time
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
EVIDENCE=HERE/'v04-c3-plankton'
EVIDENCE.mkdir(exist_ok=True)
def run():
 s=socket.socket();s.bind(('127.0.0.1',0));port=s.getsockname()[1];s.close()
 vite=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
 try:
  for _ in range(80):
   if vite.poll() is not None:raise RuntimeError(vite.stdout.read())
   try:
    with socket.create_connection(('127.0.0.1',port),timeout=.3):break
   except OSError:time.sleep(.10)
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ.get('MUSE_CHROMIUM','/tmp/chromium'),headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
   pg=browser.new_page(viewport={'width':1280,'height':720},device_scale_factor=1)
   errors=[];requests=[]
   pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.on('console',lambda e:errors.append(e.text) if e.type=='error' else None)
   pg.on('request',lambda r:requests.append(r.url) if not r.url.startswith(f'http://127.0.0.1:{port}/') and not r.url.startswith('blob:') else None)
   pg.goto(f'http://127.0.0.1:{port}/experiments/renderer/luminous-reef/index.html')
   pg.wait_for_selector('body[data-ready=true]',timeout=60000)
   default=pg.evaluate("()=>window.reefProbe.draw({width:1280,height:720,t:3.1,seed:42,quality:'balanced'})")
   assert default['glError']==0 and default['hash']=='27d644c',default
   assert default['details']['details']['planktonCount']==16,default
   # Match C2 independent whole-product canvas/time/seed/quality as closely
   # as isolated renderer permits; no UI capture or independent acceptance claim.
   rows=[]
   for t in [3.1,6.2]:
    out=[]
    for density in [0,1]:
     opts={'width':581,'height':327,'t':t,'seed':0x631a,'quality':'balanced','intensity':0,'params':{'planktonDensity':density}}
     a=pg.evaluate('o=>window.reefProbe.draw(o)',opts)
     assert a['glError']==0 and a['details']['details']['planktonCount']==(128 if density else 0),a
     png=pg.evaluate("()=>document.querySelector('canvas').toDataURL('image/png')")
     f=EVIDENCE/f't{t}-density-{density}.png';f.write_bytes(base64.b64decode(png.split(',',1)[1]))
     im=np.asarray(Image.open(f).convert('RGB'),dtype=np.int16);assert im.shape==(327,581,3),im.shape
     out.append(im)
    d=np.abs(out[1]-out[0]);row={'timeSec':t,'MAEByte':float(d.mean()),'changedGt2':float(np.any(d>2,axis=2).mean()),'pixelsGt2':int(np.any(d>2,axis=2).sum()),'totalPixels':int(d.shape[0]*d.shape[1]),'maxDelta':int(d.max())}
    rows.append(row)
    assert row['MAEByte']>.005 and row['changedGt2']>.0005,row
   assert not errors and not requests,(errors,requests)
   pg.evaluate('window.reefProbe.dispose()');browser.close()
   (EVIDENCE/'verification.json').write_text(json.dumps({'status':'PASS','scope':'isolated real scene + production compositor; not product QA','defaultHash':default['hash'],'defaultPlanktonCount':16,'maxPlanktonCount':128,'viewport':[581,327],'seed':0x631a,'threshold':{'MAEByte':.005,'changedGt2':.0005},'cases':rows,'errors':errors,'externalRequests':requests},indent=2))
   print(json.dumps(rows))
 finally:
  vite.terminate()
  try:vite.wait(timeout=8)
  except subprocess.TimeoutExpired:vite.kill();vite.wait()
if __name__=='__main__':run()
