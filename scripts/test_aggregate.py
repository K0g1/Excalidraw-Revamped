"""Offline tests of multi-host CI accounting; synthetic files only."""
from importlib.util import module_from_spec,spec_from_file_location
import json
from pathlib import Path
import tempfile
import unittest
sp=spec_from_file_location('exr_aggregate',Path(__file__).with_name('aggregate-acceptance.py'));mod=module_from_spec(sp);sp.loader.exec_module(mod)
class Evidence(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.git='a'*40;self.sha='b'*64;self.version='3.14.15'
        for name in [*mod.TRACKS,'components',*mod.FIT_TRACKS,*mod.PDF_TRACKS,*mod.MAP_TRACKS,*mod.V04_TRACKS]:
            folder=self.root/f'acceptance-{name}-{self.git}';folder.mkdir();checks=mod.COMPONENTS if name=='components' else mod.MAP_TRACKS[name] if name in mod.MAP_TRACKS else mod.PDF_TRACKS[name] if name in mod.PDF_TRACKS else mod.FIT_TRACKS[name] if name in mod.FIT_TRACKS else mod.V04_TRACKS[name] if name in mod.V04_TRACKS else mod.COMMON|mod.TRACKS[name]
            if name=='components':meta={'scope':'separate focused VM'}
            else:meta={'artifact_sha256':self.sha,'version':self.version}
            if name=='fit-upgrade':meta['baseline_sha256']=mod.BASELINE_SHA256
            if name in mod.PDF_TRACKS or name in mod.V04_TRACKS:meta['isolated_track']=name
            if name=='pdf-upgrade':meta['baseline_sha256']=mod.PDF_BASELINE_SHA256
            if name=='v04-upgrade':meta['baseline_sha256']=mod.V03_BASELINE_SHA256
            if name in mod.MAP_TRACKS:meta['track']='interaction' if name=='map-interaction' else 'upgrade'
            if name in mod.MAP_BASELINES:meta['baseline'],meta['baseline_sha256']=mod.MAP_BASELINES[name]
            receipt={'metadata':meta,'cases':{x:{'status':'pass'} for x in checks}}
            if name=='map-interaction':receipt['runtime']=self.installed_runtime(self.version)
            (folder/'observations.json').write_text(json.dumps(receipt))
            (folder/'SHA256SUMS.txt').write_text(f'{self.sha}  excalidraw-revamped-v{self.version}.zip\n')
    def go(self):return mod.aggregate(self.root,self.git,self.sha,self.version)
    def test_all_unique_receipts_and_hashes_required(self):
        self.assertTrue(self.go()['passed']);self.assertEqual(len(self.go()['tracks']),24)
        (self.root/f'acceptance-components-{self.git}'/'observations.json').unlink();self.assertFalse(self.go()['passed'])
    def test_missing_blocked_and_false_digests_do_not_pass(self):
        path=self.root/f'acceptance-split-{self.git}'/'observations.json';m=json.loads(path.read_text());m['cases']['split_fsa_independent_writes']['status']='blocked';m['cases'].pop('disk_autosave');m['metadata']['artifact_sha256']='c'*64;path.write_text(json.dumps(m))
        result=self.go();self.assertFalse(result['passed']);p=result['tracks']['split']['problems']
        self.assertTrue(any('blocked' in x for x in p));self.assertTrue(any('missing: disk_autosave' in x for x in p));self.assertTrue(any('digest' in x for x in p))
    def test_partial_proof_cannot_be_reported_as_a_full_matrix(self):
        result=mod.aggregate(self.root,self.git,self.sha,self.version,['organize']);self.assertTrue(result['passed']);self.assertFalse(result['full_matrix']);self.assertEqual(set(result['tracks']),{'organize'})
        with self.assertRaises(ValueError):mod.aggregate(self.root,self.git,self.sha,self.version,['not-a-track'])
        with self.assertRaises(ValueError):mod.aggregate(self.root,self.git,self.sha,self.version,[])
    def test_component_vm_sidecar_checked_even_without_full_install_receipt(self):
        p=self.root/f'acceptance-components-{self.git}'/'SHA256SUMS.txt';p.write_text('bad')
        self.assertFalse(self.go()['passed'])
    def test_pdf_wrong_track_missing_case_and_repacked_old_release_do_not_pass(self):
        p=self.root/f'acceptance-pdf-upgrade-{self.git}'/'observations.json';d=json.loads(p.read_text())
        d['metadata']['baseline_sha256']=mod.BASELINE_SHA256;d['metadata']['isolated_track']='pdf-files'
        d['cases'].pop(next(iter(mod.PDF_TRACKS['pdf-upgrade'])));p.write_text(json.dumps(d))
        r=self.go();self.assertFalse(r['passed']);problems=r['tracks']['pdf-upgrade']['problems']
        self.assertTrue(any('v0.2.0' in m for m in problems));self.assertTrue(any('identity' in m for m in problems))
        self.assertTrue(any('missing:' in m for m in problems))
    def test_map_track_cannot_reuse_other_track_or_candidate_receipt(self):
        name='map-upgrade-v01';p=self.root/f'acceptance-{name}-{self.git}'/'observations.json';d=json.loads(p.read_text())
        d['metadata'].update(baseline='0.2.0',baseline_sha256=mod.PDF_BASELINE_SHA256,track='interaction',version='0.3.0')
        p.write_text(json.dumps(d));problems=self.go()['tracks'][name]['problems']
        self.assertEqual(len(problems),3,problems)
        self.assertTrue(any('pinned 0.1.0' in z for z in problems));self.assertTrue(any('identity' in z for z in problems))
        self.assertTrue(any('version differs' in z for z in problems))
    def test_another_version_zip_sidecar_does_not_pass(self):
        p=self.root/f'acceptance-components-{self.git}'/'SHA256SUMS.txt';p.write_text(f'{self.sha}  excalidraw-revamped-v0.3.0.zip\n')
        self.assertFalse(self.go()['passed'])
    def test_fresh_fixture_or_changed_baseline_is_not_an_upgrade(self):
        p=self.root/f'acceptance-fit-upgrade-{self.git}'/'observations.json';d=json.loads(p.read_text())
        d['metadata']['baseline_sha256']='f'*64;p.write_text(json.dumps(d))
        self.assertFalse(self.go()['passed'])
    def test_v04_requires_real_checks_and_exact_published_upgrade(self):
        name='v04-upgrade';p=self.root/f'acceptance-{name}-{self.git}'/'observations.json';d=json.loads(p.read_text())
        d['metadata'].update(baseline_sha256=mod.PDF_BASELINE_SHA256,isolated_track='v04-workspace')
        d['cases'].pop(next(iter(mod.V04_TRACKS[name])))
        p.write_text(json.dumps(d))
        r=self.go();self.assertFalse(r['passed']);problems=r['tracks'][name]['problems']
        self.assertTrue(any('v0.3.0' in m for m in problems))
        self.assertTrue(any('identity' in m for m in problems))
        self.assertTrue(any('missing:' in m for m in problems))
    def installed_runtime(self,version='0.8.0'):
        # Synthetic copies of the two CLI schemas. Only the folder runner has no ZIP argument.
        runtime={}
        for name,count in [('Map',13),('Snap',3),('Images',9),('Lasso',20),('Paper',14),('Folders',22)]:
            row=dict(complete=True,installedVersion=version,passed=[f'{name} {i}' for i in range(count)])
            if name=='Folders':row.update(scope='installed extension',workspace='disposable OPFS')
            else:row.update(mode='installed extension, synthetic host and OPFS',version=version,sha256=self.sha)
            if name=='Map':
                row.update(organizeClearance=15,wideCaptionBeforeRedo=41.0,wideCaptionAfterRedo=41.0,optimizeClearance=129.49)
            runtime[f'installedSynthetic{name}Workflow']=row
        return runtime

    def map_passes(self,runtime,version='0.8.0',track='map-interaction'):
        folder=self.root/f'acceptance-{track}-{self.git}'
        path=folder/'observations.json'
        data=json.loads(path.read_text())
        data['metadata']['version']=version
        if runtime is None:data.pop('runtime',None)
        else:data['runtime']=runtime
        path.write_text(json.dumps(data))
        (folder/'SHA256SUMS.txt').write_text(f'{self.sha}  excalidraw-revamped-v{version}.zip\n')
        return mod.aggregate(self.root,self.git,self.sha,version,[track])['passed']

    def test_v08_nested_proof_applies_only_to_candidate_map_interaction(self):
        self.assertTrue(self.map_passes(None,version='0.7.0'))
        for track in mod.MAP_BASELINES:self.assertTrue(self.map_passes(None,track=track))
        for missing in (None,{},[]):self.assertFalse(self.map_passes(missing))
        self.assertTrue(self.map_passes(self.installed_runtime()))
        runtime=self.installed_runtime()
        runtime['installedSyntheticSnapWorkflow']=runtime['installedSyntheticImagesWorkflow']
        self.assertFalse(self.map_passes(runtime))

    def test_patch_and_later_releases_must_retain_every_v08_journey(self):
        for version in ('0.8.1','0.9.0','1.0.0'):
            with self.subTest(version=version):
                self.assertFalse(self.map_passes(None,version))
                runtime=self.installed_runtime()
                for entry in runtime.values():
                    entry['installedVersion']=version
                    if 'version' in entry:entry['version']=version
                self.assertTrue(self.map_passes(runtime,version))
                runtime.pop('installedSyntheticPaperWorkflow')
                self.assertFalse(self.map_passes(runtime,version))

    def test_v08_rejects_missing_or_corrupt_installed_workflows(self):
        runtime=self.installed_runtime()
        for key,row in runtime.items():
            with self.subTest(key=key):
                self.assertFalse(self.map_passes({k:v for k,v in runtime.items() if k!=key}))
                self.assertFalse(self.map_passes({**runtime,key:[]}))
            checks=row['passed']
            invalid={'complete':[False,1,'true'],'installedVersion':['0.7.0'],
                     'passed':[checks[:-1],checks[:-1]+checks[:1],checks[:-1]+[' '],checks[:-1]+[{}],'x'*len(checks)]}
            if 'scope' in row:invalid['scope']=['synthetic Chrome transport']
            else:invalid.update(mode=['offline component, synthetic host and Chrome transport'],version=['0.7.0'],sha256=['c'*64])
            for field,values in invalid.items():
                for value in [None,*values]:
                    with self.subTest(key=key,field=field,value=value):
                        changed=row.copy()
                        if value is None:changed.pop(field)
                        else:changed[field]=value
                        self.assertFalse(self.map_passes({**runtime,key:changed}))

    def test_v08_map_clearances_are_individually_required(self):
        key='installedSyntheticMapWorkflow'
        for field in ('organizeClearance','wideCaptionBeforeRedo','wideCaptionAfterRedo','optimizeClearance'):
            for value in (None,14.99,'15',float('inf'),float('nan')):
                with self.subTest(field=field,value=value):
                    runtime=self.installed_runtime()
                    if value is None:runtime[key].pop(field)
                    else:runtime[key][field]=value
                    self.assertFalse(self.map_passes(runtime))
if __name__=='__main__':unittest.main()
