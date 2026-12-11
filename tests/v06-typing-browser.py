#!/usr/bin/env python3
"""Trusted text edits in the bundled native editor. All drawings are synthetic."""
import argparse, importlib.util, json, mimetypes, os, sys
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright

def run(extension,qa_path,out,binary):
    sys.path.insert(0,str(qa_path))
    sp=importlib.util.spec_from_file_location('scale_native_fixture',qa_path/'fit-upgrade.py')
    q=importlib.util.module_from_spec(sp);sp.loader.exec_module(q)
    here='https://excalidraw.com/'; realm='https://local-editor.test/';out.mkdir(parents=True,exist_ok=True)
    assert 'editor-scale.js' in (extension/'editor-pane.html').read_text()
    with sync_playwright() as ph:
        b=ph.chromium.launch(headless=True,**({'executable_path':binary} if binary else {}),args=['--disable-dev-shm-usage'])
        ctx=b.new_context(viewport={'width':1350,'height':850},device_scale_factor=1)
        pg=ctx.new_page()
        def route(rt):
            if rt.request.url==here:
                return rt.fulfill(status=200,content_type='text/html',body='<style>body{margin:0}iframe{width:100vw;height:100vh;border:0}</style><iframe src="'+realm+'editor-pane.html"></iframe>')
            if rt.request.url.startswith(realm):
                f=(extension/unquote(urlsplit(rt.request.url).path).lstrip('/')).resolve()
                if f.is_relative_to(extension) and f.is_file():return rt.fulfill(status=200,content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes())
            return rt.abort()
        ctx.route('**/*',route);pg.goto(here);pg.wait_for_timeout(350);frame=next(f for f in pg.frames if f.url.startswith(realm))
        pg.evaluate("""origin=>{const c=new MessageChannel(),pending=new Map();let i=0;
        window.ask=(op,value)=>new Promise((ok,no)=>{const id=++i;pending.set(id,[ok,no]);c.port1.postMessage({id,op,value});});
        c.port1.onmessage=e=>{const m=e.data;if(!m.id)return;const f=pending.get(m.id);pending.delete(m.id);m.ok?f[0](m.result):f[1](Error(m.error));};
        document.querySelector('iframe').contentWindow.postMessage({kind:'excalidraw-revamped:secondary-v1'},origin,[c.port2]);}""",realm.rstrip('/'))
        assert pg.evaluate("ask('ready')")['available'];q.await_native(frame)
        def command(c):return pg.evaluate("c=>ask('command',c)",c)
        def load(sc):pg.evaluate("s=>ask('load',s)",sc);pg.wait_for_timeout(120)
        def index():return q.F.index(q.native_elements(frame))
        def geom(e):return [round(e[k],3) for k in ('x','y','width','height')]
        def setprefs(enabled):command({'type':'typingFitPrefs','enabled':enabled,'settings':{}})
        rows=[]
        for shape in ('short','ellipse','diamond'):
            for enabled in (False,True):
                sc=q.F.drawing()
                sc['elements']=[e for e in sc['elements'] if e['id'] in [shape,shape+'-label']]
                box=next(e for e in sc['elements'] if e['id']==shape)
                box['boundElements']=[b for b in box['boundElements'] if b['type']=='text']
                load(sc);setprefs(enabled);before=index()
                q.select_native(frame,[shape]);pg.evaluate("ask('focus')");pg.keyboard.press('Enter')
                area=frame.locator('textarea.excalidraw-wysiwyg');area.wait_for(timeout=4500)
                area.press('Control+a');area.press_sequentially('A new label',delay=25);pg.wait_for_timeout(110)
                assert area.input_value()=='A new label'
                during=index()
                assert (geom(during[shape])!=geom(before[shape]))==enabled,(shape,enabled,geom(during[shape]),geom(before[shape]))
                area.press('End');area.press('Shift+Enter');pg.keyboard.insert_text('楽しい 🍎')
                area.press('End');area.press('Backspace');pg.keyboard.insert_text('wow')
                text=area.input_value();pg.wait_for_timeout(120)
                assert text.endswith('wow') and '楽しい' in text,text
                area.press('Control+Enter');pg.wait_for_timeout(160);after=index()
                assert after[shape+'-label']['originalText']==text
                if enabled:
                    frozen=geom(after[shape]);q.select_native(frame,[shape])
                    result=command({'type':'fitText','ids':[shape],'settings':{}})
                    assert result['changed']==0,(shape,'final fit',frozen,geom(index()[shape]),result)
                pg.keyboard.press('Control+z');pg.wait_for_timeout(120);undo=index()
                assert geom(undo[shape])==geom(before[shape]) and undo[shape+'-label']['originalText']==before[shape+'-label']['originalText'],(shape,'undo',geom(undo[shape]),geom(before[shape]),undo[shape+'-label']['originalText'])
                pg.keyboard.press('Control+Shift+z');pg.wait_for_timeout(120);redo=index()
                assert geom(redo[shape])==geom(after[shape]) and redo[shape+'-label']['originalText']==text,(shape,'redo',geom(redo[shape]),geom(after[shape]))
                rows.append({'shape':shape,'enabled':enabled,'before':geom(before[shape]),'during':geom(during[shape]),'after':geom(after[shape]),'undoRedo':True})
        # A/B/B/A native edit benchmark on a 2,002-element scene. Extra nodes
        # are offscreen to measure planner/typing overhead, not GPU throughput.
        from math import ceil
        def quant(data,p):
            seq=sorted(data);return round(seq[max(0,ceil(p*len(seq))-1)],2) if seq else None
        perf=[]
        for enabled in (False,True,True,False):
            sc=q.F.drawing(); sc['elements']=[e for e in sc['elements'] if e['id'] in ('short','short-label')]
            base=next(e for e in sc['elements'] if e['id']=='short');base['boundElements']=[b for b in base['boundElements'] if b['type']=='text']
            for i in range(2000):sc['elements'].append(dict(base,id='inert-'+str(i),x=5000+(i%50)*90,y=2000+(i//50)*60,width=40,height=30,boundElements=[]))
            load(sc);setprefs(enabled)
            frame.evaluate('()=>'+q.NATIVE+'.updateScene({appState:{scrollX:0,scrollY:0,zoom:{value:1}},captureUpdate:"NEVER"})')
            q.select_native(frame,['short']);pg.evaluate("ask('focus')");pg.keyboard.press('Enter')
            area=frame.locator('textarea.excalidraw-wysiwyg');area.wait_for();area.press('Control+a')
            monitor='''()=>{const api=NATIVE, times=[],latency=[];let prev=0,raf,live=true,last=null,changes=0;
                const tick=t=>{if(prev)times.push(t-prev);prev=t;if(live)raf=requestAnimationFrame(tick)};raf=requestAnimationFrame(tick);
                const input=e=>{if(e.isTrusted){const t=performance.now();requestAnimationFrame(()=>latency.push(performance.now()-t));}};
                const doc=document;doc.addEventListener('input',input,true);const off=api.onChange(()=>{
                  const shape=api.getSceneElementsMapIncludingDeleted().get('short');if(!shape)return;
                  const size=shape.width+','+shape.height;if(last!==null&&last!==size)changes++;last=size;
                });window.endEditPerf=()=>{live=false;cancelAnimationFrame(raf);doc.removeEventListener('input',input,true);off();return {times,latency,changes}}}'''
            frame.evaluate(monitor.replace('NATIVE',q.NATIVE));area.press_sequentially('Shapes with legible labels',delay=32);pg.wait_for_timeout(100)
            stats=frame.evaluate('endEditPerf()');assert len(stats['latency'])>=20
            perf.append({'enabled':enabled,'elements':2002,'geometryChanges':stats['changes'],'frames':len(stats['times']),
                'medianFrameMs':quant(stats['times'],.5),'p95FrameMs':quant(stats['times'],.95),'p95InputToNextFrameMs':quant(stats['latency'],.95),'framesOver50Ms':sum(x>50 for x in stats['times'])})
            assert (stats['changes']>0)==enabled,stats['changes']
            area.press('Control+Enter');pg.wait_for_timeout(60)
        (out/'v06-native-typing-perf.json').write_text(json.dumps(perf,indent=2));print(json.dumps(perf))
        print(json.dumps(rows,indent=2))
        (out/'v06-native-typing.json').write_text(json.dumps(rows,indent=2))
        b.close()
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--extension',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--browser',default=os.environ.get('CHROMIUM_PATH'));a=p.parse_args()
    run(a.extension.resolve(),Path(__file__).resolve().parent/'acceptance',a.out.resolve(),a.browser)
