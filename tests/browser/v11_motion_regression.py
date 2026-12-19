#!/usr/bin/env python3
"""Targeted v1.1 changed-scene functional regression. Never a full v1.0 rerun.

Reuse *unchanged* v05 scene/gallery oracle and original thresholds, with only
a preregistered new D composition ROI. Reuse the v09 actual Lite harness for
one combined changed-scene save/history/portable journey. Perceptual human,
comfort, audio causal and narrow-aspect role gates are separate v11 QA.
Plan/self-test are CPU-only; actual browser requires explicit --execute and
exact previously frozen dist/source/JS/CSS, fresh output.
"""
from __future__ import annotations
import argparse,copy,functools,hashlib,http.server,json,re,shutil,subprocess,tempfile,threading,traceback,types
from pathlib import Path

HERE=Path(__file__).resolve().parent
REPO=HERE.parents[1]
LEGACY=HERE/'v05_product_qa.py'
LEGACY_SHA='46b99aaed72166e7d6ef181f2f82ade98a2be319be1952ebb7841e93c25c1261'
CHANGED=('starry-reverie','bloom-within','two-moons')
CASES=('gallery',*CHANGED,'changed-scene-workflow')

def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def write(path,value):Path(path).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')

def manifest(dist):
    return {str(f.relative_to(dist)):sha(f) for f in sorted(dist.rglob('*')) if f.is_file()}

def old_oracle():
    # Historical script executes CLI/driver at module level. Load only its
    # original imports, constants, definitions and helper dictionaries,
    # excluding exactly its CLI setup and dispatcher. Hash pins unchanged
    # source so any future code drift fails closed. No different product
    # hooks, changed gates, or editing original source.
    assert sha(LEGACY)==LEGACY_SHA,'Historical v05 oracle changed; review before running'
    s=LEGACY.read_text()
    prefix,rest=s.split('\np=argparse.ArgumentParser()\n',1)
    helpers,tail=rest.split('\nCASES={',1)
    definitions=helpers[helpers.index('\ndef ok('):]
    assert 'with tempfile.TemporaryDirectory' in tail
    m=types.ModuleType('v05_motion_original_helpers')
    m.__file__=str(LEGACY)
    exec(compile(prefix+'\n'+definitions,str(LEGACY),'exec'),m.__dict__)
    return m

def profile():
    # Import the *pre-registered* semantic source-coordinate projection, not
    # renderer UVs or metrics-derived boxes. Old 'land' semantic becomes
    # village, a broad preregistered ground anchor. No thresholds altered.
    from v11_perceptual_qa import d_profile
    d=d_profile('16:9')
    rois=d['rois']
    assert {'sky','star-halo','water','anchor-village'}<=set(rois)
    return d,{'sky':rois['sky'],'star-halo':rois['star-halo'],
              'water':rois['water'],'land':rois['anchor-village']}

def check_candidate(a):
    dist=a.dist.resolve();actual=manifest(dist)
    entries={}
    for line in a.manifest.read_text().splitlines():
        h,n=line.split('  ',1);n=n.removeprefix('./')
        assert n not in entries and re.fullmatch('[0-9a-f]{64}',h)
        entries[n]=h
    assert actual==entries,'complete frozen dist manifest mismatch'
    assert re.fullmatch('[0-9a-f]{40}',a.commit)
    for suffix,value in (('.js',a.expect_js),('.css',a.expect_css)):
        got=[v for n,v in actual.items() if n.startswith('assets/index-') and n.endswith(suffix)]
        assert got==[value],('wrong exact bundled entry',suffix,got)
    from v11_perceptual_qa import D_ART_SHA256,D_ART_SIZE
    from PIL import Image
    files=[n for n,v in actual.items() if 'starry-reverie-lake-D' in n and n.endswith('.png') and v==D_ART_SHA256]
    assert len(files)==1,'approved D source not uniquely bundled'
    with Image.open(dist/files[0]) as im:assert im.size==D_ART_SIZE
    commit=subprocess.check_output(['git','-C',str(REPO),'rev-parse',a.commit+'^{commit}'],text=True).strip()
    assert commit==a.commit,'exact candidate commit not available'
    # Verify frozen source's tracked code/content. Root's dist manifest is
    # the binding from this exact source build; source evidence is recorded.
    return actual,files[0]

def d_scene(m,page,ctx,base,folder):
    m.scene_case(page,ctx,base,folder,'starry-reverie')
    frames=[folder/f'normal{i}.png' for i in range(6)]
    pairs=[m.delta(x,y,'starry-reverie') for x,y in zip(frames,frames[1:])]
    # Same legacy changed() predicate. Sky/halo cannot substitute for water,
    # even though original aggregate >=2 region gate accepted any two.
    roles={r:any(m.changed(x[r]) for x in pairs) for r in ('sky','water')}
    assert all(roles.values()),('D independent sky and water technical change',roles,pairs)
    assert all(x['land']['mae']<=m.REPLAY for x in pairs)
    m.ok('D wide independent sky AND water technical motion; village still (legacy thresholds)',
         {'roles':roles,'pairs':pairs,
          'scope':'technical motion, not proof of perceptual visibility; four-aspect role/anchor human review required separately'})

def changed_workflow(m,page,ctx,base,folder):
    from playwright.sync_api import expect
    import v09_lite_studio_qa as liteqa
    liteqa.expect=expect
    fx=m.audio_fixtures(folder/'synthetic-pcm')
    audio=fx['loud']['path'];d=liteqa.Harness(page,base,folder,{'audio':audio},ctx,None)
    d.open_creation(mode='pro',song=True,template='starry-reverie',title='QA v1.1 changed-scene project')
    p=d.enter('pro');assert m.scene_layer(p)['templateId']=='starry-reverie' and p['audioAssetId']
    sid=m.scene_layer(p)['id'];pid=p['id'];assets=m.validate_blobs(m.snapshot(page),[audio])
    native=m.native_pcm_duration(page,audio,p['duration'])
    t=3.1;before=d.still('D-pro-original',t)
    pro_to_lite=d.switch('lite');assert d.save(p['revision'])==p
    expect(d.L('scene')).to_have_value('starry-reverie')
    lite_before=d.still('D-lite-original',t);coarse0=liteqa.coarse(before,lite_before)
    node=d.L('param-skyFlow');expect(node).to_be_visible();expect(node).to_be_enabled()
    old=float(node.input_value());v=.15 if old>.5 else .85
    node.fill(format(v,'.12g'));q=d.delta_revision(p)
    expected=copy.deepcopy(p);m.scene_layer(expected)['params']['skyFlow']=v
    liteqa.same_content(expected,q)
    assert q['revision']==p['revision']+1 and m.scene_layer(q)['params']['skyFlow']==v
    edited_lite=d.still('D-lite-authored',t);changed=m.delta(lite_before,edited_lite)['full'];assert m.changed(changed),changed
    lite_to_pro=d.switch('pro');assert d.save(q['revision'])==q
    d.select_pro(sid);assert abs(float(d.P('param-skyFlow').input_value())-v)<.001
    authored=d.still('D-pro-authored',t);edited_cross=liteqa.coarse(authored,edited_lite)
    undo=d.undo(q);liteqa.same_content(p,undo);replay=m.agrees(before,d.still('D-pro-undo',t))
    d.switch('lite');redo=d.redo(undo);liteqa.same_content(q,redo)
    replay_lite=m.agrees(edited_lite,d.still('D-lite-redo',t))
    d.switch('pro');assert d.save(redo['revision'])==redo
    replay_pro=m.agrees(authored,d.still('D-pro-redo',t))
    m.ok('actual authored D-Pro/Lite slider and same project/time/history/PCM, exact undo+redo',
         {'sourceSHA256':m.sha(audio),'nativeDuration':native,'assetValidation':assets,
          'modeTransitions':[pro_to_lite,lite_to_pro],'originalCoarse':coarse0,'editedCoarse':edited_cross,
          'authorValueFrom':old,'authorValueTo':v,'nativeDelta':changed,
          'undoReplay':replay,'liteRedoReplay':replay_lite,'proRedoReplay':replay_pro})
    # All changed scenes in ONE project, with actual authored UI and undo
    # through both scene replacements, restoring starry D authored fields.
    f=m.switch(page,redo,'bloom-within');d.seek(t);flower=d.still('changed-flower',t)
    n=m.switch(page,f,'two-moons');d.seek(t);moon=d.still('changed-moon',t)
    for x in (f,n):assert m.scene_layer(x)['id']==sid and x['assets']==redo['assets'] and x['audioAssetId']==redo['audioAssetId']
    df=m.delta(authored,flower)['full'];dm=m.delta(flower,moon)['full'];assert df['mae']>10 and dm['mae']>10,(df,dm)
    u1=d.undo(n);liteqa.same_content(f,u1);r1=m.agrees(flower,d.still('flower-undone',t))
    u2=d.undo(u1);liteqa.same_content(redo,u2);r2=m.agrees(authored,d.still('D-restored',t))
    _,q,row=m.save(page,u2,t)
    first,ex1=m.export_png(page,folder,'D-before-reopen-export',(1920,1080),authored)
    info,bundle=d.portable('D-portable-actual')
    assert info['manifest']['project']==q and info['manifest']['editor']==row['editor']
    before_ids={h['id'] for h in m.snapshot(page)['heads']}
    page.reload();m.visible(page,'home');m.act(page,'open-'+pid);d.ready('pro')
    assert abs(float(d.P('timeline-seek').input_value())-t)<.002
    assert d.save(q['revision'])==q
    reopen=m.agrees(authored,d.still('D-reopen'))
    second,ex2=m.export_png(page,folder,'D-reopened-export',(1920,1080));assert m.sha(first)==m.sha(second)
    m.home(page);m.tid(page,'project-file-input').set_input_files(str(bundle));m.visible(page,'editor');m.settle(page)
    st=m.wait_db(page,lambda s:any(h['id'] not in before_ids for h in s['heads']))
    rid=next(h['id'] for h in st['heads'] if h['id'] not in before_ids);fork=m.get_project(st,rid)[1]
    assert m.content(fork)==m.content(q) and fork['id']!=pid
    assert abs(float(m.tid(page,'timeline-seek').input_value())-t)<.002
    fork_replay=m.agrees(authored,m.cap(page,folder,'D-bundle-reopen'))
    third,ex3=m.export_png(page,folder,'D-bundle-reopen-export',(1920,1080));assert m.sha(first)==m.sha(third)
    m.ok('actual D→flower→moon with undo, same authored D save/refresh/portable re-open and identical PNG',
         {'flowerNativeDelta':df,'moonNativeDelta':dm,'flowerUndoReplay':r1,'DHistoryReplay':r2,
          'savedReopenReplay':reopen,'portableReplay':fork_replay,
          'bundleSHA256':m.sha(bundle),'pngSHA256':m.sha(first),'exports':[ex1,ex2,ex3]})

def run(a):
    actual,art=check_candidate(a)
    m=old_oracle();d,regions=profile()
    # Apply only D old-semantic ROI translation: old oracle constants, params,
    # locality thresholds, export rules and time list untouched.
    m.ROI['starry-reverie']=regions
    dist=a.dist.resolve();out=a.output.resolve();out.mkdir(parents=True,exist_ok=False)
    a.skip_gif=False;m.args=a
    m.results={'scope':'v1.1 targeted changed-scene technical regression only; not full v1.0 or perceptual certification',
        'candidate':a.candidate,'commit':a.commit,'distManifest':actual,'distManifestFileSHA256':sha(a.manifest),
        'historicalOracleSHA256':sha(LEGACY),'approvedBundledD':art,'starryDProfile':d,'legacyDTranslatedROIs':regions,
        'thresholds':{'COLOR_MAE':m.COLOR_MAE,'CHANGED':m.CHANGED,'REPLAY':m.REPLAY,'LUMA_GUARD':m.LUMA_GUARD},
        'selectedCases':list(CASES),'checks':[],'failures':[]}
    cases={'gallery':m.case_gallery,'starry-reverie':functools.partial(d_scene,m),
           'bloom-within':functools.partial(m.scene_case,scene='bloom-within'),
           'two-moons':functools.partial(m.scene_case,scene='two-moons'),
           'changed-scene-workflow':functools.partial(changed_workflow,m)}
    from playwright.sync_api import sync_playwright
    with tempfile.TemporaryDirectory(prefix='museqa-v11-motion-regression-') as tmp:
        root=Path(tmp);shutil.copytree(dist,root,dirs_exist_ok=True);shutil.copytree(dist,root/'demo-subpath')
        srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(m.Quiet,directory=str(root)))
        threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}/';base=origin+'demo-subpath/'
        try:
            with sync_playwright() as pw:
                b=pw.chromium.launch(headless=True,executable_path=a.chromium,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
                m.results['browser']=b.version
                for name,case in cases.items():
                    folder=out/name;folder.mkdir()
                    ctx=b.new_context(viewport={'width':1366,'height':768},device_scale_factor=1,accept_downloads=True)
                    errors=[];external=[];failed=[];console=[]
                    def observe(pg):
                        pg.on('pageerror',lambda e:errors.append(str(e)))
                        pg.on('console',lambda msg:console.append({'type':msg.type,'text':msg.text}) if msg.type in ('warning','error') else None)
                    ctx.on('page',observe)
                    def route(req):
                        if req.request.url.startswith((origin,'blob:','data:','about:')):req.continue_()
                        else:external.append(req.request.url);req.abort()
                    ctx.route('**/*',route)
                    ctx.on('requestfailed',lambda r:failed.append({'url':r.url,'failure':r.failure}))
                    page=ctx.new_page();page.set_default_timeout(20000)
                    before=len(m.results['failures'])
                    try:
                        case(page,ctx,base,folder)
                        shader=[x for x in console if any(t in x['text'] for t in ('Shader Error','GL_INVALID','VALIDATE_STATUS false'))]
                        assert not errors and not external and not shader,(errors,external,shader)
                        m.ok(name+' actual local entry, no external request/page error/shader compile failure',
                             {'failedRequests':failed,'console':console})
                        print('PASS case' if len(m.results['failures'])==before else 'PARTIAL case',name,flush=True)
                    except Exception as e:
                        m.results['failures'].append({'case':name,'error':repr(e),'trace':traceback.format_exc(),'pageErrors':errors,'external':external,'failedRequests':failed,'console':console})
                        print('FAIL case',name,repr(e),flush=True)
                        try:m.screen(page,folder,'failure');(folder/'failure-dom.txt').write_text(page.locator('body').inner_text())
                        except Exception:pass
                    finally:ctx.close();write(out/'result.json',m.results)
                b.close()
        finally:srv.shutdown();srv.server_close()
    m.results['distUnchanged']=manifest(dist)==actual
    fail=bool(m.results['failures'] or any(x['passed'] is not True for x in m.results['checks']) or not m.results['distUnchanged'])
    m.results['status']='FAIL_OR_INCOMPLETE' if fail else 'PASS_TARGETED_CHANGED_SCENE_REGRESSION'
    write(out/'result.json',m.results);print(m.results['status'],len(m.results['checks']),'checks',len(m.results['failures']),'failures',flush=True)
    return int(fail)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    g=p.add_mutually_exclusive_group(required=True)
    g.add_argument('--plan-only',action='store_true');g.add_argument('--self-test',action='store_true');g.add_argument('--execute',action='store_true')
    p.add_argument('--dist',type=Path);p.add_argument('--manifest',type=Path);p.add_argument('--candidate');p.add_argument('--commit');p.add_argument('--expect-js');p.add_argument('--expect-css');p.add_argument('--output',type=Path);p.add_argument('--chromium',default='/tmp/chromium')
    a=p.parse_args()
    d,regions=profile();m=old_oracle()
    assert (m.COLOR_MAE,m.CHANGED,m.REPLAY,m.LUMA_GUARD)==(.005,.0005,.05,.10)
    assert set(regions)=={'sky','star-halo','water','land'}
    assert regions['land']==d['rois']['anchor-village']
    assert regions['sky'][3]<regions['land'][1] and regions['land'][3]<regions['water'][1]
    assert m.ROI['starry-reverie']!=regions
    if a.plan_only or a.self_test:
        print(json.dumps({'status':'CPU_ONLY_PASS' if a.self_test else 'PLAN_ONLY_NO_BROWSER','cases':CASES,
            'v05SHA256':sha(LEGACY),'translatedDRegions':regions,'oldThresholds':[m.COLOR_MAE,m.CHANGED,m.REPLAY,m.LUMA_GUARD],
            'scope':'changed-scene functional only. Actual human motion, four-aspect semantic anchor, music causality and continuous comfort are separate v11 perception QA.'},ensure_ascii=False,indent=2))
        return 0
    if not all((a.dist,a.manifest,a.candidate,a.commit,a.expect_js,a.expect_css,a.output)):p.error('execute requires exact frozen dist/manifest/candidate/source commit/JS/CSS/fresh output')
    return run(a)

if __name__=='__main__':raise SystemExit(main())
