"""Build deterministic data textures from the approved, unmodified original art.
Requires Pillow, NumPy, SciPy only for asset authoring, not app runtime.
Source coordinates below are hand-authored alongside the image; no video or external imagery.
"""
from pathlib import Path
import hashlib,json
import numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import gaussian_filter,distance_transform_edt
from scipy.interpolate import PchipInterpolator

ROOT=Path(__file__).resolve().parents[2]
SRC=ROOT/'design/template-concepts/v6/05-starry-reverie-coast-B.webp'
DEST=ROOT/'src/assets/scenes/starry-reverie'
DEST.mkdir(parents=True,exist_ok=True)
source=Image.open(SRC).convert('RGB')
assert source.size==(1672,941),source.size
W,H=source.size
DW,DH=836,471
img=np.array(source.resize((DW,DH),Image.Resampling.LANCZOS),dtype=np.float32)/255
X,Y=np.meshgrid(np.linspace(0,W-1,DW),np.linspace(0,H-1,DH))
scale=W/DW

# The selected image's mountain skyline (x>=540 used by narrow composition).
# Original image coordinates, upper edge of the stable foreground.
RIDGE=[
(0,545),(40,538),(90,540),(140,540),(190,530),(240,530),(280,547),(320,555),
(375,559),(420,555),(465,554),(500,550),(535,549),(550,553),(575,551),(600,554),
(625,559),(650,565),(675,569),(700,582),(725,592),(750,598),(775,596),(800,597),
(825,593),(850,587),(870,582),(890,584),(915,591),(940,596),(965,603),(990,604),
(1015,605),(1040,602),(1065,599),(1085,601),(1105,602),(1130,606),(1155,612),
(1180,617),(1200,620),(1225,625),(1250,629),(1275,635),(1300,640),(1325,644),
(1350,645),(1375,648),(1400,649),(1425,650),(1450,652),(1475,651),(1500,651),
(1525,652),(1550,651),(1575,652),(1600,652),(1625,652),(1650,651),(1671,652)]
ridge=PchipInterpolator(*zip(*RIDGE))(X[0])
ridge_y=np.tile(ridge,(DH,1))

def poly(points):
    im=Image.new('L',(DW,DH))
    d=ImageDraw.Draw(im)
    d.polygon([(round(x*(DW-1)/(W-1)),round(y*(DH-1)/(H-1))) for x,y in points],fill=255)
    return np.array(im)>127

def smooth(x):
    v=np.clip(x,0,1)
    return v*v*(3-2*v)

def inward(mask,buffer,feather):
    d=distance_transform_edt(mask)*scale
    return smooth((d-buffer)/feather)

# Keep land, irregular dark foreground trees, houses and all boat hulls, masts
# exactly stationary. Deliberately generous protect polygons around trees
# avoid fine branches liquefying; only inside sky/water masks moves.
sky=Y < ridge_y-6
tree_a=poly([(0,556),(30,488),(51,427),(83,390),(121,365),(156,353),(190,339),
    (239,326),(289,325),(339,334),(396,360),(397,394),(350,427),(295,450),
    (234,461),(177,484),(138,517),(104,559),(78,606),(0,614)])
tree_b=poly([(262,741),(274,667),(298,581),(323,522),(344,481),(379,450),
    (418,430),(464,431),(498,441),(535,441),(563,457),(542,489),(506,507),
    (465,527),(410,545),(376,578),(349,638),(320,702),(305,753)])
sky &= ~(tree_a|tree_b)
# Water includes reflections; stays away from shore, rocks and 3 moored boats.
water=poly([(1010,668),(1270,655),(1671,655),(1671,941),(1205,941),
    (1111,905),(1033,889),(970,862),(906,836),(844,814),(786,793),
    (731,768),(709,744),(726,718),(770,703),(852,698),(918,700),
    (974,688)])
boats=poly([(729,705),(742,688),(765,680),(783,695),(796,721),(796,749),(728,748)]) | poly([
    (787,739),(802,696),(824,680),(847,678),(864,702),(887,750),(879,778),(789,776)]) | poly([
    (936,735),(953,687),(973,670),(994,669),(1007,692),(1030,733),(1031,765),(938,768)])
water &= ~boats
sky_w=inward(sky,12,29)
water_w=inward(water,10,22)
# Feather motion down at real image boundaries; no clamp-smears at corners.
edge=np.minimum(np.minimum(X,W-1-X),np.minimum(Y,H-1-Y))
sky_w*=smooth(edge/22)
water_w*=smooth(edge/18)
assert not np.any((sky_w>0)&(water_w>0))

# Local painterly direction from a smoothed structure tensor of actual source
# paint strokes (eigenvector tangent to RGB luminance gradients). Sign ambiguity
# is resolved against manually authored curving stream directions and star vortices.
lum=img@np.array([.24,.60,.16],dtype=np.float32)
gx=gaussian_filter(lum,1.05,order=(0,1))
gy=gaussian_filter(lum,1.05,order=(1,0))
a=gaussian_filter(gx*gx,2.6); b=gaussian_filter(gx*gy,2.6); c=gaussian_filter(gy*gy,2.6)
theta=.5*np.arctan2(2*b,a-c)+np.pi/2
tx,ty=np.cos(theta),np.sin(theta)
coherence=np.sqrt((a-c)**2+4*b*b)/(a+c+1e-8)
# Arc of the original turquoise ribbon, in source pixel coordinates.
curve=PchipInterpolator([0,200,400,600,800,1000,1200,1400,1671],
                         [485,340,375,423,347,190,128,203,330])
slope=np.clip(curve.derivative()(X),-2.2,2.2)
# Lower sky has longer windy strokes and upper patches more horizontal strokes.
sx=np.ones_like(X)
sy=slope*.65 + .21*np.sin(Y/117+X/151)
norm=np.sqrt(sx*sx+sy*sy)
sx/=norm; sy/=norm

# Star centre and actual radial light extent, NOT synthetic disks or new stars.
# IDs ordered for deterministic local phase; the large gold star is index 6.
STARS=[(296,103,80),(151,265,48),(487,200,56),(608,279,51),
       (807,65,62),(1164,32,46),(1531,101,170),(1155,293,72),
       (1317,389,57),(1599,389,46),(959,463,47)]
halo=np.zeros((DH,DW)); phase=np.zeros((DH,DW)); strongest=np.zeros((DH,DW))
for i,(cx,cy,r) in enumerate(STARS):
    dx,dy=X-cx,Y-cy
    d=np.hypot(dx,dy); normalized=d/r
    # Star-vortex tangent follows the original visible rings.
    weight=np.exp(-(normalized/1.12)**4)*smooth(normalized/.26)*.94
    star_x=-dy/np.maximum(d,1);star_y=dx/np.maximum(d,1)
    sx=sx*(1-weight)+star_x*weight;sy=sy*(1-weight)+star_y*weight
    # A halo envelope independently breathes within existing star pigment.
    influence=np.exp(-(normalized/.79)**2)*smooth((1.55-normalized)/.45)
    take=influence>strongest
    halo=np.where(take,influence,halo)
    phase=np.where(take, .12+.57*np.minimum(normalized,1)+.23*((i*.618034)%1),phase)
    strongest=np.maximum(strongest,influence)

norm=np.maximum(np.hypot(sx,sy),1e-6);sx/=norm;sy/=norm
sign=np.where(tx*sx+ty*sy<0,-1,1)
tx*=sign;ty*=sign
texture_influence=.32+.51*coherence
vx=sx*(1-texture_influence)+tx*texture_influence
vy=sy*(1-texture_influence)+ty*texture_influence
# Smooth only the data vectors so adjacent marks share coherent movement.
vx=gaussian_filter(vx,.9);vy=gaussian_filter(vy,.9)
norm=np.maximum(np.hypot(vx,vy),1e-6)
vx/=norm;vy/=norm
magnitude=.63+.37*np.clip(coherence,0,1)
# Protect actual bright star nuclei against translation, while local rings still move.
for cx,cy,r in STARS:
    d=np.hypot(X-cx,Y-cy)/r
    magnitude*=.13+.87*smooth(d/.32)
vx*=magnitude;vy*=magnitude
# Sky/water motion map has signed vector RG, +sky / -water mask B (127 ground).
region=np.rint(127+128*sky_w-127*water_w).astype(np.uint8)
motion=np.stack([np.rint(127.5+127.5*np.clip(vx,-1,1)),np.rint(127.5+127.5*np.clip(vy,-1,1)),region],axis=-1).astype(np.uint8)
Image.fromarray(motion).save(DEST/'motion-map.png',optimize=True)

# Narrow canvases compose a new sky view and a different harbour/landscape
# view, joined at the actual mountain silhouette. The foreground opacity is
# smooth only across a hand-traced ridge; the source artwork is never altered.
# All narrow ground views avoid x<540 and its two fine-edged trees.
foreground=smooth((Y-ridge_y+2)/9)
light=np.stack([np.rint(255*np.clip(halo*sky_w,0,1)),np.rint(255*phase),np.rint(255*foreground)],axis=-1).astype(np.uint8)
Image.fromarray(light).save(DEST/'light-composition-map.png',optimize=True)

# Authoring diagnostics (not production art): masks prove distinct regions.
mask_vis=np.stack([np.rint(255*sky_w),np.rint(255*water_w),np.rint(255*foreground)],axis=-1).astype(np.uint8)
Image.fromarray(mask_vis).save(Path(__file__).parent/'region-diagnostic.png')
meta={
 'source':str(SRC.relative_to(ROOT)),'sourceSize':[W,H],'mapSize':[DW,DH],
 'sourceSHA256':hashlib.sha256(SRC.read_bytes()).hexdigest(),
 'stars':[list(s) for s in STARS],'productionImageCount':1,
 'maps':{p.name:{'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in [
    DEST/'motion-map.png',DEST/'light-composition-map.png']},
 'skyMotionArea':float(np.mean(sky_w>0)), 'waterMotionArea':float(np.mean(water_w>0)),
 'method':'Analytic hand-authored original skyline masks, local stroke orientation structure tensor and star-centre radial phase field. No video frames or new artwork.'
}
(DEST/'maps.json').write_text(json.dumps(meta,indent=2)+'\n')
print(json.dumps(meta,indent=2))
