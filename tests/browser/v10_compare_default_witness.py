#!/usr/bin/env python3
"""CPU-only independent comparison of actual C3/C4 production canvas captures.

Requires fresh default-witness browser suites on both immutable builds AND both
full T3 suites, not diagnostic subset or generated mock pictures. A same-time
raw pixel exact comparison is separate from PNG encoding SHA. Peak-active frames
are descriptive rather than expected exact (T3 gate remains in actual suites).
"""
from pathlib import Path
import argparse, hashlib, json
import numpy as np
from PIL import Image

SCENES=('afterglow-highway','two-moons','vinyl-memories')
CONDITIONS=('silence','low-energy','high-frequency','strong-beat','peak')

def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def compare(a,b):
    with Image.open(a) as x,Image.open(b) as y:
        assert x.size==y.size and x.format==y.format=='PNG',(str(a),str(b),x.size,y.size)
        aa=np.array(x.convert('RGBA'),dtype=np.int16);bb=np.array(y.convert('RGBA'),dtype=np.int16);d=np.abs(aa-bb)
    return {'sourceSHA256':sha(a),'targetSHA256':sha(b),'dimensions':[aa.shape[1],aa.shape[0]],'PNGBytesExact':sha(a)==sha(b),'nativePixelsExact':bool(not d.any()),'MAEByte':float(d.mean()),'changedGt2':float((d>2).any(axis=2).mean()),'maxDelta':int(d.max())}

def verify_manifest(r,expected_js,expected_css):
    m=r['distManifest']; assert len(m)>20
    # freeze_manifest returns mapping relative asset-> SHA (or structured record).
    def observed(ext,want):
        x=[(p,q) for p,q in m.items() if p.startswith('assets/index-') and p.endswith(ext)]
        assert len(x)==1,x
        v=x[0][1];v=v if isinstance(v,str) else v['sha256']
        assert v==want,(x,want)
    observed('.js',expected_js);observed('.css',expected_css)

def main():
    p=argparse.ArgumentParser();p.add_argument('--c3-default',type=Path,required=True);p.add_argument('--c4-default',type=Path,required=True);p.add_argument('--c3-t3',type=Path,required=True);p.add_argument('--c4-t3',type=Path,required=True);p.add_argument('--c3-js',required=True);p.add_argument('--c4-js',required=True);p.add_argument('--css',required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    roots=[a.c3_default,a.c4_default,a.c3_t3,a.c4_t3];records=[json.loads((r/'result.json').read_text()) for r in roots]
    for ix,r in enumerate(records): verify_manifest(r,a.c3_js if ix%2==0 else a.c4_js,a.css)
    assert records[0]['distManifest']==records[2]['distManifest'] and records[1]['distManifest']==records[3]['distManifest']
    for r in records[0:2]:assert not r['failures'] and all(c['passed'] for c in r['checks'])
    for r in records[2:]:
        scope=r['finalT3SceneScope'];assert len(scope['selected'])==6 and not scope['diagnosticOnly']
    out={'scope':'Actual production native frames, independent captured PNGs; not source-only equivalence or physical FPS','C3_JS_SHA256':a.c3_js,'C4_JS_SHA256':a.c4_js,'CSS_SHA256':a.css,'defaultWitnesses':{},'t3FixedFrames':{},'failures':[]}
    for scene in SCENES:
        k=f'{scene} actual author-default/zero/reduced native witnesses for exact cross-build comparison'
        old,new=[next(c['detail'] for c in r['checks'] if c['name']==k) for r in records[:2]]
        witnesses={}
        for kind in ('silence','peak'):
            aa=old[kind];bb=new[kind]
            for key in ('sourceSHA256','native','author','actualDefaultParams'):assert aa[key]==bb[key],(scene,kind,key,aa[key],bb[key])
            states={}
            for state in aa['frames']:
                x=aa['frames'][state];y=bb['frames'][state]
                assert x['declaredResponse']==y['declaredResponse'] and x['reduced']==y['reduced']
                rows=[]
                for f,g in zip(x['files'],y['files']):
                    assert f['filename']==g['filename']
                    A=roots[0]/('default-witness-'+scene)/f['filename'];B=roots[1]/('default-witness-'+scene)/g['filename']
                    row=compare(A,B);assert row['sourceSHA256']==f['sha256'] and row['targetSHA256']==g['sha256']
                    rows.append(row)
                    if not row['nativePixelsExact']:out['failures'].append({'scene':scene,'kind':kind,'state':state,'frame':f['filename'],'difference':row})
                states[state]=rows
            witnesses[kind]={'author':aa['author'],'actualDefaultParams':aa['actualDefaultParams'],'inputSourceSHA256':aa['sourceSHA256'],'states':states}
        out['defaultWitnesses'][scene]=witnesses
        rows={}
        # Complete C3/C4 T3 both source files have same timestamps, seed and
        # native authored signature within each condition before gate; confirm
        # independent actual WAV bytes via corresponding fixtures metadata.
        C=roots[2]/'final-audio-conditions';D=roots[3]/'final-audio-conditions'
        oldpcm=json.loads((C/'pcm/independent-pcm-oracle.json').read_text());newpcm=json.loads((D/'pcm/independent-pcm-oracle.json').read_text());assert oldpcm==newpcm
        for cond in CONDITIONS:
            states={}
            for state in ('zero','reduced','active'):
                z=[]
                for j in range(2):
                    n=f'{scene}-{cond}-{state}-{j}.png';rr=compare(C/n,D/n);z.append(rr)
                    if (state!='active' or cond=='silence') and not rr['nativePixelsExact']:out['failures'].append({'scene':scene,'kind':cond,'state':state,'frame':n,'difference':rr})
                states[state]=z
            rows[cond]=states
        out['t3FixedFrames'][scene]=rows
    a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(out,indent=2)+'\n')
    print('default author/zero/reduced exact files:',sum(len(r) for scene in out['defaultWitnesses'].values() for kind in scene.values() for r in kind['states'].values()),'T3 zero/reduced/silence comparison failures',len(out['failures']))
    for d in out['failures']:print('FAIL',d)
    return int(bool(out['failures']))
if __name__=='__main__':raise SystemExit(main())
