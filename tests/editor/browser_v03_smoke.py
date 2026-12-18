"""Actual development acceptance path; independent QA is separate."""
from pathlib import Path
import argparse,threading,functools,json,base64,hashlib,time
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
p=argparse.ArgumentParser();p.add_argument('--dist',default='/tmp/muse-editor-v03-dev');p.add_argument('--output',default='qa/evidence/v0.3/editor-smoke');args=p.parse_args()
out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(Path(args.dist).resolve())))
threading.Thread(target=srv.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(srv.server_port)+'/'
for name,color in [('base',(15,53,63)),('overlay',(170,81,55))]:
 im=Image.new('RGB',(400,260),color);d=ImageDraw.Draw(im);d.rectangle((5,5,140,130),fill='#e2c7ab');d.ellipse((228,90,370,238),fill='#6ecaba');im.save(out/(name+'.png'))
r={'checks':[],'errors':[]};defErr=None
def ok(name,detail=None):r['checks'].append({'name':name,'detail':detail});print('PASS',name,flush=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
 pg=b.new_page(viewport={'width':1366,'height':768},accept_downloads=True);pg.on('pageerror',lambda e:r['errors'].append(str(e)));pg.on('console',lambda m:r['errors'].append(m.text) if m.type=='error' else None)
 tid=lambda s:pg.get_by_test_id(s)
 def ready():expect(pg.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=18000);pg.wait_for_timeout(120)
 def snap(name):pg.screenshot(path=str(out/(name+'.jpg')),quality=88)
 def hashpx():
  pg.wait_for_timeout(150);return hashlib.sha256(tid('live-canvas').evaluate("e=>e.toDataURL()").encode()).hexdigest()
 def num(s):return float(tid(s).input_value())
 def setv(s,v):tid(s).fill(str(v));tid(s).press('Tab');pg.wait_for_timeout(80)
 def saved():expect(tid('save-status')).to_contain_text('已保存',timeout=20000)
 def state():return pg.evaluate("""async()=>{const db=await new Promise((r,j)=>{const q=indexedDB.open('musecanvas-projects-v1');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});const tx=db.transaction(['heads','revisions'],'readonly');const rows=await Promise.all(['heads','revisions'].map(s=>new Promise((r,j)=>{const q=tx.objectStore(s).getAll();q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)})));db.close();return rows}""")
 try:
  pg.goto(url);tid('start-creation').click();tid('image-upload').set_input_files(str(out/'base.png'));expect(pg.locator('.material-photo')).to_be_visible();setv('project-title','编辑器验收')
  tid('enter-editor').click();expect(tid('editor')).to_be_visible();ready();saved();snap('01-image-workspace');ok('real photo project auto-saved')
  base=hashpx();tid('add-image-file').set_input_files(str(out/'overlay.png'));expect(pg.locator('.studio-layer-row')).to_have_count(2);ready();saved()
  layer_id=pg.locator('.studio-layer-row.selected').get_attribute('data-layer-id');assert layer_id
  initial_x=num('transform-x');initial_y=num('transform-y');assert hashpx()!=base;ok('actual image layer and real raster')
  tid('snap-toggle').click();bb=tid('selection-box-'+layer_id).bounding_box();assert bb
  cx=bb['x']+bb['width']/2;cy=bb['y']+bb['height']/2;before=hashpx()
  pg.mouse.move(cx,cy);pg.mouse.down();pg.mouse.move(cx+43,cy+25,steps=7);pg.mouse.up()
  assert num('transform-x')>initial_x and num('transform-y')>initial_y,(num('transform-x'),num('transform-y'),initial_x,initial_y)
  moved=hashpx();assert moved!=before;tid('undo').click();assert abs(num('transform-x')-initial_x)<.1;assert hashpx()==before;tid('redo').click();assert hashpx()==moved;ok('drag real transform + one undo/redo')
  snap('02-layer-transform')
  handle=tid('resize-se').bounding_box();assert handle;hw=num('transform-width');hh=num('transform-height')
  x=handle['x']+handle['width']/2;y=handle['y']+handle['height']/2;pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+25,y+22,steps=5);pg.mouse.up()
  assert num('transform-width')>hw and abs(num('transform-width')/num('transform-height')-hw/hh)<.005;ok('corner resize keeps image aspect')
  rot=tid('rotate-handle').bounding_box();assert rot;rx=rot['x']+rot['width']/2;ry=rot['y']+rot['height']/2;pg.mouse.move(rx,ry);pg.mouse.down();pg.mouse.move(rx+40,ry+14,steps=4);pg.mouse.up();assert abs(num('transform-rotation'))>1;ok('rotation handle')
  h=hashpx();tid('zoom-in').click();tid('tool-pan').click();rb=tid('stage-overlay').bounding_box();pg.mouse.move(rb['x']+rb['width']/2,rb['y']+rb['height']/2);pg.mouse.down();pg.mouse.move(rb['x']+rb['width']/2+40,rb['y']+rb['height']/2+10,steps=5);pg.mouse.up();tid('zoom-reset').click();assert hashpx()==h;ok('editor-only zoom and pan do not mutate raster')
  tid('add-text').click();expect(tid('text-content')).to_be_visible();tid('text-content').fill('MuseCanvas / 真实文字');tid('text-content').press('Tab');setv('text-fontSize',72);text_id=pg.locator('.studio-layer-row.selected').get_attribute('data-layer-id');assert text_id
  tid('timeline-seek').fill('0');setv('transform-x',300);tid('key-transform-x').click();tid('timeline-seek').fill('10');setv('transform-x',900);tid('timeline-seek').fill('5');pg.wait_for_timeout(100);assert abs(num('transform-x')-600)<.1,num('transform-x');ok('text layer, true interpolated transform x=600 at 5s')
  snap('03-text-keyframes')
  markers=pg.locator('.timeline-key');expect(markers).to_have_count(2);markers.last.click();expect(tid('keyframe-editor')).to_be_visible();setv('key-time',12);tid('key-easing').select_option('ease-in');saved();heads,revs=state();head=heads[0];row=next(a for a in revs if a['revision']==head['revision'] and a['id']==head['id']);frames=row['project']['tracks'][0]['frames'];assert [f['time'] for f in frames]==[0,12],frames;ok('keyframe time/easing persisted to actual IDB')
  tid('duplicate-layer').click();expect(pg.locator('.studio-layer-row')).to_have_count(4);tid('layer-down').click();saved();dup=pg.locator('.studio-layer-row.selected').get_attribute('data-layer-id');tid('lock-'+dup).click();expect(tid('transform-x')).to_be_disabled();tid('lock-'+dup).click();ok('duplicate animation layer, reorder and lock')
  tid('save-project').click();saved();tid('timeline-seek').fill('4');tid('save-project').click();saved();before=hashpx();pid=state()[0][0]['id']
  with pg.expect_download(timeout=20000) as d:tid('download-project').click()
  d.value.save_as(str(out/'saved.musecanvas'));assert (out/'saved.musecanvas').read_bytes().startswith(b'MCANVAS\0');ok('actual portable project file')
  pg.get_by_role('button',name='返回首页',exact=True).click();expect(tid('home')).to_be_visible();tid('open-'+pid).click();expect(tid('editor')).to_be_visible(timeout=20000);ready();assert hashpx()==before;ok('reopen exact authored pixels')
  pg.get_by_role('button',name='返回首页',exact=True).click();expect(tid('home')).to_be_visible();tid('project-file-input').set_input_files(str(out/'saved.musecanvas'));expect(tid('editor')).to_be_visible(timeout=20000);ready();saved();assert hashpx()==before;assert len(state()[0])==2;ok('portable import new ID, exact pixels')
  snap('04-restored')
  pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(150);assert pg.evaluate('document.documentElement.scrollWidth')<=391;pg.get_by_role('button',name='展开轨道').click();assert pg.locator('.timeline-key').first.is_visible();snap('05-mobile');ok('390 mobile timeline expand with no overflow')
  assert not r['errors'],r['errors']
 except Exception as e:
  defErr=repr(e);r['failure']=defErr
  try:snap('failure');(out/'failure.txt').write_text(pg.locator('body').inner_text(),encoding='utf8')
  except:pass
 finally:
  (out/'results.json').write_text(json.dumps(r,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(r,ensure_ascii=False,indent=2),flush=True);b.close()
srv.shutdown()
if defErr:raise SystemExit(1)
