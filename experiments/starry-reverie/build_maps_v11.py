"""Author independent v1.1 direction / semantic / halo / composition maps
from user-approved original static concept D. No new art generated here.
Reproducibility: Pillow, NumPy, SciPy; no GPU or external API.
The v6 source and its authored maps/authoring script remain intact.
"""
from pathlib import Path
import argparse,hashlib,json
import numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import gaussian_filter,distance_transform_edt
from scipy.interpolate import PchipInterpolator

ROOT=Path(__file__).resolve().parents[2]
SRC=ROOT/'design/template-concepts/v11/05-starry-reverie-lake-D.png'
DEST=ROOT/'src/assets/scenes/starry-reverie'
EXPECTED='0472022c8c2e91e7564dc92afd38e3404e4f671cdb94fbce2b603fc0e0b997e1'
assert hashlib.sha256(SRC.read_bytes()).hexdigest()==EXPECTED
source=Image.open(SRC).convert('RGB')
assert source.size==(1672,941),source.size
W,H=source.size;DW,DH=836,471
scale=W/DW
img=np.array(source.resize((DW,DH),Image.Resampling.LANCZOS),dtype=np.float32)/255
X,Y=np.meshgrid(np.linspace(0,W-1,DW),np.linspace(0,H-1,DH))

# Pixel-space trace of D's actual distant mountain silhouette. These points
# are the matte joining edge, distinct from the conservative no-motion buffer.
# The central spire protrudes over this ridge and has its own silhouette matte.
RIDGE=[
(0,575),(100,565),(200,562),(280,563),(300,558),(325,554),
(350,546),(375,543),(400,539),(425,533),(450,525),(475,518),
(500,513),(525,511),(550,512),(575,517),(600,524),(625,533),
(650,541),(675,548),(700,555),(725,562),(750,569),(775,573),
(800,573),(825,571),(850,565),(870,567),(890,567),(910,567),
(925,567),(950,567),(975,559),(1000,552),(1025,544),(1050,535),
(1075,529),(1100,526),(1125,527),(1150,533),(1175,537),(1200,543),
(1225,547),(1250,548),(1275,546),(1300,537),(1325,530),(1350,519),
(1375,512),(1400,505),(1425,496),(1450,489),(1475,481),(1500,477),
(1525,475),(1550,477),(1575,480),(1600,483),(1625,491),(1650,499),(1671,505)]
ridge=np.tile(PchipInterpolator(*zip(*RIDGE))(X[0]),(DH,1))

def poly(points):
    im=Image.new('L',(DW,DH));d=ImageDraw.Draw(im)
    d.polygon([(round(x*(DW-1)/(W-1)),round(y*(DH-1)/(H-1))) for x,y in points],fill=255)
    return np.array(im)>127

def smooth(x):
    v=np.clip(x,0,1);return v*v*(3-2*v)
def inward(mask,buffer,feather):
    d=distance_transform_edt(mask)*scale;return smooth((d-buffer)/feather)
def dilated(mask,px):
    return distance_transform_edt(~mask)*scale<=px

# Irregular left cypress: conservative envelope preserves thin painted twigs
# and the whole trunk. Lower-rock outline follows actual shore; water below
# it remains movable. The original scene had a different pair of trees; its
# polygons must never be reused on D.
CYPRESS=[(166,11),(177,11),(187,34),(190,55),(183,82),(178,108),(177,129),
(181,148),(191,139),(200,140),(206,157),(204,180),(201,205),(208,229),
(220,248),(225,277),(215,304),(212,322),(243,322),(253,338),
(255,363),(246,387),(260,396),(271,396),(280,420),(279,443),(286,462),
(288,494),(285,520),(276,545),(278,561),(289,564),(303,581),(303,610),
(313,633),(312,660),(309,700),(316,721),(334,733),(366,745),(398,752),
(411,765),(0,781),(0,441),(19,437),(31,411),(36,430),(34,461),(44,470),
(54,446),(59,400),(70,375),(74,350),(84,347),(88,317),(91,288),(96,266),
(99,246),(109,246),(116,269),(117,299),(123,321),(120,269),(118,234),
(124,207),(128,188),(118,169),(118,140),(124,111),(130,84),(143,64),(155,37)]
cypress=poly(CYPRESS)
SPIRE=[(879,493),(881,503),(882,514),(885,533),(889,548),(892,558),(895,553),
       (897,553),(898,567),(903,571),(857,572),(861,565),(863,555),(866,553),
       (869,560),(873,545),(877,520)]
spire=poly(SPIRE)
# Each of the three actual painted boats. Extra few pixels outside the hulls
# are deliberate; our displacement envelope may never transport a mast/sail
# or cabin into the surrounding moving water. Reflected gold below is distinct.
BOAT_LEFT=[(455,590),(465,590),(474,625),(490,660),(502,689),(509,703),
           (502,716),(487,722),(432,723),(416,712),(408,701),(421,684),(441,635)]
BOAT_FAR=[(1144,631),(1151,631),(1160,650),(1181,684),(1178,704),
          (1118,706),(1119,685),(1133,659)]
BOAT_NEAR=[(1458,545),(1472,544),(1510,522),(1521,522),(1539,611),
           (1563,698),(1598,759),(1601,779),(1595,801),(1584,820),
           (1562,828),(1400,833),(1358,819),(1326,781),(1324,766)]
boats=[poly(BOAT_LEFT),poly(BOAT_FAR),poly(BOAT_NEAR)]
all_boats=boats[0]|boats[1]|boats[2]

sky=(Y<ridge-6)&~(cypress|dilated(spire,4)|all_boats)
WATER=[(0,775),(126,770),(205,770),(296,773),(410,765),(405,754),
       (369,744),(338,732),(316,711),(312,685),(400,680),(580,680),
       (830,678),(1080,678),(1280,679),(1510,678),(1671,679),
       (1671,941),(0,941)]
water=poly(WATER)&~(cypress|all_boats)
# Preserve the v1.1 shader's proved inward clearance / feather mathematics.
sky_w=inward(sky,12,29);water_w=inward(water,10,22)
edge=np.minimum(np.minimum(X,W-1-X),np.minimum(Y,H-1-Y))
sky_w*=smooth(edge/22);water_w*=smooth(edge/18)
assert not np.any((sky_w>0)&(water_w>0))
for mask in [cypress,spire,*boats]:
    assert np.all(sky_w[mask]==0) and np.all(water_w[mask]==0)

# True painted-stroke tensor of D, not previous v6 geometry. Use two real
# S-ribbon guides through the jeweled currents to resolve a local tangent's
# sign, with natural stroke orientations blended back in. Near stars the
# tangent follows their concentric brushed halos rather than a single global
# horizontal translation. Everything remains deterministic and time-independent.
lum=img@np.array([.24,.60,.16],dtype=np.float32)
gx=gaussian_filter(lum,1.05,order=(0,1));gy=gaussian_filter(lum,1.05,order=(1,0))
a=gaussian_filter(gx*gx,2.6);b=gaussian_filter(gx*gy,2.6);c=gaussian_filter(gy*gy,2.6)
theta=.5*np.arctan2(2*b,a-c)+np.pi/2
tx,ty=np.cos(theta),np.sin(theta)
coherence=np.sqrt((a-c)**2+4*b*b)/(a+c+1e-8)
ribbonX=[0,180,300,375,480,540,630,720,800,900,1000,1100,1220,1360,1500,1671]
# The broad upper S sweeps down near x700 and curls up through x950.
upper=PchipInterpolator(ribbonX,[145,110,39,156,132,150,220,251,228,180,144,153,206,273,290,300])
# The slower lower S arcs beneath the many stars in the lower sky.
lower=PchipInterpolator(ribbonX,[380,370,415,368,331,350,455,492,453,399,347,338,368,415,409,450])
nearU=np.exp(-((Y-upper(X))/145)**2)
nearL=np.exp(-((Y-lower(X))/123)**2)
slope=(nearU*np.clip(upper.derivative()(X),-2.6,2.6)+nearL*np.clip(lower.derivative()(X),-2.6,2.6))/(nearU+nearL+.18)
sx=np.ones_like(X);sy=slope*.88+.12*np.sin(Y/117+X/151)
norm=np.maximum(np.hypot(sx,sy),1e-6);sx/=norm;sy/=norm

# Centres/radii are from visible golden brush rings in D; large crescent
# receives its own outer-ring dynamics and inner-mask protection, not a
# synthetic disk or a copied v6 star. The bright crescent is kept anchored.
STARS=[(69,24,43),(277,75,48),(566,25,43),(676,105,54),(872,89,32),
       (1109,28,52),(1206,123,39),(1451,145,230),(57,205,43),(301,321,49),
       (486,253,48),(472,424,30),(411,482,40),(610,323,30),(713,391,45),
       (874,322,68),(1085,225,57),(1237,447,52),(1012,486,32),
       (1480,389,38),(1627,330,43)]
MOON=(1451,145,158,64) # crescent body pinned <=158px, ring opens to +64px
halo=np.zeros((DH,DW));phase=np.zeros((DH,DW));strongest=np.zeros((DH,DW))
for i,(cx,cy,r) in enumerate(STARS):
    dx,dy=X-cx,Y-cy;d=np.hypot(dx,dy);normalized=d/r
    weight=np.exp(-(normalized/1.12)**4)*smooth(normalized/.26)*.94
    star_x=-dy/np.maximum(d,1);star_y=dx/np.maximum(d,1)
    sx=sx*(1-weight)+star_x*weight;sy=sy*(1-weight)+star_y*weight
    influence=np.exp(-(normalized/.79)**2)*smooth((1.55-normalized)/.45)
    take=influence>strongest
    halo=np.where(take,influence,halo)
    phase=np.where(take,.12+.57*np.minimum(normalized,1)+.23*((i*.618034)%1),phase)
    strongest=np.maximum(strongest,influence)
norm=np.maximum(np.hypot(sx,sy),1e-6);sx/=norm;sy/=norm
sign=np.where(tx*sx+ty*sy<0,-1,1);tx*=sign;ty*=sign
texture_influence=.32+.51*coherence
vx=sx*(1-texture_influence)+tx*texture_influence;vy=sy*(1-texture_influence)+ty*texture_influence
vx=gaussian_filter(vx,.9);vy=gaussian_filter(vy,.9)
norm=np.maximum(np.hypot(vx,vy),1e-6);vx/=norm;vy/=norm
magnitude=.63+.37*np.clip(coherence,0,1)
for cx,cy,r in STARS:
    d=np.hypot(X-cx,Y-cy)/r
    magnitude*=.13+.87*smooth(d/.32)
mx,my,mr,mfeather=MOON
moon_pin=smooth((np.hypot(X-mx,Y-my)-mr)/mfeather)
magnitude*=moon_pin
vx*=magnitude;vy*=magnitude

region=np.rint(127+128*sky_w-127*water_w).astype(np.uint8)
motion=np.stack([np.rint(127.5+127.5*np.clip(vx,-1,1)),np.rint(127.5+127.5*np.clip(vy,-1,1)),region],axis=-1).astype(np.uint8)
# Central spire remains composited with its real village. A narrow matte edge
# only keeps the silhouette, avoiding a hard triangle of unrelated sky.
foreground=np.maximum(smooth((Y-ridge+2)/9),gaussian_filter(spire.astype(float),.48))
light=np.stack([np.rint(255*np.clip(halo*sky_w,0,1)),np.rint(255*phase),np.rint(255*np.clip(foreground,0,1))],axis=-1).astype(np.uint8)
paths=[DEST/'motion-map-v11.png',DEST/'light-composition-map-v11.png']
Image.fromarray(motion).save(paths[0],optimize=True);Image.fromarray(light).save(paths[1],optimize=True)
metadata={
 'source':str(SRC.relative_to(ROOT)),'sourceSize':[W,H],'mapSize':[DW,DH],
 'sourceSHA256':EXPECTED,'concept':'D / 星夜·湖上沉浸',
 'stars':[list(s) for s in STARS],'crescentPin':list(MOON),'productionImageCount':1,
 'maps':{p.name:{'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in paths},
 'skyMotionArea':float(np.mean(sky_w>0)), 'waterMotionArea':float(np.mean(water_w>0)),
 'skyFullWeightArea':float(np.mean(sky_w>=1)), 'waterFullWeightArea':float(np.mean(water_w>=1)),
 'protectedRegionMapB':127,
 'protectedSamples':{'cypress':int(cypress.sum()),'spire':int(spire.sum()),'leftBoat':int(boats[0].sum()),'farBoat':int(boats[1].sum()),'nearBoat':int(boats[2].sum())},
 'method':'Manually traced D skyline/cypress/spire/three-boat/water masks, local true painted structure tensor guided by two S-shaped ribbons, actual halo positions and crescent-body pin. No video frames, external texture or synthetic new sky artwork.',
}
(DEST/'maps-v11.json').write_text(json.dumps(metadata,indent=2,ensure_ascii=False)+'\n')
p=argparse.ArgumentParser();p.add_argument('--diagnostic',type=Path);q=p.parse_args()
if q.diagnostic:
    m=np.stack([np.rint(sky_w*255),np.rint(water_w*255),np.rint(foreground*255)],-1).astype(np.uint8)
    Image.fromarray(m).save(q.diagnostic)
print(json.dumps(metadata,indent=2,ensure_ascii=False))
