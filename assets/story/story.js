import { artwork } from "./illustrations.js";

const chapters = [
  {
    step: "Crop", title: "Off the <em>page.</em>",
    line: "Open a PDF beside your board. Draw a box around a figure and adjust the corners."
  },
  {
    step: "Drag", title: "Into <em>orbit.</em>",
    line: "Drag the selection onto your canvas. It lands as a PNG, right beside the original PDF."
  },
  {
    step: "Connect", title: "Join the <em>dots.</em>",
    line: "Draw arrows from the image to your notes. The original PDF stays untouched."
  }
];

const clamp = t => Math.max(0, Math.min(1, t));
function ease(t, a, b) {
  const v = clamp((t - a) / (b - a));
  return v * v * (3 - 2 * v);
}
const tilt = (x,y) => ` perspective(1250px) rotateY(${x.toFixed(2)}deg) rotateX(${y.toFixed(2)}deg)`;
const shift = (x, y) => `translate3d(${x.toFixed(3)}%,${y.toFixed(3)}%,0)`;
const roll = d => ` rotate(${d.toFixed(2)}deg)`;
const size = s => ` scale(${s.toFixed(4)})`;

export function mount(root) {
  if (!root || root.childElementCount) return;
  root.innerHTML = `
    <div class="sp-pin">
      <div class="sp-sky"></div>
      <div class="frame sp-layout">
        <div aria-hidden="true" class="sp-diorama">${artwork()}</div>
        <div class="sp-copy">
          <div class="eyebrow sp-kicker">
            <svg viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M6 1v19h19M1 6h19v19M11 15l4-4M11 11h4v4" stroke-linecap="round" stroke-linejoin="round"/>
            </svg> PDF clippings
          </div>
          <div class="sp-lines">${chapters.map(({title,line},i) => `
            <div id="sp-chapter-${i}" aria-hidden="${i!==0}">
              <h2>${title}</h2>
              <p>${line}</p>
            </div>`).join("")}
          </div>
          <div class="sp-steps" role="group" aria-label="Choose a scene">
            <div class="sp-progress" aria-hidden="true"><i></i></div>
            ${chapters.map(({step},i) => `
              <button type="button" aria-controls="sp-chapter-${i}">
                <svg viewBox="-13 -13 26 26" aria-hidden="true">
                  <circle r="5"/><path d="M0-12Q1-1 12 0Q1 1 0 12Q-1 1-12 0Q-1-1 0-12Z"/>
                </svg>
                <span>${step}</span>
              </button>`).join("")}
          </div>
          <a class="ink-link sp-link" href="#/s/screens/pdf">See it in the editor
            <svg class="ic" aria-hidden="true"><use href="#arrow"/></svg>
          </a>
        </div>
      </div>
    </div>
    <div class="sp-run" aria-hidden="true"></div>
  `;

  const part = name => root.querySelector(".sp-" + name);
  const pin = part("pin");
  const run = part("run");
  const steps = [...part("steps").querySelectorAll("button")];
  const sections = [...part("lines").children];
  const progress = part("progress").firstElementChild;
  const layers = Object.fromEntries(
    ["booklet","map","world","frame","orbits"].map(name => [name, part(name).style])
  );
  const crop = part("crop").style;
  const pointer = part("cursor").style;
  const flight = part("flight").style;
  const lines = [...part("trace").children];
  const nodes = [...part("nodes").querySelectorAll(":scope > g > g")];
  const stars = [...root.querySelectorAll(".sp-glint")];
  const model = part("diorama");
  const layout = part("layout");
  let shown = -1, manual = 0, active = false, enabled = false;
  let gesture = null, centered = false;
  let loadingLight = false, light;
  const hero = document.getElementById("observatory");
  const renderMode = document.getElementById("render-switch");
  function accelerated() {
    return enabled && hero?.dataset.renderer === "webgl" && renderMode?.hidden;
  }
  function prepareLight() {
    // Reuse the terminal's hardware decision; never add a second renderer
    // to software graphics, low-data, or motion-disabled sessions.
    if (active && !loadingLight && accelerated()) {
      loadingLight = true;
      import("./light.js").then(({lightSaturn}) => lightSaturn(part("world"))).then(draw => {
        light = draw;
        queue();
      }).catch(() => { /* The raytraced print is already present. */ });
    }
    queue();
  }
  let raf = 0, range = 0, top = 0, x = 0, y = 0, aimX = 0, aimY = 0;

  // A single reversible timeline. Neither the wheel nor touch scroll is trapped.
  // Ground, camera, foreground and ink have separate depth and timing curves.
  function render(t, entry) {
    const away = ease(t,.095,.385);
    const open = ease(t,.07,.456);
    const cross = ease(t,.528,.837);
    const land = ease(t,.56,.799);
    const lift = open - cross;
    const bank = Math.sin(t * Math.PI * 2);
    const plateAngle = -8.5 - 12*away - entry*6 + x*2.5;
    const mapAngle = 5 - 29*(1-land) + x*2;
    const dx = 2.1*x, dy = 1.75*y;
    const source = shift(dx - 59*away,dy + 6*entry + 15*away) +
      tilt(-7*x + 36*away - 12*entry, 6*y + 14*entry) + roll(plateAngle) + size(1-.26*away);
    const board = shift(dx - 12*(1-land),dy + 18*(1-land)) +
      tilt(-7*x - 35*(1-land), 6*y + 28*(1-land)) + roll(mapAngle) + size(1-.37*(1-land));
    stars.forEach((star,i) => {
      const depth = i%2 ? 1 : -.48;
      star.style.transform = shift(80*depth*(x*1.8 + bank*.9), 110*depth*(y + t*2 - entry*3 - 1));
    });

    layers.booklet.transform = source;
    layers.booklet.opacity = 1 - ease(t,.178,.372);
    layers.frame.transform = source;
    layers.frame.opacity = 1 - ease(t,.137,.224);
    const stretch = ease(entry,.04,.55);
    crop.transform = size(1-.24*stretch);
    pointer.transform = shift(-120*stretch + 85*open, -65*stretch + 36*open) + roll(-3+24*stretch-18*open);

    layers.orbits.opacity = lift;
    layers.orbits.transform = shift(1.2*x, 1.4*y + 8*bank) + roll(-9*bank);
    flight.strokeDashoffset = 1 - ease(t,.217,.487);
    const angle = (-8.5 - entry*6 + x*2.5)*(1-open) + mapAngle*cross;
    layers.world.transform =
      shift(dx*(1+lift) + bank*3,dy*(1+lift) + 6*entry - 4*lift) +
      tilt(-7*x - 12*entry,6*y + 14*entry) + roll(angle - 16 - 8*bank + 8*lift*x - 7*lift) +
      size(.544 + .427*lift - .169*cross + .025*lift*y);

    light?.(accelerated(),t,x,y,lift);
    layers.map.opacity = ease(t,.59,.753);
    layers.map.transform = board;
    lines.forEach((line,i) => {
      const s = ease(t,.745+i*.032,.851+i*.03);
      line.style.strokeDashoffset = (1-s).toFixed(3);
      const fill = ease(s,.44,1);
      nodes[i].style.opacity = fill;
      nodes[i].style.scale = (.82+.18*fill+.074*Math.sin(fill*Math.PI)).toFixed(3);
    });

    const index = t < .257 ? 0 : t < .681 ? 1 : 2;
    progress.style.transform = "scaleX(" + clamp((t-.055)/.89).toFixed(4) + ")";
    if (index !== shown) {
      shown = index;
      sections.forEach((section,i) => {
        section.setAttribute("aria-hidden",String(i !== shown));
        steps[i].setAttribute("aria-pressed",String(i === shown));
      });
    }
  }

  function queue() {
    if (active && !raf) raf = requestAnimationFrame(update);
  }
  function update() {
    raf = 0;
    if (!active) return;
    const rect = root.getBoundingClientRect();
    if (!rect.height) return;
    const t = range ? clamp((top - rect.top)/range) : manual;
    const entry = range ? clamp((rect.top-top)/pin.clientHeight) : 0;
    centered = Math.abs(pin.getBoundingClientRect().top - top) < 2;
    model.classList.toggle("sp-grabbable", Boolean(range && centered));
    if (Math.abs(x-aimX) + Math.abs(y-aimY) > .003) {
      x += (aimX-x)*.15;
      y += (aimY-y)*.15;
      queue();
    }
    render(t,entry);
  }
  function measure() {
    const html = document.documentElement;
    const previous = enabled;
    enabled = html.dataset.motion === "on";
    top = parseFloat(getComputedStyle(html).scrollPaddingTop) || 0;
    // If enlarged text no longer fits, show a natural-height, manual spread.
    root.classList.toggle("sp-loose",layout.clientHeight > innerHeight - top + 1);
    range = enabled ? run.offsetHeight : 0;
    if (!enabled) { x = y = aimX = aimY = 0; }
    if (shown >= 0) manual = shown/2;
    if (enabled !== previous && active && centered && root.offsetHeight) {
      // Keep the selected scene in view when the extra scroll span collapses.
      const start = root.getBoundingClientRect().top + scrollY - top;
      window.scrollTo({top:start + range*manual,behavior:"instant"});
    }
    prepareLight();
  }
  function go(i) {
    manual = i/2;
    if (range) {
      const start = root.getBoundingClientRect().top + scrollY - top;
      window.scrollTo({top:start + range*[.03,.5,.978][i], behavior:"smooth"});
    } else render(manual,0);
  }
  steps.forEach((button,i) => {
    button.addEventListener("click", () => go(i));
    button.addEventListener("keydown", e => {
      const target = {ArrowLeft:(i+2)%3,ArrowRight:(i+1)%3,Home:0,End:2}[e.key];
      if (!Number.isInteger(target)) return;
      e.preventDefault();
      steps[target].focus({preventScroll:true});
      go(target);
    });
  });

  // Horizontal scrubbing is active only inside the pinned scene. A vertical
  // swipe or pinch zoom always belongs to the browser, including on phones.
  model.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button || !range || !model.classList.contains("sp-grabbable")) return;
    gesture = {
      id:e.pointerId, x:e.clientX, y:e.clientY, span:model.clientWidth*.75,
      start:scrollY, base:root.getBoundingClientRect().top + scrollY - top, held:false
    };
  });
  model.addEventListener("pointermove", e => {
    if (!gesture || gesture.id !== e.pointerId || !range) return;
    const dx = e.clientX - gesture.x;
    if (!gesture.held) {
      const dy = e.clientY - gesture.y;
      if (Math.max(Math.abs(dx),Math.abs(dy)) < 8) return;
      if (Math.abs(dx) < Math.abs(dy)*1.5 || !e.buttons) { gesture = null; return; }
      model.setPointerCapture(e.pointerId);
      gesture.held = true;
      model.classList.add("sp-holding");
    }
    const t = clamp((gesture.start - gesture.base)/range + dx/gesture.span);
    window.scrollTo({top:gesture.base + t*range,behavior:"instant"});
  });
  function release(e) {
    if (gesture && e.pointerId === gesture.id) {
      const snap = gesture.held && e.type === "pointerup" && range;
      const t = (scrollY - gesture.base)/range;
      model.classList.remove("sp-holding");
      gesture = null;
      if (snap && t >= -.01 && t <= 1.01) go(Math.round(clamp(t)*2));
    }
  }
  for (const event of ["pointerup","pointercancel","lostpointercapture"]) model.addEventListener(event,release);
  model.addEventListener("pointerleave", () => { if (!gesture?.held) gesture = null; });

  root.addEventListener("pointermove", e => {
    if (!active || !enabled || e.pointerType === "touch") return;
    aimX = 2*clamp(e.clientX/innerWidth) - 1;
    aimY = 2*clamp(e.clientY/innerHeight) - 1;
    queue();
  },{passive:true});
  root.addEventListener("pointerleave", () => { aimX = aimY = 0; queue(); });
  let visible = !("IntersectionObserver" in window);
  function visibility() {
    active = visible && !document.hidden;
    root.classList.toggle("sp-active",active);
    if (active) measure();
    else centered = false;
  }
  if (!visible) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio > 0;
      visibility();
    },{threshold:.0005}).observe(root);
  }
  if (hero) new MutationObserver(prepareLight).observe(hero,{attributeFilter:["data-renderer"]});
  new MutationObserver(measure).observe(document.documentElement,{attributes:true,attributeFilter:["data-motion"]});
  const observer = new ResizeObserver(measure);
  observer.observe(root);
  observer.observe(layout);
  window.addEventListener("scroll",queue,{passive:true});
  window.addEventListener("resize",measure,{passive:true});
  document.addEventListener("visibilitychange",visibility);
  render(0,0);
  visibility();
}
