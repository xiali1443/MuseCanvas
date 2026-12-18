"""Original microtexture from generated concept, plus authored petal vein data.
The full concept is never sampled by the renderer; this is a material map.
RGB map channels: near-neutral albedo modulation, lateral tangent derivative,
radial derivative; texture is sampled as linear data, not a finished image.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
ROOT=Path(__file__).resolve().parents[2]
im=np.asarray(Image.open(ROOT/'design/template-concepts/03-bloom-within.webp').convert('RGB')).astype(np.float32)/255
# Fiber-only patch (no silhouette / petal edge), rotate so venation follows V.
source=im[602:670,343:505].mean(axis=2)
source=source-gaussian_filter(source,2.8)
source=np.asarray(Image.fromarray(np.float32(source)).rotate(90,expand=True,resample=Image.Resampling.BICUBIC))
H,W=768,768
Y,X=np.mgrid[0:H,0:W]
u=1-Y/(H-1) # texture V base -> lip
v=X/(W-1)*2-1
rng=np.random.default_rng(47731)
warp=gaussian_filter(rng.normal(0,1,(H,W)),17);warp/=max(warp.std(),1e-6)
broad=gaussian_filter(rng.normal(0,1,(H,W)),35);broad/=max(broad.std(),1e-6)
fine=gaussian_filter(rng.normal(0,1,(H,W)),(2.2,.65));fine/=max(fine.std(),1e-6)
# Main fans with slight branched variations; smooth in radial direction.
path=v*44+1.05*warp+2.4*np.sin(u*5+v*7)+.9*np.sin(v*21-u*8)
vein=np.exp(-((np.sin(np.pi*path))/.30)**2)
secondary=np.exp(-((np.sin(np.pi*(v*97+warp*.92+np.sin(v*18+u*7))))/.39)**2)
path2=v*21+warp*.43+.13*np.sin(v*26+u*8)
thick=np.exp(-((np.sin(np.pi*path2))/.16)**2)
# Actual authored illustration microtexture, sampled as neutral detail.
ph,pw=source.shape
sy=np.abs((Y*.47)%(2*(ph-1))-(ph-1))
sx=np.abs((X*.36+10*np.sin(Y/86))%(2*(pw-1))-(pw-1))
real=map_coordinates(source,[sy,sx],order=1)
height=.16*vein+.08*secondary+.12*thick+.06*fine+.09*broad+1.6*real
# Thin irregular veins, mild variation, no baked lighting.
brightness=np.clip(.49+.095*(vein-.3)+.045*secondary+.026*fine+.03*broad+real*.8,.17,.85)
dy,dx=np.gradient(height)
R=brightness;G=np.clip(.5+dx*.68,.01,.99);B=np.clip(.5-dy*.68,.01,.99)
out=ROOT/'src/assets/scenes/bloom-within'
out.mkdir(parents=True,exist_ok=True)
Image.fromarray(np.uint8(np.stack([R,G,B],axis=-1)*255)).save(out/'petal-fibers.webp',lossless=True,method=6)
print('built', (out/'petal-fibers.webp').stat().st_size)
