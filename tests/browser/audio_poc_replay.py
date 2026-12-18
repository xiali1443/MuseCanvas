#!/usr/bin/env python3
"""Independent audio PoC actual browser path. No private input or fake runtime samples."""
from __future__ import annotations
import argparse,functools,hashlib,http.server,json,pathlib,threading
from playwright.sync_api import sync_playwright,expect

p=argparse.ArgumentParser()
p.add_argument("--dist",required=True,type=pathlib.Path);p.add_argument("--fixtures",required=True,type=pathlib.Path)
p.add_argument("--output",required=True,type=pathlib.Path);p.add_argument("--chromium",default="/tmp/chromium")
a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
oracle=json.loads((a.fixtures/'oracle.json').read_text())
results={"scope":"independent actual audio PoC browser; device-audible output not assessed","checks":[],"distManifest":{str(f.relative_to(a.dist)):hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(a.dist.rglob('*')) if f.is_file()}}
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(a.dist.resolve())))
threading.Thread(target=server.serve_forever,daemon=True).start();base=f"http://127.0.0.1:{server.server_port}"
def record(name,detail):results['checks'].append(dict(name=name,passed=True,detail=detail))
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path=a.chromium,args=['--no-sandbox','--disable-dev-shm-usage'])
  ctx=browser.new_context(viewport={'width':1366,'height':768},accept_downloads=True)
  page=ctx.new_page();errors=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda r:requests.append(r.url) if not r.url.startswith((base+'/','blob:','data:')) else None)
  page.goto(base+'/experiments/audio/index.html')
  def snap():return page.evaluate('window.__museAudioProbe.snapshot()')
  def upload(name):
   page.locator('#file').set_input_files(str((a.fixtures/name).resolve()));expect(page.locator('#status')).to_have_attribute('data-state','ready',timeout=15000)
   return snap()
  for o in oracle['audio']:
   if o.get('expectedBpm') not in (60,90,120,150):continue
   s=upload(o['file']);got=float(page.locator('#bpm').inner_text())
   assert s['decoded']['duration']==o['durationSec'] and abs(got-o['expectedBpm'])/o['expectedBpm']<=.03
   assert s['analysis']['bpm']==got and s['analysis']['frameStride']==38 and s['analysis']['frames']>0
   record(o['file'],{"actual":got,"expected":o['expectedBpm'],"duration":s['decoded']['duration'],"confidence":s['analysis']['confidence'],"progressCount":len(s['progress'])})
  s=upload('silence.wav');assert page.locator('#bpm').inner_text()=='不确定' and s['analysis']['bpm'] is None and s['analysis']['confidence']==0
  feature=page.evaluate('window.__museAudioProbe.sample(1)');assert feature['energy']==0 and all(x==0 for x in feature['spectrum'])
  record("silence",dict(bpm=s['analysis']['bpm'],confidence=s['analysis']['confidence'],energy=feature['energy']))
  for band,freq in [('low',65),('mid',800),('high',6000)]:
   s=upload(f'tone-{band}-{freq}hz.wav')
   assert s['analysis']['balance'][band]>.8
   record("dominant-"+band,s['analysis']['balance'])
  s=upload('energy-step.wav')
  x=[page.evaluate('t=>window.__museAudioProbe.sample(t)',t)['energy'] for t in [1,3,5,6.8]]
  assert x[1]>x[0]*4 and x[1]>x[2]*3 and x[2]>x[3]
  record("energy-step",x)
  page.locator('#file').set_input_files(str((a.fixtures/'corrupt-audio.wav').resolve()))
  expect(page.locator('#status')).to_have_attribute('data-state','error',timeout=15000)
  assert page.locator('#error').inner_text() and page.locator('#play').is_disabled()
  record("corrupt retry state",page.locator('#error').inner_text())
  # The complete A→B→A input sequence is genuine native file input, no app
  # setter invocation. Results must bind latest fixture, not obsolete analysis.
  for choice in ('rhythm-60bpm.wav','rhythm-150bpm.wav','rhythm-90bpm.wav'):
   page.locator('#file').set_input_files(str((a.fixtures/choice).resolve()))
  expect(page.locator('#status')).to_have_attribute('data-state','ready',timeout=15000)
  got=snap();assert got['analysis']['bpm']==90
  record("rapid A/B/C latest input",{"bpm":got['analysis']['bpm']})
  # Native range, then play and pause actual Web Audio transport.
  page.locator('#seek').fill('5');page.wait_for_timeout(120);before=snap()['transport']
  assert abs(before['currentTime']-5)<.05
  page.locator('#play').click();page.wait_for_timeout(450);playing=snap()
  assert playing['transport']['state']=='playing' and playing['transport']['currentTime']>5.2
  page.locator('#pause').click();snapA=snap()['transport'];page.wait_for_timeout(350);snapB=snap()['transport']
  assert snapB['state']=='paused' and abs(snapA['currentTime']-snapB['currentTime'])<.02
  record("seek/play/pause",{"before":before,"playing":playing['transport'],"after":snapB})
  # Use audible media API state, no device output claims. Real loop.
  page.locator('#loop-end').fill('2.0');page.locator('#loop-end').press('Tab');page.locator('#loop-start').fill('1.25');page.locator('#loop-start').press('Tab')
  page.locator('#loop').check();page.locator('#seek').fill('1.8')
  page.locator('#play').click();page.wait_for_timeout(900)
  now=snap()['transport'];assert now['state']=='playing' and 1.25<=now['currentTime']<=2.05
  page.locator('#pause').click();record("loop actual clock",now)
  page.screenshot(path=str(a.output/'audio-ui.png'))
  assert not errors and not requests,(errors,requests)
  results.update(browser=browser.version,errors=errors,nonLoopbackRequests=requests,passed=True)
  ctx.close();browser.close()
except Exception as e:
 results.update(passed=False,error=repr(e));raise
finally:
 (a.output/'result.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+"\n")
 server.shutdown();server.server_close()
print("Independent audio actual UI",len(results['checks']),"PASS")
