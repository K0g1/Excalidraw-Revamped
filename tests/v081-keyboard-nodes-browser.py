#!/usr/bin/env python3
"""v0.8.1 directional creation, per-property inheritance, real text cycling and native history.
Serves only packaged local assets and synthetic boards; does not require user data.
"""
import argparse, importlib.util, json, mimetypes, os, pathlib, sys
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright
T=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(T/'acceptance'))
from live import rectangle, blank, eventually
spec=importlib.util.spec_from_file_location('fitqa',T/'acceptance'/'fit-upgrade.py');qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
p=argparse.ArgumentParser();p.add_argument('--extension',type=pathlib.Path,default=T.parent/'extension');p.add_argument('--out',type=pathlib.Path,required=True);p.add_argument('--browser',default=os.environ.get('CHROMIUM_PATH'));args=p.parse_args();ext=args.extension.resolve();args.out.mkdir(exist_ok=True,parents=True)
site='https://excalidraw.com/'; origin='https://local-editor.test'; records={}
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--disable-dev-shm-usage']);c=b.new_context(viewport={'width':1240,'height':850})
    # Observe this one real key before the bundled editor installs its capture
    # handlers. The timer reads the final defaultPrevented value after dispatch.
    c.add_init_script('''(()=>{window.__qaGraveKeys=[];addEventListener('keydown',e=>{
      if(!e.isTrusted||e.code!=='Backquote')return;
      const a={key:e.key,tag:e.target?.tagName,canvas:!!e.target?.closest?.('.excalidraw')};
      window.__qaGraveKeys.push(a);setTimeout(()=>{a.prevented=e.defaultPrevented;},0);
    },true);})()''')
    tab=c.new_page()
    def route(r):
        u=r.request.url
        if u==site: return r.fulfill(content_type='text/html',body=f'<style>*{{margin:0}}iframe{{width:100vw;height:100vh;border:0;display:block}}</style><iframe src="{origin}/editor-pane.html"></iframe>')
        if u.startswith(origin+'/'):
            f=(ext/unquote(urlsplit(u).path).lstrip('/')).resolve()
            if f.is_relative_to(ext) and f.is_file():return r.fulfill(content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes())
        return r.abort()
    c.route('**/*',route);tab.goto(site);f=next(f for f in tab.frames if f.url.startswith(origin))
    tab.evaluate('''origin=>{const c=new MessageChannel(),pending=new Map();let i=0;
       window.ask=(op,value)=>new Promise((ok,no)=>{const id=++i;pending.set(id,[ok,no]);c.port1.postMessage({id,op,value});});
       c.port1.onmessage=({data:m})=>{if(!m.id)return;const h=pending.get(m.id);pending.delete(m.id);m.ok?h[0](m.result):h[1](Error(m.error));};
       document.querySelector('iframe').contentWindow.postMessage({kind:'excalidraw-revamped:secondary-v1'},origin,[c.port2]);}''',origin)
    def ask(op,v=None):return tab.evaluate('([o,v])=>ask(o,v)',[op,v])
    assert ask('ready')['available'];qa.await_native(f)


    def key(k):
        tab.keyboard.press(k);tab.wait_for_timeout(85);f.evaluate('()=>RevKeyboard.flush()')
        tab.wait_for_timeout(35)
    def cfg(x):
        out=f.evaluate('x=>RevKeyboard.configure(x)',x)
        assert out['ok'],out
    def native():return qa.native_elements(f)
    def ident(es):return {e['id']:e for e in es}
    def selected():return list(ask('view')['selectedElementIds'])
    def status():return f.locator('#notice').inner_text() if f.locator('#notice').count() else ''
    def load(sc):
        ask('load',sc);tab.wait_for_timeout(100);ask('focus');key('v')
    def reset_selection(ids):
        f.evaluate("()=>RevKeyboard.clearFocus()");qa.select_native(f,ids);tab.wait_for_timeout(70)
    def text_edit(words,indent=False):
        key('Enter');field=f.locator('textarea.excalidraw-wysiwyg');field.wait_for(timeout=3300)
        field.fill(words)
        if indent:
            key('Tab');assert field.input_value()=='    '+words,field.input_value()
            key('Shift+Tab');assert field.input_value()==words,field.input_value()
        key('Escape');field.wait_for(state='detached',timeout=3300)
    # Real focus witnesses before/after the native editor. No custom handlers
    # synthesize Tab or focus: Chromium must do that using the original key.
    f.evaluate('''()=>{const board=document.getElementById('board');
      for(const side of ['before','after']){const b=document.createElement('button');b.textContent=side+' board';
        b.style.cssText='position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';board[side](b);}}''')
    def browser_tab(k,after_escape=False):
        root=f.locator('.excalidraw');root.focus()
        assert f.evaluate("document.activeElement===document.querySelector('.excalidraw')")
        if after_escape:tab.keyboard.press('Escape') # deliberately no view/RAF delay
        tab.keyboard.press(k)
        eventually(lambda:f.evaluate("document.activeElement!==document.querySelector('.excalidraw')"),3)
        assert not f.locator('.convert-element-type-popup:visible').count(),'the old Excalidraw Tab converter must stay closed'
    def snap(k):
        tab.screenshot(path=str(args.out/(k+'.png')),timeout=4000)
    cycle_trace=[]
    def report(status,failure=None):
        data={'browser':b.version,'status':status,'checks':records,'cycleTrace':cycle_trace}
        if failure:data['failure']=failure
        (args.out/'results.json').write_text(json.dumps(data,indent=2)+'\n')
    def cycle_state(id):
        view=ask('view');element=ident(native()).get(id)
        details=f.evaluate('''()=>({focused:document.hasFocus(),canvas:!!document.activeElement?.matches('.excalidraw,canvas.interactive'),
          target:document.activeElement?.tagName,key:window.__qaGraveKeys.at(-1)||null})''')
        return {'node':id,'type':(element or {}).get('type'),'selected':list(view['selectedElementIds']),
                'editing':view.get('editing'),'tool':view.get('activeTool'),'notice':status(),**details}
    def pick_shape(id):
        # A previously selected native box enters WYSIWYG on a single click
        # on its wrapped label. Choose one *actual native body hit*, not a
        # hard-coded percentage that can land on text or a managed edge.
        point=f.evaluate('''id=>{const api=NATIVE_TOKEN,a=api.getAppState(),z=a.zoom.value;
          const canvas=document.querySelector('.excalidraw canvas.interactive');
          const key=Object.getOwnPropertyNames(canvas).find(k=>k.startsWith('__reactFiber$'));
          let fiber=canvas[key],app;while(fiber&&!app){const instance=fiber.stateNode;
            if(typeof instance?.getElementAtPosition==='function'&&typeof instance.text?.getSelectedTextEditingContainerAtPosition==='function')app=instance;
            fiber=fiber.return;}
          if(!app)throw Error('The packaged native hit tester is unavailable');
          const e=api.getSceneElements().find(e=>e.id===id);
          const ranks=[.5,.28,.72,.17,.83,.10,.90,.36,.64,.08,.92,.43,.57,.21,.79];
          for(const rx of ranks)for(const ry of ranks){
            const x=e.x+e.width*rx,y=e.y+e.height*ry;
            const cx=a.offsetLeft+(x+a.scrollX)*z,cy=a.offsetTop+(y+a.scrollY)*z;
            if(!document.elementFromPoint(cx,cy)?.matches('canvas.interactive'))continue;
            const hit=app.getElementAtPosition(x,y),withText=app.getElementAtPosition(x,y,{includeBoundTextElement:true});
            if(hit?.id!==id||withText?.id!==id||app.text.getSelectedTextEditingContainerAtPosition(hit,{x,y}))continue;
            // Eight stock resize handles. Their clickable footprint extends
            // in viewport pixels, so perform this test AFTER applying zoom.
            if([0,.5,1].some(hx=>[0,.5,1].some(hy=>(hx!==.5||hy!==.5)&&Math.hypot((rx-hx)*e.width*z,(ry-hy)*e.height*z)<12)))continue;
            return {x:cx,y:cy,scenePoint:[x,y],nativeHit:hit.id,includingText:withText.id,rx,ry};
          }throw Error('No visible shape-body point distinct from its native label, line, and handles');
        }'''.replace('NATIVE_TOKEN',qa.NATIVE),id)
        frame=f.frame_element().bounding_box();assert frame
        step={'bodyClick':point,'expectedNode':id,'before':cycle_state(id)};cycle_trace.append(step)
        tab.mouse.click(frame['x']+point['x'],frame['y']+point['y'])
        try:eventually(lambda:selected()==[id] and not ask('view').get('editing'),4)
        except AssertionError as exc:
            step['after']=cycle_state(id);raise AssertionError(step) from exc
        f.evaluate('()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))')
        step['after']=cycle_state(id)
    def cycle_step(id,start,want):
        before=cycle_state(id);step={'before':before,'expectedType':want};cycle_trace.append(step)
        assert before['type']==start and before['selected']==[id] and before['focused'] and before['canvas'] and not before['editing'],step
        key('Backquote')
        try:eventually(lambda:ident(native()).get(id,{}).get('type')==want,4)
        except AssertionError as exc:
            step['after']=cycle_state(id)
            raise AssertionError(step) from exc
        step['after']=cycle_state(id)
        assert step['after']['key'] and step['after']['key'].get('prevented') is True,step
        return ident(native())[id]
    errors=[];tab.on('pageerror',lambda e:errors.append(str(e)))
    cfg({'defaultShapeType':'ellipse','defaultStrokeColor':'#a03261','defaultFillColor':'#eae4ce','defaultStrokeWidth':3.5,
         'defaultArrowWidth':6,'defaultWidth':210,'defaultHeight':116,'defaultFontFamily':2,'defaultFontSize':32,
         'defaultFillStyle':'solid','defaultStrokeStyle':'dashed','defaultRoughness':0,'defaultOpacity':87})
    load(blank());key('Control+Enter');root=native()[0];parent=root['id']
    assert [root[k] for k in ('type','strokeColor','backgroundColor','width','height','strokeWidth','roughness','opacity')]==['ellipse','#a03261','#eae4ce',210,116,3.5,0,87],root
    assert not any(e['type']=='text' for e in native())
    for chord in ('Tab','Shift+Tab'):
        browser_tab(chord);assert selected()==[parent] and ident(native())[parent]['type']=='ellipse'
    records['isolatedCmdEnterPreservesRealBrowserTab']=True
    reset_selection([parent]);text_edit('Root line');label=next(e for e in native() if e.get('containerId')==parent)
    assert (label['fontSize'],label['fontFamily'])==(32,2),label
    records['defaultShapeAndFirstNativeFont']=True
    reset_selection([parent])
    cfg({'defaultShapeType':'rectangle','defaultStrokeColor':'#363933','defaultFillColor':'#a5bbd0',
         'defaultStrokeWidth':1,'defaultWidth':140,'defaultHeight':80,'defaultFontSize':17,'defaultFontFamily':6,'defaultArrowWidth':2,
         'branchInheritFill':False,'branchInheritStroke':True,'branchInheritStrokeWidth':False,'branchInheritSize':False,
         'branchInheritFontSize':True,'branchInheritFontFamily':True})
    key('Control+Alt+ArrowRight')
    created=native();wire=next(e for e in created if e['type']=='arrow');edge=wire['id'];child=wire['endBinding']['elementId'];ch=ident(created)[child]
    assert selected()==[edge],(selected(),status())
    assert [ch[k] for k in ('type','strokeColor','backgroundColor','width','height','strokeWidth')]==['ellipse','#a03261','#a5bbd0',140,80,1],ch
    assert wire['strokeWidth']==6,wire
    assert ch['customData']['revampedNodeStyleV1']['fontSize']==32
    text_edit('Parent to child',indent=True);arrow_label=next(e for e in native() if e.get('containerId')==edge)
    key('Tab');assert selected()==[child],(selected(),status())
    text_edit('Seed words');child_label=next(e for e in native() if e.get('containerId')==child)
    assert child_label['fontSize']==32 and child_label['fontFamily']==2,child_label
    key('Shift+Tab');assert selected()==[edge],(selected(),status())
    key('Tab');assert selected()==[child],selected()
    browser_tab('Tab');assert selected()==[child]
    for chord in ('Tab','Shift+Tab'):
        reset_selection([parent]);key('Alt+f');assert selected()==[edge]
        browser_tab(chord,after_escape=True);assert not selected()
        assert not f.locator('[data-exr-keyboard-focus]:visible').count()
    records['terminalAndImmediatePostEscapeFocusTraversal']=True
    records['arrowFirstAndTab']=True
    reset_selection([parent]);key('Control+ArrowDown');ordinary=selected()[0]
    assert ordinary!=edge and ident(native())[ordinary]['type']=='ellipse'
    ordinary_wire=next(e for e in native() if e.get('endBinding',{} ) and e['endBinding'].get('elementId')==ordinary)
    reset_selection([parent]);key('Control+Enter');standalone=ident(native())[selected()[0]]
    assert standalone['type']=='rectangle' and standalone['width']==140 and standalone['strokeColor']=='#363933',standalone
    records['normalBranchAndConfiguredCmdEnter']=True
    # A real manually added second incoming arrow must not be cascade-deleted.
    reset_selection([ordinary]);key('Alt+Enter')
    # Use a drawn synthetic *native* second arrow (there is no creation receipt).
    def add_manual():
        return f.evaluate("([a,b])=>{const api=NATIVE_TOKEN;const old=api.getSceneElements(),map=new Map(old.map(e=>[e.id,e])),original=old.find(e=>e.type==='arrow'&&e.endBinding.elementId===b);\n          const arrow={...structuredClone(original),id:'manual-extra',customData:{},boundElements:[],index:null,version:1,versionNonce:733,\n            startBinding:{...original.startBinding,elementId:a},endBinding:{...original.endBinding,elementId:b}};\n          api.updateScene({elements:old.map(e=>e.id===a||e.id===b?{...e,version:e.version+1,versionNonce:e.versionNonce+1,boundElements:[...(e.boundElements||[]),{type:'arrow',id:arrow.id}]}:e).concat(arrow),captureUpdate:'IMMEDIATELY'});return arrow.id;}".replace('NATIVE_TOKEN',qa.NATIVE),[ordinary,child])
    manual=add_manual();reset_selection([child]);before=ident(native())
    key('Backspace');after=ident(native())
    assert not set([child,edge,child_label['id'],arrow_label['id']])&set(after),(selected(),list(after),status())
    assert manual in after and after[manual].get('endBinding') is None and parent in after and ordinary_wire['id'] in after
    key('Control+z');undone=ident(native())
    assert set(undone)==set(before) and undone[edge]['endBinding']['elementId']==child,(set(undone),set(before))
    key('Control+Shift+z');assert set(ident(native()))==set(after)
    key('Control+z');records['cascadeWithLabelsManualEdgeAndSingleUndoRedo']=True
    reset_selection([child])
    trash=f.locator('.selected-shape-actions .buttonList > button[aria-label="Delete"]:visible,.compact-action-item > button[aria-label="Delete"]:visible').first
    trash.wait_for(timeout=4500);trash.click()
    eventually(lambda:child not in ident(native()),4)
    clicked=ident(native());assert set(clicked)==set(after) and clicked[manual].get('endBinding') is None
    key('Control+z');assert set(ident(native()))==set(before)
    key('Control+Shift+z');assert set(ident(native()))==set(after)
    key('Control+z')
    try:
        restored=ident(native());cycle_trace.append({'inspectorUndo':cycle_state(child)})
        assert set(restored)==set(before) and restored[child]['type']=='ellipse',cycle_trace[-1]
        assert restored[edge]['endBinding']['elementId']==restored[manual]['endBinding']['elementId']==child
        records['nativeInspectorTrashSingleUndoAndManualWireProtection']=True
        # Keep the restored arrow, manually bound second arrow and caption in
        # the same drawing while exercising the complete native type cycle.
        pick_shape(child);cycle_step(child,'ellipse','diamond');cycle_step(child,'diamond','rectangle')
        plain=cycle_step(child,'rectangle','text')
        assert not plain.get('containerId') and plain['originalText']=='Seed words',(plain,status())
        assert child_label['id'] not in ident(native()) and ident(native())[edge]['endBinding']['elementId']==child
        snap('standalone-text-node')
        key('Control+z');assert ident(native())[child]['type']=='rectangle' and child_label['id'] in ident(native()),cycle_state(child)
        key('Control+Shift+z');assert ident(native())[child]['type']=='text' and child_label['id'] not in ident(native()),cycle_state(child)
        # Test serialization between cycle steps, not only in-memory tombstones.
        scene=ask('scene');load(scene);reset_selection([child])
        text_edit('Edited plain text')
        # Native Escape commits the textarea and leaves its object selected.
        # Do not clear the pane's history/view cache before going back to a box.
        cycle_step(child,'text','ellipse')
        again=ident(native());assert again[child_label['id']]['originalText']=='Edited plain text',cycle_state(child)
        assert again[child_label['id']]['containerId']==child and again[edge]['endBinding']['elementId']==child
        assert again[manual]['endBinding']['elementId']==child and again[arrow_label['id']]['originalText']=='Parent to child'
        assert again[child]['strokeColor']=='#a03261' and again[edge]['strokeWidth']==6,again[child]
        records['realCyclePreservesContentStylesGraphUndoRedoAndReload']=True
        pick_shape(standalone['id']);cycle_step(standalone['id'],'rectangle','text');cycle_step(standalone['id'],'text','ellipse')
        assert not any(e.get('containerId')==standalone['id'] for e in native())
        records['unlabelledNodeCyclesWithoutInventingBoundLabel']=True
        assert not errors,errors
    except Exception as exc:
        report('FAIL',str(exc) or type(exc).__name__)
        try:snap('failed-native-cycle')
        except Exception:pass
        raise
    report('PASS');print(json.dumps(records,indent=2))
