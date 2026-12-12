import { mount as mountStory } from "./story/story.js";
import { studio } from "./studio/studio.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const html = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const pageTitle = document.title;
const motion = $("#motion");
const stage = $(".stage");

const menu = $(".menu-button");
const mast = $(".mast");
const landing = $("#landing");
const handbook = $("#handbook");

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
  // The tour shortens into a manual spread when paused. Keep readers below
  // it at the same place, including when the OS motion preference changes.
  const firstProof = $("#screens");
  const before = firstProof.getBoundingClientRect().top;
  const wasDownstream = !landing.hidden && before < innerHeight * .5;
  html.dataset.motion = moving() ? "on" : "off";
  if (wasDownstream) {
    const displacement = firstProof.getBoundingClientRect().top - before;
    if (Math.abs(displacement) > .5) window.scrollBy({top: Math.sign(displacement)*Math.round(Math.abs(displacement)), behavior:"instant"});
  }
  motion.hidden = reduced.matches;
  $("span", motion).textContent = paused ? "Play motion" : "Pause motion";
  motion.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
  motion.title = motion.getAttribute("aria-label");
  $("use", motion).setAttribute("href", paused ? "#play" : "#pause");
}
motion.addEventListener("click", () => { paused = !paused; remember(); updateMotion(); });
reduced.addEventListener("change", updateMotion);
updateMotion();
if (moving() && !location.hash) {
  $(".opening").classList.add("enter");
  setTimeout(() => $(".opening").classList.remove("enter"), 1250);
}

// Lay out the tour before targeting hash links farther down the page.
mountStory($("#story"));
const desk = studio(moving);
const tracked = $$("#story,#screens,#keys,#install");
const navLinks = $$("#nav a");
let previousView;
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
    const start = mast.offsetHeight;
    const placements = tracked.map(el => ({el, bounds:el.getBoundingClientRect()}));
    const section = placements.find(({bounds:r}) => r.top <= line && r.bottom > line)?.el;
    markLocation(section ? "#/s/" + section.id : "");
    const under = placements.find(({bounds:r}) => r.top <= start + 3 && r.bottom > start + 3)?.el;
    const tone = under?.id || (placements[2].bounds.top < start + 105 &&
      placements[2].bounds.bottom > 0 ? "keys" : "");
    if (mast.dataset.tone !== tone) mast.dataset.tone = tone;
    // Don't replace the pre-rotation bookmark with the browser's provisional
    // scroll position: some browsers emit scroll before resize.
    if (!previousView || previousView.width === innerWidth) {
      const entry = placements.find(({bounds:r}) => r.top <= start + 12 && r.bottom > start + 12);
      previousView = {
        width: innerWidth, height: innerHeight, el: entry?.el,
        fraction: entry ? (start - entry.bounds.top) / entry.bounds.height : 0
      };
    }
  } else {
    previousView = null;
    if (mast.dataset.tone) delete mast.dataset.tone;
  }
  mast.classList.toggle("pinned", scrollY > 8);
  desk.update();
}
function reframe() {
  const old = previousView;
  previousView = null;
  // Rotating a phone can collapse an entire sticky timeline. Restore the
  // current chapter, not the old pixel offset. Never fight a resizing URL bar.
  if (!landing.hidden && old?.el && Math.abs(innerWidth - old.width) > old.width * .07 &&
      (Math.abs(innerHeight - old.height) > old.height * .13 ||
      (old.width > old.height) !== (innerWidth > innerHeight))) {
    const r = old.el.getBoundingClientRect();
    window.scrollBy({top:r.top + old.fraction * r.height - mast.offsetHeight, behavior:"instant"});
  }
  pin();
}
window.addEventListener("scroll", pin, {passive: true});
window.addEventListener("resize", reframe, {passive: true});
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
const compare = $(".compare");
const slider = $("input", compare);
let current = 0, view = 0, clipOn = false, comparing = false;
function moveDivider() {
  const before = Number(slider.value);
  compare.style.setProperty("--before", before + "%");
  slider.setAttribute("aria-valuetext", before + "% before, " + (100 - before) + "% after");
}
slider.addEventListener("input", moveDivider);
exhibits.forEach(({id, name, detail, article, link}, i) => {
  const section = document.createElement("div");
  section.className = "topic";
  section.innerHTML = '<h3><button type="button" aria-controls="about-' + id + '">' +
    '<svg aria-hidden="true" class="ic"><use href="#exhibit-' + id + '"/></svg><span class="topic-name">' + name + '</span>' +
    '<span aria-hidden="true" class="plus"></span></button></h3><div id="about-' + id +
    '" class="description"><div><strong class="topic-title">' + name + '</strong><p>' + detail + '</p><a href="#/docs/' + article + '">' + link +
    '<svg class="ic" aria-hidden="true"><use href="#arrow"/></svg></a></div></div>';
  $("button", section).addEventListener("click", event => choose(i, true, event.detail === 0));
  topicList.append(section);
});
function drawShot(animate) {
  const exhibit = exhibits[current];
  const [label,file,alt] = exhibit.views[view];
  shot.src = "./assets/images/" + (clipOn ? exhibit.clip[0] + ".gif" : file + ".png");
  shot.alt = clipOn ? exhibit.clip[1] : alt;
  compare.hidden = !comparing;
  capture.inert = comparing;
  if (comparing) {
    const before = exhibit.views[0];
    $("img", compare).src = "./assets/images/" + before[1] + ".png";
    moveDivider();
  }
  $(".camera-version").textContent = "v" + (exhibit.version || "0.6.0");
  $("#counter").textContent = "0" + (current+1) + " / 0" + exhibits.length;
  $(".light-table").dataset.exhibit = exhibit.id;
  $("#gallery-status").textContent = exhibit.name + ". " + (comparing ? "Before and after. Move the slider to compare." : shot.alt);
  capture.setAttribute("aria-label", clipOn ? "Stop clip" : "Enlarge screenshot: " + exhibit.name + ", " + label);
  capture.classList.toggle("showing-clip", clipOn);
  $("use", capture).setAttribute("href", clipOn ? "#pause" : "#wide");
  $$("button", versions).forEach((button, i) => {
    if (button.dataset.movie) button.textContent = clipOn ? "Stop" : "Play clip";
    button.setAttribute("aria-pressed", String(clipOn ? !!button.dataset.movie : comparing ? !!button.dataset.split : view === i));
  });
  if (animate && moving() && !comparing) {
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
      b.addEventListener("click", () => { comparing = false; clipOn = false; view = i; drawShot(true); });
      versions.append(b);
    });
  }
  if (exhibit.views[0][0] === "Before") {
    const b = document.createElement("button");
    b.dataset.split = "true";
    b.textContent = "Compare";
    b.addEventListener("click", () => {
      if (!comparing) slider.value = 50;
      comparing = true;
      view = 1;
      drawShot(false);
      slider.focus({preventScroll:true});
    });
    versions.append(b);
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
  comparing = false;
  view = ["Before","Outline"].includes(exhibit.views[0][0]) ? 1 : 0;
  clipOn = false;
  $$(".topic").forEach((row,j) => {
    row.classList.toggle("open",current === j);
    $("button",row).setAttribute("aria-expanded",String(current === j));
    $(".description",row).inert = current !== j;
  });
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
  const sections = { story:"story", what:"what", features:"screens", files:"screens", screens:"screens", keys:"keys", install:"install" };
  const section = type === "s" && Object.hasOwn(sections,page) ? sections[page] : null;
  markLocation(docs ? "#/docs" : "#/s/" + section);
  let target;
  if (docs) {
    landing.hidden = true;
    pin();
    try {
      const book = await loadGuide();
      if (ticket !== request) return;
      handbook.hidden = false;
      target = book.showGuide(page, anchor, new URLSearchParams(params).get("q") || "");
      document.title = $("h1",handbook).textContent + " · Excalidraw Revamped";
    } catch {
      if (ticket !== request) return;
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
  pin();
}
window.addEventListener("hashchange", () => route());
document.addEventListener("click",e=>{
  const a=e.target.closest('a[href^="#/"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
  if (a.hash === location.hash) { e.preventDefault(); route(); }
});
route(true);

// A direct link to the manual or another chapter should not pay for Three.js.
function startInstrument() {
  import("./observatory/observatory.js")
    .then(module => module.mount($("#observatory")))
    .catch(() => { /* Static artwork and the tour remain available. */ });
}
if ("IntersectionObserver" in window) {
  const nearby = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting || landing.hidden) return;
    nearby.disconnect();
    startInstrument();
  }, { rootMargin: "140px" });
  nearby.observe(stage);
} else if (!location.hash.startsWith("#/docs")) startInstrument();
