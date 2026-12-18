#!/usr/bin/env python3
"""Targeted v0.5 C3 starTwinkle small-preview sparse threshold regression.
Actual production scene module with production compositor; not product QA."""
import base64,json,os,socket,subprocess,time,math
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
EVIDENCE=HERE/'v05-c4-star-twinkle'
EVIDENCE.mkdir(exist_ok=True)
def metrics(a,b):
 d=np.abs(b-a);return {'MAEByte':float(d.mean()),'changedGt2':float(np.any(d>2,axis=2).mean()),'pixelsGt2':int(np.any(d>2,axis=2).sum()),'totalPixels':int(d.shape[0]*d.shape[1]),'maxDelta':int(d.max())}
def sparse(a,b):
 d=np.abs(a-b);points=set(map(tuple,np.argwhere(np.any(d>2,axis=2))));count=len(points);sizes=[]
 while points:
  q=[points.pop()];n=0
  while q:
   y,x=q.pop();n+=1
   for dy in (-1,0,1):
    for dx in (-1,0,1):
     p=(y+dy,x+dx)
     if p in points:points.remove(p);q.append(p)
  sizes.append(n)
 return {'changedPixelCountGt2':count,'peakDelta':int(d.max()),'components':len(sizes),'largestComponent':max(sizes,default=0)}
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
   pg.goto(f'http://127.0.0.1:{port}/experiments/renderer/two-moons/index.html')
   pg.wait_for_selector('body[data-ready=true]',timeout=60000)
   rows=[];default=None
   try:
    default=pg.evaluate("()=>window.moonProbe.draw({width:1280,height:720,t:3.7,seed:184,quality:'balanced'})")
    assert default['glError']==0 and default['hash']=='b7d57ba7',(default,errors)
    # Match C3 independent product canvas/time/seed/quality. Only an
    # isolated developer test here; independent product QA reruns separately.
    for t in [3.1,6.2]:
     out=[];stats=[]
     for twinkle in [0,1]:
      opts={'width':581,'height':327,'t':t,'seed':0x631a,'quality':'balanced','intensity':0,'params':{'starTwinkle':twinkle}}
      a=pg.evaluate('o=>window.moonProbe.draw(o)',opts);stats.append(a['details'])
      assert a['glError']==0,(a,errors)
      png=pg.evaluate("()=>document.querySelector('canvas').toDataURL('image/png')")
      f=EVIDENCE/f't{t}-twinkle-{twinkle}.png';f.write_bytes(base64.b64decode(png.split(',',1)[1]))
      im=np.asarray(Image.open(f).convert('RGB'),dtype=np.int16);assert im.shape==(327,581,3),im.shape
      out.append(im)
     assert stats[0]==stats[1],'moon layout and actual dynamic star geometry must not change with twinkle-only control'
     row={'timeSec':t,'full':metrics(*out),'sparse':sparse(*out),'moonAndStarGeometryUnchanged':True}
     rows.append(row)
     sp=row['sparse']
     assert sp['changedPixelCountGt2']>=12 and sp['peakDelta']>=15 and (sp['components']>=3 or sp['largestComponent']>=10),row
    low1=pg.evaluate("()=>window.moonProbe.draw({width:581,height:327,t:3.1,seed:0x631a,motion:'reduced',params:{galaxyDrift:1}})")
    low2=pg.evaluate("()=>window.moonProbe.draw({width:581,height:327,t:6.2,seed:0x631a,motion:'reduced',intensity:1,params:{galaxyDrift:1}})")
    assert low1['glError']==0 and low2['glError']==0 and low1['hash']==low2['hash'],(low1,low2,errors)
    assert not errors and not requests,(errors,requests)
    (EVIDENCE/'verification.json').write_text(json.dumps({'status':'PASS','scope':'isolated real scene+production compositor, not product QA','defaultHash':default['hash'],'reducedHighTwinkleHash':low1['hash'],'viewport':[581,327],'seed':0x631a,'sparseThreshold':{'changedPixelCountGt2':12,'peakDelta':15,'components':3,'orLargestComponent':10},'cases':rows,'errors':errors,'externalRequests':requests},indent=2))
    print(json.dumps(rows));print('Default exact',default['hash'],'reduced exact',low1['hash'])
   except BaseException as error:
    (EVIDENCE/'failure.json').write_text(json.dumps({'status':'FAIL','error':str(error),'default':default,'cases':rows,'errors':errors,'externalRequests':requests},indent=2))
    raise
   finally:
    pg.evaluate('window.moonProbe.dispose()');browser.close()
 finally:
  vite.terminate()
  try:vite.wait(timeout=8)
  except subprocess.TimeoutExpired:vite.kill();vite.wait()
if __name__=='__main__':run()
