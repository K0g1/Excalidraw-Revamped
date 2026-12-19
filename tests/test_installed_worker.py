"""Read-only fake-CDP tests for the acceptance harness, no Playwright needed."""
import importlib.util
import tempfile
import unittest
from pathlib import Path

HELPER = Path(__file__).parent/'acceptance'/'installed_worker.py'
spec = importlib.util.spec_from_file_location('installed_worker_test_module',HELPER)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
A,B='a'*32,'b'*32
WORKER='workspace-worker.js'
MANIFEST={'manifest_version':3,'version':'0.8.1','background':{'service_worker':WORKER}}
BASE='chrome-extension://'+A+'/'


class Worker:
    def __init__(self,url,answer=None):self.url=url;self.answer=answer;self.calls=0
    def evaluate(self,script):
        self.calls+=1
        if isinstance(self.answer,BaseException):raise self.answer
        return self.answer


class Context:
    def __init__(self,active=(),arrive=()):self.service_workers=list(active);self.arrive=list(arrive);self.events=0
    def wait_for_event(self,event,*,predicate,timeout):
        assert event=='serviceworker' and timeout>0
        while self.arrive:
            self.events+=1
            w=self.arrive.pop(0);self.service_workers.append(w)
            if predicate(w):return w
        raise TimeoutError('fake clock tick')


def verified(id=A,version='0.8.1',filename=WORKER):
    return Worker('chrome-extension://'+id+'/'+filename,[id,version,3,filename])


class IdentityTests(unittest.TestCase):
    def test_pending_pwa_and_non_pinned_path_do_not_win_startup(self):
        wrong=Worker('https://excalidraw.com/'+WORKER)
        early=Worker(BASE+'misc.js')
        accepted=verified()
        c=Context(arrive=[wrong,early,accepted])
        self.assertEqual(m.installed_worker(c,MANIFEST,timeout=30),(accepted,BASE))
        self.assertEqual(c.events,3)
        self.assertEqual([wrong.calls,early.calls,accepted.calls],[0,0,1])

    def test_runtime_unavailable_and_restart_with_old_version(self):
        stopped=Worker(BASE+WORKER,RuntimeError('execution context was destroyed'))
        empty=Worker(BASE+WORKER)
        older=verified(version='0.8.0')
        accepted=verified()
        c=Context([stopped,empty,older],[accepted])
        self.assertEqual(m.installed_worker(c,MANIFEST,timeout=30,owner=A),(accepted,BASE))
        self.assertGreaterEqual(stopped.calls,1)
        self.assertGreaterEqual(empty.calls,1)
        self.assertGreaterEqual(older.calls,1)

    def test_ignores_pwa_credentials_fragment_query_and_unpinned_origin(self):
        raw=['https://'+A+'/'+WORKER,BASE+WORKER+'#preview',BASE+WORKER+'?q=1',
             'chrome-extension://user@'+A+'/'+WORKER,'chrome-extension://'+A+':44/'+WORKER,
             'chrome-extension://invalid/'+WORKER,BASE+'folder/'+WORKER]
        wrong=[Worker(u,[A,'0.8.1',3,WORKER]) for u in raw]+[verified(id=B)]
        c=Context(wrong,[verified()]);self.assertEqual(m.installed_worker(c,MANIFEST,timeout=30,owner=A)[1],BASE)
        self.assertTrue(all(w.calls==0 for w in wrong))

    def test_rejects_ambiguous_target_or_unproven_id_version_and_mv3_manifest(self):
        with self.assertRaisesRegex(RuntimeError,'More than one'):
            m.installed_worker(Context([verified(),verified(B)]),MANIFEST,timeout=30)
        for answer in [None,[B,'0.8.1',3,WORKER],[A,'0.7.0',3,WORKER],[A,'0.8.1',2,WORKER],
                       [A,'0.8.1',3,'different.js']]:
            with self.subTest(answer=answer),self.assertRaisesRegex(RuntimeError,'No verified installed MV3 worker'):
                m.installed_worker(Context([Worker(BASE+WORKER,answer)]),MANIFEST,timeout=2)

    def test_selects_already_running_pinned_worker_and_does_not_wait(self):
        ready=verified();c=Context([ready]);self.assertEqual(m.installed_worker(c,MANIFEST),(ready,BASE));self.assertEqual(c.events,0)

    def test_manifest_path_and_owner_cannot_be_used_as_url_patterns(self):
        for path in ('../outside.js','/abs.js','worker.js?x=1','worker','https://a/foo.js'):
            with self.subTest(path=path),self.assertRaises(ValueError):
                m.installed_worker(Context(),{**MANIFEST,'background':{'service_worker':path}})
        with self.assertRaises(ValueError):m.installed_worker(Context(),MANIFEST,owner='[a-p]+')

    def test_static_replay_requires_the_exact_profile_and_unpacked_directory(self):
        class Cdp:
            def __init__(self,argv):self.argv=argv;self.detached=False
            def send(self,method):self.assert_method=method;return {'arguments':self.argv}
            def detach(self):self.detached=True
        class Chrome:
            pages=['fixture']
            def __init__(self,argv):self.cdp=Cdp(argv)
            def new_cdp_session(self,page):assert page=='fixture';return self.cdp
        with tempfile.TemporaryDirectory() as folder:
            p=Path(folder)/'profile';e=Path(folder)/'checked ZIP';other=Path(folder)/'unrelated-profile'
            argv=['/chrome','--enable-automation','--user-data-dir='+str(p),'--load-extension',str(e),
                  '--disable-extensions-except='+str(e)]
            browser=Chrome(argv)
            self.assertEqual(m.verify_launch_profile(browser,p,e),{'exactDisposableProfile':True,'exactUnpackedInstall':True,'onlyRequestedExtensionEnabled':True})
            self.assertTrue(browser.cdp.detached);self.assertEqual(browser.cdp.assert_method,'Browser.getBrowserCommandLine')
            for wrong in [argv[:2]+['--user-data-dir='+str(other)]+argv[3:],argv+['--load-extension='+str(other)],
                          argv[:-1]+['--disable-extensions-except='+str(e)+','+str(other)]]:
                with self.subTest(args=wrong),self.assertRaisesRegex(RuntimeError,'exact disposable profile'):
                    m.verify_launch_profile(Chrome(wrong),p,e)
