"""Synthetic-only PDF viewer test. REV_CHROMIUM may point to full Chrome for Testing.
Uses a disposable profile and generated PDFs. In component mode only
extension runtime sender verification is fixture-backed (unit tests cover the worker check).
All browser traffic is fulfilled locally or aborted; no user files are read.
"""
import base64, io, json, os, pathlib, shutil, sys, tempfile
from urllib.parse import urlparse, unquote
from PIL import Image
from reportlab.pdfgen import canvas as pdfcanvas
from reportlab.lib.pdfencrypt import StandardEncryption
from playwright.sync_api import sync_playwright

SRC=pathlib.Path(__file__).resolve().parents[1]/'extension'
SITE='https://excalidraw.com/'
PANE='https://pdf-reference.test/'
mode=os.environ.get('REV_PDF_MODE','extension')
report={'mode':mode,'checks':{}}
def check(k,v):
    report['checks'][k]=bool(v)
    if not v:raise AssertionError(k)
def fixture(lock=None):
    b=io.BytesIO();c=pdfcanvas.Canvas(b,pagesize=(320,240),pageCompression=0,encrypt=lock)
    # quadrant positions are in screen space after PDF's bottom-origin flip:
    # top-left red, top-right blue, bottom-left green, bottom-right yellow
    for x,y,col in [(0,120,(1,0,0)),(160,120,(0,0,1)),(0,0,(0,1,0)),(160,0,(1,1,0))]:
      c.setFillColorRGB(*col);c.rect(x,y,160,120,fill=1,stroke=0)
    c.linkURL('https://pdf-external.invalid/never-opened',(0,20,100,60),relative=0)
    c.showPage();c.setPageRotation(90);c.setFillColorRGB(.3,.2,.6);c.rect(0,0,320,240,fill=1,stroke=0);c.showPage();c.save();return b.getvalue()
def searchable():
    b=io.BytesIO();c=pdfcanvas.Canvas(b,pagesize=(320,240),pageCompression=0)
    for n in range(1,25):
        c.setPageSize((540,1160) if n==3 else (320,240));c.setPageRotation(90 if n==24 else 0)
        c.setFont('Helvetica',14)
        if n==3:
            c.drawString(390,60,'Quartz quartz')
        elif n==14:
            c.drawString(18,150,'Polar')
            c.setFont('Helvetica-Bold',14)
            c.drawString(18+c.stringWidth('Polar','Helvetica',14),150,'ization')
            c.drawString(18,112,'Café Straße')
        elif n in (23,24):
            c.drawString(40,140,'QuArTz')
        else:
            c.rect(10,15,20,24)
        c.showPage()
    c.save();return base64.b64encode(b.getvalue()).decode()

def strips(count,mode='mixed'):
    # Small synthetic streams shared across the document. Nothing is fetched.
    pages=[f'{i+5} 0 R' for i in range(1,count+1)]
    objects=[b'<< /Type /Catalog /Pages 2 0 R >>',
             f"<< /Type /Pages /Kids [{' '.join(pages)}] /Count {count} >>".encode()]
    for color in ('1 0 0','0 1 0','0 0 1'):
        stream=f'{color} rg 0 0 2000 20000 re f\n'.encode()
        objects.append(f'<< /Length {len(stream)} >>\nstream\n'.encode()+stream+b'endstream')
    for n in range(1,count+1):
        w,h=[(300,390),(480,200),(330,600)][(n-1)%3]
        turn=90 if n%4==0 else 0
        if mode=='tall': w,h,turn=200,16000,0
        elif mode=='thin': w,h,turn=1500,2,0
        elif n==128:w,h=20000000,240  # invalid for the viewer, not its neighbours
        objects.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w} {h}] /Rotate {turn} /Resources << >> /Contents {(n-1)%3+3} 0 R >>'.encode())
    data=bytearray(b'%PDF-1.4\n%Synthetic scroll test\n');offsets=[]
    for i,obj in enumerate(objects,1):
        offsets.append(len(data));data+=f'{i} 0 obj\n'.encode()+obj+b'\nendobj\n'
    start=len(data);data+=f'xref\n0 {len(objects)+1}\n0000000000 65535 f \n'.encode()
    for pos in offsets:data+=f'{pos:010d} 00000 n \n'.encode()
    data+=f'trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n'.encode()
    return base64.b64encode(data).decode()

raw=base64.b64encode(fixture()).decode()
read_only=base64.b64encode(fixture(StandardEncryption('',ownerPassword='fixture-owner',canCopy=False))).decode()
locked=base64.b64encode(fixture(StandardEncryption('fixture-user',ownerPassword='fixture-owner'))).decode()
# Developer fixture communicates with the test harness using its own indicators;
# production isolated code does not expose any of this.
harness="""(async()=>{
const DATA='RAWDATA',pane=document.getElementById('panel'),drop=document.getElementById('board'),out=document.querySelector('output');
function failed(e){out.dataset.error=String(e.message||e);}
async function paint(x){const b=new Uint8Array(x.bytes),s=Array.from(b,y=>String.fromCharCode(y)).join('');
  out.dataset.value=JSON.stringify({...x,bytes:btoa(s)});out.dataset.count=String(1+Number(out.dataset.count||'0'));}
document.getElementById('open').onclick=async()=>{
 try{const c=await RevPdfPane.mount(pane,{onInsert:paint,onPointerDrop:async ({clientX,clientY,take})=>{out.dataset.pointerReleased=clientX+','+clientY;if(document.elementFromPoint(clientX,clientY)!==drop)return;const x=await take();await paint(x);},onError:failed,onClose:()=>{out.dataset.closed='yes'},onFocusBoard:()=>drop.focus()});
 drop.addEventListener('dragover',e=>{out.dataset.over=Array.from(e.dataTransfer.types).join('|');if(RevPdfPane.isDrag(e)){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
 drop.addEventListener('drop',async e=>{out.dataset.dropped=Array.from(e.dataTransfer.types).join('|');if(RevPdfPane.isDrag(e)){e.preventDefault();try{const x=await c.takeDrop(e);if(x)await paint(x);}catch(x){failed(x);}}});
 document.getElementById('rename').onclick=async()=>{try{await c.rename('Course reference.pdf');}catch(e){failed(e);}};
 const open=async(name,data)=>c.open({name,bytes:Uint8Array.from(atob(data),c=>c.charCodeAt(0))});
 const samples=TESTSAMPLES;
 document.getElementById('race').onclick=async()=>{
    const pair=await Promise.allSettled([open('Superseded.pdf','RESTRICTEDDATA'),open('Winner.pdf',DATA)]);
    out.dataset.lastOpen='winner:'+pair[1].value?.canCrop;};
 for(const [id,name,data] of [...Object.entries(samples).map(([id,data])=>[id,id+'.pdf',data]),['restricted','Copy-restricted.pdf','RESTRICTEDDATA'],['protected','Locked.pdf','LOCKEDDATA'],['replace','Replacement.pdf',DATA]]){
   document.getElementById(id).onclick=async()=>{try{const r=await open(name,data);out.dataset.lastOpen=id+':'+r.canCrop;}catch(e){out.dataset.lastError=String(e.message||e);out.dataset.failed=id;}};
 }
 await open('Synthetic color quadrants.pdf',DATA);out.dataset.ready='yes';
 }catch(e){failed(e);}};
})()""".replace('RAWDATA',raw).replace('RESTRICTEDDATA',read_only).replace('LOCKEDDATA',locked).replace('TESTSAMPLES',json.dumps({
    'searchable':searchable(),'mixed':strips(257),'thin':strips(109,'thin'),'tall':strips(2101,'tall'),
    'broken':base64.b64encode(b'%PDF-1.4\nno page tree or objects\n%%EOF').decode()}))
html="""<!doctype html><meta charset=utf-8><style>body{margin:0;display:flex;width:100vw;height:100vh;font:16px system-ui}#left{width:50%;display:flex;flex-direction:column}#board{flex:1;background:#f1f4fc;padding:30px}#panel{width:50%;height:100%}</style><section id=left><button id=open>Open synthetic PDF</button><div id=board tabindex=0>Drop test whiteboard</div><section><button id=rename>Rename reference</button><button id=restricted>Copy-restricted PDF</button><button id=protected>Password-locked PDF</button><button id=replace>Replace reference</button><button id=searchable>Search</button><button id=mixed>Mixed</button><button id=thin>Thin</button><button id=tall>Tall</button><button id=race>Race</button><button id=broken>Invalid</button></section><output></output></section><article id=panel></article>"""
def main():
  binary=os.getenv('REV_CHROMIUM','/tmp/chromium')
  args=os.getenv('REV_CHROME_ARGS','').split()
  with tempfile.TemporaryDirectory(prefix='rev-pdf-profile-') as td,sync_playwright() as p:
    t=pathlib.Path(td);ext=t/'ext';ext.mkdir()
    for f in SRC.glob('pdf-pane*'):
      if f.is_file():shutil.copyfile(f,ext/f.name)
    shutil.copytree(SRC/'pdf-renderer-assets',ext/'pdf-renderer-assets')
    (ext/'pdf-test-harness.js').write_text(harness)
    (ext/'manifest.json').write_text(json.dumps({'manifest_version':3,'name':'PDF crop test','version':'1.0','background':{'service_worker':'pdf-pane-auth.js'},'content_scripts':[{'matches':[SITE+'*'],'js':['pdf-pane-client.js','pdf-test-harness.js'],'run_at':'document_idle'}],'web_accessible_resources':[{'resources':['pdf-pane.html'],'matches':[SITE+'*']}]}))
    ctx=p.chromium.launch_persistent_context(str(t/'profile'),executable_path=binary,headless=True,ignore_default_args=['--disable-extensions'],args=args+['--disable-dev-shm-usage','--disable-extensions-except='+str(ext),'--load-extension='+str(ext)])
    blocked=[]
    def route(r):
      u=urlparse(r.request.url)
      if u.netloc=='excalidraw.com' and u.path=='/':
        r.fulfill(status=200,content_type='text/html',body=html);return
      if mode=='component' and u.netloc=='pdf-reference.test':
        f=(SRC/unquote(u.path.lstrip('/'))).resolve()
        if SRC.resolve() in f.parents and f.is_file():
          import mimetypes
          r.fulfill(status=200,content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes());return
      if u.scheme in ('https','http'):blocked.append(r.request.url);r.abort()
      else:r.continue_()
    ctx.route('**/*',route)
    if mode=='component':
      # Sender-bound handshake is covered separately; component tests retain the
      # original frame boundary, CSP, worker rendering, full browser input/drag.
      ctx.add_init_script(script="""if(location.origin==='https://excalidraw.com'||location.origin==='https://pdf-reference.test'){
      globalThis.chrome??={};chrome.runtime={getURL:p=>'https://pdf-reference.test/'+p,sendMessage:async m=>m.op==='mint'?{ok:true,token:'a'.repeat(64)}:{ok:m.token==='a'.repeat(64)}};}""")
    page=ctx.new_page();page.set_viewport_size({'width':1100,'height':650});errors=[]
    page.on('pageerror',lambda x:errors.append(str(x)));page.on('console',lambda x:print('console',x.type,x.text[:300],file=sys.stderr) if x.type in ['warning','error'] else None)
    page.goto(SITE)
    if mode=='component':
      page.add_script_tag(content=(SRC/'pdf-pane-client.js').read_text());page.add_script_tag(content=harness)
    page.locator('#open').click()
    try:
      page.wait_for_function("!!document.querySelector('output').dataset.ready||!!document.querySelector('output').dataset.error",timeout=32000)
    except: print('init',page.locator('output').evaluate('e=>({...e.dataset})'),[f.url for f in page.frames],errors,blocked,file=sys.stderr);raise
    pre=page.locator('output').evaluate('e=>({...e.dataset})')
    check('open two-page local PDF',pre.get('ready')=='yes' or print('pre',pre,errors,file=sys.stderr))
    frame=next(f for f in page.frames if f!=page.main_frame);s=frame.locator('#surface');area=s.bounding_box()
    def at(x,y):return (area['x']+area['width']*x,area['y']+area['height']*y)
    def drag(a,b):
      page.mouse.move(*a);page.mouse.down();page.mouse.move(*b,steps=12);page.mouse.up()
    check('crosshair on page',s.evaluate("e=>getComputedStyle(e).cursor")=='crosshair')
    frame.locator('#pageBitmap').wait_for()
    pixels=frame.locator('#pageBitmap').evaluate("""c=>{const g=c.getContext('2d');return [.25,.75].flatMap(y=>[.25,.75].map(x=>Array.from(g.getImageData(x*c.width,y*c.height,1,1).data).slice(0,3)));}""")
    check('PDF pixels contain four correct quadrants',pixels==[[255,0,0],[0,0,255],[0,255,0],[255,255,0]])
    drag(at(.16,.13),at(.65,.62));sel=frame.locator('#selection');check('drawn selection persists',sel.is_visible())
    old=sel.bounding_box();ne=frame.locator('.ne').bounding_box()
    drag((ne['x']+ne['width']/2,ne['y']+ne['height']/2),at(.78,.08))
    new=sel.bounding_box();check('upper-right corner changes both dimensions',new['width']>old['width']+25 and new['height']>old['height']+8)
    page.locator('#rename').click();frame.locator('#name',has_text='Course reference.pdf').wait_for()
    check('rename preserves rendered page and adjusted crop',sel.bounding_box()==new and frame.locator('#page').input_value()=='1')
    evidence=os.environ.get('REV_PDF_EVIDENCE')
    if evidence:
      folder=pathlib.Path(evidence);folder.mkdir(exist_ok=True,parents=True)
      page.locator('#panel').screenshot(path=str(folder/'synthetic-pdf-pane.png'))
    def info():return page.locator('output').evaluate('e=>({...e.dataset})')
    frame.locator('#insert').click();page.wait_for_function("document.querySelector('output').dataset.count==='1'",timeout=12000)
    pack=json.loads(info()['value']);im=Image.open(io.BytesIO(base64.b64decode(pack['bytes']))).convert('RGB')
    check('insertion returns real PNG crop only',pack['mimeType']=='image/png' and im.size==(pack['pixelWidth'],pack['pixelHeight']) and im.getpixel((2,2))==(255,0,0) and im.getpixel((im.width-4,im.height-4))==(255,255,0))
    pix0=im.tobytes()
    if evidence:im.save(folder/'synthetic-crop.png')
    frame.locator('#plus').click();frame.locator('#surface:not([aria-busy])').wait_for(timeout=10000)
    check('crop persists across zoom',sel.is_visible())
    frame.locator('#insert').click();page.wait_for_function("document.querySelector('output').dataset.count==='2'")
    image2=Image.open(io.BytesIO(base64.b64decode(json.loads(info()['value'])['bytes']))).convert('RGB')
    check('zoom does not change crop pixels',image2.size==im.size and image2.tobytes()==pix0)
    frame.locator('#rotate').click();frame.locator('#surface:not([aria-busy])').wait_for(timeout=10000)
    frame.locator('#insert').click();page.wait_for_function("document.querySelector('output').dataset.count==='3'")
    rot=Image.open(io.BytesIO(base64.b64decode(json.loads(info()['value'])['bytes']))).convert('RGB')
    check('rotated crop matches rotated source',abs(rot.width-im.height)<=1 and abs(rot.height-im.width)<=1 and rot.getpixel((2,2))==(0,255,0) and rot.getpixel((rot.width-3,2))==(255,0,0))
    frame.locator('#next').click();frame.locator('#surface:not([aria-busy])').wait_for(timeout=10000)
    check('adjacent pages stay rendered; next page has no prior box',frame.locator('canvas').count()==2 and not sel.is_visible() and frame.locator('#page').input_value()=='2' and frame.locator('#pageBitmap').get_attribute('aria-label')=='Page 2 of 2')
    frame.locator('#prev').click();frame.locator('#surface:not([aria-busy])').wait_for(timeout=10000)
    check('selection returns with original page',sel.is_visible());frame.locator('#fit').click();frame.locator('#surface:not([aria-busy])').wait_for(timeout=10000)
    frame.locator('#cropBody').focus();page.keyboard.press('ArrowRight');page.keyboard.press('Alt+Shift+p')
    page.locator('#board:focus').wait_for(timeout=6000);check('focus board shortcut',True)
    # Use genuine OS/browser automation events, not constructed DragEvent.
    box=frame.locator('#cropBody').bounding_box();start=(box['x']+box['width']*.32,box['y']+box['height']*.38)
    end=(200,min(start[1],525));
    frame.evaluate('''()=>{window.diag=[];for(const k of ['pointerdown','pointermove','pointerup','dragstart','dragend','dragover','drop'])document.addEventListener(k,e=>{if(k!=='pointermove'||window.diag.length<5)window.diag.push([k,e.target.id,e.clientX,e.clientY,e.defaultPrevented]);},true);}''')
    page.mouse.move(*start);page.mouse.down();page.mouse.move(start[0]-10,start[1],steps=4)
    page.mouse.move(*end,steps=22);page.mouse.move(end[0]+1,end[1]+1);page.mouse.up()
    try:page.wait_for_function("document.querySelector('output').dataset.count==='4'",timeout=8000)
    except:print('drag evidence',{k:v for k,v in info().items() if k!='value'},'coords',box,start,end,'frame',frame.evaluate('window.diag'),'page',page.locator('#board').bounding_box(),errors,blocked,file=sys.stderr);raise
    check('trusted cross-pane pointer drag delivers one crop after recipient hit test',bool(info().get('pointerReleased')) and 'dropped' not in info() and len(base64.b64decode(json.loads(info()['value'])['bytes']))>100)
    last=json.loads(info()['value']);check('drag remembers grab point',abs(last['anchorX']-.32)<.08 and abs(last['anchorY']-.38)<.08)
    frame.locator('#clear').click();check('clear removes persistent selection',not sel.is_visible())
    frame.locator('#select').click();sel.wait_for();page.keyboard.press('Enter');page.wait_for_function("document.querySelector('output').dataset.count==='5'")
    check('no remote document fetch or external PDF link activation',not blocked)
    check('no browser exceptions',not errors or print(errors,file=sys.stderr))
    # Four different handles work independently, including crossing the opposite bound.
    for key in ['ne','sw','nw','se']:
      h=frame.locator('.'+key);h.focus();before=sel.bounding_box();page.keyboard.press('Shift+ArrowRight');after=sel.bounding_box()
      check('keyboard resizes '+key,abs(before['width']-after['width'])>=5)
    n=info()['count'];body=frame.locator('#cropBody').bounding_box();a=(body['x']+body['width']*.5,body['y']+body['height']*.5)
    # End drag above/beside whiteboard and cancel with Escape; neither may release an image.
    drag(a,(200,6));page.wait_for_timeout(80);check('release outside active canvas sends no crop',info()['count']==n)
    page.mouse.move(*a);page.mouse.down();page.mouse.move(a[0]-18,a[1]);page.keyboard.press('Escape');page.mouse.move(180,250,steps=8);page.mouse.up();page.wait_for_timeout(80)
    check('Escape cancels an active drag',info()['count']==n)
    page.locator('#restricted').click();page.wait_for_function("document.querySelector('output').dataset.lastOpen==='restricted:false'")
    check('copy-restricted PDF renders without crop or insert',frame.locator('#pageBitmap').is_visible() and frame.locator('#select').is_disabled() and frame.locator('#insert').is_disabled())
    check('copy restrictions also disable text search',frame.locator('#find').is_disabled())
    page.locator('#protected').click();page.wait_for_function("!!document.querySelector('output').dataset.lastError")
    check('locked PDF fails closed without credential prompts','password-protected' in info()['lastError'] and frame.locator('#surface').is_hidden())
    page.locator('#replace').click();page.wait_for_function("document.querySelector('output').dataset.lastOpen==='replace:true'")
    check('switch document clears previous crop and state',not sel.is_visible() and frame.locator('#page').input_value()=='1')
    def expect_page(n):
      frame.wait_for_function('''n=>{const c=document.querySelector('#pageBitmap');
        return c?.parentNode.dataset.page===String(n)&&!c.parentNode.hasAttribute('aria-busy')&&
          document.querySelector('#page').value===String(n)}''',arg=n,timeout=10000)
    def jump(n):
      frame.locator('#page').fill(str(n));page.keyboard.press('Enter');expect_page(n)
    def new_fixture(name):
      page.locator('#'+name).click()
      page.wait_for_function("n=>document.querySelector('output').dataset.lastOpen===n+':true'",arg=name)
      expect_page(1)
    def resources():
      return frame.evaluate('''()=>{const cs=[...document.querySelectorAll('canvas')];
        return {pages:document.querySelectorAll('.pdfPage').length,bitmaps:cs.length,
          pixels:cs.reduce((a,c)=>a+c.width*c.height,0),max:Math.max(...cs.map(c=>Math.max(c.width,c.height)))}}''')
    def sample():
      return frame.locator('#pageBitmap').evaluate("c=>[...c.getContext('2d').getImageData(0,0,1,1).data].slice(0,3)")
    def top_offset():
      return frame.evaluate("""()=>{const b=document.querySelector('#surface').getBoundingClientRect();
        return (document.querySelector('#scroller').getBoundingClientRect().top+12-b.top)/b.height}""")

    def search(q):
      frame.locator('#findQuery').fill(q)
      frame.wait_for_function("()=>document.querySelector('#findCount').getAttribute('aria-busy')==='false'",timeout=15000)
      return frame.locator('#findCount').inner_text()
    def highlighted(n):
      expect_page(n)
      frame.wait_for_function('''()=>{const m=document.querySelector('#surface .pdfMatch');
        if(!m)return false;const a=m.getBoundingClientRect(),b=document.querySelector('#scroller').getBoundingClientRect();
        return a.top>=b.top-1&&a.bottom<=b.bottom+1&&a.left>=b.left-1&&a.right<=b.right+1;}''',timeout=5000)
      # A marker must actually cover ink, not merely land somewhere on a page.
      return frame.evaluate('''()=>{const c=document.querySelector('#pageBitmap'),b=c.getBoundingClientRect();
        return [...document.querySelectorAll('#surface .pdfMatch')].every(m=>{
          const a=m.getBoundingClientRect(),w=c.width/b.width,h=c.height/b.height;
          const d=c.getContext('2d').getImageData((a.left-b.left)*w,(a.top-b.top)*h,a.width*w,a.height*h).data;
          return d.some((v,i)=>i%4===0&&v<120);
        })}''')
    frame.locator('#find').click()
    check('image-only pages report missing text without OCR','No searchable text' in search('diagram'))
    new_fixture('searchable')
    frame.locator('#scroller').focus();page.keyboard.press('Control+f')
    frame.locator('#findQuery:focus').wait_for()
    check('case-insensitive counts include multiple hits per page and distant pages',
          search('quartz')=='1 / 4' and highlighted(3) and resources()['pages']<=6)
    x=frame.locator('.pdfMatch').evaluate('m=>m.getBoundingClientRect().left')
    page.keyboard.press('Enter')
    frame.locator('#findCount',has_text='2 / 4').wait_for()
    frame.wait_for_function("x=>document.querySelector('.pdfMatch')?.getBoundingClientRect().left>x",arg=x+5)
    check('Enter reaches second occurrence on same page',highlighted(3))
    frame.locator('#findNext').click();check('next result jumps across evicted pages',highlighted(23))
    frame.locator('#findNext').click();check('intrinsically rotated result covers ink',highlighted(24))
    frame.locator('#findNext').click();check('forward navigation wraps to the first hit',highlighted(3))
    frame.locator('#findQuery').focus();page.keyboard.press('Shift+Enter')
    check('Shift+Enter wraps to last hit',highlighted(24))
    for _ in range(2):
      frame.locator('#findNext').click();assert highlighted(3)
      frame.locator('#findPrev').click();assert highlighted(24)
    check('repeated next and previous wrap across document ends',frame.locator('#findCount').inner_text()=='4 / 4')
    frame.locator('#findNext').click();expect_page(3)
    if evidence:page.locator('#panel').screenshot(path=str(folder/'pdf-find-first.png'))
    for step,key in enumerate(['plus','plus','plus','rotate','rotate','fit'],1):
      old=frame.locator('#pageBitmap').element_handle()
      frame.locator('#'+key).click()
      frame.wait_for_function("c=>!c.isConnected",arg=old);old.dispose()
      check('highlight on ink after '+key+' step '+str(step),highlighted(3))
    page.set_viewport_size({'width':704,'height':650})
    frame.wait_for_function("()=>document.getElementById('pageBitmap')?.clientWidth<345")
    check('narrow viewer keeps match on screen',highlighted(3) and frame.evaluate('document.body.scrollWidth<=innerWidth'))
    if evidence:page.locator('#panel').screenshot(path=str(folder/'pdf-find-rotated.png'))
    for _ in range(2):
      frame.locator('#rotate').click();frame.wait_for_function("()=>document.querySelector('#pageBitmap')&&!document.querySelector('#surface[aria-busy]')")
    assert highlighted(3)
    if evidence:page.locator('#panel').screenshot(path=str(folder/'pdf-find.png'))
    page.set_viewport_size({'width':1100,'height':650})
    frame.wait_for_function("()=>document.getElementById('pageBitmap')?.clientWidth>480")
    check('phrase across PDF font runs',search('polarization')=='1 / 1' and highlighted(14) and frame.locator('.pdfMatch').count()>=2)
    for direction in ['findNext','findPrev']*2:
      jump(1)
      frame.locator('#'+direction).click()
      assert highlighted(14) and frame.locator('.pdfMatch').count()==2
    check('repeated next and previous on a single result return to its page',frame.locator('#findCount').inner_text()=='1 / 1')
    if evidence:page.locator('#panel').screenshot(path=str(folder/'pdf-find-phrase.png'))
    check('decomposed accent and sharp s',search('Cafe\u0301 STRASSE')=='1 / 1' and highlighted(14))
    check('no matches clears marks and navigation',search('missing')=='No matches' and frame.locator('.pdfMatch').count()==0 and frame.locator('#findNext').is_disabled())
    page.keyboard.press('Escape')
    check('Escape closes and discards search',frame.locator('#findBar').is_hidden() and not frame.locator('#findQuery').input_value())
    new_fixture('mixed')
    frame.locator('#find').click()
    check('malformed page is counted separately','1 page skipped' in search('missing'))
    frame.locator('#findClose').click()
    frame.locator('[data-page="2"] canvas').wait_for()
    page.mouse.move(740,310);page.mouse.wheel(0,550);expect_page(2)
    bounds=frame.locator('#surface').bounding_box()
    check('wheel updates page, mixed dimensions and colour',abs(bounds['width']/bounds['height']-2.4)<.01 and sample()==[0,255,0])
    if evidence:page.locator('#panel').screenshot(path=str(folder/'mixed-size-scroll.png'))
    # Begin on a different visible page than the toolbar shows. Pull the crop
    # past its bottom edge. Only that page, with no gap or neighbour, may export.
    red=frame.locator('[data-page="1"]').bounding_box()
    a=(red['x']+80,red['y']+red['height']-45)
    drag(a,(a[0]+105,a[1]+120))
    sel_rect=sel.bounding_box()
    check('gesture pins the clicked page and clips at its edge',frame.locator('#page').input_value()=='1' and abs(sel_rect['y']+sel_rect['height']-red['y']-red['height'])<2)
    frame.locator('#insert').click();page.wait_for_function("document.querySelector('output').dataset.count==='6'")
    red_image=Image.open(io.BytesIO(base64.b64decode(json.loads(info()['value'])['bytes']))).convert('RGB')
    check('no pixels from adjacent page reach canvas',red_image.getpixel((5,red_image.height-3))==(255,0,0))
    previous=frame.locator('#pageBitmap').element_handle()
    jump(257)
    check('jump evicts canvas and frees backing store',previous.evaluate('c=>!c.isConnected&&c.width===1&&c.height===1') and resources()['pages']<=6)
    previous.dispose()
    jump(1);check('return from eviction restores right page and crop',sel.is_visible() and sample()==[255,0,0])
    frame.locator('#scroller').focus();page.keyboard.press('PageDown');expect_page(2)
    page.keyboard.press('PageUp');expect_page(1)
    check('Page Up and Page Down follow document pages',sel.is_visible())
    frame.locator('#page').fill('117')
    page.mouse.move(760,300);page.mouse.wheel(0,555)
    frame.locator('#surface[data-page="2"]').wait_for()
    check('scroll keeps an unfinished page-number edit',frame.locator('#page').input_value()=='117')
    page.keyboard.press('Enter');expect_page(117)
    page.mouse.move(780,330);page.mouse.wheel(0,158)
    frame.wait_for_function('''()=>document.querySelector('#surface').getBoundingClientRect().top<0''')
    position=top_offset();frame.locator('#plus').click();expect_page(117)
    check('zoom preserves the reading position',abs(top_offset()-position)<.01)
    frame.locator('#fit').click();expect_page(117)
    page.set_viewport_size({'width':960,'height':650})
    frame.wait_for_function('''()=>document.querySelector('#pageBitmap')?.clientWidth<470''')
    check('split resize reflows around the current page',frame.locator('#page').input_value()=='117' and abs(top_offset()-position)<.01)
    page.set_viewport_size({'width':1100,'height':650})
    frame.wait_for_function('''()=>document.querySelector('#pageBitmap')?.clientWidth>480''')
    frame.locator('#page').fill('128');page.keyboard.press('Enter')
    frame.locator('#surface[data-error]').wait_for()
    check('malformed dimensions disable cropping just on the failed page',frame.locator('#select').is_disabled() and frame.locator('#pageBitmap').count()==0)
    frame.locator('#next').click();expect_page(129)
    check('can continue past failed page',sample()==[0,0,255] and frame.locator('#select').is_enabled())
    # Queue changes faster than a render can complete. Verify final state only.
    frame.evaluate('''()=>{for(let i=0;i<20;i++){
      const el=document.querySelector('#page');el.value=10+i*7;el.dispatchEvent(new Event('change'));
      document.querySelector(i%2?'#fit':'#plus').click();
      document.querySelector('#rotate').click();
    }}''')
    expect_page(143)
    check('rapid zoom, rotation and navigation discard stale bitmaps',sample()==[0,255,0] and frame.locator('#pageBitmap').count()==1 and resources()['pages']<=6)
    new_fixture('thin');jump(55)
    frame.wait_for_function("()=>!document.querySelector('.pdfPage[aria-busy]')")
    thin=resources()
    check('thin sheets keep the live window bounded',10<=thin['bitmaps']<=15 and thin['pixels']<=20000000 and thin['max']<=3072)
    jump(53)
    frame.wait_for_function("()=>!document.querySelector('.pdfPage[aria-busy]')")
    labels=frame.locator('#scroller').get_by_role('img').evaluate_all("cs=>cs.map(c=>c.getAttribute('aria-label'))")
    check('backward jump keeps page images in reading order for screen readers',
          len(labels)>=10 and labels==[f'Page {i} of 109' for i in range(52,52+len(labels))])
    new_fixture('tall')
    jump(2101);check('deep jump beyond the browser CSS height limit',sample()==[255,0,0] and frame.locator('#next').is_disabled() and resources()['pages']<=4)
    jump(1075);before=top_offset()
    page.mouse.move(740,310);page.mouse.wheel(0,187)
    frame.wait_for_function("()=>document.querySelector('#surface').getBoundingClientRect().top<0")
    check('large-document wheel motion is pixel accurate',abs((top_offset()-before)*16384-187)<2)
    frame.locator('#scroller').focus();page.keyboard.press('End');expect_page(2101)
    page.keyboard.press('Home');expect_page(1)
    check('Home and End reach the whole long document',resources()['pages']<=4)
    jump(2100)
    page.keyboard.down('Space')
    try:drag((810,475),(810,195))
    finally:page.keyboard.up('Space')
    frame.wait_for_function("()=>document.querySelector('#surface').getBoundingClientRect().top<0")
    check('Space drag pans within the penultimate page rather than selecting a crop',abs(top_offset()*16384-280)<2 and not sel.is_visible() and frame.locator('#page').input_value()=='2100')
    frame.locator('#find').click()
    frame.locator('#findQuery').fill('first');page.keyboard.press('Enter')
    frame.locator('#findCount[aria-busy=true]').wait_for()
    frame.locator('#findQuery').fill('last');page.keyboard.press('Enter')
    frame.locator('#findCount[aria-busy=true]').wait_for()
    page.locator('#race').click()
    page.wait_for_function("document.querySelector('output').dataset.lastOpen==='winner:true'")
    expect_page(1)
    check('superseded open cannot leak permission state or stale pages',frame.locator('#count').inner_text()=='/ 2' and frame.locator('#select').is_enabled() and not sel.is_visible())
    check('superseded query and document discard text, counts and highlights',frame.locator('#findBar').is_hidden() and not frame.locator('#findQuery').input_value() and not frame.locator('#findCount').inner_text() and not frame.locator('.pdfMatch').count())
    page.locator('#broken').click()
    page.wait_for_function("document.querySelector('output').dataset.failed==='broken'")
    check('invalid document removes every previous bitmap',frame.locator('canvas').count()==0 and frame.locator('#select').is_disabled() and frame.locator('#placeholder').is_visible())
    check('no browser errors or external requests after stress tests',not errors and not blocked or print(errors,blocked,file=sys.stderr))
    # An OOPIF can be gone from the DOM one protocol turn before Playwright
    # receives its frame-detached event. Require both observations.
    with page.expect_event('framedetached',predicate=lambda item:item==frame,timeout=5000):
      frame.locator('#close').click()
      page.wait_for_function("document.querySelector('output').dataset.closed==='yes'")
    check('close removes PDF frame',frame.is_detached() and len(page.frames)==1 and page.locator('#panel iframe').count()==0)
    ctx.close()
    if evidence:(folder/'result.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))
if __name__=='__main__':main()
