#!/usr/bin/env python3
"""Actual Chromium local database / decoded media / export consistency tests for v0.3."""
from __future__ import annotations
import argparse,contextlib,json,os,pathlib,socket,subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
HERE=pathlib.Path(__file__).resolve().parent;ROOT=HERE.parents[1]
@contextlib.contextmanager
def server(out):
 with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 with (out/'vite.log').open('w') as log:
  proc=subprocess.Popen([str(ROOT/'node_modules/.bin/vite'),'--config','tests/storage/vite.browser.config.ts','--port',str(port),'--strictPort'],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT)
  try:
   origin=f'http://127.0.0.1:{port}';url=origin+'/tests/storage/browser-harness.html'
   for _ in range(100):
    if proc.poll() is not None:raise RuntimeError('Vite stopped; inspect vite.log')
    try:
     with urllib.request.urlopen(url,timeout=.5) as r:
      if r.status==200:break
    except Exception:time.sleep(.15)
   else:raise RuntimeError('Vite timeout')
   yield origin,url
  finally:
   proc.terminate()
   try:proc.wait(timeout=5)
   except subprocess.TimeoutExpired:proc.kill();proc.wait()

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--out',default=str(HERE/'evidence'));ap.add_argument('--chromium',default=os.environ.get('CHROMIUM_PATH','/tmp/chromium'));args=ap.parse_args();out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
 result={'scope':'Production local IDB/project file + actual image/audio decode and same production WebGL exporter; isolated Chromium origin, not editor UI acceptance','cases':{}};errors=[];external=[]
 with sync_playwright() as p,server(out) as (origin,url):
  browser=p.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist']);context=browser.new_context();page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) and not r.url.startswith('http://127.0.0.1:') else None)
  try:
   page.goto(url);page.wait_for_function('Boolean(window.probe)');initial=page.evaluate('probe.initial()');result['cases']['save-autosave-portable']=initial;print('save + autosave + portable actual decoded assets PASS',initial['stats'],flush=True)
   page.reload();page.wait_for_function('Boolean(window.probe)');restored=page.evaluate('expected=>probe.reloadCheck(expected)',initial['renderBefore']['sha256']);result['cases']['actual-refresh-open']=restored;print('actual page refresh/reopen + renderer PNG SHA identical + skipped analysis state PASS',restored['renderAfter']['sha256'],flush=True)
   r=page.evaluate('probe.concurrencyAndRecovery()');result['cases']['concurrency-atomic-abort-corrupt-recovery-delete']=r;print('CAS stale + actual transaction abort after new Blob put + missing asset recovery as copy + referenced blob GC PASS',r['recoveredFrom'],flush=True)
   retention=page.evaluate('probe.retention()');result['cases']['revision-retention-gc']=retention;print('retention newest 6 + manual checkpoint + GC PASS',retention['stats']['revisionNumbers'],flush=True)
   base=page.evaluate('probe.quotaBase()');cdp=context.new_cdp_session(page);quota=None
   try:
    # Use actual Chromium storage quota override, never mock the product put().
    requested=int(base.get('estimate',{}).get('usage',0))+65536;before_cdp=cdp.send('Storage.getUsageAndQuota',{'origin':origin});cdp.send('Storage.overrideQuotaForOrigin',{'origin':origin,'quotaSize':requested});after_cdp=cdp.send('Storage.getUsageAndQuota',{'origin':origin});quota=page.evaluate('probe.quotaFail()');quota['requestedQuota']=requested;quota['before']=base;quota['cdpBefore']=before_cdp;quota['cdpAfter']=after_cdp
    if (quota.get('actualError') or {}).get('code')=='quota' and quota['head']['revision']==0 and quota['stats']['blobs']==0 and quota['stats']['revisions']==1:quota['status']='passed';print('actual Chromium quota exceeded + head/Blob transaction rollback PASS',quota['actualError']['code'],flush=True)
    else:quota['status']='not-verified';quota['reason']='Chromium quota override did not produce expected quota rejection';print('quota NOT VERIFIED',quota.get('actualError'),quota.get('head'),flush=True)
   except Exception as e:quota={'status':'not-verified','reason':str(e),'before':base};print('quota override unavailable:',e,flush=True)
   finally:
    try:cdp.send('Storage.overrideQuotaForOrigin',{'origin':origin})
    except Exception:pass
   result['cases']['quota']=quota
   fault=page.evaluate('probe.quotaFault()');assert fault['status']=='typed-quota-fault-injected-real-db-rollback';result['cases']['quotaFaultInjection']=fault;print('quota-named fault injected after real Blob put + DB rollback PASS (not physical disk exhaustion)',flush=True)
  finally:context.close();browser.close()
 result['pageErrors']=errors;result['externalRequests']=external;assert not errors,errors;assert not external,external
 (out/'storage-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print('PASS core real browser cases 4/4 + quota error-path fault injection; physical quota',result['cases']['quota']['status'],'zero external/pageerror',flush=True)
if __name__=='__main__':main()
