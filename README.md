# [![Excalidraw Revamped](docs/media/wordmark.svg)](https://k0g1.github.io/Excalidraw-Revamped/)

<p align="center">
  <a href="https://github.com/K0g1/Excalidraw-Revamped/releases"><strong>Download the latest beta</strong></a> ·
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

Choose **excalidraw-revamped-vX.Y.Z.zip** to install the extension. No Node.js, Excalidraw account or API key needed. The [v0.8.0 research archive](https://github.com/K0g1/Excalidraw-Revamped/releases/download/v0.8.0/organize-training-v0.8.0.zip) contains the [synthetic Organize maps and experiments](tests/training/README.md). The dataset didn't change in v0.8.1, and you don’t need it to install the extension.

1. Download **excalidraw-revamped-vX.Y.Z.zip** from the [newest release’s assets](https://github.com/K0g1/Excalidraw-Revamped/releases). Skip GitHub’s source archives. Check the ZIP against `SHA256SUMS.txt`, then unzip the extension somewhere permanent.
2. In desktop Chrome 120 or later, open `chrome://extensions`. Turn on **Developer mode**, click **Load unpacked**, and choose the folder that contains `manifest.json`.
3. Open or reload [excalidraw.com](https://excalidraw.com/). Select **Choose folder** and start with an empty folder or a copy of your drawings. Keep your drawings separate from the extension files. Leave the **Workspace access** tab open while drawing. To look around first, select **Continue without a folder**.

To try [Night sky](docs/media/night-sky.excalidraw) or [Field notes](docs/examples/field-notes.excalidraw), click **Download raw file** on GitHub. Save the file in your drawing folder, then choose **Refresh files** in Revamped. Press <kbd>Shift + 1</kbd> to fit the drawing on screen.

**Updating?** Save your boards, back them up and close the workspace and Excalidraw tabs. Replace the contents of the original extension folder and click **Reload** on the same Chrome extension card. [Update and recovery steps](docs/USER-GUIDE.md#install-or-update) · [What’s new in v0.8.1](docs/releases/0.8.1.md)

## Label a connection without reaching for the mouse

Start on a shape. Press **Command + Control + →** (Windows/Linux: **Ctrl + Alt + →**) to add a branch immediately with the **connecting arrow selected**. Press **Enter**, type the relationship, then **Esc**. Press **Tab** to reach the new shape and **Enter** to name it. **Shift + Tab** follows a connection backward. To connect existing nodes, click the first, Shift-click the rest in order, then press **Option/Alt + K**.

**On Mac, preview several branches at once.** Hold **Command** on a shape and tap **→ → ↑**. Two branches appear in preview to the right and one above the same starting shape. Release **Command** to add all three and select the last new shape. Press **Esc** before releasing Command to cancel without changing the board, or use one **Undo** after release to remove the whole batch. [Mac branch keys](docs/SHORTCUTS-MAC.md#preview-branches-on-mac)

Open **Workspace settings** and search for **Default shape** to choose what **Command/Ctrl + Enter** draws. The preview shows your starting shape, text and outgoing line. **Connected shapes** lets a branch copy individual properties from its parent. A branch can keep its parent’s stroke but start with a clean fill and smaller type. To change how much **Option/Alt + E** enlarges a shape and its label, look under **Movement → Scale up (%)**. **Option/Alt + C** shrinks by the inverse factor.

Pick from **25 workspace presets**, or edit individual interface colors without changing colors in your drawings. Both views below are from the installed extension.

<p align="center">
  <a href="docs/media/studio-default.png"><img width="49%" src="docs/media/studio-default.png" alt="Default shape settings with a rounded yellow diamond, its label, and a preview of the outgoing arrow."></a>
  <a href="docs/media/studio-appearance.png"><img width="49%" src="docs/media/studio-appearance.png" alt="The workspace theme gallery has 25 named palettes and a live diagram preview."></a>
</p>

[Workspace Studio guide](docs/WORKSPACE-STUDIO.md) · [Keyboard shortcuts](docs/shortcut-reference.md) · [Release notes](docs/releases/0.8.1.md)

## Set up your workspace

In **Files**, use the sort button beside **Search files** to sort folders and files separately. Right-click a folder to pin it or choose an icon, color and highlight. To [change the order](docs/USER-GUIDE.md#reorder-folders), drag between folders under the same parent. Dropping **inside** another folder asks you to [move it on disk](docs/USER-GUIDE.md#move-a-folder-on-disk).

Right-click the pointer in the drawing toolbar to switch between [Box and Lasso select](docs/CANVAS-TOOLS.md#box-and-lasso-selection). For graph lines or dots, open [Settings → Canvas & selection → Canvas paper](docs/APPEARANCE.md#canvas-paper). Paper follows the drawing as you zoom and stays out of exports.

## Read a label without zooming in

Select an object on a zoomed-out board. The **selection magnifier** shows it at a readable size in the lower-left corner of the active canvas, without moving your view. While you're editing, click a word in the magnifier to move the text cursor in the drawing. Resize the panel from its top or right edge; **Settings → Selection magnifier** controls its maximum width and opacity. [Magnifier guide](docs/WORKSPACE-STUDIO.md#read-and-edit-at-any-zoom)

[![The drawing stays at 45% zoom while the selection magnifier enlarges the Field notes label, beside the file browser and the native style controls.](docs/media/studio-lens.png)](docs/media/studio-lens.png)

## Draw with the keyboard

Start with one rectangle. Use <kbd>Alt + Enter</kbd> to focus it and <kbd>Ctrl + →</kbd> to add a branch immediately on the right. Press <kbd>Enter</kbd>, type a name, then press <kbd>Esc</kbd> to finish. On Mac, use <kbd>Option + Return</kbd> to focus the rectangle, then hold <kbd>Command</kbd>, tap <kbd>→</kbd> and release Command to add the branch.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/add-branch.png">
  <img src="docs/media/add-branch.gif" width="100%" alt="A keyboard demo adds a branch from Planets to Saturn. Escape finishes the label, then Alt + Shift + E fits the box around Saturn.">
</picture>

| Action | Windows | Mac |
| :--- | :--- | :--- |
| Add a branch and select the new shape | Ctrl + arrow | Hold Cmd, tap an arrow, release Cmd |
| Add a branch and select its arrow | Ctrl + Alt + ↑/→/↓/← | Cmd + Control + ↑/→/↓/← |
| Follow outgoing / incoming connection | Tab / Shift + Tab | Tab / Shift + Tab |
| Cycle rectangle → text → oval → diamond | Backtick | Backtick |
| Move focus | Alt + arrow | Option + arrow |
| Move a selection | Arrow | Arrow |
| Paste outline as mind map | Alt + Shift + V | Option + Shift + V |
| Insert shape into arrow | Alt + Shift + J | Option + Shift + J |
| Cycle five fills | Alt + I | Option + I |
| Cycle ten fills | Alt + Shift + I | Option + Shift + I |
| Fit to label | Alt + Shift + E | Option + Shift + E |
| Resize shape and text | Alt + E or Alt + C | Option + E or Option + C |
| Find a command | Ctrl + K | Cmd + K |

On Mac, use **Control**, not Option, for arrow-first branches. Chrome can use **Command + Option + ←/→** to switch browser tabs.

[Move a connected shape](docs/CANVAS-TOOLS.md#move-connected-shapes) past its neighbor with the arrow keys. Both ends of an attached arrow can switch sides, just as when you drag. Manually pinned bends stay pinned.

Try the [two fill shortcuts](docs/USER-GUIDE.md#change-a-shapes-fill) together. Start on red, hold Shift for purple, then press either shortcut for blue. With both defaults unchanged, the old Alt/Option + Shift + I combination still inserts a step when just one arrow is selected.

Already have an outline? Open [**Paste outline as mind map**](docs/CANVAS-TOOLS.md#paste-outline-as-mind-map), paste one point per line and indent each child. Choose **Create map** to turn the list into editable shapes and arrows. To add a missing step, select a straight, unlabeled one-way arrow between two shapes and choose **Insert shape into arrow**. One Undo reverses either action.

In **Workspace settings → Fit shape to text**, manual fitting is the default. To fit on commit, choose **Fit shapes after editing their labels** instead of live fitting. Finish a changed shape label and its box fits automatically. If an ordinary attached arrow has its own caption, the arrow tip and existing caption move with the box. No extra shortcut or nudge is needed.

[Windows shortcuts](docs/SHORTCUTS-WINDOWS.md) · [Mac shortcuts](docs/SHORTCUTS-MAC.md) · [Fit settings](docs/USER-GUIDE.md#fit-a-shape-to-its-text) · [Keyboard coverage and limits](docs/keyboard-coverage.csv)

## Tidy a crowded map

**Organize** (<kbd>Alt/Option + Shift + O</kbd>) looks for clear paths between topics. Larger type, bolder strokes and well-connected hubs help decide which branches stay close together. Select part of a diagram to work on it, or clear the selection to organize the connected maps on the active board.

<p align="center">
  <a href="docs/media/scrambled-board.png"><img width="49%" src="docs/media/scrambled-board.png" alt="Before Organize: the Field Atlas map has eight arrow crossings."></a>
  <a href="docs/media/organized-board.png"><img width="49%" src="docs/media/organized-board.png" alt="After Organize: the same map has one crossing."></a>
</p>

In this example, Field Atlas went from [eight arrow crossings](docs/media/scrambled-board.png) to [one](docs/media/organized-board.png).

Organize can move connected images and PDF crops without resizing them. To shorten arrows while keeping everything they connect in place, use **Optimize connections** (<kbd>Alt/Option + Shift + K</kbd>). Both tools keep arrow labels attached and check the space around the words. One Undo reverses either command. [Compare the arrow routes](https://k0g1.github.io/Excalidraw-Revamped/#/s/screens/connections) · [What stays fixed](docs/ORGANIZE.md)

## Bring a figure into your notes

Open a board, then a PDF from the explorer. Scroll across page breaks or use **Find** to search the PDF’s text. Scans need a text layer. To turn pages while drawing, hold <kbd>Alt</kbd> (Mac: <kbd>Option</kbd>) and press <kbd>Page Down</kbd> or <kbd>Page Up</kbd>.

Draw a box around a figure, adjust its corners and drag from inside the box onto the canvas. The crop becomes an embedded PNG. To revisit that region later, select the original crop and choose **Jump to PDF source**. Revamped keeps the link in your Chrome profile for that workspace. The image travels with the board, but the link stays local. Older crops and pasted images have no link.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/pdf-workspace.png">
  <img src="docs/media/pdf-crop.gif" width="100%" alt="A pointer selects the Saturn illustration on the PDF page and drags it into a colour study on the left board.">
</picture>

[Full PDF workspace](docs/media/pdf-workspace.png) · [Keyboard controls and importing files](docs/PDF-WORKSPACE.md) · [PDF search](docs/PDF-SEARCH.md) · [Crop links](docs/CROP-SOURCE.md)

## Compare two drawings

Drag a tab or a board from the explorer to either edge of the canvas. Each pane remembers its own zoom and saves to a different file. Right-click a board in the explorer to rename it, add it to favorites, or use it as a template.

To find a label across drawings, right-click a folder and choose [**Search inside boards**](docs/BOARD-SEARCH.md). It searches subfolders and closed boards locally. Pick a match to jump to it, then choose **Back to previous view** to return.

![Night sky and Moon phases open in separate editable panes, each with its own drawing tools.](docs/media/two-boards.png)

## Guides and project notes

- **Workspace:** [Files, tabs and save conflicts](docs/USER-GUIDE.md) · [Colors and canvas paper](docs/APPEARANCE.md) · [SVG, PDF and PNG exports](docs/DRAWING-EXPORTS.md)
- **Installation:** [Check for updates](docs/UPDATES.md) · [Release history](https://github.com/K0g1/Excalidraw-Revamped/releases) · [Privacy and permissions](docs/PRIVACY.md)
- **Layout research:** [Dataset](tests/training/README.md) · [Ranking models](tests/training/ranker.md) · [Text experiment](tests/training/semantic/README.md)
- **Development:** [Build the extension](docs/DEVELOPMENT.md) · [Test results and limits](docs/VERIFICATION.md) · [Installed split view](docs/media/installed-split.png)

Revamped saves to the folder you choose. The Excalidraw website can see the active drawing. Keep backups of important files. Editable drawings can retain deleted images. To share only what’s visible, export a PNG or PDF and check it before sending.

This independent beta is not affiliated with Excalidraw or Blankpaper. It does not unlock paid features or reproduce every Blankpaper shortcut. The split editor uses [Excalidraw’s licensed package](editor-deps/notices/EXCALIDRAW-LICENSE.txt). The ZIP includes the upstream notices.

<sub>The demos use the v0.6.0 editor and a sample workspace. The clips highlight the pointer and keystrokes.</sub>
