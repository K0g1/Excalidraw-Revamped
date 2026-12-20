#!/usr/bin/env python3
"""Independent packaged-extension/live-Excalidraw checks. Uses only disposable profiles/files."""
import argparse, base64, copy, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time, zipfile
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import Error as PlaywrightError, sync_playwright
from tracks import COMMON,TRACKS
from canvas_input import INPUT_CANVAS, eventually, TrustedFrameCanvasPointer

URL='https://excalidraw.com/'

def blank():
    return {'type':'excalidraw','version':2,'source':'https://excalidraw.com','elements':[],'appState':{'viewBackgroundColor':'#ffffff'},'files':{}}

def rectangle(i):
    return {'id':f'qa-rect-{i}','type':'rectangle','x':(i%70)*30,'y':(i//70)*25,'width':22,'height':17,'angle':0,'strokeColor':'#1e1e1e','backgroundColor':'transparent','fillStyle':'solid','strokeWidth':1,'strokeStyle':'solid','roughness':0,'opacity':100,'groupIds':[],'frameId':None,'index':None,'roundness':None,'seed':i+1,'version':1,'versionNonce':i+1,'isDeleted':False,'boundElements':None,'updated':1,'link':None,'locked':False}

def material(path):
    return [e for e in json.loads(path.read_text())['elements'] if not e.get('isDeleted')]

def is_split_frame(frame,page,extension_id):
    # Magnifier and visual export also use editor-pane.html, but with
    # capability fragments, transient lifetimes, and no editable canvas.
    return (frame.parent_frame is page.main_frame and not frame.is_detached() and
            frame.url==f'chrome-extension://{extension_id}/editor-pane.html')

SPLIT_INPUT_RECORDER = """selector => {
  window.qaLegacySplitInput?.abort.abort();
  const abort = new AbortController(), events = [];
  let seq = 0;
  function native(full) {
    const canvas = document.querySelector(selector);
    for (let el = canvas; el; el = el.parentElement) {
      const fiber = Object.getOwnPropertyNames(el).find(k => k.startsWith('__reactFiber$'));
      for (let f = fiber && el[fiber]; f; f = f.return) {
        const a = f.memoizedProps?.value;
        if (typeof a?.getSceneElements !== 'function' || typeof a?.getAppState !== 'function') continue;
        const s = a.getAppState();
        const tool = s.activeTool?.type ?? null;
        if (!full) return tool;
        const r = canvas.getBoundingClientRect();
        return {tool, locked: s.activeTool?.locked === true, preferred: s.preferredSelectionTool?.type,
          interactive: !s.isLoading && !s.viewModeEnabled && s.cursorButton !== 'down' &&
            Math.abs(s.width-r.width) <= 1 && Math.abs(s.height-r.height) <= 1,
          focused: document.hasFocus() && canvas.closest('.excalidraw').contains(document.activeElement),
          canvasSize: [r.width,r.height],
          elements: a.getSceneElements().filter(e => !e.isDeleted).map(({id,type,x,y,width,height}) => ({id,type,x,y,width,height}))};
      }
    }
    return null;
  }
  for (const type of ['pointermove','pointerdown','pointerup','click']) {
    document.addEventListener(type, e => {
      // Chromium's derived trusted click needn't have isPrimary=true.
      if (!e.isTrusted || e.pointerType !== 'mouse' ||
          (type === 'click' ? e.button !== 0 || e.detail !== 1 : !e.isPrimary)) return;
      events.push({type, seq: ++seq, x: e.clientX, y: e.clientY, button: e.button,
        buttons: e.buttons, canvas: e.target.matches?.(selector) === true,
        editor: !!e.target.closest?.('.excalidraw'),
        rectangleTool: !!e.target.closest?.('[data-testid="toolbar-rectangle"]'),
        tool: type === 'pointermove' ? null : native(false)});
      if (events.length > 48) events.shift();
    }, {capture: true, passive: true, signal: abort.signal});
  }
  window.qaLegacySplitInput = {abort, read: () => native(true), trace: () => ({seq,events})};
}"""

def split_file_ready(ax,owner,state,expected_ids,receipt,tab='Beta'):
    # The child can paint an empty canvas before the workspace binds its file.
    # The selected real file tab and the released parent inert lock witness
    # binding, and the child additionally has to be native, idle and focused.
    selected=[];saved=False
    for n in ax.nodes():
        role=n.get('role',{}).get('value');name=n.get('name',{}).get('value')
        if role=='tab' and any(p['name']=='selected' and p['value']['value'] is True for p in n.get('properties',[])):
            selected.append(name)
        if role=='button' and name=='Save status: Saved locally':saved=True
    unlocked=owner.evaluate("frame => frame.isConnected && !frame.closest('[inert]')")
    receipt.update(selectedTabs=selected,savedStatus=saved,unlocked=unlocked,native=state)
    return (selected==[tab] and saved and unlocked and state and state['interactive']
            and state['focused'] and {e['id'] for e in state['elements']}==expected_ids)

def draw_native_split_rectangle(pg,ax,frame,expected_ids,receipt,*,tab='Beta',ready_timeout=12,hover_timeout=5):
    """One actual toolbar click and one drag, with compositor and native receipts."""
    can=frame.locator(INPUT_CANVAS);owner=frame.frame_element()
    receipt.update(phases=[],toolbarClickIssued=False,dragIssued=False)
    frame.evaluate(SPLIT_INPUT_RECORDER,INPUT_CANVAS)
    def read():return frame.evaluate("() => qaLegacySplitInput.read()")
    def trace():return frame.evaluate("() => qaLegacySplitInput.trace()")
    def require(predicate,timeout,why):
        try:return eventually(predicate,timeout)
        except AssertionError as e:
            receipt['blocked']={'phase':why,'detail':str(e).split('Call log:')[0][:300]}
            raise AssertionError(why) from e
    try:
        ready=receipt['fileReady']={}
        require(lambda:split_file_ready(ax,owner,read(),expected_ids,ready,tab),ready_timeout,
                f'{tab} never became the selected, saved, unlocked and focused native board before input')
        receipt['phases'].append(f'loaded and focused {tab}, file known and editors unlocked')
        armed=trace()['seq'];receipt['toolbarClickIssued']=True
        frame.get_by_role('button',name='Rectangle',exact=True).click()
        receipt['toolbarEvents']=[e for e in trace()['events'] if e['seq']>armed and e['type']!='pointermove']
        clicks=[e for e in receipt['toolbarEvents'] if e['type']=='click']
        assert len(clicks)==1 and clicks[0]['rectangleTool'],'No single trusted click on the native Rectangle tool'
        def rectangle_armed():
            state=receipt['armedNative']=read()
            return state and state['interactive'] and state['focused'] and state['tool']=='rectangle'
        require(rectangle_armed,4,'The trusted toolbar click did not arm the native Rectangle tool')
        receipt['phases'].append('single trusted toolbar click selected native Rectangle')

        def geometry():
            return owner.bounding_box(),can.bounding_box(timeout=1000)
        def hover():
            owner_box,box=geometry()
            if not owner_box or not box or box['width']<=150 or box['height']<=250:return False
            x,y=int(box['x']+.38*box['width']),int(box['y']+.47*box['height'])
            screen=[(x,y),(x+55,y+57)]
            local=[(x-owner_box['x'],y-owner_box['y']) for x,y in screen]
            h=receipt['hover']={'frameBox':owner_box,'canvasBox':box,'screen':screen,'local':local}
            h['outer']=owner.evaluate("""(f,points) => !f.closest('[inert]') && points.every(([x,y]) =>
              x>=0 && y>=0 && x<innerWidth && y<innerHeight && f.getRootNode().elementFromPoint(x,y)===f)""",screen)
            h['inner']=frame.evaluate("""([selector,points]) => points.every(([x,y]) =>
              document.elementFromPoint(x,y)?.matches(selector)===true)""",[INPUT_CANVAS,local])
            if not h['outer'] or not h['inner']:return False
            # Only hover may be repeated while compositor routing settles.
            pg.mouse.move(x-1,y)
            floor=trace()['seq']
            pg.mouse.move(x,y)
            observed=trace()
            last=h['last']=observed['events'][-1] if observed['events'] else None
            h['stableGeometry']=geometry()==(owner_box,box)
            if (last and last['seq']>floor and last['canvas'] and last['buttons']==0
                  and TrustedFrameCanvasPointer.at(last,'pointermove',local[0]) and h['stableGeometry']):
                return box,screen,local,observed['seq']
        box,screen,local,floor=require(hover,hover_timeout,
                f'No fresh trusted compositor hover on the current unobscured {tab} canvas')
        assert rectangle_armed() and owner.evaluate("f => !f.closest('[inert]')"),'Native mode, focus or split lock changed before drag'
        receipt['phases'].append(f'trusted hover reached the exact unlocked {tab} canvas before drag')
        receipt['dragIssued']=True
        pg.mouse.down()
        try:pg.mouse.move(*screen[1],steps=7)
        finally:pg.mouse.up()
        def delivered():
            e=receipt['dragEvents']=[e for e in trace()['events'] if e['seq']>floor]
            contacts=[p for p in e if p['type'] in ('pointerdown','pointerup')]
            if len(contacts)!=2:return False
            down,up=contacts
            return (down['canvas'] and down['tool']=='rectangle' and down['button']==up['button']==0
                    and down['buttons']==1 and up['buttons']==0
                    and TrustedFrameCanvasPointer.at(down,'pointerdown',local[0])
                    and TrustedFrameCanvasPointer.at(up,'pointerup',local[1])
                    and any(down['seq']<m['seq']<up['seq'] and m['type']=='pointermove' and m['buttons']==1 for m in e))
        require(delivered,2,'The single drag did not deliver trusted down, held move and up at the actual right canvas coordinates')
        receipt['phases'].append('trusted right-canvas drag began in Rectangle mode')
        def committed():
            state=receipt['afterNative']=read()
            return state if state and state['interactive'] and {e['id'] for e in state['elements']}!=expected_ids else None
        right=require(committed,8,'A verified native Rectangle drag did not create a material element')
        new=[e for e in right['elements'] if e['id'] not in expected_ids]
        assert len(new)==1 and new[0]['type']=='rectangle' and min(new[0]['width'],new[0]['height'])>0,new
        assert {e['id'] for e in right['elements']}==expected_ids|{new[0]['id']},right
        receipt['phases'].append(f'one new rectangle in the native {tab} scene')
        # An unlocked native Rectangle returns to preferredSelectionTool
        # (possibly Lasso) after pointer-up. Keep that tool in afterNative,
        # rather than treating the expected reset as loss of tool activation.
        return can,box,new[0]
    finally:
        try:frame.evaluate("() => { window.qaLegacySplitInput?.abort.abort(); delete window.qaLegacySplitInput; }")
        except PlaywrightError:pass

class Ax:
    """Read native accessibility tree, click a visible node by its real coordinates."""
    def __init__(self,pg): self.pg=pg; self.c=pg.context.new_cdp_session(pg)
    def nodes(self):
        return [n for n in self.c.send('Accessibility.getFullAXTree')['nodes'] if not n.get('ignored')]
    def find(self,names,roles=None,timeout=9,contains=False):
        if isinstance(names,str): names=[names]
        if isinstance(roles,str): roles=[roles]
        def seek():
            for n in self.nodes():
                role=n.get('role',{}).get('value'); name=n.get('name',{}).get('value','')
                if (not roles or role in roles) and any((s.casefold() in name.casefold() if contains else s.casefold()==name.casefold()) for s in names) and n.get('backendDOMNodeId'): return n
        return eventually(seek,timeout)
    def click(self,names,roles=None,timeout=9,contains=False,button='left'):
        deadline=time.monotonic()+timeout
        for attempt in range(3):
            node=self.find(names,roles,max(0,deadline-time.monotonic()),contains)
            target={'backendNodeId':node['backendDOMNodeId']}
            try:
                self.c.send('DOM.scrollIntoViewIfNeeded',target)
                quad=self.c.send('DOM.getBoxModel',target)['model']['content']
            except PlaywrightError as exc:
                # A redraw can detach the AX node between lookup and geometry. Only
                # re-find the same control before any input; never re-click after input.
                # Chromium may report a missing layout box if the replacement
                # happened after scrolling. The next lookup must still find
                # the requested accessible name/role and a live content quad.
                stale=('Node is detached from document' in str(exc) or
                       str(exc).endswith('(DOM.getBoxModel): Could not compute box model.'))
                if not stale or attempt==2 or time.monotonic()>=deadline:
                    raise
                continue
            x=sum(quad[::2])/4; y=sum(quad[1::2])/4
            self.pg.mouse.click(x,y,button=button)
            return node.get('name',{}).get('value','')
    def names(self,roles): return [n.get('name',{}).get('value','') for n in self.nodes() if n.get('role',{}).get('value') in roles]

class Report:
    def __init__(self,out): self.out=out;self.cases={};self.metadata={}; self.runtime={};self.onfailure=None;self.allowed=None
    def flush(self): (self.out/'observations.json').write_text(json.dumps({'metadata':self.metadata,'runtime':self.runtime,'cases':self.cases},indent=2)+'\n')
    def run(self,key,fn):
        if self.allowed is not None and key not in self.allowed:return True
        start=time.perf_counter()
        try: evidence=fn(); self.cases[key]={'status':'pass','evidence':evidence}
        except Exception as e:
            self.cases[key]={'status':'fail','error':str(e).split('Call log:')[0][:300]}
            if self.onfailure:
                try:self.cases[key]['diagnostic']=self.onfailure(key)
                except Exception:pass
        self.cases[key]['elapsed_ms']=round((time.perf_counter()-start)*1000,1);self.flush();print(key,self.cases[key]['status'],flush=True);return self.cases[key]['status']=='pass'
    def blocked(self,keys,why):
        for key in keys: self.cases.setdefault(key,{'status':'blocked','reason':why})
        self.flush()

def x_active():
    """Non-secret X11 metadata, used only inside a deliberately disposable CI display."""
    if os.environ.get('GITHUB_ACTIONS')!='true' or not os.environ.get('DISPLAY'):return {}
    def run(*a):
        try:return subprocess.run(a,capture_output=True,text=True,timeout=2).stdout.strip()
        except (OSError,subprocess.TimeoutExpired):return ''
    wid=run('xdotool','getactivewindow')
    if not wid.isdigit():return {'title':'','class':'','dialog':False,'transient':False}
    title=run('xdotool','getwindowname',wid)[:180]
    wm=run('xprop','-id',wid,'_NET_WM_WINDOW_TYPE','WM_TRANSIENT_FOR','WM_CLASS')
    transient=bool(re.search(r'WM_TRANSIENT_FOR[^\n]*window id # 0x[1-9a-f]',wm,re.I))
    clazz=next((l.partition('=')[2].strip() for l in wm.splitlines() if l.startswith('WM_CLASS')), '')[:180]
    return {'title':title,'class':clazz,'dialog':'_NET_WM_WINDOW_TYPE_DIALOG' in wm,'transient':transient}

def select_native_dir(path, info, timeout=16):
    """Ordinary OS chooser interaction only, never input into the host web page.

    Accept a recognized native directory-selection dialog, allowing localized
    GTK versions whose English title is just 'Open'. Never infer permission
    from a title: downstream original-file bytes must actually change.
    """
    assert os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY') and path.parent.name.startswith('exr-independent-') and path.name in ('boards','other-boards') and path.is_dir()
    seen=[]
    def picker_active():
        x=x_active()
        if x and x not in seen and len(seen)<12:seen.append(x);info['native_chooser_windows']=seen
        title=x.get('title','')
        if re.search('choose a workspace|excalidraw whiteboard',title,re.I):return False
        titled=bool(re.search(r'\b(?:select|choose|open) (?:a |an |the )?(?:folder|directory)\b|\bopen file\b',title,re.I)) or bool(re.fullmatch(r'Open|Select|Choose|Select where this site can save changes',title,re.I))
        return bool(titled and (x.get('dialog') or x.get('transient')) and re.search('chrome|chromium|gtk|portal',x.get('class',''),re.I))
    eventually(picker_active,timeout)
    info['native_folder_method']='Recognized X11 transient/directory dialog; Ctrl+L, typed only the temporary directory, Enter'
    for args in [('key','ctrl+l'),('type','--clearmodifiers',str(path)),('key','Return')]:subprocess.run(['xdotool',*args],check=True);time.sleep(.28)
    time.sleep(.45)
    if picker_active():subprocess.run(['xdotool','key','Return'],check=True)

def root_bridge_audit(pg):
    v=pg.evaluate("""async () => {
  const h=document.querySelector('#exr-shell'), ds=await indexedDB.databases();
  const info={closed:!!h&&h.shadowRoot===null,globals:[typeof window.RevWorkspace,typeof window.RevKeyboard],databases:ds.map(d=>d.name),bodyLeak:document.body.innerText.includes('qa-private-inactive-7d13'),htmlLeak:document.documentElement.outerHTML.includes('qa-private-inactive-7d13'),sampledStores:0,records:0,visibleFSHandles:0,inactiveMetadataSeen:false};
  const contains=(v,seen=new WeakSet(),depth=0)=>{
    if(typeof v==='string'){if(v.includes('qa-private-inactive-7d13')||v.includes('qa-inactive-payload-13478'))info.inactiveMetadataSeen=true;return;}
    if(!v||typeof v!=='object'||depth>14||seen.has(v))return;seen.add(v);
    if(typeof FileSystemHandle==='function'&&v instanceof FileSystemHandle){info.visibleFSHandles++;return;}
    if(v instanceof ArrayBuffer||ArrayBuffer.isView(v)||v instanceof Blob)return;
    for(const w of Object.values(v))contains(w,seen,depth+1);
  };
  // This is a fresh synthetic profile built by this test; never enumerate a
  // user's actual browser. Only counts/boolean sentinel matches leave the page.
  for(const d of ds){if(!d.name)continue;const db=await new Promise((ok,bad)=>{const t=indexedDB.open(d.name);t.onsuccess=()=>ok(t.result);t.onerror=()=>bad(t.error);});try{
    for(const name of db.objectStoreNames){info.sampledStores++;await new Promise((ok,bad)=>{let t=db.transaction(name,'readonly').objectStore(name).openCursor();t.onerror=()=>bad(t.error);t.onsuccess=()=>{const v=t.result;if(!v)return ok();info.records++;contains(v.key);contains(v.value);v.continue();};});}
  }finally{db.close();}}
  const probe=document.createElement('iframe');probe.hidden=true;document.body.append(probe);
  try {const w=probe.contentWindow;const listed=await w.indexedDB.databases();info.sameOriginIframe={
    hostOriginMatches:w.location.href==='about:blank'&&!!w.parent.document.body,
    closedTree:w.parent.document.querySelector('#exr-shell')?.shadowRoot===null,
    workspaceDatabaseVisible:listed.some(x=>/revamp|workspace/i.test(x.name||'')),
    folderMetadataInWebStorage:Object.keys(w.localStorage).some(k=>/qa-private-inactive-|qa-inactive-payload-/.test(k+' '+w.localStorage.getItem(k)))};
  } finally {probe.remove();}
  return info;
}
""")
    assert v['closed'] and v['globals']==['undefined','undefined'] and not v['bodyLeak'] and not v['htmlLeak'] and v['visibleFSHandles']==0 and not v['inactiveMetadataSeen'] and v['sameOriginIframe']=={'hostOriginMatches':True,'closedTree':True,'workspaceDatabaseVisible':False,'folderMetadataInWebStorage':False} and not any(re.search('revamp|workspace',s or '',re.I) for s in v['databases']),v
    return v

def file_stats(pg):
    return pg.evaluate("""async () => {let times=[];for(let i=0;i<45;i++)times.push(await new Promise(r=>requestAnimationFrame(r)));let gaps=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);return {samples:gaps.length,median:gaps[Math.floor(gaps.length*.5)],p95:gaps[Math.floor(gaps.length*.95)],over_33ms:gaps.filter(x=>x>33).length,devicePixelRatio,viewport:[innerWidth,innerHeight]};}""")

def make_native_picker(pg,ax,c,report,workspace,after_grant=None):
    """Same native chooser, guarded Chrome confirmation, and focus check for all installed tracks."""
    def select(which=workspace, expected='Alpha', menu=False,decision='Allow'):
        assert decision in ('Allow','Deny')
        info=report.runtime.setdefault('native_selections',{}).setdefault(which.name+':'+decision,{})
        # Playwright's fresh page event must be pumped; time.sleep around
        # context.pages alone can starve callbacks and hide a real popup.
        if menu:ax.click('Workspace folders','button')
        old_keeper=next((t for t in c.pages if t.url.startswith('chrome-extension://') and urlsplit(t.url).fragment=='companion'),None)
        def start():
            if menu:ax.click('Add workspace folder',['menuitem','button'])
            else:ax.click('Choose folder','button')
        if old_keeper:
            start()
            def picker_now():
                for t in c.pages:
                    if t.url.startswith('chrome-extension://') and 'workspace-picker.html' in t.url and urlsplit(t.url).fragment!='companion':return t
                pg.wait_for_timeout(70)
            q=eventually(picker_now,17)
        else:
            with c.expect_page(timeout=18000) as opened:start()
            q=opened.value
        q.wait_for_url(re.compile(r'^chrome-extension://[^/]+/workspace-picker\.html'),timeout=12000);q.wait_for_load_state('domcontentloaded');a=Ax(q);choices=a.names(['button']);print('Picker actions:',choices,flush=True);q.bring_to_front()
        # This button is deliberately disabled during ticket and extension
        # database setup. A raw coordinate click can silently be discarded.
        q.get_by_role('button',name='Choose folder',exact=True).click(timeout=15000)
        report.runtime['extension_picker_button_clicked_after_enabled']=True
        select_native_dir(which,info);pg.wait_for_timeout(300)
        # Chrome may present a browser-owned confirmation after the OS chooser.
        # Use only the emerging confirmation and focused extension-origin surface.
        native_result=[]
        def ready_or_native_permission():
            if decision=='Allow' and any(expected in n for n in ax.names(['treeitem'])):return True
            if decision=='Allow' and after_grant:after_grant(q,which,expected,info)
            if os.environ.get('GITHUB_ACTIONS')=='true' and not native_result:
                visual=Path(__file__).with_name('native_file_consent.py');job=subprocess.run(['/usr/bin/python3',str(visual),which.name,'--decision',decision],capture_output=True,text=True,timeout=9)
                info['consent_driver_attempts']=info.get('consent_driver_attempts',0)+1;info['last_consent_driver_result']={'code':job.returncode,'status':job.stdout.strip()[:180]}
                if job.returncode==0:
                    native_result.append(job.stdout.strip());info['native_folder_confirmation']=list(native_result);report.flush();print('Browser UI decision:',native_result[0],flush=True)
            if decision=='Deny' and native_result and not q.is_closed():
                try:return q.locator('#status').inner_text(timeout=750).strip() and q.locator('#select').is_enabled()
                except Exception:return False
            return False
        eventually(ready_or_native_permission,28);info['native_folder_confirmation']=native_result or ['not required/observed']
        if decision=='Deny':
            assert len(native_result)==1 and not any(expected in name for name in ax.names(['treeitem']))
            q.locator('#cancel').click(timeout=6000);eventually(lambda:q.is_closed() or urlsplit(q.url).fragment=='companion' or (pg.wait_for_timeout(80) and False),7)
        if decision=='Allow':
            def find_keeper():
                hits=[t for t in c.pages if t.url.startswith('chrome-extension://') and urlsplit(t.url).fragment=='companion']
                if len(hits)==1:return hits[0]
                pg.wait_for_timeout(60)
            companion=eventually(find_keeper,7);assert companion.get_by_role('button',name='Return to Excalidraw').count()==1
            info['retained_extension_documents']=[Path(urlsplit(t.url).path).name for t in c.pages if t.url.startswith('chrome-extension://')]
            info['keeper_title']=companion.title()
            def source_focus():
                # A headed, instrumented Chrome can report both renderers
                # 'visible'. Tab selection and the window manager, not
                # this hint, govern what is really frontmost.
                def settled():
                    z=companion.evaluate('''async()=>{const self=await chrome.tabs.getCurrent();const wins=await chrome.tabs.query({windowId:self.windowId});const chosen=await chrome.tabs.query({active:true,lastFocusedWindow:true});const active=chosen[0];return {hasCurrent:!!self,hasSingleActive:chosen.length===1,sameWindow:active?.windowId===self.windowId,keeperIsActive:active?.id===self.id,tabCount:wins.length,activeUrlIsSource:active?.url?new URL(active.url).origin==="https://excalidraw.com":null};}''')
                    os_title=x_active().get('title','');two=len(c.pages)==2 and {urlsplit(t.url).scheme for t in c.pages}=={'https','chrome-extension'}
                    z.update(systemWindowIsSource=os_title.startswith(pg.title()+' - '),exactTwoKnownTestPages=two)
                    info['native_foreground_observation']=z
                    if z['hasCurrent'] and z['hasSingleActive'] and z['sameWindow'] and not z['keeperIsActive'] and z['tabCount']==2 and two and z['activeUrlIsSource'] is not False and z['systemWindowIsSource']:return z
                pos=eventually(settled,8);pos['sourceRendererVisibility']=pg.evaluate('document.visibilityState');pos['companionRendererVisibility']=companion.evaluate('document.visibilityState');return pos
            # This checks the true automatic behavior BEFORE activating anything.
            # Even a genuine focus defect must not hide disk safety outcomes.
            returned=report.run('automatic_return_to_drawing_'+which.name,source_focus)
            if not returned:
                pg.bring_to_front();info['explicit_test_focus_recovery']=True
        return {'expected_filename':expected+'.excalidraw','synthetic_directory_name':which.name,'chooser':info}
    return select

def run(args):
    out=Path(args.output).resolve();out.mkdir(parents=True,exist_ok=True); report=Report(out);report.allowed=COMMON|TRACKS[args.track];report.metadata['isolated_track']=args.track
    with tempfile.TemporaryDirectory(prefix='exr-independent-') as tmp:
        top=Path(tmp);provided=Path(args.extension).resolve();ext=provided
        if provided.is_file():
            report.metadata['artifact_sha256']=hashlib.sha256(provided.read_bytes()).hexdigest();ext=top/'unpacked';ext.mkdir()
            with zipfile.ZipFile(provided) as z:
                for i in z.infolist():
                    assert not i.filename.startswith('/') and '..' not in Path(i.filename).parts,'Invalid ZIP entry';z.extract(i,ext)
        assert (ext/'manifest.json').exists(),'manifest.json must be at archive root'
        manifest=json.loads((ext/'manifest.json').read_text());report.metadata.update(extension=manifest['name'],version=manifest['version'],target=URL,artifact_type='release ZIP' if provided.is_file() else 'unpacked directory')
        workspace=top/'boards';workspace.mkdir();stress=workspace/'Large folder';stress.mkdir(); (workspace/'Alpha.excalidraw').write_text(json.dumps(blank()));(workspace/'Beta.excalidraw').write_text(json.dumps(blank()));(workspace/'Permissions.excalidraw').write_text(json.dumps(blank()));(workspace/'qa-private-inactive-7d13.excalidraw').write_text(json.dumps(blank()));
        sealed=blank();seal=rectangle(301);seal.update(type='text',text='qa-inactive-payload-13478',originalText='qa-inactive-payload-13478',fontSize=16,fontFamily=1,textAlign='left',verticalAlign='top',lineHeight=1.25,autoResize=True);sealed['elements']=[seal];(workspace/'qa-private-inactive-7d13.excalidraw').write_text(json.dumps(sealed))
        for stub in ('Drag alpha','Drag beta'):(workspace/(stub+'.excalidraw')).write_text(json.dumps(blank()))
        (workspace/'Drag destination').mkdir()
        rich=blank();png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lte+NAAAAABJRU5ErkJggg=='
        img=rectangle(70);img.update(id='qa-img',type='image',x=80,y=90,width=48,height=48,fileId='qa-file',status='saved',scale=[1,1],crop=None)
        sticky=rectangle(71);sticky.update(id='qa-sticky',type='stickynote',x=165,y=120,width=112,height=85,baseHeight=85,boundElements=[{'type':'text','id':'qa-label'}],backgroundColor='#ffec99')
        lab=rectangle(72);lab.update(id='qa-label',type='text',containerId='qa-sticky',x=170,y=125,text='Study plan',originalText='Study plan',fontSize=16,fontFamily=1,textAlign='left',verticalAlign='middle',lineHeight=1.25,autoResize=True)
        rich['elements']=[img,sticky,lab];rich['files']={'qa-file':dict(id='qa-file',mimeType='image/png',dataURL=png,created=100)};(workspace/'Figures.excalidraw').write_text(json.dumps(rich))
        for i in range(1000): (stress/f'Perf-{i:04d}.excalidraw').write_text(json.dumps(blank()))
        big=blank();big['elements']=[rectangle(i) for i in range(1500)];(workspace/'Large scene.excalidraw').write_text(json.dumps(big));
        with sync_playwright() as p:
            opts={'headless':not args.headed,'ignore_default_args':['--disable-extensions'],'args':['--disable-dev-shm-usage','--no-first-run','--force-renderer-accessibility',f'--disable-extensions-except={ext}',f'--load-extension={ext}'],'viewport':{'width':1440,'height':940},'device_scale_factor':1,'locale':'en-US'}
            if args.browser:opts['executable_path']=args.browser
            else:opts['channel']='chromium'
            if args.proxy_env:
                v=urlsplit(os.environ.get('HTTPS_PROXY','')); assert v.hostname; opts['proxy']={'server':f'{v.scheme}://{v.hostname}:{v.port}'};opts['ignore_https_errors']=True
                if v.username:opts['proxy'].update(username=v.username,password=v.password or '')
            c=p.chromium.launch_persistent_context(str(top/'profile'),**opts); pg=c.pages[0];ax=Ax(pg);pg.set_default_timeout(9000)
            report.metadata['runtime']=pg.evaluate('navigator.userAgent');report.flush();print('Track:',args.track,flush=True)
            def fail_snapshot(key):
                info={'synthetic_workspace_tabs':ax.names(['tab'])[:18],'dialogs':ax.names(['dialog'])[:4],
                      'visible_saving_buttons':[i for i in ax.names(['button']) if i.startswith('Save status')][:2],
                      'recovery_messages':[i for i in ax.names(['StaticText']) if 'reconnect your folder' in i.lower() or 'current drawing' in i.lower() or 'externally' in i.lower()][:5],
                      'fixture_nonstandard_names':[x.name for x in workspace.iterdir() if x.is_file() and not x.name.casefold().endswith('.excalidraw')][:12],
                      'file_operation_messages':[i for i in ax.names(['StaticText']) if any(a in i.lower() for a in ('failed','select a','denied','could not','not saved','recovery','cannot ','couldn','only ','permission'))][:8],
                      'fixture_file_counts':{f.name:len(material(f)) for f in workspace.glob('*.excalidraw') if f.name in ('Alpha.excalidraw','Beta.excalidraw','Figures.excalidraw','Permissions.excalidraw')}}
                pg.screenshot(path=str(out/('failure-'+key+'.png')),timeout=3500)
                if any(word in key for word in ('permission','keeper','workspace')) and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY') and shutil.which('import'):
                    try:subprocess.run(['import','-window','root',str(out/('desktop-'+key+'.png'))],capture_output=True,timeout=5)
                    except (OSError,subprocess.TimeoutExpired):pass
                return info
            report.onfailure=fail_snapshot
            def native():
                r=pg.goto(URL,wait_until='domcontentloaded',timeout=90000);assert r and r.status==200 and pg.url.startswith(URL); pg.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=90000);return {'http':r.status,'title':pg.title(),'canvas_layers':pg.locator('.excalidraw canvas').count()}
            if not report.run('live_native_canvas',native): report.blocked(['extension_onboarding'],'Native host did not mount');c.close();return False
            def onboard():
                pg.locator('#exr-shell').wait_for(state='attached',timeout=18000);ax.find('Choose folder','button',12);pg.screenshot(path=str(out/'onboarding.png'));return 'Real extension host and visible Choose folder button on a fresh profile'
            if not report.run('installed_mv3_onboarding',onboard):report.blocked(['workspace_picker','filesystem','keyboard','splits','themes'],'Installed MV3 UI not present');c.close();return False
            report.run('host_origin_boundary_initial',lambda:root_bridge_audit(pg));
            def search_help():
                ax.click('Keyboard shortcuts','button');buttons=ax.names(['button']);texts=ax.names(['textbox','searchbox']);assert any(re.search('search|filter|command',n,re.I) for n in texts),texts;pg.keyboard.press('Escape');return {'filter_fields':texts,'button_count':len(buttons)}
            report.run('onboarding_shortcuts_search',search_help)
            from gestures import shortcut_workflow,tab_workflow,multiselect_drag
            def reload_host():
                pg.reload(wait_until='domcontentloaded',timeout=90000);pg.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=90000);pg.locator('#exr-shell').wait_for(state='attached',timeout=15000)
            report.run('installed_shortcut_conflict_remap_reload_reset',lambda:shortcut_workflow(pg,ax,reload_host))
            if not args.headed:
                report.blocked(['workspace_picker','disk_autosave','external_changed','split_independence','performance'],'Native directory chooser must be tested in a disposable headed display');c.close();return False
            select=make_native_picker(pg,ax,c,report,workspace)
            if not report.run('real_extension_origin_folder_picker',select):
                report.runtime['picker_diagnostics']={'page_surfaces':[(urlsplit(t.url).scheme,Path(urlsplit(t.url).path).name) for t in c.pages], 'host_status_labels':ax.names(['status','alert'])[:5]};report.flush()
                for qp in c.pages:
                    if qp.url.startswith('chrome-extension://') and 'workspace-picker.html' in qp.url:
                        try:
                            report.runtime['picker_diagnostics']['extension_state']=qp.locator('main').evaluate("(m)=>({status:m.querySelector('#status')?.textContent,buttonEnabled:!m.querySelector('#select')?.disabled,visibility:document.visibilityState,focused:document.hasFocus()})")
                            qp.screenshot(path=str(out/'extension-picker-blocker.png'),timeout=3500)
                        except Exception:pass
                if os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY'):
                    report.runtime['picker_diagnostics']['active_native']=x_active()
                    if shutil.which('import'):
                        try:subprocess.run(['import','-window','root',str(out/'synthetic-desktop-blocker.png')],capture_output=True,timeout=5)
                        except (OSError,subprocess.TimeoutExpired):pass
                read_grant='''async()=>{const m=await RevWorkspaceCore.Manager.open(await RevWorkspaceCore.Database.open());return m.activeName==='boards'?{fixtureRegistered:true,read:await m.root().queryPermission({mode:'read'}),write:await m.permission(false)}:{fixtureRegistered:false};}'''
                for label,targets in [('worker',c.service_workers),('companion',c.pages)]:
                    for t in targets:
                        if t.url.startswith('chrome-extension://'):
                            try:report.runtime['picker_diagnostics'][label+'_synthetic_grant']=t.evaluate(read_grant)
                            except Exception:pass
                pg.screenshot(path=str(out/'picker-blocker.png'));report.blocked(sorted(TRACKS[args.track]-set(report.cases)),'This track could not grant its real synthetic folder; no downstream data assertions were made');c.close();return False
            report.run('host_origin_boundary_mounted',lambda:root_bridge_audit(pg));
            def visible(label):
                try:return bool(ax.find(label,timeout=1.5))
                except Exception:return False
            observe='''() => {let e=document.querySelector('.excalidraw canvas.interactive')||document.querySelector('.excalidraw canvas'),f;while(e&&!f){const k=Object.getOwnPropertyNames(e).find(k=>k.startsWith('__reactFiber$'));if(k)f=e[k];e=e.parentElement;}while(f){const a=f.memoizedProps?.value;if(typeof a?.getSceneElements==='function'&&typeof a.getFiles==='function'){const keys=['id','type','x','y','width','height','text','fileId','containerId'];return {elements:a.getSceneElements().filter(e=>!e.isDeleted).map(e=>Object.fromEntries(keys.filter(k=>e[k]!=null).map(k=>[k,e[k]]))),images:Object.fromEntries(Object.entries(a.getFiles()).map(([k,v])=>[k,v.dataURL]))};}f=f.return;}return null;}'''
            def native_state(target=pg):return target.evaluate(observe)
            def compatible(native,value):
                if not native:return False
                d=[e for e in value['elements'] if not e.get('isDeleted')];other=native['elements']
                if [e['id'] for e in d]!=[e['id'] for e in other]:return False
                for a,b in zip(d,other):
                    for k in ('type','x','y','width','height','text','fileId','containerId'):
                        if a.get(k)!=b.get(k):return False
                return native['images']=={k:v['dataURL'] for k,v in value.get('files',{}).items()}
            def settle_unlinked():
                if 'Keep the current drawing?' not in ax.names(['dialog']):return False
                v=native_state();assert v is not None
                if not v['elements'] or any(compatible(v,json.loads(t.read_text())) for t in workspace.glob('*.excalidraw')):
                    ax.click('Open without saving','button');return True
                raise AssertionError('Unlinked synthetic canvas was not identical to any verified disk board; refusing to discard it.')
            def open_file(name):
                path=workspace/(name+'.excalidraw');expected=json.loads(path.read_text());ax.click(name,'treeitem',8,True);pg.keyboard.press('Enter')
                def ready():
                    settle_unlinked()
                    states=[a for a in ax.nodes() if a.get('role',{}).get('value')=='tab' and a.get('name',{}).get('value')==name]
                    chosen=any(t.get('name')=='selected' and t['value']['value'] is True for a in states for t in a.get('properties',[]))
                    if not chosen or any('No file open' in t for t in ax.names(['button'])):return False
                    v=native_state();return bool(v and {e['id'] for e in expected['elements'] if not e.get('isDeleted')}=={e['id'] for e in v['elements']})
                try:eventually(ready,11)
                except Exception as fail:raise AssertionError('Could not verify native selected '+name+' and exact saved element IDs: '+str(fail))
            def draw(target=pg,lo=(700,330),hi=(800,410)):
                before=native_state(target);assert before is not None,'Native editable surface not ready'
                target.mouse.click(680,280);target.keyboard.press('r');target.mouse.move(*lo);target.mouse.down();target.mouse.move(*hi,steps=5);target.mouse.up();target.keyboard.press('Escape')
                new=eventually(lambda:(state if(state:=native_state(target)) and len(state['elements'])>len(before['elements']) else None),6)
                assert any(e['type']=='rectangle' and e['id'] not in {old['id'] for old in before['elements']} for e in new['elements']),'Trusted primary input produced no new native rectangle'
            def autosave():
                open_file('Alpha');draw(); data=eventually(lambda:material(workspace/'Alpha.excalidraw'),14);assert any(e.get('type')=='rectangle' for e in data);return {'materials':len(data),'on_disk':True}
            report.run('disk_autosave',autosave)
            def no_promo():
                shell=pg.locator('body');assert not pg.get_by_text('Try Excalidraw+',exact=True).is_visible();controls=pg.locator('.excalidraw button').evaluate_all("""bs=>bs.filter(b=>[b.getAttribute('aria-label'),b.title,b.innerText,b.getAttribute('data-testid')].some(x=>x&&/share|live collaboration|collab-button/i.test(x))&&b.getClientRects().length).length""");assert controls>0,'Visible native share/collaboration control missing';return 'Rendered native canvas and Share retained; trial CTA not visible'
            report.run('native_share_and_promo',no_promo)
            if args.track=='split':pg.screenshot(path=str(out/'workspace-light.png'))
            split_handles={}
            def split_gate():
                a_path=workspace/'Alpha.excalidraw';b_path=workspace/'Beta.excalidraw'
                open_file('Alpha');before=material(a_path);assert before
                ax.find('Save status: Saved locally','button',10);before_alpha=a_path.read_bytes()
                expected_beta={e['id'] for e in material(b_path)};assert not expected_beta
                companions=[urlsplit(t.url).hostname for t in c.pages if t.url.startswith('chrome-extension://') and urlsplit(t.url).path=='/workspace-picker.html' and urlsplit(t.url).fragment=='companion']
                assert len(companions)==1 and re.fullmatch('[a-p]{32}',companions[0] or ''),companions
                ax.click('Split view','button');ax.find('Open in other pane','dialog')
                with pg.expect_event('framenavigated',predicate=lambda f:is_split_frame(f,pg,companions[0]),timeout=20000) as attached:
                    ax.click('Beta','button',12)
                frame=attached.value;report.runtime['split_phases']=['second native frame navigated'];report.flush()
                receipt=report.runtime['split_canvas_gesture']={}
                can,box,right_rectangle=draw_native_split_rectangle(pg,ax,frame,expected_beta,receipt)
                report.runtime['split_phases'].extend(receipt['phases']);report.flush();pg.keyboard.press('Escape')
                def exact_beta_saved():
                    items=material(b_path)
                    return items if [e['id'] for e in items]==[right_rectangle['id']] and all(items[0].get(k)==v for k,v in right_rectangle.items()) else None
                beta=eventually(exact_beta_saved,20);alpha=material(a_path)
                assert a_path.read_bytes()==before_alpha and [a['id'] for a in before]==[a['id'] for a in alpha],'The independent Alpha file changed during the Beta drag'
                assert not ({a['id'] for a in alpha}&{e['id'] for e in beta})
                split_handles.update(canvas=can,original=box);pg.screenshot(path=str(out/'workspace-split.png'))
                return {'primary_elements':len(alpha),'secondary_elements':len(beta),'disjoint_drawing_ids':True,'native_secondary_width':round(box['width'],1),'disk_elements_from_two_different_file_handles':True,
                        'same_native_rectangle_on_disk':right_rectangle['id'],'primary_disk_bytes_unchanged':True}
            split_result=report.run('split_fsa_independent_writes',split_gate)
            def resize_gate():
                can=split_handles['canvas'];sep=ax.find('Resize split views','separator');ref=ax.c.send('DOM.resolveNode',{'backendNodeId':sep['backendDOMNodeId']})['object']['objectId']
                def read():
                    z=ax.c.send('Runtime.callFunctionOn',{'objectId':ref,'functionDeclaration':'function(){let r=this.getBoundingClientRect();return {ratio:Number(this.getAttribute("aria-valuenow")),focused:this.getRootNode().activeElement===this,x:r.x+r.width/2,y:r.y+r.height/2};}','returnByValue':True})['result']['value'];z['canvasWidth']=round(can.bounding_box()['width'],1);return z
                initial=read();report.runtime['split_geometry']={'initial':initial}
                ax.click('Resize split views','separator');after_focus=read();report.runtime['split_geometry']['afterTrustedClick']=after_focus
                assert after_focus['focused'],'Clicking divider did not focus its own keyboard control'
                pg.keyboard.press('ArrowRight')
                def narrowed():
                    v=read();report.runtime['split_geometry']['afterKey']=v;return v if v['ratio']<initial['ratio'] and v['canvasWidth']<initial['canvasWidth']-1 else None
                key=eventually(narrowed,5)
                pg.mouse.move(key['x'],key['y']);pg.mouse.down();pg.mouse.move(key['x']-72,key['y'],steps=7);pg.mouse.up()
                def widened():
                    v=read();report.runtime['split_geometry']['afterDrag']=v;return v if v['ratio']>key['ratio'] and v['canvasWidth']>key['canvasWidth']+5 else None
                moved=eventually(widened,6)
                pg.screenshot(path=str(out/'workspace-split-resized.png'));ax.click('Split view','button')
                def detached():
                    pg.wait_for_timeout(80);return not any(f.url.startswith('chrome-extension://') and 'editor-pane' in f.url for f in pg.frames)
                eventually(detached,7);return {'initial_width':initial['canvasWidth'],'after_ArrowRight':key['canvasWidth'],'after_drag':moved['canvasWidth'],'keyboard_and_pointer':True}
            if args.track=='split' and not split_result:report.blocked(['split_keyboard_and_pointer_resize'],'The second editor did not finish its true disk readback')
            else:report.run('split_keyboard_and_pointer_resize',resize_gate)
            def folder_gate():
                # New is deliberately relative to the selected folder. Select an
                # actual root board first so its parent directory is the root.
                ax.click('Beta','treeitem',8);ax.click('New…','button');ax.click('New folder',['menuitem','button']);ax.click('Name','textbox');pg.keyboard.press('Control+a');pg.keyboard.type('Temporary notes');pg.keyboard.press('Enter');eventually(lambda:(workspace/'Temporary notes').is_dir());ax.click('Temporary notes','treeitem',8,True);pg.keyboard.press('F2');ax.find('Rename','dialog');pg.keyboard.press('Control+a');pg.keyboard.type('Renamed folder');pg.keyboard.press('Enter');eventually(lambda:(workspace/'Renamed folder').is_dir() and not (workspace/'Temporary notes').exists(),16)
                assert sorted(x.name for x in workspace.iterdir()).count('Renamed folder')==1,'Renamed directory not uniquely committed'
                return {'created_via_user_form':True,'original_path_gone':True,'renamed_directory_on_disk':True}
            report.run('explorer_create_rename',folder_gate)
            def favorites_gate():
                ax.click('Beta','treeitem',8,True,button='right');ax.click(['Add to favorites','Favorite'],['menuitem','menuitemcheckbox','button'],8,True);ax.click('Favorites','button');ax.find('Beta','treeitem',8,True);ax.click('Files','button');ax.click('Beta','treeitem',8,True,button='right');ax.click('Use as template',['menuitem','button']);ax.click('Templates','button');ax.find('Beta','treeitem',8,True);ax.click('Files','button');return 'Same real board appeared in Favorites and Templates, and remained on disk'
            report.run('favorites_and_templates',favorites_gate)
            def external_conflict():
                open_file('Alpha');orig=workspace/'Alpha.excalidraw';old=orig.read_bytes();external=blank();external['elements']=[rectangle(509)];payload=json.dumps(external,sort_keys=True).encode()
                draw(pg,lo=(735,475),hi=(823,535));wanted=native_state()['elements'];assert len(wanted)==2
                orig.write_bytes(payload);ax.click('Resolve disk change','button',18,True);ax.find('File changed on disk','dialog');assert orig.read_bytes()==payload
                before={f.name for f in workspace.glob('*.excalidraw')};ax.click('Save a separate copy','button')
                def committed():
                    for path in workspace.glob('Alpha (recovered *).excalidraw'):
                        if path.name in before or Path(str(path)+'.crswap').exists():continue
                        try:actual=material(path)
                        except (OSError,ValueError,KeyError):continue
                        if {e['id'] for e in actual}=={e['id'] for e in wanted}:return path
                recovered=eventually(committed,17);assert orig.read_bytes()==payload,'External writer bytes were overwritten'
                ax.find(recovered.stem,'tab',10);assert orig!=recovered and old!=payload
                return {'external_bytes_preserved':True,'external_sha256':hashlib.sha256(payload).hexdigest(),'recovery_copy_sha256':hashlib.sha256(recovered.read_bytes()).hexdigest(),'recovery_extension':recovered.suffix,'private_recovery_copy_elements':len(material(recovered)),'matches_preconflict_canvas_ids':True,'recovered_file_is_active_tab':True}
            report.run('external_conflict_preserves_both',external_conflict)
            def permissions_gate():
                f=workspace/'Permissions.excalidraw';open_file('Permissions');original=f.read_bytes();old_f=f.stat().st_mode&0o777;old_d=workspace.stat().st_mode&0o777
                try:
                    f.chmod(0o444);workspace.chmod(0o555);draw(pg,lo=(742,355),hi=(825,410));ax.find(['Save needs attention','Reconnect folder','Resolve disk change'],'button',18,True);assert f.read_bytes()==original,'Write to read-only synthetic workspace was not safely blocked'
                finally:workspace.chmod(old_d);f.chmod(old_f)
                ax.click(['Save needs attention','Reconnect folder'],'button',12,True);ax.click('Retry save','button',8);items=eventually(lambda:material(f),18);assert len(items)>=1;return {'file_mode_restored':True,'on_disk_rectangle_count':len(items),'failure_mode':'OS write permission revoked/restored on the fixture; not a browser-wide permission reset'}
            report.run('read_only_disk_permission_recovery',permissions_gate)
            def rich_gate():
                path=workspace/'Figures.excalidraw';original=path.read_bytes();open_file('Figures');draw(pg,lo=(730,450),hi=(811,511))
                def saved():
                    a=json.loads(path.read_text());return a if len([e for e in a['elements'] if not e['isDeleted']])>=4 else None
                data=eventually(saved,18);by={e['id']:e for e in data['elements']};assert data['files']['qa-file']['dataURL']==png and by['qa-img']['fileId']=='qa-file' and by['qa-sticky']['type']=='stickynote' and by['qa-label']['containerId']=='qa-sticky' and by['qa-label']['text']=='Study plan' and path.read_bytes()!=original
                return {'disk_elements':len(material(path)),'embedded_png_preserved':True,'sticky_with_bound_text':True}
            report.run('selected_disk_board_preserves_png_and_sticky',rich_gate)
            def drag_result():
                return all((workspace/'Drag destination'/(n+'.excalidraw')).is_file() and not (workspace/(n+'.excalidraw')).exists() for n in ('Drag alpha','Drag beta'))
            report.run('multiselect_drag_drop_real_files',lambda:multiselect_drag(pg,ax,'Drag alpha','Drag beta','Drag destination',drag_result))
            report.run('pin_reorder_restore_real_tabs',lambda:tab_workflow(pg,ax,['Alpha','Beta','Figures'],reload_host))
            def duplicate_move_delete():
                base=workspace/'Beta.excalidraw';wanted=base.read_bytes();ax.click('Beta','treeitem',7);ax.click('Beta','treeitem',7,False,button='right');ax.click('Duplicate',['menuitem','button']);copy=eventually(lambda:next((x for x in workspace.glob('*.excalidraw') if x.name not in ('Beta.excalidraw','Alpha.excalidraw','Large scene.excalidraw','Permissions.excalidraw','qa-private-inactive-7d13.excalidraw') and x.name.lower().startswith('beta') and not Path(str(x)+'.crswap').exists() and x.read_bytes()==wanted),None),15);assert copy.suffix=='.excalidraw';name=copy.stem
                ax.click(name,'treeitem',7,True,button='right');ax.click('Move to…',['menuitem','button']);ax.find('Move to folder','dialog');ax.click('Renamed folder','button');dest=workspace/'Renamed folder'/copy.name;eventually(lambda:dest.exists() and not copy.exists());assert base.read_bytes()==wanted
                ax.click('Search files',['searchbox','textbox']);pg.keyboard.type(name);ax.click(name,'treeitem',7,True,button='right');ax.click('Move to trash',['menuitem','button']);ax.find('Move to trash?','dialog');ax.click('Move to trash','button');eventually(lambda:not dest.exists());assert base.exists();ax.click('Workspace folders','button');ax.click('Workspace trash',['menuitem','button']);ax.click('Restore '+copy.name,'button',9,True);eventually(lambda:dest.exists() and not Path(str(dest)+'.crswap').exists() and dest.read_bytes()==wanted,16)
                ax.click('Search files',['searchbox','textbox']);pg.keyboard.press('Control+a');pg.keyboard.press('Backspace');pg.keyboard.press('Escape');return {'original_intact':True,'duplicate_moved':True,'soft_delete_restore_hash_matches':True}
            report.run('duplicate_move_trash_restore',duplicate_move_delete)
            def create_note():
                ax.click('Renamed folder','treeitem',8);ax.click('New…','button');ax.click('New whiteboard',['menuitem','button']);ax.click('Name','textbox');pg.keyboard.press('Control+a');pg.keyboard.type('Fresh page');pg.keyboard.press('Enter')
                original=workspace/'Renamed folder'/'Fresh page.excalidraw'
                def newfile():
                    try:return original.is_file() and not Path(str(original)+'.crswap').exists() and json.loads(original.read_text()).get('type')=='excalidraw'
                    except (OSError,ValueError):return False
                eventually(newfile,15);ax.find('Fresh page','tab',12)
                draw(pg,lo=(725,430),hi=(825,495));saved=eventually(lambda:material(original),14);wanted=original.read_bytes()
                ax.click('Fresh page','treeitem',8);pg.keyboard.press('F2');ax.find('Rename','dialog');pg.keyboard.press('Control+a');pg.keyboard.type('Renamed page.excalidraw');pg.keyboard.press('Enter')
                renamed=original.with_name('Renamed page.excalidraw')
                eventually(lambda:renamed.is_file() and not original.exists() and renamed.read_bytes()==wanted,15)
                ax.find('Renamed page','tab',12);return {'nested_board_created_from_native_UI':True,'named_file_rename_preserved_bytes':True,'materialized_rectangles':len(saved)}
            if args.track=='organize' and not (workspace/'Renamed folder').is_dir():report.blocked(['new_nested_whiteboard_and_file_rename'],'An explicitly created destination folder was unavailable')
            else:report.run('new_nested_whiteboard_and_file_rename',create_note)
            def prefs_restore():
                ax.click('Settings','button');n=ax.find('Animate navigation','checkbox');val=lambda a: next((e['value']['value'] for e in a.get('properties',[]) if e['name']=='checked'),None);was=val(n);ax.click('Animate navigation','checkbox');now=val(ax.find('Animate navigation','checkbox'));assert now!=was;ax.click('Done','button');pg.reload(wait_until='domcontentloaded',timeout=60000);pg.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=90000);ax.click('Settings','button',18);assert val(ax.find('Animate navigation','checkbox'))==now;ax.click('Done','button');return {'before':was,'after_reload':now}
            report.run('settings_persist_after_reload',prefs_restore)
            def theme_gate():
                menu=pg.locator('button[data-testid="main-menu-trigger"]');menu.click();pg.wait_for_timeout(200);a=ax.names(['button','menuitem','radio','menuitemradio','switch']);opts=[n for n in a if 'dark' in n.lower()];assert opts,'Native dark-mode action absent';ax.click(opts[0],['button','menuitem','radio','menuitemradio','switch']);pg.keyboard.press('Escape');eventually(lambda:pg.locator('#exr-shell').get_attribute('data-theme')=='dark');no_promo();pg.screenshot(path=str(out/'workspace-dark.png'));return 'Native dark theme reached; collaboration and toolbar preserved'
            report.run('theme_rerender_and_controls',theme_gate)
            def search_perf():
                t=time.perf_counter();ax.click('Search files',['searchbox','textbox','button']);pg.keyboard.type('Perf-0999');ax.find('Perf-0999','treeitem',15,True);dt=1000*(time.perf_counter()-t);pg.keyboard.press('Control+a');pg.keyboard.press('Backspace');pg.keyboard.press('Escape');return {'search_ms_including_trusted_input_and_AX_poll':round(dt,1),'synthetic_file_count':1000}
            report.run('thousand_file_search',search_perf)
            def large():
                t=time.perf_counter();open_file('Large scene');v=native_state();assert len(v['elements'])==1500 and 'Keep the current drawing?' not in ax.names(['dialog']);duration=1000*(time.perf_counter()-t);stats=file_stats(pg);stats['verified_open_ms']=round(duration,1);stats['actually_rendered_native_elements']=len(v['elements']);return stats
            report.run('large_scene_frame_sampling',large)
            if args.track=='performance':pg.screenshot(path=str(out/'large-scene.png'))
            def switch_two():
                other=top/'other-boards';other.mkdir();of=other/'Other test board.excalidraw';of.write_text(json.dumps(blank()))
                protected=(workspace/'Figures.excalidraw').read_bytes();before=ax.names(['tab'])
                # A genuine first refusal must leave the first workspace in place.
                # Keep this separately visible if the browser auto-grants the second
                # choice and cannot present a rejection control in this profile.
                denied=report.run('native_folder_permission_denial_preserves_original',lambda:select(other,'Other test board',True,'Deny'))
                if denied:assert (workspace/'Figures.excalidraw').read_bytes()==protected and ax.names(['tab'])==before
                else:
                    # Close only this unanswered test picker if still open.
                    for qp in c.pages:
                        if qp.url.startswith('chrome-extension://') and 'workspace-picker.html' in qp.url:
                            try:qp.locator('#cancel').click(timeout=1500)
                            except Exception:pass
                    if any('Other test board' in n for n in ax.names(['treeitem'])):
                        ax.click('Workspace folders','button');ax.click('boards',['menuitem','menuitemcheckbox','menuitemradio','button'],10);ax.find('Figures','treeitem',10,True)
                select(other,'Other test board',True);ax.find('Other test board','treeitem',10,True)
                assert not any('Figures' in n for n in ax.names(['treeitem'])),'Inactive first workspace is still in explorer'
                ax.click('Other test board','treeitem',8,True);pg.keyboard.press('Enter');pg.wait_for_timeout(450)
                if visible('Keep the current drawing?'):ax.click('Open without saving','button')
                ax.find('Other test board','tab',8);draw(pg,lo=(710,355),hi=(790,433));items=eventually(lambda:material(of),15)
                assert items and (workspace/'Figures.excalidraw').read_bytes()==protected
                ax.click('Workspace folders','button');ax.click('boards',['menuitem','menuitemcheckbox','menuitemradio','button'],10);ax.find('Figures','treeitem',10,True);eventually(lambda:ax.names(['tab'])==before,11)
                return {'real_synthetic_directories':2,'second_directory_shapes':len(items),'first_file_bytes_preserved':True,'first_tab_set_restored':True}
            report.run('two_user_selected_disk_workspaces',switch_two)
            # Native unmodified importer, in a second fresh profile; no extension installed.
            def vanilla():
                assert len(material(workspace/'Figures.excalidraw'))>=4,'No saved rich drawing to verify'; vanilla_opts={k:v for k,v in opts.items() if k not in ('ignore_default_args','args')}; v=p.chromium.launch_persistent_context(str(top/'vanilla'),**vanilla_opts);vp=v.pages[0]
                try:
                    vp.goto(URL,wait_until='domcontentloaded',timeout=90000);vp.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=90000);assert not vp.locator('#exr-shell').count();
                    # Let the original site parse a browser File containing the exact
                    # disk bytes. No editor API, injected scene, or mocked parser.
                    data=base64.b64encode((workspace/'Figures.excalidraw').read_bytes()).decode();vp.evaluate('''s=>{const bytes=Uint8Array.from(atob(s),x=>x.charCodeAt(0));const dt=new DataTransfer();dt.items.add(new File([bytes],'Figures.excalidraw',{type:'application/vnd.excalidraw+json'}));document.querySelector('.excalidraw canvas').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));}''',data)
                    observe='''() => {let e=document.querySelector('.excalidraw canvas'),f;while(e&&!f){const k=Object.getOwnPropertyNames(e).find(k=>k.startsWith('__reactFiber$'));if(k)f=e[k];e=e.parentElement;}while(f){const a=f.memoizedProps?.value;if(typeof a?.getSceneElements==='function'&&typeof a.getFiles==='function'){const els=a.getSceneElements();return {rectangles:els.filter(e=>e.type==='rectangle').length,sticky:els.find(e=>e.id==='qa-sticky')?.type,label:els.find(e=>e.containerId==='qa-sticky')?.text,image:a.getFiles()['qa-file']?.dataURL};}f=f.return;}return null;}'''
                    vp.wait_for_function('('+observe+')()?.image',timeout=16000);z=vp.evaluate(observe);assert z['rectangles']>=1 and z['sticky']=='stickynote' and z['label']=='Study plan' and z['image']==png
                    vp.screenshot(path=str(out/'unmodified-import.png'));return {'native_rectangles':z['rectangles'],'actual_png_retained':True,'sticky_bound_text':z['label']}
                finally:v.close()
            report.run('unmodified_excalidraw_import',vanilla)
            def keeper_lifecycle():
                keeper=next(t for t in c.pages if t.url.startswith('chrome-extension://') and urlsplit(t.url).fragment=='companion')
                if not any('Figures' in n for n in ax.names(['treeitem'])):
                    ax.click('Workspace folders','button');ax.click('boards',['menuitem','menuitemcheckbox','menuitemradio','button'],8);ax.find('Figures','treeitem',8,True)
                f=workspace/'Permissions.excalidraw';other=(workspace/'Figures.excalidraw').read_bytes()
                keeper.bring_to_front();keeper.get_by_role('button',name='Close access tab').click();eventually(lambda:keeper.is_closed() or (pg.wait_for_timeout(100) and False),7);pg.bring_to_front()
                revoked=False
                for i in range(3):
                    pg.wait_for_timeout(1800);ax.click('Workspace folders','button');ax.click('Refresh files',['menuitem','button']);pg.wait_for_timeout(400)
                    if any('Reconnect folder' in n for n in ax.names(['button'])):revoked=True;break
                evidence={'companion_closed_by_real_control':True,'chrome_revoked_session':revoked}
                if revoked:
                    assert (workspace/'Figures.excalidraw').read_bytes()==other
                    with c.expect_page(timeout=15000) as pb:
                        ax.click('Workspace folders','button');ax.click('Reconnect folder',['menuitem','button'])
                    q=pb.value;q.wait_for_url(re.compile(r'^chrome-extension://[^/]+/workspace-picker\.html'));q.get_by_role('button',name='Reconnect folder').click(timeout=13000)
                    helper=str(Path(__file__).with_name('native_file_consent.py'));answers=[]
                    def again():
                        if any('Figures' in n for n in ax.names(['treeitem'])):return True
                        if not answers:
                            job=subprocess.run(['/usr/bin/python3',helper,'boards','--decision','Allow'],capture_output=True,text=True,timeout=9)
                            if job.returncode==0:answers.append(job.stdout.strip());report.runtime['native_reconnection_confirmation']=answers;report.flush()
                        return False
                    eventually(again,20);evidence['reconnected_via_extension']=True
                open_file('Permissions');start=len(material(f));draw(pg,lo=(800,581),hi=(887,637));end=eventually(lambda:(n if(n:=len(material(f)))>start else False),20)
                assert (workspace/'Figures.excalidraw').read_bytes()==other;evidence.update(real_disk_count_delta=end-start,original_rich_file_unchanged=True);return evidence
            report.run('keeper_close_and_real_permission_recovery',keeper_lifecycle)
            c.close();report.flush();return all(x['status']=='pass' for x in report.cases.values())

def all_tracks(args):
    out=Path(args.output).resolve();out.mkdir(parents=True,exist_ok=True);thumb=out/'screenshots';thumb.mkdir(exist_ok=True);merged={'metadata':{'method':'Each track used a fresh profile, genuine selected temporary OS folder and known baseline.'},'runtime':{},'cases':{}};ok=True
    for track in TRACKS:
        opt=copy.copy(args);opt.track=track;opt.output=str(out/'tracks'/track);folder=Path(opt.output)
        try:
            good=run(opt);ok=ok and good
        except Exception as ex:
            ok=False;merged['cases'][track+'/driver']={'status':'fail','error':str(ex).split('Call log:')[0][:500]}
        if (folder/'observations.json').is_file():
            sub=json.loads((folder/'observations.json').read_text())
            if sub['metadata'].get('artifact_sha256'):merged['metadata']['artifact_sha256']=sub['metadata']['artifact_sha256']
            merged['metadata']['target']=URL;merged['metadata']['runtime']=sub['metadata'].get('runtime')
            merged['runtime'][track]=sub['runtime'];merged['cases'].update({track+'/'+k:v for k,v in sub['cases'].items()})
        for snap in folder.glob('*.png'):
            if snap.name=='onboarding.png' and track!='basic':continue
            shutil.copyfile(snap,thumb/(track+'-'+snap.name))
        (out/'observations.json').write_text(json.dumps(merged,indent=2)+'\n')
    return ok

if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--extension',required=True);a.add_argument('--browser');a.add_argument('--output',required=True);a.add_argument('--headed',action='store_true');a.add_argument('--track',choices=['all',*TRACKS],default='all');a.add_argument('--proxy-env',action='store_true',help='Use an explicit corporate test proxy only.');ar=a.parse_args();sys.exit(0 if (all_tracks(ar) if ar.track=='all' else run(ar)) else 1)
