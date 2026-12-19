#!/usr/bin/env python3
"""Real pointer drags and text editing against a local packaged Excalidraw renderer.
No network traffic, real boards or user preferences. --baseline records the v0.8.0 defects.
"""
import argparse, importlib.util, json, math, mimetypes, sys
from pathlib import Path
from urllib.parse import unquote,urlsplit
from playwright.sync_api import sync_playwright
HERE=Path(__file__).resolve().parent
def mod(name,path):
    s=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
k=mod('keyboard_drag',HERE/'keyboard-connectors-browser.py');q=k.native
def run(ext,out,browser,baseline):
    out.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        b=pw.chromium.launch(headless=True,executable_path=browser,args=['--disable-dev-shm-usage'])
        ctx=b.new_context(viewport={'width':1440,'height':900});p=ctx.new_page()
        realm='https://reference.test/';site='https://excalidraw.com/'
        def route(r):
            if r.request.url==site:return r.fulfill(content_type='text/html',body=f'<style>*{{margin:0;border:0}}iframe{{width:100vw;height:100vh}}</style><iframe src="{realm}editor-pane.html"></iframe>')
            f=(ext/unquote(urlsplit(r.request.url).path).lstrip('/')).resolve()
            if r.request.url.startswith(realm) and f.is_relative_to(ext) and f.is_file():return r.fulfill(content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes())
            return r.abort()
        ctx.route('**/*',route);p.goto(site);f=p.frames[1]
        p.evaluate("""()=>{const c=new MessageChannel(),wait=new Map();let i=0;
        window.ask=(op,value)=>new Promise((ok,no)=>{const id=++i;wait.set(id,[ok,no]);c.port1.postMessage({op,value,id})});
        c.port1.onmessage=e=>{const m=e.data;if(m.id){let [a,b]=wait.get(m.id);wait.delete(m.id);m.ok?a(m.result):b(Error(m.error))}};
        document.querySelector('iframe').contentWindow.postMessage({kind:'excalidraw-revamped:secondary-v1'},'https://reference.test',[c.port2])}""")
        assert p.evaluate("ask('ready')")['available'];q.await_native(f);f.evaluate('void(window.qa='+q.NATIVE+')')
        def paint():f.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        def cmd(c):return p.evaluate("c=>ask('command',c)",c)
        def pref(mode,guard):
            if not baseline:cmd({'type':'canvasInteractionPrefs','boxSelectionMode':mode,'protectConnections':guard})
            paint()
        def scene():return k.index({'elements':q.native_elements(f)})
        def sel():return f.evaluate("Object.keys(qa.getAppState().selectedElementIds)")
        def select(ids):q.select_native(f,ids)
        def load(sc,z=1):
            p.evaluate("s=>ask('load',s)",sc);p.evaluate("ask('focus')")
            p.keyboard.press('v')
            f.evaluate("""z=>qa.updateScene({appState:{scrollX:720/z-720,scrollY:450/z-450,zoom:{value:z}},captureUpdate:'NEVER'})""",z);paint()
        def at(x,y):
            left,top,sx,sy,z=f.evaluate("()=>{let a=qa.getAppState(),r=document.querySelector('canvas.interactive').getBoundingClientRect();return [r.x,r.y,a.scrollX,a.scrollY,a.zoom.value]}")
            return left+(x+sx)*z,top+(y+sy)*z
        def drag(a,delta,steps=6):
            x,y=a;dx,dy=delta;sx,sy=at(x,y);ex,ey=at(x+dx,y+dy)
            p.mouse.move(sx,sy);p.mouse.down();p.mouse.move(ex,ey,steps=steps);p.mouse.up();paint()
        report={}
        sc,_=k.board('Left','a','plain');A=k.point(k.index(sc)['a'])
        def run_move(ids,guard,delta=(0,-103)):
            load(sc);pref('enclose',guard);select(ids);before=scene();drag(A,delta);return before,scene(),sel()
        _,reference,_=run_move(['a'],False)
        before,off,_=run_move(['a','edge'],False)
        # Upstream deliberately unbinds an arrow from its stationary endpoint.
        assert off['edge']['endBinding'] is None and off['b']['boundElements']==[],off['edge']
        before,on,selection=run_move(['a','edge'],True)
        report['mixed']={'nativeLostStationaryEnd':True,'guardEnd':on['edge']['endBinding'],'selected':selection}
        if not baseline:
            k.compare(reference,on)
            assert set(selection)=={'a','edge'},selection
            p.keyboard.press('Control+z');paint();k.compare(before,scene())
            p.keyboard.press('Control+Shift+z');paint();k.compare(on,scene())
        # A true native marquee must add a clipped shape in intersection mode,
        # not turn every click or shape drag into our own hit-test implementation.
        marks=k.blank()
        k.add(marks,'all','rectangle',585,350,24,20,backgroundColor='#c5f6fa')
        k.add(marks,'slice','rectangle',638,365,94,64,backgroundColor='#b2f2bb')
        k.add(marks,'out','rectangle',760,322,78,71,backgroundColor='#ffec99')
        report['marquee']=[]
        for z in (.75,1.5):
            for mode in (('enclose',) if baseline else ('enclose','intersect')):
                for reverse in (False,True):
                    load(marks,z);pref(mode,True)
                    corner,delta=((659,391),(-94,-64)) if reverse else ((565,327),(94,64))
                    # Reverse drag from the rectangle would move it. Start in
                    # blank space above/right instead and end below/left.
                    if reverse:corner,delta=(659,327),(-94,64)
                    drag(corner,delta);got=set(sel());expected={'all','slice'} if mode=='intersect' else {'all'}
                    assert got==expected,(mode,z,reverse,got)
                    report['marquee'].append({'zoom':z,'mode':mode,'reverse':reverse,'selection':sorted(got)})
        # A guarded edit must preserve the first editable center across native height growth.
        sc=q.F.drawing();sc['elements']=[e for e in sc['elements'] if e['id'] in ('short','short-label')]
        shape,label=sc['elements']; shape['boundElements']=[{'type':'text','id':'short-label'}]
        shape.update(width=68,height=34,x=665.5,y=412.5);label.update(x=674.5,y=420.75,width=42,height=17.5)
        def fittrial(timing,z):
            load(sc,z);cmd({'type':'typingFitPrefs','enabled':timing=='live','settings':{'paddingEm':.9,'maxWidthEm':11}})
            select(['short']);p.evaluate("ask('focus')")
            pre=scene()
            p.keyboard.press('Enter');area=f.locator('textarea.excalidraw-wysiwyg');area.wait_for();paint()
            f.evaluate("""()=>{window.paints=[];let alive=true,raf=0;
              const sample=()=>{const m=qa.getSceneElementsMapIncludingDeleted(),e=m.get('short'),t=document.querySelector('textarea.excalidraw-wysiwyg');
                if(alive&&t){paints.push([t.value,e.x,e.y,e.width,e.height,qa.getAppState().zoom.value,t.style.transform]);raf=requestAnimationFrame(sample)}};sample();
              window.stopRecord=()=>{alive=false;cancelAnimationFrame(raf)}}""")
            area.press('Control+a');p.keyboard.insert_text('A longer sentence wrapping at several word boundaries');paint()
            area.press('End');area.press('Shift+Enter');area.press_sequentially('Heading plus a second longer line.',delay=45)
            area.press('End');area.press('Backspace');paint();area.press('End');p.keyboard.insert_text(' 🍎');paint()
            text=area.input_value();dur=scene();f.evaluate('stopRecord()');samples=f.evaluate('paints')
            area.press('Control+Enter');area.wait_for(state='detached');paint();after=scene()
            shift=lambda e:math.dist(k.point(pre['short']),k.point(e))
            result={'mode':timing,'zoom':z,'before':k.point(pre['short']),'during':k.point(dur['short']),'after':k.point(after['short']),
                    'duringDrift':shift(dur['short']),'finalDrift':shift(after['short']),
                    'maxPaintedDrift':max(math.dist(k.point(pre['short']),(x+w/2,y+h/2)) for _,x,y,w,h,*_rest in samples),
                    'nframes':len(samples)}
            (out/(timing+'-'+str(z)+'-frames.json')).write_text(json.dumps(samples))
            assert after['short-label']['originalText']==text
            if timing=='live' and not baseline:
                assert result['duringDrift']<.05 and result['finalDrift']<.05 and result['maxPaintedDrift']<.05,result
                p.keyboard.press('Control+z');paint();undo=scene()
                assert q.F.geom(undo['short'])==q.F.geom(pre['short']) and undo['short-label']['originalText']==pre['short-label']['originalText']
                p.keyboard.press('Control+Shift+z');paint();redo=scene()
                assert q.F.geom(redo['short'])==q.F.geom(after['short']) and redo['short-label']['originalText']==text
            return result
        report['fit']=[fittrial(t,z) for z in (.75,1.5) for t in ('native','live')]
        if not baseline:
            # Chromium's real editing commands deliver trusted composition/input
            # events. Geometry may be native during composition; the extension
            # must never disturb the IME, and must resume from the saved anchor.
            load(sc,1.25);cmd({'type':'typingFitPrefs','enabled':True,'settings':{}})
            select(['short']);p.evaluate("ask('focus')");initial=scene();p.keyboard.press('Enter')
            area=f.locator('textarea.excalidraw-wysiwyg');area.wait_for();area.press('Control+a')
            c=ctx.new_cdp_session(p);c.send('Input.imeSetComposition',{'text':'微生','selectionStart':2,'selectionEnd':2})
            c.send('Input.insertText',{'text':'微生物学'});c.detach();paint()
            assert area.input_value()=='微生物学'
            area.press('Control+Enter');area.wait_for(state='detached');paint();committed=scene()
            assert committed['short-label']['originalText']=='微生物学'
            assert math.dist(k.point(initial['short']),k.point(committed['short']))<.05
            p.keyboard.press('Control+z');paint();assert scene()['short-label']['originalText']==initial['short-label']['originalText']
            report['ime']={'originalText':'微生物学','nativeUndo':True,'preservedCenter':True}
        print(json.dumps(report,indent=2),flush=True);(out/'results.json').write_text(json.dumps(report,indent=2));b.close()
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--extension',required=True,type=Path);p.add_argument('--browser',required=True);p.add_argument('--out',required=True,type=Path);p.add_argument('--baseline',action='store_true');a=p.parse_args()
    run(a.extension.resolve(),a.out.resolve(),a.browser,a.baseline)
