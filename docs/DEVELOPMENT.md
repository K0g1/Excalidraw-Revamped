# Build and verify

The installable is a Manifest V3 extension, not a separate web app. The primary canvas is the editor hosted at `https://excalidraw.com/`. It changes independently of this repository; a passing mocked test does not establish live compatibility.

## Build from source

Use a supported Node.js 22 release with npm and Python 3.10 or later. From the repository root:

```sh
npm ci --prefix editor-deps --ignore-scripts --no-audit --no-fund
node editor-deps/build.mjs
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
| `extension/workspace*.js`, `workspace-picker.*` | User-initiated folder selection, persistent extension-owned handles, local file operations, revision checks, and recovery. |
| `extension/keyboard.js` | Context-sensitive command routing and motion. Default bindings and exceptions are in the [Windows](SHORTCUTS-WINDOWS.md) and [Mac](SHORTCUTS-MAC.md) references; per-command evidence is in the [coverage CSV](keyboard-coverage.csv). |
| `extension/app.js`, `ui-theme.js`, `styles.css` | Workspace layout, onboarding, accessible controls, and carefully scoped page styling. |
| `editor-deps/`, `extension/editor-pane.html`, generated `extension/editor-vendor/` | The separately packaged, locally served official editor used for split view. |
| `tests/`, `scripts/`, `.github/workflows/` | Automated checks, browser acceptance, deterministic packaging, and a two-step release. |

## Live acceptance

Run the project’s [browser suite](../tests/acceptance/README.md) against a **temporary profile and an empty temporary folder**. Do not use your normal Chrome profile, existing drawings, or a live collaboration room. The suite loads the unpacked contents of the actual ZIP into headed Chromium and opens the production website. Acceptance evidence must distinguish a real pass, a fixture-only result, and an unavailable check. Software-rendered cloud frame times do not establish performance on a particular laptop display.

The **Validate extension** GitHub Actions workflow runs on `main` and `candidate/**` branches. It has read-only repository access and attaches only the allowed JSON, screenshots, and checksum. It doesn't upload browser profiles, traces, network captures, or credentials.

## Release procedure

1. Push source and docs **without** a release request. Run the build and independent live audit, review its evidence, and resolve blocking findings. Keep unknowns in the release notes rather than claiming coverage.
2. Record the tested SHA-256 and version in the versioned release notes. With the owner’s release approval, add or replace `.github/release-request.json` in a **separate** commit on `main`, using exactly `version` and `archive_sha256` keys. Use the full digest of the audited ZIP. A normal source commit or a tag alone does not release anything.
3. **Publish approved Chrome ZIP** independently rebuilds from the pinned dependencies, repeats checks, and refuses a mismatched digest. A separate, short-lived `contents: write` job creates a draft on that commit, downloads the ZIP and checksum from the draft, checks them against the approved bytes, and only then publishes the beta as a GitHub **Pre-release**, not the latest stable release. The job downloads both published assets again and verifies the digest and tag. Offline publication tests also simulate wrong tags, preexisting releases, and altered draft or published downloads without calling GitHub. The workflow does not overwrite existing releases or retarget tags. `workflow_dispatch` can retry the same gate; it does not skip the hash check.
4. Check the release URL, tag/commit, downloaded archive’s SHA, and asset names. If an interrupted run left a draft, inspect it instead of deleting, overwriting, or silently publishing it. A tag or GitHub’s automatic source archive by itself is not a release deliverable.

If the repository does not allow workflow changes or Actions, a maintainer can use the authenticated GitHub **Draft a new release** UI: choose the independently checked commit, attach the tested ZIP and checksum, review the resulting draft assets, and publish. Do not enable new workflows, change repository visibility, or broaden account permissions merely to make a release.

The distribution includes `editor-vendor/THIRD-PARTY-NOTICES.txt` and separate notices under `editor-vendor/notices/`. The source copies for Excalidraw and the bundled fonts are under [`editor-deps/notices/`](../editor-deps/notices/). These notices apply to their respective third-party material, not as a blanket license for this repository.

**Early test builds:** An unreleased candidate could misplace the dot in generated duplicate or recovery filenames, making a present file invisible to the board explorer. Current builds keep the entire `.excalidraw` suffix and never rename old files automatically. If you ran that candidate and see a file ending `)excalidraw`, back it up and give it an unused name ending `.excalidraw` in your file manager. Do not overwrite the original board.

**Installed tests in CI:** The build job produces one ZIP and checks its digest. Ten separate Linux VMs each download those bytes and run one native Chrome scenario on live Excalidraw, using their own desktop, browser profile, OS picker and temporary files. An eleventh VM checks the reusable keyboard components with real extension storage. At most three VMs run these checks at once. The final step compares all reported hashes and expected checks; a skipped, blocked or missing case does not count as a pass.

Normal `main`, pull-request, and `candidate/*` validation runs request every track. A dedicated diagnostic branch such as `proof/organize` runs **only** the named track; multiple known tracks can be joined with `+`. Its receipt says `full_matrix: false`. A focused recheck is not a full-suite pass. Compare an identical ZIP digest and cite both commits/runs when combining prior evidence with a corrected test.
