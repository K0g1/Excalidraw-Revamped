"""Exercise the publication sequence offline; no request ever leaves the fixture."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

FAKE_GH = '''#!/usr/bin/env python3
import json,os,pathlib,shutil,sys
args=sys.argv[1:]; root=pathlib.Path.cwd(); state=root/'simulated-stage'; mode=os.environ['TEST_MODE']; sha=os.environ['GITHUB_SHA']
def stage():return state.read_text().strip() if state.exists() else ''
request=json.loads((root/'.github/release-request.json').read_text())
tag='v'+request['version']
include='training_sha256' in request
def value(opt):return args[args.index(opt)+1]
if args[:2]==['repo','view']:
    print('PUBLIC' if mode in ('wrong-visibility','approved-public') else 'PRIVATE')
elif args[:2]==['release','view']:
    if '--json' not in args:
        sys.exit(0 if mode=='existing' or stage() else 1)
    selector=value('--json')
    if selector=='isDraft,targetCommitish':print('true\\t'+sha)
    elif selector=='isDraft,isPrerelease,tagName':print('false\\ttrue\\t'+tag)
    else:print('{}')
elif args[0]=='api':
    if '/git/matching-refs/' in args[1]:
        if mode=='no-read':sys.exit(1)
        if mode=='existing-tag':print('refs/tags/'+tag)
    elif '/git/ref/tags/' in args[1]:print('0'*40 if mode=='wrong-tag' else sha)
    else:sys.exit(2)
elif args[:2]==['release','create']:
    assert not stage() and '--draft' in args and '--prerelease' in args and '--latest=false' in args and value('--target')==sha
    assets=args[3:args.index('--repo')]
    expected={'excalidraw-revamped-'+tag+'.zip','SHA256SUMS.txt'}
    if include:expected.update({'organize-training-'+tag+'.zip','TRAINING-SHA256SUMS.txt'})
    assert {pathlib.Path(p).name for p in assets}==expected,assets
    (root/'files').mkdir()
    for p in assets:shutil.copy2(p,root/'files')
    state.write_text('draft')
elif args[:2]==['release','download']:
    target=pathlib.Path(value('--dir')); assert stage() in ('draft','published')
    selected=[args[i+1] for i,k in enumerate(args) if k=='--pattern']
    assert set(selected)=={p.name for p in (root/'files').iterdir()}
    for item in (root/'files').iterdir():
        if mode=='drop-data-'+stage() and item.name.startswith('organize-training-'):continue
        if mode=='drop-checksum-'+stage() and item.name=='TRAINING-SHA256SUMS.txt':continue
        shutil.copy2(item,target/item.name)
        if mode=='tamper-'+stage() and item.suffix=='.zip':(target/item.name).write_bytes(b'changed')
        if mode=='tamper-data-'+stage() and item.name.startswith('organize-training-'):(target/item.name).write_bytes(b'changed')
        if mode=='tamper-checksum-'+stage() and item.name=='TRAINING-SHA256SUMS.txt':(target/item.name).write_bytes(b'changed')
elif args[:2]==['release','edit']:
    assert stage()=='draft' and '--draft=false' in args and '--prerelease' in args and '--latest=false' in args
    state.write_text('published')
else:sys.exit(3)
'''

class PublishProtocol(unittest.TestCase):
    def scenario(self, mode, branch='main', visibility=None, version='0.1.0', training=False):
        src=Path(__file__).resolve().parent
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); helper=root/'bin'
            for folder in (helper,root/'scripts',root/'dist',root/'extension',root/'docs/releases',root/'.github',root/'runner'):folder.mkdir(parents=True)
            for source in ['publish-release.sh','release-gate.py']:shutil.copy2(src/source,root/'scripts'/source)
            (helper/'gh').write_text(FAKE_GH);(helper/'gh').chmod(0o700)
            data=b'fixture for publishing only';name='excalidraw-revamped-v'+version+'.zip'; sha=hashlib.sha256(data).hexdigest()
            (root/'extension/manifest.json').write_text(json.dumps({'version':version}))
            (root/'docs/releases'/(version+'.md')).write_text('release fixture')
            (root/'dist'/name).write_bytes(data);(root/'dist/SHA256SUMS.txt').write_text(f'{sha}  {name}\n')
            extra={}
            if version=='0.8.0':
                # An unapproved file in dist/ must never be attached implicitly.
                dataset=b'synthetic archive'
                if mode!='missing-data':
                    (root/'dist'/('organize-training-v'+version+'.zip')).write_bytes(
                        b'corrupt' if mode=='wrong-data' else dataset)
            if training:
                extra['training_sha256']='bad' if mode=='bad-digest' else hashlib.sha256(b'synthetic archive').hexdigest()
            (root/'.github/release-request.json').write_text(json.dumps({'version':version,'archive_sha256':sha,**extra,**({'repository_visibility':visibility} if visibility is not None else {})}))
            env={'PATH':str(helper)+os.pathsep+os.defpath,'GH_TOKEN':'offline-fixture','GITHUB_REPOSITORY':'K0g1/Excalidraw-Revamped','GITHUB_REF':'refs/heads/'+branch,'GITHUB_SHA':'1'*40,'RUNNER_TEMP':str(root/'runner'),'TEST_MODE':mode}
            p=subprocess.run(['bash','scripts/publish-release.sh'],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
            marker=root/'simulated-stage'
            return p.returncode,marker.read_text() if marker.exists() else '',p.stdout+p.stderr
    def test_clean_repeated_downloads_publish_only_a_beta(self):
        code,stage,receipt=self.scenario('ok')
        self.assertEqual((code,stage),(0,'published'),receipt);self.assertIn('Published install asset matches audited SHA-256',receipt)
    def test_training_data_needs_matching_opt_in_and_version(self):
        for opt in [True,False]:
            code,stage,out=self.scenario('approved-public',version='0.8.0',visibility='PUBLIC',training=opt)
            self.assertEqual((code,stage),(0,'published'),out)
            self.assertEqual('organize-training-v0.8.0.zip: OK' in out,opt)
        self.assertNotEqual(self.scenario('ok',version='0.1.0',training=True)[0],0)
        for mode in ['missing-data','wrong-data','bad-digest']:
            with self.subTest(mode):
                code,stage,_=self.scenario(mode,version='0.8.0',training=True)
                self.assertNotEqual(code,0);self.assertEqual(stage,'')
    def test_every_training_asset_rechecked_before_and_after_publication(self):
        for stage in ['draft','published']:
            for part in ['data','checksum']:
                for problem in ['tamper','drop']:
                    with self.subTest(stage=stage,part=part,problem=problem):
                        mode=problem+'-'+part+'-'+stage
                        code,observed,out=self.scenario(mode,version='0.8.0',training=True)
                        self.assertNotEqual(code,0);self.assertEqual(observed,stage)
                        self.assertNotIn('Published install asset matches',out)
    def test_public_requires_an_explicit_matching_marker(self):
        code,stage,receipt=self.scenario('approved-public',visibility='PUBLIC')
        self.assertEqual((code,stage),(0,'published'),receipt)
        for mode,visibility in [('approved-public',None),('ok','PUBLIC'),('ok','ANY')]:
            code,stage,_=self.scenario(mode,visibility=visibility)
            self.assertNotEqual(code,0);self.assertEqual(stage,'')
    def test_preexisting_or_unreadable_state_not_touched(self):
        for mode in ('existing','existing-tag','no-read','wrong-visibility'):
            with self.subTest(mode):
                code,stage,_=self.scenario(mode);self.assertNotEqual(code,0);self.assertEqual(stage,'')
    def test_tampered_draft_never_goes_live(self):
        code,stage,_=self.scenario('tamper-draft');self.assertNotEqual(code,0);self.assertEqual(stage,'draft')
    def test_corrupted_download_or_wrong_tag_cannot_report_success(self):
        for mode in ('tamper-published','wrong-tag'):
            with self.subTest(mode):
                code,stage,receipt=self.scenario(mode);self.assertNotEqual(code,0);self.assertEqual(stage,'published');self.assertNotIn('Published install asset matches',receipt)
    def test_candidate_branch_cannot_start_release(self):
        code,stage,_=self.scenario('ok','candidate/not-main');self.assertNotEqual(code,0);self.assertEqual(stage,'')
if __name__=='__main__':unittest.main()
