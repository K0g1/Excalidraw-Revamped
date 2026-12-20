/* Proportional scaling in scene units; no preferences, disk or network access.
 * The renderer uses its own native font/wrap metrics and applies one atomic plan.
 * Rectangles, full ellipses and diamonds share the safety checks of Fit to text. */
(() => {
  "use strict";
  const DEFAULT_SCALE_PERCENT=125, MIN_FONT=4, MAX_FONT=1024, MIN_DIM=1, MAX_DIM=1e6;
  const finite=Number.isFinite;
  const fail=reason=>{const e=Error(reason);e.fitReason=reason;throw e;};
  function options(c) {
    if(!c||!["up","down"].includes(c.direction)||!["both","shape"].includes(c.mode))throw Error("Invalid resize command.");
    if(c.mode==="shape"){
      if(!finite(c.increment)||c.increment<1||c.increment>500)throw Error("Invalid shape resize increment.");
      return {direction:c.direction,mode:c.mode,increment:c.increment};
    }
    // Old callers/storage that predate the setting still get the 125% step.
    // Reject malformed explicit commands instead of committing unexpected geometry.
    const scalingPercent=c.scalingPercent===undefined?DEFAULT_SCALE_PERCENT:c.scalingPercent;
    if(!finite(scalingPercent)||scalingPercent<101||scalingPercent>200)throw Error("Invalid scaling percentage.");
    return {direction:c.direction,mode:c.mode,scalingPercent};
  }
  const org=()=>globalThis.RevEditorOrganize;
  const hasRoute=a=>org()?.hasManagedRoute?.(a)===true;
  const isManagedArrow=a=>org()?.isManagedRoute?.(a)===true;
  const EPS=1e-4;
  const xy=p=>Array.isArray(p)&&p.length===2&&p.every(finite);
  const didMove=(e,d)=>["x","y","width","height"].some(k=>k in d&&Math.abs(e[k]-d[k])>EPS);
  const ABS=(a)=>a.points.map(p=>[a.x+p[0],a.y+p[1]]);
  const anchor=(e,b)=>{
    const f=b?.fixedPoint;
    if(!e||e.isDeleted||!xy(f)||f.some(v=>v < -EPS||v > 1+EPS)||
       !["rectangle","ellipse","diamond","text"].includes(e.type)||
       Math.abs(e.angle||0)>EPS||![e.x,e.y,e.width,e.height].every(finite)||e.width<=0||e.height<=0)fail("routeCollision");
    // The pinned editor nudges exact midpoint fractions for interior bindings.
    const fixed=b.mode==="inside"&&globalThis.RevFitMetrics?.canonicalRoute?f.map(v=>Math.abs(v-.5)<1e-4?.5001:v):f;
    return [e.x+e.width*fixed[0],e.y+e.height*fixed[1]];
  };
  function entersHull(e,A,B){
    const x=(A[0]-e.x)*2/e.width-1,y=(A[1]-e.y)*2/e.height-1,
      u=(B[0]-A[0])*2/e.width,v=(B[1]-A[1])*2/e.height,pad=1-1e-5;
    if(e.type==="ellipse"){
      const d=u*u+v*v,t=d?Math.max(0,Math.min(1,-(x*u+y*v)/d)):0;
      return (x+u*t)**2+(y+v*t)**2<pad*pad;
    }
    if(e.type==="diamond"){
      const t=[0,1];if(u&&-x/u>0&&-x/u<1)t.push(-x/u);if(v&&-y/v>0&&-y/v<1)t.push(-y/v);
      return t.some(t=>Math.abs(x+t*u)+Math.abs(y+t*v)<pad);
    }
    let lo=0,hi=1;
    for(const [q,d] of [[x,u],[y,v]]){
      if(!d){if(Math.abs(q)>=pad)return false;continue;}
      const a=(-pad-q)/d,b=(pad-q)/d;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
    }
    return hi>lo;
  }
  function reproject(a,byId,resized,nativeScene=null,keepWaypoints=false){
    if(!isManagedArrow(a)||!Array.isArray(a.points)||a.points.length<2||a.points.length>256||
       !a.points.every(xy)||a.elbowed||a.locked||a.boundElements?.length&&!nativeScene||Math.abs(a.angle||0)>EPS)fail("complexConnector");
    const native=!!globalThis.RevFitMetrics?.canonicalRoute;
    const abs=ABS(a),last=abs.length-1,bindings=[a.startBinding,a.endBinding];
    const old=bindings.map(b=>anchor(byId.get(b?.elementId),b));
    const next=bindings.map((b,i)=>resized.has(b.elementId)?anchor(resized.get(b.elementId),b):old[i]);
    let middle=abs.slice(1,-1);
    const leads=bindings.map((b,i)=>{
      const p=i===0?abs[0]:abs[last],[x,y]=old[i],[nx,ny]=next[i];
      const gap=Math.hypot(p[0]-x,p[1]-y),moved=resized.has(b.elementId);
      if(!moved)return {p,gap,moved};
      if(b.mode==="inside"){
        if(gap>.015)fail("routeCollision");
        return {p:[nx,ny],gap,moved,inside:true};
      }
      const prev=last===1?old[1-i]:i===0?middle[0]:middle.at(-1),
        vx=prev[0]-x,vy=prev[1]-y,L=Math.hypot(vx,vy);
      if(![L,gap].every(finite)||(!native&&gap>(b.gap??4)+.02)||L<=gap+EPS||
         (!native&&Math.hypot(p[0]-(x+vx*gap/L),p[1]-(y+vy*gap/L))>.02))fail("routeCollision");
      return {p,gap,moved,vx,vy};
    });
    // Optimize can attach on a rounded corner, inside the *rectangular*
    // bounds. The invisible port-to-tip segment is not ink. Keep the
    // centerline test below and verify the actual owner hull for captions.
    const entersAtPort=(h,p,q)=>!(nativeScene&&h.type==="rectangle"&&h.roundness)&&entersHull(h,p,q);
    function goodLead(i,q){
      const [nx,ny]=next[i],d=leads[i],dx=q[0]-nx,dy=q[1]-ny,M=Math.hypot(dx,dy),id=bindings[i].elementId;
      return [dx,dy,M].every(finite)&&M>d.gap+EPS&&d.vx*dx+d.vy*dy>0&&
        !entersAtPort(resized.get(id)||byId.get(id),[nx,ny],q);
    }
    function neighbor(i){return middle.length?(i===0?middle[0]:middle.at(-1)):next[1-i];}
    const repair=[0,1].map(i=>{
      const d=leads[i];
      if(!d.moved||d.inside||goodLead(i,neighbor(i)))return null;
      if(!middle.length)fail("routeCollision");
      // The organizer uses short terminal stubs in compact maps. If growth
      // consumes one, move only that nearby waypoint, extending the original
      // outward lead with its exact direction/length. Keep deeper bends fixed.
      return [next[i][0]+d.vx,next[i][1]+d.vy];
    });
    if(keepWaypoints&&repair.some(Boolean))fail("routeCollision");
    if(middle.length===1&&repair[0]&&repair[1]){
      middle=[repair[0],middle[0],repair[1]];
    }else{
      if(repair[0])middle[0]=repair[0];
      if(repair[1])middle[middle.length-1]=repair[1];
    }
    const ends=leads.map((d,i)=>{
      if(!d.moved||d.inside)return d.p;
      if(!goodLead(i,neighbor(i)))fail("routeCollision");
      // Carry the measured endpoint offset with the fixed port. Native orbit
      // projection aims both ends at one another; on a diagonal this would
      // lengthen the gap and pull an unselected target's endpoint sideways.
      return [d.p[0]+next[i][0]-old[i][0],d.p[1]+next[i][1]-old[i][1]];
    });
    let out=[ends[0],...middle,ends[1]];
    const width=pts=>Math.max(...pts.map(p=>p[0]))-Math.min(...pts.map(p=>p[0])),
      height=pts=>Math.max(...pts.map(p=>p[1]))-Math.min(...pts.map(p=>p[1]));
    function geometry(pts){
      const [x,y]=pts[0],points=pts.map(p=>[p[0]-x,p[1]-y]);
      return {x,y,width:width(points),height:height(points),points};
    }
    if(nativeScene){
      // Native Redo resolves both orbit tips before it rewraps a caption.
      // Check that the source is still attached, then preview that same
      // projection now, before testing the hull, label and actual ink.
      try{
        const canonical=globalThis.RevFitMetrics.canonicalRoute,oldRoute=canonical(a,byId);
        if(!isManagedArrow({...a,...oldRoute})||Math.abs(oldRoute.width-a.width)>EPS||Math.abs(oldRoute.height-a.height)>EPS)fail("routeCollision");
        const projected=ABS(canonical({...a,...geometry(out)},nativeScene));
        if(projected.length!==out.length||!projected.every(xy)||projected.slice(1,-1).some(([x,y],i)=>
          Math.hypot(x-out[i+1][0],y-out[i+1][1])>EPS))fail("routeCollision");
        out=projected;
      }catch{fail("routeCollision");}
    }
    const tail=out.length-1;
    if(tail===1&&(out[1][0]-out[0][0])*(abs[1][0]-abs[0][0])+
       (out[1][1]-out[0][1])*(abs[1][1]-abs[0][1])<=0)fail("routeCollision");
    // A route may go past an endpoint's own hull after leaving its port.
    // Check the full centerline against both ends; only an explicitly
    // interior binding may enter that shape on its first/last lead.
    for(const id of new Set(bindings.map(b=>b.elementId))){
      const hull=resized.get(id)||byId.get(id),inside=i=>bindings[i].elementId===id&&bindings[i].mode==="inside";
      for(let segment=0;segment<tail;segment++){
        if(segment===0&&inside(0)||segment===tail-1&&inside(1))continue;
        if(entersHull(hull,out[segment],out[segment+1]))fail("routeCollision");
      }
      if(bindings[0].elementId===id&&bindings[0].mode!=="inside"&&entersAtPort(hull,next[0],out[0])||
         bindings[1].elementId===id&&bindings[1].mode!=="inside"&&entersAtPort(hull,next[1],out[tail]))fail("routeCollision");
    }
    const delta=geometry(out),{points}=delta;
    if(!points.every(xy)||points.some((p,i)=>i>0&&Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1])<=EPS))fail("routeCollision");
    if(out.length===abs.length&&out.every((p,i)=>Math.hypot(p[0]-abs[i][0],p[1]-abs[i][1])<=EPS))return null;
    const stale={...a,...delta};
    delta.customData=org().stampRoute(stale);
    if(!isManagedArrow({...stale,customData:delta.customData}))fail("routeCollision");
    return delta;
  }
  function repositionManualArrow(a,byId,resized,resizeEndpoint,projectedMap){
    // Uncaptioned polylines keep their existing lightweight path: project
    // only the tips at resized targets and leave manual interior points alone.
    if(a.locked||a.elbowed||a.fixedSegments?.length||a.boundElements?.length||a.lastCommittedPoint||Math.abs(a.angle||0)>EPS||
       !Array.isArray(a.points)||a.points.length<2||a.points.length>256||!a.points.every(xy)||
       ![a.x,a.y,a.width,a.height].every(finite)||Math.abs(a.points[0][0])>EPS||Math.abs(a.points[0][1])>EPS)return null;
    const abs=ABS(a),last=abs.length-1;
    const ends=[["startBinding",0],["endBinding",last]].filter(([field])=>resized.has(a[field]?.elementId));
    if(!ends.length||ends.some(([f])=>a[f].mode!=null&&!["orbit","inside"].includes(a[f].mode)))return null;
    const canon=globalThis.RevFitMetrics?.canonicalRoute;
    if(canon&&ends.every(([field])=>xy(a[field]?.fixedPoint))){
      try{
        const native=canon(a,projectedMap(),ends.map(([f])=>f));
        const world=ABS({...a,...native});
        for(const [,i] of ends)if(xy(world[i]))abs[i]=world[i];
      }catch{return null;}
    }else{
      for(const [f,i] of ends){
        const b=a[f];
        abs[i]=resizeEndpoint(abs[i],byId.get(b.elementId),resized.get(b.elementId),b);
      }
    }
    if(!abs.every(xy)||ends.some(([,i])=>Math.hypot(abs[i][0]-abs[i===0?1:last-1][0],abs[i][1]-abs[i===0?1:last-1][1])<=EPS))return null;
    const old=ABS(a);
    if(ends.every(([,i])=>Math.hypot(abs[i][0]-old[i][0],abs[i][1]-old[i][1])<=EPS))return null;
    const [x,y]=abs[0],points=abs.map(p=>[p[0]-x,p[1]-y]),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    return {wire:{x,y,width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys),points}};
  }
  function requiresVerification(elements,plan){
    return !!plan.patches.size&&(!!plan.managed?.size||!plan.permissiveConnectors&&elements.some(e=>!e.isDeleted&&isManagedArrow(e)));
  }
  const captionState=(a,l)=>[a.customData?.revampedMindMapRouteV1,a.seed,l.labelPosition,l.fontSize,l.fontFamily,l.lineHeight,l.text,l.originalText];
  async function stageCaptions(captions,patches,guard,drop=null,doc=globalThis.document){
    if(!captions.size)return;
    try{
      const profiles=await org().prepareArrowLabels([...captions.values()].map(p=>p.l),doc,guard);
      guard();
      for(const [id,{a,l}] of captions){
        try{
          const profile=profiles.get(l.id);
          if(!profile)throw Error("An arrow label font is not ready. Nothing was changed.");
          const at=org().projectArrowLabel({...a,...patches.get(id)},l,profile);
          if(didMove(l,at)||l.text!==at.text)patches.set(l.id,at);
        }catch(err){if(!drop)throw err;drop(id);}
      }
    }catch(err){guard();if(!drop)throw err;for(const id of captions.keys())drop(id);}
  }
  function fixedFitRoutes(elements,managed){
    // The edited stroke, both heads, caption mask, and actual owner hulls must
    // all clear. Unpatched organized wires and their captions are fixed
    // witnesses too: a growing box may not move into their reserved ink.
    const fixed=new Set(managed);
    for(const a of elements)if(!a.isDeleted&&isManagedArrow(a)&&a.boundElements?.length)fixed.add(a.id);
    return fixed;
  }
  async function verifyFitRoutes(elements,plan,guard,doc){
    if(!org()?.verifyRoutes)throw Error("The editor cannot verify the organized route. Nothing was changed.");
    if(plan.captions.size)await stageCaptions(plan.captions,plan.patches,guard,null,doc);
    guard(true);
    await org().verifyRoutes(elements,plan.patches,plan.managed,guard,fixedFitRoutes(elements,plan.managed));
  }
  function verifyFitRoutesNow(elements,plan,measure){
    const router=org(),deadline=performance.now()+32;
    if(!router?.verifyRoutesNow||elements.length>router.MAX_SCENE)return false;
    let characters=0;
    for(const [id,{a,l}] of plan.captions){
      characters+=l.originalText.length;
      if(performance.now()>=deadline||characters>40000)return false;
      // Cold fonts stay with the native edit. No delayed geometry write.
      measure(l,l.originalText);
      const at=router.projectArrowLabel({...a,...plan.patches.get(id)},l,router.arrowLabelProfile(l));
      if(didMove(l,at)||l.text!==at.text)plan.patches.set(l.id,at);
    }
    return router.verifyRoutesNow(elements,plan.patches,plan.managed,fixedFitRoutes(elements,plan.managed),deadline);
  }
  async function verifyRoutes(elements,plan,guard){
    if(!plan.permissiveConnectors){
      if(!org()?.verifyRoutes)throw Error("The editor cannot verify the organized route. Nothing was resized.");
      return org().verifyRoutes(elements,plan.patches,plan.managed??new Set(),guard);
    }
    const captions=plan.captions??new Map();
    function drop(id){
      const pair=captions.get(id);
      if(pair){plan.patches.delete(pair.l.id);captions.delete(id);}
      plan.patches.delete(id);plan.managed.delete(id);
    }
    if(captions.size)await stageCaptions(captions,plan.patches,guard,drop);
    // The explicit resize can go through even if one managed path no longer
    // clears surrounding items. Keep existing geometry for any unverified
    // connector. A scene/selection change remains an atomic cancellation.
    for(let attempt=0;plan.managed.size&&attempt<3;attempt++){
      try{
        if(org()?.verifyRoutes){
          await org().verifyRoutes(elements,plan.patches,plan.managed,guard,captions.keys(),{includeUnpatchedManaged:false});
          if(captions.size){
            // A direct caption drag or rebind can mutate native records
            // without replacing them. Recheck claims after the last yield.
            const {inspect}=org().bindingIndex(elements,plan.lockedGroups),count=captions.size;
            for(const [id,{a,l,state}] of captions)if(!isManagedArrow(a)||inspect(a).label!==l||
              captionState(a,l).some((v,i)=>v!==state[i]))drop(id);
            if(captions.size!==count)continue;
          }
          return;
        }
        break;
      }catch(err){
        guard();
        if(err.organizeInkConflict&&plan.managed.has(err.arrowId))drop(err.arrowId);
        else if(captions.size)for(const id of captions.keys())drop(id);
        else break;
      }
    }
    for(const id of plan.managed)drop(id);
  }
  // The two old keyboard commands still compute the same common-center
  // transform. Apply only changes that operation can make, using the native
  // current IDs and file aliases; don't accept fresh objects as part of it.
  function legacyPlan(elements,desired,locks){
    const byId=new Map(elements.filter(e=>!e.isDeleted).map(e=>[e.id,e])),patches=new Map(),resized=new Map(),managed=new Set();
    function locked(o){
      const visited=new Set();
      while(o){
        if(o.locked||visited.has(o.id)||o.groupIds?.some(id=>Object.hasOwn(locks||{},id)&&locks[id]))return true;
        visited.add(o.id);o=o.frameId?byId.get(o.frameId):null;
      }
      return false;
    }
    for(const e of desired){
      const o=byId.get(e.id);
      if(!o||o.type!==e.type||o.version!==e.version||o.versionNonce!==e.versionNonce||
         o.updated!==e.updated||locked(o))throw Error("The selection changed or was locked. Nothing was resized.");
      const d={x:e.x,y:e.y,width:e.width,height:e.height};
      if(e.points)d.points=e.points;
      if(o.type==="text")d.fontSize=e.fontSize;
      if(![d.x,d.y,d.width,d.height].every(finite)||d.width<0||d.height<0||
         (o.type==="text"&&(!finite(d.fontSize)||d.fontSize<=0)))throw Error("Invalid legacy resize geometry.");
      patches.set(e.id,d);
      if(o.type!=="arrow"&&didMove(o,d))resized.set(e.id,{...o,...d});
    }
    for(const a of byId.values()){
      if(a.type!=="arrow")continue;
      const touches=resized.has(a.startBinding?.elementId)||resized.has(a.endBinding?.elementId);
      if(!touches&&!patches.has(a.id))continue;
      if(locked(a)||(touches&&(a.elbowed||a.boundElements?.length||Math.abs(a.angle||0)>EPS||
            (a.points?.length!==2&&!isManagedArrow(a))))||(hasRoute(a)&&(!touches||!isManagedArrow(a))))
        throw Error("The resize would change a locked, manually routed or unsupported connector. Nothing was resized.");
      if(touches&&isManagedArrow(a)){
        let d;
        try{d=reproject(a,byId,resized);}
        catch(e){if(!e.fitReason)throw e;throw Error("An organized connector needs more room. Nothing was resized.");}
        if(d){patches.set(a.id,d);managed.add(a.id);}else patches.delete(a.id);
      }
    }
    return {patches,managed,result:true};
  }
  function strategy(opt) {
    const up=opt.direction==="up";
    // Both actions use the same ratio; never round the inverse to an integer
    // percentage or the shape/font will drift after a grow/shrink pair.
    const ratio=opt.mode==="both"?opt.scalingPercent/100:null;
    const uniform=ratio===null?null:up?ratio:1/ratio;
    function resize(shape,label,measurer,roundedInkFits) {
      const long=Math.max(shape.width,shape.height);
      const k=uniform??(1+(up?1:-1)*opt.increment/long);
      const w=shape.width*k,h=shape.height*k,cx=shape.x+shape.width/2,cy=shape.y+shape.height/2;
      if(![k,w,h,cx,cy].every(finite)||w<MIN_DIM||h<MIN_DIM||w>MAX_DIM||h>MAX_DIM)fail("scaleLimit");
      const box={x:cx-w/2,y:cy-h/2,width:w,height:h};
      if(!label)return {shape:box};
      const font=(opt.mode==="both"?k:1)*label.fontSize;
      if(!finite(font)||font<MIN_FONT||font>MAX_FONT)fail("scaleLimit");
      if(!finite(label.lineHeight)||label.lineHeight<=0||label.lineHeight>5)fail("unsupportedMetrics");
      if(![label.x,label.y,label.width,label.height,label.angle??0].every(finite)||label.width<0||label.height<0||
         !["left","center","right"].includes(label.textAlign)||!["top","middle","bottom"].includes(label.verticalAlign))fail("unsupportedGeometry");
      const inner=shape.type==="diamond"?.5:shape.type==="ellipse"?Math.SQRT1_2:1;
      const iw=w*inner,ih=h*inner;
      const aw=(inner===1?iw:Math.round(iw))-10,ah=(inner===1?ih:Math.round(ih))-10;
      if(aw<=0||ah<=0)fail("scaleTextClipped");
      const next={...label,fontSize:font},measure=measurer(next,label.originalText);
      // The pinned editor computes the exact new text, width and height from the
      // source (including its hard line breaks); a canvas guess is not enough.
      if(typeof measure.wrap!=="function")fail("noTextMeasurer");
      const actual=measure.wrap(aw);
      if(!actual||typeof actual.text!=="string"||![actual.width,actual.height].every(finite)||
         actual.width<0||actual.height<=0)fail("unsupportedMetrics");
      if(actual.width>aw+.5||actual.height>ah+.5)fail("scaleTextClipped");
      const ax=label.textAlign==="left"?0:label.textAlign==="right"?1:.5;
      const ay=label.verticalAlign==="top"?0:label.verticalAlign==="bottom"?1:.5;
      if(shape.type==="rectangle"&&shape.roundness){
        if(![1,2,3].includes(shape.roundness.type)||(shape.roundness.type===3&&shape.roundness.value!=null&&
            (!finite(shape.roundness.value)||shape.roundness.value<0)))fail("unsupportedGeometry");
        if(!roundedInkFits(shape,w,h,actual,ax,ay,font*label.lineHeight,measure))fail("roundedTextEdge");
      }
      const angle=shape.angle||0,cs=Math.cos(angle),sn=Math.sin(angle);
      // Excalidraw's derived, 5px-inset native alignment anchor; don't scale
      // the old text box, because font hinting, wrap and hard breaks need not.
      const px=cx-iw/2+5+aw/2,py=cy-ih/2+5+ah/2;
      const dx=(ax-.5)*(aw-actual.width),dy=(ay-.5)*(ah-actual.height);
      const text={fontSize:font,text:actual.text,width:actual.width,height:actual.height,angle,
        x:px+cs*dx-sn*dy-actual.width/2,y:py+sn*dx+cs*dy-actual.height/2};
      return {shape:box,text};
    }
    return Object.assign(resize,{permissiveConnectors:true,repositionManualArrow});
  }
  function planWithRoutes(elements,ids,opts,measurer,lockedGroups,shapeStrategy=null,editStart=null){
    const captions=new Map(),strict=!shapeStrategy?.permissiveConnectors;
    let index;
    const routes={
      inspect(a,caption){
        const metrics=globalThis.RevFitMetrics;
        if(!isManagedArrow(a))return "managedConnector";
        if(!strict&&!caption)return null; // The existing lightweight scale path.
        if(!metrics?.canonicalRoute||!metrics.nativeBounds||!metrics.wrap||!metrics.ink)return "managedConnector";
        let checked;
        try{checked=(index??=org().bindingIndex(elements,lockedGroups)).inspect(a);}
        catch{return "incompleteBinding";}
        if(checked.reason==="locked")return "lockedConnector";
        if(checked.reason==="binding")return "incompleteBinding";
        if(checked.reason||checked.label!==(caption??null))return "managedConnector";
        if(caption){
          const l=caption;
          if(!l.originalText?.trim()||!l.fontSize||!finite(l.lineHeight)||l.lineHeight<=0||l.lineHeight>5)return "managedConnector";
          captions.set(a.id,{a,l,state:captionState(a,l)});
        }
        return null;
      },
      reposition(a,byId,resized,projectedMap){
        return reproject(a,byId,resized,strict||captions.has(a.id)?projectedMap():null,strict);
      }
    };
    const out=globalThis.RevEditorFit.plan(elements,ids,opts,measurer,lockedGroups,shapeStrategy,editStart,false,routes);
    for(const id of captions.keys())if(!out.managed.has(id))captions.delete(id);
    return {...out,captions,lockedGroups};
  }
  const plan=(elements,ids,opts,measure,locks)=>planWithRoutes(elements,ids,null,measure,locks,strategy(options(opts)));
  const fitPlan=(elements,ids,opts,measure,locks,editStart,restore=null)=>planWithRoutes(elements,ids,opts,measure,locks,restore,editStart);
  Object.defineProperty(globalThis,"RevEditorScale",{value:Object.freeze({options,plan,fitPlan,legacyPlan,requiresVerification,
    verifyRoutes,verifyFitRoutes,verifyFitRoutesNow}),configurable:true});
})();
