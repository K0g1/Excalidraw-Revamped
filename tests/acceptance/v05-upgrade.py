#!/usr/bin/env python3
"""Prove unpacked upgrades from the published v0.4, v0.5, v0.6 and v0.8 ZIPs with Chrome Reload.

Uses a disposable extension origin, OPFS fixture and the actual pinned editor. No fake
updater, playback substitute, filesystem permission override, or store-signing claim.
Set EXR_ZIP, EXR_VERSION, EXR_DIGEST, EXR_BROWSER, RUNNER_TEMP, EXR_UPGRADE_FROM
(default 0.4.0), and EXR_V04_ZIP, EXR_V05_ZIP EXR_V06_ZIP, or EXR_V08_ZIP for that baseline.
On Actions the v0.5 invocation also runs v0.6 and retains both receipts.
"""
from contextlib import ExitStack
import hashlib,importlib.util,json,mimetypes,os,re,subprocess,sys,tempfile
from pathlib import Path
from urllib.parse import urlsplit,unquote

HERE=Path(__file__).resolve().parent
T=HERE.parent
# The existing native job retains *.json from the v05 and v06 upgrade directories.
# Keep their established receipts; never allow another baseline to overwrite them.
BASELINES = {
    '0.8.0': ('74db9cc42b1ead6b0116d5e82b8dad9c47863cafde8e65fc8670282e1dead4f5',
              'EXR_V08_ZIP', 'v081-upgrade-evidence/observations.json'),
    '0.4.0': ('b288c4f5b07ae74253b5c5e0cea9b59c17228dde1ea66072d44b223ee37845b4',
              'EXR_V04_ZIP', 'v05-upgrade-evidence/observations.json'),
    '0.5.0': ('4f803045526c6b1f829c60f3ad6535838d66e0942a58452c2d4e860d550dc9a7',
              'EXR_V05_ZIP', 'v06-upgrade-evidence/observations.json'),
    '0.6.0': ('7f546bd3c4895a928f7575ed3bcf2f0432ca80f0eb0ce5b76ffa07bbdc358f5f',
              'EXR_V06_ZIP', 'v06-upgrade-evidence/from-0.6.0.json'),
}
LIVE_FIT = 'Fit shapes while editing their labels'
BOARD = 'Nested/Beta.excalidraw'
CASES=('published_v04_installed','v04_native_workspace_and_preference','same_id_chrome_reload','preserved_workspace_and_bytes','resumed_v04_file_autosaves')

def mod(n,p):
    spec=importlib.util.spec_from_file_location(n,p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def files(p):
    return p.evaluate('''async()=>{const d=await RevWorkspaceCore.Database.open();const m=await RevWorkspaceCore.Manager.open(d),h=m.root(),result={};async function walk(h,p){for await(const [name,child] of h.entries()){if(name.startsWith('.'))continue;const key=p+name;if(child.kind==='directory'){await walk(child,key+'/');continue;}const a=await(await child.getFile()).arrayBuffer();const hsh=await crypto.subtle.digest('SHA-256',a);result[key]=Array.from(new Uint8Array(hsh),x=>x.toString(16).padStart(2,'0')).join('');}}await walk(h,'');d.db.close();return result;}''')

def baseline_zip(baseline, tmp):
    expected, key, _ = BASELINES[baseline]
    if key in os.environ:
        path = Path(os.environ[key]).resolve()
    elif baseline == '0.6.0' and os.environ.get('GITHUB_ACTIONS') == 'true':
        path = tmp / 'excalidraw-revamped-v0.6.0.zip'
        url = 'https://github.com/K0g1/Excalidraw-Revamped/releases/download/v0.6.0/' + path.name
        subprocess.run(['curl', '--fail', '--silent', '--show-error', '--location',
                        '--proto', '=https', '--proto-redir', '=https', '--retry', '2',
                        '--max-time', '90', url, '-o', str(path)], check=True)
    else:
        raise ValueError(f'Set {key} to the published {baseline} ZIP')
    if digest(path) != expected:
        raise ValueError('Old archive differs from its pinned published ZIP')
    return path


def camera(page, native):
    # Measure the scene point under the actual canvas centre, independently of
    # the storage code. A default camera or a stale write must not pass.
    return page.evaluate('()=>{const a='+native+""".getAppState(),
        r=document.querySelector('.excalidraw canvas.interactive').getBoundingClientRect(),z=a.zoom.value;
        return [r.width/(2*z)-a.scrollX,r.height/(2*z)-a.scrollY,z];}""")


def same_pose(a, b):
    return (len(a) == len(b) == 3 and abs(a[0]-b[0]) < .02 and
            abs(a[1]-b[1]) < .02 and abs(a[2]-b[2]) < 1e-8)


def run_upgrade(baseline):
    baseline_sha, _, relative = BASELINES[baseline]
    receipt = Path(os.environ['RUNNER_TEMP']).resolve() / relative
    out = receipt.parent
    out.mkdir(parents=True, exist_ok=True)
    prior = 'v' + ''.join(baseline.split('.')[:2])
    names = tuple(k.replace('v04', prior) for k in CASES)
    meta = {'isolated_track': ('v07-upgrade' if baseline == '0.6.0' else out.name.removesuffix('-evidence')),
            'baseline_version': baseline, 'baseline_sha256': baseline_sha}
    cases = {}
    current = names[0]
    def record(name,value):cases[name]={'status':'pass','evidence':value}
    try:
        if not __debug__:raise RuntimeError('Assertions must be enabled')
        archive=Path(os.environ['EXR_ZIP']).resolve();browser=os.environ['EXR_BROWSER'];v=os.environ['EXR_VERSION'];fsha=os.environ['EXR_DIGEST']
        assert re.fullmatch(r'\d+\.\d+\.\d+',v) and archive.name==f'excalidraw-revamped-v{v}.zip'
        assert tuple(map(int,v.split('.'))) > tuple(map(int,baseline.split('.'))), 'Candidate must be newer than baseline'
        assert digest(archive)==fsha,'Candidate archive identity differs'
        meta.update(artifact_sha256=fsha,version=v);(out/'SHA256SUMS.txt').write_text(f'{fsha}  {archive.name}\n')
        with tempfile.TemporaryDirectory(prefix='v05-upgrade-',dir=out.parent) as tmp, ExitStack() as stack:
            d=Path(tmp)
            old=baseline_zip(baseline,d)
            from playwright.sync_api import sync_playwright
            sys.path.insert(0,str(HERE));u=mod('v05_upgrade_support',HERE/'fit-upgrade.py');w=mod('v05_upgrade_fixture',T/'workspace-resume-browser.py');driver=mod('v05_upgrade_ui',HERE/'v04-installed.py')
            from installed_worker import installed_worker
            ext=d/'unpacked';old_manifest=u.unpack(old,ext,baseline)
            pw=stack.enter_context(sync_playwright())
            ctx=pw.chromium.launch_persistent_context(str(d/'profile'),executable_path=browser,headless=not bool(os.environ.get('DISPLAY')),ignore_default_args=['--disable-extensions'],args=['--disable-dev-shm-usage','--no-first-run','--force-renderer-accessibility','--disable-extensions-except='+str(ext),'--load-extension='+str(ext)],viewport={'width':1420,'height':860})
            try:
                def serve(rt):
                    url=urlsplit(rt.request.url)
                    if url.scheme in ('chrome-extension','chrome'):return rt.continue_()
                    if url.hostname!='excalidraw.com':return rt.abort()
                    if url.path=='/':return rt.fulfill(content_type='text/html',body=w.HTML)
                    p=(ext/unquote(url.path).lstrip('/')).resolve()
                    if not p.is_relative_to(ext) or not p.is_file():return rt.abort()
                    rt.fulfill(content_type='text/javascript' if p.suffix in ('.js','.mjs') else mimetypes.guess_type(str(p))[0] or 'application/octet-stream',body=p.read_bytes())
                ctx.route('**/*',serve);pg=ctx.pages[0];pg.set_default_timeout(8000)
                _,base=installed_worker(ctx,old_manifest,timeout=22500);owner=urlsplit(base).hostname
                def keeper():
                    q=ctx.new_page();q.goto('chrome-extension://'+owner+'/workspace-picker.html#companion');return q
                sp=keeper();assert sp.evaluate('chrome.runtime.getManifest().version')==baseline;record(current,{'originalVersion':baseline,'oldExtensionId':owner});current=names[1]
                sp.evaluate(w.SEED);pg.bring_to_front();pg.goto(w.HOST,wait_until='domcontentloaded');u.await_native(pg);ax=u.Ax(pg)
                def bound():return driver.attr(ax,'Beta','tab')['selected']=='true' and 'b' in [e['id'] for e in u.native_elements(pg)]
                u.eventually(bound,18)
                ax.find('Save status: Saved locally','button')
                ax.click('Settings','button')
                if baseline=='0.6.0':
                    ax.click(LIVE_FIT,'checkbox')
                if baseline=='0.8.0':
                    driver.keychoice(pg,ax,'Interface palette','Evergreen')
                    ax.click('Copy source fill and color','checkbox')
                    ax.click('Copy source size','checkbox')
                    ax.click(LIVE_FIT,'radio')
                ax.click('Animate navigation','checkbox')
                ax.click('Done','button')
                if baseline=='0.8.0':
                    # No direct storage seeding: remap a real v0.8.0 control and verify it persists.
                    command='Focus the first visible element'
                    ax.click('Keyboard shortcuts','button');ax.click('Find a command',['searchbox','textbox'])
                    pg.keyboard.type(command);ax.click('Remap '+command,'button');pg.keyboard.press('Alt+Shift+u')
                    u.eventually(lambda:'Shift' in u.label_text(ax,'Remap '+command,'button'),5)
                    ax.click('Done','button')
                pg.wait_for_timeout(1400)
                def stored_pref():
                    s=u.snapshot_legacy(sp)
                    prefs=s.get('keyboard',{}).get('settings',{})
                    if baseline=='0.8.0' and (prefs.get('branchInheritFill') is not False or prefs.get('branchInheritSize') is not False or
                                               s.get('keyboard',{}).get('overrides',{}).get('focus.first')!='Alt+Shift+U'):
                        return None
                    if baseline in ('0.6.0','0.8.0') and prefs.get('autoFitTyping') is not True:
                        return None
                    return s if prefs.get('animations') is False else None
                ours=u.eventually(stored_pref,12)
                if baseline in ('0.5.0','0.6.0','0.8.0'):
                    # Use a trusted pan to give this file a non-default camera. Persist before reloading.
                    before=camera(pg,u.NATIVE)
                    rect=pg.locator('canvas.interactive').first.bounding_box();px=rect['x']+rect['width']*.55;py=rect['y']+rect['height']*.64
                    # Space may still target the Settings button after closing the dialog.
                    pg.mouse.move(px,py)
                    pg.mouse.down(button='middle')
                    try:
                        pg.mouse.move(px+82,py-47,steps=6)
                    finally:
                        pg.mouse.up(button='middle')
                    pg.wait_for_timeout(900)
                    panned=camera(pg,u.NATIVE)
                    assert abs(panned[0]-before[0])+abs(panned[1]-before[1])>5, 'Pan did not move the native camera'
                    def saved_view():
                        snap=stored_pref() or {}
                        pose=dict((snap.get('session') or {}).get('cameras',[])).get(BOARD,[])
                        return snap if same_pose(panned,pose) else None
                    ours=u.eventually(saved_view,12)
                original=files(sp)
                assert len(original)==4,'Wrong synthetic workspace'
                record(current,{'threeBoardsOnePdf':True,'viaActualCheckbox':True,'active':'Beta','workspaceDigestCount':4,
                                **({'liveFitCheckboxEnabled':True} if baseline=='0.6.0' else {})})
                current=names[2]
                mg=ctx.new_page();mg.goto('chrome://extensions');mg.bring_to_front();toggle=mg.locator('#devMode');toggle.wait_for(state='visible')
                if toggle.get_attribute('aria-pressed')!='true' and toggle.get_attribute('aria-checked')!='true' and not toggle.evaluate('x=>!!x.checked'):toggle.click()
                card=mg.locator('extensions-item#'+owner);vlabel=card.locator('#version');assert vlabel.inner_text().strip()==baseline and card.locator('#name').inner_text().strip()=='Excalidraw Revamped'
                nextpkg=d/'new';u.unpack(archive,nextpkg,v);ext.rename(d/'published-old');nextpkg.rename(ext);card.locator('#dev-reload-button').click();u.eventually(lambda:vlabel.inner_text().strip()==v and card.get_attribute('id')==owner,20)
                installed_worker(ctx,json.loads((ext/'manifest.json').read_text()),owner=owner,timeout=22500)
                mg.close();sp=keeper();assert sp.evaluate('()=>[chrome.runtime.id,chrome.runtime.getManifest().version]')==[owner,v];record(current,{'sameProfile':True,'samePath':True,'newManifest':v,'chromeDeveloperReload':True,'id':owner});current=names[3]
                now=u.snapshot_legacy(sp);after=files(sp)
                retained={'allFourRawHashesUnchanged':True,'workspaceRetained':True,'tabOrderRetained':True,'animationPreferenceRetained':True}
                assert now['active']==ours['active'] and now['workspace']==ours['workspace']
                assert now['session']['tabs']==ours['session']['tabs'] and now['keyboard']['settings']['animations'] is False
                assert after==original,'A workspace file changed during upgrade'
                if baseline in ('0.5.0','0.6.0','0.8.0'):
                    assert dict(now['session']['cameras'])[BOARD]==dict(ours['session']['cameras'])[BOARD],'Saved board camera changed during the upgrade'
                    retained['storedCameraRetained']=True
                if baseline in ('0.6.0','0.8.0'):
                    assert now['keyboard']['settings']['autoFitTyping'] is True, 'Lost live-fit preference'
                pg.bring_to_front();pg.reload(wait_until='domcontentloaded');u.await_native(pg);ax=u.Ax(pg);u.eventually(bound,20);ax.find('Save status: Saved locally','button')
                if baseline in ('0.6.0','0.8.0'):
                    def restored_view():
                        pose=camera(pg,u.NATIVE)
                        return pose if same_pose(pose,panned) else None
                    retained['cameraBeforeReload']=panned
                    retained['cameraAfterReload']=u.eventually(restored_view,8)
                    retained['visibleCameraRestored']=True
                    ax.click('Settings','button')
                    checked='function(){return this.checked}'
                    assert driver.attr(ax,LIVE_FIT,'radio',checked) is True
                    assert driver.attr(ax,'Fit shapes after editing their labels','radio',checked) is False
                    assert driver.attr(ax,'Fit shapes manually','radio',checked) is False
                    assert driver.attr(ax,'Animate navigation','checkbox',checked) is False
                    ax.click('Done','button')
                    retained['liveFitRadioSelected']=True
                    if baseline=='0.8.0':
                        ax.click('Settings','button')
                        # Resolve by stable, public HTML input IDs inside the actual dialog.
                        # Query the accessible descendants to avoid relying on implementation-only storage.
                        inspected={}
                        for n in ax.nodes():
                            if n.get('role',{}).get('value') not in ('checkbox','switch') or 'backendDOMNodeId' not in n:continue
                            ref=ax.c.send('DOM.resolveNode',{'backendNodeId':n['backendDOMNodeId']})['object']['objectId']
                            try:
                                val=ax.c.send('Runtime.callFunctionOn',{'objectId':ref,'functionDeclaration':'function(){return [this.id,this.checked]}','returnByValue':True})['result'].get('value')
                                if val and val[0]:inspected[val[0]]=val[1]
                            finally:ax.c.send('Runtime.releaseObject',{'objectId':ref})
                        ids=['exr-pref-branchInheritFill','exr-pref-branchInheritStroke','exr-pref-branchInheritFillStyle','exr-pref-branchInheritSize']
                        assert all(inspected.get(k) is False for k in ids), ('incorrect migration',ids,inspected)
                        palette=driver.attr(ax,'Interface palette','combobox','function(){return this.value}')
                        assert palette=='evergreen', ('lost old palette',palette)
                        ax.click('Done','button');ax.click('Keyboard shortcuts','button');ax.click('Find a command',['searchbox','textbox'])
                        pg.keyboard.type(command);visibleBinding=u.label_text(ax,'Remap '+command,'button')
                        assert 'Shift' in visibleBinding and 'U' in visibleBinding, ('lost custom binding',visibleBinding)
                        ax.click('Done','button')
                        retained.update(legacyCombinedCheckboxSplit=True,legacySizeRetained=True,paletteRetained=palette,customBindingRetained=visibleBinding)
                    assert files(sp)==original, 'Reopening a board modified the workspace'
                record(current,retained)
                current=names[4]
                pre={e['id'] for e in u.native_elements(pg)};pg.locator('.excalidraw').first.evaluate('e=>e.focus({preventScroll:true})');b=pg.locator('canvas.interactive').first.bounding_box();x=b['x']+b['width']*.67;y=b['y']+b['height']*.69;pg.keyboard.press('r');pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+45,y+38,steps=7);pg.mouse.up();pg.keyboard.press('Escape')
                def new_elem():
                    ids={e['id'] for e in u.native_elements(pg)};return ids-pre if len(ids-pre)==1 else None
                added=u.eventually(new_elem,12);assert len(added)==1
                def written():
                    pg.wait_for_timeout(60);return sp.evaluate('''async()=>{const d=await RevWorkspaceCore.Database.open(),m=await RevWorkspaceCore.Manager.open(d);const s=(await m.read('Nested/Beta.excalidraw')).scene;d.db.close();return s.elements.filter(e=>!e.isDeleted).map(e=>e.id)}''')
                u.eventually(lambda:set(written())==pre|added,17);final=files(sp);assert set(final)==set(original) and [k for k in final if final[k]!=original[k]]==['Nested/Beta.excalidraw'];record(current,{'restoredWithoutOpeningBoard':True,'actualRectangleAutosavedOnlyInBeta':True,'otherThreeRawHashesUnchanged':True})
            finally:ctx.close()
    except Exception as ex:
        msg=re.sub(r'/(?:home|Users|workspace|tmp|__w)/[^\s\'\"]+','[runner-path]',str(ex).split('Call log:')[0])[:450] or type(ex).__name__;cases[current]={'status':'fail','error':msg};meta['error']=msg
    for name in names:
        if name not in cases:cases[name]={'status':'blocked','reason':'Earlier upgrade gate failed'}
    receipt.write_text(json.dumps({'metadata':meta,'cases':cases},indent=2,sort_keys=True)+'\n')
    passed=sum(cases[c]['status']=='pass' for c in names)
    print(f'Same ID {baseline} → candidate: {passed}/{len(names)}',flush=True)
    return 0 if passed==len(names) else 1

def main():
    requested=os.environ.get('EXR_UPGRADE_FROM','0.4.0')
    baselines=[requested]
    if requested=='0.5.0' and os.environ.get('GITHUB_ACTIONS')=='true':
        baselines.append('0.6.0')
    # Always try each baseline and fail the job if any receipt fails.
    outcomes=[run_upgrade(baseline) for baseline in baselines]
    return int(any(outcomes))


if __name__=='__main__':sys.exit(main())
