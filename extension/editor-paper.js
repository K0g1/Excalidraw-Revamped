/* Display-only paper. Shared value validation in the shell and native editor.
 * No listeners or side effects until a local editor adapter opts in. */
(() => {
  "use strict";
  const defaults = Object.freeze({mode: "blank", spacing: 20, strength: 100, ink: null});
  const hex = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
  function normalize(value) {
    return {
      mode: ["graph", "dots"].includes(value?.mode) ? value.mode : defaults.mode,
      spacing: [16, 20, 28].includes(value?.spacing) ? value.spacing : defaults.spacing,
      strength: [65, 100, 150].includes(value?.strength) ? value.strength : defaults.strength,
      ink: hex(value?.ink) ? value.ink.toLowerCase() : null,
      ...(hex(value?.backdrop) ? {backdrop:value.backdrop.toLowerCase()} : {}),
    };
  }

  // Four nested lattices. One octave in either direction maps each mark
  // exactly onto a mark in the next grade; no grid ever slides or pops in.
  // The first grade contains ONLY the new half-step marks, never their parents.
  function geometry(z, x, y, dpr, spacing) {
    if (![z,x,y,dpr,spacing].every(Number.isFinite) ||
        z < .01 || z > 100 || dpr < .25 || dpr > 16 || spacing < 16 || spacing > 28) return null;
    const depth = Math.log2(z), octave = Math.floor(depth);
    const phase = depth - octave;
    const fade = phase * phase * (3 - 2 * phase);
    const scale = z * dpr;
    const unit = (spacing / 2 ** (octave + 1)) * scale;
    const period = 8 * unit;
    // Match Excalidraw's own physical-pixel snap of the camera, before
    // reducing modulo a full major square (including for negative scroll).
    const offset = scroll => (Math.round(scroll * scale) % period + period) % period;
    const ox = offset(x), oy = offset(y);
    if (![ox,oy,unit].every(Number.isFinite)) return null;
    return {unit, period, ox, oy, fade, dpr};
  }
  const grade = i => !(i & 7) ? 3 : !(i & 3) ? 2 : !(i & 1) ? 1 : 0;
  const levels = (t, a, b, c) => [a*t, a+(b-a)*t, b+(c-b)*t, c];

  const rgb = h => [1,3,5].map(i => parseInt(h.slice(i,i+2),16));
  const luma = ([r,g,b]) => .2126*r + .7152*g + .0722*b;
  // Read the browser-normalized background paint, not scene contents or
  // screenshot pixels. In current Excalidraw the dark transform is baked in.
  function inkColor(custom, background, dark) {
    const fallback = dark ? 25 : 255;
    let light = fallback;
    if (hex(background)) {
      light = luma(rgb(background));
    } else if (typeof background === "string" && /^rgba?\(/i.test(background)) {
      const values = background.match(/[\d.]+/g)?.map(Number);
      if (values?.length >= 3) light += (luma(values) - light) * (values[3] ?? 1);
    }
    const paperIsLight = light > 127;
    const ink = custom ? rgb(custom) : paperIsLight ? [60,88,121] : [178,198,222];
    // Keep the hue when possible, but don't lose e.g. white custom dots
    // when switching to a white board. The stored ink is never rewritten.
    const pole = paperIsLight ? 0 : 255;
    const delta = (light - luma(ink)) * (paperIsLight ? 1 : -1);
    const mix = delta >= 100 ? 0 : (100 - delta) / (Math.abs(light - pole) - delta);
    return "rgb(" + ink.map(c => Math.round(c + (pole - c)*mix)).join(",") + ")";
  }

  function graph(ctx, win, g, width, height, strength) {
    const {unit, period, ox, oy, fade, dpr} = g;
    const alpha = levels(fade,.077,.112,.189);
    const paths = alpha.map(() => new win.Path2D());
    const weight = Math.max(1, Math.round(.84 * dpr));
    // Only O(viewport width + height) segments, independent of board area.
    // Never use beginPath() here: restoring a context doesn't restore a path.
    for (let axis = 0; axis < 2; axis++) {
      const origin = (axis ? oy : ox) - period;
      const end = ((axis ? height : width) - origin + weight) / unit;
      for (let i = 0; i <= end; i++) {
        const level = grade(i);
        if (!alpha[level]) continue;
        // Snap the center first. Rounding a half-pixel edge instead would
        // make every odd-width line jump together at 100%, 200%, etc.
        const at = Math.round(origin + i * unit + 1e-7) - Math.floor(weight / 2);
        if (axis) paths[level].rect(0,at,width,weight);
        else paths[level].rect(at,0,weight,height);
      }
    }
    for (let i = 0; i < paths.length; i++) if (alpha[i]) {
      ctx.globalAlpha = strength * alpha[i];
      ctx.fill(paths[i]);
    }
  }

  function dots(ctx, win, g, width, height, strength, cache, fillRect) {
    const {period,ox,oy,dpr,fade} = g;
    // Only 8 x 8 marks, even on a 5K display. Cache the texture while
    // panning, and scale the tile to its exact fractional physical pitch.
    // Rounding the *repeated* pitch would accumulate drift across the pane.
    const key = [period,dpr,ctx.fillStyle,strength].join("/");
    if (cache.key !== key) {
      const size = Math.min(1024, Math.round(period));
      const tile = new win.OffscreenCanvas(size,size);
      const brush = tile.getContext("2d");
      const alpha = levels(fade,.36,.45,.60);
      const radii = levels(fade,1,1.11,1.30);
      const bias = (Math.round(dpr) % 2) / 2;
      const inset = Math.round(size / 16);
      const center = i => inset + size * (i / 8 + bias / period);
      brush.fillStyle = ctx.fillStyle;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const level = grade(x | y);
        if (!alpha[level]) continue;
        brush.globalAlpha = strength * alpha[level];
        brush.beginPath();
        brush.arc(center(x), center(y), radii[level] * dpr * size / period, 0, 2*Math.PI);
        brush.fill();
      }
      const pattern = ctx.createPattern(tile,"repeat");
      if (!pattern) throw Error("Canvas pattern unavailable.");
      Object.assign(cache, {key, pattern, scale: period / size, pad: inset * period / size});
    }
    cache.pattern.setTransform({a:cache.scale,d:cache.scale,e:ox-cache.pad,f:oy-cache.pad});
    ctx.fillStyle = cache.pattern;
    fillRect.call(ctx,0,0,width,height);
  }

  // The native static renderer makes an opaque full-canvas fill, then paints
  // the scene. CSS below it is hidden; an overlay would tint images and fills.
  // Interpose only on that one live context instance, only after a reset and
  // its first full background pass. Never touch a prototype, export surface,
  // interaction layer, document style, native fill or drawing object.
  const selector = ".excalidraw__canvas-wrapper > canvas.excalidraw__canvas.static";
  function attach(canvas, win, active, state, settings) {
    const ctx = canvas.getContext("2d");
    const names = ["setTransform", "fillRect", "clearRect"];
    if (!ctx || ctx.canvas !== canvas || !Object.isExtensible(ctx) ||
        names.some(name => Object.hasOwn(ctx,name) || typeof ctx[name] !== "function")) return null;
    const native = Object.fromEntries(names.map(name => [name, ctx[name]]));
    let armed = false, live = true, painted = false;
    const cache = {};
    function after(clear, x, y, w, h) {
      if (!armed || !live) return;
      armed = false;
      if (x !== 0 || y !== 0 || !active()) return;
      const a = state();
      if (a.gridModeEnabled || a.viewModeEnabled) return;
      const {width,height} = canvas;
      const t = ctx.getTransform();
      if (t.a !== t.d || t.b || t.c || t.e || t.f || width < 1 || height < 1 ||
          width > 65536 || height > 65536 || !Number.isFinite(w) || !Number.isFinite(h) ||
          Math.abs(w*t.a-width) > .01 || Math.abs(h*t.d-height) > .01 ||
          ctx.globalAlpha !== 1 || ctx.globalCompositeOperation !== "source-over") return;
      // A full clear followed by a full fill is the alpha-color path.
      // A transparent background receives only the clear. Never re-arm
      // after a partial paint: later native fills belong to scene content.
      const blank = a.viewBackgroundColor === "transparent" || typeof a.viewBackgroundColor !== "string";
      if (clear !== blank) { armed = clear; return; }
      const pref = settings();
      const g = geometry(a.zoom?.value, a.scrollX, a.scrollY, t.a, pref.spacing);
      if (!g || (pref.mode === "blank" && !pref.backdrop)) return;
      ctx.save();
      try {
        ctx.resetTransform();
        const background = pref.backdrop || (clear ? null : ctx.fillStyle);
        if (pref.backdrop) {
          ctx.fillStyle = pref.backdrop;
          native.fillRect.call(ctx,0,0,width,height);
        }
        ctx.fillStyle = inkColor(pref.ink,background,a.theme === "dark");
        const strength = pref.strength / 100;
        if (pref.mode === "dots") dots(ctx,win,g,width,height,strength,cache,native.fillRect);
        else if (pref.mode === "graph") graph(ctx,win,g,width,height,strength);
        painted = true;
      } finally {
        ctx.restore();
      }
    }
    const hooks = {
      setTransform(...args) {
        const result = native.setTransform.apply(this,args);
        if (this === ctx) armed = args.length === 6 && args[0] === 1 && !args[1] &&
          !args[2] && args[3] === 1 && !args[4] && !args[5];
        return result;
      },
      fillRect(...args) {
        const result = native.fillRect.apply(this,args);
        if (this === ctx && armed) try { after(false,...args); } catch { armed = false; }
        return result;
      },
      clearRect(...args) {
        const result = native.clearRect.apply(this,args);
        if (this === ctx && armed) try { after(true,...args); } catch { armed = false; }
        return result;
      },
    };
    function detach() {
      live = armed = false;
      for (const name of names) {
        // Do not clobber a later replacement by the host or another extension.
        if (Object.getOwnPropertyDescriptor(ctx,name)?.value === hooks[name]) Reflect.deleteProperty(ctx,name);
      }
    }
    try {
      for (const name of names) Object.defineProperty(ctx,name,{value:hooks[name],writable:true,configurable:true});
    } catch { detach(); return null; }
    return {canvas,detach,painted:()=>painted,reset:()=>{painted=false;}};
  }

  function create(api, root, active) {
    const win = root.ownerDocument?.defaultView;
    const state = () => api.getAppState();
    const mounted = canvas => canvas?.isConnected && root.contains(canvas);
    let pref = defaults, binding = null, remount = 0, probe = null, confirmation = null, closed = false;
    function detach() {
      if (remount) win.cancelAnimationFrame(remount);
      remount = 0;
      probe?.(true);
      binding?.detach();
      binding = null;
    }
    function redraw() {
      if (!active() || !root.isConnected) return false;
      const a = state();
      if (a.gridModeEnabled) return true; // native grid draws its own background
      if (a.viewModeEnabled || a.isLoading || !Number.isFinite(a.zoom?.value)) return false;
      // Replace only the reference that invalidates the native memoized
      // static surface. Exact same zoom, no changes to elements, persistent
      // appState, selection, snapping or history. No per-frame API writes.
      api.updateScene({appState:{zoom:{...a.zoom}},captureUpdate:"NEVER"});
      return true;
    }
    function configure(input) {
      try { return apply(input); }
      catch { detach(); return false; }
    }
    function apply(input) {
      if (closed || !active()) return false;
      const next = normalize(input);
      if (next.mode === "blank" && !next.backdrop) {
        const refresh = !!binding;
        detach();
        pref = next;
        return !refresh || redraw();
      }
      const surfaces = root.querySelectorAll(selector);
      const canvas = surfaces.length === 1 ? surfaces[0] : null;
      if (binding && canvas !== binding.canvas) detach();
      if (binding && JSON.stringify(pref) === JSON.stringify(next)) return confirmation ?? true;
      pref = next;
      if (!win || !mounted(canvas) || !win.Path2D ||
          (next.mode === "dots" && !win.OffscreenCanvas)) {
        const refresh = !!binding;
        detach();
        if (refresh) redraw();
        return false;
      }
      probe?.(true);
      if (!binding) binding = attach(canvas,win,()=>active() && mounted(canvas),state,()=>pref);
      if (!binding) return false;
      binding.reset();
      if (!redraw()) { detach(); return false; }
      // Fail closed and let Settings explain if a future renderer no longer
      // uses this background pass. A hidden tab or native grid isn't a fault.
      const recognized = () => {
        try { return binding.painted() || state().gridModeEnabled || root.ownerDocument.hidden; }
        catch { return false; } // a pending frame may outlive the native editor
      };
      if (recognized()) return true;
      confirmation = new Promise(resolve => {
        let frames = 0, raf;
        const finish = ok => {
          win.cancelAnimationFrame(raf);
          win.clearTimeout(timer);
          probe = confirmation = null;
          if (!ok) detach();
          resolve(ok);
        };
        const check = () => {
          if (recognized()) finish(true);
          else if (++frames >= 6) finish(false);
          else raf = win.requestAnimationFrame(check);
        };
        const timer = win.setTimeout(()=>finish(recognized()),1500);
        probe = finish;
        raf = win.requestAnimationFrame(check);
      });
      return confirmation;
    }
    function checkMount() {
      if (!binding || mounted(binding.canvas) || remount || closed) return;
      remount = win.requestAnimationFrame(()=>{
        remount = 0;
        if (!closed && active()) configure(pref);
      });
    }
    function close() {
      const refresh = !!binding;
      closed = true;
      detach();
      if (refresh) try { redraw(); } catch { /* native editor already disposed */ }
    }
    return {configure,checkMount,close};
  }
  const api = Object.freeze({defaults,hex,normalize,geometry,grade,levels,inkColor,create});
  if (typeof module === "object" && module.exports) { module.exports = api; return; }
  Object.defineProperty(globalThis,"RevEditorPaper",{value:api});
})();
