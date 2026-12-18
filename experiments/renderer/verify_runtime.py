import json,os,pathlib,subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
HERE=pathlib.Path(__file__).resolve().parent; ROOT=HERE.parents[1]; PORT=4786
server=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',str(PORT),'--strictPort'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
try:
 for _ in range(100):
  try:
   urllib.request.urlopen(f'http://127.0.0.1:{PORT}/experiments/renderer/runtime-probe.html',timeout=.5); break
  except: time.sleep(.1)
 else: raise RuntimeError('Vite startup failed')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/tmp/chromium',headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
  page=b.new_page(viewport={'width':1280,'height':960},device_scale_factor=1)
  errors=[];console=[];remote=[]
  page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda e:console.append(e.text) if e.type=='error' else None)
  page.on('request',lambda e: remote.append(e.url) if not e.url.startswith(f'http://127.0.0.1:{PORT}/') and not e.url.startswith('blob:') else None)
  page.goto(f'http://127.0.0.1:{PORT}/experiments/renderer/runtime-probe.html')
  page.wait_for_function('window.__ready===true',timeout=60000)
  result=page.evaluate('probe.run()')
  result.update({'pageErrors':errors,'consoleErrors':console,'remoteRequests':remote,'note':'Provisional whale technique; software GPU, no hardware FPS claim; audio fixture is silence and explicit loud synthetic features, not music analysis.'})
  (HERE/'runtime-verification.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
  print(json.dumps(result,indent=2,ensure_ascii=False))
  expect=[[240,32,48],[32,224,80],[32,80,255],[255,224,48]]
  for i,(actual,want) in enumerate(zip(result['corners'],expect)):assert max(abs(a-b) for a,b in zip(actual,want))<=4,(i,actual,want)
  for id,data in result['changed'].items():
   assert data['zero']==result['original'] and data['max']!=result['original'],(id,data)
   assert data['max']==data['revisit'] and data['max']!=data['later'],(id,data)
   assert data['reduced1']==data['reduced2'] and data['hidden']==result['original'],(id,data)
  assert result['txt']!=result['original']
  assert result['deepFirst']==result['deepBack'] and result['deepFirst']!=result['deepLater']
  assert result['reducedA']==result['reducedB'] and result['reactive']!=result['deepFirst'] and result['withRain']!=result['deepFirst']
  assert result['stats1']['whale']['vertices']>1000 and result['glError']==0
  assert not errors and not console and not remote,(errors,console,remote)
  page.evaluate('probe.screenshotDeep(960,540,3)')
  page.locator('canvas').screenshot(path=str(HERE/'runtime-deep-technical-preview.png'))
  page.evaluate('probe.screenshotDeep(390,844,3)')
  page.locator('canvas').screenshot(path=str(HERE/'runtime-deep-mobile-preview.png'))
  page.evaluate('probe.renderer.dispose()')
  print('PASS core runtime actual pixel checks')
  b.close()
finally:
 server.terminate()
 try: server.wait(timeout=5)
 except subprocess.TimeoutExpired: server.kill()
