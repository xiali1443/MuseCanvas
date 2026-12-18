#!/usr/bin/env python3
"""Developer integration smoke for v0.5. Independent release QA is separate."""
import argparse,base64,functools,http.server,threading,io,json,hashlib
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
from playwright.sync_api import sync_playwright,expect
p=argparse.ArgumentParser();p.add_argument('--dist',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--chromium',default='/tmp/chromium');a=p.parse_args()
a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(a.dist.resolve())))
threading.Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
ids=['luminous-reef','afterglow-highway','bloom-within','two-moons','starry-reverie','vinyl-memories']
effects=['rain','snow','fireflies','petals','bokeh','grain','ripple','stars','spectrum','edge-glow','dynamic-light','meteors','fog','aurora','dust']
results=[]
def tid(page,id):return page.get_by_test_id(id)
def ready(page):
 expect(page.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=45000);page.wait_for_timeout(140)
def seek(page,t):tid(page,'timeline-seek').fill(str(t));page.wait_for_timeout(140)
def capture(page,name):
 data=base64.b64decode(tid(page,'live-canvas').evaluate("c=>c.toDataURL('image/png')").split(',')[1]);(a.out/(name+'.png')).write_bytes(data)
 return np.array(Image.open(io.BytesIO(data)).convert('RGB')).astype(float)
def delta(x,y):
 assert x.shape==y.shape
 return float(np.mean(abs(x-y))),float(np.mean(np.any(x!=y,axis=2)))
# Local synthetic figure with obvious edges and cover layout.
fixture=a.out/'synthetic-cover.png';im=Image.new('RGB',(720,720),'#33496A')
d=ImageDraw.Draw(im);d.ellipse((65,65,655,655),fill='#DC9677');d.rectangle((260,240,460,480),fill='#A0E1E1');d.polygon([(0,720),(360,370),(720,720)],fill='#102B41');im.save(fixture)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
 c=b.new_context(viewport={'width':1440,'height':900},accept_downloads=True)
 page=c.new_page();errors=[];external=[]
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
 page.on('request',lambda r:external.append(r.url) if not r.url.startswith((url,'blob:','data:')) else None)
 try:
  page.goto(url);ready(page)
  for i in ids:expect(tid(page,'template-'+i)).to_be_visible()
  for i in ['shattered-orbit','digital-echo']:assert tid(page,'template-'+i).count()==0
  # Start the actual generated example; sound features are not fake.
  tid(page,'start-example').click();expect(tid(page,'editor')).to_be_visible(timeout=60000);ready(page)
  for id in ids[3:]:
   tid(page,'switch-scene').select_option(id);ready(page);expect(tid(page,'live-canvas')).to_have_attribute('data-art-status','approved')
   seek(page,1);f1=capture(page,id+'-1');seek(page,9);f2=capture(page,id+'-9');seek(page,1);f3=capture(page,id+'-revisit')
   move=delta(f1,f2);repeat=delta(f1,f3);assert move[1]>.0005 and repeat[0]<.05,(id,move,repeat)
   page.screenshot(path=str(a.out/(id+'-editor.png')))
   results.append({'scene':id,'motion':move,'repeat':repeat})
  base=capture(page,'vinyl-default');tid(page,'scene-cover-input').set_input_files(str(fixture));expect(tid(page,'clear-scene-cover')).to_be_visible(timeout=20000);ready(page)
  cover=capture(page,'vinyl-cover');assert delta(base,cover)[0]>.4
  tid(page,'clear-scene-cover').click();expect(tid(page,'clear-scene-cover')).to_have_count(0);ready(page);cleared=capture(page,'vinyl-cleared');assert delta(base,cleared)[0]<.05
  results.append({'coverActual':True})
  # Real effect layers each created through product UI, changed strength and range;
  # keep one at a time then undo/user delete for clean comparison.
  for effect in effects:
   tid(page,'effects-tab').click();tid(page,'add-'+effect).click();ready(page)
   field=tid(page,'param-strength');expect(field).to_be_visible()
   times=[.5,2,5,8] if effect=='meteors' else [3]
   deltas=[]
   for t in times:
    seek(page,t);field.fill('0');page.wait_for_timeout(130);zero=capture(page,effect+'-zero-'+str(t))
    field.fill('1');page.wait_for_timeout(130);full=capture(page,effect+'-full-'+str(t))
    deltas.append(delta(zero,full))
   changed=max(deltas,key=lambda pair:pair[1]);assert changed[1]>.0001,(effect,deltas)
   # UI removes the current actual effect layer, not the canvas or scene.
   tid(page,'remove-layer').click();ready(page)
   results.append({'effect':effect,'actualStrengthPixelChange':changed})
  # Audio mapping and multiple layers through real controls.
  tid(page,'effects-tab').click();tid(page,'add-rain').click();ready(page)
  page.get_by_text('自定义参数映射',exact=True).click();tid(page,'mapping-param').select_option('strength');tid(page,'apply-audio-mapping').click()
  expect(page.locator('.mapping-row')).to_have_count(1)
  tid(page,'effects-tab').click();tid(page,'add-fireflies').click();ready(page)
  seek(page,3);normal=capture(page,'stacked-normal');tid(page,'layer-blend').select_option('multiply');page.wait_for_timeout(180);mult=capture(page,'stacked-multiply');assert delta(normal,mult)[1]>.0001
  tid(page,'layer-blend').select_option('screen');page.wait_for_timeout(180);screen=capture(page,'stacked-screen');assert delta(mult,screen)[1]>.0001
  page.screenshot(path=str(a.out/'stacked-editor.png'));results.append({'mappingAndStacking':True,'blendChange':delta(mult,screen)})
  assert not errors and not external,(errors,external)
 finally:
  files={f.relative_to(a.dist).as_posix():hashlib.sha256(f.read_bytes()).hexdigest() for f in a.dist.rglob('*') if f.is_file()}
  (a.out/'summary.json').write_text(json.dumps({'results':results,'pageErrors':errors,'externalRequests':external,'dist':files},ensure_ascii=False,indent=2))
  c.close();b.close();server.shutdown()
