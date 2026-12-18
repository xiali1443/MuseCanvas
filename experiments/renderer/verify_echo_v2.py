"""Actually launches Chromium and verifies analytical WebGL2 replay. No remote requests."""
import argparse, functools, http.server, json, pathlib, threading, time
from playwright.sync_api import sync_playwright
from PIL import Image

HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('--chromium', default='/tmp/chromium')
args=parser.parse_args()
class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietHandler,directory=ROOT))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/experiments/renderer/digital-echo-v2.html'
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
        page=browser.new_page(viewport={'width':1672,'height':941},device_scale_factor=1)
        errors=[];remote=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda e: remote.append(e.url) if not e.url.startswith(f'http://127.0.0.1:{server.server_port}/') else None)
        page.goto(url)
        page.wait_for_function('window.__ready===true')
        info=page.evaluate('echo.info()')
        result=page.evaluate("""()=>{
            const size={width:1672,height:941};const same={...size,timeSec:3.2,audio:echo.defaultFixture};
            echo.renderAt(same);const a=echo.pixelHash();
            echo.renderAt({...same,timeSec:9.8});const b=echo.pixelHash();
            echo.renderAt(same);const back=echo.pixelHash();
            echo.renderAt({...same,audio:echo.silent});const silence=echo.pixelHash();
            const loud={energy:1,low:1,mid:1,high:1,spectrum:Array(32).fill(1)};
            echo.renderAt({...same,audio:loud});const louder=echo.pixelHash();
            echo.renderAt({...same,motion:'reduced',audio:echo.silent});const r0=echo.pixelHash();
            echo.renderAt({...same,motion:'reduced',audio:echo.silent,timeSec:90});const r1=echo.pixelHash();
            echo.renderAt({...same,quality:'low'});const lq=echo.pixelHash();
            echo.renderAt({...same,width:390,height:844});const mobile=[document.querySelector('canvas').width,document.querySelector('canvas').height];
            echo.renderAt(same);const restored=echo.pixelHash();
            return {timeStart:a,timeLater:b,timeRevisit:back,silent:silence,syntheticLoud:louder,reducedA:r0,reducedB:r1,lowQuality:lq,mobile,restored,info:echo.info()}
        }""")
        assert result['timeStart']==result['timeRevisit']==result['restored'],result
        assert len({result['silent'],result['syntheticLoud'],result['timeLater'],result['lowQuality'],result['timeStart']})==5,result
        assert result['reducedA']==result['reducedB'],result
        assert result['mobile']==[390,844],result
        assert result['info']['error']==0,result
        assert not errors and not remote,(errors,remote)
        png=HERE/'digital-echo-v2-rendered.png';page.locator('canvas').screenshot(path=str(png))
        out=ROOT/'design/template-concepts/v2/05-digital-echo-v2.webp'
        Image.open(png).convert('RGB').save(out,quality=95,method=6)
        result.update({'viewport':[1672,941],'errors':errors,'remoteRequests':remote,'note':'Hashes compare one browser/software GPU only; deterministic synthetic feature fixture, not audio analysis or hardware FPS.'})
        print(json.dumps(result,indent=2))
        (HERE/'verification-v2.json').write_text(json.dumps(result,indent=2)+'\n')
        page.evaluate('echo.dispose()')
        browser.close()
finally:server.shutdown()
