/* The modern editor owns the lasso geometry, live trail, handles and selection.
 * A small compatibility path below is only for hosts without that native tool.
 * This renderer never accesses extension storage or handles preference writes. */
(() => {
  "use strict";
  const ids=a=>Object.keys(a.selectedElementIds||{}).filter(id=>a.selectedElementIds[id]);
  const isPointer=type=>type==="selection"||type==="lasso";
  const native=(api,a)=>typeof api.setActiveTool==="function"&&isPointer(a.preferredSelectionTool?.type);
  const busy=a=>a.isLoading||a.viewModeEnabled||a.isCollaborating||a.collaborators?.size||
    a.openDialog||a.editingTextElement||a.editingElement||a.selectedLinearElement?.isEditing||
    a.editingLinearElement?.isEditing||a.activeEmbeddable?.state==="active"||a.croppingElementId||
    a.isResizing||a.isRotating||a.selectedElementsAreBeingDragged||a.newElement||a.multiElement;

  // Apply the preference to the native toolbar as well as the current tool.
  // A passive restore in another pane must not take a pen out of someone's hand.
  function applyMode(api,a,mode,activate){
    const supported=native(api,a),type=supported&&mode==="lasso"?"lasso":"selection";
    const switchTool=(activate||isPointer(a.activeTool?.type))&&
      (a.activeTool?.type!==type||!!a.activeTool.fromSelection);
    if(switchTool&&typeof api.setActiveTool!=="function")return false;
    if(supported&&(a.preferredSelectionTool.type!==type||!a.preferredSelectionTool.initialized))
      api.updateScene({appState:{preferredSelectionTool:{type,initialized:true}},captureUpdate:"NEVER"});
    if(switchTool)api.setActiveTool({type,fromSelection:false},{keepSelection:true});
    return true;
  }

  function attach(api,root,available){
    const win=root.ownerDocument?.defaultView,doc=win?.document;
    if(!doc)return;
    const off=[];
    function listen(target,name,callback){
      target.addEventListener(name,callback,true);
      off.push(()=>target.removeEventListener(name,callback,true));
    }
    let desired=null,pending=false,frame=0,closed=false,space=false;
    let probe=null,gesture=null,manual=null,previous=null;
    const live=()=>!closed&&available()&&root.isConnected;
    const idle=a=>live()&&!busy(a)&&!gesture&&!manual&&a.cursorButton!=="down";
    function set(mode,activate){
      if(mode!=="lasso"&&mode!=="box"||typeof activate!=="boolean"||closed)return false;
      const a=api.getAppState();
      if(activate&&(!idle(a)||root.closest("[inert]")))return false;
      desired=mode;pending=true;
      if(!idle(a))return true;
      pending=false;
      return applyMode(api,a,mode,activate);
    }
    function changed(a){
      const preference=a.preferredSelectionTool?.type;
      // Excalidraw resets its preference when changing from compact to full
      // toolbar. Reconcile on the next frame, outside React's onChange.
      if(desired&&previous!==preference&&native(api,a)&&
          preference!==(desired==="lasso"?"lasso":"selection"))pending=true;
      previous=preference;
      if(pending&&!frame&&idle(a)){
        frame=win.requestAnimationFrame(()=>{frame=0;if(pending&&!closed)set(desired,false);});
      }
    }

    // Observe only gestures Excalidraw actually started. Native mousedown hit
    // testing distinguishes a blank path, a selected shape, a handle and a pan.
    let track=typeof api.onPointerDown==="function"&&typeof api.selection?.select==="function";
    if(track)try{
      const stop=api.onPointerDown((tool,down,e)=>{
        if(!probe||!down||tool?.type!=="lasso"||tool.fromSelection||e?.pointerId!==probe.id||
            down.resize?.handleType||!live())return;
        const hit=down.hit?.element;
        const path=!!down.drag?.blockDragging||(!hit&&!down.hit?.hasHitCommonBoundingBoxOfSelectedElements);
        gesture={...probe,hit:hit&&!hit.locked?(hit.containerId||hit.id):null,path,down};
        probe=null;
      });
      if(typeof stop==="function")off.push(stop);
    }catch{track=false;} // Some earlier hosts expose a stub; never block startup.
    const ephemeral={captureUpdate:"NEVER"};
    function cancel(physical=false,departing=false){
      probe=null;
      if(manual){const m=manual;manual=null;m.clear();}
      const g=gesture;gesture=null;
      if(!g?.path||!live())return;
      const a=api.getAppState();
      if(a.activeTool.type!=="lasso"||busy(a)||a.cursorButton!=="down")return;
      const restore=()=>api.updateScene({appState:g.previousSelection,captureUpdate:"NEVER"});
      if(physical){restore();return;}
      // Give the renderer its *cancel* path, not a click or an undo.
      // Restore inside that discrete event. React can defer a state update
      // made during lostpointercapture until *after* it commits pointercancel,
      // leaving a spurious selection-only Undo despite a visually correct UI.
      if(!departing)g.target.addEventListener("pointercancel",restore,{once:true,capture:true});
      try{
        g.target.dispatchEvent(new win.PointerEvent("pointercancel",{bubbles:true,
          pointerId:g.id,pointerType:g.kind,clientX:g.x,clientY:g.y,isPrimary:true}));
      }finally{
        g.target.removeEventListener("pointercancel",restore,true);
        if(g.target.hasPointerCapture?.(g.id))g.target.releasePointerCapture(g.id);
      }
    }
    listen(doc,"pointerdown",e=>{
      if(!e.isTrusted)return;
      if(gesture||manual)cancel();
      probe=null;
      if(desired!=="lasso"||!live()||!e.isPrimary||e.button!==0||e.ctrlKey||e.metaKey||
          e.altKey||space||!["mouse","pen"].includes(e.pointerType)||
          !e.target?.matches?.(".excalidraw canvas.interactive")||!root.contains(e.target)||
          root.closest("[inert]"))return;
      const a=api.getAppState();
      if(!idle(a))return;
      if(native(api,a)){
        if(track&&a.activeTool.type==="lasso"&&!a.activeTool.fromSelection)
          probe={id:e.pointerId,kind:e.pointerType,x:e.clientX,y:e.clientY,target:e.target,
            before:ids(a),shift:e.shiftKey,moved:false,previousSelection:{
              selectedElementIds:a.selectedElementIds,selectedGroupIds:a.selectedGroupIds,
              selectedLinearElement:a.selectedLinearElement,editingGroupId:a.editingGroupId}};
      }else if(a.activeTool?.type==="selection")manual=beginLegacy(api,a,e,live);
    });
    listen(win,"pointermove",e=>{
      if(!e.isTrusted)return;
      if(manual?.id===e.pointerId){manual.move(e);return;}
      const g=gesture;
      if(g?.id===e.pointerId&&!g.moved&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>3)g.moved=true;
    });
    listen(win,"pointerup",e=>{
      if(!e.isTrusted)return;
      probe=null;
      if(manual?.id===e.pointerId){const m=manual;manual=null;m.end(e);changed(api.getAppState());return;}
      const g=gesture;if(g?.id!==e.pointerId)return;
      gesture=null;
      const a=api.getAppState();
      if(!live()||busy(a)||a.activeTool?.type!=="lasso"||g.down.drag?.hasOccurred||
          g.down.resize?.isResizing||g.down.hit?.cycleTarget)return;
      const moved=g.moved||Math.hypot(e.clientX-g.x,e.clientY-g.y)>3;
      // The native lasso normally consumes an ordinary first click on an
      // unselected object. Retain the selection tool's single/Shift picks.
      // Snapshot the renderer's final IDs *before* its release handler so an
      // otherwise empty mouse-up doesn't add selection-only undo entries.
      if(!moved&&g.hit){
        if(g.shift&&g.before.includes(g.hit))api.selection.remove?.(g.hit,ephemeral);
        else if(g.shift)api.selection.add?.(g.hit,ephemeral);
        else api.selection.select(g.hit,ephemeral);
      }else if(g.path)api.selection.select(ids(a),ephemeral);
    });
    listen(win,"pointercancel",e=>{if(e.isTrusted&&(gesture?.id===e.pointerId||manual?.id===e.pointerId))cancel(true);});
    listen(win,"lostpointercapture",e=>{if(e.isTrusted&&(gesture?.id===e.pointerId||manual?.id===e.pointerId))cancel();});
    listen(win,"keydown",e=>{
      if(!e.isTrusted)return;
      if(e.code==="Space")space=true;
      if(e.key==="Escape"&&(gesture?.path||manual)){
        e.preventDefault();e.stopImmediatePropagation();cancel();
      }
    });
    listen(win,"keyup",e=>{if(e.isTrusted&&e.code==="Space")space=false;});
    listen(win,"blur",e=>{if(e.target===win){space=false;cancel();}});
    listen(doc,"visibilitychange",()=>{if(doc.hidden){space=false;cancel();}});
    listen(win,"wheel",()=>{if(manual)cancel();});
    // The split editor has its own isolated UI script. Neither this adapter
    // nor any message received from the page can request a preference write.
    const menu=win!==win.top&&root.id==="board"?win.RevSelectionMode?.mount({
      win,available:live,apply:set}):null;
    return {set,changed,leaving(){cancel(false,true);},
      loaded(){if(menu)menu.restore();else if(desired)set(desired,false);},
      close(){cancel(false,true);closed=true;menu?.close();if(frame)win.cancelAnimationFrame(frame);off.forEach(fn=>fn());}};
  }

  // Older Excalidraw builds expose only the box tool. Keep its click, drag,
  // resize and pan handling, replacing only a primary empty-canvas marquee.
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const on=(a,b,p)=>Math.abs(cross(a,b,p))<1e-7&&
    (p[0]-a[0])*(p[0]-b[0])<=0&&(p[1]-a[1])*(p[1]-b[1])<=0;
  function bounds(points){
    let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
    for(const [u,v] of points){x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);b=Math.max(b,v);}
    return [x,y,r,b];
  }
  function outline(e){
    const line=e.type==="arrow"||e.type==="line"||e.type==="freedraw";
    let data,cx=e.width/2,cy=e.height/2;
    if(line){
      if(!e.points?.length)return [];
      const [x,y,r,b]=bounds(e.points);cx=(x+r)/2;cy=(y+b)/2;
      data=e.points;
    }else{
      if(e.type==="ellipse")data=Array.from({length:48},(_,i)=>{
        const t=i*Math.PI/24;return [cx+cx*Math.cos(t),cy+cy*Math.sin(t)];
      });
      else if(e.type==="diamond")data=[[cx,0],[e.width,cy],[cx,e.height],[0,cy]];
      else data=[[0,0],[e.width,0],[e.width,e.height],[0,e.height]];
      data.push(data[0]);
    }
    const c=Math.cos(e.angle||0),s=Math.sin(e.angle||0);
    return data.map(([x,y])=>[e.x+cx+(x-cx)*c-(y-cy)*s,e.y+cy+(x-cx)*s+(y-cy)*c]);
  }
  // Bucket stroke segments by height once. Testing every shape against every
  // pointer sample makes releasing a long lasso on dense boards visibly stall.
  function mask(polygon){
    const [l,t,r,b]=bounds(polygon);
    const count=Math.min(64,Math.max(1,Math.ceil(polygon.length/4)));
    const band=y=>Math.max(0,Math.min(count-1,Math.floor((y-t)*count/(b-t||1))));
    const bins=Array.from({length:count},()=>[]);
    for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
      const a=polygon[j],d=polygon[i],minY=Math.min(a[1],d[1]),maxY=Math.max(a[1],d[1]);
      const edge={a,d,lo:band(minY),hi:band(maxY),minY,maxY,minX:Math.min(a[0],d[0]),maxX:Math.max(a[0],d[0])};
      for(let row=edge.lo;row<=edge.hi;row++)bins[row].push(edge);
    }
    function inside(p){
      const [x,y]=p;
      if(x<l||x>r||y<t||y>b)return false;
      let result=false;
      for(const {a,d,minY,maxY,maxX} of bins[band(y)]){
        if(y<minY||y>maxY||x>maxX)continue;
        if(on(a,d,p))return true;
        if((a[1]>y)!==(d[1]>y)&&x<(d[0]-a[0])*(y-a[1])/(d[1]-a[1])+a[0])result=!result;
      }
      return result;
    }
    function enclosed(shape){
      if(!shape.length||!shape.every(inside))return false;
      // A line can cross a concave notch with both endpoints inside. Test
      // true crossings and the intervals between exact vertex contacts too.
      for(let i=1;i<shape.length;i++){
        const p=shape[i-1],q=shape[i],dx=q[0]-p[0],dy=q[1]-p[1];
        if(!dx&&!dy)continue;
        const x=Math.min(p[0],q[0]),y=Math.min(p[1],q[1]),u=x+Math.abs(dx),v=y+Math.abs(dy);
        const first=band(y),last=band(v);
        let contacts=null;
        for(let row=first;row<=last;row++)for(const e of bins[row]){
          if(row>first&&e.lo<row||e.maxX<x||e.minX>u||e.maxY<y||e.minY>v)continue;
          if(cross(p,q,e.a)*cross(p,q,e.d)<0&&cross(e.a,e.d,p)*cross(e.a,e.d,q)<0)return false;
          if(on(p,q,e.a)){
            const ratio=Math.abs(dx)>Math.abs(dy)?(e.a[0]-p[0])/dx:(e.a[1]-p[1])/dy;
            if(ratio>0&&ratio<1)(contacts??=[]).push(ratio);
          }
        }
        if(!contacts){
          if(!inside([p[0]+dx/2,p[1]+dy/2]))return false;
        }else{
          contacts.push(1);contacts.sort((a,b)=>a-b);
          let prior=0;
          for(const at of contacts){
            const k=(prior+at)/2;
            if(!inside([p[0]+dx*k,p[1]+dy*k]))return false;
            prior=at;
          }
        }
      }
      return true;
    }
    return {inside,enclosed};
  }
  const near=([x,y],[l,t,r,b],pad)=>x>=l-pad&&x<=r+pad&&y>=t-pad&&y<=b+pad;
  function legacySelection(elements,polygon,a,shift){
    const by=new Map(),labels=new Map(),units=new Map(),result=new Set(),groups=new Set();
    const locks=a.lockedMultiSelections||{},locked=id=>Object.hasOwn(locks,id)&&!!locks[id];
    for(const e of elements)if(!e.isDeleted){
      by.set(e.id,e);
      if(e.containerId)labels.set(e.containerId,e);
    }
    const [l,t,r,b]=bounds(polygon),region=mask(polygon);
    function eligible(e){
      for(let depth=0;e;depth++){
        if(depth>32||e.locked||locked(e.id)||e.groupIds?.some(locked))return false;
        if(!e.frameId)return true;
        e=by.get(e.frameId);
      }
      return false;
    }
    const contains=e=>{
      if(!e.angle&&!e.points&&(e.x<l||e.y<t||e.x+e.width>r||e.y+e.height>b))return false;
      return region.enclosed(outline(e));
    };
    for(const e of by.values()){
      if(e.containerId||e.type==="selection")continue;
      const g=e.groupIds?.at(-1),label=labels.get(e.id);
      const selected=eligible(e)&&(!label||eligible(label))&&
        (shift&&Object.hasOwn(a.selectedElementIds||{},e.id)&&a.selectedElementIds[e.id]||
         polygon.length>=3&&contains(e)&&(!label||contains(label)));
      if(!g){if(selected)result.add(e.id);continue;}
      if(!units.has(g))units.set(g,[]);
      if(!selected)units.set(g,null);else units.get(g)?.push(e.id);
    }
    for(const [g,items] of units)if(items?.length){
      groups.add(g);for(const id of items)result.add(id);
    }
    for(const id of result)if(result.has(by.get(id)?.frameId))result.delete(id);
    const record=keys=>Object.fromEntries(Array.from(keys,id=>[id,true]));
    return {selectedElementIds:record(result),selectedGroupIds:record(groups),editingGroupId:null,selectedLinearElement:null};
  }
  function legacyHit(e,points,box,p,pad){
    // A long diagonal connector can cover half a board with its bounding
    // box. Yield to native movement on the stroke, not in that empty space.
    const margin=pad+(e.strokeWidth||0)/2;
    if(!near(p,box,margin))return false;
    if(e.type==="frame"||e.type==="magicframe")return !near(p,box,-margin);
    const line=e.type==="arrow"||e.type==="line"||e.type==="freedraw";
    if(!line||points.length===1)return true;
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],dx=points[i][0]-x,dy=points[i][1]-y;
      const k=Math.min(1,Math.max(0,((p[0]-x)*dx+(p[1]-y)*dy)/(dx*dx+dy*dy||1)));
      if((x+dx*k-p[0])**2+(y+dy*k-p[1])**2<=margin**2)return true;
    }
    return false;
  }
  function beginLegacy(api,a,e,live){
    const canvas=e.target,doc=canvas.ownerDocument,win=doc.defaultView,r=canvas.getBoundingClientRect();
    const z=a.zoom?.value,sx=a.scrollX,sy=a.scrollY;
    if(![z,sx,sy].every(Number.isFinite)||z<=0||a.editingGroupId||
       /resize|move|grab|pointer/.test(canvas.style.cursor))return null;
    const local=ev=>[ev.clientX-r.left,ev.clientY-r.top],scene=([x,y])=>[x/z-sx,y/z-sy];
    const start=local(e),p=scene(start),elements=api.getSceneElements();
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const item of elements){
      if(item.isDeleted||item.locked)continue;
      const path=outline(item),box=bounds(path);
      if(legacyHit(item,path,box,p,8/z))return null;
      if(a.selectedElementIds?.[item.id]){
        left=Math.min(left,box[0]);top=Math.min(top,box[1]);right=Math.max(right,box[2]);bottom=Math.max(bottom,box[3]);
      }
    }
    if(near(p,[left,top,right,bottom],32/z))return null;
    try{canvas.setPointerCapture(e.pointerId);}catch{return null;}
    e.preventDefault();e.stopImmediatePropagation();
    canvas.closest(".excalidraw")?.focus({preventScroll:true});
    const ns="http://www.w3.org/2000/svg",layer=doc.createElementNS(ns,"svg"),path=doc.createElementNS(ns,"path");
    layer.setAttribute("aria-hidden","true");
    layer.style.cssText="position:fixed;overflow:hidden;pointer-events:none;z-index:2;left:"+r.left+"px;top:"+r.top+"px;width:"+r.width+"px;height:"+r.height+"px;color:"+(a.theme==="dark"?"#aba7ff":"#6965db");
    path.setAttribute("fill","currentColor");path.setAttribute("fill-opacity",".08");path.setAttribute("fill-rule","evenodd");
    path.setAttribute("stroke","currentColor");path.setAttribute("stroke-width","1.5");
    path.setAttribute("stroke-linejoin","round");path.setAttribute("stroke-dasharray","6 4");
    layer.append(path);doc.body.append(layer);
    let points=[start],frame=0;
    function add(point){
      const [x,y]=points.at(-1);
      if(Math.hypot(point[0]-x,point[1]-y)<1.5)return;
      if(points.length>=2048)points=points.filter((_,i)=>i%2===0);
      points.push(point);
    }
    function move(ev){
      ev.stopImmediatePropagation();
      const samples=ev.getCoalescedEvents?.()||[];
      for(const sample of samples)add(local(sample));
      add(local(ev));
      if(!frame)frame=win.requestAnimationFrame(()=>{
        frame=0;path.setAttribute("d","M"+points.join(" L")+" Z");
      });
    }
    function clear(){
      if(frame)win.cancelAnimationFrame(frame);layer.remove();
      if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    }
    function end(ev){
      ev.stopImmediatePropagation();clear();add(local(ev));
      const now=api.getAppState(),box=canvas.getBoundingClientRect();
      if(!live()||!canvas.isConnected||busy(now)||now.activeTool?.type!=="selection"||
         now.zoom?.value!==z||now.scrollX!==sx||now.scrollY!==sy||r.left!==box.left||r.top!==box.top)return;
      const polygon=points.map(scene);
      api.updateScene({appState:legacySelection(api.getSceneElements(),polygon,now,e.shiftKey),captureUpdate:"NEVER"});
    }
    return {id:e.pointerId,move,clear,end};
  }


  if(typeof module==="object"&&module.exports){module.exports={applyMode,attach,mask,outline,legacySelection,legacyHit};return;}
  Object.defineProperty(globalThis,"RevEditorLasso",{value:Object.freeze({attach})});
})();
