# Keyboard shortcuts for Mac

Defaults for Excalidraw Revamped v0.8.1. [Windows reference](SHORTCUTS-WINDOWS.md) · [User guide](USER-GUIDE.md) · [Test coverage](VERIFICATION.md)

**Command palette:** `Command + K` · **Keyboard settings:** `Command + /` · **Open a board:** `Command + Option + O`

The defaults use **Command (⌘)** and **Option (⌥)**. They do not substitute Control for Command. **Return** is the key Chrome also calls Enter. **Delete (⌫)** means backspace on Apple keyboards; **Forward Delete** is the separate forward-delete key, or `Fn + Delete` on a compact keyboard. If your top row controls media or brightness, you may need Fn or Globe to send F2, F8 or F10. On compact Apple keyboards, Fn plus Up/Down sends Page Up/Page Down, and Fn plus Left/Right sends Home/End. These are [macOS key combinations](https://support.apple.com/en-us/102650), not extra Revamped bindings.

## Start here

1. Focus a board and press `Command + Return` to create a shape. Press `Return` to edit its label. Finish editing with `Esc` or `Command + Return`.

2. Hold `Command` and tap `→` to preview a connected shape on the right. Release `Command` to add it. Use `Command + Return` for a separate shape without an arrow.

3. Press `Option + Return` to focus the first visible element. `Option + N` and `Option + P` move through the drawing. `Option + F` (or `Tab`) follows an outgoing connection through the arrow to its destination; `Option + A` (or `Shift + Tab`) follows it back.

4. To connect two existing shapes, focus the first and press `Option + M`. Focus and mark the second the same way, then press `Option + K`. The arrow points from the first mark to the second.

5. To connect a chain with the mouse, use the Selection tool. Click (or Shift-click) the first shape, then Shift-click each next shape in order. Press `Option + K`: selecting A, C, B makes A → C → B. A single Undo removes the newly added arrows. The shapes stay selected. Repeating the shortcut skips arrows that already point the same way.

Shift-click a selected shape to remove it; Shift-click it again to put it last. Box select, Lasso select and Select All have no click order. Click one shape to start fresh. Keyboard marks still take precedence and connect the last two marks as before.

The dashed outline is keyboard focus. Marks are a separate, ordered selection. In select mode (`Option + Shift + M`), navigation adds each target to the marks. Leave text fields and dialogs before using canvas shortcuts; their own keyboard controls take precedence.

## Preview branches on Mac

With the default **Command + arrow** shortcut, select or focus a shape, hold **Command**, and tap **→ → ↑**. The preview shows two branches to the right and one above the same starting shape. Separate taps count; a held arrow doesn’t repeat. Even a single branch waits for you to release Command.

Release **Command** to create the new shapes and arrows together. The last new shape is selected. One **Undo** removes the whole batch. To cancel instead, press **Esc** before releasing Command. The previews disappear and nothing from that batch is saved.

Preview up to 32 branches per hold, space permitting. If there is no clear spot for another branch, the earlier previews stay.

**Command + Control + arrow** still creates a branch immediately and selects the arrow. Use **Command + Return** to create a separate shape.

## Canvas shortcuts

### Drawing and selection

| Action | Default keys |
|---|---|
| Add a separate shape above | Unassigned |
| Add a separate shape on the right | `Command + Return` |
| Add a separate shape below | Unassigned |
| Add a separate shape on the left | Unassigned |
| Add a connected shape above | `Command + ↑` |
| Add a connected shape on the right | `Command + →` |
| Add a connected shape below | `Command + ↓` |
| Add a connected shape on the left | `Command + ←` |
| Add a connected shape and select its arrow | `Command + Control + ↑/→/↓/←` |
| Mark or unmark the focused element | `Option + M` |
| Add elements to the selection while navigating | `Option + Shift + M` |
| Connect marks or Shift-clicked shapes | `Option + K` |
| Delete the focused element | `Option + Delete` |
| Enlarge shape and text | `Option + E` |
| Shrink shape and text | `Option + C` |
| Enlarge shape only | `Option + ]` |
| Shrink shape only | `Option + [` |
| Fit shape to text | `Option + Shift + E` |
| Organize mind map | `Option + Shift + O` |
| Optimize connections | `Option + Shift + K` |
| Paste outline as mind map | `Option + Shift + V` |
| Insert shape into arrow | `Option + Shift + J` |
| Open or cycle the shape/connector type switcher | Backtick (grave accent) |
| Open Mermaid diagram insertion | `Command + Option + Shift + T` |
| Convert selected ink to a shape | `Command + Option + Shift + O` |
| Toggle pen mode | `Command + Option + Shift + Y` |

Use **Control**, not Option, to select the new arrow. Chrome can use **Command + Option + ←/→** to switch browser tabs.

Press the **backtick** key to open the type switcher and again to cycle. Shapes cycle through rectangle, standalone text, oval and diamond; connectors keep their own choices. Press `Esc` to close it. Tab keeps its usual focus behavior in text fields, dialogs and workspace controls. Mermaid and pen mode depend on the editor build or device. Ink conversion handles closed freehand loops; it does not replace open strokes.

**[Box and lasso selection](CANVAS-TOOLS.md#box-and-lasso-selection):** Focus the toolbar pointer and press `Shift + F10` or `Option + ↓`. Use the arrow keys, Home or End to choose a mode. Press `Return` or Space to select it, or Esc to cancel. `V` returns to your choice. With the native **Box select** tool active, hold `Option` while dragging on empty canvas for a temporary lasso.

### Resize a shape and its label

Select a rectangle, full ellipse or diamond, or select its bound label. Press `Option + E` to enlarge the shape and its label, or `Option + C` to shrink both. The defaults are 125% and 80% of the current size. In **Settings → Movement → Scale up (%)**, set a new enlargement. Revamped calculates the inverse shrink automatically: at 150%, a 100 px side grows to 150 px and shrinks back to 100 px unless a size limit intervenes. Each selected shape keeps its center and rotation. The label is measured in its original font and rewrapped to the new space. The command does not change the wording, alignments or line breaks you typed. Unlabeled shapes can scale too.

To resize a shape **without changing its font size**, use `Option + ]` to grow or `Option + [` to shrink. These are the previous resize commands: use **Resize increment (px)** to change the longer side of the selection, 20 px by default. A group scales around its shared center, and standalone text, lines, and images still resize as before. A shape’s bound label normally keeps its font size; use **Fit shape to text** if the resized container needs more room. All four resize commands work from the palette and can be remapped.

One Undo restores the whole action. The shape-and-text command skips locked shapes and labels, sticky notes, ellipse arcs, and broken label bindings. A nearby manual or locked arrow does not block the resize. For a manually routed arrow, the attached tip can follow the resized shape while the waypoints stay where you put them. The resize itself leaves locked connectors and unsafe paths alone. Native Undo or Redo can recalculate attached arrow tips. Previously remapped resize keys keep their original behavior, including keys you cleared.

### Fit shape to text

If you’re typing, press `Esc` to leave the label editor first. Select a labeled rectangle, ellipse or diamond, then press **`Option + Shift + E`**. You can select the label itself or use keyboard focus or marks. To fit several shapes at once, select them together; one `Command + Z` undoes the whole fit. It changes the shape and the label’s soft wrapping, not the font size, words or line breaks you typed. Free-standing text, arrow labels selected on their own, sticky notes and locked items are left alone. When a connected arrow can follow safely, Fit moves its tips and repositions its label in the same edit. Compatible manual bends stay in place. Fit skips a shape if a connected arrow or its label is locked or the route cannot be adjusted safely. If a label’s font is still loading, wait and try again.

Fitting is manual by default. In **Workspace settings → Fit shape to text**, choose **Fit shapes while editing their labels** to resize as you type.

**New in v0.7.0:** Choose **Fit shapes after editing their labels** to fit a changed label only when you press `Esc`, press `Command + Return` or click the canvas. Choose **Fit shapes manually** to turn automatic fitting off. The shortcut works in every mode.

**Label padding (em)** sets the space around the label, **Maximum line width (em)** sets how wide a line may be before wrapping, and **Preferred width / height** controls whether the shape is squarer or wider. One em is the current font size: a 24 px label gets twice the padding of a 12 px label at the same setting, subject to the editor’s minimum padding. Start with the defaults (0.55 em, 24 em, 1.8). Settings affect the next fit, not existing drawings automatically.

On upgrade, if you already assigned `Option + Shift + E` to something else, that assignment wins. Open the command palette with `Command + K` and search for **Fit shape to text**, or assign it a free chord in **Customize shortcuts**.

### Organize or optimize connections

Use **`Option + Shift + O`** to rearrange part of the board, or clear the selection to organize connected maps on the active board. **`Option + Shift + K`** shortens eligible arrows in the selection without moving shapes. Pick an arrow to optimize just that arrow, a shape to optimize arrows connected to it, or clear the selection to optimize the board. Both actions keep arrow labels attached. Organize can move connected images and PDF crops without resizing them. Optimize leaves the images in place. Finish cropping first. Both actions are in the toolbar and command palette. If an existing shortcut already uses one of these keys, the existing assignment wins. [Scope and limits](ORGANIZE.md)

### Spatial navigation

| Action | Default keys |
|---|---|
| Focus the first visible element | `Option + Return` |
| Focus the next element | `Option + N` |
| Focus the previous element | `Option + P` |
| Focus the next part of a group | `F8` |
| Follow the outgoing connection | `Tab` or `Option + F` |
| Follow the incoming connection | `Shift + Tab` or `Option + A` |
| Next unconnected element or branch | `Option + G` |
| Previous unconnected element or branch | `Option + B` |
| Clear the focus ring | `Option + X` |
| Open properties of the target | `Option + Q` |
| Follow the diagram up | `Option + ↑` |
| Follow the diagram right | `Option + →` |
| Follow the diagram down | `Option + ↓` |
| Follow the diagram left | `Option + ←` |

### Move a selection

A plain arrow moves **1 canvas unit**, Shift + arrow moves **5**, and `Command + Option + Shift` with an arrow moves **0.25**. Units are independent of zoom. Hold two perpendicular arrows to move diagonally at the same speed as a straight hold. Opposite arrows cancel on that axis. Releasing the keys, losing window focus, hiding the tab, or switching boards stops the gesture.

Both ends of a [snapped arrow](CANVAS-TOOLS.md#move-connected-shapes) can switch sides as you move a shape past its neighbor. A manually pinned elbow may still cross a shape. Move the bend by hand if needed. One `Command + Z` reverses a continuous move.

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
| Move by a fine step up | `Command + Option + Shift + ↑` |
| Move by a fine step right | `Command + Option + Shift + →` |
| Move by a fine step down | `Command + Option + Shift + ↓` |
| Move by a fine step left | `Command + Option + Shift + ←` |

### Style cycles

Label size, font and alignment apply to text or a shape’s bound label. Changes remain normal, editable Excalidraw properties.

| Action | Default keys |
|---|---|
| Cycle stroke colour | `Option + O` |
| Cycle fill colour | `Option + I` |
| Cycle fill colour (10 colours) | `Option + Shift + I` |
| Cycle stroke width | `Option + W` |
| Cycle fill pattern | `Option + L` |
| Cycle sketch style | `Option + D` |
| Cycle opacity | `Option + T` |
| Cycle label size | `Option + U` |
| Cycle label font | `Option + Y` |
| Cycle label alignment | `Option + J` |

**Five fills** (`Option + I`): clear → red → yellow → green → blue → clear.

**Ten fills** (`Option + Shift + I`): clear → pink → red → purple → blue → turquoise → green → lime → yellow → orange → clear.

You can switch mid-cycle. On purple, either shortcut takes you to blue. Clear shows the canvas through the shape. Sticky notes use white instead. With both default shortcuts unchanged, `Option + Shift + I` still opens **Insert shape into arrow** on a single selected arrow. Its dedicated shortcut is now `Option + Shift + J`.

### Reusable components

| Action | Default keys |
|---|---|
| Save selected elements as a component | `Command + Option + L` |
| Find and insert a saved component | `/` |
| Manage saved components | `Command + Option + M` |
| Import an .excalidrawlib component library | `Command + Option + Shift + L` |

The library manager can rename or remove a saved component without deleting copies on existing boards. Import accepts local standard `.excalidrawlib` version 1 or 2 files up to 5 MB and 200 items. Items with images or external embeds are skipped; no external URLs are loaded. Imported components go to this browser’s extension storage and do not change the active board.

## Workspace shortcuts

| Action | Default keys |
|---|---|
| Command palette | `Command + K` |
| Open the workspace folder menu | `Command + Option + W` |
| Browse whiteboards | `Command + Option + A` |
| Show favorites | `Command + Option + Q` |
| Show recent files | Unassigned |
| Show templates | Unassigned |
| Workspace trash | `Command + Option + X` |
| Workspace settings | `Command + Shift + B` |
| Canvas paper | Unassigned |
| Add workspace | `Command + Option + Shift + W` |
| Find and open a workspace board | `Command + Option + O` |
| Import a .excalidraw file as a new board | `Command + O` |
| Download a .excalidraw copy of the active board | `Command + Shift + E` |
| New whiteboard | `Command + Option + N` |
| New folder | `Command + Shift + F` |
| Duplicate whiteboard | `Command + Option + D` |
| Move whiteboard | `Command + Shift + M` |
| Keyboard shortcuts | `Command + /` |
| Shortcut reference (alternate) | `Shift + /` |
| Next tab | `Option + Shift + ↓` |
| Previous tab | `Option + Shift + ↑` |
| New whiteboard tab | `Option + Shift + N` |
| Duplicate tab | `Option + Shift + D` |
| Close tab | `Option + Shift + Delete` |
| Rename whiteboard | `F2` |
| Move tab left | `Option + Shift + ←` |
| Move tab right | `Option + Shift + →` |
| Pin or unpin tab | Unassigned |
| Toggle file explorer | `Command + B` |
| Toggle split view | Unassigned |
| Focus other pane | `Option + Shift + P` |
| Next PDF page | `Option + Page Down` |
| Previous PDF page | `Option + Page Up` |
| Jump to PDF source | Unassigned |
| Refresh files | Unassigned |
| Review save status | Unassigned |
| Export drawing as PNG, SVG or PDF | Unassigned |

**In the file tree:** Up/Down, Home/End and Page Up/Page Down navigate. Right Arrow expands a folder or moves into it; Left Arrow collapses it or moves to its parent. `Return` opens the current board or toggles a folder. Space toggles selection; Shift plus a navigation key extends a range, and `Command + A` selects the listed items. Use `Shift + F10` (use Fn or Globe if needed) for file and tab context menus. `Forward Delete` or `Delete` opens the move-to-Trash confirmation in the file tree. On Apple keyboards, Delete alone works there because the tree accepts backspace as well.

**[Folders](USER-GUIDE.md#reorder-folders):** In **Files**, clear the search and focus a folder. Press `Option + ↑` or `Option + ↓` to reorder it within its group without moving files. `Shift + F10` opens **Pin folder**, **Customize folder…** and **Move to…**. The last option asks you to confirm a folder move on disk. `F2` opens Rename. Tab between the name, icon and color controls and use the arrow keys within each set.

**[Canvas paper](APPEARANCE.md#canvas-paper):** Press `Command + K` and search for **Canvas paper**. Paper doesn't change snapping. The native grid (`Command + '`) hides paper while it's on.

**Tabs and split:** With focus on the tab strip, Left/Right Arrow cycles tab focus. With focus on the sidebar or split divider, Left/Right Arrow resizes it, Shift takes a larger step, and Home/End jump to the limits. From the canvas, `Option + Shift + P` focuses the other pane when a split is open.

**[PDFs](PDF-SEARCH.md):** With the canvas focused, hold `Option` while pressing Page Up or Page Down to turn slides. In the PDF reading area, Page Up and Page Down turn slides on their own. Use `Command + F` inside the PDF to find text, then `Return` or `Shift + Return` to move between matches. Select an original crop and use **[Jump to PDF source](CROP-SOURCE.md)** from the toolbar or command palette.

## Native Excalidraw shortcuts

Native actions depend on the current editor, selection and context. Revamped uses `Command + K` for its command palette, `Command + Shift + K` for the native element-link command and `Command + Shift + P` for the native command palette. `Shift + /` is the alternate shortcut-reference key (the `?` chord on a US layout). The numeric and letter aliases listed separately can be configured separately when they are remappable.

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
| Edit a label, crop a selected image or finish a line | `Return` |
| Deselect or finish a drawing operation | `Esc` |
| Undo | `Command + Z` |
| Redo | `Command + Shift + Z` |
| Redo (alternate) | `Command + Y` |
| Cut | `Command + X` **(native only)** |
| Copy | `Command + C` **(native only)** |
| Paste | `Command + V` **(native only)** |
| Duplicate the canvas selection | `Command + D` |
| Delete selected canvas elements | `Forward Delete` |
| Copy appearance | `Command + Option + C` **(native only)** |
| Paste appearance | `Command + Option + V` **(native only)** |
| Copy selection as PNG | `Option + Shift + C` **(native only)** |
| Reduce font size | `Command + Shift + ,` |
| Increase font size | `Command + Shift + .` |
| Toggle element lock | `Command + Shift + L` |
| Add an element link | `Command + Shift + K` |
| Group | `Command + G` |
| Ungroup | `Command + Shift + G` |
| Send backward | `Command + [` |
| Bring forward | `Command + ]` |
| Send to back | `Command + Option + [` |
| Bring to front | `Command + Option + ]` |
| Flip horizontally | `Shift + H` |
| Flip vertically | `Shift + V` |
| Distribute horizontally | `Option + H` |
| Distribute vertically | `Option + V` |
| Align top edges | `Command + Shift + ↑` |
| Align right edges | `Command + Shift + →` |
| Align bottom edges | `Command + Shift + ↓` |
| Align left edges | `Command + Shift + ←` |
| Select all | `Command + A` |
| Keep active tool | `Q` |
| Zoom in | `Command + =` |
| Zoom out | `Command + -` |
| Reset zoom | `Command + 0` |
| Fit the drawing | `Shift + 1` |
| Frame the selection | `Shift + 2` |
| Zoom to selection (host-dependent) | `Shift + 3` |
| Find canvas text | `Command + F` |
| Show element dimensions | `Option + /` |
| Toggle grid | `Command + '` |
| Toggle zen mode | `Option + Z` |
| Toggle snapping | `Option + S` |
| Toggle view mode | `Option + R` |
| Open stroke colour picker | `S` |
| Open background colour picker | `G` |
| Open font picker | `Shift + F` |
| Pick stroke colour on canvas | `Shift + S` |
| Pick fill colour on canvas | `Shift + G` |
| Wrap or unwrap selection | `W` |
| Toggle text auto-resizing | Unassigned |
| Switch native light/dark theme | `Command + Option + T` |
| Open native command palette | `Command + Shift + P` |
| Pan one page up | `Page Up` |
| Pan one page down | `Page Down` |
| Pan one page left | `Shift + Page Up` |
| Pan one page right | `Shift + Page Down` |
| Paste unformatted text | `Command + Shift + V` **(native only)** |
| Edit selected line or arrow points | Unassigned |

**Native only** marks eight protected defaults: the image picker and the clipboard actions, including style copy/paste and copy as PNG. Use those original keys or the native editor controls. You cannot rebind them or invoke them through the Revamped palette. The extension does not request clipboard access; the browser retains control of file and permission prompts.

## Customize keys

Open **Settings → Customize shortcuts** or press `Command + /`. Search for an action, activate its binding, then press a new chord, type it in the binding editor, or clear it. Esc cancels recording. The editor reports duplicate bindings and blocks known browser/system conflicts. **Unassigned** means the action has no default chord; find it by name in the command palette and assign a free key if you want one. Actions still require the appropriate selection, workspace or editor context.

Use **Restore all defaults** to reset the keymap, movement settings and text-fit settings together. **Settings** also lets you adjust the move and resize steps, fine/coarse modifiers, speed, acceleration, hold delay and animation duration. Disable **Animate navigation** for instant viewport jumps; reduced-motion preferences are respected.

For the Fit shortcut, Revamped matches the physical E key even when Option produces an accent or dead key. It does not intercept active input-method composition. Some OS, browser or keyboard-layout shortcuts may never reach the page. If a chord does nothing, focus the relevant part of Revamped, check the on-screen keymap and record a different combination if needed. Known chords that Revamped refuses to assign include `Command + T`, `Command + W`, `Command + N`, `Command + L`, `Command + R`, `Command + Shift + T`, `Option + F4`, `F5`, `F11`, `F12`; that is the binder’s list, not a complete list of system reservations.

## Coverage and limits

The shortcut list covers Revamped and native editor actions, including unassigned actions and eight native-only defaults. These are the macOS defaults. See the [verification record](VERIFICATION.md) for the specific builds and environments tested. A listed shortcut doesn't mean it was separately exercised on macOS.

The [command coverage CSV](keyboard-coverage.csv) separates implementation evidence, host behavior, reserved keys and Blankpaper features that are not reproduced. Blankpaper’s cloud accounts, shared libraries, community and paid features are outside the local workspace. The original [keyboard guide](https://blankpaper.dev/guides/keyboard-diagramming), [recorded workflows](https://blankpaper.dev/workflows) and [public shortcut settings](https://blankpaper.dev/?shortcuts=1) informed the default mappings.
