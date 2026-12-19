import { Marked } from "./vendor/marked.js";
import { articles } from "./handbook.js";
import { bindings, branchArrows } from "./bindings.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const book = $("#handbook");
const finder = $("#finder");
const input = $("#find");
const results = $("#hits");
const platform = () => document.documentElement.dataset.platform;
const groups = [
  ["Getting started", ["overview", "install", "first-workspace"]],
  ["Workspace", ["explorer", "recovery", "pdf", "export", "appearance"]],
  ["Canvas", ["keyboard", "shortcuts", "fit", "organize"]],
  ["Reference", ["privacy", "updates", "development", "releases"]]
];
const pages = groups.flatMap(([group, slugs]) => slugs.map(slug => ({
  group, slug, title: slug === "shortcuts" ? "Shortcut map" : articles[slug].match(/^# (.+)$/m)[1]
})));
const icon = name => `<svg class="ic" aria-hidden="true"><use href="#${name}"/></svg>`;
const slugify = title => title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
const sectionID = (page, title) => {
  const id = slugify(title) || "section";
  // Preserve old shared links after renaming the heading.
  return page === "keyboard" && id === "customize-shortcuts" ? "customize-every-key" : id;
};
const keyNames = {Ctrl:"⌘",Command:"⌘",Control:"⌃",Alt:"⌥",Option:"⌥",Shift:"⇧",Enter:"↩",Return:"↩",Backspace:"⌫",Delete:"⌦","Forward Delete":"⌦"};
const glyph = k => k === "Backtick" ? "`" : platform() === "mac" ? keyNames[k] || k : k;
const bothPlatforms = `<div class="seg platforms" role="group" aria-label="Keyboard platform"><button data-os="win">Windows</button><button data-os="mac">Mac</button></div>`;
const searchPrompt = `<button class="book-search">${icon("search")} Search <kbd>Ctrl K</kbd></button>`;

function showKeys() {
  $$("[data-os]",book).forEach(el => el.setAttribute("aria-pressed",String(platform() === el.dataset.os)));
  $$("[data-key]",book).forEach(el => { el.textContent = glyph(el.dataset.key); });
  $$("[data-branch-arrows]",book).forEach(el => {
    el.innerHTML = branchArrows.map(row => formatChord(row[platform()])).join(" / ");
  });
  const prompt = $(".book-search kbd",book);
  if (prompt) prompt.textContent = platform() === "mac" ? "⌘ K" : "Ctrl K";
}

// Only the static Markdown imported from handbook.js is parsed here.
// Never use a hash, query, or input string as HTML or Markdown.
const markdown = new Marked({gfm:true});
function articleHTML(slug) {
  const body = document.createElement("div");
  body.innerHTML = markdown.parse(articles[slug]);
  $$("table",body).forEach(table => {
    const frame = document.createElement("div");
    frame.className = "table-wrap";
    table.replaceWith(frame);
    frame.append(table);
  });
  $$(":not(pre) > code",body).forEach(code => {
    const keys = code.textContent.split(" + ");
    const special = /^(Ctrl|Command|Alt|Option|Shift|Esc|Enter|Return|Backspace|Delete|Tab|Home|End|Space|Menu|Page Up|Page Down|F\d{1,2}|[←↑↓→])$/;
    if (!keys.every(k => special.test(k) || (keys.length > 1 && k.length === 1))) return;
    const chord = document.createElement("span");
    chord.className = "chord";
    keys.forEach(name => {
      const key = document.createElement("kbd");
      key.dataset.key = name;
      key.textContent = name;
      chord.append(key);
    });
    code.replaceWith(chord);
  });
  return body.innerHTML;
}
function sectionLinks(slug) {
  const ids = new Set();
  let list = "";
  $$("article h2, article h3", book).forEach(heading => {
    const name = heading.textContent;
    let id = sectionID(slug, name);
    if (heading.id) id = heading.id;
    let suffix = 1, candidate = id;
    while (ids.has(candidate)) candidate = id + "-" + suffix++;
    ids.add(candidate);
    heading.id = candidate;
    const href = "#/docs/" + slug + "/" + heading.id;
    const a = document.createElement("a");
    a.href = href;
    a.textContent = name;
    list += a.outerHTML;
    a.className = "anchor";
    a.textContent = "#";
    a.setAttribute("aria-label","Link to " + name);
    heading.append(a);
  });
  $("#contents").innerHTML = '<summary>On this page</summary><nav aria-label="On this page">' + list + '</nav>';
}
function chapters(active) {
  return groups.map(([group]) => `<div><p class="eyebrow">${group}</p>${pages.filter(p => p.group === group).map(p =>
    `<a href="#/docs/${p.slug}"${p.slug === active ? ' aria-current="page"' : ""}>${p.title}</a>`
  ).join("")}</div>`).join("");
}
function index() {
  return `<div class="frame docs-index">
    <div class="book-heading">
      <div><div class="eyebrow section-index"><i>v0.8.1</i> Documentation</div>
        <h1>The <em>handbook.</em></h1>
        <p>Set up your workspace, learn the keys or recover a drawing.</p>
        ${searchPrompt}
      </div>
      <img class="book-cover" src="./assets/studio/manual.webp" alt="" width="900" height="960">
    </div>
    <nav class="index-list" aria-label="Handbook chapters">${chapters(null)}</nav>
  </div>`;
}
function articleLayout(page) {
  const number = pages.indexOf(page);
  const prev = pages[number-1], next = pages[number+1];
  return `<div class="frame reader">
    <nav class="shelf" aria-label="Handbook chapters">
      <a class="return" href="#/docs">${icon("arrow")} Handbook</a>
      ${chapters(page.slug)}
    </nav>
    <div class="leaf">
      <div class="leaf-top">
        <a class="return" href="#/docs">${icon("arrow")} Docs</a>
        ${searchPrompt}${bothPlatforms}
      </div>
      <div class="eyebrow section-index"><i>${String(number+1).padStart(2,"0")}</i> ${page.group}</div>
      <details id="contents"></details>
      <article>${page.slug === "shortcuts" ? keyPage() : articleHTML(page.slug)}</article>
      <nav class="more" aria-label="Previous and next article">
        <a href="#/docs/${prev?.slug || ""}">${icon("arrow")} ${prev?.title || "Handbook"}</a>
        <a href="#/docs/${next?.slug || ""}">${next?.title || "Handbook"} ${icon("arrow")}</a>
      </nav>
    </div>
  </div>`;
}
export function showGuide(slug, anchor, query) {
  const page = pages.find(p=>p.slug===slug);
  if (!page) {
    book.innerHTML = slug
      ? '<div class="frame section docs-index"><h1>Page not found.</h1><p><a href="#/docs">Back to the handbook</a></p></div>'
      : index();
  } else {
    book.innerHTML = articleLayout(page);
    sectionLinks(slug);
    if (slug === "shortcuts") setupKeyboard(query);
  }
  showKeys();
  if (anchor) {
    const destination = $$("article [id]",book).find(el=>el.id===anchor);
    if (destination) return destination;
  }
  if (query && slug === "shortcuts") return $("#all-bindings",book);
  return null;
}
book.addEventListener("click",e=>{
  if(e.target.closest(".book-search")) $(".search-open").click();
});
window.addEventListener("keyboard-change",()=>{
  showKeys();
  if (!book.hidden && $("#key-search")) updateKeyboard();
  if (finder.open) showResults();
});

// Shortcut map: a modifier layer and an independent, searchable reference.
const rows = [
  ["Esc","Backtick","1","2","3","4","5","6","7","8","9","0","-","=","Backspace"],
  ["Tab",..."QWERTYUIOP","[","]"],
  [..."ASDFGHJKL","'","Enter"],
  [..."ZXCVBNM",",",".","/","↑"],
  ["F2","F8","Page Up","Page Down","Delete","←","↓","→"]
];
let mods, keyPick;
const variants = ["Ctrl","Control","Alt","Shift"];
// Ctrl represents the app's primary modifier, while Control is the extra Mac key.
const modFor = name => platform() === "mac" ? ({Ctrl:"Command",Control:"Control",Alt:"Option",Shift:"Shift"})[name] : name;
const mapKey = k => platform() === "mac" ? ({Backspace:"Delete",Delete:"Forward Delete",Enter:"Return"})[k] || k : k;
const macLabel = k => k === "Delete" ? "⌫" : glyph(k);
function keyPage() {
  return `<h1>Shortcut map</h1>
    <p>Default bindings for the desktop extension. Choose Windows or Mac above to change the key labels throughout the handbook.</p>
    <h2 id="layer-map">The layer map</h2>
    <p>Toggle modifiers, then select a highlighted key to see what it does.</p>
    <div class="console">
      <div class="mod-row" role="group" aria-label="Modifiers">
        ${variants.map(k=>`<button data-mod="${k}" aria-pressed="false">${k}</button>`).join("")}
        <button class="clear-layer">Clear</button>
      </div>
      <div class="key-scroll" role="group" aria-label="Interactive keyboard">
        <div class="key-table">
          ${rows.map(row=>`<div>${row.map(k => `<button data-cap="${k}" type="button"></button>`).join("")}</div>`).join("")}
        </div>
      </div>
      <div id="key-result" role="status"></div>
    </div>
    <h2 id="all-bindings">All bindings</h2>
    <div class="key-filter">
      <input id="key-search" type="search" autocomplete="off" placeholder="Filter shortcuts" aria-label="Filter shortcuts">
      <select aria-label="Command group" id="key-group">
        <option value="">All commands</option><option value="Canvas">Canvas</option>
        <option value="Workspace">Workspace</option><option value="Native">Native Excalidraw</option>
        <option value="none">Unassigned</option>
      </select>
    </div>
    <div class="key-summary" role="status"></div>
    <div id="commands-list"></div>
    <h2 id="customize">Customize keys</h2>
    <p>In the extension, open <strong>Settings → Keyboard shortcuts</strong>. Choose a primary or alternate slot to record, type or clear its binding. Press <kbd>Esc</kbd> to cancel. Native-only commands stay with the browser or editor.</p>
    <p>On Mac, Chrome can use <strong>Command + Option + ←/→</strong> to switch browser tabs. To create a branch and select the arrow, use <strong>Command + Control + arrow</strong> instead. See the <a href="#/docs/keyboard/create-and-connect">shortcut guide</a>.</p>`;
}
function formatChord(keys) {
  if (!keys) return '<span class="chord">Unassigned</span>';
  return `<span class="chord">${keys.split(" + ").map(k => {
    const display=platform()==="mac" ? macLabel(k) : k;
    const value=display===k ? k : `<span aria-hidden="true">${display}</span><span class="sr">${k}</span>`;
    return `<kbd title="${k}">${value}</kbd>`;
  }).join("")}</span>`;
}
function chordSignature(text) {
  const mac=platform()==="mac";
  const arrow={up:"↑",right:"→",down:"↓",left:"←"};
  const parts=normalize(text)
    .replace(/\bcmd\b/g,"command")
    .replace(/\b(ctrl|control)\b/g,mac ? "control" : "ctrl")
    .replace(/\b(alt|opt|option)\b/g,mac ? "option" : "alt")
    .replace(/\b(?:arrow\s*(up|right|down|left)|(up|right|down|left)\s+arrow)\b/g,(_,a,b)=>arrow[a||b])
    .split(/\s+/);
  const modifiers=[];
  while (/^(ctrl|control|alt|shift|command|option)$/.test(parts[0])) {
    modifiers.push(parts.shift());
  }
  return modifiers.length && parts.length ? [...modifiers.sort(), ...parts].join(" ") : null;
}
function exactChord(query) {
  const chord=chordSignature(query);
  if (!chord) return null;
  const exact=bindings.filter(row=>row[platform()] && chordSignature(row[platform()])===chord);
  return exact.length ? exact : null;
}
function printBindings() {
  const filter = $("#key-search").value;
  const group = $("#key-group").value;
  const chord = exactChord(filter);
  const items = (chord || bindings).filter(r => (group==="none" ? !r[platform()] : r.sec.startsWith(group)) &&
    (chord || matches(r.action+" "+(r[platform()] || "unassigned")+" "+r.sec+" "+(r.sub||""), filter)));
  $(".key-summary").textContent = items.length + " of " + bindings.length + " commands";
  $("#commands-list").innerHTML = items.length ? items.map(r =>
    `<div><span>${r.action}${r.nat ? " <small>Native only</small>" : ""}</span>${formatChord(r[platform()])}</div>`
  ).join("") : "<p>No matches. Try a different key or group.</p>";
}
function updateKeyboard() {
  if (platform()!=="mac") mods.delete("Control");
  const active = variants.filter(k=>mods.has(k)).map(modFor);
  const layer = bindings.filter(record=>{
    const chord=record[platform()]?.split(" + ");
    return chord && chord.length===active.length+1 && active.every(m=>chord.includes(m));
  });
  $$(".mod-row [data-mod]").forEach(b=>{
    b.hidden=b.dataset.mod==="Control"&&platform()!=="mac";
    b.textContent=modFor(b.dataset.mod);
    b.setAttribute("aria-pressed",String(mods.has(b.dataset.mod)));
  });
  $$("[data-cap]",book).forEach(b=>{
    const name=mapKey(b.dataset.cap);
    const record=layer.find(r=>r[platform()].split(" + ").at(-1)===name);
    b.disabled=!record;
    b.title=record?.action || name;
    b.setAttribute("aria-label",record ? name + ": " + record.action : name);
    const compact = { Backspace:"Bksp", "Page Up":"PgUp", "Page Down":"PgDn", Enter:"↵" };
    b.textContent = compact[name] || (platform()==="mac" ? macLabel(name) : name);
    b.setAttribute("aria-pressed",String(b.dataset.cap===keyPick));
  });
  const picked=layer.filter(r=>r[platform()].split(" + ").at(-1)===mapKey(keyPick));
  $("#key-result").innerHTML = picked.length ? picked.map(r=>`<div>${formatChord(r[platform()])} ${r.action}</div>`).join("") :
    layer.length+" commands on this layer.";
  printBindings();
}
function setupKeyboard(query) {
  mods = new Set();
  keyPick = "";
  $("#key-search").value=query;
  $("#key-search").addEventListener("input",printBindings);
  $("#key-group").addEventListener("change",printBindings);
  $(".console").addEventListener("click",e=>{
    const b=e.target.closest("button");
    if (!b) return;
    const {mod,cap}=b.dataset;
    keyPick=cap||"";
    if (mod) mods.has(mod) ? mods.delete(mod) : mods.add(mod);
    else if (!cap) mods.clear();
    updateKeyboard();
  });
  updateKeyboard();
}

// The search list contains only known links. Never reflect a query in markup.
const searchDocs = [];
for (const page of pages) {
  searchDocs.push({title:page.title, group:page.group, href:"#/docs/"+page.slug, rank:0});
  const sections = articles[page.slug]?.split(/^## /m).slice(1) || [];
  for (const chapter of sections) {
    const [title,...text] = chapter.split("\n");
    searchDocs.push({title, group:page.title, body:text.join(" "), rank:1,
      href:"#/docs/"+page.slug+"/"+sectionID(page.slug,title)});
  }
}
function normalize(s) {
  return s.toLowerCase().replace(/[+⌘⌃⌥⇧]/g,c=>({"+":" ", "⌘":" command ","⌃":" control ","⌥":" option ","⇧":" shift "})[c]).trim();
}
function matches(text,query) {
  const haystack=normalize(text);
  const words=normalize(query).split(/\s+/);
  return words.every(w=>haystack.includes(w));
}
function showResults() {
  const query=input.value.trim().slice(0,120);
  const chord=exactChord(query);
  const ranked=chord ? [] : searchDocs.filter(d=>matches(d.title,query));
  if(query) {
    for(const b of chord || bindings) {
      const combo=b[platform()]||"Unassigned";
      if(chord || matches(b.action+" "+combo,query)) ranked.push({title:b.action, group:combo,
        href:"#/docs/shortcuts/all-bindings?q="+encodeURIComponent(b.action),rank:2});
    }
    for(const d of searchDocs)
      if(!chord && d.body && matches(d.body,query) && !ranked.includes(d)) ranked.push({...d,rank:3});
  }
  results.replaceChildren();
  for(const item of ranked.sort((a,b)=>a.rank-b.rank).slice(0,35)) {
    const a=document.createElement("a");
    a.href=item.href;
    const detail=document.createElement("small");
    detail.textContent=item.group;
    a.append(item.title,detail);
    results.append(a);
  }
  if(!results.childElementCount) results.textContent="No matches. Try “split” or “organize”.";
  results.scrollTop=0;
}
export function startSearch() {showResults();}
input.addEventListener("input",showResults);
finder.addEventListener("keydown",e=>{
  const links=$$("a",results);
  if(!links.length) return;
  if(e.key==="Enter" && e.target===input) {e.preventDefault();links[0].click();}
  if(!["ArrowDown","ArrowUp"].includes(e.key)) return;
  e.preventDefault();
  const index=links.indexOf(document.activeElement);
  const next=index<0 && e.key==="ArrowUp" ? links.length-1 : index+(e.key==="ArrowDown"?1:-1);
  (links[next]||input).focus();
});
