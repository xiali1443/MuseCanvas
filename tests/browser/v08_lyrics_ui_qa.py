#!/usr/bin/env python3
"""Independent frozen v0.8 LRC UI QA, no production methods/state injection.
Uses synthetic original local media, native WebGL framebuffer, IDB read-only
verification and actual downloaded PNG/GIF/portable project. --plan-only does
not start a browser or GPU; full run requires frozen exact artifact hashes.
"""
from __future__ import annotations
import argparse
import functools
import hashlib
import http.server
import json
import threading
import traceback
from pathlib import Path
from urllib.parse import urlparse
import numpy as np
from PIL import Image
import v07_export_ui_qa as shared
from storage_evidence import snapshot,validate_blobs

CASES=["real filename and manual ordinary text","LRC import SHA and first-cue blank","exact A/B/A and blank time","none/fade/slide and reduced motion","malformed, oversized, non-UTF8 reject with data preserved","replacement, removal and undo/redo","locked layer UI","saved reopen and real portable reimport","actual PNG and GIF lyric frames"]
def h(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def arr(im,size=None):return shared.array(im,size)
def delta(a,b):return np.abs(arr(a)-arr(b,a.size))
def close_pixels(a,b,tol=1.0):assert float(delta(a,b).mean())<=tol,("Frame mismatch",float(delta(a,b).mean()))
def ink(a,b):
    d=delta(a,b).max(axis=2);mask=d>25
    n=int(mask.sum());assert n>20,("No meaningfully changed text pixels",n)
    y=np.indices(mask.shape)[0]
    # Weighted vertical centroid is robust to fading over a static backdrop.
    return {"changedPixels":n,"energy":float(d.sum()),"centroidY":float((d*y).sum()/d.sum())}
def fixture_lyrics(folder):
    a=folder/"original-lines.lrc";a.write_bytes(("\ufeff[ti:原创测试]\r\n[ar:不作为自动歌手信息]\r\n"
        "[offset:+100]\r\n[00:01.00]WAVES WAVES\r\n[00:03][00:07.00]MOON [night]\r\n[00:05.00]\r\n").encode("utf-8"))
    b=folder/"replacement-lines.lrc";b.write_text("[00:01]SUNRISE\n[00:03]FOREST",encoding="utf-8")
    bad=[]
    for name,data in [("bad-times.lrc",b"[00:60]invalid"),("bad-utf8.lrc",b"\xff\xfe\x00"),("bad-empty.lrc",b""),("bad-size.lrc",b"x"*(1024*1024+1)),("bad-range.lrc",b"[00:59]outside recording"),("bad-markup.lrc",b"[00:01]<script>bad</script>")]:
        f=folder/name;f.write_bytes(data);bad.append(f)
    return a,b,bad
def tid(p,key):return p.get_by_test_id(key)
def save(p):
    btn=tid(p,"save-project");expect(btn).to_be_enabled(timeout=45000);btn.click()
    expect(tid(p,"save-status")).to_contain_text("已保存",timeout=45000)
    state=snapshot(p);validate_blobs(state)
    head=max(state["heads"],key=lambda row: row.get("savedAt",0))
    rows=[v["project"] for v in state["revisions"] if v["id"]==head["id"] and v["revision"]==head["revision"]]
    assert len(rows)==1
    return rows[0],state
def text_layer(p,id):return next(l for l in p["layers"] if l["id"]==id)
def bind(p,file):
    tid(p,"lyrics-input").set_input_files(str(file))
    expect(tid(p,"lyrics-bound")).to_contain_text(file.name,timeout=30000)
    expect(tid(p,"lyrics-import")).to_be_enabled(timeout=30000);shared.wait_canvas(p)
def seek_capture(driver,time,name):
    driver.seek(time);driver.page.wait_for_timeout(220);return driver.capture(name)
def go_home(p):
    p.get_by_role("button",name="返回首页",exact=True).click();expect(tid(p,"home")).to_be_visible()
def txt(p,key,value):
    n=tid(p,key);n.fill(value);n.press("Tab")
def run_ui(p,out,origin,image,audio,lyrics,replacement,bad,summary):
    driver=shared.Driver(p,origin,out,image,audio)
    p.goto(origin);expect(tid(p,"home")).to_be_visible(timeout=45000)
    tid(p,"start-creation").click()
    tid(p,"image-upload").set_input_files(str(image));expect(p.locator(".material-photo")).to_have_attribute("alt",image.name,timeout=20000)
    tid(p,"audio-upload").set_input_files(str(audio));expect(tid(p,"analysis-result")).to_contain_text("已完成",timeout=90000)
    tid(p,"project-title").fill("QA V08 原创歌词")
    tid(p,"enter-editor").click();expect(tid(p,"editor")).to_be_visible(timeout=45000);shared.wait_canvas(p)
    project,_=save(p)
    assert any(l["kind"]=="image" and l["visible"] for l in project["layers"]), "Actual uploaded image not rendered as a visible layer"
    # A photo-only creation already has a static background; hide a real scene
    # layer only if the user-facing create flow included one.
    for scene in [l for l in project["layers"] if l["kind"]=="scene" and l["visible"]]:
        tid(p,"visibility-"+scene["id"]).click()
    tid(p,"add-text").click()
    txt(p,"text-fontSize","120");tid(p,"text-weight").select_option("700")
    # No metadata inference: the user explicitly inserts the actual source filename.
    tid(p,"lyrics-use-audio-filename").click();expect(tid(p,"text-content")).to_have_value(audio.name)
    txt(p,"text-content","MANUAL ARTIST")
    base_project,_=save(p);layer=next(l for l in base_project["layers"] if l["kind"]=="text");lid=layer["id"]
    assert layer["text"]=="MANUAL ARTIST" and "lyricsAssetId" not in layer
    ordinary=seek_capture(driver,.250,"ordinary-text")
    tid(p,"visibility-"+lid).click();bg=seek_capture(driver,.250,"clean-image");tid(p,"visibility-"+lid).click()
    summary["ordinaryText"]=ink(ordinary,bg)
    bind(p,lyrics)
    expect(tid(p,"lyrics-notice")).to_contain_text("4 个定时节点")
    expect(tid(p,"lyrics-animation")).to_have_value("none")
    initial,state=save(p);l=text_layer(initial,lid);aid=l["lyricsAssetId"]
    a=next(a for a in initial["assets"] if a["id"]==aid)
    assert a["kind"]=="lyrics" and a["name"]==lyrics.name and a["mime"]=="text/plain" and a["sha256"]==h(lyrics)
    summary["originalAsset"]=validate_blobs(state,[image,audio,lyrics])
    bind(p,lyrics);same,_=save(p);assert same==initial,"Same-file import changed project or stage readiness"
    first=seek_capture(driver,.250,"before-first-blank");close_pixels(first,bg)
    cue_a=seek_capture(driver,1.10,"first-actual");cue_b=seek_capture(driver,3.10,"second-actual");cue_blank=seek_capture(driver,5.10,"blank-cue")
    close_pixels(cue_blank,bg);summary["firstLine"]=ink(cue_a,bg);summary["secondLine"]=ink(cue_b,bg)
    assert float(delta(cue_a,cue_b).mean())>.12,"Different timed lyric lines did not produce different actual pixels"
    close_pixels(seek_capture(driver,7.10,"repeated-second"),cue_b)
    close_pixels(seek_capture(driver,1.10,"scrub-back-first"),cue_a)
    # Real native viewport resize and authored canvas portrait -> landscape
    # restore, with actual A/B/A timed text pixels after each stage reflow.
    vp=p.viewport_size
    p.set_viewport_size({"width":1024,"height":768});p.wait_for_timeout(350)
    small_a=seek_capture(driver,1.10,"resize-small-a");small_b=seek_capture(driver,3.10,"resize-small-b")
    assert small_a.size!=cue_a.size,("Native viewport resize not exercised",small_a.size,cue_a.size)
    assert float(delta(small_a,small_b).mean())>.12,"Resized A/B text did not redraw"
    close_pixels(seek_capture(driver,1.10,"resize-small-a-return"),small_a)
    p.set_viewport_size(vp);p.wait_for_timeout(350)
    close_pixels(seek_capture(driver,1.10,"resize-desktop-a-return"),cue_a)
    close_pixels(seek_capture(driver,3.10,"resize-desktop-b-return"),cue_b)
    tid(p,"canvas-ratio").select_option("2");shared.wait_canvas(p)
    portrait_a=seek_capture(driver,1.10,"portrait-a");portrait_b=seek_capture(driver,3.10,"portrait-b")
    assert portrait_a.height>portrait_a.width and float(delta(portrait_a,portrait_b).mean())>.12,"Portrait A/B text did not redraw"
    close_pixels(seek_capture(driver,1.10,"portrait-a-return"),portrait_a)
    tid(p,"undo").click();shared.wait_canvas(p)
    close_pixels(seek_capture(driver,1.10,"undo-landscape-a"),cue_a)
    close_pixels(seek_capture(driver,3.10,"undo-landscape-b"),cue_b)
    summary["actualResizeA_B_A"]={"desktopSize":cue_a.size,"smallSize":small_a.size,"portraitSize":portrait_a.size,"restoredLandscape":True}
    # Actual transition at a fractional seek; same line, same authored frame time.
    tid(p,"lyrics-animation").select_option("none");full=seek_capture(driver,1.225,"none-mid")
    tid(p,"lyrics-animation").select_option("fade");fade=seek_capture(driver,1.225,"fade-mid")
    fade_done=seek_capture(driver,1.60,"fade-settled");close_pixels(fade_done,full)
    tid(p,"lyrics-animation").select_option("slide");slide=seek_capture(driver,1.225,"slide-mid")
    ef,ed,es=(ink(x,bg) for x in (full,fade,slide))
    assert ed["energy"]<ef["energy"]*.75 and es["energy"]<ef["energy"]*.75,(ef,ed,es)
    assert es["centroidY"]>ed["centroidY"]+1,(ed,es)
    # Reduced motion disables decorative easing, but authored real-time cues remain.
    tid(p,"reduce-motion").check();reduced=seek_capture(driver,1.225,"reduced-full");close_pixels(reduced,full)
    close_pixels(seek_capture(driver,3.10,"reduced-second"),cue_b)
    close_pixels(seek_capture(driver,.25,"reduced-first-blank"),bg)
    tid(p,"reduce-motion").uncheck();tid(p,"lyrics-animation").select_option("none")
    summary["animation"]={"none":ef,"fade":ed,"slide":es,"reducedMatchesNone":True}
    previous,_=save(p)
    for f in bad:
        tid(p,"lyrics-input").set_input_files(str(f));expect(tid(p,"lyrics-error")).to_be_visible(timeout=20000)
        expect(tid(p,"lyrics-import")).to_be_enabled(timeout=20000)
        expect(tid(p,"lyrics-bound")).to_contain_text(lyrics.name)
        after,state=save(p)
        assert after==previous,"Rejected import changed saved project"
        assert h(f) not in {r["sha256"] for r in state["blobs"]},"Rejected bytes persisted"
    summary["badRejected"]=[f.name for f in bad]
    # Explicit replacement is one transaction. Undo restores old authored binding;
    # redo restores the same new bytes. Removal restores original custom text.
    bind(p,replacement);new,_=save(p)
    newid=text_layer(new,lid)["lyricsAssetId"];assert newid!=aid
    changed=seek_capture(driver,1.25,"replacement");assert float(delta(changed,full).mean())>.12
    tid(p,"undo").click();expect(tid(p,"lyrics-bound")).to_contain_text(lyrics.name);close_pixels(seek_capture(driver,1.25,"undo-original"),full)
    tid(p,"redo").click();expect(tid(p,"lyrics-bound")).to_contain_text(replacement.name);close_pixels(seek_capture(driver,1.25,"redo-replacement"),changed)
    tid(p,"lyrics-remove").click();expect(tid(p,"lyrics-bound")).to_have_count(0);close_pixels(seek_capture(driver,.25,"removed-normal"),ordinary)
    tid(p,"undo").click();expect(tid(p,"lyrics-bound")).to_contain_text(replacement.name)
    # Lock refuses all authoring controls; unlock and replace original for frozen output.
    tid(p,"lock-"+lid).click();expect(tid(p,"lyrics-import")).to_be_disabled();expect(tid(p,"lyrics-remove")).to_be_disabled();expect(tid(p,"lyrics-animation")).to_be_disabled()
    tid(p,"lock-"+lid).click();bind(p,lyrics)
    saved,state=save(p);assert text_layer(saved,lid)["lyricsAssetId"]==aid,"Same verified file should reuse asset"
    summary["allStored"]=validate_blobs(state,[lyrics,replacement])
    close_pixels(seek_capture(driver,1.25,"original-final"),full)
    # Reopen from actual stored recent-project action, then import the real portable file.
    pid=saved["id"];go_home(p);tid(p,"open-"+pid).click();expect(tid(p,"editor")).to_be_visible(timeout=45000);shared.wait_canvas(p)
    tid(p,"layer-"+lid).click();expect(tid(p,"lyrics-bound")).to_contain_text(lyrics.name)
    close_pixels(seek_capture(driver,3.10,"reopened-second"),cue_b)
    with p.expect_download(timeout=90000) as d:tid(p,"download-project").click()
    bundle=out/"lyrics-project.musecanvas";d.value.save_as(str(bundle));assert bundle.stat().st_size>100
    raw=bundle.read_bytes();assert raw[:8]==b"MCANVAS\0";assert lyrics.read_bytes() in raw and replacement.read_bytes() in raw
    summary["bundle"]={"sha256":h(bundle),"bytes":len(raw),"containsExactOriginalAndReplacement":True}
    go_home(p);tid(p,"project-file-input").set_input_files(str(bundle));expect(tid(p,"editor")).to_be_visible(timeout=45000);shared.wait_canvas(p)
    tid(p,"layer-"+lid).click();expect(tid(p,"lyrics-bound")).to_contain_text(lyrics.name)
    close_pixels(seek_capture(driver,3.10,"portable-import-second"),cue_b)
    # Real downloaded still output, both exact time and a blank prefix.
    for t,n,ref in [(1.20,"first",full),(3.20,"second",cue_b),(.25,"blank",bg)]:
        live=seek_capture(driver,t,"export-live-"+n);close_pixels(live,ref)
        driver.start_dialog("png");target=driver.download("lyrics-"+n,"png")
        with Image.open(target) as im: assert im.format=="PNG";export=im.convert("RGB")
        summary.setdefault("PNG",[]).append({"name":n,"sha256":h(target),"liveMAE":shared.image_oracle(export,live)})
        # Independent mask comparison confirms actual glyph pixels rather than metadata alone.
        if n!="blank":summary["PNG"][-1]["glyphOracle"]=shared.text_oracle(live,bg,export)
        else:close_pixels(export.resize(bg.size,Image.Resampling.BOX),bg,5)
    # Animated export traverses the actual A-to-B cue boundary at 3.1 seconds.
    driver.seek(2.8);driver.start_dialog("gif",2.8,1.4,5,480)
    path=driver.download("lyrics-animation","gif");refs=[]
    with Image.open(path) as anim:
        assert anim.format=="GIF" and anim.is_animated and anim.n_frames>=5
        for i in (0,anim.n_frames-1):
            anim.seek(i);refs.append(anim.convert("RGB"))
    summary["GIF"]={"sha256":h(path),"first":shared.text_oracle(cue_a,bg,refs[0]),"last":shared.text_oracle(cue_b,bg,refs[-1])}
    p.screenshot(path=str(out/"final-actual-editor.png"))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan-only",action="store_true");parser.add_argument("--dist",type=Path);parser.add_argument("--expect-js");parser.add_argument("--expect-css")
    parser.add_argument("--output",type=Path);parser.add_argument("--chromium",default="/tmp/chromium");a=parser.parse_args()
    if a.plan_only:
        print(json.dumps({"cases":CASES,"actualBrowserStarted":False,"actualUIEvidence":False},ensure_ascii=False,indent=2));return 0
    if not all((a.dist,a.expect_js,a.expect_css,a.output)):parser.error("actual run requires frozen dist, SHA256 of entry JS/CSS and empty output directory")
    global expect
    from playwright.sync_api import sync_playwright,expect
    shared.expect=expect
    dist=a.dist.resolve();out=a.output.resolve();assert out!=dist and dist not in out.parents and (not out.exists() or not any(out.iterdir()))
    frozen=shared.verify_build(dist,a.expect_js,a.expect_css);out.mkdir(parents=True,exist_ok=True)
    fixtures=out/"fixtures";image,audio=shared.fixtures(fixtures);lyrics,replacement,bad=fixture_lyrics(fixtures)
    summary={"status":"RUNNING","frozenDistSHA256":frozen,"cases":CASES,"externalRequests":[],"pageErrors":[]}
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(shared.QuietServer,directory=str(dist)))
    threading.Thread(target=server.serve_forever,daemon=True).start();origin=f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=a.chromium,headless=True,args=["--no-sandbox","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"])
            c=browser.new_context(viewport={"width":1440,"height":900},device_scale_factor=1,locale="zh-CN",reduced_motion="no-preference",accept_downloads=True,service_workers="block")
            def gate(route):
                u=urlparse(route.request.url)
                if u.scheme in ("data","blob","about") or (f"{u.scheme}://{u.netloc}"==origin and route.request.method in ("GET","HEAD")):return route.continue_()
                summary["externalRequests"].append(route.request.url);return route.abort("blockedbyclient")
            c.route("**/*",gate);p=c.new_page();p.set_default_timeout(45000)
            p.on("pageerror",lambda e:summary["pageErrors"].append(str(e)))
            try:
                run_ui(p,out,origin,image,audio,lyrics,replacement,bad,summary)
                assert not summary["externalRequests"] and not summary["pageErrors"],summary
                summary["status"]="PASS"
            except Exception:
                summary["status"]="FAIL";summary["traceback"]=traceback.format_exc()
                try:p.screenshot(path=str(out/"failure.png"))
                except Exception:pass
            finally:c.close();browser.close()
    finally:
        server.shutdown();server.server_close()
        assert shared.freeze_manifest(dist)==frozen,"Frozen production artifact changed"
        (out/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps({"status":summary["status"],"output":str(out)},ensure_ascii=False));return 0 if summary["status"]=="PASS" else 1
if __name__=="__main__":raise SystemExit(main())
