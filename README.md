# [![Excalidraw Revamped](docs/media/wordmark.svg)](https://k0g1.github.io/Excalidraw-Revamped/)

<p align="center">
  <a href="https://github.com/K0g1/Excalidraw-Revamped/releases/download/v0.7.0/excalidraw-revamped-v0.7.0.zip"><strong>Download v0.7.0 beta</strong></a> ·
  <a href="#install">Install</a> ·
  <a href="https://k0g1.github.io/Excalidraw-Revamped/">Project&nbsp;site</a> ·
  <a href="https://k0g1.github.io/Excalidraw-Revamped/#/s/screens">Gallery</a> ·
  <a href="docs/USER-GUIDE.md">User&nbsp;guide</a>
</p>

**Excalidraw Revamped** adds a local file explorer and keyboard shortcuts to [excalidraw.com](https://excalidraw.com/). Build a mind map with the keyboard and keep a PDF beside it. Revamped saves your work automatically as ordinary `.excalidraw` files you can open without the extension.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/night-sky-dark.png">
  <img src="docs/media/night-sky-light.png" width="100%" alt="The Night sky board in Revamped. A hand-drawn Saturn sits between four branches, with drawings and PDFs in the file explorer.">
</picture>

<p align="center">
  <a href="docs/media/night-sky.excalidraw">Get the Night sky board</a> ·
  <a href="https://k0g1.github.io/Excalidraw-Revamped/#/s/keys">Try the shortcuts</a>
</p>

## Install

The release ZIP works without Node.js, an Excalidraw account, or an API key.

1. Download **excalidraw-revamped-v0.7.0.zip** from the [release assets](https://github.com/K0g1/Excalidraw-Revamped/releases/tag/v0.7.0). Skip GitHub’s source archives. Check the ZIP against `SHA256SUMS.txt`, then unzip the extension somewhere permanent.
2. In desktop Chrome 120 or later, open `chrome://extensions`. Turn on **Developer mode**, click **Load unpacked**, and choose the folder that contains `manifest.json`.
3. Open or reload [excalidraw.com](https://excalidraw.com/). Select **Choose folder** and start with an empty folder or a copy of your drawings. Keep your drawings separate from the extension files. Leave the **Workspace access** tab open while drawing. To look around first, select **Continue without a folder**.

To try [Night sky](docs/media/night-sky.excalidraw) or [Field notes](docs/examples/field-notes.excalidraw), click **Download raw file** on GitHub. Save the file in your drawing folder, then choose **Refresh files** in Revamped. Press <kbd>Shift + 1</kbd> to fit the drawing on screen.

**Updating?** Save your boards, back them up and close the workspace and Excalidraw tabs. Replace the contents of the original extension folder and click **Reload** on the same Chrome extension card. [Update and recovery steps](docs/USER-GUIDE.md#install-or-update) · [What’s new in v0.7.0](https://github.com/K0g1/Excalidraw-Revamped/releases/tag/v0.7.0)

## Draw with the keyboard

Start with one rectangle. Use <kbd>Alt + Enter</kbd> to focus it and <kbd>Ctrl + →</kbd> to add a branch on the right. Press <kbd>Enter</kbd>, type a name, then press <kbd>Esc</kbd> to finish. On Mac, use Option for Alt and Command for Ctrl.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/add-branch.png">
  <img src="docs/media/add-branch.gif" width="100%" alt="A keyboard demo adds a branch from Planets to Saturn. Escape finishes the label, then Alt + Shift + E fits the box around Saturn.">
</picture>

| Action | Windows | Mac |
| :--- | :--- | :--- |
| Add a branch | Ctrl + arrow | Cmd + arrow |
| Move focus | Alt + arrow | Option + arrow |
| Paste outline as mind map | Alt + Shift + V | Option + Shift + V |
| Insert shape into arrow | Alt + Shift + I | Option + Shift + I |
| Fit to label | Alt + Shift + E | Option + Shift + E |
| Resize shape and text | Alt + E or Alt + C | Option + E or Option + C |
| Find a command | Ctrl + K | Cmd + K |

Already have an outline? Open [**Paste outline as mind map**](https://github.com/K0g1/Excalidraw-Revamped/blob/v0.7.0/docs/CANVAS-TOOLS.md), paste one point per line and indent each child. Choose **Create map** to turn the list into editable shapes and arrows. To add a missing step, select a straight, unlabeled one-way arrow between two shapes and choose **Insert shape into arrow**. One Undo reverses either action.

In **Workspace settings → Fit shape to text**, choose whether a shape fits its label manually, as you type or when you finish a changed label. Manual fitting is the default.

[Windows shortcuts](docs/SHORTCUTS-WINDOWS.md) · [Mac shortcuts](docs/SHORTCUTS-MAC.md) · [Fit settings](docs/USER-GUIDE.md#fit-a-shape-to-its-text) · [Keyboard coverage and limits](docs/keyboard-coverage.csv)

## Tidy a crowded map

**Organize** (<kbd>Alt/Option + Shift + O</kbd>) rearranges a map and gives priority to links between large headings. Select part of a diagram to work on it, or clear the selection to organize the connected maps on the active board.

<p align="center">
  <a href="docs/media/scrambled-board.png"><img width="49%" src="docs/media/scrambled-board.png" alt="Before Organize: the Field Atlas map has eight arrow crossings."></a>
  <a href="docs/media/organized-board.png"><img width="49%" src="docs/media/organized-board.png" alt="After Organize: the same map has one crossing."></a>
</p>

In this example, Field Atlas went from [eight arrow crossings](docs/media/scrambled-board.png) to [one](docs/media/organized-board.png).

If the boxes are already where you want them, use **Optimize connections** (<kbd>Alt/Option + Shift + K</kbd>). It shortens eligible arrows without moving the boxes. One Undo reverses either command. [Compare the arrow routes](https://k0g1.github.io/Excalidraw-Revamped/#/s/screens/connections) · [What stays fixed](docs/ORGANIZE.md)

## Bring a figure into your notes

Open a board, then a PDF from the explorer. Scroll across page breaks or use **Find** to search the PDF’s text. Scans need a text layer. To turn pages while drawing, hold <kbd>Alt</kbd> (Mac: <kbd>Option</kbd>) and press <kbd>Page Down</kbd> or <kbd>Page Up</kbd>.

Draw a box around a figure, adjust its corners and drag from inside the box onto the canvas. The crop becomes an embedded PNG. To revisit that region later, select the original crop and choose **Jump to PDF source**. Revamped keeps the link in your Chrome profile for that workspace. The image travels with the board, but the link stays local. Older crops and pasted images have no link.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/pdf-workspace.png">
  <img src="docs/media/pdf-crop.gif" width="100%" alt="A pointer selects the Saturn illustration on the PDF page and drags it into a colour study on the left board.">
</picture>

[Full PDF workspace](docs/media/pdf-workspace.png) · [Keyboard controls and importing files](docs/PDF-WORKSPACE.md) · [PDF search](https://github.com/K0g1/Excalidraw-Revamped/blob/v0.7.0/docs/PDF-SEARCH.md) · [Crop links](https://github.com/K0g1/Excalidraw-Revamped/blob/v0.7.0/docs/CROP-SOURCE.md)

## Compare two drawings

Drag a tab or a board from the explorer to either edge of the canvas. Each pane remembers its own zoom and saves to a different file. Right-click a board in the explorer to rename it, add it to favorites, or use it as a template.

To find a label across drawings, right-click a folder and choose [**Search inside boards**](https://github.com/K0g1/Excalidraw-Revamped/blob/v0.7.0/docs/BOARD-SEARCH.md). It searches subfolders and closed boards locally. Pick a match to jump to it, then choose **Back to previous view** to return.

![Night sky and Moon phases open in separate editable panes, each with its own drawing tools.](docs/media/two-boards.png)

## Guides and project notes

- **Workspace:** [Files, tabs and save conflicts](docs/USER-GUIDE.md) · [Interface colors](docs/APPEARANCE.md) · [SVG, PDF and PNG exports](docs/DRAWING-EXPORTS.md)
- **Installation:** [Check for updates](docs/UPDATES.md) · [Release history](https://github.com/K0g1/Excalidraw-Revamped/releases) · [Privacy and permissions](docs/PRIVACY.md)
- **Development:** [Build the extension](docs/DEVELOPMENT.md) · [Test results and limits](docs/VERIFICATION.md) · [Installed split view](docs/media/installed-split.png)

Revamped saves to the folder you choose. The Excalidraw website can see the active drawing. Keep backups of important files. Editable drawings can retain deleted images. To share only what’s visible, export a PNG or PDF and check it before sending.

This independent beta is not affiliated with Excalidraw or Blankpaper. It does not unlock paid features or reproduce every Blankpaper shortcut. The split editor uses [Excalidraw’s licensed package](editor-deps/notices/EXCALIDRAW-LICENSE.txt). The ZIP includes the upstream notices.

<sub>The demos use the v0.6.0 editor and a sample workspace. The clips highlight the pointer and keystrokes.</sub>
