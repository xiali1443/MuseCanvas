#!/usr/bin/env python3
"""Independent v0.6 frozen production UI QA. No application hooks/state setters.

Only actual user-entry clicks, native framebuffer readback, read-only IndexedDB,
real downloaded portable project parsing, and synthetic loopback model fixtures.
The loopback server is a mock *protocol* endpoint, never a real model.
--plan-only lists the cases without opening a browser or generating test evidence.
"""
from __future__ import annotations

import argparse
import base64
import copy
import hashlib
import http.server
import io
import json
import math
import sys
import threading
import time
import traceback
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Callable
from urllib.parse import urlparse
import functools
import re
import numpy as np
from PIL import Image, ImageDraw

from browser_evidence import freeze_manifest
from storage_evidence import snapshot, validate_blobs
sys.path.insert(0, str(Path(__file__).parents[1] / "acceptance"))
from project_bundle_oracle import parse as parse_bundle

Project = dict
Verifier = Callable[[Project, Project], None]
SECRET_FIXTURE = "qa-not-a-real-api-key-6a4d1"
TITLE_CANARY = "QA_SYNTH_PRIVATE_TITLE_Z6"
PHOTO_CANARY = "QA_SYNTH_IMAGE_NAME_Z6.png"
AUDIO_CANARY = "QA_SYNTH_AUDIO_NAME_Z6.wav"
LAYER_CANARY = "QA_SYNTH_LAYER_NAME_Z6"
TEXT_CANARY = "QA_SYNTH_TEXT_CONTENT_Z6"
# Deliberately not the application implementation; this probes its real saved
# project via the public browser IDB API in readonly mode. Full blob/hash check
# additionally runs before and after the relevant flows.
READ_HEADS = """async () => {
 if (!(await indexedDB.databases()).some(d=>d.name==='musecanvas-projects-v1')) return [];
 const db=await new Promise((ok,bad)=>{const op=indexedDB.open('musecanvas-projects-v1');op.onsuccess=()=>ok(op.result);op.onerror=()=>bad(op.error);op.onupgradeneeded=()=>{op.transaction.abort();bad(Error('unexpected DB creation'))}});
 try{return await new Promise((ok,bad)=>{
   const tx=db.transaction(['heads','revisions'],'readonly'),h=tx.objectStore('heads').getAll(),r=tx.objectStore('revisions').getAll();
   tx.oncomplete=()=>ok(h.result.map(head=>({head,row:r.result.find(x=>x.id===head.id&&x.revision===head.revision)})));
   tx.onerror=()=>bad(tx.error);tx.onabort=()=>bad(tx.error??Error('unexpected read abort'));
 });}finally{db.close()}
}"""

def content(p:Project)->dict:
    return {k:v for k,v in p.items() if k!="revision"}

def same(a:Project,b:Project):
    assert content(a)==content(b), "Unrelated project state changed: "+json.dumps(
        {k:[a.get(k),b.get(k)] for k in set(a)|set(b) if k!="revision" and a.get(k)!=b.get(k)},
        ensure_ascii=False)[:3000]

def by_id(p,id):
    a=[l for l in p["layers"] if l["id"]==id]
    assert len(a)==1,("missing/duplicate ID",id)
    return a[0]

def fx(p,id):
    a=[l for l in p["layers"] if l.get("effectId")==id]
    assert len(a)==1,("missing/duplicate effect",id,len(a))
    return a[0]

def one_kind(p,kind):
    a=[l for l in p["layers"] if l["kind"]==kind]
    assert len(a)==1,("expected exactly one",kind,len(a))
    return a[0]

def near(a,b,tol=1e-6):
    assert isinstance(a,(int,float)) and abs(a-b)<=tol,(a,b)

def patch_fx(id,params=None,**patch)->Verifier:
    def oracle(before,after):
        q=copy.deepcopy(before);l=fx(q,id)
        if params:l["params"].update(params)
        l.update(patch)
        same(q,after)
    return oracle

def patch_opacity(id,opacity):
    def oracle(before,after):
        q=copy.deepcopy(before);fx(q,id)["transform"]["opacity"]=opacity;same(q,after)
    return oracle

def patch_text(**patch):
    def oracle(before,after):
        q=copy.deepcopy(before);one_kind(q,"text").update(patch);same(q,after)
    return oracle

def effect_adder(*ids, specific=None)->Verifier:
    specific=specific or {}
    def oracle(before,after):
        assert [l["id"] for l in after["layers"][:len(before["layers"])]]==[l["id"] for l in before["layers"]]
        additions=after["layers"][len(before["layers"]):]
        assert len(additions)==len(ids), additions
        assert [l.get("effectId") for l in additions]==list(ids),additions
        assert len({l["id"] for l in after["layers"]})==len(after["layers"])
        for l in additions:
            assert l["kind"]=="effect" and l["visible"] is True and l["locked"] is False
            assert l["range"]=={"start":0,"end":before["duration"]}
            assert l["transform"]=={"x":before["canvas"]["width"]/2,"y":before["canvas"]["height"]/2,
             "width":before["canvas"]["width"],"height":before["canvas"]["height"],"rotation":0,"opacity":1}
            assert l["blendMode"]=="normal" and isinstance(l["params"],dict) and l["params"]
            assert isinstance(l["seed"],int)
            for key,val in specific.get(l["effectId"],{}).items():assert l["params"][key]==val,(key,val,l)
        # Retain unknown generated ID/seed/default values only after independently
        # proving structural invariants and exact identity/order of old content.
        q=copy.deepcopy(before);q["layers"]+=additions;same(q,after)
    return oracle

def add_text(text):
    def oracle(before,after):
        assert len(after["layers"])==len(before["layers"])+1
        t=after["layers"][-1]
        assert t["kind"]=="text" and t["text"]==text and t["visible"] is True and not t["locked"]
        assert t["fontFamily"]=="sans" and t["fontWeight"]==500 and t["align"]=="center"
        q=copy.deepcopy(before);q["layers"].append(t);same(q,after)
    return oracle

def relative_speed(before,after):
    q=copy.deepcopy(before);l=fx(q,"rain");l["params"]["speed"]=round(l["params"]["speed"]*.7,6);same(q,after)

def relative_density(before,after):
    q=copy.deepcopy(before)
    for id in ("rain","fireflies"):
        l=fx(q,id);l["params"]["density"]=round(l["params"]["density"]*.5,6)
    same(q,after)

def remove_rain(before,after):
    q=copy.deepcopy(before);id=fx(q,"rain")["id"]
    q["layers"]=[l for l in q["layers"] if l["id"]!=id]
    q["tracks"]=[t for t in q["tracks"] if t["target"]["layerId"]!=id]
    q["audioMappings"]=[m for m in q["audioMappings"] if m["target"]["layerId"]!=id]
    same(q,after)

def rain_ramp(before,after):
    id=fx(before,"rain")["id"];t=[t for t in after["tracks"] if t["target"]=={"layerId":id,"area":"param","key":"density"}]
    assert len(t)==1,t
    assert [[v["time"],v["value"],v["easing"]] for v in t[0]["frames"]]==[[5,.2,"ease-in-out"],[15,.8,"ease-in-out"]]
    q=copy.deepcopy(before);q["tracks"].append(t[0]);same(q,after)

def mapping(before,after):
    id=fx(before,"rain")["id"];m=[m for m in after["audioMappings"] if m["target"]=={"layerId":id,"area":"param","key":"strength"}]
    assert len(m)==1,m
    assert {k:m[0][k] for k in ("feature","amount","mode","clampMin","clampMax")}=={"feature":"low","amount":.2,"mode":"add","clampMin":0,"clampMax":1}
    q=copy.deepcopy(before);q["audioMappings"].append(m[0]);same(q,after)

def measured_meteor(before,after):
    # Independent authored PCM oracle: coherent high-energy interval 8–15s,
    # allowing analysis window edges +/- 2s (not a claim of chorus recognition).
    m=fx(after,"meteors");a,b=m["range"]["start"],m["range"]["end"]
    assert 6<=a<12 and 11<b<=17 and a<10.5<b,(a,b)
    assert m["visible"] is True and m["kind"]=="effect"
    q=copy.deepcopy(before);q["layers"].append(m);same(q,after)

def partial_rain(before,after):
    effect_adder("rain")(before,after)
    l=fx(after,"rain")
    # Intent "细雨" actually reduces the registered default, not arbitrary
    # default guessed from a screenshot. Independent expected value v0.5 rain
    # descriptor density=.48, multiplied .65; declared numeric source below.
    near(l["params"]["density"],.312)

def aspect_oracle(w,h,contain=False):
    def oracle(before,after):
        q=copy.deepcopy(before);sx=w/q["canvas"]["width"];sy=h/q["canvas"]["height"];s=min(sx,sy)
        assert not any(t["target"]["area"]=="transform" for t in q["tracks"]), "case assumes no transform track"
        assert not any(m["target"]["area"]=="transform" for m in q["audioMappings"]), "case assumes no transform mapping"
        q["canvas"].update(width=w,height=h)
        for l in q["layers"]:
            t=l["transform"]
            if l["kind"]=="scene" or (contain and l["kind"]=="image"):
                t.update(x=w/2,y=h/2,width=w,height=h)
                if l["kind"]=="image":l["fit"]="contain"
            else:
                t.update(x=t["x"]*sx,y=t["y"]*sy,width=t["width"]*s,height=t["height"]*s)
        same(q,after)
    return oracle

def switch_template(id,name):
    def oracle(before,after):
        old=one_kind(before,"scene");new=one_kind(after,"scene")
        assert new["templateId"]==id and new["name"]==name and new["id"]==old["id"]
        assert isinstance(new["params"],dict) and new["params"] and new["params"]!=old["params"]
        q=copy.deepcopy(before);l=one_kind(q,"scene")
        l.update(templateId=id,name=name,params=new["params"])
        l.pop("coverAssetId",None)
        q["tracks"]=[t for t in q["tracks"] if not(t["target"]["layerId"]==l["id"] and t["target"]["area"]=="param")]
        q["audioMappings"]=[m for m in q["audioMappings"] if not(m["target"]["layerId"]==l["id"] and m["target"]["area"]=="param")]
        same(q,after)
    return oracle

def bloom_ramp(before,after):
    id=one_kind(before,"scene")["id"];t=[t for t in after["tracks"] if t["target"]["layerId"]==id and t["target"]["area"]=="param"]
    assert len(t)==1 and t[0]["target"]["key"]=="openness",t
    frames=t[0]["frames"]
    # Browser decodes the authored 30s PCM as duration 29.999977...; the
    # last legal whole-millisecond coordinate is floor(actual duration*1000).
    # A 30.000 keyframe would exceed the actual project duration; retain the
    # exact expected 0–27s values and require the closing frame at the last
    # representable non-overflow millisecond.
    closing_ms=math.floor(before["duration"]*1000)/1000
    assert [x["time"] for x in frames]==[0,5,10,20,27,closing_ms],frames
    assert 0<=before["duration"]-closing_ms<.001,frames
    assert frames[0]["value"]==frames[1]["value"]==frames[2]["value"]==frames[5]["value"]
    assert frames[3]["value"]==frames[4]["value"]>frames[0]["value"]
    assert all(f["easing"]=="ease-in-out" for f in frames)
    q=copy.deepcopy(before);q["tracks"].append(t[0]);same(q,after)

@dataclass(frozen=True)
class Case:
    key:str;prompt:str;kind:str;oracle:Verifier|None=None
    time:float=3.1;visual:str="change";notice:str|None=None;setup:str|None=None;undo:bool=False

# Ordered groups model a real series of edits. A case's precondition derives
# from earlier committed user actions; if an upstream dependency fails, the
# runner reports it as BLOCKED and never counts downstream as passes.
IMAGE_CASES=[
    Case("L01","添加雨滴和萤火虫","apply",effect_adder("rain","fireflies"),undo=True),
    Case("L02","雨滴速度调到1.25","apply",patch_fx("rain",{"speed":1.25})),
    Case("L03","雨滴密度设为25%","apply",patch_fx("rain",{"density":.25})),
    Case("L03b","雨滴密度设为25%","reject",notice="已是目标状态"),
    Case("L04","雨滴透明度调到40%","apply",patch_opacity("rain",.4)),
    Case("L05","雨滴颜色改为#AABBCC","apply",patch_fx("rain",{"color":"#AABBCC"})),
    Case("L06","雨滴混合模式改为滤色","apply",patch_fx("rain",blendMode="screen")),
    Case("L07","雨滴速度降低30%","apply",relative_speed),
    Case("L08","粒子数量减少50%","apply",relative_density),
    Case("L09","添加淡蓝色动态光影","apply",effect_adder("dynamic-light",specific={"dynamic-light":{"color":"#AFCFF3"}})),
    Case("L10","添加文字《潮汐，回声》","apply",add_text("潮汐，回声")),
    Case("L11","文字颜色改为金色，字号调到48，字体设为衬线，字重设为600，文字左对齐","apply",
        patch_text(color="#E8C47B",fontSize=48,fontFamily="serif",fontWeight=600,align="left"),undo=True),
    Case("L12","雨滴密度设为120%","reject",notice="参数超出范围"),
    Case("L13","雨滴速度设为-0.2","reject",notice="参数超出范围"),
    Case("L14","25秒到35秒，添加雨滴","reject",notice="时间区间"),
    Case("L15","添加雨滴，删除雨滴","reject",notice="冲突"),
    Case("L16","雨滴速度设为1，雨滴速度设为0.4","reject",notice="冲突"),
    Case("L17","雨滴速度改为1.5同时导出图片","reject",notice="本地规则辅助"),
    Case("L18","更高级更有氛围","reject"),
    Case("L19","添加雨滴，执行JavaScript代码","reject",notice="本地规则辅助"),
    Case("L20","不要添加雨滴","reject"),
    Case("L20b","画"*1001,"input-error",notice="1–1000"),
    Case("L21","删除雨滴","reject",notice="锁定",setup="lock-rain"),
    Case("L22","改为竖版","reject",notice="锁定"),
    Case("L23","10秒到20秒添加萤火虫","apply",patch_fx("fireflies",range={"start":10,"end":20}),time=3.1,setup="unlock-rain"),
    Case("L24","前十秒加入小雨","apply",None,time=12,notice="复用"),
    Case("L25","从5秒到15秒，雨滴密度从20%渐变到80%","apply",rain_ramp,time=9.5,undo=True),
    Case("L26","雨滴密度设为50%","reject",notice="关键帧",time=8.2),
    Case("L27","低频控制雨滴强度","apply",mapping,time=9.5),
    Case("L28","高潮时出现流星","apply",measured_meteor,time=10.5,visual="structural",notice="并非副歌"),
    Case("L29","隐藏雨滴","apply",patch_fx("rain",visible=False),time=6.1),
    Case("L30","开启雨滴","apply",patch_fx("rain",visible=True),time=6.1),
    Case("L31","删除雨滴","apply",remove_rain,time=6.1,undo=True),
    Case("L32a","添加细雨，更有氛围","partial-cancel",partial_rain,notice="更有氛围"),
    Case("L32","添加细雨，更有氛围","partial",partial_rain,notice="更有氛围"),
    Case("L33","添加雪花","cancel",effect_adder("snow")),
    Case("L34","添加薄雾","edit-cancel",effect_adder("fog")),
    Case("L35","改为竖版，保留原来的构图","reject",notice="冲突"),
    Case("L36","把作品改为适合手机壁纸的竖版，保证主体不被裁切。","apply",aspect_oracle(1080,1920,True),visual="ratio",undo=True,notice="不进行主体识别"),
    Case("L37","改为16:9","apply",aspect_oracle(1920,1080),visual="ratio"),
    Case("L38","添加光斑","escape-cancel",effect_adder("bokeh")),
    Case("L39","雨滴速度改为0.5","reject",notice="多个",setup="duplicate-and-select-image"),
    Case("L40","雨滴速度改为0.5","apply",None,setup="select-new-rain"),
]
SCENE_CASES=[
    Case("S01","切换模板为花的独白","apply",switch_template("bloom-within","花的独白"),undo=True),
    Case("S02","前五秒保持克制，10秒到20秒让花朵逐渐绽放，结尾慢慢收拢","apply",bloom_ramp,time=17,undo=True),
    Case("S03","切换模板为双月星穹","apply",switch_template("two-moons","双月星穹"),time=16,undo=True,notice="关键帧"),
    Case("S04","切换模板为破碎星辰","reject",notice="未实现模板"),
    Case("S05","切换模板为数字回声","reject",notice="未实现模板"),
]
SILENT_CASES=[
    Case("N01","高潮时出现流星","reject",notice="没有当前音乐"),
    Case("N02","添加雨滴","apply",effect_adder("rain")),
    Case("N03","低频控制雨滴强度","reject",notice="当前没有音乐"),
    Case("N04","副歌，出现流星","reject",notice="高能量候选"),
]
GROUPS={"image":IMAGE_CASES,"scene":SCENE_CASES,"silent":SILENT_CASES}
MODEL_CASES=[
    ("M01","model mode default/offline, bad endpoint and no approval"),
    ("M02","prepared payload invalidated by prompt edit, close cancels, no request"),
    ("M03","explicit one-shot loopback send, compare displayed payload with body, no apply yet"),
    ("M04","actual preview before/after, confirm once, one revision, undo/redo"),
    ("M05","mock malformed JSON / unknown command fail closed"),
    ("M06","mock HTTP 401 body is not echoed"),
    ("M07","delayed approved request cancelled and reopened no stale plan/retry"),
    ("M08","credential and forbidden-data absence in browser storage and real bundle"),
]

def fixture(out:Path):
    out.mkdir(parents=True,exist_ok=True)
    photo=out/PHOTO_CANARY
    # Original fixture, no user files. Full-width quiet contrast plus defined
    # edges and a reference colored mark for actual preview comparison.
    im=Image.new("RGB",(960,540),"#17263A");d=ImageDraw.Draw(im)
    for i in range(16):
        d.rectangle((i*60,0,i*60+59,539),fill=(25+i*4,38+i*3,60+i*5))
    d.ellipse((62,145,316,399),fill="#C27653")
    d.rectangle((410,215,530,325),fill="#85E0D7")
    d.polygon([(630,485),(805,180),(940,485)],fill="#E0B26A")
    im.save(photo)
    audio=out/AUDIO_CANARY;sr=24000;secs=30
    t=np.arange(sr*secs,dtype=np.float64)/sr
    amp=np.where((t>=8)&(t<15),.65,.015)
    samples=(amp*np.sin(2*np.pi*220*t)*32767).astype("<i2")
    with wave.open(str(audio),"wb") as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes(samples.tobytes())
    return photo,audio

def file_sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def raster_delta(a:Path,b:Path):
    aa=np.array(Image.open(a).convert("RGB"),dtype=np.int16)
    bb=np.array(Image.open(b).convert("RGB"),dtype=np.int16)
    if aa.shape!=bb.shape:return {"sameShape":False,"beforeHW":list(aa.shape[:2]),"afterHW":list(bb.shape[:2])}
    d=np.abs(aa-bb);area=np.any(d>2,axis=2)
    return {"sameShape":True,"exact":bool(np.array_equal(aa,bb)),"MAEByte":float(d.mean()),
            "changedGt2Pixels":int(area.sum()),"changedGt2Fraction":float(area.mean()),
            "maxChannelByte":int(d.max()),"shapeHW":list(aa.shape[:2])}

def coarse_match(a:Path,b:Path):
    # Same image at differing native preview/editor backing sizes. Box-filter
    # lowpass is the existing scene/export QA convention, not a claim of
    # pixel-identical particle sampling across canvas resolutions.
    with Image.open(a) as ia,Image.open(b) as ib:
        assert abs(ia.width/ia.height-ib.width/ib.height)<.07,(ia.size,ib.size)
        w=128;h=max(64,round(w*ia.height/ia.width))
        aa=np.array(ia.convert("RGB").resize((w,h),Image.Resampling.BOX),dtype=np.int16)
        bb=np.array(ib.convert("RGB").resize((w,h),Image.Resampling.BOX),dtype=np.int16)
    m=float(np.abs(aa-bb).mean());assert m<12,m
    return {"meanRGBByte":m,"grid":[w,h]}

def restoration(a,b):
    d=raster_delta(a,b)
    assert d["sameShape"] and d["MAEByte"]<.05,d
    return d

class QuietStatic(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

# Browser context firewall: actual permitted loopback static GETs; only test
# model origin/path OPTIONS/POST. All unexpected network attempts are ABORTED
# and recorded as failures, whether the product catches the network error or not.
class LoopbackMock:
    def __init__(self,app_origin):
        self.app_origin=app_origin;self.requests=[];self.preflight=[];self.lock=threading.Lock()
        owner=self
        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def _headers(self,status=200):
                self.send_response(status);self.send_header("Access-Control-Allow-Origin",owner.app_origin)
                self.send_header("Access-Control-Allow-Methods","POST,OPTIONS")
                self.send_header("Access-Control-Allow-Headers","Authorization,Content-Type")
                self.send_header("Vary","Origin")
                self.send_header("Content-Type","application/json; charset=UTF-8");self.end_headers()
            def do_OPTIONS(self):
                with owner.lock:owner.preflight.append({"path":self.path,"origin":self.headers.get("Origin"),"requestedMethod":self.headers.get("Access-Control-Request-Method")})
                self._headers(204 if self.path=="/v1/chat/completions" else 404)
            def do_POST(self):
                length=int(self.headers.get("Content-Length","0"))
                if not(0<length<=250000):
                    self._headers(400);return
                body=self.rfile.read(length)
                entry={"path":self.path,"origin":self.headers.get("Origin"),"authorization":self.headers.get("Authorization"),
                  "cookie":self.headers.get("Cookie"),"referer":self.headers.get("Referer"),"contentType":self.headers.get("Content-Type"),
                  "body":body.decode("utf-8",errors="strict")}
                with owner.lock:owner.requests.append(entry)
                try:
                    j=json.loads(body);user=json.loads(j["messages"][1]["content"]);context=user["context"];prompt=user["prompt"]
                    rain=next(l for l in context["layers"] if l.get("effectId")=="rain")
                    ops=[{"op":"setParam","layerId":rain["id"],"key":"speed","value":.73}]
                    status=200
                    result={"baseRevision":context["baseRevision"],"operations":ops,"summary":"本机 QA 模拟结构化响应","warnings":[],"unsupported":[]}
                    content_out=json.dumps(result,ensure_ascii=False)
                    if prompt=="QA_MOCK_BAD_JSON":content_out="<not-json>"
                    if prompt=="QA_MOCK_BAD_COMMAND":
                        result["operations"]=[{"op":"setParam","layerId":rain["id"],"key":"speed","value":99}]
                        content_out=json.dumps(result,ensure_ascii=False)
                    if prompt=="QA_MOCK_HTTP_401":
                        status=401
                        output={"error":"QA_FIXTURE_PRIVATE_ERROR_BODY_SHOULD_NOT_ECHO"}
                    else:
                        output={"choices":[{"message":{"content":content_out},"finish_reason":"stop"}]}
                    if prompt=="QA_MOCK_SLOW_CANCEL":time.sleep(2.5)
                    self._headers(status);self.wfile.write(json.dumps(output,ensure_ascii=False).encode())
                except (BrokenPipeError,ConnectionResetError):pass
                except Exception:
                    # Mock fixture malformed: fail closed; no printing raw input.
                    try:self._headers(400);self.wfile.write(b'{"error":"QA mock malformed request"}')
                    except OSError:pass
        self.server=http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler)
        self.origin=f"http://127.0.0.1:{self.server.server_port}"
        self.url=self.origin+"/v1/chat/completions"
        threading.Thread(target=self.server.serve_forever,daemon=True).start()
    def counts(self):
        with self.lock:return len(self.requests),len(self.preflight)
    def last(self):
        with self.lock:return copy.deepcopy(self.requests[-1])
    def safe_log(self):
        with self.lock:
            # All credentials and names are synthetic but don't persist header
            # contents anyway: record presence/exact dummy match, actual body hash,
            # origin/method and separately validated fields rather than raw secret.
            return [{"path":r["path"],"origin":r["origin"],"authDummyMatch":r["authorization"]=="Bearer "+SECRET_FIXTURE,
                     "cookiePresent":bool(r["cookie"]),"refererPresent":bool(r["referer"]),
                     "bodySHA256":hashlib.sha256(r["body"].encode()).hexdigest(),"bodyBytes":len(r["body"].encode())}
                     for r in self.requests]
    def close(self):self.server.shutdown();self.server.server_close()

# "expect" is loaded only in run mode; no browser when listing cases.
def tid(container,id):return container.get_by_test_id(id)

class Driver:
    def __init__(self,page,origin,out,photos,trigger):
        self.page=page;self.origin=origin;self.out=out;self.photo,self.audio=photos
        self.trigger=trigger;self.pid=None;self.editor=tid(page,"editor");self.modal=tid(page,"assistant-dialog")
        self.selected_target=None
    def get_project(self,rev=None,timeout=30):
        until=time.monotonic()+timeout;last=None
        while time.monotonic()<until:
            rows=self.page.evaluate(READ_HEADS)
            if self.pid is None and len(rows)==1:self.pid=rows[0]["head"]["id"]
            if self.pid:
                row=next((x for x in rows if x["head"]["id"]==self.pid),None)
                if row and row["row"]:
                    last=row["row"]["project"]
                    if rev is None or last["revision"]>=rev:
                        if rev is not None:assert last["revision"]==rev,(rev,last["revision"])
                        return last
            self.page.wait_for_timeout(130)
        raise AssertionError(("IDB head not reached",rev,last))
    def ready(self,container=None):
        c=self.editor if container is None else container
        expect(c.locator(".live-canvas-host")).to_have_attribute("data-render-ready","true",timeout=45000)
        expect(tid(c,"live-canvas")).to_be_visible(timeout=45000)
    def still(self,container,name):
        self.ready(container)
        canvas=tid(container,"live-canvas");last=None;data=None
        for _ in range(25):
            data=canvas.evaluate("c=>({w:c.width,h:c.height,png:c.toDataURL('image/png')})")
            assert data["w"]>=32 and data["h"]>=32 and data["png"].startswith("data:image/png;base64,")
            if data==last:break
            last=data;self.page.wait_for_timeout(85)
        else:raise AssertionError("actual native framebuffer failed fixed-time repeatability")
        path=self.out/(name+".png");path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(base64.b64decode(data["png"].split(",",1)[1]))
        with Image.open(path) as i:
            assert i.size==(data["w"],data["h"]) and i.format=="PNG"
            ar=np.asarray(i.convert("RGB"))
            assert float(np.percentile(ar,95)-np.percentile(ar,5))>12,"blank/flat framebuffer"
        return path
    def seek(self,t):
        node=tid(self.editor,"timeline-seek")
        node.fill(format(t,"g"))
        self.page.wait_for_timeout(180)
        near(float(node.input_value()),t,.002)
    def save(self,rev=None):
        btn=tid(self.editor,"save-project")
        expect(btn).to_be_enabled(timeout=30000);btn.click()
        expect(tid(self.editor,"save-status")).to_contain_text("已保存",timeout=35000)
        return self.get_project(rev)
    def new(self,title,image,audio):
        self.page.goto(self.origin);expect(tid(self.page,"home")).to_be_visible(timeout=30000)
        tid(self.page,"start-creation").click();expect(tid(self.page,"creation")).to_be_visible()
        if image:
            tid(self.page,"image-upload").set_input_files(str(self.photo))
            expect(self.page.locator(".material-photo")).to_have_attribute("alt",self.photo.name,timeout=15000)
        if audio:
            tid(self.page,"audio-upload").set_input_files(str(self.audio))
            expect(tid(self.page,"analysis-result")).to_contain_text("已完成",timeout=45000)
        title_input=tid(self.page,"project-title");title_input.fill(title);title_input.press("Tab")
        tid(self.page,"enter-editor").click();expect(self.editor).to_be_visible(timeout=45000);self.ready()
        p=self.get_project();assert p["title"]==title;near(p["duration"],30,.001)
        validate_blobs(snapshot(self.page),[v for v,on in ((self.photo,image),(self.audio,audio)) if on])
        assert bool(p["audioAssetId"])==audio
        self.seek(3.1);return self.save(p["revision"])
    def select(self,id):
        tid(self.editor,"layer-"+id).click();expect(tid(self.editor,"layer-"+id)).to_have_attribute("aria-pressed","true")
    def setup(self,name):
        p=self.get_project()
        if name in ("lock-rain","unlock-rain"):
            id=fx(p,"rain")["id"]
            tid(self.editor,"lock-"+id).click();q=self.get_project(p["revision"]+1)
            assert by_id(q,id)["locked"]==(name=="lock-rain")
        elif name=="duplicate-and-select-image":
            old=fx(p,"rain")["id"];self.select(old);tid(self.editor,"duplicate-layer").click();q=self.get_project(p["revision"]+1)
            a=[l for l in q["layers"] if l.get("effectId")=="rain"];assert len(a)==2
            self.selected_target=next(l["id"] for l in a if l["id"]!=old)
            self.select(one_kind(q,"image")["id"])
        elif name=="select-new-rain":
            assert self.selected_target is not None;self.select(self.selected_target);q=p
        else:raise ValueError(name)
        return self.save(q["revision"])
    def open(self):
        tid(self.editor,self.trigger).click();expect(self.modal).to_be_visible(timeout=15000)
        expect(tid(self.modal,"assistant-local")).to_have_attribute("aria-pressed","true")
        expect(tid(self.modal,"assistant-prompt")).to_have_value("")
    def local_plan(self,prompt):
        tid(self.modal,"assistant-prompt").fill(prompt)
        tid(self.modal,"assistant-plan").click()
    def preview_side(self,side,name):
        choice=tid(self.modal,"assistant-"+side)
        expect(choice).to_be_visible(timeout=15000)
        choice.click()
        return self.still(tid(self.modal,"assistant-canvas-"+side),name)
    def detail(self):
        # Extract displayed rows, not internal model state.
        return {"warnings":self.modal.locator(".assistant-warning li").all_text_contents(),
                "diffRows":self.modal.locator(".assistant-diff [role=listitem]").all_text_contents(),
                "alerts":self.modal.locator("[role=alert]").all_text_contents()}
    def close(self,escape=False):
        if escape:self.page.keyboard.press("Escape")
        else:self.modal.get_by_role("button",name="不应用",exact=True).click()
        expect(self.modal).to_have_count(0,timeout=15000);self.ready()
    def assert_plan_uncommitted(self,p):
        # The preview has already reached a real framebuffer. Wait through the
        # autosave delay, inspect actual persisted head, then confirm that no
        # intermediate mutation appeared. Save/reopen checks additionally cover
        # in-memory edits accidentally left behind after cancel.
        self.page.wait_for_timeout(1000)
        assert self.get_project()==p,"preview mutated persistent head before apply"
    def verify_planned(self,p,c:Case,base:Path):
        prefix=c.key
        detail=self.detail()
        assert detail["diffRows"],("accepted plan missing actual diff",detail)
        if c.notice:assert c.notice in " ".join(detail["warnings"]),detail
        mode="assistant-partial-apply" if c.kind.startswith("partial") else "assistant-apply"
        if c.kind.startswith("partial"):
            expect(tid(self.modal,"assistant-apply")).to_have_count(0)
            expect(tid(self.modal,mode)).to_have_text("仅应用可识别部分")
        else:expect(tid(self.modal,"assistant-partial-apply")).to_have_count(0)
        # The two previews are rendered at identical actual paused editor time.
        fixed=self.modal.locator(".assistant-preview-top .assistant-kicker").inner_text()
        assert format(c.time,".2f")+"s" in fixed,fixed
        after=self.preview_side("after",prefix+"/preview-after")
        expect(tid(self.modal,mode)).to_be_enabled(timeout=45000)
        before=self.preview_side("before",prefix+"/preview-before")
        expect(tid(self.modal,mode)).to_be_disabled()
        after2=self.preview_side("after",prefix+"/preview-after-repeat")
        replay=restoration(after,after2)
        delta=raster_delta(before,after)
        if c.visual=="ratio":assert not delta["sameShape"],delta
        elif c.visual=="change":assert delta["sameShape"] and delta["changedGt2Pixels"]>0,delta
        self.assert_plan_uncommitted(p)
        return {"detail":detail,"fixedTime":fixed,"previewDelta":delta,"previewARepeat":replay,
                "baseFrameSHA":file_sha(base),"beforeFrameSHA":file_sha(before),"afterFrameSHA":file_sha(after),
                "previewBeforeVsEditorCoarse":coarse_match(before,base)},mode
    def special_oracle(self,c,p,q):
        if c.key=="L24":
            # existing rain (density, strength, size explicit) receives the light
            # variant as well as time range; the current independent descriptor
            # defaults are density=.48, strength=.48, size=1, each scaled .65.
            expect_q=copy.deepcopy(p);l=fx(expect_q,"rain")
            l["range"]={"start":0,"end":10}
            l["params"].update({"density":.312,"strength":.312,"size":.65})
            same(expect_q,q)
        elif c.key=="L40":
            expected=copy.deepcopy(p);by_id(expected,self.selected_target)["params"]["speed"]=.5;same(expected,q)
        elif c.oracle:c.oracle(p,q)
        else:raise AssertionError("accepted commit has no independent oracle")
    def local(self,c):
        if c.setup:self.setup(c.setup)
        self.seek(c.time);p=self.save();base=self.still(self.editor,c.key+"/editor-before")
        self.open();self.local_plan(c.prompt)
        if c.kind=="input-error":
            expect(self.modal.locator(".assistant-editor [role=alert]")).to_contain_text(c.notice,timeout=20000)
            alert=self.modal.locator(".assistant-editor [role=alert]").inner_text()
            expect(tid(self.modal,"assistant-canvas-after")).to_have_count(0)
            expect(tid(self.modal,"assistant-apply")).to_be_disabled()
            self.assert_plan_uncommitted(p);self.close();assert self.save(p["revision"])==p
            return {"alert":alert,"unchangedPixels":restoration(base,self.still(self.editor,c.key+"/input-error"))}
        expect(self.modal.locator(".assistant-preview h3")).to_be_visible(timeout=20000)
        if c.kind=="reject":
            expect(tid(self.modal,"assistant-canvas-after")).to_be_visible(timeout=45000)
            self.ready(tid(self.modal,"assistant-canvas-after"))
            detail=self.detail();assert not detail["diffRows"],("rejected plan had changes",detail)
            assert detail["warnings"],("rejection no explanation",detail)
            if c.notice:assert c.notice in " ".join(detail["warnings"]),detail
            apply=self.modal.locator('[data-testid="assistant-apply"],[data-testid="assistant-partial-apply"]')
            expect(apply).to_have_count(1);expect(apply).to_be_disabled()
            self.assert_plan_uncommitted(p);self.close()
            q=self.save(p["revision"]);assert q==p
            return {"detail":detail,"unchangedPixels":restoration(base,self.still(self.editor,c.key+"/editor-rejected")),
                    "revision":p["revision"]}
        detail,mode=self.verify_planned(p,c,base)
        if c.kind in ("cancel","edit-cancel","escape-cancel","partial-cancel"):
            if c.kind=="edit-cancel":
                tid(self.modal,"assistant-prompt").fill("更高级更有氛围")
                expect(tid(self.modal,"assistant-canvas-after")).to_have_count(0)
                expect(tid(self.modal,"assistant-apply")).to_be_disabled()
            self.close(escape=c.kind=="escape-cancel")
            q=self.save(p["revision"]);assert q==p
            detail["unchangedPixels"]=restoration(base,self.still(self.editor,c.key+"/editor-cancelled"))
            return detail
        tid(self.modal,mode).click()
        expect(self.modal).to_have_count(0,timeout=15000);self.ready()
        q=self.get_project(p["revision"]+1)
        self.special_oracle(c,p,q)
        self.save(q["revision"]);self.seek(c.time);f=self.still(self.editor,c.key+"/editor-after")
        d=raster_delta(base,f)
        if c.visual=="change":
            # Structural validation is separate; normal visual actions must
            # exhibit real visible RGB differences at fixed time, both sides.
            assert d["sameShape"] and d["changedGt2Pixels"]>=5 and d["MAEByte"]>.001,d
        elif c.visual=="ratio":assert not d["sameShape"],d
        detail.update(editorDelta=d,previewAfterVsEditorCoarse=coarse_match(self.out/(c.key+"/preview-after.png"),f),revisionBefore=p["revision"],revisionAfter=q["revision"],
                      actualProjectSHA=hashlib.sha256(json.dumps(q,sort_keys=True,ensure_ascii=False).encode()).hexdigest())
        if c.key in ("L02","L03","L04","L05"):
            # Verify the ordinary user-facing editable inspector reflects the
            # committed authored state (no AI-only hidden UI).
            self.select(fx(q,"rain")["id"])
            target={"L02":("param-speed",1.25),"L03":("param-density",.25),
                    "L04":("transform-opacity",.4),"L05":("param-color","#AABBCC")}[c.key]
            visible=tid(self.editor,target[0]);expect(visible).to_be_visible()
            val=visible.input_value()
            if isinstance(target[1],str):assert val.upper()==target[1].upper(),val
            else:near(float(val),target[1],.001)
            detail["actualEditableInspectorValue"]=val
        if c.key=="L28":
            # A meteor can be sparse at any one timestamp. Predeclare a finite
            # in-range sweep plus out-of-range controls, using actual project
            # undo/redo and deterministic seeks, not synthesized pixels.
            r=fx(q,"meteors")["range"]
            sample_times=[round(r["start"]+(r["end"]-r["start"])*(i+.5)/9,2) for i in range(9)]
            sample_times=[1.,*sample_times,25.]
            with_m=[]
            for i,t in enumerate(sample_times):
                self.seek(t);with_m.append(self.still(self.editor,c.key+f"/meteor-with-{i}"))
            tid(self.editor,"undo").click();u=self.get_project(q["revision"]+1);same(p,u)
            sweep=[]
            for i,t in enumerate(sample_times):
                self.seek(t);without=self.still(self.editor,c.key+f"/meteor-without-{i}")
                sweep.append({"time":t,**raster_delta(without,with_m[i])})
            assert sweep[0]["exact"] and sweep[-1]["exact"],sweep
            assert any(x["changedGt2Pixels"]>=5 and x["MAEByte"]>.001 for x in sweep[1:-1]),sweep
            tid(self.editor,"redo").click();v=self.get_project(u["revision"]+1);same(q,v)
            self.seek(c.time);restoration(f,self.still(self.editor,c.key+"/meteor-redo"))
            detail["realTemporalVisibilitySweep"]=sweep
        if c.undo:
            tid(self.editor,"undo").click();u=self.get_project(q["revision"]+1);same(p,u)
            self.seek(c.time);ur=restoration(base,self.still(self.editor,c.key+"/editor-undo"))
            tid(self.editor,"redo").click();r=self.get_project(u["revision"]+1);same(q,r)
            self.seek(c.time);rr=restoration(f,self.still(self.editor,c.key+"/editor-redo"))
            detail.update(undoExactContent=True,redoExactContent=True,undoPixels=ur,redoPixels=rr)
        return detail
    def bundle(self,name):
        with self.page.expect_download(timeout=60000) as event:tid(self.editor,"download-project").click()
        path=self.out/(name+".musecanvas");path.parent.mkdir(parents=True,exist_ok=True);event.value.save_as(str(path))
        return path,parse_bundle(path)
    def persisted_replay(self,prefix):
        self.seek(3.1);p=self.save();frame=self.still(self.editor,prefix+"/pre-reload")
        path,bundle=self.bundle(prefix+"/actual-project")
        assert bundle["manifest"]["project"]==p
        self.page.reload();expect(tid(self.page,"home")).to_be_visible(timeout=30000)
        tid(self.page,"open-"+self.pid).click();expect(self.editor).to_be_visible(timeout=45000);self.ready()
        r=self.get_project(p["revision"]);assert r==p
        near(float(tid(self.editor,"timeline-seek").input_value()),3.1,.002)
        repeat=restoration(frame,self.still(self.editor,prefix+"/post-reload"))
        return {"bundleSHA":bundle["sha256"],"bundleBytes":bundle["bytes"],"bundleAssetHashes":sorted(bundle["records"]),"nativeReplay":repeat}

def assert_outbound_payload(displayed,received,p,mock):
    """Independent allowlist and explicit preview/body equality, synthetic only."""
    body=json.loads(received["body"])
    assert set(body)=={"model","messages","response_format","max_tokens","stream"},body.keys()
    assert body["model"]==displayed["qa_model"]=="qa-loopback-protocol"
    assert body["response_format"]=={"type":"json_object"} and body["max_tokens"]==4096 and body["stream"] is False
    assert body["messages"][0]=={"role":"system","content":displayed["instructions"]}
    assert body["messages"][1]["role"]=="user"
    data=json.loads(body["messages"][1]["content"])
    assert data=={"prompt":displayed["prompt"],"context":displayed["context"]}
    c=data["context"]
    assert set(c)=={"baseRevision","canvas","duration","hasAudio","layers","tracks","audioMappings","timeline","selectedLayerId","templates","effects","registry","highEnergyCandidates"}
    assert c["baseRevision"]==p["revision"] and c["hasAudio"]==bool(p["audioAssetId"])
    assert c["canvas"]==p["canvas"] and c["duration"]==p["duration"]
    assert len(c["layers"])==len(p["layers"])
    for index,(actual,alias) in enumerate(zip(p["layers"],c["layers"]),1):
        assert alias["id"]==f"layer-{index}"
        assert alias["kind"]==actual["kind"]
        assert alias["transform"]==actual["transform"] and alias["params"]==actual["params"]
        assert not set(alias).intersection({"name","text","assetId","coverAssetId","lyricsAssetId","title","url","filename"}),set(alias)
    # All these canaries are authored exclusively for this disposable test.
    cans=[SECRET_FIXTURE,TITLE_CANARY,PHOTO_CANARY,AUDIO_CANARY,LAYER_CANARY,TEXT_CANARY,p["id"]]
    cans += [a["id"] for a in p["assets"]]+[l["id"] for l in p["layers"]]
    assert all(can not in json.dumps(body,ensure_ascii=False) for can in cans),"forbidden synthetic canary in payload"
    assert all(can not in json.dumps(displayed,ensure_ascii=False) for can in cans),"forbidden synthetic canary in preview"
    assert received["path"]=="/v1/chat/completions" and received["origin"]==mock.app_origin
    assert received["authorization"]=="Bearer "+SECRET_FIXTURE,"dummy token did not appear only in authorized header"
    assert not received["cookie"] and not received["referer"],"credential/referrer leakage"
    assert received["contentType"].startswith("application/json")
    return {"displayedVsActualBody":True,"contextKeys":sorted(c),"layerAliases":[l["id"] for l in c["layers"]],
            "forbiddenSyntheticCanariesAbsent":len(cans),"headerTokenOnly":True,
            "cookieOmitted":True,"refererOmitted":True,"generatedCandidateCount":len(c["highEnergyCandidates"]),
            "requestSHA":hashlib.sha256(received["body"].encode()).hexdigest()}

def run_model(driver:Driver,context,mock:LoopbackMock,report):
    d=driver;page=d.page;modal=d.modal
    def result(key,detail):
        report.append({"id":key,"kind":"loopback-mock","passed":True,"detail":detail})
    def total():return mock.counts()[0]
    def wait_posts(n):
        deadline=time.monotonic()+20
        while time.monotonic()<deadline and total()<n:page.wait_for_timeout(70)
        assert total()==n,(n,total())
    def unchanged(p,frame,name):
        q=d.save(p["revision"]);assert q==p
        return restoration(frame,d.still(d.editor,name))
    def fields(endpoint,prompt,key=SECRET_FIXTURE):
        tid(modal,"assistant-model").click()
        expect(tid(modal,"assistant-model")).to_have_attribute("aria-pressed","true")
        modal.get_by_label("支持 JSON 的 Chat Completions 完整地址",exact=True).fill(endpoint)
        modal.get_by_label("模型名称",exact=True).fill("qa-loopback-protocol")
        modal.get_by_label("临时 API 密钥",exact=True).fill(key)
        tid(modal,"assistant-prompt").fill(prompt)
    def prepared(endpoint,prompt):
        fields(endpoint,prompt)
        p0=mock.counts()
        tid(modal,"assistant-prepare-model").click()
        node=tid(modal,"assistant-model-request");expect(node).to_be_visible(timeout=20000)
        expect(node).to_contain_text(endpoint)
        expect(node).to_contain_text("qa-loopback-protocol")
        expect(node).to_contain_text("第三方模型可能")
        # Make sure the configured key isn't surfaced in the outbound JSON.
        expect(modal.get_by_label("临时 API 密钥",exact=True)).to_have_value("")
        displayed=json.loads(node.locator("pre").inner_text())
        assert set(displayed)=={"prompt","context","instructions"},displayed.keys()
        displayed["qa_model"]="qa-loopback-protocol"
        assert displayed["prompt"]==prompt
        assert SECRET_FIXTURE not in json.dumps(displayed,ensure_ascii=False)
        page.wait_for_timeout(1100);assert mock.counts()==p0,"prepare unexpectedly contacted model"
        return displayed
    def approved_error(prompt,notice=None):
        p=d.get_project();frame=d.still(d.editor,prompt+"/pre");d.open()
        displayed=prepared(mock.url,prompt);n=total()
        tid(modal,"assistant-confirm-model").click();wait_posts(n+1)
        expect(modal.locator(".assistant-editor [role=alert]")).to_be_visible(timeout=20000)
        alerts=modal.locator(".assistant-editor [role=alert]").all_text_contents()
        assert alerts and "QA_FIXTURE_PRIVATE_ERROR_BODY_SHOULD_NOT_ECHO" not in " ".join(alerts)
        if notice:assert notice in " ".join(alerts),alerts
        expect(tid(modal,"assistant-apply")).to_be_disabled()
        expect(tid(modal,"assistant-confirm-model")).to_have_count(0)
        d.assert_plan_uncommitted(p)
        page.wait_for_timeout(450);assert total()==n+1
        checked=assert_outbound_payload(displayed,mock.last(),p,mock)
        d.close();return {"alert":alerts,"unchangedPixels":unchanged(p,frame,prompt+"/post"),"payload":checked}
    # Fresh context. All data and cookie deliberately synthetic. Cookies normally
    # scope to this host (not port); credentials=omit must still omit the cookie.
    context.add_cookies([{"name":"QA_SYNTH_SESSION","value":"never-send-this-cookie","url":mock.origin}])
    d.new(TITLE_CANARY,True,True)
    d.local(Case("MOCK-SETUP-1","添加雨滴","apply",effect_adder("rain")))
    d.local(Case("MOCK-SETUP-2",f"添加文字《{TEXT_CANARY}》","apply",add_text(TEXT_CANARY)))
    p=d.get_project();d.select(fx(p,"rain")["id"])
    name=tid(d.editor,"layer-name");name.fill(LAYER_CANARY);name.press("Tab")
    p=d.get_project(p["revision"]+1);assert fx(p,"rain")["name"]==LAYER_CANARY
    p=d.save(p["revision"]);initial=mock.counts();assert initial==(0,0),initial

    # M01 default local, no preconfigured credentials, insecure endpoint rejected.
    d.seek(3.1);base=d.still(d.editor,"M01/pre");d.open()
    tid(modal,"assistant-model").click()
    for label in ("支持 JSON 的 Chat Completions 完整地址","模型名称","临时 API 密钥"):
        expect(modal.get_by_label(label,exact=True)).to_have_value("")
    fields("http://example.invalid/v1/chat/completions","调整雨滴速度")
    tid(modal,"assistant-prepare-model").click()
    expect(modal.locator(".assistant-editor [role=alert]")).to_contain_text("端点须为HTTPS")
    expect(tid(modal,"assistant-confirm-model")).to_have_count(0)
    page.wait_for_timeout(800);assert mock.counts()==initial
    d.close();result("M01",{"noRequest":True,"unchangedPixels":unchanged(p,base,"M01/post")})

    # M02 exact preview created locally; editing the prompt revokes even the
    # unsent request. Closing a second prepared request also makes no traffic.
    d.open();prepared(mock.url,"调整雨滴速度")
    tid(modal,"assistant-prompt").fill("调慢雨滴")
    expect(tid(modal,"assistant-model-request")).to_have_count(0)
    expect(tid(modal,"assistant-confirm-model")).to_have_count(0)
    page.wait_for_timeout(750);assert mock.counts()==initial
    prepared(mock.url,"调慢雨滴");d.close();page.wait_for_timeout(800);assert mock.counts()==initial
    result("M02",{"promptEditRevokesPreparedPayload":True,"closeNoRequest":True,"unchangedPixels":unchanged(p,base,"M02/post")})

    # M03 and M04 are separately gated: sent request != approved project changes.
    d.open();display=prepared(mock.url,"调慢雨滴");assert total()==0
    tid(modal,"assistant-confirm-model").click();wait_posts(1)
    checked=assert_outbound_payload(display,mock.last(),p,mock)
    expect(tid(modal,"assistant-canvas-after")).to_be_visible(timeout=45000)
    expect(tid(modal,"assistant-confirm-model")).to_have_count(0)
    d.assert_plan_uncommitted(p);page.wait_for_timeout(500);assert total()==1
    result("M03",checked)
    modelcase=Case("M04","调慢雨滴","apply",patch_fx("rain",{"speed":.73}),undo=True)
    detail,mode=d.verify_planned(p,modelcase,base)
    tid(modal,mode).click();expect(modal).to_have_count(0);d.ready()
    q=d.get_project(p["revision"]+1);modelcase.oracle(p,q);d.save(q["revision"])
    f=d.still(d.editor,"M04/after");change=raster_delta(base,f)
    assert change["sameShape"] and change["changedGt2Pixels"]>=5 and change["MAEByte"]>.001,change
    tid(d.editor,"undo").click();u=d.get_project(q["revision"]+1);same(p,u);d.seek(3.1)
    ru=restoration(base,d.still(d.editor,"M04/undo"))
    tid(d.editor,"redo").click();v=d.get_project(u["revision"]+1);same(q,v);d.seek(3.1)
    rr=restoration(f,d.still(d.editor,"M04/redo"))
    assert total()==1
    detail.update(editorDelta=change,previewAfterVsEditorCoarse=coarse_match(d.out/"M04/preview-after.png",f),undo=ru,redo=rr,onlyOnePost=True)
    result("M04",detail)

    # M05/M06 actual HTTP not an injected fetch return. The received output is
    # deliberately malformed in two ways; application must not mutate project.
    result("M05",{"invalidJSON":approved_error("QA_MOCK_BAD_JSON","JSON"),
                  "outOfBoundsCommand":approved_error("QA_MOCK_BAD_COMMAND")})
    result("M06",approved_error("QA_MOCK_HTTP_401","HTTP 401"))

    # M07 close after consent and actual request arrival. Late fixture response
    # must not resurrect plan, mutate project, or silently resend.
    p=d.get_project();base=d.still(d.editor,"M07/pre");n=total()
    d.open();display=prepared(mock.url,"QA_MOCK_SLOW_CANCEL")
    tid(modal,"assistant-confirm-model").click();wait_posts(n+1)
    payload_check=assert_outbound_payload(display,mock.last(),p,mock)
    # Close via real cancel action while mock deliberately holds response.
    expect(modal.get_by_text("等待模型响应…",exact=False)).to_be_visible(timeout=15000)
    d.close();page.wait_for_timeout(3100);assert total()==n+1
    d.open();expect(tid(modal,"assistant-model")).to_have_attribute("aria-pressed","false")
    expect(tid(modal,"assistant-model-request")).to_have_count(0)
    expect(tid(modal,"assistant-canvas-after")).to_have_count(0)
    d.close()
    result("M07",{"cancelledAfterAuthorizedPost":True,"noRetryOrLatePlan":True,
                  "payload":payload_check,"unchangedPixels":unchanged(p,base,"M07/post")})

    # M08 scan the test profile only: actual Web Storage, real project DB rows and
    # actual portable bytes. No assertion about an arbitrary real provider's logs.
    p=d.save();st=snapshot(page);hashes=validate_blobs(st,[d.photo,d.audio])
    stores=page.evaluate("""async()=>({local:Object.entries(localStorage),session:Object.entries(sessionStorage),dbNames:(await indexedDB.databases()).map(d=>d.name),cacheNames:typeof caches==='undefined'?[]:await caches.keys()})""")
    # This app uses only the known project DB. Unexpected DB/cache storage is a
    # non-pass until investigated rather than assuming it contains no key.
    assert set(stores["dbNames"])=={"musecanvas-projects-v1"},stores["dbNames"]
    assert not stores["cacheNames"],stores["cacheNames"]
    bad=[SECRET_FIXTURE,"qa-loopback-protocol",mock.url,"QA_FIXTURE_PRIVATE_ERROR_BODY_SHOULD_NOT_ECHO"]
    joined=json.dumps({"db":st,"storage":stores},ensure_ascii=False)
    assert all(x not in joined for x in bad),"model config persisted in actual app storage"
    path,info=d.bundle("M08/actual-project");raw=path.read_bytes()
    assert all(x.encode() not in raw for x in bad),"model config persisted in actual portable bundle"
    assert info["manifest"]["project"]==p
    replay=d.persisted_replay("M08/reopen");d.open();tid(modal,"assistant-model").click()
    for label in ("支持 JSON 的 Chat Completions 完整地址","模型名称","临时 API 密钥"):
        expect(modal.get_by_label(label,exact=True)).to_have_value("")
    d.close()
    # Expected five requests: success, malformed JSON, invalid value, HTTP401,
    # explicitly authorized slow/cancelled. Not one real model call.
    assert total()==5,total()
    result("M08",{"keysAbsentInActualStorageAndBundle":True,"configResetAfterReload":True,
                  "assetBytesVerified":hashes,"bundleSHA":info["sha256"],"portableAndReload":replay,
                  "actualPOSTs":total(),"realModelCalls":0,"preflightCount":mock.counts()[1]})

def frozen_hashes(dist,js,css):
    mf=freeze_manifest(dist)
    for ext,expected in ((".js",js),(".css",css)):
        assert re.fullmatch("[0-9A-Fa-f]{64}",expected),("expected SHA256",ext)
        main={name:h for name,h in mf.items() if name.startswith("assets/index-") and name.endswith(ext)}
        assert len(main)==1,("expected exactly one frozen main artifact",ext,main)
        assert expected.lower()==next(iter(main.values())),("frozen artifact mismatch",ext,main)
    return mf

def describe():
    return {g:[{"id":c.key,"prompt":c.prompt,"expected":c.kind,"visualGate":"actual "+c.visual,
               "fixedTimeSec":c.time,"undoRedo":c.undo,"notice":c.notice,"setup":c.setup} for c in cases]
            for g,cases in GROUPS.items()}

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--plan-only",action="store_true",help="No browser/GPU; print declared cases.")
    cli.add_argument("--dist",type=Path)
    cli.add_argument("--output",type=Path)
    cli.add_argument("--chromium",default="/tmp/chromium")
    cli.add_argument("--expect-js",help="Exact frozen main JS SHA-256 from coordinator.")
    cli.add_argument("--expect-css",help="Exact frozen main CSS SHA-256 from coordinator.")
    cli.add_argument("--assistant-trigger",default="assistant-open")
    cli.add_argument("--only",choices=["image","scene","silent","model","reflow-replay"],help="A diagnostic subset, never full acceptance. reflow-replay isolates the actual text+aspect replay sequence.")
    args=cli.parse_args()
    manifest=describe()
    planned_local=sum(map(len,GROUPS.values()))
    if args.plan_only:
        print(json.dumps({"status":"PLAN_ONLY_NOT_EXECUTED","plannedLocalCommands":planned_local,"local":manifest,
                          "loopbackMock":dict(MODEL_CASES)},ensure_ascii=False,indent=2));return 0
    if not(args.dist and args.output and args.expect_js and args.expect_css):
        cli.error("run requires frozen --dist / --output / --expect-js / --expect-css")
    # Delay playwright import until execution. This script has not been run
    # against the production UI merely by py_compile or --plan-only.
    from playwright.sync_api import sync_playwright
    global expect
    from playwright.sync_api import expect
    dist=args.dist.resolve();out=args.output.resolve()
    assert dist.is_dir() and (dist/"index.html").is_file(),dist
    if out.exists():assert not any(out.iterdir()),"use a fresh evidence directory for each execution"
    out.mkdir(parents=True,exist_ok=True)
    frozen=frozen_hashes(dist,args.expect_js,args.expect_css)
    photos=fixture(out/"synthetic-fixtures")
    local=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(QuietStatic,directory=str(dist)))
    threading.Thread(target=local.serve_forever,daemon=True).start()
    origin=f"http://127.0.0.1:{local.server_port}"
    mock=LoopbackMock(origin)
    summary={"scope":"frozen production user-entry, native framebuffer + IDB + actual HTTP loopback mock",
             "status":"RUNNING","realThirdPartyModelTested":False,"plannedLocalCommandCount":planned_local,
             "subset":args.only,"frozenDistSHA256":frozen,
             "fixtureHashes":{p.name:file_sha(p) for p in photos},"groups":[]}
    def scrub(x):
        # No private user data exists, but remove local executor paths and dummy
        # auth secret from failure traces for public report suitability.
        if isinstance(x,str):
            x=x.replace(str(dist),"<frozen-dist>").replace(str(out),"<qa-output>").replace(str(Path.cwd()),"<cwd>")
            x=re.sub(r"/workspace/scratch/[^/\s\"']+","<qa-root>",x)
            return x.replace(SECRET_FIXTURE,"<synthetic-auth-redacted>")
        if isinstance(x,dict):return {k:scrub(v) for k,v in x.items()}
        if isinstance(x,list):return [scrub(v) for v in x]
        return x
    def flush():
        (out/"summary.json").write_text(json.dumps(scrub(summary),ensure_ascii=False,indent=2)+"\n")
    flush()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=[
                "--no-sandbox","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist"])
            # C1 exposed stale/resized live text pixels after portrait→landscape.
            # Reflow diagnostic uses the same original six user cases and exact
            # save/reload oracle, preserving full-sequence acceptance separately.
            routed_groups=GROUPS if args.only!="reflow-replay" else {"image":[c for c in IMAGE_CASES if c.key in {"L01","L09","L10","L11","L36","L37"}]}
            chosen=["image"] if args.only=="reflow-replay" else [args.only] if args.only else [*GROUPS,"model"]
            for g in chosen:
                folder=out/g;folder.mkdir(exist_ok=True)
                c=browser.new_context(viewport={"width":1440,"height":900},device_scale_factor=1,
                    accept_downloads=True,locale="zh-CN",reduced_motion="no-preference",
                    service_workers="block")
                pg=c.new_page();errors=[];console=[];external=[];http_events=[];planned=[]
                record={"group":g,"cases":planned,"pageErrors":errors,"consoleErrors":console,
                        "blockedExternalAttempts":external,"modelResponses":http_events}
                summary["groups"].append(record)
                def firewall(route):
                    req=route.request;u=urlparse(req.url);src=f"{u.scheme}://{u.netloc}"
                    if u.scheme in ("data","blob"):return route.continue_()
                    if src==origin and req.method in ("GET","HEAD"):return route.continue_()
                    if g=="model" and src==mock.origin and u.path=="/v1/chat/completions" and req.method in ("OPTIONS","POST") and not u.query:
                        return route.continue_()
                    external.append({"method":req.method,"originAndPath":src+u.path})
                    return route.abort("blockedbyclient")
                c.route("**/*",firewall)
                pg.on("pageerror",lambda e:errors.append(str(e)))
                pg.on("console",lambda m:console.append(m.text) if m.type=="error" else None)
                pg.on("response",lambda r:http_events.append({"status":r.status,"method":r.request.method}) if r.url.startswith(mock.origin+"/") else None)
                driver=Driver(pg,origin,folder,photos,args.assistant_trigger)
                try:
                    if g=="model":
                        run_model(driver,c,mock,planned)
                    else:
                        driver.new("QA_LOCAL_"+g.upper(),g=="image",g!="silent")
                        for index,case in enumerate(routed_groups[g]):
                            try:
                                data=driver.local(case);planned.append({"id":case.key,"prompt":case.prompt,"kind":case.kind,"passed":True,"detail":data})
                            except Exception as exc:
                                planned.append({"id":case.key,"prompt":case.prompt,"kind":case.kind,"passed":False,"error":str(exc),"trace":traceback.format_exc()})
                                try:pg.screenshot(path=str(folder/(case.key+"-failure.png")),full_page=True)
                                except Exception:pass
                                for pending in routed_groups[g][index+1:]:
                                    planned.append({"id":pending.key,"prompt":pending.prompt,"kind":pending.kind,"passed":None,"reason":"blocked by earlier dependent case"})
                                raise
                            finally:flush()
                        record["persistedRealProject"]=driver.persisted_replay("final-storage")
                        assert mock.counts()==(0,0),"local rules caused model traffic"
                    assert not errors and not external,(errors,external)
                    # The deliberately returned mock 401 may log one Failed to load
                    # resource status. Record console output, do not conceal it;
                    # every other error is unexpected for a successful group.
                    allowed=[m for m in console if g=="model" and "401" in m and "Failed to load resource" in m]
                    assert len(allowed)<=1 and len(console)==len(allowed),console
                    record["passed"]=True
                except Exception as exc:
                    record["passed"]=False;record["error"]=str(exc)
                    if g!="model":
                        attempted={x["id"] for x in planned}
                        for x in routed_groups[g]:
                            if x.key not in attempted:
                                planned.append({"id":x.key,"prompt":x.prompt,"kind":x.kind,"passed":None,"reason":"group setup or prior dependency failed"})
                    if g=="model":
                        attempted={x["id"] for x in planned}
                        pending=[k for k,_ in MODEL_CASES if k not in attempted]
                        if pending:
                            planned.append({"id":pending[0],"kind":"loopback-mock","passed":False,"error":str(exc),"trace":traceback.format_exc()})
                            for rest in pending[1:]:planned.append({"id":rest,"kind":"loopback-mock","passed":None,"reason":"blocked by earlier dependent case"})
                        try:pg.screenshot(path=str(folder/"mock-failure.png"),full_page=True)
                        except Exception:pass
                finally:
                    c.close();flush()
            browser.close()
    except Exception as exc:
        summary["executionFailure"]={"error":str(exc),"trace":traceback.format_exc()}
    finally:
        summary["distUnchangedDuringRun"]=(freeze_manifest(dist)==frozen)
    summary["loopbackMockEvidence"]={"postRequests":mock.safe_log(),"preflights":mock.preflight,"realThirdPartyModelCalls":0,
                                     "warning":"Synthetic mock protocol, no actual model service, inference quality or billing verified"}
    local.shutdown();local.server_close();mock.close()
    counts={}
    for g in summary["groups"]:
        for row in g["cases"]:
            k="pass" if row["passed"] is True else "fail" if row["passed"] is False else "blocked"
            counts[k]=counts.get(k,0)+1
    local_pass=sum(1 for g in summary["groups"] if g["group"]!="model" for r in g["cases"] if r["passed"] is True)
    model_pass=sum(1 for g in summary["groups"] if g["group"]=="model" for r in g["cases"] if r["passed"] is True)
    full=not args.only and "executionFailure" not in summary and summary["distUnchangedDuringRun"] and all(g.get("passed") for g in summary["groups"]) and local_pass==planned_local and model_pass==len(MODEL_CASES)
    subset_ok=bool(args.only and len(summary["groups"])==1 and "executionFailure" not in summary and summary["distUnchangedDuringRun"] and all(g.get("passed") for g in summary["groups"]))
    summary.update(status="PASS_FULL_LOCAL_AND_MOCK" if full else "SUBSET_ONLY" if subset_ok else "FAIL_OR_INCOMPLETE",
                   counts=counts,localCommandPass=local_pass,loopbackProtocolCasePass=model_pass,
                   unverified=["Real external provider availability, model output quality, actual billing or provider retention policy","Physical GPU/device performance, not measured by this script"])
    flush()
    print(json.dumps({"status":summary["status"],"counts":counts,"localCommandPass":local_pass,"loopbackProtocolCasePass":model_pass},ensure_ascii=False))
    return 0 if full or subset_ok else 1

if __name__=="__main__":
    raise SystemExit(main())
