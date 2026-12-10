/* The cross-world bridge accepts data, never method names or executable strings.
 * This file also runs directly in the bundled official editor, without a bridge. */
(() => {
  "use strict";
  const finite = Number.isFinite;
  const own = (o, k) => Object.hasOwn(o, k);
  const dict = o => o !== null && typeof o === "object" && !Array.isArray(o);
  const badKey = k => k === "__proto__" || k === "constructor" || k === "prototype";
  const fail = message => { throw new Error(message); };
  const validId = id => typeof id === "string" && id.length > 0 && id.length <= 512 && !badKey(id);
  const persistent = ["gridSize","gridStep","gridModeEnabled","viewBackgroundColor","lockedMultiSelections"];
  const exportState = state => Object.fromEntries(persistent.filter(k => own(state,k)).map(k=>[k,state[k]]));
  const types = new Set("rectangle stickynote diamond ellipse text line arrow freedraw image frame magicframe embeddable iframe custom selection".split(" "));
  function validateElement(e) {
    if (!dict(e) || !validId(e.id) || !types.has(e.type) ||
        ![e.x,e.y,e.width,e.height].every(finite)) fail("Invalid or unsupported Excalidraw element.");
    if ((e.type === "line" || e.type === "arrow" || e.type === "freedraw") &&
        (!Array.isArray(e.points) || !e.points.every(p=>Array.isArray(p)&&finite(p[0])&&finite(p[1])))) fail("Invalid line points.");
    return e;
  }
  function validateElements(els) {
    if (!Array.isArray(els) || els.length > 250000) fail("This scene is missing its elements or is too large.");
    const ids=new Set;
    for(const e of els) { validateElement(e); if(ids.has(e.id))fail("Duplicate element ID.");ids.add(e.id); }
  }
  function validateFiles(files) {
    if (!dict(files)) fail("Invalid Excalidraw image collection.");
    for(const [k,f] of Object.entries(files)) {
      if (!validId(k)||!dict(f)||f.id!==k||typeof f.dataURL!=="string"||
         !/^data:image\/[a-zA-Z0-9.+-]+[;,]/i.test(f.dataURL) || typeof f.mimeType!=="string" || !/^image\//i.test(f.mimeType)) fail("Invalid embedded image.");
    }
  }
  function validateScene(s) {
    if(!dict(s)||s.type!=="excalidraw"||(s.version!==1&&s.version!==2)||!dict(s.appState||{}))fail("Open a standard .excalidraw drawing (version 1 or 2).");
    validateElements(s.elements);validateFiles(s.files||{});
    for(const e of s.elements) if(!e.isDeleted&&e.type==="image"&&e.fileId&&!(own(s.files||{},e.fileId)))fail("A drawing image is missing. The original file was not changed.");
    return s;
  }
  const bump = (e,delta) => ({...e,...delta,version:(Number.isSafeInteger(e.version)?e.version:0)+1,versionNonce:crypto.getRandomValues(new Uint32Array(1))[0]>>>1,updated:Date.now()});
  function translated(elements, ids, dx, dy) {
    const moving=new Set(ids);
    // Move labels and frame contents with their parent, but not all connected shapes.
    let extra;
    do {extra=false; for(const e of elements){if((moving.has(e.containerId)||moving.has(e.frameId))&&!moving.has(e.id)){moving.add(e.id);extra=true;}}} while(extra);
    return elements.map(e=>{
      if(e.isDeleted)return e;
      if(moving.has(e.id)) return bump(e,{x:e.x+dx,y:e.y+dy});
      if(e.type!=="arrow"||!Array.isArray(e.points)||e.points.length<2) return e;
      const start=moving.has(e.startBinding?.elementId),end=moving.has(e.endBinding?.elementId);
      if(!start&&!end) return e;
      if(start&&end)return bump(e,{x:e.x+dx,y:e.y+dy});
      // Keep the other endpoint stationary. Freehand/multi-point bodies remain in scene space.
      const a=e.angle||0, ca=Math.cos(a),sa=Math.sin(a),sx=dx*ca+dy*sa,sy=dy*ca-dx*sa;
      let pts=e.points.map(([x,y],i)=>(start&&i===0||end&&i===e.points.length-1)?[x+sx,y+sy]:[x,y]);
      const [ox,oy]=pts[0]; pts=pts.map(([x,y])=>[x-ox,y-oy]);
      let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
      for(const [x,y] of pts){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
      return bump(e,{x:e.x+ox*ca-oy*sa,y:e.y+ox*sa+oy*ca,points:pts,width:maxX-minX,height:maxY-minY});
    });
  }
  function adapter(api,root,emit,canEdit=()=>true) {
    if(!api||!["getSceneElements","getAppState","getFiles","addFiles","updateScene","onChange"].every(k=>typeof api[k]==="function"))fail("This editor version is not supported.");
    let closed=false,suppress=0,changeRaf=0,viewRaf=0,motion=null,lastEls=api.getSceneElements(),lastFiles=api.getFiles(),lastState="",lastView="",loadedFiles={},extraState={},sequence=0;
    const editable=()=>{if(closed||!canEdit()||api.getAppState().viewModeEnabled)fail("This board is read-only or no longer available.");};
    const active=()=>{if(closed||!canEdit())fail("Editor unavailable on this page.");};
    const getView=()=>{const a=api.getAppState();return {selectedElementIds:{...a.selectedElementIds},editing:!!(a.editingTextElement||a.editingElement||a.editingLinearElement&&a.editingLinearElement.isEditing||a.openDialog||a.activeEmbeddable?.state==="active"||root.querySelector("textarea.excalidraw-wysiwyg")),scrollX:a.scrollX||0,scrollY:a.scrollY||0,zoom:a.zoom?.value||1,width:a.width||root.clientWidth,height:a.height||root.clientHeight,offsetLeft:a.offsetLeft||0,offsetTop:a.offsetTop||0,theme:a.theme==="dark"?"dark":"light",readOnly:!!a.viewModeEnabled,activeTool:a.activeTool?.type||"selection"};};
    const stateSignature=a=>JSON.stringify(exportState(a));
    lastState=stateSignature(api.getAppState());
    function callback(elements,appState,files) {
      if(closed||!canEdit()) return;
      const s=stateSignature(appState), changed=elements!==lastEls||files!==lastFiles||s!==lastState;
      lastEls=elements;lastFiles=files;lastState=s;
      if(changed&&!suppress&&!changeRaf)changeRaf=requestAnimationFrame(()=>{changeRaf=0;if(!closed&&!suppress)emit("change");});
      if(!viewRaf)viewRaf=requestAnimationFrame(()=>{viewRaf=0;if(closed)return;const v=getView(),sig=JSON.stringify(v);if(sig!==lastView){lastView=sig;emit("view",v);}});
    }
    const off=api.onChange(callback);
    const offScroll=typeof api.onScrollChange==="function"?api.onScrollChange(()=>{if(!viewRaf)viewRaf=requestAnimationFrame(()=>{viewRaf=0;if(!closed&&canEdit())emit("view",getView());});}):null;
    const capture=c=>c==="never"?"NEVER":c==="eventual"?"EVENTUALLY":"IMMEDIATELY";
    const safeIds=ids=>{if(!Array.isArray(ids)||ids.length>250000||ids.some(i=>!validId(i)))fail("Invalid selection.");return ids;};
    const selection=ids=>Object.fromEntries(safeIds(ids).map(id=>[id,true]));
    function getScene(includeFiles=true){active();const elements=api.getSceneElements().filter(e=>!e.isDeleted),files={},available=api.getFiles();
      if(includeFiles){for(const id of new Set([...Object.keys(loadedFiles),...elements.filter(e=>e.type==="image"&&e.fileId).map(e=>e.fileId)])){
        const f=available[id]||loadedFiles[id];if(!f)fail("Image data is still loading; refusing an incomplete save.");files[id]=f;}}
      return {type:"excalidraw",version:2,source:"https://excalidraw.com",elements,appState:{...extraState,...exportState(api.getAppState())},files};}
    async function load(s){editable();validateScene(s);const current=++sequence;suppress++;cancelAnimationFrame(changeRaf);changeRaf=0;motion=null;
      try{
        // Validate the entire scene before touching the current drawing.
        loadedFiles={...(s.files||{})};
        extraState=Object.fromEntries(Object.entries(s.appState||{}).filter(([k])=>!persistent.includes(k)&&!badKey(k)));
        if(Object.keys(loadedFiles).length)api.addFiles(Object.values(loadedFiles));
        api.updateScene({elements:s.elements,appState:{gridSize:null,gridModeEnabled:false,viewBackgroundColor:"#ffffff",lockedMultiSelections:{},...exportState(s.appState||{}),selectedElementIds:{},editingGroupId:null,selectedGroupIds:{},scrollX:0,scrollY:0,zoom:{value:1}},captureUpdate:"NEVER"});
        if(s.elements.some(e=>!e.isDeleted)&&typeof api.scrollToContent==="function") api.scrollToContent(s.elements.filter(e=>!e.isDeleted),{fitToContent:true,animate:false});
        await afterPaint();
        if(current===sequence){api.history?.clear?.();lastEls=api.getSceneElements();lastFiles=api.getFiles();lastState=stateSignature(api.getAppState());}
      }finally{suppress--;}return true;}
    function afterPaint(){return new Promise(r=>{const timer=setTimeout(r,90);requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timer);r();}));});}
    const focus=()=>{const target=root.matches(".excalidraw")?root:root.querySelector(".excalidraw")||root;target.focus({preventScroll:true});return true;};
    function command(c) {
      editable();if(!dict(c)||typeof c.type!=="string")fail("Invalid editor command.");
      switch(c.type){
        case "focus": return focus();
        case "penMode":{const a=api.getAppState();if(typeof a.penMode!=="boolean")return false;api.updateScene({appState:{penMode:typeof c.value==="boolean"?c.value:!a.penMode},captureUpdate:"NEVER"});return true;}
        case "select":api.updateScene({appState:{selectedElementIds:selection(c.ids),selectedGroupIds:{},editingGroupId:null},captureUpdate:"NEVER"});return true;
        case "viewport":{const v={};for(const k of ["scrollX","scrollY"])if(finite(c[k]))v[k]=Math.max(-1e9,Math.min(1e9,c[k]));
          if(finite(c.zoom))v.zoom={value:Math.max(.1,Math.min(30,c.zoom))};api.updateScene({appState:v,captureUpdate:"NEVER"});return true;}
        case "patch":{validateElements(c.elements??[]);if(c.files)validateFiles(c.files);const ext=new Map((c.elements||[]).map(e=>[e.id,e]));
          const els=(api.getSceneElementsIncludingDeleted?.()||api.getSceneElements()).map(old=>{if(!ext.has(old.id))return old;const e=ext.get(old.id);ext.delete(old.id);return bump(old,e);});
          for(const e of ext.values())els.push({...e,index:e.index??null,version:e.version||1,versionNonce:e.versionNonce||0,updated:Date.now()});
          if(c.files){api.addFiles(Object.values(c.files));Object.assign(loadedFiles,c.files);}
          api.updateScene({elements:els,...(c.selectedIds?{appState:{selectedElementIds:selection(c.selectedIds)}}:{}),captureUpdate:capture(c.capture)});return true;}
        case "translate":{const ids=c.ids||Object.keys(api.getAppState().selectedElementIds||{});safeIds(ids);
          if(![c.dx??0,c.dy??0].every(n=>finite(n)&&Math.abs(n)<=1e7))fail("Invalid translation.");
          if(c.phase==="start")motion={ids:[...ids]};
          if(c.phase==="end"){if(motion){ // Commit the pending native history delta in one step.
              api.updateScene({elements:[...(api.getSceneElementsIncludingDeleted?.()||api.getSceneElements())],captureUpdate:"IMMEDIATELY"});motion=null;}return true;}
          if(c.dx||c.dy){const els=api.getSceneElementsIncludingDeleted?.()||api.getSceneElements();api.updateScene({elements:translated(els,motion?.ids||ids,c.dx||0,c.dy||0),captureUpdate:motion?"EVENTUALLY":"IMMEDIATELY"});}return true;}
        case "editText":case "undo":case "redo":{focus();const mac=/Mac|iPhone|iPad/.test(navigator.platform);const k=c.type==="editText"?"Enter":"z";const e=new KeyboardEvent("keydown",{key:k,code:k==="Enter"?"Enter":"KeyZ",bubbles:true,cancelable:true,[mac?"metaKey":"ctrlKey"]:c.type!=="editText",shiftKey:c.type==="redo"});root.dispatchEvent(e);return true;}
        case "properties":return afterPaint().then(()=>{const panel=root.querySelector('.selected-shape-actions,.panelColumn,[aria-label="Selected shape actions"]');const b=panel?.querySelector('button:not([disabled]),input:not([disabled]),[tabindex="0"]');if(b){b.focus();return true;}return false;});
        default:fail("Unknown editor command.");
      }}
    function close(){closed=true;if(typeof off==="function")off();if(typeof offScroll==="function")offScroll();cancelAnimationFrame(changeRaf);cancelAnimationFrame(viewRaf);loadedFiles={};}
    return {getScene,load,command,getView,focus,close,elements:()=>{active();return api.getSceneElements();}};
  }
  const api=Object.freeze({adapter,validateScene,translated,exportState});
  Object.defineProperty(globalThis,"RevEditorCore",{value:api,configurable:true});
})();
