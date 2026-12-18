"""Developer smoke through actual built product, no internal project/audio injection.
Requires frozen production dist; independent QA remains separate.
"""
import argparse, io, json, os, pathlib, tempfile, wave, subprocess
from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright, expect
from browser_probe import ROOT, server, click_wav

def tone_wav(path,frequency,duration=6,rate=24000):
    a=np.sin(2*np.pi*frequency*np.arange(round(duration*rate))/rate)*.53
    with wave.open(str(path),'wb') as fp:
        fp.setnchannels(1);fp.setsampwidth(2);fp.setframerate(rate);fp.writeframes((a*32767).astype('<i2').tobytes())
def make_photo(path):
    x=np.linspace(0,1,640)[None,:];y=np.linspace(0,1,360)[:,None]
    Image.fromarray(np.stack(np.broadcast_arrays(20+55*x+15*y,31+42*y+30*x,48+80*y+24*x),axis=2).astype('uint8')).save(path)
def slider_click(page,ratio):
    box=page.get_by_test_id('timeline-seek').bounding_box();assert box
    page.mouse.click(box['x']+8+ratio*(box['width']-16),box['y']+box['height']/2);page.wait_for_timeout(140);return current(page)
def current(page):return float(page.get_by_test_id('timeline-seek').input_value())
def wait_result(page,expected):
    result=page.get_by_test_id('analysis-result');expect(result).to_be_visible(timeout=20000);expect(result).to_contain_text(expected,timeout=20000);return result.inner_text()
def enter(page):
    page.get_by_test_id('enter-editor').click();expect(page.get_by_test_id('editor')).to_be_visible(timeout=20000)
    expect(page.get_by_test_id('editor').locator('[data-render-ready="true"]')).to_be_visible(timeout=30000)
    return page.get_by_test_id('editor').get_by_test_id('live-canvas')
def create(page):
    if page.get_by_test_id('editor').is_visible():
        page.get_by_role('button',name='首页画廊').click();expect(page.get_by_test_id('home')).to_be_visible()
    if not page.get_by_test_id('creation').is_visible():page.get_by_test_id('start-creation').click()
    expect(page.get_by_test_id('creation')).to_be_visible()
def compare_pixels(a,b):
    aa=np.asarray(Image.open(io.BytesIO(a)).convert('RGB')).astype('float32');bb=np.asarray(Image.open(io.BytesIO(b)).convert('RGB')).astype('float32')
    assert aa.shape==bb.shape,(aa.shape,bb.shape);diff=np.abs(aa-bb)
    return {'maeRGB':float(diff.mean()),'pixelsChangedOver3Ratio':float(np.mean(np.max(diff,axis=2)>3)),'maxChannelDelta':float(diff.max()),'shape':aa.shape}
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--dist',default=str(ROOT/'dist'));ap.add_argument('--chromium',default=os.environ.get('CHROMIUM_PATH','/tmp/chromium'));ap.add_argument('--output',default=str(ROOT/'experiments/audio/product-evidence'));args=ap.parse_args();out=pathlib.Path(args.output);out.mkdir(parents=True,exist_ok=True)
    results={'checks':[],'errors':[],'externalRequests':[],'chromium':None}
    def ok(name,details=None):results['checks'].append({'name':name,'pass':True,'details':details});print('PASS',name,flush=True)
    try:
      with tempfile.TemporaryDirectory(prefix='muse-product-audio-') as tmp,server(pathlib.Path(args.dist).resolve()) as base,sync_playwright() as pw:
        tmp=pathlib.Path(tmp);click_wav(tmp/'pulse120.wav',120,6,48000,True);click_wav(tmp/'pulse60.wav',60,12,24000);click_wav(tmp/'pulse150.wav',150,12,44100);click_wav(tmp/'long.wav',90,180,24000)
        tone_wav(tmp/'low.wav',65);tone_wav(tmp/'high.wav',6000);tone_wav(tmp/'silent.wav',0);make_photo(tmp/'photo.png')
        subprocess.run(['ffmpeg','-v','error','-y','-i',str(tmp/'pulse120.wav'),'-c:a','libmp3lame',str(tmp/'pulse120.mp3')],check=True)
        browser=pw.chromium.launch(headless=True,executable_path=args.chromium,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
        results['chromium']=browser.version;page=browser.new_page(viewport={'width':1440,'height':900});page.on('pageerror',lambda e:results['errors'].append(str(e)));page.on('request',lambda req:results['externalRequests'].append(req.url) if not req.url.startswith(base) and not req.url.startswith('blob:') and not req.url.startswith('data:') else None)
        audio_nodes=[];cdp_error=''
        try:
            cdp=page.context.new_cdp_session(page);cdp.on('WebAudio.audioNodeCreated',lambda ev:audio_nodes.append(ev.get('node',{}).get('nodeType','')));cdp.send('WebAudio.enable')
        except Exception as exc:cdp_error=repr(exc)
        page.goto(base+'/index.html',wait_until='domcontentloaded');expect(page.get_by_test_id('home')).to_be_visible(timeout=30000)
        create(page);page.get_by_test_id('image-upload').set_input_files(str(tmp/'photo.png'));page.get_by_test_id('audio-upload').set_input_files(str(tmp/'pulse120.mp3'));txt=wait_result(page,'120 BPM');page.screenshot(path=str(out/'real-audio-import.png'),full_page=True);ok('actual UI local MP3 analysis',txt)
        page.get_by_test_id('audio-upload').set_input_files(str(tmp/'pulse120.wav'));wait_result(page,'120 BPM');expect(page.get_by_text('pulse120.wav',exact=True)).to_be_visible()
        count=lambda:sum('buffersource' in t.lower() for t in audio_nodes)
        source_before=count();canvas=enter(page);expect(page.get_by_test_id('play-pause')).to_have_attribute('aria-label','播放');initial=current(page);page.wait_for_timeout(550);assert abs(current(page)-initial)<.003;assert count()==source_before
        ok('editor does not autoplay',{'time':initial,'sourceNodes':source_before,'cdpError':cdp_error})
        page.get_by_test_id('play-pause').click();expect(page.get_by_test_id('play-pause')).to_have_attribute('aria-label','暂停',timeout=10000);page.wait_for_function("Number(document.querySelector('[data-testid=timeline-seek]').value)>.55",timeout=10000)
        played=current(page);source_after=count()
        if not cdp_error:assert source_after>source_before,(audio_nodes,source_before,source_after)
        page.get_by_test_id('play-pause').click();expect(page.get_by_test_id('play-pause')).to_have_attribute('aria-label','播放');paused=current(page);page.wait_for_timeout(350);assert abs(current(page)-paused)<.004
        ok('explicit user play and pause, actual context nodes + logical clock',{'played':played,'paused':paused,'sourceNodesAfter':source_after,'nodeTypes':audio_nodes})
        t=slider_click(page,.41);assert 1.9<t<3.0;ok('paused native seek and actual same-time canvas',{'seek':t,'pixels':compare_pixels(canvas.screenshot(),canvas.screenshot())})
        page.get_by_test_id('loop').click();expect(page.get_by_test_id('loop')).to_have_attribute('aria-pressed','true');close=slider_click(page,.97);assert close>5.6
        page.get_by_test_id('play-pause').click();page.wait_for_function("Number(document.querySelector('[data-testid=timeline-seek]').value)<1.2&&document.querySelector('[data-testid=play-pause]').getAttribute('aria-label')==='暂停'",timeout=12000);wrapped=current(page);page.get_by_test_id('play-pause').click();ok('actual whole-track loop wraps source clock',{'nearEnd':close,'wrapped':wrapped})
        page.get_by_test_id('undo').click();expect(page.get_by_test_id('loop')).to_have_attribute('aria-pressed','false');slider_click(page,.97);page.get_by_test_id('play-pause').click();expect(page.get_by_test_id('play-pause')).to_have_attribute('aria-label','暂停',timeout=10000);expect(page.get_by_test_id('play-pause')).to_have_attribute('aria-label','播放',timeout=12000);end=current(page);assert end>=5.95,end;ok('undo loop synchronizes actual transport',{'actualEnd':end})
        create(page);page.get_by_test_id('audio-upload').set_input_files(str(tmp/'long.wav'));expect(page.get_by_test_id('skip-analysis')).to_be_visible(timeout=15000);page.get_by_test_id('audio-upload').set_input_files(str(tmp/'pulse60.wav'));page.get_by_test_id('audio-upload').set_input_files(str(tmp/'pulse150.wav'));txt=wait_result(page,'150 BPM');expect(page.get_by_text('pulse150.wav',exact=True)).to_be_visible();page.wait_for_timeout(900);expect(page.get_by_test_id('analysis-result')).to_contain_text('150 BPM');ok('rapid stale analysis replacement latest file wins',txt)
        page.get_by_test_id('image-upload').set_input_files(str(tmp/'photo.png'));page.get_by_test_id('audio-upload').set_input_files(str(tmp/'long.wav'));page.get_by_test_id('skip-analysis').click(timeout=20000);txt=wait_result(page,'已跳过');assert '不会伪造音乐特征' in txt;canvas=enter(page);expect(page.get_by_text('未分析 · 环境动画',exact=True)).to_be_visible();page.get_by_test_id('play-pause').click();page.wait_for_function("Number(document.querySelector('[data-testid=timeline-seek]').value)>.25",timeout=10000);page.get_by_test_id('play-pause').click();ok('cancel-and-skip retains real audio, no fabricated visual features')
        scene={}
        for name,text in [('low','100 / 0 / 0%'),('high','0 / 0 / 100%'),('silent','0 / 0 / 0%')]:
            create(page);page.get_by_test_id('audio-upload').set_input_files(str(tmp/f'{name}.wav'));txt=wait_result(page,text);canvas=enter(page);t=slider_click(page,.5);page.wait_for_timeout(250);img=canvas.screenshot();(out/f'scene-{name}.png').write_bytes(img);scene[name]={'time':t,'analysisUI':txt,'image':img}
        assert abs(scene['low']['time']-scene['high']['time'])<.002 and abs(scene['silent']['time']-scene['low']['time'])<.002,{k:x['time'] for k,x in scene.items()}
        lh=compare_pixels(scene['low']['image'],scene['high']['image']);ls=compare_pixels(scene['low']['image'],scene['silent']['image']);assert lh['maeRGB']>.01 or ls['maeRGB']>.01,(lh,ls)
        ok('actual primary scene low/high/silent audio at same observed position',{'inputs':{k:{'time':v['time'],'analysisUI':v['analysisUI']} for k,v in scene.items()},'lowVsHigh':lh,'lowVsSilent':ls})
        assert not results['errors'],results['errors'];assert not results['externalRequests'],results['externalRequests'];ok('no page errors or external network requests');browser.close()
    except BaseException as exc:results['failure']=repr(exc);raise
    finally:(out/'product-audio-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
    print(json.dumps({'checksPassed':len(results['checks']),'browser':results['chromium']},ensure_ascii=False));return 0
if __name__=='__main__':raise SystemExit(main())
