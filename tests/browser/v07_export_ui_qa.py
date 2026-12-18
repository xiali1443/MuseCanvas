#!/usr/bin/env python3
"""Independent frozen-production v0.7 export QA. Actual user UI, native
framebuffer readback, real downloaded files, Pillow decode and offline file://.
No production state setters or app/module imports. No browser on --plan-only.
"""
from __future__ import annotations
import argparse
import base64
import functools
import hashlib
import http.server
import io
import json
import math
import re
import tempfile
import sys
import threading
import time
import traceback
import wave
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

import numpy as np
from PIL import Image, ImageDraw
from browser_evidence import freeze_manifest
from storage_evidence import snapshot, validate_blobs
sys.path.insert(0,str(Path(__file__).parents[1]/"acceptance"))
from project_bundle_oracle import parse as parse_bundle

TITLE = "QA V07 <&> CARD"
TEXT = "MUSE QA 7"
DURATION = 35
MAX_MAE = 12.0
MAX_CLOCK_MS = 80.0
CASES = [
 "webp-short", "webp-15", "webp-30", "webp-portrait",
 "html-silent", "html-audio", "html-15", "html-30",
 "webp-budget-cancel-recovery", "html-budget-cancel-recovery",
 "legacy-png", "legacy-jpg", "legacy-gif",
 "html-no-source",
]
def sha(raw): return hashlib.sha256(raw).hexdigest()
def rounded(x): return math.floor(x+.5)
def size_for(side, aspect=(1920,1080)):
    w,h=aspect
    return (rounded(w*side/max(w,h)), rounded(h*side/max(w,h)))
def expected_delays(seconds,fps):
    total=rounded(seconds*1000)
    count=math.ceil(seconds*fps-1e-9)
    times=[rounded(i*1000/fps) for i in range(count)]+[total]
    if times[-1]-times[-2]<11: times.pop(-2)
    return [b-a for a,b in zip(times,times[1:])]
def array(img, size=None):
    im=img.convert("RGB")
    if size and im.size!=size: im=im.resize(size, Image.Resampling.BOX)
    return np.asarray(im,dtype=np.float32)
def open_rgb(data):
    with Image.open(io.BytesIO(data)) as img: return img.convert("RGB")
def mae(a,b):
    assert a.shape==b.shape,(a.shape,b.shape)
    return float(np.abs(a-b).mean())
def fixtures(out):
    out.mkdir(parents=True,exist_ok=True)
    # Original deterministic color patches/gradient and PCM, no licensed/user media.
    w,h=960,540
    x,y=np.meshgrid(np.arange(w),np.arange(h))
    rgb=np.stack((24+96*x/w,44+100*y/h,84+55*(1-x/w)*(1-y/h)),axis=-1).astype(np.uint8)
    im=Image.fromarray(rgb);d=ImageDraw.Draw(im)
    for k,c in enumerate(("#d69b60","#146d89","#b66f85","#bed7ac")):
        d.rectangle((80+210*k,80,235+210*k,225),fill=c)
    d.ellipse((350,270,610,510),fill="#c7dccd",outline="#2b3948",width=7)
    image=out/"qa-original-colors.png";im.save(image)
    rate=24000;t=np.arange(rate*DURATION,dtype=np.float64)/rate
    # Nontrivial envelope and transients with fixed sample count; not a song.
    pulse=(np.exp(-16*(t%.5))*.22+.13)*(1+.35*np.sin(2*np.pi*.23*t))
    sig=pulse*(np.sin(2*np.pi*196*t)+.35*np.sin(2*np.pi*392*t))
    sig+=.08*np.sin(2*np.pi*697*t)
    pcm=np.clip(sig,-.99,.99);audio=out/"qa-original-35s.wav"
    with wave.open(str(audio),"wb") as f:
        f.setparams((1,2,rate,len(pcm),"NONE","not compressed"))
        f.writeframes(np.round(pcm*32767).astype("<i2").tobytes())
    return image,audio

def riff_chunks(raw):
    assert raw[:4]==b"RIFF" and raw[8:12]==b"WEBP"         and int.from_bytes(raw[4:8],"little")+8==len(raw),"Invalid RIFF container"
    pos=12;chunks=[]
    while pos<len(raw):
        assert pos+8<=len(raw)
        tag=raw[pos:pos+4];n=int.from_bytes(raw[pos+4:pos+8],"little");a=pos+8;b=a+n
        assert b+(n%2)<=len(raw),"Truncated RIFF chunk"
        chunks.append((tag,raw[a:b]))
        pos=b+(n%2)
    assert pos==len(raw)
    return chunks

def frame_result(frames):
    hashes={sha(f.tobytes()) for f in frames}
    a=array(frames[0])
    span=float(np.percentile(a,95)-np.percentile(a,5))
    assert span>15,"Blank/flat animation"
    assert len(hashes)>=max(2,math.ceil(len(frames)*.5)),("Insufficient unique actual frames",len(hashes),len(frames))
    return {"frames":len(frames),"distinctDecodedFrames":len(hashes),"firstFrameColorSpan":span}

def animation(path,fmt,size,seconds,fps):
    raw=path.read_bytes();expected=expected_delays(seconds,fps)
    if fmt=="WEBP":
        chunks=riff_chunks(raw)
        vp=[v for k,v in chunks if k==b"VP8X"];an=[v for k,v in chunks if k==b"ANIM"]
        af=[v for k,v in chunks if k==b"ANMF"]
        assert len(vp)==len(an)==1 and len(vp[0])==10 and vp[0][0]&2 and len(an[0])==6
        assert int.from_bytes(an[0][4:6],"little")==0,"Not infinite loop"
        assert (int.from_bytes(vp[0][4:7],"little")+1,int.from_bytes(vp[0][7:10],"little")+1)==size
        assert len(af)==len(expected)
        for f,delay in zip(af,expected):
            assert len(f)>16
            assert (int.from_bytes(f[6:9],"little")+1,int.from_bytes(f[9:12],"little")+1)==size
            assert f[:6]==bytes(6),"Unexpected partial/offset frame"
            assert int.from_bytes(f[12:15],"little")==delay
        assert len(raw)<=80*1024**2
    frames=[];delays=[]
    with Image.open(path) as im:
        assert im.format==fmt and im.size==size and im.is_animated
        assert im.n_frames==len(expected),(im.n_frames,len(expected))
        assert im.info.get("loop")==0
        for i in range(im.n_frames):
            im.seek(i);im.load();frames.append(im.convert("RGB"))
            delays.append(im.info.get("duration"))
    assert delays==expected,(delays,expected)
    return frames,{"format":fmt,"size":size,"durationMs":sum(delays),"sha256":sha(raw),
                   "fileBytes":len(raw),"delaysMs":delays,**frame_result(frames)}

class CardMarkup(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.csp=[];self.scripts=[];self.external=[];self.active=None
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="script":
            self.scripts.append([a,""]);self.active=len(self.scripts)-1
        if tag=="meta" and a.get("http-equiv","").lower()=="content-security-policy":
            self.csp.append(a.get("content",""))
        for k,v in attrs:
            if k.lower().startswith("on") or (k in ("src","href","action","srcset") and v and not v.startswith(("data:","blob:","#"))):
                self.external.append((tag,k,v))
    def handle_endtag(self,tag):
        if tag=="script":self.active=None
    def handle_data(self,data):
        if self.active is not None:self.scripts[self.active][1]+=data

def card_file(path,size,start,seconds,fps,audio=None):
    raw=path.read_bytes();assert len(raw)<=44*1024**2
    p=CardMarkup();p.feed(raw.decode("utf-8"));p.close()
    assert not p.external and len(p.csp)==1 and len(p.scripts)==2,(p.external,len(p.csp),len(p.scripts))
    j,s=p.scripts
    assert j[0]=={"type":"application/json","id":"mc-data"} and not s[0]
    csp=p.csp[0]
    hash64=base64.b64encode(hashlib.sha256(s[1].encode()).digest()).decode()
    assert f"script-src 'sha256-{hash64}'" in csp and "connect-src 'none'" in csp and "default-src 'none'" in csp
    c=json.loads(j[1]);delays=expected_delays(seconds,fps)
    assert (c["width"],c["height"])==size and abs(c["start"]-start)<1e-6
    assert c["delays"]==delays and c["durationMs"]==sum(delays)
    assert len(c["frames"])==len(delays)
    frames=[]
    for f in c["frames"]:
        b=base64.b64decode(f,validate=True);riff_chunks(b)
        with Image.open(io.BytesIO(b)) as im:
            assert im.format=="WEBP" and im.size==size and im.n_frames==1
            frames.append(im.convert("RGB"))
    info={"format":"HTML","size":size,"durationMs":c["durationMs"],"start":c["start"],"cspHashVerified":True,
          "delaysMs":delays,"sha256":sha(raw),"fileBytes":len(raw),**frame_result(frames)}
    if audio is None:
        assert c["audio"] is None,"Audio included without consent"
        info["embeddedAudio"]=False
    else:
        assert c["audio"]["mime"] in ("audio/wav","audio/x-wav","audio/wave")
        a=base64.b64decode(c["audio"]["base64"],validate=True)
        original=audio.read_bytes()
        assert a==original,"Embedded audio is not exact entire source"
        with wave.open(io.BytesIO(a),"rb") as f: duration=f.getnframes()/f.getframerate()
        assert duration==DURATION
        info.update(embeddedAudio=True,embeddedAudioSha256=sha(a),embeddedAudioBytes=len(a),sourceDuration=duration)
    return c,frames,info

def text_oracle(visible,hidden,frame):
    size=frame.size;v=array(visible,size);h=array(hidden,size);f=array(frame)
    mask=np.max(np.abs(v-h),axis=2)>38
    # A deliberately large text mask must actually exist in the app's native pixels.
    n=int(mask.sum());assert n>=30,("No meaningful authored text pixels",n)
    dv=mae(v[mask],f[mask]);dh=mae(h[mask],f[mask])
    assert dv+5<dh,("Export actual pixels lack authored text",dv,dh,n)
    return {"changedTextMaskPixels":n,"visibleReferenceMAE":dv,"hiddenReferenceMAE":dh}
def image_oracle(frame,reference):
    w,h=frame.size;sz=size_for(128,(w,h))
    d=mae(array(frame,sz),array(reference,sz))
    assert d<=MAX_MAE,("Export color mismatch vs actual fixed-time live canvas",d)
    return d
def tid(node,id):return node.get_by_test_id(id)
def wait_canvas(page):
    expect(page.locator(".live-canvas-host")).to_have_attribute("data-render-ready","true",timeout=60000)
    c=tid(page,"live-canvas");expect(c).to_be_visible(timeout=60000)
    expect(c).to_have_attribute("data-renderer-mode","webgl2")
    return c

class Driver:
    def __init__(self,pg,origin,out,image,audio):
        self.page=pg;self.origin=origin;self.out=out;self.image=image;self.audio=audio
        self.downloads=[];self.page.on("download",lambda d:self.downloads.append(d.suggested_filename))
        self.dialog=tid(pg,"export-dialog")
    def save(self):
        b=tid(self.page,"save-project");expect(b).to_be_enabled(timeout=45000);b.click()
        expect(tid(self.page,"save-status")).to_contain_text("已保存",timeout=45000)
        s=snapshot(self.page);validate_blobs(s,[self.image]+([self.audio] if self.audio else []))
        assert len(s["heads"])==1
        head=s["heads"][0]
        matches=[r["project"] for r in s["revisions"] if r["id"]==head["id"] and r["revision"]==head["revision"]]
        assert len(matches)==1
        return matches[0]
    def create(self):
        p=self.page;p.goto(self.origin)
        expect(tid(p,"home")).to_be_visible(timeout=45000)
        tid(p,"start-creation").click();expect(tid(p,"creation")).to_be_visible()
        tid(p,"image-upload").set_input_files(str(self.image))
        expect(p.locator(".material-photo")).to_have_attribute("alt",self.image.name,timeout=20000)
        if self.audio:
            tid(p,"audio-upload").set_input_files(str(self.audio))
            expect(tid(p,"analysis-result")).to_contain_text("已完成",timeout=90000)
        tid(p,"project-title").fill(TITLE);tid(p,"enter-editor").click()
        expect(tid(p,"editor")).to_be_visible(timeout=45000);wait_canvas(p)
        before=self.save()
        assert before["canvas"]["width"]==1920 and before["canvas"]["height"]==1080 and before["title"]==TITLE
        assert abs(before["duration"]-(DURATION if self.audio else 30))<.01
        image_layer=next(x for x in before["layers"] if x["kind"]=="image")
        tid(p,"switch-scene").select_option("starry-reverie");wait_canvas(p)
        tid(p,"layer-"+image_layer["id"]).click()
        # A real native range control dispatches user input/change events.
        slider=tid(p,"transform-opacity");slider.fill("0.36");slider.press("Tab")
        tid(p,"effects-tab").click()
        for effect in ("rain","fireflies","dynamic-light"):
            button=tid(p,"add-"+effect)
            if not button.is_visible():
                p.get_by_role("button",name="特效",exact=True).click()
            button.click()
        p.get_by_role("button",name="图层",exact=True).click();tid(p,"add-text").click()
        for key,val in (("text-content",TEXT),("text-fontSize","120"),("range-start","4"),("range-end","8")):
            n=tid(p,key);n.fill(val);n.press("Tab")
        tid(p,"text-weight").select_option("700")
        tid(p,"text-color").fill("#ffffff");tid(p,"text-color").press("Tab")
        p.get_by_label("预览画质").select_option("balanced")
        expect(tid(p,"reduce-motion")).not_to_be_checked()
        baseline=self.save()
        assert set(l.get("effectId") for l in baseline["layers"] if l["kind"]=="effect")=={"rain","fireflies","dynamic-light"}
        scene=next(l for l in baseline["layers"] if l["kind"]=="scene")
        assert scene["templateId"]=="starry-reverie"
        il=next(l for l in baseline["layers"] if l["id"]==image_layer["id"])
        assert abs(il["transform"]["opacity"]-.36)<.01
        text=next(l for l in baseline["layers"] if l["kind"]=="text")
        assert text["text"]==TEXT and text["range"]=={"start":4,"end":8} and text["visible"] is True
        self.textid=text["id"]
        expect(wait_canvas(p)).to_have_attribute("data-art-status","approved")
        self.seek(4.4);p.screenshot(path=str(self.out/"actual-editor.png"))
        return baseline
    def seek(self,t):
        n=tid(self.page,"timeline-seek");c=wait_canvas(self.page);c.scroll_into_view_if_needed()
        previous=float(n.input_value())
        rendered=int(c.get_attribute("data-render-frame-count") or "0")
        n.fill(format(round(t,3),"g"))
        expect(n).to_have_value(re.compile(r"^[0-9.]+$"))
        assert abs(float(n.input_value())-t)<.002,(n.input_value(),t)
        if abs(previous-t)>.001:
            c.scroll_into_view_if_needed()
            self.page.wait_for_function("(n)=>Number(document.querySelector('[data-testid=live-canvas]')?.dataset.renderFrameCount)>n",arg=rendered,timeout=45000)
    def capture(self,name):
        c=wait_canvas(self.page)
        old=None
        # Native framebuffer, require stable two successive draws, no page screenshot.
        for _ in range(32):
            data=c.evaluate("c=>c.toDataURL('image/png')")
            if data==old:break
            old=data;self.page.wait_for_timeout(100)
        else:raise AssertionError("Paused native framebuffer did not stabilize")
        raw=base64.b64decode(data.split(",",1)[1]);im=open_rgb(raw)
        assert min(im.size)>31 and np.percentile(array(im),95)-np.percentile(array(im),5)>15
        (self.out/(name+".png")).write_bytes(raw)
        return im
    def references(self,name,start,seconds,fps,with_text=False):
        n=len(expected_delays(seconds,fps))
        refs=[]
        for i in sorted({0,min(n-1,5),n//2,n-1}):
            self.seek(start+i/fps);self.page.wait_for_timeout(220)
            refs.append((i,self.capture(f"{name}-live-{i}")))
        mask=None
        if with_text:
            self.seek(start);self.page.wait_for_timeout(220)
            shown=self.capture(name+"-text-shown")
            tid(self.page,"visibility-"+self.textid).click();self.page.wait_for_timeout(220)
            hidden=self.capture(name+"-text-hidden")
            tid(self.page,"visibility-"+self.textid).click();self.page.wait_for_timeout(220)
            again=self.capture(name+"-text-restored")
            assert mae(array(shown),array(again,shown.size))<1
            mask=(shown,hidden)
        return refs,mask
    def start_dialog(self,fmt,start=None,seconds=None,fps=None,side=None,preset=False):
        p=self.page
        if not self.dialog.is_visible():tid(p,"export-open").click()
        expect(self.dialog).to_be_visible()
        tid(self.dialog,"export-format-"+fmt).click()
        expect(tid(self.dialog,"export-format-"+fmt)).to_have_attribute("aria-pressed","true")
        if start is not None:
            tid(self.dialog,"gif-start").fill(str(start))
            if preset:self.dialog.get_by_role("button",name=f"{seconds} 秒",exact=True).click()
            else:tid(self.dialog,"gif-duration").fill(str(seconds))
            assert abs(float(tid(self.dialog,"gif-duration").input_value())-seconds)<.001
            self.dialog.locator(".export-fields label").filter(has_text=re.compile(r"^帧率")).locator("select").select_option(str(fps))
            self.dialog.locator(".export-fields label").filter(has_text=re.compile(r"^长边")).locator("select").select_option(str(side))
        if fmt=="html":
            expect(tid(self.dialog,"embed-card-audio")).not_to_be_checked()
            notice=self.dialog.locator(".export-audio-box").inner_text()
            assert all(s in notice for s in ("默认无音频","完整原始音乐文件","请确认有权分享","仅播放选定区间")),notice
        if fmt in ("gif","webp"):
            assert "无声多帧" in self.dialog.locator(".export-note").first.inner_text()
    def close_dialog(self):
        if self.dialog.is_visible():
            if tid(self.dialog,"cancel-export").is_visible():
                tid(self.dialog,"cancel-export").click()
                expect(tid(self.dialog,"cancel-export")).to_have_count(0,timeout=60000)
            self.dialog.get_by_role("button",name="关闭导出",exact=True).click()
            expect(self.dialog).not_to_be_visible()
    def download(self,name,fmt):
        b=tid(self.dialog,"download-artwork");expect(b).to_be_enabled(timeout=15000)
        count=len(self.downloads)
        with self.page.expect_download(timeout=600000) as dl:b.click()
        d=dl.value;assert d.failure() is None and d.suggested_filename.lower().endswith("."+fmt)
        path=self.out/(name+"."+fmt);d.save_as(str(path))
        assert len(self.downloads)==count+1 and path.stat().st_size>64
        expect(tid(self.dialog,"export-success")).to_be_visible(timeout=30000)
        self.close_dialog();return path
    def compare_refs(self,frames,refs,mask):
        result={"nativeFrameMAE":[{"index":i,"mae":image_oracle(frames[i],ref)} for i,ref in refs]}
        if mask:result["authoredText"]=text_oracle(*mask,frames[0])
        return result
    def moving(self,name,fmt,start,seconds,fps,side,preset=False,consent=False,aspect=(1920,1080),with_text=False):
        refs,mask=self.references(name,start,seconds,fps,with_text)
        baseline=self.save()
        self.start_dialog(fmt,start,seconds,fps,side,preset)
        width,height=size_for(side,aspect)
        expect(self.dialog.locator(".export-info")).to_contain_text(f"{width} × {height}")
        if fmt=="html":
            if not self.audio:expect(tid(self.dialog,"embed-card-audio")).to_be_disabled()
            elif consent:
                # Reset by another format selection, then explicitly approve again.
                tid(self.dialog,"embed-card-audio").check()
                tid(self.dialog,"export-format-webp").click()
                tid(self.dialog,"export-format-html").click()
                expect(tid(self.dialog,"embed-card-audio")).not_to_be_checked()
                self.dialog.locator(".export-fields label").filter(has_text=re.compile(r"^帧率")).locator("select").select_option(str(fps))
                self.dialog.locator(".export-fields label").filter(has_text=re.compile(r"^长边")).locator("select").select_option(str(side))
                tid(self.dialog,"embed-card-audio").check()
        self.page.screenshot(path=str(self.out/(name+"-settings.png")))
        path=self.download(name,fmt)
        if fmt=="html":
            c,frames,result=card_file(path,(width,height),start,seconds,fps,self.audio if consent else None)
        else:
            frames,result=animation(path,fmt.upper(),(width,height),seconds,fps);c=None
        result.update(self.compare_refs(frames,refs,mask))
        assert self.save()==baseline,"Export changed saved project"
        if c:return path,c,frames,result
        return result
    def budget_cancel(self,fmt):
        p=self.page;before=self.save();count=len(self.downloads)
        self.start_dialog(fmt,2,30,30,1280 if fmt=="webp" else 960,True)
        expect(tid(self.dialog,"export-budget-error")).to_be_visible()
        expect(tid(self.dialog,"download-artwork")).to_be_disabled()
        p.screenshot(path=str(self.out/(fmt+"-budget-rejected.png")))
        # Valid but long job; interrupt after actual progress. Must not merely close idle modal.
        self.start_dialog(fmt,2,30,10,480,True)
        expect(tid(self.dialog,"export-budget-error")).to_have_count(0)
        tid(self.dialog,"download-artwork").click()
        expect(tid(self.dialog,"export-progress")).to_be_visible(timeout=30000)
        p.wait_for_function("()=>Number(document.querySelector('[data-testid=export-progress] progress')?.value)>8",timeout=120000)
        tid(self.dialog,"cancel-export").click()
        expect(self.dialog.get_by_role("alert")).to_contain_text("已取消导出，未生成下载。",timeout=60000)
        expect(tid(self.dialog,"download-artwork")).to_be_enabled()
        expect(tid(self.dialog,"export-progress")).to_have_count(0)
        p.wait_for_timeout(600)
        assert len(self.downloads)==count,"Canceled or overbudget job downloaded an artifact"
        p.screenshot(path=str(self.out/(fmt+"-cancelled.png")))
        self.close_dialog();assert self.save()==before
        r=self.moving(fmt+"-recovered",fmt,4.4,1,10,360,with_text=True)
        if fmt=="html":
            path,c,frames,res=r
            assert c["audio"] is None
        else:res=r
        assert len(self.downloads)==count+1
        assert self.save()==before or {k:v for k,v in self.save().items() if k!="revision"}=={k:v for k,v in before.items() if k!="revision"}
        return {"budgetBlocked":True,"cancellationAfterProgress":True,"unexpectedDownloads":0,"recovery":res}
    def persisted_replay(self):
        # Actual portable bundle plus browser reload/actual recent-project open.
        self.seek(4.4);before=self.save();a=self.capture("pre-reload")
        with self.page.expect_download(timeout=60000) as event:tid(self.page,"download-project").click()
        path=self.out/"actual-project.musecanvas";event.value.save_as(str(path))
        b=parse_bundle(path)
        assert b["manifest"]["project"]==before
        self.page.reload();expect(tid(self.page,"home")).to_be_visible(timeout=45000)
        tid(self.page,"open-"+before["id"]).click()
        expect(tid(self.page,"editor")).to_be_visible(timeout=60000);wait_canvas(self.page)
        assert abs(float(tid(self.page,"timeline-seek").input_value())-4.4)<.002
        assert self.save()==before
        after=self.capture("post-reload")
        assert a.size==after.size
        delta=mae(array(a),array(after))
        assert delta<=.05,("Saved/reloaded native frame mismatch",delta)
        return {"bundleSHA256":b["sha256"],"bundleBytes":b["bytes"],"bundleAssetHashes":sorted(b["records"]),
                "savedProjectExact":True,"nativeReplayMAE":delta}
    def static(self,fmt):
        self.seek(4.4);self.page.wait_for_timeout(220)
        ref=self.capture(fmt+"-live")
        self.start_dialog(fmt);path=self.download("legacy-"+fmt,fmt)
        with Image.open(path) as im:
            assert im.format==("JPEG" if fmt=="jpg" else "PNG") and im.size==(1920,1080)
            # JPEG's Pillow plugin need not expose n_frames. The real decoder
            # must reject frame index 1; do not infer a failure from API shape.
            assert getattr(im,"n_frames",1)==1
            try:im.seek(1)
            except EOFError:pass
            else:raise AssertionError("Static image unexpectedly contains a second frame")
            im.seek(0);im.load();d=image_oracle(im,ref)
        return {"format":fmt,"size":[1920,1080],"nativeMAE":d,"sha256":sha(path.read_bytes()),"fileBytes":path.stat().st_size}

def card_live(browser,path,c,frames,out,name,mobile=False):
    # A new offline profile, not the source app session; deliberately force no server use.
    ctx=browser.new_context(offline=True,viewport={"width":390 if mobile else 1280,"height":844 if mobile else 900},
                            service_workers="block",reduced_motion="no-preference")
    page=ctx.new_page();page.set_default_timeout(30000);net=[];errors=[];external=[]
    url=path.resolve().as_uri()
    def gate(route):
        u=route.request.url
        if u==url or u.startswith(("data:","blob:","about:")):return route.continue_()
        external.append(u);return route.abort("blockedbyclient")
    ctx.route("**/*",gate)
    page.on("request",lambda req:net.append(req.url) if req.url.startswith(("http:","https:")) else None)
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m:errors.append(m.text) if m.type=="error" else None)
    def state():
        return page.evaluate("""()=>{const a=document.querySelector('#audio'),c=document.querySelector('#art');return{
             audioTime:a.currentTime,paused:a.paused,source:a.getAttribute('src')?'embedded':'none',
             index:Number(c.dataset.frameIndex),frameTime:Number(c.dataset.frameTime),position:Number(document.querySelector('#seek').value)/1000,
             pressed:document.querySelector('#toggle').getAttribute('aria-pressed')};}""")
    def actual(index,label):
        page.wait_for_function("(i)=>Number(document.querySelector('#art').dataset.frameIndex)===i",arg=index,timeout=30000)
        png=page.locator("#art").evaluate("c=>c.toDataURL('image/png')")
        b=base64.b64decode(png.split(",",1)[1]);(out/(name+"-"+label+".png")).write_bytes(b)
        im=open_rgb(b)
        d=mae(array(im),array(frames[index]));assert d<=2,(label,index,d)
        return d
    try:
        page.goto(url,wait_until="load")
        expect(page.locator("h1")).to_have_text(TITLE)
        toggle=page.locator("#toggle");seek=page.locator("#seek")
        expect(toggle).to_be_enabled(timeout=45000);expect(toggle).to_have_text("播放")
        expect(seek).to_be_enabled()
        aud=bool(c["audio"]);start=c["start"];length=c["durationMs"]/1000
        assert state()["paused"] and abs(state()["audioTime"])<.01 and state()["index"]==0
        assert state()["source"]==("embedded" if aud else "none")
        first=actual(0,"frame-0")
        page.wait_for_timeout(230);assert state()["index"]==0 and state()["paused"],"Unexpected autoplay"
        toggle.click();expect(toggle).to_have_text("暂停")
        samples=[]
        # Clock/sample measurements apply only to this actual run; no physical sync assertion.
        for _ in range(16):
            page.wait_for_timeout(28);r=state()
            if r["pressed"]!="true":break
            clock=(r["audioTime"]-start) if aud else r["position"]
            err=(clock-r["frameTime"])*1000
            samples.append({**r,"clockErrorMs":err})
        assert len(samples)>=8 and len({s["index"] for s in samples})>=3,samples
        max_err=max(abs(r["clockErrorMs"]) for r in samples)
        if aud:assert max_err<=MAX_CLOCK_MS,("Software audio/art clock disagreement",max_err,samples)
        toggle.click();expect(toggle).to_have_text("播放")
        paused=state();assert paused["paused"]
        page.wait_for_timeout(300);stable=state()
        assert stable["index"]==paused["index"] and abs(stable["audioTime"]-paused["audioTime"])<.01
        assert abs(stable["position"]-paused["position"])<.01
        paused_mae=actual(stable["index"],"paused")
        # Seek is tested through the real control. Pick the middle of the last few frames.
        target=max(0,c["durationMs"]-125);index=next((i for i,end in enumerate(np.cumsum(c["delays"])) if target<end),len(frames)-1)
        seek.fill(str(target));seek_mae=actual(index,"seek")
        pos=state();assert pos["paused"] and abs(pos["position"]-target/1000)<.003
        if aud:
            page.wait_for_function("(x)=>Math.abs(document.querySelector('#audio').currentTime-x)<.03",arg=start+target/1000)
        else:assert pos["audioTime"]==0 and pos["source"]=="none"
        page.screenshot(path=str(out/(name+"-offline-player.png")))
        toggle.click();expect(toggle).to_have_text("重播",timeout=10000)
        end=state();assert end["paused"]
        assert abs(end["position"]-length)<.002
        last=actual(len(frames)-1,"end")
        if aud:assert start+length-.03<=end["audioTime"]<=start+length+.2,end
        toggle.click();expect(toggle).to_have_text("暂停",timeout=10000)
        page.wait_for_function("()=>Number(document.querySelector('#seek').value)<1000",timeout=10000)
        toggle.click();expect(toggle).to_have_text("播放")
        assert not net and not external and not errors,(net,external,errors)
        return {"fileURL":True,"offline":True,"mobileViewport":mobile,"networkAttempts":[],"scriptErrors":[],
                "initialPaused":True,"actualNativeFirstMAE":first,"pausedFrameMAE":paused_mae,"seekFrameMAE":seek_mae,
                "endFrameMAE":last,"replayAndStopVerified":True,"samples":samples,
                "maxSampledClockErrorMs":max_err,"audioClockGateApplied":aud,
                "physicalAudioDisplayLatencyVerified":False}
    finally:ctx.close()

def verify_build(dist,expected_js,expected_css):
    frozen=freeze_manifest(dist)
    html=(dist/"index.html").read_text()
    js=re.findall(r'\bsrc=["\'](?:\./|/)?(assets/[^"\']+\.js)["\']',html)
    css=re.findall(r'\bhref=["\'](?:\./|/)?(assets/[^"\']+\.css)["\']',html)
    assert len(js)==len(css)==1,(js,css)
    assert frozen[js[0]]==expected_js.lower() and frozen[css[0]]==expected_css.lower(),(js,css,"Frozen build SHA mismatch")
    return frozen

class QuietServer(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

def run(args):
    global expect
    from playwright.sync_api import sync_playwright,expect
    dist=args.dist.resolve();out=args.output.resolve()
    assert out!=dist and dist not in out.parents,"Evidence must not contaminate frozen dist"
    assert not out.exists() or not any(out.iterdir()),"Use a new empty evidence directory"
    frozen=verify_build(dist,args.expect_js,args.expect_css)
    out.mkdir(parents=True,exist_ok=True)
    image,audio=fixtures(out/"fixtures")
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(QuietServer,directory=str(dist)))
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    origin=f"http://127.0.0.1:{server.server_port}"
    selected=args.only or CASES
    summary={"status":"RUNNING","selectedCases":selected,"plannedCases":CASES,"frozenDistSHA256":frozen,
             "fixtureSHA256":{p.name:sha(p.read_bytes()) for p in (image,audio)},
             "scope":"Actual source UI, actual downloads, independent decoders and offline player",
             "physicalAVSyncVerified":False,"cases":[]}
    def flush():
        (out/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n")
    flush()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=[
                "--no-sandbox","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"])
            summary["browserVersion"]=browser.version
            # New disposable context for each case avoids contamination when one fails.
            for name in selected:
                folder=out/name;folder.mkdir();rec={"case":name,"status":"RUNNING"};summary["cases"].append(rec);flush();print("START",name,flush=True)
                apperrors=[];external=[]
                ctx=browser.new_context(viewport={"width":1440,"height":900},device_scale_factor=1,locale="zh-CN",
                    reduced_motion="no-preference",accept_downloads=True,service_workers="block")
                def gate(route):
                    req=route.request;u=urlparse(req.url)
                    if u.scheme in ("data","blob","about"):return route.continue_()
                    if f"{u.scheme}://{u.netloc}"==origin and req.method in ("GET","HEAD"):return route.continue_()
                    external.append(req.url);return route.abort("blockedbyclient")
                ctx.route("**/*",gate)
                page=ctx.new_page();page.set_default_timeout(45000)
                page.on("pageerror",lambda e:apperrors.append(str(e)))
                page.on("console",lambda m:apperrors.append(m.text) if m.type=="error" else None)
                d=Driver(page,origin,folder,image,None if name=="html-no-source" else audio)
                began=time.monotonic()
                try:
                    d.create()
                    if name=="webp-short":result=d.moving(name,"webp",4.4,2,20,480,with_text=True)
                    elif name=="webp-15":result=d.moving(name,"webp",1,15,5,480,preset=True)
                    elif name=="webp-30":result=d.moving(name,"webp",2,30,5,360,preset=True)
                    elif name=="webp-portrait":
                        tid(page,"canvas-ratio").select_option("2");d.save()
                        result=d.moving(name,"webp",4.4,1.5,12,480,aspect=(1080,1920),with_text=True)
                    elif name in ("html-silent","html-audio","html-15","html-30","html-no-source"):
                        sec=15 if name=="html-15" else 30 if name=="html-30" else 2
                        start=1 if sec==15 else 2 if sec==30 else 4.4
                        path,c,frames,result=d.moving(name,"html",start,sec,20 if sec==2 else 5,480 if sec<30 else 360,
                            preset=sec!=2,consent=name=="html-audio",with_text=sec==2)
                        if c["audio"] is None:assert base64.b64encode(audio.read_bytes()) not in path.read_bytes()
                        result["offlinePlayback"]=card_live(browser,path,c,frames,folder,name,mobile=name in ("html-silent","html-no-source"))
                    elif name.endswith("budget-cancel-recovery"):result=d.budget_cancel(name.split("-")[0])
                    elif name in ("legacy-png","legacy-jpg"):result=d.static(name.split("-")[1])
                    elif name=="legacy-gif":result=d.moving(name,"gif",4.4,2,10,480,with_text=True)
                    else:raise ValueError(name)
                    if name in ("legacy-gif","html-30"):
                        result["persistedReplay"]=d.persisted_replay()
                    assert not apperrors and not external,(apperrors,external)
                    rec.update(status="PASS",result=result)
                except Exception as e:
                    rec.update(status="FAIL",error=repr(e),traceback=traceback.format_exc())
                    try:page.screenshot(path=str(folder/"failure.png"),timeout=10000)
                    except Exception:pass
                finally:
                    rec.update(elapsedSeconds=round(time.monotonic()-began,3),pageErrors=apperrors,externalAttempts=external)
                    ctx.close();flush();print(name,rec["status"],rec.get("error",""),flush=True)
            browser.close()
    finally:
        server.shutdown();server.server_close()
        summary["frozenUnchanged"]=freeze_manifest(dist)==frozen
        summary["status"]="PASS" if len(summary["cases"])==len(selected) and all(r["status"]=="PASS" for r in summary["cases"]) and summary["frozenUnchanged"] else "FAIL"
        summary["fullSuiteExecuted"]=set(selected)==set(CASES)
        flush()
    return 0 if summary["status"]=="PASS" else 1

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--plan-only",action="store_true");p.add_argument("--self-test",action="store_true")
    p.add_argument("--dist",type=Path);p.add_argument("--expect-js");p.add_argument("--expect-css")
    p.add_argument("--output",type=Path);p.add_argument("--chromium",default="/tmp/chromium")
    p.add_argument("--only",nargs="+",choices=CASES);a=p.parse_args()
    if a.plan_only:
        print(json.dumps({"cases":CASES,"actualBrowserStarted":False,"actualUIEvidence":False},indent=2));return 0
    if a.self_test:
        # Local pure offline test of independent fixtures, timing, dimensions,
        # RIFF parser. No product build, browser, GPU, or production evidence.
        assert size_for(360)==(360,203) and size_for(480,(1080,1920))==(270,480)
        assert expected_delays(1.5,12)==[83,84,83]*6
        with tempfile.TemporaryDirectory() as td:
            im,au=fixtures(Path(td))
            assert Image.open(im).size==(960,540)
            with wave.open(str(au),"rb") as f:assert f.getnframes()/f.getframerate()==DURATION
            buf=io.BytesIO();Image.new("RGB",(32,32),"red").save(buf,format="WEBP")
            assert riff_chunks(buf.getvalue())
        print("Independent fixture/math/RIFF smoke PASS. No actual UI QA run.");return 0
    if not all((a.dist,a.expect_js,a.expect_css,a.output)):p.error("actual run requires frozen --dist --expect-js --expect-css --output")
    return run(a)
if __name__=="__main__":raise SystemExit(main())
