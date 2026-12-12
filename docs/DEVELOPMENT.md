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
| `extension/editor-fit.js` | Measures bound labels using their own font, handles wrapping and plans one scene edit. Shared by both panes with the pinned renderer’s bundled native text metrics, so ordinary Undo/Redo can reproduce the layout. The helper is local and adds no dependency or network permission. |
| `extension/update-core.js`, `update-worker.js`, `updates-page.js`, `updates.html` | Compare an explicitly viewed private release tag locally. Only a package already staged by Chrome can enter the native update path. |
| `extension/workspace*.js`, `workspace-picker.*` | User-initiated folder selection, persistent extension-owned handles, local file operations, revision checks, and recovery. |
| `extension/keyboard.js` | Context-sensitive command routing and motion. Default bindings and exceptions are in the [Windows](SHORTCUTS-WINDOWS.md) and [Mac](SHORTCUTS-MAC.md) references; per-command evidence is in the [coverage CSV](keyboard-coverage.csv). |
| `extension/app.js`, `ui-theme.js`, `styles.css` | Workspace layout, onboarding, accessible controls, and carefully scoped page styling. |
| `editor-deps/`, `extension/editor-pane.html`, generated `extension/editor-vendor/` | The separately packaged, locally served official editor used for split view. |
| `tests/`, `scripts/`, `.github/workflows/` | Automated checks, browser acceptance, deterministic packaging, and a two-step release. |

## Live acceptance

Run the project’s [browser suite](../tests/acceptance/README.md) against a **temporary profile and an empty temporary folder**. Do not use your normal Chrome profile, existing drawings, or a live collaboration room. The suite loads the unpacked contents of the actual ZIP into headed Chromium and opens the production website. Acceptance evidence must distinguish a real pass, a fixture-only result, and an unavailable check. Software-rendered cloud frame times do not establish performance on a particular laptop display.

The **Validate extension** GitHub Actions workflow runs on `main` and `candidate/**` branches. It has read-only repository access, and its **browser evidence** contains only the allowlisted JSON, screenshots and checksum. The build also uploads its exact installation ZIP for the other jobs. It doesn't upload browser profiles, traces, network captures, or credentials. The published-v0.1 archive fetch uses a read token only for that step. The supplemental C7 checkout disables persisted credentials. No test browser receives a token.

## Release procedure

1. Push source and docs **without** a release request. Run the build and independent live audit, review its evidence, and resolve blocking findings. Keep unknowns in the release notes rather than claiming coverage.
2. After the owner approves the release, update only `.github/release-request.json` in a **separate** commit on `main`. For this public repository, set `version` to the manifest version, `archive_sha256` to the full audited ZIP digest and `repository_visibility` to `PUBLIC`. Omitting visibility defaults to `PRIVATE`, which stops publication here. A normal source commit or a tag alone does not release anything.
3. **Publish approved Chrome ZIP** independently rebuilds from the pinned dependencies, repeats checks, and refuses a mismatched digest. A separate, short-lived `contents: write` job creates a draft on that commit, downloads the ZIP and checksum from the draft, checks them against the approved bytes, and only then publishes the beta as a GitHub **Pre-release**, not the latest stable release. The job downloads both published assets again and verifies the digest and tag. Offline publication tests also simulate wrong tags, preexisting releases, and altered draft or published downloads without calling GitHub. The workflow does not overwrite existing releases or retarget tags. `workflow_dispatch` can retry the same gate; it does not skip the hash check.
4. Check the release URL, tag/commit, downloaded archive’s SHA, and asset names. If an interrupted run left a draft, inspect it instead of deleting, overwriting, or silently publishing it. A tag or GitHub’s automatic source archive by itself is not a release deliverable.

If the repository does not allow workflow changes or Actions, a maintainer can use the authenticated GitHub **Draft a new release** UI: choose the independently checked commit, attach the tested ZIP and checksum, review the resulting draft assets, and publish. Do not enable new workflows, change repository visibility, or broaden account permissions merely to make a release.

The distribution includes `editor-vendor/THIRD-PARTY-NOTICES.txt` and separate notices under `editor-vendor/notices/`. The source copies for Excalidraw and the bundled fonts are under [`editor-deps/notices/`](../editor-deps/notices/). These notices apply to their respective third-party material, not as a blanket license for this repository.

**Early test builds:** An unreleased candidate could misplace the dot in generated duplicate or recovery filenames, making a present file invisible to the board explorer. Current builds keep the entire `.excalidraw` suffix and never rename old files automatically. If you ran that candidate and see a file ending `)excalidraw`, back it up and give it an unused name ending `.excalidraw` in your file manager. Do not overwrite the original board.

**Installed tests in CI:** The build job produces one ZIP. Run `python3 scripts/ci-tracks.py main` for the full matrix, currently 24 tracks. At most six run at once. Each verifies the archive before testing in its own browser profile with disposable data. The aggregate job checks the expected cases against the receipts. Skipped, blocked or missing cases do not pass.

**Check the separate Exact ZIP job too.** It runs outside the aggregate and includes [same-ID upgrades from v0.4.0, v0.5.0 and v0.6.0](../tests/acceptance/README.md#same-id-upgrades-from-v040-v050-and-v060). Require both results for the same candidate before approving the ZIP.

**Upgrade contract:** `fit-upgrade` downloads the actual published v0.1.0 install ZIP and checks its pinned SHA-256 (`94ba3b6e…5581d`, full value in [the v0.1.0 release](https://github.com/K0g1/Excalidraw-Revamped/releases/tag/v0.1.0)). It loads the old unpacked folder, creates disposable workspace state and draws against real disk files, replaces only the extension files at the *same absolute path*, and reloads the installed extension. A fresh profile, a fixture initialized directly in v0.2.0, a different extension ID, or a changed old archive is not an upgrade pass. `fit-updates` tests the private-unpacked distribution; it cannot certify Chrome Web Store signing or delivery.

Normal `main`, pull-request, and `candidate/*` validation runs request every track. A dedicated diagnostic branch such as `proof/organize` runs **only** the named track; multiple known tracks can be joined with `+`. Its receipt says `full_matrix: false`. A focused recheck is not a full-suite pass. Compare an identical ZIP digest and cite both commits/runs when combining prior evidence with a corrected test.

**PDF build:** [The dependency recipe](../pdf-renderer-deps/README.md) downloads the exact published PDF.js tarball, verifies its SHA-512 before extraction and writes only the selected Mozilla runtime and licenses. The packager checks all 196 asset hashes against its separately pinned inventory, rejecting missing, changed or extra files. To build offline, supply the same verified tarball to `python3 pdf-renderer-deps/build.py --archive /path/to/pdfjs-dist-6.5.438.tgz`. The runtime is included in the install ZIP, never fetched from a CDN at use time. On a Mac without `sha256sum`, use `shasum -a 256 -c CONTENTS.sha256` in the same directory.

**PDF acceptance:** [19 required observations](../tests/acceptance/pdf-contract.json) are collected in three independent disposable Linux Chromium profiles. `pdf-upgrade` starts from a deterministic reconstruction of the exact [internal v0.2.0 C7 commit](https://github.com/K0g1/Excalidraw-Revamped/commit/305fb6a348f349dbaa6c41a867fc52ac032e8efe), verified against the independently recorded ZIP SHA-256. C7 was never released. `fit-upgrade` separately retains the longer v0.1.0-to-current route. No run on a more recent version, fresh install or different source archive stands in for either.

**Organize and scale:** `map-interaction` exercises the live command entry points on both canvases and checks durable edits and native Undo/Redo. The two separate upgrade jobs check the published v0.1.0 ZIP and the pinned internal C7 candidate; the published upgrade is required and the internal C7 test does not represent another user release. The build also runs independent [corpus](../tests/acceptance/map-corpus.cjs), [fuzz](../tests/acceptance/map-fuzz.cjs), and [metamorphic](../tests/acceptance/map-metamorphic.cjs) checks against the engine extracted from the candidate ZIP. Those geometry checks cannot replace the installed-browser checks. See each Actions job for observed results.
