#!/usr/bin/env python3
"""CPU-only amplitude design estimate from actual ORIGINAL ground texture.
NOT WebGL, NOT renderer, NOT product T2 acceptance. Approximate bilinear
linear-RGB texture sampling and shader reflection arithmetic only; ignore
mipmap and lower-layer alpha compositing. Actual QA freezes C4 separately.
"""
from pathlib import Path
from PIL import Image
import numpy as np,json,hashlib
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
asset=ROOT/'src/assets/scenes/two-moons/ground.png'
I=np.asarray(Image.open(asset).convert('RGBA'),np.float64)/255
s2l=lambda x:np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
l2s=lambda x:np.where(x<=.0031308,12.92*x,1.055*np.maximum(x,0)**(1/2.4)-.055)
im=I.copy();im[...,:3]=s2l(im[...,:3]);H,W=im.shape[:2]
w,h=507,285;scale=max(1,(w/h)/(W/H));fx=min(1,(w/h)/(W/H*scale))
U,V=np.meshgrid(((np.arange(w)+.5)/w-.5)*fx+.5,(1-(np.arange(h)+.5)/h)/scale)
x=U*(W-1);y=(1-V)*(H-1)
x0=np.clip(x.astype(int),0,W-1);y0=np.clip(y.astype(int),0,H-1);x1=np.minimum(x0+1,W-1);y1=np.minimum(y0+1,H-1)
ax=(x-x0)[...,None];ay=(y-y0)[...,None]
c=(((1-ax)*im[y0,x0]+ax*im[y0,x1])*(1-ay)+((1-ax)*im[y1,x0]+ax*im[y1,x1])*ay)[...,:3]
lum=c@[.2126,.7152,.0722]
def ss(a,b,x):
 q=np.clip((x-a)/(b-a),0,1);return q*q*(3-2*q)
salt=np.exp(-((V-.073)/.038)**2)*ss(.08,.58,U);high=ss(.025,.18,lum)
band=np.exp(-((V-.074)/.042)**2)*ss(.29,.49,U)*(1-ss(.985,1,U));wet=ss(.018,.125,lum)
def estimate(t,light,pcm):
 gl=(.035+.13*light+.014*pcm)*salt*high*(.95+.05*np.sin(U*7+t*.06))
 out=c*(1+gl[...,None]*[1,.97,.9])
 boost=ss(.32,1,light)
 if boost>0:
  phase=t*.115
  wave=.65*np.sin(U*11+V*32-phase)+.35*np.sin(U*21-V*15+phase*.62)
  out+=np.minimum(c*[.94,.98,1.]*((band*wet*.08*(1+wave)*boost)[...,None]),.018)
 return np.clip(l2s(out)*255,0,255)[242:276,25:491,:]
def metrics(delta):
 d=abs(delta);return {'MAEByte_estimate':float(d.mean()),'fraction_anyRGB_gt2_estimate':float(np.any(d>2,axis=2).mean()),'peak_estimate':float(d.max())}
# Approximate peak/quiet source audio features 1/0; not actual PCM values.
a0,a1=estimate(3.16,0,1),estimate(3.16,1,1)
b0,b1=estimate(26.4,0,0),estimate(26.4,1,0)
summary={'scope':'source-texture CPU design estimate ONLY; not GPU or QA acceptance','sourceSHA256':hashlib.sha256(asset.read_bytes()).hexdigest(),'viewport':[w,h],'ROI':[25,242,491,276],'times':[3.16,26.4],'approximateAudioLow':[1,0],'upperTime':metrics(b1-a1),'DID':metrics((b1-b0)-(a1-a0))}
(HERE/'estimate.json').write_text(json.dumps(summary,indent=2)+'\n')
print(json.dumps(summary))
