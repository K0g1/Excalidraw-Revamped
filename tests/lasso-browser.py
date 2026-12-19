#!/usr/bin/env python3
"""Offline ZIP journey with the pinned renderer, trusted pointer events and OPFS.
Uses v07-workflow.py's --zip, --digest, --browser, --version, --out and --installed.
"""
import importlib.util
import math
from pathlib import Path
import sys

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE/'acceptance'))
from live import eventually
spec=importlib.util.spec_from_file_location('maps',HERE/'acceptance'/'v08-map-workflow.py')
maps=importlib.util.module_from_spec(spec)
spec.loader.exec_module(maps)
with_boot=True
workflow=maps.workflow
native=workflow.native
api=native.NATIVE
TOOL='.excalidraw .App-toolbar .ToolIcon:is([data-testid="toolbar-selection"],[data-testid="toolbar-lasso"])'
POPUP='[data-exr-ui="selection-mode"]'


def seed(store):
    board=maps.board([
        ('start',310,230,104,72,'Dawn',20,'#b2f2bb',False),
        ('end',570,230,104,72,'Noon',20,'#a5d8ff',False),
        ('lock',775,230,104,72,'',20,'#ffc9c9',True),
        ('tilt',326,416,75,75,'',20,'#ffec99',False),
        ('gap',575,415,90,75,'',20,'#d0bfff',False),
        ('one',755,410,60,75,'',20,'#96f2d7',False),
        ('two',846,410,60,75,'',20,'#96f2d7',False)],
        [('start','end','until',0,.5)])
    for e in board['elements']:
        if e['id']=='tilt':e.update(angle=math.pi/4,roundness=None)
        if e['id'] in ('one','two'):e['groupIds']=['twins']
        if e['id']=='gap':e['type']='ellipse'
    store.evaluate("""async scene=>{
      const db=await RevWorkspaceCore.Database.open();
      try{
        const m=await RevWorkspaceCore.Manager.open(db);
        for (const path of ['Nested/Plan.excalidraw','Scratch.excalidraw','Mirror.excalidraw']){
          const current=await m.read(path);await m.save(path,scene,current.revision);
        }
      }finally{db.db.close();}
    }""",board)


def run(page,ax,disk,out,report,passed,reference,navigation_idle,*,boot):
    key=page.keyboard.press
    def view(target=page):
        return target.evaluate('()=>{const a='+api+'''.getAppState();return {
          active:a.activeTool.type,pref:a.preferredSelectionTool?.type,selected:Object.keys(a.selectedElementIds),
          groups:Object.keys(a.selectedGroupIds),cursor:a.cursorButton,undo:document.querySelector('[data-testid="button-undo"]')?.disabled,
          durable:window.durable??0,theme:a.theme,receipt:window.receipt};}''')
    def mode(name,target=page):
        def valid():
            a=view(target);return a['active']==name and a['pref']==name
        try:eventually(valid,3)
        except AssertionError:raise AssertionError((name,view(target)))
    def selected(expected,target=page):
        try:eventually(lambda:set(view(target)['selected'])==set(expected),2)
        except AssertionError:raise AssertionError((expected,view(target)))
    def position(target=page,zoom=1.15):
        return target.evaluate('z=>{let n='+api+''',a=n.getAppState();
          n.updateScene({appState:{scrollX:a.width/(2*z)-545,scrollY:a.height/(2*z)-375,zoom:{value:z}},captureUpdate:"NEVER"});
          return new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))));}''',zoom)
    def coords(target=page):
        r=target.locator('.excalidraw canvas.interactive').first.bounding_box()
        sx,sy,z=target.evaluate('()=>{let a='+api+'.getAppState();return [a.scrollX,a.scrollY,a.zoom.value]}')
        return lambda x,y:(r['x']+(x+sx)*z,r['y']+(y+sy)*z)
    def canvas_shot(name):
        # Keep full diagnostics as well as a toolbar/canvas crop for reviewing
        # the feature independently from the fixture-only file-drop footer.
        page.screenshot(path=str(out/name))
        size=page.viewport_size
        page.screenshot(path=str(out/('canvas-'+name)),clip=dict(x=0,y=0,width=size['width'],height=size['height']-80))
    def loop(points,target=page,shift=False,cancel=False,shot=None):
        at=coords(target)
        if shift:page.keyboard.down('Shift')
        page.mouse.move(*at(*points[0]));page.mouse.down()
        try:
            for p in points[1:]:page.mouse.move(*at(*p),steps=5)
            if shot:canvas_shot(shot)
            if cancel:key('Escape')
        finally:
            page.mouse.up()
            if shift:page.keyboard.up('Shift')
        eventually(lambda:view(target)['cursor']=='up',2)
    def pen(points):
        c=page.context.new_cdp_session(page)
        at=coords()
        def send(kind,x,y,pressed):
            c.send('Input.dispatchMouseEvent',dict(type=kind,x=x,y=y,pointerType='pen',
              button='left' if kind!='mouseMoved' else 'none',buttons=1 if pressed else 0,
              clickCount=1 if kind!='mouseMoved' else 0,force=.6 if pressed else 0))
        x,y=at(*points[0])
        send('mouseMoved',x,y,False)
        send('mousePressed',x,y,True)
        try:
            for p in points[1:]:
                u,v=at(*p)
                for step in range(1,6):send('mouseMoved',x+(u-x)*step/5,y+(v-y)*step/5,True)
                x,y=u,v
        finally:
            send('mouseReleased',x,y,False);c.detach()
    def toggle(target=page,keyboard=False):
        button=target.locator(TOOL).first
        if keyboard:button.focus();key('Shift+F10')
        else:button.click(button='right')
        target.locator(POPUP).wait_for(state='visible',timeout=3000)
        assert target.locator(POPUP).evaluate('e=>e.shadowRoot===null')
    def choose(which,target=page,keyboard=False):
        if keyboard:
            key('End' if which=='lasso' else 'Home');key('Enter')
        else:ax.click('Lasso select' if which=='lasso' else 'Box select','menuitemradio')
        target.locator(POPUP).wait_for(state='detached',timeout=3000)
        mode(which,target)
    def edit_focused(name):
        position()
        # This late document listener observes only keys the earlier capture
        # listeners let through. It never changes focus, selection or a key.
        # Arm before the click, not between native deselection and Alt+Enter.
        page.evaluate('''()=>{
          const c=new AbortController();
          const snap=()=>{
            const a='''+api+'''.getAppState(),f=document.activeElement;
            return {target:f?.tagName||null,canvasFocused:!!f?.matches('.excalidraw,.excalidraw canvas.interactive'),
              activeTool:a.activeTool?.type,selectedCount:Object.values(a.selectedElementIds||{}).filter(Boolean).length,
              textEditing:!!a.editingTextElement,pointEditing:!!a.selectedLinearElement?.isEditing,dialog:!!a.openDialog};
          };
          const trace=window.__qaLassoFocus={keys:[],snap,stop:()=>c.abort()};
          document.addEventListener('keydown',e=>{
            if(e.key==='Enter'&&trace.keys.length<2)trace.keys.push({alt:e.altKey,trusted:e.isTrusted,
              defaultPreventedAtDocument:e.defaultPrevented,...snap()});
          },{capture:true,passive:true,signal:c.signal});
        }''')
        step='pointer-deselect'
        try:
            page.mouse.click(*coords()(567,617))
            selected([])
            step='Alt+Enter-ring';key('Alt+Enter')
            page.locator('[data-exr-keyboard-focus]').first.wait_for(state='visible',timeout=2500)
            selected([])
            step='Enter-native-label';key('Enter')
            editor=page.locator('textarea.excalidraw-wysiwyg').first
            editor.wait_for(state='visible',timeout=3000)
            assert editor.input_value()=='Dawn'
            step='Escape-and-restored-tool';key('Escape')
            editor.wait_for(state='hidden',timeout=2500)
            key('Alt+x')
            key('v')
            mode(name)
        except Exception:
            report['keyboardFocusFailure']={'mode':name,'step':step}
            try:
                report['keyboardFocusFailure'].update(page.evaluate('''()=>{
                  const d=window.__qaLassoFocus,r=document.querySelector('[data-exr-keyboard-focus]');
                  return {documentCapture:d.keys,nativeState:d.snap(),ring:r?{hidden:r.hidden,painted:!!r.getClientRects().length}:null};
                }'''))
            except Exception: # never hide the original installed-test failure
                pass
            raise
        finally:
            if not page.is_closed():
                try:page.evaluate('()=>{window.__qaLassoFocus?.stop();delete window.__qaLassoFocus;}')
                except Exception:pass
    def open_board(tab):
        ax.click(tab,'tab');navigation_idle(ax)
        eventually(lambda:page.evaluate("!document.querySelector('.excalidraw').closest('[inert]')"))
        ax.find('Save status: Saved locally','button')
    def watch(target=page):
        target.evaluate('()=>{window.durable=0;window.receipt=null;'+api+'.onIncrement(i=>{if(i.type==="durable"){window.durable++;window.receipt=JSON.stringify(i.delta.appState).slice(0,380)}})}')
    before=disk()
    position()
    watch()
    mode('selection')
    button=page.locator(TOOL).first
    button.click()
    eventually(lambda:view()['active']=='lasso' and view()['pref']=='selection')
    key('r');eventually(lambda:view()['active']=='rectangle');key('v');mode('selection')
    button.dispatch_event('contextmenu',dict(button=2))
    assert not page.locator(POPUP).count()
    page.locator('.App-toolbar [data-testid="toolbar-rectangle"]').first.click(button='right')
    assert not page.locator(POPUP).count()
    toggle(keyboard=True)
    ax.find('Selection mode','menu');ax.find('Box select','menuitemradio')
    key('Escape')
    eventually(lambda:button.evaluate('e=>e===document.activeElement'))
    assert not page.locator(POPUP).count()
    mode('selection')
    toggle()
    page.wait_for_timeout(160)
    page.screenshot(path=str(out/'menu-light.png'))
    choose('lasso')
    passed('Only the real pointer control opens the menu. Keyboard access, Escape focus and a trusted mouse choice work')
    L=[(255,166),(722,166),(722,345),(469,345),(469,545),(255,545),(255,166)]
    expected=['start','end','start-end','tilt']
    loop(L,shot='native-loop.png')
    selected(expected)
    page.screenshot(path=str(out/'native-selection.png'))
    assert view()['undo'] and not view()['durable'],view()
    passed('Native concave lasso selects the rotated shape, bound containers and labelled arrow, not the notch or individual labels')
    # This box includes the locked object and both members of an unlocked group.
    G=[(716,179),(953,179),(953,535),(716,535),(716,179)]
    loop(G,shift=True)
    selected(expected+['one','two'])
    assert view()['groups']==['twins'],view()
    passed('Shift extends the selection, keeps groups together and skips the locked item')
    at=coords()
    page.mouse.click(*at(567,617));selected([])
    page.mouse.click(*at(615,451));selected(['gap'])
    loop(L,cancel=True)
    selected(['gap'])
    assert not view()['durable'],view()
    passed('An ordinary click selects and Escape restores the previous selection during a lasso without adding history')
    # Chromium sends a real lostpointercapture after the captured target
    # releases the current pointer. A later move/up must not commit the loop.
    page.evaluate('''()=>{window.released=null;
      addEventListener("gotpointercapture",e=>{window.captured=e.pointerId;},{once:true,capture:true});
      addEventListener("lostpointercapture",e=>{window.released=[e.pointerId,e.isTrusted];},{once:true,capture:true});
    }''')
    page.mouse.move(*at(*L[0]));page.mouse.down()
    try:
        for P in L[1:]:page.mouse.move(*at(*P),steps=4)
        selected(expected)
        page.evaluate("document.querySelector('canvas.interactive').releasePointerCapture(captured)")
        page.mouse.move(*at(230,170));page.mouse.move(*at(200,180))
    finally:page.mouse.up()
    assert page.evaluate("released?.[0]===captured && released?.[1]===true")
    selected(['gap'])
    assert not view()['durable'],view()
    passed('A browser-reported capture loss restores the previous selection and discards subsequent moves')
    page.keyboard.down('Shift')
    try:
        page.mouse.click(*at(361,451));selected(['gap','tilt'])
        page.mouse.click(*at(615,451));selected(['tilt'])
    finally:page.keyboard.up('Shift')
    page.mouse.click(*at(567,617));selected([])
    edge=[(396,199),(597,199),(597,330),(396,330),(396,199)]
    loop(edge);selected(['start-end'])
    page.mouse.click(*at(567,617));selected([])
    assert not view()['durable'],view()
    passed('Enclosing the labelled edge alone selects its arrow, never a detached caption')
    old=page.evaluate('()=>{const a='+api+'.getAppState();return [a.scrollX,a.zoom.value]}')
    x,y=at(567,617);page.mouse.move(x,y);page.mouse.down(button='middle')
    try:page.mouse.move(x+48,y-26,steps=6)
    finally:page.mouse.up(button='middle')
    page.keyboard.down('Control')
    try:page.mouse.wheel(0,110)
    finally:page.keyboard.up('Control')
    eventually(lambda:page.evaluate('old=>{const a='+api+'.getAppState();return a.scrollX!==old[0]&&a.zoom.value!==old[1]}',old))
    loop(L);selected(expected)
    assert not view()['durable'],view()
    passed('Shift-click adds and removes ordinary picks, middle pan and native Ctrl zoom retain the correct lasso coordinates')
    position()
    page.mouse.click(*coords()(567,617));selected([])
    page.evaluate('''()=>{window.penSeen=false;addEventListener('pointerdown',e=>{
      if(e.isTrusted&&e.pointerType==='pen')window.penSeen=true;
    },true)}''')
    pen(L);selected(expected)
    assert page.evaluate('penSeen') and not view()['durable'],view()
    passed('Real pen pointer events draw a native selection without adding a history entry')
    page.mouse.click(*coords()(567,617));selected([])
    page.locator('.App-toolbar [data-testid="toolbar-rectangle"]').first.click()
    eventually(lambda:view()['active']=='rectangle')
    page.locator(TOOL).first.click()
    mode('lasso')
    key('r');eventually(lambda:view()['active']=='rectangle');key('v');mode('lasso')
    assert before==disk() and not view()['durable'],view()
    passed('Shape and V switch back to the chosen mode without changing the drawing')
    page.set_viewport_size(dict(width=930,height=900))
    page.locator('.App-toolbar--compact').first.wait_for(timeout=3000)
    mode('lasso')
    button.click()
    page.locator(POPUP).wait_for(state='visible',timeout=3000)
    choose('selection',keyboard=True)
    key('r');eventually(lambda:view()['active']=='rectangle')
    button.click();mode('selection')
    toggle();choose('lasso')
    passed('A compact toolbar reuses the saved-mode picker, and clicking from a drawing tool activates its pointer')
    page.set_viewport_size(dict(width=1630,height=960))
    page.locator('.App-toolbar:not(.App-toolbar--compact)').first.wait_for(timeout=3000)
    mode('lasso')
    passed('Changing from compact back to desktop toolbar restores the preferred native pointer')
    position()
    toggle();page.wait_for_timeout(150)
    page.screenshot(path=str(out/'chosen-light.png'));key('Escape')
    open_board('Scratch');mode('lasso')
    position()
    xy=coords()
    page.mouse.click(*xy(616,451));selected(['gap'])
    old_x=lambda:next(e['x'] for e in native.native_elements(page) if e['id']=='gap')
    start_x=old_x()
    page.mouse.move(*xy(616,451));page.mouse.down()
    try:page.mouse.move(*xy(699,488),steps=8)
    finally:page.mouse.up()
    eventually(lambda:old_x()>start_x+65)
    loop(L);selected(expected)
    key('Control+z');eventually(lambda:abs(old_x()-start_x)<.01)
    key('Control+Shift+z');eventually(lambda:old_x()>start_x+65)
    key('Control+z');eventually(lambda:abs(old_x()-start_x)<.01)
    passed('A selected shape still drags and a later lasso leaves that real edit as the next Undo and Redo')
    edit_focused('lasso')
    toggle();choose('selection')
    edit_focused('selection')
    passed('Alt+Enter focus followed by Enter opens the right bound label under both saved pointer modes')
    open_board('Plan');mode('selection')
    position()
    toggle();choose('selection')
    button.click();mode('selection')
    page.keyboard.down('Alt')
    try:
        xy=coords()
        page.mouse.move(*xy(*L[0]));page.mouse.down()
        try:
            for point in L[1:]:page.mouse.move(*xy(*point),steps=5)
            eventually(lambda:view()['active']=='lasso' and view()['pref']=='selection')
        finally:page.mouse.up()
    finally:page.keyboard.up('Alt')
    mode('selection')
    selected(expected)
    page.mouse.click(*coords()(567,617));selected([])
    passed('An explicit Box choice remains stable on repeated pointer clicks and permits a temporary Alt-lasso')
    loop([(255,166),(722,545)])
    selected(expected+['gap'])
    page.mouse.click(*coords()(567,617));selected([])
    key('r');eventually(lambda:view()['active']=='rectangle');key('v');mode('selection')
    ax=boot()
    mode('selection')
    toggle(keyboard=True);choose('lasso',keyboard=True)
    passed('The ordinary native rectangle includes the notch and box preference survives V and reload')
    assert not page.evaluate("()=>['localStorage','sessionStorage'].some(k=>window[k].getItem('exr.selectionMode.v1')!==null)")
    open_board('Scratch');mode('lasso');open_board('Plan');mode('lasso')
    assert before==disk()
    passed('Selection preference follows multiple board switches with the original board untouched')
    ax=boot()
    mode('lasso');assert before==disk()
    passed('The saved lasso mode survives a fresh page load and workspace resume')
    page.evaluate("()=>fixtureAsk('config',{theme:'dark'})")
    eventually(lambda:view()['theme']=='dark')
    toggle();page.wait_for_timeout(160);canvas_shot('menu-dark.png');key('Escape')
    ax.click('Mirror','treeitem',contains=True,button='right')
    with page.expect_event('framenavigated',predicate=lambda f:f.url==reference+'editor-pane.html') as attached:
        ax.click('Open in other pane','menuitem')
    other=attached.value
    native.await_native(other)
    ax.find('Mirror','tab');navigation_idle(ax)
    mode('lasso',other)
    position(page,.76)
    position(other,.76)
    loop(L,other,shot='split-native-loop.png');selected(expected,other)
    selected([],page)
    page.locator('.excalidraw').first.focus();key('r');eventually(lambda:view()['active']=='rectangle')
    toggle(other)
    choose('selection',other,keyboard=True)
    eventually(lambda:view()['pref']=='selection')
    assert view()['active']=='rectangle',view()
    page.locator('.excalidraw').first.focus();key('v');mode('selection')
    toggle(keyboard=True);choose('lasso',keyboard=True)
    mode('lasso',other)
    page.screenshot(path=str(out/'split-dark.png'))
    assert before==disk() and before==disk('Mirror.excalidraw')
    passed('The other pane inherits lasso, selects independently and synchronizes both keyboard choices without stealing another drawing tool')
    # Narrow capability shim only: remove the modern preferredSelectionTool
    # field from the host facade. The canvas, history, edits and API remain real.
    toggle();choose('selection')
    page.evaluate('()=>{const n='+api+''',get=n.getAppState;n.getAppState=()=>{
      const {preferredSelectionTool,...a}=get.call(n);return a;
    };}''')
    position(page,.74)
    watch()
    toggle()
    ax.click('Lasso select','menuitemradio')
    page.locator(POPUP).wait_for(state='detached')
    assert view()['active']=='selection'
    loop(L,shot='legacy-trail.png')
    selected(expected)
    page.mouse.click(*coords()(567,617));selected([])
    loop(L,cancel=True);selected([])
    assert before==disk() and not view()['durable'],view()
    passed('A host without the modern preference uses the empty-canvas compatibility path, native selection and cancel')
    # Entering a non-local board must remove the controls, not just disable
    # the Apply action. No navigation to an external site is performed.
    page.evaluate("location.hash='shared-fixture'")
    eventually(lambda:not page.evaluate("document.documentElement.hasAttribute('data-exr-workspace')"),4)
    page.locator(TOOL).first.click(button='right')
    assert not page.locator(POPUP).count()
    passed('A non-local board transition removes the selection controls')


if __name__=='__main__':
    workflow.main(sys.modules[__name__])
