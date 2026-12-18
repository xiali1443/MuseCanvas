"""Actual WebGL compositor captures; no external service or generated screenshots.
Run via Vite 127.0.0.1:5197. Browser uses SwiftShader software GPU.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,os,sys,base64
ROOT=Path(__file__).resolve().parents[2]
out=ROOT/'experiments/highway-bloom/evidence'
out.mkdir(exist_ok=True)
mode=sys.argv[1] if len(sys.argv)>1 else 'preview'
errors=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/tmp/chromium',headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
    page=b.new_page(viewport={'width':1000,'height':1000})
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    page.goto('http://127.0.0.1:5197/experiments/highway-bloom/harness.html',timeout=30000)
    page.wait_for_function('window.__ready===true',timeout=30000)
    def draw(scene,opts={},filename=None):
        result=page.evaluate('(x)=>window.probe.draw(x)',{'scene':scene,**opts})
        if not result['targetRestored']:errors.append(f'Scene target/clear state not restored: {scene}')
        if result['error']!=0:errors.append(f"GL error {result['error']} at {scene} {opts}")
        if filename:
            data=page.evaluate("document.querySelector('canvas').toDataURL('image/png').split(',')[1]")
            (out/filename).write_bytes(base64.b64decode(data))
        return result
    if mode=='preview':
        ret={}
        for scene in ['highway','bloom']:
            ret[scene]=draw(scene,{'w':960,'h':540,'t':3},f'{scene}-initial.png')
    elif mode=='drift':
        # Match independent QA's actual balanced preview exactly.
        from PIL import Image
        import numpy as np
        ret={'checks':{}}
        for t in [3.1,6.2]:
            opts={'w':581,'h':327,'t':t,'quality':'balanced','seed':0x631a,'sceneAspect':16/9}
            zero=f'bloom-drift-zero-{t}.png'
            high=f'bloom-drift-max-{t}.png'
            draw('bloom',{**opts,'params':{'pollenDrift':0}},zero)
            draw('bloom',{**opts,'params':{'pollenDrift':1}},high)
            a=np.asarray(Image.open(out/zero).convert('RGB'),dtype=np.int16)
            max_pixels=np.asarray(Image.open(out/high).convert('RGB'),dtype=np.int16)
            diff=np.abs(a-max_pixels); fraction=float((diff.max(axis=2)>2).mean()); mae=float(diff.mean())
            ret['checks'][str(t)]={'changedFractionGt2':fraction,'MAE':mae,'pass':fraction>.0005 and mae>.005}
        ret['failed']=[t for t,v in ret['checks'].items() if not v['pass']]
    else:
        ret={}
        for scene in ['highway','bloom']:
            checks={}
            opts={'w':960,'h':540,'t':3}
            baseline=draw(scene,opts,f'{scene}-landscape.png')
            later=draw(scene,{**opts,'t':8},f'{scene}-later.png')
            back=draw(scene,opts)
            checks['fixedTimeSeek']=baseline['hash']==back['hash']
            checks['frameMotion']=baseline['hash']!=later['hash']
            portrait=draw(scene,{**opts,'w':450,'h':800},f'{scene}-portrait.png')
            square=draw(scene,{**opts,'w':600,'h':600},f'{scene}-square.png')
            fourfive=draw(scene,{**opts,'w':480,'h':600},f'{scene}-4x5.png')
            checks['aspectOutputs']=all(a['width']==w and a['height']==h for a,w,h in [(portrait,450,800),(square,600,600),(fourfive,480,600)])
            redu=draw(scene,{**opts,'motion':'reduced'})
            low=draw(scene,{**opts,'quality':'low'})
            checks['reducedEffect']=redu['hash']!=baseline['hash']
            checks['reducedFixedTimeAndAudio']=redu['hash']==draw(scene,{**opts,'motion':'reduced','t':7,'audio':{'energy':1,'low':1,'high':1,'beatPulse':1,'mid':1}})['hash']
            checks['reducedAuthoredParams']=redu['hash']!=draw(scene,{**opts,'motion':'reduced','t':7,'params':({'wetness':0} if scene=='highway' else {'openness':0})})['hash']

            checks['qualityMaterial']=low['stats']['vertices']<baseline['stats']['vertices']
            checks['audioReactive']=draw(scene,{**opts,'audio':{'low':1,'mid':1,'high':1,'energy':1,'beatPulse':1}})['hash']!=baseline['hash']
            checks['zeroAudioControl']=draw(scene,{**opts,'params':{'audioResponse':0}})['hash']==draw(scene,{**opts,'params':{'audioResponse':0},'audio':{'low':1,'mid':1,'high':1,'energy':1,'beatPulse':1}})['hash']
            checks['seedVariation']=draw(scene,{**opts,'seed':82931})['hash']!=baseline['hash']
            parameters={'highway':{'driveSpeed':0,'sunTint':'#7ab9ff','sunGlow':0,'wetness':0,'cloudDrift':0,'roadsideDensity':0},'bloom':{'petalColor':'#BA70E0','openness':0,'breathingSpeed':0,'edgeFlutter':0,'backlight':0,'pollenDensity':0,'pollenDrift':0}}[scene]
            for k,v in parameters.items():
                changed=draw(scene,{**opts,'params':{k:v}},f'{scene}-closed.png' if scene=='bloom' and k=='openness' else None)
                checks['param:'+k]=changed['hash']!=baseline['hash']
            ret[scene]={'checks':checks,'base':baseline,'later':later,'reduced':redu,'low':low,'portrait':portrait,'square':square,'4x5':fourfive}
        ret['failed']=[scene+': '+k for scene in ['highway','bloom'] for k,v in ret[scene]['checks'].items() if not v]
    ret['abortBeforePrepare']=page.evaluate('window.probe.abortCheck()')
    ret['resources']=page.evaluate('window.probe.dispose()')
    ret['errors']=errors
    if ret['abortBeforePrepare']!=[True,True]:errors.append('aborted scenes did not reject')
    if ret['resources']['after']['geometries']!=0 or ret['resources']['after']['textures']!=0:errors.append('scene/compositor GPU memory not released')
    b.close()
(out/f'{mode}-results.json').write_text(json.dumps(ret,ensure_ascii=False,indent=2))
print(json.dumps(ret,ensure_ascii=False,indent=2)[:18000])
if errors or ret.get('failed'):sys.exit(1)
