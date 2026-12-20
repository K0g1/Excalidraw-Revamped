# Workspace Studio

Open **Settings** on the workspace bar. Search by what you want to change, or choose a section in the sidebar. Closing Settings returns you to the workspace. Tab still moves between controls while a dialog or text field has focus.

## Build a labeled chain

1. Press **Command + Enter** on Mac or **Ctrl + Enter** on Windows/Linux to make a separate shape.
2. With the shape selected, hold **Command + Control** on Mac or **Ctrl + Alt** on Windows/Linux and press **↑, →, ↓ or ←**. A new shape appears immediately in that direction and the **arrow** is selected. For the new **shape** to be selected instead, use **Ctrl + arrow** on Windows/Linux or [preview a branch on Mac](#preview-branches-on-mac).
3. Press **Enter** to write on the arrow, then **Esc** to finish. **Tab** follows the arrow to its destination. Press **Enter** again to label the destination.
4. Press **Shift + Tab** to walk back. Tap either key again to move another step: shape → connecting arrow → next shape. If there’s no connection in that direction, Tab moves keyboard focus normally. **Option/Alt + F** and **Option/Alt + A** remain alternate defaults unless you reassigned them.
5. To remove the newly created branch, select the child and use **Delete** or **Backspace**. Revamped removes the arrow it created for that child. Drawing an arrow yourself doesn't make it a disposable branch connector; deleting the child does not also delete that manually created arrow.

On Mac, Chrome can use **Command + Option + ←/→** to switch browser tabs. Use **Control** instead of Option for this shortcut.

To link existing nodes, **click the first node without Shift**, Shift-click each additional node in order, then press **Option/Alt + K**. Selecting A, C, B connects A → C → B. Shift-click a selected node twice to remove it and add it back at the end. Box and lasso selections have no click order; click a starting node to begin a new chain. Explicit Option/Alt + M marks still take precedence.

**Backtick** (the grave-accent key) replaces Tab in the shape-type switcher. The cycle is **rectangle → standalone text → oval → diamond**. Standalone text is a native text element, not an invisible box. Backtick has no special function while you type in a label.

## Preview branches on Mac

Select or focus a shape, hold **Command**, and tap **→ → ↑** without releasing Command between taps. The faint branches show two new shapes on the right and one above the same starting shape. Each tap adds one preview; holding down an arrow key doesn’t add more.

Release **Command** to add the branches and select the last new shape. One **Undo** removes all the new shapes and their arrows. Press **Esc** while still holding Command to discard the previews without changing the board. **Command + Control + arrow** still adds one branch immediately with the arrow selected, and **Command + Return** still makes a separate shape.

To build a **chain** instead of several branches from one shape, release Command between gestures. For example, **Command + →**, release, then **Command + ↑**, release, adds a child to the right and a grandchild above that child. Each gesture has its own Undo.

## Set the starting shape

**Default shape** controls the object created with Command/Ctrl + Enter. Change the shape type, stroke and fill, line width, font, size, and outgoing arrow width. The live preview shows how the choices work together before you draw. These settings affect future shapes; they do not restyle existing drawings.

In **Connected shapes**, choose which properties each new branch copies. Stroke color and fill are separate switches. Font size, line width and shape dimensions can be inherited separately. If you keep the source stroke but turn off source fill, the new shape uses your default fill. Upgrading from an old combined setting preserves the old choice for both colors.

## Scale shapes and text by percentage

In **Movement → Scale up (%)**, choose the size reached after one press of **Option/Alt + E**. The default is 125% of the current size. **Option/Alt + C** uses the inverse, 80% by default. Set 150% and the grow step is 1.5×; shrink divides by 1.5. Both commands change the shape and its label. Size limits still apply.

**Resize increment (px)** is separate: **Option/Alt + ]** or **[** changes the selection’s longer side by a fixed number of pixels without scaling a bound label’s font.

## Select without pulling connectors apart

In **Canvas & selection**, choose whether a box must enclose a whole element or just touch it to select it. Enclose is the original behavior. Lasso selection remains separate. Enable **Protect connections** to prevent a selection drag from pulling an arrow away from its neighbor. The arrow is still selectable, so its label, stroke and other properties can be edited.

## Write and focus

In **Settings → Fit shape to text**, choose **Fit shapes after editing their labels** instead of live fitting. The box fits when you finish changing its label. With an ordinary attached arrow, its tip and existing caption follow the box automatically. You don’t need to press a Fit shortcut or nudge the shape.

Choose **Fit shapes while editing their labels** if you want the box, an ordinary attached arrow tip and its existing caption to move together as you type, before you leave the label.

Manual fitting is still the default. Use **Option/Alt + Shift + E** to fit on demand in any mode. Locked shapes, arrows and captions stay protected, as do routes that cannot be updated safely.

Turn on native **Zen mode** with **Option/Alt + Z**. The workspace tab strip moves out of view. Bring the pointer to the top edge to reveal it; move away to hide it again. The strip remains usable with keyboard focus, and reduced-motion preferences turn off the fade.

## Read and edit at any zoom

Select a shape, arrow, text, drawing stroke, image or group of elements. The **selection magnifier** fits the selection and its attached labels inside a fixed frame. The frame sits inside the active drawing pane, beside the file browser and above the zoom controls. Selecting another object or typing in a label does not resize the frame or change the board’s zoom. Clearing the selection hides it.

Edit a label normally. The magnifier mirrors the label and its insertion point. Click a different place in the magnified text to move the **same** cursor, then keep typing; the preview is not a second text field. Ordinary canvas clicks outside the panel still go to the drawing.

Drag the top edge, right edge or upper-right handle to resize the frame. Width and height change together. Open **Settings → Selection magnifier** to adjust opacity, set a maximum width or turn the magnifier off. A narrow pane can temporarily display it smaller without replacing your preferred size. The magnifier starts enabled, and it never appears in a drawing export.

The magnifier is a reading aid for a selection, not a second editor for an entire workspace. When a selection exceeds its rendering budget, it displays a message rather than showing an incomplete preview.

## Personalize and transfer

- **Appearance:** choose among 25 interface presets, or customize the theme's individual colors. Existing shapes and exported drawings keep their own colors.
- **Keyboard shortcuts:** assign a primary and an alternate to the same action. A duplicate chord is flagged rather than silently taking another action's shortcut. Clear just the slot you don't want.
- **Import & export:** save a settings file to use the same choices in another installation. It contains preferences, not boards, tabs, workspace paths, or directory permissions. Importing preferences does not change drawing files.
