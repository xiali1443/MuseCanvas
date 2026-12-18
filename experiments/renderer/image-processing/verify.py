#!/usr/bin/env python3
"""Actual independent sampling effects plus production LayerCompositor.
Uses real Chromium WebGL2 and true underlying fixture. No product-entry QA claim."""
import argparse,base64,json,io,math,sys,traceback
from pathlib import Path
from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--url',required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--chromium',default='/tmp/chromium');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
def failure(typ,value,tb):
 # Preserve failed-attempt actual frames/metadata and the failed assertion.
 report={'status':'FAIL','error':str(value),'traceback':''.join(traceback.format_exception(typ,value,tb)),
  'checks':globals().get('checks',{}),'metadata':globals().get('metadata',{}),
  'errors':globals().get('errors',[]),'externalRequests':globals().get('requests',[])}
 (a.out/'failure.json').write_text(json.dumps(report,indent=2))
 sys.__excepthook__(typ,value,tb)
sys.excepthook=failure
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=a.chromium,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
 page=b.new_page(viewport={'width':800,'height':700},device_scale_factor=1)
 errors=[];requests=[];root_url=a.url.split('/experiments/')[0]
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
 page.on('request',lambda r:requests.append(r.url) if not r.url.startswith(root_url+'/') and not r.url.startswith('blob:') else None)
 page.goto(a.url);page.wait_for_function('!!window.imageEffectProbe')
 frames={};metadata={};checks={}
 def render(name,**opts):
  r=page.evaluate('o=>window.imageEffectProbe(o)',{'time':2,**opts})
  assert r['error']==0,(name,r['error'],errors)
  raw=base64.b64decode(r['data'].split(',')[1]);(a.out/(name+'.png')).write_bytes(raw)
  img=np.array(Image.open(io.BytesIO(raw)).convert('RGB')).astype(np.int16)
  assert img.shape[:2]==(r['view']['height'],r['view']['width']),(name,img.shape,r['view'])
  metadata[name]={k:v for k,v in r.items() if k!='data'};frames[name]=img
  return img
 def metric(x,y):
  d=abs(x-y)
  return {'MAEByte':float(d.mean()),'changedGt2':float(np.any(d>2,axis=2).mean()),'exact':bool(np.array_equal(x,y))}
 def mae(x,y):return metric(x,y)['MAEByte']
 def exact(key,x,y):
  d=metric(x,y);checks[key]=d;assert d['exact'],(key,d)
 def changed(key,x,y,min_mae=.005):
  d=metric(x,y);checks[key]=d;assert d['MAEByte']>min_mae and d['changedGt2']>.0005,(key,d)
 def outside(key,base,actual,meta):
  h,w=actual.shape[:2];stage=meta['stage'];t=meta['transform'];theta=t['rotation']*math.pi/180;c=math.cos(theta);s=math.sin(theta)
  xx=(np.arange(w)+.5)[None,:]*stage['width']/w-t['x'];yy=(np.arange(h)+.5)[:,None]*stage['height']/h-t['y']
  u=(xx*c+yy*s)/t['width'];v=(-xx*s+yy*c)/t['height']
  mask=(abs(u)>.501)|(abs(v)>.501)
  d=abs(base-actual);checks[key]={'outsidePixels':int(mask.sum()),'outsideMAEByte':float(d[mask].mean()),'outsideMaxDelta':int(d[mask].max())}
  assert d[mask].max()==0,(key,checks[key])
 base=render('base');flat=render('flat',solid=True)
 for id in ['ripple','edge-glow']:
  prm={'strength':1,'size':3 if id=='ripple' else 2}
  zero=render(id+'-zero',id=id,params={'strength':0});exact(id+'-zero',base,zero);assert metadata[id+'-zero']['draws']==0
  empty=render(id+'-flat',id=id,solid=True,params=prm);exact(id+'-uniform',flat,empty)
  one=render(id+'-normal',id=id,params=prm);two=render(id+'-later',id=id,time=8,params=prm);back=render(id+'-return',id=id,params=prm)
  changed(id+'-source-diff',base,one,.05);changed(id+'-time',one,two,.01);exact(id+'-ABA',one,back)
  m1=render(id+'-reduced1',id=id,reduced=True,time=1,params=prm);m2=render(id+'-reduced2',id=id,reduced=True,time=9,energy=1,params=prm);exact(id+'-reduced',m1,m2)
  quiet=render(id+'-quiet',id=id,params={**prm,'audioResponse':1});loud=render(id+'-loud',id=id,energy=1,params={**prm,'audioResponse':1})
  changed(id+'-actual-audio',quiet,loud,.01)
  off1=render(id+'-audio-gate1',id=id,params={**prm,'audioResponse':0});off2=render(id+'-audio-gate2',id=id,energy=1,params={**prm,'audioResponse':0});exact(id+'-native-audio-gate',off1,off2)
  stop1=render(id+'-speed-zero1',id=id,time=1,params={**prm,'speed':0});stop2=render(id+'-speed-zero2',id=id,time=9,params={**prm,'speed':0});exact(id+'-speed0-static',stop1,stop2)
  opaqueZero=render(id+'-opacity-zero',id=id,opacity=0,params=prm);exact(id+'-opacity0',base,opaqueZero)
  clipped=render(id+'-partial',id=id,partial=True,params=prm);outside(id+'-rotated-outside',base,clipped,metadata[id+'-partial']);changed(id+'-rotated-inside',base,clipped,.01)
  offstage=render(id+'-offstage',id=id,offstage=True,params=prm);outside(id+'-offstage-outside',base,offstage,metadata[id+'-offstage']);changed(id+'-offstage-inside',base,offstage,.01)
  render(id+'-tiny',id=id,tiny=True,params=prm)
  portrait_base=render(id+'-portrait-base',portrait=True);portrait=render(id+'-portrait',id=id,portrait=True,partial=True,params=prm)
  outside(id+'-portrait-outside',portrait_base,portrait,metadata[id+'-portrait']);changed(id+'-portrait-inside',portrait_base,portrait,.01)
  f=render(id+'-feedback-guard',id=id,feedback=True,params=prm);assert '反馈' in metadata[id+'-feedback-guard']['feedbackError'];exact(id+'-after-feedback-reject',one,f)
  # Meaningful direct controls: same time, same authored lower texture.
  for key,lo,hi in [('size',.25,3),('direction',-120,70),('color','#F51A31','#1BE3F2'),(('frequency' if id=='ripple' else 'threshold'),0,1)]:
   v1=render(id+'-'+key+'-min',id=id,params={**prm,key:lo});v2=render(id+'-'+key+'-max',id=id,params={**prm,key:hi})
   changed(id+'-parameter-'+key,v1,v2,.005)
  alb=render(id+'-alpha-base',fixture='transparent');al=render(id+'-alpha-effect',fixture='transparent',id=id,params=prm);changed(id+'-composited-transparent-input',alb,al,.01);assert np.array_equal(alb[:45,:55],al[:45,:55]),id+' false sampling on uniform transparent-input region'
  art=render(id+'-art-base',fixture='artwork');artfx=render(id+'-art',fixture='artwork',id=id,params={'strength':.65,'size':2});changed(id+'-artwork-input',art,artfx,.005)
 chroma=render('chromatic-base',fixture='chromatic');chromaEdge=render('chromatic-edge',fixture='chromatic',id='edge-glow',params={'strength':1,'size':3,'threshold':1})
 changed('isoluminant-color-edge',chroma,chromaEdge,.05)
 # Real color edge, no false glow on either broad flat side.
 assert np.array_equal(chroma[:,:100],chromaEdge[:,:100]) and np.array_equal(chroma[:,620:],chromaEdge[:,620:])
 checks['isoluminant-flat-sides-exact']=True
 # The rotated/translated local effect region lies wholly in flat left pigment;
 # incorrect full-stage UV sampling would import the distant chromatic edge.
 for id in ['ripple','edge-glow']:
  left=render(id+'-translated-uniform-region',fixture='chromatic',id=id,leftRegion=True,params={'strength':1,'size':3,'threshold':1})
  exact(id+'-samples-local-region-not-distant-edge',chroma,left)
 # Two sampling layers read the latest previous composited layer, never the
 # scratch. Deterministic on repeat; both layers actually contribute.
 chain=render('chain',id='ripple',second='edge-glow',params={'strength':1,'size':2})
 chain_back=render('chain-return',id='ripple',second='edge-glow',params={'strength':1,'size':2})
 exact('chain-repeat',chain,chain_back)
 changed('chain-vs-edge-alone',frames['edge-glow-normal'],chain,.01)
 # Resolution normalization: compare real support extent of a straight edge.
 # Dilation measured relative to the logical layer scale, not pixels alone.
 extents=[]
 for ratio in [.5,1,2]:
  under=render('resolution-base-'+str(ratio),fixture='chromatic',resolution=ratio)
  got=render('resolution-edge-'+str(ratio),fixture='chromatic',resolution=ratio,id='edge-glow',params={'strength':1,'size':2,'threshold':1})
  row=np.any(abs(got-under)[len(got)//2]>2,axis=1);ii=np.where(row)[0]
  assert len(ii)>0
  extents.append(float((ii.max()-ii.min()+1)/got.shape[1]))
 checks['logical-relative-edge-width']={'ratios':[.5,1,2],'normalizedWidth':extents}
 assert max(extents)-min(extents)<.018,extents
 assert not errors,errors;assert not requests,requests
 page.evaluate('window.imageEffectProbeDispose()')
 (a.out/'result.json').write_text(json.dumps({'status':'PASS','scope':'isolated true effects with actual compositor; developer verification only','renderCount':len(frames),'checks':checks,'errors':errors,'externalRequests':requests,'metadata':metadata},indent=2))
 print('PASS',len(frames),'draws',len(checks),'checks, zero GL/page/console/remote errors')
 b.close()
