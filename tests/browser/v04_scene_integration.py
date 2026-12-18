#!/usr/bin/env python3
"""Developer integration proof for real activated scenes through production UI.
Run only against frozen built dist; independent stage QA is separate.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from PIL import Image
import argparse,base64,functools,http.server,threading,hashlib,json,io
import numpy as np
p=argparse.ArgumentParser()
p.add_argument('--dist',type=Path,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--chromium',default='/tmp/chromium')
a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(a.dist.resolve())))
threading.Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
ids=['luminous-reef','afterglow-highway','bloom-within']
results=[]
def tid(page,id):return page.get_by_test_id(id)
def ready(page):
 expect(page.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=45000)
 page.wait_for_timeout(140)
def capture(page,name):
 raw=base64.b64decode(tid(page,'live-canvas').evaluate("c=>c.toDataURL('image/png')").split(',')[1])
 (a.output/f'{name}.png').write_bytes(raw)
 return np.array(Image.open(io.BytesIO(raw)).convert('RGB')).astype('float32')
def delta(a,b):
 assert a.shape==b.shape
 return float(np.mean(np.abs(a-b))),float(np.mean(np.any(a!=b,axis=2)))
def seek(page,t):
 tid(page,'timeline-seek').fill(str(t));page.wait_for_timeout(150)
def check(page,scene):
 expect(tid(page,'switch-scene')).to_have_value(scene);ready(page)
 expect(tid(page,'live-canvas')).to_have_attribute('data-art-status','approved')
 seek(page,2);f1=capture(page,f'{scene}-16x9-t2');seek(page,6);f2=capture(page,f'{scene}-16x9-t6');seek(page,2);f3=capture(page,f'{scene}-16x9-revisit')
 motion=delta(f1,f2);repeat=delta(f1,f3);assert motion[1]>.002 and repeat[0]<.05,(scene,motion,repeat)
 page.screenshot(path=str(a.output/f'{scene}-editor.png'))
 tid(page,'reduce-motion').check();seek(page,3);r1=capture(page,f'{scene}-reduced-t3');seek(page,7);r2=capture(page,f'{scene}-reduced-t7');reduced=delta(r1,r2);assert reduced[0]<.05,(scene,reduced,motion)
 tid(page,'reduce-motion').uncheck()
 for i,ratio in [('2','9x16'),('1','1x1'),('3','4x5')]:
  tid(page,'canvas-ratio').select_option(i);page.wait_for_timeout(220);ready(page)
  frame=capture(page,f'{scene}-{ratio}')
  assert np.max(frame)-np.min(frame)>30
 tid(page,'canvas-ratio').select_option('0');ready(page)
 tid(page,'export-open').click();tid(page,'export-format-png').click()
 with page.expect_download(timeout=90000) as event:tid(page,'download-artwork').click()
 out=a.output/f'{scene}-export.png';event.value.save_as(str(out))
 with Image.open(out) as im:im.load();assert im.size==(1920,1080)
 page.get_by_role('button',name='关闭导出',exact=True).click()
 results.append({'scene':scene,'motionMAE':motion[0],'motionChangedFraction':motion[1],'revisitMAE':repeat[0],'reducedMAE':reduced[0],'actualPNGBytes':out.stat().st_size})
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
 ctx=browser.new_context(viewport={'width':1440,'height':900},accept_downloads=True)
 page=ctx.new_page();errors=[];external=[]
 page.on('pageerror',lambda error:errors.append(str(error)))
 page.on('request',lambda req:external.append(req.url) if not req.url.startswith((url,'blob:','data:')) else None)
 try:
  page.goto(url);ready(page)
  for id in ids:expect(tid(page,'template-'+id)).to_be_visible()
  for id in ['two-moons','starry-reverie','vinyl-memories','digital-echo','shattered-orbit']:assert tid(page,'template-'+id).count()==0
  tid(page,'start-creation').click();expect(tid(page,'draft-template')).to_have_value('luminous-reef')
  tid(page,'enter-editor').click();expect(tid(page,'editor')).to_be_visible();ready(page)
  for id in ids:
   if id!='luminous-reef':tid(page,'switch-scene').select_option(id);ready(page)
   check(page,id)
  # Actual switch, history and legacy return.
  tid(page,'switch-scene').select_option('deep-sea');ready(page)
  expect(tid(page,'live-canvas')).to_have_attribute('data-art-status','provisional')
  tid(page,'undo').click();ready(page);expect(tid(page,'switch-scene')).to_have_value('bloom-within')
  tid(page,'redo').click();ready(page);expect(tid(page,'switch-scene')).to_have_value('deep-sea')
  results.append({'legacyUndoRedo':True})
  assert not errors and not external,(errors,external)
 finally:
  (a.output/'summary.json').write_text(json.dumps({'results':results,'errors':errors,'external':external,'dist':{f.relative_to(a.dist).as_posix():hashlib.sha256(f.read_bytes()).hexdigest() for f in a.dist.rglob('*') if f.is_file()}},ensure_ascii=False,indent=2))
  ctx.close();browser.close();server.shutdown()
