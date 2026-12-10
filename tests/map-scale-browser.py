#!/usr/bin/env python3
"""Exercise real keys in the bundled native Excalidraw renderer; no external site requests.
This is renderer-component acceptance, not evidence of a Web Store install or a live-host release.
Use --extension pointing to the unpacked extension and --out pointing to an evidence folder.
"""
import argparse, importlib.util, json, math, mimetypes, os, sys, unicodedata
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright

def run(extension,qa_path,out,binary):
    sys.path.insert(0,str(qa_path))
    sp=importlib.util.spec_from_file_location('scale_native_fixture',qa_path/'fit-upgrade.py')
    q=importlib.util.module_from_spec(sp);sp.loader.exec_module(q)
    here='https://excalidraw.com/'; realm='https://local-editor.test/';out.mkdir(parents=True,exist_ok=True)
    assert 'editor-scale.js' in (extension/'editor-pane.html').read_text()
    with sync_playwright() as ph:
        b=ph.chromium.launch(headless=True,**({'executable_path':binary} if binary else {}),args=['--disable-dev-shm-usage'])
        ctx=b.new_context(viewport={'width':1350,'height':850},device_scale_factor=1)
        pg=ctx.new_page()
        def route(rt):
            if rt.request.url==here:
                return rt.fulfill(status=200,content_type='text/html',body='<style>body{margin:0}iframe{width:100vw;height:100vh;border:0}</style><iframe src="'+realm+'editor-pane.html"></iframe>')
            if rt.request.url.startswith(realm):
                f=(extension/unquote(urlsplit(rt.request.url).path).lstrip('/')).resolve()
                if f.is_relative_to(extension) and f.is_file():return rt.fulfill(status=200,content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes())
            return rt.abort()
        ctx.route('**/*',route);pg.goto(here);pg.wait_for_timeout(350);frame=next(f for f in pg.frames if f.url.startswith(realm))
        pg.evaluate("""origin=>{const c=new MessageChannel(),pending=new Map();let i=0;
        window.ask=(op,value)=>new Promise((ok,no)=>{const id=++i;pending.set(id,[ok,no]);c.port1.postMessage({id,op,value});});
        c.port1.onmessage=e=>{const m=e.data;if(!m.id)return;const f=pending.get(m.id);pending.delete(m.id);m.ok?f[0](m.result):f[1](Error(m.error));};
        document.querySelector('iframe').contentWindow.postMessage({kind:'excalidraw-revamped:secondary-v1'},origin,[c.port2]);}""",realm.rstrip('/'))
        assert pg.evaluate("ask('ready')")['available'];q.await_native(frame)
        ids=['short','large','ellipse','diamond','rounded-center'];inactive=['locked','sticky','undersize'];keys=ids+inactive
        src=q.F.drawing()
        keep=keys+['wire']+[k+'-label' for k in keys];src['elements']=[e for e in src['elements'] if e['id'] in keep]
        for e in src['elements']:
            if e['id']=='rounded-center-label':e.update(originalText='Rounded\nlabel',text='Rounded\nlabel',fontSize=21)
        pg.evaluate("s=>ask('load',s)",src);pg.wait_for_timeout(500);q.await_native(frame)
        def native():return q.F.index(q.native_elements(frame))
        def hot(key,wait=400):
            pg.keyboard.press(key);pg.wait_for_timeout(wait)
        def select(items):q.select_native(frame,items)
        def notice():return frame.locator('#notice').inner_text() if frame.locator('#notice').count() else ''
        def near(a,b,tol=.026):assert abs(a-b)<tol,(a,b)
        def geom_check(A,B):
            assert set(A)==set(B)
            for key in A:
                l,r=A[key],B[key]
                for k in ['x','y','width','height','angle','fontSize']:
                    near(l.get(k) or 0,r.get(k) or 0)
                for k in ['id','type','originalText','fontFamily','lineHeight','startBinding','endBinding','containerId','boundElements','groupIds','frameId','locked','textAlign','verticalAlign','roundness']:
                    assert l.get(k)==r.get(k),(key,k,l.get(k),r.get(k))
                assert unicodedata.normalize('NFC',l.get('text',''))==unicodedata.normalize('NFC',r.get('text','')),(key,'displayed text')
                for x,y in zip(l.get('points',[]),r.get('points',[])):
                    near(x[0],y[0]);near(x[1],y[1])
        # Build correctly measured starting boxes with native Fit then canonicalize its
        # layout through native Undo/Redo. No resize command is used to set this baseline.
        select(ids);hot('Alt+Shift+E',900);hot('Control+z');hot('Control+Shift+z',600)
        # Keep real screenshot scale constant across both frames.
        q.show_shapes(frame,['short','large','ellipse']);pg.wait_for_timeout(250);select([*ids[:-1],'rounded-center-label',*inactive])
        before=native();pg.screenshot(path=str(out/'scale-before.png'));hot('Alt+e',700);after=native()
        assert 'Resized' in notice(),notice();pg.screenshot(path=str(out/'scale-after.png'))
        notes={};stable=['originalText','fontFamily','lineHeight','containerId','boundElements','groupIds','frameId','locked','textAlign','verticalAlign','angle','roundness']
        for k in ids:
            for field in ['width','height']:near(after[k][field],before[k][field]*1.25)
            assert math.dist(q.F.center(before[k]),q.F.center(after[k]))<.026
            ll=k+'-label';near(after[ll]['fontSize'],before[ll]['fontSize']*1.25)
            for prop in stable:
                for eid in [k,ll]:assert before[eid].get(prop)==after[eid].get(prop),(eid,prop)
            assert after[ll]['fontSize']>=before[ll]['fontSize']
            notes[k]=q.F.optical_check(frame,after[k],after[ll])
        for k in inactive:
            assert after[k]==before[k] and after[k+'-label']==before[k+'-label'],(k,'unsafe item changed')
        # Verify edge attaches to the intended face, including the actual boundary gap.
        for side,pos,field in [(1,0,'startBinding'),(0,-1,'endBinding')]:
            gaps=[]
            for data in [before,after]:
                w=data['wire'];node=data[w[field]['elementId']];x,y=w['points'][pos];
                gaps.append((w['x']+x-node['x']-side*node['width'],w['y']+y-node['y']-node['height']/2))
            assert math.dist(*gaps)<.3,('detached endpoint',gaps)
        hot('Control+z');geom_check(before,native())
        hot('Control+Shift+z');geom_check(after,native())
        hot('Alt+c',500);restored=native();geom_check(before,restored)
        select(['rounded-center']);hot('Alt+]');hull=native()
        k='rounded-center'
        near(max(hull[k]['width'],hull[k]['height']),max(before[k]['width'],before[k]['height'])+20)
        near(hull[k+'-label']['fontSize'],before[k+'-label']['fontSize'])
        hot('Alt+[');geom_check(before,native())
        report={'renderer':'real bundled Excalidraw, locally served secondary component, network blocked',
          'browser':b.version,'shapesWithIndependentOpticalChecks':notes,'unsupportedUnchanged':inactive,
          'bothEndsStillAttached':True,'nativeUndoRedo':True,'reciprocalKey':True,'shapeOnlyPair':True}
        (out/'scale-renderer.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2));b.close()

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--extension',type=Path,required=True);p.add_argument('--qa',type=Path,default=Path(__file__).parent/'acceptance');p.add_argument('--out',type=Path,required=True);p.add_argument('--browser',default=os.environ.get('CHROMIUM_PATH'));a=p.parse_args();run(a.extension.resolve(),a.qa.resolve(),a.out.resolve(),a.browser)
