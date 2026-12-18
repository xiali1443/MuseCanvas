#!/usr/bin/env python3
"""Generate an actual v0.3 saved deep-sea bundle through the previous frozen UI.
The old project's authored content is real UI output, not a fabricated JSON fixture.
"""
import argparse,base64,functools,hashlib,http.server,json,threading,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from PIL import Image
from browser_evidence import freeze_manifest
sys.path.insert(0,str(Path(__file__).parents[1]/"acceptance"))
from project_bundle_oracle import parse
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
p=argparse.ArgumentParser();p.add_argument("--dist",type=Path,required=True);p.add_argument("--output",type=Path,required=True);p.add_argument("--chromium",default="/tmp/chromium");a=p.parse_args();a.dist=a.dist.resolve();a.output=a.output.resolve();a.output.mkdir(parents=True,exist_ok=True)
server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=str(a.dist)));threading.Thread(target=server.serve_forever,daemon=True).start();base=f"http://127.0.0.1:{server.server_port}/"
def tid(pg,id):return pg.get_by_test_id(id)
def ready(pg):
 expect(pg.locator(".live-canvas-host")).to_have_attribute("data-render-ready","true",timeout=60000);pg.wait_for_timeout(200)
def digest(f):return hashlib.sha256(f.read_bytes()).hexdigest()
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=a.chromium,headless=True,args=["--no-sandbox","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"])
  ctx=browser.new_context(viewport={"width":1366,"height":768},device_scale_factor=1,accept_downloads=True);page=ctx.new_page();remote=[];errors=[]
  page.on("pageerror",lambda e:errors.append(str(e)));page.on("request",lambda r:remote.append(r.url) if not r.url.startswith((base,"blob:","data:")) else None)
  page.goto(base);ready(page)
  # v0.3 only, historical default example/scene.
  tid(page,"start-creation").click();expect(tid(page,"creation")).to_be_visible()
  tid(page,"project-title").fill("QA v0.3 historical project")
  tid(page,"enter-editor").click();expect(tid(page,"editor")).to_be_visible(timeout=60000);ready(page)
  tid(page,"param-bodyFlex").fill("0.65");page.wait_for_timeout(300);tid(page,"timeline-seek").fill("3.1")
  tid(page,"key-property").select_option("param:bodyFlex");tid(page,"add-keyframe").click();page.wait_for_timeout(250)
  tid(page,"timeline-seek").fill("6.2");tid(page,"add-keyframe").click();page.wait_for_timeout(250)
  # Actual selected frame UI identifies frame from active timeline; if not selected automatically click last key.
  keys=page.locator('button[data-testid^="keyframe-"]')
  assert keys.count()==2,keys.count();keys.last.click();tid(page,"key-value").fill("0.2");tid(page,"key-value").press("Tab")
  tid(page,"timeline-seek").fill("4.2");page.wait_for_timeout(400);expect(tid(page,"save-status")).to_contain_text("已保存",timeout=35000)
  before=a.output/"v03-legacy-preview.png";before.write_bytes(base64.b64decode(tid(page,"live-canvas").evaluate("c=>c.toDataURL('image/png')").split(",",1)[1]))
  tid(page,"export-open").click();tid(page,"export-format-png").click()
  with page.expect_download(timeout=120000) as e:tid(page,"download-artwork").click()
  png=a.output/"v03-legacy-output.png";e.value.save_as(str(png));expect(tid(page,"export-success")).to_be_visible(timeout=120000)
  with Image.open(png) as im:im.load();assert im.size==(1920,1080)
  page.get_by_role("button",name="关闭导出",exact=True).click()
  with page.expect_download(timeout=90000) as e:tid(page,"download-project").click()
  bundle=a.output/"v03-legacy.musecanvas";e.value.save_as(str(bundle));decoded=parse(bundle)
  scene=next(l for l in decoded["manifest"]["project"]["layers"] if l["kind"]=="scene");assert scene["templateId"]=="deep-sea" and decoded["manifest"]["project"]["tracks"]
  assert abs(decoded["manifest"]["editor"]["timeSec"]-4.2)<.002 and not errors and not remote,(decoded["manifest"]["editor"],errors,remote)
  page.screenshot(path=str(a.output/"v03-legacy-editor.png"))
  (a.output/"result.json").write_text(json.dumps({"distManifest":freeze_manifest(a.dist),"browser":browser.version,"actualProject":decoded["manifest"]["project"],"actualEditor":decoded["manifest"]["editor"],"bundleSHA256":digest(bundle),"pngSHA256":digest(png),"previewSHA256":digest(before),"errors":errors,"external":remote},ensure_ascii=False,indent=2))
  ctx.close();browser.close()
finally:server.shutdown();server.server_close()
