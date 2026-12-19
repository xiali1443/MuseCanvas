#!/usr/bin/env python3
"""Final independent 14.1 continuity gate. Prepared, NOT RUN against v1.0.

Only run --execute after a final frozen build and independent GPU/browser
window have been approved. One continuous actual original work, plus a second
new song-specific work in an isolated profile. No prebuilt projects.
No production imports, Vue introspection, private media, fake downloads,
storage writes, paid model, or internet requests. Only the song-specific
profile can reach an exact local QA mock endpoint after separate UI approvals. Native canvas and browser
IndexedDB are read-only. Shared independent v0.6/v0.7 oracles retain their
pre-existing thresholds; the final suite complements, not replaces, 14.2–7.
"""
from __future__ import annotations

import argparse
import base64
import copy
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

# The plan must be printable without Playwright or starting any browser.
PLAN = [
    "01 actual homepage → creation → native image and audio import / measured 120 BPM",
    "02 add three actual effects, edit rain density, verify fixed-time native pixels",
    "03 add scene, switch night-ocean → starry-reverie, keep uploaded image/audio/effects",
    "04 add custom text and actual layer reorder, observe image obscuring/revealing text",
    "05 create two text X keyframes, verify midpoint and true text-mask motion",
    "06 local assistant preview before/after, confirm only then apply, actual undo/redo/undo",
    "07 same advanced work: Pro→Lite real preview/sliders, cross-mode undo/redo, back to Pro losslessly",
    "08 manual save, actual portable-project download and independent binary verification",
    "09 actual refresh → recent-project open; exact stored content/media, same time/frame",
    "10 actual high-res PNG download, decode, compare text and color to live art",
    "11 actual animated WebP download, decode loops/all frames/precise delays/text",
    "12 actual silent and explicitly audio-enabled HTML downloads, independent offline file playback",
    "13 reopen portable file in fresh isolated context, check real data and editing",
    "14 new song-specific work from Lite homepage, local measured PCM → independent text/image protocol mock approvals → decoded source + editable recipe → actual Lite play/slider/export → Pro shared history/reload",
]
TITLE = "QA V07 <&> CARD"  # Share the existing independent card_live title canary.
TEXT = "MUSE QA 1.0"
EFFECTS = ("rain", "fireflies", "dynamic-light")
START = 4.4
DURATION = 35  # shared HTML audio oracle checks original source length, not trimmed excerpt.
FPS = 20
SIDE = 480
LENGTH = 2
SHA = re.compile(r"^[0-9a-fA-F]{64}$")


def canonical_input(value):
    """Canonical browser number/range text; avoids '.8' or '1.0' rejection.

    Do not change the numeric value to meet a range constraint. Numbers in
    authored UI calls below are explicitly chosen representable fixture values.
    """
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return format(value, ".12g")
    return str(value)


def initial_duration_and_full_ranges(project, nominal):
    """Chromium resampling may differ by <1ms; authored ranges remain exact.

    Use the independent original fixture duration as the expected nominal
    measurement, but *never* round/normalize the persisted layer ranges.
    """
    actual = project["duration"]
    assert abs(actual - nominal) <= .001, (actual, nominal)
    audio = [a for a in project["assets"] if a["kind"] == "audio"
             and a["id"] == project["audioAssetId"]]
    assert len(audio) == 1 and audio[0]["duration"] == actual
    for layer in project["layers"]:
        assert layer["range"] == {"start": 0, "end": actual}, (layer["id"], layer["range"], actual)
    return {"nominalFixtureDurationSec": nominal, "actualDecodedDurationSec": actual,
            "differenceSec": actual - nominal, "allInitialLayerRangesExact": True}


def read_single_static(path, format_name, size):
    """Independent actual static decode, including Pillow JPEG single-frame EOF.

    Pillow JPEG omits n_frames in some supported versions. Seek(1) must
    actually fail; do not interpret a missing property as a product defect.
    """
    from PIL import Image
    with Image.open(path) as image:
        assert image.format == format_name and image.size == tuple(size), (image.format,image.size,size)
        assert getattr(image,"n_frames",1) == 1
        try:
            image.seek(1)
        except EOFError:
            pass
        else:
            raise AssertionError("Static export has a second frame")
        image.seek(0)
        image.load()
        return image.convert("RGB")


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def write_json(path, obj):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")
    tmp.replace(path)

def verify_prior_for_song_retry(prior_path, frozen, args, helpers):
    """Authenticate already executed continuous original 01–13 on same F.

    Stage 14 creates its own model, fixture, browser profile and project;
    retry it fresh without loading any failed prior browser/app state. Do not
    relabel the unchanged prior checks as having run during this retry.
    """
    prior_path=Path(prior_path).resolve()
    prior=json.loads(prior_path.read_text())
    assert prior["status"]=="FAIL" and prior["distUnchanged"]
    assert (prior["candidate"],prior["commit"])==(args.candidate,args.commit)
    assert prior["expectedIndexJsSHA256"]==args.expect_js.lower()
    assert prior["expectedIndexCssSHA256"]==args.expect_css.lower()
    assert len(prior["steps"])==14 and all(r["status"]=="PASS" for r in prior["steps"][:13])
    assert prior["steps"][13]["status"]=="FAIL"
    assert "enter_lite() takes 3 positional arguments but 4 were given" in prior["steps"][13]["reason"]
    assert not prior["pageErrors"] and not prior["unexpectedRequests"] and not [m for m in prior["console"] if m["type"]=="error"]
    folder=prior_path.parent
    assert json.loads((folder/"dist-manifest.json").read_text())==frozen
    assert json.loads((folder/"dist-manifest-after.json").read_text())==frozen
    recorded=prior["qaScriptSHA256"]
    old_runner=folder/"runner-original.py"
    assert digest(old_runner)==recorded[Path(__file__).name]
    for helper in helpers:
        if helper.name!=Path(__file__).name:
            assert digest(helper)==recorded[helper.name],("Changed shared QA helper",helper.name)
    # Stage 14 function body itself must match the original after precisely
    # removing the spurious fourth arg. Retry selection is outside it.
    def song_body(path):
        import ast
        src=Path(path).read_text()
        functions=[node for node in ast.walk(ast.parse(src)) if isinstance(node,ast.FunctionDef) and node.name=="song_work"]
        assert len(functions)==1
        return ast.get_source_segment(src,functions[0])
    old=song_body(old_runner)
    assert old.count('enter_lite(pg,final,11,drv)')==1
    assert song_body(__file__)==old.replace('enter_lite(pg,final,11,drv)','enter_lite(pg,final,11)'),"Stage 14 substantive conditions changed"
    # All original run artifacts (137 on the known run) are still actual
    # bytes; we don't read, restore or modify a browser storage profile.
    for name,sha in prior["evidenceSHA256"].items():
        assert not Path(name).is_absolute() and ".." not in Path(name).parts
        assert digest(folder/name)==sha,("Prior evidence bytes changed",name)
    return {"priorResultSHA256":digest(prior_path),"priorOriginalRunnerSHA256":digest(old_runner),
            "priorActualSequentialSteps":[{"id":s["id"],"status":s["status"],"elapsedSeconds":s.get("elapsedSeconds")} for s in prior["steps"][:13]],
            "priorStage14Failure":prior["steps"][13]["reason"],
            "fullSameDistManifestBeforeAndAfter":True,"allPriorEvidenceHashesVerified":len(prior["evidenceSHA256"]),
            "sharedQAScriptsIdentical":True,"stage14OnlyInvocationFixVerified":True,
            "noPriorBrowserStateImported":True}


def run(args):
    # Heavy imports only in explicitly authorized execution.
    import numpy as np
    from PIL import Image, ImageDraw
    from playwright.sync_api import expect, sync_playwright
    import v06_assistant_ui_qa as aiqa
    import v07_export_ui_qa as xqa
    import v06_song_ai_qa as songqa
    from browser_evidence import freeze_manifest
    from storage_evidence import snapshot, validate_blobs
    sys.path.insert(0, str(Path(__file__).parents[1] / "acceptance"))
    from fixture_oracle import rhythm, write_wav, SAMPLE_RATE
    from project_bundle_oracle import parse as parse_bundle
    import wave

    # Existing shared independent verification code is called only here;
    # assign its Playwright assertion function exactly as its own runner does.
    aiqa.expect = expect
    xqa.expect = expect
    songqa.expect = expect

    dist = args.dist.resolve()
    out = args.output.resolve()
    assert out != dist and dist not in out.parents, "Do not contaminate frozen dist"
    assert not out.exists() or not any(out.iterdir()), "Use a new empty evidence directory"
    frozen = xqa.verify_build(dist, args.expect_js, args.expect_css)
    out.mkdir(parents=True, exist_ok=True)
    write_json(out / "dist-manifest.json", frozen)
    helpers = [
        Path(__file__), Path(aiqa.__file__), Path(xqa.__file__), Path(songqa.__file__),
        Path(__file__).with_name("browser_evidence.py"),
        Path(__file__).with_name("storage_evidence.py"),
        Path(__file__).parents[1] / "acceptance" / "fixture_oracle.py",
        Path(__file__).parents[1] / "acceptance" / "project_bundle_oracle.py",
    ]
    result = {
        "status": "RUNNING",
        "candidate": args.candidate,
        "commit": args.commit,
        "commitProvenance": "provided by freeze owner; complete served dist verified by file hashes",
        "expectedIndexJsSHA256": args.expect_js.lower(),
        "expectedIndexCssSHA256": args.expect_css.lower(),
        "qaScriptSHA256": {p.name: digest(p) for p in helpers},
        "scope": "Final 14.1 actual original work plus separate song-specific Lite/Pro path; not final score or all专项",
        "songProviderQualityVerified": False,
        "songProviderProtocol": "ONLY independent loopback mock with fixed recipe and synthetic raster; no actual provider inference",
        "physicalAVSyncVerified": False,
        "physicalFPSVerified": False,
        "realModelTested": False,
        "userMediaUsed": False,
        "steps": [{"id": desc[:2], "description": desc[3:], "status": "NOT_RUN"}
                  for desc in PLAN],
        "pageErrors": [],
        "console": [],
        "unexpectedRequests": [],
    }
    if args.retry_song_only:
        verified=verify_prior_for_song_retry(args.prior_run,frozen,args,helpers)
        result["scope"]="Targeted complete fresh independent stage 14 only; earlier 13 original-work stages actually run in separate prior same-C2 original chain, revalidated by digest. Not a single-run 14/14."
        result["priorEvidence"]=verified
        for r in result["steps"][:13]:
            r["status"]="NOT_RUN_PRIOR_SAME_F_EVIDENCE"
        write_json(out/"prior-same-C2-verified.json",verified)

    def flush():
        write_json(out / "result.json", result)

    def step(i, fn):
        rec = result["steps"][i - 1]
        rec["status"] = "RUNNING"
        flush()
        began = time.monotonic()
        try:
            rec["evidence"] = fn()
            rec["status"] = "PASS"
        except Exception as error:
            rec.update(status="FAIL", reason=str(error), traceback=traceback.format_exc())
            raise
        finally:
            rec["elapsedSeconds"] = time.monotonic() - began
            flush()

    flush()
    # Originals produced solely from independent math. Opaque base lets us
    # demonstrate actual text hidden by layer reordering, not just array order.
    folder = out / "fixtures"
    folder.mkdir()
    w, h = 960, 540
    xx, yy = np.meshgrid(np.arange(w), np.arange(h))
    rgb = np.stack((18 + 90 * xx / w, 35 + 85 * yy / h,
                    65 + 48 * (1 - xx / w) * (1 - yy / h)), axis=-1).astype(np.uint8)
    im = Image.fromarray(rgb)
    painter = ImageDraw.Draw(im)
    for i, color in enumerate(("#d69b60", "#146d89", "#b66f85", "#bed7ac")):
        painter.rectangle((65 + i * 220, 55, 215 + i * 220, 205), fill=color)
    painter.ellipse((360, 270, 600, 510), fill="#c7dccd", outline="#2b3948", width=7)
    photo = folder / "qa-local-original.png"
    im.save(photo)
    audio = folder / "qa-120bpm-original.wav"
    pcm, onsets = rhythm(120, duration=DURATION)
    write_wav(audio, pcm)
    with wave.open(str(audio), "rb") as audio_file:
        assert audio_file.getframerate() == SAMPLE_RATE
        assert audio_file.getnchannels() == 1 and audio_file.getsampwidth() == 2
        assert audio_file.getnframes() / SAMPLE_RATE == DURATION
    result["fixtures"] = {
        "image": {"file": photo.name, "sha256": digest(photo), "width": w, "height": h},
        "audio": {"file": audio.name, "sha256": digest(audio), "seconds": DURATION,
                  "sampleRate": SAMPLE_RATE, "expectedBpm": 120, "onsetsSec": onsets},
        "source": "Independent procedural color geometry and periodic PCM; no licensed/user media.",
    }
    flush()
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(xqa.QuietServer, directory=str(dist))
    )
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{server.server_port}"
    result["origin"] = origin

    def configure(browser, label, mock=None):
        ctx = browser.new_context(viewport={"width": 1440, "height": 900},
                                  device_scale_factor=1, locale="zh-CN",
                                  reduced_motion="no-preference",
                                  accept_downloads=True, service_workers="block")
        def gate(route):
            req = route.request
            u = urlparse(req.url)
            if u.scheme in ("data", "blob", "about"):
                route.continue_()
            elif f"{u.scheme}://{u.netloc}" == origin and req.method in ("GET", "HEAD"):
                route.continue_()
            elif (mock is not None and f"{u.scheme}://{u.netloc}"==mock.origin
                  and u.path in (songqa.TEXT_PATH,songqa.IMAGE_PATH) and not u.query
                  and req.method in ("POST","OPTIONS")):
                route.continue_()
            else:
                result["unexpectedRequests"].append({"profile": label, "method": req.method, "url": req.url})
                route.abort("blockedbyclient")
        ctx.route("**/*", gate)
        p = ctx.new_page()
        p.set_default_timeout(45000)
        p.on("pageerror", lambda e: result["pageErrors"].append({"profile": label, "error": str(e)}))
        p.on("console", lambda m: result["console"].append(
            {"profile": label, "type": m.type, "text": m.text}) if m.type in ("error", "warning") else None)
        return ctx, p

    def tid(node, name):
        return node.get_by_test_id(name)

    def edit_value(node, value):
        node.fill(canonical_input(value))
        node.press("Tab")

    def body(p):
        return {k: v for k, v in p.items() if k != "revision"}

    def only(p, kind):
        layers = [l for l in p["layers"] if l["kind"] == kind]
        assert len(layers) == 1, (kind, layers)
        return layers[0]

    def fx(p, effect):
        layers = [l for l in p["layers"] if l.get("effectId") == effect]
        assert len(layers) == 1, (effect, layers)
        return layers[0]

    def actual_delta(a, b, *, minimum=True):
        aa = xqa.array(a)
        bb = xqa.array(b)
        assert aa.shape == bb.shape
        d = np.abs(aa - bb)
        r = {"MAEByte": float(d.mean()), "changedGt2Pixels": int((d.max(axis=2)>2).sum())}
        if minimum:
            assert r["MAEByte"] > .001 and r["changedGt2Pixels"] >= 5, r
        return r

    def same_pixels(a, b):
        delta = actual_delta(a, b, minimum=False)
        assert delta["MAEByte"] <= .05, delta
        return delta

    script_start = time.monotonic()
    try:
        with sync_playwright() as pw:
            launch_flags = ["--no-sandbox"]
            if args.software_gl:
                launch_flags += ["--enable-unsafe-swiftshader", "--use-gl=angle",
                                 "--use-angle=swiftshader", "--ignore-gpu-blocklist"]
            browser = pw.chromium.launch(executable_path=args.chromium,
                                         headless=not args.headed, args=launch_flags)
            ctx, p = configure(browser, "actual-work")
            driver = xqa.Driver(p, origin, out, photo, audio)
            assistant = aiqa.Driver(p, origin, out, (photo, audio), "assistant-open")
            result["browser"] = {"version": browser.version, "headless": not args.headed,
                                 "requestedSoftwareGL": args.software_gl,
                                 "launchFlags": launch_flags,
                                 "viewport": [1440,900], "dpr": 1}
            state = {}

            def screenshot(name):
                p.screenshot(path=str(out / (name + ".png")))

            def layers_panel():
                p.get_by_role("button", name="图层", exact=True).click()

            def select(lid):
                layers_panel()
                row = tid(p, "layer-" + lid)
                row.click()
                expect(row).to_have_attribute("aria-pressed", "true")

            def showhide(lid):
                tid(p, "visibility-" + lid).click()

            def capture(name, t=None):
                if t is not None:
                    driver.seek(t)
                p.wait_for_timeout(220)
                return driver.capture(name)

            def create():
                p.goto(origin); expect(tid(p, "home")).to_be_visible()
                screenshot("01-home")
                tid(p,"mode-pro").click()
                expect(tid(p,"mode-pro")).to_have_attribute("aria-pressed","true")
                tid(p, "start-creation").click(); expect(tid(p, "creation")).to_be_visible()
                expect(tid(p,"creation")).to_have_attribute("data-creation-mode","pro")
                tid(p, "image-upload").set_input_files(str(photo))
                expect(p.locator(".material-photo")).to_have_attribute("alt", photo.name)
                tid(p, "audio-upload").set_input_files(str(audio))
                analysis = tid(p, "analysis-result")
                expect(analysis).to_contain_text("已完成", timeout=90000)
                value = analysis.inner_text()
                match = re.search(r"(\d+(?:\.\d+)?)\s*BPM", value)
                assert match, ("No BPM for independent regular 120 BPM fixture", value)
                bpm = float(match[1])
                err = abs(bpm - 120) / 120
                assert err <= .03, (bpm, err)
                screenshot("01-analysis")
                edit_value(tid(p, "project-title"), TITLE)
                tid(p, "enter-editor").click(); expect(tid(p, "editor")).to_be_visible()
                canvas = xqa.wait_canvas(p)
                # Read the browser native renderer, not application state.
                renderer = canvas.evaluate("""c=>{const gl=c.getContext('webgl2');
                    if(!gl)return null;const e=gl.getExtension('WEBGL_debug_renderer_info');
                    return {version:gl.getParameter(gl.VERSION),renderer:gl.getParameter(gl.RENDERER),
                      unmaskedRenderer:e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):null};}""")
                result["browser"].update(p.evaluate("()=>({userAgent:navigator.userAgent,platform:navigator.platform,devicePixelRatio})"))
                result["browser"]["actualRenderer"] = renderer
                s = driver.save()
                assert s["title"] == TITLE
                actual_duration=initial_duration_and_full_ranges(s,DURATION)
                assert (s["canvas"]["width"], s["canvas"]["height"]) == (1920, 1080)
                assert s["audioAssetId"] and only(s, "image")["kind"] == "image"
                state["pid"] = s["id"]; state["imageId"] = only(s, "image")["id"]
                driver.seek(START); capture("01-native-import")
                return {"analysisText": value, "reportedRoundedBPM": bpm, "relativeError": err,
                        "projectId": s["id"], "actualAssetHash": validate_blobs(snapshot(p), [photo, audio]),
                        "actualDuration":actual_duration,"actualRenderer": renderer}

            def effects():
                before = capture("02-no-effects", START)
                diffs = []
                for e in EFFECTS:
                    layers_panel(); tid(p, "effects-tab").click(); tid(p, "add-" + e).click()
                    s = driver.save()
                    l = fx(s, e)
                    assert l["visible"] and not l["locked"]
                    assert l["range"]=={"start":0,"end":s["duration"]}
                    after = capture("02-effect-" + e, START)
                    diffs.append({"effect": e, "layerId": l["id"], "delta": actual_delta(before, after)})
                    before = after
                s = driver.save()
                rain = fx(s, "rain")
                select(rain["id"])
                density=tid(p,"param-density")
                expect(density).to_be_visible()
                # Base effect.params is intentionally sparse; a non-authored
                # default is shown by the actual descriptor-backed Inspector.
                # Do not require a nonexistent persisted key.
                prev=float(density.input_value())
                if "density" in rain["params"]:
                    assert abs(float(rain["params"]["density"])-prev)<=.001
                assert abs(prev - .25) > .01, ("Unexpected fixture precondition", prev)
                before = capture("02-parameter-before", START)
                edit_value(density, .25)
                final = driver.save()
                expected = copy.deepcopy(s)
                fx(expected, "rain")["params"]["density"] = .25
                assert body(expected) == body(final), "Unexpected unrelated effects edit"
                assert abs(float(tid(p, "param-density").input_value()) - .25) <= .001
                delta = actual_delta(before, capture("02-parameter-after", START))
                screenshot("02-inspector")
                return {"effects": diffs, "rainDensityFrom": prev, "rainDensityTo": .25, "parameterPixelDelta": delta}

            def scenes():
                layers_panel()
                select(state["imageId"])
                edit_value(tid(p, "transform-opacity"), .36)
                baseline = driver.save()
                before = capture("03-diy", START)
                checks = []
                for template in ("luminous-reef", "starry-reverie"):
                    layers_panel(); tid(p, "switch-scene").select_option(template)
                    xqa.wait_canvas(p)
                    s = driver.save()
                    scene = only(s, "scene")
                    assert scene["templateId"] == template
                    assert scene["range"] == {"start":0,"end":s["duration"]}
                    assert [l for l in s["layers"] if l["kind"]!="scene"] == baseline["layers"]
                    assert s["assets"] == baseline["assets"] and s["audioAssetId"] == baseline["audioAssetId"]
                    after = capture("03-" + template, START)
                    checks.append({"template": template, "sceneId": scene["id"],
                                   "delta": actual_delta(before, after)})
                    before = after
                screenshot("03-scene-switch")
                return {"switches": checks, "realImageAndAudioRetained": True}

            def text_order():
                # Use an opaque real original image to demonstrate actual order,
                # then return the image to its original .36 opacity and z-order.
                select(state["imageId"])
                edit_value(tid(p, "transform-opacity"), 1)
                baseline = driver.save()
                base_raster = capture("04-before-text", START)
                tid(p, "add-text").click()
                edit_value(tid(p, "text-content"), TEXT)
                edit_value(tid(p, "text-fontSize"), 120)
                tid(p, "text-weight").select_option("700")
                edit_value(tid(p, "text-color"), "#ffffff")
                authored = driver.save()
                text = only(authored, "text")
                assert text["text"] == TEXT and text["fontSize"] == 120
                lid = text["id"]; state["textId"] = lid
                visible = capture("04-visible-text", START)
                text_diff = actual_delta(base_raster, visible)
                original = [l["id"] for l in authored["layers"]]
                assert original[-1] == lid
                select(state["imageId"])
                reorder_count = len(original)-1-original.index(state["imageId"])
                assert reorder_count >= 1
                for _ in range(reorder_count):
                    tid(p, "layer-up").click()
                reordered = driver.save()
                assert reordered["layers"][-1]["id"] == state["imageId"]
                hidden_by_order = capture("04-opaque-image-on-top", START)
                # Matched lower-layer control: hiding text in the *same* reordered
                # composition must make no visible change, since the opaque
                # image is now above it. Do not compare unrelated effect order.
                text_mask = np.max(np.abs(xqa.array(visible)-xqa.array(base_raster)),axis=2)>38
                assert int(text_mask.sum()) >= 30
                showhide(lid)
                truly_hidden=capture("04-opaque-image-text-explicitly-hidden",START)
                occlusion=same_pixels(hidden_by_order,truly_hidden)
                showhide(lid)
                same_pixels(hidden_by_order,capture("04-opaque-image-text-restored",START))
                select(state["imageId"])
                for _ in range(reorder_count):
                    tid(p, "layer-down").click()
                restored = driver.save()
                assert [l["id"] for l in restored["layers"]] == original
                replay = same_pixels(visible, capture("04-order-restored", START))
                edit_value(tid(p, "transform-opacity"), .36)
                driver.save()
                screenshot("04-layers")
                return {"authoredText": TEXT, "textDelta": text_diff, "maskPixels": int(text_mask.sum()),
                        "obscuredTextEquivalentToExplicitHidden":occlusion,
                        "zOrderBefore": original, "zOrderChanged":[l["id"] for l in reordered["layers"]],
                        "restoredPixels":replay, "initialLayers": len(baseline["layers"])}

            def keyframes():
                lid = state["textId"]
                select(lid)
                # Two distinct X positions, neither clipped; normal authored text
                # remains visible throughout. Evidence is actual shown-minus-hidden
                # raster centroid, insensitive to the exact glyph rasterization.
                tid(p, "key-property").select_option(label="位置 X")
                driver.seek(START); tid(p, "add-keyframe").click()
                first = driver.save()
                target = {"layerId":lid,"area":"transform","key":"x"}
                track = next(t for t in first["tracks"] if t["target"]==target)
                tid(p, "keyframe-"+track["frames"][0]["id"]).click()
                edit_value(tid(p, "key-value"), 600)
                tid(p, "key-easing").select_option("linear")
                driver.seek(START+LENGTH); tid(p, "add-keyframe").click()
                second = driver.save()
                track = next(t for t in second["tracks"] if t["target"]==target)
                assert len(track["frames"])==2
                tid(p, "keyframe-"+track["frames"][1]["id"]).click()
                edit_value(tid(p, "key-value"), 1300)
                authored = driver.save()
                frames = next(t["frames"] for t in authored["tracks"] if t["target"]==target)
                assert [(f["time"],f["value"]) for f in frames]==[(START,600),(START+LENGTH,1300)]
                assert frames[0]["easing"]=="linear"
                witnesses = []
                for i, t in enumerate((START,START+1,START+LENGTH)):
                    shown = capture(f"05-key-{i}-shown",t)
                    showhide(lid); hidden=capture(f"05-key-{i}-hidden",t)
                    showhide(lid); again=capture(f"05-key-{i}-restored",t)
                    same_pixels(shown,again)
                    mask=np.max(np.abs(xqa.array(shown)-xqa.array(hidden)),axis=2)>38
                    yy,xx=np.where(mask)
                    assert len(xx)>=30
                    cx=float(xx.mean())*1920/shown.width
                    witnesses.append({"time":t,"expectedX":600+350*i,"centroidX":cx,"maskPixels":len(xx)})
                # Relative centroid displacement removes font anchor bias;
                # 35 logical px tolerance covers edge rasterization at preview scale.
                for i in (1,2):
                    assert abs((witnesses[i]["centroidX"]-witnesses[0]["centroidX"])-350*i)<=35,witnesses
                driver.seek(START); driver.save(); screenshot("05-keyframe-ui")
                return {"track":track["id"],"frames":frames,"nativeTextCentroids":witnesses}

            def local_assistant():
                driver.seek(START)
                select(fx(driver.save(),"rain")["id"])
                baseline=driver.save()
                base=assistant.still(tid(p,"editor"),"06-editor-before")
                assistant.open()
                assistant.local_plan("雨滴密度设为80%")
                modal=tid(p,"assistant-dialog")
                expect(tid(modal,"assistant-canvas-after")).to_be_visible(timeout=45000)
                after=assistant.preview_side("after","06-assistant-after")
                expect(tid(modal,"assistant-apply")).to_be_enabled()
                screenshot("06-assistant-after-ui")
                before=assistant.preview_side("before","06-assistant-before")
                expect(tid(modal,"assistant-apply")).to_be_disabled()
                screenshot("06-assistant-before-ui")
                after2=assistant.preview_side("after","06-assistant-after-repeat")
                delta=aiqa.raster_delta(before,after)
                assert delta["sameShape"] and delta["changedGt2Pixels"]>=5 and delta["MAEByte"]>.001,delta
                repeat=aiqa.restoration(after,after2)
                diff=assistant.detail()
                assert diff["diffRows"],diff
                assistant.assert_plan_uncommitted(baseline)
                before_match=aiqa.coarse_match(before,base)
                tid(modal,"assistant-apply").click()
                expect(modal).to_have_count(0); xqa.wait_canvas(p)
                applied=assistant.get_project(baseline["revision"]+1)
                target=copy.deepcopy(baseline)
                fx(target,"rain")["params"]["density"]=.8
                assert body(target)==body(applied)
                select(fx(applied,"rain")["id"])
                assert abs(float(tid(p,"param-density").input_value())-.8)<=.001
                driver.save()
                driver.seek(START)
                actual=assistant.still(tid(p,"editor"),"06-actual-applied")
                ad=aiqa.raster_delta(base,actual)
                assert ad["changedGt2Pixels"]>=5 and ad["MAEByte"]>.001,ad
                after_match=aiqa.coarse_match(after,actual)
                tid(p,"undo").click()
                undone=assistant.get_project(applied["revision"]+1)
                assert body(undone)==body(baseline)
                driver.seek(START)
                replay=aiqa.restoration(base,assistant.still(tid(p,"editor"),"06-undo"))
                tid(p,"redo").click()
                redone=assistant.get_project(undone["revision"]+1)
                assert body(redone)==body(applied)
                driver.seek(START)
                redo_replay=aiqa.restoration(actual,assistant.still(tid(p,"editor"),"06-redo"))
                tid(p,"undo").click()
                final=assistant.get_project(redone["revision"]+1)
                assert body(final)==body(baseline),"Final project must retain undo, not AI edits"
                driver.seek(START)
                aiqa.restoration(base,assistant.still(tid(p,"editor"),"06-final-undo"))
                driver.save()
                return {"prompt":"雨滴密度设为80%","mode":"local rules; no request", "diff":diff,
                        "previewDelta":delta,"previewRepeat":repeat,"previewBeforeVsEditor":before_match,
                        "previewAfterVsEditor":after_match,"appliedDelta":ad,"undo":replay,"redo":redo_replay,
                        "confirmationRevisionDelta":applied["revision"]-baseline["revision"],"finalUndone":True}

            def lite_save(page):
                expect(tid(page,"lite-studio")).to_be_visible(timeout=45000)
                b=tid(page,"lite-save");expect(b).to_be_enabled(timeout=45000);b.click()
                expect(tid(page,"lite-save-status")).to_contain_text("已保存",timeout=45000)
                st=snapshot(page);assert len(st["heads"])==1
                head=st["heads"][0]
                row=next(r for r in st["revisions"] if r["id"]==head["id"] and r["revision"]==head["revision"])
                s=row["project"]
                expect(tid(page,"lite-studio")).to_have_attribute("data-project-id",s["id"])
                expect(tid(page,"lite-studio")).to_have_attribute("data-revision",str(s["revision"]))
                return s

            def lite_seek(page,t):
                n=tid(page,"lite-seek");n.fill(canonical_input(t));n.press("Tab")
                page.wait_for_timeout(220)
                assert abs(float(n.input_value())-t)<=.002

            def lite_ready(page):
                expect(tid(page,"lite-studio")).to_be_visible(timeout=45000)
                expect(tid(page,"editor")).to_have_count(0)
                expect(tid(page,"live-canvas")).to_have_count(1)
                xqa.wait_canvas(page)
                guide=page.get_by_role("list",name="轻量创作步骤")
                expect(guide).to_be_visible()
                for word in ("素材","预览","微调","导出"):expect(guide).to_contain_text(word)

            def enter_lite(page,expected,t):
                tid(page,"pro-switch-lite").click();lite_ready(page)
                assert abs(float(tid(page,"lite-seek").input_value())-t)<=.002
                assert lite_save(page)==expected,"Mode change lost/changed project data"
                expect(tid(page,"lite-play")).to_have_attribute("aria-label","播放")

            def enter_pro(page,expected,t,drv):
                tid(page,"lite-switch-pro").click()
                expect(tid(page,"lite-studio")).to_have_count(0)
                expect(tid(page,"editor")).to_be_visible(timeout=45000)
                expect(tid(page,"live-canvas")).to_have_count(1)
                xqa.wait_canvas(page)
                assert abs(float(tid(page,"timeline-seek").input_value())-t)<=.002
                assert drv.save()==expected,"Return to Pro changed committed data"

            def coarse(a,b):
                return xqa.image_oracle(a,b)  # shared predeclared 128-long-side MAE <= 12

            def modes():
                driver.seek(START)
                original=driver.save()
                assert original["tracks"] and only(original,"text")["id"]==state["textId"]
                original_frame=capture("06b-pro-before",START)
                enter_lite(p,original,START)
                expect(tid(p,"lite-custom-source")).to_be_visible()
                expect(tid(p,"lite-scene")).to_have_count(0)
                lite_frame=driver.capture("06b-lite-before")
                coarse_before=coarse(lite_frame,original_frame)
                # Existing effect choice must select, not add a duplicate.
                tid(p,"lite-add-fireflies").click()
                current=lite_save(p);assert current==original
                effect=fx(current,"fireflies")
                expect(tid(p,"lite-layer-select")).to_have_value(effect["id"])
                slider=tid(p,"lite-param-strength")
                expect(slider).to_be_enabled()
                # Same sparse authored-parameter contract in Lite: read real
                # displayed default, then prove persisted explicit new value.
                old=float(slider.input_value())
                if "strength" in effect["params"]:
                    assert abs(float(effect["params"]["strength"])-old)<=.001
                val=.15 if old>.5 else .85
                edit_value(slider,val)
                changed=lite_save(p)
                expected=copy.deepcopy(original);fx(expected,"fireflies")["params"]["strength"]=val
                assert body(changed)==body(expected)
                assert changed["revision"]==original["revision"]+1
                changed_lite=driver.capture("06b-lite-slider")
                delta=actual_delta(lite_frame,changed_lite)
                screenshot("06b-lite-controls")
                enter_pro(p,changed,START,driver)
                changed_pro=capture("06b-pro-changed",START)
                cross=coarse(changed_lite,changed_pro)
                select(effect["id"])
                assert abs(float(tid(p,"param-strength").input_value())-val)<=.001
                tid(p,"undo").click()
                undone=driver.save();assert body(undone)==body(original)
                undo_frame=capture("06b-pro-undo",START)
                undo_pixels=same_pixels(original_frame,undo_frame)
                enter_lite(p,undone,START)
                tid(p,"lite-redo").click()
                redone=lite_save(p);assert body(redone)==body(changed)
                redo_pixels=same_pixels(changed_lite,driver.capture("06b-lite-redo"))
                enter_pro(p,redone,START,driver)
                tid(p,"undo").click()
                restored=driver.save();assert body(restored)==body(original)
                restored_pixels=same_pixels(original_frame,capture("06b-pro-final",START))
                assert validate_blobs(snapshot(p),[photo,audio])
                return {"sameProjectId":original["id"],"retainedOriginalTracks":len(original["tracks"]),
                        "liteActualStrength":{"from":old,"to":val,"nativeDelta":delta},
                        "initialCrossModeCoarseMAE":coarse_before,"changedCrossModeCoarseMAE":cross,
                        "oneRevisionForSlider":True,"crossModeUndo":undo_pixels,"crossModeRedo":redo_pixels,
                        "restoredProNative":restored_pixels}

            def save():
                driver.seek(START)
                s=driver.save()
                state["saved"]=s
                state["savedImage"]=capture("07-native-saved",START)
                snap=snapshot(p)
                row=next(r for r in snap["revisions"] if r["id"]==s["id"] and r["revision"]==s["revision"])
                assert row["mode"]=="manual",row["mode"]
                blobs=validate_blobs(snap,[photo,audio])
                with p.expect_download(timeout=60000) as d:
                    tid(p,"download-project").click()
                state["bundle"]=out/"07-final-work.musecanvas"
                assert d.value.failure() is None
                d.value.save_as(str(state["bundle"]))
                parsed=parse_bundle(state["bundle"])
                assert parsed["manifest"]["project"]==s
                assert parsed["manifest"]["editor"]==row["editor"]
                assert set(parsed["records"])==set(blobs["expectedFixtureHashes"])
                screenshot("07-saved-ui")
                write_json(out/"07-saved-project.json",s)
                return {"revision":s["revision"],"editor":row["editor"],"media":blobs,
                        "portableFile":state["bundle"].name,"portableSHA256":parsed["sha256"]}

            def reload_work():
                s=state["saved"]
                p.reload()
                expect(tid(p,"home")).to_be_visible(timeout=45000)
                expect(tid(p,"recent-"+s["id"])).to_be_visible()
                screenshot("08-recent")
                tid(p,"open-"+s["id"]).click()
                expect(tid(p,"editor")).to_be_visible()
                xqa.wait_canvas(p)
                assert abs(float(tid(p,"timeline-seek").input_value())-START)<=.002
                after=driver.save()
                assert after==s,"Reload lost or changed authored saved project"
                blobs=validate_blobs(snapshot(p),[photo,audio])
                repeat=same_pixels(state["savedImage"],capture("08-reopened-native",START))
                screenshot("08-reopened-editor")
                return {"sameProject":True,"media":blobs,"nativeReplay":repeat,"playheadSec":START}

            def png():
                refs, mask=driver.references("09-png",START,LENGTH,FPS,True)
                baseline=driver.save()
                driver.seek(START)
                driver.start_dialog("png")
                path=driver.download("09-actual-HD","png")
                decoded=read_single_static(path,"PNG",(1920,1080))
                d=xqa.image_oracle(decoded,refs[0][1])
                text=xqa.text_oracle(*mask,decoded)
                assert driver.save()==baseline
                return {"file":path.name,"size":[1920,1080],"sha256":digest(path),"actualNativeMAE":d,"authoredText":text}

            def webp():
                # Existing independent oracle validates RIFF/ANMF lengths and
                # loop, every PIL decoded frame, all durations, samples, text.
                return driver.moving("10-actual-animation","webp",START,LENGTH,FPS,SIDE,with_text=True)

            def html():
                observations={}
                # First export unambiguously defaults to no audio; next explicitly
                # checks original-source embedding permission through actual UI.
                for consent in (False,True):
                    name="11-card-audio" if consent else "11-card-silent"
                    path,card,frames,detail=driver.moving(name,"html",START,LENGTH,FPS,SIDE,consent=consent,with_text=True)
                    # Independent offline context proves file open and actual
                    # native canvas playback, no dependency on source app.
                    if not consent:
                        assert card["audio"] is None
                        assert base64.b64encode(audio.read_bytes()) not in path.read_bytes(),"Silent card leaked original audio"
                    player=xqa.card_live(browser,path,card,frames,out,name,mobile=not consent)
                    observations[name]={"file":path.name,"decoded":detail,"actualOfflinePlayback":player}
                assert not result["unexpectedRequests"]
                return observations

            def portable():
                ctx2, p2=configure(browser,"portable-fresh")
                try:
                    p2.goto(origin)
                    expect(tid(p2,"home")).to_be_visible()
                    tid(p2,"project-file-input").set_input_files(str(state["bundle"]))
                    expect(tid(p2,"editor")).to_be_visible(timeout=45000)
                    xqa.wait_canvas(p2)
                    fresh=xqa.Driver(p2,origin,out,photo,audio)
                    opened=fresh.save()
                    old=state["saved"]
                    equivalent=lambda a:{k:v for k,v in a.items() if k not in ("id","revision")}
                    assert equivalent(opened)==equivalent(old)
                    assert abs(float(tid(p2,"timeline-seek").input_value())-START)<=.002
                    same_pixels(state["savedImage"],fresh.capture("12-portable-reopened"))
                    lid=only(opened,"text")["id"]
                    p2.get_by_role("button",name="图层",exact=True).click()
                    tid(p2,"layer-"+lid).click()
                    edit_value(tid(p2,"text-content"),"PORTABLE WORK EDIT")
                    revised=fresh.save()
                    assert only(revised,"text")["text"]=="PORTABLE WORK EDIT"
                    p2.screenshot(path=str(out/"12-portable-edit-ui.png"))
                    return {"newProfile":True,"importedProjectId":opened["id"],
                            "media":validate_blobs(snapshot(p2),[photo,audio]), "canEditImported":True}
                finally:
                    ctx2.close()

            def song_work():
                # Separate real creation route. The mock's fixed recipe and own
                # synthetic image are explicitly NOT a provider result or user media.
                song_out=out/"14-song-specific";song_out.mkdir()
                fxfiles=songqa.fixtures(song_out/"fixtures")
                mock=songqa.Mock(origin)
                ctx2=None;pg=None
                try:
                    ctx2,pg=configure(browser,"song-lite-real-work",mock=mock)
                    d=songqa.Driver(pg,ctx2,origin,mock,song_out,fxfiles)
                    pg.goto(origin);expect(tid(pg,"home")).to_be_visible()
                    tid(pg,"mode-lite").click()
                    expect(tid(pg,"mode-lite")).to_have_attribute("aria-pressed","true")
                    tid(pg,"start-creation").click()
                    expect(tid(pg,"creation")).to_have_attribute("data-creation-mode","lite")
                    tid(pg,"audio-upload").set_input_files(str(fxfiles["low"]))
                    expect(tid(pg,"analysis-result")).to_contain_text("已完成",timeout=90000)
                    pg.screenshot(path=str(song_out/"01-real-analysis.png"))
                    assert mock.counts()==(0,0,0)
                    d.open();assert mock.counts()==(0,0,0)
                    display=d.prepare_text(songqa.EXPLICIT_BRIEF)
                    measured,body_payload=songqa.preview_text_body(d,display,"low")
                    assert body_payload["brief"]==songqa.EXPLICIT_BRIEF
                    pg.screenshot(path=str(song_out/"02-text-consent.png"))
                    assert mock.counts()==(0,0,0)
                    text=d.confirm(songqa.TEXT_PATH,display)
                    expect(d.q("recipe")).to_be_visible(timeout=20000)
                    expect(d.q("plan-source")).to_contain_text("模型返回")
                    expect(d.q("image-prompt")).to_have_value(songqa.PLAN["imagePrompt"])
                    expect(d.q("title")).to_have_value(songqa.PLAN["title"])
                    assert mock.counts()[:2]==(1,0),"Text approval must never imply image approval"
                    # Author edits the returned structured recipe before image
                    # generation, proving it isn't a static generated poster.
                    title="QA song custom artwork"
                    d.q("title").fill(title)
                    expect(d.q("title")).to_have_value(title)
                    details=d.q("effect-0").locator("details")
                    assert details.count()==1
                    if not details.evaluate("el=>el.open"):
                        details.locator("summary").click()
                    md=d.q("param-0-density")
                    expect(md).to_be_visible()
                    edit_value(md,.65)
                    assert abs(float(md.input_value())-.65)<.001
                    # Retain this real authored change through apply. The
                    # response default .72 is off the .05 slider grid; never
                    # attempt to restore it through an unrelated UI step.
                    expect(d.q("title")).to_have_value(title)
                    image_display=d.prepare_image(size="1536x1024",prompt=songqa.EDITED_ART_PROMPT)
                    pg.screenshot(path=str(song_out/"03-separate-image-consent.png"))
                    assert mock.counts()[:2]==(1,0)
                    image_req=d.confirm(songqa.IMAGE_PATH,image_display)
                    preview=d.q("preview")
                    expect(preview).to_be_visible(timeout=25000)
                    dims=preview.evaluate("im=>({w:im.naturalWidth,h:im.naturalHeight,complete:im.complete,src:im.getAttribute('src')})")
                    assert (dims["w"],dims["h"])==(1536,1024) and dims["complete"] and dims["src"].startswith("blob:")
                    expect(d.q("image-source")).to_contain_text("模型服务返回")
                    raw=songqa.image_fixture((1536,1024),"PNG")
                    assert mock.last(songqa.IMAGE_PATH)["responseImageSHA256"]==songqa.sha(raw)
                    art=song_out/"mock-synthetic-response.png";art.write_bytes(raw)
                    read_single_static(art,"PNG",(1536,1024))
                    pg.screenshot(path=str(song_out/"04-decoded-mock-preview.png"))
                    d.no_committed_project();n=mock.counts();assert n[:2]==(1,1)
                    tid(pg,"song-visual-apply").click();lite_ready(pg)
                    expect(d.dialog).not_to_be_visible()
                    drv=xqa.Driver(pg,origin,song_out,art,fxfiles["low"])
                    initial=lite_save(pg)
                    assert initial["title"]==title
                    # Reuse the independent native image/layer/range oracle,
                    # then verify every exact independent recipe expectation,
                    # incorporating only the deliberately edited density.
                    project_proof=songqa.assert_image_project(initial,art,recipe=False)
                    wanted_recipe=copy.deepcopy(songqa.PLAN)
                    wanted_recipe["effects"][0]["params"]["density"]=.65
                    assert initial["canvas"]["background"].upper()==wanted_recipe["background"].upper()
                    assert only(initial,"image")["fit"]==wanted_recipe["fit"]
                    effect_layers=[l for l in initial["layers"] if l["kind"]=="effect"]
                    assert [l["effectId"] for l in effect_layers]==[l["effectId"] for l in wanted_recipe["effects"]]
                    for actual,wanted in zip(effect_layers,wanted_recipe["effects"]):
                        assert actual["blendMode"]==wanted["blendMode"]
                        songqa.near(actual["transform"]["opacity"],wanted["opacity"])
                        for key,val in wanted["params"].items():
                            if isinstance(val,(int,float)):
                                songqa.near(actual["params"][key],val,.001)
                            else:
                                assert actual["params"][key].upper()==val.upper()
                        for map_spec in wanted["mappings"]:
                            target={"layerId":actual["id"],"area":"param","key":map_spec["key"]}
                            matches=[m for m in initial["audioMappings"] if m["target"]==target]
                            assert len(matches)==1 and matches[0]["feature"]==map_spec["feature"] and matches[0]["mode"]==map_spec["mode"]
                            songqa.near(matches[0]["amount"],map_spec["amount"])
                            songqa.near(matches[0]["clampMin"],0)
                            songqa.near(matches[0]["clampMax"],1)
                    assert len(initial["audioMappings"])==sum(len(e["mappings"]) for e in wanted_recipe["effects"])
                    project_proof["actualAuthorEditedRecipeDensity"]=fx(initial,"rain")["params"]["density"]
                    actual_song_duration=initial_duration_and_full_ranges(initial,30)
                    asset_proof=validate_blobs(snapshot(pg),[art,fxfiles["low"]])
                    expect(tid(pg,"lite-custom-source")).to_be_visible()
                    expect(tid(pg,"lite-scene")).to_have_count(0)
                    # Native playback/seek, not a fake timer screenshot; visual
                    # movement and actual project mappings separately verified.
                    lite_seek(pg,11)
                    base=drv.capture("05-lite-fixed")
                    lite_seek(pg,12.3);moving=drv.capture("06-lite-next-time")
                    time_delta=actual_delta(base,moving)
                    lite_seek(pg,11)
                    tid(pg,"lite-play").click()
                    expect(tid(pg,"lite-play")).to_have_attribute("aria-label","暂停")
                    pg.wait_for_function("()=>Number(document.querySelector('[data-testid=lite-seek]').value)>11.2",timeout=10000)
                    tid(pg,"lite-play").click();expect(tid(pg,"lite-play")).to_have_attribute("aria-label","播放")
                    sampled_time=float(tid(pg,"lite-seek").input_value())
                    assert sampled_time>11.2
                    lite_seek(pg,11)
                    current=lite_save(pg);assert current==initial
                    selected=fx(current,"dynamic-light")
                    tid(pg,"lite-add-dynamic-light").click()
                    expect(tid(pg,"lite-layer-select")).to_have_value(selected["id"])
                    # Strength is explicitly audio-mapped by the recipe; the
                    # Lite editor must not silently overwrite it. Opacity is editable.
                    expect(tid(pg,"lite-param-strength")).to_have_count(0)
                    expect(tid(pg,"lite-param-speed")).to_be_enabled()
                    edit_value(tid(pg,"lite-param-opacity"),.2)
                    changed=lite_save(pg)
                    expected=copy.deepcopy(initial)
                    fx(expected,"dynamic-light")["transform"]["opacity"]=.2
                    assert body(changed)==body(expected) and changed["revision"]==initial["revision"]+1
                    changed_frame=drv.capture("07-lite-after-slider")
                    slider_delta=actual_delta(base,changed_frame)
                    pg.screenshot(path=str(song_out/"08-lite-real-art.png"))
                    tid(pg,"lite-export-format").select_option("png")
                    tid(pg,"lite-export").click()
                    expect(tid(pg,"export-dialog")).to_be_visible()
                    expect(tid(pg,"export-format-png")).to_have_attribute("aria-pressed","true")
                    path=drv.download("09-lite-real-export","png")
                    dec=read_single_static(path,"PNG",(changed["canvas"]["width"],changed["canvas"]["height"]))
                    export_mae=xqa.image_oracle(dec,changed_frame)
                    assert lite_save(pg)==changed
                    # Dynamic output through Lite's real button, not the Pro
                    # path. Match independent native-timed frame witnesses.
                    # In actual Lite the precise Pro-only start/fps/size fields
                    # are intentionally hidden. Use the real shared 5-second
                    # preset; selection of WebP provides 12 FPS, 480px and the
                    # UI itself must disclose the resulting 60-frame estimate.
                    lite_fps,lite_seconds,lite_side=12,5,480
                    references=[]
                    for i in (0,5,30,59):
                        lite_seek(pg,round(11+i/lite_fps,3))
                        references.append((i,drv.capture(f"09-lite-webp-live-{i}")))
                    lite_seek(pg,11)
                    tid(pg,"lite-export-format").select_option("webp")
                    tid(pg,"lite-export").click()
                    modal=tid(pg,"export-dialog");expect(modal).to_be_visible()
                    expect(tid(modal,"export-format-webp")).to_have_attribute("aria-pressed","true")
                    expect(tid(modal,"gif-start")).to_have_count(0)
                    expect(tid(modal,"gif-duration")).to_have_count(0)
                    modal.get_by_role("button",name="5 秒",exact=True).click()
                    size=xqa.size_for(lite_side,(changed["canvas"]["width"],changed["canvas"]["height"]))
                    expect(modal.locator(".export-info")).to_contain_text(f"{size[0]} × {size[1]}")
                    expect(modal.locator(".export-info")).to_contain_text("5.00 秒")
                    expect(modal.locator(".export-info")).to_contain_text("60 帧")
                    pg.screenshot(path=str(song_out/"09-lite-5second-export-ui.png"))
                    moving_path=drv.download("09-lite-real-animation","webp")
                    motion_frames,motion_info=xqa.animation(moving_path,"WEBP",size,lite_seconds,lite_fps)
                    motion_info.update(drv.compare_refs(motion_frames,references,None))
                    assert lite_save(pg)==changed
                    enter_pro(pg,changed,11,drv)
                    pro_frame=drv.capture("10-pro-same-art")
                    cross=coarse(pro_frame,changed_frame)
                    tid(pg,"undo").click()
                    undone=drv.save();assert body(undone)==body(initial)
                    restored=drv.capture("11-pro-shared-undo")
                    undo_coarse=coarse(restored,base)
                    tid(pg,"redo").click();redone=drv.save();assert body(redone)==body(changed)
                    same_pixels(pro_frame,drv.capture("12-pro-redo"))
                    # Verify actual mapped parameter effect separately; removal
                    # should alter fixed-time pixels while other data stays intact.
                    rain=fx(redone,"rain")
                    tid(pg,"layer-"+rain["id"]).click()
                    mapping=next(m for m in redone["audioMappings"] if m["target"]["layerId"]==rain["id"])
                    # v0.9-C2 observed actual mapping remove lives in native
                    # collapsed details. Use the user's real summary control.
                    details=tid(pg,"editor").locator(".mapping-controls")
                    expect(details).to_be_visible()
                    if not details.evaluate("el=>el.open"):
                        details.locator("summary").click()
                    remove=tid(pg,"remove-mapping-"+mapping["id"])
                    expect(remove).to_be_visible()
                    remove.click()
                    removed=drv.save()
                    expected=copy.deepcopy(redone);expected["audioMappings"]=[m for m in redone["audioMappings"] if m["id"]!=mapping["id"]]
                    assert body(removed)==body(expected)
                    no_map=drv.capture("13-pro-no-audio-mapping")
                    mapped_delta=actual_delta(pro_frame,no_map)
                    tid(pg,"undo").click()
                    final=drv.save();assert body(final)==body(redone)
                    same_pixels(pro_frame,drv.capture("14-pro-mapping-restored"))
                    with pg.expect_download(timeout=60000) as event:tid(pg,"download-project").click()
                    bundle=song_out/"15-song-custom.musecanvas";event.value.save_as(str(bundle))
                    parsed=parse_bundle(bundle)
                    assert parsed["manifest"]["project"]==final
                    assert set(parsed["records"])=={digest(art),digest(fxfiles["low"])}
                    st=snapshot(pg);validate_blobs(st,[art,fxfiles["low"]])
                    stores=pg.evaluate("()=>({local:Object.entries(localStorage),session:Object.entries(sessionStorage)})")
                    for secret in (songqa.TEXT_KEY,songqa.IMAGE_KEY,songqa.TEXT_MODEL,songqa.IMAGE_MODEL,mock.text_url,mock.image_url):
                        assert secret not in json.dumps({"store":st,"values":stores}) and secret.encode() not in bundle.read_bytes(),"Provider config persisted"
                    pg.reload();expect(tid(pg,"home")).to_be_visible(timeout=45000)
                    tid(pg,"mode-pro").click();tid(pg,"open-"+final["id"]).click()
                    expect(tid(pg,"editor")).to_be_visible(timeout=45000);xqa.wait_canvas(pg)
                    assert drv.save()==final
                    assert abs(float(tid(pg,"timeline-seek").input_value())-11)<=.002
                    replay=same_pixels(pro_frame,drv.capture("16-song-reopened"))
                    enter_lite(pg,final,11);reopen_lite=drv.capture("17-song-reopened-lite")
                    assert coarse(reopen_lite,pro_frame)<=12
                    assert mock.counts()==n,"Unexpected extra provider calls after initial approvals"
                    return {"provenance":"CONTROLLED LOOPBACK MOCK; fixed recipe and synthetic raster, NOT actual provider output",
                            "realProviderTextVerified":False,"realProviderImageQualityVerified":False,
                            "measuredProfileVerification":measured,"textApproval":text,"imageApproval":image_req,
                            "imageSHA256":digest(art),"independentRecipe":project_proof,"actualDuration":actual_song_duration,"media":asset_proof,
                            "actualLitePlayPosition":sampled_time,"nativeTimeDelta":time_delta,
                            "actualLiteSliderOpacity":.2,"actualSliderDelta":slider_delta,"pngSHA256":digest(path),
                            "pngNativeMAE":export_mae,"realLiteAnimatedWebP":motion_info,
                            "sameProjectCrossModeMAE":cross,"undoCrossModeMAE":undo_coarse,
                            "mappedAudioPixelDelta":mapped_delta,"reopenedNativeReplay":replay,
                            "portableSHA256":parsed["sha256"],"requestCountsTextImageOptions":mock.counts()}
                except Exception:
                    if pg:
                        try:pg.screenshot(path=str(song_out/"failure-actual-song.png"),timeout=10000)
                        except Exception:pass
                    raise
                finally:
                    write_json(song_out/"mock-protocol-evidence.json",
                               {"realThirdPartyCalls":0,"posts":mock.safe_log(),"preflights":mock.preflights,
                                "provenance":"Independent loopback fixture protocol, not AI inference."})
                    if ctx2:ctx2.close()
                    mock.close()

            try:
                if args.retry_song_only:
                    # Same full stage14 condition sequence, fresh dedicated
                    # project/profile; no access to first-chain state or prior
                    # browser artifacts. The prior evidence is not re-run.
                    step(14,song_work)
                else:
                    for i,fn in enumerate((create,effects,scenes,text_order,keyframes,local_assistant,modes,
                                           save,reload_work,png,webp,html,portable,song_work),1):
                        if i>=10:
                            driver.textid=state["textId"]
                        step(i,fn)
                assert not result["pageErrors"],result["pageErrors"]
                assert not result["unexpectedRequests"],result["unexpectedRequests"]
                # Shader/graphics failures cannot be disguised as successful UI.
                severe=[m for m in result["console"] if m["type"]=="error"]
                assert not severe,severe
                result["status"]="PASS_SONG_RETRY_ONLY" if args.retry_song_only else "PASS_WORKFLOW_ONLY"
            except Exception:
                try:screenshot("failure-actual-page")
                except Exception:pass
                result.update(status="FAIL",runnerTraceback=traceback.format_exc())
                for s in result["steps"]:
                    if s["status"]=="NOT_RUN":s["status"]="BLOCKED"
            finally:
                ctx.close()
                browser.close()
    except KeyboardInterrupt:
        result["status"]="INTERRUPTED"
        for rec in result["steps"]:
            if rec["status"] in ("RUNNING","NOT_RUN"):rec["status"]="UNVERIFIED"
    except Exception:
        result.update(status="UNVERIFIED_RUNNER_BLOCKED",runnerTraceback=traceback.format_exc())
        for rec in result["steps"]:
            if rec["status"] in ("RUNNING","NOT_RUN"):rec["status"]="UNVERIFIED"
    finally:
        try:
            server.shutdown();server.server_close()
            after=freeze_manifest(dist)
            write_json(out/"dist-manifest-after.json",after)
            result["distUnchanged"]=after==frozen
            if after!=frozen:result["status"]="INVALID_CHANGED_CANDIDATE"
        finally:
            result["elapsedSeconds"]=time.monotonic()-script_start
            result["evidenceSHA256"]={str(p.relative_to(out)):digest(p) for p in sorted(out.rglob("*"))
                                      if p.is_file() and p.name!="result.json"}
            flush()
    print(json.dumps({"status":result["status"],"steps":[(s["id"],s["status"]) for s in result["steps"]],
                      "result":str(out/"result.json")},ensure_ascii=False))
    return 0 if result["status"] in ("PASS_WORKFLOW_ONLY","PASS_SONG_RETRY_ONLY") else 1 if result["status"]=="FAIL" else 2


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    mode=cli.add_mutually_exclusive_group(required=True)
    mode.add_argument("--plan-only",action="store_true")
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
    cli.add_argument("--retry-song-only",action="store_true",help="Complete independent fresh stage14 only after authenticated same-F run with 01–13 PASS and known stage14 harness TypeError; no scoring from unexecuted steps.")
    cli.add_argument("--prior-run",type=Path,help="Original full run result.json, verified before a targeted stage14 retry.")
    args=cli.parse_args()
    if args.plan_only:
        print(json.dumps({"status":"PLAN_ONLY_NOT_RUN","steps":PLAN,"score":None},ensure_ascii=False,indent=2))
        return 0
    for name in ("dist","output","candidate","commit","chromium","expect_js","expect_css"):
        if not getattr(args,name):cli.error("--execute requires --"+name.replace("_","-"))
    if args.retry_song_only != bool(args.prior_run):cli.error("--retry-song-only requires --prior-run and vice versa")
    if not all(SHA.fullmatch(getattr(args,n)) for n in ("expect_js","expect_css")):
        cli.error("expected exact SHA-256 digests (64 hex digits)")
    if not re.fullmatch(r"[0-9a-fA-F]{40,64}",args.commit):
        cli.error("expected exact commit digest, not mutable branch")
    if not Path(args.chromium).is_file() or not (args.dist/"index.html").is_file():
        cli.error("explicit frozen index.html and actual Chromium executable paths required")
    return run(args)


if __name__=="__main__":
    sys.exit(main())
