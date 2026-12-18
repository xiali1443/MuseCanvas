#!/usr/bin/env python3
"""Actual production WebGL2 render -> native WebP -> RIFF and offline HTML.
Independent decoder (Pillow/libwebp), frame timing/diff and browser file URI playback."""
import argparse,base64,contextlib,hashlib,io,json,os,pathlib,re,socket,subprocess,time,urllib.request,wave
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright,expect
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parents[1]

@contextlib.contextmanager
def server(out):
    with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
    log=(out/'vite.log').open('w')
    proc=subprocess.Popen([str(ROOT/'node_modules/.bin/vite'),'--config','tests/extended-export/vite.browser.config.ts','--port',str(port),'--strictPort'],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT)
    try:
        url=f'http://127.0.0.1:{port}/tests/extended-export/browser-harness.html'
        for _ in range(100):
            if proc.poll() is not None:raise RuntimeError('Vite stopped')
            try:
                with urllib.request.urlopen(url,timeout=.5) as r:
                    if r.status==200:break
            except Exception:time.sleep(.1)
        else:raise RuntimeError('Vite startup timeout')
        yield url
    finally:
        proc.terminate()
        try:proc.wait(timeout=5)
        except subprocess.TimeoutExpired:proc.kill();proc.wait()
        log.close()

def path_for(out,name,record):
    p=out/name;p.write_bytes(base64.b64decode(record.pop('b64'),validate=True));assert p.stat().st_size==record.get('byteLength',p.stat().st_size)
    return p

def ref_mae(arr,reference):
    with Image.open(io.BytesIO(base64.b64decode(reference['b64']))) as im:
        ref=np.asarray(im.convert('RGB'),dtype=np.int16)
    diff=np.mean(np.abs(arr[:,:,:3].astype(np.int16)-ref));return float(diff)

def mux_decode(file,record,alpha=False):
    refs={r['index']:r for r in record.get('references',[])}
    hashes=set();delays=[];mae=[];alphas=[]
    with Image.open(file) as im:
        assert im.format=='WEBP' and im.size==(record['width'],record['height'])
        assert im.n_frames==record['frameCount'] and im.info.get('loop')==0
        for i in range(im.n_frames):
            im.seek(i);im.load();delays.append(im.info['duration']);a=np.asarray(im.convert('RGBA'))
            hashes.add(hashlib.sha256(a.tobytes()).hexdigest());alphas.append([int(a[:,:,3].min()),int(a[:,:,3].max())])
            if i in refs:mae.append({'index':i,'mae':ref_mae(a,refs[i])})
        assert sum(delays)==record['durationMs'];assert min(delays)>=11
    assert len(hashes)>=max(2,record['frameCount']//2),(file,len(hashes))
    if alpha:
        assert all(lo==0 and hi==255 for lo,hi in alphas)
        # The red rectangle moves right; earlier pixels must be fully transparent
        # after replacement, proving no alpha-over ghost trail.
        with Image.open(file) as im:
            im.seek(0);a=im.convert('RGBA')
            im.seek(im.n_frames-1);b=im.convert('RGBA')
            assert a.getpixel((12,50))[3]==255 and b.getpixel((12,50))[3]==0
            assert 120<=b.getpixel((130,14))[3]<=136
    assert all(r['mae']<12 for r in mae),mae
    return {'format':'WEBP','size':[record['width'],record['height']],'frameCount':record['frameCount'],'distinct':len(hashes),'durationMs':sum(delays),'minDelayMs':min(delays),'maxDelayMs':max(delays),'alphaRange':[min(x[0] for x in alphas),max(x[1] for x in alphas)],'referenceMAE':mae,'fileBytes':file.stat().st_size}

def html_decode(file,r,embed):
    text=file.read_text('utf-8')
    m=re.search(r'<script type="application/json" id="mc-data">(.*?)</script>',text,re.S)
    assert m,'config missing';cfg=json.loads(m.group(1));assert len(cfg['frames'])==r['frameCount'];assert sum(cfg['delays'])==r['durationMs']
    assert cfg['width']==r['width'] and cfg['height']==r['height']
    scripts=re.findall(r'<script>(.*?)</script>',text,re.S);assert len(scripts)==1
    hash_b64=base64.b64encode(hashlib.sha256(scripts[0].encode()).digest()).decode();assert "script-src 'sha256-"+hash_b64+"'" in text
    refs={v['index']:v for v in r['references']};mae=[];distinct=set()
    for i,b64 in enumerate(cfg['frames']):
        with Image.open(io.BytesIO(base64.b64decode(b64,validate=True))) as im:
            assert im.format=='WEBP' and im.size==(r['width'],r['height']) and getattr(im,'n_frames',1)==1
            a=np.asarray(im.convert('RGBA'));distinct.add(hashlib.sha256(a.tobytes()).hexdigest())
            if i in refs:mae.append({'index':i,'mae':ref_mae(a,refs[i])})
    assert len(distinct)>=r['frameCount']//2 and all(v['mae']<12 for v in mae)
    if embed:
        assert cfg['audio']['mime']=='audio/wav'
        audio=base64.b64decode(cfg['audio']['base64'],validate=True);assert len(audio)==r['embeddedAudioBytes']==r['audioBytes'];assert hashlib.sha256(audio).hexdigest()==r['audioSha256']
        with wave.open(io.BytesIO(audio),'rb') as w:assert w.getframerate()==24000 and w.getnframes()==96000
    else:assert cfg['audio'] is None and r['embeddedAudioBytes']==0
    return {'frames':len(cfg['frames']),'distinct':len(distinct),'durationMs':sum(cfg['delays']),'hashMatchedCSP':True,'embeddedAudioBytes':r['embeddedAudioBytes'],'referenceMAE':mae,'size':[r['width'],r['height']],'fileBytes':file.stat().st_size}

def card_play(browser,file,embed,rec,out,monitor):
    context=browser.new_context(offline=True,viewport={'width':760,'height':680})
    page=context.new_page();monitor(page,True)
    try:
        page.goto(file.as_uri())
        expect(page.locator('#toggle')).to_be_enabled(timeout=12000)
        expect(page.locator('#toggle')).to_have_text('播放')
        assert page.locator('img').count()==0 and page.locator('script').count()==2 # untrusted title rendered literally
        assert page.locator('h1').inner_text()=='安全标题</script><img src=x onerror=alert(1)>'
        before=page.locator('#art').evaluate('(c)=>c.toDataURL()')
        page.wait_for_timeout(140)
        assert before==page.locator('#art').evaluate('(c)=>c.toDataURL()')
        assert page.locator('#audio').evaluate('a=>a.paused && a.currentTime===0')
        page.locator('#toggle').click();expect(page.locator('#toggle')).to_have_text('暂停',timeout=5000)
        page.wait_for_timeout(240)
        samples=page.evaluate("""async()=>{const a=document.querySelector('#audio'),c=document.querySelector('#art'),s=document.querySelector('#seek'),rows=[];for(let i=0;i<16;i++){rows.push({clock:a.src?a.currentTime-.5:Number(s.value)/1000,frameTime:Number(c.dataset.frameTime),frameIndex:Number(c.dataset.frameIndex),actualAudioTime:a.currentTime,audioPaused:a.paused});await new Promise(r=>setTimeout(r,30))}return rows}""")
        assert len(set(v['frameIndex'] for v in samples))>3
        during=page.locator('#art').evaluate('(c)=>c.toDataURL()');assert during!=before
        if embed:assert samples[-1]['actualAudioTime']>.65 and not samples[-1]['audioPaused']
        else:assert all(v['actualAudioTime']==0 and v['audioPaused'] for v in samples)
        delta=[abs(x['clock']-x['frameTime']) for x in samples];assert max(delta)<=.08,(file,delta)
        page.screenshot(path=str(out/('html-audio-playing.png' if embed else 'html-silent-playing.png')))
        page.locator('#toggle').click();expect(page.locator('#toggle')).to_have_text('播放')
        paused=page.locator('#art').evaluate('(c)=>c.toDataURL()')
        page.wait_for_timeout(220);assert paused==page.locator('#art').evaluate('(c)=>c.toDataURL()');assert page.locator('#audio').evaluate('a=>a.paused')
        # Seek near end, resume, verify natural replay state; no autoplay.
        page.locator('#seek').evaluate("(el)=>{el.value='1850';el.dispatchEvent(new Event('input'))}")
        page.wait_for_function("Number(document.querySelector('#art').dataset.frameIndex)>=36")
        page.locator('#toggle').click();expect(page.locator('#toggle')).to_have_text('重播',timeout=5000)
        assert page.locator('#audio').evaluate('a=>a.paused')
        page.locator('#toggle').click();expect(page.locator('#toggle')).to_have_text('暂停',timeout=5000)
        page.wait_for_timeout(200);page.locator('#toggle').click()
        return {'offlineFileUri':True,'noAutoplay':True,'pauseStable':True,'seekAndReplay':True,'animationChanged':True,'audioClockSec':samples[-1]['actualAudioTime'],'maxClockToDisplayedFrameErrorMs':max(delta)*1000,'samples':samples}
    finally:context.close()

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--out',default=str(HERE/'evidence'));parser.add_argument('--chromium',default=os.environ.get('CHROMIUM_PATH','/tmp/chromium'));parser.add_argument('--long',action='store_true');parser.add_argument('--scene',action='store_true');args=parser.parse_args()
    out=pathlib.Path(args.out).resolve();out.mkdir(parents=True,exist_ok=True)
    errors=[];external=[];requests=[];cases={}
    def monitor(page,offline=False):
        page.on('pageerror',lambda error:errors.append(str(error)))
        def request(r):
            url=r.url
            if url.startswith(('http://','https://')):
                requests.append(url)
                if offline or not url.startswith('http://127.0.0.1:'):external.append(url)
        page.on('request',request)
    with sync_playwright() as play,server(out) as url:
        browser=play.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
        try:
            page=browser.new_page();monitor(page);page.goto(url);page.wait_for_function('Boolean(window.extendedProbe)')
            r=page.evaluate("extendedProbe.run('webp')");f=path_for(out,'project.webp',r);cases['webp-project']={'api':r,'decoded':mux_decode(f,r)};print('real project WebP',cases['webp-project']['decoded'],flush=True)
            r=page.evaluate("extendedProbe.alpha()");f=path_for(out,'alpha.webp',r);cases['alpha']={'api':r,'decoded':mux_decode(f,r,True)};print('true alpha WebP',cases['alpha']['decoded'],flush=True)
            if args.scene:
                r=page.evaluate("extendedProbe.run('webp',false,'scene')");f=path_for(out,'scene.webp',r);cases['webp-scene']={'api':r,'decoded':mux_decode(f,r)};print('real scene WebP',cases['webp-scene']['decoded'],flush=True)
            if args.long:
                for seconds in [15,30]:
                    r=page.evaluate("(seconds)=>extendedProbe.run('webp',false,'image',{viewport:{width:160,height:90},start:0,end:seconds,fps:10})",seconds)
                    f=path_for(out,f'project-{seconds}s.webp',r);cases[f'webp-{seconds}s']={'api':r,'decoded':mux_decode(f,r)};print(seconds,'seconds production WebP',cases[f'webp-{seconds}s']['decoded'],flush=True)
            for embed in [False,True]:
                r=page.evaluate("(embed)=>extendedProbe.run('html',embed)",embed);f=path_for(out,'card-audio.html' if embed else 'card.html',r)
                name='html-audio' if embed else 'html-no-audio';cases[name]={'api':r,'decoded':html_decode(f,r,embed),'playback':card_play(browser,f,embed,r,out,monitor)};print(name,cases[name]['decoded'],'max timing error',cases[name]['playback']['maxClockToDisplayedFrameErrorMs'],flush=True)
            for fmt in ['webp','html']:
                cases['cancel-'+fmt]=page.evaluate("(fmt)=>extendedProbe.cancel(fmt)",fmt);print('cancel',fmt,cases['cancel-'+fmt],flush=True)
        finally:browser.close()
    assert not errors,errors;assert not external,external
    # Preserve exact paths/hash evidence separately, not giant inline base64 references.
    for case in cases.values():
        api=case.get('api')
        if api:
            for r in api.get('references',[]):r['sha256']=hashlib.sha256(base64.b64decode(r.pop('b64'))).hexdigest()
    result={'scope':'production WebGL2 render/export + separate alpha fixture; independent Pillow/libwebp decoding; file:// offline Chromium HTML playback','cases':cases,'pageErrors':errors,'externalRequests':external,'localHTTPRequests':len(requests)}
    (out/'results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print('ALL PASS',len(cases),'cases',flush=True)
if __name__=='__main__':main()
