"""Native rendering integration, in a fresh disposable Chrome profile only.
Optional: REV_CHROMIUM=/path/to/full/chromium python tests/editor-live.py
Requires Playwright for Python and the built package in extension/.
Never reads a personal profile or creates a real collaboration session.
"""
import base64,json,os,tempfile,pathlib,sys,time
from playwright.sync_api import sync_playwright

root=pathlib.Path(__file__).resolve().parents[1]
ext=str(root/'extension')
binary=os.environ.get('REV_CHROMIUM') or None
proxy=os.environ.get('REV_BROWSER_PROXY') or None
extra_flags=os.environ.get('REV_CHROME_ARGS','').split()
component=os.environ.get('REV_EDITOR_COMPONENT_HARNESS')=='1'
report={'transport':'component-harness-not-installed' if component else 'actual-unpacked-extension'}
def assert_check(k,v):
    report[k]=bool(v)
    if not v: raise AssertionError(k)
def run():
    with tempfile.TemporaryDirectory(prefix='rev-editor-live-') as tmp,sync_playwright() as p:
        launch=dict(headless=True,ignore_https_errors=bool(os.environ.get('REV_TEST_IGNORE_HTTPS_ERRORS')),ignore_default_args=['--disable-extensions'],args=['--disable-extensions-except='+ext,'--load-extension='+ext]+extra_flags)
        if binary:launch['executable_path']=binary
        if proxy: launch['proxy']={'server':proxy}
        c=p.chromium.launch_persistent_context(tmp,**launch)
        if component:
            # This option is deliberately NOT package/installation evidence. Source files unchanged;
            # our local extension pane is served from a synthetic origin. No third-party data is sent.
            import mimetypes
            from urllib.parse import urlparse,unquote
            def fixture(route):
                fp=(root/'extension'/unquote(urlparse(route.request.url).path).lstrip('/')).resolve()
                if (root/'extension') not in fp.parents or not fp.is_file():return route.abort()
                route.fulfill(status=200,body=fp.read_bytes(),content_type=mimetypes.guess_type(str(fp))[0] or 'application/octet-stream')
            c.route('https://revamped-pane.test/**',fixture)
            c.add_init_script(script=(root/'extension/editor-core.js').read_text()+'\n'+(root/'extension/editor-main.js').read_text())
        page=c.new_page();session=c.new_cdp_session(page);contexts=[]; session.on('Runtime.executionContextCreated', lambda e:contexts.append(e['context']));session.send('Runtime.enable')
        page.on('pageerror',lambda e:print('Page error:',str(e)[:190],file=sys.stderr));page.on('console',lambda m:print('Console:',m.text[:160],file=sys.stderr) if m.type=='error' else None)
        page.goto('https://excalidraw.com/',wait_until='domcontentloaded',timeout=120000)
        page.wait_for_selector('.excalidraw canvas',state='attached',timeout=120000)
        def cid():
            for _ in range(100):
                for ctx in contexts[::-1]:
                    if ctx['auxData'].get('type')!='isolated':continue
                    try:
                        r=session.send('Runtime.evaluate',{'contextId':ctx['id'],'expression':'typeof window.RevEditor === "object"','returnByValue':True})
                        if r['result'].get('value'):return ctx['id']
                    except:pass
                page.wait_for_timeout(100)
            raise RuntimeError('Actual unpacked extension not found in this browser; no integration claim.')
        if component:
            frameid=session.send('Page.getFrameTree')['frameTree']['frame']['id']
            context=session.send('Page.createIsolatedWorld',{'frameId':frameid,'worldName':'qa-editor-component'})['executionContextId']
            src="""globalThis.chrome??={};globalThis.chrome.runtime={getURL:(path)=>'https://revamped-pane.test/'+path};"""+(root/'extension/editor.js').read_text()
            session.send('Runtime.evaluate',{'contextId':context,'expression':src,'returnByValue':True})
        else:context=cid()
        def evaluate(expr):
            r=session.send('Runtime.evaluate',{'contextId':context,'expression':expr,'awaitPromise':True,'returnByValue':True})
            if r.get('exceptionDetails'):raise RuntimeError(r['exceptionDetails'].get('exception',{}).get('description',r['exceptionDetails']))
            return r['result'].get('value')
        native_probe="""() => {let e=document.querySelector('.excalidraw canvas'),f;while(e&&!f){const k=Object.getOwnPropertyNames(e).find(k=>k.startsWith('__reactFiber$'));if(k)f=e[k];e=e.parentElement;}while(f){const a=f.memoizedProps?.value;if(typeof a?.getSceneElements==='function'&&typeof a.getAppState==='function'&&typeof a.getFiles==='function')return a;f=f.return;}throw Error('Native test API not found');}"""
        native_color="state=>("+native_probe+")().updateScene({appState:state,captureUpdate:'NEVER'})"
        assert_check('fresh_native_scene_unmodified_before_opt_in',not evaluate('RevEditor.hasUnsavedNativeScene()'))
        page.evaluate(native_color,{'theme':'dark','viewBackgroundColor':'#fff'});page.wait_for_timeout(130)
        assert_check('theme_only_empty_board_does_not_prompt',not evaluate('RevEditor.hasUnsavedNativeScene()'))
        page.evaluate(native_color,{'viewBackgroundColor':'#fcffe0'});page.wait_for_timeout(130)
        assert_check('native_custom_background_protected_before_opt_in',evaluate('RevEditor.hasUnsavedNativeScene()'))
        page.evaluate(native_color,{'theme':'light','viewBackgroundColor':'#ffffff'});page.wait_for_timeout(100)
        assert_check('read_rejected_before_opt_in', evaluate('RevEditor.getScene().then(()=>false,()=>true)'))
        assert_check('native_editor_ready', evaluate('(async()=>{await RevEditor.setEnabled(true);return (await RevEditor.ready()).available})()'))
        png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lte+NAAAAABJRU5ErkJggg=='
        def el(id,typ,x=0,y=0):
            return dict(type=typ,id=id,x=x,y=y,width=64,height=64,angle=0,strokeColor='#1e1e1e',backgroundColor='transparent',fillStyle='solid',strokeWidth=1,strokeStyle='solid',roughness=1,opacity=100,groupIds=[],frameId=None,roundness=None,seed=123,version=1,versionNonce=123,index='a0' if x==0 else 'a1',isDeleted=False,boundElements=None,updated=1,link=None,locked=False)
        a=el('fixture-a','rectangle');i=el('fixture-img','image',75,10);i.update(fileId='fixture-file',status='saved',scale=[1,1],crop=None)
        scene=dict(type='excalidraw',version=2,source='https://excalidraw.com',elements=[a,i],appState={'viewBackgroundColor':'#f0f0f0','gridModeEnabled':False},files={'fixture-file':dict(id='fixture-file',mimeType='image/png',dataURL=png,created=100)})
        uploaded=evaluate('RevEditor.loadScene("primary",'+json.dumps(scene)+')')
        out=evaluate('RevEditor.getScene("primary")')
        assert_check('native_image_roundtrip',uploaded and [x['id'] for x in out['elements']]==['fixture-a','fixture-img'] and out['files']['fixture-file']['dataURL']==png and out['appState']['viewBackgroundColor']=='#f0f0f0')
        assert_check('native_select_and_move',evaluate('''(async()=>{await RevEditor.command('primary',{type:'select',ids:['fixture-a']});await RevEditor.command('primary',{type:'translate',ids:['fixture-a'],dx:3,dy:7});const e=(await RevEditor.getElements()).find(e=>e.id==='fixture-a');return e.x===3&&e.y===7;})()'''))
        assert_check('native_undo_redo',evaluate("""(async()=>{const sleep=()=>new Promise(r=>setTimeout(r,90));await sleep();await RevEditor.command('primary',{type:'undo'});await sleep();let x=(await RevEditor.getElements())[0]?.x;await RevEditor.command('primary',{type:'redo'});await sleep();return x===0&&(await RevEditor.getElements())[0]?.x===3;})()"""))
        # Enable the native synthetic board's view-only flag through its own imperative API.
        # This is test setup only; the extension has no command to alter a read-only flag.
        set_native_view_only="""value=>{let e=document.querySelector('.excalidraw canvas'),f;while(e&&!f){const k=Object.getOwnPropertyNames(e).find(k=>k.startsWith('__reactFiber$'));if(k)f=e[k];e=e.parentElement;}while(f){const a=f.memoizedProps?.value;if(typeof a?.getSceneElements==='function'&&typeof a.updateScene==='function'){a.updateScene({appState:{viewModeEnabled:value},captureUpdate:'NEVER'});return;}f=f.return;}throw Error('Cannot prepare read-only fixture');}"""
        page.evaluate(set_native_view_only,True);page.wait_for_timeout(130)
        assert_check('native_read_only_rejects_mutation',evaluate("""(async()=>{if(!(await RevEditor.getView()).readOnly)return false;try{await RevEditor.command('primary',{type:'translate',ids:['fixture-a'],dx:9,dy:3});return false;}catch{return true;}})()"""))
        page.evaluate(set_native_view_only,False);page.wait_for_timeout(130)
        assert_check('malformed_import_non_destructive',evaluate('''(async()=>{let fail=false;try{await RevEditor.loadScene('primary',{type:'excalidraw',version:2,elements:[{}]});}catch{fail=true;}return fail&&(await RevEditor.getElements()).length===2;})()'''))
        assert_check('secondary_independently_mounted',evaluate('''(async()=>{const el=document.createElement("div");el.id="rev-qa-split";el.style="position:fixed;inset:0 0 0 50%;z-index:9999";document.body.append(el);return (await RevEditor.mountSecondary(el)).available;})()'''))
        second={**scene,'elements':[el('fixture-b','ellipse')],'files':{}}
        evaluate('RevEditor.loadScene("secondary",'+json.dumps(second)+')')
        assert_check('two_independent_scenes',evaluate('''(async()=>{const a=await RevEditor.getElements("primary"),b=await RevEditor.getElements("secondary");return a.length===2&&a[0].id==="fixture-a"&&b.length===1&&b[0].id==="fixture-b";})()'''))
        # Real element shape on current production: the native N tool creates a stickynote
        # container and a separately bound text. Check both survive each actual renderer.
        sticky_el=el('fixture-sticky','stickynote');sticky_el.update(baseHeight=64,boundElements=[{'type':'text','id':'fixture-label'}],backgroundColor='#ffec99')
        label=el('fixture-label','text',5,5);label.update(containerId=sticky_el['id'],text='Two panes',originalText='Two panes',fontSize=18,fontFamily=1,textAlign='left',verticalAlign='middle',lineHeight=1.25,autoResize=True)
        sticky={'type':'excalidraw','version':2,'elements':[sticky_el,label],'appState':{},'files':{}}
        for pane in ['primary','secondary']:
            evaluate('RevEditor.loadScene('+json.dumps(pane)+','+json.dumps(sticky)+')')
            check=evaluate('RevEditor.getScene('+json.dumps(pane)+')')
            assert_check('bound_sticky_note_roundtrip_'+pane,check['elements'][0]['type']=='stickynote' and check['elements'][1]['containerId']=='fixture-sticky' and check['elements'][1]['text']=='Two panes')
        evaluate('RevEditor.loadScene("primary",'+json.dumps(scene)+')');evaluate('RevEditor.command("primary",{type:"translate",ids:["fixture-a"],dx:3,dy:7})')
        evaluate('RevEditor.loadScene("secondary",'+json.dumps(second)+')')
        assert_check('secondary_edit_does_not_change_primary',evaluate('''(async()=>{await RevEditor.command("secondary",{type:"translate",ids:["fixture-b"],dx:19,dy:23});return (await RevEditor.getElements("secondary"))[0].x===19&&(await RevEditor.getElements("primary"))[0].x===3;})()'''))
        png2='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGOUiHrGgA0wYRUdtBIAEFkBaOXWJLIAAAAASUVORK5CYII='
        second_image={**i,'id':'fixture-img-two'}
        changed={**scene,'elements':[second_image],'files':{'fixture-file':{**scene['files']['fixture-file'],'dataURL':png2}}}
        for pane in ['primary','secondary']:
            val=json.dumps(pane)
            evaluate('RevEditor.loadScene('+val+','+json.dumps(scene)+')')
            evaluate('RevEditor.loadScene('+val+','+json.dumps(changed)+')')
            stored=evaluate('RevEditor.getScene('+val+')')
            raw="() => {const api=("+native_probe+")(),id=api.getSceneElements()[0].fileId;return [id,api.getFiles()[id].dataURL]}"
            renderer=page if pane=='primary' else page.frame(url=lambda url: 'editor-pane.html' in url)
            actual_id,actual_bytes=renderer.evaluate(raw)
            assert_check('same_media_id_isolated_natively_'+pane,actual_id!='fixture-file' and actual_bytes==png2 and stored['elements'][0]['fileId']=='fixture-file' and stored['files']['fixture-file']['dataURL']==png2)
            patch={'type':'patch','elements':[{**i,'id':'component-image'}],'files':scene['files']}
            evaluate('RevEditor.command('+val+','+json.dumps(patch)+')')
            added=evaluate('RevEditor.getScene('+val+')')
            a,b=added['elements']
            assert_check('component_image_conflict_preserves_both_'+pane,a['fileId']!=b['fileId'] and added['files'][a['fileId']]['dataURL']==png2 and added['files'][b['fileId']]['dataURL']==png)
            evaluate('RevEditor.loadScene('+val+','+json.dumps(scene)+')')
            returned=evaluate('RevEditor.getScene('+val+')')
            assert_check('original_media_restored_on_return_'+pane,returned['files']['fixture-file']['dataURL']==png)
        with page.expect_download(timeout=10000) as receipt:
            page.evaluate("""()=>{const url=URL.createObjectURL(new Blob(['synthetic export']));const a=document.createElement('a');a.href=url;a.download='editor-fixture.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}""")
        assert_check('native_download_does_not_disable_primary_or_split',receipt.value.suggested_filename=='editor-fixture.txt' and evaluate('(async()=>RevEditor.allowed()&&(await RevEditor.ready()).available&&(await RevEditor.ready("secondary")).available)()'))
        evaluate('RevEditor.unmountSecondary()');assert_check('secondary_teardown',evaluate('!document.querySelector("#rev-qa-split iframe")'))
        (pathlib.Path(tmp)/'roundtrip.excalidraw').write_text(json.dumps(out))
        # Use the real native import entry point in a different browser context with NO extension.
        clean=p.chromium.launch(headless=True,executable_path=binary,proxy={'server':proxy} if proxy else None,args=extra_flags)
        n=clean.new_page(ignore_https_errors=bool(os.environ.get('REV_TEST_IGNORE_HTTPS_ERRORS')))
        n.goto('https://excalidraw.com/',wait_until='domcontentloaded',timeout=120000);n.wait_for_selector('.excalidraw canvas',state='attached',timeout=120000)
        n.evaluate("""async data=>{const file=new File([JSON.stringify(data)],'roundtrip.excalidraw',{type:'application/vnd.excalidraw+json'});const dt=new DataTransfer();dt.items.add(file);document.querySelector('.excalidraw canvas').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));}""",out)
        read="""() => {let e=document.querySelector('.excalidraw canvas'),f;while(e&&!f){let k=Object.getOwnPropertyNames(e).find(k=>k.startsWith('__reactFiber$'));if(k)f=e[k];e=e.parentElement;}while(f){let a=f.memoizedProps?.value;if(typeof a?.getSceneElements==='function'&&typeof a.getFiles==='function')return {ids:a.getSceneElements().map(e=>e.id),image:a.getFiles()['fixture-file']?.dataURL};f=f.return;}return null;}"""
        n.wait_for_function('('+read+')()?.ids.includes("fixture-img")',timeout=12000)
        d=n.evaluate(read);assert_check('unmodified_website_import',d['ids']==['fixture-a','fixture-img'] and d['image']==png)
        clean.close()
        # Never navigate to a real room or send any collaboration requests.
        assert_check('shared_route_immediately_blocks',evaluate("""(async()=>{window.dispatchEvent(new HashChangeEvent('hashchange'));history.replaceState(null,"","#rev-qa-protected-route");window.dispatchEvent(new HashChangeEvent('hashchange'));let blocked=false;try{await RevEditor.getScene()}catch{blocked=true;}history.replaceState(null,"","/");return blocked&&!RevEditor.allowed();})()"""))
        c.close()
if __name__=='__main__':
    try:run()
    finally:print(json.dumps(report,indent=2))
