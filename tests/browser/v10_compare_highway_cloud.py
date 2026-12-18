#!/usr/bin/env python3
"""CPU-only compare actual C4/C5 frozen Highway cloud repair captures.

Region predeclared from C4 recorded visible detached cap, not C5 diff. No
browser, private data, generated substitute image, or renderer internals.
The 75s real-input long default frame intentionally changes; only short
normal and reduced across full tested times must remain pixel-exact.
"""
import argparse,json,hashlib
from pathlib import Path
from PIL import Image
import numpy as np
from v10_compare_default_witness import compare,verify_manifest,sha

GHOST_RECT=(.37,.32,.455,.365)
SUN_CORE_RECT=(.475,.385,.54,.475)
ROAD_RECT=(.20,.50,.80,.99)
GHOST_RGB=(230,160,65)
# Prior original C4 high t22.5 cap had 110 of559 ROI pixels above RGB gate.
# Predeclared repair condition <=10% count and genuine local difference, main
# sun core/road exact; whole-frame >2 affected area bounded <2%.
def rect(a,coords):
    h,w=a.shape[:2];l,t,r,b=coords
    return a[int(t*h):int(b*h),int(l*w):int(r*w)]

def local_ghost(old,new):
    a=np.asarray(Image.open(old).convert('RGB'),dtype=np.int16);b=np.asarray(Image.open(new).convert('RGB'),dtype=np.int16);assert a.shape==b.shape
    aa=rect(a,GHOST_RECT);bb=rect(b,GHOST_RECT);d=np.abs(a-b)
    bright_old=int(np.all(aa>=np.asarray(GHOST_RGB),axis=2).sum());bright_new=int(np.all(bb>=np.asarray(GHOST_RGB),axis=2).sum())
    result={'native':compare(old,new),'fixedNormalizedGhostROI':GHOST_RECT,'brightRGBThreshold':GHOST_RGB,'ROIOriginalBrightCount':bright_old,'ROICorrectedBrightCount':bright_new,'ghostROIPixelCount':aa.shape[0]*aa.shape[1],'ghostROIMAEByte':float(np.abs(aa-bb).mean()),'mainSunCoreROI':SUN_CORE_RECT,'mainSunCoreMaxDelta':int(rect(d,SUN_CORE_RECT).max()),'roadROI':ROAD_RECT,'roadMaxDelta':int(rect(d,ROAD_RECT).max()),'wholeImageChangedGt2':float(np.any(d>2,axis=2).mean())}
    result['passesOriginalCapRepair']=bool(bright_old>=20 and bright_new<=.1*bright_old and result['ghostROIMAEByte']>.005 and result['wholeImageChangedGt2']<.02 and result['mainSunCoreMaxDelta']==0 and result['roadMaxDelta']==0)
    return result

def main():
    p=argparse.ArgumentParser();p.add_argument('--c4-long',type=Path,required=True);p.add_argument('--c5-long',type=Path,required=True);p.add_argument('--c4-t2',type=Path,required=True);p.add_argument('--c5-t2',type=Path,required=True);p.add_argument('--c4-js',required=True);p.add_argument('--c5-js',required=True);p.add_argument('--css',required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    roots=[a.c4_long,a.c5_long,a.c4_t2,a.c5_t2];rs=[json.loads((r/'result.json').read_text()) for r in roots]
    for ix,r in enumerate(rs):verify_manifest(r,a.c4_js if ix%2==0 else a.c5_js,a.css)
    assert rs[0]['distManifest']==rs[2]['distManifest'] and rs[1]['distManifest']==rs[3]['distManifest']
    for r in rs:assert not r['failures'] and all(c['passed'] for c in r['checks'])
    title='real actual 75s local WAV default cloud short/long author and high-cloud P2 witness';old,new=[next(c['detail'] for c in r['checks'] if c['name']==title) for r in rs[:2]]
    for k in ('audioSHA256','actualNativeDuration','defaultAuthor','defaultParams'):assert old[k]==new[k],(k,old[k],new[k])
    baseC4=a.c4_long/'final-highway-long-cloud';baseC5=a.c5_long/'final-highway-long-cloud'
    o={'scope':'C4→C5 local high-cloud detached solar cap real actual UI, independent original screenshots, C5 not final score','C4_JS':a.c4_js,'C5_JS':a.c5_js,'sameSourceSHA256':old['audioSHA256'],'matchedDefaultAuthor':old['defaultAuthor'],'actualNativeDuration':old['actualNativeDuration'],'fixedFrames':{},'targetedRepairs':{},'failures':[]}
    for state in old['states']:
        A=old['states'][state];B=new['states'][state];assert A['params']==B['params']
        rows=[]
        for aa,bb in zip(A['frames'],B['frames']):
            assert aa['name']==bb['name'] and aa['actualTime']==bb['actualTime']
            p0=baseC4/aa['name'];p1=baseC5/bb['name'];z=compare(p0,p1);assert z['sourceSHA256']==aa['sha256'] and z['targetSHA256']==bb['sha256'];z['actualTime']=aa['actualTime'];rows.append(z)
            if z['actualTime']!=64.29 or state=='high-reduced':
                if not z['nativePixelsExact']:o['failures'].append({'state':state,'frame':z,'reason':'short or reduced native pixel exact gate'})
            else:
                # One intentional visual-only change at long default (silent
                # normal response default and response-zero share actual air).
                r=local_ghost(p0,p1);o['targetedRepairs'][state+'-64.29']=r
                if not r['passesOriginalCapRepair']:o['failures'].append({'state':state,'time':64.29,'reason':'long same default cap not removed or core/road changed','detail':r})
        o['fixedFrames'][state]=rows
    for key in ('author','params','time','name'):assert old['highCloud'][key]==new['highCloud'][key]
    ra=local_ghost(baseC4/old['highCloud']['name'],baseC5/new['highCloud']['name']);o['targetedRepairs']['high-author-22.5-silent']=ra
    if not ra['passesOriginalCapRepair']:o['failures'].append({'reason':'high author true silent cap repair failed','detail':ra})
    A=a.c4_t2/'final-motion-afterglow-highway'/'moving-cloud-1-hi.png';B=a.c5_t2/'final-motion-afterglow-highway'/'moving-cloud-1-hi.png';rb=local_ghost(A,B);o['targetedRepairs']['high-author-22.5-T2-actual-peak-source']=rb
    if not rb['passesOriginalCapRepair']:o['failures'].append({'reason':'original T2 high-cloud P2 repair failed','detail':rb})
    a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(o,indent=2)+'\n')
    print('short+reduced exact pairs:',sum(1 for state,rows in o['fixedFrames'].items() for x in rows if x['actualTime']!=64.29 or state=='high-reduced'),'targeted intentional cap corrections:',[(k,v['ROIOriginalBrightCount'],v['ROICorrectedBrightCount'],v['passesOriginalCapRepair']) for k,v in o['targetedRepairs'].items()],'failures:',len(o['failures']))
    for x in o['failures']:print('FAIL',x)
    return int(bool(o['failures']))
if __name__=='__main__':raise SystemExit(main())
