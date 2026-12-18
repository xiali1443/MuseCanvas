#!/usr/bin/env python3
"""Independent v0.3 real UI acceptance harness.

Actual static frozen dist, native user actions, read-only framebuffer PNG and
real IDB snapshot. Isolated disposable profile per case. No project mutation
through application-internal state. Browser corruption/quota injection cases
are explicitly labeled and isolated. Requires QA procedural fixtures.
"""
from __future__ import annotations
import argparse
import base64
import functools
import hashlib
import http.server
import json
import math
import shutil
import sys
import tempfile
import threading
import time
import traceback
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from PIL import Image
from browser_evidence import freeze_manifest,compare
from storage_evidence import snapshot,validate_blobs,fail_one_blob
sys.path.insert(0,str(Path(__file__).parents[1]/"acceptance"))
from editor_oracle import generate,measures,verify_landmarks,interpolate_numeric
from project_bundle_oracle import parse as parse_bundle,corrupt as corrupt_bundle

class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass

p=argparse.ArgumentParser()
p.add_argument("--dist",required=True,type=Path)
p.add_argument("--fixtures",required=True,type=Path,help="existing v0.2 independent original fixture dir")
p.add_argument("--output",required=True,type=Path)
p.add_argument("--chromium",default="/tmp/chromium")
p.add_argument("--only",default="")
a=p.parse_args()
a.dist=a.dist.resolve();a.fixtures=a.fixtures.resolve();a.output=a.output.resolve()
a.output.mkdir(parents=True,exist_ok=True);markers=a.output/"fixtures";marker_meta=generate(markers)
res={"scope":"v0.3 independent frozen production UI, synthetic local assets only","distManifest":freeze_manifest(a.dist),
     "markerOracle":marker_meta,"checks":[],"failures":[]}
def ok(name,detail=None):
 res["checks"].append({"name":name,"passed":True,"detail":detail})
def unverified(name,reason):
 res["checks"].append({"name":name,"passed":None,"detail":reason})
def tid(page,name):return page.get_by_test_id(name)
def ready(page):
 expect(page.locator(".live-canvas-host")).to_have_attribute("data-render-ready","true",timeout=45000)
 expect(tid(page,"live-canvas")).to_be_visible();page.wait_for_timeout(150)
def action(page,name):tid(page,name).click()
def input_data(page,name,value):
 node=tid(page,name);node.fill(format(value,'.12g') if isinstance(value,(int,float)) else str(value));node.press("Tab")
def seek(page,t):
 tid(page,"timeline-seek").fill(format(t,".12g"))
 expect(tid(page,"timeline-seek")).to_have_value(str(t) if isinstance(t,int) else format(t,'.12g'))
 page.wait_for_timeout(160)
def framebuffer(page,folder,name):
 node=tid(page,"live-canvas");data=node.evaluate("c=>({w:c.width,h:c.height,png:c.toDataURL('image/png')})")
 assert data["png"].startswith("data:image/png;base64,")
 path=folder/(name+".png");path.write_bytes(base64.b64decode(data["png"].split(",",1)[1]))
 assert Image.open(path).size==(data["w"],data["h"])
 return path
def screenshot(page,folder,name):
 page.screenshot(path=str(folder/(name+".png")))
def new_project(page,base,title,image=None,audio=None):
 page.goto(base);expect(tid(page,"home")).to_be_visible();action(page,"start-creation")
 expect(tid(page,"creation")).to_be_visible()
 if image:
  tid(page,"image-upload").set_input_files(str(image));expect(page.locator(".material-photo")).to_have_attribute("alt",image.name,timeout=15000)
 if audio:
  tid(page,"audio-upload").set_input_files(str(audio));expect(tid(page,"analysis-result")).to_contain_text("已完成",timeout=45000)
 input_data(page,"project-title",title)
 action(page,"enter-editor");expect(tid(page,"editor")).to_be_visible(timeout=45000);ready(page)
def canvas_meta(state):
 return (state["canvas"]["width"],state["canvas"]["height"])
def state_project(state,project_id=None):
 heads=state["heads"]
 if project_id is None:
  assert len(heads)==1,(heads,"ambiguous project")
  head=heads[0]
 else:
  head=next(x for x in heads if x["id"]==project_id)
 row=next(x for x in state["revisions"] if x["id"]==head["id"] and x["revision"]==head["revision"])
 return head,row["project"],row
def wait_store(page,predicate=lambda state:bool(state["heads"]),timeout=25):
 deadline=time.monotonic()+timeout;last=None
 while time.monotonic()<deadline:
  last=snapshot(page)
  try:
   if predicate(last):return last
  except (StopIteration,KeyError,IndexError):pass
  page.wait_for_timeout(150)
 raise AssertionError({"storageDidNotReachExpectedState":last})
def state_after(page,project_id,revision_min=None):
 st=wait_store(page,lambda s: any(h["id"]==project_id and (revision_min is None or h["revision"]>=revision_min) for h in s["heads"]))
 return state_project(st,project_id)[1]
def layer_for_asset(project,name):
 ar=next(x for x in project["assets"] if x["name"]==name)
 return next(x for x in project["layers"] if x.get("assetId")==ar["id"])
def layer(project,id):
 return next(x for x in project["layers"] if x["id"]==id)
def select_layer(page,id,additive=False):
 node=tid(page,"layer-"+id);node.click(modifiers=["Shift"] if additive else [])
 expect(node).to_have_attribute("aria-pressed","true")
def set_transform(page,key,value):
 input_data(page,"transform-"+key,value)
 page.wait_for_timeout(120)
def wait_revision(page,pid,before,expected_delta=1):
 project=state_after(page,pid,before+expected_delta)
 assert project["revision"]==before+expected_delta,(before,project["revision"],expected_delta)
 return project
def near(actual,expected,epsilon=.6):
 assert abs(actual-expected)<=epsilon,(actual,expected,epsilon)
def frame_restore(a,b):
 d=compare(a,b);assert d["MAEByte"]<.05,d
 return d
def locate_stage(page):
 node=tid(page,"stage-overlay");expect(node).to_be_visible()
 return node
def screen_point(page,x,y):
 return locate_stage(page).evaluate("(svg,p)=>{let q=new DOMPoint(p.x,p.y).matrixTransform(svg.getScreenCTM());return {x:q.x,y:q.y}}",{"x":x,"y":y})
def native_drag(page,start,end,hold=False,steps=8,alt=False):
 if alt:page.keyboard.down("Alt")
 try:
  page.mouse.move(start["x"],start["y"]);page.mouse.down()
  page.mouse.move(end["x"],end["y"],steps=steps);page.wait_for_timeout(180)
  if not hold:page.mouse.up();page.wait_for_timeout(180)
 finally:
  if alt and not hold:page.keyboard.up("Alt")
def release(page,alt=False):
 page.mouse.up()
 if alt:page.keyboard.up("Alt")
 page.wait_for_timeout(180)
def png_export(page,folder,name):
 action(page,"export-open");expect(tid(page,"export-dialog")).to_be_visible()
 action(page,"export-format-png")
 with page.expect_download(timeout=90000) as event:action(page,"download-artwork")
 path=folder/(name+".png");event.value.save_as(str(path))
 expect(tid(page,"export-success")).to_be_visible(timeout=90000)
 with Image.open(path) as im:im.load();assert im.format=="PNG"
 page.get_by_role("button",name="关闭导出",exact=True).click();return path
def fixture_state(page,folder,title="QA v0.3 editing",with_audio=True):
 # Initial orientation image makes an independent, non-magenta/non-green background.
 new_project(page,origin,title,a.fixtures/"orientation-alpha.png",a.fixtures/"rhythm-120bpm.wav" if with_audio else None)
 state=wait_store(page);head,proj,_=state_project(state)
 assert head["title"]==title and proj["title"]==title
 return proj

def add_image_layer(page,p,asset):
 before=p["revision"];tid(page,"add-image-file").set_input_files(str(asset))
 pid=p["id"]
 q=wait_revision(page,pid,before)
 ready(page);return q,layer_for_asset(q,asset.name)

def case_editor(page,ctx,base,folder):
 p=fixture_state(page,folder,"QA editor geometry")
 pid=p["id"]
 p,la=add_image_layer(page,p,markers/"qa-marker-a.png");ida=la["id"]
 p,lb=add_image_layer(page,p,markers/"qa-marker-b.png");idb=lb["id"]
 # A and B become large enough for robust raster color witnesses and native
 # handle use while retaining a separate position. Numeric transform controls
 # are real input fields; read actual persisted revisions after every commit.
 select_layer(page,ida)
 for k,v in [("x",480),("y",400),("width",320),("height",192)]:
  old=p["revision"];set_transform(page,k,v);p=wait_revision(page,pid,old)
 select_layer(page,idb)
 for k,v in [("x",1320),("y",400),("width",300),("height",210)]:
  old=p["revision"];set_transform(page,k,v);p=wait_revision(page,pid,old)
 image=framebuffer(page,folder,"separate-markers")
 a0=verify_landmarks(image,"a",layer(p,ida)["transform"],canvas_meta(p))
 b0=verify_landmarks(image,"b",layer(p,idb)["transform"],canvas_meta(p))
 ok("actual two independently positioned image layers",{"a":a0,"b":b0})
 st=snapshot(page)
 ok("actual IDB contains original image/audio byte hashes",validate_blobs(st,[a.fixtures/"orientation-alpha.png",a.fixtures/"rhythm-120bpm.wav",markers/"qa-marker-a.png",markers/"qa-marker-b.png"]))
 screenshot(page,folder,"geometry-ui")

 # Single native actual pointer drag at fixed time. Alt bypasses snapping;
 # expected logical delta obtained independently using intended stage points.
 select_layer(page,ida);t0=layer(p,ida)["transform"]
 start=screen_point(page,t0["x"],t0["y"])
 end=screen_point(page,t0["x"]+180,t0["y"]+100)
 mid=screen_point(page,t0["x"]+90,t0["y"]+50)
 before_image=framebuffer(page,folder,"drag-before")
 native_drag(page,start,mid,hold=True,alt=True)
 mid_image=framebuffer(page,folder,"drag-mid")
 # Before release, real composited framebuffer changed, but authored saved
 # project revision must not change. This guards coalescence.
 dmid=compare(before_image,mid_image);assert not dmid["exact"],dmid
 previewst=snapshot(page);assert state_project(previewst,pid)[1]["revision"]==p["revision"]
 page.mouse.move(end["x"],end["y"],steps=8);page.wait_for_timeout(180)
 last_image=framebuffer(page,folder,"drag-last-preview");release(page,alt=True)
 q=wait_revision(page,pid,p["revision"])
 t1=layer(q,ida)["transform"];near(t1["x"],t0["x"]+180,3);near(t1["y"],t0["y"]+100,3)
 committed_image=framebuffer(page,folder,"drag-committed")
 restore=frame_restore(last_image,committed_image)
 witness=verify_landmarks(committed_image,"a",t1,canvas_meta(q))
 ok("native hold multiple previews, exactly one authored revision",{"delta":[t1["x"]-t0["x"],t1["y"]-t0["y"]],"previewChange":dmid,"commitReplay":restore,"geometry":witness})

 # One undo exactly returns pregesture content, monotonic revision.
 action(page,"undo");u=wait_revision(page,pid,q["revision"])
 assert layer(u,ida)["transform"]==t0
 replay=frame_restore(before_image,framebuffer(page,folder,"drag-undone"))
 action(page,"redo");r=wait_revision(page,pid,u["revision"])
 assert layer(r,ida)["transform"]==t1
 ok("gesture undo/redo content exact and monotonic revisions",{"revisionSequence":[p["revision"],q["revision"],u["revision"],r["revision"]],"restoredPixels":replay})
 p=r
 # Escape real hold should cancel without authored project modification.
 select_layer(page,ida);start=screen_point(page,t1["x"],t1["y"]);end=screen_point(page,t1["x"]+110,t1["y"]+80)
 can0=framebuffer(page,folder,"escape-before")
 native_drag(page,start,end,hold=True,alt=True)
 page.keyboard.press("Escape");release(page,alt=True)
 page.wait_for_timeout(700)
 can1=framebuffer(page,folder,"escape-after")
 latest=state_after(page,pid);assert latest["revision"]==p["revision"]
 ok("native Escape during held gesture no commit",frame_restore(can0,can1))

 # Single bottom-right handle, aspect-preserving intended Δwidth 160,
 # Δheight 96. Compare opposite anchor and actual true visual landmarks.
 select_layer(page,ida);t0=layer(p,ida)["transform"]
 handle=tid(page,"resize-se").bounding_box();assert handle
 pos={"x":handle["x"]+handle["width"]/2,"y":handle["y"]+handle["height"]/2}
 # Convert intended logical displacement via actual overlay CSS matrix.
 a0=screen_point(page,t0["x"],t0["y"]);a1=screen_point(page,t0["x"]+160,t0["y"]+96)
 native_drag(page,pos,{"x":pos["x"]+a1["x"]-a0["x"],"y":pos["y"]+a1["y"]-a0["y"]})
 p=wait_revision(page,pid,p["revision"]);t=layer(p,ida)["transform"]
 near(t["width"],t0["width"]+160,4);near(t["height"],t0["height"]+96,4)
 near(t["x"]-t["width"]/2,t0["x"]-t0["width"]/2,3)
 near(t["y"]-t["height"]/2,t0["y"]-t0["height"]/2,3)
 ok("native SE resize preserves opposite anchor/aspect",verify_landmarks(framebuffer(page,folder,"resized"),"a",t,canvas_meta(p)))

 # Rotate from actual handle toward +90 degrees clockwise about stage center.
 h=tid(page,"rotate-handle").bounding_box();assert h
 c=screen_point(page,t["x"],t["y"]);hp={"x":h["x"]+h["width"]/2,"y":h["y"]+h["height"]/2}
 dx,dy=hp["x"]-c["x"],hp["y"]-c["y"]
 native_drag(page,hp,{"x":c["x"]-dy,"y":c["y"]+dx})
 p=wait_revision(page,pid,p["revision"]);rot=layer(p,ida)["transform"];near(rot["rotation"],90,4)
 ok("native rotate handle actual corner orientation",verify_landmarks(framebuffer(page,folder,"rotated"),"a",rot,canvas_meta(p)))

 # Group selection and actual drag, compare both offsets independently.
 select_layer(page,ida);select_layer(page,idb,additive=True)
 expect(tid(page,"selection-box-"+ida)).to_be_visible();expect(tid(page,"selection-box-"+idb)).to_be_visible()
 ta,tb=layer(p,ida)["transform"],layer(p,idb)["transform"]
 s=screen_point(page,ta["x"],ta["y"]);e=screen_point(page,ta["x"]+80,ta["y"]+65)
 native_drag(page,s,e,alt=True)
 q=wait_revision(page,pid,p["revision"])
 for lid,old in [(ida,ta),(idb,tb)]:
  t=layer(q,lid)["transform"];near(t["x"],old["x"]+80,3);near(t["y"],old["y"]+65,3)
  near(t["rotation"],old["rotation"],.1)
 img=framebuffer(page,folder,"group-move")
 ok("multi-select native translate both, single authored revision",{
    "a":verify_landmarks(img,"a",layer(q,ida)["transform"],canvas_meta(q)),
    "b":verify_landmarks(img,"b",layer(q,idb)["transform"],canvas_meta(q))})
 p=q

 screenshot(page,folder,"group-selected-ui")

 # View-only pan/zoom: physical canvas box changes, native pixels and
 # authored saved revision unchanged. Reset returns the prior view.
 single=layer(p,ida)["transform"]
 select_layer(page,ida)
 frame0=framebuffer(page,folder,"view-before")
 box0=tid(page,"stage-overlay").bounding_box()
 action(page,"zoom-in");expect(tid(page,"zoom-reset")).to_contain_text("125%")
 box1=tid(page,"stage-overlay").bounding_box();assert box1 and box0
 near(box1["width"]/box0["width"],1.25,.03)
 action(page,"tool-pan")
 c=screen_point(page,single["x"],single["y"])
 native_drag(page,c,{"x":c["x"]+42,"y":c["y"]+32})
 box2=tid(page,"stage-overlay").bounding_box()
 assert box2 and abs(box2["x"]-box1["x"])>=20,box2
 view=frame_restore(frame0,framebuffer(page,folder,"view-panned"))
 assert state_after(page,pid)["revision"]==p["revision"]
 # A true drag under the scaled, panned transform must map the intended
 # logical units, rather than treating CSS coordinates as stage pixels.
 action(page,"tool-select")
 start=screen_point(page,single["x"],single["y"]);end=screen_point(page,single["x"]+60,single["y"]+50)
 native_drag(page,start,end,alt=True)
 q=wait_revision(page,pid,p["revision"]);moved=layer(q,ida)["transform"]
 near(moved["x"],single["x"]+60,3);near(moved["y"],single["y"]+50,3)
 action(page,"zoom-reset");expect(tid(page,"zoom-reset")).to_contain_text("100%")
 ok("view-only zoom/pan no authored edit; inverse logical drag at zoom/pan",{"before":box0,"zoom":box1,"pan":box2,"viewFramebuffer":view,"movement":moved})
 p=q
 # Snap actual object center to stage center: choose intended x=945, a
 # 15 logical px (~5 CSS px) offset inside announced 7px snap threshold.
 expect(tid(page,"snap-toggle")).to_have_attribute("aria-pressed","true")
 t=layer(p,ida)["transform"];start=screen_point(page,t["x"],t["y"]);end=screen_point(page,945,t["y"]+35)
 native_drag(page,start,end,hold=True)
 assert page.locator(".muse-snap-guide").count()>0
 screenshot(page,folder,"snap-guide");release(page)
 p=wait_revision(page,pid,p["revision"])
 near(layer(p,ida)["transform"]["x"],p["canvas"]["width"]/2,1)
 ok("actual snap guide and center alignment",layer(p,ida)["transform"])

 # Lock and actual attempted stage drag. No history or actual frame change.
 select_layer(page,ida);action(page,"lock-"+ida);p=wait_revision(page,pid,p["revision"])
 assert layer(p,ida)["locked"];expect(tid(page,"transform-x")).to_be_disabled()
 locked=framebuffer(page,folder,"locked-before");t=layer(p,ida)["transform"]
 start=screen_point(page,t["x"],t["y"]);end=screen_point(page,t["x"]+90,t["y"]+90)
 native_drag(page,start,end,alt=True);page.wait_for_timeout(600)
 assert state_after(page,pid)["revision"]==p["revision"]
 ok("locked selected layer blocks actual drag and controls",frame_restore(locked,framebuffer(page,folder,"locked-after")))
 action(page,"lock-"+ida);p=wait_revision(page,pid,p["revision"]);assert not layer(p,ida)["locked"]

 # Concurrent keyboard undo against an active native drag. Expected prior
 # history operation (unlock) is undone, stale gesture cannot reapply.
 select_layer(page,ida);t=layer(p,ida)["transform"];s=screen_point(page,t["x"],t["y"]);e=screen_point(page,t["x"]+90,t["y"]+40)
 native_drag(page,s,e,hold=True);page.keyboard.press("Control+z")
 page.mouse.move(e["x"]+15,e["y"]+10,steps=4);release(page)
 q=wait_revision(page,pid,p["revision"])
 assert layer(q,ida)["locked"] and layer(q,ida)["transform"]==t,(p,q)
 ok("undo while pointer held invalidates stale gesture, no second revision",{"revision":q["revision"]})
 p=q
 action(page,"lock-"+ida);p=wait_revision(page,pid,p["revision"])

 # Actual rename, invalid dimension rejection, layer duplication and ordering.
 select_layer(page,ida);input_data(page,"layer-name","QA renamed marker");p=wait_revision(page,pid,p["revision"])
 assert layer(p,ida)["name"]=="QA renamed marker"
 invalid=tid(page,"transform-width");old=layer(p,ida)["transform"]["width"]
 invalid.fill("-1");invalid.press("Tab");page.wait_for_timeout(650)
 assert state_after(page,pid)["revision"]==p["revision"] and float(invalid.input_value())==round(old,2)
 ok("rename and bad dimension do not corrupt project")
 # Place two same-aspect layers overlapping; B initially above A.
 for lid in (ida,idb):
  select_layer(page,lid)
  for key,val in [("x",960),("y",540),("rotation",0),("width",400),("height",240)]:
   old=layer(p,lid)["transform"][key]
   if abs(old-val)>.005:
    set_transform(page,key,val);p=wait_revision(page,pid,p["revision"])
 top=framebuffer(page,folder,"stack-b-top")
 with Image.open(top) as im:
  center=(im.width//2,im.height//2);color=im.convert("RGB").getpixel(center)
 assert color[1]>210 and color[0]<70,color
 select_layer(page,ida);action(page,"layer-up");p=wait_revision(page,pid,p["revision"])
 assert p["layers"][-1]["id"]==ida
 up=framebuffer(page,folder,"stack-a-top")
 with Image.open(up) as im:
  color2=im.convert("RGB").getpixel((im.width//2,im.height//2))
 assert color2[0]>210 and color2[2]>190 and color2[1]<70,color2
 ok("actual layer order changes overlap witness",{"Btop":color,"Atop":color2})
 # Opacity zero should expose B exactly at center; show again restores.
 tid(page,"transform-opacity").fill("0");p=wait_revision(page,pid,p["revision"])
 op0=framebuffer(page,folder,"opacity-zero")
 with Image.open(op0) as im:under=im.convert("RGB").getpixel((im.width//2,im.height//2))
 assert under==color,(under,color)
 tid(page,"transform-opacity").fill("1");p=wait_revision(page,pid,p["revision"])
 ok("actual opacity zero contributes no pixel",frame_restore(up,framebuffer(page,folder,"opacity-restored")))
 action(page,"visibility-"+ida);p=wait_revision(page,pid,p["revision"])
 assert not layer(p,ida)["visible"]
 assert frame_restore(op0,framebuffer(page,folder,"hidden-a"))["exact"]
 action(page,"visibility-"+ida);p=wait_revision(page,pid,p["revision"])
 select_layer(page,ida);old_assets=len(p["assets"]);old_ids={l["id"] for l in p["layers"]}
 action(page,"duplicate-layer");p=wait_revision(page,pid,p["revision"])
 dup=next(l for l in p["layers"] if l["id"] not in old_ids)
 assert dup["assetId"]==layer(p,ida)["assetId"] and dup["id"]!=ida and len(p["assets"])==old_assets
 action(page,"delete-selection");p=wait_revision(page,pid,p["revision"])
 assert all(l["id"]!=dup["id"] for l in p["layers"])
 ok("actual visibility/duplicate unique IDs/shared asset/delete restoration")
 # Add actual text and edit content. Verify visible raster difference without
 # relying on potentially platform-dependent font glyph matching.
 t0=framebuffer(page,folder,"before-text")
 action(page,"add-text");p=wait_revision(page,pid,p["revision"]);text_layer=next(l for l in reversed(p["layers"]) if l["kind"]=="text")
 input_data(page,"text-content","SOUNDS BECOME LIGHT");p=wait_revision(page,pid,p["revision"])
 assert layer(p,text_layer["id"])["text"]=="SOUNDS BECOME LIGHT"
 t1=framebuffer(page,folder,"actual-text")
 delta=compare(t0,t1);assert not delta["exact"],delta
 ok("actual added/edited text changes compositor output",delta)
 screenshot(page,folder,"text-layer-ui")

def selected_frame_id(page,track=None):
 # Read actual visible keyframe element identity, not generated by QA.
 loc=page.locator('[data-testid^="keyframe-"][aria-pressed="true"]')
 if loc.count()==1:return loc.get_attribute("data-testid").removeprefix("keyframe-")
 if track and len(track["frames"])==1:return track["frames"][0]["id"]
 raise AssertionError("select a real keyframe before editing")

def case_keyframes(page,ctx,base,folder):
 p=fixture_state(page,folder,"QA keyframes")
 pid=p["id"];p,la=add_image_layer(page,p,markers/"qa-marker-a.png");lid=la["id"]
 select_layer(page,lid)
 for k,v in [("x",400),("y",400),("width",320),("height",192)]:
  old=p["revision"];set_transform(page,k,v);p=wait_revision(page,pid,old)
 # Set X track at t1. Merely inserting a second frame while inspector is
 # unchanged isn't evidence of animated movement, so modify actual key value.
 seek(page,1)
 tid(page,"key-property").select_option(label="位置 X")
 action(page,"add-keyframe")
 p=wait_revision(page,pid,p["revision"])
 t=next(t for t in p["tracks"] if t["target"]=={"area":"transform","key":"x","layerId":lid})
 assert len(t["frames"])==1 and t["frames"][0]["time"]==1
 trackid=t["id"];id0=t["frames"][0]["id"];tid(page,"keyframe-"+id0).click()
 input_data(page,"key-value",400) # may be unchanged; no revision expected
 seek(page,5);action(page,"add-keyframe")
 p=wait_revision(page,pid,p["revision"])
 t=next(tr for tr in p["tracks"] if tr["id"]==trackid)
 assert len(t["frames"])==2 and t["frames"][1]["time"]==5
 id1=t["frames"][1]["id"];tid(page,"keyframe-"+id1).click()
 input_data(page,"key-value",1100)
 p=wait_revision(page,pid,p["revision"])
 t=next(x for x in p["tracks"] if x["id"]==trackid)
 assert [(f["time"],f["value"]) for f in t["frames"]]==[(1,400),(5,1100)]
 witness0=verify_landmarks(framebuffer(page,folder,"key-at-last"),"a",{**layer(p,lid)["transform"],"x":1100},canvas_meta(p))
 screenshot(page,folder,"keyframe-timeline-ui")
 results=[]
 # Evaluate hand-specified midpoints rather than using app's evaluator as oracle.
 for ease in ("linear","ease-in","ease-out","hold","ease-in-out"):
  tid(page,"keyframe-"+id0).click()
  old=next(x for x in p["tracks"] if x["id"]==t["id"])["frames"][0]["easing"]
  if old!=ease:
   tid(page,"key-easing").select_option(ease)
   p=wait_revision(page,pid,p["revision"])
  seek(page,3)
  x=interpolate_numeric(400,1100,3,1,5,ease)
  img=framebuffer(page,folder,"mid-"+ease)
  out=verify_landmarks(img,"a",{**layer(p,lid)["transform"],"x":x},canvas_meta(p))
  results.append({"ease":ease,"expectedX":x,"landmark":out})
 ok("real keyframe endpoints and five interpolation modes via actual framebuffer",{"end":witness0,"midpoints":results})

 # Seek A/B/A with no authored mutations. Rendered pixels must repeat.
 seek(page,2);fa=framebuffer(page,folder,"seek-A")
 seek(page,4);fb=framebuffer(page,folder,"seek-B")
 seek(page,2);fc=framebuffer(page,folder,"seek-A-return")
 d=compare(fa,fb);assert not d["exact"],d
 assert state_after(page,pid)["revision"]==p["revision"]
 ok("keyframe scene actual random seek A/B/A exact",{"different":d,"revisit":frame_restore(fa,fc)})

 # Move a real keyframe along visible timeline via pointer, not API. Timeline
 # width is read from actual rendered key track while expected Δ computed
 # independently from project duration. The key-time field edits are a
 # separate valid path tested if exposed.
 tid(page,"keyframe-"+id1).click()
 key=tid(page,"keyframe-"+id1).bounding_box();track=tid(page,"key-track-"+t["id"]).bounding_box()
 assert key and track
 start={"x":key["x"]+key["width"]/2,"y":key["y"]+key["height"]/2}
 # Actual track spans duration; 1s target 5→6.
 dpx=track["width"]/p["duration"]
 native_drag(page,start,{"x":start["x"]+dpx,"y":start["y"]},steps=8)
 q=wait_revision(page,pid,p["revision"])
 moved=next(f for x in q["tracks"] for f in x["frames"] if f["id"]==id1)
 near(moved["time"],6,.15)
 ok("actual keyframe pointer relocation retains identity",{"oldTime":5,"actualNewTime":moved["time"]})
 p=q
 tid(page,"keyframe-"+id1).click();action(page,"delete-keyframe")
 q=wait_revision(page,pid,p["revision"])
 assert all(f["id"]!=id1 for tr in q["tracks"] for f in tr["frames"])
 action(page,"undo");r=wait_revision(page,pid,q["revision"])
 assert any(f["id"]==id1 and f["time"]==moved["time"] for tr in r["tracks"] for f in tr["frames"])
 ok("actual delete keyframe and one undo restores moved ID+time")
 p=r

 # True export at a chosen frame; verify geometry in actual downloaded PNG,
 # not the visible screenshot. Persist and refresh test is separate case.
 seek(page,3);out=png_export(page,folder,"keyframe-export")
 t=next(x for x in p["tracks"] if x["id"]==trackid)
 f0,f1=t["frames"]
 expected=interpolate_numeric(f0["value"],f1["value"],3,f0["time"],f1["time"],f0["easing"])
 ok("real PNG export uses the same keyframed scene evaluation",verify_landmarks(out,"a",{**layer(p,lid)["transform"],"x":expected},canvas_meta(p),tolerance=8))

def title_input(page):
 return page.get_by_role("textbox",name="作品名称",exact=True)
def ensure_saved(page,pid,rev,editor_time=None):
 expect(tid(page,"save-status")).to_contain_text("已保存",timeout=30000)
 st=wait_store(page,lambda s:any(h["id"]==pid and h["revision"]==rev for h in s["heads"]) and (editor_time is None or abs(state_project(s,pid)[2]["editor"]["timeSec"]-editor_time)<.001))
 return state_project(st,pid)
def content(p):
 return {k:v for k,v in p.items() if k not in ("id","title","revision")}
def go_home(page):
 page.get_by_role("button",name="返回首页",exact=True).click()
 expect(tid(page,"home")).to_be_visible()
def reopen(page,pid):
 action(page,"open-"+pid);expect(tid(page,"editor")).to_be_visible(timeout=45000);ready(page)
def export_bundle(page,folder):
 with page.expect_download(timeout=45000) as event:action(page,"download-project")
 path=folder/"actual-project.musecanvas"
 event.value.save_as(str(path))
 return path,parse_bundle(path)
def case_storage(page,ctx,base,folder):
 p=fixture_state(page,folder,"QA 保存再打开")
 pid=p["id"]
 p,la=add_image_layer(page,p,markers/"qa-marker-a.png");lid=la["id"]
 select_layer(page,lid)
 for key,val in [("x",640),("width",320),("height",192)]:
  set_transform(page,key,val);p=wait_revision(page,pid,p["revision"])
 seek(page,2);tid(page,"key-property").select_option(label="位置 X");action(page,"add-keyframe")
 p=wait_revision(page,pid,p["revision"])
 seek(page,4);action(page,"add-keyframe");p=wait_revision(page,pid,p["revision"])
 tid(page,"keyframe-"+p["tracks"][0]["frames"][-1]["id"]).click();input_data(page,"key-value",1000);p=wait_revision(page,pid,p["revision"])
 seek(page,3)
 _,p,row=ensure_saved(page,pid,p["revision"],3)
 action(page,"save-project")
 _,p,row=ensure_saved(page,pid,p["revision"],3)
 assert row["mode"]=="manual" and row["editor"]["selectedLayerId"]==lid
 real_hashes=validate_blobs(snapshot(page),[a.fixtures/"orientation-alpha.png",a.fixtures/"rhythm-120bpm.wav",markers/"qa-marker-a.png"])
 ok("automatic project/editor time and explicit manual save persist exact real original bytes, keyframe and selection",{"revision":p["revision"],"editor":row["editor"],"bytes":real_hashes})
 before=framebuffer(page,folder,"before-refresh")
 output0=png_export(page,folder,"before-refresh-output")
 bundle,info=export_bundle(page,folder)
 assert info["manifest"]["project"]==p,(info["manifest"]["project"],p)
 assert info["manifest"]["editor"]==row["editor"],(info["manifest"]["editor"],row["editor"])
 assert set(info["records"])==set(real_hashes["expectedFixtureHashes"])
 for h,r in info["records"].items():
  expected=real_hashes["expectedFixtureHashes"][h];assert r["byteLength"]==expected["size"]
 ok("actual portable file independent binary parse and exact asset SHA",{"byteLength":info["bytes"],"sha256":info["sha256"],"records":info["records"]})

 page.reload();expect(tid(page,"home")).to_be_visible();expect(tid(page,"recent-"+pid)).to_be_visible(timeout=15000)
 reopen(page,pid)
 expect(title_input(page)).to_have_value(p["title"]);expect(tid(page,"layer-"+lid)).to_have_attribute("aria-pressed","true")
 assert abs(float(tid(page,"timeline-seek").input_value())-3)<.001
 replay=frame_restore(before,framebuffer(page,folder,"after-refresh"))
 output1=png_export(page,folder,"after-refresh-output")
 assert hashlib.sha256(output0.read_bytes()).hexdigest()==hashlib.sha256(output1.read_bytes()).hexdigest()
 ok("browser reload → real recent works → saved position / media / tracks / compositor / exported PNG exact",{"framebuffer":replay,"pngSHA":hashlib.sha256(output1.read_bytes()).hexdigest()})

 # New project same original source image, isolated project ID and no duplicate blob.
 go_home(page)
 action(page,"new-project");expect(tid(page,"creation")).to_be_visible()
 tid(page,"image-upload").set_input_files(str(a.fixtures/"orientation-alpha.png"));expect(page.locator(".material-photo")).to_have_attribute("alt","orientation-alpha.png",timeout=15000)
 input_data(page,"project-title","QA 第二作品");action(page,"enter-editor");ready(page)
 st=wait_store(page,lambda s:len(s["heads"])==2);pid2=next(h["id"] for h in st["heads"] if h["id"]!=pid)
 _,p2,_=state_project(st,pid2);assert p2["title"]=="QA 第二作品" and len(p2["assets"])==1 and not p2["tracks"]
 assert len(st["blobs"])==3
 go_home(page);reopen(page,pid)
 assert state_project(snapshot(page),pid)[1]==p
 ok("multiple projects remain isolated; identical actual media content deduplicates",{"original":pid,"other":pid2,"uniqueBlobs":len(st["blobs"])})

 # Real portable import through home actual file input; distinct ID, no mutation
 # to original, actual compositor and decoded PNG match.
 go_home(page);tid(page,"project-file-input").set_input_files(str(bundle))
 expect(tid(page,"editor")).to_be_visible(timeout=45000);ready(page)
 st=wait_store(page,lambda s:len(s["heads"])==3)
 fork_id=next(h["id"] for h in st["heads"] if h["id"] not in (pid,pid2))
 _,fork,row2=state_project(st,fork_id)
 assert fork["revision"]==0 and content(fork)==content(p) and row2["editor"]==row["editor"]
 assert state_project(st,pid)[1]==p and len(st["blobs"])==3
 imported=frame_restore(before,framebuffer(page,folder,"portable-import"))
 output2=png_export(page,folder,"portable-import-output")
 assert hashlib.sha256(output0.read_bytes()).hexdigest()==hashlib.sha256(output2.read_bytes()).hexdigest()
 ok("actual portable import new ID preserves exact project and pixels",{"distinctId":fork_id,"framebuffer":imported,"pngSHA":hashlib.sha256(output2.read_bytes()).hexdigest()})

 # Every corrupt file independently generated from actual download; verify heads,
 # revision rows, original projects, and original byte hashes unchanged.
 corruptions=corrupt_bundle(bundle,folder/"malformed")
 go_home(page)
 original_ids={h["id"] for h in snapshot(page)["heads"]}
 for name,path in corruptions.items():
  tid(page,"project-file-input").set_input_files(path)
  expect(page.locator(".recent-works [role=alert]")).to_be_visible(timeout=15000)
  expect(tid(page,"home")).to_be_visible()
  st=snapshot(page);assert {h["id"] for h in st["heads"]}==original_ids
  assert state_project(st,pid)[1]==p and state_project(st,fork_id)[1]==fork
  validate_blobs(st,[a.fixtures/"orientation-alpha.png",a.fixtures/"rhythm-120bpm.wav",markers/"qa-marker-a.png"])
  ok("actual malformed project rejection: "+name,page.locator(".recent-works [role=alert]").inner_text())
 reopen(page,pid);screenshot(page,folder,"reopened-original-ui")

def case_recovery(page,ctx,base,folder):
 p=fixture_state(page,folder,"QA recovery corruption",with_audio=False)
 pid=p["id"];original=framebuffer(page,folder,"good-base")
 _,p,row=ensure_saved(page,pid,p["revision"])
 base_revision=p["revision"]
 q,la=add_image_layer(page,p,markers/"qa-marker-b.png")
 _,q,rowq=ensure_saved(page,pid,q["revision"])
 st=snapshot(page);assert state_project(st,pid)[0]["previousRevision"]==base_revision
 corrupt_sha=hashlib.sha256((markers/"qa-marker-b.png").read_bytes()).hexdigest()
 assert corrupt_sha in {a["sha256"] for a in rowq["assetRefs"]} and corrupt_sha not in {a["sha256"] for a in row["assetRefs"]}
 go_home(page)
 assert fail_one_blob(page,corrupt_sha)
 st=snapshot(page);assert next(r for r in st["blobs"] if r["sha256"]==corrupt_sha)["actualSha256"]!=corrupt_sha
 page.reload();expect(tid(page,"home")).to_be_visible();expect(tid(page,"open-"+pid)).to_be_visible()
 action(page,"open-"+pid);expect(page.locator(".recent-works [role=alert]")).to_be_visible(timeout=20000)
 expect(tid(page,"home")).to_be_visible()
 assert state_project(snapshot(page),pid)[1]==q
 ok("actual corrupted IDB asset is rejected, original head remains",page.locator(".recent-works [role=alert]").inner_text())
 action(page,"recover-"+pid);expect(tid(page,"editor")).to_be_visible(timeout=45000);ready(page)
 st=wait_store(page,lambda s:len(s["heads"])==2)
 rid=next(h["id"] for h in st["heads"] if h["id"]!=pid)
 _,recovered,rrow=state_project(st,rid);assert recovered["revision"]==0 and "恢复副本" in recovered["title"] and content(recovered)==content(p) and rrow["editor"]==row["editor"]
 assert state_project(st,pid)[1]==q
 ok("actual recovery opens previous valid project as distinct saved fork, no silent overwrite",{"previousRevision":base_revision,"recoveredId":rid,"pixels":frame_restore(original,framebuffer(page,folder,"recovered-base"))})
 screenshot(page,folder,"recovered-ui")

def case_conflict(page,ctx,base,folder):
 p=fixture_state(page,folder,"QA simultaneous tabs",with_audio=False)
 pid=p["id"];ensure_saved(page,pid,p["revision"])
 other=ctx.new_page()
 try:
  other.goto(base);expect(tid(other,"home")).to_be_visible();expect(tid(other,"open-"+pid)).to_be_visible();reopen(other,pid)
  title_input(page).fill("first tab edited");title_input(page).press("Tab")
  q=wait_revision(page,pid,p["revision"]);_,q,_=ensure_saved(page,pid,q["revision"])
  title_input(other).fill("second tab edited");title_input(other).press("Tab")
  expect(tid(other,"storage-error")).to_contain_text("已保存版本已变化",timeout=25000)
  expect(tid(other,"save-status")).to_contain_text("保存异常")
  assert state_project(snapshot(other),pid)[1]==q
  expect(title_input(other)).to_have_value("second tab edited")
  action(other,"save-as-copy")
  st=wait_store(other,lambda s:len(s["heads"])==2)
  copyid=next(h["id"] for h in st["heads"] if h["id"]!=pid)
  _,copy,_=state_project(st,copyid);assert "second tab edited" in copy["title"] and copy["revision"]==0
  assert state_project(st,pid)[1]==q and len(st["blobs"])==1
  ok("concurrent real editor tabs CAS prevents stale overwrite; preserve conflicted edit as separate copy",{"firstId":pid,"copyId":copyid,"winnerRevision":q["revision"]})
 finally:other.close()

def case_mobile(page,ctx,base,folder):
 p=fixture_state(page,folder,"QA mobile editing",with_audio=False);pid=p["id"]
 assert page.evaluate("document.documentElement.scrollWidth")<=391
 screenshot(page,folder,"mobile-first-ui")
 # True mobile touch at app-provided button and then use inspector visible tab.
 page.get_by_role("button",name="图层与特效",exact=True).tap()
 tid(page,"add-image-file").set_input_files(str(markers/"qa-marker-a.png"))
 q=wait_revision(page,pid,p["revision"]);lid=layer_for_asset(q,"qa-marker-a.png")["id"]
 page.get_by_role("button",name="参数调整",exact=True).tap();expect(tid(page,"transform-x")).to_be_visible()
 select_layer(page,lid) if tid(page,"layer-"+lid).is_visible() else None
 for k,v in [("width",500),("height",300)]:
  set_transform(page,k,v);q=wait_revision(page,pid,q["revision"])
 tid(page,"snap-toggle").tap();expect(tid(page,"snap-toggle")).to_have_attribute("aria-pressed","false")
 overlay=tid(page,"stage-overlay");overlay.scroll_into_view_if_needed()
 t=layer(q,lid)["transform"];s=screen_point(page,t["x"],t["y"]);e=screen_point(page,t["x"]+120,t["y"]+115)
 assert 0<s["x"]<390 and 0<s["y"]<844 and 0<e["x"]<390 and 0<e["y"]<844,(s,e)
 cdp=ctx.new_cdp_session(page)
 cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[s]})
 for i in range(1,7):
  xy={k:s[k]+(e[k]-s[k])*i/6 for k in ("x","y")}
  cdp.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[xy]})
 cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
 r=wait_revision(page,pid,q["revision"]);t2=layer(r,lid)["transform"]
 near(t2["x"],t["x"]+120,8);near(t2["y"],t["y"]+115,8)
 assert page.evaluate("document.documentElement.scrollWidth")<=391
 ok("actual 390px emulated touch drag moves image in logical coordinates",verify_landmarks(framebuffer(page,folder,"mobile-touch-image"),"a",t2,canvas_meta(r),tolerance=12))
 screenshot(page,folder,"mobile-after-touch")

def case_atomic_save(page,ctx,base,folder):
 p=fixture_state(page,folder,"QA quota and atomic save",with_audio=False)
 pid=p["id"];ensure_saved(page,pid,p["revision"])
 cdp=ctx.new_cdp_session(page);site=base.split("/demo-subpath/")[0]
 # Actual Chromium override. It was unavailable/ineffective in some earlier
 # browser profiles. Never count successful save under this override as failure proof.
 before=snapshot(page)
 hash_a=hashlib.sha256((markers/"qa-marker-a.png").read_bytes()).hexdigest()
 quota_error=None
 try:
  cdp.send("Storage.overrideQuotaForOrigin",{"origin":site,"quotaSize":1024})
  tid(page,"add-image-file").set_input_files(str(markers/"qa-marker-a.png"))
  expect(page.get_by_role("button",name="选择图层 qa-marker-a.png",exact=True)).to_be_visible(timeout=15000)
  deadline=time.monotonic()+20
  while time.monotonic()<deadline:
   page.wait_for_timeout(250)
   if tid(page,"storage-error").is_visible() or state_project(snapshot(page),pid)[1]["revision"]>p["revision"]:break
  st=snapshot(page)
  if tid(page,"storage-error").is_visible():
   quota_error=tid(page,"storage-error").inner_text()
   assert state_project(st,pid)[1]==p and hash_a not in {r["sha256"] for r in st["blobs"]}
   expect(page.get_by_role("button",name="选择图层 qa-marker-a.png",exact=True)).to_be_visible()
   ok("actual CDP quota override save rejected; stored prior revision and in-memory edit remain",quota_error)
  else:
   unverified("actual physical storage quota exhaustion",{"reason":"Browser CDP override did not force observed save rejection", "head":state_project(st,pid)[0]})
 except Exception as e:
  if "Protocol error" in str(e):
   unverified("actual physical storage quota exhaustion",{"reason":str(e)})
  else:raise
 finally:
  try:cdp.send("Storage.overrideQuotaForOrigin",{"origin":site})
  except Exception:pass
 if quota_error:
  action(page,"save-project")
  p=wait_revision(page,pid,p["revision"]);ensure_saved(page,pid,p["revision"]);ok("successful retry after removing actual quota override")
 else:
  st=snapshot(page);p=state_project(st,pid)[1];ensure_saved(page,pid,p["revision"])
 # Deterministic failure injection into real app IndexedDB save only, after
 # asset writes but before revision write, testing true transaction abort.
 page.evaluate("""()=>{const orig=IDBObjectStore.prototype.put;window.__qaRestorePut=()=>IDBObjectStore.prototype.put=orig;window.__qaFaults=0;IDBObjectStore.prototype.put=function(...args){if(this.name==='revisions'){window.__qaFaults++;throw new DOMException('QA simulated quota failure before revision write','QuotaExceededError')}return orig.apply(this,args)}}""")
 st0=snapshot(page)
 hb=hashlib.sha256((markers/"qa-marker-b.png").read_bytes()).hexdigest()
 assert hb not in {r["sha256"] for r in st0["blobs"]}
 tid(page,"add-image-file").set_input_files(str(markers/"qa-marker-b.png"))
 expect(page.get_by_role("button",name="选择图层 qa-marker-b.png",exact=True)).to_be_visible()
 expect(tid(page,"storage-error")).to_be_visible(timeout=20000)
 expect(tid(page,"save-status")).to_contain_text("保存异常")
 st1=snapshot(page);assert page.evaluate("window.__qaFaults")>=1
 assert st0==st1,(st0,st1)
 screenshot(page,folder,"real-ui-injected-failure")
 ok("explicit injected quota fault aborts real IndexedDB transaction atomically; edit stays in actual UI",tid(page,"storage-error").inner_text())
 page.evaluate("()=>{window.__qaRestorePut();return true}")
 action(page,"save-project");r=wait_revision(page,pid,p["revision"]);ensure_saved(page,pid,r["revision"])
 assert any(a["name"]=="qa-marker-b.png" for a in r["assets"])
 ok("real user retry persisted prior failed edit and actual new asset hash",validate_blobs(snapshot(page),[markers/"qa-marker-b.png"]))

def case_panels(page,ctx,base,folder):
 p=fixture_state(page,folder,"QA panels keyboard",with_audio=False);pid=p["id"]
 p,la=add_image_layer(page,p,markers/"qa-marker-a.png");lid=la["id"]
 select_layer(page,lid)
 for k,v in [("width",320),("height",192)]:
  set_transform(page,k,v);p=wait_revision(page,pid,p["revision"])
 left=page.locator(".library-panel");right=page.locator(".inspector-panel");timeline=page.locator(".timeline-panel")
 l0=left.bounding_box()["width"];r0=right.bounding_box()["width"];h0=timeline.bounding_box()["height"]
 tid(page,"resize-library").press("ArrowRight")
 near(left.bounding_box()["width"],l0+12,2)
 tid(page,"resize-inspector").press("ArrowLeft")
 near(right.bounding_box()["width"],r0+12,2)
 tid(page,"resize-timeline").press("ArrowUp")
 near(timeline.bounding_box()["height"],h0+12,2)
 div=tid(page,"resize-library").bounding_box();assert div
 s={"x":div["x"]+div["width"]/2,"y":div["y"]+div["height"]/2}
 old=left.bounding_box()["width"];native_drag(page,s,{"x":s["x"]+25,"y":s["y"]})
 near(left.bounding_box()["width"],old+25,3)
 action(page,"toggle-library");expect(left).to_be_hidden()
 action(page,"toggle-inspector");expect(right).to_be_hidden()
 action(page,"toggle-library");expect(left).to_be_visible()
 action(page,"toggle-inspector");expect(right).to_be_visible()
 # Keyboard/drag splitters and fold are UI view-only, not authored changes.
 assert state_after(page,pid)["revision"]==p["revision"]
 ok("keyboard and pointer splitters, left/right folding view-only",{"initial":[l0,r0,h0],"resized":[left.bounding_box()["width"],right.bounding_box()["width"],timeline.bounding_box()["height"]]})
 base=framebuffer(page,folder,"before-artpreview")
 action(page,"art-preview");expect(tid(page,"stage-overlay")).to_have_count(0)
 replay=frame_restore(base,framebuffer(page,folder,"artpreview"))
 action(page,"art-preview");expect(tid(page,"stage-overlay")).to_be_visible()
 ok("pure preview hides controls without changing true compositor",replay)
 select_layer(page,lid)
 overlay=tid(page,"stage-overlay");overlay.focus();overlay.press("Shift+ArrowRight")
 p2=wait_revision(page,pid,p["revision"]);near(layer(p2,lid)["transform"]["x"],layer(p,lid)["transform"]["x"]+10,1)
 # Ctrl+Z on layer-name text input should not undo project.
 inp=tid(page,"layer-name");inp.fill("temporary typing");inp.press("Control+z")
 assert state_after(page,pid)["revision"]==p2["revision"]
 # Do not commit test typing; set current authored label then blur.
 inp.fill(layer(p2,lid)["name"]);inp.press("Tab")
 ok("native canvas keyboard nudge and input text shortcut isolation")
 screenshot(page,folder,"resized-panel-ui")

def case_range(page,ctx,base,folder):
 p=fixture_state(page,folder,"QA layer timing",with_audio=False);pid=p["id"]
 p,la=add_image_layer(page,p,markers/"qa-marker-a.png");lid=la["id"]
 select_layer(page,lid)
 for k,v in [("width",400),("height",240)]:
  set_transform(page,k,v);p=wait_revision(page,pid,p["revision"])
 # Native edge geometry: trim start to about 3sec. Bounds from actual DOM.
 edge=tid(page,"clip-start-"+lid);edge.scroll_into_view_if_needed()
 eb=edge.bounding_box();rb=edge.evaluate("el=>el.closest('.timeline-track').getBoundingClientRect().width")
 assert eb and rb>0
 s={"x":eb["x"]+eb["width"]/2,"y":eb["y"]+eb["height"]/2}
 native_drag(page,s,{"x":s["x"]+3*rb/p["duration"],"y":s["y"]})
 p=wait_revision(page,pid,p["revision"]);range0=layer(p,lid)["range"];near(range0["start"],3,.15)
 seek(page,1);fa=framebuffer(page,folder,"outside-clip")
 assert not measures(fa)["witnesses"]["a-base"]
 seek(page,4);fb=framebuffer(page,folder,"inside-clip");geometry=verify_landmarks(fb,"a",layer(p,lid)["transform"],canvas_meta(p))
 ok("native timeline trim gates actual layer contribution at real seek times",{"range":range0,"inside":geometry})
 # Keyboard edit clip end; bounds preserved.
 tid(page,"clip-end-"+lid).press("ArrowLeft");q=wait_revision(page,pid,p["revision"])
 near(layer(q,lid)["range"]["end"],range0["end"]-.1,.001);p=q
 # Two distinct frames. Attempt duplicate timestamp from actual input and
 # verify invalid collision leaves original unique frame IDs/time/revision.
 seek(page,5);tid(page,"key-property").select_option(label="位置 X");action(page,"add-keyframe")
 p=wait_revision(page,pid,p["revision"])
 seek(page,7);action(page,"add-keyframe");p=wait_revision(page,pid,p["revision"])
 track=p["tracks"][0];f0,f1=track["frames"];action(page,"keyframe-"+f1["id"])
 input_data(page,"key-time",5);page.wait_for_timeout(1200)
 assert state_after(page,pid)["revision"]==p["revision"]
 assert state_after(page,pid)["tracks"]==p["tracks"]
 ok("actual key timestamp collision rejected; unique track identity and time uncorrupted")
 # Delete animated layer and undo, restores referenced frame IDs as well as real
 # pixel output at authored position.
 seek(page,6);before=framebuffer(page,folder,"animated-layer-before-delete")
 select_layer(page,lid);action(page,"delete-selection");q=wait_revision(page,pid,p["revision"])
 assert not any(l["id"]==lid for l in q["layers"])
 assert not any(tr["target"]["layerId"]==lid for tr in q["tracks"])
 assert not measures(framebuffer(page,folder,"animated-layer-deleted"))["witnesses"]["a-base"]
 action(page,"undo");r=wait_revision(page,pid,q["revision"]);assert content(r)==content(p)
 ok("actual undo after deleting animated layer restores linked IDs/frames and pixels",frame_restore(before,framebuffer(page,folder,"animated-layer-restored")))

cases={"range":case_range,"panels":case_panels,"atomic-save":case_atomic_save,"editor":case_editor,"keyframes":case_keyframes,"storage":case_storage,"recovery":case_recovery,"conflict":case_conflict,"mobile":case_mobile}
selected=[name for name in cases if not a.only or name in a.only.split(",")]
if not selected:raise SystemExit("No known QA cases selected")
with tempfile.TemporaryDirectory(prefix="museqa-v03-http-") as temp:
 root=Path(temp);shutil.copytree(a.dist,root,dirs_exist_ok=True);shutil.copytree(a.dist,root/"demo-subpath")
 server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=str(root)))
 threading.Thread(target=server.serve_forever,daemon=True).start()
 origin=f"http://127.0.0.1:{server.server_port}/demo-subpath/"
 try:
  with sync_playwright() as pw:
   browser=pw.chromium.launch(headless=True,executable_path=a.chromium,args=["--no-sandbox","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"])
   res["browser"]=browser.version
   for case in selected:
    folder=a.output/case;folder.mkdir(exist_ok=True)
    ctx=browser.new_context(viewport={"width":390,"height":844} if case=="mobile" else {"width":1366,"height":768},is_mobile=case=="mobile",has_touch=case=="mobile",device_scale_factor=1,accept_downloads=True)
    page=ctx.new_page();errs=[];remote=[];failed=[]
    prefix=f"http://127.0.0.1:{server.server_port}/"
    page.on("pageerror",lambda x:errs.append(str(x)))
    ctx.on("request",lambda r:remote.append(r.url) if not r.url.startswith((prefix,"blob:","data:")) else None)
    ctx.on("requestfailed",lambda r:failed.append({"url":r.url,"failure":r.failure}))
    ctx.on("page",lambda other:other.on("pageerror",lambda e:errs.append(str(e))))
    try:
     page.set_default_timeout(15000);cases[case](page,ctx,origin,folder)
     assert not errs and not remote,(errs,remote)
     ok(case+" actual local entry, no external request or pageerror",{"failedRequests":failed})
     print("PASS",case,flush=True)
    except Exception as e:
     res["failures"].append({"case":case,"error":repr(e),"trace":traceback.format_exc(),"pageErrors":errs,"externalRequests":remote,"failedRequests":failed})
     print("FAIL",case,repr(e),flush=True)
     try:screenshot(page,folder,"failure");(folder/"failure-dom.txt").write_text(page.locator("body").inner_text())
     except Exception:pass
    finally:
     ctx.close();(a.output/"result.json").write_text(json.dumps(res,ensure_ascii=False,indent=2)+"\n")
   browser.close()
 finally:server.shutdown();server.server_close()
print("passed",sum(c["passed"] is True for c in res["checks"]),"unverified",sum(c["passed"] is None for c in res["checks"]),"failures",len(res["failures"]))
raise SystemExit(bool(res["failures"]))
