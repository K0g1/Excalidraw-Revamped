/* Extension interface styles. Kept in the isolated world; no remote fonts or assets. */
(() => {
  "use strict";
  window.RevTheme = `
:host{all:initial;color-scheme:light;--bg:#fff;--canvas:#fbfafc;--ink:#1b1b1f;--sub:#606069;--line:#e7e6eb;--wash:#f3f2f5;--lav:#ece9ff;--brand:#6965db;--brandfg:#48439c;--danger:#a12a38;--ease:140ms;--settle:cubic-bezier(.2,.78,.22,1);--press:cubic-bezier(.42,0,.85,.5);--shadow:0 16px 44px -14px #26243734,0 2px 6px #2624370d;position:fixed;inset:0;pointer-events:none;z-index:1100;font:14px/1.45 Assistant,Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink)}
:host([data-theme=dark]){color-scheme:dark;--bg:#242328;--canvas:#1f1e23;--ink:#f1eff5;--sub:#b5b2bb;--line:#403e47;--wash:#333238;--lav:#413d63;--brand:#a8a5ff;--brandfg:#d3d0ff;--danger:#ffb4c0;--shadow:0 16px 48px -12px #0008,0 2px 7px #0004}
:host([data-palette]){--bg:var(--exr-ui-bg);--canvas:var(--exr-ui-canvas);--ink:var(--exr-ui-ink);--sub:var(--exr-ui-sub);--line:var(--exr-ui-line);--wash:var(--exr-ui-wash);--lav:var(--exr-ui-selected);--brand:var(--exr-ui-accent);--brandfg:var(--exr-ui-strong)}
input[type=color]{width:44px;height:32px;cursor:pointer;border:1px solid var(--line);border-radius:6px;padding:2px;background:var(--bg)}
.accent-controls{display:flex;align-items:center;gap:5px}.accent-controls input[type=text]{width:6.4rem;font-family:ui-monospace,monospace}
*,*::before,*::after{box-sizing:border-box} [hidden]{display:none!important}
button,input,select{font:inherit;color:inherit} button{border:0;background:none;cursor:pointer;border-radius:7px;min-height:30px;padding:4px 9px;display:inline-flex;align-items:center;justify-content:center;gap:7px}
button:hover:not(:disabled),button[aria-expanded=true]{background:var(--wash)}button:disabled{color:var(--sub);opacity:.48;cursor:not-allowed}
:focus-visible{outline:2px solid var(--brand);outline-offset:1px} input[type=text],input[type=search],input[type=number],select{background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:7px 9px;min-height:33px;max-width:100%}
button.primary{background:var(--brand);color:#fff;font-weight:650} :host([data-theme=dark]) button.primary{color:#181625}:host([data-palette]) button.primary{color:var(--exr-ui-onbrand)}button.primary:hover:not(:disabled){background:color-mix(in srgb,var(--brand) 92%,var(--ink))}button.danger{color:var(--danger)}
svg{width:17px;height:17px;flex-shrink:0;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round;fill:none}
kbd{background:var(--canvas);border:1px solid var(--line);border-bottom-width:2px;border-radius:4px;font:11px/1.35 ui-monospace,SFMono-Regular,Consolas,monospace;padding:2px 5px;white-space:nowrap;color:var(--sub)}
.icon{width:30px;height:30px;flex:none;padding:4px} .grow{flex:1;min-width:0} .muted{color:var(--sub)}.row{display:flex;align-items:center;gap:7px}.buttons{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:6px;margin-top:16px}
.launch{position:fixed;bottom:14px;left:14px;pointer-events:auto;min-height:34px;box-shadow:var(--shadow);background:var(--bg);border:1px solid var(--line);padding:6px 11px;z-index:2}
.bar{position:fixed;top:0;left:0;right:0;height:var(--exr-head,43px);background:var(--bg);border-bottom:1px solid var(--line);display:flex;align-items:center;gap:4px;padding:4px 7px;pointer-events:auto}
/* Native Zen: the small edge is the only pointer target while hidden.
   A visually hidden (not display:none) toolbar stays keyboard-accessible.
   Reveal changes only opacity; no moving targets, layout or canvas resize. */
:host([data-zen]) .bar{height:43px;z-index:3;opacity:0;pointer-events:none}
:host([data-zen]) .bar::before{content:"";position:absolute;inset:0 0 auto;height:5px;pointer-events:auto}
:host([data-zen]) .bar:is(:hover,:has(:focus-visible)){opacity:1;pointer-events:auto}
:host([data-zen]) .bar:is(:hover,:has(:focus-visible))::before{pointer-events:none}
@media(prefers-reduced-motion:no-preference){
  :host([data-zen]:not([data-no-motion])) .bar{transition:opacity min(var(--ease),180ms) var(--settle)}
}
.brand{font-weight:680;justify-content:flex-start;padding:4px 8px}.brand svg{color:var(--brandfg)}.bar .rule{height:17px;width:1px;background:var(--line);margin:0 2px}
/* Keep shell targets physically still while content, focus, or save state changes. */
.tabs{position:relative;display:flex;gap:4px;flex:1;min-width:0;align-items:center;overflow-x:auto;scrollbar-width:thin}
.tab{flex:none;display:flex;align-items:center;max-width:min(220px,100%);gap:1px;border-radius:8px;position:relative;color:var(--sub)}
.tab[aria-current=true]{background:var(--lav);color:var(--brandfg)}
.tab>[role=tab]{font-weight:560}
.tab>button:first-child{min-width:0;flex:1;max-width:190px;justify-content:flex-start;padding:4px 5px 4px 8px}
.tab .close{width:22px;min-height:24px;visibility:hidden;padding:3px;margin-inline-end:2px}
.tab[aria-current=true] .close,.tab:hover .close,.tab:focus-within .close{visibility:visible}
.tab .close svg,.sm{width:13px;height:13px}
.clip{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;unicode-bidi:plaintext}
.bar>.organize{color:var(--brandfg);font-weight:620}
.bar>.map-action{flex:none}.bar>.map-action>svg{width:15px;height:15px}
.bar>.icon[aria-pressed=true]{color:var(--brandfg);background:var(--lav)}
.sidebar{position:fixed;top:var(--exr-head);left:0;bottom:0;width:var(--exr-side);min-width:0;background:var(--canvas);border-right:1px solid var(--line);display:flex;flex-direction:column;pointer-events:auto;overflow:hidden}
.side-head{display:flex;align-items:center;gap:2px;padding:10px 9px 5px}
.ws-name{justify-content:flex-start;flex:1;min-width:0;font-weight:650;letter-spacing:-.012em}
.tabs-mini{display:flex;align-items:center;align-self:flex-start;max-width:calc(100% - 22px);gap:1px;margin:0 11px 9px;padding:2px;background:var(--wash);border-radius:9px}
.tabs-mini button{width:31px;height:26px;min-height:26px;border-radius:7px;color:var(--sub)}
.tabs-mini button{flex:1 1 31px;min-width:24px}
.tabs-mini button:hover:not(:disabled){color:var(--ink);background:var(--bg)}
.tabs-mini button[aria-pressed=true]{color:var(--brandfg);background:var(--bg);box-shadow:0 1px 2px #0001}
.search-wrap{display:flex;gap:4px;align-items:center;padding:0 9px 8px}
.search-wrap input{width:100%;flex:1;min-width:30px;font-size:13px;min-height:30px;padding:4px 9px;border-radius:7px}
.search-wrap button{min-width:28px;width:28px}
.search-return{padding:0 9px 7px;gap:0;color:var(--brandfg);font-size:13px}.search-return .grow{justify-content:flex-start}
.search-scope{max-width:100%;background:var(--wash);margin-bottom:10px;font-size:13px}
.board-count{font-size:13px;padding:10px 2px 5px}
.board-results{padding:3px}
.board-match{display:flex;align-items:stretch;flex-direction:column;text-align:start;width:100%;gap:2px;padding:8px 10px}
.board-match>span{white-space:normal;overflow-wrap:anywhere}.board-match small{font-size:12px}.board-match mark{color:var(--brandfg);background:var(--lav);font-weight:650;border-radius:3px}
.board-match-ring{position:fixed;pointer-events:none;border-radius:6px;border:2px solid var(--brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--brand) 20%,transparent)}
.tree{flex:1;overflow:auto;overflow-anchor:none;overscroll-behavior:contain;position:relative;min-height:90px;padding:0 6px 8px;scrollbar-width:thin;scrollbar-gutter:stable;contain:layout paint}
.tree:focus-visible{outline-offset:-2px;border-radius:5px}
.item{height:30px;display:flex;align-items:center;gap:6px;white-space:nowrap;border-radius:7px;padding-right:6px;user-select:none;cursor:default}
.item svg{width:15px;height:15px;color:var(--sub)}
.item .arrow{width:13px;display:flex;min-width:13px}
.item .arrow svg{width:12px}
.item:hover{background:var(--wash)}
.item[aria-selected=true]{background:color-mix(in srgb,var(--lav) 66%,var(--canvas))}
.item.current .name{font-weight:650}
.item[aria-current=true]{background:var(--lav);color:var(--brandfg)}
.item[aria-current=true]>.name{font-weight:650}
.item[aria-current=true]>svg{color:var(--brandfg)}
/* A field of color is the entire active marker. Do not draw a left stripe.
   Keyboard focus is a separate full outline; it never decorates a mouse click. */
.tree:focus-visible .item.focused{outline:2px solid var(--brand);outline-offset:-2px}
.tree:focus-visible:has(.item.focused){outline:none}
.item .star svg{width:12px;color:var(--brandfg)}
.item .star,.folder-pin{display:flex;align-items:center}
.item .folder-pin svg{width:13px;color:var(--brandfg);fill:color-mix(in srgb,var(--brand) 18%,transparent)}
.item .name{min-width:0}
.item small{max-width:38%;margin-left:auto}
.item .name+.star,.item .name+.folder-pin{margin-left:auto}
.item,.folder-name{--folder-ink:var(--folder-color-light);--mark-ink:var(--folder-highlight-light)}
:host([data-theme=dark]) :is(.item,.folder-name){--folder-ink:var(--folder-color-dark);--mark-ink:var(--folder-highlight-dark)}
.item.has-folder-color>svg,.folder-name.has-folder-color svg{color:var(--folder-ink);stroke-width:1.9}
.item.has-folder-highlight:not([aria-selected=true]),.folder-name.has-folder-highlight{background:color-mix(in srgb,var(--mark-ink) 14%,var(--canvas))}
.item.has-folder-highlight:hover:not([aria-selected=true]){background:color-mix(in srgb,var(--mark-ink) 22%,var(--canvas))}
.item.has-folder-highlight[aria-selected=true]{background:color-mix(in srgb,var(--mark-ink) 13%,var(--lav));color:var(--ink)}
.item.has-folder-highlight[aria-selected=true] .name{font-weight:600}
.cover.sort-surface{background:transparent;place-items:start;grid-template-columns:minmax(0,1fr);padding:clamp(8px,var(--sort-top),max(8px,100dvh - 285px)) 9px 8px}
.dialog.sort-options{width:min(100%,312px);max-height:calc(100dvh - 16px);border-radius:12px;padding:12px 14px 14px}
.sort-options h2{font-size:16px}
.sort-options .heading{margin-bottom:6px}
.sort-option{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:13px;padding:4px 0}
.sort-option select{width:70%;min-width:0;text-overflow:ellipsis;cursor:pointer}
.sort-clear{margin:6px 0;font-size:13px;color:var(--sub);cursor:pointer;min-width:0}
.sort-clear input[type=checkbox]{accent-color:var(--brand);margin:0;flex:none}
.sort-options .buttons{margin-top:10px}
.sort-options button:first-child{color:var(--sub)}
.dialog.folder-picker{width:min(100%,402px);min-width:0}
.cover:has(>.folder-picker,>.sort-options,.move-summary){z-index:9;grid-template-columns:minmax(0,1fr)}
.folder-name{display:flex;align-items:center;gap:8px;background:var(--canvas);border:1px solid var(--line);border-radius:9px;padding:3px 10px;cursor:text}
.folder-name>svg{width:15px;color:var(--sub);opacity:.7}
.folder-name:is(:hover,:focus-within)>svg{opacity:1}
.folder-name:focus-within{outline:2px solid var(--brand);outline-offset:1px}
.folder-name input[type=text]{min-width:0;cursor:text;background:transparent;border:0;outline:none;font-weight:600;font-size:16px;padding:4px}
.folder-glyph{display:flex;color:var(--sub)}
.folder-glyph svg{width:20px;height:20px}
.folder-location{font-size:12px;color:var(--sub);margin:6px 2px 0}
.folder-label{font-size:13px;font-weight:600;margin:12px 0 4px}
.folder-label button{font-size:12px;font-weight:500;color:var(--sub)}
.folder-label input.folder-hex{width:80px;min-height:28px;border-radius:6px;padding:4px 7px;font:12px ui-monospace,SFMono-Regular,Consolas,monospace;font-variant-numeric:tabular-nums}
.folder-label input[aria-invalid=true]{border-color:var(--danger)}
.folder-label input[type=color]{width:30px;height:28px;padding:2px 4px}
.folder-label input[type=color]::-webkit-color-swatch-wrapper{padding:2px 0}
.folder-label input[type=color]::-webkit-color-swatch{border:1px solid color-mix(in srgb,var(--ink) 12%,transparent);border-radius:4px}
.folder-strip{display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));gap:4px}
.folder-strip button{min-width:0;min-height:31px;padding:3px;color:var(--sub)}
.folder-strip button[aria-checked=true]{background:var(--lav);color:var(--brandfg)}
.folder-strip button[aria-checked=true] svg{stroke-width:2}
.folder-strip .swatch{display:block;width:18px;height:18px;border:1px solid color-mix(in srgb,var(--ink) 12%,transparent);border-radius:50%}
.folder-strip .none{background:linear-gradient(135deg,transparent 46%,var(--sub) 46% 54%,transparent 54%);border-color:var(--sub)}
.folder-strip [aria-checked=true] .swatch{outline:1.5px solid var(--brandfg);outline-offset:2px}
.folder-error:not(:empty){font-size:13px;line-height:1.35;color:var(--danger);margin-top:10px}
@media(max-height:550px){
  .cover:has(>.folder-picker){padding-block:8px}
  .dialog.folder-picker{max-height:calc(100dvh - 16px);padding-block:14px}
  .folder-picker .folder-label{margin-top:7px}
}
.move-summary{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 14px;align-items:baseline;margin:4px 0 0}
.move-summary dt{font-size:12px;color:var(--sub)}
.move-summary dd{margin:0;overflow-wrap:anywhere;unicode-bidi:plaintext}
.move-summary .move-paths{max-height:26dvh;overflow:auto}
.move-paths div+div{margin-top:4px}
.item[data-drop=before],.item[data-drop=after]{position:relative}
.item[data-drop=before]::after,.item[data-drop=after]::after{content:"";position:absolute;left:var(--line-start,6px);right:3px;height:2px;background:var(--brand);pointer-events:none;border-radius:3px}
.item[data-drop=before]::before,.item[data-drop=after]::before{content:"";position:absolute;left:calc(var(--line-start,6px) - 4px);width:7px;height:7px;box-shadow:0 0 0 2px var(--canvas);background:var(--brand);border-radius:50%;pointer-events:none}
.item[data-drop=before]::after{top:0}.item[data-drop=after]::after{bottom:0}
.item[data-drop=before]::before{top:-2px}.item[data-drop=after]::before{bottom:-2px}
.item[data-drop=into],.side-head[data-drop=into] .ws-name{outline:2px solid var(--brand);outline-offset:-2px;background:var(--lav);color:var(--brandfg)}
.explorer-drop-hint{position:fixed;z-index:5;pointer-events:none;font-size:13px;line-height:1.3;font-weight:560;border:1px solid var(--line);border-radius:8px;padding:6px 10px;background:var(--bg);color:var(--brandfg);box-shadow:var(--shadow);max-width:min(320px,94vw);max-height:5.1em;overflow:hidden;overflow-wrap:anywhere;unicode-bidi:plaintext}
.explorer-drop-hint.blocked{color:var(--sub)}
@media(max-width:370px){
  .folder-strip{gap:2px}.folder-strip button{min-height:28px;padding:2px}
  .folder-strip .swatch{width:16px;height:16px}
  .folder-picker .buttons{gap:3px}
}
.empty{padding:14px 10px;color:var(--sub);font-size:13px}
.foot{display:flex;align-items:center;gap:4px;flex-wrap:nowrap;border-top:1px solid var(--line);padding:5px 8px;min-height:40px}
.status{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;justify-content:flex-start;font-size:12px;color:var(--sub);gap:6px}
.bar>.status{flex:0 0 12.25em} /* autosave changes must not shift adjacent buttons under the pointer */
.status::before{content:"";display:block;width:9px;height:9px;flex:none;border:1.5px solid currentColor;border-radius:50%;opacity:.8}
.status[data-state=saved]::before{width:9px;height:5px;border:0;border-left:1.6px solid currentColor;border-bottom:1.6px solid currentColor;border-radius:0;transform:rotate(-45deg) translateY(-1px)}
.status[data-state=pending]::before{border-style:dashed}
.status.issue{color:var(--danger);font-weight:600}
.status.issue::before{border-radius:2px;transform:rotate(45deg)}
.grip{position:fixed;top:var(--exr-head);bottom:0;width:7px;cursor:col-resize;pointer-events:auto;touch-action:none;z-index:2}.grip:hover,.grip:focus-visible,.grip.drag{background:color-mix(in srgb,var(--brand) 35%,transparent)}.side-grip{left:calc(var(--exr-side) - 4px)}.split-grip{right:calc(var(--exr-second) - 4px)}.split{position:fixed;top:var(--exr-head);right:0;bottom:0;width:var(--exr-second);background:var(--bg);border-left:1px solid var(--line);pointer-events:auto}.split-loading{display:grid;place-items:center;padding:12px;text-align:center;color:var(--sub);cursor:progress}.pdf-dock{width:100%;height:100%;min-width:0;min-height:0}.private-drop{flex:none;height:66px;padding:0 8px}.private-drop iframe{display:block;width:100%;height:100%;border:0}.split iframe{display:block;width:100%;height:100%;border:0}
/* Physical placement is independent of document/renderer identity. */
:host([data-secondary-left]) .split{left:var(--exr-side);right:auto;border-left:0;border-right:1px solid var(--line)}
:host([data-secondary-left]) .split-grip{left:calc(var(--exr-side) + var(--exr-second) - 4px);right:auto}
.split-drop-overlay{position:fixed;display:flex;inset:var(--exr-head) 0 0 var(--exr-side);pointer-events:auto;z-index:3}
.split-drop-overlay[hidden]{display:none}.split-drop-target{flex:1;display:grid;place-items:center;min-width:0;border:2px dashed transparent}
.split-drop-target span{border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);padding:6px 12px;box-shadow:var(--shadow);pointer-events:none}
.split-drop-target.over{background:color-mix(in srgb,var(--brand) 10%,transparent);border-color:var(--brand)}
/* Keep every modal above workspace resize dividers and drag targets. */
.cover{position:fixed;inset:0;z-index:6;pointer-events:auto;display:grid;place-items:center;padding:18px;background:#15132055}.cover.full{background:var(--canvas)}
.dialog{max-height:min(86dvh,720px);overflow:auto;width:min(100%,460px);padding:20px;border-radius:15px;background:var(--bg);border:1px solid var(--line);box-shadow:var(--shadow)}.dialog.wide{width:min(100%,660px)}.dialog.welcome{width:min(100%,480px);border:0;background:transparent;box-shadow:none;overflow:auto}
h1,h2,h3,p{margin:0}h1{font-size:clamp(27px,5vw,36px);line-height:1.08;letter-spacing:-.04em;font-weight:650}h2{font-size:20px;line-height:1.25;letter-spacing:-.02em}h3{font-size:13px;font-weight:650}.dialog p{color:var(--sub);margin:12px 0;line-height:1.55}.dialog .heading{margin-bottom:13px}.dialog .namebox{width:100%}.welcome .badge{display:grid;place-items:center;width:46px;height:46px;border:1px solid var(--line);border-radius:11px;background:var(--bg);color:var(--brandfg);margin-bottom:17px}.badge svg{width:27px;height:27px}.welcome .buttons{justify-content:flex-start}.welcome .primary{min-height:38px;padding:6px 13px}.welcome-extra{margin-top:18px;display:flex;align-items:center;flex-wrap:wrap;gap:4px;font-size:13px}.welcome-extra button{padding:4px 7px;color:var(--sub)}
.menu{position:fixed;min-width:190px;max-width:min(340px,90vw);max-height:min(460px,72vh);overflow:auto;pointer-events:auto;background:var(--bg);box-shadow:var(--shadow);border:1px solid var(--line);border-radius:11px;padding:5px;z-index:7}.menu button{width:100%;justify-content:flex-start;text-align:start}.menu button[aria-checked=true]{background:var(--lav);color:var(--brandfg)}.menu hr{border:0;border-top:1px solid var(--line);margin:3px}
.toast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:8px 14px;max-width:min(94vw,550px);pointer-events:none;z-index:8}.toast:empty{display:none}.sr{position:absolute;clip:rect(0,0,0,0);clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap}
.section{margin:12px 0 4px;color:var(--sub);font-weight:700;font-size:12px}.command,.field{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--line);padding:6px 0}.command button{min-width:48px}.field input[type=number]{width:83px}.list{max-height:45vh;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-gutter:stable}.pick{display:flex;width:100%;text-align:start;justify-content:flex-start;gap:8px}.pick small{margin-left:auto;color:var(--sub)}.form-error{min-height:1em;color:var(--danger);font-size:13px;margin:6px 0}
.demo{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:16px 0;padding:12px;border:1px solid var(--line);border-radius:8px}.demo span{height:33px;display:grid;place-items:center;border:1px solid var(--line);border-radius:6px;background:var(--bg)}.demo span.on{color:var(--brandfg);background:var(--lav);border-color:var(--brand)}
.browser-managed{display:block;color:var(--sub);font-size:12px;line-height:1.35;margin:2px 0}
.pick.recovery-item{display:grid;grid-template-columns:17px minmax(0,1fr);gap:2px 8px;padding-block:7px}
.pick.recovery-item>.clip{grid-column:2;white-space:normal;overflow-wrap:anywhere;margin-left:0}
.board-picker{max-width:100%;min-width:0}.board-picker::file-selector-button{border:1px solid var(--line);border-radius:6px;background:var(--wash);color:var(--ink);font:inherit;padding:5px 8px;margin-inline-end:7px;cursor:pointer}
/* Opacity on interactive surfaces leaves hit targets fixed. Only icon ink
   and the pointer-transparent toast travel. Never animate native canvas size,
   row height, the split divider, a shadow blur, or off-screen virtual rows. */
@keyframes rev-surface-in{from{opacity:0}to{opacity:1}}
@keyframes rev-toast-in{from{opacity:0;transform:translate(-50%,5px)}to{opacity:1;transform:translate(-50%,0)}}
@media (prefers-reduced-motion:no-preference) {
  :host(:not([data-no-motion])) :is(.dialog,.menu){animation:rev-surface-in var(--ease) var(--settle)}
  :host(:not([data-no-motion])) .toast:not(:empty){animation:rev-toast-in var(--ease) var(--settle)}
  :host(:not([data-no-motion])) :is(button,.tab,.item,.demo span){
    transition:background-color min(var(--ease),160ms) var(--settle),color min(var(--ease),140ms) var(--settle)
  }
  :host(:not([data-no-motion])) button>svg{transition:transform min(var(--ease),180ms) var(--settle)}
  :host(:not([data-no-motion])) button:active:not(:disabled)>svg{
    transform:scale(.9);transition-duration:min(var(--ease),75ms);transition-timing-function:var(--press)
  }
}
@media(max-width:780px){.bar>.status{flex:0 0 30px;padding:4px;justify-content:center;gap:0}.bar>.status>.clip{display:none}}
@media(max-width:650px){.brand span,.bar>.rule{display:none}.bar{gap:1px;padding:4px 3px}.dialog{padding:16px}.tabs-mini{gap:1px}.tab{max-width:min(150px,100%)}.bar>.map-action{width:30px;min-width:30px;max-width:30px;padding:4px}.bar>.map-action>.clip{display:none}.bar>button[data-update-notice]>.clip{display:none}}
@media(max-height:470px){.dialog{max-height:calc(100dvh - 16px)}.cover{padding:8px}.sidebar{overflow-y:auto}.tree{min-height:60px}.side-head{padding-top:4px}.tabs-mini{margin-bottom:5px}}
@media(forced-colors:active){
  .item[data-drop=before]::after,.item[data-drop=after]::after{background:Highlight}
  .folder-strip button[aria-checked=true]{outline:2px solid Highlight;outline-offset:-2px}
  .folder-strip .swatch{forced-color-adjust:none}
  .item[aria-current=true] .name{text-decoration:underline;text-underline-offset:2px}
  .tab[aria-current=true],.item[aria-selected=true],.tabs-mini button[aria-pressed=true]{outline:1px solid Highlight;outline-offset:-2px}
  .tree:focus-visible .item.focused{outline:2px dashed CanvasText}
}
/* Preferences share the shell colors but own their two-dimensional layout. */
.dialog.studio{position:relative;width:min(100%,972px);height:min(86dvh,740px);max-height:calc(100dvh - 32px);padding:0;border-radius:18px;overflow:hidden;background:var(--bg);box-shadow:0 24px 86px -24px #17151f52,0 2px 8px #17151f14;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.studio-frame{height:100%;display:grid;grid-template-columns:clamp(195px,24%,239px) minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
.studio-rail{grid-row:1/-1;min-height:0;min-width:0;display:flex;flex-direction:column;background:var(--canvas);border-right:1px solid var(--line);padding:24px 12px 12px;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
.studio-rail-head{padding:0 4px}.studio-title{display:flex;align-items:center;gap:9px;font-weight:670;font-size:20px;letter-spacing:-.045em;padding:0 2px;margin-bottom:16px}
.studio-title svg{width:25px;height:25px;padding:4px;border-radius:8px;background:var(--lav);color:var(--brandfg)}
.studio-search{position:relative}.studio-search svg{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--sub);width:14px;height:14px;pointer-events:none}
.studio-search input[type=search]{width:100%;font-size:13px;padding:8px 8px 8px 31px;border:1px solid var(--line);border-radius:8px;background:var(--bg);height:34px}
.studio-nav{display:flex;flex-direction:column;gap:2px;margin:17px 0 14px}
.studio-jump{width:100%;min-height:36px;text-align:left;justify-content:flex-start;padding:7px 10px;font-size:13px;font-weight:500;border-radius:7px;gap:10px;white-space:nowrap}
.studio-jump svg{width:16px;height:16px;color:var(--sub)}
.studio-jump[aria-current=location]{background:var(--lav);color:var(--brandfg);font-weight:630}.studio-jump[aria-current=location] svg{color:var(--brandfg)}
.studio-version{display:flex;align-items:center;gap:1px;margin-top:auto;padding:8px 0 0;border-top:1px solid var(--line);color:var(--sub);font-size:12px;min-width:0}
.studio-version button{font-size:12px;min-width:0}.studio-version svg{width:13px;height:13px}.studio-version small{margin-left:auto;padding-right:4px}
.studio-body{position:relative;min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-gutter:stable;padding:26px clamp(16px,3.1vw,38px) 12px}
.studio-section{min-width:0;padding:16px 0 26px;scroll-margin-top:14px;border-bottom:1px solid var(--line)}.studio-section:first-child,.studio-section[hidden]+.studio-section{padding-top:0}.studio-section:last-of-type{border:0;padding-bottom:12px}
.studio-section h2{font:650 clamp(21px,2.3vw,27px)/1.2 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;letter-spacing:-.045em;color:var(--ink);margin:0 25px 6px 0}
.studio-section h2:focus:not(:focus-visible){outline:none}.studio .studio-description{margin:4px 20px 16px 0;color:var(--sub);font-size:13px;line-height:1.55}
.studio .studio-section-body>.field,.studio-radio .field,.studio-paper .field{min-height:43px;border-bottom:1px solid var(--line);padding:6px 0;gap:12px;font-size:13px}
.studio-section-body>.field:last-child,.studio-radio .field:last-child{border-bottom:0}
.studio .field>span,.studio .field>div{min-width:0}.studio .field select{min-width:76px;max-width:55%;font-size:13px}
.studio .field input[type=number]{width:83px;max-width:40%;height:31px;text-align:right;padding:4px 8px;font-variant-numeric:tabular-nums}
.studio .studio-close{display:grid;place-items:center;position:absolute;right:12px;top:12px;border-radius:50%;background:var(--bg);color:var(--sub);z-index:2;width:26px;min-height:26px;height:26px}
.studio-close svg{width:14px;height:14px}.studio-close:hover{background:var(--wash)}
.studio-footer{grid-column:2;display:flex;align-items:center;gap:12px;min-height:48px;border-top:1px solid var(--line);padding:8px clamp(16px,3.1vw,38px);background:var(--bg)}
.studio-footer .form-error{flex:1;min-width:0;margin:0;line-height:1.35;color:var(--sub);overflow:auto;max-height:5em}
.studio-footer .primary{min-width:68px;font-size:13px;border-radius:8px}
.studio-empty{color:var(--sub);text-align:center;padding:40px 10px}.studio .field-note{display:block;color:var(--sub);font-size:12px;font-weight:400;line-height:1.45}
input.studio-switch{appearance:none;-webkit-appearance:none;display:inline-block;vertical-align:middle;position:relative;width:35px;min-width:35px;height:21px;border:1px solid color-mix(in srgb,var(--sub) 65%,var(--bg));border-radius:999px;background:color-mix(in srgb,var(--sub) 40%,var(--bg));margin:2px 0;cursor:pointer}
input.studio-switch:before{content:"";display:block;width:15px;height:15px;border-radius:50%;position:absolute;top:2px;left:2px;background:#fff;box-shadow:0 1px 3px #0004}
input.studio-switch:checked{background:var(--brand);border-color:var(--brand)}input.studio-switch:checked:before{transform:translateX(14px);background:var(--exr-ui-onbrand,#fff)}
:host([data-theme=dark]:not([data-palette])) input.studio-switch:checked:before{background:#181625}
.studio .field:has(.studio-switch),.paper .field:has(.studio-switch){cursor:pointer}
.studio input[type=radio]{accent-color:var(--brand)}
@media(prefers-reduced-motion:no-preference){:host(:not([data-no-motion])) .studio-switch:before{transition:transform min(140ms,var(--ease)) var(--settle)}:host(:not([data-no-motion])) .studio-switch{transition:background-color min(140ms,var(--ease))}}
.theme-hero{border:1px solid var(--line);border-radius:12px;overflow:hidden;margin:4px 0 8px;background:var(--canvas)}
.theme-stage{padding:16px 10%;background:var(--sw-wash);line-height:0}.theme-stage svg{display:block;width:100%;height:auto;min-height:70px;max-height:125px;overflow:visible;stroke:none;fill:none}
.theme-caption{display:flex;gap:9px;align-items:center;padding:9px 13px;background:var(--bg);min-height:37px;border-top:1px solid var(--line)}
.theme-caption strong{font-size:13px;font-weight:620}.theme-caption small{color:var(--sub);font-size:12px}
.theme-ramp{display:flex;margin-left:auto;align-items:center;padding-left:5px}.theme-ramp i{width:16px;height:16px;border-radius:50%;border:1px solid var(--line);margin-left:-4px}
.theme-tools,.transfer-actions{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin:9px 0}
.theme-tools button,.transfer-actions button,.studio-key-editor>button,.key-suggestions button:not(.key-result),.studio-section-body>button{border:1px solid var(--line);background:var(--canvas);font-size:12px;min-height:30px;padding:4px 9px}
.theme-tools button[aria-expanded=true],.theme-mode button[aria-pressed=true]{color:var(--brandfg);background:var(--lav)}
.theme-gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:7px;margin:12px 0}
.theme-gallery .theme-card{min-width:0;display:flex;align-items:stretch;gap:6px;flex-direction:column;justify-content:flex-start;text-align:start;border:1px solid var(--line);background:var(--bg);color:var(--ink);padding:6px;font-size:11px;border-radius:8px}
.theme-card[aria-pressed=true]{outline:1px solid var(--brand);border-color:var(--brand);font-weight:650}
.theme-strip{display:flex;height:15px;border-radius:3px;overflow:hidden}.theme-strip i{flex:1}.theme-strip i:first-child{flex:2}
.theme-advanced{background:var(--canvas);border:1px solid var(--line);border-radius:10px;margin:12px 0;padding:12px}
.theme-mode{display:flex;align-items:center;gap:4px}.theme-mode button{font-size:12px}.theme-mode button:last-child{margin-left:auto}
.theme-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(156px,1fr));gap:8px 14px;margin:11px 0}
.theme-role{display:grid;gap:4px;min-width:0;font-size:12px}.theme-role .accent-controls{justify-content:flex-start}
.studio .accent-controls{flex-wrap:wrap;justify-content:flex-end;min-width:0}.studio .accent-controls input[type=text]{font-size:12px;width:6.4rem;min-width:0;padding:4px 7px}
.studio .accent-controls input[type=color]{width:33px;height:29px;padding:2px}.studio .accent-controls button{font-size:12px}
.studio .theme-role .accent-controls{justify-content:flex-start}
.studio .paper .section{font-size:14px;font-weight:625;color:var(--ink);margin:15px 0 7px}.studio-paper{margin:0 0 8px}.paper-backing{margin-top:7px}
.paper-backing .field{font-size:13px}.paper-backing .field:first-child{border-top:1px solid var(--line)}
.studio .paper .note,.studio .paper .problem{margin:5px 0;font-size:12px}
.shape-stage{position:sticky;top:0;background:var(--canvas);border:1px solid var(--line);border-radius:10px;margin:14px 0 8px;z-index:1;pointer-events:none}
.shape-stage svg{display:block;width:100%;height:86px;stroke:none;fill:none;background-color:#faf9f6;border-radius:9px 9px 0 0;background-image:radial-gradient(#d6d5ce .7px,transparent .9px);background-size:10px 10px}
.shape-stage figcaption{text-align:center;color:var(--sub);font-size:11px;padding:3px 8px;font-variant-numeric:tabular-nums;border-top:1px solid var(--line)}
.studio-key-editor{min-width:0}.studio-key-editor>input[type=search]{width:100%;margin:2px 0 8px}
.key-columns,.studio-commands .command{display:grid;grid-template-columns:minmax(100px,1fr) minmax(68px,auto) minmax(68px,auto);align-items:center;column-gap:9px}
.key-columns{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--sub);margin:8px 0 0}
.key-columns span:not(:first-child){text-align:center}
.studio-commands .command{padding:5px 0;min-height:39px;font-size:13px}
.studio-commands .section{position:sticky;top:0;padding:4px 0;background:var(--bg);z-index:1}
.key-cell{display:flex;align-items:center;justify-content:flex-end;gap:2px;min-width:0}
.key-record{width:100%;min-width:0!important;min-height:29px;border:1px solid var(--line);border-radius:6px;padding:3px 5px}
.key-record kbd,.studio .command>kbd{border:0;background:none;font-size:11px;color:var(--ink);padding:0;white-space:normal;overflow-wrap:anywhere}
.studio .command>kbd{text-align:center}.locked-alternate{color:var(--sub);text-align:center}
.key-cell .key-reset{width:20px;min-width:20px;min-height:24px;padding:1px}.key-reset svg{width:12px;height:12px}
.key-assignment{position:sticky;top:0;background:var(--wash);border:1px solid var(--line);border-radius:8px;padding:8px;display:flex;align-items:center;flex-wrap:wrap;gap:5px;z-index:2}
.key-assignment>span{flex:1 1 100%}.key-assignment>input{flex:1;min-width:90px}.key-assignment>button{font-size:12px}
.key-suggestions{display:grid;justify-items:start;gap:2px}.key-result{font-size:13px;justify-content:flex-start;color:var(--brandfg)}
.transfer-pending{border:1px solid var(--line);background:var(--canvas);border-radius:9px;padding:10px;display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.transfer-pending span{flex:1 1 100%;font-size:13px}
@media(max-width:700px){
  .dialog.studio{height:min(91dvh,780px);max-height:calc(100dvh - 16px);border-radius:13px}
  .studio-frame{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto}
  .studio-rail{grid-row:auto;padding:10px 12px 0;overflow:hidden;border-right:0;border-bottom:1px solid var(--line)}
  .studio-rail-head{display:flex;align-items:center;gap:10px;padding:0 26px 0 0}.studio-title{margin:0;font-size:17px;gap:5px}.studio-title svg{width:21px;height:21px}
  .studio-search{flex:1;min-width:0}.studio-search input[type=search]{height:30px;min-height:30px}
  .studio-nav{flex-direction:row;overflow-x:auto;flex:none;scrollbar-width:thin;margin:7px 0 0;padding:0 0 6px;gap:4px}
  .studio-jump{width:auto;min-height:28px;font-size:12px;padding:4px 8px;flex:none}.studio-jump svg{display:none}
  .studio-version{display:none}.studio-footer{grid-column:1;min-height:44px;padding:6px 14px}
  .studio-body{padding:14px 15px;scrollbar-gutter:auto}.studio-close{top:10px!important;right:8px!important}
  .theme-stage{padding:10px 5%}.studio-commands .command,.key-columns{grid-template-columns:minmax(74px,1fr) minmax(54px,24%) minmax(54px,24%);gap:5px}
  .studio-section h2{margin-right:0}.shape-stage{top:-4px}
}
@media(max-width:390px){
  .cover:has(.studio){padding:4px}.dialog.studio{max-height:calc(100dvh - 8px);height:96dvh}
  .studio-title svg{display:none}.studio-body{padding:12px}.studio .field:has(.accent-controls){flex-wrap:wrap}
  .studio .studio-section-body>.field,.studio-radio .field{gap:6px}.theme-gallery{grid-template-columns:repeat(3,minmax(0,1fr))}
  .studio .studio-switch{margin-right:2px}.studio-version{display:none}
}
@media(max-height:430px){.dialog.studio{height:calc(100dvh - 12px);max-height:calc(100dvh - 12px)}.shape-stage{position:static}.studio-rail{padding-top:6px}.studio-body{padding-top:10px}}
@media(forced-colors:active){.studio-switch{appearance:auto;forced-color-adjust:auto}.studio-switch:before{display:none}.studio-jump[aria-current],.theme-card[aria-pressed=true]{outline:2px solid Highlight;outline-offset:-2px}.studio-switch:checked{accent-color:Highlight}.theme-strip,.theme-ramp,.theme-stage{forced-color-adjust:none}}
`;
})();
