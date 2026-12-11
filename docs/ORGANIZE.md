# Organize a mind map

Open a local whiteboard and click **Organize** in the toolbar. You can also run **Organize mind map** from the command palette or assign it a shortcut in Settings.

## Choose what moves

- **Part of a board:** select the shapes you want to rearrange. Organize doesn't follow arrows outward and move their neighbors. A box takes its bound label with it. Selecting only that label does not select the box. If you select several loose shapes or standalone text elements, Organize lays them out in a grid without creating links.
- **Arrows:** select an arrow if you want to give Organize permission to reroute it. Selecting just a two-ended arrow keeps its two shapes fixed. If you select a shape but not its arrow, the tips can follow the shape, while any hand-placed intermediate points stay at the same canvas coordinates.
- **All connected maps:** clear the native selection first. Organize follows actual bound connections on the active whiteboard and leaves detached items alone. Marks from **Option/Alt+M** do not change the scope. In split view the other pane stays untouched.

## How the layout is chosen

Eligible boxes are fitted to their existing label font using your **Fit shape to text** settings. The most connected, central topics carry more weight, with outgoing connections and text size used to distinguish otherwise similar topics. A large empty rectangle does not outrank a well-connected heading just because it takes up more space.

The planner compares several arrangements, including branches arranged like spokes and layouts where connected boxes pull together while nearby labels push apart. It measures the space between box edges rather than just the distance between their centers. It favors clear straight arrows, but can bend a selected connector to avoid a fixed object. A long chain can wrap into reading rows rather than forcing you to pan across dozens of screens. The same unchanged diagram and selection produce the same result on the next click.

**Undo** restores the whole change in one step. Organize doesn't change the zoom. Use **Fit the drawing** (Shift+1) if a branch moved offscreen.

## What stays put

Locked, grouped, framed, rotated, and unsupported objects stay where they are. Images and freehand work act as obstacles. A shape with a locked, labeled, elbowed or partly unbound connector is held in place rather than breaking the connection. An explicitly fixed interior arrow anchor stays fixed. Fonts, source text, colors, stacking order, and selection are preserved.

Before committing, the editor checks native drawn strokes and arrowheads, including sketch curves. If a line would hit an unrelated item, Organize tries a wider layout. If no safe result fits, nothing changes. Some graphs cannot be drawn without crossings. Some partial selections cannot move without disrupting an unselected waypoint. Try selecting that connector as well, or leave more room around the selection.

Each run supports up to 512 nodes, 1,024 related arrows, 600 other obstacles, and 12,000 native scene records. The planner has a bounded search budget. All computation stays in the browser.
