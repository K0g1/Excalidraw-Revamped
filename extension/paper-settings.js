/* Isolated workspace UI only. Persist bounded appearance fields;
 * never attach background metadata to a drawing, file, or undo operation. */
(() => {
  "use strict";
  const P = typeof module === "object" && module.exports ? require("./editor-paper.js") : globalThis.RevEditorPaper;
  const key = "exr.paper.v1";
  const css = `
.paper{min-width:0;padding:0;margin:0;border:0;container-type:inline-size}
.paper .strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.paper .sample{position:relative}
.paper .sample input{position:absolute;inset:0;margin:0;width:100%;height:100%;opacity:0;cursor:pointer}
.paper .sample span{display:block;border-radius:9px;border:1px solid var(--line);text-align:center;padding:5px 5px 4px;font-size:13px}
.paper .sample input:hover+span{background:var(--wash)}
.paper .sample input:checked+span{background:var(--lav);border-color:var(--brand);color:var(--brandfg);font-weight:650}
.paper .sample input:focus-visible+span{outline:2px solid var(--brand);outline-offset:1px}
.paper .sample span:before{content:"";display:block;height:36px;border-radius:5px;background:var(--bg);box-shadow:inset 0 0 0 1px var(--line);margin-bottom:3px}
.paper .sample .graph:before{--mark:color-mix(in srgb,var(--paper-ink) var(--paper-line),transparent);background-image:linear-gradient(var(--mark) 1px,transparent 1px),linear-gradient(90deg,var(--mark) 1px,transparent 1px);background-size:var(--paper-step) var(--paper-step);background-position:50% 50%}
.paper .sample .dots:before{background-image:radial-gradient(circle,color-mix(in srgb,var(--paper-ink) var(--paper-dot),transparent) 1px,transparent 1.4px);background-size:var(--paper-step) var(--paper-step);background-position:50% 50%}
.paper .options{display:grid;align-items:center;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 16px;margin-top:12px}
.paper .options label,.paper .swatch{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.paper .options select{flex:1;min-width:76px;font-size:13px;min-height:32px;padding:4px 6px}
.paper .swatch{grid-column:1/-1}
@container (min-width:540px){.paper .options{grid-template-columns:1fr 1fr auto}.paper .swatch{grid-column:auto}}
@container (max-width:310px){.paper .options{grid-template-columns:minmax(0,1fr)}}
.paper .swatch input[type=text]{font:13px ui-monospace,monospace;width:5.7rem}
.paper button[aria-pressed=true]{color:var(--brandfg);background:var(--lav)}
.paper .note,.paper .problem{font-size:13px;color:var(--sub);margin:7px 0 0}
.paper .problem{color:var(--danger)}.paper .problem:empty{display:none}
@media(forced-colors:active){.paper .sample input:checked+span{outline:2px solid Highlight;text-decoration:underline}}
`;

  function observe(storage, changed) {
    let value = P.normalize(), observed = 0, closed = false;
    function accept(input) {
      const next = P.normalize(input);
      if (closed || JSON.stringify(value) === JSON.stringify(next)) return;
      value = next;
      changed({...value});
    }
    function listener(changes, area) {
      if (area !== "local" || !Object.hasOwn(changes,key)) return;
      observed++;
      accept(changes[key]?.newValue);
    }
    storage?.onChanged?.addListener(listener);
    const start = observed;
    const ready = Promise.resolve().then(()=>storage?.local?.get(key)).then(record=>{
      if (observed === start) accept(record?.[key]);
    }).catch(()=>{});
    // A first click may beat a cold storage read. It should change its own
    // field, not reset a previously chosen ink or spacing to factory defaults.
    let queue = ready;
    function set(patch) {
      // Serialize rapid keyboard changes. Merge at commit time, not when
      // the control fired, to keep the previous, still-pending choice.
      const save = async () => {
        if (closed || !storage?.local?.set) throw Error("Paper preference unavailable.");
        const next = P.normalize({...value,...patch});
        const before = observed;
        await storage.local.set({[key]:next});
        if (before === observed) accept(next);
      };
      const job = queue.then(save,save);
      queue = job.catch(()=>{});
      return job;
    }
    function close() {
      closed = true;
      storage?.onChanged?.removeListener?.(listener);
    }
    return {get:()=>({...value}),set,ready,flush:()=>queue,close};
  }

  function connect(storage, shadow, panes, send) {
    const views = new WeakMap(), pending = new Map(), unsupported = new Set();
    let closed = false;
    const store = observe(storage,()=>{
      sync();
      for (const id of panes()) void apply(id);
    });
    function sync() {
      // The hidden Studio surface is reused. Apply only to the open paper
      // view; Studio refreshes its own fields before it is shown again.
      const el = shadow.querySelector(".paper:not(.cover[hidden] *)");
      if (el) views.get(el)?.(store.get());
    }
    async function apply(id) {
      if (closed || !panes().includes(id)) return;
      const value = store.get();
      const off = value.mode === "blank" && !value.backdrop;
      if (off && !pending.has(id)) return;
      const token = {};
      pending.set(id,token);
      let ok = false;
      try { ok = await send(id,value) === true; } catch { /* pane may have closed */ }
      if (closed || pending.get(id) !== token) return;
      if (off) pending.delete(id);
      if (off || ok) unsupported.delete(id);
      else unsupported.add(id);
      sync();
    }
    function render(parent, standalone = false) {
      const node = (tag, cls, text) => {
        const child = parent.ownerDocument.createElement(tag);
        if (cls) child.className = cls;
        if (text) child.textContent = text;
        return child;
      };
      const group = node("fieldset","paper");
      if (standalone) group.setAttribute("aria-label","Canvas paper");
      else group.append(node("legend","section","Canvas paper"));
      const strip = node("div","strip"), options = node("div","options");
      const note = node("p","note","Paper stays out of exports. Excalidraw’s grid takes priority.");
      const status = node("p","problem");
      status.setAttribute("role","status");
      const backing=node("div","paper-backing");
      const enabled=node("input","studio-switch");
      enabled.type="checkbox";enabled.id="exr-paper-backdrop";
      const lab=node("label","field");lab.append(node("span","grow","Use a display-only canvas color"),enabled);
      const tint=node("input"),tintHex=node("input");
      tint.type="color";tint.setAttribute("aria-label","Canvas display color");
      tintHex.type="text";tintHex.maxLength=16;tintHex.spellcheck=false;tintHex.setAttribute("aria-label","Canvas display hex");
      const chips=node("div","accent-controls");chips.append(tint,tintHex);
      const tintRow=node("div","field");tintRow.append(node("span","","Canvas color"),chips);
      enabled.addEventListener("change",e=>{if(e.isTrusted)void save({backdrop:enabled.checked?tint.value:null});});
      for(const input of [tint,tintHex])input.addEventListener("change",e=>{
        if(!e.isTrusted)return;
        const v=input.value.trim().replace(/^#?/,"#");
        if(P.hex(v))void save({backdrop:v});else status.textContent="Enter a six-digit canvas color.";
      });
      backing.append(lab,tintRow);
      group.append(strip,options,backing,note,status);
      parent.append(group);
      let problem = "", period=0;
      async function save(patch) {
        const token=period;problem="";
        try { await store.set(patch); }
        catch { if(token===period)problem="Couldn’t save this paper setting. Try again."; }
        if(token===period)show(store.get());
      }
      const radios = [];
      for (const [value,name] of [["blank","Blank"],["graph","Graph"],["dots","Dots"]]) {
        const label = node("label","sample"), radio = node("input");
        radio.type = "radio";
        radio.name = "exr-paper-mode";
        radio.value = value;
        radio.setAttribute("aria-label", value === "dots" ? "Dot paper" : name+" paper");
        radio.addEventListener("change", ev=>{
          if (ev.isTrusted && radio.checked) void save({mode:value});
        });
        label.append(radio,node("span",value,name));
        strip.append(label);
        radios.push(radio);
      }
      function select(field, title, choices) {
        const label = node("label"), input = node("select");
        input.setAttribute("aria-label","Paper "+title.toLowerCase());
        for (const [value,text] of choices) {
          const opt = node("option","",text);
          opt.value = value;
          input.append(opt);
        }
        input.addEventListener("change",ev=>{
          if (ev.isTrusted) void save({[field]: Number(input.value)});
        });
        label.append(node("span","",title),input);
        options.append(label);
        return input;
      }
      const spacing = select("spacing","Spacing",[[16,"Compact"],[20,"Standard"],[28,"Roomy"]]);
      const strength = select("strength","Strength",[[65,"Faint"],[100,"Normal"],[150,"Bold"]]);
      const swatch = node("div","swatch"), auto = node("button","","Auto");
      const color = node("input"), text = node("input");
      auto.type = "button";
      auto.setAttribute("aria-label","Automatic paper ink");
      auto.addEventListener("click",ev=>{ if (ev.isTrusted) void save({ink:null}); });
      color.type = "color";
      color.setAttribute("aria-label","Paper ink");
      text.type = "text";
      // Keep invalid pastes (including an alpha suffix) visibly invalid,
      // rather than silently clipping them to a different six-digit color.
      text.maxLength = 32;
      text.autocomplete = "off";
      text.spellcheck = false;
      text.placeholder = "#RRGGBB";
      text.setAttribute("aria-label","Paper ink hex");
      for (const input of [text,color]) input.addEventListener("change",ev=>{
        if (!ev.isTrusted) return;
        const raw = input.value.trim();
        if (!raw) return void save({ink:null});
        const ink = raw.startsWith("#") ? raw : "#"+raw;
        if (!P.hex(ink)) {
          problem = "Enter six hex digits, for example #3268A2.";
          status.textContent = problem;
          return;
        }
        void save({ink});
      });
      swatch.append(node("span","","Ink"),color,text,auto);
      options.append(swatch);
      function show(value) {
        for (const radio of radios) radio.checked = radio.value === value.mode;
        options.hidden = value.mode === "blank";
        enabled.checked = !!value.backdrop;
        tintRow.hidden = !enabled.checked;
        tint.value = value.backdrop || (shadow.host.dataset.theme==="dark"?"#25272c":"#f7f4ed");
        if(shadow.activeElement!==tintHex)tintHex.value=tint.value;
        spacing.value = value.spacing;
        strength.value = value.strength;
        auto.setAttribute("aria-pressed",String(!value.ink));
        const dark = shadow.host.dataset.theme === "dark";
        group.style.setProperty("--paper-step", value.spacing/2 + "px");
        group.style.setProperty("--paper-ink", P.inkColor(value.ink,dark ? "#242328" : "#ffffff",dark));
        group.style.setProperty("--paper-line", .22 * value.strength + "%");
        group.style.setProperty("--paper-dot", .65 * value.strength + "%");
        color.value = value.ink || (dark ? "#b2c6de" : "#3c5879");
        if (shadow.activeElement !== text) text.value = value.ink || color.value;
        const unavailable = (value.mode !== "blank" || !!value.backdrop) && panes().some(id=>unsupported.has(id));
        status.textContent = problem || (unavailable ? "Paper isn’t available in this editor. The original background is unchanged." : "");
      }
      views.set(group,show);
      show(store.get());
      if (standalone) radios.find(r=>r.checked).setAttribute("autofocus","");
      return {
        reset(){++period;problem="";show(store.get());},
        pause(){++period;problem="";status.textContent="";},
      };
    }
    return {render,apply,get:store.get,ready:store.ready,flush:store.flush,close(){closed=true;store.close();}};
  }
  const api = Object.freeze({key,css,observe,connect});
  if (typeof module === "object" && module.exports) { module.exports = api; return; }
  Object.defineProperty(globalThis,"RevPaperSettings",{value:api});
})();
