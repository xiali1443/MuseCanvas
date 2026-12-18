#!/usr/bin/env python3
"""Short developer actual UI smoke; separate independent 52-instruction QA exists."""
import argparse,base64,functools,http.server,threading,io,json,hashlib
from pathlib import Path
from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright,expect
p=argparse.ArgumentParser();p.add_argument('--dist',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--chromium',default='/tmp/chromium');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(a.dist.resolve())));threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_port}'
def tid(p,id):return p.get_by_test_id(id)
def ready(p,scope=None):
 host=(scope or p).locator('.live-canvas-host');expect(host).to_have_attribute('data-render-ready','true',timeout=45000);p.wait_for_timeout(130)
def capture(p,scope,name):
 raw=base64.b64decode(scope.get_by_test_id('live-canvas').evaluate("c=>c.toDataURL('image/png')").split(',')[1]);(a.out/f'{name}.png').write_bytes(raw)
 return np.array(Image.open(io.BytesIO(raw)).convert('RGB')).astype(float)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=a.chromium,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
 c=b.new_context(viewport={'width':1440,'height':900});page=c.new_page();errors=[];external=[]
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None);page.on('request',lambda r:external.append(r.url) if not r.url.startswith((url,'blob:','data:')) else None)
 try:
  page.goto(url);tid(page,'start-creation').click();tid(page,'enter-editor').click();expect(tid(page,'editor')).to_be_visible();ready(page)
  tid(page,'timeline-seek').fill('3');page.wait_for_timeout(150)
  original=capture(page,page,'original')
  tid(page,'assistant-open').click();dlg=tid(page,'assistant-dialog');expect(dlg).to_be_visible()
  tid(page,'assistant-prompt').fill('添加细雨和萤火虫');tid(page,'assistant-plan').click()
  after=tid(page,'assistant-canvas-after');ready(page,after);frame_a=capture(page,after,'preview-after');expect(tid(page,'assistant-apply')).to_be_enabled()
  tid(page,'assistant-before').click();before=tid(page,'assistant-canvas-before');ready(page,before);frame_b=capture(page,before,'preview-before')
  assert frame_a.shape==frame_b.shape and np.mean(abs(frame_a-frame_b))>.01
  tid(page,'assistant-after').click();ready(page,tid(page,'assistant-canvas-after'));page.screenshot(path=str(a.out/'assistant-preview.png'));tid(page,'assistant-apply').click();expect(dlg).to_have_count(0)
  ready(page);applied=capture(page,page,'applied');assert np.mean(abs(original-applied))>.01
  tid(page,'undo').click();ready(page);restored=capture(page,page,'undone');assert np.mean(abs(original-restored))<.05
  tid(page,'assistant-open').click();tid(page,'assistant-prompt').fill('添加雨滴，删除雨滴');tid(page,'assistant-plan').click();expect(tid(page,'assistant-partial-apply')).to_be_disabled()
  page.get_by_role('button',name='关闭创作辅助').click();expect(dlg).to_have_count(0)
  ready(page);same=capture(page,page,'invalid-unchanged');assert np.mean(abs(original-same))<.05
  assert not errors and not external,(errors,external)
  (a.out/'result.json').write_text(json.dumps({'actualPreviewChangedMAE':float(np.mean(abs(frame_a-frame_b))), 'actualAppliedMAE':float(np.mean(abs(original-applied))), 'undoMAE':float(np.mean(abs(original-restored))), 'invalidUnchangedMAE':float(np.mean(abs(original-same))), 'errors':errors,'external':external},indent=2))
 finally:c.close();b.close();srv.shutdown()
