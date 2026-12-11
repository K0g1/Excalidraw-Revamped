#!/usr/bin/env python3
"""Prove the shipped v0.4.0→candidate unpacked upgrade with Chrome's real extension reload.

Uses a disposable extension origin, OPFS fixture and the actual pinned editor. No fake
updater, playback substitute, filesystem permission override, or store-signing claim.
Set EXR_ZIP, EXR_VERSION, EXR_DIGEST, EXR_V04_ZIP, EXR_BROWSER, RUNNER_TEMP.
"""
import hashlib,importlib.util,json,mimetypes,os,re,sys,tempfile
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.sync_api import sync_playwright

HERE=Path(__file__).resolve().parent
T=HERE.parent
OLD='b288c4f5b07ae74253b5c5e0cea9b59c17228dde1ea66072d44b223ee37845b4'
CASES=('published_v04_installed','v04_native_workspace_and_preference','same_id_chrome_reload','preserved_workspace_and_bytes','resumed_v04_file_autosaves')

def mod(n,p):
    spec=importlib.util.spec_from_file_location(n,p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def files(p):
    return p.evaluate('''async()=>{const d=await RevWorkspaceCore.Database.open();const m=await RevWorkspaceCore.Manager.open(d),h=m.root(),result={};async function walk(h,p){for await(const [name,child] of h.entries()){if(name.startsWith('.'))continue;const key=p+name;if(child.kind==='directory'){await walk(child,key+'/');continue;}const a=await(await child.getFile()).arrayBuffer();const hsh=await crypto.subtle.digest('SHA-256',a);result[key]=Array.from(new Uint8Array(hsh),x=>x.toString(16).padStart(2,'0')).join('');}}await walk(h,'');d.db.close();return result;}''')

def main():
    baseline=os.environ.get('EXR_UPGRADE_FROM','0.4.0')
    choices={'0.4.0':(OLD,'EXR_V04_ZIP'), '0.5.0':('4f803045526c6b1f829c60f3ad6535838d66e0942a58452c2d4e860d550dc9a7','EXR_V05_ZIP')}
    baseline_sha,baseline_env=choices[baseline]
    track='v05-upgrade' if baseline=='0.4.0' else 'v06-upgrade'
    names=tuple(k.replace('v04','v05') for k in CASES) if baseline=='0.5.0' else CASES
    out=Path(os.environ['RUNNER_TEMP']).resolve()/(track+'-evidence');out.mkdir(parents=True,exist_ok=True);meta={'isolated_track':track};cases={};current=names[0]
    def record(name,value):cases[name]={'status':'pass','evidence':value}
    try:
        if not __debug__:raise RuntimeError('Assertions must be enabled')
        old=Path(os.environ[baseline_env]).resolve();archive=Path(os.environ['EXR_ZIP']).resolve();browser=os.environ['EXR_BROWSER'];v=os.environ['EXR_VERSION'];fsha=os.environ['EXR_DIGEST']
        assert digest(old)==baseline_sha,'Old archive differs from its pinned published ZIP';assert re.fullmatch(r'\d+\.\d+\.\d+',v) and archive.name==f'excalidraw-revamped-v{v}.zip';assert digest(archive)==fsha,'Candidate archive identity differs'
        meta.update(artifact_sha256=fsha,baseline_sha256=baseline_sha,baseline_version=baseline,version=v);(out/'SHA256SUMS.txt').write_text(f'{fsha}  {archive.name}\n')
        sys.path.insert(0,str(HERE));u=mod('v05_upgrade_support',HERE/'fit-upgrade.py');w=mod('v05_upgrade_fixture',T/'workspace-resume-browser.py');driver=mod('v05_upgrade_ui',HERE/'v04-installed.py')
        with tempfile.TemporaryDirectory(prefix='v05-upgrade-',dir=out.parent) as tmp,sync_playwright() as pw:
            d=Path(tmp);ext=d/'unpacked';u.unpack(old,ext,baseline)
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
                worker=next((s for s in ctx.service_workers if s.url.startswith('chrome-extension:')),None) or ctx.wait_for_event('serviceworker',timeout=22500);owner=urlsplit(worker.url).hostname;assert re.fullmatch('[a-p]{32}',owner)
                def keeper():
                    q=ctx.new_page();q.goto('chrome-extension://'+owner+'/workspace-picker.html#companion');return q
                sp=keeper();assert sp.evaluate('chrome.runtime.getManifest().version')==baseline;record(current,{'originalVersion':baseline,'oldExtensionId':owner});current=names[1]
                sp.evaluate(w.SEED);pg.goto(w.HOST,wait_until='domcontentloaded');u.await_native(pg);ax=u.Ax(pg)
                def bound():return driver.attr(ax,'Beta','tab')['selected']=='true' and 'b' in [e['id'] for e in u.native_elements(pg)]
                u.eventually(bound,18);ax.find('Save status: Saved locally','button');ax.click('Settings','button');ax.click('Animate navigation','checkbox');ax.click('Done','button');pg.wait_for_timeout(1400)
                def stored_pref():
                    s=u.snapshot_legacy(sp);return s if s.get('keyboard',{}).get('settings',{}).get('animations') is False else None
                ours=u.eventually(stored_pref,12)
                if baseline=='0.5.0':
                    # Use a trusted pan to give this file a non-default camera. Persist before reloading.
                    rect=pg.locator('canvas.interactive').first.bounding_box();px=rect['x']+rect['width']*.55;py=rect['y']+rect['height']*.64
                    pg.mouse.move(px,py);pg.keyboard.down('Space');pg.mouse.down();pg.mouse.move(px+82,py-47,steps=6);pg.mouse.up();pg.keyboard.up('Space');pg.wait_for_timeout(900)
                    ours=u.eventually(lambda:(lambda s:s if any(row[0]=='Nested/Beta.excalidraw' for row in (s.get('session') or {}).get('cameras',[])) else None)(stored_pref() or {}),12)
                original=files(sp);assert len(original)==4,'Wrong synthetic workspace';record(current,{'threeBoardsOnePdf':True,'viaActualCheckbox':True,'active':'Beta','workspaceDigestCount':4});current=names[2]
                mg=ctx.new_page();mg.goto('chrome://extensions');mg.bring_to_front();toggle=mg.locator('#devMode');toggle.wait_for(state='visible')
                if toggle.get_attribute('aria-pressed')!='true' and toggle.get_attribute('aria-checked')!='true' and not toggle.evaluate('x=>!!x.checked'):toggle.click()
                card=mg.locator('extensions-item#'+owner);vlabel=card.locator('#version');assert vlabel.inner_text().strip()==baseline and card.locator('#name').inner_text().strip()=='Excalidraw Revamped'
                nextpkg=d/'new';u.unpack(archive,nextpkg,v);ext.rename(d/'published-old');nextpkg.rename(ext);card.locator('#dev-reload-button').click();u.eventually(lambda:vlabel.inner_text().strip()==v and card.get_attribute('id')==owner,20)
                mg.close();sp=keeper();assert sp.evaluate('()=>[chrome.runtime.id,chrome.runtime.getManifest().version]')==[owner,v];record(current,{'sameProfile':True,'samePath':True,'newManifest':v,'chromeDeveloperReload':True,'id':owner});current=names[3]
                now=u.snapshot_legacy(sp);after=files(sp)
                if baseline=='0.5.0':assert dict(now['session']['cameras'])['Nested/Beta.excalidraw']==dict(ours['session']['cameras'])['Nested/Beta.excalidraw'],'Saved board camera changed during the upgrade'
                assert now['active']==ours['active'] and now['workspace']==ours['workspace'] and now['session']['tabs']==ours['session']['tabs'] and now['keyboard']['settings']['animations'] is False;assert after==original,'A workspace file changed during upgrade';record(current,{'allFourRawHashesUnchanged':True,'workspaceRetained':True,'tabOrderRetained':True,'animationPreferenceRetained':True});current=names[4]
                pg.bring_to_front();pg.reload(wait_until='domcontentloaded');u.await_native(pg);ax=u.Ax(pg);u.eventually(bound,20);ax.find('Save status: Saved locally','button')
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
    (out/'observations.json').write_text(json.dumps({'metadata':meta,'cases':cases},indent=2,sort_keys=True)+'\n');passed=all(cases[c]['status']=='pass' for c in names);print(f'Same ID {baseline} → candidate: {sum(c["status"]=="pass" for c in cases.values())}/5');return 0 if passed else 1

if __name__=='__main__':sys.exit(main())
