"""Acceptance-driver proof tests; no real browser or private PDF is used here."""
import ast
import json
from pathlib import Path
import subprocess
import sys
import unittest


RUNNER=Path(__file__).resolve().parent/'acceptance'/'pdf-live.py'
source=ast.parse(RUNNER.read_text())

def bound_poll(fn, _timeout):
    for _ in range(3):
        if value:=fn():
            return value
    raise AssertionError('condition did not arrive')

support={'eventually':bound_poll,'native_target':lambda pg:(321,312)}
functions={'near','rectpoint','drag_from_hover','pdf_owned_hit','first_pdf_hover'}
code=ast.Module(body=[n for n in source.body if isinstance(n,ast.FunctionDef) and n.name in functions],type_ignores=[])
exec(compile(code,str(RUNNER),'exec'),support)


class Rig:
    def __init__(self):
        self.main_frame=object();self.mouse=self
        self.parent_frame=self.main_frame
        self.actions=[];self.seq=0;self.last=None
        self.child_owns=True;self.parent_owns=True;self.in_view=True
        self.send_hover=True;self.source_moves=False;self.fail_drag=False
        self.area={'x':865,'y':131.78125,'width':548,'height':411}
        self.normal=(.18,.19)
        self.locator_name=None

    def bring_to_front(self):
        self.actions.append('front')

    def is_detached(self):
        return False

    def frame_element(self):
        return self

    def locator(self,name):
        self.locator_name=name
        return self

    def bounding_box(self,timeout):
        return dict(self.area)

    def evaluate(self,expression,arg=None):
        if expression.startswith('(frame'):
            return {'owns':self.parent_owns,'inView':self.in_view,'local':[arg[0]-852,arg[1]-43]}
        if expression.startswith('p=>'):
            return {'owns':self.child_owns,'page':'1','tag':'DIV'}
        if expression=='window.qaGestureProof.hoverSequence':
            return self.seq
        if expression=='window.qaGestureProof.hover':
            return self.last
        raise AssertionError(expression)

    def hover(self,position,timeout):
        self.actions.append('hover')
        assert position=={'x':self.area['width']*.18,'y':self.area['height']*.19}
        if self.send_hover:
            self.seq+=1
            self.last={'seq':self.seq,'x':.18,'y':.19,'onSurface':True,'page':'1'}
        if self.source_moves:
            self.area['y']+=2.5

    def move(self,*point,steps=None):
        self.actions.append('drag-move' if steps else 'away')
        if steps and self.fail_drag:
            raise RuntimeError('failed drag')

    def down(self):
        self.actions.append('down')

    def up(self):
        self.actions.append('up')


class PdfFirstInputTest(unittest.TestCase):
    def test_ready_pointer_requires_owned_frame_and_only_one_contact(self):
        rig=Rig();receipt={}
        area=support['first_pdf_hover'](rig,rig,rig.normal,receipt)
        self.assertEqual(area,rig.area)
        self.assertEqual(rig.locator_name,'#surface.pdfPage[data-page="1"]:not([aria-busy])')
        self.assertEqual(rig.actions,['front','away','hover'])
        self.assertEqual(receipt['precondition'],'verified native hover on page 1')
        self.assertFalse(receipt['contactIssued'])
        support['drag_from_hover'](rig,(1250,411))
        self.assertEqual(rig.actions[-3:],['down','drag-move','up'])

    def test_overlay_and_outside_window_do_not_try_a_pointer(self):
        for revoked in ('child_owns','parent_owns','in_view'):
            with self.subTest(revoked=revoked):
                rig=Rig();receipt={};setattr(rig,revoked,False)
                with self.assertRaisesRegex(AssertionError,'wrong pane, or interactive overlay'):
                    support['first_pdf_hover'](rig,rig,rig.normal,receipt)
                self.assertEqual(rig.actions,['front'])
                self.assertFalse(receipt['contactIssued'])

    def test_correct_dom_is_not_a_substitute_for_new_native_hover(self):
        rig=Rig();receipt={};rig.send_hover=False
        rig.seq=5;rig.last={'seq':5,'x':.18,'y':.19,'onSurface':True,'page':'1'}
        with self.assertRaisesRegex(AssertionError,'waiting for fresh trusted mouse hover'):
            support['first_pdf_hover'](rig,rig,rig.normal,receipt)
        self.assertTrue(receipt['beforeHover']['child']['owns'])
        self.assertNotIn('down',rig.actions)
        self.assertFalse(receipt['contactIssued'])

    def test_fresh_hover_does_not_approve_a_moved_pdf_page(self):
        rig=Rig();receipt={};rig.source_moves=True
        with self.assertRaisesRegex(AssertionError,'PDF surface changed'):
            support['first_pdf_hover'](rig,rig,rig.normal,receipt)
        self.assertNotIn('down',rig.actions)
        self.assertFalse(receipt['contactIssued'])

    def test_failed_contact_releases_without_retry(self):
        rig=Rig();rig.fail_drag=True
        with self.assertRaisesRegex(RuntimeError,'failed drag'):
            support['drag_from_hover'](rig,(1250,411))
        self.assertEqual(rig.actions,['down','drag-move','up'])


class SourceManifestUniqueTest(unittest.TestCase):
    def test_required_optional_studio_overlap_counts_once(self):
        snapshot=json.loads(subprocess.check_output(
            [sys.executable,str(RUNNER.parents[2]/'scripts'/'source-manifest.py')],
            text=True,timeout=12))
        files=snapshot['files'];paths=[r['path'] for r in files]
        self.assertFalse(snapshot['missing'])
        self.assertEqual(paths,sorted(set(paths)))
        self.assertEqual(snapshot['total_bytes'],sum(r['bytes'] for r in files))
        for name in ('studio-lens.png','studio-default.png','studio-appearance.png'):
            self.assertEqual(paths.count('docs/media/'+name),1)
        self.assertIn('tests/test_pdf_capture_input.py',paths)


if __name__=='__main__':
    unittest.main()
