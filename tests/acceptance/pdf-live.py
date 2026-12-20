#!/usr/bin/env python3
"""Release gate: native Chromium, actual current excalidraw.com and a user-selected synthetic directory.

CLI: pdf-live.py --track capture|files|upgrade --zip CANDIDATE --version VERSION --evidence OUT
Upgrade additionally requires --old-zip C7 --old-sha256 <pinned internal v0.2.0 C7 ZIP>.
Only use the dedicated hosted, headed, disposable VM. No permissions are pre-granted.
"""
import argparse, base64, hashlib, importlib.util, json, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from live import Ax, Report, URL, blank, eventually, rectangle, root_bridge_audit, x_active
from tracks import PDF_BASELINE_SHA256
import pdf_fixture as F

HERE=Path(__file__).resolve().parent
sp=importlib.util.spec_from_file_location('installed_fit_helpers',HERE/'fit-upgrade.py')
base=importlib.util.module_from_spec(sp);sp.loader.exec_module(base)
CONTRACT=json.loads((HERE/'pdf-contract.json').read_text())
OLD='0.2.0'; CHART='Review grid.pdf'
digest=lambda data:hashlib.sha256(data).hexdigest()

def board():
    scene=blank();seed=rectangle(1);seed.update(id='legacy-blue-rectangle',x=25,y=22,width=84,height=59,backgroundColor='#a5d8ff');scene['elements']=[seed];return scene

def read(path):return json.loads(path.read_text())
def active(scene):return [e for e in scene['elements'] if not e.get('isDeleted')]
def images(scene):return [e for e in active(scene) if e.get('type')=='image']
def view(pg):
    return pg.evaluate('()=>{const s='+base.NATIVE+'.getAppState();return {z:s.zoom.value,x:s.scrollX,y:s.scrollY,left:s.offsetLeft,top:s.offsetTop,width:s.width,height:s.height,dpr:devicePixelRatio}}')
def host_scene(pg):return pg.evaluate('()=>{const a='+base.NATIVE+';return {elements:a.getSceneElements().filter(e=>!e.isDeleted),files:a.getFiles()}}')
def row(pg,ax,name):
    ax.click(name,'treeitem',12,True);pg.keyboard.press('Enter')
def folder_row(pg,ax,name):
    n=ax.find(name,'treeitem',12)
    if not any(p['name']=='expanded' and p['value']['value'] for p in n.get('properties',[])):row(pg,ax,name)
def folder_refresh(ax):
    ax.click('Workspace folders','button');ax.click('Refresh files',['menuitem','button'])
def source_frame(pg,extid):
    return next((f for f in pg.frames if urlsplit(f.url).scheme=='chrome-extension' and urlsplit(f.url).hostname==extid and urlsplit(f.url).path=='/pdf-pane.html'),None)
def info_area(f):return f.locator('#surface').bounding_box()
def selection(f):
    b=f.locator('#selection').bounding_box();a=info_area(f)
    assert b and a and b['width']>=5 and b['height']>=5
    return [(b['x']-a['x'])/a['width'],(b['y']-a['y'])/a['height'],b['width']/a['width'],b['height']/a['height']]
def near(a,b,t=.009):return len(a)==len(b) and all(abs(i-j)<=t for i,j in zip(a,b))
def rectpoint(area,x,y):return (area['x']+x*area['width'],area['y']+y*area['height'])
def drag_from_hover(pg,end):
    pg.mouse.down()
    try:pg.mouse.move(*end,steps=16)
    finally:pg.mouse.up()
def mousepull(pg,start,end):
    pg.mouse.move(*start)
    drag_from_hover(pg,end)

MARK_INPUT = """()=>{const q=window.qaGestureProof={down:0,up:0,drag:0,hover:null,hoverSequence:0};
  for(const [k,v] of [['pointerdown','down'],['pointerup','up'],['dragstart','drag']])document.addEventListener(k,e=>{
    if(e.isTrusted){q[v]++;q['last'+v]={target:e.target.tagName,page:e.target.closest('.pdfPage')?.dataset.page||null,buttons:e.buttons}}
  },{capture:true,passive:true});
  document.addEventListener('pointermove',e=>{
    if(!e.isTrusted||e.buttons||e.pointerType!=='mouse'||!e.isPrimary)return;
    const r=document.getElementById('surface')?.getBoundingClientRect();
    q.hover={seq:++q.hoverSequence,x:r?(e.clientX-r.left)/r.width:null,y:r?(e.clientY-r.top)/r.height:null,
      onSurface:!!e.target.closest('#surface'),page:e.target.closest('.pdfPage')?.dataset.page||null};
  },{capture:true,passive:true});
}"""

def pdf_owned_hit(frame,owner,area,normal):
    screen=rectpoint(area,*normal)
    parent=owner.evaluate("""(frame,[x,y])=>{
      const r=frame.getBoundingClientRect(),v=window.visualViewport,
        rooted=frame.getRootNode().elementFromPoint?.(x,y),top=document.elementFromPoint(x,y);
      return {owns:rooted===frame,topId:top?.id??null,target:rooted?.tagName??null,
        local:[x-r.left-frame.clientLeft,y-r.top-frame.clientTop],
        inView:x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&(!v||x>=v.offsetLeft&&y>=v.offsetTop&&
          x<v.offsetLeft+v.width&&y<v.offsetTop+v.height),
        viewport:[innerWidth,innerHeight,outerWidth,outerHeight,screen.width,screen.height],dpr:devicePixelRatio};
    }""",list(screen))
    child=frame.evaluate("""p=>{
      const s=document.querySelector('#surface.pdfPage[data-page="1"]:not([aria-busy])'),e=document.elementFromPoint(...p);
      return {owns:!!s&&e===s,tag:e?.tagName??null,id:e?.id??null,
        page:e?.closest('.pdfPage')?.dataset.page??null,frameFocused:document.hasFocus()};
    }""",parent['local'])
    return {'pt':screen,'parent':parent,'child':child}

def first_pdf_hover(pg,frame,start,receipt,timeout=7):
    # Do not press, dispatch a DOM event, or bypass an overlay. Have
    # Playwright resolve an actionable point in the exact Page 1 surface;
    # prove compositor delivery with a fresh trusted hover in that frame.
    assert frame.parent_frame is pg.main_frame and not frame.is_detached()
    owner=frame.frame_element()
    surface=frame.locator('#surface.pdfPage[data-page="1"]:not([aria-busy])')
    receipt.update(phase='pre-contact hit and native hover',attempts=0,contactIssued=False)
    pg.bring_to_front()
    def routed():
        receipt['attempts']+=1
        a=surface.bounding_box(timeout=550)
        if not a or min(a['width'],a['height'])<50:
            receipt['precondition']='first PDF bitmap has no visible surface'
            return None
        hit=receipt['beforeHover']=pdf_owned_hit(frame,owner,a,start)
        if not(hit['parent']['inView'] and hit['parent']['owns'] and hit['child']['owns']):
            receipt['precondition']='outside viewport, wrong pane, or interactive overlay'
            return None
        receipt['precondition']='DOM owns the mark point; waiting for fresh trusted mouse hover'
        # Reset from the left canvas first. A second request for the cursor's
        # current position need not emit a pointermove, even on a ready frame.
        pg.mouse.move(*native_target(pg))
        floor=frame.evaluate('window.qaGestureProof.hoverSequence')
        try:
            surface.hover(position={'x':a['width']*start[0],'y':a['height']*start[1]},timeout=950)
        except Exception as exc:
            receipt['hoverDriverError']=str(exc).split('Call log:')[0][:210]
            return None
        hover=receipt['hover']=frame.evaluate('window.qaGestureProof.hover')
        if not hover or hover['seq']<=floor or not hover['onSurface'] or hover['page']!='1' or not near([hover['x'],hover['y']],start,.006):
            return None
        b=surface.bounding_box(timeout=550)
        if not b or any(abs(a[k]-b[k])>.75 for k in ('x','y','width','height')):
            receipt['precondition']='PDF surface changed while acquiring its native pointer'
            return None
        hit=receipt['afterHover']=pdf_owned_hit(frame,owner,b,start)
        if not(hit['parent']['inView'] and hit['parent']['owns'] and hit['child']['owns']):
            receipt['precondition']='ownership changed after hover'
            return None
        receipt['precondition']='verified native hover on page 1'
        return b
    try:return eventually(routed,timeout)
    except AssertionError as exc:raise AssertionError({'PDFPointerNotOnFirstPage':receipt}) from exc

def rerender(f,selector):
    old=f.locator('#pageBitmap').element_handle()
    try:
        f.locator(selector).click()
        # A continuous viewer can keep both bitmaps mounted across navigation.
        # Older packages replace their one canvas. In both cases a *different*
        # bitmap must be ready on the active page before we inspect the crop.
        f.wait_for_function("old=>{const c=document.getElementById('pageBitmap');return !!c&&c!==old}",arg=old,timeout=12000)
        f.locator('#surface:not([aria-busy])').wait_for(state='visible',timeout=12000)
    finally:old.dispose()
def native_target(pg):
    # Use actual hit testing. Avoid the sidebar, toolbars, floating buttons and gutter.
    return pg.evaluate("""()=>{let c=document.querySelector('.excalidraw canvas');const b=c.getBoundingClientRect();
      for(const xf of [.65,.56,.72,.46])for(const yf of [.62,.74,.53,.69]){
       const x=Math.round(b.left+b.width*xf),y=Math.round(b.top+b.height*yf),e=document.elementFromPoint(x,y);
       if(e?.closest('.excalidraw canvas,.excalidraw .excalidraw__canvas-wrapper')&&!e.closest('button,input,textarea,[role=dialog],.App-toolbar,.layer-ui__wrapper'))return [x,y];
      }throw Error('No unobstructed native canvas point');}""")
def record_host_observers(phase):
    # Counts only; never access a filename, byte, filesystem handle, or string item's contents.
    # Register a copy before the site scripts load as well as after the installed extension loads.
    return """(() => {
      if(location.origin!=='https://excalidraw.com'||self!==top)return;
      const tag=PHASE, all=window.__pdfQAOriginCounters??={};
      if(all[tag])return; const row=all[tag]={};
      for(const [name,target] of [['window',window],['document',document]])for(const capture of [true,false]){
        const k=name+'/'+(capture?'capture':'bubble'),r=row[k]={enters:0,overs:0,drops:0,visibleFiles:0};
        for(const [event,col] of [['dragenter','enters'],['dragover','overs'],['drop','drops']])
          target.addEventListener(event,e=>{if(!e.isTrusted)return;r[col]++;r.visibleFiles+=e.dataTransfer?.files?.length||0;},{capture,passive:true});
      }
    })()""".replace('PHASE',json.dumps(phase))
def attach_early(ctx):ctx.add_init_script(script=record_host_observers('early'))
def attach_late(pg):pg.evaluate(record_host_observers('late'))
def host_counts(pg):
    counts=pg.evaluate('window.__pdfQAOriginCounters')
    assert counts and set(counts)=={'early','late'} and all(set(v)=={'window/capture','window/bubble','document/capture','document/bubble'} for v in counts.values()),'Not all eight host observers were present'
    return counts
def assert_private(pg):
    counts=host_counts(pg)
    assert all(c['visibleFiles']==0 and c['drops']==0 for v in counts.values() for c in v.values()),('host observed raw private drop',counts)
    return counts
def trusted_physical_drop(pg,xy,physical_files):
    for p in physical_files:
        assert p.is_file() and p.parent.name in ('incoming','boards') and p.parent.parent.name.startswith('exr-independent-')
    x,y=xy;c=pg.context.new_cdp_session(pg)
    data={'items':[],'files':[str(p) for p in physical_files],'dragOperationsMask':1}
    try:
        for ev in ('dragEnter','dragOver','drop'):
            c.send('Input.dispatchDragEvent',{'type':ev,'x':round(x),'y':round(y),'data':data})
    finally:c.detach()
def private_destination(pg,ax,extid,folder='Study/Figures'):
    # A dedicated extension-origin drop surface; the host-rendered folder row
    # is only a destination selector. Never drop physical files on the page's row.
    ax.click(folder.split('/')[-1],'treeitem',12)
    def ready():
        pg.wait_for_timeout(55)
        frames=[f for f in pg.frames if f.url=='chrome-extension://'+extid+'/workspace-drop.html']
        if len(frames)!=1:return
        f=frames[0];zone=f.locator('#drop-zone')
        if (f.title()=='Private file drop' and f.frame_element().get_attribute('title')=='Private file drop'
            and zone.count()==1 and zone.is_visible() and zone.get_attribute('aria-disabled')=='false'
            and f.locator('#drop-name').inner_text()=='Drop files here'
            and f.locator('#drop-destination').inner_text()=='Into /'+folder):return f
    return eventually(ready,15)
def folder_drop(pg,ax,extid,physical_files):
    frame=private_destination(pg,ax,extid);zone=frame.locator('#drop-zone');b=zone.bounding_box()
    assert b and b['height']>=18 and b['width']>=48 and 0<b['x']+b['width']/2<pg.viewport_size['width']
    trusted_physical_drop(pg,rectpoint(b,.5,.5),physical_files)
    return frame
POINTER_TRACE = """(() => {
    if(window.__pdfQAInput)return;const state=window.__pdfQAInput={events:[],movement:0,lastNormalMotion:null};
    for(const name of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture','dragstart','dragend','drop','mouseup','blur'])
      window.addEventListener(name,e=>{
        if(!e.isTrusted)return;
        const x=Number.isFinite(e.clientX)?e.clientX:null,y=Number.isFinite(e.clientY)?e.clientY:null;
        if(name==='pointermove'&&!e.buttons){state.lastNormalMotion=[x,y];return;}
        if(name==='pointermove'&&++state.movement>18)return;
        if(state.events.length<64)state.events.push({type:name,x,y,buttons:e.buttons??null,pointerId:e.pointerId??null,
          target:e.target?.id==='cropBody'?'crop body':e.target?.id==='surface'?'PDF surface':e.target?.tagName||null,
          hasCapture:typeof e.pointerId==='number'&&Boolean(document.querySelector('#surface')?.hasPointerCapture(e.pointerId))});
      },{capture:true,passive:true});
})()"""
def pointer_snapshot(pg,f):
    def a(surface):
        return surface.evaluate("""()=>({dpr:devicePixelRatio,rect:[innerWidth,innerHeight],input:window.__pdfQAInput||null})""")
    return {'host':a(pg),'pdf':a(f),'viewerStatus':f.locator('#status').inner_text(timeout=1200)}
def guarded_x11_drag(pg,source,target):
    # Independent native-window diagnostic. Never direct global input to a user
    # browser, a sign-in window, or any X display outside our dedicated hosted job.
    assert os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY')
    assert 'Excalidraw' in pg.title() and pg.url==URL and pg.locator('#exr-shell').count()==1
    def run(*args):return subprocess.run(['xdotool',*map(str,args)],check=True,capture_output=True,text=True,timeout=8).stdout.strip()
    window=run('getactivewindow');ident=x_active()
    assert window.isdigit() and ident.get('title','').startswith(pg.title()+' - ') and 'chrom' in ident.get('class','').lower()
    assert not ident.get('dialog') and not ident.get('transient')
    width,height=map(int,run('getdisplaygeometry').split())
    geom=dict(x.split('=',1) for x in run('getwindowgeometry','--shell',window).splitlines() if '=' in x)
    gx,gy,gw,gh=(int(geom[k]) for k in ('X','Y','WIDTH','HEIGHT'))
    def move(x,y):
        x,y=round(x),round(y);assert 0<=x<width and 0<=y<height,(x,y,width,height)
        assert run('getactivewindow')==window,'Synthetic Chromium window lost focus'
        run('mousemove',x,y)
    # Measure the actual outer-to-content coordinate transform with two ordinary
    # trusted moves. This does not assume devicePixelRatio is the desktop scale.
    samples=[]
    for x,y in ((gx+gw*.40,gy+gh*.37),(gx+gw*.45,gy+gh*.44),(gx+gw*.50,gy+gh*.50)):
        pg.evaluate('window.__pdfQAInput.lastNormalMotion=null');move(x,y)
        z=eventually(lambda:pg.evaluate('window.__pdfQAInput.lastNormalMotion'),4);samples.append((round(x),round(y),*z))
    a,b,c=samples;kx=(b[2]-a[2])/(b[0]-a[0]);ky=(b[3]-a[3])/(b[1]-a[1])
    assert 0<kx<=4 and 0<ky<=4
    tx=a[2]-a[0]*kx;ty=a[3]-a[1]*ky
    assert abs(c[2]-(kx*c[0]+tx))<=2 and abs(c[3]-(ky*c[1]+ty))<=2,('Desktop-to-viewport calibration',samples)
    def place(px,py):move((px-tx)/kx,(py-ty)/ky)
    sx,sy=source;dx,dy=target;place(sx,sy)
    run('mousedown',1)
    try:
        for j in range(1,7):place(sx-j*1.8,sy);time.sleep(.018)
        for j in range(1,31):
            q=j/30;place(sx-10+(dx-sx+10)*q,sy+(dy-sy)*q);time.sleep(.014)
        place(dx,dy);time.sleep(.12)
    finally:
        # Pair the native down/up in the same disposable browser even if a
        # move check fails; never inject another gesture at an unknown window.
        assert run('getactivewindow')==window,'Synthetic Chromium window lost focus before native release'
        run('mouseup',1)
    return {'driver':'X11 XTEST physical mouse gesture','calibrationScale':[kx,ky],'calibrationOffsetCSS':[tx,ty],'desktopResolution':[width,height]}

def receipt_run(r,key,fn):
    if not r.run(key,fn):raise RuntimeError(key+' failed; see case receipt')

class Driver:
    def __init__(self,r,pg,folder,temp,ext,play,opts,args):
        self.r,self.pg,self.folder,self.temp,self.ext,self.play,self.opts,self.args=r,pg,folder,temp,ext,play,opts,args
        self.ax=Ax(pg);self.alpha=folder/'Alpha.excalidraw';self.state={};self.sentinel=[];self.protected={}
    def case(self,key,fn):receipt_run(self.r,key,fn)
    def reload(self):
        self.pg.reload(wait_until='domcontentloaded',timeout=90000);base.await_native(self.pg)
    def snap(self,name):self.pg.screenshot(path=str(self.r.out/(name+'.png')),timeout=12000)
    def startup(self):
        pg=self.pg
        pg.goto(URL,wait_until='domcontentloaded',timeout=100000);assert pg.url==URL;base.await_native(pg)
        pg.locator('#exr-shell').wait_for(state='attached',timeout=20000)
        self.extid=base.chosen_folder(pg,self.ax,self.folder,self.r)
        assert re.fullmatch(r'[a-p]{32}',self.extid)
        base.opened(pg,self.ax,self.folder,'Alpha')
        # Add directories only *after* the guarded OS picker names the correct root.
        (self.folder/'Study').mkdir();(self.folder/'Study'/'Figures').mkdir()
        (self.folder/'Study'/'Keep this.bin').write_bytes(b'Synthetic unrelated bytes')
        (self.folder/'Study'/'Figures'/'qa-private-inactive-7d13.txt').write_bytes(b'qa-inactive-payload-13478')
        self.protected={p:base.sha(p) for p in [self.folder/'Beta.excalidraw',self.folder/'Study'/'Keep this.bin',self.folder/'Study'/'Figures'/'qa-private-inactive-7d13.txt']}
        folder_refresh(self.ax);self.ax.find('Study','treeitem',10)
        return {'exactInstallVersion':read(self.ext/'manifest.json')['version'],'extensionId':self.extid,'devicePixelRatio':view(pg)['dpr'],
                'selectedPhysicalFolder':'boards','syntheticBoardOpen':'Alpha','site':pg.url}
    def source(self,chart=CHART):
        pg,ax=self.pg,self.ax
        row(pg,ax,chart)
        def ready():
            pg.wait_for_timeout(60);f=source_frame(pg,self.extid)
            if f and f.locator('#select').is_enabled() and f.locator('#surface').is_visible():return f
        f=eventually(ready,27);assert f.locator('#name').inner_text()==chart
        return f
    def capture(self):
        pg,ax=self.pg,self.ax
        self.case('installed_pdf_workspace',self.startup)
        state=self.state
        def openchart():
            # Fail on attempted navigation/fetch to the sample hyperlink, even though the VM blocks it.
            def sentinel(route):
                self.sentinel.append(urlsplit(route.request.url).hostname);route.abort()
            pg.context.route('https://'+F.SENTINEL+'/**',sentinel)
            self.f=f=self.source();a=info_area(f)
            assert f.locator('#count').inner_text().strip()=='/ 2'
            assert f.locator('#surface').evaluate("e=>getComputedStyle(e).cursor")=='crosshair'
            assert pg.evaluate('document.querySelector("#exr-shell").shadowRoot===null') and pg.locator('.excalidraw canvas').first.is_visible()
            x,y=native_target(pg);assert x<a['x']
            d=view(pg);assert d['dpr']==2,d
            sample=f.locator('#pageBitmap').evaluate("""c=>{const g=c.getContext('2d');return [1/6,3/6,5/6].map(y=>[.125,.375,.625,.875].map(x=>[...g.getImageData(Math.floor(c.width*x),Math.floor(c.height*y),1,1).data].slice(0,3)))}""")
            for aa,bb in zip(sample,F.GRID):
                for A,B in zip(aa,bb):assert all(abs(i-j)<=2 for i,j in zip(A,B)),(A,B)
            assert len(active(host_scene(pg)))==1 and not images(read(self.alpha));self.snap('pdf-split-before')
            return {'origin':urlsplit(f.url).scheme,'pageCount':2,'sampledAll12TileCenters':True,'cursor':'crosshair','devicePixelRatio':d['dpr'],'actualPageWidthCSS':round(a['width'],1)}
        self.case('native_split_renders_local_chart',openchart)
        def mark():
            f=self.f;start,end=(.18,.19),(.70,.68)
            f.evaluate(MARK_INPUT)
            mark=self.r.runtime['markInput']={'normalizedStart':start}
            try:a=first_pdf_hover(pg,f,start,mark)
            finally:self.r.flush()
            # No reposition, second attempt or locator click after the free
            # hover. Contact once at that exact cursor, then release once.
            mark['contactIssued']=True
            drag_from_hover(pg,rectpoint(a,*end))
            proof=f.evaluate('window.qaGestureProof')
            mark.update(phase='after single real crop drag',trusted=proof,cropVisible=f.locator('#selection').is_visible())
            self.r.flush()
            assert (proof['down']==1 and proof['up']==1 and proof['lastdown']['page']=='1' and
                proof['lastdown']['buttons']==1 and proof['lastup']['buttons']==0),('PDF drag did not reach the page',proof)
            s0=selection(f)
            assert near(s0,[.18,.19,.52,.49]),s0
            pg.mouse.move(*native_target(pg));pg.wait_for_timeout(180);assert near(s0,selection(f))
            # Four distinct handles each move the two expected boundaries only.
            target=(.15,.16,.75,.72)
            for corner,to,expected in [
                ('nw',(.15,.16),[.15,.16,.55,.52]),
                ('ne',(.74,.14),[.15,.14,.59,.54]),
                ('sw',(.14,.72),[.14,.14,.60,.58]),
                ('se',(.75,.71),[.14,.14,.61,.57])]:
                b=f.locator('[data-corner="'+corner+'"]').bounding_box();assert b
                mousepull(pg,rectpoint(b,.5,.5),rectpoint(a,*to))
                observed=selection(f);assert near(observed,expected,.01),(corner,observed,expected)
            state['initialBox']=selection(f);proof=f.evaluate('window.qaGestureProof')
            assert proof['down']>=5 and proof['up']>=5,proof
            return {'persistedAfterLeavingPane':True,'fourCornersResized':True,'normalizedBox':state['initialBox'],'trustedEvents':proof}
        self.case('persistent_box_and_corner_resize',mark)
        def preserve():
            f=self.f;r=state['initialBox']
            rerender(f,'#plus');assert near(selection(f),r)
            rerender(f,'#rotate');want=[1-r[1]-r[3],r[0],r[3],r[2]]
            assert near(selection(f),want),[selection(f),want]
            rerender(f,'#next');assert not f.locator('#selection').is_visible() and f.locator('#page').input_value()=='2'
            rerender(f,'#prev');assert near(selection(f),want)
            rerender(f,'#fit');assert near(selection(f),want)
            state['rotated']=selection(f);self.snap('persistent-resized-rotated-box')
            return {'separatePerPageSelection':True,'afterRotation':state['rotated'],'fitWidthAndZoomPreservedPDFRegion':True}
        self.case('zoom_rotation_page_restore',preserve)
        def drop():
            f=self.f;alpha=self.alpha
            dx,dy=native_target(pg);old=view(pg)
            pg.mouse.move(dx,dy);pg.keyboard.down('Control')
            try:pg.mouse.wheel(0,-183)
            finally:pg.keyboard.up('Control')
            stamped=eventually(lambda:(v if abs((v:=view(pg))['z']-old['z'])>.01 else None),8)
            pg.mouse.wheel(74,106)
            v=eventually(lambda:(q if abs((q:=view(pg))['x']-stamped['x'])+abs(q['y']-stamped['y'])>5 else None),8)
            pg.wait_for_timeout(260);v=view(pg);dx,dy=native_target(pg)
            b=f.locator('#cropBody').bounding_box();assert b
            ax,ay=.31,.39;sx,sy=rectpoint(b,ax,ay)
            state['geometry']=dict(dpr=v['dpr'],zoom=v['z'],scroll=[v['x'],v['y']],grab=[ax,ay],drop=[dx,dy])
            pg.evaluate(POINTER_TRACE);f.evaluate(POINTER_TRACE)
            inp=getattr(self.args,'pointer_input','cdp')
            self.r.runtime['pdfDrag']={'geometry':state['geometry'],'inputMode':inp};self.r.flush()
            if inp=='x11':
                self.r.runtime['pdfDrag']['X11']=guarded_x11_drag(pg,(sx,sy),(dx+1,dy))
            else:
                pg.mouse.move(sx,sy);pg.mouse.down()
                try:
                    pg.mouse.move(sx-10,sy,steps=5);pg.mouse.move(dx,dy,steps=29)
                    pg.mouse.move(dx+1,dy,steps=2);pg.wait_for_timeout(90)
                finally:pg.mouse.up()
            pg.wait_for_timeout(130)
            self.r.runtime['pdfDrag']['immediatelyAfterRelease']=pointer_snapshot(pg,f)
            self.r.flush()
            def saved():
                native=host_scene(pg);disk=read(alpha)
                self.r.runtime['pdfDrag']['writeProgress']={'nativeShapes':len(active(native)),'nativeImages':len(images(native)),
                    'diskShapes':len(active(disk)),'diskImages':len(images(disk)),'observedNativeFilesCount':len(native['files']),
                    'observedDiskFilesCount':len(disk['files'])}
                if len(images(native))==1 and len(images(disk))==1 and len(active(disk))==2:return disk
            try:disk=eventually(saved,18)
            finally:
                self.r.runtime['pdfDrag']['final']=pointer_snapshot(pg,f)
                self.r.flush()
            e=images(disk)[0];assert e['status']=='saved' and e['fileId'] in disk['files']
            assert set(disk['files'])=={e['fileId']},'Unselected data in board files'
            file=disk['files'][e['fileId']];assert file['mimeType']=='image/png'
            r=state['rotated'];pixels=F.verify_image(file['dataURL'],r,1)
            assert abs(e['width']-r[2]*F.H*4/3)<=2 and abs(e['height']-r[3]*F.W*4/3)<=2
            wx=(dx+1-v['left'])/v['z']-v['x'];wy=(dy-v['top'])/v['z']-v['y']
            ex=abs(e['x']+ax*e['width']-wx);ey=abs(e['y']+ay*e['height']-wy)
            assert max(ex,ey)<7,{'error':[ex,ey],'view':v,'actualXY':[e['x'],e['y']]}
            orig=[s for s in active(disk) if s['type']=='rectangle'];assert len(orig)==1 and orig[0]['id']=='legacy-blue-rectangle'
            assert all(orig[0][k]==board()['elements'][0][k] for k in ['width','height','x','y','backgroundColor'])
            state.update(image_id=e['id'],file_id=e['fileId'],uri=file['dataURL'])
            self.snap('native-whiteboard-dropped-image')
            # A release over the explorer instead of the canvas must neither insert
            # nor leave an armed transfer for the next ordinary canvas click.
            home=f.locator('#cropBody').bounding_box();assert home
            q=rectpoint(home,.44,.36);outside=(46,392)
            assert not pg.evaluate('([x,y])=>!!document.elementFromPoint(x,y)?.closest(".excalidraw canvas,.excalidraw .excalidraw__canvas-wrapper")',outside)
            if inp=='x11':guarded_x11_drag(pg,q,outside)
            else:mousepull(pg,q,outside)
            pg.wait_for_timeout(130)
            pg.mouse.click(*native_target(pg))
            pg.wait_for_timeout(1050)
            h=host_scene(pg);a=read(alpha)
            assert [z['id'] for z in images(h)]==[e['id']] and [z['id'] for z in images(a)]==[e['id']] and set(a['files'])=={e['fileId']},'Non-canvas drag or a later normal click committed a stale crop'
            f.locator('#focusBoard').click()
            eventually(lambda:pg.evaluate('!!document.activeElement?.closest(".excalidraw")'),5)
            return {**state['geometry'],**pixels,'xErrorWorldPx':round(ex,3),'yErrorWorldPx':round(ey,3),'nativeType':e['type'],'imageSHA256':digest(base64.b64decode(file['dataURL'].split(',')[1])),'trustedInput':f.evaluate('window.qaGestureProof'),'noncanvasReleaseAndNextClickDidNotInsert':True}
        self.case('native_drag_embeds_only_correct_pixels',drop)
        def history():
            pg.keyboard.press('Control+z')
            eventually(lambda:not images(host_scene(pg)) and not images(read(self.alpha)),15)
            assert [e['id'] for e in active(read(self.alpha))]==['legacy-blue-rectangle']
            pg.keyboard.press('Control+Shift+z')
            def returned():
                d=read(self.alpha);im=images(d);n=host_scene(pg)
                self.r.runtime['redoProgress']={'nativeActiveImageCount':len(images(n)),'diskActiveImageCount':len(im),
                    'diskElementIDMatches':len(im)==1 and im[0]['id']==state['image_id'],'sameFileID':len(im)==1 and im[0].get('fileId')==state['file_id'],
                    'diskPNGMatches':d['files'].get(state['file_id'],{}).get('dataURL')==state['uri'],'nativePNGMatches':n['files'].get(state['file_id'],{}).get('dataURL')==state['uri']}
                return self.r.runtime['redoProgress']['diskElementIDMatches'] and self.r.runtime['redoProgress']['diskPNGMatches'] and len(images(n))==1
            try:eventually(returned,18)
            except AssertionError:raise AssertionError('One native redo did not restore matching drawing/file: '+str(self.r.runtime['redoProgress']))
            self.reload()
            eventually(lambda:host_scene(pg)['files'].get(state['file_id'],{}).get('dataURL')==state['uri'] and len(images(host_scene(pg)))==1,17)
            assert source_frame(pg,self.extid) is None,'An unopened PDF was silently re-read on reload'
            return {'oneUndoRemovedOnlyImage':True,'oneRedoRestoredSameImage':True,'diskAndReloadRetainedIdenticalPNG':True}
        # Verify viewer-origin resource isolation while the active iframe still exists,
        # then assert disk protection at the end. No URL secrets or unrelated names are emitted.
        res=self.f.evaluate("""()=>({external:performance.getEntriesByType('resource').map(e=>new URL(e.name)).filter(u=>u.protocol==='http:'||u.protocol==='https:').length,
          scriptElements:document.querySelectorAll('object,embed,iframe,form').length,localOnly:!!document.querySelector('meta[http-equiv="Content-Security-Policy"]')})""")
        self.case('one_step_undo_redo_autosaves',history)
        def vanilla():
            opts={k:v for k,v in self.opts.items() if k not in ('args','ignore_default_args')};c=self.play.chromium.launch_persistent_context(str(self.temp/'stock-profile'),**opts)
            try:
                vp=c.pages[0];vp.goto(URL,wait_until='domcontentloaded',timeout=100000);base.await_native(vp)
                assert not vp.locator('#exr-shell').count()
                trusted_physical_drop(vp,native_target(vp),[self.alpha])
                def imported():
                    s=host_scene(vp);k=state['file_id'];return s if s['files'].get(k,{}).get('dataURL')==state['uri'] and len(images(s))==1 and len(active(s))==2 else None
                native=eventually(imported,20);assert images(native)[0]['id']==state['image_id']
                vp.screenshot(path=str(self.r.out/'stock-excalidraw-reopened-crop.png'),timeout=10000)
                return {'stockEditor':True,'ordinaryOnDiskFileDropped':True,'sameImageElementAndPNGBytes':True}
            finally:c.close();pg.bring_to_front()
        self.case('reopen_in_unmodified_excalidraw',vanilla)
        def local():
            assert not self.sentinel and res=={'external':0,'scriptElements':0,'localOnly':True},(self.sentinel,res)
            bridge=root_bridge_audit(pg)
            # Frame resource timing doesn't include all worker fetches. Also assert the
            # exact installed extension's actual worker CSP permits no network origin.
            policy=read(self.ext/'manifest.json')['content_security_policy']['extension_pages']
            directives={v[0]:v[1:] for chunk in policy.split(';') if (v:=chunk.strip().split())}
            assert set(directives.get('connect-src',[]))<={"'self'",'data:','blob:'} and "'self'" in directives.get('connect-src',[])
            assert directives.get('script-src')==["'self'"] and directives.get('object-src')==["'none'"]
            assert base.sha(self.folder/CHART)==digest(F.pdf()) and all(base.sha(p)==h for p,h in self.protected.items())
            return {**res,'installedWorkerConnectSource':directives['connect-src'],'PDFLinkRequests':len(self.sentinel),'otherFilesUnchanged':len(self.protected),'hostOriginWorkspaceHandles':bridge['visibleFSHandles'],'sourcePDFByteIdentical':True}
        self.case('local_parser_and_unrelated_files',local)
    def files(self):
        pg,ax=self.pg,self.ax
        attach_early(pg.context)
        def install():
            state=self.startup();attach_late(pg);assert_private(pg)
            return {**state,'passiveHostObservers':8}
        self.case('installed_import_workspace',install)
        inc=self.temp/'incoming';inc.mkdir();src=inc/'Dropped grid.pdf';src.write_bytes(F.pdf())
        raw=inc/'Data capsule.bin';raw.write_bytes(bytes(range(256))*993);nested=self.folder/'Study'/'Figures'
        rfile=nested/raw.name;pfile=nested/src.name;before=base.sha(self.alpha)
        def initial():
            folder_row(pg,ax,'Study');ax.find('Figures','treeitem')
            private=folder_drop(pg,ax,self.extid,[src,raw])
            eventually(lambda:rfile.exists() and pfile.exists() and base.sha(pfile)==base.sha(src) and base.sha(rfile)==base.sha(raw),18)
            assert not (self.folder/src.name).exists() and not (self.folder/'Study'/raw.name).exists()
            assert_private(pg)
            folder_row(pg,ax,'Figures')
            ax.find(src.name,'treeitem',10,True);ax.find(raw.name,'treeitem',10,True)
            self.snap('desktop-files-in-nested-folder')
            return {'source':'trusted Chromium OS-file drag data, two physical temporary files','folder':'Study/Figures','PDFBytes':pfile.stat().st_size,'binaryBytes':rfile.stat().st_size,'bytesMatchDisk':True,'higherLevelFoldersUnaffected':True,'selectedDestinationLabel':'Into /Study/Figures','targetFrame':'Private file drop','earlyLateWindowDocumentListeners':assert_private(pg)}
        self.case('native_desktop_drop_nested_pdf_and_binary',initial)
        def collision():
            orig=base.sha(rfile);raw.write_bytes(b'distinct newer bytes; do not overwrite the original.')
            private=folder_drop(pg,ax,self.extid,[src,raw])
            duplicate=nested/'Data capsule (2).bin';pdf_two=nested/'Dropped grid (2).pdf'
            eventually(lambda:duplicate.exists() and pdf_two.exists() and base.sha(duplicate)==base.sha(raw) and base.sha(pdf_two)==base.sha(src),15)
            assert base.sha(rfile)==orig and base.sha(pfile)==base.sha(src)
            return {'keptOriginalDistinctBinary':True,'numberedBothExtensions':True,'newBytesAtNumberedPath':True,'zeroPrivateHostDropsAtAllEightObservers':bool(assert_private(pg))}
        self.case('copy_without_overwrite',collision)
        def limits():
            over=inc/'Oversize.bin'
            with over.open('wb') as handle:handle.truncate(64*1024*1024+1)
            keep=inc/'Valid neighbor.bin';keep.write_bytes(b'valid sibling must survive')
            private=folder_drop(pg,ax,self.extid,[over,keep])
            eventually(lambda:'1 failed' in private.locator('#drop-status').inner_text(timeout=1000),13)
            eventually(lambda:(nested/keep.name).exists() and base.sha(nested/keep.name)==base.sha(keep),12)
            assert not (nested/over.name).exists()
            return {'oversizedFileBytes':over.stat().st_size,'skippedFileLeftNoPartial':True,'normalSiblingImported':True,'failureReportedToUser':True,'zeroPrivateHostDropsAtAllEightObservers':bool(assert_private(pg))}
        self.case('size_limit_partial_failure',limits)
        def ordinary():
            # Right-clicking an unknown file must not offer to interpret its bytes as a board or PDF.
            ax.click(raw.name,'treeitem',10,False,button='right')
            options=ax.names(['menuitem','menuitemcheckbox','menuitemradio'])
            assert 'Open whiteboard' not in options and 'Open PDF beside whiteboard' not in options,options
            pg.keyboard.press('Escape')
            ax.click('Figures','treeitem',10,False,button='right')
            opts=ax.names(['menuitem','menuitemcheckbox','menuitemradio'])
            assert 'Open folder' in opts and 'Copy workspace-relative path' in opts and not any('Finder' in o for o in opts),opts
            pg.keyboard.press('Escape');row(pg,ax,raw.name);assert source_frame(pg,self.extid) is None
            assert base.sha(self.alpha)==before and all(base.sha(p)==h for p,h in self.protected.items())
            return {'unknownFileNotExecuted':True,'truthfulRelativePathOption':True,'macOSFinderLaunchTested':False,'falseFinderActionOffered':False}
        self.case('unknown_files_and_directory_context',ordinary)
        def opened():
            f=self.source(src.name);assert f.locator('#count').inner_text().strip()=='/ 2' and f.locator('#pageBitmap').is_visible()
            assert base.sha(self.alpha)==before and not images(host_scene(pg)) and base.sha(pfile)==digest(F.pdf())
            return {'actualInstalledViewerOpenedImportedPDF':True,'boardAndSourceUnchanged':True}
        self.case('stored_pdf_opens_without_changing_board',opened)
        def control():
            # A deliberately separate profile with no extension: dropping the known
            # synthetic board onto the normal canvas must still create real host events.
            # This also prevents a disconnected or permanently-zero collection harness passing.
            opts={k:v for k,v in self.opts.items() if k not in ('args','ignore_default_args')}
            c=self.play.chromium.launch_persistent_context(str(self.temp/'plain-native-positive-control'),**opts)
            try:
                attach_early(c);vp=c.pages[0];vp.goto(URL,wait_until='domcontentloaded',timeout=95000)
                base.await_native(vp);assert not vp.locator('#exr-shell').count()
                attach_late(vp);assert_private(vp)
                trusted_physical_drop(vp,native_target(vp),[self.alpha])
                eventually(lambda:any(e['id']=='legacy-blue-rectangle' for e in active(host_scene(vp))),18)
                positive=host_counts(vp)
                assert all(positive[k]['window/capture']['visibleFiles']>=1 and positive[k]['window/capture']['drops']>=1 for k in ('early','late')),('positive control did not see normal native canvas drop',positive)
                return {'privateImportHostCounters':assert_private(pg),'intendedStockCanvasHostCounters':positive,'ordinaryNativeDrawingImported':True,'noFileContentsOrNamesInspectedByCanaries':True}
            finally:c.close();pg.bring_to_front()
        self.case('private_import_origin_boundary_and_native_canvas_positive_control',control)


    def upgrade(self):
        pg,ax=self.pg,self.ax;state=self.state
        def seeded():
            result=self.startup();assert result['exactInstallVersion']==OLD
            base.opened(pg,ax,self.folder,'Beta')
            ax.click('Beta','tab',button='right');ax.click('Pin tab',['menuitem','button'])
            ax.click('Beta','treeitem',9,True,button='right');ax.click('Add to favorites',['menuitem','button'],9,True)
            ax.click('Alpha','treeitem',9,True,button='right');ax.click('Use as template',['menuitem','button'])
            ax.click('Settings','button');ctrl='Label padding (em)';ax.click(ctrl,'spinbutton')
            pg.keyboard.press('Control+a');pg.keyboard.type('1.5');pg.keyboard.press('Tab');ax.click('Done','button')
            keeper=base.get_keeper(pg)
            def stored():
                m=base.snapshot_legacy(keeper);s=m.get('session') or {};k=(m.get('keyboard') or {}).get('settings') or {}
                return m if s.get('pins') and s.get('templates') and s.get('favs') and len(s.get('tabs',[]))>=2 and k.get('fitPaddingEm')==1.5 else None
            state['metadata']=eventually(stored,13);state['files']=base.files(self.folder)
            assert CHART in state['files'];self.snap('old-workspace-and-settings')
            return {**result,'baselineSHA256':self.args.old_sha256,'seededViaUI':['fit padding','pinned tab','favorite','template','2 open tabs'],'physicalFileCount':len(state['files'])}
        self.case('internal_c7_seeded_through_ui',seeded)
        def replace():
            m=pg.context.new_page();m.goto('chrome://extensions');m.bring_to_front()
            try:
                dev=m.locator('#devMode');dev.wait_for(state='visible')
                if dev.get_attribute('aria-pressed')!='true' and dev.get_attribute('aria-checked')!='true' and not dev.evaluate('e=>!!e.checked'):dev.click()
                card=m.locator('extensions-item#'+self.extid);card.wait_for(state='visible')
                assert card.locator('#name').inner_text().strip()=='Excalidraw Revamped' and card.locator('#version').inner_text().strip()==OLD
                button=card.locator('#dev-reload-button');button.wait_for(state='visible')
                new=self.temp/'next-checked';base.unpack(self.args.zip,new,self.args.version)
                assert self.ext.name=='unpacked' and self.ext.parent==self.temp and self.temp.name.startswith('exr-independent-') and not self.ext.is_symlink()
                self.ext.rename(self.temp/'old-test-install');new.rename(self.ext);button.click()
                eventually(lambda:card.get_attribute('id')==self.extid and card.locator('#version').inner_text(timeout=1200).strip()==self.args.version,15)
            finally:m.close()
            pg.bring_to_front();pg.reload(wait_until='domcontentloaded',timeout=90000);base.await_native(pg);pg.locator('#exr-shell').wait_for(state='attached')
            self.r.metadata['upgradeMethod']='ordinary chrome://extensions Reload, same unpacked path and profile';self.r.flush()
            return {'before':OLD,'after':self.args.version,'sameProfileAndExtensionID':True,'extensionID':self.extid}
        self.case('unpacked_same_id_ordinary_upgrade',replace)
        def retained():
            keeper=next((p for p in pg.context.pages if urlsplit(p.url).hostname==self.extid and p.url.endswith('#companion')),None)
            temp=not keeper
            if temp:keeper=pg.context.new_page();keeper.goto('chrome-extension://'+self.extid+'/workspace-picker.html#companion')
            try:keeper.wait_for_load_state();now=base.snapshot_legacy(keeper)
            finally:
                if temp:keeper.close()
            old=state['metadata'];assert now['workspace']==old['workspace'] and now['active']==old['active'] and now['session']
            for k,v in old['session'].items():assert now['session'].get(k)==v,('lost session key',k)
            for kind in ('overrides','settings'):
                for k,v in old['keyboard'].get(kind,{}).items():assert now['keyboard'].get(kind,{}).get(k)==v,('lost keyboard entry',kind,k)
            assert state['files']==base.files(self.folder)
            return {'sessionFieldsChecked':sorted(old['session']),'preexistingFileDigestsChecked':len(state['files']),'fitPadding':now['keyboard']['settings']['fitPaddingEm'],'retainedGrant':now['read']}
        self.case('known_files_and_preferences_retained',retained)
        def restored():
            pg.bring_to_front()
            if ax.names(['button'])==['Workspace']:ax.click('Workspace','button')
            if 'Save status: Reconnect folder' in ax.names(['button']):
                ax.click('Workspace folders','button');ax.click('Reconnect folder',['menuitem','button'])
                def pending():
                    pg.wait_for_timeout(80);return next((p for p in pg.context.pages if urlsplit(p.url).hostname==self.extid and '/workspace-picker.html' in p.url and not p.url.endswith('#companion')),None)
                picker=eventually(pending,15);picker.bring_to_front()
                assert '“boards”' in picker.locator('#description').inner_text()
                picker.get_by_role('button',name='Reconnect folder',exact=True).click()
                done=[]
                def recognized():
                    pg.wait_for_timeout(80)
                    if any('Alpha' in n for n in ax.names(['treeitem'])):return True
                    if not done:
                        for filename,extra in [('native_file_consent.py',['boards','--decision','Allow']),('fit-upgrade-restore-consent.py',[])]:
                            q=subprocess.run(['/usr/bin/python3',str(HERE/filename),*extra],capture_output=True,text=True,timeout=10)
                            if q.returncode==0:done.append(filename);break
                    return False
                eventually(recognized,40);pg.bring_to_front()
            ax.find('Alpha','treeitem',13,True);base.opened(pg,ax,self.folder,'Alpha')
            ax.click('Settings','button');val=float(ax.find('Label padding (em)','spinbutton')['value']['value']);assert val==1.5;ax.click('Done','button')
            self.f=self.source();assert self.f.locator('#count').inner_text().strip()=='/ 2'
            assert state['files']==base.files(self.folder) and len(active(host_scene(pg)))==1
            self.snap('upgraded-old-workspace-pdf')
            return {'existingBoardReopened':True,'samePDFNowVisible':True,'persistedVisiblePadding':val,'noSilentFileRewrites':True}
        self.case('old_workspace_still_opens_including_pdf',restored)

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--version',required=True);cli.add_argument('--track',choices=['capture','files','upgrade'],required=True);cli.add_argument('--zip',type=Path,required=True)
    cli.add_argument('--old-zip',type=Path);cli.add_argument('--old-sha256');cli.add_argument('--evidence',type=Path,required=True)
    cli.add_argument('--browser',default=os.environ.get('EXR_BROWSER'));cli.add_argument('--pointer-input',choices=['cdp','x11'],default=os.environ.get('EXR_PDF_POINTER_INPUT','cdp'));args=cli.parse_args()
    args.evidence.mkdir(exist_ok=True,parents=True);r=Report(args.evidence);key='pdf-'+args.track;want=CONTRACT[key]
    try:
        assert sys.flags.optimize==0
        assert re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',args.version),'Expected numeric candidate version'
        r.metadata.update(artifact_sha256=base.sha(args.zip),isolated_track=key,version=args.version,target=URL,platform='Linux headed Chromium; not a macOS Finder test',baseline_sha256=None)
        if args.track=='upgrade':
            assert args.old_zip and args.old_sha256==PDF_BASELINE_SHA256 and base.sha(args.old_zip)==PDF_BASELINE_SHA256,'internal v0.2.0 C7 archive digest mismatch'
            r.metadata['baseline_sha256']=args.old_sha256
        r.flush()
        # The UI driver may only choose known synthetic folders inside a fresh hosted CI desktop.
        assert os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY'),'Dedicated hosted Chromium/Xvfb CI desktop required; never a personal browser'
        with tempfile.TemporaryDirectory(prefix='exr-independent-') as top,sync_playwright() as play:
            t=Path(top);ext=t/'unpacked';is_upgrade=args.track=='upgrade'
            base.unpack(args.old_zip if is_upgrade else args.zip,ext,OLD if is_upgrade else args.version)
            folder=t/'boards';folder.mkdir()
            base.render(folder/'Alpha.excalidraw',board());base.render(folder/'Beta.excalidraw',blank());(folder/CHART).write_bytes(F.pdf())
            opts={'headless':False,'ignore_default_args':['--disable-extensions'],'args':['--disable-dev-shm-usage','--no-first-run','--force-renderer-accessibility','--disable-extensions-except='+str(ext),'--load-extension='+str(ext)],'viewport':{'width':1440,'height':940},'device_scale_factor':2 if args.track=='capture' else 1,'locale':'en-US'}
            if args.browser:opts['executable_path']=args.browser
            else:opts['channel']='chromium'
            context=play.chromium.launch_persistent_context(str(t/'profile'),**opts)
            try:
                pg=context.pages[0];pg.set_default_timeout(11500);driver=Driver(r,pg,folder,t,ext,play,opts,args)
                def diagnostic(case):
                    driver.snap('failed-'+case)
                    frame=source_frame(pg,getattr(driver,'extid','missing'))
                    out={'visibleWorkspaceButtons':driver.ax.names(['button'])[:22],'PDFPane':bool(frame)}
                    if frame:out['viewerStatus']=frame.locator('#status').inner_text(timeout=1200)[:160]
                    return out
                r.onfailure=diagnostic;getattr(driver,args.track)()
            finally:context.close()
        assert len(r.cases)==len(want) and set(r.cases)==set(want) and all(v['status']=='pass' for v in r.cases.values())
    except Exception as err:
        r.metadata['driver_error']=str(err).split('Call log:')[0][:450];r.blocked(want,'Earlier gate did not pass; not measured')
        print(r.metadata['driver_error'],file=sys.stderr);return 1
    r.flush();return 0

if __name__=='__main__':sys.exit(main())
