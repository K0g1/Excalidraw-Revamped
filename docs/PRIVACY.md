# Privacy and permissions

**Pick a folder you'd be comfortable using for drawings.** Revamped can read and change files in the workspace you explicitly grant it. A browser permission is not a backup; keep copies of important files.

| Where | What lives there |
| :--- | :--- |
| Your selected folder | Standard `.excalidraw` drawings, subfolders, and local recovery copies when a board is deleted or a conflict copy is requested. |
| Your Chrome profile | Remembered folder handles, workspace/session state, preferences, and recovery metadata. Removing the extension or resetting profile data can clear these. |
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
