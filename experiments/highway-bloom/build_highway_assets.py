"""Reproducible static source assets from project-owned generated v2 concept.
Only distant sky, mountains and terrain are retained. The original road, car
and electrical poles are removed; those references are rendered in runtime 3D.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
ROOT=Path(__file__).resolve().parents[2]
src=Image.open(ROOT/'design/template-concepts/v2/02-afterglow-highway-v2.webp').convert('RGB')
im=np.asarray(src).astype(np.float32)
h,w=im.shape[:2]
assert (w,h)==(1672,941), (w,h)
yy,xx=np.mgrid[0:h,0:w]
plate=im.copy()
# Individual poles and original car, manually bounded from authored reference.
# Local row-aligned replacement keeps mountain slope / atmospheric palette.
for x0,y0,x1,y1,shift in [
 (336,494,394,652,80),(578,541,614,633,49),(691,562,709,613,25),
 (210,616,228,680,23),(850,583,877,610,32)]:
 mask=np.zeros((h,w),np.float32);mask[y0:y1,x0:x1]=1
 mask=gaussian_filter(mask,2.5)[...,None]
 sample=plate[:,np.clip(np.arange(w)-shift,0,w-1)]
 plate=plate*(1-mask)+sample*mask
# Inpaint original road with mirrored edge terrain samples, using precisely
# row-aligned border at horizon and robust grass band below. No road markings,
# painted vehicle or obtrusive static road furniture are present in output.
center=w/2
for y in range(587,h):
    edge=max(3,6.75*(y-588)+24)
    # Make guard terrain behind our dynamic road; at bottom it is fully masked.
    sy=y if y<=682 else 620+abs((y-682)%124-62)
    # Road-free edge sample for these rows (only 0..200 and 1472..1671).
    a=min(215,max(60,int(center-edge-34)))
    if y>682: a=145
    xu=np.abs((xx[y].astype(float)+19)%(2*a)-a)
    l=plate[sy,np.clip(xu.astype(int),0,w-1)]
    r=plate[sy,w-1-np.clip(xu.astype(int),0,w-1)]
    blend=np.clip((xx[y]-center+200)/400,0,1)[...,None]
    fill=(l*(1-blend)+r*blend)*max(.37,1-(y-685)/330) if y>685 else l*(1-blend)+r*blend
    fade=np.clip((edge+22-np.abs(xx[y]-center))/22,0,1)[...,None]
    plate[y]=plate[y]*(1-fade)+fill*fade
out=ROOT/'src/assets/scenes/afterglow-highway'
out.mkdir(parents=True,exist_ok=True)
# Separate the two principal authored cirrus bands from the sky. The sky
# underneath is reconstructed from the neighboring clear air. At zero drift
# compositing the straight-alpha linear cloud layer exactly restores original.
to_linear=lambda v: np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4)
to_srgb=lambda v: np.where(v<=.0031308,12.92*v,1.055*np.maximum(v,0)**(1/2.4)-.055)
lin=to_linear(np.clip(plate/255,0,1))
cloud=np.zeros((340,w,4),np.float32)
for y0,y1 in [(120,221),(244,297),(298,329)]:
    top=gaussian_filter(np.mean(lin[y0-7:y0-2],axis=0),(19,0))
    bottom=gaussian_filter(np.mean(lin[y1+2:y1+7],axis=0),(19,0))
    for y in range(y0,y1):
        frac=(y-y0)/(y1-y0)
        sky=top*(1-frac)+bottom*frac
        orig=lin[y].copy()
        # Gentle smooth support only where actual cloud detail differs from air.
        diff=np.max(np.abs(orig-sky),axis=1)
        support=np.clip((diff-.0035)/.022,0,1)*min(1,(y-y0)/8,(y1-y)/8)
        bg=orig+(sky-orig)*support[:,None]
        min_a=np.maximum(np.max((bg-orig)/np.maximum(bg,.001),axis=1),np.max((orig-bg)/np.maximum(1-bg,.001),axis=1))
        a=np.clip(min_a*1.42,0,1)
        fg=np.clip((orig-bg*(1-a[:,None]))/np.maximum(a[:,None],1e-6),0,1)
        lin[y]=bg
        cloud[y,:,:3]=to_srgb(fg)
        cloud[y,:,3]=a
plate=np.clip(to_srgb(lin)*255,0,255)
Image.fromarray(np.uint8(np.clip(cloud*255,0,255)),'RGBA').save(out/'cirrus.webp',lossless=True,method=6)
Image.fromarray(np.uint8(np.clip(plate,0,255))).save(out/'valley.webp',quality=95,method=6)
# Material data map in world-space: unproject a real aggregate patch from
# our own artwork into a square ground tile, then remove its baked illumination.
# RGB are diffuse rough aggregate, specular facet mask and pits, respectively.
from scipy.ndimage import map_coordinates
rng=np.random.default_rng(832100)
n=768
Y,X=np.mgrid[0:n,0:n]
# 1.05m square world patch entirely left of the original center stripe.
# Source is sampled through the same fixed camera as the eventual road mesh.
world_x=-1.31+X/(n-1)*1.05
world_z=2.67+Y/(n-1)*1.05
img_x=w*.5+world_x*1.12/world_z*h
img_y=h*(1-(.366-.78*1.12/world_z))
red=map_coordinates(im[:,:,0], [img_y,img_x],order=1)
green=map_coordinates(im[:,:,1], [img_y,img_x],order=1)
lum=.56*red+.44*green
res=lum-gaussian_filter(lum,17)
res/=max(res.std(),1e-6)
# Smooth seam neutralization; add genuinely periodic scales of stone noise.
edge=np.minimum(np.minimum(X,n-1-X),np.minimum(Y,n-1-Y))
mix=np.clip(edge/36,0,1)
medium=gaussian_filter(rng.normal(0,1,(n,n)),1.1,mode='wrap')
coarse=gaussian_filter(rng.normal(0,1,(n,n)),4.2,mode='wrap')
large=gaussian_filter(rng.normal(0,1,(n,n)),16,mode='wrap')
for arr in (medium,coarse,large):arr/=max(1e-8,arr.std())
res=res*mix+.30*medium+.14*coarse
diffuse=np.clip(.48+.17*res+.045*large,0.05,.95)
# Strong rare positive facets, simulating little glints on wet asphalt.
spec=np.clip((res-.10)/2.5+.22,0,1)
spec=spec**1.24
pits=np.clip(.50+.14*coarse+.10*medium,0,1)
Image.fromarray(np.uint8(np.stack([diffuse,spec,pits],axis=-1)*255)).save(out/'asphalt.webp',quality=95,method=6)
print('built',[(p.name,p.stat().st_size) for p in out.glob('*.webp')])
