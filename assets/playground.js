// A small, bounded diagram model for trying a few controls. It does not read
// files or run the editor. Only keyboard events inside this board are handled.
const canvas = document.getElementById("canvas");
const cta = document.getElementById("commands");
const undo = document.getElementById("undo");
const reset = document.getElementById("reset");
const message = document.querySelector(".pad-message");
const order = ["Vega", "Altair", "Deneb", "Sirius", "Capella", "Polaris", "Spica", "Rigel", "Antares", "Castor", "Mira", "Pollux"];
const colors = ["#d9ccff", "#ffde9f", "#deef9d", "#c4e6fb", "#ffcdb8"];
const arrows = { ArrowRight:[1,0], ArrowLeft:[-1,0], ArrowDown:[0,1], ArrowUp:[0,-1] };
const seed = [
  { x:270, y:188, parent:-1 },
  { x:516, y:91, parent:0 },
  { x:105, y:306, parent:0 }
];
const copy = nodes => nodes.map(item => ({...item}));
const active = () => document.documentElement.dataset.motion === "on" && canvas.classList.contains("watching");
let nodes = copy(seed), curr = 0, history = [], shown = copy(seed), tick = 0;
let drag = null, view = [0,0,660,405];

function controls() {
  const mac = document.documentElement.dataset.platform === "mac";
  const cmd = mac ? "⌘" : "Ctrl", alt = mac ? "⌥" : "Alt";
  const actions = [
    ["ArrowRight","Add to the right",cmd,"→"],
    ["ArrowDown","Add below",cmd,"↓"],
    ["parent",curr===0 ? "Follow a branch" : "Follow back",alt,curr===0 ? "F" : "A"],
    ["layout","Organize map",alt,mac ? "⇧" : "Shift","O"]
  ];
  cta.innerHTML = actions.map(([id,name,...keys]) =>
    `<button data-act="${id}">${name}<span class="chord">${keys.map(key => `<kbd>${key}</kbd>`).join("")}</span></button>`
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
const marks = [[74,87,35],[133,131,19],[543,274,25],[506,312,39],[411,342,16],[340,52,18]];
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
  stroke:"#342d49", "stroke-width":4.4, "stroke-linejoin":"round"
}));
const connectors = element("g", canvas, {
  stroke:"#39334a", "stroke-linecap":"round", "stroke-linejoin":"round",
  fill:"none", "stroke-width":2.6
});
const ring = element("rect", canvas, {
  class:"ring", x:-71, y:-36, width:142, height:72, rx:18,
  stroke:"#613df0", "stroke-width":2.5, "stroke-dasharray":"6 6", fill:"none"
});
function note(i) {
  const group = element("g", canvas, {class:"note","data-index":i});
  const face = element("g",group,{transform:`rotate(${[1,-1.6,1.5,-1][i%4]})`});
  element("rect",face, {
    x:-64,y:-29,width:128,height:58,rx:14,fill:colors[i%colors.length],stroke:"#302b3e","stroke-width":2.6
  });
  element("path",face, {
    d:"M-62 -15Q-61 -30 -50 -28L41 -29Q64 -31 65 -12 M62 15Q60 29 46 27L-53 30Q-65 27-64 15",
    fill:"none",stroke:"#302b3e","stroke-width":1.3,opacity:.76
  });
  element("use",face, {
    href:"#star",x:-52,y:-10.5,width:21,height:21,fill:"#fffdf7",stroke:"#292434",
    "stroke-width":5,"stroke-linejoin":"round"
  });
  element("text",face,{x:10,y:8,"text-anchor":"middle",fill:"#221d32"}).textContent=order[i];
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
  update(el,"d",`M0 0 Q${length/2} -4 ${length} 0 l-12 -7m12 7 -12 6`);
}
function draw() {
  update(canvas,"viewBox",view.join(" "));
  while (cards.length<shown.length) cards.push(note(cards.length));
  while (cards.length>shown.length) cards.pop().remove();
  while (lines.length<shown.length-1) lines.push(element("path",connectors,{class:"wire"}));
  while (lines.length>shown.length-1) lines.pop().remove();
  if (ring.parentElement!==cards[curr].firstElementChild) cards[curr].firstElementChild.append(ring);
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
  follow.firstChild.nodeValue = curr === 0 ? "Follow a branch" : "Follow back";
  follow.querySelector("kbd:last-child").textContent = curr === 0 ? "F" : "A";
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
function free(x,y,index=-1) {
  return nodes.every((n,i)=>i===index || Math.abs(x-n.x)>=157 || Math.abs(y-n.y)>=86);
}
function add(key) {
  if (nodes.length === order.length) return render("That’s the last star in this sample. Undo or reset to start again.",false,true);
  const here = nodes[curr], [dx,dy] = arrows[key];
  let x = here.x + dx*203, y = here.y + dy*116;
  for (let offset=1; !free(x,y); offset++) {
    const sign = offset % 2 ? -1 : 1;
    x = here.x + dx*203 + dy*sign*Math.ceil(offset/2)*174;
    y = here.y + dy*116 + dx*sign*Math.ceil(offset/2)*98;
  }
  store();
  const previous = order[curr];
  nodes.push({x,y,parent:curr});
  curr = nodes.length-1;
  render(`Connected ${previous} to ${order[curr]}. Select another star or follow back.`, true);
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
    store(); nodes = arranged; render("Sample arranged in branches. Undo restores the previous layout.");
  } else render("Already arranged. Try dragging a star first.",false,true);
}
function select(i,track=true) {
  curr = i;
  render(order[curr] + " selected. Add a branch or use the arrow keys to move it.",false,true,track);
}
function action(type) {
  if (drag) return;
  const b = cta.querySelector(`[data-act="${type}"]`);
  if (b) {
    b.classList.add("pressed");
    setTimeout(()=>b.classList.remove("pressed"),170);
  }
  if (Object.hasOwn(arrows,type)) add(type);
  else if (type === "layout") organize();
  else if (type === "parent") {
    if (nodes[curr].parent<0) select(1);
    else select(nodes[curr].parent);
  }
}
function back() {
  if (!history.length || drag) return;
  ({nodes,curr}=history.pop());
  undo.disabled=!history.length;
  render("Undone. " + order[curr] + " selected.");
}
undo.addEventListener("click",back);
reset.addEventListener("click",() => {
  drag=null; history=[]; undo.disabled=true;
  nodes=copy(seed); curr=0;
  render("Sample reset. Add a branch to Vega.");
});
cta.addEventListener("click",e=>{
  const button=e.target.closest("button");
  if(button) action(button.dataset.act);
});
canvas.addEventListener("keydown",e=>{
  if (drag || e.isComposing) return;
  const key=e.key, cmd=e.ctrlKey || e.metaKey;
  if (cmd && (e.shiftKey || e.altKey || (e.ctrlKey && e.metaKey))) return;
  // Option can produce a different character (ƒ, å or Ø) on a Mac.
  const optionKey = e.altKey && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : key.toLowerCase();
  if (Object.hasOwn(arrows,key) && !e.altKey) {
    e.preventDefault();
    if (cmd) { if (!e.repeat) action(key); return; }
    const n=nodes[curr], [dx,dy]=arrows[key], scale=e.shiftKey?5:1;
    const x=n.x+dx*scale,y=n.y+dy*scale;
    if (free(x,y,curr)) {
      if (!e.repeat) store();
      n.x=x;n.y=y;render(order[curr]+" moved.",false,true);
    }
  } else if (cmd && key.toLowerCase()==="z") { e.preventDefault(); back(); }
  else if (e.altKey && !cmd && (e.shiftKey ? optionKey==="o" : optionKey===(curr===0?"f":"a"))) {
    e.preventDefault(); if (!e.repeat) action(e.shiftKey?"layout":"parent");
  } else if (!cmd && !e.altKey && [" ","Enter"].includes(key)) {
    e.preventDefault(); select((curr+1)%nodes.length);
  }
});
function local(e) {return new DOMPoint(e.clientX,e.clientY).matrixTransform(canvas.getScreenCTM().inverse());}
canvas.addEventListener("pointerdown",e=>{
  const target=e.target.closest(".note");
  if (!target || e.button!==0 || drag) return;
  const i=Number(target.dataset.index);
  canvas.focus({preventScroll:true});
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
  if (drag.moved) render(order[curr]+" moved. Try Organize map.");
  drag=null;
});
window.addEventListener("keyboard-change",controls);
controls();
draw();
measureBoard();
