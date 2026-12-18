"""Capture the actual integrated product for a design review; not independent functional QA.
Usage: with app already served, python design/review-v02/capture_actual.py http://127.0.0.1:47980/
"""
import json,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
P=Path(__file__).parent
OUT=P/'screens';OUT.mkdir(exist_ok=True)
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:47980/'
records=[]
geom="""() => {
 const rect=e=>{const b=e.getBoundingClientRect();return {x:+b.x.toFixed(1),y:+b.y.toFixed(1),w:+b.width.toFixed(1),h:+b.height.toFixed(1),bottom:+b.bottom.toFixed(1),clientW:e.clientWidth,scrollW:e.scrollWidth,clientH:e.clientHeight,scrollH:e.scrollHeight}};
 const ss=['.home-header','.home-hero','.hero-copy','.hero-visual','.featured-credit','.home-gallery','.create-main','.create-materials','.creation-summary','.stage-panel','.studio-topbar','.library-panel','.inspector-panel','.inspector-scroll','.inspector-footer','.timeline-panel','.live-canvas-host','.live-canvas-ratio','.mc-live-canvas','.transport','.studio-dialog'];
 return {vw:innerWidth,vh:innerHeight,docW:document.documentElement.scrollWidth,docH:document.documentElement.scrollHeight,
 bounds:Object.fromEntries(ss.map(s=>[s,document.querySelector(s)?rect(document.querySelector(s)):null])),
 badImages:[...document.images].filter(i=>!i.naturalWidth).map(i=>i.src),
 unboundedControls:[...document.querySelectorAll('button,input,select')].filter(e=>e.offsetWidth&&e.offsetHeight).map(e=>({t:(e.textContent||e.getAttribute('aria-label')||e.getAttribute('title')||e.tagName).trim().slice(0,60),r:rect(e)})).filter(({r})=>r.x < -1||r.x+r.w > innerWidth+1),
 actualCanvas:[...document.querySelectorAll('canvas')].map(c=>({css:rect(c),w:c.width,h:c.height})),
 alerts:[...document.querySelectorAll('[role=alert]')].map(t=>t.textContent.trim())}
}"""
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path='/tmp/chromium',args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
 for w,h in [(1440,900),(1366,768),(390,844)]:
  phone=w<768
  page=b.new_page(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=phone,has_touch=phone)
  page.set_default_timeout(60000); errors=[]; http_fail=[]; external=[]; shots=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('response',lambda r:http_fail.append({'status':r.status,'url':r.url}) if r.status>=400 else None)
  page.on('request',lambda r:external.append(r.url) if not r.url.startswith(base) and not r.url.startswith(('blob:','data:')) else None)
  def capture(name,full=False):
   page.evaluate("async()=>{await document.fonts.ready;await Promise.all([...document.images].map(x=>x.decode().catch(()=>{})))}")
   page.wait_for_timeout(150)
   m=page.evaluate(geom);m['shot']=name;shots.append(m)
   page.screenshot(path=OUT/f'{name}-{w}x{h}.png',animations='disabled',full_page=full)
  outcome='completed'
  try:
   page.goto(base,wait_until='domcontentloaded')
   page.get_by_test_id('home').wait_for()
   expect(page.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=60000)
   capture('home',full=phone)
   page.get_by_test_id('new-project').click()
   page.get_by_test_id('creation').wait_for();capture('create-empty',full=phone)
   page.get_by_test_id('demo-audio').click()
   result=page.get_by_test_id('analysis-result')
   expect(result).to_be_visible(timeout=60000)
   expect(result).to_contain_text('音乐分析')
   capture('create-analysis',full=phone)
   page.get_by_test_id('enter-editor').click()
   page.get_by_test_id('editor').wait_for()
   expect(page.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=60000)
   capture('editor',full=phone)
   for e in ['rain','fireflies','dynamic-light']:
    page.get_by_test_id('effects-tab').click()
    btn=page.get_by_test_id('add-'+e)
    if btn.count():btn.click()
    else:break
   if page.get_by_test_id('timeline-seek').count():
    seek=page.get_by_test_id('timeline-seek');seek.scroll_into_view_if_needed()
    box=seek.bounding_box()
    if box:seek.click(position={'x':box['width']*.38,'y':box['height']*.5})
    if phone:page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
   capture('editor-effects',full=phone)
   page.get_by_test_id('export-open').click()
   expect(page.get_by_test_id('export-dialog')).to_be_visible()
   capture('export-dialog')
  except Exception as e:
   outcome=f'not completed: {e}'
   capture('blocked')
  records.append({'viewport':[w,h],'outcome':outcome,'errors':errors,'http_fail':http_fail,'external':external,'shots':shots})
  page.close()
 b.close()
(OUT/'geometry.json').write_text(json.dumps(records,ensure_ascii=False,indent=2))
for r in records:print(r['viewport'],r['outcome'],'errors',r['errors'],'failed',r['http_fail'],'external',r['external'])
