// Handbook for v0.8.1. Static, author-controlled Markdown only.
// Edit the article by route; do not pass URL or visitor inputs into Markdown rendering.
export const articles = Object.freeze({
  overview: `# Introduction

**Keep your boards in a folder, not a pile of browser tabs.** Excalidraw Revamped is a Manifest V3 Chrome extension that adds a **local file explorer** and **keyboard-first navigation** to [excalidraw.com](https://excalidraw.com/). Your drawings stay ordinary \`.excalidraw\` files, so you can open any of them in the original editor — with or without this extension.

> [What's new in v0.8.1](#/docs/releases/workspace-studio) · [Download the beta](#/s/install). Revamped is an independent project. It isn't affiliated with Excalidraw or Blankpaper, and it doesn't unlock paid Excalidraw features.

## Workspace Studio

Open the searchable settings sidebar, preview your default shape, and change the look of the workspace without recoloring your drawing. Choose a new branch's outline, fill, type size and line width independently. [Make it yours →](#/docs/appearance)

## What changes

- **On the canvas** — use keyboard commands to select, create, connect and move between elements. Press \`Ctrl + /\` to open the in-app shortcut reference.
- [Paste an outline](#/docs/keyboard/paste-outline-as-mind-map) to create an editable mind map. [Insert a shape into an arrow](#/docs/keyboard/insert-shape-into-arrow) to add a step you missed. [Organize](#/docs/organize) arranges connected shapes and reroutes eligible arrows.
- **Around a label** — select a shape with bound text and press \`Alt + Shift + E\`. The edges move to fit the words; the font size stays the same. [Fit & resize →](#/docs/fit)
- [Search inside boards](#/docs/explorer/search-inside-boards) to find a label across a folder, including boards you haven't opened. [Files & tabs →](#/docs/explorer)
- [Find a passage in a PDF](#/docs/pdf/search-the-whole-pdf), drag a figure onto the canvas and [jump back to the source](#/docs/pdf/jump-to-pdf-source) when you need the surrounding text.
- **For sharing or printing** — export the active whiteboard as SVG, PDF or PNG, with a chosen resolution. [Exports →](#/docs/export)
- **For appearance** — pick an interface palette without recoloring your drawing. [Interface colors →](#/docs/appearance)
- **On disk** — saves go back to the selected folder. Chrome asks for access; there is no account or sync service to sign into.

## How it works, in one picture

Revamped runs as content scripts on \`https://excalidraw.com/*\`. A small adapter talks to the live editor, while all file-system access stays in extension-owned pages. A scene crosses the boundary into the renderer; a directory handle never does.

| Piece | Role |
| :--- | :--- |
| Your selected folder | Plain \`.excalidraw\` boards, imported PDFs and files, subfolders, recovery copies |
| Chrome profile | Remembered folder handles, workspace/session state, preferences |
| The editor | Receives the current scene so it can display and edit it |

## Beta scope

This is a local-first workspace, **not** a complete [Blankpaper](https://blankpaper.dev) port. Blankpaper's cloud accounts, shared libraries, community and paid features are outside the local workspace. A coverage table separates supported shortcuts from browser-managed bindings and features that are not implemented.

Revamped needs **desktop Chrome 120 or later**. Safari, Firefox and mobile Chrome are not supported.

## Where to go next

1. [Install the extension](#/docs/install) and make a [first workspace](#/docs/first-workspace).
2. Learn the [keyboard model](#/docs/keyboard) — it's the heart of the thing.
3. Keep the [shortcut map](#/docs/shortcuts) open in a tab.
4. Read [Privacy & permissions](#/docs/privacy) to see exactly what the extension can touch.
`,

  install: `# Install & update

## Install

1. Download [excalidraw-revamped-v0.8.1.zip](https://github.com/K0g1/Excalidraw-Revamped/releases/download/v0.8.1/excalidraw-revamped-v0.8.1.zip). Skip GitHub's *Source code* archive. Check the ZIP against the [release checksum](https://github.com/K0g1/Excalidraw-Revamped/releases/download/v0.8.1/SHA256SUMS.txt) and unzip it somewhere permanent.
2. Open \`chrome://extensions\` in desktop Chrome. Turn on **Developer mode**, select **Load unpacked**, and choose the extracted folder that directly contains \`manifest.json\`.
3. Open or reload [excalidraw.com](https://excalidraw.com/). Select **Choose folder** and start with an empty folder or a copy of your drawings. Keep the **Workspace access** tab open while drawing. Prefer to look first? Select **Continue without a folder**.

No Node.js, Excalidraw account or API key is needed to use a release ZIP. This public repository does not require a GitHub account to download a release. A managed browser may disable unpacked extensions.

> **Browser support.** The manifest requires desktop Chrome **120 or later**. That is an installation minimum, not a promise that every Chrome version or OS was tested. Safari, Firefox and mobile Chrome are not supported.

### Check the download

Every release ships a \`SHA256SUMS.txt\`. Put it next to the ZIP and compare:

\`\`\`sh
# macOS
shasum -a 256 -c SHA256SUMS.txt
# Linux
sha256sum -c SHA256SUMS.txt
\`\`\`

This verifies bytes, not repository identity — obtain both files from a release you trust.

## Update an unpacked install

**Keep the original directory.** Do not remove the extension, click **Load unpacked** a second time, or move your drawings into the extension folder. The directory Chrome loaded is part of the extension's identity.

1. Finish saving in every open board and pane. Resolve any errors, or export a copy of the affected board; don't reload a tab with unsaved work. Back up your drawings and keep a copy of the old extension folder or ZIP.
2. Download the install ZIP, not the source archive. Extract it elsewhere first, then **replace the contents of the same installed extension directory**. There should still be a \`manifest.json\` immediately inside it — not inside a second version-named folder. Change the extension files, not your workspace.
3. On \`chrome://extensions\`, click **Reload** on the existing Revamped card. Reopen the drawing site. If the status says **Reconnect folder**, use **Workspace folders → Reconnect folder** and approve access to the **same** folder. Chrome can reset the temporary grant on reload even though your workspace, settings and files are untouched.

Inside the app, **Settings → Import & export → Extension updates** helps you compare a published GitHub tag with your installed version. There is no background GitHub check, and an unpacked copy cannot install a ZIP by itself. [Update details →](#/docs/updates)

## Roll back

Save open work, put the old ZIP's contents back into the **same** extension directory, and reload the same card. Do not delete the Chrome profile, clear its extension data, or move the workspace.

> Going back restores the old *program*, not an older revision of an edited drawing. Use Undo while the board is open, or restore from **your** backup.

## Uninstall

First resolve or export any unsaved edits. Remove the extension on \`chrome://extensions\`. Your own \`.excalidraw\` files remain in their folder. Removing Chrome extension data can also remove its remembered directory permissions, preferences and other browser-only state.

## Build from source

You only need this to hack on the extension. See [Build & verify](#/docs/development) for the full procedure (Node.js 22, Python 3.10+).
`,

  "first-workspace": `# Your first workspace

## Make a test workspace

1. Make a dedicated folder, e.g. \`Drawing notes\`. Avoid choosing your whole home folder or a directory shared with people who shouldn't see your notes.
2. Go to [excalidraw.com](https://excalidraw.com/). On the introduction screen, choose **Try the keys** or **Keyboard shortcuts** to explore first. Use **Choose folder** when you're ready. **Continue without a folder** leaves the site usable without granting access.
3. In the extension's folder-picking tab, choose your folder and approve the read/write request. Chrome returns you to the editor and leaves a tab named **Workspace access** open.
4. Create a board, add a shape, then wait for the save indicator. Find its \`.excalidraw\` file in Finder or your file manager.

> **Keep the *Workspace access* tab open while you draw.** It holds the browser's temporary folder-access session and offers **Return to Excalidraw** and **Close access tab** controls. Adding another folder reuses the same tab. Chrome may prompt again after you close it or restart — always check the directory name before approving.

### Prove it's portable

Open a **copy** of the board in an ordinary Excalidraw tab with the extension disabled. It opens fine, because it *is* a standard \`.excalidraw\` file. Avoid editing the same board in two places while you're getting started.

## Import what you already have

Choose **New… → Import whiteboard…** or press \`Ctrl + O\`. Pick a standard \`.excalidraw\` file and give its new workspace copy a name. A name collision asks again instead of replacing the existing board.

To download a separate editable copy, choose **Workspace options → Export a copy** or press \`Ctrl + Shift + E\`. You can do this during a save conflict once the canvas stops changing. Check the download before closing the board. Exporting a copy leaves the working file and any save warning in place.

## A sample to play with

The repo includes a disposable [Field notes sample](https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/examples/field-notes.excalidraw) — a board with two shapes, labels, and an arrow. Download it into your test folder if you'd like something to navigate. On GitHub's file viewer, use the **Download raw file** button.

## Try these first

1. Create a throwaway board, focus the canvas and press \`Ctrl + Enter\` to create a shape.
2. Press \`Ctrl + →\` to create a second shape with a bound arrow.
3. Press \`Alt + ←\` to move keyboard focus back through the diagram.
4. Put two different boards in a folder, then try **Split view**. Each pane edits its own \`.excalidraw\` file.
5. Press \`Ctrl + K\` for the command palette, or \`Ctrl + /\` for the keyboard shortcut settings.

## Choose interface colors

In **Settings → Appearance**, select a palette or enter a [custom accent](#/docs/appearance). The drawing and its exports keep their own colors.

## Export your drawing

Click **Export drawing** in the toolbar to download PNG, SVG or PDF. See [Export a drawing](#/docs/export) for resolution, backgrounds and print options.
`,

  explorer: `# Files, tabs & split view

## Find your way around

The sidebar is the file explorer for the current local folder. If it's collapsed, use **Workspace** (or \`Ctrl + B\`) to bring it back. Opening a board shows it in a tab. Open another board for a split rather than trying to edit the same file on both sides — two write targets for one file would invite conflicts.

The location of keyboard focus matters. If you're typing into an element, a search field or a rename dialog, ordinary typing belongs there, not to a board command. Exit text entry before trying a spatial command.

## Search inside boards

Right-click a folder in **Files** or press \`Shift + F10\` on it. Choose **Search inside boards**. To search the whole workspace, click the magnifying glass beside **Search files**. Typing in **Search files** itself filters filenames only.

1. Type a word or phrase, such as *Saturn*. The search includes subfolders. It checks text, shape labels and frame names in visible whiteboards, including unsaved edits in either open pane. Closed boards are read locally from disk.
2. Pick a match or use \`↑\`, \`↓\` and \`Enter\`. The path below each result helps distinguish boards with the same name. The editor centers the match and briefly outlines it, using the other pane if that board is already open there.
3. Choose **Back to previous view** in the explorer to return to your previous board, position and zoom. Press \`Esc\` in the dialog to cancel a search.

Search skips hidden entries, recovery drafts, trash, system folders, deleted elements and attachments. Ordinary folders named *Drafts*, *Backups* or *Attachments* can still contain searchable boards. To find text in a PDF, use [Find in the PDF viewer](#/docs/pdf/search-the-whole-pdf).

If you see **Partial results**, try a smaller folder or a more specific phrase. The search shows up to 150 matching elements and skips files over 32 MiB. Reconnect if access changed, and search again if a result has gone stale. [Full search limits](https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/BOARD-SEARCH.md)

## Sort, pin and style folders

Use **Sort files** beside **Search files** to choose separate orders for folders and files, then select **Apply**. Right-click a folder or focus it and press \`Shift + F10\`. Choose **Pin folder** to keep it above unpinned folders, or **Customize folder…** to change its icon, icon color or row highlight. **Pinned folders** collects shortcuts to folders, even when their parent is collapsed. Styles and pins do not rename or move files.

For a custom order, drop a folder on the **top or bottom edge of a sibling** and look for **Reorder**. With a folder focused and the filename search cleared, \`Alt + ↑\` / \`Alt + ↓\` does the same. A drop on the **middle of another folder** can move files on disk. Read the **From** and **Into** paths before confirming **Move**. Hidden entries and unrelated file types can block the move; a Mac folder can contain a hidden \`.DS_Store\` even when Finder shows it as empty. [Move and recovery details](https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/USER-GUIDE.md#move-a-folder-on-disk)

## Organize boards without a mouse

| Task | What to do |
| :--- | :--- |
| Create a board or nested folder | In **Files**, select the destination folder. Open **New…** and choose **New whiteboard** or **New folder**. The name dialog handles the \`.excalidraw\` suffix for boards. |
| Navigate the tree | With **Files** focused, use \`↑\` / \`↓\` to move and \`←\` / \`→\` to collapse or expand. \`Enter\` opens the selected board or folder. \`Home\` and \`End\` jump to the first or last item. |
| Act on several files | \`Shift + ↑\` / \`Shift + ↓\` extends a range; \`Space\` toggles a row. Open the context menu with \`Shift + F10\` (or right-click). Choose **Duplicate**, **Move to…**, or **Move to trash**. For folders, review the destination before confirming. |
| Rename or find an item | Right-click a file, folder or board tab and choose **Rename**. \`F2\` opens Rename for the focused tree item. Type in **Search files**, or use **Refresh files** after reorganizing outside Chrome. |
| Keep something handy | Use the row's context menu to **Add to favorites** or **Use as template**. Open **Templates** to make a new board from a marked file. **Recent** lists boards you've opened. |
| Change workspaces | In **Workspace folders**, choose **Add workspace folder** or a previously connected folder. Each folder remembers its own tabs and layout. |
| Restore a removed board | **Workspace folders → Workspace trash**. Recovery copies also live inside the folder's hidden \`.excalidraw-revamped-trash\`. This is not your OS Trash. Moves/deletes of folders with unrelated or hidden files are refused rather than touching those files. |

## Resume the last file

Reload a tab to reopen its whiteboard and save subsequent edits back to the same file. Switch board tabs and watch the explorer follow the active board. Split panes keep their own file targets. A new browser tab opens the last active workspace board. If Chrome asks for permission again, click **Reconnect folder** — once access is granted, the extension resumes the pending file.

If the site's last canvas or an unsaved draft differs from the workspace file, the extension keeps a **private snapshot** before reopening the disk version. Choose **Workspace options → Recover a previous canvas** to save a snapshot as a separate whiteboard. If a snapshot can't be verified, the original drawing stays on screen. If the file was moved outside the extension, pick its new location in the explorer. **A missing file is never recreated automatically.**

## Rename files and folders

Right-click the item in **Files** and choose **Rename** at the top of the menu. The editable name initially excludes the suffix; leaving the suffix off keeps it. Folder renames preserve nested whiteboards, PDFs, other files and hidden files. When you rename an open whiteboard or its parent folder, subsequent edits in that tab save to the new path. Other open browser tabs protect their old revision and may need to reopen the renamed board.

> Chrome doesn't guarantee an atomic rename on every picked folder. Revamped **copies and verifies file contents before removing the source**. Leave both names alone while a rename is running. A collision or detected external edit stops the operation. If it stops partway, inspect the retained copies before retrying. Resolve pending recovery drafts before moving, renaming or trashing a board or its parent folder.

## Work side by side

Drag a tab or a file to the left or right side of the canvas to open a split there. You can also use **Split view** to pick a different board for the second pane. Focus the pane before editing. Drag the center divider to resize the panes; with the separator focused, use its arrow keys. To switch panes from a canvas press \`Alt + Shift + P\`. The two panes keep separate documents and save states.

To rearrange a tab without dragging, focus it, open its context menu with \`Shift + F10\`, and choose **Move tab left** or **Move tab right** (or press \`Alt + Shift + ←\` / \`Alt + Shift + →\`). **Pin tab** marks it for reuse; it doesn't move the file on disk.

### Tab & pane shortcuts

| Action | Keys |
| :--- | :--- |
| Next / previous tab | \`Alt + Shift + ↓\` / \`Alt + Shift + ↑\` |
| New whiteboard tab | \`Alt + Shift + N\` |
| Duplicate tab | \`Alt + Shift + D\` |
| Close tab | \`Alt + Shift + Backspace\` |
| Rename whiteboard | \`F2\` |
| Toggle file explorer | \`Ctrl + B\` |
| Focus other pane | \`Alt + Shift + P\` |
| Find and open a board | \`Ctrl + Alt + O\` |

In the tab strip, \`←\` / \`→\` cycles tab focus. On the sidebar or split divider, \`←\` / \`→\` resizes it; Shift takes a larger step, and \`Home\` / \`End\` jump to the limits.
`,

  recovery: `# When a save doesn't finish

If saving stops, keep the board open. Check the save indicator before reloading or switching workspaces.

## Common situations

- **Permission required** — use the offered reconnect action to grant access to the same folder. A directory may have moved, the **Workspace access** tab may have closed, or Chrome may have ended the session. Keep the unsaved drawing open, select the same folder, and approve the browser's prompt.
- **File changed elsewhere** — choose **Resolve disk change → Save a separate copy** to keep your canvas and leave the external edit alone. **Load disk version** discards unsaved canvas changes — use it only when that is what you want. The warning *checks* for a conflict; it does not merge changes or lock the file across the operating system.
- **Original folder missing**: **Save a separate copy** and **Restore** from **Workspace trash** fall back to the workspace root. Check the confirmation for the new filename if the original name is taken.
- **Unsure what was saved?** Wait for the status to settle, then check the file's modified time in your file manager. Even during a conflict, **Workspace options → Export a copy** can download an editable backup once you stop drawing. Open it to check your work. The download doesn't resolve the conflict.
- **Draft from a closed session**: choose **Workspace options → Recover a previous canvas** to save a draft separately, even if the original file has moved.
- **The extension is missing after a site update** — check that it is enabled and open the plain \`https://excalidraw.com/\` address in a new tab. Shared-room URLs and links containing a query or fragment deliberately do not mount your local workspace. If compatibility controls are unavailable, use the site's normal export rather than relying on autosave.

## Replacing a whole drawing

If clearing or importing a scene would replace the whole drawing, review the replacement prompt before proceeding. A complete replacement is treated differently from an ordinary edit — the existing board isn't silently overwritten.

## Limits worth knowing

- The workspace has a **192 MiB per-board** safety limit. Leave a larger board in the ordinary Excalidraw editor.
- Deleting a board is not the same thing as closing its tab.
- Other apps and sync tools can change the same files outside the extension. Keep backups of important boards even with local autosave enabled.

## What “local” means

Revamped uses the folder you select. The Excalidraw website still loads from the internet and keeps its own features. This extension does **not** provide a hosted backup, a version-history service, or a multi-user editor. Use your own backup policy and avoid saving sensitive material in a publicly shared folder. See [Privacy & permissions](#/docs/privacy).
`,

  keyboard: `# Keyboard-first drawing

Press \`Ctrl + K\` for the command palette and \`Ctrl + /\` for keyboard settings. Most commands use **Ctrl** and **Alt** on Windows/Linux, and **Command (⌘)** and **Option (⌥)** on Mac. **Control (⌃)** on Mac is a separate key. Use the platform switch for the interactive shortcut examples and key map. Screenshots keep the keys shown when they were taken.

Revamped ignores AltGr input and input-method composition rather than treating text-entry keystrokes as commands.

## Start here

1. Focus a board and press \`Ctrl + Enter\` to create a shape. Press \`Enter\` to edit its label. Finish editing with \`Esc\` or \`Ctrl + Enter\`.
2. Use the branch shortcut to add a **connected** shape on the right. On Windows and Linux, press **Ctrl + →**. On Mac, hold **Command**, tap **→**, then release Command. Use \`Ctrl + Enter\` for a separate shape without an arrow.
3. Press \`Alt + Enter\` to focus the first visible element. \`Alt + N\` and \`Alt + P\` move through the drawing. \`Tab\` follows an outgoing connection through the arrow to its destination; \`Shift + Tab\` follows it back. The old Option/Alt + F and Option/Alt + A defaults remain alternates.
4. To connect two existing shapes, focus the first and press \`Alt + M\`. Focus and mark the second the same way, then press \`Alt + K\`. The arrow points from the first mark to the second.
5. To connect a chain with the mouse, use the Selection tool. Click the first shape, then Shift-click each next shape in order and press \`Alt + K\`. Selecting A, C, B makes **A → C → B**.

> The **dashed outline** is keyboard focus. *Marks* are a separate, ordered selection. In select mode (\`Alt + Shift + M\`), navigation adds each target to the marks. Leave text fields and dialogs before using canvas shortcuts — their own keyboard controls take precedence.

## Spatial navigation

| Action | Keys |
| :--- | :--- |
| Focus the first visible element | \`Alt + Enter\` |
| Focus the next / previous element | \`Alt + N\` / \`Alt + P\` |
| Follow the outgoing / incoming connection | \`Tab\` / \`Shift + Tab\` |
| Follow the diagram up / right / down / left | \`Alt + ↑\` / \`Alt + →\` / \`Alt + ↓\` / \`Alt + ←\` |
| Next / previous unconnected element or branch | \`Alt + G\` / \`Alt + B\` |
| Next part of a group | \`F8\` |
| Open properties of the target | \`Alt + Q\` |
| Clear the focus ring | \`Alt + X\` |

Tap Tab or Shift + Tab several times to move through a chain, one step per press. If there is no connection in that direction, the key moves browser focus normally. Turn off **Animate navigation** in Settings for instant jumps. Reduced-motion preferences are respected.

## Create and connect

| Action | Keys |
| :--- | :--- |
| Add a separate shape on the right | \`Ctrl + Enter\` |
| Add a connected shape up / right / down / left | \`Ctrl + ↑\` / \`Ctrl + →\` / \`Ctrl + ↓\` / \`Ctrl + ←\` |
| Add a connected shape and select its arrow | <span data-branch-arrows></span> |
| Mark or unmark the focused element | \`Alt + M\` |
| Add elements to the selection while navigating | \`Alt + Shift + M\` |
| Connect marks or Shift-clicked shapes | \`Alt + K\` |
| Delete the focused element | \`Alt + Backspace\` |
| Open or cycle the shape / connector type switcher | Backtick (grave accent) |
| Organize a mind map | \`Alt + Shift + O\` |
| Optimize connections | \`Alt + Shift + K\` |
| Paste outline as mind map | \`Alt + Shift + V\` |
| Insert shape into arrow | \`Alt + Shift + J\` |

On Mac, use **Command + Control + arrow** to select the new arrow. Chrome can use **Command + Option + ←/→** to switch browser tabs. On Windows and Linux, use **Ctrl + Alt + arrow**. [Find each direction in the shortcut map](#/docs/shortcuts/all-bindings?q=select%20its%20arrow).

## Preview branches on Mac

Use the default **Command + arrow** shortcut with a shape selected or focused on the canvas.

1. Hold **Command** and tap **→ → ↑**. The previews show two branches to the right and one above the same starting shape. Keep Command held between taps. Holding down an arrow key does not add repeats.
2. Release **Command** to add the branches and select the last new shape. One Undo removes the whole batch. Even a single branch waits for you to release Command.
3. To cancel instead, press **Esc** before releasing Command. The previews disappear and nothing from the batch is saved.

Preview up to 32 branches per hold, space permitting. If there is no clear spot for another branch, the earlier previews stay.

**Command + Control + arrow** still adds one branch immediately and selects its connecting arrow. On Windows and Linux, **Ctrl + arrow** still adds a branch immediately. **Command + Return** on Mac and **Ctrl + Enter** on Windows and Linux still add a separate shape.

### Connect shapes in a chosen order

Click the first shape, then Shift-click each additional shape in the order you want to connect them, then press \`Alt + K\`. Shift-click a selected shape to remove it; Shift-click it again to put it last. A marquee or Select All has no click order. A single Undo removes the new arrows, the shapes stay selected, and repeating the shortcut skips arrows that already point the same way. Keyboard marks still take precedence.

## Paste outline as mind map

Focus the canvas and press \`Alt + Shift + V\`, or choose **Paste outline as mind map** from the command palette. Paste plain text into the dialog. Indent children with a consistent number of spaces or one tab per level. Use the same style throughout. Bullets and numbers are optional.

\`\`\`text
Night sky
  Planets
    Saturn
    Mars
  Constellations
    Orion
\`\`\`

Choose **Create map** or press \`Ctrl + Enter\`. Each nonblank line becomes an editable box. Here, Saturn and Mars branch from Planets, while Orion branches from Constellations. One Undo removes the map. Pasting into a label still edits the label.

To grow an existing branch, first select one unlocked rectangle, ellipse, diamond or text heading outside groups and frames. Use an unrotated item. Leave **Attach to the selected heading** checked to connect the top level to it. Clear that option for a separate map, or if the heading has no room on either side.

Use up to 120 points, 12 levels and 12,000 characters per outline. Keep each label within 256 characters. If a line is flagged, check that it has text and goes no more than one level deeper than the previous point.

## Insert shape into arrow

Select one straight, unlabeled, one-way arrow attached at both ends. Press \`Alt + Shift + J\`, type the step's name and choose **Insert shape** or press \`Enter\`. For example, add *Review* to *Draft → Publish* to get *Draft → Review → Publish*. The two links keep the arrow's style and direction. One Undo restores the original connection.

The old \`Alt + Shift + I\` now cycles ten fills on shapes. It still opens Insert on a single selected arrow if both shortcuts are still at their defaults.

Connect unlocked, unrotated rectangles, ellipses, diamonds or text headings outside groups and frames. Locked, bent, elbowed, labeled or obstructed arrows stay unchanged. If the new step won't fit, shorten its label or move the endpoints farther apart. Use one line of up to 120 characters.

Both tools support boards with up to 12,000 native elements, including bound labels. [Outline examples, arrow limits and Undo](https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/CANVAS-TOOLS.md)

## Move a selection

A plain arrow moves **1 canvas unit**, \`Shift\` + arrow moves **5**, and \`Ctrl + Alt + Shift\` + arrow moves **0.25**. Units are independent of zoom. Hold two perpendicular arrows to move diagonally at the same speed as a straight hold; opposite arrows cancel on that axis. Releasing the keys, losing window focus, hiding the tab or switching boards stops the gesture.

In **Settings** you can tune move/resize increments, fine/coarse modifiers, hold delay, speed, acceleration and transition duration.

## Style cycles

Label size, font and alignment apply to text or a shape's bound label. Changes remain normal, editable Excalidraw properties.

| Action | Keys |
| :--- | :--- |
| Cycle stroke colour / fill colour | \`Alt + O\` / \`Alt + I\` |
| Cycle fill colour (10 colours) | \`Alt + Shift + I\` |
| Cycle stroke width / fill pattern | \`Alt + W\` / \`Alt + L\` |
| Cycle sketch style / opacity | \`Alt + D\` / \`Alt + T\` |
| Cycle label size / font / alignment | \`Alt + U\` / \`Alt + Y\` / \`Alt + J\` |

## Reusable components

| Action | Keys |
| :--- | :--- |
| Save selected elements as a component | \`Ctrl + Alt + L\` |
| Find and insert a saved component | \`/\` |
| Manage saved components | \`Ctrl + Alt + M\` |
| Import an \`.excalidrawlib\` | \`Ctrl + Alt + Shift + L\` |

The library manager can rename or remove a saved component without deleting copies already on boards. Import accepts local standard \`.excalidrawlib\` version 1 or 2 files up to 5 MB and 200 items. Items with images or external embeds are skipped; no external URLs are loaded. Imported components go to this browser's extension storage and never change the active board.

## Customize shortcuts

Go to **Settings → Keyboard shortcuts** and search for a command. Use the primary or alternate slot to assign up to two shortcuts to the same action. Activate its current binding, press the replacement combination, then read the conflict message if another command uses it. \`Esc\` cancels recording. You can also type a chord, clear it or reset a single binding. **Restore all defaults** resets shortcuts and workspace behavior, including the shape template, magnifier, movement and text fit. Themes, canvas paper and drawings stay unchanged.

Some commands are marked **native only** — the image picker and the clipboard actions (cut, copy, paste, copy/paste appearance, copy as PNG, paste unformatted). These need a trusted browser gesture, so Revamped can't rebind them or call them from its palette. The extension doesn't request clipboard access.

> **When a chord does nothing.** Some OS, browser or keyboard-layout shortcuts never reach the page. Revamped refuses to assign known conflicts such as \`Ctrl + T\`, \`Ctrl + W\`, \`Ctrl + N\`, \`Ctrl + L\`, \`Ctrl + R\`, \`Ctrl + Shift + T\`, \`Alt + F4\`, \`F5\`, \`F11\` and \`F12\`. That's the binder's list, not a complete list of system reservations.

## Coverage

The [interactive shortcut map](#/docs/shortcuts) lists Revamped commands and native editor actions, including unassigned and native-only keys. The Windows and Mac tables show the defaults, not your custom bindings. Browser tests on Linux don't establish that every chord reaches Chrome on Windows or macOS.
`,

  fit: `# Fit & resize

Fit the box around the words to keep the font size, or scale the shape and its label together.

## Fit a shape to its text

Finish editing the label, then select its shape on the canvas. Press \`Alt + Shift + E\`, or choose **Fit shape to text** from the command palette. This works in all three modes.

## Fit after editing a label

Choose when to fit in **Workspace settings → Fit shape to text**.

- **Fit shapes manually** is the default. Select a labeled shape and run the command when you want it to resize.
- **Fit shapes after editing their labels** waits for you to finish a changed label with \`Esc\`, \`Ctrl + Enter\` or a click on the canvas. An unchanged or empty label skips the fit. Excalidraw may still expand a small box to show new lines while you type.
- **Fit shapes while editing their labels** resizes the box as you type. On an ordinary attached arrow, the tip and its existing caption follow the changing box before you finish editing.

With after-edit selected instead of live fitting, the box fits automatically when you finish changing its label. If an ordinary attached arrow has its own caption, the arrow tip and existing caption move with the box. No Fit shortcut or nudge is needed.

Opening a board or switching modes leaves existing shapes alone.

The first run can pause briefly while it loads the label's actual font. If the font still isn't available, the shape stays unchanged rather than being fitted to a substitute.

### Settings

In **Settings → Fit shape to text** three controls affect the *next* fit:

| Setting | What to try |
| :--- | :--- |
| **Label padding (em)** · 0.55 | Increase it for more room between letters and the shape edge. One em is the label's own font size, so the same setting gives a bigger title more space than a small caption. |
| **Maximum line width (em)** · 24 | Lower it to favor shorter lines, or raise it to keep a longer label on one line when it fits. |
| **Preferred width / height** · 1.8 | Higher favors a wider result; lower favors a squarer result. It's a preference, not a forced aspect ratio. |

For example: leave an explicit line break between a title and its subtitle, then run Fit. If a note feels too tall, raise the preferred width or the maximum line width and run Fit again. Use normal Undo to reverse.

### What it works on

Fit works on **rectangles, diamonds and ellipses** with a bound label. You can select the container, the bound label, or several labeled shapes at once. It keeps the center, angle, font size and explicit line breaks. Padding is a layout target: left-, right-, top- or bottom-aligned labels keep Excalidraw's own inset on the anchored edge.

Loose text, images, sticky notes, and arrow captions on their own are not Fit targets. Manual Fit can update a supported arrow tip and caption as part of the same Undo. A locked arrow or caption, a broken binding, or an unsafe route can leave the box unchanged. For a connection routed by Organize or Optimize, Fit checks the new path and caption against nearby objects.

If a label anchored in a rounded corner would touch the outline, Fit may leave that shape unchanged. To fit it, center the text on one axis or switch to sharp corners.

> If you'd already assigned \`Alt + Shift + E\` to something else, that assignment wins after an upgrade. Search **Fit shape to text** in the palette (\`Ctrl + K\`), or assign a free chord in **Settings → Keyboard shortcuts**.

## Resize shape and label together

Select a rectangle, full ellipse or diamond — or its bound label — and press:

| Action | Keys |
| :--- | :--- |
| Enlarge shape **and text** (125% by default) | \`Alt + E\` |
| Shrink shape **and text** (80% by default) | \`Alt + C\` |
| Enlarge shape only | \`Alt + ]\` |
| Shrink shape only | \`Alt + [\` |

Change **Settings → Movement → Scale up (%)** to set the grow step. Shrink uses its exact inverse. With 150% selected, a 100 px side grows to 150 px and shrinks back to 100 px unless a size limit intervenes. This percentage is independent of **Resize increment (px)**.

Each selected shape keeps its center and rotation. The label is measured in its original font and rewrapped to the new space. The command doesn't change the wording, alignments or line breaks you typed. Unlabeled shapes can scale too.

\`Alt + ]\` and \`Alt + [\` are the original resize commands: they change the longer side of the selection by **Resize increment (px)** — 20 px by default. A group scales around its shared center; standalone text, lines and images still resize as before. A bound label normally keeps its font size, so use **Fit shape to text** if the resized container needs more room.

One Undo restores the whole action. The shape-and-text command skips locked elements, sticky notes, ellipse arcs and broken bindings. An eligible connected arrow moves its tip and caption with the resized shape, without a follow-up drag. Manual waypoints and fixed elbow lanes stay where you put them. Locked connectors, locked captions and unsafe paths are left alone. Native Undo or Redo can recalculate attached arrow tips. All four commands work from the palette and keep your custom bindings after the upgrade.
`,

  organize: `# Organize a mind map

Open a local whiteboard and click **Organize**, or press \`Alt + Shift + O\`. Run **Optimize Connections** (\`Alt + Shift + K\`) to shorten eligible arrows without moving their shapes. Both commands can be remapped.

The planner runs **in your browser**. No upload, account or online model is needed.

## Choose what moves

- **Part of a board** — select the shapes you want to rearrange. Organize doesn't follow arrows outward and move their neighbors. A box takes its bound label with it; selecting only the label does not select the box. If you select several loose shapes or standalone text elements, Organize lays them out in a grid without creating links.
- **Arrows** — select an arrow to give Organize permission to reroute it. Selecting just a two-ended arrow keeps its two shapes fixed. If you select a shape but not its arrow, the tips can follow the shape, while any hand-placed intermediate points stay at the same canvas coordinates.
- **All connected maps** — clear the native selection first. Organize follows actual bound connections on the active whiteboard and leaves detached items alone. Marks from \`Alt + M\` don't change the scope. In split view, the other pane stays untouched.

## How the layout is chosen

Eligible boxes fit their labels using your **Fit shape to text** settings without changing font size. The planner gives more weight to connections between large headings. A heavier arrow can emphasize a link between smaller notes. Outline weights, the number of neighbors and a topic’s place in the map can also influence the arrangement.

The planner compares several arrangements, including branches laid out like **spokes** and layouts where connected boxes **pull together** while nearby labels **push apart**. It measures the space between box *edges*, not between centers. It favors clear straight arrows, but can bend a selected connector to avoid a fixed object. A long chain can wrap into reading rows rather than forcing you to pan across dozens of screens.

**Undo** restores the whole change in one step. Organize doesn't change the zoom — use **Fit the drawing** (\`Shift + 1\`) if a branch moved offscreen.

[Compare the archived Field Atlas screenshots](#/s/screens/organize) to see one example. Some graphs need crossings even with more space. [Current layout guide](https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/ORGANIZE.md)

## Shorten arrows without moving shapes

Select **Optimize Connections** in the toolbar or press \`Alt + Shift + K\`. Choose one arrow to adjust it, select shapes to include their attached arrows, or clear the selection to optimize the active board. The command can remove manual bends and reattach endpoints to the same shapes if the new path is shorter and clear. Ordinary labeled arrows keep their editable caption; its position on the shortened path is checked for clearance. Locked or unsupported elbow routes stay as they are. Undo restores the previous routes.

## What stays put

Locked, grouped, framed, rotated and unsupported objects stay where they are. Connected images and PDF crops can move without resizing or changing their source. Loose images and freehand work act as obstacles. A locked, elbowed, partly unbound or malformed connector can pin a topic. A locked caption or a caption over an arrow tip can also pin its node. An explicitly fixed interior arrow anchor stays fixed. Fonts, source text, colors, stacking order and selection are preserved.

Before committing, the editor checks native drawn strokes and arrowheads — including sketch curves. If a line would hit an unrelated item, Organize tries a wider layout. **If no safe result fits, nothing changes.** Some graphs can't be drawn without crossings, and some partial selections can't move without disrupting an unselected waypoint. Try selecting that connector as well, or leave more room around the selection.

## Limits

Each Organize run supports up to **1,536 nodes**, **4,608 related arrows**, **6,000 other obstacles** and **12,000 native scene records**. The planner can reach its work limit before those caps. Select a smaller section if needed.

## Scaling after the fact

After organizing, \`Alt + E\` and \`Alt + C\` grow and shrink shapes together with their text; \`Alt + ]\` and \`Alt + [\` resize only the shape. See [Fit & resize](#/docs/fit).
`,

  pdf: `# PDFs & file drop

## Put part of a PDF on a whiteboard

**Open your board first.** Open a PDF from the explorer to put it on the right, or drag the PDF to the left edge of the canvas to read it on the left. Use the plain local workspace, not an Excalidraw collaboration link.

1. On any visible page, drag the crosshair from one corner of a figure to the opposite corner. The box stops at the edge of the page where you started.
2. Drag any corner to adjust the edges. You can zoom, rotate, or switch pages and return to that page's box while the PDF stays open.
3. Press **inside** the box, drag it onto the canvas and release. The board receives an embedded **PNG image** of the selection. Dropping outside the board doesn't insert it.
4. Move or resize the image with Excalidraw's normal controls. One Undo removes the whole insertion. The embedded image stays with the drawing even if you later move the PDF.

### With a keyboard

Choose **Set crop**. Use arrow keys on the selection to move it; \`Tab\` to a corner and use the arrows to resize. Hold \`Shift\` for larger steps. Press \`Enter\` or choose **Add to canvas** to insert at the canvas center. \`Esc\` clears the box. **Canvas** returns focus to the board. Use the page number, previous/next, zoom, rotate and **Fit width** controls to find the area you want. Holding \`Space\` while dragging pans the page instead of drawing another box.

## Continuous scrolling and slide shortcuts

Scroll across page breaks. The page number follows your position. Type a page number and press \`Enter\` to jump, or choose **Fit width** to fit each page individually, even in a mix of portrait and landscape pages.

- **While drawing**, press \`Alt + Page Down\` for the next slide or \`Alt + Page Up\` for the previous one. Your selection and keyboard focus stay on the drawing. Plain Page Up and Page Down still pan the canvas.
- **While reading the PDF**, use \`Page Down\` and \`Page Up\` on their own.

On compact Mac keyboards, hold Option with Fn and ↑ or ↓ to turn slides from the canvas. If your system takes the shortcut, search for **PDF page** in **Settings → Keyboard shortcuts**. Existing assignments take priority.

## Search the whole PDF

1. Click **Find** beside the PDF name or press \`Ctrl + F\` with focus in the PDF. On the canvas, that shortcut finds drawing text instead.
2. Type a word or phrase. The viewer highlights the first match and keeps counting as it checks the remaining pages.
3. Press \`Enter\` or click **↓** for the next match. Press \`Shift + Enter\` or click **↑** for the previous one. After the last match, the next one takes you back to the first.
4. Press \`Esc\` in the field to clear the search. Choose **Canvas** to return to your notes.

Find reads embedded text locally. It ignores case and can match across line breaks on the same page. Scans need a text layer. The viewer doesn't run OCR. Columns or unusual fonts can affect phrase matching and highlighting. Check the skipped-page count for unreadable or oversized pages. [Search limits](https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/PDF-SEARCH.md)

## Jump to PDF source

Select one original crop on its workspace board. Click **Jump to PDF source** on the toolbar, in **Workspace options** or in the command palette (\`Ctrl + K\`). The PDF reopens at the marked region, with the page, rotation and zoom restored. The command has no default shortcut. If two boards are open side by side, save them and close the split first.

The link belongs to the original board and workspace in this Chrome profile. The PNG stays in the drawing, even if the link stops working. Crops made before v0.7.0, pasted or duplicated images, copies of the board and images added without a workspace file don't have source links.

Use Revamped to rename the board, PDF or parent folder. Moving files outside Revamped can break the link. If the source or image contents change, the jump stops rather than opening an unrelated page. Reconnect the folder if needed, or open the PDF yourself and make a new crop. [How crop links work](https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/CROP-SOURCE.md)

## Drop a file into a folder

Select the destination folder in the explorer first, or right-click it and choose **Import files here**. Check the destination shown under **Drop files here** — at the top level the label says **Into workspace root**. Drag files from Finder or your file manager **onto that labeled area**, not onto a folder row or the whiteboard. Only this area receives desktop file imports privately. The extension copies bytes into the selected workspace; it doesn't move the source. If a name already exists, the new file gets a numbered name instead of overwriting.

- Up to **32 files**, **64 MiB per file** and **256 MiB per drop**. Hidden or reserved names and unsafe filenames are rejected. A failed file isn't proof the entire batch failed — read the import result and check which copies landed before retrying.
- Boards and PDFs open in Revamped. Other ordinary files are stored without a preview or an executable action. Drag loose files, not a directory tree.
- A file or folder's right-click menu can **Copy workspace-relative path** — for example \`Readings/Week 3\`, not an absolute path. **There is no Open in Finder command**: desktop Chrome doesn't expose the physical path of a picked workspace.

### Rename a reference

Right-click the PDF or its folder and choose **Rename**. A name like \`Lecture 1.2\` keeps the \`.pdf\` extension. Review the proposed name if you enter a different suffix. Changing a suffix doesn't convert the file. An open PDF keeps its current page and crop when its new name still ends in \`.pdf\`.

## Limits of the viewer

The **read-only PDF viewer** uses the bundled copy of [Mozilla PDF.js](https://github.com/mozilla/pdf.js) to draw the visible pages and their neighbors. When you scroll back it redraws earlier pages and restores their crop boxes.

- Output is capped at **four million pixels**, **3,072 pixels per side** and **12 MiB** of PNG data. Larger source pages are scaled down.
- PDFs over **64 MiB** can't be opened.
- The viewer does not run scripts, open attachments, submit forms, activate links or play embedded media.
- Password-protected PDFs need an unlocked copy you're allowed to use. If a PDF forbids copying, you can read it, but Find and cropping are disabled.
- Closing the PDF clears the viewer's boxes. Images already placed on the board keep their pixels and any saved local source links.
`,

  export: `# Export a drawing

Focus the canvas you want, then click the download icon labeled **Export drawing** in the workspace toolbar. You can also find it in the workspace menu or command palette. In a two-canvas split, the active canvas supplies the drawing. In a PDF split, the drawing comes from the whiteboard, not the reference PDF.

| Format | What you get | Settings |
| :--- | :--- | :--- |
| **PNG** | A raster image of the full drawing. Its proportions stay unchanged. | Set the longer side to 64–8,192 px. Transparent or board-color background. |
| **SVG** | Native vector shapes, paths and text with embedded image data. Built-in drawing fonts are embedded from the extension when available. | Transparent or board-color background. No pixel resolution to choose. |
| **PDF** | A single image-based page cropped to the drawing. Its longer side measures 11 inches. | 150, 300 or 600 dpi. Background matches the board; transparent areas print white. |

**Padding** adds space around the drawing in drawing units before it is scaled. Click **Download** to save a separate file; Chrome uses its normal download folder or save prompt. The extension remembers your last successful format and settings on this device. **Cancel** closes the dialog without downloading or changing the drawing.

Use **SVG** when you want vector shapes or selectable text, **PNG** when the image must fit a particular pixel size, and **PDF** for printing. The PDF uses lossless compression. System emoji and other system-only glyphs in an SVG depend on the viewer's available fonts.

To share an **editable Excalidraw scene**, choose **Export a copy** instead (\`Ctrl + Shift + E\`). Neither export command renames, replaces or modifies the workspace board.

## Sharing cropped images

> **Deleting an image doesn't guarantee its data is gone.** After reopening a board, even a deleted image can remain in the editable drawing and **Export a copy**. SVG can contain the original embedded image, including pixels outside a crop and source metadata. To share only what's visible, export a PNG or PDF and inspect it before sending.

## Limits

Exports run locally with the bundled Excalidraw renderer. Links are not active in exported drawings. Embedded images must be readable. Live web embeds, custom online fonts and SVGs that need external resources or active content are **refused** instead of producing a partial drawing.

- Raster exports are limited to **32 megapixels** and **8,192 pixels per side**. For a nearly square drawing, 600 dpi may exceed the limit — choose 300 dpi or a smaller PNG.
- The renderer caps input at 20,000 elements, 500,000 stroke points and 32 megapixels of embedded source images, and output at 96 MiB.
- For larger drawings, use **Export a copy** to retain the full original.
`,

  appearance: `# Workspace Studio

Use the settings sidebar to jump straight to a category, or search for a control by name.

## Interface themes

In **Settings → Appearance**, choose **Browse 25 themes** or use **Interface palette**. Blueprint uses cool blue surfaces; Potter’s kiln uses warm clay tones; Silver gelatin is deliberately neutral.

Use **Edit theme colors** to adjust light and dark panel surfaces, text, accents, borders and highlight colors separately. Turn off **Theme native editor controls** to leave the native toolbar and menus in their original colors. Drawings, embedded images and exports keep their colors.

## Shape defaults and branches

Under **Default shape**, try another outline, fill, stroke width, font, shape size or outgoing arrow width. Watch the preview, then create a new shape with Command/Ctrl + Enter. Under **Connected shapes**, choose which properties the branch copies from its parent. Leaving source stroke on but source fill off keeps the parent’s outline color and uses your default fill.

On Mac, [preview branches before adding them](#/docs/keyboard/preview-branches-on-mac) by holding Command and tapping directions from a shape. Release Command to add them together.

Choose [Fit shapes after editing their labels](#/docs/fit/fit-after-editing-a-label) to resize a box only when you finish changing its label. An ordinary attached arrow and its existing caption follow the box. Choose **Fit shapes while editing their labels** if you want the box, the arrow tip and its caption to follow as you type instead. Manual Fit is the default.

## Selection and focus

In **Canvas & selection**, use a fully enclosing selection box or select elements that touch the box. Turn on **Protect connections when moving shapes** to drag a connected shape without pulling the far end of its arrow free. Arrows remain selectable for label or style changes.

**Canvas paper**, in **Settings → Canvas & selection**, adds graph lines or dots that follow pan and zoom. The screen backdrop is independent from the drawing’s saved background. Neither the paper nor the display-only color appears in exports. Excalidraw’s own grid takes priority.

In native **Zen mode**, move the pointer to the top edge to reveal the workspace tabs. The tabs stay available to the keyboard. Reduced-motion preferences disable the fade.

## Read small objects without zooming

Select part of a drawing. The **selection magnifier** fits its shapes, arrows and labels into a fixed-aspect frame inside the active canvas. Edit a label to see live text and its insertion point, then click the magnified text to move the real cursor. Drag the top or right edge or the top-right handle to resize. **Settings → Selection magnifier** controls opacity, preferred width and maximum width. A narrow pane may temporarily shrink the frame without changing your saved width. It starts enabled, hides when nothing is selected and stays out of drawing exports.

## Transfer settings

Open **Settings → Import & export**. Choose which sections to include: **Workspace preferences**, **Key assignments** or **Themes and custom colors**. Choose **Export settings** to save a settings file.

On another installation, choose **Import settings**, select the file, then use **Apply imported settings** to confirm. You can import only the theme and keep your existing shortcuts. Settings files never include boards, tabs, workspace paths or file permissions.

[Workspace Studio guide on GitHub](https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/WORKSPACE-STUDIO.md)
`,

  privacy: `# Privacy & permissions

**Pick a folder you'd be comfortable using for drawings.** Revamped can read and change files in the workspace you explicitly grant it. A browser permission is not a backup; keep copies of important files.

Revamped has **no account, no analytics endpoint, no paid-feature unlock, and no server** for storing your drawings. Excalidraw is a separate website with its own [privacy notice](https://plus.excalidraw.com/privacy-policy); its normal network requests and any sharing you initiate there are outside the extension.

## Where things live

| Where | What lives there |
| :--- | :--- |
| Your selected folder | Standard \`.excalidraw\` drawings, locally imported PDFs or other files, subfolders, and local recovery copies when a board is deleted or a conflict copy is requested. |
| Your Chrome profile | Remembered folder handles, workspace/session state, preferences and recovery metadata. Removing the extension or resetting profile data can clear these. |
| The editor | The current drawing is passed to the active Excalidraw renderer so it can display and edit the scene. Opening a file in the website is not the same as keeping that file invisible to the site. |

## Why each permission exists

- **Site access** — content scripts run on \`https://excalidraw.com/*\` and nowhere else. They add the file browser and keyboard commands. A small page-side adapter talks to the live editor; it never receives local-directory handles.
- **Storage** — Chrome's extension storage keeps settings inside your profile. Direct file access uses the separate **File System Access** prompt when you select a directory. The extension does *not* request access to all websites, browser history, cookies or arbitrary downloads.
- **Toolbar click (\`activeTab\`)** — when you click Revamped on this project's GitHub release tag, it checks the tab address and title and compares the version with your install. The default tag check doesn't read the page body.
- **Optional release-list inspection (\`scripting\`)** — **off by default**. If you enable it and then click Revamped on the project's Releases listing, it may read visible release-link metadata from that tab. It gets no permanent site access, doesn't poll GitHub, request a token, read cookies, or send your drawings.
- **Workspace permission** — the system picker opens from an extension-owned page. File handles and file-system operations stay on the extension side; selecting a board passes its *scene*, not the directory, to the renderer. After you approve, a visible **Workspace access** tab keeps the temporary grant alive. Remove the extension to stop it accessing workspaces.

A remembered handle is **not** permanent access. Chrome can end a session's permission or ask again after restarting; Revamped can't grant it silently. See Chrome's [permission-persistence explanation](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api) and the [File System Access guide](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access).

Your OS, cloud-drive client or backup service may also sync a chosen folder. Pick a non-synced folder if you don't want that.

## What searches and crop links store

[Search inside boards](#/docs/explorer/search-inside-boards) checks the folder you choose and its subfolders only after you enter a query. It reads closed boards in the extension. Choosing a match opens that board in the editor. [PDF Find](#/docs/pdf/search-the-whole-pdf) reads embedded text locally. Neither search keeps a query history or persistent text index. The workspace still remembers open tabs, recent boards and camera positions.

[Jump to PDF source](#/docs/pdf/jump-to-pdf-source) stores a workspace record in this Chrome profile. It contains relative board and PDF paths, file and image IDs, content hashes, page, crop coordinates, rotation and zoom. The link adds no source path or token to the drawing, clipboard or downloads. Records can remain after deletion or Undo so Redo can restore a link. Removing the extension or clearing its data can erase those records.

## What happens when you open a PDF

The extension reads the PDF you chose into its own viewer. The parser, its worker, fonts and character maps ship in the ZIP; **nothing is sent to a remote conversion service**. The ordinary website doesn't receive the PDF bytes or directory handle.

A crop you deliberately drop on the drawing **does** enter the editor as image pixels and can be included wherever you save or share that drawing. The PDF is not embedded wholesale. Desktop imports belong on the labeled, extension-owned drop area — don't drop a private file elsewhere on the website, whose own canvas may have independent file handlers. Files of other types dropped into the private area are copied, not run.

## What a drawing export includes

Revamped renders drawing exports locally. Editable boards and **Export a copy** can retain deleted image data. SVG can include parts of an embedded image outside the crop and its original metadata. To share only what's visible, export a PNG or PDF and preview it first. See [Export a drawing](#/docs/export/sharing-cropped-images).

## In a sensitive mistake

Close open boards, resolve any unsaved edits, and follow the [uninstall steps](#/docs/install).
`,

  updates: `# Updates

> **If you have v0.1.0, start with the manual steps below.** There is no update screen in v0.1.0, so it can't notify you about newer releases. Later builds include the optional in-app check.

## Check GitHub releases

1. In the workspace, open **Settings → Import & export → Extension updates**. You can also click the Excalidraw Revamped icon in Chrome's Extensions menu.
2. To compare the whole release list at once, choose **Enable release-list checks**. This optional Chrome permission is off by default. Click **Open GitHub releases** and sign in to GitHub if asked. The list includes beta prereleases.
3. Once the list has loaded, click the extension icon. It finds the highest published numeric tag it can verify **on that page**, skipping drafts. It doesn't follow pagination, scan release notes or download anything. You can revoke the permission with **Turn off release-list checks**.

**No optional permission needed for one tag:** on the release list, open the **title** of the release you want — not its ZIP or its source-code tag — then click the extension icon. This compares that page's tag only.

If a checked version is newer, an arrow appears on the extension icon and the workspace toolbar shows that version. It means *a newer GitHub tag was found* — not that every release was checked, the ZIP was verified, or an update was installed. A matching or older tag is not an “up to date” check.

### What it reads

The extension only compares tags in this repository's numeric format, such as \`v0.2.0\`. On an explicit toolbar click it checks the active tab's address and, only for this repository's exact release-list or tag page, its title. The optional list check then reads release headings' identifiers, tag links, publication labels and timestamps. **Only numeric version strings leave the page.** It remembers only the highest newer version number — no title, URL, account connection, token or cookies. For automatic notifications use GitHub's own **Watch → Custom → Releases** outside the extension.

## Update the unpacked extension

1. **Save first.** Resolve any save warnings, export a copy if needed, and close your Excalidraw and workspace-access tabs.
2. Download [excalidraw-revamped-v0.8.1.zip](https://github.com/K0g1/Excalidraw-Revamped/releases/download/v0.8.1/excalidraw-revamped-v0.8.1.zip) and [check the download](#/docs/install/check-the-download). Skip GitHub's “Source code” archives.
3. Extract to a temporary folder. Replace the **extension files** in the same directory Chrome already loads. \`manifest.json\` must remain at its root. Leave your drawing folders untouched. Keeping the same directory, profile and extension ID preserves existing storage — do **not** uninstall or load a second copy from a different path.
4. Open \`chrome://extensions\`, find **Excalidraw Revamped**, click **Reload**, and reopen Excalidraw. In **Settings → Import & export → Extension updates**, verify the **Installed version** — not just the version printed on the ZIP.

A downloaded GitHub ZIP can't install itself over an unpacked Chrome extension on a personal Mac or Windows PC. Opening the release page is not an installation.

## If Chrome stages a signed update

This GitHub beta is **not** a Chrome Web Store distribution. On a future Chrome-managed distribution, Chrome can announce that a newer package is staged — a real staged update gets a badge, an in-workspace notice and an **Apply Chrome update** button.

The apply button only acts on a newer package reported by Chrome, never on a viewed tag. It refuses to reload if an Excalidraw tab, registered workspace tab, split editor or workspace-access page is open. Save, close the indicated tabs yourself, then apply.

## Upgrading to the PDF viewer

The source PDF stays in the workspace, and each crop is an embedded PNG. You don't need to convert your boards. Older crops stay visible, but only new crops on workspace boards can [jump back to the PDF](#/docs/pdf/jump-to-pdf-source). To roll back, restore the previous ZIP in the same extension folder and reload. Versions before v0.3.0 lack the PDF pane and generic file imports.
`,

  development: `# Build & verify

> This is an overview of the original build pipeline. For current commands, packaging requirements, and release checks, see the [developer guide in the repository](https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/DEVELOPMENT.md).

The installable is a **Manifest V3 extension**, not a separate web app. The primary canvas is the editor hosted at \`https://excalidraw.com/\`. It changes independently of this repository; a passing mocked test does not establish live compatibility.

## Build from source

Use Node.js 22 with npm, and Python 3.10 or later. From the repository root:

\`\`\`sh
npm ci --prefix editor-deps --ignore-scripts --no-audit --no-fund
node editor-deps/build.mjs
python3 pdf-renderer-deps/build.py
(cd extension/pdf-renderer-assets && sha256sum -c CONTENTS.sha256)
python3 scripts/check.py
python3 scripts/package.py
\`\`\`

The first command fetches locked dependencies for the second canvas, including the exact official \`@excalidraw/excalidraw\` revision recorded in \`editor-deps/package.json\`. The release ZIP contains the built runtime and its assets — installing it **doesn't** require npm or any third-party script download.

\`dist/excalidraw-revamped-vVERSION.zip\` is the installable, with \`manifest.json\` at the archive root. \`dist/SHA256SUMS.txt\` is a separate integrity check.

The packager enumerates runtime files under \`extension/\` in a fixed order, stores them with a fixed timestamp and mode, refuses symlinks and hidden files, checks declared entry points, and unpacks every file for a byte comparison. **The same built inputs produce the same ZIP.**

## Code map

| Files | Responsibility |
| :--- | :--- |
| \`extension/editor-core.js\`, \`editor-main.js\`, \`editor.js\` | The narrow compatibility adapter for the live editor. Scene data crosses the boundary; filesystem handles do not. |
| \`extension/editor-fit.js\` | Measures bound labels with their own font, handles wrapping and plans one scene edit. Shared by both panes so ordinary Undo/Redo can reproduce the layout. |
| \`extension/organize-layout.js\`, \`organize-worker.js\`, \`editor-organize.js\` | The mind-map planner and its transactional apply step. |
| \`extension/update-core.js\`, \`update-worker.js\`, \`updates-page.js\` | Compare an explicitly viewed release tag locally. Only a package already staged by Chrome can enter the native update path. |
| \`extension/workspace*.js\`, \`workspace-picker.*\` | User-initiated folder selection, persistent extension-owned handles, local file operations, revision checks and recovery. |
| \`extension/keyboard.js\` | Context-sensitive command routing and motion. |
| \`extension/app.js\`, \`ui-theme.js\`, \`styles.css\`, \`appearance.*\` | Workspace layout, onboarding, accessible controls, palettes and carefully scoped page styling. |
| \`extension/pdf-pane*.{js,mjs,css,html}\` | The read-only PDF.js pane, continuous scrolling, text search and crop geometry. |
| \`editor-deps/\`, \`extension/editor-pane.html\` | The separately packaged, locally served official editor used for split view. |
| \`tests/\`, \`scripts/\`, \`.github/workflows/\` | Automated checks, browser acceptance, deterministic packaging and a two-step release. |

## Live acceptance

The browser suite uses **temporary profiles and disposable workspaces**, never your Chrome profile or drawings. Installed checks load the actual extension ZIP. The pinned-editor lane uses a packaged editor on a synthetic board; the hosted-editor lane exercises live Excalidraw. The reports distinguish a browser pass from a component check and from blocked or skipped coverage.

The **Validate extension** workflow runs on \`main\` and \`candidate/**\` branches with read-only repository access. The build uploads the tested installation ZIP and its checksum. Acceptance artifacts include allowlisted reports, screenshots and checksums. They exclude browser profiles, raw browser traces, network captures and credentials.

### Upgrade contract

Check the artifact digest and the actual same-ID upgrade receipts for the release you want to verify. The Workspace Studio upgrade lane uses the original v0.8.0 ZIP to check existing boards, preferences and shortcuts.

\`fit-upgrade\` downloads the actual published v0.1.0 ZIP and checks its pinned SHA-256. It loads the old unpacked folder, creates disposable workspace state and draws against real disk files, replaces only the extension files at the *same absolute path*, and reloads. A fresh profile, a fixture initialized directly in a new version, a different extension ID or a changed old archive is not an upgrade pass.

## Release procedure

1. Push source and docs **without** a release request. Run the build and independent live audit, review its evidence, and resolve blocking findings. Keep unknowns in the release notes rather than claiming coverage.
2. With the owner's approval, change only \`.github/release-request.json\` in a **separate** commit on \`main\`. Set \`version\` to the manifest version, \`archive_sha256\` to the audited ZIP digest and \`repository_visibility\` to \`PUBLIC\` for this public repository. A normal source commit or a tag alone releases nothing.
3. **Publish approved Chrome ZIP** independently rebuilds from the pinned dependencies, repeats checks and refuses a mismatched digest. A short-lived \`contents: write\` job creates a draft, downloads the assets and checks them against the approved bytes, then publishes the beta as a GitHub **Pre-release**. It downloads both published assets again and verifies digest and tag. It never overwrites existing releases or retargets tags.
4. Check the release URL, tag/commit, downloaded archive's SHA and asset names.

## PDF renderer

The dependency recipe downloads the exact published PDF.js tarball, verifies its SHA-512 before extraction, and writes only the selected Mozilla runtime and licenses. The packager checks all **196 asset hashes** against a separately pinned inventory, rejecting missing, changed or extra files. To build offline, supply the same verified tarball with \`--archive\`.

## Third-party notices

The distribution includes \`editor-vendor/THIRD-PARTY-NOTICES.txt\` and separate notices under \`editor-vendor/notices/\`. The split renderer uses Excalidraw's licensed package; the install ZIP includes the upstream notices. These apply to their respective third-party material, not as a blanket license for this repository.
`,

  releases: `# Release notes

For the install ZIP and checksum, use [GitHub Releases](https://github.com/K0g1/Excalidraw-Revamped/releases). Skip the *Source code* archives.

## Workspace Studio

**v0.8.1.** Add a branch immediately and select its arrow with **Command + Control + arrow** on Mac or **Ctrl + Alt + arrow** on Windows/Linux. Use any of the four directions. Press Enter to write the relationship, Esc to finish and Tab to follow the arrow to its new shape. Shift + Tab walks back. Backtick cycles rectangle → text → oval → diamond. [All four directions and the Chrome shortcut conflict](#/docs/keyboard/create-and-connect).

- On Mac, hold **Command** and tap **→ → ↑** to preview three branches from the same shape. Release Command to add them together and select the last new shape. Esc before release cancels the preview; one Undo removes the batch after release. [Preview branches on Mac](#/docs/keyboard/preview-branches-on-mac)
- Connect existing shapes: click the first node without Shift, Shift-click the next nodes, then press Option/Alt + K. Starting with Shift and explicit Option/Alt + M marks still work.
- Read and edit the selected label without zooming in. [Selection magnifier](#/docs/appearance/read-small-objects-without-zooming)
- Choose from 25 interface themes, tune individual colors, or transfer your choices. [Workspace Studio](#/docs/appearance)
- Configure a default shape and its outgoing arrow, control each inherited branch property, and assign an alternate shortcut.
- Choose edge-touching box selection and protect connections from incidental drags. Zen mode now tucks the workspace tabs away.
- Choose **Fit shapes while editing their labels** to resize the box as you type. On an ordinary attached arrow, the tip and its existing caption follow the changing box before you finish editing. Locked elements and routes that cannot be updated safely stay protected.
- Set the proportional resize step in **Movement → Scale up (%)**. Option/Alt + E enlarges the shape and text; Option/Alt + C uses the inverse factor. The original defaults are 125% and 80%.
- Option/Alt + Shift + E fits a shape attached to a labeled arrow. Its endpoint and caption update immediately; a genuinely locked or unsafe route is left alone.
- Choose **Fit shapes after editing their labels** instead of live fitting. When you finish a changed label, the box fits automatically and an ordinary attached arrow’s tip and existing caption follow. No extra Fit shortcut or nudge. Manual Fit remains the default. [Fit after editing a label](#/docs/fit/fit-after-editing-a-label)
- Option/Alt + E and C now update labeled arrow endpoints and text in the same step as the attached shape. One Undo restores them together.
- Deleting a keyboard-created child also removes the arrow generated for it. Manually created arrows aren't designated branch connectors.

[v0.8.1 release notes, ZIP and checksum](https://github.com/K0g1/Excalidraw-Revamped/releases/tag/v0.8.1)

## v0.8.0: arrange your workspace

Organize and Optimize keep eligible arrow labels and connected images. Switch between box and lasso selection. Set up continuous graph or dot paper; pin, color and reorder folders in the explorer. Option/Alt + Shift + I cycles an expanded fill palette. [Read v0.8.0 notes](https://github.com/K0g1/Excalidraw-Revamped/releases/tag/v0.8.0)

## v0.7.0 beta

[Download the ZIP](https://github.com/K0g1/Excalidraw-Revamped/releases/download/v0.7.0/excalidraw-revamped-v0.7.0.zip) · [Full notes and checksum](https://github.com/K0g1/Excalidraw-Revamped/releases/tag/v0.7.0) · [Update in place](#/docs/updates/update-the-unpacked-extension)

- [Scroll through PDFs](#/docs/pdf/continuous-scrolling-and-slide-shortcuts) across page breaks or turn slides from the canvas with \`Alt + Page Down\` and \`Alt + Page Up\`. [Find](#/docs/pdf/search-the-whole-pdf) searches embedded text throughout the PDF.
- Select a new crop on its original workspace board and [jump to its PDF source](#/docs/pdf/jump-to-pdf-source). The image travels with the drawing. The link stays in this Chrome profile.
- [Paste an indented outline](#/docs/keyboard/paste-outline-as-mind-map) to create editable shapes and arrows, or [insert a missing step](#/docs/keyboard/insert-shape-into-arrow) into a straight arrow. Each action takes one Undo.
- [Search inside boards](#/docs/explorer/search-inside-boards) across a local folder, including closed boards and subfolders. Choose **Back to previous view** to return to your place.
- [Fit a shape when you finish editing](#/docs/fit/fit-after-editing-a-label) instead of resizing it as you type. Manual fitting remains the default.

Revamped checks for drafts before moving or trashing a board or its parent folder. If the original folder disappears, [recovery copies](#/docs/recovery/common-situations) can go to the workspace root. This release also fixes short arrow direction, grid spacing between boards and keyboard focus when returning from a PDF.

**Before sharing**, remember that an editable drawing can retain deleted images. [Export a PNG or PDF](#/docs/export/sharing-cropped-images) and check it first.

## v0.6.0 — Organize and connections

- Keep connected large headings closer together. **Optimize Connections** straightens eligible links without moving their endpoints’ shapes.
- Resize an unlocked shape even when an attached connector has manual bends.
- Drag a tab or explorer file onto a side of the canvas to open a split there. Use Settings to adjust how branches inherit fill and size, whether the camera follows a new branch, and when held arrow-key movement starts.
- Enable automatic text fitting to grow a shape with its label.

## v0.5.0 — Remember your place

Boards remember pan and zoom. Autosave keeps up with continuous drawing, and the explorer highlights the active board.

## v0.4.0 — the tidy-and-ship beta

- **Files and folders** — right-click a row in the file explorer and choose **Rename**. The explorer follows the board you switch to. On reload, Revamped restores the last disk-backed board and uses that file for autosave once Chrome has granted access.
- **Organize** — select the part of the map you want to arrange, or clear the selection to work across the active whiteboard. The new layout gives important nodes more room and favors straighter arrows when it can route them safely. Undo to go back.
- **Connect in click order** — click the first shape, then Shift-click the next ones, then press \`Alt + K\`. \`Alt + M\` is still there for explicit marking.
- **Export** — download the active whiteboard as SVG, PDF or PNG. Choose the PNG resolution. This does not replace the editable board or **Export a copy**.
- **Themes** — choose a different accent palette without changing the colors of shapes, text or images on the board.

> **Verification.** All **24 installed Chrome tracks and 172 named checks passed**, including a same-ID upgrade from published v0.3.0. The archive is 26,249,592 bytes with SHA-256 \`b288c4f5b07ae74253b5c5e0cea9b59c17228dde1ea66072d44b223ee37845b4\`.

## v0.3.0 — Organize, PDFs and imports

- **Organize a mind map** — tidy bound shapes and connectors on the active whiteboard. Select a shape or arrow to work on its connected map; clear the selection to organize all connected maps. One Undo restores the previous layout.
- **Scale shapes with their text** — \`Alt + E\` and \`Alt + C\`. To resize only the shape, use \`Alt + ]\` or \`Alt + [\`.
- **PDF crops and folder imports** — open a local PDF next to a whiteboard, drag a box around a figure, and drop it onto the canvas as a normal embedded PNG. Drag desktop files onto a folder's labeled private drop area; boards, PDFs and ordinary files are copied in. **Copy workspace-relative path** is available in the context menu.
- **Fit labels and check for updates** — \`Alt + Shift + E\` fits a shape around its label without changing type size. **Settings → Extension updates** shows the installed version and compares tags on request.

> **Verification.** All **20 installed tracks (146 checks)** passed across three runs that built the same exact ZIP. The published v0.1.0 test reused the extension folder, Chrome profile and ID, and retained workspace data, settings and custom resize bindings. ZIP: 26,172,251 bytes, SHA-256 \`787e2033c46f40e8341c3cd8a54aad1948004648a29de86d74fa1f4e6b336901\`.

## v0.2.0 — internal checkpoint (unreleased)

There was no public release or install asset for v0.2.0. It combined **Fit shape to text**, custom geometry settings and consent-based update checks as an engineering checkpoint between v0.1.0 and v0.3.0. Already on v0.1.0? Update directly to the newest release.

## v0.1.0 — the first beta

- **Keyboard-first canvas** — \`Ctrl + Enter\` then \`Ctrl + →\` to create a connected shape; \`Alt + →\` moves focus through the diagram.
- **Local workspace** — put two different boards in a folder, then use **Split view**. Each pane edits its own standard \`.excalidraw\` file.
- **Palette and shortcuts** — \`Ctrl + K\` for the command palette, \`Ctrl + /\` for the shortcut reference. Move and resize steps, hold speed and navigation animation are adjustable.

The ZIP was 21,331,582 bytes with SHA-256 \`94ba3b6ee72f2be35f060b7308adbc0c9a760c7d76ce1e8da8e6e3a31aa5581d\`. Ten of eleven dedicated VMs passed in the first cloud run, and an organizer-only recheck of the identical ZIP passed all eleven checks.

**Known gaps in the first beta:** no private links to individual drawing objects, and no permanent emptying of the workspace trash. Browser-owned clipboard and picker commands retain their native Chrome behavior.

## What the tests do not claim

Check the individual receipts for the browser, platform and version exercised. Linux Chromium is **not** native macOS or Windows certification, and cloud frame times do not establish performance on a particular laptop display. A hosted-editor pass describes the live site at the time it was tested; later site changes can affect extension compatibility.
`,
});
