# Update Excalidraw Revamped

**If you have v0.1.0, start with the manual steps below.** There is no update screen in v0.1.0, so it cannot notify you about this release. Later builds include the optional in-app check below.

## Check the private GitHub releases

1. In the workspace, open **Settings → Extension updates**. You can also click the Excalidraw Revamped icon in Chrome’s Extensions menu.
2. To compare the release list at once, choose **Enable release-list checks**. This optional Chrome permission is off by default. Click **Open GitHub releases** and sign in to GitHub if asked. The [release list](https://github.com/K0g1/Excalidraw-Revamped/releases) includes beta prereleases.
3. Once the list has loaded, click the Excalidraw Revamped icon in Chrome’s Extensions menu. It finds the highest published numeric tag it can verify **on that page**, skipping drafts. It does not follow pagination, scan release notes or download anything. You can revoke the permission using **Turn off release-list checks**.

**No optional permission needed for one tag:** On the release list, open the **title** of the release you want, not its ZIP or its source-code tag. Then click the extension icon. This compares that page’s tag, not the whole list.

If a checked version is newer, an arrow appears on the extension icon, and the workspace toolbar shows that version. It means **a newer GitHub tag was found**, not that all releases were checked, the ZIP was verified, or an update was installed. A matching or older tag is not an “up to date” check. A sign-in page, missing release, unrecognized title, unrelated repository or unsupported tag does not set a notice.

The extension only compares tags in this repository’s numeric format, such as `v0.2.0`; GitHub’s “Pre-release” label works with those tags. It does not poll GitHub. On an explicit toolbar click, it checks the active tab’s address and, only for this repository’s exact release-list or tag page, its title. The optional list check then reads the release headings’ identifiers, tag links, publication labels and timestamps on that page. Only numeric version strings leave the page. The extension remembers only the highest newer **version number**, not a title or URL. It has no ongoing GitHub host permission, account connection, personal access token, or access to your cookies. For automatic private-release notifications, you can use GitHub’s own **Watch → Custom → Releases** control outside the extension.

## Update the unpacked extension on Mac or Windows

1. **Save first.** Resolve any save warnings, export a copy if needed, and close your Excalidraw and workspace-access tabs.
2. Download the release asset named `excalidraw-revamped-vX.Y.Z.zip` from the [private releases page](https://github.com/K0g1/Excalidraw-Revamped/releases). GitHub’s “Source code” archives are not the install package.
3. Extract the ZIP to a temporary folder. Replace the **extension files** in the same directory that Chrome already loads. `manifest.json` must remain at the root of that directory. Leave your drawing folders untouched. Keeping the same directory, profile and extension ID preserves the existing extension’s storage; do **not** uninstall it or load a second copy from a different path.
4. Open `chrome://extensions`, find **Excalidraw Revamped**, and click its **Reload** icon. Reopen Excalidraw. In **Settings → Extension updates**, verify the **Installed version**, not just the version printed on the ZIP.

A private GitHub ZIP cannot install itself over an unpacked Chrome extension on a personal Mac or Windows PC. Opening the release page is not an installation. Chrome documents the [supported distribution methods](https://developer.chrome.com/docs/extensions/how-to/distribute/).

## If Chrome itself stages a signed update

This GitHub beta is **not** a Chrome Web Store distribution. On a future Chrome-managed distribution, Chrome can announce that a newer package is staged. A real staged update gets a badge, an in-workspace notice and an **Apply Chrome update** button. On a recognized Web Store channel, **Check Chrome for updates** asks Chrome to check that channel; it does not check GitHub, and Chrome may throttle repeated requests.

The apply button only acts on a newer package reported by Chrome, never on a viewed tag. It refuses to reload if an Excalidraw tab, registered workspace tab, split editor or workspace-access page is open, or if it cannot check safely. Save, close the indicated tabs yourself, then apply. If you navigated away from a registered workspace, close that tab too. Chrome installs its own package. Reopen the update screen and verify the installed version.

References: [Chrome’s extension update lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/extensions-update-lifecycle), [the runtime API](https://developer.chrome.com/docs/extensions/reference/api/runtime#event-onUpdateAvailable), and [the temporary activeTab permission](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).

**Upgrading to the PDF viewer:** v0.3 uses the same unpacked-extension update procedure above. The source PDF stays in the workspace. A placed crop is saved as an ordinary embedded PNG, with no new board file format to migrate. To roll back, use the prior ZIP in the same extension folder and reload; earlier versions will not show the PDF pane or generic file imports.
