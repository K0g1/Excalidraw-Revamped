#!/usr/bin/env python3
"""Validate runtime files, syntax, and dependency-free automated unit tests."""
from pathlib import Path
import json
import re
from urllib.parse import urlsplit, unquote
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
def run(*args):
    print('+',' '.join(map(str,args)),flush=True)
    subprocess.run(list(map(str,args)),cwd=root,check=True)
run(sys.executable, 'scripts/package.py', '--check')
run(sys.executable, '-m', 'unittest', 'discover', '-s', 'scripts', '-p', 'test_*.py')
for path in sorted(p for p in (root/'extension').iterdir() if p.is_file() and p.suffix in {'.js','.mjs'}):
    run('node', '--check', path.relative_to(root))
tests=[]
for p in sorted((root/'tests').rglob('*')):
    if p == root/'tests'/'fixtures'/'organize-corpus.test.cjs':
        tests.append(p.relative_to(root))
        continue
    if p.suffix not in ('.js','.cjs','.mjs') or any(part in ('acceptance','live','fixtures','node_modules') for part in p.relative_to(root/'tests').parts):
        continue
    if '.test.' in p.name or p.name.endswith(('-test.js','-test.cjs','-test.mjs')):
        tests.append(p.relative_to(root))
if not tests:
    sys.exit('No unit tests discovered under tests/; refusing to report a test pass.')
run('node', '--test', *tests)
if any((root/'tests').glob('test_*.py')):
    run(sys.executable, '-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_*.py')
sample=json.loads((root/'docs'/'examples'/'field-notes.excalidraw').read_text())
assert sample['type']=='excalidraw' and len(sample['elements']) >= 5
print('Validated sample board and unit checks. Live-site acceptance is separate.')

# Keep the installation path usable directly from GitHub, not just from a checkout.
docs=[root/'README.md', *(root/'docs').rglob('*.md')]
for doc in docs:
    body=doc.read_text('utf-8');targets=re.findall(r'\]\(([^) \t\n]+)\)',body)
    targets+=re.findall(r'(?:src|srcset)="([^" \t\n]+)"',body)
    for target in targets:
        url=urlsplit(target)
        if url.scheme or url.netloc or not url.path:continue
        dest=(doc.parent/unquote(url.path)).resolve()
        if not dest.is_relative_to(root) or not dest.exists():
            sys.exit(f'Broken local documentation link in {doc.relative_to(root)}: {target}')
print(f'Checked local targets in {len(docs)} Markdown documents.')
