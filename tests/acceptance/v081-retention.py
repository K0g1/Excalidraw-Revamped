#!/usr/bin/env python3
"""Isolate settings retention and observer effects in fresh Chromium profiles.

Use the exact checked ZIP and the pinned Chromium executable. Installed cases
seed only a blank disposable OPFS workspace and route every site request to
packaged fixture bytes. Clean/forced cases never query accessibility in the
measured profile; a separate, discarded profile scouts a trusted click point.
No heap dumps, existing browser profiles, user drawings or site access.
"""
import argparse
from collections import Counter
from contextlib import contextmanager
import hashlib
import importlib.util
import json
import mimetypes
from pathlib import Path
import sys
import tempfile
import time
from urllib.parse import unquote, urlsplit
from playwright.sync_api import Error as PlaywrightError, sync_playwright
from live import Ax, eventually

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('retention_workflow', HERE/'v07-workflow.py')
W = importlib.util.module_from_spec(SPEC); SPEC.loader.exec_module(W)
NATIVE = W.native.NATIVE
SYNTHETIC = 'https://retention-fixture.test/'
PLAIN_HTML = '''<!doctype html><meta charset=utf-8>
<style>body{font: 16px system-ui}.qa-retention-control{height:55vh;overflow:auto}</style>
<div id="root">Disposable browser control</div><div id="shell"></div><script>
const sh=document.querySelector('#shell').attachShadow({mode:'closed'}),canvas=document.querySelector('#root');
const start=document.createElement('button');start.textContent='Settings';sh.append(start);
let active=null;window.qaWeakRefs=[];
document.addEventListener('keydown',e=>{
  if(e.isTrusted&&e.key==='Escape'&&active){
    active.remove();active=null;canvas.inert=false;start.focus();
  }
});
start.addEventListener('click',e=>{
  if(!e.isTrusted||active)return;
  const dialog=document.createElement('section');
  dialog.className='qa-retention-control';dialog.setAttribute('role','dialog');
  dialog.setAttribute('aria-label','Workspace settings');dialog.tabIndex=-1;
  for(let i=0;i<96;i++){
    const row=document.createElement('label'), title=document.createElement('span'), select=document.createElement('select');
    title.textContent='Setting '+i;title.id='qa-setting-'+i;select.setAttribute('aria-labelledby',title.id);
    for(const name of ['Alpha','Beta','Gamma','Delta']){
      const opt=document.createElement('option');opt.textContent=name;select.append(opt);
    }
    select.addEventListener('change',()=>{row.dataset.value=select.value;});
    row.append(title,select);dialog.append(row);
  }
  sh.append(dialog);active=dialog;window.qaWeakRefs.push(new WeakRef(dialog));canvas.inert=true;dialog.focus();
});
</script>'''
INERT = "Boolean(document.querySelector('body > #root')?.inert)"

def worker_base(ctx, manifest, queue):
    expected = '/' + manifest['background']['service_worker']
    def find():
        for worker in ctx.service_workers:
            u = urlsplit(worker.url)
            if (u.scheme, u.path, u.fragment, u.query) != ('chrome-extension', expected, '', ''):
                continue
            try:
                identity = worker.evaluate("""()=>{const r=globalThis.chrome?.runtime,m=r?.getManifest?.();
                    return m?[r.id,m.name,m.version,m.background?.service_worker]:null;}""")
            except PlaywrightError:
                continue
            if identity == [u.hostname, manifest['name'], manifest['version'], expected[1:]]:
                return f'chrome-extension://{u.hostname}/'
        queue.wait_for_timeout(55)  # pump Playwright's worker event transport
    return eventually(find,20)

@contextmanager
def opened(browser, binary, ext, manifest, mode):
    with tempfile.TemporaryDirectory(prefix='exr-retention-profile-') as profile:
        flags = ['--disable-dev-shm-usage','--site-per-process','--no-first-run']
        if mode in ('forced','inspected','scout'):
            flags.append('--force-renderer-accessibility')
        if ext:
            flags.extend(['--disable-extensions-except='+str(ext),'--load-extension='+str(ext)])
        ctx = browser.chromium.launch_persistent_context(
            profile, executable_path=binary, headless=True, args=flags,
            ignore_default_args=['--disable-extensions'] if ext else None,
            viewport={'width':1630,'height':960}, screen={'width':1920,'height':1280})
        try:
            initial=ctx.pages[0]
            ref=worker_base(ctx,manifest,initial) if ext else None
            missed=[]
            def route(rt):
                url=rt.request.url
                if not ext:
                    if url==SYNTHETIC:
                        return rt.fulfill(content_type='text/html',body=PLAIN_HTML)
                    missed.append(urlsplit(url).hostname);return rt.abort()
                if url.startswith(ref):
                    return rt.continue_()
                u=urlsplit(url)
                if u.scheme!='https' or u.hostname not in ('excalidraw.com','reference.test'):
                    missed.append(u.hostname);return rt.abort()
                if url==W.HOST:
                    html=W.resume.HTML.replace('<script src="/editor-core.js"></script>','')
                    return rt.fulfill(content_type='text/html',body=html)
                file=(ext/unquote(u.path).lstrip('/')).resolve()
                if file.is_relative_to(ext) and file.is_file():
                    mime='text/javascript' if file.suffix in ('.js','.mjs') else mimetypes.guess_type(file)[0]
                    return rt.fulfill(content_type=mime or 'application/octet-stream',body=file.read_bytes())
                return rt.abort()
            ctx.route('**/*',route)
            if ext:
                store=ctx.new_page();store.goto(ref+'workspace-picker.html#companion')
                store.evaluate("""async()=>{
                    const {Database,Manager,blankScene}=RevWorkspaceCore,db=await Database.open();
                    try{const m=await Manager.open(db),d=await navigator.storage.getDirectory();
                      await m.attach(await d.getDirectoryHandle('Settings retention fixture',{create:true}));
                      await m.createFile('Plan',blankScene());
                      await m.setMeta('workspace-ui-v1',{tabs:['Plan.excalidraw'],primary:'Plan.excalidraw',
                        active:'primary',split:false,side:true});
                    }finally{db.db.close();}
                }""")
            page=ctx.new_page();page.bring_to_front()
            errors=[];page.on('pageerror',lambda error:errors.append(str(error).splitlines()[0]))
            page.goto(W.HOST if ext else SYNTHETIC,wait_until='domcontentloaded')
            if ext:
                W.native.await_native(page)
                assert page.evaluate("async()=>await fixtureAsk('ready')")['available']
                # No AX queries are needed to wait for the actual workspace:
                # the launcher host mounts after cold read, but opening the
                # Settings toolbar itself is the positive readiness barrier.
                page.locator('#exr-shell').wait_for(state='attached')
            page.wait_for_function("document.hasFocus() && !document.hidden && !("+INERT+")")
            yield page,ctx,missed,errors
        finally:
            ctx.close()

def scout(browser,binary,ext,manifest):
    with opened(browser,binary,ext,manifest,'scout') as (page,ctx,missed,errors):
        ax=Ax(page)
        try:
            if ext:
                ax.find('Plan','tab');ax.find('Save status: Saved locally','button')
            node=ax.find('Settings','button')
            quad=ax.c.send('DOM.getBoxModel',{'backendNodeId':node['backendDOMNodeId']})['model']['content']
            return [sum(quad[::2])/4,sum(quad[1::2])/4]
        finally:
            ax.c.detach()

def detached_summary(cdp):
    try:
        rows=cdp.send('DOM.getDetachedDomNodes').get('detachedNodes',[])
        names=Counter()
        dialog_roots=0
        for row in rows:
            node=row.get('treeNode',{})
            names[node.get('nodeName','unknown')]+=1
            attrs=dict(zip(node.get('attributes',[])[::2],node.get('attributes',[])[1::2]))
            dialog_roots+=bool({'cover','dialog','studio','qa-retention-control'}&set(attrs.get('class','').split()))
        return {'roots':len(rows),'dialogRoots':dialog_roots,'retainedWrapperIds':sum(len(r.get('retainedNodeIds',[])) for r in rows),
                'rootNodeNames':names.most_common(15)}
    except PlaywrightError as e:
        return {'unavailable':str(e).splitlines()[0][:160]}

def probe(browser,binary,ext,manifest,mode,click,cycles):
    with opened(browser,binary,ext,manifest,mode) as (page,ctx,missed,errors):
        ax=Ax(page) if mode=='inspected' else None
        if ax and ext:
            ax.find('Plan','tab');ax.find('Save status: Saved locally','button')
        mem=ctx.new_cdp_session(page)
        def snapshot():
            page.wait_for_timeout(200)
            for _ in range(2):
                mem.send('HeapProfiler.collectGarbage')
                page.wait_for_timeout(45)
            out={'dom':mem.send('Memory.getDOMCounters'),'heap':mem.send('Runtime.getHeapUsage')}
            if not ext:
                out['weakDialogWrappersStillAlive']=page.evaluate("qaWeakRefs.filter(r=>r.deref()?.isConnected===false).length")
            return out
        def open_dialog():
            if ax:
                ax.click('Settings','button')
                ax.find('Workspace settings','dialog')
            else:
                completed=False
                # The same already verified point can be clicked after cold
                # load, but never again after an inert dialog has appeared.
                for i in range(3):
                    page.mouse.click(*click)
                    try:
                        page.wait_for_function(INERT,timeout=2000);completed=True;break
                    except PlaywrightError:
                        if page.evaluate(INERT):completed=True;break
                assert completed, 'The trusted click did not open the exact Settings dialog'
            assert page.evaluate(INERT)
        def close_dialog():
            page.keyboard.press('Escape')
            page.wait_for_function('!('+INERT+')')
            if ax:
                eventually(lambda:not ax.names(['dialog']),5)
        result={'browser':page.evaluate('navigator.userAgent'),'mode':mode,'cycleCount':cycles,'boot':snapshot()}
        open_dialog();result['firstOpen']=snapshot();close_dialog();result['warmClosed']=snapshot()
        for step in range(1,cycles*2+1):
            open_dialog();close_dialog()
            if step in (1,cycles,cycles*2):
                result[f'closed{step}']=snapshot()
        if ax:
            ax.c.detach()
            result['afterInspectorDetached']=snapshot()
        result['closedBatchGrowth']={}
        for label,begin,end in [('first','warmClosed',f'closed{cycles}'),('second',f'closed{cycles}',f'closed{cycles*2}')]:
            x,y=result[begin],result[end]
            result['closedBatchGrowth'][label]={
                **{k:y['dom'][k]-x['dom'][k] for k in ('documents','nodes','jsEventListeners')},
                'v8UsedBytes':y['heap']['usedSize']-x['heap']['usedSize']}
        # The DOM profiler can itself bind node IDs. Use it once, only AFTER
        # completing all scoped counter/heap/WeakRef measurements.
        result['detachedNodeSummary']=detached_summary(mem)
        mem.detach()
        assert not missed and not errors, (missed,errors)
        return result

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--zip',type=Path,required=True);p.add_argument('--digest',required=True);p.add_argument('--version',required=True)
    p.add_argument('--browser',required=True);p.add_argument('--out',type=Path,required=True)
    p.add_argument('--modes',nargs='+',choices=['clean','forced','inspected'],default=['clean','forced','inspected'])
    p.add_argument('--cycles',type=int,default=8);p.add_argument('--controls',action='store_true')
    p.add_argument('--expect-bounded-settings',action='store_true',help='Fail on detached Settings dialogs or more than incidental node/listener noise on the clean lane.')
    a=p.parse_args()
    assert __debug__ and 2<=a.cycles<=30 and len(a.modes)==len(set(a.modes))
    assert not a.expect_bounded_settings or 'clean' in a.modes
    digest=hashlib.sha256(a.zip.read_bytes()).hexdigest();assert digest==a.digest
    a.out.mkdir(parents=True,exist_ok=True)
    report={'version':a.version,'sha256':digest,'scope':'Real installed Chromium, blank OPFS and settings only; separate profiles per observer mode',
            'product':{},'browserControl':{}}
    def save(): (a.out/'retention.json').write_text(json.dumps(report,indent=2)+'\n')
    with tempfile.TemporaryDirectory(prefix='exr-retention-artifact-') as temp,sync_playwright() as pw:
        ext=Path(temp)/'extension';manifest=W.native.unpack(a.zip,ext,a.version)
        pt=scout(pw,a.browser,ext,manifest)
        for mode in a.modes:
            report['product'][mode]=probe(pw,a.browser,ext,manifest,mode,pt,a.cycles);save()
        if a.controls:
            pt=scout(pw,a.browser,None,None)
            for mode in a.modes:
                report['browserControl'][mode]=probe(pw,a.browser,None,None,mode,pt,a.cycles);save()
    if a.expect_bounded_settings:
        clean=report['product']['clean']
        growth=clean['closedBatchGrowth']
        # Tolerate a few unrelated DOM mutations; no detached modal roots
        # are allowed and no batch can accumulate a full page of controls.
        bounded=(clean['detachedNodeSummary'].get('dialogRoots')==0 and
                 all(v['documents']==0 and v['nodes']<=40 and v['jsEventListeners']<=2 for v in growth.values()))
        report['boundedSettingsRetention']={'pass':bounded,'evidence':growth,'detached':clean['detachedNodeSummary']}
        save()
        assert bounded,report['boundedSettingsRetention']
    print(json.dumps(report,indent=2))

if __name__=='__main__':
    main()
