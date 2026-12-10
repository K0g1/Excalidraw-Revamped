# Verification notes

A source test, a component mounted in a real browser, and a real installation are different things. Only the last tests Chrome's extension permissions and native folder picker together. Here is what the evidence below covers.

| Evidence | What it establishes | What it does not establish |
| :--- | :--- | :--- |
| [Editor component checks](../tests/editor-evidence.json) | A disposable live Excalidraw session could load and export a synthetic drawing with an image, select and move elements, undo/redo, and keep two native renderers independent. | It was not the final installed ZIP and did not test the native workspace picker. |
| [Storage component checks](../tests/workspace-evidence.json) | Local transactions, conflicts, interrupted writes, recovery, and scoped metadata were exercised on generated data. In Chromium’s origin-private filesystem, one 2,000-board test measured 91 ms to list, 113 ms for cold search, and 1 ms for warm search. | Origin-private browser storage does not exercise the OS directory chooser. One machine's timings are not a guarantee. |
| [Visual examples](media/workspace-light.png) · [dark mode](media/workspace-dark.png) | Real workspace UI shown on the live Excalidraw canvas with synthetic files. The native Share control remains visible in both themes. | The storage adapter in these screenshots was a fixture. Screenshots prove neither physical-disk writes nor full keyboard parity. |
| [Independent acceptance procedure](../tests/acceptance/README.md) | Defines the installed, exact-ZIP release checks, including a disposable physical workspace, genuine keyboard input and a clean reopening in unmodified Excalidraw. | A written procedure alone is not a passing test result. |

Source-only and offline runs can execute the deterministic unit and packaging checks described in [Build and verify](DEVELOPMENT.md). See [Actions](https://github.com/K0g1/Excalidraw-Revamped/actions/workflows/check.yml) for the result of a particular commit; a canceled, skipped, or red run does not establish live compatibility.

### First installed candidate

[GitHub Actions run 48461311500](https://github.com/K0g1/Excalidraw-Revamped/actions/runs/48461311500) rebuilt the candidate from commit `374272c4aec3a4cebf69d6bf7e21827f0b9f0ca5`. Its ZIP digest matched the local build. The native canvas, unpacked installation/onboarding, initial origin boundary, and searchable shortcut reference passed in headed Chromium. The test stopped waiting for the extension-owned picker tab; that run did **not** prove disk writes or yield a release. [Sanitized record](../tests/acceptance/evidence/first-installed-run.json).
