#!/usr/bin/env python3
"""CPU-only comparison of independent real browser C1/C2 native meteor captures.

Inputs must be completed actual v05_product_qa.py runs, plus original failed
C1 and corrected C2 effect suites. Verifies frozen identities and source media,
persisted author values and actual PNG hashes/decoded pixels. The original
sparse pixel and temporal comfort thresholds are unchanged.
"""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image

C1_JS="61eb92ab40820a86cef2e66429b8cfab8c03f65abe2bf21cc7fc76a4c3b39215"
C2_JS="21fd6bec053f405b988a1f06263bd60786085288118787ae83d4472f175bd4a0"
CSS="f68689989c9c3a91474a85cd942bac0c2d6a05b6dad88d849529033e1a9a8b5b"
SOURCES=("quiet","loud","absolute-silence")
STATES=("untouched-default","author-endpoint-default-audio","zero-normal","high-normal","high-reduced")
TIMES=(3.1,6.2)
TITLE="actual meteor defaults/zero/reduced/silence and high endpoint fixed/continuous native cross-candidate witness"

def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()

def manifest(record,js):
    m=record["distManifest"]
    assert len(m)==59
    for ext,want in [(".js",js),(".css",CSS)]:
        actual=[v for k,v in m.items() if k.startswith("assets/index-") and k.endswith(ext)]
        assert actual==[want], actual
    return m

def compare(a,b):
    with Image.open(a) as pa, Image.open(b) as pb:
        assert pa.format==pb.format=="PNG" and pa.size==pb.size
        aa=np.asarray(pa.convert("RGB"),dtype=np.int16);bb=np.asarray(pb.convert("RGB"),dtype=np.int16)
    d=np.abs(aa-bb);mask=np.any(d>2,axis=2)
    points=set(map(tuple,np.argwhere(mask)));sizes=[]
    while points:
        q=[points.pop()];n=0
        while q:
            y,x=q.pop();n+=1
            for dy in (-1,0,1):
                for dx in (-1,0,1):
                    target=(y+dy,x+dx)
                    if target in points:points.remove(target);q.append(target)
        sizes.append(n)
    result={"C1orQuietSHA256":sha(a),"C2orLoudSHA256":sha(b),"dimensions":[aa.shape[1],aa.shape[0]],"pngBytesExact":sha(a)==sha(b),
            "nativePixelsExact":bool(not d.any()),"MAEByte":float(d.mean()),"changedPixelFraction":float(np.any(d>0,axis=2).mean()),
            "changedPixelFractionGt2":float(mask.mean()),"changedPixelCountGt2":int(mask.sum()),"peakDelta":int(d.max()),
            "components":len(sizes),"largestComponent":max(sizes,default=0)}
    result["originalSparseGate"]=result["changedPixelCountGt2"]>=12 and result["peakDelta"]>=15 and (result["components"]>=3 or result["largestComponent"]>=10)
    return result

def result(root): return json.loads((root/"result.json").read_text())
def check(r,name): return next(x["detail"] for x in r["checks"] if x["name"]==name and x["passed"] is True)

def main():
    p=argparse.ArgumentParser()
    for name in ("c1-witness","c2-witness","c1-effects","c2-effects","out"):
        p.add_argument("--"+name,type=Path,required=True)
    a=p.parse_args()
    r1,r2,oldfx,newfx=[result(x) for x in (a.c1_witness,a.c2_witness,a.c1_effects,a.c2_effects)]
    assert manifest(r1,C1_JS)==manifest(oldfx,C1_JS)
    assert manifest(r2,C2_JS)==manifest(newfx,C2_JS)
    assert sum(manifest(r2,C2_JS).get(k)==v for k,v in manifest(r1,C1_JS).items())==57
    for r in (r1,r2):
        assert r["selectedCases"]==["final-meteor-witness"] and len(r["checks"])==2 and all(c["passed"] is True for c in r["checks"]) and not r["failures"]
    assert newfx["selectedCases"]==["effect-meteors"] and len(newfx["checks"])==15 and all(c["passed"] is True for c in newfx["checks"]) and not newfx["failures"]
    assert len(oldfx["failures"])==1 and oldfx["failures"][0]["case"]=="effect-meteors"
    oldauthor=check(oldfx,"meteors actual reset and independently persisted paired author values equal")
    newauthor=check(newfx,"meteors actual reset and independently persisted paired author values equal")
    assert oldauthor==newauthor and newauthor["seed"]==26265
    out={"scope":"Actual independent native PNG and WebGL QA captures on two exact frozen builds; not physical display measurement",
         "C1_JS_SHA256":C1_JS,"C2_JS_SHA256":C2_JS,"CSS_SHA256":CSS,"originalMeteorPairedAuthor":newauthor,"originalEffectC1FailurePreserved":oldfx["failures"][0]["error"],
         "originalEffectAudio":{},"witnessPairs":[],"comfort":{},"failures":[]}
    # Original old gate is retained verbatim and reproduced from captured pixels
    # even at 6.2s where new runner already passed the general change gate.
    for label,base in (("C1",a.c1_effects),("C2",a.c2_effects)):
        base=base/"effect-meteors"
        out["originalEffectAudio"][label]=[]
        for i,t in enumerate(TIMES):
            row=compare(base/f"audio-normal-quiet-{i}.png",base/f"audio-normal-loud-{i}.png")
            row["timeSec"]=t;out["originalEffectAudio"][label].append(row)
            if (label=="C1" and row["originalSparseGate"]) or (label=="C2" and not row["originalSparseGate"]):
                out["failures"].append({"reason":"original sparse gate did not reproduce expected failure/correction","build":label,"row":row})
    for name in ("quiet.wav","loud.wav"):
        assert sha(a.c1_effects/"effect-meteors"/"audio"/name)==sha(a.c2_effects/"effect-meteors"/"audio"/name)
    w1,w2=check(r1,TITLE),check(r2,TITLE)
    base1,base2=a.c1_witness/"final-meteor-witness",a.c2_witness/"final-meteor-witness"
    for source in SOURCES:
        s1,s2=w1[source],w2[source]
        for key in ("sourceSHA256","imageSHA256","nativeDuration"):
            assert s1[key]==s2[key],(source,key,s1[key],s2[key])
        assert sha(base1/"audio"/(source+".wav"))==sha(base2/"audio"/(source+".wav"))==s1["sourceSHA256"]
        for state in STATES:
            x,y=s1["states"][state],s2["states"][state]
            assert x["author"]==y["author"] and x["reduced"]==y["reduced"]
            authoritative=["untouched-default","author-endpoint-default-audio","zero-normal","high-reduced"]
            assert len(x["frames"])==len(y["frames"])==2
            names=[]
            for f,g in zip(x["frames"],y["frames"]):
                assert f["name"]==g["name"] and f["size"]==g["size"]
                assert sha(base1/f["name"])==f["sha256"] and sha(base2/g["name"])==g["sha256"]
                names.append(f["name"])
            names.append(f"{source}-{state}-A-return.png")
            # A-B-A exact within each build, beyond historical <=REPLAY.
            for base in (base1,base2):
                replay=compare(base/names[0],base/names[2])
                if not replay["nativePixelsExact"]:
                    out["failures"].append({"reason":"A/B/A native frame unequal","source":source,"state":state,"detail":replay})
            for name in names:
                must_exact=state in authoritative or source=="absolute-silence"
                row=compare(base1/name,base2/name)
                row.update({"source":source,"state":state,"frame":name,"requiredExact":must_exact})
                out["witnessPairs"].append(row)
                if must_exact and not row["nativePixelsExact"]:
                    out["failures"].append({"reason":"expected exact native frame on isolated path","row":row})
    for label,w in (("C1",w1),("C2",w2)):
        c=w["loud"]["states"]["actualComfort"];out["comfort"][label]=c
        assert c["frames"]>=5 and c["layoutDriftCssPx"]<=1
        assert all(max(d.values())<.10 for d in c["fixedWholeLocalLinearY"])
        assert all(x["largeMeanJumpCount"]==0 for x in c["statistics"].values())
    a.out.parent.mkdir(parents=True,exist_ok=True)
    a.out.write_text(json.dumps(out,indent=2)+"\n")
    expected=[x for x in out["witnessPairs"] if x["requiredExact"]]
    print("expected exact pairs",len(expected),"actual exact pixel",sum(x["nativePixelsExact"] for x in expected),"PNG same bytes",sum(x["pngBytesExact"] for x in expected), "intentional high-path observations",len(out["witnessPairs"])-len(expected),"failures",len(out["failures"]))
    print("original C1/C2 peak measurements",[(k,[x["peakDelta"] for x in rows]) for k,rows in out["originalEffectAudio"].items()])
    return int(bool(out["failures"]))

if __name__=="__main__":raise SystemExit(main())
