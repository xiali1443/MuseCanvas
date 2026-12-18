#!/usr/bin/env python3
"""CPU-only conservative amplitude estimate on original QA captured PNGs.
NOT WebGL/rendered evidence. Apply local approximate multiplicative shading
in linear RGB, using offline production analyzer diagnostic of QA PCM WAVs;
does not measure browser state or simulate actual high-frequency point stars.
No output image is synthesized or claimed as product evidence.
"""
import argparse,json,math,hashlib
from pathlib import Path
from PIL import Image
import numpy as np
HERE=Path(__file__).resolve().parent
arg=argparse.ArgumentParser()
arg.add_argument('qa_frames',type=Path,help='folder of original independent QA T3 captures and pcm/')
args=arg.parse_args()
folder=args.qa_frames
s2l=lambda x:np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
l2s=lambda x:np.where(x<=.0031308,x*12.92,1.055*np.maximum(x,0)**(1/2.4)-.055)
def smooth(a,b,x):
 q=np.clip((x-a)/(b-a),0,1);return q*q*(3-2*q)
def hash01(seed,index,channel):
 mask=0xffffffff;x=seed^(((index+1)*0x9e3779b1)&mask)^(((channel+1)*0x85ebca6b)&mask)
 x=((x^(x>>16))*0x21f0aaad)&mask;x=((x^(x>>15))*0x735a2d97)&mask;x^=x>>15
 return x/4294967296
def moon(a,t,i):
 near=i==0;phase=hash01(0x631a,i,60)*2*math.pi;orb=t*.48*(.122 if near else .093)+phase
 radius=min((.184 if near else .055),a*(.31 if near else .12));mv=min(.02,a*.029) if near else min(.011,a*.021)
 x=a*(.162 if near else -.26)+mv*math.sin(orb);y=(.157 if near else .351)+mv*.50*math.sin(orb*.85+1.5)
 angle=(.24 if near else .32)+.58*(1.61 if near else 1.69)+.012*math.sin(t*.036+phase)
 incl=.19 if near else .16
 return x,y,radius,math.sin(angle)*math.cos(incl),math.sin(incl),math.cos(angle)*math.cos(incl)
# Exact t3.16/6.16 CPU production-analysis values rounded here for diagnosis;
# QA generated genuine mono 48000 Hz PCM files, not instrumented UI state.
F={
 'low-energy':[[.2670059204,.2215574384,.1305770874,.0699043870,0,0],[.2668515444,.2214292884,.1305014640,.0698637962,0,0]],
 'high-frequency':[[.9999686480,.0002691520,.0000000004,.9999679327,0,0],[.9993712306,.0009919001,0,.9993574619,0,0]],
 'strong-beat':[[.3740653396,.1915374845,.3233796060,0,.9213656187,.9754889011],[.4077346623,.2280309796,.3484744728,0,.9919813275,.9953280091]],
 'peak':[[.9999694228,.8079320192,.5046579242,.3024083078,0,0],[.9993871450,.8074845672,.5043662786,.3022334874,0,0]],
 'silence':[[0,0,0,0,0,0],[0,0,0,0,0,0]]
}
def accents(row):
 energy,low,mid,high,onset,pulse=row
 l=.085*(low/(low+.12))*smooth(0,.015,low)*(1-smooth(.40,.75,low))
 dom=high/max(1e-7,low+mid+high)
 h=.09*(high/(high+.12))*smooth(.46,.82,dom)
 b=.035*max(pulse,.75*onset)*smooth(.015,.23,max(low,mid))*smooth(.005,.10,energy)
 return [float(l),float(h),float(b)]
def metrics(x,y):
 d=abs(x-y);return {'MAEByte':float(d.mean()),'changedGt2':float(np.any(d>2,axis=2).mean()),'maxDelta':float(d.max())}
def crop(x,roi):
 h,w=x.shape[:2];l,t,r,b=roi
 return x[int(t*h):int(b*h),int(l*w):int(r*w)]
def predicted(old,t,row):
 H,W=old.shape[:2];a=W/H
 U,V=np.meshgrid((np.arange(W)+.5)/W,1-(np.arange(H)+.5)/H);X=(U-.5)*a;Y=V-.5
 c=s2l(old/255)
 cx,cy,r,lx,ly,lz=moon(a,t,0);nx=(X-cx)/r;ny=(Y-cy)/r;rad=nx*nx+ny*ny;nz=np.sqrt(np.maximum(0,1-rad))
 dp=nx*lx+ny*ly+nz*lz;direct=np.clip(dp,0,1);term=smooth(-.05,.075,dp)
 nearMask=(rad<.98)*term*(.65+.35*smooth(.12,.82,direct))
 rim=(rad<.98)*smooth(.55,.94,np.sqrt(rad))*term*smooth(.15,.80,direct)
 fx,fy,fr,*_=moon(a,t,1);farMask=(X-fx)**2+(Y-fy)**2<fr**2
 src=1672/941;fitx=min(1,a/src);fity=min(1,src/a)
 uvx=(U-.5)*fitx+.5+(1-fitx)*.045;uvy=(V-.5)*fity+.5-(1-fity)*.025
 band=np.exp(-((uvy-(.90-.74*uvx))/.127)**2);core=np.exp(-((uvx-.62)/.46)**2);gray=c@[.2126,.7152,.0722]
 skyMask=band*core*(.48+.52*smooth(.015,.10,gray))*(rad>1.03)*(~farMask)*(V>.24)
 l,h,b=accents(row)
 c2=c*(1+l*nearMask[...,None])*(1+b*rim[...,None])*(1+h*skyMask[...,None]*[.88,.95,1])
 return np.round(np.clip(l2s(c2)*255,0,255))
report={'scope':'CPU local brightness approximation on original actual independent QA captures, NOT GPU renderer or new acceptance; high point-star enhancement omitted from estimate','frames':{},'distinction':{},'fixtureSHA256':{}}
outputs={}
for name,rows in F.items():
 wav=folder/'pcm'/f'{name}.wav'
 if wav.exists():report['fixtureSHA256'][name]=hashlib.sha256(wav.read_bytes()).hexdigest()
 for i,t in enumerate([3.16,6.16]):
  p=folder/f'two-moons-{name}-active-{i}.png';q=folder/f'two-moons-{name}-zero-{i}.png'
  if not p.exists() or not q.exists():continue
  old=np.asarray(Image.open(p).convert('RGB'),np.float64);zero=np.asarray(Image.open(q).convert('RGB'),np.float64)
  pred=predicted(old,t,rows[i]);outputs[(name,i)]=(old,pred)
  report['frames'][f'{name}/{t}']={'offlineFeatures':dict(zip(['energy','low','mid','high','onset','beatPulse'],rows[i])),'accents':dict(zip(['lunar','galaxy','beat'],accents(rows[i]))),
   'oldFull':metrics(old,zero),'estimatedFull':metrics(pred,zero),'estimatedMoonROI':metrics(crop(pred,(.56,.12,.81,.55)),crop(zero,(.56,.12,.81,.55))),
   'estimatedGalaxyROI':metrics(crop(pred,(.02,.20,.54,.65)),crop(zero,(.02,.20,.54,.65)))}
for i,t in enumerate([3.16,6.16]):
 for n1,n2 in [('high-frequency','low-energy'),('peak','low-energy'),('strong-beat','low-energy')]:
  if (n1,i) in outputs and (n2,i) in outputs:
   a,ap=outputs[(n1,i)];b,bp=outputs[(n2,i)]
   report['distinction'][f'{n1}-vs-{n2}/{t}']={'old':metrics(a,b),'estimated':metrics(ap,bp)}
(HERE/'estimate.json').write_text(json.dumps(report,indent=2)+'\n')
for k,v in report['frames'].items():print(k,v['estimatedFull'],v['accents'])
for k,v in report['distinction'].items():print(k,v['estimated'])
