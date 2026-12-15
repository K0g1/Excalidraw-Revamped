# Organize a mind map

Open a local whiteboard. Pick the tool based on what you want to keep in place.

| Goal | Toolbar or command palette | Mac | Windows / Linux |
| --- | --- | --- | --- |
| Rearrange topics and route arrows | Organize mind map | Option + Shift + O | Alt + Shift + O |
| Shorten connections without moving boxes | Optimize connections | Option + Shift + K | Alt + Shift + K |

Each successful action takes **one Undo**. The camera stays where you left it. Press **Shift + 1** to see the whole drawing.

## Work on one branch

1. Select the shapes and connected images you want to rearrange. Include any arrows you want Organize to reroute. A box takes its bound label with it.
2. Click **Organize**. Other topics stay put. The tips of an unselected arrow can follow the shapes you move, but any hand-placed waypoints stay at their original canvas coordinates.
3. If a fixed bend blocks a branch, include that arrow in your selection and try again.

Selecting just a bound arrow lets Organize reroute it between two stationary endpoints. Selecting only a label never selects its parent. Several loose shapes or standalone text elements can be packed together without inventing links.

**For the whole board**, clear the selection first. Organize follows actual bindings on the active whiteboard. Detached items, keyboard marks and the other split pane are outside its scope.

### Connect a picture or a PDF crop

Draw an arrow until it snaps to the picture. An arrow that only touches an image visually does not make it part of the map. Organize can move a connected picture without resizing, flipping or recropping it. Optimize uses the visible edges of the crop and leaves the picture in place. A crop linked to a PDF still opens the same source region.

Finish cropping first. Loose images, locked objects, and pictures in groups or frames stay where they are.

## Choose which connections matter

Imagine a large **Plan** heading connected to a large **Build** heading and a small **Notes** box. The planner gives the connection between the two headings more weight. Give an arrow a thicker stroke to emphasize a relationship even when its endpoints are small. Matching heavy outlines suggest peer topics. A large difference in outline weights signals a different hierarchy.

The planner combines those signals with the size of each box, its number of neighbors and how close it is to the rest of the graph. This helps keep busy junctions near their branches. Eligible boxes fit their text with the current **Fit shape to text** settings. The font size stays the same.

The planner compares ways to arrange the branches around central topics and connected groups. It checks the actual space between box edges, looks for straight paths and penalizes crossings, crowded labels and unnecessary turns. It also considers the existing layout. If a tidy branch just needs a little more room for an arrow label, the planner tries to nudge the less important endpoint instead of moving the whole branch. On a tall, narrow board, the planner also checks whether the same branches could use the width of the screen. A smaller bounding box alone can be misleading. The planner checks how far you would have to zoom out to see both ends of a long link. It keeps text upright.

Two examples show why the same command can produce different arrangements.

- **Parallel steps.** Three short sequences start together and end at the same milestone. Organize can lay them out in lanes, then turn the next section back across the canvas at the milestone.
- **A central topic with several comparisons.** The planner tries lining up related items on either side of the topic. If too many arrows would share the same edge, it can spread the branches around the topic instead. The links may be longer, but it’s easier to follow each one into the right branch.

If a clean map has large gaps, Organize can draw its branches closer to the hub before trying to rebuild them. It can’t guarantee a crossing-free drawing. Some graphs require crossings even with unlimited canvas space. If a busy junction still looks crowded, spread out a few of its neighbors, select only the arrows at that junction and run **Optimize connections**. This leaves the rest of the layout alone.

## Keep labels on arrows

Both tools support ordinary arrows with one bound, editable text label. A label stays on the same arrow. If you dragged the label along the line, the planner keeps its relative position on the new path. The planner checks where the words sit on the path and looks for space between neighboring arrowheads. If a line would graze another arrowhead on a busy junction, Organize can slide the tips along the outline or approach from a different side. A nearby free-standing text box is an obstacle, never an inferred connection label.

**Optimize connections** works on one selected arrow, the arrows attached to selected shapes, or the whole active board if nothing is selected. It can remove manual bends and move tips along the same shapes when a clear, short straight route fits. A long caption, another object or a fixed anchor can rule out the shortcut. The original path stays in place if it can’t be shortened safely. Try moving a long label toward the middle of its arrow or giving its endpoints more space.

**Insert shape into arrow** is a separate command. It still needs an [unlabeled arrow](CANVAS-TOOLS.md#insert-shape-into-arrow).

## What stays put

Locked, grouped, framed, rotated and unsupported objects stay put. A locked, elbowed, partly unbound or malformed connector can pin a topic. The same applies to a locked arrow label or a label fixed directly over a tip. Fixed interior anchors stay fixed. Text, colors, stacking order and arrow direction are preserved.

The editor checks the drawn strokes, arrowheads and label bounds before applying the result. If needed, Organize retries with more clearance. If it can’t find a safe arrangement, it leaves the drawing alone. Changing the board or selection while a layout is being computed cancels that edit.

Organize supports up to 1,536 nodes, 4,608 related arrows, 6,000 other obstacles and 12,000 native scene records per run. The search has a work limit. Select a smaller section if the planner reaches it. The layout runs in your browser. No online model or upload is required.
