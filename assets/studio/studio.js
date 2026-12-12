import {lake} from "./lake.js";

// A single settling loop drives the sky, the printing table, and the release
// cartridge. Neither the pointer nor scrolling continuously repaints the site.
export function studio(moving) {
  const $ = selector => document.querySelector(selector);
  const skySwitch = $("#sky-switch");
  const html = document.documentElement;
  const landing = $("#landing");
  const opening = $(".opening");
  const gallery = $("#screens");
  const install = $("#install");
  const progress = $(".track b");
  const near = $(".sky-near");
  const far = $(".sky-wide");
  const orbit = $(".ephemeris");
  const horizon = $(".horizon");
  const copy = $(".copy");
  const desk = $(".light-table");
  const runway = $(".runway");
  const path = $(".flightpath path");
  const length = path.getTotalLength();
  const glider = $(".glider");
  const reflection = lake($(".reservoir canvas"), [$(".peaks"),$(".ridge")], update);
  const cartridge = $(".pack");
  const kit = $(".kit");
  const ink = $(".imprint");
  let frame = 0;
  let x = 0, y = 0, u = 0, v = 0;
  let dragging = false;
  let visible = true;
  const clamp = n => Math.min(1, Math.max(n, 0));
  const smooth = n => { n = clamp(n); return n * n * (3 - n * 2); };
  const px = n => n.toFixed(2) + "px";
  const translate = (x,y) => "translate3d(" + px(x) + "," + px(y) + ",0)";

  skySwitch.addEventListener("click", () => {
    const night = html.dataset.sky !== "night";
    html.dataset.sky = night ? "night" : "day";
    skySwitch.title = night ? "Switch to daylight" : "Switch to night";
    skySwitch.setAttribute("aria-pressed", String(night));
  });

  const mobile = matchMedia("(max-width:790px)");
  function paint() {
    frame = 0;
    const show = !landing.hidden && !document.hidden;
    const animate = show && moving();
    const height = window.innerHeight;
    const top = opening.getBoundingClientRect();
    const table = gallery.getBoundingClientRect();
    const flight = runway.getBoundingClientRect();
    const end = kit.getBoundingClientRect();
    const inView = r => r.bottom > -1 && r.top < height + 1;
    const atStart = show && inView(top);
    const atGallery = show && inView(table);
    const atRunway = show && inView(flight);
    const atEnd = show && inView(end);
    const scroll = clamp(scrollY / Math.max(1, html.scrollHeight - height));
    visible = atStart || atGallery || atEnd;
    if (show) reflection(height, animate);
    const settle = !dragging && animate ? .15 : 1;
    x += (u - x) * settle;
    y += (v - y) * settle;
    opening.classList.toggle("live", atStart && animate);
    progress.style.transform = "scaleX(" + scroll.toFixed(4) + ")";
    if (!animate) {
      for (const el of [near, far, orbit, copy, cartridge, desk, ink, glider])
        el.style.removeProperty("transform");
      path.style.removeProperty("stroke-dashoffset");
      horizon.style.removeProperty("opacity");
      cartridge.style.removeProperty("--slide");
      return;
    }
    if (atStart) {
      const p = clamp(-top.top / top.height);
      // Far objects hang in the air. Near ones drift across the frame.
      far.style.transform = translate(-x * 17 + p * 36, -y * 11 + p * height * .22);
      near.style.transform = translate(x * 35 - p * 103, y * 24 - p * height * .13);
      // Keep the points of light stationary against the moving instruments.
      orbit.style.transform = translate(-x * 25, -y * 20) +
        " rotate(" + (x * 7 - y * 2).toFixed(2) + "deg)";
      copy.style.transform = translate(0, -smooth(p) * 55);
      horizon.style.opacity = (.86 + .14 * smooth(p * 2)).toFixed(3);
    }
    if (atGallery) {
      const p = (table.top + table.height * .5 - height / 2) / height;
      const arrive = smooth((p - .11) * 1.4);
      desk.style.transform = "perspective(1350px) " + translate(0, arrive * 80) +
        " rotateX(" + (19 * arrive).toFixed(2) + "deg) rotateZ(" + (-7 * arrive).toFixed(2) + "deg)";
      ink.style.transform = "translate(" + px(x * 4) + "," + px(y * 4) + ") rotate(" + (-2.8 - p * 4).toFixed(2) + "deg)";
    }
    if (atRunway && length) {
      const t = clamp((height - flight.top) / (height + flight.height));
      const span = (.28 + t * .68) * length;
      const pos = path.getPointAtLength(span);
      const tangent = path.getPointAtLength(span + 1);
      const angle = 7 + Math.atan2(tangent.y - pos.y, tangent.x - pos.x) * 38;
      glider.style.transform = translate((pos.x/1440 - .64) * flight.width,
        (.11 + pos.y / 156 * .89 - .50) * flight.height) +
        " perspective(700px) rotateZ(" + angle.toFixed(2) + "deg) rotateX(" +
        (Math.cos(2 * Math.PI * t) * 28).toFixed(2) + "deg)";
      path.style.strokeDashoffset = (-t * .048).toFixed(4);
    }
    if (atEnd) {
      const p = (end.top + end.height * .5 - height * .51) / height;
      const fly = smooth(p * 1.9);
      // On phones the instructions sit just below the dock. Let the wafer
      // slide out inside that space rather than flying across the first line.
      cartridge.style.transform = "perspective(1050px) " + translate(x * 5, y * 6 + fly * (mobile.matches ? 7 : 83)) +
        " rotateX(" + (28 * fly - y * 6).toFixed(2) + "deg) rotateY(" + (-18 * fly + x * 9).toFixed(2) +
        "deg) rotateZ(" + (16 * fly).toFixed(2) + "deg)";
      cartridge.style.setProperty("--slide", (1 - fly).toFixed(3));
    }
    if (visible && Math.abs(u-x) + Math.abs(v-y) > .004) update();
  }
  function update() { if (!frame) frame = requestAnimationFrame(paint); }
  function center() { u = v = 0; dragging = false; update(); }
  landing.addEventListener("pointermove", e => {
    if (e.pointerType === "touch" || !moving() || !visible) return;
    dragging = !!e.buttons;
    u = 2 * e.clientX / innerWidth - 1;
    v = 2 * e.clientY / innerHeight - 1;
    update();
  }, {passive:true});
  landing.addEventListener("pointerleave", center);
  document.addEventListener("visibilitychange", center);
  new MutationObserver(update).observe(html, {attributes:true, attributeFilter:["data-motion"]});
  if ("IntersectionObserver" in window) {
    const arrival = new IntersectionObserver(entries => {
      entries.forEach(e => e.target.classList.toggle("framed", e.isIntersecting));
    });
    [install, gallery].forEach(el => arrival.observe(el));
  }
  update();
  return {update};
}
