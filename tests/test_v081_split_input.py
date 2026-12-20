"""Boundary tests for the acceptance input oracle; not a substitute for a browser run."""
import importlib.util
from pathlib import Path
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


if __name__=='__main__':unittest.main()
