"""Local browser-only evidence helper for independent QA of MuseCanvas."""
from __future__ import annotations
import base64
import hashlib
import json
from pathlib import Path
from PIL import Image
import numpy as np

class Capture:
    def __init__(self,context,page,folder:Path,*,width:int|None=None,height:int|None=None,format:str="png"):
        self.page=page;self.folder=folder;folder.mkdir(parents=True,exist_ok=True)
        self.session=context.new_cdp_session(page)
        self.frames=[];self.err=[];self.started=False;self.width=width;self.height=height;self.format=format
    def _frame(self,data):
        try:
            name=f"frame-{len(self.frames):06d}."+("png" if self.format=="png" else "jpg")
            (self.folder/name).write_bytes(base64.b64decode(data["data"]))
            m=data["metadata"]
            self.frames.append({"file":name,"timestampMs":float(m.get("timestamp",0))*1000,
              "offsetTop":m.get("offsetTop"),"pageScaleFactor":m.get("pageScaleFactor"),
              "deviceWidth":m.get("deviceWidth"),"deviceHeight":m.get("deviceHeight"),
              "scrollOffsetX":m.get("scrollOffsetX"),"scrollOffsetY":m.get("scrollOffsetY")})
        except Exception as e:self.err.append(repr(e))
        finally:
            try:self.session.send("Page.screencastFrameAck",{"sessionId":data["sessionId"]})
            except Exception as e:self.err.append(repr(e))
    def start(self):
        self.session.on("Page.screencastFrame",self._frame)
        args={"format":self.format,"everyNthFrame":1}
        if self.format=="jpeg":args["quality"]=88
        if self.width:args["maxWidth"]=self.width
        if self.height:args["maxHeight"]=self.height
        self.session.send("Page.startScreencast",args);self.started=True
        return self
    def stop(self):
        if self.started:
            self.session.send("Page.stopScreencast");self.started=False
        t0=self.frames[0]["timestampMs"] if self.frames else 0
        normalized=[r["timestampMs"]-t0 for r in self.frames]
        timestamp_valid=len(normalized)>1 and all(x<y for x,y in zip(normalized,normalized[1:]))
        meta={"captureFormat":self.format,"frameCount":len(self.frames),"timestampValid":timestamp_valid,"error":self.err,"frames":self.frames,
              "caveat":"Delivered CDP screencast frames, not guaranteed every rendered/displayed frame; actual timestamps retained"}
        (self.folder/"capture.json").write_text(json.dumps(meta,indent=2)+"\n")
        if timestamp_valid:
            (self.folder/"timestamps.json").write_text(json.dumps({r["file"]:t for r,t in zip(self.frames,normalized)},indent=2)+"\n")
        self.session.detach();return meta
    def __enter__(self):return self.start()
    def __exit__(self,*args):self.stop()

def freeze_manifest(dist:Path):
    return {str(f.relative_to(dist)):hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(dist.rglob('*')) if f.is_file()}

def capture_canvas(page,selector:str,path:Path):
    """Read actual visible canvas composited screenshot, not fake fixture."""
    loc=page.locator(selector);loc.scroll_into_view_if_needed()
    layout=loc.bounding_box()
    path.parent.mkdir(parents=True,exist_ok=True);data=loc.screenshot(path=str(path))
    return {"file":path.name,"sha256":hashlib.sha256(data).hexdigest(),"bounds":layout}

def compare(a:Path,b:Path):
    with Image.open(a) as ia,Image.open(b) as ib:
        aa=np.asarray(ia.convert("RGBA"),dtype=np.int16);bb=np.asarray(ib.convert("RGBA"),dtype=np.int16)
    if aa.shape!=bb.shape:raise ValueError(f"different pixel shape {aa.shape} vs {bb.shape}")
    d=np.abs(aa-bb)
    return {"exact":bool(np.array_equal(aa,bb)),"MAEByte":float(d.mean()),
            "changedPixelFraction":float(np.any(d>0,axis=-1).mean()),"p95PixelChannel":float(np.percentile(d,95))}
