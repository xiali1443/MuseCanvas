"""Run the actual SceneModule through the same LayerCompositor as the app.
No static mockup screenshots; capture canvas output bytes with real Chromium.
Requires Python Playwright, numpy, Pillow and scipy for offline evidence metrics.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
from scipy.ndimage import binary_erosion
import numpy as np,base64,json,os,statistics,hashlib,datetime
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'qa/evidence/starry-reverie'
OUT.mkdir(parents=True,exist_ok=True)
PORT=int(os.environ.get('STARRY_PORT','49285'))
frames={}; errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM','/tmp/chromium'),
        args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
    page=browser.new_page(viewport={'width':1200,'height':1100})
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    response=page.goto(f'http://127.0.0.1:{PORT}/experiments/starry-reverie/probe.html',wait_until='networkidle',timeout=30000)
    assert response and response.ok,(response.status if response else None)
    page.wait_for_function('window.__ready === true',timeout=30000)
    backend=page.evaluate("""() => {const g=document.querySelector('canvas').getContext('webgl2'); const e=g.getExtension('WEBGL_debug_renderer_info');return {isWebGL2:g instanceof WebGL2RenderingContext,vendor:e?g.getParameter(e.UNMASKED_VENDOR_WEBGL):g.getParameter(g.VENDOR),renderer:e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER)};}""")
    def render(name,opts=None,capture=True):
        frame=page.evaluate('(a)=>window.starry.render(a)',opts or {})
        if capture:
            data=page.evaluate("()=>document.querySelector('canvas').toDataURL('image/png')")
            (OUT/f'{name}.png').write_bytes(base64.b64decode(data.split(',')[1]))
        frame['input']=opts or {}
        frames[name]=frame
        print(name,frame['hash'],round(frame['completeReadbackMs'],1),flush=True)
        return frame['hash']
    h1=render('wide-silent-t1',{'time':1.35})
    h2=render('wide-silent-t4',{'time':4.25})
    h3=render('wide-seek-back',{'time':1.35},False)
    assert h1!=h2 and h1==h3
    # One inexpensive shared shader at all quality profiles. At equal actual
    # canvas dimensions, low must preserve the same authored poses and motion.
    assert render('wide-low-t1',{'time':1.35,'quality':'low'},False)==h1
    assert render('wide-low-t4',{'time':4.25,'quality':'low'},False)==h2
    assert render('wide-high-t1',{'time':1.35,'quality':'high'},False)==h1
    r1=render('wide-reduced-t1',{'time':1.35,'motion':'reduced'})
    r2=render('wide-reduced-max-t8',{'time':8.7,'motion':'reduced','audioMode':'max','seed':1},False)
    assert r1==r2
    assert render('wide-low-reduced',{'time':8.7,'motion':'reduced','quality':'low','audioMode':'max'},False)==r1
    h4=render('wide-audio-max-t1',{'time':1.35,'audioMode':'max'})
    assert h4!=h1
    z1=render('wide-audio-disabled-silent',{'time':1.35,'params':{'audioResponse':0}},False)
    z2=render('wide-audio-disabled-max',{'time':1.35,'audioMode':'max','params':{'audioResponse':0}},False)
    assert z1==z2
    still={'skyFlow':0,'starBreath':0,'waterFlow':0}
    assert render('wide-controls-zero',{'time':19,'params':still},False)==r1
    render('wide-sky-only',{'time':4.3,'params':{'skyFlow':1,'starBreath':0,'waterFlow':0}})
    render('wide-halos-only',{'time':4.3,'audioMode':'max','params':{'skyFlow':0,'starBreath':1,'waterFlow':0}})
    render('wide-water-only',{'time':4.3,'params':{'skyFlow':0,'starBreath':0,'waterFlow':1}})
    # Use analyzer's real spectral measurements from original demo PCM
    # (not arbitrary spectra) at same absolute t to isolate audible difference.
    audio_time=12.5
    demo=render('wide-demo-audio',{'time':audio_time,'audioMode':'demo'})
    demo_silent=render('wide-demo-time-silent',{'time':audio_time},False)
    assert demo!=demo_silent
    # Mobile compositions use the actual alternate layer sampling, not a screenshot crop.
    for name,wh in [('square',(720,720)),('portrait',(540,960)),('four-five',(576,720))]:
        w,h=wh
        opt={'width':w,'height':h,'time':4.3}
        a=render(name,opt)
        b=render(name+'-later',{**opt,'time':9.3})
        assert a!=b
        assert frames[name]['stats']['details']['composition']=='layered-coast'
    # Reuse one scene across quality/settings. Five measured 960x540 and
    # three 1920x1080 frames including real canvas readback, no simulated FPS.
    for w,h,n in [(960,540,5),(1920,1080,3)]:
        for i in range(n):
            render(f'timing-{w}x{h}-{i}',{'width':w,'height':h,'time':2.4+i*.17},False)
    aborted=page.evaluate('()=>window.starry.abortedPrepare()')
    assert aborted=='AbortError',aborted
    freed=page.evaluate('()=>window.starry.dispose()')
    browser.close()

# Pixel-level independent-region invariants (conservative interior mask).
def read(name):return np.asarray(Image.open(OUT/f'{name}.png').convert('RGB'),dtype=np.int16)
still=read('wide-reduced-t1')
motion_map=Image.open(ROOT/'src/assets/scenes/starry-reverie/motion-map.png').convert('RGB')
regions=np.asarray(motion_map.resize((still.shape[1],still.shape[0]),Image.Resampling.NEAREST))[:,:,2]
mask={k:binary_erosion(v,iterations=4) for k,v in [('land',regions==127),('sky',regions>160),('water',regions<95)]}
def compare(a,b):
    d=np.abs(a-b); changed=np.any(d>0,axis=2)
    return {k:{'pixelCount':int(m.sum()),'changed':int(changed[m].sum()),
        'meanAbsRGB':float(d[m].mean()),'peakAbsRGB':int(d[m].max())}
        for k,m in mask.items()}
region_checks={
 'twoNormalFrames':compare(read('wide-silent-t1'),read('wide-silent-t4')),
 'sameTimeAudio':compare(read('wide-silent-t1'),read('wide-audio-max-t1')),
 'skyOnly':compare(still,read('wide-sky-only')),
 'halosOnly':compare(still,read('wide-halos-only')),
 'waterOnly':compare(still,read('wide-water-only')),
}
for k,value in region_checks.items(): assert value['land']['changed']==0,(k,value)
assert region_checks['twoNormalFrames']['sky']['changed']>1000
assert region_checks['twoNormalFrames']['water']['changed']>200
assert region_checks['skyOnly']['sky']['changed']>1000 and region_checks['skyOnly']['water']['changed']==0
assert region_checks['halosOnly']['sky']['changed']>200 and region_checks['halosOnly']['water']['changed']==0
assert region_checks['waterOnly']['water']['changed']>200 and region_checks['waterOnly']['sky']['changed']==0
assert region_checks['sameTimeAudio']['sky']['changed']>200 and region_checks['sameTimeAudio']['water']['changed']>100

# Independent narrow-layout foreground sampling proof. The public test uses
# the scene's reported ground X with the authored known uniform scale and the
# original source mask, excluding all feather edges.
raw_motion=np.asarray(motion_map)
raw_matte=np.asarray(Image.open(ROOT/'src/assets/scenes/starry-reverie/light-composition-map.png').convert('RGB'))[:,:,2]
narrow_checks={}
for name in ['square','portrait','four-five']:
    a,b=read(name),read(name+'-later')
    vh,vw=a.shape[:2]
    scale=925
    x0=frames[name]['stats']['details']['groundSourceX']
    fx=x0+(np.arange(vw)+.5)/vw*scale*vw/vh
    fy=941-scale+(np.arange(vh)+.5)/vh*scale
    ix=np.clip((fx/1672*raw_motion.shape[1]).astype(int),0,raw_motion.shape[1]-1)
    iy=np.clip((fy/941*raw_motion.shape[0]).astype(int),0,raw_motion.shape[0]-1)
    source_region=raw_motion[iy[:,None],ix[None,:],2]
    source_matte=raw_matte[iy[:,None],ix[None,:]]
    fixed=binary_erosion((source_matte>=253)&(source_region==127),iterations=4)
    diff=np.abs(a-b)
    changed=int(np.any(diff[fixed]>0,axis=1).sum())
    assert int(fixed.sum())>1000 and changed==0,(name,changed)
    narrow_checks[name]={'fixedPixelCount':int(fixed.sum()),'changed':changed}

# A maximal audio fixture must not drive a whole-frame strobe.
def luma_delta(a,b):
    d=(b.astype(np.float64)-a)@np.array([.2126,.7152,.0722])
    return {'globalMeanLumaDelta':abs(float(d.mean())),'meanAbsoluteLumaDelta':float(np.abs(d).mean())}
luma={
  'sameTimeAudio':luma_delta(read('wide-silent-t1'),read('wide-audio-max-t1')),
  'twoNormalFrames':luma_delta(read('wide-silent-t1'),read('wide-silent-t4')),
}
assert luma['sameTimeAudio']['globalMeanLumaDelta']<3.0 and luma['sameTimeAudio']['meanAbsoluteLumaDelta']<8.0,luma

assert all(f['glError']==0 for f in frames.values()),frames
assert not errors,errors
assert freed=={'textures':0,'geometries':0},freed

times={}
for w,h,n in [(960,540,5),(1920,1080,3)]:
    vals=[f['completeReadbackMs'] for k,f in frames.items() if k.startswith(f'timing-{w}x{h}-')]
    times[f'{w}x{h}']={'completeReadbackMsMedian':statistics.median(vals),'samples':vals}
source_files=[ROOT/'src/scenes/starry-reverie'/f for f in ('index.ts','motion.ts','shaders.ts')]
source_files += [ROOT/'src/assets/scenes/starry-reverie'/f for f in ('motion-map.png','light-composition-map.png')]
source_files += [ROOT/'design/template-concepts/v6/05-starry-reverie-coast-B.webp']
source_hashes={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in source_files}
evidence={'status':'pass','timestampUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'sourceSHA256':source_hashes,'backend':backend,'method':'Actual sceneModule + shared LayerCompositor; PNGs from WebGL2 canvas; tests not integrated editor version or physical GPU performance.',
          'frames':frames,'regionChecks':region_checks,'narrowFixedChecks':narrow_checks,'globalLuma':luma,'timing':times,'abortBeforePrepare':aborted,'dispose':freed,'consoleErrors':errors}
(OUT/'verification.json').write_text(json.dumps(evidence,indent=2))
(Path(__file__).parent/'verification.json').write_text(json.dumps(evidence,indent=2))
print(json.dumps({'status':'pass','backend':backend,'checks':region_checks,'timing':times,'dispose':freed},indent=2))
