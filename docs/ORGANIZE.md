# Organize a mind map

Open a local whiteboard and click **Organize** in the workspace toolbar. The same command appears as **Organize mind map** in the command palette. It has no default shortcut; you can assign one in **Settings → Keyboard shortcuts**.

- **One connected map:** select any shape, its bound label, or a connector in that map. Organize follows the connections in both directions. Select items in several independent maps to organize just those maps.
- **All connected maps:** deselect everything on the canvas, then click **Organize**. Loose sketches, notes, and images stay where they are. Proximity alone does not count as a connection: arrow ends must actually be bound to their shapes.
- **Split view:** the button acts on the active whiteboard. A PDF is a read-only reference, never a layout target.

The organizer fits eligible rectangles, ellipses, and diamonds to their **existing** label font, using your **Fit shape to text** settings. It then balances branches around the best-connected nodes, giving larger text more prominence. It tries compact layouts and alternate connector paths, keeps arrow directions and arrowheads, and routes around fixed items. An explicitly fixed interior anchor stays fixed. Source text, colors, stacking order and selection do not change.

**Undo** reverts the organization in one step. Clicking **Organize** twice without changing the drawing does not add another undo step. The command does not automatically change zoom; use **Fit the drawing** (Shift+1) if new branches are outside your viewport.

### What stays put

Locked items, groups, frames, rotated objects, full-page imports, images, freehand marks, and detached notes are never rearranged. A shape with a locked, labeled, elbowed, or partly unbound connector is held in place rather than breaking the connection. Unlocked, two-ended non-elbow arrows may receive new waypoints. A label whose font cannot safely be measured retains its current size. The extension records a small geometry fingerprint on connectors it reroutes. That lets the resize shortcuts keep its routes attached; manually editing an arrow’s waypoints invalidates the fingerprint. Other custom metadata on the arrow stays intact. Before applying a layout, Organize checks the native drawn curves, sketch strokes, and arrowheads against the other objects. If a stroke nearly clips a neighboring box, it tries wider spacing before giving up. A status message reports fixed items and any remaining routing compromises.

Some graphs cannot be drawn without crossings. Large boards or dense obstacles can also exceed the bounded layout search. If it cannot find a safe route, it leaves the entire drawing unchanged. The limits per operation are 512 connected nodes, 1,024 map arrows, 600 unrelated obstacles, and 12,000 scene elements including deleted records; where possible, select a smaller independent map and try again. All layout computation stays local to the browser. No account, server, or folder permission is added by Organize.

