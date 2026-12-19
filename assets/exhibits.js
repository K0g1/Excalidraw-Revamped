// The gallery uses real captures. Animation clips are loaded only on request.
export const exhibits = [
  {
    id:"studio", name:"Workspace Studio", article:"appearance", link:"Customize your workspace", version:"0.8.1",
    detail:"Preview the default shape and its outgoing arrow. Pick a different theme without changing the colors in your drawings.",
    views:[["Shape", "studio-default", "Workspace Studio showing the live default shape, its label, and an outgoing arrow"],
           ["Theme", "studio-appearance", "Workspace settings showing the interface preset gallery"],
           ["Magnifier", "studio-lens", "A selected diagram object and its text enlarged inside the canvas while the surrounding drawing stays zoomed out"]]
  },
  {
    id:"files", name:"Local files", article:"explorer/search-inside-boards", link:"Search your boards", version:"0.7.0",
    detail:"Pick a folder for your .excalidraw files. Revamped saves changes there and can find text across your boards.",
    views:[["Light", "sky-light", "Night sky board with the Sky journal file explorer"],
           ["Dark", "sky-dark", "The same Night sky board in the dark editor"],
           ["Search", "sky-search", "A search for Saturn finds two drawings in the Sky journal workspace"]]
  },
  {
    id:"outline", name:"Outline to map", article:"keyboard/paste-outline-as-mind-map", link:"Paste an outline", version:"0.7.0",
    detail:"Paste a list with indented lines. Each line becomes an editable shape, with arrows connecting it to its parent.",
    views:[["Outline","outline-text","A ten-line outline of the Moon, planets and stars in the paste dialog"],
           ["Map","outline-map","The ten headings connected on the Stargazing board"]]
  },
  {
    id:"split", name:"Split boards", article:"explorer/work-side-by-side", link:"Work side by side",
    detail:"Drag a tab or a file to either side of your board. Keep the big picture open while you draw the details on a second canvas.",
    views:[["Two boards","pair-light","Night sky and Moon phases open in two independent editors"]]
  },
  {
    id:"pdf", name:"PDF clippings", article:"pdf", link:"Clip a figure",
    detail:"Open a PDF beside your board. Draw a box around a figure, adjust its corners and drag the selection onto the canvas as a PNG.",
    views:[["Light", "split-light", "A Saturn diagram clipped from the PDF at right into a board on the left"],
           ["Dark", "split-dark", "The PDF and board side by side in the dark editor"]],
    clip:["pdf-story", "A cropped Saturn diagram moves from the PDF to the canvas."]
  },
  {
    id:"organize", name:"Organize a map", article:"organize", link:"Layout and limits",
    detail:"Give connected headings more room. Organize rearranges the selection or the connected maps on your board. One Undo puts everything back.",
    views:[["Before","scrambled-board","Scattered Field Atlas topics with several crossing arrows"],
           ["After","organized-board","Field Atlas branches grouped by topic after Organize"]]
  },
  {
    id:"connections", name:"Optimize connections", article:"organize/shorten-arrows-without-moving-shapes", link:"Shorten a route",
    detail:"Keep the boxes where you put them. Optimize Connections looks for shorter, clear paths between their edges, leaving blocked routes alone.",
    views:[["Before","angled-links","An arrow connects two offset boxes on a steep diagonal"],
           ["After","optimized-links","The same two boxes connected by a short vertical arrow"]]
  },
  {
    id:"fit", name:"Fit labels", article:"fit", link:"Fit and resize",
    detail:"Fit a box around its label without changing the font size. The archived capture shows the old dialog. In v0.8.1 choose Settings → Fit shape to text for manual, after-edit or live fitting.",
    views:[["Earlier settings","editor-settings","An earlier Settings dialog with a single checkbox for live fitting. Version 0.8.1 offers three modes."]],
    clip:["keys", "Ctrl + Right adds a connected shape. Alt + Shift + E fits its label."]
  }
];
