"""Offline browser test: pinned native editor, production workspace shell, real keyboard
input. Workspace and preference storage are fixtures, not installed-extension proof."""
import argparse,hashlib,importlib.util,json,mimetypes,pathlib,time,urllib.parse
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
def load(path,name):
    spec=importlib.util.spec_from_file_location(name,path);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--browser',required=True);parser.add_argument('--out',type=pathlib.Path,required=True);args=parser.parse_args();out=args.out;out.mkdir(parents=True,exist_ok=True)
    ui=load(ROOT/'tests/ui_browser.py','ui');native=load(ROOT/'tests/pdf-board-browser.py','host');ext=(ROOT/'extension').resolve()
    # In the offline fixture the bundled native editor mounts where the hosted editor
    # normally lives. The host keeps the port only to seed a test drawing and switch
    # native light/dark. No changes are made to its production renderer.
    html=native.HTML.replace('window.postMessage({kind:',"""window.qaCall=(op,value)=>new Promise((resolve,reject)=>{const id=++window.qaSeq;const handler=e=>{if(e.data.id!==id)return;c.port1.removeEventListener("message",handler);if(e.data.ok)resolve(e.data.result);else reject(Error(e.data.error));};c.port1.addEventListener("message",handler);c.port1.start();c.port1.postMessage({id,op,value});});window.qaSeq=0;window.postMessage({kind:""")
    def serve(r):
        u=urllib.parse.urlsplit(r.request.url)
        if u.hostname!='excalidraw.com':return r.abort()
        if u.path=='/':return r.fulfill(content_type='text/html',body=html)
        t=(ext/urllib.parse.unquote(u.path).lstrip('/')).resolve()
        if not t.is_relative_to(ext) or not t.is_file():return r.abort()
        return r.fulfill(content_type='text/javascript' if t.suffix in ['.mjs','.js'] else mimetypes.guess_type(t.name)[0] or 'application/octet-stream',body=t.read_bytes())
    passed=[];runtime_errors=[]
    def ok(name,data=None):passed.append({'check':name,'evidence':data});print('PASS',name,data or '',flush=True)
    def wait(f,sec=6):
        end=time.monotonic()+sec
        while time.monotonic()<end:
            try:
                v=f()
                if v:return v
            except Exception:pass
            pg.wait_for_timeout(40)
        raise AssertionError('timed out waiting for expected interface state')
    with sync_playwright() as pw:
        br=pw.chromium.launch(executable_path=args.browser,headless=True,args=['--disable-dev-shm-usage'])
        ctx=br.new_context(viewport={'width':1300,'height':800},device_scale_factor=1,color_scheme='light')
        ctx.route('**/*',serve);pg=ctx.new_page();pg.on('pageerror',lambda e:runtime_errors.append(str(e)))
        pg.goto('https://excalidraw.com/',wait_until='domcontentloaded');pg.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=24000)
        cdp=ctx.new_cdp_session(pg)
        def inject():
            fid=cdp.send('Page.getFrameTree')['frameTree']['frame']['id'];cid=cdp.send('Page.createIsolatedWorld',{'frameId':fid,'worldName':'appearance component'})['executionContextId']
            def ev(s):
                r=cdp.send('Runtime.evaluate',{'contextId':cid,'expression':s,'returnByValue':True,'awaitPromise':True})
                if 'exceptionDetails' in r:raise RuntimeError(r['exceptionDetails'].get('exception',{}).get('description',str(r['exceptionDetails'])))
                return r['result'].get('value')
            ev('('+ui.FIXTURE+')()')
            for name in ['keyboard.js','appearance.js','ui-theme.js','settings-studio.js','app.js']:ev((ext/name).read_text())
            for name in ['styles.css','appearance.css']:pg.add_style_tag(content=(ext/name).read_text())
            return ev
        iv=inject()
        def q(sel):return 'testShell().querySelector('+json.dumps(sel)+')'
        def click(sel):
            x,y=wait(lambda:iv('(()=>{const el='+q(sel)+';if(!el||!el.offsetWidth)return null;el.scrollIntoView({block:"nearest"});const b=el.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()'))
            pg.mouse.click(x,y)
        def button(label):click('[aria-label="'+label+'"]')
        def native_color():return pg.locator('.excalidraw').first.evaluate("(e)=>getComputedStyle(e).getPropertyValue('--color-primary').trim().toLowerCase()")
        def shell_color():return iv("getComputedStyle(testShell().querySelector('.bar')).getPropertyValue('--brand').trim().toLowerCase()")
        def nondefault(p):return pg.locator('html').get_attribute('data-exr-palette')==p
        def select(id):
            val=iv('(()=>{const e='+q('#exr-interface-palette')+';e.focus();return [...e.options].findIndex(o=>o.value==='+json.dumps(id)+')})()')
            assert val>=0;pg.keyboard.press('Home')
            for _ in range(val):pg.keyboard.press('ArrowDown')
            pg.keyboard.press('Tab')
            if id=='classic':wait(lambda:not pg.locator('html').get_attribute('data-exr-palette'))
            else:wait(lambda:nondefault(id))
        button('Choose folder');wait(lambda:pg.locator('html').get_attribute('data-exr-workspace') is not None)
        pg.evaluate("()=>qaCall('ready')")
        rect=dict(id='preserve-blue-fill',type='rectangle',x=180,y=180,width=200,height=120,angle=0,strokeColor='#167449',backgroundColor='#397fc7',fillStyle='solid',strokeStyle='solid',strokeWidth=3,roughness=0,opacity=100,groupIds=[],frameId=None,roundness=None,seed=13,version=1,versionNonce=17,isDeleted=False,boundElements=[],updated=231,link=None,locked=False)
        pg.evaluate("""x=>qaCall('load',{type:'excalidraw',version:2,source:'https://excalidraw.com',elements:[x],files:{},appState:{viewBackgroundColor:'#faf9f5'}})""",rect)
        pg.locator('.excalidraw').first.focus();pg.wait_for_timeout(250)
        def fingerprint():
            scene=pg.evaluate("()=>qaCall('scene',true)")
            data=pg.locator('.excalidraw canvas').first.evaluate("e=>e.toDataURL()")
            assert len(data)>8000 and len(scene['elements'])==1 and scene['elements'][0]['strokeColor']=='#167449' and scene['elements'][0]['backgroundColor']=='#397fc7'
            return {'scene':hashlib.sha256(json.dumps(scene,sort_keys=True).encode()).hexdigest(),'canvas':hashlib.sha256(data.encode()).hexdigest()}
        before=fingerprint();classic=native_color();assert classic=='#6965db',(classic,before);pg.screenshot(path=str(out/'light-classic.png'))
        button('Settings');wait(lambda:iv(q('#exr-interface-palette')+'.value')=='classic');ok('existing profile shows Classic, native default unchanged',classic)
        for pid in ['ocean','evergreen','terracotta','graphite']:
            select(pid);pair=[shell_color(),native_color()]
            handles=pg.locator('.excalidraw').first.evaluate("e=>getComputedStyle(e).getPropertyValue('--color-selection').trim()")
            assert handles==pair[0]==pair[1] and pair[0]!=classic,(pid,pair,handles);assert fingerprint()==before;ok(pid+' reaches shell and pinned native toolbar without changing draw pixels or scene',pair)
            if pid=='ocean':pg.wait_for_timeout(230);pg.screenshot(path=str(out/'light-ocean-settings.png'))
        select('custom');wait(lambda:iv(q('#exr-accent-row')+'.hidden')==False)
        iv(q('[aria-label="Accent hex"]')+'.focus()');pg.keyboard.press('Control+a');pg.keyboard.type('html()');pg.keyboard.press('Tab')
        wait(lambda:iv(q('.form-error')+'.textContent').startswith('Enter six hex'))
        iv(q('[aria-label="Accent hex"]')+'.focus()');pg.keyboard.press('Control+a');pg.keyboard.type('FFFF00');pg.keyboard.press('Tab')
        wait(lambda:iv(q('[aria-label="Accent color"]')+'.value')=='#ffff00');ok('invalid custom value rejected, keyboard-entered six-digit accent normalized and previewed',native_color());button('Done')
        assert fingerprint()==before;pg.screenshot(path=str(out/'light-custom.png'))
        # A selected-but-inactive row and the current row use different fills.
        # Use real keyboard navigation for the focus ring. No left stripe on either.
        pg.emulate_media(reduced_motion='reduce')
        indicator=iv("""(()=>{const tree=testShell().querySelector('.tree'),row=document.createElement('div');row.className='item';row.innerHTML='<span class="name">Sample note</span>';row.setAttribute('aria-selected','true');tree.append(row);const snap=()=>[getComputedStyle(row).backgroundColor,getComputedStyle(row).boxShadow,getComputedStyle(row).borderLeftWidth,getComputedStyle(row.querySelector('.name')).fontWeight];const selected=snap();row.setAttribute('aria-current','true');const active=snap();row.remove();return [selected,active];})()""")
        assert indicator[0][0]!=indicator[1][0] and all(x[1:3]==['none','0px'] for x in indicator) and int(indicator[1][3])>=600,indicator
        pg.keyboard.press('Tab');iv(q('.tree')+'.focus()');pg.keyboard.press('Home')
        outline=iv("getComputedStyle(testShell().querySelector('.tree .focused')).outlineWidth")
        assert outline=='2px',outline
        pg.emulate_media(reduced_motion='no-preference');ok('active and selected rows have distinct soft highlights, no stripe, and a separate keyboard focus ring',indicator)
        # Host UI vars are scoped: another DOM subtree never receives native tokens.
        leak=pg.evaluate("()=>{const s=document.createElement('div');document.body.append(s);const v=getComputedStyle(s).getPropertyValue('--color-primary');s.remove();return v}");assert not leak.strip();ok('native variables do not leak into the rest of the site')
        pg.evaluate("()=>qaCall('config',{theme:'dark'})");wait(lambda:pg.locator('#exr-shell').get_attribute('data-theme')=='dark')
        pg.wait_for_timeout(200);dark_before=fingerprint();button('Settings');select('evergreen');assert fingerprint()==dark_before;assert shell_color()==native_color();pg.wait_for_timeout(230);pg.screenshot(path=str(out/'dark-evergreen-settings.png'));button('Done');pg.screenshot(path=str(out/'dark-evergreen.png'));ok('dark mode follows native switch, palette preserves dark-mode canvas pixels',native_color())
        pg.reload(wait_until='domcontentloaded');pg.locator('.excalidraw canvas').first.wait_for(state='visible');iv=inject()
        button('Choose folder');wait(lambda:nondefault('evergreen'));button('Settings');assert iv(q('#exr-interface-palette')+'.value')=='evergreen';ok('reload reads saved profile without setting up a new color')
        select('custom');assert iv(q('[aria-label="Accent hex"]')+'.value')=='#ffff00';select('classic');button('Done');assert native_color()==classic;assert not pg.locator('html').get_attribute('data-exr-palette');ok('custom color retained across presets, Classic restores exact native default')
        assert not runtime_errors,runtime_errors
        (out/'theme-checks.json').write_text(json.dumps({'scope':'offline pinned renderer and production UI; synthetic storage, no installation/OS picker','browser':br.version,'checks':passed},indent=2))
        br.close()
if __name__=='__main__':main()
