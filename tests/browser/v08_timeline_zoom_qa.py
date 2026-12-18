#!/usr/bin/env python3
"""Actual frozen product timeline zoom probe; run only after v0.8 integration."""
from pathlib import Path
import argparse,functools,threading,http.server,json,hashlib,math,wave,sys
from array import array
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlparse
from browser_evidence import freeze_manifest
p=argparse.ArgumentParser();p.add_argument('--dist',required=True,type=Path);p.add_argument('--out',required=True,type=Path);p.add_argument('--chromium',default='/tmp/chromium');p.add_argument('--expected-js-sha256',required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
main=next(a.dist.glob('assets/index-*.js'));assert hashlib.sha256(main.read_bytes()).hexdigest()==a.expected_js_sha256
frozen=freeze_manifest(a.dist.resolve())
class Q(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=str(a.dist.resolve())))
threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_port}'
results=[];errors=[];external=[]
def gate(route):
 req=route.request;u=urlparse(req.url)
 if u.scheme in ("data","blob","about") or (f"{u.scheme}://{u.netloc}"==url and req.method in ("GET","HEAD")):return route.continue_()
 external.append(req.url);return route.abort("blockedbyclient")
def observe(context,page):
 context.route("**/*",gate);page.on("pageerror",lambda e:errors.append(str(e)))
 page.on("console",lambda m:errors.append(m.text) if m.type=="error" else None)
def tid(page,id):return page.get_by_test_id(id)
def ready(page):expect(page.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=45000)
def measure(page):
 return tid(page,'timeline-body').evaluate("""e=>{let l=e.querySelector('.timeline-label-column'),t=e.querySelector('.timeline-tracks');return{w:e.clientWidth,sw:e.scrollWidth,left:e.scrollLeft,track:t.getBoundingClientRect().width,labelX:l.getBoundingClientRect().x,labelWidth:l.getBoundingClientRect().width,ruler:t.querySelector('.timeline-ruler').getBoundingClientRect().width}}""")
def seek(page,t):tid(page,'timeline-seek').fill(str(t));page.wait_for_timeout(150)
def new(page,audio=None):
 page.goto(url);tid(page,'start-creation').click()
 if audio is not None:
  tid(page,'audio-upload').set_input_files(str(audio));expect(tid(page,'analysis-result')).to_contain_text('已完成',timeout=90000)
 tid(page,'enter-editor').click();expect(tid(page,'editor')).to_be_visible();ready(page)
# Synthetic local 30s PCM. Desktop zoom+loop exercises real audio while
# existing mobile viewport cases remain no-audio independent checks.
qa_audio=a.out/'qa-timeline-original.wav';rate=44100
pcm=array('h',(round(4000*math.sin(2*math.pi*220*i/rate)) for i in range(30*rate)))
if sys.byteorder!='little':pcm.byteswap()
with wave.open(str(qa_audio),'wb') as f:
 f.setparams((1,2,rate,len(pcm),'NONE','not compressed'));f.writeframes(pcm.tobytes())
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
 c=b.new_context(viewport={'width':1366,'height':768},service_workers='block');page=c.new_page();observe(c,page)
 try:
  new(page,qa_audio);seek(page,2)
  tid(page,'key-property').select_option('transform:opacity');tid(page,'add-keyframe').click();expect(page.locator('.timeline-key')).to_have_count(1)
  before=measure(page)
  seek(page,8);tid(page,'add-keyframe').click();expect(page.locator('.timeline-key')).to_have_count(2)
  expect(tid(page,'save-status')).to_contain_text('已保存',timeout=25000)
  saved=tid(page,'save-status').inner_text()
  tid(page,'timeline-zoom-in').click();tid(page,'timeline-zoom-in').click();tid(page,'timeline-zoom-in').click();page.wait_for_timeout(150);zoomed=measure(page)
  assert zoomed['track']>=before['track']*2.9 and zoomed['sw']>zoomed['w']*1.8
  expect(tid(page,'save-status')).to_have_text(saved)
  assert abs(zoomed['labelX']-before['labelX'])<2,(before,zoomed)
  # Scroll to the right through the visible track's actual scroll container.
  body=tid(page,'timeline-body');body.hover();page.mouse.wheel(800,0);page.wait_for_timeout(200);scrolled=measure(page)
  assert scrolled['left']>zoomed['left'] and abs(scrolled['labelX']-before['labelX'])<2,(zoomed,scrolled)
  # Click a deterministic visible time on the actual ruler after scroll.
  ruler=page.locator('.timeline-ruler');box=ruler.bounding_box();view=body.bounding_box()
  x=view['x']+scrolled['labelWidth']+100;y=box['y']+box['height']/2
  expected=(x-box['x'])/box['width']*30
  page.mouse.click(x,y);actual=float(tid(page,'timeline-seek').input_value());assert abs(actual-expected)<.1,(actual,expected)
  # Reset and verify zoom never changed project content/revision.
  tid(page,'timeline-zoom-reset').click();page.wait_for_timeout(150);reset=measure(page)
  assert abs(reset['track']-before['track'])<3 and reset['left']<1
  expect(tid(page,'save-status')).to_have_text(saved)
  page.screenshot(path=str(a.out/'desktop-zoom.png'))
  results.append({'desktopZoom':True,'before':before,'zoomed':zoomed,'scrolled':scrolled,'reset':reset,'actualSeek':actual,'expectedSeek':expected})
  # Independent integration: authored seconds, not visual x/pixel values.
  # Zooming while a 2–4s interval is enabled must not change its coordinates.
  tid(page,'loop-range-open').click();tid(page,'loop-start').fill('2');tid(page,'loop-end').fill('4');tid(page,'loop-enabled').check();tid(page,'loop-apply').click()
  expect(tid(page,'loop')).to_have_attribute('aria-pressed','true')
  expect(tid(page,'save-status')).to_contain_text('已保存',timeout=25000)
  seek(page,13.2)
  for _ in range(3):tid(page,'timeline-zoom-in').click()
  zoomloop=measure(page);assert zoomloop['track']>=before['track']*2.9
  page.evaluate("""()=>{let q=AudioBufferSourceNode.prototype,orig=q.start;window.__qaAudioStarts=[];q.start=function(...args){let r=orig.apply(this,args);window.__qaAudioStarts.push({loop:this.loop,start:this.loopStart,end:this.loopEnd,offset:args[1],duration:this.buffer?.duration,state:this.context.state});return r}}""")
  tid(page,'play-pause').click();expect(tid(page,'play-pause')).to_have_attribute('aria-label','暂停')
  samples=[]
  import time
  enter_start=time.monotonic();enter_samples=[float(tid(page,'timeline-seek').input_value())]
  assert 1.95<=enter_samples[0]<=4.05,enter_samples
  samples.extend(enter_samples)
  t0=time.monotonic()
  while time.monotonic()-t0<6.3:
   samples.append(float(tid(page,'timeline-seek').input_value()));page.wait_for_timeout(100)
  tid(page,'play-pause').click()
  cycles=sum(x-y>.65 for x,y in zip(samples,samples[1:]))
  assert len(samples)>12 and cycles>=2 and all(1.95<=x<=4.05 for x in samples),(samples,cycles)
  tid(page,'loop-range-open').click();assert tid(page,'loop-start').input_value()=='2' and tid(page,'loop-end').input_value()=='4';page.keyboard.press('Escape')
  page.screenshot(path=str(a.out/'zoomed-loop.png'))
  tid(page,'timeline-zoom-reset').click()
  native=page.evaluate('window.__qaAudioStarts')
  assert any(x['loop'] and abs(x['start']-2)<.001 and abs(x['end']-4)<.001 and abs(x['offset']-2)<.05 and abs(x['duration']-30)<.001 and x['state']=='running' for x in native),native
  results.append({'nativeZoomLoop':True,'actualSamples':samples,'cycles':cycles,'firstPlayingSample':enter_samples[0],'loop':[2,4],'zoomedTrack':zoomloop['track'],'nativeAudioStarts':native,'fixtureSHA256':hashlib.sha256(qa_audio.read_bytes()).hexdigest()})

  for width,height in [(390,844),(320,568)]:
   m=b.new_context(viewport={'width':width,'height':height},has_touch=True,is_mobile=True,device_scale_factor=1,service_workers="block");q=m.new_page();observe(m,q)
   new(q);q.get_by_role('button',name='展开轨道').click();tid(q,'timeline-zoom-in').click()
   expect(tid(q,'timeline-zoom-reset')).to_have_text('1.5×');assert q.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1')
   q.screenshot(path=str(a.out/f'mobile-{width}.png'));m.close();results.append({'mobile':width,'noPageOverflow':True})
  assert not errors and not external,(errors,external)
 finally:
  unchanged=freeze_manifest(a.dist.resolve())==frozen
  (a.out/'result.json').write_text(json.dumps({'results':results,'errors':errors,'blockedExternalRequests':external,'jsSHA':a.expected_js_sha256,'frozenDistSHA256':frozen,'distUnchanged':unchanged},indent=2));c.close();b.close();srv.shutdown()
  assert unchanged,"timeline candidate artifacts changed"
