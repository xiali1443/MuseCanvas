#!/usr/bin/env python3
"""Independent v1.1 perceptual-motion evidence. No renderer imports.

Capture uses actual frozen app, synthetic PCM, native canvas and timestamped
visible screen frames. Machine scores are diagnostics, *never* a substitute
for independent review at normal playback speed. --self-test/--plan-only/
--analyze-native/--blind-pack are CPU-only. --execute requires exclusive
browser/GPU from integrator. No private audio or API calls.
"""
from __future__ import annotations
import argparse, base64, functools, hashlib, http.server, json, math, os
from pathlib import Path
import random, re, shutil, subprocess, sys, threading, time, traceback, wave
import numpy as np
from PIL import Image
from scipy.signal import fftconvolve

SCENES=("luminous-reef","afterglow-highway","bloom-within","two-moons","starry-reverie","vinyl-memories")
CHANGED=("starry-reverie","two-moons","bloom-within")
# Broad, pre-registered semantic zones from v1.0 visible art. They are not
# selected from difference pixels; if new composition invalidates a region,
# record a blinded first-frame annotation before looking at later frames.
# Anchors are stability references, not required dynamic subjects.
ROIS={
 "luminous-reef":{"ray":(.29,.025,.87,.32),"near-jelly":(.09,.29,.43,.80),"fish":(.46,.25,.89,.63),"anchor":(.015,.08,.15,.29)},
 "afterglow-highway":{"road":(.24,.71,.76,.97),"reference":(.11,.49,.43,.76),"sky":(.07,.04,.93,.29),"anchor":(.38,.32,.62,.54)},
 "bloom-within":{"petal-left":(.12,.24,.45,.83),"petal-right":(.67,.15,.96,.80),"pollen":(.025,.05,.40,.94),"anchor":(.015,.03,.09,.18)},
 "two-moons":{"near-moon":(.56,.12,.81,.55),"far-moon":(.15,.05,.31,.25),"galaxy":(.02,.20,.54,.65),"anchor":(.05,.85,.97,.97)},
 "starry-reverie":{"sky":(.12,.07,.83,.54),"star-halo":(.77,.02,.98,.30),"water":(.51,.69,.96,.94),"anchor":(.035,.85,.20,.96)},
 "vinyl-memories":{"record-label":(.29,.36,.47,.55),"needle":(.56,.18,.75,.56),"record-outer":(.14,.40,.28,.69),"anchor":(.015,.03,.10,.20)}
}
ROLE_REQUIREMENTS={
 "starry-reverie":[["sky"],["water"]], "two-moons":[["near-moon","far-moon"],["galaxy"]],
 "bloom-within":[["petal-left","petal-right"],["pollen","petal-left","petal-right"]],
 "luminous-reef":[["ray"],["near-jelly"]], "afterglow-highway":[["road"],["reference"]],
 "vinyl-memories":[["record-label"],["needle","record-outer"]]}
# Independent D asset preregistration: semantic boxes were annotated from ONLY
# the approved static 1672 x 941 image, before seeing candidate rendered frames.
# Coordinates in source pixels (not candidate delta maps). A narrow composition
# has two domains: right-hand sky and central village/water. Do not use these
# regions to rescore the old C1/v1.0 coastal artwork.
D_ART_SHA256="0472022c8c2e91e7564dc92afd38e3404e4f671cdb94fbce2b603fc0e0b997e1"
D_ART_SIZE=(1672,941)
ART_PROFILES=("v10-coast","d-lake")
ASPECTS={"16:9":(1920,1080),"1:1":(1440,1440),"9:16":(1080,1920),"4:5":(1080,1350)}
D_SOURCE_COMMON={
 "star-halo":("sky",(1250,25,1650,305)),
 "water":("ground",(530,735,1308,920)),
 "anchor-village":("ground",(690,590,1060,669)),
 "anchor-horizon":("ground",(660,552,820,620)),
 "anchor-cypress":("ground",(125,420,210,638)),
 "anchor-left-boat":("ground",(439,642,481,708)),
 "anchor-far-boat":("ground",(1137,663,1159,694)),
 "anchor-near-boat":("ground",(1440,658,1515,765)),
 "anchor-crescent":("sky",(1360,142,1515,223)),
}
D_SOURCE_SKY_WIDE=(315,75,1260,490)
D_SOURCE_SKY_NARROW=(935,285,1652,379)
D_DOMAIN_RECTS={
 # Source intent confirmed by design agent before opening any actual frames.
 # Stored explicitly instead of importing renderer or deriving from motion.
 "16:9":{"sky":(0,0,1672,940.5),"ground":(0,0,1672,940.5)},
 "1:1":{"sky":(932,0,740,740),"ground":(400,16,925,925)},
 "9:16":{"sky":(1255.75,0,416.25,740),"ground":(660,16,520.3125,925)},
 "4:5":{"sky":(1080,0,592,740),"ground":(518.857142857143,16,740,925)}
}
# Panorama has a sub-pixel y-offset because source is 1672:941 rather than
# exact 16:9. Keep declared framing's .43 alignment, not a rescaled geometry.
D_DOMAIN_RECTS["16:9"]={k:(0,.215,1672,940.5) for k in ("sky","ground")}
def d_profile(aspect="16:9"):
 # Intersect semantic boxes with the independently frozen visible source
 # domains. Excluded subjects are explicitly NOT_VISIBLE, not implicit PASS.
 # Narrow crops intentionally omit the big foreground cypress and near boat.
 assert aspect in ASPECTS,aspect
 source={"sky":("sky",D_SOURCE_SKY_WIDE if aspect=="16:9" else D_SOURCE_SKY_NARROW),**D_SOURCE_COMMON}
 rois={};visibility={}
 for name,(domain,rect) in source.items():
  x,y,w,h=D_DOMAIN_RECTS[aspect][domain];l,t,r,b=rect
  left,top,right,bottom=max(l,x),max(t,y),min(r,x+w),min(b,y+h)
  frac=max(0,right-left)*max(0,bottom-top)/((r-l)*(b-t))
  # Broad motion roles may be partially clipped but still carry a broad
  # physical scene segment. Anchor geometry needs >=70% retained; no
  # change to structural/luminance thresholds.
  if frac>=(.70 if name.startswith("anchor-") else .25):
   roi=tuple(min(1.,max(0.,v)) for v in ((left-x)/w,(top-y)/h,(right-x)/w,(bottom-y)/h))
   rois[name]=roi
   visibility[name]={"sourcePixels":rect,"domain":domain,"retainedBoxFraction":frac,"canvasROI":roi,"status":"MEASURE_AND_VISUALLY_CHECK"}
  else:
   visibility[name]={"sourcePixels":rect,"domain":domain,"retainedBoxFraction":frac,"status":"NOT_VISIBLE_IN_THIS_COMPOSITION" if frac==0 else "PARTIALLY_CROPPED_VISUAL_CHECK_ONLY"}
 assert {"sky","water","star-halo","anchor-village","anchor-horizon"}<=set(rois)
 return {"artProfile":"d-lake","approvedSourceSHA256":D_ART_SHA256,"sourceSize":D_ART_SIZE,"aspect":aspect,
  "domainRects":D_DOMAIN_RECTS[aspect],"rois":rois,"visibility":visibility,
  "caveat":"source-box projection only; matte/semantic correspondence and tiny anchors must be verified against first actual rendered frame before temporal review"}
def scene_rois(scene,art="v10-coast",aspect="16:9"):
 if scene=="starry-reverie" and art=="d-lake":return d_profile(aspect)["rois"]
 assert aspect=="16:9","legacy ROI only preregistered on wide canvas"
 return ROIS[scene]
def reference_size(aspect):
 w,h=ASPECTS[aspect];return (round(360*w/h),360)
TIMES=(1.2,2.3,3.4,4.5,5.6,6.7,7.8,8.9)
AUDIO_TIMES=(3.16,6.16)
REF_SIZE=(640,360)
LUMA_GUARD=.10  # unchanged from v1.0 independent comfort guard, linear sRGB Y.
REPLAY=.05      # unchanged byte MAE same-time/reduced.
# Proxy diagnostic pre-committed before viewing new candidate.
TILE=24; SEARCH=14; MIN_DISP=2.5; MIN_TEXTURE=7.; MIN_NCC=.72; MIN_GAIN=.025
MIN_SUPPORT=2; PAIRS_NEEDED=3
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()

def write(path,obj):
 path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
 path.write_text(json.dumps(obj,ensure_ascii=False,indent=2,allow_nan=False)+"\n")
def read_rgb(path,resize=None):
 with Image.open(path) as im:
  im=im.convert("RGB")
  if resize is not None:im=im.resize(resize,Image.Resampling.BILINEAR)
  return np.asarray(im,dtype=np.float32)
def bounds(roi,shape):
 l,t,r,b=roi;h,w=shape[:2]
 return (max(0,round(l*w)),max(0,round(t*h)),min(w,round(r*w)),min(h,round(b*h)))
def crop(a,roi):
 l,t,r,b=bounds(roi,a.shape);return a[t:b,l:r]
def gray(a):return a@np.array([.2126,.7152,.0722],dtype=np.float32)
def pair_delta(a,b):
 d=np.abs(a-b);return {"mae":float(d.mean()),"changedGt8":float(np.any(d>8,axis=2).mean()),"changedGt2":float(np.any(d>2,axis=2).mean())}
def best_shift(a,b,x,y):
 """A textured tile, normalized local cross-correlation; contrast/offset
 changes alone yield zero displacement. Use independent forward/back match.
 Units: pixels at fixed equivalent 640x360 viewing size, not device motion.
 """
 half=TILE//2; d=SEARCH
 t=a[y-half:y+half,x-half:x+half].astype(np.float64)
 s=b[y-half-d:y+half+d,x-half-d:x+half+d].astype(np.float64)
 if t.shape!=(TILE,TILE) or s.shape!=(TILE+2*d,TILE+2*d):return None
 t=t-t.mean()
 norm=np.sqrt(np.sum(t*t))
 if norm/TILE<MIN_TEXTURE:return None
 corr=fftconvolve(s,t[::-1,::-1],mode="valid")
 # exact local normalization using integral sums for each search location
 it=np.pad(s,((1,0),(1,0))).cumsum(0).cumsum(1)
 iq=np.pad(s*s,((1,0),(1,0))).cumsum(0).cumsum(1)
 def sums(z):return z[TILE:,TILE:]-z[:-TILE,TILE:]-z[TILE:,:-TILE]+z[:-TILE,:-TILE]
 su=sums(it);sq=sums(iq)
 denom=norm*np.sqrt(np.maximum(sq-su*su/(TILE*TILE),0))
 ncc=np.clip(np.divide(corr,denom,out=np.full_like(corr,-1.),where=denom>1e-8),-1.,1.)
 iy,ix=np.unravel_index(ncc.argmax(),ncc.shape);peak=float(ncc[iy,ix]);zero=float(ncc[d,d])
 return {"dx":int(ix-d),"dy":int(iy-d),"ncc":peak,"gainVsZero":float(peak-zero),"atSearchLimit":bool(abs(ix-d)==d or abs(iy-d)==d)}

def region_structure(a,b,roi):
 # All coordinates are actual frame-derived, no selected changed-pixel mask.
 ga,gb=gray(a),gray(b);l,t,r,z=bounds(roi,ga.shape)
 pad=TILE//2+SEARCH
 xs=range(max(l+TILE//2,pad),min(r-TILE//2+1,ga.shape[1]-pad+1),TILE)
 ys=range(max(t+TILE//2,pad),min(z-TILE//2+1,ga.shape[0]-pad+1),TILE)
 rows=[];eligible=0
 for y in ys:
  for x in xs:
   f=best_shift(ga,gb,x,y)
   if f is None:continue
   eligible+=1
   mag=math.hypot(f["dx"],f["dy"]); xx=x+f["dx"]; yy=y+f["dy"]
   rev=best_shift(gb,ga,xx,yy)
   fb=math.hypot(f["dx"]+rev["dx"],f["dy"]+rev["dy"]) if rev else None
   reliable=f["ncc"]>=MIN_NCC and not f["atSearchLimit"] and rev is not None and rev["ncc"]>=MIN_NCC and fb<=1.5
   moving=bool(reliable and mag>=MIN_DISP and f["gainVsZero"]>=MIN_GAIN)
   rows.append({"x":x,"y":y,"magnitude":float(mag),"forward":f,"backError":fb,"reliable":bool(reliable),"moving":moving})
 moves=[v for v in rows if v["moving"]];reliable=[v for v in rows if v["reliable"]]
 return {"eligibleTiles":eligible,"reliableTiles":len(reliable),"movingTiles":len(moves),
  "movingFractionOfEligible":len(moves)/eligible if eligible else 0.,
  "movingFractionOfRegion":len(moves)*TILE*TILE/max(1,(r-l)*(z-t)),
  "p90ReliableDisplacement":float(np.percentile([v["magnitude"] for v in reliable],90)) if reliable else None,
  "perceptualProxy":len(moves)>=MIN_SUPPORT and len(moves)*TILE*TILE/max(1,(r-l)*(z-t))>=.025,
  "tiles":rows,**pair_delta(crop(a,roi),crop(b,roi))}

def structural_series(files,scene,ts=None,art="v10-coast",aspect="16:9"):
 size=reference_size(aspect);rois=scene_rois(scene,art,aspect)
 imgs=[read_rgb(p,size) for p in files];assert len(imgs)>=5
 pairs=[]
 # Adjacent steps ~1.1s; do NOT cherry-pick a far-separated endpoint.
 for i,(a,b) in enumerate(zip(imgs,imgs[1:])):
  row={"first":Path(files[i]).name,"firstSHA256":sha(files[i]),"second":Path(files[i+1]).name,"secondSHA256":sha(files[i+1]),"times":[float(ts[i]),float(ts[i+1])] if ts is not None else None,
       "full":pair_delta(a,b),"regions":{k:region_structure(a,b,r) for k,r in rois.items()}}
  pairs.append(row)
 regs={}
 for k in rois:
  rows=[p["regions"][k] for p in pairs]
  support=sum(r["perceptualProxy"] for r in rows)
  regs[k]={"supportingIntervals":support,"requiredIntervals":min(PAIRS_NEEDED,len(rows)),
   "proxyVisible":support>=min(PAIRS_NEEDED,len(rows)),
   "maxMovingTiles":max(m["movingTiles"] for m in rows),
   "p90DisplacementAcrossIntervals":max((v["p90ReliableDisplacement"] for v in rows if v["p90ReliableDisplacement"] is not None),default=None),
   "maxMAE":max(m["mae"] for m in rows)}
 # Distinct role zones; cannot use the same petal twice to pass.
 req=ROLE_REQUIREMENTS[scene];passroles=any(a!=b and regs[a]["proxyVisible"] and regs[b]["proxyVisible"] for a in req[0] for b in req[1])
 result={"scene":scene,"equivalentSize":size,"proxyTwoRoleSupport":bool(passroles),"regions":regs,"pairs":pairs,
  "qualification":"proxy only: brightness-only and stationary texture do not count; sparse/complex flow can evade matching and needs independent tracked landmarks; no automated perception PASS"}

 # D-only additional metadata; old evidence values/thresholds unchanged.
 if scene=="starry-reverie" and art=="d-lake":
  result["roiProfile"]=d_profile(aspect)
  result["anchorDiagnostics"]={k:{"p90DisplacementAcrossIntervals":v["p90DisplacementAcrossIntervals"],"visualReviewRequired":True,
    "reason":"NO RELIABLE TEXTURED TILE: manual anchor tracking required" if v["p90DisplacementAcrossIntervals"] is None else
     "P90 > 1.5px: visually check stable subject and mixed border" if v["p90DisplacementAcrossIntervals"]>1.5 else
     "within displacement proxy guard; still visually check full subject/edges"} for k,v in regs.items() if k.startswith("anchor-")}
 return result

def original_native(files,scene,art="v10-coast",aspect="16:9"):
 return structural_series(files,scene,TIMES[:len(files)],art,aspect)

def self_test():
 rng=np.random.default_rng(8345);y,x=np.mgrid[0:360,0:640]
 # deterministic textured field with moderate-frequency distinct features
 a=np.clip(120+40*np.sin(x/5)+20*np.cos(y/5)+12*rng.normal(size=x.shape),0,255)
 rgb=np.repeat(a[...,None],3,axis=2).astype(np.float32);roi=(.14,.14,.86,.86)
 b=np.clip(rgb*1.08+13,0,255)
 assert not region_structure(rgb,b,roi)["perceptualProxy"],"brightness-only mistaken for structural motion"
 c=np.roll(np.roll(rgb,5,axis=1),-4,axis=0)
 mr=region_structure(rgb,c,roi);assert mr["perceptualProxy"] and mr["movingTiles"]>=MIN_SUPPORT,mr
 assert not region_structure(rgb,rgb,roi)["perceptualProxy"]
 m=best_shift(gray(rgb),gray(c),320,180);assert m["dx"]==5 and m["dy"]==-4,m
 assert region_structure(rgb,rgb,roi)["p90ReliableDisplacement"]==0
 blank=np.ones_like(rgb)*120;d=region_structure(blank,blank,roi)
 assert d["eligibleTiles"]==0 and not d["perceptualProxy"],d
 json.dumps(mr,allow_nan=False);json.dumps(d,allow_nan=False)
 old_starry=scene_rois("starry-reverie")
 assert old_starry is ROIS["starry-reverie"]
 assert reference_size("16:9")==REF_SIZE
 for aspect in ASPECTS:
  profile=d_profile(aspect);rois=profile["rois"]
  assert all(0<=l<r<=1 and 0<=t<b<=1 for l,t,r,b in rois.values())
  assert set(ROLE_REQUIREMENTS["starry-reverie"][0]+ROLE_REQUIREMENTS["starry-reverie"][1])<=set(rois)
  assert rois["sky"][3]<rois["water"][1],"sky/water must remain distinct"
  assert all(v["status"]!="MEASURE_AND_VISUALLY_CHECK" or k in rois for k,v in profile["visibility"].items())
  assert reference_size(aspect)[1]==360
  if aspect!="16:9":
   assert "anchor-cypress" not in rois and "anchor-near-boat" not in rois,"must not report cropped anchors fixed"
  json.dumps(profile,allow_nan=False)
 assert "anchor-left-boat" in d_profile("1:1")["rois"] and "anchor-left-boat" not in d_profile("9:16")["rois"]
 assert "anchor-far-boat" in d_profile("9:16")["rois"]
 assert ROIS["starry-reverie"]==old_starry and scene_rois("two-moons","d-lake")==ROIS["two-moons"]
 print("CPU TEST PASS: translation, static, brightness-only, textureless; D asset four-aspect ROI/legacy isolation; not product evidence")

def fixture(folder):
 folder.mkdir(parents=True,exist_ok=True)
 rate=24000;duration=12;n=rate*duration;t=np.arange(n)/rate
 # Loud and silent have identical sample count/channel/rate. The broad-band
 # synthetic tone+120BPM decaying transients affords a witnessed high-energy
 # interval at fixed controls. It is not a private song nor a quality benchmark.
 tone=sum(v*np.sin(2*np.pi*f*t) for f,v in [(120,.28),(900,.17),(6000,.09)])
 gates=np.clip(np.minimum((t-1.8)/.05,(8.8-t)/.05),0,1)
 phase=np.mod(t,.5);pulse=.25*np.sin(2*np.pi*60*t)*np.exp(-phase*25)*(t>=0)
 loud=np.clip((tone+pulse)*gates,-.96,.96)
 out={}
 for k,s in (("loud",loud),("silence",np.zeros(n))):
  p=folder/(k+".wav")
  with wave.open(str(p),"wb") as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(rate);w.writeframes(np.rint(s*32767).astype("<i2").tobytes())
  with wave.open(str(p),"rb") as w:
   assert w.getnframes()==n and w.getframerate()==rate and w.getnchannels()==1
   data=np.frombuffer(w.readframes(n),dtype="<i2").astype(float)/32768
  rms={str(v):float(np.sqrt(np.mean(data[round((v-.08)*rate):round((v+.08)*rate)]**2))) for v in AUDIO_TIMES}
  assert all(v>.17 if k=="loud" else v==0 for v in rms.values()),rms
  out[k]={"file":str(p),"sha256":sha(p),"samples":n,"rate":rate,"duration":duration,"rms":rms}
 write(folder/"fixture.json",out);return out

def canonical_manifest(dist):
 return {str(p.relative_to(dist)):sha(p) for p in sorted(dist.rglob("*")) if p.is_file()}

class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_):pass

def browser_capture(args):
 from playwright.sync_api import sync_playwright,expect
 from storage_evidence import snapshot
 sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"performance"))
 from luminance_probe import analyze as luminance
 dist=args.dist.resolve();out=args.output.resolve()
 assert out.mkdir(parents=True,exist_ok=False) is None
 actual=canonical_manifest(dist);provided={}
 for line in args.manifest.read_text().splitlines():
  h,n=line.split("  ",1);provided[n.removeprefix("./")]=h
 assert actual==provided and args.candidate and re.fullmatch(r"[a-fA-F0-9]{40}",args.commit) and any(n.startswith("assets/index-") and n.endswith(".js") and h==args.expect_js for n,h in actual.items()),"frozen exact candidate identity required"
 assert any(n.endswith(".css") and h==args.expect_css for n,h in actual.items()),"frozen CSS mismatch"
 if args.starry_art=="d-lake":
  exact_art=[n for n,h in actual.items() if h==D_ART_SHA256 and n.endswith(".png") and "starry-reverie-lake-D" in n]
  assert len(exact_art)==1,("D profile requires exact approved D PNG bundled in manifest",exact_art)
  with Image.open(dist/exact_art[0]) as im:assert im.size==D_ART_SIZE
 sources=fixture(out/"synthetic-audio");write(out/"manifest.json",actual)
 report={"scope":"independent perceptual evidence; pending blind human/independent reviewer; not release gate or old full regression",
 "candidate":args.candidate,"commit":args.commit,"distManifestSHA256":sha(out/"manifest.json"),
 "expectedScenes":SCENES,"selectedScenes":args.scenes.split(","),"states":{},"errors":[]}
 if args.default_music_only or args.music_live_only:report["scope"]="targeted exact re-capture of selected synthetic music live cadence only, not full matrix; retain first-run evidence"
 if args.narrow_only:report["scope"]="targeted exact re-capture of selected D narrow aspect no-audio native/live/reduced, not full matrix; retain first-run evidence"
 scenes=report["selectedScenes"];assert len(set(scenes))==len(scenes) and set(scenes)<=set(SCENES)
 if args.starry_art=="d-lake":
  assert "starry-reverie" in scenes,("D profile must test starry-reverie")
  report["starryArtProfile"]={"profile":"d-lake","exactBundledAsset":exact_art[0],"approvedSourceSHA256":D_ART_SHA256,
    "preRegistered":{a:d_profile(a) for a in ASPECTS}}
 if args.starry_aspects:
  assert args.starry_art=="d-lake","extra aspect probes preregistered only for D"

 server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=str(dist)))
 threading.Thread(target=server.serve_forever,daemon=True).start();url=f"http://127.0.0.1:{server.server_port}/"
 def td(p,n):return p.get_by_test_id(n)
 def ready(p):
  expect(p.locator(".live-canvas-host")).to_have_attribute("data-render-ready","true",timeout=60000);expect(td(p,"live-canvas")).to_have_attribute("data-renderer-mode","webgl2")
 def count(p):return int(td(p,"live-canvas").get_attribute("data-render-frame-count") or 0)
 def wait_change(p,n):p.wait_for_function("(n)=>Number(document.querySelector('[data-testid=live-canvas]')?.dataset.renderFrameCount)>n",arg=n,timeout=20000)
 def seek(p,t):
  node=td(p,"timeline-seek");old=float(node.input_value());c=count(p);node.fill(format(t,".12g"));assert abs(float(node.input_value())-t)<.003
  td(p,"live-canvas").scroll_into_view_if_needed()
  if abs(old-t)>.001:wait_change(p,c)
  ready(p)
 def param(p,val):
  c=count(p);old=float(td(p,"param-audioResponse").input_value());td(p,"param-audioResponse").fill(str(val));assert abs(float(td(p,"param-audioResponse").input_value())-val)<.001
  if old!=val:wait_change(p,c)
  ready(p)
 def motion(p,reduced):
  c=count(p);node=td(p,"reduce-motion");old=node.is_checked();node.set_checked(reduced)
  if old!=reduced:wait_change(p,c)
  ready(p)
 def cap(p,fp):
  fp.parent.mkdir(parents=True,exist_ok=True)
  d=td(p,"live-canvas").evaluate("c=>({w:c.width,h:c.height,url:c.toDataURL('image/png')})");assert d["w"]>32 and d["h"]>32 and d["url"].startswith("data:image/png;base64,")
  fp.write_bytes(base64.b64decode(d["url"].split(",",1)[1]))
  with Image.open(fp) as im:assert im.size==(d["w"],d["h"]);im.load()
  return fp
 def frames(p,folder,times):
  fs=[]
  for i,t in enumerate(times):seek(p,t);fs.append(cap(p,folder/f"frame-{i:02d}.png"))
  seek(p,times[0]);q=cap(p,folder/"A-return.png")
  d=pair_delta(read_rgb(fs[0]),read_rgb(q));assert d["mae"]<=REPLAY,d
  return fs
 def current_author(p):
  s=snapshot(p);assert len(s["heads"])==1
  h=s["heads"][0];q=next(v["project"] for v in s["revisions"] if v["id"]==h["id"] and v["revision"]==h["revision"])
  ls=[v for v in q["layers"] if v["kind"]=="scene"];assert len(ls)==1 and len(q["layers"])==1
  l=ls[0];return {"template":l["templateId"],"seed":l["seed"],"params":l["params"],"duration":q["duration"],"transform":l["transform"],"canvas":q["canvas"],"tracks":q["tracks"],"mappings":q["audioMappings"]}
 def author(p):
  expect(td(p,"save-status")).to_contain_text("已保存",timeout=35000);return current_author(p)
 def open_project(browser,scene,aud,aspect="16:9"):
  ctx=browser.new_context(viewport={"width":1366,"height":768},device_scale_factor=1,accept_downloads=True)
  external=[];errors=[];console=[]
  def route(r):
   if r.request.url.startswith((url,"blob:","data:")):r.continue_()
   else:external.append(r.request.url.split("?")[0]);r.abort()
  ctx.route("**/*",route);p=ctx.new_page();p.on("pageerror",lambda e:errors.append(str(e)));p.on("console",lambda m:console.append(m.text) if m.type in ("error","warning") else None)
  p.goto(url);td(p,"start-creation").click();expect(td(p,"creation")).to_be_visible()
  if td(p,"creation").get_attribute("data-creation-mode")!="pro":td(p,"create-switch-mode").click()
  td(p,"draft-template").select_option(scene)
  if aspect!="16:9":
   td(p,"create-aspect").select_option(label=next(label for label in td(p,"create-aspect").locator("option").all_text_contents() if label.strip().startswith(aspect)))
  if aud:
   td(p,"audio-upload").set_input_files(sources[aud]["file"]);expect(td(p,"analysis-result")).to_contain_text("已完成",timeout=90000)
   (out/"analysis").mkdir(exist_ok=True);p.screenshot(path=str(out/"analysis"/f"{scene}-{aud}.png"))
  td(p,"project-title").fill(f"perceptual {scene} {aud or 'no audio'}");td(p,"enter-editor").click();expect(td(p,"editor")).to_be_visible(timeout=30000);ready(p)
  a=author(p);assert a["template"]==scene;assert a["params"]=={},("fresh author defaults must be untouched",a)
  assert (a["canvas"]["width"],a["canvas"]["height"])==ASPECTS[aspect],("unexpected persisted canvas ratio",a)
  return ctx,p,external,errors,console
 def live(p,ctx,folder,scene,start=1.2,duration=8.,aspect="16:9"):
  folder.mkdir(parents=True,exist_ok=False);native=folder/"observed";native.mkdir();cropdir=folder/"canvas";cropdir.mkdir()
  seek(p,start);canvas=td(p,"live-canvas");canvas.scroll_into_view_if_needed();box=canvas.bounding_box();assert box
  x,y=math.ceil(box["x"]),math.ceil(box["y"]);w=math.floor(box["x"]+box["width"])-x;h=math.floor(box["y"]+box["height"])-y
  assert w>32 and h>32 and x>=0 and y>=0 and x+w<=1366 and y+h<=768
  cdp=ctx.new_cdp_session(p);observed=[];errs=[]
  def record(data):
   try:
    i=len(observed);fp=native/f"frame-{i:05d}.jpg";fp.write_bytes(base64.b64decode(data["data"]))
    observed.append({"file":str(fp),"arrival":time.monotonic(),"nativeTs":data["metadata"].get("timestamp"),"offsetY":data["metadata"].get("scrollOffsetY")})
   except Exception as e:errs.append(repr(e))
   finally:cdp.send("Page.screencastFrameAck",{"sessionId":data["sessionId"]})
  cdp.on("Page.screencastFrame",record)
  playhead=float(td(p,"timeline-seek").input_value());td(p,"play-pause").click();expect(td(p,"play-pause")).to_have_attribute("aria-label","暂停")
  cdp.send("Page.startScreencast",{"format":"jpeg","quality":93,"everyNthFrame":1})
  p.wait_for_timeout(round(duration*1000));cdp.send("Page.stopScreencast")
  bafter=canvas.bounding_box();played=float(td(p,"timeline-seek").input_value());td(p,"play-pause").click();expect(td(p,"play-pause")).to_have_attribute("aria-label","播放")
  cdp.detach();assert not errs and len(observed)>=2,(errs,len(observed))
  drift=max(abs(bafter[k]-box[k]) for k in ("x","y","width","height"))
  nt=[o["nativeTs"] for o in observed];native_ok=all(v is not None for v in nt) and all(a<b for a,b in zip(nt,nt[1:]))
  ts=nt if native_ok else [o["arrival"] for o in observed]
  ts=[(v-ts[0])*1000 for v in ts]
  assert all(a<b for a,b in zip(ts,ts[1:])),ts
  files=[]
  for o in observed:
   with Image.open(o["file"]) as im:
    assert im.size==(1366,768),im.size
    dst=cropdir/Path(o["file"]).with_suffix(".png").name;im.crop((x,y,x+w,y+h)).save(dst);files.append(dst)
  gaps=np.diff(ts);custom=[]
  for k,r in scene_rois(scene,args.starry_art,aspect).items():
   xx,yy,rr,bb=bounds(r,(h,w));custom.append((k,(xx,yy,rr-xx,bb-yy)))
  lc=luminance(files,ts,custom,LUMA_GUARD);write(folder/"luminance.json",lc)
  quality=bool(len(files)>=20 and ts[-1]>=6000 and gaps.max()<=500 and played-playhead>=6)
  no_jumps=all(s["largeMeanJumpCount"]==0 for s in lc["statistics"].values())
  no_offset=len({v["offsetY"] for v in observed})<=1
  # review video is true captured frames with original elapsed timing, no frame interpolation
  concat=folder/"actual-concat.txt";lines=[]
  for i,fp in enumerate(files):
   lines.append("file '"+str(fp.resolve()).replace("'","'\\''")+"'")
   if i<len(gaps):lines.append("duration "+format(gaps[i]/1000,".8f"))
  lines.append("file '"+str(files[-1].resolve()).replace("'","'\\''")+"'")
  concat.write_text("\n".join(lines)+"\n")
  rw,rh=ASPECTS[aspect];review_width=round(720*rw/rh/2)*2
  clip=folder/"review.mp4";subprocess.run(["ffmpeg","-v","error","-y","-f","concat","-safe","0","-i",str(concat),"-vf",f"scale={review_width}:720:flags=lanczos,setsar=1","-vsync","vfr","-c:v","libx264","-preset","fast","-crf","17","-pix_fmt","yuv420p",str(clip)],check=True)
  r={"frameCount":len(files),"observedMs":ts[-1],"actualPlayheadDelta":played-playhead,"timestampBasis":"CDP actual" if native_ok else "local monotonic actual arrival","maxGapMs":float(gaps.max()),"cadenceEvidenceAdequate":quality,"layoutDriftCSSPx":drift,"nativeScrollOffsetStable":no_offset,"noLumaJumps":no_jumps,"reviewFile":clip.name,"reviewSHA256":sha(clip),"frames":[{"file":str(f.relative_to(folder)),"sha256":sha(f),"elapsedMs":t} for f,t in zip(files,ts)]}
  write(folder/"capture.json",r);return r
 try:
  with sync_playwright() as pw:
   browser=pw.chromium.launch(headless=True,executable_path=args.chromium,args=["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"])
   report["browser"]=browser.version
   for scene in ([] if args.narrow_only else scenes):
    current={};report["states"][scene]=current;paths={}
    for source in ("no-audio","loud","silence"):
     # Actual fresh project per conditions, same canonical seed, same
     # real audio analysis duration for the two audio files.
     if args.intrinsic_only and source!="no-audio":continue
     if (args.default_music_only or args.music_live_only) and source!="loud":continue
     ctx=None
     try:
      ctx,p,external,errors,console=open_project(browser,scene,None if source=="no-audio" else source)
      signature=author(p);state={}
      if source=="no-audio":
       motion(p,False);fp=frames(p,out/scene/source/"default-native",TIMES);state["nativeDefault"]=structural_series(fp,scene,TIMES,args.starry_art)
       state["normalLive"]=live(p,ctx,out/scene/source/"default-live",scene)
       motion(p,True);q=frames(p,out/scene/source/"reduced-native",TIMES[:4]);reduced=[pair_delta(read_rgb(a),read_rgb(b)) for a,b in zip(q,q[1:])]
       assert all(v["mae"]<=REPLAY for v in reduced),(scene,reduced)
       state["reducedFixedReplay"]=reduced
      else:
       if source=="loud" and args.music_live_only!="high":
        state["defaultMusicLive"]=live(p,ctx,out/scene/source/"default-live",scene)
       if source=="loud" and args.music_live_only in ("high","both"):
        motion(p,False);param(p,1);a=author(p)
        assert a["params"].get("audioResponse")==1 and all(a[k]==signature[k] for k in ("template","seed","duration","transform","canvas","tracks","mappings")),a
        state["targetedHighAuthor"]=a
        state["highMusicLive"]=live(p,ctx,out/scene/source/"high-live",scene)
       paths[source]={}
       for label,response,reduced in (() if (args.default_music_only or args.music_live_only) else (("high",1,False),("off",0,False),("reducedHigh",1,True))):
        motion(p,reduced);param(p,response);f=frames(p,out/scene/source/label,AUDIO_TIMES);paths[source][label]=f
        a=author(p);assert a["params"].get("audioResponse")==response,a
        assert all(a[k]==signature[k] for k in ("template","seed","duration","transform","canvas","tracks","mappings"))
        state[label]={"author":a,"frames":[{"path":z.name,"sha256":sha(z)} for z in f]}
        if reduced:assert pair_delta(read_rgb(f[0]),read_rgb(f[1]))["mae"]<=REPLAY,("actual audio/reduced intrinsic motion must freeze",scene,source)
        if label=="high" and source=="loud":state["highMusicLive"]=live(p,ctx,out/scene/source/"high-live",scene)
      bad=[m for m in console if any(x in m for x in ("Shader Error","GL_INVALID","VALIDATE_STATUS false"))]
      assert not external and not errors and not bad,(external,errors,bad);state["freshAuthor"]=signature;state["status"]="CAPTURED_PENDING_VISUAL_REVIEW";current[source]=state
      print(scene,source,"actual capture",flush=True)
     except Exception as exc:
      report["errors"].append({"scene":scene,"source":source,"error":repr(exc),"trace":traceback.format_exc()})
      print(scene,source,"FAIL",repr(exc),flush=True)
     finally:
      if ctx is not None:ctx.close()
      write(out/"result.json",report)
    if not args.intrinsic_only and set(paths)=={"loud","silence"} and all(set(paths[k])=={"high","off","reducedHigh"} for k in paths):
     try:
      for label in ("high","off","reducedHigh"):
       assert current["loud"][label]["author"]==current["silence"][label]["author"],("matched author state mismatch",scene,label)
      isolate={"off": [pair_delta(read_rgb(a),read_rgb(b)) for a,b in zip(paths["loud"]["off"],paths["silence"]["off"])],
       "reduced": [pair_delta(read_rgb(a),read_rgb(b)) for a,b in zip(paths["loud"]["reducedHigh"],paths["silence"]["reducedHigh"])],
       "silentHighVsOff":[pair_delta(read_rgb(a),read_rgb(b)) for a,b in zip(paths["silence"]["high"],paths["silence"]["off"])],
       "realHighVsSilent":[]}
      assert all(v["mae"]<=REPLAY for k in ("off","reduced","silentHighVsOff") for v in isolate[k]),isolate
      for a,b in zip(paths["loud"]["high"],paths["silence"]["high"]):
       x,y=read_rgb(a),read_rgb(b);isolate["realHighVsSilent"].append({"full":pair_delta(x,y),**{k:pair_delta(crop(x,r),crop(y,r)) for k,r in scene_rois(scene,args.starry_art).items()}})
      assert any(v["full"]["mae"]>.005 and v["full"]["changedGt2"]>.0005 and any(v[k]["mae"]>.005 and v[k]["changedGt2"]>.0005 for k in scene_rois(scene,args.starry_art) if not k.startswith("anchor")) for v in isolate["realHighVsSilent"]),isolate
      current["audioIsolation"]=isolate
     except Exception as e:report["errors"].append({"scene":scene,"source":"isolation","error":repr(e)})
    write(out/"result.json",report)
   if args.starry_aspects or args.narrow_only:
    scene="starry-reverie";extra=report["starryNarrowAspectNoAudio"]={}
    for aspect in (args.narrow_only.split(",") if args.narrow_only else ("1:1","9:16","4:5")):
     ctx=None
     try:
      ctx,p,external,errors,console=open_project(browser,scene,None,aspect)
      signature=author(p);folder=out/scene/("aspect-"+aspect.replace(":","x"))/"no-audio"
      motion(p,False);fp=frames(p,folder/"default-native",TIMES)
      state={"freshAuthor":signature,"nativeDefault":structural_series(fp,scene,TIMES,args.starry_art,aspect)}
      state["normalLive"]=live(p,ctx,folder/"default-live",scene,aspect=aspect)
      motion(p,True);q=frames(p,folder/"reduced-native",TIMES[:4]);reduced=[pair_delta(read_rgb(a),read_rgb(b)) for a,b in zip(q,q[1:])]
      assert all(v["mae"]<=REPLAY for v in reduced),(scene,aspect,reduced)
      state["reducedFixedReplay"]=reduced
      bad=[m for m in console if any(x in m for x in ("Shader Error","GL_INVALID","VALIDATE_STATUS false"))]
      assert not external and not errors and not bad,(external,errors,bad)
      extra[aspect]=state
      info=state["normalLive"];assert info["cadenceEvidenceAdequate"] and info["layoutDriftCSSPx"]<=1 and info["nativeScrollOffsetStable"] and info["noLumaJumps"],("narrow aspect actual comfort/cadence failure",info)
      state["status"]="CAPTURED_PENDING_VISUAL_REVIEW";extra[aspect]=state
      print(scene,aspect,"actual narrow no-audio capture",flush=True)
     except Exception as exc:
      report["errors"].append({"scene":scene,"aspect":aspect,"error":repr(exc),"trace":traceback.format_exc()})
      print(scene,aspect,"FAIL",repr(exc),flush=True)
     finally:
      if ctx is not None:ctx.close()
      write(out/"result.json",report)
   browser.close()
 finally:
  server.shutdown();server.server_close()
  report["distUnchanged"]=canonical_manifest(dist)==actual
  report["status"]="FAIL_CAPTURE" if report["errors"] or not report["distUnchanged"] else "PENDING_INDEPENDENT_PERCEPTUAL_REVIEW"
  # Fail or unverified real continuity/comfort results must not be buried.
  for scene,state in report["states"].items():
   for src,sub in state.items():
    if not isinstance(sub,dict):continue
    for key,live in sub.items():
     if not key.lower().endswith("live") or not isinstance(live,dict):continue
     if not live["cadenceEvidenceAdequate"]:report["errors"].append({"scene":scene,"state":src+"/"+key,"error":"UNVERIFIED live cadence: actual delivery inadequate, recapture"})
     if live["layoutDriftCSSPx"]>1 or not live["nativeScrollOffsetStable"] or not live["noLumaJumps"]:report["errors"].append({"scene":scene,"state":src+"/"+key,"error":"FAIL unchanged comfort/stability guard"})
  if report["errors"]:report["status"]="FAIL_OR_UNVERIFIED_CAPTURE"
  write(out/"result.json",report)
 print(report["status"]);return int(bool(report["errors"] or not report["distUnchanged"]))

def analyze_native(args):
 files=sorted(args.frames.glob("normal[0-9]*.png"))
 assert len(files)>=5
 obj=original_native(files,args.scene,args.starry_art,args.aspect);write(args.output,obj)
 print(args.scene,json.dumps(obj["regions"],ensure_ascii=False));return 0

def blind_pack(args):
 roots=[args.baseline.resolve(),args.revised.resolve()];out=args.output.resolve();out.mkdir(parents=True,exist_ok=False)
 rng=random.Random(args.seed);key={};review=[]
 for s in args.scenes.split(","):
  for state in ("no-audio/default-live","loud/default-live","loud/high-live"):
   src=[p/s/state/"review.mp4" for p in roots]
   if not all(p.is_file() for p in src):raise FileNotFoundError((s,state,src))
   perm=[0,1];rng.shuffle(perm);sid=f"{s}-{state.replace('/','-')}";folder=out/sid;folder.mkdir()
   key[sid]={}
   for tag,n in zip(("A","B"),perm):
    dest=folder/(tag+".mp4");shutil.copy2(src[n],dest);key[sid][tag]={"origin":"baseline" if n==0 else "revised","sha256":sha(dest)}
   review.append({"case":sid,"normalSpeedBothWatched":None,"A":{"rolesFirst3s":[],"rolesBy8s":[],"motionStrength0to4":None,"comfort0to4":None,"anchorDriftOrFlash":None},"B":{"rolesFirst3s":[],"rolesBy8s":[],"motionStrength0to4":None,"comfort0to4":None,"anchorDriftOrFlash":None},"moreVisiblyDynamic":"A/B/tie","moreSpatialDepth":"A/B/tie","notes":"","reviewerIndependent":None})
 # Keep key outside review folder; integrator gives reviewer media and blank
 # form only until review immutable hash is recorded.
 keyfile=out.with_name(out.name+"-private-key.json");write(keyfile,key)
 write(out/"blank-review.json",{"status":"PENDING_REVIEW","criteria":"watch at normal speed without differences/side explanations; 0 no visible movement, 1 detectable only by deliberate search, 2 clearly visible after observing, 3 immediately visible, 4 overwhelming; comfort 0 unusable, 4 smooth; no pass with flash or global drift","reviews":review})
 print("Blind review pack created; private key separate; not an acceptance result.");return 0

def main():
 p=argparse.ArgumentParser();m=p.add_mutually_exclusive_group(required=True)
 for k in ("plan-only","self-test","execute","analyze-native","blind-pack"):m.add_argument("--"+k,action="store_true")
 p.add_argument("--dist",type=Path);p.add_argument("--manifest",type=Path);p.add_argument("--candidate");p.add_argument("--commit");p.add_argument("--expect-js");p.add_argument("--expect-css")
 p.add_argument("--output",type=Path);p.add_argument("--chromium",default="/tmp/chromium");p.add_argument("--scenes",default=",".join(SCENES));p.add_argument("--intrinsic-only",action="store_true",help="diagnostic subset only, NOT full perception acceptance")
 p.add_argument("--default-music-only",action="store_true",help="targeted retry of existing music-default live evidence only, not full matrix")
 p.add_argument("--music-live-only",choices=("default","high","both"),help="targeted retry of selected existing music live sample(s), not full matrix")
 p.add_argument("--narrow-only",help="targeted D narrow aspect re-capture, comma-separated 1:1,9:16,4:5, not full matrix")
 p.add_argument("--starry-art",choices=ART_PROFILES,default="v10-coast",help="select D explicitly; legacy default and frozen C1 evidence unchanged")
 p.add_argument("--starry-aspects",action="store_true",help="D only: also capture narrow 1:1, 9:16, 4:5 no-audio defaults and reduced; not full audio/export matrix")
 p.add_argument("--aspect",choices=tuple(ASPECTS),default="16:9",help="analyze-native D input aspect (default 16:9)")
 p.add_argument("--frames",type=Path);p.add_argument("--scene",choices=SCENES);p.add_argument("--baseline",type=Path);p.add_argument("--revised",type=Path);p.add_argument("--seed",type=int,default=20261219)
 a=p.parse_args()
 if (a.default_music_only or a.music_live_only) and (not a.execute or a.intrinsic_only or a.starry_aspects or a.narrow_only or (a.default_music_only and a.music_live_only)):p.error("music retry only supports execute without other subset/aspect switches")
 if a.narrow_only and (not a.execute or a.starry_art!="d-lake" or a.intrinsic_only or a.starry_aspects or a.scenes!="starry-reverie" or not set(a.narrow_only.split(","))<=set(("1:1","9:16","4:5"))):p.error("narrow-only retry requires D execute, selected starry-reverie and registered narrow aspects")
 if a.self_test:self_test();return 0
 if a.plan_only:
  plan={"scenes":SCENES,"changed":CHANGED,"fixedNativeTimes":TIMES,"audioTimes":AUDIO_TIMES,"normalActualSeconds":8,"roles":ROLE_REQUIREMENTS,"rois":ROIS,"machineProxy":"not sufficient for PASS","review":"blind actual 8s clips at normal speed, role/time/comfort/directional change","oldComfortGuard":LUMA_GUARD,"oldReplay":REPLAY}
  if a.starry_art=="d-lake":plan["dArtPreRegistration"]={aspect:d_profile(aspect) for aspect in ASPECTS}
  print(json.dumps(plan,ensure_ascii=False,indent=2));return 0
 if a.analyze_native:
  if not(a.frames and a.scene and a.output):p.error("native needs --frames --scene --output")
  return analyze_native(a)
 if a.blind_pack:
  if not(a.baseline and a.revised and a.output):p.error("blind needs --baseline --revised --output")
  return blind_pack(a)
 if not all((a.dist,a.manifest,a.candidate,a.commit,a.expect_js,a.expect_css,a.output)):p.error("execute requires exact frozen build with --dist --manifest --candidate --commit --expect-js --expect-css --output")
 return browser_capture(a)
if __name__=="__main__":raise SystemExit(main())
