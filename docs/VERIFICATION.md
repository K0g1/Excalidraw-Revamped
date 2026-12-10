# Verification notes

A source test, a component mounted in a real browser, and a real installation are different things. Only the last tests Chrome's extension permissions and native folder picker together. The [command matrix](keyboard-coverage.csv) has 206 entries: 175 extension/host commands, 21 reference-only commands and 10 browser/OS reservations. A listed or remappable command is not necessarily a separately tested command. Here is what the evidence below covers.

| Evidence | What it establishes | What it does not establish |
| :--- | :--- | :--- |
| [Editor component checks](../tests/editor-evidence.json) | A disposable live Excalidraw session could load and export a synthetic drawing with an image, select and move elements, undo/redo, and keep two native renderers independent. | It was not the final installed ZIP and did not test the native workspace picker. |
| [Keyboard component checks](../tests/acceptance/evidence/live-keyboard-components.json) | Six trusted-input checks ran the real editor and shortcut components, including naming, importing and removing a reusable component. | This receipt used a synthetic storage adapter, not Chrome’s extension storage or the native folder picker. |
| [Storage component checks](../tests/workspace-evidence.json) | Local transactions, conflicts, interrupted writes, recovery, and scoped metadata were exercised on generated data. In Chromium’s origin-private filesystem, one 2,000-board test measured 91 ms to list, 113 ms for cold search, and 1 ms for warm search. | Origin-private browser storage does not exercise the OS directory chooser. One machine's timings are not a guarantee. |
| [Visual examples](media/workspace-light.png) · [dark mode](media/workspace-dark.png) | Real workspace UI shown on the live Excalidraw canvas with synthetic files. The native Share control remains visible in both themes. | The storage adapter in these screenshots was a fixture. Screenshots prove neither physical-disk writes nor full keyboard parity. |
| [Independent acceptance procedure](../tests/acceptance/README.md) | Defines the installed, exact-ZIP release checks, including a disposable physical workspace, genuine keyboard input and a clean reopening in unmodified Excalidraw. | A written procedure alone is not a passing test result. |

Source-only and offline runs can execute the deterministic unit and packaging checks described in [Build and verify](DEVELOPMENT.md). See [Actions](https://github.com/K0g1/Excalidraw-Revamped/actions/workflows/check.yml) for the result of a particular commit; a canceled, skipped, or red run does not establish live compatibility.

### Earlier installed attempts

[GitHub Actions run 48461311500](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48461311500) rebuilt the candidate from commit `374272c4aec3a4cebf69d6bf7e21827f0b9f0ca5`. Its ZIP digest matched the local build. The native canvas, unpacked installation/onboarding, initial origin boundary, and searchable shortcut reference passed in headed Chromium. The test stopped waiting for the extension-owned picker tab; that run did **not** prove disk writes or yield a release. [Sanitized record](../tests/acceptance/evidence/first-installed-run.json).

[Second candidate](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48462070227): the extension’s picker tab opened, but the driver did not complete the operating-system chooser. [Third candidate](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48462877523): Chromium’s native Linux folder window really appeared; the driver stopped because its title was not one of the expected chooser labels. Neither is evidence of a physical-disk save.

[Fourth candidate](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48463482811): Chrome selected the disposable folder and asked whether Excalidraw Revamped could edit its files. The driver stopped at that browser-owned permission prompt, so no write was claimed. The installed shortcut conflict/remap/reload/reset test passed. Its exact candidate ZIP was `7aac38828887831c5407beae1aed7b3a987d52fa7b971c895f5f422a37cc1b3e`.
