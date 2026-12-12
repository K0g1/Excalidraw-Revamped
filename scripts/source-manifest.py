#!/usr/bin/env python3
"""List exactly the allowlisted source files for a GitHub commit, never a workspace dump.

Default: require every mandatory source, hash exact bytes (including git blob hashes),
and refuse symlinks, absolute local paths, and credential-shaped strings. The JSON
manifest is metadata; it contains no file contents. Re-run after edits before publish.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
root=Path(__file__).resolve().parents[1]
MANDATORY='''
.gitignore
.github/ISSUE_TEMPLATE/bug.yml
.github/workflows/check.yml
.github/workflows/release.yml
README.md
docs/DEVELOPMENT.md
docs/PRIVACY.md
docs/USER-GUIDE.md
docs/UPDATES.md
docs/shortcut-reference.md
docs/SHORTCUTS-MAC.md
docs/SHORTCUTS-WINDOWS.md
docs/keyboard-coverage.csv
docs/examples/field-notes.excalidraw
docs/media/wordmark.svg
docs/releases/0.1.0.md
docs/releases/0.2.0.md
docs/releases/0.3.0.md
docs/releases/0.4.0.md
docs/releases/0.5.0.md
docs/releases/0.6.0.md
docs/releases/0.7.0.md
docs/PDF-WORKSPACE.md
docs/PDF-SEARCH.md
docs/CROP-SOURCE.md
docs/BOARD-SEARCH.md
docs/CANVAS-TOOLS.md
docs/ORGANIZE.md
docs/APPEARANCE.md
docs/DRAWING-EXPORTS.md
editor-deps/export-native.mjs
extension/export-policy.js
extension/export-ui.js
tests/export-policy.test.cjs
tests/export-browser.py
extension/appearance.css
extension/appearance.js
tests/appearance.test.cjs
tests/appearance-browser.py
extension/editor-scale.js
extension/editor-organize.js
extension/editor-connections.js
tests/optimize-connections.test.cjs
tests/optimize-connections-browser.py
extension/organize-layout.js
extension/organize-worker.js
tests/acceptance/map-contract.json
tests/acceptance/evidence/release-0.3.0.json
tests/acceptance/evidence/release-0.4.0.json
tests/acceptance/map-corpus.cjs
tests/acceptance/map-fuzz.cjs
tests/acceptance/map-installed.py
tests/acceptance/map-routed-board.json
tests/acceptance/map-legacy-group.json
tests/acceptance/map-metamorphic.cjs
tests/acceptance/map-native-visual.py
tests/acceptance/map-visual.py
tests/map-scale-browser.py
tests/map-scale-organize-browser.py
tests/map-scale-shortcuts.test.cjs
tests/map-scale-v010-profiles.json
tests/map-scale-v010-resize.json
tests/map-scale.test.cjs
tests/organize-editor-browser.py
tests/organize-layout.test.cjs
tests/organize-native-ink-oracle.js
tests/organize-transaction.test.cjs
pdf-renderer-deps/README.md
pdf-renderer-deps/build.py
extension/editor-crop.js
extension/workspace-drop.html
extension/workspace-drop.css
extension/workspace-drop-auth.js
extension/workspace-drop-client.js
extension/workspace-drop-frame.js
extension/pdf-pane-auth.js
extension/pdf-pane-client.js
extension/pdf-pane-geometry.mjs
extension/pdf-pane-search.mjs
extension/pdf-pane.css
extension/pdf-pane.html
extension/pdf-pane.mjs
scripts/pdf_vendor.py
tests/acceptance/pdf-contract.json
tests/acceptance/pdf-live.py
tests/acceptance/pdf_fixture.py
tests/acceptance/pdf-optical-component.py
tests/pdf-board-integration.test.cjs
tests/pdf-file-drop.test.cjs
tests/pdf-pane.test.mjs
tests/pdf-pane-live.py
tests/pdf-board-browser.py
tests/board-search-browser.py
tests/board-search.test.cjs
tests/canvas-tools.test.cjs
tests/canvas-tools-browser.py
tests/pdf-file-drop-browser.cjs
editor-deps/build.mjs
editor-deps/fit-metrics.mjs
editor-deps/assets/LiberationSans-Regular.woff2
editor-deps/package-lock.json
editor-deps/package.json
editor-deps/pane.mjs
editor-deps/notices/EXCALIDRAW-LICENSE.txt
editor-deps/notices/FONT-METADATA.txt
editor-deps/notices/LIBERATION-SANS-OFL.txt
editor-deps/notices/OFL-1.1.txt
extension/app.js
extension/editor-core.js
extension/editor-fit.js
extension/editor-asset-path.js
extension/editor-main.js
extension/editor-pane.css
extension/editor-pane.html
extension/editor.js
extension/icons/128.png
extension/icons/16.png
extension/icons/32.png
extension/icons/48.png
extension/keyboard.js
extension/manifest.json
extension/styles.css
extension/ui-theme.js
extension/update-core.js
extension/update-worker.js
extension/updates.html
extension/updates.css
extension/updates-page.js
extension/workspace-core.js
extension/workspace-picker.css
extension/workspace-picker.html
extension/workspace-picker.js
extension/workspace-worker.js
extension/workspace.js
scripts/check.py
scripts/aggregate-acceptance.py
scripts/ci-tracks.py
scripts/prepare-browser-apt.py
scripts/make-icons.py
scripts/package.py
scripts/publish-release.sh
scripts/release-gate.py
scripts/source-manifest.py
scripts/test_package.py
scripts/test_aggregate.py
scripts/test_gate.py
scripts/test_publish.py
scripts/test_upgrade.py
tests/acceptance/README.md
tests/acceptance/v07-workflow.py
tests/acceptance/fit-upgrade.py
tests/acceptance/fit-upgrade-restore-consent.py
tests/acceptance/fit-upgrade-fixtures.py
tests/acceptance/fit-upgrade-contract.json
tests/acceptance/live.py
tests/acceptance/gestures.py
tests/acceptance/tracks.py
tests/acceptance/v04-installed.py
tests/acceptance/v05-hosted.py
tests/acceptance/v05-upgrade.py
tests/acceptance/v05-independent.py
tests/acceptance/v05-contract.json
tests/acceptance/v04-contract.json
tests/acceptance/v04-layout-compare.cjs
tests/acceptance/native_component.py
tests/acceptance/native_file_consent.py
tests/acceptance/visual_component.py
tests/editor-live.py
tests/editor-camera.test.cjs
tests/focus-motion.test.cjs
tests/keyboard-geometry-browser.py
tests/keyboard.test.mjs
tests/ordered-clicks.test.cjs
tests/ordered-clicks-browser.py
tests/fit-keysettings.test.mjs
tests/editor-fit.test.cjs
tests/update.test.cjs
tests/keyboard_components_live.py
tests/workspace.test.cjs
tests/autosave-window.test.cjs
tests/autosave-window-browser.py
tests/workspace-rpc.test.cjs
tests/workspace-browser.cjs
tests/workspace-resume-browser.py
tests/v06-typing-browser.py
tests/v06-split-browser.py
tests/ui_browser.py
tests/ui-motion-browser.py
'''.split()
# Add only individually reviewed source or purpose-made, anonymized documentation media.
OPTIONAL='''
docs/media/add-branch.gif
docs/media/add-branch.png
docs/media/night-sky-dark.png
docs/media/night-sky-light.png
docs/media/night-sky.excalidraw
docs/media/pdf-crop.gif
docs/media/pdf-workspace.png
docs/media/two-boards.png
docs/media/workspace-light.png
docs/media/workspace-dark.png
docs/media/installed-split.png
docs/media/onboarding.png
docs/media/organized-board.png
docs/media/scrambled-board.png
docs/media/optimized-links.png
docs/media/angled-links.png
docs/media/editor-settings.png
docs/VERIFICATION.md
tests/editor-evidence.json
tests/acceptance/evidence/first-installed-run.json
tests/acceptance/evidence/installed-keyboard-components.json
tests/acceptance/evidence/release-0.1.0.json
tests/acceptance/evidence/native-folder-session-failure.json
tests/acceptance/evidence/live-keyboard-components.json
tests/acceptance/evidence/native-components.json
tests/acceptance/evidence/visual-components.json
tests/acceptance/evidence/visual-ui-components.json
tests/acceptance/evidence/pre-fix-held-arrows.json
tests/workspace-evidence.json
tests/editor.test.cjs
tests/editor.test.mjs
tests/ui.test.cjs
tests/ui.test.mjs
tests/ui-visual.py
tests/keyboard-live.py
'''.split()
parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--partial',action='store_true',help='show missing mandatory files during development');args=parser.parse_args()
missing=[];rows=[]
patterns=[rb'g[h][pousr]_[A-Za-z0-9]{25,}',rb'-----BEGIN [A-Z ]*PRIVATE KE[Y]-----',rb'\blibfile[_][a-f0-9]{12,}',rb'/workspace/scratc[h]/[a-f0-9]+',rb'/User[s]/[^/\s]+/',rb'(?:AKIA|ASIA)[A-Z0-9]{16}\b']
for name in sorted(MANDATORY+OPTIONAL):
    p=root/name
    if not p.is_file():
        if name in MANDATORY:missing.append(name)
        continue
    if p.is_symlink() or any((root/x).is_symlink() for x in p.relative_to(root).parents if x!=Path('.')):sys.exit(f'Symlink in allowlisted source: {name}')
    data=p.read_bytes()
    binary=p.suffix in {'.png','.woff2','.gif'}
    if not binary:data.decode('utf-8')
    if any(re.search(k,data) for k in patterns):sys.exit(f'Possible credential or private machine reference: {name}')
    rows.append({'path':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'git_blob':hashlib.sha1(b'blob '+str(len(data)).encode('ascii')+b'\0'+data).hexdigest(),'encoding':'base64' if binary else 'utf-8'})
if missing and not args.partial:sys.exit('Missing mandatory source files: '+', '.join(missing))
print(json.dumps({'files':rows,'missing':missing,'total_bytes':sum(r['bytes'] for r in rows)},indent=2))
