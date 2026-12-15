# Put part of a PDF on a whiteboard

**Open your board first.** In the workspace explorer, open a PDF. By default, the PDF opens to the right of your board. To put it on the left, drag the PDF from the explorer to the left side of the drawing area. If your PDF isn’t in the workspace yet, select its destination folder in the explorer, then drag the file onto the labeled private drop area. Use the plain local workspace, not an Excalidraw collaboration link.

**New in v0.7.0:** Scroll straight from one page to the next. The page number follows you as you scroll. In v0.6.0, the viewer shows one page at a time.

In either version, use the **‹** and **›** arrows or type a page number and press Enter. When the viewer has focus, **Page Up** and **Page Down** jump one PDF page at a time. In v0.7.0, with the canvas focused, use **Option/Alt + Page Up** or **Option/Alt + Page Down** to turn slides without leaving your notes. Choose **Find** to [search for text across pages](PDF-SEARCH.md).

1. On any visible page, drag the crosshair from one corner of a diagram to the opposite corner. The box stops at the edge of the page where you started.
2. Drag any corner to adjust the edges. You can zoom, rotate, or switch pages and return to that page’s box while the PDF stays open.
3. Press **inside** the box, drag it onto a spot on the canvas, and release. The board receives an ordinary PNG image, not the PDF, a file link, or an editable collection of PDF objects. Dropping outside the board does not insert it.
4. Move or resize the image with Excalidraw’s normal controls. One Undo removes the whole insertion. If you opened a workspace board, wait for the save status to settle. The embedded image stays with the drawing even if you later move the PDF.

**Return to the source:** Select one original crop created in v0.7.0 on a workspace board. Choose **[Jump to PDF source](CROP-SOURCE.md)** to reopen the original page with the region marked. The link stays in this Chrome profile, separate from the drawing.

**With a keyboard:** choose **Set crop**. Use arrow keys on the selection to move it; Tab to a corner and use the arrows to resize it. Hold Shift for larger steps. Press Enter or choose **Add to canvas** to insert at the canvas center. Escape clears the box. **Canvas** returns focus to the board. Choose **Fit width** to fit each page to the pane, even when a PDF mixes portrait and landscape pages. Holding Space while dragging pans the page instead of drawing another box.

## Drop a file into a folder

Select the destination folder in the explorer first, or right-click it and choose **Import files here**. Check the destination shown under **Drop files here**. For the top level the label says **Into workspace root**. Drag files from Finder or your system file manager **onto that labeled area**, not onto a folder row or the whiteboard. Only this area receives desktop file imports privately. The extension copies bytes into the selected workspace; it does not move the source. If a name already exists, the new file gets a numbered name instead of overwriting the original.

- Drop up to **32 files**, **64 MiB per file** and **256 MiB per drop**. Hidden or reserved names and unsafe filenames are rejected. A failed file is not proof the entire batch failed: read the import result and check which copies landed before retrying.
- Boards and PDFs open in Revamped. Other ordinary files can be stored but don’t get a preview or an executable action. You can [move a folder of whiteboards and PDFs](USER-GUIDE.md#move-a-folder-on-disk) in Revamped. Use your file manager for folders with hidden entries or other file types. Drag loose files, not a directory tree.
- A folder or file’s right-click menu can **Copy workspace-relative path** when clipboard access is available. For example, it copies `Readings/Week 3`, not an absolute path. **There is no Open in Finder command.** Desktop Chrome does not expose the physical path of a picked workspace or a way to reveal that handle in Finder. Open the workspace folder you originally chose in Finder and follow the copied path.

**Rename a reference:** right-click the PDF or its folder and choose **Rename**. Renaming a PDF changes its name on disk, not its page contents. An open PDF keeps its current page and crop when its new name still ends in `.pdf`. For example, entering `Lecture 1.2` keeps the `.pdf` extension. If you enter a different extension, review the proposed name before confirming. Changing an extension does not convert a file. Other attachment formats can also be renamed. The board-only move, duplicate and trash commands do not apply to ordinary attachments.

## Limits of the viewer

This is a read-only PDF reference pane. Find uses the embedded text layer and does not run OCR. The v0.7.0 viewer uses the bundled copy of [Mozilla PDF.js](https://github.com/mozilla/pdf.js) to draw the visible pages and their immediate neighbours. As you scroll back, the viewer redraws earlier pages and restores their crop boxes. A crop is pixels: zoom in to inspect small details before placing it. The export is capped at four million pixels, 3,072 pixels per side and 12 MiB of PNG data. Larger source pages are scaled down; choose a smaller region if a figure would be too dense. PDFs over 64 MiB cannot be opened here.

The viewer does not run scripts, open attachments, submit forms, activate links or play embedded media. Password-protected PDFs require an unlocked copy you’re allowed to use; PDFs that forbid copying can be viewed without cropping or text search. Closing the PDF discards its selection boxes, not images already inserted on the board.
