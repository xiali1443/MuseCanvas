"""Headless Chromium actual user entry, technical probe only."""
import os,pathlib,json,hashlib,time,threading,functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
OUT=pathlib.Path(__file__).parent/'evidence'
OUT.mkdir(exist_ok=True)
passes=[];errors=[]
server=ThreadingHTTPServer(("127.0.0.1",0),functools.partial(SimpleHTTPRequestHandler,directory=str(pathlib.Path(__file__).parent)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url="http://127.0.0.1:"+str(server.server_port)+"/"
def check(ok,name):
    if not ok:raise AssertionError(name)
    passes.append(name)

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1366,'height':768},device_scale_factor=1)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url,wait_until='networkidle')
    page.wait_for_function("() => !!window.probe && document.querySelector('#layers').children.length===3")
    def st():
        page.wait_for_timeout(45)
        return page.evaluate('probe.snapshot()')
    def find(i):
        return next(l for l in st()['project']['layers'] if l['id']==i)
    def point(x,y): return page.evaluate('([x,y])=>probe.point(x,y)',[x,y])
    def click(id):page.locator(id).click();page.wait_for_timeout(30)
    def field(id,value):
        loc=page.locator(id);loc.fill(str(value));loc.press('Tab');page.wait_for_timeout(30)
    def seeking(t):
        page.locator('#seek').fill(str(t));page.wait_for_timeout(80)
    page.screenshot(path=str(OUT/'desktop-probe.png'))
    check(page.locator('body').evaluate('(e)=>e.scrollWidth<=innerWidth'),"1366px viewport no horizontal overflow")
    click('#snap')
    click('[data-layer="a"]')
    before=st()
    x,y=point(180,150);x2,y2=point(215,185)
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x2,y2,steps=18)
    current=st();check(current['preview'] and current['committed']['layers'][0]['x']==180 and current['undoDepth']==before['undoDepth'],"native pointer gesture previews without writing committed project")
    page.mouse.up();current=st()
    check(abs(find('a')['x']-215)<3 and abs(find('a')['y']-185)<3 and current['undoDepth']==before['undoDepth']+1,"native pointer drag commits exactly one history step")
    click('#undo');check(find('a')['x']==180,"undo drag restores artboard values")
    click('#redo');check(abs(find('a')['x']-215)<3,"redo drag restores new artboard values")
    # Cancelling a gesture before pointer-up is reversible
    x,y=point(find('a')['x'],find('a')['y']);x2,y2=point(240,200)
    rev=st()['revision'];baseline=find('a')
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x2,y2,steps=10);page.keyboard.press('Escape');page.mouse.up()
    check(find('a')==baseline and st()['revision']==rev,"Escape cancels drag without history mutation")
    # multi selection and group drag at zoom
    click('#zoom-in')
    click('[data-layer="a"]')
    page.locator('[data-layer="b"]').click(modifiers=['Shift'])
    check(set(st()['selection'])=={'a','b'},"multi-select by Shift on visible layer controls")
    b0,a0=find('b'),find('a');x,y=point(a0['x'],a0['y']);x2,y2=point(a0['x']+22,a0['y']+11)
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x2,y2,steps=10);page.mouse.up()
    a1,b1=find('a'),find('b')
    check(abs((b1['x']-a1['x'])-(b0['x']-a0['x']))<1e-6 and abs(a1['x']-a0['x']-22)<3,"Zoom-aware native group drag maintains relative spacing")
    click('#zoom-fit')
    click('[data-layer="a"]')
    # Resize handle using actual SVG affordance
    r=page.locator('[data-handle="resize"]').bounding_box();old=find('a');page.mouse.move(r['x']+r['width']/2,r['y']+r['height']/2);page.mouse.down();page.mouse.move(r['x']+r['width']/2+34,r['y']+r['height']/2+22,steps=8);page.mouse.up()
    check(find('a')['width']>old['width'] and find('a')['height']>old['height'],"SVG corner handle resizes model")
    r=page.locator('[data-handle="rotate"]').bounding_box();old=find('a');cx,cy=point(old['x'],old['y']);page.mouse.move(r['x']+r['width']/2,r['y']+r['height']/2);page.mouse.down();page.mouse.move(cx+60,cy-60,steps=8);page.mouse.up()
    check(abs(find('a')['rotation']-old['rotation'])>15,"rotation handle edits logical transform")
    click('[data-lock="a"]');check(page.locator('#x').is_disabled(),"locked layer disables numeric transform")
    check(not page.locator('[data-handle="resize"]').count(),"locked layer has no transform handles")
    click('[data-lock="a"]');check(page.locator('#x').is_enabled(),"unlock restores editability")
    before_pixels=page.evaluate('probe.pixel()')
    click('[data-hide="a"]');check(find('a')['hidden'] and page.evaluate('probe.pixel()')!=before_pixels,"visibility updates rendered canvas pixels")
    click('[data-hide="a"]');check(not find('a')['hidden'],"visibility restore")
    click('[data-layer="a"]')
    field('#name','测试图层');check(find('a')['name']=='测试图层',"rename input changes model")
    click('#duplicate');dup=st()['selection'][0]
    check(dup!='a' and find(dup)['name']=='测试图层 副本',"duplicate creates unique layer ID")
    click('#raise');check(st()['project']['layers'].index(find(dup))>1,"reorder layer updates array")
    click('#remove');check(all(l['id']!=dup for l in st()['project']['layers']),"delete removes layer")
    click('#add');new=st()['selection'][0];field('#text','实际输入')
    check(find(new)['text']=='实际输入',"add text & actual text inspector")
    # Real timeline keyframe inputs, deterministic seeks
    click('[data-layer="a"]')
    seeking(0);field('#key-value',.2);click('#key-add')
    seeking(10);field('#key-value',1);click('#key-add')
    seeking(5);check(abs(float(page.locator('#opacity').input_value())-.6)<.001,"timeline numeric display matches interpolation")
    pix=page.evaluate('probe.pixel()');seeking(2);check(pix!=page.evaluate('probe.pixel()'),"seek changes actual raster")
    seeking(5);check(pix==page.evaluate('probe.pixel()'),"same time after seek restores identical pixels")
    # Inspector editing keyed opacity creates time key rather than base-only no-op
    field('#opacity',.4)
    check(len(find('a')['keys'])==3 and abs(float(page.locator('#opacity').input_value())-.4)<.001,"inspector creates keyframe when animated property edited")
    click('#undo');check(len(find('a')['keys'])==2,"keyframe inspector command is reversible")
    rev=st()['revision'];click('#play');page.wait_for_timeout(150);click('#play')
    check(st()['time']>5 and st()['revision']==rev,"play/pause progresses clock without project history writes")
    page.screenshot(path=str(OUT/'desktop-after.png'))
    # Phone viewport proof; touch controls via emulation rather than claiming physical device.
    mobile=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2)
    mobile.on('pageerror',lambda e:errors.append(str(e)))
    mobile.goto(url,wait_until='networkidle')
    mobile.wait_for_function("() => !!window.probe")
    check(mobile.locator('body').evaluate('(e)=>e.scrollWidth<=innerWidth'),"390px simulated viewport no horizontal overflow")
    mobile.locator('[data-layer="b"]').tap();mobile.wait_for_timeout(55)
    check(mobile.evaluate('probe.snapshot().selection[0]')=='b',"touch layer selection")
    mobile.locator('[data-hide="b"]').tap();mobile.wait_for_timeout(55)
    check(mobile.evaluate("probe.snapshot().project.layers.find(l=>l.id==='b').hidden"),"touch visibility control")
    mobile.screenshot(path=str(OUT/'mobile-probe.png'),full_page=True)
    check(not errors,"no JS page errors")
    result={'browser':browser.version,'viewport':[1366,768],'mobileEmulated':[390,844],'passes':passes,'count':len(passes),'errors':errors,'scope':'technical fixture only; not visual candidate or release'}
    (OUT/'results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print(json.dumps(result,ensure_ascii=False,indent=2));browser.close()
