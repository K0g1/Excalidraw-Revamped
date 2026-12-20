"""Compare the published installation ZIP and sidecar with the release marker at its tag."""
import hashlib
import json
from pathlib import Path
import re
import sys
import tempfile

VERSION = '0.8.1'
NAME = f'excalidraw-revamped-v{VERSION}.zip'


def verify(directory):
    marker = json.loads((directory / 'release-request.json').read_bytes())
    digest = marker.get('archive_sha256')
    if (marker.get('version') != VERSION or marker.get('repository_visibility') != 'PUBLIC'
            or not isinstance(digest, str) or not re.fullmatch('[a-f0-9]{64}', digest)):
        raise ValueError('tag does not authorize this public version and digest')
    if (directory / 'SHA256SUMS.txt').read_bytes() != f'{digest}  {NAME}\n'.encode('ascii'):
        raise ValueError('checksum does not name the approved installer and digest')
    hasher = hashlib.sha256()
    with (directory / NAME).open('rb') as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b''):
            hasher.update(chunk)
    if hasher.hexdigest() != digest:
        raise ValueError('download differs from the tag-approved installer')
    return digest


def self_test():
    sample = b'test fixture, not a published installer'
    actual = hashlib.sha256(sample).hexdigest()
    other = hashlib.sha256(b'another file').hexdigest()
    good = dict(version=VERSION, repository_visibility='PUBLIC', archive_sha256=actual)
    with tempfile.TemporaryDirectory() as td:
        directory = Path(td)
        def test(marker, sidecar, data, accepted):
            (directory / 'release-request.json').write_text(json.dumps(marker))
            (directory / 'SHA256SUMS.txt').write_text(sidecar)
            (directory / NAME).write_bytes(data)
            try:
                result = verify(directory)
            except ValueError:
                if accepted:
                    raise
            else:
                if not accepted or result != actual:
                    raise AssertionError('incorrect acceptance of download')
        sidecar = f'{actual}  {NAME}\n'
        test(good, sidecar, sample, True)
        test(good, sidecar, sample + b'!', False)
        test(dict(good, archive_sha256=other), f'{other}  {NAME}\n', sample, False)
        test(good, f'{other}  {NAME}\n', sample, False)
        test(good, f'{actual}  other.zip\n', sample, False)
        test(dict(good, version='0.8.0'), sidecar, sample, False)
        test(dict(good, repository_visibility='PRIVATE'), sidecar, sample, False)
    print('Verified positive and negative public-release download controls.')


if __name__ == '__main__':
    if len(sys.argv) == 2 and sys.argv[1] == '--self-test':
        self_test()
    elif len(sys.argv) == 2:
        print(f'Approved v{VERSION} download: {verify(Path(sys.argv[1]))}')
    else:
        raise SystemExit('usage: verify-download.py DIRECTORY | --self-test')
