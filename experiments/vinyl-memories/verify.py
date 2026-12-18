"""Run only while other QA agents are not using the shared browser/GPU."""
from pathlib import Path
import base64, hashlib, json, sys, socket, subprocess, time, atexit, os
from io import BytesIO
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).parent
OUT=ROOT/'evidence'
OUT.mkdir(exist_ok=True)
URL=next((arg for arg in sys.argv[1:] if arg.startswith('http://127.0.0.1:')),None)
if not URL:
    sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
    vite=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=ROOT.parent.parent,stdout=subprocess.DEVNULL,stderr=subprocess.STDOUT)
    def close():
        if vite.poll() is None:vite.terminate()
        try:vite.wait(timeout=5)
        except subprocess.TimeoutExpired:vite.kill()
    atexit.register(close)
    for _ in range(80):
        if vite.poll() is not None:raise RuntimeError('Vite closed early')
        try:
            with socket.create_connection(('127.0.0.1',port),timeout=.3):break
        except OSError:time.sleep(.15)
    URL=f'http://127.0.0.1:{port}/experiments/vinyl-memories/'
errors=[];requests=[];rows={};pixels={}
def image(data):
    return np.asarray(Image.open(BytesIO(data)).convert('RGB'))
def lum(p):
    return np.asarray(p,dtype=np.float32)@np.array([.2126,.7152,.0722])
def region(p,landmark,r=.055):
    h,w=p.shape[:2]
    x=(landmark['x']+1)*w/2;y=(1-landmark['y'])*h/2
    rr=r*min(h,w)
    return p[max(0,int(y-rr)):min(h,int(y+rr)),max(0,int(x-rr)):min(w,int(x+rr))]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('MUSE_CHROMIUM','/tmp/chromium'),headless=True,
        args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
    page=browser.new_page(viewport={'width':1152,'height':768})
    page.on('console',lambda msg: errors.append('console '+msg.text) if msg.type=='error' else None)
    page.on('pageerror',lambda exc:errors.append('pageerror '+str(exc)))
    origin=URL.split('/experiments/')[0]
    page.on('request',lambda req:requests.append(req.url) if not req.url.startswith(origin+'/') and not req.url.startswith(('blob:','data:')) else None)
    page.goto(URL,wait_until='networkidle')
    page.wait_for_function('window.ready === true',timeout=60000)
    cases={
        'landscape':{},
        'later':{'timeSec':84.43},
        'repeat':{},
        'portrait':{'width':648,'height':1152},
        'square':{'width':800,'height':800},
        '4x5':{'width':720,'height':900},
        'cover':{'useCover':True},
        'loud':{'level':1,'params':{'audioResponse':1}},
        'loud-off':{'level':1,'params':{'audioResponse':0}},
        'silent-off':{'params':{'audioResponse':0}},
        'reduced':{'motion':'reduced'},
        'reduced-loud':{'motion':'reduced','params':{'audioResponse':1},'level':1},
        'reduced-later':{'motion':'reduced','timeSec':84.43,'params':{'audioResponse':1}},
        'reduced-later-loud':{'motion':'reduced','timeSec':84.43,'params':{'audioResponse':1},'level':1},
        'reduced-light-override':{'motion':'reduced','params':{'lightStrength':0}},
        'reduced-cover':{'motion':'reduced','useCover':True},
        'light-low':{'params':{'lightStrength':0}},
        'light-high':{'params':{'lightStrength':1}},
        'sleeve-off':{'params':{'sleeveVisible':False}},
        'low-quality':{'quality':'low'},
        'warmth-cool':{'params':{'warmth':0}},
        'patina-off':{'params':{'patina':0}},
        'label-blue':{'params':{'labelColor':'#336B90'}},
        'rpm45':{'params':{'rpm':'45'}},
        'dust-zero':{'params':{'dustDensity':0}},
        'fresh-repeat':{},
    }
    if '--quick' in sys.argv: cases={'landscape':{},'portrait':{'width':648,'height':1152}}
    for name,opt in cases.items():
        result=page.evaluate('(opt)=>window.draw(opt)',opt)
        data=base64.b64decode(result.pop('png').split(',')[1])
        px=image(data);pixels[name]=px
        if name in ['landscape','portrait','later','square','4x5','cover','reduced']: (OUT/(name+'.png')).write_bytes(data)
        ll=lum(px)
        rows[name]={**result,'hash':hashlib.sha256(data).hexdigest(),'imageMeanLuma':float(ll.mean()),'lumaPercentiles':[float(x) for x in np.percentile(ll,[5,50,95,99])]}
        print(name,px.shape,rows[name]['imageMeanLuma'],result['gpuError'],result['stateOK'],flush=True)
    resources=page.evaluate('window.disposeProbe()')
    browser.close()
report={'cases':rows,'errors':errors,'externalRequests':requests,'resourcesAfterDispose':resources}
if 'repeat' in rows:
    comparisons={}
    for a,b in [('landscape','later'),('landscape','repeat'),('landscape','fresh-repeat'),('landscape','cover'),('loud-off','silent-off'),('landscape','loud'),('reduced','reduced-loud'),('light-low','light-high'),('landscape','sleeve-off')]:
        delta=np.abs(pixels[a].astype(np.float32)-pixels[b].astype(np.float32))
        comparisons[a+':'+b]={'meanAbsoluteRGB':float(delta.mean()),'changedPercent':float((delta.max(axis=2)>1).mean()*100),'lumaMeanAbs':float(np.abs(lum(pixels[a])-lum(pixels[b])).mean())}
    for part,landmark in [('label','spindle'),('sleeve','sleeveCenter')]:
        r1=region(pixels['landscape'],rows['landscape']['stats']['landmarks'][landmark])
        r2=region(pixels['cover'],rows['cover']['stats']['landmarks'][landmark])
        comparisons['cover:'+part]={'meanAbsoluteRGB':float(np.abs(r1.astype(np.float32)-r2.astype(np.float32)).mean())}
    report['comparisons']=comparisons
    asserts={
        'all no target state leaks or GL errors':all(r['stateOK'] and not r['gpuError'] for r in rows.values()),
        'exact frame repeat after seek, aspect/parameters roundtrip':rows['landscape']['hash']==rows['repeat']['hash']==rows['fresh-repeat']['hash'],
        'time moves real render pixels':comparisons['landscape:later']['meanAbsoluteRGB']>1,
        'cover face actual changed':comparisons['cover:sleeve']['meanAbsoluteRGB']>10,
        'round label actual changed':comparisons['cover:label']['meanAbsoluteRGB']>10,
        'audio disabled yields identical pixels':rows['loud-off']['hash']==rows['silent-off']['hash'],
        'audio subtle but real':0.04<comparisons['landscape:loud']['lumaMeanAbs']<10,
        'reduced freezes autonomous time/audio exactly':rows['reduced']['hash']==rows['reduced-loud']['hash']==rows['reduced-later']['hash']==rows['reduced-later-loud']['hash'],
        'reduced allows actual authored light and cover override':rows['reduced']['hash']!=rows['reduced-light-override']['hash'] and rows['reduced']['hash']!=rows['reduced-cover']['hash'],
        'normal remains byte identical to frozen visual pass':rows['landscape']['hash']=='4cbe321630014f927e01212ff72358924855e22b36c2d95deabd6c5f4f10d025',
        'light parameter actual pixel response':comparisons['light-low:light-high']['meanAbsoluteRGB']>4,
        'sleeve visibility actual pixel response':comparisons['landscape:sleeve-off']['changedPercent']>4,
        'all errors empty':not errors,
        'no external requests':not requests,
        'all effects adjust actual pixels':all(rows[name]['hash']!=rows['landscape']['hash'] for name in ('warmth-cool','patina-off','label-blue','rpm45','dust-zero')),
        'resource cleanup GPU geometries/textures':resources['geometries']==0 and resources['textures']==0,
        'borrowed cover not disposed by scene':resources['borrowedCoverDisposals']==0,
    }
    report['checks']=asserts
    print(json.dumps(asserts,ensure_ascii=False,indent=2),flush=True)
(OUT/'verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
if errors or 'checks' in report and not all(report['checks'].values()):sys.exit(1)
