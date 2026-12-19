#!/usr/bin/env python3
"""Final supplemental V1–V5 / E1,E3,E5 / T4 real user-path evidence.

--plan-only, --self-test never start a browser. --execute requires the exact
freeze owner's manifest, entry SHA, commit and explicit independent GPU slot.
Actual UI, read-only IndexedDB and actual native pixels; no private media,
no production imports/state setters, no external network. Only explicitly
approved local synthetic mock requests are allowed in the two song cases.
Every screenshot is a real viewport screenshot, not a mock-up; all V aesthetic
checks require a later human review with the actual images, not automation.
"""
from __future__ import annotations
import argparse, base64, copy, functools, hashlib, http.server, json, math
import re, sys, threading, time, traceback, wave
from pathlib import Path
from urllib.parse import urlparse

VIEWS = [(1366,768),(1440,900),(1920,1080),(2560,1440),(390,844)]
SCENES=['luminous-reef','afterglow-highway','bloom-within','two-moons','starry-reverie','vinyl-memories']
CASES={**{f'view-{w}x{h}':{'kind':'view','viewport':[w,h]} for w,h in VIEWS},
       'song-desktop':{'kind':'song','viewport':[1366,768]},
       'song-mobile':{'kind':'song','viewport':[390,844]},
       'feedback':{'kind':'feedback','viewport':[1366,768]},
       'text-native':{'kind':'text','viewport':[1440,900]},
       'linked-layer-delete':{'kind':'links','viewport':[1440,900]},
       **{f'transport-{s}':{'kind':'transport','viewport':[1366,768],'scene':s} for s in SCENES}}
SHA=re.compile(r'^[0-9a-f]{64}$')
PLAN={
 'view':'Actual root/create + analyzed PCM, real Pro & Lite same ID, 16:9 and 9:16 with canvas; actual Pro mobile tools and inspector, controls reachability/focus/size; actual local assistant before/after and cancel; real export dialog Pro + Lite. Human reviews every screenshot V1–V3; per-view actual edit; V5 changes captured, not merely screenshot.',
 'song':'At real desktop & touch mobile sizes: native PCM, two independently consented actual QA loopback requests, actual semantic recipe and editable generated source (fixed synthetic QA raster, not real provider), capture each full approved payload/confirmation, actual preview, apply, Pro/Lite custom source and export dialog. No real provider inference.',
 'feedback':'Actual valid/invalid upload states, real selected layer edit/undo/redo/save, actual assistant error/preview (other view cases), export true overbudget rejection + real progress>8% then cancel with no download, subsequent real short PNG and decode; V5 actual state sequence. No artificial progress or fake errors.',
 'text':'Actual picture+ordinary text, source filename then manually authored song title/artist. Per-attribute fontSize/weight/family/color/align/letterSpacing/strokeWidth/strokeColor/shadowBlur/shadowColor stored plus same-time native change. Actual HTML5 row drag changes order/occlusion; real PNG four ratios with text/independent hidden mask and preview matching.',
 'links':'One actual dynamic effect with opacity track and independent strength energy mapping. Real selected layer deletion removes both links; single Undo restores same original layer/track/mapping IDs, contents, and native fixed-time image. No state injection.',
 'transport':'Each six scene: actual PCM, native buffer source and time advances, real pause stable native frame and time & no active source, real resume advances; author seek/reduced freeze + actual scene opacity keyframes at two times, same time replay; genuine user-edited reduced pixels change. Other T4 cells (four actual ratios/rapid switches) evidenced by prior full matrix and C2 stability.'
}
def digest(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write_json(path,obj):
    path=Path(path); tmp=path.with_suffix(path.suffix+'.tmp')
    tmp.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n');tmp.replace(path)
def manifest_read(path):
    path=Path(path)
    if path.suffix=='.json':
        m=json.loads(path.read_text())
    else:
        m={}
        for line in path.read_text().splitlines():
            if not line.strip():continue
            match=re.fullmatch(r'([0-9a-fA-F]{64})\s+[*]?(.+)',line)
            assert match,line
            p=match.group(2).removeprefix('./');assert p not in m
            m[p]=match.group(1).lower()
    assert isinstance(m,dict) and m and all(SHA.fullmatch(str(v)) for v in m.values())
    assert all(not Path(p).is_absolute() and '..' not in Path(p).parts for p in m)
    return m
def canonical(v):return format(v,'.12g') if isinstance(v,(int,float)) else str(v)
def body(p):return {k:v for k,v in p.items() if k!='revision'}
def solo(p,kind):
    items=[l for l in p['layers'] if l['kind']==kind];assert len(items)==1,(kind,items);return items[0]
def layer(p,lid):return next(l for l in p['layers'] if l['id']==lid)
def timing_plan():
    return {'status':'PLAN_ONLY_NOT_RUN','score':None,'fixedV1Grid':25,
            'cases':CASES,'requirements':PLAN,'actualBrowserStarted':False,
            'visualStatus':'Every visual checkpoint remains PENDING_HUMAN_REVIEW after automated capture.'}

# Observes real rendered DOM, not a source-code claim about UI access.
GEOMETRY=r"""()=>{const box=e=>{const q=e.getBoundingClientRect();return {x:q.x,y:q.y,w:q.width,h:q.height,left:q.left,right:q.right,top:q.top,bottom:q.bottom}};
const active=e=>{let s=getComputedStyle(e),r=e.getBoundingClientRect();return s.visibility!=='hidden'&&s.display!=='none'&&r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight&&!e.closest('[hidden]')};
const candidates=[...document.querySelectorAll('button,input:not([type=hidden]),select,textarea,a[href]')].filter(active);
const label=e=>(e.getAttribute('aria-label')||e.dataset.testid||e.innerText||e.name||e.tagName).slice(0,120);
const small=candidates.filter(e=>{const r=e.getBoundingClientRect();return r.width<24||r.height<24}).map(e=>{let a=box(e),near=candidates.filter(q=>q!==e).map(q=>{let b=box(q),x=Math.max(0,a.left-b.right,b.left-a.right),y=Math.max(0,a.top-b.bottom,b.top-a.bottom);return {label:label(q),edgeDistance:Math.hypot(x,y)}}).sort((a,b)=>a.edgeDistance-b.edgeDistance);return {label:label(e),rect:a,closestOther:near[0]||null,disabled:!!e.disabled}});
const dialogs=[...document.querySelectorAll('dialog[open]')].map(e=>({testId:e.dataset.testid,rect:box(e),client:e.clientWidth,scroll:e.scrollWidth}));
const hero=document.querySelector('.hero-copy');const heroRegion=document.querySelector('.home-hero');let heroInfo=null;
if(hero&&heroRegion){let b=box(heroRegion);let selectors=['.hero-kicker','.hero-copy h1','.hero-text','.hero-actions','.creation-mode-choice','.hero-note'];let children=selectors.map(s=>{const e=document.querySelector(s);if(!e)return {selector:s,rect:null};let q=box(e);return {selector:s,rect:q,inside:q.left>=b.left-1&&q.right<=b.right+1&&q.top>=b.top-1&&q.bottom<=b.bottom+1}});heroInfo={rect:b,children}}
const canvases=[...document.querySelectorAll('[data-testid=live-canvas]')].filter(active).map(e=>({rect:box(e),width:e.width,height:e.height,renderMode:e.dataset.rendererMode,quality:e.dataset.renderQuality,motion:e.dataset.renderMotion}));
let el=document.activeElement,style=el?getComputedStyle(el):null;
return {viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,docScrollWidth:document.documentElement.scrollWidth,docClientWidth:document.documentElement.clientWidth,docHeight:document.documentElement.scrollHeight,scroll:[scrollX,scrollY],smallControls:small,dialogs,hero:heroInfo,canvases,focused:el?{label:label(el),focusVisible:el.matches(':focus-visible'),outline:style.outlineStyle,outlineWidth:style.outlineWidth,shadow:style.boxShadow}:null};
}"""
HIT_JS=r"""e=>{let q=e.getBoundingClientRect(),x=q.x+q.width/2,y=q.y+q.height/2,t=document.elementFromPoint(x,y),s=getComputedStyle(e);return {testId:e.dataset.testid||null,label:e.getAttribute('aria-label')||e.innerText||e.tagName,rect:{x:q.x,y:q.y,w:q.width,h:q.height},point:{x,y},hit:t===e||!!t&&e.contains(t),target:t?{tag:t.tagName,testId:t.dataset.testid||null,className:String(t.className).slice(0,100)}:null,visible:s.visibility!=='hidden'&&s.display!=='none',disabled:!!e.disabled};}"""

def run(args):
    import numpy as np
    from PIL import Image
    from playwright.sync_api import sync_playwright,expect,TimeoutError as PWTimeout
    import v07_export_ui_qa as xqa
    import v06_song_ai_qa as songqa
    import v09_stability_qa as perf
    from browser_evidence import freeze_manifest
    from storage_evidence import snapshot,validate_blobs
    xqa.expect=expect;songqa.expect=expect;perf.expect=expect
    dist=args.dist.resolve();out=args.output.resolve()
    assert out!=dist and dist not in out.parents
    assert not out.exists() or not any(out.iterdir()),"Use a fresh evidence folder"
    frozen=xqa.verify_build(dist,args.expect_js,args.expect_css)
    assert frozen==manifest_read(args.manifest),"Provided full candidate manifest differs from actual dist"
    chosen=list(dict.fromkeys(args.only or list(CASES)))
    assert len(chosen)==len(args.only or list(CASES))
    out.mkdir(parents=True,exist_ok=True)
    write_json(out/'dist-manifest.json',frozen)
    helpers=[Path(__file__),Path(xqa.__file__),Path(songqa.__file__),Path(perf.__file__),
             Path(__file__).with_name('browser_evidence.py'),Path(__file__).with_name('storage_evidence.py'),
             Path(__file__).with_name('v09_native_probe.js')]
    result={'status':'RUNNING','score':None,'candidate':args.candidate,'freezeOwnerCommit':args.commit,
            'expectedJS':args.expect_js,'expectedCSS':args.expect_css,'sourceManifestFileSHA256':digest(args.manifest),
            'qaScriptSHA256':{p.name:digest(p) for p in helpers},'cases':[],
            'selectedCases':chosen,'plannedCases':list(CASES),'allAestheticReviewStatus':'PENDING_HUMAN_REVIEW',
            'quickVisual':args.quick_visual,
            'quickVisualScope':'User-authorized omission of repetitive view-only interactions and screenshots; all fixed five viewport cells, actual Pro+Lite 16:9 and 9:16, actual preview/assistant/export, actual basic edits, mobile tools+params and real focus remain. V5 uses exact C2 E2E/v07/other actual evidence and C5 closed mobile protocol evidence. No score from skipped interaction.',
            'physicalGPUVerified':False,'physicalAVVerified':False,'realProviderTested':False,'userMediaUsed':False}
    def flush():write_json(out/'result.json',result)
    flush()
    image,audio=xqa.fixtures(out/'fixtures')
    bad_audio=out/'fixtures'/'qa-invalid-audio.wav';bad_audio.write_bytes(b'NOT A WAV OR MEDIA FILE')
    long_audio=None
    if 'feedback' in chosen:
        # Independent actual 245s local PCM, not simulated worker timing.
        long_audio=out/'fixtures'/'qa-long-analysis-245s.wav'
        with wave.open(str(audio),'rb') as source:
            params,raw=source.getparams(),source.readframes(source.getnframes())
        with wave.open(str(long_audio),'wb') as dest:
            dest.setparams(params)
            for _ in range(7):dest.writeframesraw(raw)
    songfx=None
    if any(CASES[c]['kind']=='song' for c in chosen):
        songfx=songqa.fixtures(out/'fixtures'/'song')
    result['fixtureSHA256']={str(p.relative_to(out)):digest(p) for p in (out/'fixtures').rglob('*') if p.is_file()}
    flush()
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(xqa.QuietServer,directory=str(dist)))
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    origin=f'http://127.0.0.1:{server.server_port}'

    def tid(obj,id):return obj.get_by_test_id(id)
    def pixel_delta(a,b,require=False,exact=False):
        aa=np.asarray(Image.open(a).convert('RGB'),dtype=np.int16)
        bb=np.asarray(Image.open(b).convert('RGB'),dtype=np.int16)
        assert aa.shape==bb.shape,(a,b,aa.shape,bb.shape)
        df=np.abs(aa-bb)
        o={'MAEByte':float(df.mean()),'changedGt2Pixels':int((df.max(2)>2).sum()),'maxDelta':int(df.max()),'exact':not np.any(df)}
        if require:assert o['MAEByte']>.001 and o['changedGt2Pixels']>=5,(str(a),str(b),o)
        if exact:assert o['MAEByte']<=.05,(str(a),str(b),o)
        return o

    class Session:
        def __init__(self,page,folder,mobile,rec):
            self.p=page;self.folder=folder;self.mobile=mobile;self.rec=rec
            self.rec['observations']=[];self.rec['screenshots']=[];self.rec['nativeCaptures']=[]
        def log(self,label,detail):self.rec['observations'].append({'label':label,'detail':detail});flush()
        def click(self,loc):
            if isinstance(loc,str):loc=tid(self.p,loc)
            if self.mobile:loc.tap()
            else:loc.click()
        def hit(self,loc):
            if isinstance(loc,str):loc=tid(self.p,loc)
            loc.scroll_into_view_if_needed();expect(loc).to_be_visible()
            data=loc.evaluate(HIT_JS)
            assert data['hit'] and data['visible'],('Actual reachable center',data)
            return data
        def shot(self,label,reveal=None,scope=None):
            if reveal is not None:reveal.scroll_into_view_if_needed();expect(reveal).to_be_visible()
            g=self.p.evaluate(GEOMETRY)
            assert g['viewport']==self.rec['viewport'] and g['dpr']==1,('Actual viewport/DPR identity mismatch',g['viewport'],g['dpr'])
            assert g['docScrollWidth']<=g['viewport'][0]+1,('Page horizontal overflow',label,g)
            for d in g['dialogs']:assert d['scroll']<=d['client']+2,('Dialog horizontal overflow',label,d)
            if label=='01-home-hero':
                assert g['hero'] and all(v.get('inside') for v in g['hero']['children']),('Actual hero clipping',g['hero'])
            file=self.folder/(label+'.png');self.p.screenshot(path=str(file),full_page=False)
            row={'name':label,'relativePath':str(file.relative_to(out)),'sha256':digest(file),'geometry':g,'scope':scope,
                 'manualVisualStatus':'PENDING_REVIEW'}
            self.rec['screenshots'].append(row);flush();return row
        def container(self):return tid(self.p,'lite-studio') if tid(self.p,'lite-studio').count() else tid(self.p,'editor')
        def mode(self):return 'lite' if tid(self.p,'lite-studio').count() else 'pro'
        def ready(self):
            c=self.container();expect(c).to_be_visible(timeout=60000);expect(c.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=60000)
            canv=tid(c,'live-canvas');expect(canv).to_be_visible(timeout=45000);expect(canv).to_have_attribute('data-renderer-mode','webgl2')
            expect(tid(self.p,'live-canvas')).to_have_count(1)
            self.p.wait_for_function("()=>document.querySelector('[data-testid=live-canvas]')?.width>31&&Number(document.querySelector('[data-testid=live-canvas]')?.dataset.renderFrameCount)>0")
            return canv
        def count(self):return int(self.ready().get_attribute('data-render-frame-count') or '0')
        def next_draw(self,n):self.p.wait_for_function("n=>Number(document.querySelector('[data-testid=live-canvas]')?.dataset.renderFrameCount)>n",arg=n,timeout=45000)
        def source_project(self,revision=None):
            end=time.monotonic()+40
            while time.monotonic()<end:
                state=snapshot(self.p)
                if len(state['heads'])==1:
                    h=state['heads'][0];matches=[v['project'] for v in state['revisions'] if v['id']==h['id'] and v['revision']==h['revision']]
                    if len(matches)==1 and (revision is None or matches[0]['revision']>=revision):
                        if revision is not None:assert revision==matches[0]['revision']
                        return matches[0]
                self.p.wait_for_timeout(100)
            raise AssertionError('independent IDB read did not see target actual project version')
        def save(self,revision=None):
            m=self.mode();btn=tid(self.p,'lite-save' if m=='lite' else 'save-project');status=tid(self.p,'lite-save-status' if m=='lite' else 'save-status')
            expect(btn).to_be_enabled(timeout=45000);self.click(btn);expect(status).to_contain_text('已保存',timeout=45000);return self.source_project(revision)
        def select(self,lid):
            self.tools();self.click('layer-'+lid);expect(tid(self.p,'layer-'+lid)).to_have_attribute('aria-pressed','true')
        def tools(self):
            nav=self.p.get_by_role('navigation',name='移动编辑面板')
            if nav.is_visible():self.click(self.p.get_by_role('button',name='图层与特效',exact=True))
        def params(self):
            nav=self.p.get_by_role('navigation',name='移动编辑面板')
            if nav.is_visible():self.click(self.p.get_by_role('button',name='参数调整',exact=True))
        def time(self):
            return float(tid(self.p,'lite-seek' if self.mode()=='lite' else 'timeline-seek').input_value())
        def seek(self,t):
            n=self.count();old=self.time();item=tid(self.p,'lite-seek' if self.mode()=='lite' else 'timeline-seek')
            item.fill(canonical(t));self.p.wait_for_timeout(120)
            assert abs(self.time()-t)<.003,(self.time(),t)
            if abs(old-t)>.001:self.next_draw(n)
            return self.ready()
        def set_input(self,key,v):
            loc=tid(self.p,key);loc.fill(canonical(v));loc.press('Tab')
        def still(self,label):
            canvas=self.ready();last=None
            for _ in range(32):
                current=canvas.evaluate("c=>({png:c.toDataURL('image/png'),w:c.width,h:c.height,rect:{w:c.getBoundingClientRect().width,h:c.getBoundingClientRect().height},renderer:c.dataset.rendererMode})")
                assert current['png'].startswith('data:image/png;base64,')
                if current==last:break
                last=current;self.p.wait_for_timeout(90)
            else:raise AssertionError('paused native framebuffer did not stabilize')
            file=self.folder/(label+'-native.png');file.write_bytes(base64.b64decode(current.pop('png').split(',',1)[1]))
            with Image.open(file) as im:
                assert im.format=='PNG' and im.size==(current['w'],current['h'])
                a=np.asarray(im.convert('RGB'),dtype=np.float32);assert float(a.std())>5
            self.rec['nativeCaptures'].append({'name':label,'path':str(file.relative_to(out)),'sha256':digest(file),**current});flush()
            return file
        def new(self,scene='starry-reverie',with_image=False,mode='pro',music=audio,record_views=False):
            self.p.goto(origin);expect(tid(self.p,'home')).to_be_visible(timeout=45000)
            if record_views:
                expect(self.p.locator('.hero-visual .live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=60000)
                self.shot('01-home-hero',scope='V1.1,V2 root');self.log('home-entry-hit',self.hit('start-creation'))
                if not args.quick_visual or self.rec['viewport'][0] in (1366,390):
                    self.shot('01b-home-gallery',self.p.locator('.home-gallery').first,scope='V1.1,V4 actual gallery')
            tid(self.p,'mode-'+mode).scroll_into_view_if_needed();self.click('mode-'+mode)
            expect(tid(self.p,'mode-'+mode)).to_have_attribute('aria-pressed','true')
            self.click('start-creation');expect(tid(self.p,'creation')).to_have_attribute('data-creation-mode',mode)
            if record_views:
                self.shot('02-create-before',scope='V1.2,V2,V5 creation initial')
                # Each viewport has an actual invalid-input error, followed by
                # actual valid file selection and analysis recovery.
                if not args.quick_visual or self.rec['viewport'][0] in (1366,390):
                    tid(self.p,'audio-upload').set_input_files(str(bad_audio))
                    bad_alert=self.p.locator('.mc-create [role="alert"]').first
                    expect(bad_alert).to_be_visible(timeout=45000)
                    self.shot('02a-invalid-input',bad_alert,scope='V1.2,V2,V5 real invalid local file feedback')
            if with_image:
                tid(self.p,'image-upload').set_input_files(str(image));expect(self.p.locator('.material-photo')).to_be_visible(timeout=45000)
            else:tid(self.p,'draft-template').select_option(scene)
            if music is not None:
                tid(self.p,'audio-upload').set_input_files(str(music))
                expect(tid(self.p,'analysis-result')).to_contain_text('已完成',timeout=90000)
                if record_views:self.shot('02b-create-analyzed',tid(self.p,'analysis-result'),scope='V1.2,V2,V5 real analysis')
            tid(self.p,'project-title').fill('QA Aurora original artwork')
            tid(self.p,'project-title').press('Tab')
            if record_views:self.log('creation-enter-hit',self.hit('enter-editor'));self.shot('02c-create-settings',tid(self.p,'enter-editor'),scope='V1.2,V2 real settings')
            self.click('enter-editor');self.ready();return self.save()
        def ratio(self,index,label):
            c=tid(self.p,'lite-ratio' if self.mode()=='lite' else 'canvas-ratio')
            c.select_option(str(index));self.ready()
            q=self.save();expected=(1920,1080) if index==0 else (1080,1920)
            assert (q['canvas']['width'],q['canvas']['height'])==expected
            c=self.ready();c.scroll_into_view_if_needed()
            frame=self.still(label);r=c.bounding_box();want=expected[0]/expected[1]
            with Image.open(frame) as a:
                assert abs(a.width/a.height-want)<.025,(a.size,expected)
            assert r and abs(r['width']/r['height']-want)<.025,(r,expected)
            self.shot(label,scope='V1,V2,V3 real ratio; native screenshot saved separately')
            self.log(label+'-ratio',{'projectId':q['id'],'canvasLogical':expected,'css':r,'backing':self.rec['nativeCaptures'][-1]})
            return q
        def switched(self,m):
            a=self.save();t=self.time()
            self.click('pro-switch-lite' if m=='lite' else 'lite-switch-pro')
            self.ready();assert self.mode()==m
            p=self.save()
            assert body(a)==body(p) and abs(self.time()-t)<.012,(a['id'],p['id'],t,self.time())
            self.log('actual-switch-'+m,{'projectId':p['id'],'playheadBefore':t,'playheadAfter':self.time(),'revision':p['revision']})
            return p
        def color_diff(self,a,b):
            return pixel_delta(a,b,require=True)
        def screenshot_control(self,label,loc,scope):
            data=self.hit(loc);self.log(label+'-reachable',data);self.shot(label,scope=scope)

    def view_case(s):
        p=s.p;q=s.new(record_views=True)
        condensed=args.quick_visual
        state_sample=not condensed or s.rec['viewport'][0] in (1366,390)
        if condensed:
            s.log('quick-visual-omissions',{'duplicateGalleryAndInvalidInput':not state_sample,
                  'undoRedoRepeatedAcrossFive':'Use actual final C2 E2E/v07 and 1366/390 true view feedback rather than repeating every view',
                  'duplicateAssistantBeforeScreenshot':not state_sample,
                  'duplicateLiteEditAcrossAllFive':not state_sample,
                  'requiredActualScreensAndChecksUnaffected':'Five root/create/analysis/Pro/Lite/assistant/export actual view cells; both actual aspect ratios; true basic edit; real mobile tool+parameter panels; keyboard focus & hit observations'})
        assert solo(q,'scene')['templateId']=='starry-reverie';validate_blobs(snapshot(p),[audio])
        s.seek(4)
        s.ratio(0,'03-pro-16x9')
        s.tools()
        if not condensed or s.mobile:s.screenshot_control('03b-pro-tools',tid(p,'switch-scene'),'V1.3,V2 tools reachable')
        else:s.log('pro-tools-hit',s.hit('switch-scene'))
        s.select(solo(q,'scene')['id']);s.params()
        # Actual basic edit, fixed-time pixel and history witness in every size.
        before=s.save();before_pic=s.still('03c-before-edit')
        fld=tid(p,'param-skyFlow');s.log('pro-param-hit',s.hit(fld));old=float(fld.input_value())
        target=0 if old>.5 else .9;fld.fill(canonical(target))
        edited=s.save(before['revision']+1);assert abs(layer(edited,solo(q,'scene')['id'])['params']['skyFlow']-target)<.001
        edited_pic=s.still('03c-edited');s.log('actual-pro-edit',pixel_delta(before_pic,edited_pic,require=True))
        s.shot('03c-pro-params-saved',scope='V1.3,V2,V5 actual parameter feedback')
        if state_sample:
            s.click('undo');undone=s.save(edited['revision']+1);assert body(undone)==body(before)
            s.log('actual-undo-pixels',pixel_delta(before_pic,s.still('03d-undo'),exact=True))
            s.shot('03d-pro-undo-saved',scope='V5 undo')
            s.click('redo');redone=s.save(undone['revision']+1);assert body(redone)==body(edited);s.log('actual-redo-pixels',pixel_delta(edited_pic,s.still('03e-redo'),exact=True))
        s.ratio(2,'03f-pro-9x16');s.tools()
        if not condensed or s.mobile:s.screenshot_control('03g-pro-portrait-tools',tid(p,'switch-scene'),'V1.3,V2,V3 portrait tools reachable')
        else:s.log('pro-portrait-tools-hit',s.hit('switch-scene'))
        s.params()
        if not condensed or s.mobile:s.screenshot_control('03h-pro-portrait-params',tid(p,'param-skyFlow'),'V1.3,V2,V3 portrait parameters reachable')
        else:s.log('pro-portrait-parameter-hit',s.hit('param-skyFlow'))
        # Local assistant preview is actual user operation; runtime reads existing
        # scene, returns a proposed addition without modifying author project.
        baseline=s.save();s.click('assistant-open');modal=tid(p,'assistant-dialog');expect(modal).to_be_visible()
        if state_sample:s.shot('05a-assistant-initial',scope='V1.5,V2 actual assistant')
        tid(modal,'assistant-prompt').fill('加入细雨');s.click(tid(modal,'assistant-plan'))
        expect(tid(modal,'assistant-canvas-after')).to_be_visible(timeout=45000)
        expect(tid(modal,'assistant-apply')).to_be_enabled(timeout=45000)
        s.shot('05b1-assistant-real-preview',tid(modal,'assistant-canvas-after'),scope='V1.5,V2,V5 actual rendered after preview')
        s.screenshot_control('05b-assistant-proposed',tid(modal,'assistant-apply'),'V1.5,V2,V5 actual preview and explicit apply')
        if state_sample:
            s.click(tid(modal,'assistant-before'));expect(tid(modal,'assistant-canvas-before')).to_be_visible(timeout=45000)
            expect(tid(modal,'assistant-canvas-before').locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=45000)
            expect(tid(modal,'assistant-apply')).to_be_disabled()
            s.shot('05c-assistant-before',tid(modal,'assistant-canvas-before'),scope='V5 real before comparison')
        s.click(modal.get_by_role('button',name='不应用',exact=True));expect(modal).not_to_be_visible()
        assert body(s.save())==body(baseline)
        s.click('export-open');m=tid(p,'export-dialog');expect(m).to_be_visible()
        s.click(tid(m,'export-format-png'));s.screenshot_control('05d-pro-export',tid(m,'download-artwork'),'V1.5,V2 real Pro export options')
        s.click(m.get_by_role('button',name='关闭',exact=True));expect(m).not_to_be_visible()
        q=s.switched('lite')
        steps=p.locator('[aria-label="轻量创作步骤"]');expect(steps).to_be_visible()
        s.shot('04-lite-real-four-steps',steps,scope='V1.4,V2,V5 actual four-step prompt')
        s.ratio(2,'04a-lite-9x16');s.ratio(0,'04b-lite-16x9')
        s.screenshot_control('04c-lite-quick-actions',tid(p,'lite-add-fireflies'),'V1.4,V2,V3,V5 real Lite steps and parameter UI')
        if state_sample:
            s.click('lite-add-fireflies');q=s.save()
            added=next(l for l in q['layers'] if l.get('effectId')=='fireflies')
            if tid(p,'lite-layer-select').count():tid(p,'lite-layer-select').select_option(added['id'])
            ctl=tid(p,'lite-param-strength');expect(ctl).to_be_visible(timeout=45000)
            s.screenshot_control('04d-lite-param',ctl,'V1.4,V2,V5 actual editable Lite parameter')
            old=float(ctl.input_value());candidate=0.2 if old>.5 else .8
            fx_before=s.still('lite-author-before');old_project=s.save()
            ctl.fill(canonical(candidate));new=s.save(old_project['revision']+1)
            assert abs(layer(new,added['id']).get('params',{}).get('strength',-2)-candidate)<.001
            s.log('actual-Lite-edit-pixels',pixel_delta(fx_before,s.still('lite-author-after'),require=True))
        else:
            ctl=p.locator('[data-testid^="lite-param-"]:enabled').first
            s.screenshot_control('04d-lite-scene-param',ctl,'V1.4,V2,V3 real current Lite scene’s available simple controls')
        s.screenshot_control('04e-lite-export-actions',tid(p,'lite-export'),'V1.4,V2,V5 actual Lite export operation')
        tid(p,'lite-export-format').select_option('png');s.click('lite-export');expect(m).to_be_visible()
        s.screenshot_control('05e-lite-export',tid(m,'download-artwork'),'V1.5,V2,V5 shared Lite dialog')
        s.click(m.get_by_role('button',name='关闭',exact=True));expect(m).not_to_be_visible()
        # Actual keyboard focus observation on a user control; no claimed WCAG.
        s.hit('lite-title');s.click('lite-title');p.keyboard.press('Tab')
        s.shot('04f-lite-focus',scope='V2 true keyboard traversal/focus appearance; manual review')
        s.switched('pro')
        s.log('actual-viewport-workflow',{'sameProjectId':q['id'],'twoModesActual':True,'bothRatiosActual':True,
                'manualVisualReview':'PENDING','physicalPhone':False})

    def song_case(s,mock):
        p=s.p;d=songqa.Driver(p,p.context,origin,mock,s.folder,songfx)
        d.goto_create(songfx['low']);d.open()
        s.shot('01-song-profile',d.q('profile'),scope='V5 actual acoustic profile, independent mock-only subsequent plan')
        display=d.prepare_text(songqa.EXPLICIT_BRIEF)
        s.screenshot_control('02-text-approval',d.q('confirm-plan'),'V5 actual separate text approval, no request before consent')
        req1=d.confirm(songqa.TEXT_PATH,display);expect(d.q('recipe')).to_be_visible(timeout=20000)
        s.shot('03-editable-recipe',d.q('title'),scope='V5 actual returned fixed protocol recipe')
        display=d.prepare_image('1536x1024')
        s.screenshot_control('04-image-approval',d.q('confirm-image'),'V5 actual separate image approval, explicit destination')
        d.q('cancel-request').click();s.shot('04b-image-cancelled',scope='V5 actual cancel before sending')
        detail,art=d.good_image('png','1536x1024')
        s.shot('05-generated-synthetic-preview',d.q('preview'),scope='V5 actual mock raster; NOT actual provider artwork')
        s.screenshot_control('05b-apply-real-image',d.q('apply'),'V5 actual apply consent and decoded source')
        project=d.apply_project(art);s.ready();s.tools();s.shot('06-custom-pro',s.ready(),scope='V5 custom real project, image plus editable effects')
        s.switched('lite');s.shot('07-custom-lite',s.ready(),scope='V5 actual same project in Lite')
        expect(tid(p,'lite-custom-source')).to_be_visible()
        s.shot('07b-custom-lite-source',tid(p,'lite-custom-source'),scope='V5 custom source visible')
        project_lite=s.save();effect=next(l for l in project_lite['layers'] if l.get('effectId')=='dynamic-light')
        if tid(p,'lite-layer-select').count():tid(p,'lite-layer-select').select_option(effect['id'])
        # Choose a genuinely available unbound control. Do not mutate mapped
        # strength merely to make a screenshot.
        s.seek(11)
        editable=tid(p,'lite-param-opacity')
        expect(editable).to_be_visible(timeout=45000)
        s.screenshot_control('07c-custom-lite-editable',editable,'V5 real unbound opacity after custom image apply')
        prop='opacity';current=float(editable.input_value());target=0.2 if current>.5 else .8
        prev=s.still('custom-real-before-edit');baseline=s.save();editable.fill(canonical(target));done=s.save(baseline['revision']+1)
        edited_layer=layer(done,effect['id'])
        observed=edited_layer.get('params',{}).get(prop,edited_layer.get('transform',{}).get(prop))
        assert observed is not None and abs(observed-target)<.001,(prop,observed,target)
        s.log('actual-custom-lite-edit',{'property':prop,'target':target,'nativeDelta':pixel_delta(prev,s.still('custom-real-after-edit'),require=True)})
        s.click('lite-export');m=tid(p,'export-dialog');expect(m).to_be_visible()
        s.screenshot_control('08-custom-lite-export',tid(m,'download-artwork'),'V5 actual same project shared export')
        s.click(m.get_by_role('button',name='关闭',exact=True))
        s.log('actual-song-separate-approvals',{'textRequest':req1,'imageRequest':detail,'actualProject':project['id'],
                'mockScope':'fixed local QA response and independently painted static PNG; no provider inference',
                'readOnlyAssetChecks':validate_blobs(snapshot(p),[art,songfx['low']])})

    def feedback_case(s):
        p=s.p;p.goto(origin);expect(tid(p,'home')).to_be_visible(timeout=45000);s.click('start-creation')
        tid(p,'audio-upload').set_input_files(str(bad_audio))
        # Artifact is independently created invalid input. Actual UI must expose an error.
        alert=p.locator('.mc-create [role="alert"]');expect(alert.first).to_be_visible(timeout=45000)
        s.shot('01-invalid-upload-feedback',alert.first,scope='V2,V5 real invalid file error')
        # Capture actual worker progress if observable. A too-fast machine
        # may finish before screenshot; report it rather than fake progress.
        tid(p,'audio-upload').set_input_files(str(long_audio));progress=tid(p,'analysis-progress')
        try:
            expect(progress).to_be_visible(timeout=3000)
            if progress.is_visible():
                s.shot('01b-real-analysis-progress',progress,scope='V5 real worker analysis progress')
                s.log('analysisProgressObserved',True)
            else:s.log('analysisProgressCapture','UNVERIFIED: worker completed before capture')
        except PWTimeout as exc:
            s.log('analysisProgressCapture',{'status':'UNVERIFIED','reason':str(exc)})
        expect(tid(p,'analysis-result')).to_contain_text('已完成',timeout=180000)
        tid(p,'audio-upload').set_input_files(str(audio));expect(tid(p,'analysis-result')).to_contain_text('已完成',timeout=90000)
        s.shot('02-valid-upload-recovery',tid(p,'analysis-result'),scope='V5 real successful analysis')
        tid(p,'draft-template').select_option('starry-reverie');tid(p,'project-title').fill('QA real feedback')
        s.click('enter-editor');q=s.save();s.ready();s.seek(4.4)
        d=xqa.Driver(p,origin,s.folder,image,audio)
        d.start_dialog('webp',2,30,30,1280,True)
        expect(tid(d.dialog,'export-budget-error')).to_be_visible();expect(tid(d.dialog,'download-artwork')).to_be_disabled()
        s.shot('03-overbudget-rejection',tid(d.dialog,'export-budget-error'),scope='V2,V5 real export budget refusal')
        d.start_dialog('webp',2,30,10,480,True);expect(tid(d.dialog,'export-budget-error')).to_have_count(0)
        before=len(d.downloads);s.click(tid(d.dialog,'download-artwork'))
        expect(tid(d.dialog,'export-progress')).to_be_visible(timeout=30000)
        p.wait_for_function("()=>Number(document.querySelector('[data-testid=export-progress] progress')?.value)>8",timeout=120000)
        s.shot('04-real-export-progress',tid(d.dialog,'export-progress'),scope='V5 actually rendering; not fake progress')
        s.click(tid(d.dialog,'cancel-export'));expect(d.dialog.get_by_role('alert')).to_contain_text('已取消导出，未生成下载。',timeout=60000)
        s.shot('05-actual-cancel-feedback',d.dialog.get_by_role('alert'),scope='V5 actual cancellation feedback')
        p.wait_for_timeout(600);assert len(d.downloads)==before
        d.start_dialog('png');expect(tid(d.dialog,'download-artwork')).to_be_enabled()
        with p.expect_download(timeout=60000) as download:s.click(tid(d.dialog,'download-artwork'))
        file=s.folder/'actual-recovery.png';download.value.save_as(str(file))
        with Image.open(file) as im:assert im.format=='PNG' and im.size==(1920,1080);im.load()
        expect(tid(d.dialog,'export-success')).to_be_visible(timeout=30000)
        s.shot('06-actual-download-complete',tid(d.dialog,'export-success'),scope='V5 real recovered successful output')
        d.close_dialog();assert body(s.save())==body(q)
        s.log('actual feedback completion',{'canceledDownloadCount':0,'recoveryRealDownloadSHA256':digest(file),'projectUnchanged':True})

    def add_key_pair(s,lid,prop,values=(.35,.9),times=(2.,6.)):
        p=s.p;s.select(lid);tid(p,'key-property').select_option(value=prop)
        area,key=prop.split(':');target={'layerId':lid,'area':area,'key':key}
        s.seek(times[0]);s.click('add-keyframe');a=s.save()
        tr=next(t for t in a['tracks'] if t['target']==target);assert len(tr['frames'])==1
        s.click('keyframe-'+tr['frames'][0]['id']);s.set_input('key-value',values[0]);tid(p,'key-easing').select_option('linear')
        s.save();s.seek(times[1]);s.click('add-keyframe');b=s.save()
        tr=next(t for t in b['tracks'] if t['target']==target);assert len(tr['frames'])==2
        s.click('keyframe-'+tr['frames'][1]['id']);s.set_input('key-value',values[1]);q=s.save()
        tr=next(t for t in q['tracks'] if t['target']==target)
        assert [(f['time'],f['value']) for f in tr['frames']]==list(zip(times,values)),tr
        return q
    def text_case(s):
        p=s.p;q=s.new(with_image=True);s.seek(4)
        # Only the uploaded original picture under text; suppress accidental scene if present.
        for l in q['layers']:
            if l['kind']=='scene' and l['visible']:s.click('visibility-'+l['id'])
        s.tools();s.click('add-text');q=s.save();lid=solo(q,'text')['id'];s.select(lid);s.params()
        s.click('lyrics-use-audio-filename');expect(tid(p,'text-content')).to_have_value(audio.name);q=s.save()
        assert layer(q,lid)['text']==audio.name
        s.set_input('text-content','Music of Light\nBy QA Original');q=s.save()
        assert layer(q,lid)['text']=='Music of Light\nBy QA Original'
        # Seed strong legible Latin glyphs and retain actual full range.
        s.set_input('transform-width',1300);s.set_input('transform-height',640);s.set_input('text-fontSize',100)
        s.set_input('text-letterSpacing',0);s.set_input('text-strokeWidth',0);s.set_input('text-shadowBlur',0)
        tid(p,'text-font').select_option('sans');tid(p,'text-weight').select_option('400');tid(p,'text-align').select_option('center')
        s.set_input('text-color','#ffffff');s.set_input('text-stroke','#fd8534');s.set_input('text-shadowColor','#3225f1');s.save()
        fixed=s.still('text-initial')
        params=[('fontSize','text-fontSize',124,'number'),('fontWeight','text-weight','700','select'),
                ('fontFamily','text-font','serif','select'),('color','text-color','#ffd05b','color'),
                ('align','text-align','left','select'),('letterSpacing','text-letterSpacing',15,'number'),
                ('strokeWidth','text-strokeWidth',14,'number'),('stroke','text-stroke','#213cff','color'),
                ('shadowBlur','text-shadowBlur',36,'number'),('shadowColor','text-shadowColor','#ff3e43','color')]
        proofs=[]
        for prop,id,val,kind in params:
            previous=s.save();a=s.still(prop+'-before')
            n=s.count()
            if kind=='select':tid(p,id).select_option(str(val))
            else:s.set_input(id,val)
            b=s.save(previous['revision']+1);actual=layer(b,lid)[prop]
            expected=int(val) if prop=='fontWeight' else val
            assert (actual.lower()==expected.lower() if kind=='color' else actual==expected),(prop,actual,expected)
            s.next_draw(n);after=s.still(prop+'-after')
            record={'property':prop,'value':actual,'beforeRevision':previous['revision'],'afterRevision':b['revision'],'nativeDelta':pixel_delta(a,after,require=True)}
            proofs.append(record);s.log('actual-text-'+prop,record)
        s.screenshot_control('text-all-authored-inspector',tid(p,'text-shadowColor'),'E3 actual text inspector; V5 source UI')
        # Real HTML5 drag from row to row (no manual state write), picture now
        # occludes text. Hidden baseline proves occlusion rather than changing art.
        s.tools();s.select(lid)
        image_layer=next(l for l in s.save()['layers'] if l['kind']=='image');iid=image_layer['id']
        # A full-canvas opaque image is the lower real layer.
        visible=s.still('drag-visible-text');n=s.count();s.click('visibility-'+lid);s.next_draw(n);hidden=s.still('drag-hidden-text')
        n=s.count();s.click('visibility-'+lid);s.next_draw(n);restored=s.still('drag-text-restored');pixel_delta(visible,restored,exact=True)
        baseline=s.save()
        row=p.locator(f'[data-layer-id="{iid}"]');target=p.locator(f'[data-layer-id="{lid}"]')
        expect(row).to_have_attribute('draggable','true')
        row.drag_to(target);moved=s.save(baseline['revision']+1)
        order=[l['id'] for l in moved['layers']];assert order.index(iid)>order.index(lid),(order,iid,lid)
        obscured=s.still('drag-actual-obscured')
        s.log('E1-real-drag-order',{'before':[l['id'] for l in baseline['layers']],'after':order,'nativeOcclusion':pixel_delta(hidden,obscured,exact=True)})
        s.click('undo');undone=s.save(moved['revision']+1);assert body(undone)==body(baseline)
        pixel_delta(visible,s.still('drag-undo-replay'),exact=True)
        if args.quick_visual:
            # User explicitly permitted redundant already-proven outputs to
            # be omitted. X1 is independently proven by actual C1 six-scene
            # PNG four-aspect decoding/preview on an unaffected renderer,
            # actual C2 v07 + JPG gaps and the real C2 E2E authored-text PNG.
            # This newly performed typography/drag test is still complete;
            # mark those *duplicate* optional still downloads unexecuted.
            s.log('E3-extra-all-typography',proofs)
            s.log('four-extra-text-PNG-repeats',{'status':'NOT_RUN_AUTHORIZED_REDUNDANT_VISUAL_OUTPUTS',
                  'preservedActualEvidence':'C1 24 decoded native-matched PNG all aspects; C2 same renderer closure + v07/gaps true actual output + C2 E2E real authored-text PNG. Not claiming new text PNG output in this test.'})
            return
        # Full four PNG text masks and real downloads supplement X1's prior
        # pure-template PNGs to prove all aspects preserve authored text.
        from v10_end_to_end import read_single_static
        for idx,logical in [(0,(1920,1080)),(1,(1440,1440)),(2,(1080,1920)),(3,(1080,1350))]:
            tid(p,'canvas-ratio').select_option(str(idx));s.ready();base=s.save()
            assert (base['canvas']['width'],base['canvas']['height'])==logical
            s.seek(4);shown=s.still(f'png-ratio{idx}-shown');s.tools();n=s.count();s.click('visibility-'+lid);s.next_draw(n);none=s.still(f'png-ratio{idx}-hidden')
            n=s.count();s.click('visibility-'+lid);s.next_draw(n);again=s.still(f'png-ratio{idx}-restored');pixel_delta(shown,again,exact=True)
            # Native actual frame requires meaningful text pixels; independent
            # common grid oracle from the historical export runner (same ≤12).
            with Image.open(shown) as sa,Image.open(none) as na:
                ref=sa.convert('RGB');clean=na.convert('RGB')
            assert pixel_delta(shown,none,require=True)['changedGt2Pixels']>=30
            s.click('export-open');modal=tid(p,'export-dialog');expect(modal).to_be_visible();s.click(tid(modal,'export-format-png'))
            with p.expect_download(timeout=60000) as download:s.click(tid(modal,'download-artwork'))
            file=s.folder/f'actual-text-ratio-{idx}.png';download.value.save_as(str(file));decoded=read_single_static(file,'PNG',logical)
            # Precisely reuse frozen v0.7 coarse <=12 and actual text-mask
            # threshold 38, minimum 30 pixels, visibleMAE+5<hiddenMAE.
            full=xqa.image_oracle(decoded,ref)
            text_proof=xqa.text_oracle(ref,clean,decoded)
            expect(tid(modal,'export-success')).to_be_visible(timeout=30000)
            s.shot(f'png-ratio{idx}-actual-output-status',tid(modal,'export-success'),scope='E3,X1 real text export')
            s.click(modal.get_by_role('button',name='关闭',exact=True))
            s.log('real-author-text-png-'+str(idx),{'format':'PNG','dimensions':logical,'sha256':digest(file),
                     'coarseLiveMAE':full,'textOracle':text_proof})
        s.log('E3-extra-all-typography',proofs)

    def links_case(s):
        p=s.p;q=s.new(with_image=True);s.tools();s.click('effects-tab');s.click('add-dynamic-light')
        q=s.save();lid=next(l['id'] for l in q['layers'] if l.get('effectId')=='dynamic-light')
        s.params();s.select(lid);s.params()
        q=add_key_pair(s,lid,'transform:opacity',(.35,.9),(2.,6.))
        s.select(lid);s.params()
        det=p.locator('.mapping-controls');expect(det.locator('summary')).to_be_visible()
        if not det.evaluate('e=>e.open'):s.click(det.locator('summary'))
        tid(p,'mapping-param').select_option('strength');det.locator('select').nth(1).select_option('energy');det.locator('select').nth(2).select_option('add');det.locator('input[type=range]').fill('0.5')
        s.click('apply-audio-mapping');q=s.save()
        tr=[x for x in q['tracks'] if x['target']['layerId']==lid];mp=[x for x in q['audioMappings'] if x['target']['layerId']==lid]
        assert len(tr)==len(mp)==1 and tr[0]['target']=={'layerId':lid,'area':'transform','key':'opacity'} and mp[0]['target']=={'layerId':lid,'area':'param','key':'strength'}
        assert mp[0]['amount']==.5 and mp[0]['mode']=='add' and mp[0]['feature']=='energy'
        s.seek(4);before=s.still('real-linked-layer-before');q=s.save()
        s.click('remove-layer');deleted=s.save(q['revision']+1)
        assert not any(l['id']==lid for l in deleted['layers'])
        assert not any(a['target']['layerId']==lid for a in deleted['tracks']+deleted['audioMappings'])
        gone=s.still('real-linked-layer-deleted');change=pixel_delta(before,gone,require=True)
        s.click('undo');restored=s.save(deleted['revision']+1)
        assert body(restored)==body(q)
        again=s.still('real-linked-layer-one-undo');same=pixel_delta(before,again,exact=True)
        s.log('E5-single-deletion-removes-track-and-mapping',{'layerId':lid,'track':tr[0],'mapping':mp[0],'originalAssets':validate_blobs(snapshot(p),[image,audio]),
             'beforeRevision':q['revision'],'deletedRevision':deleted['revision'],'restoredRevision':restored['revision'],
             'nativeDeletionDelta':change,'nativeUndoReplay':same,'sameCompleteProjectExceptRevision':True})

    def transport_case(s,scene):
        p=s.p;q=s.new(scene=scene);lid=solo(q,'scene')['id'];assert solo(q,'scene')['templateId']==scene
        assets=validate_blobs(snapshot(p),[audio])
        s.seek(2)
        def clock():return p.evaluate('()=>window.__museV09NativeProbe.samplingClock()')
        assert not clock()['available']
        s.click('play-pause');expect(tid(p,'play-pause')).to_have_attribute('aria-label','暂停')
        p.wait_for_function("()=>window.__museV09NativeProbe.samplingClock().available")
        first=clock();t0=s.time()
        p.wait_for_function("t=>Number(document.querySelector('[data-testid=timeline-seek]').value)>t+.3",arg=t0,timeout=20000)
        progressing=clock();assert first['sourceId']==progressing['sourceId'] and progressing['logicalMediaTime']>first['logicalMediaTime']
        s.click('play-pause');expect(tid(p,'play-pause')).to_have_attribute('aria-label','播放')
        pause_time=s.time();paused_a=s.still('transport-paused-a');p.wait_for_timeout(450);paused_b=s.still('transport-paused-b')
        assert abs(s.time()-pause_time)<.003 and not clock()['available']
        frozen=pixel_delta(paused_a,paused_b,exact=True)
        s.click('play-pause');expect(tid(p,'play-pause')).to_have_attribute('aria-label','暂停')
        p.wait_for_function("()=>window.__museV09NativeProbe.samplingClock().available")
        resume=clock();r0=s.time()
        p.wait_for_function("t=>Number(document.querySelector('[data-testid=timeline-seek]').value)>t+.3",arg=r0,timeout=20000)
        resume_later=clock();assert resume['sourceId']==resume_later['sourceId'] and resume_later['logicalMediaTime']>resume['logicalMediaTime']
        # Resume starts from the actual paused logical marker (software source
        # offset only; do not reinterpret as physical A/V ≤80ms).
        assert abs(resume['nativeStart']['offset']-pause_time)<.03,(resume['nativeStart'],pause_time)
        s.click('play-pause');expect(tid(p,'play-pause')).to_have_attribute('aria-label','播放')
        s.log('T4-real-native-pause-and-resume',{'scene':scene,'actualAudioAssetHashes':assets,'first':first,'progressing':progressing,
                  'pausePlayhead':pause_time,'pausedNativeDelta':frozen,'resume':resume,'resumeLater':resume_later,
                  'softwareLogicalClockOnly':True})
        tid(p,'reduce-motion').check();s.ready()
        s.seek(2);reduced_a=s.still('reduced-intrinsic-time-a');s.seek(6);reduced_b=s.still('reduced-intrinsic-time-b')
        intrinsic=pixel_delta(reduced_a,reduced_b,exact=True)
        s.seek(2);pixel_delta(reduced_a,s.still('reduced-intrinsic-A-return'),exact=True)
        authored=add_key_pair(s,lid,'transform:opacity',(.35,.9),(2.,6.))
        assert solo(authored,'scene')['id']==lid;expect(tid(p,'reduce-motion')).to_be_checked()
        s.seek(2);key1=s.still('reduced-authored-key-a');s.seek(6);key2=s.still('reduced-authored-key-b')
        change=pixel_delta(key1,key2,require=True)
        s.seek(2);again=s.still('reduced-authored-key-a-return');replay=pixel_delta(key1,again,exact=True)
        s.shot('reduced-authored-real-editor',scope='T4 actual reduced scene still permits authored keyframes')
        s.log('T4-reduced-intrinsic-free-author-keyframes',{'scene':scene,'baseReducedFreeze':intrinsic,'authoredTrack':next(t for t in authored['tracks'] if t['target']['layerId']==lid),
                  'authoredActualDelta':change,'deterministicReplay':replay})

    try:
        with sync_playwright() as pw:
            flags=['--no-sandbox']+(['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'] if args.software_gl else [])
            browser=pw.chromium.launch(headless=not args.headed,executable_path=args.chromium,args=flags)
            result['browserVersion']=browser.version
            for name in chosen:
                spec=CASES[name];folder=out/name;folder.mkdir();mobile=spec['viewport'][0]==390
                rec={'id':name,'kind':spec['kind'],'status':'RUNNING','viewport':spec['viewport'],'actualTouchEmulation':mobile}
                result['cases'].append(rec);flush();print('START',name,flush=True)
                mock=songqa.Mock(origin) if spec['kind']=='song' else None
                ctx=browser.new_context(viewport={'width':spec['viewport'][0],'height':spec['viewport'][1]},device_scale_factor=1,
                                        is_mobile=mobile,has_touch=mobile,locale='zh-CN',reduced_motion='no-preference',
                                        accept_downloads=True,service_workers='block')
                if spec['kind']=='transport':ctx.add_init_script(path=str(Path(__file__).with_name('v09_native_probe.js')))
                unexpected=[];errors=[];console=[]
                def gate(route):
                    req=route.request;u=urlparse(req.url)
                    if u.scheme in ('data','blob','about'):return route.continue_()
                    exact=f'{u.scheme}://{u.netloc}'
                    if exact==origin and req.method in ('GET','HEAD'):return route.continue_()
                    if mock and exact==mock.origin and u.path in (songqa.TEXT_PATH,songqa.IMAGE_PATH) and not u.query and req.method in ('OPTIONS','POST'):
                        return route.continue_()
                    unexpected.append({'url':req.url,'method':req.method});return route.abort('blockedbyclient')
                ctx.route('**/*',gate);pg=ctx.new_page();pg.set_default_timeout(45000)
                pg.on('pageerror',lambda e:errors.append(str(e)))
                pg.on('console',lambda m:console.append({'type':m.type,'text':m.text}) if m.type in ('warning','error') else None)
                s=Session(pg,folder,mobile,rec);start=time.monotonic()
                try:
                    {'view':view_case,'song':lambda s:song_case(s,mock),'feedback':feedback_case,
                     'text':text_case,'links':links_case,'transport':lambda s:transport_case(s,spec['scene'])}[spec['kind']](s)
                    assert not unexpected and not errors,(unexpected,errors)
                    shader_errors=[m for m in console if re.search(r'WebGLProgram|shader compilation|GL_INVALID_OPERATION|shader error',m['text'],re.I)]
                    assert not shader_errors,shader_errors
                    rec['consoleErrorReview']='PENDING_MANUAL_REVIEW' if any(m['type']=='error' for m in console) else 'NONE_OBSERVED'
                    if mock:rec['actualMockRequests']=mock.safe_log()
                    if tid(pg,'editor').count() or tid(pg,'lite-studio').count():
                        rec['actualRenderer']=perf.get_quality_renderer(pg)
                    rec['status']='PASS_CAPTURE_REQUIRES_MANUAL_REVIEW'
                except Exception as e:
                    rec['status']='FAIL';rec['reason']=str(e);rec['traceback']=traceback.format_exc()
                    try:pg.screenshot(path=str(folder/'actual-failure.png'))
                    except Exception:pass
                    if mock:rec['actualMockRequests']=mock.safe_log()
                    print('FAIL',name,str(e),flush=True)
                finally:
                    rec['unexpectedRequests']=unexpected;rec['pageErrors']=errors;rec['consoleWarningsErrors']=console
                    rec['elapsedSeconds']=time.monotonic()-start
                    ctx.close()
                    if mock:mock.close()
                    flush();print('END',name,rec['status'],flush=True)
            browser.close()
    finally:
        server.shutdown();server.server_close();thread.join(timeout=10)
        after=freeze_manifest(dist);result['distUnchanged']=after==frozen
        result['counts']={key:sum(r['status']==key for r in result['cases']) for key in ('PASS_CAPTURE_REQUIRES_MANUAL_REVIEW','FAIL','RUNNING')}
        all_pass=result['counts']['PASS_CAPTURE_REQUIRES_MANUAL_REVIEW']==len(chosen) and after==frozen
        result['status']=('QUICK_CAPTURE_PENDING_MANUAL_REVIEW' if args.quick_visual else 'FULL_CAPTURE_PENDING_MANUAL_REVIEW' if len(chosen)==len(CASES) else 'PARTIAL_CAPTURE_PENDING_MANUAL_REVIEW') if all_pass else 'FAIL_OR_INCOMPLETE'
        flush()
        lines=[]
        for file in sorted(out.rglob('*')):
            if file.is_file() and file.name!='evidence-manifest.sha256':lines.append(digest(file)+'  '+str(file.relative_to(out)))
        (out/'evidence-manifest.sha256').write_text('\n'.join(lines)+'\n')
    return 0 if result['status'].endswith('PENDING_MANUAL_REVIEW') else 1

def self_test():
    from tempfile import TemporaryDirectory
    assert len(CASES)==16 and len(VIEWS)==5 and len(SCENES)==6
    with TemporaryDirectory() as t:
        d=Path(t);p=d/'manifest.sha256';p.write_text('1'*64+'  assets/app.js\n'+'2'*64+'  index.html\n')
        assert manifest_read(p)=={'assets/app.js':'1'*64,'index.html':'2'*64}
        j=d/'manifest.json';write_json(j,manifest_read(p));assert manifest_read(p)==manifest_read(j)
    assert canonical(.8)=='0.8' and canonical(.35)=='0.35'
    print(json.dumps({'status':'PURE_CPU_ORACLE_SELF_TEST_PASS_NOT_PRODUCT','score':None,'browserStarted':False,'plannedCases':len(CASES)}))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    mode=p.add_mutually_exclusive_group(required=True);mode.add_argument('--plan-only',action='store_true');mode.add_argument('--self-test',action='store_true');mode.add_argument('--execute',action='store_true')
    p.add_argument('--dist',type=Path);p.add_argument('--manifest',type=Path);p.add_argument('--candidate');p.add_argument('--commit')
    p.add_argument('--expect-js');p.add_argument('--expect-css');p.add_argument('--chromium');p.add_argument('--software-gl',action='store_true')
    p.add_argument('--headed',action='store_true');p.add_argument('--output',type=Path);p.add_argument('--only',nargs='+',choices=list(CASES))
    p.add_argument('--quick-visual',action='store_true',help='User-authorized duplicate viewport interaction/screenshot omission only; retain actual five-viewport visual cells, both modes, both main ratios, real assistant/export and basic editing. Never marks skipped steps PASS.')
    a=p.parse_args()
    if a.plan_only:print(json.dumps(timing_plan(),ensure_ascii=False,indent=2));return 0
    if a.self_test:self_test();return 0
    for name in ('dist','manifest','candidate','commit','expect_js','expect_css','chromium','output'):
        if not getattr(a,name):p.error('--'+name.replace('_','-')+' required with --execute')
    if not re.fullmatch(r'[0-9a-f]{40}',a.commit) or not SHA.fullmatch(a.expect_js) or not SHA.fullmatch(a.expect_css):
        p.error('exact candidate commit and entry SHA256 required')
    return run(a)
if __name__=='__main__':raise SystemExit(main())
