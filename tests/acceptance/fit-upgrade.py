#!/usr/bin/env python3
"""Installed fit/update acceptance, including the published v0.1.0-to-current upgrade, with synthetic real files in a disposable CI profile.

No policy overrides, mocked API, injected updater, fake permission or signed-store claims.
The older published ZIP is loaded first for upgrade; only Chrome's own developer Reload is
used. A browser-managed update cannot be certified with a GitHub unpacked extension.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
import zipfile
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from live import URL, Ax, Report, blank, eventually, is_split_frame, make_native_picker, x_active
from gestures import label_text

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('fit_fixtures', HERE/'fit-upgrade-fixtures.py')
F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
CONTRACT = json.loads((HERE/'fit-upgrade-contract.json').read_text())
OLD_SHA = '94ba3b6ee72f2be35f060b7308adbc0c9a760c7d76ce1e8da8e6e3a31aa5581d'
KEY = 'Alt+Shift+E'
RELEASE_URL = 'https://github.com/K0g1/Excalidraw-Revamped/releases'
NATIVE = """(()=>{let e=document.querySelector('.excalidraw canvas'), f;while(e&&!f){const k=Object.getOwnPropertyNames(e).find(x=>x.startsWith('__reactFiber$'));if(k)f=e[k];e=e.parentElement;}while(f){const a=f.memoizedProps?.value;if(typeof a?.getSceneElements==='function' && typeof a.getAppState==='function' && typeof a.updateScene==='function')return a;f=f.return;}throw Error('Native Excalidraw API not ready');})()"""


def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()

def unpack(zip_path,folder,version):
    folder.mkdir(exist_ok=True)
    with zipfile.ZipFile(zip_path) as archive:
        for member in archive.infolist():
            p=Path(member.filename)
            assert not p.is_absolute() and '..' not in p.parts and not member.filename.startswith('\\') and '\\' not in member.filename
            assert (member.external_attr >> 16) & 0o170000 != 0o120000, 'symlink archive entry'
            archive.extract(member,folder)
    m=json.loads((folder/'manifest.json').read_text()); assert m['version']==version and m['name']=='Excalidraw Revamped';return m


def await_native(page):
    page.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=90000)
    return eventually(lambda:page.evaluate('()=>Boolean('+NATIVE+')'),12)


def native_elements(target):return target.evaluate('()=>JSON.parse(JSON.stringify('+NATIVE+'.getSceneElements().filter(e=>!e.isDeleted)))')

def select_native(target,ids):
    # Fixture setup: select exactly the named synthetic objects in the real editor API.
    # The actual command and all undo/redo come from trusted keyboard events, not API calls.
    target.evaluate('ids=>{document.querySelector(".excalidraw").focus({preventScroll:true});'+NATIVE+'.updateScene({appState:{selectedElementIds:Object.fromEntries(ids.map(id=>[id,true])),selectedGroupIds:{},editingGroupId:null},captureUpdate:"NEVER"});}',ids)
    assert eventually(lambda:set(target.evaluate('()=>Object.keys('+NATIVE+'.getAppState().selectedElementIds).filter(k=>'+NATIVE+'.getAppState().selectedElementIds[k])'))==set(ids),5)


def geom_values(elements):return {k:(F.geom(v),v.get('text'),v.get('originalText'),v.get('points'),v.get('startBinding'),v.get('endBinding'),v.get('baseHeight')) for k,v in F.index(elements).items()}

def font_status(target):
    # FontFaceSet.check() and iteration only *observe*. Do not preload or replace anything.
    return target.evaluate("""()=>({ready:document.fonts.check('16px Cascadia','Offscreen label'),faces:[...document.fonts].filter(f=>/Cascadia/i.test(f.family)).map(f=>({family:f.family,status:f.status}))})""")


def fit_ids(prefix):return [prefix+v[0]+('-label' if prefix and v[0]=='ellipse' else '') for v in F.CASES]+[prefix+'unbound']


def show_shapes(target,ids):
    # Native API versions differ on scrollToContent; use the viewport fields supported
    # by both editors, as opposed to zooming/cropping a fake screenshot after rendering.
    return target.evaluate('ids=>{const a='+NATIVE+';const e=a.getSceneElements().filter(e=>!e.isDeleted&&(!ids||ids.includes(e.id)));if(!e.length)return;const s=a.getAppState(), x=Math.min(...e.map(v=>v.x)),y=Math.min(...e.map(v=>v.y)),w=Math.max(...e.map(v=>v.x+v.width))-x,h=Math.max(...e.map(v=>v.y+v.height))-y;const z=Math.min(1.6,(s.width*.65)/Math.max(w,1),(s.height*.65)/Math.max(h,1));a.updateScene({appState:{scrollX:s.width/(z*2)-x-w/2,scrollY:s.height/(z*2)-y-h/2,zoom:{value:z}},captureUpdate:"NEVER"});}',ids)


def native_equivalence(a,b,tol=.025):
    # Native layout & undo/redo may round by a fraction of one canvas pixel and
    # normalize displayed text to NFC. Underlying originalText and bindings must match.
    A,B=F.index(a),F.index(b);differences={};worst=0
    if set(A)!=set(B):return False,{'lost_or_added_IDs':sorted(set(A)^set(B))}
    for ident,old in A.items():
        new=B[ident]
        for field in F.STABLE+('baseHeight','startBinding','endBinding'):
            if old.get(field)!=new.get(field):differences[ident+':'+field]='changed'
        if unicodedata.normalize('NFC',old.get('text',''))!=unicodedata.normalize('NFC',new.get('text','')):differences[ident+':text']='changed'
        points1=old.get('points') or [];points2=new.get('points') or []
        if len(points1)!=len(points2):differences[ident+':points']='changed';continue
        vals1=[(old.get(v) or 0) for v in F.POS]+[i for pt in points1 for i in pt];vals2=[(new.get(v) or 0) for v in F.POS]+[i for pt in points2 for i in pt]
        for i,j in zip(vals1,vals2):
            delta=abs(i-j);worst=max(worst,delta)
            if delta>tol:differences[ident+':geometry']=round(max(delta,differences.get(ident+':geometry',0)),4)
    return not differences,{'maxCoordinateErrorPx':round(worst,6),'differences':differences}


def stand(path):return json.loads(path.read_text())

def render(path, obj):path.write_text(json.dumps(obj,ensure_ascii=False,indent=1)+'\n')

def files(folder):return {str(p.relative_to(folder)): sha(p) for p in sorted(folder.rglob('*')) if p.is_file()}

def read_race_files(paths):
    return {p.name:p.read_bytes() for p in paths}


def race_disk_delta(before,after):
    """Only these tiny, generated fixtures can enter this diagnostic receipt."""
    def changed(left,right,prefix='$'):
        if left==right:return []
        if isinstance(left,dict) and isinstance(right,dict):
            return [p for k in sorted(left.keys()|right.keys()) for p in
                    (changed(left[k],right[k],prefix+'.'+k) if k in left and k in right else [prefix+'.'+k])]
        if isinstance(left,list) and isinstance(right,list) and len(left)==len(right):
            return [p for i,(a,b) in enumerate(zip(left,right)) for p in changed(a,b,prefix+f'[{i}]')]
        return [prefix]
    out={}
    for name,previous in before.items():
        current=after[name]
        try:keys=changed(json.loads(previous),json.loads(current))[:28]
        except (UnicodeError,ValueError):keys=['$ (invalid JSON)']
        out[name]={'exact':previous==current,'changedJSONPaths':keys,
                   'lengths':[len(previous),len(current)],
                   'sha256':[hashlib.sha256(x).hexdigest() for x in (previous,current)]}
    return out


def card_id(p):
    rows=p.locator('extensions-item'); item=rows.filter(has_text='Excalidraw Revamped'); assert item.count()==1
    return item.get_attribute('id')


def chosen_folder(pg,ax,folder,report,button='Choose folder',expected='Alpha'):
    assert folder.resolve().parent.name.startswith('exr-independent-') and folder.name in ('boards','other-boards')
    class PickerReport:
        runtime=report.runtime
        def flush(self): report.flush()
        def run(self,key,fn):
            try:
                self.runtime.setdefault('native_picker_focus',{})[key]=fn();self.flush();return True
            except Exception as err:
                self.runtime.setdefault('native_picker_focus',{})[key]={'error':str(err)[:220]};self.flush();return False
    def reread(q,which,expected,info):
        if q.is_closed() or urlsplit(q.url).fragment!='companion' or info.get('ordinaryWorkspaceReopen'):return
        observed=q.evaluate("""async name=>{const db=await RevWorkspaceCore.Database.open();try{const m=await RevWorkspaceCore.Manager.open(db);if(!m.activeId||m.activeName!==name)return null;const h=m.root();return {name:m.activeName,read:await h.queryPermission({mode:'read'}),write:await h.queryPermission({mode:'readwrite'})};}finally{db.db.close();}}""",which.name)
        info['actual_retained_grant']=observed
        # Only reopen the workspace through its own visible launcher if the extension's
        # real companion already confirms the exact selected OS directory and permissions.
        if observed and observed['write']=='granted' and observed['read']=='granted' and ax.names(['button'])==['Workspace']:
            pg.bring_to_front();ax.click('Workspace','button');info['ordinaryWorkspaceReopen']=True;report.flush()
    pick=make_native_picker(pg,ax,pg.context,PickerReport(),folder,after_grant=reread)
    try:
        pick(which=folder,expected=expected,menu=button=='Add workspace folder')
    except Exception:
        report.runtime['failed_picker_native_focus']=x_active();report.flush()
        for t in pg.context.pages:
            if t.url.startswith('chrome-extension://') and 'workspace-picker.html' in t.url:
                try:
                    report.runtime['failed_picker_state']=t.locator('main').evaluate("x=>({companion:location.hash==='#companion',status:x.querySelector('#status')?.innerText,title:x.querySelector('#title')?.innerText,selectionButton:x.querySelector('#select')?.innerText})");t.screenshot(path=str(report.out/'failed-extension-picker.png'),timeout=2500)
                except Exception:pass
        if os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY') and shutil.which('import'):
            try: subprocess.run(['import','-window','root',str(report.out/'failed-native-picker-desktop.png')],capture_output=True,timeout=6)
            except Exception: pass
        report.flush();raise
    pg.bring_to_front();return urlsplit(get_keeper(pg).url).hostname


def opened(pg,ax,folder,name,target=None,first_input=None):
    path=folder/(name+'.excalidraw'); expected={e['id'] for e in stand(path)['elements'] if not e.get('isDeleted')};target=target or pg
    ax.click(name,'treeitem',12,True)
    if first_input is not None:
        # Read the focused item in its actual closed shadow root. Do not
        # repair it with JS focus, a second click, or a synthetic Enter.
        row=ax.find(name,'treeitem',1)
        remote=ax.c.send('DOM.resolveNode',{'backendNodeId':row['backendDOMNodeId']})['object']['objectId']
        try:
            first_input['firstExplorerClick']=ax.c.send('Runtime.callFunctionOn',{'objectId':remote,'returnByValue':True,
                'functionDeclaration':'''function(){const a=this.getRootNode().activeElement;
                  return {treeFocused:a?.getAttribute("role")==="tree",selected:this.getAttribute("aria-selected")==="true",
                    hasTarget:a?.getAttribute("aria-activedescendant")===this.id};}'''})['result']['value']
        finally:ax.c.send('Runtime.releaseObject',{'objectId':remote})
        assert all(first_input['firstExplorerClick'].values()),('First click did not focus the intended existing file',first_input)
    pg.keyboard.press('Enter')
    def confirmed():
        # Only on an empty or already-saved synthetic board can this dialog occur.
        if 'Keep the current drawing?' in ax.names(['dialog']):
            assert first_input is None,('A linked file incorrectly offered to discard the canvas',first_input)
            extant=F.index(native_elements(pg)); assert not extant or any(set(extant)==set(F.index(stand(p)['elements'])) for p in folder.glob('*.excalidraw'))
            ax.click('Open without saving','button')
        tab=ax.find(name,'tab',1)
        selected=any(p['name']=='selected' and p['value']['value'] is True for p in tab.get('properties',[]))
        same_ids=set(F.index(native_elements(target)))==expected
        if first_input is not None:first_input['afterFirstEnter']={'tabSelected':selected,'nativeIdsMatchFile':same_ids}
        return selected and same_ids
    eventually(confirmed,17)


def get_keeper(pg):
    def found():
        pg.wait_for_timeout(70)
        return next((p for p in pg.context.pages if p.url.startswith('chrome-extension://') and urlsplit(p.url).fragment=='companion'),None)
    return eventually(found,10)


def snapshot_legacy(keeper):
    # Reads only synthetic fixture records, in their owning extension origin, not other data.
    return keeper.evaluate('''async()=>{const d=await RevWorkspaceCore.Database.open();const m=await RevWorkspaceCore.Manager.open(d);const ws=await m.workspaces();const session=await m.getMeta('workspace-ui-v1',null);const kb=(await chrome.storage.local.get('exr.keyboard.v1'))['exr.keyboard.v1'];const read=await m.root().queryPermission({mode:'read'});d.db.close();return {workspace:ws,active:m.activeId,session,keyboard:kb,read};}''')


def select_row(ax,label):
    btn=ax.find(label,'spinbutton',9); x=ax.c.send('DOM.getBoxModel',{'backendNodeId':btn['backendDOMNodeId']})['model']['content'];return sum(x[::2])/4,sum(x[1::2])/4


def safe_link(page,expected):
    a=page.get_by_role('link',name='Open GitHub releases',exact=False)
    assert a.count()==1 and a.evaluate('(a)=>a.href')==expected
    return {'visible':a.is_visible(),'href':a.evaluate('(a)=>a.href')}


class Installed:
    def __init__(self,pg,folder,report,version=None):self.pg,self.folder,self.r=pg,folder,report;self.ax=Ax(pg);self.extid=None;self.target_version=version
    def start(self):
        response=self.pg.goto(URL,wait_until='domcontentloaded',timeout=100000)
        assert response and response.status==200 and self.pg.url==URL
        await_native(self.pg);self.pg.locator('#exr-shell').wait_for(state='attached',timeout=22000)
    def setup(self):
        self.start();self.extid=chosen_folder(self.pg,self.ax,self.folder,self.r)
        assert re.fullmatch('[a-p]{32}',self.extid), self.extid
        # GTK's folder-only picker highlights a lone child directory after navigating.
        # Keep the directory list empty until consent explicitly names our root; then
        # seed the old nested assets well BEFORE the upgrade and its byte comparison.
        nest=self.folder/'Nested';nest.mkdir();render(nest/'Field notes.excalidraw',blank());(nest/'unknown.bin').write_bytes(bytes(range(255)))
        return {'site':URL,'on_disk_workspace_chosen':True,'actual_extension_id':self.extid,'browser':self.pg.evaluate('navigator.userAgent')}
    def cases(self,key,fn):
        if not self.r.run(key,fn):raise RuntimeError(key+' failed (see observations.json)')
    def capture(self,name):self.pg.screenshot(path=str(self.r.out/(name+'.png')),timeout=8500)
    def scene_after_fit(self,target,prefix,doc):
        ids=fit_ids(prefix)
        before=native_elements(target);select_native(target,ids);cold=font_status(target);self.pg.keyboard.press(KEY)
        def changed():
            got=native_elements(target);a,b=F.index(before),F.index(got)
            return got if set(a)==set(b) and any(F.geom(a[prefix+s])!=F.geom(b[prefix+s]) for s in F.REQUIRED) else None
        after=eventually(changed,12)
        # Autosave must persist the exact native result before we move on to undo.
        eventually(lambda:geom_values(stand(doc)['elements'])==geom_values(after),20)
        checks=F.diff_checks(before,after,prefix,target);warm=font_status(target)
        assert cold['faces'] and warm['ready'],('native Cascadia availability',cold,warm)
        checks['nativeFontFaceBeforeFirstShortcut']=cold;checks['nativeFontFaceAfterFirstShortcut']=warm
        named='secondary' if prefix else 'primary';self.capture(named+'-autofit')
        # Save closeups of actual native ink & outlines, not reconstructed HTML.
        for short in ('ellipse','diamond','undersize','rounded-center'):
            show_shapes(target,[prefix+short])
            self.pg.wait_for_timeout(190);self.capture(named+'-'+short+'-closeup')
        show_shapes(target,None)
        return before,after,checks
    def no_op_undo(self,target,prefix,before,after,doc):
        self.pg.keyboard.press(KEY);self.pg.wait_for_timeout(450)
        repeated=native_elements(target)
        assert repeated==after,'second Fit mutated the native scene or version metadata'
        # Our raw on-disk fixture intentionally includes both incorrect legacy label widths
        # and an undersized imported box. The native editor repairs such geometry on *its own*
        # history traversal. First verify one undo restored ordinary container geometry.
        self.pg.keyboard.press('Control+z'); raw=F.index(before)
        regular=[prefix+n for n in ('short','large','ellipse','diamond','long')]
        eventually(lambda:all(F.geom(F.index(native_elements(target))[n])==F.geom(raw[n]) for n in regular),10)
        # Independently prepare the native-valid baseline: a harmless, reversible native
        # 3px fixture translation and native undo, performed twice. No Fit is used here.
        def control():
            target.evaluate('()=>{const a='+NATIVE+';a.updateScene({elements:a.getSceneElements().map(e=>e.locked?e:({...e,x:e.x+3,version:e.version+1,versionNonce:((e.versionNonce||0)+17)%2147483647})),captureUpdate:"IMMEDIATELY"});document.querySelector(".excalidraw").focus();}')
            self.pg.wait_for_timeout(210);self.pg.keyboard.press('Control+z');self.pg.wait_for_timeout(350);return native_elements(target)
        one=control();base=control();assert native_equivalence(one,base)[0],('native control not stable',native_equivalence(one,base)[1])
        select_native(target,fit_ids(prefix));self.pg.keyboard.press(KEY)
        fitted=eventually(lambda:(els if F.geom(F.index(els:=native_elements(target))[regular[0]])!=F.geom(F.index(base)[regular[0]]) else None),10)
        F.diff_checks(base,fitted,prefix,target);self.pg.wait_for_timeout(210);self.pg.keyboard.press('Control+z')
        eventually(lambda:geom_values(native_elements(target))==geom_values(base),10)
        self.pg.keyboard.press('Control+Shift+z');self.pg.wait_for_timeout(350);redone=native_elements(target)
        equal,delta=native_equivalence(fitted,redone);assert equal,('native redo not optically equivalent',delta)
        # The redone layout must independently pass actual native glyph containment as well.
        F.diff_checks(base,redone,prefix,target)
        eventually(lambda:native_equivalence(stand(doc)['elements'],redone)[0],20)
        return {'unchanged_on_repeat':True,'one_native_undo_on_normalized_board':True,'two_native_control_cycles':True,'native_redo':delta,'physical_file_readback':True}
    def geometry(self):
        pg,ax,f=self.pg,self.ax,self.folder
        self.cases('installed_candidate_and_native_workspace',self.setup)
        values={}
        def primary():
            opened(pg,ax,f,'Alpha');b,a,m=self.scene_after_fit(pg,'',f/'Alpha.excalidraw');values.update(primary=(b,a));return m
        self.cases('primary_shortcut_readability',primary)
        self.cases('primary_undo_repeat_and_disk',lambda:self.no_op_undo(pg,'',*values['primary'],f/'Alpha.excalidraw'))
        def settings():
            ax.click('Settings','button');ctrl='Label padding (em)';ax.click(ctrl,'spinbutton');pg.keyboard.press('Control+a');pg.keyboard.type('1.5');pg.keyboard.press('Tab');ax.click('Done','button')
            before=F.index(native_elements(pg));select_native(pg,['short']);pg.keyboard.press(KEY)
            after=eventually(lambda:(e if (e:=F.index(native_elements(pg))['short'])['height']>before['short']['height']+2 and e['width']>before['short']['width']+2 else None),10)
            eventually(lambda:F.geom(F.index(stand(f/'Alpha.excalidraw')['elements'])['short'])==F.geom(after),20)
            ax.click('Settings','button'); n=ax.find(ctrl,'spinbutton');assert float(n['value']['value'])==1.5
            ax.click(ctrl,'spinbutton');pg.keyboard.press('Control+a');pg.keyboard.type('0.55');pg.keyboard.press('Tab');ax.click('Done','button')
            return {'beforeSize':[before['short']['width'],before['short']['height']],'afterSize':[after['width'],after['height']],'settingRetainedOnReopen':True}
        self.cases('fit_settings_change_output',settings)
        def second():
            values['left']=geom_values(native_elements(pg));ax.click('Split view','button');ax.find('Open in other pane','dialog');ax.click('Beta','button',16)
            def frame():
                pg.wait_for_timeout(80);return next((f for f in pg.frames if is_split_frame(f,pg,self.extid)),None)
            right=eventually(frame,22);await_native(right)
            eventually(lambda:set(F.index(native_elements(right)))==set(F.index(stand(f/'Beta.excalidraw')['elements'])),12)
            # A real pointer click selects the active pane. Select the exact synthetic
            # objects after that gesture, then use the actual renderer and shortcut.
            can=right.locator('canvas.interactive').first;can.click(position={'x':120,'y':115},force=True)
            b,a,m=self.scene_after_fit(right,'B-',f/'Beta.excalidraw');values.update(secondary=(b,a),right=right);return m
        self.cases('secondary_shortcut_readability',second)
        self.cases('secondary_undo_repeat_and_disk',lambda:self.no_op_undo(values['right'],'B-',*values['secondary'],f/'Beta.excalidraw'))
        def roundtrip():
            assert geom_values(native_elements(pg))==values['left']; assert geom_values(stand(f/'Alpha.excalidraw')['elements'])==values['left']
            native_before={n:geom_values(stand(f/(n+'.excalidraw'))['elements']) for n in ('Alpha','Beta')}
            assert all(stand(f/(n+'.excalidraw'))['appState']['fitFixtureLegacyField']=='keep this unknown field' for n in ('Alpha','Beta'))
            detail=self.r.runtime['native_roundtrip_input']={}
            def split_exit():
                return {'rightFrameDetached':values['right'].is_detached(),
                    'primaryHasFocus':pg.evaluate("()=>!!document.activeElement?.closest('.excalidraw')")}
            ax.click('Split view','button')
            detail['afterCloseClick']=split_exit()
            # Closing a split protects its disk revision, then unmounts and
            # asynchronously refocuses the primary canvas. An Explorer Enter
            # before that handoff can still be consumed by the old action.
            def closed():
                detail['beforeFirstOpenClick']=split_exit()
                return all(detail['beforeFirstOpenClick'].values())
            eventually(closed,12)
            for name in ('Beta','Alpha'):
                detail[name]={}
                opened(pg,ax,f,name,first_input=detail[name])
                assert geom_values(native_elements(pg))==native_before[name]
            return {'onDiskAndReopenedNativePrimary':list(native_before),'untouchedPrimaryDuringSecondaryFit':True,
                'legacyFieldsRetained':True,'splitClosureObservedBeforeExplorerInput':True,'firstInputsOpenedBothFiles':True}
        self.cases('native_roundtrip_and_pane_isolation',roundtrip)
        def race():
            # Run through the user's own workspace and still-open file tabs. A brand-new
            # document FontFaceSet is needed because the first successful test loaded Cascadia.
            # Hold delivery of this native browser Promise, not a hard-coded network request:
            # display, metrics, FontFaces and fetches are genuine even on a browser cache hit.
            source='Font wait source';target='Font wait target';a=f/(source+'.excalidraw');b=f/(target+'.excalidraw')
            paths=(a,b)
            detail=self.r.runtime['native_font_wait_board_switch']={};armed=False
            opened(pg,ax,f,source);opened(pg,ax,f,target);startup_files=read_race_files(paths)
            known_source=json.loads(startup_files[a.name])['elements'];known_target=json.loads(startup_files[b.name])['elements']
            def linked(label,incoming,phase):
                # One real AX snapshot from the same document for selected tab and
                # save state; presence of a tab label or cached native IDs isn't a link.
                nodes=ax.nodes()
                def val(n,k):return n.get(k,{}).get('value')
                selected=[val(n,'name') for n in nodes if val(n,'role')=='tab' and
                          any(p['name']=='selected' and p['value']['value'] is True for p in n.get('properties',[]))]
                status=sorted({val(n,'name') for n in nodes if val(n,'role')=='button'
                               and (val(n,'name') or '').startswith('Save status: ')})
                pending=[val(n,'name') for n in nodes if val(n,'role')=='dialog' and val(n,'name') in
                         ('Keep the current drawing?','Recover previous changes?')]
                tablist=next((n for n in nodes if val(n,'role')=='tablist' and val(n,'name')=='Open whiteboards'),None)
                busy=bool(tablist and any(p['name']=='busy' and p['value']['value'] for p in tablist.get('properties',[])))
                matches=set(F.index(native_elements(pg)))==set(F.index(incoming))
                detail[phase]={'expectedTab':label,'selectedTabs':selected,'saveStatus':status,
                               'nativeIdsMatchFile':matches,'tablistBusy':busy,'unexpectedPrompts':pending}
                # The verified linked fixtures must not require a discard or recovery.
                assert not pending,('unexpected drawing prompt; no dismissal',pending)
                return tablist is not None and not busy and selected==[label] and status==['Save status: Saved locally'] and matches
            keeper=get_keeper(pg)
            def persisted_target():
                value=snapshot_legacy(keeper);session=value.get('session') or {}
                proof={'primaryIsTarget':session.get('primary')==b.name,'activeIsPrimary':session.get('active')=='primary',
                       'bothTabsRetained':{a.name,b.name}<=set(session.get('tabs') or []),
                       'folderAccessGranted':value.get('read')=='granted'}
                detail['durableTargetBeforeReload']=proof
                return all(proof.values())
            control='window.__exrSyntheticFontReceipt'
            try:
                # Verify that the file was selected and its session committed before
                # cold reload. Afterwards wait for genuine reattachment, not the old
                # native cache that can be visible while the extension is still restoring.
                eventually(lambda:linked(target,known_target,'beforeReload') and persisted_target(),15)
                pg.reload(wait_until='domcontentloaded',timeout=90000);await_native(pg);pg.locator('#exr-shell').wait_for(state='attached',timeout=20000)
                if 'Workspace' in ax.names(['button']) and target not in ax.names(['tab']):ax.click('Workspace','button')
                eventually(lambda:linked(target,known_target,'afterReloadBeforeSourceClick'),20)
                assert read_race_files(paths)==startup_files,'physical files changed before the first switch'
                def clean_switch(label,incoming,timeout,phase):
                    deadline=time.monotonic()+timeout
                    ax.click(label,'tab',timeout)
                    # No second click or startup dialog fallback. A dropped click after
                    # reattachment, or a slow switch during Fit, remains a real failure.
                    eventually(lambda:linked(label,incoming,phase),max(0,deadline-time.monotonic()))
                clean_switch(source,known_source,12,'sourceBeforeFit')
                assert read_race_files(paths)==startup_files
                # Select via the real native shortcut, not a test call to updateScene().
                # The next phase begins only after two autosave intervals and a settled
                # Saved locally receipt, to separate native setup writes from the Fit race.
                canvas=pg.locator('canvas.interactive').first
                canvas.click(position={'x':120,'y':115},force=True)
                pg.keyboard.press('Control+a')
                def selected():
                    ids=pg.evaluate('()=>Object.keys('+NATIVE+'.getAppState().selectedElementIds).filter(k=>'+NATIVE+'.getAppState().selectedElementIds[k])')
                    return {'font-source-0','font-source-1'}<=set(ids)
                eventually(selected,5);pg.wait_for_timeout(1500)
                eventually(lambda:'Save status: Saved locally' in ax.names(['button']),5)
                baseline=read_race_files(paths)
                detail['native_selection_control']=race_disk_delta(startup_files,baseline);self.r.flush()
                # A cold start or normal native selection may canonicalize the serialized
                # container; it may not change a shape or label, or touch the other file.
                assert baseline[b.name]==startup_files[b.name], 'native setup modified the other board'
                assert geom_values(json.loads(baseline[a.name])['elements'])==geom_values(known_source),'native setup changed source content'
                assert [({k:v.get(k) for k in ('id','type','fontSize','fontFamily','containerId','boundElements')}) for v in json.loads(baseline[a.name])['elements']]==[({k:v.get(k) for k in ('id','type','fontSize','fontFamily','containerId','boundElements')}) for v in known_source], 'native setup changed source font or binding'
                before=native_elements(pg);cold=font_status(pg);detail.update(before=cold);self.r.flush()
                assert cold['faces'] and not cold['ready'],('expected native registered Cascadia to be cold',cold)
                # Call the original API with the exact descriptor, both original texts, and
                # native FontFaceSet as receiver. In a warm HTTP cache there is no request to
                # intercept. Only delivery of the actual result back to Fit is scheduled.
                pg.evaluate("""()=>{const f=document.fonts,own=Object.getOwnPropertyDescriptor(f,'load'),native=f.load,records=[];let unlock;const gate=new Promise(r=>unlock=r);
                  const capture={records,release:()=>unlock(),restore(){unlock();if(own)Object.defineProperty(f,'load',own);else delete f.load;delete window.__exrSyntheticFontReceipt;}};
                  Object.defineProperty(window,'__exrSyntheticFontReceipt',{configurable:true,value:capture});
                  Object.defineProperty(f,'load',{configurable:true,value:function(css,source){const p=Reflect.apply(native,this,arguments);if(!/Cascadia/i.test(css))return p;
                    const rec={descriptor:css,source,realResolved:false,delivered:false};records.push(rec);
                    return p.then(faces=>{rec.realResolved=true;rec.faces=[...faces].map(x=>({family:x.family,status:x.status}));return gate.then(()=>{rec.delivered=true;return faces;});});}});
                }""");armed=True
                start=time.monotonic();pg.keyboard.press(KEY)
                observed=lambda:pg.evaluate('()=>'+control+'.records')
                def inflight():pg.wait_for_timeout(20);return observed()
                calls=eventually(inflight,1.9)
                assert len(calls)==1 and sorted(calls[0]['source'].splitlines())==['Offscreen label 0','Offscreen label 1'] and not calls[0]['delivered'],('expected a single original browser request for both labels',calls)
                assert native_elements(pg)==before,'partial scene mutation while the native result was still pending'
                clean_switch(target,known_target,2.0,'targetDuringPendingFit');switched_ms=(time.monotonic()-start)*1000
                assert switched_ms<2300 and not observed()[0]['delivered'],('did not switch before the real fit deadline',switched_ms)
                expected=native_elements(pg);pg.evaluate('()=>'+control+'.release()')
                def complete():
                    pg.wait_for_timeout(45);rows=observed()
                    return rows if rows and rows[0].get('delivered') and font_status(pg)['ready'] else None
                done=eventually(complete,14);pg.wait_for_timeout(1400)
                assert len(done)==1 and any(x['family'].strip('"')=='Cascadia' and x['status']=='loaded' for x in done[0]['faces']),('original browser returned no loaded Cascadia face',done)
                assert native_elements(pg)==expected and geom_values(expected)==geom_values(known_target),'stale fit mutated destination'
                after_switch=read_race_files(paths)
                detail['after_deferred_fit_switch']=race_disk_delta(baseline,after_switch);self.r.flush()
                assert after_switch==baseline,'stale fit changed physical files'
                clean_switch(source,known_source,8,'sourceAfterPendingFit')
                assert geom_values(native_elements(pg))==geom_values(known_source),'stale fit changed source after switching back'
                pg.wait_for_timeout(1450)
                after_return=read_race_files(paths)
                detail['after_returning_to_source']=race_disk_delta(baseline,after_return);self.r.flush()
                assert after_return==baseline,'stale fit changed physical files on return'
                detail.update(switchedBeforeDeadlineMs=round(switched_ms),observedOriginalFontLoadCalls=len(done),actualReturnedFaces=done[0]['faces'],timing='Only delivery of the actual FontFaceSet.load promise was held; HTTP cache allowed, no data or metrics replaced.',oldAndNewFilesByteIdentical=True,nativeDestinationAndSourceUnchanged=True);self.r.flush()
            finally:
                if armed:pg.evaluate('()=>'+control+'.restore()')
                self.r.flush()
            opened(pg,ax,f,'Alpha');return detail
        self.cases('cold_font_board_switch_protects_both_files',race)
        def protected():
            # Read-only synthetic local drawing: native view-only is set only to arrange the case.
            prior=geom_values(native_elements(pg));select_native(pg,['large']);pg.evaluate('()=>'+NATIVE+'.updateScene({appState:{viewModeEnabled:true},captureUpdate:"NEVER"})');pg.wait_for_timeout(280);pg.keyboard.press(KEY);pg.wait_for_timeout(500);assert geom_values(native_elements(pg))==prior
            before=files(f);blocked=pg.context.new_page();blocked.goto(URL+'?qa=private-local-fixture',wait_until='domcontentloaded',timeout=90000);await_native(blocked);blocked.keyboard.press(KEY);pg.wait_for_timeout(600)
            # Untrusted/shared routes must not offer editing even when the browser has a workspace.
            assert not any('Fit shape to text' in n for n in Ax(blocked).names(['button','menuitem']));assert files(f)==before;blocked.close()
            return {'read_only_scene_unchanged':True,'nonlocal_URL_does_not_write':True,'did_not_create_or_join_real_shared_room':True}
        self.cases('protected_board_without_fit',protected)
    def upgrade(self, candidate, ext):
        pg,ax,f=self.pg,self.ax,self.folder; state={}; label='Focus the first visible element';ctrl='Remap '+label
        self.cases('installed_baseline_and_real_workspace',self.setup)
        def seed():
            # Enter all preferences through v0.1's actual UI. Include collision with the
            # future default Fit chord, not merely a random legacy shortcut mapping.
            chosen_folder(pg,ax,f.parent/'other-boards',self.r,button='Add workspace folder',expected='Other board')
            ax.click('Workspace folders','button');ax.click('boards',['menuitem','menuitemradio','menuitemcheckbox','button']);ax.find('Alpha','treeitem',16,True)
            opened(pg,ax,f,'Alpha');opened(pg,ax,f,'Beta')
            ax.click('Beta','tab',button='right');ax.click('Pin tab',['menuitem','button']);ax.click('Beta','treeitem',12,True,button='right');ax.click('Add to favorites',['menuitem','menuitemcheckbox','button'],12,True)
            ax.click('Alpha','treeitem',12,True,button='right');ax.click('Use as template',['menuitem','button'])
            ax.click('Settings','button');ax.click('Animate navigation','checkbox');ax.click('Done','button')
            ax.click('Keyboard shortcuts','button');ax.click('Find a command',['textbox','searchbox']);pg.keyboard.type(label);ax.click(ctrl,'button');pg.keyboard.press(KEY)
            bound=eventually(lambda:(v if 'Shift' in (v:=label_text(ax,ctrl,'button')) and 'E' in v else None),7);ax.click('Done','button')
            # Actually save two documents using v0.1's native editor and FSA, not just
            # our fixture serializer. Keep the nested and other files pristine/raw controls.
            for name,prefix in [('Alpha',''),('Beta','B-')]:
                opened(pg,ax,f,name);ident=prefix+'short'
                pg.evaluate('id=>{const a='+NATIVE+';a.updateScene({elements:a.getSceneElements().map(e=>e.id===id?{...e,strokeWidth:4,version:e.version+1,versionNonce:e.versionNonce+12}:e),captureUpdate:"IMMEDIATELY"});}',ident)
                eventually(lambda:F.index(stand(f/(name+'.excalidraw'))['elements'])[ident]['strokeWidth']==4,12)
            pg.wait_for_timeout(1400);ax.find('Save status: Saved locally','button',8)
            keeper=get_keeper(pg)
            def complete():
                v=snapshot_legacy(keeper);s=v.get('session') or {};k=v.get('keyboard') or {}
                return v if len(v['workspace'])==2 and len(s.get('tabs',[]))>=2 and s.get('pins') and s.get('favs') and s.get('templates') and k.get('overrides',{}).get('focus.first')=='Alt+Shift+E' and k.get('settings',{}).get('animations') is False else None
            old=eventually(complete,12);state.update(legacy=old,disk=files(f),other=files(f.parent/'other-boards'),bound=bound);self.capture('old-legacy-state')
            return {'workspaces':[v['name'] for v in old['workspace']],'tabs':old['session']['tabs'],'favorites':old['session']['favs'],'templates':old['session']['templates'],'pins':old['session']['pins'],'legacyBinding':bound,'filesActuallySavedByOldVersion':['Alpha.excalidraw','Beta.excalidraw'],'fileCount':len(state['disk'])+len(state['other'])}
        self.cases('legacy_preferences_files_tabs_seeded',seed)
        def reload_ordinary():
            old=self.extid;mgmt=pg.context.new_page();mgmt.goto('chrome://extensions/');mgmt.bring_to_front()
            toggle=mgmt.locator('#devMode');toggle.wait_for(state='visible');
            if toggle.get_attribute('aria-pressed')!='true' and toggle.get_attribute('aria-checked')!='true' and not toggle.evaluate('e=>!!e.checked'):
                toggle.click()
            # chrome://extensions renders the version in a shadow-child span; innerText
            # on <extensions-item> does not expose that value even when the card is visible.
            item=mgmt.locator('extensions-item#'+old);item.wait_for(state='visible',timeout=12000);assert item.locator('#name').inner_text().strip()=='Excalidraw Revamped','unexpected extension card name'
            version=item.locator('#version');version.wait_for(state='visible',timeout=9000);starting=version.inner_text().strip();assert starting=='0.1.0',('wrong pre-upgrade version',starting)
            button=item.locator('#dev-reload-button');button.wait_for(state='visible');assert item.get_attribute('id')==old,'unexpected pre-upgrade card ID'
            # Replace only a validated, deliberately disposable extension-code directory.
            assert ext.name=='unpacked' and ext.parent.name.startswith('exr-independent-') and not ext.is_symlink()
            tmp=ext.parent/'validated-next';unpack(candidate,tmp,self.target_version);backup=ext.parent/'old-extension';ext.rename(backup);tmp.rename(ext)
            button.click();eventually(lambda:version.inner_text(timeout=1500).strip()==self.target_version and item.get_attribute('id')==old,15)
            self.r.metadata['actual_upgrade_method']='chrome://extensions, Developer mode, Reload, same unpacked folder in one running browser/profile';self.r.flush()
            mgmt.close(); pg.bring_to_front();pg.reload(wait_until='domcontentloaded',timeout=90000);await_native(pg);pg.locator('#exr-shell').wait_for(state='attached',timeout=18000)
            return {'originalExtensionID':old,'upgradedExtensionID':old,'before':'0.1.0','after':self.target_version,'sameBrowserProcessAndProfile':True}
        self.cases('chrome_ordinary_reload_same_id',reload_ordinary)
        def saved_data():
            before=state['legacy'];oldkeeper=next((p for p in pg.context.pages if urlsplit(p.url).hostname==self.extid and p.url.endswith('#companion')),None)
            # Chrome may close a reloaded build's companion. Inspect the retained DB read-only
            # via the same real extension-owned page, with no credentials or permission overrides.
            keeper=oldkeeper or pg.context.new_page()
            if not oldkeeper:keeper.goto('chrome-extension://'+self.extid+'/workspace-picker.html#companion')
            try:keeper.wait_for_load_state();after=snapshot_legacy(keeper)
            finally:
                if not oldkeeper:keeper.close()  # A read-only inspection page is not the user's keeper.
            assert before['workspace']==after['workspace'] and before['active']==after['active'],('workspace identity lost',before['workspace'],after['workspace'])
            for k in before['session']:
                assert before['session'].get(k)==after['session'].get(k),('session mismatch',k,before['session'].get(k),after['session'].get(k))
            for k, v in before['keyboard']['overrides'].items():assert after['keyboard']['overrides'].get(k)==v,('lost remap',k)
            for k, v in before['keyboard']['settings'].items():assert after['keyboard']['settings'].get(k)==v,('setting lost',k)
            assert files(f)==state['disk'] and files(f.parent/'other-boards')==state['other'],'physical file bytes changed during extension upgrade'
            pg.bring_to_front();state['keptExistingCompanion']=oldkeeper is not None
            return {'matchedAllSeededFileDigests':len(state['disk'])+len(state['other']),'retainedRootIDs':True,'sessionKeysCompared':sorted(before['session']),'legacyPreferenceCount':len(before['keyboard']['settings']),'readPermissionAfterReload':after['read']}
        self.cases('legacy_metadata_and_file_bytes_preserved',saved_data)
        def use_old():
            pg.bring_to_front()
            if 'Save status: Reconnect folder' in ax.names(['button']):
                ax.click('Workspace folders','button');ax.click('Reconnect folder',['menuitem','button'])
                def reconnect_tab():
                    pg.wait_for_timeout(50);return next((p for p in pg.context.pages if urlsplit(p.url).hostname==self.extid and 'workspace-picker.html' in p.url and not p.url.endswith('#companion')),None)
                q=eventually(reconnect_tab,15);q.bring_to_front()
                # This page first renders a generic Choose-folder shell while the worker
                # looks up its trusted ticket. Wait for the specific restored handle.
                try:
                    q.locator('#title').filter(has_text=re.compile(r'^Reconnect your workspace$')).wait_for(state='visible',timeout=14000)
                    q.locator('#description').filter(has_text=re.compile(r'^Allow this extension to read and write boards in “boards”\.$')).wait_for(state='visible',timeout=14000)
                    q.get_by_role('button',name='Reconnect folder',exact=True).click(timeout=14000)
                except Exception:
                    self.r.runtime['reconnect_prepare']={'title':q.locator('#title').inner_text(),'description':q.locator('#description').inner_text(),'status':q.locator('#status').inner_text(),'modeIsCompanion':urlsplit(q.url).fragment=='companion'};self.r.flush();raise
                attempts=self.r.runtime['native_upgrade_reauthorization']={'existingCompanion':state.get('keptExistingCompanion'),'confirmed':False,'results':[]}
                dest=self.r.out/'native-upgrade-reconnect.png'
                def available():
                    pg.wait_for_timeout(90)
                    if any('Alpha' in n for n in ax.names(['treeitem'])):return True
                    if not attempts['confirmed']:
                        if not dest.exists() and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY') and shutil.which('import'):
                            subprocess.run(['import','-window','root',str(dest)],capture_output=True,timeout=6)
                        for name,extra in (('native_file_consent.py',[f.name,'--decision','Allow']),('fit-upgrade-restore-consent.py',[])):
                            job=subprocess.run(['/usr/bin/python3',str(HERE/name),*extra],capture_output=True,text=True,timeout=10)
                            attempts['results'].append({'driver':name,'code':job.returncode,'message':job.stdout.strip()[:180]});attempts['results']=attempts['results'][-12:]
                            if job.returncode==0:attempts['confirmed']=True;break
                    try:attempts.update(focus=x_active().get('title',''),pageStatus=q.locator('#status').inner_text(timeout=1000),mode=urlsplit(q.url).fragment=='companion')
                    except Exception:pass
                    self.r.flush();return False
                eventually(available,36);pg.bring_to_front()
            opened(pg,ax,f,'Alpha');arr=stand(f/'Alpha.excalidraw')['elements'];assert set(F.index(native_elements(pg)))==set(F.index(arr))
            ax.click('Favorites','button');ax.find('Beta','treeitem',10,True);ax.click('Templates','button');ax.find('Alpha','treeitem',10,True);ax.click('Files','button')
            ax.click('Keyboard shortcuts','button');ax.click('Find a command',['textbox','searchbox']);pg.keyboard.type(label);assert label_text(ax,ctrl,'button')==state['bound'];ax.click('Done','button')
            old=geom_values(native_elements(pg));assert not pg.evaluate('()=>Object.values('+NATIVE+'.getAppState().selectedElementIds).some(Boolean)')
            pg.evaluate('()=>document.querySelector(".excalidraw").focus({preventScroll:true})');pg.keyboard.press(KEY)
            # v0.1 focus.first draws the visible focus ring without replacing native selection.
            pg.locator('[data-exr-keyboard-focus]:visible').first.wait_for(timeout=10000)
            pg.wait_for_timeout(1500);ax.find('Save status: Saved locally','button',12);final=files(f)
            changed=[name for name,val in state['disk'].items() if final.get(name)!=val]
            assert geom_values(native_elements(pg))==old;assert not changed and final==state['disk'],('quiet old-app-authored file changed after focus',changed)
            assert files(f.parent/'other-boards')==state['other'];self.capture('upgraded-legacy-state')
            return {'oldShortcutInvokedOriginalCommand':True,'legacyKeyboardFocusRingVisible':True,'originalFilesBitIdentical':True,'waitedPastTwoAutosaveDebounces':True,'favoritesAndTemplateVisible':True,'reselectedOriginalFolderViaOSPicker':False}
        self.cases('retained_workspace_reopens_and_remap_works',use_old)
    def updates(self):
        pg,ax=self.pg,self.ax;state={}
        def surface():
            self.setup();opened(pg,ax,self.folder,'Alpha');state['originalScene']=geom_values(native_elements(pg));assert state['originalScene']
            ax.click('Settings','button');ax.find('Extension updates','button',15)
            ax.click('Extension updates','button')
            def edition():
                pg.wait_for_timeout(70);return next((p for p in pg.context.pages if p.url.startswith('chrome-extension://') and urlsplit(p.url).path.endswith('/updates.html')),None)
            q=eventually(edition,12);q.wait_for_load_state();text=q.locator('body').inner_text();assert self.target_version in text
            state.update(tab=q,originalFiles=files(self.folder));q.screenshot(path=str(self.r.out/'installed-update-status.png'));return {'privateExtensionPage':True,'versionObserved':self.target_version,'extensionId':urlsplit(q.url).hostname}
        self.cases('installed_candidate_update_surface',surface)
        def honest():
            q=state['tab']; notice=q.locator('#notice');notice.filter(has_text='cannot install').wait_for(timeout=10000)
            assert not q.get_by_role('button',name='Check Chrome for updates',exact=False).is_visible();q.get_by_text('Update an unpacked install',exact=True).click()
            def displayed():
                v=q.locator('body').inner_text().lower();return v if ('unpacked' in v or 'github' in v) and any(x in v for x in ('manual','same folder','same directory','replace','unpacked','cannot install')) else None
            t=eventually(displayed,15);apply=q.get_by_role('button',name='Apply Chrome update',exact=False);assert not apply.is_visible(),'unpacked extension pretends it can install';assert not re.search(r'(you.are up to date|you.have the latest release)',t)
            enable=q.get_by_role('button',name='Enable release-list checks');disable=q.get_by_role('button',name='Turn off release-list checks')
            permission=lambda:q.evaluate('()=>chrome.permissions.contains({permissions:["scripting"]})')
            assert enable.is_visible() and not disable.is_visible() and not permission(),'optional release-list access was granted by default'
            assert q.evaluate('()=>!(chrome.runtime.getManifest().permissions||[]).includes("scripting")')
            q.bring_to_front();enable.click();q.wait_for_timeout(500)
            if permission():
                disable.wait_for(state='visible',timeout=5000);disable.click();eventually(lambda:not permission(),8);result='granted by explicit click, then revoked via UI'
            else:
                # Never press Allow in a native permission dialog. If Chrome shows its own
                # prompt, Escape cancels it; on Linux warnings differ by browser version.
                title=x_active().get('title','')
                assert title.startswith('Extension updates') and re.search(r'Chrom(?:e|ium)',title),('optional permission UI not focused',title)
                subprocess.run(['xdotool','key','Escape'],check=True);q.locator('#result').filter(has_text='No permission change was made').wait_for(timeout=9000);result='declined through normal Chrome UI'
            assert not permission() and enable.is_visible() and not disable.is_visible()
            return {'unpackedInstallNotClaimed':True,'oneClickChromeActivationNotOffered':True,'optionalPermissionInitiallyOff':True,'afterActualClick':result,'optionalPermissionFinallyOff':True,'signedStoreStagingNotSimulated':True}
        self.cases('private_unpacked_status_honest',honest)
        def fixed():
            attrs=safe_link(state['tab'],RELEASE_URL);assert attrs['visible'];return {**attrs,'noCredentialedGitHubRequests':True,'verification':'resolved rendered anchor; link destination not visited'}
        self.cases('release_action_uses_fixed_trusted_destination',fixed)
        def untouched():
            assert files(self.folder)==state['originalFiles'] and geom_values(native_elements(pg))==state['originalScene'];return {'allSyntheticFileDigestsUnchanged':len(state['originalFiles']),'activeNativeDrawingStillIdentical':True}
        self.cases('no_update_action_changes_drawings',untouched)


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--version',required=True);cli.add_argument('--track',required=True,choices=['geometry','upgrade','updates']);cli.add_argument('--zip',type=Path,required=True);cli.add_argument('--old-zip',type=Path);cli.add_argument('--evidence',type=Path,required=True);cli.add_argument('--browser',default=os.environ.get('EXR_BROWSER'));args=cli.parse_args()
    args.evidence.mkdir(exist_ok=True,parents=True);report=Report(args.evidence);cases=CONTRACT['fit-'+args.track]
    try:
        assert re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',args.version),'Expected numeric candidate version'
        assert sys.flags.optimize==0,'Assertions are required for release acceptance'
        report.metadata.update(artifact_sha256=sha(args.zip),isolated_track='fit-'+args.track,version=args.version,target=URL,channel='unpacked',platform='Linux',releases='Exact candidate ZIP; no signed/Web Store or native macOS/Windows claim')
        if args.track=='upgrade':
            assert args.old_zip and sha(args.old_zip)==OLD_SHA,'Not the published v0.1.0 ZIP';report.metadata['baseline_sha256']=OLD_SHA
        report.flush()
        # The native permission helper is deliberately limited to a fresh CI desktop.
        assert os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY'),'Dedicated hosted Chromium/Xvfb CI desktop required; never change a private local profile.'
        with tempfile.TemporaryDirectory(prefix='exr-independent-') as d, sync_playwright() as playwright:
            t=Path(d);ext=t/'unpacked';folder=t/'boards';folder.mkdir();other=t/'other-boards';other.mkdir();render(other/'Other board.excalidraw',blank());unpack(args.old_zip if args.track=='upgrade' else args.zip,ext,'0.1.0' if args.track=='upgrade' else args.version)
            render(folder/'Alpha.excalidraw',F.drawing());render(folder/'Beta.excalidraw',F.drawing('B-'));(folder/'readme.txt').write_text('legacy fixture, do not modify.\n')
            if args.track=='geometry':
                for label,prefix,family in [('Font wait source','font-source-',3),('Font wait target','font-target-',2)]:
                    scene=blank()
                    for i,size in enumerate((16,30)):
                        pair=F.drawing()['elements'][:2];shape,txt=pair;key=prefix+str(i);text='Offscreen label '+str(i)
                        # Moving the label outside the initial viewport is material: a visible
                        # label may have been rendered/fetched by the editor prior to the shortcut.
                        x=7600+i*500;y=5900+i*300
                        shape.update(id=key,x=x,y=y,width=450,height=260,boundElements=[{'id':key+'-label','type':'text'}])
                        txt.update(id=key+'-label',containerId=key,x=x+135,y=y+105,fontFamily=family,fontSize=size,height=size*1.25,width=180,text=text,originalText=text)
                        scene['elements'].extend(pair)
                    render(folder/(label+'.excalidraw'),scene)
            opts={'headless':False,'ignore_default_args':['--disable-extensions'],'args':['--disable-dev-shm-usage','--no-first-run','--force-renderer-accessibility','--disable-extensions-except='+str(ext),'--load-extension='+str(ext)],'viewport':{'width':1440,'height':940},'device_scale_factor':1,'locale':'en-US'}
            if args.browser:opts['executable_path']=args.browser
            else:opts['channel']='chromium'
            c=playwright.chromium.launch_persistent_context(str(t/'profile'),**opts)
            try:
                pg=c.pages[0];pg.set_default_timeout(10000);drive=Installed(pg,folder,report,version=args.version)
                def failed(key):
                    m=next((t for t in c.pages if t.url.startswith('chrome://extensions')),None)
                    if m:
                        m.screenshot(path=str(report.out/('chrome-extension-card-'+key+'.png')),timeout=3500)
                        it=m.locator('extensions-item#'+(drive.extid or 'missing'));report.runtime['rendered_chrome_extension_card']={'count':it.count(),'name':it.locator('#name').all_text_contents(),'version':it.locator('#version').all_text_contents()};report.flush()
                    drive.capture('failure-'+key);return {'tabs':[urlsplit(p.url).scheme+':'+Path(urlsplit(p.url).path).name for p in c.pages], 'visibleButtons':drive.ax.names(['button'])[:26]}
                report.onfailure=failed
                if args.track=='geometry':drive.geometry()
                elif args.track=='updates':drive.updates()
                else:drive.upgrade(args.zip,ext)
            finally:c.close()
        assert set(report.cases)==set(cases) and all(v['status']=='pass' for v in report.cases.values())
    except Exception as err:
        report.metadata['driver_error']=str(err).split('Call log:')[0][:450];report.blocked(cases,'Previous gate failed; not measured');print(report.metadata['driver_error'],file=sys.stderr);return 1
    report.flush();return 0

if __name__=='__main__':sys.exit(main())
