#!/usr/bin/env python3
"""Extra *component* test: run installed capture assertions (same chart / DPR2 / pointer path)
offline against the bundled real Excalidraw editor and real PDF.js. The host page, private
message authorization and workspace storage are fixtures. No MV3, OS or hosted-site claim.
"""
import argparse, base64, hashlib, importlib.util, json, mimetypes, os, sys, tempfile
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.sync_api import sync_playwright
HERE=Path(__file__).resolve().parent;root=HERE.parents[1];src=root/'extension'
def module(name,path):
    s=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
L=module('pdf_installed_oracle',HERE/'pdf-live.py')
# Reuse only the publicly bundled secondary Excalidraw boot document. Add an
# isolated fake workspace, not a patched editor, parser, rasterizer or app.
host=module('pdf_offline_html',HERE.parent/'pdf-board-browser.py').HTML
origin='https://reference.test'
class Offline(L.Driver):
    def setup_fixture(self):
        pg=self.pg;pg.goto('https://excalidraw.com/',wait_until='domcontentloaded');L.base.await_native(pg)
        # Real page adapter in main world; workspace UI in its own isolated world, as shipped.
        for s in ['editor-core.js','editor-main.js']:pg.evaluate((src/s).read_text())
        cdp=pg.context.new_cdp_session(pg);fid=cdp.send('Page.getFrameTree')['frameTree']['frame']['id']
        cid=cdp.send('Page.createIsolatedWorld',{'frameId':fid,'worldName':'component-fixture'})['executionContextId']
        def iv(code):
            res=cdp.send('Runtime.evaluate',{'contextId':cid,'expression':code,'awaitPromise':True,'returnByValue':True})
            if res.get('exceptionDetails'):raise RuntimeError(res['exceptionDetails'].get('exception',{}).get('description','fixture failure'))
            return res['result'].get('value')
        init="""(()=>{globalThis.chrome??={};chrome.runtime={getURL:p=>"https://reference.test/"+p,sendMessage:async m=>m.op==='mint'?{ok:true,token:'a'.repeat(64)}:{}};
          chrome.storage={local:{get:async()=>({}),set:async()=>{}},onChanged:{addListener(){}}};
          const b={name:'Alpha.excalidraw',path:'Alpha.excalidraw',kind:'file',fileType:'board'},p={name:'Review grid.pdf',path:'Review grid.pdf',kind:'file',fileType:'pdf'};
          const file=async()=>await (await fetch('/__test-file')).json();
          const read=k=>JSON.parse(sessionStorage.getItem('test:'+k)||'null'),set=(k,v)=>sessionStorage.setItem('test:'+k,JSON.stringify(v));
          const w={activeId:'qa',activeName:'Disposable',permission:async()=>'granted',workspaces:async()=>[],list:async()=>[b],listEntries:async()=>[b,p],entryInfo:async path=>[b,p].find(e=>e.path===path),
            getMeta:async(k,d)=>read(k)??d,setMeta:async(k,v)=>set(k,v),read:async path=>{if(path!==b.path)throw Error('test: not a board');return file();},getDraft:async()=>null,changed:async()=>false,
            readPdf:async path=>{if(path!==p.path)throw Error('test: unknown PDF');return Uint8Array.from(atob(DATA),c=>c.charCodeAt(0));},
            save:async(path,scene,revision)=>{if(path!==b.path)throw Error('test: not a board');const r=await fetch('/__test-file',{method:'POST',body:JSON.stringify({scene,revision})});if(!r.ok)throw Error('test: conflict');return r.json();}
          };globalThis.RevWorkspace={open:async()=>w};})()""".replace('atob(DATA)','atob('+json.dumps(base64.b64encode(L.F.pdf()).decode())+')')
        iv(init)
        for s in ['editor.js','keyboard.js','ui-theme.js','settings-studio.js','editor-crop.js','pdf-pane-client.js','app.js']:
            content=((self.args.pdf_overlay or src)/s if s in ('pdf-pane-client.js','app.js') else src/s).read_text();iv(content)
        pg.add_style_tag(content=(src/'styles.css').read_text());self.ax=L.Ax(pg)
        self.ax.find('Alpha','treeitem',14,True);cdp.detach()
    def startup(self):
        self.extid='fixture-not-installed';self.setup_fixture();L.base.opened(self.pg,self.ax,self.folder,'Alpha')
        return {'fixture':'bundled native editor + PDF.js; workspace and extension runtime are mocks'}
    def source(self,chart=L.CHART):
        L.row(self.pg,self.ax,chart)
        def found():
            self.pg.wait_for_timeout(45)
            f=next((f for f in self.pg.frames if f.url==origin+'/pdf-pane.html'),None)
            return f if f and f.locator('#select').is_enabled() and f.locator('#surface').is_visible() else None
        frame=L.eventually(found,22)
        c=self.pg.context.new_cdp_session(self.pg)
        try:
            targets=[i['type'] for i in c.send('Target.getTargets')['targetInfos'] if i.get('url')==frame.url]
            self.r.metadata['viewerIsOutOfProcess']='iframe' in targets;self.r.metadata['viewerTargetTypes']=targets;self.r.flush()
        finally:c.detach()
        if self.args.site_isolation:assert self.r.metadata['viewerIsOutOfProcess'],'Requested OOPIF not established'
        return frame
    def reload(self):self.setup_fixture()
    def case(self,k,fn):
        # Never record an installed, fresh stock-host or genuine grant status from a fixture.
        if k in ('reopen_in_unmodified_excalidraw','local_parser_and_unrelated_files'):return
        L.receipt_run(self.r,'component_'+('workspace' if k=='installed_pdf_workspace' else k),fn)

def main():
    cli=argparse.ArgumentParser(description=__doc__);cli.add_argument('--browser',required=True);cli.add_argument('--output',type=Path,required=True);cli.add_argument('--site-isolation',action='store_true');cli.add_argument('--pdf-overlay',type=Path,help='Read only the two PDF scripts and their app.js bridge from the staged directory');a=cli.parse_args()
    a.output.mkdir(parents=True,exist_ok=True);r=L.Report(a.output);r.metadata.update(mode='offline mocked workspace/auth; not installed or real filesystem API',devicePixelRatio=2)
    names=('pdf-pane-client.js','pdf-pane.mjs','app.js')
    picked={name:(a.pdf_overlay or src).resolve()/name for name in names}
    r.metadata['pdfScriptSHA256']={k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in picked.items()}
    with tempfile.TemporaryDirectory(prefix='exr-independent-') as t,sync_playwright() as play:
        tmp=Path(t);folder=tmp/'boards';folder.mkdir();alpha=folder/'Alpha.excalidraw';L.base.render(alpha,L.board());rev=['1'];outside=[]
        argv=['--disable-dev-shm-usage']+(['--site-per-process','--isolate-origins=https://reference.test'] if a.site_isolation else [])
        br=play.chromium.launch(headless=True,executable_path=a.browser,args=argv)
        ctx=br.new_context(viewport={'width':1440,'height':940},device_scale_factor=2)
        def serve(rt):
            u=urlsplit(rt.request.url)
            if u.hostname not in ('excalidraw.com','reference.test'):outside.append(u.hostname);return rt.abort()
            if u.hostname=='excalidraw.com' and u.path=='/':return rt.fulfill(content_type='text/html',body=host)
            if u.hostname=='excalidraw.com' and u.path=='/__test-file':
                if rt.request.method=='POST':
                    q=rt.request.post_data_json
                    if q['revision']!=rev[0]:return rt.fulfill(status=409,body='conflict')
                    assert q['scene']['type']=='excalidraw';L.base.render(alpha,q['scene']);rev[0]=str(int(rev[0])+1);return rt.fulfill(json={'revision':rev[0]})
                return rt.fulfill(json={'revision':rev[0],'scene':L.read(alpha)})
            name=unquote(u.path.lstrip('/'))
            f=picked.get(name,(src/name).resolve())
            if (name not in picked and not f.is_relative_to(src.resolve())) or not f.is_file():return rt.abort()
            return rt.fulfill(content_type='text/javascript' if f.suffix in ('.js','.mjs') else mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes())
        ctx.route('**/*',serve);ctx.add_init_script("if(location.hostname==='reference.test'){globalThis.chrome??={};chrome.runtime={sendMessage:async m=>({ok:m.op==='claim'&&m.token==='a'.repeat(64)})};}")
        p=ctx.new_page();p.set_default_timeout(8500);d=Offline(r,p,folder,tmp,None,play,{},a)
        def failure(k):
            d.snap('failure-'+k);return {'nativeView': L.view(p),'PDFFrame':bool(getattr(d,'f',None)),'trees':d.ax.names(['treeitem'])[:6]}
        r.onfailure=failure
        try:d.capture();assert not outside,outside
        finally:br.close()
    r.metadata['unexpectedExternalRequests']=outside;r.flush()
if __name__=='__main__':main()
