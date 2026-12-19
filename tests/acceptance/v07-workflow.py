#!/usr/bin/env python3
"""One cross-feature journey through an extracted ZIP. No user files or live site.

Both modes use a disposable OPFS workspace and synthetic host. The editor, worker,
workspace protocol, PDF.js, drawing actions and shell come from the specified ZIP.
--installed loads the actual extension. Otherwise only the Chrome runtime and
message-port transport are fixtures (no installation claim).
"""
import argparse
import base64
import hashlib
import importlib.util
import json
import mimetypes
import re
from pathlib import Path
import tempfile
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright
from live import Ax, eventually
from installed_worker import installed_worker, verify_launch_profile

HERE = Path(__file__).resolve().parent
HOST = 'https://excalidraw.com/'
REFERENCE = 'https://reference.test/'
BOARD = 'Nested/Plan.excalidraw'
PDF = 'Nested/Rocks.pdf'


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    loaded = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(loaded)
    return loaded


native = module('native', HERE / 'fit-upgrade.py')
resume = module('resume', HERE.parent / 'workspace-resume-browser.py')

# A MessageChannel per connection keeps the production chunked file stream
# separate from the JSON workspace channel. No host-facing file APIs.
PORT = """
function events() {
  const listeners=new Set();
  return {addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f),
    emit:(...args)=>listeners.forEach(f=>f(...args))};
}
function sendGeometry(worker,geometry,frameId) {
  const {port1,port2}=new MessageChannel();
  return new Promise(resolve=>{
    port1.onmessage=e=>{port1.close();resolve(e.data)};
    worker.postMessage({geometry,port:port2,frameId},[port2]);
  });
}
function wire(port,name) {
  const onMessage=events(),onDisconnect=events();
  port.onmessage=({data})=>data===null?onDisconnect.emit():onMessage.emit(data);
  return {name,onMessage,onDisconnect,postMessage:v=>port.postMessage(v),
    disconnect(){port.postMessage(null);port.close();}};
}
"""
WORKER = PORT + """
const session={},onConnect=events();
globalThis.chrome={
  runtime:{id:'fixture',getURL:k=>'https://reference.test/'+k,onConnect,
    onMessage:events(),onUpdateAvailable:events(),onInstalled:events(),onStartup:events()},
  storage:{session:{get:async k=>({[k]:session[k]}),set:async v=>Object.assign(session,v)}},
  tabs:{onRemoved:events(),get:async id=>({id})},action:{onClicked:events()}
};
importScripts('workspace-worker.js');
onmessage=({data:{port,name,geometry,frameId}})=>{
  if(geometry){
    const url=frameId===0?'https://excalidraw.com/':chrome.runtime.getURL('editor-pane.html');
    const sender={id:'fixture',url,tab:{id:1},frameId};
    chrome.runtime.onMessage.emit(geometry,sender,result=>{port.postMessage(result);port.close()});
    return;
  }
  const receiver=wire(port,name);
  receiver.sender={id:'fixture',url:'https://excalidraw.com/',tab:{id:1},frameId:0,documentId:'test'};
  onConnect.emit(receiver);
};
"""
# The synthetic host and its cross-origin editor frame need a single extension
# storage area across navigations. Only the offline fixture implements it.
STORAGE = """
{
  const onChanged=events(), topic='fixture-storage-changed';
  const send=async op=>{
    const r=await fetch('/__fixture_storage__',{method:'POST',body:JSON.stringify(op)});
    if(!r.ok)throw Error('Storage fixture unavailable');
    return r.json();
  };
  // Frames in the shell's closed shadow tree aren't indexed by window.frames.
  // Register only the intercepted fixture windows that install this shim.
  const peers=new Set();
  function broadcast(changes,source){
    for(const child of peers){
      if(child.closed)peers.delete(child);
      else if(child!==source)child.postMessage({topic,changes},'https://reference.test');
    }
  }
  addEventListener('message',e=>{
    if(e.data?.topic!==topic)return;
    if(top===window){
      if(e.origin!=='https://reference.test'||!e.source)return;
      peers.add(e.source);
      if(e.data.register)return;
      broadcast(e.data.changes,e.source);
    }else if(e.source!==top||e.origin!=='https://excalidraw.com')return;
    onChanged.emit(e.data.changes,'local');
  });
  if(top!==window)top.postMessage({topic,register:true},'https://excalidraw.com');
  chrome.storage={onChanged,local:{
    get:async key=>send({get:key??null}),
    set:async items=>{
      const changes=await send({set:items});
      if(!Object.keys(changes).length)return;
      onChanged.emit(changes,'local');
      if(top===window)broadcast(changes);
      else top.postMessage({topic,changes},'https://excalidraw.com');
    }
  }};
}
"""
SHELL = """(()=>{""" + PORT + """
const worker=new Worker('/test-worker.js');
globalThis.chrome??={};
chrome.runtime={id:'fixture',getURL:k=>'https://reference.test/'+k,onMessage:events(),
  sendMessage:async m=>{
    if(m.type!=='exr.organize.geometry.v1')return ['mint','hello'].includes(m.op)?{ok:true,token:'a'.repeat(64)}:{ok:true};
    return sendGeometry(worker,m,0);
  },
  connect({name}){
    const {port1,port2}=new MessageChannel();
    worker.postMessage({port:port2,name},[port2]);
    return wire(port1,name);
  }};
"""+STORAGE+"""
})()"""
SEED = """async data=>{
  const {Database,Manager,blankScene}=RevWorkspaceCore,db=await Database.open();
  const m=await Manager.open(db),dir=await navigator.storage.getDirectory();
  await m.attach(await dir.getDirectoryHandle('Workflow',{create:true}));
  await m.createFolder('Nested');
  await m.createFile('Nested/Plan',blankScene());
  await m.createFile('Scratch',blankScene());
  await m.createFile('Mirror',blankScene());
  await m.importFile('Nested','Rocks.pdf',new Blob([Uint8Array.from(atob(data),x=>x.charCodeAt(0))]));
  const path='Nested/Plan.excalidraw';
  await m.setMeta('workspace-ui-v1',{tabs:[path,'Scratch.excalidraw'],primary:path,secondary:null,
    recent:[path],favs:[],pins:[],side:true,folds:['Nested'],active:'primary',split:false});
  db.db.close();
}"""


def slides():
    # Four searchable vector pages. The matches are intentionally not adjacent.
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>',
               b'<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R 10 0 R] /Count 4 >>',
               b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    for n, word in enumerate(['Basalt', 'Zircon', 'Quartz', 'Zircon'], 1):
        stream = f'BT /F1 28 Tf 100 190 Td ({word} {n}) Tj ET\n'.encode()
        objects.append(('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 400] '
                        '/Resources << /Font << /F1 3 0 R >> >> '
                        f'/Contents {len(objects)+2} 0 R >>').encode())
        objects.append(b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'endstream')
    data = bytearray(b'%PDF-1.4\n')
    offsets = []
    for n, obj in enumerate(objects, 1):
        offsets.append(len(data))
        data += f'{n} 0 obj\n'.encode()+obj+b'\nendobj\n'
    start = len(data)
    size = len(objects)+1
    data += f'xref\n0 {size}\n0000000000 65535 f \n'.encode()
    for pos in offsets:
        data += f'{pos:010} 00000 n \n'.encode()
    return bytes(data) + f'trailer\n<< /Size {size} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n'.encode()


def exercise(ctx, ext, manifest, report, out, installed, scenario=None, *, verified_installed_ref=None):
    ext=ext.resolve(strict=True)  # Compare canonical roots, including macOS /var aliases.
    if verified_installed_ref is not None and (
        not installed or not re.fullmatch(r'chrome-extension://[a-p]{32}/', verified_installed_ref)
        or report.get('installedWorkerStartup', {}).get('backgroundRuntimeVerified') is not True
    ):
        raise ValueError('Expected an already verified installed extension origin')
    errors, outside = [], []
    main = next(g['js'] for g in manifest['content_scripts'] if g['world']=='MAIN')
    shell = resume.HTML.replace('<script src="/editor-core.js"></script>',
                                ''.join(f'<script src="/{n}"></script>' for n in main))

    reference = REFERENCE
    if installed:
        shell = resume.HTML.replace('<script src="/editor-core.js"></script>','')
        if verified_installed_ref is None:
            _, reference = installed_worker(ctx, manifest)
        else:
            reference = verified_installed_ref
        report['installedVersion'] = manifest['version']

    preferences = {}

    def storage(payload):
        if 'get' in payload:
            keys = payload['get']
            if keys is None:
                return preferences
            if isinstance(keys, str):
                keys = [keys]
            result = dict(keys) if isinstance(keys, dict) else {}
            result.update((k, preferences[k]) for k in keys if k in preferences)
            return result
        changes = {}
        for k, v in payload['set'].items():
            if k not in preferences or v != preferences[k]:
                changes[k] = {'newValue': v}
                if k in preferences:
                    changes[k]['oldValue'] = preferences[k]
                preferences[k] = v
        return changes

    def route(r):
        url = urlsplit(r.request.url)
        if installed and url.scheme=='chrome-extension' and r.request.url.startswith(reference):
            return r.continue_()
        if url.hostname not in ('excalidraw.com', 'reference.test'):
            outside.append(url.hostname)
            return r.abort()
        if not installed and url.path == '/__fixture_storage__' and r.request.method == 'POST':
            return r.fulfill(json=storage(r.request.post_data_json))
        if url.path == '/':
            return r.fulfill(content_type='text/html', body=shell)
        if url.path == '/seed':
            return r.fulfill(content_type='text/html', body='<title>Test workspace</title>')
        if url.path == '/test-worker.js':
            return r.fulfill(content_type='text/javascript', body=WORKER)
        file = (ext / unquote(url.path).lstrip('/')).resolve()
        if not file.is_relative_to(ext) or not file.is_file():
            return r.abort()
        mime = 'text/javascript' if file.suffix in ('.mjs','.js') else mimetypes.guess_type(file)[0]
        return r.fulfill(content_type=mime or 'application/octet-stream', body=file.read_bytes())

    ctx.route('**/*', route)
    if not installed:
        ctx.add_init_script("""if(location.hostname==='reference.test'){"""+PORT+"""
      let worker;
      globalThis.chrome??={};
      chrome.runtime={getURL:k=>'https://reference.test/'+k,sendMessage:async m=>{
        if(m.type==='exr.organize.geometry.v1'&&location.pathname==='/editor-pane.html'){
          worker??=new Worker('/test-worker.js');
          return sendGeometry(worker,m,1);
        }
        return {ok:m.op==='claim'&&m.token==='a'.repeat(64)};
      }};
      """+STORAGE+"""}""")
    store = ctx.new_page()
    if installed:
        store.goto(reference+'workspace-picker.html#companion')
    else:
        store.goto(HOST+'seed')
        store.add_script_tag(path=str(ext/'workspace-core.js'))
    store.evaluate(SEED, base64.b64encode(slides()).decode())
    if scenario:
        scenario.seed(store)
    page = ctx.new_page()
    page.set_default_timeout(9000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    mac_probe = getattr(scenario,'diagnose_native_boot',False)
    if mac_probe:
        boot_report=report.setdefault('nativeBoot',{'stages':[],'syntheticAssets':[],'failedRequests':[],'consoleWarnings':[]})
        def synthetic_asset(res):
            u=urlsplit(res.url)
            if u.scheme=='https' and u.netloc=='excalidraw.com' and len(boot_report['syntheticAssets'])<100:
                boot_report['syntheticAssets'].append({'path':u.path,'status':res.status,'type':res.headers.get('content-type','')})
        def failed_asset(req):
            if len(boot_report['failedRequests'])<30:
                boot_report['failedRequests'].append({'urlPath':urlsplit(req.url).path,'reason':str(req.failure)[:160]})
        def console_warning(msg):
            if msg.type in ('error','warning') and len(boot_report['consoleWarnings'])<30:
                boot_report['consoleWarnings'].append({'type':msg.type,'message':msg.text[:280]})
        page.on('response',synthetic_asset);page.on('requestfailed',failed_asset);page.on('console',console_warning)
        page.on('crash',lambda:boot_report.__setitem__('rendererCrash',True))
        page.on('close',lambda:boot_report.__setitem__('pageClosed',True))
    key = page.keyboard.press

    # A full browser's native window can be smaller than its emulated
    # viewport. Give the footer room after both pages have been created.
    cdp = ctx.new_cdp_session(page)
    window = cdp.send('Browser.getWindowForTarget')
    dimensions = '[innerWidth,innerHeight,outerWidth,outerHeight,screen.width,screen.height]'
    bounds = report['window'] = {'initial':window['bounds'],'before':page.evaluate(dimensions)}
    if getattr(scenario,'fit_native_window',False):
        area=page.evaluate('''()=>({w:screen.availWidth,h:screen.availHeight,
          x:screen.availLeft??0,y:screen.availTop??0})''')
        if window['bounds'].get('windowState')!='normal':
            cdp.send('Browser.setWindowBounds',{'windowId':window['windowId'],'bounds':{'windowState':'normal'}})
        frame={'left':area['x']+4,'top':area['y']+4,'width':min(1440,area['w']-8),'height':min(910,area['h']-8)}
    else:frame={'width':1850,'height':1200}
    cdp.send('Browser.setWindowBounds', {'windowId':window['windowId'],'bounds':frame})
    bounds.update(actual=cdp.send('Browser.getWindowForTarget')['bounds'],after=page.evaluate(dimensions))
    print('Workflow window (inner, outer, screen):',bounds,flush=True)
    cdp.detach()
    if mac_probe:
        i_w,i_h,o_w,o_h,s_w,s_h=bounds['after']
        boot_report['nativeViewport']={'unemulated':page.viewport_size is None,'contentSize':[i_w,i_h],
            'windowSize':[o_w,o_h],'displaySize':[s_w,s_h]}
        if page.viewport_size is not None or not (0<i_w<=o_w<=s_w and 0<i_h<=o_h<=s_h):
            raise AssertionError('Expected the true native headed Mac viewport and a window inside its active display')

    trace = """()=>{
      window.qaPointer={moves:0,events:[]};
      for(const type of ['pointermove','pointerdown','pointerup','click']){
        document.addEventListener(type,e=>{
          if(!e.isTrusted)return;
          if(type==='pointermove')qaPointer.moves++;
          qaPointer.events.push([type,e.target.id||e.target.tagName,e.clientX,e.clientY]);
          if(qaPointer.events.length>8)qaPointer.events.shift();
        },true);
      }
    }"""

    def navigation_idle(ax):
        eventually(lambda:not any(x.get('name')=='busy' and x['value'].get('value')
            for x in ax.find('Open whiteboards','tablist').get('properties',[])))

    def boot():
        page.bring_to_front()
        if mac_probe:
            for attempt in (1,2):
                stage={'try':attempt,'step':'site-document'};boot_report['stages'].append(stage)
                page.goto(HOST,wait_until='domcontentloaded',timeout=24000)
                eventually(lambda:page.evaluate('document.hasFocus() && !document.hidden'),7)
                page.evaluate(trace);stage['step']='wait-native-canvas'
                try:
                    page.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=18000)
                    stage['step']='read-native-api';native.await_native(page)
                    stage['step']='fixture-port-ready'
                    ready=page.evaluate("""async()=>Promise.race([fixtureAsk('ready'),
                        new Promise((_,reject)=>setTimeout(()=>reject(Error('Fixture port did not become ready')),9000))])""")
                    if not ready.get('available'):raise AssertionError('The actual pinned renderer did not confirm its port was ready')
                    stage['step']='native-canvas-ready';break
                except Exception as exc:
                    stage['exceptionType']=type(exc).__name__;stage['error']=str(exc).split('Call log:')[0][:260]
                    if not page.is_closed():
                        try:stage['snapshot']=page.evaluate("""()=>({readyState:document.readyState,hostFixturePort:typeof window.fixtureAsk,
                          rootChildCount:document.querySelector('#board')?.childElementCount??null,
                          canvasCount:document.querySelectorAll('.excalidraw canvas').length,
                          fonts:document.fonts?.status??null,rootBox:document.querySelector('#root')?.getBoundingClientRect().toJSON()??null,
                          documentScriptCount:document.querySelectorAll('script[type=module]').length})""")
                        except Exception:pass
                    if attempt==2 or page.is_closed():raise
        else:
            page.goto(HOST, wait_until='domcontentloaded')
            eventually(lambda:page.evaluate('document.hasFocus() && !document.hidden'))
            page.evaluate(trace)
            native.await_native(page)
            page.evaluate("async()=>await fixtureAsk('ready')")
        if not installed:
            c = ctx.new_cdp_session(page)
            fid = c.send('Page.getFrameTree')['frameTree']['frame']['id']
            world = c.send('Page.createIsolatedWorld', {'frameId':fid,'worldName':'workflow'})['executionContextId']

            def install(text):
                result = c.send('Runtime.evaluate', {'contextId':world,'expression':text,'awaitPromise':True})
                assert not result.get('exceptionDetails'), result.get('exceptionDetails')

            install(SHELL)
            for group in manifest['content_scripts']:
                if group['world'] == 'ISOLATED':
                    for name in group['js']:
                        install((ext/name).read_text())
                    for name in group.get('css',[]):
                        page.add_style_tag(path=str(ext/name))
            c.detach()
        configure_fixture_viewport=getattr(scenario,'configure_fixture_viewport',None)
        if mac_probe and configure_fixture_viewport:
            configure_fixture_viewport(page,boot_report)
        ax = Ax(page)
        ax.find('Plan','tab')
        ax.find('Save status: Saved locally','button')
        navigation_idle(ax)
        return ax

    def passed(description):
        assert not errors and not outside, (errors,outside)
        print('PASS', description, flush=True)
        report['passed'].append(description)

    def disk(path=BOARD):
        return json.loads(store.evaluate("""async path=>{
          const db=await RevWorkspaceCore.Database.open();
          try{return JSON.stringify((await (await RevWorkspaceCore.Manager.open(db)).read(path)).scene);}
          finally{db.db.close();}
        }""", path))

    def click_control(frame, selector):
        # A single move can miss while a new process takes over hit testing.
        # Recalculate geometry and alternate interior points, never retry a
        # click. Require a fresh trusted move *in the child*, not stale :hover.
        target = frame.locator(selector)
        target.wait_for(state='visible')
        probe = {'selector':selector,'attempts':0}
        report.setdefault('controls',[]).append(probe)

        def ready():
            probe['attempts'] += 1
            box = probe['box'] = target.bounding_box()
            if not box:
                return False
            x = box['x'] + box['width'] * (.45 if probe['attempts']%2 else .55)
            y = box['y'] + box['height']/2
            probe['point'] = [x,y]
            probe['parentHit'] = page.evaluate("""([x,y])=>{
              const el=document.elementFromPoint(x,y);return el?.id||el?.tagName;
            }""",[x,y])
            moves = frame.evaluate('qaPointer.moves')
            page.mouse.move(x,y,steps=3)
            hit = probe['child'] = target.evaluate("""el=>{
              const [type,id,x,y]=qaPointer.events.at(-1)||[];
              const under=document.elementFromPoint(x||0,y||0);
              const r=el.getBoundingClientRect();
              return {moves:qaPointer.moves,over:el.matches(':hover'),disabled:el.disabled,
                target:id,hit:under?.id||under?.tagName,inside:type==='pointermove'&&el.contains(under),
                box:[r.x,r.y,r.width,r.height]};
            }""")
            return (hit['moves']>moves and hit['target']==selector[1:] and hit['inside']
                    and hit['over'] and not hit['disabled'])

        eventually(ready)
        page.mouse.down()
        page.mouse.up()

    def pdf_pane():
        frame = next((f for f in page.frames if f.url==reference+'pdf-pane.html'),None)
        if not frame:
            frame = page.wait_for_event('framenavigated',predicate=lambda f:f.url==reference+'pdf-pane.html')
        frame.evaluate(trace)
        frame.locator('#pageBitmap').wait_for()
        frame.locator('#select:enabled').wait_for()
        report['iframeBox'] = frame.frame_element().bounding_box()
        c = ctx.new_cdp_session(page)
        tabs = c.send('Target.getTargets')['targetInfos']
        c.detach()
        assert any(t['url']==frame.url and t['type']=='iframe' for t in tabs)
        return frame

    try:
        ax = boot()
        if scenario:
            options = {'boot': boot} if getattr(scenario, 'with_boot', False) else {}
            if getattr(scenario, 'with_pdf_controls', False):
                options.update(pdf_pane=pdf_pane, click_control=click_control)
            return scenario.run(page, ax, disk, out, report, passed, reference, navigation_idle, **options)
        assert not disk()['elements']
        passed('Opened a nested board from the extracted ZIP through workspace RPC')
        ax.click('Rocks.pdf', 'treeitem', contains=True)
        key('Enter')
        pdf = pdf_pane()
        # Observe both processes. Prove a real focus transition into the
        # PDF and back, not just a root which happened to be focused before.
        pdf.evaluate("""()=>{
          window.qaFocusClicks=0;
          document.getElementById('focusBoard').addEventListener('click',
            e=>{if(e.isTrusted)qaFocusClicks++},true);
        }""")
        page.evaluate("""()=>{
          window.qaReturns=0;
          document.addEventListener('focusin',e=>{
            if(e.isTrusted&&e.target.matches('.excalidraw'))qaReturns++;
          },true);
        }""")
        click_control(pdf,'#page')
        eventually(lambda:pdf.evaluate('document.hasFocus() && document.activeElement?.id==="page"'))
        assert not page.evaluate('document.activeElement?.matches(".excalidraw")')
        for index in (1,2):
            # Repeat directly from canvas focus to exercise the handoff race.
            count=page.evaluate('qaReturns')
            click_control(pdf,'#focusBoard')
            eventually(lambda:pdf.evaluate('qaFocusClicks')==index and
                       page.evaluate('n=>qaReturns>n && document.hasFocus() && document.activeElement?.matches(".excalidraw")',count)
                       and not pdf.evaluate('document.hasFocus()'))
        report['trustedFocusHandoffs']=2
        passed('Opened synthetic slides in a separate process and returned keyboard focus')
        def wait_for_slide(n):
            pdf.locator(f'#surface[data-page="{n}"] #pageBitmap').wait_for()
            assert pdf.locator('#page').input_value()==str(n)

        for chord, target in [('Alt+PageDown',2),('Alt+PageUp',1)]:
            key(chord)
            wait_for_slide(target)
            assert page.evaluate('document.hasFocus() && document.activeElement?.matches(".excalidraw")')
        passed('Turned slides in both directions without losing canvas focus')
        click_control(pdf,'#find')
        pdf.locator('#findQuery').fill('Zircon')
        eventually(lambda:pdf.locator('#findCount').text_content()=='1 / 2')
        for button, n in [(None,2),('findNext',4),('findPrev',2),('findNext',4)]:
            if button:
                click_control(pdf,'#'+button)
            wait_for_slide(n)
            pdf.locator('#surface .pdfMatch').first.wait_for()
        page.screenshot(path=str(out/'workflow-search.png'))
        click_control(pdf,'#findClose')
        assert pdf.locator('.pdfMatch').count()==0
        passed('Found and highlighted two nonadjacent matches across four PDF pages in both directions')

        def region(frame):
            return frame.locator('#selection').evaluate("""el=>{
              const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();
              return [(r.x-p.x)/p.width,(r.y-p.y)/p.height,(r.right-p.x)/p.width,(r.bottom-p.y)/p.height];
            }""")

        def close_pdf(frame):
            with page.expect_event('framedetached',predicate=lambda f:f==frame):
                click_control(frame,'#close')

        def clean_scene(scene):
            raw = json.dumps(scene)
            assert all(token not in raw for token in ('Rocks.pdf','cropSource','pdfHash','imageHash'))
            assert scene['files'][img['fileId']]['dataURL'].startswith('data:image/png;base64,')

        click_control(pdf,'#select')
        pdf.locator('.corner.se').press('Shift+ArrowLeft')
        before = region(pdf)
        pdf.locator('#cropBody').press('Enter')
        img = eventually(lambda:next((e for e in disk()['elements'] if e['type']=='image'),None))
        clean_scene(disk())
        close_pdf(pdf)
        ax.click('Workspace options','button')
        with page.expect_download() as download:
            ax.click('Export a copy','menuitem')
        clean_scene(json.loads(download.value.path().read_bytes()))
        ax = boot()
        eventually(lambda:any(e['id']==img['id'] for e in native.native_elements(page)))
        assert not any(f.url==reference+'pdf-pane.html' for f in page.frames)
        native.select_native(page,[img['id']])
        ax.click('Jump to PDF source','button')
        pdf = pdf_pane()
        pdf.locator('#selection').wait_for()
        wait_for_slide(4)
        assert all(abs(a-b)<.002 for a,b in zip(before,region(pdf)))
        page.screenshot(path=str(out/'workflow-source.png'))
        close_pdf(pdf)
        passed('Reopened a saved crop on the right page and region without source metadata in the drawing or download')
        def active():
            return native.native_elements(page)

        def live_ids():
            return {e['id'] for e in active()}

        def verify_edges(elements, expected):
            nodes = {e['id']:e for e in elements if not e.get('isDeleted')}
            labels = {e['containerId']:e['originalText'] for e in nodes.values() if e['type']=='text'}
            edges = []
            for e in nodes.values():
                if e['type']!='arrow':
                    continue
                ends = [e[key]['elementId'] for key in ('startBinding','endBinding')]
                for end in ends:
                    assert nodes[end]['boundElements'].count({'type':'arrow','id':e['id']})==1
                edges.append(tuple(labels[end] for end in ends))
            assert sorted(edges)==sorted(expected), edges

        def history(previous, updated):
            # The scene can update before the command reply closes the dialog.
            # Observe real focus returning, then send exactly one native Undo.
            eventually(lambda:page.evaluate('''document.hasFocus() &&
                !document.querySelector('[data-exr-key-dialog]') &&
                document.activeElement?.matches('.excalidraw')'''))
            key('Control+z')
            eventually(lambda:live_ids()==previous)
            key('Control+Shift+z')
            eventually(lambda:live_ids()==updated)

        # Copy disposable plain text through native keyboard input. No
        # clipboard read API or clipboard permission is used.
        page.evaluate("""text=>{
          const area=document.createElement('textarea');
          area.id='copy-fixture';area.value=text;document.body.append(area);
          area.focus();area.select();
        }""", '- Parent\n  - ZirconMap')
        key('Control+c')
        page.locator('#copy-fixture').evaluate('e=>e.remove()')
        native.select_native(page,[])
        key('Alt+Shift+v')
        ax.find('Outline','textbox')
        key('Control+v')
        key('Control+Enter')
        eventually(lambda:len(active())==6)
        start_edges = [('Parent','ZirconMap')]
        verify_edges(active(), start_edges)
        initial = live_ids()
        history({img['id']}, initial)
        verify_edges(active(), start_edges)
        page.screenshot(path=str(out/'workflow-outline.png'))
        passed('Created editable labels, shapes and a bound arrow in one undoable outline paste')
        arrow = next(e for e in active() if e['type']=='arrow')
        native.select_native(page,[arrow['id']])
        key('Alt+Shift+i')
        ax.find('Step label','textbox')
        page.keyboard.insert_text('Check')
        key('Enter')
        eventually(lambda:len(active())==9)
        end_edges = [('Parent','Check'),('Check','ZirconMap')]
        verify_edges(active(), end_edges)
        final = live_ids()
        history(initial, final)
        verify_edges(active(), end_edges)
        page.screenshot(path=str(out/'workflow-map.png'))
        eventually(lambda:{e['id'] for e in disk()['elements'] if not e.get('isDeleted')}==final)
        verify_edges(disk()['elements'], end_edges)
        clean_scene(disk())
        passed('Inserted a labelled shape in one edit and verified both reciprocal connections after Redo and autosave')
        ax.click('Scratch','tab')
        eventually(lambda:not active())
        navigation_idle(ax)
        ax.click('Plan','tab',button='right')
        ax.click('Close tab','menuitem')
        eventually(lambda:'Plan' not in ax.names(['tab']))
        ax.click('Nested','treeitem',contains=True,button='right')
        ax.click('Search inside boards','menuitem')
        ax.find('Change folder · Nested','button')
        ax.find('Find text in boards','searchbox')
        page.keyboard.insert_text('zirconmap')
        ax.find('ZirconMap','button',contains=True)
        page.screenshot(path=str(out/'workflow-boards.png'))
        key('Enter')
        eventually(lambda:live_ids()==final)
        verify_edges(active(), end_edges)
        navigation_idle(ax)
        ax.click('Back to previous view','button')
        eventually(lambda:not active() and 'Back to previous view' not in ax.names(['button']))
        assert not disk('Scratch.excalidraw')['elements']
        passed('Searched a closed board by its new text, reopened the saved map and returned to the original board')

        def outline_history(target, name):
            path = name+'.excalidraw'
            def ids():
                return {e['id'] for e in native.native_elements(target)}
            def saved(expected):
                eventually(lambda:ids()==expected and
                           {e['id'] for e in disk(path)['elements'] if not e.get('isDeleted')}==expected)
                ax.find('Save status: Saved locally','button')
                assert not store.evaluate("""async path=>{
                  const db=await RevWorkspaceCore.Database.open();
                  try{return (await (await RevWorkspaceCore.Manager.open(db)).draftRecords(path)).length;}
                  finally{db.db.close();}
                }""",path)

            assert not ids()
            native.select_native(target,[])
            key('Alt+Shift+v')
            eventually(lambda:target.evaluate('document.activeElement?.hasAttribute("data-exr-key-dialog")'))
            page.keyboard.insert_text('Subject\n  - Child')
            key('Control+Enter')
            eventually(lambda:len(ids())==5)
            created=ids()
            saved(created)
            for undo in ('keyboard','toolbar'):
                if undo=='keyboard':
                    key('Control+z')
                    eventually(lambda:not ids())
                    key('Space')  # non-editing pan input must not revoke an inverse already witnessed
                else:
                    target.locator('[data-testid="button-undo"]').click()
                saved(set())
                native.select_native(target,[])
                key('Control+Shift+z')
                saved(created)
            edge = next(e for e in native.native_elements(target) if e['type']=='arrow')
            native.select_native(target,[edge['id']])
            key('Alt+Shift+i' if manifest['version']=='0.7.0' else 'Alt+Shift+j')
            eventually(lambda:target.evaluate('document.activeElement?.hasAttribute("data-exr-key-dialog")'))
            page.keyboard.insert_text('Middle')
            key('Enter')
            eventually(lambda:len(ids())==8)
            inserted=ids()
            saved(inserted)
            key('Control+z')
            eventually(lambda:ids()==created)
            key('Control+z')
            saved(set())
            key('Control+Shift+z')
            eventually(lambda:ids()==created)
            key('Control+Shift+z')
            saved(inserted)
            return inserted

        navigation_idle(ax)
        original = outline_history(page, 'Scratch')
        ax.click('Plan','tab')
        eventually(lambda:live_ids()==final)
        navigation_idle(ax)
        passed('Primary: keyboard and toolbar Undo of a standalone map save an empty board, then Redo and tab switching work')
        ax.click('Mirror','treeitem',contains=True,button='right')
        with page.expect_event('framenavigated',predicate=lambda f:f.url==reference+'editor-pane.html') as attached:
            ax.click('Open in other pane','menuitem')
        other=attached.value
        native.await_native(other)
        ax.find('Mirror','tab')
        navigation_idle(ax)
        mirror = outline_history(other, 'Mirror')
        assert original.isdisjoint(mirror) and live_ids()==final
        passed('Secondary: confirmed matching toolbar and keyboard history, including rapid step + map Undos, without touching the primary')
        # Select-all Delete is a different native edit, not a history replay.
        native.select_native(other, list(mirror))
        key('Delete')
        eventually(lambda:not native.native_elements(other))
        ax.find('Save status: Review replacement','button')
        assert {e['id'] for e in disk('Mirror.excalidraw')['elements']}==mirror
        passed('Deleting the whole map without Undo still requires review and leaves the original file untouched')

    except Exception:
        # Only synthetic state and control IDs enter the public receipt.
        report['focus']=[]
        for frame in page.frames:
            try:
                state=frame.evaluate("""()=>({focused:document.hasFocus(),hidden:document.hidden,
                  active:document.activeElement?.id||document.activeElement?.tagName,
                  canvas:!!document.activeElement?.matches('.excalidraw'),
                  screen:[screen.width,screen.height],window:[outerWidth,outerHeight],
                  viewport:[innerWidth,innerHeight,visualViewport.width,visualViewport.height],
                  pointer:window.qaPointer,returns:window.qaReturns,clicks:window.qaFocusClicks})""")
                state['frame']=urlsplit(frame.url).path
                report['focus'].append(state)
            except Exception:
                report['focus'].append({'detached':True})
        print('Page errors:',errors,'Unexpected requests:',outside,'Focus:',report['focus'],flush=True)
        print('Window:',report['window'],'Iframe:',report.get('iframeBox'),'Pointer:',report.get('controls',[])[-1:],flush=True)
        if mac_probe:
            try:
                if not page.is_closed():page.screenshot(path=str(out/'workflow-failure.png'),timeout=5500)
            except Exception as e:boot_report['screenshotFailure']=type(e).__name__
        else:page.screenshot(path=str(out/'workflow-failure.png'))
        raise


def main(scenario=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--zip', type=Path, required=True)
    parser.add_argument('--digest', required=True)
    parser.add_argument('--installed', action='store_true')
    parser.add_argument('--version', default='0.8.0' if scenario else '0.7.0')
    parser.add_argument('--record', action='store_true', help='Record page video in the evidence directory.')
    parser.add_argument('--headed', action='store_true', help='Use a visible browser window; requires a display (or xvfb-run).')
    parser.add_argument('--browser', required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    if not __debug__:
        raise RuntimeError('Assertions must be enabled')
    assert hashlib.sha256(args.zip.read_bytes()).hexdigest() == args.digest
    args.out.mkdir(parents=True, exist_ok=True)
    mode = 'installed extension, synthetic host and OPFS' if args.installed else 'offline component, synthetic host and Chrome transport'
    report = dict(mode=mode, headless=not args.headed, sha256=args.digest, passed=[])
    with tempfile.TemporaryDirectory(prefix='workflow-') as folder, sync_playwright() as pw:
        ext = Path(folder).resolve()/'extension'
        manifest = native.unpack(args.zip, ext, args.version)
        report['version'] = manifest['version']
        flags = ['--disable-dev-shm-usage','--force-renderer-accessibility','--site-per-process']
        opts = dict(headless=not args.headed,executable_path=args.browser,args=flags,viewport={'width':1630,'height':960},
                    screen={'width':1920,'height':1280})
        if args.installed:
            opts['ignore_default_args'] = ['--disable-extensions']
            flags.extend(['--disable-extensions-except='+str(ext),'--load-extension='+str(ext)])
        else:
            flags.append('--isolate-origins='+REFERENCE.rstrip('/'))
        if args.record:
            opts.update(record_video_dir=args.out/'video', record_video_size=opts['viewport'])
        profile = Path(folder)/'profile'
        ctx = pw.chromium.launch_persistent_context(profile, **opts)
        try:
            if args.installed:
                report['installIsolation'] = verify_launch_profile(ctx, profile, ext)
            report['browser'] = ctx.pages[0].evaluate('navigator.userAgent').split('Chrome/')[-1].split()[0]
            exercise(ctx,ext,manifest,report,args.out,args.installed,scenario)
            report['complete'] = True
        finally:
            ctx.close()
            (args.out/'workflow.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':
    main()
