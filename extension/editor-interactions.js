/* Renderer-only interaction preferences. Never serialize these options with a board.
 * Box geometry, hit testing, group/frame semantics, binding updates, snapping and
 * history remain Excalidraw's. No scene-wide pointer-move hit test. */
(() => {
  "use strict";
  const selection=a=>Object.keys(a.selectedElementIds||{}).filter(id=>a.selectedElementIds[id]);
  const record=ids=>Object.fromEntries(ids.map(id=>[id,true]));
  const pointerTool=a=>a.activeTool?.type==="selection"||a.activeTool?.type==="lasso";
  const busy=a=>a.viewModeEnabled||a.isCollaborating||a.collaborators?.size||a.isLoading||
    a.openDialog||a.editingTextElement||a.editingElement||a.croppingElementId||a.activeEmbeddable?.state==="active";
  const wire=(e,by)=>e?.type==="arrow"?e:e?.type==="text"&&by.get(e.containerId)?.type==="arrow"?by.get(e.containerId):null;
  // An arrow moves with both of its owners; otherwise its native geometry must
  // be derived from whichever owner moves. An unbound arrow cannot be carried
  // as a loose object while protection is on. Normal non-arrow lines still move.
  function movable(ids,by){
    const active=new Set(ids);
    return ids.filter(id=>{
      const w=wire(by.get(id),by);
      return !w||active.has(w.startBinding?.elementId)&&active.has(w.endBinding?.elementId);
    });
  }
  function attach(api,root,available,nativeNudge){
    let desired=null,protect=false,previousBox=null,lastBox=null,gesture=null,closed=false;
    const doc=root.ownerDocument,win=doc?.defaultView,off=[];
    const live=()=>!closed&&available()&&root.isConnected!==false&&!root.closest?.("[inert]");
    const map=()=>api.getSceneElementsMapIncludingDeleted?.()||new Map(api.getSceneElements().map(e=>[e.id,e]));
    const setState=appState=>api.updateScene({appState,captureUpdate:"NEVER"});
    const listen=(t,k,fn)=>{t?.addEventListener(k,fn,true);off.push(()=>t?.removeEventListener(k,fn,true));};
    let previousTool=null,modeQueued=false;
    function syncMode(a){
      if(!desired||!live())return false;
      previousTool=a.activeTool?.type;
      // Older primary hosts may not expose native overlap. Leave their normal
      // marquee untouched; don't enqueue a retry on every unrelated onChange.
      if(!["contain","overlap"].includes(a.boxSelectionMode))return false;
      previousBox??=a.boxSelectionMode;
      // Lasso uses the same native flag. Keep its pre-workspace behavior; the
      // setting describes a rectangular marquee only.
      const mode=a.activeTool?.type==="lasso"?previousBox:desired;
      lastBox=mode;
      if(a.boxSelectionMode!==mode)setState({boxSelectionMode:mode});
      return true;
    }
    function restore(g){
      if(!g?.filtered||!live())return;
      // No stale IDs on cancellation, board replacement or an external selection.
      const a=api.getAppState(),by=map();
      if(!g.ids.every(id=>by.get(id)&&!by.get(id).isDeleted))return;
      const now=selection(a);
      if(now.length!==g.keep.length||now.some(id=>!g.keepSet.has(id)))return;
      setState(g.snapshot);
    }
    function cancel(restoreSelection=true){
      const g=gesture;gesture=null;
      if(restoreSelection)restore(g);
    }
    if(win&&api.onPointerDown&&api.onPointerUp){
      // The host has already resolved handles, overlapping shapes, labels and
      // the common selection bounds. Do not guess what was hit from an AABB.
      off.push(api.onPointerDown((tool,down,event)=>{
        const e=event?.nativeEvent||event;
        if(!e?.isTrusted||e.isPrimary===false||e.button!==0||!protect||!live()||
           e.ctrlKey||e.metaKey||e.altKey||!down||!["selection","lasso"].includes(tool?.type)||
           !e.target?.matches?.(".excalidraw canvas.interactive")||!root.contains(e.target))return;
        cancel();
        const a=api.getAppState();
        if(busy(a)||down.drag?.blockDragging||down.hit?.cycleTarget||down.hit?.arrowLabel)return;
        const by=map(),ids=selection(a),hit=down.hit?.element,hitId=hit?.containerId||hit?.id;
        const common=!!down.hit?.hasHitCommonBoundingBoxOfSelectedElements;
        // Explicit line-edit mode is intentional geometry editing (points,
        // endpoints, bends), not translating a normally selected connector.
        if(a.selectedLinearElement?.isEditing&&ids.length===1&&ids[0]===a.selectedLinearElement.elementId)return;
        const existing=ids.includes(hitId)||common,
          candidates=existing?ids:hitId?[hitId]:[], keep=movable(candidates,by);
        if(!candidates.length||keep.length===candidates.length)return;
        // Resize/rotation of a mixed selection is not translation. Leave it to
        // the native handles. An arrow-only drag (including its handles) stays put.
        if(keep.length&&down.resize?.handleType)return;
        if(!keep.length&&!hit&&!common&&!down.resize?.handleType)return;
        const g=gesture={id:e.pointerId,keep,keepSet:new Set(keep),ids:candidates,down,filtered:false,snapshot:null};
        if(keep.length){
          // A primary down is discrete. The host commits this ephemeral subset
          // before any move, so not even the first sample can sever a binding.
          // Restore the whole selection when the native drag finishes. No arrow
          // is ever marked locked, and no element or scene history is rewritten.
          g.snapshot={selectedElementIds:record(candidates),selectedGroupIds:a.selectedGroupIds||{},
            editingGroupId:a.editingGroupId||null,selectedLinearElement:null};
          // A Shift click toggles the exact item. Leave selection intact
          // unless the Shift gesture actually starts moving.
          if(!e.shiftKey){
            g.filtered=true;
            setState({selectedElementIds:record(keep),selectedLinearElement:null});
          }
        }
      }));
      listen(win,"pointermove",e=>{
        const g=gesture;if(!g||e.pointerId!==g.id||!e.isTrusted||!live())return;
        if(!(e.buttons&1)){cancel();return;}
        if(g.keep.length&&!g.filtered){
          g.filtered=true;
          setState({selectedElementIds:record(g.keep),selectedLinearElement:null});
        }
        if(!g.keep.length){
          // Keep down/up native: single-click, Shift-click, double-click and
          // opening the real label editor still work. Only drag samples are stopped.
          e.stopImmediatePropagation();
        }
      });
      off.push(api.onPointerUp((_tool,down,event)=>{
        const g=gesture,e=event?.nativeEvent||event;
        if(!g||g.down!==down||e?.pointerId!=null&&g.id!==e.pointerId)return;
        gesture=null;
        if(g.filtered&&down.drag?.hasOccurred)restore(g);
      }));
      listen(win,"pointercancel",e=>{if(gesture?.id===e.pointerId)cancel();});
      listen(win,"lostpointercapture",e=>{if(gesture?.id===e.pointerId)cancel();});
      listen(win,"blur",e=>{if(e.target===win)cancel();});
      listen(doc,"visibilitychange",()=>{if(doc.hidden)cancel();});
    }
    // Revamped's remappable movement uses targets() below. If a key passes
    // through to the native editor, protect it too, without swallowing arrows
    // in a text field, color menu, or other inspector control.
    if(typeof nativeNudge==="function")listen(root,"keydown",e=>{
      if(!protect||!live()||!e.isTrusted||e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||
        !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)||
        !e.target?.matches?.(".excalidraw,.excalidraw canvas.interactive"))return;
      const a=api.getAppState();
      if(busy(a)||!pointerTool(a)||a.selectedLinearElement?.isEditing)return;
      const ids=selection(a),keep=movable(ids,map());
      if(keep.length===ids.length)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(keep.length){
        const grid=a.gridModeEnabled&&Number.isFinite(a.gridSize)&&a.gridSize>0?a.gridSize:0;
        const step=grid?(e.shiftKey?1:grid):(e.shiftKey?10:1);
        nativeNudge(keep,e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0,
          e.key==="ArrowUp"?-step:e.key==="ArrowDown"?step:0);
      }
    });
    return {
      configure(c){
        if(!["enclose","intersect"].includes(c.boxSelectionMode)||typeof c.protectConnections!=="boolean")return false;
        // A preference change affects the next gesture, never the tail of a
        // drag whose selection has already been narrowed.
        desired=c.boxSelectionMode==="intersect"?"overlap":"contain";protect=c.protectConnections;
        return syncMode(api.getAppState());
      },
      changed(a){
        if(!desired||modeQueued||a.activeTool?.type===previousTool)return;
        modeQueued=true;queueMicrotask(()=>{modeQueued=false;if(live())syncMode(api.getAppState());});
      },
      targets(ids){return protect?movable(ids,map()):ids;},
      leaving(){cancel(false);},loaded(){syncMode(api.getAppState());},
      close(){cancel();const a=api.getAppState();if(previousBox&&lastBox===a.boxSelectionMode&&previousBox!==lastBox)setState({boxSelectionMode:previousBox});
        closed=true;off.forEach(fn=>typeof fn==="function"&&fn());}
    };
  }
  if(typeof module==="object"&&module.exports){module.exports={attach,movable};return;}
  Object.defineProperty(globalThis,"RevEditorInteractions",{value:Object.freeze({attach})});
})();
