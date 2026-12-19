"""CPU approximation of the two starry panorama shader transport fields.
No browser, GPU, video or final product claim. Uses actual approved painting
and original data-map bytes with bilinear sampling in linear-light RGB.
The 16:9 software visual evidence remains a later independent release gate.
"""
from pathlib import Path
import argparse,json
import numpy as np
from scipy.ndimage import map_coordinates
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[2]
DATA=ROOT/'src/assets/scenes/starry-reverie'
meta=json.loads((DATA/'maps.json').read_text())
PAINT=np.asarray(Image.open(ROOT/meta['source']).convert('RGB'),np.float32)/255
MOTION=np.asarray(Image.open(DATA/'motion-map.png').convert('RGB'),np.float32)/255
LIGHT=np.asarray(Image.open(DATA/'light-composition-map.png').convert('RGB'),np.float32)/255
TAU=2*np.pi
SRGB=lambda a: np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
LINEAR=lambda a: np.where(a<=.0031308,a*12.92,1.055*np.power(np.maximum(a,0),1/2.4)-.055)
PAINT=SRGB(PAINT)
def sample(a,x,y):
    W,H=a.shape[1],a.shape[0]
    coords=[np.clip(y*H-.5,0,H-1),np.clip(x*W-.5,0,W-1)]
    return np.stack([map_coordinates(a[:,:,i],coords,order=1,mode='nearest',prefilter=False) for i in range(3)],-1)
def smooth(a,b,x):
    z=np.clip((x-a)/(b-a),0,1);return z*z*(3-2*z)
def mix(a,b,k):return a+(b-a)*k[...,None]
def hash01(seed,index,channel):
    m=0xffffffff
    x=(seed^(index+1)*0x9e3779b1^(channel+1)*0x85ebca6b)&m
    x=((x^(x>>16))*0x21f0aaad)&m
    x=((x^(x>>15))*0x735a2d97)&m
    return ((x^(x>>15))&m)/2**32
def render(version,t,*,w=507,h=285,seed=7632,skyFlow=.58,speed=.65,star=.48,waterFlow=.48,audio=(0,0,0,0),response=.38,lighting=True):
    W,H=meta['sourceSize'];a=w/h;vw=min(W,H*a);vh=min(H,W/a)
    x,y=np.meshgrid(((np.arange(w)+.5)/w*vw+(W-vw)*.63)/W,((np.arange(h)+.5)/h*vh+(H-vh)*.43)/H)
    base=sample(PAINT,x,y)
    field=sample(MOTION,x,y);light=sample(LIGHT,x,y)
    region=field[:,:,2]*255-127;sky=np.clip(region/128,0,1);water=np.clip(-region/127,0,1)
    sky=np.where(sky>.001,sky,0);water=np.where(water>.001,water,0)
    direction=field[:,:,:2]*2-1
    lo,mid,hi,accent=np.array(audio)*response
    phaseSeed=hash01(seed,0,17)
    if speed<=0: skyFlow=0
    if version=='1.0':
        phase=t*speed*.140+phaseSeed+x*1.46+y*.92+.14*np.sin(x*13-y*8)
        p0=phase%1;p1=(phase+.5)%1
        distance=skyFlow*sky*(19+5*lo+2.5*mid)
        stretch=direction*distance[...,None]/np.array([W,H])
        paint0=sample(PAINT,x+stretch[:,:,0]*(p0-.5),y+stretch[:,:,1]*(p0-.5))
        paint1=sample(PAINT,x+stretch[:,:,0]*(p1-.5),y+stretch[:,:,1]*(p1-.5))
        advected=mix(paint1,paint0,1-np.abs(p0*2-1))
        base=mix(base,advected,sky*.88)
        if lighting:base*=1+(0.032*skyFlow*sky*np.sin(t*speed*.47-x*16-y*11.5+phaseSeed*TAU)*(.72+.28*mid))[...,None]
    else:
        direction/=np.maximum(1,np.linalg.norm(direction,axis=2))[...,None]
        phase=t*speed*1.56-x*8.4-y*4.5+.65*np.sin(y*8+x*2.4)+phaseSeed*TAU
        stream=.74*np.sin(phase)+.26*np.sin(phase*1.57+y*8.1-.8)
        cross=.19*np.cos(phase*.78+x*5.1)
        core=1-.88*smooth(.72,.96,light[:,:,0]);strength=skyFlow**.65
        distance=sky*strength*(29+3.2*lo+2*mid)*core
        off=(direction*stream[...,None]+np.stack([-direction[:,:,1],direction[:,:,0]],-1)*cross[...,None])*distance[...,None]
        advected=sample(PAINT,x+off[:,:,0]/W,y+off[:,:,1]/H)
        base=mix(base,advected,sky*.98)
        if lighting:base*=1+(strength*sky*(.058*np.sin(phase+.9)*(.75+.25*mid)+.026*lo*(.5+.5*np.sin(phase*.82-.6))))[...,None]
    if lighting:
        th=light[:,:,1]*TAU;warm=smooth(.015,.30,base[:,:,0]-base[:,:,2]);halo=light[:,:,0]*(sky>0)
        if version=='1.0':
            breath=star*halo*(.066*np.sin(t*.82-th*1.8+phaseSeed*TAU)+.026*(.5+.5*np.sin(t*1.19+th*2.5+phaseSeed*3))+.1*hi+.044*mid+.07*accent)
            gain=np.array([.01,.005,0.])
        else:
            breath=star*halo*(.145*np.sin(t*.68-th*1.8+phaseSeed*TAU)+.035*np.sin(t*1.07+th*2.5+phaseSeed*3)+.12*hi+.045*mid+.045*accent)
            gain=np.array([.016,.008,0.])
        base*=1+(breath*(.51+.49*warm))[...,None];base+=gain*np.maximum(breath,0)[...,None]*warm[...,None]
    if version=='1.0':
        t0=t*.63+phaseSeed*TAU;ripple=y*61+x*8.5-t0
        wx=np.sin(ripple)*.69+np.sin(y*109-x*15+t0*.71)*.31;wy=np.sin(ripple*.76-t0*.48)*.23
        drift=water*waterFlow*(5.3+2.6*lo+mid)
        moved=sample(PAINT,x+wx*drift/W,y+wy*drift/H);base=mix(base,moved,water*.92)
        gold=smooth(.018,.36,base[:,:,0]-base[:,:,2]);glitter=np.sin(y*117-x*22-t0*1.32)
        if lighting:base*=1+(waterFlow*water*gold*(.042*glitter+.055*hi+.025*accent))[...,None]
    else:
        t0=t*1.72+phaseSeed*TAU;depth=np.clip((y-.66)/.34,0,1);ripple=27*np.log(1+3.8*depth)+x*7-t0
        wx=.72*np.sin(ripple)+.28*np.sin(ripple*.61-x*11+t0*.72);wy=.19*np.sin(ripple*.76-t0*.48)
        strength=waterFlow**.65;drift=water*strength*(.58+.42*depth)*(23+2.8*lo+1.1*mid)
        moved=sample(PAINT,x+wx*drift/W,y+wy*drift/H);base=mix(base,moved,water*.98)
        gold=smooth(.018,.36,base[:,:,0]-base[:,:,2]);blue=smooth(.015,.28,base[:,:,2]-base[:,:,0]);glitter=np.sin(ripple*1.32-x*18+t0*.46)
        if lighting:base*=1+(strength*water*(gold*(.125*glitter+.075*hi+.035*accent)+blue*(.035*np.sin(ripple+1.7)+.026*lo)))[...,None]
    return np.clip(np.rint(LINEAR(np.clip(base,0,1))*255),0,255).astype('uint8'),sky,water
def metrics(a,b,sky,water):
    d=np.abs(a.astype('int16')-b.astype('int16')).astype('float32')
    p=d.mean(-1)
    def measure(m):
        a0=p[m];return {'maeRGB8':round(float(a0.mean()),5),'pixelsRGBMAEgt8Percent':round(float((a0>8).mean()*100),3),'maxRGB8':int(d[m].max())}
    return {'whole':measure(np.ones(p.shape,bool)),'movingSky':measure(sky>.5),'movingWater':measure(water>.5),'protectedRegion':measure((sky==0)&(water==0))}
def meanY(a):
    return (SRGB(a.astype(np.float32)/255)@np.array([.2126,.7152,.0722])).mean()
def audit(out):
    out.mkdir(parents=True,exist_ok=True)
    ts=[1.2,2.3,3.4,4.5,5.6,6.7]
    info={'scope':'CPU approximate shader equations and source map/painting; not actual GPU rendering, visual/comfort gate or release claim','inputFrames':ts}
    panels={}
    for version in ['1.0','1.1']:
        frames=[render(version,t) for t in ts]
        data=[metrics(a[0],b[0],a[1],a[2]) for a,b in zip(frames,frames[1:])]
        dark=[render(version,t,lighting=False) for t in ts]
        displacement=[metrics(a[0],b[0],a[1],a[2]) for a,b in zip(dark,dark[1:])]
        info[version]={'normalAdjacent1_1Sec':data,'motionOnlyAdjacent1_1Sec':displacement,'maxSkyMAE':max(k['movingSky']['maeRGB8'] for k in data),'maxWaterMAE':max(k['movingWater']['maeRGB8'] for k in data),'maxWholeMAE':max(k['whole']['maeRGB8'] for k in data),'allProtectedExactlyUnchanged':all(k['protectedRegion']['maxRGB8']==0 for k in data)}
        panels[version]=[frames[0][0],frames[2][0],frames[5][0]]
        assert info[version]['allProtectedExactlyUnchanged'],(version,'protected destination pixel changed')
    # Adjacent 30fps snapshots over representative phase points and authored high-energy input.
    dy=[]
    for t in (0,1,3,5,8,12,20,38):
        a,_,_=render('1.1',t,audio=(.9,.7,.8,.7),response=1)
        b,_,_=render('1.1',t+1/30,audio=(.9,.7,.8,.7),response=1)
        dy.append(abs(float(meanY(a)-meanY(b))))
    info['1.1']['estimatedAdjacent30fpsMeanLinearYMax']=max(dy)
    silent,s,w=render('1.1',3.1,response=1)
    loud,_,_=render('1.1',3.1,audio=(1,1,1,1),response=1)
    low,_,_=render('1.1',3.1,audio=(1,0,0,0),response=1)
    high,_,_=render('1.1',3.1,audio=(0,0,1,0),response=1)
    disabled,_,_=render('1.1',3.1,response=0)
    disabledLoud,_,_=render('1.1',3.1,audio=(1,1,1,1),response=0)
    info['1.1']['audioEvidence']={'silentToLoud':metrics(silent,loud,s,w),'lowToHigh':metrics(low,high,s,w),'zeroControlSamePixels':bool(np.array_equal(disabled,disabledLoud))}
    assert info['1.1']['audioEvidence']['zeroControlSamePixels']
    # A viewable approximation, labelled to distinguish from real product screenshots.
    contact=Image.new('RGB',(3*507,2*315),'#18181d');d=ImageDraw.Draw(contact)
    for i,version in enumerate(['1.0','1.1']):
        for j,t in enumerate([1.2,3.4,6.7]):
            d.text((j*507+8,i*315+9),f'CPU estimate v{version} / {t}s (not GPU)',fill='white')
            contact.paste(Image.fromarray(panels[version][j]),(j*507,i*315+27))
    contact.save(out/'cpu-comparison.jpg',quality=92)
    (out/'cpu-audit.json').write_text(json.dumps(info,indent=2))
    print(json.dumps({k:{n:v for n,v in info[k].items() if n in ('maxSkyMAE','maxWaterMAE','maxWholeMAE','allProtectedExactlyUnchanged','estimatedAdjacent30fpsMeanLinearYMax')} for k in ('1.0','1.1')},indent=2))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);a=p.parse_args();audit(a.out)
