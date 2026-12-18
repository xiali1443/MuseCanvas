#!/usr/bin/env python3
"""Independent real Lite/Pro same-project UI QA. Plan mode never opens browser.

All operations through public UI, native canvas readback, read-only IndexedDB
and actual downloaded project/media bytes. No app internals or mock renderer.
"""
from __future__ import annotations
import argparse,base64,copy,functools,hashlib,http.server,json,sys,threading,time,traceback,re,urllib.parse
from pathlib import Path
from PIL import Image
import numpy as np
import v06_song_ai_qa as songqa
from storage_evidence import snapshot,validate_blobs
from browser_evidence import freeze_manifest
from v06_song_ai_qa import (
    audio_fixture,image_fixture,freeze_hashes,file_sha,require_changed,require_same,
    same_content,near,tid,QuietStatic,DEFAULT_TEMPLATES,
)
sys.path.insert(0,str(Path(__file__).parents[1]/'acceptance'))
from project_bundle_oracle import parse as parse_bundle

GROUPS={
 'workflow':[
   ('L01','Default Pro, select Lite at home, switch creation mode twice preserving selected real PCM and draft title'),
   ('L02','Real Lite editor with single native canvas, same selected template/local PCM, no professional panels'),
   ('L03','Real playback, seek, mute, reduce motion; switch Pro pauses but retains position and original project state'),
   ('L04','Scene replacement confirmation cancel leaves unchanged; explicit confirm changes one actual scene, other layers retained; one Undo/Redo'),
   ('L05','Quick add actual effect (no duplicate), edit actual slider, actual frame change, single Undo/Redo across modes'),
   ('L06','Author actual Pro keyframes and audio mapping; switch Lite hides protected bound fields, keeps exact tracks/mappings/inactive+locked layers'),
   ('L07','Repeated Lite/Pro remounts maintain same project/revision/saved content/time/frame; shared Undo/Redo history'),
 ],
 'keyboard':[
   ('K01','Lite pending title Ctrl+S preserves exact raw text/selection/no revision; Enter and Tab commit once; real save-button focus restored, Ctrl+Z/Shift+Z without re-focusing traverses same Pro-origin history'),
 ],
 'custom':[
   ('C01','Real song-local recipe uses own image; Lite creates actual image project, source guarded against default replacement, original audio retained'),
   ('C02','Actual Pro/Lite transitions and edits protect generated/custom image, mapping/IDs, real portable and refresh same project'),
 ],
 'generated':[
   ('G01','Actual Lite mode text+image loopback mock double consent, actual returned PNG+same song+editable effects, source protected across modes'),
 ],
 'export':[
   ('E01','Lite default WebP with 5s shortcut; actual independently decoded animation, multiple unique frames, no advanced controls'),
   ('E02','Actual PNG and shared portable, explicit HTML audio consent off, close returns Lite, Pro exposes advanced settings'),
 ],
 'mobile':[
   ('M01','390x844 touch Lite controls and single actual canvas reachable no horizontal overflow, mobile resize/ratio persists cross-mode'),
 ],
}

class Harness:
    def __init__(self,page,origin,out,fixture,context,mock):
        self.page=page;self.origin=origin;self.out=out;self.fx=fixture;self.context=context;self.mock=mock
        self.lite=tid(page,'lite-studio');self.pro=tid(page,'editor')
    def L(self,id):return tid(self.lite,'lite-'+id)
    def P(self,id):return tid(self.pro,id)
    def container(self):
        return self.lite if self.lite.count() else self.pro
    def project(self,rev=None,timeout=40):
        until=time.monotonic()+timeout;latest=None
        while time.monotonic()<until:
            st=snapshot(self.page)
            if len(st['heads'])==1:
                h=st['heads'][0]
                row=next((r for r in st['revisions'] if r['id']==h['id'] and r['revision']==h['revision']),None)
                if row:
                    latest=row['project']
                    if rev is None or latest['revision']>=rev:
                        if rev is not None:assert latest['revision']==rev,(rev,latest['revision'])
                        return latest
            self.page.wait_for_timeout(110)
        raise AssertionError(('real IDB head not reached',rev,latest['revision'] if latest else None))
    def ready(self,mode):
        loc=self.lite if mode=='lite' else self.pro
        expect(loc).to_be_visible(timeout=45000);expect(self.pro if mode=='lite' else self.lite).to_have_count(0)
        expect(loc.locator('.live-canvas-host')).to_have_attribute('data-render-ready','true',timeout=45000)
        expect(tid(loc,'live-canvas')).to_be_visible(timeout=45000)
        # This excludes duplicate active renderers. Other home/demo and dialogs
        # must not remain mounted with hidden canvases during editor use.
        expect(tid(self.page,'live-canvas')).to_have_count(1)
        return loc
    def save(self,rev=None):
        btn=self.L('save') if self.lite.count() else self.P('save-project')
        status=self.L('save-status') if self.lite.count() else self.P('save-status')
        expect(btn).to_be_enabled(timeout=45000);btn.click()
        expect(status).to_contain_text('已保存',timeout=45000)
        p=self.project(rev)
        if self.lite.count():
            expect(self.lite).to_have_attribute('data-project-id',p['id'])
            expect(self.lite).to_have_attribute('data-revision',str(p['revision']))
        assert len(snapshot(self.page)['heads'])==1
        return p
    def seek(self,t):
        node=self.L('seek') if self.lite.count() else self.P('timeline-seek')
        node.fill(format(t,'g'));self.page.wait_for_timeout(180);near(float(node.input_value()),t,.003)
    def current_time(self):
        return float((self.L('seek') if self.lite.count() else self.P('timeline-seek')).input_value())
    def still(self,name,t=None):
        self.ready('lite' if self.lite.count() else 'pro')
        if t is not None:self.seek(t)
        canvas=tid(self.container(),'live-canvas');last=None
        for _ in range(30):
            x=canvas.evaluate('c=>({w:c.width,h:c.height,png:c.toDataURL("image/png")})')
            assert min(x['w'],x['h'])>=32 and x['png'].startswith('data:image/png;base64,')
            if x==last:break
            last=x;self.page.wait_for_timeout(80)
        else:raise AssertionError('actual paused framebuffer unstable')
        p=self.out/(name+'.png');p.write_bytes(base64.b64decode(x['png'].split(',',1)[1]))
        with Image.open(p) as im:assert im.size==(x['w'],x['h']) and im.format=='PNG' and np.std(np.asarray(im.convert('RGB'),dtype=float))>5
        return p
    def screenshot(self,name):self.page.screenshot(path=str(self.out/(name+'.png')),full_page=True)
    def open_creation(self,mode='lite',song=True,template='luminous-reef',title='QA Lite real project',image=False):
        self.page.goto(self.origin);expect(tid(self.page,'home')).to_be_visible(timeout=30000)
        expect(tid(self.page,'mode-pro')).to_have_attribute('aria-pressed','true')
        tid(self.page,'mode-'+mode).click();expect(tid(self.page,'mode-'+mode)).to_have_attribute('aria-pressed','true')
        tid(self.page,'start-creation').click();expect(tid(self.page,'creation')).to_have_attribute('data-creation-mode',mode)
        if song:
            tid(self.page,'audio-upload').set_input_files(str(self.fx['audio']))
            expect(tid(self.page,'analysis-result')).to_contain_text('已完成',timeout=60000)
        if image:
            tid(self.page,'image-upload').set_input_files(str(self.fx['image']))
            expect(self.page.locator('.material-photo')).to_be_visible(timeout=30000)
        else:tid(self.page,'draft-template').select_option(template)
        tid(self.page,'project-title').fill(title);tid(self.page,'project-title').press('Tab')
    def enter(self,mode='lite'):
        tid(self.page,'enter-editor').click();self.ready(mode);return self.save()
    def switch(self,mode,preserve_time=True):
        before=self.current_time()
        if mode=='pro':self.L('switch-pro').click()
        else:self.P('pro-switch-lite').click()
        self.ready(mode)
        after=self.current_time()
        if preserve_time:near(after,before,.012)
        play=self.L('play') if mode=='lite' else self.P('play-pause')
        expect(play).to_have_attribute('aria-label','播放')
        return {'timeBefore':before,'timeAfter':after}
    def undo(self,old):
        (self.L('undo') if self.lite.count() else self.P('undo')).click();return self.save(old['revision']+1)
    def redo(self,old):
        (self.L('redo') if self.lite.count() else self.P('redo')).click();return self.save(old['revision']+1)
    def select_pro(self,id):
        self.P('layer-'+id).click();expect(self.P('layer-'+id)).to_have_attribute('aria-pressed','true')
    def portable(self,name):
        b=self.L('download') if self.lite.count() else self.P('download-project')
        with self.page.expect_download(timeout=60000) as x:b.click()
        p=self.out/(name+'.musecanvas');x.value.save_as(str(p));return parse_bundle(p),p
    def open_lite_export(self,fmt=None):
        if fmt:self.L('export-format').select_option(fmt)
        self.L('export').click();m=tid(self.page,'export-dialog');expect(m).to_be_visible()
        return m
    def close_export(self,m):
        m.get_by_role('button',name='关闭',exact=True).click();expect(m).not_to_be_visible()
        expect(self.L('export')).to_be_focused()
    def delta_revision(self,previous):
        p=self.save(previous['revision']+1);assert p['id']==previous['id'];return p

def coarse(a,b):
    with Image.open(a) as x,Image.open(b) as y:
        assert abs(x.width/x.height-y.width/y.height)<.05,(x.size,y.size)
        sz=(128,max(40,round(128*x.height/x.width)))
        p=np.asarray(x.convert('RGB').resize(sz,Image.Resampling.BOX),dtype=np.float32)
        q=np.asarray(y.convert('RGB').resize(sz,Image.Resampling.BOX),dtype=np.float32)
    m=float(np.mean(abs(p-q)));assert m<12,m
    return {'coarseRgbMae':m,'grid':sz}

def one(p,kind,key=None,value=None):
    rows=[l for l in p['layers'] if l['kind']==kind and (key is None or l.get(key)==value)]
    assert len(rows)==1,(kind,key,value,len(rows))
    return rows[0]
def changed_only(p,q,mutator):
    expected=copy.deepcopy(p);mutator(expected);same_content(expected,q)
def select_lite(d,id):
    x=d.L('layer-select');expect(x).to_be_visible();x.select_option(id);expect(x).to_have_value(id)
def add_lite_fx(d,p,fx):
    d.L('add-'+fx).click();q=d.delta_revision(p)
    assert len(q['layers'])==len(p['layers'])+1 and q['layers'][:-1]==p['layers']
    l=one(q,'effect','effectId',fx);assert l['visible'] and not l['locked'];return q,l

def run_workflow(d,done):
    d.open_creation(title='QA Lite preserve draft',template='luminous-reef')
    for mode in ('pro','lite'):
        tid(d.page,'create-switch-mode').click();expect(tid(d.page,'creation')).to_have_attribute('data-creation-mode',mode)
        expect(tid(d.page,'analysis-result')).to_contain_text('已完成')
        expect(tid(d.page,'project-title')).to_have_value('QA Lite preserve draft')
        expect(tid(d.page,'draft-template')).to_have_value('luminous-reef')
    done('L01',{'creationModeTransitionsPreservedDraft':True})
    p=d.enter();assert p['revision']==0 and p['audioAssetId'] and one(p,'scene')['templateId']=='luminous-reef'
    near(p['duration'],30,.001)
    assets=validate_blobs(snapshot(d.page),[d.fx['audio']]);fixed=d.still('lite-initial',5.0);d.screenshot('lite-initial-ui')
    expect(d.P('key-property')).to_have_count(0)
    scene_opts=d.L('scene').locator('option').evaluate_all('o=>o.map(v=>v.value)')
    assert set(scene_opts)==set(DEFAULT_TEMPLATES),scene_opts
    done('L02',{'id':p['id'],'revision':p['revision'],'realPresetFrameSHA':file_sha(fixed),'actualAssetHashes':assets,'oneLiveCanvas':True})
    # Transport, local motion and no content changes. Native PCM provides
    # timeline movement, not a claim of physical listening or hardware latency.
    d.L('mute').click();expect(d.L('mute')).to_have_attribute('aria-pressed','true')
    d.L('mute').click();expect(d.L('mute')).to_have_attribute('aria-pressed','false')
    d.L('reduce-motion').check();expect(d.L('reduce-motion')).to_be_checked()
    r1=d.still('lite-reduced-a',6.1);r2=d.still('lite-reduced-b',9.2);reduced=require_same(r1,r2)
    d.L('reduce-motion').uncheck();d.seek(5);d.L('play').click()
    expect(d.L('play')).to_have_attribute('aria-label','暂停');d.page.wait_for_timeout(900)
    moving=d.current_time();assert moving>5.2,moving
    d.L('switch-pro').click();d.ready('pro');expect(d.P('play-pause')).to_have_attribute('aria-label','播放')
    held=d.current_time();d.page.wait_for_timeout(500);near(d.current_time(),held,.012);assert held>=moving
    assert d.save(p['revision'])==p
    d.seek(5);pro_frame=d.still('pro-same-original');cross=coarse(fixed,pro_frame)
    d.switch('lite');assert d.save(p['revision'])==p
    done('L03',{'actualPlayingTime':moving,'pausedAtSwitch':held,'reducedActualPixels':reduced,'sameProject':True,'crossModePixels':cross})
    p,fx=add_lite_fx(d,p,'fireflies')
    old=one(p,'scene')
    # No state mutation before explicit confirm, including cancel.
    scene=d.L('scene');scene.select_option('bloom-within');expect(d.L('scene-confirm')).to_be_visible()
    assert d.project(p['revision'])==p
    d.L('scene-cancel').click();expect(scene).to_have_value('luminous-reef');assert d.save(p['revision'])==p
    before=d.still('before-scene-change',5.0)
    scene.select_option('bloom-within');d.L('scene-confirm').click();q=d.delta_revision(p)
    new=one(q,'scene');assert new['id']==old['id'] and new['templateId']=='bloom-within'
    assert one(q,'effect','effectId','fireflies')==fx and q['assets']==p['assets']
    after=d.still('after-scene-change',5.0);delta=require_changed(before,after)
    u=d.undo(q);same_content(p,u);require_same(before,d.still('scene-change-undone',5.0))
    r=d.redo(u);same_content(q,r);require_same(after,d.still('scene-change-redone',5.0))
    done('L04',{'cancelUnchanged':True,'explicitConfirmRealScene':new['templateId'],'sceneNativeChange':delta,'otherLayersPreserved':True,'singleUndoRedo':True})
    p=r
    # Existing quick effect selects, does not create a phantom/duplicate.
    d.L('add-fireflies').click();assert d.save(p['revision'])==p
    select_lite(d,fx['id']);slider=d.L('param-strength');expect(slider).to_be_visible()
    before=d.still('lite-slider-base',11.0);slider.fill('0.8');q=d.delta_revision(p)
    changed_only(p,q,lambda v:next(l for l in v['layers'] if l['id']==fx['id'])['params'].update({'strength':.8}))
    frame=d.still('lite-slider-edited',11.0);visible=require_changed(before,frame)
    d.switch('pro');u=d.undo(q);same_content(p,u);d.switch('lite');r=d.redo(u);same_content(q,r)
    restored=require_same(frame,d.still('lite-cross-history-restored',11.0))
    done('L05',{'duplicateNoMutation':True,'actualEditableStrength':.8,'frameDelta':visible,'sameHistoryAcrossModes':restored})
    p=r;d.switch('pro');d.select_pro(fx['id'])
    # Author explicit numeric keyframes by normal Pro timeline.
    d.seek(3.0);d.P('key-property').select_option('param:speed');d.P('add-keyframe').click();q=d.delta_revision(p)
    track=next(t for t in q['tracks'] if t['target']=={'layerId':fx['id'],'area':'param','key':'speed'})
    assert len(track['frames'])==1 and track['frames'][0]['time']==3
    d.seek(9.0);d.P('add-keyframe').click();q2=d.delta_revision(q)
    tr=next(t for t in q2['tracks'] if t['id']==track['id'])
    assert len(tr['frames'])==2 and tr['frames'][1]['time']==9
    fid=tr['frames'][1]['id'];d.P('keyframe-'+fid).click();d.P('key-value').fill('1.6');d.P('key-value').press('Tab');q3=d.delta_revision(q2)
    tr=next(t for t in q3['tracks'] if t['id']==track['id']);near(tr['frames'][1]['value'],1.6,.001)
    details=d.page.locator('.mapping-controls')
    if not details.evaluate('el=>el.open'):details.locator('summary').click()
    d.P('mapping-param').select_option('strength')
    details.locator('select').nth(1).select_option('low')
    details.locator('select').nth(2).select_option('add')
    details.locator('input[type=range]').fill('0.15')
    d.P('apply-audio-mapping').click();q4=d.delta_revision(q3)
    m=next(v for v in q4['audioMappings'] if v['target']=={'layerId':fx['id'],'area':'param','key':'strength'})
    assert m['feature']=='low' and m['mode']=='add';near(m['amount'],.15,.001)
    # Create a second overlay then lock it in Pro; Lite must not expose it
    # for destructive edits, while actual layer and all content remain.
    if not d.P('add-dynamic-light').is_visible():d.P('effects-tab').click()
    expect(d.P('add-dynamic-light')).to_be_visible();d.P('add-dynamic-light').click()
    q5=d.delta_revision(q4);locked=one(q5,'effect','effectId','dynamic-light')
    d.P('lock-'+locked['id']).click();q6=d.delta_revision(q5)
    assert one(q6,'effect','effectId','dynamic-light')['locked']
    d.seek(6.0);before=d.still('pro-bound-before')
    d.switch('lite');assert d.save(q6['revision'])==q6
    select_lite(d,fx['id']);expect(d.L('param-speed')).to_have_count(0);expect(d.L('param-strength')).to_have_count(0)
    options=d.L('layer-select').locator('option').evaluate_all('ns=>ns.map(n=>n.value)');assert locked['id'] not in options
    expect(d.L('add-dynamic-light')).to_be_disabled()
    after=d.still('lite-bound');cmp=coarse(before,after)
    done('L06',{'actualTrack':tr,'actualMapping':m,'boundLiteControlsAbsent':True,'lockedLayerExcluded':True,'allAdvancedContentSame':True,'actualSameVisual':cmp})
    p=q6
    replay=[]
    for mode in ('pro','lite','pro','lite'):
        timer=d.switch(mode);q=d.save(p['revision']);assert q==p
        picture=d.still('switch-'+mode+'-'+str(len(replay)));replay.append({**timer,**coarse(after,picture)})
    # Shared history last authoritative change was lock; Pro Undo and Lite
    # Redo may not fork an alternative project.
    d.switch('pro');u=d.undo(p);same_content(q5,u)
    d.switch('lite');r=d.redo(u);same_content(p,r)
    assert len(snapshot(d.page)['heads'])==1
    final=require_same(after,d.still('last-lite-same'));bundle,_=d.portable('lite-workflow-project')
    assert bundle['manifest']['project']==r
    done('L07',{'singleHead':True,'singleHistory':True,'nativeSameAfterRoundtrip':final,'switches':replay,'actualPortableSHA':bundle['sha256']})

def run_keyboard(d,done):
    original='QA keyboard original'
    pro_title='QA title authored in Pro'
    enter_title='QA Lite pending then Enter'
    tab_title='QA Lite title committed by Tab'
    d.open_creation(mode='pro',title=original)
    base=d.enter('pro')
    assert base['title']==original
    # Create an authoritative earlier transaction in the PRO workspace.
    pro=d.pro.get_by_role('textbox',name='作品名称',exact=True)
    expect(pro).to_be_visible()
    pro.fill(pro_title);pro.press('Tab')
    p=d.delta_revision(base)
    changed_only(base,p,lambda value:value.update(title=pro_title))
    d.switch('lite');assert d.save(p['revision'])==p
    title=d.L('title');expect(title).to_have_value(pro_title)

    # A genuinely uncommitted browser field, including a selection:
    # Ctrl+S is handled by the actual workspace and must not commit or erase
    # this pending edit (or summon browser save-page).
    title.click();title.fill(enter_title)
    title.press('Home');title.press('Shift+End')
    selection=title.evaluate('el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]')
    assert selection[0]==0 and selection[1]==len(enter_title),selection
    d.page.keyboard.press('Control+s')
    expect(d.lite.get_by_role('alert').filter(has_text='先完成当前字段输入')).to_be_visible()
    expect(title).to_be_focused()
    expect(title).to_have_value(enter_title)
    assert title.evaluate('el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]')==selection
    # Survive the normal deferred autosave period; inspect actual IDB rather
    # than clicking the save button, which would blur/commit the draft.
    d.page.wait_for_timeout(1150)
    expect(title).to_have_value(enter_title)
    assert title.evaluate('el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]')==selection
    expect(d.lite).to_have_attribute('data-revision',str(p['revision']))
    assert d.project(p['revision'])==p
    d.screenshot('lite-pending-title-ctrl-s')

    # Enter should commit once even though it can also blur the input and
    # produce a normal change event. Tab should commit once as well.
    title.press('Enter')
    p2=d.project(p['revision']+1)
    changed_only(p,p2,lambda value:value.update(title=enter_title))
    expect(title).to_have_value(enter_title)
    title.fill(tab_title);title.press('Tab')

    # Real mouse click, without programmatically focusing its target; async
    # persistence may briefly disable this focused button. Finished save must
    # restore it, not leave document.body as the focus target. No subsequent
    # locator clicks or .focus() allowed until all shortcut witnesses below.
    save=d.L('save');expect(save).to_be_enabled(timeout=30000);save.click()
    expect(d.L('save-status')).to_contain_text('已保存',timeout=45000)
    expect(save).to_be_focused(timeout=30000)
    p3=d.project(p2['revision']+1)
    changed_only(p2,p3,lambda value:value.update(title=tab_title))
    expect(d.lite).to_have_attribute('data-revision',str(p3['revision']))
    expect(title).to_have_value(tab_title)
    def focused():
        return d.page.evaluate("""()=>({testId:document.activeElement?.getAttribute('data-testid'),inLite:!!document.activeElement?.closest('.lite-studio')})""")
    original_focus=focused();assert original_focus=={'testId':'lite-save','inLite':True},original_focus

    # Test actual history from the current toolbar focus, including the title
    # created in the Pro mode. No re-focus before either Undo or Redo; verify
    # each in-memory DOM revision and title synchronously so autosave isn't
    # mistakenly needed to infer the individual distinct steps.
    keys=[('Control+z',enter_title),('Control+z',pro_title),('Control+z',original),
          ('Control+Shift+z',pro_title),('Control+Shift+z',enter_title),('Control+Shift+z',tab_title)]
    witness=[]
    for offset,(key,expected) in enumerate(keys,1):
        before=focused()
        assert before['testId']=='lite-save' and before['inLite'],('focus lost with no refocus',before,key)
        d.page.keyboard.press(key)
        expect(title).to_have_value(expected,timeout=3000)
        rev=p3['revision']+offset
        expect(d.lite).to_have_attribute('data-project-id',base['id'])
        expect(d.lite).to_have_attribute('data-revision',str(rev))
        witness.append({'key':key,'actualTitle':title.input_value(),'revision':rev,'focusBefore':before,'focusAfter':focused()})
    final=d.project(p3['revision']+len(keys))
    same_content(p3,final)
    assert len(snapshot(d.page)['heads'])==1
    d.switch('pro')
    expect(d.pro.get_by_role('textbox',name='作品名称',exact=True)).to_have_value(tab_title)
    assert d.save(final['revision'])==final
    done('K01',{'uncommittedCtrlSExactDraftAndSelectionRetained':True,'noPendingSaveOrRevision':True,
        'enterCommittedExactlyOne':p2['revision'],'tabCommittedExactlyOne':p3['revision'],
        'saveFocusRestored':original_focus,'noRefocusShortcutWitnesses':witness,
        'sameIDSharedProHistoryAndFinalPersistedRevision':final['revision']})

def run_custom(d,done):
    d.open_creation(title='QA custom source',song=True)
    tid(d.page,'song-visual-open').click()
    dialog=tid(d.page,'song-visual-dialog');expect(dialog).to_be_visible()
    tid(dialog,'song-visual-local-plan').click();expect(tid(dialog,'song-visual-recipe')).to_be_visible()
    expect(tid(dialog,'song-visual-plan-source')).to_contain_text('本地规则')
    tid(dialog,'song-visual-local-upload').set_input_files(str(d.fx['image']))
    expect(tid(dialog,'song-visual-preview')).to_be_visible()
    expect(tid(dialog,'song-visual-image-source')).to_contain_text('用户选择的本地图片')
    tid(dialog,'song-visual-apply').click();d.ready('lite');p=d.save()
    assert p['revision']==1 and one(p,'image') and p['audioMappings'] and p['audioAssetId']
    hashes=validate_blobs(snapshot(d.page),[d.fx['audio'],d.fx['image']])
    expect(d.L('custom-source')).to_contain_text('自定义图像');expect(d.L('scene')).to_have_count(0)
    frame=d.still('lite-song-local-image',11.0)
    done('C01',{'sameSongRecipeImage':True,'sourceGuard':True,'actualFrameSHA':file_sha(frame),'assets':hashes})
    # A legitimate independent lite overlay can be edited without flattening
    # the preexisting image/mapping recipe or creating a separate work.
    q,added=add_lite_fx(d,p,'fireflies')
    assert q['assets']==p['assets'] and q['audioMappings']==p['audioMappings'] and one(p,'image')==one(q,'image')
    f1=d.still('lite-custom-edited',11.0);require_changed(frame,f1)
    d.switch('pro');assert d.save(q['revision'])==q;f2=d.still('pro-same-custom');m=coarse(f1,f2)
    d.switch('lite');assert d.save(q['revision'])==q;require_same(f1,d.still('lite-same-custom'))
    expect(d.L('scene')).to_have_count(0)
    bundle,_=d.portable('custom-portable')
    assert bundle['manifest']['project']==q and file_sha(d.fx['image']) in bundle['records'] and file_sha(d.fx['audio']) in bundle['records']
    d.page.reload();expect(tid(d.page,'home')).to_be_visible(timeout=30000)
    tid(d.page,'mode-lite').click();tid(d.page,'open-'+q['id']).click();d.ready('lite')
    p2=d.project(q['revision']);assert p2==q
    rr=require_same(f1,d.still('custom-reopened',11.0))
    done('C02',{'actualCrossModeCoarsePixels':m,'nativeReopenPixels':rr,'sourceAndMappingsRetained':True,'actualPortableSHA':bundle['sha256']})

def run_generated(d,done):
    d.open_creation(mode='lite',title='QA Lite generated response')
    sdk=songqa.Driver(d.page,d.context,d.origin,d.mock,d.out,{'low':d.fx['audio']})
    sdk.open();sdk.set_dummy_cookie();base=d.mock.counts()
    sdk.valid_recipe();meta,art=sdk.good_image('png');sdk.no_committed_project()
    assert d.mock.counts()[:2]==(base[0]+1,base[1]+1)
    tid(tid(d.page,'song-visual-dialog'),'song-visual-apply').click();d.ready('lite')
    p=d.save();details=songqa.assert_image_project(p,art,recipe=True)
    assets=validate_blobs(snapshot(d.page),[art,d.fx['audio']])
    expect(d.L('custom-source')).to_contain_text('自定义图像');expect(d.L('scene')).to_have_count(0)
    # Mapped effects can continue to be edited in Pro; switching is not
    # generation, does not flatten the recipe and causes no extra HTTP.
    a=d.still('lite-generated-image',11.0)
    d.switch('pro');assert d.save(p['revision'])==p
    d.select_pro(one(p,'effect','effectId','rain')['id'])
    expect(d.P('param-strength')).to_be_visible()
    b=d.still('pro-generated-image');match=coarse(a,b)
    d.switch('lite');assert d.save(p['revision'])==p;require_same(a,d.still('lite-generated-return'))
    assert d.mock.counts()[:2]==(base[0]+1,base[1]+1)
    done('G01',{**details,'actualSyntheticMockImageAsset':assets,'oneTextAndOneImageMockPost':True,
                'realThirdPartyModelCalls':0,'editableEffectsAcrossModes':True,'coarseNativePixels':match})

def run_export(d,done):
    d.open_creation(template='bloom-within');p=d.enter();d.seek(4.0)
    expect(d.L('export-format')).to_have_value('webp')
    m=d.open_lite_export();expect(tid(m,'export-format-webp')).to_have_attribute('aria-pressed','true')
    expect(tid(m,'gif-duration')).to_have_count(0);expect(tid(m,'gif-start')).to_have_count(0)
    expect(m.get_by_role('button',name='5 秒',exact=True)).to_be_visible()
    m.get_by_role('button',name='5 秒',exact=True).click()
    with d.page.expect_download(timeout=180000) as event:tid(m,'download-artwork').click()
    wp=d.out/'actual-lite-5sec.webp';event.value.save_as(str(wp))
    durations=[];hashes=[]
    with Image.open(wp) as im:
        assert im.format=='WEBP' and im.is_animated and im.n_frames>=5
        dims=im.size
        for i in range(im.n_frames):
            im.seek(i);im.load();durations.append(im.info.get('duration',0));hashes.append(hashlib.sha256(im.convert('RGB').tobytes()).hexdigest())
    assert abs(sum(durations)-5000)<=100 and len(set(hashes))>=5,(sum(durations),len(set(hashes)))
    expect(tid(m,'export-success')).to_be_visible(timeout=30000);d.close_export(m)
    done('E01',{'actualFileSHA256':file_sha(wp),'dimensions':dims,'decodedFrames':len(hashes),'distinctFrames':len(set(hashes)),'actualDurationMs':sum(durations),'advancedSettingsHidden':True})
    d.seek(4.0);preview=d.still('lite-current-art')
    m=d.open_lite_export('png')
    with d.page.expect_download(timeout=60000) as event:tid(m,'download-artwork').click()
    png=d.out/'actual-lite.png';event.value.save_as(str(png))
    with Image.open(png) as im:assert im.format=='PNG' and im.size==(p['canvas']['width'],p['canvas']['height'])
    match=coarse(preview,png);d.close_export(m)
    m=d.open_lite_export('html');expect(tid(m,'embed-card-audio')).not_to_be_checked();d.close_export(m)
    bundle,_=d.portable('lite-export-portable');assert bundle['manifest']['project']==p
    d.switch('pro');d.P('export-open').click();m=tid(d.page,'export-dialog');expect(m).to_be_visible()
    tid(m,'export-format-webp').click();expect(tid(m,'gif-duration')).to_be_visible();expect(tid(m,'gif-start')).to_be_visible()
    m.get_by_role('button',name='关闭',exact=True).click()
    assert d.save(p['revision'])==p
    done('E02',{'actualPNG':file_sha(png),'previewCoarse':match,'portableSHA':bundle['sha256'],'HTMLAudioDefaultUnchecked':True,'fullSettingsProReachable':True})

def mobile_check(d,node):
    node.scroll_into_view_if_needed();b=node.bounding_box();assert b
    assert b['x']>=-2 and b['x']+b['width']<=392,b
    width=d.page.evaluate('()=>({doc:document.documentElement.scrollWidth,inner:innerWidth})')
    assert width['doc']<=width['inner']+2,width
    return width

def run_mobile(d,done):
    d.open_creation(song=True,template='luminous-reef');p=d.enter()
    mobile_check(d,d.L('seek'));mobile_check(d,d.L('add-fireflies'));mobile_check(d,d.L('ratio'));mobile_check(d,d.L('export'))
    d.screenshot('lite-mobile-before')
    d.L('ratio').select_option('1');q=d.delta_revision(p)
    assert (q['canvas']['width'],q['canvas']['height'])==(1440,1440) and q['audioAssetId']==p['audioAssetId']
    d.seek(5.0);a=d.still('mobile-square')
    mobile_check(d,d.L('switch-pro'));d.switch('pro');assert d.save(q['revision'])==q
    d.switch('lite');assert d.save(q['revision'])==q
    b=d.still('mobile-square-return');match=require_same(a,b)
    bounds=mobile_check(d,d.L('export'));d.screenshot('lite-mobile-square')
    done('M01',{'actualViewport':'390x844 touch emulation','squareCanvasRetained':True,'oneProjectAcrossModes':True,'noHorizontalOverflow':bounds,'nativeReturn':match})

RUNNERS={'workflow':run_workflow,'keyboard':run_keyboard,'custom':run_custom,'generated':run_generated,'export':run_export,'mobile':run_mobile}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--plan-only',action='store_true');p.add_argument('--dist',type=Path);p.add_argument('--output',type=Path)
    p.add_argument('--expect-js');p.add_argument('--expect-css');p.add_argument('--chromium',default='/tmp/chromium')
    p.add_argument('--only',choices=list(GROUPS))
    x=p.parse_args()
    if x.plan_only:
        print(json.dumps({'status':'PLAN_ONLY_NOT_EXECUTED','plannedChecks':sum(map(len,GROUPS.values())),'groups':GROUPS},ensure_ascii=False,indent=2));return 0
    if not(x.dist and x.output and x.expect_js and x.expect_css):p.error('actual run requires frozen dist SHA256 and fresh output')
    from playwright.sync_api import sync_playwright
    global expect
    from playwright.sync_api import expect
    songqa.expect=expect
    dist=x.dist.resolve();out=x.output.resolve();assert (dist/'index.html').is_file()
    if out.exists():assert not any(out.iterdir()),'use fresh output'
    out.mkdir(parents=True,exist_ok=True)
    frozen=freeze_hashes(dist,x.expect_js,x.expect_css)
    fixture={'audio':out/'QA_LITE_REAL_PCM.wav','image':out/'QA_LITE_OWN_IMAGE.png'}
    oracle=audio_fixture(fixture['audio'],95);fixture['image'].write_bytes(image_fixture((960,540)))
    srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(QuietStatic,directory=str(dist)))
    threading.Thread(target=srv.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{srv.server_port}'
    mock=songqa.Mock(origin)
    report={'status':'RUNNING','distSHA256':frozen,'subset':x.only,'fixtureAudioOracle':oracle,
            'fixtureImageSHA256':file_sha(fixture['image']),'groups':[],
            'unverified':['Physical mobile/desktop hardware, true display fps or sound output latency','Actual paid model/image provider behavior; generated case is loopback protocol mock only']}
    def scrub(v):
        if isinstance(v,str):
            for z in (str(dist),str(out),str(Path.cwd())):v=v.replace(z,'<qa-path>')
            return re.sub(r'/workspace/scratch/[^/\s"\']+','<qa-root>',v)
        if isinstance(v,dict):return {k:scrub(x) for k,x in v.items()}
        if isinstance(v,list):return [scrub(x) for x in v]
        return v
    def flush():(out/'summary.json').write_text(json.dumps(scrub(report),indent=2,ensure_ascii=False)+'\n')
    flush()
    try:
      with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=x.chromium,headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist'])
        for g in [x.only] if x.only else GROUPS:
            folder=out/g;folder.mkdir();mobile=g=='mobile'
            ctx=browser.new_context(viewport={'width':390,'height':844} if mobile else {'width':1440,'height':900},
              is_mobile=mobile,has_touch=mobile,device_scale_factor=1,locale='zh-CN',accept_downloads=True,reduced_motion='no-preference',service_workers='block')
            pg=ctx.new_page();r={'group':g,'checks':[],'pageErrors':[],'consoleErrors':[],'unexpectedNetworkAttempts':[]};report['groups'].append(r)
            def firewall(route):
                req=route.request;url=urllib.parse.urlsplit(req.url);src=url.scheme+'://'+url.netloc
                if url.scheme in ('blob','data') or src==origin and req.method in ('GET','HEAD'):return route.continue_()
                if g=='generated' and src==mock.origin and url.path in (songqa.TEXT_PATH,songqa.IMAGE_PATH) and req.method in ('OPTIONS','POST') and not url.query:return route.continue_()
                r['unexpectedNetworkAttempts'].append({'path':src+url.path,'method':req.method});return route.abort('blockedbyclient')
            ctx.route('**/*',firewall);pg.on('pageerror',lambda e:r['pageErrors'].append(str(e)));pg.on('console',lambda m:r['consoleErrors'].append(m.text) if m.type=='error' else None)
            d=Harness(pg,origin,folder,fixture,ctx,mock)
            def done(id,detail):
                assert id in dict(GROUPS[g]) and id not in {v['id'] for v in r['checks']}
                r['checks'].append({'id':id,'passed':True,'detail':detail});flush();print(json.dumps({'group':g,'case':id,'passed':True}),flush=True)
            try:
                RUNNERS[g](d,done)
                assert not r['pageErrors'] and not r['consoleErrors'] and not r['unexpectedNetworkAttempts'],r
                assert {z['id'] for z in r['checks']}==set(dict(GROUPS[g]));r['passed']=True
            except Exception as e:
                r.update(passed=False,error=str(e),trace=traceback.format_exc())
                pending=[k for k,_ in GROUPS[g] if k not in {z['id'] for z in r['checks']}]
                for i,key in enumerate(pending):r['checks'].append({'id':key,'passed':False if i==0 else None,'reason':str(e) if i==0 else 'blocked by dependent failed step'})
                try:d.screenshot('failure')
                except Exception:pass
                print(json.dumps({'group':g,'passed':False,'error':scrub(str(e))}),flush=True)
            finally:ctx.close();flush()
        browser.close()
    except Exception as e:report['executionFailure']={'error':str(e),'trace':traceback.format_exc()}
    finally:
        report['distUnchanged']=freeze_manifest(dist)==frozen
        report['loopbackMockEvidence']={'realThirdPartyModelCalls':0,'posts':mock.safe_log(),'preflights':mock.preflights}
        mock.close();srv.shutdown();srv.server_close()
    counts={'pass':0,'fail':0,'blocked':0}
    for r in report['groups']:
        for c in r['checks']:counts['pass' if c['passed'] is True else 'fail' if c['passed'] is False else 'blocked']+=1
    ok=report['distUnchanged'] and 'executionFailure' not in report and all(r['passed'] for r in report['groups'])
    ok=ok and counts['pass']==(len(GROUPS[x.only]) if x.only else sum(map(len,GROUPS.values())))
    report.update(status=('SUBSET_ONLY' if x.only else 'PASS_FULL_LITE_SAME_PROJECT') if ok else 'FAIL_OR_INCOMPLETE',counts=counts)
    flush();print(json.dumps({'status':report['status'],'counts':counts}),flush=True)
    return 0 if ok else 1

if __name__=='__main__':raise SystemExit(main())
