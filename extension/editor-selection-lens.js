/* Selection-only preview. It consumes existing native change notifications;
 * no selection polling, camera mutations, filesystem access, or idle RAF. */
(() => {
  "use strict";
  const bounded=(v,lo,hi,f)=>Number.isFinite(v)?Math.min(hi,Math.max(lo,Math.round(v))):f;
  const MAX=1500, RATIO=1.5;
  const INSET=12, GUTTER=10, MIN_DOCK=96;
  // Pinned LayerUI styles-panel island / compact container, plus older hosted
  // Excalidraw's scrollable .App-menu__left. Do not measure a full grid column.
  const LEFT='[data-viewport-ui-name="stylesPanel"],.selected-shape-actions-container,.App-menu__left,.exc-region-item--pen-mode';
  const RIGHT='[data-viewport-ui-name="sidebar"]';
  const FOOT='[data-viewport-ui="bottom"],.App-mobile-menu,.zoom-actions,.undo-redo-buttons,.disable-zen-mode--visible';
  const TOP='.App-toolbar-container';
  const CONTROLS=[LEFT,RIGHT,FOOT,TOP].join(',');

  function settings(p={}) {
    const max=bounded(p.lensMaxWidth,160,720,420);
    return {enabled:p.lensEnabled!==false,active:p.active===true,opacity:bounded(p.lensOpacity,10,100,92),
      width:Math.min(max,bounded(p.lensWidth,160,720,260)),max};
  }
  // A local rendering frame needs only visible geometry and the specifically
  // referenced image. Never clone a whole drawing element or a whole file entry.
  function projector(){
    const eCache=new WeakMap(),fCache=new WeakMap();
    const kinds=new Set(["rectangle","diamond","ellipse","text","line","arrow","freedraw","image","frame","magicframe","stickynote"]);
    const scalar=("id type x y width height angle index strokeColor backgroundColor fillStyle strokeWidth strokeStyle roughness opacity seed version versionNonce frameId "+
      "baseHeight fontSize baseFontSize fontFamily textAlign verticalAlign containerId autoResize lineHeight labelPosition startArrowhead endArrowhead elbowed "+
      "startIsSpecial endIsSpecial polygon simulatePressure fileId status").split(" ");
    const reject=()=>{throw Error("Selection exceeds live preview limits.");};
    const atom=v=>v==null||typeof v==="boolean"||Number.isFinite(v)||typeof v==="string"&&v.length<=220;
    const point=v=>{if(!Array.isArray(v)||v.length<2||![v[0],v[1]].every(Number.isFinite))reject();return [v[0],v[1]];};
    function members(v,keys){if(v==null)return null;const o={};for(const k of keys)if(k in v){if(!atom(v[k]))reject();o[k]=v[k];}return o;}
    function visual(e){
      const old=eCache.get(e);if(old&&old.version===e.version&&old.nonce===e.versionNonce)return old.el;
      const el=members(e,scalar);
      if(!kinds.has(el.type)||typeof el.id!=="string"||!["x","y","width","height"].every(k=>Number.isFinite(el[k])&&Math.abs(el[k])<=1e8))reject();
      for(const k of ["strokeColor","backgroundColor"])if(el[k]!=null&&(typeof el[k]!=="string"||el[k].length>100||/url|var\(|@|[;{}]/i.test(el[k])))reject();
      if(el.fontFamily!=null&&!Number.isInteger(el.fontFamily)&&!(typeof el.fontFamily==="string"&&/^\d+$/.test(el.fontFamily)))reject();
      Object.assign(el,{isDeleted:false,locked:false,link:null,groupIds:[]});
      if(e.type==="text"){el.text=e.text;el.originalText=e.originalText??e.text;}
      if(e.type==="frame"||e.type==="magicframe")el.name=null; // frame captions are not painted here
      el.boundElements=e.boundElements?.map(b=>members(b,["id","type"]))??null;
      for(const [k,keys] of [["roundness",["type","value"]],["arc",["start","sweep"]],["crop",["x","y","width","height","naturalWidth","naturalHeight"]],["strokeOptions",["streamline","variability"]]])
        if(e[k]!==undefined)el[k]=members(e[k],keys);
      for(const k of ["startBinding","endBinding"])if(e[k]!==undefined){el[k]=members(e[k],["elementId","mode","gap","focus"]);if(e[k]?.fixedPoint)el[k].fixedPoint=point(e[k].fixedPoint);}
      if(e.points)el.points=e.points.map(point);if(e.scale)el.scale=point(e.scale);
      if(e.pressures){if(!e.pressures.every(Number.isFinite))reject();el.pressures=e.pressures.slice();}
      if(e.fixedSegments!==undefined)el.fixedSegments=e.fixedSegments?.map(q=>({...members(q,["index"]),start:point(q.start),end:point(q.end)}))??null;
      eCache.set(e,{version:e.version,nonce:e.versionNonce,el});return el;
    }
    return req=>{
      let pts=0,chars=0,bytes=0,refs=0;
      if(!Array.isArray(req.elements)||!req.elements.length||req.elements.length>1500)reject();
      const files=Object.create(null),elements=req.elements.map(e=>{
        if(!e||typeof e!=="object")reject();
        if((pts+=(e.points?.length||0)+(e.fixedSegments?.length||0)*2)>120000||(e.pressures?.length||0)>(e.points?.length||0)||
          (refs+=(e.boundElements?.length||0))>30000)reject();
        if(e.type==="text"){
          if(typeof e.text!=="string"||e.originalText!=null&&typeof e.originalText!=="string")reject();
          if((chars+=e.text.length+(e.originalText?.length??e.text.length))>256000)reject();
        }
        if(e.type==="image"&&!Object.hasOwn(files,e.fileId)){
          const f=Object.hasOwn(req.files,e.fileId)&&req.files[e.fileId],data=f?.dataURL;
          if(typeof e.fileId!=="string"||e.fileId.length>200||typeof data!=="string"||!/^data:image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml)[;,]/i.test(data)||(bytes+=data.length)>16*1024*1024)reject();
          let val=fCache.get(f);if(!val||val.dataURL!==data||val.id!==e.fileId){
            const mimeType=data.slice(5,data.indexOf(",")).split(";")[0].toLowerCase();
            val={id:e.fileId,created:0,mimeType,dataURL:data};fCache.set(f,val);
          }files[e.fileId]=val;
        }return visual(e);
      });
      return {elements,files,editingId:req.editingId,width:req.width,height:req.height,dpr:req.dpr,theme:req.theme};
    };
  }
  function remoteRenderer(root,base) {
    const doc=root.ownerDocument, win=doc.defaultView;
    const url=new URL(base);
    if(!/^chrome-extension:\/\/[a-p]{32}$/.test(url.origin=== "null"?url.protocol+"//"+url.host:url.origin)||
        url.pathname!=="/editor-pane.html"||url.search||url.hash)throw Error("Local preview renderer unavailable.");
    const origin=url.protocol+"//"+url.host;
    const token=win.crypto.randomUUID();url.hash="selection-lens-"+token;
    const shell=doc.createElement("span"),sh=shell.attachShadow({mode:"closed"}),frame=doc.createElement("iframe");
    shell.style.cssText="position:fixed;left:-400px;top:0;width:5px;height:5px;opacity:0;pointer-events:none";
    shell.setAttribute("aria-hidden","true");shell.inert=true;
    frame.width=5;frame.height=5;frame.tabIndex=-1;frame.title="Local selection preview renderer";
    const {port1,port2}=new win.MessageChannel();
    let serial=0,pending=null,closed=false,hasPort=false,done,sent=Object.create(null),releaseEpoch=0,mayHaveSource=false;
    const ready=new Promise(r=>done=r);
    function close(){
      if(closed)return;closed=true;win.clearTimeout(timeout);win.removeEventListener("message",connect);
      port1.close();port2.close();shell.remove();sent=Object.create(null);done(false);
      if(pending){pending.reject(Error("Preview renderer closed."));pending=null;}
    }
    function connect(e){
      if(hasPort||e.source!==frame.contentWindow||e.origin!==origin||e.data?.kind!=="exr-selection-lens-frame-ready-v1")return;
      hasPort=true;win.removeEventListener("message",connect);
      try{frame.contentWindow.postMessage({kind:"exr-selection-lens-open-v1",token},origin,[port2]);}catch{close();}
    }
    let timeout=win.setTimeout(close,15000);
    port1.onmessage=({data:m})=>{
      if(m?.ready===true){win.clearTimeout(timeout);done(true);return;}
      if(!pending||pending.serial!==m?.serial){m?.bitmap?.close?.();return;}
      const p=pending;pending=null;win.clearTimeout(timeout);
      if(m.ok===true)p.resolve(m);else p.reject(Error("Preview could not render this selection."));
    };
    port1.onmessageerror=close;port1.start();win.addEventListener("message",connect);
    frame.src=url.href;sh.append(frame);root.append(shell);
    return {close,releaseImage(){
      releaseEpoch++;
      if(!mayHaveSource||closed)return;
      mayHaveSource=false;
      try{port1.postMessage({kind:"release-image"});}catch{close();}
    },get closed(){return closed;},async render(request){
      const epoch=releaseEpoch;
      if(!await ready||closed||pending||epoch!==releaseEpoch)throw Error("Preview renderer unavailable.");
      return new Promise((resolve,reject)=>{pending={resolve,reject,serial:++serial};
        timeout=win.setTimeout(close,12000);
        const {files,...scene}=request,assetIds=Object.keys(files),replace=Object.create(null);
        for(const id of assetIds)if(files[id]!==sent[id])replace[id]=files[id];
        try{port1.postMessage({kind:"render",serial,request:scene,assetIds,replace});sent=files;mayHaveSource=assetIds.length>0;}catch{close();}
      });
    }};
  }
  function selection(api,scene,state,editingId,getIndex) {
    const ids=state.selectedElementIds||{},selected=[];
    for(const id in ids)if(Object.hasOwn(ids,id)&&ids[id]){
      if(selected.length>=MAX)return {tooMany:true};selected.push(id);
    }
    if(editingId&&!selected.includes(editingId))selected.push(editingId);
    if(!selected.length)return null;
    let index=api.getSceneElementsMapIncludingDeleted?.();
    if(!index?.get)index=getIndex(scene||api.getSceneElements());
    const found=new Map,add=id=>{
      const e=index.get(id);if(e&&!e.isDeleted)found.set(id,e);return e;
    };
    for(const id of selected){
      const e=add(id);if(!e)continue;
      if(e.type==="text"&&e.id===editingId&&e.containerId)add(e.containerId);
      for(const b of e.boundElements||[])if(b?.type==="text")add(b.id);
    }
    if(!found.size)return null;
    if(found.size>MAX)return {tooMany:true};
    // Native scene order, including arrows below their bound labels. Modern
    // renderers expose fractional index; only sort via the old array if needed.
    const elements=[...found.values()];
    if(elements.length>1){
      if(elements.every(e=>typeof e.index==="string"))elements.sort((a,b)=>a.index<b.index?-1:a.index>b.index?1:0);
      else return {elements:(scene||api.getSceneElements()).filter(e=>found.has(e.id))};
    }
    return {elements};
  }
  function liveStandalone(elements,id){
    const e=elements.length===1?elements[0]:null;
    return id && e?.id===id && e.type==="text" && !e.containerId && !e.frameId &&
      [e.x,e.y,e.width,e.height,e.angle??0].every(Number.isFinite) && e.width>=0 && e.height>=0?e:null;
  }
  function fitLiveText(e,width,height){
    // Native getCommonBounds for unbound text is the AABB of its rectangle
    // rotated around its center. Match the pinned rasterizer's padding, fit
    // range and origin even though the live DOM supplies the entire image.
    const angle=e.angle??0,cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
    const ink=Math.max(1,Number(e.strokeWidth)||0);
    const w=Math.max(2,e.width*cos+e.height*sin)+ink*3;
    const h=Math.max(2,e.width*sin+e.height*cos)+ink*3;
    const margin=Math.min(15,height*.13,width*.13);
    const scale=Math.min((width-margin*2)/w,(height-margin*2)/h,24);
    return {x:e.x+e.width/2-width/(2*scale),y:e.y+e.height/2-height/(2*scale),scale};
  }
  function install({root,api,isAllowed,notify,nativeRender}) {
    const doc=root.ownerDocument,win=doc.defaultView;
    const project=projector();
    let config=settings(),base="",surface=null,aside=null,canvas=null,stage=null,overlay=null,grip=null,status=null;
    let caret=null,remote=null,idle=0,frame=0,observer=null,busy=false,closed=false,data=null,previous=null,paint=null,dirty=false;
    let drag=null,width=0,height=0,pendingWidth=null,scene=null,state=null,files=null,lastAsset=null,renderEpoch=0,lastAria="";
    let lastChange=null,indexedScene=null,fallbackIndex=null;
    let dock=null,dockActive=false,dockDirty=true,dockFrame=0,dockMutation=null;
    let dockWatching=new Set(),nativeSource=null;
    const managesNativeSource=typeof nativeRender?.releaseImage==="function";
    function releaseNativeSource(){
      // An eligible source is tracked before queueing its render. Once a
      // release invalidates that generation, repeated inactive changes do
      // not need to touch the renderer, even while old work is unwinding.
      if(!nativeSource)return;
      nativeSource=null;nativeRender.releaseImage();
    }
    function reconcileNativeSource(elements,assets,editing){
      if(!managesNativeSource)return false;
      const e=!editing&&elements.length===1&&elements[0].type==="image"?elements[0]:null;
      const url=e&&assets[e.fileId]?.dataURL||null;
      if(!url&&!nativeSource||url===nativeSource?.url&&e?.fileId===nativeSource?.fileId)return false;
      // Paint still keys on each selected element/revision; a different crop
      // of the exact same source can keep using this one decoded bitmap.
      releaseNativeSource();nativeSource=url?{fileId:e.fileId,url}:null;return true;
    }
    function getIndex(elements){
      if(!fallbackIndex||indexedScene!==elements){indexedScene=elements;fallbackIndex=new Map(elements.map(e=>[e.id,e]));}
      return fallbackIndex;
    }
    function releaseScene(){scene=state=files=lastAsset=lastChange=indexedScene=fallbackIndex=null;}

    const clearBitmap=()=>{if(canvas&&(canvas.width!==1||canvas.height!==1)){canvas.width=canvas.height=1;}paint=null;};
    const releaseRenderer=()=>{if(idle){win.clearTimeout(idle);idle=0;}if(remote){remote.close();remote=null;}};
    function conceal(immediately=false,keepDock=false){
      remote?.releaseImage?.();releaseNativeSource();
      if(!keepDock)stopDock();
      if(previous!==null||data)++renderEpoch;previous=null;data=null;dirty=false;clearBitmap();caret?.update(null);
      if(aside)aside.hidden=true;
      if(immediately){releaseRenderer();if(frame){win.cancelAnimationFrame(frame);frame=0;}}
      else if(remote&&!idle)idle=win.setTimeout(releaseRenderer,1800);
    }
    function readSurface(){return root.matches?.(".excalidraw")?root:root.querySelector?.(".excalidraw");}
    const available=()=>!closed&&config.enabled&&config.active&&isAllowed()&&(!managesNativeSource||!doc.hidden)&&(!root.closest?.("[inert]"));
    function stopDock(){
      observer?.disconnect();dockMutation?.disconnect();dockMutation=null;
      if(dockFrame)win.cancelAnimationFrame(dockFrame);
      dockFrame=0;dockActive=false;dockWatching.clear();dock=null;dockDirty=true;drag=null;
    }
    function dirtyDock(){
      if(!dockActive)return;dockDirty=true;
      if(!dockFrame)dockFrame=win.requestAnimationFrame(()=>{
        dockFrame=0;
        if(!dockActive||!available())return;
        if(drag&&aside&&!aside.hidden){
          // An inspector dropdown/mode can appear during resize; keep the
          // grip out of the new control lane without writing to preferences.
          place(width);
          if(width<MIN_DOCK){drag=null;conceal(false,true);}
        }else check(true);
      });
    }
    function armDockMutation(){
      if(!dockMutation)return;
      dockMutation.disconnect();
      // The desktop layer wrapper is itself replaced by sibling MobileMenu
      // controls at Excalidraw's native phone breakpoint. Observe structure
      // from the owning surface and attributes only on chosen controls, not
      // continuously on every canvas/tool/caret node.
      dockMutation.observe(surface,{subtree:true,childList:true});
      for(const n of dockWatching)dockMutation.observe(n,{attributes:true,attributeFilter:['class','hidden','aria-hidden','style']});
    }
    function startDock(){
      if(dockActive)return;
      dockActive=true;dockDirty=true;observer?.observe(surface);
      if(!win.MutationObserver)return;
      const affects=n=>n?.matches?.(CONTROLS)||n?.querySelector?.(CONTROLS);
      dockMutation=new win.MutationObserver(changes=>{
        if(changes.some(r=>r.type==='childList'
          ?[...r.addedNodes,...r.removedNodes].some(affects)
          :dockWatching.has(r.target)))dirtyDock();
      });
      armDockMutation();
    }
    function readDock(){
      const zen=state.zenModeEnabled===true;
      if(dock&&!dockDirty&&dock.zen===zen)return dock;
      dockDirty=false;
      const r=surface.getBoundingClientRect();
      const w=Math.min(surface.clientWidth,Math.max(0,(win.innerWidth??r.right)-r.left));
      const h=Math.min(surface.clientHeight,Math.max(0,(win.innerHeight??r.bottom)-r.top));
      const clipRight=r.left+w,clipBottom=r.top+h,below=Math.max(0,surface.clientHeight-h);
      const controlSet=new Set(surface.querySelectorAll?.(CONTROLS)||[]);
      if(controlSet.size!==dockWatching.size||[...controlSet].some(n=>!dockWatching.has(n))){
        for(const n of dockWatching)if(!controlSet.has(n))observer?.unobserve?.(n);
        for(const n of controlSet)if(!dockWatching.has(n))observer?.observe(n);
        dockWatching=controlSet;armDockMutation();
      }
      let left=INSET,right=INSET,bottom=64,top=INSET;
      for(const n of controlSet){
        if(n.closest('[hidden],[aria-hidden="true"],.transition-left,.transition-bottom,.transition-right'))continue;
        const c=n.getBoundingClientRect(),style=win.getComputedStyle(n);
        if(!c.width||!c.height||c.right<=r.left||c.left>=clipRight||c.bottom<=r.top||c.top>=clipBottom||
           style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'||style.opacity==='0')continue;
        if(n.matches(LEFT)&&!zen&&c.left<r.left+w*.55){left=Math.max(left,Math.ceil(c.right-r.left+GUTTER));}
        if(n.matches(RIGHT)&&c.left>r.left+w*.45)right=Math.max(right,Math.ceil(clipRight-c.left+GUTTER));
        if(n.matches(FOOT)||n.matches(TOP)&&c.top>r.top+h*.5)bottom=Math.max(bottom,Math.ceil(clipBottom-c.top+GUTTER));
        else if(n.matches(TOP)&&c.top<r.top+h*.5)top=Math.max(top,Math.ceil(c.bottom-r.top+GUTTER));
      }
      // Retain a left lane across native style/label editing and paint
      // changes. Release it on a new pane/session, breaking Zen, or a real
      // responsive width change, where the native inspector changes modes.
      if(dock&&dock.zen===zen&&Math.abs(dock.w-w)<12)left=Math.max(left,dock.left);
      dock={left,right,bottom,below,top,w,h,zen};return dock;
    }
    function bounds(){
      const {left,right,bottom,top,w,h}=readDock();
      const room=Math.min(w-left-right,Math.floor((h-bottom-top)*RATIO));
      const max=Math.max(0,Math.min(config.max,room));return [Math.min(160,max),max];
    }
    function place(desired){
      const [min,max]=bounds();
      const left=dock.left+"px",bottom=(dock.bottom+dock.below)+"px";
      if(aside.style.left!==left)aside.style.left=left;
      if(aside.style.bottom!==bottom)aside.style.bottom=bottom;
      const nextWidth=Math.floor(Math.min(max,Math.max(min,desired))),nextHeight=Math.round(nextWidth/RATIO);
      if(nextWidth!==width||nextHeight!==height||!aside.style.width){
        width=nextWidth;height=nextHeight;aside.style.width=width+"px";aside.style.height=height+"px";
        updateOverlay();
      }
      const sig=[min,max,width].join("/");
      if(sig!==lastAria){lastAria=sig;
        grip.setAttribute("aria-valuemin",String(min));grip.setAttribute("aria-valuemax",String(max));grip.setAttribute("aria-valuenow",String(width));
        grip.setAttribute("aria-valuetext",width+" pixels wide");grip.disabled=max<=min;
      }
    }
    function commitSize(value){
      const n=Math.round(value);
      if(n>=160&&n<=config.max){pendingWidth=n;notify(n);}
      check(true);
    }
    function mount(node){
      if(surface===node&&aside)return;
      unmount();surface=node;
      const make=(tag,cl)=>{const n=doc.createElement(tag);n.className=cl;return n;};
      aside=make("aside","exr-selection-magnifier");aside.setAttribute("role","region");aside.setAttribute("aria-label","Selection magnifier");aside.setAttribute("data-exr-ui","");aside.hidden=true;
      stage=make("div","exr-lens-stage");canvas=make("canvas","exr-lens-bitmap");canvas.width=canvas.height=1;canvas.setAttribute("aria-hidden","true");
      overlay=make("div","exr-lens-overlay");status=make("div","exr-lens-status");status.hidden=true;
      grip=make("button","exr-lens-resize");grip.type="button";grip.setAttribute("role","slider");grip.setAttribute("aria-label","Resize selection magnifier");
      const top=make("span","exr-lens-edge exr-lens-edge-top"),right=make("span","exr-lens-edge exr-lens-edge-right");
      top.setAttribute("aria-hidden","true");right.setAttribute("aria-hidden","true");
      stage.append(canvas,overlay,status);aside.append(stage,top,right,grip);surface.append(aside);
      const own=e=>{e.preventDefault();e.stopPropagation();};
      for(const [handle,edge] of [[top,"top"],[right,"right"],[grip,"corner"]]){
        handle.addEventListener("pointerdown",e=>{
          if(!e.isTrusted||e.button!==0||drag||grip.disabled)return;
          own(e);drag={id:e.pointerId,x:e.clientX,y:e.clientY,width};
          try{handle.setPointerCapture(e.pointerId);}catch{drag=null;}
        });
        handle.addEventListener("pointermove",e=>{
          if(!e.isTrusted||e.pointerId!==drag?.id)return;
          own(e);const dx=e.clientX-drag.x,dy=(drag.y-e.clientY)*RATIO;
          if(Math.abs(dx)+Math.abs(dy)>1)drag.moved=true;
          place(drag.width+(edge==="right"?dx:edge==="top"?dy:Math.abs(dx)>=Math.abs(dy)?dx:dy));
        });
        handle.addEventListener("pointerup",e=>{
          if(!e.isTrusted||e.pointerId!==drag?.id)return;
          own(e);const {width:before,moved}=drag;drag=null;
          if(moved&&width!==before)commitSize(width);else check(true);
        });
        const cancel=e=>{if(e.pointerId!==drag?.id)return;drag=null;check(true);};
        handle.addEventListener("pointercancel",cancel);handle.addEventListener("lostpointercapture",cancel);
      }
      grip.addEventListener("keydown",e=>{
        if(!e.isTrusted||!["ArrowUp","ArrowRight","ArrowDown","ArrowLeft","Home","End"].includes(e.key))return;
        own(e);const [min,max]=bounds();const step=e.shiftKey?32:8;
        place(e.key==="Home"?min:e.key==="End"?max:width+(["ArrowUp","ArrowRight"].includes(e.key)?step:-step));
        commitSize(width);
      });
      if(typeof win.ResizeObserver==="function"){
        observer=new win.ResizeObserver(dirtyDock);
      }
      caret=globalThis.RevMagnifierCaret?.install({root:surface,api,stage:overlay,requestRender:requestCaretRender});
    }
    function unmount(){
      stopDock();observer=null;caret?.destroy();caret=null;aside?.remove();
      surface=aside=canvas=stage=overlay=grip=status=null;drag=null;previous=null;paint=null;lastAria="";
    }
    function updateOverlay(){
      if(!paint||!data?.elements){caret?.update(null);return;}
      const scale=paint.scale*(width-2)/paint.width;
      caret?.update({elements:data.elements,appState:state,renderScale:scale,sceneToLens:(x,y)=>[(x-paint.x)*scale,(y-paint.y)*scale]});
    }
    function applyOpacity(){if(aside){aside.style.setProperty("--exr-lens-opacity",config.opacity+"%");aside.style.setProperty("--exr-lens-alpha",String(config.opacity/100));}}
    function display(message){
      if(!status)return;
      if(status.hidden!==!message)status.hidden=!message;
      if(status.textContent!==(message||""))status.textContent=message||"";
    }
    function keyFor(list,edit,theme,dpr,w,h){
      const live=liveStandalone(list,edit),viewport=`${edit}|${theme}|${dpr}|${w}|${h}|`;
      if(live)return viewport+JSON.stringify([live.id,live.x,live.y,live.width,live.height,live.angle,live.strokeWidth]);
      return viewport+list.map(e=>`${e.id}/${e.version}/${e.versionNonce}/${e.x}/${e.y}/${e.width}/${e.height}/${e.angle}`).join("|");
    }
    let inCheck=false,rerender=false;
    function requestCaretRender(){
      if(data&&data.editingId===(caret?.getEditingId?.()||null))return;
      if(inCheck){if(!rerender){rerender=true;win.queueMicrotask(()=>{rerender=false;if(!closed)check();});}return;}
      check();
    }
    function check(force=false){
      if(inCheck)return;inCheck=true;
      try{
        if(!available()){conceal(true);return;}
        const node=readSurface();state=api.getAppState();
        if(!node?.isConnected||state.viewModeEnabled||state.openDialog||state.isLoading){conceal();return;}
        const nativeEditing=state.editingTextElement||state.editingElement;
        const editing=nativeEditing?.type==="text"?nativeEditing.id:null;
        const value=selection(api,scene,state,editing,getIndex);
        if(!value){if(data||aside&&!aside.hidden)conceal();return;}
        if(!aside||node!==surface){mount(node);applyOpacity();}
        startDock();
        if(idle){win.clearTimeout(idle);idle=0;}
        if(!drag)place(pendingWidth??config.width);
        if(width<MIN_DOCK){if(!aside.hidden||data)conceal(false,true);return;}
        if(value.tooMany){conceal(false,true);aside.hidden=false;display("Too many objects for a live preview");return;}
        const omit=caret?.getEditingId?.()||null,theme=state.theme==="dark"?"dark":"light",dpr=Math.min(2,Math.max(1,win.devicePixelRatio||1));
        const assets=Object.create(null);
        if(value.elements.some(e=>e.type==="image")){const source=files||api.getFiles();
          for(const e of value.elements)if(e.type==="image"&&Object.hasOwn(source,e.fileId))assets[e.fileId]=source[e.fileId];}
        const changedNativeSource=reconcileNativeSource(value.elements,assets,omit);
        if(changedNativeSource)++renderEpoch; // same ID/object can still carry different image bytes
        const key=keyFor(value.elements,omit,theme,dpr,width-2,height-2);
        const sameAssets=lastAsset&&Object.keys(assets).length===Object.keys(lastAsset).length&&Object.keys(assets).every(id=>lastAsset[id]===assets[id]);
        data={elements:value.elements,files:assets,editingId:omit,width:width-2,height:height-2,dpr,theme};lastAsset=assets;
        aside.hidden=false;
        if(previous!==key||!sameAssets||changedNativeSource){
          if(paint&&(changedNativeSource||paint.ids!==value.elements.map(e=>e.id).join("\0"))){clearBitmap();caret?.update(null);}
          // A cold hosted renderer can take a moment to load. Never show the
          // previous selection's paint, or a completely empty-looking panel.
          previous=key;dirty=true;display(paint?null:"Preparing preview…");
          if(!drag)queue();
        }else if(force&&dirty&&!drag)queue();
        if(force||previous!==key||paint)updateOverlay();
      }finally{inCheck=false;}
    }
    function queue(){if(!frame&&!busy)frame=win.requestAnimationFrame(draw);}
    async function draw(){
      frame=0;if(!dirty||drag||!data||!available())return;
      dirty=false;busy=true;
      const req=data,key=previous,asset=lastAsset,epoch=renderEpoch;
      try{
        const safe=project(req),live=liveStandalone(safe.elements,safe.editingId);
        if(live){
          if(caret?.getEditingId?.()!==safe.editingId){check();return;}
          // No glyph or owner ink belongs in this bitmap. Preserve the exact
          // fit and the real native DOM text/caret without exporting an empty
          // canvas, preparing fonts, or moving an ImageBitmap across processes.
          clearBitmap();
          paint={...fitLiveText(live,req.width,req.height),width:req.width,ids:live.id};
          display(null);updateOverlay();return;
        }
        const renderer=nativeRender||((p)=>{remote??=remoteRenderer(root,base);return remote.render(p);});
        const r=await renderer(safe);const bitmap=r?.bitmap;
        try{
          if(!available()||!canvas||aside.hidden||previous!==key||epoch!==renderEpoch||lastAsset!==asset&&Object.keys(asset).some(id=>asset[id]!==lastAsset?.[id]))return;
          if(!bitmap||!Number.isFinite(bitmap.width)||bitmap.width<1||!Number.isFinite(bitmap.height)||bitmap.height<1||
            ![r.x,r.y,r.scale].every(Number.isFinite)||r.scale<=0)throw Error("Invalid preview");
          const sameSize=canvas.width===bitmap.width&&canvas.height===bitmap.height;
          if(canvas.width!==bitmap.width)canvas.width=bitmap.width;
          if(canvas.height!==bitmap.height)canvas.height=bitmap.height;
          const ctx=canvas.getContext("2d");
          if(sameSize)ctx.clearRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(bitmap,0,0);display(null);
          paint={x:r.x,y:r.y,scale:r.scale,width:req.width,ids:req.elements.map(e=>e.id).join("\0")};
          updateOverlay();
        }finally{bitmap?.close?.();}
      }catch{if(remote?.closed)remote=null;if(epoch===renderEpoch&&previous===key&&aside&&!aside.hidden){releaseNativeSource();clearBitmap();display("Preview unavailable for this selection");}}
      finally{busy=false;if(dirty&&data&&available()&&!drag)queue();}
    }
    const visibility=()=>{
      if(doc.hidden){conceal(true);releaseScene();}
      else if(available())check(true);
    };
    if(managesNativeSource)doc.addEventListener?.("visibilitychange",visibility);
    return {
      changed(elements,a,f){
        if(!available()){lastChange=null;if(aside&&!aside.hidden)conceal(true);else releaseNativeSource();return;}
        const editing=a.editingTextElement||a.editingElement,changing=a.selectedElementsAreBeingDragged||a.isResizing||a.isRotating||a.editingLinearElement||editing;
        const replaced=nativeSource&&f?.[nativeSource.fileId]?.dataURL!==nativeSource.url;
        if(!replaced&&!changing&&lastChange&&lastChange.elements===elements&&lastChange.ids===a.selectedElementIds&&lastChange.files===f&&
           lastChange.theme===a.theme&&lastChange.dialog===a.openDialog&&lastChange.readonly===a.viewModeEnabled&&
           lastChange.loading===a.isLoading&&lastChange.zen===a.zenModeEnabled&&lastChange.dpr===win.devicePixelRatio&&!lastChange.changing)return;
        lastChange={elements,ids:a.selectedElementIds,files:f,theme:a.theme,dialog:a.openDialog,readonly:a.viewModeEnabled,
          loading:a.isLoading,zen:a.zenModeEnabled,dpr:win.devicePixelRatio,changing:!!changing};
        scene=elements;state=a;files=f;check();
      },
      configure(p){
        if(closed)return false;
        const next=settings(p);
        const rendererChanged=typeof p.url==="string"&&p.url!==base;
        if(rendererChanged){base=p.url;releaseRenderer();if(!nativeRender)previous=null;}
        const changed=rendererChanged||Object.keys(next).some(k=>next[k]!==config[k]);
        if(pendingWidth===next.width||next.width!==config.width||next.max!==config.max)pendingWidth=null;
        config=next;
        if(changed){applyOpacity();if(!available()){conceal(true);unmount();releaseScene();}
          else {scene=files=null;check(true);}}
        return true;
      },
      reset(){conceal();releaseScene();},
      close(){closed=true;if(managesNativeSource)doc.removeEventListener?.("visibilitychange",visibility);
        conceal(true);unmount();releaseScene();}
    };
  }
  Object.defineProperty(globalThis,"RevSelectionMagnifier",{value:Object.freeze({install,projector})});
})();
