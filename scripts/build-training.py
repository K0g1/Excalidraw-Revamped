#!/usr/bin/env python3
"""Build the separate synthetic-data archive. Never part of extension packaging.

Run on Linux x64 with Node 22. No downloads, scans of the checkout, or saved
drawings. The release validator has read-only access; the publisher only checks
the resulting bytes and must never re-run the generator.
"""
from argparse import ArgumentParser
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_STORED

ROOT = Path(__file__).resolve().parents[1]
FILES = '''
extension/organize-layout.js
tests/acceptance/map-corpus.cjs
tests/benchmark-organize.cjs
tests/fixtures/README.md
tests/fixtures/organize-corpus.cjs
tests/fixtures/organize-corpus.test.cjs
tests/fixtures/organize-measures.cjs
tests/training/README.md
tests/training/replay.cjs
tests/training/validation.json
tests/training/challenge.cjs
tests/training/challenge.test.cjs
tests/training/replay-challenge.cjs
tests/training/challenge-report.json
tests/training/transfer.cjs
tests/training/transfer.test.cjs
tests/training/replay-transfer.cjs
tests/training/transfer-first.json
tests/training/transfer-report.json
tests/training/tributaries.cjs
tests/training/tributaries-first.json
tests/training/tributaries-report.json
tests/training/export-corpus.cjs
tests/training/export-corpus.test.cjs
tests/training/examples/canopy.json
tests/training/examples/feedback.json
tests/training/manifest.json
tests/training/rank-candidates.cjs
tests/training/rank-model.cjs
tests/training/rank-model.test.cjs
tests/training/ranker.md
tests/training/ranker-report.json
tests/training/semantic/README.md
tests/training/semantic/maps.cjs
tests/training/semantic/evaluate.cjs
tests/training/semantic/report.json
'''.split()
DATASET, OBSERVATIONS = 'dataset.jsonl.gz', 'rank-candidates.jsonl.gz'


def digest(data):
    return sha256(data).hexdigest()


def checked_source(name):
    src = ROOT / name
    if not src.is_file() or src.resolve() != src:
        raise SystemExit('Missing or linked training source: '+name)
    return src.read_bytes()


def write_archive(dest, items):
    """Stable order, fixed timestamps and modes. Inputs are already compressed."""
    files = dict(items)
    files['CHECKSUMS.txt'] = ''.join(
        digest(data)+'  '+name+'\n' for name,data in sorted(files.items())).encode('ascii')
    dest.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=dest.parent) as tmp:
        path = Path(tmp)/'result.zip'
        with ZipFile(path, 'w', compression=ZIP_STORED) as archive:
            for key,data in sorted(files.items()):
                info = ZipInfo(key, date_time=(1980,1,1,0,0,0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                archive.writestr(info, data)
        with ZipFile(path) as archive:
            if archive.testzip() is not None or set(archive.namelist()) != set(files):
                raise SystemExit('Invalid training archive')
        os.replace(path,dest)


def build(dest):
    if os.environ.get('GH_TOKEN') or os.environ.get('GITHUB_TOKEN'):
        raise SystemExit('Do not build data in a publication step')
    node = shutil.which('node')
    if not node:
        raise SystemExit('Node.js is required')
    inputs = {name:checked_source(name) for name in FILES}
    ledger = json.loads(inputs['tests/training/validation.json'])
    if ledger['solverSha256'] != digest(inputs['extension/organize-layout.js']):
        raise SystemExit('Validation ledger describes a different layout engine')
    runs = ledger['runs']
    if len(runs) != 10 or sum(item['current']['total'] for item in runs.values()) != 1550:
        raise SystemExit('Missing release validation batches')
    if any(item['failures'] or item['current']['total'] != item['current']['safe']
           for item in runs.values()):
        raise SystemExit('Unsafe or incomplete release validation ledger')
    extra = json.loads(inputs['tests/training/challenge-report.json'])
    if (extra['challengeSha256'] != digest(inputs['tests/training/challenge.cjs']) or
        extra['solverSha256'] != ledger['solverSha256'] or
        extra['comparison']['baselineSha256'] != ledger['baselineSha256'] or
        extra['current']['safe'] != 148 or extra['current']['total'] != 148 or
        extra['comparison']['paired']['safePairs'] != 72 or
        extra['failures'] or extra['comparison']['baselineFailures']):
        raise SystemExit('Incomplete challenge report or different layout engine')
    first = inputs['tests/training/transfer-first.json']
    transfer = json.loads(inputs['tests/training/transfer-report.json'])
    if (digest(first) != '94066dff0d75ab2bd6121b9932a4fff1a0d2e4f85abfdbea4a5f513cff63176a' or
        digest(inputs['tests/training/transfer.cjs']) != 'f89717a09e18f4486c5a22c1b3fda5b33bdc085a53ac1911b43cc9a520afffeb' or
        transfer['fixturesSHA256'] != json.loads(first)['fixturesSHA256'] or
        transfer['solverSha256'] != ledger['solverSha256'] or
        transfer['baselineSha256'] != ledger['baselineSha256'] or
        transfer['summary']['actual']['safe'] != 96 or
        transfer['summary']['actualVsBaseline']['bothSafe'] != 42 or
        len(transfer['records']) != 96 or transfer['failures'] or transfer['baselineFailures']):
        raise SystemExit('Incomplete transfer report or different layout engine')
    fresh = json.loads(inputs['tests/training/tributaries-report.json'])
    sealed = inputs['tests/training/tributaries-first.json']
    if (digest(sealed) != 'a7c94723fa20941387a90928a45be6ae9dd8cb4ee9f8d0f0214b5a71a07b9bda' or
        digest(inputs['tests/training/tributaries-report.json']) != '6b1995967019e2c89f2044446863fb20a939152736deb47935f46adb74b9314c' or
        [row['id'] for row in fresh['rows']] != [row['id'] for row in json.loads(sealed)['rows']] or
        fresh['source'] != digest(inputs['tests/training/tributaries.cjs']) or
        fresh['digest'] != 'ee3cfbf1979ff7fe13cd9af54cfadabf7a2a0e006448fb631107649cd06e58e4' or
        fresh['engine'] != ledger['solverSha256'] or fresh['graphs'] != 11 or
        fresh['target']['safe'] != 22 or len(fresh['rows']) != 22 or
        fresh['actual']['safe'] != 22 or fresh['failures'] or
        len({row['id'] for row in fresh['rows']}) != 22 or
        fresh['actual']['safe'] != sum(bool(row['actual']['safe']) for row in fresh['rows']) or
        fresh['failures'] != [row['id'] for row in fresh['rows'] if not row['actual']['safe']]):
        raise SystemExit('Incomplete tributaries report or different layout engine')
    with TemporaryDirectory() as temp:
        base = Path(temp)
        # Execute the same allowlisted code included in the archive, copied
        # alone to a clean directory. Pass no credentials or user preferences.
        for key,data in inputs.items():
            local = base/key
            local.parent.mkdir(parents=True,exist_ok=True)
            local.write_bytes(data)

        def run(*args):
            return subprocess.run([node,'--max-old-space-size=288',*args],check=True,
                  stdout=subprocess.PIPE,cwd=base,timeout=470,
                  env={'PATH':os.defpath,'TZ':'UTC','LANG':'C.UTF-8'}).stdout

        run('tests/training/semantic/evaluate.cjs','--check')
        run('tests/training/export-corpus.cjs','--out='+DATASET,'--manifest=rebuilt.json','--examples=rebuilt-examples')
        examples = {key:data for key,data in inputs.items() if key.startswith('tests/training/examples/')}
        if {f'tests/training/examples/{p.name}':p.read_bytes() for p in (base/'rebuilt-examples').iterdir()} != examples:
            raise SystemExit('Bundled samples differ from the synthetic generator')
        inputs[DATASET] = (base/DATASET).read_bytes()
        approved = json.loads(inputs['tests/training/manifest.json'])
        if (json.loads((base/'rebuilt.json').read_bytes()) != approved or
                digest(inputs[DATASET]) != approved['sha256']):
            raise SystemExit('Rebuilt synthetic corpus differs from the audited manifest')
        run('tests/training/rank-candidates.cjs',OBSERVATIONS,'--parallel')
        inputs[OBSERVATIONS] = (base/OBSERVATIONS).read_bytes()
        # Coefficients and the original observation digest are both audited.
        result = json.loads(run('tests/training/rank-model.cjs',OBSERVATIONS))
        if result != json.loads(inputs['tests/training/ranker-report.json']):
            raise SystemExit('Rebuilt candidate comparison differs from the audited report')
        inputs['README.md'] = (
            '# Organize training data\n\n'
            'This is a reproducibility bundle, not a Chrome extension. '
            'Start with [the dataset guide](tests/training/README.md) and '
            '[the ranker experiment](tests/training/ranker.md). Run commands '
            'from this folder. Verify all members with `sha256sum -c CHECKSUMS.txt`.\n'
        ).encode('utf8')
        write_archive(dest,inputs)
    print(digest(dest.read_bytes())+'  '+dest.name)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    args = parser.parse_args()
    if args.out.suffix!='.zip':
        parser.error('Specify a training .zip path')
    build(args.out)
