"""Offline checks for upgrade dispatch and fail-closed ZIP validation.

No Playwright/browser dependency or real network request in the build job.
Installed UI behavior is exercised only by the native job.
"""
from contextlib import redirect_stdout
import hashlib
import io
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import call, patch

SOURCE = Path(__file__).resolve().parents[1] / 'tests/acceptance/v05-upgrade.py'
spec = importlib.util.spec_from_file_location('upgrade', SOURCE)
upgrade = importlib.util.module_from_spec(spec)
spec.loader.exec_module(upgrade)


class UpgradeMatrix(unittest.TestCase):
    def test_hosted_matrix_runs_all_baselines_even_after_failure(self):
        for outcomes in ([0, 0], [0, 1], [1, 0], [1, 1]):
            with self.subTest(outcomes=outcomes), patch.dict(os.environ, {'GITHUB_ACTIONS':'true'}, clear=True), \
                 patch.object(upgrade, 'run_upgrade', side_effect=[0, *outcomes]) as run:
                self.assertEqual(upgrade.main(), 0)
                os.environ['EXR_UPGRADE_FROM'] = '0.5.0'
                self.assertEqual(upgrade.main(), int(any(outcomes)))
                self.assertEqual(run.call_args_list, [call('0.4.0'), call('0.5.0'), call('0.6.0')])

    def test_local_baseline_is_explicit_and_offline(self):
        with patch.dict(os.environ, {'EXR_UPGRADE_FROM':'0.5.0'}, clear=True), \
             patch.object(upgrade,'run_upgrade', return_value=0) as run:
            self.assertEqual(upgrade.main(), 0)
            run.assert_called_once_with('0.5.0')
            with self.assertRaisesRegex(ValueError, 'EXR_V06_ZIP'), patch.object(upgrade.subprocess,'run') as fetch:
                upgrade.baseline_zip('0.6.0', Path('.'))
            fetch.assert_not_called()

    def test_unverified_old_zip_fails_without_a_browser_and_keeps_older_receipt(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / 'excalidraw-revamped-v0.7.0.zip'
            archive.write_bytes(b'candidate fixture')
            previous = root / 'v06-upgrade-evidence/observations.json'
            previous.parent.mkdir()
            previous.write_text('older result')
            env = {'GITHUB_ACTIONS':'true', 'EXR_ZIP':str(archive), 'RUNNER_TEMP':folder,
                   'EXR_VERSION':'0.7.0', 'EXR_DIGEST':hashlib.sha256(archive.read_bytes()).hexdigest(),
                   'EXR_BROWSER':'unused'}

            def fake_download(argv, check):
                self.assertTrue(check)
                self.assertIn('https://github.com/K0g1/Excalidraw-Revamped/releases/download/v0.6.0/excalidraw-revamped-v0.6.0.zip', argv)
                Path(argv[argv.index('-o')+1]).write_bytes(b'wrong baseline')
            with patch.dict(os.environ, env, clear=True), patch.object(upgrade.subprocess,'run', side_effect=fake_download):
                with redirect_stdout(io.StringIO()):
                    self.assertEqual(upgrade.run_upgrade('0.6.0'), 1)
            self.assertEqual(previous.read_text(), 'older result')
            result = json.loads((previous.parent/'from-0.6.0.json').read_text())
            self.assertEqual(result['metadata']['artifact_sha256'], env['EXR_DIGEST'])
            self.assertEqual(result['metadata']['baseline_sha256'], '7f546bd3c4895a928f7575ed3bcf2f0432ca80f0eb0ce5b76ffa07bbdc358f5f')
            self.assertIn('pinned published ZIP', result['metadata']['error'])
            self.assertEqual(result['cases']['published_v06_installed']['status'], 'fail')
            self.assertEqual(sum(v['status']=='blocked' for v in result['cases'].values()), 4)

    def test_camera_requires_both_centre_and_zoom(self):
        pose = [101.5, 45.2, 1.2]
        self.assertTrue(upgrade.same_pose(pose, [101.501, 45.2, 1.2]))
        for wrong in ([], [101.5,45.2], [102,45.2,1.2], [101.5,46,1.2], [101.5,45.2,1.0]):
            self.assertFalse(upgrade.same_pose(pose, wrong))


if __name__ == '__main__':
    unittest.main()
