#!/usr/bin/env python3
"""Decode actual static/animated image exports independently via Pillow.

For animated WebP, read RIFF ANMF duration and ANIM loop bytes as independent
container evidence (Pillow may omit frame timing metadata). This is not
proof of visual parity: additionally compare actual exports to frozen preview
frames at the exact logical time/viewport/quality in the product gate.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image
import numpy as np


def magic(data:bytes):
    if data.startswith(b"\x89PNG\r\n\x1a\n"):return "PNG"
    if data.startswith((b"GIF87a",b"GIF89a")):return "GIF"
    if data.startswith(b"\xff\xd8\xff"):return "JPEG"
    if len(data)>=12 and data[:4]==b"RIFF" and data[8:12]==b"WEBP":return "WEBP"
    return "UNKNOWN"


def webp_chunks(data:bytes):
    if magic(data)!="WEBP":return None
    declared=int.from_bytes(data[4:8],"little")+8
    if declared!=len(data):raise ValueError(f"WebP RIFF size mismatch: {declared} vs {len(data)}")
    frames=[];loop=None;anim_seen=False;i=12
    while i+8<=len(data):
        fourcc=data[i:i+4];size=int.from_bytes(data[i+4:i+8],"little");start=i+8;end=start+size
        if end>len(data):raise ValueError(f"truncated WebP chunk {fourcc!r}")
        if fourcc==b"ANIM":
            if size!=6:raise ValueError("invalid ANIM chunk")
            anim_seen=True;loop=int.from_bytes(data[start+4:start+6],"little")
        elif fourcc==b"ANMF":
            if size<16:raise ValueError("invalid ANMF chunk")
            frames.append(int.from_bytes(data[start+12:start+15],"little"))
        i=end+(size%2)
    if i!=len(data):raise ValueError("incomplete WebP chunk list")
    return {"animChunk":anim_seen,"containerFrameCount":len(frames),"containerDurationsMs":frames,"loop":loop}


def compare_frame(a:Image.Image,path:Path):
    with Image.open(path) as src:
        b=src.convert('RGBA')
        aa=np.asarray(a.convert('RGBA'),dtype=np.int16);bb=np.asarray(b,dtype=np.int16)
    if aa.shape!=bb.shape:raise ValueError(f"reference dimension mismatch: {aa.shape} vs {bb.shape}")
    delta=np.abs(aa-bb)
    return {"meanAbsoluteChannelBytes":float(delta.mean()),
            "p95AbsoluteChannelBytes":float(np.percentile(delta,95)),"maxAbsoluteChannelBytes":int(delta.max()),
            "exact":bool(np.array_equal(aa,bb))}


def probe(path:Path,reference:Path|None=None,reference_index:int=0):
    data=path.read_bytes();fmt=magic(data)
    if fmt=="UNKNOWN":raise ValueError("unknown/invalid magic")
    result={"path":str(path),"sha256":hashlib.sha256(data).hexdigest(),"byteLength":len(data),"magicFormat":fmt}
    # Verify integrity separately, then actually decode each frame.
    with Image.open(path) as im:
        result["decoderFormat"]=im.format
        if im.format!=fmt:raise ValueError("decoder format differs from magic")
        im.verify()
    with Image.open(path) as im:
        result["width"],result["height"]=im.size
        count=getattr(im,'n_frames',1);loop=im.info.get('loop')
        durations=[];sha=[];mode=[]
        for i in range(count):
            im.seek(i);im.load();frame=im.convert('RGBA')
            if frame.size!=(result["width"],result["height"]):raise ValueError(f"frame {i} wrong dimension")
            sha.append(hashlib.sha256(frame.tobytes()).hexdigest())
            durations.append(im.info.get("duration")); mode.append(im.mode)
            if reference and i==reference_index:
                result["referenceComparison"]=compare_frame(frame,reference)
        if reference and not 0<=reference_index<count:raise ValueError("reference frame index not decoded")
        container=webp_chunks(data)
        if container:
            result["webpContainer"]=container
            if container["containerFrameCount"]:
                if container["containerFrameCount"]!=count:raise ValueError("WebP ANMF count differs from decoded frame count")
                durations=container["containerDurationsMs"];loop=container["loop"]
        result.update({"frameCount":count,"distinctDecodedFrames":len(set(sha)),
                       "frameDurationsMs":durations,"durationSec":sum(durations)/1000 if all(isinstance(x,(int,float)) for x in durations) else None,
                       "loop":loop,"firstFrameSHA256":sha[0],"lastFrameSHA256":sha[-1],
                       "decodedFrameSHA256":sha,"decodedModes":sorted(set(mode))})
    return result


def main():
    p=argparse.ArgumentParser()
    p.add_argument("path",type=Path);p.add_argument("--width",type=int);p.add_argument("--height",type=int)
    p.add_argument("--expected-format",choices=["PNG","JPEG","GIF","WEBP"])
    p.add_argument("--min-frames",type=int,default=1);p.add_argument("--min-distinct",type=int)
    p.add_argument("--duration",type=float);p.add_argument("--duration-tolerance",type=float)
    p.add_argument("--loop",action="store_true",help="Require infinite looping (metadata zero)")
    p.add_argument("--reference",type=Path);p.add_argument("--reference-index",type=int,default=0)
    p.add_argument("--reference-max-mae",type=float)
    p.add_argument("--output",type=Path)
    a=p.parse_args();failures=[]
    try:
        r=probe(a.path,a.reference,a.reference_index)
        for k,v in (("width",a.width),("height",a.height),("magicFormat",a.expected_format)):
            if v is not None and r[k]!=v:failures.append(f"{k}: expected {v}, actual {r[k]}")
        if r["frameCount"]<a.min_frames:failures.append(f"decoded frames {r['frameCount']} < {a.min_frames}")
        minimum=a.min_distinct if a.min_distinct is not None else min(2,a.min_frames)
        if r["distinctDecodedFrames"]<minimum:failures.append("insufficient distinct decoded frames (fake/static animation)")
        if a.loop and r["loop"]!=0:failures.append(f"infinite-loop metadata absent or nonzero: {r['loop']}")
        if a.duration is not None:
            if r["durationSec"] is None:failures.append("cannot verify frame duration")
            else:
                tolerance=a.duration_tolerance if a.duration_tolerance is not None else max(.12,a.duration*.02,max(r["frameDurationsMs"])/1000)
                r["durationToleranceSec"]=tolerance
                if abs(r["durationSec"]-a.duration)>tolerance:failures.append(f"duration mismatch: target {a.duration}, decoded {r['durationSec']}")
        if a.reference_max_mae is not None:
            x=r.get("referenceComparison")
            if not x:failures.append("reference comparison missing")
            elif x["meanAbsoluteChannelBytes"]>a.reference_max_mae:failures.append(f"reference MAE {x['meanAbsoluteChannelBytes']:.3f} exceeds {a.reference_max_mae}")
    except Exception as e:
        failures.append(str(e));r={"path":str(a.path)}
    r["failures"]=failures;r["result"]="FAIL" if failures else "PASS (media properties only)"
    output=json.dumps(r,ensure_ascii=False,indent=2)
    if a.output:a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(output+"\n",encoding="utf-8")
    print(output)
    return int(bool(failures))

if __name__=="__main__":raise SystemExit(main())
