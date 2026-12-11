"""Trusted shell drag, placement, preferences and session checks. Synthetic file store."""
from pathlib import Path
import argparse, importlib.util, json
from playwright.sync_api import sync_playwright

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--browser',required=True);p.add_argument('--extension',required=True,type=Path)
p.add_argument('--out',required=True,type=Path);a=p.parse_args()
a.out.mkdir(parents=True,exist_ok=True)
spec=importlib.util.spec_from_file_location('ui_fixture',Path(__file__).with_name('ui_browser.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
with sync_playwright() as w:
    browser=w.chromium.launch(executable_path=a.browser,args=['--disable-dev-shm-usage'])
    pg=browser.new_page(viewport={'width':1120,'height':720});errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.route('https://excalidraw.com/',lambda r:r.fulfill(content_type='text/html',body=ui.HTML));pg.goto('https://excalidraw.com/')
    pg.evaluate('('+ui.FIXTURE+')()')
    pg.evaluate('''async()=>{const ws=await RevWorkspace.open(),list=ws.list.bind(ws);ws.list=async p=>[...await list(p),{name:"Paper.pdf",path:"Paper.pdf",kind:"file",fileType:"pdf"}];
      ws.readPdf=async()=>new ArrayBuffer(4);globalThis.RevPdfPane={mount:async()=>({open:async()=>{},close(){},cancelPointerDrag(){}})};}''')
    for name in ('keyboard.js','ui-theme.js','app.js'):pg.evaluate((a.extension/name).read_text())
    pg.add_style_tag(content=(a.extension/'styles.css').read_text())
    def button(label):
        expr='n=>[...testShell().querySelectorAll("button")].find(b=>b.getAttribute("aria-label")===n&&b.offsetWidth)'
        pg.wait_for_function(expr,arg=label);return pg.evaluate_handle(expr,label).as_element()
    def item(name,typ='item'):
        return pg.evaluate_handle("""([n,k])=>[...testShell().querySelectorAll('.'+k)].find(e=>(k==='item'?e.querySelector('.name'):e.querySelector('[role=tab]'))?.textContent===n)""",[name,typ]).as_element()
    def drag(src,x,y=285,cancel=False):
        b=src.bounding_box();sx=b['x']+b['width']*.45;sy=b['y']+b['height']*.5
        pg.mouse.move(sx,sy);pg.mouse.down();pg.mouse.move(sx+8,sy+2,steps=4);pg.mouse.move(x,y,steps=20);pg.mouse.move(x+1,y+1)
        if cancel:pg.keyboard.press('Escape')
        pg.mouse.up();pg.wait_for_timeout(140)
    button('Choose folder').click();pg.wait_for_function("!!testShell().querySelector('.tree .item')")
    pg.evaluate('testHost.seed(3)');button('Workspace options').click();button('Refresh files').click()
    item('Reference').dblclick();pg.wait_for_function("testShell().querySelector('[role=tab][aria-selected=true]')?.textContent==='Reference'")
    def state():
        return pg.evaluate("""()=>{const s=testHost.meta()['workspace-ui-v1'],bounds=e=>[e.getBoundingClientRect().left,e.getBoundingClientRect().right];return {primary:s.primary,secondary:s.secondary,side:s.secondarySide,split:s.split,tabs:s.tabs,root:bounds(document.querySelector('#root')),other:bounds(testShell().querySelector('.split')),overlay:testShell().querySelector('.split-drop-overlay').hidden};}""")
    def check(side,primary,secondary):
        st=state();assert st['side']==side and st['primary']==primary+'.excalidraw' and st['secondary']==secondary+'.excalidraw' and st['split'] and st['overlay'],st
        assert (abs(st['other'][1]-st['root'][0])<2 if side=='left' else abs(st['root'][1]-st['other'][0])<2),st
        results.append(st)
    results=[]

    drag(item('Data 0'),420);check('left','Reference','Data 0')
    drag(item('Data 0','tab'),975);check('right','Reference','Data 0')
    drag(item('Data 1'),430);check('right','Data 1','Data 0')
    drag(item('Data 0','tab'),430,cancel=True);check('right','Data 1','Data 0')
    drag(item('Data 0','tab'),430);check('left','Data 1','Data 0')
    # The PDF must replace the side hit, retaining the opposite board. The
    # production viewer is exercised separately by the real OOPIF crop test.
    drag(item('Paper.pdf'),965)
    st=state();assert not st['split'] and st['primary']=='Data 0.excalidraw' and st['side']=='right' and st['other'][0]>=st['root'][1]-1,st
    button('Settings').click()
    def pref(key):return pg.evaluate_handle("k=>testShell().querySelector('#exr-pref-'+k)",key).as_element()
    expected={'useHoldDelay':True,'autoFitTyping':False,'branchInheritFill':True,'branchInheritSize':True,'followNewShapes':False}
    for key,old in expected.items():
        f=pref(key);assert f.is_checked()==old;f.click();assert pg.evaluate('k=>RevKeyboard.prefs()[k]',key)!=old
    delay=pg.evaluate_handle("testShell().querySelector('#exr-hold-delay')").as_element();assert delay.is_disabled() and delay.input_value()=='155'
    pref('useHoldDelay').click();assert delay.is_enabled() and delay.input_value()=='155'
    assert not errors,errors
    print(json.dumps(results));(a.out/'v06-split-drag.json').write_text(json.dumps(results,indent=2));browser.close()
