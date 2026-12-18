#!/usr/bin/env python3
"""QA-only independent .musecanvas v1 byte verifier and corrupt fixture maker.

This is not the app parser. It uses Python struct/JSON/SHA on an ACTUAL
downloaded file and never executes content. Fixture mutation is confined to a
new output directory and only for fresh test projects.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import struct
from pathlib import Path
MAGIC=b"MCANVAS\0"

def unique_pairs(pairs):
 out={}
 for k,v in pairs:
  if k in out:raise ValueError(f"duplicate key {k}")
  out[k]=v
 return out

def parse(path:Path):
 raw=path.read_bytes()
 if len(raw)<16 or raw[:8]!=MAGIC:raise ValueError("wrong file magic")
 version,size=struct.unpack_from("<II",raw,8)
 if version!=1 or size<1 or size>2*1024*1024 or 16+size>len(raw):raise ValueError("invalid header version/manifest length")
 m=json.loads(raw[16:16+size].decode('utf-8'),object_pairs_hook=unique_pairs,parse_constant=lambda s:(_ for _ in()).throw(ValueError("nonfinite "+s)))
 if m.get("format")!="MuseCanvas" or m.get("version")!=1:raise ValueError("manifest version")
 data=m["project"];refs=m["assetRefs"];records=m["records"]
 off=16+size;stored={}
 for row in records:
  h=row["sha256"];n=row["byteLength"]
  if h in stored or type(n) is not int or n<1 or off+n>len(raw):raise ValueError("bad record bounds or duplicate")
  actual=hashlib.sha256(raw[off:off+n]).hexdigest()
  if h!=actual:raise ValueError("actual payload SHA mismatch")
  stored[h]={**row,"offset":off,"actualSha256":actual};off+=n
 if off!=len(raw):raise ValueError("extra or missing tail")
 refs_by_id={r["id"]:r["sha256"] for r in refs}
 if len(refs_by_id)!=len(refs):raise ValueError("duplicate asset ref")
 if set(refs_by_id)!=set(a["id"] for a in data["assets"]):raise ValueError("missing asset ref")
 if set(stored)!=set(refs_by_id.values()):raise ValueError("record/reference mismatch")
 for a in data["assets"]:
  r=stored[refs_by_id[a["id"]]]
  if r["byteLength"]!=a["byteLength"] or a.get("sha256",r["sha256"])!=r["sha256"]:raise ValueError("declared asset mismatch")
 return {"manifest":m,"records":stored,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}

def corrupt(path:Path,out:Path):
 """Safe small mutations of a known synthetic fixture produced by app."""
 parsed=parse(path);raw=path.read_bytes()
 out.mkdir(parents=True,exist_ok=True);cases={}
 def write(name,b):
  dest=out/f"{name}.musecanvas";dest.write_bytes(b);cases[name]=str(dest)
 b=bytearray(raw);b[0]^=1;write("bad-magic",b)
 b=bytearray(raw);b[8:12]=struct.pack("<I",99);write("unsupported-header-version",b)
 write("truncated-one-byte",raw[:-1])
 if parsed["records"]:
  b=bytearray(raw);rec=next(iter(parsed["records"].values()))
  # Payload byte near end: header/manifest remains unmodified; real hash fails.
  b[rec["offset"]+rec["byteLength"]-1]^=1;write("payload-sha-mismatch",b)
 # Unknown project schema with a valid rebuilt header and untouched payload.
 m=parsed["manifest"];m["project"]["schemaVersion"]=99
 ml=json.dumps(m,separators=(",",":"),ensure_ascii=False).encode("utf-8")
 oldlen=struct.unpack_from("<I",raw,12)[0]
 write("unsupported-project-schema",MAGIC+struct.pack("<II",1,len(ml))+ml+raw[16+oldlen:])
 return cases

if __name__=="__main__":
 p=argparse.ArgumentParser();p.add_argument("file",type=Path);p.add_argument("--corrupt-output",type=Path);a=p.parse_args()
 info=parse(a.file)
 if a.corrupt_output:info["mutated"]=corrupt(a.file,a.corrupt_output)
 print(json.dumps(info,ensure_ascii=False,indent=2))
