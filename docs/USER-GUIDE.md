# Using Revamped

## Install or update

Download the extension ZIP from the [release page](https://github.com/K0g1/Excalidraw-Revamped/releases), then extract it. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the directory containing `manifest.json`. Reload your Excalidraw tab. Chrome's [installation walkthrough](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) shows the same buttons.

**Browser support:** The manifest requires desktop Chrome 120 or later; that is an installation minimum, not a promise that every Chrome version or OS was tested. The [verification record](VERIFICATION.md) identifies the actual browser used for each installed test. Safari, Firefox, and mobile Chrome are not supported.

**To update:** finish saving open boards, close those tabs, and back up your working folder. Extract the new release into the **same extension directory** (replace the old contents; don't overlay leftover files). Click **Reload** on its card on `chrome://extensions`, then reopen Excalidraw. Moving an unpacked extension can change its extension ID; Chrome may ask you to select your workspace again. The drawings stay on disk.

**To uninstall:** first resolve or export any unsaved edits. Remove the extension on `chrome://extensions`. Your own `.excalidraw` files remain in their folder. Removing Chrome extension data can also remove its remembered directory permissions, preferences, and other browser-only state.

## Make a test workspace

1. Make a dedicated folder, e.g. `Drawing notes`. Avoid choosing your whole home folder or a directory shared with people who shouldn't see your notes.
2. Go to [excalidraw.com](https://excalidraw.com/). On the introduction screen, choose **Try the keys** or **Keyboard shortcuts** to explore first. Use **Choose folder** when ready. Choosing **Continue without a folder** leaves the site usable without granting access.
3. In the extension’s folder-picking tab, choose your folder and approve the read/write request. Chrome returns you to the editor and leaves a tab named **Workspace access** open. Keep that tab open while you draw: it holds the browser’s temporary folder-access session. It has **Return to Excalidraw** and **Close access tab** controls. Adding another folder reuses the same tab. Chrome may prompt again after you close it or restart; always check the directory name before approving.
4. Create a board, add a shape, then wait for the save indicator. Find its `.excalidraw` file in Finder or your file manager. To verify portability, open a **copy** in an ordinary Excalidraw tab with the extension disabled. Avoid editing the same board in two places while you're getting started.

**Import a file you already have:** choose **New… → Import whiteboard…** or press Cmd+O (Ctrl+O on Windows/Linux). Pick a standard `.excalidraw` file and give its new workspace copy a name. A name collision asks again instead of replacing the existing board. To download a separate copy of the active board, choose **Workspace options → Export a copy** or press Cmd+Shift+E / Ctrl+Shift+E. Resolve a save conflict first. Exporting a copy does not change the working file.

The included [Field notes sample](examples/field-notes.excalidraw) is a disposable board with two shapes, labels, and an arrow. Download it into your test folder if you'd rather start with something to navigate.

## Find your way around

The sidebar is the file explorer for the current local folder. If it is collapsed, use **Workspace** to bring it back. Opening a board shows it in a tab. Open another board for a split rather than trying to edit the same file on both sides: keeping two write targets for one file would invite conflicts.

Use the [Windows shortcuts](SHORTCUTS-WINDOWS.md) or [Mac shortcuts](SHORTCUTS-MAC.md) for Revamped’s actual defaults. The location of keyboard focus matters. If you are typing into an element, a search field, or a rename dialog, ordinary typing belongs there, not to a board command. Exit text entry before trying a spatial command.

### Organize boards without a mouse

| Task | What to do |
| :--- | :--- |
| Create a board or nested folder | In **Files**, select the destination folder. Open **New…** and choose **New whiteboard** or **New folder**. The name dialog handles the `.excalidraw` suffix for boards. |
| Navigate the tree | With **Files** focused, use ↑/↓ to move and ←/→ to collapse or expand. Enter opens the selected board or folder. Home and End jump to the first or last item. |
| Act on several files | Shift+↑/↓ extends a range; Space toggles a row. Open the context menu with Shift+F10 (or right-click). Choose **Duplicate**, **Move to folder**, or the trash action. You can also drag selected rows onto a folder. |
| Rename or find a board | F2 renames the focused tree item. Enter part of a name in **Search files**; the sort button switches between A–Z and Z–A. Use **Refresh files** from the workspace menu after reorganizing files outside Chrome. |
| Keep something handy | Use the row’s context menu to **Add to favorites** or **Use as template**. Open **Templates** to make a new board from a marked file rather than editing the template. **Recent** lists boards you have opened. |
| Change workspaces | In **Workspace folders**, choose **Add workspace folder** or a previously connected folder. Each folder remembers its own tabs and layout. |
| Restore a removed board | Go to **Workspace folders → Workspace trash**. Recovery copies also live inside the selected directory’s hidden `.excalidraw-revamped-trash` folder. This is not your OS Trash. Moves/deletes of folders with unrelated or hidden files are refused rather than touching those files. |

### Work side by side

Open one board, then use **Split view** to pick a different board for the second pane. Focus the pane before editing. Drag the center divider to resize the panes; when the separator has keyboard focus, use its arrow keys. To switch panes from a canvas, the default is **Alt + Shift + P** on Windows/Linux or **Option + Shift + P** on Mac. The two panes keep separate documents and save states. To rearrange a tab without dragging, focus it, open its context menu with Shift+F10, and choose **Move tab left** or **Move tab right**. **Pin tab** marks it for reuse rather than moving the file on disk.

### Move through a diagram and customize the keys

On an open board, **Alt + Enter** on Windows/Linux or **Option + Return** on Mac focuses the first visible element. Hold **Alt** (Windows/Linux) or **Option** (Mac) with an arrow to navigate. Hold **Ctrl** (Windows/Linux) or **Command** (Mac) with an arrow to create a connected shape. Hold two perpendicular move arrows together for a diagonal. These are canvas commands, not text-editing commands; click or focus the drawing first. Some browser or OS shortcuts cannot be intercepted. Native clipboard and file-picker commands that require a trusted browser gesture are labeled read-only: use their native keys or the native menu instead of trying to reassign them. [Command-by-command coverage](keyboard-coverage.csv) distinguishes documented mappings from host and browser limitations.

Go to **Settings → Customize shortcuts** and search for a command. Activate its current binding, press the replacement combination, then read the conflict message if another command uses it. Escape cancels recording. You can also type a chord or clear the assigned shortcut in the binding editor. Reset an individual binding or use **Restore all defaults** for shortcuts and movement settings together. In **Settings**, tune move/resize increments, fine/coarse modifiers, hold delay, speed, acceleration, and transition duration. Turn off **Animate navigation** if you prefer immediate jumps.

## If a save doesn't finish

- **Permission required:** use the offered reconnect action to grant access to the same folder. A directory may have moved, the **Workspace access** tab may have closed, or Chrome may have ended the session. Keep the unsaved drawing open, select the same folder, and approve the browser’s prompt.
- **File changed elsewhere:** choose **Resolve disk change → Save a separate copy** to keep your canvas and leave the external edit alone. **Load disk version** discards the unsaved canvas changes; use it only when that is what you want. Avoid editing the same file in two apps at once. The warning checks for a conflict; it does not merge changes or lock the file across the operating system.
- **Unsure what was saved?** Wait for the status to settle; then check the file’s modified time in your file manager. Use the original editor’s save/export function to keep an additional copy if you need to close the tab before the problem is resolved.
- **The extension is missing after a site update:** check that it is enabled and open the plain `https://excalidraw.com/` address in a new tab. Shared-room URLs and links containing a query or fragment deliberately do not mount your local workspace. If compatibility controls are unavailable, use the site's normal export rather than relying on autosave.

If clearing or importing a scene would replace the whole drawing, review the replacement prompt before proceeding. A complete replacement is treated differently from an ordinary edit; the existing board is not silently overwritten. The workspace has a 192 MiB per-board safety limit. Leave a larger board in the ordinary Excalidraw editor rather than assuming this extension will save it. Deleting a board is not the same thing as closing its tab. Keep backups of important boards even with local autosave enabled. Other apps and sync tools can change the same files outside the extension.

## What “local” means

Revamped uses the folder you select. The Excalidraw website still loads from the internet and retains its own features. This extension does not provide a hosted backup, version history service, or multi-user editor. Use your own backup policy and avoid saving sensitive material in a publicly shared folder. See [Privacy and permissions](PRIVACY.md).
