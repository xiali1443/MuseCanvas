"""Build/serve isolated Vite audio POC, upload actual local files and test Chromium audio graph.
Only original synthetic fixtures in a temporary directory. JSON and actual screenshot evidence.
"""
import argparse, contextlib, http.server, json, math, os, pathlib, socket, subprocess, tempfile, threading, time, wave
from functools import partial
from playwright.sync_api import sync_playwright
import numpy as np
ROOT=pathlib.Path(__file__).resolve().parents[2]

def click_wav(path,bpm,seconds=12,rate=44100,stereo=False):
    n=round(seconds*rate); signal=np.zeros(n,dtype=np.float64)
    onset=[]; t=.33
    while t<seconds-.15:
        onset.append(t); start=round(t*rate); stop=min(n,start+round(.10*rate)); s=np.arange(stop-start)/rate
        signal[start:stop] += .49*np.minimum(1,s/.003)*np.exp(-s*45)*(np.sin(2*np.pi*(180*s-200*s*s))+.25*np.sin(2*np.pi*2100*s)+.15*np.sin(2*np.pi*6100*s))
        t+=60/bpm
    pcm=np.clip(signal,-1,1)
    if stereo: pcm=np.column_stack((pcm,-pcm*.65))
    with wave.open(str(path),'wb') as fp:
        fp.setnchannels(2 if stereo else 1);fp.setsampwidth(2);fp.setframerate(rate);fp.writeframes((pcm*32767).astype('<i2').tobytes())
    return onset

class QuietHTTP(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

@contextlib.contextmanager
def server(dist):
    httpd=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHTTP,directory=str(dist)))
    thread=threading.Thread(target=httpd.serve_forever,daemon=True);thread.start()
    try:yield f'http://127.0.0.1:{httpd.server_port}'
    finally:httpd.shutdown();httpd.server_close();thread.join(timeout=2)

def snapshot(page):return page.evaluate('window.__museAudioProbe.snapshot()')
def await_state(page,state,timeout=20000):
    page.wait_for_function('s=>document.querySelector("#status").dataset.state===s',arg=state,timeout=timeout)
    return snapshot(page)
def upload(page,path,expected='ready',timeout=20000):
    page.locator('#file').set_input_files(str(path));return await_state(page,expected,timeout)
def sample(page,t):return page.evaluate('t=>window.__museAudioProbe.sample(t)',t)
def click_slider(page,ratio):
    box=page.locator('#seek').bounding_box();assert box is not None
    page.mouse.click(box['x']+9+ratio*(box['width']-18),box['y']+box['height']/2)

def main():
    p=argparse.ArgumentParser();p.add_argument('--chromium',default=os.environ.get('CHROMIUM_PATH','/tmp/chromium'));p.add_argument('--output',default=str(ROOT/'experiments/audio/evidence'));p.add_argument('--no-build',action='store_true');args=p.parse_args();out=pathlib.Path(args.output);out.mkdir(parents=True,exist_ok=True)
    if not args.no_build:subprocess.run([str(ROOT/'node_modules/.bin/vite'),'build','--config','experiments/audio/vite.config.ts'],cwd=ROOT,check=True)
    results={'chromium':None,'viewport':[1280,900],'codec':[],'tempoFixtures':[],'checks':[],'errors':[],'externalRequests':[]}
    def ok(name,details=None):results['checks'].append({'name':name,'pass':True,'details':details});print('PASS',name,flush=True)
    try:
      with tempfile.TemporaryDirectory(prefix='muse-audio-') as tmp, server(ROOT/'experiments/audio/dist') as base, sync_playwright() as pw:
        tmp=pathlib.Path(tmp); onsets={}
        for bpm,rate in [(60,24000),(90,44100),(120,48000),(150,44100)]:
            path=tmp/f'{bpm}.wav';onsets[bpm]=click_wav(path,bpm,12,rate,bpm==120)
        # Real compressed media locally encoded from the same independently known pulse track.
        for extension,codec in [('mp3','libmp3lame'),('ogg','libvorbis')]:
            subprocess.run(['ffmpeg','-v','error','-y','-i',str(tmp/'120.wav'),'-c:a',codec,str(tmp/f'120.{extension}')],check=True)
        click_wav(tmp/'long.wav',90,180,24000)
        subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','601','-c:a','libmp3lame','-b:a','8k',str(tmp/'oversize-duration.mp3')],check=True)
        (tmp/'invalid.mp3').write_bytes(b'not audio. MuseCanvas malformed fixture')
        browser=pw.chromium.launch(headless=True,executable_path=args.chromium,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
        results['chromium']=browser.version
        page=browser.new_page(viewport={'width':1280,'height':900})
        page.on('pageerror',lambda error:results['errors'].append(str(error)))
        page.on('request',lambda req:results['externalRequests'].append(req.url) if not req.url.startswith(base) and not req.url.startswith('data:') and not req.url.startswith('blob:') else None)
        page.goto(base+'/experiments/audio/index.html',wait_until='networkidle')
        for bpm in [60,90,120,150]:
            snap=upload(page,tmp/f'{bpm}.wav');a=snap['analysis'];error=abs(a['bpm']-bpm)/bpm if a['bpm'] is not None else math.inf
            mae=sum(min(abs(actual-expected) for expected in onsets[bpm]) for actual in a['beats'])/max(1,len(a['beats']))
            record={'expected':bpm,'actual':a['bpm'],'relativeError':error,'confidence':a['confidence'],'meanOnsetErrorMs':mae*1000,'decoded':snap['decoded'],'analysisRate':a['analysisRate'],'processingMs':snap['loadMs']};results['tempoFixtures'].append(record)
            assert error<=.03 and a['confidence']>.6 and mae<.08,record
            assert snap['decoded']['sampleRate']==48000 and a['analysisRate']==24000
            fractions=[x['fraction'] for x in snap['progress']];assert fractions[-1]==1 and all(a<=b+1e-12 for a,b in zip(fractions,fractions[1:]))
            ok(f'actual file input WAV {bpm} BPM',record)
        for codec in ['mp3','ogg']:
            snap=upload(page,tmp/f'120.{codec}');a=snap['analysis'];error=abs(a['bpm']-120)/120 if a['bpm'] is not None else math.inf
            rec={'format':codec,'decoded':snap['decoded'],'bpm':a['bpm'],'confidence':a['confidence'],'processingMs':snap['loadMs']};results['codec'].append(rec)
            assert error<=.03 and snap['decoded']['duration']>11.8,rec;ok(f'actual compressed {codec} decode',rec)
        s=upload(page,tmp/'120.wav');assert s['analysis']['bpm']==120
        assert any(x['phase']=='cache' for x in s['progress']),s['progress'];assert not any(x['phase']=='spectrum' for x in s['progress']);ok('SHA-256 keyed local analysis cache avoids repeat DSP')
        fixed=sample(page,3.1234);assert sample(page,3.1234)==fixed
        # Real native slider click and repeated fixed-time queries, not artificial clock values.
        click_slider(page,.31);p0=snapshot(page)['transport']['currentTime'];assert 3.3<p0<4.2
        click_slider(page,.84);p1=snapshot(page)['transport']['currentTime'];assert p1>9.2
        click_slider(page,.04);assert snapshot(page)['transport']['currentTime']<.8
        assert sample(page,3.1234)==fixed;ok('native seek and deterministic fixed-time sampling',{'seek0':p0,'seek1':p1})
        # Begin at zero using actual keyboard navigation and user Play button.
        page.locator('#seek').focus();page.keyboard.press('Home');page.locator('#play').click()
        page.wait_for_function("window.__museAudioProbe.snapshot().transport.state==='playing'")
        page.wait_for_timeout(3150);s=snapshot(page);assert s['transport']['currentTime']>2.6
        result={'tapSupported':s['tapSupported'],'tapError':s['tapError'],'clock':s['transport'],'eventCount':len(s['audioEvents'])}
        assert s['tapSupported'],s['tapError']
        assert len(s['audioEvents'])>=4,s['audioEvents']
        # AudioWorklet reports actual PCM threshold timestamps. Compare measured
        # asset positions to detected beat time and absolute-time visual pulse peak.
        result['measuredAlignment']=page.evaluate('''()=>{const p=window.__museAudioProbe,s=p.snapshot();return s.audioEvents.map(e=>{let closest=Math.min(...s.analysis.beats.map(b=>Math.abs(b-e.assetSec)));let best={t:e.assetSec,v:-1};for(let dt=-.035;dt<=.095;dt+=.005){const t=e.assetSec+dt,v=p.sample(t).beatPulse;if(v>best.v)best={t,v};}return {assetSec:e.assetSec,nearestAnalysisBeatMs:closest*1000,visualPulsePeakMs:(best.t-e.assetSec)*1000,pulse:best.v};});}''')
        assert all(e['nearestAnalysisBeatMs']<=80 for e in result['measuredAlignment']),result
        assert all(abs(e['visualPulsePeakMs'])<=80.01 for e in result['measuredAlignment']),result
        page.screenshot(path=str(out/'audio-playing.jpg'),type='jpeg',quality=88,full_page=True)
        ok('actual audio graph vs decoded analysis + envelope alignment (not physical A/V latency)',result)
        page.locator('#pause').click();at=snapshot(page)['transport']['currentTime'];page.wait_for_timeout(320);assert abs(snapshot(page)['transport']['currentTime']-at)<1e-7
        page.locator('#play').click();page.wait_for_timeout(420);assert snapshot(page)['transport']['currentTime']>at+.2
        for ratio in [.18,.75,.26,.57]:click_slider(page,ratio)
        after=snapshot(page)['transport']['currentTime'];assert 6.3<after<7.5;page.locator('#pause').click();ok('pause/resume and rapid playback seek',{'pausedAt':at,'afterScrub':after})
        # Regression: previous end=1; first draft start=1.2 is temporarily invalid.
        # Fill end and click enable ONCE without explicit blur/Tab. Do not use
        # Playwright .check(), which may obscure a first-click issue by retrying.
        page.locator('#loop-start').fill('1.2');page.locator('#loop-end').fill('1.8');y_before=page.locator('#loop').bounding_box()['y'];page.locator('#loop').click();y_after=page.locator('#loop').bounding_box()['y'];assert abs(y_after-y_before)<.1,(y_before,y_after)
        region=snapshot(page)['transport']['loop'];assert page.locator('#loop').is_checked() and region=={'enabled':True,'start':1.2,'end':1.8},region
        ok('temporary invalid loop draft consumes no first-click toggle',{'region':region,'checkboxYBefore':y_before,'checkboxYAfter':y_after})
        # Editing an active region to an invalid draft preserves prior committed loop.
        page.locator('#loop-start').fill('2.0');page.locator('#loop-end').focus();assert snapshot(page)['transport']['loop']==region and page.locator('#loop').is_checked()
        page.locator('#loop-start').fill('1.2');page.locator('#loop-end').focus();assert snapshot(page)['transport']['loop']==region
        page.locator('#play').click()
        sequence=[]
        for _ in range(15):page.wait_for_timeout(170);sequence.append(snapshot(page)['transport']['currentTime'])
        assert all(1.2<=x<1.8 for x in sequence),sequence;assert any(b<a-.15 for a,b in zip(sequence,sequence[1:])),sequence
        page.locator('#pause').click();page.locator('#loop').uncheck();ok('real AudioBufferSource loop interval',{'sequence':sequence})
        upload(page,tmp/'invalid.mp3','error');assert '无法解码音频' in snapshot(page)['error'];ok('malformed compressed file errors clearly')
        upload(page,tmp/'oversize-duration.mp3','error');assert '600 秒' in snapshot(page)['error'];ok('compressed duration metadata precheck rejects >600s before decode')
        page.locator('#file').set_input_files(str(tmp/'long.wav'));page.wait_for_function("document.querySelector('#phase').textContent==='spectrum'&&document.querySelector('#status').dataset.state==='loading'",timeout=20000)
        page.locator('#cancel').click();c=await_state(page,'cancelled');page.wait_for_timeout(400);assert snapshot(page)['analysis'] is None and snapshot(page)['state']=='cancelled';ok('terminate actual DSP worker during spectrum computation',{'progress':c['progress'][-3:]})
        # First-time original synthesis also runs in an abortable Worker.
        page.locator('#demo').click();page.wait_for_function("document.querySelector('#phase').textContent==='synthesize'&&document.querySelector('#status').dataset.state==='loading'")
        page.locator('#cancel').click();await_state(page,'cancelled');page.wait_for_timeout(250);assert snapshot(page)['analysis'] is None and snapshot(page)['state']=='cancelled';ok('cancel original demo generation Worker without stale restore')
        page.locator('#demo').click();s=await_state(page,'ready',30000);assert abs(s['decoded']['duration']-30)<.001 and s['decoded']['channels']==2 and s['analysis']['frames']>10000 and abs(s['analysis']['bpm']-96)/96<=.03
        page.screenshot(path=str(out/'audio-demo.jpg'),type='jpeg',quality=88,full_page=True);ok('recover after cancel; original local 30s example WAV',{'decoded':s['decoded'],'analysis':s['analysis']})
        assert not results['errors'],results['errors'];assert not results['externalRequests'],results['externalRequests'];ok('zero JS page errors and external requests')
        browser.close()
    except BaseException as exc:
      results['failure']=repr(exc);raise
    finally:
      (out/'browser-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
    print(json.dumps({'checksPassed':len(results['checks']),'browser':results['chromium']},ensure_ascii=False));return 0
if __name__=='__main__':raise SystemExit(main())
