/* Draft native Excalidraw edits. The layout worker only ever sees rectangles,
 * stable IDs and graph incidence. Native text metrics and all edits stay here. */
(() => {
  "use strict";
  const SHAPES=new Set(["rectangle","ellipse","diamond"]), EPS=1e-5, MAX_SCENE=12000;
  const idOk=id=>typeof id==="string"&&id.length>0&&id.length<=512&&!["__proto__","prototype","constructor"].includes(id);
  const n=Number.isFinite, near=(a,b)=>n(a)&&n(b)&&Math.abs(a-b)<EPS;
  const ordered=(a,b)=>a<b?-1:a>b?1:0, xy=p=>Array.isArray(p)&&p.length===2&&p.every(x=>n(x)&&Math.abs(x)<=1e9);
  const validBox=e=>e&&[e.x,e.y,e.width,e.height,e.angle??0].every(n)&&Math.abs(e.x)<=1e9&&Math.abs(e.y)<=1e9&&e.width>=0&&e.height>=0&&e.width<=1e7&&e.height<=1e7;
  const present=e=>!e.isDeleted, noGroup=e=>!e.groupIds?.length&&!e.frameId, eqPoints=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((p,i)=>xy(p)&&near(p[0],b[i][0])&&near(p[1],b[i][1]));
  const same=(a,b)=>n(b)?near(a,b):Object.is(a,b);
  function stopped(reason){throw Error(reason);}
  const inkRetryClearance=Object.freeze([0,6,14,24]);
  function inkConflict(edge,box){const e=Error("An arrow’s drawn stroke or arrowhead would touch another item. Nothing was changed.");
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
  function eligibleShape(e){return (SHAPES.has(e.type)&&e.arc==null||e.type==="text"&&!e.containerId)&&validBox(e)&&e.width>EPS&&e.height>EPS&&near(e.angle||0,0);}
  function routeable(a){return a.type==="arrow"&&!a.locked&&noGroup(a)&&!a.elbowed&&!a.fixedSegments?.length&&!a.lastCommittedPoint&&!a.boundElements?.length&&near(a.angle||0,0)&&
    Array.isArray(a.points)&&a.points.length>=2&&a.points.length<=256&&a.points.every(xy)&&near(a.points[0][0],0)&&near(a.points[0][1],0)&&
    [a.startBinding,a.endBinding].every(b=>b&&idOk(b.elementId)&&
      (b.mode==null||b.mode==="orbit"||b.mode==="inside"&&xy(b.fixedPoint)&&b.fixedPoint.every(x=>x>=0&&x<=1))&&
      (b.gap==null||n(b.gap)&&b.gap>=0&&b.gap<=32));}
  function groupLocked(e,groups){return e.locked||!noGroup(e)||e.groupIds?.some(g=>Object.hasOwn(groups||{},g)&&groups[g]);}
  const inc=(m,k,v)=>{if(!k)return;let a=m.get(k);if(!a)m.set(k,a=[]);a.push(v);};
  function inventory(elements,selection,locks){
    if(!Array.isArray(elements)||elements.length>MAX_SCENE)stopped("This board is too large to organize safely.");
    const all=new Map(),nodes=new Map(),labs=new Map(),attached=new Map(),adj=new Map(),arrs=new Map();
    for(const e of elements.filter(present)){
      if(!idOk(e.id)||all.has(e.id))stopped("A drawing contains an invalid or repeated ID.");
      all.set(e.id,e);if(e.type==="text"&&e.containerId)inc(labs,e.containerId,e);
      if(eligibleShape(e))nodes.set(e.id,e);
      if(e.type==="arrow"){arrs.set(e.id,e);inc(attached,e.startBinding?.elementId,e);if(e.startBinding?.elementId!==e.endBinding?.elementId)inc(attached,e.endBinding?.elementId,e);}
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
      for(const id of chosen){const a=arrs.get(id);if(!a||!routeable(a))continue;
        const ends=[a.startBinding.elementId,a.endBinding.elementId];
        if(!ends.every(k=>nodes.has(k)))continue;
        for(const k of ends)if(!chosen.has(k)){scope.add(k);anchorOnly.add(k);}
      }
    }else for(const id of adj.keys())scope.add(id);
    if(scope.size>512)stopped("Organize handles at most 512 nodes at once. Select a smaller area.");
    const pinned=new Set(anchorOnly),labels=new Map(),edges=new Map(),preserve=new Map(),foreignLabels=new Set();
    function pin(id){if(scope.has(id))pinned.add(id);}
    for(const id of scope){
      const e=nodes.get(id), ls=labs.get(id)||[], refs=e.boundElements??[];
      if(groupLocked(e,locks)||!Array.isArray(refs))pin(id);
      const actualRefs=ls.map(t=>t.id).concat((attached.get(id)||[]).map(a=>a.id));
      if(!Array.isArray(refs)||actualRefs.length!==refs.length||new Set(refs.map(x=>x?.id)).size!==refs.length||
         refs.some(x=>!x||!actualRefs.includes(x.id)||(x.type!=="arrow"&&x.type!=="text")||all.get(x.id)?.type!==x.type))pin(id);
      if(ls.length>1){pin(id);for(const l of ls)foreignLabels.add(l.id);}
      else if(ls.length===1){const l=ls[0];labels.set(id,l);
        if(groupLocked(l,locks)||!validBox(l)||!near(l.angle||0,0)||!n(l.fontSize)||l.fontSize<=0||
           !Array.isArray(l.boundElements??[])||(l.boundElements??[]).length)pin(id);}
    }
    for(const e of arrs.values()){
      const a=e.startBinding?.elementId,b=e.endBinding?.elementId;
      if(!scope.has(a)&&!scope.has(b))continue;
      const ad=id=>{const refs=nodes.get(id)?.boundElements;return Array.isArray(refs)&&refs.filter(x=>x?.type==="arrow"&&x.id===e.id).length===1;};
      const valid=nodes.has(a)&&nodes.has(b)&&ad(a)&&ad(b)&&routeable(e)&&!labs.get(e.id)?.length;
      if(!valid){pin(a);pin(b);continue;}
      if(!selected||chosen.has(e.id)){if(scope.has(a)&&scope.has(b))edges.set(e.id,e);continue;}
      // A connector outside the selection keeps every interior waypoint and
      // its untouched endpoint binding. Only the tips attached to selected
      // moving shapes may follow them. The induced graph still supplies
      // incidence to the solver, never unselected external nodes.
      const ma=scope.has(a)&&!anchorOnly.has(a),mb=scope.has(b)&&!anchorOnly.has(b);
      if(!ma&&!mb)continue;
      if(![e.startBinding,e.endBinding].every(b=>xy(b.fixedPoint)&&b.fixedPoint.every(x=>x>=0&&x<=1))){pin(a);pin(b);continue;}
      preserve.set(e.id,e);if(scope.has(a)&&scope.has(b))edges.set(e.id,e);
    }
    if(new Set([...edges.keys(),...preserve.keys()]).size>1024)stopped("Organize supports up to 1,024 connected arrows at once.");
    let blankReason=null;
    if(!scope.size)blankReason=selected?"Select the shapes or arrows you want to organize. A bound label alone does not move its box.":"There are no shapes joined by bound arrows to organize.";
    else if([...scope].every(id=>pinned.has(id))&&!(selected&&[...edges.keys()].some(id=>chosen.has(id))))blankReason="No movable map nodes. Locked items, groups, frames and unsupported connectors were left unchanged.";
    if(blankReason)return {empty:true,message:blankReason};
    const labelIds=new Set([...labels.values()].map(t=>t.id));
    const obstacles=[];
    for(const e of all.values()){
      if(scope.has(e.id)||edges.has(e.id)||preserve.has(e.id)||labelIds.has(e.id)&&!foreignLabels.has(e.id))continue;
      // Treat unrelated annotations/lines/media as fixed geometry. Never write
      // even an internal version increment to them, or to locked map nodes.
      obstacles.push(inkBox(e,all));if(obstacles.length>600)stopped("This board has more than 600 unrelated items. Organize on a smaller board.");
    }
    return {ids:[...scope].sort(ordered),nodes,labels,edges,preserve,pinned,selected,anchorOnly,obstacles,all};
  }
  async function prepare(elements,selection,options,locks,doc,guard){
    const m=inventory(elements,selection,locks);if(m.empty)return m;
    const fit=globalThis.RevEditorFit;if(!fit)stopped("Native label measurement is unavailable.");
    const opts=fit.settings(options), bases=new Map(),fitLabels=new Map(),fitSkips=[];
    let used=0;for(const id of m.ids){const l=m.labels.get(id);if(l&&!m.pinned.has(id)){used+=typeof l.originalText==="string"?l.originalText.length:0;}}
    if(used>150000)stopped("Too much label text to measure in one operation. Nothing was changed.");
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
    const graph={packSelected:m.selected,nodes:m.ids.map(id=>{const e=bases.get(id),l=fitLabels.get(id);return {id,x:e.x,y:e.y,width:e.width,height:e.height,type:e.type,fontSize:l?.fontSize??(e.type==="text"?e.fontSize:16),locked:m.pinned.has(id)};}),
      edges:[...m.edges.values()].sort((a,b)=>ordered(a.id,b.id)).map(a=>({id:a.id,source:a.startBinding.elementId,target:a.endBinding.elementId,
        ...(a.startBinding.mode==="inside"?{startPort:[...a.startBinding.fixedPoint]}:{}),...(a.endBinding.mode==="inside"?{endPort:[...a.endBinding.fixedPoint]}:{})})),
      obstacles:m.obstacles.sort((a,b)=>ordered(a.id,b.id))};
    return {graph,m,bases,fitLabels,fitSkips:fitSkips.length};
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
      put(e,{x:p.x,y:p.y,width:p.width,height:p.height});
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
      put(a,delta);
      if(patches.has(id)){
        const patch=patches.get(id),meta=stampRoute({...a,...patch});
        if(meta!==a.customData)patch.customData=meta;
        rerouted++;
      }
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
      const direct=last===1&&routes.get(id)?.length===2&&!m.anchorOnly.has(a.startBinding.elementId)&&!m.anchorOnly.has(a.endBinding.elementId)?routes.get(id):null;
      // Both selected endpoints may adopt the worker's clear straight ray.
      // Moving two tips is still only endpoint maintenance; never add a
      // bend to an unselected connector, even if the solver proposed one.
      const [start,sb]=direct?endpoint(a.startBinding,direct,0,A.e):adjust(A,a.startBinding,0),
        [end,eb]=direct?endpoint(a.endBinding,direct,1,B.e):adjust(B,a.endBinding,last);
      world[0]=start;world[last]=end;
      const [x,y]=start,points=world.map(p=>[p[0]-x,p[1]-y]),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      let d={x,y,points,width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys),startBinding:sb,endBinding:eb};
      if(globalThis.RevFitMetrics?.canonicalRoute)d={...d,...globalThis.RevFitMetrics.canonicalRoute({...a,...d},nativeMap)};
      if(!d.points.every(xy)||d.points.length!==a.points.length||d.points.slice(1,-1).some((p,i)=>!near(d.x+p[0],world[i+1][0])||!near(d.y+p[1],world[i+1][1])))stopped("A connector would lose a manual bend. Nothing was changed.");
      if(isManagedRoute(a))d.customData=stampRoute({...a,...d});
      put(a,d);if(patches.has(id))rerouted++;
    }
    const warnings=(Array.isArray(result.warnings)?result.warnings:[]).filter(w=>typeof w==="string").slice(0,4);
    return {patches,result:{changed:patches.size,moved,rerouted,fit:fitCount,pinned:m.pinned.size-m.anchorOnly.size,unfitted:plan.fitSkips,warnings}};
  }
  function finish(plan,result){const run=finishSteps(plan,result);let step;do{step=run.next();}while(!step.done);return step.value;}
  async function finishAsync(plan,result,guard=()=>{}){
    const run=finishSteps(plan,result);let t=performance.now();for(let s=run.next();;s=run.next()){
      if(s.done){guard();return s.value;}if(performance.now()-t>10){await pause();guard();t=performance.now();}
    }
  }
  const marker="revampedMindMapRouteV1", own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  // A provenance hint, not an authority check. Every use also validates the
  // native bindings, geometry, locks and actual rendered paths independently.
  const scalar=v=>n(v)?Math.round(v*1e5)/1e5:v??null;
  function signature(e){
    if(!Array.isArray(e?.points)||e.points.length<2||e.points.length>256||!e.points.every(xy))return null;
    const key=b=>[b?.elementId??null,b?.mode??"orbit",scalar(b?.gap),scalar(b?.focus),...(Array.isArray(b?.fixedPoint)?b.fixedPoint.map(scalar):[])];
    const s=JSON.stringify([e.id,e.type,scalar(e.x),scalar(e.y),scalar(e.angle??0),scalar(e.strokeWidth),scalar(e.roughness),e.strokeStyle??null,e.roundness?.type??null,scalar(e.roundness?.value),e.startArrowhead??null,e.endArrowhead??"arrow",e.points.map(p=>p.map(scalar)),key(e.startBinding),key(e.endBinding)]);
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
  function inkBox(e,map){
    let r=bounds(e);const native=globalThis.RevFitMetrics?.nativeBounds;
    if(native){
      const a=native(e,map);if(!Array.isArray(a)||a.length!==4||!a.every(n))stopped("Could not measure a fixed drawing safely.");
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
    const h=hull(pts);if(!touches(h,box))return false;
    if(depth>=12||Math.max(h.width,h.height)<.5)return true;
    if(pts.every(p=>p[0]>=box.x&&p[0]<=box.x+box.width&&p[1]>=box.y&&p[1]<=box.y+box.height))return true;
    if(pts.length===2){const m=mid(pts[0],pts[1]);return curveHits([pts[0],m],box,depth+1)||curveHits([m,pts[1]],box,depth+1);}
    const [a,b,c,d]=pts,ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),ac=mid(ab,bc),bd=mid(bc,cd),z=mid(ac,bd);
    return curveHits([a,ab,ac,z],box,depth+1)||curveHits([z,bd,cd,d],box,depth+1);
  }
  function geometryIndex(boxes){
    const cells=new Map(),large=[],CELL=192;
    const keys=(b,fn)=>{const a=Math.floor(b.x/CELL),c=Math.floor((b.x+b.width)/CELL),y=Math.floor(b.y/CELL),z=Math.floor((b.y+b.height)/CELL);
      if((c-a+1)*(z-y+1)>128)return false;for(let i=a;i<=c;i++)for(let j=y;j<=z;j++)fn(i+":"+j);return true;};
    for(const b of boxes)if(!keys(b,k=>{let r=cells.get(k);if(!r)cells.set(k,r=[]);r.push(b);}))large.push(b);
    return b=>{const r=new Set(large);if(!keys(b,k=>{for(const el of cells.get(k)||[])r.add(el);}))return boxes.filter(x=>touches(b,x));return [...r].filter(x=>touches(b,x));};
  }
  async function verifyRoutes(elements,patches,ids,guard=()=>{},fixedIds=[],{includeUnpatchedManaged=true,rejectEdge=null}={}){
    const want=new Set(ids||[]),fixed=new Set(fixedIds);
    const map=new Map(),changedNodes=new Set();for(const e of elements)if(!e.isDeleted){const d=patches.get(e.id),v=d?{...e,...d}:e;map.set(e.id,v);
      if(d&&e.type!=="arrow"&&(["x","y","width","height","angle"].some(k=>own(d,k)&&!near(e[k],v[k]))))changedNodes.add(e.id);}
    if(!want.size&&(!changedNodes.size||!fixed.size&&(!includeUnpatchedManaged||![...map.values()].some(isManagedRoute))))return true;
    const native=globalThis.RevFitMetrics?.ink;if(!native)stopped("The native stroke verifier is unavailable. Nothing was changed.");
    const boxes=[];let t=performance.now();const safeYield=async()=>{if(performance.now()-t>12){await pause();guard();t=performance.now();}};
    for(const e of map.values()){
      if(e.type==="arrow")continue;
      const b=inkBox(e,map);b.owner=e.type==="text"?e.containerId:null;boxes.push(b);
      if((boxes.length&31)===0)await safeYield();
    }
    const query=geometryIndex(boxes),changedQuery=geometryIndex(boxes.filter(b=>changedNodes.has(b.id)||changedNodes.has(b.owner)));
    const active=[...map.values()].filter(e=>e.type==="arrow"&&(want.has(e.id)||(fixed.has(e.id)||includeUnpatchedManaged&&isManagedRoute(e))&&changedNodes.size));
    let operations=0;
    edges: for(const e of active){
      if(!routeable(e))stopped("An organized connector is no longer a supported native arrow. Nothing was changed.");
      const all=want.has(e.id),filter=all?query:changedQuery;
      if(!all&&!changedNodes.size)continue;
      const related=new Set([e.id,e.startBinding?.elementId,e.endBinding?.elementId]);
      const sets=native(e);
      if(!Array.isArray(sets)||!sets.length)stopped("The native editor could not verify a routed connector.");
      for(const d of sets){
        if(!Array.isArray(d.ops)||!n(d.width)||d.width<0)stopped("Unsupported native stroke geometry.");
        // Native strokes have round joins; include line thickness, raster
        // antialiasing and a little clearance around every unrelated item.
        const pad=2+d.width*.5;
        let prev=null,filled=null;
        for(const op of d.ops){
          if(++operations>300000)stopped("This map exceeds the native stroke verification budget.");
          if(!Array.isArray(op.data)||op.data.some(x=>!n(x)))stopped("Invalid native ink path.");
          const pts=[];for(let i=0;i<op.data.length;i+=2)pts.push([e.x+op.data[i],e.y+op.data[i+1]]);
          if(!pts.length||!pts.every(xy))stopped("Invalid native ink vertex.");
          if(op.op==="move"){prev=pts[0];continue;}
          if(!prev||!(op.op==="bcurveTo"&&pts.length===3||op.op==="lineTo"&&pts.length===1))stopped("Unsupported native path operation.");
          const segment=[prev,...pts],h=inflate(hull(segment),pad);prev=pts.at(-1);
          if(d.type==="fillPath")filled=filled?union(filled,h):h;
          for(const b of filter(h)){
            if(related.has(b.id)||related.has(b.owner))continue;
            if(curveHits(segment,inflate(b,pad),0)){if(rejectEdge){rejectEdge(e.id);continue edges;}inkConflict(e,b);}
          }
        }
        if(filled){const hit=filter(filled).find(b=>!related.has(b.id)&&!related.has(b.owner));if(hit){if(rejectEdge){rejectEdge(e.id);continue edges;}inkConflict(e,hit);}}
      }
      await safeYield();
    }
    guard();return true;
  }

  const surface=Object.freeze({inventory,prepare,finish,finishAsync,MAX_SCENE,hasManagedRoute,isManagedRoute,stampRoute,verifyRoutes,inkRetryClearance});
  Object.defineProperty(globalThis,"RevEditorOrganize",{value:surface,configurable:true});
  if(typeof module!=="undefined"&&module.exports)module.exports=surface;
})();
