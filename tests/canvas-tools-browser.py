#!/usr/bin/env python3
"""Physical paste/insert keys in both packaged editor realms on synthetic files.
Chrome APIs, workspace backing store and the host page are local fixtures. This
is not an installed-extension or real filesystem test. All other URLs abort.
"""
import argparse, copy, importlib.util, json, math, mimetypes, os
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('board',ROOT/'tests/pdf-board-browser.py')
board=importlib.util.module_from_spec(spec);spec.loader.exec_module(board)
p=argparse.ArgumentParser()
p.add_argument('--browser',default=os.environ.get('CHROMIUM_PATH'))
p.add_argument('--extension',type=Path,default=ROOT/'extension')
p.add_argument('--out',type=Path,required=True)
args=p.parse_args();ext=args.extension.resolve();args.out.mkdir(parents=True,exist_ok=True)
blank=dict(type='excalidraw',version=2,elements=[],files={},appState={})
def source(path):
    f=(ext/path).resolve()
    assert f.is_relative_to(ext)
    return f
def entities(sc,kind):
    return [e for e in sc['elements'] if e['type']==kind]
def index(sc):
    return {e['id']:e for e in sc['elements']}
def tree(sc):
    by=index(sc);names={e['containerId']:e['originalText'] for e in entities(sc,'text')}
    result=[]
    for a in entities(sc,'arrow'):
        ends=[a[k]['elementId'] for k in ('startBinding','endBinding')]
        for x in ends:
            assert by[x]['boundElements'].count({'id':a['id'],'type':'arrow'})==1
        result.append(tuple(names.get(x,x) for x in ends))
    for e in entities(sc,'text'):
        assert {'type':'text','id':e['id']} in by[e['containerId']]['boundElements']
    return sorted(result)
def same(expected,actual):
    assert set(index(expected))==set(index(actual))
    for k,e in index(expected).items():
        a=index(actual)[k]
        for field in ('type','text','originalText','angle','startBinding','endBinding','startArrowhead','endArrowhead',
                      'strokeColor','strokeStyle','strokeWidth','groupIds','frameId','link','containerId','customData'):
            assert a.get(field)==e.get(field),(k,field,e.get(field),a.get(field))
        for prop in ('x','y','width','height'):
            assert abs(a[prop]-e[prop])<.025,(e['type'],k,prop,e[prop],a[prop])
        assert len(a.get('points',[]))==len(e.get('points',[]))
        for x,y in zip(a.get('points',[]),e.get('points',[])):
            assert math.dist(x,y)<.025,(k,x,y)
    assert tree(expected)==tree(actual)

with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--disable-dev-shm-usage'])
    ctx=b.new_context(viewport={'width':1440,'height':880});tab=ctx.new_page();errors=[]
    tab.on('pageerror',lambda err:errors.append(str(err)))
    def serve(rt):
        u=urlsplit(rt.request.url)
        if u.hostname not in ['excalidraw.com','reference.test']:return rt.abort()
        if u.path=='/':return rt.fulfill(body=board.HTML,content_type='text/html')
        f=source(unquote(u.path).lstrip('/'))
        if not f.is_file():return rt.abort()
        rt.fulfill(body=f.read_bytes(),content_type='text/javascript' if f.suffix in ('.mjs','.js') else mimetypes.guess_type(f.name)[0] or 'application/octet-stream')
    ctx.route('**/*',serve)
    tab.goto('https://excalidraw.com/',wait_until='domcontentloaded')
    tab.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=25000)
    for name in json.loads(source('manifest.json').read_text())['content_scripts'][0]['js']:
        tab.evaluate(source(name).read_text())
    cdp=ctx.new_cdp_session(tab)
    cid=cdp.send('Page.createIsolatedWorld',{'worldName':'canvas-tools','frameId':cdp.send('Page.getFrameTree')['frameTree']['frame']['id']})['executionContextId']
    def iso(expr):
        v=cdp.send('Runtime.evaluate',{'contextId':cid,'expression':expr,'awaitPromise':True,'returnByValue':True})
        assert not v.get('exceptionDetails'),v.get('exceptionDetails')
        return v['result'].get('value')
    iso("""globalThis.chrome={runtime:{getURL:n=>'https://reference.test/'+n},storage:{local:{get:async()=>({})},onChanged:{addListener(){}}}};
        globalThis.notices=[];globalThis.saved={};""")
    for name in ['editor.js','keyboard.js']:iso(source(name).read_text())
    iso(source('organize-layout.js').read_text())
    iso("""chrome.runtime.sendMessage=async m=>{if(m.type==='exr.organize.geometry.v1')return RevampedOrganizeLayout.layoutMindmap(m.graph);
        throw Error("unexpected message");};true""")
    iso('RevEditor.setEnabled(true)')
    iso("""RevKeyboard.init({isActive:()=>true,getPane:()=>'primary',notify:m=>notices.push(m)});
        RevEditor.onChange(async pane=>{saved[pane]=await RevEditor.getScene(pane)});true""")
    def call(name,*args):
        return iso('RevEditor.'+name+'('+','.join(map(json.dumps,[pane,*args]))+')')
    def scene():return call('getScene')
    def select(ids):
        call('command',dict(type='select',ids=ids));call('focus');tab.wait_for_timeout(100)
    def reset(s=blank):
        call('loadScene',s);select([]);tab.wait_for_timeout(100)
    def dialog():return target.locator('[data-exr-key-dialog]').count()>0
    def key(k):
        tab.keyboard.press(k);tab.wait_for_timeout(180)
    def check(value,msg):
        if not value:
            tab.screenshot(path=args.out/'failure.png')
            state=scene()
            raise AssertionError((pane,msg,iso('notices'),len(state['elements']),state['elements'][:8],errors))
    def create(text):
        key('Alt+Shift+v');check(dialog(),'no outline dialog')
        tab.keyboard.insert_text(text)
        key('Control+Enter');check(not dialog(),'outline form did not complete')
        return scene()
    def insert(label):
        key('Alt+Shift+i');check(dialog(),'no insert dialog')
        tab.keyboard.insert_text(label)
        key('Enter');check(not dialog(),'step form did not complete')
        return scene()
    results=[]
    for pane in ['primary','secondary']:
        target=tab
        if pane=='secondary':
            iso("""(()=>{let box=document.createElement('div');box.style.cssText='position:fixed;inset:0;z-index:500';
              document.body.append(box);return RevEditor.mountSecondary(box);})()""")
            target=next(f for f in tab.frames if f.url.startswith('https://reference.test/editor-pane.html'))
            tab.mouse.click(35,240)
        reset();key('Alt+Shift+v');check(dialog(),'cancel test')
        tab.screenshot(path=args.out/(pane+'-form.png'))
        tab.keyboard.insert_text('Not added');key('Escape');check(not dialog() and not scene()['elements'],'cancel wrote')
        key('Alt+Shift+v');tab.keyboard.insert_text('Item\n  First\n Bad indent')
        key('Control+Enter');check(dialog() and not scene()['elements'],'invalid indentation committed')
        key('Control+a');tab.keyboard.insert_text('Item\n  Good indent');key('Control+Enter')
        check(not dialog() and tree(scene())==[('Item','Good indent')],'failed recovery after error')
        key('Control+z');check(not scene()['elements'],'error created a history entry')
        target.evaluate("""()=>{const t=document.createElement('textarea');t.id='synthetic-copy';
          t.value='- Parent\\n  - Child';document.body.append(t);t.select()}""")
        key('Control+c');target.locator('#synthetic-copy').evaluate('e=>e.remove()')
        call('focus');key('Alt+Shift+v');check(dialog(),'paste command')
        key('Control+v');key('Control+Enter');check(not dialog(),'physical paste did not submit');sc=scene()
        check(tree(sc)==[('Parent','Child')],'wrong graph')
        key('Control+z');check(not scene()['elements'],'paste undo')
        key('Control+Shift+z');same(sc,scene())
        old=entities(sc,'arrow')[0]
        select([old['id']]);stepped=insert('Check')
        check(tree(stepped)==[('Check','Child'),('Parent','Check')],'wrong insertion')
        check(index(stepped)[old['id']]['startBinding']==old['startBinding'],'wrong start')
        check(entities(stepped,'arrow')[1]['endBinding']==old['endBinding'],'wrong end')
        selected=next(t['containerId'] for t in entities(stepped,'text') if t['originalText']=='Check')
        check(call('getView')['selectedElementIds']=={selected:True},'no inserted selection')
        tab.screenshot(path=args.out/(pane+'-step.png'))
        key('Control+z');same(sc,scene())
        check(call('getView')['selectedElementIds']=={old['id']:True},'undo did not reselect original arrow')
        key('Control+Shift+z');same(stepped,scene())
        check(call('getView')['selectedElementIds']=={selected:True},'redo did not reselect step')
        saved=iso('saved.'+pane);same(stepped,saved);reset(saved);same(saved,scene())
        select([selected]);key('Enter');check(call('getView')['editing'],'step label is not editable')
        key('Alt+Shift+v');check(not dialog(),'typing interception')
        key('Escape')
        reset();forest=create('1. One\n  - First\n    • Detail\n  - Second\n2. Two\n  - Third')
        check(tree(forest)==sorted([('One','First'),('First','Detail'),('One','Second'),('Two','Third')]),'outline nesting')
        tab.screenshot(path=args.out/(pane+'-outline.png'))
        key('Control+z');check(not scene()['elements'],'multi undo')
        key('Control+Shift+z');same(forest,scene())
        reset(sc);select([old['endBinding']['elementId']]);extended=create('A\n  A1\nB')
        check(tree(extended)==sorted([('Parent','Child'),('Child','A'),('Child','B'),('A','A1')]),'attach')
        key('Control+z');same(sc,scene());key('Control+Shift+z');same(extended,scene())
        styled=copy.deepcopy(sc);line=entities(styled,'arrow')[0]
        line.update(strokeStyle="dashed",strokeColor="#127755",link="https://example.invalid/")
        line["customData"]["local"]={"synthetic":True}
        reset(styled);select([line['id']]);check(not dialog(),'unexpected dialog')
        dashed=insert("Review")
        check(all(e['strokeStyle']=='dashed' and e['strokeColor']=='#127755' for e in entities(dashed,'arrow')),'lost styling')
        check(index(dashed)[line['id']]['customData']['local']==line['customData']['local'],'lost data')
        key('Control+z');same(styled,scene());key('Control+Shift+z');same(dashed,scene())
        reset();key("Control+Enter");key("Control+ArrowRight")
        branch=scene();check(len(entities(branch,"arrow"))==1,"missing native branch")
        a=entities(branch,'arrow')[0]
        assert math.dist(*a['points'])==62
        select([a['id']]);step=insert('Check');check(len(tree(step))==2,'short arrow failed')
        tab.screenshot(path=args.out/(pane+'-short.png'))
        for _ in range(2):
            key('Control+z');same(branch,scene());key('Control+Shift+z');same(step,scene())
        if pane=='primary':
            reset(branch);key('Alt+Shift+o');tab.wait_for_timeout(350)
            check(iso('notices.at(-1)').startswith(('Organized','Already organized')), 'organize did not run')
            organized=scene();a=entities(organized,'arrow')[0]
            select([a['id']]);step=insert('Next');check(len(tree(step))==2,'organized arrow failed')
            key('Control+z');same(organized,scene());key('Control+Shift+z');same(step,scene())
        tab.set_viewport_size({'width':856,'height':637});tab.wait_for_timeout(140);reset()
        def camera():
            v=call('getView')
            return [v[k] for k in ('scrollX','scrollY','zoom')]
        before=camera()
        region=create('- Regional routes\n  - Ridgeline\n    - Transit station\n    - Bicycle parking\n  - Downtown\n    - Oak grove\n    - Night service')
        x,y,z=camera()
        tab.screenshot(path=args.out/(pane+'-narrow.png'))
        check(all((e['x']+x)*z>=90 and (e['x']+x+e['width'])*z<840 and (e['y']+y)*z>93 and
              (e['y']+y+e['height'])*z<570 for e in entities(region,'rectangle')),'cropped map')
        key('Control+z');check(not scene()['elements'] and math.dist(camera(),before)<.001,'camera undo '+str(camera()))
        key('Control+Shift+z');same(region,scene());check(math.dist(camera(),[x,y,z])<.001,'camera redo')
        call('command',dict(type='viewport',scrollX=x+35));key('Control+z')
        check(math.dist(camera(),[x+35,y,z])<.001,'later pan overwritten')
        tab.set_viewport_size({'width':1440,'height':880});tab.wait_for_timeout(120)
        # No bridge-created geometry here. Exercise native arrow creation
        # with normal pointer gestures before invoking Insert shape.
        reset();call('command',dict(type='viewport',scrollX=0,scrollY=0,zoom=1))
        def stroke(k,x0,y0,x1,y1):
            key(k)
            tab.mouse.move(x0,y0);tab.mouse.down();tab.mouse.move(x1,y1,steps=8)
            tab.mouse.up();tab.wait_for_timeout(170)
        stroke('r',310,230,475,320);stroke('r',832,230,1012,320)
        stroke('a',480,275,827,275)
        original=scene()
        check(len(entities(original,'arrow'))==1,'missing pointer arrow')
        a=entities(original,'arrow')[0]
        select([a['id']]);after=insert('Trial')
        check(len(tree(after))==2,'pointer arrow failed')
        key('Control+z');same(original,scene());key('Control+Shift+z');same(after,scene())
        reset()
        label='Literal <b>bold</b>'
        mixed=create('A\n  '+label+'\n  2. 2 + 2\n    '+'x'*210+'\n  蓝莓 🌈')
        check(label in [e['originalText'] for e in entities(mixed,'text')],'interpreted markup')
        check(len(tree(mixed))==4,'multilingual tree')
        key('Control+z');check(not scene()['elements'],'multilingual undo')
        key('Control+Shift+z');same(mixed,scene())
        reset()
        maximum=create("Root\n"+"\n".join("  Child "+str(i) for i in range(119)))
        check(len(maximum['elements'])==359 and len(tree(maximum))==119,'maximum tree')
        key('Control+z');check(not scene()['elements'],'maximum undo')
        key('Control+Shift+z');same(maximum,scene())
        results.append(pane);print('PASS',pane,flush=True)
    assert not errors,errors
    print(json.dumps({'browser':b.version,'panes':results},indent=2));b.close()
