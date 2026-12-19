/* One compatibility seam for the hosted editor. Never replace the site’s React
 * tree. Walk only the ancestors of its current local drawing surface, stopping
 * at the named public ExcalidrawAPIContext provider. A host change fails closed. */
(() => {
  "use strict";
  if(top!==window || location.origin!=="https://excalidraw.com") return;
  const local=()=>location.pathname==="/"&&!location.search&&!location.hash;
  let blocked=!local(), enabled=false, channel=null, current=null, root=null, api=null;
  const guarded=()=>!blocked&&local();
  function stop(){current?.close();current=null;root=null;api=null;enabled=false;}
  function addr(){if(!local()){blocked=true;stop();channel?.postMessage({type:"blocked"});}}
  window.addEventListener("hashchange",addr,true);window.addEventListener("popstate",addr,true);
  window.navigation?.addEventListener("navigate",e=>{if(typeof e.downloadRequest==="string")return;try{const u=new URL(e.destination.url);if(u.origin!==location.origin||u.pathname!=="/"||u.search||u.hash){blocked=true;stop();channel?.postMessage({type:"blocked"});}}catch{}});
  window.addEventListener("pagehide",()=>{stop();channel?.close();channel=null;},{once:true});
  function discover(){
    const canvas=document.querySelector(".excalidraw canvas");
    if(!canvas) return null;
    let fiber=null,el=canvas;
    for(let i=0;el&&!fiber&&i<12;i++,el=el.parentElement){const k=Object.getOwnPropertyNames(el).find(x=>x.startsWith("__reactFiber$"));if(k)fiber=el[k];}
    for(let i=0;fiber&&i<100;i++,fiber=fiber.return){
      const t=fiber.type, ctx=t?.displayName||t?._context?.displayName;
      if(ctx!=="ExcalidrawAPIContext")continue;
      const a=fiber.memoizedProps?.value;
      if(a&&["getSceneElements","getAppState","getFiles","addFiles","updateScene","onChange"].every(k=>typeof a[k]==="function")){
        return {api:a,root:canvas.closest(".excalidraw")};
      }
    }
    return null;
  }
  async function obtain(){
    for(let t=0;t<45;t++){if(!guarded()||!enabled)throw Error("Shared, read-only and non-local boards are not supported.");
      const seen=discover();
      if(seen && !seen.api.getAppState().isLoading){if(seen.api.getAppState().viewModeEnabled)throw Error("This board is in view-only mode.");
        if(!current||api!==seen.api||root!==seen.root){current?.close();api=seen.api;root=seen.root;current=RevEditorCore.adapter(api,root,(name,value)=>channel?.postMessage({type:name,value}),()=>enabled&&guarded()&&!!root?.isConnected);}
        return current;
      }await new Promise(r=>setTimeout(r,140));
    }throw Error("The live Excalidraw editor API is unavailable. No drawing was changed.");
  }
  const ops=new Set(["set","ready","info","scene","elements","view","load","command","focus"]);
  async function call(m){
    if(!ops.has(m.op))throw Error("Unsupported operation.");
    if(m.op==="set"){if(m.value!==true){stop();return true;}if(!guarded())throw Error("Use a plain local excalidraw.com tab.");enabled=true;return true;}
    if(!guarded())throw Error("Shared and non-local boards are protected.");
    if(m.op==="info"){const s=discover();return {available:!!s,nonempty:s?RevEditorCore.hasNativeContent(s.api.getSceneElements(),s.api.getAppState()):true,readonly:s?!!s.api.getAppState().viewModeEnabled:true};}
    if(!enabled)throw Error("Workspace mode is off.");
    // Cancellation should not discover or initialize a new native renderer.
    if(m.op==="command"&&m.value?.type==="cancelFit"&&(!current||!root?.isConnected))return true;
    if(m.op==="command"&&m.value?.type==="selectionLens"&&m.value.active!==true&&(!current||!root?.isConnected))return true;
    let ed=current&&root?.isConnected?current:await obtain();
    if(m.op==="ready")return {available:true};
    if(m.op==="view")return ed.getView();
    if(m.op==="elements")return ed.elements();
    if(m.op==="scene")return ed.getScene(m.value!==false);
    if(m.op==="load")return ed.load(m.value);
    if(m.op==="focus")return ed.focus();
    if(m.op==="command")return ed.command(m.value);
  }
  window.addEventListener("message",e=>{
    if(e.source!==window||e.origin!==location.origin||e.data?.kind!=="excalidraw-revamped:local-editor-v1"||!e.ports[0]||channel)return;
    const port=e.ports[0];channel=port;
    port.onmessage=async({data:m})=>{if(!m||!Number.isSafeInteger(m.id)||m.id<1||typeof m.op!=="string")return;
      try{const result=await call(m);port.postMessage({id:m.id,ok:true,result});}catch(err){port.postMessage({id:m.id,ok:false,error:String(err?.message||"Editor operation failed").slice(0,220)});}};
    port.start();port.postMessage({type:"connected"});
  },true);
})();
