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
  // Called by every native change (including pans). Avoid two temporary
  // arrays and a key/value tuple for every persisted field on each event.
  function exportState(state) {
    const out={};
    for(const k of persistent)if(own(state,k))out[k]=state[k];
    return out;
  }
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
    const following=[];
    for(const e of elements){
      if(e.isDeleted||e.type!=="arrow")continue;
      const start=moving.has(e.startBinding?.elementId),end=moving.has(e.endBinding?.elementId);
      const selected=moving.has(e.id),outside=e.startBinding&&!start||e.endBinding&&!end;
      if(!start&&!end&&!selected)continue;
      const labels=children.get(e.id)||[];
      available(e.id);for(const id of labels)available(id);
      // Carry a whole selection (including self-loops) only once. A selected
      // wire with a stationary owner cannot be translated off its binding.
      if(start&&end){
        moving.add(e.id);
        for(const id of labels)if(by.get(id).containerId===e.id)moving.add(id);
        continue;
      }
      if(selected&&!outside)continue;
      if(selected){
        moving.delete(e.id);
        for(const id of labels)if(by.get(id).containerId===e.id)moving.delete(id);
      }
      const frame=selected&&moving.has(e.frameId);
      if(start||end||frame)following.push({edge:e,start,frame});
    }
    return {moving,by,following};
  }
  // Relative terminal movement for legacy hosts without the bundled native
  // binding helper. Keep any free end and hand-placed waypoints in scene space.
  function shiftTerminal(e,start,dx,dy) {
    const a=e.angle||0, ca=Math.cos(a),sa=Math.sin(a),sx=dx*ca+dy*sa,sy=dy*ca-dx*sa;
    let pts=e.points.map(([x,y],i)=>(i===(start?0:e.points.length-1))?[x+sx,y+sy]:[x,y]);
    const [ox,oy]=pts[0]; pts=pts.map(([x,y])=>[x-ox,y-oy]);
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
    for(const [x,y] of pts){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
    return {x:e.x+ox*ca-oy*sa,y:e.y+ox*sa+oy*ca,points:pts,width:maxX-minX,height:maxY-minY};
  }
  // The pinned host falls back to the old focus when a projected world
  // coordinate is exactly zero (outline[i] || focus[i]). Retry only a clear
  // gap at that axis. Never infer a new port for an inside or routed arrow.
  function axisEligible(e){
    return e?.type==="arrow"&&!e.angle&&!e.elbowed&&!e.locked&&!e.frameId&&!e.groupIds?.length&&
      !e.boundElements?.length&&!e.customData?.revampedMindMapRouteV1&&!e.fixedSegments?.length&&!e.lastCommittedPoint&&e.points?.length===2&&
      e.startBinding?.mode==="orbit"&&e.endBinding?.mode==="orbit"&&
      e.startBinding.fixedPoint&&e.endBinding.fixedPoint&&e.startBinding.elementId!==e.endBinding.elementId;
  }
  function axisCorrection(e,by,g=e){
    if(!axisEligible(e))return;
    const owners=[by.get(e.startBinding.elementId),by.get(e.endBinding.elementId)];
    if(!owners.every(o=>o&&!o.angle&&!o.locked&&!o.frameId&&!o.groupIds?.length&&
      ["rectangle","image","text"].includes(o.type)))return;
    // The pinned getBindingGap and BASE_ARROW_MIN_LENGTH. Exclude touches
    // and overlaps. A second native projection must prove the actual change.
    const gap=o=>5+o.strokeWidth/2;
    const side=(o,p,k,size)=>o[k]===gap(o)&&p[k]+p[size]+gap(p)<-10||
      o[k]+o[size]===-gap(o)&&p[k]-gap(p)>10;
    if(!owners.some((o,i)=>side(o,owners[1-i],"x","width")||side(o,owners[1-i],"y","height")))return;
    // Keep *both* expanded boxes strictly positive; a fixed translation
    // could simply land the opposite endpoint on the other zero axis.
    const shift=k=>Math.max(0,...owners.map(o=>1+gap(o)-o[k]));
    const dx=shift("x"),dy=shift("y"),local=o=>({...o,x:o.x+dx,y:o.y+dy});
    let probe;
    try{probe=globalThis.RevFitMetrics.canonicalRoute(local({...e,...g}),new Map(owners.map(o=>[o.id,local(o)])));}
    catch{return;}
    const pts=[[g.x,g.y],[g.x+g.points[1][0],g.y+g.points[1][1]]];
    let changed=false;
    for(let i=0;i<2;i++)for(let j=0;j<2;j++){
      const k=j?"y":"x",size=j?"height":"width",o=owners[i];
      const target=probe[k]+probe.points[i][j]-(j?dy:dx);
      if(Math.abs(target-pts[i][j])<1e-7)continue;
      if(!finite(target)||Math.abs(target)>1e-7||pts[i][j]<o[k]||pts[i][j]>o[k]+o[size]||!side(o,owners[1-i],k,size))return;
      pts[i][j]=0;changed=true;
    }
    if(!changed)return;
    const [[x,y],[u,v]]=pts;
    return {x,y,width:Math.abs(u-x),height:Math.abs(v-y),points:[[0,0],[u-x,v-y]]};
  }
  function translated(elements, ids, dx, dy, nativeLocks={}, touched=null, remember=null) {
    const {moving,by,following}=movePlan(elements,ids,nativeLocks);
    if(!moving.size&&!following.length)return elements;
    // Complete the new owner geometry before projecting any wire. Selection
    // and z-order must not affect which side of a shape its arrow meets.
    for(const id of moving){
      const e=by.get(id);
      by.set(id,bump(e,{x:e.x+dx,y:e.y+dy}));
    }
    const project=globalThis.RevFitMetrics?.moveBoundArrow;
    const point=p=>Array.isArray(p)&&p.length===2&&p.every(finite);
    const invalid=()=>fail("Excalidraw could not reposition a bound arrow safely. Check its bindings and try again.");
    for(const {edge:e,start,frame} of following){
      if(!Array.isArray(e.points)||e.points.length<2||!e.points.every(point))invalid();
      if(!project){
        // Old hosts can only translate legacy references. Do not silently
        // fall back to offsetting a modern anchor on a stale installation.
        if(e.elbowed||frame||[e.startBinding,e.endBinding].some(b=>b?.mode!=null||b?.fixedPoint!=null))invalid();
        by.set(e.id,bump(e,shiftTerminal(e,start,dx,dy)));continue;
      }
      if(e.lastCommittedPoint||!e.elbowed&&e.fixedSegments?.length||
         [e.startBinding,e.endBinding].some(b=>b&&(
           b.mode!=null&&!["orbit","inside","skip"].includes(b.mode)||
           b.fixedPoint!=null&&!point(b.fixedPoint)||b.mode==="inside"&&!b.fixedPoint)))invalid();
      // Only a reciprocal caption may receive the native text-wrap update.
      const ref=e.boundElements?.length===1&&e.boundElements[0];
      const label=ref?.type==="text"&&by.get(ref.id);
      const caption=label?.type==="text"&&label.containerId===e.id&&
        typeof label.originalText==="string"&&label.originalText.length&&label.originalText.length<=32768&&
        typeof label.text==="string"&&label.text.replace(/\s/g,"")===label.originalText.replace(/\s/g,"")?label:null;
      // A tap through coincident anchors can yield a zero-length wire. Native
      // code treats that as a brand new unfinished arrow. Give an *existing*
      // wire a nonzero direction on the next nudge so it can leave the overlap.
      const tip=e.points.at(-1);
      const input=!frame&&Math.abs(tip[0])<1e-4&&Math.abs(tip[1])<1e-4?{...e,...shiftTerminal(e,start,dx,dy)}:e;
      let result;
      try{result=project(input,by,caption,frame?{x:dx,y:dy}:null);}catch{invalid();}
      const {geometry:g,text}=result||{};
      if(!g||![g.x,g.y,g.width,g.height].every(finite)||g.width<0||g.height<0||!Array.isArray(g.points)||g.points.length<2||
         !g.points.every(point)||!e.elbowed&&g.points.length!==e.points.length)invalid();
      by.set(e.id,bump(e,axisCorrection(e,by,g)||g));
      if(caption&&text){
        if(typeof text.text!=="string"||![text.x,text.y,text.width,text.height].every(finite))invalid();
        if(Object.keys(text).some(k=>caption[k]!==text[k]))by.set(caption.id,bump(caption,text));
      }
    }
    // A failed projection must not pollute the last accepted gesture preview.
    return elements.map(e=>{
      const next=e.isDeleted?e:by.get(e.id);
      if(next!==e){touched?.set(e.id,next);remember?.(e,next);}
      return next;
    });
  }
  const connectionTypes=new Set(['rectangle','ellipse','diamond','image','text','frame','magicframe','embeddable']);
  const branchTypes=new Set(['rectangle','ellipse','diamond','text']);
  // Match Excalidraw's fillable elements. Arrows, labels, images and frames
  // have a backgroundColor field too, but no visible fill to cycle.
  const fillTypes=new Set(["rectangle","diamond","ellipse","stickynote","line","freedraw","iframe","embeddable"]);
  const mainFills=["transparent","#ffc9c9","#ffec99","#b2f2bb","#a5d8ff"];
  const [clear,red,yellow,green,blue]=mainFills;
  const allFills=[clear,"#fcc2d7",red,"#d0bfff",blue,"#96f2d7",green,"#d8f5a2",yellow,"#ffd8a8"];
  function nextFill(e,extended){
    const raw=typeof e.backgroundColor==="string"?e.backgroundColor.trim().toLowerCase():"";
    const color=isDefaultColor(raw)||/^#(?:[\da-f]{3}0|[\da-f]{6}00)$/.test(raw)?clear:raw.replace(/^(#[\da-f]{6})ff$/,"$1");
    // The short cycle has its own order. On an intermediate swatch both
    // shortcuts advance to the adjacent main colour (purple → blue, etc.).
    // An unknown custom fill rejoins at the old transparent/white slot.
    const cycle=extended||!mainFills.includes(color)?allFills:mainFills;
    const next=cycle[(cycle.indexOf(color)+1)%cycle.length];
    return e.type==="stickynote"&&next===clear?"#ffffff":next; // sticky notes require an opaque fill
  }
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
  // An auto-created parent edge is not just any incoming arrow. Require both
  // creation receipts, their original endpoint identities, and both live
  // backlinks. Duplicated/imported unrelated graphs and rebound wires do not
  // accidentally acquire an obligation to delete something else.
  function parentEdge(child,by){
    const receipt=child?.customData?.revampedParentEdgeV1;
    if(!receipt||receipt.child!==child.id||!validId(receipt.edge)||!validId(receipt.parent))return null;
    const edge=by.get(receipt.edge),parent=by.get(receipt.parent),r=edge?.customData?.revampedCreatedEdgeV1;
    return edge?.type==='arrow'&&!edge.isDeleted&&r?.child===child.id&&r.edge===edge.id&&r.parent===parent?.id&&
      parent&&!parent.isDeleted&&edge.startBinding?.elementId===parent.id&&edge.endBinding?.elementId===child.id&&
      child.boundElements?.some(b=>b.type==='arrow'&&b.id===edge.id)&&parent.boundElements?.some(b=>b.type==='arrow'&&b.id===edge.id)?edge:null;
  }
  const nodeCycle=['rectangle','text','ellipse','diamond'];
  const textFields=['fontSize','fontFamily','lineHeight','textAlign','verticalAlign','autoResize','baseline','text','originalText','containerId','labelPosition'];
  const appearanceFields=['strokeColor','backgroundColor','fillStyle','strokeWidth','strokeStyle','roughness','opacity','roundness'];
  const snapshot=(el,fields)=>Object.fromEntries(fields.filter(k=>own(el,k)).map(k=>[k,el[k]]));
  const sizeOf=(value,fallback)=>finite(value)&&value>=4&&value<=256?value:fallback;
  const nativeLineHeight=family=>family===3?1.2:[2,7,9].includes(family)?1.15:1.25;
  function emptyLabel(box,fontSize,fontFamily,id){
    return {id,type:'text',x:box.x+box.width/2,y:box.y+box.height/2-fontSize*nativeLineHeight(fontFamily)/2,
      width:1,height:fontSize*nativeLineHeight(fontFamily),angle:box.angle||0,strokeColor:box.strokeColor,backgroundColor:'transparent',
      fillStyle:'solid',strokeWidth:1,strokeStyle:'solid',roughness:0,opacity:box.opacity??100,roundness:null,groupIds:box.groupIds||[],frameId:box.frameId??null,
      seed:crypto.getRandomValues(new Uint32Array(1))[0]>>>1,version:1,versionNonce:crypto.getRandomValues(new Uint32Array(1))[0]>>>1,updated:Date.now(),locked:false,
      index:null,isDeleted:false,boundElements:null,link:null,text:'',originalText:'',fontSize,fontFamily,lineHeight:nativeLineHeight(fontFamily),
      textAlign:'center',verticalAlign:'middle',autoResize:true,containerId:box.id};
  }
  function cycleNode(old,index,node,c){
    const {by,protectedNode}=index,type=nodeCycle[(nodeCycle.indexOf(node.type)+1)%nodeCycle.length];
    if(!nodeCycle.includes(node.type)||node.containerId||protectedNode(node))fail('Select one unlocked shape or standalone text to cycle.');
    const children=new Map(),connected=[];
    for(const e of old)if(!e.isDeleted){
      if(e.containerId){if(!children.has(e.containerId))children.set(e.containerId,[]);children.get(e.containerId).push(e);}
      if(e.type==='arrow'&&(e.startBinding?.elementId===node.id||e.endBinding?.elementId===node.id))connected.push(e);
    }
    const refs=node.boundElements||[],bound=refs.filter(b=>b.type==='text'),labels=children.get(node.id)||[],label=labels[0];
    if(bound.length!==labels.length||labels.length>1||label&&(bound[0].id!==label.id||label.type!=='text'||protectedNode(label))||node.type==='text'&&label)
      fail('The node label is locked or not fully bound. Nothing was changed.');
    const edgeRefs=new Set(refs.filter(b=>b.type==='arrow').map(b=>b.id));
    if(edgeRefs.size!==connected.length||connected.some(e=>protectedNode(e)||!edgeRefs.has(e.id)))
      fail('A connection is locked or not fully bound. Nothing was changed.');
    const used=new Set(by.keys()),fresh=()=>{let id;do{id=crypto.randomUUID();}while(used.has(id));used.add(id);return id;};
    const custom={...node.customData},memo=custom.revampedShapeCycleV1||{},ownMemo=memo.owner===node.id;
    const n={...node,customData:custom,type,boundElements:refs.filter(b=>b.type!=='text')};
    const cx=node.x+node.width/2,cy=node.y+node.height/2,patches=new Map;
    const font=node.customData?.revampedNodeStyleV1||{};
    const fontSize=sizeOf(font.fontSize,sizeOf(c.fontSize,20)),fontFamily=Number.isInteger(font.fontFamily)?font.fontFamily:c.fontFamily||5;
    const rewrap=(t,w)=>{
      const actual=globalThis.RevFitMetrics?.wrap;
      if(!actual)fail('Native text measurements are unavailable. Nothing was changed.');
      const result=actual(t,Math.max(1,w));
      if(!result||typeof result.text!=='string'||![result.width,result.height].every(finite))fail('The label could not be measured. Nothing was changed.');
      return result;
    };
    const factor=k=>k==='diamond'?.5:k==='ellipse'?Math.SQRT1_2:1;
    const prev=custom.revampedCycleGeometryV1,boxes={};
    // A diamond has much less inscribed label space than a rectangle. Keep
    // each visited shape's original geometry so auto-fitting that diamond
    // never permanently inflates another type. A manual container resize
    // starts a fresh size cycle; movement always uses the live center.
    if(prev?.owner===node.id&&(node.type==='text'||prev.type===node.type&&prev.width===node.width&&prev.height===node.height))
      for(const t of ['rectangle','ellipse','diamond']){
        const b=prev.boxes?.[t];
        if(b&&[b.width,b.height,b.required,b.fontSize].every(finite)&&b.width>0&&b.height>0)boxes[t]=b;
      }
    if(node.type!=='text'){
      const fac=factor(node.type),req=label?rewrap({...label,originalText:label.originalText??label.text},Math.floor(node.width*fac)-10).height:0;
      boxes[node.type]={width:node.width,height:node.height,required:req,fontSize:label?.fontSize||0,roundness:node.roundness??null};
    }
    const previousBox=boxes[type],restoreSize=box=>{
      if(previousBox){box.width=previousBox.width;box.height=previousBox.height;box.roundness=previousBox.roundness;box.x=cx-box.width/2;box.y=cy-box.height/2;}
    };
    const addLabel=(t,box)=>{
      const fac=factor(box.type);
      if(!previousBox||t.fontSize>previousBox.fontSize)box.width=Math.max(box.width,(t.fontSize*1.5+10)/fac);
      // Text layout uses the exact native wrapper. Keep literal line breaks
      // separate from visual wrapping; grow only enough to contain the label.
      const m=rewrap(t,Math.floor(box.width*fac)-10);
      if(!previousBox||m.height>previousBox.required+1e-6)box.height=Math.max(box.height,(m.height+10)/fac);
      box.x=cx-box.width/2;box.y=cy-box.height/2;
      const roomW=box.width*fac-10,roomH=box.height*fac-10;
      const dx=t.textAlign==='left'?(-roomW+m.width)/2:t.textAlign==='right'?(roomW-m.width)/2:0;
      const dy=t.verticalAlign==='top'?(-roomH+m.height)/2:t.verticalAlign==='bottom'?(roomH-m.height)/2:0;
      Object.assign(t,m,{x:cx-m.width/2+dx,y:cy-m.height/2+dy,angle:box.angle||0,containerId:box.id,groupIds:box.groupIds||[],frameId:box.frameId??null});
      box.boundElements.push({type:'text',id:t.id});patches.set(t.id,t);
    };
    if(type==='text'){
      const blank=!label?.originalText&&!label?.text,t=label||emptyLabel(node,fontSize,fontFamily,fresh());
      const content=blank?'Text':t.originalText??t.text,measure={...t,originalText:content};
      if(typeof content!=='string'||content.length>32768)fail('This label is too long to convert safely.');
      // Keep the owner's ID: links, groups, frame membership and both ends of
      // every edge keep referring to the same graph node, now actual native text.
      const plain=rewrap(measure,Math.max(4,node.width));
      Object.assign(n,snapshot(t,textFields),plain,{
        originalText:content,containerId:null,strokeColor:t.strokeColor||node.strokeColor,
        opacity:t.opacity??node.opacity,backgroundColor:'transparent',roundness:null,autoResize:plain.text===content,verticalAlign:'top'});
      n.x=cx-n.width/2;n.y=cy-n.height/2;
      custom.revampedShapeCycleV1={owner:n.id,box:snapshot(node,appearanceFields),width:node.width,height:node.height,empty:blank,
        ...(label?{labelId:t.id,label:snapshot(t,[...appearanceFields,'textAlign','verticalAlign','autoResize','link','customData'])}:{})};
      if(label)patches.set(label.id,{...label,isDeleted:true});
    }else if(node.type==='text'){
      const source=node.originalText??node.text;
      if(typeof source!=='string'||source.length>32768)fail('This text cannot be converted safely.');
      // Build a clean native shape (do not leave text-only fields on a box).
      for(const k of textFields)delete n[k];
      const box=ownMemo&&dict(memo.box)?snapshot(memo.box,appearanceFields):{};
      Object.assign(n,box,{roundness:type==='rectangle'?box.roundness??null:null});
      n.width=ownMemo&&finite(memo.width)&&memo.width>0?memo.width:Math.max(40,node.width+22);
      n.height=ownMemo&&finite(memo.height)&&memo.height>0?memo.height:Math.max(36,node.height+16);
      n.x=cx-n.width/2;n.y=cy-n.height/2;restoreSize(n);
      if(!(ownMemo&&memo.empty&&source==='Text')&&source){
        const oldLabel=ownMemo&&validId(memo.labelId)&&by.get(memo.labelId),reuse=ownMemo&&validId(memo.labelId)&&(!oldLabel||oldLabel.isDeleted&&oldLabel.containerId===node.id);
        const lid=reuse?memo.labelId:fresh();
        const t={...emptyLabel(n,node.fontSize,node.fontFamily,lid),...(oldLabel&&reuse?oldLabel:{}),
          ...(ownMemo&&dict(memo.label)?snapshot(memo.label,[...appearanceFields,'textAlign','verticalAlign','autoResize','link','customData']):{}),
          id:lid,text:node.text,originalText:source,fontSize:node.fontSize,fontFamily:node.fontFamily,lineHeight:node.lineHeight,
          textAlign:node.textAlign||'center',strokeColor:node.strokeColor,opacity:node.opacity,isDeleted:false,boundElements:null};
        addLabel(t,n);
      }
      delete custom.revampedShapeCycleV1;
    }else{
      n.roundness=null;restoreSize(n);
      if(label)addLabel({...label},n);
    }
    custom.revampedCycleGeometryV1={owner:n.id,type:n.type,width:n.width,height:n.height,boxes};
    patches.set(n.id,n);const staged=new Map(by);staged.set(n.id,n);
    for(const e of connected){
      const captions=children.get(e.id)||[],ids=e.boundElements?.filter(b=>b.type==='text')||[];
      if(ids.length!==captions.length||captions.length>1||captions.length&&(ids[0].id!==captions[0].id||protectedNode(captions[0])))fail('A connector label is locked or incomplete. Nothing was changed.');
      const result=globalThis.RevFitMetrics?.moveBoundArrow?.(e,staged,captions[0],null),g=result?.geometry;
      if(!g||![g.x,g.y,g.width,g.height].every(finite)||!Array.isArray(g.points)||g.points.length<2||g.points.some(p=>!Array.isArray(p)||!p.every(finite)))fail('The connected arrow could not be repositioned. Nothing was changed.');
      patches.set(e.id,{...e,...g});if(captions[0]&&result.text)patches.set(captions[0].id,{...captions[0],...result.text});
    }
    const elements=old.map(e=>{
      if(!patches.has(e.id))return e;const next=patches.get(e.id);patches.delete(e.id);
      // bump() deliberately merges for normal geometry patches. A conversion
      // must instead remove stale text-only keys from the native shape.
      const {version,versionNonce,updated}=bump(e,{});return {...next,version,versionNonce,updated};
    });
    const placed=[...patches.values()];
    if(placed.length)elements.splice(elements.findIndex(e=>e.id===n.id)+1,0,...placed); // new bound label directly after its owner
    return {elements,node:n};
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
  const branchDraftLimit=32,branchQueueLimit=8,branchDraftSides={up:[0,-1],right:[1,0],down:[0,1],left:[-1,0]};
  function branchPair(parent,shape,arrow){
    const link={id:arrow.id,type:'arrow'},receipt={edge:arrow.id,child:shape.id,parent:parent.id};
    return {link,child:{...shape,customData:{...shape.customData,revampedParentEdgeV1:receipt},boundElements:[link]},
      edge:{...arrow,customData:{...arrow.customData,revampedCreatedEdgeV1:receipt}}};
  }
  function draftBox(e,by){
    let native;
    try{native=globalThis.RevFitMetrics?.nativeBounds?.(e,by);}catch{/* fall back to the stored element geometry */}
    if(Array.isArray(native)&&native.length>=4&&native.slice(0,4).every(finite))
      return [Math.min(native[0],native[2]),Math.min(native[1],native[3]),Math.max(native[0],native[2]),Math.max(native[1],native[3])];
    if(![e.x,e.y,e.width,e.height,e.angle??0].every(finite))return null;
    const w=Math.abs(e.width),h=Math.abs(e.height),c=Math.abs(Math.cos(e.angle||0)),s=Math.abs(Math.sin(e.angle||0));
    const W=w*c+h*s,H=w*s+h*c,x=e.x+w/2,y=e.y+h/2;
    return [x-W/2,y-H/2,x+W/2,y+H/2];
  }
  const draftOverlap=(a,b,pad)=>a[0]<b[2]+pad&&a[2]>b[0]-pad&&a[1]<b[3]+pad&&a[3]>b[1]-pad;
  function draftSegment(a,b,box,pad){
    // Clip the segment against the padded body on both axes. This lets a
    // diagonal wire cross the bounding rectangle without blocking empty
    // corners of that rectangle.
    let lower=0,upper=1;
    for(let i=0;i<2;i++){
      const d=b[i]-a[i],min=box[i]-pad,max=box[i+2]+pad;
      if(!d){if(a[i]<min||a[i]>max)return false;continue;}
      const one=(min-a[i])/d,two=(max-a[i])/d;
      lower=Math.max(lower,Math.min(one,two));upper=Math.min(upper,Math.max(one,two));
      if(lower>upper)return false;
    }
    return true;
  }
  function draftWireSegments(e){
    if(!Array.isArray(e.points)||e.points.length<2)return [];
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const p of e.points){
      if(!Array.isArray(p)||!p.slice(0,2).every(finite)||p.length<2)return [];
      left=Math.min(left,p[0]);top=Math.min(top,p[1]);right=Math.max(right,p[0]);bottom=Math.max(bottom,p[1]);
    }
    const cx=e.x+(left+right)/2,cy=e.y+(top+bottom)/2,c=Math.cos(e.angle||0),s=Math.sin(e.angle||0);
    const position=p=>{
      const x=e.x+p[0]-cx,y=e.y+p[1]-cy;return [cx+x*c-y*s,cy+x*s+y*c];
    };
    const pp=e.points.map(position),out=[];
    for(let i=1;i<pp.length;i++)if([...pp[i-1],...pp[i]].every(finite))
      out.push({a:pp[i-1],b:pp[i],pad:4+Math.max(0,Number(e.strokeWidth)||0)/2});
    return out;
  }
  function draftObstacles(elements,by){
    const solid=[],wires=[],placed=[],placedWires=[];
    for(const e of elements){
      if(e.isDeleted||e.type==='selection')continue;
      if(e.type==='arrow'){for(const p of draftWireSegments(e))wires.push(p);continue;}
      const box=draftBox(e,by);if(box)solid.push({id:e.id,owner:e.containerId,frame:e.type==='frame'||e.type==='magicframe',box});
    }
    return {solid,wires,placed,placedWires,solids:[solid,placed],segments:[wires,placedWires],bands:new Map()};
  }
  // Every candidate body is in the directional strip swept by offsets
  // -48…48. Every candidate wire lies in the union AABB of that strip and
  // a circle containing the original (possibly rotated) connector body.
  // Omit only obstacles that cannot meet an exact clearance predicate.
  // Cache up to four common directions plus four concurrent style/size
  // variants; staged siblings remain live arrays, never a captured copy.
  function draftBand(space,dir,x,y,w,h,stride,anchor,wirePad){
    if(!finite(wirePad)||wirePad<0||space.solid.length+space.wires.length<256)return space;
    const key=[dir,x,y,w,h,wirePad].join("/");
    const found=space.bands.get(key);if(found)return found;
    const d=branchDraftSides[dir],step=48*stride,ex=d[1]?step:0,ey=d[0]?step:0;
    const band=[x-ex,y-ey,x+w+ex,y+h+ey];
    const ax=anchor.x+anchor.width/2,ay=anchor.y+anchor.height/2,r=Math.hypot(anchor.width,anchor.height)/2;
    const routes=[Math.min(ax-r,band[0]),Math.min(ay-r,band[1]),Math.max(ax+r,band[2]),Math.max(ay+r,band[3])];
    if(!band.every(finite)||!routes.every(finite))return space;
    const touches=(a,b,p)=>a[0]<=b[2]+p&&a[2]>=b[0]-p&&a[1]<=b[3]+p&&a[3]>=b[1]-p;
    // If a corridor is itself large, keep the original reference rather
    // than retain a near-complete duplicate per band. The exact check and
    // its original per-attempt work budget still apply.
    const narrow=(items,within)=>{
      const bounded=[];
      for(const item of items)if(within(item)){
        if(bounded.length>=4096)return items;
        bounded.push(item);
      }
      return bounded;
    };
    const solids=narrow(space.solid,item=>touches(item.box,band,12+1e-6)||
      (!item.frame&&item.id!==anchor.id&&item.owner!==anchor.id&&touches(item.box,routes,wirePad+1e-6)));
    const segments=narrow(space.wires,({a,b,pad})=>{
      const p=Math.max(8,pad)+1e-6;
      return Math.min(a[0],b[0])<=band[2]+p&&Math.max(a[0],b[0])>=band[0]-p&&
        Math.min(a[1],b[1])<=band[3]+p&&Math.max(a[1],b[1])>=band[1]-p;
    });
    const result={solids:[solids,space.placed],segments:[segments,space.placedWires]};
    if(space.bands.size>=8)space.bands.delete(space.bands.keys().next().value);
    space.bands.set(key,result);return result;
  }
  function draftConnection(from,to,arrow,by){
    const geo=globalThis.RevEditorConnections;
    if(!geo)return null;
    const arc=from.type==='ellipse'&&from.arc!=null,arcPair=globalThis.RevFitMetrics?.branchArcPair;
    if(arc&&!arcPair)return null;
    // Use the full ellipse box only to encode its unrotated fixed point,
    // never to choose a point on a wedge's missing contour.
    const A=geo.body(arc?{...from,arc:null}:from)||(['frame','magicframe'].includes(from.type)?geo.body({...from,type:'rectangle'}):null),B=geo.body(to);
    if(!A||!B)return null;
    const pair=arc?arcPair(from,to,by):undefined;
    if(pair===null)return null;
    const [p,q]=pair??geo.closestPair(A,B);
    const dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy);
    if(!finite(length)||length<=2||(to.x+to.width/2-A.x)*dx+(to.y+to.height/2-A.y)*dy<=0)return null;
    const gap=Math.min(4,length/3),u=dx/length,v=dy/length,x=p[0]+gap*u,y=p[1]+gap*v;
    const points=[[0,0],[(length-2*gap)*u,(length-2*gap)*v]];
    const port=(k,point,id)=>{
      const x=point[0]-k.x,y=point[1]-k.y,unit=n=>Math.max(0,Math.min(1,n));
      return {elementId:id,mode:'orbit',fixedPoint:[unit(.5+(x*k.c+y*k.s)/(2*k.a)),unit(.5+(-x*k.s+y*k.c)/(2*k.b))],focus:0,gap};
    };
    return {...arrow,x,y,width:Math.abs(points[1][0]),height:Math.abs(points[1][1]),points,elbowed:false,
      startBinding:port(A,p,from.id),endBinding:port(B,q,to.id),startArrowhead:null,endArrowhead:'arrow'};
  }
  function draftClearance(shape,wire,anchor,space,budget){
    const box=[shape.x,shape.y,shape.x+shape.width,shape.y+shape.height],a=[wire.x,wire.y],b=[wire.x+wire.points[1][0],wire.y+wire.points[1][1]];
    for(const group of space.solids)for(const item of group){
      if(--budget.left<0)return false;
      if(draftOverlap(box,item.box,12))return false;
      if(!item.frame&&item.id!==anchor.id&&item.owner!==anchor.id&&draftSegment(a,b,item.box,4+(wire.strokeWidth||1)/2))return false;
    }
    for(const group of space.segments)for(const segment of group){
      if(--budget.left<0)return false;
      if(draftSegment(segment.a,segment.b,box,Math.max(8,segment.pad)))return false;
    }
    return true;
  }
  function draftOccupy(shape,arrow,space){
    space.placed.push({id:shape.id,box:[shape.x,shape.y,shape.x+shape.width,shape.y+shape.height]});
    for(const p of draftWireSegments(arrow))space.placedWires.push(p);
  }
  function draftPlacement(anchor,shape,arrow,dir,space,bounds,by){
    const d=branchDraftSides[dir],w=shape.width,h=shape.height,[left,top,right,bottom]=bounds;
    const x=d[0]>0?right+70:d[0]<0?left-w-70:(left+right-w)/2;
    const y=d[1]>0?bottom+70:d[1]<0?top-h-70:(top+bottom-h)/2;
    const stride=(d[0]?h:w)+36,budget={left:300000};
    const local=draftBand(space,dir,x,y,w,h,stride,anchor,4+(arrow.strokeWidth||1)/2);
    // Fan around the original centerline, never advancing the source or
    // moving existing neighbors. All siblings remain on their requested side.
    for(let n=0;n<97&&budget.left>0;n++){
      const offset=n===0?0:Math.ceil(n/2)*(n%2?1:-1)*stride;
      const node={...shape,x:x+(d[1]?offset:0),y:y+(d[0]?offset:0)};
      if(Math.abs(node.x)>1e9||Math.abs(node.y)>1e9)continue;
      const edge=draftConnection(anchor,node,arrow,by);
      if(edge&&draftClearance(node,edge,anchor,local,budget))return {shape:node,arrow:edge};
    }
    return null;
  }
  // Record real canvas picks, in their own pane. Native selection describes
  // the current set, never the click order. A plain click proves the first
  // node; Shift-clicks add/remove a single node in the proven order.
  function orderedPicks(api,root,available,onInput) {
    const win=root.ownerDocument?.defaultView,max=1024,off=[];
    let order=[],serial=0,gesture=null,timer=0;
    const index=()=>api.getSceneElementsMapIncludingDeleted?.()||new Map(api.getSceneElements().map(e=>[e.id,e]));
    function ownerId(id,by){
      if(!validId(id))return null;
      let el=by.get(id);
      if(el?.isDeleted)return null;
      if(el?.type==='text'&&el.containerId)el=by.get(el.containerId);
      return el&&!el.isDeleted&&!el.containerId&&connectionTypes.has(el.type)?el.id:null;
    }
    function selected(a){
      const raw=Object.keys(a.selectedElementIds||{}).filter(id=>a.selectedElementIds[id]);
      if(!raw.length)return [];
      if(raw.length>max)return null;
      const by=index(),ids=new Set();
      for(const id of raw){const owner=ownerId(id,by);if(owner===null)return null;ids.add(owner);}
      return [...ids];
    }
    function matches(list,ids){
      if(!ids||list.length!==ids.length)return false;
      const set=new Set(ids);return list.every(id=>set.has(id));
    }
    function end(){clearTimeout(timer);timer=0;gesture=null;serial++;}
    function reset(){end();order=[];}
    const allowed=a=>available()&&!a.viewModeEnabled&&(a.activeTool?.type==='selection'||a.activeTool?.type==='lasso')&&!a.openDialog&&!a.editingTextElement&&!a.editingElement&&
      !a.editingLinearElement?.isEditing&&!a.selectedLinearElement?.isEditing&&a.activeEmbeddable?.state!=='active'&&!a.isResizing&&!a.isRotating&&!root.closest?.('[inert]');
    function settle(force=false,a=api.getAppState()){
      if(!gesture?.ended)return;
      const g=gesture;
      if(!allowed(a)||g.invalid){reset();return;}
      const next=selected(a);
      // Runtime state may still be the pointer-down state when the capture
      // listener, view read or modifier key arrives. Retain the receipt until
      // the committed selection appears; a new gesture or short timeout ends
      // the window. Never treat an unchanged old multi-selection as a pick.
      if(!force&&(!next||matches(g.before||[],next))&&
        !(next?.length===1&&!g.shift&&g.hitKnown&&next[0]===g.hit))return;
      if(!next){reset();return;}
      if(!g.shift){
        order=next.length===1&&(!g.hitKnown||g.hit===next[0])?next:[];
      }else if(g.known){
        const before=new Set(g.before),after=new Set(next),add=next.filter(id=>!before.has(id)),drop=g.before.filter(id=>!after.has(id));
        if(add.length===1&&!drop.length&&(!g.hitKnown||g.hit===add[0]))order.push(add[0]);
        else if(drop.length===1&&!add.length&&(!g.hitKnown||g.hit===drop[0]))order=order.filter(id=>id!==drop[0]);
        else if(add.length||drop.length)order=[];
      }else order=[];
      end();
    }
    function listen(type,fn){if(!win)return;win.addEventListener(type,fn,true);off.push(()=>win.removeEventListener(type,fn,true));}
    const canvas=e=>e.target?.tagName==='CANVAS'&&root.contains?.(e.target)&&!!e.target.closest?.('.excalidraw');
    listen('pointerdown',e=>{
      if(!e.isTrusted)return;onInput(e);settle(true);
      if(gesture){reset();return;}
      if(!canvas(e))return;
      const a=api.getAppState();
      if(!allowed(a)||e.button!==0||!e.isPrimary||e.altKey||e.ctrlKey||e.metaKey||!['mouse','pen'].includes(e.pointerType)){reset();return;}
      const before=selected(a),known=matches(order,before);if(!known)reset();
      gesture={id:e.pointerId,x:e.clientX,y:e.clientY,shift:e.shiftKey,before,known,ended:false};
    });
    const moved=(e,g)=>Math.hypot(e.clientX-g.x,e.clientY-g.y)>3;
    listen('pointermove',e=>{if(e.isTrusted&&gesture&&!gesture.ended&&e.pointerId===gesture.id&&moved(e,gesture))reset();});
    listen('pointerup',e=>{if(!e.isTrusted||!gesture||e.pointerId!==gesture.id)return;
      if(!canvas(e)||moved(e,gesture)){reset();return;}
      gesture.ended=true;timer=setTimeout(()=>settle(true),80);
    });
    listen('pointercancel',e=>{if(e.isTrusted&&gesture?.id===e.pointerId)reset();});
    listen('blur',e=>{if(e.isTrusted&&e.target===win){onInput();reset();}});
    listen('keydown',e=>{if(!e.isTrusted)return;onInput(e);
      if(e.key==='Escape'||e.key==='Delete'||e.key==='Backspace'||(e.metaKey||e.ctrlKey)&&['KeyZ','KeyY','KeyA'].includes(e.code))reset();
      else settle();
    });
    // Newer native editors identify the actual hit inside the renderer,
    // including a box caption, and distinguish even short box/lasso/resize
    // gestures. Use that witness when available; older hosts still require
    // the trusted pointer pair plus the actual native single-pick delta.
    for(const [name,type] of [['onPointerDown','pointerdown'],['onPointerUp','pointerup']])try{
      const un=api[name]?.((_tool,pick,event)=>{
        const e=event?.nativeEvent||event,g=gesture;
        if(!g||!e?.isTrusted||e.pointerId!==g.id||e.type!==type)return;
        if(pick?.drag?.hasOccurred||pick?.boxSelection?.hasOccurred||pick?.resize?.isResizing||pick?.hit?.arrowLabel)g.invalid=true;
        if(type==='pointerdown'&&pick?.hit&&own(pick.hit,'element')){
          g.hitKnown=true;g.hit=ownerId(pick.hit.element?.id,index());
        }
      });
      if(typeof un==='function')off.push(un);
    }catch{/* This host does not expose pointer witnesses. */}
    return {reset,changed(a){settle(false,a);if(!gesture&&order.length&&(!allowed(a)||!matches(order,selected(a))))reset();},
      read(){settle();const a=api.getAppState();return !gesture&&order.length>=2&&allowed(a)&&matches(order,selected(a))?{serial,ids:[...order]}:null;},
      close(){reset();off.forEach(f=>f());}};
  }
  function adapter(api,root,emit,canEdit=()=>true,features={}) {
    if(!api||!["getSceneElements","getAppState","getFiles","addFiles","updateScene","onChange"].every(k=>typeof api[k]==="function"))fail("This editor version is not supported.");
    // Native onChange supplies the including-deleted array. Comparing that
    // to the separate visible-only array falsely dirties an untouched file on
    // the first post-load pan/zoom (and writes native defaults to disk).
    const observedElements=()=>api.getSceneElementsIncludingDeleted?.()||api.getSceneElements();
    let closed=false,suppress=0,changeRaf=0,viewRaf=0,motion=null,lastEls=observedElements(),lastFiles=api.getFiles(),lastState="",lastView="",extraState={},sequence=0,sceneGeneration=0,fitRevision=0;
    let paper=null;
    let cameraToken=null; // Opaque scene generation; never a workspace name or file path.
    let imageBindings=new Map, nativeImageIds=new Map, hasAliases=false;
    const recentAliases=new Map;
    const editable=()=>{if(closed||!canEdit()||api.getAppState().viewModeEnabled)fail("This board is read-only or no longer available.");};
    const active=()=>{if(closed||!canEdit())fail("Editor unavailable on this page.");};
    const picks=orderedPicks(api,root,()=>!closed&&!suppress&&canEdit(),e=>{
      // Camera motion stops for any physical key. A queued graph route
      // must survive modifiers and the next registered shortcut regardless
      // of whether this capture listener or RevKeyboard was installed first.
      if(!e||e.type==='pointerdown')interruptRoute();
      else interruptGlide();
      if(e)outlineGesture(e);
    });
    const interactions=globalThis.RevEditorInteractions?.attach(api,root,()=>!closed&&!suppress&&canEdit(),(ids,dx,dy)=>{
      try{command({type:"translate",ids,dx,dy});}catch{/* A native lock or a changed scene vetoes the nudge. */}
    });
    const lasso=globalThis.RevEditorLasso?.attach(api,root,()=>!closed&&!suppress&&canEdit());
    let lens=null;
    // ResizeObserver/React can still report the old full width after the shell
    // has already split the canvas. Use the visible pane for both recording
    // and applying a camera (no delayed correction that could undo a new pan).
    const cameraView=(a=api.getAppState())=>({cameraToken,scrollX:a.scrollX||0,scrollY:a.scrollY||0,zoom:a.zoom?.value||1,
      width:root.clientWidth||a.width,height:root.clientHeight||a.height});
    // Focus navigation runs in the native renderer's own RAF, without sending
    // a viewport update over the bridge (and waiting for a reply) every frame.
    const clock=root.ownerDocument?.defaultView||globalThis, motionMedia=clock.matchMedia?.('(prefers-reduced-motion: reduce)');
    let glide=null,inputGeneration=0,routeInputGeneration=0;
    const panOff=[];
    function stopGlide(){if(glide?.raf)clock.cancelAnimationFrame(glide.raf);glide=null;}
    function interruptGlide(){++inputGeneration;stopGlide();}
    function interruptRoute(){++routeInputGeneration;cancelTabCommit();clearBranchDraft();interruptGlide();}
    function watch(target,event,fn,opts){if(target?.addEventListener){target.addEventListener(event,fn,opts);panOff.push(()=>target.removeEventListener(event,fn,opts));}}
    const directInput=e=>{if(e.isTrusted)interruptRoute();};
    watch(clock,"wheel",directInput,{capture:true,passive:true});
    watch(clock,"pagehide",interruptRoute,true);
    watch(root.ownerDocument,"visibilitychange",()=>{if(root.ownerDocument.hidden)interruptRoute();},true);
    watch(motionMedia,"change",e=>{if(e.matches)interruptGlide();});
    const nativeEditing=a=>!!(a.editingTextElement||a.editingElement||a.editingLinearElement?.isEditing||
      a.selectedLinearElement?.isEditing||a.openDialog||a.activeEmbeddable?.state==="active"||
      root.querySelector("textarea.excalidraw-wysiwyg"));
    // Only a synchronous decision can leave normal Tab traversal to the
    // browser. Preview a bounded chain here so fast presses can look beyond
    // the last acknowledged hop. Tokens convey permission to recheck, never
    // element data or authority to change native selection.
    const tabPlans=new Map();let tabCommit=null;
    const tabCanvas=a=>!closed&&!suppress&&canEdit()&&!nativeEditing(a)&&!root.closest?.('[inert]');
    function tabTarget(by,id,dir,previous){
      const get=id=>{const el=by.get(id);return el&&!el.isDeleted&&!el.containerId?el:null;},node=get(id);
      if(!node)return null;
      if(node.type==='arrow')return get(node[dir==='out'?'endBinding':'startBinding']?.elementId)?.id??null;
      const field=dir==='out'?'startBinding':'endBinding',arrows=new Map();
      for(const ref of node.boundElements||[]){
        const wire=ref.type==='arrow'&&get(ref.id);
        if(wire?.type==='arrow'&&wire[field]?.elementId===id)arrows.set(wire.id,wire);
      }
      if(arrows.size>1)arrows.delete(previous);
      if(arrows.size<2)return arrows.keys().next().value??null;
      // Match the live scene's ordering (not boundElements array order), with
      // a bounded local fast path for real fractional scene indexes.
      const options=[...arrows.values()];
      if(options.every(wire=>typeof wire.index==='string'&&wire.index)&&new Set(options.map(wire=>wire.index)).size===options.length)
        return options.reduce((first,wire)=>wire.index<first.index?wire:first).id;
      for(const id of by.keys())if(arrows.has(id))return id;
      return null;
    }
    function tabPlan(token){
      const p=tabPlans.get(token);
      return p?.generation===sceneGeneration&&p.input===routeInputGeneration&&clock.performance.now()<=p.until?p:null;
    }
    const tabGraph=a=>tabCanvas(a)&&!resizeBusy(a)&&['selection','lasso'].includes(a.activeTool?.type||'selection');
    const sameTabSelection=(before,actual,a)=>before&&before.length===actual.length&&before.every(id=>a.selectedElementIds?.[id]);
    function priorTabSelection(base,actual,a){
      // A queued press may be ahead of every native commit, or after a
      // commit whose ACK still travels back. Compare to the last real
      // selection in the chain, not just a projected destination.
      for(let p=base,n=0;p&&n<16;p=tabPlan(p.prior),n++){
        if(p.after)return p.after;
        // React may have accepted updateScene without exposing its setState
        // yet. In this narrow window a queued hop may project through either
        // that exact pending result or the last selection actually observed.
        if(p.pending&&sameTabSelection(p.pending,actual,a))return p.pending;
        if(p.prior===null)return p.ids;
      }
      return null;
    }
    const tabIndex=()=>api.getSceneElementsMapIncludingDeleted?.()||new Map(elementsNow().map(n=>[n.id,n]));
    watch(root,"exr-keyboard-tab-route-v1",e=>{
      if(!e.cancelable||typeof e.detail!=='string'||e.detail.length>8500||
        e.target!==root&&!root.contains?.(e.target))return;
      let payload;try{payload=JSON.parse(e.detail);}catch{return;}
      if(!Array.isArray(payload)||payload.length!==6)return;
      const [dir,focused,generation,previous,token,prior]=payload;
      if(!['in','out','ready','cancel','settled'].includes(dir)||![focused,previous,token,prior].every(x=>x===null||validId(x)))return;
      // Shortcut ownership/remaps are known in the isolated renderer. The
      // same input turn can revoke a proof even if its port request is queued.
      if(dir==='cancel'){if(tabPlan(token))interruptRoute();return;}
      const a=api.getAppState();
      // Busy Canvas Tab must not reach the upstream type converter even
      // though no graph hop may execute during an active move or resize.
      if(dir==='ready'){if(tabCanvas(a))e.preventDefault();return;}
      if(generation!==null&&generation!==sceneGeneration)return;
      if(dir==='settled'){
        const committed=tabPlan(token);
        // A successful selection does not authorize a later overlay after
        // a newer native input or selection. Check the committed receipt
        // against the live renderer, even before a view event arrives.
        if(committed?.to===focused&&tabCanvas(a)&&
           sameTabSelection(committed.after,trueKeys(a.selectedElementIds),a))e.preventDefault();
        return;
      }
      if(!tabGraph(a))return;
      const base=tabPlan(prior),depth=(base?.depth||0)+1;
      if(prior!==null&&!base||depth>16||token!==null&&tabPlans.has(token))return;
      const ids=trueKeys(a.selectedElementIds);
      if(base&&!sameTabSelection(priorTabSelection(base,ids,a),ids,a))return;
      const from=base?base.to:focused||ids[0],prev=base?base.from:previous,to=tabTarget(tabIndex(),from,dir,prev);
      if(!to)return;
      if(token!==null){
        if(tabPlans.size>=48)tabPlans.delete(tabPlans.keys().next().value);
        tabPlans.set(token,{from,to,dir,prev,focused,prior,depth,ids:base?null:ids,
          generation:sceneGeneration,input:routeInputGeneration,until:clock.performance.now()+5000});
      }
      e.preventDefault();
    });
    function finishTabCommit(job,committed){
      if(tabCommit!==job)return;
      tabCommit=null;job.plan.pending=null;
      if(job.raf)clock.cancelAnimationFrame?.(job.raf);
      clearTimeout(job.timer);
      if(committed)job.plan.after=job.next;
      job.resolve({committed});
    }
    function cancelTabCommit(){if(tabCommit)finishTabCommit(tabCommit,false);}
    function tabCommitState(token,plan,before,next,a){
      if(tabPlan(token)!==plan||!tabGraph(a))return false;
      const ids=trueKeys(a.selectedElementIds);
      if(sameTabSelection(next,ids,a))return true;
      return sameTabSelection(before,ids,a)?null:false;
    }
    function checkTabCommit(job){
      if(!job||tabCommit!==job)return;
      const result=tabCommitState(job.token,job.plan,job.before,job.next,api.getAppState());
      if(result!==null)finishTabCommit(job,result&&
        tabTarget(tabIndex(),job.plan.from,job.plan.dir,job.plan.prev)===job.plan.to);
    }
    function followRoute(c){
      const canceled={committed:false};
      const plan=validId(c.token)?tabPlan(c.token):null;
      if(tabCommit||!plan||plan.used||c.expectedSceneGeneration!==undefined&&c.expectedSceneGeneration!==sceneGeneration||
        c.from!==plan.from||c.to!==plan.to||c.dir!==plan.dir||c.focused!==null&&c.focused!==plan.from)return canceled;
      plan.used=true;
      const a=api.getAppState(),prior=plan.prior===null?null:tabPlan(plan.prior);
      const before=prior?.after||plan.ids,actual=trueKeys(a.selectedElementIds);
      // A projected step cannot commit after its predecessor lost the race.
      // Check the entire native selection, including when the same ID is
      // still first or the keyboard is maintaining a separate focus ring.
      if(!tabGraph(a)||!sameTabSelection(before,actual,a)||
        (c.focused||actual[0])!==plan.from||plan.prior===null&&c.focused!==plan.focused)return canceled;
      const by=tabIndex();
      if(tabTarget(by,plan.from,plan.dir,plan.prev)!==plan.to)return canceled;
      const next=c.ids;
      // Only the routed target and existing selection may enter the result.
      // No geometry, history entry or arbitrary native selection is writable.
      if(next!==null){
        if(a.viewModeEnabled||!Array.isArray(next)||next.length>1024||!next.includes(plan.to)||
          new Set(next).size!==next.length||next.some(id=>!validId(id)||id!==plan.to&&!a.selectedElementIds?.[id]))return canceled;
        plan.pending=[...next];
        try{api.updateScene({appState:{selectedElementIds:selection(next),selectedGroupIds:{},editingGroupId:null},captureUpdate:"NEVER"});}
        catch(err){plan.pending=null;throw err;}
        const outcome=tabCommitState(c.token,plan,before,next,api.getAppState());
        if(outcome!==null){
          if(outcome)plan.after=plan.pending;
          plan.pending=null;return {committed:outcome};
        }
        // The write is scheduled, not committed. Hold the ACK until native
        // onChange or a renderer frame verifies the complete selection.
        // Exactly one in-flight check per pane. The existing proof expiry
        // bounds inactive or failed renderers without reissuing any writes.
        return new Promise(resolve=>{
          const job=tabCommit={token:c.token,plan,before,next:plan.pending,resolve,raf:0,timer:0};
          const frame=()=>{job.raf=0;checkTabCommit(job);if(tabCommit===job)job.raf=clock.requestAnimationFrame(frame);};
          if(typeof clock.requestAnimationFrame==="function")job.raf=clock.requestAnimationFrame(frame);
          job.timer=setTimeout(()=>finishTabCommit(job,false),Math.max(0,plan.until-clock.performance.now()));
        });
      }
      plan.after=actual;
      return {committed:true};
    }
    let activeBranchDraft=null,branchReceipt=null,ghostPreview=null,branchHistoryRevision=0,branchReplay=null,branchHistoryWait=null,branchSelectionWait=null;
    const branchSelectionGrace=750;
    const queuedBranchDrafts=new Map(),pendingBranchUndos=new Set();
    const nativeBranchHistory=phase=>root.querySelector(phase==='undo'?'button[data-testid="button-undo"]':'button[data-testid="button-redo"]');
    function takeBranchHistoryWait(){
      const job=branchHistoryWait;branchHistoryWait=null;
      if(job){clearTimeout(job.timer);if(job.frame)clock.cancelAnimationFrame(job.frame);}
      return job;
    }
    function finishBranchSelectionWait(selected){
      const job=branchSelectionWait;branchSelectionWait=null;
      if(!job)return;
      clearTimeout(job.timer);if(job.frame)clock.cancelAnimationFrame(job.frame);
      job.resolve(selected);
    }
    function clearBranchDraft(){
      activeBranchDraft=null;branchReceipt=null;branchReplay=null;queuedBranchDrafts.clear();pendingBranchUndos.clear();ghostPreview?.clear();
      finishBranchSelectionWait(false);
      takeBranchHistoryWait()?.resolve({status:'canceled'});
    }
    function cancelBranchDraft(token){
      if(activeBranchDraft?.token===token||branchReceipt?.token===token||branchReplay?.token===token){clearBranchDraft();return;}
      // A later still-held gesture can be cancelled without revoking the
      // earlier Command release. Its projected successors have no source.
      let remove=false;
      for(const id of queuedBranchDrafts.keys()){
        if(id===token)remove=true;
        if(remove){queuedBranchDrafts.delete(id);pendingBranchUndos.delete(id);}
      }
    }
    function drawBranchGhost(g,a){
      ghostPreview??=globalThis.RevGhostPreview?.install({root});
      ghostPreview?.update({elements:g.items.flatMap(({shape,arrow})=>[shape,arrow]),view:cameraView(a)});
    }
    const branchStamp=e=>[e.id,e.type,e.x,e.y,e.width,e.height,e.angle||0,e.version,e.versionNonce];
    const sameBranchStamp=(e,stamp)=>!!e&&!e.isDeleted&&branchStamp(e).every((x,i)=>x===stamp[i]);
    const branchContext=(a,ids=trueKeys(a.selectedElementIds))=>({scene:sceneGeneration,input:routeInputGeneration,
      revision:fitRevision,selected:ids});
    const branchPaneCurrent=(g,a)=>g&&g.scene===sceneGeneration&&g.input===routeInputGeneration&&g.revision===fitRevision&&
      !a.viewModeEnabled&&tabGraph(a);
    const branchContextCurrent=(g,a)=>branchPaneCurrent(g,a)&&sameTabSelection(g.selected,trueKeys(a.selectedElementIds),a);
    function branchSource(by,id){
      const hit=by.get(id),source=hit?.containerId?by.get(hit.containerId):hit;
      return source&&!source.isDeleted&&!source.containerId&&connectionTypes.has(source.type)?source:null;
    }
    function reserveBranchDraft(token,source,a){
      if(source.locked||!(source.width>0&&source.height>0))return false;
      activeBranchDraft={token,...branchContext(a),anchor:branchStamp(source),items:[],ids:new Set(),begun:false,cache:null};
      return true;
    }
    function branchDraftLive(g,a,index){
      if(activeBranchDraft!==g||!branchContextCurrent(g,a))return null;
      const source=index.by.get(g.anchor[0]);
      return sameBranchStamp(source,g.anchor)&&!source.containerId&&!index.protectedNode(source)?source:null;
    }
    function finishBranchDraft(g,a,result,id,selected,added=[],source=null){
      activeBranchDraft=null;ghostPreview?.clear();
      const transition=source?{from:g.selected,sourceBefore:g.anchor,placed:null,writing:true,
        sawModel:false,selected:false,until:clock.performance.now()+branchSelectionGrace}:null;
      branchReceipt={token:g.token,...branchContext(a,selected),id,result,added:added.map(e=>e.id),history:null,
        expectedHistory:branchHistoryRevision+1,source:g.anchor[0],transition};
      return result;
    }
    const branchWriteStamp=e=>({stamp:branchStamp(e),index:e.index,topology:JSON.stringify([
      e.isDeleted,e.locked,e.containerId,e.frameId,e.groupIds,e.boundElements,e.startBinding,e.endBinding,
      e.type==='arrow'?e.points:null])});
    function sealBranchWrite(receipt,issued,authored){
      const placed=[];
      for(const [i,e] of issued.entries()){
        const before=authored[i],after=branchWriteStamp(e);
        if(before.topology!==after.topology||!before.stamp.slice(0,7).every((v,j)=>v===after.stamp[j]))return false;
        // Native Scene.replaceAllElements gives our new, unindexed elements
        // their fractional ranks in place and bumps their revision/nonce.
        // Accept that exact transition on the issued references only while
        // unwinding this synchronous call; never adopt later live revisions.
        const unchanged=before.index===after.index&&before.stamp[7]===after.stamp[7]&&before.stamp[8]===after.stamp[8];
        const assigned=before.index===null&&typeof after.index==='string'&&/^[0-9A-Za-z]+$/.test(after.index)&&
          Number.isSafeInteger(before.stamp[7])&&after.stamp[7]===before.stamp[7]+1&&Number.isInteger(after.stamp[8]);
        if(!unchanged&&!assigned)return false;
        placed.push({stamp:after.stamp,index:after.index});
      }
      const g=receipt.transition;
      g.placed=placed;g.writing=false;g.until=clock.performance.now()+branchSelectionGrace;
      return true;
    }
    function branchReceiptState(r,a){
      if(r!==branchReceipt||!branchPaneCurrent(r,a))return 'canceled';
      const ids=trueKeys(a.selectedElementIds),selected=sameTabSelection(r.selected,ids,a),g=r.transition;
      if(!g)return selected?'selected':'canceled';
      if(branchHistoryRevision>=r.expectedHistory&&r.history!==branchHistoryRevision)return 'canceled';
      const previous=sameTabSelection(g.from,ids,a);
      // onChange can run inside the native write, after index normalization
      // but before it returns to us. Such a callback cannot acknowledge or
      // start a successor until we have sealed our exact written model.
      if(g.writing)return selected||previous?'pending':'canceled';
      // Native replacement of scene elements and React publication of
      // appState do not form one synchronous observation. Admit only this
      // commit's exact source/child/edge generation in either handoff state.
      const by=tabIndex(),placed=g.placed.every(({stamp,index})=>{
        const e=by.get(stamp[0]);return sameBranchStamp(e,stamp)&&e.index===index;
      });
      if(placed)g.sawModel=true;
      else if(g.sawModel||!sameBranchStamp(by.get(r.source),g.sourceBefore)||r.added.some(id=>by.has(id)))return 'canceled';
      if(placed&&selected){g.selected=true;return 'selected';}
      if(g.selected||clock.performance.now()>=g.until||!selected&&!previous)return 'canceled';
      return 'pending';
    }
    function checkBranchSelectionWait(a=api.getAppState()){
      const job=branchSelectionWait;if(!job)return;
      const state=branchReceiptState(job.receipt,a);
      if(state==='selected')finishBranchSelectionWait(true);
      else if(state==='canceled')clearBranchDraft();
    }
    function waitBranchSelection(receipt){
      const state=branchReceiptState(receipt,api.getAppState());
      if(state==='selected')return true;
      if(state==='canceled'){if(branchReceipt===receipt)clearBranchDraft();return false;}
      if(branchSelectionWait)return branchSelectionWait.receipt===receipt?branchSelectionWait.promise:false;
      let resolve;
      const promise=new Promise(r=>{resolve=r;});
      const job=branchSelectionWait={receipt,promise,resolve,frame:0,timer:0};
      const frame=()=>{
        job.frame=0;checkBranchSelectionWait();
        if(branchSelectionWait===job)job.frame=clock.requestAnimationFrame(frame);
      };
      if(typeof clock.requestAnimationFrame==='function')job.frame=clock.requestAnimationFrame(frame);
      job.timer=setTimeout(()=>{
        if(branchSelectionWait!==job)return;
        checkBranchSelectionWait();
        if(branchSelectionWait===job)clearBranchDraft();
      },Math.ceil(Math.max(0,receipt.transition.until-clock.performance.now())));
      return promise;
    }
    function captureBranchHistory(receipt,delta,field,opposite,revision){
      // The matching increment must be the first durable change after our
      // own native action. A later or reordered receipt cannot prove the top.
      if(!receipt?.added.length||receipt.expectedHistory!==revision||!delta)return false;
      const ids=Object.keys(delta[field]||{});
      return ids.length===receipt.added.length&&receipt.added.every(id=>own(delta[field],id))&&
        !Object.keys(delta[opposite]||{}).length&&Object.keys(delta.updated||{}).every(id=>id===receipt.source);
    }
    function noteBranchHistory(event){
      if(event.type!=='durable')return;
      const revision=++branchHistoryRevision,delta=event.delta?.elements,r=branchReceipt,u=branchReplay;
      if(captureBranchHistory(r,delta,'added','removed',revision))r.history=revision;
      if(captureBranchHistory(u,delta,'removed','added',revision)){
        u.history=revision;u.selected=trueKeys(api.getAppState().selectedElementIds);
      }
      // React may publish durable history after the original command reply.
      // Recheck after the emitter has also delivered to native history.
      if(branchSelectionWait)queueMicrotask(checkBranchSelectionWait);
      if(branchHistoryWait)queueMicrotask(tryBranchHistory);
    }
    function tryBranchHistory(){
      const job=branchHistoryWait;if(!job)return;
      const undo=job.phase==='undo',r=undo?branchReceipt:branchReplay,a=api.getAppState(),focus=root.ownerDocument?.activeElement;
      const selectionState=undo?branchReceiptState(r,a):null;
      if(undo&&!pendingBranchUndos.has(job.token)||r?.token!==job.token||!r.added.length||!branchPaneCurrent(r,a)||
        (undo?selectionState==='canceled':r.selected&&!sameTabSelection(r.selected,trueKeys(a.selectedElementIds),a))||
        !focus||focus!==root&&!root.contains?.(focus)||
        branchHistoryRevision>=r.expectedHistory&&r.history!==branchHistoryRevision){
        pendingBranchUndos.delete(job.token);takeBranchHistoryWait()?.resolve({status:'canceled'});return;
      }
      if(selectionState==='pending'||r.history===null)return;
      const button=nativeBranchHistory(job.phase);
      if(!button||button.disabled){
        // The history button can see its own update one React paint later.
        if(!job.paintRequested){job.paintRequested=true;job.frame=clock.requestAnimationFrame(()=>{job.frame=0;tryBranchHistory();});}
        return;
      }
      // Use the actual native action only while its top durable increment is
      // exactly our batch or its inverse. Never redo unrelated previous work.
      takeBranchHistoryWait();clearBranchDraft();
      if(undo)branchReplay={token:r.token,...branchContext(a,null),added:r.added,source:r.source,history:null,
        expectedHistory:branchHistoryRevision+1};
      try{button.click();job.resolve({status:job.phase+'-dispatched'});}
      catch{branchReplay=null;job.resolve({status:'canceled'});}
    }
    function branchHistoryCommand(c){
      if(branchHistoryWait||c.phase==='undo'&&!pendingBranchUndos.has(c.token)||
        c.phase==='redo'&&branchReplay?.token!==c.token)return {status:'canceled'};
      return new Promise(resolve=>{
        const job=branchHistoryWait={token:c.token,phase:c.phase,resolve,paintRequested:false,frame:0,timer:setTimeout(()=>{
          if(branchHistoryWait===job){pendingBranchUndos.delete(job.token);takeBranchHistoryWait()?.resolve({status:'canceled'});}
        },750)};
        tryBranchHistory();
      });
    }
    watch(root,"exr-keyboard-branch-draft-v1",e=>{
      if(!e.cancelable||e.target!==root&&!root.contains?.(e.target)||typeof e.detail!=='string'||e.detail.length>2000)return;
      let value;try{value=JSON.parse(e.detail);}catch{return;}
      if(!Array.isArray(value)||value.length!==4)return;
      const [op,token,generation,focused]=value;
      if(!validId(token)||focused!==null&&!validId(focused))return;
      if(op==='cancel'){cancelBranchDraft(token);return;}
      const a=api.getAppState(),ids=trueKeys(a.selectedElementIds);
      if(generation!==null&&generation!==sceneGeneration||!tabCanvas(a))return;
      if(op==='settled'){
        const r=branchReceipt;
        if(r?.token===token&&r.added.length&&r.id===focused&&branchReceiptState(r,a)==='selected'){
          if(!queuedBranchDrafts.size&&!pendingBranchUndos.has(token))branchReceipt=null;
          e.preventDefault();
        }
        return;
      }
      if(!tabGraph(a)||a.viewModeEnabled)return;
      if(op==='release'){
        // When every tap has reached this pane, commit on the actual
        // Command-up event. The asynchronous command only reads its receipt.
        if(activeBranchDraft?.token===token&&activeBranchDraft.begun){
          branchDraftCommand({type:'branchDraft',phase:'commit',token});e.preventDefault();
        }
        return;
      }
      if(op==='redoNative'){
        const r=branchReplay;
        if(r?.token===token&&r.history===branchHistoryRevision&&branchContextCurrent(r,a))e.preventDefault();
        return;
      }
      if(op==='requestUndo'){
        const current=activeBranchDraft||branchReceipt;
        if(activeBranchDraft?!branchContextCurrent(current,a):branchReceiptState(current,a)==='canceled')return;
        const pending=activeBranchDraft?.token===token||queuedBranchDrafts.has(token);
        const awaitingHistory=branchReceipt?.token===token&&branchReceipt.added.length&&branchHistoryRevision<branchReceipt.expectedHistory;
        if(!pending&&!awaitingHistory)return; // An already written batch uses trusted native Undo.
        if(typeof api.onIncrement==='function'&&nativeBranchHistory('undo'))pendingBranchUndos.add(token);
        else if(pending)cancelBranchDraft(token);
        else return;
        e.preventDefault();return;
      }
      if(op==='queue'){
        // A second physical hold may arrive before the previous native
        // mutation or while its ACK is delayed. Never freeze the old
        // selected source for that hold: link only to the last known token.
        const current=activeBranchDraft||branchReceipt;
        let prior=current?.token;
        for(const id of queuedBranchDrafts.keys())prior=id;
        const currentSelection=activeBranchDraft?branchContextCurrent(current,a):branchReceiptState(current,a)!=='canceled';
        if(prior===focused&&currentSelection&&token!==focused&&token!==current.token&&
          !queuedBranchDrafts.has(token)&&queuedBranchDrafts.size<branchQueueLimit-1){
          queuedBranchDrafts.set(token,focused);e.preventDefault();
        }
        return;
      }
      if(op!=='reserve'&&op!=='unanchored')return;
      const source=branchSource(tabIndex(),focused||ids[0]);
      if(op==='unanchored'){if(!source)e.preventDefault();return;}
      if(!source||!reserveBranchDraft(token,source,a))return;
      branchReceipt=null;branchReplay=null;queuedBranchDrafts.clear();pendingBranchUndos.clear();ghostPreview?.clear();e.preventDefault();
    });
    function branchDraftCommand(c){
      const a=api.getAppState();
      if(!validId(c.token)||c.expectedSceneGeneration!==undefined&&c.expectedSceneGeneration!==sceneGeneration)return {status:'canceled'};
      if(c.phase==='undo'||c.phase==='redo')return branchHistoryCommand(c);
      if(c.phase==='commit'&&branchReceipt?.token===c.token)return branchReceipt.result;
      if(c.phase==='begin'&&!activeBranchDraft&&queuedBranchDrafts.has(c.token)){
        const r=branchReceipt;
        if(queuedBranchDrafts.get(c.token)!==r?.token){clearBranchDraft();return {status:'canceled'};}
        const nativeSelection=waitBranchSelection(r);
        if(typeof nativeSelection!=='boolean')return nativeSelection.then(ready=>ready?branchDraftCommand(c):{status:'canceled'});
        if(!nativeSelection)return {status:'canceled'};
        const source=branchSource(tabIndex(),r.id);
        if(!source||!reserveBranchDraft(c.token,source,a)){clearBranchDraft();return {status:'canceled'};}
        queuedBranchDrafts.delete(c.token);branchReceipt=null;
      }
      const g=activeBranchDraft;
      if(!g||g.token!==c.token)return {status:'canceled'};
      const old=elementsNow(),cached=g.cache?.elements===old?g.cache:null;
      const index=c.phase!=='commit'&&cached?cached.index:connectionIndex(old,a.lockedMultiSelections||{});
      const anchor=branchDraftLive(g,a,index);
      if(!anchor){clearBranchDraft();return {status:'canceled'};}
      if(c.phase==='begin'){
        g.begun=true;
        g.cache={elements:old,index,space:draftObstacles(old,index.by)};
        const ref=anchor.boundElements?.find(r=>r.type==='text'),label=index.by.get(ref?.id);
        return {status:'begun',anchor,label:label?.containerId===anchor.id&&label.type==='text'&&!label.isDeleted?label:null};
      }
      if(!g.begun)return {status:'canceled'};
      if(c.phase==='add'){
        if(g.items.length>=branchDraftLimit)return {status:'limit',count:g.items.length};
        const {shape,arrow,dir}=c;
        if(!own(branchDraftSides,dir))fail('Invalid branch direction.');
        validateElements([shape,arrow]);
        if(!branchTypes.has(shape.type)||shape.locked||shape.isDeleted||shape.containerId||shape.frameId||shape.groupIds?.length||
          shape.width<1||shape.height<1||shape.width>65536||shape.height>65536||shape.angle!==0||
          shape.type==='text'&&(typeof shape.text!=='string'||shape.text.length>1024||shape.originalText!==shape.text||
            !finite(shape.fontSize)||shape.fontSize<4||shape.fontSize>256)||
          arrow.type!=='arrow'||arrow.locked||arrow.isDeleted||arrow.containerId||arrow.frameId||arrow.groupIds?.length||
          index.by.has(shape.id)||index.by.has(arrow.id)||g.ids.has(shape.id)||g.ids.has(arrow.id))
          fail('Invalid branch draft element.');
        let space=cached?.space;
        if(!space){
          space=draftObstacles(old,index.by);
          for(const item of g.items)draftOccupy(item.shape,item.arrow,space);
          g.cache={elements:old,index,space};
        }
        const box=draftBox(anchor,index.by);
        if(!box)return {status:'crowded',count:g.items.length};
        const added=draftPlacement(anchor,shape,arrow,dir,space,box,index.by);
        if(!added)return {status:'crowded',count:g.items.length};
        checkConnector(added.arrow,anchor,added.shape,index.by);
        g.items.push(added);g.ids.add(shape.id);g.ids.add(arrow.id);draftOccupy(added.shape,added.arrow,space);
        if(c.preview!==false)drawBranchGhost(g,a);
        return {status:'added',count:g.items.length};
      }
      if(c.phase!=='commit')fail('Invalid branch draft phase.');
      if(!g.items.length)return finishBranchDraft(g,a,{status:'empty'},anchor.id,g.selected);
      // Rebuild occupancy against the actual scene immediately before
      // applying the whole batch. A later conflict never moves a neighbor.
      const space=draftObstacles(old,index.by),budget={left:3000000},added=[],links=[];
      for(const item of g.items){
        const {shape,arrow}=item;
        if(index.by.has(shape.id)||index.by.has(arrow.id)||!draftClearance(shape,arrow,anchor,space,budget)){
          return finishBranchDraft(g,a,{status:'changed'},anchor.id,g.selected);
        }
        checkConnector(arrow,anchor,shape,index.by);
        const pair=branchPair(anchor,shape,arrow);
        links.push(pair.link);added.push(pair.child,pair.edge);
        draftOccupy(shape,arrow,space);
      }
      const last=added.at(-2),source=bump(anchor,{boundElements:[...(anchor.boundElements||[]),...links]});
      const next=old.map(e=>e===anchor?source:e);
      const result={status:'committed',last,count:links.length};
      const issued=[source,...added],authored=issued.map(branchWriteStamp);
      fitRevision++;finishBranchDraft(g,a,result,last.id,[last.id],added,source);
      const receipt=branchReceipt;
      try{
        api.updateScene({elements:next.concat(added),appState:{selectedElementIds:selection([last.id]),selectedGroupIds:{},editingGroupId:null},captureUpdate:'IMMEDIATELY'});
        if(branchReceipt===receipt&&!sealBranchWrite(receipt,issued,authored))clearBranchDraft();
      }catch(error){if(branchReceipt===receipt)clearBranchDraft();throw error;}
      return result;
    }
    // Attach the configured font to a new native label only on the actual
    // edit gesture. Empty nodes stay empty and export without phantom labels;
    // double-click/Enter work after save and reopen, without changing global
    // tool defaults or restyling a previously typed label.
    function primeLabel(id){
      const a=api.getAppState();if(!id||closed||suppress||!canEdit()||a.viewModeEnabled||resizeBusy(a))return;
      const by=api.getSceneElementsMapIncludingDeleted?.()||new Map(elementsNow().map(e=>[e.id,e]));
      const box=by.get(id),style=box?.customData?.revampedNodeStyleV1;
      if(!box||!style||!['rectangle','ellipse','diamond'].includes(box.type)||box.isDeleted||box.locked||box.boundElements?.some(r=>r.type==='text'))return;
      const {fontSize,fontFamily}=style;
      if(!finite(fontSize)||fontSize<4||fontSize>256||![1,2,3,5,6,7,8,9,10].includes(fontFamily)||
        (fontSize===a.currentItemFontSize&&fontFamily===a.currentItemFontFamily))return;
      const old=elementsNow(),index=connectionIndex(old,a.lockedMultiSelections||{});
      if(index.protectedNode(box)||old.some(e=>!e.isDeleted&&e.containerId===id))return;
      let lid;do{lid=crypto.randomUUID();}while(by.has(lid));
      const t=emptyLabel(box,fontSize,fontFamily,lid);
      // EVENTUALLY lets the native text edit take the history snapshot;
      // pressing Escape without typing discards this empty native label.
      api.updateScene({elements:old.flatMap(e=>e===box?[bump(e,{boundElements:[...(e.boundElements||[]),{id:lid,type:'text'}]}),t]:[e]),captureUpdate:'EVENTUALLY'});
    }
    const inputPath=e=>e.composedPath?.().some(n=>n?.matches?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="dialog"],[role="menu"],[role="button"],button,a[href],#exr-shell,[data-exr-ui]'));
    function canvasKey(e){
      if(!e.isTrusted||e.defaultPrevented||e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||
        !['Delete','Backspace','Enter'].includes(e.key)||inputPath(e)||closed||suppress||!canEdit()||api.getAppState().viewModeEnabled)return;
      const a=api.getAppState(),ids=trueKeys(a.selectedElementIds);
      if(!ids.length||resizeBusy(a)||a.selectedLinearElement?.isEditing||!['selection','lasso'].includes(a.activeTool?.type||'selection'))return;
      if(e.key==='Enter'){if(ids.length===1)primeLabel(ids[0]);return;}
      deleteOwned(e,ids);
    }
    function deleteOwned(e,ids){
      const by=api.getSceneElementsMapIncludingDeleted?.()||new Map(elementsNow().map(x=>[x.id,x]));
      if(!ids.some(id=>parentEdge(by.get(id),by)))return false;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.repeat)return true;
      try{command({type:'remove',targets:ids.map(id=>{const n=by.get(id);return [id,n?.version,n?.versionNonce];})});return true;}
      catch(err){api.setToast?.({message:err.message});return false;}
    }
    // The hosted editor can handle global keys while document.body has focus.
    // Never intercept another surface (workspace chrome, text fields or a
    // sibling editor); the offline pane has its own ownerDocument.
    watch(root.ownerDocument||root,'keydown',e=>{
      const d=root.ownerDocument;
      if(e.composedPath?.().includes(root)||root.contains?.(e.target)||
        d&&(e.target===d.body||e.target===d.documentElement)&&(d.activeElement===d.body||d.activeElement===d.documentElement))canvasKey(e);
    },true);
    watch(root,'dblclick',e=>{
      if(!e.isTrusted||e.defaultPrevented||e.button!==0||e.target?.tagName!=='CANVAS')return;
      const a=api.getAppState(),ids=trueKeys(a.selectedElementIds);if(ids.length===1)primeLabel(ids[0]);
    },true);
    function isInspectorTrash(target){
      const button=target?.closest?.('button.ToolIcon_type_button');
      if(!button?.matches('.selected-shape-actions .buttonList > button.ToolIcon_type_button,.compact-action-item > button.ToolIcon_type_button')||button.disabled)return false;
      // Pinned Excalidraw's Actions trash has no test ID, unlike the context
      // menu. The precise panel location and native icon work in translated
      // UI, while the paired native label covers compatible hosted builds.
      const label=button.getAttribute('aria-label');
      return !!label&&label===button.getAttribute('title')&&(label==='Delete'||!!button.querySelector('svg path[d^="M3.333 5.833h13.334M8.333 9.167v5M11.667 9.167v5"]'));
    }
    watch(root,'click',e=>{
      if(!e.isTrusted||e.defaultPrevented||closed||suppress||!canEdit())return;
      const a=api.getAppState();if(a.viewModeEnabled||resizeBusy(a)||a.selectedLinearElement?.isEditing)return;
      const menu=e.target?.closest?.('[data-testid="deleteSelectedElements"]');
      if((menu||isInspectorTrash(e.target))&&deleteOwned(e,trueKeys(a.selectedElementIds))){
        if(menu)e.target.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
        else focus(); // the deleted selection's inspector button is about to unmount
      }
    },true);
    // Only a trusted input in this pane's native bound-label editor arms a fit.
    // Pan, restore, startup or unrelated scene changes never remeasure labels.
    let typingOpts=null,typingEdit=null,typingFrame=0,typingEpoch=0;
    function forgetTyping(){if(typingFrame)clock.cancelAnimationFrame(typingFrame);typingFrame=0;typingEdit=null;}
    const readEditing=a=>a.editingTextElement||a.editingElement;
    // A narrow box can grow downwards in the native editor before submission.
    // Keep the starting geometry per textarea, never per reusable element ID.
    const typingStarts=new WeakMap();
    function rememberStart(ev){
      if(!typingOpts||!ev.isTrusted||!ev.target?.matches?.("textarea.excalidraw-wysiwyg"))return;
      const label=readEditing(api.getAppState()),prior=typingStarts.get(ev.target);
      if(!label?.containerId||label.type!=="text"||
        prior?.label===label.id&&prior.board===sequence&&prior.epoch===typingEpoch)return;
      const box=api.getSceneElementsMapIncludingDeleted?.()?.get(label.containerId)||elementsNow().find(e=>e.id===label.containerId);
      if(box&&["rectangle","ellipse","diamond"].includes(box.type))typingStarts.set(ev.target,{
        label:label.id,board:sequence,epoch:typingEpoch,id:box.id,x:box.x,y:box.y,width:box.width,height:box.height,angle:box.angle,type:box.type,
        expected:{x:box.x,y:box.y,width:box.width},original:label.originalText,labelSize:{
          x:label.x,y:label.y,width:label.width,height:label.height,angle:label.angle||0,text:label.text},
        font:label.fontFamily,size:label.fontSize,lineHeight:label.lineHeight});
    }
    watch(root,"focusin",rememberStart,true);watch(root,"beforeinput",rememberStart,true);
    function applyTyping(final=false,captureUpdate="EVENTUALLY"){
      const task=typingEdit,fit=globalThis.RevEditorFit;
      if(!task||!typingOpts||!fit||closed||suppress||!canEdit()||task.board!==sequence)return;
      // On an older host that never exposed the opening textarea or beforeinput,
      // fit the submitted result once rather than reviving native/live drift.
      if(!final&&!typingOpts.afterEdit&&!task.start)return;
      const a=api.getAppState(),live=readEditing(a);
      if(a.viewModeEnabled||a.isCollaborating||a.collaborators?.size||a.isResizing||a.isRotating||a.openDialog||
        root.closest?.('[inert]')||(live ? final||live.id!==task.label||live.containerId!==task.shape : !final))return;
      const old=elementsNow(),index=api.getSceneElementsMapIncludingDeleted?.();
      const get=id=>index?.get(id)||old.find(e=>e.id===id),label=get(task.label),box=get(task.shape);
      if(!label||!box||label.isDeleted||box.isDeleted||label.containerId!==box.id||
         label.locked||box.locked)return;
      if(label.originalText!==task.text)return false; // legacy host has not flushed the input yet
      // Native Excalidraw registers the reciprocal reference for a newly typed
      // label only on submission. Use it for planning, never add it to the file.
      const links=box.boundElements||[];
      if(!Array.isArray(links))return;
      const needsRef=live&&!links.some(b=>b?.type==="text");
      // Project each affected tip and its caption in the same native edit as
      // the owner. An armed live textarea has its own verified starting box;
      // after-edit waits for the real close. Neither mode may add a later
      // standalone geometry edit on a host that missed native capture.
      const connected=captureUpdate==="EVENTUALLY"&&(typingOpts.afterEdit?final:!!task.start);
      const related=fit.typingScene?.(old,box,label,index,connected)||old;
      const plannedBox=needsRef?{...box,boundElements:[...links,{id:label.id,type:"text"}]}:box;
      const scene=needsRef?related.map(e=>e===box?plannedBox:e):related;
      try{
        const session=task.start;
        const measure=session?(session.measure??=fit.makeMeasurer(root.ownerDocument)):fit.makeMeasurer(root.ownerDocument);
        const anchor=session&&!typingOpts.afterEdit?{...session,pinCenter:true,preview:!final}:session;
        // Undoing all text input or clearing the textarea must not leave the
        // last wide preview behind. Restore only this edit's unchanged box and
        // derived text geometry. Empty text itself stays under native control.
        const restore=anchor?.pinCenter&&(task.text===session.original||!task.text.trim())&&
          session.font===label.fontFamily&&session.size===label.fontSize&&session.lineHeight===label.lineHeight;
        const strategy=restore?Object.assign(()=>({shape:{x:session.x,y:session.y,width:session.width,height:session.height},
          text:task.text===session.original?session.labelSize:{}}),{allowEmptyText:true}):null;
        const scale=globalThis.RevEditorScale,org=globalThis.RevEditorOrganize;
        const routed=connected&&scale?.verifyFitRoutesNow&&scene.some(e=>e.type==="arrow"&&
          (e.startBinding?.elementId===box.id||e.endBinding?.elementId===box.id)&&org?.hasManagedRoute(e));
        if(routed&&old.length>org.MAX_SCENE)return; // The full clearance check cannot certify this board.
        // Only a touching organized route needs the full scene for clearance.
        // A newly edited label has a provisional planning-only reference:
        // the native editor remains responsible for committing that binding.
        const routeScene=routed&&needsRef?old.map(e=>e===box?plannedBox:e):old;
        const plan=routed?scale.fitPlan(routeScene,[box.id],typingOpts.settings,measure,a.lockedMultiSelections,anchor,strategy)
          :fit.plan(scene,[box.id],typingOpts.settings,measure,a.lockedMultiSelections,strategy,anchor,!connected);
        if(plan.managed.size&&!scale.verifyFitRoutesNow(routeScene,plan,measure))return;
        const waiting=!final&&measure.waitForFonts();
        if(waiting&&!task.waiting){task.waiting=true;void waiting.then(()=>{if(typingEdit===task&&task.text===label.originalText)applyTyping();});}
        if(plan.patches.size){
          const next=plan.patches.get(box.id);
          if(session&&next)session.expected={x:next.x,y:next.y,width:next.width};
          const previews=plan.managed.size&&offHistory&&session&&!typingOpts.afterEdit?
            (session.routeStamps??=new Map()):null;
          geometryCommit(old,plan,captureUpdate,previews);
        }
      }catch{/* Incomplete labels, unsafe routes or cold fonts remain native. */}
    }
    function finishTyping(captureUpdate="EVENTUALLY"){
      const session=typingEdit?.start;
      try{applyTyping(true,captureUpdate);}
      finally{
        // Native captures all live keystrokes in one undo step. Keep the
        // original and actually submitted routes, never every temporary path.
        const stamps=session?.routeStamps;
        if(stamps?.size){
          try{
            if(session.board===sequence&&!closed&&!suppress&&canEdit()){
              const index=api.getSceneElementsMapIncludingDeleted?.()||new Map(elementsNow().map(e=>[e.id,e]));
              for(const [id,stamp] of stamps){
                const wire=index.get(id);
                if(wire&&!wire.isDeleted&&wire.customData?.revampedMindMapRouteV1===stamp)rememberRoute(wire);
              }
            }
          }catch{/* A closing or replaced renderer owns its native history. */}
          stamps.clear();
        }
        forgetTyping();
      }
    }
    function typingInput(ev){
      if(!typingOpts||!ev.isTrusted||ev.isComposing||!ev.target?.matches?.("textarea.excalidraw-wysiwyg"))return;
      const el=readEditing(api.getAppState());
      if(!el?.containerId||el.type!=="text")return;
      const start=typingStarts.get(ev.target),session=start?.label===el.id&&start.board===sequence&&start.epoch===typingEpoch?start:null;
      const text=ev.target.value,original=session?.original??(typingEdit?.label===el.id?typingEdit.original:el.originalText);
      if(typeof text!=="string"||text.length>8192||(!session||typingOpts.afterEdit)&&!text.trim()||typingOpts.afterEdit&&text===original){forgetTyping();return;}
      typingEdit={label:el.id,shape:el.containerId,board:sequence,text,original,start:session};
      // The native textarea's target listener has already normalized its text
      // and updated the scene. Fit in the same input turn, before the browser
      // can paint the host's temporary downward growth or autoshrink.
      if(!typingOpts.afterEdit&&applyTyping()===false&&!typingFrame)
        typingFrame=clock.requestAnimationFrame(()=>{typingFrame=0;applyTyping();});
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
        if(!editing){finishTyping();}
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
    const getView=()=>{const a=api.getAppState(),r=root.getBoundingClientRect?.();return {...cameraView(a),zenModeEnabled:a.zenModeEnabled===true,inputGeneration,sceneGeneration,selectedElementIds:{...a.selectedElementIds},clickChain:picks.read(),editing:nativeEditing(a),offsetLeft:r?.left??(a.offsetLeft||0),offsetTop:r?.top??(a.offsetTop||0),theme:a.theme==="dark"?"dark":"light",readOnly:!!a.viewModeEnabled,activeTool:a.activeTool?.type||"selection"};};
    function emitView(){
      if(closed||!canEdit())return;
      const v=getView(),sig=JSON.stringify(v);
      if(activeBranchDraft)ghostPreview?.setView(v);
      if(sig!==lastView){lastView=sig;emit("view",v);}
    }
    const stateSignature=a=>JSON.stringify(exportState(a));
    lastState=stateSignature(api.getAppState());
    function queueChange(){
      if(closed||suppress||changeRaf)return;
      const notify=()=>{changeRaf=0;if(!closed&&!suppress&&canEdit())emit("change");};
      changeRaf=typeof clock.requestAnimationFrame==="function"?clock.requestAnimationFrame(notify):requestAnimationFrame(notify);
    }
    function callback(elements,appState,files) {
      if(tabCommit)checkTabCommit(tabCommit);
      if(closed||!canEdit()) return;
      if(activeBranchDraft&&!branchContextCurrent(activeBranchDraft,appState))clearBranchDraft();
      else if(branchSelectionWait)checkBranchSelectionWait(appState);
      else if(branchReceipt&&branchReceiptState(branchReceipt,appState)==='canceled')clearBranchDraft();
      if(branchHistoryWait)queueMicrotask(tryBranchHistory);
      paper?.checkMount();lens?.changed(elements,appState,files);picks.changed(appState);lasso?.changed(appState);interactions?.changed(appState);
      if(typingEdit&&!readEditing(appState)){
        const ended=typingEdit;
        // Older hosts may submit without a key or pointer event. History has
        // already captured the text, so a late resize needs its own undo entry.
        if(typingFrame)clock.cancelAnimationFrame(typingFrame);
        typingFrame=clock.requestAnimationFrame(()=>{typingFrame=0;if(typingEdit===ended)finishTyping("IMMEDIATELY");});
      }
      const s=stateSignature(appState), changed=elements!==lastEls||files!==lastFiles||s!==lastState;
      if(glide&&elements!==lastEls)glide.sceneIndexChanged=true;
      lastEls=elements;lastFiles=files;lastState=s;
      if(changed)queueChange();
      if(!viewRaf)viewRaf=requestAnimationFrame(()=>{viewRaf=0;emitView();});
    }
    const off=api.onChange(callback);
    const offScroll=typeof api.onScrollChange==="function"?api.onScrollChange(()=>{if(!viewRaf)viewRaf=requestAnimationFrame(()=>{viewRaf=0;if(!closed&&canEdit()){const v=getView();if(activeBranchDraft)ghostPreview?.setView(v);emit("view",v);}});}):null;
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
    // On the hosted canvas scrollToContent may be absent. Even when present,
    // a first paint at 100% can allocate a full bitmap for every long diagonal
    // before Fit runs. Seed the view in the same native load for costly maps.
    // Only use drawing geometry here, never file-supplied zoom or scroll fields.
    function coldMapView(elements,{width,height}){
      if(elements.length<64||!(width>0&&height>0&&finite(width)&&finite(height)))return null;
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,area=0,lines=0;
      // A dragged arrow caption's raw x/y can refer to an older path. The
      // visible caption is anchored to its owner, so reserve its extent there.
      const captionOwners=new Map(),captionPadding=new Map();
      for(const arrow of elements)if(!arrow.isDeleted&&arrow.type==="arrow"&&Array.isArray(arrow.boundElements))
        for(const ref of arrow.boundElements)if(ref?.type==="text")captionOwners.set(ref.id,arrow.id);
      for(const e of elements)if(!e.isDeleted&&e.type==="text"&&e.containerId&&captionOwners.get(e.id)===e.containerId)
        captionPadding.set(e.containerId,Math.max(captionPadding.get(e.containerId)||0,Math.abs(e.width),Math.abs(e.height)));
      for(const e of elements){
        if(e.isDeleted||e.type==="text"&&e.containerId&&captionOwners.get(e.id)===e.containerId)continue;
        let x=e.x,y=e.y,w=Math.abs(e.width),h=Math.abs(e.height);
        if((e.type==="arrow"||e.type==="line")&&e.points?.length){
          let l=0,t=0,r=0,b=0;
          for(const [a,c] of e.points){l=Math.min(l,a);t=Math.min(t,c);r=Math.max(r,a);b=Math.max(b,c);}
          x+=l;y+=t;w=r-l;h=b-t;
          area+=(w+80)*(h+80);lines++;
        }
        const cx=x+w/2,cy=y+h/2;
        if(finite(e.angle)&&e.angle){
          const c=Math.abs(Math.cos(e.angle)),s=Math.abs(Math.sin(e.angle));
          [w,h]=[w*c+h*s,w*s+h*c];
        }
        const padding=captionPadding.get(e.id)||0;
        w+=padding;h+=padding;
        minX=Math.min(minX,cx-w/2);minY=Math.min(minY,cy-h/2);
        maxX=Math.max(maxX,cx+w/2);maxY=Math.max(maxY,cy+h/2);
      }
      // An estimate, not a cap on what a renderer may allocate. Keep the
      // editor's normal zoom range. Saved per-board views always take priority.
      if(lines<32||area<64e6||![minX,minY,maxX,maxY].every(v=>finite(v)&&Math.abs(v)<=1e12))return null;
      const scale=Math.min(1,.90*width/Math.max(1,maxX-minX),.90*height/Math.max(1,maxY-minY));
      const value=Math.max(.1,Math.min(scale,Math.sqrt(64e6/area)));
      return {scrollX:width/(2*value)-(minX+maxX)/2,scrollY:height/(2*value)-(minY+maxY)/2,zoom:{value}};
    }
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
      const fallback=haveView?null:coldMapView(s.elements,previous);
      const viewport=haveView?{scrollX:previous.width/(2*pose[2])-pose[0],scrollY:previous.height/(2*pose[2])-pose[1],zoom:{value:pose[2]}}:
        fallback||{scrollX:0,scrollY:0,zoom:{value:1}};
      lens?.reset();interactions?.leaving();lasso?.leaving();forgetTyping();interruptRoute();picks.reset();const current=++sequence;suppress++;cancelAnimationFrame(changeRaf);changeRaf=0;motion=null;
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
        activeCanvasTool=null;soloOutline=null;toolCameras.clear();routeHistory.clear();axisHistory=false;cameraToken=linked?packet.cameraToken:null;sceneGeneration=current;bindImages(next);extraState=extra;
        if(!haveView&&!fallback&&elements.some(e=>!e.isDeleted)&&typeof api.scrollToContent==="function") api.scrollToContent(elements.filter(e=>!e.isDeleted),{fitToContent:true,animate:false});
        await afterPaint();
        if(current===sequence){api.history?.clear?.();lastEls=observedElements();lastFiles=api.getFiles();lastState=stateSignature(api.getAppState());}
      }finally{suppress--;}
      // Attaching a file changes the keyboard's scene, not the file itself.
      // Notify even with the same camera and no native scene-change event.
      if(current===sequence){lasso?.loaded();interactions?.loaded();emitView();}
      return linked?{previous,current:cameraView()}:true;}
    function afterPaint(){return new Promise(r=>{const timer=setTimeout(r,90);requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timer);r();}));});}
    const focus=()=>{const target=root.matches(".excalidraw")?root:root.querySelector(".excalidraw")||root;target.focus({preventScroll:true});return true;};
    const elementsNow=()=>api.getSceneElementsIncludingDeleted?.()||api.getSceneElements();
    const fitStateBusy=a=>suppress||nativeEditing(a)||a.isResizing||a.isRotating||a.draggingElement||a.selectedElementsAreBeingDragged||a.newElement||root.closest?.("[inert]");
    const trueKeys=obj=>Object.keys(obj||{}).filter(id=>obj[id]);
    const keyStamp=obj=>JSON.stringify(trueKeys(obj).sort());
    const cancelFitMessage="The drawing or selection changed. Fit was canceled.";
    // A connector's label may be dragged or rebound without replacing either
    // object. Snapshot the few native fields used by the router by value, once
    // at prepare and once before the write. The frequent yield guards below
    // still use cheap primitive comparisons. No text leaves the editor.
    function routingStamp(e){
      return JSON.stringify([e.type,e.locked,e.isDeleted,e.frameId,e.groupIds,e.boundElements,
        e.containerId,e.labelPosition,e.fontSize,e.fontFamily,e.lineHeight,e.text,
        e.strokeWidth,e.roughness,e.roundness,e.strokeStyle,e.seed,e.startArrowhead,e.endArrowhead,
        e.startBinding,e.endBinding,e.elbowed,e.fixedSegments,e.lastCommittedPoint,e.customData?.revampedMindMapRouteV1,
        // Editing a crop or replacing a bitmap can leave the display box
        // unchanged. Compare native fields locally, never the image bytes.
        e.type==="arrow"?e.points:e.type==="image"?[e.fileId,e.status,e.scale?.[0],e.scale?.[1],
          e.crop?.x,e.crop?.y,e.crop?.width,e.crop?.height,e.crop?.naturalWidth,e.crop?.naturalHeight]:null]);
    }
    function guardedGeometry(old,a,revision,board,busy,message,routing=false){
      const selected=keyStamp(a.selectedElementIds),locked=keyStamp(a.lockedMultiSelections),groups=keyStamp(a.selectedGroupIds);
      // Record native identities and geometry primitives as well as versions.
      const snapshot=old.map(e=>[e,e.id,e.version,e.versionNonce,e.updated,e.originalText,e.x,e.y,e.width,e.height,e.angle,e.points]);
      const routes=routing?old.map(routingStamp):null;
      return (beforeWrite=false)=>{
        editable();
        const fresh=api.getAppState(),els=elementsNow();
        if(revision!==fitRevision||board!==sequence||busy(fresh)||
           selected!==keyStamp(fresh.selectedElementIds)||locked!==keyStamp(fresh.lockedMultiSelections)||groups!==keyStamp(fresh.selectedGroupIds)||
           els.length!==snapshot.length||!els.every((e,i)=>{
             const [prior,id,ver,nonce,updated,source,x,y,w,h,angle,points]=snapshot[i];
             return e===prior&&e.id===id&&e.version===ver&&e.versionNonce===nonce&&e.updated===updated&&e.originalText===source&&
               e.x===x&&e.y===y&&e.width===w&&e.height===h&&e.angle===angle&&e.points===points&&
               (!routes||!beforeWrite||routes[i]===routingStamp(e));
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
      // Keep both ends of one maximum-size, all-arrow edit available for
      // native Undo/Redo. The cache is per board and stores no text.
      if(routeHistory.size>2*4608)routeHistory.delete(routeHistory.keys().next().value);
    };
    // A native replay reprojects the endpoints using world coordinates.
    // Retain only this board's exact before/after route signatures. The
    // replay still has to pass the native projection and lock checks below.
    let axisHistory=false;
    const rememberAxis=e=>{
      if(!axisEligible(e)||![e.x,e.y,e.x+e.points[1][0],e.y+e.points[1][1]].includes(0))return;
      const signature=globalThis.RevEditorOrganize?.stampRoute({...e,customData:null});
      if(!signature?.revampedMindMapRouteV1)return;
      cacheGeometry("axis:"+signature.revampedMindMapRouteV1,e,{signature});
      axisHistory=true;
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
      noteBranchHistory(event);
      const delta=event.delta;
      // Native drawing can finalize a shape or reciprocal binding in place
      // after a long drag has already autosaved. onChange sees the same array.
      // Coalesce the committed element delta with that frame's change signal;
      // ignore ephemeral previews and selection/camera-only history.
      if(event.type==="durable"&&delta?.elements&&!suppress&&!closed&&canEdit()&&
          ["added","updated","removed"].some(k=>Object.keys(delta.elements[k]||{}).length))queueChange();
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
        return before!==after&&routeHistory.has(before)&&routeHistory.has(after)||splitUndo(delta,d)||
          axisHistory&&(d.inserted?.points?.length===2||finite(d.inserted?.x)||finite(d.inserted?.y));
      });
      if(!rows.length)return;
      queueMicrotask(()=>{
        if(board!==sequence||closed||!canEdit()||api.getAppState().viewModeEnabled||resizeBusy(api.getAppState()))return;
        const old=elementsNow(),map=api.getSceneElementsMapIncludingDeleted?.()||new Map(old.map(e=>[e.id,e]));
        const patches=new Map,org=globalThis.RevEditorOrganize;
        for(const [id,change] of rows){
          const edge=map.get(id),{inserted}=change;
          let prior=splitUndo(delta,change);
          const moved=b=>own(updated,b?.elementId)&&["x","y"].some(k=>finite(updated[b.elementId].inserted?.[k]));
          if(!prior&&axisHistory&&edge&&(moved(edge.startBinding)||moved(edge.endBinding))){
            const repair=axisCorrection(edge,map);
            if(repair)prior=routeHistory.get("axis:"+org?.stampRoute({...edge,...repair,customData:null})?.revampedMindMapRouteV1);
          }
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
            if(projected.points.length!==edge.points.length||points.length!==edge.points.length)continue;
            const sameWorld=([u,v],i)=>
              Math.hypot(projected.x+u-edge.x-edge.points[i][0],projected.y+v-edge.y-edge.points[i][1])<.025;
            // Native history sometimes reprojects the two tips but leaves
            // every interior waypoint relative to the new origin (e.g. the
            // return arc of a self-loop after Redo). Require both projected
            // tips and one coherent set of interiors. Never mix projections
            // or accept edits to a single control point as replay drift.
            const last=points.length-1;
            if(!sameWorld(projected.points[0],0)||!sameWorld(projected.points[last],last))continue;
            const localReplay=!prior&&points.every(([u,v],i)=>i===0||i===last||
              Math.hypot(u-edge.points[i][0],v-edge.points[i][1])<1e-7);
            if(localReplay||projected.points.every(sameWorld))patches.set(id,{...d,points:d.points.map(p=>[...p])});
          }catch{/* Unsupported binding or a changed host: leave native history intact. */}
        }
        if(patches.size)api.updateScene({elements:old.map(e=>patches.has(e.id)?bump(e,patches.get(e.id)):e),captureUpdate:"NEVER"});
      });
    });
    if(typeof offHistory==="function")panOff.push(offHistory);
    function geometryCommit(els,{patches,result,managed},captureUpdate="IMMEDIATELY",previews=null) {
      // One native history transaction; no-op and excluded actions make no entries.
      if(patches.size){
        const history=managed?.size&&offHistory;
        const next=els.map(e=>{
          const n=patches.has(e.id)?bump(e,patches.get(e.id)):e;
          if(history&&managed.has(e.id)){
            if(!previews||!previews.has(e.id))rememberRoute(e);
            if(previews)previews.set(e.id,n.customData.revampedMindMapRouteV1);
            else rememberRoute(n);
          }
          return n;
        });
        api.updateScene({elements:next,captureUpdate});
      }
      return result;
    }
    function fitText(c) {
      const fit=globalThis.RevEditorFit,a=api.getAppState(),revision=fitRevision,board=sequence;
      const resize=c.type==="scaleText",scale=globalThis.RevEditorScale,busy=resize?resizeBusy:fitStateBusy;
      if(!fit||resize&&!scale)fail(resize?"Scaling is unavailable in this editor build.":"Fit to text is unavailable in this editor build.");
      if(busy(a))fail(resize?"Use an editable local board and finish editing or dragging before resizing.":"Finish editing or dragging before fitting a shape.");
      const ids=[...safeIds(c.ids===undefined?trueKeys(a.selectedElementIds):c.ids)];
      if(!ids.length)return {changed:0,skipped:0,unchanged:0,reasons:{}};
      if(ids.length>1000)fail(resize?"Resize up to 1,000 selected elements at a time.":"Fit up to 1,000 selected elements at a time.");
      const opts=resize?scale.options(c):fit.settings(c.settings),doc=root.ownerDocument||globalThis.document;
      const planFit=resize?scale.plan:scale?.fitPlan??fit.plan;
      const old=elementsNow(),measure=fit.makeMeasurer(doc);
      const plan=planFit(old,ids,opts,measure,a.lockedMultiSelections),waiting=measure.waitForFonts();
      const needs=out=>resize?scale.requiresVerification(old,out):!!out.managed.size;
      if(!waiting&&!needs(plan))return geometryCommit(old,plan);
      const strictRoute=!resize&&scale?.fitPlan&&(plan.managed.size||old.some(globalThis.RevEditorOrganize?.isManagedRoute??(()=>false)));
      const guard=guardedGeometry(old,a,revision,board,busy,resize?resizeCanceled:cancelFitMessage,!!strictRoute);
      const finish=(els,ready)=>{
        if(!needs(ready))return geometryCommit(els,ready);
        const verify=resize?scale.verifyRoutes:scale.verifyFitRoutes;
        return verify(els,ready,guard,doc).then(()=>{guard(!!strictRoute);return geometryCommit(els,ready);});
      };
      if(!waiting)return finish(old,plan);
      return waiting.then(()=>{
        const {els,fresh}=guard(!!strictRoute);
        // Only re-measure once after waiting; no late writes after cancellation.
        return finish(els,planFit(els,ids,opts,fit.makeMeasurer(doc),fresh.lockedMultiSelections));
      });
    }
    let activeCanvasTool=null;
    function prepareCanvasTool(tool){
      activeCanvasTool=null;
      const engine=globalThis.RevEditorConnections,a=api.getAppState();
      const busy=s=>resizeBusy(s)||s.editingGroupId;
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
    // Crop mode remains active between drags even when isCropping is false.
    const mapBusy=s=>resizeBusy(s)||s.editingGroupId||s.croppingElementId||s.isCropping;
    async function optimizeConnections(){
      const engine=globalThis.RevEditorConnections,a=api.getAppState();
      if(!engine)fail("Connection optimization is not included in this editor build.");
      if(mapBusy(a))fail("Finish editing, cropping or dragging and use an editable local board before optimizing connections.");
      const old=elementsNow(),ids=safeIds(trueKeys(a.selectedElementIds));
      const guard=guardedGeometry(old,a,fitRevision,sequence,mapBusy,"The board or selection changed. No connections were optimized.",true);
      const plan=await engine.plan(old,ids,a.lockedMultiSelections||{},guard,root.ownerDocument||globalThis.document);
      return geometryCommit(guard(true).els,plan);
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
      if(mapBusy(a))fail("Finish editing, cropping or dragging and use an editable local board before organizing.");
      const ids=safeIds(c.ids===undefined?trueKeys(a.selectedElementIds):c.ids);
      if(c.requireCurrentSelection&&keyStamp(selection(ids))!==keyStamp(a.selectedElementIds))fail(organizeCancel);
      if(ids.length>impl.MAX_SCENE)fail("The selection is too large to organize safely.");
      const old=elementsNow();if(old.length>impl.MAX_SCENE)fail("This board is too large to organize safely.");
      const doc=root.ownerDocument||globalThis.document;
      const verify=guardedGeometry(old,a,fitRevision,sequence,mapBusy,organizeCancel,true);
      // A broad map can need a second worker pass after checking the
      // actual arrowheads. Stale-selection and scene guards still apply.
      const handle={token:crypto.randomUUID(),expires:Date.now()+(old.length>1500?120000:45000)};activeOrganize=handle;
      function guard(beforeWrite=false){
        if(activeOrganize!==handle||handle.expires<Date.now())fail(organizeCancel);
        verify(beforeWrite);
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
        h.guard(true);
        const {patches,result}=await globalThis.RevEditorOrganize.finishAsync(h.plan,c.layout,h.guard);
        if(patches.size){
          await globalThis.RevEditorOrganize.verifyRoutes(elementsNow(),patches,[...new Set([...h.plan.m.edges.keys(),...h.plan.m.preserve.keys()])].filter(id=>!h.plan.m.preserve.has(id)||patches.has(id)),h.guard,[...h.plan.m.preserve.keys()]);
          h.guard(true);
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
      if(c.type==="followRoute")return followRoute(c);
      if(c.type==="branchDraft"){
        const result=branchDraftCommand(c);
        if(c.phase==='commit'&&result?.status==='committed'&&branchReceipt?.token===c.token){
          // Keyup still writes synchronously. Keep the keyboard's predecessor
          // token live through a delayed native selection publication.
          const nativeSelection=waitBranchSelection(branchReceipt);
          if(typeof nativeSelection!=='boolean')return nativeSelection.then(()=>result);
        }
        return result;
      }
      if(c.type==="cancelBranchDraft"){clearBranchDraft();return true;}
      if(c.expectedSceneGeneration!==undefined&&c.expectedSceneGeneration!==sceneGeneration)
        fail("The drawing changed before the command finished.");
      if(c.type==="selectionLens"){
        active();
        if(!lens&&c.active===true&&c.lensEnabled!==false)lens=globalThis.RevSelectionMagnifier?.install({root,api,
          isAllowed:()=>!closed&&!suppress&&canEdit(),notify:width=>emit("lensResize",width),nativeRender:features.renderSelectionLens});
        return lens?.configure(c)??true;
      }
      if(c.type==="canvasInteractionPrefs"){active();return interactions?.configure(c)===true;}
      if(c.type==="selectionMode"){active();return lasso?.set(c.mode,c.activate)===true;}
      if(c.type==="refreshViewportOrigin"){active();api.refresh?.();return true;}
      if(c.type==="canvasPaper"){
        active();
        paper ??= globalThis.RevEditorPaper?.create(api,root,()=>!closed&&canEdit());
        return paper?.configure(c.value) ?? false;
      }
      if(c.type==="typingFitPrefs"){
        const settings=c.enabled===true&&globalThis.RevEditorFit?.settings(c.settings);
        const next=settings?{afterEdit:c.afterEdit===true,settings}:null;
        // Theme changes and unrelated shortcut writes resend the same prefs.
        if(JSON.stringify(next)!==JSON.stringify(typingOpts)){forgetTyping();typingOpts=next;typingEpoch++;}
        return true;
      }
      if(c.type==="focusGeometry")return focusGeometry(c.id);
      if(c.type==="stopViewport"){
        if(c.cameraToken===cameraToken&&(!c.request||c.request===glide?.request))interruptGlide();
        return true;
      }
      if(c.type==="translate"&&(closed||!canEdit()||api.getAppState().viewModeEnabled))motion=null;
      editable();
      if(["fitText","scaleText","legacyScale","cycleFill","cycleNode","cancelFit","insertCrop","connectSelection","connectMarks","createBranch","select","patch","remove","translate","editText","undo","redo","penMode"].includes(c.type))fitRevision++;
      if(c.type==="cancelOptimize"){fitRevision++;return true;}
      if(c.type==="prepareOrganize"||c.type==="optimizeConnections"){fitRevision++;cancelOrganize();}
      if(c.type==="cancelFit"||(c.type==="cancelOrganize"&&(!c.token||activeOrganize?.token===c.token)))cancelOrganize();
      switch(c.type){
        case "prepareLabel":primeLabel(c.id);return true;
        case "deleteOwned":{
          const a=api.getAppState(),ids=trueKeys(a.selectedElementIds),by=api.getSceneElementsMapIncludingDeleted?.()||new Map(elementsNow().map(e=>[e.id,e]));
          if(!ids.some(id=>parentEdge(by.get(id),by)))return {handled:false};
          command({type:"remove",targets:ids.map(id=>[id,by.get(id)?.version,by.get(id)?.versionNonce])});return {handled:true};
        }
        case "cycleNode":{
          const a=api.getAppState(),old=elementsNow(),index=connectionIndex(old,a.lockedMultiSelections||{}),n=index.by.get(c.id);
          if(resizeBusy(a)||!n||n.version!==c.version||n.versionNonce!==c.nonce||n.isDeleted)fail('The node changed. Select it again.');
          const out=cycleNode(old,index,n,c);
          api.updateScene({elements:out.elements,appState:{selectedElementIds:selection([n.id])},captureUpdate:'IMMEDIATELY'});
          const {id,type,x,y,width,height,angle}=out.node;return {id,type,x,y,width,height,angle};
        }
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
          const receipt={edge:arrow.id,child:shape.id,parent:anchor.id};
          const child={...shape,customData:{...shape.customData,revampedParentEdgeV1:receipt},boundElements:[link]};
          const edge={...arrow,customData:{...arrow.customData,revampedCreatedEdgeV1:receipt}};
          api.updateScene({elements:next.concat(child,edge),appState:{selectedElementIds:selection([c.selectArrow===true?edge.id:child.id]),selectedGroupIds:{},editingGroupId:null},captureUpdate:"IMMEDIATELY"});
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
        case "cycleFill": {
          const a=api.getAppState(),native=trueKeys(a.selectedElementIds),selected=new Set(safeIds(c.selected));
          if(resizeBusy(a)||native.length!==selected.size||native.some(id=>!selected.has(id)))
            fail("Finish editing and select the shapes to recolour.");
          // Resolve focus, marks and ordinary selection against live elements.
          // Never send an old scene across the bridge or patch an old version.
          const ids=c.targets==null?selected:new Set(safeIds(c.targets)),old=elementsNow();
          const {by,protectedNode}=connectionIndex(old,a.lockedMultiSelections||{});
          if(by.size!==old.length)fail("The drawing has duplicate IDs. No colours were changed.");
          // As with Insert shape itself, the native arrow selection takes
          // precedence over a ring left behind by keyboard branch creation.
          if(c.extended===true&&c.insertOnArrow===true&&native.length===1&&by.get(native[0])?.type==="arrow")
            return {changed:0,step:prepareCanvasTool("insertStep")};
          const groups=new Set,patches=new Map;
          for(const id of ids){
            const e=by.get(id);
            if(!e?.groupIds?.length||protectedNode(e))continue;
            // Within an edited group expand only a selected subgroup.
            const depth=a.editingGroupId?e.groupIds.indexOf(a.editingGroupId):e.groupIds.length;
            if(depth>0)groups.add(e.groupIds[depth-1]);
          }
          for(const e of old){
            if(!fillTypes.has(e.type)||!(ids.has(e.id)||e.groupIds?.some(g=>groups.has(g)))||protectedNode(e))continue;
            patches.set(e.id,{backgroundColor:nextFill(e,c.extended===true)});
          }
          return geometryCommit(old,{patches,result:{changed:patches.size}});
        }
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
          for(const id of [...remove]){
            const edge=parentEdge(by.get(id),by);
            if(edge){if(protectedNode(edge))fail('The child’s incoming connector is locked. Nothing was deleted.');remove.add(edge.id);}
          }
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
              if(!last||e.isDeleted||e.locked||last.version!==e.version||last.versionNonce!==e.versionNonce)return e;
              rememberAxis(e);return bump(e,{});});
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
            const requested=phased?motion.ids:ids,selected=interactions?.targets(requested)||requested;if(!selected.length)return true;
            const old=elementsNow();let next;
            try{next=translated(old,selected,c.dx||0,c.dy||0,a.lockedMultiSelections||{},phased?motion.touched:null,
              (before,after)=>{if(!phased||!motion.wrote)rememberAxis(before);if(!phased)rememberAxis(after);});}
            catch(e){if(phased)finish();throw e;}
            if(next===old)return true;
            api.updateScene({elements:next,captureUpdate:phased?"EVENTUALLY":"IMMEDIATELY"});
            if(phased)motion.wrote=true;
          }return true;}
        case "editText":case "undo":case "redo":{focus();const mac=/Mac|iPhone|iPad/.test(navigator.platform);const k=c.type==="editText"?"Enter":"z";const e=new KeyboardEvent("keydown",{key:k,code:k==="Enter"?"Enter":"KeyZ",bubbles:true,cancelable:true,[mac?"metaKey":"ctrlKey"]:c.type!=="editText",shiftKey:c.type==="redo"});root.dispatchEvent(e);return true;}
        case "properties":return afterPaint().then(()=>{const panel=root.querySelector('.selected-shape-actions,.panelColumn,[aria-label="Selected shape actions"]');const b=panel?.querySelector('button:not([disabled]),input:not([disabled]),[tabindex="0"]');if(b){b.focus();return true;}return false;});
        default:fail("Unknown editor command.");
      }}
    function close(){cancelTabCommit();clearBranchDraft();ghostPreview?.close();ghostPreview=null;lens?.close();interactions?.close();lasso?.close();paper?.close();closed=true;activeCanvasTool=null;soloOutline=null;toolCameras.clear();routeHistory.clear();forgetTyping();interruptGlide();panOff.forEach(remove=>remove());picks.close();cancelOrganize();if(typeof off==="function")off();if(typeof offScroll==="function")offScroll();cancelAnimationFrame(changeRaf);cancelAnimationFrame(viewRaf);imageBindings.clear();nativeImageIds.clear();recentAliases.clear();}
    return {getScene,load,command,getView,focus,close,elements:()=>{active();return exportedElements(api.getSceneElements());}};
  }
  const api=Object.freeze({adapter,validateScene,translated,exportState,hasNativeContent});
  Object.defineProperty(globalThis,"RevEditorCore",{value:api,configurable:true});
})();
