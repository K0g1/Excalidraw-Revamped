"""Validate the complete, unmodified Mozilla PDF.js payload in an installation ZIP."""
import hashlib
import re
from pathlib import Path, PurePosixPath

INDEX_NAME = 'CONTENTS.sha256'
INDEX_SHA256 = '7bb5b5635f4b577d518fe1daeb260746d6524fb69072a23c83beec1e85b1f986'
COUNT = 196

def index(root: Path) -> tuple[set[str], dict[str, str]]:
    path = root / INDEX_NAME
    if root.is_symlink() or not root.is_dir() or path.is_symlink() or not path.is_file():
        raise ValueError('Missing regular PDF asset inventory; run python3 pdf-renderer-deps/build.py')
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != INDEX_SHA256:
        raise ValueError('PDF asset inventory does not match the pinned upstream distribution')
    expected = {}
    for line in raw.decode('ascii').splitlines():
        m = re.fullmatch(r'([a-f0-9]{64})  ([A-Za-z0-9_.\-/]+)', line)
        if not m:
            raise ValueError('Malformed PDF asset receipt')
        h, rel = m.groups()
        p = PurePosixPath(rel)
        if p.is_absolute() or rel != p.as_posix() or '..' in p.parts or rel in expected:
            raise ValueError('Unsafe or duplicate PDF asset receipt')
        expected[rel] = h
    want = {*expected, INDEX_NAME}
    found = set()
    for item in root.rglob('*'):
        if item.is_symlink():
            raise ValueError('PDF asset symlink not allowed')
        if item.is_file():
            found.add(item.relative_to(root).as_posix())
        elif not item.is_dir():
            raise ValueError('Unexpected PDF asset type')
    if len(expected) != COUNT or found != want:
        raise ValueError('Incomplete or unlisted PDF asset files')
    return ({'pdf-renderer-assets/' + name for name in want},
            {'pdf-renderer-assets/' + k: v for k, v in expected.items()})

def validate_file(rel: str, data: bytes, expected: dict[str, str]):
    """Check bytes as package.py reads them, avoiding a second scan of large fonts."""
    if rel in expected and hashlib.sha256(data).hexdigest() != expected[rel]:
        raise ValueError('PDF asset bytes differ from the published distribution: ' + rel)

