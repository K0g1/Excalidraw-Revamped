"""Offline tests for the explicit research-data release option."""
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

SCRIPTS = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('builder', SCRIPTS/'build-training.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class TrainingAssets(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = self.root = Path(tmp.name)
        for d in ['.github','scripts','docs/releases','dist','extension']:
            (root/d).mkdir(parents=True)
        shutil.copy2(SCRIPTS/'release-gate.py',root/'scripts')
        (root/'docs/releases/0.8.0.md').write_text('Test release')
        (root/'extension/manifest.json').write_text('{"version":"0.8.0"}')
        install = root/'dist/excalidraw-revamped-v0.8.0.zip'
        install.write_bytes(b'install')
        checksum = sha256(install.read_bytes()).hexdigest()
        (root/'dist/SHA256SUMS.txt').write_text(checksum+'  '+install.name+'\n')
        self.training = root/'dist/organize-training-v0.8.0.zip'
        self.request = dict(version='0.8.0',archive_sha256=checksum,
                            training_sha256=sha256(b'training').hexdigest())
        (root/'scripts/build-training.py').write_text(
            'from pathlib import Path\nimport sys\n'
            'assert sys.argv[1]=="--out"\n'
            'Path(sys.argv[2]).write_bytes(b"training")\n')

    def verify(self, *args):
        path = self.root/'.github/release-request.json'
        path.write_text(json.dumps(self.request))
        return subprocess.run([sys.executable,self.root/'scripts/release-gate.py',*args],
                              capture_output=True, text=True).returncode

    def test_validation_can_build_but_publication_cannot(self):
        self.assertNotEqual(self.verify('--check-only'),0)
        self.assertFalse(self.training.exists())
        self.assertEqual(self.verify(),0)
        self.assertEqual(self.training.read_bytes(),b'training')
        self.assertEqual(self.verify('--check-only'),0)
        self.training.write_bytes(b'tampered')
        self.assertNotEqual(self.verify(),0)
        self.assertEqual(self.training.read_bytes(),b'tampered')

    def test_unknown_fields_invalid_hash_and_link_refuse_before_generation(self):
        self.request['other_sha256']='0'*64
        self.assertNotEqual(self.verify(),0)
        self.request.pop('other_sha256')
        self.request['training_sha256'] = ''
        self.assertNotEqual(self.verify(),0)
        self.assertFalse(self.training.exists())
        self.request['training_sha256'] = sha256(b'training').hexdigest()
        path = self.root/'outside'
        path.write_bytes(b'training')
        self.training.symlink_to(path)
        self.assertNotEqual(self.verify(),0)
        self.training.unlink()
        path.unlink()
        self.training.symlink_to(path)
        self.assertNotEqual(self.verify(),0)
        self.assertFalse(path.exists())

    def test_deterministic_zip_contains_only_expected_members(self):
        files = {'fixture.json':b'[1,2]', 'data/one':b'first'}
        a,b = self.root/'a.zip',self.root/'b.zip'
        builder.write_archive(a,files)
        builder.write_archive(b,dict(reversed(list(files.items()))))
        self.assertEqual(a.read_bytes(),b.read_bytes())
        with ZipFile(a) as archive:
            self.assertEqual(set(archive.namelist()),set(files)|{'CHECKSUMS.txt'})
            for line in archive.read('CHECKSUMS.txt').decode().splitlines():
                expected,name = line.split('  ')
                self.assertIn(name,files)
                self.assertEqual(expected,sha256(archive.read(name)).hexdigest())
                self.assertEqual(archive.getinfo(name).date_time,(1980,1,1,0,0,0))


if __name__ == '__main__':
    unittest.main()
