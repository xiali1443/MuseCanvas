#!/usr/bin/env python3
"""Independent production v0.4 real browser oracle; no product JS/TS imports.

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

ACTIVE=("luminous-reef","afterglow-highway","bloom-within")
LEGACY="deep-sea"
INACTIVE=("two-moons","starry-reverie","vinyl-memories","shattered-orbit","digital-echo")
ASPECTS=(("0","16x9",(1920,1080)),("2","9x16",(1080,1920)),("1","1x1",(1440,1440)),("3","4x5",(1080,1350)))
# Independently specified normalized image regions (left,top,right,bottom).
# These describe approved scene subjects, not product renderer landmarks.
ROI={
 "luminous-reef":{"ray":(.29,.025,.87,.32),"near-jelly":(.09,.29,.43,.80),"school":(.46,.25,.89,.63),"dark-corner":(.015,.08,.15,.29)},
 "afterglow-highway":{"sky":(.07,.04,.93,.29),"sun":(.38,.32,.62,.54),"road":(.24,.71,.76,.97),"references":(.11,.49,.43,.76)},
 "bloom-within":{"heart":(.43,.26,.72,.63),"left-petal":(.12,.24,.45,.83),"right-petal":(.67,.15,.96,.80),"dark-corner":(.015,.03,.09,.18)}
}
# Required independent scene controls, using published semantic descriptors.
PARAMS={
 "luminous-reef":{"waterColor":("#16416d","#7e4688"),"creatureGlow":(0,1),"mantaGlideSpeed":(0,2),"mantaWingFlex":(0,1),"jellyPulse":(0,1),"jellyDrift":(0,1),"fishSchoolDensity":(0,1),"lightStrength":(0,1),"planktonDensity":(0,1),"reefSway":(0,1)},
 "afterglow-highway":{"driveSpeed":(0,18),"sunTint":("#fd7842","#82b5ff"),"sunGlow":(0,1),"wetness":(0,1),"cloudDrift":(0,1),"roadsideDensity":(0,1)},
 "bloom-within":{"petalColor":("#f1a7aa","#93afeb"),"openness":(0,1),"breathingSpeed":(0,1),"edgeFlutter":(0,1),"backlight":(0,1),"pollenDensity":(0,1),"pollenDrift":(0,1)}
}
# Specific independent effect localization: the target should change more than
# the visually unrelated subject. Whole-scene lighting parameters aren't held
# to local-only behavior. Ratio target/off-target measured in separate ROIs.
LOCAL={
 "luminous-reef":{"mantaWingFlex":("ray","near-jelly"),"jellyPulse":("near-jelly","ray")},
 "afterglow-highway":{"driveSpeed":("road","sky"),"wetness":("road","sky"),"roadsideDensity":("references","sky")},
 "bloom-within":{"openness":("left-petal","dark-corner"),"petalColor":("right-petal","dark-corner")}
}
NORMAL_TIMES=(1.2,2.3,3.4,4.5,5.6,6.7)
CONTROL_TIMES=(3.1,6.2)
COLOR_MAE=.005
CHANGED=.0005
REPLAY=.05
LUMA_GUARD=.10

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
def param(p,key,value):
 count=read_count(p);node=tid(p,"param-"+key);expect(node).to_be_enabled()
 cur=node.input_value();node.fill(str(value));node.press("Tab") if node.get_attribute("type")=="number" else None
 # Some scene color inputs emit change directly; verify actual input before capture.
 got=node.input_value()
 assert (got.lower()==str(value).lower()) if isinstance(value,str) else abs(float(got)-value)<.001,(key,value,got)
 tid(p,"live-canvas").scroll_into_view_if_needed()
 if got!=cur:wait_advance(p,count)
 ready(p)
 return value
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
results={"scope":"v0.4 independent frozen browser QA; first three production scenes","activeExpected":ACTIVE,"distManifest":freeze_manifest(args.dist),"checks":[],"failures":[]}
def ok(name,detail=None):results["checks"].append({"name":name,"passed":True,"detail":detail})
def unver(name,detail):results["checks"].append({"name":name,"passed":None,"detail":detail})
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
 ok("actual root hero runtime and six concept cards; only three active",delta(a,b))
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
 ok("actual three gallery runtime pictures visibly distinct")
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
 # Root C1 observed highway reduced motion still 82% of normal pixel MAE;
 # all three intrinsic scene animations must actually freeze in this release.
 assert all(d["full"]["mae"]<=REPLAY for d in motion_r),(scene,motion_r)
 ok(scene+" separate intrinsic regions and actual reduced-motion attenuation",{"normalMAESum":normal_sum,"reducedMAESum":reduced_sum,"movingRegions":moving,"normalPairs":motion_n,"reducedPairs":motion_r})
 tid(page,"reduce-motion").uncheck();seek(page,CONTROL_TIMES[0]);screen(page,folder,"wide-editor")
 # Independently verify scene parameters min/max with fixed-time frames and actual saved project values.
 # Predeclare two times for phase-sensitive controls; do not lower gate if both fail.
 for key,(lo,hi) in PARAMS[scene].items():
  node=tid(page,"param-"+key);old=node.input_value()
  if not isinstance(lo,str):old=float(old)
  evidence=[]
  for ix,t in enumerate(CONTROL_TIMES):
   seek(page,t);param(page,key,lo);a=cap(page,folder,key+f"-{ix}-lo")
   st=wait_db(page,lambda s:scene_layer(get_project(s,project["id"])[1])["params"].get(key,lo if old==lo else None)==lo)
   param(page,key,hi);b=cap(page,folder,key+f"-{ix}-hi")
   q=wait_project(page,project["id"]); # await exact updated parameter, not old saved snapshot
   st=wait_db(page,lambda s:scene_layer(get_project(s,project["id"])[1])["params"].get(key)==hi)
   d=delta(a,b,scene);evidence.append(d)
   if changed(d["full"]) and (key not in LOCAL[scene] or d[LOCAL[scene][key][0]]["mae"]>max(.005,1.15*d[LOCAL[scene][key][1]]["mae"])):break
  assert any(changed(d["full"]) for d in evidence),(scene,key,evidence)
  if key in LOCAL[scene]:
   target,off=LOCAL[scene][key]
   assert any(changed(d["full"]) and d[target]["mae"]>max(.005,1.15*d[off]["mae"]) for d in evidence),(scene,key,target,off,evidence)
  param(page,key,old)
  wait_db(page,lambda s:scene_layer(get_project(s,project["id"])[1])["params"].get(key)==old)
  ok(scene+" real scene parameter "+key+" min/max and independent location",evidence)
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
CASES={"gallery":case_gallery,**{s:functools.partial(scene_case,scene=s) for s in ACTIVE},"audio":case_audio,"history":case_history,"race":case_race,"image":case_image,"mobile":case_mobile,"legacy":case_legacy,**{"comfort-"+s:functools.partial(case_comfort,scene=s) for s in ACTIVE}}
chosen=[k for k in CASES if not args.only or k in args.only.split(",")]
if not chosen:raise SystemExit("No selected valid cases")
with tempfile.TemporaryDirectory(prefix="museqa-v04-http-") as tmp:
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
     CASES[name](page,ctx,base,folder)
     shader=[c for c in console if ("Shader Error" in c["text"] or "GL_INVALID" in c["text"] or "VALIDATE_STATUS false" in c["text"])]
     assert not errors and not external and not shader,(errors,external,shader)
     ok(name+" real local entry, no external request/page error/shader compilation failure",
        {"failedRequests":failed,"console":console})
     print("PASS case",name,flush=True)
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
