# Privacy and permissions

**Pick a folder you'd be comfortable using for drawings.** Revamped can read and change files in the workspace you explicitly grant it. A browser permission is not a backup; keep copies of important files.

| Where | What lives there |
| :--- | :--- |
| Your selected folder | Standard `.excalidraw` drawings, locally imported PDFs or other files, subfolders, and local recovery copies when a board is deleted or a conflict copy is requested. |
| Your Chrome profile | Remembered folder handles, workspace and session state, preferences, draft drawings, recovery snapshots and local crop links. Removing the extension or resetting profile data can clear these. |
| The editor | The current drawing is passed to the active Excalidraw renderer so it can display and edit the scene. Opening a file in the website is not the same as keeping that file invisible to the site. |

### Why the extension needs permission

- **Site access:** content scripts run on `https://excalidraw.com/*`, not on other sites. They add the file browser and keyboard commands. A small page-side adapter talks to the live editor; it does not receive local-directory handles.
- **Storage:** Chrome's extension storage keeps settings inside your profile. Direct file access uses the separate **File System Access** prompt when you select a directory. The extension does not request access to all websites, browser history, cookies, or arbitrary downloads.
- **Toolbar click (`activeTab`):** when you click Revamped on this project's GitHub release tag, it checks the tab address and title and compares the version with your install. The default tag check doesn't read the page body. A private release still requires signing in to GitHub yourself.
- **Optional release-list inspection (`scripting`):** off by default. If you enable it and then click Revamped on this project's Releases listing, it may read visible release-link metadata from that tab. It does not get permanent site access, poll GitHub, request a token, read cookies, or send your drawings. You can keep using the tag-by-tag check without this permission. [Update controls and how to turn this off](UPDATES.md).
- **Workspace permission:** the system picker is opened from an extension-owned page. File handles and filesystem operations stay on the extension side; selecting a board passes its scene, not the directory, to the renderer. Choose a different folder if you no longer trust the existing one. After you approve, a visible **Workspace access** tab stays open to keep the temporary grant alive. Closing that tab (or restarting Chrome) may require you to reconnect. Remove the extension to stop it accessing workspaces.

Revamped does not include an account, analytics endpoint, paid-feature unlock, or server for storing your drawings. Excalidraw is a separate website with its own [privacy notice](https://plus.excalidraw.com/privacy-policy). Its normal network requests and any sharing you initiate there are outside the extension. Your OS, cloud-drive client, or backup service may also sync a chosen folder. Pick a non-synced folder if you don't want that.

A remembered handle is not permanent access. Chrome can end a session’s permission or ask again after restarting; Revamped cannot grant it silently. [Chrome’s permission-persistence explanation](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api) describes the browser’s choices.

The [Chrome File System Access guide](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access) explains the browser’s consent model and why a returning browser session may ask for permission again. For a sensitive mistake, close open boards, resolve any unsaved edits, and follow [the uninstall steps](USER-GUIDE.md#install-or-update).

### What your workspace remembers

[Folder pins, icons, colors, highlights and custom order](USER-GUIDE.md#sort-and-pin-folders) use names and relative paths in this Chrome profile, separately for each workspace. Sorting by size or modification date reads file metadata on demand. Changing the display order doesn't move files or create a settings file in your folder.

Creating or renaming a folder changes it on disk. A [confirmed folder move](USER-GUIDE.md#move-a-folder-on-disk) reads and copies the folder contents, verifies the copies, then removes source entries individually. An interruption can leave copies in both locations. Before removing a board or PDF, Revamped verifies a temporary copy in this workspace’s private browser storage. It holds one file at a time and removes the copy after a safe move or verified rollback. If recovery is still pending, that file stays in this profile until you recover it.

Your [selection mode](CANVAS-TOOLS.md#box-and-lasso-selection) and [canvas paper](APPEARANCE.md#canvas-paper) apply across local workspaces in this profile. The drawing panes receive those preferences to display them. They aren't saved in the drawing or its exports.

### What searches and crop links store

[Search inside boards](BOARD-SEARCH.md) reads drawings in the chosen folder and its subfolders only after you enter a query. Closed boards are checked in the extension. Selecting a match opens that board in the editor. [PDF Find](PDF-SEARCH.md) reads embedded text locally. Neither search saves a query history or a persistent text index.

[Jump to PDF source](CROP-SOURCE.md) uses extension data in this Chrome profile. Each workspace keeps relative board and PDF paths, image and file IDs, content hashes, the page, crop coordinates, rotation and zoom. These details stay outside the drawing and downloads. Records can remain after Undo or deletion so Redo can restore a link. Removing the extension or resetting the profile can erase the links.

### What happens when you open a PDF

The extension reads the PDF you chose into its own viewer. The parser, its worker, fonts and character maps ship in the ZIP; it does not send PDFs or file listings to a remote conversion service. The ordinary website does not receive the PDF bytes or directory handle. A crop you deliberately drop on the drawing **does** enter the editor as image pixels and can be included wherever you save or share that drawing. The PDF is not embedded wholesale. Desktop imports belong on the labeled, extension-owned drop area. Do not drop a private file elsewhere on the website; its own canvas may have independent file handlers. Files of other types dropped into the private area are copied, not run. No additional Chrome, Finder, native messaging or Downloads permission is requested by this feature.

### What a drawing export includes

**An editable drawing is not a redacted copy.** If you reopen a board and delete an image, the saved `.excalidraw` file and **Export a copy** can still contain the original image data. SVG can also include pixels outside a crop and the image’s metadata.

Revamped renders [drawing exports](DRAWING-EXPORTS.md#sharing-cropped-images) locally. To share only what’s visible, use **Export drawing** to create a PNG or PDF. Open the result and check it before sending.
