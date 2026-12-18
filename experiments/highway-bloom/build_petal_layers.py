"""Manually traced original concept into independent transparent petal surfaces.
The visible masks are exclusive (no finished flower image hidden beneath).
Pixels covered by a later petal are extended *only under that petal*, using
nearest same-surface color and smooth falloff for gentle opening deformation.
All coordinates are hand traced in the 1672x941 original artwork.
"""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFilter
import numpy as np,json
from scipy.ndimage import distance_transform_edt,gaussian_filter
ROOT=Path(__file__).resolve().parents[2]
src=Image.open(ROOT/'design/template-concepts/03-bloom-within.webp').convert('RGB')
a=np.asarray(src)
W,H=src.size
assert (W,H)==(1672,941)
outer=[
 (844,0),(1426,0),(1461,22),(1491,39),(1514,57),(1539,76),(1558,104),
 (1568,126),(1573,160),(1571,189),(1568,220),(1558,247),(1546,273),
 (1581,286),(1610,304),(1641,334),(1671,373),(1671,797),(1651,823),
 (1624,847),(1588,867),(1551,879),(1502,887),(1462,890),(1420,883),
 (1406,915),(1386,941),(482,941),(472,923),(434,923),(407,915),(380,902),
 (353,883),(331,880),(311,866),(291,841),(281,814),(276,783),(264,767),
 (240,746),(230,723),(232,699),(246,663),(252,645),(239,643),(233,633),
 (220,615),(208,605),(199,583),(196,561),(198,540),(206,518),(219,497),
 (236,478),(251,461),(274,436),(292,421),(319,412),(344,410),(367,399),
 (397,391),(401,378),(398,348),(400,326),(397,310),(407,287),
 (426,264),(441,254),(461,242),(473,219),(478,205),(486,193),(484,174),
 (492,158),(514,144),(539,132),(567,126),(594,125),(619,129),(648,130),
 (658,109),(672,87),(697,62),(723,42),(742,31),(766,19),(792,10),(815,9),
]
# Back-to-front visible petal boundaries. The base is a rear whorl mask, not a
# full picture: after priorities it contains only otherwise-visible rear pixels.
# Each entry: semantic name, anchored root in source px, ring depth, outline.
layers=[
 ('rear-shadow-whorl',(897,560),0,outer),
 ('rear-top-right',(1030,451),0,[(1086,0),(1426,0),(1462,23),(1515,57),(1558,105),(1572,164),(1567,222),(1546,274),(1493,359),(1413,406),(1271,412),(1142,273),(1099,129)]),
 ('rear-far-right',(1170,590),0,[(1548,272),(1592,294),(1635,333),(1671,372),(1671,799),(1613,853),(1554,880),(1498,889),(1420,882),(1338,830),(1308,653),(1381,472),(1462,348)]),
 ('rear-bottom-cup',(942,657),0,[(476,798),(568,763),(655,784),(759,802),(879,758),(1004,662),(1161,672),(1280,704),(1394,688),(1430,778),(1429,851),(1406,916),(1385,940),(482,940),(473,907),(477,856)]),
 ('rear-tall-blush',(952,483),1,[(644,130),(659,110),(686,80),(718,49),(750,26),(785,12),(818,8),(845,0),(1086,0),(1109,28),(1128,61),(1162,111),(1194,147),(1110,235),(1034,376),(846,474),(670,301)]),
 ('ivory-left-upper',(885,508),1,[(398,310),(408,288),(427,264),(445,251),(462,242),(474,218),(478,205),(486,193),(485,173),(494,157),(516,143),(539,131),(568,126),(596,125),(621,129),(650,127),(654,164),(644,205),(646,249),(625,284),(610,341),(629,409),(704,463),(716,526),(612,578),(533,569),(487,546),(453,507),(424,464),(405,411),(399,369)]),
 ('velvet-left-lower',(902,615),1,[(237,644),(238,619),(251,581),(271,547),(299,520),(332,496),(366,482),(401,468),(435,461),(467,503),(512,540),(570,564),(624,575),(659,594),(646,672),(657,747),(616,794),(568,806),(500,804),(454,791),(411,772),(376,762),(339,729),(309,698),(302,659),(292,643),(281,636),(267,641),(252,644)]),
 ('wide-right-lower',(1109,558),1,[(1290,352),(1361,349),(1414,355),(1477,377),(1523,405),(1564,437),(1587,466),(1599,489),(1608,512),(1603,521),(1588,518),(1565,526),(1542,542),(1533,558),(1536,579),(1554,596),(1559,622),(1549,643),(1531,654),(1502,665),(1464,667),(1399,669),(1370,675),(1340,691),(1310,714),(1285,725),(1254,722),(1194,726),(1141,742),(1073,749),(1020,737),(987,718),(968,668),(1051,602),(1153,479)]),
 ('upright-silk-right',(1120,529),2,[(1160,111),(1191,98),(1220,85),(1232,62),(1251,42),(1281,20),(1308,11),(1350,7),(1376,13),(1409,27),(1408,57),(1421,84),(1439,110),(1446,134),(1448,165),(1455,197),(1461,219),(1454,241),(1440,250),(1432,272),(1432,291),(1426,307),(1413,329),(1394,348),(1370,375),(1341,399),(1308,425),(1260,453),(1210,451),(1190,420),(1216,329),(1232,253),(1230,203),(1204,151)]),
 ('soft-inner-left',(874,539),2,[(508,374),(519,351),(531,328),(545,310),(570,293),(595,276),(626,265),(659,258),(681,239),(710,234),(739,247),(755,278),(768,322),(780,358),(824,424),(859,480),(841,535),(797,558),(746,563),(685,545),(631,516),(580,478),(547,447),(535,422),(522,394)]),
 ('fold-inner-left',(883,510),3,[(651,350),(650,321),(659,293),(676,268),(703,247),(738,230),(761,237),(784,269),(798,303),(810,372),(834,412),(865,453),(892,501),(862,528),(809,506),(758,472),(713,439),(682,410),(662,380)]),
 ('upper-center-porcelain',(930,495),3,[(784,180),(819,166),(855,171),(885,153),(912,106),(940,70),(964,55),(986,50),(1011,57),(1038,60),(1077,68),(1103,80),(1129,103),(1152,123),(1165,151),(1152,181),(1100,256),(1062,336),(1056,420),(1014,479),(968,524),(902,524),(840,489),(785,447),(744,399),(724,351),(725,310),(739,262),(759,215)]),
 ('warm-center-left',(912,499),4,[(733,303),(747,258),(760,217),(781,189),(807,172),(836,166),(857,171),(870,185),(851,223),(837,266),(824,317),(815,362),(823,399),(853,449),(892,491),(935,515),(909,542),(868,527),(832,507),(793,474),(761,439),(738,404),(726,366)]),
 ('inner-high-pink',(1044,509),4,[(948,307),(959,268),(982,225),(1012,196),(1045,175),(1083,155),(1124,143),(1163,138),(1198,145),(1227,157),(1247,178),(1262,203),(1266,236),(1258,269),(1240,313),(1199,354),(1143,390),(1112,429),(1089,493),(1047,528),(997,506),(967,457),(951,399)]),
 ('upright-right-peach',(1034,563),5,[(1044,442),(1059,403),(1081,368),(1101,330),(1127,304),(1154,284),(1185,269),(1217,252),(1249,246),(1275,248),(1302,258),(1328,276),(1345,297),(1358,310),(1350,333),(1337,359),(1328,390),(1311,411),(1284,429),(1263,452),(1248,473),(1227,494),(1204,513),(1185,529),(1142,550),(1111,568),(1078,578),(1040,569)]),
 # Golden heart has own mesh deformation; trace the visible cluster. Render
 # behind all foreground cups so its root always stays naturally occluded.
 ('gold-stamens',(955,516),6,[(782,398),(780,383),(786,374),(804,378),(817,360),(817,343),(828,333),(841,338),(846,322),(861,318),(870,301),(881,294),(891,308),(902,315),(915,300),(917,280),(927,272),(939,278),(942,296),(954,300),(961,317),(970,298),(979,290),(991,296),(997,283),(1009,279),(1018,300),(1026,314),(1036,298),(1046,296),(1056,313),(1060,334),(1049,353),(1038,368),(1039,398),(1044,426),(1048,449),(1033,489),(1008,514),(954,528),(900,513),(853,472),(806,465),(791,442),(785,425)]),
 ('rolled-front-left',(932,572),6,[(534,428),(547,422),(563,420),(595,422),(619,426),(635,423),(658,423),(686,419),(710,426),(735,440),(758,458),(783,472),(809,490),(835,508),(861,502),(887,482),(916,468),(948,459),(979,455),(1007,461),(1019,473),(1026,495),(1024,521),(1010,543),(981,560),(946,568),(902,576),(846,577),(801,579),(758,582),(718,575),(684,564),(650,544),(618,522),(586,492),(561,461)]),
 ('large-front-cup',(944,581),7,[(588,603),(599,579),(624,557),(650,551),(673,552),(706,557),(739,555),(766,546),(789,531),(821,515),(852,505),(886,505),(923,511),(959,523),(986,540),(1003,563),(1025,581),(1026,613),(1008,648),(979,670),(964,699),(942,729),(906,749),(872,772),(836,795),(806,804),(778,815),(742,829),(712,837),(690,843),(674,839),(662,822),(660,793),(647,763),(629,728),(612,697),(594,665),(588,639)]),
 ('curled-front-right',(950,586),8,[(724,605),(739,595),(762,593),(793,587),(827,582),(860,576),(894,575),(924,577),(955,576),(993,570),(1023,561),(1038,544),(1051,516),(1067,483),(1085,459),(1097,446),(1108,447),(1120,463),(1128,483),(1128,512),(1122,537),(1119,554),(1141,546),(1161,520),(1174,490),(1189,462),(1205,446),(1220,442),(1236,452),(1249,469),(1255,493),(1255,519),(1249,544),(1235,568),(1215,590),(1186,610),(1159,624),(1131,644),(1108,658),(1073,679),(1037,691),(1004,697),(970,697),(940,694),(908,688),(877,677),(848,666),(817,654),(791,644),(766,633),(741,628),(726,622)]),
]
# A near-exact boundary in source at baseline. A small matte feather retains
# the original thin illuminated petal edges without jagged polygon halos.
def polygon(points):
    mask=Image.new('L',(W,H)); ImageDraw.Draw(mask).polygon(points,fill=255)
    return np.asarray(mask)>0
flower=polygon(outer)
# The matte silhouette is refined in a 5px guard using original dark/light
# contrast. Dark rear petals remain intact via the manually traced interior.
labels=np.full((H,W),-1,np.int16);labels[flower]=0
for i,(_,_,_,poly) in enumerate(layers[1:],1):labels[polygon(poly)&flower]=i
out=ROOT/'src/assets/scenes/bloom-within/petals';out.mkdir(parents=True,exist_ok=True)
# Independent NEGATIVE-SPACE plate: remove every flower pixel, even a safety
# margin around silhouette, and erase original bright dust points. Retain
# authored atmospheric color outside the flower rather than a flat black
# rectangle around translucent matte edges. Interior is diffuse dark air only.
guard=distance_transform_edt(~flower)<19
base=a.copy().astype(np.float32)
local=gaussian_filter(base,(3,3,0))
bright=(base[...,0]-local[...,0]>16)&(base[...,1]-local[...,1]>11)&(~guard)
bright=distance_transform_edt(~bright)<3.5
allowed=(~guard)&(~bright)
_,inds=distance_transform_edt(~allowed,return_indices=True)
filled=base[inds[0],inds[1]]
soft=gaussian_filter(filled,(18,18,0))
mask=np.clip((distance_transform_edt(~flower)-10)/14,0,1)
# Outside guard, same original atmosphere except isolated pollen points.
clean=base.copy();clean[bright]=filled[bright]
blend=mask[...,None]
background=clean*blend+soft*(1-blend)
Image.fromarray(np.uint8(np.clip(background,0,255))).save(out.parent/'negative-space.webp',quality=94,method=6)
manifest=[]
for i,(name,root,ring,poly) in enumerate(layers):
    visible=labels==i
    if visible.sum()<60: raise RuntimeError(f'Layer {name} unexpectedly empty')
    dist,inds=distance_transform_edt(~visible,return_indices=True)
    # Shared overlap guard: only extend into pixels occluded by FRONT layers.
    hidden=(labels>i)&(dist<58)
    alpha=np.where(visible,1.,np.where(hidden,np.clip((59-dist)/12,0,1),0.))
    color=a[inds[0],inds[1]]
    # A soft one-pixel matte on every individual edge, plus optional hidden
    # extension under nearer petals. Alpha at source inner visible edges stays
    # 1, so the original exact color is retained at native pose.
    edgealpha=gaussian_filter(alpha,.7)
    edgealpha=np.maximum(edgealpha,visible.astype(np.float32)*.985)
    support=edgealpha>.005
    ys,xs=np.where(support)
    x0=max(0,int(xs.min())-3);x1=min(W,int(xs.max())+4)
    y0=max(0,int(ys.min())-3);y1=min(H,int(ys.max())+4)
    rgba=np.empty((y1-y0,x1-x0,4),np.uint8)
    rgba[...,:3]=color[y0:y1,x0:x1]
    rgba[...,3]=np.uint8(np.clip(edgealpha[y0:y1,x0:x1]*255,0,255))
    path=out/f'{i:02d}-{name}.webp'
    Image.fromarray(rgba,'RGBA').save(path,quality=94,method=6)
    manifest.append({'name':name,'file':path.name,'left':x0,'top':y0,'width':x1-x0,'height':y1-y0,'rootX':root[0],'rootY':root[1],'ring':ring,'visiblePixels':int(visible.sum())})
# Generate literal asset URLs / source geometry in committed TS metadata;
# runtime does not scan directories or derive arbitrary project input URLs.
ts=ROOT/'src/scenes/bloom-within/petalLayers.ts'
header='''// Generated by experiments/highway-bloom/build_petal_layers.py.\n// Individually hand-traced original petal surface assets. No finished flower texture.\nexport const PETAL_SOURCE_WIDTH=1672, PETAL_SOURCE_HEIGHT=941\nexport const petalLayers=[\n'''
entries=''
for q in manifest:
    entries+=f" {{name:'{q['name']}',url:new URL('../../assets/scenes/bloom-within/petals/{q['file']}',import.meta.url).href,left:{q['left']},top:{q['top']},width:{q['width']},height:{q['height']},rootX:{q['rootX']},rootY:{q['rootY']},ring:{q['ring']}}},\n"
ts.write_text(header+entries+'] as const\n')
(out/'manifest.json').write_text(json.dumps(manifest,indent=2))
# Segmentation diagnostic for authors: exact visible masks, boundaries only.
debug=np.asarray(src).copy()
for i,(_,_,_,_) in enumerate(layers):
    mask=labels==i
    edge=mask & (distance_transform_edt(mask)<=2)
    debug[edge]=np.array([50+(i*83)%206,80+(i*147)%175,70+(i*61)%185])
Image.fromarray(debug).save(ROOT/'experiments/highway-bloom/petal-segmentation.webp',quality=89)
print('layers',len(manifest),'visible',sum(q['visiblePixels'] for q in manifest),'assets',sum(p.stat().st_size for p in out.glob('*.webp')))
