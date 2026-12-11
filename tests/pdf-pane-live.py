"""Synthetic-only PDF viewer test. REV_CHROMIUM may point to full Chrome for Testing.
Uses a disposable profile and generated two-page PDF. In component mode only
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
 for(const [id,name,data] of [['restricted','Copy-restricted.pdf','RESTRICTEDDATA'],['protected','Locked.pdf','LOCKEDDATA'],['replace','Replacement.pdf',DATA]]){
   document.getElementById(id).onclick=async()=>{try{const r=await open(name,data);out.dataset.lastOpen=id+':'+r.canCrop;}catch(e){out.dataset.lastError=String(e.message||e);}};
 }
 await open('Synthetic color quadrants.pdf',DATA);out.dataset.ready='yes';
 }catch(e){failed(e);}};
})()""".replace('RAWDATA',raw).replace('RESTRICTEDDATA',read_only).replace('LOCKEDDATA',locked)
html="""<!doctype html><meta charset=utf-8><style>body{margin:0;display:flex;width:100vw;height:100vh;font:16px system-ui}#left{width:50%;display:flex;flex-direction:column}#board{flex:1;background:#f1f4fc;padding:30px}#panel{width:50%;height:100%}</style><section id=left><button id=open>Open synthetic PDF</button><div id=board tabindex=0>Drop test whiteboard</div><section><button id=rename>Rename reference</button><button id=restricted>Copy-restricted PDF</button><button id=protected>Password-locked PDF</button><button id=replace>Replace reference</button></section><output></output></section><article id=panel></article>"""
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
    check('only current page rasterized; next page has no prior box',frame.locator('canvas').count()==1 and not sel.is_visible() and frame.locator('#page').input_value()=='2')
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
    page.locator('#protected').click();page.wait_for_function("!!document.querySelector('output').dataset.lastError")
    check('locked PDF fails closed without credential prompts','password-protected' in info()['lastError'] and frame.locator('#surface').is_hidden())
    page.locator('#replace').click();page.wait_for_function("document.querySelector('output').dataset.lastOpen==='replace:true'")
    check('switch document clears previous crop and state',not sel.is_visible() and frame.locator('#page').input_value()=='1')
    frame.locator('#close').click();page.wait_for_function("document.querySelector('output').dataset.closed==='yes'");check('close removes PDF frame',len(page.frames)==1)
    ctx.close()
    if evidence:(folder/'result.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))
if __name__=='__main__':main()
