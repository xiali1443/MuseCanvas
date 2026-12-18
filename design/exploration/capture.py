from playwright.sync_api import sync_playwright
from pathlib import Path
import json
from PIL import Image,ImageOps,ImageDraw,ImageFont
P=Path(__file__).parent
S=P/'screens';S.mkdir(exist_ok=True)
report=[]
sizes=[(1440,900),(1366,768),(390,844)]
query="""() => {
const r = e => { const b=e.getBoundingClientRect(); return {x:+b.x.toFixed(1),y:+b.y.toFixed(1),w:+b.width.toFixed(1),h:+b.height.toFixed(1),bottom:+b.bottom.toFixed(1),scrollH:e.scrollHeight,clientH:e.clientHeight,scrollW:e.scrollWidth,clientW:e.clientWidth}};
const sel = Object.fromEntries(['.home-header','.hero-a','.hero-b','.lab-hero','.a-bottom','.b-gallery','.lab-library','.editor-header','.layerpane','.atelier-tools','.stage','.actual-canvas','.inspector','.timeline','.transport','.inspector-footer'].map(k=>[k,document.querySelector(k)?r(document.querySelector(k)):null]));
const overflow = [...document.querySelectorAll('header button,.hero-a button,.hero-b button,.lab-hero button,.stage-toolbar .btn,.timeline-top button,.layerpane,.inspector,.transport,.timeline,.timeline-title,.top-tools')].filter(e=>e.getBoundingClientRect().width>0 && e.scrollWidth>e.clientWidth+2).map(e=>({name:e.className?.baseVal??e.className,text:e.textContent?.trim().slice(0,64),w:e.clientWidth,scrollW:e.scrollWidth}));
const outOfBounds=[...document.querySelectorAll('header,main,.timeline,.stage,.transport,.actual-canvas,.layerpane,.inspector')].filter(e=>e.getBoundingClientRect().width>0).filter(e=>{const b=e.getBoundingClientRect();return b.left < -1||b.right > innerWidth+1}).map(e=>({name:e.className,rect:r(e)}));
return {viewport:{w:innerWidth,h:innerHeight},document:{w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight},sel,overflow,outOfBounds,fontReady:document.fonts.status,brokenImages:[...document.images].filter(e=>e.naturalWidth==0).map(e=>e.src),svgCount:document.querySelectorAll('svg').length}
}"""
with sync_playwright() as p:
    b=p.chromium.launch(headless=True,executable_path='/tmp/chromium',args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
    for theme in ['a','b','c']:
        for view in ['home','editor']:
            for w,h in sizes:
                if w==390 and (theme,view) not in [('a','home'),('a','editor'),('b','home'),('c','editor')]: continue
                page=b.new_page(viewport={'width':w,'height':h},device_scale_factor=1)
                err=[]
                page.on('pageerror',lambda e:err.append(str(e)))
                page.goto((P/f'{theme}-{view}.html').as_uri(),wait_until='load')
                page.evaluate("async ()=>{await document.fonts.ready;await Promise.all([...document.images].map(x=>x.decode().catch(()=>{})));}")
                page.wait_for_timeout(80)
                m=page.evaluate(query)
                m.update(theme=theme,view=view,pageErrors=err)
                report.append(m)
                page.screenshot(path=S/f'{theme}-{view}-{w}x{h}.png',animations='disabled',full_page=False)
                page.close()
    b.close()
(S/'layout-measurements.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
for v in report:
    print(v['theme'],v['view'],v['viewport'],v['document'],'overflow',v['overflow'],'oob',v['outOfBounds'],'broken',v['brokenImages'])
