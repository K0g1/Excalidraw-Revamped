"""Exercises the shipped shell with real persistent OPFS, IDB, and the pinned native
Excalidraw renderer. In --installed mode, Chrome also runs the actual manifest,
worker and isolated RPC. No live site or user filesystem is used. Component mode
substitutes a direct Manager transport only; permission transition uses a synthetic grant.
"""
import argparse,importlib.util,json,mimetypes,os,subprocess,sys,tempfile,time
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.sync_api import sync_playwright
T=Path(__file__).resolve().parent
sys.path.insert(0,str(T/'acceptance'))
from live import Ax,eventually
spec=importlib.util.spec_from_file_location('pdf_board_fixture',T/'pdf-board-browser.py')
fixture=importlib.util.module_from_spec(spec);spec.loader.exec_module(fixture)
spec=importlib.util.spec_from_file_location('native_receipt',T/'acceptance'/'fit-upgrade.py')
native_receipt=importlib.util.module_from_spec(spec);spec.loader.exec_module(native_receipt)
NATIVE=native_receipt.NATIVE
HOST='https://excalidraw.com/'
# Writable proof fixture uses a closed auxiliary channel to the native renderer.
# The production extension has no exported test API.
HTML=fixture.HTML.replace('window.postMessage({kind:"excalidraw-revamped:secondary-v1"}','''const pending=new Map();let seq=0;window.fixtureAsk=(op,value)=>new Promise((yes,no)=>{const id=++seq;pending.set(id,[yes,no]);c.port1.postMessage({id,op,value});});c.port1.onmessage=({data:m})=>{if(!m.id)return;const f=pending.get(m.id);if(f){pending.delete(m.id);m.ok?f[0](m.result):f[1](Error(m.error));}};window.postMessage({kind:"excalidraw-revamped:secondary-v1"}''')
SEED="""async()=>{const {Database,Manager,blankScene}=RevWorkspaceCore;const db=await Database.open(),r=await(await navigator.storage.getDirectory()).getDirectoryHandle('Resume QA',{create:true}),m=await Manager.open(db);await m.attach(r);await m.createFolder('Nested');
const item=(id)=>({x:15,y:15,width:100,height:64,angle:0,strokeColor:'#232323',backgroundColor:'#ffe1a1',fillStyle:'solid',strokeWidth:1,strokeStyle:'solid',roughness:0,opacity:100,groupIds:[],frameId:null,index:'a0',roundness:null,seed:1,version:1,versionNonce:42,isDeleted:false,boundElements:[],updated:1,link:null,locked:false,id,type:'rectangle'});
for(const [n,id] of [['Alpha','a'],['Nested/Beta','b'],['Gamma','g']]){const s=blankScene();s.elements=[item(id)];await m.createFile(n,s);}
await m.importFile('Nested','Paper.PDF',new Blob([Uint8Array.from([37,80,68,70,45,49,46,52,10,0,190])]));
await m.setMeta('workspace-ui-v1',{tabs:['Alpha.excalidraw','Nested/Beta.excalidraw','Gamma.excalidraw'],recent:['Nested/Beta.excalidraw','Alpha.excalidraw'],favs:[],pins:[],side:true,folds:[],primary:null,secondary:null,active:'primary',split:false});return m.activeId;}"""
UISTUB="""(async()=>{
  const manager=await RevWorkspaceCore.Manager.open(await RevWorkspaceCore.Database.open());
  const wire=Object.create(manager);
  wire.read=async(path)=>{
    if(sessionStorage.getItem("qa-hold-read")===path){
      sessionStorage.setItem("qa-read-held","1");
      while(sessionStorage.getItem("qa-hold-read"))await new Promise(r=>setTimeout(r,12));
    }
    return manager.read(path);
  };
  wire.permission=async request=>{if(request)localStorage.removeItem('qa-denied');return localStorage.getItem('qa-denied')?'prompt':manager.permission(false);};
  wire.keepDraft=(p,s,r)=>manager.keepDraft(p,s,r,'qa-tab');
  wire.getDraft=p=>manager.getDraft(p,'qa-tab');
  wire.clearDraft=(p,t)=>manager.clearDraft(p,t,'qa-tab');
  wire.setUiSession=async(state)=>{
    await manager.setMeta("workspace-ui-v1",state);
    // Delay only the receipt after real disk binding and real IDB persistence.
    // This deterministically leaves the actual startup mutex occupied.
    if(state.primary&&sessionStorage.getItem('qa-delay-resume')){
      sessionStorage.setItem('qa-resume-persist-held','1');
      while(sessionStorage.getItem('qa-delay-resume'))await new Promise(r=>setTimeout(r,12));
    }
  };
  Object.defineProperty(globalThis,'RevWorkspace',{value:{open:async()=>wire}});
  const rt={getURL:n=>'https://reference.test/'+n,sendMessage:async()=>({ok:true}),onMessage:{addListener(){}}};
  globalThis.chrome??={};chrome.runtime=rt;chrome.storage={local:{get:async key=>({[key]:null}),set:async()=>{}},onChanged:{addListener(){}}};
})()"""
def main():
    pa=argparse.ArgumentParser();pa.add_argument('--extension',type=Path,default=T.parent/'extension');pa.add_argument('--browser',default=os.environ.get('CHROME_BIN'));pa.add_argument('--installed',action='store_true');pa.add_argument('--out',type=Path);args=pa.parse_args()
    e=args.extension.resolve();events=[];browserargs=['--disable-dev-shm-usage','--force-renderer-accessibility']
    opts={'headless':True,'args':browserargs,'viewport':{'width':1400,'height':850},'device_scale_factor':1}
    if args.browser:opts['executable_path']=args.browser
    elif args.installed:opts['channel']='chromium'
    if args.installed:opts['ignore_default_args']=['--disable-extensions'];browserargs.extend(['--disable-extensions-except='+str(e),'--load-extension='+str(e)])
    def passed(key):events.append(key);print('PASS',key,flush=True)
    with sync_playwright() as pw,tempfile.TemporaryDirectory(prefix='exr-run-') as tmp:
        ctx=pw.chromium.launch_persistent_context(tmp,**opts)
        def serve(rt):
            u=urlsplit(rt.request.url)
            # Let the installed extension load its own checked package, never
            # route its pages through the mock web host or abort their scripts.
            if args.installed and u.scheme=='chrome-extension':return rt.continue_()
            if u.hostname not in ('excalidraw.com','reference.test'):return rt.abort()
            if u.hostname=='excalidraw.com' and u.path=='/':return rt.fulfill(content_type='text/html',body=HTML)
            if u.path=='/seed':return rt.fulfill(content_type='text/html',body='<title>Disposable setup</title>')
            f=(e/unquote(u.path).lstrip('/')).resolve()
            if not f.is_relative_to(e) or not f.is_file():return rt.abort()
            rt.fulfill(content_type='text/javascript' if f.suffix in ('.js','.mjs') else mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes())
        ctx.route('**/*',serve)
        pg=ctx.pages[0];pg.set_default_timeout(9000);source=lambda n:(e/n).read_text()
        storepg=None
        if args.installed:
            def worker():
                return next((w for w in ctx.service_workers if w.url.startswith('chrome-extension://')),None)
            w=worker() or ctx.wait_for_event('serviceworker',timeout=20000)
            storepg=ctx.new_page();storepg.goto(w.url.rsplit('/',1)[0]+'/workspace-picker.html#companion')
        else:
            storepg=ctx.new_page();storepg.goto(HOST+'seed');storepg.add_script_tag(path=str(e/'workspace-core.js'))
        storepg.evaluate(SEED)
        def storage(js):
            return storepg.evaluate("async()=>{const m=await RevWorkspaceCore.Manager.open(await RevWorkspaceCore.Database.open());"+js+"}")
        def open_page(fresh=False,native=None,deny=False,hold_resume=False,held_width=None):
            nonlocal pg
            if fresh:pg.close();pg=ctx.new_page()
            pg.bring_to_front()
            if pg.url==HOST:pg.reload(wait_until='domcontentloaded')
            else:pg.goto(HOST,wait_until='domcontentloaded')
            pg.locator('.excalidraw canvas').first.wait_for(timeout=25000)
            pg.evaluate("async()=>await fixtureAsk('ready')")
            if not args.installed:
                if held_width is not None:
                    # Reproduce a delayed ResizeObserver delivery: hold only
                    # the native API's reported width, never render, scroll,
                    # zoom, scene edits or actual DOM/canvas geometry.
                    pg.evaluate('w=>{const api='+NATIVE+''', get=api.getAppState;
                      api.getAppState=()=>({...get.call(api),width:w});
                      window.releaseReportedWidth=()=>{api.getAppState=get;};
                      if(api.getAppState().width!==w)throw Error("Width hold failed");}''',held_width)
                if native:
                    s=storage("return (await m.read('Alpha.excalidraw')).scene;");s['elements'][0]['id']=native
                    pg.evaluate("s=>fixtureAsk('load',s)",s)
                pg.evaluate("d=>d?localStorage.setItem('qa-denied','1'):localStorage.removeItem('qa-denied')",deny)
                pg.evaluate('hold=>{sessionStorage.removeItem("qa-resume-persist-held");if(hold)sessionStorage.setItem("qa-delay-resume","1");else sessionStorage.removeItem("qa-delay-resume");}',hold_resume)
                pg.evaluate(source('editor-main.js'))
                c=ctx.new_cdp_session(pg);fid=c.send('Page.getFrameTree')['frameTree']['frame']['id'];cid=c.send('Page.createIsolatedWorld',{'frameId':fid,'worldName':'workspace-file-component'})['executionContextId']
                def ev(s):
                    out=c.send('Runtime.evaluate',{'expression':s,'contextId':cid,'returnByValue':True,'awaitPromise':True})
                    if out.get('exceptionDetails'):raise Exception(out['exceptionDetails'])
                ev(source('workspace-core.js'));ev(UISTUB)
                for n in ['editor.js','keyboard.js','ui-theme.js','settings-studio.js','app.js']:ev(source(n))
                pg.add_style_tag(path=str(e/'styles.css'))
                c.detach()
            return Ax(pg)
        ax=open_page(native='different-before-resume')
        def exists(p):return storage("return (await m.listEntries("+json.dumps(p.rpartition('/')[0])+")).some(e=>e.path==="+json.dumps(p)+");")
        def selected(name,role,nodes=None):
            return any(any(prop.get('name')=='selected' and prop.get('value',{}).get('value')==True for prop in n.get('properties',[])) for n in (ax.nodes() if nodes is None else nodes) if n.get('role',{}).get('value')==role and (n.get('name',{}).get('value','')==name or role=='treeitem' and name in n.get('name',{}).get('value','')))
        def navigation_busy():
            return any(x.get('name')=='busy' and x['value'].get('value')
                for x in ax.find('Open whiteboards','tablist').get('properties',[]))
        def bound(label,*,in_flight=False):
            # The selected row and saved badge can precede the session-write
            # receipt. A menu command or editor gesture during that interval
            # is deliberately refused. Only tests holding that receipt on
            # purpose should observe the intermediate state and act on it.
            eventually(lambda:selected(label,'tab') and selected(label,'treeitem'),15)
            if in_flight:
                ax.find('Save status: Saved locally','button')
                assert navigation_busy()
                return
            state={}
            def ready():
                nodes=ax.nodes()
                def control(name,role):
                    return next((n for n in nodes if n.get('backendDOMNodeId')
                        and n['role']['value']==role and n.get('name',{}).get('value')==name),None)
                bar=control('Open whiteboards','tablist')
                state.update(tab=selected(label,'tab',nodes),row=selected(label,'treeitem',nodes),
                    saved=bool(control('Save status: Saved locally','button')),
                    idle=bool(bar) and not any(x.get('name')=='busy' and x['value'].get('value')
                        for x in bar.get('properties',[])))
                state.update(pg.evaluate("""()=>{const el=document.querySelector('.excalidraw');
                    return {foreground:document.hasFocus()&&!document.hidden,unlocked:!!el&&!el.closest('[inert]')};}"""))
                return all(state.values())
            try:eventually(ready,9)
            except AssertionError as err:raise AssertionError(('Board not ready for input',label,state)) from err
        def content():
            return pg.evaluate("async()=>(await fixtureAsk('scene')).elements.map(x=>x.id)")
        def disk(path):return storage("return (await m.read("+json.dumps(path)+")).scene.elements.map(x=>x.id)")
        def camera(target=None):
            # Independent optical geometry: native scroll/zoom plus the
            # rendered canvas bounds, not the camera helper under test.
            return (target or pg).evaluate('()=>{const a='+NATIVE+'''.getAppState(),
              r=document.querySelector('.excalidraw canvas.interactive').getBoundingClientRect(),z=a.zoom.value;
              return [r.width/(2*z)-a.scrollX,r.height/(2*z)-a.scrollY,z];}''')
        def camera_equal(a,b,tolerance=.02):
            return all(abs(x-y)<tolerance for x,y in zip(a[:2],b[:2])) and abs(a[2]-b[2])<1e-8
        def camera_check(expect,target=None):
            try:eventually(lambda:camera_equal(expect,camera(target)),8)
            except AssertionError as e:raise AssertionError(f'visible camera mismatch: expected {expect}, observed {camera(target)}') from e
        def pan_zoom(dx,dy,delta,target=None):
            # Trusted middle-drag and Ctrl+wheel in the visible native canvas.
            # Read actual scene centre afterwards instead of asserting our own
            # test input against the same helper that writes it.
            surf=(target or pg).locator('canvas.interactive').first.bounding_box()
            px=surf['x']+surf['width']*.57;py=surf['y']+surf['height']*.54
            start=camera(target)
            pg.mouse.move(px,py);pg.mouse.down(button='middle')
            try:pg.mouse.move(px+dx,py+dy,steps=7)
            finally:pg.mouse.up(button='middle')
            eventually(lambda:abs(camera(target)[0]-start[0])+abs(camera(target)[1]-start[1])>5)
            pg.keyboard.down('Control')
            try:pg.mouse.wheel(0,delta)
            finally:pg.keyboard.up('Control')
            eventually(lambda:abs(camera(target)[2]-start[2])>.005)
            pg.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
            return camera(target)
        bound('Beta');assert content()==['b'];passed('legacy tabs with no primary restore under a collapsed folder and focus the matching row')
        if not args.installed:
            rec=storage('return await m.listCanvasBackups()');assert len(rec)==1 and rec[0]['reason']=='Previous canvas'
            assert not storage("return (await m.listEntries('')).some(e=>e.name.includes('recovered'));")
            # Click the same UI the user would to save an unlinked drawing as a new file.
            ax.click('Workspace options','button');ax.click('Recover a previous canvas','menuitem');ax.click('Previous canvas · Beta.excalidraw','button',contains=True)
            path=eventually(lambda:storage("return (await m.listEntries('')).find(e=>e.path.includes('(recovered'))?.path || '';"))
            assert disk(path)==['different-before-resume'] and disk('Nested/Beta.excalidraw')==['b']
            passed('divergent native drawing safely archived, then explicitly recovered without altering original')
        ax.click('Alpha','tab');bound('Alpha');assert not selected('Beta','treeitem');assert content()==['a']
        ax.click('Beta','tab');bound('Beta');assert not selected('Alpha','treeitem')
        passed('top tab switches move the explorer highlight and linked canvas together')
        # The first camera in each board is intentionally different and both
        # files' real on-disk content revisions must remain exactly unchanged.
        paths=['Nested/Beta.excalidraw','Alpha.excalidraw']
        revisions=lambda:[storage("return (await m.read("+json.dumps(p)+")).revision;") for p in paths]
        original=revisions()
        beta_pan=pan_zoom(-143,84,190)
        ax.click('Alpha','tab');bound('Alpha')
        alpha_pan=pan_zoom(102,-69,-260)
        assert not camera_equal(beta_pan,alpha_pan)
        ax.click('Beta','tab');bound('Beta');camera_check(beta_pan)
        ax.click('Alpha','tab');bound('Alpha');camera_check(alpha_pan)
        ax.click('Beta','tab');bound('Beta');camera_check(beta_pan)
        assert original==revisions()
        passed('trusted native pan and zoom, two distinct per-file cameras restored on repeated trusted tab switches without a disk write')
        if not args.installed:
            pg.evaluate("sessionStorage.setItem('qa-delay-resume','1')")
            ax.click('Alpha','tab');bound('Alpha',in_flight=True)
            pg.wait_for_function("sessionStorage.getItem('qa-resume-persist-held')==='1'")
            ax.click('Beta','tab');ax.click('Gamma','tab')  # latest wins
            assert selected('Alpha','tab') and content()==['a']
            pg.evaluate("sessionStorage.removeItem('qa-delay-resume')")
            bound('Gamma');assert content()==['g'];ax.click('Beta','tab');bound('Beta');camera_check(beta_pan)
            passed('last deliberate tab click during an ordinary pending open wins, without carrying the departed view')
            # If that open hits recovery, discard earlier clicks and honour
            # Cancel. The following new, intentional tab click must still work.
            storage("const p='Gamma.excalidraw',f=await m.read(p);f.scene.elements[0].x+=5;return m.keepDraft(p,f.scene,f.revision,'qa-tab');")
            pg.evaluate("sessionStorage.setItem('qa-hold-read','Gamma.excalidraw')")
            ax.click('Gamma','tab');pg.wait_for_function("sessionStorage.getItem('qa-read-held')==='1'")
            ax.click('Alpha','tab');pg.evaluate("sessionStorage.removeItem('qa-hold-read')")
            ax.find('Recover previous changes?','dialog');ax.click('Cancel','button')
            pg.wait_for_timeout(320);bound('Beta');assert content()==['b'];camera_check(beta_pan)
            storage("const p='Gamma.excalidraw',d=await m.getDraft(p,'qa-tab');return m.clearDraft(p,d.token,'qa-tab');")
            ax.click('Alpha','tab');bound('Alpha');ax.click('Beta','tab');bound('Beta')
            assert original==revisions()
            passed('pending ordinary click is discarded once recovery appears; Cancel leaves the original board and camera untouched')
        # A fresh browser tab uses the durable workspace record, not the API
        # object, old renderer, or live shell cache from the closed JS realm.
        ax=open_page(fresh=True);bound('Beta');camera_check(beta_pan)
        ax.click('Alpha','tab');bound('Alpha');camera_check(alpha_pan)
        ax.click('Close Alpha','button');bound('Gamma')
        ax.click('Alpha','treeitem',contains=True);pg.keyboard.press('Enter');bound('Alpha');camera_check(alpha_pan)
        ax.click('Beta','tab');bound('Beta');camera_check(beta_pan)
        assert original==revisions()
        passed('fresh browser tab, closed file and explorer reopen preserve the camera and exact disk revisions')
        # Resize after leaving; the same scene point is centered in the new
        # pane rather than blindly applying the previous pixel scroll offset.
        ax.click('Alpha','tab');bound('Alpha')
        pg.set_viewport_size({'width':1240,'height':780})
        ax.click('Beta','tab');bound('Beta');camera_check(beta_pan)
        pg.set_viewport_size({'width':1400,'height':850})
        ax.click('Alpha','tab');bound('Alpha')
        ax.click('Beta','tab');bound('Beta');beta_pan=camera()
        passed('world centre and zoom restored across different viewport sizes')
        # The actual cross-origin secondary editor should restore the same
        # *world* centre in its smaller viewport, not the primary's scroll.
        ax.click('Alpha','tab');bound('Alpha');previous_alpha=camera()
        ax.click('Beta','tab');bound('Beta')
        ax.click('Alpha','tab',button='right');ax.click('Open in other pane','menuitem');bound('Alpha')
        def secondary():
            frame=eventually(lambda:next((f for f in pg.frames if f.url.endswith('/editor-pane.html')),None))
            frame.locator('canvas.interactive').first.wait_for();return frame
        frame=secondary();camera_check(previous_alpha,frame)
        split_alpha=pan_zoom(48,-37,135,frame)
        ax.click('Beta','tab');bound('Beta');split_beta=pan_zoom(-60,48,-150)
        eventually(lambda:camera_equal(split_beta,dict(storage("return (await m.getMeta('workspace-ui-v1',{})).cameras;"))['Nested/Beta.excalidraw']))
        ax=open_page();bound('Beta');frame=secondary()
        camera_check(split_beta);camera_check(split_alpha,frame)
        if not args.installed:
            # Keep the stale reported width through both board bindings.
            # A delayed resize must not become a second, late camera write.
            visible=pg.locator('.excalidraw canvas.interactive').first.bounding_box()['width']
            held=visible*2
            ax=open_page(held_width=held);bound('Beta');frame=secondary();camera_check(split_alpha,frame)
            reported,actual=pg.evaluate('()=>['+NATIVE+'''.getAppState().width,
              document.querySelector('.excalidraw canvas.interactive').getBoundingClientRect().width]''')
            assert reported==held and actual==visible and actual<held
            camera_check(split_beta);pg.evaluate('()=>releaseReportedWidth()');camera_check(split_beta)
            passed(f'split reload restores the visible centre with native width held at {reported:g}px and canvas at {actual:g}px')
        # The control can already be visible while the split startup still
        # waits on the recovery/session receipt. Do not drop a click into that lock.
        eventually(lambda:not navigation_busy())
        with pg.expect_event('framedetached',predicate=lambda detached:detached==frame,timeout=10000):
            ax.click('Split view','button')
        ax.click('Alpha','tab');bound('Alpha');camera_check(split_alpha)
        ax.click('Beta','tab');bound('Beta')
        assert original==revisions()
        passed('real second renderer retains separate cameras across split reload and a move back to the full-width pane')
        # Make an actual native gesture, not a synthetic call to save().
        pg.keyboard.press('r');pg.mouse.move(780,380);pg.mouse.down();pg.mouse.move(875,460,steps=12);pg.mouse.up();pg.keyboard.press('v')
        after=eventually(lambda:(v if len(v:=disk('Nested/Beta.excalidraw'))==2 else None),12)
        assert disk('Alpha.excalidraw')==['a'];ax=open_page();bound('Beta');assert set(content())==set(after)
        passed('native edit saved only to the active file, then reopened by ordinary reload')
        ax=open_page(fresh=True);bound('Beta');assert set(content())==set(after);passed('closed tab reopens from durable workspace state')
        if not args.installed:
            ax=open_page(hold_resume=True);bound('Beta',in_flight=True)
            pg.wait_for_function("sessionStorage.getItem('qa-resume-persist-held')==='1'")
            # File rows are already visible. Destructive actions must not
            # run or be queued while restore still owns the navigation lock.
            assert navigation_busy()
            ax.click('Gamma','treeitem',contains=True,button='right');ax.click('Move to trash','menuitem')
            ax.find('Finish the current action first.',contains=True)
            assert 'Move to trash' not in ax.names(['button']) and disk('Gamma.excalidraw')==['g']
            passed('cold startup refuses destructive actions while committing the restored session')
            # Both trusted clicks arrive while auto-restore still owns its lock.
            # Execute only the last open, never change either board's contents.
            ax.click('Alpha','tab');ax.click('Gamma','tab')
            assert selected('Beta','tab') and set(content())==set(after)
            pg.evaluate("sessionStorage.removeItem('qa-delay-resume')")
            bound('Gamma');assert content()==['g']
            assert disk('Alpha.excalidraw')==['a'] and disk('Nested/Beta.excalidraw')==after and disk('Gamma.excalidraw')==['g']
            passed('last trusted tab click during cold startup wins after the saved-board restore, without mutating any file')
            ax.click('Beta','tab');bound('Beta')
        def rename(row,to):
            ax.click(row,'treeitem',contains=True,button='right');ax.click('Rename','menuitem')
            ax.find('Name','textbox');pg.keyboard.press('Control+a');pg.keyboard.insert_text(to);pg.keyboard.press('Enter')
        rename('Paper.PDF','Lecture 1.2');eventually(lambda:exists('Nested/Lecture 1.2.PDF'))
        rename('Lecture 1.2.PDF','Study handout');eventually(lambda:exists('Nested/Study handout.PDF'))
        assert storage("return [...new Uint8Array(await (await (await (await m.folder('Nested')).getFileHandle('Study handout.PDF')).getFile()).arrayBuffer())];")==[37,80,68,70,45,49,46,52,10,0,190]
        rename_camera=camera()
        rename('Beta','Class notes');bound('Class notes');assert disk('Nested/Class notes.excalidraw')==after
        rename('Nested','Week 2');eventually(lambda:exists('Week 2/Class notes.excalidraw'));bound('Class notes');assert disk('Week 2/Class notes.excalidraw')==after
        ax.click('Alpha','tab');bound('Alpha');ax.click('Class notes','tab');bound('Class notes');camera_check(rename_camera)
        passed('both file and ancestor folder renames keep the camera under the new key')
        pg.locator('.excalidraw canvas').last.click(position={'x':330,'y':260});pg.keyboard.press('r');pg.mouse.move(730,500);pg.mouse.down();pg.mouse.move(810,568,steps=7);pg.mouse.up();pg.keyboard.press('v')
        eventually(lambda:len(disk('Week 2/Class notes.excalidraw'))==3);assert disk('Alpha.excalidraw')==['a'];ax=open_page();bound('Class notes');assert len(content())==3
        passed('right-click PDF, active board and ancestor renames retain bytes and the autosave target after reload')
        if not args.installed:
            ax=open_page(deny=True);ax.find('Save status: Reconnect folder','button')
            assert storage("return (await m.getMeta('workspace-ui-v1',{})).primary;")=='Week 2/Class notes.excalidraw'
            ax.click('Save status: Reconnect folder','button');bound('Class notes');assert len(content())==3
            passed('revoked grant retains last-file identity and reconnect resumes without a second manual open')
            storage("return await m.renameEntry('Week 2/Class notes.excalidraw','Moved outside');")
            ax=open_page(native='independent-native');ax.find('Save status: Resume Class notes.excalidraw','button')
            assert content()==['independent-native'] and not exists('Week 2/Class notes.excalidraw') and len(disk('Week 2/Moved outside.excalidraw'))==3
            assert storage("return (await m.getMeta('workspace-ui-v1',{})).primary;")=='Week 2/Class notes.excalidraw'
            passed('externally moved last file stays unlinked, never recreated or overwritten by the independent native drawing')
        # Use ordinary shell actions against real OPFS + IDB, including a
        # draft from a previous session whose source cannot be opened anymore.
        storage("""const s=(await m.read('Alpha.excalidraw')).scene;
          await m.createFolder('Rescue');await m.createFile('Rescue/Conflict',s);
          await m.createFile('Rescue/Trashed',s);await m.remove('Rescue/Trashed.excalidraw');
          const f=await m.read('Gamma.excalidraw');f.scene.elements[0].id='prior-edit';
          await m.keepDraft('Gamma.excalidraw',f.scene,f.revision,'prior-session');""")
        ax=open_page(fresh=True)
        # The installed branch restores the renamed board. In component
        # mode we deliberately moved that file to test a missing last board.
        # Neither the first visible tree row nor a selected tab proves that
        # startup has released the mutation lock. Wait for both signals.
        if args.installed:
            bound('Class notes');assert len(content())==3
        else:
            ax.find('Save status: Resume Class notes.excalidraw','button')
        eventually(lambda:not navigation_busy())
        ax.click('Gamma','treeitem',contains=True,button='right');ax.click('Move to trash','menuitem')
        ax.find('Move to trash?','dialog')
        ax.click('Move to trash','button')
        ax.find('Save outstanding edits',contains=True)
        assert disk('Gamma.excalidraw')==['g'] and len(storage("return await m.listTrash();"))==1
        storage("""const root=m.root();await root.removeEntry('Gamma.excalidraw');
          await m.createFile('Gamma', (await m.read('Alpha.excalidraw')).scene);""")
        ax.click('Workspace options','button');ax.click('Recover a previous canvas','menuitem')
        ax.click('Unsaved draft · Gamma.excalidraw','button',contains=True)
        recovered=eventually(lambda:storage("return (await m.list()).find(e=>e.path.startsWith('Gamma (recovered '))?.path;"))
        eventually(lambda:not storage("return await m.getDraft('Gamma.excalidraw','prior-session');"))
        assert disk(recovered)==['prior-edit'] and disk('Gamma.excalidraw')==['a']
        passed('trash refuses a prior draft; the existing recovery menu recovers it separately after its original name is reused')
        ax.click('Rescue','treeitem',contains=True);pg.keyboard.press('Enter')
        ax.click('Conflict','treeitem',contains=True);pg.keyboard.press('Enter');bound('Conflict')
        storage("return m.renameEntry('Rescue','Elsewhere');")
        pg.locator('.excalidraw canvas').last.click(position={'x':330,'y':260});pg.keyboard.press('r')
        pg.mouse.move(720,400);pg.mouse.down();pg.mouse.move(808,495,steps=9);pg.mouse.up();pg.keyboard.press('v')
        ax.find('Save status: Resolve disk change','button')
        edited=content();assert len(edited)==2
        eventually(lambda:storage("return (await m.draftRecords('Rescue/Conflict.excalidraw')).length===1;"))
        ax.click('Workspace options','button')
        with pg.expect_download() as dl:ax.click('Export a copy','menuitem')
        assert [e['id'] for e in json.loads(dl.value.path().read_bytes())['elements']]==edited
        assert storage("return (await m.draftRecords('Rescue/Conflict.excalidraw')).length===1;")
        ax.click('Save status: Resolve disk change','button');ax.click('Save a separate copy','button')
        copy=eventually(lambda:storage("return (await m.list()).find(e=>e.path.startsWith('Conflict (recovered '))?.path;"))
        bound(copy[:-len('.excalidraw')]);assert disk(copy)==edited and disk('Elsewhere/Conflict.excalidraw')==['a']
        assert not storage("return (await m.draftRecords('Rescue/Conflict.excalidraw')).length;")
        ax.click('Workspace options','button');ax.click('Workspace trash','menuitem')
        ax.click('Restore Trashed.excalidraw','button',contains=True)
        eventually(lambda:not storage("return await m.listTrash();"))
        assert disk('Trashed.excalidraw')==['a'] and not exists('Rescue') and disk(copy)==edited
        passed('missing parent: conflict export keeps the draft, verified save rebinds to root, and trash restores without recreating the folder')
        ctx.close()
    if args.out:args.out.write_text(json.dumps({'mode':'installed extension, synthetic host using actual bundled editor, OPFS' if args.installed else 'component, synthetic host using actual bundled editor, OPFS and direct Manager transport','passed':events},indent=2)+'\n')
    # The hosted exact-ZIP entry point already supplies the version, digest,
    # full Chromium and extracted files. Isolate the additional v0.7 journeys
    # in fresh profiles and propagate any failure to the existing job.
    version=os.getenv('EXR_VERSION')
    if args.installed and version and tuple(map(int,version.split('.'))) >= (0,7,0) and os.getenv('EXR_DIGEST'):
        if not args.browser or not args.out:
            raise ValueError('Exact ZIP checks require a browser and evidence path')
        cmd=[sys.executable,str(T/'acceptance'/'v07-workflow.py'),'--installed','--browser',args.browser,
             '--version',version,'--zip',str(T.parent/'dist'/f'excalidraw-revamped-v{version}.zip'),
             '--digest',os.environ['EXR_DIGEST'],
             '--out',str(args.out.parent)]
        search=[sys.executable,str(T/'board-search-browser.py'),'--installed','--browser',args.browser,
                '--extension',str(e)]
        failed=[]
        for name,program in [('v0.7 workflow',cmd),('folder search',search)]:
            try:
                subprocess.run(program,check=True,timeout=120)
            except (subprocess.CalledProcessError,subprocess.TimeoutExpired):
                failed.append(name)
                print('FAIL installed',name,flush=True)
        if failed:
            raise RuntimeError('Installed checks failed: '+', '.join(failed))

if __name__=='__main__':main()
