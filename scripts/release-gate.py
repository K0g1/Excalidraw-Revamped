#!/usr/bin/env python3
"""Check the exact approved installer and optional v0.8.0 research archive."""
import argparse
from pathlib import Path
import hashlib
import json
import re
import subprocess
import sys

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--check-only', action='store_true',
                    help='Require prebuilt assets. Never generate in the publishing step.')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
request = json.loads((root/'.github'/'release-request.json').read_text())
version = json.loads((root/'extension'/'manifest.json').read_text())['version']
required = {'version','archive_sha256'}
allowed = required | {'repository_visibility','training_sha256'}
if not isinstance(request,dict) or not required <= set(request) <= allowed:
    sys.exit('Invalid release request schema')
if request.get('repository_visibility','PRIVATE') not in ('PRIVATE','PUBLIC'):
    sys.exit('Invalid repository visibility')
if request['version'] != version or not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',version):
    sys.exit('Version mismatch')


def verify(file, expected):
    if not isinstance(expected,str) or not re.fullmatch(r'[a-f0-9]{64}',expected):
        sys.exit('Invalid release SHA-256')
    if not file.is_file() or file.is_symlink() or hashlib.sha256(file.read_bytes()).hexdigest()!=expected:
        sys.exit('Missing archive or bytes differ from independent approval: '+file.name)
    print(f'v{version}: verified {file.name}, SHA-256 {expected}')


expected = request['archive_sha256']
archive = root/'dist'/f'excalidraw-revamped-v{version}.zip'
verify(archive,expected)
notes = root/'docs'/'releases'/f'{version}.md'
if not notes.is_file() or not notes.read_text().strip():
    sys.exit('No versioned release notes')
if (root/'dist'/'SHA256SUMS.txt').read_bytes() != f'{expected}  {archive.name}\n'.encode('ascii'):
    sys.exit('Invalid checksum sidecar')
if 'training_sha256' in request:
    training = request['training_sha256']
    if version!='0.8.0' or not isinstance(training,str) or not re.fullmatch(r'[a-f0-9]{64}',training):
        sys.exit('Invalid training data request')
    asset = root/'dist'/f'organize-training-v{version}.zip'
    if not args.check_only and not asset.exists() and not asset.is_symlink():
        subprocess.run([sys.executable,root/'scripts'/'build-training.py','--out',asset],check=True)
    verify(asset,training)
