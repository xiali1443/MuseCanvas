#!/usr/bin/env python3
"""Run actual production renderer + exporter; decode real PNG/JPG/GIF and compare renderer readback."""
from __future__ import annotations
import argparse,base64,contextlib,json,os,pathlib,socket,subprocess,time,urllib.request,hashlib
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
HERE=pathlib.Path(__file__).resolve().parent;ROOT=HERE.parents[1]
@contextlib.contextmanager
def server(out):
 with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 with (out/'vite.log').open('w') as log:
  proc=subprocess.Popen([str(ROOT/'node_modules/.bin/vite'),'--config','tests/export/vite.browser.config.ts','--port',str(port),'--strictPort'],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT)
  try:
   url=f'http://127.0.0.1:{port}/tests/export/browser-harness.html'
   for _ in range(100):
    if proc.poll() is not None:raise RuntimeError('Vite stopped; inspect vite.log')
    try:
     with urllib.request.urlopen(url,timeout=.5) as r:
      if r.status==200:break
    except Exception:time.sleep(.15)
   else:raise RuntimeError('Vite timeout')
   yield url
  finally:
   proc.terminate()
   try:proc.wait(timeout=5)
   except subprocess.TimeoutExpired:proc.kill();proc.wait()

def compare(a,b):
 x=np.asarray(a.convert('RGB')).astype(np.int16);y=np.asarray(b.convert('RGB')).astype(np.int16);diff=np.abs(x-y)
 return {'meanAbsRGB':float(diff.mean()),'p95AbsRGB':float(np.percentile(diff,95)),'maxAbsRGB':int(diff.max())}

def inspect(path,rec,references=None):
 with Image.open(path) as im:
  fmt=rec['mimeType'].split('/')[1];assert im.format.lower()==('jpeg' if fmt=='jpeg' else fmt)
  assert im.size==(rec['width'],rec['height']);assert im.n_frames==rec['frameCount'] if getattr(im,'is_animated',False) else rec['frameCount']==1
  first=im.convert('RGBA');pix=np.asarray(first);assert pix[:,:,:3].std()>3,(path,'uniform blank frame')
  hashes=set();dur=[];frames=getattr(im,'n_frames',1);loop=im.info.get('loop');deltas=[];previous=None
  for i in range(frames):
   im.seek(i);im.load();rgb=np.asarray(im.convert('RGB'));hashes.add(hashlib.sha256(rgb.tobytes()).hexdigest());dur.append(im.info.get('duration',0))
   if previous is not None:deltas.append(float(np.abs(rgb.astype(np.int16)-previous.astype(np.int16)).mean()))
   previous=rgb
  assert frames==rec['frameCount'];assert len(hashes)>=max(1,frames//2),(path,'not true changing frames',len(hashes),frames)
  if frames>1:assert abs(sum(dur)-rec['durationMs'])<=10 and loop==0,(sum(dur),rec['durationMs'],loop)
  info={'format':im.format,'frames':frames,'uniqueFrames':len(hashes),'durationMs':sum(dur),'loop':loop,'pixelStd':float(pix[:,:,:3].std()),'maxMeanAdjacentRGBChange':max(deltas,default=0),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'size':list(im.size),'fileBytes':path.stat().st_size}
  if references:
   records=[]
   for index,refpath in references:
    im.seek(index);im.load()
    with Image.open(refpath) as ref:
     assert ref.size==im.size;metrics=compare(im,ref)
    mae=metrics['meanAbsRGB'];assert mae < (1.0 if fmt=='png' else 14),(path,'render/export pixel mismatch',index,mae)
    records.append({'index':index,**metrics})
   info['sampledVsDirectRenderer']=records
  return info

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--out',default=str(HERE/'evidence'));ap.add_argument('--chromium',default=os.environ.get('CHROMIUM_PATH','/tmp/chromium'));args=ap.parse_args();out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
 result={'scope':'Production renderAt / readFrame / exportProjectMedia integration, actual PCM analysis, not final six template acceptance','cases':{}};errors=[];external=[]
 with sync_playwright() as p,server(out) as url:
  browser=p.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist']);context=browser.new_context();page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) and not r.url.startswith('http://127.0.0.1:') else None)
  try:
   page.goto(url);page.wait_for_function('Boolean(window.probe)',timeout=30000)
   for kind,fmt,long_side in [('scene','png',1920),('scene','jpg',1920),('scene','gif',360),('image','png',1920),('image','gif',360)]:
    name=f'{kind}-{fmt}';rec=page.evaluate('args=>probe.exportOne(...args)',[kind,fmt,long_side]);path=out/(name+'.'+fmt);path.write_bytes(base64.b64decode(rec.pop('artifact')));refs=[]
    for ref in rec.pop('references'):
     refpath=out/(f"{name}-direct-{ref['index']:03}.png");refpath.write_bytes(base64.b64decode(ref['b64']));refs.append((ref['index'],refpath))
    info=inspect(path,rec,refs);assert rec['energyRange']['max']>0,'missing actual audio energy';result['cases'][name]={'decode':info,'api':rec};print(name,'PASS',info['frames'],info['durationMs'],info.get('sampledVsDirectRenderer'),round(rec['elapsedMs']),'ms',flush=True)
   cancel=page.evaluate('probe.cancel()');assert cancel['rejected']=='AbortError' and not any(e['phase']=='complete' for e in cancel['events']);result['cases']['cancel']=cancel;print('cancel PASS',flush=True)
  finally:context.close();browser.close()
 result['pageErrors']=errors;result['externalRequests']=external;assert not errors,errors;assert not external,external
 (out/'actual-export-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print('ALL PASS',len(result['cases']),flush=True)
if __name__=='__main__':main()
