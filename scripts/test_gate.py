"""Exercise the release marker locally; these tests never call GitHub or use a token."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

class ApprovalGate(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup);self.root=Path(tmp.name)
        for p in ('scripts','dist','extension','docs/releases','.github'):(self.root/p).mkdir(parents=True)
        shutil.copy(Path(__file__).parent/'release-gate.py',self.root/'scripts/release-gate.py')
        self.name='excalidraw-revamped-v0.1.0.zip';self.data=b'deterministic archive fixture';self.sha=hashlib.sha256(self.data).hexdigest()
        (self.root/'dist'/self.name).write_bytes(self.data)
        (self.root/'dist/SHA256SUMS.txt').write_text(f'{self.sha}  {self.name}\n')
        (self.root/'extension/manifest.json').write_text('{"version":"0.1.0"}')
        (self.root/'docs/releases/0.1.0.md').write_text('Candidate release notes\n')
    def gate(self):
        return subprocess.run([sys.executable,str(self.root/'scripts/release-gate.py')],capture_output=True,text=True).returncode
    def request(self,version='0.1.0',sha=None):
        (self.root/'.github/release-request.json').write_text(json.dumps({'version':version,'archive_sha256':self.sha if sha is None else sha}))
    def test_no_marker_cannot_publish(self):self.assertNotEqual(self.gate(),0)
    def test_only_reviewed_exact_bytes_pass(self):
        self.request(sha='a'*64);self.assertNotEqual(self.gate(),0)
        self.request(version='9.0.0');self.assertNotEqual(self.gate(),0)
        self.request();self.assertEqual(self.gate(),0)
        (self.root/'dist'/self.name).write_bytes(self.data+b'changed');self.assertNotEqual(self.gate(),0)
    def test_invalid_sidecar_or_missing_notes_rejected(self):
        self.request();(self.root/'docs/releases/0.1.0.md').unlink();self.assertNotEqual(self.gate(),0)
        (self.root/'docs/releases/0.1.0.md').write_text('release notes');(self.root/'dist/SHA256SUMS.txt').write_text('wrong');self.assertNotEqual(self.gate(),0)
if __name__=='__main__':unittest.main()
