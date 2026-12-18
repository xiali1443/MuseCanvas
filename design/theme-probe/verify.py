from pathlib import Path
import json,os
from playwright.sync_api import sync_playwright,expect

base=Path(__file__).parent
out=base/'evidence'
out.mkdir(exist_ok=True)
records=[]
mode='built' if os.environ.get('MUSE_THEME_BUILT')=='1' else 'dev'
with sync_playwright() as playwright:
    browser=playwright.chromium.launch(headless=True,executable_path='/tmp/chromium',args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
    for w,h,mobile in [(1440,900,False),(1366,768,False),(390,844,True)]:
        page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=mobile,is_mobile=mobile)
        errors=[]; bad_requests=[]; ext=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('response',lambda r:bad_requests.append({'url':r.url,'status':r.status}) if r.status>=400 else None)
        page.on('request',lambda r:ext.append(r.url) if not r.url.startswith('http://127.0.0.1:47963') and not r.url.startswith(('data:','blob:')) else None)
        page.goto('http://127.0.0.1:47963/design/theme-probe/index.html',wait_until='networkidle')
        page.locator('.probe').wait_for(timeout=10000)
        page.evaluate("async()=>{await document.fonts.ready;await Promise.all([...document.images].map(x=>x.decode().catch(()=>{})))}")
        state=page.locator('[data-test=press]')
        assert state.get_attribute('aria-pressed')=='false'
        state.click()
        assert state.get_attribute('aria-pressed')=='true'
        page.keyboard.press('Tab')
        # Focus can be read independently of click; keyboard navigate to actual visible controls.
        page.get_by_role('button',name='主动作').focus()
        # focus visible is caused by keyboard previous input, not forced CSS.
        style=page.get_by_role('button',name='主动作').evaluate("(el)=>({outline:getComputedStyle(el).outlineStyle,width:getComputedStyle(el).outlineWidth,color:getComputedStyle(el).outlineColor})")
        rangeEl=page.locator('input[type=range]')
        rangeEl.focus()
        rangeEl.press('ArrowRight')
        expect(page.locator('output')).to_have_text('43%')
        page.get_by_role('tab',name='图层').click()
        expect(page.get_by_role('tab',name='图层')).to_have_attribute('aria-selected','true')
        page.get_by_role('button',name='主动作').click()
        expect(page.locator('dialog')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.locator('dialog')).not_to_be_visible()
        assert page.get_by_role('button',name='不可用').is_disabled()
        rec=page.evaluate("""() => {
          const root = document.documentElement;
          const badNodes=[...document.querySelectorAll('.mc-icon *')].filter(n=>n.namespaceURI!=='http://www.w3.org/2000/svg').map(n=>n.outerHTML);
          const badImages=[...document.images].filter(n=>!n.complete || n.naturalWidth===0).map(n=>n.src);
          const primary=document.querySelector('.mc-button--primary');
          const bounds=primary.getBoundingClientRect();
          const styles=getComputedStyle(primary);
          return {docW:root.scrollWidth,viewW:innerWidth,svgNodes:document.querySelectorAll('.mc-icon *').length,badNodes,badImages,primary:{height:bounds.height,color:styles.color,bg:styles.backgroundColor,border:styles.borderColor},token:getComputedStyle(root).getPropertyValue('--mc-accent').trim()};
        }""")
        rec.update(w=w,h=h,errors=errors,badRequests=bad_requests,external=ext,focus=style,range='43%',selected=True,dialogEscape=True)
        assert not errors and not bad_requests and not ext and not rec['badNodes'] and not rec['badImages']
        assert rec['docW']==rec['viewW']
        assert rec['primary']['height'] >= (44 if mobile else 36)
        # User selected provisional canyon concept; check exact URL, not a placeholder or fallback
        assert any('01-deep-canyon-B' in (x.get_attribute('src') or '') for x in page.locator('.thumbs img').all())
        rec['mode']=mode
        records.append(rec)
        page.screenshot(path=out/f'theme-{mode}-{w}x{h}.png' if mode=='built' else out/f'theme-{w}x{h}.png',animations='disabled',full_page=mobile)
        page.close()
    browser.close()
(out/('verification-built.json' if mode=='built' else 'verification.json')).write_text(json.dumps(records,ensure_ascii=False,indent=2))
print(json.dumps(records,ensure_ascii=False))
