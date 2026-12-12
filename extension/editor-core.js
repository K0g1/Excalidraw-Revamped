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
  const isDefaultColor = value => value == null || /^$|^(?:#fff|#ffff|#ffffff|#ffffffff)$|^white$|^rgb\(255,255,255\)$|^rgba\(255,255,255,1(?:\.0*)?\)$|^rgb\(255 255 255(?: *\/ *(?:1(?:\.0*)?|100%))?\)$/i.test(typeof value==="string"?value.trim().replace(/\s*([,()])\s*/g,"$1").replace(/\s+/g," "):String(value));
  function hasNativeContent(elements,state) {
    // Dark mode filters the rendered canvas, not the exported drawing color.
    // Do not confuse a user's intentionally dark background with the dark theme.
    return elements.some(e=>!e.isDeleted)||!isDefaultColor(state.viewBackgroundColor)||
      !!state.gridModeEnabled||(finite(state.gridSize)&&state.gridSize!==20)||
      (finite(state.gridStep)&&state.gridStep!==5);
  }
  const types = new Set("rectangle stickynote diamond ellipse text line arrow freedraw image frame magicframe embeddable iframe custom selection".split(" "));
  function validateElement(e) {
    if (!dict(e) || !validId(e.id) || !types.has(e.type) ||
        ![e.x,e.y,e.width,e.height].every(finite)) fail("Invalid or unsupported Excalidraw element.");
    if ((e.type === "line" || e.type === "arrow" || e.type === "freedraw") &&
        (!Array.isArray(e.points) || !e.points.every(p=>Array.isArray(p)&&finite(p[0])&&finite(p[1])))) fail("Invalid line points.");
    if(e.type==="image"&&e.fileId!=null&&!validId(e.fileId))fail("Invalid drawing image ID.");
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
  // Resolve the whole movement against the *current* native scene before writing.
  // A locked child or connector blocks the gesture; silently skipping it would
  // separate a label/frame or leave a bound endpoint pointing at the old box.
  function movePlan(elements, ids, nativeLocks={}) {
    const by=new Map(),children=new Map(),lockedGroups=new Set(),moving=new Set(ids),queue=[...moving];
    const invalid=()=>fail("The selection changed. Select existing elements and try again.");
    const protectedMove=()=>fail("This move includes a locked shape, label, frame, or connector. Nothing was moved.");
    function child(parent,id){if(!parent)return;const list=children.get(parent);if(list)list.push(id);else children.set(parent,[id]);}
    for(const e of elements)if(!e.isDeleted){
      by.set(e.id,e);child(e.frameId,e.id);if(e.containerId!==e.frameId)child(e.containerId,e.id);
      if(e.locked)for(const g of e.groupIds||[])lockedGroups.add(g);
    }
    for(let i=0;i<queue.length;i++){
      const id=queue[i];if(!by.has(id))invalid();
      for(const sub of children.get(id)||[])if(!moving.has(sub)){moving.add(sub);queue.push(sub);}
    }
    // Verify both frame and text-container ancestry. Iterative traversal also
    // rejects cycles and broken parents without risking the JavaScript stack.
    const checked=new Set,checking=new Set;
    function available(id){
      const work=[[id,false]];
      while(work.length){
        const [key,end]=work.pop();if(checked.has(key))continue;
        if(end){checking.delete(key);checked.add(key);continue;}
        const e=by.get(key);if(!e||checking.has(key))invalid();
        if(e.locked||own(nativeLocks,key)&&nativeLocks[key]||
           e.groupIds?.some(g=>lockedGroups.has(g)||own(nativeLocks,g)&&nativeLocks[g]))protectedMove();
        checking.add(key);work.push([key,true]);if(e.frameId)work.push([e.frameId,false]);if(e.containerId)work.push([e.containerId,false]);
      }
    }
    for(const id of moving)available(id);
    for(const e of elements)if(!e.isDeleted&&e.type==="arrow"&&(moving.has(e.startBinding?.elementId)||moving.has(e.endBinding?.elementId))){
      available(e.id);for(const id of children.get(e.id)||[])available(id);
    }
    return moving;
  }
  function translated(elements, ids, dx, dy, nativeLocks={}, touched=null) {
    const moving=movePlan(elements,ids,nativeLocks);
    const moved=(e,delta)=>{const next=bump(e,delta);touched?.set(e.id,next);return next;};
    return elements.map(e=>{
      if(e.isDeleted)return e;
      if(moving.has(e.id)) return moved(e,{x:e.x+dx,y:e.y+dy});
      if(e.type!=="arrow"||!Array.isArray(e.points)||e.points.length<2) return e;
      const start=moving.has(e.startBinding?.elementId),end=moving.has(e.endBinding?.elementId);
      if(!start&&!end) return e;
      if(start&&end)return moved(e,{x:e.x+dx,y:e.y+dy});
      // Keep the other endpoint stationary. Freehand/multi-point bodies remain in scene space.
      const a=e.angle||0, ca=Math.cos(a),sa=Math.sin(a),sx=dx*ca+dy*sa,sy=dy*ca-dx*sa;
      let pts=e.points.map(([x,y],i)=>(start&&i===0||end&&i===e.points.length-1)?[x+sx,y+sy]:[x,y]);
      const [ox,oy]=pts[0]; pts=pts.map(([x,y])=>[x-ox,y-oy]);
      let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
      for(const [x,y] of pts){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
      return moved(e,{x:e.x+ox*ca-oy*sa,y:e.y+ox*sa+oy*ca,points:pts,width:maxX-minX,height:maxY-minY});
    });
  }
  const connectionTypes=new Set(['rectangle','ellipse','diamond','image','text','frame','magicframe','embeddable']);
  const branchTypes=new Set(['rectangle','ellipse','diamond']);
  function connectionIndex(elements,nativeLocks={}) {
    const by=new Map(),lockGroups=new Set();
    for(const e of elements){
      by.set(e.id,e);
      if(!e.isDeleted&&e.locked)for(const id of e.groupIds||[])lockGroups.add(id);
    }
    const locked=id=>own(nativeLocks,id)&&nativeLocks[id];
    function protectedNode(e){
      const seen=new Set();while(e){
        if(e.isDeleted||e.locked||locked(e.id)||seen.has(e.id)||(e.groupIds||[]).some(g=>lockGroups.has(g)||locked(g)))return true;
        if(!e.frameId)return false;
        seen.add(e.id);e=by.get(e.frameId);
      }
      return true; // broken frame ancestry
    }
    return {by,protectedNode};
  }
  function checkedEndpoint(index,n,id,unavailable,changed) {
    const e=index.by.get(id);
    if(!Array.isArray(n)||!e||index.protectedNode(e)||e.containerId||!connectionTypes.has(e.type))fail(unavailable);
    if(n.length!==7||![e.id,e.type,e.x,e.y,e.width,e.height,e.angle||0].every((x,j)=>x===n[j]))fail(changed);
    return e;
  }
  function checkConnector(e,from,to,by) {
    const src=from.id,dst=to.id;
    if(e.type!=='arrow'||e.isDeleted||e.startBinding?.elementId!==src||e.endBinding?.elementId!==dst||
       e.startArrowhead!==null||e.endArrowhead!=='arrow'||by.has(e.id)||e.points?.length!==2||
       Math.hypot(e.points[1][0]-e.points[0][0],e.points[1][1]-e.points[0][1])<.5)fail('Invalid chain connector.');
    const dx=to.x+to.width/2-(from.x+from.width/2),dy=to.y+to.height/2-(from.y+from.height/2);
    const dot=(e.points[1][0]-e.points[0][0])*dx+(e.points[1][1]-e.points[0][1])*dy;
    if(!finite(dot)||dot<=0)fail('Move the two shapes farther apart before connecting them.');
  }
  // Observe real, completed pointer picks in the native editor's own realm.
  // Selection object enumeration is *never* interpreted as an ordering. A
  // pick must change exactly one member. Lasso, group expansion, data loads,
  // and unobserved selection changes cannot silently invent a chain.
  function orderedPicks(api,root,available,onInput) {
    const win=root.ownerDocument?.defaultView,max=1024,off=[];
    let order=[],serial=0,gesture=null,timer=0;
    const ids=(a=api.getAppState())=>Object.keys(a.selectedElementIds||{}).filter(id=>a.selectedElementIds[id]);
    function matches(list,a){const selected=new Set(ids(a));return list.length===selected.size&&list.every(id=>selected.has(id));}
    function reset(){clearTimeout(timer);timer=0;gesture=null;order=[];serial++;}
    const allowed=a=>available()&&!a.viewModeEnabled&&a.activeTool?.type==='selection'&&!a.openDialog&&!a.editingTextElement&&!a.editingElement&&!a.editingLinearElement?.isEditing&&a.activeEmbeddable?.state!=='active'&&!a.isResizing&&!a.isRotating&&!root.closest?.('[inert]');
    function settle(){
      if(!gesture?.ended)return;
      const g=gesture;gesture=null;clearTimeout(timer);timer=0;
      const a=api.getAppState(),next=ids(a),after=new Set(next),before=new Set(g.before);
      if(!allowed(a)||next.length>max){reset();return;}
      if(!g.shift){order=next.length===1?next:[];serial++;return;}
      const add=next.filter(id=>!before.has(id)),drop=g.before.filter(id=>!after.has(id));
      if(add.length===1&&drop.length===0&&g.known)order.push(add[0]);
      else if(drop.length===1&&add.length===0&&g.known)order=order.filter(id=>id!==drop[0]);
      else if(!(g.known&&!add.length&&!drop.length))order=[];
      serial++;
    }
    function listen(type,fn){if(!win)return;win.addEventListener(type,fn,true);off.push(()=>win.removeEventListener(type,fn,true));}
    const canvas=e=>e.target?.tagName==='CANVAS'&&root.contains?.(e.target)&&!!e.target.closest?.('.excalidraw');
    listen('pointerdown',e=>{
      if(!e.isTrusted)return;onInput(e);settle();
      if(gesture){reset();return;}
      if(!canvas(e))return;
      const a=api.getAppState(),before=ids(a);
      if(!allowed(a)||e.button!==0||!e.isPrimary||e.altKey||e.ctrlKey||e.metaKey||!['mouse','pen'].includes(e.pointerType)||before.length>max){reset();return;}
      const known=matches(order,a);if(!known)reset();
      gesture={id:e.pointerId,x:e.clientX,y:e.clientY,shift:e.shiftKey,before,known,ended:false};
    });
    const moved=(e,g)=>Math.hypot(e.clientX-g.x,e.clientY-g.y)>3;
    listen('pointermove',e=>{if(e.isTrusted&&gesture&&!gesture.ended&&e.pointerId===gesture.id&&moved(e,gesture))reset();});
    listen('pointerup',e=>{if(!e.isTrusted||!gesture||e.pointerId!==gesture.id)return;
      if(!canvas(e)||moved(e,gesture)){reset();return;}
      gesture.ended=true;timer=setTimeout(settle,0); // native pointerup may toggle a selection
    });
    listen('pointercancel',e=>{if(e.isTrusted&&gesture?.id===e.pointerId)reset();});
    listen('blur',e=>{if(e.target===win){onInput();if(gesture)reset();}});
    listen('keydown',e=>{if(!e.isTrusted)return;onInput(e);
      if(e.key==='Escape'||e.key==='Delete'||e.key==='Backspace'||(e.metaKey||e.ctrlKey)&&['KeyZ','KeyY','KeyA'].includes(e.code))reset();
      else settle();
    });
    return {reset,changed(a){if(!gesture&&order.length&&(!allowed(a)||!matches(order,a)))reset();},
      read(){settle();const a=api.getAppState();return !gesture&&order.length>=2&&allowed(a)&&matches(order,a)?{serial,ids:[...order]}:null;},
      close(){reset();off.forEach(f=>f());}};
  }
  function adapter(api,root,emit,canEdit=()=>true) {
    if(!api||!["getSceneElements","getAppState","getFiles","addFiles","updateScene","onChange"].every(k=>typeof api[k]==="function"))fail("This editor version is not supported.");
    // Native onChange supplies the including-deleted array. Comparing that
    // to the separate visible-only array falsely dirties an untouched file on
    // the first post-load pan/zoom (and writes native defaults to disk).
    const observedElements=()=>api.getSceneElementsIncludingDeleted?.()||api.getSceneElements();
    let closed=false,suppress=0,changeRaf=0,viewRaf=0,motion=null,lastEls=observedElements(),lastFiles=api.getFiles(),lastState="",lastView="",extraState={},sequence=0,sceneGeneration=0,fitRevision=0;
    let cameraToken=null; // Opaque scene generation; never a workspace name or file path.
    let imageBindings=new Map, nativeImageIds=new Map, hasAliases=false;
    const recentAliases=new Map;
    const editable=()=>{if(closed||!canEdit()||api.getAppState().viewModeEnabled)fail("This board is read-only or no longer available.");};
    const active=()=>{if(closed||!canEdit())fail("Editor unavailable on this page.");};
    const picks=orderedPicks(api,root,()=>!closed&&!suppress&&canEdit(),e=>{
      interruptGlide();
      if(e)outlineGesture(e);
    });
    // ResizeObserver/React can still report the old full width after the shell
    // has already split the canvas. Use the visible pane for both recording
    // and applying a camera (no delayed correction that could undo a new pan).
    const cameraView=(a=api.getAppState())=>({cameraToken,scrollX:a.scrollX||0,scrollY:a.scrollY||0,zoom:a.zoom?.value||1,
      width:root.clientWidth||a.width,height:root.clientHeight||a.height});
    // Focus navigation runs in the native renderer's own RAF, without sending
    // a viewport update over the bridge (and waiting for a reply) every frame.
    const clock=root.ownerDocument?.defaultView||globalThis, motionMedia=clock.matchMedia?.('(prefers-reduced-motion: reduce)');
    let glide=null, inputGeneration=0;
    const panOff=[];
    function stopGlide(){if(glide?.raf)clock.cancelAnimationFrame(glide.raf);glide=null;}
    function interruptGlide(){++inputGeneration;stopGlide();}
    function watch(target,event,fn,opts){if(target?.addEventListener){target.addEventListener(event,fn,opts);panOff.push(()=>target.removeEventListener(event,fn,opts));}}
    const directInput=e=>{if(e.isTrusted)interruptGlide();};
    watch(clock,"wheel",directInput,{capture:true,passive:true});
    watch(clock,"pagehide",interruptGlide,true);
    watch(root.ownerDocument,"visibilitychange",()=>{if(root.ownerDocument.hidden)interruptGlide();},true);
    watch(motionMedia,"change",e=>{if(e.matches)interruptGlide();});
    // Only a trusted input in this pane's native bound-label editor arms a fit.
    // Pan, restore, startup or unrelated scene changes never remeasure labels.
    let typingOpts=null,typingEdit=null,typingFrame=0;
    function forgetTyping(){if(typingFrame)clock.cancelAnimationFrame(typingFrame);typingFrame=0;typingEdit=null;}
    const readEditing=a=>a.editingTextElement||a.editingElement;
    // A narrow box can grow downwards in the native editor before submission.
    // Keep the starting geometry per textarea, never per reusable element ID.
    const typingStarts=new WeakMap();
    function rememberStart(ev){
      if(!typingOpts?.afterEdit||!ev.isTrusted||!ev.target?.matches?.("textarea.excalidraw-wysiwyg")||typingStarts.has(ev.target))return;
      const label=readEditing(api.getAppState());
      if(!label?.containerId||label.type!=="text")return;
      const box=api.getSceneElementsMapIncludingDeleted?.()?.get(label.containerId)||elementsNow().find(e=>e.id===label.containerId);
      if(box)typingStarts.set(ev.target,{label:label.id,board:sequence,id:box.id,x:box.x,y:box.y,
        width:box.width,height:box.height,angle:box.angle,type:box.type});
    }
    watch(root,"focusin",rememberStart,true);watch(root,"beforeinput",rememberStart,true);
    function applyTyping(final=false,captureUpdate="EVENTUALLY"){
      const task=typingEdit,fit=globalThis.RevEditorFit;
      if(!task||!typingOpts||!fit||closed||suppress||!canEdit()||task.board!==sequence)return;
      const a=api.getAppState(),live=readEditing(a);
      if(a.viewModeEnabled||a.isCollaborating||a.collaborators?.size||a.isResizing||a.isRotating||a.openDialog||
        root.closest?.('[inert]')||(live ? final||live.id!==task.label||live.containerId!==task.shape : !final))return;
      const old=elementsNow(),index=api.getSceneElementsMapIncludingDeleted?.();
      const get=id=>index?.get(id)||old.find(e=>e.id===id),label=get(task.label),box=get(task.shape);
      if(!label||!box||label.isDeleted||box.isDeleted||label.containerId!==box.id||
         label.originalText!==task.text||label.locked||box.locked)return;
      // Native Excalidraw registers the reciprocal reference for a newly typed
      // label only on submission. Use it for planning, never add it to the file.
      const links=box.boundElements||[];
      if(!Array.isArray(links))return;
      const needsRef=live&&!links.some(b=>b?.type==="text");
      const scene=needsRef?old.map(e=>e===box?{...box,boundElements:[...links,{id:label.id,type:"text"}]}:e):old;
      try{
        const measure=fit.makeMeasurer(root.ownerDocument);
        const plan=fit.plan(scene,[box.id],typingOpts.settings,measure,a.lockedMultiSelections,null,task.start);
        const waiting=!final&&measure.waitForFonts();
        if(waiting&&!task.waiting){task.waiting=true;void waiting.then(()=>{if(typingEdit===task&&task.text===label.originalText)applyTyping();});}
        if(plan.patches.size)api.updateScene({elements:old.map(e=>plan.patches.has(e.id)?bump(e,plan.patches.get(e.id)):e),captureUpdate});
      }catch{/* Incomplete labels, unsupported host geometry or cold fonts remain native. */}
    }
    function typingInput(ev){
      if(!typingOpts||!ev.isTrusted||ev.isComposing||!ev.target?.matches?.("textarea.excalidraw-wysiwyg"))return;
      const el=readEditing(api.getAppState());
      if(!el?.containerId||el.type!=="text")return;
      const text=ev.target.value,original=typingEdit?.label===el.id?typingEdit.original:el.originalText;
      if(typeof text!=="string"||!text.trim()||text.length>8192||typingOpts.afterEdit&&text===original){forgetTyping();return;}
      const start=typingOpts.afterEdit&&typingStarts.get(ev.target);
      typingEdit={label:el.id,shape:el.containerId,board:sequence,text,original,
        start:start?.label===el.id&&start.board===sequence?start:null};
      if(!typingOpts.afterEdit&&!typingFrame)typingFrame=clock.requestAnimationFrame(()=>{typingFrame=0;applyTyping();});
    }
    // Read after native normalization (e.g. pasted tabs). Excalidraw indents
    // with a synthetic input event, so observe the trusted indent key itself.
    watch(root,"input",typingInput);watch(root,"compositionend",typingInput);
    watch(root,"keydown",ev=>{
      if(ev.defaultPrevented&&ev.keyCode!==229&&(ev.key==="Tab"||
        (ev.ctrlKey||ev.metaKey)&&(ev.code==="BracketLeft"||ev.code==="BracketRight")))typingInput(ev);
    });
    // The editor closes the textarea and finishes its bindings before this
    // notification, but hasn't captured the text edit in history yet. Fit in
    // that same transaction, including click-away and newly created labels.
    let observesText=false;
    try{
      const offText=api.onStateChange?.("editingTextElement",editing=>{
        if(!typingEdit)return;
        if(!editing){applyTyping(true);forgetTyping();}
        else if(editing.id!==typingEdit.label)forgetTyping();
      });
      if(typeof offText==="function"){panOff.push(offText);observesText=true;}
    }catch{/* Older hosts expose only onChange. */}
    if(!observesText){
      const finishTyping=ev=>{
        if(!ev.isTrusted||!typingEdit||ev.isComposing||ev.keyCode===229||ev.defaultPrevented)return;
        if(ev.type==="keydown"&&!(ev.key==="Escape"||ev.key==="Enter"&&(ev.ctrlKey||ev.metaKey)))return;
        if(typingOpts.afterEdit){
          // A pan or a visit to the properties panel can leave the editor open.
          if(ev.type==="pointerdown" ? ev.button!==0||ev.target?.tagName!=="CANVAS"||!root.contains(ev.target)
            : ev.type!=="keydown"||!ev.target?.matches?.("textarea.excalidraw-wysiwyg"))return;
        }else if(ev.type==="pointerdown"&&ev.target?.matches?.("textarea.excalidraw-wysiwyg"))return;
        applyTyping();
      };
      watch(root.ownerDocument,"pointerdown",finishTyping,true);watch(root,"keydown",finishTyping,true);watch(root,"focusout",finishTyping,true);
    }
    function animateViewport(c){
      // A late request may not take over after a user gesture or file switch,
      // including two boards that happen to contain exactly the same element ID.
      if(c.cameraToken!==cameraToken||c.inputGeneration!==inputGeneration||suppress)return true;
      if(!validId(c.request)||!validId(c.target)||!finite(c.duration)||c.duration<0||c.duration>1000)fail("Invalid focus navigation.");
      stopGlide();const box=focusGeometry(c.target);if(!box)return true;
      const v=cameraView(),z=v.zoom;
      if(![v.width,v.height,z,v.scrollX,v.scrollY,box.x,box.y,box.width,box.height].every(finite)||v.width<=0||v.height<=0||z<=0)return true;
      if(c.centered!==true&&box.x+box.width>=-v.scrollX&&box.y+box.height>=-v.scrollY&&box.x<-v.scrollX+v.width/z&&box.y<-v.scrollY+v.height/z)return true;
      const endX=Math.max(-1e9,Math.min(1e9,v.width/(2*z)-box.x-box.width/2));
      const endY=Math.max(-1e9,Math.min(1e9,v.height/(2*z)-box.y-box.height/2));
      const span=motionMedia?.matches?0:c.duration,started=clock.performance.now();
      const job=glide={request:c.request,raf:0,target:c.target,sceneIndexChanged:false};
      const step=t=>{
        if(glide!==job)return;
        const cur=cameraView();
        if(closed||!canEdit()||suppress||c.cameraToken!==cameraToken||root.ownerDocument?.hidden||api.getAppState().viewModeEnabled||
           cur.width!==v.width||cur.height!==v.height||cur.zoom!==z){stopGlide();return;}
        if(job.sceneIndexChanged){job.sceneIndexChanged=false;const now=focusGeometry(c.target);
          if(!now||now.x!==box.x||now.y!==box.y||now.width!==box.width||now.height!==box.height){stopGlide();return;}}
        const u=span?Math.min(1,Math.max(0,(t-started)/span)):1,k=u*u*(3-2*u);
        api.updateScene({appState:{scrollX:u===1?endX:v.scrollX+(endX-v.scrollX)*k,scrollY:u===1?endY:v.scrollY+(endY-v.scrollY)*k},captureUpdate:"NEVER"});
        if(glide!==job)return;
        if(u===1)glide=null;else job.raf=clock.requestAnimationFrame(step);
      };
      if(span)job.raf=clock.requestAnimationFrame(step);else step(started);
      return true;
    }
    const getView=()=>{const a=api.getAppState(),r=root.getBoundingClientRect?.();return {...cameraView(a),inputGeneration,sceneGeneration,selectedElementIds:{...a.selectedElementIds},clickChain:picks.read(),editing:!!(a.editingTextElement||a.editingElement||a.editingLinearElement&&a.editingLinearElement.isEditing||a.openDialog||a.activeEmbeddable?.state==="active"||root.querySelector("textarea.excalidraw-wysiwyg")),offsetLeft:r?.left??(a.offsetLeft||0),offsetTop:r?.top??(a.offsetTop||0),theme:a.theme==="dark"?"dark":"light",readOnly:!!a.viewModeEnabled,activeTool:a.activeTool?.type||"selection"};};
    function emitView(){
      if(closed||!canEdit())return;
      const v=getView(),sig=JSON.stringify(v);
      if(sig!==lastView){lastView=sig;emit("view",v);}
    }
    const stateSignature=a=>JSON.stringify(exportState(a));
    lastState=stateSignature(api.getAppState());
    function callback(elements,appState,files) {
      if(closed||!canEdit()) return;
      picks.changed(appState);
      if(typingEdit&&!readEditing(appState)){
        const ended=typingEdit;
        // Older hosts may submit without a key or pointer event. History has
        // already captured the text, so a late resize needs its own undo entry.
        if(typingFrame)clock.cancelAnimationFrame(typingFrame);
        typingFrame=clock.requestAnimationFrame(()=>{typingFrame=0;if(typingEdit!==ended)return;applyTyping(true,"IMMEDIATELY");forgetTyping();});
      }
      const s=stateSignature(appState), changed=elements!==lastEls||files!==lastFiles||s!==lastState;
      if(glide&&elements!==lastEls)glide.sceneIndexChanged=true;
      lastEls=elements;lastFiles=files;lastState=s;
      if(changed&&!suppress&&!changeRaf)changeRaf=requestAnimationFrame(()=>{changeRaf=0;if(!closed&&!suppress)emit("change");});
      if(!viewRaf)viewRaf=requestAnimationFrame(()=>{viewRaf=0;emitView();});
    }
    const off=api.onChange(callback);
    const offScroll=typeof api.onScrollChange==="function"?api.onScrollChange(()=>{if(!viewRaf)viewRaf=requestAnimationFrame(()=>{viewRaf=0;if(!closed&&canEdit())emit("view",getView());});}):null;
    const capture=c=>c==="never"?"NEVER":c==="eventual"?"EVENTUALLY":"IMMEDIATELY";
    const safeIds=ids=>{if(!Array.isArray(ids)||ids.length>250000||ids.some(i=>!validId(i)))fail("Invalid selection.");return ids;};
    const selection=ids=>Object.fromEntries(safeIds(ids).map(id=>[id,true]));
    const assetAt=(files,id)=>own(files,id)?files[id]:undefined;
    const sameAsset=(a,b)=>!!a&&!!b&&a.dataURL===b.dataURL&&a.mimeType===b.mimeType;
    const uniqueFileId=(used,files)=>{let id;do id="rev-file-"+crypto.randomUUID();while(used.has(id)||own(files,id));used.add(id);return id;};
    const reidentify=(e,id)=>e.fileId===id?e:{...e,fileId:id};
    const fileId=e=>e.type==="image"&&e.fileId?e.fileId:null;
    function bindImages(bindings){
      imageBindings=bindings;nativeImageIds=new Map;hasAliases=false;
      for(const [external,item] of bindings){nativeImageIds.set(item.internal,external);if(item.internal!==external)hasAliases=true;}
    }
    function exportedElements(el) {
      // A native paste can introduce an ID that only collides with another
      // image’s logical (not in-editor) ID. Honor both, even in one file.
      if(!hasAliases)return el;
      let files,used;
      for(const e of el) {
        const id=fileId(e),existing=id&&imageBindings.get(id);
        if(!existing||existing.internal===id||nativeImageIds.has(id))continue;
        files??=api.getFiles();used??=new Set([...imageBindings.keys(),...Object.keys(files)]);
        const f=assetAt(files,id);
        const external=uniqueFileId(used,files);
        imageBindings.set(external,{internal:id,raw:f?{...f,id:external}:null,rendered:f?{...f}:null});
        nativeImageIds.set(id,external);
      }
      return el.map(e=>{
        const id=fileId(e);
        return id?reidentify(e,nativeImageIds.get(id)||id):e;
      });
    }
    function stageFiles(incoming,existing,occupied) {
      const before=api.getFiles(), bindings=new Map(existing), requested=new Map(), staged=[], used=new Set([...Object.keys(incoming),...bindings.keys(),...occupied.keys()]);
      const claimed=new Set([...bindings.values()].map(x=>x.internal));
      for(const [id,record] of Object.entries(incoming)){
        const prior=bindings.get(id), occupiedAsset=occupied.get(id);
        const conflict=prior&&!sameAsset(prior.raw,record)||occupiedAsset&&!sameAsset(occupiedAsset,record);
        const logical=conflict?uniqueFileId(used,before):id;
        const copied={...record,id:logical};
        requested.set(id,logical);
        const known=bindings.get(logical);
        if(known&&sameAsset(known.raw,copied))continue;
        const resident=assetAt(before,logical);
        let internal=logical;
        if(claimed.has(logical)||logical in Object.prototype||resident&&!sameAsset(resident,copied)){
          // The API will not replace resident bytes. Reuse a previously
          // checked alias when possible to avoid duplicating assets on tabs.
          const alias=[...recentAliases.values()].find(x=>x.raw.id===logical&&sameAsset(x.raw,copied)&&!claimed.has(x.internal)&&!used.has(x.internal)&&sameAsset(assetAt(before,x.internal),x.rendered));
          internal=alias?.internal||uniqueFileId(used,before);
        }
        claimed.add(internal);
        const installed=assetAt(before,internal);
        const next={internal,raw:copied,rendered:installed?{...installed}:null};
        bindings.set(logical,next);
        if(!installed)staged.push([next,{...record,id:internal}]);
      }
      if(staged.length)api.addFiles(staged.map(([,f])=>f));
      const after=api.getFiles();
      for(const [item,stagedFile] of staged) {
        const f=assetAt(after,item.internal);
        // Native Excalidraw may normalize a valid SVG in the object handed to
        // addFiles. The renderer must use these staged bytes, not an old asset.
        if(!sameAsset(f,stagedFile))fail("The editor could not isolate an embedded image. The original drawing was not changed.");
        item.rendered={...f};
      }
      for(const item of bindings.values())if(item.raw&&item.internal!==item.raw.id&&item.rendered){
        recentAliases.delete(item.internal);recentAliases.set(item.internal,item);
        if(recentAliases.size>48)recentAliases.delete(recentAliases.keys().next().value);
      }
      return {bindings,requested};
    }
    function getScene(includeFiles=true){active();const raw=api.getSceneElements().filter(e=>!e.isDeleted),elements=exportedElements(raw),files={},available=api.getFiles();
      if(includeFiles){
        const ids=new Set([...imageBindings.keys(),...elements.map(fileId).filter(Boolean)]);
        for(const id of ids){
          const binding=imageBindings.get(id), f=assetAt(available,binding?.internal||id);
          if(!f)fail("Image data is still loading; refusing an incomplete save.");
          if(binding?.rendered&&!sameAsset(f,binding.rendered))fail("An embedded image changed unexpectedly; refusing to overwrite the drawing.");
          files[id]={...(binding?.raw||f),id};
        }
      }
      return {type:"excalidraw",version:2,source:"https://excalidraw.com",elements,appState:{...extraState,...exportState(api.getAppState())},files};}
    // Legacy callers still send a bare scene. Only the separate workspace
    // envelope may request a camera; drawing-file appState is never trusted
    // as a navigation instruction or written with the user's local view.
    async function load(packet){editable();
      const linked=dict(packet)&&!own(packet,"type")&&dict(packet.scene)&&typeof packet.cameraToken==="string"&&packet.cameraToken.length>0&&packet.cameraToken.length<=64;
      const s=linked?packet.scene:packet;validateScene(s);
      const previous=cameraView(),pose=linked?packet.camera:null;
      const haveView=Array.isArray(pose)&&pose.length===3&&pose.every(finite)&&
        Math.abs(pose[0])<=1e12&&Math.abs(pose[1])<=1e12&&pose[2]>=.1&&pose[2]<=30&&
        finite(previous.width)&&previous.width>0&&finite(previous.height)&&previous.height>0;
      const viewport=haveView?{scrollX:previous.width/(2*pose[2])-pose[0],scrollY:previous.height/(2*pose[2])-pose[1],zoom:{value:pose[2]}}:
        {scrollX:0,scrollY:0,zoom:{value:1}};
      forgetTyping();interruptGlide();picks.reset();const current=++sequence;suppress++;cancelAnimationFrame(changeRaf);changeRaf=0;motion=null;
      try{
        // Stage and validate all bytes before replacing any drawing content.
        const next=stageFiles(s.files||{},new Map,new Map).bindings;
        const elements=s.elements.map(e=>{const mapped=next.get(fileId(e));return mapped?reidentify(e,mapped.internal):e;});
        const extra=Object.fromEntries(Object.entries(s.appState||{}).filter(([k])=>!persistent.includes(k)&&!badKey(k)));
        // Two independently edited copies of a board can contain the same IDs
        // at different versions. An explicit detach lets the native history
        // store adopt the incoming elements, including versions older than the
        // preceding board. Both writes happen before paint, with saves muted.
        const previousIndex=api.getSceneElementsMapIncludingDeleted?.();
        if(elements.length){
          const old=previousIndex||new Map((api.getSceneElementsIncludingDeleted?.()||api.getSceneElements()).map(e=>[e.id,e]));
          if(elements.some(e=>{const was=old.get(e.id);return was&&was!==e&&(was.version||0)>=(e.version||0);}))
            api.updateScene({elements:[],captureUpdate:"NEVER"});
        }
        api.updateScene({elements,appState:{gridSize:null,gridStep:5,gridModeEnabled:false,viewBackgroundColor:"#ffffff",lockedMultiSelections:{},...exportState(s.appState||{}),selectedElementIds:{},editingGroupId:null,selectedGroupIds:{},...viewport},captureUpdate:"NEVER"});
        activeCanvasTool=null;soloOutline=null;toolCameras.clear();routeHistory.clear();cameraToken=linked?packet.cameraToken:null;sceneGeneration=current;bindImages(next);extraState=extra;
        if(!haveView&&elements.some(e=>!e.isDeleted)&&typeof api.scrollToContent==="function") api.scrollToContent(elements.filter(e=>!e.isDeleted),{fitToContent:true,animate:false});
        await afterPaint();
        if(current===sequence){api.history?.clear?.();lastEls=observedElements();lastFiles=api.getFiles();lastState=stateSignature(api.getAppState());}
      }finally{suppress--;}
      // Attaching a file changes the keyboard's scene, not the file itself.
      // Notify even with the same camera and no native scene-change event.
      if(current===sequence)emitView();
      return linked?{previous,current:cameraView()}:true;}
    function afterPaint(){return new Promise(r=>{const timer=setTimeout(r,90);requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timer);r();}));});}
    const focus=()=>{const target=root.matches(".excalidraw")?root:root.querySelector(".excalidraw")||root;target.focus({preventScroll:true});return true;};
    const elementsNow=()=>api.getSceneElementsIncludingDeleted?.()||api.getSceneElements();
    const fitStateBusy=a=>suppress||getView().editing||a.isResizing||a.isRotating||a.draggingElement||a.newElement||root.closest?.("[inert]");
    const trueKeys=obj=>Object.keys(obj||{}).filter(id=>obj[id]);
    const keyStamp=obj=>JSON.stringify(trueKeys(obj).sort());
    const cancelFitMessage="The drawing or selection changed while fonts loaded. Fit was canceled.";
    function guardedGeometry(old,a,revision,board,busy,message){
      const selected=keyStamp(a.selectedElementIds),locked=keyStamp(a.lockedMultiSelections),groups=keyStamp(a.selectedGroupIds);
      // Record native identities and geometry primitives as well as versions.
      const snapshot=old.map(e=>[e,e.id,e.version,e.versionNonce,e.updated,e.originalText,e.x,e.y,e.width,e.height,e.angle,e.points]);
      return ()=>{
        editable();
        const fresh=api.getAppState(),els=elementsNow();
        if(revision!==fitRevision||board!==sequence||busy(fresh)||
           selected!==keyStamp(fresh.selectedElementIds)||locked!==keyStamp(fresh.lockedMultiSelections)||groups!==keyStamp(fresh.selectedGroupIds)||
           els.length!==snapshot.length||!els.every((e,i)=>{
             const [prior,id,ver,nonce,updated,source,x,y,w,h,angle,points]=snapshot[i];
             return e===prior&&e.id===id&&e.version===ver&&e.versionNonce===nonce&&e.updated===updated&&e.originalText===source&&
               e.x===x&&e.y===y&&e.width===w&&e.height===h&&e.angle===angle&&e.points===points;
           }))fail(message);
        return {els,fresh};
      };
    }
    const resizeBusy=a=>fitStateBusy(a)||a.isCollaborating||a.collaborators?.size||motion;
    const resizeCanceled="The drawing or selection changed while verifying the resize. Resize was canceled.";
    // Native history re-aims both ends of an orbit binding after applying
    // its delta. Reconcile only a previously verified route whose exact stamp
    // was restored by native Undo/Redo. Never intercept keys or rewrite an
    // ordinary user edit. This per-board cache holds geometry, not elements.
    const routeHistory=new Map;
    const cacheGeometry=(key,e,extra={})=>{
      const {x,y,width,height,points}=e;
      routeHistory.set(key,{x,y,width,height,points:points.map(p=>[...p]),...extra});
      if(routeHistory.size>4096)routeHistory.delete(routeHistory.keys().next().value);
    };
    const rememberRoute=e=>{
      if(!globalThis.RevEditorOrganize?.isManagedRoute(e))return;
      const key=e.customData.revampedMindMapRouteV1;
      if(routeHistory.has(key)){const entry=routeHistory.get(key);routeHistory.delete(key);routeHistory.set(key,entry);return;}
      cacheGeometry(key,e);
    };
    // A preexisting two-point arrow need not be organizer-managed. Undo of
    // an insertion can still change its tips (e.g. a 62-unit shortcut arrow
    // becomes 58). Match a unique deletion of the whole inserted triple,
    // the original route fingerprint and the host's own replay projection.
    const splitUndo=(delta,d)=>{
      const step=d.deleted?.endBinding?.elementId,removed=delta.elements?.removed;
      if(!step||!removed||!own(removed,step))return;
      const item=routeHistory.get("insert:"+step);
      if(item&&item.appended.every(id=>own(removed,id)))return item;
    };
    // The host deliberately excludes navigation from drawing history. If an
    // insertion had to frame new content, follow the exact inverse selection
    // and element set back to the old view, but never undo a later user pan.
    const toolCameras=new Map;
    function replayToolCamera(delta){
      const selection=delta.appState?.delta;
      if(!selection||!toolCameras.size)return;
      for(const undo of [true,false]){
        const ids=delta.elements?.[undo?"removed":"added"];
        if(!ids)continue;
        const [id]=trueKeys(selection[undo?"deleted":"inserted"]?.selectedElementIds);
        const job=toolCameras.get(id);
        if(!job||job.ids.length!==Object.keys(ids).length||!job.ids.every(k=>own(ids,k))||
           keyStamp(selection[undo?"inserted":"deleted"]?.selectedElementIds)!==job.original)continue;
        const start=undo?job.after:job.before,goal=undo?job.before:job.after;
        queueMicrotask(()=>{
          const now=cameraView();
          if(closed||toolCameras.get(id)!==job||!canEdit()||api.getAppState().viewModeEnabled||resizeBusy(api.getAppState())||
            !["width","height","scrollX","scrollY","zoom"].every(k=>Math.abs(now[k]-start[k])<1e-5))return;
          api.updateScene({appState:{scrollX:goal.scrollX,scrollY:goal.scrollY,zoom:{value:goal.zoom}},captureUpdate:"NEVER"});
        });
        break;
      }
    }
    // A wholesale disappearance normally means New, Open or deletion. Only
    // the native inverse history delta of a map we just created on an empty
    // board can prove otherwise. No receipt is stored in drawing data.
    let soloOutline=null;
    function outlineGesture(e){
      if(!soloOutline||!e.isTrusted)return;
      const el=e.target;
      const undo=el?.closest?.(".excalidraw")&&!el.closest("input,textarea,[contenteditable=true]")&&
        (e.type==="keydown"?(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==="z":
          e.type==="click"&&el.closest('[data-testid="button-undo"]'));
      soloOutline.armed=undo?performance.now()+1500:0;
    }
    if(typeof api.onIncrement==="function")watch(clock,"click",outlineGesture,true);
    const offHistory=api.onIncrement?.(event=>{
      const delta=event.delta;
      if(soloOutline&&event.type==="durable"){
        const record=soloOutline,items=delta?.elements,removed=items?.removed;
        const replay=!closed&&!suppress&&performance.now()<record.armed&&
          typeof delta?.applyTo==="function"&&!!removed&&!Object.keys(items.added||{}).length;
        const exact=ids=>replay&&ids.length===Object.keys(removed).length&&ids.every(id=>own(removed,id));
        record.undone=exact(record.ids)&&!Object.keys(items.updated||{}).length;
        if(!record.undone){
          // Two quick Undos can cross one autosave boundary. Count a step
          // only if its whole generated triple was removed, and any edited
          // endpoints also belong to this native map. A different durable
          // action breaks the chain, even if it has the same element count.
          const step=replay&&record.steps.find(exact);
          if(step&&!record.chain.includes(step)&&Object.keys(items.updated||{}).every(k=>record.known.has(k)))
            record.chain.push(step);
          else record.chain=[];
        }
        record.armed=0;
      }
      if(event.type!=="durable"||typeof delta?.applyTo!=="function"||suppress||closed)return;
      replayToolCamera(delta);
      if(!routeHistory.size)return;
      const board=sequence,updated=delta.elements?.updated||{};
      const rows=Object.entries(updated).filter(([,d])=>{
        const before=d.deleted?.customData?.revampedMindMapRouteV1,after=d.inserted?.customData?.revampedMindMapRouteV1;
        return before!==after&&routeHistory.has(before)&&routeHistory.has(after)||splitUndo(delta,d);
      });
      if(!rows.length)return;
      queueMicrotask(()=>{
        if(board!==sequence||closed||!canEdit()||api.getAppState().viewModeEnabled||resizeBusy(api.getAppState()))return;
        const old=elementsNow(),map=api.getSceneElementsMapIncludingDeleted?.()||new Map(old.map(e=>[e.id,e]));
        const patches=new Map,org=globalThis.RevEditorOrganize;
        for(const [id,change] of rows){
          const edge=map.get(id),{inserted}=change,prior=splitUndo(delta,change);
          const saved=prior||routeHistory.get(inserted?.customData?.revampedMindMapRouteV1);
          if(!edge||edge.isDeleted||edge.versionNonce!==inserted?.versionNonce||!saved||org.isManagedRoute(edge))continue;
          const resized=b=>own(updated,b?.elementId)&&finite(updated[b.elementId].inserted?.width);
          if(!prior&&!resized(edge.startBinding)&&!resized(edge.endBinding))continue;
          const {x,y,width,height,points}=saved,d={x,y,width,height,points};
          const candidate={...edge,...d};
          if(prior){
            if(edge.x===x&&edge.y===y&&points.every((p,i)=>p.every((v,j)=>edge.points?.[i]?.[j]===v)))continue;
            const index=connectionIndex(old,api.getAppState().lockedMultiSelections||{});
            if([edge, map.get(edge.startBinding?.elementId),map.get(edge.endBinding?.elementId)].some(e=>index.protectedNode(e)))continue;
            candidate.customData=prior.signature;
          }
          if(!org.isManagedRoute(candidate))continue;
          // Match the native projection as well as the target fingerprint:
          // stale metadata on an edited route must never overwrite the edit.
          try{
            const projected=globalThis.RevFitMetrics.canonicalRoute(candidate,map);
            if(projected.points.length===edge.points.length&&projected.points.every(([x,y],i)=>
              Math.hypot(projected.x+x-edge.x-edge.points[i][0],projected.y+y-edge.y-edge.points[i][1])<.025))
              patches.set(id,{...d,points:d.points.map(p=>[...p])});
          }catch{/* Unsupported binding or a changed host: leave native history intact. */}
        }
        if(patches.size)api.updateScene({elements:old.map(e=>patches.has(e.id)?bump(e,patches.get(e.id)):e),captureUpdate:"NEVER"});
      });
    });
    if(typeof offHistory==="function")panOff.push(offHistory);
    function geometryCommit(els,{patches,result,managed}) {
      // One native history transaction; no-op and excluded actions make no entries.
      if(patches.size){
        const next=els.map(e=>patches.has(e.id)?bump(e,patches.get(e.id)):e);
        if(managed?.size&&offHistory)for(let i=0;i<els.length;i++)if(managed.has(els[i].id)){
          rememberRoute(els[i]);rememberRoute(next[i]);
        }
        api.updateScene({elements:next,captureUpdate:"IMMEDIATELY"});
      }
      return result;
    }
    function fitText(c) {
      const fit=globalThis.RevEditorFit,a=api.getAppState(),revision=fitRevision,board=sequence;
      const resize=c.type==="scaleText",engine=resize?globalThis.RevEditorScale:fit,busy=resize?resizeBusy:fitStateBusy;
      if(!fit||!engine)fail(resize?"Scaling is unavailable in this editor build.":"Fit to text is unavailable in this editor build.");
      if(busy(a))fail(resize?"Use an editable local board and finish editing or dragging before resizing.":"Finish editing or dragging before fitting a shape.");
      const ids=[...safeIds(c.ids===undefined?trueKeys(a.selectedElementIds):c.ids)];
      if(!ids.length)return {changed:0,skipped:0,unchanged:0,reasons:{}};
      if(ids.length>1000)fail(resize?"Resize up to 1,000 selected elements at a time.":"Fit up to 1,000 selected elements at a time.");
      const opts=resize?engine.options(c):fit.settings(c.settings),doc=root.ownerDocument||globalThis.document;
      const old=elementsNow(),measure=fit.makeMeasurer(doc);
      const plan=engine.plan(old,ids,opts,measure,a.lockedMultiSelections),waiting=measure.waitForFonts();
      const needs=out=>resize&&engine.requiresVerification(old,out);
      if(!waiting&&!needs(plan))return geometryCommit(old,plan);
      const guard=guardedGeometry(old,a,revision,board,busy,resize?resizeCanceled:cancelFitMessage);
      const finish=(els,ready)=>{
        if(!needs(ready))return geometryCommit(els,ready);
        return engine.verifyRoutes(els,ready,guard).then(()=>{guard();return geometryCommit(els,ready);});
      };
      if(!waiting)return finish(old,plan);
      return waiting.then(()=>{
        const {els,fresh}=guard();
        // Only re-measure once after waiting; no late writes after cancellation.
        return finish(els,engine.plan(els,ids,opts,fit.makeMeasurer(doc),fresh.lockedMultiSelections));
      });
    }
    let activeCanvasTool=null;
    function prepareCanvasTool(tool){
      activeCanvasTool=null;
      const engine=globalThis.RevEditorConnections,a=api.getAppState();
      const busy=s=>resizeBusy(s)||s.editingGroupId||s.selectedElementsAreBeingDragged;
      if(!engine?.toolTarget||busy(a))fail("Finish editing and use an editable local drawing.");
      const old=elementsNow(),ids=trueKeys(a.selectedElementIds);
      const {anchor}=engine.toolTarget(old,ids,tool,a.lockedMultiSelections);
      const token=crypto.randomUUID(),revision=++fitRevision;
      const guard=guardedGeometry(old,a,revision,sequence,busy,"The drawing changed. Close this dialog and try again.");
      activeCanvasTool={tool,token,ids,guard,pending:false};
      return {token,canAttach:!!anchor};
    }
    function toolCamera(plan,a){
      const v=cameraView(),{width:w,height:h,zoom:z}=v;
      if(![w,h,z].every(finite)||w<100||h<100||z<=0)return {};
      // A selected native shape opens the properties rail (compact on a
      // small canvas). Reserve its width even on an initially empty board.
      const left=Math.min(w*.28,w>860?234:92),right=Math.min(w*.08,32);
      const top=Math.min(h*.25,112),bottom=Math.min(h*.22,78);
      const x0=Math.min(...plan.frame.map(e=>e.x)),y0=Math.min(...plan.frame.map(e=>e.y));
      const x1=Math.max(...plan.frame.map(e=>e.x+e.width)),y1=Math.max(...plan.frame.map(e=>e.y+e.height));
      if((x0+v.scrollX)*z>=left&&(x1+v.scrollX)*z<=w-right&&(y0+v.scrollY)*z>=top&&(y1+v.scrollY)*z<=h-bottom)return {};
      const zoom=Math.max(.1,Math.min(z,(w-left-right)/(x1-x0),(h-top-bottom)/(y1-y0)));
      // At minimum zoom very large maps may not fit. Keep the selected
      // root visible instead of centering an empty gap between branches.
      const focus=plan.boxes.find(e=>e.id===plan.select);
      const x=(x1-x0)*zoom>w-left-right+1?focus.x+focus.width/2:(x0+x1)/2;
      const y=(y1-y0)*zoom>h-top-bottom+1?focus.y+focus.height/2:(y0+y1)/2;
      const scrollX=(w+left-right)/(2*zoom)-x,scrollY=(h+top-bottom)/(2*zoom)-y;
      if(![scrollX,scrollY,zoom].every(finite)||Math.max(Math.abs(scrollX),Math.abs(scrollY))>1e9)return {};
      if(offHistory){
        toolCameras.set(plan.select,{before:v,after:{...v,scrollX,scrollY,zoom},ids:plan.append.map(e=>e.id),original:keyStamp(a.selectedElementIds)});
        if(toolCameras.size>128)toolCameras.delete(toolCameras.keys().next().value);
      }
      return {scrollX,scrollY,zoom:{value:zoom}};
    }
    async function applyCanvasTool(c){
      const session=activeCanvasTool;
      if(!session||session.token!==c.token||session.pending)fail("This dialog has expired. Reopen the command.");
      const guard=()=>{
        if(activeCanvasTool!==session)fail("The command was canceled.");
        return session.guard();
      };
      const {els,fresh}=guard();
      session.pending=true;
      try{
        const plan=await globalThis.RevEditorConnections.toolPlan(els,session.ids,session.tool,
          fresh.lockedMultiSelections,{text:c.text,attach:c.attach===true},cameraView(fresh),guard);
        guard();
        // Generate everything locally. A single scene replacement includes both
        // sides of every binding, the new label(s) and the selection.
        const next=els.map(e=>plan.patches.has(e.id)?bump(e,plan.patches.get(e.id)):e).concat(plan.append);
        validateElements(next);
        if(session.tool==="insertStep"&&offHistory){
          const edge=els.find(e=>e.id===session.ids[0]);
          const signature=globalThis.RevEditorOrganize.stampRoute({...edge,customData:null});
          cacheGeometry("insert:"+plan.select,edge,{signature,appended:plan.append.map(e=>e.id)});
        }
        const view=toolCamera(plan,fresh);
        activeCanvasTool=null;fitRevision++;picks.reset();stopGlide();
        api.updateScene({elements:next,appState:{...view,selectedElementIds:selection([plan.select]),
          selectedGroupIds:{},editingGroupId:null,selectedLinearElement:null},captureUpdate:"IMMEDIATELY"});
        const result={boxes:plan.boxes.length,arrows:plan.arrows.length,selected:plan.select};
        if(cameraToken&&offHistory&&session.tool==="pasteOutline"&&!els.some(e=>!e.isDeleted)){
          const ids=plan.append.map(e=>e.id);
          soloOutline={ids,known:new Set(ids),steps:[],chain:[],armed:0,undone:false};
          result.outline={ids,cameraToken};
        }else if(soloOutline&&session.tool==="insertStep"&&soloOutline.steps.length<64&&
          els.every(e=>e.isDeleted||soloOutline.known.has(e.id))){
          const ids=plan.append.map(e=>e.id);
          for(const key of ids)soloOutline.known.add(key);
          soloOutline.steps.push(ids);
          result.outline={ids,cameraToken,step:true};
        }
        return result;
      }finally{session.pending=false;}
    }
    async function optimizeConnections(){
      const engine=globalThis.RevEditorConnections,a=api.getAppState();
      const busy=s=>resizeBusy(s)||s.editingGroupId;
      if(!engine)fail("Connection optimization is not included in this editor build.");
      if(busy(a))fail("Finish editing or dragging and use an editable local board before optimizing connections.");
      const old=elementsNow(),ids=safeIds(trueKeys(a.selectedElementIds));
      const guard=guardedGeometry(old,a,fitRevision,sequence,busy,"The board or selection changed. No connections were optimized.");
      const plan=await engine.plan(old,ids,a.lockedMultiSelections||{},guard);
      return geometryCommit(guard().els,plan);
    }
    function legacyScale(c){
      const engine=globalThis.RevEditorScale,a=api.getAppState(),old=elementsNow();
      if(!engine||resizeBusy(a))fail("Use an editable local board and finish editing or dragging before resizing.");
      if(!Array.isArray(c.elements)||c.elements.length>3000)fail("Resize a smaller selection.");
      validateElements(c.elements);
      const plan=engine.legacyPlan(old,c.elements,a.lockedMultiSelections);
      if(!engine.requiresVerification(old,plan))return geometryCommit(old,plan);
      const guard=guardedGeometry(old,a,fitRevision,sequence,resizeBusy,resizeCanceled);
      return engine.verifyRoutes(old,plan,guard).then(()=>{guard();return geometryCommit(old,plan);});
    }

    let activeOrganize=null;
    const organizeCancel="The board or selection changed. No layout was applied.";
    function cancelOrganize(){activeOrganize=null;}
    async function prepareOrganize(c){
      const impl=globalThis.RevEditorOrganize,a=api.getAppState();
      if(!impl)fail("Organize is not included in this editor build.");
      const blocked=s=>fitStateBusy(s)||s.isCollaborating||s.collaborators?.size||s.editingGroupId||motion;
      if(blocked(a))fail("Finish editing or dragging and use an editable local board before organizing.");
      const ids=safeIds(c.ids===undefined?trueKeys(a.selectedElementIds):c.ids);
      if(ids.length>3000)fail("The selection is too large to organize safely.");
      const old=elementsNow();if(old.length>impl.MAX_SCENE)fail("This board is too large to organize safely.");
      const selected=keyStamp(a.selectedElementIds),locked=keyStamp(a.lockedMultiSelections),groups=keyStamp(a.selectedGroupIds);
      const version=fitRevision,board=sequence,doc=root.ownerDocument||globalThis.document;
      const snapshot=old.map(e=>[e,e.id,e.version,e.versionNonce,e.updated,e.originalText,e.x,e.y,e.width,e.height]);
      const handle={token:crypto.randomUUID(),expires:Date.now()+45000};activeOrganize=handle;
      function guard(){
        editable();const current=api.getAppState(),els=elementsNow();
        if(activeOrganize!==handle||handle.expires<Date.now()||version!==fitRevision||board!==sequence||blocked(current)||
          selected!==keyStamp(current.selectedElementIds)||locked!==keyStamp(current.lockedMultiSelections)||groups!==keyStamp(current.selectedGroupIds)||
          els.length!==snapshot.length||els.some((e,i)=>{const p=snapshot[i];return e!==p[0]||e.id!==p[1]||e.version!==p[2]||e.versionNonce!==p[3]||
          e.updated!==p[4]||e.originalText!==p[5]||e.x!==p[6]||e.y!==p[7]||e.width!==p[8]||e.height!==p[9];}))fail(organizeCancel);
      }
      try{
        const plan=await impl.prepare(old,ids,c.settings,a.lockedMultiSelections,doc,guard);guard();
        if(plan.empty){activeOrganize=null;return {empty:true,message:plan.message};}
        handle.guard=guard;handle.plan=plan;handle.attempt=0;return {token:handle.token,graph:plan.graph};
      }catch(e){if(activeOrganize===handle)activeOrganize=null;throw e;}
    }
    async function commitOrganize(c){
      const h=activeOrganize;
      if(!h||!h.guard||c.token!==h.token)fail(organizeCancel);
      let retry=false;
      try{
        h.guard();
        const {patches,result}=await globalThis.RevEditorOrganize.finishAsync(h.plan,c.layout,h.guard);
        if(patches.size){
          await globalThis.RevEditorOrganize.verifyRoutes(elementsNow(),patches,[...new Set([...h.plan.m.edges.keys(),...h.plan.m.preserve.keys()])].filter(id=>!h.plan.m.preserve.has(id)||patches.has(id)),h.guard,[...h.plan.m.preserve.keys()]);
          h.guard();
        }
        if(patches.size)api.updateScene({elements:elementsNow().map(e=>patches.has(e.id)?bump(e,patches.get(e.id)):e),captureUpdate:"IMMEDIATELY"});
        return result;
      }catch(err){
        const margins=globalThis.RevEditorOrganize.inkRetryClearance;
        if(err.organizeInkConflict&&h.attempt+1<margins.length){
          h.guard();retry=true;h.attempt++;
          return {retry:true,graph:{...h.plan.graph,inkClearance:margins[h.attempt]}};
        }
        throw err;
      }finally{if(!retry&&activeOrganize===h)activeOrganize=null;}
    }
    // Return just the focused primitive's visual bounds. Native builds expose
    // an ID index; an older host only needs one lookup per *scene change*.
    function focusGeometry(id) {
      active();if(!validId(id))fail("Invalid focus target.");
      const index=api.getSceneElementsMapIncludingDeleted?.();
      const e=index?.get?index.get(id):api.getSceneElements().find(el=>el.id===id);
      if(!e||e.isDeleted)return null;
      let x=e.x,y=e.y,width=Math.abs(e.width||0),height=Math.abs(e.height||0);
      if(e.points?.length){
        let x0=0,y0=0,x1=0,y1=0;for(const [px,py] of e.points){x0=Math.min(x0,px);x1=Math.max(x1,px);y0=Math.min(y0,py);y1=Math.max(y1,py);}
        x+=x0;y+=y0;width=x1-x0;height=y1-y0;
      }
      return {x,y,width,height,angle:e.angle||0};
    }
    function command(c) {
      if(!dict(c)||typeof c.type!=="string")fail("Invalid editor command.");
      if(c.expectedSceneGeneration!==undefined&&c.expectedSceneGeneration!==sceneGeneration)
        fail("The drawing changed before the command finished.");
      if(c.type==="refreshViewportOrigin"){active();api.refresh?.();return true;}
      if(c.type==="typingFitPrefs"){
        const settings=c.enabled===true&&globalThis.RevEditorFit?.settings(c.settings);
        const next=settings?{afterEdit:c.afterEdit===true,settings}:null;
        // Theme changes and unrelated shortcut writes resend the same prefs.
        if(JSON.stringify(next)!==JSON.stringify(typingOpts)){forgetTyping();typingOpts=next;}
        return true;
      }
      if(c.type==="focusGeometry")return focusGeometry(c.id);
      if(c.type==="stopViewport"){
        if(c.cameraToken===cameraToken&&(!c.request||c.request===glide?.request))interruptGlide();
        return true;
      }
      if(c.type==="translate"&&(closed||!canEdit()||api.getAppState().viewModeEnabled))motion=null;
      editable();
      if(["fitText","scaleText","legacyScale","cancelFit","insertCrop","connectSelection","connectMarks","createBranch","select","patch","remove","translate","editText","undo","redo","penMode"].includes(c.type))fitRevision++;
      if(c.type==="cancelOptimize"){fitRevision++;return true;}
      if(c.type==="prepareOrganize"||c.type==="optimizeConnections"){fitRevision++;cancelOrganize();}
      if(c.type==="cancelFit"||(c.type==="cancelOrganize"&&(!c.token||activeOrganize?.token===c.token)))cancelOrganize();
      switch(c.type){
        case "createBranch": {
          const a=api.getAppState(),shape=c.shape,arrow=c.arrow;
          if(c.cameraToken!==cameraToken||c.sceneGeneration!==sceneGeneration||resizeBusy(a))
            fail("The drawing changed. Select the anchor and try adding the branch again.");
          const old=elementsNow(),index=connectionIndex(old,a.lockedMultiSelections||{}),{by}=index;
          const anchor=checkedEndpoint(index,c.anchor,c.anchor?.[0],
            "The anchor is locked or unavailable. Select an unlocked shape to add a branch.",
            "The anchor moved. Try adding the branch again.");
          validateElements([shape,arrow]);
          if(!branchTypes.has(shape.type)||shape.locked||shape.isDeleted||shape.containerId||shape.frameId||shape.groupIds?.length||by.has(shape.id)||
             shape.width<=0||shape.height<=0)fail("Invalid branch shape.");
          checkConnector(arrow,anchor,shape,by);
          if(old.some(e=>!e.isDeleted&&!e.containerId&&e.type!=='arrow'&&shape.x+shape.width>e.x+2&&shape.x<e.x+e.width-2&&
             shape.y+shape.height>e.y+2&&shape.y<e.y+e.height-2))fail("The space next to this shape changed. Try adding the branch again.");
          // Only the anchor's backlink changes. Never overwrite it with a
          // stale snapshot or create the branch without its arrow.
          const link={id:arrow.id,type:'arrow'},next=old.map(e=>e===anchor?bump(e,{boundElements:[...(e.boundElements||[]),link]}):e);
          api.updateScene({elements:next.concat({...shape,boundElements:[link]},arrow),appState:{selectedElementIds:selection([shape.id])},captureUpdate:"IMMEDIATELY"});
          return true;
        }
        case "connectSelection": case "connectMarks": {
          const marked=c.type==="connectMarks",a=api.getAppState(),nodes=c.nodes,arrows=c.arrows;
          // The explicit mark path supplies its last two IDs in mark order. The
          // native click path still *requires* a completed trusted click chain.
          const order=marked&&Array.isArray(nodes)&&nodes.length===2?{ids:nodes.map(n=>n?.[0])}:marked?null:picks.read();
          if(!order||marked&&(c.cameraToken!==cameraToken||!order.ids.every(validId)||order.ids[0]===order.ids[1])||
             !marked&&order.serial!==c.serial||!Array.isArray(nodes)||!Array.isArray(arrows)||
             order.ids.length!==nodes.length||arrows.length!==nodes.length-1||resizeBusy(a)||getView().editing)
            fail(marked?"The marked shapes changed. Mark two shapes again.":"The selection changed. Shift-click the shapes again.");
          const old=elementsNow(),index=connectionIndex(old,a.lockedMultiSelections||{}),{by}=index,directed=new Map,add=new Map,append=[];
          const remember=(x,y)=>{if(!directed.has(x))directed.set(x,new Set);directed.get(x).add(y);};
          for(const e of old)if(!e.isDeleted&&e.type==='arrow'&&e.startBinding&&e.endBinding){
            const src=e.startBinding.elementId,dst=e.endBinding.elementId;
            if(e.endArrowhead)remember(src,dst);if(e.startArrowhead)remember(dst,src);
          }
          const attach=(node,id)=>{if(!add.has(node))add.set(node,[]);add.get(node).push({type:'arrow',id});};
          const unavailable=marked?"Mark two unlocked shapes or standalone text.":"Shift-click unlocked shapes or standalone text, one at a time.";
          for(let i=0;i<nodes.length;i++)checkedEndpoint(index,nodes[i],order.ids[i],unavailable,"A selected shape moved. Try connecting it again.");
          validateElements(arrows);
          for(let i=0;i<arrows.length;i++){
            const src=order.ids[i],dst=order.ids[i+1],e=arrows[i];
            checkConnector(e,by.get(src),by.get(dst),by);
            if(directed.get(src)?.has(dst))continue;
            remember(src,dst);append.push(e);attach(src,e.id);attach(dst,e.id);
          }
          // Merge only backlinks into the fresh originals. Do not replace shapes
          // with an earlier cross-world snapshot; preserve selection and files.
          if(append.length){const next=old.map(e=>add.has(e.id)?bump(e,{boundElements:[...(e.boundElements||[]),...add.get(e.id)]}):e);
            api.updateScene({elements:next.concat(append),...(marked?{appState:{selectedElementIds:selection([append[0].id])}}:{}),captureUpdate:"IMMEDIATELY"});}
          return {created:append.length,existing:arrows.length-append.length};
        }
        case "takeOutlineUndo":{
          if(!cameraToken||c.cameraToken!==cameraToken||!soloOutline?.undone||api.getSceneElements().some(e=>!e.isDeleted))return null;
          const ids=[...soloOutline.ids];
          for(const step of [...soloOutline.chain].reverse()){
            if(ids.length>=c.count)break;
            ids.push(...step);
          }
          soloOutline.undone=false;soloOutline.chain=[];
          return ids.length===c.count?ids:null;
        }
        case "prepareCanvasTool": return prepareCanvasTool(c.tool);
        case "applyCanvasTool": return applyCanvasTool(c);
        case "cancelCanvasTool": if(activeCanvasTool?.token===c.token)activeCanvasTool=null;return true;
        case "optimizeConnections": return optimizeConnections();
        case "prepareOrganize": return prepareOrganize(c);
        case "commitOrganize": return commitOrganize(c);
        case "cancelOrganize": return true;
        case "focus": return focus();
        case "insertCrop": {
          // Only the selected PNG reaches the active native editor. This is one
          // native history capture, and a cache entry is exported only while
          // referenced: undoing a fresh insertion doesn't save a hidden crop.
          const a=api.getAppState(),geom=[c.x,c.y,c.width,c.height],src=c.dataURL;
          if(suppress || root.closest?.("[inert]") || getView().editing || a.isResizing || a.isRotating || a.draggingElement || a.newElement ||
              a.isCollaborating || a.collaborators?.size)
            fail("Use an editable local whiteboard and finish editing before inserting the crop.");
          if(!geom.every(finite)||Math.abs(c.x)>1e9||Math.abs(c.y)>1e9||c.width<=0||c.height<=0||
             c.width>2400||c.height>2400||typeof src!=="string"||!src.startsWith("data:image/png;base64,iVBORw0KGgo")||
             src.length>22+Math.ceil(12*1024*1024/3)*4)fail("Invalid PDF crop image.");
          const imgHeader=atob(src.slice(22,54)), bytes=Uint8Array.from(imgHeader,ch=>ch.charCodeAt(0));
          if(bytes.length!==24)fail("Invalid PDF crop PNG.");
          const h=new DataView(bytes.buffer),pw=h.getUint32(16),ph=h.getUint32(20);
          if(h.getUint32(8)!==13||h.getUint32(12)!==0x49484452||!pw||!ph||pw!==c.pixelWidth||ph!==c.pixelHeight||
              pw>3072||ph>3072||pw*ph>4000000)fail("Invalid PDF crop dimensions.");
          const old=api.getSceneElementsIncludingDeleted?.()||api.getSceneElements();
          const taken=new Set([...imageBindings.keys(), ...nativeImageIds.keys(), ...old.map(e=>e.fileId).filter(Boolean)]);
          const fid=uniqueFileId(taken,api.getFiles()), now=Date.now();
          let id;const elementIds=new Set(old.map(e=>e.id));do{id="rev-crop-"+crypto.randomUUID();}while(elementIds.has(id));
          const img={id,type:"image",x:c.x,y:c.y,width:c.width,height:c.height,angle:0,strokeColor:"transparent",
            backgroundColor:"transparent",fillStyle:"solid",strokeWidth:1,strokeStyle:"solid",roughness:0,opacity:100,
            groupIds:[],frameId:null,roundness:null,seed:crypto.getRandomValues(new Uint32Array(1))[0]>>>1,version:1,
            versionNonce:crypto.getRandomValues(new Uint32Array(1))[0]>>>1,index:null,isDeleted:false,boundElements:null,
            updated:now,link:null,locked:false,fileId:fid,status:"saved",scale:[1,1],crop:null};
          const file={id:fid,mimeType:"image/png",dataURL:src,created:now};
          api.addFiles([file]);
          if(!sameAsset(assetAt(api.getFiles(),fid),file))fail("The editor could not store the crop; nothing was placed.");
          api.updateScene({elements:[...old,img],appState:{selectedElementIds:{[id]:true},selectedGroupIds:{},editingGroupId:null},
            captureUpdate:"IMMEDIATELY"});
          return {id,fileId:fid,priorEmpty:!old.some(e=>!e.isDeleted)};
        }
        case "fitText": case "scaleText": return fitText(c);
        case "legacyScale": return legacyScale(c);
        case "cancelFit": return true; // invalidation happens before dispatch
        case "penMode":{const a=api.getAppState();if(typeof a.penMode!=="boolean")return false;api.updateScene({appState:{penMode:typeof c.value==="boolean"?c.value:!a.penMode},captureUpdate:"NEVER"});return true;}
        case "select":api.updateScene({appState:{selectedElementIds:selection(c.ids),selectedGroupIds:{},editingGroupId:null},captureUpdate:"NEVER"});return true;
        case "animateViewport":return animateViewport(c);
        case "viewport":{
          // A keyboard focus glide can still have a request in transit when
          // the next file opens. Never apply an old board's animation to it.
          if(c.cameraToken!==undefined&&c.cameraToken!==cameraToken)return true;
          interruptGlide();const v={};for(const k of ["scrollX","scrollY"])if(finite(c[k]))v[k]=Math.max(-1e9,Math.min(1e9,c[k]));
          if(finite(c.zoom))v.zoom={value:Math.max(.1,Math.min(30,c.zoom))};api.updateScene({appState:v,captureUpdate:"NEVER"});return true;}
        case "remove": {
          const a=api.getAppState(),old=elementsNow(),targets=c.targets;
          if(resizeBusy(a)||!Array.isArray(targets)||!targets.length||targets.length>old.length)
            fail("Finish editing and select the items to delete.");
          const {by,protectedNode}=connectionIndex(old,a.lockedMultiSelections||{}),remove=new Set,frames=new Set;
          for(const item of targets){
            const e=Array.isArray(item)&&by.get(item[0]);
            if(!e||e.version!==item[1]||e.versionNonce!==item[2]||protectedNode(e))
              fail("The selection changed or is locked. Nothing was deleted.");
            remove.add(e.id);
            if(e.type==="frame"||e.type==="magicframe")frames.add(e.id);
          }
          // A frame deletion releases its contents (including locked children).
          // Ctrl/Shift selections can contain both the frame and direct children.
          for(const e of old)if(frames.has(e.frameId)||frames.has(by.get(e.containerId)?.frameId))remove.delete(e.id);
          for(const e of old)if(!e.isDeleted&&e.containerId&&remove.has(e.containerId)){
            if(protectedNode(e))fail("A bound label is locked. Nothing was deleted.");
            remove.add(e.id);
          }
          const elements=old.map(e=>{
            if(e.isDeleted)return e;
            if(remove.has(e.id))return bump(e,{isDeleted:true});
            const change={};
            if(remove.has(e.frameId))change.frameId=null;
            if(remove.has(e.startBinding?.elementId))change.startBinding=null;
            if(remove.has(e.endBinding?.elementId))change.endBinding=null;
            if(e.boundElements?.some(b=>remove.has(b.id)))change.boundElements=e.boundElements.filter(b=>!remove.has(b.id));
            return Object.keys(change).length?bump(e,change):e;
          });
          api.updateScene({elements,appState:{selectedElementIds:{},selectedGroupIds:{},editingGroupId:null},captureUpdate:"IMMEDIATELY"});
          return true;
        }
        case "patch":{validateElements(c.elements??[]);if(c.files)validateFiles(c.files);
          const oldElements=api.getSceneElementsIncludingDeleted?.()||api.getSceneElements(),fresh=api.getFiles(),taken=new Map;
          const sel=c.selectedIds?selection(c.selectedIds):null;
          const publicElements=exportedElements(oldElements);
          for(let i=0;i<oldElements.length;i++){
            const logical=fileId(publicElements[i]),actual=fileId(oldElements[i]);
            if(logical){const f=assetAt(fresh,actual);if(f)taken.set(logical,imageBindings.get(logical)?.raw||f);}
          }
          for(const e of c.elements||[])if(!e.isDeleted&&fileId(e)&&!own(c.files||{},e.fileId)&&!imageBindings.has(e.fileId)&&!taken.has(e.fileId)&&!assetAt(fresh,e.fileId))fail("An image in this component is missing. The drawing was not changed.");
          const {bindings,requested}=stageFiles(c.files||{},imageBindings,taken);
          const ext=new Map((c.elements||[]).map(e=>{const id=fileId(e),mapped=bindings.get(requested.get(id)||id);return [e.id,mapped?reidentify(e,mapped.internal):e];}));
          const els=oldElements.map(old=>{if(!ext.has(old.id))return old;const e=ext.get(old.id);ext.delete(old.id);return bump(old,e);});
          for(const e of ext.values())els.push({...e,index:e.index??null,version:e.version||1,versionNonce:e.versionNonce||0,updated:Date.now()});
          api.updateScene({elements:els,...(sel?{appState:{selectedElementIds:sel}}:{}),captureUpdate:capture(c.capture)});bindImages(bindings);return true;}
        case "translate":{
          const a=api.getAppState(),ids=c.ids||trueKeys(a.selectedElementIds);safeIds(ids);
          if(![c.dx??0,c.dy??0].every(n=>finite(n)&&Math.abs(n)<=1e7))fail("Invalid translation.");
          if(c.gesture!=null&&!validId(c.gesture))fail("Invalid movement gesture.");
          const finish=()=>{const m=motion;motion=null;if(!m?.wrote)return;
            // EVENTUALLY previews do not enter undo history. The native store
            // compares the final write to the live scene by *element version*.
            // A copied array alone is identical, so stamp just our unchanged
            // preview elements once to commit the entire gesture as one undo.
            const next=elementsNow().map(e=>{const last=m.touched.get(e.id);
              return last&&!e.isDeleted&&!e.locked&&last.version===e.version&&last.versionNonce===e.versionNonce?bump(e,{}):e;});
            api.updateScene({elements:next,captureUpdate:"IMMEDIATELY"});};
          const busy=()=>suppress||root.closest?.("[inert]")||a.editingTextElement||a.editingElement||
            a.editingLinearElement?.isEditing||a.openDialog||a.activeEmbeddable?.state==="active"||a.isResizing||a.isRotating||
            a.draggingElement||a.newElement||root.querySelector?.("textarea.excalidraw-wysiwyg");
          if(c.phase==="start"){finish();if(busy())fail("Finish editing or dragging before moving elements.");
            motion={ids:[...ids],selected:new Set(trueKeys(a.selectedElementIds)),gesture:c.gesture,wrote:false,touched:new Map};return true;}
          if(c.phase==="move"||c.phase==="end"){
            if(!motion||motion.gesture!==c.gesture){if(c.phase==="end")return true;fail("The board or movement gesture changed.");}
            if(c.phase==="end"){finish();return true;}
          }
          if(c.dx||c.dy){
            const phased=c.phase==="move";
            if(busy()){if(phased)finish();fail("Finish editing or dragging before moving elements.");}
            if(phased){const now=a.selectedElementIds||{};let matched=0;
              for(const k in now)if(own(now,k)&&now[k]){if(!motion.selected.has(k)){finish();fail("The selection changed during movement.");}matched++;}
              if(matched!==motion.selected.size){finish();fail("The selection changed during movement.");}
            }
            const selected=phased?motion.ids:ids;if(!selected.length)return true;
            let next;
            try{next=translated(elementsNow(),selected,c.dx||0,c.dy||0,a.lockedMultiSelections||{},phased?motion.touched:null);}
            catch(e){if(phased)finish();throw e;}
            api.updateScene({elements:next,captureUpdate:phased?"EVENTUALLY":"IMMEDIATELY"});
            if(phased)motion.wrote=true;
          }return true;}
        case "editText":case "undo":case "redo":{focus();const mac=/Mac|iPhone|iPad/.test(navigator.platform);const k=c.type==="editText"?"Enter":"z";const e=new KeyboardEvent("keydown",{key:k,code:k==="Enter"?"Enter":"KeyZ",bubbles:true,cancelable:true,[mac?"metaKey":"ctrlKey"]:c.type!=="editText",shiftKey:c.type==="redo"});root.dispatchEvent(e);return true;}
        case "properties":return afterPaint().then(()=>{const panel=root.querySelector('.selected-shape-actions,.panelColumn,[aria-label="Selected shape actions"]');const b=panel?.querySelector('button:not([disabled]),input:not([disabled]),[tabindex="0"]');if(b){b.focus();return true;}return false;});
        default:fail("Unknown editor command.");
      }}
    function close(){closed=true;activeCanvasTool=null;soloOutline=null;toolCameras.clear();routeHistory.clear();forgetTyping();interruptGlide();panOff.forEach(remove=>remove());picks.close();cancelOrganize();if(typeof off==="function")off();if(typeof offScroll==="function")offScroll();cancelAnimationFrame(changeRaf);cancelAnimationFrame(viewRaf);imageBindings.clear();nativeImageIds.clear();recentAliases.clear();}
    return {getScene,load,command,getView,focus,close,elements:()=>{active();return exportedElements(api.getSceneElements());}};
  }
  const api=Object.freeze({adapter,validateScene,translated,exportState,hasNativeContent});
  Object.defineProperty(globalThis,"RevEditorCore",{value:api,configurable:true});
})();
