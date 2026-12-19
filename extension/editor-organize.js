/* Draft native Excalidraw edits. The layout worker only ever sees rectangles,
 * stable IDs and graph incidence. Native text metrics and all edits stay here. */
(() => {
  "use strict";
  const SHAPES=new Set(["rectangle","ellipse","diamond"]), EPS=1e-5, MAX_SCENE=12000;
  const MAX_NODES=1536,MAX_EDGES=4608,MAX_OBSTACLES=6000;
  const idOk=id=>typeof id==="string"&&id.length>0&&id.length<=512&&!["__proto__","prototype","constructor"].includes(id);
  const n=Number.isFinite, near=(a,b)=>n(a)&&n(b)&&Math.abs(a-b)<EPS;
  const ordered=(a,b)=>a<b?-1:a>b?1:0, xy=p=>Array.isArray(p)&&p.length===2&&p.every(x=>n(x)&&Math.abs(x)<=1e9);
  const validBox=e=>e&&[e.x,e.y,e.width,e.height,e.angle??0].every(n)&&Math.abs(e.x)<=1e9&&Math.abs(e.y)<=1e9&&e.width>=0&&e.height>=0&&e.width<=1e7&&e.height<=1e7;
  const noGroup=e=>(e.groupIds==null||Array.isArray(e.groupIds)&&!e.groupIds.length)&&!e.frameId;
  const eqPoints=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((p,i)=>xy(p)&&near(p[0],b[i][0])&&near(p[1],b[i][1]));
  const same=(a,b)=>n(b)?near(a,b):Object.is(a,b);
  function stopped(reason){throw Error(reason);}
  const inkRetryClearance=Object.freeze([0,6,14,24]);
  function inkConflict(edge,box,label=false){const e=Error(label?
    "An arrow label needs more room. Move its endpoints farther apart and try again. Nothing was changed.":
    "An arrow’s drawn stroke or arrowhead would touch another item. Nothing was changed.");
    e.organizeInkConflict=true;e.arrowId=edge.id;e.obstacleId=box.id;throw e;}
  const pause=()=>new Promise(r=>setTimeout(r,0));
  function bounds(e){
    if(!validBox(e))stopped("An item has invalid bounds. Nothing was organized.");
    let loX=e.x,loY=e.y,w=e.width,h=e.height;
    if(Array.isArray(e.points)&&e.points.length){
      if(e.points.length>30000)stopped("An unrelated drawing is too detailed to measure safely. Try a separate board.");
      let ax=Infinity,ay=Infinity,bx=-Infinity,by=-Infinity;
      for(const p of e.points){if(!xy(p))stopped("A drawing contains invalid line points."); ax=Math.min(ax,p[0]);ay=Math.min(ay,p[1]);bx=Math.max(bx,p[0]);by=Math.max(by,p[1]);}
      loX+=ax;loY+=ay;w=bx-ax;h=by-ay;
    }
    const c=Math.abs(Math.cos(e.angle||0)),s=Math.abs(Math.sin(e.angle||0)),ow=Math.max(1,w*c+h*s),oh=Math.max(1,w*s+h*c);
    return {id:e.id,x:loX+(w-ow)/2,y:loY+(h-oh)/2,width:ow,height:oh};
  }
  function eligibleShape(e){return (SHAPES.has(e.type)&&e.arc==null||(e.type==="text"||e.type==="image")&&!e.containerId)&&validBox(e)&&e.width>EPS&&e.height>EPS&&near(e.angle||0,0);}
  function routeable(a){return a.type==="arrow"&&!a.locked&&noGroup(a)&&!a.elbowed&&!a.lastCommittedPoint&&validBox(a)&&!a.angle&&
    (a.fixedSegments==null||Array.isArray(a.fixedSegments)&&!a.fixedSegments.length)&&
    (a.boundElements==null||Array.isArray(a.boundElements)&&(!a.boundElements.length||a.boundElements.length===1&&a.boundElements[0]?.type==="text"&&idOk(a.boundElements[0].id)))&&
    (a.strokeWidth==null||n(a.strokeWidth)&&a.strokeWidth>=0&&a.strokeWidth<=1024)&&
    (a.roughness==null||n(a.roughness)&&a.roughness>=0&&a.roughness<=10)&&
    Array.isArray(a.points)&&a.points.length>=2&&a.points.length<=256&&a.points.every(xy)&&near(a.points[0][0],0)&&near(a.points[0][1],0)&&
    [a.startBinding,a.endBinding].every(b=>b&&idOk(b.elementId)&&
      (b.mode==null||b.mode==="orbit"||b.mode==="inside"&&xy(b.fixedPoint)&&b.fixedPoint.every(x=>x>=0&&x<=1))&&
      (b.mode==null&&b.fixedPoint==null||xy(b.fixedPoint)&&b.fixedPoint.every(x=>Math.abs(x)<=10))&&
      (b.gap==null||n(b.gap)&&b.gap>=0&&b.gap<=32));}
  function groupLocked(e,groups){return e.locked||!noGroup(e)||Object.hasOwn(groups||{},e.id)&&groups[e.id];}
  const inc=(m,k,v)=>{if(!k)return;let a=m.get(k);if(!a)m.set(k,a=[]);a.push(v);};
  // Arrow text has one owner and two reciprocal references: its native
  // containerId and the arrow's boundElements entry. Never infer a link.
  // Check *all* claims, including an extra reference from a third object.
  function bindingIndex(elements,locks={}){
    const all=new Map(),seen=new Set(),labs=new Map(),attached=new Map(),refs=new Map();
    for(const e of elements){
      // Patches are applied by ID to the native array, including tombstones.
      if(!idOk(e?.id)||seen.has(e.id))stopped("A drawing contains an invalid or repeated ID.");
      seen.add(e.id);if(e.isDeleted)continue;
      all.set(e.id,e);
      if(e.type==="text"&&e.containerId)inc(labs,e.containerId,e);
      if(e.type==="arrow"){
        inc(attached,e.startBinding?.elementId,e);
        if(e.startBinding?.elementId!==e.endBinding?.elementId)inc(attached,e.endBinding?.elementId,e);
      }
      if(Array.isArray(e.boundElements))for(const r of e.boundElements)if(r?.id)inc(refs,r.id,{owner:e.id,type:r.type});
    }
    function inspect(a){
      if(groupLocked(a,locks))return {reason:"locked"};
      const from=a.startBinding?.elementId,to=a.endBinding?.elementId,owners=refs.get(a.id)||[];
      if(!idOk(a.id)||!idOk(from)||!idOk(to)||owners.length!==(from===to?1:2)||
         ![from,to].every(id=>owners.some(r=>r.type==="arrow"&&r.owner===id)))return {reason:"binding"};
      if(!routeable(a))return {reason:"special"};
      const labels=labs.get(a.id)||[],ref=a.boundElements?.[0];
      if(!ref&&!labels.length)return {label:null};
      const t=labels[0],claims=refs.get(t?.id)||[];
      if(labels.length!==1||ref?.id!==t.id||claims.length!==1||claims[0].owner!==a.id||
         attached.has(t.id)||!Array.isArray(t.boundElements??[])||t.boundElements?.length)return {reason:"binding"};
      if(groupLocked(t,locks))return {reason:"locked"};
      // At exactly 0 or 1 Excalidraw masks the tip itself. We cannot
      // expose it without overriding the user's dragged fraction.
      if(!validBox(t)||t.angle||t.width<=0||t.height<=0||t.width>1e5||t.height>1e5||
         typeof t.text!=="string"||!t.text.length||t.originalText!=null&&typeof t.originalText!=="string"||
         t.fontSize!=null&&(!n(t.fontSize)||t.fontSize<=0)||
         t.labelPosition!=null&&(!n(t.labelPosition)||t.labelPosition<=0||t.labelPosition>=1))return {reason:"special"};
      return {label:t};
    }
    return {all,labs,attached,inspect};
  }
  // The editor derives a label's rendered position from the current path.
  // Stored text.x/y may still describe a previous drag. nativeBounds clones
  // the text; also use a fresh arrow identity to bypass the renderer's
  // separate path-length cache during a same-version geometry preview.
  function arrowLabelPosition(a,l){
    const native=globalThis.RevFitMetrics?.nativeBounds;
    if(native){
      const rect=native(l,new Map([[a.id,{...a}]]));
      if(!Array.isArray(rect)||rect.length!==4||!rect.every(n)||!near(rect[2]-rect[0],l.width)||!near(rect[3]-rect[1],l.height))
        stopped("Could not place an arrow label safely. Nothing was changed.");
      return {x:rect[0],y:rect[1]};
    }
    // Straight segments also work in renderers without the native helper.
    // A dragged label uses a fraction of the entire path. A legacy label
    // instead sits on the middle vertex, or halfway along the middle span.
    const pts=a.points,i=Math.floor(pts.length/2);
    if(a.roundness&&pts.length>2&&(l.labelPosition!=null||!(pts.length%2)))
      stopped("Native curve measurement is unavailable. Nothing was changed.");
    let p=pts.length%2?pts[i]:mid(pts[i-1],pts[i]);
    if(l.labelPosition!=null){
      const lengths=pts.slice(1).map(([x,y],j)=>Math.hypot(x-pts[j][0],y-pts[j][1]));
      let d=l.labelPosition*lengths.reduce((u,v)=>u+v,0);
      for(let j=0;j<lengths.length;j++){
        if(d<=lengths[j]||j===lengths.length-1){
          const f=lengths[j]?Math.min(1,d/lengths[j]):0;
          p=pts[j].map((v,k)=>v+(pts[j+1][k]-v)*f);break;
        }
        d-=lengths[j];
      }
    }
    return {x:a.x+p[0]-l.width/2,y:a.y+p[1]-l.height/2};
  }
  // Excalidraw redraws bound text from originalText on Undo/Redo. Arrow
  // labels use max(70% of the horizontal span, 11 em), *not* path length.
  // Reserve both the widest line and the height at the minimum width.
  // Keep the strings here in the editor, never in a worker graph.
  function wrapCaption(l,max){
    const m=globalThis.RevFitMetrics?.wrap?.(l,max);
    if(typeof m?.text!=="string"||!m.text.length||![m.width,m.height].every(v=>n(v)&&v>0&&v<=1e5))
      stopped("Could not measure an arrow label safely. Nothing was changed.");
    return {text:m.text,width:m.width,height:m.height};
  }
  function arrowLabelProfile(l){
    const min=11*l.fontSize,wide=wrapCaption(l,Infinity),narrow=wide.width<=min?wide:wrapCaption(l,min);
    return {min,wide,narrow,width:Math.max(wide.width,narrow.width),height:Math.max(wide.height,narrow.height)};
  }
  async function prepareArrowLabels(labels,doc,guard){
    const profiles=new Map(),pending=[];let total=0;
    for(const l of labels){
      if(!l.originalText||!l.fontSize)continue;
      // In a renderer without font access an unwrapped label already
      // within the minimum needs no reflow. In an editor also remeasure
      // short imported labels whose saved dimensions may be stale.
      if(!doc?.fonts&&l.text===l.originalText&&l.width<=11*l.fontSize)continue;
      total+=l.originalText.length;
      if(total>450000||l.originalText.length>32768)stopped("Too much arrow label text to measure safely. Nothing was changed.");
      pending.push(l);
    }
    if(!pending.length)return profiles;
    let t=performance.now();
    for(let pass=0;pass<2;pass++){
      const measure=doc?.fonts?globalThis.RevEditorFit.makeMeasurer(doc):null;
      for(const l of pending){
        if(profiles.has(l.id))continue;
        if(performance.now()-t>10){await pause();guard();t=performance.now();}
        if(measure)try{measure(l,l.originalText);}catch(err){
          if(!pass&&err.fitReason==="fontLoading")continue;
          stopped("An arrow label font is not ready. Nothing was changed. Try again once it has loaded.");
        }
        profiles.set(l.id,arrowLabelProfile(l));
      }
      if(profiles.size===pending.length)break;
      await measure.waitForFonts();guard();
    }
    return profiles;
  }
  function projectArrowLabel(a,l,profile){
    if(!profile)return arrowLabelPosition(a,l);
    const max=Math.max(.7*a.width,profile.min);
    const size=max>=profile.wide.width?profile.wide:max===profile.min?profile.narrow:wrapCaption(l,max);
    if(size.width>max+EPS)stopped("An arrow label is too wide for its connector. Nothing was changed.");
    return {...size,...arrowLabelPosition(a,{...l,...size})};
  }
  function* inventorySteps(elements,selection,locks){
    if(!Array.isArray(elements)||elements.length>MAX_SCENE)stopped("This board is too large to organize safely.");
    const {all,labs,attached,inspect}=bindingIndex(elements,locks);
    const nodes=new Map(),adj=new Map(),arrs=new Map();
    for(const e of all.values()){
      // Images are rectangular arrow targets, never text containers. A loose
      // picture stays a fixed obstacle even in a Select All packing request.
      if(eligibleShape(e)&&(e.type!=="image"||attached.has(e.id)&&!labs.has(e.id)))nodes.set(e.id,e);
      if(e.type==="arrow")arrs.set(e.id,e);
    }
    // Only explicit native bindings define conceptual links. Visual proximity
    // is not consent to attach an annotation or invent semantic relationships.
    for(const a of arrs.values()){const l=a.startBinding?.elementId,r=a.endBinding?.elementId;if(nodes.has(l)&&nodes.has(r)){inc(adj,l,r);if(l!==r)inc(adj,r,l);}}
    const selected=selection.length>0,chosen=new Set(selection),scope=new Set(),anchorOnly=new Set();
    // Native selection is the authorization boundary. A label by itself is not
    // permission to move its unselected parent, and an arrow can be rerouted
    // between fixed anchors without nudging its two unselected endpoints.
    if(selected){
      for(const id of chosen)if(nodes.has(id))scope.add(id);
      for(const id of chosen){const a=arrs.get(id);if(!a||inspect(a).reason)continue;
        const ends=[a.startBinding.elementId,a.endBinding.elementId];
        if(!ends.every(k=>nodes.has(k)))continue;
        for(const k of ends)if(!chosen.has(k)){scope.add(k);anchorOnly.add(k);}
      }
    }else for(const id of adj.keys())scope.add(id);
    if(scope.size>MAX_NODES)stopped("Organize handles at most 1,536 nodes at once. Select a smaller area.");
    const pinned=new Set(anchorOnly),labels=new Map(),edges=new Map(),edgeLabels=new Map(),preserve=new Map(),foreignLabels=new Set();
    function pin(id){if(scope.has(id))pinned.add(id);}
    let checked=0;
    for(const id of scope){
      if((++checked&63)===0)yield;
      const e=nodes.get(id), ls=labs.get(id)||[], refs=e.boundElements??[];
      if(groupLocked(e,locks)||!Array.isArray(refs))pin(id);
      const actualRefs=new Set(ls.map(t=>t.id).concat((attached.get(id)||[]).map(a=>a.id)));
      if(!Array.isArray(refs)||actualRefs.size!==refs.length||new Set(refs.map(x=>x?.id)).size!==refs.length||
         refs.some(x=>!x||!actualRefs.has(x.id)||(x.type!=="arrow"&&x.type!=="text")||all.get(x.id)?.type!==x.type))pin(id);
      if(ls.length>1){pin(id);for(const l of ls)foreignLabels.add(l.id);}
      else if(ls.length===1){const l=ls[0];labels.set(id,l);
        if(groupLocked(l,locks)||!validBox(l)||!near(l.angle||0,0)||!n(l.fontSize)||l.fontSize<=0||
           !Array.isArray(l.boundElements??[])||(l.boundElements??[]).length)pin(id);}
    }
    for(const e of arrs.values()){
      if((++checked&63)===0)yield;
      const a=e.startBinding?.elementId,b=e.endBinding?.elementId;
      if(!scope.has(a)&&!scope.has(b))continue;
      const link=inspect(e);
      if(!nodes.has(a)||!nodes.has(b)||link.reason){pin(a);pin(b);continue;}
      if(link.label)edgeLabels.set(e.id,link.label);
      if(!selected||chosen.has(e.id)){if(scope.has(a)&&scope.has(b))edges.set(e.id,e);continue;}
      // A connector outside the selection keeps every interior waypoint and
      // its untouched endpoint binding. A native orbit tip may follow the
      // new direction of a straight ray. The induced graph still supplies
      // incidence to the solver, never unselected external nodes.
      const ma=scope.has(a)&&!anchorOnly.has(a),mb=scope.has(b)&&!anchorOnly.has(b);
      if(!ma&&!mb)continue;
      if(![e.startBinding,e.endBinding].every(b=>xy(b.fixedPoint))){pin(a);pin(b);continue;}
      preserve.set(e.id,e);if(scope.has(a)&&scope.has(b))edges.set(e.id,e);
    }
    if(new Set([...edges.keys(),...preserve.keys()]).size>MAX_EDGES)stopped("Organize supports up to 4,608 connected arrows at once.");
    let blankReason=null;
    if(!scope.size)blankReason=selected?"Select the shapes or arrows you want to organize. A bound label alone does not move its box.":"There are no shapes joined by bound arrows to organize.";
    else if([...scope].every(id=>pinned.has(id))&&!(selected&&[...edges.keys()].some(id=>chosen.has(id))))blankReason="No movable map nodes. Locked items, groups, frames and unsupported connectors were left unchanged.";
    if(blankReason)return {empty:true,message:blankReason};
    const labelIds=new Set([...labels.values()].map(t=>t.id));
    for(const [id,t] of edgeLabels)if(edges.has(id)||preserve.has(id))labelIds.add(t.id);
    const obstacles=[];
    // A native box/arrow and its text are separate editor records. On a
    // very large board an unrelated labelled item can occupy one conservative
    // worker obstacle. Final ink verification still uses each actual record.
    const compact=all.size>MAX_OBSTACLES?new Map():null;
    for(const e of all.values()){
      if(scope.has(e.id)||edges.has(e.id)||preserve.has(e.id)||labelIds.has(e.id)&&!foreignLabels.has(e.id))continue;
      // Treat unrelated annotations/lines/media as fixed geometry. Never write
      // even an internal version increment to them, or to locked map nodes.
      let key=e.id;
      const owner=compact&&e.type==="text"&&all.get(e.containerId);
      if(owner&&(owner.type==="arrow"||SHAPES.has(owner.type))&&!scope.has(owner.id)&&!edges.has(owner.id)&&
         !preserve.has(owner.id)&&Array.isArray(owner.boundElements)&&owner.boundElements.some(r=>r?.id===e.id&&r.type==="text"))
        key=owner.id;
      const previous=compact?.get(key),box=inkBox(e,all);
      if(previous!=null)obstacles[previous]=union(obstacles[previous],box);
      else{
        if(obstacles.length>=MAX_OBSTACLES)stopped("This board has more than 6,000 unrelated items. Organize on a smaller board.");
        compact?.set(key,obstacles.length);obstacles.push({...box,id:key});
      }
      if((++checked&31)===0)yield;
    }
    // Prefer anchoring the selected hub with the most outside connections.
    const externalDegree=new Map(),boundaryCaptions=[];
    for(const [id,a] of preserve)if(!edges.has(id)){
      const key=scope.has(a.startBinding.elementId)?a.startBinding.elementId:a.endBinding.elementId;
      externalDegree.set(key,(externalDegree.get(key)||0)+1);
      const l=edgeLabels.get(id);
      if(l&&scope.size>1)boundaryCaptions.push({key,a,l});
      if((++checked&31)===0)yield;
    }
    // A moving caption's old position is not a wall. Feeding it back to
    // the worker can shift the same branch on every Organize. Keep fixed
    // bends and pinned tips. A single boundary hub can also reserve its
    // distant captions, outside even the worker's widest retry node gap.
    // verifyRoutes checks every final caption after endpoint projection.
    const hubGap=38+2*inkRetryClearance.at(-1);
    for(const {key,a,l} of boundaryCaptions){
      if(obstacles.length>=MAX_OBSTACLES)break;
      if((++checked&31)===0)yield;
      const fixedBend=l.labelPosition==null&&a.points.length>2&&(!a.roundness||a.points.length%2);
      if(pinned.has(key)||fixedBend)obstacles.push(inkBox(l,all));
      else if(externalDegree.size===1&&!labels.has(key)){
        const box=inkBox(l,all);
        if(!touches(box,inflate(nodes.get(key),hubGap)))obstacles.push(box);
      }
    }
    return {ids:[...scope].sort(ordered),nodes,labels,edges,edgeLabels,preserve,pinned,selected,anchorOnly,obstacles,externalDegree,all};
  }
  function runSync(steps){let s;do{s=steps.next();}while(!s.done);return s.value;}
  async function runAsync(steps,guard){
    let t=performance.now();
    for(let s=steps.next();;s=steps.next()){
      if(s.done){guard();return s.value;}
      if(performance.now()-t>10){await pause();guard();t=performance.now();}
    }
  }
  function inventory(elements,selection,locks){return runSync(inventorySteps(elements,selection,locks));}
  async function prepare(elements,selection,options,locks,doc,guard=()=>{}){
    const m=await runAsync(inventorySteps(elements,selection,locks),guard);if(m.empty)return m;
    const fit=globalThis.RevEditorFit;if(!fit)stopped("Native label measurement is unavailable.");
    const opts=fit.settings(options), bases=new Map(),fitLabels=new Map(),fitSkips=[];
    let used=0;for(const id of m.ids){const l=m.labels.get(id);if(l&&!m.pinned.has(id)){used+=typeof l.originalText==="string"?l.originalText.length:0;}}
    if(used>450000)stopped("Too much label text to measure in one operation. Nothing was changed.");
    let work=performance.now();
    async function measure(retry){
      const meas=fit.makeMeasurer(doc);bases.clear();fitLabels.clear();fitSkips.length=0;
      for(const id of m.ids){
        if(performance.now()-work>12){await pause();guard();work=performance.now();}
        const e=m.nodes.get(id),l=m.labels.get(id);
        let shape=e,label=l;
        if(l&&!m.pinned.has(id)){
          // Project a single validated native binding into the standalone Fit
          // geometry planner. The whole graph router owns arrow paths below.
          const projected={...e,boundElements:[{id:l.id,type:"text"}]};
          const r=fit.plan([projected,l],[id],opts,meas,{});
          if(r.result.skipped){fitSkips.push(id);if(retry&&r.result.reasons.fontLoading)stopped("A label font is still loading. Nothing was changed. Try Organize again once it has loaded.");}
          if(r.patches.has(id))shape={...e,...r.patches.get(id)};
          if(r.patches.has(l.id))label={...l,...r.patches.get(l.id)};
        }
        bases.set(id,shape);if(label)fitLabels.set(id,label);
      }
      if(!retry){const wait=meas.waitForFonts();if(wait){await wait;guard();await measure(true);}}
    }
    await measure(false);guard();
    const movingLabels=[];
    for(const [id,l] of m.edgeLabels)if(m.edges.has(id)||m.preserve.has(id))movingLabels.push(l);
    const arrowLabels=await prepareArrowLabels(movingLabels,doc,guard);guard();
    // The bundled editor's orbit projection uses getBindingGap(target).
    // The worker only needs ink extents, never any label's text or style data.
    const gap=b=>b.mode==="inside"?0:globalThis.RevFitMetrics?.canonicalRoute?
      Math.min(32,5+(bases.get(b.elementId).strokeWidth??1)/2):b.gap??4;
    function describe(a){
      const l=m.edgeLabels.get(a.id),size=l&&(arrowLabels.get(l.id)||l),s=a.startBinding,t=a.endBinding;
      return {id:a.id,source:s.elementId,target:t.elementId,strokeWidth:a.strokeWidth??1,roughness:a.roughness??0,
        startGap:gap(s),endGap:gap(t),startHead:a.startArrowhead!=null,endHead:a.endArrowhead!==null,rounded:!!a.roundness,
        label:l?{width:size.width,height:size.height,...(l.labelPosition==null?{}:{position:l.labelPosition})}:null,
        ...(s.mode==="inside"?{startPort:[...s.fixedPoint]}:{}),...(t.mode==="inside"?{endPort:[...t.fixedPoint]}:{})};
    }
    const graph={packSelected:m.selected,nodes:m.ids.map(id=>{
        const e=bases.get(id),l=fitLabels.get(id);
        return {id,x:e.x,y:e.y,width:e.width,height:e.height,type:e.type,strokeWidth:e.strokeWidth??1,roughness:e.roughness??0,
          fontSize:l?.fontSize??(e.type==="text"?e.fontSize:16),locked:m.pinned.has(id),
          ...(m.externalDegree.has(id)?{externalDegree:m.externalDegree.get(id)}:{})};
      }),
      edges:[...m.edges.values()].sort((a,b)=>ordered(a.id,b.id)).map(describe),
      obstacles:m.obstacles.sort((a,b)=>ordered(a.id,b.id))};
    return {graph,m,bases,fitLabels,arrowLabels,fitSkips:fitSkips.length};
  }
  // A local layout maintains the tips of unselected wires *after* the
  // worker routes its graph. Its clear route may have used a different
  // side of the fixed neighbor, or moved a box onto a manual waypoint.
  // Check the real path against both owners, which the ordinary unrelated-
  // obstacle test must exempt. These owners are all unrotated.
  function blockedPort(){
    stopped("A fixed arrow would cross its own shape or switch sides. Include the arrow in your selection and try again. Nothing was changed.");
  }
  function preservedLegGuard(a,map,ink=false){
    const bodies=new Map(),last=a.points.length-1;
    const point=i=>[a.x+a.points[i][0],a.y+a.points[i][1]];
    for(const [binding,i] of [[a.startBinding,0],[a.endBinding,last]]){
      const e=map.get(binding.elementId);
      if(!e||!eligibleShape(e))stopped("A fixed arrow has an invalid endpoint. Nothing was changed.");
      if(!bodies.has(e.id)){
        // Inset slightly to admit a zero-gap tip and native sketch jitter.
        const half=Math.min(e.width,e.height)/2,d=Math.min(half/10,ink?1+(a.roughness||0):.05);
        const rx=e.width/2-d,ry=e.height/2-d,cx=e.x+e.width/2,cy=e.y+e.height/2;
        const core={x:e.x+d,y:e.y+d,width:2*rx,height:2*ry};
        const radius=e.type==="rectangle"&&e.roundness?Math.max(0,Math.min(
          half/2,e.roundness.type===3?e.roundness.value??32:half/2)-d):0;
        // A hull box misses a convex symmetric body exactly when the
        // closest point of the box to its center lies outside the body.
        if(e.type==="ellipse"||e.type==="diamond"||radius)core.misses=h=>{
          const x=Math.max(0,h.x-cx,cx-h.x-h.width),y=Math.max(0,h.y-cy,cy-h.y-h.height);
          if(e.type==="ellipse")return Math.hypot(x/rx,y/ry)>1;
          if(e.type==="diamond")return x/rx+y/ry>1;
          return Math.hypot(Math.max(0,x-rx+radius),Math.max(0,y-ry+radius))>radius;
        };
        bodies.set(e.id,{core});
      }
      if(binding.mode==="inside"){
        // Keep the original fraction. The native editor nudges exact
        // midpoints from .5 to .5001 when resolving a fixed point.
        const p=point(i),[x,y]=binding.fixedPoint;
        if(Math.abs(p[0]-e.x-e.width*x)>EPS+e.width*.00021||
           Math.abs(p[1]-e.y-e.height*y)>EPS+e.height*.00021)
          stopped("A fixed interior anchor would move. Nothing was changed.");
        bodies.get(e.id)[i===0?"start":"end"]=p;
      }
    }
    const atTip=(p,t)=>Math.hypot(p[0]-t[0],p[1]-t[1])<=.5+4*(a.roughness||0);
    return (leg,i)=>{
      for(const {core,start,end} of bodies.values()){
        // Only the leg attached to an intentional inside port can enter
        // its owner. It must escape before the next waypoint.
        const leaves=start&&(ink?atTip(leg[0],start):i===1);
        const enters=end&&(ink?atTip(leg.at(-1),end):i===last);
        if(leaves||enters){
          const other=leaves?leg.at(-1):leg[0];
          if(!(leaves&&enters)&&!curveHits([other,other],core,0))continue;
        }else if(!curveHits(leg,core,0))continue;
        blockedPort();
      }
    };
  }
  function* finishSteps(plan,result){
    if(!result?.ok)stopped(typeof result?.reason==="string"?result.reason:"The layout could not be completed safely.");
    const {m,graph,bases,fitLabels}=plan,pos=new Map(),routes=new Map();
    if(!Array.isArray(result.positions)||result.positions.length!==graph.nodes.length||!Array.isArray(result.routes)||result.routes.length!==graph.edges.length)stopped("The layout result was incomplete; no changes were made.");
    for(const p of result.positions){const e=bases.get(p?.id);if(!e||pos.has(p.id)||!validBox(p)||!near(p.width,e.width)||!near(p.height,e.height)||
      m.pinned.has(p.id)&&(!near(p.x,e.x)||!near(p.y,e.y)))stopped("The layout returned invalid or moved fixed geometry.");pos.set(p.id,p);}
    for(const r of result.routes){if(!m.edges.has(r?.id)||routes.has(r.id)||!Array.isArray(r.points)||r.points.length<2||r.points.length>256||!r.points.every(xy))stopped("The router returned an invalid connector.");routes.set(r.id,r.points);}
    const patches=new Map();let moved=0,rerouted=0,fitCount=0;
    function put(e,delta){if(Object.keys(delta).some(k=>k==="points"?!eqPoints(e.points,delta.points):k==="startBinding"||k==="endBinding"?delta[k]!==e[k]:!same(e[k],delta[k])))patches.set(e.id,delta);}
    for(const id of m.ids){
      if(m.pinned.has(id))continue;
      const e=m.nodes.get(id),base=bases.get(id),p=pos.get(id),l=m.labels.get(id);
      if(!near(e.x+e.width/2,p.x+p.width/2)||!near(e.y+e.height/2,p.y+p.height/2))moved++;
      if(!near(e.width,p.width)||!near(e.height,p.height))fitCount++;
      // Route against the displayed crop, not the underlying file. Do not
      // write back even round-off differences to its native dimensions.
      put(e,e.type==="image"?{x:p.x,y:p.y}:{x:p.x,y:p.y,width:p.width,height:p.height});
      if(l){const t=fitLabels.get(id);put(l,{x:t.x+(p.x-base.x),y:t.y+(p.y-base.y),width:t.width,height:t.height,text:t.text});}
    }
    function endpoint(b,points,posIndex,e){
      const p=points[posIndex],q=points[posIndex===0?1:points.length-2];
      const x=(p[0]-e.x)/e.width,y=(p[1]-e.y)/e.height;
      if(b.mode==="inside"){if(Math.abs(x-b.fixedPoint[0])>0.002||Math.abs(y-b.fixedPoint[1])>0.002)stopped("An interior connector would move from its fixed anchor.");return [p,b];}
      if(x < -0.005||x > 1.005||y < -0.005||y > 1.005)stopped("A routed connector endpoint missed its shape.");
      const fp=[Math.min(1,Math.max(0,x)),Math.min(1,Math.max(0,y))],dx=q[0]-p[0],dy=q[1]-p[1],d=Math.hypot(dx,dy);
      // Keep the source's gap rather than attaching the arrowhead at the
      // exact border. Cap to a third of the first segment on very short links.
      const gap=Math.min(b.gap??4,d/3),point=d>EPS?[p[0]+gap*dx/d,p[1]+gap*dy/d]:p;
      const binding=xy(b.fixedPoint)&&near(b.fixedPoint[0],fp[0])&&near(b.fixedPoint[1],fp[1])?b:{...b,fixedPoint:fp};
      return [point,binding];
    }
    const nativeMap=new Map(m.all);
    for(const [id,d] of patches)nativeMap.set(id,{...nativeMap.get(id),...d});
    function putRoute(a,delta,managed){
      if(!validBox({...a,...delta})||!Array.isArray(delta.points)||delta.points.length<2||delta.points.length>256||
         !delta.points.every(xy)||!near(delta.points[0][0],0)||!near(delta.points[0][1],0)||
         delta.points.some((p,i)=>i&&Math.hypot(p[0]-delta.points[i-1][0],p[1]-delta.points[i-1][1])<=EPS))
        stopped("A connector collapsed or has invalid coordinates. Nothing was changed.");
      put(a,delta);
      const patch=patches.get(a.id),candidate=patch?{...a,...patch}:a,l=m.edgeLabels.get(a.id);
      if(patch&&managed){
        const meta=stampRoute(candidate);
        if(meta!==a.customData)patch.customData=meta;
      }
      if(l)put(l,projectArrowLabel(candidate,l,plan.arrowLabels.get(l.id)));
      if(patch||l&&patches.has(l.id))rerouted++;
    }
    let checked=0;
    for(const [id,a] of m.edges){
      if((checked++&7)===0)yield;
      if(m.preserve.has(id))continue;
      const pts=routes.get(id).map(p=>p.slice()),ns=pos.get(a.startBinding.elementId),ne=pos.get(a.endBinding.elementId);
      const [first,sb]=endpoint(a.startBinding,pts,0,ns),[last,eb]=endpoint(a.endBinding,pts,pts.length-1,ne);
      pts[0]=first;pts[pts.length-1]=last;
      const seen=[];for(const p of pts)if(!seen.length||Math.hypot(p[0]-seen.at(-1)[0],p[1]-seen.at(-1)[1])>EPS)seen.push(p);
      if(seen.length<2)stopped("A connector collapsed to a point; no changes were made.");
      const [x,y]=seen[0],relative=seen.map(p=>[p[0]-x,p[1]-y]),xs=relative.map(p=>p[0]),ys=relative.map(p=>p[1]);
      let delta={x,y,width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys),points:relative,startBinding:sb,endBinding:eb};
      if(globalThis.RevFitMetrics?.canonicalRoute){
        const candidate={...a,...delta};nativeMap.set(id,candidate);
        delta={...delta,...globalThis.RevFitMetrics.canonicalRoute(candidate,nativeMap)};
      }
      putRoute(a,delta,true);
    }
    for(const [id,a] of m.preserve){
      if((checked++&7)===0)yield;
      const getEnd=b=>{const original=m.nodes.get(b.elementId),after=nativeMap.get(b.elementId);
        return {e:after,moved:!!patches.get(b.elementId)&&["x","y","width","height"].some(k=>!near(original[k],after[k]))};};
      const A=getEnd(a.startBinding),B=getEnd(a.endBinding);
      if(!A.moved&&!B.moved)continue;
      const world=a.points.map(([x,y])=>[a.x+x,a.y+y]),last=world.length-1,ctr=e=>[e.x+e.width/2,e.y+e.height/2];
      const adjust=(end,bind,idx)=>{
        if(!end.moved)return [world[idx],bind];
        const e=end.e,cp=ctr(e),op=idx===0?B:A,adj=last===1?ctr(op.e):world[idx===0?1:last-1];
        const vx=adj[0]-cp[0],vy=adj[1]-cp[1],rx=e.width/2,ry=e.height/2;
        const u=vx/rx,v=vy/ry,s=e.type==="ellipse"?Math.hypot(u,v):e.type==="diamond"?Math.abs(u)+Math.abs(v):Math.max(Math.abs(u),Math.abs(v));
        const port=bind.mode==="inside"||s<EPS?bind.fixedPoint:[Math.max(0,Math.min(1,.5+u/(2*s))),Math.max(0,Math.min(1,.5+v/(2*s)))];
        const tip=[e.x+e.width*port[0],e.y+e.height*port[1]],d=Math.hypot(adj[0]-tip[0],adj[1]-tip[1]);
        if(bind.mode!=="inside"&&d>EPS){const gap=Math.min(bind.gap??4,d/3);tip[0]+=gap*(adj[0]-tip[0])/d;tip[1]+=gap*(adj[1]-tip[1])/d;}
        return [tip,near(port[0],bind.fixedPoint[0])&&near(port[1],bind.fixedPoint[1])?bind:{...bind,fixedPoint:port}];
      };
      const direct=last===1&&routes.get(id)?.length===2&&!m.pinned.has(a.startBinding.elementId)&&!m.pinned.has(a.endBinding.elementId)?routes.get(id):null;
      // Both selected endpoints may adopt the worker's clear straight ray.
      // Moving two tips is still only endpoint maintenance; never add a
      // bend to an unselected connector, even if the solver proposed one.
      const [start,sb]=direct?endpoint(a.startBinding,direct,0,A.e):adjust(A,a.startBinding,0),
        [end,eb]=direct?endpoint(a.endBinding,direct,1,B.e):adjust(B,a.endBinding,last);
      world[0]=start;world[last]=end;
      const [x,y]=start,points=world.map(p=>[p[0]-x,p[1]-y]),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      let d={x,y,points,width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys),startBinding:sb,endBinding:eb};
      if(globalThis.RevFitMetrics?.canonicalRoute){
        // Native Redo resolves both orbit tips of a straight arrow using
        // its new direction. Do that now so we check and save the same
        // gap, caption and ink. A manual bend isolates the opposite tip.
        const fields=last===1?undefined:[...(A.moved?["startBinding"]:[]),...(B.moved?["endBinding"]:[])];
        d={...d,...globalThis.RevFitMetrics.canonicalRoute({...a,...d},nativeMap,fields)};
      }
      if(!d.points.every(xy)||d.points.length!==a.points.length||d.points.slice(1,-1).some((p,i)=>!near(d.x+p[0],world[i+1][0])||!near(d.y+p[1],world[i+1][1])))stopped("A connector would lose a manual bend. Nothing was changed.");
      putRoute(a,d,isManagedRoute(a));
      const check=preservedLegGuard({...a,...d},nativeMap);
      const p=j=>[d.x+d.points[j][0],d.y+d.points[j][1]];
      if(last===1&&A.moved!==B.moved){
        // Resolving the native gap must not disguise a back-face ray.
        // Check the old port too, and prohibit swinging to the opposite
        // half of its owner (measure in the owner's normalized coordinates).
        const i=A.moved?1:0,owner=A.moved?B.e:A.e,tip=p(i),old=world[i];
        if(Math.hypot(tip[0]-old[0],tip[1]-old[1])>EPS){
          check(i===1?[p(0),old]:[old,p(1)],1);
          const [cx,cy]=ctr(owner);
          if((old[0]-cx)*(tip[0]-cx)/owner.width**2+
             (old[1]-cy)*(tip[1]-cy)/owner.height**2 < -EPS)blockedPort();
        }
      }
      for(let i=1;i<d.points.length;i++)check([p(i-1),p(i)],i);
    }
    const warnings=(Array.isArray(result.warnings)?result.warnings:[]).filter(w=>typeof w==="string").slice(0,4);
    return {patches,result:{changed:patches.size,moved,rerouted,fit:fitCount,pinned:m.pinned.size-m.anchorOnly.size,unfitted:plan.fitSkips,warnings}};
  }
  function finish(plan,result){return runSync(finishSteps(plan,result));}
  async function finishAsync(plan,result,guard=()=>{}){
    const next=await runAsync(finishSteps(plan,result),guard),{m}=plan;
    // A prior native-ink retry can produce wider corridors than the worker's
    // first attempt on a second press. If it retained every node, do not
    // trade one fully verified set of managed wires for another. An explicit
    // selection, manual edit, fit, stale text or changed binding opts out.
    const components=result.metrics?.components,canonical=globalThis.RevFitMetrics?.canonicalRoute;
    if(!canonical||m.selected||!next.patches.size||plan.fitSkips||!Array.isArray(components)||
       !components.length||!components.every(c=>c?.solver==="retain-clear-map"))return next;
    for(const id of next.patches.keys()){
      const owner=m.all.get(id)?.containerId;
      if(!m.edges.has(id)&&(!next.patches.has(owner)||m.edgeLabels.get(owner)?.id!==id))return next;
    }
    let t=performance.now();
    for(const a of m.edges.values()){
      if(!isManagedRoute(a))return next;
      const l=m.edgeLabels.get(a.id);
      if(l){const at=projectArrowLabel(a,l,plan.arrowLabels.get(l.id));if(Object.keys(at).some(k=>!same(l[k],at[k])))return next;}
      const d=canonical(a,m.all);
      if(!["x","y","width","height"].every(k=>near(d[k],a[k]))||!eqPoints(a.points,d.points))return next;
      if(performance.now()-t>10){await pause();guard();t=performance.now();}
    }
    try{
      await verifyRoutes([...m.all.values()],new Map(),m.edges.keys(),guard,[],{includeUnpatchedManaged:false});
    }catch(err){if(err.organizeInkConflict)return next;throw err;}
    guard(true);
    return {patches:new Map(),result:{...next.result,changed:0,rerouted:0,warnings:[]}};
  }
  const marker="revampedMindMapRouteV1", own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  // A provenance hint, not an authority check. Every use also validates the
  // native bindings, geometry, locks and actual rendered paths independently.
  const scalar=v=>n(v)?Math.round(v*1e5)/1e5:v??null;
  function signature(e){
    if(!Array.isArray(e?.points)||e.points.length<2||e.points.length>256||!e.points.every(xy))return null;
    const key=b=>[b?.elementId??null,b?.mode??"orbit",scalar(b?.gap),scalar(b?.focus),...(Array.isArray(b?.fixedPoint)?b.fixedPoint.map(scalar):[])];
    const s=JSON.stringify([e.id,e.type,scalar(e.x),scalar(e.y),scalar(e.angle??0),scalar(e.strokeWidth),scalar(e.roughness),e.strokeStyle??null,e.roundness?.type??null,scalar(e.roundness?.value),e.startArrowhead??null,e.endArrowhead??"arrow",e.points.map(p=>p.map(scalar)),key(e.startBinding),key(e.endBinding),
      ...(e.boundElements?.length?[e.boundElements[0]?.id]:[])]);
    let a=2166136261,b=5381;for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),16777619);b=Math.imul(b,33)^s.charCodeAt(i);}
    return "r1:"+[(a>>>0),(b>>>0)].map(x=>x.toString(16).padStart(8,"0")).join("");
  }
  function hasManagedRoute(e){return typeof e?.customData?.[marker]==="string"&&/^r1:[0-9a-f]{16}$/.test(e.customData[marker]);}
  function isManagedRoute(e){return hasManagedRoute(e)&&routeable(e)&&signature(e)===e.customData[marker];}
  function stampRoute(e){
    const old=e.customData;if(old!=null&&(typeof old!=="object"||Array.isArray(old)||own(old,marker)&&!hasManagedRoute(e)))return old;
    const sig=signature(e);if(!sig||old?.[marker]===sig)return old;
    return {...old,[marker]:sig};
  }
  const inflate=(b,d)=>({id:b.id,x:b.x-d,y:b.y-d,width:b.width+d*2,height:b.height+d*2});
  const touches=(a,b)=>a.x<=b.x+b.width&&b.x<=a.x+a.width&&a.y<=b.y+b.height&&b.y<=a.y+a.height;
  const union=(a,b)=>{const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);return {id:a.id,x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y};};
  function inkPad(e){const stroke=n(e.strokeWidth)?Math.max(0,e.strokeWidth):1,rough=n(e.roughness)?Math.max(0,e.roughness):0;
    if(stroke>1024||rough>10)stopped("This drawing has a stroke too large to verify. Nothing was changed.");
    return e.type==="text"||e.type==="image"?1:e.type==="freedraw"?Math.max(3,stroke*8+4):1.6+stroke*.5+rough*2.5;}
  // Excalidraw clips the shaft to a hole five scene units wider than the
  // text on each side. Protect that whole area, including around arrowheads.
  const labelPadding=5;
  function labelTipsClear(a,box){
    const clear=([u,v],head)=>{
      const x=a.x+u,y=a.y+v;
      const d=Math.hypot(Math.max(0,box.x-x,x-box.x-box.width),Math.max(0,box.y-y,y-box.y-box.height));
      return d>=(head==="arrow"?25:head?16:10)+(a.strokeWidth??1)/2;
    };
    return clear(a.points[0],a.startArrowhead)&&clear(a.points.at(-1),a.endArrowhead===undefined?"arrow":a.endArrowhead);
  }
  const measurableWire=a=>Array.isArray(a.points)&&a.points.length>=2&&a.points.length<=256&&a.points.every(xy);
  // For an uneditable foreign wire only, protect a superset of its possible
  // ink. Include the extent in either direction from its first point, even
  // if the imported points are incomplete. Never apply this to an edit.
  function wireEnvelope(a){
    if(!validBox(a)||a.points?.length>30000)stopped("Could not measure a fixed connector safely.");
    let w=a.width,h=a.height;
    if(Array.isArray(a.points))for(const p of a.points){
      if(n(p?.[0]))w=Math.max(w,Math.abs(p[0]));
      if(n(p?.[1]))h=Math.max(h,Math.abs(p[1]));
    }
    // Include native bowing (proportional to segment length), curved
    // controls, both marker sets, rough passes and the full stroke radius.
    const d=(a.angle?3:a.roundness?2:.25)*Math.hypot(w,h);
    return inflate({id:a.id,x:a.x-w,y:a.y-h,width:2*w,height:2*h},d+80+3*inkPad(a));
  }
  function arrowTextBox(a,l,editing=false){
    const native=globalThis.RevFitMetrics?.nativeBounds;
    const r=bounds(l);
    if(editing)return inflate({...r,...arrowLabelPosition(a,l)},labelPadding);
    // Native text.x/y can be stale by an entire drag. If a damaged,
    // protected or unsupported link cannot be measured, reserve its full
    // span for the caption instead of failing a distant valid selection.
    if(!a.points||a.points.length<2)return inflate(r,labelPadding);
    if(measurableWire(a)&&validBox(a)&&(l.labelPosition==null||n(l.labelPosition))){
      try{
        if(!a.angle&&!l.angle)return inflate({...r,...arrowLabelPosition(a,l)},labelPadding);
        const rect=native?.(l,new Map([[a.id,{...a}]]));
        if(Array.isArray(rect)&&rect.length===4&&rect.every(n)&&rect[0]<=rect[2]&&rect[1]<=rect[3])
          return inflate({id:l.id,x:rect[0],y:rect[1],width:rect[2]-rect[0],height:rect[3]-rect[1]},labelPadding);
      }catch{/* Fall back to the owner's envelope, never stale text coordinates. */}
    }
    return inflate({...wireEnvelope(a),id:l.id},Math.hypot(l.width,l.height)/2+labelPadding);
  }
  function inkBox(e,map,editing=false){
    const owner=e.type==="text"&&map.get(e.containerId);
    if(owner?.type==="arrow")return arrowTextBox(owner,e,editing);
    if(e.type==="arrow"&&!measurableWire(e))return wireEnvelope(e);
    let r=bounds(e);const native=globalThis.RevFitMetrics?.nativeBounds;
    if(native){
      // The caption is already measured separately, including its mask.
      const a=native(e.type==="arrow"?{...e,boundElements:null}:e,map);
      if(!Array.isArray(a)||a.length!==4||!a.every(n))stopped("Could not measure a fixed drawing safely.");
      r=union(r,{id:e.id,x:a[0],y:a[1],width:a[2]-a[0],height:a[3]-a[1]});
    }
    return inflate(r,inkPad(e));
  }
  const fromXY=(l,t,r,b)=>({x:l,y:t,width:r-l,height:b-t});
  function hull(points){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);return fromXY(Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys));}
  const mid=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];
  // Every Bézier lies in the convex hull of its controls. Recursive boxes
  // are conservative, unlike sampling points that can jump over a thin item.
  function curveHits(pts,box,depth){
    const h=hull(pts);if(!touches(h,box)||box.misses?.(h))return false;
    if(depth>=12||Math.max(h.width,h.height)<.5)return true;
    if(!box.misses&&pts.every(p=>p[0]>=box.x&&p[0]<=box.x+box.width&&p[1]>=box.y&&p[1]<=box.y+box.height))return true;
    if(pts.length===2){const m=mid(pts[0],pts[1]);return curveHits([pts[0],m],box,depth+1)||curveHits([m,pts[1]],box,depth+1);}
    const [a,b,c,d]=pts,ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),ac=mid(ab,bc),bd=mid(bc,cd),z=mid(ac,bd);
    return curveHits([a,ab,ac,z],box,depth+1)||curveHits([z,bd,cd,d],box,depth+1);
  }
  function geometryIndex(boxes){
    const cells=new Map(),large=[],CELL=192;let stamp=0;
    const cell=(x,y)=>Math.abs(x)<8388608&&Math.abs(y)<8388608?x*16777216+y:x+":"+y;
    const keys=(b,fn)=>{const a=Math.floor(b.x/CELL),c=Math.floor((b.x+b.width)/CELL),y=Math.floor(b.y/CELL),z=Math.floor((b.y+b.height)/CELL);
      if(![a,c,y,z].every(Number.isSafeInteger))stopped("Could not verify these drawing coordinates safely.");
      if((c-a+1)*(z-y+1)>128)return false;for(let i=a;i<=c;i++)for(let j=y;j<=z;j++)fn(cell(i,j));return true;};
    for(const box of boxes){
      const entry={box,seen:0};
      if(!keys(box,k=>{let r=cells.get(k);if(!r)cells.set(k,r=[]);r.push(entry);}))large.push(entry);
    }
    return b=>{
      const out=[],tick=++stamp;
      const check=e=>{if(e.seen!==tick){e.seen=tick;if(touches(b,e.box))out.push(e.box);}};
      if(!keys(b,k=>cells.get(k)?.forEach(check)))return boxes.filter(x=>touches(b,x));
      large.forEach(check);return out;
    };
  }
  function* verifyRouteSteps(elements,patches,ids,fixedIds,{includeUnpatchedManaged=true,rejectEdge=null,reserveOriginals=false}={}){
    const want=new Set(ids||[]),fixed=new Set(fixedIds);
    const map=new Map(),changedNodes=new Set();for(const e of elements)if(!e.isDeleted){const d=patches.get(e.id),v=d?{...e,...d}:e;map.set(e.id,v);
      if(d&&e.type!=="arrow"&&(["x","y","width","height","angle"].some(k=>own(d,k)&&!near(e[k],v[k]))))changedNodes.add(e.id);}
    if(!want.size&&(!changedNodes.size||!fixed.size&&(!includeUnpatchedManaged||![...map.values()].some(isManagedRoute))))return true;
    const native=globalThis.RevFitMetrics?.ink;if(!native)stopped("The native stroke verifier is unavailable. Nothing was changed.");
    const boxes=[];let checked=0;
    for(const e of map.values()){
      if(e.type==="arrow")continue;
      const b=inkBox(e,map,want.has(e.containerId));b.owner=e.type==="text"?e.containerId:null;boxes.push(b);
      if((boxes.length&31)===0)yield;
    }
    const projected=boxes.filter(b=>want.has(b.owner)&&map.get(b.owner)?.type==="arrow");
    if(reserveOriginals&&rejectEdge){
      // Optimize only: a long chain of rejected edits can expose one old
      // label per pass. In this final pass, require survivors to clear
      // *either* state of every other arrow that could still be reverted.
      const original=new Map(elements.filter(e=>!e.isDeleted).map(e=>[e.id,e])),wires=[];
      for(const id of want){
        const a=original.get(id),l=original.get(a.boundElements?.[0]?.id);
        if(l)boxes.push({...arrowTextBox(a,l),owner:id,previous:true});
        wires.push(wireEnvelope(a));
        if((wires.length&31)===0)yield;
      }
      const oldWires=geometryIndex(wires);
      for(const b of projected){
        if(oldWires(b).some(w=>w.id!==b.owner))rejectEdge(b.owner);
        if((++checked&31)===0)yield;
      }
    }
    const query=geometryIndex(boxes);let captions,changes;
    const labelsIn=b=>(captions??=geometryIndex(projected))(b);
    const changedQuery=b=>(changes??=geometryIndex(boxes.filter(o=>changedNodes.has(o.id)||changedNodes.has(o.owner)||want.has(o.owner))))(b);
    function conflict(edge,box,label=false){
      // If the original wire stays fixed, it is the *new label* that
      // must be rejected. Never drop or edit an unrelated connector.
      if(rejectEdge){
        if(want.has(edge.id))return rejectEdge(edge.id,box.owner);
        if(want.has(box.owner))return rejectEdge(box.owner);
      }
      inkConflict(edge,box,label||map.get(box.owner)?.type==="arrow");
    }
    // A clear shaft does not imply a clear caption. Unlike the shaft, a
    // caption must clear *both* endpoint shapes and their own text, too.
    for(const b of boxes){
      const a=map.get(b.owner);
      if(a?.type!=="arrow"||b.previous)continue;
      const inspect=want.has(a.id)?query:fixed.has(a.id)?changedQuery:null;
      if(!inspect)continue;
      if((++checked&31)===0)yield;
      const hit=inspect(b).find(o=>o.id!==b.id);
      if(hit)conflict(a,hit,true);
      else if(want.has(a.id)&&!labelTipsClear(a,b))conflict(a,b,true);
    }
    let operations=0;
    edges: for(const e of map.values()){
      if(e.type!=="arrow")continue;
      if((++checked&63)===0)yield;
      const all=want.has(e.id),monitor=!all&&changedNodes.size&&(fixed.has(e.id)||includeUnpatchedManaged&&isManagedRoute(e));
      if(!all&&!monitor&&!projected.length)continue;
      if(all||monitor){
        if(!routeable(e))stopped("An organized connector is no longer a supported native arrow. Nothing was changed.");
      }else{
        // A local edit should not regenerate thousands of native rough
        // paths on the opposite side of the board. All edited connectors
        // still go through the complete native test, including both heads.
        const nearLabels=labelsIn(wireEnvelope(e));
        if(!nearLabels.length)continue;
        if(e.angle||!measurableWire(e)){
          for(const b of nearLabels)conflict(e,b);
          continue;
        }
      }
      const filter=all?query:monitor?changedQuery:labelsIn;
      const related=new Set([e.id,e.startBinding?.elementId,e.endBinding?.elementId]);
      const checkOwners=all&&fixed.has(e.id)?preservedLegGuard(e,map,true):null;
      const sets=native(e);
      if(!Array.isArray(sets)||!sets.length)stopped("The native editor could not verify a routed connector.");
      for(const [index,d] of sets.entries()){
        // The first native rough set is the masked shaft (both passes).
        // Every subsequent set draws an arrowhead or its filled interior.
        const exempt=b=>b.owner===e.id?b.previous||index===0:related.has(b.id)||related.has(b.owner);
        if(!Array.isArray(d.ops)||!n(d.width)||d.width<0)stopped("Unsupported native stroke geometry.");
        // Native strokes have round joins; include line thickness, raster
        // antialiasing and a little clearance around every unrelated item.
        const pad=2+d.width*.5;
        let prev=null,filled=null;
        for(const op of d.ops){
          if(++operations>900000)stopped("This map exceeds the native stroke verification budget.");
          if((operations&511)===0)yield;
          if(!Array.isArray(op.data)||op.data.some(x=>!n(x)))stopped("Invalid native ink path.");
          const pts=[];for(let i=0;i<op.data.length;i+=2)pts.push([e.x+op.data[i],e.y+op.data[i+1]]);
          if(!pts.length||!pts.every(xy))stopped("Invalid native ink vertex.");
          if(op.op==="move"){prev=pts[0];continue;}
          if(!prev||!(op.op==="bcurveTo"&&pts.length===3||op.op==="lineTo"&&pts.length===1))stopped("Unsupported native path operation.");
          const segment=[prev,...pts],h=inflate(hull(segment),pad);prev=pts.at(-1);
          if(index===0&&checkOwners)checkOwners(segment);
          if(d.type==="fillPath")filled=filled?union(filled,h):h;
          for(const b of filter(h)){
            if(exempt(b))continue;
            if(curveHits(segment,inflate(b,pad),0)){conflict(e,b);if(all)continue edges;}
          }
        }
        if(filled)for(const b of filter(filled))if(!exempt(b)){conflict(e,b);if(all)continue edges;}
      }
      yield;
    }
    return true;
  }

  function verifyRoutes(elements,patches,ids,guard=()=>{},fixedIds=[],options){
    return runAsync(verifyRouteSteps(elements,patches,ids,fixedIds,options),guard);
  }
  // Text submission is already inside a native history transaction. Share
  // the exact ink checker, but decline a long verification rather than yield
  // and come back later with a second undo item.
  function verifyRoutesNow(elements,patches,ids,fixedIds,deadline){
    const steps=verifyRouteSteps(elements,patches,ids,fixedIds);
    while(performance.now()<deadline){
      const next=steps.next();
      if(next.done)return next.value&&performance.now()<deadline;
    }
    return false;
  }

  const surface=Object.freeze({inventory,prepare,finish,finishAsync,MAX_SCENE,bindingIndex,arrowLabelPosition,arrowLabelProfile,prepareArrowLabels,projectArrowLabel,arrowTextBox,labelPadding,labelTipsClear,hasManagedRoute,isManagedRoute,stampRoute,verifyRoutes,verifyRoutesNow,inkRetryClearance});
  Object.defineProperty(globalThis,"RevEditorOrganize",{value:surface,configurable:true});
  if(typeof module!=="undefined"&&module.exports)module.exports=surface;
})();
