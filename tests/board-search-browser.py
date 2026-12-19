"""Offline browser exercise with the packaged native editor, synthetic OPFS and
the real isolated shell. Use --installed on extension-capable Chromium to include
the manifest, worker and port. Default: substitute the direct Manager transport.
"""
import argparse, importlib.util, json, mimetypes, os, tempfile
from pathlib import Path
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright

T=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("resume_fixture",T/"workspace-resume-browser.py")
fixture=importlib.util.module_from_spec(spec); spec.loader.exec_module(fixture)
HOST=fixture.HOST
eventually=fixture.eventually
SEED="""async()=>{
 const {Database,Manager,blankScene}=RevWorkspaceCore;
 const db=await Database.open(),r=await(await navigator.storage.getDirectory()).getDirectoryHandle('Study QA',{create:true}),m=await Manager.open(db);
 await m.attach(r); await m.createFolder('Course'); await m.createFolder('Course/Week 1'); await m.createFolder('Drafts');
 const item=(id,text,x,y,index)=>({id,x,y,width:180,height:25,index,angle:0,strokeColor:'#232323',backgroundColor:'transparent',fillStyle:'solid',
   strokeWidth:1,strokeStyle:'solid',roughness:0,opacity:100,groupIds:[],frameId:null,roundness:null,seed:23,version:1,versionNonce:1,isDeleted:false,
   boundElements:null,updated:1,link:null,locked:false,type:'text',fontSize:20,fontFamily:2,text,originalText:text,autoResize:false,lineHeight:1.25,
   textAlign:'left',verticalAlign:'top',containerId:null});
 const board=async (name,...elements)=>m.createFile(name,{...blankScene(),elements});
 await board('Home',item('origin','Starting point',10,30,'a0'),item('same','Local home',2020,815,'a1'));
 await board('Course/Week 1/Notes',item('near','Complement basics',-5200,941,'a0'),item('far','Complement basics',5480,2540,'a1'),
   {...item('gone','Complement deleted',0,0,'a2'),isDeleted:true});
 await board('Course/Notes',item('same','Complement pathway',800,-470,'a0'));
 await board('Outside',item('same','Complement outside',155,15,'a0'));
 await board('Drafts/Other',item('visible','Working label',155,15,'a0'));
 const draft=await m.read('Drafts/Other.excalidraw');
 draft.scene.elements=[item('private','Complement secret',155,15,'a0')];
 await m.keepDraft('Drafts/Other.excalidraw',draft.scene,draft.revision,'previous-session');
 await board('Discard',item('trash','Complement secret',155,15,'a0'));
 await m.remove('Discard.excalidraw');
 await m.importFile('Course','Broken.excalidraw',new Blob(['not JSON']));
 await m.importFile('Course','Reference.pdf',new Blob(['Complement secret']));
 await m.setMeta('workspace-ui-v1',{tabs:['Home.excalidraw'],recent:['Home.excalidraw'],favs:[],pins:[],side:true,folds:[],
   primary:'Home.excalidraw',secondary:null,active:'primary',split:false});
}"""
STUB=fixture.UISTUB.replace('const wire=Object.create(manager);','''const wire=Object.create(manager);
 wire.save=async(...args)=>{
   if(sessionStorage.getItem('qa-pause-save')){
     sessionStorage.setItem('qa-pending-save','1');
     while(sessionStorage.getItem('qa-pause-save'))await new Promise(r=>setTimeout(r,10));
   }
   return manager.save(...args);
 };
 wire.searchBoards=async(q,opts)=>{
   sessionStorage.setItem('qa-reads',String(1+Number(sessionStorage.getItem('qa-reads'))));
   if(q==='delay'){
     sessionStorage.setItem('qa-delayed','1');
     opts.signal.addEventListener('abort',()=>sessionStorage.setItem('qa-aborted','1'));
     await new Promise(r=>setTimeout(r,700));
   }
   return manager.searchBoards(q,opts);
 };''')

def run(args):
    ext=args.extension.resolve()
    flags=['--disable-dev-shm-usage','--force-renderer-accessibility']
    opts=dict(headless=True,args=flags,viewport=dict(width=1350,height=820))
    if args.browser: opts['executable_path']=args.browser
    elif args.installed: opts['channel']='chromium'
    if args.installed:
        opts['ignore_default_args']=['--disable-extensions']
        flags.extend(['--disable-extensions-except='+str(ext),'--load-extension='+str(ext)])
    with sync_playwright() as pw, tempfile.TemporaryDirectory(prefix='search-ui-') as tmp:
        ctx=pw.chromium.launch_persistent_context(tmp,**opts)
        errors=[]; requests=[]
        def serve(rt):
            u=urlsplit(rt.request.url)
            if args.installed and u.scheme=='chrome-extension':return rt.continue_()
            if u.hostname not in ['excalidraw.com','reference.test']:
                requests.append(u.hostname);return rt.abort()
            if u.path=='/':return rt.fulfill(content_type='text/html',body=fixture.HTML)
            if u.path=='/seed':return rt.fulfill(content_type='text/html',body='<title>Fixture</title>')
            f=(ext/unquote(u.path).lstrip('/')).resolve()
            if not f.is_relative_to(ext) or not f.is_file():return rt.abort()
            rt.fulfill(content_type='text/javascript' if f.suffix in ('.js','.mjs') else mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes())
        ctx.route('**/*',serve)
        pg=ctx.pages[0];pg.on('pageerror',lambda exc:errors.append(str(exc)))
        store=ctx.new_page()
        if args.installed:
            w=next((w for w in ctx.service_workers if w.url.startswith('chrome-extension://')),None) or ctx.wait_for_event('serviceworker',timeout=16000)
            store.goto(w.url.rsplit('/',1)[0]+'/workspace-picker.html#companion')
        else:
            store.goto(HOST+'seed');store.add_script_tag(path=str(ext/'workspace-core.js'))
        store.evaluate(SEED)
        def storage(js):
            return store.evaluate("async()=>{const m=await RevWorkspaceCore.Manager.open(await RevWorkspaceCore.Database.open());"+js+"}")
        pg.bring_to_front();pg.goto(HOST,wait_until='domcontentloaded')
        pg.locator('.excalidraw canvas').first.wait_for(timeout=25000)
        pg.evaluate("async()=>await fixtureAsk('ready')")
        if not args.installed:
            source=lambda name:(ext/name).read_text()
            pg.evaluate(source('editor-main.js'))
            c=ctx.new_cdp_session(pg)
            fid=c.send('Page.getFrameTree')['frameTree']['frame']['id']
            cid=c.send('Page.createIsolatedWorld',{'frameId':fid,'worldName':'board-search-component'})['executionContextId']
            for s in [source('workspace-core.js'),source('workspace.js'),STUB,*[source(n) for n in ['editor.js','keyboard.js','ui-theme.js','settings-studio.js','app.js']]]:
                out=c.send('Runtime.evaluate',{'expression':s,'contextId':cid,'returnByValue':True,'awaitPromise':True})
                if out.get('exceptionDetails'):raise RuntimeError(out['exceptionDetails'])
            pg.add_style_tag(path=str(ext/'styles.css'));c.detach()
        ax=fixture.Ax(pg)
        def camera(target=None):
            return (target or pg).evaluate('()=>{const a='+fixture.NATIVE+'''.getAppState(),
                r=document.querySelector('.excalidraw canvas.interactive').getBoundingClientRect(),z=a.zoom.value;
                return [r.width/(2*z)-a.scrollX,r.height/(2*z)-a.scrollY,z];}''')
        def verify_camera(expected):
            try: eventually(lambda: all(abs(x-y)<.05 for x,y in zip(camera(),expected)),5)
            except AssertionError: raise AssertionError(f'camera {camera()} instead of {expected}, {ax.names(["status","StaticText"])[-14:]}')
        def button(label):ax.click(label,'button')
        def back():
            button('Back to previous view')
            eventually(lambda:'Back to previous view' not in ax.names(['button']) and not pg.evaluate("document.getElementById('root').inert"))
            pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
        def search(text):
            button("Search inside boards");ax.find("Find text in boards","searchbox")
            pg.keyboard.insert_text(text)
        def results(n):
            def check():
                names=[name for name in ax.names(['button']) if ' · ' in name and '.excalidraw' in name]
                return names if len(names)==n else None
            try:return eventually(check,6)
            except AssertionError:raise AssertionError((errors,ax.names(['button','status','StaticText'])[-25:]))
        def screenshot(name):
            if args.out:
                args.out.mkdir(parents=True,exist_ok=True)
                pg.screenshot(path=str(args.out/(name+'.png')))
        def revisions():
            return storage("return Promise.all(['Home','Course/Week 1/Notes','Course/Notes','Outside'].map(async p=>(await m.read(p+'.excalidraw')).revision));")
        def active():
            return pg.evaluate("async()=>(await fixtureAsk('scene')).elements.map(e=>e.id)")
        ax.find('Home','tab');ax.find('Save status: Saved locally','button')
        eventually(lambda:'origin' in active())
        eventually(lambda:not any(x.get('name')=='busy' and x['value'].get('value')
            for x in ax.find('Open whiteboards','tablist').get('properties',[])))
        original=revisions()
        pg.evaluate("async()=>fixtureAsk('command',{type:'viewport',zoom:1.6,scrollX:345,scrollY:-81})")
        eventually(lambda: abs(camera()[2]-1.6)<.01)
        start=camera()
        # Name search is unchanged, and never starts a text scan.
        ax.click('Search files','searchbox');pg.keyboard.insert_text('Notes')
        eventually(lambda:len([n for n in ax.names(['treeitem']) if 'Notes' in n])==2)
        pg.keyboard.press('Escape');ax.find('Course','treeitem')
        search('');pg.wait_for_timeout(300)
        if not args.installed:assert not pg.evaluate("sessionStorage.getItem('qa-reads')")
        pg.keyboard.insert_text('ComPLeMent')
        names=results(4)
        assert len(set(names))==4 and not any('secret' in n or 'deleted' in n for n in names)
        ax.find('1 unreadable','StaticText',contains=True)
        assert pg.evaluate("!document.getElementById('exr-shell').shadowRoot && !document.body.innerText.includes('Complement basics')")
        screenshot('root-search')
        button('Change folder · Workspace root')
        ax.click('Course','button');ax.find('Change folder · Course','button');results(3)
        pg.keyboard.press('Escape')
        assert revisions()==original
        print('PASS opt-in only, name filter, private results, recursive scope, deleted text, duplicates and unreadable files',flush=True)
        if not args.installed:
            search('delay')
            pg.wait_for_function("sessionStorage.getItem('qa-delayed')==='1'", timeout=3500)
            pg.keyboard.press('Control+a');pg.keyboard.insert_text('pathway')
            pg.wait_for_function("sessionStorage.getItem('qa-aborted')==='1'")
            results(1);pg.wait_for_timeout(550);results(1)
            pg.keyboard.press('Escape')
            print('PASS replacing a running query aborts the old scan and rejects stale output',flush=True)
        search('working label')
        assert 'Drafts/Other.excalidraw' in results(1)[0]
        pg.keyboard.press('Escape')
        ax.click('Drafts','treeitem',button='right');ax.click('Search inside boards','menuitem')
        ax.find('Change folder · Drafts','button');pg.keyboard.insert_text('working label')
        assert 'Drafts/Other.excalidraw' in results(1)[0]
        pg.keyboard.press('Escape')
        print('PASS visible Drafts folder works both recursively and directly; actual recovery records and trash stay out',flush=True)
        ax.click('Course','treeitem',button='right');ax.click('Search inside boards','menuitem')
        ax.find('Change folder · Course','button');pg.keyboard.insert_text('complement')
        names=results(3);assert all('Course/' in n for n in names)
        screenshot('course-search')
        pg.keyboard.press('ArrowUp');pg.keyboard.press('Enter')
        eventually(lambda:'far' in active())
        verify_camera([5570,2552.5,1.25]);screenshot('jump')
        back();verify_camera(start)
        assert 'origin' in active() and revisions()==original
        print('PASS scoped folder context menu, keyboard wrap, matching element, exact prior board/camera, no disk writes',flush=True)
        for _ in range(3):
            search('local home');results(1);pg.keyboard.press('Enter')
            verify_camera([2110,827.5,1.6])
            back();verify_camera(start)
        assert revisions()==original
        print('PASS repeated same-board search and Back preserve zoom and revision',flush=True)
        search('pathway');row=results(1)[0]
        storage("const p='Course/Notes.excalidraw',s=await m.read(p);s.scene.elements[0].text='External changed';await m.save(p,s.scene,s.revision);")
        button(row);ax.find('This board changed','StaticText',contains=True)
        assert 'origin' in active();verify_camera(start)
        search('external changed');button(results(1)[0]);verify_camera([890,-457.5,1.25])
        back();verify_camera(start)
        print('PASS stale disk hit fails closed, refreshed text opens by click, previous view restored',flush=True)
        ax.click('Outside','treeitem',button='right')
        with pg.expect_event('framenavigated',predicate=lambda f:f.url.endswith('/editor-pane.html'),timeout=8000) as attached:
            ax.click('Open in other pane','menuitem')
        frame=attached.value
        frame.locator('canvas.interactive').first.wait_for(timeout=15000)
        ax.find('Outside','tab');ax.click('Home','tab')
        eventually(lambda:storage("return (await m.getMeta('workspace-ui-v1')).active;")=='primary')
        before_split=camera()
        search('Complement outside');button(results(1)[0])
        eventually(lambda:all(abs(x-y)<.05 for x,y in zip(camera(frame),[245,27.5])))
        assert 'origin' in active()
        back()
        eventually(lambda:storage("return (await m.getMeta('workspace-ui-v1')).active;")=='primary')
        verify_camera(before_split)
        ax.click('Outside','tab')
        eventually(lambda:storage("return (await m.getMeta('workspace-ui-v1')).active;")=='secondary')
        before_second=camera(frame)
        search('local home');button(results(1)[0]);verify_camera([2110,827.5,1.6])
        back()
        eventually(lambda:storage("return (await m.getMeta('workspace-ui-v1')).active;")=='secondary')
        assert all(abs(x-y)<.05 for x,y in zip(camera(frame),before_second))
        with pg.expect_event('framedetached',predicate=lambda f:f==frame,timeout=8000):
            button('Split view')
        print('PASS both directions between real split renderers, original active pane and world camera restored',flush=True)
        if not args.installed:
            pg.evaluate("sessionStorage.setItem('qa-pause-save','1')")
            pg.evaluate("async()=>{const els=(await fixtureAsk('scene')).elements;els[0]={...els[0],text:'Pending edit',originalText:'Pending edit',version:2};await fixtureAsk('command',{type:'patch',elements:els});}")
            pg.wait_for_function("sessionStorage.getItem('qa-pending-save')==='1'",timeout=6000)
            disk=lambda:storage("return (await m.read('Home.excalidraw')).scene.elements[0].text;")
            search('pending edit');results(1);assert disk()=='Starting point'
            pg.keyboard.press('Control+a');pg.keyboard.insert_text('starting point');ax.find('No matches','StaticText',contains=True)
            pg.keyboard.press('Control+a');pg.keyboard.insert_text('Complement outside');button(results(1)[0])
            pg.wait_for_timeout(100);assert 'origin' in active() and disk()=='Starting point'
            pg.evaluate("sessionStorage.removeItem('qa-pause-save')")
            eventually(lambda:'origin' not in active() and disk()=='Pending edit')
            back();eventually(lambda:'origin' in active())
            print('PASS unsaved live label replaces old disk hit, jump waits for verified autosave and Back restores the edited scene',flush=True)
            pg.evaluate("localStorage.setItem('qa-denied','1')")
            search('home');ax.find('Folder access changed','StaticText',contains=True)
            assert not any('Local home' in n for n in ax.names(['button']))
            pg.keyboard.press('Escape')
            print('PASS simulated revoked permission hides current and disk results',flush=True)
        assert not errors,errors
        assert not requests,requests
        assert 'complement' not in json.dumps(storage("return await m.getMeta('workspace-ui-v1');")).lower()
        ctx.close()
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--browser',default=os.environ.get('CHROME_BIN'))
    p.add_argument('--extension',type=Path,default=T.parent/'extension');p.add_argument('--installed',action='store_true')
    p.add_argument('--out',type=Path);run(p.parse_args())
