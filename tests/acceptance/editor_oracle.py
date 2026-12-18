#!/usr/bin/env python3
"""Independent professional-editor visual geometry oracle (no product imports).

Generate tiny color-coded image witnesses and evaluate pixels from real native
HTML canvas PNG or real downloaded PNG. Stage units are logical pixels with
center anchor, top-left origin, clockwise-positive rotation. This is not an
alternate renderer: math predicts a few independent measurable landmarks.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import math
from pathlib import Path
from typing import Literal

import numpy as np
from PIL import Image,ImageDraw

# Saturated colors are intentionally unlike the original background. Separate
# edge witnesses identify position, rotation, ordering and clipping objectively.
MARKERS={
 "a":{"size":[160,96],"base":[245,12,220],"spot":[12,235,245],"spotBox":[12,8,36,24]},
 "b":{"size":[120,84],"base":[12,240,60],"spot":[250,120,12],"spotBox":[14,10,32,28]},
}
MASKS={
 "a-base":lambda r,g,b:(r>=220)&(g<=60)&(b>=195),
 "a-spot":lambda r,g,b:(r<=60)&(g>=205)&(b>=215),
 "b-base":lambda r,g,b:(r<=40)&(g>=228)&(b<=85),
 "b-spot":lambda r,g,b:(r>=225)&(g>=85)&(g<=155)&(b<=45),
}
def sha(path:Path)->str:return hashlib.sha256(path.read_bytes()).hexdigest()
def generate(folder:Path)->dict:
 folder.mkdir(parents=True,exist_ok=True);m={}
 for key,info in MARKERS.items():
  w,h=info["size"];x0,y0,x1,y1=info["spotBox"]
  im=Image.new("RGBA",(w,h),tuple(info["base"])+(255,))
  ImageDraw.Draw(im).rectangle((x0,y0,x1-1,y1-1),fill=tuple(info["spot"])+(255,))
  path=folder/f"qa-marker-{key}.png";im.save(path)
  m[key]={**info,"file":path.name,"sha256":sha(path),"spotCenterPixel":[(x0+x1)/2,(y0+y1)/2]}
 (folder/"marker-oracle.json").write_text(json.dumps(m,indent=2)+"\n")
 return m

def measures(path:Path)->dict:
 """Read actual RGBA screenshot: each saturated mask is independent."""
 with Image.open(path) as im:
  al=np.asarray(im.convert("RGBA"));r,g,b=al[:,:,:3].transpose(2,0,1)
  out={"rawSize":[al.shape[1],al.shape[0]],"sha256":sha(path),"witnesses":{}}
  for name,fn in MASKS.items():
   ys,xs=np.nonzero(fn(r,g,b)&(al[:,:,3]>240))
   out["witnesses"][name]=None if not len(xs) else {
    "count":int(len(xs)),"centroid":[float(xs.mean()+.5),float(ys.mean()+.5)],
    "bboxEdges":[int(xs.min()),int(ys.min()),int(xs.max()+1),int(ys.max()+1)]}
 return out

def predicted_landmarks(marker:str,transform:dict,canvas:tuple[int,int],raster:tuple[int,int],
                        fit:Literal["contain","cover","stretch"]="contain")->dict:
 info=MARKERS[marker];iw,ih=info["size"]
 w,h=float(transform["width"]),float(transform["height"])
 if fit=="contain":sx=sy=min(w/iw,h/ih)
 elif fit=="cover":sx=sy=max(w/iw,h/ih)
 else:sx,sy=w/iw,h/ih
 theta=math.radians(float(transform["rotation"]));ct,st=math.cos(theta),math.sin(theta)
 X,Y=float(transform["x"]),float(transform["y"])
 def to_raster(u,v):
  dx=(u-iw/2)*sx;dy=(v-ih/2)*sy
  return [(X+dx*ct-dy*st)*raster[0]/canvas[0],(Y+dx*st+dy*ct)*raster[1]/canvas[1]]
 x0,y0,x1,y1=info["spotBox"];spot=to_raster((x0+x1)/2,(y0+y1)/2)
 # Compute base's exact centroid with the spot rectangle removed.
 area=iw*ih;spotarea=(x1-x0)*(y1-y0)
 bx=(iw/2*area-(x0+x1)/2*spotarea)/(area-spotarea)
 by=(ih/2*area-(y0+y1)/2*spotarea)/(area-spotarea)
 corners=[to_raster(u,v) for u,v in ((0,0),(iw,0),(iw,ih),(0,ih))]
 return {"baseCentroid":to_raster(bx,by),"spotCentroid":spot,"outerBBox":[min(c[0] for c in corners),min(c[1] for c in corners),max(c[0] for c in corners),max(c[1] for c in corners)],
         "areaRasterPx":iw*ih*sx*sy*raster[0]/canvas[0]*raster[1]/canvas[1]}

def verify_landmarks(path:Path,marker:str,transform:dict,canvas:tuple[int,int],fit="contain",tolerance=4.0):
 m=measures(path);expected=predicted_landmarks(marker,transform,canvas,tuple(m["rawSize"]),fit)
 witness=m["witnesses"];base,spot=witness[f"{marker}-base"],witness[f"{marker}-spot"]
 if not base or not spot:raise AssertionError({"missing":marker,"actual":m,"expected":expected})
 errors=[math.dist(base["centroid"],expected["baseCentroid"]),math.dist(spot["centroid"],expected["spotCentroid"])]
 if max(errors)>tolerance:raise AssertionError({"marker":marker,"centroidErrorsPx":errors,"actual":m,"expected":expected})
 return {"marker":marker,"centroidErrorsPx":errors,"actual":m,"expected":expected,"tolerancePx":tolerance}

def interpolate_numeric(a:float,b:float,t:float,start:float,end:float,easing:str)->float:
 """Independent hand-specified expected interpolation; preceding key's ease."""
 if end<=start:raise ValueError("bad oracle span")
 q=max(0,min(1,(t-start)/(end-start)))
 if q>=1:return b
 if easing=="hold":q=0
 elif easing=="linear":pass
 elif easing=="ease-in":q=q*q
 elif easing=="ease-out":q=2*q-q*q
 elif easing=="ease-in-out":q=q*q*(3-2*q)
 else:raise ValueError(easing)
 return a+(b-a)*q

if __name__=="__main__":
 p=argparse.ArgumentParser();p.add_argument("--output",type=Path);p.add_argument("--image",type=Path);a=p.parse_args()
 if a.output:print(json.dumps(generate(a.output),indent=2))
 elif a.image:print(json.dumps(measures(a.image),indent=2))
 else:p.error("provide --output or --image")
