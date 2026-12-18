#!/usr/bin/env python3
"""Independent v0.2 product QA — actual production dist + user entry.

Runs after root freezes candidate. No model setter / fixture bypass. Uploads
actual QA-generated files, native UI controls, screenshots and downloads.
Use --only comma-separated cases for isolated reruns. Normal screenshot and
CDP timestamps are actual Chromium frames but not physical-device certification.
"""
from __future__ import annotations
import argparse
import base64
import functools
import http.server
import json
import re
import shutil
import tempfile
import threading
import traceback
import struct
import subprocess
import zlib
import wave
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright, expect

from browser_evidence import Capture, capture_canvas, compare, freeze_manifest


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

p=argparse.ArgumentParser()
p.add_argument("--dist",required=True,type=Path)
p.add_argument("--fixtures",required=True,type=Path)
p.add_argument("--output",required=True,type=Path)
p.add_argument("--chromium",default="/tmp/chromium")
p.add_argument("--only",default="")
p.add_argument("--capture-frames",action="store_true",help="Actual CDP comfort sequence; run isolated from other browser load")
p.add_argument("--native-buffer",action="store_true",help="For later editor regressions with selection overlay: read actual canvas framebuffer, not CSS composite; UI screenshots still separately captured")
a=p.parse_args()
a.dist=a.dist.resolve();a.fixtures=a.fixtures.resolve();a.output=a.output.resolve()
a.output.mkdir(parents=True,exist_ok=True)
oracle=json.loads((a.fixtures/"oracle.json").read_text())
results={"scope":"v0.2 actual user-entry stage QA / regression", "nativeBufferSampling":a.native_buffer, "distManifest":freeze_manifest(a.dist),"checks":[],"failures":[]}

def good(case,detail=None):
    results["checks"].append({"name":case,"passed":True,"detail":detail})

def image_delta(folder,p1,p2):
    return compare(folder/p1,folder/p2)

def test_path(root,case):
    return case+"/"+Path(root).name

def wait_render(page):
    expect(page.locator(".live-canvas-host")).to_have_attribute("data-render-ready","true",timeout=45000)
    expect(page.get_by_test_id("live-canvas")).to_be_visible()
    page.wait_for_timeout(100)

def set_seek(page,time):
    slider=page.get_by_test_id("timeline-seek")
    slider.fill(format(time,'g'));page.wait_for_timeout(120)
    actual=float(slider.input_value())
    assert abs(actual-time)<=.02,(actual,time)
    return actual

def snap(page,folder,name):
    if a.native_buffer:
        loc=page.get_by_test_id("live-canvas")
        raw=loc.evaluate("c=>({png:c.toDataURL('image/png'),width:c.width,height:c.height})")
        assert raw["png"].startswith("data:image/png;base64,")
        data=base64.b64decode(raw["png"].split(",",1)[1]);(folder/name).write_bytes(data)
        return {"file":name,"actualNativeBuffer":[raw["width"],raw["height"]]}
    return capture_canvas(page,'[data-testid="live-canvas"]',folder/name)

def start_example(page,base):
    page.goto(base)
    expect(page.get_by_test_id("home")).to_be_visible(timeout=15000)
    wait_render(page)
    page.get_by_test_id("start-example").click()
    expect(page.get_by_test_id("editor")).to_be_visible(timeout=45000)
    wait_render(page)

def start_create(page,base):
    page.goto(base);page.get_by_test_id("start-creation").click()
    expect(page.get_by_test_id("creation")).to_be_visible()

def actual_upload_audio(page,file):
    page.get_by_test_id("audio-upload").set_input_files(str(a.fixtures/file))
    expect(page.get_by_test_id("analysis-result")).to_be_visible(timeout=30000)
    expect(page.get_by_test_id("analysis-result")).to_contain_text("已完成",timeout=30000)
    stats=page.locator(".analysis-stats")
    expect(stats).to_be_visible()
    return stats.inner_text()

def upload_fixture_image(page):
    page.get_by_test_id("image-upload").set_input_files(str(a.fixtures/"orientation-alpha.png"))
    expect(page.locator(".material-photo")).to_be_visible(timeout=15000)
    expect(page.locator(".material-drop").filter(has=page.locator(".material-photo"))).to_contain_text("640 × 360")
    actual=page.locator(".material-photo").evaluate("(im)=>({w:im.naturalWidth,h:im.naturalHeight})")
    assert actual=={"w":640,"h":360}
    return actual

def actual_enter(page):
    page.get_by_test_id("enter-editor").click()
    expect(page.get_by_test_id("editor")).to_be_visible(timeout=30000)
    wait_render(page)

def download(page,folder,kind,timeout=180000,seconds=None):
    page.get_by_test_id("export-open").click()
    expect(page.get_by_test_id("export-dialog")).to_be_visible()
    page.get_by_test_id("export-format-"+kind).click()
    if kind=="gif" and seconds is not None:
        page.get_by_test_id("gif-duration").fill(str(seconds))
    with page.expect_download(timeout=timeout) as entry:
        page.get_by_test_id("download-artwork").click()
    d=entry.value;out=folder/("actual."+kind)
    d.save_as(str(out))
    expect(page.get_by_test_id("export-success")).to_be_visible(timeout=timeout)
    dialog=page.get_by_test_id("export-dialog")
    size=dialog.locator(".export-info").inner_text();notice="\n".join(dialog.locator(".export-note").all_inner_texts())
    page.get_by_role("button",name="关闭导出",exact=True).click()
    return out,{"bytes":out.stat().st_size,"uiSpecs":size,"notice":notice,"suggestedFilename":d.suggested_filename}

def png_fidelity(path):
    with Image.open(path) as im:
        im.verify()
    with Image.open(path) as im:
        assert im.format=="PNG" and im.size==(1920,1080),im.size
        x=im.convert('RGBA');w,h=x.size
        coords=[(12,12),(w-13,12),(12,h-13),(w-13,h-13)]
        observed=[x.getpixel(p) for p in coords]
        truth=[(240,60,50,255),(30,210,80,255),(35,95,230,255),(255,215,0,255)]
        # The QA fixture is exactly 16:9 and the product should contain it
        # without crop. Color management and sampling tolerated modestly.
        maxdelta=max(abs(v-t) for a0,b0 in zip(observed,truth) for v,t in zip(a0,b0))
        assert maxdelta<=22,{"observed":observed,"truth":truth,"maxdelta":maxdelta}
        return {"size":im.size,"corners":observed,"reference":truth,"maxCornerChannelDelta":maxdelta}

def inspect_gif(path,expected_seconds=2,expected_frames=20):
    with Image.open(path) as im:
        assert im.format=="GIF" and im.size==(480,270), (im.format,im.size)
        frames=im.n_frames;counts=[];hashes=set();loop=im.info.get("loop")
        import hashlib
        for i in range(frames):
            im.seek(i);im.load();counts.append(im.info.get("duration",0));hashes.add(hashlib.sha256(im.convert("RGBA").tobytes()).hexdigest())
        duration=sum(counts)/1000
        assert frames==expected_frames and len(hashes)>=max(2,expected_frames//2) and abs(duration-expected_seconds)<=.12 and loop==0,(frames,len(hashes),duration,loop)
        return {"dimensions":im.size,"frames":frames,"distinctFrames":len(hashes),"durationSec":duration,"loop":loop}

def add_effect(page,e):
    page.get_by_test_id("effects-tab").click()
    page.get_by_test_id("add-"+e).click()
    sel=page.locator(".layer-select[aria-pressed=true]")
    expect(sel).to_be_visible()
    testid=sel.get_attribute("data-testid")
    assert testid and testid.startswith("layer-")
    return testid.removeprefix("layer-")

def check_aspect(page,ratio):
    b=page.get_by_test_id("live-canvas").bounding_box()
    assert b and b["height"]>0 and abs(b["width"]/b["height"]-ratio)<.025,b
    return b

def case_whale(page,ctx,base,folder):
    page.goto(base)
    expect(page.get_by_test_id("home")).to_be_visible()
    wait_render(page)
    page.screenshot(path=str(folder/"home-1366.png"))
    snap(page,folder,"homeA.png");page.wait_for_timeout(500);snap(page,folder,"homeB.png")
    delta=image_delta(folder,"homeA.png","homeB.png")
    assert not delta["exact"] and delta["changedPixelFraction"]>.003,delta
    good("whale-home actual live pixels",delta)
    # Concept previews other than deep-sea cannot have active "try" placeholder.
    for id in ('afterglow-highway','bloom-within','shattered-orbit','digital-echo','vinyl-memories','luminous-reef','starry-reverie','two-moons'):
        assert page.get_by_test_id("template-"+id).count()==0
    good("only implemented template active; others marked concept")
    page.get_by_test_id("start-example").click()
    expect(page.get_by_test_id("editor")).to_be_visible(timeout=45000);wait_render(page)
    page.screenshot(path=str(folder/"editor-1366.png"))
    set_seek(page,1.7);snap(page,folder,"t1.png")
    set_seek(page,4.3);snap(page,folder,"t2.png")
    set_seek(page,1.7);snap(page,folder,"t1-revisit.png")
    d1=image_delta(folder,"t1.png","t2.png");d2=image_delta(folder,"t1.png","t1-revisit.png")
    assert not d1["exact"] and d1["changedPixelFraction"]>.005,d1
    assert d2["MAEByte"]<.05,d2
    good("whale independent fixed-time A/B/A actual frames",{"movement":d1,"determinism":d2})
    # Three separate meaningful whale scene parameters, at fixed time.
    for key in ("bodyFlex","tailStroke","finSway"):
        loc=page.get_by_test_id("param-"+key);expect(loc).to_be_visible()
        original=loc.input_value()
        loc.fill("0");page.wait_for_timeout(150);snap(page,folder,key+"-min.png")
        loc.fill("1");page.wait_for_timeout(150);snap(page,folder,key+"-max.png")
        diff=image_delta(folder,key+"-min.png",key+"-max.png")
        assert diff["MAEByte"]>.005 and diff["changedPixelFraction"]>.001,(key,diff)
        loc.fill(original);page.wait_for_timeout(100)
        good("whale control actual pixels "+key,diff)
    page.get_by_test_id("reduce-motion").check();page.wait_for_timeout(150)
    expect(page.get_by_test_id("reduce-motion")).to_be_checked();snap(page,folder,"reduced.png")
    page.get_by_test_id("reduce-motion").uncheck();page.wait_for_timeout(150);snap(page,folder,"normal.png")
    d=image_delta(folder,"reduced.png","normal.png")
    good("motion control actual user path",d)
    r=page.get_by_test_id("canvas-ratio");r.select_option("2");wait_render(page)
    b=check_aspect(page,9/16);page.screenshot(path=str(folder/"portrait.png"))
    r.select_option("0");wait_render(page);good("whale portrait/back actual responsive canvas",b)
    # Capture normal dynamic playback during an actual play/seek operation.
    if a.capture_frames:
        with Capture(ctx,page,folder/"comfort-whale") as capture:
            page.get_by_test_id("play-pause").click();page.wait_for_timeout(1400)
            page.get_by_test_id("play-pause").click();page.wait_for_timeout(600)
        good("comfort actual CDP delivery captured (analysis separate)",{"frames":len(capture.frames)})

def case_upload(page,ctx,base,folder):
    start_create(page,base)
    img=upload_fixture_image(page);good("actual upload PNG orientation fixture metadata",img)
    for row in oracle["audio"]:
        expected=row.get("expectedBpm")
        if expected not in (60,90,120,150):continue
        text=actual_upload_audio(page,row["file"])
        m=re.search(r"(\d+)\s*BPM",text);assert m,text
        assert abs(int(m.group(1))-expected)/expected<=.03,(expected,text)
        good("actual browser WAV BPM "+row["file"],text)
    text=actual_upload_audio(page,"silence.wav");assert "不确定" in text and "可信度 0%" in text,text
    good("silence actual UI truthful uncertainty",text)
    for band,freq,pos in [("low",65,0),("mid",800,1),("high",6000,2)]:
        text=actual_upload_audio(page,f"tone-{band}-{freq}hz.wav")
        m=re.search(r"(\d+)\s*/\s*(\d+)\s*/\s*(\d+)%",text);assert m,text
        balance=list(map(int,m.groups()));assert balance[pos]>=80,(band,balance)
        good("real browser frequency "+band,balance)
    # Safe, small QA-authored synthetic static images exercise the actual
    # bounded header preflight and decoder, not a gigantic allocation.
    original = a.fixtures/"orientation-alpha.png"
    jpeg = folder/"orientation.jpg"; swapped = folder/"orientation-exif.jpg"
    webp = folder/"orientation.webp"; animated = folder/"animated.webp"
    with Image.open(original) as im:
        im.convert("RGB").save(jpeg,quality=96)
        exif=im.getexif();exif[274]=6
        im.convert("RGB").save(swapped,quality=96,exif=exif)
        im.save(webp,lossless=True)
        f0=im.convert("RGBA"); f1=f0.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        f0.save(animated,save_all=True,append_images=[f1],duration=200,loop=0)
    for f,w,h in [(jpeg,640,360),(swapped,360,640),(webp,640,360)]:
        page.get_by_test_id("image-upload").set_input_files(str(f))
        preview=page.locator(".material-photo")
        expect(preview).to_have_attribute("alt",f.name,timeout=15000)
        expect(page.locator(".material-drop").filter(has=preview)).to_contain_text(f"{w} × {h}")
        assert preview.evaluate("im=>[im.naturalWidth,im.naturalHeight]")==[w,h]
        good("actual static image decode "+f.name,{"width":w,"height":h})

    # Deliberate malformed dimension declaration; payload unchanged and
    # small. The header gate must reject without attempting huge decoding.
    huge_header=folder/"oversized-header.png"
    b=bytearray(original.read_bytes());b[16:20]=struct.pack(">I",9000)
    b[29:33]=struct.pack(">I",zlib.crc32(b[12:29])&0xffffffff)
    huge_header.write_bytes(b)
    for f,reason in [(huge_header,"图片尺寸超过本地处理上限"),(animated,"请选择静态 WebP")]:
        page.get_by_test_id("image-upload").set_input_files(str(f))
        expect(page.get_by_role("alert").first).to_contain_text(reason,timeout=15000)
        expect(page.locator(".material-photo")).to_have_attribute("alt",webp.name)
        good("actual image header rejection, previous asset retained "+f.name,page.get_by_role("alert").first.inner_text())
    upload_fixture_image(page)

    # Transcode known procedural waveform locally. Codec availability is an
    # environment precondition, not evidence by itself; decode via user input.
    if shutil.which("ffmpeg"):
        for suffix,codec in [("mp3","libmp3lame"),("ogg","libvorbis")]:
            path=folder/("qa-rhythm-120."+suffix)
            enc=subprocess.run(["ffmpeg","-loglevel","error","-y","-i",str(a.fixtures/"rhythm-120bpm.wav"),"-c:a",codec,str(path)],capture_output=True,text=True)
            if enc.returncode:
                results["checks"].append({"name":"compressed codec "+suffix,"passed":None,"detail":"fixture encoder unavailable: "+enc.stderr})
                continue
            value=actual_upload_audio(page,path)
            m=re.search(r"(\d+)\s*BPM",value)
            assert m and abs(int(m.group(1))-120)/120<=.03,value
            expect(page.locator(".material-drop").filter(has=page.get_by_test_id("audio-upload"))).to_contain_text(path.name)
            good("actual browser compressed audio decode "+suffix,value)
    else:
        results["checks"].append({"name":"compressed audio fixtures","passed":None,"detail":"ffmpeg unavailable"})

    page.get_by_test_id("image-upload").set_input_files(str(a.fixtures/"fake-image.png"))
    expect(page.get_by_role("alert").first).to_be_visible(timeout=15000)
    good("fake image rejected",page.get_by_role("alert").first.inner_text())
    upload_fixture_image(page)
    page.get_by_test_id("audio-upload").set_input_files(str(a.fixtures/"corrupt-audio.wav"))
    expect(page.get_by_role("alert").first).to_be_visible(timeout=15000)
    good("damaged audio rejected",page.get_by_role("alert").first.inner_text())
    # Rapid actual native file selections, last artifact must win.
    for f in ("rhythm-60bpm.wav","rhythm-150bpm.wav","rhythm-90bpm.wav"):
        page.get_by_test_id("audio-upload").set_input_files(str(a.fixtures/f))
    expect(page.get_by_test_id("analysis-result")).to_contain_text("90 BPM",timeout=30000)
    expect(page.locator(".material-drop").filter(has=page.get_by_test_id("audio-upload"))).to_contain_text("rhythm-90bpm.wav")
    good("rapid actual audio upload latest result")
    # Known energy fixture combined with original image for editable runtime.
    actual_upload_audio(page,"energy-step.wav");actual_enter(page)
    page.screenshot(path=str(folder/"image-editor.png"))
    set_seek(page,1)
    out,detail=download(page,folder,"png")
    detail.update(png_fidelity(out));good("actual PNG export orientation/dimensions",detail)
    out2,detail2=download(page,folder,"jpg")
    with Image.open(out2) as im:
        im.load();assert im.format=="JPEG" and im.size==(1920,1080)
        detail2.update(actualFormat=im.format,dimensions=im.size)
    good("actual JPG export decode",detail2)

def case_skip_analysis(page,ctx,base,folder):
    start_create(page,base)
    # Longer valid local fixture leaves a real worker cancellation window,
    # while staying modest (15 MiB) and within the normal advertised duration.
    source=a.fixtures/"rhythm-120bpm.wav";duration_test=folder/"long-160-sec.wav"
    with wave.open(str(source),"rb") as r:
        params=r.getparams();buf=r.readframes(r.getnframes())
    with wave.open(str(duration_test),"wb") as w:
        w.setparams(params)
        for _ in range(5):w.writeframesraw(buf)
    page.get_by_test_id("audio-upload").set_input_files(str(duration_test))
    skip=page.get_by_test_id("skip-analysis")
    try:
        expect(skip).to_be_visible(timeout=15000)
        skip.click(timeout=1000)
    except Exception:
        # Some faster clients may finish before a click. Do not manufacture
        # cancellation after completion or label an unobserved action passed.
        if page.get_by_test_id("analysis-result").count() and "已完成" in page.get_by_test_id("analysis-result").inner_text():
            results["checks"].append({"name":"skip active worker through real UI","passed":None,"detail":"fixture analysis finished before action, not verified"})
            return
        raise
    expect(page.get_by_test_id("analysis-result")).to_contain_text("已跳过")
    page.wait_for_timeout(1000)
    expect(page.get_by_test_id("analysis-result")).to_contain_text("已跳过")
    expect(page.get_by_test_id("analysis-result")).to_contain_text("不会伪造音乐特征")
    assert page.locator(".analysis-stats").count()==0
    good("actual analysis worker canceled; no late features overwrite")
    # Keep skipped music and enter editor normally: its playback must remain
    # functional. This is logical time, not physical audio output timing.
    actual_enter(page);btn=page.get_by_test_id("play-pause");btn.click()
    page.wait_for_timeout(450)
    expect(btn).to_have_attribute("aria-label","暂停")
    t=float(page.get_by_test_id("timeline-seek").input_value());assert t>.1,t
    btn.click();expect(btn).to_have_attribute("aria-label","播放")
    good("skipped real music retained, actual play/pause time",{"timeline":t})
    page.screenshot(path=str(folder/"after-skip-editor.png"))

def case_effects(page,ctx,base,folder):
    start_create(page,base);upload_fixture_image(page);actual_upload_audio(page,"energy-step.wav");actual_enter(page)
    set_seek(page,1.0);snap(page,folder,"base.png")
    # Add rain, test intermediate live values while holding native pointer.
    rain_id=add_effect(page,"rain");page.wait_for_timeout(150);snap(page,folder,"rain-default.png")
    assert not image_delta(folder,"base.png","rain-default.png")["exact"]
    strength=page.get_by_test_id("param-strength");strength.scroll_into_view_if_needed();b=strength.bounding_box()
    assert b
    cy=b["y"]+b["height"]/2
    # Native pointer-down, move while held without releasing; tests repeated
    # immutable preview revisions at fixed paused time.
    page.mouse.move(b["x"]+b["width"]*.2,cy);page.mouse.down();page.wait_for_timeout(170)
    snap(page,folder,"drag-low.png")
    page.mouse.move(b["x"]+b["width"]*.8,cy,steps=8);page.wait_for_timeout(170);snap(page,folder,"drag-high.png")
    page.mouse.move(b["x"]+b["width"]*.4,cy,steps=8);page.wait_for_timeout(170);snap(page,folder,"drag-mid.png")
    page.mouse.up();page.wait_for_timeout(150);snap(page,folder,"drag-commit.png")
    dh=image_delta(folder,"drag-low.png","drag-high.png");dm=image_delta(folder,"drag-high.png","drag-mid.png");dc=image_delta(folder,"drag-mid.png","drag-commit.png")
    assert dh["MAEByte"]>.005 and dm["MAEByte"]>.005 and dc["MAEByte"]<.05,(dh,dm,dc)
    good("native held slider multiple actual preview pixel revisions + commit",{"lowToHigh":dh,"highToMid":dm,"midToCommit":dc})
    page.get_by_test_id("undo").click();page.wait_for_timeout(150);snap(page,folder,"rain-undone.png")
    assert image_delta(folder,"rain-default.png","rain-undone.png")["MAEByte"]<.08
    page.get_by_test_id("redo").click();page.wait_for_timeout(120)
    good("undo restores prior actual rain scene then redo")
    # Add two more independent layers with visible actual effect differences.
    ids=[rain_id]
    for name in ("fireflies","dynamic-light"):
        snap(page,folder,name+"-before.png");lid=add_effect(page,name);ids.append(lid);page.wait_for_timeout(150);snap(page,folder,name+"-after.png")
        d=image_delta(folder,name+"-before.png",name+"-after.png")
        assert d["MAEByte"]>.003 and not d["exact"],(name,d)
        good(name+" actual added layer changes pixel",d)
    assert page.locator(".studio-layer-row").count()==4
    # Independently exercise exposed numerical parameters on each effect at one
    # frozen logical time. This prevents an "added color overlay" from passing
    # if the actual parameter panel has no binding.
    for name,lid in zip(("rain","fireflies","dynamic-light"),ids):
        page.get_by_test_id("layer-"+lid).click()
        node=page.get_by_test_id("param-strength")
        original=node.input_value()
        node.fill("0");page.wait_for_timeout(130);snap(page,folder,name+"-strength0.png")
        node.fill("1");page.wait_for_timeout(130);snap(page,folder,name+"-strength1.png")
        dd=image_delta(folder,name+"-strength0.png",name+"-strength1.png")
        assert dd["MAEByte"]>.003 and not dd["exact"],(name,dd)
        node.fill(original);page.wait_for_timeout(100)
        good(name+" actual independent strength min/max",dd)
        if name!="dynamic-light":
            density=page.get_by_test_id("param-density");original_d=density.input_value()
            density.fill("0");page.wait_for_timeout(130);snap(page,folder,name+"-density0.png")
            density.fill("1");page.wait_for_timeout(130);snap(page,folder,name+"-density1.png")
            dd=image_delta(folder,name+"-density0.png",name+"-density1.png")
            assert dd["MAEByte"]>.003 and not dd["exact"],(name,dd)
            density.fill(original_d);page.wait_for_timeout(100)
            good(name+" actual particle-density min/max",dd)
    snap(page,folder,"all-effects.png")
    for e,lid in zip(("rain","fireflies","dynamic-light"),ids):
        toggle=page.get_by_test_id("visibility-"+lid)
        toggle.click();page.wait_for_timeout(120);snap(page,folder,e+"-hide.png")
        d=image_delta(folder,"all-effects.png",e+"-hide.png")
        assert not d["exact"],(e,d)
        toggle.click();page.wait_for_timeout(120);snap(page,folder,e+"-show.png")
        assert image_delta(folder,"all-effects.png",e+"-show.png")["MAEByte"]<.05
        good(e+" actual layer visibility independent",d)
    page.screenshot(path=str(folder/"three-effects.png"))
    # Actual transport and energy-driven picture: fixed timeline state verified
    # by native time range and Play/Pause control. No audio hardware claims.
    btn=page.get_by_test_id("play-pause");btn.click();page.wait_for_timeout(550)
    expect(btn).to_have_attribute("aria-label","暂停")
    during=float(page.get_by_test_id("timeline-seek").input_value());assert during>1.15,during
    btn.click();expect(btn).to_have_attribute("aria-label","播放")
    pauseA=float(page.get_by_test_id("timeline-seek").input_value());page.wait_for_timeout(400)
    pauseB=float(page.get_by_test_id("timeline-seek").input_value());assert abs(pauseA-pauseB)<.03,(pauseA,pauseB)
    good("actual audio clock seek/play/pause",{"playing":during,"paused":pauseB})
    loop=page.get_by_test_id("loop");loop.click();expect(loop).to_have_attribute("aria-pressed","true");loop.click();expect(loop).to_have_attribute("aria-pressed","false")
    good("loop toggle actual supported full interval")
    if a.capture_frames:
        set_seek(page,1.65)
        with Capture(ctx,page,folder/"comfort-effect-step") as capture:
            btn.click();page.wait_for_timeout(3300);btn.click();page.wait_for_timeout(400)
        good("comfort actual energy-step CDP delivery capture (analysis separate)",{"frames":len(capture.frames)})
    # Cancel one actual export, no false download and then genuine short GIF.
    page.get_by_test_id("export-open").click();page.get_by_test_id("export-format-gif").click()
    page.get_by_test_id("gif-duration").fill("6")
    downloads=[]
    page.on("download",lambda d:downloads.append(d.suggested_filename))
    page.get_by_test_id("download-artwork").click()
    expect(page.get_by_test_id("cancel-export")).to_be_visible(timeout=20000)
    page.get_by_test_id("cancel-export").click()
    expect(page.get_by_role("dialog").get_by_role("alert")).to_contain_text("已取消",timeout=45000)
    assert not downloads,downloads
    good("actual GIF export canceled without download")
    page.get_by_role("button",name="关闭导出",exact=True).click()
    path,detail=download(page,folder,"gif",seconds=2)
    good("actual animated GIF true decode",dict(detail,**inspect_gif(path)))

def case_mobile(page,ctx,base,folder):
    page.goto(base);expect(page.get_by_test_id("home")).to_be_visible();wait_render(page)
    page.screenshot(path=str(folder/"mobile-home.png"),full_page=True)
    assert page.evaluate("document.documentElement.scrollWidth")<=390+1
    page.get_by_test_id("start-creation").tap();expect(page.get_by_test_id("creation")).to_be_visible()
    actual_enter(page)
    b=page.get_by_test_id("live-canvas").bounding_box()
    assert b and b["width"]>100,b
    seekbox=page.get_by_test_id("timeline-seek").bounding_box()
    assert seekbox and 0<=seekbox["y"]<844 and seekbox["y"]+seekbox["height"]<=844,seekbox
    assert page.evaluate("document.documentElement.scrollWidth")<=390+1
    page.screenshot(path=str(folder/"mobile-editor.png"),full_page=True)
    good("390px emulated entry, actual render and no page horizontal overflow",{"canvas":b,"timeline":seekbox,"note":"not physical device"})
    # Actual touch navigation and one editing action; C2 adds mobile pane tabs.
    if page.get_by_role("button",name="图层与特效").count():
        page.get_by_role("button",name="图层与特效").tap()
    # CSS screenshot bounds may be subpixel/sticky and screenshots may
    # differ one pixel in height after scroll. Preserve both user-visible
    # screenshots AND read-only native framebuffer PNG (not a render call,
    # a fixture, or mutation) to compare like-for-like actual scene pixels.
    def stage_state(name):
        loc=page.get_by_test_id("live-canvas")
        snap(page,folder,name+"-css.png")
        box=loc.bounding_box()
        assert box and box["y"]>=-1 and box["y"]+box["height"]<=844+1,box
        native=loc.evaluate("c=>({w:c.width,h:c.height,png:c.toDataURL('image/png')})")
        assert native["png"].startswith("data:image/png;base64,") and native["w"]>0 and native["h"]>0
        (folder/(name+"-buffer.png")).write_bytes(base64.b64decode(native["png"].split(",",1)[1]))
        return {"cssBox":box,"drawingBuffer":[native["w"],native["h"]]}
    before=stage_state("mobile-before-effect")
    page.get_by_test_id("effects-tab").tap();page.get_by_test_id("add-rain").tap();page.wait_for_timeout(160)
    if page.get_by_role("button",name="参数调整").count():
        page.get_by_role("button",name="参数调整").tap()
    expect(page.get_by_test_id("param-strength")).to_be_visible()
    page.get_by_test_id("param-strength").fill("0.9");page.wait_for_timeout(130)
    after=stage_state("mobile-after-effect")
    assert before["drawingBuffer"]==after["drawingBuffer"],(before,after)
    d=image_delta(folder,"mobile-before-effect-buffer.png","mobile-after-effect-buffer.png")
    assert not d["exact"] and d["MAEByte"]>.003,d
    assert page.evaluate("document.documentElement.scrollWidth")<=391
    good("mobile touch add effect and parameter visible actual pixel change",
         {"actualFramebuffer":d,"before":before,"after":after})
    page.screenshot(path=str(folder/"mobile-effect-controls.png"))

def case_root(page,ctx,base,folder):
    root=base.removesuffix("demo-subpath/")
    page.goto(root);expect(page.get_by_test_id("home")).to_be_visible();wait_render(page)
    assert page.evaluate("Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)")
    page.screenshot(path=str(folder/"root-home.png"))
    good("static root actual live scene/assets",{"viewport":[1366,768]})

def case_context_loss(page,ctx,base,folder):
    start_create(page,base);actual_enter(page)
    set_seek(page,2);snap(page,folder,"before-loss.png")
    available=page.get_by_test_id("live-canvas").evaluate("""c=>{const gl=c.getContext('webgl2');const ext=gl&&gl.getExtension('WEBGL_lose_context');if(!ext)return false;ext.loseContext();return true}""")
    if not available:
        results["checks"].append({"name":"WebGL context-loss simulation","passed":None,"detail":"extension unavailable, UNVERIFIED in this environment"})
        return
    expect(page.locator(".live-canvas-status")).to_contain_text("图形上下文已丢失",timeout=15000)
    expect(page.get_by_test_id("export-open")).to_be_disabled()
    page.screenshot(path=str(folder/"lost-context.png"))
    page.get_by_role("button",name="重新加载图形",exact=True).click();wait_render(page)
    expect(page.get_by_test_id("export-open")).to_be_enabled()
    snap(page,folder,"after-retry.png");d=image_delta(folder,"before-loss.png","after-retry.png")
    stale=page.locator(".stage-error").filter(has_text="图形上下文已丢失")
    expect(stale).to_have_count(0,timeout=3000)
    assert d["MAEByte"]<.08,d
    good("simulated actual WebGL context loss + user retry same frame recovery",d)
    path,detail=download(page,folder,"png")
    with Image.open(path) as im:
        im.load();assert im.format=="PNG" and im.size==(1920,1080)
        detail["size"]=im.size
        extrema=im.convert("RGB").getextrema()
        assert all(maximum-minimum>=20 for minimum,maximum in extrema),extrema
        detail["channelExtrema"]=extrema
    good("actual PNG export after recovered context",detail)

cases={"root":case_root,"whale":case_whale,"upload":case_upload,"skip-analysis":case_skip_analysis,"effects":case_effects,"mobile":case_mobile,"context-loss":case_context_loss}
chosen=[x for x in cases if not a.only or x in a.only.split(",")]
with tempfile.TemporaryDirectory(prefix="museqa-http-") as temp:
    serveRoot=Path(temp);shutil.copytree(a.dist,serveRoot,dirs_exist_ok=True);shutil.copytree(a.dist,serveRoot/"demo-subpath")
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=str(serveRoot)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    origin=f"http://127.0.0.1:{server.server_port}";base=origin+"/demo-subpath/"
    try:
      with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=a.chromium,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
        results["browser"]=browser.version
        for name in chosen:
            folder=a.output/name;folder.mkdir(exist_ok=True)
            vp={"width":390,"height":844} if name=="mobile" else {"width":1366,"height":768}
            ctx=browser.new_context(viewport=vp,is_mobile=name=="mobile",has_touch=name=="mobile",accept_downloads=True,device_scale_factor=1)
            page=ctx.new_page();errors=[];remote=[];failed=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.on("request",lambda r:remote.append(r.url) if not r.url.startswith((origin+"/","data:","blob:")) else None)
            page.on("requestfailed",lambda r:failed.append({"url":r.url,"failure":r.failure}))
            try:
                page.set_default_timeout(12000);cases[name](page,ctx,base,folder)
                assert not errors and not remote,(errors,remote)
                good(name+" actual subpath no external request/pageerror",{"failedRequests":failed})
                print("PASS case",name,flush=True)
            except Exception as e:
                detail={"name":name,"error":repr(e),"trace":traceback.format_exc(),"jsErrors":errors,"remoteRequests":remote,"failedRequests":failed}
                try:
                    page.screenshot(path=str(folder/"failure.png"),full_page=True)
                    (folder/"failure-dom.txt").write_text(page.locator("body").inner_text(),encoding="utf-8")
                except Exception:pass
                results["failures"].append(detail);print("FAIL case",name,repr(e),flush=True)
            finally:
                ctx.close()
                (a.output/"result.json").write_text(json.dumps(results,ensure_ascii=False,indent=2)+"\n")
        browser.close()
    finally:
        server.shutdown();server.server_close()
print("actual passed checks",sum(x.get("passed") is True for x in results["checks"]),"unverified",sum(x.get("passed") is None for x in results["checks"]),"case failures",len(results["failures"]),flush=True)
raise SystemExit(bool(results["failures"]))
