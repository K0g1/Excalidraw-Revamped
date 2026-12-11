#!/usr/bin/env python3
"""Offline user-gesture export component. Shipping UI, cross-site native renderer, downloaded bytes.
Only the host's drawing snapshot, preference store, and extension URL are fixtures. No OS/MV3 claims.
Usage: python tests/export-browser.py --browser /tmp/chromium --output /tmp/export-proof
"""
import argparse,base64,hashlib,io,json,mimetypes,os,re,time
from pathlib import Path
from urllib.parse import urlparse,unquote
from xml.etree import ElementTree as ET
from PIL import Image
from playwright.sync_api import sync_playwright
import fitz
HERE=Path(__file__).resolve().parents[1]/'extension'
HOST="https://excalidraw.com";FRAME="https://offline-export.test"
HTML="""<!doctype html><meta charset=utf-8><main id=h></main><button id=launch>Export drawing</button>"""
BOOT="""(input)=>{
window.chrome={runtime:{getURL:p=>ORIGIN+'/'+p}};window.scene=input;window.pref=undefined;window.valid=true;
const sh=document.querySelector('#h').attachShadow({mode:'open'});
const node=(tag,cls,t)=>{const e=document.createElement(tag);e.className=cls||'';if(t!=null)e.textContent=t;return e;};
const btn=(name,cb)=>{const el=node('button','',name);el.onclick=e=>{if(e.isTrusted)cb(e)};return el;};
const dialog=(title,build)=>new Promise(resolve=>{const c=node('section');c.setAttribute('role','dialog');c.setAttribute('aria-label',title);sh.append(c);build(c,v=>{c.remove();resolve(v)});});
document.querySelector('#launch').onclick=e=>{if(e.isTrusted)RevExportUI.open({sh,dialog,node,btn,loadPrefs:()=>window.pref,savePrefs:v=>window.pref=v,scene:()=>window.hold?new Promise(r=>window.finishScene=()=>r(window.scene)):window.scene,valid:()=>window.valid,stem:'Sample board',notify:()=>{}});};
}""".replace('ORIGIN',repr(FRAME))
def obj(typ,id,x,y,w,h,**extras):
 return dict(type=typ,id=id,x=x,y=y,width=w,height=h,angle=0,strokeColor='#112233',backgroundColor='transparent',fillStyle='solid',strokeWidth=2,strokeStyle='solid',roughness=0,opacity=100,groupIds=[],frameId=None,roundness=None,seed=17,version=1,versionNonce=1,isDeleted=False,boundElements=None,updated=1,link=None,locked=False,**extras)
def fixture():
 im=Image.new('RGB',(40,30),'#ee0011');pix=im.load()
 for y in range(30):
  for x in range(20,40):pix[x,y]=(0,180,40)
 b=io.BytesIO();im.save(b,format='PNG');url='data:image/png;base64,'+base64.b64encode(b.getvalue()).decode()
 text='Notes A & B\u00a0café'
 return dict(type='excalidraw',version=2,appState=dict(viewBackgroundColor='#f7f1df'),elements=[
  obj('rectangle','border',-20,-10,300,150),obj('text','t',20,5,185,25,text=text,originalText=text,fontSize=20,fontFamily=1,textAlign='left',verticalAlign='top',containerId=None,lineHeight=1.25,autoResize=True),
  obj('image','a',40,58,100,75,fileId='img',scale=[1,1],status='saved',crop=None),
 ],files={'img':dict(id='img',mimeType='image/png',created=1,dataURL=url)})
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--browser',default=os.environ.get('CHROMIUM','/tmp/chromium'));ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();a.output.mkdir(parents=True,exist_ok=True)
 findings={};extra=[];err=[]
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--site-per-process','--disable-dev-shm-usage'])
  context=b.new_context(accept_downloads=True)
  if os.environ.get('EXR_EXPORT_TRACE'):
   context.add_init_script('''(()=>{const trace=(...a)=>console.warn('TRACE',location.host,...a);window.addEventListener('message',e=>trace('recv',e.data?.kind||'?'));for(const [proto,k] of [[MessagePort.prototype,'postMessage'],[Window.prototype,'postMessage'],[HTMLImageElement.prototype,'decode'],[FontFaceSet.prototype,'load'],[FontFace.prototype,'load'],[HTMLCanvasElement.prototype,'toBlob']]) {const o=proto[k];proto[k]=function(...a){trace(k,k==='postMessage'?(a[0]?.kind||Object.keys(a[0]||{}).join('/')):'');const j=o.apply(this,a);if(j?.then)j.then(()=>trace(k,'done'),e=>trace(k,'error',String(e)));return j;};}})()''')
  pg=context.new_page()
  def route(r):
   u=urlparse(r.request.url)
   if u.netloc=='excalidraw.com' and u.path=='/':return r.fulfill(body=HTML,content_type='text/html')
   if u.netloc=='offline-export.test' and u.scheme=='https':
    f=(HERE/unquote(u.path[1:])).resolve()
    if f.is_relative_to(HERE) and f.is_file():return r.fulfill(path=f,content_type={'.js':'text/javascript','.mjs':'text/javascript','.woff2':'font/woff2','.wasm':'application/wasm'}.get(f.suffix,mimetypes.guess_type(str(f))[0] or 'application/octet-stream'))
   extra.append(r.request.url);r.abort()
  context.route('**/*',route);pg.on('pageerror',lambda e:(err.append(str(e)),print('PAGE ERROR',e,flush=True)));pg.on('console',lambda m: print(m.type,m.text[:350],flush=True) if m.type in ('error','warning') else None)
  pg.goto(HOST+'/');pg.add_script_tag(content=(HERE/'export-policy.js').read_text());pg.add_script_tag(content=(HERE/'export-ui.js').read_text());f=fixture();pg.evaluate(BOOT,f);top=pg.get_by_role('button',name='Export drawing')
  def open_format(fmt):
   top.click();pg.get_by_label('Format',exact=True).select_option(fmt,timeout=5000)
  def save(fmt):
   with pg.expect_download(timeout=40000) as d:
    pg.get_by_role('button',name='Download').click()
    for i in range(300):
     statuses=pg.get_by_role('status').all_inner_texts()
     if not statuses:break
     status=statuses[0]
     if status and status!='Preparing download…':raise AssertionError(status)
     pg.wait_for_timeout(100)
   down=d.value;assert down.suggested_filename=='Sample board.'+fmt
   path=a.output/down.suggested_filename;down.save_as(path);return path
  open_format('png');pg.get_by_label('Long edge (px)').fill('1024');pg.get_by_label('Transparent background').check();png=save('png')
  im=Image.open(png).convert('RGBA');assert max(im.size)==1024 and im.width>im.height; cs=im.get_flattened_data();counts=[sum(p[0]>200 and p[1]<40 and p[2]<70 for p in cs),sum(p[1]>130 and p[0]<50 and p[2]<90 for p in cs)];assert min(counts)>8000,counts;assert im.getpixel((0,0))[3]==0
  findings['png']={'dimensions':im.size,'imageColorPixelCounts':counts,'transparentCorner':True}
  open_format('svg');assert pg.get_by_label('Transparent background').is_checked();svg=save('svg');src=svg.read_text();root=ET.fromstring(src);assert any(t.tag.endswith('path') for t in root.iter());ts=''.join(t.text or '' for t in root.iter() if t.tag.endswith('text'));assert 'Notes A & B\u00a0café' in ts,repr(ts);assert 'data:image/png;base64' in src and '@font-face' in src and re.search(r'data:(?:font/woff2|application/(?:font-woff|octet-stream))',src),src[:700];assert 'payload-start' not in src
  findings['svg']={'validXML':True,'text':ts,'paths':sum(t.tag.endswith('path') for t in root.iter()),'embeddedImage':True,'embeddedFont':True,'bounds':root.get('viewBox')}
  open_format('pdf');pg.get_by_label('Print resolution').select_option('150');pdf=save('pdf');d=fitz.open(pdf);assert len(d)==1;page=d[0];assert abs(max(page.rect.width,page.rect.height)-792)<.01;imgs=page.get_images(full=True);assert len(imgs)==1 and max(imgs[0][2:4])==1650,pdf;pix=page.get_pixmap();pi=Image.frombytes('RGB',[pix.width,pix.height],pix.samples);rgb=list(pi.get_flattened_data());assert sum(p[0]>200 and p[1]<40 for p in rgb)>5000
  findings['pdf']={'pages':1,'points':[page.rect.width,page.rect.height],'raster':list(imgs[0][2:4]),'renderedBy':'MuPDF'};pi.save(a.output/'pdf-preview.png')
  # Non-mutation and cancel, invalid scene, oversize allocation, bad image.
  assert pg.evaluate('scene')==f;open_format('png');pg.get_by_role('button',name='Cancel').click();assert not pg.get_by_role('dialog').count();findings['cancelAndOriginal']=True
  for label,val,pattern in [('empty',dict(elements=[],files={}),r'empty'),('damagedImage',{**f,'files':{'img':{**f['files']['img'],'dataURL':'data:image/png;base64,aGVsbG8='}}},r'image could not'),('unsupported',{**f,'elements':[{**f['elements'][0],'type':'iframe'}]},r'unsupported')]:
   pg.evaluate('(s)=>window.scene=s',val);open_format('png');pg.get_by_role('button',name='Download').click();pg.get_by_role('status').filter(has_text=re.compile(pattern,re.I)).wait_for(timeout=12000);pg.get_by_role('button',name='Cancel').click();findings[label]='refused'
  pg.evaluate('(s)=>window.scene=s',{**f,'elements':[{**f['elements'][0],'width':200,'height':200}]});open_format('png');pg.get_by_label('Long edge (px)').fill('8192');pg.get_by_role('button',name='Download').click();pg.get_by_role('status').filter(has_text=re.compile('megapixel')).wait_for(timeout=12000);findings['oversized']='refused';pg.get_by_role('button',name='Cancel').click()
  # Cancel during a pending read of the board, not just before Download.
  late=[]
  pg.on('download',lambda d:late.append(d.suggested_filename));pg.evaluate('window.hold=true')
  open_format('png');pg.get_by_role('button',name='Download').click();pg.get_by_role('status').filter(has_text='Preparing').wait_for()
  pg.get_by_role('button',name='Cancel').click();pg.evaluate('window.finishScene();window.hold=false');pg.wait_for_timeout(150)
  assert not late and not pg.get_by_role('dialog').count();findings['cancelPendingRead']='no download'
  # A changed pane identifier must not export the now-active scene under an old name.
  open_format('png');pg.evaluate('window.valid=false');pg.get_by_role('button',name='Download').click()
  pg.get_by_role('status').filter(has_text='active drawing changed').wait_for();pg.get_by_role('button',name='Cancel').click()
  assert not late;pg.evaluate('window.valid=true');findings['changedDrawing']='refused'
  # Preserve CJK text and attach only matching offline WOFF2 ranges. Helvetica
  # retains priority over its metric-compatible packaged fallback.
  mixed={**f,'elements':[{**f['elements'][1],'fontFamily':2,'text':'ABC','originalText':'ABC'},
       {**f['elements'][1],'id':'cjk','y':42,'fontFamily':5,'text':'ABC 中文','originalText':'ABC 中文'}]}
  pg.evaluate('(s)=>window.scene=s',mixed);open_format('svg');multi=save('svg').read_text()
  assert all(t in multi for t in ['font-family:"Excalifont"','font-family:"Xiaolai"','font-family:"Liberation Sans"','Helvetica, Liberation Sans'])
  findings['portableFonts']=['Excalifont','Xiaolai','Helvetica fallback'];(a.output/'font-sample.svg').write_text(multi)
  # A referenced static asset is allowed. Any outside asset must not be loaded
  # (even if embedded in an SVG). Do not replace it with an empty placeholder.
  def withsvg(body):
   return {**f,'files':{'img':{'id':'img','mimeType':'image/svg+xml','dataURL':'data:image/svg+xml;base64,'+base64.b64encode(body.encode()).decode()}}}
  safe='<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><circle cx="15" cy="15" r="12" fill="red"/></svg>'
  pg.evaluate('(s)=>window.scene=s',withsvg(safe));open_format('svg');assert 'data:image/svg+xml' in save('svg').read_text()
  pg.evaluate('(s)=>window.scene=s',withsvg('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><image href="https://external.invalid/photo.png"/></svg>'))
  open_format('svg');pg.get_by_role('button',name='Download').click();pg.get_by_role('status').filter(has_text='external').wait_for(timeout=12000)
  pg.get_by_role('button',name='Cancel').click();findings['externalAsset']='refused before fetch';findings['embeddedStaticSVG']='preserved'
  assert not extra,extra;assert not err,err;findings['unapprovedNetworkRequests']=len(extra);b.close()
 print(json.dumps(findings,indent=2));(a.output/'export-proof.json').write_text(json.dumps(findings,indent=2))
if __name__=='__main__':main()
