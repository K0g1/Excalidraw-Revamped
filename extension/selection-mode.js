/* Loaded only by the isolated editor and the packaged split pane. The renderer
 * can receive a tool choice. It cannot ask the extension to write a preference. */
(() => {
  "use strict";
  const key="exr.selectionMode.v1";
  const valid=mode=>mode==="box"||mode==="lasso";
  function preferences(storage,changed) {
    let value=null,revision=0,closed=false;
    const accept=mode=>{
      if(closed||!valid(mode)||mode===value)return;
      value=mode;changed(mode);
    };
    function update(changes,area){
      if(area!=="local"||!Object.hasOwn(changes,key))return;
      ++revision;
      const mode=changes[key]?.newValue;
      accept(mode===undefined?"box":mode);
    }
    storage?.onChanged?.addListener(update);
    const ready=Promise.resolve().then(()=>storage?.local?.get(key)).then(obj=>{
      if(!revision)accept(obj?.[key]);
    }).catch(()=>{});
    return {ready,get:()=>value,async save(mode){
      if(closed||!valid(mode)||!storage?.local?.set)throw Error("Cannot save the selection mode.");
      const ticket=++revision;
      await storage.local.set({[key]:mode});
      // A newer change (including another pane) outranks a slow receipt.
      if(revision===ticket)accept(mode);
    },close(){closed=true;storage?.onChanged?.removeListener?.(update);}};
  }

  // Excalidraw uses the lasso icon in the same toolbar slot in desktop mode
  // and a two-choice pointer control in compact mode. Ignore the extras menu.
  function pointerButton(target){
    const el=target?.closest?.(".ToolIcon");
    if(!el?.closest(".excalidraw .App-toolbar")||el.closest("[inert],[hidden],[aria-hidden=true]"))return null;
    const button=el.matches("button,[role=button]")?el:el.querySelector("input[type=radio]");
    if(!button||button.disabled||button.getAttribute("aria-disabled")==="true")return null;
    const id=button.dataset.testid||el.dataset.testid;
    return id==="toolbar-selection"||id==="toolbar-lasso"||!id&&button.value==="selection"?el:null;
  }
  const choices=[
    ["box","Box select","M5 3h3 M11 3h2 M16 3h3q2 0 2 2v3 M21 11v2 M21 16v3q0 2-2 2h-3 M13 21h-2 M8 21H5q-2 0-2-2v-3 M3 13v-2 M3 8V5q0-2 2-2"],
    ["lasso","Lasso select","M4.5 13C-1 6 9 1 16 4s7 11 0 13c-2 .6-6 1-8.2-.5 M8 15.6A2.4 2.4 0 1 1 3.2 15.6A2.4 2.4 0 1 1 8 15.6 M6 18q1 5 6 3"]
  ];
  const styles=`
    :host{all:initial;position:fixed;z-index:1110;display:block;pointer-events:auto;
      font:14px/1.4 Assistant,Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
      --bg:#fff;--ink:#1b1b1f;--line:#e7e6eb;--wash:#f3f2f5;--on:#ece9ff;--fg:#48439c;--focus:#6965db}
    :host([data-dark]){color-scheme:dark;--bg:#242328;--ink:#f1eff5;--line:#403e47;
      --wash:#333238;--on:#413d63;--fg:#d3d0ff;--focus:#a8a5ff}
    *{box-sizing:border-box}
    div{width:min(182px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;
      padding:5px;border:1px solid var(--line);border-radius:11px;background:var(--bg);
      box-shadow:0 12px 34px -10px #17152540,0 2px 6px #1715250d;color:var(--ink)}
    button{display:flex;align-items:center;gap:10px;width:100%;background:none;cursor:pointer;
      padding:6px 9px;border:0;border-radius:7px;color:inherit;font:inherit;min-height:34px}
    button:hover{background:var(--wash)}
    button[aria-checked=true]{background:var(--on);color:var(--fg);font-weight:600}
    button:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
    svg{width:18px;height:18px;flex:none;stroke:currentColor;stroke-width:1.7;fill:none;
      stroke-linecap:round;stroke-linejoin:round}
    svg:last-child{width:16px;margin-left:auto;stroke-width:2}
    [aria-checked=false] svg:last-child{visibility:hidden}
    p:empty{display:none}p{font-size:13px;margin:6px 9px}
    @media(prefers-reduced-motion:no-preference){div{animation:reveal 100ms ease-out}
      @keyframes reveal{from{opacity:0}to{opacity:1}}}
    @media(forced-colors:active){button:focus-visible{outline-color:Highlight}}
  `;
  function mount({win,storage=win.chrome?.storage,available,apply}){
    const doc=win.document,remove=[];
    let popup=null,closed=false;
    const live=()=>!closed&&available();
    const passive=mode=>{if(mode&&live())Promise.resolve().then(()=>live()&&apply(mode,false)).catch(()=>{});};
    const pref=preferences(storage,mode=>{passive(mode);popup?.paint(mode);});
    const listen=(target,type,fn)=>{
      target.addEventListener(type,fn,true);remove.push(()=>target.removeEventListener(type,fn,true));
    };
    function dismiss(focus=false){
      const p=popup;if(!p)return;
      popup=null;p.host.remove();
      if(focus&&p.trigger.isConnected)(p.trigger.querySelector("input[type=radio]")||p.trigger).focus({preventScroll:true});
    }
    function icon(d){
      const ns="http://www.w3.org/2000/svg",svg=doc.createElementNS(ns,"svg"),path=doc.createElementNS(ns,"path");
      svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
      path.setAttribute("d",d);svg.append(path);return svg;
    }
    function open(trigger){
      dismiss();
      const editor=trigger.closest(".excalidraw"),host=doc.createElement("div");
      host.setAttribute("data-exr-ui","selection-mode");
      host.toggleAttribute("data-dark",editor.matches(".theme--dark,.theme--dark-background-none"));
      // Read only local extension palette variables, never host labels or markup.
      if(doc.documentElement.hasAttribute("data-exr-palette")){
        const css=win.getComputedStyle(editor);
        for(const [token,role] of Object.entries({bg:"bg",ink:"ink",line:"line",wash:"wash",on:"selected",fg:"strong",focus:"accent"})){
          const color=css.getPropertyValue("--exr-ui-"+role).trim();
          if(/^#[0-9a-f]{6}$/i.test(color))host.style.setProperty("--"+token,color);
        }
      }
      const shadow=host.attachShadow({mode:"closed"}),style=doc.createElement("style");
      style.textContent=styles;
      const menu=doc.createElement("div"),status=doc.createElement("p");
      menu.setAttribute("role","menu");menu.setAttribute("aria-label","Selection mode");status.setAttribute("role","status");
      const p=popup={trigger,host,paint:mode=>buttons.forEach((btn,i)=>btn.setAttribute("aria-checked",String(choices[i][0]===mode)))};
      const usable=()=>popup===p&&live()&&host.isConnected&&trigger.isConnected&&!editor.closest("[inert]");
      const buttons=choices.map(([mode,label,path])=>{
        const b=doc.createElement("button");b.type="button";b.tabIndex=-1;
        b.setAttribute("role","menuitemradio");b.append(icon(path),label,icon("m5 12 4.5 4.5L19 7"));
        b.addEventListener("click",async ev=>{
          if(!ev.isTrusted||!usable()||p.busy)return;
          p.busy=true;menu.setAttribute("aria-busy","true");
          let applied=false;
          try{
            if(await apply(mode,true)!==true)throw Error();
            applied=true;
            if(!live())return;
            await pref.save(mode);
            if(popup===p){dismiss();editor.focus({preventScroll:true});}
          }catch{
            if(popup!==p)return;
            if(applied)p.paint(mode);
            status.textContent=applied?"Active here. Couldn’t save this setting.":"Finish editing, then try again.";
          }finally{p.busy=false;menu.removeAttribute("aria-busy");}
        });
        menu.append(b);return b;
      });
      menu.append(status);shadow.append(style,menu);doc.body.append(host);
      const mode=pref.get()||(trigger.dataset.testid==="toolbar-lasso"?"lasso":"box");
      p.paint(mode);
      const r=trigger.getBoundingClientRect(),bounds=editor.getBoundingClientRect();
      const left=Math.max(8,bounds.left+6),right=Math.min(win.innerWidth-8,bounds.right-6);
      host.style.left=Math.max(8,Math.min(right-host.offsetWidth,Math.max(left,r.left-5)))+"px";
      host.style.top=Math.max(8,r.bottom+host.offsetHeight+14<=win.innerHeight?r.bottom+7:r.top-host.offsetHeight-7)+"px";
      const focus=i=>buttons[(i+buttons.length)%buttons.length].focus({preventScroll:true});
      shadow.addEventListener("keydown",e=>{
        e.stopPropagation();if(!e.isTrusted)return;
        const i=buttons.indexOf(shadow.activeElement);
        if(e.key==="Escape"){e.preventDefault();dismiss(true);}
        else if(e.key==="Tab")dismiss(true);
        else if(["Home","End","ArrowDown","ArrowUp","ArrowLeft","ArrowRight"].includes(e.key)){
          e.preventDefault();
          focus(e.key==="Home"?0:e.key==="End"?buttons.length-1:i+(["ArrowUp","ArrowLeft"].includes(e.key)?-1:1));
        }
      });
      shadow.addEventListener("keyup",e=>e.stopPropagation());
      focus(mode==="lasso"?1:0);
    }
    function request(e){
      if(!e.isTrusted||!live()||e.isComposing)return;
      const target=pointerButton(e.target);if(!target)return;
      e.preventDefault();e.stopImmediatePropagation();open(target);
    }
    listen(win,"contextmenu",request);
    // Until there's a saved choice the original toolbar is untouched.
    // Otherwise a repeat click on desktop Box would switch to a temporary
    // lasso. Compact toolbars have their own conflicting secondary picker:
    // use this same chooser there, never a storage write from host markup.
    listen(win,"click",e=>{
      const mode=pref.get();
      if(!mode||!e.isTrusted||!live()||e.button!==0||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey)return;
      const trigger=pointerButton(e.target);
      if(!trigger?.matches('button[data-testid="toolbar-selection"]'))return;
      const compact=trigger.closest(".App-toolbar--compact"),active=trigger.getAttribute("aria-pressed")==="true";
      if(!compact&&(!active||mode!=="box"||!e.detail))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(compact&&active){open(trigger);return;}
      trigger.closest(".excalidraw").focus({preventScroll:true});
      if(compact)Promise.resolve().then(()=>live()&&apply(mode,true)).catch(()=>{});
    });
    listen(win,"keydown",e=>{
      if(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10"||e.altKey&&e.key==="ArrowDown")request(e);
    });
    const outside=e=>{if(popup&&e.target!==popup.host)dismiss();};
    listen(win,"pointerdown",outside);listen(win,"focusin",outside);
    listen(win,"resize",()=>dismiss());listen(win,"blur",e=>{if(e.target===win)dismiss();});
    return {restore:()=>passive(pref.get()),close(){closed=true;dismiss();pref.close();remove.forEach(fn=>fn());}};
  }
  if(typeof module==="object"&&module.exports){module.exports={key,valid,preferences,pointerButton};return;}
  Object.defineProperty(globalThis,"RevSelectionMode",{value:Object.freeze({mount})});
})();
