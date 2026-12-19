"""Hermetic cross-origin UI test: real bundled Excalidraw + PDF.js, normal Chromium
pointer/keyboard events, production workspace UI and editor adapter. Workspace
files, extension-runtime authentication, and test-only page origins are fixtures;
this does NOT attest the unpacked extension, OS file picker, or a real disk write.
CLI: python tests/pdf-board-browser.py --browser /path/to/chromium
"""
import argparse,base64,json,mimetypes,pathlib,sys,tempfile,time,urllib.parse
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
DOCS={}
HTML='''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Disposable native component</title>
<link rel="stylesheet" href="/editor-vendor/pane.css">
<style>html,body,#root,#board{height:100%;width:100%;margin:0}#board{position:relative}</style></head>
<body><main id="root"><div id="board"></div></main>
<script>
window.qaFileLeaks=[];window.qaTopRelease=[];
window.addEventListener("pointerup",e=>{if(e.isTrusted&&e.target?.closest?.(".excalidraw canvas,.excalidraw__canvas-wrapper"))window.qaTopRelease.push([e.pointerId,e.button,e.buttons]);},true);
for(const target of [window,document])for(const capture of [true,false])
  for(const name of ["dragenter","dragover","drop"])target.addEventListener(name,e=>{
    const files=Array.from(e.dataTransfer?.files||[]);
    if(files.length)window.qaFileLeaks.push([name,files.map(f=>[f.name,f.size])]);
  },capture);
</script><script src="/editor-core.js"></script><script>window.EXCALIDRAW_ASSET_PATH=new URL("/editor-vendor/",location.href).href;</script>
<script type="module">import "/editor-vendor/pane.js";const c=new MessageChannel();window.postMessage({kind:"excalidraw-revamped:secondary-v1"},location.origin,[c.port2]);</script></body></html>'''
# A short blue cover, a red/green diagram and a purple end sheet.
# The viewer must scroll to the middle page and export only its pixels.
def fixture_pdf():
    streams=[b'0 0 1 rg 0 0 360 180 re f\n',b'1 0 0 rg 0 0 180 450 re f 0 1 0 rg 180 0 180 450 re f\n',
             b'1 0 1 rg 0 0 360 300 re f\n']
    objs=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R 5 0 R 7 0 R] /Count 3 >>']
    for height,stream in zip((180,450,300),streams):
        objs.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 {height}] /Resources << >> /Contents {len(objs)+2} 0 R >>'.encode())
        objs.append(b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'endstream')
    data=b'%PDF-1.4\n%Synthetic local QA\n';offsets=[0]
    for i,o in enumerate(objs,1):offsets.append(len(data));data+=f'{i} 0 obj\n'.encode()+o+b'\nendobj\n'
    start=len(data);data+=f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode()
    for o in offsets[1:]:data+=f'{o:010} 00000 n \n'.encode()
    return data+f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n'.encode()
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--browser',required=True);parser.add_argument('--baseline',type=pathlib.Path,default=ROOT)
    parser.add_argument('--extension',type=pathlib.Path,help='Test only the extracted package at this path');parser.add_argument('--pdf-drop-side',choices=['left','right']);parser.add_argument('--evidence',type=pathlib.Path);parser.add_argument('--site-isolation',action='store_true');args=parser.parse_args()
    overlay=ROOT/'extension';base=args.baseline.resolve()/'extension';reports=[]
    def source(name):
        for root in ((args.extension.resolve(),) if args.extension else (overlay,base)):
            f=(root/name).resolve()
            if f.is_relative_to(root.resolve()) and f.is_file():return f
        raise FileNotFoundError(name)
    pkt=base64.b64encode(fixture_pdf()).decode();errors=[]
    def observe(name,*facts):
        reports.append({'check':name,'evidence':facts});print('PASS',name,*facts,flush=True)
    with sync_playwright() as pw:
        separation=['--site-per-process','--isolate-origins=https://reference.test'] if args.site_isolation else []
        browser=pw.chromium.launch(executable_path=args.browser,headless=True,args=['--disable-dev-shm-usage',*separation])
        ctx=browser.new_context(viewport={'width':1440,'height':880},device_scale_factor=1)
        unexpected=[]
        def serve(rt):
            u=urllib.parse.urlsplit(rt.request.url)
            if u.hostname not in ('excalidraw.com','reference.test'):unexpected.append(u.hostname);return rt.abort()
            if u.hostname=='excalidraw.com' and u.path=='/':return rt.fulfill(content_type='text/html',body=HTML)
            try: f=source(urllib.parse.unquote(u.path).lstrip('/'))
            except FileNotFoundError:return rt.abort()
            typ=mimetypes.guess_type(str(f))[0] or 'application/octet-stream'
            rt.fulfill(content_type='text/javascript' if f.suffix in ('.js','.mjs') else typ,body=f.read_bytes())
        ctx.route('**/*',serve)
        ctx.add_init_script("""if(location.hostname==="reference.test"){
          const list=()=>({tasks:[],addListener(f){this.tasks.push(f)},emit(x){for(const f of this.tasks)f(x)}});
          globalThis.qaOnlyChildren=[];
          globalThis.chrome??={};chrome.runtime={id:"fixture",getURL:p=>"https://reference.test/"+p,
            sendMessage:async m=>({ok:(m.op==="claim"&&/^[a-f0-9]{64}$/.test(m.token))||m.op==="revoke"}),
            connect:({name})=>{
              if(name!=="revamped-file-transfer-v1")throw Error("unexpected mode");
              const onMessage=list(),onDisconnect=list(); let record=null;return {onMessage,onDisconnect,
                disconnect(){},postMessage(m){
                  let reply;
                  if(m.t==="begin"&&m.mode==="import"&&m.ticket==="c".repeat(64)){
                    record={name:m.name,size:m.size,content:""};reply={t:"ready"};
                  }else if(record&&m.t==="chunk"){
                    record.content+=atob(m.data);reply={t:"ack",offset:record.content.length};
                  }else if(record&&m.t==="finish"&&record.size===record.content.length){
                    qaOnlyChildren.push(record);reply={t:"done",entry:{kind:"file"}};
                  }else throw Error("invalid isolated mock transfer");
                  queueMicrotask(()=>onMessage.emit(reply));
                }};
            }};
        }""")
        pg=ctx.new_page();pg.set_default_timeout(7500);pg.on('pageerror',lambda e:errors.append(str(e)));cdp=ctx.new_cdp_session(pg);cdp.send('Runtime.enable')
        def setup(saved_sources=None):
            pg.goto('https://excalidraw.com/',wait_until='domcontentloaded')
            pg.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=30000)
            # Production host adapter in MAIN: borrowed bundled native editor uses
            # same public Excalidraw API context as the production website.
            pg.evaluate(source('editor-core.js').read_text());pg.evaluate(source('editor-main.js').read_text())
            frameid=cdp.send('Page.getFrameTree')['frameTree']['frame']['id']
            cid=cdp.send('Page.createIsolatedWorld',{'frameId':frameid,'worldName':'pdf-workspace-qa'})['executionContextId']
            def ev(code):
                rr=cdp.send('Runtime.evaluate',{'contextId':cid,'expression':code,'awaitPromise':True,'returnByValue':True})
                if rr.get('exceptionDetails'):raise RuntimeError(rr['exceptionDetails'].get('exception',{}).get('description',rr['exceptionDetails'].get('text')))
                return rr['result'].get('value')
            ev(source("workspace-core.js").read_text())
            ev("globalThis.qaSources=new Map("+json.dumps(saved_sources or [])+");")
            ev('''(function(){
               const orig=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const x=orig.call(this,o);if(this.id==="exr-shell")globalThis.qaShadow=x;return x};
               globalThis.chrome??={};chrome.runtime={getURL:p=>"https://reference.test/"+p,sendMessage:async m=>{
                 if(m.op==="mint"||m.op==="hello")return{ok:true,token:"b".repeat(64)};
                 if(m.op==="batch"){globalThis.qaDropScope={id:m.id,dir:m.dir,count:m.count};return{ok:true,token:"c".repeat(64)};}
                 return {};
               }};
               const settings=()=>JSON.parse(sessionStorage.getItem("qa:settings")||"{}");
               chrome.storage={local:{get:async()=>settings(),set:async v=>sessionStorage.setItem("qa:settings",JSON.stringify({...settings(),...v}))},onChanged:{addListener(){}}};
               const qb="sample.excalidraw", qr="refs/diagram.pdf", dir={name:"refs",path:"refs",kind:"directory",fileType:"folder"};
               const board={name:qb,path:qb,kind:"file",fileType:"board"},ref={name:"diagram.pdf",path:qr,kind:"file",fileType:"pdf"},
                 other={name:"readme.txt",path:"refs/readme.txt",kind:"file",fileType:"other"};
               const empty=()=>({type:"excalidraw",version:2,source:"https://excalidraw.com",elements:[],appState:{viewBackgroundColor:"#ffffff"},files:{}});
               const get=k=>JSON.parse(sessionStorage.getItem("qa:"+k)||"null"),set=(k,v)=>sessionStorage.setItem("qa:"+k,JSON.stringify(v));
               const file=()=>get("drawing")||{scene:empty(),revision:"1"};
               const ws={activeId:"qa",activeName:"Disposable",workspaces:async()=>[],permission:async()=>"granted",
                 listEntries:async d=>d==="refs"?[ref,other]:[dir,board],list:async d=>d?[]:[dir,board],
                 entryInfo:async p=>[board,ref,dir,other].find(x=>x.path===p),
                 getMeta:async(k,d)=>get(k)||d,setMeta:async(k,v)=>set(k,v),read:async p=>{if(p!==qb)throw Error("A non-board was read as a scene");return file();},
                 readPdf:async p=>{if(p!==qr)throw Error("Wrong PDF");qaReads.push(p);
                   if(globalThis.qaMissing)throw Object.assign(Error("Absent"),{code:"NOT_FOUND"});
                   const b=Uint8Array.from(atob(PDF),c=>c.charCodeAt(0));if(globalThis.qaSwap)b[b.length-1]^=1;return b;},
                 save:async(p,sc,rev)=>{if(p!==qb||rev!==file().revision)throw Error("Wrong target or conflict");const next=String(+rev+1);set("drawing",{scene:sc,revision:next});return{revision:next}},
                 getDraft:async()=>null,changed:async()=>false
               }; globalThis.RevWorkspace={open:async()=>ws};globalThis.qaDisk=()=>file();globalThis.qaReads=[];
               // The real manager and its input validation run in the isolated
               // shell. Only the IDB adapter is replaced with a private Map.
               const db={get:async(t,k)=>qaSources.get(JSON.stringify(k)),
                 put:async(t,k,v)=>qaSources.set(JSON.stringify(k),structuredClone(v))};
               const links=new RevWorkspaceCore.Manager(db,{id:ws.activeId,handle:{queryPermission:async()=>"granted"}});
               ws.getCropSource=links.getCropSource.bind(links);ws.setCropSource=links.setCropSource.bind(links);
            })()'''.replace('atob(PDF)','atob('+json.dumps(pkt)+')'))
            for src in ['editor.js','keyboard.js','ui-theme.js','settings-studio.js','editor-crop.js','pdf-pane-client.js','workspace-drop-client.js','app.js']:ev(source(src).read_text())
            pg.add_style_tag(content=source('styles.css').read_text())
            stop=time.time()+12
            while time.time()<stop:
                if ev("!!globalThis.qaShadow?.querySelector('.treeitem, .item')"):break
                pg.wait_for_timeout(70)
            return ev
        ev=setup()
        def until(fn,secs=12):
            t=time.time()+secs;last=None
            while time.time()<t:
                try:
                    last=fn()
                    if last:return last
                except Exception as ex:last=str(ex)
                pg.wait_for_timeout(75)
            raise AssertionError('Timed out: '+str(last)+' errors:'+str(errors))
        def row(name,action='dblclick'):
            pos=until(lambda:ev('''(()=>{const x=[...qaShadow.querySelectorAll('.item')].find(r=>r.querySelector('.name')?.textContent===NAME);if(!x)return false;const b=x.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()'''.replace('NAME',json.dumps(name))))
            if action=='dblclick':pg.mouse.dblclick(*pos)
            else:pg.mouse.click(*pos,button=action)
        def click_menu(label):
            pos=until(lambda:ev('''(()=>{const x=[...qaShadow.querySelectorAll('[role=menuitem]')].find(b=>b.textContent===NAME);if(!x)return false;const b=x.getBoundingClientRect();return[b.x+b.width/2,b.y+b.height/2]})()'''.replace('NAME',json.dumps(label))))
            pg.mouse.click(*pos)
        def ff():
            return next((f for f in pg.frames if f.url.startswith('https://reference.test/pdf-pane.html')),None)
        def paint(f):
            return f and f.locator('#surface').is_visible() and f.locator('#select').is_enabled()
        def native():return ev('RevEditor.getScene("primary")')
        def disk():return ev('qaDisk().scene')
        def crop_images(sc):return [x for x in sc['elements'] if x['type']=='image' and not x.get('isDeleted')]
        # First document may be a reference; it doesn't replace or auto-save a board.
        row('refs')
        if args.pdf_drop_side:
            # The local pointer gesture is the only source of the relative path.
            # Neither the cross-origin PDF nor a host-supplied payload chooses a file.
            start=until(lambda:ev('''(()=>{const row=[...qaShadow.querySelectorAll(".item")].find(e=>e.querySelector(".name")?.textContent==="diagram.pdf");if(!row)return false;const r=row.getBoundingClientRect();return[r.x+r.width*.5,r.y+r.height*.5];})()'''))
            dest=460 if args.pdf_drop_side=='left' else 1200
            pg.mouse.move(*start);pg.mouse.down();pg.mouse.move(start[0]+10,start[1]+1,steps=3)
            pg.mouse.move(dest,310,steps=22);pg.mouse.move(dest+1,311);pg.mouse.up()
        else:row('diagram.pdf')
        f=until(ff);until(lambda:paint(f),30)
        if args.pdf_drop_side:
            side=ev('''(()=>{const p=qaShadow.querySelector(".split").getBoundingClientRect(),b=document.querySelector("#root").getBoundingClientRect();return p.right<=b.left+1?"left":b.right<=p.left+1?"right":"overlapping";})()''')
            assert side==args.pdf_drop_side,side
            observe('trusted PDF file drag preserves physical '+side+' pane')
        if args.site_isolation:
            gpu=browser.new_browser_cdp_session()
            assert any(x['type']=='iframe' and x['url'].endswith('/pdf-pane.html') for x in gpu.send('Target.getTargets')['targetInfos'])
            observe('Chrome reports a genuine out-of-process PDF iframe')
        f.evaluate("""()=>{window.qaFrameRelease=[];window.addEventListener('pointerup',e=>{if(e.isTrusted)window.qaFrameRelease.push([e.pointerId,e.button,e.buttons]);},true)}""")
        assert not native()['elements'] and not disk()['elements']
        assert pg.evaluate('document.querySelector("#exr-shell").shadowRoot===null')
        assert pg.evaluate('!document.documentElement.outerHTML.includes("diagram.pdf")')
        observe('open PDF first in closed split without querying or replacing a board')
        row('sample');until(lambda:ev('!!qaShadow.querySelector(".tab[aria-current=true]")'))
        if f.locator('#strip').count():  # Older packages only supported page buttons.
            f.locator('[data-page="2"] canvas').wait_for()
            cover=f.locator('#surface').bounding_box();diagram=f.locator('[data-page="2"]').bounding_box()
            assert 10<diagram['y']-cover['y']-cover['height']<14
            if args.evidence:
                args.evidence.mkdir(parents=True,exist_ok=True);pg.screenshot(path=str(args.evidence/'continuous-pages.png'))
            pg.mouse.move(cover['x']+cover['width']/2,cover['y']+cover['height']/2)
            pg.mouse.wheel(0,round(diagram['y']-cover['y']))
        else:f.locator('#next').click()
        until(lambda:f.locator('#page').input_value()=='2' and f.locator('#pageBitmap').get_attribute('aria-label')=='Page 2 of 3')
        observe('middle page active before selection')
        f.locator('#select').click();f.locator('#cropBody').press('Enter')
        until(lambda:len(crop_images(disk()))==1)
        image=crop_images(disk())[0];fid=image['fileId'];png=disk()['files'][fid]['dataURL']
        assert png.startswith('data:image/png;base64,') and image['width']>100 and image['height']>100
        observe('keyboard selection embeds individual PNG into chosen board',round(image['width']),round(image['height']))
        # Starting with the editor focused is the critical race: the PDF can
        # notify the host before Chromium transfers focus into its process.
        # Require a *new* focus event, not the original still-active editor.
        editor='document.hasFocus()&&document.activeElement?.matches(".excalidraw")'
        pg.wait_for_function(editor,timeout=5000)
        pg.evaluate('''()=>{window.qaReturns=0;
          document.addEventListener("focusin",e=>{if(e.isTrusted&&e.target.matches(".excalidraw"))qaReturns++;});
        }''')
        def pdf_position():
            return f.evaluate('''()=>{const s=document.getElementById("scroller");
              return [document.getElementById("page").value,s.scrollLeft,s.scrollTop,
                      document.getElementById("selection").getAttribute("style")];}''')
        position=pdf_position()
        def back_to_board(action):
            n=pg.evaluate('qaReturns')
            action()
            pg.wait_for_function('n=>qaReturns>n&&'+editor,arg=n,timeout=5000)
            f.wait_for_function('!document.hasFocus()',timeout=5000)
            assert pg.evaluate('qaReturns')==n+1
        for _ in range(12):back_to_board(f.locator('#focusBoard').click)
        observe('twelve direct Canvas clicks each return focus to the native editor')
        # A newer field focus during dispatch must supersede a queued handoff.
        f.evaluate('''()=>document.getElementById("focusBoard").addEventListener("click",
          ()=>document.getElementById("page").focus(),{once:true})''')
        f.locator('#focusBoard').click()
        f.locator('#page:focus').wait_for()
        pg.keyboard.press('Tab');f.locator('#next:focus').wait_for()
        pg.keyboard.press('Shift+Tab');f.locator('#page:focus').wait_for()
        assert pg.evaluate('qaReturns')==12
        back_to_board(lambda:pg.keyboard.press('Alt+Shift+p'))
        pg.keyboard.press('Alt+Shift+p');f.wait_for_function('document.hasFocus()',timeout=5000)
        back_to_board(lambda:pg.keyboard.press('Alt+Shift+p'))
        # Walk backward from the adjacent help control to the Canvas button.
        f.locator('summary').click();f.locator('summary').click()
        pg.keyboard.press('Shift+Tab');f.locator('#focusBoard:focus').wait_for()
        back_to_board(lambda:pg.keyboard.press('Enter'))
        assert pdf_position()==position and len(crop_images(native()))==1
        observe('later field focus and Tab win; pane shortcut and keyboard Canvas preserve page, scroll and crop')
        # The viewer must turn slides without moving focus or mutating the board.
        ids=ev('RevEditor.getView("primary").then(v=>v.selectedElementIds)')
        assert ids and ids.get(image['id'])
        def turn(chord,n):
            pg.keyboard.press(chord)
            f.locator('#surface[data-page="'+str(n)+'"] #pageBitmap').wait_for(timeout=5000)
            assert pg.evaluate(editor) and not f.evaluate('document.hasFocus()')
            assert ev('RevEditor.getView("primary").then(v=>v.selectedElementIds)')==ids
        turn('Alt+PageDown',3);turn('Alt+PageUp',2)
        assert pdf_position()[0]==position[0] and pdf_position()[3]==position[3]
        observe('next and previous PDF pages preserve native selection, board focus and the crop')
        def shell_click(label):
            point=until(lambda:ev('''(()=>{const b=[...qaShadow.querySelectorAll('button')].find(e=>e.getAttribute('aria-label')===LABEL);
              if(!b)return null;b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();
              return r.width&&r.height?[r.left+r.width/2,r.top+r.height/2]:null})()'''.replace('LABEL',json.dumps(label))))
            pg.mouse.click(*point)
        shell_click('Keyboard shortcuts')
        pg.keyboard.press('Alt+PageDown')
        assert f.locator('#page').input_value()=='2'
        for name,chord in [('Next PDF page','Alt+Shift+9'),('Previous PDF page','Alt+Shift+0')]:
            shell_click('Remap '+name);pg.keyboard.press(chord)
        pg.keyboard.press('Escape')
        # The Studio is now a single dormant surface, not a discarded DOM
        # subtree. Check actual inertness, visible pixels and restored control;
        # a visible, focus-stealing dialog must still fail this workflow.
        until(lambda:ev('''(()=>{const dialogs=[...qaShadow.querySelectorAll('[role=dialog]')];
          return dialogs.every(d=>d.closest('.cover[hidden][inert]')&&!d.getClientRects().length)
            &&!document.querySelector('body > #root')?.inert
            &&qaShadow.activeElement?.getAttribute('aria-label')==='Keyboard shortcuts';})()'''))
        # Escape restores the toolbar. Return by keyboard without racing the
        # cross-process hit-test update as the dialog uncovers the PDF.
        pg.keyboard.press('Alt+Shift+p')
        f.wait_for_function('document.hasFocus()',timeout=5000)
        back_to_board(lambda:pg.keyboard.press('Alt+Shift+p'))
        turn('Alt+Shift+9',3);turn('Alt+Shift+0',2)
        observe('shortcut dialog owns its keys and new bindings work without leaving the board')
        # Native Undo must work immediately, without a test-only refocus.
        pg.keyboard.press('Control+z');until(lambda:not crop_images(native()))
        until(lambda:not crop_images(disk()))
        pg.keyboard.press('Control+Shift+z');until(lambda:len(crop_images(native()))==1);until(lambda:len(crop_images(disk()))==1)
        observe('real native image undo and redo in one step')
        # Physically adjust bottom-right corner then drag inside the crop across
        # frame boundary. Playwright mouse.move drives native Chrome drag events.
        box=f.locator('#surface').bounding_box(); assert box
        corner=f.locator('.corner.se').bounding_box(); cx=corner['x']+corner['width']/2;cy=corner['y']+corner['height']/2
        pg.mouse.move(cx,cy);pg.mouse.down();pg.mouse.move(cx-29,cy-18,steps=7);pg.mouse.up()
        ev('RevEditor.command("primary",{type:"viewport",zoom:1.3,scrollX:24,scrollY:-31})')
        pg.wait_for_timeout(170);vp=ev('RevEditor.getView("primary")')
        # Ensure the exact target point hits a native drawing canvas rather than chrome.
        area=pg.locator('.excalidraw canvas').last.bounding_box()
        dx=area['x']+area['width']*.65;dy=area['y']+area['height']*.68
        assert pg.evaluate('([x,y])=>!!document.elementFromPoint(x,y)?.closest(".excalidraw canvas,.excalidraw__canvas-wrapper")',[dx,dy]),'did not hit drawing'
        srcbox=f.locator('#cropBody').bounding_box(); sx=srcbox['x']+srcbox['width']*.27;sy=srcbox['y']+srcbox['height']*.36
        frame_releases_before=f.evaluate('qaFrameRelease.length');top_releases_before=pg.evaluate('qaTopRelease.length')
        pg.mouse.move(sx,sy);pg.mouse.down();pg.mouse.move(sx-12,sy+2,steps=6);pg.wait_for_timeout(140);pg.mouse.move(dx,dy,steps=28);pg.mouse.move(dx+1,dy,steps=2);pg.wait_for_timeout(140);pg.mouse.up()
        until(lambda:len(crop_images(disk()))==2)
        after=crop_images(disk())[-1];assert after['fileId']!=fid
        assert abs(after['width']-image['width'])>=3,'Resize did not change crop image size'
        from PIL import Image
        from io import BytesIO
        for uri in [png,disk()['files'][after['fileId']]['dataURL']]:
            crop=Image.open(BytesIO(base64.b64decode(uri.split(',')[1]))).convert('RGB')
            assert crop.getpixel((4,4))==(255,0,0) and crop.getpixel((crop.width-5,crop.height-5))==(0,255,0)
        observe('keyboard and pointer crops include only the middle-page diagram')
        px=(dx+1-vp['offsetLeft'])/vp['zoom']-vp['scrollX'];py=(dy-vp['offsetTop'])/vp['zoom']-vp['scrollY']
        assert abs(after['x']+.27*after['width']-px)<7 and abs(after['y']+.36*after['height']-py)<7, (after['x'],px,after['y'],py)
        top_delta=pg.evaluate('qaTopRelease.length')-top_releases_before;frame_delta=f.evaluate('qaFrameRelease.length')-frame_releases_before
        if args.site_isolation:assert top_delta==1 and frame_delta==0,(top_delta,frame_delta)
        observe('native cross-frame drag produces exactly one resized PNG at the grabbed location under zoom and pan',after['width'],after['height'],{'topNativeReleases':top_delta,'frameNativeReleases':frame_delta})
        def drag_again(cancel=None, outside=False):
            b=f.locator('#cropBody').bounding_box();x=b['x']+b['width']*.40;y=b['y']+b['height']*.37
            pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x-16,y+2,steps=5)
            until(lambda:'Escape cancels' in f.locator('#status').inner_text())
            if cancel:pg.keyboard.press(cancel)
            rx,ry=(35,52) if outside else (dx,dy)
            pg.mouse.move(rx,ry,steps=19);pg.mouse.move(rx+1,ry,steps=2);pg.mouse.up()
            pg.wait_for_timeout(180)
            assert 'Escape cancels' not in f.locator('#status').inner_text()
            assert len(crop_images(native()))==2 and len(crop_images(disk()))==2
        drag_again(outside=True)
        pg.mouse.click(dx,dy);assert len(crop_images(native()))==2
        observe('noncanvas release discards the grant, and a subsequent native click cannot insert a stale crop')
        drag_again(cancel='Escape')
        observe('Escape clears the gesture and preserves the crop without rasterizing or inserting')

        # Stand-in file store retained by the test across reload, but PDF is
        # deliberately not restored/read without an explicit user action.
        if args.evidence:args.evidence.mkdir(parents=True,exist_ok=True);pg.screenshot(path=str(args.evidence/'split-and-two-images.png'))
        saved_sources=ev("[...qaSources]")
        assert len(saved_sources)==2 and all(v["pdf"]=="refs/diagram.pdf" and v["page"]==2 for _,v in saved_sources)
        ev=setup(saved_sources);until(lambda:len(crop_images(native()))==2)
        assert native()['files'][fid]['dataURL']==png and ff() is None
        assert ev('RevKeyboard.commands().filter(c=>c.id==="app.pdfNext"||c.id==="app.pdfPrevious").map(c=>c.binding)')==['Alt+Shift+9','Alt+Shift+0']
        pg.evaluate('''()=>{window.qaUnhandled=0;window.addEventListener('keydown',e=>{
          if(e.isTrusted&&!e.defaultPrevented&&e.altKey&&e.shiftKey&&e.code==='Digit9')qaUnhandled++;
        },true)}''')
        art=pg.locator('.excalidraw canvas').last.bounding_box()
        pg.mouse.click(art['x']+art['width']*.58,art['y']+art['height']*.41)
        pg.wait_for_function(editor,timeout=5000)
        pg.keyboard.press('Alt+Shift+9')
        assert pg.evaluate('qaUnhandled')==1
        observe('remaps persist on reopen but the chord remains unclaimed without a PDF')
        observe('saved scene reload restores image bytes and IDs without opening old PDF')
        assert ev('qaReads')==[]
        def select_image(img):
            # Use the actual editor's selection API to target a specific
            # overlapping image. Start every source jump with trusted input.
            ev('RevEditor.command("primary",{type:"select",ids:['+json.dumps(img['id'])+']})')
            until(lambda:ev('!!qaShadow.querySelector(\'.bar button[aria-label="Jump to PDF source"]:not([hidden])\')'))
        def source_button():
            pos=until(lambda:ev('''(()=>{const el=qaShadow.querySelector('.bar button[aria-label="Jump to PDF source"]:not([hidden])');if(!el)return;
              const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()'''))
            pg.mouse.click(*pos)
        def region(f):
            return f.locator('#selection').evaluate('''el=>{const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();
              return [(r.x-p.x)/p.width,(r.y-p.y)/p.height,(r.right-p.x)/p.width,(r.bottom-p.y)/p.height]}''')
        def compare_region(f,target):
            until(lambda:f.locator('#page').input_value()==str(target['page']) and
                  f.locator('#selection').is_visible() and f.locator('#status').inner_text().startswith('Source on page '+str(target['page'])+'.'))
            actual=region(f)
            assert all(abs(a-target['box'][k])<.002 for a,k in zip(actual,['x0','y0','x1','y1'])),(actual,target)
        select_image(after)
        ev('qaShadow.querySelector(\'.bar button[aria-label="Jump to PDF source"]\').click()')
        pg.wait_for_timeout(150);assert ev('qaReads')==[] and ff() is None
        source_button();f=until(ff);compare_region(f,saved_sources[1][1])
        assert ev('qaReads')==['refs/diagram.pdf']
        observe('trusted source button restores the resized crop after reload; synthetic click and selection read no PDF')
        f.locator('#next').click();until(lambda:f.locator('#page').input_value()=='3' and paint(f))
        f.locator('#plus').click();until(lambda:paint(f))
        f.locator('#rotate').click();until(lambda:paint(f))
        f.locator('#select').click();f.locator('.corner.se').press('Shift+ArrowLeft')
        f.locator('#insert').click();until(lambda:len(crop_images(disk()))==3 and ev("qaSources.size")==3)
        third=crop_images(disk())[2];saved_sources=ev("[...qaSources]");third_src=saved_sources[2][1]
        assert third_src['page']==3 and third_src['rotation']==1 and third_src['zoom']>0,third_src
        f.locator('#close').click();until(lambda:ff() is None)
        select_image(third);ev('RevEditor.focus("primary")');pg.keyboard.press('Control+k')
        until(lambda:ev('!!qaShadow.querySelector("input[type=search]:focus")'))
        pg.keyboard.insert_text('Jump to PDF source');pg.keyboard.press('Enter')
        f=until(ff);compare_region(f,third_src)
        assert f.locator('#fit').inner_text()==str(round(third_src['zoom']*100))+'%'
        rect=f.locator('#surface').bounding_box();assert abs(rect['width']/rect['height']-300/360)<.001
        if args.evidence:pg.screenshot(path=str(args.evidence/'source-highlight.png'))
        select_image(image);source_button();compare_region(f,saved_sources[0][1])
        assert f.locator('#fit').inner_text()=='Fit width'
        observe('keyboard jump restores zoom and rotation on another page; in-place jump restores fit and the first region')
        f.locator('#close').click();until(lambda:ff() is None)
        ev("globalThis.qaSwap=true");source_button()
        until(lambda:ev('qaShadow.querySelector(".toast").textContent.includes("PDF has changed")'));assert ff() is None
        ev("globalThis.qaSwap=false;globalThis.qaMissing=true");source_button()
        until(lambda:ev('qaShadow.querySelector(".toast").textContent.includes("moved, removed or replaced")'));assert ff() is None
        ev("globalThis.qaMissing=false")
        serialized=json.dumps(disk());assert not any(x in serialized for x in ('diagram.pdf','refs/','pdfHash','imageHash','crop-source-v1'))
        assert all('customData' not in x and x.get('link') is None for x in crop_images(disk()))
        assert not pg.evaluate('document.documentElement.outerHTML.includes("diagram.pdf")')
        assert len(crop_images(native()))==3
        observe('same-size PDF replacement and deletion fail closed; the board exposes no file path or source metadata')
        if args.pdf_drop_side:
            observe('reloaded board kept crops; reference was not reopened automatically')
            assert not unexpected,unexpected
            if args.evidence:(args.evidence/'split-pdf-checks.json').write_text(json.dumps(reports,indent=2))
            browser.close();return
        # Distinct, unopenable files must not be treated as boards or templates.
        row('readme.txt',action='right');assert ev('!Array.from(qaShadow.querySelectorAll("[role=menuitem]")).some(e=>e.textContent.includes("Open whiteboard"))')
        # Ordinary attachment names can be changed. Board-only actions must
        # still be unavailable for an attachment, even with write permission.
        assert ev("""(()=>{const items=[...qaShadow.querySelectorAll('[role=menuitem]')];
          return !items.some(e=>e.textContent==='Use as template'||e.textContent==='Open in other pane')&&
            ['Duplicate','Move to…','Move to trash'].every(name=>items.find(e=>e.textContent===name)?.disabled);
        })()""")
        pg.keyboard.press('Escape')
        # Exact-origin private zone. Capture and bubble canaries were installed
        # before any Revamped listener in the hostile-host analogue above.
        row("refs",action="left")
        private=until(lambda:next((f for f in pg.frames if f.url.startswith('https://reference.test/workspace-drop.html')),None))
        until(lambda:private.locator("#drop-zone").get_attribute("aria-disabled")=="false" and private.locator("#drop-destination").inner_text()=="Into /refs")
        assert pg.evaluate("typeof RevWorkspaceDrop==='undefined' && typeof RevWorkspaceDropFiles==='undefined'")
        with tempfile.TemporaryDirectory(prefix="rev-desktop-import-") as td:
            test_marker="PRIVATE BINARY FILE BYTES"
            external=pathlib.Path(td)/"unique-desktop-source.txt";external.write_text(test_marker)
            q=private.locator("#drop-zone").bounding_box();x=q["x"]+q["width"]/2;y=q["y"]+q["height"]/2
            data={"items":[],"files":[str(external)],"dragOperationsMask":1}
            for typ in ("dragEnter","dragOver","drop"):cdp.send("Input.dispatchDragEvent",{"type":typ,"x":x,"y":y,"data":data})
            until(lambda:private.locator("#drop-status").inner_text()=="1 copied")
            assert private.evaluate("qaOnlyChildren")[0]["content"]==test_marker
            assert ev("globalThis.qaDropScope")=={"id":"qa","dir":"refs","count":1}
            assert pg.evaluate("qaFileLeaks")==[],pg.evaluate("qaFileLeaks")
            assert not pg.evaluate("document.documentElement.outerHTML.includes('unique-desktop-source')") and ff() is None
        observe("native desktop drop files stay in private iframe; early and late host event listeners see no File, name or bytes")
        row('diagram.pdf');f=until(ff);until(lambda:paint(f));f.locator('#close').click()
        until(lambda:ff() is None);observe('closing the reference leaves board intact; ordinary files cannot invoke board mutations')
        assert len(crop_images(native()))==3
        pg.evaluate('location.hash="qa-local-guard"');pg.wait_for_timeout(120)
        assert ev('!RevEditor.allowed()');until(lambda:private.is_detached());observe('shared URL locks editor, private file drop and viewer')
        if args.evidence:(args.evidence/'component-results.json').write_text(json.dumps({'mode':__doc__.split('CLI')[0].strip(),'site_isolation':args.site_isolation,'checks':reports,'unexpected_remote_requests_blocked':sorted(set(str(x) for x in unexpected))},indent=2))
        browser.close()
if __name__=='__main__':main()
