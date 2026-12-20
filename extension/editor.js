/* Isolated-world API. Ports carry only explicitly requested active drawing
 * data. No port is a filesystem, extension-storage or background command API. */
(() => {
  "use strict";
  if(top!==window||location.origin!=="https://excalidraw.com")return;
  const local=()=>location.pathname==="/"&&!location.search&&!location.hash;
  let blocked=!local(),enabled=false,s=null,primary;
  let pointerMenu=null;
  function stopMenu(){pointerMenu?.close();pointerMenu=null;}
  window.addEventListener("pagehide",stopMenu,{once:true});
  const events={change:new Set,view:new Set,focus:new Set,app:new Set,lensResize:new Set};
  const on=(k,cb)=>{if(typeof cb!=="function")throw TypeError("Callback required.");events[k].add(cb);return()=>events[k].delete(cb);};
  const fire=(k,...a)=>{for(const cb of events[k])try{cb(...a);}catch{/* independent subscribers */}};
  const allowed=()=>!blocked&&local();
  // A long trusted drag may outlive transient userActivation. Remember only the
  // most recent down on the lens itself; the page never supplies a preference key.
  let lensGestureUntil=0;
  document.addEventListener("pointerdown",e=>{
    if(!e.isTrusted)return;
    lensGestureUntil=e.composedPath().some(n=>n?.classList?.contains?.("exr-selection-magnifier"))?performance.now()+120000:0;
  },true);
  document.addEventListener("pointercancel",()=>{lensGestureUntil=0;},true);
  function link(pane,port,timeout=13000){
    let n=0,closed=false;const pending=new Map;
    port.onmessage=({data:m})=>{if(!m||closed)return;if(m.type){
        if(m.type==="blocked"){blocked=true;enabled=false;stopMenu();return;}
        if(m.type==="connected")return;
        if(!enabled||!allowed())return;
        if(m.type==="change")fire("change",pane);
        else if(m.type==="view"&&m.value&&typeof m.value.zoom==="number")fire("view",{pane,view:m.value});
        else if(m.type==="focus")fire("focus",pane);
        else if(m.type==="lensResize"&&Number.isInteger(m.value)&&m.value>=160&&m.value<=720) {
          const gestureOK=pane==="secondary"||navigator.userActivation?.isActive===true||performance.now()<lensGestureUntil;
          lensGestureUntil=0;if(gestureOK)fire("lensResize",pane,m.value,true);
        }
        else if(m.type==="app"&&pane==="secondary"&&typeof m.value==="string"&&m.value.length<90)fire("app",m.value);
        return;}
      const work=pending.get(m.id);if(!work)return;pending.delete(m.id);clearTimeout(work.timer);
      if(m.ok===true)work.resolve(m.result);else work.reject(Error(m.error||"Editor operation failed."));};
    port.start();
    return {call(op,value){if(closed)return Promise.reject(Error("Editor pane closed."));return new Promise((resolve,reject)=>{const id=++n;
      // Geometry commands yield between native measurements. Give dense
      // selections more time without slowing failure on other operations.
      const mapCommand=op==="command"&&["prepareOrganize","commitOrganize","optimizeConnections"].includes(value?.type);
      const timer=setTimeout(()=>{pending.delete(id);reject(Error(mapCommand?"The editor did not confirm the map update. Check the board before trying again.":"The editor did not respond. No file was saved."));},mapCommand?60000:timeout);
      pending.set(id,{resolve,reject,timer});try{port.postMessage({id,op,value});}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}});},
      close(){closed=true;port.close();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error("Editor pane closed."));}pending.clear();}};
  }
  function connection(){
    if(!primary){const c=new MessageChannel;primary=link("primary",c.port1);window.postMessage({kind:"excalidraw-revamped:local-editor-v1"},location.origin,[c.port2]);}
    return primary;
  }
  function action(pane,op,value){
    if(!allowed()||!enabled)return Promise.reject(Error("Enable a workspace on a plain, editable excalidraw.com page."));
    if(pane==="primary"||pane===undefined)return connection().call(op,value);
    if(pane==="secondary"&&s?.port)return s.port.call(op,value);
    return Promise.reject(Error("The selected pane is unavailable."));
  }
  async function setEnabled(v){if(v===true){if(!allowed())throw Error("This shared or non-local board is protected.");await connection().call("set",true);enabled=true;
      pointerMenu??=globalThis.RevSelectionMode?.mount({win:window,storage:chrome.storage,
        available:()=>enabled&&allowed(),apply:(mode,activate)=>action("primary","command",{type:"selectionMode",mode,activate})});}
    else{enabled=false;stopMenu();await unmountSecondary();if(primary)await primary.call("set",false);}return enabled;}
  function navigation(){if(!local()){blocked=true;enabled=false;stopMenu();void unmountSecondary();}}
  window.addEventListener("hashchange",navigation,true);window.addEventListener("popstate",navigation,true);
  window.navigation?.addEventListener("navigate",ev=>{if(typeof ev.downloadRequest==="string")return;try{const u=new URL(ev.destination.url);if(u.origin!==location.origin||u.pathname!=="/"||u.search||u.hash){blocked=true;enabled=false;stopMenu();void unmountSecondary();}}catch{}});
  document.addEventListener("pointerdown",e=>{if(enabled&&e.isTrusted&&e.target?.closest?.(".excalidraw"))fire("focus","primary");},true);
  async function mountSecondary(container,signal){
    if(!enabled||!allowed())throw Error("Activate a local workspace before opening a split.");
    if(!container||typeof container.append!=="function")throw TypeError("A split container is required.");
    if(signal?.aborted)throw Error("Opening the second canvas was canceled.");
    if(s&&s.frame.parentElement===container)return s.promise;
    await unmountSecondary();
    if(signal?.aborted)throw Error("Opening the second canvas was canceled.");
    const frame=document.createElement("iframe");frame.title="Second Excalidraw canvas";frame.style.cssText="width:100%;height:100%;border:0;display:block;";frame.setAttribute("referrerpolicy","no-referrer");frame.setAttribute("sandbox","allow-scripts allow-same-origin allow-downloads");
    // This is a packaged extension page. It never navigates the top-level tab.
    const url=chrome.runtime.getURL("editor-pane.html"),target=new URL(url),origin=target.protocol+"//"+target.host;
    const state={frame,port:null,promise:null,cancelReady:null};s=state;
    state.promise=new Promise((resolve,reject)=>{
      const settle=(finish,value)=>{clearTimeout(timer);state.cancelReady=null;finish(value);};
      const timer=setTimeout(()=>{settle(reject,Error("The second editor could not load."));if(s===state)void unmountSecondary();},20000);
      state.cancelReady=()=>settle(reject,Error("Opening the second canvas was canceled."));
      frame.addEventListener("load",async()=>{if(s!==state)return;
        const c=new MessageChannel;state.port=link("secondary",c.port1,18000);
        try{frame.contentWindow.postMessage({kind:"excalidraw-revamped:secondary-v1"},origin,[c.port2]);settle(resolve,await state.port.call("ready"));}
        catch(e){settle(reject,e);if(s===state)void unmountSecondary();}
      },{once:true});frame.src=url;container.append(frame);
    });return state.promise;
  }
  async function unmountSecondary(){if(!s)return;const old=s;s=null;old.cancelReady?.();old.port?.close();old.frame.remove();}
  const api={allowed,setEnabled,ready:async(p="primary")=>{const result=await action(p,"ready");if(p==="primary")pointerMenu?.restore();return result;},
    getScene:(p="primary",o)=>action(p,"scene",o?.files!==false),getElements:(p="primary")=>action(p,"elements"),
    getView:(p="primary")=>action(p,"view"),loadScene:(p,sc,view)=>action(p,"load",view?{scene:sc,cameraToken:view.token,camera:view.camera}:sc),command:(p,c)=>action(p,"command",c),focus:(p="primary")=>action(p,"focus"),
    hasUnsavedNativeScene:async()=>allowed()?(await connection().call("info")).nonempty:true,
    mountSecondary,unmountSecondary,onChange:cb=>on("change",cb),onView:cb=>on("view",cb),onFocus:cb=>on("focus",cb),onAppCommand:cb=>on("app",cb),onLensResize:cb=>on("lensResize",cb),
    secondaryConfig:(v)=>action("secondary","config",v),
  };
  Object.defineProperty(globalThis,"RevEditor",{value:Object.freeze(api),configurable:false});
})();
