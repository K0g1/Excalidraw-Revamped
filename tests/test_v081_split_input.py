"""Boundary tests for the acceptance input oracle; not a substitute for a browser run."""
import ast
import importlib.util
from pathlib import Path
import subprocess
import unittest

module_path=Path(__file__).resolve().parent/'acceptance'/'canvas_input.py'
spec=importlib.util.spec_from_file_location('split_input_for_test',module_path)
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)


class Owner:
    def __init__(self):self.box={'x':640,'y':43,'width':376,'height':494};self.exact=True
    def bounding_box(self):return self.box.copy()
    def evaluate(self,*args):return {'atFrame':self.exact}


class Surface:
    def __init__(self,parent=None):
        self.parent_frame=parent;self.owner=Owner() if parent else None
        self.events=[];self.canvas=True;self.selector=None
    def is_detached(self):return False
    def frame_element(self):return self.owner
    def evaluate(self,js,*args):
        if 'AbortController' in js:self.selector=args[0];return None
        if 'qaOwnedCanvasInput.seq' in js:return {'seq':len(self.events),'events':self.events.copy()}
        if 'elementFromPoint' in js:
            if 'interactive:hit?.matches(selector)' not in js:raise AssertionError('Use the live input canvas, not the static wrapper')
            self.selector=args[0][1]
            return {'interactive':self.canvas,'tag':'CANVAS' if self.canvas else 'DIV',
                'classes':'excalidraw__canvas interactive' if self.canvas else 'overlay'}
        raise ValueError(js)


class Mouse:
    def __init__(self,surface):
        self.surface=surface;self.actions=[];self.local=(0,0);self.send_move=True;self.bad_up=False
    def _event(self,kind,buttons,button):
        ev={'type':kind,'seq':1+len(self.surface.events),'x':self.local[0],'y':self.local[1],
            'buttons':buttons,'button':button,'shift':False,'canvas':self.surface.canvas}
        self.surface.events.append(ev)
    def move(self,x,y,steps):
        b=self.surface.owner.box if self.surface.owner else {'x':0,'y':0}
        self.local=(x-b['x'],y-b['y']);self.actions.append(('move',x,y))
        if self.send_move:self._event('pointermove',0,-1)
    def down(self):
        self.actions.append(('down',*self.local));self._event('pointerdown',1,0)
    def up(self):
        self.actions.append(('up',*self.local));self._event('pointerup',0,1 if self.bad_up else 0)


class Page:
    def __init__(self,child=False):
        self.main_frame=Surface()
        self.surface=Surface(self.main_frame) if child else self.main_frame
        self.mouse=Mouse(self.surface)
    def evaluate(self,js):return {'x':0,'y':0,'width':1016,'height':537}


class FirstPhysicalPickTest(unittest.TestCase):
    def test_main_and_child_each_receive_exactly_one_click(self):
        for child in [False,True]:
            with self.subTest(child=child):
                page=Page(child);pointer=mod.TrustedFrameCanvasPointer(page,page.surface)
                receipt=pointer.click(lambda:(160,125))
                self.assertEqual([a[0] for a in page.mouse.actions],['move','down','up'])
                self.assertEqual([a['type'] for a in receipt['nativePointerEvents']],['pointerdown','pointerup'])
                self.assertEqual(receipt['screenPoint'],[800,168] if child else [160,125])
                self.assertEqual(receipt['livePointAfterHover'],[160,125])
                self.assertEqual(page.surface.selector,'.excalidraw canvas.excalidraw__canvas.interactive')
                self.assertEqual(receipt['canvasHit']['classes'],'excalidraw__canvas interactive')

    def test_camera_move_reprojects_without_clicking_stale_pixel(self):
        page=Page();pointer=mod.TrustedFrameCanvasPointer(page,page.surface)
        positions=iter([(100,100),(290,200)])
        r=pointer.click(lambda:next(positions,(290,200)))
        self.assertGreaterEqual(r['hoverAttempts'],2)
        clicks=[a for a in page.mouse.actions if a[0] in ('down','up')]
        self.assertEqual([a[0] for a in clicks],['down','up'])
        self.assertTrue(all(abs(a[1]-290)<=1 and a[2]==200 for a in clicks))

    def test_mouse_at_window_edge_is_not_an_offscreen_oopif_hit(self):
        # R11 Mac caption fixture: x=908+463.52 exceeds the physical content
        # width, although a hit test in the 1550px fixture returned IFRAME.
        page=Page(True);page.surface.owner.box={'x':908,'y':43,'width':642,'height':897}
        pointer=mod.TrustedFrameCanvasPointer(page,page.surface);r={}
        with self.assertRaises(AssertionError):pointer.click(lambda:(463.52,490.98),receipt=r,timeout=.01)
        self.assertFalse(r['clickIssued']);self.assertEqual(page.mouse.actions,[])
        self.assertGreater(r['screenPoint'][0],r['viewport']['width'])

    def test_overlay_or_wrong_owner_cannot_turn_into_a_successful_pick(self):
        for wrong_owner in [True,False]:
            with self.subTest(wrong_owner=wrong_owner):
                page=Page(True);p=mod.TrustedFrameCanvasPointer(page,page.surface)
                page.surface.owner.exact=not wrong_owner;page.surface.canvas=wrong_owner
                r={}
                with self.assertRaises(AssertionError):p.click(lambda:(130,90),receipt=r,timeout=.01)
                self.assertFalse(r['clickIssued']);self.assertEqual(page.mouse.actions,[])

    def test_stale_hover_never_authorizes_a_click(self):
        page=Page(True);p=mod.TrustedFrameCanvasPointer(page,page.surface)
        page.mouse.move(800,168,steps=1);page.mouse.send_move=False
        r={}
        with self.assertRaises(AssertionError):p.click(lambda:(160,125),receipt=r,timeout=.01)
        self.assertFalse(r['clickIssued'])
        self.assertTrue(all(a[0]=='move' for a in page.mouse.actions))

    def test_failed_delivery_is_not_retried(self):
        page=Page(True);p=mod.TrustedFrameCanvasPointer(page,page.surface)
        page.mouse.bad_up=True
        with self.assertRaisesRegex(AssertionError,'oneClickDidNotReachOwnedCanvas'):p.click(lambda:(110,150))
        self.assertEqual([a[0] for a in page.mouse.actions],['move','down','up'])


class LegacySplitReadinessTest(unittest.TestCase):
    file=Path(__file__).resolve().parent/'acceptance'/'live.py'
    source=ast.parse(file.read_text())

    def test_painted_surface_cannot_substitute_for_bound_unlocked_beta(self):
        scope={}
        node=next(n for n in self.source.body if isinstance(n,ast.FunctionDef) and n.name=='split_file_ready')
        exec(compile(ast.Module(body=[node],type_ignores=[]),str(self.file),'exec'),scope)
        ready=scope['split_file_ready']
        good={'interactive':True,'focused':True,'elements':[{'id':'beta-fixture'}]}
        for label,saved,unlocked,change,expected in [
            ('Beta',True,True,{},True),('Alpha',True,True,{},False),
            ('Beta',False,True,{},False),('Beta',True,False,{},False),
            ('Beta',True,True,{'focused':False},False),
            ('Beta',True,True,{'interactive':False},False),
            ('Beta',True,True,{'elements':[]},False),
        ]:
            with self.subTest(label=label,saved=saved,unlocked=unlocked,change=change):
                class Ax:
                    def nodes(self):
                        return [
                            {'role':{'value':'tab'},'name':{'value':label},'properties':[{'name':'selected','value':{'value':True}}]},
                            {'role':{'value':'button'},'name':{'value':'Save status: Saved locally' if saved else 'Save status: Saving…'}},
                        ]
                class FrameOwner:
                    def evaluate(self,source):
                        if "closest('[inert]')" not in source:raise AssertionError(source)
                        return unlocked
                receipt={}
                self.assertEqual(bool(ready(Ax(),FrameOwner(),{**good,**change},{'beta-fixture'},receipt)),expected)
                self.assertEqual((receipt['selectedTabs'],receipt['savedStatus'],receipt['unlocked']),([label],saved,unlocked))

    def test_legacy_recorder_requires_real_mouse_and_retains_tool_at_contact(self):
        source=next(n.value.value for n in self.source.body if isinstance(n,ast.Assign)
                    and any(isinstance(t,ast.Name) and t.id=='SPLIT_INPUT_RECORDER' for t in n.targets))
        runner=r"""
          const assert=require('node:assert/strict');
          const vm=require('node:vm'), source=require('node:fs').readFileSync(0,'utf8');
          const L={},window={},app={activeTool:{type:'rectangle'}},a={getAppState:()=>app,getSceneElements:()=>[]};
          const canvas={matches:()=>true,parentElement:null,__reactFiber$_:{memoizedProps:{value:a}}};
          const toolbar={matches:()=>false,closest:()=>true};
          const context={window,AbortController,document:{querySelector:()=>canvas,addEventListener(k,f,o){
            assert.equal(o.passive,true);assert.equal(o.capture,true);L[k]=f;
          }}};
          const install=vm.runInNewContext(source,context);install('input');
          const first=window.qaLegacySplitInput;install('input');assert.equal(first.abort.signal.aborted,true);
          const e={isTrusted:true,isPrimary:true,pointerType:'mouse',button:0,buttons:1,detail:1,clientX:25,clientY:28,target:canvas};
          L.pointerdown({...e,isTrusted:false}); L.pointerdown({...e,pointerType:'touch'});
          L.pointerdown({...e,isPrimary:false});
          assert.equal(window.qaLegacySplitInput.trace().seq,0);
          L.click({...e,target:toolbar,buttons:0,detail:0,isPrimary:false});
          L.click({...e,target:toolbar,buttons:0,isPrimary:false});
          L.pointerdown(e);
          app.activeTool.type='lasso';
          L.pointerup({...e,buttons:0});
          const {seq,events}=window.qaLegacySplitInput.trace();
          assert.equal(seq,3);assert.equal(events[0].rectangleTool,true);
          assert.equal(events[1].canvas,true);assert.equal(events[1].tool,'rectangle');
          assert.equal(events[2].tool,'lasso');
        """
        check=subprocess.run(['node','-e',runner],input=source,text=True,capture_output=True,timeout=10)
        self.assertEqual(check.returncode,0,check.stderr)


class DirectedBrowserInitTest(unittest.TestCase):
    def test_exact_init_source_executes_and_checks_trusted_key(self):
        # add_init_script runs this text as a script, not as evaluate(fn).
        # Execute the actual fixture source in the dependency-free CI unit
        # lane, so a bare function expression fails before a browser job.
        file=Path(__file__).resolve().parent/'acceptance'/'v081-gestures.py'
        seed=next(n for n in ast.parse(file.read_text()).body if isinstance(n,ast.FunctionDef) and n.name=='seed')
        scripts=[n.args[0].value for n in ast.walk(seed) if isinstance(n,ast.Call)
            and isinstance(n.func,ast.Attribute) and n.func.attr=='add_init_script'
            and n.args and isinstance(n.args[0],ast.Constant) and '__qaDirectedRoute' in n.args[0].value]
        self.assertEqual(len(scripts),1)
        runner=r"""
          const assert=require('node:assert/strict');
          const vm=require('node:vm'), source=require('node:fs').readFileSync(0,'utf8');
          const listeners={},window={addEventListener(k,cb){listeners[k]=cb;}};
          const env={self:window,top:window,window,location:{origin:'https://excalidraw.com',pathname:'/'},
            document:{hasFocus:()=>true}};
          vm.runInNewContext(source,env);
          const recorder=window.__qaDirectedRoute;
          assert.ok(recorder,'Playwright init source must invoke the recorder');
          recorder.trace={input:[],route:[]};
          const key={code:'Tab',isTrusted:true,altKey:false,shiftKey:false,repeat:false,target:{closest:()=>true}};
          listeners.keydown({...key,isTrusted:false}); listeners.keydown(key);
          assert.equal(recorder.trace.input.length,1);
          assert.equal(recorder.trace.input[0].code,'Tab');
          const route={detail:JSON.stringify(['out',null,1,null,'token','prior']),defaultPrevented:false};
          listeners['exr-keyboard-tab-route-v1'](route); route.defaultPrevented=true;
          assert.equal(recorder.trace.route[0].event.defaultPrevented,true);
          assert.equal(recorder.trace.route[0].projected,true);
        """
        check=subprocess.run(['node','-e',runner],input=scripts[0],text=True,capture_output=True,timeout=10)
        self.assertEqual(check.returncode,0,check.stderr)


if __name__=='__main__':unittest.main()
