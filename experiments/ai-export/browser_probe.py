#!/usr/bin/env python3
"""Real browser v0.1 media+storage PoC. Independent byte decoding with Pillow, not extension checks."""
from __future__ import annotations
import argparse, base64, contextlib, hashlib, json, os, pathlib, socket, subprocess, time, urllib.request
from PIL import Image
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path(__file__).resolve().parents[2]
HERE=pathlib.Path(__file__).resolve().parent

def decode_file(path, expected_size, expected_frames=1, expected_duration=None):
    with Image.open(path) as im:
        assert im.size==expected_size,(path,im.size,expected_size)
        assert getattr(im,'n_frames',1)==expected_frames,(path,getattr(im,'n_frames',1),expected_frames)
        fmt=im.format;loop=im.info.get('loop');hashes=set();durations=[];corners=[];alpha=[]
        for i in range(expected_frames):
            im.seek(i);im.load();frame=im.convert('RGBA');hashes.add(hashlib.sha256(frame.tobytes()).hexdigest());durations.append(im.info.get('duration',0));
            w,h=frame.size;s=max(2,round(min(w,h)*.018));corners.append([frame.getpixel((s,s)),frame.getpixel((w-s-1,s)),frame.getpixel((s,h-s-1)),frame.getpixel((w-s-1,h-s-1))]);alpha.append(frame.getchannel('A').getextrema())
        # Orientation checks across every frame; palette quantization and JPEG/WebP losses tolerate modest drift.
        target=[(255,0,0),(0,255,0),(0,0,255),(255,255,0)]
        for frame in corners:
            for rgb,ref in zip(frame,target):
                assert max(abs(a-b) for a,b in zip(rgb[:3],ref))<=80,(path,rgb,ref)
        if expected_duration is not None:
            actual=sum(durations);assert abs(actual-expected_duration)<=10,(path,actual,expected_duration)
            assert len(hashes)>=max(2,expected_frames//2),(path,'not real dynamic frames',len(hashes))
            assert loop==0,(path,'expected infinite loop',loop)
        return dict(format=fmt,size=list(im.size),frames=expected_frames,decodedDistinctFrames=len(hashes),durationMs=sum(durations),frameDurations=durations,loop=loop,alphaRange=[min(a[0] for a in alpha),max(a[1] for a in alpha)],firstCornerPixels=corners[0],bytes=path.stat().st_size)

def write_b64(out,name,value):
    path=out/name;path.write_bytes(base64.b64decode(value,validate=True));return path

@contextlib.contextmanager
def server(out):
    with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
    log=(out/'vite.log').open('w');p=subprocess.Popen([str(ROOT/'node_modules/.bin/vite'),'--config','experiments/ai-export/vite.browser.config.ts','--port',str(port),'--strictPort'],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT)
    try:
        url=f'http://127.0.0.1:{port}/experiments/ai-export/harness.html'
        for _ in range(100):
            if p.poll() is not None:raise RuntimeError('Vite stopped; see vite.log')
            try:
                with urllib.request.urlopen(url,timeout=.5) as r:
                    if r.status==200:break
            except Exception:time.sleep(.15)
        else:raise RuntimeError('Vite start timeout')
        yield url
    finally:
        p.terminate()
        try:p.wait(timeout=4)
        except subprocess.TimeoutExpired:p.kill();p.wait()
        log.close()

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--out',default=str(HERE/'evidence'));ap.add_argument('--chromium',default=os.environ.get('CHROMIUM_PATH','/tmp/chromium'));ap.add_argument('--extended',action='store_true');args=ap.parse_args();out=pathlib.Path(args.out).resolve();out.mkdir(parents=True,exist_ok=True)
    result={'scope':'Chromium local browser, deterministic proof art, shared root transaction validation; not product renderer acceptance','cases':{}}
    errors=[];external=[];requests=[]
    def monitor(page):
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:(requests.append(r.url),external.append(r.url) if r.url.startswith(('http://','https://')) and not r.url.startswith('http://127.0.0.1:') else None))
    with sync_playwright() as p,server(out) as url:
        browser=p.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
        try:
            context=browser.new_context(viewport={'width':1000,'height':760});page=context.new_page();monitor(page);page.goto(url);page.wait_for_function('Boolean(window.mcProbe)');page.screenshot(path=str(out/'harness.png'));result['cases']['capabilities']=page.evaluate('mcProbe.capabilities()');print('capabilities',result['cases']['capabilities'],flush=True)
            still=page.evaluate('mcProbe.stills()');png=write_b64(out,'still.png',still.pop('png'));jpg=write_b64(out,'still.jpg',still.pop('jpg'));result['cases']['stills']={'api':still,'png':decode_file(png,(1080,1080)),'jpg':decode_file(jpg,(1080,1080))};assert result['cases']['stills']['png']['alphaRange']==[0,255];assert result['cases']['stills']['jpg']['alphaRange']==[255,255]
            print('stills PASS',png.stat().st_size,jpg.stat().st_size,flush=True)
            dyn=[('gif',2,320,240,12,False),('webp',2,320,240,12,False),('webp',1,160,160,10,True)]
            if args.extended:dyn += [('gif',15,360,360,12,False),('webp',15,360,360,12,False),('gif',30,320,180,10,False),('webp',30,320,180,10,False)]
            for fmt,sec,w,h,fps,transparent in dyn:
                config=dict(format=fmt,duration=sec,width=w,height=h,fps=fps,transparent=transparent);rec=page.evaluate('(cfg)=>mcProbe.exports(cfg)',config);name=f'{fmt}-{sec}s-{w}x{h}'+('-alpha' if transparent else '');path=write_b64(out,f'{name}.{fmt}',rec.pop('b64'));decoded=decode_file(path,(w,h),rec['frameCount'],rec['durationMs']);assert decoded['format']==fmt.upper();assert abs(rec['durationMs']-sec*1000)<=10
                if transparent:assert decoded['alphaRange']==[0,255],decoded
                result['cases'][name]={'config':config,'api':rec,'decoded':decoded};print(name,'PASS',decoded['frames'],decoded['durationMs'],path.stat().st_size,round(rec['elapsedMs']),'ms',flush=True)
            for fmt in ('gif','webp'):
                r=page.evaluate('(fmt)=>mcProbe.cancel(fmt)',fmt);result['cases'][f'cancel-{fmt}']=r;assert r['status']=='aborted-no-output';print('cancel & retry',fmt,'PASS',flush=True)
            saved=page.evaluate('mcProbe.bundleAndSave()');bundle=write_b64(out,'roundtrip.musecanvas',saved.pop('bundle'));result['cases']['bundle-and-save']=saved;page.reload();page.wait_for_function('Boolean(window.mcProbe)');recovery=page.evaluate('mcProbe.recovery()');result['cases']['refresh-recovery']=recovery;assert recovery['revision']==1;assert recovery['stats']=={'heads':1,'revisions':2,'blobs':2};print('portable bundle, integrity negatives, IndexedDB atomic rollback, actual refresh PASS',flush=True)
            for embed in (False,True):
                data=page.evaluate('(embed)=>mcProbe.card(embed)',embed);card=write_b64(out,'card-audio.html' if embed else 'card.html',data.pop('b64'));offline=browser.new_context(offline=True,viewport={'width':600,'height':480});card_page=offline.new_page();monitor(card_page)
                try:
                    card_page.goto(card.as_uri());expect(card_page.locator('#toggle')).to_have_text('播放');before=card_page.locator('#art').evaluate('(c)=>c.toDataURL()');card_page.wait_for_timeout(160);assert before==card_page.locator('#art').evaluate('(c)=>c.toDataURL()');assert card_page.locator('img').count()==0,'user text escaped as HTML element instead of plain data';assert card_page.locator('script').count()==2,'unexpected executable injected script'
                    card_page.locator('#toggle').click();expect(card_page.locator('#toggle')).to_have_text('暂停',timeout=4000);card_page.wait_for_timeout(700);during=card_page.locator('#art').evaluate('(c)=>c.toDataURL()');assert during!=before,'animation unchanged';audio_time=card_page.locator('#audio').evaluate('a=>a.currentTime');
                    if embed:assert audio_time>0.1,'embedded audio not playing';assert card_page.locator('#audio').evaluate('a=>!a.paused')
                    else:assert audio_time==0 and card_page.locator('#audio').evaluate('a=>a.paused'),'no-audio card should remain mute'
                    card_page.screenshot(path=str(out/('card-audio-offline.png' if embed else 'card-offline.png')));card_page.locator('#toggle').click();expect(card_page.locator('#toggle')).to_have_text('播放');paused=card_page.locator('#art').evaluate('(c)=>c.toDataURL()');card_page.wait_for_timeout(200);assert paused==card_page.locator('#art').evaluate('(c)=>c.toDataURL()');result['cases']['html-with-audio' if embed else 'html-no-audio']={'fileBytes':data['bytes'],'animationChanged':True,'pauseStable':True,'actualAudioTimeSec':audio_time,'offlineFileUri':True,'noInjectedImage':True};print('offline HTML',embed,'PASS',audio_time,flush=True)
                finally:offline.close()
            context.close()
        finally:browser.close()
    result['browserErrors']=errors;result['externalRequests']=external;result['requestCount']=len(requests);assert not errors,errors;assert not external,external
    (out/'browser-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print('ALL PASS',len(result['cases']),'cases, evidence:',out,flush=True)
if __name__=='__main__':main()
