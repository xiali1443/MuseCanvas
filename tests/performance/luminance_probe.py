#!/usr/bin/env python3
"""Independent pixel-level transition/brightness analysis for actual frame captures.

Input: chronological actual browser/video decoded image frames. Capture time
stamps in ms are preferred; fixed-fps decoded frames may use --fps. Regional
mean normalized linear sRGB luminance (Y) delta >=0.10 is an engineering guard,
not a clinical/photosensitivity certification. Motion/area and timestamps
remain available to inspect. Large dropped-frame gaps never removed.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
import numpy as np
from PIL import Image

LUT=np.arange(256,dtype=np.float32)/255
LUT=np.where(LUT<=.04045,LUT/12.92,((LUT+.055)/1.055)**2.4)


def natural(name):
    return tuple(int(x) if x.isdigit() else x.lower() for x in re.split(r"(\d+)",name))


def luminance(p:Path):
    with Image.open(p) as im:
        a=np.asarray(im.convert("RGB"))
    return LUT[a[:,:,0]]*.2126+LUT[a[:,:,1]]*.7152+LUT[a[:,:,2]]*.0722


def roi(arg:str):
    try:
        name,rect=arg.split(":",1);x,y,w,h=map(int,rect.split(","))
        if not name or x<0 or y<0 or w<=0 or h<=0:raise ValueError()
        return name,(x,y,w,h)
    except Exception:raise argparse.ArgumentTypeError("ROI format is name:x,y,width,height with nonnegative integer pixels")


def regions(img,rect):
    x,y,w,h=rect
    if x+w>img.shape[1] or y+h>img.shape[0]:raise ValueError(f"ROI {rect} outside {img.shape[::-1]}")
    return img[y:y+h,x:x+w]


def timestamps(files,fps,path):
    if path:
        doc=json.loads(path.read_text())
        # Support either a list of times in actual order, or basename->timestamp.
        ts=[float(doc[f.name]) for f in files] if isinstance(doc,dict) else [float(x) for x in doc]
        if len(ts)!=len(files):raise ValueError("timestamp count differs from frame count")
        arr=np.array(ts,dtype=float)
        if not np.isfinite(arr).all() or not np.all(np.diff(arr)>0):raise ValueError("timestamps not finite, strictly increasing")
        return ts,"observed timestamps (ms)"
    if not fps or not np.isfinite(fps) or fps<=0:raise ValueError("use positive FPS or observed timestamps")
    return [i*1000/fps for i in range(len(files))],"fixed-fps decoded frame times (not proof of original browser cadence)"


def analyze(files,times,custom,guard):
    first=luminance(files[0]);h,w=first.shape
    if len({k for k,_ in custom})!=len(custom) or any(k=="full" for k,_ in custom):raise ValueError("duplicate or reserved ROI name")
    rectangles={"full":(0,0,w,h),**dict(custom)}
    prev=first
    means={k:float(regions(prev,r).mean()) for k,r in rectangles.items()}
    rows={k:[] for k in rectangles}
    for i,f in enumerate(files[1:],1):
        nxt=luminance(f)
        if nxt.shape!=prev.shape:raise ValueError(f"frame dimension mismatch: {f.name}")
        for name,rect in rectangles.items():
            before=regions(prev,rect);after=regions(nxt,rect)
            mean=float(after.mean());signed=mean-means[name]
            pixel=np.abs(after-before)
            rows[name].append({"index":i,"previousFrame":files[i-1].name,"frame":f.name,
                "previousTsMs":times[i-1],"tsMs":times[i],"gapMs":times[i]-times[i-1],
                "yBefore":means[name],"yAfter":mean,"deltaSigned":signed,
                "deltaAbs":abs(signed),"meanAbsPixelYDelta":float(pixel.mean()),
                "pixelAreaAbsDeltaGteGuard":float(np.mean(pixel>=guard))})
            means[name]=mean
        prev=nxt
    stats={}
    for name,data in rows.items():
        deltas=np.array([r['deltaAbs'] for r in data]);gaps=np.array([r['gapMs'] for r in data])
        large=[r for r in data if r["deltaAbs"]>=guard]
        directions=[np.sign(r["deltaSigned"]) for r in large]
        reversals=sum(x!=y for x,y in zip(directions,directions[1:]))
        stats[name]={"maxAdjacentMeanYDelta":float(max(deltas)),
            "p95AdjacentMeanYDelta":float(np.percentile(deltas,95)),
            "meanAdjacentMeanYDelta":float(deltas.mean()),"largeMeanJumpCount":len(large),
            "largeJumpDirectionReversalCount":int(reversals),"largestPixelAreaChange":max(r["pixelAreaAbsDeltaGteGuard"] for r in data),
            "worstAdjacentFrames":sorted(data,key=lambda x:x["deltaAbs"],reverse=True)[:5],
            "largeJumps":large,"gapsOver120ms":int(sum(gaps>120)),
            "maxGapMs":float(max(gaps)),"p95GapMs":float(np.percentile(gaps,95))}
    return {"schema":"musecanvas.luminance/v1","width":w,"height":h,"frames":len(files),
            "durationMs":times[-1]-times[0],"meanGuard":guard,
            "rectangles":rectangles,"statistics":stats,"pairs":rows,
            "caveat":"Mean/pixel-region linear-sRGB change estimates not measured screen nits or medical safety. All adjacent captured frames counted, including large gaps."}


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--frames',required=True,type=Path,help="directory of ordered decoded PNG/JPEG/WebP frames")
    g=p.add_mutually_exclusive_group(required=True);g.add_argument('--fps',type=float);g.add_argument('--timestamps',type=Path)
    p.add_argument('--roi',action='append',default=[],type=roi);p.add_argument('--guard',type=float,default=.10)
    p.add_argument('--expect-no-large-jumps',action='append',default=[],help="optional ROI name; only normal-operation sequences with predefined gate")
    p.add_argument('--output',required=True,type=Path)
    a=p.parse_args()
    files=sorted([f for f in a.frames.iterdir() if f.suffix.lower() in ('.png','.jpg','.jpeg','.webp')],key=lambda x:natural(x.name))
    if len(files)<2:p.error("need at least two actual frames")
    if not np.isfinite(a.guard) or not 0<a.guard<=1:p.error("guard 0..1")
    times,basis=timestamps(files,a.fps,a.timestamps)
    result=analyze(files,times,a.roi,a.guard);result["timestampBasis"]=basis
    fails=[]
    for name in a.expect_no_large_jumps:
        if name not in result["statistics"]:fails.append(f"unknown ROI {name}")
        elif result["statistics"][name]["largeMeanJumpCount"]>0:fails.append(f"{name}: {result['statistics'][name]['largeMeanJumpCount']} jumps ≥{a.guard}")
    result['gatesFailed']=fails
    a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps({k:v for k,v in result.items() if k!='pairs'},ensure_ascii=False,indent=2))
    return int(bool(fails))

if __name__=="__main__":raise SystemExit(main())
