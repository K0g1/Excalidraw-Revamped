# Verification notes

## v0.8.1: Workspace Studio acceptance

The v0.8.1 release gate includes the v0.8 feature matrix, not only the new settings UI. The exact-package **Workspace studio** jobs cover a fresh install, same-ID update from the stock v0.8.0 ZIP, scope-limited settings backups, two shortcut slots, real shape/arrow labeling, graph traversal, identity preservation, undo, native marquee selection and Zen. The machine-readable receipts distinguish a failed test from a blocked browser launch. The headed Playwright lane exercises the editor on macOS; the separate Quartz input lane checks whether each Command + Control arrow reaches Chrome’s editor in an actual runner window. Results apply to the tested browser and OS, not a personal keyboard or every system shortcut.

The **Held Command branches** jobs run the same synthetic Mac boards against two independent input paths. One uses trusted browser input; the other uses the runner’s real desktop keyboard event path. Both compare the staged overlay against the original drawing and saved file, then verify that releasing Command creates one undoable set of reciprocal connections. The split test edits and undoes in the second pane while checking the first pane stays unchanged. Keyboard repeats, Escape, tab blur and the immediate connector-first shortcut have separate checks. The rapid-gesture check sends two complete Command holds without waiting for a paint between them, then verifies a two-link chain and two distinct native Undo/Redo steps. A separate pinned-engine check shows exactly when the native scene assigns ordering information to the two new elements; a later edit to the same object must not be treated as part of that initial write. A screenshot of a pending outline by itself is not evidence that Undo or autosave works. The Mac browser-input job also stages 32 individual taps against 2,400- and 10,000-object boards. It checks the saved drawing before and after release, records frame intervals and process CPU counters where available, and measures a deliberately mostly off-screen workload. It does not measure display scanout, GPU power, or the time needed to paint 10,000 visible objects.

The [split-opening test](../tests/acceptance/split-opening.py) deliberately delays the new editor and the selected file separately. Real clicks and drags must not reach the unbound canvas or pass through it to the other board. After the file opens, the first rectangle must save to the correct file. Continuing a sentence or searching Settings during the delay must not lose focus. Canceling an opening must isolate any late response from a later pane. This test uses the packaged editor in Chromium and disposable browser storage; the separate installed split journey checks both files in an actual folder.

Independent image-memory checks alternate a 2-megapixel picture and a crop of that picture. The tests compare the stock release, the candidate with the magnifier disabled, and the candidate with it enabled. Separate controls minimize preview pixel reads or sample the ordinary canvas instead. Look at ordinary idle memory before the synthetic memory-pressure result: if Chrome gives memory back under pressure, that does not mean the feature had no cost before then. The tests also record whether a preview frame or live drawing object remains after deselection.

The resource comparison repeats the same 2,400-shape fixture with the stock release and candidate on the same runner. A JavaScript callback microbenchmark only measures that callback; it is not an app FPS number. Hardware GPU/battery use, trackpad behavior and screen refresh should be checked on a physical device.

The installed selection-magnifier journeys cover both a pinned native editor and the current hosted editor. They draw from synthetic boards, drive real pointer and keyboard input, compare magnified text clicks with the native text control, and check saved text. Read the workflow’s receipts for exact browser, package and OS details; a source-only unit test is not a substitute for those results.

## v0.8.0: layout, shape shortcuts and workspace controls

The 26,753,024-byte local installer has SHA-256 `74db9cc42b1ead6b0116d5e82b8dad9c47863cafde8e65fc8670282e1dead4f5`. A second package build matched byte for byte.

### What the browser tests covered

The unpacked editor ran in headless Chromium with a disposable workspace and a simulated extension host. Seven suites passed 121 checks. They cover the two color cycles, labeled arrows, moving a connected shape past its neighbor, connected pictures and PDF crops, box and lasso selection, graph and dot paper, and sorting, pinning, styling, reordering and moving folders. A held connector drag tests the autosave boundary. In the keyboard matrix, a desktop mouse drag supplies the reference for where each tip should land.

The same build passed 11 compatibility checks against the previous workflow and four checks across three browser file-system cases. Eight additional stress boards exercised Organize, a second click and Undo/Redo. The largest had 1,140 shapes, 1,524 arrows and 508 captions. It finished with straight links throughout. In that run, the layout worker took 2.3 seconds and the 95th-percentile frame interval was 16.7 ms. The longest frame took 1117 ms. Applying a large result can still pause the editor, especially with the whole drawing visible. Select a smaller branch when that matters.

A visual review of an earlier build caught a captioned link cutting across a thick arrowhead on a 149-shape drawing. [The regression test](../tests/organize-weighted.test.cjs) reduces the same problem to eight shapes. On the original fixture, the revised route cleared the arrowhead by tilting the middle segment around the caption. No shapes moved between the two builds, and the other 221 links kept their routes. Dense layouts can still have crossings and close calls.

These are component checks. They don't prove that a browser granted access to a real folder, that an unpacked extension loaded through Chrome’s extension manager or that macOS accepted the physical Option key. For installed desktop coverage, check the [validation workflow](../.github/workflows/check.yml) on the same commit and compare its installer digest with your download.

### Layout checks

The packaged layout engine passed 16 geometry fixtures and 48 randomized cases. The [benchmark guide](../tests/training/README.md) distinguishes the generated corpus from the subset actually run, and the first measurements from later regression runs. Geometry checks catch overlaps, broken bindings and confusing detours. They don't guarantee a crossing-free drawing or a layout that matches every reader's preferred order. Dense graphs can still need manual work.

## v0.6.0: weighted layouts, shorter connections, and physical split panes

The 26,330,291-byte local installation archive has SHA-256 `7f546bd3c4895a928f7575ed3bcf2f0432ca80f0eb0ce5b76ffa07bbdc358f5f`. Two isolated source builds produced the same bytes. The local check passed 225 JavaScript and 32 Python tests. In the [gallery board](media/organized-board.png), Organize reduced arrow crossings from eight to one without overlapping nodes. Sixteen of seventeen links remained straight.

The local native-renderer tests use ordinary synthetic boards, a disposable workspace, and the packaged Excalidraw editor. They check the actual toolbar commands, keyboard shortcuts and native Undo/Redo. The PDF test checks trusted cross-frame crop drops on both sides, with pan and zoom applied. The live-fit test edits Unicode and multiline labels in rectangles, ellipses and diamonds and compares the final geometry with a manual Fit.

On one synthetic 2,002-element board, four live-fit typing passes (off/on/on/off) measured a 16.7 ms median frame interval in all four. The 95th-percentile input-to-next-frame times were 14.6, 15.0, 16.2 and 14.8 ms. Two frame gaps exceeded 50 ms across the four passes. This is a short cloud software-rendered sample, not a hardware refresh-rate claim or a universal performance bound.

The geometry suite exercises overlapping nodes, cycles, obstacles, typography, repeated actions and source-order invariance. It is a bounded heuristic: a hand-placed solution may be better, and the tool can leave an unsafe or unsupported case unchanged. For the published archive, check the [exact-ZIP compatibility runs](https://github.com/K0g1/Excalidraw-Revamped/actions/workflows/check.yml) and its release checksum; local renderer fixtures alone do not certify a live-site or physical OS integration.

## v0.5.0: camera, keyboard, and workspace polish

The **26,286,779-byte** install archive used in both runs has SHA-256 **4f803045526c6b1f829c60f3ad6535838d66e0942a58452c2d4e860d550dc9a7**. Two clean source builds and the independently built CI archive were byte-identical.

- [Compatibility matrix](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48755684448): **172 checks in 24 tracks** passed. An additional job in that run stopped during browser dependency setup before it tested the extension.
- [Extra browser proof on the same ZIP](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48756123559): all 18 installed-extension cases and all five same-ID v0.4 upgrade cases passed. This run also checked installed camera/reload and continuous autosave, plus nine native keyboard and 13 motion scenarios. The rerun changed only the CI setup.
- Offline checks: **204 JavaScript tests and 32 Python tests** passed.

The browser tests use Linux Chromium, disposable workspaces, and synthetic files. The short cloud frame samples do not establish a physical display refresh rate or guarantee that every drawing will scroll without a pause.

## v0.4.0: workspace, Organize, ordered arrows, exports and palettes

All **24 installed Chromium tracks and 172 named cases passed** in the [hosted run](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48738410701). The Linux desktop tests installed the **26,249,592-byte** archive with SHA-256 `b288c4f5b07ae74253b5c5e0cea9b59c17228dde1ea66072d44b223ee37845b4`. [Per-track evidence](../tests/acceptance/evidence/release-0.4.0.json).

The suite reused the published v0.3.0 install directory, Chrome profile and extension ID, then verified existing files and settings and an edit to the restored board. It separately checked real disk saves and folder rename failure, ordered arrows and Undo, selected-only and repeat layout, export bytes in both panes, and palette changes in light and dark mode. It is not native macOS/Windows certification.

On 16 additional synthetic diagrams, median nearest-box spacing rose from 19 to 32 canvas units while median layout area fell about 10%. Straight arrows rose from 293 to 295 of 298; unrelated crossings went from seven to six. Some shapes and arrows cannot be safely moved without a wider selection. No global optimum or universally crossing-free layout is claimed.


## Cumulative v0.3.0: Organize, fit and scale, PDF crops, and folder imports

The released ZIP is **26,172,251 bytes** with SHA-256 `787e2033c46f40e8341c3cd8a54aad1948004648a29de86d74fa1f4e6b336901`. All **20 installed tracks and 146 named cases passed** across three immutable runs that built byte-identical archives. [Per-track evidence (JSON)](../tests/acceptance/evidence/release-0.3.0.json).

- [Cumulative run](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48674043368): all 17 original, Fit/update and PDF tracks passed. Three Map checks in this run were red; this is not an all-green full matrix.
- [Focused Map upgrade rerun](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48674800898): both Map upgrade tracks passed with a real published v0.1.0 install and the supplemental internal C7 archive. The interaction check in this run was still red.
- [Final Map interaction retest](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48676609081): all ten interaction cases passed, including the native second pane, saved curved routes after reopening the file, one-step Undo/Redo with proportional resize and both stale-layout cancellation guards. The settled left scene, raw file bytes and file modification time stayed unchanged during right-pane edits.

These fixes changed the verification harness and synthetic fixtures, not the installation ZIP. The same digest was checked on the build job and every selected VM. They do not establish native Finder, a one-click private ZIP install, or a global optimum for every graph.

The [release workflow](../.github/workflows/check.yml) adds six independent Linux desktop Chromium tracks to the fourteen below. [The PDF acceptance contract](../tests/acceptance/pdf-contract.json) covers the final installed ZIP on the live site: trusted crop drops, embedded pixels in a real file and clean Excalidraw, nested folder imports, and preserving a seeded workspace when upgrading the exact internal C7 candidate. C7 was not a release. The required real published upgrade starts with v0.1.0 in its own dedicated track. Component tests, screenshots and the test plan alone do not prove these installed workflows passed. Inspect the exact [Actions run and recorded archive hash](https://github.com/K0g1/Excalidraw-Revamped/actions/workflows/check.yml) for a given build. No native Finder integration, macOS/Windows certification or Chrome Web Store update is claimed.

The [Organize and scale acceptance contract](../tests/acceptance/map-contract.json) separately checks interactions in the primary and secondary native editors, same-folder upgrade behavior, and retention of older shortcut preferences. Offline corpus and fuzz checks can catch overlaps, incorrect endpoints, or unintended mutations; they do not prove an installed renderer’s shape, zoom and autosave behavior. The workflow records test scope, version, and SHA-256 for each exact candidate.

## Internal v0.2.0 candidate: fit, updates, and upgrade compatibility

At C7 the [fourteen-track workflow](../.github/workflows/check.yml) retains all eleven v0.1.0 tracks. Its three new tracks have an explicit [case inventory](../tests/acceptance/fit-upgrade-contract.json). The installed geometry test exercises both native canvases, real disk saves, settings, cold/offscreen label fonts, Undo and Redo. The upgrade test starts with the published v0.1.0 ZIP, not v0.2.0 fixtures, and reloads the new program from the same installed folder. The update test distinguishes the private ZIP workflow from a Chrome-managed update. These are test requirements, not a blanket claim that all platforms or release channels were exercised. See the [Actions runs](https://github.com/K0g1/Excalidraw-Revamped/actions/workflows/check.yml) for exact commits and outcomes.

The repository ships an unpacked private ZIP. The suite cannot demonstrate one-click installation of an unpacked ZIP, nor does it represent a Chrome Web Store install, a native Windows or Mac test, or a guarantee that Chrome will remember a folder permission indefinitely. The older release evidence below applies only to its own archive.

## Working beta: v0.1.0

[Download the per-feature evidence (JSON)](../tests/acceptance/evidence/release-0.1.0.json). It lists the tested archive, individual GitHub jobs, and their exact scope.

The reviewed installation ZIP is **21,331,582 bytes**. Its SHA-256 is `94ba3b6ee72f2be35f060b7308adbc0c9a760c7d76ce1e8da8e6e3a31aa5581d`. A checkout, a CI screenshot, or GitHub’s generated source archive is not the extension ZIP.

- [Full 11-VM run · C10](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48468777699) rebuilt the ZIP from commit `37d39d225d135dc1b99675ccb675902bdbf915c3`. Ten VM tracks passed. The remaining organize track verified physical drag, duplication, move, local trash and restoration, but its folder-rename test read the filesystem before the old name had disappeared. The full run is **red**, not an all-green matrix.
- [Focused organizer proof · C11](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48469430961) rebuilt byte-identical ZIP content from `ed214939b89e175330581cf6e39bd12f18a1eceb`. All **11 organizer checks passed**, including settled source removal, creating and editing a board inside a new folder, renaming that file without changing its bytes, and keeping the renamed tab linked. This is an organize-only run, **not** a second full matrix.
- Both used disposable folders in headed Chromium 141 on Linux. The release rebuild separately compares its SHA against the reviewed bytes; the publisher downloads the draft and the published asset and verifies each copy. No blanket performance, macOS/Windows certification, or complete Blankpaper keyboard parity is claimed.

| Verified workflow | Evidence |
| :--- | :--- |
| Two different editable boards, independent saves and divider resizing | [Dedicated split VM](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48468777699/job/148887602612). The original left and right files received disjoint changes. Both keyboard and pointer resizing affected measured pane geometry. |
| Drawing portability | [Rich drawing VM](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48468777699/job/148887602718). Embedded PNG plus a sticky note and its bound text survived a physical save and a clean import in unmodified Excalidraw. |
| Disk conflicts, permissions and workspaces | [External edit](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48468777699/job/148887602586) · [read-only recovery](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48468777699/job/148887602632) · [two real folders](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48468777699/job/148887602616) · [close and reconnect](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48468777699/job/148887602644). Conflict recovery kept the external original intact and saved a separate drawing. |
| File explorer, templates, and reversible trash | [Organizer on the same binary](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48469430961/job/148889737932) used real folders and file bytes, not a mock filesystem. |
| Component library and keyboard settings | [Focused component VM](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48468777699/job/148887602563) exercised native file selection plus real Chrome extension storage. [Installed basic controls](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48468777699/job/148887602639) tested the actual ZIP’s shortcuts and settings. |
| Scope of the host’s access | The mounted checks on the native VMs found no directory handles or inactive workspace metadata in the ordinary page or same-origin test iframe. An opened drawing itself remains visible to the editor. |

![An installed split workspace with different test rectangles in Alpha and Beta, saved to their separate local files.](media/installed-split.png)

*Synthetic QA drawings, real disk files. The highlighted divider is the one the keyboard test moved.*

## Lower-level evidence and limits

A source test, a component mounted in a real browser, and a real installation are different things. Only the last tests Chrome's extension permissions and native folder picker together. The [command matrix](keyboard-coverage.csv) separates extension and host commands from reference-only commands and browser or OS reservations. A listed or remappable command is not necessarily a separately tested command. Here is what the evidence below covers.

| Evidence | What it establishes | What it does not establish |
| :--- | :--- | :--- |
| [Editor component checks](../tests/editor-evidence.json) | A disposable live Excalidraw session could load and export a synthetic drawing with an image, select and move elements, undo/redo, and keep two native renderers independent. | It was not the final installed ZIP and did not test the native workspace picker. |
| [Keyboard component checks](../tests/acceptance/evidence/live-keyboard-components.json) | Six trusted-input checks ran the real editor and shortcut components, including naming, importing and removing a reusable component. | This receipt used a synthetic storage adapter, not Chrome’s extension storage or the native folder picker. |
| [Storage component checks](../tests/workspace-evidence.json) | Local transactions, conflicts, interrupted writes, recovery, and scoped metadata were exercised on generated data. In Chromium’s origin-private filesystem, one 2,000-board test measured 85 ms to list, 76 ms for cold search, and 1 ms for warm search. | Origin-private browser storage does not exercise the OS directory chooser. One machine's timings are not a guarantee. |
| [Visual examples](media/workspace-light.png) · [dark mode](media/workspace-dark.png) | Real workspace UI shown on the live Excalidraw canvas with synthetic files. The native Share control remains visible in both themes. | The storage adapter in these screenshots was a fixture. Screenshots prove neither physical-disk writes nor full keyboard parity. |
| [Independent acceptance procedure](../tests/acceptance/README.md) | Defines the installed, exact-ZIP release checks, including a disposable physical workspace, genuine keyboard input and a clean reopening in unmodified Excalidraw. | A written procedure alone is not a passing test result. |

Source-only and offline runs can execute the deterministic unit and packaging checks described in [Build and verify](DEVELOPMENT.md). See [Actions](https://github.com/K0g1/Excalidraw-Revamped/actions/workflows/check.yml) for the result of a particular commit; a canceled, skipped, or red run does not establish live compatibility.

<details>
<summary>Earlier private test runs: what failed and what changed</summary>


[GitHub Actions run 48461311500](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48461311500) rebuilt the candidate from commit `374272c4aec3a4cebf69d6bf7e21827f0b9f0ca5`. Its ZIP digest matched the local build. The native canvas, unpacked installation/onboarding, initial origin boundary, and searchable shortcut reference passed in headed Chromium. The test stopped waiting for the extension-owned picker tab; that run did **not** prove disk writes or yield a release. [Sanitized record](../tests/acceptance/evidence/first-installed-run.json).

[Second candidate](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48462070227): the extension’s picker tab opened, but the driver did not complete the operating-system chooser. [Third candidate](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48462877523): Chromium’s native Linux folder window really appeared; the driver stopped because its title was not one of the expected chooser labels. Neither is evidence of a physical-disk save.

[Fourth candidate](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48463482811): Chrome selected the disposable folder and asked whether Excalidraw Revamped could edit its files. The driver stopped at that browser-owned permission prompt, so no write was claimed. The installed shortcut conflict/remap/reload/reset test passed. Its exact candidate ZIP was `7aac38828887831c5407beae1aed7b3a987d52fa7b971c895f5f422a37cc1b3e`.

[Fifth installed attempt](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48464271035): Chrome accepted the folder and the workspace showed its correct name, but its read/write grant was lost when the picker closed. The live sidebar requested reconnection instead of displaying the folder. This exposed an actual session-lifetime issue. [Six separate reusable-component checks](../tests/acceptance/evidence/installed-keyboard-components.json) passed in real Chrome extension storage on the same run. [Sanitized folder-session result](../tests/acceptance/evidence/native-folder-session-failure.json). Neither the original file nor a second pane was counted as saved.

[Permission-lifetime repair](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48465079133): the updated extension retained the visible **Workspace access** tab and the selected folder listed its fixture files. Chrome reported real read and write permission in both the workspace worker and the companion. The OS identified Excalidraw as foreground, but the harness’s DOM-visibility assertion disagreed and stopped. No physical save was counted in this run.

[First exact-ZIP physical save](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48465496185): 17 of 27 full-installation cases reported success. Independently confirmed cases included a verified change to real file bytes, selection in the OS, return to the source tab, and privacy checks after mounting. One 1,000-file search took 382 ms including trusted input and accessibility polling. The large-scene check is excluded from performance evidence: a recovery dialog meant it could sample frames without proving that the intended drawing was on the canvas. Split independent writes, rich file round-trip, and several recovery and workspace cases still failed, so this was not a release verdict.

[Split-disk evidence from the following run](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48466557509): separate rectangles were written into both original board files. The combined split check still failed: clicking the divider did not focus it, so arrow keys left the pane widths unchanged. Subsequent native-permission prompts in the shared-desktop test run also stopped before completion. These are not full split-UI or recovery passes.

[First fully isolated VM matrix](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48467798248): disjoint edits reached the original files in both panes, and both keyboard and pointer resizing passed. A saved drawing with an embedded PNG, sticky note and bound text reopened intact in unmodified Excalidraw. Closing the access tab and reconnecting, actual read-only file recovery, and native multiselect drag all passed. The dedicated performance VM verified the intended 1,500-element scene before timing: 635 ms to open it, and 388 ms to search 1,000 real synthetic files at 1440 × 940. After the correct board was open and idle, 44 requestAnimationFrame intervals had a 16.7 ms p95. This short software-Chromium sample does not measure presented FPS, smoothness while dragging, or a hardware refresh-rate guarantee. External-change recovery, two file-organization cases, switching workspaces, and part of the separate keyboard component suite remained red; an install beta was still withheld.

</details>
