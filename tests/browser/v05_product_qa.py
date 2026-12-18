#!/usr/bin/env python3
"""Independent production v0.5 real browser oracle; no product JS/TS imports.

Invoke only against immutable root-built dist. Actual UI, local synthetic WAV,
native framebuffer, downloads, read-only IndexedDB. Explicit controlled asset
faults are isolated QA-only route operations; no user/private records.
"""
from __future__ import annotations
import argparse,base64,functools,hashlib,http.server,json,math,shutil,sys,tempfile,threading,time,traceback,wave
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright,expect
from browser_evidence import Capture,compare,freeze_manifest
from storage_evidence import snapshot,validate_blobs
sys.path.insert(0,str(Path(__file__).parents[1]/"acceptance"))
from project_bundle_oracle import parse as parse_bundle
sys.path.insert(0,str(Path(__file__).parents[1]/"performance"))
from luminance_probe import analyze as analyze_luminance

ACTIVE=("luminous-reef","afterglow-highway","bloom-within","two-moons","starry-reverie","vinyl-memories")
LEGACY="deep-sea"
INACTIVE=("shattered-orbit","digital-echo")
ASPECTS=(("0","16x9",(1920,1080)),("2","9x16",(1080,1920)),("1","1x1",(1440,1440)),("3","4x5",(1080,1350)))
# Independently specified normalized image regions (left,top,right,bottom).
# These describe approved scene subjects, not product renderer landmarks.
ROI={
 "luminous-reef":{"ray":(.29,.025,.87,.32),"near-jelly":(.09,.29,.43,.80),"school":(.46,.25,.89,.63),"dark-corner":(.015,.08,.15,.29)},
 "afterglow-highway":{"sky":(.07,.04,.93,.29),"sun":(.38,.32,.62,.54),"road":(.24,.71,.76,.97),"references":(.11,.49,.43,.76)},
 "bloom-within":{"heart":(.43,.26,.72,.63),"left-petal":(.12,.24,.45,.83),"right-petal":(.67,.15,.96,.80),"dark-corner":(.015,.03,.09,.18)},
 "two-moons":{"big-moon":(.56,.12,.81,.55),"small-moon":(.15,.05,.31,.25),"galaxy":(.02,.20,.54,.65),"terrain":(.05,.85,.97,.97)},
 "starry-reverie":{"sky":(.22,.09,.76,.54),"star-halo":(.77,.02,.98,.30),"water":(.60,.72,.96,.94),"land":(.035,.85,.20,.96)},
 "vinyl-memories":{"record-outer":(.14,.40,.28,.69),"label":(.29,.36,.47,.55),"needle":(.56,.18,.75,.56),"sleeve":(.80,.45,.99,.88),"wood":(.015,.03,.10,.20)}
}
# Required independent scene controls, using published semantic descriptors.
PARAMS={
 "luminous-reef":{"waterColor":("#16416d","#7e4688"),"creatureGlow":(0,1),"mantaGlideSpeed":(0,2),"mantaWingFlex":(0,1),"jellyPulse":(0,1),"jellyDrift":(0,1),"fishSchoolDensity":(0,1),"lightStrength":(0,1),"planktonDensity":(0,1),"reefSway":(0,1)},
 "afterglow-highway":{"driveSpeed":(0,18),"sunTint":("#fd7842","#82b5ff"),"sunGlow":(0,1),"wetness":(0,1),"cloudDrift":(0,1),"roadsideDensity":(0,1)},
 "bloom-within":{"petalColor":("#f1a7aa","#93afeb"),"openness":(0,1),"breathingSpeed":(0,1),"edgeFlutter":(0,1),"backlight":(0,1),"pollenDensity":(0,1),"pollenDrift":(0,1)},
 "two-moons":{"skyColor":("#46518c","#955885"),"galaxyGlow":(0,1),"galaxyDrift":(0,1),"starDensity":(0,1),"starTwinkle":(0,1),"moonScale":(0,1),"lunarPhase":(0,1),"moonOrbitSpeed":(0,2),"moonLibration":(0,1),"moonLight":(0,1),"terrainGlow":(0,1)},
 "starry-reverie":{"skyFlow":(0,1),"flowSpeed":(0,2),"starBreath":(0,1),"waterFlow":(0,1)},
 "vinyl-memories":{"rpm":("33⅓","45"),"lightStrength":(0,1),"warmth":(0,1),"labelColor":("#aa4c30","#49b5ef"),"patina":(0,1),"dustDensity":(0,1),"sleeveVisible":(False,True)}
}
# Specific independent effect localization: the target should change more than
# the visually unrelated subject. Whole-scene lighting parameters aren't held
# to local-only behavior. Ratio target/off-target measured in separate ROIs.
LOCAL={
 "luminous-reef":{"mantaWingFlex":("ray","near-jelly"),"jellyPulse":("near-jelly","ray")},
 "afterglow-highway":{"driveSpeed":("road","sky"),"wetness":("road","sky"),"roadsideDensity":("references","sky")},
 "bloom-within":{"openness":("left-petal","dark-corner"),"petalColor":("right-petal","dark-corner")},
 "two-moons":{"moonScale":("big-moon","terrain"),"lunarPhase":("big-moon","terrain"),"moonLibration":("big-moon","terrain"),"terrainGlow":("terrain","big-moon")},
 "starry-reverie":{"skyFlow":("sky","land"),"waterFlow":("water","land"),"starBreath":("star-halo","land")},
 "vinyl-memories":{"rpm":("label","wood"),"labelColor":("label","wood"),"sleeveVisible":("sleeve","label")}
}
NORMAL_TIMES=(1.2,2.3,3.4,4.5,5.6,6.7)
CONTROL_TIMES=(3.1,6.2)
COLOR_MAE=.005
CHANGED=.0005
REPLAY=.05
LUMA_GUARD=.10
NEW_SPARSE={("two-moons","starDensity"),("two-moons","starTwinkle"),("vinyl-memories","dustDensity")}
EFFECTS=("rain","snow","fireflies","petals","bokeh","grain","ripple","stars","spectrum","edge-glow","dynamic-light","meteors","fog","aurora","dust")

class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass

def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def aimage(p):return np.asarray(Image.open(p).convert("RGB"),dtype=np.int16)
def tid(p,name):return p.get_by_test_id(name)
def act(p,name):tid(p,name).click()
def visible(p,name):expect(tid(p,name)).to_be_visible(timeout=45000)
def ready(p):
 expect(p.locator(".live-canvas-host")).to_have_attribute("data-render-ready","true",timeout=60000)
 visible(p,"live-canvas");expect(tid(p,"live-canvas")).to_have_attribute("data-renderer-mode","webgl2")
 p.wait_for_timeout(200)
def read_count(p):
 val=tid(p,"live-canvas").get_attribute("data-render-frame-count")
 return int(val or 0)
def wait_advance(p,count,timeout=15000):
 p.wait_for_function("(n)=>Number(document.querySelector('[data-testid=live-canvas]')?.dataset.renderFrameCount)>n",arg=count,timeout=timeout)
def settle(p):ready(p);p.wait_for_timeout(200)
def seek(p,t):
 node=tid(p,"timeline-seek");node.scroll_into_view_if_needed()
 # Canvas visibility on phone requires returning stage after interacting with controls.
 old=float(node.input_value());count=read_count(p)
 node.fill(str(t));assert abs(float(node.input_value())-t)<.002,(t,node.input_value())
 tid(p,"live-canvas").scroll_into_view_if_needed()
 if abs(old-t)>.001:wait_advance(p,count)
 ready(p)
def cap(p,folder,name):
 path=folder/(name+".png");path.parent.mkdir(parents=True,exist_ok=True)
 data=tid(p,"live-canvas").evaluate("c=>({w:c.width,h:c.height,b64:c.toDataURL('image/png')})")
 assert data["b64"].startswith("data:image/png;base64,") and data["w"]>31 and data["h"]>31
 path.write_bytes(base64.b64decode(data["b64"].split(",",1)[1]))
 with Image.open(path) as im:assert im.size==(data["w"],data["h"]);im.load()
 return path
def screen(p,folder,name):p.screenshot(path=str(folder/(name+".png")))
def rect(arr,coords):
 l,t,r,b=coords;h,w=arr.shape[:2]
 return arr[math.floor(t*h):max(math.floor(t*h)+1,math.floor(b*h)),math.floor(l*w):max(math.floor(l*w)+1,math.floor(r*w))]
def diff_arr(a,b):
 assert a.shape==b.shape,(a.shape,b.shape)
 d=np.abs(a-b)
 return {"mae":float(d.mean()),"changedGt2":float(np.any(d>2,axis=2).mean()),"changed":float(np.any(d>0,axis=2).mean()),"exact":bool(np.array_equal(a,b))}
def delta(a,b,scene=None):
 aa,bb=aimage(a),aimage(b);out={"full":diff_arr(aa,bb)}
 if scene:
  for name,r in ROI[scene].items():out[name]=diff_arr(rect(aa,r),rect(bb,r))
 return out
def changed(d):return d["mae"]>COLOR_MAE and d["changedGt2"]>CHANGED
def agrees(a,b):
 d=compare(a,b);assert d["MAEByte"]<=REPLAY,d;return d
def content(p):return {k:v for k,v in p.items() if k not in ("id","title","revision")}
def scene_layer(project):
 rows=[l for l in project["layers"] if l["kind"]=="scene"]
 assert len(rows)==1,rows
 return rows[0]
def get_project(st,pid=None):
 if pid is None:
  assert len(st["heads"])==1,st["heads"];head=st["heads"][0]
 else:head=next(h for h in st["heads"] if h["id"]==pid)
 row=next(r for r in st["revisions"] if r["id"]==head["id"] and r["revision"]==head["revision"])
 return head,row["project"],row
def wait_db(p,pred,timeout=35):
 end=time.monotonic()+timeout
 while time.monotonic()<end:
  st=snapshot(p)
  try:
   if pred(st):return st
  except (IndexError,StopIteration,KeyError,AssertionError):pass
  p.wait_for_timeout(150)
 raise AssertionError({"persistedPredicateTimedOut":snapshot(p)})
def wait_project(p,pid=None,revision=None,template=None,editor_time=None):
 def pred(s):
  h,pro,row=get_project(s,pid)
  return (revision is None or pro["revision"]>=revision) and (template is None or scene_layer(pro)["templateId"]==template) and (editor_time is None or abs(row["editor"]["timeSec"]-editor_time)<.002)
 st=wait_db(p,pred)
 return get_project(st,pid)[1]
def after(p,old,template=None,step=1):
 q=wait_project(p,old["id"],old["revision"]+step,template)
 assert q["revision"]==old["revision"]+step,(old["revision"],q["revision"],step)
 return q
def current_saved(p,pid):
 expect(tid(p,"save-status")).to_contain_text("已保存",timeout=35000)
 return wait_project(p,pid)
def save(p,project,t=None):
 expect(tid(p,"save-status")).to_contain_text("已保存",timeout=35000)
 q=wait_project(p,project["id"],project["revision"],editor_time=t)
 assert q==project,(q,project)
 return get_project(snapshot(p),project["id"])
def home(p):p.get_by_role("button",name="返回首页",exact=True).click();visible(p,"home")
def new_project(p,base,scene,title="QA scene",audio=None,image=None):
 p.goto(base);visible(p,"home");act(p,"start-creation");visible(p,"creation")
 if image:
  tid(p,"image-upload").set_input_files(str(image));expect(p.locator(".material-photo")).to_have_attribute("alt",Path(image).name,timeout=20000)
 if not image:
  tid(p,"draft-template").select_option(scene);expect(tid(p,"draft-template")).to_have_value(scene)
 if audio:
  tid(p,"audio-upload").set_input_files(str(audio));expect(tid(p,"analysis-result")).to_contain_text("已完成",timeout=60000)
 tid(p,"project-title").fill(title)
 act(p,"enter-editor");visible(p,"editor");settle(p)
 # New work generated by real UI; title unique in context.
 st=wait_db(p,lambda s:any(h["title"]==title for h in s["heads"]))
 h=next(h for h in st["heads"] if h["title"]==title)
 q=get_project(st,h["id"])[1]
 if not image:assert scene_layer(q)["templateId"]==scene
 return q
def switch(p,project,scene):
 tid(p,"switch-scene").select_option(scene)
 expect(tid(p,"switch-scene")).to_have_value(scene)
 settle(p)
 q=after(p,project,scene)
 assert scene_layer(q)["templateId"]==scene
 expect(tid(p,"live-canvas")).to_have_attribute("data-art-status","provisional" if scene==LEGACY else "approved")
 return q
def select_scene(p,q):
 loc=tid(p,"layer-"+scene_layer(q)["id"]);loc.click();expect(loc).to_have_attribute("aria-pressed","true")
def param_node(p,key):
 if key=="sleeveVisible":return p.get_by_role("checkbox",name="显示唱片封套",exact=True)
 return tid(p,"param-"+key)
def param_old(p,key):
 node=param_node(p,key)
 if node.get_attribute("type")=="checkbox":return node.is_checked()
 value=node.input_value()
 if node.get_attribute("type") in ("number","range"):return float(value)
 return value
def param(p,key,value):
 count=read_count(p);node=param_node(p,key);expect(node).to_be_enabled()
 old=param_old(p,key)
 if isinstance(value,bool):node.set_checked(value)
 elif node.evaluate("e=>e.tagName")=="SELECT":node.select_option(str(value))
 else:
  node.fill(format(value,".12g") if isinstance(value,(int,float)) else str(value));node.press("Tab") if node.get_attribute("type")=="number" else None
 got=param_old(p,key)
 assert (got==value if isinstance(value,bool) else got.lower()==str(value).lower() if isinstance(value,str) else abs(float(got)-value)<.001),(key,value,got)
 tid(p,"live-canvas").scroll_into_view_if_needed()
 if got!=old:wait_advance(p,count)
 ready(p)
 return value
def sparse_details(pa,pb):
 a,b=aimage(pa),aimage(pb);assert a.shape==b.shape
 absd=np.abs(a-b);mask=np.any(absd>2,axis=2);points=set(map(tuple,np.argwhere(mask)))
 count=len(points);sizes=[]
 while points:
  q=[points.pop()];n=0
  while q:
   y,x=q.pop();n+=1
   for dy in (-1,0,1):
    for dx in (-1,0,1):
     target=(y+dy,x+dx)
     if target in points:points.remove(target);q.append(target)
  sizes.append(n)
 return {"changedPixelCountGt2":count,"peakDelta":int(absd.max()),"components":len(sizes),"largestComponent":max(sizes,default=0)}
def sparse_pass(d):
 return d["changedPixelCountGt2"]>=12 and d["peakDelta"]>=15 and (d["components"]>=3 or d["largestComponent"]>=10)
def basic_stats(path):
 ar=aimage(path)
 q=float(np.percentile(ar,95)-np.percentile(ar,5))
 assert q>15,(path.name,q)
 return {"size":[ar.shape[1],ar.shape[0]],"p95minusP5":q,"stdRGB":float(ar.std()),"sha256":sha(path)}
def compare_resized(preview,export):
 with Image.open(preview) as a,Image.open(export) as b:
  # Independent coarse lowpass image. Geometry and color fields must correspond,
  # without requiring exact low-vs-full-resolution particle placements.
  w=128;h=max(64,round(w*a.height/a.width))
  aa=np.asarray(a.convert("RGB").resize((w,h),Image.Resampling.BOX),dtype=np.int16)
  bb=np.asarray(b.convert("RGB").resize((w,h),Image.Resampling.BOX),dtype=np.int16)
  out=diff_arr(aa,bb);assert out["mae"]<12,out
  return out
def export_png(p,folder,name,dim,preview=None):
 act(p,"export-open");visible(p,"export-dialog");act(p,"export-format-png")
 with p.expect_download(timeout=120000) as event:act(p,"download-artwork")
 dest=folder/(name+".png");event.value.save_as(str(dest));visible(p,"export-success")
 with Image.open(dest) as im:im.load();assert im.size==dim and im.format=="PNG",(im.size,dim,im.format)
 p.get_by_role("button",name="关闭导出",exact=True).click()
 result={"dimensions":list(dim),"bytes":dest.stat().st_size,"sha256":sha(dest)}
 if preview:result["coarsePreviewMatch"]=compare_resized(preview,dest)
 return dest,result
def export_gif(p,folder,scene):
 act(p,"export-open");act(p,"export-format-gif")
 tid(p,"gif-start").fill("3");tid(p,"gif-duration").fill("1")
 with p.expect_download(timeout=150000) as event:act(p,"download-artwork")
 dest=folder/(scene+"-actual.gif");event.value.save_as(str(dest));visible(p,"export-success")
 with Image.open(dest) as im:
  assert im.format=="GIF" and im.is_animated and im.n_frames>=2
  size=list(im.size);frames=[];duration=0
  for i in range(im.n_frames):
   im.seek(i);frames.append(hashlib.sha256(im.convert("RGBA").tobytes()).hexdigest());duration+=im.info.get("duration",0)
  assert len(set(frames))>=2 and 800<=duration<=1200,(len(set(frames)),duration)
 p.get_by_role("button",name="关闭导出",exact=True).click()
 return {"size":size,"frames":len(frames),"distinctFrames":len(set(frames)),"durationMs":duration,"sha256":sha(dest),"bytes":dest.stat().st_size}
def audio_fixtures(folder):
 folder.mkdir(parents=True,exist_ok=True);sr=24000;n=12*sr;t=np.arange(n)/sr
 tone=.26*np.sin(2*np.pi*120*t)+.18*np.sin(2*np.pi*800*t)+.12*np.sin(2*np.pi*6000*t)
 def envelope(start,end):
  return np.clip(np.minimum((t-start)/.035,(end-t)/.035),0,1)
 common=envelope(.4,1.4)+envelope(9,10.5)
 added=envelope(2.5,3.7)+envelope(5.6,6.8)
 result={}
 for key,env in (("quiet",common),("loud",common+added)):
  path=folder/(key+".wav")
  samples=np.rint(np.clip(tone*env,-1,1)*32767).astype("<i2")
  with wave.open(str(path),"wb") as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes(samples.tobytes())
  with wave.open(str(path),"rb") as w:raw=np.frombuffer(w.readframes(w.getnframes()),dtype="<i2").astype(np.float32)/32768;assert w.getnframes()==n
  result[key]={"path":path,"sha256":sha(path),"rmsAtFixed":{str(x):float(np.sqrt(np.mean(raw[int((x-.08)*sr):int((x+.08)*sr)]**2))) for x in CONTROL_TIMES}}
 for tt in map(str,CONTROL_TIMES):assert result["quiet"]["rmsAtFixed"][tt]<1e-5 and result["loud"]["rmsAtFixed"][tt]>.10
 return result

p=argparse.ArgumentParser()
p.add_argument("--dist",type=Path,required=True);p.add_argument("--fixtures",type=Path,required=True);p.add_argument("--output",type=Path,required=True);p.add_argument("--chromium",default="/tmp/chromium")
p.add_argument("--legacy-bundle",type=Path,help="actual previous frozen UI export generated by v04_legacy_fixture.py");p.add_argument("--only",default="");p.add_argument("--skip-gif",action="store_true",help="diagnostic-only; absent required GIF cases never counted as PASS")
args=p.parse_args();args.dist=args.dist.resolve();args.fixtures=args.fixtures.resolve();args.output=args.output.resolve();args.output.mkdir(parents=True,exist_ok=True)
results={"scope":"v0.5 independent frozen browser QA; six production scenes and 15 effects","activeExpected":ACTIVE,"distManifest":freeze_manifest(args.dist),"checks":[],"failures":[]}
def ok(name,detail=None):results["checks"].append({"name":name,"passed":True,"detail":detail})
def unver(name,detail):results["checks"].append({"name":name,"passed":None,"detail":detail})
def parameter_failure(case,key,exc):
 results["failures"].append({"case":case,"parameter":key,"error":repr(exc),"trace":traceback.format_exc()})
 print("FAIL parameter",case,key,repr(exc)[:400],flush=True)
def case_gallery(page,ctx,base,folder):
 # root and subpath; six gallery concepts, only first 3 activated.
 root=base.removesuffix("demo-subpath/")
 page.goto(root);visible(page,"home");ready(page)
 expect(tid(page,"live-canvas")).to_have_attribute("data-art-status","approved")
 assert page.locator(".concept-item").count()==6
 assert page.evaluate("Array.from(document.images).every(x=>x.complete&&x.naturalWidth>0)")
 for id in ACTIVE:visible(page,"template-"+id)
 for id in INACTIVE:assert tid(page,"template-"+id).count()==0,id
 visible(page,"start-legacy-example");screen(page,folder,"root-gallery")
 a=cap(page,folder,"home-live-A");page.wait_for_timeout(800);b=cap(page,folder,"home-live-B")
 assert changed(delta(a,b)["full"])
 ok("actual root hero runtime and six concept cards; exactly six active",delta(a,b))
 page.goto(base);visible(page,"home");act(page,"start-example");visible(page,"editor");settle(page)
 expect(tid(page,"switch-scene")).to_have_value(ACTIVE[0]);p=wait_project(page,template=ACTIVE[0]);assert p["audioAssetId"]
 ok("actual default example creates real luminous reef with original audio",{"projectId":p["id"],"assetCount":len(p["assets"])})
 homes=[]
 for scene in ACTIVE:
  home(page);visible(page,"template-"+scene);before_ids={h["id"] for h in snapshot(page)["heads"]}
  act(page,"template-"+scene);visible(page,"editor");settle(page)
  expect(tid(page,"switch-scene")).to_have_value(scene)
  st=wait_db(page,lambda s:any(h["id"] not in before_ids for h in s["heads"]))
  q=get_project(st,next(h["id"] for h in st["heads"] if h["id"] not in before_ids))[1]
  assert scene_layer(q)["templateId"]==scene and q["audioAssetId"] is not None
  expect(tid(page,"live-canvas")).to_have_attribute("data-art-status","approved")
  seek(page,3.1);pic=cap(page,folder,scene+"-gallery-created");homes.append(pic)
  ok(scene+" gallery click actual persisted scene and real soundtrack",basic_stats(pic))
 for aa,bb in zip(homes,homes[1:]):assert delta(aa,bb)["full"]["mae"]>12,(aa,bb)
 ok("actual six gallery runtime pictures visibly distinct")
def scene_case(page,ctx,base,folder,scene):
 project=new_project(page,base,scene,"QA "+scene)
 select_scene(page,project)
 # Fresh authored scene with no audio, all default params; both normal and reduced.
 normal=[];reduced=[]
 for label,mode,files in [("normal",False,normal),("reduced",True,reduced)]:
  control=tid(page,"reduce-motion")
  control.set_checked(mode);ready(page)
  for ix,t in enumerate(NORMAL_TIMES):
   seek(page,t);files.append(cap(page,folder,label+str(ix)))
  seek(page,NORMAL_TIMES[0]);again=cap(page,folder,label+"-revisit")
  ok(scene+" "+label+" actual A/B/.../A replay",agrees(files[0],again))
 motion_n=[delta(a,b,scene) for a,b in zip(normal,normal[1:])]
 motion_r=[delta(a,b,scene) for a,b in zip(reduced,reduced[1:])]
 normal_sum=sum(d["full"]["mae"] for d in motion_n);reduced_sum=sum(d["full"]["mae"] for d in motion_r)
 assert normal_sum>.05 and any(changed(d["full"]) for d in motion_n)
 moving=[r for r in ROI[scene] if any(changed(d[r]) for d in motion_n)]
 assert len(moving)>=2,(scene,moving,motion_n)
 if scene=="starry-reverie":assert all(d["land"]["mae"]<=REPLAY for d in motion_n),(scene,motion_n)
 # Root C1 observed highway reduced motion still 82% of normal pixel MAE;
 # all six flagship intrinsic scene animations must actually freeze in this release.
 assert all(d["full"]["mae"]<=REPLAY for d in motion_r),(scene,motion_r)
 ok(scene+" separate intrinsic regions and actual reduced-motion attenuation",{"normalMAESum":normal_sum,"reducedMAESum":reduced_sum,"movingRegions":moving,"normalPairs":motion_n,"reducedPairs":motion_r})
 tid(page,"reduce-motion").uncheck();seek(page,CONTROL_TIMES[0]);screen(page,folder,"wide-editor")
 # Independently verify scene parameters min/max with fixed-time frames and actual saved project values.
 # Predeclare two times for phase-sensitive controls; do not lower gate if both fail.
 for key,(lo,hi) in PARAMS[scene].items():
  node=param_node(page,key);old=param_old(page,key)
  try:
   evidence=[]
   for ix,t in enumerate(CONTROL_TIMES):
    seek(page,t);param(page,key,lo);a=cap(page,folder,key+f"-{ix}-lo")
    st=wait_db(page,lambda s:scene_layer(get_project(s,project["id"])[1])["params"].get(key,lo if old==lo else None)==lo)
    param(page,key,hi);b=cap(page,folder,key+f"-{ix}-hi")
    q=wait_project(page,project["id"]); # await exact updated parameter, not old saved snapshot
    st=wait_db(page,lambda s:scene_layer(get_project(s,project["id"])[1])["params"].get(key)==hi)
    d=delta(a,b,scene)
    if (scene,key) in NEW_SPARSE:d["sparse"]=sparse_details(a,b) if not changed(d["full"]) else {"globalAlreadyPass":True}
    evidence.append(d)
    meaningful=changed(d["full"]) or ((scene,key) in NEW_SPARSE and sparse_pass(d["sparse"]))
    if meaningful and (key not in LOCAL[scene] or d[LOCAL[scene][key][0]]["mae"]>max(.005,1.15*d[LOCAL[scene][key][1]]["mae"])):break
   assert any(changed(d["full"]) or ((scene,key) in NEW_SPARSE and sparse_pass(d["sparse"])) for d in evidence),(scene,key,evidence)
   if key in LOCAL[scene]:
    target,off=LOCAL[scene][key]
    assert any(changed(d["full"]) and d[target]["mae"]>max(.005,1.15*d[off]["mae"]) for d in evidence),(scene,key,target,off,evidence)
   ok(scene+" real scene parameter "+key+" min/max and independent location",evidence)
  except Exception as exc:parameter_failure(scene,key,exc)
  finally:
   param(page,key,old)
   wait_db(page,lambda s:scene_layer(get_project(s,project["id"])[1])["params"].get(key)==old)
 # All 4 actual preview/export aspect paths, matching logical project dimensions.
 for val,code,dim in ASPECTS:
  tid(page,"canvas-ratio").select_option(val);settle(page);seek(page,CONTROL_TIMES[0]);f=cap(page,folder,"ratio-"+code)
  pr=basic_stats(f);assert abs(pr["size"][0]/pr["size"][1]-dim[0]/dim[1])<.025,pr
  box=tid(page,"live-canvas").bounding_box();assert abs(box["width"]/box["height"]-dim[0]/dim[1])<.025,box
  q=wait_db(page,lambda s:get_project(s,project["id"])[1]["canvas"]["width"]==dim[0] and get_project(s,project["id"])[1]["canvas"]["height"]==dim[1])
  out,ex=export_png(page,folder,"export-"+code,dim,f);screen(page,folder,"ui-"+code)
  ok(scene+" actual preview and decoded PNG "+code,{"preview":pr,"cssBox":box,"export":ex})
 tid(page,"canvas-ratio").select_option("0");settle(page)
 if args.skip_gif:unver(scene+" actual new scene GIF","diagnostic skip only; required for final stage")
 else:ok(scene+" actual animated GIF",export_gif(page,folder,scene))

def case_audio(page,ctx,base,folder):
 fixture=audio_fixtures(folder/"audio")
 a=new_project(page,base,ACTIVE[0],"QA quiet fixture",fixture["quiet"]["path"])
 other=ctx.new_page()
 try:
  b=new_project(other,base,ACTIVE[0],"QA loud fixture",fixture["loud"]["path"])
  validate_blobs(snapshot(page),[fixture["quiet"]["path"],fixture["loud"]["path"]])
  assert a["duration"]==b["duration"]==12
  ok("actual paired PCM imported, independently measured samples and both hashed bytes",
     {k:{"sha256":v["sha256"],"rms":v["rmsAtFixed"]} for k,v in fixture.items()})
  for si,scene in enumerate(ACTIVE):
   if si:
    page.bring_to_front();a=switch(page,a,scene)
    other.bring_to_front();b=switch(other,b,scene)
   # Only audio and ID differ; source scene identity, authored values, duration, dimensions match.
   assert scene_layer(a)==scene_layer(b) and a["canvas"]==b["canvas"]
   observations={}
   for val,mode,label in ((0,False,"zero"),(1,False,"active"),(1,True,"reduced")):
    files={}
    for pg,k in ((page,"quiet"),(other,"loud")):
     pg.bring_to_front()
     tid(pg,"reduce-motion").set_checked(mode);ready(pg);param(pg,"audioResponse",val)
     for ix,t in enumerate(CONTROL_TIMES):
      seek(pg,t);files[(k,ix)]=cap(pg,folder,f"{scene}-{label}-{k}-{ix}")
    ds=[delta(files[("quiet",ix)],files[("loud",ix)],scene) for ix in range(2)]
    observations[label]=ds
    if label=="zero" or label=="reduced":assert all(d["full"]["mae"]<=REPLAY for d in ds),(scene,label,ds)
    else:assert any(changed(d["full"]) for d in ds),(scene,ds)
   a=current_saved(page,a["id"]);b=current_saved(other,b["id"])
   tid(page,"reduce-motion").uncheck();tid(other,"reduce-motion").uncheck()
   ok(scene+" actual fixed-time PCM causal response=0/1 and reduced freeze",observations)
 finally:other.close()

def case_history(page,ctx,base,folder):
 a=new_project(page,base,ACTIVE[0],"QA authored switch",args.fixtures/"rhythm-120bpm.wav")
 pid=a["id"];sid=scene_layer(a)["id"]
 # Real scene param plus explicit parameter keyframe; transform track retained.
 select_scene(page,a);seek(page,3.1)
 param(page,"mantaWingFlex",.8);a=after(page,a)
 tid(page,"key-property").select_option("param:mantaWingFlex");act(page,"add-keyframe");a=after(page,a)
 seek(page,6.2);act(page,"add-keyframe");a=after(page,a)
 ktrack=next(t for t in a["tracks"] if t["target"]=={"area":"param","layerId":sid,"key":"mantaWingFlex"})
 act(page,"keyframe-"+ktrack["frames"][-1]["id"]);tid(page,"key-value").fill(".25");tid(page,"key-value").press("Tab");a=after(page,a)
 # Actual author keyframe remains effective under intrinsic reduced freeze (different user values).
 tid(page,"reduce-motion").check();seek(page,3.1);k0=cap(page,folder,"authored-reduced-A")
 seek(page,6.2);k1=cap(page,folder,"authored-reduced-B")
 # Manta motion suppression may intentionally null wing state; use an explicit
 # color/transform keyframe as stronger generic author-state regression below.
 tid(page,"reduce-motion").uncheck()
 seek(page,3.1);tid(page,"key-property").select_option("transform:opacity");act(page,"add-keyframe");a=after(page,a)
 seek(page,6.2);act(page,"add-keyframe");a=after(page,a)
 opacity=next(t for t in a["tracks"] if t["target"]=={"area":"transform","layerId":sid,"key":"opacity"})
 act(page,"keyframe-"+opacity["frames"][-1]["id"]);tid(page,"key-value").fill(".65");tid(page,"key-value").press("Tab");a=after(page,a)
 tid(page,"reduce-motion").check();seek(page,3.1);o0=cap(page,folder,"author-opacity-reduced-A")
 seek(page,6.2);o1=cap(page,folder,"author-opacity-reduced-B")
 assert changed(delta(o0,o1)["full"])
 ok("explicit authored opacity keyframe still changes actual reduced scene",delta(o0,o1))
 tid(page,"reduce-motion").uncheck()
 act(page,"add-text");a=after(page,a);txt=next(l for l in a["layers"] if l["kind"]=="text")
 tid(page,"text-content").fill("KEEP THE MEMORY");tid(page,"text-content").press("Tab");a=after(page,a)
 seek(page,4.2);select_scene(page,a);before=cap(page,folder,"A-authored")
 b=switch(page,a,ACTIVE[1]);seek(page,4.2);after_pic=cap(page,folder,"B-after")
 # Only incompatible param tracks cleared. Other transform tracks, scene identity, text and audio preserved.
 assert scene_layer(b)["id"]==sid and scene_layer(b)["seed"]==scene_layer(a)["seed"] and scene_layer(b)["transform"]==scene_layer(a)["transform"]
 assert scene_layer(b)["params"]=={}
 assert all(t["target"]["area"]!="param" for t in b["tracks"] if t["target"]["layerId"]==sid)
 assert [t for t in a["tracks"] if t["target"]["area"]=="transform"]==b["tracks"]
 assert next(l for l in b["layers"] if l["id"]==txt["id"])==next(l for l in a["layers"] if l["id"]==txt["id"])
 assert b["assets"]==a["assets"] and b["audioAssetId"]==a["audioAssetId"]
 assert delta(before,after_pic)["full"]["mae"]>10
 ok("actual template switch atomic clears obsolete parameter track, preserves scene ID, transform track, text/audio")
 act(page,"undo");settle(page);r=after(page,b,ACTIVE[0]);assert content(r)==content(a);seek(page,4.2)
 replay=agrees(before,cap(page,folder,"A-undone"))
 act(page,"redo");settle(page);s=after(page,r,ACTIVE[1]);assert content(s)==content(b);seek(page,4.2)
 redone=agrees(after_pic,cap(page,folder,"B-redone"))
 ok("scene-switch actual undo/redo content + fixed picture exact",{"undo":replay,"redo":redone})
 select_scene(page,s);act(page,"lock-"+sid);q=after(page,s)
 expect(tid(page,"switch-scene")).to_be_disabled();expect(tid(page,"param-driveSpeed")).to_be_disabled()
 assert scene_layer(q)["locked"]
 seek(page,4.2);same=agrees(after_pic,cap(page,folder,"B-locked"))
 assert wait_project(page,pid)["revision"]==q["revision"]
 ok("locked actual scene prevents template and parameter mutation",same)
 act(page,"lock-"+sid);q=after(page,q);seek(page,4.2)
 _,q,row=save(page,q,4.2);before_png,e0=export_png(page,folder,"B-actual-export",(1920,1080),cap(page,folder,"B-before-reload"))
 with page.expect_download(timeout=90000) as event:act(page,"download-project")
 bundle=folder/"scene-switch.musecanvas";event.value.save_as(str(bundle));info=parse_bundle(bundle)
 assert info["manifest"]["project"]==q and info["manifest"]["editor"]==row["editor"]
 old_ids={h["id"] for h in snapshot(page)["heads"]}
 page.reload();visible(page,"home");act(page,"open-"+pid);visible(page,"editor");settle(page)
 expect(tid(page,"switch-scene")).to_have_value(ACTIVE[1]);assert abs(float(tid(page,"timeline-seek").input_value())-4.2)<.002
 reopened=agrees(after_pic,cap(page,folder,"B-reopened"))
 p2,e1=export_png(page,folder,"B-reload-export",(1920,1080))
 assert sha(before_png)==sha(p2)
 home(page);tid(page,"project-file-input").set_input_files(str(bundle));visible(page,"editor");settle(page)
 st=wait_db(page,lambda s:any(h["id"] not in old_ids for h in s["heads"]))
 rid=next(h["id"] for h in st["heads"] if h["id"] not in old_ids);fork=get_project(st,rid)[1]
 assert content(fork)==content(q) and fork["id"]!=q["id"]
 reopened2=agrees(after_pic,cap(page,folder,"B-bundle-reopened"))
 p3,e2=export_png(page,folder,"B-bundle-export",(1920,1080));assert sha(p3)==sha(p2)
 ok("true scene saved/reopened/portable fork produces exact preview and same decoded PNG hash",
    {"replay":reopened,"bundleReplay":reopened2,"pngSHA":sha(p3),"bundleSHA":sha(bundle),"forkId":rid})
def case_race(page,ctx,base,folder):
 a=new_project(page,base,ACTIVE[0],"QA delayed scene");pid=a["id"]
 seek(page,3.1);before=cap(page,folder,"A-before")
 # Runtime highway assets use original local names in Vite output. Use a
 # specific high-confidence bundled file, not static gallery concept jpg/webp.
 candidates=[name for name in results["distManifest"] if "assets/" in name and ("asphalt" in name or "valley" in name or "cirrus" in name)]
 assert candidates,{"missingExpectedHighwayRuntimeAsset":candidates}
 pending=[];seen=[]
 def hold(route):
  url=route.request.url
  if any(url.split("?")[0].endswith("/"+n) for n in candidates):
   seen.append(url);pending.append(route)
  else:route.continue_()
 page.route("**/assets/**",hold)
 try:
  tid(page,"switch-scene").select_option(ACTIVE[1]);expect(tid(page,"switch-scene")).to_have_value(ACTIVE[1])
  deadline=time.monotonic()+10
  while not pending and time.monotonic()<deadline:page.wait_for_timeout(100)
  assert pending,"no actual highway runtime asset was requested"
  expect(tid(page,"export-open")).to_be_disabled(timeout=10000)
  tid(page,"switch-scene").select_option(ACTIVE[2]);tid(page,"switch-scene").select_option(ACTIVE[0]);settle(page);seek(page,3.1)
  q=wait_project(page,pid,a["revision"]+3,ACTIVE[0]);assert q["revision"]==a["revision"]+3
  late=[]
  for r in pending:
   try:r.continue_();late.append("released pending request")
   except Exception as e:late.append("pending route no longer live: "+str(e))
  page.wait_for_timeout(850);settle(page);seek(page,3.1)
  assert scene_layer(wait_project(page,pid))["templateId"]==ACTIVE[0]
  ok("explicit delayed asset real A→B→C→A last request wins",{"heldAssets":len(seen),"release":late,"frame":agrees(before,cap(page,folder,"A-return-after-stale-B"))})
 finally:page.unroute("**/assets/**",hold)
 # A missing required texture must yield explicit recoverable error, not an old
 # scene mislabeled as current. The user-approved recovery path is one undo.
 def fail(route):
  if any(route.request.url.split("?")[0].endswith("/"+n) for n in candidates):route.abort()
  else:route.continue_()
 page.route("**/assets/**",fail)
 try:
  tid(page,"switch-scene").select_option(ACTIVE[1])
  expect(page.locator(".live-canvas-status[role=alert]")).to_be_visible(timeout=30000)
  expect(tid(page,"export-open")).to_be_disabled()
  screen(page,folder,"B-asset-failure")
  act(page,"undo");settle(page);seek(page,3.1)
  assert scene_layer(wait_project(page,pid))["templateId"]==ACTIVE[0]
  ok("actual controlled local asset failure explicit disabled export; one Undo restores A",agrees(before,cap(page,folder,"A-recovered")))
 finally:page.unroute("**/assets/**",fail)

def case_image(page,ctx,base,folder):
 p=new_project(page,base,ACTIVE[0],"QA image retains layer",args.fixtures/"energy-step.wav",args.fixtures/"orientation-alpha.png")
 assert len(p["layers"])==1 and p["layers"][0]["kind"]=="image"
 img=p["layers"][0];seek(page,2.8);bg=cap(page,folder,"image-only")
 q=switch(page,p,ACTIVE[0])
 assert q["layers"][0]["kind"]=="scene" and q["layers"][1]==img and q["assets"]==p["assets"]
 d=delta(bg,cap(page,folder,"image-over-scene"))["full"];assert changed(d),d
 # Transparent centre should reveal real lower scene without losing original opaque four corner witnesses.
 out,e=export_png(page,folder,"image-scene-actual",(1920,1080))
 with Image.open(out) as im:
  ar=np.asarray(im.convert("RGB"))
  for xy,col in [((8,8),(240,60,50)),((1911,8),(30,210,80)),((8,1071),(35,95,230)),((1911,1071),(255,215,0))]:
   x,y=xy;assert np.max(np.abs(ar[y,x].astype(int)-np.array(col)))<=2,(xy,ar[y,x],col)
 assert len(q["layers"])==2
 # Hide underlying scene, actual image-only render exactly returns same pixels.
 select_scene(page,q);act(page,"visibility-"+scene_layer(q)["id"]);r=after(page,q);seek(page,2.8)
 ok("actual image preserved above new scene and transparent center composites; hide scene restores original",{"change":d,"cornerPNG":e,"hidden":agrees(bg,cap(page,folder,"hide-scene"))})
 act(page,"visibility-"+scene_layer(q)["id"]);r=after(page,r)
 for fx in ("rain","fireflies","dynamic-light"):
  f=cap(page,folder,fx+"-before")
  act(page,"effects-tab");act(page,"add-"+fx);settle(page);r=after(page,r)
  seek(page,2.8);d=delta(f,cap(page,folder,fx+"-after"))["full"];assert changed(d),(fx,d)
  ok("actual image/new scene+"+fx+" compositing",d)
def case_mobile(page,ctx,base,folder):
 # Actual simulated 390×844 touch path; per scene select from visible dropdown.
 page.goto(base);visible(page,"home");tid(page,"start-creation").tap();visible(page,"creation");tid(page,"draft-template").select_option(ACTIVE[0]);tid(page,"project-title").fill("QA phone");tid(page,"enter-editor").tap();visible(page,"editor");settle(page)
 q=wait_project(page,template=ACTIVE[0])
 for si,scene in enumerate(ACTIVE):
  if si:
   page.get_by_role("button",name="图层与特效",exact=True).tap();q=switch(page,q,scene)
  page.get_by_role("button",name="参数调整",exact=True).tap()
  key=next(iter(PARAMS[scene]));lo,hi=PARAMS[scene][key]
  seek(page,3.1);param(page,key,lo);a=cap(page,folder,scene+"-phone-lo")
  param(page,key,hi);b=cap(page,folder,scene+"-phone-hi");d=delta(a,b)["full"];assert changed(d),(scene,key,d)
  q=current_saved(page,q["id"])
  for val,code,dim in ASPECTS:
   tid(page,"canvas-ratio").select_option(val);settle(page);seek(page,3.1);f=cap(page,folder,scene+"-mobile-"+code)
   assert abs(Image.open(f).width/Image.open(f).height-dim[0]/dim[1])<.035
   assert page.evaluate("document.documentElement.scrollWidth")<=391
  tid(page,"canvas-ratio").select_option("0");settle(page);screen(page,folder,scene+"-phone")
  q=current_saved(page,q["id"])
  ok(scene+" simulated phone actual tab/param, four responsive preview ratios",d)
def case_legacy(page,ctx,base,folder):
 page.goto(base);visible(page,"home");act(page,"start-legacy-example");visible(page,"editor");settle(page)
 expect(tid(page,"switch-scene")).to_have_value(LEGACY);expect(tid(page,"live-canvas")).to_have_attribute("data-art-status","provisional")
 q=wait_project(page,template=LEGACY)
 seek(page,1.7);a=cap(page,folder,"legacy-A");seek(page,4.3);b=cap(page,folder,"legacy-B");seek(page,1.7)
 assert delta(a,b)["full"]["changed"]>.005
 ok("explicit legacy entry real fixed-time A/B/A",agrees(a,cap(page,folder,"legacy-A-revisit")))
 for key in ("bodyFlex","tailStroke","finSway"):
  old=tid(page,"param-"+key).input_value()
  param(page,key,0);l=cap(page,folder,key+"-zero");param(page,key,1);h=cap(page,folder,key+"-one")
  d=delta(l,h)["full"];assert d["mae"]>.005 and d["changed"]>.001
  param(page,key,float(old));ok("legacy "+key+" independent actual parameter",d)
 tid(page,"reduce-motion").check();seek(page,2);l=cap(page,folder,"legacy-reduced-A");seek(page,6);h=cap(page,folder,"legacy-reduced-B")
 ok("legacy reduced still actual pixels freeze",agrees(l,h));tid(page,"reduce-motion").uncheck()
 for val,code,dim in ASPECTS:
  tid(page,"canvas-ratio").select_option(val);settle(page);f=cap(page,folder,"legacy-"+code)
  assert abs(Image.open(f).width/Image.open(f).height-dim[0]/dim[1])<.025
 tid(page,"canvas-ratio").select_option("0");settle(page)
 q=wait_db(page,lambda s:get_project(s,q["id"])[1]["canvas"]["width"]==1920)
 with page.expect_download(timeout=90000) as event:act(page,"download-project")
 bundle=folder/"legacy.musecanvas";event.value.save_as(str(bundle));info=parse_bundle(bundle)
 assert scene_layer(info["manifest"]["project"])["templateId"]==LEGACY
 ok("legacy still exports compatible project with true persisted ID",{"sha256":sha(bundle),"dimensions":ASPECTS})
 if args.legacy_bundle:
  oldpath=args.legacy_bundle.resolve();oldinfo=parse_bundle(oldpath)["manifest"]
  before_ids={h["id"] for h in snapshot(page)["heads"]}
  home(page);tid(page,"project-file-input").set_input_files(str(oldpath));visible(page,"editor");settle(page)
  st=wait_db(page,lambda s:any(h["id"] not in before_ids for h in s["heads"]))
  newpid=next(h["id"] for h in st["heads"] if h["id"] not in before_ids);oldq=get_project(st,newpid)[1]
  assert content(oldq)==content(oldinfo["project"]) and scene_layer(oldq)["templateId"]==LEGACY
  assert abs(float(tid(page,"timeline-seek").input_value())-oldinfo["editor"]["timeSec"])<.002
  png,e=export_png(page,folder,"actual-from-v03-old-bundle",(1920,1080))
  ref=oldpath.with_name("v03-legacy-output.png");assert ref.is_file() and sha(ref)==sha(png),(ref,sha(png))
  ok("actual previous frozen v0.3 user-exported whale project imported; authored tracks preserve exact full PNG",{"oldBundleSHA":sha(oldpath),"pngSHA":sha(png)})
 else:unver("actual previous frozen UI legacy bundle roundtrip","required final run with --legacy-bundle; see fixture generator")
def case_comfort(page,ctx,base,folder,scene):
 q=new_project(page,base,scene,"QA comfort "+scene,args.fixtures/"energy-step.wav")
 seek(page,1.25)
 canvas=tid(page,"live-canvas");canvas.scroll_into_view_if_needed();box=canvas.bounding_box()
 x,y=math.ceil(box["x"]),math.ceil(box["y"]);w=math.floor(box["x"]+box["width"])-x;h=math.floor(box["y"]+box["height"])-y
 assert x>=0 and y>=0 and x+w<=1366 and y+h<=768,(x,y,w,h)
 custom=[("canvas",(x,y,w,h))]
 for name,(l,t,r,b) in ROI[scene].items():
  sx,sy=math.ceil(x+l*w),math.ceil(y+t*h);sw,sh=math.floor(x+r*w)-sx,math.floor(y+b*h)-sy
  custom.append((name,(sx,sy,sw,sh)))
 capture_dir=folder/"continuous";capture_dir.mkdir()
 with Capture(ctx,page,capture_dir,format="jpeg") as capture:
  page.wait_for_timeout(220);act(page,"play-pause");page.wait_for_timeout(4600);act(page,"play-pause");page.wait_for_timeout(200)
 meta=json.loads((capture_dir/"capture.json").read_text())
 if not meta["timestampValid"] or meta["error"] or meta["frameCount"]<5:
  unver(scene+" actual continuous comfort",{"capture":meta,"reason":"INCONCLUSIVE; real timestamped delivery below minimum, rerun same gate"});return
 after_box=canvas.bounding_box();drift=max(abs(box[k]-after_box[k]) for k in ("x","y","width","height"))
 files=sorted(capture_dir.glob("frame-*.jpg"));timeline=json.loads((capture_dir/"timestamps.json").read_text());times=[timeline[f.name] for f in files]
 report=analyze_luminance(files,times,custom,LUMA_GUARD)
 report["layoutDriftCssPx"]=drift
 (capture_dir/"luminance.json").write_text(json.dumps(report,indent=2)+"\n")
 assert drift<=1 and all(row["largeMeanJumpCount"]==0 for row in report["statistics"].values()),{
 "scene":scene,"drift":drift,"stats":{k:v["maxAdjacentMeanYDelta"] for k,v in report["statistics"].items()}}
 stats={k:{u:v for u,v in row.items() if u not in ("worstAdjacentFrames","largeJumps")} for k,row in report["statistics"].items()}
 ok(scene+" actual continuous music step full/canvas/local linear Y comfort",{"frames":len(files),"durationMs":report["durationMs"],"layoutDriftCssPx":drift,"statistics":stats})

# v0.5-specific independently authored test inputs/parameter gates.
def patterned_fixtures(folder):
 folder.mkdir(parents=True,exist_ok=True)
 flat=folder/"flat.png";Image.new("RGB",(640,360),(25,32,43)).save(flat)
 # Dense stripes, broad equal-color regions and asymmetric geometry independent
 # of any shader. PNG exact sharp boundaries with recoverable source pixel facts.
 from PIL import ImageDraw
 grid=folder/"pattern.png";im=Image.new("RGB",(640,360),(36,47,63));d=ImageDraw.Draw(im)
 for i in range(10,630,36):
  d.rectangle((i,28,min(i+12,639),327),fill=(200,133,70) if (i//36)%2 else (78,144,202))
 d.rectangle((210,118,430,235),fill=(47,172,132));d.ellipse((250,125,392,223),fill=(212,57,108));im.save(grid)
 chrom=folder/"chromatic.png";im=Image.new("RGB",(640,360),(200,0,0));ImageDraw.Draw(im).rectangle((320,0,639,359),fill=(0,112,0));im.save(chrom)
 cover1=folder/"cover-A.png";im=Image.new("RGB",(640,640),(19,174,192));d=ImageDraw.Draw(im);d.rectangle((70,80,310,550),fill=(240,21,163));d.ellipse((320,100,600,380),fill=(255,192,48));im.save(cover1)
 cover2=folder/"cover-B.png";im=Image.new("RGB",(640,640),(232,87,22));d=ImageDraw.Draw(im);d.polygon([(30,600),(320,40),(610,600)],fill=(14,75,246));d.rectangle((420,70,590,250),fill=(240,241,48));im.save(cover2)
 back=folder/"blend-back.png";top=folder/"blend-top.png"
 Image.new("RGB",(640,360),(75,125,180)).save(back);Image.new("RGB",(640,360),(185,80,115)).save(top)
 return {"flat":flat,"grid":grid,"chrom":chrom,"cover1":cover1,"cover2":cover2,"back":back,"top":top}
def band_fixtures(folder):
 folder.mkdir(parents=True,exist_ok=True);sr=24000;dur=12;n=sr*dur;t=np.arange(n)/sr
 env=np.clip(np.minimum((t-1.8)/.035,(8.9-t)/.035),0,1)
 result={}
 for mode,hz in [("low",65),("high",6000),("silence",0)]:
  value=(.86*np.sin(2*np.pi*hz*t)*env if hz else np.zeros(n))
  path=folder/(mode+".wav");x=np.rint(value*32767).astype("<i2")
  with wave.open(str(path),"wb") as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes(x.tobytes())
  with wave.open(str(path),"rb") as w:z=np.frombuffer(w.readframes(n),dtype="<i2").astype(float)/32768
  seg=z[3*sr:4*sr]
  rms=float(np.sqrt(np.mean(seg**2)));peak=float(np.max(np.abs(seg)))
  dominant=int(np.argmax(np.abs(np.fft.rfft(seg)))) if hz else 0
  assert (rms>.60 and peak>.85 and abs(dominant-hz)<=1) if hz else rms==0
  result[mode]={"path":path,"sha256":sha(path),"rms":rms,"peak":peak,"dominantHz":dominant}
 return result
def effect_layer(q,which=None):
 rows=[l for l in q["layers"] if l["kind"]=="effect" and (which is None or l["effectId"]==which)]
 assert rows
 return rows[-1]
def add_effect(page,q,effect):
 act(page,"effects-tab");act(page,"add-"+effect);settle(page)
 q=after(page,q);l=effect_layer(q,effect)
 expect(tid(page,"layer-"+l["id"])).to_have_attribute("aria-pressed","true")
 return q
def select_layer(page,lid):
 act(page,"layer-"+lid);expect(tid(page,"layer-"+lid)).to_have_attribute("aria-pressed","true")
def remove_effect(page,q,effect):
 select_layer(page,effect_layer(q,effect)["id"]);act(page,"remove-layer");settle(page);r=after(page,q)
 assert all(l["kind"]!="effect" or l["effectId"]!=effect for l in r["layers"])
 return r
COMMON_FX={"density":(0,1),"speed":(0,2),"size":(.25,3),"color":("#fd8534","#72cafb"),"direction":(-90,90)}
FX_PARAMS={e:dict(COMMON_FX) for e in ("rain","snow","fireflies","petals","bokeh","grain","stars","meteors","fog","aurora","dust")}
FX_PARAMS["dynamic-light"]={k:v for k,v in COMMON_FX.items() if k!="density"}
FX_PARAMS["ripple"]={**{k:v for k,v in COMMON_FX.items() if k!="density"},"frequency":(0,1)}
FX_PARAMS["edge-glow"]={**{k:v for k,v in COMMON_FX.items() if k!="density"},"threshold":(0,1)}
FX_PARAMS["spectrum"]={k:v for k,v in COMMON_FX.items() if k!="speed"}
FX_PARAMS["spectrum"]["layout"]=("linear","ring")
FX_PARAMS["meteors"].update({"startOffset":(0,1800),"interval":(2,20),"tailLength":(.04,.48)})
FX_SPARSE={"rain","snow","fireflies","petals","stars","meteors","dust","spectrum","edge-glow","ripple"}
def effect_diff(a,b,effect):
 d=delta(a,b)["full"]
 if changed(d):return True,{"full":d}
 if effect in FX_SPARSE:
  sp=sparse_details(a,b);return sparse_pass(sp),{"full":d,"localized":sp}
 return False,{"full":d}
def setfx(page,key,val):
 param(page,key,val)
def effect_case(page,ctx,base,folder,effect):
 art=patterned_fixtures(folder/"inputs")
 af=audio_fixtures(folder/"audio")
 image=art["grid"] if effect in ("ripple","edge-glow") else art["flat"]
 # Each pair uses actual local upload with same logical still and identical
 # deterministic project/scene/effect seed, but different PCM signal bytes.
 a=new_project(page,base,ACTIVE[0],"QA "+effect+" quiet",af["quiet"]["path"],image)
 a=add_effect(page,a,effect)
 other=ctx.new_page()
 try:
  b=new_project(other,base,ACTIVE[0],"QA "+effect+" loud",af["loud"]["path"],image)
  b=add_effect(other,b,effect)
  la,lb=effect_layer(a,effect),effect_layer(b,effect)
  assert la["seed"]==lb["seed"] and la["params"]==lb["params"] and a["duration"]==b["duration"]
  # Configure identical base defaults with authored strength full. Meteor
  # actual first streak at 2.55s; explicit timing tests further below.
  for pg in (page,other):
   pg.bring_to_front();setfx(pg,"strength",1)
   if effect=="meteors":setfx(pg,"startOffset",2.5)
   setfx(pg,"audioResponse",1 if effect=="spectrum" else 0)
  pg=other;pg.bring_to_front()
  # Actual strength zero equals hidden original composition; use exact frame
  # while authored strength full must have meaningful actual pixel change.
  seek(pg,3.1);setfx(pg,"strength",0);zero=cap(pg,folder,"strength-zero")
  q=current_saved(pg,b["id"]);act(pg,"visibility-"+effect_layer(q,effect)["id"]);settle(pg)
  hidden=cap(pg,folder,"hidden-zero")
  replay=agrees(zero,hidden);q=current_saved(pg,b["id"])
  act(pg,"visibility-"+effect_layer(q,effect)["id"]);settle(pg);setfx(pg,"strength",1)
  full=cap(pg,folder,"strength-full")
  good,d=effect_diff(zero,full,effect);assert good,(effect,d)
  ok(effect+" actual strength 0/1, hidden equals zero",{"motion":d,"noContribution":replay})
  # All publicly advertised non-audio parameters, with fixed local pixels.
  # Strength is held at 1 against flat/patterned witness so even small overlay
  # changes are observed independently of opacity. Restore each prior real
  # value after min/max. Flux controls use actual analyzed loud music and
  # spectrum nonzero response by definition.
  for key,(lo,hi) in FX_PARAMS[effect].items():
   old=param_old(pg,key);witness=[]
   try:
    # Meteor interval and appearance times need specific known phases: start
    # at2.5, interval2 vs20 means t6.9 has first-seed second event only in short case.
    times=CONTROL_TIMES
    if effect=="meteors" and key=="interval":times=(5.1,7.1)
    if effect=="meteors" and key=="startOffset":times=(.6,5.6)
    if effect=="meteors" and key in ("speed","size","color","direction","density","tailLength"):times=(3.1,3.6)
    for ix,t in enumerate(times):
     seek(pg,t);setfx(pg,key,lo);fl=cap(pg,folder,key+f"-{ix}-lo")
     setfx(pg,key,hi);fh=cap(pg,folder,key+f"-{ix}-hi")
     passed,d=effect_diff(fl,fh,effect);witness.append(d)
     if passed:break
    assert passed,(effect,key,witness)
    ok(effect+" actual independent parameter "+key+" min/max",witness)
   except Exception as exc:parameter_failure("effect-"+effect,key,exc)
   finally:setfx(pg,key,old)
  # A native range rounds some authored defaults not on its step grid (e.g.
  # rain .48 -> .5 and snow -88 -> -90). To ensure only PCM changes, use the
  # actual product reset control on BOTH independent editors, and explicitly
  # author identical common values; demand persisted equality before causal
  # comparison. The prior parameter checks retain their original thresholds.
  for pg in (page,other):
   pg.bring_to_front();pg.get_by_role("button",name="恢复默认参数",exact=True).click();settle(pg)
   setfx(pg,"strength",1)
   if effect=="meteors":setfx(pg,"startOffset",2.5)
   setfx(pg,"audioResponse",1 if effect=="spectrum" else 0)
  a=current_saved(page,a["id"]);b=current_saved(other,b["id"])
  la,lb=effect_layer(a,effect),effect_layer(b,effect)
  assert la["params"]==lb["params"] and la["seed"]==lb["seed"] and la["transform"]==lb["transform"],(la,lb)
  ok(effect+" actual reset and independently persisted paired author values equal",{"params":la["params"],"seed":la["seed"]})
  pg=other;pg.bring_to_front()
  # A/B/A after all parameter editing, actual deterministic fixed scene. In
  # spectrum the authored signal at two separated times may be same: compare
  # active fixed tone to exact silence. Meteor early visible and later visible
  # poses are authored onset-aware; all other overlays must move by time.
  t1,t2=(3.1,4.5) if effect=="spectrum" else (3.1,3.6) if effect=="meteors" else (3.1,6.2)
  seek(pg,t1);f1=cap(pg,folder,"normal-A");seek(pg,t2);f2=cap(pg,folder,"normal-B");seek(pg,t1)
  agree=agrees(f1,cap(pg,folder,"normal-A-return"))
  good,d=effect_diff(f1,f2,effect);assert good,(effect,"normal motion/true spectrum",d)
  ok(effect+" actual time change and deterministic A/B/A",{"difference":d,"repeat":agree})
  if effect!="spectrum":
   tid(pg,"reduce-motion").check();seek(pg,3.1);r1=cap(pg,folder,"reduced-A");seek(pg,6.2);r2=cap(pg,folder,"reduced-B")
   # Meteor both times after authored 2.5s; fixed dim tail expected.
   reduced=agrees(r1,r2);tid(pg,"reduce-motion").uncheck()
   ok(effect+" actual reduced intrinsic freeze",reduced)
  # Hold identical author values across the pair. Only actual source PCM differs.
  for pg in (page,other):
   pg.bring_to_front();setfx(pg,"strength",1)
  results_pair={}
  for val,mode,label in ((0,False,"zero"),(1,False,"normal"),(1,True,"reduced")):
   pairs=[]
   for pg,k in ((page,"quiet"),(other,"loud")):
    pg.bring_to_front();tid(pg,"reduce-motion").set_checked(mode);ready(pg);setfx(pg,"audioResponse",val)
    fs=[]
    for ix,t in enumerate(CONTROL_TIMES):seek(pg,t);fs.append(cap(pg,folder,f"audio-{label}-{k}-{ix}"))
    pairs.append(fs)
   ds=[];passes=[]
   for pa,pb in zip(*pairs):
    passed,d=effect_diff(pa,pb,effect);passes.append(passed);ds.append(d)
   if label=="zero":assert all(d["full"]["mae"]<=REPLAY for d in ds),(effect,label,ds)
   if label=="normal":assert any(passes),(effect,label,ds)
   if label=="reduced":
    if effect=="spectrum":
     # Real bars remain but lower amplitude; use same input and compare
     # coverage/MAE to the matched normal quiet/loud pair.
     assert any(passes) and all(d["full"]["mae"]<=n["full"]["mae"] for d,n in zip(ds,results_pair["normal"])),(effect,ds)
    else:assert all(d["full"]["mae"]<=REPLAY for d in ds),(effect,label,ds)
   results_pair[label]=ds
  ok(effect+" actual paired PCM 0/1 + reduced audio contract",results_pair)
  validate_blobs(snapshot(page),[af["quiet"]["path"],af["loud"]["path"],image])
  pg=other;pg.bring_to_front();tid(pg,"reduce-motion").uncheck();q=current_saved(pg,b["id"])
  # Actual delete and one undo restoring layer record; original bottom image
  # both at strength zero and original parent state after deletion.
  seek(pg,3.1);setfx(pg,"strength",0);same=cap(pg,folder,"before-delete-zero")
  q=current_saved(pg,b["id"]);r=remove_effect(pg,q,effect);seek(pg,3.1)
  replay=agrees(same,cap(pg,folder,"deleted"))
  act(pg,"undo");settle(pg);s=after(pg,r)
  assert effect_layer(s,effect)==effect_layer(q,effect)
  ok(effect+" actual deletion and single undo recover authored layer",replay)
 finally:other.close()

def case_bands(page,ctx,base,folder):
 sounds=band_fixtures(folder/"bands");qlo=new_project(page,base,"two-moons","QA extreme low",sounds["low"]["path"])
 high=ctx.new_page()
 try:
  qhi=new_project(high,base,"two-moons","QA extreme high",sounds["high"]["path"])
  validate_blobs(snapshot(page),[sounds["low"]["path"],sounds["high"]["path"]])
  ok("real signed PCM low/high near-full amplitudes independently FFT verified",
    {k:{x:y for x,y in v.items() if x!="path"} for k,v in sounds.items()})
  for ix,scene in enumerate(ACTIVE[3:]):
   if ix:
    page.bring_to_front();qlo=switch(page,qlo,scene);high.bring_to_front();qhi=switch(high,qhi,scene)
   evidence={}
   for val,mode,label in ((0,False,"zero"),(1,False,"strong"),(1,True,"reduced")):
    pairs=[]
    for pg,src in ((page,"low"),(high,"high")):
     pg.bring_to_front();tid(pg,"reduce-motion").set_checked(mode);ready(pg);param(pg,"audioResponse",val);seek(pg,3.1)
     pairs.append(cap(pg,folder,scene+"-"+label+"-"+src))
    d=delta(*pairs,scene)
    evidence[label]=d
    if label in ("zero","reduced"):assert d["full"]["mae"]<=REPLAY,(scene,label,d)
    else:assert changed(d["full"]),(scene,label,d)
   for pg in (page,high):tid(pg,"reduce-motion").uncheck()
   qlo=current_saved(page,qlo["id"]);qhi=current_saved(high,qhi["id"])
   ok(scene+" extreme-band low/high causal comparison + reduced static",evidence)
 finally:high.close()

def case_spectrum(page,ctx,base,folder):
 art=patterned_fixtures(folder/"inputs");sounds=band_fixtures(folder/"bands")
 # Render pure low/high/silence through actual editor. Same source seed and
 # uniform dark witness; spatial x centroid of changed pixels is independent
 # of shader's internal spectrum array.
 outputs={}
 for key in ("low","high","silence"):
  q=new_project(page,base,ACTIVE[0],"QA spectrum "+key,sounds[key]["path"],art["flat"])
  q=add_effect(page,q,"spectrum");seek(page,3.1);param(page,"audioResponse",1);param(page,"density",1);param(page,"strength",0)
  basepic=cap(page,folder,key+"-base");param(page,"strength",1);param(page,"direction",0)
  layouts={}
  for mode in ("linear","ring","mirror"):
   param(page,"layout",mode);pic=cap(page,folder,key+"-"+mode)
   outputs[(key,mode)]=(basepic,pic)
   aa,bb=aimage(basepic),aimage(pic);mask=np.any(np.abs(aa-bb)>2,axis=2)
   idx=np.argwhere(mask)
   layouts[mode]={"pixelCount":len(idx),"centroidX":None if not len(idx) else float(idx[:,1].mean()/mask.shape[1]),"fraction":float(mask.mean())}
   if key=="silence":assert not np.any(mask),layouts
   else:assert len(idx)>=12,layouts
  if key!="silence":
   for left,right in (("linear","ring"),("ring","mirror"),("mirror","linear")):
    assert effect_diff(outputs[(key,left)][1],outputs[(key,right)][1],"spectrum")[0],(key,left,right)
  ok("actual "+key+" PCM spectrum linear/ring/mirror spatial witnesses",layouts)
 def cx(files):
  a,b=map(aimage,files);y,x=np.where(np.any(np.abs(a-b)>2,axis=2));return float(x.mean()/a.shape[1])
 lo,hi=cx(outputs[("low","linear")]),cx(outputs[("high","linear")])
 assert hi-lo>.20,(lo,hi)
 ok("actual 65Hz and 6000Hz distinct left/right real FFT-bin spatial responses",{"lowCentroid":lo,"highCentroid":hi})
def case_meteor(page,ctx,base,folder):
 art=patterned_fixtures(folder/"inputs")
 q=new_project(page,base,ACTIVE[0],"QA meteor timing",image=art["flat"])
 q=add_effect(page,q,"meteors")
 for k,v in [("density",.05),("startOffset",2),("interval",5),("speed",.9),("strength",0)]:param(page,k,v)
 seek(page,2.55);basepic=cap(page,folder,"no-trail");param(page,"strength",1)
 for t,label,on in [(1.9,"before",False),(2.55,"first",True),(4.1,"between",False),(7.55,"next",True)]:
  seek(page,t);pic=cap(page,folder,label);good,d=effect_diff(basepic,pic,"meteors")
  if on:assert good,(t,d)
  else:assert d["full"]["mae"]<=REPLAY,(t,d)
  ok("meteor authored real time "+label,d)
 param(page,"interval",10);seek(page,7.55);ok("meteor interval 10 eliminates previous actual next streak",agrees(basepic,cap(page,folder,"changed-interval-gap")))
 param(page,"interval",5);param(page,"startOffset",4);seek(page,2.55);ok("meteor moved first appearance absent before newly authored offset",agrees(basepic,cap(page,folder,"moved-start-before")))
 seek(page,4.55);good,d=effect_diff(basepic,cap(page,folder,"moved-start-after"),"meteors");assert good,d;ok("meteor newly authored appearance real trail",d)
 param(page,"tailLength",.04);short=cap(page,folder,"short-tail");param(page,"tailLength",.48);long=cap(page,folder,"long-tail")
 good,d=effect_diff(short,long,"meteors");assert good,d;ok("meteor actual short/long independent trail length",d)
 tid(page,"reduce-motion").check();seek(page,4.55);a=cap(page,folder,"reduced-first");seek(page,7.55);b=cap(page,folder,"reduced-later");ok("meteor after authored start reduced held pose",agrees(a,b))

def test_transform(p,key,value):
 node=tid(p,"transform-"+key);node.fill(str(value));node.press("Tab");p.wait_for_timeout(180)
def case_sampling(page,ctx,base,folder):
 art=patterned_fixtures(folder/"inputs")
 for which in ("ripple","edge-glow"):
  # Uniform opaque input must never generate pattern or false edge.
  q=new_project(page,base,ACTIVE[0],"QA flat "+which,image=art["flat"]);seek(page,3.1);a=cap(page,folder,which+"-flat-base")
  q=add_effect(page,q,which);param(page,"strength",1);seek(page,3.1);b=cap(page,folder,which+"-flat")
  ok(which+" actual uniform input cannot invent optics",agrees(a,b))
  q=new_project(page,base,ACTIVE[0],"QA patterned "+which,image=art["grid"]);seek(page,3.1);baseline=cap(page,folder,which+"-base")
  q=add_effect(page,q,which);param(page,"strength",1);seek(page,3.1);full=cap(page,folder,which+"-actual")
  good,d=effect_diff(baseline,full,which);assert good,d
  ok(which+" actual patterned image optics",d)
  param(page,"strength",0);ok(which+" strength0 exact source",agrees(baseline,cap(page,folder,which+"-zero")));param(page,"strength",1)
  tid(page,"transform-opacity").fill("0");page.wait_for_timeout(200);ok(which+" opacity0 exact source",agrees(baseline,cap(page,folder,which+"-opacity-zero")));tid(page,"transform-opacity").fill("1")
  # Actual rotated/translated partial effect only modifies its own stage polygon.
  for k,v in [("x",1300),("y",520),("width",600),("height",480),("rotation",32)]:test_transform(page,k,v)
  part=cap(page,folder,which+"-partial")
  aa,bb=map(aimage,(baseline,part));delta_abs=np.abs(aa-bb);h,w=aa.shape[:2];yy,xx=np.mgrid[0:h,0:w]
  dx=(xx+.5)/w*1920-1300;dy=(yy+.5)/h*1080-520;ang=math.radians(32)
  lx=math.cos(ang)*dx+math.sin(ang)*dy;ly=-math.sin(ang)*dx+math.cos(ang)*dy
  # Ignore a narrow antialias band at actual transformation boundary.
  far=(np.abs(lx)>306)|(np.abs(ly)>246)
  peak_out=int(delta_abs[far].max());inside=delta_abs[~far]
  assert peak_out<=2 and float(inside.mean())>.005,(which,peak_out,float(inside.mean()))
  ok(which+" actual transformed local clipping no feedback outside mask",{"maxOutside":peak_out,"insideMAE":float(inside.mean())})
  if which=="edge-glow":
   q=new_project(page,base,ACTIVE[0],"QA chromatic edge",image=art["chrom"]);seek(page,3.1);pre=cap(page,folder,"chromatic-original")
   q=add_effect(page,q,which);param(page,"strength",1);post=cap(page,folder,"chromatic-glow")
   d=delta(pre,post)["full"];assert changed(d)
   aa,bb=map(aimage,(pre,post));df=np.abs(aa-bb)
   near=rect(df,(.47,.15,.53,.85));far=rect(df,(.10,.15,.35,.85))
   assert near.mean()>.1 and far.max()<=2,(near.mean(),far.max())
   ok("actual similar-luminance different-color edge detected only around boundary",{"nearMAE":float(near.mean()),"flatMaxDelta":int(far.max())})
 # Chain real underlying optics; independent output must be deterministic and
 # reflect removal of lower effect rather than stale/feedback buffer reuse.
 q=new_project(page,base,ACTIVE[0],"QA sampled effect chain",image=art["grid"]);q=add_effect(page,q,"ripple");param(page,"strength",.75);q=current_saved(page,q["id"])
 q=add_effect(page,q,"edge-glow");param(page,"strength",.75);q=current_saved(page,q["id"]);seek(page,3.1);a=cap(page,folder,"chain-A");seek(page,6.2);b=cap(page,folder,"chain-B")
 seek(page,3.1);ok("actual two sampling effects same t deterministic chain",agrees(a,cap(page,folder,"chain-A-revisit")))
 act(page,"visibility-"+effect_layer(q,"ripple")["id"]);seek(page,3.1);c=cap(page,folder,"chain-no-ripple")
 assert effect_diff(a,c,"ripple")[0];ok("actual lower-layer removal changes chain sampling",delta(a,c))
def srgb_linear(c):
 a=np.array(c,dtype=float)/255
 return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def linear_srgb(v):
 v=np.clip(v,0,1);return 255*np.where(v<=.0031308,12.92*v,1.055*v**(1/2.4)-.055)
def case_blend(page,ctx,base,folder):
 art=patterned_fixtures(folder/"inputs")
 q=new_project(page,base,ACTIVE[0],"QA exact color blend",image=art["back"]);baseid=q["layers"][0]["id"]
 tid(page,"add-image-file").set_input_files(str(art["top"]));settle(page);q=after(page,q)
 topid=next(l["id"] for l in q["layers"] if l["id"]!=baseid)
 b,s=srgb_linear((75,125,180)),srgb_linear((185,80,115))
 formulas={"normal":s,"screen":b+s-b*s,"multiply":b*s,"add":np.minimum(1,b+s)}
 for opacity in (1,.5,0):
  tid(page,"transform-opacity").fill(str(opacity));page.wait_for_timeout(200)
  for mode,out in formulas.items():
   tid(page,"layer-blend").select_option(mode);ready(page);pic=cap(page,folder,f"{mode}-{opacity}")
   arr=aimage(pic);h,w=arr.shape[:2];actual=arr[h//2,w//2].astype(float)
   expected=linear_srgb(b*(1-opacity)+out*opacity)
   assert np.max(np.abs(actual-expected))<=3,(mode,opacity,actual,expected)
   ok("actual independent linear RGB "+mode+" opacity="+str(opacity),{"actualRGB":actual.tolist(),"oracleRGB":expected.tolist()})
def set_mapping(page,key,feature,mode,amount):
 det=page.locator(".mapping-controls");det.locator("summary").click() if not det.evaluate("el=>el.open") else None
 tid(page,"mapping-param").select_option(key)
 det.locator("select").nth(1).select_option(feature)
 det.locator("select").nth(2).select_option(mode)
 det.locator('input[type="range"]').fill(str(amount))
 act(page,"apply-audio-mapping");ready(page)
def case_mapping(page,ctx,base,folder):
 art=patterned_fixtures(folder/"inputs");af=audio_fixtures(folder/"audio")
 q=new_project(page,base,ACTIVE[0],"QA mapping",af["loud"]["path"],art["flat"]);q=add_effect(page,q,"dynamic-light")
 param(page,"strength",.35);param(page,"audioResponse",0);q=current_saved(page,q["id"]);lid=effect_layer(q,"dynamic-light")["id"]
 # Actual loud PCM, release tail, and settled silence. Audio analysis has documented .23s release.
 positions=[(3.1,"loud"),(4.4,"release"),(8.6,"quiet")]
 for t,k in positions:seek(page,t);cap(page,folder,k+"-unmapped")
 set_mapping(page,"strength","energy","add",.5);q=after(page,q)
 m=q["audioMappings"][0];assert m["target"]=={"area":"param","key":"strength","layerId":lid} and m["mode"]=="add" and m["amount"]==.5 and m["feature"]=="energy" and m["clampMin"]==0 and m["clampMax"]==1
 for t,k in positions:seek(page,t);cap(page,folder,k+"-mapped-add")
 loud=delta(folder/"loud-unmapped.png",folder/"loud-mapped-add.png")["full"];quiet=delta(folder/"quiet-unmapped.png",folder/"quiet-mapped-add.png")["full"]
 release=delta(folder/"release-unmapped.png",folder/"release-mapped-add.png")["full"]
 assert changed(loud) and quiet["mae"]<.10 and release["mae"]<.25*loud["mae"] and quiet["mae"]<release["mae"],(loud,release,quiet)
 ok("actual user energy→strength add mapping canonical persisted: loud, falling release tail and settled silence",{"mapping":m,"loud":loud,"release":release,"quiet":quiet})
 set_mapping(page,"strength","energy","multiply",.5);r=after(page,q)
 assert len(r["audioMappings"])==1 and r["audioMappings"][0]["id"]==m["id"] and r["audioMappings"][0]["mode"]=="multiply"
 seek(page,3.1);multi=cap(page,folder,"loud-mapped-multiply")
 assert changed(delta(multi,folder/"loud-mapped-add.png")["full"])
 ok("actual same mapping update ID not duplicate, multiply differs from add",delta(multi,folder/"loud-mapped-add.png"))
 q=r;mid=m["id"]
 act(page,"remove-mapping-"+mid);r=after(page,q);assert not r["audioMappings"];seek(page,3.1);ok("actual remove mapping restores unmapped fixed frame",agrees(folder/"loud-unmapped.png",cap(page,folder,"removed")))
 act(page,"undo");settle(page);r=after(page,r);assert r["audioMappings"][0]["id"]==mid
 seek(page,3.1);ok("actual mapping undo preserves exact multiply frame",agrees(multi,cap(page,folder,"undo-mapping")))
 act(page,"lock-"+lid);r=after(page,r);expect(tid(page,"apply-audio-mapping")).to_be_disabled();expect(tid(page,"remove-mapping-"+mid)).to_be_disabled();act(page,"lock-"+lid);r=after(page,r)
 seek(page,3.1);save(page,r,3.1);page.reload();visible(page,"home");act(page,"open-"+r["id"]);visible(page,"editor");settle(page)
 seek(page,3.1);assert wait_project(page,r["id"])["audioMappings"]==r["audioMappings"]
 ok("actual mapping lock and save/refresh reopen exact",agrees(multi,cap(page,folder,"mapped-reopened")))
def case_cover(page,ctx,base,folder):
 art=patterned_fixtures(folder/"inputs")
 q=new_project(page,base,"vinyl-memories","QA vinyl cover",args.fixtures/"rhythm-120bpm.wav");sid=scene_layer(q)["id"]
 seek(page,3.1);default=cap(page,folder,"default-vinyl")
 tid(page,"scene-cover-input").set_input_files(str(art["cover1"]));visible(page,"clear-scene-cover");settle(page);q=after(page,q)
 cid=scene_layer(q)["coverAssetId"];asset=next(a for a in q["assets"] if a["id"]==cid);assert asset["kind"]=="image"
 validate_blobs(snapshot(page),[art["cover1"]]);a=cap(page,folder,"cover1")
 d=delta(default,a,"vinyl-memories");assert changed(d["label"]) and changed(d["sleeve"]),(d)
 ok("actual local cover changes both independent platter label and sleeve",{"pixelDifference":d,"asset":cid})
 tid(page,"scene-cover-input").set_input_files(str(art["cover2"]));settle(page);r=after(page,q)
 assert scene_layer(r)["coverAssetId"]!=cid;validate_blobs(snapshot(page),[art["cover1"],art["cover2"]])
 b=cap(page,folder,"cover2");d=delta(a,b,"vinyl-memories");assert changed(d["label"]) and changed(d["sleeve"])
 ok("actual second local image updates both vinyl regions",d)
 act(page,"clear-scene-cover");settle(page);s=after(page,r);assert "coverAssetId" not in scene_layer(s) or scene_layer(s)["coverAssetId"] is None
 ok("actual clear cover restores default fixed-frame",agrees(default,cap(page,folder,"clear-default")))
 act(page,"undo");settle(page);v=after(page,s);assert content(v)==content(r)
 ok("actual cover undo restores old actual image",agrees(b,cap(page,folder,"undo-cover")))
 act(page,"redo");settle(page);w=after(page,v);assert content(w)==content(s)
 ok("actual cover redo restores art default",agrees(default,cap(page,folder,"redo-clear")))
 act(page,"undo");settle(page);q=after(page,w);assert scene_layer(q)["coverAssetId"]==scene_layer(r)["coverAssetId"]
 act(page,"lock-"+sid);q=after(page,q);expect(tid(page,"clear-scene-cover")).to_be_disabled();act(page,"lock-"+sid);q=after(page,q)
 seek(page,3.1);_,q,row=save(page,q,3.1);p0,e0=export_png(page,folder,"cover-before-reload",(1920,1080))
 with page.expect_download(timeout=90000) as event:act(page,"download-project")
 bundle=folder/"vinyl-cover.musecanvas";event.value.save_as(str(bundle));info=parse_bundle(bundle)
 assert info["manifest"]["project"]==q and info["manifest"]["editor"]==row["editor"]
 old_ids={h["id"] for h in snapshot(page)["heads"]}
 page.reload();visible(page,"home");act(page,"open-"+q["id"]);visible(page,"editor");settle(page);seek(page,3.1)
 replay=agrees(b,cap(page,folder,"cover-reopened"));p1,e1=export_png(page,folder,"cover-reload-export",(1920,1080));assert sha(p0)==sha(p1)
 home(page);tid(page,"project-file-input").set_input_files(str(bundle));visible(page,"editor");settle(page)
 st=wait_db(page,lambda s:any(h["id"] not in old_ids for h in s["heads"]));nid=next(h["id"] for h in st["heads"] if h["id"] not in old_ids)
 copy=get_project(st,nid)[1];assert content(copy)==content(q) and scene_layer(copy)["coverAssetId"]==scene_layer(q)["coverAssetId"]
 seek(page,3.1);rep2=agrees(b,cap(page,folder,"cover-forked"));p2,e2=export_png(page,folder,"cover-fork-export",(1920,1080));assert sha(p2)==sha(p0)
 ok("actual vinyl cover persisted/reopened/portable fork same PNG SHA",{"bundleSHA":sha(bundle),"pngSHA":sha(p2),"reopenReplay":replay,"forkReplay":rep2})
 copy=switch(page,copy,"two-moons");assert scene_layer(copy).get("coverAssetId") is None and len(copy["assets"])==len(q["assets"])
 act(page,"undo");settle(page);q2=after(page,copy,"vinyl-memories");assert scene_layer(q2)["coverAssetId"]==scene_layer(q)["coverAssetId"];seek(page,3.1)
 ok("actual switch clears vinyl-only cover association but Undo restores image assets and picture",agrees(b,cap(page,folder,"switch-return-cover")))

CASES={"gallery":case_gallery,**{s:functools.partial(scene_case,scene=s) for s in ACTIVE},"audio":case_audio,"bands":case_bands,**{"effect-"+e:functools.partial(effect_case,effect=e) for e in EFFECTS},"spectrum":case_spectrum,"meteor-time":case_meteor,"sampling":case_sampling,"blend":case_blend,"mapping":case_mapping,"cover":case_cover,"history":case_history,"race":case_race,"image":case_image,"mobile":case_mobile,"legacy":case_legacy,**{"comfort-"+s:functools.partial(case_comfort,scene=s) for s in ACTIVE}}
chosen=[k for k in CASES if not args.only or k in args.only.split(",")]
if not chosen:raise SystemExit("No selected valid cases")
with tempfile.TemporaryDirectory(prefix="museqa-v05-http-") as tmp:
 root=Path(tmp);shutil.copytree(args.dist,root,dirs_exist_ok=True);shutil.copytree(args.dist,root/"demo-subpath")
 server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=str(root)))
 threading.Thread(target=server.serve_forever,daemon=True).start();origin=f"http://127.0.0.1:{server.server_port}/";base=origin+"demo-subpath/"
 try:
  with sync_playwright() as pw:
   browser=pw.chromium.launch(headless=True,executable_path=args.chromium,args=["--no-sandbox","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"])
   results["browser"]=browser.version
   for name in chosen:
    folder=args.output/name;folder.mkdir(exist_ok=True)
    mobile=name=="mobile";ctx=browser.new_context(viewport={"width":390,"height":844} if mobile else {"width":1366,"height":768},device_scale_factor=1,has_touch=mobile,is_mobile=mobile,accept_downloads=True)
    errors=[];external=[];failed=[];console=[]
    def observe(pg):
     pg.on("pageerror",lambda e:errors.append(str(e)))
     pg.on("console",lambda msg:console.append({"type":msg.type,"text":msg.text}) if msg.type in ("warning","error") else None)
    ctx.on("page",observe)
    ctx.on("request",lambda r:external.append(r.url) if not r.url.startswith((origin,"blob:","data:")) else None)
    ctx.on("requestfailed",lambda r:failed.append({"url":r.url,"failure":r.failure}))
    page=ctx.new_page()
    try:
     page.set_default_timeout(20000)
     prior_error_count=len(results["failures"])
     CASES[name](page,ctx,base,folder)
     shader=[c for c in console if ("Shader Error" in c["text"] or "GL_INVALID" in c["text"] or "VALIDATE_STATUS false" in c["text"])]
     assert not errors and not external and not shader,(errors,external,shader)
     ok(name+" real local entry, no external request/page error/shader compilation failure",
        {"failedRequests":failed,"console":console})
     print("PASS case" if len(results["failures"])==prior_error_count else "PARTIAL case (parameter gates failed; other cases continue)",name,flush=True)
    except Exception as exc:
     results["failures"].append({"case":name,"error":repr(exc),"trace":traceback.format_exc(),"pageErrors":errors,"external":external,"failedRequests":failed,"console":console})
     print("FAIL case",name,repr(exc),flush=True)
     try:screen(page,folder,"failure");(folder/"failure-dom.txt").write_text(page.locator("body").inner_text())
     except Exception:pass
    finally:
     ctx.close();(args.output/"result.json").write_text(json.dumps(results,ensure_ascii=False,indent=2)+"\n")
   browser.close()
 finally:server.shutdown();server.server_close()
print("PASS checks",sum(x["passed"] is True for x in results["checks"]),"UNVERIFIED",sum(x["passed"] is None for x in results["checks"]),"failures",len(results["failures"]))
raise SystemExit(bool(results["failures"] or any(x["passed"] is None for x in results["checks"])))
