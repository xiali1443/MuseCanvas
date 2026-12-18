"""Developer visual + UI smoke (independent QA remains root/muse_qa). Actual dist only."""
from pathlib import Path
import argparse,functools,threading,json,math,hashlib,shutil,wave,struct
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
a=argparse.ArgumentParser();a.add_argument('--dist',default='dist');a.add_argument('--browser',default='/tmp/chromium');a.add_argument('--output',default='qa/evidence/v0.2/editor-smoke');args=a.parse_args()
dist=Path(args.dist).resolve();out=Path(args.output).resolve();out.mkdir(parents=True,exist_ok=True)
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(dist)))
threading.Thread(target=srv.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(srv.server_port)+'/'
fixture=Image.new('RGB',(640,360),(23,60,70));d=ImageDraw.Draw(fixture);d.rectangle((15,20,200,110),fill=(230,135,83));d.ellipse((360,80,540,300),fill=(125,180,217));fixture.save(out/'fixture.png')
with wave.open(str(out/'test.wav'),'wb') as f:
    f.setnchannels(1);f.setsampwidth(2);f.setframerate(16000);f.writeframes(b''.join(struct.pack('<h',int(15000*math.sin(2*math.pi*130*i/16000)*math.exp(-(i/16000%0.5)*14))) for i in range(16000*4)))
result={'checks':[],'pageErrors':[],'consoleErrors':[]}
def good(name,detail=None):result['checks'].append({'name':name,'detail':detail})
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
    page=browser.new_page(viewport={'width':1366,'height':768},accept_downloads=True)
    page.on('pageerror',lambda e:result['pageErrors'].append(str(e)))
    page.on('console',lambda m:result['consoleErrors'].append(m.text) if m.type=='error' else None)
    def wait():
        expect(page.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=45000)
        page.wait_for_timeout(160)
    def canvasBytes():
        return page.get_by_test_id('live-canvas').screenshot()
    def hashCanvas():
        return hashlib.sha256(canvasBytes()).hexdigest()
    try:
        page.goto(url);wait();page.screenshot(path=str(out/'home-1366.png'))
        r=page.get_by_test_id('live-canvas').bounding_box()
        good('actual home renderer',r)
        if page.locator('.hero-motion').count():
            page.locator('.hero-motion').click();expect(page.get_by_test_id('live-canvas')).to_have_attribute('data-render-motion','reduced',timeout=15000);page.locator('.hero-motion').click();expect(page.get_by_test_id('live-canvas')).to_have_attribute('data-render-motion','normal',timeout=15000);good('home actual reduced-motion mode')
        if page.get_by_test_id('live-canvas').get_attribute('data-renderer-mode')=='webgl2':
            lost=page.evaluate("()=>{let c=document.querySelector('[data-testid=live-canvas]'),x=c.getContext('webgl2')?.getExtension('WEBGL_lose_context');if(!x)return false;x.loseContext();return true}")
            if lost:
                expect(page.get_by_role('button',name='重新加载图形')).to_be_visible(timeout=10000);old=page.get_by_test_id('live-canvas').element_handle();page.get_by_role('button',name='重新加载图形').click();wait();assert not old.evaluate('(e)=>e.isConnected');good('actual WebGL context loss + fresh canvas recovery (extension injection)')
            else:good('WebGL context-loss extension not available; retry test skipped')
        page.set_viewport_size({'width':1440,'height':900});page.wait_for_timeout(300);page.screenshot(path=str(out/'home-1440.png'))
        page.get_by_test_id('start-example').click()
        expect(page.get_by_test_id('editor')).to_be_visible(timeout=45000);wait()
        page.screenshot(path=str(out/'studio-1440.png'))
        page.set_viewport_size({'width':1366,'height':768});page.wait_for_timeout(300);page.screenshot(path=str(out/'studio-1366.png'))
        b=page.get_by_test_id('live-canvas').bounding_box();print('editor canvas',b,flush=True);assert b and abs(b['width']/b['height']-16/9)<.025
        good('example decoded + live studio',b)
        # Verify paused slider actual intermediate pixel changes in developer smoke.
        page.get_by_test_id('timeline-seek').fill('1');page.wait_for_timeout(120)
        page.get_by_test_id('effects-tab').click();page.get_by_test_id('add-rain').click()
        strength=page.get_by_test_id('param-strength');strength.fill('0');page.wait_for_timeout(130);a0=hashCanvas();strength.fill('1');page.wait_for_timeout(130);a1=hashCanvas()
        assert a0!=a1,'rain pixels unchanged';good('actual rain strength changes raster')
        page.get_by_test_id('undo').click();page.wait_for_timeout(130);assert hashCanvas()!=a1;good('rain undo raster')
        page.get_by_test_id('play-pause').click();page.wait_for_timeout(700);expect(page.get_by_test_id('play-pause')).to_have_attribute('aria-label','暂停');page.get_by_test_id('play-pause').click()
        good('actual demo play and pause')
        page.get_by_role('button',name='返回首页',exact=True).click();expect(page.get_by_test_id('home')).to_be_visible();wait()
        page.get_by_test_id('start-creation').click()
        page.get_by_test_id('image-upload').set_input_files(str(out/'fixture.png'))
        page.get_by_test_id('audio-upload').set_input_files(str(out/'test.wav'))
        expect(page.get_by_test_id('analysis-result')).to_contain_text('已完成',timeout=30000)
        page.screenshot(path=str(out/'creation.png'))
        bbox=page.get_by_test_id('enter-editor').bounding_box();assert bbox and bbox['y']+bbox['height']<=768+1,bbox;good('1366 creation CTA visible without scrolling',bbox)
        page.get_by_test_id('enter-editor').click();wait();page.screenshot(path=str(out/'photo-editor.png'))
        good('local image and audio decoded, editor rendered')
        page.get_by_test_id('export-open').click();expect(page.get_by_test_id('export-dialog')).to_be_visible()
        page.screenshot(path=str(out/'export-preview.png'));page.get_by_test_id('export-format-png').click()
        with page.expect_download(timeout=120000) as dl: page.get_by_test_id('download-artwork').click()
        dl.value.save_as(str(out/'actual.png'))
        with Image.open(out/'actual.png') as im:im.load();assert im.size==(1920,1080);good('real PNG download',{'size':im.size})
        page.get_by_role('button',name='关闭导出',exact=True).click()
        mob=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2)
        mob.on('pageerror',lambda e:result['pageErrors'].append(str(e)))
        mob.goto(url);expect(mob.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=45000);mob.screenshot(path=str(out/'home-mobile.png'),full_page=True)
        assert mob.evaluate('document.documentElement.scrollWidth')<=391
        mob.get_by_test_id('start-creation').tap();mob.screenshot(path=str(out/'creation-mobile.png'),full_page=True)
        mob.get_by_test_id('enter-editor').tap();expect(mob.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=45000);mob.screenshot(path=str(out/'editor-mobile.png'),full_page=True)
        assert mob.evaluate('document.documentElement.scrollWidth')<=391
        good('mobile simulated home/create/editor no horizontal overflow')
        if mob.locator('.mobile-editor-tabs').count():
            assert mob.get_by_test_id('timeline-seek').bounding_box()['y']<844
            mob.get_by_role('button',name='参数调整').tap();mob.screenshot(path=str(out/'editor-mobile-parameters.png'),full_page=True);expect(mob.locator('.inspector-panel')).to_be_visible();expect(mob.locator('.library-panel')).not_to_be_visible();mob.get_by_role('button',name='图层与特效').tap();expect(mob.locator('.library-panel')).to_be_visible();expect(mob.locator('.inspector-panel')).not_to_be_visible();good('mobile near-preview timeline and real tool/inspector pane switch')
        assert not result['pageErrors'],result['pageErrors']
    except Exception as e:
        result['failure']=repr(e)
        page.screenshot(path=str(out/'failure.png'),full_page=True)
        (out/'failure.txt').write_text(page.locator('body').inner_text(),encoding='utf-8')
    finally:
        result['browser']=browser.version
        (out/'results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps(result,ensure_ascii=False,indent=2),flush=True)
        browser.close()
srv.shutdown()
if result.get('failure'):raise SystemExit(1)
