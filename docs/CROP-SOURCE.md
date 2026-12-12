# Jump to PDF source

Select one [PDF crop](PDF-WORKSPACE.md) on its original workspace whiteboard. Click **Jump to PDF source** in the top toolbar or choose it from **Workspace options**. To use the keyboard, press **⌘K** on Mac or **Ctrl+K** on Windows, type **Jump to PDF source**, and press **Enter**. You can assign a shortcut in **Settings → Customize shortcuts**.

The PDF opens beside your board with the original area selected. Revamped restores the page, rotation and zoom, including **Fit width**. If the same PDF is already open, the viewer jumps in place. You can adjust the selection and add another crop without changing the image already on your board.

If two whiteboards are open side by side, save your work and close the split first. The command won't close a whiteboard for you.

## When a link doesn't open

- Choose the original image. Crops created before v0.7.0, pasted or duplicated images, copies of a whiteboard and crops added to a canvas without a workspace file have no source link.
- Use Revamped to rename a PDF, board or parent folder, or to move a board. The link follows these changes. Moving or renaming a file outside Revamped can break the link. Return the original file to its previous location rather than replacing it with a different PDF.
- If the PDF or image bytes changed, Revamped stops instead of showing a potentially unrelated page. You can still open the new PDF in **Files** and select a fresh crop.
- If access was revoked, choose **Reconnect folder**. If the extension couldn't save a link, the embedded PNG still works.

## What stays local

The editable drawing contains the selected PNG. The extension stores its source separately in the current Chrome profile, scoped to the workspace. This record contains relative board and PDF paths, image and file IDs, content hashes, the page, selection coordinates, rotation and zoom. The reference adds no path, URL or source token to the drawing, clipboard or exports. Sharing a drawing still shares its embedded image content.

Selecting a crop or reopening a board does not read a PDF. The jump checks the original file only when you ask. It doesn't search other folders or contact a server. Local link records may remain after deleting or undoing a crop so that Redo can restore the link. Removing the extension or clearing its data can erase those records.
