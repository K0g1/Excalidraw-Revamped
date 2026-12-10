#!/usr/bin/env python3
"""Live host-component regression, NOT an MV3 installation or filesystem test.

Installs only the packaged editor and keyboard JavaScript in separate execution
worlds of a test browser against the real website. No workspace permissions,
extension storage hooks, fake native scene, or reload/persistence claims.
"""
import argparse,json,os,time,tempfile,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from live import URL, Report, blank, rectangle

def run(args):
    path=Path(args.extension).resolve();out=Path(args.output);out.mkdir(exist_ok=True,parents=True);r=Report(out)
    with sync_playwright() as pw:
        opts={'headless':True,'args':['--disable-dev-shm-usage'],'executable_path':args.browser}
        if args.proxy_env:opts['proxy']={'server':os.environ['HTTPS_PROXY']}
        b=pw.chromium.launch(**opts);p=b.new_page(ignore_https_errors=args.proxy_env,viewport={'width':1250,'height':850});c=p.context.new_cdp_session(p);contexts=[];c.on('Runtime.executionContextCreated',lambda e:contexts.append(e['context']));c.send('Runtime.enable');
        native=p.goto(URL,wait_until='domcontentloaded',timeout=90000);assert native and native.status==200;p.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=90000)
        frame=c.send('Page.getFrameTree')['frameTree']['frame']['id'];cx=c.send('Page.createIsolatedWorld',{'frameId':frame,'worldName':'rev-component-test'})['executionContextId']
        def ev(s):
            rv=c.send('Runtime.evaluate',{'expression':s,'contextId':cx,'awaitPromise':True,'returnByValue':True});
            if 'exceptionDetails' in rv:raise AssertionError(rv['exceptionDetails'].get('exception',{}).get('description',rv['exceptionDetails'].get('text','Evaluation failed'))[:300])
            return rv['result'].get('value')
        # Mount the unmodified component files only in our disposable page, keeping
        # page and isolated code apart as they are in the full extension.
        for name in ['editor-core.js','editor-main.js']:p.evaluate((path/name).read_text())
        for name in ['editor.js','keyboard.js']:ev((path/name).read_text())
        r.metadata.update(mode='component-only: authentic live origin with isolated fixtures; no loaded MV3, disk picker or permissions',title=p.title(),runtime=p.evaluate('navigator.userAgent'),source_files=['editor-core.js','editor-main.js','editor.js','keyboard.js']);r.flush()
        r.run('preopt_scene_denied',lambda:check(ev("RevEditor.getScene().then(()=>false,()=>true)"),True));r.run('host_no_workspace_globals',lambda:check(p.evaluate('typeof window.RevWorkspace+":"+typeof window.RevKeyboard'),'undefined:undefined'))
        if not r.run('activate_real_editor',lambda: ev("(async()=>{await RevEditor.setEnabled(true);const a=await RevEditor.ready();return a.available===true? a:Promise.reject(Error('unavailable'));})()")):b.close();return False
        def load(sc): return ev('RevEditor.loadScene("primary",'+json.dumps(sc,separators=(',',':'))+')')
        def scene(): return ev('RevEditor.getScene("primary")')
        def count(): return len(scene()['elements'])
        def synthetic():
            s=blank();s['elements']=[rectangle(1)];s['elements'][0].update(x=150,y=100);s['appState']['gridSize']=20;load(s);back=scene();assert back['elements'][0]['id']=='qa-rect-1';p.screenshot(path=str(out/'native-primary.png'));return {'native_elements':len(back['elements']),'element_id':back['elements'][0]['id'],'canvas_layers':p.locator('.excalidraw canvas').count()}
        r.run('standard_scene_roundtrip',synthetic)
        def start():
            result=ev("(async()=>{RevKeyboard.init({isActive:()=>true,getPane:()=> 'primary'});await RevEditor.focus();await RevEditor.command('primary',{type:'select',ids:['qa-rect-1']});return {commands:RevKeyboard.commands().length,selected:(await RevEditor.getView()).selectedElementIds};})()");assert result['selected'].get('qa-rect-1');return result
        r.run('keyboard_setup',start)
        def diagonal(h,v):
            s=blank();e=rectangle(1);e.update(x=130,y=230);s['elements']=[e];load(s);ev("RevEditor.command('primary',{type:'select',ids:['qa-rect-1']})");ev('RevEditor.focus()');p.wait_for_timeout(120);p.keyboard.down(h);p.keyboard.down(v);p.wait_for_timeout(590);q=scene()['elements'][0];dx,dy=(q['x']-130,q['y']-230);p.keyboard.up(v);p.wait_for_timeout(150);p.keyboard.up(h);p.wait_for_timeout(100);after=scene()['elements'][0];assert (dx>5 if h=='ArrowRight' else dx< -5) and (dy>5 if v=='ArrowDown' else dy< -5),(dx,dy);assert abs(after['x']-q['x'])>4,'Releasing one key did not preserve horizontal motion';p.wait_for_timeout(130);stopped=scene()['elements'][0];assert (stopped['x'],stopped['y'])==(after['x'],after['y']),'Continued after keyup';return {'dx':round(dx,2),'dy':round(dy,2),'continued_horizontal_after_vertical_release':round(after['x']-q['x'],2),'after_keyup_stable':True}
        for h in ['ArrowLeft','ArrowRight']:
            for v in ['ArrowUp','ArrowDown']:r.run('diagonal_'+h[5:]+'_'+v[5:],lambda h=h,v=v:diagonal(h,v))
        def grow():
            ev("RevEditor.command('primary',{type:'select',ids:['qa-rect-1']})");ev('RevEditor.focus()');p.wait_for_timeout(100);before=scene()['elements'][0];p.keyboard.press('Alt+e');p.wait_for_timeout(150);ev('RevKeyboard.flush()');after=scene()['elements'][0];assert after['width']>before['width'] and after['height']>before['height'],(before['width'],after['width']);return {'width_before':before['width'],'width_after':after['width'],'height_before':before['height'],'height_after':after['height']}
        r.run('extension_only_alt_e_resize',grow)
        def input_guard():
            before=scene()['elements'];p.evaluate("""()=>{const e=document.createElement('input');e.id='synthetic-native-input';e.type='text';document.body.append(e);e.focus();}""");p.keyboard.type('abc');p.keyboard.press('ArrowLeft');p.keyboard.type('X');val=p.locator('#synthetic-native-input').input_value();p.locator('#synthetic-native-input').evaluate('(e)=>e.remove()');after=scene()['elements'];assert val=='abXc' and [(e['id'],e['x'],e['y']) for e in before]==[(e['id'],e['x'],e['y']) for e in after];return val
        r.run('native_text_edit_guard',input_guard)
        def newbranch():
            ev("RevEditor.focus()");ev("RevEditor.command('primary',{type:'select',ids:['qa-rect-1']})");n=count();p.keyboard.press('Control+ArrowRight');p.wait_for_timeout(200);ev('RevKeyboard.flush()');s=scene();assert len(s['elements'])>=n+2 and any(e['type']=='arrow' for e in s['elements']);return {'new_elements':len(s['elements'])-n,'types':[e['type'] for e in s['elements']]}
        r.run('connected_directional_creation',newbranch)
        def bind():
            x=ev("({denied:RevKeyboard.bind('focus.first','Alt+N'),ok:RevKeyboard.bind('focus.first','Alt+8'),back:RevKeyboard.reset('focus.first')})");assert x['denied']['ok']==False and x['ok']['ok'] and x['back']['ok'];return x
        r.run('remap_conflict_reset',bind)
        def frame_large():
            s=blank();s['elements']=[rectangle(i) for i in range(1500)];ts=time.perf_counter();load(s);load_ms=(time.perf_counter()-ts)*1000;ev("RevEditor.command('primary',{type:'select',ids:['qa-rect-0']})");ev('RevEditor.focus()');p.keyboard.down('ArrowRight');p.keyboard.down('ArrowDown');values=p.evaluate('''async()=>{let a=[];for(let i=0;i<45;i++)a.push(await new Promise(r=>requestAnimationFrame(r)));return a.slice(1).map((v,i)=>v-a[i]).sort((a,b)=>a-b)}''');p.keyboard.up('ArrowDown');p.keyboard.up('ArrowRight');assert count()==1500;r.runtime['1500_element_motion']={'load_ms':round(load_ms,1),'sample_count':len(values),'p50_ms':values[len(values)//2],'p95_ms':values[int(len(values)*.95)],'over_33ms':sum(x>33 for x in values),'viewport':[1250,850],'scope':'cloud software browser, active key held; not a hardware refresh-rate claim'};return r.runtime['1500_element_motion']
        r.run('large_scene_motion',frame_large)
        def protected():
            p.evaluate("location.hash='synthetic-local-unsupported'");p.wait_for_timeout(100);assert not ev('RevEditor.allowed()');assert ev('RevEditor.getScene().then(()=>false,()=>true)');return 'Refused scene access after nonlocal URL change (no room or real share contacted)'
        r.run('shared_url_fails_closed',protected);b.close();r.flush();return all(x['status']=='pass' for x in r.cases.values())

def check(x,w):
    assert x==w,(x,w);return x
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--extension',required=True);ap.add_argument('--browser',required=True);ap.add_argument('--output',required=True);ap.add_argument('--proxy-env',action='store_true');sys.exit(0 if run(ap.parse_args()) else 1)
