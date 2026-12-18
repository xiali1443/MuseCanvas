"""Actual Chromium/production LayerCompositor test; no external services.
Run a local Vite server (see README), then use 'preview' or 'verify'.
The program reports per-case pixel hashes/differences and actual GL errors.
Synthetic PCM is intentionally labeled; its features are computed by the app DSP.
"""
from pathlib import Path
import base64, json, sys
import numpy as np
from PIL import Image
from io import BytesIO
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'experiments/advanced-effects/evidence'
OUT.mkdir(exist_ok=True)
mode=sys.argv[1] if len(sys.argv)>1 else 'preview'
port=int(sys.argv[2]) if len(sys.argv)>2 else 5199
ids=['snow','petals','bokeh','grain','stars','spectrum','meteors','fog','aurora','dust']
backdrops={
    'snow':'afterglow-highway','petals':'bloom-within','bokeh':'vinyl-memories','grain':'afterglow-highway',
    'stars':'two-moons','spectrum':'vinyl-memories','meteors':'two-moons','fog':'luminous-reef',
    'aurora':'two-moons','dust':'vinyl-memories',
}
errors=[];requests=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/tmp/chromium',headless=True,args=[
        '--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
    page=browser.new_page(viewport={'width':1000,'height':1000})
    page.on('pageerror',lambda e:errors.append('PAGE: '+str(e)))
    page.on('console',lambda m:errors.append('CONSOLE: '+m.text) if m.type=='error' else None)
    page.on('request',lambda r:requests.append(r.url) if not r.url.startswith((f'http://127.0.0.1:{port}/','blob:','data:')) else None)
    page.goto(f'http://127.0.0.1:{port}/experiments/advanced-effects/harness.html',timeout=30000)
    page.wait_for_function('window.__ready===true',timeout=30000)
    def draw(opts,filename=None,image=False):
        result=page.evaluate('(x)=>window.probe.draw(x)',opts)
        if not result['targetRestored']:errors.append('Render target/clear state altered '+repr(opts))
        if result['error']!=0:errors.append('GL '+str(result['error'])+' '+repr(opts))
        if filename or image:
            png=base64.b64decode(page.evaluate("document.querySelector('canvas').toDataURL('image/png').split(',')[1]"))
            if filename:(OUT/filename).write_bytes(png)
            if image:return result,np.asarray(Image.open(BytesIO(png)).convert('RGB')).astype(np.int32)
        return result
    if mode=='preview':
        result={}
        for id in ids:
            opts={'id':id,'w':720,'h':405,'t':3,'audio':'pcm' if id=='spectrum' else 'silence'}
            result[id]=draw(opts,f'{id}-neutral-preview.png')
            draw(dict(opts,backdrop=backdrops[id]),f'{id}-art-preview.png')
            print('PREVIEW',id,result[id]['count'],result[id]['hash'],flush=True)
    else:
        result={};fail=[]
        for id in ids:
            o={'id':id,'w':512,'h':288,'t':3,'audio':'pcm' if id=='spectrum' else 'silence'}
            a,arr=draw(o,image=True)
            old,base=draw(dict(o,skip=True),image=True)
            delta=np.abs(arr-base)
            report={'base':a,'differenceFromBackdrop':{'mae':float(delta.mean()),'fraction':float(np.any(delta>0,axis=2).mean()),'maxByte':int(delta.max())}}
            tests={}
            tests['visiblePixels']=report['differenceFromBackdrop']['fraction']>.002 and report['differenceFromBackdrop']['maxByte']>=3
            b=draw(dict(o,t=8.72),image=False);again=draw(o)
            tests['fixedTimeSeek']=a['hash']==again['hash']
            tests['timeMotion']=a['hash']!=b['hash'] if id!='spectrum' else a['hash']==b['hash']
            tests['audioDifference']=draw(dict(o,audio='pcm'))['hash']!=draw(dict(o,audio='silence'))['hash']
            tests['audioZeroGate']=draw(dict(o,audio='pcm',params={'audioResponse':0}))['hash']==draw(dict(o,audio='silence',params={'audioResponse':0}))['hash']
            red=draw(dict(o,motion='reduced'));red2=draw(dict(o,motion='reduced',t=100))
            tests['reducedFixedNative']=red['hash']==red2['hash']
            if id!='spectrum':
                tests['reducedAudioGate']=draw(dict(o,motion='reduced',audio='pcm'))['hash']==draw(dict(o,motion='reduced',audio='silence'))['hash']
                tests['seedChange']=draw(dict(o,seed=871983))['hash']!=a['hash']
            else:
                tests['actualDistinctPCM']=draw(dict(o,audioTime=6.1))['hash']!=a['hash']
                tests['silenceNoSignal']=draw(dict(o,audio='silence'))['hash']==old['hash']
            tests['qualityDifference']=draw(dict(o,quality='low'))['hash']!=a['hash']
            tests['zeroStrengthIsInvisible']=draw(dict(o,params={'strength':0}))['hash']==old['hash']
            tests['zeroDensityIsInvisible']=draw(dict(o,params={'density':0}))['hash']==old['hash']
            tests['sizeChangesPixels']=draw(dict(o,params={'size':2.2}))['hash']!=a['hash']
            tests['colorChangesPixels']=draw(dict(o,params={'color':'#EE6652'}))['hash']!=a['hash']
            tests['directionChangesPixels']=draw(dict(o,params={'direction':90}))['hash']!=a['hash']
            if id=='spectrum':
                ring=draw(dict(o,params={'layout':'ring'}),id+'-ring.png')
                mirror=draw(dict(o,params={'layout':'mirror'}),id+'-mirror.png')
                tests['threeLayouts']=len({a['hash'],ring['hash'],mirror['hash']})==3
                # An angled tall portrait frequency overlay must remain within
                # the frame. Actual painted bounds, not a guessed CSS box.
                portraitopts=dict(o,w=270,h=480,params={'direction':35})
                _,raster=draw(portraitopts,'spectrum-portrait-35deg.png',image=True)
                _,background=draw(dict(portraitopts,skip=True),image=True)
                ys,xs=np.where(np.any(raster!=background,axis=2))
                tests['rotatedPortraitActualBounds']=bool(len(xs)>0 and xs.min()>1 and xs.max()<268 and ys.min()>1 and ys.max()<478)
                report['rotatedPortraitBounds']=[int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())] if len(xs) else []
            else:
                tests['speedChangesPixels']=draw(dict(o,params={'speed':0}))['hash']!=a['hash']
            if id=='meteors':
                tests['startTime']=draw(dict(o,params={'startOffset':10}))['hash']==old['hash']
                tests['tailLength']=draw(dict(o,params={'tailLength':.43}))['hash']!=a['hash']
                tests['interval']=draw(dict(o,params={'interval':3.35}))['hash']!=a['hash']
            # Four aspect ratios at fixed authored parameters; preserve proper
            # overlay shapes after nonuniform viewport changes.
            report['portrait']=draw(dict(o,w=270,h=480),id+'-portrait-neutral.png')
            report['square']=draw(dict(o,w=360,h=360))
            report['fourfive']=draw(dict(o,w=320,h=400))
            tests['ratioOutput']=all(x['width']==w and x['height']==h for x,w,h in [
                (report['portrait'],270,480),(report['square'],360,360),(report['fourfive'],320,400)])
            # Selected visual reference over a local existing project concept;
            # this is an effect demonstration, not the concept's scene engine.
            art=draw(dict(o,w=960,h=540,backdrop=backdrops[id]),id+'-actual.png')
            report['art']=art;report['tests']=tests
            result[id]=report
            print('VERIFY',id,'GL',a['count'],'pixels',report['differenceFromBackdrop'],
                  'FAIL',[k for k,v in tests.items() if not v],flush=True)
            fail.extend(id+':'+k for k,v in tests.items() if not v)
        o={'id':'snow','w':512,'h':288,'t':3,'audio':'pcm','backdrop':'afterglow-highway'}
        a=draw(o);b=draw(dict(o,opacity=.4));c=draw(dict(o,blend='screen'))
        composition=draw(dict(o,overlay=[{'id':'dust','blend':'screen','seed':1142},{'id':'fog','params':{'density':.40}}]),'stacked-actual.png')
        result['composition']={'opacityUsesActualLayer':a['hash']!=b['hash'],'linearBlendDifferent':a['hash']!=c['hash'],
                               'overlaysDrawTogether':composition['count']>a['count'] and composition['hash']!=a['hash']}
        fail.extend('composition:'+k for k,v in result['composition'].items() if not v)
        result['failures']=fail
        result['totalCheckCount']=sum(len(result[id]['tests']) for id in ids)+len(result['composition'])
    result['resources']=page.evaluate('window.probe.dispose()')
    if result['resources']['after']['textures']!=0 or result['resources']['after']['geometries']!=0:errors.append('GPU resources remain')
    result['errors']=errors;result['externalRequests']=requests
    browser.close()
(OUT/f'{mode}-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
print('RESULT',mode,'errors',errors,'external',requests,'failures',result.get('failures'), 'checks',result.get('totalCheckCount'),flush=True)
if errors or requests or result.get('failures'):sys.exit(1)
