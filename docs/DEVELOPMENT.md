# Build and verify

The installable is a Manifest V3 extension, not a separate web app. The primary canvas is the editor hosted at `https://excalidraw.com/`. It changes independently of this repository; a passing mocked test does not establish live compatibility.

## Build from source

Use a supported Node.js 22 release with npm and Python 3.10 or later. From the repository root:

```sh
npm ci --prefix editor-deps --ignore-scripts --no-audit --no-fund
node editor-deps/build.mjs
python3 pdf-renderer-deps/build.py
(cd extension/pdf-renderer-assets && sha256sum -c CONTENTS.sha256)
python3 scripts/check.py
python3 scripts/package.py
```

The first command fetches the locked dependencies for the second canvas, including the exact official `@excalidraw/excalidraw` revision recorded in [`editor-deps/package.json`](../editor-deps/package.json). The live first pane and the packaged second pane can evolve at different rates; the adapter must reject unsupported scene data instead of silently resaving it. The release ZIP contains the built runtime and its assets: installing that ZIP does **not** require npm or any third-party script download by the extension. Generated vendor files are excluded from version control; build them before loading `extension/` as an unpacked extension. Rebuilding icons is optional and requires the Python Pillow package (`python3 scripts/make-icons.py`). The icons are already included.

`dist/excalidraw-revamped-vVERSION.zip` is the installable. Its `manifest.json` sits at the archive root. `dist/SHA256SUMS.txt` is a separate integrity check. To compare a download on macOS, put both files in one directory and run `shasum -a 256 -c SHA256SUMS.txt`; on Linux, use `sha256sum -c SHA256SUMS.txt`. This verifies bytes, not repository identity. Obtain both files from a release you trust.

The packager enumerates regular runtime files under `extension/` in a fixed order, stores them with a fixed timestamp and mode, refuses symlinks/hidden files, checks declared entry points, and unpacks every file for a byte comparison. The same built inputs produce the same ZIP, including across ZIP compressor versions. It intentionally does not bundle tests, a git checkout, development dependencies, or a browser profile.

## Code map

| Files | Responsibility |
| :--- | :--- |
| `extension/editor-core.js`, `editor-main.js`, `editor.js` | The narrow compatibility adapter for the live editor. Scene data crosses the boundary; filesystem handles do not. |
| `extension/editor-organize.js`, `organize-layout.js`, `organize-worker.js` | Converts eligible native shapes, images and bindings to a geometry problem. The worker proposes a layout. The adapter rechecks the current scene and the actual drawn endpoints before making one edit. |
| `extension/editor-connections.js`, `editor-scale.js` | Bound arrow routing and safe movement or resize transactions. |
| `extension/editor-lasso.js`, `selection-mode.js` | Pointer menu, saved selection mode and per-editor gestures. |
| `extension/editor-paper.js`, `paper-settings.js` | View decorations projected from each pane’s camera. Paper is never saved as drawing elements. |
| `extension/editor-fit.js` | Measures bound labels using their own font, handles wrapping and plans one scene edit. Shared by both panes with the pinned renderer’s bundled native text metrics, so ordinary Undo/Redo can reproduce the layout. The helper is local and adds no dependency or network permission. |
| `extension/update-core.js`, `update-worker.js`, `updates-page.js`, `updates.html` | Compare an explicitly viewed private release tag locally. Only a package already staged by Chrome can enter the native update path. |
| `extension/workspace*.js`, `workspace-picker.*` | User-initiated folder selection, persistent extension-owned handles, local file operations, revision checks, and recovery. |
| `extension/keyboard.js` | Context-sensitive command routing and motion. Default bindings and exceptions are in the [Windows](SHORTCUTS-WINDOWS.md) and [Mac](SHORTCUTS-MAC.md) references; per-command evidence is in the [coverage CSV](keyboard-coverage.csv). |
| `extension/app.js`, `ui-theme.js`, `styles.css` | Workspace layout, onboarding, accessible controls, and carefully scoped page styling. |
| `editor-deps/`, `extension/editor-pane.html`, generated `extension/editor-vendor/` | The separately packaged, locally served official editor used for split view. |
| `tests/`, `scripts/`, `.github/workflows/` | Automated checks, browser acceptance, deterministic packaging, and a two-step release. |

## Test the map tools

[The synthetic corpus](../tests/fixtures/README.md) provides reference layouts, seeded scrambles, labeled links and separate topology families for evaluation. Keep whole families out of tuning. Report skips and collisions as well as crossings, bends, spacing, movement and run time. Pure geometry can’t establish that the editor's actual arrowheads and labels clear each other.

After packaging, run the browser journey with Python Playwright and a Chromium executable. The browser output directory should be outside the source tree.

```sh
zip=dist/excalidraw-revamped-v0.8.0.zip
digest=$(cut -d ' ' -f1 dist/SHA256SUMS.txt)
python3 tests/acceptance/v08-map-workflow.py --browser "$CHROMIUM_PATH" \
  --zip "$zip" --digest "$digest" --out ../map-evidence
python3 tests/acceptance/v07-workflow.py --version 0.8.0 --browser "$CHROMIUM_PATH" \
  --zip "$zip" --digest "$digest" --out ../legacy-evidence
```

The first journey checks both fill cycles, a locked mixed selection, moved and centered arrow labels, native text bounds, selection-only changes, Undo, Redo, saving and reopening. The second exercises older PDF and canvas workflows and both Insert shortcuts. Add `--record` to capture video with Playwright's FFmpeg.

By default the harness loads the ZIP’s packaged editor and workspace scripts in Chromium with a synthetic host, Chrome messaging fixture and a temporary origin-private file system. That does **not** test extension installation, the public site or a native folder picker. The v0.8.0 `map-interaction` job separately calls the new journey with `--installed`, checks the loaded extension version, and retains the existing live-site and native-folder checks in a different profile. The synthetic fixture never stands in for a successful live test.

### Check the other v0.8 interactions

Use the same validated ZIP as above. Each journey gets a fresh profile and a disposable workspace. Run these commands from the checkout in Bash. Choose a new evidence directory each time.

```sh
set -eu
dest=$(mktemp -d)
for journey in tests/acceptance/{v08-keyboard-snap,connected-images,v08-canvas-paper}.py tests/lasso-browser.py; do
  python3 "$journey" --browser "$CHROMIUM_PATH" --version 0.8.0 \
    --zip "$zip" --digest "$digest" --out "$dest/$(basename "$journey" .py)"
done
unzip -q "$zip" -d "$dest/extension"
for journey in workspace-folders keyboard-connectors; do
  python3 "tests/$journey-browser.py" --browser "$CHROMIUM_PATH" \
    --extension "$dest/extension" --out "$dest/$journey"
done
```

The installed interaction job runs six separate journeys against the verified archive. These cover the palette and labels, keyboard snapping, image bindings, lasso selection, canvas paper and folder controls. Installed mode checks the extension’s version and real messaging. It still uses synthetic boards. The separate live-site and native-directory checks answer different questions.

### Large native boards

Run this from the repository root with the same ZIP and digest. It seeds a synthetic graph, opens it through the normal workspace, clicks Organize, verifies native bindings and saved geometry, and clicks again to check for drift.

```sh
python3 tests/acceptance/v08-organize-scale.py --browser "$CHROMIUM_PATH" \
  --zip "$zip" --digest "$digest" --out ../large-map-evidence \
  --family archipelago --size 1140 --labels .03 --seed 17 --scramble scatter --history --details
```

Two regression cases catch layouts that squeeze a branch into a narrow column or put its endpoints several screens apart:

```sh
python3 tests/acceptance/v08-organize-scale.py --browser "$CHROMIUM_PATH" \
  --zip "$zip" --digest "$digest" --out ../braid-evidence --history --details \
  --family braid --size 116 --labels .25 --seed 47 --scramble permute --min-overview .22 --max-span 800
python3 tests/acceptance/v08-organize-scale.py --browser "$CHROMIUM_PATH" \
  --zip "$zip" --digest "$digest" --out ../canopy-evidence --history --details \
  --family canopy --size 256 --labels .03 --seed 19 --scramble pile --min-overview .15 --max-span 1150
```

To exercise a board from the [independent transfer controls](../tests/training/README.md#a-second-test-of-unfamiliar-structures), use its full case ID instead of the family, size, seed and scramble flags:

```sh
python3 tests/acceptance/v08-organize-scale.py --browser "$CHROMIUM_PATH" \
  --zip "$zip" --digest "$digest" --out ../split-join-evidence --history --details \
  --transfer-case gallery/149/361772/clean/captioned
```

The generator supplies the same nodes, links, titles and start positions as the numerical test. The editor measures the actual text, fits shapes and creates native bindings. Its final pixel positions can differ from the geometry-only replay.

The overview scale fits all nodes inside a 1600 × 1000 reference canvas before margins. Each link span is the height of the smallest 16:10 window containing both complete endpoint boxes and the routed line, in scene units. The limits above are specific to the two examples. Check other maps visually rather than applying these thresholds to every board.

The optional `--history` check exercises a first Undo and Redo on imported data. The generator varies font and shape dimensions independently. On its first history replay, Excalidraw can expand a box whose text never fit, even after a color-only edit. The test predicts the exact import reflow from the native font metrics before clicking Organize. It allows no extra change to size or position. The `--details` option captures the main junction, one distant caption if present, and the longest route with both endpoint boxes in view.

Keep the full-size screenshots and the timing report together. Frame gaps include rendering. The worker timing alone excludes native layout, save and paint. A valid saved view takes precedence when a board reopens. For a first visit, the adapter estimates costly arrow bitmap bounds before the first paint and opens broad maps zoomed out. This estimate doesn't limit the memory used by the native editor.

### Reproduce the separate training download

Use Linux x64, Python 3.10+ and the Node 22 version recorded in [the dataset guide](../tests/training/README.md). Run in a checkout with no publication credentials set.

```sh
python3 scripts/build-training.py --out dist/organize-training-v0.8.0.zip
sha256sum dist/organize-training-v0.8.0.zip
```

The builder copies only the listed source files into a clean directory. It regenerates the corpus and ranking observations, checks them against the manifest and the fitted-model report, then archives the data and the code to reproduce it. The [ranking experiment](../tests/training/ranker.md) and [wording experiment](../tests/training/semantic/README.md) explain what the scores can and cannot tell us.

After independent review, a v0.8.0 release request can opt into this asset by including its full lowercase SHA-256 in `training_sha256` alongside the separately approved installer digest. The existing read-only validation step generates any missing research ZIP, verifies both digests and passes both ZIPs to the publish step. The publish step only verifies files. It must never run the generators. It verifies downloads again from the draft and the public release. The installer sidecar stays `SHA256SUMS.txt`. The research archive uses `TRAINING-SHA256SUMS.txt`. Omitting the optional field keeps the installer-only flow.

## Live acceptance

Run the project’s [browser suite](../tests/acceptance/README.md) against a **temporary profile and an empty temporary folder**. Do not use your normal Chrome profile, existing drawings, or a live collaboration room. The suite loads the unpacked contents of the actual ZIP into headed Chromium and opens the production website. Acceptance evidence must distinguish a real pass, a fixture-only result, and an unavailable check. Software-rendered cloud frame times do not establish performance on a particular laptop display.

The **Validate extension** GitHub Actions workflow runs on `main` and `candidate/**` branches. It has read-only repository access, and its **browser evidence** contains only the allowlisted JSON, screenshots and checksum. The build also uploads its exact installation ZIP for the other jobs. It doesn't upload browser profiles, traces, network captures, or credentials. The published-v0.1 archive fetch uses a read token only for that step. The supplemental C7 checkout disables persisted credentials. No test browser receives a token.

## Release procedure

1. Push source and docs **without** a release request. Run the build and independent live audit, review its evidence, and resolve blocking findings. Keep unknowns in the release notes rather than claiming coverage.
2. After the owner approves the release, update only `.github/release-request.json` in a **separate** commit on `main`. For this public repository, set `version` to the manifest version, `archive_sha256` to the full audited ZIP digest and `repository_visibility` to `PUBLIC`. Omitting visibility defaults to `PRIVATE`, which stops publication here. A normal source commit or a tag alone does not release anything.
3. **Publish approved Chrome ZIP** independently rebuilds from the pinned dependencies, repeats checks, and refuses a mismatched digest. A separate, short-lived `contents: write` job creates a draft on that commit, downloads each ZIP and checksum from the draft, checks them against the approved bytes, and only then publishes the beta as a GitHub **Pre-release**, not the latest stable release. The job downloads all approved assets again and verifies the digests and tag. Offline publication tests also simulate wrong tags, preexisting releases, and altered draft or published downloads without calling GitHub. The workflow does not overwrite existing releases or retarget tags. `workflow_dispatch` can retry the same gate; it does not skip the hash check.
4. Check the release URL, tag/commit, downloaded archive’s SHA, and asset names. If an interrupted run left a draft, inspect it instead of deleting, overwriting, or silently publishing it. A tag or GitHub’s automatic source archive by itself is not a release deliverable.

If the repository does not allow workflow changes or Actions, a maintainer can use the authenticated GitHub **Draft a new release** UI: choose the independently checked commit, attach each tested ZIP and its matching checksum, review the resulting draft assets, and publish. Do not enable new workflows, change repository visibility, or broaden account permissions merely to make a release.

The distribution includes `editor-vendor/THIRD-PARTY-NOTICES.txt` and separate notices under `editor-vendor/notices/`. The source copies for Excalidraw and the bundled fonts are under [`editor-deps/notices/`](../editor-deps/notices/). These notices apply to their respective third-party material, not as a blanket license for this repository.

**Early test builds:** An unreleased candidate could misplace the dot in generated duplicate or recovery filenames, making a present file invisible to the board explorer. Current builds keep the entire `.excalidraw` suffix and never rename old files automatically. If you ran that candidate and see a file ending `)excalidraw`, back it up and give it an unused name ending `.excalidraw` in your file manager. Do not overwrite the original board.

**Installed tests in CI:** The build job produces one ZIP. Run `python3 scripts/ci-tracks.py main` for the full matrix, currently 24 tracks. At most six run at once. Each verifies the archive before testing in its own browser profile with disposable data. The aggregate job checks the expected cases against the receipts. Skipped, blocked or missing cases do not pass.

**Check the separate Exact ZIP job too.** It runs outside the aggregate and includes [same-ID upgrades from v0.4.0, v0.5.0 and v0.6.0](../tests/acceptance/README.md#same-id-upgrades-from-v040-v050-and-v060). Require both results for the same candidate before approving the ZIP.

**Upgrade contract:** `fit-upgrade` downloads the actual published v0.1.0 install ZIP and checks its pinned SHA-256 (`94ba3b6e…5581d`, full value in [the v0.1.0 release](https://github.com/K0g1/Excalidraw-Revamped/releases/tag/v0.1.0)). It loads the old unpacked folder, creates disposable workspace state and draws against real disk files, replaces only the extension files at the *same absolute path*, and reloads the installed extension. A fresh profile, a fixture initialized directly in v0.2.0, a different extension ID, or a changed old archive is not an upgrade pass. `fit-updates` tests the private-unpacked distribution; it cannot certify Chrome Web Store signing or delivery.

Normal `main`, pull-request, and `candidate/*` validation runs request every track. A dedicated diagnostic branch such as `proof/organize` runs **only** the named track; multiple known tracks can be joined with `+`. Its receipt says `full_matrix: false`. A focused recheck is not a full-suite pass. Compare an identical ZIP digest and cite both commits/runs when combining prior evidence with a corrected test.

**PDF build:** [The dependency recipe](../pdf-renderer-deps/README.md) downloads the exact published PDF.js tarball, verifies its SHA-512 before extraction and writes only the selected Mozilla runtime and licenses. The packager checks all 196 asset hashes against its separately pinned inventory, rejecting missing, changed or extra files. To build offline, supply the same verified tarball to `python3 pdf-renderer-deps/build.py --archive /path/to/pdfjs-dist-6.5.438.tgz`. The runtime is included in the install ZIP, never fetched from a CDN at use time. On a Mac without `sha256sum`, use `shasum -a 256 -c CONTENTS.sha256` in the same directory.

**PDF acceptance:** [19 required observations](../tests/acceptance/pdf-contract.json) are collected in three independent disposable Linux Chromium profiles. `pdf-upgrade` starts from a deterministic reconstruction of the exact [internal v0.2.0 C7 commit](https://github.com/K0g1/Excalidraw-Revamped/commit/305fb6a348f349dbaa6c41a867fc52ac032e8efe), verified against the independently recorded ZIP SHA-256. C7 was never released. `fit-upgrade` separately retains the longer v0.1.0-to-current route. No run on a more recent version, fresh install or different source archive stands in for either.

**Organize and scale:** `map-interaction` exercises the live command entry points on both canvases and checks durable edits and native Undo/Redo. The two separate upgrade jobs check the published v0.1.0 ZIP and the pinned internal C7 candidate; the published upgrade is required and the internal C7 test does not represent another user release. The build also runs independent [corpus](../tests/acceptance/map-corpus.cjs), [fuzz](../tests/acceptance/map-fuzz.cjs), and [metamorphic](../tests/acceptance/map-metamorphic.cjs) checks against the engine extracted from the candidate ZIP. Those geometry checks cannot replace the installed-browser checks. See each Actions job for observed results.

## Workspace Studio: validating v0.8.1

The **Workspace studio** jobs install the exact ZIP produced by the build job. A disposable profile is used in each case; no tester account, user workspace, microphone, or paid service is required.

- **Pinned / hosted editor:** the same trusted keyboard and pointer journeys run against the packaged React editor on a synthetic origin and against the public Excalidraw editor. Inspect `observations.json` for case-by-case verdicts. A failed launch or unavailable hosted site is not a passing test.
- **Zen / preferences:** verify tab reveal and keyboard access, reduced motion and split, settings search, native switches, appearance, shape defaults, keybinding slots and settings transfer.
- **Upgrade:** install the original public v0.8.0 and change real preferences. Reload the candidate at the same extension ID and path. Check both new inheritance colors and fill pattern, explicit shortcuts, saved camera, board bytes and autosave.
- **Resource comparison:** on one runner, run v0.8.0, the candidate twice, and v0.8.0 again with the same 2,400-element synthetic document. Inspect raw frame timing, renderer CPU, and browser memory, including counts after garbage collection; distinguish software rendering from physical GPU measurements. `python3 scripts/compare-v081-performance.py OUT` summarizes the four retained reports. It cannot predict an individual user's Mac GPU load or guarantee zero dropped frames.

`python3 scripts/check.py` runs dependency-free automated checks after building the pinned editor and PDF viewer. The checked-in test scripts include their installation arguments. Native picker and live gesture suites are separate; never treat component tests as installed-browser evidence.
