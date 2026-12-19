#!/usr/bin/env python3
"""Real Chrome/pinned Excalidraw component: keyboard locks, focus, and connector guards.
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
    b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--disable-dev-shm-usage']);c=b.new_context(viewport={'width':1240,'height':850});tab=c.new_page()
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
    

    def fixture(*specs):
        sc=blank()
        for i,spec in enumerate(specs):
            e=rectangle(i+1);e.update(id='a' if not i else 'b',x=330+i*190,y=260,width=100,height=66,backgroundColor='#9ed6bf',locked=False,boundElements=[],groupIds=[])
            e.update(spec);sc['elements'].append(e)
        return sc
    def reset(sc):
        ask('load',sc)
        f.evaluate('()=>'+qa.NATIVE+'.updateScene({appState:{scrollX:0,scrollY:0,zoom:{value:1}},captureUpdate:"NEVER"})')
        tab.wait_for_timeout(100);ask('focus');tab.keyboard.press('v')
    def key(k):
        tab.keyboard.press(k);tab.wait_for_timeout(75)
    def xy(id):
        e=next(e for e in qa.native_elements(f) if e['id']==id);return e['x'],e['y']
    def ring():
        return f.evaluate("()=>{const el=document.querySelector('[data-exr-keyboard-focus]');return el&&!el.hidden?el.getBoundingClientRect().x:null;}")
    def native_update(code):
        return f.evaluate('()=>{const a='+qa.NATIVE+';'+code+'}')
    def notice():
        return f.locator('#notice').inner_text() if f.locator('#notice').count() else ''
    # A keyboard focus ring can reach a locked shape even though a normal native
    # pointer click would not select it. Only the test fixtures use the native API.
    reset(fixture({'locked':True},{}));key('Alt+Enter');assert ring() is not None
    before=xy('a');key('ArrowRight');assert xy('a')==before and 'locked' in notice(),(xy('a'),notice())
    records['locked_focus_trusted_arrow_key']=True
    before=ask('scene');key('Control+ArrowRight');assert ask('scene')==before and 'locked' in notice(),notice()
    records['locked_focus_cannot_create_branch']={'before':len(before['elements']),'after':len(ask('scene')['elements'])}
    reset(fixture({},{}));key('Alt+Enter');branch_before=qa.native_elements(f)
    key('Control+ArrowRight');created=qa.native_elements(f)
    assert len(created)==len(branch_before)+2 and len([e for e in created if e['type']=='arrow'])==1,(len(created),notice())
    edge=next(e for e in created if e['type']=='arrow');target=edge['endBinding']['elementId']
    assert edge['startBinding']['elementId']=='a' and all(any(r['id']==edge['id'] for r in next(e for e in created if e['id']==i)['boundElements']) for i in ['a',target])
    key('Control+z');undone=qa.native_elements(f)
    assert [e['id'] for e in undone]==[e['id'] for e in branch_before] and not next(e for e in undone if e['id']=='a')['boundElements']
    key('Control+Shift+z');redone=qa.native_elements(f)
    assert [e['id'] for e in redone]==[e['id'] for e in created] and next(e for e in redone if e['id']==edge['id'])['endBinding']['elementId']==target
    records['unlocked_connected_branch_one_undo_redo']=[len(branch_before),len(created),len(undone),len(redone)]
    # Hold only the result of a real native read. All drawing replacements
    # still use the packaged renderer, and focus is issued by a trusted key.
    reset(fixture({'id':'old','x':20}));f.evaluate("""()=>{const ed=RevEditor,read=ed.getElements;window.looked=false;
      ed.getElements=async(...args)=>{const old=await read.apply(ed,args);ed.getElements=read;window.looked=true;
        await new Promise(resolve=>window.finishRead=resolve);return old;};}""")
    tab.keyboard.press('Alt+Enter');f.wait_for_function('window.looked===true')
    reset(fixture({'id':'fresh','x':500}));before=ask('scene')
    f.evaluate('()=>finishRead()');f.evaluate('()=>RevKeyboard.flush()')
    assert ring() is None and ask('scene')==before,(ring(),notice())
    key('Alt+Enter');expected=eventually(lambda:(r if (r:=ring()) is not None and abs(r-496)<.6 else False),4)
    records['held_native_read_cannot_paint_old_ring']={'oldRingOnNewBoard':False,'newRing':expected,'newSceneUnchanged':ask('scene')==before}
    reset(fixture({},{}));key('Alt+Enter');old=ring();assert old is not None
    native_update("""a.updateScene({elements:a.getSceneElements().map(e=>e.id==='a'?{...e,x:e.x+123,version:e.version+1,versionNonce:e.versionNonce+1}:e),captureUpdate:'IMMEDIATELY'});""")
    moved=eventually(lambda:(v if (v:=ring()) is not None and abs(v-old-123)<.6 else False),4)
    key('Control+z');eventually(lambda:(v:=ring()) is not None and abs(v-old)<.6,4)
    key('Control+Shift+z');eventually(lambda:(v:=ring()) is not None and abs(v-moved)<.6,4)
    native_update("""a.updateScene({elements:a.getSceneElements().map(e=>e.id==='a'?{...e,isDeleted:true,version:e.version+1,versionNonce:e.versionNonce+1}:e),captureUpdate:'IMMEDIATELY'});""")
    eventually(lambda:ring() is None,4)
    records['focus_native_move_undo_redo_delete']={'before':old,'after':moved,'deletedRing':ring()}
    reset(fixture({},{}));key('Alt+Enter');before=xy('a');old=ring();tab.keyboard.down('ArrowRight');tab.wait_for_timeout(260);tab.keyboard.up('ArrowRight');tab.wait_for_timeout(160)
    new=xy('a');assert new[0]>before[0]+1 and abs((ring()-old)-(new[0]-before[0]))<.65,(new,before,ring(),old,notice())
    key('Control+z');assert xy('a')==before
    key('Control+Shift+z');assert xy('a')==new
    records['held_move_tracks_geometry_and_one_undo_redo']={'before':before,'after':new}
    # Keep the IDs of the preceding board but give its copy a distinct native
    # history baseline. Undo must not erase the shape or restore its old file.
    reset(fixture({'x':720},{}));key('Alt+Enter');old=xy('a');key('ArrowLeft');assert xy('a')==(old[0]-1,old[1])
    key('Control+z');assert xy('a')==old
    records['reused_ids_older_board_undo_uses_current_drawing']=True
    reset(fixture({},{'x':330}));key('Alt+Enter');key('Alt+m');key('Alt+n');key('Alt+m');key('Alt+k')
    assert 'farther apart' in notice() and not any(e['type']=='arrow' for e in qa.native_elements(f)),notice()
    records['stacked_marked_shapes_no_invisible_arrow']=True
    # Exercise the same key sequence that once produced a backwards arrow
    # across a three-unit gap. Check both ends, Undo/Redo and serialized reload.
    gaps={}
    for gap in (20,3,0,-20):
        reset(fixture({'height':100},{'height':100,'x':430+gap}))
        qa.select_native(f,['a']);before=ask('scene')
        for k in ('Alt+m','Alt+ArrowRight','Alt+m','Alt+k'):key(k)
        def linked():
            current=ask('scene');edge=next(e for e in current['elements'] if e['type']=='arrow')
            assert edge['startBinding']['elementId']=='a' and edge['endBinding']['elementId']=='b'
            assert edge['points'][1][0]>0 and abs(edge['points'][1][1])<.001
            for e in current['elements'][:2]:
                assert {'id':edge['id'],'type':'arrow'} in e['boundElements']
            return edge
        if gap<=0:
            assert 'farther apart' in notice() and ask('scene')==before,(gap,notice())
            gaps[gap]='refused';continue
        edge=linked();run=edge['points'][1][0];assert run==(12 if gap==20 else 1)
        assert edge['startBinding']['gap']==edge['endBinding']['gap']==(gap-run)/2
        gaps[gap]=run
        key('Control+z');assert len(qa.native_elements(f))==2 and not any(e.get('boundElements') for e in qa.native_elements(f))
        key('Control+Shift+z');redone=linked();assert redone['id']==edge['id']
        reset(ask('scene'));assert linked()['points']==redone['points']
    records['signed_gaps_native_marks_undo_redo_reopen']=gaps
    # Frame deletion detaches even locked children without changing their
    # geometry or locks. Native Delete is an independent reference operation.
    sc=fixture({'frameId':'frame'},{'frameId':'frame','locked':True})
    parent=rectangle(3);parent.update(id='frame',type='frame',name='Frame',x=300,y=215,width=405,height=195)
    sc['elements'].append(parent)
    def contents():
        return {e['id']:(e.get('frameId'),e['locked'],e['x'],e['y']) for e in qa.native_elements(f)}
    for action in ('Delete','Alt+Backspace'):
        reset(sc);qa.select_native(f,['frame']);original=contents();key(action);released=contents()
        assert set(released)=={'a','b'} and all(released[k]==(None,*original[k][1:]) for k in released)
        key('Control+z');assert contents()==original
        key('Control+Shift+z');assert contents()==released
        saved=ask('scene');reset(saved);assert contents()==released
        qa.select_native(f,['a']);key('ArrowRight');assert xy('a')==(original['a'][2]+1,original['a'][3])
        assert contents()['b']==released['b']
    records['frame_children_detached_movable_after_reopen']=True
    custom=fixture({});custom['appState'].update(gridStep=11,gridSize=35,gridModeEnabled=True)
    def grid():
        state=ask('scene')['appState']
        return [state[k] for k in ('gridStep','gridSize','gridModeEnabled')]
    for board,expected in [(custom,[11,35,True]),(fixture({}),[5,None,False]),(custom,[11,35,True])]:
        reset(board);assert grid()==expected
        qa.select_native(f,['a']);key('Alt+e')
        assert grid()==expected and qa.native_elements(f)[0]['width']==125
    records['grid_A_B_A_after_resize']=True
    # Make the next element genuinely off-screen, then drive the normal navigation
    # shortcut rather than a camera command. The native destination must be exact.
    reset(fixture({},{'x':3100,'y':1500}));assert ring() is None
    key('Alt+Enter');before_scene=ask('scene')
    v=ask('view');target=(v['width']/(2*v['zoom'])-3150,v['height']/(2*v['zoom'])-1533)
    tab.keyboard.press('Alt+n')
    def reached():
        at=ask('view');return at if abs(at['scrollX']-target[0])<.25 and abs(at['scrollY']-target[1])<.25 else False
    final=eventually(reached,6);assert ask('scene')==before_scene
    records['native_focus_navigation_destination']={'x':final['scrollX'],'y':final['scrollY'],'unchangedScene':True}

    # These are real physical key events. Only preference setup and scene
    # inspection use the component API.
    def cfg(prefs):assert f.evaluate('p=>RevKeyboard.configure(p)',prefs)['ok']
    fork=[]
    for fill,size,follow in ((True,True,False),(False,True,True),(True,False,True),(False,False,False)):
        # v0.8.1 has distinct fill and stroke inheritance switches. Set
        # opposite values so accidentally treating them as one setting fails.
        stroke=not fill
        reset(fixture({'strokeColor':'#336699'}));cfg({'branchInheritFill':fill,'branchInheritStroke':stroke,
            'defaultStrokeColor':'#382654','branchInheritSize':size,'followNewShapes':follow,'animations':False})
        key('Alt+Enter');initial=ask('view');key('Control+ArrowRight')
        scene=qa.native_elements(f);n=next(e for e in scene if e['type']=='rectangle' and e['id']!='a');at=ask('view')
        assert n['backgroundColor']==('#9ed6bf' if fill else 'transparent')
        assert n['strokeColor']==('#336699' if stroke else '#382654')
        assert (n['width'],n['height'])==((100,66) if size else (180,80))
        z=at['zoom'];cx=(n['x']+n['width']/2+at['scrollX'])*z;cy=(n['y']+n['height']/2+at['scrollY'])*z
        assert (abs(cx-at['width']/2)<.55 and abs(cy-at['height']/2)<.55) if follow else (at['scrollX']==initial['scrollX'] and at['scrollY']==initial['scrollY'])
        fork.append({'copyFill':fill,'copyStroke':stroke,'stroke':n['strokeColor'],'copySize':size,'center':follow,'width':n['width'],'height':n['height'],'background':n['backgroundColor'],'scroll':[at['scrollX'],at['scrollY']]})
    records['v06_native_branch_and_camera']=fork
    motion=[]
    for delay in (True,False):
        reset(fixture({}));cfg({'useHoldDelay':delay,'holdDelay':900});key('Alt+Enter');first=xy('a')[0]
        tab.keyboard.down('ArrowRight');tab.wait_for_timeout(110);tab.keyboard.up('ArrowRight');tab.wait_for_timeout(80)
        dx=xy('a')[0]-first;assert (dx==1 if delay else dx>3),dx
        key('Control+z');assert xy('a')[0]==first
        motion.append({'useHoldDelay':delay,'distance':dx})
    records['v06_native_held_movement']=motion
    print(json.dumps({'chromium':b.version,**records},indent=2))
    (args.out/'keyboard-observations.json').write_text(json.dumps({'chromium':b.version,**records},indent=2)+'\n')
    b.close()
