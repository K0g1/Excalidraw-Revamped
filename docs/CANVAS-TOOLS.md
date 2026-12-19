# Canvas tools

[Box and lasso selection](#box-and-lasso-selection) · [Move connected shapes](#move-connected-shapes) · [Paste an outline](#paste-outline-as-mind-map) · [Insert a step](#insert-shape-into-arrow)

In split view, click the drawing you want to work on first.

## Box and lasso selection

In **Settings → Canvas & selection** the box selector can require full enclosure (default) or select elements as soon as the box touches them. This changes the native selection rectangle; it doesn't change lasso or document geometry. When a selection includes both a shape and an attached arrow, **Protect connections** keeps an accidental drag from detaching the arrow at the other shape. You can still select, recolor and label the arrow. [Workspace settings](WORKSPACE-STUDIO.md#select-without-pulling-connectors-apart)

Right-click the **pointer in the drawing toolbar**, not the canvas. Choose **Box select** for a rectangular selection or **Lasso select** to trace a freehand loop. The toolbar icon reflects your choice on current editors. Press **V** to return to your preferred selection tool after drawing.

1. With a mouse or pen, start on empty canvas and draw around the items you want. Hold **Shift** to add to the selection. **Esc** cancels a loop and restores the previous selection.
2. Click an item to select it, or **Shift-click** to add or remove a single item. Drag the selection to move it. The loop itself adds no stroke or Undo step.
3. For a one-off lasso in **Box select**, hold **Option** on Mac or **Alt** on Windows or Linux while dragging on empty canvas. This needs Excalidraw’s native lasso.

**Keyboard access:** focus the toolbar pointer and press **Shift + F10**, the **Menu** key or **Option/Alt + ↓**. Use the arrow keys, Home or End, then **Enter** or **Space**. **Esc** closes the menu and returns focus to the pointer.

Revamped leaves the original pointer behavior alone until you choose a mode. After that, both drawing panes remember your choice across boards and reloads in this Chrome profile. Each keeps its own selection. Changing the mode won't interrupt a drag, text edit or drawing tool in the other pane. On a compact toolbar, clicking an already active pointer reopens the menu.

**Older editors:** if the site lacks a native lasso, the pointer icon may stay the same. Start away from objects and selection handles. Revamped shows a trail and selects enclosed items on release. Leave a little extra room around curves, labels and groups. The fallback approximates curves and leaves object drags, group editing and panning to the editor. Touch gestures remain native in both modes.

## Move connected shapes

Select a shape or focus it with the keyboard. Tap an arrow key to nudge it, or hold to move continuously. Hold **Shift** for larger steps. For fine steps, hold **Command + Option + Shift** on Mac or **Ctrl + Alt + Shift** on Windows or Linux. **Option/Alt + arrow** alone navigates the diagram. One Undo reverses a continuous move.

Try moving one of two connected boxes past the other. Both tips of the snapped arrow can switch to the facing edges, as when you drag with the mouse. An unattached end stays put when you move only the connected box. Move both boxes together to carry the entire arrow. A locked item that would have to move blocks the gesture.

**Check hand-routed arrows after a long move.** Excalidraw respects manual points and pinned elbow segments. Moving a box past a pin can still send the line through the box. Adjust the bend by hand if needed.

## Turn an outline into a map or add a step to an arrow

Open the command palette with **⌘K** on Mac or **Ctrl+K** on Windows or Linux and search for **Paste outline** or **Insert shape**. You can also change the shortcuts in Settings.

### Paste outline as mind map

1. To add branches to an existing heading, select one unlocked shape or text heading. For a separate map, clear the selection.
2. Press **Option/Alt + Shift + V**. Paste plain text into the dialog. If a heading is selected, you can uncheck **Attach to the selected heading** to start a separate map.
3. Choose **Create map** or press **⌘Enter** on Mac or **Ctrl+Enter** on Windows.

Try this:

```text
- Route plan
  - North
    - Trailhead
    - Bridge
  - South
    - River path
```

You get six editable boxes. **North** and **South** connect to **Route plan**. **Trailhead** and **Bridge** connect to **North**. To change a label, select its box and press **Enter**.

- Each nonblank line makes one box. Indent one level to add a child. Use a consistent number of spaces per level or one tab per level. Pasted tabs work. In the dialog, Tab moves between controls.
- Bullets and numbers such as `-`, `*`, `•`, `1.` and `2)` are optional. Leave a space after the marker. The editor ignores blank lines and indentation shared by all lines. It keeps repeated labels as separate boxes.
- Several top-level lines start separate trees. When attached, each top-level line connects to the selected heading.
- Paste up to 120 points, 12 levels, 256 characters per label and 12,000 characters overall. Some emoji count as two characters. The dialog only uses the plain text you paste. It does not need clipboard permissions.
- A new map starts near the center of the view or farther right if the area is occupied. Attached branches go to the right of a heading, or to its left if that side is clearer. If neither side has room, make space or uncheck the attachment option.

### Insert shape into arrow

Select **one straight, one-way arrow** between two unlocked shapes or text headings. Press **Option/Alt + Shift + J**. Type a label of up to 120 characters and press **Enter**, or choose **Insert shape**.

In v0.7, Insert used **Option/Alt + Shift + I**. That key now cycles ten fills on shapes. It still opens Insert when just one arrow is selected and neither shortcut has been customized. Existing assignments in **Keyboard shortcuts** take priority.

If you insert **Review** into **Draft → Publish**, the result is **Draft → Review → Publish**. The two original boxes stay where they were. Both arrows keep the line style, direction and outer bindings. The original arrow keeps its ID, link and custom data on the segment at its original start. The new segment does not duplicate the link. The new box is selected, so pressing **Enter** again lets you edit its label.

When the gap is small, the editor tries a clear spot above or below the connection, or to either side of a vertical arrow. It leaves the drawing alone if it cannot fit the step safely. Try a shorter label or move the endpoints farther apart.

Unlike [Organize and Optimize connections](ORGANIZE.md#keep-labels-on-arrows), Insert needs an unlabeled arrow. Choose another arrow if the selected one has a manual bend, elbow, missing binding or fewer than 16 visible canvas units between its tips. Locked, grouped, framed, rotated or obstructed connections are skipped. A restyled arrow can still work if both tips match the native bindings. If a previous edit moved the tips out of alignment, the editor asks you to choose another arrow.

### Undo and navigation

**Escape** cancels an open dialog. If the editor flags a line, correct it and submit again. A failed attempt adds nothing. Both tools support drawings of up to 12,000 native elements, including bound labels.

Each successful command takes **one Undo**. Redo brings back the new boxes, labels and arrows. If the result would be hidden behind the properties panel or outside the current pane, the editor adjusts that pane’s view. Undo returns to the earlier view unless you have since panned or zoomed. For a map too large to fit at minimum zoom, the editor keeps the first root in view.

If you started on a blank board, Undo can return it to blank after autosave. Revamped checks that the editor removed exactly the map it created. If the editor can’t confirm that history, or you deleted or replaced the entire drawing, **Review replacement** protects the saved file. Choose **Save a separate copy** to keep both versions.

To rearrange an existing map, see [Organize a mind map](ORGANIZE.md).


### Resize a node with labeled connections

To fit a box around its existing text without changing the font size, use **Option/Alt + Shift + E**. A caption on a connected arrow is supported. The command updates the node, the connected tip and the caption together or leaves the node unchanged if it cannot safely preserve the route. No follow-up move is needed. An arrow previously routed by Organize or Optimize can update if Fit verifies the route still clears nearby shapes, captions and arrowheads. Fit leaves a blocked route unchanged rather than moving a manual bend.

**Option/Alt + E** enlarges a shape and its text; **Option/Alt + C** shrinks them. Set **Scale up (%)** in **Settings → Movement** to change the enlargement and its inverse shrink step. The defaults are 125% and 80%. The separate **Resize increment (px)** applies to the bracket shortcuts. Arrows attached to the resized shape, including those with labels, update along with the resize. You do not need to move the shape a second time to refresh the labels. A manually fixed elbow segment keeps its lane. Locked connectors, locked labels and damaged bindings are left alone. Undo reverses the shape and connector changes together.
