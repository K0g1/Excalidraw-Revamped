# Keyboard reference

**Mod** means **⌘** on Mac and **Ctrl** on Windows/Linux. **Alt** means Option on Mac. A chord like **Mod + →** means hold the modifier and tap the right arrow. Open the workspace’s **Keyboard shortcuts** window to search by command, category or current binding. The running extension is the source of truth if you have customized it.

## Try a three-node map

1. Focus your board. **Mod + Enter** creates a rectangle, even if the board is empty. Press **Enter** to write its label; finish editing with **Esc** or the editor’s normal **Mod + Enter**.
2. **Mod + →** creates a neighbor and a bound arrow. **Mod + ↓** grows another branch from the current node. By contrast, another **Mod + Enter** creates a neighbor *without* connecting it.
3. Press **Alt + Enter** to focus the first visible element. **Alt + F** follows an outgoing arrow: the first press focuses the connector, the next its destination. **Alt + A** follows it back.
4. To connect two existing shapes, focus the first and press **Alt + M**. Navigate to the second, press **Alt + M**, then **Alt + K**. The arrow points from the first mark to the second.
5. Tap a plain arrow to nudge the selection, or hold two arrows (e.g. **↑ + →**) to move diagonally. Release both keys to stop.

The dashed outline is **focus**: the next keyboard target. Moving it need not change the native selection. **Marks** are an ordered selection, not the same as focus. In select mode, navigating adds the focused elements to the mark list; leave it before starting an independent selection.

## Canvas commands

| Keys | What they do |
|---|---|
| Mod + Enter | Add a separate shape on the right. Other directions for unconnected shapes are available in the palette and can be bound. |
| Mod + ↑ / → / ↓ / ← | Create a shape and a bound connector in that direction. |
| Alt + ↑ / → / ↓ / ← | Walk between shapes in that direction, preferring connected shapes. |
| Alt + Enter; Alt + X | Focus the first visible element; clear the focus ring. |
| Alt + N / P | Focus the next / previous element in drawing order. |
| F8 | Step through the members of a group. |
| Alt + F / A | Follow outgoing / incoming connections, including the arrow itself. |
| Alt + G / B | Jump to the next / previous disconnected part of a diagram. |
| Alt + M; Alt + Shift + M | Mark or unmark the target; toggle selection while navigating. |
| Alt + K | Link the marked pair in order, or link from the last focused shape to the current one. |
| Alt + Backspace | Remove the targeted element or marked selection. |
| Alt + Q | Focus the native properties controls. Navigate the controls with Tab and arrow keys. |
| Tab | First press opens the type switcher; press it again to cycle the targeted shape or connector. Escape closes the switcher. Outside drawing context, Tab remains normal keyboard navigation. |
| Alt + E / C | Grow / shrink the target or selection. |
| Enter | Open the native label editor, crop a selected image, or complete the current drawing operation, according to context. |
| Mod + Alt + L; / | Save a named component; search and insert a fresh copy. |
| Mod + Alt + M | Search, rename or remove saved components. Removing one never deletes shapes already on a board. |
| Mod + Alt + Shift + L | Import supported items from a local .excalidrawlib file. |
| Mod + Alt + Shift + T | Open the native Mermaid tool when the installed editor exposes it. |
| Mod + Alt + Shift + O | Convert a selected closed freehand loop to a shape. Open strokes remain intact. |
| Mod + Alt + Shift + Y | Toggle pen mode on a host/device that exposes the pen control. |

**Style cycles.** Hold Alt and press **O** for stroke color, **I** for fill color, **W** for stroke width, **L** for fill pattern, **D** for sketchiness, or **T** for opacity. For a text element or a bound label, use **U** for size, **Y** for font, or **J** for alignment. The extension changes drawing data using ordinary Excalidraw element properties. It does not rasterize the result. Native shortcut actions such as **Mod + G** (group) and **Shift + 1** (fit drawing) remain available.

## Movement

- A plain tap moves **1 canvas unit**; a Shift-arrow tap moves **5** by default. Zoom affects their size on the screen, not in the file. A fine tap uses **Mod + Alt + Shift + arrow** for **0.25** units.
- Hold any combination of two perpendicular arrows to move along the diagonal. The vector is normalized: a diagonal hold has the same speed as a horizontal or vertical hold. Opposing keys cancel that axis. Movement ends on key release, window blur, tab hiding or a board switch.
- In **Settings**, adjust tap distances, initial speed, acceleration, delay before a hold starts, resize steps, and the fine/coarse modifiers. Conflicting modifier choices are rejected. A remapped direction works for continuous movement too.
- Viewport panning is interruptible; animation respects reduced-motion preferences. To disable it entirely, turn off **Animate navigation**. Holding a key does not require the system’s key-repeat setting.

### Native drawing tools

The **Native tools** section lists the host's letter and number bindings separately. Except for the original image picker shortcut, you can rebind a letter without losing the number. Selection is **V / 1**, rectangle **R / 2**, diamond **D / 3**, ellipse **O / 4**, arrow **A / 5**, line **L / 6**, freehand **P / 7**, text **T / 8**, image **9**, and eraser **E / 0**. Other tools include **N** sticky note, **H** hand, **F** frame, **K** laser, and **B** bucket fill. **S**, **G** and **Shift + F** open the native stroke, background and font pickers. You can reach native commands such as *edit line points* and *toggle text auto-resizing* from the palette without taking a key away from a Blankpaper action.

## Workspace shortcuts

| Keys | Action |
|---|---|
| Mod + K; Mod + / | Search commands; open keyboard settings. |
| Mod + Alt + A / Q / W | Browse boards, favorites, or workspace folders. |
| Mod + Alt + O / N | Open a workspace board / create a board. |
| Mod + O | Import an existing .excalidraw file as a new board, not a replacement. |
| Mod + Shift + E | Download a .excalidraw copy of the active board without overwriting the workspace. |
| Mod + Shift + F | Create a folder. |
| Mod + Alt + D; Mod + Shift + M | Duplicate or move a board. |
| Alt + Shift + ↓ / ↑ | Next or previous tab. |
| Alt + Shift + ← / → | Move the current tab left or right. |
| Alt + Shift + N / D | New board tab or duplicate tab. |
| Alt + Shift + Backspace; F2 | Close the current tab; rename the board. |
| Alt + Shift + P | Switch focus to the other split pane. |
| Mod + B / Mod + Shift + B | Toggle the explorer / open workspace settings. |

Blankpaper gives **Mod + K** to the command palette. Use **Mod + Shift + K** for the native element-link command in this workspace. Ordinary text editing and native dialogs keep their own keyboard handling. Some OS or browser shortcuts cannot be intercepted by a webpage; select a different binding if your system reserves a chord. Cut, copy, paste, paste as plain text, copy as PNG and the style clipboard commands are shown for reference. Chrome or Excalidraw owns these keys; the extension leaves them unchanged and does not ask for clipboard access. The image picker likewise keeps its original **9** shortcut and native button. Those commands cannot be reassigned or run from the command palette. The filesystem and Chrome permission prompts always retain their native keyboard handling.

## Scope and sources

The [Blankpaper keyboard guide](https://blankpaper.dev/guides/keyboard-diagramming), [its recorded keyboard workflows](https://blankpaper.dev/workflows), and the [shortcut reference shipped with the public Blankpaper editor](https://blankpaper.dev/?shortcuts=1) were used to identify the drawing, navigation, styling and workspace defaults. [Excalidraw’s own demo](https://plus.excalidraw.com/how-to-start) documents native text, connected nodes and directional navigation. The extension implements these behaviors independently; it contains no Blankpaper code or service. Blankpaper-only online accounts, payments, cloud sharing and community actions do not have local-workspace equivalents. Browser- and host-dependent behavior is not a claim of universal key-for-key parity.

### Verification coverage

See the [per-command CSV](keyboard-coverage.csv) for the reference, actual binding, implementation path, verification level and known limits. It includes actions we implemented, native actions that are passed through, browser-managed shortcuts, and reference commands that aren't reproduced. The settings list shows the exact current bindings on your device. Inventory and source-backed lines are not test results; the CSV identifies which rows have independent live, implementer live or unit behavior evidence.

Library import accepts plain .excalidrawlib version 1 or 2 (up to 5 MB and 200 items). Imported items are copied into this browser's private extension storage; they do not change the active drawing. The importer skips components containing embedded external content or images, does not load their URLs, and reports skipped items. Existing names are preserved and duplicate names are given a number. This is local component management, not Blankpaper's cloud library or per-component stamping hotkeys.

The implementer live trial happened on a fresh, signed-out Excalidraw tab in cloud Chromium, against the shipped editor and keyboard components in separate browser execution worlds. Trusted key input created a shape, opened and wrote its native text label, built a directional branch, marked two nodes and attached a directed arrow. Following the arrow selected the proper next focus target for a subsequent style action (destination roughness 1 to 2). The native property command focused the stroke control. The run did not exercise a real folder picker, permissions, all contexts of Enter, or every native action. The independent component evidence covers the four diagonal holds, release-one and release-all, editing guards, branch creation, resizing and remap conflict detection.
