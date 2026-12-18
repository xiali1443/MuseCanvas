"""Regenerate the original texture-only assets for Vinyl Memories (no photographs)."""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates
from PIL import Image, ImageDraw, ImageFont
OUT=Path(__file__).resolve().parents[2]/'assets/scenes/vinyl-memories'
OUT.mkdir(parents=True, exist_ok=True)
rng=np.random.default_rng(20261219)
def noise(w,h,gx,gy):
    sample=rng.normal(0,1,(gy,gx))
    xx,yy=np.meshgrid(np.arange(w)*gx/w,np.arange(h)*gy/h)
    return map_coordinates(sample,[yy,xx],order=3,mode='grid-wrap')
def rgb(data): return Image.fromarray(np.clip(data,0,255).astype('uint8'),'RGB')
# Quiet straight-grained walnut (mathematical wood fibres, not photographs).
# Irregular ring spacing, mostly long direction along x; subtle domain warp,
# isolated dark pores and extremely broad, low-contrast finish changes.
w,h=2560,1280
x,y=np.meshgrid(np.arange(w)/w,np.arange(h)/h)
bend=.0021*noise(w,h,5,11)+.00065*noise(w,h,15,27)+.0013*np.sin(x*2*np.pi+y*9)
bend+=.010*np.exp(-((x-.39)/.16)**2-((y-.64)/.055)**2)*np.tanh((y-.64)*75)
bend+=.006*np.exp(-((x-.84)/.18)**2-((y-.25)/.05)**2)*np.tanh((y-.25)*85)
p=y+bend
ringbase=p*103+noise(w,h,3,29)*.27+noise(w,h,10,86)*.065
ring=(.5+.5*np.sin(2*np.pi*ringbase))
latewood=np.power(ring,7.0)
fine=(.5+.5*np.sin(2*np.pi*(p*233+noise(w,h,9,75)*.30)))
broad=noise(w,h,5,21)*.40+noise(w,h,12,55)*.26
fibres=noise(w,h,17,300)*.47+noise(w,h,62,650)*.22
# Dark, sparse elongated vessel cuts mixed into tightly spaced grain.
pores=np.clip(-noise(w,h,128,600)-1.15,0,2)
local=noise(w,h,4,8)*.10+noise(w,h,14,35)*.075
v=.095*broad+.048*fibres-.065*latewood+.017*fine-.038*pores+local*.23
plank=np.array([88,44,22.])+v[...,None]*np.array([142,100,62])+rng.normal(0,1.1,(h,w,1))
rgb(plank).save(OUT/'walnut.webp',quality=92,method=6)
rng=np.random.default_rng(20261220)
# Brushed microabrasion texture: broadband fine elongated fibers, not scratches on a photograph.
w=h=512
v=np.clip(138+30*noise(w,h,25,460)+13*noise(w,h,160,400)+11*noise(w,h,7,22),45,214)
rgb(np.repeat(v[...,None],3,axis=-1)).save(OUT/'brush.webp',quality=87)
FONTS=Path('/usr/share/fonts/truetype/dejavu')
def font(size,bold=False,serif=False):
    return ImageFont.truetype(str(FONTS/('DejaVuSerif.ttf' if serif else ('DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf'))),size)
def paper(im,amount):
    a=np.asarray(im,dtype=np.float32)
    H,W=a.shape[:2]
    tiny=rng.normal(0,amount,(H,W,1))
    tiny+=noise(W,H,35,35)[...,None]*amount*.45
    return rgb(a+tiny)
S=1024
cover=Image.new('RGB',(S,S),'#d4b18a')
d=ImageDraw.Draw(cover)
d.ellipse((285,130,1245,1090),fill='#963d24')
d.ellipse((-270,405,590,1265),fill='#bc653c')
d.ellipse((370,329,1155,1114),fill='#dfb481')
d.ellipse((391,350,1133,1092),outline='#e6c49b',width=2)
d.arc((-270,405,590,1265),202,335,fill='#edc69a',width=2)
d.rectangle((0,0,S-1,S-1),outline='#9d795a',width=5)
d.rectangle((15,15,S-16,S-16),outline='#c3a07c',width=2)
d.text((65,67),'M U S E',font=font(35,True),fill='#472b22')
d.line((68,125,290,125),fill='#734e39',width=2)
d.text((64,142),'Vinyl Memories',font=font(44,serif=True),fill='#563428')
d.text((68,204),'VOL. 06   •   SIDE A / B',font=font(16),fill='#5a3b2a')
d.text((68,955),'ORIGINAL RECORDING SERIES',font=font(17),fill='#f4dfbe')
paper(cover,2.7).save(OUT/'default-sleeve.webp',quality=94,method=6)
S=768
label=Image.new('RGB',(S,S),'#b85e39')
d=ImageDraw.Draw(label)
d.ellipse((25,25,S-25,S-25),outline='#d99164',width=2)
d.arc((36,36,S-36,S-36),210,330,fill='#efba88',width=4)
d.ellipse((57,57,S-57,S-57),outline='#72361f',width=1)
d.text((S/2,180),'M U S E',font=font(45,True),fill='#f4cc9b',anchor='mm')
d.text((S/2,232),'Memory Series',font=font(29,serif=True),fill='#ecc19b',anchor='mm')
d.line((225,265,543,265),fill='#673722',width=2)
d.text((107,390),'A',font=font(50,True),fill='#e4b07e',anchor='mm')
d.text((654,390),'06',font=font(30),fill='#6c3524',anchor='mm')
d.text((S/2,505),'SIDE A   •   STEREO',font=font(22),fill='#edbc88',anchor='mm')
d.text((S/2,560),'VINYL MEMORIES',font=font(19,True),fill='#6e3924',anchor='mm')
d.arc((67,67,S-67,S-67),24,125,fill='#d99164',width=3)
paper(label,3.0).save(OUT/'default-label.webp',quality=95,method=6)
