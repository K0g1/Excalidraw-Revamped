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
        def afterprefs(settings=None):
            # A freshly opened split receives its first preferences through config.
            pg.evaluate("c=>ask('config',{typingFit:c})",{'enabled':True,'afterEdit':True,'settings':settings or {}})
        def edit(shape):
            q.select_native(frame,[shape]);pg.evaluate("ask('focus')");pg.keyboard.press('Enter')
            area=frame.locator('textarea.excalidraw-wysiwyg');area.wait_for(timeout=4500)
            return area
        rows=[]
        for shape in ('short','ellipse','diamond'):
            for timing in ('manual','live','after'):
                enabled=timing!='manual'
                sc=q.F.drawing()
                sc['elements']=[e for e in sc['elements'] if e['id'] in [shape,shape+'-label']]
                box=next(e for e in sc['elements'] if e['id']==shape)
                box['boundElements']=[b for b in box['boundElements'] if b['type']=='text']
                load(sc)
                if timing=='after':afterprefs()
                else:setprefs(enabled)
                before=index();area=edit(shape)
                area.press('Control+a');area.press_sequentially('A new label',delay=25);pg.wait_for_timeout(110)
                assert area.input_value()=='A new label'
                during=index()
                assert (geom(during[shape])!=geom(before[shape]))==(timing=='live'),(shape,timing,geom(during[shape]),geom(before[shape]))
                area.press('End');area.press('Shift+Enter');pg.keyboard.insert_text('楽しい 🍎')
                area.press('End');area.press('Backspace');pg.keyboard.insert_text('wow')
                text=area.input_value();pg.wait_for_timeout(120)
                assert text.endswith('wow') and '楽しい' in text,text
                if timing=='after':
                    assert geom(index()[shape])==geom(before[shape])
                    if shape=='short':pg.screenshot(path=str(out/'label-before-submit.png'))
                area.press('Escape' if timing=='after' and shape=='ellipse' else 'Control+Enter')
                area.wait_for(state='detached',timeout=3000);pg.wait_for_timeout(160);after=index()
                assert (geom(after[shape])!=geom(before[shape]))==enabled,(shape,timing)
                assert after[shape+'-label']['originalText']==text
                assert pg.evaluate("async id=>(await ask('view')).selectedElementIds[id]",shape)
                if timing=='after' and shape=='short':pg.screenshot(path=str(out/'label-after-submit.png'))
                if enabled:
                    frozen=geom(after[shape]);q.select_native(frame,[shape])
                    result=command({'type':'fitText','ids':[shape],'settings':{}})
                    assert result['changed']==0,(shape,'final fit',frozen,geom(index()[shape]),result)
                pg.keyboard.press('Control+z');pg.wait_for_timeout(120);undo=index()
                assert geom(undo[shape])==geom(before[shape]) and undo[shape+'-label']['originalText']==before[shape+'-label']['originalText'],(shape,'undo',geom(undo[shape]),geom(before[shape]),undo[shape+'-label']['originalText'])
                pg.keyboard.press('Control+Shift+z');pg.wait_for_timeout(120);redo=index()
                assert geom(redo[shape])==geom(after[shape]) and redo[shape+'-label']['originalText']==text,(shape,'redo',geom(redo[shape]),geom(after[shape]))
                rows.append({'shape':shape,'enabled':enabled,'timing':timing,'before':geom(before[shape]),'during':geom(during[shape]),'after':geom(after[shape]),'undoRedo':True})
        # No resize merely from reopening a label, undoing all input inside
        # the editor, deleting it, editing free text, or locking a connector.
        for action in ('reopen','undo-input','empty','unbound','locked-wire','click-away','new','tabs','indent','native-growth'):
            sc=q.F.drawing()
            sc['elements']=[e for e in sc['elements'] if e['id'] in ('short','short-label','large','large-label','wire','unbound','locked','locked-label')]
            if action=='new':
                sc['elements']=[e for e in sc['elements'] if e['id']!='short-label']
                sc['elements'][0]['boundElements']=[{'type':'arrow','id':'wire'}]
            next(e for e in sc['elements'] if e['id']=='wire')['locked']=action=='locked-wire'
            if action=='native-growth':
                items=q.F.index(sc['elements'])
                items['short'].update(width=58,height=34,y=190.5)
                items['short-label'].update(width=42,height=17.5,x=58,y=198.75)
                items['wire'].update(x=108,width=517,points=[[0,0],[517,0]])
            load(sc);afterprefs({'paddingEm':1});before=index()
            area=edit('unbound' if action=='unbound' else 'short')
            if action!='reopen':
                area.press('Control+a')
                if action=='empty':area.press('Backspace')
                elif action=='native-growth':pg.keyboard.insert_text('Project milestones and deliverables for the next quarter')
                else:pg.keyboard.insert_text('A\tB' if action=='tabs' else 'Updated')
                if action=='indent':area.press('Tab')
                if action=='undo-input':
                    area.press('Control+z');assert area.input_value()==before['short-label']['originalText']
            pg.wait_for_timeout(80);editing=index()
            if action=='native-growth':
                # Native Excalidraw grows the box downward while typing.
                assert editing['short']['height']>before['short']['height'] and editing['short']['width']==58
            else:assert geom(editing['short'])==geom(before['short'])
            submitted=area.input_value()
            if action=='tabs':assert submitted=='A        B'
            if action=='indent':assert submitted=='    Updated'
            if action=='click-away':pg.mouse.click(900,630)
            else:area.press('Control+Enter')
            area.wait_for(state='detached',timeout=3000);pg.wait_for_timeout(130);after=index()
            resized=action in ('click-away','new','tabs','indent','native-growth')
            assert (geom(after['short'])!=geom(before['short']))==resized,action
            for ident in ('locked','locked-label','large','large-label'):
                assert after[ident]==before[ident],(action,ident)
            if not resized:assert after['wire']==before['wire'],action
            if action=='empty':assert 'short-label' not in after
            if resized:
                label=next(e for e in after.values() if e.get('containerId')=='short')
                assert label['originalText']==submitted and {'id':label['id'],'type':'text'} in after['short']['boundElements']
                # Ink overhang can add a little spacing to the requested 1 em.
                assert after['short']['height']-label['height']>=2*label['fontSize']-.01
                assert command({'type':'fitText','ids':['short'],'settings':{'paddingEm':1}})['changed']==0
                assert after['wire']['startBinding']==before['wire']['startBinding'] and after['wire']['endBinding']==before['wire']['endBinding']
                assert all(abs(a-b)<.01 for a,b in zip(q.F.center(before['short']),q.F.center(after['short']))),action
                # Native growth can set its own connector gap before submission.
                gap=lambda items:items['wire']['x']-items['short']['x']-items['short']['width']
                assert abs(gap(after)-gap(editing))<.01,action
                far=lambda items:[items['wire'][k]+items['wire']['points'][1][i] for i,k in enumerate(('x','y'))]
                assert all(abs(a-b)<.01 for a,b in zip(far(after),far(editing))),action
                pg.keyboard.press('Control+z');pg.wait_for_timeout(120);undo=index()
                assert geom(undo['short'])==geom(before['short']) and set(undo)==set(before),action
                pg.keyboard.press('Control+Shift+z');pg.wait_for_timeout(120);redo=index()
                assert geom(redo['short'])==geom(after['short']) and set(redo)==set(after),action
            rows.append({'action':action,'resized':resized,'bindings':True})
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
