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
  function reproject(a,byId,resized,captionScene=null){
    if(!isManagedArrow(a)||!Array.isArray(a.points)||a.points.length<2||a.points.length>256||
       !a.points.every(xy)||a.elbowed||a.locked||a.boundElements?.length&&!captionScene||Math.abs(a.angle||0)>EPS)fail("complexConnector");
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
    const entersAtPort=(h,p,q)=>!(captionScene&&h.type==="rectangle"&&h.roundness)&&entersHull(h,p,q);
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
    if(captionScene){
      // Native Redo resolves both orbit tips before it rewraps a caption.
      // Check that the source is still attached, then preview that same
      // projection now, before testing the hull, label and actual ink.
      try{
        const canonical=globalThis.RevFitMetrics.canonicalRoute,oldRoute=canonical(a,byId);
        if(!isManagedArrow({...a,...oldRoute})||Math.abs(oldRoute.width-a.width)>EPS||Math.abs(oldRoute.height-a.height)>EPS)fail("routeCollision");
        const projected=ABS(canonical({...a,...geometry(out)},captionScene));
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
  // Elbow route interiors are allowed to recalculate, but a manually fixed
  // segment must keep its axis and world lane. Native stores those points
  // relative to the first tip, so raw offsets cannot be compared directly.
  function fixedLanes(segments,x,y,n){
    if(segments==null)return [];
    if(!Array.isArray(segments)||segments.length>n-1)return null;
    const seen=new Set(),out=[];
    for(const s of segments){
      if(!Number.isInteger(s?.index)||s.index<1||s.index>=n||seen.has(s.index)||!xy(s.start)||!xy(s.end))return null;
      const dx=Math.abs(s.start[0]-s.end[0]),dy=Math.abs(s.start[1]-s.end[1]);
      if(dx<=EPS&&dy<=EPS||dx>EPS&&dy>EPS)return null;
      out.push([dx<=EPS?"x":"y",dx<=EPS?x+s.start[0]:y+s.start[1]]);seen.add(s.index);
    }
    return out;
  }
  function resizeCaptionedWire(a,projected,caption){
    const {moveBoundArrow}=globalThis.RevFitMetrics||{};
    if(!moveBoundArrow||(!a.elbowed&&a.fixedSegments?.length)||a.lastCommittedPoint||Math.abs(a.angle||0)>EPS||
       !Array.isArray(a.points)||a.points.length<2||a.points.length>256||!a.points.every(xy)||
       ![a.x,a.y,a.width,a.height].every(finite)||Math.hypot(...a.points[0])>EPS)return null;
    const previousLanes=a.elbowed?fixedLanes(a.fixedSegments,a.x,a.y,a.points.length):[];
    if(!previousLanes)return null;
    const bindings=[a.startBinding,a.endBinding].filter(Boolean);
    if(!bindings.length||bindings.some(b=>!xy(b.fixedPoint)||!["orbit","inside"].includes(b.mode)||!projected.has(b.elementId)))return null;
    try{
      // Native drag/resize projects both tips and runs the native wrapping
      // algorithm. A self-loop's non-elbow path must keep user waypoints
      // rather than translate them as part of moving its common owner.
      const {geometry:g,text}=moveBoundArrow(a,projected,caption,null,false);
      if(!g||!Array.isArray(g.points)||g.points.length<2||g.points.length>256||(!a.elbowed&&g.points.length!==a.points.length)||
         !g.points.every(xy)||![g.x,g.y,g.width,g.height].every(finite)||g.width<0||g.height<0||
         !text||![text.x,text.y,text.width,text.height].every(finite)||text.width<0||text.height<0||
         typeof text.text!=="string"||text.text.replace(/\s/g,"")!==caption.originalText.replace(/\s/g,""))return null;
      const world=ABS({...a,...g}),before=ABS(a),last=world.length-1,tail=before.at(-1);
      if((!a.startBinding&&Math.hypot(world[0][0]-before[0][0],world[0][1]-before[0][1])>EPS)||
         (!a.endBinding&&Math.hypot(world[last][0]-tail[0],world[last][1]-tail[1])>EPS))return null;
      if(a.elbowed){
        const lanes=fixedLanes(g.fixedSegments,g.x,g.y,g.points.length);
        if(!lanes||lanes.length!==previousLanes.length||lanes.some(([axis,p],i)=>axis!==previousLanes[i][0]||Math.abs(p-previousLanes[i][1])>EPS)||
           world.some(([x,y],i)=>i&&Math.abs(x-world[i-1][0])>EPS&&Math.abs(y-world[i-1][1])>EPS))return null;
      }else if(world.slice(1,-1).some(([x,y],i)=>Math.hypot(x-before[i+1][0],y-before[i+1][1])>EPS)||
         world.some((p,i)=>i&&Math.hypot(p[0]-world[i-1][0],p[1]-world[i-1][1])<=EPS))return null;
      const moved=world.length!==before.length||world.some(([x,y],i)=>Math.hypot(x-before[i][0],y-before[i][1])>EPS);
      const handles=a.elbowed&&(JSON.stringify(g.fixedSegments)!==JSON.stringify(a.fixedSegments)||
        g.startIsSpecial!==a.startIsSpecial||g.endIsSpecial!==a.endIsSpecial);
      const next={x:text.x,y:text.y,width:text.width,height:text.height,text:text.text};
      const label=Object.keys(next).some(k=>next[k]!==caption[k])?{id:caption.id,patch:next}:null;
      return moved||handles||label?{wire:moved||handles?g:null,caption:label}:null;
    }catch{return null;}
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
    if(captions.size){
      try{
        const profiles=await org().prepareArrowLabels([...captions.values()].map(p=>p.l),globalThis.document,guard);
        guard();
        for(const [id,{a,l}] of captions){
          try{
            const profile=profiles.get(l.id);
            if(!profile){drop(id);continue;}
            const at=org().projectArrowLabel({...a,...plan.patches.get(id)},l,profile);
            if(didMove(l,at)||l.text!==at.text)plan.patches.set(l.id,at);
          }catch{drop(id);}
        }
      }catch{guard();for(const id of captions.keys())drop(id);}
    }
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
    return Object.assign(resize,{permissiveConnectors:true,isManagedArrow,repositionManualArrow});
  }
  function plan(elements,ids,opts,measurer,lockedGroups){
    const scale=strategy(options(opts)),captions=new Map(),manual=new Map();
    let index,manualChars=0;
    scale.allowCaption=(a,labels,by,locked,measure)=>{
      const metrics=globalThis.RevFitMetrics;
      if(!hasRoute(a)){
        if(manual.has(a.id))return true;
        const [l]=labels, ref=a.boundElements?.length===1&&a.boundElements[0];
        if(!metrics?.moveBoundArrow||labels.length!==1||ref?.id!==l.id||ref.type!=="text"||locked(l)||
           ![l.fontSize,l.lineHeight,l.x,l.y,l.width,l.height].every(finite)||l.fontSize<=0||l.lineHeight<=0||l.lineHeight>5||
           typeof l.originalText!=="string"||!l.originalText.trim()||l.originalText.length>8192||manualChars+l.originalText.length>40000||
           typeof l.text!=="string"||l.text.replace(/\s/g,"")!==l.originalText.replace(/\s/g,""))return false;
        // Require reciprocal ownership at each present endpoint. Rotation
        // and a genuinely unbound second point are normal native geometry.
        if([a.startBinding,a.endBinding].some(b=>b&&!(by.get(b.elementId)?.boundElements||[]).some(r=>r.type==="arrow"&&r.id===a.id)))return false;
        // Register the actual text font with the existing geometry wait,
        // so a cold font produces one final resize rather than an extra undo.
        try{measure(l,l.originalText);}catch{return false;}
        manualChars+=l.originalText.length;manual.set(a.id,l);return true;
      }
      if(!isManagedArrow(a)||!metrics?.canonicalRoute||!metrics.nativeBounds||!metrics.wrap||!metrics.ink)return false;
      try{
        const {label:l}=(index??=org().bindingIndex(elements,lockedGroups)).inspect(a);
        if(!l?.originalText?.trim()||!l.fontSize||!finite(l.lineHeight)||l.lineHeight<=0||l.lineHeight>5)return false;
        captions.set(a.id,{a,l,state:captionState(a,l)});return true;
      }catch{return false;}
    };
    scale.repositionManualArrow=(a,byId,resized,resizeEndpoint,projectedMap)=>manual.has(a.id)
      ?resizeCaptionedWire(a,projectedMap(),manual.get(a.id)):repositionManualArrow(a,byId,resized,resizeEndpoint,projectedMap);
    scale.repositionManagedArrow=(a,byId,resized,projectedMap)=>
      reproject(a,byId,resized,captions.has(a.id)?projectedMap():null);
    const out=globalThis.RevEditorFit.plan(elements,ids,null,measurer,lockedGroups,scale);
    for(const id of captions.keys())if(!out.managed.has(id))captions.delete(id);
    return {...out,captions,lockedGroups};
  }
  Object.defineProperty(globalThis,"RevEditorScale",{value:Object.freeze({options,plan,legacyPlan,requiresVerification,verifyRoutes}),configurable:true});
})();
