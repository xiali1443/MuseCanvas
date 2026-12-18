#!/usr/bin/env python3
"""Independent six missing v1.0 X1/X2 export cells; no browser on --plan-only.

Only on explicitly authorized final frozen dist. Actual native file inputs,
ordinary user UI, real Download events, Pillow independent decode, actual
paused framebuffer comparisons. No product imports/state setters/real media;
no external network. This supplements v0.7's fourteen cases, not replaces them.
"""
from __future__ import annotations

import argparse
import functools
import hashlib
import http.server
import json
import re
import sys
import threading
import time
import traceback
from pathlib import Path
from urllib.parse import urlparse

# Prespecification: use actual valid GIF integer-centisecond sample clocks.
# Text active from 4–8 s; start 4.4 leaves text present in actual first frame.
# All animation presets fit a 35s actual PCM fixture even with <1ms decode drift.
CASES = {
    "jpg-square": {"format":"jpg","ratioIndex":"1","aspect":[1440,1440]},
    "jpg-portrait": {"format":"jpg","ratioIndex":"2","aspect":[1080,1920]},
    "jpg-social": {"format":"jpg","ratioIndex":"3","aspect":[1080,1350]},
    "gif-15": {"format":"gif","ratioIndex":"0","aspect":[1920,1080],
               "start":4.4,"seconds":15,"fps":5,"side":480,"size":[480,270],"frames":75,"preset":True},
    "gif-30": {"format":"gif","ratioIndex":"0","aspect":[1920,1080],
               "start":4.4,"seconds":30,"fps":5,"side":360,"size":[360,203],"frames":150,"preset":True},
    "gif-portrait": {"format":"gif","ratioIndex":"2","aspect":[1080,1920],
               "start":4.4,"seconds":1.5,"fps":10,"side":480,"size":[270,480],"frames":15,"preset":False},
}
SHA = re.compile(r"^[0-9a-fA-F]{64}$")


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write_json(path,obj):
    tmp=path.with_suffix(path.suffix+".tmp")
    tmp.write_text(json.dumps(obj,indent=2,ensure_ascii=False)+"\n")
    tmp.replace(path)


def gif_container(path,size):
    raw=path.read_bytes()
    assert raw[:6] in (b"GIF87a",b"GIF89a") and len(raw)>13 and raw[-1]==0x3b
    assert (int.from_bytes(raw[6:8],"little"),int.from_bytes(raw[8:10],"little"))==tuple(size)
    return {"header":raw[:6].decode("ascii"),"logicalScreenSize":list(size),
            "trailerPresent":True,"fileSHA256":digest(path)}


def plan():
    return {"status":"PLAN_ONLY_NOT_RUN","cases":CASES,"score":None,
            "noActualUIEvidence":True,"noBrowserStarted":True,
            "requiredEvidence":[
                "Actual user image+audio input; native edited image/scene/3 effects/text via real controls",
                "Authored canvas dimensions/ratio and media-asset SHA matching actual stored project",
                "Actual Download events; JPEG/PNG format via independent decode, static EOF at frame 1",
                "GIF true container, every decoded frame, infinite loop, exact count and delays",
                "Fixed-time native preview reference MAE <=12 and independent shown/hidden text oracle",
                "No unexpected network/errors; saved project unchanged by export; immutable full dist manifest"
            ]}


def self_test():
    """Pure local independent-oracle smoke. No actual product evidence."""
    import tempfile
    from PIL import Image,ImageDraw
    import v07_export_ui_qa as xqa
    from v10_end_to_end import read_single_static
    for case in CASES.values():
        if case["format"]=="gif":
            assert xqa.size_for(case["side"],tuple(case["aspect"]))==tuple(case["size"])
            delays=xqa.expected_delays(case["seconds"],case["fps"])
            assert len(delays)==case["frames"]
            assert sum(delays)==round(case["seconds"]*1000)
            assert all(d==1000//case["fps"] and d%10==0 for d in delays)
    with tempfile.TemporaryDirectory() as temp:
        folder=Path(temp)
        im=Image.new("RGB",(64,48),"#153d63")
        draw=ImageDraw.Draw(im);draw.rectangle((1,1,31,32),fill="#f8ca54")
        jpg=folder/"synthetic-only.jpg";im.save(jpg,quality=95)
        assert read_single_static(jpg,"JPEG",(64,48)).size==(64,48)
        frames=[]
        for i in range(5):
            a=im.copy();ImageDraw.Draw(a).rectangle((4*i,33,4*i+8,47),fill="#fff")
            frames.append(a)
        gif=folder/"synthetic-only.gif"
        frames[0].save(gif,save_all=True,append_images=frames[1:],duration=200,loop=0)
        gif_container(gif,(64,48))
        _,proof=xqa.animation(gif,"GIF",(64,48),1,5)
        assert proof["frames"]==5 and proof["durationMs"]==1000
    print(json.dumps({"status":"PURE_ORACLES_PASS_NOT_PRODUCT_QA","caseCount":len(CASES),
                      "browserStarted":False,"score":None}))


def run(args):
    # Browser and raster imports happen only during authorized execution.
    from playwright.sync_api import sync_playwright,expect
    from PIL import Image
    import v07_export_ui_qa as xqa
    from v10_end_to_end import read_single_static
    from browser_evidence import freeze_manifest
    from storage_evidence import snapshot,validate_blobs
    xqa.expect=expect
    dist=args.dist.resolve();out=args.output.resolve()
    assert out!=dist and dist not in out.parents,"Never write inside frozen production dist"
    assert not out.exists() or not any(out.iterdir()),"Use a new empty evidence directory"
    frozen=xqa.verify_build(dist,args.expect_js,args.expect_css)
    out.mkdir(parents=True,exist_ok=True)
    write_json(out/"dist-manifest.json",frozen)
    selected=args.only or list(CASES)
    assert len(set(selected))==len(selected),"No duplicate test cells"
    helpers=[Path(__file__),Path(xqa.__file__),Path(__file__).with_name("v10_end_to_end.py"),
             Path(__file__).with_name("browser_evidence.py"),Path(__file__).with_name("storage_evidence.py")]
    result={"status":"RUNNING","candidate":args.candidate,"commitDeclaredByFreezeOwner":args.commit,
            "expectedIndexJsSHA256":args.expect_js.lower(),"expectedIndexCssSHA256":args.expect_css.lower(),
            "selectedCases":selected,"plannedCases":list(CASES),"fullMatrixExecuted":False,
            "qaScriptSHA256":{p.name:digest(p) for p in helpers},
            "scope":"Supplemental real X1 JPG and X2 GIF; not overall score or physical tests",
            "physicalGPUVerified":False,"physicalAVSyncVerified":False,"userMediaUsed":False,
            "cases":[{"id":name,"status":"NOT_RUN","spec":CASES[name]} for name in selected]}

    def flush():write_json(out/"result.json",result)
    flush()
    photo,audio=xqa.fixtures(out/"fixtures")
    result["fixtures"]={p.name:digest(p) for p in (photo,audio)}
    flush()
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),
                functools.partial(xqa.QuietServer,directory=str(dist)))
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    origin=f"http://127.0.0.1:{server.server_port}"

    def tid(node,name):return node.get_by_test_id(name)

    def static_jpg(driver,spec,name):
        p=driver.page
        driver.seek(4.4);p.wait_for_timeout(220)
        shown=driver.capture("jpg-text-shown")
        p.get_by_role("button",name="图层",exact=True).click()
        visibility=tid(p,"visibility-"+driver.textid)
        visibility.click();p.wait_for_timeout(220)
        hidden=driver.capture("jpg-text-hidden")
        visibility.click();p.wait_for_timeout(220)
        again=driver.capture("jpg-text-restored")
        assert xqa.mae(xqa.array(shown),xqa.array(again,shown.size))<1,"Text toggle did not restore actual preview"
        baseline=driver.save()
        driver.start_dialog("jpg")
        want=tuple(spec["aspect"])
        expect(driver.dialog.locator(".export-info")).to_contain_text(f"{want[0]} × {want[1]}")
        p.screenshot(path=str(driver.out/"actual-jpg-settings.png"))
        path=driver.download(name,"jpg")
        decoded=read_single_static(path,"JPEG",want)
        raw=path.read_bytes()
        assert raw[:2]==b"\xff\xd8" and raw[-2:]==b"\xff\xd9","Invalid JPEG start/end markers"
        color=xqa.image_oracle(decoded,shown)
        text=xqa.text_oracle(shown,hidden,decoded)
        assert driver.save()==baseline,"Actual export changed persistent authored project"
        # Keep a decoded proof thumbnail; original real download independently retained.
        decoded.thumbnail((480,480),Image.Resampling.LANCZOS)
        decoded.save(driver.out/"jpg-independent-decoded.png")
        return {"format":"JPEG","size":list(want),"frames":1,"actualDecoderEOFAtFrame1":True,
                "nativeMAE":color,"authoredText":text,"savedProjectUnchanged":True,
                "actualFile":path.name,"sha256":digest(path),"fileBytes":len(raw)}

    began=time.monotonic()
    try:
        with sync_playwright() as pw:
            flags=["--no-sandbox"]
            if args.software_gl:flags+=["--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"]
            browser=pw.chromium.launch(executable_path=args.chromium,headless=not args.headed,args=flags)
            result["browser"]={"version":browser.version,"headless":not args.headed,"flags":flags,
                               "viewport":[1440,900],"dpr":1}
            flush()
            try:
                for rec in result["cases"]:
                    name=rec["id"];spec=rec["spec"];folder=out/name;folder.mkdir()
                    errors=[];console=[];external=[]
                    ctx=browser.new_context(viewport={"width":1440,"height":900},device_scale_factor=1,
                               locale="zh-CN",reduced_motion="no-preference",service_workers="block",accept_downloads=True)
                    def firewall(route):
                        req=route.request;u=urlparse(req.url)
                        if u.scheme in ("data","blob","about"):
                            return route.continue_()
                        if f"{u.scheme}://{u.netloc}"==origin and req.method in ("GET","HEAD"):
                            return route.continue_()
                        external.append({"url":req.url,"method":req.method})
                        return route.abort("blockedbyclient")
                    ctx.route("**/*",firewall)
                    page=ctx.new_page();page.set_default_timeout(45000)
                    page.on("pageerror",lambda e:errors.append(str(e)))
                    page.on("console",lambda m:console.append({"type":m.type,"text":m.text}) if m.type in ("warning","error") else None)
                    rec["status"]="RUNNING";case_start=time.monotonic();flush()
                    try:
                        # The already verified shared v0.7 Driver's create route
                        # uses actual input files and visible editor controls.
                        # Confirm the real profile defaults to Pro before it
                        # navigates to the fresh normal creation route.
                        page.goto(origin)
                        expect(tid(page,"home")).to_be_visible(timeout=45000)
                        expect(tid(page,"mode-pro")).to_have_attribute("aria-pressed","true")
                        d=xqa.Driver(page,origin,folder,photo,audio)
                        project=d.create()
                        assert abs(project["duration"]-xqa.DURATION)<=.001
                        source_audio=next(a for a in project["assets"] if a["id"]==project["audioAssetId"])
                        assert source_audio["duration"]==project["duration"]
                        for layer in project["layers"]:
                            if layer["kind"]!="text":assert layer["range"]=={"start":0,"end":project["duration"]}
                        tid(page,"canvas-ratio").select_option(spec["ratioIndex"])
                        canvas=xqa.wait_canvas(page)
                        data=canvas.evaluate("""c=>{const gl=c.getContext('webgl2');if(!gl)return null;
                             const e=gl.getExtension('WEBGL_debug_renderer_info');
                             return {version:gl.getParameter(gl.VERSION),renderer:gl.getParameter(gl.RENDERER),
                             unmasked:e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):null};}""")
                        rec["actualNativeRenderer"]=data
                        rec["userAgent"]=page.evaluate("navigator.userAgent")
                        actual=d.save()
                        assert [actual["canvas"]["width"],actual["canvas"]["height"]]==spec["aspect"]
                        assert actual["audioAssetId"]==project["audioAssetId"]
                        assert actual["assets"]==project["assets"]
                        assert [l["kind"] for l in actual["layers"]]==[l["kind"] for l in project["layers"]]
                        assert set(l["effectId"] for l in actual["layers"] if l["kind"]=="effect")=={"rain","fireflies","dynamic-light"}
                        assert next(l for l in actual["layers"] if l["kind"]=="text")["text"]==xqa.TEXT
                        rec["mediaSHA"]=validate_blobs(snapshot(page),[photo,audio])
                        rec["actualDecodedDurationSec"]=actual["duration"]
                        page.screenshot(path=str(folder/"ratio-actual-editor.png"))
                        if spec["format"]=="jpg":
                            proof=static_jpg(d,spec,name)
                        else:
                            # Existing independent v0.7 runner checks native
                            # frame sampling + actual decode; 5/10 FPS permit
                            # precise centisecond GIF delays, no ms≠cs ambiguity.
                            proof=d.moving(name,"gif",spec["start"],spec["seconds"],spec["fps"],spec["side"],
                                           preset=spec["preset"],aspect=tuple(spec["aspect"]),with_text=True)
                            assert tuple(proof["size"])==tuple(spec["size"])
                            assert proof["frames"]==spec["frames"] and proof["durationMs"]==spec["seconds"]*1000
                            assert proof["delaysMs"]==[1000//spec["fps"]]*spec["frames"]
                            path=folder/(name+".gif")
                            proof.update({"actualFile":path.name,"container":gif_container(path,spec["size"]),
                                          "savedProjectUnchanged":True})
                        assert not errors and not external,(errors,external)
                        assert not [m for m in console if m["type"]=="error"],console
                        rec.update(status="PASS",actual=proof)
                    except Exception as exc:
                        rec.update(status="FAIL",reason=str(exc),traceback=traceback.format_exc())
                        try:page.screenshot(path=str(folder/"failure-actual-ui.png"),timeout=10000)
                        except Exception:pass
                    finally:
                        rec.update(elapsedSeconds=time.monotonic()-case_start,pageErrors=errors,
                                   console=console,unexpectedRequests=external)
                        ctx.close();flush()
            finally:
                browser.close()
        statuses=[r["status"] for r in result["cases"]]
        result["fullMatrixExecuted"]=set(selected)==set(CASES) and all(s in ("PASS","FAIL") for s in statuses)
        result["status"]=("FAIL" if "FAIL" in statuses else
                           "PASS_EXPORT_GAPS_ONLY" if result["fullMatrixExecuted"] and all(s=="PASS" for s in statuses)
                           else "PARTIAL_CASE_SELECTION")
    except KeyboardInterrupt:
        result["status"]="INTERRUPTED"
        for rec in result["cases"]:
            if rec["status"] in ("NOT_RUN","RUNNING"):rec["status"]="UNVERIFIED"
    except Exception:
        result.update(status="UNVERIFIED_RUNNER_BLOCKED",runnerTraceback=traceback.format_exc())
        for rec in result["cases"]:
            if rec["status"] in ("NOT_RUN","RUNNING"):rec["status"]="UNVERIFIED"
    finally:
        try:
            server.shutdown();server.server_close()
            after=freeze_manifest(dist);write_json(out/"dist-manifest-after.json",after)
            result["distUnchanged"]=after==frozen
            if not result["distUnchanged"]:result["status"]="INVALID_CHANGED_CANDIDATE"
        finally:
            result["elapsedSeconds"]=time.monotonic()-began
            result["evidenceSHA256"]={str(p.relative_to(out)):digest(p) for p in sorted(out.rglob("*"))
                                      if p.is_file() and p.name!="result.json"}
            flush()
    print(json.dumps({"status":result["status"],"cases":[(x["id"],x["status"]) for x in result["cases"]],
                      "resultFile":str(out/"result.json")},ensure_ascii=False))
    return 0 if result["status"]=="PASS_EXPORT_GAPS_ONLY" else 1 if result["status"]=="FAIL" else 2


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    mode=cli.add_mutually_exclusive_group(required=True)
    mode.add_argument("--plan-only",action="store_true")
    mode.add_argument("--self-test",action="store_true")
    mode.add_argument("--execute",action="store_true")
    cli.add_argument("--dist",type=Path)
    cli.add_argument("--output",type=Path)
    cli.add_argument("--candidate")
    cli.add_argument("--commit")
    cli.add_argument("--expect-js")
    cli.add_argument("--expect-css")
    cli.add_argument("--chromium")
    cli.add_argument("--software-gl",action="store_true")
    cli.add_argument("--headed",action="store_true")
    cli.add_argument("--only",nargs="+",choices=list(CASES),help="Diagnostics only, never full six-cell PASS")
    a=cli.parse_args()
    if a.plan_only:
        print(json.dumps(plan(),ensure_ascii=False,indent=2));return 0
    if a.self_test:
        self_test();return 0
    for name in ("dist","output","candidate","commit","expect_js","expect_css","chromium"):
        if not getattr(a,name):cli.error("--execute requires --"+name.replace("_","-"))
    if not all(SHA.fullmatch(getattr(a,k)) for k in ("expect_js","expect_css")):
        cli.error("expected exact SHA-256 digests")
    if not re.fullmatch(r"[0-9a-fA-F]{40,64}",a.commit):
        cli.error("expected exact commit SHA, not branch name")
    if not Path(a.chromium).is_file() or not (a.dist/"index.html").is_file():
        cli.error("actual frozen dist and Chromium path required")
    return run(a)


if __name__=="__main__":
    sys.exit(main())
