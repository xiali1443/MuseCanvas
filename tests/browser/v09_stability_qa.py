#!/usr/bin/env python3
"""MuseCanvas v0.9 independent stability/performance QA against a frozen dist.

No production imports, APIs or state setters. Real local HTML entry and user-facing
controls. Native-probe JS is confined to an isolated Chromium test profile; a
separate performance case has no API monkeypatches. Submission rate != monitor FPS.
Only QA-created fixtures are used. Nothing runs without --execute.
"""
from __future__ import annotations

import argparse
import base64
from contextlib import contextmanager
import functools
import hashlib
import http.server
import io
import json
import math
import os
import platform
from pathlib import Path
import re
import statistics
import sys
import threading
import time
import traceback
from typing import Any
from urllib.parse import urlsplit

import numpy as np
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect, TimeoutError as PlaywrightTimeout
from browser_evidence import freeze_manifest
from storage_evidence import snapshot as storage_snapshot, validate_blobs

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "acceptance"))
from fixture_oracle import create as generate_oracle

TEMPLATES = ("luminous-reef", "afterglow-highway", "bloom-within",
             "two-moons", "starry-reverie", "vinyl-memories")
EFFECTS = ("rain", "snow", "fireflies", "petals", "bokeh", "grain", "ripple", "stars",
           "spectrum", "edge-glow", "dynamic-light", "meteors", "fog", "aurora", "dust")
STACK = ("rain", "fireflies", "dynamic-light")
VIEWPORTS = ((1366, 768), (1440, 900), (1920, 1080), (2560, 1440), (390, 844))
ASPECTS = {"0": (1920, 1080), "1": (1440, 1440), "2": (1080, 1920), "3": (1080, 1350)}
REQUIRED_CASES = ("soak", "stress", "modes", "uploads", "benchmark", "clock", "recovery", "layout")
MiB = 1024 * 1024
LIMITS = {
    "soakSeconds": 1800, "switches": 54, "effectAddDeleteCycles": 30,
    "undoRedoPairs": 12, "benchmarkWindowMs": 5000,
    "modeRoundTrips": 12, "modeSwitchCount": 24, "modePauseHoldToleranceSec": .012,
    "modeNativePauseAnchorToleranceSec": .15, "modeHoldObservationMs": 400,
    "AVTargetMs": 80, "minClockSamplesPerSegment": 12,
    "clockCalibrationMaxMs": 20, "maxSampleReadMs": 45, "bpmRelativeError": .03,
    "heapRetainedGrowthFloorBytes": 32 * MiB, "heapRetainedGrowthRatio": .50,
    "domNodesGrowthFloor": 200, "domNodesGrowthRatio": .30,
    "eventListenersGrowthFloor": 100, "eventListenersGrowthRatio": .30,
    "webGLHandleGrowthFloor": 8, "webGLHandleGrowthRatio": .25,
    "sameFrameMaxMaeByte": .08,
    "minResponsiveControlPx": 24,  # report small control, not proof of WCAG compliance
}


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def json_write(path: Path, data: Any):
    """Atomic evidence save; never claim an interrupted case finished."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    tmp.replace(path)


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fingerprint_png(raw: bytes) -> dict:
    with Image.open(io.BytesIO(raw)) as im:
        im.load()
        ar = np.asarray(im.convert("RGB"), dtype=np.float32)
        return {"width": im.width, "height": im.height, "sha256png": hashlib.sha256(raw).hexdigest(),
                "sha256rgb": hashlib.sha256(ar.astype(np.uint8).tobytes()).hexdigest(),
                "stdRGB": float(ar.std()), "contrastP95P5": float(np.percentile(ar, 95) - np.percentile(ar, 5))}


def pixel_mae(a: Path, b: Path) -> float:
    with Image.open(a) as x, Image.open(b) as y:
        aa, bb = np.asarray(x.convert("RGB"), dtype=np.int16), np.asarray(y.convert("RGB"), dtype=np.int16)
        assert aa.shape == bb.shape, (aa.shape, bb.shape)
        return float(np.abs(aa-bb).mean())


def tid(page, name):
    return page.get_by_test_id(name)


def action(page, name):
    tid(page, name).click()


def canvas_state(page):
    return tid(page, "live-canvas").evaluate("""c=>({w:c.width,h:c.height,connected:c.isConnected,
      count:Number(c.dataset.renderFrameCount||0),mode:c.dataset.rendererMode,art:c.dataset.artStatus,
      quality:c.dataset.renderQuality,motion:c.dataset.renderMotion,hidden:document.hidden,
      ready:c.closest('.live-canvas-host')?.dataset.renderReady,rect:{w:c.getBoundingClientRect().width,h:c.getBoundingClientRect().height},
      viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,performanceTimeMs:performance.now()})""")


def ready(page):
    expect(page.locator(".live-canvas-host")).to_have_attribute("data-render-ready", "true", timeout=60000)
    expect(tid(page, "live-canvas")).to_be_visible(timeout=60000)
    page.wait_for_function("""()=>{const c=document.querySelector('[data-testid=live-canvas]');
      return c&&c.width>31&&c.height>31&&Number(c.dataset.renderFrameCount)>0}""", timeout=45000)
    return canvas_state(page)


def wait_draw(page, before, timeout=20000):
    page.wait_for_function("""n=>Number(document.querySelector('[data-testid=live-canvas]')?.dataset.renderFrameCount)>n""",
                           arg=before, timeout=timeout)


def capture(page, path: Path):
    state=ready(page)
    raw=tid(page, "live-canvas").evaluate("c=>c.toDataURL('image/png')")
    assert raw.startswith("data:image/png;base64,")
    data=base64.b64decode(raw.split(",", 1)[1]); path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(data)
    meta=fingerprint_png(data)
    assert (meta["width"],meta["height"])==(state["w"],state["h"])
    assert meta["contrastP95P5"]>10 or meta["stdRGB"]>10, (path.name,meta)
    return {"file":path.name,"canvas":state,**meta}


def range_text(value):
    """Canonical ordinary decimal for Playwright range input HTML normalization."""
    text=format(float(value),".8f").rstrip("0").rstrip(".")
    return "0" if text in ("","-0") else text


def seek(page, t):
    field=tid(page,"timeline-seek")
    before=float(field.input_value()); frames=canvas_state(page)["count"]
    advancing=playing(page);started=time.monotonic()
    field.fill(range_text(t))
    tid(page,"live-canvas").scroll_into_view_if_needed()
    # A running playhead may advance naturally during this real UI action.
    # Paused seeking retains the strict millisecond tolerance.
    actual=float(field.input_value())
    tolerance=max(.03,time.monotonic()-started+.08) if advancing else .003
    assert abs(actual-t)<tolerance,(actual,t,advancing,tolerance)
    if abs(before-t)>.001: wait_draw(page,frames)
    return ready(page)


def playing(page):
    return tid(page,"play-pause").get_attribute("aria-label") == "暂停"


def play(page):
    if not playing(page): action(page,"play-pause")
    expect(tid(page,"play-pause")).to_have_attribute("aria-label","暂停",timeout=12000)


def pause(page):
    if playing(page): action(page,"play-pause")
    expect(tid(page,"play-pause")).to_have_attribute("aria-label","播放",timeout=12000)


def loop_on(page):
    if tid(page,"loop").get_attribute("aria-pressed")!="true": action(page,"loop")
    expect(tid(page,"loop")).to_have_attribute("aria-pressed","true")


def quality(page,value):
    control=page.get_by_label("预览画质",exact=True); control.select_option(value)
    expect(tid(page,"live-canvas")).to_have_attribute("data-render-quality",value,timeout=20000)
    return ready(page)


def state_project(page,pid=None):
    state=storage_snapshot(page); heads=state["heads"]
    assert heads, "no saved projects"
    if pid is None:
        assert len(heads)==1,heads
        h=heads[0]
    else:
        h=next(item for item in heads if item["id"]==pid)
    row=next(item for item in state["revisions"] if item["id"]==h["id"] and item["revision"]==h["revision"])
    return h,row["project"],state


def saved(page,pid=None):
    expect(tid(page,"save-status")).to_contain_text("已保存",timeout=45000)
    return state_project(page,pid)


def wait_stored(page,predicate,timeout=40):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        st=storage_snapshot(page)
        try:
            if predicate(st): return st
        except (StopIteration,KeyError,IndexError): pass
        page.wait_for_timeout(180)
    raise AssertionError("persisted state did not meet requested predicate")


def new_creation(page,base):
    if tid(page,"editor").count():
        pause(page)
        page.get_by_role("button",name="返回首页",exact=True).click()
        expect(tid(page,"home")).to_be_visible()
    else:
        page.goto(base, wait_until="domcontentloaded")
        expect(tid(page,"home")).to_be_visible(timeout=30000)
    action(page,"start-creation")
    expect(tid(page,"creation")).to_be_visible()


def upload_audio(page,path):
    tid(page,"audio-upload").set_input_files(str(path.resolve()))
    expect(page.locator(".material-drop").filter(has=tid(page,"audio-upload"))).to_contain_text(path.name,timeout=60000)
    expect(tid(page,"analysis-result")).to_contain_text("已完成",timeout=90000)
    expect(page.locator(".analysis-stats")).to_be_visible()
    return page.locator(".analysis-stats").inner_text()


def upload_image(page,path):
    tid(page,"image-upload").set_input_files(str(path.resolve()))
    expect(page.locator(".material-photo")).to_have_attribute("alt",path.name,timeout=30000)
    return page.locator(".material-photo").evaluate("i=>({w:i.naturalWidth,h:i.naturalHeight})")


def enter(page,title):
    tid(page,"project-title").fill(title)
    action(page,"enter-editor")
    expect(tid(page,"editor")).to_be_visible(timeout=60000)
    return ready(page)


def new_project(page,base,scene,title,audio=None,image=None):
    new_creation(page,base)
    if image: upload_image(page,image)
    else:
        tid(page,"draft-template").select_option(scene)
        expect(tid(page,"draft-template")).to_have_value(scene)
    if audio: upload_audio(page,audio)
    return enter(page,title)


def choose_template(page, template):
    control=tid(page,"switch-scene")
    if page.get_by_role("navigation",name="移动编辑面板").is_visible():
        page.get_by_role("button",name="图层与特效",exact=True).click()
    old=control.input_value(); before=canvas_state(page)["count"]; start=time.monotonic()
    control.select_option(template)
    expect(control).to_have_value(template)
    if old!=template: wait_draw(page,before,60000)
    out=ready(page)
    assert out["mode"]=="webgl2" and out["art"]=="approved", out
    return {"template":template,"previousTemplate":old,"uiReadyElapsedMs":(time.monotonic()-start)*1000,**out}


def layers(page):
    # Actual layer list button IDs, not guessed names or internals.
    return page.locator('[data-testid^="layer-"].layer-select').evaluate_all("xs=>xs.map(x=>x.dataset.testid)")


def add_effect(page,name):
    if page.get_by_role("navigation",name="移动编辑面板").is_visible():
        page.get_by_role("button",name="图层与特效",exact=True).click()
    before=layers(page);n=canvas_state(page)["count"]
    action(page,"effects-tab");action(page,"add-"+name)
    page.wait_for_function("""old=>document.querySelectorAll('[data-testid^=layer-].layer-select').length===old+1""",arg=len(before))
    tid(page,"live-canvas").scroll_into_view_if_needed();wait_draw(page,n)
    after=layers(page);ids=set(after)-set(before)
    assert len(ids)==1, (before,after)
    return ids.pop()


def remove_effect(page,lid):
    if page.get_by_role("navigation",name="移动编辑面板").is_visible():
        page.get_by_role("button",name="图层与特效",exact=True).click()
    before=layers(page); n=canvas_state(page)["count"]
    action(page,lid)
    if page.get_by_role("navigation",name="移动编辑面板").is_visible():
        page.get_by_role("button",name="参数调整",exact=True).click()
    action(page,"remove-layer");tid(page,"live-canvas").scroll_into_view_if_needed();wait_draw(page,n)
    expect(tid(page,lid)).to_have_count(0)
    assert len(layers(page))==len(before)-1,(before,layers(page))


def inspector_input(page,name,value):
    loc=tid(page,name);loc.fill(str(value));loc.press("Tab")


def set_transform(page,key,value):
    inspector_input(page,"transform-"+key,value)


def get_quality_renderer(page):
    # Diagnostic read on the already-created product WebGL context only. No
    # throwaway GL canvas (would pollute resource count).
    return tid(page,"live-canvas").evaluate("""c=>{if(c.dataset.rendererMode!=='webgl2')return {backend:c.dataset.rendererMode};
      const gl=c.getContext('webgl2');if(!gl)return {backend:'unavailable'};
      const d=gl.getExtension('WEBGL_debug_renderer_info');
      return {backend:'webgl2',renderer:d?gl.getParameter(d.UNMASKED_RENDERER_WEBGL):null,
      vendor:d?gl.getParameter(d.UNMASKED_VENDOR_WEBGL):null,version:gl.getParameter(gl.VERSION),
      maxTextureSize:gl.getParameter(gl.MAX_TEXTURE_SIZE),
      maxFramebufferSize:gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
      attrs:gl.getContextAttributes()};}""")


def percentile(values,p):
    if not values: return None
    return float(np.percentile(np.array(values,dtype=float),p))


def interval_summary(times):
    if len(times)<2:return {"sampleCount":len(times),"p95Ms":None,"p99Ms":None,"low1PercentInverseMs":None}
    ds=[b-a for a,b in zip(times,times[1:]) if b>a]
    if not ds: return {"sampleCount":len(times),"p95Ms":None,"p99Ms":None,"low1PercentInverseMs":None}
    worst=sorted(ds,reverse=True)[:max(1,math.ceil(len(ds)*.01))]
    return {"sampleCount":len(times),"intervalCount":len(ds),"meanMs":statistics.fmean(ds),
            "p95Ms":percentile(ds,95),"p99Ms":percentile(ds,99),"maxMs":max(ds),
            "gt16_7ms":sum(v>16.7 for v in ds),"gt33_3ms":sum(v>33.3 for v in ds),
            "low1PercentInverseMs":1000/statistics.fmean(worst)}


BENCH_WINDOW = r"""ms=>new Promise(resolve=>{
  const canvas=document.querySelector('[data-testid=live-canvas]'), start=performance.now(),
    n0=Number(canvas.dataset.renderFrameCount), events=[], raf=[], longTasks=[];
  let last=n0, requestId=0, po=null;const tick=t=>{raf.push(t);requestId=requestAnimationFrame(tick)};
  const observer=new MutationObserver(()=>{const n=Number(canvas.dataset.renderFrameCount);
    if(n!==last){events.push({at:performance.now(),count:n,delta:n-last});last=n}});
  observer.observe(canvas,{attributes:true,attributeFilter:['data-render-frame-count']});
  try{po=new PerformanceObserver(list=>{for(const e of list.getEntries())if(e.startTime>=start)longTasks.push({start:e.startTime,duration:e.duration})});
    po.observe({entryTypes:['longtask']});}catch{po=null;}
  requestId=requestAnimationFrame(tick);
  setTimeout(()=>{cancelAnimationFrame(requestId);observer.disconnect();po?.disconnect();const end=performance.now();
    resolve({start,end,n0,n1:Number(canvas.dataset.renderFrameCount),events,raf,longTasks,longTaskApiObserved:!!po,
      hidden:document.hidden,visibility:document.visibilityState,canvasConnected:canvas.isConnected,
      ready:canvas.closest('.live-canvas-host')?.dataset.renderReady,viewport:[canvas.width,canvas.height],
      mode:canvas.dataset.rendererMode,quality:canvas.dataset.renderQuality,motion:canvas.dataset.renderMotion});
  },ms);
})"""


def benchmark_window(page,ms):
    raw=page.evaluate(BENCH_WINDOW,ms)
    duration=(raw["end"]-raw["start"])/1000
    assert duration>=ms/1000-.020,raw["end"]
    assert raw["canvasConnected"] and not raw["hidden"] and raw["ready"]=="true",raw
    count=raw["n1"]-raw["n0"]
    assert count>0,(count,duration)
    assert all(e["delta"]>=1 for e in raw["events"]), "render count reset during window"
    return {"wallSeconds":duration,"completedRenderAtCountDelta":count,
            "applicationRenderSubmissionsPerSecond":count/duration,
            "domObservationEventCount":len(raw["events"]),
            "coalescedUnobservedSubmissions":count-len(raw["events"]),
            "domCounterDeliveryIntervals":interval_summary([e["at"] for e in raw["events"]]),
            "rafCallbackIntervals":interval_summary(raw["raf"]),
            "raw":raw,"physicalDisplayFps":"UNVERIFIED",
            "caveat":"renderFrameCount increments on app renderAt completion; it is not GPU completion, browser compositor presentation or display refresh."}


def vm_info(pid):
    try:
        result={}
        for l in Path(f"/proc/{pid}/smaps_rollup").read_text().splitlines():
            m=re.match(r"^(Rss|Pss|Private_Clean|Private_Dirty|SwapPss):\s+(\d+)\s+kB",l)
            if m:result[m.group(1)+"Bytes"]=int(m.group(2))*1024
        return result or None
    except (OSError,ValueError):
        return None


def maybe_cdp(session,method,params=None):
    try: return session.send(method,params or {})
    except Exception as exc:return {"unavailable":str(exc)[:400]}


def raw_memory(page,session,browser_session,*,gc=False):
    if gc:
        gc_result=maybe_cdp(session,"HeapProfiler.collectGarbage")
        page.wait_for_timeout(300)
    else:gc_result=None
    heap=maybe_cdp(session,"Runtime.getHeapUsage")
    dom=maybe_cdp(session,"Memory.getDOMCounters")
    perf=maybe_cdp(session,"Performance.getMetrics")
    metrics={m["name"]:m["value"] for m in perf.get("metrics",[]) if m["name"] in
             ("JSHeapUsedSize","JSHeapTotalSize","Nodes","JSEventListeners","TaskDuration","ScriptDuration","LayoutDuration","LayoutCount","RecalcStyleCount")}
    processes=maybe_cdp(browser_session,"SystemInfo.getProcessInfo")
    plist=[]
    for item in processes.get("processInfo",[]):
        p=int(item["id"]);plist.append({"pid":p,"type":item.get("type"),"cpuTimeSec":item.get("cpuTime"),"procSmapsRollup":vm_info(p)})
    valid_processes=[i for i in plist if i["procSmapsRollup"] is not None]
    pss=(sum(i["procSmapsRollup"].get("PssBytes",0) for i in valid_processes)
         if valid_processes and len(valid_processes)==len(plist) and all("PssBytes" in i["procSmapsRollup"] for i in valid_processes) else None)
    observed=page.evaluate("()=>window.__museV09NativeProbe?.snapshot()??null")
    webgl=[]
    if observed:
        for row in observed["contextRecords"]:
            if row["reachable"] and row["contextLost"] is False and row["connected"] is True and row["canvasTestId"]=="live-canvas":webgl.append(row)
    counts={k:sum(row["liveEstimate"][k] for row in webgl) for k in webgl[0]["liveEstimate"]} if webgl else {}
    required_api=("createBuffer","deleteBuffer","createTexture","deleteTexture","createProgram","deleteProgram")
    patch_names=[p.rsplit(".",1)[-1] for p in (observed or {}).get("patched",[])]
    coverage=(bool(webgl) and all(x in patch_names for x in required_api) and
              all(sum(r["created"].get(kind,0) for r in webgl)>0 for kind in ("buffer","texture","program"))) if observed else None
    detached=[r for r in (observed or {}).get("contextRecords",[]) if r["reachable"] and r["connected"] is False and r["contextLost"] is False]
    return {"atWallMonotonic":time.monotonic(),"forcedGc":gc,
            "gcResult":gc_result,"heapUsage":heap,"domCounters":dom,"performanceMetrics":metrics,
            "productGlHandleEstimate":counts or None,"nativeCoreHandleCoverage":coverage,
            "activeConnectedProductGlContexts":len(webgl) if observed and observed["weakRefSupported"] else None,
            "reachableDetachedUnlostGlContexts":len(detached) if observed and observed["weakRefSupported"] else None,
            "nativeProbe":observed,"processes":plist,"processInfoUnavailable":processes.get("unavailable"),
            "sumPssBytesAvailableAllListed":pss,"pssCoverage":{"available":len(valid_processes),"total":len(plist)},
            "caveat":"PSS/RSS are OS process memory incl. shared/cached allocations, not VRAM. Live handle counts are page-thread create/delete estimates; no object retention by probe."}


def leak_series(rows):
    """Predeclared conservative trend guard; not a proof of leak-free VRAM."""
    if len(rows)<4:return {"passed":None,"reason":"need warm matched baseline + at least three checkpoints"}
    if any(not r.get("forcedGc") or (r.get("gcResult") or {}).get("unavailable") for r in rows):
        heap_ok=False
    else:heap_ok=True
    details=[]
    def evaluate(name,path,floor,ratio,valid=True):
        vals=[path(row) for row in rows]
        if not valid or any(v is None or not math.isfinite(v) for v in vals):
            return {"name":name,"passed":None,"values":vals,"reason":"unavailable/unmatched checkpoint metric"}
        threshold=max(floor,abs(vals[0])*ratio)
        # Terminal growth alone or a single cache step is not sufficient to
        # label a sustained leak. Last 3 checkpoints must retain growth and
        # continue rising by >threshold/4 across that final span.
        retained=vals[-1]-vals[0]
        final=vals[-3:]
        sustained=all(a<=b for a,b in zip(final,final[1:])) and final[-1]-final[0] > threshold/4
        large_growth=retained>threshold
        fail=large_growth and sustained
        decision=False if fail else None if large_growth else True
        return {"name":name,"passed":decision,"values":vals,"retainedDelta":retained,
                "growthGuard":threshold,"sustainedLastThree":sustained,
                "note":"Persistent growth without continued upward trend remains inconclusive (cache/allocator vs leak); sustained growth breaches the investigation gate. No physical memory/VRAM conclusion."}
    details.append(evaluate("post-GC JS heap used",lambda r:r["heapUsage"].get("usedSize"),LIMITS["heapRetainedGrowthFloorBytes"],LIMITS["heapRetainedGrowthRatio"],heap_ok))
    details.append(evaluate("post-GC DOM nodes",lambda r:r["domCounters"].get("nodes"),LIMITS["domNodesGrowthFloor"],LIMITS["domNodesGrowthRatio"],heap_ok))
    details.append(evaluate("post-GC event listeners",lambda r:r["domCounters"].get("jsEventListeners"),LIMITS["eventListenersGrowthFloor"],LIMITS["eventListenersGrowthRatio"],heap_ok))
    coverage=all(r.get("nativeCoreHandleCoverage") is True for r in rows)
    if not coverage:
        details.append({"name":"native core allocation/deletion hook coverage","passed":None,"reason":"core create/delete hooks not confirmed with real nonzero buffer, texture and program observations at all checkpoints"})
    else:
        details.append({"name":"native core allocation/deletion hook coverage","passed":True})
    if not rows[0]["productGlHandleEstimate"]:
        details.append({"name":"active product GL allocation/deletion counters","passed":None,"reason":"no active connected instrumented product context at matched baseline"})
    elif any((r.get("activeConnectedProductGlContexts")!=1 for r in rows)):
        details.append({"name":"active product GL matched context count","passed":None,"reason":"not a single connected WebGL product context at every checkpoint"})
    else:
        details.append({"name":"active product GL matched context count","passed":True,"value":1})
    for kind in (rows[0]["productGlHandleEstimate"] or {}):
        details.append(evaluate("active product explicit GL "+kind,lambda r:(r["productGlHandleEstimate"] or {}).get(kind),
                                LIMITS["webGLHandleGrowthFloor"],LIMITS["webGLHandleGrowthRatio"],coverage))
    details.append(evaluate("reachable detached unlost contexts",lambda r:r["reachableDetachedUnlostGlContexts"],2,0))
    if any(row["nativeProbe"] and (row["nativeProbe"]["overflowContexts"] or row["nativeProbe"]["overflowAudio"]) for row in rows):
        details.append({"name":"native observer capacity","passed":None,"reason":"observer capacity exceeded"})
    if any(x["passed"] is False for x in details):overall=False
    elif any(x["passed"] is None for x in details):overall=None
    else:overall=True
    return {"passed":overall,"metrics":details,"physicalGpuMemory":"UNVERIFIED"}


def prepare_fixtures(folder):
    meta=generate_oracle(folder)
    # Additional independently authored visuals for replacement and clock.
    sizes=((640,360),(513,321),(800,450))
    colors=((30,110,170),(145,63,91),(35,146,80))
    for i,(size,color) in enumerate(zip(sizes,colors)):
        im=Image.new("RGB",size,color);d=ImageDraw.Draw(im)
        w,h=size;d.rectangle((w//4,h//4,w*3//4,h*3//4),fill=(245-i*20,180,70+i*50))
        d.ellipse((15,15,min(w/3,h/3),min(w/3,h/3)),fill=(40,15+i*80,125))
        ext=("png","jpg","webp")[i];im.save(folder/f"upload-{i}.{ext}")
    Image.new("RGBA",(640,360),(8,12,16,255)).save(folder/"clock-bg.png")
    # Uniform bright magenta square; centre estimated from a horizontal line
    # through its mapped geometry. No other magenta in the background.
    Image.new("RGBA",(96,96),(255,0,255,255)).save(folder/"clock-marker.png")
    extra=[p for p in folder.iterdir() if p.name.startswith(("upload-","clock-"))]
    meta["v09AdditionalImages"]=[{"file":p.name,"sha256":sha(p),"size":list(Image.open(p).size)} for p in extra]
    json_write(folder/"v09-fixture-oracle.json",meta)
    return meta


class Run:
    def __init__(self,args,base,manifest):
        self.a=args;self.base=base;self.manifest=manifest;self.folder=args.output
        self.report={
            "schema":"musecanvas.v09-independent-software-QA/1",
            "candidate":args.candidate,"dist":str(args.dist.name),"distManifest":manifest,
            "startedUtc":utc_now(),"status":"RUNNING","selectedCases":args.cases,
            "requiredCases":list(REQUIRED_CASES),"limits":LIMITS,"checks":[],"cases":{},
            "environment":{"platform":platform.platform(),"python":platform.python_version(),
                           "logicalCpuCount":os.cpu_count(),"headless":not args.headed,
                           "softwareGLRequested":args.software_gl,"chromiumExecutable":args.chromium},
            "physicalHardware":{"displayFps":"UNVERIFIED (no display presentation measurement)",
                                "gpuVram":"UNVERIFIED (no physical GPU allocation measurement)",
                                "speakerToDisplaySync":"UNVERIFIED (no synchronized mic/photodiode or external capture)"},
            "notes":["All media are QA-created, local-only. No product imports/state setters.",
                     "Named checks are predeclared engineering gates. Physical hardware targets are not inferred from CDP or software frames.",
                     "Runtime logs and screenshot observations may require independent visual grading."]
        }
        self.fixtures=self.folder/"fixtures";self.oracle=prepare_fixtures(self.fixtures)
        self.report["fixtureManifestSha256"]=sha(self.fixtures/"v09-fixture-oracle.json")
        self.save()
    def save(self):
        json_write(self.folder/"result.json",self.report)
    def check(self,case,name,passed,detail=None):
        assert passed in (True,False,None)
        self.report["checks"].append({"case":case,"name":name,"passed":passed,"detail":detail})
        print(json.dumps({"case":case,"check":name,"passed":passed},ensure_ascii=False),flush=True)
        self.save()
    def ok(self,case,name,detail=None):
        self.check(case,name,True,detail)
    def unverified(self,case,name,detail):
        self.check(case,name,None,detail)
    def status(self):
        return {"cases":self.report["cases"],"checksPassed":sum(c["passed"] is True for c in self.report["checks"]),
                "checksFailed":sum(c["passed"] is False for c in self.report["checks"]),
                "checksUnverified":sum(c["passed"] is None for c in self.report["checks"]),
                "scope":"Software evidence only, never an unconditional 1.0 release score."}
    @contextmanager
    def browser(self,pw,case,viewport=(1440,900),native=False,mobile=False):
        launch_args=["--no-sandbox"]
        if self.a.software_gl:launch_args += ["--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"]
        kw={"headless":not self.a.headed,"args":launch_args}
        if self.a.chromium:kw["executable_path"]=self.a.chromium
        b=pw.chromium.launch(**kw)
        bs=b.new_browser_cdp_session()
        info=maybe_cdp(bs,"SystemInfo.getInfo")
        env={"browserVersion":b.version,"gpuDevicesAvailableFromCdp":(info.get("gpu") or {}).get("devices"),
             "cdpGpuInfoUnavailable":info.get("unavailable"),"headless":not self.a.headed,"nativeProbe":native,
             "viewport":list(viewport),"DPR":1,"mobileEmulation":mobile}
        ctx=b.new_context(viewport={"width":viewport[0],"height":viewport[1]},device_scale_factor=1,
                          is_mobile=mobile,has_touch=mobile,accept_downloads=True)
        ctx.set_default_timeout(30000)
        if native:ctx.add_init_script(path=str(HERE/"v09_native_probe.js"))
        logs={"externalAttempted":[],"pageErrors":[],"consoleErrors":[],"crashes":[],"downloads":[],"phase":"normal"}
        # Entire suite served on a private loopback HTTP origin. Block actual
        # egress, retaining attempted destinations as QA-only evidence.
        host=urlsplit(self.base).netloc
        def route_handler(route):
            url=route.request.url;s=urlsplit(url)
            if s.scheme in ("blob","data","about") or (s.scheme=="http" and s.netloc==host):route.continue_()
            else:logs["externalAttempted"].append({"url":url[:500],"phase":logs["phase"]});route.abort()
        ctx.route("**/*",route_handler)
        page=ctx.new_page()
        page.on("pageerror",lambda e:logs["pageErrors"].append({"message":str(e)[:2000],"phase":logs["phase"]}))
        page.on("console",lambda m:logs["consoleErrors"].append({"message":m.text[:2000],"phase":logs["phase"]}) if m.type=="error" else None)
        page.on("crash",lambda *_:logs["crashes"].append({"phase":logs["phase"],"time":time.monotonic()}))
        page.on("download",lambda d:logs["downloads"].append({"name":d.suggested_filename,"phase":logs["phase"],"time":time.monotonic()}))
        session=ctx.new_cdp_session(page)
        maybe_cdp(session,"Performance.enable")
        try:
            yield b,ctx,page,session,bs,logs,env
        finally:
            try:env["userAgent"]=page.evaluate("navigator.userAgent")
            except Exception:pass
            key=case+("-"+"x".join(map(str,viewport)) if case=="layout" else "")
            out=self.folder/case
            json_write(out/f"browser-{key}.json",{"environment":env,"logs":logs})
            # Controlled WEBGL_lose_context injection may log a known GL context
            # loss error. Only the explicit phase and matching message allowed.
            unexpected_console=[e for e in logs["consoleErrors"] if not
                                (e["phase"]=="controlled-context-loss" and re.search(r"context.*lost|lost.*context|CONTEXT_LOST_WEBGL",e["message"],re.I))]
            clean=not (logs["externalAttempted"] or logs["pageErrors"] or logs["crashes"] or unexpected_console)
            self.check(case,key+" runtime/egress",clean,{**logs,"unexpectedConsoleErrors":unexpected_console})
            try:session.detach()
            except Exception:pass
            try:bs.detach()
            except Exception:pass
            try:ctx.close()
            finally:b.close()
    def get_fixture(self,name):
        p=self.fixtures/name
        assert p.is_file(),p.name
        return p


def utc_now():
    from datetime import datetime,timezone
    return datetime.now(timezone.utc).isoformat()


def export_select(page,label,value):
    # Nested native select: accessible label can include its option text.
    # Match the actual visible label in the real dialog, and exactly one select.
    loc=tid(page,"export-dialog").locator("label").filter(has_text=label).locator("select")
    expect(loc).to_have_count(1);expect(loc).to_be_visible();loc.select_option(value);expect(loc).to_have_value(value)


def record_download(page,folder,kind,name,seconds=1):
    action(page,"export-open");expect(tid(page,"export-dialog")).to_be_visible()
    action(page,"export-format-"+kind)
    if kind in ("gif","webp"):
        for key,label,val in [("gif-start","开始（秒）","2"),("gif-duration","时长（秒）",str(seconds))]:
            loc=tid(page,key)
            if loc.count()==0:loc=page.get_by_label(label,exact=True)
            expect(loc).to_be_visible();loc.fill(val)
        # Explicit settings by actual label; avoid relying on changing defaults.
        export_select(page,"帧率","10")
        export_select(page,"长边","480")
    with page.expect_download(timeout=180000) as promise:action(page,"download-artwork")
    path=folder/f"{name}.{kind}";promise.value.save_as(str(path))
    expect(tid(page,"export-success")).to_be_visible(timeout=180000)
    specs=page.locator(".export-info").inner_text()
    page.get_by_role("button",name="关闭导出",exact=True).click()
    with Image.open(path) as im:
        im.load();expected={"gif":"GIF","webp":"WEBP","png":"PNG","jpg":"JPEG"}[kind]
        assert im.format==expected,(kind,im.format)
        meta={"format":im.format,"dimensions":list(im.size),"bytes":path.stat().st_size,"sha256":sha(path),
              "uiSpecs":specs}
        if kind in ("gif","webp"):
            assert getattr(im,"is_animated",False) and im.n_frames>=2,(kind,im.n_frames)
            actual_sizes=[];durations=[];distinct=set();loop=im.info.get("loop")
            for i in range(im.n_frames):
                im.seek(i);rgba=im.convert("RGBA");rgba.load();actual_sizes.append(list(rgba.size))
                durations.append(im.info.get("duration"));distinct.add(hashlib.sha256(rgba.tobytes()).hexdigest())
            # Pillow's WebP duration is populated after load(), not guaranteed
            # after seek() alone. Missing timing = NOT VERIFIED, not a silent pass.
            assert all(isinstance(d,(int,float)) and d>0 for d in durations),durations
            duration=sum(durations)
            lo,hi=seconds*1000-150,seconds*1000+150
            assert lo<=duration<=hi and len(distinct)>=2 and loop==0,(duration,len(distinct),loop)
            assert all(s==[480,270] for s in actual_sizes),actual_sizes
            meta.update({"frames":im.n_frames,"loop":loop,"durationsMs":durations,"durationMs":duration,"distinctFrames":len(distinct)})
    ready(page)
    return meta


def real_export_cancel(page,logs,kind="gif",seconds=12):
    action(page,"export-open");action(page,"export-format-"+kind)
    for key,label,val in [("gif-start","开始（秒）","0"),("gif-duration","时长（秒）",str(seconds))]:
        loc=tid(page,key)
        if loc.count()==0:loc=page.get_by_label(label,exact=True)
        loc.fill(val)
    export_select(page,"帧率","15")
    export_select(page,"长边","720")
    count=len(logs["downloads"]);logs["phase"]="cancel-export"
    started=time.monotonic()
    action(page,"download-artwork")
    expect(tid(page,"export-progress")).to_be_visible(timeout=15000)
    progress_before=tid(page,"export-progress").inner_text()
    # No artificial network or worker delay; actual export progress/active
    # state must be visible, then cancel through the real user control.
    action(page,"cancel-export")
    expect(tid(page,"export-progress")).not_to_be_visible(timeout=40000)
    if tid(page,"export-dialog").is_visible():
        expect(tid(page,"export-dialog")).to_contain_text("已取消",timeout=20000)
        page.get_by_role("button",name="关闭导出",exact=True).click()
    expect(tid(page,"export-dialog")).not_to_be_visible(timeout=15000)
    page.wait_for_timeout(1500)
    assert len(logs["downloads"])==count,logs["downloads"][count:]
    ready(page);expect(tid(page,"export-open")).to_be_enabled()
    logs["phase"]="normal"
    return {"kind":kind,"configuredSeconds":seconds,"progressBeforeCancel":progress_before,
            "wallElapsedMs":(time.monotonic()-started)*1000,"noDownloadObservedWindowMs":1500,
            "caveat":"Next completed real export is additionally required to demonstrate recovery. A finite window cannot prove absence of all future latent events."}


def case_stress(run,pw):
    c="stress";out=run.folder/c;out.mkdir(exist_ok=True)
    with run.browser(pw,c,(1440,900),native=True) as (_,ctx,page,cdp,bs,logs,env):
        new_project(page,run.base,TEMPLATES[0],"QA v09 stress",audio=run.get_fixture("rhythm-120bpm.wav"))
        quality(page,"balanced");seek(page,3.1)
        env["actualRenderer"]=get_quality_renderer(page)
        assert env["actualRenderer"]["backend"]=="webgl2"
        assert all(x in tid(page,"switch-scene").locator("option").evaluate_all("xs=>xs.map(x=>x.value)") for x in TEMPLATES)
        # Warm all scenes and effects before comparing matched-workload memory.
        for scene in (*TEMPLATES[1:],TEMPLATES[0]):choose_template(page,scene)
        for e in EFFECTS:remove_effect(page,add_effect(page,e))
        seek(page,3.1);reference=out/"reference-frame.png";ref_meta=capture(page,reference)
        head,project,st=saved(page);pid=head["id"]
        assert not [l for l in project["layers"] if l["kind"]=="effect"]
        switches=[];memory=[]
        def checkpoint(label):
            pause(page);seek(page,3.1);s=ready(page);assert tid(page,"switch-scene").input_value()==TEMPLATES[0]
            # Match actual inspector selection as well as the rendered load.
            # C2 had one UI-only-looking DOM step after the first switch. Its
            # original UNVERIFIED result is retained. Select the sole scene
            # through real UI at every new checkpoint before native GC.
            sole=layers(page);assert len(sole)==1;action(page,sole[0])
            expect(tid(page,sole[0])).to_have_attribute("aria-pressed","true")
            assert s["w"]==ref_meta["width"] and s["h"]==ref_meta["height"]
            h,p,db=saved(page,pid)
            assert len([l for l in p["layers"] if l["kind"]=="effect"])==0
            assert len([r for r in db["revisions"] if r["id"]==pid])<=8,"revision retention regression"
            row=raw_memory(page,cdp,bs,gc=True)
            row.update({"label":label,"canvas":s,"template":TEMPLATES[0],"effectCount":0,"savedRevision":h["revision"],
                        "matchedInspectorSelectedLayerTestId":sole[0],"actualIdb":{"heads":len(db["heads"]),"retainedRevisions":len([r for r in db["revisions"] if r["id"]==pid]),
                                     "blobCount":len(db["blobs"]),"blobBytes":sum(b["actualBytes"] or 0 for b in db["blobs"])}})
            memory.append(row);json_write(out/"memory-checkpoints.json",memory)
            cp=out/f"checkpoint-{label}.png";capture(page,cp);err=pixel_mae(reference,cp)
            assert err<=LIMITS["sameFrameMaxMaeByte"],(label,err)
            return err
        checkpoint("warm")
        for count in range(1,55):
            target=TEMPLATES[count%len(TEMPLATES)];state=choose_template(page,target)
            switches.append({"sequence":count,**state})
            # At least one actual framebuffer per six-scene run and use matched
            # reference frame at memory checkpoints, not an arbitrary scene.
            if count<=6:
                frame=out/f"switch-{count:02d}-{target}.png";capture(page,frame)
            if count%12==0 or count==54:checkpoint("switch-"+str(count))
            json_write(out/"switches.json",switches)
        assert len(switches)==54 and all(s["previousTemplate"]!=s["template"] for s in switches)
        run.ok(c,"54 real successful template switches over six scenes",
               {"count":len(switches),"templates":sorted({s["template"] for s in switches}),
                "uiReadyElapsedP50Ms":percentile([s["uiReadyElapsedMs"] for s in switches],50),
                "uiReadyElapsedP95Ms":percentile([s["uiReadyElapsedMs"] for s in switches],95)})
        cycles=[]
        for cycle in range(2):
            for e in EFFECTS:
                lid=add_effect(page,e);assert lid in layers(page);remove_effect(page,lid)
                cycles.append({"cycle":cycle+1,"effect":e,"layerId":lid})
            checkpoint("effect-pass-"+str(cycle+1))
        assert len(cycles)==30
        json_write(out/"add-delete-cycles.json",cycles)
        run.ok(c,"30 actual add/delete cycles covering all 15 effects",{"cycles":cycles})
        # Real undo/redo pairs maintain original authored/rendered state.
        for i in range(12):
            n=canvas_state(page)["count"];action(page,"undo");wait_draw(page,n)
            assert len(layers(page))==2,("undo effect deletion",layers(page))
            n=canvas_state(page)["count"];action(page,"redo");wait_draw(page,n)
            assert len(layers(page))==1,("redo effect deletion",layers(page))
        checkpoint("undo-redo-12")
        run.ok(c,"12 actual undo/redo pairs and matched framebuffer recovery")
        export_event_baseline=len(logs["downloads"])
        run.ok(c,"completed actual dynamic GIF #1",record_download(page,out,"gif","actual-gif-1"))
        checkpoint("gif1")
        run.ok(c,"completed actual animated WebP #1",record_download(page,out,"webp","actual-webp-1"))
        checkpoint("webp1")
        run.ok(c,"real active dynamic export cancelled",real_export_cancel(page,logs))
        checkpoint("cancelled")
        run.ok(c,"completed actual dynamic GIF after cancellation",record_download(page,out,"gif","actual-gif-2"))
        checkpoint("gif2")
        run.ok(c,"completed second actual animated WebP",record_download(page,out,"webp","actual-webp-2"))
        checkpoint("webp2")
        page.wait_for_timeout(2500)
        assert len(logs["downloads"])==export_event_baseline+4,logs["downloads"]
        run.ok(c,"exactly four completed downloads across two GIFs/two WebPs and one cancellation",
               {"downloadEvents":logs["downloads"][export_event_baseline:]})
        # Compare only homogeneous phase subsets. Interspersed phases have
        # different cache pressure/history and are also shown but not merged
        # into the exact matched recent-trend test.
        switch_result=leak_series(memory[:6])  # warm + 12,24,36,48,54
        later_result=leak_series(memory[5:])
        run.check(c,"matched scene post-GC heap/DOM/native resource trend (switches)",switch_result["passed"],switch_result)
        run.check(c,"matched scene post-GC heap/DOM/native resource trend (edit/export)",later_result["passed"],later_result)
        st=storage_snapshot(page);run.ok(c,"actual saved asset byte integrity",validate_blobs(st,[run.get_fixture("rhythm-120bpm.wav")]))
        run.unverified(c,"physical VRAM release","WebGL API counts, actual context loss and reachability, and OS PSS are not driver VRAM byte observations.")



def mode_retirement(old_id, snapshot, *, after_gc=False):
    """Disposition of the old *observed* context; never a VRAM assertion."""
    if old_id is None or not snapshot or not snapshot.get("weakRefSupported") or snapshot.get("overflowContexts"):
        return {"contextId":old_id,"passed":None,"reason":"native observer unavailable or incomplete"}
    old=next((row for row in snapshot["contextRecords"] if row["id"]==old_id),None)
    if old is None:
        return {"contextId":old_id,"passed":None,"reason":"old observed context record missing"}
    handles=sum(old["liveEstimate"].values())
    state={"contextId":old_id,"connected":old["connected"],"reachable":old["reachable"],
           "contextLost":old["contextLost"],"lostEvents":old["lostSeen"],
           "created":old["created"],"deleted":old["deleted"],"liveEstimate":old["liveEstimate"],
           "invalidatedOnLoss":old["invalidatedOnLoss"],"afterGc":after_gc}
    if old["connected"] is True:
        return {**state,"passed":False,"reason":"old renderer still attached after mode change"}
    if old["reachable"] is False:
        return {**state,"passed":True,"reason":"old context no longer weakly reachable"}
    if old["contextLost"] is True:
        return {**state,"passed":True,"reason":"old native context explicitly or actually lost"}
    if old["reachable"] is True and old["contextLost"] is False and old["connected"] is False:
        if after_gc and handles>0:
            return {**state,"passed":False,"reason":"detached, unlost old context retains explicit handles at matched GC checkpoint"}
        return {**state,"passed":None,"reason":"old context retained but not lost; inspect subsequent matched GC; no native retirement proof yet"}
    return {**state,"passed":None,"reason":"old context disposition not observable"}


def active_context_ids(snap):
    if not snap or not snap.get("weakRefSupported") or snap.get("overflowContexts"):return None
    return [r["id"] for r in snap["contextRecords"] if r["reachable"] is True and
            r["connected"] is True and r["contextLost"] is False and r["canvasTestId"]=="live-canvas"]


def case_modes(run,pw):
    """Repeated real mode remounts alongside, not inside, the uninterrupted soak.

    Lite/Pro intentionally pauses on each transition.  Keeping a separate case
    preserves the original 1800s of continuous source playback with no pauses.
    """
    c="modes";out=run.folder/c;out.mkdir(exist_ok=True)
    with run.browser(pw,c,(1440,900),native=True) as (_,ctx,page,cdp,bs,logs,env):
        page.goto(run.base,wait_until="domcontentloaded");expect(tid(page,"home")).to_be_visible()
        action(page,"mode-pro");expect(tid(page,"mode-pro")).to_have_attribute("aria-pressed","true")
        action(page,"start-creation");expect(tid(page,"creation")).to_have_attribute("data-creation-mode","pro")
        tid(page,"draft-template").select_option(TEMPLATES[0])
        audio=run.get_fixture("rhythm-120bpm.wav");upload_audio(page,audio)
        title="QA v09 same project mode remounts";enter(page,title)
        quality(page,"balanced")
        for effect in STACK:add_effect(page,effect)
        action(page,"save-project")
        def baseline_saved(st):
            if len(st["heads"])!=1:return False
            h=st["heads"][0]
            p=next(row["project"] for row in st["revisions"] if row["id"]==h["id"] and row["revision"]==h["revision"])
            return len([l for l in p["layers"] if l["kind"]=="effect"])==len(STACK)
        wait_stored(page,baseline_saved)
        head,project,initial=saved(page);pid=head["id"]
        assert project["audioAssetId"] and project["title"]==title and project["duration"]>=16
        assert sorted(l["effectId"] for l in project["layers"] if l["kind"]=="effect")==sorted(STACK)
        env["actualRenderer"]=get_quality_renderer(page);assert env["actualRenderer"]["backend"]=="webgl2"
        baseline_content_sha=hashlib.sha256(json.dumps(project,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
        json_write(out/"baseline-persisted.json",{"head":head,"project":project,"sha256":baseline_content_sha,
                                                  "assets":validate_blobs(initial,[audio])})

        # Observe the actual *trusted* user activation at event capture time;
        # this is a read-only listener and does not pause, set transport,
        # dispatch events, retain DOM nodes, or call product code.
        page.evaluate("""()=>{const rows=[];Object.defineProperty(window,'__museV09ModeClicks',{value:rows});
          document.addEventListener('click',e=>{
            const b=e.target.closest?.('[data-testid="pro-switch-lite"],[data-testid="lite-switch-pro"]');
            if(!b)return;const pro=b.dataset.testid==='pro-switch-lite';
            const range=document.querySelector('[data-testid="'+(pro?'timeline-seek':'lite-seek')+'"]');
            const play=document.querySelector('[data-testid="'+(pro?'play-pause':'lite-play')+'"]');
            rows.push({modeFrom:pro?'pro':'lite',trusted:e.isTrusted,detail:e.detail,
              atPerformanceMs:performance.now(),uiTime:range?Number(range.value):null,
              playing:play?.getAttribute('aria-label')==='暂停',
              audioClock:window.__museV09NativeProbe?.samplingClock()??null});
          },{capture:true});}""")
        switches=[];warmup=[];retired=[];memory={"pro":[],"lite":[]};checkpoints=[];references={}
        native_topology=[]
        def ui_mode():return "lite" if tid(page,"lite-studio").count() else "pro"
        def player(mode):return tid(page,"lite-play" if mode=="lite" else "play-pause")
        def field(mode):return tid(page,"lite-seek" if mode=="lite" else "timeline-seek")
        def get_clock():return page.evaluate("()=>window.__museV09NativeProbe.samplingClock()")
        def get_probe():return page.evaluate("()=>window.__museV09NativeProbe.snapshot()")
        def mode_ready(mode):
            expect(tid(page,"lite-studio" if mode=="lite" else "editor")).to_be_visible(timeout=60000)
            expect(tid(page,"editor" if mode=="lite" else "lite-studio")).to_have_count(0)
            expect(tid(page,"live-canvas")).to_have_count(1)
            s=ready(page);assert s["mode"]=="webgl2" and s["art"]=="approved" and s["connected"] and not s["hidden"],s
            return s
        def same_project(mode):
            expect(tid(page,"lite-save-status" if mode=="lite" else "save-status")).to_contain_text("已保存",timeout=45000)
            h,p,st=state_project(page,pid)
            assert len(st["heads"])==1 and h["revision"]==head["revision"] and p==project,(h,head,p["revision"])
            assert len([x for x in st["revisions"] if x["id"]==pid])<=8
            if mode=="lite":
                expect(tid(page,"lite-studio")).to_have_attribute("data-project-id",pid)
                expect(tid(page,"lite-studio")).to_have_attribute("data-revision",str(head["revision"]))
            else:
                assert len(layers(page))==len(project["layers"]),(layers(page),project["layers"])
                expect(page.get_by_label("作品名称",exact=True)).to_have_value(title)
            return {"id":pid,"revision":h["revision"],"projectContentSha256":baseline_content_sha,
                    "storedHeads":len(st["heads"]),"retainedRevisions":len([x for x in st["revisions"] if x["id"]==pid])}
        def mode_seek(mode,t):
            expect(player(mode)).to_have_attribute("aria-label","播放")
            n=canvas_state(page)["count"];old=float(field(mode).input_value());field(mode).fill(range_text(t))
            page.wait_for_function("""arg=>Math.abs(Number(document.querySelector('[data-testid="'+arg[0]+'"]').value)-arg[1])<.003""",
                                   arg=["lite-seek" if mode=="lite" else "timeline-seek",t])
            if abs(old-t)>.003:wait_draw(page,n)
            return mode_ready(mode)
        def topology(probe):
            ids=active_context_ids(probe)
            if ids is not None:assert len(ids)==1,{"activeConnectedProductContexts":ids}
            return ids[0] if ids else None
        def checkpoint(mode,label):
            mode_seek(mode,3.1);stored=same_project(mode)
            shot=out/f"{mode}-{label}-reference.png";meta=capture(page,shot)
            if mode not in references:references[mode]=shot
            err=pixel_mae(references[mode],shot);assert err<=LIMITS["sameFrameMaxMaeByte"],(mode,label,err)
            row=raw_memory(page,cdp,bs,gc=True)
            row.update({"mode":mode,"label":label,"storedProject":stored,"canvas":mode_ready(mode),"sameModeReferenceMaeBytes":err})
            memory[mode].append(row)
            probe=row["nativeProbe"];active=topology(probe)
            retirement=[mode_retirement(context,probe,after_gc=True) for context in retired]
            row["retiredContexts"]=retirement
            checks={"label":label,"mode":mode,"activeNativeContextId":active,"retiredContexts":retirement,
                    "sameModeReferenceMaeBytes":err,"actualFrameSHA256":meta["sha256rgb"]}
            checkpoints.append(checks)
            json_write(out/"memory-checkpoints.json",memory);json_write(out/"retirement-checkpoints.json",checkpoints)
            # A native resource that remains detached, usable and retaining
            # observed handles after real GC is a tangible investigation gate.
            assert not any(x["passed"] is False for x in retirement),checks
        def change(target, label, *, active=False, keyboard=False, warm=False):
            old_mode=ui_mode();assert target!=old_mode
            # Same project remains loaded; exercise its real source/transport.
            t=2.1+(len(switches)%5)*.7;mode_seek(old_mode,t)
            before_ctx_probe=get_probe();old_ctx=topology(before_ctx_probe)
            before_count=canvas_state(page)["count"]
            if active:
                player(old_mode).click();expect(player(old_mode)).to_have_attribute("aria-label","暂停",timeout=15000)
                page.wait_for_function("""arg=>Number(document.querySelector('[data-testid="'+arg[0]+'"]').value)>arg[1]+.15&&
                   window.__museV09NativeProbe.samplingClock().available""",
                   arg=["lite-seek" if old_mode=="lite" else "timeline-seek",t],timeout=15000)
                assert canvas_state(page)["count"]>before_count
            else:assert not get_clock()["available"],"paused mode unexpectedly has active native source"
            before_time=float(field(old_mode).input_value());clk=get_clock()
            before_clicks=page.evaluate("window.__museV09ModeClicks.length")
            button=tid(page,"lite-switch-pro" if target=="pro" else "pro-switch-lite")
            start=time.monotonic()
            if keyboard:
                button.focus();expect(button).to_be_focused();button.press("Enter")
            else:button.click()
            click_done=time.monotonic();s=mode_ready(target);ready_done=time.monotonic()
            expect(player(target)).to_have_attribute("aria-label","播放",timeout=10000)
            events=page.evaluate("window.__museV09ModeClicks")
            assert len(events)==before_clicks+1,events[-3:]
            event=events[-1]
            assert event["trusted"] and event["modeFrom"]==old_mode and event["playing"]==active,event
            assert (event["detail"]==0)==keyboard,(keyboard,event)
            held=float(field(target).input_value())
            # Active pre-switch boundary uses independent native logical clock
            # at the trusted activation, not stale UI or time to finish GPU
            # preparation. This is a transport resume/hold sanity bound (not
            # the dedicated 80 ms audio/visual output comparison).
            if active:
                anchor=event["audioClock"];assert anchor and anchor["available"],event
                assert anchor["sourceId"]==clk["sourceId"] and anchor["activeSources"]==1,(anchor,clk)
                assert abs(held-anchor["logicalMediaTime"])<=LIMITS["modeNativePauseAnchorToleranceSec"],(anchor,held)
                assert held>=event["uiTime"]-.015,(held,event)
            else:
                assert abs(held-event["uiTime"])<=LIMITS["modePauseHoldToleranceSec"],(held,event)
            page.wait_for_timeout(LIMITS["modeHoldObservationMs"])
            held_after=float(field(target).input_value());clock_after=get_clock()
            assert abs(held_after-held)<=LIMITS["modePauseHoldToleranceSec"] and not clock_after["available"],(held,held_after,clock_after)
            stored=same_project(target)
            after_probe=get_probe();new_ctx=topology(after_probe)
            if old_ctx is not None and new_ctx is not None:assert new_ctx!=old_ctx,"mode remount did not retire previous native context"
            retirement=mode_retirement(old_ctx,after_probe)
            assert retirement["passed"] is not False,retirement
            if old_ctx is not None:retired.append(old_ctx)
            native_topology.append(old_ctx is not None and new_ctx is not None)
            # Actual framebuffer in each mode, not a screenshot, private state
            # read, static preview, reused old image or mock renderer.
            frame=capture(page,out/f"{label}-{target}-actual-frame.png")
            row={"label":label,"warmup":warm,"modeFrom":old_mode,"modeTo":target,
                 "userActivation":"keyboard-Enter" if keyboard else "mouse-click","actualTrustedClick":event,
                 "beforeActionUiTimeSec":before_time,"heldTimeSec":held,"heldAfter400msSec":held_after,
                 "preActionNativeClock":clk,"nativeClockAfterHeld":clock_after,
                 "clickWallMs":(click_done-start)*1000,"readyWallMs":(ready_done-start)*1000,
                 "previousNativeContextId":old_ctx,"currentNativeContextId":new_ctx,"oldContextAtReady":retirement,
                 "currentCanvas":s,"frame":frame,"storedProject":stored}
            (warmup if warm else switches).append(row)
            json_write(out/"mode-switches.json",{"warmup":warmup,"measured":switches})
        # One uncounted warm-up roundtrip establishes per-mode images and
        # matched checkpoints; PRO and LITE can have different backing sizes.
        change("lite","warm-lite",warm=True);checkpoint("lite","warm")
        change("pro","warm-pro",warm=True);checkpoint("pro","warm")
        for pair in range(1,LIMITS["modeRoundTrips"]+1):
            for target in ("lite","pro"):
                active=(pair%4>=2) ^ (target=="pro")
                keyboard=(pair+(target=="pro"))%2==0
                change(target,f"pair-{pair:02d}-{target}",active=active,keyboard=keyboard)
                if pair%3==0:checkpoint(target,f"pair-{pair:02d}")
        assert len(switches)==LIMITS["modeSwitchCount"] and ui_mode()=="pro"
        assert sum(r["actualTrustedClick"]["playing"] for r in switches)==12
        assert sum(r["userActivation"]=="keyboard-Enter" for r in switches)==12
        assert all(r["modeFrom"]!=r["modeTo"] and r["modeTo"]==("lite" if i%2==0 else "pro") for i,r in enumerate(switches))
        final=same_project("pro");st=storage_snapshot(page)
        run.ok(c,"24 actual measured mode switches / 12 Lite→Pro round-trips (warm-up excluded), ending Pro",
               {"count":len(switches),"activeAudioAtUserActivation":12,"pausedAtActivation":12,"actualKeyboardEnterActivations":12,
                "finalProject":final,"assets":validate_blobs(st,[audio]),"readyTimeP95Ms":percentile([s["readyWallMs"] for s in switches],95)})
        run.ok(c,"shared persisted project ID/revision/content, native playing pause/position and real framebuffer at every switch",
               {"sameModeReferenceCheckpoints":len(checkpoints),"holdToleranceSeconds":LIMITS["modePauseHoldToleranceSec"],
                "nativeLogicalAnchorToleranceSec":LIMITS["modeNativePauseAnchorToleranceSec"],
                "scope":"Mode switches intentionally pause; audio clock here verifies transport, not 80ms output A/V."})
        all_retirements=[x for cp in checkpoints for x in cp["retiredContexts"]]
        endings={x["contextId"]:x for x in all_retirements}  # last actual matched GC observation per old context
        native_pass=(all(native_topology) and len(endings)==len(retired) and all(x["passed"] is True for x in endings.values()))
        run.check(c,"one actual connected WebGL context and observable retirement of prior mode renderers at matched GC checkpoints",
                  True if native_pass else None,{"retiredContextCount":len(retired),"lastObservationsPerContext":list(endings.values()),
                                                "nativeProbeObservedAllTransitions":all(native_topology),
                                                "scope":"Weakly unreachable or context lost != physical VRAM bytes"})
        for mode in ("pro","lite"):
            report=leak_series(memory[mode]);run.check(c,f"{mode} matched-load JS heap/DOM/WebGL handle retention trend",report["passed"],report)
        run.unverified(c,"physical GPU resource release across mode switches","Native API lifecycle and matched GC/DOM/process evidence not physical driver deallocation.")


def case_soak(run,pw):
    c="soak";out=run.folder/c;out.mkdir(exist_ok=True)
    seconds=run.a.diagnostic_soak_seconds or LIMITS["soakSeconds"]
    with run.browser(pw,c,(1440,900),native=True) as (_,ctx,page,cdp,bs,logs,env):
        # One visible real scene with three continuously enabled independent
        # layers and original synthetic looping audio; no fake idle screen.
        new_project(page,run.base,"luminous-reef","QA v09 continuous playback",audio=run.get_fixture("rhythm-120bpm.wav"))
        quality(page,"balanced")
        for e in STACK:add_effect(page,e)
        assert len(layers(page))==4
        capture(page,out/"soak-start.png");env["actualRenderer"]=get_quality_renderer(page)
        loop_on(page);pause(page);seek(page,0.0)
        before=raw_memory(page,cdp,bs,gc=True)
        # Both baseline and terminal snapshot are paused at the same visible
        # time and workload. Continuous playback itself is never manually GC'd.
        play(page);start=time.monotonic();start_perf=page.evaluate("performance.now()")
        samples=[];prev_state=canvas_state(page);prev_time=float(tid(page,"timeline-seek").input_value())
        started_clock=page.evaluate("()=>window.__museV09NativeProbe.samplingClock()")
        assert started_clock["available"] and started_clock["loop"],started_clock
        last_memory=-120;expected_next=min(15,seconds)
        while True:
            remaining=expected_next-(time.monotonic()-start)
            if remaining>0:page.wait_for_timeout(round(remaining*1000))
            now=time.monotonic();elapsed=now-start
            state=canvas_state(page);t=float(tid(page,"timeline-seek").input_value())
            clock=page.evaluate("()=>window.__museV09NativeProbe.samplingClock()")
            item={"elapsedWallSeconds":elapsed,"canvas":state,"uiTimeSec":t,"audioClock":clock,
                  "playing":playing(page),"previousUiTimeSec":prev_time,
                  "completedRenderAtDelta":state["count"]-prev_state["count"],
                  "sampleWindowSec":elapsed-(samples[-1]["elapsedWallSeconds"] if samples else 0)}
            item["submissionsPerSecond"]=item["completedRenderAtDelta"]/max(.001,item["sampleWindowSec"])
            item["gate"]=(not state["hidden"] and state["ready"]=="true" and state["mode"]=="webgl2" and
                          state["w"]==prev_state["w"] and state["h"]==prev_state["h"] and
                          item["completedRenderAtDelta"]>0 and item["playing"] and clock["available"] and clock["loop"] and item["sampleWindowSec"]<=30)
            if elapsed-last_memory>=120 or elapsed>=seconds:
                # No intentional GC or manual pause in the continuous run.
                item["memory"]=raw_memory(page,cdp,bs,gc=False);last_memory=elapsed
            samples.append(item);json_write(out/"soak-samples.json",samples)
            assert item["gate"],{"status":"interrupted or unhealthy continuous playback", "sample":item}
            # Native buffer source should remain same across the continuously
            # looping period (no user seek); UI wraps observed separately.
            assert clock["sourceId"]==started_clock["sourceId"],"audio source unexpectedly restarted during uninterrupted loop"
            prev_state=state;prev_time=t
            if elapsed>=seconds:break
            expected_next=min(seconds,expected_next+15)
        end=time.monotonic()
        observed_visibility=page.evaluate("()=>window.__museV09NativeProbe.snapshot().visibility")
        assert not any(v["hidden"] and v["at"]>=start_perf for v in observed_visibility),observed_visibility
        pause(page);capture(page,out/"soak-end-before-reset.png")
        seek(page,0)
        after=raw_memory(page,cdp,bs,gc=True)
        capture(page,out/"soak-end.png")
        result={"durationActualWallSeconds":end-start,"targetSeconds":LIMITS["soakSeconds"],
                "sampleCount":len(samples),"sourceId":started_clock["sourceId"],
                "allObservedSamplesPlayingVisibleReady":all(x["gate"] for x in samples),
                "loopWrapWitnessCount":sum(b["uiTimeSec"]<a["uiTimeSec"]-1 for a,b in zip(samples,samples[1:])),
                "totalObservedRenderAtDelta":sum(x["completedRenderAtDelta"] for x in samples),
                "meanAppSubmissionsPerSecond":sum(x["completedRenderAtDelta"] for x in samples)/(samples[-1]["elapsedWallSeconds"]),
                "lowest15secObservedSubmissionRate":min(x["submissionsPerSecond"] for x in samples),
                "memoryBeforePlayingPausedAtZeroAfterForcedGc":before,"memoryAfterPausedAtZeroAfterForcedGc":after,
                "nativeVisibilityEvents":observed_visibility,
                "pairedHeapUsedBytesDelta":(after["heapUsage"]["usedSize"]-before["heapUsage"]["usedSize"] if "usedSize" in after["heapUsage"] and "usedSize" in before["heapUsage"] else None),
                "caveat":"At most 15-second visible health samples; no claim of all individual frames presented, no artificial pause or simulated time."}
        json_write(out/"soak-summary.json",result)
        if seconds==1800:
            assert result["durationActualWallSeconds"]>=1800 and result["loopWrapWitnessCount"]>=20,result
            run.ok(c,"full 30 minutes continuous visible looping actual app playback",result)
        else:run.unverified(c,"full 30-minute requirement",{"diagnosticOnlyDurationSeconds":result["durationActualWallSeconds"]})


def case_uploads(run,pw):
    c="uploads";out=run.folder/c;out.mkdir(exist_ok=True)
    with run.browser(pw,c,(1366,768),native=True) as (_,ctx,page,cdp,bs,logs,env):
        new_creation(page,run.base)
        bpm_rows=[]
        for bpm in (60,90,120,150):
            f=run.get_fixture(f"rhythm-{bpm}bpm.wav")
            ui=upload_audio(page,f);m=re.search(r"(\d+)\s*BPM",ui)
            assert m, (bpm,ui)
            observed=int(m.group(1));err=abs(observed-bpm)/bpm
            row={"expectedBpm":bpm,"observedIntegerUiBpm":observed,"relativeError":err,
                 "fixtureSha256":sha(f),"actualUi":ui}
            bpm_rows.append(row);run.check(c,f"actual imported WAV BPM {bpm}",err<=LIMITS["bpmRelativeError"],row)
        silent=upload_audio(page,run.get_fixture("silence.wav"))
        run.check(c,"actual silence does not invent BPM/confidence",
                  "不确定" in silent and re.search(r"可信度\s*0%",silent) is not None,silent)
        for band,freq,pos in (("low",65,0),("mid",800,1),("high",6000,2)):
            ui=upload_audio(page,run.get_fixture(f"tone-{band}-{freq}hz.wav"))
            m=re.search(r"(\d+)\s*/\s*(\d+)\s*/\s*(\d+)%",ui);assert m,ui
            balance=list(map(int,m.groups()));run.check(c,f"actual independent {band} tone dominates declared band",balance[pos]>=80,{"percent":balance,"ui":ui})
        # Real energy-step WAV uploaded and visibly decoded. Per-segment
        # causal visual response is covered by independent scene/audio suites;
        # this long/stability case records actual high-energy candidate output.
        step=upload_audio(page,run.get_fixture("energy-step.wav"))
        run.ok(c,"energy-step local audio analyzed",step)
        paths=[run.get_fixture("upload-0.png"),run.get_fixture("upload-1.jpg"),run.get_fixture("upload-2.webp")]
        observed=[]
        for p in paths:
            size=upload_image(page,p)
            with Image.open(p) as im:assert size=={"w":im.width,"h":im.height},(p.name,size)
            observed.append({"file":p.name,"sha256":sha(p),**size})
        # Submit final of repeated replacement inputs and inspect actual persisted
        # asset records. Old transient selections must not become final project's media.
        audio_a=run.get_fixture("rhythm-90bpm.wav");upload_audio(page,audio_a)
        enter(page,"QA v09 uploads A")
        h_a,p_a,st=saved(page)
        run.ok(c,"actual multiple image decoder replacements",observed)
        assert any(x["name"]==paths[-1].name for x in p_a["assets"])
        assert any(x["name"]==audio_a.name and x["id"]==p_a["audioAssetId"] for x in p_a["assets"])
        assert sorted(x["kind"] for x in p_a["assets"])==["audio","image"],p_a["assets"]
        run.ok(c,"final repeated replacement inputs are sole committed image and audio",
               validate_blobs(st,[paths[-1],audio_a]))
        seek(page,3.1);a=out/"project-a.png";capture(page,a)
        env["actualRenderer"]=get_quality_renderer(page)
        # Create two more distinct projects in the same real tab & storage,
        # exercise audio disposal/recreation through product user navigation.
        for i,bpm in [(1,120),(0,150)]:
            new_creation(page,run.base)
            image=paths[i];music=run.get_fixture(f"rhythm-{bpm}bpm.wav")
            upload_image(page,image);upload_audio(page,music);enter(page,f"QA v09 uploads {bpm}")
            st=wait_stored(page,lambda s:any(h["title"]==f"QA v09 uploads {bpm}" for h in s["heads"]))
            head=next(h for h in st["heads"] if h["title"]==f"QA v09 uploads {bpm}")
            _,project,st=saved(page,head["id"])
            assert any(x["name"]==music.name and x["id"]==project["audioAssetId"] for x in project["assets"])
            assert any(x["name"]==image.name and x["kind"]=="image" for x in project["assets"])
            validate_blobs(st,[image,music])
            play(page);page.wait_for_timeout(450);pause(page)
            run.ok(c,f"new actual image/audio pair {bpm} and playback lifecycle")
        page.get_by_role("button",name="返回首页",exact=True).click()
        expect(tid(page,"home")).to_be_visible()
        action(page,"open-"+h_a["id"]);expect(tid(page,"editor")).to_be_visible(timeout=60000);ready(page)
        seek(page,3.1);b=out/"project-a-restored.png";capture(page,b)
        err=pixel_mae(a,b);assert err<=LIMITS["sameFrameMaxMaeByte"],err
        final=storage_snapshot(page)
        run.ok(c,"three real projects persist exact fixture bytes and prior framebuffer restores",
               {"projectCount":len(final["heads"]),"replayMaeByte":err,**validate_blobs(final,[paths[-1],audio_a])})
        json_write(out/"bpm-result.json",bpm_rows)


def case_benchmark(run,pw):
    c="benchmark";out=run.folder/c;out.mkdir(exist_ok=True)
    with run.browser(pw,c,(1920,1080),native=False) as (_,ctx,page,cdp,bs,logs,env):
        new_project(page,run.base,TEMPLATES[0],"QA v09 render submission observations",
                    audio=run.get_fixture("rhythm-120bpm.wav"))
        env["actualRenderer"]=get_quality_renderer(page)
        loop_on(page);pause(page)
        rows=[];stack_ids={}
        for effect_count in (0,3):
            if effect_count:
                for e in STACK:stack_ids[e]=add_effect(page,e)
            assert len(layers(page))==effect_count+1
            for scene in TEMPLATES:
                choose_template(page,scene)
                for preset in ("balanced","low"):
                    pause(page);quality(page,preset);seek(page,2.0)
                    tid(page,"live-canvas").scroll_into_view_if_needed()
                    play(page);page.wait_for_timeout(400)
                    metrics=benchmark_window(page,LIMITS["benchmarkWindowMs"])
                    pause(page)
                    row={"template":scene,"effectCount":effect_count,"quality":preset,
                         "browserViewport":[1920,1080],"renderer":env["actualRenderer"],**metrics}
                    rows.append(row);json_write(out/"windows.json",rows)
                    print(json.dumps({"case":c,"scene":scene,"effects":effect_count,"quality":preset,
                                      "observedSubmissionsPerSec":row["applicationRenderSubmissionsPerSecond"]}),flush=True)
        assert len(rows)==24
        paired=[]
        for e in (0,3):
            for s in TEMPLATES:
                hi=next(x for x in rows if x["effectCount"]==e and x["template"]==s and x["quality"]=="balanced")
                lo=next(x for x in rows if x["effectCount"]==e and x["template"]==s and x["quality"]=="low")
                whi,hhi=hi["raw"]["viewport"];wlo,hlo=lo["raw"]["viewport"]
                assert wlo*hlo<=whi*hhi and lo["raw"]["quality"]=="low"
                paired.append({"template":s,"effectCount":e,"balancedPixels":whi*hhi,"lowPixels":wlo*hlo,
                               "lowFewerPixels":wlo*hlo<whi*hhi})
        json_write(out/"paired-quality.json",paired)
        run.ok(c,"6 scenes × 2 quality modes × 2 real layer workloads; browser submission windows",
               {"windows":len(rows),"windowSeconds":LIMITS["benchmarkWindowMs"]/1000,
                "columnMeaning":"renderAt submissions/s and DOM/RAF observations: no physical FPS score",
                "renderer":env["actualRenderer"],"rawWindowsFile":"windows.json"})
        run.check(c,"quality mode actually lowers backing pixels in at least one matched viewport",
                  any(p["lowFewerPixels"] for p in paired),paired)
        # Verify quality *controls*, not only label changes. This is separate
        # from the 24 measured time windows, with actual paused native pixels.
        choose_template(page,TEMPLATES[0]);quality(page,"balanced");seek(page,3.1)
        action(page,stack_ids["rain"]);density=tid(page,"param-density")
        expect(density).to_be_enabled();default=density.input_value()
        n=canvas_state(page)["count"];density.fill("0");wait_draw(page,n)
        zero=out/"rain-density-zero.png";capture(page,zero)
        n=canvas_state(page)["count"];density.fill("1");wait_draw(page,n)
        high=out/"rain-density-max.png";capture(page,high)
        diff=pixel_mae(zero,high);assert diff>.005,diff
        n=canvas_state(page)["count"];density.fill(range_text(default));wait_draw(page,n)
        run.ok(c,"real rain particle density control changes frozen rendered output",{"zeroVsMaxRGBMaeByte":diff,"authoredDefault":default})
        seek(page,3.1);normal_a=out/"normal-t3.1.png";capture(page,normal_a)
        seek(page,6.2);normal_b=out/"normal-t6.2.png";capture(page,normal_b)
        normal_delta=pixel_mae(normal_a,normal_b)
        tid(page,"reduce-motion").check()
        expect(tid(page,"live-canvas")).to_have_attribute("data-render-motion","reduced")
        seek(page,3.1);reduced_a=out/"reduced-t3.1.png";capture(page,reduced_a)
        seek(page,6.2);reduced_b=out/"reduced-t6.2.png";capture(page,reduced_b)
        reduced_delta=pixel_mae(reduced_a,reduced_b)
        assert normal_delta>.005 and reduced_delta<=.08,(normal_delta,reduced_delta)
        run.ok(c,"real reduced-motion mode with three basic effects freezes intrinsic animation",
               {"normalT3ToT6RGBMaeByte":normal_delta,"reducedT3ToT6RGBMaeByte":reduced_delta})
        run.unverified(c,"physical normal desktop 60FPS / low-device 30FPS",
                       {"reason":"Browser renderer submission + RAF are not physical monitor presentation. Headless/software cannot certify either hardware target.",
                        "softwareGlRequested":run.a.software_gl,"actualRenderer":env["actualRenderer"]})


CLOCK_ROW = r"""()=>{
 const c=document.querySelector('[data-testid=live-canvas]');
 const probe=window.__museV09NativeProbe;
 if(!c||c.dataset.rendererMode!=='webgl2')return {error:'actual product WebGL2 not available'};
 const gl=c.getContext('webgl2'), data=new Uint8Array(c.width*4);
 const count=Number(c.dataset.renderFrameCount);
 const beforePerf=performance.now(), beforeClock=probe?.samplingClock()??null;
 gl.readPixels(0,Math.round((c.height-1)*.5),c.width,1,gl.RGBA,gl.UNSIGNED_BYTE,data);
 const afterClock=probe?.samplingClock()??null, afterPerf=performance.now();
 let n=0,sum=0,min=c.width,max=-1;
 for(let i=0;i<c.width;i++){
  if(data[i*4]>=220&&data[i*4+1]<=55&&data[i*4+2]>=220){
   n++;sum+=i+.5;min=Math.min(min,i);max=Math.max(max,i);
  }
 }
 // Exactly the native framebuffer; a marker on DOM overlay would not be read.
 return {width:c.width,height:c.height,markerPixelCount:n,markerMin:min,markerMax:max,
   markerCentroid:n?sum/n:null,readWallMs:afterPerf-beforePerf,beforePerf,afterPerf,
   countBefore:count,countAfter:Number(c.dataset.renderFrameCount),
   beforeClock,afterClock,hidden:document.hidden,ready:c.closest('.live-canvas-host')?.dataset.renderReady};
}"""


def marker_time(sample):
    """Independently specified straight-line x(t), logical 1920 px stage."""
    if sample.get("markerCentroid") is None:return None
    x=sample["markerCentroid"]/sample["width"]*1920
    # x=160+(t-1)*200, t from 1 through 9 seconds.
    return (x-160)/200+1


def clock_compare(samples,calibration_ms,label):
    rows=[]
    for s in samples:
        img=marker_time(s);b=s.get("beforeClock") or {};a=s.get("afterClock") or {}
        reasons=[]
        if s.get("hidden") or s.get("ready")!="true":reasons.append("not ready/visible")
        if img is None or s.get("markerPixelCount",0)<4:reasons.append("no adequate independent marker")
        if s.get("countBefore")!=s.get("countAfter"):reasons.append("frame counter changed inside sample")
        if s.get("readWallMs",1e6)>LIMITS["maxSampleReadMs"]:reasons.append("readback bracket too wide")
        if not (a.get("available") and b.get("available")):reasons.append("native active source unavailable")
        if a.get("sourceId")!=b.get("sourceId"):reasons.append("source changed inside read")
        if not (a.get("unitRate") and b.get("unitRate")) or a.get("loop") or b.get("loop"):reasons.append("fixture clock requires unit rate nonloop")
        logic_mid=output_mid=None
        if a.get("available") and b.get("available"):
            logic_mid=(a["logicalMediaTime"]+b["logicalMediaTime"])/2
            if logic_mid<1.15 or logic_mid>8.85:reasons.append("outside calibrated linear interval")
            if a.get("outputEstimateAvailable") and b.get("outputEstimateAvailable"):
                output_mid=(a["estimatedAudibleMediaTime"]+b["estimatedAudibleMediaTime"])/2
        if output_mid is None:reasons.append("getOutputTimestamp estimate unavailable")
        uncertainty=None
        if img is not None and output_mid is not None:
            uncertainty=(abs(a["estimatedAudibleMediaTime"]-b["estimatedAudibleMediaTime"])*500+
                         calibration_ms+ max(a["startBracketMs"],b["startBracketMs"])/2)
        err=(img-output_mid)*1000 if img is not None and output_mid is not None else None
        logical_err=(img-logic_mid)*1000 if img is not None and logic_mid is not None else None
        rows.append({"usable":not reasons,"excludedReasons":reasons,"visualSec":img,
                     "nativeLogicalMediaSec":logic_mid,"nativeOutputEstimatedMediaSec":output_mid,
                     "signedOutputEstimateErrorMs":err,"logicalClockErrorMs":logical_err,
                     "uncertaintyBoundMs":uncertainty,"raw":s})
    usable=[r for r in rows if r["usable"]]
    # Every raw sample retained. If an observed estimate minus uncertainty
    # exceeds target it is a real estimate breach (not a physical measurement).
    definite=[r for r in usable if abs(r["signedOutputEstimateErrorMs"])-r["uncertaintyBoundMs"]>LIMITS["AVTargetMs"]]
    conservative=[abs(r["signedOutputEstimateErrorMs"])+r["uncertaintyBoundMs"] for r in usable]
    covered=len(usable)/max(1,len(rows))
    if definite:passed=False;decision="software output-clock estimate breach outside readback/calibration uncertainty"
    elif len(usable)<LIMITS["minClockSamplesPerSegment"] or covered<.75:
        passed=None;decision="insufficient valid timestamp/readback observations"
    elif max(conservative,default=math.inf)>LIMITS["AVTargetMs"]:
        passed=None;decision="estimate uncertainty intersects 80ms boundary"
    else:passed=True;decision="all valid samples within 80ms when conservatively adding measured uncertainty"
    return {"segment":label,"passed":passed,"decision":decision,"usable":len(usable),"total":len(rows),
            "coverageFraction":covered, "rawMaxAbsEstimateErrorMs":max((abs(r["signedOutputEstimateErrorMs"]) for r in usable),default=None),
            "rawP95AbsEstimateErrorMs":percentile([abs(r["signedOutputEstimateErrorMs"]) for r in usable],95),
            "maxEstimateErrorWithUncertaintyMs":max(conservative,default=None),"definiteEstimateBreaches":len(definite),
            "logicalClockDiagnosticMaxAbsErrorMs":max((abs(r["logicalClockErrorMs"]) for r in rows if r["logicalClockErrorMs"] is not None),default=None),
            "physicalSpeakerDisplaySync":"UNVERIFIED","rows":rows}


def case_clock(run,pw):
    c="clock";out=run.folder/c;out.mkdir(exist_ok=True)
    with run.browser(pw,c,(1920,1080),native=True) as (_,ctx,page,cdp,bs,logs,env):
        # Simple independent timing target avoids mistaking musical brightness
        # response shape or coincidental periodic movement for precise timecode.
        new_project(page,run.base,TEMPLATES[0],"QA v09 actual visual-clock marker",
                    image=run.get_fixture("clock-bg.png"),audio=run.get_fixture("sync-pulses.wav"))
        quality(page,"balanced");expect(tid(page,"canvas-ratio")).to_have_value("0")
        env["actualRenderer"]=get_quality_renderer(page);assert env["actualRenderer"]["backend"]=="webgl2"
        before=layers(page);tid(page,"add-image-file").set_input_files(str(run.get_fixture("clock-marker.png")))
        page.wait_for_function("""n=>document.querySelectorAll('[data-testid^=layer-].layer-select').length===n+1""",arg=len(before))
        ready(page);ids=set(layers(page))-set(before);assert len(ids)==1
        marker=ids.pop();action(page,marker)
        for k,v in (("x",160),("y",540),("width",160),("height",160)):set_transform(page,k,v)
        seek(page,1.0);tid(page,"key-property").select_option(label="位置 X");action(page,"add-keyframe")
        lid=marker.removeprefix("layer-")
        wait_stored(page,lambda s:any(
            any(tr["target"].get("layerId")==lid and tr["target"]["key"]=="x" and
                any(abs(f["time"]-1)<.002 for f in tr["frames"]) for tr in row["project"]["tracks"])
            for row in s["revisions"]))
        h,p,st=saved(page);pid=h["id"]
        t=next(tr for tr in p["tracks"] if tr["target"]=={"layerId":lid,"area":"transform","key":"x"})
        assert len(t["frames"])==1 and t["frames"][0]["time"]==1 and t["frames"][0]["value"]==160
        track_id=t["id"];first=t["frames"][0]["id"]
        tid(page,"keyframe-"+first).click()
        if tid(page,"key-easing").input_value()!="linear":tid(page,"key-easing").select_option("linear")
        seek(page,9.0);action(page,"add-keyframe")
        wait_stored(page,lambda s:any(
            row["id"]==pid and any(tr["id"]==track_id and len(tr["frames"])==2 for tr in row["project"]["tracks"])
            for row in s["revisions"]))
        _,p,_=saved(page,pid)
        tr=next(tr for tr in p["tracks"] if tr["id"]==track_id)
        assert len(tr["frames"])==2 and tr["frames"][1]["time"]==9
        second=tr["frames"][1]["id"]
        tid(page,"keyframe-"+second).click();inspector_input(page,"key-value",1760)
        wait_stored(page,lambda s:any(
            row["id"]==pid and any(tr["id"]==track_id and any(fr["id"]==second and fr["value"]==1760 for fr in tr["frames"]) for tr in row["project"]["tracks"])
            for row in s["revisions"]))
        _,p,_=saved(page,pid);tr=next(tr for tr in p["tracks"] if tr["id"]==track_id)
        assert [(x["time"],x["value"],x["easing"]) for x in tr["frames"]][:1]==[(1,160,"linear")]
        assert [(x["time"],x["value"]) for x in tr["frames"]]==[(1,160),(9,1760)]
        calibration=[]
        for tt in (2.0,4.0,6.0,8.0):
            seek(page,tt);row=page.evaluate(CLOCK_ROW);estimate=marker_time(row)
            assert estimate is not None,(tt,row)
            calibration.append({"requestedTimeSec":tt,"actualVisualEstimateSec":estimate,"raw":row,
                                "absErrorMs":abs(estimate-tt)*1000})
            capture(page,out/f"calibration-{tt:g}.png")
        # One pixel bound of the actual framebuffer + maximum measured static
        # calibration error; do not silently assume ideal raster sampling.
        static=max(r["absErrorMs"] for r in calibration)
        calibration_ms=static+1920/calibration[0]["raw"]["width"]/200*1000
        assert calibration_ms<=LIMITS["clockCalibrationMaxMs"],(calibration_ms,calibration)
        json_write(out/"calibration.json",{"track":tr,"calibration":calibration,
                                           "staticCalibrationPlusOnePixelBoundMs":calibration_ms})
        run.ok(c,"real authored linear marker calibrated by frozen renderer native framebuffer",
               {"maxStaticErrorMs":static,"onePixelInclusiveBoundMs":calibration_ms})
        all_segments=[]
        def sample_segment(label,seconds=3):
            deadline=time.monotonic()+seconds;rows=[]
            while time.monotonic()<deadline:
                rows.append(page.evaluate(CLOCK_ROW));page.wait_for_timeout(110)
            result=clock_compare(rows,calibration_ms,label)
            all_segments.append(result);json_write(out/"av-observations.json",all_segments)
            run.check(c,"native audio timestamp vs actual rendered marker: "+label,result["passed"],
                      {k:v for k,v in result.items() if k!="rows"})
        seek(page,1.5);play(page);page.wait_for_timeout(200)
        sample_segment("normal play",3)
        pause(page);a=out/"clock-paused-a.png";capture(page,a)
        t0=float(tid(page,"timeline-seek").input_value());page.wait_for_timeout(650)
        b=out/"clock-paused-b.png";capture(page,b);t1=float(tid(page,"timeline-seek").input_value())
        err=pixel_mae(a,b);assert err<=.08 and abs(t0-t1)<.020,(err,t0,t1)
        clock=page.evaluate("()=>window.__museV09NativeProbe.samplingClock()")
        assert not clock["available"],clock
        run.ok(c,"actual pause freezes marker and playhead, native source no longer active",{"timeA":t0,"timeB":t1,"maeByte":err})
        # Seek while paused, resume; also issue a real slider seek during playback.
        seek(page,4.0);play(page);page.wait_for_timeout(200)
        sample_segment("seek then resume",2.5)
        seek(page,2.0);assert playing(page);page.wait_for_timeout(220)
        sample_segment("live seek while playing",2.5)
        pause(page)
        run.unverified(c,"physical speaker-to-visible display 80ms target",
                       "Native audio output timestamp is an estimate; reading rendered pixels does not measure monitor presentation or acoustic onset. Any valid software error is reported above; physical common-clock microphone/display capture required.")


def case_recovery(run,pw):
    c="recovery";out=run.folder/c;out.mkdir(exist_ok=True)
    with run.browser(pw,c,(1440,900),native=True) as (_,ctx,page,cdp,bs,logs,env):
        new_project(page,run.base,"afterglow-highway","QA v09 context recovery",
                    audio=run.get_fixture("rhythm-120bpm.wav"))
        for e in STACK[:2]:add_effect(page,e)
        seek(page,3.1);h,p,_=saved(page);pid=h["id"]
        env["actualRenderer"]=get_quality_renderer(page)
        fixed=out/"before-tab-context.png";capture(page,fixed)
        # Native real tab switch. No fabricated document.hidden property or
        # synthetic visibilitychange. Some headless Chromium configurations
        # do not implement foreground/background visibility; mark unverified.
        play(page);page.wait_for_timeout(250)
        before=canvas_state(page);t_before=float(tid(page,"timeline-seek").input_value())
        other=ctx.new_page();other.goto("about:blank");other.bring_to_front();other.wait_for_timeout(500)
        hidden=page.evaluate("()=>({hidden:document.hidden,state:document.visibilityState})")
        if hidden["hidden"]:
            h0=canvas_state(page);other.wait_for_timeout(2000);h1=canvas_state(page)
            assert h1["count"]-h0["count"]<=1,(h0,h1)
            visibility_observed=page.evaluate("()=>window.__museV09NativeProbe.snapshot().visibility")
            assert any(x["hidden"] for x in visibility_observed),visibility_observed
            page.bring_to_front();page.wait_for_function("!document.hidden",timeout=10000)
            # Browser may suspend audio while hidden on some platforms. The
            # product must remain usable and resume actual drawing on play.
            if not playing(page):play(page)
            wait_draw(page,h1["count"],15000);fresh=ready(page)
            page.wait_for_timeout(300)
            t_after=float(tid(page,"timeline-seek").input_value())
            assert t_after>t_before,(t_before,t_after)
            run.ok(c,"actual hidden-tab render suspension and foreground recovery",
                   {"before":before,"hiddenStart":h0,"hiddenEnd":h1,"foreground":fresh,
                    "playheadBefore":t_before,"playheadAfter":t_after,
                    "nativeVisibilityEvents":page.evaluate("()=>window.__museV09NativeProbe.snapshot().visibility")})
        else:
            page.bring_to_front()
            run.unverified(c,"real hidden-tab gating",{"observedAfterBringOtherTabToFront":hidden,
                "reason":"Headless browser did not expose actual visibilityState=hidden; no synthetic override."})
        other.close();pause(page);seek(page,3.1);ready(page)
        now=out/"after-tab-before-loss.png";capture(page,now);err=pixel_mae(fixed,now)
        assert err<=LIMITS["sameFrameMaxMaeByte"],err
        run.ok(c,"revealed visible app still reproduces prior fixed frame",{"maeByte":err})
        logs["phase"]="controlled-context-loss"
        available=tid(page,"live-canvas").evaluate("""c=>{const g=c.getContext('webgl2'),e=g?.getExtension('WEBGL_lose_context');
          if(!e)return false;e.loseContext();return true}""")
        if available:
            expect(page.locator(".live-canvas-status")).to_contain_text("图形上下文已丢失",timeout=20000)
            expect(tid(page,"export-open")).to_be_disabled()
            page.screenshot(path=str(out/"controlled-loss-explicit-message.png"))
            page.get_by_role("button",name="重新加载图形",exact=True).click();ready(page)
            expect(tid(page,"export-open")).to_be_enabled()
            expect(page.locator(".stage-error").filter(has_text="图形上下文已丢失")).to_have_count(0,timeout=10000)
            page.wait_for_timeout(200)
            logs["phase"]="normal"
            seek(page,3.1);restored=out/"after-real-context-retry.png";capture(page,restored)
            err=pixel_mae(now,restored);assert err<=LIMITS["sameFrameMaxMaeByte"],err
            _,q,_=saved(page,pid)
            assert q==p,(q["revision"],p["revision"])
            res=record_download(page,out,"png","png-after-context-loss")
            assert res["dimensions"]==[1920,1080],res
            run.ok(c,"real WEBGL_lose_context + user retry restores pixels/unchanged project/export",{"replayMaeByte":err,"actualExport":res})
        else:
            logs["phase"]="normal"
            run.unverified(c,"real forced WebGL context loss","WEBGL_lose_context unavailable; no fake event dispatched")
        # Refresh the real browser document, reopen the exact saved project,
        # verify project bytes/author choices remained available.
        page.reload(wait_until="domcontentloaded");expect(tid(page,"home")).to_be_visible(timeout=30000)
        action(page,"open-"+pid);expect(tid(page,"editor")).to_be_visible(timeout=60000);ready(page)
        seek(page,3.1);replayed=out/"actual-refresh-restore.png";capture(page,replayed)
        err=pixel_mae(fixed,replayed)
        assert err<=LIMITS["sameFrameMaxMaeByte"],err
        _,q,st=saved(page,pid);assert q==p
        run.ok(c,"real reload, open persisted project, original pixels and local asset bytes",
               {"replayMaeByte":err,**validate_blobs(st,[run.get_fixture("rhythm-120bpm.wav")])})
        json_write(out/"recovery-native-observation.json",raw_memory(page,cdp,bs,gc=True))


LAYOUT_JS = r"""()=>{
 const pick=(q)=>{const el=document.querySelector(q);if(!el)return null;
 const b=el.getBoundingClientRect(),css=getComputedStyle(el);
 return {selector:q,w:b.width,h:b.height,x:b.x,y:b.y,display:css.display,visibility:css.visibility,
   visibleInViewport:b.right>0&&b.bottom>0&&b.left<innerWidth&&b.top<innerHeight,
   scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};};
 const hero=document.querySelector('.home-hero'), hb=hero?.getBoundingClientRect();
 const heroChildren=hero?['.hero-kicker','.hero-copy h1','.hero-text','.hero-actions','.creation-mode-choice','.hero-note'].map(sel=>{
   const el=document.querySelector(sel),r=el?.getBoundingClientRect();
   return {selector:sel,rect:r?{left:r.left,top:r.top,right:r.right,bottom:r.bottom}:null,
     inscribedInHero:!!r&&r.width>0&&r.height>0&&r.left>=hb.left-1&&r.top>=hb.top-1&&r.right<=hb.right+1&&r.bottom<=hb.bottom+1};
 }):null;
 const rows=['[data-testid=live-canvas]','[data-testid=play-pause]','[data-testid=export-open]',
   '[data-testid=switch-scene]','[data-testid=timeline-seek]','[data-testid=canvas-ratio]',
   '.library-panel','.inspector-panel','.stage-panel','.timeline-panel'].map(pick);
 const smallControls=Array.from(document.querySelectorAll('button,input:not([type=hidden]),select')).filter(e=>{
    const r=e.getBoundingClientRect(),s=getComputedStyle(e);
    return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight&&
      s.visibility!=='hidden'&&s.display!=='none'&&(r.width<24||r.height<24);
  }).map(e=>{const r=e.getBoundingClientRect();return {label:(e.getAttribute('aria-label')||e.innerText||e.name||e.dataset.testid||e.tagName).slice(0,120),w:r.width,h:r.height};});
 return {viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,documentScrollWidth:document.documentElement.scrollWidth,
    documentScrollHeight:document.documentElement.scrollHeight,documentClientWidth:document.documentElement.clientWidth,
    rows,smallControls,heroGeometry:hb?{rect:{left:hb.left,top:hb.top,right:hb.right,bottom:hb.bottom},
      children:heroChildren,allContentInscribed:heroChildren.every(x=>x.inscribedInHero)}:null,
    controlReviewNote:'Sizes are geometric observations; accessibility exceptions, spacing, clipping and aesthetics require visual review.'};
}"""


def click_or_tap(page,locator,mobile=False):
    if mobile:locator.tap()
    else:locator.click()


def case_layout(run,pw):
    c="layout";out=run.folder/c;out.mkdir(exist_ok=True)
    all_rows=[]
    for w,h in VIEWPORTS:
        mobile=w==390
        folder=out/f"{w}x{h}";folder.mkdir(exist_ok=True)
        with run.browser(pw,c,(w,h),mobile=mobile) as (_,ctx,page,cdp,bs,logs,env):
            page.goto(run.base,wait_until="domcontentloaded");expect(tid(page,"home")).to_be_visible(timeout=30000)
            ready(page);page.screenshot(path=str(folder/"01-home.png"))
            home_layout=page.evaluate(LAYOUT_JS)
            expect(tid(page,"template-"+TEMPLATES[2])).to_be_visible()
            click_or_tap(page,tid(page,"start-creation"),mobile);expect(tid(page,"creation")).to_be_visible()
            tid(page,"draft-template").select_option("bloom-within")
            tid(page,"project-title").fill(f"QA layout {w}×{h}")
            page.screenshot(path=str(folder/"02-create.png"))
            create_layout=page.evaluate(LAYOUT_JS)
            click_or_tap(page,tid(page,"enter-editor"),mobile);expect(tid(page,"editor")).to_be_visible(timeout=60000);ready(page)
            seek(page,3.1);env["actualRenderer"]=get_quality_renderer(page)
            # Actual selectable template and base parameter controls, even on
            # mobile. User-facing simplified/touch panes may be scrolled.
            choose_template(page,"luminous-reef")
            if mobile:
                click_or_tap(page,page.get_by_role("button",name="图层与特效",exact=True),True)
            click_or_tap(page,tid(page,"effects-tab"),mobile)
            click_or_tap(page,tid(page,"add-rain"),mobile)
            if mobile:
                click_or_tap(page,page.get_by_role("button",name="参数调整",exact=True),True)
            ready(page);field=tid(page,"param-strength");expect(field).to_be_visible()
            old=float(field.input_value())
            if mobile:
                field.scroll_into_view_if_needed();loc=field.bounding_box();assert loc and loc["width"]>20
                field.tap(position={"x":loc["width"]*(.84 if old<.65 else .18),"y":max(1,loc["height"]/2)})
                page.wait_for_timeout(250)
                if abs(float(field.input_value())-old)<.01:
                    # Native range fill still exercises user control but do
                    # not call it a confirmed touch interaction.
                    field.fill("0.85" if old<.65 else "0.15")
                    touch_parameter=False
                else:touch_parameter=True
            else:
                field.fill("0.85" if old<.65 else "0.15");touch_parameter=None
            assert abs(float(field.input_value())-old)>.05,{"old":old,"new":field.input_value()}
            tid(page,"live-canvas").scroll_into_view_if_needed();ready(page)
            editor_layout=page.evaluate(LAYOUT_JS);page.screenshot(path=str(folder/"03-editor.png"))
            ratios=[]
            # Every requested viewport gets actual landscape and portrait.
            # Separate full 4-aspect template checks exist in v0.4/v0.5.
            for value in ("0","2"):
                tid(page,"canvas-ratio").select_option(value);ready(page);seek(page,3.1)
                actual=canvas_state(page);target=ASPECTS[value]
                assert abs(actual["w"]/actual["h"]-target[0]/target[1])<.035,(actual,target)
                shot=folder/f"04-canvas-{value}.png";capture(page,shot)
                view_shot=folder/f"05-ui-ratio-{value}.png";page.screenshot(path=str(view_shot))
                ratios.append({"ratio":value,"expected":list(target),"actualCanvas":[actual["w"],actual["h"]]})
            if mobile:
                # Separate reachable actual controls screenshot for the two panes.
                click_or_tap(page,page.get_by_role("button",name="图层与特效",exact=True),True)
                tid(page,"switch-scene").scroll_into_view_if_needed()
                expect(tid(page,"switch-scene")).to_be_visible()
                page.screenshot(path=str(folder/"06-mobile-tools.png"))
                click_or_tap(page,page.get_by_role("button",name="参数调整",exact=True),True)
                field.scroll_into_view_if_needed();expect(field).to_be_visible()
                page.screenshot(path=str(folder/"07-mobile-parameters.png"))
            page_layouts={"home":home_layout,"create":create_layout,"editor":editor_layout}
            no_overflow=all(x["documentScrollWidth"]<=x["viewport"][0]+1 for x in page_layouts.values())
            row={"viewport":[w,h],"actualRenderer":env["actualRenderer"],"layoutObservations":page_layouts,
                 "noWholePageHorizontalOverflow":no_overflow,"ratios":ratios,
                 "basicParameterChanged":{"before":old,"after":float(field.input_value()),"confirmedByTouch":touch_parameter},
                 "capturedScreenshots":[p.name for p in sorted(folder.glob("*.png"))],
                 "visualReview":"PENDING_MANUAL_SCREENSHOT_REVIEW"}
            all_rows.append(row);json_write(out/"layout.json",all_rows)
            run.check(c,f"{w}×{h} actual template/editor/basic control and ratio, no horizontal overflow",
                      no_overflow,{"viewport":[w,h],"ratios":ratios,"touch":touch_parameter,"renderer":env["actualRenderer"]})
            hero=home_layout.get("heroGeometry")
            # The C2 low-height hero clipped its real first and last lines.
            # An added geometry gate protects those items and the actual two-mode choice,
            # while the independent screenshot review still checks visible clipping/style.
            run.check(c,f"{w}×{h} homepage hero text/CTA/mode choice/privacy note fit actual section",
                      hero["allContentInscribed"] if hero else None,hero)
            if mobile and touch_parameter is False:
                run.unverified(c,"mobile parameter native touch position changed value","Actual range fill verified user control; touch tap did not change it, review touch hit target separately")
    run.unverified(c,"manual visual checks of screenshot layout / text truncation / brand quality",
                   {"reason":"Screenshots captured; an independent reviewer must actually inspect them and record visible clipping, overlaps, text/icon legibility and aesthetics. Objective geometry alone is not visual certification.",
                    "evidence":"layout/layout.json and viewport folders"})


CASES={"soak":case_soak,"stress":case_stress,"modes":case_modes,"uploads":case_uploads,
       "benchmark":case_benchmark,"clock":case_clock,"recovery":case_recovery,"layout":case_layout}
EXECUTION_ORDER=("uploads","stress","modes","clock","recovery","layout","benchmark","soak")


def parse_args():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--dist",type=Path,required=True,help="existing root-frozen production dist; read-only")
    p.add_argument("--output",type=Path,required=True,help="new empty QA evidence directory")
    p.add_argument("--candidate",required=True,help="exact release/candidate label, e.g. v0.9-C2")
    p.add_argument("--expected-main-sha256",help="exact root-supplied main JS SHA-256; must exist in candidate asset manifest")
    p.add_argument("--expected-manifest",type=Path,help="optional exact {relativeName:sha256} JSON freeze manifest")
    p.add_argument("--chromium",default=os.environ.get("CHROMIUM_PATH","/tmp/chromium"))
    p.add_argument("--software-gl",action="store_true",help="force SwiftShader; report software diagnostic only")
    p.add_argument("--headed",action="store_true",help="real visible browser window if the authorized machine supports it")
    p.add_argument("--cases",default="all",help="all or comma-separated: "+",".join(REQUIRED_CASES))
    p.add_argument("--diagnostic-soak-seconds",type=int,help="short smoke only, 1..1799 sec; 30-minute gate will be UNVERIFIED")
    p.add_argument("--execute",action="store_true",help="explicit authorization for actual browser runs, one lasting at least 30 minutes")
    a=p.parse_args()
    if not a.execute:p.error("Refusing to start a browser without --execute. Review and authorize frozen candidate first.")
    a.dist=a.dist.resolve();a.output=a.output.resolve()
    if not (a.dist/"index.html").is_file() or not any(a.dist.rglob("*.js")):p.error("dist lacks production HTML/JS")
    if a.output.exists() and any(a.output.iterdir()):p.error("output must be new or empty to preserve prior evidence")
    if a.output==a.dist or a.dist in a.output.parents:p.error("evidence must not be inside frozen dist")
    if a.cases=="all":a.cases=list(EXECUTION_ORDER)
    else:
        a.cases=[x.strip() for x in a.cases.split(",") if x.strip()]
        if not a.cases or len(set(a.cases))!=len(a.cases) or set(a.cases)-set(CASES):p.error("invalid or repeated cases")
    if a.diagnostic_soak_seconds is not None and not 1<=a.diagnostic_soak_seconds<1800:p.error("diagnostic soak must be shorter than 1800 seconds")
    if a.expected_main_sha256 and re.fullmatch(r"[0-9a-fA-F]{64}",a.expected_main_sha256) is None:p.error("invalid main JS SHA-256")
    return a


def main():
    a=parse_args();freeze=freeze_manifest(a.dist)
    if a.expected_main_sha256:
        matches=[n for n,d in freeze.items() if n.endswith(".js") and d==a.expected_main_sha256.lower()]
        if len(matches)!=1:raise SystemExit("Expected exact main JS SHA is not uniquely present in frozen dist; no browser launched")
    if a.expected_manifest:
        expected=json.loads(a.expected_manifest.read_text())
        if expected!=freeze:raise SystemExit("Frozen dist differs from supplied exact manifest; no browser launched")
    a.output.mkdir(parents=True,exist_ok=True)
    json_write(a.output/"dist-manifest.json",freeze)
    server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(QuietHandler,directory=str(a.dist)))
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    base=f"http://127.0.0.1:{server.server_port}/"
    run=None
    try:
        run=Run(a,base,freeze)
        for case in REQUIRED_CASES:
            run.report["cases"][case]={"state":"QUEUED" if case in a.cases else "NOT_SELECTED"}
        run.save()
        with sync_playwright() as pw:
            for case in a.cases:
                rec=run.report["cases"][case]
                rec["state"]="RUNNING";rec["startedUtc"]=utc_now();run.save()
                try:
                    CASES[case](run,pw)
                    outcomes=[x["passed"] for x in run.report["checks"] if x["case"]==case]
                    rec["state"]="FAIL" if False in outcomes else "OBSERVED_WITH_UNVERIFIED" if None in outcomes else "PASS"
                except Exception as exc:
                    rec.update({"state":"FAIL","type":type(exc).__name__,"error":str(exc)[:2000],
                                "traceback":traceback.format_exc(limit=10)})
                    run.check(case,"case completed without exception",False,{"type":type(exc).__name__,"error":str(exc)[:1000]})
                    print(traceback.format_exc(limit=5),file=sys.stderr)
                finally:
                    rec["endedUtc"]=utc_now();run.save()
        if set(a.cases)!=set(REQUIRED_CASES):run.report["status"]="PARTIAL_CASE_SELECTION"
        elif any(x["state"]=="FAIL" for x in run.report["cases"].values()):run.report["status"]="FAILED"
        else:run.report["status"]="SOFTWARE_CASES_COMPLETED_WITH_LIMITATIONS"
    except KeyboardInterrupt:
        if run:
            run.report["status"]="INTERRUPTED"
            for row in run.report["cases"].values():
                if row.get("state")=="RUNNING":row["state"]="INTERRUPTED"
    except Exception as exc:
        if not run:raise
        run.report["status"]="BLOCKED_SETUP_OR_RUNNER"
        run.check("global","runner setup or execution",False,{"type":type(exc).__name__,"error":str(exc)[:2000]})
    finally:
        server.shutdown();server.server_close();thread.join(timeout=1)
        end_manifest=freeze_manifest(a.dist)
        json_write(a.output/"dist-manifest-after.json",end_manifest)
        if run:
            if end_manifest!=freeze:
                run.check("global","frozen dist remained byte-identical",False,{"reason":"manifest changed"})
                run.report["status"]="INVALID_CANDIDATE_MUTATED"
            else:run.ok("global","frozen dist remained byte-identical",{"fileCount":len(freeze)})
            run.report["endedUtc"]=utc_now()
            run.report["summary"]=run.status()
            run.save()
            print(json.dumps({"status":run.report["status"],**run.report["summary"]},ensure_ascii=False),flush=True)
    if run is None:return 2
    if run.report["status"] in ("INTERRUPTED","INVALID_CANDIDATE_MUTATED","BLOCKED_SETUP_OR_RUNNER"):return 2
    return 1 if run.report["summary"]["checksFailed"] else 0


if __name__=="__main__":
    raise SystemExit(main())
