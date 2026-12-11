![Excalidraw Revamped: keyboard-first drawing, files you own.](docs/media/wordmark.svg)

**Keep your boards in a folder, not a pile of browser tabs.** Revamped adds a local file explorer and keyboard navigation to [excalidraw.com](https://excalidraw.com/). Your drawings are ordinary `.excalidraw` files, so you can open them in the original editor without this extension.

[Download a release](https://github.com/K0g1/Excalidraw-Revamped/releases) · [User guide](docs/USER-GUIDE.md) · [Windows shortcuts](docs/SHORTCUTS-WINDOWS.md) · [Mac shortcuts](docs/SHORTCUTS-MAC.md) · [Privacy](docs/PRIVACY.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/workspace-dark.png">
  <img src="docs/media/workspace-light.png" width="960" alt="Revamped file explorer and tabs next to a sample research map on the Excalidraw canvas">
</picture>

*Revamped on Excalidraw with a sample workspace. [What was tested →](docs/VERIFICATION.md)*

**Current beta: v0.3.0.** [Archive-specific results and their limits](docs/VERIFICATION.md) · [Screenshot of both installed panes](docs/media/installed-split.png).

**Beta scope:** This is a local-first workspace, not a complete Blankpaper port. The [keyboard compatibility table](docs/keyboard-coverage.csv) distinguishes the supported shortcuts, browser-managed bindings, and features that are not implemented.

### Install

1. In **Releases → Assets**, download `excalidraw-revamped-v….zip` (not GitHub’s *Source code* archive). Unzip it somewhere permanent.
2. Open `chrome://extensions` in desktop Chrome. Turn on **Developer mode**, select **Load unpacked**, and choose the extracted folder that directly contains `manifest.json`.
3. Open or reload [excalidraw.com](https://excalidraw.com/). Select **Choose folder** and start with an empty folder or a copy of your drawings. Keep the **Workspace access** tab open while drawing. Prefer to look first? Select **Continue without a folder**.

No Node.js, Excalidraw account, or API key is needed to use a release ZIP. A private GitHub download still requires repository access. A managed browser may disable unpacked extensions. [Installing, updating, and uninstalling →](docs/USER-GUIDE.md#install-or-update)

### What changes

- **On the canvas:** use keyboard commands to select, create, connect, and move between elements. Open the in-app shortcut reference to see the current bindings.
- **For a mind map:** click **Organize** to arrange the selected items, fit labels, and reroute eligible connectors in one undo step. Clear the selection to organize the whole whiteboard. Use **Option/Alt+E** or **Option/Alt+C** to scale selected shapes and their text together. [Organize and resize →](docs/ORGANIZE.md)
- **Around a label:** select a shape with bound text and press **Alt+Shift+E** on Windows or **Option+Shift+E** on Mac. The edges move to fit the words; the font size stays the same. [Fit settings and examples →](docs/USER-GUIDE.md#fit-a-shape-to-its-text)
- **Beside the canvas:** keep nested diagrams in a local folder and open boards from the collapsible file explorer. Right-click to rename files or folders. Switch documents without losing your place, and reopen the last board with its save target intact.
- **Beside a PDF:** box a figure on the right, adjust the corners, then drag it onto the whiteboard as an embedded image. Select an explorer folder, then drop a PDF or another file onto its private drop area. [PDF and file-drop guide →](docs/PDF-WORKSPACE.md)
- **For sharing or printing:** export the active whiteboard as SVG, PDF or PNG. Choose the PNG size or PDF print resolution. [Export formats and limits →](docs/DRAWING-EXPORTS.md)
- **For appearance:** choose a color theme for the editor controls without recoloring your drawing. [Appearance settings →](docs/APPEARANCE.md)
- **On disk:** saves go back to the selected folder. Chrome asks for access; the extension does not ask you to sign into a sync service.

You can [download a small sample board](docs/examples/field-notes.excalidraw) and put it in your test folder. GitHub’s file viewer has a **Download raw file** button.

### In this repository

| | |
| :--- | :--- |
| [Start here](docs/USER-GUIDE.md) | Install the extension, connect a folder, and recover from a save problem. |
| [Windows shortcuts](docs/SHORTCUTS-WINDOWS.md) · [Mac shortcuts](docs/SHORTCUTS-MAC.md) | Default keys, focus contexts, and where a browser or host shortcut takes precedence. |
| [Privacy and permissions](docs/PRIVACY.md) | What can read a board, where files live, and how to remove local access. |
| [Check for an update](docs/UPDATES.md) | Compare a private GitHub release with your installed version. An unpacked Chrome extension still needs a manual ZIP update in the original folder. |
| [Build and verify](docs/DEVELOPMENT.md) | Runtime structure, local checks, reproducible ZIPs, and release verification. |
| [Release history](https://github.com/K0g1/Excalidraw-Revamped/releases) | Installable archives, checksums, and notes for each version. |

This is an independent project. It isn’t affiliated with Excalidraw or Blankpaper, and it doesn’t unlock paid Excalidraw features. The split renderer uses [Excalidraw’s licensed package](editor-deps/notices/EXCALIDRAW-LICENSE.txt); the install ZIP includes the upstream notices.
