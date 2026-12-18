#!/usr/bin/env python3
"""Independent frozen-build v0.8 UI/UX integration QA.

Plan/self-test never start browser or GPU. Execution requires explicit
authorization, exact entry hashes, clean evidence folder and isolated origin.
No production state setters or Vue internals; IDB snapshots are read-only.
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
import threading
import time
import traceback
import wave
from pathlib import Path
from urllib.parse import urlparse

CASES = ["keyboard-guide","native-fullscreen-safe-area","layout-responsiveness",
         "desktop-zoom-200","mobile-touch-low-height","local-drop","audio-story-loop","silent-loop",
         "storage-notices","context-loss"]
VIEWPORTS = [(1366,768),(1024,768),(768,768),(390,844),(320,568),(667,375)]
DURATION = 10
RATE = 24000
CHROME_ARGS = ["--no-sandbox","--enable-unsafe-swiftshader","--use-gl=angle",
               "--use-angle=swiftshader","--ignore-gpu-blocklist"]
expect = None

class Unverified(Exception):
    """Capability genuinely missing, never counts as passing."""

def sha(data): return hashlib.sha256(data).hexdigest()
def invariant(ok,label,detail=None):
    if not ok: raise AssertionError((label,detail))
def project_at(s,pid=None):
    hs=s["heads"]
    if pid is None:
        invariant(len(hs)==1,"expected single project",len(hs))
        pid=hs[0]["id"]
    h=next(h for h in hs if h["id"]==pid)
    return next(r["project"] for r in s["revisions"] if r["id"]==pid and r["revision"]==h["revision"])
def layer_ids(p):return {x["id"] for x in p["layers"]}
def loop_of(p):return p["timeline"]["loop"]
def tparse(s):
    m=re.fullmatch(r"(\d+):(\d\d(?:\.\d+)?)",s.strip())
    invariant(m is not None,"invalid displayed mm:ss",s)
    return int(m[1])*60+float(m[2])
def curve_points(s):
    a=[tuple(map(float,p.split(","))) for p in s.split()]
    invariant(2<=len(a)<=120 and all(len(p)==2 for p in a),"energy curve point count",len(a))
    invariant(all(0<=x<=1000 and 5-.01<=y<=100 for x,y in a),"curve outside bounds",a)
    invariant(a[0][0]==0 and a[-1][0]==1000 and all(a[i][0]<a[i+1][0] for i in range(len(a)-1)),"curve axis")
    return [(x*DURATION/1000,(100-y)/95) for x,y in a]
def wraps(samples):
    return sum(a-b>.65 for a,b in zip(samples,samples[1:]))
def pcm_fixture(path,frequency,burst):
    """Exact synthetic mono PCM, mostly quiet except a predictable loud interval."""
    from array import array
    import sys
    values=array('h')
    for i in range(RATE*DURATION):
        t=i/RATE
        amp=.7 if burst[0]<=t<burst[1] else .0005
        values.append(round(amp*32767*math.sin(2*math.pi*frequency*t)))
    if sys.byteorder!="little":values.byteswap()
    with wave.open(str(path),"wb") as f:
        f.setparams((1,2,RATE,len(values),"NONE","not compressed"));f.writeframes(values.tobytes())
def fixture_set(out):
    from PIL import Image,ImageDraw
    out.mkdir()
    a=out/"qa-v08-base.png";b=out/"qa-v08-dropped.png";bad=out/"qa-v08-bad.png";txt=out/"qa-v08-text.txt"
    for file,color in [(a,"#305a69"),(b,"#b65b37")]:
        im=Image.new("RGB",(512,288),color);d=ImageDraw.Draw(im)
        d.rectangle((30,20,210,125),fill="#e1bc67");d.ellipse((295,90,477,260),fill="#c1dcd5")
        im.save(file)
    bad.write_bytes(b"\x89PNG\r\n\x1a\nQA INVALID HEADER");txt.write_text("QA deliberately invalid media")
    low=out/"qa-bass-burst.wav";high=out/"qa-treble-burst.wav"
    pcm_fixture(low,85,(2,5));pcm_fixture(high,5100,(6,9))
    return dict(base=a,drop=b,bad=bad,txt=txt,low=low,high=high)
def tid(p,key):return p.get_by_test_id(key)
def snap(p):
    from storage_evidence import snapshot
    return snapshot(p)
def ready(p):
    expect(p.locator(".live-canvas-host")).to_have_attribute("data-render-ready","true",timeout=60000)
    c=tid(p,"live-canvas");expect(c).to_be_visible(timeout=60000)
    expect(c).to_have_attribute("data-renderer-mode","webgl2")
    return c
def verify_dist(dist,js,css):
    # Independent manifest (whole tree), not the filename hashes supplied by Vite.
    from browser_evidence import freeze_manifest
    h=freeze_manifest(dist);html=(dist/"index.html").read_text()
    j=re.findall(r'\bsrc=["\'](?:\./|/)?(assets/[^"\']+\.js)["\']',html)
    c=re.findall(r'\bhref=["\'](?:\./|/)?(assets/[^"\']+\.css)["\']',html)
    invariant(len(j)==len(c)==1 and h.get(j[0])==js.lower() and h.get(c[0])==css.lower(),"frozen index entry SHA mismatch",{"js":j,"css":c})
    return h
def read_png(raw):
    from PIL import Image
    with Image.open(io.BytesIO(raw)) as i:
        invariant(i.format=="PNG","expected actually decoded PNG",i.format)
        return i.convert("RGBA")
def equal_frame(a,b):
    import numpy as np
    aa=np.asarray(read_png(a),dtype=np.int16);bb=np.asarray(read_png(b),dtype=np.int16)
    invariant(aa.shape==bb.shape,"native raster changed dimensions",(aa.shape,bb.shape))
    d=np.abs(aa-bb)
    data={"size":[aa.shape[1],aa.shape[0]],"mae":float(d.mean()),"changedPixels":int(np.any(d>0,axis=2).sum())}
    invariant(data["changedPixels"]==0,"fixed native pixels must be identical",data)
    return data

class Driver:
    def __init__(self,p,ctx,origin,folder,files):
        self.p=p;self.ctx=ctx;self.origin=origin;self.folder=folder;self.files=files;self.checks=[]
        self.p.set_default_timeout(35000)
    def check(self,label,detail=None): self.checks.append({"check":label,"observed":detail})
    def capture(self,name):
        raw=None;c=ready(self.p);old=None
        for _ in range(30):
            data=c.evaluate("c=>c.toDataURL('image/png')")
            if data==old:
                raw=base64.b64decode(data.split(",",1)[1]);break
            old=data;self.p.wait_for_timeout(100)
        invariant(raw is not None,"paused native framebuffer did not stabilize")
        im=read_png(raw);invariant(im.width>100 and im.height>80 and max(y-x for x,y in im.convert("RGB").getextrema())>15,"flat native frame")
        (self.folder/(name+".png")).write_bytes(raw);return raw
    def screenshot(self,name):
        self.p.screenshot(path=str(self.folder/(name+".png")))
    def settled(self,predicate=lambda q:True,pid=None,timeout=40000):
        end=time.monotonic()+timeout/1000
        last=None
        while time.monotonic()<end:
            s=snap(self.p)
            if s["heads"]:
                try:
                    q=project_at(s,pid);last=q
                    if predicate(q) and "已保存" in tid(self.p,"save-status").inner_text():return q
                except (StopIteration,AssertionError):pass
            self.p.wait_for_timeout(120)
        raise AssertionError(("saved IDB state not reached",last and {"id":last["id"],"revision":last["revision"],"title":last["title"]}))
    def save(self,predicate=lambda q:True,pid=None):
        expect(tid(self.p,"save-project")).to_be_enabled(timeout=40000)
        tid(self.p,"save-project").click();return self.settled(predicate,pid)
    def create(self,audio=None,enter=True):
        p=self.p;p.goto(self.origin);expect(tid(p,"home")).to_be_visible()
        tid(p,"start-creation").click();expect(tid(p,"creation")).to_be_visible()
        tid(p,"image-upload").set_input_files(str(self.files["base"]))
        expect(p.locator(".material-photo")).to_have_attribute("alt",self.files["base"].name,timeout=30000)
        if audio:
            tid(p,"audio-upload").set_input_files(str(audio))
            expect(tid(p,"analysis-result")).to_contain_text("已完成",timeout=90000)
        tid(p,"project-title").fill("QA V08 ORIGINAL")
        if enter:return self.enter()
    def enter(self):
        tid(self.p,"enter-editor").click();expect(tid(self.p,"editor")).to_be_visible(timeout=45000);ready(self.p)
        return self.save()
    def seek(self,t):
        n=tid(self.p,"timeline-seek");n.fill(str(t));invariant(abs(float(n.input_value())-t)<.003,"seek did not reach requested time",(n.input_value(),t));self.p.wait_for_timeout(150)
    def reopen(self,pid):
        self.p.get_by_role("button",name="返回首页",exact=True).click()
        expect(tid(self.p,"home")).to_be_visible()
        tid(self.p,"open-"+pid).click();expect(tid(self.p,"editor")).to_be_visible(timeout=45000);ready(self.p)
        return self.save(pid=pid)
    def export_png(self,name):
        p=self.p;tid(p,"export-open").click();expect(tid(p,"export-dialog")).to_be_visible()
        tid(p,"export-format-png").click()
        with p.expect_download(timeout=90000) as e:tid(p,"download-artwork").click()
        dest=self.folder/(name+".png");e.value.save_as(str(dest));expect(tid(p,"export-success")).to_be_visible(timeout=90000)
        p.get_by_role("button",name="关闭导出",exact=True).click()
        raw=dest.read_bytes();invariant(read_png(raw).size==(1920,1080),"native PNG export dimensions")
        return raw
    def assert_same(self,before):
        q=self.save(pid=before["id"]);invariant(q==before,"authored project or revision changed",{"before":before["revision"],"after":q["revision"]})
    def focus_visible(self,loc):
        data=loc.evaluate("""e=>{let s=getComputedStyle(e),r=e.getBoundingClientRect();return {active:document.activeElement===e,visible:e.matches(':focus-visible'),outline:s.outlineStyle,outlineWidth:parseFloat(s.outlineWidth),outlineColor:s.outlineColor,shadow:s.boxShadow,rect:{x:r.x,y:r.y,w:r.width,h:r.height}}}""")
        invariant(data["active"] and data["visible"] and ((data["outline"]!="none" and data["outlineWidth"]>=1) or data["shadow"]!="none"),"keyboard visible-focus indication",data)
        return data
    def guide(self):
        p=self.p;trigger=tid(p,"studio-guide-open");trigger.focus();p.keyboard.press("Enter")
        dlg=tid(p,"studio-guide");expect(dlg).to_be_visible()
        invariant(dlg.evaluate("d=>d instanceof HTMLDialogElement&&d.open&&d.matches(':modal')&&document.activeElement===d.querySelector('h2')"),"guide not native modal with heading focus")
        tab_records=[]
        for _ in range(12):
            p.keyboard.press("Tab")
            f=p.evaluate("()=>{let e=document.activeElement,s=getComputedStyle(e),d=document.querySelector('[data-testid=studio-guide]');return {tag:e.tagName,inside:d.contains(e),visible:e.matches(':focus-visible'),outline:s.outlineStyle,outlineWidth:parseFloat(s.outlineWidth),shadow:s.boxShadow}}")
            # Chromium may transiently move focus to browser chrome (body) at
            # the native dialog boundary; never permit an underlying app target.
            invariant(f["inside"] or f["tag"]=="BODY","modal focus escaped into workspace",f)
            if f["inside"]:
                invariant(f["visible"] and (f["outline"]!="none" and f["outlineWidth"]>=1 or f["shadow"]!="none"),"guide keyboard focus invisible",f)
            tab_records.append(f)
        p.keyboard.press("Shift+Tab");invariant(dlg.evaluate("d=>d.contains(document.activeElement)||document.activeElement===document.body"),"reverse-tab escaped modal")
        tid(p,"guide-keys").click();expect(dlg).to_contain_text("输入名称")
        p.keyboard.press("Escape");expect(dlg).not_to_be_visible()
        invariant(trigger.evaluate("e=>document.activeElement===e"),"Escape failed focus return")
        self.check("real native guide, keyboard trap and Escape focus return",tab_records)
    def keyboard(self):
        p=self.p;q=self.create();pid=q["id"];self.guide()
        # Trigger data isn't authored. Reach actual skip controls by keyboard
        # from a known preceding control, then press Enter to focus the canvas.
        stage=tid(p,"stage-overlay");skip=p.get_by_role("button",name="跳到画布",exact=True)
        # Programmatic focus is used only as starting point; tab is real.
        skip.focus();p.keyboard.press("Tab");other=p.get_by_role("button",name="跳到时间轴",exact=True)
        self.focus_visible(other);p.keyboard.press("Shift+Tab");self.focus_visible(skip)
        p.keyboard.press("Enter");self.focus_visible(stage);self.screenshot("keyboard-stage-focus")
        tid(p,"add-text").click();q=self.save(lambda x:len(x["layers"])==len(q["layers"])+1)
        target=next(l["id"] for l in q["layers"] if l["kind"]=="text");layer=tid(p,"layer-"+target)
        # Focus save and other non-target toolbar controls, not the layer.
        for key in ["save-project","assistant-open","studio-guide-open","timeline-seek"]:
            tid(p,key).focus();p.keyboard.press("Delete");expect(layer).to_be_visible()
        self.assert_same(q)
        layer.click();tid(p,"studio-guide-open").click()
        expect(tid(p,"studio-guide")).to_be_visible();p.keyboard.press("Delete");p.keyboard.press("Escape")
        expect(layer).to_be_visible();self.assert_same(q)
        title=p.get_by_role("textbox",name="作品名称",exact=True)
        title.click();p.keyboard.press("Control+A");p.keyboard.type("Native undo");p.keyboard.press("Control+Z")
        # Chromium owns text-field undo; do not commit layer undo.
        invariant(title.input_value()!="Native undo","native input undo did not operate")
        p.keyboard.press("Control+A");p.keyboard.type(q["title"]);p.keyboard.press("Tab");self.assert_same(q)
        layer.click();p.keyboard.down("Delete");p.keyboard.down("Delete");p.keyboard.up("Delete")
        expect(layer).not_to_be_visible()
        focus=lambda: p.evaluate("()=>({tag:document.activeElement?.tagName,testId:document.activeElement?.getAttribute('data-testid'),label:document.activeElement?.getAttribute('aria-label'),inWorkspace:!!document.activeElement?.closest('.mc-studio')})")
        before_save_focus=focus()
        after=self.save(lambda x:target not in layer_ids(x))
        after_save_focus=focus()
        invariant(layer_ids(after)==layer_ids(q)-{target} and after["revision"]==q["revision"]+1,"held delete removed another layer or created multiple authored commits")
        p.keyboard.press("Control+Z");p.wait_for_timeout(200)
        post_save_ctrlz=layer.is_visible()
        self.check("normal save-click focus and subsequent Ctrl+Z observation",{"beforeSave":before_save_focus,"afterSave":after_save_focus,"ctrlZApplied":post_save_ctrlz})
        if post_save_ctrlz:
            # Restore deleted state for the explicit stage-focus check.
            stage.focus();p.keyboard.press("Control+Shift+Z");expect(layer).not_to_be_visible()
            self.settled(lambda x:target not in layer_ids(x),pid)
        stage.focus();p.keyboard.press("Control+Z");expect(layer).to_be_visible()
        restored=self.save(lambda x:target in layer_ids(x));invariant(layer_ids(restored)==layer_ids(q),"Ctrl+Z didn't restore")
        stage.focus();p.keyboard.press("Control+Shift+Z");expect(layer).not_to_be_visible()
        stage.focus();p.keyboard.press("Control+Z");expect(layer).to_be_visible();self.settled(lambda x:target in layer_ids(x))
        # Actual keydown with active Chromium IME composition in title field;
        # inspect browser events only (not application state).
        session=self.ctx.new_cdp_session(p)
        try:
            p.evaluate("""()=>{window.__qaComposition=[];for(let k of ['compositionstart','compositionupdate','compositionend','keydown'])document.addEventListener(k,e=>window.__qaComposition.push({type:e.type,key:e.key,composing:e.isComposing,trusted:e.isTrusted}),true)}""")
            title.click();p.keyboard.press("Control+A")
            session.send("Input.imeSetComposition",{"text":"测试","selectionStart":2,"selectionEnd":2})
            p.keyboard.press("Delete");events=p.evaluate("window.__qaComposition")
            invariant(any(e["type"]=="compositionstart" and e["trusted"] for e in events),"no real browser IME composition",events)
            # Native IME command may end composition before Delete; record the
            # actual event rather than claiming physical IME coverage.
            expect(layer).to_be_visible()
            session.send("Input.imeSetComposition",{"text":"","selectionStart":0,"selectionEnd":0})
            title.fill(q["title"]);title.press("Tab")
            self.check("CDP real browser composition events; field cannot delete selected layer",events)
            # Synthetic composing key event tests only the browser event route
            # for non-field scope; it supplements, not replaces actual IME.
            layer.focus()
            layer.dispatch_event("keydown",{"key":"Delete","isComposing":True,"bubbles":True,"cancelable":True})
            expect(layer).to_be_visible()
            self.check("composition flag on selected layer (synthetic event contract only)")
        finally:session.detach()
        title.focus();p.keyboard.press("Space");expect(tid(p,"play-pause")).to_have_attribute("aria-label","播放")
        title.fill(q["title"]);title.press("Tab")
        stage.focus();p.keyboard.down("Space");p.keyboard.down("Space");p.keyboard.up("Space");expect(tid(p,"play-pause")).to_have_attribute("aria-label","暂停")
        p.wait_for_timeout(450);invariant(float(tid(p,"timeline-seek").input_value())>0,"Space didn't start actual transport")
        p.keyboard.press("Space");expect(tid(p,"play-pause")).to_have_attribute("aria-label","播放")
        # Non-title field retains uncommitted text and selection when Ctrl+S
        # routes to the pending-input message; Tab then commits the actual edit.
        layer.click();field=tid(p,"text-content");expect(field).to_be_visible()
        field.fill("Uncommitted lyric text QA");field.press("Home");field.press("Shift+End")
        sel0=field.evaluate("e=>[e.selectionStart,e.selectionEnd]")
        p.keyboard.press("Control+S")
        expect(tid(p,"edit-notice")).to_contain_text("先完成当前字段")
        non_title_preserved=field.input_value()=="Uncommitted lyric text QA" and field.evaluate("e=>[e.selectionStart,e.selectionEnd]")==sel0
        self.check("non-title Ctrl+S draft and selection preserved",{"actual":field.input_value(),"selectionBefore":sel0,"selectionAfter":field.evaluate("e=>[e.selectionStart,e.selectionEnd]"),"preserved":non_title_preserved})
        if not non_title_preserved:field.fill("Uncommitted lyric text QA")
        field.press("Tab");self.settled(lambda x:any(l.get("text")=="Uncommitted lyric text QA" for l in x["layers"]),pid)
        # Ctrl+S outside field: prove manual announcement and IDB stored title.
        announcement=p.locator(".studio-feedback [role=status]").first
        previous_message=announcement.inner_text()
        title.fill("Enter commits QA");title.press("Enter")
        self.settled(lambda x:x["title"]=="Enter commits QA",pid)
        title.fill("Keyboard saved QA");p.keyboard.press("Control+S")
        expect(tid(p,"edit-notice")).to_contain_text("先完成当前字段")
        pending_preserved=title.input_value()=="Keyboard saved QA"
        self.check("field-pending Ctrl+S draft retained",{"expected":"Keyboard saved QA","actual":title.input_value(),"preserved":pending_preserved})
        if not pending_preserved:title.fill("Keyboard saved QA")
        title.press("Tab");stage.focus();p.keyboard.press("Control+S")
        saved=self.settled(lambda x:x["title"]=="Keyboard saved QA",pid)
        expect(announcement).to_have_text("工程已保存，修订 "+str(saved["revision"]))
        invariant(announcement.inner_text()!=previous_message,"manual save announcement stale")
        self.check("keyboard save CAS, undo/redo, Space, scoped Delete",{"revision":saved["revision"],"layerCount":len(saved["layers"])})
        invariant(post_save_ctrlz and pending_preserved and non_title_preserved,"keyboard UX regressions: normal save focus / Ctrl+Z or pending Ctrl+S field draft",{"before":before_save_focus,"after":after_save_focus,"ctrlZ":post_save_ctrlz,"fieldDraftPreserved":pending_preserved,"nonTitleDraftPreserved":non_title_preserved})
    def fullscreen_safe(self):
        p=self.p;self.create();self.seek(2.5);q=self.save()
        tid(p,"art-preview").click();a=self.capture("native-before-safe")
        # turn pure view off (safe area is purposely hidden by pure view)
        tid(p,"art-preview").click()
        export1=self.export_png("actual-export-before-safe")
        before=self.capture("native-before-overlay")
        tid(p,"safe-area-toggle").click();overlay=tid(p,"safe-area-overlay");expect(overlay).to_be_visible()
        invariant(overlay.locator("rect").first.get_attribute("x")=="5" and overlay.locator("rect").first.get_attribute("width")=="90","actual safe inset not 5%")
        geom=overlay.bounding_box();canvas=ready(p).bounding_box()
        invariant(geom and canvas and max(abs(geom[k]-canvas[k]) for k in geom)<=2,"safe overlay not same artwork geometry",(geom,canvas))
        self.screenshot("safe-overlay-actual")
        after=self.capture("native-after-overlay")
        native=equal_frame(before,after);exp=equal_frame(export1,self.export_png("actual-export-after-safe"))
        self.assert_same(q)
        tid(p,"art-preview").click();expect(overlay).not_to_be_visible();tid(p,"art-preview").click();expect(overlay).to_be_visible()
        self.check("visible 5% reference overlay does not alter native PNG, export PNG or project revision",{"native":native,"export":exp,"canvas":canvas,"overlay":geom})
        button=tid(p,"fullscreen-toggle")
        capability=p.evaluate("()=>({enabled:document.fullscreenEnabled,api:typeof document.querySelector('.stage-panel').requestFullscreen})")
        button.click()
        if not capability["enabled"] or capability["api"]!="function":
            expect(tid(p,"edit-notice")).to_contain_text("全屏")
            raise Unverified("Fullscreen not supported by this browser; UI honestly reported unavailable: "+str(capability))
        try:p.wait_for_function("document.fullscreenElement===document.querySelector('.stage-panel')",timeout=6000)
        except Exception:
            expect(tid(p,"edit-notice")).to_contain_text("全屏")
            raise Unverified("Browser Fullscreen API rejected request; app visibly reported failure")
        expect(overlay).not_to_be_visible();expect(tid(p,"stage-overlay")).not_to_be_visible();self.screenshot("actual-fullscreen")
        p.keyboard.press("Escape")
        try:p.wait_for_function("document.fullscreenElement===null",timeout=3500)
        except Exception:
            # Headless may not handle browser-reserved Escape. Exercise actual
            # exit user button, but do not assert Escape was physically tested.
            button.click();p.wait_for_function("document.fullscreenElement===null")
            self.check("native fullscreen entered/exited via UI; headless Escape did not exit")
            self.assert_same(q);raise Unverified("Native fullscreen success and UI exit proven, Escape browser-reserved path unverified")
        expect(overlay).to_be_visible()
        invariant(button.evaluate("e=>document.activeElement===e"),"fullscreen exit focus not restored")
        self.assert_same(q);self.check("document.fullscreenElement actual stage; Escape restores overlay and focus",capability)
    def layout_probe(self,w,h,label):
        p=self.p;actual=p.evaluate("""()=>({viewport:[innerWidth,innerHeight],doc:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],stage:(()=>{let r=document.querySelector('.stage-panel').getBoundingClientRect();return {w:r.width,h:r.height}})(),dpr:devicePixelRatio,sticky:getComputedStyle(document.querySelector('.stage-panel')).position})""")
        invariant(actual["doc"][0]<=actual["viewport"][0]+1,"page horizontal overflow",actual)
        if actual["viewport"][0]>760:
            minimum=min(actual["viewport"][0]-390,max(270,min(420,actual["viewport"][0]*.42)))
            invariant(actual["stage"]["w"]>=minimum-8,"central stage squeezed",actual)
        else:
            invariant(actual["stage"]["h"]>=260,"mobile artwork too short",actual)
        if actual["viewport"][0]<=760 and actual["viewport"][1]<620:invariant(actual["sticky"]!="sticky","short screen sticky stage blocks controls",actual)
        # Real controls scrolled into view must be hit-testable at their center,
        # not merely have CSS visibility behind a sticky panel.
        for key in ["play-pause","loop-range-open","fullscreen-toggle","export-open"]:
            loc=tid(p,key);loc.scroll_into_view_if_needed()
            hit=loc.evaluate("e=>{let r=e.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {w:r.width,h:r.height,reachable:e.contains(t)}}")
            invariant(hit["w"]>0 and hit["h"]>0 and hit["reachable"],"visible functional control occluded",(key,actual,hit))
        self.screenshot(label);self.check(label,actual)
    def layout(self):
        p=self.p;q=self.create()
        # Actual drag each panel splitter to limit at large desktop, then resize.
        p.set_viewport_size({"width":1366,"height":768})
        for key,dx in [("resize-library",600),("resize-inspector",-600)]:
            box=tid(p,key).bounding_box();x=box["x"]+box["width"]/2;y=box["y"]+box["height"]/2
            p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+dx,y,steps=12);p.mouse.up()
        for w,h in VIEWPORTS:
            p.set_viewport_size({"width":w,"height":h});p.wait_for_timeout(260);self.layout_probe(w,h,f"viewport-{w}x{h}")
        # Mobile short landscape: actual guide/modal and loop controls reachable.
        tid(p,"studio-guide-open").click();expect(tid(p,"studio-guide")).to_be_visible();p.keyboard.press("Escape")
        tid(p,"loop-range-open").click();expect(tid(p,"loop-range-dialog")).to_be_visible();p.keyboard.press("Escape")
        self.assert_same(q)
    def mobile_touch(self):
        p=self.p;q=self.create()
        for w,h in [(390,844),(320,568),(667,375),(390,460)]:
            p.set_viewport_size({"width":w,"height":h});p.wait_for_timeout(260)
            self.layout_probe(w,h,f"touch-{w}x{h}")
            # Actual touchscreen tap in emulation, not physical phone/keyboard.
            tools=p.get_by_role("button",name="图层与特效",exact=True);tools.tap()
            expect(tools).to_have_attribute("aria-pressed","true")
            props=p.get_by_role("button",name="参数调整",exact=True);props.tap()
            expect(props).to_have_attribute("aria-pressed","true")
            tid(p,"loop-range-open").tap();expect(tid(p,"loop-range-dialog")).to_be_visible()
            p.get_by_role("button",name="关闭循环区间",exact=True).tap()
            expect(tid(p,"loop-range-dialog")).not_to_be_visible()
            self.screenshot(f"touch-controls-{w}x{h}")
        self.assert_same(q)
    def desktop_zoom(self,worker):
        p=self.p;q=self.create()
        # Native browser-tab zoom (Chrome extension test harness, isolated
        # profile), not CSS transform, device scale emulation or pinch zoom.
        old=p.evaluate("()=>({w:innerWidth,h:innerHeight,dpr:devicePixelRatio})")
        observed=worker.evaluate("""async url=>{const tabs=await chrome.tabs.query({});const tab=tabs.find(t=>t.url===url);if(!tab)throw Error('QA local tab unavailable');await chrome.tabs.setZoom(tab.id,2);return await chrome.tabs.getZoom(tab.id)}""",p.url)
        invariant(observed==2,"native desktop tab zoom failed",observed)
        p.wait_for_timeout(500)
        new=p.evaluate("()=>({w:innerWidth,h:innerHeight,dpr:devicePixelRatio})")
        invariant(abs(new["dpr"]/old["dpr"]-2)<.05 and abs(new["w"]*2-old["w"])<=4,"actual native page zoom metrics",{"before":old,"after":new})
        self.layout_probe(new["w"],new["h"],"native-200-percent")
        self.check("actual chrome.tabs.getZoom==2",{"before":old,"after":new,"tabZoom":observed})
        worker.evaluate("""async url=>{const t=(await chrome.tabs.query({})).find(t=>t.url===url);await chrome.tabs.setZoom(t.id,1)}""",p.url)
        self.assert_same(q)
    def drop(self):
        p=self.p;q=self.create();pid=q["id"];surface=tid(p,"stage-drop-surface")
        session=self.ctx.new_cdp_session(p)
        p.evaluate("""()=>{window.__qaDropEvents=[];for(let type of ['dragenter','dragover','drop','dragleave'])document.addEventListener(type,e=>queueMicrotask(()=>window.__qaDropEvents.push({type:e.type,trusted:e.isTrusted,target:e.target?.closest('[data-testid=stage-drop-surface]')!==null,types:Array.from(e.dataTransfer?.types??[]),dropEffect:e.dataTransfer?.dropEffect,prevented:e.defaultPrevented})),true)}""")
        def drop(files=(),items=()):
            surface.scroll_into_view_if_needed();r=surface.bounding_box();x=r["x"]+r["width"]/2;y=r["y"]+r["height"]/2
            args={"x":x,"y":y,"data":{"items":list(items),"files":[str(f.resolve()) for f in files],"dragOperationsMask":1}}
            p.evaluate("window.__qaDropEvents=[]")
            for typ in ["dragEnter","dragOver","drop"]:session.send("Input.dispatchDragEvent",{"type":typ,**args})
            p.wait_for_timeout(150)
            self.check("native CDP drag dispatch observation",p.evaluate("window.__qaDropEvents"))
        try:
            drop([self.files["drop"]])
            expect(p.get_by_role("button",name="选择图层 "+self.files["drop"].name,exact=True)).to_be_visible(timeout=30000)
            added=self.save(lambda x:len(x["layers"])==len(q["layers"])+1,pid)
            from storage_evidence import validate_blobs
            evidence=validate_blobs(snap(p),[self.files["base"],self.files["drop"]])
            invariant(added["revision"]==q["revision"]+1,"drop did not make exactly one authored edit")
            self.capture("native-valid-drop");self.check("CDP local real files, image decoded and committed once",evidence)
            for nm,files,items,pattern in [
                ("bad-header",[self.files["bad"]],[],None),("unsupported-file",[self.files["txt"]],[],None),
                ("multiple",[self.files["drop"],self.files["base"]],[],"一次"),("url",[],[{"mimeType":"text/uri-list","data":"https://qa.invalid/not-local.png"}],"本地")]:
                drop(files,items);notice=tid(p,"edit-notice");expect(notice).to_be_visible()
                if pattern:expect(notice).to_contain_text(pattern)
                self.screenshot("drop-reject-"+nm);self.check("drop rejected "+nm,notice.inner_text());self.assert_same(added)
                # Dismiss so the next rejection is not a stale notice.
                notice.get_by_role("button",name=re.compile("关闭|忽略|隐藏")).click()
            tid(p,"stage-overlay").focus();p.keyboard.press("Control+Z");self.settled(lambda x:layer_ids(x)==layer_ids(q),pid)
        finally:session.detach()
    def audio_story(self,kind,burst):
        p=self.p;story=p.locator(".audio-story");expect(story).to_be_visible();points=curve_points(story.locator("polyline").get_attribute("points"))
        inset=[v for t,v in points if burst[0]+.25<t<burst[1]-.25]
        outside=[v for t,v in points if t<burst[0]-.7 or t>burst[1]+.7]
        invariant(inset and outside and max(inset)>.55 and max(inset)>max(outside)+.3,"displayed energy curve does not match actual PCM burst",{"in":inset,"out":outside})
        candidates=story.locator(".candidate-list > span").all_inner_texts()
        invariant(candidates,"no actual high-energy candidate")
        parsed=[]
        for s in candidates:
            m=re.search(r"(\d+:\d\d(?:\.\d+)?)\s*–\s*(\d+:\d\d(?:\.\d+)?)",s)
            invariant(m is not None,"bad candidate label",s)
            a,b=tparse(m[1]),tparse(m[2]);invariant(0<=a<b<=DURATION and b>burst[0] and a<burst[1],"candidate not within/overlapping actual high-energy interval",(s,burst))
            parsed.append([a,b])
        expect(story).to_contain_text("并非歌曲副歌识别")
        cards=story.locator(".palette-recommend");invariant(cards.count()>0,"no palette recommendations")
        colors=cards.locator(".swatch-set code").all_inner_texts()
        invariant(colors and all(re.fullmatch(r"#[0-9A-Fa-f]{6}",x) for x in colors),"missing real palette hex",colors)
        # Check each displayed swatch against the adjacent hex label, not merely existence.
        sw=cards.locator(".swatch-set span").evaluate_all("""els=>els.map(e=>({hex:e.querySelector('code')?.textContent,rgb:getComputedStyle(e.querySelector('i')).backgroundColor}))""")
        for s in sw:
            nums=[int(s["hex"][i:i+2],16) for i in (1,3,5)]
            invariant(s["rgb"]=="rgb("+", ".join(map(str,nums))+")","swatch color mismatch",s)
        self.screenshot("audio-story-"+kind)
        self.check("PCM "+kind+" curve, candidate bounds and actual color swatches",{"peakIn":max(inset),"peakOut":max(outside),"candidates":parsed,"swatches":sw})
        return colors
    def loop_case(self,audio):
        p=self.p
        if audio:
            self.create(self.files["low"],enter=False);low=self.audio_story("bass",(2,5))
            # Real second file upload (distinct high-frequency and later energy).
            tid(p,"audio-upload").set_input_files(str(self.files["high"]));expect(tid(p,"analysis-result")).to_contain_text("已完成",timeout=90000)
            high=self.audio_story("treble",(6,9));invariant(low!=high,"different band content gave identical palette sets")
            q=self.enter()
        else:q=self.create()
        old=loop_of(q);pid=q["id"]
        if audio:
            # Observe genuine native Web Audio source start, not app internals.
            # The wrapper delegates the original function unchanged.
            p.evaluate("""()=>{const proto=AudioBufferSourceNode.prototype,orig=proto.start;window.__qaNativeAudio=[];proto.start=function(...args){const result=orig.apply(this,args);window.__qaNativeAudio.push({loop:this.loop,start:this.loopStart,end:this.loopEnd,offset:args[1]??0,duration:this.buffer?.duration,sampleRate:this.buffer?.sampleRate,contextState:this.context.state,clock:this.context.currentTime});return result}}""")
        def open_loop():
            tid(p,"loop-range-open").click();expect(tid(p,"loop-range-dialog")).to_be_visible()
        def draft(a,b,enabled=True):
            tid(p,"loop-start").fill(a);tid(p,"loop-end").fill(b);tid(p,"loop-enabled").set_checked(enabled)
        for a,b in [("4","2"),("","4"),("2","2.0005"),("2","2.03")] if audio else [("4","2"),("","4"),("2","2.0005")]:
            open_loop();draft(a,b);expect(tid(p,"loop-apply")).to_be_disabled()
            text=p.locator(".loop-validation").inner_text();invariant(text and "区间有效" not in text,"invalid loop missing explanation",text)
            p.keyboard.press("Escape");self.assert_same(q)
        open_loop();draft("2","4");expect(tid(p,"loop-apply")).to_be_enabled();tid(p,"loop-apply").click()
        valid={"start":2,"end":4,"enabled":True};changed=self.save(lambda x:loop_of(x)==valid,pid)
        invariant(changed["revision"]==q["revision"]+1,"paired loop edit not one transaction")
        tid(p,"undo").click();self.settled(lambda x:loop_of(x)==old,pid)
        tid(p,"redo").click();self.settled(lambda x:loop_of(x)==valid,pid)
        self.seek(.4);tid(p,"play-pause").click();expect(tid(p,"play-pause")).to_have_attribute("aria-label","暂停")
        # Strict C3: the first actual UI sample after the playing label must
        # already be in the authored loop. No grace period or discarded sample.
        starting=time.monotonic()
        first=float(tid(p,"timeline-seek").input_value())
        transition_ms=round((time.monotonic()-starting)*1000,2)
        self.check("actual first sample at playing label",{"first":first,"readLatencyMs":transition_ms})
        invariant(1.95<=first<=4.05,"stale out-of-loop first playhead sample",first)
        samples=[first];began=time.monotonic()
        while time.monotonic()-began<6.5:
            samples.append(float(tid(p,"timeline-seek").input_value()));p.wait_for_timeout(100)
        tid(p,"play-pause").click();expect(tid(p,"play-pause")).to_have_attribute("aria-label","播放")
        invariant(len(samples)>12 and all(1.95<=v<=4.05 for v in samples) and wraps(samples)>=2 and max(samples)-min(samples)>1.1,
                  "actual real-time loop did not cycle 2–4 s twice",samples)
        frozen_time=float(tid(p,"timeline-seek").input_value());p.wait_for_timeout(300)
        invariant(abs(float(tid(p,"timeline-seek").input_value())-frozen_time)<.02,"pause did not freeze playhead")
        self.save();reopened=self.reopen(pid);invariant(loop_of(reopened)==valid,"reopen lost loop")
        open_loop();invariant(tid(p,"loop-start").input_value()=="2" and tid(p,"loop-end").input_value()=="4","reopened actual dialog values");p.keyboard.press("Escape")
        native=p.evaluate("window.__qaNativeAudio") if audio else []
        if audio:
            started=[x for x in native if x["loop"] and abs(x["start"]-2)<.001 and abs(x["end"]-4)<.001]
            invariant(started and any(abs(x["offset"]-2)<.05 and abs(x["duration"]-DURATION)<.01 and x["contextState"]=="running" for x in started),"native AudioBufferSourceNode not started with real loop and decoded buffer",native)
        self.check("real audio-clock loop" if audio else "real silent scene clock loop",{"samplesSeconds":samples,"wraps":wraps(samples),"reopenedLoop":loop_of(reopened),"nativeAudioStarts":native,"physicalAudioTimingVerified":False})
    def storage(self):
        p=self.p;q=self.create();pid=q["id"];title=p.get_by_role("textbox",name="作品名称",exact=True)
        other=self.ctx.new_page()
        try:
            other.goto(self.origin);tid(other,"open-"+pid).click();ready(other)
            title.fill("winner QA edit");title.press("Tab");winner=self.save(lambda x:x["title"]=="winner QA edit")
            otitle=other.get_by_role("textbox",name="作品名称",exact=True);otitle.fill("conflicted unsaved QA edit");otitle.press("Tab")
            expect(tid(other,"storage-error")).to_contain_text("已保存版本已变化",timeout=35000)
            expect(tid(other,"save-as-copy")).to_be_visible();expect(otitle).to_have_value("conflicted unsaved QA edit")
            invariant(project_at(snap(other),pid)==winner,"stale save overwrote persisted winner")
            other.screenshot(path=str(self.folder/"real-save-conflict.png"))
            tid(other,"save-as-copy").click()
            expect(tid(other,"save-status")).to_contain_text("已保存",timeout=35000)
            s=snap(other);invariant(len(s["heads"])==2,"copy missing")
            copyid=next(h["id"] for h in s["heads"] if h["id"]!=pid)
            invariant("conflicted unsaved QA edit" in project_at(s,copyid)["title"] and project_at(s,pid)==winner,"conflict copy failed")
            self.check("actual second-tab CAS conflict and user save-as-copy",{"winner":pid,"copy":copyid})
        finally:other.close()
        # Real storage transaction failure (explicit QA fault, no direct writes
        # to project records). Verify read-only snapshot before/after.
        old=snap(p)
        p.evaluate("""()=>{const orig=IDBObjectStore.prototype.put;window.__qaFaults=0;window.__qaRestore=()=>IDBObjectStore.prototype.put=orig;IDBObjectStore.prototype.put=function(...args){if(this.name==='revisions'){window.__qaFaults++;throw new DOMException('QA bounded quota failure','QuotaExceededError')}return orig.apply(this,args)}}""")
        try:
            title.fill("retryable QA edit");title.press("Tab");expect(tid(p,"storage-error")).to_be_visible(timeout=35000)
            expect(tid(p,"storage-error").get_by_role("button",name="重试保存")).to_be_visible()
            invariant(p.evaluate("window.__qaFaults")>=1 and snap(p)==old,"actual IDB atomic fault did not preserve records")
            expect(title).to_have_value("retryable QA edit");self.screenshot("save-quota-error")
        finally:p.evaluate("()=>{window.__qaRestore();return true}")
        tid(p,"storage-error").get_by_role("button",name="重试保存").click()
        saved=self.settled(lambda x:x["title"]=="retryable QA edit",pid)
        # Fault actual browser download operation, without modifying app state.
        p.evaluate("""()=>{const orig=HTMLAnchorElement.prototype.click;window.__qaDownloadFaults=0;window.__qaRestoreDownload=()=>HTMLAnchorElement.prototype.click=orig;HTMLAnchorElement.prototype.click=function(...args){if(this.download){window.__qaDownloadFaults++;throw Error('QA isolated browser download failure')}return orig.apply(this,args)}}""")
        try:
            tid(p,"download-project").click();n=tid(p,"portable-notice");expect(n).to_be_visible(timeout=45000)
            expect(n.get_by_role("button",name="重新下载")).to_be_visible();expect(tid(p,"storage-error")).not_to_be_visible()
            expect(tid(p,"save-status")).to_contain_text("已保存")
            invariant(p.evaluate("window.__qaDownloadFaults")==1 and project_at(snap(p),pid)==saved,"portable error changed authored storage")
            self.screenshot("portable-download-error")
        finally:p.evaluate("()=>{window.__qaRestoreDownload();return true}")
        with p.expect_download(timeout=45000) as e:tid(p,"portable-notice").get_by_role("button",name="重新下载").click()
        bundle=self.folder/"actual-retry.muse";e.value.save_as(str(bundle))
        invariant(bundle.stat().st_size>100,"portable retry missing actual bytes")
        # Malformed open error must not be mislabeled as save/download and must
        # retain last valid current project. Use real file input.
        # A local portable-extension file with bad content, not a chooser filter mismatch.
        malformed=self.folder/"malformed.muse";malformed.write_bytes(b"MUSE QA deliberately invalid package")
        tid(p,"project-file-input").set_input_files(str(malformed))
        expect(tid(p,"open-notice")).to_be_visible(timeout=45000);expect(tid(p,"storage-error")).not_to_be_visible()
        expect(tid(p,"editor")).to_be_visible();expect(title).to_have_value(saved["title"])
        invariant(project_at(snap(p),pid)==saved,"malformed open changed persisted data")
        self.screenshot("malformed-portable-open")
        self.check("actual quota failure retry; portable download retry; malformed import kept authored project",{"portableSha256":sha(bundle.read_bytes()),"revision":saved["revision"]})
    def context_loss(self):
        p=self.p;self.create();self.seek(2.4);q=self.save();before=self.capture("before-context-loss")
        ok=ready(p).evaluate("c=>{const g=c.getContext('webgl2'),ext=g&&g.getExtension('WEBGL_lose_context');if(!ext)return false;ext.loseContext();return true}")
        if not ok:raise Unverified("WEBGL_lose_context extension unavailable")
        expect(p.locator(".live-canvas-status")).to_contain_text("图形上下文已丢失",timeout=20000)
        expect(tid(p,"export-open")).to_be_disabled();expect(tid(p,"storage-error")).not_to_be_visible();self.screenshot("actual-context-loss")
        p.get_by_role("button",name="重新加载图形",exact=True).click();ready(p);expect(tid(p,"export-open")).to_be_enabled()
        expect(p.locator(".stage-error").filter(has_text="图形上下文已丢失")).to_have_count(0)
        d=equal_frame(before,self.capture("after-context-rebuild"));self.assert_same(q);self.export_png("actual-recovered-png")
        self.check("actual WebGL lost context and same authored data/native frame after user recovery",d)

class QuietServer(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

def run(args):
    global expect
    from playwright.sync_api import sync_playwright,expect
    dist=args.dist.resolve();out=args.output.resolve()
    invariant(dist!=out and dist not in out.parents,"evidence cannot be inside frozen dist")
    invariant(not out.exists() or not any(out.iterdir()),"need fresh evidence folder")
    frozen=verify_dist(dist,args.expect_js,args.expect_css)
    out.mkdir(parents=True,exist_ok=True);files=fixture_set(out/"fixtures")
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(QuietServer,directory=str(dist)))
    threading.Thread(target=server.serve_forever,daemon=True).start();origin=f"http://127.0.0.1:{server.server_port}"
    selected=args.only or CASES
    results={"status":"RUNNING","frozenDistSHA256":frozen,"selected":selected,"planned":CASES,"fixtureSHA256":{k:sha(v.read_bytes()) for k,v in files.items()},
             "scope":"Real UI in isolated Chromium; software WebGL; emulated layout; no physical device, WCAG, OS IME, audio hardware or physical GPU claim","cases":[]}
    def flush(): (out/"summary.json").write_text(json.dumps(results,ensure_ascii=False,indent=2)+"\n")
    flush()
    def context_options():
        return dict(viewport={"width":1366,"height":768},device_scale_factor=1,locale="zh-CN",reduced_motion="no-preference",accept_downloads=True,service_workers="block")
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=CHROME_ARGS)
            results["browserVersion"]=browser.version
            try:
                for name in selected:
                    folder=out/name;folder.mkdir();rec={"case":name,"status":"RUNNING"};results["cases"].append(rec);flush()
                    external=[];errors=[];ctx=None;d=None
                    start=time.monotonic()
                    try:
                        worker=None;zoom_error=None
                        if name=="desktop-zoom-200":
                            # Chromium extension background worker solely drives
                            # native tabs.setZoom on the one private QA origin.
                            # Persistent profile is freshly created, not user data.
                            ext=folder/"zoom-extension";ext.mkdir()
                            (ext/"manifest.json").write_text(json.dumps({"manifest_version":3,"name":"QA isolated native zoom","version":"1.0","permissions":["tabs"],"background":{"service_worker":"worker.js"}}))
                            (ext/"worker.js").write_text("chrome.runtime.onInstalled.addListener(()=>{});")
                            opts=context_options();opts.pop("service_workers")
                            try:
                                ctx=pw.chromium.launch_persistent_context(str(folder/"qa-browser-profile"),executable_path=args.chromium,headless=True,
                                    args=CHROME_ARGS+["--disable-extensions-except="+str(ext),"--load-extension="+str(ext)],ignore_default_args=["--disable-extensions"],**opts)
                                worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker",timeout=7000)
                            except Exception as e:
                                zoom_error="Native tab zoom extension unsupported by browser: "+str(e)
                                if ctx:ctx.close()
                                opts=context_options();opts.update(viewport={"width":683,"height":384},device_scale_factor=2)
                                ctx=browser.new_context(**opts)
                        else:
                            opts=context_options()
                            if name=="mobile-touch-low-height":opts.update(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
                            ctx=browser.new_context(**opts)
                        def gate(route):
                            req=route.request;u=urlparse(req.url)
                            if u.scheme in ("data","blob","about","chrome-extension"):return route.continue_()
                            if f"{u.scheme}://{u.netloc}"==origin and req.method in ("GET","HEAD"):return route.continue_()
                            external.append(req.url);return route.abort("blockedbyclient")
                        ctx.route("**/*",gate)
                        page=ctx.pages[0] if ctx.pages else ctx.new_page()
                        page.on("pageerror",lambda e:errors.append(str(e)))
                        page.on("console",lambda m:errors.append(m.text) if m.type=="error" else None)
                        d=Driver(page,ctx,origin,folder,files)
                        if name=="keyboard-guide":d.keyboard()
                        elif name=="native-fullscreen-safe-area":d.fullscreen_safe()
                        elif name=="layout-responsiveness":d.layout()
                        elif name=="desktop-zoom-200":
                            if zoom_error:
                                original=d.create()
                                d.layout_probe(683,384,"supplemental-200pct-equivalent")
                                metrics=page.evaluate("()=>({w:innerWidth,h:innerHeight,dpr:devicePixelRatio,physicalZoomVerified:false})")
                                invariant(metrics["w"]==683 and metrics["h"]==384 and metrics["dpr"]==2,"supplemental emulated metrics",metrics)
                                d.assert_same(original);d.check("200% CSS viewport/DPR approximation only",metrics)
                                raise Unverified(zoom_error+"; supplemental CSS viewport/DPR emulation passed, not real desktop zoom")
                            d.desktop_zoom(worker)
                        elif name=="mobile-touch-low-height":d.mobile_touch()
                        elif name=="local-drop":d.drop()
                        elif name=="audio-story-loop":d.loop_case(True)
                        elif name=="silent-loop":d.loop_case(False)
                        elif name=="storage-notices":d.storage()
                        elif name=="context-loss":d.context_loss()
                        invariant(not external,"unexpected outbound network",external)
                        invariant(not errors,"unexpected browser errors",errors)
                        rec["status"]="PASS"
                    except Unverified as e:
                        rec.update(status="UNVERIFIED",reason=str(e))
                        if external or errors:rec.update(status="FAIL",reason="Capability unavailable with unexpected page/network errors")
                    except Exception as e:
                        rec.update(status="FAIL",error=repr(e),traceback=traceback.format_exc())
                        if d:
                            try:d.screenshot("failure")
                            except Exception:pass
                    finally:
                        rec.update(checks=d.checks if d else [],errors=errors,blockedExternalRequests=external,elapsedSeconds=round(time.monotonic()-start,2))
                        if ctx:ctx.close()
                        flush()
            finally:browser.close()
    finally:
        server.shutdown();server.server_close()
        observed=verify_dist(dist,args.expect_js,args.expect_css)
        results["distUnchanged"]=observed==frozen
        statuses={c["status"] for c in results["cases"]}
        results["status"]="PASS" if results["distUnchanged"] and len(selected)==len(CASES) and len(results["cases"])==len(CASES) and statuses=={"PASS"} else ("FAIL" if "FAIL" in statuses or not results["distUnchanged"] else "INCOMPLETE")
        flush()
    return 0 if results["status"]=="PASS" else 1 if results["status"]=="FAIL" else 2

def self_test():
    # Pure math and parser sanity, no browser, GPU, media generation or deps.
    assert tparse("0:02.5")==2.5 and tparse("1:03")==63
    assert curve_points("0,100 500,5 1000,100")==[(0,0),(5,1),(10,0)]
    assert wraps([2.05,3.9,2.1,3.8,2.04])==2
    s={"heads":[{"id":"p","revision":2}],"revisions":[{"id":"p","revision":1,"project":{"revision":1}},{"id":"p","revision":2,"project":{"revision":2}}]}
    assert project_at(s)=={"revision":2}
    print("SELF_TEST_PASS; NO BROWSER OR GPU EXECUTED")
def main():
    p=argparse.ArgumentParser(description=__doc__)
    m=p.add_mutually_exclusive_group(required=True)
    m.add_argument("--plan-only",action="store_true");m.add_argument("--self-test",action="store_true");m.add_argument("--execute",action="store_true")
    p.add_argument("--dist",type=Path);p.add_argument("--output",type=Path);p.add_argument("--chromium");p.add_argument("--expect-js");p.add_argument("--expect-css")
    p.add_argument("--only",action="append",choices=CASES)
    a=p.parse_args()
    if a.plan_only:print(json.dumps({"status":"PLAN_ONLY_NOT_EXECUTED","cases":CASES,"viewports":VIEWPORTS},ensure_ascii=False,indent=2));return 0
    if a.self_test:self_test();return 0
    if not (a.dist and a.output and a.chromium and all(re.fullmatch(r"[0-9a-fA-F]{64}",x or "") for x in [a.expect_js,a.expect_css])):
        p.error("--execute requires --dist --output --chromium --expect-js --expect-css")
    return run(a)
if __name__=="__main__":raise SystemExit(main())
