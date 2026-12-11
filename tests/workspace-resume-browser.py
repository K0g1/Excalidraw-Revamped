"""Exercises the shipped shell with real persistent OPFS, IDB, and the pinned native
Excalidraw renderer. In --installed mode, Chrome also runs the actual manifest,
worker and isolated RPC. No live site or user filesystem is used. Component mode
substitutes a direct Manager transport only; permission transition uses a synthetic grant.
"""
import argparse,importlib.util,json,mimetypes,os,sys,tempfile,time
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.sync_api import sync_playwright
T=Path(__file__).resolve().parent
sys.path.insert(0,str(T/'acceptance'))
from live import Ax,eventually
spec=importlib.util.spec_from_file_location('pdf_board_fixture',T/'pdf-board-browser.py')
fixture=importlib.util.module_from_spec(spec);spec.loader.exec_module(fixture)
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
        if args.installed:pg.bring_to_front()
        def open_page(fresh=False,native=None,deny=False,hold_resume=False):
            nonlocal pg
            if fresh:pg.close();pg=ctx.new_page()
            if pg.url==HOST:pg.reload(wait_until='domcontentloaded')
            else:pg.goto(HOST,wait_until='domcontentloaded')
            pg.locator('.excalidraw canvas').first.wait_for(timeout=25000)
            pg.evaluate("async()=>await fixtureAsk('ready')")
            if not args.installed:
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
                for n in ['editor.js','keyboard.js','ui-theme.js','app.js']:ev(source(n))
                pg.add_style_tag(path=str(e/'styles.css'))
                c.detach()
            return Ax(pg)
        ax=open_page(native='different-before-resume')
        def exists(p):return storage("return (await m.listEntries("+json.dumps(p.rpartition('/')[0])+")).some(e=>e.path==="+json.dumps(p)+");")
        def selected(name,role):
            return any(any(prop.get('name')=='selected' and prop.get('value',{}).get('value')==True for prop in n.get('properties',[])) for n in ax.nodes() if n.get('role',{}).get('value')==role and (n.get('name',{}).get('value','')==name or role=='treeitem' and name in n.get('name',{}).get('value','')))
        def bound(label):
            eventually(lambda:selected(label,'tab') and selected(label,'treeitem'),15)
            ax.find('Save status: Saved locally','button')
        def content():
            return pg.evaluate("async()=>(await fixtureAsk('scene')).elements.map(x=>x.id)")
        def disk(path):return storage("return (await m.read("+json.dumps(path)+")).scene.elements.map(x=>x.id)")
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
        # Make an actual native gesture, not a synthetic call to save().
        pg.keyboard.press('r');pg.mouse.move(780,380);pg.mouse.down();pg.mouse.move(875,460,steps=12);pg.mouse.up();pg.keyboard.press('v')
        after=eventually(lambda:(v if len(v:=disk('Nested/Beta.excalidraw'))==2 else None),12)
        assert disk('Alpha.excalidraw')==['a'];ax=open_page();bound('Beta');assert set(content())==set(after)
        passed('native edit saved only to the active file, then reopened by ordinary reload')
        ax=open_page(fresh=True);bound('Beta');assert set(content())==set(after);passed('closed tab reopens from durable workspace state')
        if not args.installed:
            ax=open_page(hold_resume=True);bound('Beta')
            pg.wait_for_function("sessionStorage.getItem('qa-resume-persist-held')==='1'")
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
        rename('Paper.PDF','Study handout');eventually(lambda:exists('Nested/Study handout.PDF'))
        assert storage("return [...new Uint8Array(await (await (await (await m.folder('Nested')).getFileHandle('Study handout.PDF')).getFile()).arrayBuffer())];")==[37,80,68,70,45,49,46,52,10,0,190]
        rename('Beta','Class notes');bound('Class notes');assert disk('Nested/Class notes.excalidraw')==after
        rename('Nested','Week 2');eventually(lambda:exists('Week 2/Class notes.excalidraw'));bound('Class notes');assert disk('Week 2/Class notes.excalidraw')==after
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
        ctx.close()
    if args.out:args.out.write_text(json.dumps({'mode':'installed extension, synthetic host using actual bundled editor, OPFS' if args.installed else 'component, synthetic host using actual bundled editor, OPFS and direct Manager transport','passed':events},indent=2)+'\n')
if __name__=='__main__':main()
