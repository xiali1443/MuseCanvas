#!/usr/bin/env python3
"""Independent frozen MuseCanvas song-to-visual UI QA.

Actual input files, browser UI, HTTP loopback protocol mocks, native image
decode/framebuffers, read-only IndexedDB, actual downloads. No production app
imports/state mutation, no third-party provider/credentials, no real AI quality
claim. --plan-only and --fixture-self-test never open a browser/GPU.
"""
from __future__ import annotations

import argparse
import base64
import copy
import functools
import hashlib
import http.server
import io
import json
import math
import re
import sys
import threading
import time
import traceback
import urllib.parse
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, PngImagePlugin
from browser_evidence import freeze_manifest
from storage_evidence import snapshot, validate_blobs
sys.path.insert(0, str(Path(__file__).parents[1] / 'acceptance'))
from project_bundle_oracle import parse as parse_bundle

PREFIX='song-visual-'
TEXT_PATH='/v1/chat/completions'
IMAGE_PATH='/v1/images/generations'
TEXT_KEY='QA_SONG_TEXT_NOT_REAL_KEY_a55b8'
IMAGE_KEY='QA_SONG_IMAGE_NOT_REAL_KEY_e38c1'
TEXT_MODEL='qa-loopback-song-text-model'
IMAGE_MODEL='qa-loopback-song-raster-model'
PRIVATE_ERROR='QA_PROVIDER_PRIVATE_ERROR_BODY_NEVER_ECHO'
PRIVATE_LOW='QA_PRIVATE_LOW_FILE_4bdc.wav'
PRIVATE_HIGH='QA_PRIVATE_HIGH_FILE_9b27.wav'
PRIVATE_ART='QA_PRIVATE_OWN_ART_a21d.png'
EXPLICIT_BRIEF='QA_EXPLICIT_BRIEF dusk over a quiet harbor'
ART_PROMPT='A quiet original harbor under a blue evening with amber lanterns'
EDITED_ART_PROMPT='A quiet original harbor with turquoise water and amber lanterns'
ALLOWED_EFFECTS={'rain','snow','fireflies','petals','bokeh','grain','ripple','stars','spectrum','edge-glow','dynamic-light','meteors','fog','aurora','dust'}
DEFAULT_TEMPLATES=('luminous-reef','afterglow-highway','bloom-within','two-moons','starry-reverie','vinyl-memories')
IMAGE_SIZES={'1024x1024':(1024,1024),'1536x1024':(1536,1024),'1024x1536':(1024,1536)}
PROFILE_KEYS={'durationSec','channels','sampleRate','rms','peak','silent','bandPower','tempo','highEnergyCandidates','segments','analysisStatus'}
PLAN={
 'title':'QA 原创港湾方案',
 'description':'基于可测声学特征设计，不声称识别真实歌曲或歌词。',
 'imagePrompt':ART_PROMPT,
 'background':'#172446','fit':'contain',
 'effects':[
   {'effectId':'rain','params':{'strength':.35,'density':.72,'speed':1,'audioResponse':0,'color':'#C0E9FF'},
    'opacity':.88,'blendMode':'normal','mappings':[{'key':'strength','feature':'low','amount':.4,'mode':'add'}]},
   {'effectId':'dynamic-light','params':{'strength':.35,'speed':.8,'audioResponse':0,'color':'#E3BD81'},
    'opacity':.7,'blendMode':'screen','mappings':[{'key':'strength','feature':'energy','amount':.3,'mode':'add'}]},
 ]
}
# Predeclared independent groups; no passing count from plan generation.
GROUPS={
 'defaults':[
  ('D01','All six defaults selectable; actual selected-song Starry Reverie preview with original audio and zero model/image requests'),
  ('D02','Unselected music blocks song-AI; no network'),
  ('D03','Actual skipped analysis blocks song-AI, no late fabricated profile'),
 ],
 'profiles':[
  ('P01','95 Hz low-tone PCM: precise RMS/peak, low power, real energetic interval, exact preview'),
  ('P02','6500 Hz high-tone different PCM: precise RMS/peak, high power, changed profile; private file names absent'),
  ('P03','Explicit authored brief only after consent; abandoned previews make zero POST/OPTIONS'),
 ],
 'model':[
  ('M01','Blank default external configs, invalid/insecure destination rejected before network'),
  ('M02','Prepared actual request, modify brief/endpoint invalidates stale approval; cancel is no request'),
  ('M03','One authorized text POST equals displayed payload; key only Authorization; real validated recipe; no automatic image call'),
  ('M04','Strictly reject invalid JSON, unsupported effect/URL, invalid range, missing mapping, duplicate effect, truncated answer'),
  ('M05','HTTP401 non-secret error; no retry or hidden image call'),
  ('M06','Cancel authorized in-flight text; delayed response cannot resurrect recipe; close/reset'),
 ],
 'image':[
  ('I01','Independent image approval, exact edited prompt and dimensions; no implicit generation; actual PNG decode'),
  ('I02','Actual JPEG decode and size, correct source; user has not committed project'),
  ('I03','Actual static WebP decode and size, correct source; no misleading generation claim'),
  ('I04','Reject URL only, mixed URL/base64, malformed base64, data URI, SVG, fake/truncated raster, wrong dimensions, animated image'),
  ('I05','Image HTTP401 handled; no retry; generated asset not applied'),
  ('I06','Cancel an authorized image request; late response cannot resurrect preview'),
 ],
 'project':[
  ('C01','Exact returned PNG becomes real local image, same original audio, editable mapped effects, independent layer oracle'),
  ('C02','Actual fixed-time native pixels differ with recipe; effect temporal change; actual mapping removal changes pixels; single-recipe undo/redo'),
  ('C03','Actual save/reload and downloadable portable/PNG restore image+audio bytes, editable project and framebuffer; provider config not persisted'),
 ],
 'own-image':[
  ('U01','Offline local recipe, own file real decode & explicitly non-generated image source, zero network'),
  ('U02','Apply real own image + real editable local recipe, same audio; bytes, layer and dynamic framebuffer'),
 ],
 'mobile':[
  ('B01','390x844 mobile song studio dialog and both approval panels reachable, no horizontal clipping, actual image preview and close'),
 ],
 'timeout':[
  ('T01','Real authorized text timeout; delayed answer ignored, no retry/no recipe'),
  ('T02','Real authorized image timeout; delayed answer ignored, no retry/no image'),
 ],
}

def sha(data:bytes):return hashlib.sha256(data).hexdigest()
def file_sha(path:Path):return sha(path.read_bytes())
def jd(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def load_json_no_dupes(raw):
    def pairs(rows):
        d={}
        for key,val in rows:
            if key in d:raise ValueError('duplicate JSON key '+key)
            d[key]=val
        return d
    return json.loads(raw,object_pairs_hook=pairs,parse_constant=lambda x:(_ for _ in ()).throw(ValueError('nonfinite '+x)))

class ApprovedPayload(dict):
    # Actual displayed wire bytes retained alongside parsed JSON.
    def __init__(self,raw):
        super().__init__(load_json_no_dupes(raw));self.raw=raw
def only_keys(o,keys):
    assert isinstance(o,dict) and set(o)==set(keys),('wire schema keys',set(o) if isinstance(o,dict) else type(o),keys)
def near(a,b,tol=1e-6):
    assert isinstance(a,(int,float)) and math.isfinite(a) and abs(a-b)<=tol,('numeric mismatch',a,b,tol)
def project_content(p):return {k:v for k,v in p.items() if k!='revision'}
def same_content(p,q):assert project_content(p)==project_content(q),'unrelated persisted project content changed'
def effect(p,eid):
    v=[l for l in p['layers'] if l.get('effectId')==eid]
    assert len(v)==1,(eid,len(v))
    return v[0]

def image_fixture(size,fmt='PNG'):
    """Independently painted synthetic pattern. Not a model-generated image."""
    w,h=size
    im=Image.new('RGB',(w,h));d=ImageDraw.Draw(im)
    colors=['#243B54','#4D707B','#936B65','#D3AE73','#446F83','#385777']
    for i,c in enumerate(colors):d.rectangle((round(i*w/6),0,round((i+1)*w/6),h),fill=c)
    d.ellipse((round(.14*w),round(.18*h),round(.36*w),round(.50*h)),fill='#ECB477')
    d.rectangle((round(.44*w),round(.30*h),round(.57*w),round(.50*h)),fill='#72DABA')
    d.polygon([(round(.60*w),round(.84*h)),(round(.77*w),round(.32*h)),(round(.92*w),round(.84*h))],fill='#C26B4C')
    buf=io.BytesIO();im.save(buf,format=fmt,**({'quality':93} if fmt in ('JPEG','WEBP') else {}))
    return buf.getvalue()

def audio_fixture(path:Path,hz:int,sample_rate:int=48000,duration:int=30,*,high_amp=.70,quiet_amp=.02,active=(8,15)):
    t=np.arange(sample_rate*duration,dtype=np.float64)/sample_rate
    amplitude=np.where((t>=active[0])&(t<active[1]),high_amp,quiet_amp)
    samples=np.rint(amplitude*np.sin(2*np.pi*hz*t)*32767).astype('<i2')
    with wave.open(str(path),'wb') as f:
        f.setnchannels(1);f.setsampwidth(2);f.setframerate(sample_rate);f.writeframes(samples.tobytes())
    return pcm_oracle(path)

def pcm_oracle(path:Path):
    """Actual authored file independently decoded, not app normalized features."""
    with wave.open(str(path),'rb') as f:
        sr,n,ch=f.getframerate(),f.getnframes(),f.getnchannels()
        x=np.frombuffer(f.readframes(n),dtype='<i2').astype(np.float64)/32768
    assert ch==1
    rms=float(np.sqrt(np.mean(x*x)));peak=float(np.max(np.abs(x)))
    # Strong frequency oracle with direct FFT of the real active interval.
    begin,end=round(10*sr),round(11*sr)
    y=x[begin:end];freq=np.fft.rfftfreq(len(y),d=1/sr);power=np.abs(np.fft.rfft(y))**2
    return {'sha256':file_sha(path),'sampleRate':sr,'durationSec':n/sr,'channels':ch,'rms':rms,'peak':peak,
            'dominantHz':float(freq[np.argmax(power)]),'samples':n,
            'segmentMeanSquares':[float(np.mean(x[i:j]**2)) for i,j in zip(np.arange(0,n,n//8)[:8],np.r_[np.arange(0,n,n//8)[1:8],n])]}
def fixtures(out:Path):
    out.mkdir(parents=True,exist_ok=True)
    low=out/PRIVATE_LOW;high=out/PRIVATE_HIGH
    L=audio_fixture(low,95)
    H=audio_fixture(high,6500,high_amp=.43,quiet_amp=.05,active=(19,26))
    own=out/PRIVATE_ART;own.write_bytes(image_fixture((960,540)))
    # Keep analysis cancellation genuinely interruptible. No injected fake state.
    long=out/'QA_PRIVATE_LONG_PCM.wav'
    with wave.open(str(low),'rb') as a:
        params,samples=a.getparams(),a.readframes(a.getnframes())
    with wave.open(str(long),'wb') as a:
        a.setparams(params)
        for _ in range(8):a.writeframesraw(samples)
    return {'low':low,'high':high,'own':own,'long':long,'oracle':{'low':L,'high':H}}

def assert_profile(profile,expected,band):
    only_keys(profile,PROFILE_KEYS)
    assert profile['analysisStatus']=='measured' and profile['silent'] is False
    near(profile['durationSec'],expected['durationSec'],.001);near(profile['channels'],expected['channels']);near(profile['sampleRate'],expected.get('decodedSampleRate',expected['sampleRate']))
    # Playback decode from WAV can differ by small codec/rounding; independent
    # raw 16bit-scaled samples must agree within declared precision envelope.
    near(profile['rms'],expected.get('decodedRms',expected['rms']),.001);near(profile['peak'],expected.get('decodedPeak',expected['peak']),.001)
    power=profile['bandPower'];only_keys(power,{'low','mid','high'})
    assert all(isinstance(v,(int,float)) and math.isfinite(v) and 0<=v<=1 for v in power.values())
    near(sum(power.values()),1,.001)
    assert power[band]>.8,(band,power)
    tempo=profile['tempo']
    if tempo is not None:
        only_keys(tempo,{'bpm','confidence'});assert math.isfinite(tempo['bpm']) and 0<tempo['bpm']<=300 and .60<=tempo['confidence']<=1
    ss=profile['segments'];assert len(ss)==8
    last=0
    for i,s in enumerate(ss):
        only_keys(s,{'startSec','endSec','rms','meanEnergy'})
        near(s['startSec'],last,.005);assert s['startSec']<s['endSec'];last=s['endSec']
        near(s['rms'],math.sqrt(expected.get('decodedSegmentMeanSquares',expected['segmentMeanSquares'])[i]),.003)
        assert s['meanEnergy'] is not None and 0<=s['meanEnergy']<=1
    near(last,expected['durationSec'],.005)
    actual=profile['highEnergyCandidates'];assert isinstance(actual,list) and actual
    for c in actual:
        only_keys(c,{'startSec','endSec','score'})
        assert 0<=c['startSec']<c['endSec']<=expected['durationSec'] and 0<=c['score']<=1
    # Allow duration/window boundary uncertainty but not arbitrary candidate.
    target=11.5 if band=='low' else 22.5
    assert any(c['startSec']<target<c['endSec'] for c in actual),(band,actual)
    return {'durationSec':profile['durationSec'],'rms':profile['rms'],'peak':profile['peak'],
            'dominantBand':band,'relativePower':power,'tempo':tempo,'candidates':actual,
            'independentDominantHz':expected['dominantHz']}

class QuietStatic(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

class Mock:
    """Real HTTP mock protocol server. In-memory raw request only; evidence safe logs."""
    def __init__(self,app_origin):
        self.app_origin=app_origin;self.requests=[];self.preflights=[];self.mutex=threading.RLock()
        self.scenarios={TEXT_PATH:'ok',IMAGE_PATH:'png'}
        owner=self
        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def send_response_body(self,status,payload):
                raw=jd(payload).encode('utf8')
                self.send_response(status)
                self.send_header('Access-Control-Allow-Origin',owner.app_origin)
                self.send_header('Access-Control-Allow-Methods','POST, OPTIONS')
                self.send_header('Access-Control-Allow-Headers','Authorization, Content-Type')
                self.send_header('Vary','Origin');self.send_header('Content-Type','application/json; charset=utf-8')
                self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
            def do_OPTIONS(self):
                with owner.mutex:
                    owner.preflights.append({'path':self.path,'origin':self.headers.get('Origin'),'method':self.headers.get('Access-Control-Request-Method')})
                self.send_response(204 if self.path in (TEXT_PATH,IMAGE_PATH) else 404)
                self.send_header('Access-Control-Allow-Origin',owner.app_origin)
                self.send_header('Access-Control-Allow-Methods','POST, OPTIONS')
                self.send_header('Access-Control-Allow-Headers','Authorization, Content-Type')
                self.send_header('Vary','Origin');self.end_headers()
            def do_POST(self):
                n=int(self.headers.get('Content-Length','0'))
                if not 0<n<=350000:
                    self.send_response_body(400,{'error':'invalid test request length'});return
                raw=self.rfile.read(n)
                entry={'path':self.path,'authorization':self.headers.get('Authorization'),'origin':self.headers.get('Origin'),
                       'cookie':self.headers.get('Cookie'),'referer':self.headers.get('Referer'),'contentType':self.headers.get('Content-Type'),
                       'body':raw}
                with owner.mutex:
                    mode=owner.scenarios.get(self.path,'unexpected');entry['mode']=mode;owner.requests.append(entry)
                try:
                    obj=load_json_no_dupes(raw)
                    status,result,metadata=owner.respond(self.path,mode,obj)
                    with owner.mutex:entry.update(metadata)
                    self.send_response_body(status,result)
                except (BrokenPipeError,ConnectionResetError):
                    pass  # tested cancel/timeout may close real in-flight HTTP
                except Exception as exc:
                    with owner.mutex:entry['mockErrorType']=type(exc).__name__
                    try:self.send_response_body(400,{'error':'QA mock rejected malformed request'})
                    except OSError:pass
        self.server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
        self.server.daemon_threads=True
        self.origin=f'http://127.0.0.1:{self.server.server_port}'
        threading.Thread(target=self.server.serve_forever,daemon=True).start()
    @property
    def text_url(self):return self.origin+TEXT_PATH
    @property
    def image_url(self):return self.origin+IMAGE_PATH
    def set(self,path,mode):
        with self.mutex:self.scenarios[path]=mode
    def counts(self):
        with self.mutex:return (sum(r['path']==TEXT_PATH for r in self.requests),sum(r['path']==IMAGE_PATH for r in self.requests),len(self.preflights))
    def last(self,path):
        with self.mutex:return copy.deepcopy(next(r for r in reversed(self.requests) if r['path']==path))
    def respond(self,path,mode,obj):
        if mode=='401':return 401,{'error':{'message':PRIVATE_ERROR}},{}
        if path==TEXT_PATH:
            if mode=='slow-cancel':time.sleep(3.0)
            if mode=='timeout':time.sleep(17.0)
            plan=copy.deepcopy(PLAN)
            finish='stop'
            if mode=='unsupported-effect':plan['effects'][0]['effectId']='not-real-effect'
            elif mode=='arbitrary-url':plan['effects'][0]['params']['url']='https://never-request.invalid/asset'
            elif mode=='invalid-range':plan['effects'][0]['params']['strength']=99
            elif mode=='no-mappings':
                for e in plan['effects']:e['mappings']=[]
            elif mode=='duplicate-effect':plan['effects'].append(copy.deepcopy(plan['effects'][0]))
            elif mode=='truncated':finish='length'
            content=jd(plan) if mode!='bad-json' else '<not-json>'
            if mode=='duplicate-json-key':content=content[:-1]+',"title":"unexpected duplicate"}'
            message={'content':content}
            if mode=='tool-call':message['tool_calls']=[{'id':'unexpected','type':'function','function':{'name':'external','arguments':'{}'}}]
            return 200,{'choices':[{'message':message,'finish_reason':finish}]},{'responseMode':mode}
        if path!=IMAGE_PATH:return 404,{'error':'unexpected mock route'},{}
        if mode=='slow-cancel':time.sleep(3.0)
        if mode=='timeout':time.sleep(92.0)
        size=IMAGE_SIZES[obj['size']]
        if mode=='url-only':return 200,{'data':[{'url':self.origin+'/never-fetch.png'}]},{}
        if mode=='bad-base64':return 200,{'data':[{'b64_json':'!!not_base64!!'}]},{}
        if mode=='data-uri':return 200,{'data':[{'b64_json':'data:image/png;base64,'+base64.b64encode(image_fixture(size)).decode()}]},{}
        if mode=='svg':raw=b'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="10" height="10"/></svg>'
        elif mode=='truncated':raw=image_fixture(size)[:32]
        elif mode=='wrong-size':raw=image_fixture((320,240))
        elif mode in ('animated','animated-webp'):
            b=io.BytesIO();a=Image.new('RGB',size,'red');v=Image.new('RGB',size,'blue')
            a.save(b,format='WEBP' if mode=='animated-webp' else 'PNG',save_all=True,append_images=[v],duration=200,loop=0);raw=b.getvalue()
        elif mode=='oversize':
            b=io.BytesIO();metadata=PngImagePlugin.PngInfo();metadata.add_text('fixture','X'*(17*1024*1024))
            Image.new('RGB',size,'red').save(b,format='PNG',pnginfo=metadata);raw=b.getvalue()
            assert len(raw)>16*1024*1024
        else:raw=image_fixture(size,{'jpeg':'JPEG','webp':'WEBP'}.get(mode,'PNG'))
        item={'b64_json':base64.b64encode(raw).decode('ascii')}
        if mode=='mixed-url':item['url']=self.origin+'/never-fetch.png'
        if mode=='wrong-mime':item['mime_type']='image/jpeg'
        return 200,{'data':[item]},{'responseImageSHA256':sha(raw),'responseImageBytes':len(raw),'responseMode':mode}
    def safe_log(self):
        with self.mutex:
            return [{k:v for k,v in {
              'path':r['path'],'mode':r['mode'],'origin':r['origin'],
              'authorizationMatchesDummy':r['authorization']=='Bearer '+(TEXT_KEY if r['path']==TEXT_PATH else IMAGE_KEY),
              'cookiePresent':bool(r['cookie']),'refererPresent':bool(r['referer']),
              'bodySHA256':sha(r['body']),'bodyBytes':len(r['body']),
              'responseImageSHA256':r.get('responseImageSHA256'),'responseImageBytes':r.get('responseImageBytes'),
              'mockErrorType':r.get('mockErrorType')}.items() if v is not None}
              for r in self.requests]
    def close(self):self.server.shutdown();self.server.server_close()

def assert_request(req,displayed,path,mock):
    assert req['path']==path and req['origin']==mock.app_origin
    assert req['contentType'] and req['contentType'].startswith('application/json')
    assert not req.get('mockErrorType'),req.get('mockErrorType')
    assert req['authorization']=='Bearer '+(TEXT_KEY if path==TEXT_PATH else IMAGE_KEY)
    assert not req['cookie'] and not req['referer']
    payload=load_json_no_dupes(req['body'])
    if isinstance(displayed,ApprovedPayload):assert req['body']==displayed.raw.encode('utf8'),'actual outbound raw JSON bytes differ from approval'
    assert payload==displayed,'actual outbound JSON differs from displayed approval'
    raw=req['body']
    for value in (TEXT_KEY,IMAGE_KEY,PRIVATE_LOW,PRIVATE_HIGH,PRIVATE_ART,'QA_PRIVATE_LONG_PCM.wav','data:audio','base64,','audioAssetId','blob:'):
        assert value.encode() not in raw,('private/capability leak in payload',value)
    if path==TEXT_PATH:
        only_keys(payload,{'model','messages','response_format','max_tokens','stream'})
        assert payload['model']==TEXT_MODEL and payload['response_format']=={'type':'json_object'} and payload['max_tokens']==3000 and payload['stream'] is False
        msgs=payload['messages'];assert isinstance(msgs,list) and len(msgs)==2
        for x in msgs:only_keys(x,{'role','content'})
        assert msgs[0]['role']=='system' and msgs[1]['role']=='user'
        body=load_json_no_dupes(msgs[1]['content'])
        only_keys(body,{'profile','brief','aspect','availableEffects'})
        assert body['aspect'] in ('16:9','9:16','4:5','1:1')
        assert isinstance(body['availableEffects'],dict) and set(body['availableEffects'])==ALLOWED_EFFECTS
        for eid,registry in body['availableEffects'].items():
            assert isinstance(registry,dict) and registry
            for key,param in registry.items():
                assert isinstance(key,str) and isinstance(param,dict) and param.get('kind') in ('number','color','boolean','enum')
    else:
        keys={'model','prompt','size','n'}
        if 'response_format' in displayed:keys.add('response_format')
        only_keys(payload,keys)
        assert payload['model']==IMAGE_MODEL and payload['size'] in IMAGE_SIZES and payload['n']==1
        if 'response_format' in payload:assert payload['response_format']=='b64_json'
        assert isinstance(payload['prompt'],str) and len(payload['prompt'])<=1600
        for field in PROFILE_KEYS:assert ('"'+field+'"').encode() not in raw
        body=payload
    return {'body':body,'bodySHA256':sha(raw),'bytes':len(raw),'exactApprovedJSON':True,'onlyDummyAuthorization':True}

def freeze_hashes(dist,js,css):
    manifest=freeze_manifest(dist)
    for suffix,value in (('.js',js),('.css',css)):
        assert re.fullmatch('[0-9a-fA-F]{64}',value)
        main=[h for p,h in manifest.items() if p.startswith('assets/index-') and p.endswith(suffix)]
        assert main==[value.lower()],('not exact frozen main artifact',suffix,main)
    return manifest

def raster_delta(a:Path,b:Path):
    x=np.array(Image.open(a).convert('RGB'),dtype=np.int16);y=np.array(Image.open(b).convert('RGB'),dtype=np.int16)
    assert x.shape==y.shape,('native sizes differ',x.shape,y.shape)
    d=np.abs(x-y);return {'exact':bool(np.array_equal(x,y)),'mae':float(d.mean()),'changedGt2':int((d>2).any(-1).sum()),'size':[x.shape[1],x.shape[0]]}
def require_changed(a,b):
    d=raster_delta(a,b);assert d['mae']>.001 and d['changedGt2']>=5,d
    return d
def require_same(a,b):
    d=raster_delta(a,b);assert d['mae']<.05,d
    return d

# Playwright import (and expect) delayed until explicit frozen execution.
def tid(loc,id):return loc.get_by_test_id(id)
class Driver:
    def __init__(self,page,context,origin,mock,folder,fx):
        self.page=page;self.context=context;self.origin=origin;self.mock=mock;self.out=folder;self.fx=fx
        self.dialog=tid(page,PREFIX+'dialog');self.editor=tid(page,'editor');self._decoded_oracles={}
    def q(self,id):return tid(self.dialog,PREFIX+id)
    def goto_create(self,audio=None,wait=True):
        self.page.goto(self.origin)
        expect(tid(self.page,'home')).to_be_visible(timeout=45000)
        tid(self.page,'start-creation').click();expect(tid(self.page,'creation')).to_be_visible()
        if audio:
            tid(self.page,'audio-upload').set_input_files(str(audio))
            if wait:expect(tid(self.page,'analysis-result')).to_contain_text('已完成',timeout=60000)
    def open(self):
        expect(tid(self.page,PREFIX+'open')).to_be_enabled(timeout=30000);tid(self.page,PREFIX+'open').click()
        expect(self.dialog).to_be_visible(timeout=15000)
        expect(self.q('profile')).to_be_visible()
    def actual_pcm_oracle(self,kind):
        if kind not in self._decoded_oracles:
            # Standard browser Web Audio API on the exact QA-authored WAV, in
            # an independent context; no production component or state access.
            # This separates browser decode/resampling from the application DSP.
            raw=base64.b64encode(self.fx[kind].read_bytes()).decode('ascii')
            actual=self.page.evaluate("""async encoded=>{
              const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
              const ctx=new AudioContext();
              try{
                const b=await ctx.decodeAudioData(bytes.buffer),a=b.getChannelData(0);
                let sum=0,peak=0;const segments=[];
                for(let i=0;i<8;i++){
                  const lo=Math.floor(i*a.length/8),hi=Math.floor((i+1)*a.length/8);
                  let squared=0;for(let j=lo;j<hi;j++){let x=a[j];squared+=x*x;peak=Math.max(peak,Math.abs(x));}
                  sum+=squared;segments.push(squared/(hi-lo))
                }
                return {decodedSampleRate:b.sampleRate,decodedDuration:b.duration,decodedRms:Math.sqrt(sum/a.length),decodedPeak:peak,decodedSegmentMeanSquares:segments}
              }finally{await ctx.close()}
            }""",raw)
            expected=self.fx['oracle'][kind]
            near(actual['decodedDuration'],expected['durationSec'],.001)
            # Resampling cannot change the fixture into another track.
            near(actual['decodedRms'],expected['rms'],.015);near(actual['decodedPeak'],expected['peak'],.025)
            self._decoded_oracles[kind]={**expected,**actual}
        return self._decoded_oracles[kind]
    def close(self):
        self.q('close').click();expect(self.dialog).not_to_be_visible(timeout=15000)
    def configure(self,path,endpoint=None):
        label='model' if path==TEXT_PATH else 'image'
        self.q(label+'-endpoint').fill(endpoint or (self.mock.text_url if path==TEXT_PATH else self.mock.image_url))
        self.q(label+('-name' if path==TEXT_PATH else '-model')).fill(TEXT_MODEL if path==TEXT_PATH else IMAGE_MODEL)
        self.q(label+'-key').fill(TEXT_KEY if path==TEXT_PATH else IMAGE_KEY)
    def prepare_text(self,brief=None,endpoint=None):
        if brief is not None:self.q('brief').fill(brief)
        self.configure(TEXT_PATH,endpoint)
        zero=self.mock.counts()
        self.q('prepare-plan').click()
        expect(self.q('plan-request')).to_be_visible()
        display=ApprovedPayload(self.q('plan-payload').text_content())
        expect(self.q('model-key')).to_have_value('')
        msg=self.q('plan-request').inner_text()
        assert (endpoint or self.mock.text_url) in msg and TEXT_MODEL in msg
        assert TEXT_KEY not in msg
        assert '费用' in msg or '计费' in msg or '收费' in msg,msg
        self.page.wait_for_timeout(250);assert self.mock.counts()==zero,'text preview emitted network'
        return display
    def prepare_image(self,size='1536x1024',prompt=None,endpoint=None,fmt='b64_json'):
        if prompt is not None:self.q('image-prompt').fill(prompt)
        self.configure(IMAGE_PATH,endpoint)
        self.q('image-size').select_option(size)
        self.q('image-response-format').select_option(fmt)
        zero=self.mock.counts()
        self.q('prepare-image').click()
        expect(self.q('image-request')).to_be_visible()
        display=ApprovedPayload(self.q('image-payload').text_content())
        expect(self.q('image-key')).to_have_value('')
        msg=self.q('image-request').inner_text()
        assert (endpoint or self.mock.image_url) in msg and IMAGE_MODEL in msg
        assert IMAGE_KEY not in msg
        assert '费用' in msg or '计费' in msg or '收费' in msg,msg
        assert display['size']==size
        if fmt=='implicit-b64':assert 'response_format' not in display
        else:assert display['response_format']=='b64_json'
        if prompt is not None:assert display['prompt']==prompt
        self.page.wait_for_timeout(250);assert self.mock.counts()==zero,'image preview emitted network'
        return display
    def wait_post(self,path,baseline):
        target=0 if path==TEXT_PATH else 1
        until=time.monotonic()+15
        while time.monotonic()<until:
            c=self.mock.counts()
            if c[target]>baseline[target]:
                assert c[target]==baseline[target]+1 and c[1-target]==baseline[1-target]
                return self.mock.last(path)
            self.page.wait_for_timeout(80)
        raise AssertionError('authorized HTTP POST not observed: '+path)
    def confirm(self,path,displayed):
        n=self.mock.counts()
        self.q('confirm-plan' if path==TEXT_PATH else 'confirm-image').click()
        r=self.wait_post(path,n)
        return assert_request(r,displayed,path,self.mock)
    def valid_recipe(self,brief=EXPLICIT_BRIEF):
        self.mock.set(TEXT_PATH,'ok')
        d=self.prepare_text(brief);detail=self.confirm(TEXT_PATH,d)
        expect(self.q('recipe')).to_be_visible(timeout=20000)
        expect(self.q('image-prompt')).to_have_value(PLAN['imagePrompt'])
        expect(self.q('title')).to_have_value(PLAN['title'])
        expect(self.q('plan-source')).to_contain_text('模型返回')
        expect(self.q('plan-request')).not_to_be_visible()
        return detail
    def good_image(self,kind,size='1536x1024',prompt=EDITED_ART_PROMPT,fmt='b64_json'):
        self.mock.set(IMAGE_PATH,kind)
        d=self.prepare_image(size,prompt,fmt=fmt)
        detail=self.confirm(IMAGE_PATH,d)
        preview=self.q('preview')
        expect(preview).to_be_visible(timeout=25000)
        expect(self.q('apply')).to_be_enabled(timeout=10000)
        dims=preview.evaluate('im=>({w:im.naturalWidth,h:im.naturalHeight,src:im.getAttribute("src"),complete:im.complete})')
        assert (dims['w'],dims['h'])==IMAGE_SIZES[size] and dims['complete'] and dims['src'].startswith('blob:'),dims
        expect(self.q('image-source')).to_contain_text('模型服务返回')
        expect(self.q('apply')).to_be_enabled(timeout=10000)
        expect(self.q('image-request')).not_to_be_visible()
        r=self.mock.last(IMAGE_PATH)
        expected=image_fixture(IMAGE_SIZES[size],{'png':'PNG','jpeg':'JPEG','webp':'WEBP'}[kind])
        assert r['responseImageSHA256']==sha(expected)
        out=self.out/('response-'+kind+'.'+{'png':'png','jpeg':'jpg','webp':'webp'}[kind]);out.write_bytes(expected)
        preview.screenshot(path=str(self.out/('preview-'+kind+'.png')))
        return {**detail,'responseSHA256':sha(expected),'nativeDecodedDimensions':IMAGE_SIZES[size]},out
    def expect_error(self,path,timeout=35000):
        expect(self.q('error')).to_be_visible(timeout=timeout)
        msg=self.q('error').inner_text()
        assert msg.strip() and PRIVATE_ERROR not in msg and TEXT_KEY not in msg and IMAGE_KEY not in msg
        expect(self.q('plan-request' if path==TEXT_PATH else 'image-request')).not_to_be_visible()
        return msg
    def get_project(self,rev=None,timeout=40):
        until=time.monotonic()+timeout;latest=None
        while time.monotonic()<until:
            st=snapshot(self.page)
            if len(st['heads'])==1:
                head=st['heads'][0]
                row=next((r for r in st['revisions'] if r['id']==head['id'] and r['revision']==head['revision']),None)
                if row:
                    latest=row['project']
                    if rev is None or latest['revision']>=rev:
                        if rev is not None:assert latest['revision']==rev,(rev,latest['revision'])
                        return latest
            self.page.wait_for_timeout(100)
        raise AssertionError(('actual IDB head not reached',rev, latest['revision'] if latest else None))
    def ready(self):
        expect(self.editor).to_be_visible(timeout=45000)
        expect(self.editor.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=45000)
        expect(tid(self.editor,'live-canvas')).to_be_visible()
    def seek(self,t):
        node=tid(self.editor,'timeline-seek');node.fill(format(t,'g'));self.page.wait_for_timeout(180);near(float(node.input_value()),t,.002)
    def save(self,rev=None):
        b=tid(self.editor,'save-project');expect(b).to_be_enabled(timeout=30000);b.click();expect(tid(self.editor,'save-status')).to_contain_text('已保存',timeout=45000)
        return self.get_project(rev)
    def still(self,name,t=None):
        self.ready()
        if t is not None:self.seek(t)
        canvas=tid(self.editor,'live-canvas');last=None
        for _ in range(25):
            current=canvas.evaluate('c=>({w:c.width,h:c.height,png:c.toDataURL("image/png")})')
            assert current['png'].startswith('data:image/png;base64,') and min(current['w'],current['h'])>=32
            if current==last:break
            last=current;self.page.wait_for_timeout(80)
        else:raise AssertionError('actual fixed-time native framebuffer did not stabilize')
        p=self.out/(name+'.png');p.write_bytes(base64.b64decode(current['png'].split(',',1)[1]))
        with Image.open(p) as im:
            assert im.size==(current['w'],current['h']) and im.format=='PNG' and np.std(np.asarray(im.convert('RGB'),dtype=np.float32))>5
        return p
    def apply_project(self,art_path):
        expect(self.q('apply')).to_be_enabled();self.q('apply').click();self.ready()
        expect(self.dialog).not_to_be_visible()
        p=self.save();(self.out/'applied-project.json').write_text(json.dumps(p,ensure_ascii=False,indent=2)+'\n');validate_blobs(snapshot(self.page),[art_path,self.fx['low']])
        return p
    def no_committed_project(self):
        self.page.wait_for_timeout(900)
        assert not snapshot(self.page)['heads'],'generation/previews committed before apply'
    def screenshot(self,name):self.page.screenshot(path=str(self.out/(name+'.png')),full_page=True)
    def set_dummy_cookie(self):
        self.context.add_cookies([{'name':'qa-loopback-cookie','value':'not-for-provider','url':self.mock.origin}])
    def assert_no_preview(self,path):
        expect(self.q('recipe' if path==TEXT_PATH else 'preview')).not_to_be_visible()
        expect(self.q('apply')).to_be_disabled()

def assert_image_project(p,art,recipe=True):
    assert p['revision']==1,p['revision']
    assert p['audioAssetId'],p['audioAssetId']
    near(p['duration'],30,.001)
    asset=[a for a in p['assets'] if a['kind']=='image']
    assert len(asset)==1 and asset[0]['source']=='local'
    with Image.open(art) as im:
        mime={'PNG':'image/png','JPEG':'image/jpeg','WEBP':'image/webp'}[im.format]
        assert (asset[0]['width'],asset[0]['height'],asset[0]['mime'])==(*im.size,mime)
    assert asset[0]['byteLength']==art.stat().st_size
    assert len([a for a in p['assets'] if a['kind']=='audio'])==1
    layers=p['layers'];images=[l for l in layers if l['kind']=='image']
    assert len(images)==1 and layers[0]==images[0] and layers[0]['assetId']==asset[0]['id']
    assert images[0]['visible'] and not images[0]['locked']
    fx=[l for l in layers if l['kind']=='effect']
    assert len(layers)==1+len(fx) and fx and p['audioMappings'],'actual dynamic recipe did not create layers/mappings'
    for l in fx:
        assert l['effectId'] in ALLOWED_EFFECTS and l['visible'] and not l['locked']
        assert l['range']=={'start':0,'end':p['duration']}
    if recipe:
        assert p['canvas']['background'].upper()==PLAN['background'].upper() and images[0]['fit']==PLAN['fit']
        assert [l['effectId'] for l in fx]==[e['effectId'] for e in PLAN['effects']]
        for l,e in zip(fx,PLAN['effects']):
            assert l['blendMode']==e['blendMode'];near(l['transform']['opacity'],e['opacity'])
            for k,v in e['params'].items():
                if isinstance(v,(int,float)):near(l['params'][k],v,.001)
                else:assert l['params'][k].upper()==v.upper()
            for m in e['mappings']:
                target={'layerId':l['id'],'area':'param','key':m['key']}
                actual=[r for r in p['audioMappings'] if r['target']==target]
                assert len(actual)==1 and actual[0]['feature']==m['feature'] and actual[0]['mode']==m['mode']
                near(actual[0]['amount'],m['amount'])
                near(actual[0]['clampMin'],0);near(actual[0]['clampMax'],1)
        assert len(p['audioMappings'])==sum(len(e['mappings']) for e in PLAN['effects'])
    return {'imageAssetBytes':asset[0]['byteLength'],'imageSHA256':file_sha(art),'effectIds':[l['effectId'] for l in fx],
            'mappingCount':len(p['audioMappings']),'revision':p['revision']}

def preview_text_body(d,display,kind):
    only_keys(display,{'model','messages','response_format','max_tokens','stream'})
    body=load_json_no_dupes(display['messages'][1]['content'])
    only_keys(body,{'profile','brief','aspect','availableEffects'})
    raw=jd(display)
    for private in (PRIVATE_LOW,PRIVATE_HIGH,PRIVATE_ART,TEXT_KEY,IMAGE_KEY,'audioAssetId','blob:','data:audio'):
        assert private not in raw
    return assert_profile(body['profile'],d.actual_pcm_oracle(kind),kind),body

def run_defaults(d,done):
    d.page.goto(d.origin)
    expect(tid(d.page,'home')).to_be_visible()
    for name in DEFAULT_TEMPLATES:expect(tid(d.page,'template-'+name)).to_be_visible()
    tid(d.page,'start-creation').click();expect(tid(d.page,'creation')).to_be_visible()
    opts=tid(d.page,'draft-template').locator('option').evaluate_all('ns=>ns.map(n=>n.value)')
    assert set(DEFAULT_TEMPLATES).issubset(opts),opts
    for name in DEFAULT_TEMPLATES:
        tid(d.page,'draft-template').select_option(name);expect(tid(d.page,'draft-template')).to_have_value(name)
    # This is the approved PRESET starry example with an actual local song,
    # never claimed to be live AI image generation.
    n=d.mock.counts()
    tid(d.page,'audio-upload').set_input_files(str(d.fx['low']))
    expect(tid(d.page,'analysis-result')).to_contain_text('已完成',timeout=60000)
    tid(d.page,'draft-template').select_option('starry-reverie');tid(d.page,'enter-editor').click();d.ready()
    p=d.save();assert p['layers'][0].get('templateId')=='starry-reverie' and p['audioAssetId']
    assets=validate_blobs(snapshot(d.page),[d.fx['low']])
    frame=d.still('preset-starry-real-song',11.0)
    assert d.mock.counts()==n
    done('D01',{'allSixVisibleAndSelectable':True,'realPresetNotAIGenerated':'starry-reverie','actualSelectedMusic':assets,'nativeFrameSHA':file_sha(frame),'zeroModelOrImageCalls':True})
    d.goto_create()
    expect(tid(d.page,PREFIX+'open')).to_be_disabled();assert d.mock.counts()==n
    done('D02',{'actualDisabledWithoutMusic':True,'networkCountsUnchanged':True})
    d.goto_create(d.fx['long'],wait=False)
    skip=tid(d.page,'skip-analysis');expect(skip).to_be_visible(timeout=15000);skip.click(timeout=1500)
    expect(tid(d.page,'analysis-result')).to_contain_text('已跳过')
    d.page.wait_for_timeout(1300);expect(tid(d.page,'analysis-result')).to_contain_text('已跳过')
    expect(tid(d.page,PREFIX+'open')).to_be_disabled()
    assert d.mock.counts()==n
    done('D03',{'actualWorkerSkip':True,'songPlanUnavailable':True,'noLateOverwrite':True})

def run_profiles(d,done):
    n=d.mock.counts();results={}
    for kind,key in [('low','P01'),('high','P02')]:
        d.goto_create(d.fx[kind]);d.open()
        text=d.prepare_text(brief='')
        measured,body=preview_text_body(d,text,kind)
        assert body['brief']=='' or body['brief'] is None
        # The exact numeric profile is a user-verifiable preview, not a hidden
        # payload. Show screenshot at least once per authored PCM.
        d.screenshot('profile-'+kind)
        results[kind]=body['profile']
        d.q('cancel-request').click();expect(d.q('plan-request')).not_to_be_visible()
        d.close();assert d.mock.counts()==n
        done(key,measured)
    assert results['low']!=results['high'] and results['low']['rms']!=results['high']['rms']
    d.open();text=d.prepare_text(EXPLICIT_BRIEF)
    measured,body=preview_text_body(d,text,'high')
    assert body['brief']==EXPLICIT_BRIEF
    d.close();assert d.mock.counts()==n
    done('P03',{'differentRealProfiles':True,'explicitAuthoredBriefPreviewed':True,'zeroActualHTTPRequestsAndPreflights':True})

def run_model(d,done):
    d.goto_create(d.fx['low']);d.open();d.set_dummy_cookie()
    n=d.mock.counts()
    for field in ('model-endpoint','model-name','model-key'):
        ctl=d.q(field)
        if ctl.count():expect(ctl).to_have_value('')
    for endpoint in ('http://unsafe.invalid/v1/chat/completions','https://user:pw@unsafe.invalid/v1/chat/completions','https://unsafe.invalid/v1/chat/completions?secret=1'):
        d.configure(TEXT_PATH,endpoint);d.q('brief').fill(EXPLICIT_BRIEF)
        d.q('prepare-plan').click();expect(d.q('error')).to_be_visible()
        expect(d.q('plan-request')).not_to_be_visible();assert d.mock.counts()==n
    done('M01',{'blankConfigs':True,'blockedInsecureCredentialQueryEndpoints':True})
    text=d.prepare_text(EXPLICIT_BRIEF);d.q('brief').fill('changed user brief')
    expect(d.q('plan-request')).not_to_be_visible()
    d.prepare_text(EXPLICIT_BRIEF);d.q('model-name').fill('changed-model-id')
    expect(d.q('plan-request')).not_to_be_visible()
    d.prepare_text(EXPLICIT_BRIEF);d.q('cancel-request').click();expect(d.q('plan-request')).not_to_be_visible()
    assert d.mock.counts()==n
    done('M02',{'briefAndModelChangesInvalidatePreviousApproval':True,'cancelNoRequests':True})
    detail=d.valid_recipe();profile=assert_profile(detail['body']['profile'],d.actual_pcm_oracle('low'),'low')
    assert detail['body']['brief']==EXPLICIT_BRIEF
    assert d.mock.counts()[:2]==(n[0]+1,n[1])
    d.no_committed_project();d.screenshot('valid-model-recipe')
    for field in ('image-endpoint','image-model','image-key'):expect(d.q(field)).to_have_value('')
    done('M03',{'requestSHA256':detail['bodySHA256'],'profile':profile,'exactApprovedJSON':True,'noAutomaticImageCall':True})
    d.close();d.open()
    reasons=[]
    for mode in ('bad-json','unsupported-effect','arbitrary-url','invalid-range','no-mappings','duplicate-effect','truncated','tool-call','duplicate-json-key'):
        d.mock.set(TEXT_PATH,mode)
        before=d.mock.counts();display=d.prepare_text(EXPLICIT_BRIEF);detail=d.confirm(TEXT_PATH,display)
        reasons.append({'mode':mode,'visibleError':d.expect_error(TEXT_PATH),'bodySHA256':detail['bodySHA256']})
        d.assert_no_preview(TEXT_PATH);assert d.mock.counts()[:2]==(before[0]+1,before[1])
        d.close();d.open()
    done('M04',{'rejectedVariants':reasons})
    d.mock.set(TEXT_PATH,'401');before=d.mock.counts();disp=d.prepare_text(EXPLICIT_BRIEF);d.confirm(TEXT_PATH,disp)
    err=d.expect_error(TEXT_PATH);d.assert_no_preview(TEXT_PATH);assert d.mock.counts()[:2]==(before[0]+1,before[1])
    done('M05',{'visibleError':err,'noAutoRetry':True})
    d.close();d.open();d.mock.set(TEXT_PATH,'slow-cancel');before=d.mock.counts()
    disp=d.prepare_text(EXPLICIT_BRIEF);d.confirm(TEXT_PATH,disp)
    d.q('cancel-request').click();d.page.wait_for_timeout(3300)
    d.assert_no_preview(TEXT_PATH);assert d.mock.counts()[:2]==(before[0]+1,before[1])
    d.close();d.open();expect(d.q('model-key')).to_have_value('');d.assert_no_preview(TEXT_PATH)
    d.close();d.no_committed_project()
    done('M06',{'lateResponseDiscarded':True,'newDialogNoKey':True,'noProjectCreated':True})

def run_image(d,done):
    d.goto_create(d.fx['low']);d.open();d.set_dummy_cookie();d.valid_recipe()
    n=d.mock.counts()
    # Separate approval: invalid endpoint does not result in privileges from
    # prior text request. Changing prompt invalidates the staged image request.
    d.configure(IMAGE_PATH,'http://unsafe.invalid/v1/images/generations');d.q('image-size').select_option('1536x1024')
    d.q('prepare-image').click();expect(d.q('error')).to_be_visible()
    expect(d.q('image-request')).not_to_be_visible()
    d.prepare_image(prompt=EDITED_ART_PROMPT);d.q('image-prompt').fill(ART_PROMPT)
    expect(d.q('image-request')).not_to_be_visible()
    d.prepare_image(prompt=EDITED_ART_PROMPT);d.q('cancel-request').click()
    expect(d.q('image-request')).not_to_be_visible();assert d.mock.counts()==n
    for mode,key,size in [('png','I01','1536x1024'),('jpeg','I02','1024x1024'),('webp','I03','1024x1536')]:
        if mode!='png':
            d.close();d.open();d.valid_recipe()
        before=d.mock.counts()
        info,_=d.good_image(mode,size,fmt='implicit-b64' if mode=='webp' else 'b64_json')
        d.no_committed_project()
        assert d.mock.counts()[:2]==(before[0],before[1]+1)
        stale={}
        if mode=='png':
            # Existing actual image becomes stale under a newly edited prompt
            # or chosen own-image source; it cannot silently be applied as
            # the result of that new prompt/source.
            d.q('image-prompt').fill('A distinctly changed new prompt')
            expect(d.q('apply')).to_be_disabled()
            d.q('image-prompt').fill(EDITED_ART_PROMPT);expect(d.q('apply')).to_be_enabled()
            d.q('use-local').click();expect(d.q('apply')).to_be_disabled()
            d.q('use-generation').click();expect(d.q('apply')).to_be_enabled()
            stale={'newPromptOrSourceRequiresMatchingPicture':True,'staleImageDoesNotApply':True}
            assert d.mock.counts()[:2]==(before[0],before[1]+1)
        done(key,{'responseImageSHA':info['responseSHA256'],'decodedDimensions':info['nativeDecodedDimensions'],
                  'imageRequestSHA':info['bodySHA256'],'independentApproval':True,'noProjectCreated':True,**stale})
    variants=[]
    for mode in ('url-only','mixed-url','bad-base64','data-uri','svg','truncated','wrong-size','wrong-mime','animated','animated-webp','oversize'):
        d.close();d.open();d.valid_recipe();d.mock.set(IMAGE_PATH,mode);before=d.mock.counts()
        display=d.prepare_image();detail=d.confirm(IMAGE_PATH,display)
        variants.append({'mode':mode,'error':d.expect_error(IMAGE_PATH),'bodySHA256':detail['bodySHA256']})
        d.assert_no_preview(IMAGE_PATH);assert d.mock.counts()[:2]==(before[0],before[1]+1)
    done('I04',{'rejectedRealResponses':variants,'zeroImplicitImageURLFetch':True})
    d.close();d.open();d.valid_recipe();d.mock.set(IMAGE_PATH,'401');b=d.mock.counts()
    display=d.prepare_image();d.confirm(IMAGE_PATH,display);err=d.expect_error(IMAGE_PATH)
    d.assert_no_preview(IMAGE_PATH);assert d.mock.counts()[:2]==(b[0],b[1]+1)
    done('I05',{'visibleError':err,'noAutoRetry':True})
    d.close();d.open();d.valid_recipe();d.mock.set(IMAGE_PATH,'slow-cancel');b=d.mock.counts()
    display=d.prepare_image();d.confirm(IMAGE_PATH,display);d.q('cancel-request').click();d.page.wait_for_timeout(3300)
    d.assert_no_preview(IMAGE_PATH);assert d.mock.counts()[:2]==(b[0],b[1]+1)
    d.close();d.no_committed_project()
    done('I06',{'lateImageDiscarded':True,'noProjectCreated':True})

def run_project(d,done):
    d.goto_create(d.fx['low']);d.open();d.set_dummy_cookie();d.valid_recipe()
    info,art=d.good_image('png');d.no_committed_project();n=d.mock.counts()
    p=d.apply_project(art);detail=assert_image_project(p,art,recipe=True)
    done('C01',{**detail,'exactUnderlyingReturnedBytes':True,'originalAudioSHA':file_sha(d.fx['low']),'requestSHA':info['bodySHA256']})
    frame=d.still('recipe-fixed',11.0);other=d.still('recipe-next-time',12.3)
    animated=require_changed(frame,other)
    # Undo the whole recipe transaction once, retaining actual generated image
    # and audio. Redo restores effects and exact author state/frame.
    tid(d.editor,'undo').click();u=d.save(p['revision']+1)
    assert len(u['layers'])==1 and u['layers'][0]['kind']=='image' and not u['audioMappings']
    assert u['audioAssetId']==p['audioAssetId'] and u['assets']==p['assets']
    raw_frame=d.still('recipe-undo-base',11.0)
    raw_other=d.still('recipe-undo-base-next',12.3)
    visible=require_changed(frame,raw_frame);still=require_same(raw_frame,raw_other)
    tid(d.editor,'redo').click();r=d.save(u['revision']+1);same_content(p,r)
    redone=d.still('recipe-redo',11.0);redo=require_same(frame,redone)
    # A real editable mapping row and independent fixed-time pixel effect:
    rain=effect(r,'rain');tid(d.editor,'layer-'+rain['id']).click()
    expect(tid(d.editor,'param-strength')).to_be_visible()
    near(rain['params']['strength'],.35,.001)
    expect(tid(d.editor,'param-strength')).to_be_enabled()
    m=next(m for m in r['audioMappings'] if m['target']['layerId']==rain['id'])
    details=d.editor.locator('.mapping-controls')
    if not details.evaluate('el=>el.open'):details.locator('summary').click()
    remove=tid(d.editor,'remove-mapping-'+m['id']);expect(remove).to_be_visible();remove.click()
    rm=d.save(r['revision']+1);assert m['id'] not in [x['id'] for x in rm['audioMappings']]
    unmapped=d.still('actual-no-rain-mapping',11.0);mapping_change=require_changed(redone,unmapped)
    tid(d.editor,'undo').click();restored=d.save(rm['revision']+1);same_content(r,restored)
    mapping_restore=require_same(redone,d.still('mapping-restored',11.0))
    done('C02',{'temporalNativeChange':animated,'oneUndoImageOnly':visible,'baseStillNoEffects':still,
                'redoExactFrame':redo,'actualRemovedMappingPixelChange':mapping_change,'mappingUndo':mapping_restore})
    # Normal editor export: actual PNG decoded, compare its image content to
    # actual preview by coarse resampling (different native backing sizes).
    p=d.save();before=d.still('pre-reload',11.0)
    tid(d.editor,'export-open').click();modal=tid(d.page,'export-dialog');expect(modal).to_be_visible()
    tid(modal,'export-format-png').click()
    with d.page.expect_download(timeout=60000) as event:tid(modal,'download-artwork').click()
    exported=d.out/'actual-export.png';event.value.save_as(str(exported))
    with Image.open(exported) as im,Image.open(before) as pre:
        assert im.format=='PNG' and im.size==(p['canvas']['width'],p['canvas']['height'])
        size=(128,round(128*im.height/im.width));a=np.asarray(im.convert('RGB').resize(size,Image.Resampling.BOX),dtype=np.float32)
        b=np.asarray(pre.convert('RGB').resize(size,Image.Resampling.BOX),dtype=np.float32)
        coarse=float(np.mean(np.abs(a-b)));assert coarse<12,coarse
    modal.get_by_role('button',name='关闭',exact=True).click()
    with d.page.expect_download(timeout=60000) as event:tid(d.editor,'download-project').click()
    bundle=d.out/'actual-project.musecanvas';event.value.save_as(str(bundle));parsed=parse_bundle(bundle)
    assert parsed['manifest']['project']==p and file_sha(art) in parsed['records'] and file_sha(d.fx['low']) in parsed['records']
    st=snapshot(d.page);asset_checks=validate_blobs(st,[art,d.fx['low']])
    stores=d.page.evaluate("""async()=>({local:Object.entries(localStorage),session:Object.entries(sessionStorage),dbNames:(await indexedDB.databases()).map(d=>d.name),caches:typeof caches==='undefined'?[]:await caches.keys()})""")
    assert set(stores['dbNames'])=={'musecanvas-projects-v1'} and not stores['caches'],stores
    forbidden=(TEXT_KEY,IMAGE_KEY,TEXT_MODEL,IMAGE_MODEL,d.mock.text_url,d.mock.image_url,PRIVATE_ERROR)
    serialized=jd({'db':st,'stores':stores})
    raw=bundle.read_bytes()
    for x in forbidden:assert x not in serialized and x.encode() not in raw,('private provider configuration persisted',x)
    d.page.reload();expect(tid(d.page,'home')).to_be_visible(timeout=30000)
    tid(d.page,'open-'+p['id']).click();d.ready();r=d.get_project(p['revision']);assert r==p
    replay=require_same(before,d.still('reopened-exact',11.0))
    assert d.mock.counts()==n,'reopen/export/undo caused model or image request'
    done('C03',{'actualPNGExportSHA256':file_sha(exported),'previewCoarseMae':coarse,'portableSHA256':parsed['sha256'],
                'actualBundleAssetHashes':sorted(parsed['records']),'assetChecks':asset_checks,
                'nativeReplay':replay,'noProviderConfigInLocalStorageSessionStorageIDBOrBundle':True})

def run_own_image(d,done):
    d.goto_create(d.fx['low']);d.open();n=d.mock.counts()
    d.q('local-plan').click();expect(d.q('recipe')).to_be_visible()
    expect(d.q('image-prompt')).to_be_visible()
    assert d.mock.counts()==n
    d.q('local-upload').set_input_files(str(d.fx['own']))
    preview=d.q('preview');expect(preview).to_be_visible()
    dims=preview.evaluate('el=>[el.naturalWidth,el.naturalHeight,el.complete,el.getAttribute("src")]')
    assert dims[:3]==[960,540,True] and dims[3].startswith('blob:')
    source=d.q('image-source').inner_text()
    assert '用户选择的本地图片' in source and '模型服务返回' not in source,source
    expect(d.q('plan-source')).to_contain_text('本地规则')
    d.no_committed_project();assert d.mock.counts()==n
    done('U01',{'nativeOwnImageDimensions':dims[:2],'sourceLabel':source,'zeroExternalRequests':True})
    p=d.apply_project(d.fx['own']);detail=assert_image_project(p,d.fx['own'],recipe=False)
    a=d.still('own-image-with-effects',11.0)
    b=d.still('own-image-next-time',12.3)
    change=require_changed(a,b)
    assert d.mock.counts()==n
    done('U02',{**detail,'actualTemporalNativeChange':change,'zeroExternalRequests':True})

def mobile_bounds(d,node):
    node.scroll_into_view_if_needed();bounds=node.bounding_box();assert bounds,bounds
    viewport=d.page.viewport_size
    assert bounds['x']>=-2 and bounds['x']+bounds['width']<=viewport['width']+2,(bounds,viewport)
    flow=d.dialog.evaluate('el=>({scroll:el.scrollWidth,client:el.clientWidth,doc:document.documentElement.scrollWidth,inner:window.innerWidth})')
    assert flow['scroll']<=flow['client']+2 and flow['doc']<=flow['inner']+2,flow
    return flow

def run_mobile(d,done):
    d.goto_create(d.fx['low']);d.open()
    display=d.prepare_text(EXPLICIT_BRIEF);mobile_bounds(d,d.q('confirm-plan'));d.screenshot('mobile-text-approval')
    d.confirm(TEXT_PATH,display);expect(d.q('recipe')).to_be_visible(timeout=20000)
    flow=mobile_bounds(d,d.q('image-endpoint'))
    d.screenshot('mobile-recipe')
    display=d.prepare_image()
    mobile_bounds(d,d.q('confirm-image'));d.screenshot('mobile-approval')
    d.q('cancel-request').click();d.good_image('png','1024x1536')
    preview=mobile_bounds(d,d.q('preview'));mobile_bounds(d,d.q('apply'))
    d.screenshot('mobile-preview');d.close()
    done('B01',{'dialogNoHorizontalOverflow':flow,'previewNoHorizontalOverflow':preview,'actualTouchViewport':True,'bothApprovalsOperable':True})

def run_timeout(d,done):
    d.goto_create(d.fx['low']);d.open()
    d.mock.set(TEXT_PATH,'timeout');n=d.mock.counts();display=d.prepare_text(EXPLICIT_BRIEF)
    d.confirm(TEXT_PATH,display);start=time.monotonic();err=d.expect_error(TEXT_PATH,20000)
    elapsed=time.monotonic()-start
    # Default 15s timeout; realistic host scheduling tolerance, not a mock fetch.
    assert 11<=elapsed<=20,elapsed
    d.page.wait_for_timeout(3500);d.assert_no_preview(TEXT_PATH);assert d.mock.counts()[:2]==(n[0]+1,n[1])
    done('T01',{'realTimeoutSecondsObserved':elapsed,'visibleError':err,'lateResponseIgnored':True})
    d.close();d.open();d.valid_recipe();d.mock.set(IMAGE_PATH,'timeout');n=d.mock.counts()
    display=d.prepare_image();d.confirm(IMAGE_PATH,display);start=time.monotonic()
    err=d.expect_error(IMAGE_PATH,100000);elapsed=time.monotonic()-start
    assert 84<=elapsed<=100,elapsed
    d.page.wait_for_timeout(3500);d.assert_no_preview(IMAGE_PATH);assert d.mock.counts()[:2]==(n[0],n[1]+1)
    d.close();d.no_committed_project()
    done('T02',{'realTimeoutSecondsObserved':elapsed,'visibleError':err,'lateResponseIgnored':True})

RUNNERS={'defaults':run_defaults,'profiles':run_profiles,'model':run_model,'image':run_image,'project':run_project,'own-image':run_own_image,'mobile':run_mobile,'timeout':run_timeout}

def fixture_self_test():
    """CPU-only test independent fixtures + mock response construction, not UI."""
    import tempfile
    with tempfile.TemporaryDirectory(prefix='muse-song-fixture-') as tmp:
        p=Path(tmp);fx=fixtures(p)
        assert fx['oracle']['low']['dominantHz']==95 and fx['oracle']['high']['dominantHz']==6500
        assert abs(fx['oracle']['low']['rms']-fx['oracle']['high']['rms'])>.05
        for name,size in IMAGE_SIZES.items():
            for fmt in ('PNG','JPEG','WEBP'):
                a=image_fixture(size,fmt);assert a==image_fixture(size,fmt)
                with Image.open(io.BytesIO(a)) as im:assert im.size==size and im.format==fmt;im.verify()
        # Real binary animation fixture contains two frames.
        mock=Mock('http://127.0.0.1:1')
        try:
            status,data,meta=mock.respond(IMAGE_PATH,'animated',{'size':'1024x1024'})
            assert status==200
            with Image.open(io.BytesIO(base64.b64decode(data['data'][0]['b64_json']))) as im:
                assert im.is_animated and im.n_frames==2
        finally:mock.close()
        print(jd({'status':'CPU_FIXTURE_SELF_TEST_ONLY','audioOracle':fx['oracle'],'verifiedImageFormats':9,'animatedFixtureFrames':2}))

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--plan-only',action='store_true')
    ap.add_argument('--fixture-self-test',action='store_true')
    ap.add_argument('--dist',type=Path);ap.add_argument('--output',type=Path)
    ap.add_argument('--expect-js');ap.add_argument('--expect-css')
    ap.add_argument('--chromium',default='/tmp/chromium')
    ap.add_argument('--only',choices=list(GROUPS))
    args=ap.parse_args()
    if args.plan_only:
        print(json.dumps({'status':'PLAN_ONLY_NOT_EXECUTED','checks':sum(map(len,GROUPS.values())),'groups':GROUPS},indent=2,ensure_ascii=False));return 0
    if args.fixture_self_test:fixture_self_test();return 0
    if not(args.dist and args.output and args.expect_js and args.expect_css):ap.error('execution requires exact frozen dist and main JS/CSS SHA-256, fresh evidence output')
    from playwright.sync_api import sync_playwright
    global expect
    from playwright.sync_api import expect
    dist=args.dist.resolve();out=args.output.resolve()
    assert (dist/'index.html').is_file()
    if out.exists():assert not any(out.iterdir()),'fresh evidence required'
    out.mkdir(parents=True,exist_ok=True)
    manifest=freeze_hashes(dist,args.expect_js,args.expect_css)
    fx=fixtures(out/'fixtures')
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietStatic,directory=str(dist)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{server.server_port}'
    mock=Mock(origin)
    report={'status':'RUNNING','scope':'actual frozen browser UI, real HTTP loopback protocol mock only',
            'frozenDistSHA256':manifest,'testFixtureOracle':fx['oracle'],'expectedChecks':sum(map(len,GROUPS.values())),
            'subset':args.only,'groups':[],'unverified':['Real external text/image model availability, actual vendor inference or image quality, billing and third-party retention policies','Physical display/GPU/mobile hardware performance and audio synchronization']}
    def scrub(x):
        if isinstance(x,str):
            for p in (str(out),str(dist),str(Path.cwd())):x=x.replace(p,'<qa-path>')
            x=re.sub(r'/workspace/scratch/[^/\s"\']+','<qa-root>',x)
            return x.replace(TEXT_KEY,'<synthetic-auth-redacted>').replace(IMAGE_KEY,'<synthetic-auth-redacted>')
        if isinstance(x,dict):return {k:scrub(v) for k,v in x.items()}
        if isinstance(x,list):return [scrub(v) for v in x]
        return x
    def flush():(out/'summary.json').write_text(json.dumps(scrub(report),ensure_ascii=False,indent=2)+'\n')
    flush()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
            for g in ([args.only] if args.only else GROUPS):
                folder=out/g;folder.mkdir(exist_ok=True)
                viewport={'width':390,'height':844} if g=='mobile' else {'width':1440,'height':900}
                ctx=browser.new_context(viewport=viewport,device_scale_factor=1,is_mobile=(g=='mobile'),has_touch=(g=='mobile'),
                    locale='zh-CN',accept_downloads=True,reduced_motion='no-preference',service_workers='block')
                page=ctx.new_page()
                group={'group':g,'cases':[],'pageErrors':[],'consoleErrors':[],'blockedNetworkAttempts':[],'httpResponses':[]}
                report['groups'].append(group)
                def route(req_route):
                    req=req_route.request;u=urllib.parse.urlsplit(req.url);src=u.scheme+'://'+u.netloc
                    if u.scheme in ('blob','data'):return req_route.continue_()
                    if src==origin and req.method in ('GET','HEAD'):return req_route.continue_()
                    if g not in ('defaults','profiles','own-image') and src==mock.origin and u.path in (TEXT_PATH,IMAGE_PATH) and req.method in ('OPTIONS','POST') and not u.query:
                        return req_route.continue_()
                    group['blockedNetworkAttempts'].append({'originPath':src+u.path,'method':req.method})
                    return req_route.abort('blockedbyclient')
                ctx.route('**/*',route)
                page.on('pageerror',lambda e:group['pageErrors'].append(str(e)))
                page.on('console',lambda m:group['consoleErrors'].append(m.text) if m.type=='error' else None)
                page.on('response',lambda r:group['httpResponses'].append({'path':urllib.parse.urlsplit(r.url).path,'status':r.status,'method':r.request.method}) if r.url.startswith(mock.origin+'/') else None)
                d=Driver(page,ctx,origin,mock,folder,fx)
                def done(key,detail):
                    assert key in dict(GROUPS[g]) and key not in {r['id'] for r in group['cases']}
                    group['cases'].append({'id':key,'passed':True,'detail':detail});flush()
                    print(jd({'group':g,'case':key,'passed':True}),flush=True)
                try:
                    RUNNERS[g](d,done)
                    assert not group['pageErrors'] and not group['blockedNetworkAttempts'],(group['pageErrors'],group['blockedNetworkAttempts'])
                    expected_mock_401=sum(x['status']==401 for x in group['httpResponses'])
                    actual401=[x for x in group['consoleErrors'] if 'Failed to load resource' in x and '401' in x]
                    # Real canceled HTTP may produce a browser network abort.
                    aborts=[x for x in group['consoleErrors'] if ('net::ERR_ABORTED' in x or 'net::ERR_FAILED' in x) and g in ('model','image','timeout')]
                    assert len(actual401)<=expected_mock_401 and len(actual401)+len(aborts)==len(group['consoleErrors']),group['consoleErrors']
                    assert {x['id'] for x in group['cases']}==set(dict(GROUPS[g]))
                    group['passed']=True
                except Exception as exc:
                    group['passed']=False;group['error']=str(exc);group['trace']=traceback.format_exc()
                    attempted={x['id'] for x in group['cases']}
                    pending=[k for k,_ in GROUPS[g] if k not in attempted]
                    for i,key in enumerate(pending):
                        group['cases'].append({'id':key,'passed':False if i==0 else None,
                                               'reason':str(exc) if i==0 else 'blocked by earlier dependent failure'})
                    try:d.screenshot('failure')
                    except Exception:pass
                    print(jd({'group':g,'passed':False,'error':scrub(str(exc))}),flush=True)
                finally:
                    ctx.close();flush()
            browser.close()
    except Exception as exc:report['executionFailure']={'error':str(exc),'trace':traceback.format_exc()}
    finally:
        report['distUnchangedDuringRun']=freeze_manifest(dist)==manifest
        report['mockProtocolEvidence']={'realThirdPartyCalls':0,'posts':mock.safe_log(),'preflights':mock.preflights}
        mock.close();server.shutdown();server.server_close()
    counts={'passed':0,'failed':0,'blocked':0}
    for g in report['groups']:
        for c in g['cases']:counts['passed' if c['passed'] is True else 'failed' if c['passed'] is False else 'blocked']+=1
    ok=('executionFailure' not in report and report['distUnchangedDuringRun'] and all(g.get('passed') for g in report['groups']))
    expected=len(GROUPS[args.only]) if args.only else sum(map(len,GROUPS.values()))
    ok=ok and counts['passed']==expected
    report.update(status=('SUBSET_ONLY' if args.only else 'PASS_FULL_LOCAL_AND_MOCK') if ok else 'FAIL_OR_INCOMPLETE',counts=counts)
    flush();print(jd({'status':report['status'],'counts':counts}),flush=True)
    return 0 if ok else 1

if __name__=='__main__':raise SystemExit(main())
