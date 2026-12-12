# Search inside boards

To find a label such as **complement** across a course folder, right-click that folder in the explorer and choose **Search inside boards**. With the folder selected, **Shift+F10** also opens its menu.

For the whole workspace, use the magnifying glass beside **Search files**. The folder button at the top of the dialog lets you change the scope. Typing directly in **Search files** still filters names only.

1. Type a word or phrase. The search includes subfolders and ignores case, repeated spaces and line breaks.
2. Choose a result or use **↑ / ↓** and **Enter**. Enter from the field opens the first result once it appears. Each matching box has its own row, even if two boxes have identical text. Check the path below the snippet to distinguish boards with the same name.
3. The editor centers the matching label and briefly outlines it. If the board is already open in the other pane, the editor uses that pane. **Back to previous view** in the explorer restores the last linked board, position and zoom. The adjacent **×** dismisses the return button.

**Esc** closes the dialog and cancels the search. Changing the query also stops the previous scan.

## What gets searched

Search reads text elements, including labels inside shapes, and frame names in visible `.excalidraw` boards. For either open pane, it uses the current drawing, including edits still waiting to save. Other boards are read from disk. Opening a hit uses the normal save and recovery checks. If a file changes after a search, run the search again.

No scan starts until you open the dialog and type. The extension processes closed boards locally and keeps no search history or persistent text index. Only a selected board opens in the editor. The usual workspace records still track opened tabs, recent boards and camera positions.

Search skips deleted elements, hidden files and folders, recovery drafts, trash, PDFs, images and other attachments. Ordinary board folders named `Drafts`, `Backups` or `Attachments` are searchable. The extension skips trash and system or tool folders such as `$RECYCLE.BIN` and `node_modules`. It does not read text from pictures.

## If a result is missing

Check the folder above the search field. If access changed, reconnect the workspace. The count below the field flags unreadable or oversized files. For a large collection, choose a smaller folder. If many labels match, type a longer phrase.

A search accepts up to 128 characters and shows up to 150 matching elements. Each disk scan checks at most 1,024 boards, 1,024 directories and 20,000 entries. It skips files over 32 MiB and limits total reads to 256 MiB. A scan that reaches its work or time budget reports partial results. A stalled drive can take longer to respond.
