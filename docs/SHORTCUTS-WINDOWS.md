# Keyboard shortcuts for Windows

Defaults for Excalidraw Revamped v0.8.1. [Mac reference](SHORTCUTS-MAC.md) · [User guide](USER-GUIDE.md) · [Test coverage](VERIFICATION.md)

**Command palette:** `Ctrl + K` · **Keyboard settings:** `Ctrl + /` · **Open a board:** `Ctrl + Alt + O`

The defaults use **Ctrl** and **Alt**, not the Windows key. **Backspace** and **Delete** are different keys. **Page Up/Page Down** may be labeled **PgUp/PgDn**. **Menu** is the context-menu key where present; `Shift + F10` is the alternative. Revamped ignores AltGr input and input-method composition rather than treating text-entry keystrokes as commands.

## Start here

1. Focus a board and press `Ctrl + Enter` to create a shape. Press `Enter` to edit its label. Finish editing with `Esc` or `Ctrl + Enter`.

2. Press `Ctrl + →` to add a connected shape on the right. Use `Ctrl + Enter` for a separate shape without an arrow.

3. Press `Alt + Enter` to focus the first visible element. `Alt + N` and `Alt + P` move through the drawing. `Alt + F` (or `Tab`) follows an outgoing connection through the arrow to its destination; `Alt + A` (or `Shift + Tab`) follows it back.

4. To connect two existing shapes, focus the first and press `Alt + M`. Focus and mark the second the same way, then press `Alt + K`. The arrow points from the first mark to the second.

5. To connect a chain with the mouse, use the Selection tool. Click (or Shift-click) the first shape, then Shift-click each next shape in order. Press `Alt + K`: selecting A, C, B makes A → C → B. A single Undo removes the newly added arrows. The shapes stay selected. Repeating the shortcut skips arrows that already point the same way.

Shift-click a selected shape to remove it; Shift-click it again to put it last. Box select, Lasso select and Select All have no click order. Click one shape to start fresh. Keyboard marks still take precedence and connect the last two marks as before.

The dashed outline is keyboard focus. Marks are a separate, ordered selection. In select mode (`Alt + Shift + M`), navigation adds each target to the marks. Leave text fields and dialogs before using canvas shortcuts; their own keyboard controls take precedence.

## Canvas shortcuts

### Drawing and selection

| Action | Default keys |
|---|---|
| Add a separate shape above | Unassigned |
| Add a separate shape on the right | `Ctrl + Enter` |
| Add a separate shape below | Unassigned |
| Add a separate shape on the left | Unassigned |
| Add a connected shape above | `Ctrl + ↑` |
| Add a connected shape on the right | `Ctrl + →` |
| Add a connected shape below | `Ctrl + ↓` |
| Add a connected shape on the left | `Ctrl + ←` |
| Add a connected shape and select its arrow | `Ctrl + Alt + ↑/→/↓/←` |
| Mark or unmark the focused element | `Alt + M` |
| Add elements to the selection while navigating | `Alt + Shift + M` |
| Connect marks or Shift-clicked shapes | `Alt + K` |
| Delete the focused element | `Alt + Backspace` |
| Enlarge shape and text | `Alt + E` |
| Shrink shape and text | `Alt + C` |
| Enlarge shape only | `Alt + ]` |
| Shrink shape only | `Alt + [` |
| Fit shape to text | `Alt + Shift + E` |
| Organize mind map | `Alt + Shift + O` |
| Optimize connections | `Alt + Shift + K` |
| Paste outline as mind map | `Alt + Shift + V` |
| Insert shape into arrow | `Alt + Shift + J` |
| Open or cycle the shape/connector type switcher | Backtick (grave accent) |
| Open Mermaid diagram insertion | `Ctrl + Alt + Shift + T` |
| Convert selected ink to a shape | `Ctrl + Alt + Shift + O` |
| Toggle pen mode | `Ctrl + Alt + Shift + Y` |

Press the **backtick** key to open the type switcher and again to cycle. Shapes cycle through rectangle, standalone text, oval and diamond; connectors keep their own choices. Press `Esc` to close it. Tab keeps its usual focus behavior in text fields, dialogs and workspace controls. Mermaid and pen mode depend on the editor build or device. Ink conversion handles closed freehand loops; it does not replace open strokes.

**[Box and lasso selection](CANVAS-TOOLS.md#box-and-lasso-selection):** Focus the toolbar pointer and press `Shift + F10`, the Menu key or `Alt + ↓`. Use the arrow keys, Home or End to choose a mode. Press `Enter` or Space to select it, or Esc to cancel. `V` returns to your choice. With the native **Box select** tool active, hold `Alt` while dragging on empty canvas for a temporary lasso.

### Resize a shape and its label

Select a rectangle, full ellipse or diamond, or select its bound label. Press `Alt + E` to enlarge the shape and its label, or `Alt + C` to shrink both. The defaults are 125% and 80% of the current size. In **Settings → Movement → Scale up (%)**, set a new enlargement. Revamped calculates the inverse shrink automatically: at 150%, a 100 px side grows to 150 px and shrinks back to 100 px unless a size limit intervenes. Each selected shape keeps its center and rotation. The label is measured in its original font and rewrapped to the new space. The command does not change the wording, alignments or line breaks you typed. Unlabeled shapes can scale too.

To resize a shape **without changing its font size**, use `Alt + ]` to grow or `Alt + [` to shrink. These are the previous resize commands: use **Resize increment (px)** to change the longer side of the selection, 20 px by default. A group scales around its shared center, and standalone text, lines, and images still resize as before. A shape’s bound label normally keeps its font size; use **Fit shape to text** if the resized container needs more room. All four resize commands work from the palette and can be remapped.

One Undo restores the whole action. The shape-and-text command skips locked shapes and labels, sticky notes, ellipse arcs, and broken label bindings. A nearby manual or locked arrow does not block the resize. For a manually routed arrow, the attached tip can follow the resized shape while the waypoints stay where you put them. The resize itself leaves locked connectors and unsafe paths alone. Native Undo or Redo can recalculate attached arrow tips. Previously remapped resize keys keep their original behavior, including keys you cleared.

### Fit shape to text

If you’re typing, press `Esc` to leave the label editor first. Select a labeled rectangle, ellipse or diamond, then press **`Alt + Shift + E`**. You can select the label itself or use keyboard focus or marks. To fit several shapes at once, select them together; one `Ctrl + Z` undoes the whole fit. It changes the shape and the label’s soft wrapping, not the font size, words or line breaks you typed. Free-standing text, arrow labels selected on their own, sticky notes and locked items are left alone. When a connected arrow can follow safely, Fit moves its tips and repositions its label in the same edit. Compatible manual bends stay in place. Fit skips a shape if a connected arrow or its label is locked or the route cannot be adjusted safely. If a label’s font is still loading, wait and try again.

Fitting is manual by default. In **Workspace settings → Fit shape to text**, choose **Fit shapes while editing their labels** to resize as you type.

**New in v0.7.0:** Choose **Fit shapes after editing their labels** to fit a changed label only when you press `Esc`, press `Ctrl + Enter` or click the canvas. Choose **Fit shapes manually** to turn automatic fitting off. The shortcut works in every mode.

**Label padding (em)** sets the space around the label, **Maximum line width (em)** sets how wide a line may be before wrapping, and **Preferred width / height** controls whether the shape is squarer or wider. One em is the current font size: a 24 px label gets twice the padding of a 12 px label at the same setting, subject to the editor’s minimum padding. Start with the defaults (0.55 em, 24 em, 1.8). Settings affect the next fit, not existing drawings automatically.

On upgrade, if you already assigned `Alt + Shift + E` to something else, that assignment wins. Open the command palette with `Ctrl + K` and search for **Fit shape to text**, or assign it a free chord in **Customize shortcuts**.

### Organize or optimize connections

Use **`Alt + Shift + O`** to rearrange part of the board, or clear the selection to organize connected maps on the active board. **`Alt + Shift + K`** shortens eligible arrows in the selection without moving shapes. Pick an arrow to optimize just that arrow, a shape to optimize arrows connected to it, or clear the selection to optimize the board. Both actions keep arrow labels attached. Organize can move connected images and PDF crops without resizing them. Optimize leaves the images in place. Finish cropping first. Both actions are in the toolbar and command palette. If an existing shortcut already uses one of these keys, the existing assignment wins. [Scope and limits](ORGANIZE.md)

### Spatial navigation

| Action | Default keys |
|---|---|
| Focus the first visible element | `Alt + Enter` |
| Focus the next element | `Alt + N` |
| Focus the previous element | `Alt + P` |
| Focus the next part of a group | `F8` |
| Follow the outgoing connection | `Tab` or `Alt + F` |
| Follow the incoming connection | `Shift + Tab` or `Alt + A` |
| Next unconnected element or branch | `Alt + G` |
| Previous unconnected element or branch | `Alt + B` |
| Clear the focus ring | `Alt + X` |
| Open properties of the target | `Alt + Q` |
| Follow the diagram up | `Alt + ↑` |
| Follow the diagram right | `Alt + →` |
| Follow the diagram down | `Alt + ↓` |
| Follow the diagram left | `Alt + ←` |

### Move a selection

A plain arrow moves **1 canvas unit**, Shift + arrow moves **5**, and `Ctrl + Alt + Shift` with an arrow moves **0.25**. Units are independent of zoom. Hold two perpendicular arrows to move diagonally at the same speed as a straight hold. Opposite arrows cancel on that axis. Releasing the keys, losing window focus, hiding the tab, or switching boards stops the gesture.

Both ends of a [snapped arrow](CANVAS-TOOLS.md#move-connected-shapes) can switch sides as you move a shape past its neighbor. A manually pinned elbow may still cross a shape. Move the bend by hand if needed. One `Ctrl + Z` reverses a continuous move.

| Action | Default keys |
|---|---|
| Move up | `↑` |
| Move right | `→` |
| Move down | `↓` |
| Move left | `←` |
| Move by a larger step up | `Shift + ↑` |
| Move by a larger step right | `Shift + →` |
| Move by a larger step down | `Shift + ↓` |
| Move by a larger step left | `Shift + ←` |
| Move by a fine step up | `Ctrl + Alt + Shift + ↑` |
| Move by a fine step right | `Ctrl + Alt + Shift + →` |
| Move by a fine step down | `Ctrl + Alt + Shift + ↓` |
| Move by a fine step left | `Ctrl + Alt + Shift + ←` |

### Style cycles

Label size, font and alignment apply to text or a shape’s bound label. Changes remain normal, editable Excalidraw properties.

| Action | Default keys |
|---|---|
| Cycle stroke colour | `Alt + O` |
| Cycle fill colour | `Alt + I` |
| Cycle fill colour (10 colours) | `Alt + Shift + I` |
| Cycle stroke width | `Alt + W` |
| Cycle fill pattern | `Alt + L` |
| Cycle sketch style | `Alt + D` |
| Cycle opacity | `Alt + T` |
| Cycle label size | `Alt + U` |
| Cycle label font | `Alt + Y` |
| Cycle label alignment | `Alt + J` |

**Five fills** (`Alt + I`): clear → red → yellow → green → blue → clear.

**Ten fills** (`Alt + Shift + I`): clear → pink → red → purple → blue → turquoise → green → lime → yellow → orange → clear.

You can switch mid-cycle. On purple, either shortcut takes you to blue. Clear shows the canvas through the shape. Sticky notes use white instead. With both default shortcuts unchanged, `Alt + Shift + I` still opens **Insert shape into arrow** on a single selected arrow. Its dedicated shortcut is now `Alt + Shift + J`.

### Reusable components

| Action | Default keys |
|---|---|
| Save selected elements as a component | `Ctrl + Alt + L` |
| Find and insert a saved component | `/` |
| Manage saved components | `Ctrl + Alt + M` |
| Import an .excalidrawlib component library | `Ctrl + Alt + Shift + L` |

The library manager can rename or remove a saved component without deleting copies on existing boards. Import accepts local standard `.excalidrawlib` version 1 or 2 files up to 5 MB and 200 items. Items with images or external embeds are skipped; no external URLs are loaded. Imported components go to this browser’s extension storage and do not change the active board.

## Workspace shortcuts

| Action | Default keys |
|---|---|
| Command palette | `Ctrl + K` |
| Open the workspace folder menu | `Ctrl + Alt + W` |
| Browse whiteboards | `Ctrl + Alt + A` |
| Show favorites | `Ctrl + Alt + Q` |
| Show recent files | Unassigned |
| Show templates | Unassigned |
| Workspace trash | `Ctrl + Alt + X` |
| Workspace settings | `Ctrl + Shift + B` |
| Canvas paper | Unassigned |
| Add workspace | `Ctrl + Alt + Shift + W` |
| Find and open a workspace board | `Ctrl + Alt + O` |
| Import a .excalidraw file as a new board | `Ctrl + O` |
| Download a .excalidraw copy of the active board | `Ctrl + Shift + E` |
| New whiteboard | `Ctrl + Alt + N` |
| New folder | `Ctrl + Shift + F` |
| Duplicate whiteboard | `Ctrl + Alt + D` |
| Move whiteboard | `Ctrl + Shift + M` |
| Keyboard shortcuts | `Ctrl + /` |
| Shortcut reference (alternate) | `Shift + /` |
| Next tab | `Alt + Shift + ↓` |
| Previous tab | `Alt + Shift + ↑` |
| New whiteboard tab | `Alt + Shift + N` |
| Duplicate tab | `Alt + Shift + D` |
| Close tab | `Alt + Shift + Backspace` |
| Rename whiteboard | `F2` |
| Move tab left | `Alt + Shift + ←` |
| Move tab right | `Alt + Shift + →` |
| Pin or unpin tab | Unassigned |
| Toggle file explorer | `Ctrl + B` |
| Toggle split view | Unassigned |
| Focus other pane | `Alt + Shift + P` |
| Next PDF page | `Alt + Page Down` |
| Previous PDF page | `Alt + Page Up` |
| Jump to PDF source | Unassigned |
| Refresh files | Unassigned |
| Review save status | Unassigned |
| Export drawing as PNG, SVG or PDF | Unassigned |

**In the file tree:** Up/Down, Home/End and Page Up/Page Down navigate. Right Arrow expands a folder or moves into it; Left Arrow collapses it or moves to its parent. `Enter` opens the current board or toggles a folder. Space toggles selection; Shift plus a navigation key extends a range, and `Ctrl + A` selects the listed items. Use the Menu key or `Shift + F10` for file and tab context menus. `Delete` or `Backspace` opens the move-to-Trash confirmation in the file tree.

**[Folders](USER-GUIDE.md#reorder-folders):** In **Files**, clear the search and focus a folder. Press `Alt + ↑` or `Alt + ↓` to reorder it within its group without moving files. `Shift + F10` opens **Pin folder**, **Customize folder…** and **Move to…**. The last option asks you to confirm a folder move on disk. `F2` opens Rename. Tab between the name, icon and color controls and use the arrow keys within each set.

**[Canvas paper](APPEARANCE.md#canvas-paper):** Press `Ctrl + K` and search for **Canvas paper**. Paper doesn't change snapping. The native grid (`Ctrl + '`) hides paper while it's on.

**Tabs and split:** With focus on the tab strip, Left/Right Arrow cycles tab focus. With focus on the sidebar or split divider, Left/Right Arrow resizes it, Shift takes a larger step, and Home/End jump to the limits. From the canvas, `Alt + Shift + P` focuses the other pane when a split is open.

**[PDFs](PDF-SEARCH.md):** With the canvas focused, hold `Alt` while pressing Page Up or Page Down to turn slides. In the PDF reading area, Page Up and Page Down turn slides on their own. Use `Ctrl + F` inside the PDF to find text, then `Enter` or `Shift + Enter` to move between matches. Select an original crop and use **[Jump to PDF source](CROP-SOURCE.md)** from the toolbar or command palette.

## Native Excalidraw shortcuts

Native actions depend on the current editor, selection and context. Revamped uses `Ctrl + K` for its command palette, `Ctrl + Shift + K` for the native element-link command and `Ctrl + Shift + P` for the native command palette. `Shift + /` is the alternate shortcut-reference key (the `?` chord on a US layout). The numeric and letter aliases listed separately can be configured separately when they are remappable.

### Native drawing tools

| Action | Default keys |
|---|---|
| Hand | `H` |
| Selection | `V` |
| Selection (alternate) | `1` |
| Rectangle | `R` |
| Rectangle (alternate) | `2` |
| Diamond | `D` |
| Diamond (alternate) | `3` |
| Ellipse | `O` |
| Ellipse (alternate) | `4` |
| Arrow | `A` |
| Arrow (alternate) | `5` |
| Line | `L` |
| Line (alternate) | `6` |
| Freehand | `P` |
| Freehand (alternate) | `7` |
| Text | `T` |
| Text (alternate) | `8` |
| Sticky note | `N` |
| Insert an image | `9` **(native only)** |
| Eraser | `E` |
| Eraser (alternate) | `0` |
| Frame | `F` |
| Laser pointer | `K` |
| Bucket fill | `B` |
| Draw to shape | `Shift + X` |
| Pick color from the canvas | `I` |

### Native editor actions

| Action | Default keys |
|---|---|
| Edit a label, crop a selected image or finish a line | `Enter` |
| Deselect or finish a drawing operation | `Esc` |
| Undo | `Ctrl + Z` |
| Redo | `Ctrl + Shift + Z` |
| Redo (alternate) | `Ctrl + Y` |
| Cut | `Ctrl + X` **(native only)** |
| Copy | `Ctrl + C` **(native only)** |
| Paste | `Ctrl + V` **(native only)** |
| Duplicate the canvas selection | `Ctrl + D` |
| Delete selected canvas elements | `Delete` |
| Copy appearance | `Ctrl + Alt + C` **(native only)** |
| Paste appearance | `Ctrl + Alt + V` **(native only)** |
| Copy selection as PNG | `Alt + Shift + C` **(native only)** |
| Reduce font size | `Ctrl + Shift + ,` |
| Increase font size | `Ctrl + Shift + .` |
| Toggle element lock | `Ctrl + Shift + L` |
| Add an element link | `Ctrl + Shift + K` |
| Group | `Ctrl + G` |
| Ungroup | `Ctrl + Shift + G` |
| Send backward | `Ctrl + [` |
| Bring forward | `Ctrl + ]` |
| Send to back | `Ctrl + Shift + [` |
| Bring to front | `Ctrl + Shift + ]` |
| Flip horizontally | `Shift + H` |
| Flip vertically | `Shift + V` |
| Distribute horizontally | `Alt + H` |
| Distribute vertically | `Alt + V` |
| Align top edges | `Ctrl + Shift + ↑` |
| Align right edges | `Ctrl + Shift + →` |
| Align bottom edges | `Ctrl + Shift + ↓` |
| Align left edges | `Ctrl + Shift + ←` |
| Select all | `Ctrl + A` |
| Keep active tool | `Q` |
| Zoom in | `Ctrl + =` |
| Zoom out | `Ctrl + -` |
| Reset zoom | `Ctrl + 0` |
| Fit the drawing | `Shift + 1` |
| Frame the selection | `Shift + 2` |
| Zoom to selection (host-dependent) | `Shift + 3` |
| Find canvas text | `Ctrl + F` |
| Show element dimensions | `Alt + /` |
| Toggle grid | `Ctrl + '` |
| Toggle zen mode | `Alt + Z` |
| Toggle snapping | `Alt + S` |
| Toggle view mode | `Alt + R` |
| Open stroke colour picker | `S` |
| Open background colour picker | `G` |
| Open font picker | `Shift + F` |
| Pick stroke colour on canvas | `Shift + S` |
| Pick fill colour on canvas | `Shift + G` |
| Wrap or unwrap selection | `W` |
| Toggle text auto-resizing | Unassigned |
| Switch native light/dark theme | `Ctrl + Alt + T` |
| Open native command palette | `Ctrl + Shift + P` |
| Pan one page up | `Page Up` |
| Pan one page down | `Page Down` |
| Pan one page left | `Shift + Page Up` |
| Pan one page right | `Shift + Page Down` |
| Paste unformatted text | `Ctrl + Shift + V` **(native only)** |
| Edit selected line or arrow points | Unassigned |

**Native only** marks eight protected defaults: the image picker and the clipboard actions, including style copy/paste and copy as PNG. Use those original keys or the native editor controls. You cannot rebind them or invoke them through the Revamped palette. The extension does not request clipboard access; the browser retains control of file and permission prompts.

## Customize keys

Open **Settings → Customize shortcuts** or press `Ctrl + /`. Search for an action, activate its binding, then press a new chord, type it in the binding editor, or clear it. Esc cancels recording. The editor reports duplicate bindings and blocks known browser/system conflicts. **Unassigned** means the action has no default chord; find it by name in the command palette and assign a free key if you want one. Actions still require the appropriate selection, workspace or editor context.

Use **Restore all defaults** to reset the keymap, movement settings and text-fit settings together. **Settings** also lets you adjust the move and resize steps, fine/coarse modifiers, speed, acceleration, hold delay and animation duration. Disable **Animate navigation** for instant viewport jumps; reduced-motion preferences are respected.

Some OS, browser or keyboard-layout shortcuts may never reach the page. If a chord does nothing, focus the relevant part of Revamped, check the on-screen keymap and record a different combination if needed. Known chords that Revamped refuses to assign include `Ctrl + T`, `Ctrl + W`, `Ctrl + N`, `Ctrl + L`, `Ctrl + R`, `Ctrl + Shift + T`, `Alt + F4`, `F5`, `F11`, `F12`; that is the binder’s list, not a complete list of system reservations.

## Coverage and limits

The shortcut list covers Revamped and native editor actions, including unassigned actions and eight native-only defaults. These are the Windows defaults. See the [verification record](VERIFICATION.md) for the specific builds and environments tested. A listed shortcut doesn't mean it was separately exercised on Windows.

The [command coverage CSV](keyboard-coverage.csv) separates implementation evidence, host behavior, reserved keys and Blankpaper features that are not reproduced. Blankpaper’s cloud accounts, shared libraries, community and paid features are outside the local workspace. The original [keyboard guide](https://blankpaper.dev/guides/keyboard-diagramming), [recorded workflows](https://blankpaper.dev/workflows) and [public shortcut settings](https://blankpaper.dev/?shortcuts=1) informed the default mappings.
