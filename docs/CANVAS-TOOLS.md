# Turn an outline into a map or add a step to an arrow

Both commands work on the active drawing. In split view, click the canvas you want first. Open the command palette with **⌘K** on Mac or **Ctrl+K** on Windows and search for **Paste outline** or **Insert shape**. You can also change the shortcuts in Settings.

## Paste outline as mind map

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

## Insert shape into arrow

Select **one straight, one-way arrow** between two unlocked shapes or text headings. Press **Option/Alt + Shift + I**. Type a label of up to 120 characters and press **Enter**, or choose **Insert shape**.

If you insert **Review** into **Draft → Publish**, the result is **Draft → Review → Publish**. The two original boxes stay where they were. Both arrows keep the line style, direction and outer bindings. The original arrow keeps its ID, link and custom data on the segment at its original start. The new segment does not duplicate the link. The new box is selected, so pressing **Enter** again lets you edit its label.

When the gap is small, the editor tries a clear spot above or below the connection, or to either side of a vertical arrow. It leaves the drawing alone if it cannot fit the step safely. Try a shorter label or move the endpoints farther apart.

Choose another arrow if the selected one has a label, manual bend, elbow, missing binding or fewer than 16 visible canvas units between its tips. Locked, grouped, framed, rotated or obstructed connections are skipped. A restyled arrow can still work if both tips match the native bindings. If a previous edit moved the tips out of alignment, the editor asks you to choose another arrow.

## Undo and navigation

**Escape** cancels an open dialog. If the editor flags a line, correct it and submit again. A failed attempt adds nothing. Both tools support drawings of up to 12,000 native elements, including bound labels.

Each successful command takes **one Undo**. Redo brings back the new boxes, labels and arrows. If the result would be hidden behind the properties panel or outside the current pane, the editor adjusts that pane’s view. Undo returns to the earlier view unless you have since panned or zoomed. For a map too large to fit at minimum zoom, the editor keeps the first root in view.

If you started on a blank board, Undo can return it to blank after autosave. Revamped checks that the editor removed exactly the map it created. If the editor can’t confirm that history, or you deleted or replaced the entire drawing, **Review replacement** protects the saved file. Choose **Save a separate copy** to keep both versions.

To rearrange an existing map, see [Organize a mind map](ORGANIZE.md).
