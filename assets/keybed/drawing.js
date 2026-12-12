// Export just the little diagram, never the HTML, browser state or a screenshot.
// A star becomes a native rectangle with bound text. Keep both ends of each
// arrow editable, including the backlinks Excalidraw uses when a box moves.
function drawing(nodes, labels, colors) {
  const elements = [];
  const ink = '#292142';
  const width = 128, height = 58;
  function element(type, id, x, y, w, h, extra) {
    const i = elements.length;
    const item = {
      type, id, x, y, width:w, height:h, angle:0, strokeColor:ink,
      backgroundColor:'transparent', fillStyle:'solid', strokeWidth:2, strokeStyle:'solid',
      roughness:1, opacity:100, groupIds:[], frameId:null, roundness:null,
      seed:3831 + i * 521, version:1, versionNonce:7159 + i * 307,
      index:'a' + '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i],
      isDeleted:false, boundElements:[], updated:1, link:null, locked:false,
      ...extra
    };
    elements.push(item);
    return item;
  }
  const cards = nodes.map(({x,y}, i) => {
    const card = element('rectangle', 'star-' + i, x - width/2, y - height/2, width, height, {
      roundness:{type:3}, backgroundColor:colors[i % colors.length]
    });
    const label = element('text', 'label-' + i, x - 56, y - 15, 112, 30, {
      text:labels[i], originalText:labels[i], containerId:card.id, fontSize:24,
      fontFamily:5, textAlign:'center', verticalAlign:'middle', autoResize:true, lineHeight:1.25
    });
    card.boundElements.push({type:label.type,id:label.id});
    return card;
  });
  nodes.forEach((node,i) => {
    const j = node.parent;
    if (j < 0) return;
    const from = nodes[j];
    const dx = node.x - from.x, dy = node.y - from.y;
    // Intersect the center line with both rectangular outlines, then add
    // a small air gap. The sample never permits the rectangles to overlap.
    const edge = .5 / Math.max(Math.abs(dx) / width, Math.abs(dy) / height);
    const gap = 4, t = edge + gap / Math.hypot(dx,dy);
    const runX = dx * (1 - 2*t), runY = dy * (1 - 2*t);
    const anchor = u => Math.max(0, Math.min(1, .5 + u * edge));
    const bind = (index, sign) => ({
      elementId:cards[index].id, mode:'orbit', focus:0, gap,
      fixedPoint:[anchor(sign*dx/width),anchor(sign*dy/height)]
    });
    const arrow = element('arrow', 'branch-' + i, from.x + dx*t, from.y + dy*t,
      Math.abs(runX), Math.abs(runY), {
        points:[[0,0],[runX,runY]], lastCommittedPoint:null,
        startArrowhead:null, endArrowhead:'arrow', elbowed:false,
        startBinding:bind(j,1), endBinding:bind(i,-1)
      });
    for (const box of [cards[j],cards[i]]) box.boundElements.push({type:arrow.type,id:arrow.id});
  });
  return {
    type:'excalidraw',version:2,source:'https://k0g1.github.io/Excalidraw-Revamped/',
    elements,appState:{viewBackgroundColor:'#fffdf9',gridModeEnabled:false},files:{}
  };
}

export function saveDrawing(nodes, labels, colors) {
  const scene = drawing(nodes, labels, colors);
  const blob = new Blob([JSON.stringify(scene,null,2)], {type:'application/vnd.excalidraw+json'});
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    anchor.download = 'Constellation.excalidraw';
    anchor.href = url;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
