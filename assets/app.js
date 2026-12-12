const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const html = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const pageTitle = document.title;
const motion = $("#motion");
const stage = $(".stage");
const scene = $(".scene");
const menu = $(".menu-button");
const mast = $(".mast");
const landing = $("#landing");
const handbook = $("#handbook");
$$(".folio,.loose-keys").forEach(a => a.removeAttribute("tabindex"));
$$(".brand").forEach(a => a.href="#/");
let paused = false;
let platform = /mac|iphone|ipad/i.test(navigator.platform) ? "mac" : "win";
try {
  const prefs = JSON.parse(localStorage.getItem("revamped.site.v1"));
  if (["mac", "win"].includes(prefs?.platform)) platform = prefs.platform;
  paused = !!prefs?.paused;
} catch { }
function remember() {
  try { localStorage.setItem("revamped.site.v1", JSON.stringify({ platform, paused })); } catch { }
}

function moving() { return !paused && !reduced.matches; }
function updateMotion() {
  html.dataset.motion = moving() ? "on" : "off";
  motion.hidden = reduced.matches;
  $("span", motion).textContent = paused ? "Play motion" : "Pause motion";
  motion.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
  $("use", motion).setAttribute("href", paused ? "#play" : "#pause");
}
motion.addEventListener("click", () => { paused = !paused; remember(); updateMotion(); });
reduced.addEventListener("change", updateMotion);
updateMotion();
if (moving() && !location.hash) {
  $(".opening").classList.add("enter");
  setTimeout(() => $(".opening").classList.remove("enter"), 1250);
}

// The composition moves only when a pointer or the viewport moves. Idle
// animation uses CSS on isolated layers, suspended when the desk leaves view.
let pointerX = 0, pointerY = 0, x = 0, y = 0, frame = 0;
function drift() {
  frame = 0;
  if (!moving() || !stage.classList.contains("active")) return;
  x += (pointerX - x) * .125;
  y += (pointerY - y) * .125;
  scene.style.setProperty("--x", x.toFixed(4));
  scene.style.setProperty("--y", y.toFixed(4));
  if (Math.abs(pointerX - x) + Math.abs(pointerY - y) > .003) frame = requestAnimationFrame(drift);
}
function point(px, py) {
  pointerX = px;
  pointerY = py;
  if (!frame && moving()) frame = requestAnimationFrame(drift);
}
$(".hero").addEventListener("pointermove", e => {
  if (e.pointerType === "touch" || !moving()) return;
  point(2 * e.clientX / innerWidth - 1, 2 * e.clientY / innerHeight - 1);
});
$(".hero").addEventListener("pointerleave", () => point(0, 0));
if ("IntersectionObserver" in window) {
  const eye = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (target === stage) stage.classList.toggle("active", isIntersecting);
      else if (isIntersecting) {
        target.classList.add("framed");
        eye.unobserve(target);
      }
    }
  }, {threshold: .05});
  [stage, ...$$(".section")].forEach(el => eye.observe(el));
} else stage.classList.add("active");

const tracked = $$("#screens,#keys,#install");
const navLinks = $$("#nav a");
function markLocation(hash) {
  for (const link of navLinks) {
    if (link.hash === hash && !link.hasAttribute("aria-current")) link.setAttribute("aria-current","location");
    else if (link.hash !== hash && link.hasAttribute("aria-current")) link.removeAttribute("aria-current");
  }
}
function pin() {
  // Highlight what is being read without rewriting browser history.
  if (!landing.hidden) {
    const line = innerHeight * .4;
    const section = tracked.find(el => {
      const bounds = el.getBoundingClientRect();
      return bounds.top <= line && bounds.bottom > line;
    });
    markLocation(section ? "#/s/" + section.id : "");
  }
  mast.classList.toggle("pinned", scrollY > 8);
  if (moving() && !landing.hidden && scrollY <= innerHeight * 1.4) {
    scene.style.setProperty("--lift", Math.min(1, scrollY / innerHeight).toFixed(3));
  }
}
window.addEventListener("scroll", pin, {passive: true});
window.addEventListener("resize", pin, {passive: true});
pin();
function toggleMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  mast.classList.toggle("menu-open", open);
  if (open) $("#nav a").focus({preventScroll:true});
}
menu.addEventListener("click", () => toggleMenu(!mast.classList.contains("menu-open")));
document.addEventListener("click", event => {
  if (!menu.contains(event.target)) toggleMenu(false);
});
document.addEventListener("focusin", event => { if (!mast.contains(event.target)) toggleMenu(false); });
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && mast.classList.contains("menu-open")) {
    toggleMenu(false);
    menu.focus();
  }
});
$(".skip").addEventListener("click", e => {
  e.preventDefault();
  $("#main-content").focus();
  window.scrollTo(0, 0);
});

function setPlatform(os) {
  platform = os;
  html.dataset.platform = os;
  $(".modifier").src = "./assets/images/" + (os === "mac" ? "cmd" : "ctrl") + ".webp";
  $$("[data-os]").forEach(b => b.setAttribute("aria-pressed", String(os === b.dataset.os)));
  window.dispatchEvent(new Event("keyboard-change"));
}
document.addEventListener("click", e => {
  const item = e.target.closest("[data-os]");
  if (item) { setPlatform(item.dataset.os); remember(); }
});
setPlatform(platform);


// The gallery uses real captures. Animation clips are loaded only on request.
const exhibits = [
  {
    id:"files", name:"Local files", article:"explorer", link:"Files and tabs",
    detail:"Pick a folder and switch between boards in the sidebar. Autosave writes ordinary .excalidraw files back to that folder.",
    views:[["Light", "sky-light", "Night sky board with the Sky journal file explorer"],
           ["Dark", "sky-dark", "The same Night sky board in the dark editor"]]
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
    detail:"Fit a box around its label without changing the font size. Turn on live fitting to let the box grow while you type.",
    views:[["Settings","editor-settings","The setting to fit shapes while editing labels"]],
    clip:["keys", "Ctrl + Right adds a connected shape. Alt + Shift + E fits its label."]
  }
];
const topicList = $(".topics");
const shot = $("#shot");
const versions = $("#versions");
const lightbox = $("#lightbox");
const capture = $(".capture");
const zoom = $(".zoom");
let current = 0, view = 0, clipOn = false;
exhibits.forEach(({id, name, detail, article, link}, i) => {
  const section = document.createElement("div");
  section.className = "topic";
  section.innerHTML = '<h3><button type="button" aria-controls="about-' + id + '">' + name +
    '<span aria-hidden="true" class="plus"></span></button></h3><div id="about-' + id +
    '" class="description"><div><p>' + detail + '</p><a href="#/docs/' + article + '">' + link +
    '<svg class="ic" aria-hidden="true"><use href="#arrow"/></svg></a></div></div>';
  $("button", section).addEventListener("click", event => choose(i, true, event.detail === 0));
  topicList.append(section);
});
function drawShot(animate) {
  const exhibit = exhibits[current];
  const [label,file,alt] = exhibit.views[view];
  shot.src = "./assets/images/" + (clipOn ? exhibit.clip[0] + ".gif" : file + ".png");
  shot.alt = clipOn ? exhibit.clip[1] : alt;
  $("#gallery-status").textContent = exhibit.name + ". " + shot.alt;
  capture.setAttribute("aria-label", clipOn ? "Stop clip" : "Enlarge screenshot: " + exhibit.name + ", " + label);
  capture.classList.toggle("showing-clip", clipOn);
  $("use", capture).setAttribute("href", clipOn ? "#pause" : "#wide");
  $$("button", versions).forEach((button, i) => {
    if (button.dataset.movie) button.textContent = clipOn ? "Stop" : "Play clip";
    button.setAttribute("aria-pressed", String(clipOn ? !!button.dataset.movie : view === i));
  });
  if (animate && moving()) {
    shot.getAnimations().forEach(a => a.cancel());
    shot.animate([{opacity:.45,transform:"perspective(1000px) rotateX(-4deg) translateY(8px)"}, {opacity:1,transform:"none"}],
      {duration:400,easing:"cubic-bezier(.2,.77,.17,1)"});
  }
}
function displayVersions() {
  const exhibit = exhibits[current];
  versions.replaceChildren();
  if (exhibit.views.length > 1 || (moving() && exhibit.clip)) {
    exhibit.views.forEach(([name], i) => {
      const b = document.createElement("button");
      b.textContent = name;
      b.addEventListener("click", () => { clipOn = false; view = i; drawShot(true); });
      versions.append(b);
    });
  }
  if (moving() && exhibit.clip) {
    const b = document.createElement("button");
    b.dataset.movie = "true";
    b.addEventListener("click", () => { clipOn = !clipOn; drawShot(true); });
    versions.append(b);
  }
}
function stopClip() { if (clipOn) { clipOn = false; drawShot(false); } }
function choose(i, manual = false, viaKeyboard = false) {
  current = (i + exhibits.length) % exhibits.length;
  const exhibit = exhibits[current];
  view = exhibit.views[0][0] === "Before" ? 1 : 0;
  clipOn = false;
  $$(".topic").forEach((row,j) => {
    row.classList.toggle("open",current === j);
    $("button",row).setAttribute("aria-expanded",String(current === j));
    $(".description",row).inert = current !== j;
  });
  $("#counter").textContent = "0" + (current+1) + " / 0" + exhibits.length;
  displayVersions();
  drawShot(manual);
  if (manual) {
    history.replaceState(null, "", "#/s/screens/" + exhibit.id);
    if (!viaKeyboard && matchMedia("(max-width:940px)").matches && capture.getBoundingClientRect().top < 0)
      $(".viewer").scrollIntoView({block:"start",behavior:moving() ? "smooth" : "instant"});
  }
}
choose(0);
$("#previous").addEventListener("click", () => choose(current - 1, true));
$("#next").addEventListener("click", () => choose(current + 1, true));
topicList.addEventListener("keydown", e => {
  if (!e.target.matches("button")) return;
  const at = $$(".topic button").indexOf(e.target);
  const index = {ArrowRight:at+1,ArrowLeft:at-1,ArrowDown:at+1,ArrowUp:at-1,Home:0,End:exhibits.length-1}[e.key];
  if (!Number.isInteger(index)) return;
  e.preventDefault();
  choose(index, true, true);
  const button = $$(".topic button")[current];
  button.focus();
  button.scrollIntoView({block:"nearest"});
});
motion.addEventListener("click", () => { stopClip(); displayVersions(); drawShot(false); });
reduced.addEventListener("change", () => { stopClip(); displayVersions(); drawShot(false); });
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) stopClip(); }).observe(capture);
}
capture.addEventListener("click", () => {
  if (clipOn) return stopClip();
  $("span",lightbox).textContent = exhibits[current].name + " / " + exhibits[current].views[view][0];
  $("#original").href = shot.src;
  $("img",zoom).src = shot.src;
  $("img",zoom).alt = shot.alt;
  zoom.setAttribute("aria-pressed", "false");
  lightbox.showModal();
});
zoom.addEventListener("click", e => {
  const enlarge = zoom.getAttribute("aria-pressed") !== "true";
  const bounds = zoom.getBoundingClientRect();
  const px = e.detail ? (e.clientX - bounds.x) / bounds.width : .5;
  const py = e.detail ? (e.clientY - bounds.y) / bounds.height : .5;
  zoom.setAttribute("aria-pressed",String(enlarge));
  if (enlarge) zoom.scrollTo(zoom.scrollWidth*px - zoom.clientWidth/2,zoom.scrollHeight*py - zoom.clientHeight/2);
});
$$("dialog").forEach(dialog => {
  $(".dot-button",dialog).addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
});
$(".copy-url").addEventListener("click", async () => {
  const label = $("#copied");
  try {
    await navigator.clipboard.writeText("chrome://extensions");
    label.textContent = "Address copied.";
  } catch {
    const range = document.createRange();
    range.selectNodeContents($(".copy-url"));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    label.textContent = "Copy the selected address into Chrome’s address bar.";
  }
});


// Preserve the public #/docs/article/section and #/s/section URLs. Only
// authored section names are used for lookup. Keep the handbook off the initial path.
import "./playground.js";
let guide;
const loadGuide = () => guide ??= import("./guide.js");
const finder = $("#finder");
finder.addEventListener("keydown", e => {
  // A search input normally consumes Escape to clear itself.
  if (e.key === "Escape") {
    e.preventDefault();
    finder.close();
  }
});
async function openSearch() {
  if (finder.open) { finder.close(); return; }
  toggleMenu(false);
  if (lightbox.open) lightbox.close();
  $("#find").value = "";
  $("#hits").textContent = "Loading handbook…";
  finder.showModal();
  $("#find").focus();
  try { (await loadGuide()).startSearch(); }
  catch { $("#hits").textContent = "The handbook couldn’t load. Reload the page to try again."; }
}
$(".search-open").addEventListener("click", openSearch);
document.addEventListener("keydown", e => {
  if (e.ctrlKey !== e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (!e.repeat) openSearch();
  }
});
let request = 0;
async function route(initial = false) {
  const ticket = ++request;
  const [path, params] = location.hash.slice(1).split("?");
  const [type, page, anchor] = path.split("/").filter(Boolean);
  const docs = type === "docs";
  const switching = docs !== landing.hidden;
  toggleMenu(false);
  $$("dialog[open]").forEach(d => d.close());
  stopClip();
  const sections = { what:"what", features:"screens", files:"screens", screens:"screens", keys:"keys", install:"install" };
  const section = type === "s" && Object.hasOwn(sections,page) ? sections[page] : null;
  markLocation(docs ? "#/docs" : "#/s/" + section);
  let target;
  if (docs) {
    try {
      const book = await loadGuide();
      if (ticket !== request) return;
      landing.hidden = true;
      handbook.hidden = false;
      target = book.showGuide(page, anchor, new URLSearchParams(params).get("q") || "");
      document.title = $("h1",handbook).textContent + " · Excalidraw Revamped";
    } catch {
      if (ticket !== request) return;
      landing.hidden = true;
      handbook.hidden = false;
      handbook.innerHTML = '<div class="section frame"><h1>Handbook unavailable</h1><p><a href="https://github.com/K0g1/Excalidraw-Revamped/blob/main/docs/USER-GUIDE.md">Read the user guide on GitHub</a></p></div>';
      target = handbook;
    }
  } else {
    landing.hidden = false;
    handbook.hidden = true;
    document.title = pageTitle;
    if (section === "screens") {
      const selected = exhibits.findIndex(entry => entry.id === anchor);
      choose(Math.max(0,selected));
    }
    target = document.getElementById(section);
  }
  if (ticket !== request) return;
  const behavior = !initial && !switching && !docs && moving() ? "smooth" : "instant";
  if (!initial) {
    const destination = target || $("#main-content");
    if (!destination.hasAttribute("tabindex")) destination.tabIndex = -1;
    destination.focus({preventScroll:true});
  }
  if (target) target.scrollIntoView({block:"start",behavior});
  else window.scrollTo({top:0,behavior});
}
window.addEventListener("hashchange", () => route());
document.addEventListener("click",e=>{
  const a=e.target.closest('a[href^="#/"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
  if (a.hash === location.hash) { e.preventDefault(); route(); }
});
route(true);
