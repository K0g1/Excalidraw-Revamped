"""Negative tests of held-Command evidence oracles, not browser input substitutes."""
import base64
from copy import deepcopy
import importlib.util
from pathlib import Path
import struct
import unittest
import zlib

path=Path(__file__).resolve().parent/'acceptance'/'v081-held-branch.py'
spec=importlib.util.spec_from_file_location('held_fixture_for_tests',path)
held=importlib.util.module_from_spec(spec)
spec.loader.exec_module(held)


class BlurHandoffOracleTest(unittest.TestCase):
    @staticmethod
    def key(sequence,code,kind='keydown',meta=True):
        return {'type':kind,'code':code,'meta':meta,'ctrl':False,'alt':False,'shift':False,'repeat':False,
                'sequence':sequence,'visible':True}

    def setUp(self):
        self.trace={
            'events':[self.key(1,'MetaLeft'),self.key(2,'ArrowRight'),self.key(3,'ArrowRight','keyup')],
            'lifecycle':[{'type':'blur','sequence':5,'visible':True,'focused':False,'ghostAtEvent':True},
                         {'type':'visibilitychange','sequence':6,'visible':False,'focused':False,'ghostAtEvent':False}],
        }

    def test_true_tab_blur_precedes_release_and_observes_a_live_ghost(self):
        self.trace['events'].append(self.key(7,'MetaLeft','keyup',meta=False))
        self.assertTrue(held.blur_handoff(self.trace)['firstForegroundLossSawLiveGhost'])

    def test_forgo_claim_if_tab_is_background_but_renderer_focus_emulated(self):
        self.trace['lifecycle']=[self.trace['lifecycle'][1]]
        self.assertIsNone(held.blur_handoff(self.trace))

    def test_rejects_release_that_preceded_real_handoff(self):
        self.trace['events'].append(self.key(4,'MetaLeft','keyup',meta=False))
        self.assertIsNone(held.blur_handoff(self.trace))

    def test_rejects_shortcut_that_could_cancel_inside_editor_before_blur(self):
        self.trace['events'].append(self.key(4,'Digit1'))
        with self.assertRaisesRegex(AssertionError,'inputCouldHaveCanceledDraftBeforeBrowserBlur'):
            held.blur_handoff(self.trace)

    def test_rejects_ghost_already_gone_before_trusted_blur(self):
        self.trace['lifecycle'][0]['ghostAtEvent']=False
        with self.assertRaisesRegex(AssertionError,'ghostDisappearedBeforeTrustedForegroundLoss'):
            held.blur_handoff(self.trace)


class ReplayOracleTest(unittest.TestCase):
    def setUp(self):
        self.caption=held.BATCH_CAPTION
        self.before={
            'source':{'id':'source','type':'rectangle','version':8,'x':235,'y':262,'width':112,'height':72,
                      'boundElements':[{'id':self.caption,'type':'text'}],'strokeColor':'#25499c','index':'a0'},
            self.caption:{'id':self.caption,'type':'text','version':4,'versionNonce':67,'updated':90,'index':'a1',
                          'containerId':'source','x':247.640625,'y':286.5,'width':86.71875,'height':23,
                          'originalText':'Main idea','text':'Main idea','lineHeight':1.15,'fontSize':20},
        }

    def compare(self,replayed):
        return held.assert_replayed_originals(self.before,replayed,self.caption)

    def test_accepts_only_native_bookkeeping_and_roundoff(self):
        replayed=deepcopy(self.before)
        replayed['source']['version']=12
        replayed[self.caption].update(version=8,versionNonce=68,updated=100,index='a2',height=23+1e-12)
        observed=self.compare(replayed)
        self.assertEqual(observed['text'],'Main idea')
        self.assertEqual(observed['bookkeepingUpdates'][self.caption],
                         {'version':8,'versionNonce':68,'updated':100,'index':'a2'})

    def test_does_not_confuse_meaningful_caption_change_with_remeasurement(self):
        for field,value in [('originalText','Draft'),('text','Main idea!'),('fontSize',22),('containerId',None),
                            ('x',248.640625),('y',287.5),('width',87.71875),('height',26)]:
            with self.subTest(field=field):
                replayed=deepcopy(self.before)
                replayed[self.caption][field]=value
                with self.assertRaisesRegex(AssertionError,'replayedCaption'):
                    self.compare(replayed)

    def test_rejects_source_displacement_missing_caption_and_zorder_change(self):
        replayed=deepcopy(self.before)
        replayed['source']['x']+=1
        with self.assertRaisesRegex(AssertionError,'replayedOriginalSourceChanged'):
            self.compare(replayed)
        with self.assertRaisesRegex(AssertionError,'expectedOriginalOrder'):
            self.compare({'source':deepcopy(self.before['source'])})
        with self.assertRaisesRegex(AssertionError,'expectedOriginalOrder'):
            self.compare(dict(reversed(list(self.before.items()))))

    def test_replay_delta_allows_only_the_independently_verified_remeasured_caption(self):
        all_born=['arrow1','child1','arrow2','child2','arrow3','child3']
        undo={'added':[],'removed':all_born,'updated':['source',self.caption]}
        held.assert_branch_delta(undo,'source',all_born,undo=True,remeasured_caption=self.caption)
        with self.assertRaisesRegex(AssertionError,'expectedSingleNativeDrawingDelta'):
            held.assert_branch_delta(undo,'source',all_born,undo=True)
        with self.assertRaisesRegex(AssertionError,'expectedSingleNativeDrawingDelta'):
            held.assert_branch_delta({**undo,'updated':['source','unrelated']},'source',all_born,
                                     undo=True,remeasured_caption=self.caption)
        with self.assertRaisesRegex(AssertionError,'expectedSingleNativeDrawingDelta'):
            held.assert_branch_delta({**undo,'removed':all_born[:2]},'source',all_born,
                                     undo=True,remeasured_caption=self.caption)


class RapidProjectedReplayTest(unittest.TestCase):
    def setUp(self):
        self.original={
            'source':{'id':'source','type':'rectangle','version':3,'x':235,'y':262,
                      'width':112,'height':72,'boundElements':[{'id':'wire','type':'arrow'}]},
            'child':{'id':'child','type':'rectangle','version':1,'x':417,'y':262,
                     'width':112,'height':72,'boundElements':[{'id':'wire','type':'arrow'}]},
            'wire':{'id':'wire','type':'arrow','version':1,'x':351,'y':298,'width':62,'height':0,
                    'points':[[0,0],[62,0]],'startBinding':{'elementId':'source','fixedPoint':[1,.5]},
                    'endBinding':{'elementId':'child','fixedPoint':[0,.5]},'strokeColor':'#25499c'},
        }
        # Exact geometry from pinned native Store/History on this fixture.
        self.projected={'wire':{'x':353,'y':298.0072,'width':57.99999999999994,
                                'height':0,'points':[[0,0],[57.99999999999994,0]]}}
        self.replay=deepcopy(self.original)
        self.replay['wire'].update(deepcopy(self.projected['wire']),version=4)

    def verify(self,scene):
        return held.assert_projected_chain_replay(self.original,scene,self.projected)

    def test_accepts_exact_native_projection_with_original_topology(self):
        self.assertEqual(self.verify(self.replay)['wire']['observedReplay'],self.projected['wire'])
        unchanged=deepcopy(self.replay)
        unchanged['wire']['points'][1][0]+=1e-12
        self.verify(unchanged)

    def test_same_topology_does_not_excuse_an_incorrect_route(self):
        for field,value in [('x',356),('width',61),('points',[[0,0],[57,2]]),('points',[[0,0],[27,0],[58,0]])]:
            with self.subTest(field=field,value=value):
                changed=deepcopy(self.replay)
                changed['wire'][field]=value
                with self.assertRaisesRegex(AssertionError,'nativeReplayDidNotMatchExpectedRoute'):
                    self.verify(changed)

    def test_rejects_source_geometry_or_binding_changes_with_correct_route(self):
        for identity,field,value in [('source','x',236),('child','height',80),
                                     ('wire','endBinding',{'elementId':'child','fixedPoint':[0,.7]}),
                                     ('wire','strokeColor','#112233')]:
            with self.subTest(identity=identity,field=field):
                changed=deepcopy(self.replay)
                changed[identity][field]=value
                with self.assertRaisesRegex(AssertionError,'unexpectedReplayDrawingChanges'):
                    self.verify(changed)


def png_fixture(width,height):
    def chunk(name,payload):
        return struct.pack('>I',len(payload))+name+payload+struct.pack('>I',zlib.crc32(name+payload))
    header=struct.pack('>IIBBBBB',width,height,8,2,0,0,0)
    rgb_rows=(b'\x00'+bytes([50,110,90])*width)*height
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',header)+chunk(b'IDAT',zlib.compress(rgb_rows))+chunk(b'IEND',b'')


class CdpScreenshotOracleTest(unittest.TestCase):
    class Page:
        def __init__(self,reads):
            self.reads=iter(reads)
        def evaluate(self,js):
            return next(self.reads)

    class Session:
        def __init__(self,w,h):
            self.png=png_fixture(w,h);self.calls=[]
        def send(self,method,args):
            self.calls.append((method,args))
            return {'data':base64.b64encode(self.png).decode('ascii')}

    class Destination:
        def write_bytes(self,data):
            self.png=data

    def test_uses_owned_surface_and_keeps_css_viewport(self):
        viewport=[32,24,1,1]
        page=self.Page([viewport,viewport]);session=self.Session(32,24);dest=self.Destination()
        receipt=held.capture_css_png(page,session,dest,viewport[:2])
        self.assertEqual(receipt['pngCSSPixels'],viewport[:2])
        self.assertEqual(receipt['viewportAfter'],viewport)
        self.assertEqual(dest.png,session.png)
        self.assertEqual(session.calls,[('Page.captureScreenshot',{'format':'png','fromSurface':True,
                                                                   'captureBeyondViewport':False})])

    def test_fails_if_capture_resets_viewport_even_with_correct_png(self):
        viewport=[32,24,1,1]
        with self.assertRaisesRegex(AssertionError,'cdpScreenshotChangedViewport'):
            held.capture_css_png(self.Page([viewport,[16,12,1,1]]),self.Session(32,24),
                                 self.Destination(),viewport[:2])

    def test_fails_if_only_png_has_wrong_size_or_css_scaling_was_active(self):
        viewport=[32,24,1,1]
        with self.assertRaisesRegex(AssertionError,'cdpScreenshotChangedViewport'):
            held.capture_css_png(self.Page([viewport,viewport]),self.Session(16,12),
                                 self.Destination(),viewport[:2])
        session=self.Session(32,24)
        with self.assertRaisesRegex(AssertionError,'cdpScreenshotUnexpectedMetrics'):
            held.capture_css_png(self.Page([[32,24,2,1]]),session,self.Destination(),viewport[:2])
        self.assertEqual(session.calls,[])
