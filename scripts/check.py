#!/usr/bin/env python3
"""Validate runtime files, syntax, and dependency-free automated unit tests."""
from pathlib import Path
import json
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
def run(*args):
    print('+',' '.join(map(str,args)),flush=True)
    subprocess.run(list(map(str,args)),cwd=root,check=True)
run(sys.executable, 'scripts/package.py', '--check')
run(sys.executable, '-m', 'unittest', 'discover', '-s', 'scripts', '-p', 'test_package.py')
for path in sorted((root/'extension').glob('*.js')):
    run('node', '--check', path.relative_to(root))
tests=[]
for p in sorted((root/'tests').rglob('*')):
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
