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
.grip{position:fixed;top:var(--exr-head);bottom:0;width:7px;cursor:col-resize;pointer-events:auto;touch-action:none;z-index:2}.grip:hover,.grip:focus-visible,.grip.drag{background:color-mix(in srgb,var(--brand) 35%,transparent)}.side-grip{left:calc(var(--exr-side) - 4px)}.split-grip{right:calc(var(--exr-second) - 4px)}.split{position:fixed;top:var(--exr-head);right:0;bottom:0;width:var(--exr-second);background:var(--bg);border-left:1px solid var(--line);pointer-events:auto}.pdf-dock{width:100%;height:100%;min-width:0;min-height:0}.private-drop{flex:none;height:66px;padding:0 8px}.private-drop iframe{display:block;width:100%;height:100%;border:0}.split iframe{display:block;width:100%;height:100%;border:0}
/* Physical placement is independent of document/renderer identity. */
:host([data-secondary-left]) .split{left:var(--exr-side);right:auto;border-left:0;border-right:1px solid var(--line)}
:host([data-secondary-left]) .split-grip{left:calc(var(--exr-side) + var(--exr-second) - 4px);right:auto}
.split-drop-overlay{position:fixed;display:flex;inset:var(--exr-head) 0 0 var(--exr-side);pointer-events:auto;z-index:3}
.split-drop-overlay[hidden]{display:none}.split-drop-target{flex:1;display:grid;place-items:center;min-width:0;border:2px dashed transparent}
.split-drop-target span{border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);padding:6px 12px;box-shadow:var(--shadow);pointer-events:none}
.split-drop-target.over{background:color-mix(in srgb,var(--brand) 10%,transparent);border-color:var(--brand)}
.cover{position:fixed;inset:0;pointer-events:auto;display:grid;place-items:center;padding:18px;background:#15132055}.cover.full{background:var(--canvas)}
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
`;
})();
