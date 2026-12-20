import { installInstrument } from "./keybed/instrument.js";
import { saveDrawing } from "./keybed/drawing.js";

// A small, bounded diagram model for trying a few controls. It does not read
// files or run the editor. Only keyboard events inside this board are handled.
const canvas = document.getElementById("canvas");
const cta = document.getElementById("commands");
const undo = document.getElementById("undo");
const reset = document.getElementById("reset");
const message = document.querySelector(".pad-message");
const order = ["Vega", "Altair", "Deneb", "Sirius", "Capella", "Polaris", "Spica", "Rigel", "Antares", "Castor", "Mira", "Pollux"];
const colors = ["#d4bcff", "#ffbd8e", "#d7fa8f", "#acf2ff", "#ffb8df"];
const arrows = { ArrowRight:[1,0], ArrowLeft:[-1,0], ArrowDown:[0,1], ArrowUp:[0,-1] };
const seed = [
  { x:270, y:188, parent:-1 },
  { x:516, y:91, parent:0 },
  { x:105, y:306, parent:0 }
];
const copy = nodes => nodes.map(item => ({...item}));
const active = () => document.documentElement.dataset.motion === "on" && canvas.classList.contains("watching");
let nodes = copy(seed), curr = 0, history = [], shown = copy(seed), tick = 0;
let drag = null, view = [0,0,660,405], pending = [];
const instrument = installInstrument(step => {
  if (!drag) select((curr + step + nodes.length) % nodes.length);
});

// These marks differ quite a bit between system fonts. Use the same engraved
// glyphs on every keyboard while keeping the key names available to readers.
const symbols = {
  "→":["Right arrow","M3 10h14m-6-6 6 6-6 6"],
  "↓":["Down arrow","M10 3v14m-6-6 6 6 6-6"],
  "⌘":["Command","M7.5 7.5H5a2.5 2.5 0 1 1 2.5-2.5v10a2.5 2.5 0 1 1-2.5-2.5h10a2.5 2.5 0 1 1-2.5 2.5V5A2.5 2.5 0 1 1 15 7.5z"],
  "⌥":["Option","M2 4h4l7 12h5M12 4h6"],
  "⇧":["Shift","M10 2l8 8h-4.5v7.5h-7V10H2z"]
};
function legend(key) {
  if (!Object.hasOwn(symbols,key)) return `<kbd>${key}</kbd>`;
  const [name, path] = symbols[key];
  return `<kbd><span class="sr" aria-hidden="true">${key}</span><span class="sr">${name}</span><svg aria-hidden="true" viewBox="0 0 20 20"><path d="${path}"/></svg></kbd>`;
}
function controls() {
  const mac = document.documentElement.dataset.platform === "mac";
  document.getElementById("batch-help").hidden=!mac;
  const cmd = mac ? "⌘" : "Ctrl", alt = mac ? "⌥" : "Alt";
  const actions = [
    ["ArrowRight", "right", "Add right", cmd, "→"],
    ["ArrowDown", "down", "Add below", cmd, "↓"],
    ["parent", "follow", curr === 0 ? "Follow" : "Follow back", alt, curr === 0 ? "F" : "A"],
    ["layout", "organize", "Organize", alt, mac ? "⇧" : "Shift", "O"]
  ];
  cta.innerHTML = actions.map(([id, asset, name, ...keys]) =>
    `<button data-act="${id}">
      <span class="keycap">
        <img src="./assets/keybed/${asset}.webp" alt="" width="528" height="336" loading="lazy" draggable="false">
        <span class="key-legend"><span class="key-name">${name}</span>
          <span class="chord">${keys.map(legend).join('<span aria-hidden="true">+</span>')}</span>
        </span>
      </span>
    </button>`
  ).join("");
}
function store() {
  history.push({nodes:copy(nodes),curr});
  if (history.length > 40) history.shift();
  undo.disabled = false;
}
function bounds(list) {
  const x1 = Math.min(0,...list.map(n => n.x-95)), x2 = Math.max(660,...list.map(n => n.x+95));
  const y1 = Math.min(0,...list.map(n => n.y-67)), y2 = Math.max(405,...list.map(n => n.y+67));
  return [x1,y1,x2-x1,y2-y1];
}
// Keep one SVG tree. The mark pool is immutable; wires and note groups
// enter or leave only when the sample's node count changes.
const pane = canvas.parentElement;
const marks = [[74,87,29],[110,120,13],[543,274,18],[506,312,35],[411,342,12],[340,52,14]];
const cards = [], lines = [];
const svgNS = "http://www.w3.org/2000/svg";
function element(tag, parent, attrs = {}) {
  const child = document.createElementNS(svgNS, tag);
  for (const [name,value] of Object.entries(attrs)) child.setAttribute(name, value);
  parent.append(child);
  return child;
}
const dots = marks.map(([x,y,w],i) => element("use", canvas, {
  href:"#star", x:x-w/2, y:y-w/2, width:w, height:w, fill:colors[(i+1)%5],
  class:"spark", "aria-hidden":"true"
}));
const connectors = element("g", canvas, {
  stroke:"#f0ecff", "stroke-linecap":"round", "stroke-linejoin":"round",
  fill:"none", "stroke-width":2.6
});
const ring = element("rect", canvas, {
  class:"ring", x:-71, y:-36, width:142, height:72, rx:18,
  stroke:"#fffbe8", "stroke-width":2, "stroke-dasharray":"6 6", fill:"none"
});
function note(i) {
  const group = element("g", canvas, {class:"note","data-index":i, "aria-label":order[i]});
  const face = element("g",group,{transform:`rotate(${[-3,3,-2,1][i%4]})`});
  face.style.color = colors[i % colors.length];
  element("rect",face, {x:-73,y:-40,width:146,height:80,fill:"transparent",rx:14});
  element("path",face, {
    class:"rays",d:"M-83 -4l-9 -1 M-68 -42l-10 -8 M-44 -48l-2 -8 M64 -43l11 -9 M82 -5l11 -2 M69 41l10 8 M43 47l3 9 M-68 42l-10 9",
    stroke:"currentColor", "stroke-width":3, "stroke-linecap":"round"
  });
  element("rect",face, {
    class:"ink",x:-64,y:-29,width:128,height:58,rx:14,fill:"#1d1939",stroke:"currentColor","stroke-width":2.8
  });
  element("path",face, {
    d:"M-62 -15Q-61 -30 -50 -28L41 -29Q64 -31 65 -12 M62 15Q60 29 46 27L-53 30Q-65 27-64 15",
    fill:"none",stroke:"currentColor","stroke-width":1.5,opacity:.88
  });
  element("use",face, {
    class:"mini-star",href:"#star",x:-53,y:-11.5,width:23,height:23,fill:"currentColor"
  });
  element("text",face,{x:10,y:8,"text-anchor":"middle",fill:"#fffdf8"}).textContent=order[i];
  return group;
}
function update(el, name, value) {
  if (el.getAttribute(name)!==value) el.setAttribute(name,value);
}
function wire(el,a,b) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const f=Math.min(.42,1/Math.max(Math.abs(dx)/76,Math.abs(dy)/40));
  const x=a.x+dx*f,y=a.y+dy*f;
  const angle=Math.atan2(dy,dx)*180/Math.PI;
  const length=Math.hypot(dx,dy)*(1-f*2);
  update(el,"transform",`translate(${x} ${y}) rotate(${angle})`);
  update(el,"d",`M0 0 Q${length/2} -9 ${length} 0 l-12 -8m12 8 -14 5`);
}
function draw() {
  update(canvas,"viewBox",view.join(" "));
  while (cards.length<shown.length) cards.push(note(cards.length));
  while (cards.length>shown.length) cards.pop().remove();
  while (lines.length<shown.length-1) lines.push(element("path",connectors,{class:"wire"}));
  while (lines.length>shown.length-1) lines.pop().remove();
  if (ring.parentElement!==cards[curr].firstElementChild) {
    cards.forEach((card,i) => card.classList.toggle("chosen", i === curr));
    cards[curr].firstElementChild.append(ring);
  }
  shown.forEach((p,i)=>{
    update(cards[i],"transform",`translate(${p.x} ${p.y})`);
    if (i) wire(lines[i-1],shown[p.parent],p);
  });
  marks.forEach(([x,y],i)=>{
    const hidden = shown.some(p=>Math.abs(p.x-x)<92 && Math.abs(p.y-y)<64);
    update(dots[i],"visibility",hidden ? "hidden" : "visible");
  });
}

// A long branch grows a native scrollable surface instead of shrinking text
// below a useful size. Follow the selected note, not the page scroll position.
let paneWidth = 0, paneHeight = 0;
function frameBoard(follow = true) {
  if (!paneWidth || !paneHeight) return;
  // Fit the opening arrangement edge to edge on compact phones, then
  // smoothly widen the minimum scale as a branch extends past the board.
  const extension = Math.max(view[2]-660,view[3]-405);
  const floor = .43 + .08 * Math.min(1,extension/170);
  const scale = Math.min(.65, Math.max(floor, Math.min(paneWidth/660,paneHeight/405)));
  const w=Math.floor(view[2]*scale), h=Math.floor(view[3]*scale);
  const wide=w>paneWidth, tall=h>paneHeight;
  const minWidth=wide ? w+"px" : "0px", minHeight=tall ? h+"px" : "0px";
  if (canvas.style.minWidth!==minWidth) canvas.style.minWidth=minWidth;
  if (canvas.style.minHeight!==minHeight) canvas.style.minHeight=minHeight;
  const pan=wide && tall ? "↔ ↕" : wide ? "↔" : tall ? "↕" : "";
  const cue=document.getElementById("pan-hint");
  if (cue.textContent!==pan) cue.textContent=pan;
  if (!follow || drag) return;
  if (wide) pane.scrollLeft=(shown[curr].x-view[0])*scale-paneWidth/2;
  if (tall) pane.scrollTop=(shown[curr].y-view[1])*scale-paneHeight/2;
}
function measureBoard() {
  paneWidth=pane.offsetWidth;
  paneHeight=pane.offsetHeight;
  frameBoard();
}
if ("ResizeObserver" in window) new ResizeObserver(measureBoard).observe(pane,{box:"border-box"});
else window.addEventListener("resize",measureBoard);
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entry])=>canvas.classList.toggle("watching",entry.isIntersecting)).observe(pane);
} else canvas.classList.add("watching");

function render(messageText, added = false, skip = false, track = true) {
  cancelAnimationFrame(tick);
  message.textContent = messageText;
  const follow = cta.querySelector('[data-act="parent"]');
  follow.querySelector(".key-name").textContent = curr === 0 ? "Follow" : "Follow back";
  follow.querySelector("kbd:last-child").textContent = curr === 0 ? "F" : "A";
  instrument.display(order[curr],curr,nodes.length);
  const start = nodes.map((n,i) => {
    const pos = shown[i] || shown[n.parent] || n;
    return {x:pos.x,y:pos.y,parent:n.parent};
  });
  const from = [...view], to = bounds(nodes);
  const duration = active() && !skip ? (added ? 365 : 475) : 0;
  const t0 = performance.now();
  function step(now) {
    const t = !duration || !active() ? 1 : Math.min(1,(now-t0)/duration);
    const progress = 1 - (1 - t)**4;
    view = from.map((a,i) => a+(to[i]-a)*progress);
    shown = start.map(({x,y,parent},i) => ({
      x:x+(nodes[i].x-x)*progress, y:y+(nodes[i].y-y)*progress, parent
    }));
    draw();
    frameBoard(track);
    if (t < 1) tick = requestAnimationFrame(step);
  }
  step(t0);
}
function free(x,y,index=-1,occupied=nodes) {
  return occupied.every((n,i)=>i===index || Math.abs(x-n.x)>=157 || Math.abs(y-n.y)>=86);
}
function locationFor(key,occupied) {
  const here = nodes[curr], [dx,dy] = arrows[key];
  let x = here.x + dx*203, y = here.y + dy*116;
  for (let offset=1; !free(x,y,-1,occupied); offset++) {
    const sign = offset % 2 ? -1 : 1;
    x = here.x + dx*203 + dy*sign*Math.ceil(offset/2)*174;
    y = here.y + dy*116 + dx*sign*Math.ceil(offset/2)*98;
  }
  return {x,y,parent:curr};
}
const ghosts=element("g",canvas,{"data-preview":"branches","aria-hidden":"true","pointer-events":"none",
  fill:"none",stroke:"#f1e6ff","stroke-width":2.5,"stroke-dasharray":"8 5"});
function preview(key) {
  if (nodes.length+pending.length >= order.length) {
    message.textContent=pending.length ? "The sample is full. Release Command to add the previews, or press Esc to discard." : "All 12 stars connected. Undo or reset to start again.";
    return;
  }
  const child=locationFor(key,[...nodes,...pending]);
  const label=order[nodes.length+pending.length];
  pending.push(child);
  cancelAnimationFrame(tick); shown=copy(nodes);
  view=bounds([...nodes,...pending]); draw(); frameBoard();
  // Paint into a separate overlay. Saving, hit testing and Undo see only committed nodes.
  canvas.append(ghosts);
  const branch=element("g",ghosts,{"data-preview-star":label});
  wire(element("path",branch),nodes[curr],child);
  element("rect",branch,{x:child.x-64,y:child.y-29,width:128,height:58,rx:14,fill:"#302940"});
  element("text",branch,{x:child.x,y:child.y+8,"text-anchor":"middle",fill:"#f1e6ff",stroke:"none",
    "font-family":"Caveat, cursive","font-size":26}).textContent=label;
  message.textContent=pending.length+" preview"+(pending.length===1?"":"s")+" from "+order[curr]+". Release Command to add; Esc to discard.";
}
function finishPreview(commit=false) {
  if (!pending.length) return;
  const batch=pending; pending=[]; ghosts.replaceChildren();
  if (!commit) { render("Preview canceled. "+order[curr]+" selected.",false,true); return; }
  store(); nodes.push(...batch); curr=nodes.length-1;
  instrument.chime(curr,nodes.length===order.length);
  render(batch.length+" branch"+(batch.length===1?"":"es")+" added. "+order[curr]+" selected. One Undo removes this set.",true);
}
function add(key) {
  if (nodes.length === order.length) return render("All 12 stars connected. Undo or reset to start again.",false,true);
  const child=locationFor(key,nodes);
  store();
  const previous = order[curr];
  nodes.push(child);
  curr = nodes.length-1;
  const complete = nodes.length === order.length;
  instrument.chime(curr, complete);
  render(complete ? "All 12 stars connected. Save your drawing or try Organize." :
    `Connected ${previous} to ${order[curr]}. Try Follow back.`, true);
}
function organize() {
  const arranged = copy(nodes);
  let row=0;
  function place(i,depth=0) {
    const children = arranged.map((n,j) => n.parent === i ? j : -1).filter(j=>j>=0);
    const positions = children.map(j=>place(j,depth+1));
    arranged[i].x = depth * 202;
    arranged[i].y = positions.length ? (positions[0]+positions.at(-1))/2 : row++*101;
    return arranged[i].y;
  }
  place(0);
  const left = (660-Math.max(...arranged.map(p=>p.x)))/2;
  const top = (405-(row-1)*101)/2;
  arranged.forEach(n => { n.x+=left; n.y+=top; });
  if (nodes.some((n,i)=>n.x!==arranged[i].x || n.y!==arranged[i].y)) {
    store(); nodes = arranged;
    instrument.chime(curr, true);
    render("Branches organized. Undo restores the previous layout.");
  } else render("Already arranged. Try dragging a star first.",false,true);
}
function select(i,track=true) {
  curr = i;
  instrument.chime(curr);
  render(order[curr] + " selected. Add a branch or move it with the arrow keys.",false,true,track);
}
function action(type, outgoing = curr===0) {
  if (drag) return;
  const b = cta.querySelector(`[data-act="${type}"]`);
  if (b) {
    b.classList.add("pressed");
    setTimeout(()=>b.classList.remove("pressed"),170);
  }
  if (Object.hasOwn(arrows,type)) add(type);
  else if (type === "layout") organize();
  else if (type === "parent") {
    const next = outgoing ? nodes.findIndex(n => n.parent === curr) : nodes[curr].parent;
    if (next >= 0) select(next);
    else render(outgoing ? "No outgoing branch. Add a star first." : "Vega is already at the root.",false,true);
  }
}
function back() {
  if (!history.length || drag) return;
  ({nodes,curr}=history.pop());
  undo.disabled=!history.length;
  instrument.chime(curr);
  render("Undone. " + order[curr] + " selected.");
}
undo.addEventListener("click",back);
document.getElementById("save-drawing").addEventListener("click", () => {
  try {
    saveDrawing(nodes,order,colors);
    message.textContent = "Open Constellation.excalidraw in Excalidraw to keep drawing.";
  } catch {
    message.textContent = "Couldn’t prepare the drawing. Try another browser.";
  }
});
reset.addEventListener("click",() => {
  drag=null; history=[]; undo.disabled=true;
  nodes=copy(seed); curr=0;
  instrument.chime(curr);
  render("Sample reset. Add a branch to Vega.");
});
cta.addEventListener("click",e=>{
  const button=e.target.closest("button");
  if(button) action(button.dataset.act);
});
canvas.addEventListener("keydown",e=>{
  if (drag || e.isComposing) return;
  const key=e.key, mac=document.documentElement.dataset.platform==="mac", cmd=mac ? e.metaKey : e.ctrlKey;
  if (key==="Escape" && pending.length) { e.preventDefault(); finishPreview(); return; }
  if (pending.length && !Object.hasOwn(arrows,key) && key!=="Meta") finishPreview();
  if ((!mac && e.metaKey) || (mac && e.ctrlKey)) return;
  if (cmd && (e.shiftKey || e.altKey || (e.ctrlKey && e.metaKey))) return;
  // Option can produce a different character (ƒ, å or Ø) on a Mac.
  const optionKey = e.altKey && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : key.toLowerCase();
  if (Object.hasOwn(arrows,key) && !e.altKey) {
    e.preventDefault();
    if (cmd) { if (!e.repeat) { if (mac) preview(key); else action(key); } return; }
    const n=nodes[curr], [dx,dy]=arrows[key], scale=e.shiftKey?5:1;
    const x=n.x+dx*scale,y=n.y+dy*scale;
    if (free(x,y,curr)) {
      if (!e.repeat) store();
      n.x=x;n.y=y;render(order[curr]+" moved.",false,true);
    }
  } else if (cmd && key.toLowerCase()==="z") { e.preventDefault(); back(); }
  else if (e.altKey && !cmd && (e.shiftKey ? optionKey==="o" : ["f","a"].includes(optionKey))) {
    e.preventDefault(); if (!e.repeat) action(e.shiftKey?"layout":"parent", optionKey==="f");
  } else if (!cmd && !e.altKey && [" ","Enter"].includes(key)) {
    e.preventDefault(); select((curr+1)%nodes.length);
  }
});
canvas.addEventListener("keyup",e=>{ if (e.key==="Meta" && !e.metaKey) finishPreview(true); });
canvas.addEventListener("blur",()=>finishPreview());
window.addEventListener("blur",()=>finishPreview());
document.addEventListener("visibilitychange",()=>{ if (document.hidden) finishPreview(); });
window.addEventListener("hashchange",()=>finishPreview());
function local(e) {return new DOMPoint(e.clientX,e.clientY).matrixTransform(canvas.getScreenCTM().inverse());}
canvas.addEventListener("pointerdown",e=>{
  const target=e.target.closest(".note");
  if (e.button!==0 || drag) return;
  finishPreview();
  canvas.focus({preventScroll:true});
  if (!target) return;
  const i=Number(target.dataset.index);
  select(i,false);
  const start=local(e);
  drag={id:e.pointerId,dx:start.x-nodes[i].x,dy:start.y-nodes[i].y,moved:false};
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove",e=>{
  if (!drag || drag.id!==e.pointerId) return;
  const p=local(e),x=p.x-drag.dx,y=p.y-drag.dy;
  if (x<view[0]+76 || x>view[0]+view[2]-76 || y<view[1]+41 || y>view[1]+view[3]-41 || !free(x,y,curr)) return;
  if (!drag.moved) {if (Math.hypot(x-nodes[curr].x,y-nodes[curr].y)<3) return;store();drag.moved=true;}
  nodes[curr].x=x;nodes[curr].y=y;shown=copy(nodes);draw();
});
canvas.addEventListener("lostpointercapture",e=>{
  if (drag?.id!==e.pointerId) return;
  if (drag.moved) render(order[curr]+" moved. Try Organize.");
  drag=null;
});
window.addEventListener("keyboard-change",()=>{ finishPreview(); controls(); });
controls();
instrument.display(order[curr],curr,nodes.length);
draw();
measureBoard();
