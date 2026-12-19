#!/usr/bin/env python3
"""Validate the declared Chrome package and build a byte-reproducible install ZIP.

Python standard library only. Paths in this file are resolved relative to the checkout,
not the caller's working directory. No git metadata, user files or timestamps enter it.
"""
from __future__ import annotations
import argparse
from dataclasses import dataclass
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path, PurePosixPath
import re
import struct
import sys
import zipfile
import pdf_vendor

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / 'extension'

# The renderer and the split editor load the same modules, in this order.
# Storage and settings stay in the isolated world.
EDITOR_STACK = [
    'editor-vendor/fit-metrics.js','editor-fit.js','editor-scale.js',
    'editor-organize.js','editor-connections.js','editor-interactions.js','editor-magnifier-caret.js','editor-selection-lens.js','editor-ghost-preview.js','editor-lasso.js',
    'editor-paper.js','editor-core.js',
]
SPLIT_STACK = [*EDITOR_STACK[:5],'selection-mode.js',*EDITOR_STACK[5:]]
HOST = 'https://excalidraw.com/*'

class InvalidPackage(ValueError):
    pass

def require(condition: bool, message: str) -> None:
    if not condition:
        raise InvalidPackage(message)

class PageAssets(HTMLParser):
    def __init__(self):
        super().__init__();self.urls=[];self.scripts=[]
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if tag=='script' and 'src' in a:self.urls.append(a['src']);self.scripts.append(a['src'])
        if tag=='link' and 'stylesheet' in str(a.get('rel','')).lower().split() and 'href' in a:self.urls.append(a['href'])

@dataclass(frozen=True)
class Result:
    version: str
    files: tuple[tuple[str, bytes], ...]

def validate(root: Path = EXT) -> Result:
    require(not root.is_symlink(), 'extension directory cannot be a symbolic link')
    manifest_file = root / 'manifest.json'
    require(manifest_file.is_file() and not manifest_file.is_symlink(), 'missing regular manifest.json')
    m = json.loads(manifest_file.read_text('utf-8'))
    require(m.get('manifest_version') == 3, 'only a Manifest V3 package is expected')
    version = m.get('version', '')
    require(isinstance(version, str) and bool(re.fullmatch(r'(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)', version)), 'expected numeric x.y.z version')
    require(all(int(p) <= 65535 for p in version.split('.')) and any(int(p) for p in version.split('.')), 'invalid Chrome version')
    require(set(m.get('permissions', [])) == {'storage', 'activeTab'}, 'undeclared permission expansion or missing toolbar consent scope')
    require(not m.get('host_permissions') and not m.get('optional_host_permissions') and m.get('optional_permissions') == ['scripting'], 'unexpected host/optional scope or missing opt-in release-list capability')
    require(not any(k in m for k in ('externally_connectable','update_url','key')), 'no external messaging, update URL, or new install identity expected')
    require(m.get('content_security_policy') == {"extension_pages": "script-src 'self'; object-src 'none'; connect-src 'self' data: blob:"},
            'extension page and worker network CSP must stay local')
    require(m.get('action') == {'default_title':'Excalidraw Revamped updates'}, 'unexpected toolbar action; only a user-invoked click is allowed')
    require(isinstance(m.get('description'), str) and 0 < len(m['description']) <= 132, 'invalid manifest description length')
    # Worker imports and the toolbar's extension page aren't referenced by a content script.
    paths = {'manifest.json','organize-layout.js','organize-worker.js','update-core.js','update-worker.js','updates.html','updates-page.js','updates.css','pdf-pane-auth.js','pdf-pane-geometry.mjs','pdf-pane-search.mjs','pdf-pane.mjs','pdf-pane.css','workspace-drop-auth.js','workspace-drop-frame.js','workspace-drop.css'}
    scripts = m.get('content_scripts', [])
    require(isinstance(scripts, list) and len(scripts) >= 2, 'missing content scripts')
    for cs in scripts:
        require(cs.get('matches') == [HOST], 'content script access must be limited to the exact Excalidraw host')
        require(cs.get('world', 'ISOLATED') in {'MAIN', 'ISOLATED'}, 'unknown content script world')
        require(not cs.get('match_about_blank') and not cs.get('match_origin_as_fallback') and not cs.get('all_frames'), 'unexpected fallback origins')
        if cs.get('world') == 'MAIN':
            require(cs.get('js') == [*EDITOR_STACK,'editor-main.js'] and not cs.get('css'),
                    'only the editor geometry, tools and bridge run in MAIN')
        paths.update(cs.get('js', [])); paths.update(cs.get('css', []))
    work=[cs for cs in scripts if 'app.js' in cs.get('js', [])]
    require(len(work)==1 and work[0].get('world','ISOLATED')=='ISOLATED' and
            work[0]['js'][-4:]==['editor-crop.js','pdf-pane-client.js','workspace-drop-client.js','app.js'],
            'PDF crop broker and UI must run only in the isolated gesture controller')
    require(len(scripts)==3 and sum(cs.get('world')=='MAIN' for cs in scripts)==1 and
            any(cs.get('world')=='ISOLATED' and cs.get('js')==['selection-mode.js','editor.js'] for cs in scripts)
            and work[0]['js'][-6:-4]==['editor-paper.js','paper-settings.js']
            and 'lens-session.js' in work[0]['js'] and {'selection-lens.css','ghost-preview.css'} <= set(work[0].get('css',[])),
            'selection and canvas settings need their isolated controllers')
    exposed=m.get('web_accessible_resources', [])
    require(len(exposed)==1 and exposed[0].get('resources')==['editor-pane.html','pdf-pane.html','workspace-drop.html'], 'only the split editor, PDF pane and private file-drop frame may be web-accessible')
    require(m.get('background')=={'service_worker':'workspace-worker.js'}, 'unexpected background worker')
    for resource in exposed:
        require(resource.get('matches') == [HOST] and not resource.get('extension_ids'), 'web-accessible resource exposed to another site/extension')
        paths.update(resource['resources'])
    if 'background' in m:
        paths.add(m['background']['service_worker'])
    if m.get('action', {}).get('default_popup'):
        paths.add(m['action']['default_popup'])
    icons = m.get('icons', {})
    require(set(icons) >= {'16','32','48','128'}, 'missing Chrome icon sizes')
    paths.update(icons.values())
    for p in paths:
        require(isinstance(p,str) and p and p == PurePosixPath(p).as_posix() and not p.startswith(('/', '.')) and not any(x in p for x in ('..','\\','*','?',':','\x00')), f'unsafe package reference: {p!r}')
        fp = root / p
        require(fp.is_file() and not fp.is_symlink(), f'missing regular package file: {p}')
    payload = []
    try:
        pdf_files, pdf_hashes = pdf_vendor.index(root / 'pdf-renderer-assets')
    except (OSError,ValueError) as exc:
        raise InvalidPackage(str(exc)) from exc
    allowed_extensions = {'.js','.mjs','.css','.html','.json','.png','.svg','.woff2','.woff','.ttf','.txt','.wasm','.gif','.webp','.jpg','.jpeg','.ico'}
    for fp in sorted(root.rglob('*')):
        rel = fp.relative_to(root).as_posix()
        require(not fp.is_symlink(), f'symlink not allowed in package: {rel}')
        require(not any(s.startswith('.') or s.lower() in {'node_modules','__pycache__'} for s in fp.relative_to(root).parts), f'unexpected hidden/build path in extension: {rel}')
        if fp.is_dir():
            continue
        require(fp.is_file() and (fp.suffix.lower() in allowed_extensions or rel in pdf_files), f'unexpected file in extension: {rel}')
        data = fp.read_bytes(); require(bool(data), f'empty package file: {rel}')
        try:
            pdf_vendor.validate_file(rel, data, pdf_hashes)
        except ValueError as exc:
            raise InvalidPackage(str(exc)) from exc
        if fp.suffix == '.html':
            parser=PageAssets();parser.feed(data.decode('utf-8'))
            for url in parser.urls:
                require(isinstance(url,str) and url and ':' not in url and not url.startswith(('/', '.')) and '..' not in PurePosixPath(url).parts and '\\' not in url, f'remote code or unsafe local resource: {rel}')
                ref=fp.parent/url
                require(ref.is_file() and not ref.is_symlink(),f'missing HTML dependency: {rel} -> {url}')
            if rel=='workspace-drop.html':
                require(parser.scripts == ['appearance.js','workspace.js','workspace-drop-frame.js'], 'private file-drop frame may only load its local entries')
            if rel=='pdf-pane.html':
                require(parser.scripts == ['appearance.js','pdf-pane.mjs'], 'the PDF frame may only load its local entry point')
            if rel=='editor-pane.html':
                require([m for m in parser.scripts if m in SPLIT_STACK] == SPLIT_STACK,
                        'split editor geometry and tools must load once, in order, before the bridge')
                require({'selection-lens.css','ghost-preview.css'} <= set(parser.urls),
                        'split editor must load the same selection magnifier and branch staging styles')
                require('paper-settings.js' not in parser.scripts and 'lens-session.js' not in parser.scripts,
                        'paper settings stay outside the split editor')
        if fp.suffix in {'.js','.css','.html','.svg','.json'}: data.decode('utf-8')
        payload.append((rel,data))
    for size, name in icons.items():
        data = (root/name).read_bytes()
        require(data[:8] == b'\x89PNG\r\n\x1a\n' and data[12:16] == b'IHDR' and struct.unpack('>II',data[16:24]) == (int(size),int(size)), f'icon is not a {size}px PNG: {name}')
    require(all(len(data) and len(data) <= 64 * 1024**2 for _,data in payload), 'invalidly sized package asset')
    return Result(version, tuple(payload))

def build(dest: Path, root: Path = EXT) -> tuple[Path, str]:
    p = validate(root)
    dest.mkdir(parents=True, exist_ok=True)
    final = dest / f'excalidraw-revamped-v{p.version}.zip'
    temp = final.with_suffix('.tmp')
    with zipfile.ZipFile(temp, 'w', compression=zipfile.ZIP_STORED) as archive:
        for name, data in p.files:
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    temp.replace(final)
    with zipfile.ZipFile(final) as archive:
        require(archive.testzip() is None and 'manifest.json' in archive.namelist(), 'damaged or incorrectly rooted ZIP')
        require(all(archive.read(name) == content for name,content in p.files), 'ZIP/source mismatch')
    digest = hashlib.sha256(final.read_bytes()).hexdigest()
    (dest / 'SHA256SUMS.txt').write_text(f'{digest}  {final.name}\n', 'ascii',newline='\n')
    return final, digest

if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--check',action='store_true',help='validate without producing an archive')
    ap.add_argument('--out',type=Path,default=ROOT/'dist',help='build destination')
    args = ap.parse_args()
    try:
        if args.check:
            result=validate();print(f'Validated v{result.version}: {len(result.files)} extension resources')
        else:
            path, digest=build(args.out);print(f'{digest}  {path.name}')
    except (InvalidPackage, ValueError, OSError, KeyError, struct.error) as exc:
        print(f'package: {exc}', file=sys.stderr);sys.exit(1)
