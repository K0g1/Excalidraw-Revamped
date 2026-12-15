/* Excalidraw Revamped — the top-frame workspace shell (Chrome isolated world). */
(() => {
  "use strict";
  if (
    window !== window.top ||
    document.querySelector("#exr-shell") ||
    !window.RevEditor?.allowed()
  )
    return;
  const E = window.RevEditor,
    K = window.RevKeyboard;
  const parent = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
  const base = (p) => p?.split("/").at(-1) || "";
  const label = (p) => base(p).replace(/\.excalidraw$/i, "");
  const join = (dir, name) => (dir ? dir + "/" + name : name);
  const within = (p, dir) => p === dir || p.startsWith(dir + "/");
  const blank = () => ({
    type: "excalidraw",
    version: 2,
    source: "https://excalidraw.com",
    elements: [],
    appState: { viewBackgroundColor: "#ffffff" },
    files: {},
  });
  const limit = (n, min, max) => Math.max(min, Math.min(n, max));
  const uniq = (v) => [...new Set(v)];
  const topPaths = (paths) => {
    const set=new Set(paths);
    return [...set].filter(p=>{
      for(let d=parent(p);d;d=parent(d))if(set.has(d))return false;
      return true;
    });
  };
  const icons = {
    source: '<path d="M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6M10 14 21 3m-7 0h7v7M7 9v8h8"/>',
    board:
      '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7 14 3-4 2 3 3-4 2 5"/>',
    organize: '<rect x="8.5" y="3" width="7" height="5" rx="1.5"/><path d="M12 8v4m-7 4v-4h14v4"/><rect x="2" y="16" width="6" height="5" rx="1.5"/><rect x="16" y="16" width="6" height="5" rx="1.5"/>',
    optimize: '<rect x="2" y="9" width="5" height="6" rx="1"/><rect x="17" y="9" width="5" height="6" rx="1"/><path d="M8.5 12h7m-2.5-2.5 2.5 2.5-2.5 2.5"/>',
    desk: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16 M5 9h2 M5 12h2"/>',
    folder:
      '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    book: '<path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1Zm0 0v14"/>',
    notebook: '<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M3 7h4m-4 5h4m-4 5h4M11 8h5m-5 4h3"/>',
    layers: '<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
    archive: '<rect x="2" y="4" width="20" height="4" rx="1"/><path d="M4 8v10q0 2 2 2h12q2 0 2-2V8m-10 4h4"/>',
    flask: '<path d="M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10"/>',
    code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
    briefcase: '<rect x="2" y="7" width="20" height="13" rx="2"/><path d="M8 7V5q0-2 2-2h4q2 0 2 2v2M2 12q10 4 20 0m-10 1v3"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3q-8 9 0 18 8-9 0-18Z"/>',
    music: '<circle cx="6" cy="17" r="3"/><circle cx="17" cy="15" r="3"/><path d="M9 17V6l11-3v12"/>',
    heart: '<path d="M12 21 4 13Q0 9 4 5q4-3 8 1 4-4 8-1 4 4 0 8Z"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m4 19 5-5 3 2 5-6 4 4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m6 0h1m-8 3h1"/>',
    spark: '<path d="M11 4Q10 12 3 13q7 1 8 9 1-8 8-9-7-1-8-9Zm8-2v6m-3-3h6"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c3 0 1-3 1-4q0-2 2-2h3c6 0 4-12-6-12Z"/><circle cx="7" cy="11" r=".7"/><circle cx="11" cy="7.5" r=".7"/><circle cx="16" cy="9" r=".7"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
    template:
      '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18 M10 9v11"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
    close: '<path d="m6 6 12 12 M18 6 6 18"/>',
    split:
      '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
    settings:
      '<path d="M4 6h6m4 0h6M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="12" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    sort: '<path d="M3 6h13M3 11h9M3 16h5m9-7v11m-3-3 3 3 3-3"/>',
    pin: '<path d="M8 4h8l-1 7 3 3H6l3-3Z M12 14v6"/>',
    pencil: '<path d="m4 16 12-12q1.5-1.5 3 0l1 1q1.5 1.5 0 3L8 20l-5 1Zm10-10 4 4"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    keys: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.1m3 0h.1m3 0h.1m3 0h.1m3 0h.1M7 12h.1m3 0h.1m3 0h.1m3 0h.1M8 15h8"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    file: '<path d="M6 3h8l4 4v14H6z M14 3v5h4"/>',
    alert: '<path d="m12 3 10 17H2z M12 9v4m0 3h.01"/>',
    trash: '<path d="M4 6h16m-13 0 1 14h8l1-14M9 6V4h6v2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 9a3 3 0 0 1 5.5 1.2c0 2-2.7 2-2.7 4m0 2.5h.01"/>',
  };
  const node = (tag, cls, txt) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (txt != null) el.textContent = String(txt);
    return el;
  };
  function ico(key) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("aria-hidden", "true");
    for (const mt of (icons[key] || icons.file).matchAll(
      /<(path|rect|circle)([^>]*)\/>/g,
    )) {
      const part = document.createElementNS(
        "http://www.w3.org/2000/svg",
        mt[1],
      );
      for (const a of mt[2].matchAll(/([a-z]+)="([^"]*)"/g))
        part.setAttribute(a[1], a[2]);
      s.append(part);
    }
    return s;
  }
  function btn(text, fn, { icon, cls = "", short = false } = {}) {
    const b = node("button", cls);
    b.type = "button";
    b.setAttribute("aria-label", text);
    b.title = text;
    if (icon) b.append(ico(icon));
    if (!short) b.append(node("span", "clip", text));
    b.addEventListener("click", (ev) => {
      if (ev.isTrusted) void perform(() => fn(ev, b));
    });
    return b;
  }
  const iconBtn = (title, icon, fn) =>
    btn(title, fn, { icon, short: true, cls: "icon" });
  const host = node("div");
  host.id = "exr-shell";
  // Directory names and inactive tabs should not be readable through the site's DOM.
  const sh = host.attachShadow({ mode: "closed" });
  const style = node("style");
  style.textContent = (window.RevTheme || "") + (window.RevPaperSettings?.css || "");
  sh.append(style);
  const launch = btn("Workspace", openShell, { icon: "desk", cls: "launch" });
  sh.append(launch);
  const bar = node("header", "bar"),
    side = node("aside", "sidebar"),
    sideGrip = node("div", "grip side-grip"),
    split = node("div", "split"),
    splitGrip = node("div", "grip split-grip"),
    toasts = node("div", "toast");
  bar.setAttribute("aria-label", "Workspace toolbar");
  side.setAttribute("aria-label", "Workspace explorer");
  toasts.setAttribute("role", "status");
  toasts.setAttribute("aria-live", "polite");
  sh.append(bar, side, sideGrip, split, splitGrip, toasts);
  for (const n of [bar, side, sideGrip, split, splitGrip]) n.hidden = true;
  document.body.append(host);
  const stopKeys = (e) => {
    if (e.key !== "Tab") e.stopPropagation();
  }; // bubble only: native controls still receive their key events
  sh.addEventListener("keydown", stopKeys);
  sh.addEventListener("keyup", (e) => e.stopPropagation());
  // A PDF is a read-only reference, not a board tab or a scene to autosave.
  // auto-restoring a workspace must never read a PDF without a new selection.
  let pdf = null, pendingPdf = null, dropDock = null, dropBox = null;
  const fileType = e => e?.kind === "directory" ? "folder" : e?.fileType ||
    (/\.excalidraw$/i.test(e?.name || e?.path || "") ? "board" :
     /\.pdf$/i.test(e?.name || e?.path || "") ? "pdf" : "other");
  const canManage = e => !!e && ["folder","board"].includes(fileType(e));
  const glyphs = new Map([
    ["folder","Folder"], ["book","Book"], ["notebook","Notebook"], ["layers","Layers"],
    ["archive","Archive"], ["flask","Lab"], ["code","Code"], ["briefcase","Work"],
    ["globe","Globe"], ["music","Music"], ["heart","Heart"], ["star","Star"],
    ["image","Image"], ["calendar","Calendar"], ["spark","Spark"], ["check","Check"],
  ]);
  const folderSorts = [["az","Name, A to Z"], ["za","Name, Z to A"], ["manual","Custom order"],
    ["color","Color"], ["icon","Icon"]];
  const fileSorts = [["az","Name, A to Z"], ["za","Name, Z to A"], ["type","File type"],
    ["recent","Recently opened"], ["newest","Modified, newest first"], ["oldest","Modified, oldest first"],
    ["largest","Size, largest first"], ["smallest","Size, smallest first"]];
  const defaultFolder = Object.freeze({ icon:"folder", color:"", highlight:"", pinned:false });
  const folderStyle = p => explorer.styles.get(p) || defaultFolder;
  let explorer = explorerSettings(null), explorerRequest = 0;
  const panel = {
    open: false,
    side: true,
    width: 264,
    ratio: 0.5,
    split: false,
    secondarySide:"right",
    active: "primary",
    view: "files",
    filter: "",
    sort: "az",
    folds: new Set(),
    cache: new Map(),
    rows: [],
    selected: new Set(),
    cursor: -1,
    anchor: -1,
    loading: false,
    session: {},
    tabs: [],
    pins: [],
    favs: [],
    recent: [],
    templates: [],
  };
  const newPane = () => ({
    path: null,
    revision: null,
    edited: 0,
    saved: 0,
    timer: 0,
    dirtyWake: null,
    timedDraft: false,
    loading: false,
    saving: null,
    conflict: false,
    error: "",
    initial: true,
    ids: new Set(),
    replaced: false,
    allowReplace: false,
    draftToken: null,
    lastDraftEdit: -1,
    cropOnlyIds: new Set(),
    cropUndoUntil: 0,
    soloOutline: null,
    cameraToken: null,
    draftSerial: Promise.resolve(),
  });
  const panes = { primary: newPane(), secondary: newPane() };
  let ws = null,
    permission = "prompt",
    modal = null,
    popup = null,
    epoch = 0,
    lookupSeq = 0,
    treeHeight = 0,
    noticeTimer = 0,
    opBusy = false,
    workspaces = [],
    changesOff = () => {},
    focusOff = () => {},
    searchTimer = 0,
    refreshTimer = 0,
    menuOwner = null,
    sessionWrite = Promise.resolve(),
    lastActivityAt = 0,
    pendingResume = null,
    resumeNavigation = null,
    initComplete = false,
    blocked = false,
    sorter = new Intl.Collator(undefined, {
      numeric: true,
      sensitivity: "base",
    });
  let editorLocks = 0;
  const inertOwners = new WeakMap();
  function reserve(el) {
    if (!el) return;
    let a = inertOwners.get(el);
    if (!a) {
      a = { count: 0, prior: el.inert };
      inertOwners.set(el, a);
    }
    a.count++;
    el.inert = true;
  }
  function release(el) {
    const a = el && inertOwners.get(el);
    if (!a) return;
    if (--a.count === 0) {
      el.inert = a.prior;
      inertOwners.delete(el);
    }
  }
  async function lockEditors(fn) {
    pdf?.controller?.cancelPointerDrag();
    const surfaces = [document.body.querySelector(":scope > #root"), split];
    editorLocks++;
    surfaces.forEach(reserve);
    try {
      // A requested pane/board transition must not race a Fit that is
      // waiting for a native font. Cancel across both editor realms before
      // protecting or replacing their scenes.
      if (panel.open && E.allowed() && E.command) {
        const targets = panel.split ? ["primary", "secondary"] : ["primary"];
        await Promise.allSettled(targets.map(id => E.command(id, {type:"cancelFit"})));
      }
      return await fn();
    } finally {
      surfaces.forEach(release);
      editorLocks--;
    }
  }
  let sidebarTitle,
    filter,
    sortButton,
    tree,
    barTabs,
    statusA,
    statusB,
    nav,
    splitBtn,
    sourceButton,
    drag = null,
    tabDrag = null,
    dirSearch = null;
  const rowObj = new WeakMap(),
    ids = new Map();
  let idCounter = 0;
  function domId(p) {
    if (!ids.has(p)) ids.set(p, "exr-row-" + ++idCounter);
    return ids.get(p);
  }
  function showMessage(s) {
    if (!s) return;
    toasts.textContent = s;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (toasts.textContent = ""), 4800);
  }
  function errorMessage(e) {
    if (!e) return "The operation could not be completed.";
    return e.message || String(e);
  }
  async function perform(fn) {
    try {
      return await fn();
    } catch (e) {
      if (e.code !== "CANCELLED" && e.name !== "AbortError")
        showMessage(errorMessage(e));
      return undefined;
    }
  }
  async function exclusive(fn, { duringResume = false, fileNavigation = false } = {}) {
    if (opBusy) {
      showMessage("Finish the current action first.");
      return;
    }
    opBusy = true;
    const navigates=duringResume||fileNavigation;
    let finished=false;
    if (navigates) {
      resumeNavigation = { next: null, fileNavigation, blocked: false };
      barTabs?.setAttribute("aria-busy", "true");
    }
    try {
      const result=await fn();finished=!fileNavigation||result===true;return result;
    } finally {
      opBusy = false;
      if (navigates) {
        const next = finished&&!resumeNavigation.blocked&&resumeNavigation.next;
        resumeNavigation = null;
        barTabs?.removeAttribute("aria-busy");
        // Keep only the last trusted file pick during another ordinary open or
        // initial restore. No queued mutations, failed transitions, or dialogs.
        if (next && panel.open && clean() && permission === "granted" &&
            ws?.activeId === next.workspace && epoch === next.epoch) {
          void perform(() => openDoc(next.path, next.pane));
        }
      }
    }
  }
  const clean = () => !blocked && E.allowed();
  function ensureWorkspace() {
    if (!clean())
      throw Error("Local workspaces are unavailable on shared links.");
    if (!ws?.activeId) throw Error("Choose a workspace folder first.");
    if (permission !== "granted")
      throw Error("Reconnect your workspace folder first.");
  }
  const sideLimit = (vw) => limit(vw - 180, 180, 480);
  const shownSide = (vw) => panel.side ? Math.min(panel.width, sideLimit(vw)) : 0;
  let nativeLeft=null;
  function layout() {
    const on = panel.open && clean(),
      vw = innerWidth,
      top = on ? 43 : 0;
    const sideWidth = on ? shownSide(vw) : 0;
    const second =
      on && (panel.split || pdf)
        ? Math.round(Math.max(0, vw - sideWidth) * panel.ratio)
        : 0;
    document.documentElement.toggleAttribute("data-exr-workspace", on);
    for (const [k, v] of [
      ["--exr-side", sideWidth],
      ["--exr-head", top],
      ["--exr-second", second],
      ["--exr-second-left", panel.secondarySide==="left"?second:0],
      ["--exr-second-right", panel.secondarySide==="right"?second:0],
    ])
      document.documentElement.style.setProperty(k, v + "px");
    host.toggleAttribute("data-secondary-left",panel.secondarySide==="left");
    // A left/right swap can keep the same canvas width. ResizeObserver alone
    // will then leave Excalidraw's native hit testing at its previous origin.
    const nextLeft=on?sideWidth+(panel.secondarySide==="left"?second:0):null;
    if(nativeLeft!==nextLeft){nativeLeft=nextLeft;if(on)void E.command("primary",{type:"refreshViewportOrigin"}).catch(()=>{});}
    launch.hidden = on || !clean();
    bar.hidden = !on;
    side.hidden = !on || !panel.side;
    sideGrip.hidden = side.hidden;
    split.hidden = !on || (!panel.split && !pdf);
    splitGrip.hidden = split.hidden;
    syncPrivateDrop();
    for (const [g, value] of [
      [sideGrip, Math.round(Math.min(panel.width, sideLimit(vw)))],
      [splitGrip, Math.round(panel.ratio * 100)],
    ])
      g.setAttribute("aria-valuenow", String(value));
    sideGrip.setAttribute("aria-valuemax", String(sideLimit(vw)));
  }
  const gstore = async (k, v) => {
    try {
      if (v === undefined) return (await chrome.storage.local.get(k))[k];
      await chrome.storage.local.set({ [k]: v });
    } catch {}
  };
  const mapButtons = new Map();
  // Keep v0.6's saved live-fit choice, even if a malformed profile has both flags set.
  const fitTiming = prefs => prefs.autoFitTyping === true ? "autoFitTyping"
    : prefs.autoFitAfterEdit === true ? "autoFitAfterEdit" : "manualFit";
  function typingFitPrefs(prefs) {
    const timing = fitTiming(prefs);
    return {
      enabled: timing !== "manualFit", afterEdit: timing === "autoFitAfterEdit",
      settings: {paddingEm:prefs.fitPaddingEm, maxWidthEm:prefs.fitMaxWidthEm, aspectRatio:prefs.fitAspectRatio},
    };
  }
  function settingsChanged() {
    const bindings = new Map(K?.commands?.().map(c => [c.id, c.binding]));
    for (const [id, {button, description}] of mapButtons) {
      const binding = bindings.get(id);
      button.title = description + (binding ? " (" + K.display(binding) + ")" : "");
    }
    const prefs = K?.prefs?.() || {};
    // An explicit zero is a valid setting. A missing value gets the default.
    const ms = Number.isFinite(prefs.animationMs) ? limit(prefs.animationMs, 0, 1000) : 140;
    host.toggleAttribute("data-no-motion", prefs.animations === false || ms === 0);
    host.style.setProperty("--ease", ms + "ms");
    if(panel.open&&clean())for(const p of panel.split?["primary","secondary"]:["primary"]){
      void E.command(p,{type:"typingFitPrefs",...typingFitPrefs(prefs)}).catch(()=>{});
    }
  }
  // This is a profile preference, not part of a workspace or Excalidraw file.
  const paper = window.RevPaperSettings?.connect(chrome.storage, sh,
    () => !panel.open || !clean() ? [] : panel.split ? ["primary","secondary"] : ["primary"],
    (id, value) => E.command(id, {type:"canvasPaper", value}));
  const A = window.RevAppearance;
  function syncPaletteFields(v) {
    const select = sh.querySelector("#exr-interface-palette");
    if (!select) return;
    select.value = v.palette;
    const line = sh.querySelector("#exr-accent-row");
    if (line) {
      line.hidden = v.palette !== "custom";
      line.querySelector('input[type=color]').value = v.accent;
      line.querySelector('input[type=text]').value = v.accent;
    }
  }
  const appearance = A?.observe(chrome.storage, (v) => {
    if (!clean()) return;
    A.paint(document.documentElement, v);
    if (v.palette === "classic") host.removeAttribute("data-palette");
    else host.dataset.palette = v.palette;
    syncPaletteFields(v);
  });
  function secondaryCfg() {
    const prefs=K.prefs();
    return {
      typingFit:typingFitPrefs(prefs),
      theme: host.dataset.theme === "dark" ? "dark" : "light",
      appCommands: appDefs.map(([id, label, defaultBinding]) => ({
        id,
        label,
        defaultBinding,
        category: "Workspace",
      })),
    };
  }
  function syncTheme() {
    const dark = !!document.querySelector(
      ".excalidraw.theme--dark,.excalidraw.theme--dark-background-none,html.dark,html.theme--dark,body.theme--dark",
    );
    const next = dark ? "dark" : "light";
    if (clean()) document.documentElement.dataset.exrInterface = next;
    if (host.dataset.theme !== next) {
      host.dataset.theme = next;
      dropBox?.theme?.(dark);
      if (panel.split) void E.secondaryConfig(secondaryCfg()).catch(() => {});
    }
  }
  const promoCandidate = 'a[href],button,[role="menuitem"]';
  function checkPromo(el) {
    if (!el.matches?.(promoCandidate) || !el.closest(".excalidraw")) return;
    const href = el.getAttribute("href") || "",
      url = (() => {
        try {
          return new URL(href, location.href);
        } catch {
          return null;
        }
      })();
    const c = el.className?.toString?.() || "";
    const text = [
      el.getAttribute("aria-label"),
      el.getAttribute("title"),
      el.textContent,
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const marketing =
      /(?:try|upgrade to|get|switch to|start (?:your |a )?|discover|explore)\s*(?:excalidraw\s*(?:\+|plus)|(?:an? |your )?(?:free )?trial)|(?:free|14.day) trial/i.test(
        text,
      );
    const learn =
      /docs|sdk|help|export|log\s?in|sign\s?in|dashboard|library|collab|share|open in|account/i.test(
        text,
      );
    const landing =
      url &&
      ["plus.excalidraw.com", "excalidraw.com"].includes(url.hostname) &&
      /^\/(?:pricing\/?|plus\/?|)$/.test(url.pathname);
    const branded =
      /try[-_]?(?:plus|excalidraw)|excplus-promo|plus[-_]?(?:promo|trial)/i.test(
        c,
      );
    const hide =
      !learn &&
      (branded ||
        (marketing &&
          (landing || !href || url?.hostname === "app.excalidraw.com")) ||
        (landing && /^excalidraw\s*\+$/i.test(text)));
    if (hide && el.getAttribute("data-exr-promo") !== "offer")
      el.setAttribute("data-exr-promo", "offer");
    else if (!hide && el.hasAttribute("data-exr-promo"))
      el.removeAttribute("data-exr-promo");
  }
  function scanPromo(root) {
    if (root.nodeType !== 1) return;
    if (root.matches(".excalidraw") || root.querySelector(".excalidraw"))
      syncTheme();
    checkPromo(root);
    if (root.querySelectorAll)
      for (const el of root.querySelectorAll(promoCandidate)) checkPromo(el);
  }
  let themeRAF = 0,
    promoRAF = 0;
  const added = new Set();
  function addPromoRoot(n) {
    if (n?.nodeType === 1 && n !== host) {
      added.add(n);
      if (!promoRAF)
        promoRAF = requestAnimationFrame(() => {
          promoRAF = 0;
          const checked = new Set();
          for (const r of added) {
            if (!r.isConnected || checked.has(r.parentElement)) continue;
            scanPromo(r);
            checked.add(r);
          }
          added.clear();
        });
    }
  }
  const nativeObserve = new MutationObserver((rs) => {
    for (const r of rs) {
      if (r.type === "childList") {
        r.addedNodes.forEach((n) => {
          if (n.nodeType === 1) addPromoRoot(n);
          else if (n.nodeType === 3)
            addPromoRoot(n.parentElement?.closest(promoCandidate));
        });
      } else if (r.attributeName === "class") {
        if (
          r.target === document.documentElement ||
          r.target.matches('.excalidraw,[class*="theme--"]')
        ) {
          if (!themeRAF)
            themeRAF = requestAnimationFrame(() => {
              themeRAF = 0;
              syncTheme();
            });
        } else if (r.target.matches?.(promoCandidate)) addPromoRoot(r.target);
      } else addPromoRoot(r.target);
    }
  });
  document.documentElement.setAttribute("data-exr-promos", "");
  nativeObserve.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "href", "aria-label", "title"],
  });
  nativeObserve.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  addPromoRoot(document.body);
  syncTheme();
  function closeMenu(restore = false) {
    if (popup) {
      const old = menuOwner;
      popup.remove();
      popup = null;
      menuOwner = null;
      if (restore && old?.isConnected) old.focus({ preventScroll: true });
    }
  }
  function menu(anchor, items, point) {
    closeMenu();
    menuOwner = sh.activeElement || anchor;
    const m = node("div", "menu");
    m.setAttribute("role", "menu");
    popup = m;
    for (const it of items) {
      if (!it) {
        m.append(node("hr"));
        continue;
      }
      const [name, fn, opts = {}] = it;
      const b = btn(
        name,
        () => {
          closeMenu();
          if(anchor===tree)tree.focus({preventScroll:true});
          return fn();
        },
        { icon: opts.icon, cls: opts.danger ? "danger" : "" },
      );
      b.disabled = !!opts.disabled;
      b.setAttribute(
        "role",
        opts.checked == null ? "menuitem" : "menuitemcheckbox",
      );
      if (opts.checked != null) b.setAttribute("aria-checked", !!opts.checked);
      m.append(b);
    }
    sh.append(m);
    const box = anchor?.getBoundingClientRect();
    m.style.left =
      limit(
        point?.x ?? box?.left ?? 12,
        5,
        Math.max(5, innerWidth - m.offsetWidth - 7),
      ) + "px";
    m.style.top =
      limit(
        point?.y ?? box?.bottom ?? 42,
        5,
        Math.max(5, innerHeight - m.offsetHeight - 7),
      ) + "px";
    m.querySelector("button:not(:disabled)")?.focus();
    m.addEventListener("keydown", (e) => {
      if (!e.isTrusted) return;
      const bs = [...m.querySelectorAll("button:not(:disabled)")],
        i = bs.indexOf(sh.activeElement);
      if (e.key === "Escape" || e.key === "Tab") {
        e.preventDefault();
        closeMenu(true);
      } else if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "Home" ||
        e.key === "End"
      ) {
        e.preventDefault();
        bs[
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? bs.length - 1
              : (i + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length
        ]?.focus();
      }
    });
  }
  sh.addEventListener(
    "pointerdown",
    (e) => {
      if (popup && !e.composedPath().includes(popup)) closeMenu();
    },
    true,
  );
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target !== host) closeMenu();
    },
    true,
  );
  function closeModal(value) {
    if (modal) modal.finish(value);
  }
  function dialog(
    title,
    build,
    { wide = false, full = false, welcome = false, esc = true } = {},
  ) {
    if(resumeNavigation?.fileNavigation){resumeNavigation.next=null;resumeNavigation.blocked=true;}
    closeMenu();
    closeModal(null);
    const prev = sh.activeElement,
      cover = node("div", "cover" + (full ? " full" : "")),
      card = node(
        "section",
        "dialog" + (wide ? " wide" : "") + (welcome ? " welcome" : ""),
      );
    launch.hidden = true;
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", title);
    card.tabIndex = -1;
    cover.append(card);
    sh.append(cover);
    const inerted = [];
    for (const n of [
      bar,
      side,
      split,
      launch,
      document.body.querySelector(":scope > #root"),
    ]) {
      if (n) {
        reserve(n);
        inerted.push(n);
      }
    }
    let ended = false;
    return new Promise((res) => {
      const finish = (v) => {
        if (ended) return;
        ended = true;
        cover.remove();
        inerted.forEach(release);
        modal = null;
        launch.hidden = panel.open || !clean();
        if (prev?.isConnected) prev.focus({ preventScroll: true });
        res(v);
      };
      modal = { finish, card };
      const head = node("div", "row heading");
      head.append(node(welcome ? "h1" : "h2", "grow", title));
      if (!welcome)
        head.append(iconBtn("Close dialog", "close", () => finish(null)));
      card.append(head);
      try {
        build(card, finish);
      } catch (e) {
        finish(null);
        throw e;
      }
      function targets() {
        return [
          ...card.querySelectorAll(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]',
          ),
        ].filter((el) => el.tabIndex>=0&&(el.offsetWidth || el.offsetHeight));
      }
      cover.addEventListener("keydown", (e) => {
        if (!e.isTrusted) return;
        if (e.key === "Escape" && esc && !e.defaultPrevented) {
          e.preventDefault();
          finish(null);
        }
        if (e.key === "Tab") {
          const all = targets(),
            i = all.indexOf(sh.activeElement);
          if (!all.length) {
            e.preventDefault();
            card.focus();
          } else if (e.shiftKey && i <= 0) {
            e.preventDefault();
            all.at(-1).focus();
          } else if (!e.shiftKey && (i === all.length - 1 || i === -1)) {
            e.preventDefault();
            all[0].focus();
          }
        }
      });
      if (!full)
        cover.addEventListener("pointerdown", (e) => {
          if (e.isTrusted && e.target === cover) finish(null);
        });
      queueMicrotask(() => {
        if (!ended)
          (card.querySelector("[autofocus]") || targets()[0] || card).focus({
            preventScroll: true,
          });
      });
    });
  }
  function choice(title, body, choices) {
    return dialog(title, (c, end) => {
      c.append(node("p", "", body));
      const b = node("div", "buttons");
      for (const [name, val, cls] of choices)
        b.append(btn(name, () => end(val), { cls: cls || "" }));
      c.append(b);
    });
  }
  function getName(title, initial, submit = "Create", text = "Name", keepSuffix = false) {
    return dialog(title, (c, end) => {
      const f = node("form");
      const l = node("label", "", text),
        i = node("input", "namebox");
      i.type = "text";
      i.required = true;
      i.value = initial;
      i.maxLength = submit === "Rename" ? 255 : 175;
      i.autocomplete = "off";
      i.setAttribute("autofocus", "");
      l.append(i);
      const bs = node("div", "buttons");
      bs.append(btn("Cancel", () => end(null)));
      const s = node("button", "primary", submit);
      s.type = "submit";
      bs.append(s);
      f.append(l, bs);
      c.append(f);
      f.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!e.isTrusted) return;
        const v = i.value.trim();
        if (!v || v === "." || v === ".." || /[\\/]/.test(v)) {
          i.setCustomValidity("Use a name without a slash.");
          i.reportValidity();
          return;
        }
        end(v);
      });
      i.addEventListener("input", () => i.setCustomValidity(""));
      queueMicrotask(() => {
        const dot=keepSuffix?initial.lastIndexOf("."):-1;
        if(dot>0)i.setSelectionRange(0,dot); else i.select();
      });
    });
  }
  function status() {
    if (!statusA) return;
    syncPrivateDrop();
    const p = panes[panel.active];
    let t = "Saved locally",
      issue = false;
    if (!ws?.activeId) {
      t = "Choose a folder";
      issue = true;
    } else if (permission !== "granted") {
      t = "Reconnect folder";
      issue = true;
    } else if (p.conflict) {
      t = "Resolve disk change";
      issue = true;
    } else if (p.replaced) {
      t = "Review replacement";
      issue = true;
    } else if (p.error) {
      t = "Save needs attention";
      issue = true;
    } else if (p.saving || p.edited !== p.saved)
      t = p.saving ? "Saving…" : "Unsaved changes";
    else if (!p.path && pendingResume?.primary) { t = "Resume " + base(pendingResume.primary); issue=true; }
    else if (!p.path) t = "No file open";
    for (const s of [statusA, statusB]) {
      if (s.title !== t) {
        s.querySelector(".clip").textContent = t;
        s.title = t;
        s.setAttribute("aria-label", "Save status: " + t);
      }
      s.classList.toggle("issue", issue);
      const state = issue ? "attention" : !p.path ? "empty" : p.saving || p.edited !== p.saved ? "pending" : "saved";
      if (s.dataset.state !== state) s.dataset.state = state;
    }
    if(sourceButton&&(!panes.primary.path||panel.split))sourceButton.hidden=true;
    if (splitBtn) {
      splitBtn.setAttribute("aria-pressed", String(!!(panel.split || pdf)));
      splitBtn.title = panel.split || pdf ? "Close split view" : "Split view";
    }
  }
  async function statusAction() {
    const p = panes[panel.active];
    if (!ws?.activeId) return chooseFolder();
    if (permission !== "granted") return reconnect();
    if (!p.path && pendingResume?.primary) return exclusive(()=>restoreSession(true));
    if (p.conflict || p.error || p.replaced) return recover(panel.active);
    if (p.path) {
      await flush(panel.active);
      showMessage("Saved to " + p.path + ".");
    }
  }
  let updateNotice;
  async function openUpdates() {
    const r = await chrome.runtime.sendMessage({type:"exr-updates-v1", op:"open"});
    if (!r?.ok) showMessage("Could not open Extension updates. Try the Chrome toolbar icon instead.");
  }
  function paintUpdateNotice(s) {
    if (!updateNotice) return;
    const v = s?.staged || s?.observed;
    updateNotice.hidden = !v;
    if (!v) return;
    const notice = s.staged ? "Chrome update " + v + " is ready" : "GitHub release " + v + " is newer";
    updateNotice.querySelector("span").textContent = "Update: " + v;
    updateNotice.title = notice;
    updateNotice.setAttribute("aria-label", notice);
  }
  function watchUpdates() {
    if (!globalThis.chrome?.runtime?.onMessage || !chrome.runtime.sendMessage) return;
    chrome.runtime.onMessage.addListener((m, sender) => {
      if (sender.id === chrome.runtime.id && !sender.tab && m?.type === "exr-updates-v1" && m.op === "notice")
        paintUpdateNotice(m.state);
    });
    void chrome.runtime.sendMessage({type:"exr-updates-v1", op:"hello"})
      .then(r => { if (r?.ok) paintUpdateNotice(r.data); }).catch(() => {});
  }
  function initShell() {
    const toggle = btn(
      "Toggle explorer",
      () => {
        panel.side = !panel.side;
        layout();
        record();
        if (panel.side) tree.focus();
      },
      { icon: "desk", short: true, cls: "icon" },
    );
    bar.append(toggle, node("span", "rule"));
    barTabs = node("div", "tabs");
    barTabs.setAttribute("role", "tablist");
    barTabs.setAttribute("aria-label", "Open whiteboards");
    bar.append(barTabs);
    function mapButton(id, label, aria, icon, description) {
      const button = btn(label, async () => {
        const pane = panel.active;
        try { await K.run(id, pane); }
        finally {
          // Return to the same canvas for immediate Undo, but do not steal
          // focus if the user switched panes or started another interaction.
          if (panel.open && panel.active === pane && !modal && !popup && sh.activeElement === button)
            await E.focus(pane);
        }
      }, {icon, cls:"map-action " + icon});
      button.setAttribute("aria-label", aria);
      mapButtons.set(id, {button, description});
      return button;
    }
    bar.append(
      mapButton("organizeMap", "Organize", "Organize mind map", "organize", "Organize the selection, or every connected map if nothing is selected."),
      mapButton("optimizeConnections", "Optimize connections", "Optimize connections", "optimize", "Shorten bound arrows without moving shapes. Applies to the selection, or all connections if nothing is selected.")
    );
    sourceButton=iconBtn("Jump to PDF source","source",jumpToCropSource);
    sourceButton.hidden=true;
    bar.append(sourceButton);
    bar.append(iconBtn("Export drawing", "download", exportDrawing));
    bar.append(iconBtn("Open whiteboard", "search", () => quickOpen()));
    splitBtn = iconBtn("Split view", "split", () => toggleSplit());
    updateNotice = btn("Extension update available", openUpdates, {icon:"down"});
    updateNotice.hidden = true;
    updateNotice.dataset.updateNotice = "";
    bar.append(
      splitBtn,
      iconBtn("Settings", "settings", () => settings()),
      updateNotice,
    );
    const shd = node("div", "side-head");
    const workspaceBtn = btn("Workspace folders", (e, b) => workspaceMenu(b), {
      icon: "folder",
      cls: "ws-name",
    });
    sidebarTitle = workspaceBtn.querySelector("span");
    shd.append(
      workspaceBtn,
      iconBtn("New…", "plus", (e, b) => newMenu(b)),
    );
    side.append(shd);
    nav = node("nav", "tabs-mini");
    nav.setAttribute("aria-label", "Explorer views");
    for (const [key, title, ic] of [
      ["files", "Files", "folder"],
      ["favorites", "Favorites", "star"],
      ["recent", "Recent", "clock"],
      ["templates", "Templates", "template"],
      ["pinned", "Pinned folders", "pin"],
    ]) {
      const b = iconBtn(title, ic, () => view(key));
      b.dataset.view = key;
      if(key==="pinned")b.hidden=true;
      nav.append(b);
    }
    side.append(nav);
    const sr = node("div", "search-wrap");
    filter = node("input");
    filter.type = "search";
    filter.placeholder = "Search files";
    filter.setAttribute("aria-label", "Search files");
    filter.addEventListener("input", (e) => {
      if (e.isTrusted) {
        panel.filter = filter.value.trim();
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          void perform(() => rebuild(true));
        }, 130);
      }
    });
    filter.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        tree.focus();
        setCursor(0, false);
      } else if (e.key === "Escape") {
        filter.value = panel.filter = "";
        void perform(() => rebuild(true));
        tree.focus();
      }
    });
    sortButton=iconBtn("Sort files","sort",sortOptions);
    sortButton.setAttribute("aria-haspopup","dialog");
    sr.append(filter,iconBtn("Search inside boards", "search", () => searchBoardText()),sortButton);
    setSearchReturn(null);
    side.append(sr,searchReturn);
    tree = node("div", "tree");
    tree.tabIndex = 0;
    tree.setAttribute("role", "tree");
    tree.setAttribute("aria-label", "Files");
    tree.setAttribute("aria-multiselectable", "true");
    side.append(tree);
    tree.addEventListener("scroll", () => {
      if (!treeHeight)
        treeHeight = requestAnimationFrame(() => {
          treeHeight = 0;
          paintTree(true);
        });
    });
    tree.addEventListener("keydown", treeKey);
    tree.addEventListener("click", (ev) => {
      if (!ev.isTrusted) return;
      const r = ev.target.closest(".item");
      if (!r) return;
      const x = rowObj.get(r);
      tree.focus({ preventScroll: true });
      selectRow(x.index, ev.shiftKey, ev.metaKey || ev.ctrlKey);
      if (
        !ev.metaKey &&
        !ev.ctrlKey &&
        !ev.shiftKey &&
        x.entry.kind === "directory" &&
        ev.target.closest(".arrow")
      )
        void perform(() => activate(x.entry));
    });
    tree.addEventListener("dblclick", (ev) => {
      if (!ev.isTrusted) return;
      const r = ev.target.closest(".item");
      if (r) void perform(() => activate(rowObj.get(r).entry));
    });
    tree.addEventListener("contextmenu", (ev) => {
      if (!ev.isTrusted) return;
      ev.preventDefault();ev.stopPropagation();
      const r = ev.target.closest(".item");
      if (r) {
        const x = rowObj.get(r);
        tree.focus({preventScroll:true});
        if (!panel.selected.has(x.entry.path)) selectRow(x.index, false, false);
        fileMenu(tree, { x: ev.clientX, y: ev.clientY }, x.entry.path);
      } else newMenu(tree, { x: ev.clientX, y: ev.clientY });
    });
    tree.addEventListener("dragstart", (ev) => {
      if (!ev.isTrusted) return;
      clearExplorerDrag();
      if(opBusy||!clean()||permission!=="granted"||modal||popup){ev.preventDefault();return;}
      const r = ev.target.closest(".item"), x = r && rowObj.get(r);
      if(x&&fileType(x.entry)==="pdf"){
        ev.dataTransfer.setData("application/x-exr-reference","ref");ev.dataTransfer.effectAllowed="copy";
        armSplitDrag(x.entry.path,"application/x-exr-reference");return;
      }
      if (!x || !canManage(x.entry)) { ev.preventDefault(); return; }
      if (!panel.selected.has(x.entry.path)) selectRow(x.index, false, false);
      if (!manageable([...panel.selected])) { ev.preventDefault(); return; }
      const paths=topPaths([...panel.selected]),selected=new Set(paths);
      const source=panel.rows.filter(e=>selected.has(e.path));
      drag={paths,folders:source.length===paths.length&&source.every(e=>e.kind==="directory"),
        root:ws.activeId,epoch,rows:panel.rows,view:panel.view,filter:panel.filter};
      if(paths.length===1&&paths[0]===x.entry.path&&fileType(x.entry)==="board")armSplitDrag(x.entry.path,"application/x-exr-workspace");
      ev.dataTransfer.setData("application/x-exr-workspace", "items");
      ev.dataTransfer.effectAllowed = "move";
    });
    // Host explorer drag events only move existing workspace rows. Desktop
    // files are accepted by the extension-owned drop zone below, never here.
    connectExplorerDrop(tree,false);
    connectExplorerDrop(shd,true);
    window.addEventListener("dragend",clearExplorerDrag,true);
    window.addEventListener("drop",()=>{
      const current=drag;
      setTimeout(()=>{if(drag===current)clearExplorerDrag();},0);
    },true);
    window.addEventListener("blur",clearExplorerDrag);
    window.addEventListener("pagehide",clearExplorerDrag);
    // Removing a virtualized source during a long drag can suppress dragend.
    // A new physical gesture can never inherit such a stale capability.
    window.addEventListener("pointerdown",clearExplorerDrag,true);
    dropDock=node("div","private-drop");
    dropDock.hidden=true;side.append(dropDock);
    const ft = node("div", "foot");
    statusA = btn("Save status", statusAction, { cls: "status grow" });
    ft.append(
      statusA,
      iconBtn("Keyboard shortcuts", "keys", () => shortcutDialog()),
      iconBtn("Workspace options", "dots", (e, b) => workspaceMenu(b)),
    );
    side.append(ft);
    statusB = btn("Save status", statusAction, { cls: "status" });
    bar.insertBefore(statusB, splitBtn);
    function grip(g, sideResize) {
      let pointer = null, frame = 0, latest = null;
      g.setAttribute("role", "separator");
      g.setAttribute("aria-orientation", "vertical");
      g.setAttribute(
        "aria-label",
        sideResize ? "Resize explorer" : "Resize split views",
      );
      g.setAttribute("aria-valuemin", sideResize ? "180" : "20");
      g.setAttribute("aria-valuemax", sideResize ? "480" : "80");
      g.tabIndex = 0;
      const apply = (x) => {
        if (!Number.isFinite(x) || !panel.open || g.hidden) return;
        const vw = innerWidth;
        if (sideResize) {
          const value = limit(x, 180, sideLimit(vw));
          if (panel.width === value) return;
          panel.width = value;
        } else {
          // layout() clamps the sidebar when the window is narrow. Use the
          // visible width, not the wider saved desktop preference.
          const shown = shownSide(vw);
          const value = limit((panel.secondarySide==="left"?x-shown:vw-x) / Math.max(1, vw - shown), 0.2, 0.8);
          if (panel.ratio === value) return;
          panel.ratio = value;
        }
        layout();
      };
      const paint = () => {
        frame = 0;
        const x = latest;
        latest = null;
        if (pointer !== null) apply(x);
      };
      const finish = (e, commitEndpoint) => {
        if (pointer === null || (e && e.pointerId !== pointer)) return;
        const id = pointer;
        pointer = null;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        latest = null;
        // A click on the seven-pixel divider without dragging isn't a resize.
        // A genuine drag must include its final pixel even before the next rAF.
        if (commitEndpoint && (moved || e.clientX !== origin)) apply(e.clientX);
        g.classList.remove("drag");
        if (g.hasPointerCapture(id)) g.releasePointerCapture(id);
        if (panel.open && !g.hidden) record();
      };
      let origin = 0, moved = false;
      g.addEventListener("pointerdown", (e) => {
        if (!e.isTrusted || e.button !== 0 || !e.isPrimary || pointer !== null) return;
        e.preventDefault();
        g.focus({ preventScroll: true });
        g.setPointerCapture(e.pointerId);
        pointer = e.pointerId; origin = e.clientX; moved = false;
        g.classList.add("drag");
      });
      g.addEventListener("pointermove", (e) => {
        if (!e.isTrusted || pointer !== e.pointerId || !g.hasPointerCapture(pointer)) return;
        if (!moved && e.clientX === origin) return;
        moved = true;
        latest = e.clientX;
        if (!frame) frame = requestAnimationFrame(paint);
      });
      g.addEventListener("pointerup", (e) => { if (e.isTrusted) finish(e, true); });
      for (const name of ["pointercancel", "lostpointercapture"]) {
        g.addEventListener(name, (e) => { if (e.isTrusted) finish(e, false); });
      }
      window.addEventListener("blur", () => finish(null, false));
      g.addEventListener("keydown", (e) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const delta = e.key === "ArrowLeft" ? -1 : 1;
        if (sideResize) {
          const max = sideLimit(innerWidth);
          panel.width = limit(
            e.key === "Home" ? 180 : e.key === "End" ? max :
              Math.min(panel.width, max) + delta * (e.shiftKey ? 36 : 12),
            180, max,
          );
        } else
          panel.ratio = limit(
            e.key === "Home"
              ? 0.2
              : e.key === "End"
                ? 0.8
                : panel.ratio + (panel.secondarySide==="left"?1:-1) * delta * (e.shiftKey ? 0.1 : 0.025),
            0.2,
            0.8,
          );
        layout();
        record();
      });
    }
    grip(sideGrip, true);
    grip(splitGrip, false);
    new ResizeObserver(() => {
      if (panel.open && !tree.hidden) paintTree(true);
    }).observe(tree);
  }
  async function view(v) {
    if (!panel.open || !ws?.activeId) return;
    panel.view = v;
    panel.filter = "";
    filter.value = "";
    panel.selected.clear();
    panel.cursor = -1;
    await rebuild(true);
    tree.focus({ preventScroll: true });
    record();
  }
  function explorerSettings(data,legacy="az") {
    const orders=new Map();
    for(const [dir,names] of data?.orders||[])
      orders.set(dir,new Map(names.map((name,i)=>[name,i])));
    return {
      revision:data?.revision||null,styles:new Map(data?.styles||[]),orders,
      fileSort:data?.fileSort||legacy,folderSort:data?.folderSort||legacy,baseSort:data?.baseSort||legacy,
      groups:data?.groups||"folders",
    };
  }
  async function loadExplorer(reset=false) {
    if(reset)explorer=explorerSettings(null,panel.sort);
    if(!ws.getExplorer)return;
    const token=++explorerRequest,root=ws.activeId,source=epoch;
    try{
      const data=await ws.getExplorer();
      if(token===explorerRequest&&ws.activeId===root&&source===epoch&&clean())
        explorer=explorerSettings(data,panel.sort);
    }catch(e){
      if(token===explorerRequest&&source===epoch)
        showMessage("Folder preferences could not be loaded. "+errorMessage(e));
    }
  }
  async function saveExplorer(request) {
    ensureWorkspace();
    if(!ws.updateExplorer)throw Error("Reload the extension to change folder preferences.");
    const root=ws.activeId,source=epoch;
    const data=await ws.updateExplorer(request);
    if(root!==ws.activeId||source!==epoch||!clean())throw Object.assign(Error(),{code:"CANCELLED"});
    ++explorerRequest;
    explorer=explorerSettings(data,panel.sort);
  }
  async function updateExplorerView(request,focusPath) {
    await saveExplorer(request);
    if(panel.view==="pinned"&&request.op==="pin"&&!request.pinned&&![...explorer.styles.values()].some(v=>v.pinned))
      return reveal(focusPath);
    await rebuild();
    const i=panel.rows.findIndex(e=>e.path===focusPath);
    if(i>=0){panel.anchor=i;setCursor(i);}
  }
  async function sortOptions() {
    return exclusive(async()=>{
      ensureWorkspace();
      const top=sortButton.getBoundingClientRect().bottom+5;
      const next=await dialog("Sort files and folders",(card,end)=>{
        card.classList.add("sort-options");
        card.parentElement.classList.add("sort-surface");
        card.parentElement.style.setProperty("--sort-top",top+"px");
        function field(title,values,current) {
          const label=node("label","sort-option",title),select=node("select");
          for(const [value,text] of values){
            const option=node("option","",text);
            option.value=value;select.append(option);
          }
          select.value=current;label.append(select);card.append(label);return select;
        }
        const folders=field("Folders",folderSorts,explorer.folderSort);
        folders.setAttribute("autofocus","");
        const files=field("Files",fileSorts,explorer.fileSort);
        const groups=field("Group",[["folders","Folders first"],["files","Files first"]],explorer.groups);
        const branch=parent(panel.rows[panel.cursor]?.path||"");
        const clear=node("input");
        if(!panel.filter&&explorer.orders.has(branch)){
          const label=node("label","row sort-clear");
          label.title="Clear custom order in "+(branch?"/"+branch:ws.activeName+" (root)");
          clear.type="checkbox";
          label.append(clear,node("span","clip",label.title));card.append(label);
        }
        const buttons=node("div","buttons");
        buttons.append(btn("Reset",()=>{folders.value=files.value="az";groups.value="folders";clear.checked=false;}),
          node("span","grow"),btn("Cancel",()=>end(null)),
          btn("Apply",()=>end({op:"sort",folderSort:folders.value,fileSort:files.value,groups:groups.value,
            clearOrder:clear.checked?branch:null,revision:explorer.revision}),{cls:"primary"}));
        card.append(buttons);
      });
      if(next)await updateExplorerView(next,panel.rows[panel.cursor]?.path);
    });
  }
  const visibleFile = (e) =>
    e?.kind === "directory" ||
    (e?.kind === "file" && /\.excalidraw$/i.test(e.name));
  async function listing(dir) {
    if (!panel.cache.has(dir)) {
      const source = epoch, request=lookupSeq;
      const res = await (ws.listEntries ? ws.listEntries(dir) : ws.list(dir));
      if (source !== epoch || request!==lookupSeq) return [];
      panel.cache.set(dir, res.filter(e => e?.kind === "file" || e?.kind === "directory"));
    }
    return panel.cache.get(dir);
  }
  const needsFileStats=()=>["newest","oldest","largest","smallest"].includes(explorer.fileSort);
  const fileFacts=new WeakMap();
  // A save invalidates one cached fact, never an entire workspace. Rank
  // changes are cosmetic and must never block or fail an open/autosave.
  async function refreshFileRank(path,saved=false){
    if(saved){
      const entry=panel.cache.get(parent(path))?.find(e=>e.path===path);
      if(entry)fileFacts.delete(entry);
    }
    if(!panel.open||panel.view!=="files"||panel.filter||drag||
      (saved?!needsFileStats():explorer.fileSort!=="recent")||!panel.rows.some(e=>e.path===path))return;
    const source=epoch;
    await rebuild();
    if(source===epoch&&panel.rows[panel.cursor]?.path===path&&panel.selected.has(path))setCursor(panel.cursor);
  }
  // Follow the swatch strip, with custom shades between neighboring hues,
  // neutrals at the end and untouched folders last.
  function folderHue(color) {
    if(!color)return 362;
    const rgb=parseInt(color.slice(1),16),r=rgb>>16,g=(rgb>>8)&255,b=rgb&255;
    const max=Math.max(r,g,b),span=max-Math.min(r,g,b);
    if(!span)return 361;
    const sector=max===r?(g-b)/span:max===g?(b-r)/span+2:(r-g)/span+4;
    return (sector*60+375)%360;
  }
  async function sorted(entries,signal,branch) {
    if(needsFileStats()&&ws.fileStats){
      const missing=entries.filter(e=>e.kind==="file"&&!fileFacts.has(e));
      for(let i=0;i<missing.length;i+=384){
        if(signal.aborted)return [];
        const batch=missing.slice(i,i+384);
        let facts;
        try{facts=await ws.fileStats(batch.map(e=>e.path),signal);}
        catch(e){
          if(signal.aborted||e.name==="AbortError"||e.code==="CANCELLED")return [];
          // Optional stats must not prevent opening the workspace. Unknown
          // sizes/dates sort last; a refresh retries the failed batch.
          facts=[];
          showMessage("Some file details are unavailable. Refresh files to try again.");
        }
        if(signal.aborted)return [];
        const map=new Map(facts.map(f=>[f.path,f]));
        for(const entry of batch)fileFacts.set(entry,map.get(entry.path)||{});
      }
    }
    const {fileSort,groups}=explorer;
    const manual=explorer.folderSort==="manual";
    const order=manual?explorer.orders.get(branch):null;
    // Dragging in one directory must not flip untouched siblings elsewhere
    // from Z-A (or their color or icon groups) back to alphabetical order.
    const folderSort=manual?explorer.baseSort:explorer.folderSort;
    const recent=fileSort==="recent"?new Map(panel.recent.map((p,i)=>[p,i])):null;
    const compareName=(a,b)=>sorter.compare(a.name,b.name)||(a.path<b.path?-1:a.path>b.path?1:0);
    const rank=(map,id)=>map?.get(id)??Number.MAX_SAFE_INTEGER;
    const extension=e=>e.name.match(/\.[^.]+$/)?.[0]||"";
    function compareFile(a,b) {
      if(fileSort==="type")return sorter.compare(extension(a),extension(b));
      if(fileSort==="recent")return rank(recent,a.path)-rank(recent,b.path);
      if(!needsFileStats())return 0;
      const key=fileSort==="largest"||fileSort==="smallest"?"size":"modified";
      const x=fileFacts.get(a)?.[key],y=fileFacts.get(b)?.[key];
      if(x==null||y==null)return Number(x==null)-Number(y==null);
      return fileSort==="largest"||fileSort==="newest"?y-x:x-y;
    }
    const group=e=>e.kind==="directory"?folderStyle(e.path).pinned?0:groups==="folders"?1:2:groups==="files"?1:2;
    return entries.slice().sort((a,b)=>{
      const difference=group(a)-group(b);
      if(difference)return difference;
      if(a.kind==="file")return compareFile(a,b)||(fileSort==="za"?-1:1)*compareName(a,b);
      if(order){
        const offset=rank(order,a.name)-rank(order,b.name);
        if(offset)return offset;
      }
      if(folderSort==="color"||folderSort==="icon"){
        const x=folderStyle(a.path),y=folderStyle(b.path);
        const delta=folderSort==="color"?folderHue(x.color||x.highlight)-folderHue(y.color||y.highlight):
          sorter.compare(glyphs.get(x.icon),glyphs.get(y.icon));
        if(delta)return delta;
      }
      return (folderSort==="za"?-1:1)*compareName(a,b);
    });
  }
  async function rebuild(reset = false) {
    const seq = ++lookupSeq,
      source = epoch;
    const rows = [];
    if (dirSearch) dirSearch.abort();
    dirSearch = new AbortController();
    const signal=dirSearch.signal;
    if (ws?.activeId && permission === "granted") {
      if (panel.filter && panel.view === "files") {
        let found;
        try {
          found = await (ws.searchEntries || ws.search).call(ws, panel.filter, {
            limit: 750,
            signal: dirSearch.signal,
          });
        } catch (e) {
          if (e.name === "AbortError" || e.code === "CANCELLED") return;
          throw e;
        }
        for (const e of await sorted(found.filter(e => e?.kind === "file" || e?.kind === "directory"),signal))
          rows.push({ ...e, depth: 0, hint: parent(e.path) });
      } else if (panel.view !== "files") {
        const entries =
          panel.view === "pinned" ? [...explorer.styles].filter(([,v])=>v.pinned).map(([p])=>p) :
          panel.view === "recent"
            ? panel.recent
            : panel.view === "templates"
              ? panel.templates
              : panel.favs;
        for (const p of entries) {
          if (
            panel.filter &&
            !p.toLocaleLowerCase().includes(panel.filter.toLocaleLowerCase())
          )
            continue;
          // Favorites can include folders whose names end in a file suffix, or
          // files without a suffix. Resolve metadata only, never file contents.
          let entry;
          for(const group of panel.cache.values()) { entry=group.find(e=>e.path===p); if(entry)break; }
          if(!entry && ws.entryInfo) {
            try { entry=await ws.entryInfo(p); } catch(e){ if(e.code==="NOT_FOUND"||e.code==="WRONG_KIND")continue; throw e; }
            if(seq!==lookupSeq || source!==epoch)return;
          }
          if(panel.view==="pinned"&&entry?.kind!=="directory")continue;
          rows.push({...(entry || {path:p,name:base(p),kind:/\.(excalidraw|pdf)$/i.test(p)?"file":"directory"}),depth:0,hint:parent(p)});
        }
      } else {
        async function branch(dir, depth) {
          const entries = await listing(dir);
          if (seq !== lookupSeq || source !== epoch) return;
          for (const e of await sorted(entries,signal,dir)) {
            if(signal.aborted)return;
            rows.push({ ...e, depth });
            if (e.kind === "directory" && panel.folds.has(e.path))
              await branch(e.path, depth + 1);
          }
        }
        await branch("", 0);
      }
    }
    if (seq !== lookupSeq || source !== epoch) return;
    const cursor=panel.rows[panel.cursor]?.path,anchor=panel.rows[panel.anchor]?.path;
    panel.rows = rows;
    if (reset) {
      panel.cursor = rows.length ? 0 : -1;
      panel.anchor = panel.cursor;
      tree.scrollTop = 0;
    } else {
      const current=rows.findIndex(r=>r.path===cursor);
      panel.cursor=current>=0?current:Math.min(rows.length-1,Math.max(0,panel.cursor));
      panel.anchor=rows.findIndex(r=>r.path===anchor);
    }
    const names = new Set(rows.map((r) => r.path));
    for (const p of panel.selected) if (!names.has(p)) panel.selected.delete(p);
    tree.setAttribute(
      "aria-label",
      panel.view === "files"
        ? "Files"
        : panel.view[0].toUpperCase() + panel.view.slice(1),
    );
    paintTree();
    renderNav();
  }
  function renderNav() {
    if (!sidebarTitle) return;
    sidebarTitle.textContent = ws?.activeName || "Choose folder";
    sortButton.disabled=panel.view!=="files"||permission!=="granted";
    sortButton.title=panel.view==="files"?"Sort files and folders":"Switch to Files to sort";
    for (const b of nav.children){
      b.setAttribute("aria-pressed", String(b.dataset.view === panel.view));
      if(b.dataset.view==="pinned")b.hidden=panel.view!=="pinned"&&![...explorer.styles.values()].some(v=>v.pinned);
    }
  }
  // Restrict all custom ink to the fixed glyph set and six-digit sRGB. A
  // very light/dark swatch still needs to read on the opposite theme.
  const folderTones=new Map();
  function paintFolder(el,style) {
    function ink(name,hex){
      const custom=typeof hex==="string"&&/^#[\da-f]{6}$/i.test(hex);
      el.classList.toggle("has-"+name,custom);
      if(!custom)return;
      let tones=folderTones.get(hex);
      if(!tones){
        tones=["light","dark"].map(mode=>{
          const dark=mode==="dark",base=dark?"#1f1e23":"#fbfafc";
          return A?.tones&&A.contrast(hex,base)<4?A.tones(hex,dark).strong:hex;
        });
        if(folderTones.size>255)folderTones.clear();
        folderTones.set(hex,tones);
      }
      el.style.setProperty("--"+name+"-light",tones[0]);
      el.style.setProperty("--"+name+"-dark",tones[1]);
    }
    ink("folder-color",style.color);
    ink("folder-highlight",style.highlight);
  }
  let renderedTree = null;
  function treeRow(i) {
    const e = panel.rows[i],
      dir = e.kind === "directory",
      r = node("div", "item");
    rowObj.set(r, { entry: e, index: i });
    r.id = domId(e.path);
    r.setAttribute("role", "treeitem");
    r.setAttribute("aria-level", e.depth + 1);
    r.setAttribute("aria-selected", String(panel.selected.has(e.path)));
    r.classList.toggle(
      "focused",
      tree === sh.activeElement && i === panel.cursor,
    );
    r.classList.toggle(
      "current",
      pdf?.path === e.path || Object.values(panes).some((p) => p.path === e.path),
    );
    r.setAttribute("aria-current",String(panes[panel.active]?.path===e.path));
    r.draggable = canManage(e)||fileType(e)==="pdf";
    const indent=5+Math.min(15,e.depth)*13;
    r.style.paddingLeft="min("+indent+"px,max(5px,100% - 133px))";
    const expanded=panel.view==="files"&&!panel.filter&&panel.folds.has(e.path);
    if (dir) r.setAttribute("aria-expanded", String(expanded));
    const arrow = node("span", "arrow");
    if (dir) arrow.append(ico(expanded ? "down" : "right"));
    const name = node("span", "clip name", dir ? e.name : label(e.path));
    name.title = e.path;
    const look=dir?folderStyle(e.path):null;
    r.append(arrow, ico(dir ? look.icon : fileType(e) === "board" ? "board" : "file"), name);
    if(dir){
      paintFolder(r,look);
      if(panel.view==="files"&&!panel.filter){
        r.setAttribute("aria-keyshortcuts","Alt+ArrowUp Alt+ArrowDown");
        r.title="Drag between folders to reorder, or use Alt + ↑ / ↓.";
      }
      r.setAttribute("aria-description",[
        look.pinned?"Pinned folder":"Folder",
        look.icon!=="folder"?glyphs.get(look.icon)+" icon":"",
        look.color,look.highlight?"Highlight "+look.highlight:"",
      ].filter(Boolean).join(". "));
    }
    if (e.hint) r.append(node("small", "clip muted", e.hint));
    if(look?.pinned){
      const mark=node("span","folder-pin");
      mark.title="Pinned folder";
      mark.append(ico("pin"));r.append(mark);
    }
    if (panel.favs.includes(e.path)) {
      const s = node("span", "star");
      s.append(ico("star"));
      r.append(s);
    }
    return r;
  }
  function rowSpacer() {
    const el = node("div");
    el.setAttribute("aria-hidden", "true");
    return el;
  }
  function paintTree(geometryOnly = false) {
    if (!tree) return;
    if (!geometryOnly) syncPrivateDrop();
    const rows = panel.rows, n = rows.length, rowH = 30;
    if (!n) {
      if (geometryOnly && renderedTree?.rows === rows) return;
      const text = permission !== "granted" && ws?.activeId ? "Reconnect your folder to open files." :
        panel.filter ? "No matching files." : panel.view === "files" ?
        "Drop files here, or create a whiteboard." : panel.view==="pinned"?"No pinned folders.":"No " + panel.view + " yet.";
      renderedTree = {rows, start:0, end:0};
      tree.replaceChildren(node("div", "empty", text));
      tree.removeAttribute("aria-activedescendant");
      return;
    }
    const start = limit(Math.floor(tree.scrollTop / rowH) - 6, 0, n - 1);
    const end = Math.min(n, start + Math.ceil((tree.clientHeight || 450) / rowH) + 15);
    let w = renderedTree;
    const reuse = geometryOnly && w?.rows === rows && w.start < end && start < w.end;
    if (reuse && start === w.start && end === w.end) return;
    if (!reuse) {
      w = {rows, nodes:new Map(), top:rowSpacer(), bottom:rowSpacer()};
      const fragment = document.createDocumentFragment();
      fragment.append(w.top);
      for (let i = start; i < end; i++) {
        const el = treeRow(i);
        w.nodes.set(i, el); fragment.append(el);
      }
      fragment.append(w.bottom); tree.replaceChildren(fragment);
      renderedTree = w;
    } else {
      // Preserve the DOM and hit targets for all rows still on screen. Newly
      // visible entries alone need SVGs, labels, bindings and drag attributes.
      for (const [i, el] of w.nodes) {
        if (i < start || i >= end) { el.remove(); w.nodes.delete(i); }
      }
      for (let i = w.start - 1; i >= start; i--) {
        const el = treeRow(i);
        w.nodes.set(i, el); w.top.after(el);
      }
      for (let i = w.end; i < end; i++) {
        const el = treeRow(i);
        w.nodes.set(i, el); w.bottom.before(el);
      }
    }
    w.top.style.height = start * rowH + "px";
    w.bottom.style.height = (n - end) * rowH + "px";
    w.start = start; w.end = end;
    if (panel.cursor >= start && panel.cursor < end)
      tree.setAttribute("aria-activedescendant", domId(rows[panel.cursor].path));
    else tree.removeAttribute("aria-activedescendant");
  }
  function treeIndicators() {
    if (!tree) return;
    syncPrivateDrop();
    let live = false;
    for (const r of tree.querySelectorAll(".item")) {
      const x = rowObj.get(r);
      if (!x) continue;
      const p = x.entry.path;
      r.setAttribute("aria-selected", String(panel.selected.has(p)));
      r.classList.toggle(
        "current",
        pdf?.path === p || Object.values(panes).some((q) => q.path === p),
      );
      r.setAttribute("aria-current",String(panes[panel.active]?.path===p));
      const cursor = x.index === panel.cursor;
      r.classList.toggle("focused", tree === sh.activeElement && cursor);
      if (cursor) {
        tree.setAttribute("aria-activedescendant", r.id);
        live = true;
      }
    }
    if (!live) tree.removeAttribute("aria-activedescendant");
  }
  function followBoard(path) {
    // Explorer multi-selection is intentional until an open or explicit pane
    // switch. After that, tab, selection, scroll position and drop target agree.
    panel.selected=new Set(path?[path]:[]);
    const i=panel.rows.findIndex(r=>r.path===path);
    panel.anchor=i;
    if(i>=0)setCursor(i);
    else {panel.cursor=-1;treeIndicators();}
    // A top tab may point into a collapsed folder. Expose its ancestors only
    // in the normal Files tree; do not clear a user's search or Favorites view.
    if(path && i<0 && panel.view==="files" && !panel.filter) {
      for(let d=parent(path);d;d=parent(d))panel.folds.add(d);
      const e=epoch,target=panes[panel.active];
      void perform(async()=>{
        await rebuild();
        if(epoch!==e||panes[panel.active]!==target||target.path!==path||!panel.selected.has(path))return;
        const j=panel.rows.findIndex(r=>r.path===path);
        if(j>=0){panel.anchor=j;setCursor(j);}
      });
    }
  }
  function setCursor(i, select = false) {
    panel.cursor = limit(i, 0, panel.rows.length - 1);
    if (!panel.rows.length) return;
    if (select) panel.selected = new Set([panel.rows[panel.cursor].path]);
    const y = panel.cursor * 30;
    if (y < tree.scrollTop) tree.scrollTop = y;
    else if (y + 30 > tree.scrollTop + tree.clientHeight)
      tree.scrollTop = y + 30 - tree.clientHeight;
    if (sh.getElementById(domId(panel.rows[panel.cursor].path)))
      treeIndicators();
    else paintTree();
  }
  function selectRow(i, shift, add) {
    const r = panel.rows[i];
    if (!r) return;
    if (shift && panel.anchor >= 0) {
      if (!add) panel.selected.clear();
      for (const x of panel.rows.slice(
        Math.min(i, panel.anchor),
        Math.max(i, panel.anchor) + 1,
      ))
        panel.selected.add(x.path);
    } else if (add) {
      if (panel.selected.has(r.path)) panel.selected.delete(r.path);
      else panel.selected.add(r.path);
      panel.anchor = i;
    } else {
      panel.selected = new Set([r.path]);
      panel.anchor = i;
    }
    setCursor(i);
  }
  async function expand(path) {
    if (panel.folds.has(path)) panel.folds.delete(path);
    else panel.folds.add(path);
    await rebuild();
    record();
  }
  // Drop intent is calculated independently on dragover and drop. Only a
  // trusted drag started in this exact shell can move a workspace item. The
  // OS drag payload carries a constant, never a folder name or path.
  let dragMark=null,dragHint=null;
  function resetDropFeedback() {
    if(dragMark){
      delete dragMark.dataset.drop;dragMark.style.removeProperty("--line-start");
      dragMark=null;
    }
    dragHint?.remove();dragHint=null;
  }
  function clearExplorerDrag() {
    drag=null;resetDropFeedback();
  }
  function dropIntent(ev,root) {
    if(!drag||!clean()||!panel.open||!panel.side||modal||popup||opBusy||
      permission!=="granted"||drag.root!==ws.activeId||drag.epoch!==epoch||
      drag.rows!==panel.rows||drag.view!==panel.view||drag.filter!==panel.filter)return null;
    const {paths,folders}=drag;
    const row=root?null:ev.target.closest(".item"),target=row&&rowObj.get(row),entry=target?.entry;
    const blocked=text=>({blocked:true,text});
    if(row&&!entry)return null;
    if(!root&&!entry){
      // Blank space below the final item goes to root. The narrow padding
      // beside every row (or a spacer while scrolling) is not a destination.
      const treeTop=tree.getBoundingClientRect().top;
      if(ev.clientY-treeTop+tree.scrollTop<panel.rows.length*30)return null;
    }
    const inFiles=panel.view==="files"&&!panel.filter;
    if(entry?.kind==="directory"&&folders&&inFiles){
      const {top,height}=row.getBoundingClientRect(),fraction=(ev.clientY-top)/height;
      if(fraction<.27||fraction>.73){
        const edge=fraction<.27?"before":"after",to=parent(entry.path);
        if(paths.includes(entry.path))return blocked("Already here");
        if(paths.some(p=>within(to,p)))return blocked("A folder can’t go inside itself");
        const same=paths.every(p=>parent(p)===to);
        if(!same&&paths.length!==1)return blocked("Move one folder at a time between parents");
        if(paths.some(p=>folderStyle(p).pinned!==folderStyle(entry.path).pinned))
          return blocked("Pinned folders stay together at the top");
        let marker=row;
        if(edge==="after"&&panel.rows[target.index+1]?.depth>entry.depth){
          let i=target.index;
          while(renderedTree?.nodes.has(i+1)&&panel.rows[i+1].depth>entry.depth)i++;
          const tail=renderedTree.nodes.get(i);
          if(tail&&tail.getBoundingClientRect().bottom<=tree.getBoundingClientRect().bottom)marker=tail;
        }
        const action=same?"Reorder":"Move to /"+to+",";
        return {to,anchor:entry.path,edge,marker,same,indent:parseFloat(getComputedStyle(row).paddingLeft),
          text:action+" "+edge+" “"+entry.name+"”"};
      }
    }
    const to=!entry?"":entry.kind==="directory"?entry.path:parent(entry.path);
    if(paths.some(p=>within(to,p)))return blocked("A folder can’t go inside itself");
    if(paths.every(p=>parent(p)===to))return blocked("Already in this folder");
    return {to,marker:row||side.querySelector(".side-head"),edge:"into",
      text:"Move into "+(to?"/"+to:ws.activeName+" (root)")};
  }
  function showDropFeedback(intent,ev) {
    if(!intent){resetDropFeedback();return;}
    if(dragMark!==intent.marker||dragHint?.textContent!==intent.text)resetDropFeedback();
    if(intent.marker){
      dragMark=intent.marker;
      dragMark.dataset.drop=intent.edge;
      if(Number.isFinite(intent.indent))dragMark.style.setProperty("--line-start",intent.indent+6+"px");
    }
    if(!dragHint){
      dragHint=node("div","explorer-drop-hint"+(intent.blocked?" blocked":""),intent.text);
      dragHint.setAttribute("role","status");sh.append(dragHint);
    }
    const left=side.getBoundingClientRect().right+8,wide=left+dragHint.offsetWidth<innerWidth;
    dragHint.style.left=(wide?left:Math.max(4,innerWidth-dragHint.offsetWidth-6))+"px";
    dragHint.style.top=limit(ev.clientY+(wide?-14:ev.clientY>innerHeight/2?-dragHint.offsetHeight-28:28),
      4,innerHeight-dragHint.offsetHeight-6)+"px";
  }
  function connectExplorerDrop(element,root) {
    const internal=ev=>ev.isTrusted&&drag&&Array.from(ev.dataTransfer?.types||[]).includes("application/x-exr-workspace");
    element.addEventListener("dragover",ev=>{
      if(!internal(ev))return;
      ev.preventDefault();ev.stopPropagation();
      const intent=dropIntent(ev,root);
      ev.dataTransfer.dropEffect=intent&&!intent.blocked?"move":"none";
      showDropFeedback(intent,ev);
    });
    element.addEventListener("dragleave",ev=>{
      if(drag&&!element.contains(ev.relatedTarget))resetDropFeedback();
    });
    element.addEventListener("drop",ev=>{
      if(!internal(ev))return;
      ev.preventDefault();ev.stopImmediatePropagation();
      const {paths}=drag,intent=dropIntent(ev,root);
      clearExplorerDrag();
      if(!intent||intent.blocked)return;
      tree.focus({preventScroll:true});
      void perform(()=>exclusive(async()=>{
        if(intent.same)return reorderFolders(paths,intent.anchor,intent.edge);
        const placement=intent.anchor?folderOrder(paths,intent.anchor,intent.edge):null;
        await confirmMove(paths,intent.to,placement);
      }));
    });
  }
  function folderOrder(paths,anchor,edge) {
    const dir=parent(anchor),moving=new Set(paths);
    const siblings=panel.rows.filter(e=>e.kind==="directory"&&parent(e.path)===dir);
    const names=siblings.filter(e=>!moving.has(e.path)).map(e=>e.name);
    const insert=names.indexOf(base(anchor));
    if(insert<0)throw Error("The destination changed. Refresh files and try again.");
    const group=paths.length===1?[base(paths[0])]:siblings.filter(e=>moving.has(e.path)).map(e=>e.name);
    names.splice(insert+(edge==="after"?1:0),0,...group);
    return {dir,names,revision:explorer.revision,edge,anchor};
  }
  async function reorderFolders(paths,anchor,edge) {
    const {dir,names,revision}=folderOrder(paths,anchor,edge);
    await updateExplorerView({op:"order",dir,names,revision},paths[0]);
    showMessage("Custom folder order saved.");
  }
  function stepFolder(entry,step) {
    return exclusive(async()=>{
      const p=entry.path,dir=parent(p),pinned=folderStyle(p).pinned;
      const group=panel.rows.filter(e=>e.kind==="directory"&&parent(e.path)===dir&&folderStyle(e.path).pinned===pinned);
      const sibling=group[group.indexOf(entry)+step];
      if(!sibling){showMessage(step<0?"Already first in this group.":"Already last in this group.");return;}
      selectRow(panel.cursor,false,false);
      await reorderFolders([p],sibling.path,step<0?"before":"after");
    });
  }
  function activate(e) {
    if (e.kind === "directory") {
      if (panel.view !== "files" || panel.filter) return reveal(e.path);
      return expand(e.path);
    }
    if (fileType(e) === "pdf") return openPdf(e.path);
    if (fileType(e) !== "board") return showMessage("This file is stored in your workspace. Only whiteboards and PDFs open here.");
    return panel.view === "templates" ? createBoard(e.path) : openDoc(e.path);
  }
  async function reveal(path) {
    panel.view = "files";
    panel.filter = filter.value = "";
    let d = path;
    while (d) {
      panel.folds.add(d);
      d = parent(d);
    }
    await rebuild();
    const i = panel.rows.findIndex((x) => x.path === path);
    if (i >= 0) selectRow(i, false, false);
    record();
  }
  function treeKey(ev) {
    if (!ev.isTrusted) return;
    const r = panel.rows[panel.cursor],
      k = ev.key;
    if(ev.altKey&&!ev.shiftKey&&!ev.ctrlKey&&!ev.metaKey&&r?.kind==="directory"&&
      panel.view==="files"&&!panel.filter&&["ArrowDown","ArrowUp"].includes(k)){
      ev.preventDefault();
      void perform(()=>stepFolder(r,k==="ArrowUp"?-1:1));return;
    }
    if (
      k === "ArrowDown" ||
      k === "ArrowUp" ||
      k === "Home" ||
      k === "End" ||
      k === "PageUp" ||
      k === "PageDown"
    ) {
      ev.preventDefault();
      if (!panel.rows.length) return;
      const n =
        k === "Home"
          ? 0
          : k === "End"
            ? panel.rows.length - 1
            : limit(
                panel.cursor +
                  (k === "ArrowUp"
                    ? -1
                    : k === "ArrowDown"
                      ? 1
                      : (k === "PageUp" ? -1 : 1) *
                        Math.max(1, Math.floor(tree.clientHeight / 30))),
                0,
                panel.rows.length - 1,
              );
      selectRow(n, ev.shiftKey, ev.metaKey || ev.ctrlKey);
    } else if (k === "ArrowRight" && r) {
      ev.preventDefault();
      if (r.kind === "directory" && (!panel.folds.has(r.path)||panel.filter||panel.view!=="files"))
        void perform(() => activate(r));
      else if (
        r.kind === "directory" &&
        panel.rows[panel.cursor + 1]?.depth > r.depth
      )
        selectRow(panel.cursor + 1, false, false);
    } else if (k === "ArrowLeft" && r) {
      ev.preventDefault();
      if (r.kind === "directory" && panel.folds.has(r.path)&&!panel.filter&&panel.view==="files")
        void perform(() => expand(r.path));
      else {
        const i = panel.rows.findIndex((x) => x.path === parent(r.path));
        if (i >= 0) selectRow(i, false, false);
      }
    } else if (k === "Enter" && r) {
      ev.preventDefault();
      void perform(() => activate(r));
    } else if (k === " " && r) {
      ev.preventDefault();
      selectRow(panel.cursor, false, true);
    } else if ((k === "ContextMenu" || (k === "F10" && ev.shiftKey)) && r) {
      ev.preventDefault();
      if (!panel.selected.size) selectRow(panel.cursor, false, false);
      fileMenu(tree, null, r.path);
    } else if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === "a") {
      ev.preventDefault();
      panel.selected = new Set(panel.rows.map((x) => x.path));
      paintTree();
    } else if (
      k === "F2" &&
      r &&
      K.commands().some((c) => c.id === "app.rename" && c.binding === "F2")
    ) {
      ev.preventDefault();
      void perform(() => renameEntry(r.path));
    } else if ((k === "Delete" || k === "Backspace") && r) {
      ev.preventDefault();
      void perform(() => removeEntries(chosen()));
    } else if (k === "Escape") {
      ev.preventDefault();
      panel.selected.clear();
      paintTree();
      E.focus(panel.active);
    }
  }
  // Per-board camera poses are private workspace UI state, not properties of
  // a drawing. Store its scene-space centre and zoom, so opening it in a
  // differently sized pane still shows the same point. Bound both key count
  // and serialized size; no selection, elements, images or absolute paths.
  let cameras=new Map(),cameraTimer=0,cameraFirst=0,cameraLast=0;
  const cameraLimit=128,cameraCharLimit=32768;
  const cameraPath=p=>typeof p==="string"&&p.length<=4096&&/\.excalidraw$/i.test(p)&&
    !p.startsWith("/")&&!p.split("/").some(part=>!part||part==="."||part==="..");
  const validPose=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&
    Math.abs(v[0])<=1e12&&Math.abs(v[1])<=1e12&&v[2]>=.1&&v[2]<=30;
  function setCamera(path,pose,touch){
    const prev=cameras.get(path);
    if(prev&&prev[0]===pose[0]&&prev[1]===pose[1]&&prev[2]===pose[2]) {
      if(touch){cameras.delete(path);cameras.set(path,prev);}
      return false;
    }
    cameras.delete(path);cameras.set(path,pose);
    if(cameras.size>cameraLimit)cameras.delete(cameras.keys().next().value);
    return true;
  }
  function cameraRows(){
    let chars=0;const rows=[];
    for(const row of [...cameras].reverse()){
      chars+=JSON.stringify(row).length+1;
      if(chars>cameraCharLimit)break;
      rows.push(row);
    }
    return rows.reverse();
  }
  function stopCameraTimer(){
    if(cameraTimer)clearTimeout(cameraTimer);
    cameraTimer=cameraFirst=cameraLast=0;
  }
  function queueCameraRecord(){
    // No storage traffic at frame rate: write after 400 ms of quiet, or at
    // most once every two seconds during sustained panning.
    cameraLast=performance.now();if(cameraTimer)return;
    cameraFirst=cameraLast;
    const due=()=>{const now=performance.now(),left=Math.min(400-(now-cameraLast),2000-(now-cameraFirst));
      if(left>1){cameraTimer=setTimeout(due,left);return;}
      stopCameraTimer();if(panel.open&&clean()&&ws?.activeId)record();
    };cameraTimer=setTimeout(due,400);
  }
  function rememberCamera(p,view,touch=false){
    if(!p?.cameraToken||p.cameraToken!==view?.cameraToken||!p.path)return false;
    const {width,height,scrollX,scrollY,zoom}=view;
    if(![width,height,scrollX,scrollY,zoom].every(Number.isFinite)||width<=0||height<=0||zoom<=0)return false;
    const pose=[width/(2*zoom)-scrollX,height/(2*zoom)-scrollY,zoom];
    return validPose(pose)&&setCamera(p.path,pose,touch);
  }
  function onCameraView({pane,view}){
    const p=panes[pane];
    // Selection changes may update the affordance, never trigger a disk read.
    if(pane==="primary"&&sourceButton)
      sourceButton.hidden=!(p?.path && !panel.split && ws?.getCropSource && globalThis.RevBoardCrop?.selected(view));
    if(p&&!p.loading&&panel.open&&clean()&&ws?.activeId&&rememberCamera(p,view))queueCameraRecord();
  }
  async function snapshotCamera(id){
    const p=panes[id],workspace=ws?.activeId,gen=epoch;
    if(!workspace||!p?.cameraToken||p.loading||!panel.open||!clean())return;
    // A camera preference can never block saving, recovering, or closing a file.
    try{const v=await E.getView(id);
      if(ws?.activeId===workspace&&epoch===gen&&panes[id]===p&&clean())rememberCamera(p,v,true);
    }catch{}
  }
  async function loadLinkedScene(id,file,path){
    const p=panes[id],token=crypto.randomUUID(),camera=cameras.get(path)||null;
    const result=await E.loadScene(id,file,{token,camera});
    void paper?.apply(id);
    // This readback samples the outgoing camera in the renderer at the
    // exact moment of replacement. No last-frame pan can fall between two
    // independent RPCs, and a failed load cannot reassign the old board.
    rememberCamera(p,result?.previous,true);
    p.path=path;p.cameraToken=token;p.soloOutline=null;
    rememberCamera(p,result?.current,true);
  }
  function record() {
    stopCameraTimer();
    if (!ws?.activeId) return;
    const id = ws.activeId;
    const state = {
      _activityAt:lastActivityAt,
      cameras:cameraRows(),
      tabs: [...panel.tabs],
      pins: [...panel.pins],
      favs: [...panel.favs],
      recent: [...panel.recent],
      templates: [...panel.templates],
      folds: [...panel.folds],
      side: panel.side,
      width: panel.width,
      ratio: panel.ratio,
      secondarySide: panel.secondarySide,
      split: pendingResume ? pendingResume.split : panel.split,
      active: pendingResume ? pendingResume.active : panel.active,
      primary: panes.primary.path || pendingResume?.primary || null,
      secondary: panes.secondary.path || pendingResume?.secondary || null,
      sort: panel.sort,
      view: panel.view,
    };
    // Call now so the public storage facade captures the correct workspace ID.
    sessionWrite = sessionWrite
      .catch(() => {})
      .then(() => {
        if (ws.activeId === id) return ws.setUiSession ? ws.setUiSession(state) : ws.setMeta("workspace-ui-v1", state);
      })
      .catch((e) =>
        showMessage("Could not remember this session: " + errorMessage(e)),
      );
  }
  async function persistNow() {
    record();
    await sessionWrite;
  }
  async function readSavedSession() {
    const s = ws.getUiSession ? await ws.getUiSession() : await ws.getMeta("workspace-ui-v1", {}),
      paths = (k) =>
        Array.isArray(s?.[k])
          ? uniq(
              s[k].filter(
                (v) =>
                  typeof v === "string" &&
                  v &&
                  !v.startsWith("/") &&
                  !v.split("/").includes(".."),
              ),
            )
          : [];
    for (const k of ["tabs", "pins", "favs", "recent", "templates"])
      panel[k] = paths(k);
    cameras=new Map();stopCameraTimer();
    if(Array.isArray(s?.cameras))for(const row of s.cameras.slice(-cameraLimit)){
      if(Array.isArray(row)&&row.length===2&&cameraPath(row[0])&&validPose(row[1]))
        setCamera(row[0],[...row[1]],true);
    }
    panel.folds = new Set(paths("folds"));
    panel.side = s?.side ?? innerWidth > 650;
    panel.width = limit(+s?.width || 264, 180, 480);
    panel.ratio = limit(+s?.ratio || 0.5, 0.2, 0.8);
    panel.secondarySide=s?.secondarySide==="left"?"left":"right";
    panel.sort = s?.sort === "za" ? "za" : "az";
    await loadExplorer(true);
    panel.view = ["files", "recent", "templates", "favorites","pinned"].includes(s?.view)
      ? s.view
      : "files";
    panel.session = s || {};
    lastActivityAt=Number.isFinite(s?._activityAt)?s._activityAt:0;
  }
  function renderTabs() {
    if (!barTabs) return;
    if(previousSearchView&&!panel.tabs.includes(previousSearchView.path))setSearchReturn(null);
    const frag = document.createDocumentFragment();
    for (const path of panel.tabs) {
      const t = node("div", "tab");
      const name = label(path);
      const b = btn(name, () => openDoc(path), {
        icon: panel.pins.includes(path) ? "pin" : "board",
      });
      b.setAttribute("role", "tab");
      b.title = path;
      const cl = btn("Close " + name, () => closeTab(path), {
        icon: "close",
        short: true,
        cls: "close",
      });
      t.append(b, cl);
      t.draggable = true;
      t.addEventListener("dragstart", (ev) => {
        if (!ev.isTrusted) return;
        tabDrag = path;
        armSplitDrag(path,"application/x-exr-tab");
        ev.dataTransfer.setData("application/x-exr-tab", "tab");
        ev.dataTransfer.effectAllowed = "move";
      });
      t.addEventListener("dragover", (ev) => {
        if (tabDrag) ev.preventDefault();
      });
      t.addEventListener("drop", (ev) => {
        if (!ev.isTrusted || !tabDrag) return;
        ev.preventDefault();
        reorder(tabDrag, panel.tabs.indexOf(path));
        tabDrag = null;
      });
      t.addEventListener("dragend", () => (tabDrag = null));
      const tm = () =>
        menu(t, [
          [
            panel.pins.includes(path) ? "Unpin tab" : "Pin tab",
            () => toggleFlag("pins", path),
            { icon: "pin" },
          ],
          ["Move tab left", () => reorder(path, panel.tabs.indexOf(path) - 1)],
          ["Move tab right", () => reorder(path, panel.tabs.indexOf(path) + 1)],
          ["Rename", () => renameEntry(path)],
          ["Open in other pane", () => toggleSplit(path)],
          ["Close tab", () => closeTab(path)],
        ]);
      t.addEventListener("contextmenu", (e) => {
        if (e.isTrusted) {
          e.preventDefault();
          tm();
        }
      });
      b.addEventListener("keydown", (e) => {
        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
          e.preventDefault();
          tm();
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          const bs = [...barTabs.querySelectorAll("[role=tab]")],
            i = bs.indexOf(b);
          bs[
            (i + (e.key === "ArrowLeft" ? -1 : 1) + bs.length) % bs.length
          ]?.focus();
        }
      });
      frag.append(t);
    }
    barTabs.replaceChildren(frag);
    updateTabHighlight();
  }
  let revealTabFrame = 0, lastRevealedTab = null;
  function updateTabHighlight() {
    if (!barTabs) return;
    const current = panes[panel.active].path;
    // Keep existing buttons through a highlight-only change so mouse up or
    // keyboard focus isn't lost while startup has just opened a board.
    let activeTab = null;
    for (const tab of barTabs.children) {
      const b = tab.firstElementChild;
      const selected = String(current === b.title);
      if (selected === "true") activeTab = tab;
      tab.setAttribute("aria-current", selected);
      b.setAttribute("aria-selected", selected);
    }
    if (activeTab !== lastRevealedTab) {
      lastRevealedTab = activeTab;
      if (revealTabFrame) cancelAnimationFrame(revealTabFrame);
      revealTabFrame = 0;
      if (activeTab) revealTabFrame = requestAnimationFrame(() => {
        revealTabFrame = 0;
        if (bar.hidden || activeTab.parentNode !== barTabs) return;
        const left = activeTab.offsetLeft, right = left + activeTab.offsetWidth;
        const x = barTabs.scrollLeft, width = barTabs.clientWidth;
        if (left < x || activeTab.offsetWidth > width) barTabs.scrollLeft = left;
        else if (right > x + width) barTabs.scrollLeft = right - width;
      });
    }
    status();
  }
  function reorder(path, index) {
    const a = panel.tabs,
      i = a.indexOf(path);
    if (i < 0) return;
    const to = limit(index, 0, a.length - 1);
    if (to === i) return;
    a.splice(i, 1);
    a.splice(to, 0, path);
    renderTabs();
    record();
  }
  function toggleFlag(key, path) {
    if (!path) return;
    const set = new Set(panel[key]);
    set.has(path) ? set.delete(path) : set.add(path);
    panel[key] = [...set];
    if (key === "pins") {
      panel.tabs = [
        ...panel.tabs.filter((x) => set.has(x)),
        ...panel.tabs.filter((x) => !set.has(x)),
      ];
      renderTabs();
    }
    void perform(() => rebuild());
    record();
  }
  function markActive(id) {
    if (
      !["primary", "secondary"].includes(id) ||
      (id === "secondary" && !panel.split)
    )
      return;
    if (panel.active !== id) {
      // Cancel geometry work still computing for the pane the user left.
      if(E.allowed()){
        void E.command(panel.active,{type:"cancelOrganize"}).catch(()=>{});
        void E.command(panel.active,{type:"cancelOptimize"}).catch(()=>{});
        void E.command(panel.active,{type:"stopViewport",cameraToken:panes[panel.active].cameraToken}).catch(()=>{});
      }
      panel.active = id;
      if(!pendingResume)lastActivityAt=Date.now();
      followBoard(panes[id].path);
      updateTabHighlight();
      paintTree();
      record();
    }
  }
  const other = (id) => (id === "primary" ? "secondary" : "primary");
  function cancelTimer(p) {
    clearTimeout(p.timer);
    p.timer = 0;
    p.dirtyWake = null;
  }
  async function checkpointDraft(p, path, scene, n, revision) {
    if (!ws.keepDraft || p.path !== path) return;
    const wsId = ws.activeId,
      after = p.draftSerial
        .catch(() => {})
        .then(async () => {
          if (p.path !== path || ws.activeId !== wsId || n < p.lastDraftEdit)
            return;
          const receipt = await ws.keepDraft(path, scene, revision);
          if (ws.activeId === wsId && p.path === path) {
            p.draftToken = receipt.token;
            p.lastDraftEdit = n;
          }
        });
    p.draftSerial = after;
    await after;
  }
  async function clearCheckpoint(p, path) {
    await p.draftSerial.catch(() => {});
    const token = p.draftToken;
    if (token && ws.clearDraft) {
      try {
        await ws.clearDraft(path, token);
        if (p.draftToken === token) {
          p.draftToken = null;
          p.lastDraftEdit = -1;
        }
      } catch {
        /* Redundant draft remains recoverable. */
      }
    }
  }
  async function preserveDirty(id) {
    const p = panes[id],
      path = p.path,
      n = p.edited, revision = p.revision, workspace = ws?.activeId, opened = epoch;
    if (
      !clean() ||
      !path ||
      p.loading ||
      n === p.saved ||
      p.lastDraftEdit === n
    )
      return;
    const scene=await E.getScene(id);
    if(panes[id]!==p||epoch!==opened||ws?.activeId!==workspace||p.path!==path||p.loading||p.revision!==revision||!clean())return;
    await checkpointDraft(p,path,scene,n,revision);
  }
  // Debounce short bursts, but don't postpone a continuously edited drawing
  // forever. Keep at most one timer and one background snapshot per pane.
  const saveQuietMs=650, saveMaxWaitMs=5000;
  function scheduleAutosave(id, delay=saveQuietMs) {
    const p=panes[id], now=performance.now(), path=p.path, workspace=ws?.activeId, opened=epoch;
    if(!path||!workspace||p.loading||!panel.open||!clean())return;
    let wake=p.dirtyWake;
    if(!wake||wake.path!==path||wake.workspace!==workspace||wake.opened!==opened){
      cancelTimer(p);
      p.dirtyWake=wake={path,workspace,opened,deadline:now+saveMaxWaitMs};
    }
    const due=Math.min(now+delay,wake.deadline);
    // A completed save/draft will arm the pending wake if edits arrived during I/O.
    if(p.saving||p.timedDraft){wake.due=due;return;}
    if(p.timer&&wake.due===due)return;
    clearTimeout(p.timer);wake.due=due;
    const timer=setTimeout(()=>{
      if(p.timer!==timer||p.dirtyWake!==wake)return;
      cancelTimer(p);
      if(panes[id]!==p||epoch!==opened||ws?.activeId!==workspace||p.path!==path||p.loading||!panel.open||!clean()||p.edited===p.saved)return;
      if(p.conflict||p.error||p.replaced){
        p.timedDraft=true;
        void perform(()=>preserveDirty(id)).finally(()=>{
          p.timedDraft=false;
          if(panes[id]===p&&epoch===opened&&ws?.activeId===workspace&&p.path===path&&p.dirtyWake)scheduleAutosave(id);
        });
      }else void perform(()=>flush(id,true));
    },Math.max(0,due-now));
    p.timer=timer;
  }
  // Primary commands originate in the isolated keyboard handler, not a
  // page message. Remember only the IDs returned by a submitted outline.
  // A pasted drawing, a subsequent load or a nonempty file cannot opt in.
  function rememberOutline(id,receipt,tool) {
    const p=panes[id],ids=receipt?.ids;
    if(id!=="primary"||!p?.path||p.loading||p.replaced||p.conflict||p.error||
      !p.cameraToken||p.cameraToken!==receipt.cameraToken||!Array.isArray(ids)||!ids.length||ids.length>360||
      !ids.every(x=>typeof x==="string"&&x.length<=64)||new Set(ids).size!==ids.length)return;
    if(tool==="pasteOutline"&&!p.ids.size&&!receipt.step)p.soloOutline={ids:new Set(ids),until:0};
    else if(tool==="insertStep"&&receipt.step&&p.soloOutline&&ids.length===3&&p.soloOutline.ids.size<=549)
      for(const k of ids)p.soloOutline.ids.add(k);
  }
  async function takeOutlineUndo(id,p) {
    // The secondary renderer is an extension-owned frame. For the host
    // renderer independently require the trusted gesture and known ID set.
    const tag=p.soloOutline,token=p.cameraToken;
    if(!token||!p.ids.size||p.ids.size>552||id!=="secondary"&&
      (!tag||performance.now()>=tag.until||tag.ids.size<p.ids.size||![...p.ids].every(k=>tag.ids.has(k))))return false;
    if(tag)tag.until=0;
    try{
      const ids=await E.command(id,{type:"takeOutlineUndo",cameraToken:token,count:p.ids.size});
      return p.cameraToken===token&&Array.isArray(ids)&&ids.length===p.ids.size&&
        new Set(ids).size===ids.length&&ids.every(k=>p.ids.has(k));
    }catch{return false;}
  }
  function changed(id) {
    const p = panes[id];
    if (!p?.path || p.loading || !clean() || !panel.open) return;
    p.edited++;lastActivityAt=Date.now();
    scheduleAutosave(id);
    status();
  }
  async function flush(id, background=false) {
    const p = panes[id];
    if (p.saving) {
      await p.saving;
      if (p.edited !== p.saved && !p.conflict && !p.error && !p.replaced)
        return flush(id);
      return;
    }
    cancelTimer(p);
    if (!p.path || p.loading) return;
    if (p.conflict || p.error || p.replaced) {
      await preserveDirty(id);
      throw Error("Resolve the save issue before leaving this whiteboard.");
    }
    if (p.edited === p.saved) return;
    if (!clean() || !ws?.activeId)
      throw Error("This workspace is unavailable.");
    const path = p.path,
      wsId = ws.activeId;
    p.saving = (async () => {
      let rounds = 0;
      while (p.path === path && ws.activeId === wsId && p.edited !== p.saved) {
        if (++rounds > 8) break;
        const rev = p.revision,
          n = p.edited,
          scene = await E.getScene(id);
        if (!clean() || ws.activeId !== wsId || p.path !== path)
          throw Error("The active whiteboard changed before saving.");
        // Write-ahead recovery is on the extension origin, not the host website. A full IDB quota must not block a valid disk save.
        let backupError = "";
        try {
          await checkpointDraft(p, path, scene, n, rev);
        } catch (e) {
          backupError = errorMessage(e);
        }
        const nextIDs = new Set(
          (scene.elements || []).filter((e) => !e.isDeleted).map((e) => e.id),
        );
        // Native Open/Import/New can swap every element without changing our linked filename.
        // Pause rather than silently overwriting that file. Also covers wholesale deletion.
        // Undo can return a new workspace file to empty. Only known crop IDs
        // or an exact inverse outline history may take this path. New/Open,
        // deleted originals and unrelated replacements still require review.
        const undoOfCrops = !nextIDs.size && performance.now()<p.cropUndoUntil &&
          p.ids.size>0 && [...p.ids].every(id=>p.cropOnlyIds.has(id));
        const undoOfOutline = !nextIDs.size && !p.allowReplace && !undoOfCrops && await takeOutlineUndo(id,p);
        if (!clean() || ws.activeId !== wsId || p.path !== path)
          throw Error("The active whiteboard changed before saving.");
        if (
          p.ids.size &&
          !p.allowReplace && !undoOfCrops && !undoOfOutline &&
          ![...p.ids].some((id) => nextIDs.has(id))
        ) {
          p.replaced = true;
          throw Object.assign(
            Error(
              "The entire drawing changed. Review the replacement before saving.",
            ),
            { code: "REPLACED" },
          );
        }
        let result;
        try {
          result = await ws.save(path, scene, rev);
        } catch (e) {
          if (backupError)
            showMessage(
              "Neither the file nor its recovery draft could be saved. Keep this tab open.",
            );
          throw e;
        }
        p.revision = result.revision;
        p.saved = n;
        p.ids = nextIDs;
        if([...nextIDs].some(id=>!p.cropOnlyIds.has(id)))p.cropOnlyIds.clear();
        p.cropUndoUntil = 0;
        p.allowReplace = false;
        if (n === p.edited) {
          await clearCheckpoint(p,path);
          // A user may edit an older browser tab without switching its board.
          // Promote this verified save for fresh tabs; reloads keep their own.
          await persistNow();
        }
        if(result.revision!==rev&&ws.activeId===wsId&&p.path===path)
          void perform(()=>refreshFileRank(path,true));
        // A background save writes its single captured revision. If editing
        // continued during it, debounce the newer revision instead of spinning.
        // Explicit saves and board switches still drain edits before proceeding.
        if(background)break;
      }
    })()
      .catch((e) => {
        if (e.code === "CONFLICT" || e.code === "NOT_FOUND") p.conflict = true;
        else if (e.code !== "REPLACED") p.error = errorMessage(e);
        throw e;
      })
      .finally(() => {
        p.saving = null;
        status();
        if(panes[id]===p&&p.path===path&&ws?.activeId===wsId){
          if(p.edited===p.saved)cancelTimer(p);
          else if(p.dirtyWake||(!p.conflict&&!p.error&&!p.replaced))
            scheduleAutosave(id,background?saveQuietMs:250);
        }
      });
    status();
    await p.saving;
  }
  async function protect(ids = ["primary", "secondary"]) {
    for (const id of ids) {
      const p = panes[id];
      if (!p.path) continue;
      await flush(id);
      if (p.conflict || p.error || p.edited !== p.saved)
        throw Error("Save or recover the open whiteboard before continuing.");
    }
  }
  async function protectedOpen(path, id, automatic = false) {
    const opened = await lockEditors(() => openLocked(path, id, automatic));
    if (opened && !automatic) await E.focus(panel.active);
    return opened;
  }
  function sameDrawing(a,b) {
    // Compare actual content, not key insertion order or file size. Excalidraw
    // may materialize default settings and refresh an image's retrieval time
    // on reload. Do not discard any difference in drawing or image content.
    const eq=(a,b)=>{
      if(a===b)return true;
      if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
      const keys=Object.keys(a);
      return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&eq(a[k],b[k]));
    };
    const active=s=>(s.elements||[]).filter(x=>!x.isDeleted);
    const st=s=>({gridSize:null,gridStep:5,gridModeEnabled:false,viewBackgroundColor:"#ffffff",lockedMultiSelections:{},...s.appState});
    const files=s=>Object.fromEntries(Object.entries(s.files||{}).map(([k,v])=>{const {lastRetrieved,...f}=v;return [k,f];}));
    return eq(active(a),active(b))&&eq(st(a),st(b))&&eq(files(a),files(b));
  }
  async function verifiedRecovery(path,scene) {
    const copy=await ws.saveCopy(path,scene);
    const version=await ws.read(copy.path);
    // A desktop writer could replace even a successfully committed copy
    // between the write receipt and reopening it in this pane.
    if(copy.revision!=null ? version.revision!==copy.revision : JSON.stringify(version.scene)!==JSON.stringify(scene))
      throw Error("The new copy changed on disk. Check it before retrying. No draft was cleared.");
    return {copy,version};
  }
  async function openLocked(path, id, automatic = false, searchRevision = null) {
    ensureWorkspace();
    const p = panes[id];
    if (p.path === path) {
      if(!automatic)lastActivityAt=Date.now();
      markActive(id);followBoard(path);if(!automatic)await persistNow();
      return true;
    }
    if (!automatic && panes[other(id)].path === path) {
      lastActivityAt=Date.now();markActive(other(id));followBoard(path);await persistNow();
      return true;
    }
    const original = ws.activeId,
      source = epoch;
    let file=await ws.read(path);
    if(searchRevision&&file.revision!==searchRevision)throw staleMatch();
    const draft = ws.getDraft ? await ws.getDraft(path) : null;
    let backedUp=false;
    if(draft && automatic && pendingResume?.fromStartup && ws.archiveCanvas){
      // No silent draft disposal even when another program edited the disk
      // version. Archive independently of the rolling write-ahead draft.
      if(draft.revision!==file.revision||!sameDrawing(draft.scene,file.scene)){
        await ws.archiveCanvas(path,draft.scene,"draft");backedUp=true;
      }
      if(!await ws.clearDraft(path,draft.token))throw Error("The recovery draft changed during restore. Retry opening this whiteboard.");
    }else if (draft) {
      if (automatic) {
        showMessage(
          "A recovery draft is available for " +
            base(path) +
            ". Open its tab to review.",
        );
        return false;
      }
      const how = await choice(
        "Recover previous changes?",
        "A local draft of " +
          base(path) +
          " was not confirmed saved. Keep it as a separate whiteboard or open the disk version.",
        [
          ["Cancel", null],
          ["Discard draft and open disk", "discard"],
          ["Open recovered copy", "copy", "primary"],
        ],
      );
      if (!how) return false;
      if (how === "copy") {
        const {copy,version} = await verifiedRecovery(path,draft.scene);
        if (original !== ws.activeId || source !== epoch || !clean()) return false;
        await ws.clearDraft(path, draft.token);
        path = copy.path;file=version;
        panel.cache.clear();
        await rebuild();
      } else if (how === "discard") await ws.clearDraft(path, draft.token);
    }
    if (original !== ws.activeId || source !== epoch) return false;
    await E.ready(id);
    await protect([id]);
    if (id === "primary" && !p.path && (await E.hasUnsavedNativeScene())) {
      const scene = await E.getScene(id);
      if (!sameDrawing(scene, file.scene)) {
        if (automatic && pendingResume?.fromStartup && ws.archiveCanvas) {
          // Preserve, then replace, never merge an unidentified native canvas
          // into the last workspace file. Failure to verify stops the restore.
          await ws.archiveCanvas(path,scene,"native");backedUp=true;
        } else {
          if (automatic) {
            showMessage("Your current canvas was kept. Select a tab to resume.");
            return false;
          }
          const c = await choice(
            "Keep the current drawing?",
            "This Excalidraw canvas is not linked to a workspace file. Save a copy before opening " +
              base(path) +
              ".",
            [
              ["Cancel", null],
              ["Open without saving", "discard"],
              ["Save a copy", "copy", "primary"],
            ],
          );
          if (!c) return false;
          if (c === "copy") {
            const nm = await getName(
              "Save the current drawing",
              "Current drawing",
              "Save",
            );
            if (!nm) return false;
            await ws.createFile(join("", nm), scene);
            panel.cache.clear();
          }
        }
      }
    }
    // A recovery prompt can leave the search result open for a long time.
    if(searchRevision&&await ws.changed(path,file.revision))throw staleMatch();
    if (!clean() || ws.activeId !== original || source !== epoch) return false;
    p.loading = true;
    try {
      await loadLinkedScene(id,file.scene,path);
      p.revision = file.revision;
      p.saved = p.edited = 0;
      p.error = "";
      p.conflict = false;
      p.replaced = false;
      p.allowReplace = false;
      p.ids = new Set(
        (file.scene.elements || [])
          .filter((e) => !e.isDeleted)
          .map((e) => e.id),
      );
      p.initial = false;
      p.draftToken = null;
      p.lastDraftEdit = -1;
      p.cropOnlyIds=new Set();p.cropUndoUntil=0;
      K.clearFocus?.(id);
    } finally {
      p.loading = false;
    }
    const newTab = !panel.tabs.includes(path);
    if (newTab) panel.tabs.push(path);
    if (!automatic) panel.recent = [path, ...panel.recent.filter((x) => x !== path)].slice(
      0,
      100,
    );
    if(!automatic){pendingResume=null;lastActivityAt=Date.now();}
    markActive(id);
    followBoard(path);
    if(!automatic)void perform(()=>refreshFileRank(path));
    if (newTab) renderTabs();
    else updateTabHighlight();
    paintTree();await persistNow();
    if(backedUp)showMessage("Reopened "+base(path)+". Earlier edits are safe under Workspace options → Recover a previous canvas.");
    return true;
  }
  function openDoc(path, pane) {
    if (resumeNavigation && !resumeNavigation.blocked && !modal && panel.open && clean() && permission === "granted") {
      resumeNavigation.next = { path, pane:pane||panel.active, workspace: ws.activeId, epoch };
      return;
    }
    return exclusive(() => protectedOpen(path, pane || panel.active), {fileNavigation:true});
  }
  async function closeTab(path) {
    return exclusive(async () => {
      pdf?.controller?.cancelPointerDrag();
      if (panel.pins.includes(path)) {
        const yes = await choice(
          "Close pinned tab?",
          "Close " + base(path) + " and remove its pin?",
          [
            ["Cancel", false],
            ["Close tab", true, "primary"],
          ],
        );
        if (!yes) return;
      }
      const id = ["primary", "secondary"].find((k) => panes[k].path === path);
      if (id) {
        await protect([id]);
        const next = panel.tabs
          .filter((x) => x !== path && x !== panes[other(id)].path)
          .at(-1);
        if (next) {
          if (!(await protectedOpen(next, id))) return;
        } else if (id === "secondary") {
          await closeSplit();
        } else {
          const p = panes[id];
          await snapshotCamera(id);
          p.loading = true;
          try {
            await E.loadScene(id, blank());
            Object.assign(p, newPane(), { initial: false });
          } finally {
            p.loading = false;
          }
        }
      }
      if(pendingResume && [pendingResume.primary,pendingResume.secondary].includes(path))pendingResume=null;
      lastActivityAt=Date.now();panel.tabs = panel.tabs.filter((x) => x !== path);
      panel.pins = panel.pins.filter((x) => x !== path);
      renderTabs();
      paintTree();
      record();
    });
  }
  async function recover(id) {
    return exclusive(() =>
      lockEditors(async () => {
        const p = panes[id];
        if (!p.path) return;
        const isConflict = p.conflict;
        const locationNote = parent(p.path) ? " If the original folder is missing, a separate copy will go in the workspace root." : "";
        const c =
          p.replaced && !isConflict
            ? await choice(
                "Replace this whiteboard?",
                "Every element on the canvas was removed or replaced. The original file has not been overwritten." + locationNote,
                [
                  ["Cancel", null],
                  ["Open disk version", "disk"],
                  ["Replace after backup", "replace"],
                  ["Save a separate copy", "copy", "primary"],
                ],
              )
            : await choice(
                isConflict ? "File changed on disk" : "Recover unsaved changes",
                (isConflict
                  ? "The disk version was not overwritten. Save your canvas as a separate file, or load the version on disk and discard unsaved canvas changes."
                  : p.error || "This whiteboard has unsaved changes.") + locationNote,
                [
                  ["Cancel", null],
                  ...(isConflict
                    ? [["Load disk version", "disk"]]
                    : [["Retry save", "retry"]]),
                  ["Save a separate copy", "copy", "primary"],
                ],
              );
        if (!c) return;
        if (c === "replace") {
          const orig = await ws.read(p.path);
          if (orig.revision !== p.revision) {
            p.conflict = true;
            status();
            throw Error(
              "The disk file also changed. Review it before continuing.",
            );
          }
          const backup = await ws.saveCopy(p.path, orig.scene);
          panel.cache.clear();
          await rebuild();
          p.replaced = false;
          p.allowReplace = true;
          try {
            await flush(id);
            showMessage("Saved. Original kept as " + base(backup.path) + ".");
          } finally {
            p.allowReplace = false;
          }
          return;
        }
        if (c === "retry") {
          permission = await ws.permission(true);
          if (permission !== "granted")
            throw Error("Folder access was not granted.");
          p.error = "";
          await flush(id);
          return;
        }
        if (c === "copy") {
          const path=p.path,workspace=ws.activeId,opened=epoch,edits=p.edited;
          const stable=()=>clean()&&panel.open&&panes[id]===p&&p.path===path&&p.edited===edits&&ws.activeId===workspace&&epoch===opened;
          const scene=await E.getScene(id);
          if(!stable())throw Error("The canvas changed. Try saving a separate copy again.");
          const {copy,version}=await verifiedRecovery(path,scene);
          await snapshotCamera(id);
          if(!stable())throw Error("A copy was saved at "+copy.path+". The canvas changed and still needs attention.");
          await clearCheckpoint(p,path);
          if(!stable())throw Error("A copy was saved at "+copy.path+". The canvas changed and still needs attention.");
          const pose=cameras.get(p.path);if(pose)setCamera(copy.path,pose,true);
          p.path = copy.path;p.soloOutline=null;
          p.revision = version.revision;
          p.saved = p.edited;
          p.conflict = false;
          p.replaced = false;
          p.ids = new Set(
            (version.scene.elements || [])
              .filter((e) => !e.isDeleted)
              .map((e) => e.id),
          );
          p.error = "";
          if(!panel.tabs.includes(copy.path))panel.tabs.push(copy.path);
          panel.recent=[copy.path,...panel.recent.filter(x=>x!==copy.path)].slice(0,100);
          panel.cache.clear();
          await rebuild();
          followBoard(copy.path);
          showMessage("Saved " + copy.path + (parent(copy.path) ? "." : " in the workspace root."));
        } else {
          const file = await ws.read(p.path);
          await snapshotCamera(id);
          p.loading = true;
          try {
            await loadLinkedScene(id,file.scene,p.path);
            await clearCheckpoint(p, p.path);
            p.revision = file.revision;
            p.saved = p.edited;
            p.conflict = false;
            p.replaced = false;
            p.ids = new Set(
              (file.scene.elements || [])
                .filter((e) => !e.isDeleted)
                .map((e) => e.id),
            );
            p.error = "";
          } finally {
            p.loading = false;
          }
        }
        renderTabs();
        record();
      }),
    );
  }
  let polling = false;
  async function checkDisk() {
    if (
      polling ||
      opBusy ||
      !clean() ||
      !panel.open ||
      !ws?.activeId ||
      document.visibilityState === "hidden"
    )
      return;
    polling = true;
    try {
      const id = ws.activeId;
      const access = await ws.permission(false);
      if(opBusy||id!==ws.activeId)return;
      permission = access;
      if (permission !== "granted") {
        status();
        return;
      }
      for (const [pane, p] of Object.entries(panes)) {
        if (
          !p.path ||
          p.loading ||
          p.saving ||
          p.conflict ||
          p.error ||
          p.saved !== p.edited
        )
          continue;
        const path = p.path,
          rev = p.revision;
        const ext = await ws.changed(path, rev);
        if (
          ext &&
          !opBusy &&
          id === ws.activeId &&
          p.path === path &&
          p.revision === rev &&
          !p.saving
        ) {
          p.conflict = true;
          status();
          if (pane === panel.active)
            showMessage(
              base(path) + " changed on disk. Use Save status to review.",
            );
        }
      }
    } catch (e) {
      if (e.code === "PERMISSION") {
        permission = "prompt";
        status();
      }
    } finally {
      polling = false;
    }
  }
  async function hideShell() {
    await protect();
    await Promise.all(Object.keys(panes).map(snapshotCamera));
    await persistNow();
    if (panel.split) await closeSplit(false);
    stopPdf(false); closePrivateDrop();
    panel.open = false;
    await E.setEnabled(false);
    layout();
    launch.focus();
  }
  function stopPdf(save=true, abortPending=true) {
    if(abortPending && pendingPdf){pendingPdf.abort(); pendingPdf=null;}
    const old=pdf; if(!old)return;
    pdf=null;
    try{old.controller?.close();}finally{old.container.remove(); layout(); status(); treeIndicators(); if(save)record();}
  }
  function viewerAlive(s) {
    return !!s && pdf===s && panel.open && clean() && ws?.activeId===s.wsId && epoch===s.epoch;
  }
  function placeCrop(s, claim, at) {
    return exclusive(async()=>{
      ensureWorkspace();
      if(!viewerAlive(s) || editorLocks || modal || popup) throw Error("Return to the PDF and an editable local board.");
      const p=panes.primary,path=p.path;
      if(p.loading || p.conflict || p.replaced || p.error) throw Error("Resolve the whiteboard's save status before placing this crop.");
      const pinned=()=>viewerAlive(s) && panes.primary===p && p.path===path && panel.active==="primary" &&
        permission==="granted" && !editorLocks && !modal && !popup && !p.loading && !p.conflict && !p.error && !p.replaced;
      // Sample the native viewport at release and verify that it is editable
      // before asking the private renderer for pixel bytes.
      const v=await E.getView("primary"),crop=globalThis.RevBoardCrop,pos=crop.viewportPoint(v,at);
      if(!pinned())throw Error("The destination changed. No crop was placed.");
      const png=await claim();
      if(!png)throw Error("That selection expired. Drag the crop again.");
      if(!pinned())throw Error("The destination changed. No crop was placed.");
      const geometry=crop.geometry(png,pos), dataURL=await crop.pngUrl(png.bytes);
      if(!pinned())throw Error("The destination changed. No crop was placed.");
      const result=await E.command("primary",{type:"insertCrop",...geometry,dataURL});
      if(!pinned())return;
      if(!result?.id)throw Error("The editor did not confirm the image insertion.");
      if(path && (result.priorEmpty || p.cropOnlyIds.size))p.cropOnlyIds.add(result.id);
      if(path)changed("primary"); // do not depend on a future animation frame before a tab switch
      let linked=false;
      if(path&&s.pdfHash&&png.source&&ws.setCropSource){
        try{
          const imageHash=await crop.imageDigest(dataURL);
          if(!pinned())return;
          const {page,box,rotation,zoom}=png.source;
          linked=await ws.setCropSource(path,{id:result.id,fileId:result.fileId,imageHash,
            pdf:s.path,pdfHash:s.pdfHash,page,box,rotation,zoom});
        }catch{ /* A private metadata failure never invalidates an inserted PNG. */ }
      }
      if(!pinned())return;
      await E.focus("primary");
      showMessage(!path?"Crop added to your current canvas. It is not linked to a workspace file.":
        linked?"Crop added. Select it and choose Jump to PDF source to return here.":"Crop added. The local PDF source link could not be saved.");
    });
  }
  function canvasSurface(el) {
    return el instanceof Element && !!el.closest(".excalidraw canvas, .excalidraw .excalidraw__canvas-wrapper") &&
      !el.closest("button,input,textarea,[role=dialog],.App-toolbar,.layer-ui__wrapper");
  }
  function canReceiveCrop() {
    return !!pdf?.controller && viewerAlive(pdf) && !modal && !popup && !editorLocks;
  }
  function armCropTarget(s) {
    if(!viewerAlive(s) || !canReceiveCrop() || opBusy || panel.active!=="primary" || permission!=="granted")return null;
    const p=panes.primary,path=p.path;
    const surface=document.querySelector("body > #root .excalidraw canvas")?.closest(".excalidraw");
    if(!surface||p.loading||p.conflict||p.replaced||p.error)return null;
    return (x,y)=>{
      if(!viewerAlive(s)||!canReceiveCrop()||opBusy||panes.primary!==p||p.path!==path||
        panel.active!=="primary"||permission!=="granted"||p.loading||p.conflict||p.replaced||p.error||!surface.isConnected)return false;
      const hit=document.elementFromPoint(x,y);
      return canvasSurface(hit)&&hit.closest(".excalidraw")===surface;
    };
  }
  function nativeUndoIntent(e) {
    const p=panes.primary;
    if(!e.isTrusted || !clean() || !panel.open || (!p?.cropOnlyIds?.size&&!p?.soloOutline) || !p.path ||
        !(e.target instanceof Element) || !e.target.closest(".excalidraw") ||
        e.target.closest("input,textarea,[contenteditable=true]"))return;
    const undo=e.type==="keydown" ? (e.metaKey||e.ctrlKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==="z" :
      !!e.target.closest('[data-testid="button-undo"]');
    if(undo&&p.cropOnlyIds.size)p.cropUndoUntil=performance.now()+15000;
    if(undo&&p.soloOutline)p.soloOutline.until=performance.now()+15000;
  }
  window.addEventListener("keydown",nativeUndoIntent,true);
  window.addEventListener("click",nativeUndoIntent,true);
  const openPdf=path=>exclusive(()=>openPdfLocked(path));
  async function jumpToCropSource(){
    // Never follow paths supplied by a drawing or an editor message.
    if(!navigator.userActivation?.isActive||!document.hasFocus()||document.hidden)return;
    return exclusive(async()=>{
      ensureWorkspace();
      if(panel.split)throw Error("Close the second whiteboard before opening a PDF. Both boards are unchanged.");
      const crop=globalThis.RevBoardCrop,p=panes.primary,board=p.path,workspace=ws.activeId,opened=epoch;
      const stable=()=>clean()&&panel.open&&!panel.split&&panel.active==="primary"&&
        panes.primary===p&&p.path===board&&!p.loading&&ws.activeId===workspace&&epoch===opened&&permission==="granted";
      if(!board||!stable()||!ws.getCropSource||!crop)throw Error("Select a PDF crop on a workspace whiteboard.");
      const view=await E.getView("primary"),id=crop.selected(view);
      if(!id||!stable())throw Error("Select one image cropped from a PDF in this workspace.");
      const scene=await E.getScene("primary");
      const image=scene.elements.find(e=>!e.isDeleted&&e.type==="image"&&e.id===id);
      const file=image&&Object.hasOwn(scene.files||{},image.fileId)&&scene.files[image.fileId];
      if(!file||file.mimeType!=="image/png")throw Error("Select an intact PDF crop.");
      const imageHash=await crop.imageDigest(file.dataURL);
      if(!stable())return;
      const source=await ws.getCropSource(board,id,image.fileId,imageHash);
      if(!source)throw Error("This image has no matching PDF source in this workspace.");
      const ensureCurrent=async()=>{
        if(!stable())throw Error("The whiteboard changed. Select the crop again.");
        const now=await E.getView("primary");
        if(!stable()||crop.selected(now)!==id||now.sceneGeneration!==view.sceneGeneration)
          throw Error("The selection changed. Select the crop again.");
      };
      await ensureCurrent();
      try{await openPdfLocked(source.pdf,null,{source,ensureCurrent});}
      catch(e){
        if(["NOT_FOUND","WRONG_KIND","INVALID_PDF"].includes(e.code))
          throw Error("The original PDF was moved, removed or replaced. Restore the original file in this workspace.");
        throw e;
      }
    });
  }
  async function openPdfLocked(path,keepBoard=null,jump=null) {
    ensureWorkspace();
    if(!/\.pdf$/i.test(path) || !ws.readPdf || !globalThis.RevPdfPane)throw Error("This version cannot open that PDF.");
    if(!jump&&pdf?.path===path) {pdf.container.querySelector("iframe")?.focus();return;}
    pdf?.controller?.cancelPointerDrag();
    const id=ws.activeId,gen=epoch,ctrl=new AbortController(); pendingPdf=ctrl;
    const live=()=>!ctrl.signal.aborted && clean() && ws.activeId===id && epoch===gen && panel.open;
    let state;
    try{
      const bytes=await ws.readPdf(path,{signal:ctrl.signal});
      if(!live())return;
      // Hash exactly the snapshot being rendered before transferring it.
      // Even a source already open in this tab must match today's bytes.
      const pdfHash=await globalThis.RevBoardCrop?.digest(bytes).catch(()=>null);
      if(!live())return;
      if(jump){
        if(!pdfHash||pdfHash!==jump.source.pdfHash)
          throw Error("The PDF has changed since this image was cropped. The source was not opened.");
        await jump.ensureCurrent();
        if(!live())return;
        if(pdf?.path===path&&pdf.pdfHash===pdfHash&&viewerAlive(pdf)){
          await pdf.controller.revealCrop(jump.source);
          return;
        }
      }
      if(keepBoard&&panel.split&&panes.secondary.path===keepBoard){
        // A PDF always uses the isolated reference renderer. If it replaces
        // the primary side, keep the visible opposite board without duplicating
        // its live editor or bypassing either board’s draft/conflict checks.
        await protect(["primary","secondary"]);
        if(!live())return;
        const priorSide=panel.secondarySide,priorActive=panel.active;
        await closeSplit(false);
        let moved=false;
        try{moved=await protectedOpen(keepBoard,"primary");}
        finally{
          if(!moved&&live()){
            panel.secondarySide=priorSide;panel.split=true;layout();
            try{await E.mountSecondary(split);await E.ready("secondary");await E.secondaryConfig(secondaryCfg());
              if(!await protectedOpen(keepBoard,"secondary",true))throw Error("Select its tab to reopen that board.");
              markActive(priorActive);
            }catch(err){await closeSplit(false);throw err;}
          }
        }
        if(!moved)return;
      }else if(panel.split)await closeSplit(false);
      if(!live())return;
      stopPdf(false,false);
      const container=node("div","pdf-dock"); split.append(container);
      pdf=state={path,pdfHash,wsId:id,epoch:gen,container,controller:null};
      panel.active="primary"; layout(); status(); treeIndicators();
      const controller=await RevPdfPane.mount(container,{
        onClose:()=>{if(viewerAlive(state)){stopPdf(); void perform(()=>E.focus("primary"));}},
        onFocusBoard:()=>{
          if(viewerAlive(state)&&!modal&&!popup&&!editorLocks&&panel.active==="primary"&&!panes.primary.loading)
            void perform(()=>E.focus("primary"));
        },
        onError:e=>{if(viewerAlive(state))showMessage(errorMessage(e));},
        onPointerArm:()=>armCropTarget(state),
        onPointerDrop:({clientX,clientY,take})=>{
          // As a second check, resolve the actual canvas at the trusted release
          // point before the private control channel may request a selected PNG.
          if(!viewerAlive(state) || !canReceiveCrop() || opBusy || typeof take!=="function" ||
              ![clientX,clientY].every(Number.isFinite) ||
              !canvasSurface(document.elementFromPoint(clientX,clientY)))return;
          return placeCrop(state,take,{clientX,clientY});
        },
        onInsert:png=>placeCrop(state,()=>png,null)
      });
      if(!live() || !viewerAlive(state)){controller.close();return;}
      state.controller=controller;
      await controller.open({name:base(path),bytes});
      if(!live() || !viewerAlive(state))return;
      if(jump){
        await jump.ensureCurrent();
        await controller.revealCrop(jump.source);
        if(!live()||!viewerAlive(state))return;
      }
      const i=panel.recent.indexOf(path); if(i>=0) panel.recent.splice(i,1);
      panel.recent.unshift(path); panel.recent.length=Math.min(100,panel.recent.length);
      void perform(()=>refreshFileRank(path));
      record(); treeIndicators();
      if(!panes.primary.path)showMessage("PDF open. Choose a workspace whiteboard to save crops there, or use the current canvas.");
    }catch(e){if(pdf===state)stopPdf(false,false); if(!ctrl.signal.aborted)throw e;}
    finally{if(pendingPdf===ctrl)pendingPdf=null;}
  }
  async function closeSplit(save = true) {
    if (!panel.split) return;
    await protect(["secondary"]);
    await snapshotCamera("secondary");
    cancelTimer(panes.secondary);
    await E.unmountSecondary();
    panes.secondary = newPane();
    panel.split = false;
    panel.active = "primary";
    followBoard(panes.primary.path);
    layout();
    renderTabs();
    if (save) record();
  }
  // The pointer target belongs to the shell, above both rendering processes.
  // Paths live only in this short-lived in-memory gesture, never DataTransfer.
  const splitOverlay=node("div","split-drop-overlay");splitOverlay.hidden=true;
  splitOverlay.setAttribute("aria-hidden","true");let splitDrag=null;
  for(const physical of ["left","right"]){
    const zone=node("div","split-drop-target"),label=node("span","","Open on the "+physical);
    zone.dataset.splitSide=physical;zone.append(label);splitOverlay.append(zone);
    zone.addEventListener("dragover",e=>{
      if(!validSplitDrag(e))return;
      e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect=splitDrag.type==="application/x-exr-reference"?"copy":"move";
      for(const target of splitOverlay.children)target.classList.toggle("over",target===zone);
    });
    zone.addEventListener("drop",e=>{
      if(!validSplitDrag(e))return;
      e.preventDefault();e.stopPropagation();const item=splitDrag;clearSplitDrag();tabDrag=null;clearExplorerDrag();
      void perform(()=>toggleSplit(item.path,physical));
    });
  }
  sh.append(splitOverlay);
  function armSplitDrag(path,type){
    clearSplitDrag();
    if(!panel.open||opBusy||!clean()||!ws.activeId||permission!=="granted")return;
    splitDrag={path,type,ws:ws.activeId,epoch};splitOverlay.hidden=false;
  }
  function clearSplitDrag(){splitDrag=null;splitOverlay.hidden=true;for(const target of splitOverlay.children)target.classList.remove("over");}
  function validSplitDrag(e){return e.isTrusted&&splitDrag&&splitDrag.ws===ws?.activeId&&splitDrag.epoch===epoch&&panel.open&&
    !opBusy&&!modal&&!popup&&clean()&&permission==="granted"&&Array.from(e.dataTransfer?.types||[]).includes(splitDrag.type);}
  window.addEventListener("dragend",clearSplitDrag,true);window.addEventListener("drop",()=>{const item=splitDrag;setTimeout(()=>{if(splitDrag===item)clearSplitDrag();},0);},true);
  window.addEventListener("blur",clearSplitDrag);window.addEventListener("pagehide",clearSplitDrag);
  function faceSecondary(side){panel.secondarySide=side;layout();}
  async function toggleSplit(path,physical) {
    return exclusive(async () => {
      ensureWorkspace();
      if (typeof path !== "string" && pdf) { stopPdf(); await E.focus("primary"); return; }
      if (typeof path !== "string" && panel.split) {
        await closeSplit();
        E.focus("primary");
        return;
      }
      let id = panel.split ? other(panel.active) : "secondary", facing=panel.secondarySide;
      if(physical==="left"||physical==="right"){
        const opposite=physical==="left"?"right":"left",isPdf=/\.pdf$/i.test(path);
        if(isPdf){const keep=panel.split&&physical!==panel.secondarySide?panes.secondary.path:null;await openPdfLocked(path,keep);if(pdf?.path===path){faceSecondary(physical);record();}return;}
        if(panel.split||pdf){
          const existing=panes.primary.path===path?"primary":panel.split&&panes.secondary.path===path?"secondary":null;
          if(existing){
            faceSecondary(existing==="secondary"?physical:opposite);markActive(existing);await E.focus(existing);record();return;
          }
          id=physical===panel.secondarySide?"secondary":"primary";
          if(pdf&&id==="primary"){await protectedOpen(path,id);return;}
        }else if(path===panes.primary.path){
          // Never duplicate a file in two editors. Put the dragged board on
          // the requested side and use a different open tab for the other.
          const alt=panel.tabs.filter(p=>p!==path&&/\.excalidraw$/i.test(p)).at(-1);
          path=alt||await pickPath("Choose the other whiteboard","document",p=>p!==panes.primary.path&&/\.excalidraw$/i.test(p));
          if(!path)return;
          facing=opposite;
        }else facing=physical;
      }
      if (typeof path === "string" && path === panes[other(id)].path) {
        showMessage(
          "The same file can only be open in one pane. Choose a different whiteboard.",
        );
        path = null;
      }
      if (!path)
        path = await pickPath(
          "Open in other pane", "document",
          (p) => p !== panes[other(id)].path,
        );
      if (!path) return;
      if (/\.pdf$/i.test(path))return openPdfLocked(path);
      if(pdf)stopPdf(false);
      if (!panel.split) {
        panel.secondarySide=facing;
        panel.split = true;
        layout();
        try {
          await E.mountSecondary(split);
          await E.ready("secondary");
          await E.secondaryConfig(secondaryCfg());
        } catch (e) {
          try {
            await E.unmountSecondary();
          } catch {}
          panel.split = false;
          layout();
          throw e;
        }
      }
      if (!(await protectedOpen(path, id))) {
        if (!panes.secondary.path) await closeSplit();
        return;
      }
      renderTabs();
      record();
    });
  }
  async function chooseFolder() {
    if (!ws) throw Error("Workspace storage is not ready yet.");
    if (opBusy) return showMessage("Finish the current action first.");
    return exclusive(() =>
      lockEditors(async () => {
        await protect();
        await Promise.all(Object.keys(panes).map(snapshotCamera));
        await persistNow();
        const prev = ws.activeId;
        await ws.pick();
        if (!ws.activeId) return;
        if (prev !== ws.activeId || !panel.open) {
          await activateWorkspace(false);
        } else {
          permission = await ws.permission(false);
          await refresh();
          if(permission==="granted" && pendingResume)await restoreSession();
        }
        workspaces = await ws.workspaces();
        closeModal(true);
      }),
    );
  }
  async function switchWS(id) {
    if (id === ws.activeId) return;
    return exclusive(() =>
      lockEditors(async () => {
        await protect();
        await Promise.all(Object.keys(panes).map(snapshotCamera));
        await persistNow();
        await ws.use(id);
        await activateWorkspace(false);
      }),
    );
  }
  async function reconnect() {
    if (!ws?.activeId) return chooseFolder();
    if(opBusy)return;
    permission = await ws.permission(true);
    if (permission !== "granted") throw Error("Folder access was not granted.");
    panel.cache.clear();
    await loadExplorer();
    await rebuild(true);
    status();
    if(pendingResume && !panes.primary.path)await exclusive(()=>restoreSession(), { duringResume: true });
    else showMessage("Workspace reconnected.");
  }
  async function activateWorkspace(restore) {
    setSearchReturn(null);
    clearExplorerDrag();clearSplitDrag();stopPdf(false); closePrivateDrop();pendingResume=null;
    ++epoch;
    ++lookupSeq;
    for (const p of Object.values(panes)) cancelTimer(p);
    if (panel.split) {
      await E.unmountSecondary();
      panel.split = false;
    }
    panel.active = "primary";
    panes.primary = newPane();
    panes.secondary = newPane();
    panel.cache.clear();
    panel.selected.clear();
    panel.filter = filter.value = "";
    ids.clear();
    idCounter = 0;
    await readSavedSession();
    const previous=panel.session;
    // v0.3 could persist tabs with a null primary after an unsuccessful
    // restore. Recover the most recent *still open* board, never a closed tab.
    const last=panel.tabs.includes(previous.primary)?previous.primary:
      [...panel.recent,...panel.tabs].find(p=>panel.tabs.includes(p) && /\.excalidraw$/i.test(p));
    pendingResume=last?{...previous,primary:last,fromStartup:!!restore}:null;
    permission = await ws.permission(false);
    try {
      await E.setEnabled(true);
    } catch (e) {
      panel.open = false;
      layout();
      throw e;
    }
    panel.open = true;
    settingsChanged();
    void paper?.apply("primary");
    layout();
    renderNav();
    renderTabs();
    await rebuild(true);
    if (permission !== "granted") {
      showMessage("Reconnect your folder to load these whiteboards.");
      return;
    }
    await restoreSession();
  }
  async function restoreSession() {
    if(!pendingResume||!clean()||!ws?.activeId||permission!=="granted")return;
    const s=pendingResume;
    if (s.primary && panel.tabs.includes(s.primary)) {
      // Restore using the final primary viewport rather than framing against
      // the full window and then slicing that camera in half to show a split.
      const wantsSplit=!!(s.split&&s.secondary&&s.secondary!==s.primary&&panel.tabs.includes(s.secondary));
      if(wantsSplit&&!panel.split){panel.split=true;layout();}
      let loaded = false;
      try {
        loaded = await protectedOpen(s.primary, "primary", true);
      } catch (e) {
        showMessage(
          "Could not restore the last whiteboard. " + errorMessage(e),
        );
      }
      if(!loaded&&wantsSplit){panel.split=false;layout();}
      if (loaded && wantsSplit) {
        try {
          await E.mountSecondary(split);
          await E.ready("secondary");
          await E.secondaryConfig(secondaryCfg());
          if(!await protectedOpen(s.secondary, "secondary", true))throw Error("Select its tab to recover it.");
          markActive(s.active === "secondary" ? "secondary" : "primary");
        } catch (e) {
          try {
            await closeSplit(false);
          } catch {}
          showMessage("Could not restore the split view. " + errorMessage(e));
        }
      }
      if(loaded && pendingResume===s){pendingResume=null;await persistNow();}
    }
    status();
  }
  async function refresh() {
    if (!ws?.activeId) return;
    permission = await ws.permission(false);
    panel.cache.clear();
    await loadExplorer();
    await rebuild();
    await checkDisk();
  }
  async function openShell() {
    if (!clean()) return;
    if (!initComplete) {
      showMessage("Workspace is starting…");
      return;
    }
    if (!ws?.activeId) {
      void welcome();
      return;
    }
    await exclusive(() => activateWorkspace(true), { duringResume: true });
  }
  async function workspaceMenu(anchor) {
    workspaces = await ws.workspaces();
    const items = workspaces.map((w) => [
      w.name,
      () => switchWS(w.id),
      { checked: w.id === ws?.activeId, icon: "folder" },
    ]);
    items.push(
      null,
      ["Add workspace folder", chooseFolder, { icon: "plus" }],
      ["Reconnect folder", reconnect, { disabled: !ws?.activeId }],
      ["Refresh files", refresh, { disabled: !ws?.activeId }],
      ["Jump to PDF source",jumpToCropSource,{icon:"source",disabled:!ws?.getCropSource||!panes.primary.path}],
      ["Export drawing", exportDrawing, { icon: "download" }],
      ["Export a copy", exportCopy, { icon: "board" }],
      ["Recover a previous canvas", browseCanvasBackups, { icon:"clock",disabled:!ws?.activeId||!ws.listCanvasBackups }],
      ["Workspace trash", trash, { icon: "trash", disabled: !ws?.activeId }],
      null,
      ["Keyboard shortcuts", () => shortcutDialog(), { icon: "keys" }],
      ["Settings", settings, { icon: "settings" }],
      ["Hide workspace", hideShell],
    );
    menu(anchor, items);
  }
  async function browseCanvasBackups() {
    return exclusive(async()=>{
      ensureWorkspace();
      const root=ws.activeId,gen=epoch,items=await ws.listCanvasBackups();
      if(!items.length){showMessage("No previous canvases to recover.");return;}
      const token=await dialog("Recover a previous canvas",(card,end)=>{
        card.append(node("p","","Save a separate copy in the workspace root. Your open file will not be changed."));
        const list=node("div","list");card.append(list);
        for(const r of items){
          const revision=r.baseRevision?" · based on "+r.baseRevision.split(":").at(-1).slice(0,10):"";
          const detail=new Date(r.time).toLocaleString()+" · "+r.path+revision;
          const row=option(r.reason+" · "+base(r.path),()=>end(r.token),detail,/\.pdf$/i.test(r.path)?"file":"board");
          row.classList.add("recovery-item");
          row.setAttribute("aria-description",detail);
          row.title=detail;list.append(row);
        }
        card.append(btn("Cancel",()=>end(null)));
      });
      if(!token||root!==ws.activeId||gen!==epoch||!clean())return;
      const copy=await ws.recoverCanvas(token);panel.cache.clear();await rebuild();
      showMessage("Recovered "+copy.name+" in the workspace root.");
    });
  }
  const chosen = () =>
    panel.selected.size
      ? [...panel.selected]
      : panel.rows[panel.cursor]
        ? [panel.rows[panel.cursor].path]
        : [];
  const targetDir = () => {
    const ps = chosen();
    if (ps.length === 1) {
      const e = panel.rows.find((r) => r.path === ps[0]);
      if (e) return e.kind === "directory" ? e.path : parent(e.path);
    }
    return "";
  };
  function privateDropPath() {
    if (panel.selected.size>1) return null;
    if (!panel.selected.size) return "";
    const path=[...panel.selected][0],e=panel.rows.find(r=>r.path===path);
    return e?.kind==="directory" ? path : e ? parent(path) : null;
  }
  function closePrivateDrop() {
    dropBox?.close();dropBox=null;
    if(dropDock)dropDock.hidden=true;
  }
  function syncPrivateDrop() {
    if(!dropDock)return;
    if(!panel.open||!panel.side||!clean()||!ws?.activeId||permission!=="granted"||!globalThis.RevWorkspaceDrop){
      closePrivateDrop();return;
    }
    if(!dropBox){
      const workspace=ws.activeId,source=epoch;
      dropDock.hidden=false;
      dropBox=RevWorkspaceDrop.mount(dropDock,{
        dark:host.dataset.theme==="dark",
        permit:(id,dir)=>id===workspace && ws?.activeId===id && epoch===source &&
          panel.open && panel.side && clean() && permission==="granted" && !opBusy && !modal && !popup &&
          privateDropPath()===dir,
        onDone:r=>{
          if(!clean()||!panel.open||ws?.activeId!==workspace||epoch!==source)return;
          if(r.imported){
            panel.cache.clear();
            void perform(()=>rebuild());
          }
          if(r.imported||r.failed||r.skipped||r.error)showMessage(r.imported+" file"+(r.imported===1?"":"s")+" copied"+
            (r.failed ? "; "+r.failed+" failed":"")+(r.skipped ? "; "+r.skipped+" skipped":"")+"."+(r.error?" "+r.error:""));
        },
        onError:e=>showMessage(e)
      });
    }
    const dir=privateDropPath();
    dropBox.scope(dir===null?null:{id:ws.activeId,dir,label:dir?"Into /"+dir:"Into workspace root"});
  }
  function remap(path, to) {
    const transform = (p) =>
      !within(p, path) ? p : to == null ? null : to + p.slice(path.length);
    if(previousSearchView&&within(previousSearchView.path,path)){
      const next=transform(previousSearchView.path);
      setSearchReturn(next?{...previousSearchView,path:next}:null);
    }
    for (const k of ["tabs", "pins", "favs", "recent", "templates"])
      panel[k] = uniq(panel[k].map(transform).filter(Boolean));
    // Move keys with a file or an ancestor directory; trash must forget
    // its camera so a newly created board at the same path starts fresh.
    for(const [from,pose] of [...cameras]){
      if(!within(from,path))continue;cameras.delete(from);
      const next=transform(from);if(next&&cameraPath(next))setCamera(next,pose,true);
    }
    panel.folds = new Set([...panel.folds].map(transform).filter(Boolean));
    panel.selected = new Set(
      [...panel.selected].map(transform).filter(Boolean),
    );
    if(pdf&&within(pdf.path,path)){
      const next=transform(pdf.path),state=pdf;
      if(next && /\.pdf$/i.test(next) && state.controller?.rename){
        state.path=next;
        void state.controller.rename(base(next)).catch(()=>{if(pdf===state)stopPdf(false);});
      }else stopPdf(false);
    }
    if(pendingResume){
      const primary=pendingResume.primary&&transform(pendingResume.primary);
      pendingResume=primary?{...pendingResume,primary,secondary:pendingResume.secondary&&transform(pendingResume.secondary)}:null;
    }
    if (to != null)
      for (const p of Object.values(panes))
        if (p.path && within(p.path, path)) p.path = transform(p.path);
    panel.cache.clear();
    renderTabs();
    // A confirmed rename, move or trash is a user action, not a background
    // camera checkpoint. Durable resume must follow the now-valid paths.
    lastActivityAt=Date.now();
    record();
  }
  function newMenu(anchor, point) {
    menu(
      anchor,
      [
        ["New whiteboard", () => createBoard(), { icon: "board" }],
        ["New folder", () => createFolder(), { icon: "folder" }],
        ["Import whiteboard…", importBoard, { icon: "file" }],
        [
          "From template",
          () => fromTemplate(),
          { disabled: !panel.templates.length, icon: "template" },
        ],
      ],
      point,
    );
  }
  function fileMenu(anchor, point, targetPath) {
    const paths = chosen(),
      one = paths.length === 1 ? paths[0] : null,
      entry = panel.rows.find((r) => r.path === one),
      isFile = entry?.kind === "file";
    const items = [], type=fileType(entry), mutable=manageable(paths);
    const renameTarget=targetPath||one;
    if(renameTarget)items.push(["Rename",()=>renameEntry(renameTarget),{disabled:permission!=="granted"}]);
    if (one && entry) {
      if(type!=="other")items.push([
        type==="pdf" ? "Open PDF beside whiteboard" : isFile ? "Open whiteboard" : "Open folder",
        () => activate(entry),
        { icon: type==="pdf" ? "file" : isFile ? "board" : "folder" },
      ]);
      if (type==="board")
        items.push([
          "Open in other pane",
          () => toggleSplit(one),
          { icon: "split" },
        ]);
      if(type==="folder")items.push(
        ["Customize folder…",()=>renameEntry(one,true),{icon:"palette"}],
        [folderStyle(one).pinned?"Unpin folder":"Pin folder",()=>exclusive(async()=>{
          const pinned=!folderStyle(one).pinned;
          await updateExplorerView({op:"pin",path:one,pinned},one);
          showMessage((pinned?"Pinned ":"Unpinned ")+base(one)+".");
        }),{icon:"pin"}],
      );
      if(type==="folder"&&window.RevBoardSearch?.folder(one))
        items.push(["Search inside boards",()=>searchBoardText(one),{icon:"search"}]);
      if(type==="folder"&&globalThis.RevWorkspaceDrop)items.push(["Import files here",()=>{
        syncPrivateDrop();dropBox?.focus();
      },{icon:"file"}]);
      if(navigator.clipboard?.writeText)items.push(["Copy workspace-relative path",async()=>{
        await navigator.clipboard.writeText(one);showMessage("Copied “"+one+"”.");
      }]);
      items.push(null);
    }
    items.push(
      ["New whiteboard", () => createBoard(), { icon: "plus" }],
      ["New folder", () => createFolder(), { icon: "folder" }],
      null,
    );
    if (one)
      items.push(
        [
          (panel.favs.includes(one) ? "Remove from" : "Add to") + " favorites",
          () => toggleFlag("favs", one),
          { icon: "star" },
        ],
      );
    if (type==="board" && isFile)
      items.push([
        panel.templates.includes(one)
          ? "Remove from templates"
          : "Use as template",
        () => toggleFlag("templates", one),
        { icon: "template" },
      ]);
    items.push(
      ["Duplicate", () => duplicateEntries(paths), { disabled: !mutable }],
      ["Move to…", () => moveDialog(paths), { disabled: !mutable }],
      null,
      [
        "Move to trash",
        () => removeEntries(paths),
        { disabled: !mutable, danger: true, icon: "trash" },
      ],
    );
    menu(anchor, items, point);
  }
  async function createBoard(template) {
    return exclusive(async () => {
      ensureWorkspace();
      const dir = targetDir(),
        n = await getName(
          template ? "New from template" : "New whiteboard",
          template ? label(template) + " copy" : "Untitled",
        );
      if (!n) return;
      const doc = template ? (await ws.read(template)).scene : blank();
      const e = await ws.createFile(join(dir, n), doc);
      panel.cache.clear();
      if (dir) panel.folds.add(dir);
      await rebuild();
      await protectedOpen(e.path, panel.active);
    });
  }
  const MAX_IMPORT_BYTES = 192 * 1024 * 1024;
  async function importBoard() {
    return exclusive(async () => {
      ensureWorkspace();
      const dir = targetDir(),
        workspaceId = ws.activeId;
      const file = await dialog("Import whiteboard", (c, end) => {
        const wrap = node("label", "field");
        const picker = node("input", "board-picker");
        picker.type = "file";
        picker.accept = ".excalidraw";
        picker.setAttribute("autofocus", "");
        wrap.append(node("span", "grow", "Excalidraw file"), picker);
        c.append(wrap);
        const actions = node("div", "buttons");
        const next = btn("Continue", () => end(picker.files[0]), {
          cls: "primary",
        });
        next.disabled = true;
        picker.addEventListener("change", (ev) => {
          if (ev.isTrusted) next.disabled = !picker.files?.length;
        });
        actions.append(
          btn("Cancel", () => end(null)),
          next,
        );
        c.append(actions);
      });
      if (!file || !clean() || workspaceId !== ws.activeId) return;
      if (!/\.excalidraw$/i.test(file.name) || file.size > MAX_IMPORT_BYTES)
        throw Error("Choose a .excalidraw file no larger than 192 MiB.");
      let board;
      try {
        board = JSON.parse(await file.text());
      } catch {
        throw Error("This is not a readable .excalidraw file.");
      }
      if (
        board?.type !== "excalidraw" ||
        ![1, 2].includes(board.version) ||
        !Array.isArray(board.elements)
      )
        throw Error("Choose a standard .excalidraw drawing (version 1 or 2).");
      if (!clean() || workspaceId !== ws.activeId) return;
      let suggestion = label(file.name).slice(0, 140) || "Imported whiteboard";
      while (clean() && workspaceId === ws.activeId) {
        const name = await getName(
          "Save imported copy",
          suggestion,
          "Save copy",
        );
        if (!name || !clean() || workspaceId !== ws.activeId) return;
        let entry;
        try {
          // Exclusive creation: an existing name is never replaced by an import.
          entry = await ws.createFile(join(dir, name), board);
        } catch (e) {
          if (e.code !== "EXISTS") throw e;
          showMessage(errorMessage(e));
          suggestion = label(name).slice(0, 140) + " copy";
          continue;
        }
        panel.cache.clear();
        if (dir) panel.folds.add(dir);
        await rebuild();
        if (!(await protectedOpen(entry.path, panel.active)))
          showMessage(
            "Imported " + entry.name + " without changing your current canvas.",
          );
        return;
      }
    });
  }
  async function exportDrawing() {
    return exclusive(async () => {
      const id = panel.active, pane = panes[id], path = pane?.path, workspace = ws?.activeId, opened = epoch;
      // Capture identity before the first await, including for the split editor.
      const valid = () => clean() && panel.open && opened === epoch && panel.active === id &&
        ws?.activeId === workspace && panes[id] === pane && pane.path === path && !pane.loading && !pane.replaced &&
        !pendingPdf && (id !== "secondary" || (panel.split && !pdf));
      if (!pane || !valid()) throw Error("Open an editable workspace drawing before exporting.");
      const stem = (path ? label(path) : "Untitled") || "Untitled";
      return RevExportUI.open({
        sh, dialog, node, btn, stem, valid, notify:showMessage, scene:() => E.getScene(id),
        loadPrefs:() => gstore("exr.visualExport.v1"), savePrefs:v => gstore("exr.visualExport.v1",v),
      });
    });
  }
  async function exportCopy() {
    return exclusive(() =>
      lockEditors(async () => {
        if (!clean() || !panel.open)
          throw Error("Open a private workspace canvas first.");
        const id=panel.active,p=panes[id],path=p.path,edits=p.edited,workspace=ws?.activeId,opened=epoch;
        // A download takes a stable snapshot only. It never acknowledges a
        // save, changes a file binding or consumes a conflict checkpoint.
        if (p.loading || p.saving) throw Error("Wait for the current file operation to finish.");
        const board = await E.getScene(id);
        if (!clean() || !panel.open || epoch!==opened || ws?.activeId!==workspace || panel.active!==id ||
            panes[id]!==p || p.path!==path || p.edited!==edits || p.loading || p.saving)
          throw Error("The canvas changed before export. Try again.");
        const name = p.path ? base(p.path) : "Untitled.excalidraw";
        const blob = new Blob([JSON.stringify(board)], {
          type: "application/octet-stream",
        });
        if (blob.size > MAX_IMPORT_BYTES)
          throw Error("This board exceeds the 192 MiB safety limit.");
        const url = URL.createObjectURL(blob),
          a = node("a");
        a.href = url;
        a.download = name;
        a.hidden = true;
        // Inside the closed shell; no directory paths or object URL exposed to site DOM.
        sh.append(a);
        try {
          a.click();
        } finally {
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
        }
        showMessage("Download requested: " + name + (p.conflict||p.replaced||p.error ? ". The save issue still needs attention." : ""));
      }),
    );
  }
  function folderNameError(name) {
    if(!name.trim())return "Enter a folder name.";
    if(/^\./.test(name)||/[.\s]$/.test(name))return "Use a visible name without a trailing space or period.";
    if(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name))
      return "Remove path separators or reserved characters.";
    if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))
      return "Choose a name that isn’t reserved by the operating system.";
    if(new TextEncoder().encode(name).length>255)return "Use a shorter folder name.";
    return "";
  }
  async function folderPicker(dir,path,customize) {
    // A collapsed parent might not have been loaded yet. Check live names
    // for immediate feedback; the worker still rechecks before any writes.
    const root=ws.activeId,source=epoch;
    const entries=await (ws.listEntries||ws.list).call(ws,dir);
    if(!clean()||source!==epoch||root!==ws.activeId)return null;
    const siblings=new Set(entries.filter(e=>e.path!==path).map(e=>e.name.normalize("NFC")));
    const initial=path?folderStyle(path):defaultFolder;
    const look={...initial},exists=n=>siblings.has(n.normalize("NFC"));
    let start=path?base(path):"New folder";
    for(let i=2;!path&&exists(start);i++)start="New folder "+i;
    const title=path?customize?"Customize folder":"Rename":"New folder";
    return dialog(title,(card,end)=>{
      card.classList.add("folder-picker");
      const form=node("form"),preview=node("label","folder-name"),
        name=node("input","namebox"),mark=node("span","folder-glyph");
      name.type="text";name.autocomplete="off";name.spellcheck=false;
      name.required=true;name.maxLength=255;name.value=start;
      name.setAttribute("aria-label","Name");name.setAttribute("autofocus","");
      preview.title="Edit folder name";
      preview.append(mark,name,ico("pencil"));
      const parentPath=node("div","folder-location clip",ws.activeName+(dir?" / "+dir.split("/").join(" / "):""));
      parentPath.title=parentPath.textContent;
      const buttons=node("div","buttons"),submit=node("button","primary"),
        error=node("div","folder-error");
      error.id="folder-error";error.setAttribute("role","status");
      name.setAttribute("aria-describedby",error.id);
      submit.type="submit";
      buttons.append(btn("Cancel",()=>end(null)),submit);
      form.append(preview,parentPath);
      function refreshPreview(){
        paintFolder(preview,look);
        mark.replaceChildren(ico(look.icon));
        const rename=path&&name.value!==start;
        const message=path&&!rename?"":folderNameError(name.value)||
          (exists(name.value)?"That name is already in use here.":"");
        error.textContent=message;
        name.setAttribute("aria-invalid",String(!!message));
        name.setCustomValidity(message);
        submit.textContent=!path?"Create":rename&&customize?"Rename and save":customize?"Save":"Rename";
      }
      // Exactly one Tab stop in each swatch strip. Arrow keys change the
      // preview only. Nothing is persisted until native form submission.
      function strip(title,values,columns,draw,change) {
        const group=node("div","folder-strip");
        group.setAttribute("role","radiogroup");group.setAttribute("aria-label",title);
        group.style.setProperty("--columns",columns);
        const choices=values.map(([value,label])=>{
          const choice=btn(label,()=>change(value),{short:true});
          choice.setAttribute("role","radio");
          draw(choice,value);group.append(choice);return choice;
        });
        function sync(value) {
          const selected=values.findIndex(([v])=>v===value);
          choices.forEach((b,i)=>{
            b.tabIndex=i===Math.max(0,selected)?0:-1;
            b.setAttribute("aria-checked",String(i===selected));
          });
        }
        group.addEventListener("keydown",e=>{
          if(!e.isTrusted)return;
          const i=choices.indexOf(sh.activeElement);
          const vertical=choices.length===columns?1:columns;
          const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-vertical,ArrowDown:vertical}[e.key];
          if(i<0||(!step&&e.key!=="Home"&&e.key!=="End"))return;
          e.preventDefault();
          const j=e.key==="Home"?0:e.key==="End"?choices.length-1:(i+step+choices.length)%choices.length;
          change(values[j][0]);choices[j].focus();
        });
        form.append(group);return sync;
      }
      const iconHead=node("div","row folder-label");
      const reset=btn("Reset style",()=>{
        look.icon="folder";iconsChecked(look.icon);
        color("");highlight("");refreshPreview();
      });
      iconHead.append(node("span","grow","Icon"),reset);form.append(iconHead);
      const iconsChecked=strip("Folder icon",[...glyphs],8,
        (b,icon)=>b.append(ico(icon)),value=>{look.icon=value;iconsChecked(value);refreshPreview();});
      iconsChecked(look.icon);
      const colors=[["#d54b52","Red"],["#db7631","Orange"],["#b18a12","Gold"],["#39955d","Green"],
        ["#168d91","Teal"],["#3879d9","Blue"],["#8052ce","Violet"],["#c8488d","Pink"]];
      function colorRow(title,key) {
        const line=node("div","row folder-label"),hex=node("input","folder-hex"),native=node("input");
        native.type="color";native.title="Custom "+title.toLowerCase();
        native.setAttribute("aria-label",native.title);
        hex.type="text";hex.maxLength=7;hex.spellcheck=false;hex.autocomplete="off";
        hex.placeholder=key==="color"?"Default":"None";hex.setAttribute("aria-label",title+" hex");
        line.append(node("span","grow",title),hex,native);form.append(line);
        const choices=[["",key==="color"?"Default icon color":"No highlight"],
          ...colors.map(([value,name])=>[value,title+": "+name])];
        const checked=strip(title,choices,choices.length,(b,value)=>{
          const dot=node("span","swatch");
          if(value)dot.style.backgroundColor=value;
          else dot.classList.add("none");
          b.append(dot);
        },v=>set(v));
        function set(value,typing=false) {
          look[key]=value;
          if(!typing)hex.value=value;
          hex.setCustomValidity("");hex.removeAttribute("aria-invalid");
          native.value=value||"#6965db";
          checked(value);refreshPreview();
        }
        native.addEventListener("input",()=>set(native.value));
        hex.addEventListener("input",()=>{
          const text=hex.value.trim();
          if(text&&!/^#?[0-9a-f]{6}$/i.test(text)){
            hex.setCustomValidity("Use a six-digit hex color, such as #3879d9.");
            hex.setAttribute("aria-invalid","true");
          }else set(text?"#"+text.replace(/^#/,"").toLowerCase():"",true);
        });
        hex.addEventListener("blur",()=>{if(hex.validity.valid)hex.value=look[key];});
        set(look[key]);return set;
      }
      const color=colorRow("Icon color","color"),highlight=colorRow("Highlight","highlight");
      form.append(error,buttons);card.append(form);
      name.addEventListener("input",refreshPreview);
      form.addEventListener("submit",e=>{
        e.preventDefault();
        if(!e.isTrusted)return;
        refreshPreview();
        if(!form.reportValidity())return;
        const changed=["icon","color","highlight"].some(k=>look[k]!==initial[k]);
        end({name:name.value,look,changed});
      });
      queueMicrotask(()=>name.select());
    });
  }
  async function applyFolderLook(path,edit) {
    if(!edit?.changed)return "";
    try{
      const {icon,color,highlight}=edit.look;
      await saveExplorer({op:"style",path,icon,color,highlight});
      return "";
    }catch(e){return " Folder style could not be saved. "+errorMessage(e);}
  }
  async function createFolder() {
    return exclusive(async () => {
      ensureWorkspace();
      const root=ws.activeId,gen=epoch,dir=targetDir();
      const edit=await folderPicker(dir);
      if (!edit||root!==ws.activeId||gen!==epoch||!clean())return;
      const e = await ws.createFolder(join(dir,edit.name));
      if(e.explorerChanged)await loadExplorer();
      const note=await applyFolderLook(e.path,edit);
      panel.cache.clear();
      await reveal(e.path);
      await persistNow();
      showMessage("Created "+e.name+"."+note+(e.explorerStale?" Previous folder settings could not be cleared.":""));
    });
  }
  async function fromTemplate() {
    const p = await selectFrom("Choose a template", panel.templates);
    if (p) await createBoard(p);
  }
  function manageable(paths) {
    const items=paths.length>8?new Map(panel.rows.map(e=>[e.path,e])):null;
    return paths.length>0 && paths.every(p=>{
      const e=items?items.get(p):panel.rows.find(r=>r.path===p);
      // Board-only move/duplicate/trash commands can also start from tabs.
      return e?canManage(e):panel.tabs.includes(p) && /\.excalidraw$/i.test(p);
    });
  }
  function guardManaged(paths) {
    if(!manageable(paths))throw Error("Move, duplicate and trash apply only to whiteboards or folders of whiteboards.");
  }
  async function renameEntry(p,customize=false) {
    if (!p) return;
    return exclusive(async () => {
      ensureWorkspace();
      const root=ws.activeId,gen=epoch,e=panel.rows.find(r=>r.path===p);
      const file=e?.kind==="file"||(!e&&panel.tabs.includes(p));
      const edit=file?null:await folderPicker(parent(p),p,customize);
      let n=file?await getName("Rename",base(p),"Rename","Name",true):edit?.name;
      if(!n||ws.activeId!==root||epoch!==gen||!clean())return;
      if(n===base(p)){
        if(edit?.changed){
          const {icon,color,highlight}=edit.look;
          await updateExplorerView({op:"style",path:p,icon,color,highlight},p);
        }
        return;
      }
      const oldSuffix=file&&base(p).match(/\.[^.]+$/)?.[0],newSuffix=n.match(/\.[^.]+$/)?.[0];
      if(oldSuffix && !/\.excalidraw$/i.test(oldSuffix) && newSuffix && oldSuffix.toLowerCase()!==newSuffix.toLowerCase()){
        if(/\.pdf$/i.test(oldSuffix)&&/^\.\d+$/.test(newSuffix))n+=oldSuffix;
        else {
          n=await choice("Change the file extension?",
            "Renaming to “"+n+"” changes the extension without converting the file. Keep “"+n+oldSuffix+"” to preserve the original type.",
            [["Cancel",null],["Use "+newSuffix,n],["Keep "+oldSuffix,n+oldSuffix,"primary"]]);
          if(!n||ws.activeId!==root||epoch!==gen||!clean())return;
        }
      }
      await lockEditors(async()=>{
        ensureWorkspace();await protect();
        let renamed=null;
        try{
          const result=await (ws.renameEntry||ws.rename).call(ws,p,n,file?"file":"directory");
          if(ws.activeId!==root||epoch!==gen||!clean())return;
          renamed=result.path;remap(p,renamed);
          if(!file)await loadExplorer();
          const note=await applyFolderLook(renamed,edit);
          // Renaming copies bytes exactly. Never rebase a dirty native
          // drawing on an outside writer's different revision.
          await rebaseOpen(result.path);await persistNow();
          showMessage("Renamed to "+result.name+"."+note+(result.cropLinksStale?" Some local PDF source links could not be updated.":"")+
            (result.explorerStale?" Some folder preferences could not be updated.":""));
        } finally {
          panel.cache.clear();await rebuild();
          const active=panes[panel.active].path;
          if(renamed&&active&&within(active,renamed))followBoard(active);
          else if(renamed){
            const i=panel.rows.findIndex(r=>r.path===renamed);
            if(i>=0){panel.anchor=i;setCursor(i);}
          }
        }
      });
    });
  }
  async function rebaseOpen(dst) {
    for (const p of Object.values(panes))
      if (p.path && within(p.path, dst)) {
        try{
          const file = await ws.read(p.path);
          if(file.revision!==p.revision){p.conflict=true;status();}
        }catch(e){p.conflict=true;status();throw e;}
      }
  }
  async function duplicateEntries(paths) {
    if (!paths.length) return;
    guardManaged(paths);
    return exclusive(async () => {
      ensureWorkspace();
      await protect();
      const copies = [];
      let explorerChanged=false,explorerStale=false;
      try {
        for (const p of topPaths(paths)) {
          const copy = await ws.duplicate(p);
          copies.push(copy.path);
          explorerChanged ||= copy.explorerChanged;
          explorerStale ||= copy.explorerStale;
        }
      } finally {
        panel.cache.clear();
        if(explorerChanged)await loadExplorer();
        await rebuild();
      }
      showMessage(
        "Duplicated " +
          copies.length +
          " item" +
          (copies.length === 1 ? "" : "s") + "." +
          (explorerStale?" Previous folder settings could not be cleared.":""),
      );
    });
  }
  async function confirmMove(paths,to,placement=null) {
    ensureWorkspace();guardManaged(paths);
    const selected=topPaths(paths).filter(p=>parent(p)!==to),root=ws.activeId,source=epoch;
    if(!selected.length)return;
    if(selected.some(p=>within(to,p)))throw Error("A folder cannot be moved into itself.");
    const selection=new Set(selected),hasFolder=panel.rows.some(e=>e.kind==="directory"&&selection.has(e.path));
    const title=selected.length===1?(hasFolder?"Move folder?":"Move file?"):"Move "+selected.length+" items?";
    const ok=await dialog(title,(card,end)=>{
      const summary=node("dl","move-summary"),from=node("dd","move-paths");
      for(const p of selected)from.append(node("div","","/"+p));
      summary.append(node("dt","","From"),from,node("dt","","Into"),
        node("dd","",to?"/"+to:ws.activeName+" (root)"));
      if(placement)summary.append(node("dt","","Order"),
        node("dd","",(placement.edge==="before"?"Before ":"After ")+base(placement.anchor)));
      const buttons=node("div","buttons"),cancel=btn("Cancel",()=>end(false));
      cancel.setAttribute("autofocus","");
      buttons.append(cancel,btn("Move",()=>end(true),{cls:"primary"}));
      card.append(summary,node("p","",hasFolder?
        "This moves "+(selected.length===1?"the folder and its contents":"the selected items")+" on disk. Only whiteboards and PDFs are supported. Close other editors before moving.":
        "This changes the location on disk."),buttons);
    });
    if(!ok||ws.activeId!==root||epoch!==source||!clean())return;
    await relocate(selected,to,placement);
  }
  async function relocate(paths, to,placement=null) {
    return lockEditors(()=>relocateLocked(paths,to,placement));
  }
  async function relocateLocked(paths, to,placement) {
    guardManaged(paths);
    ensureWorkspace();
    const selected=topPaths(paths).filter(p=>parent(p)!==to);
    if(!selected.length)return;
    if (selected.some((p) => within(to, p)))
      throw Error("A folder cannot be moved into itself.");
    const kinds=new Map(panel.rows.map(r=>[r.path,r.kind]));
    // Catch batch name collisions before the first move or autosave. The
    // worker rechecks each destination on its actual volume under lock.
    const occupied=new Set((await (ws.listEntries||ws.list).call(ws,to)).map(e=>e.name));
    for(const p of selected){
      if(occupied.has(base(p)))throw Error("“"+base(p)+"” already exists at the destination. Nothing was moved.");
      occupied.add(base(p));
    }
    await protect();
    let count=0,linksStale=false,explorerStale=false,folderMoved=false,first=null;
    try {
      for (const p of selected) {
        ensureWorkspace();
        const folder=kinds.get(p)==="directory";
        const r=folder&&ws.moveFolder?await ws.moveFolder(p,to,placement):await ws.move(p,to,folder?"directory":"file");
        linksStale ||= r.cropLinksStale;
        explorerStale ||= r.explorerStale;
        folderMoved ||= folder;
        first ||= r.path;
        remap(p, r.path);
        count++;
        await rebaseOpen(r.path);
      }
    } catch (e) {
      throw Error(
        (count ? "Moved " + count + " item(s). " : "") + errorMessage(e),
      );
    } finally {
      panel.cache.clear();
      if(folderMoved)await loadExplorer();
      if(count&&panel.view==="files"&&!panel.filter){
        for(let d=to;d;d=parent(d))panel.folds.add(d);
        await persistNow();
      }
      await rebuild();
      const i=panel.rows.findIndex(e=>e.path===first);
      if(i>=0){panel.anchor=i;setCursor(i);}
    }
    showMessage("Moved "+count+" item"+(count===1?"":"s")+"."+
      (linksStale?" Some local PDF source links could not be updated.":"")+
      (explorerStale?" Some folder preferences could not be updated.":""));
  }
  async function moveDialog(paths) {
    if (!paths.length) return;
    guardManaged(paths);
    return exclusive(async () => {
      const dest = await pickPath(
        "Move to folder",
        "directory",
        (p) => !topPaths(paths).some((x) => within(p, x)),
        true,
      );
      if(dest===null)return;
      if(panel.rows.some(e=>paths.includes(e.path)&&e.kind==="directory"))await confirmMove(paths,dest);
      else await relocate(paths,dest);
    });
  }
  async function removeEntries(paths) {
    if (!paths.length) return;
    guardManaged(paths);
    return exclusive(async () => {
      ensureWorkspace();
      const selected = topPaths(paths);
      const kinds=new Map(panel.rows.map(r=>[r.path,r.kind]));
      const msg =
        selected.length === 1
          ? "Move “" + base(selected[0]) + "” to the workspace trash?"
          : "Move " +
            selected.length +
            " selected items to the workspace trash?";
      const ok = await choice(
        "Move to trash?",
        msg + " The originals can be recovered from your workspace folder.",
        [
          ["Cancel", false],
          ["Move to trash", true, "danger"],
        ],
      );
      if (!ok) return;
      await protect();
      for (const p of Object.values(panes))
        if (p.path && selected.some((path) => within(p.path, path)))
          throw Error("Close the open whiteboard before moving it to trash.");
      let count=0,folders=false,explorerStale=false;
      try {
        for (const path of selected) {
          const result=await ws.remove(path,kinds.get(path)||"file");
          folders ||= result?.kind==="directory";
          explorerStale ||= result?.explorerStale;
          remap(path, null);
          count++;
        }
      } catch (e) {
        throw Error(
          (count ? "Moved " + count + " item(s) to trash. " : "") +
            errorMessage(e),
        );
      } finally {
        panel.cache.clear();
        if(folders)await loadExplorer();
        await rebuild();
      }
      showMessage(
        "Moved " + count + " item" + (count === 1 ? "" : "s") + " to trash."+
          (explorerStale?" Some folder preferences could not be updated.":""),
      );
    });
  }
  function pickerContents(card, title) {
    const input = node("input", "namebox");
    input.type = "search";
    input.placeholder = title;
    input.setAttribute("aria-label", title);
    input.setAttribute("autofocus", "");
    const list = node("div", "list");
    list.setAttribute("aria-label", "Matches");
    card.append(input, list);
    return { input, list };
  }
  function listKeys(input, list) {
    const focusDir = (delta) => {
      const buttons = [...list.querySelectorAll("button:not(:disabled)")];
      if (!buttons.length) return;
      const i = buttons.indexOf(sh.activeElement);
      buttons[
        i < 0
          ? delta > 0
            ? 0
            : buttons.length - 1
          : (i + delta + buttons.length) % buttons.length
      ]?.focus();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        focusDir(e.key === "ArrowDown" ? 1 : -1);
      } else if (e.key === "Enter") {
        const b = list.querySelector("button:not(:disabled)");
        if (b && typeof b._choose === "function") {
          e.preventDefault();
          if (e.isTrusted) b._choose();
        }
      }
    });
    list.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        focusDir(e.key === "ArrowDown" ? 1 : -1);
      } else if (e.key === "Backspace") {
        input.focus();
      }
    });
  }
  function option(name, fn, detail, icon = "board") {
    const b = btn(name, fn, { icon, cls: "pick" });
    b._choose = fn;
    if (detail) b.append(node("small", "clip", detail));
    return b;
  }
  // Only the open search dialog holds a query or result snippets. The single
  // Back destination is a workspace-relative tab and camera, never a scene.
  const searchReturn=node("div","row search-return");
  let previousSearchView=null;
  function setSearchReturn(view) {
    previousSearchView=view;
    searchReturn.hidden=!view;
    searchReturn.replaceChildren();
    if(!view)return;
    const back=btn("Back to previous view",()=>navigateBoardMatch(null,view),{icon:"back",cls:"grow"});
    back.title="Back to "+view.path;
    searchReturn.append(back,iconBtn("Dismiss previous view","close",()=>setSearchReturn(null)));
  }
  const staleMatch=()=>Error("This board changed. Search again for its current text.");
  const sameSearchWorkspace=source=>panel.open && clean() && epoch===source.epoch && ws.activeId===source.workspace;
  async function searchBoardText(dir="") {
    ensureWorkspace();
    if(opBusy)return showMessage("Finish the current action first.");
    const source={workspace:ws.activeId,epoch};
    let value="";
    while(sameSearchWorkspace(source)){
      let cancel=()=>{};
      const choice=await dialog("Search inside boards",(card,end)=>{
        const search=window.RevBoardSearch;
        const scope=btn(dir||ws.activeName||"Workspace root",()=>end({change:true}),{icon:"folder",cls:"search-scope"});
        scope.title="Change folder · "+(dir||"Workspace root");
        scope.setAttribute("aria-label",scope.title);
        scope.append(ico("down"));card.append(scope);
        const {input,list}=pickerContents(card,"Find text in boards");
        input.value=value;input.maxLength=128;input.spellcheck=false;input.autocomplete="off";
        input.setAttribute("autocorrect","off");
        const message=node("div","board-count muted");
        message.setAttribute("role","status");
        list.before(message);list.classList.add("board-results");
        let run=null,timer=0,watchdog=0;
        cancel=()=>{
          clearTimeout(timer);clearTimeout(watchdog);run?.abort();run=null;
        };
        function schedule(event){
          if(event&&!event.isTrusted)return;
          cancel();list.replaceChildren();list.scrollTop=0;
          value=input.value;
          message.textContent="Search this folder and its subfolders locally. No search history.";
          if(!value.trim()||event?.isComposing)return;
          const ctrl=run=new AbortController(),signal=ctrl.signal;
          const current=()=>!signal.aborted && card.isConnected && sameSearchWorkspace(source);
          message.textContent="Searching…";
          const count=n=>n+" board"+(n===1?"":"s");
          timer=setTimeout(async()=>{
            if(!current())return;
            watchdog=setTimeout(()=>{
              if(!current())return;
              cancel();message.textContent="The drive is taking too long. Reconnect it or try a smaller folder.";
            },45000);
            try{
              const needle=search.query(value),open=[],matches=[];
              let skipped=0;
              if(await ws.permission(false)!=="granted")throw Object.assign(Error(),{code:"PERMISSION"});
              if(!current())return;
              // Unsaved edits in either visible pane supersede its disk copy.
              for(const [id,p] of Object.entries(panes)){
                if(!p.path||!p.cameraToken||p.loading||!search.folder(parent(p.path))||dir&&!within(p.path,dir))continue;
                const token=p.cameraToken,path=p.path;
                open.push(path);
                try{
                  const elements=await E.getElements(id);
                  if(!current())return;
                  if(panes[id].cameraToken!==token)throw staleMatch();
                  for(const hit of search.matches(elements,needle))matches.push({...hit,path,token});
                }catch{skipped++;}
              }
              if(!current())return;
              const result=await ws.searchBoards(value,{dir,open,signal,onProgress:n=>{
                if(current())message.textContent="Searching… "+count(n+open.length)+" checked";
              }});
              if(!current())return;
              matches.push(...result.matches);
              const limited=result.limited||matches.length>search.limit;
              matches.length=Math.min(matches.length,search.limit);
              const n=matches.length;
              skipped+=result.skipped;
              message.textContent=[(n?n+" match"+(n===1?"":"es"):"No matches")+" · "+count(result.boards+open.length)+" checked",
                skipped?skipped+" unreadable":"",result.oversized?result.oversized+" over 32 MiB":"",
                limited?"Partial results. Narrow the folder or search.":""].filter(Boolean).join(" · ");
              const seen=new Map(),totals=new Map();
              for(const {path} of matches)totals.set(path,(totals.get(path)||0)+1);
              for(const match of matches){
                const {path,before,hit,after}=match;
                const i=(seen.get(path)||0)+1;seen.set(path,i);
                const detail=path+(totals.get(path)>1?" · "+i+" of "+totals.get(path):"");
                const select=()=>{if(current())end({match,needle,source});};
                const row=btn(before+hit+after+" · "+detail,select,{cls:"board-match"});
                const snippet=node("span","clip");
                snippet.append(before,node("mark","",hit),after);
                row.replaceChildren(snippet,node("small","clip muted",detail));
                row._choose=select;list.append(row);
              }
            }catch(e){
              if(!current())return;
              list.replaceChildren();
              if(e.code==="PERMISSION"){
                permission="prompt";status();
                message.textContent="Folder access changed. Reconnect the workspace before searching.";
              }else message.textContent=errorMessage(e);
            }finally{if(current())clearTimeout(watchdog);}
          },220);
        }
        input.addEventListener("input",schedule);
        input.addEventListener("compositionend",schedule);
        listKeys(input,list);schedule();
      },{wide:true}).finally(()=>cancel());
      if(!choice||!sameSearchWorkspace(source))return;
      if(!choice.change)return navigateBoardMatch(choice);
      const selected=await pickPath("Choose search folder","directory",window.RevBoardSearch.folder,true,"Search here");
      if(selected!=null)dir=selected;
    }
  }
  function flashBoardMatch(id,v,e,z){
    const ring=node("div","board-match-ring");
    const {left,top}=id==="secondary"?split.getBoundingClientRect():{left:v.offsetLeft,top:v.offsetTop};
    Object.assign(ring.style,{left:left+v.width/2+"px",top:top+v.height/2+"px",
      width:Math.abs(e.width)*z+14+"px",height:Math.abs(e.height)*z+12+"px",
      transform:"translate(-50%,-50%) rotate("+(e.angle||0)+"rad)"});
    const ctrl=new AbortController();
    const remove=()=>{ctrl.abort();ring.remove();};
    for(const key of ["pointerdown","keydown","wheel","resize"])
      window.addEventListener(key,remove,{signal:ctrl.signal,capture:true,passive:true});
    sh.append(ring);setTimeout(remove,1600);
  }
  async function navigateBoardMatch(choice,back=null) {
    return exclusive(async()=>{
      const moved=await lockEditors(async()=>{
        ensureWorkspace();
        const source=back||choice.source;
        if(!sameSearchWorkspace(source))return;
        if(await ws.permission(false)!=="granted"){
          permission="prompt";status();throw Error("Reconnect your folder before opening this board.");
        }
        const from=panel.active,p=panes[from],match=choice?.match,path=back?.path||match.path;
        const origin=p.path?await E.getView(from):null;
        let previous=null;
        if(origin?.cameraToken&&origin.cameraToken===p.cameraToken){
          rememberCamera(p,origin,true);
          const pose=cameras.get(p.path);
          if(pose)previous={...source,path:p.path,pose,id:from};
        }
        if(match?.token&&!Object.values(panes).some(x=>x.path===path&&x.cameraToken===match.token))throw staleMatch();
        if(!sameSearchWorkspace(source))return;
        const target=back?.id==="secondary"&&!panel.split?"primary":back?.id||from;
        if(!await openLocked(path,target,false,match?.revision))return;
        const id=panel.active,active=panes[id];
        if(!sameSearchWorkspace(source)||active.path!==path)return;
        if(!back)setSearchReturn(previous);
        const view=await E.getView(id);
        if(!view.cameraToken||view.cameraToken!==active.cameraToken||view.width<=0||view.height<=0)throw staleMatch();
        let pose=back?.pose,element;
        if(!back){
          const elements=await E.getElements(id);
          element=elements.find(e=>e.id===match.id);
          if(!element||!window.RevBoardSearch.matches(elements,choice.needle).some(r=>r.id===match.id))throw staleMatch();
          const {x,y,width:w,height:h,angle=0}=element,cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
          const width=Math.abs(w)*cos+Math.abs(h)*sin,height=Math.abs(w)*sin+Math.abs(h)*cos;
          const zoom=limit(Math.min(view.width*.72/Math.max(1,width),view.height*.66/Math.max(1,height),Math.max(1.25,view.zoom)),.1,2);
          pose=[x+w/2,y+h/2,zoom];
        }
        if(!validPose(pose)||!sameSearchWorkspace(source)||active.cameraToken!==view.cameraToken)throw staleMatch();
        const [x,y,zoom]=pose;
        await E.command(id,{type:"viewport",cameraToken:view.cameraToken,expectedSceneGeneration:view.sceneGeneration,
          scrollX:view.width/(2*zoom)-x,scrollY:view.height/(2*zoom)-y,zoom});
        if(!sameSearchWorkspace(source)||active.cameraToken!==view.cameraToken)return;
        if(back)setSearchReturn(null);else flashBoardMatch(id,view,element,zoom);
        setCamera(path,pose,true);queueCameraRecord();
        return true;
      });
      if(moved)await E.focus(panel.active);
    });
  }
  function selectFrom(title, paths) {
    return dialog(title, (c, end) => {
      const { input, list } = pickerContents(c, "Search");
      const paint = () => {
        const found = paths.filter((x) =>
          x.toLocaleLowerCase().includes(input.value.toLocaleLowerCase()),
        );
        list.replaceChildren(
          ...found.map((p) => option(label(p), () => end(p), parent(p))),
        );
        if (!found.length) list.append(node("div", "empty", "No matches."));
      };
      input.addEventListener("input", paint);
      listKeys(input, list);
      paint();
    });
  }
  function pickPath(title, kind, include = () => true, allowRoot = false, folderAction = "Move here") {
    ensureWorkspace();
    let ctrl = null;
    const promise = dialog(title, (c, end) => {
      const { input, list } = pickerContents(
        c,
        kind === "document" ? "Search whiteboards and PDFs" : kind === "file" ? "Search whiteboards" : "Search folders",
      );
      let gen = 0;
      let debounce = 0,
        folder = "";
      const draw = async () => {
        ctrl?.abort();
        ctrl = new AbortController();
        const id = ++gen,
          q = input.value.trim();
        list.replaceChildren(node("div", "empty", "Searching…"));
        try {
          const all=kind==="document", search=all && ws.searchEntries || ws.search, listDir=all && ws.listEntries || ws.list;
          const results = q
            ? await search.call(ws,q,{limit:1000,kind,signal:ctrl.signal})
            : await listDir.call(ws,folder);
          if (id !== gen || !c.isConnected) return;
          const matches = results.filter(
            (e) =>
              (kind==="document" ? e.kind==="file" && ["board","pdf"].includes(fileType(e)) : e.kind===kind) &&
              (kind !== "file" || visibleFile(e)) &&
              include(e.path),
          );
          const opts = [];
          if (!q && folder)
            opts.push(
              option(
                "Up one folder",
                () => {
                  folder = parent(folder);
                  void draw();
                },
                folder,
                "folder",
              ),
            );
          if (!q && (kind === "file" || kind === "document")) {
            for (const d of results.filter((e) => e.kind === "directory"))
              opts.push(
                option(
                  d.name,
                  () => {
                    folder = d.path;
                    void draw();
                  },
                  "Open folder",
                  "folder",
                ),
              );
          }
          if (!q && kind === "directory") {
            for (const d of results.filter(
              (e) => e.kind === "directory" && include(e.path),
            ))
              opts.push(
                option(
                  "Browse " + d.name,
                  () => {
                    folder = d.path;
                    void draw();
                  },
                  "Open folder",
                  "folder",
                ),
              );
            if (folder && include(folder))
              opts.push(
                option(folderAction, () => end(folder), folder, "folder"),
              );
          }
          if (
            allowRoot &&
            include("") &&
            (!q || "workspace root".includes(q.toLowerCase()))
          )
            opts.push(option("Workspace root", () => end(""), "", "folder"));
          for (const x of matches.slice(0, 150))
            opts.push(
              option(
                kind !== "directory" ? label(x.path) : x.name,
                () => end(x.path),
                parent(x.path),
                kind === "directory" ? "folder" : fileType(x)==="pdf" ? "file" : "board",
              ),
            );
          list.replaceChildren(...opts);
          if (!opts.length) list.append(node("div", "empty", "No matches."));
          if (matches.length > 150)
            list.append(
              node("div", "empty", "Showing 150. Type to narrow the results."),
            );
        } catch (e) {
          if (
            c.isConnected &&
            id === gen &&
            e.name !== "AbortError" &&
            e.code !== "CANCELLED"
          )
            list.replaceChildren(node("div", "empty", errorMessage(e)));
        }
      };
      input.addEventListener("input", () => {
        clearTimeout(debounce);
        debounce = setTimeout(draw, 100);
      });
      listKeys(input, list);
      void draw();
    });
    promise.finally(() => ctrl?.abort());
    return promise;
  }
  const pickFile = (title, inc) => pickPath(title, "file", inc);
  async function quickOpen() {
    const p = await pickFile("Open whiteboard");
    if (p) await openDoc(p);
  }
  async function welcome() {
    while (clean() && !panel.open) {
      const a = await dialog(
        "A workspace for your canvas",
        (c, end) => {
          const badge = node("div", "badge");
          badge.append(ico("desk"));
          c.prepend(badge);
          c.append(
            node(
              "p",
              "",
              "Choose a local folder for your whiteboards. Only the drawing you open is shown to Excalidraw; the site can keep its usual browser copy.",
            ),
          );
          const bs = node("div", "buttons");
          const choose = btn(
            "Choose folder",
            () => {
              end("choose");
            },
            { icon: "folder", cls: "primary" },
          );
          choose.setAttribute("autofocus", "");
          bs.append(choose);
          c.append(bs);
          const ex = node("div", "welcome-extra");
          ex.append(
            btn("Try the keys", () => end("tour"), { icon: "keys" }),
            btn("Keyboard shortcuts", () => end("keys")),
            btn("Continue without a folder", () => end("skip")),
          );
          c.append(ex);
        },
        { welcome: true, full: true, esc: false },
      );
      if (a === "choose") {
        try {
          await chooseFolder();
          if (panel.open) {
            workspaces = await ws.workspaces();
            return;
          }
        } catch (e) {
          if (
            !["CANCELLED", "AbortError"].includes(e.code) &&
            e.name !== "AbortError"
          )
            showMessage(errorMessage(e));
        }
      } else if (a === "tour") await tour();
      else if (a === "keys") await shortcutDialog();
      else {
        await gstore("exr-dismissed-v1", true);
        launch.focus();
        return;
      }
    }
  }
  function tour() {
    return dialog("Try the arrow keys", (c, end) => {
      c.append(
        node(
          "p",
          "",
          "Move the focus through this practice grid. Your drawing stays unchanged.",
        ),
      );
      const grid = node("div", "demo");
      grid.tabIndex = 0;
      grid.setAttribute("autofocus", "");
      grid.setAttribute("aria-label", "Arrow key practice grid");
      const tiles = [];
      for (const txt of [
        "Idea",
        "Detail",
        "Example",
        "Question",
        "Start",
        "Link",
        "Topic",
        "Source",
        "Next",
      ]) {
        const t = node("span", "", txt);
        tiles.push(t);
        grid.append(t);
      }
      let p = 4;
      const update = () => {
        tiles.forEach((t, i) => t.classList.toggle("on", p === i));
        grid.setAttribute(
          "aria-label",
          "Arrow key practice: " + tiles[p].textContent,
        );
      };
      update();
      grid.addEventListener("keydown", (e) => {
        const d = { ArrowUp: -3, ArrowDown: 3, ArrowLeft: -1, ArrowRight: 1 }[
          e.key
        ];
        if (d) {
          e.preventDefault();
          p = limit(p + d, 0, 8);
          update();
        }
      });
      const bs = node("div", "buttons");
      bs.append(btn("Done", () => end(true), { cls: "primary" }));
      c.append(grid, bs);
    });
  }
  async function trash() {
    ensureWorkspace();
    const rows = await ws.listTrash();
    const tok = await dialog("Workspace trash", (c, end) => {
      if(rows.some(r=>parent(r.originalPath)))c.append(node("p","","If the original folder is missing, restore goes to the workspace root. Existing files are never replaced."));
      const list = node("div", "list");
      for (const x of rows) {
        const b = option(
          "Restore " + base(x.originalPath),
          () => end(x.token),
          x.originalPath,
          x.kind === "directory" ? "folder" : "file",
        );
        if (x.state !== "removed") {
          b.disabled = true;
          b.title =
            "An earlier operation was interrupted; inspect the workspace recovery folder.";
        }
        list.append(b);
      }
      if (!rows.length) list.append(node("div", "empty", "Trash is empty."));
      c.append(list);
    });
    if (!tok) return;
    const result = await ws.restore(tok);
    panel.cache.clear();
    if(result.kind==="directory")await loadExplorer();
    await rebuild();
    showMessage("Restored " + result.path + (parent(result.path) ? "." : " in the workspace root.")+
      (result.explorerStale?" Some folder preferences could not be restored.":""));
  }
  function shortcutDialog() {
    return dialog(
      "Keyboard shortcuts",
      (c, end) => {
        const { input, list } = pickerContents(c, "Find a command");
        let recording = null;
        const helper = node("div", "form-error");
        helper.setAttribute("role", "status");
        c.insertBefore(helper, list);
        const editTools = node("div", "row"),
          typed = node("input", "grow");
        typed.type = "text";
        typed.setAttribute("aria-label", "Type a shortcut");
        typed.placeholder = "e.g. Mod+Shift+P";
        editTools.hidden = true;
        const setManual = (k) => {
          if (!recording) return;
          const out = K.bind(recording.r.id, k);
          helper.textContent = out.ok
            ? k
              ? "Shortcut assigned."
              : "Shortcut cleared."
            : out.error;
          if (out.ok) {
            paint();
            input.focus();
          }
        };
        editTools.append(
          typed,
          btn("Assign", () => setManual(typed.value.trim())),
          btn("Clear", () => setManual("")),
        );
        c.insertBefore(editTools, list);
        typed.addEventListener("keydown", (e) => {
          if (e.isTrusted && e.key === "Enter") {
            e.preventDefault();
            setManual(typed.value.trim());
          }
        });
        const paint = () => {
          recording = null;
          editTools.hidden = true;
          const q = input.value.trim().toLocaleLowerCase(),
            data = (K?.commands?.() || []).filter((r) =>
              (
                r.label +
                " " +
                r.category +
                " " +
                r.binding +
                " " +
                K.display(r.binding) +
                " " +
                (r.limitation || "")
              )
                .toLocaleLowerCase()
                .includes(q),
            );
          list.replaceChildren();
          const cats = new Map();
          for (const r of data) {
            if (!cats.has(r.category)) cats.set(r.category, []);
            cats.get(r.category).push(r);
          }
          for (const [cat, items] of cats) {
            list.append(node("h3", "section", cat));
            for (const r of items) {
              const row = node("div", "command");
              const key = node("kbd", "", K.display(r.binding));
              if (r.remappable === false) {
                const name = node("div", "grow");
                name.append(
                  node("div", "", r.label),
                  node(
                    "small",
                    "browser-managed",
                    r.limitation || "Use the editor's existing shortcut.",
                  ),
                );
                row.append(name, key);
                list.append(row);
                continue;
              }
              const rec = node("button");
              rec.type = "button";
              rec.setAttribute("aria-label", "Remap " + r.label);
              rec.append(key);
              rec.addEventListener("click", (e) => {
                if (!e.isTrusted) return;
                recording = { r, key, rec };
                typed.value = r.binding || "";
                editTools.hidden = false;
                helper.textContent =
                  "Press a shortcut for " + r.label + ". Escape cancels.";
                key.textContent = "Press keys…";
                rec.focus();
              });
              row.append(node("span", "grow", r.label), rec);
              if (r.binding !== r.defaultBinding) {
                row.append(
                  btn("Reset", () => {
                    const out = K.reset(r.id);
                    helper.textContent = out.ok
                      ? "Default restored."
                      : out.error;
                    paint();
                  }),
                );
              }
              list.append(row);
            }
          }
          if (!data.length)
            list.append(node("div", "empty", "No matching commands."));
        };
        c.addEventListener(
          "keydown",
          (e) => {
            if (!recording || !e.isTrusted) return;
            if (sh.activeElement !== recording.rec) return;
            if (e.key === "Tab") {
              e.preventDefault();
              typed.focus();
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            const { r } = recording;
            if (e.key === "Escape") {
              helper.textContent = "No change.";
              paint();
              return;
            }
            const k = K.chord(e);
            if (!k) return;
            const out = K.bind(r.id, k);
            helper.textContent = out.ok
              ? "Assigned " + K.display(k) + " to " + r.label + "."
              : out.error;
            if (out.ok) {
              paint();
              input.focus();
            }
          },
          true,
        );
        input.addEventListener("input", paint);
        paint();
        const f = node("div", "buttons");
        f.append(
          btn("Restore all defaults", async () => {
            const ok = await choice(
              "Restore defaults?",
              "Reset all shortcuts, movement settings and text-fit settings to their defaults?",
              [
                ["Cancel", false],
                ["Restore defaults", true, "primary"],
              ],
            );
            if (ok) K.reset();
            await shortcutDialog();
          }),
          btn("Done", () => end(true), { cls: "primary" }),
        );
        c.append(f);
      },
      { wide: true },
    );
  }
  const motionFields = [
    ["step", "Move increment (px)", 0.1],
    ["fineStep", "Fine increment (px)", 0.05],
    ["coarseStep", "Coarse increment (px)", 1],
    ["resizeStep", "Resize increment (px)", 1],
    ["speed", "Movement speed (px/s)", 10],
    ["acceleration", "Acceleration (px/s²)", 10],
    ["holdDelay", "Hold delay (ms)", 5],
    ["animationMs", "Transition duration (ms)", 10],
  ];
  function paperDialog() {
    return dialog("Canvas paper", (card,end) => {
      paper.render(card,true);
      const row = node("div","buttons");
      row.append(btn("Done", () => end(true), {cls:"primary"}));
      card.append(row);
    });
  }
  function settings() {
    return dialog(
      "Workspace settings",
      (c, end) => {
        const current = K.prefs(),
          body = node("div", "list");
        const feedback = node("div", "form-error");
        feedback.setAttribute("role", "status");
        const update = (k, value, el) => {
          const r = K.configure({ [k]: value });
          feedback.textContent = r.ok ? "" : r.error;
          if (!r.ok) {
            if (el.type === "checkbox") el.checked = K.prefs()[k];
            else el.value = K.prefs()[k];
          } else settingsChanged();
        };
        const top = node("div", "field");
        top.append(
          node("span", "", "Keyboard shortcuts"),
          btn(
            "Customize shortcuts",
            () => {
              end(true);
              return shortcutDialog();
            },
            { icon: "keys" },
          ),
        );
        body.append(top);
        const updates = node("div", "field");
        updates.append(node("span", "", "Extension version"), btn("Extension updates", openUpdates, { icon:"down" }));
        body.append(updates);
        const row = (name, control, parent = body) => {
          const l = node("label", "field");
          l.append(node("span", "grow", name), control);
          parent.append(l);
        };
        const toggle=(key,label,onChange)=>{
          const input=node("input");input.type="checkbox";input.checked=current[key];input.id="exr-pref-"+key;
          input.addEventListener("change",e=>{if(e.isTrusted){update(key,input.checked,input);onChange?.(input.checked);}});
          row(label,input);return input;
        };
        if (appearance) {
          body.append(node("h3", "section", "Appearance"));
          const select = node("select"); select.id = "exr-interface-palette";
          for (const [id, title] of A.choices) {
            const opt = node("option", "", title);
            opt.value = id; select.append(opt);
          }
          const help = node("p", "muted", "Colors follow the editor’s light or dark mode. Drawings and exports keep their own colors.");
          help.id = "exr-palette-help";
          select.setAttribute("aria-describedby", help.id);
          row("Interface palette", select);
          const line = node("div", "field"); line.id = "exr-accent-row";
          const controls = node("span", "accent-controls");
          const chip = node("input"); chip.type = "color";
          chip.setAttribute("aria-label", "Accent color");
          const hex = node("input"); hex.type = "text"; hex.maxLength = 7;
          hex.autocomplete = "off"; hex.spellcheck = false;
          hex.setAttribute("aria-label", "Accent hex");
          controls.append(chip, hex);
          line.append(node("span", "grow", "Custom accent"), controls);
          body.append(line, help);
          function paintControls(v) {
            select.value = v.palette; line.hidden = v.palette !== "custom";
            chip.value = hex.value = v.accent;
          }
          paintControls(appearance.get());
          async function save(value) {
            try { await appearance.set(value); feedback.textContent = ""; }
            catch { feedback.textContent = "Could not save the interface color."; }
            if (select.isConnected) paintControls(appearance.get());
          }
          select.addEventListener("change", (ev) => {
            if (ev.isTrusted) void save({...appearance.get(), palette: select.value});
          });
          for (const control of [chip, hex]) control.addEventListener("change", (ev) => {
            if (!ev.isTrusted) return;
            let value = control.value.trim();
            if (!value.startsWith("#")) value = "#" + value;
            if (!A.isHex(value)) {
              feedback.textContent = "Enter six hex digits, for example #167C80.";
              return;
            }
            void save({palette:"custom", accent:value});
          });
        }
        paper?.render(body);
        const fitHeading = node("h3", "section", "Fit shape to text");
        const fitHelp = node("p", "muted", "1 em equals the label’s font size. Increase padding for more space around the text, or increase the preferred width / height for wider shapes.");
        fitHelp.id = "exr-fit-help";
        fitHeading.id = "exr-fit-heading";
        const timing = node("div");
        timing.setAttribute("role", "radiogroup");
        timing.setAttribute("aria-labelledby", fitHeading.id);
        for (const [key, label] of [
          ["manualFit", "Fit shapes manually"],
          ["autoFitAfterEdit", "Fit shapes after editing their labels"],
          ["autoFitTyping", "Fit shapes while editing their labels"],
        ]) {
          const input = node("input");
          input.type = "radio";
          input.name = "exr-fit-timing";
          input.id = "exr-pref-" + key;
          input.checked = key === fitTiming(current);
          input.addEventListener("change", event => {
            if (!event.isTrusted || !input.checked) return;
            const result = K.configure({autoFitTyping:key === "autoFitTyping", autoFitAfterEdit:key === "autoFitAfterEdit"});
            feedback.textContent = result.ok ? "" : result.error;
            if (!result.ok) timing.querySelector("#exr-pref-" + fitTiming(K.prefs())).checked = true;
          });
          row(label, input, timing);
        }
        body.append(fitHeading, timing, fitHelp);
        for (const [key, label, min, max, step] of [
          ["fitPaddingEm", "Label padding (em)", 0.25, 2, 0.05],
          ["fitMaxWidthEm", "Maximum line width (em)", 8, 64, 1],
          ["fitAspectRatio", "Preferred width / height", 1, 4, 0.1],
        ]) {
          const input = node("input");
          input.type = "number";
          input.min = min;
          input.max = max;
          input.step = step;
          input.value = current[key];
          input.setAttribute("aria-describedby", fitHelp.id);
          input.addEventListener("change", (event) => {
            if (event.isTrusted) update(key, input.valueAsNumber, input);
          });
          row(label, input);
        }
        body.append(node("h3","section","Keyboard-created shapes"));
        toggle("branchInheritFill","Copy source fill and color");
        toggle("branchInheritSize","Copy source size");
        toggle("followNewShapes","Center the view on new shapes");
        body.append(node("h3", "section", "Movement and navigation"));
        toggle("useHoldDelay","Delay continuous arrow-key movement",enabled=>{const field=body.querySelector("#exr-hold-delay");if(field)field.disabled=!enabled;});
        const a = node("input");
        a.type = "checkbox";
        a.checked = current.animations;
        a.addEventListener(
          "change",
          (e) => e.isTrusted && update("animations", a.checked, a),
        );
        row("Animate navigation", a);
        for (const [k, name, step] of motionFields) {
          const i = node("input");
          i.type = "number";
          i.step = step;
          i.value = current[k];
          if(k==="holdDelay"){i.id="exr-hold-delay";i.disabled=!current.useHoldDelay;}
          i.addEventListener(
            "change",
            (e) => e.isTrusted && update(k, i.value, i),
          );
          row(name, i);
        }
        const mods = [
          "Shift",
          "Alt",
          "Mod",
          "Alt+Shift",
          "Mod+Shift",
          "Mod+Alt",
          "Mod+Alt+Shift",
        ];
        for (const [k, title] of [
          ["coarseModifier", "Coarse adjustment modifier"],
          ["fineModifier", "Fine adjustment modifier"],
        ]) {
          const s = node("select");
          for (const m of mods) {
            const o = node("option", "", K.display(m));
            o.value = m;
            s.append(o);
          }
          s.value = current[k];
          s.addEventListener(
            "change",
            (e) => e.isTrusted && update(k, s.value, s),
          );
          row(title, s);
        }
        c.append(body, feedback);
        const f = node("div", "buttons");
        f.append(btn("Done", () => end(true), { cls: "primary" }));
        c.append(f);
      },
      { wide: true },
    );
  }
  const canStepPdf=()=>!!pdf?.controller&&viewerAlive(pdf)&&panel.active==="primary"&&
    !modal&&!popup&&!editorLocks&&!pendingPdf&&!panes.primary.loading;
  function stepPdf(delta){
    if(!canStepPdf())return showMessage("Open a PDF beside the canvas first.");
    return pdf.controller.stepPage(delta);
  }
  const appDefs = [
    ["app.palette", "Command palette", "Mod+K", () => palette()],
    [
      "app.overview",
      "Workspace folders",
      "Mod+Alt+W",
      () => workspaceMenu(side.querySelector("button")),
    ],
    ["app.boards", "Browse whiteboards", "Mod+Alt+A", () => browse("files")],
    ["app.favorites", "Show favorites", "Mod+Alt+Q", () => browse("favorites")],
    ["app.recent", "Show recent files", "", () => browse("recent")],
    ["app.templates", "Show templates", "", () => browse("templates")],
    ["app.trash", "Workspace trash", "Mod+Alt+X", trash],
    ["app.settings", "Workspace settings", "Mod+Shift+B", settings],
    ...(paper ? [["app.paper", "Canvas paper", "", paperDialog]] : []),
    ["app.add", "Add workspace", "Mod+Alt+Shift+W", chooseFolder],
    ["app.open", "Open whiteboard", "Mod+Alt+O", quickOpen],
    ["app.import", "Import whiteboard", "Mod+O", importBoard],
    ["app.export", "Export a copy", "Mod+Shift+E", exportCopy],
    ["app.exportDrawing", "Export drawing", "", exportDrawing],
    ["app.cropSource", "Jump to PDF source", "", jumpToCropSource],
    ["app.new", "New whiteboard", "Mod+Alt+N", () => createBoard()],
    ["app.folder", "New folder", "Mod+Shift+F", createFolder],
    [
      "app.duplicate",
      "Duplicate whiteboard",
      "Mod+Alt+D",
      () => duplicateEntries(currentPaths()),
    ],
    [
      "app.move",
      "Move whiteboard",
      "Mod+Shift+M",
      () => moveDialog(currentPaths()),
    ],
    ["app.keys", "Keyboard shortcuts", "Mod+/", shortcutDialog],
    ["app.help", "Shortcut reference (alternate)", "Shift+/", shortcutDialog],
    ["app.next", "Next tab", "Alt+Shift+ArrowDown", () => cycle(1)],
    ["app.prev", "Previous tab", "Alt+Shift+ArrowUp", () => cycle(-1)],
    ["app.newTab", "New whiteboard tab", "Alt+Shift+N", () => createBoard()],
    [
      "app.duplicateTab",
      "Duplicate tab",
      "Alt+Shift+D",
      async () => {
        const p = panes[panel.active].path;
        if (!p) return;
        await exclusive(async () => {
          await protect();
          const x = await ws.duplicate(p);
          panel.cache.clear();
          await rebuild();
          await protectedOpen(x.path, panel.active);
        });
      },
    ],
    [
      "app.close",
      "Close tab",
      "Alt+Shift+Backspace",
      () => {
        const p = panes[panel.active].path;
        if (p) return closeTab(p);
      },
    ],
    [
      "app.rename",
      "Rename whiteboard",
      "F2",
      () => renameEntry(currentPaths()[0]),
    ],
    ["app.tabLeft", "Move tab left", "Alt+Shift+ArrowLeft", () => tabStep(-1)],
    [
      "app.tabRight",
      "Move tab right",
      "Alt+Shift+ArrowRight",
      () => tabStep(1),
    ],
    [
      "app.pin",
      "Pin or unpin tab",
      "",
      () => toggleFlag("pins", panes[panel.active].path),
    ],
    [
      "app.explorer",
      "Toggle file explorer",
      "Mod+B",
      () => {
        panel.side = !panel.side;
        layout();
        record();
        if (panel.side) tree.focus();
      },
    ],
    ["app.split", "Toggle split view", "", () => toggleSplit()],
    [
      "app.pane",
      "Focus other pane",
      "Alt+Shift+P",
      () => {
        if(pdf){pdf.container.querySelector("iframe")?.focus(); return;}
        if (!panel.split) {
          showMessage("Open a split view first.");
          return;
        }
        markActive(other(panel.active));
        return E.focus(panel.active);
      },
    ],
    ["app.refresh", "Refresh files", "", refresh],
    ["app.conflict", "Review save status", "", statusAction],
    ["app.pdfNext", "Next PDF page", "Alt+PageDown", () => stepPdf(1)],
    ["app.pdfPrevious", "Previous PDF page", "Alt+PageUp", () => stepPdf(-1)],
  ];
  const appMap = new Map(appDefs.map((r) => [r[0], r[3]]));
  function currentPaths() {
    return tree === sh.activeElement && chosen().length
      ? chosen()
      : panes[panel.active].path
        ? [panes[panel.active].path]
        : chosen();
  }
  async function browse(viewName) {
    if (!panel.side) {
      panel.side = true;
      layout();
    }
    await view(viewName);
  }
  function cycle(d) {
    if (!panel.tabs.length) return;
    const i = panel.tabs.indexOf(panes[panel.active].path);
    return openDoc(panel.tabs[(i + d + panel.tabs.length) % panel.tabs.length]);
  }
  function tabStep(d) {
    const path = panes[panel.active].path;
    if (path) reorder(path, panel.tabs.indexOf(path) + d);
  }
  function palette() {
    return dialog("Command palette", (c, end) => {
      const { input, list } = pickerContents(c, "Find a command");
      const render = () => {
        const q = input.value.toLocaleLowerCase().trim(),
          records = K.commands()
            .filter(
              (r) =>
                r.remappable !== false &&
                (r.label + " " + r.category + " " + r.binding)
                  .toLocaleLowerCase()
                  .includes(q),
            )
            .sort(
              (a, b) =>
                (a.category === "Workspace" ? -1 : 0) -
                  (b.category === "Workspace" ? -1 : 0) ||
                sorter.compare(a.label, b.label),
            );
        list.replaceChildren(
          ...records.map((r) =>
            option(
              r.label,
              () => end(r.id),
              r.binding ? K.display(r.binding) : "",
              r.category === "Workspace" ? "desk" : "keys",
            ),
          ),
        );
        if (!records.length)
          list.append(node("div", "empty", "No matching commands."));
      };
      input.addEventListener("input", render);
      listKeys(input, list);
      render();
    }).then(
      (id) =>
        id &&
        id !== "app.palette" &&
        (appMap.has(id) ? perform(appMap.get(id)) : perform(() => K.run(id))),
    );
  }
  sh.addEventListener(
    "keydown",
    (e) => {
      if (
        !e.isTrusted ||
        modal ||
        popup ||
        !panel.open ||
        e.target.closest?.("input,textarea,select,[contenteditable]")
      )
        return;
      const r = K.commands().find(
        (c) => appMap.has(c.id) && c.binding && c.binding === K.chord(e),
      );
      if (r && e.key !== "F2" && r.id !== "app.pdfNext" && r.id !== "app.pdfPrevious") {
        e.preventDefault();
        e.stopPropagation();
        void perform(appMap.get(r.id));
      }
    },
    true,
  );
  function freeze() {
    if (E.allowed() && clean()) return;
    blocked = true;
    clearExplorerDrag();
    stopPdf(false); closePrivateDrop();
    for (const p of Object.values(panes)) cancelTimer(p);
    closeMenu();
    closeModal(null);
    panel.open = false;
    layout();
    launch.hidden = true;
    host.hidden = true;
    appearance?.close();
    paper?.close();
    A?.paint(document.documentElement, A.defaults);
    document.documentElement.removeAttribute("data-exr-interface");
    host.removeAttribute("data-palette");
    document.documentElement.removeAttribute("data-exr-promos");
  }
  async function start() {
    initShell();
    watchUpdates();
    K.init({
      getPane: () => panel.active,
      isActive: () => panel.open && clean() && !editorLocks && !modal && !popup,
      canStepPdf,
      onOutline:rememberOutline,
      onAppCommand: (id) => perform(appMap.get(id) || (() => {})),
      notify: showMessage,
      appCommands: appDefs.map(([id, label, defaultBinding]) => ({
        id,
        label,
        defaultBinding,
        category: "Workspace",
      })),
    });
    settingsChanged();
    window.addEventListener("exr-keymap-change", () => {
      settingsChanged();
      if (panel.split) void E.secondaryConfig?.(secondaryCfg()).catch(() => {});
    });
    changesOff = E.onChange(changed);
    E.onView?.(onCameraView);
    focusOff = E.onFocus(markActive);
    E.onAppCommand?.((id) => {
      if (!panel.split || !clean() || !appMap.has(id)) return;
      void perform(appMap.get(id));
    });
    window.addEventListener("resize", layout);
    window.addEventListener("focus", () => void checkDisk());
    window.addEventListener("hashchange", freeze, true);
    window.addEventListener("popstate", freeze, true);
    window.navigation?.addEventListener("navigate", (ev) => {
      // Downloads also dispatch NavigateEvent, but do not leave this document.
      if (typeof ev.downloadRequest === "string") return;
      try {
        const u = new URL(ev.destination.url);
        if (
          u.origin !== location.origin ||
          u.pathname !== "/" ||
          u.hash ||
          u.search
        ) {
          blocked = true;
          freeze();
        }
      } catch {}
    });
    window.addEventListener("beforeunload", (e) => {
      if (
        Object.values(panes).some(
          (p) => p.path && (p.edited !== p.saved || p.saving || p.error),
        )
      ) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        if(cameraTimer&&panel.open&&clean())record();
        for (const id of Object.keys(panes)) void perform(() => flush(id));
      } else {
        void checkDisk();
        syncTheme();
      }
    });
    window.addEventListener("pagehide", () => {
      if(cameraTimer&&panel.open&&clean())record();
      stopPdf(false); closePrivateDrop();
      for (const p of Object.values(panes)) cancelTimer(p);
    });
    refreshTimer = setInterval(checkDisk, 12000);
    tree.addEventListener("focus", treeIndicators);
    tree.addEventListener("blur", treeIndicators);
    ws = await window.RevWorkspace.open();
    if (!clean()) return;
    workspaces = await ws.workspaces();
    initComplete = true;
    if (ws.activeId) {
      await exclusive(() => activateWorkspace(true), { duringResume: true });
    } else {
      layout();
      if (!(await gstore("exr-dismissed-v1"))) void welcome();
    }
  }
  void start().catch((e) => {
    layout();
    showMessage("Workspace could not start. " + errorMessage(e));
  });
})();
