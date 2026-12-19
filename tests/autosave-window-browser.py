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
                for n in ['editor.js','keyboard.js','ui-theme.js','settings-studio.js','app.js']:ev(source(n))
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
        # Draw fresh rectangles using native mouse/key input well inside the whiteboard.
        start=time.monotonic();events_by_time=[];n=0;last_read=1;prev=start;maxgap=0
        while time.monotonic()-start<12:
            x,y=755+(n%8)*12,380+(n%7)*9
            pg.keyboard.press('r');pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+8,y+14);pg.mouse.up();n+=1
            now=time.monotonic();maxgap=max(maxgap,now-prev);prev=now
            value=len(disk('Nested/Beta.excalidraw'))
            if value!=last_read:events_by_time.append((round(now-start,2),value));last_read=value
            time.sleep(.15)
        actual_ids=content();expected=len(actual_ids)
        # Count only gestures the renderer accepted. A native tap landing on
        # an existing selected shape can legitimately be ignored.
        assert 15<=expected-1<=n and expected-1>=.85*n,(n,expected,events_by_time)
        eventually(lambda:disk('Nested/Beta.excalidraw')==actual_ids,8)
        detail={'continuous_seconds':round(time.monotonic()-start,2),'attempted_gestures':n,'native_rectangles':expected-1,'max_input_gap':round(maxgap,2),'disk_updates_before_idle':events_by_time,'final_disk_elements':expected}
        print(json.dumps(detail),flush=True)
        assert maxgap<.65, 'input was not sustained well enough to outrun trailing debounce'
        assert len(events_by_time)>=2 and 4.5<=events_by_time[0][0]<6.5 and events_by_time[-1][1]<expected, events_by_time
        assert disk('Alpha.excalidraw')==['a']
        ax=open_page();bound('Beta');assert content()==actual_ids
        passed('continuous native edits reach disk before idle, and all accepted edits survive reload')
        ctx.close()
    if args.out:args.out.write_text(json.dumps({'mode':'installed extension, synthetic host using actual bundled editor, OPFS' if args.installed else 'component, synthetic host using actual bundled editor, OPFS and direct Manager transport','passed':events,'observations':detail},indent=2)+'\n')
if __name__=='__main__':main()
