#!/usr/bin/env python3
"""Check that the operator explicitly requested exactly this audited package hash."""
from pathlib import Path
import hashlib
import json
import re
import sys
root=Path(__file__).resolve().parents[1]
request=json.loads((root/'.github'/'release-request.json').read_text())
version=json.loads((root/'extension'/'manifest.json').read_text())['version']
if not isinstance(request,dict) or set(request) not in ({'version','archive_sha256'},{'version','archive_sha256','repository_visibility'}): sys.exit('Invalid release request schema')
if request.get('repository_visibility','PRIVATE') not in ('PRIVATE','PUBLIC'): sys.exit('Invalid repository visibility')
if request['version']!=version or not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',version): sys.exit('Version mismatch')
expected=request['archive_sha256']
if not isinstance(expected,str) or not re.fullmatch(r'[a-f0-9]{64}',expected): sys.exit('Invalid release SHA-256')
archive=root/'dist'/f'excalidraw-revamped-v{version}.zip'
if hashlib.sha256(archive.read_bytes()).hexdigest()!=expected: sys.exit('Archive differs from independently approved bytes')
notes=root/'docs'/'releases'/f'{version}.md'
if not notes.is_file() or not notes.read_text().strip(): sys.exit('No versioned release notes')
if (root/'dist'/'SHA256SUMS.txt').read_bytes() != f'{expected}  {archive.name}\n'.encode('ascii'): sys.exit('Invalid checksum sidecar')
print(f'v{version}: verified {archive.name}, SHA-256 {expected}')
