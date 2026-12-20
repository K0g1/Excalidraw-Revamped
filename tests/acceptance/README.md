# Independent acceptance tests

Run against a *disposable* Chrome for Testing profile, not a personal profile. All folders, board content, and downloaded files are generated for the test. Do not select a real workspace. The extension is loaded unpacked from the output of the release build, not injected into a patched copy of Excalidraw. Tests that use a stand-in or an origin-private filesystem do **not** establish correct disk writes or live integration.

## Release gates

| Area | Observable acceptance evidence |
|---|---|
| Installation and onboarding | Production ZIP unpacks to loadable MV3; cold launch on `https://excalidraw.com/` shows the real native canvas plus onboarding. All onboarding actions reachable by keyboard; folder selection is opt-in and cancel is nondestructive. |
| Keyboard parity | Compare each documented Blankpaper gesture and applicable context to the primary source. Test creation, focus, connection, selection, movement, size, style and navigation; separate intentional extensions or unsupported keys. |
| Motion and input | Four perpendicular arrow pairs produce both expected axes and sensible normalized speed. Key-up halts motion and releasing one key preserves the other. Form fields, contenteditable, native dialogs and IME keep their normal keys. |
| Preferences | Searching commands, conflict detection, binding replacement and reset work; reload retains the committed binding; native keyboard/undo still work where not claimed. |
| Workspace and privacy | Real folder selection isolated to extension origin; a fresh page's own IndexedDB has no extension directory handles or file index. Host does not receive workspace directory, names of other notes or inactive scene bodies. The scene the user explicitly opens is rendered by the host editor. |
| Explorer | Create multiple nested folders and boards; rename, duplicate, move, multiselect, context menus, drag/drop, sort/search, favorites and templates operate on the expected files. No overwritten originals; deleting is recoverable or explicitly confirmed. |
| Workspace and tabs | Switch real folders, pin and reorder tabs, reload session, open two notes in separate panes, resize and focus panes, edit each; independent disk output proves edits cannot leak across notes. |
| Saving and recovery | Change drawing, wait for debounce and parse actual on-disk `.excalidraw` content. Reload, externally modify file, edit while dirty, revoke permission or cancel: alternate data must survive, no silent overwrite. Import result in pristine unmodified Excalidraw, including image blobs. |
| Promos and design | Functional toolbar/menu, canvas and share/export controls remain usable; only promotional CTA hidden after page load, theme change, navigation and rerender. Check light/dark/screenshots, clipped labels, focus indicators, responsive layout, pause/off/reduced-motion. |
| Scope and compatibility | Non-site pages, unrelated inputs, and externally shared/collaborative scenes remain unmodified. Degrading host API must keep native editor usable and not overwrite disk. |
| Performance | Synthetic directory of 1,000 `.excalidraw` files plus large synthetic scene. Record directory-list/search/open times, frame intervals under keyboard motion, viewport, renderer and browser. No desktop-GPU/120 Hz claim from CI or software rendering. |

Record individual passes, failures and skips. A source-level check or screenshot is not a substitute for performing an action. External service failures (DNS, denied API, auth, an official source that does not enumerate all shortcuts) are reported, not scored as passes.

## PDF acceptance

Three separate tracks install a single candidate ZIP with the same digest. See [the explicit case list](pdf-contract.json) and [the driver](pdf-live.py). Run `python pdf-live.py --track capture|files|upgrade --zip PATH --version VERSION --evidence DIRECTORY` from this directory in the disposable, headed Linux desktop environment used by CI. For upgrade, also supply `--old-zip PATH --old-sha256 DIGEST` for the exact internal C7 v0.2.0 candidate (not a release). The independent fit-upgrade track still installs the published v0.1.0 ZIP. The test never uses a user PDF. The generated test PDF, arbitrary files, profile, workspace and packager tarball are not release assets.

## Organize and scale acceptance

Run `python map-installed.py --track interaction --zip PATH --version VERSION --evidence DIRECTORY` on its own hosted, headed test desktop. Run `--track upgrade` with `--old-version`, `--old-zip`, and `--old-sha256` in another fresh Linux Chromium profile. One job upgrades from the actual published v0.1.0 ZIP; the other tests the pinned internal C7 candidate as a supplement. The driver reuses the adjacent native picker and fit support, not a fixture authorization bypass. See the [case inventory](map-contract.json). Separately, the pure layout oracles examine only synthetic inputs and returned geometry, not native rendering.

### v0.8.0 interaction checks

The installed interaction track runs six additional workflows in disposable Chromium profiles against the same checked ZIP. It requires at least 13 Organize/palette checks, three keyboard-move checks, nine connected-image checks, 20 lasso checks, 14 adaptive paper checks and 22 file-browser checks. The folder-test data lives in a disposable origin-private file system. See `runtime.installedSynthetic…Workflow` in the evidence for each gate. A single skipped workflow, wrong version or failed assertion is not a pass.

The same scripts can run locally without `--installed` as a faster packaged-editor check with synthetic Chrome transport. This verifies native drawing interactions, not extension installation, service-worker startup, real file permissions or an upgrade from a published ZIP. Keep those two kinds of evidence separate.

## Same-ID upgrades from v0.4.0, v0.5.0 and v0.6.0

The native **Exact ZIP / camera, keyboard and motion** job also runs [the unpacked upgrade tests](v05-upgrade.py). Its first invocation checks v0.4.0. The hosted v0.5.0 invocation checks both v0.5.0 and v0.6.0 in separate disposable profiles. The latter fetches the public v0.6.0 ZIP over HTTPS and checks its pinned SHA-256 before extraction. A failed or missing baseline fails the job.

The v0.6.0 test enables live fitting through the old checkbox and turns off animations. It replaces the unpacked files in place, reloads the existing card in Chrome, then checks the extension ID, saved settings, selected radio button, workspace, tabs, camera and four file hashes. A real rectangle edit must autosave only to the resumed board. This test uses the packaged editor and an origin-private workspace, not a native folder picker or a Web Store update.

To run only v0.6.0 locally, set `EXR_UPGRADE_FROM=0.6.0`, `EXR_V06_ZIP` to the downloaded baseline and `EXR_BROWSER` to a full Chromium executable. Set `EXR_ZIP`, `EXR_VERSION` and `EXR_DIGEST` to the candidate archive path, version and SHA-256, and `RUNNER_TEMP` to a disposable directory. Run `python3 tests/acceptance/v05-upgrade.py` from the repository root. The v0.6.0 receipt is `v06-upgrade-evidence/from-0.6.0.json` under that directory. The two older receipts keep their existing paths.

## v0.7.0 feature workflow

From the repository root, after building the ZIP, use a full extension-capable Chromium binary:

```sh
python3 tests/acceptance/v07-workflow.py --installed --browser "$CHROME_BIN" \
  --zip dist/excalidraw-revamped-v0.7.0.zip --digest "$(cut -d' ' -f1 dist/SHA256SUMS.txt)" \
  --out /tmp/revamped-v07-check
```

This checks the digest before loading a fresh profile. It turns slides, finds text on nonadjacent pages, crops a result, inspects the exported drawing, reloads, and reopens the source region. It also creates a map, inserts a shape, verifies Undo/Redo and saved bindings, then searches for a label on the closed board. Only synthetic files and a local test host are used. Neither mode tests the OS folder picker or a live site.

Omit `--installed` for an offline component run with the packaged worker and simulated Chrome messaging. A component result does not prove installation. In the hosted Exact ZIP job, the installed workspace-resume entry point runs this workflow and the separate folder search suite for v0.7.0 and v0.8.0. Pass `--version 0.8.0` to test the newer ZIP manually. These checks each use a fresh temporary profile.


## v0.8.0 Organize and fill workflow

The [map workflow](v08-map-workflow.py) runs against the packaged editor in a disposable profile. It exercises both color cycles, current and dragged labels, imported long captions, native Undo/Redo, local selection scope, OPFS save and reopening. The exact-ZIP map interaction track calls this script separately with `--installed` for v0.8.0. The [scale probe](v08-organize-scale.py) records timing and images on generated boards. It is an additional local check, not a required hosted track. For commands and limitations, see [the development guide](../../docs/DEVELOPMENT.md#test-the-map-tools).

## Split graph navigation and labelled Fit

The installed [graph navigation test](v081-gestures.py) frames one graph in each pane, checks one trusted canvas click for each starting selection, and sends real keys without sleeps between rapid strokes. It exercises forward, reverse, alternating and custom keys in each pane; the other pane must keep its selection and drawing. A separate off-screen target in each pane must be selected **and** brought fully into view by the two Tab strokes. No test camera update is allowed after sending these strokes.

The [labelled Fit test](v081-labeled-resize.py) and the graph test use the measured, unemulated Mac window for split input. Their receipts distinguish the browser's visible bounds, the iframe's box, where the cursor actually moved, and the one button-down/up pair. A stale position, hidden target or wrongly routed event fails the check; the driver never retries a click. The live native input canvas is distinct from its static paint sibling. A negative overlay witness must refuse a click without delivering pointer input before the same lane selects the first graph node through the real interactive canvas. The [input-guard unit tests](../test_v081_split_input.py) cover those failure modes without claiming to exercise macOS. Physical Command+Control arrow defaults and preserved remaps still require the separate fresh-install and upgrade HID jobs.
