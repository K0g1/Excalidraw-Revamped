/** The view controls and camera choreography are shared by both renderers. */
const halfTurn = Math.PI;
const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n));
const html = document.documentElement;
const night = () => html.dataset.sky==="night";
const moving = () => html.dataset.motion==="on";

function probe() {
  const canvas = document.createElement("canvas");
  let context;
  try { context = canvas.getContext("webgl2",{alpha:true,antialias:true,powerPreference:"low-power"}); }
  catch { /* The poster and layers have no graphics-driver dependency. */ }
  if (!context) return null;
  // Don't run the lighting and shadow passes continuously on a CPU rasterizer.
  // The renderer string is used only for this local, transient capability test.
  const info = context.getExtension("WEBGL_debug_renderer_info");
  const software = !!info && /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i
    .test(context.getParameter(info.UNMASKED_RENDERER_WEBGL));
  return {canvas,context,software};
}

export function mount(root) {
  if (!root || root.dataset.observatory) return;
  root.dataset.observatory = "mounted";
  const poster = root.querySelector(".observatory-poster");
  const hero = root.closest("#what") || root.parentElement;
  const mode = document.getElementById("render-switch");
  const state = {t:0,turn:0,tilt:0,scroll:0,open:0,width:root.clientWidth};
  let gpu, checked=false, forced=false, limited=false;
  let view, ticket=0, loading=false, visible=true;
  let raf=0, previous=0, drag=null, mouseX=0, mouseY=0;
  let turn=0, tilt=0, unpacked=false, scroll=0;
  let consumed=false, scrollDirty=true;

  function updateControls() {
    const active = moving() && !!view;
    root.toggleAttribute("data-manipulate",active);
    root.toggleAttribute("data-unpacked",active && unpacked);
    if (active) {
      root.tabIndex=0;
      root.setAttribute("role","button");
      root.setAttribute("aria-pressed",String(unpacked));
      root.setAttribute("aria-label","Unpack the sketch terminal. Use arrow keys to turn it and Escape to reset.");
    } else {
      for (const key of ["tabindex","role","aria-pressed","aria-label"]) root.removeAttribute(key);
    }
    if (mode) {
      mode.hidden = !(moving() && gpu && limited);
      mode.disabled = loading;
      mode.setAttribute("aria-pressed",String(forced && !!gpu));
      mode.title = forced ? "Use smoother animated layers" : "Enable live 3D rendering";
    }
  }

  function show(next) {
    if (view && view!==next) { view.element.remove(); view.close(); }
    view=next;
    if (next) {
      next.element.setAttribute("aria-hidden","true");
      root.append(next.element);
      // Retain the poster until the first successful paint.
      delete root.dataset.renderer;
    } else delete root.dataset.renderer;
    updateControls();
    wake();
  }

  function retireGPU() {
    gpu=null;
    forced=false;
    ++ticket;
    loading=false;
    if (view?.type==="webgl") show(null);
    choose();
  }

  async function choose() {
    const request = ++ticket;
    const dark = night();
    const mac = html.dataset.platform==="mac";
    const url = new URL(dark?"poster-night.webp":"poster.webp",import.meta.url).href;
    if (poster.src!==url) poster.src=url;
    loading=false;
    if (!moving()) {
      forced=false;
      drag=null;
      root.removeAttribute("data-dragging");
      show(null);
      return;
    }
    if (!checked) {
      checked=true;
      gpu=probe();
      limited=!!(gpu?.software || navigator.connection?.saveData);
      gpu?.canvas.addEventListener("webglcontextlost",retireGPU,{once:true});
    }
    const live = gpu && (!limited || forced);
    if (view && (live ? view.type==="webgl" : view.type==="layers" && view.night===dark && view.mac===mac)) {
      updateControls();wake();return;
    }
    loading=true;
    updateControls();
    try {
      let next;
      if (live) {
        const {openLive} = await import("./live.js");
        if (request!==ticket) return;
        next = await openLive(gpu.canvas,gpu.context,{
          software:gpu.software,forced,mac,night:dark
        });
      } else {
        const {openLayers} = await import("./layers.js");
        if (request!==ticket) return;
        next=await openLayers(dark,mac);
      }
      if (request!==ticket) { next.close(); return; }
      loading=false;
      show(next);
    } catch {
      if (request!==ticket) return;
      loading=false;
      if (live) retireGPU();
      else show(null);
    }
  }

  function paint(now) {
    raf=0;
    if (!visible || document.hidden || !moving() || !view) { previous=0;return; }
    const delta = previous ? Math.min(.065,(now-previous)*.001) : .016;
    previous=now;
    if (scrollDirty) {
      scrollDirty=false;
      const box = hero.getBoundingClientRect();
      scroll = clamp(-box.top / Math.max(1,box.height*.88),0,1);
    }
    const ease=1-Math.exp(-delta*(drag?34:9));
    state.t+=delta;
    state.turn+=(turn+mouseX*.142-state.turn)*ease;
    state.tilt+=(tilt+mouseY*.097-state.tilt)*ease;
    state.open+=(Number(unpacked)-state.open)*(1-Math.exp(-delta*6.4));
    state.scroll+=(scroll-state.scroll)*(1-Math.exp(-delta*13));
    state.mac=html.dataset.platform==="mac";
    state.night=night();
    state.now=now;
    try {
      if (view.draw(state)===false) {
        if (view.type==="webgl") {
          limited=true;
          forced=false;
          choose();
        } else show(null);
        return;
      }
    } catch {
      if (view.type==="webgl") retireGPU();
      else show(null);
      return;
    }
    if (view && root.dataset.renderer!==view.type) root.dataset.renderer=view.type;
    const settling =
      Math.abs(turn+mouseX*.142-state.turn)> .0005 ||
      Math.abs(tilt+mouseY*.097-state.tilt)> .0005 ||
      Math.abs(Number(unpacked)-state.open)> .0005 ||
      Math.abs(scroll-state.scroll)> .0005;
    if (view && (view.type==="webgl" || settling)) wake();
    else previous=0;
  }
  function wake() {
    if (!raf && moving() && visible && !document.hidden && view) raf=requestAnimationFrame(paint);
  }
  function reset() {
    mouseX=mouseY=tilt=0;
    turn=Math.round(turn/(2*halfTurn))*2*halfTurn;
    unpacked=false;
    updateControls();wake();
  }
  function unpack() {
    const next=!unpacked;
    reset();
    unpacked=next;
    updateControls();
  }
  function settle() {
    // Keep the face the visitor chose in view, instead of stranding a
    // perfectly edge-on sliver after the pointer leaves the instrument.
    const face=Math.round(turn/halfTurn)*halfTurn;
    turn=face+clamp(turn-face,-.60,.60);
    tilt*=.47;
  }
  root.addEventListener("pointerdown",e=>{
    if (!moving() || !view || !e.isPrimary || e.button!==0) return;
    consumed=false;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,turn,tilt,velocity:0,last:e.timeStamp};
    mouseX=mouseY=0;
    wake();
    try { root.setPointerCapture(e.pointerId); }
    catch { drag=null;return; }
    root.setAttribute("data-dragging","");
  });
  root.addEventListener("pointermove",e=>{
    if (!drag || e.pointerId!==drag.id) return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if (!consumed && Math.hypot(dx,dy)<6) return;
    consumed=true;
    const k=1/Math.max(180,state.width);
    const next=drag.turn+dx*k*5.2;
    drag.velocity=(next-turn)/Math.max(8,e.timeStamp-drag.last);
    drag.last=e.timeStamp;
    turn=next;
    tilt=clamp(drag.tilt+dy*k*1.44,-.27,.27);
    wake();
  });
  function release(e) {
    if (!drag || e.pointerId!==drag.id) return;
    if (consumed && e.type==="pointerup" && e.timeStamp-drag.last<75) {
      turn+=clamp(drag.velocity*69,-.59,.59);
    }
    if (e.type!=="pointerup") consumed=true;
    settle();wake();
    drag=null;
    root.removeAttribute("data-dragging");
  }
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) root.addEventListener(type,release);
  root.addEventListener("click",e=>{
    if (view && moving() && (!e.detail || !consumed)) unpack();
    consumed=false;
  });
  root.addEventListener("keydown",e=>{
    if (!moving() || !view || e.ctrlKey || e.metaKey || e.altKey) return;
    switch(e.key) {
      case "Enter": case " ": if (!e.repeat) unpack();break;
      case "ArrowLeft":turn-=halfTurn/4;break;
      case "ArrowRight":turn+=halfTurn/4;break;
      case "ArrowUp":tilt=Math.max(-.27,tilt-.09);break;
      case "ArrowDown":tilt=Math.min(.27,tilt+.09);break;
      case "Escape": case "Home":reset();break;
      default:return;
    }
    wake();e.preventDefault();
  });
  hero.addEventListener("pointermove",e=>{
    if (drag || e.pointerType==="touch" || !moving() || !visible) return;
    mouseX = 2*e.clientX/innerWidth-1;
    mouseY = 2*e.clientY/innerHeight-1;
    wake();
  },{passive:true});
  hero.addEventListener("pointerleave",()=>{mouseX=mouseY=0;wake();});
  mode?.addEventListener("click",()=>{if (gpu && !loading) {forced=!forced;choose();}});

  window.addEventListener("scroll",()=>{scrollDirty=true;wake();},{passive:true});
  function resize() {
    state.width=root.clientWidth;
    scrollDirty=true;
    wake();
  }
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(root);
  else window.addEventListener("resize",resize);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      previous=0;
      if (visible) resize();
    }).observe(root);
  }
  document.addEventListener("visibilitychange",()=>{previous=0;wake();});
  new MutationObserver(choose).observe(html,{attributes:true,attributeFilter:["data-motion","data-sky","data-platform"]});
  choose();
}
