# Using Revamped

## Install or update

Download the extension ZIP from the [release page](https://github.com/K0g1/Excalidraw-Revamped/releases), then extract it. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the directory containing `manifest.json`. Reload your Excalidraw tab. Chrome's [installation walkthrough](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) shows the same buttons.

**Browser support:** The manifest requires desktop Chrome 120 or later; that is an installation minimum, not a promise that every Chrome version or OS was tested. The [verification record](VERIFICATION.md) identifies the actual browser used for each installed test. Safari, Firefox, and mobile Chrome are not supported.

**To update an unpacked install, keep its original directory.** Do not remove the extension, click **Load unpacked** a second time, or move your drawings into the extension folder. The directory Chrome loaded is part of the extension's identity.

1. Finish saving in every open board and pane. Resolve any errors or export a copy of the affected board; don't reload a tab with unsaved work. Back up your drawings and keep a separate copy of the old extension folder or old release ZIP.
2. Download the install ZIP, not the source archive. Extract it elsewhere first, then **replace the contents of the same installed extension directory**. There should still be a `manifest.json` immediately inside that directory, not inside a second version-named folder. Change the extension files, not your workspace.
3. On `chrome://extensions`, click **Reload** on the existing Revamped card. Reopen the drawing site. If the status says **Reconnect folder**, use **Workspace folders → Reconnect folder** and approve access to the **same** folder in Chrome. Keep **Workspace access** open again. Chrome can reset the temporary grant on reload even though your workspace, settings and drawing files are still there. It isn't asking you to import or copy your boards.

In this version, **Settings → Extension updates** helps you compare a published GitHub tag with your installed version. You can also opt in to compare the releases shown on the project's release list when you click Revamped on that tab. There is no background GitHub check. An unpacked copy cannot install a GitHub ZIP by itself. v0.1.0 has no in-app update checker, so use the manual steps above for the first upgrade. [Update details →](UPDATES.md)

**To go back:** save open work, put the old ZIP's contents back into the **same** extension directory, and reload the same extension card. Do not delete the Chrome profile, clear its extension data, or move the workspace. Going back restores the old program, not an older revision of an edited drawing: use Undo while the board is open or restore a drawing from **your** backup.

**To uninstall:** first resolve or export any unsaved edits. Remove the extension on `chrome://extensions`. Your own `.excalidraw` files remain in their folder. Removing Chrome extension data can also remove its remembered directory permissions, preferences, and other browser-only state.

## Make a test workspace

1. Make a dedicated folder, e.g. `Drawing notes`. Avoid choosing your whole home folder or a directory shared with people who shouldn't see your notes.
2. Go to [excalidraw.com](https://excalidraw.com/). On the introduction screen, choose **Try the keys** or **Keyboard shortcuts** to explore first. Use **Choose folder** when ready. Choosing **Continue without a folder** leaves the site usable without granting access.
3. In the extension’s folder-picking tab, choose your folder and approve the read/write request. Chrome returns you to the editor and leaves a tab named **Workspace access** open. Keep that tab open while you draw: it holds the browser’s temporary folder-access session. It has **Return to Excalidraw** and **Close access tab** controls. Adding another folder reuses the same tab. Chrome may prompt again after you close it or restart; always check the directory name before approving.
4. Create a board, add a shape, then wait for the save indicator. Find its `.excalidraw` file in Finder or your file manager. To verify portability, open a **copy** in an ordinary Excalidraw tab with the extension disabled. Avoid editing the same board in two places while you're getting started.

**Import a file you already have:** choose **New… → Import whiteboard…** or press Cmd+O (Ctrl+O on Windows/Linux). Pick a standard `.excalidraw` file and give its new workspace copy a name. A name collision asks again instead of replacing the existing board. To download a separate copy of the active board, choose **Workspace options → Export a copy** or press Cmd+Shift+E / Ctrl+Shift+E. If a save conflict appears, you can still download a copy once the canvas stops changing. Open the downloaded file to check it. Exporting does not change the working file or resolve the conflict.

The included [Field notes sample](examples/field-notes.excalidraw) is a disposable board with two shapes, labels, and an arrow. Download it into your test folder if you'd rather start with something to navigate.

To download PNG, SVG or PDF, click **Export drawing** in the toolbar. See [Drawing export settings](DRAWING-EXPORTS.md) for resolution, backgrounds and print options.

## Choose interface colors

In **Settings → Appearance**, select a palette or enter a [custom accent](APPEARANCE.md). The drawing and its exports keep their own colors.

## Find your way around

The sidebar is the file explorer for the current local folder. If it is collapsed, use **Workspace** to bring it back. Opening a board shows it in a tab. Open another board for a split rather than trying to edit the same file on both sides: keeping two write targets for one file would invite conflicts.

Use the [Windows shortcuts](SHORTCUTS-WINDOWS.md) or [Mac shortcuts](SHORTCUTS-MAC.md) for Revamped’s actual defaults. The location of keyboard focus matters. If you are typing into an element, a search field, or a rename dialog, ordinary typing belongs there, not to a board command. Exit text entry before trying a spatial command.

### Find text in a folder of drawings

Right-click a folder and choose **[Search inside boards](BOARD-SEARCH.md)**. Type part of a label and press **Enter** to jump to the first match, even on a closed board. **Back to previous view** returns to the previous drawing and zoom. For the entire workspace, use the magnifying glass next to **Search files**. Typing in **Search files** still filters filenames only.

### Resume the last file

Reload a tab to reopen its whiteboard and save subsequent edits back to the same file. Switch board tabs to see the explorer follow the active board. Each whiteboard remembers its zoom and the point at the center of the canvas when you return to it. The view is a local workspace preference and is not written to the drawing. Split panes keep their own file targets. A new browser tab opens the last active workspace board. If Chrome asks for permission again, click **Reconnect folder**. Once Chrome grants access, the extension resumes the pending file.

If the site's last canvas or an unsaved draft differs from the workspace file, the extension keeps a private snapshot before reopening the disk version. Choose **Workspace options → Recover a previous canvas** to save a snapshot as a separate whiteboard. If a snapshot cannot be verified, the original drawing stays on screen. If the file has been moved outside the extension, pick its new location in the explorer. A missing file is never recreated automatically.

### Rename files and folders

Right-click the item in **Files** and choose **Rename** at the top of the menu. The editable name initially excludes the suffix. Leaving the suffix off keeps it. Folder renames preserve nested whiteboards, PDFs, other files, and hidden files. When you rename an open whiteboard or its parent folder, subsequent edits in that tab save to the new path. Other open browser tabs protect their old revision and may need to reopen the renamed board.

Chrome does not guarantee an atomic rename on every picked folder. Revamped copies and verifies file contents before removing the source. Leave both names alone while a rename is running. A collision or detected external edit stops the operation; if it stopped partway through, inspect the retained copies before retrying. A pending draft can block moving, renaming or trashing a board, including when you select a folder that contains the board. Save the edits in the other tab first. If that session ended, open **Workspace options → Recover a previous canvas**. Check the original path and time, then recover the draft as a separate board in the workspace root. This also works if the original file has moved.

### Organize boards without a mouse

| Task | What to do |
| :--- | :--- |
| Create a board or nested folder | In **Files**, select the destination folder. Open **New…** and choose **New whiteboard** or **New folder**. The name dialog handles the `.excalidraw` suffix for boards. |
| Navigate the tree | With **Files** focused, use ↑/↓ to move and ←/→ to collapse or expand. Enter opens the selected board or folder. Home and End jump to the first or last item. |
| Act on several files | Shift+↑/↓ extends a range; Space toggles a row. Open the context menu with Shift+F10 (or right-click). Choose **Duplicate**, **Move to folder**, or the trash action. You can also drag selected rows onto a folder. |
| Rename or find an item | Right-click a file, folder or board tab and choose **Rename**. F2 opens Rename for the focused tree item. Enter part of a name in **Search files** or use **Refresh files** after reorganizing files outside Chrome. |
| Keep something handy | Use the row’s context menu to **Add to favorites** or **Use as template**. Open **Templates** to make a new board from a marked file rather than editing the template. **Recent** lists boards you have opened. |
| Change workspaces | In **Workspace folders**, choose **Add workspace folder** or a previously connected folder. Each folder remembers its own tabs and layout. |
| Restore a removed board | Go to **Workspace folders → Workspace trash**. Recovery copies also live inside the selected directory’s hidden `.excalidraw-revamped-trash` folder. This is not your OS Trash. Moves/deletes of folders with unrelated or hidden files are refused rather than touching those files. |

### Work side by side

Open one board, then use **Split view** to pick a different board for the second pane. Focus the pane before editing. Drag the center divider to resize the panes; when the separator has keyboard focus, use its arrow keys. To switch panes from a canvas, the default is **Alt + Shift + P** on Windows/Linux or **Option + Shift + P** on Mac. The two panes keep separate documents and save states. To rearrange a tab without dragging, focus it, open its context menu with Shift+F10, and choose **Move tab left** or **Move tab right**. **Pin tab** marks it for reuse rather than moving the file on disk.

Drag a tab or an explorer file to a canvas edge and release over the left or right target. That side opens the dragged drawing or PDF; a whiteboard stays available on the other side. To reorder a tab instead, drop it on the tab strip.

### Move through a diagram and customize the keys

On an open board, **Alt + Enter** on Windows/Linux or **Option + Return** on Mac focuses the first visible element. Hold **Alt** (Windows/Linux) or **Option** (Mac) with an arrow to navigate. Hold **Ctrl** (Windows/Linux) or **Command** (Mac) with an arrow to create a connected shape. Hold two perpendicular move arrows together for a diagonal. These are canvas commands, not text-editing commands; click or focus the drawing first. Some browser or OS shortcuts cannot be intercepted. Native clipboard and file-picker commands that require a trusted browser gesture are labeled read-only: use their native keys or the native menu instead of trying to reassign them. [Command-by-command coverage](keyboard-coverage.csv) distinguishes documented mappings from host and browser limitations.

Go to **Settings → Customize shortcuts** and search for a command. Activate its current binding, press the replacement combination, then read the conflict message if another command uses it. Escape cancels recording. You can also type a chord or clear the assigned shortcut in the binding editor. Reset an individual binding or use **Restore all defaults** for shortcuts and movement settings together. In **Settings**, tune move/resize increments, fine/coarse modifiers, hold delay, speed, acceleration, and transition duration. Turn off **Animate navigation** if you prefer immediate jumps.

In **Settings**, **Copy source fill and color** and **Copy source size** are independent. Clear either to start a keyboard-created branch with its default appearance or size. **Center the view on new shapes** follows the new branch even when it was already visible. **Delay continuous arrow-key movement** can be turned off without losing your saved hold delay.

### Connect shapes in a chosen order

Click the first shape, then Shift-click each additional shape in the order you want to connect them. Press **Option+K** on Mac or **Alt+K** on Windows. The existing **Option/Alt+M** marking workflow is still available.

### Fit a shape to its text

Choose when to resize a shape in **Workspace settings → Fit shape to text**.

- **Fit shapes manually** is the default. Finish editing, select the shape and press **Alt+Shift+E** on Windows/Linux or **Option+Shift+E** on Mac.
- **Fit shapes after editing their labels** (new in v0.7.0) waits until you finish a changed label. Press **Esc**, use **Ctrl+Enter** (**Command+Return** on Mac), or click the canvas. Reopening a label without changing it or clearing the text skips the fit. Excalidraw can still expand a small box to show new lines as you type.
- **Fit shapes while editing their labels** adjusts the shape as you type. If you already had this turned on, it stays on after the update.

Opening a board or changing a setting leaves existing shapes alone. You can still run **Fit shape to text** from the command palette in any mode, or remap it in **Customize shortcuts**. If the label’s font is still loading, wait and run the command again.

These settings apply to the next fit:

| Setting | What to try |
| :--- | :--- |
| **Label padding (em)** · 0.55 | Increase it for more room between letters and the shape edge. One em is the label's own font size, so the same setting gives a bigger title more space than a small caption. |
| **Maximum line width (em)** · 24 | Lower it to favor shorter lines, or raise it to keep a longer label on one line when it fits. |
| **Preferred width / height** · 1.8 | Higher favors a wider result; lower favors a squarer result. It is a preference, not a forced aspect ratio. |

For example, leave an explicit line break between a title and its subtitle, then run Fit. If a note feels too tall, raise the preferred width or maximum line width and run Fit again. Use the normal editor Undo command to reverse the change.

Fit works on rectangles, diamonds, and ellipses with a bound label. You can select the container, the bound label, or several labeled shapes at once. It keeps the center, angle, font size, and explicit line breaks. Padding is a layout target: left-, right-, top-, or bottom-aligned labels keep Excalidraw's own inset on the anchored edge. It does not convert a loose text object, an image, a sticky note, or a locked shape. A complex or locked connector can also keep its attached shape from being resized. If a label anchored in a rounded corner would touch the outline, Fit may leave that shape unchanged rather than move the label against its alignment. To fit it, center the text on one axis or switch that shape to sharp corners, then try again. Skipping a shape leaves it and its label alone.

### Turn an outline into a map

Press **Option/Alt + Shift + V**, paste an indented list, then press **Command+Return** on Mac or **Ctrl+Enter** on Windows or Linux. To add a step between two connected shapes, select their arrow, press **Option/Alt + Shift + I**, enter a label and press **Enter**. Each action takes one Undo. [Examples and supported arrows](CANVAS-TOOLS.md)

### Organize and resize a mind map

Click **Organize** or press **Option/Alt + Shift + O** to rearrange the selected shapes and arrows. Clear the selection to organize the connected maps on the active board. If the shapes are where you want them and the arrows attach at odd angles, use **Optimize connections** (**Option/Alt + Shift + K**). Select an arrow or shape to work locally, or clear the selection to optimize the whole board. Both commands have a single Undo step. [Scope and limits](ORGANIZE.md)

Use **Option/Alt+E** to enlarge a shape and its label together and **Option/Alt+C** to shrink both. Use **Option/Alt+]** or **Option/Alt+[** to resize the shape without changing the font, or use **Fit shape to text** to fit its existing words. Old custom bindings retain their original action. See the [Mac](SHORTCUTS-MAC.md) or [Windows](SHORTCUTS-WINDOWS.md) shortcut reference.

## PDFs and other local files

Open a PDF from the explorer to see it beside your board. Scroll across page breaks, enter a page number or choose **Find** to [search the whole PDF](PDF-SEARCH.md). From the canvas, **Option/Alt + Page Up** and **Option/Alt + Page Down** turn slides. Draw a crop, adjust its corners, and drag from inside the box onto the canvas to embed the image. Select the original crop on its workspace board and choose **[Jump to PDF source](CROP-SOURCE.md)** to revisit the marked area.

To copy a new file into the workspace, select the destination folder in the explorer, then drop the file onto the labeled private drop area. [Crop controls, keyboard alternative, file limits, and how to find the original folder →](PDF-WORKSPACE.md)

## If a save doesn't finish

- **Permission required:** use the offered reconnect action to grant access to the same folder. A directory may have moved, the **Workspace access** tab may have closed, or Chrome may have ended the session. Keep the unsaved drawing open, select the same folder, and approve the browser’s prompt.
- **File changed elsewhere:** choose **Resolve disk change → Save a separate copy** to keep your canvas and leave the external edit alone. **Load disk version** discards the unsaved canvas changes; use it only when that is what you want. Avoid editing the same file in two apps at once. The warning checks for a conflict; it does not merge changes or lock the file across the operating system.
- **Original folder missing:** choose **Save a separate copy** to save in the workspace root. Restoring a board from **Workspace trash** uses the same fallback. If the original name is taken, look for the new name in the confirmation message. Revamped leaves the existing file alone.
- **Unsure what was saved?** Wait for the status to settle; then check the file’s modified time in your file manager. Use the original editor’s save/export function to keep an additional copy if you need to close the tab before the problem is resolved.
- **The extension is missing after a site update:** check that it is enabled and open the plain `https://excalidraw.com/` address in a new tab. Shared-room URLs and links containing a query or fragment deliberately do not mount your local workspace. If compatibility controls are unavailable, use the site's normal export rather than relying on autosave.

If clearing or importing a scene would replace the whole drawing, review the replacement prompt before proceeding. A complete replacement is treated differently from an ordinary edit; the existing board is not silently overwritten. The workspace has a 192 MiB per-board safety limit. Leave a larger board in the ordinary Excalidraw editor rather than assuming this extension will save it. Deleting a board is not the same thing as closing its tab. Keep backups of important boards even with local autosave enabled. Other apps and sync tools can change the same files outside the extension.

## What “local” means

Revamped uses the folder you select. The Excalidraw website still loads from the internet and retains its own features. This extension does not provide a hosted backup, version history service, or multi-user editor. Use your own backup policy and avoid saving sensitive material in a publicly shared folder. See [Privacy and permissions](PRIVACY.md).
