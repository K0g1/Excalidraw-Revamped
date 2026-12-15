/* Optimize bindings without moving either owner. All points here are in scene
 * coordinates until the final conversion back to native element-local data. */
(() => {
  "use strict";
  const EPS=1e-6, finite=Number.isFinite, clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]), xy=p=>Array.isArray(p)&&p.length===2&&p.every(finite);
  const same=(a,b)=>Math.abs(a-b)<EPS;
  const types=new Set(["rectangle","ellipse","diamond","text","image","stickynote","embeddable","iframe"]);
  function body(e){
    if(!e||!types.has(e.type)||e.containerId||e.arc||![e.x,e.y,e.width,e.height,e.angle??0].every(finite)||e.width<EPS||e.height<EPS)return null;
    const a=e.width/2,b=e.height/2,c=Math.cos(e.angle||0),s=Math.sin(e.angle||0);
    const side=Math.min(e.width,e.height),round=e.roundness;
    const radius=e.type!=="rectangle"||!round?0:Math.min(side/4,round.type===3?Math.max(0,round.value??32):side/4);
    return {id:e.id,type:e.type,a,b,c,s,radius,x:e.x+a,y:e.y+b};
  }
  function local(k,p){const dx=p[0]-k.x,dy=p[1]-k.y;return [k.c*dx+k.s*dy,-k.s*dx+k.c*dy];}
  function world(k,p){return [k.x+k.c*p[0]-k.s*p[1],k.y+k.s*p[0]+k.c*p[1]];}
  function closest(k,p){
    const [x,y]=local(k,p),X=Math.abs(x),Y=Math.abs(y),{a,b}=k;
    let u=X,v=Y;
    if(k.type==="ellipse"){
      if((X/a)**2+(Y/b)**2>1){
        // Euclidean projection onto an ellipse (not a center-ray intercept).
        const aa=a*a,bb=b*b;
        let lo=0,hi=Math.hypot(a*X,b*Y);
        for(let i=0;i<45;i++){
          const t=(lo+hi)/2,f=(a*X/(t+aa))**2+(b*Y/(t+bb))**2;
          if(f>1)lo=t;else hi=t;
        }
        u=aa*X/(hi+aa);v=bb*Y/(hi+bb);
      }
    }else if(k.type==="diamond"){
      if(X/a+Y/b>1){const t=clamp(((a-X)*a+Y*b)/(a*a+b*b),0,1);u=a*(1-t);v=b*t;}
    }else{
      // Rounded rectangle = inset rectangle plus a disk. Its flat ranges
      // remain eligible for a perfectly horizontal / vertical shortest path.
      const r=k.radius,ix=Math.min(X,a-r),iy=Math.min(Y,b-r),dx=X-ix,dy=Y-iy,d=Math.hypot(dx,dy);
      if(d>r){u=ix+dx*r/d;v=iy+dy*r/d;}
    }
    return world(k,[Math.sign(x)*u,Math.sign(y)*v]);
  }
  function port(k,b){
    if(b.mode!=="inside")return null;
    const [u,v]=b.fixedPoint;return world(k,[(2*u-1)*k.a,(2*v-1)*k.b]);
  }
  function fraction(k,p){const [u,v]=local(k,p);return [clamp(.5+u/(2*k.a),0,1),clamp(.5+v/(2*k.b),0,1)];}
  // Point farthest along a world-space direction. This gives a supporting
  // plane and a certified lower bound on the gap between two convex bodies.
  function support(k,d){
    const u=d[0]*k.c+d[1]*k.s,v=-d[0]*k.s+d[1]*k.c;
    let x,y;
    if(k.type==="ellipse"){const z=Math.hypot(k.a*u,k.b*v);x=k.a*k.a*u/z;y=k.b*k.b*v/z;}
    else if(k.type==="diamond"){const horizontal=Math.abs(k.a*u)>=Math.abs(k.b*v);x=horizontal?Math.sign(u)*k.a:0;y=horizontal?0:Math.sign(v)*k.b;}
    else{x=Math.sign(u)*(k.a-k.radius)+k.radius*u;y=Math.sign(v)*(k.b-k.radius)+k.radius*v;}
    return world(k,[x,y]);
  }
  const sub=(v,w)=>[v[0]-w[0],v[1]-w[1]],dot=(u,v)=>u[0]*v[0]+u[1]*v[1];
  // Alternating projection can converge slowly near a grazing contact.
  // Track witnesses on the two shapes and reduce their 2D Minkowski simplex
  // until the upper/lower gap closes (or the hull proves intersection).
  function refine(A,B,p,q){
    let simplex=[{p,q,v:sub(p,q)}];
    for(let i=0;i<48;i++){
      const len=dist(p,q);if(len<EPS)return [p,p];
      const d=[(q[0]-p[0])/len,(q[1]-p[1])/len],u=support(A,d),v=support(B,[-d[0],-d[1]]);
      if(len-dot(sub(v,u),d)<1e-5)break;
      simplex.push({p:u,q:v,v:sub(u,v)});
      if(simplex.length===3){
        const cross=(a,b)=>a[0]*b[1]-a[1]*b[0],V=simplex.map(s=>s.v),signs=V.map((y,k)=>cross(y,V[(k+1)%3]));
        if(Math.abs(cross(sub(V[1],V[0]),sub(V[2],V[0])))>1e-14&&(signs.every(z=>z>=0)||signs.every(z=>z<=0)))return [p,p];
      }
      let best=Infinity,chosen,ap,bq;
      for(let j=0;j<simplex.length;j++)for(let k=j+1;k<simplex.length;k++){
        const l=simplex[j],r=simplex[k],seg=sub(r.v,l.v),t=clamp(-dot(l.v,seg)/(dot(seg,seg)||1),0,1);
        const mix=(a,b)=>[a[0]*(1-t)+b[0]*t,a[1]*(1-t)+b[1]*t],P=mix(l.p,r.p),Q=mix(l.q,r.q),len=dist(P,Q);
        if(len<best){best=len;chosen=t===0?[l]:t===1?[r]:[l,r];ap=P;bq=Q;}
      }
      simplex=chosen;p=ap;q=bq;
    }
    return [p,q];
  }
  // Alternating metric projections converge to the closest pair of two
  // disjoint closed convex bodies. Begin at the midpoint to choose a central,
  // reproducible representative when parallel faces have many equal minima.
  function closestPair(A,B,forceA=null,forceB=null){
    if(forceA)return [forceA,forceB||closest(B,forceA)];
    if(forceB)return [closest(A,forceB),forceB];
    if(A.c===1&&B.c===1&&!A.s&&!B.s&&![A.type,B.type].some(t=>t==="ellipse"||t==="diamond")){
      for(const [n,t,h,v] of [["x","y","a","b"],["y","x","b","a"]]){
        const dir=Math.sign(B[n]-A[n]);
        if(!dir||Math.abs(B[n]-A[n])<=A[h]+B[h])continue;
        const lo=Math.max(A[t]-A[v]+A.radius,B[t]-B[v]+B.radius),hi=Math.min(A[t]+A[v]-A.radius,B[t]+B[v]-B.radius);
        if(lo<=hi){
          const z=(lo+hi)/2,i=A[n]+dir*A[h],j=B[n]-dir*B[h];
          return n==="x"?[[i,z],[j,z]]:[[z,i],[z,j]];
        }
      }
    }
    const mid=[(A.x+B.x)/2,(A.y+B.y)/2];
    let q=closest(B,mid),p=closest(A,q);
    for(let i=0;i<64;i++){
      const n=closest(B,p),m=closest(A,n);const stable=dist(n,q)+dist(m,p)<EPS;
      q=n;p=m;if(stable)break;
    }
    return refine(A,B,p,q);
  }
  function validBinding(b){
    return b&&typeof b.elementId==="string"&&(b.mode==null||b.mode==="orbit"||
      b.mode==="inside"&&xy(b.fixedPoint)&&b.fixedPoint.every(v=>v>=0&&v<=1))&&
      (b.gap==null||finite(b.gap)&&b.gap>=0&&b.gap<=32);
  }
  function bounds(e){
    let x=e.x,y=e.y,w=e.width,h=e.height;
    if(Array.isArray(e.points)&&e.points.length){
      let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
      for(const p of e.points){if(!xy(p))throw Error("A drawing contains invalid points. Nothing was optimized.");l=Math.min(l,p[0]);r=Math.max(r,p[0]);t=Math.min(t,p[1]);b=Math.max(b,p[1]);}
      x+=l;y+=t;w=r-l;h=b-t;
    }
    if(![x,y,w,h,e.angle??0].every(finite)||Math.abs(x)>1e9||Math.abs(y)>1e9||w<0||h<0||w>1e8||h>1e8)throw Error("A drawing contains invalid bounds. Nothing was optimized.");
    const c=Math.abs(Math.cos(e.angle||0)),s=Math.abs(Math.sin(e.angle||0)),W=c*w+s*h,H=c*h+s*w;
    const pad=2+(e.strokeWidth||1)/2+2.5*(e.roughness||0);
    return {id:e.id,owner:e.containerId,x0:x+(w-W)/2-pad,y0:y+(h-H)/2-pad,x1:x+(w+W)/2+pad,y1:y+(h+H)/2+pad};
  }
  function boxIndex(){
    const cells=new Map(),big=[],boxes=[];let stamp=0;
    function walk(l,t,r,b,f){
      l=Math.floor(l/192);t=Math.floor(t/192);r=Math.floor(r/192);b=Math.floor(b/192);
      if(![l,t,r,b].every(Number.isSafeInteger))throw Error("Could not verify these drawing coordinates safely.");
      if((r-l+1)*(b-t+1)>128)return null;
      for(let x=l;x<=r;x++)for(let y=t;y<=b;y++){
        const k=Math.abs(x)<8388608&&Math.abs(y)<8388608?x*16777216+y:x+":"+y;
        if(f(k))return true;
      }
      return false;
    }
    // A blocked alternate corridor only needs a single witness. Avoid
    // materializing thousands of boxes for every long diagonal candidate.
    const query=(a,b,pad,visit)=>{
      const l=Math.min(a[0],b[0])-pad,t=Math.min(a[1],b[1])-pad,r=Math.max(a[0],b[0])+pad,h=Math.max(a[1],b[1])+pad;
      const tick=++stamp,check=e=>{
        if(e.seen===tick)return false;
        e.seen=tick;const o=e.box;
        return o.x0<=r&&o.y0<=h&&o.x1>=l&&o.y1>=t&&visit(o);
      };
      if(big.some(check))return true;
      return walk(l,t,r,h,k=>cells.get(k)?.some(check))??boxes.some(check);
    };
    query.add=o=>{
      const entry={box:o,seen:0};boxes.push(entry);
      if(walk(o.x0,o.y0,o.x1,o.y1,k=>{if(!cells.has(k))cells.set(k,[]);cells.get(k).push(entry);})===null)big.push(entry);
    };
    return query;
  }
  function intersects(a,b,o,g){
    let lo=0,hi=1;
    for(const [j,min,max] of [[0,o.x0-g,o.x1+g],[1,o.y0-g,o.y1+g]]){
      const d=b[j]-a[j];
      if(Math.abs(d)<EPS){if(a[j]<min||a[j]>max)return false;continue;}
      const v=(min-a[j])/d,w=(max-a[j])/d;lo=Math.max(lo,Math.min(v,w));hi=Math.min(hi,Math.max(v,w));if(lo>hi)return false;
    }
    return true;
  }
  function caption(l,position){
    const pad=globalThis.RevEditorOrganize.labelPadding;
    return {id:l.id,owner:l.containerId,x0:position.x-pad,y0:position.y-pad,
      x1:position.x+(position.width??l.width)+pad,y1:position.y+(position.height??l.height)+pad};
  }
  function routeLength(points){
    // Exact for a polyline. For an interpolating curve these chords are
    // a lower bound: prefer the safe old route if the saving is uncertain.
    let length=0;
    for(let i=1;i<points.length;i++)length+=dist(points[i-1],points[i]);
    return length;
  }
  function attachedTip(a,b,k,p,map){
    // A stale imported arrow can claim bindings yet end far short of the
    // shape. That apparent shortcut is not a working connection.
    const tip=[a.x+p[0],a.y+p[1]],anchor=port(k,b);
    // Native fixed points can shift .5 to .5001 on either axis. Orbit
    // projections onto angled and rounded sides need not be exactly one
    // perpendicular gap away. Reject only clearly detached tips, allowing
    // the full supported 32-unit gap or a thick stroke's corner offset.
    if(anchor){
      if(dist(tip,anchor)<=EPS)return true;
      const fixedPoint=b.fixedPoint.map(v=>Math.abs(v-.5)<1e-4?.5001:v);
      return dist(tip,port(k,{...b,fixedPoint}))<=EPS;
    }
    const reach=Math.max(32,Math.SQRT2*(5+(map.get(k.id).strokeWidth??1)/2));
    return dist(tip,closest(k,tip))<=reach+EPS;
  }
  function straight(A,B,fa,fb,query,wires,e,label,map,profile){
    const pair=closestPair(A,B,fa,fb),gap=3+(e.strokeWidth||1)/2+2*(e.roughness||0);
    if(dist(...pair)<EPS)return null; // overlapping endpoints / self-links
    const org=globalThis.RevEditorOrganize;
    function inspect(pair,limit=1){
      const [p,q]=pair,hits=[];
      query(p,q,gap,o=>o.id!==A.id&&o.id!==B.id&&o.owner!==A.id&&o.owner!==B.id&&
        intersects(p,q,o,gap)&&hits.push(o)>=limit);
      if(hits.length)return {hits};
      const delta=geometry(e,A,B,pair,map);
      if(!delta)return {hits};
      if(!label)return {delta};
      // Check the actual native text position *after* orbit projection. A
      // clear centerline can still place a long word over a box or another
      // relationship. The displaced word may be wider than the obstruction.
      const arrow={...e,...delta},position=org.projectArrowLabel(arrow,label,profile),box=caption(label,position);
      const corner=[box.x0,box.y0],opposite=[box.x1,box.y1];
      const obstruction=o=>{
        if(o.wire?!intersects(o.wire.p,o.wire.q,box,o.wire.pad):!overlaps(box,o,2))return false;
        const w=(box.x1-box.x0)/2,h=(box.y1-box.y0)/2;
        return hits.push({x0:o.x0-w,y0:o.y0-h,x1:o.x1+w,y1:o.y1+h})>=limit;
      };
      if(!query(corner,opposite,gap,obstruction))wires(corner,opposite,gap,obstruction);
      if(hits.length||!org.labelTipsClear(arrow,{x:box.x0,y:box.y0,width:box.x1-box.x0,height:box.y1-box.y0}))return {hits};
      return {delta,position,box};
    }
    const first=inspect(pair,12);if(first.delta)return first;
    // Before leaving an intentional detour alone, try straight corridors:
    // either side of each obstruction, then projected facing ports. All
    // candidates are checked against the entire scene; no elbow is invented.
    if(fa&&fb)return null; // Unique fixed ports leave no alternate corridor.
    const candidates=[],seen=new Set([pair.join()]);
    const add=(p,q)=>{
      const key=[p,q].join();
      if(!seen.has(key)&&dist(p,q)>EPS){seen.add(key);candidates.push([p,q]);}
    };
    const pSide=(k,at)=>closest(k,at);
    for(const o of first.hits){
      for(const y of [o.y0-gap-1,o.y1+gap+1])add(fa||pSide(A,[B.x,y]),fb||pSide(B,[A.x,y]));
      for(const x of [o.x0-gap-1,o.x1+gap+1])add(fa||pSide(A,[x,B.y]),fb||pSide(B,[x,A.y]));
    }
    for(const k of [A,B])for(const f of [-.85,-.45,0,.45,.85]){
      const dx=k===A?B.x-A.x:A.x-B.x,dy=k===A?B.y-A.y:A.y-B.y,d=Math.hypot(dx,dy)||1,span=Math.max(k.a,k.b)*2;
      const v=pSide(k,[k.x+dx-f*span*dy/d,k.y+dy+f*span*dx/d]);
      add(k===A&&!fa?v:fa||closest(A,v),k===B&&!fb?v:fb||closest(B,v));
    }
    if(label){
      // On broad facing edges a small diagonal can leave both tips visible
      // where the absolute shortest line would disappear under the label.
      const dx=B.x-A.x,dy=B.y-A.y,d=Math.hypot(dx,dy)||1,span=Math.max(A.a,A.b,B.a,B.b);
      for(const f of [-1,-.65,.65,1]){
        const x=f*span*dy/d,y=f*span*dx/d;
        add(fa||pSide(A,[B.x-x,B.y+y]),fb||pSide(B,[A.x+x,A.y-y]));
      }
    }
    candidates.sort((u,v)=>dist(...u)-dist(...v));
    // Reject a port on a back face: its path into the open corridor must
    // initially travel away from the shape, never through its label.
    const exits=(k,p,q)=>{
      const d=dist(p,q),step=Math.min(1,d/3),t=step/d;
      const next=[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
      return dist(next,closest(k,next))>step*1e-4;
    };
    for(const [p,q] of candidates){
      if(!fa&&!exits(A,p,q)||!fb&&!exits(B,q,p))continue;
      const trial=inspect([p,q]);if(trial.delta)return trial;
    }
    return null;
  }
  function geometry(a,A,B,pair,map){
    const [p,q]=pair,len=dist(p,q),dx=(q[0]-p[0])/len,dy=(q[1]-p[1])/len;
    const bind=(b,k,pt)=>{if(b.mode==="inside")return b;const f=fraction(k,pt);return xy(b.fixedPoint)&&dist(b.fixedPoint,f)<EPS?b:{...b,fixedPoint:f};};
    const sb=bind(a.startBinding,A,p),eb=bind(a.endBinding,B,q);
    const sg=sb.mode==="inside"?0:Math.min(sb.gap??4,len/3),eg=eb.mode==="inside"?0:Math.min(eb.gap??4,len/3);
    const x=p[0]+dx*sg,y=p[1]+dy*sg,X=q[0]-dx*eg-x,Y=q[1]-dy*eg-y;
    let delta={x,y,width:Math.abs(X),height:Math.abs(Y),points:[[0,0],[X,Y]],startBinding:sb,endBinding:eb};
    // Use the packaged editor's binding logic so native history/redo uses
    // exactly the geometry we previewed. Both original bindings survive.
    const canonical=globalThis.RevFitMetrics?.canonicalRoute;
    if(canonical)delta={...delta,...canonical({...a,...delta},map)};
    if(![delta.x,delta.y,delta.width,delta.height].every(finite)||delta.points?.length!==2||!delta.points.every(xy)||dist(...delta.points)<EPS)return null;
    return delta;
  }
  function eligible(a,locks){
    if(a.locked||Object.hasOwn(locks,a.id)&&locks[a.id]||a.groupIds?.some(id=>Object.hasOwn(locks,id)&&locks[id]))return "locked";
    if(a.elbowed||a.lastCommittedPoint||a.fixedSegments?.length||a.boundElements?.length||a.groupIds?.length||a.frameId||
       Math.abs(a.angle||0)>EPS||!Array.isArray(a.points)||a.points.length<2||a.points.length>256||!a.points.every(xy)||
       !same(a.points[0][0],0)||!same(a.points[0][1],0))return "special";
    if(!validBinding(a.startBinding)||!validBinding(a.endBinding)||a.startBinding.elementId===a.endBinding.elementId)return "binding";
    return null;
  }
  async function plan(elements,ids,locks={},guard=()=>{},doc=globalThis.document){
    if(elements.length>12000)throw Error("Optimize connections supports up to 12,000 items on a board.");
    const org=globalThis.RevEditorOrganize;
    if(!org?.bindingIndex)throw Error("Native binding verification is unavailable. Nothing was optimized.");
    const {all,inspect}=org.bindingIndex(elements,locks),shapes=new Map(),patches=new Map(),selected=new Set(ids);
    const result={changed:0,unchanged:0,skipped:0,reasons:{}},skip=r=>{result.skipped++;result.reasons[r]=(result.reasons[r]||0)+1;};
    let t=performance.now();
    const yieldIfBusy=async()=>{if(performance.now()-t>10){await new Promise(r=>setTimeout(r,0));guard();t=performance.now();}};
    let measured=0;
    for(const e of all.values()){
      const b=body(e);if(b)shapes.set(e.id,b);
      if((++measured&63)===0)await yieldIfBusy();
    }
    const pending=new Map(),movingText=new Set();
    for(const a of all.values()){
      if(a.type!=="arrow")continue;
      const from=a.startBinding?.elementId,to=a.endBinding?.elementId;
      if(selected.size&&!selected.has(a.id)&&!selected.has(from)&&!selected.has(to))continue;
      await yieldIfBusy();
      const {reason,label}=inspect(a),A=shapes.get(from),B=shapes.get(to);
      if(reason||!A||!B||from===to){skip(reason||"binding");continue;}
      pending.set(a.id,{a,A,B,label,length:routeLength(a.points)});
      if(label)movingText.add(label.id);
    }
    if(!pending.size){guard();return {patches,result};}
    const profiles=await org.prepareArrowLabels([...movingText].map(id=>all.get(id)),doc,guard);guard();
    const query=boxIndex(),wires=boxIndex(),changed=new Set();let segments=0;
    function reserveWire(a){
      // Cheap corridor hints, including the spans of a bent wire. Never
      // rely on the chords for safety: the final ink check below also
      // tests real curves, marker paths and inaccessible fixed wires.
      if(!movingText.size||a.angle||!Array.isArray(a.points)||a.points.length<2||a.points.length>256||
         segments+a.points.length>30000||!a.points.every(xy))return;
      const pad=3+(a.strokeWidth||1)/2+2*(a.roughness||0);
      let p;
      for(const [x,y] of a.points){
        const q=[a.x+x,a.y+y];
        if(p){
          wires.add({id:a.id,wire:{p,q,pad},x0:Math.min(p[0],q[0])-pad,y0:Math.min(p[1],q[1])-pad,
            x1:Math.max(p[0],q[0])+pad,y1:Math.max(p[1],q[1])+pad});
          segments++;
        }
        p=q;
      }
    }
    function reserveText(l){
      const a=all.get(l.containerId);
      if(a?.type!=="arrow")return query.add(bounds(l));
      const b=org.arrowTextBox(a,l);
      query.add({id:l.id,owner:a.id,x0:b.x,y0:b.y,x1:b.x+b.width,y1:b.y+b.height});
    }
    // Moving captions must not obstruct their own wire at the old location.
    // Reserve fixed text first, then projected captions in stable order.
    for(const e of all.values()){
      if(e.type==="arrow"){if(!pending.has(e.id))reserveWire(e);}
      else if(e.type==="text"&&e.containerId){if(!movingText.has(e.id))reserveText(e);}
      else query.add(bounds(e));
      if((++measured&31)===0)await yieldIfBusy();
    }
    const jobs=[...pending.values()].sort((l,r)=>{
      if(!l.label||!r.label)return Number(!!r.label)-Number(!!l.label);
      return l.a.id<r.a.id?-1:l.a.id>r.a.id?1:0;
    });
    // A sampled straight line can be longer than the existing path. Verify the
    // actual old ink, including curves, masks and heads, before lengthening
    // any connection. Batch this lazily, never once per connector.
    let clearOriginals;
    async function originalClear(id){
      if(!clearOriginals){
        clearOriginals=new Set();
        for(const {a,A,B,length} of jobs){
          if((++measured&63)===0)await yieldIfBusy();
          if(length>EPS&&attachedTip(a,a.startBinding,A,a.points[0],all)&&
             attachedTip(a,a.endBinding,B,a.points.at(-1),all))clearOriginals.add(a.id);
        }
        await org.verifyRoutes(elements,new Map(),clearOriginals,guard,[],{
          includeUnpatchedManaged:false,rejectEdge:(key,owner)=>{clearOriginals.delete(key);clearOriginals.delete(owner);}
        });
      }
      return clearOriginals.has(id);
    }
    for(const {a,A,B,label,length} of jobs){
      await yieldIfBusy();
      const route=straight(A,B,port(A,a.startBinding),port(B,a.endBinding),query,wires,a,label,all,profiles.get(label?.id));
      if(!route){
        skip("obstructed");if(label)reserveText(label);reserveWire(a);continue;
      }
      const {delta,position,box}=route;
      if(length>EPS&&dist(...delta.points)>length+EPS&&await originalClear(a.id)){
        result.unchanged++;if(label)reserveText(label);reserveWire(a);continue;
      }
      if(label){
        query.add(box);
        if(Object.keys(position).some(k=>k==="text"?label[k]!==position[k]:!same(label[k],position[k])))patches.set(label.id,position);
      }
      const candidate={...a,...delta};
      reserveWire(candidate);
      const noChange=a.points.length===2&&same(a.x,delta.x)&&same(a.y,delta.y)&&same(a.width,delta.width)&&same(a.height,delta.height)&&
        a.points.every((p,i)=>dist(p,delta.points[i])<EPS)&&delta.startBinding===a.startBinding&&delta.endBinding===a.endBinding;
      if(!noChange){
        const meta=org.stampRoute(candidate);
        if(meta!==a.customData)delta.customData=meta;
        patches.set(a.id,delta);
      }
      if(noChange&&(!label||!patches.has(label.id)))result.unchanged++;
      else changed.add(a.id);
    }
    // Reject an obstructed wire and its caption as a unit. Its *original*
    // ink and caption become obstacles again, so recheck surviving edits.
    for(let pass=0;changed.size;pass++){
      const rejected=new Set(),reserveOriginals=pass>=7;
      await org.verifyRoutes(elements,patches,changed,guard,[],{includeUnpatchedManaged:false,reserveOriginals,rejectEdge:id=>rejected.add(id)});
      if(!rejected.size)break;
      for(const id of rejected){
        changed.delete(id);patches.delete(id);
        const l=pending.get(id).label;if(l)patches.delete(l.id);
        skip("obstructed");
      }
      if(!movingText.size||reserveOriginals)break;
      guard();
    }
    guard();result.changed=changed.size;return {patches,result};
  }
  // Both drawing tools plan against a private copy and use only native objects.
  // No file access, DOM parsing, clipboard reads or executable outline markup.
  function plain(value,limit){
    if(typeof value!=="string"||value.length>limit)throw Error("Use at most "+limit+" characters.");
    if(!value.isWellFormed()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value))
      throw Error("Remove control characters from the text.");
    return value;
  }
  function outline(value){
    const lines=plain(value,12000).replace(/^\ufeff/,"").split(/\r\n?|[\n\u2028\u2029]/u);
    const rows=[],path=[];
    let kind="",unit=0,margin=null;
    for(const [i,line] of lines.entries()){
      if(!line.trim())continue;
      const invalid=msg=>{throw Error("Line "+(i+1)+": "+msg);};
      const indent=line.match(/^[ \t]*/)[0],n=indent.length;
      if(/^\s/u.test(line.slice(n)))invalid("indent with spaces or tabs.");
      if(n){
        const next=indent[0];
        if((kind&&kind!==next)||indent.includes(next===" "?"\t":" "))invalid("use either spaces or tabs throughout.");
        kind=next;
      }
      if(margin==null)margin=n;
      if(n<margin)invalid("the first point must be at the outermost level.");
      if(!unit&&n>margin)unit=kind==="\t"?1:n-margin;
      const depth=unit?(n-margin)/unit:0;
      if(!Number.isInteger(depth)||depth>path.length)invalid("match the previous indent or go one level deeper.");
      if(depth>=12)invalid("use at most 12 levels.");
      const text=line.slice(n).trim().replace(/^(?:[-+*•◦▪●‣–—]|\d+[.)])(?:\s+|$)/u,"").replace(/\t/g," ");
      if(!/[^\s\p{Cf}]/u.test(text))invalid("enter a label after the bullet.");
      if(text.length>256)invalid("shorten the label to 256 characters.");
      if(rows.length>=120)throw Error("Paste at most 120 points at a time.");
      const parent=depth?path[depth-1]:null;
      path.length=depth;path.push(rows.length);
      rows.push({text,depth,parent});
    }
    if(!rows.length)throw Error("Enter one or more points, one per line.");
    return rows;
  }
  function toolTarget(elements,ids,tool,locks={}){
    if(elements.length>12000)throw Error("Use a board with at most 12,000 elements.");
    const all=new Map,groups=new Set;
    for(const e of elements)if(!e.isDeleted){
      if(all.has(e.id))throw Error("The drawing has duplicate IDs.");
      all.set(e.id,e);
      if(e.locked)for(const g of e.groupIds||[])groups.add(g);
    }
    const locked=e=>e.locked||Object.hasOwn(locks,e.id)&&locks[e.id]||
      e.groupIds?.some(g=>groups.has(g)||Object.hasOwn(locks,g)&&locks[g]);
    const parent=e=>e&&["rectangle","ellipse","diamond","text"].includes(e.type)&&body(e)&&
      !locked(e)&&!e.angle&&!e.frameId&&!e.groupIds?.length&&e.opacity!==0&&
      (e.boundElements==null||Array.isArray(e.boundElements)&&e.boundElements.every(v=>v&&typeof v.id==="string"));
    const selected=ids.map(id=>all.get(id));
    if(selected.some(e=>!e))throw Error("The selection changed. Select the item again.");
    if(tool==="pasteOutline"){
      const owners=new Set(selected.map(e=>e.type==="text"&&e.containerId?all.get(e.containerId):e));
      const anchor=owners.size===1?[...owners][0]:null;
      return {all,anchor:parent(anchor)?anchor:null};
    }
    if(tool!=="insertStep")throw Error("Invalid drawing command.");
    const edge=selected[0];
    if(ids.length!==1||edge.type!=="arrow")throw Error("Select one arrow to insert a shape.");
    if(locked(edge))throw Error("Unlock the arrow before inserting a step.");
    if(edge.boundElements!=null&&(!Array.isArray(edge.boundElements)||edge.boundElements.length)||elements.some(e=>!e.isDeleted&&e.containerId===edge.id))
      throw Error("This arrow has a label. Choose an unlabelled arrow.");
    if(eligible(edge,locks)||edge.points.length!==2||edge.angle||edge.opacity===0||
       (!!edge.startArrowhead===!!edge.endArrowhead))
      throw Error("Choose a straight, one-way arrow with two bindings, outside groups and frames.");
    const owners=[edge.startBinding,edge.endBinding].map(b=>all.get(b.elementId));
    const valid=(b,i)=>parent(owners[i])&&xy(b.fixedPoint)&&b.fixedPoint.every(v=>v>=0&&v<=1)&&
      owners[i].boundElements?.filter(v=>v.id===edge.id).length===1&&
      owners[i].boundElements.some(v=>v.id===edge.id&&v.type==="arrow");
    if(![edge.startBinding,edge.endBinding].every(valid)||[...all.values()].some(e=>!owners.includes(e)&&e.boundElements?.some(v=>v.id===edge.id)))
      throw Error("Use an arrow between two unlocked, unrotated shapes or headings with intact bindings.");
    const org=globalThis.RevEditorOrganize;
    if(org?.hasManagedRoute(edge)&&!org.isManagedRoute(edge)){
      // A style-only change (e.g. dashed strokes) also changes the stamp.
      // Accept it only if both visible tips still match the bound native path.
      const native=globalThis.RevFitMetrics?.canonicalRoute?.(edge,all);
      if(native?.points?.length!==2||!native.points.every(([x,y],i)=>
        Math.hypot(native.x+x-edge.x-edge.points[i][0],native.y+y-edge.y-edge.points[i][1])<.025))
        throw Error("This edited arrow no longer matches its original bindings. Choose another straight arrow.");
    }
    return {all,edge,owners};
  }
  function makeElement(type,style={}){
    const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0]>>>1;
    return {type,id:crypto.randomUUID(),x:0,y:0,width:0,height:0,angle:0,strokeColor:"#1e1e1e",
      backgroundColor:"transparent",fillStyle:"solid",strokeWidth:2,strokeStyle:"solid",roughness:0,
      opacity:100,roundness:null,groupIds:[],frameId:null,index:null,seed:seed(),version:1,versionNonce:seed(),
      isDeleted:false,boundElements:[],updated:Date.now(),link:null,locked:false,...style};
  }
  function labelled(text,heading){
    const shape=makeElement("rectangle",{backgroundColor:heading?"#dbeafe":"#ffffff",strokeColor:heading?"#364789":"#475569",roundness:{type:3}});
    const label=makeElement("text",{containerId:shape.id,fontSize:heading?24:18,fontFamily:2,lineHeight:1.15,
      textAlign:"center",verticalAlign:"middle",autoResize:true,text,originalText:text,boundElements:null});
    const wrap=globalThis.RevFitMetrics?.wrap;
    if(!wrap)throw Error("This editor does not support native text measurement.");
    let measured=wrap(label,280);
    shape.width=measured.text.includes("\n")?290:clamp(Math.ceil(measured.width)+32,104,290);
    measured=wrap(label,shape.width-10);
    if(![measured.width,measured.height].every(finite)||measured.width>shape.width-9.5||measured.height<=0||measured.height>1500)
      throw Error("The label does not fit. Try a shorter line.");
    Object.assign(label,measured);shape.height=Math.max(54,Math.ceil(label.height)+26);
    shape.boundElements.push({type:"text",id:label.id});
    return {shape,label,children:[]};
  }
  function position({shape:s,label:l},x,y){
    s.x=x;s.y=y;l.x=x+(s.width-l.width)/2;l.y=y+(s.height-l.height)/2;
  }
  const binding=(e,fixedPoint)=>({elementId:e.id,mode:"orbit",fixedPoint,gap:4,focus:0});
  const routeRef=a=>({type:"arrow",id:a.id});
  function route(a,from,to,path,all){
    const [x,y]=path[0],xs=path.map(p=>p[0]),ys=path.map(p=>p[1]);
    const candidate={...a,x,y,points:path.map(p=>[p[0]-x,p[1]-y]),width:Math.max(...xs)-Math.min(...xs),
      height:Math.max(...ys)-Math.min(...ys),startBinding:from,endBinding:to};
    const canonical=globalThis.RevFitMetrics?.canonicalRoute;
    if(!canonical)throw Error("Native arrow measurement is unavailable.");
    const out={...candidate,...canonical(candidate,all)};
    if(!out.points.every(xy)||!out.points.every((p,i)=>!i||dist(p,out.points[i-1])>EPS))
      throw Error("The connector needs more space.");
    const stamp=globalThis.RevEditorOrganize?.stampRoute(out);
    if(stamp)out.customData=stamp;
    return out;
  }
  function newArrow(source){
    const a=makeElement("arrow",{startArrowhead:null,endArrowhead:"arrow",elbowed:false,lastCommittedPoint:null,strokeColor:"#475569"});
    // Do not copy links, foreign data, or the original identity onto a new edge.
    if(source)for(const k of ["strokeColor","backgroundColor","fillStyle","strokeWidth","strokeStyle","roughness","opacity","roundness","startArrowhead","endArrowhead"])
      if(Object.hasOwn(source,k))a[k]=source[k];
    return a;
  }
  const overlaps=(b,c,g=0)=>b.x1+g>c.x0&&b.x0-g<c.x1&&b.y1+g>c.y0&&b.y0-g<c.y1;
  function insertPlan({all,edge,owners:[left,right]},raw){
    const text=plain(raw,120).trim();
    if(!/[^\s\p{Cf}]/u.test(text)||/[\r\n\t\u2028\u2029]/u.test(raw))throw Error("Enter a single line for the new step.");
    const node=labelled(text,false),box=node.shape;
    const [p,q]=edge.points.map(([x,y])=>[edge.x+x,edge.y+y]),length=dist(p,q);
    if(length<16)throw Error("Move the connected shapes farther apart first.");
    const d=[(q[0]-p[0])/length,(q[1]-p[1])/length],cx=(p[0]+q[0])/2,cy=(p[1]+q[1])/2;
    const reach=Math.min(box.width/2/Math.abs(d[0]),box.height/2/Math.abs(d[1]));
    const obstacles=[...all.values()].filter(e=>e!==edge).map(bounds);
    const unrelated=obstacles.filter(b=>![left.id,right.id].includes(b.id)&&![left.id,right.id].includes(b.owner));
    const pad=2+(edge.strokeWidth||1)/2+2.5*(edge.roughness||0);
    if(unrelated.some(r=>intersects(p,q,r,pad)))
      throw Error("Choose an arrow that does not cross other items.");
    // Keep the original ports. For a narrow gap try a clear shelf on either
    // side of the pair. The two legs land at different ports on the near
    // face, in the same order as the outer endpoints. No neighbors move.
    const axis=Math.abs(d[0])>=Math.abs(d[1])?0:1,normal=1-axis;
    const size=[box.width,box.height],mid=[cx,cy],along=Math.sign(d[axis]);
    const spread=Math.min(size[axis]*.22,Math.abs(p[axis]-q[axis])*.28);
    const extents=e=>axis?[e.x,e.x+e.width]:[e.y,e.y+e.height];
    const limits=[...extents(left),...extents(right)];
    const candidates=length/2-reach>=28?[0]:[-1,1];
    all.set(box.id,box);
    for(const side of candidates){
      const center=mid.slice();
      if(side)center[normal]=(side>0?Math.max(...limits):Math.min(...limits))+side*(64+size[normal]/2);
      position(node,center[0]-box.width/2,center[1]-box.height/2);
      const space=bounds(box);
      if(obstacles.some(r=>overlaps(space,r,8)))continue;
      const contact=sign=>{
        if(!side)return [cx+sign*reach*d[0],cy+sign*reach*d[1]];
        const v=center.slice();v[axis]+=sign*along*spread;v[normal]-=side*size[normal]/2;
        return v;
      };
      const inner=sign=>binding(box,fraction(body(box),contact(sign)));
      const first=route(edge,edge.startBinding,inner(-1),[p,contact(-1)],all);
      const second=route(newArrow(edge),inner(1),edge.endBinding,[contact(1),q],all);
      // Test the actual re-aimed legs, including existing arrows (the native
      // ink verifier below checks all unrelated non-arrow elements).
      const clear=(a,goal,other)=>{
        const u=[a.x,a.y],v=[a.x+a.points[1][0],a.y+a.points[1][1]];
        return dist(u,v)>=16&&dot(a.points[1],goal)>0&&
          !intersects(u,v,bounds(other),pad)&&!unrelated.some(r=>intersects(u,v,r,pad));
      };
      if(!clear(first,sub(contact(-1),p),right)||!clear(second,sub(q,contact(1)),left))continue;
      box.boundElements.push(routeRef(first),routeRef(second));
      const patches=new Map([[edge.id,first],[right.id,{boundElements:right.boundElements.map(r=>r.id===edge.id?{...r,id:second.id}:r)}]]);
      return {patches,append:[second,box,node.label],arrows:[first,second],select:box.id,boxes:[box],frame:[left,box,right]};
    }
    throw Error("There is no clear space for this step. Move the connected shapes apart or shorten the label.");
  }
  function outlinePlan({all,anchor},value,view){
    const rows=outline(value),roots=[],widths=[],nodes=[];
    for(const row of rows){
      const node=labelled(row.text,!anchor&&row.depth===0);
      nodes.push(node);widths[row.depth]=Math.max(widths[row.depth]||0,node.shape.width);
      (row.parent==null?roots:nodes[row.parent].children).push(node);
    }
    // Keep the input order, with one vertical interval per subtree. The
    // inter-column gutter carries a shared trunk, never through another box.
    const gap=224,stack=items=>items.reduce((h,n)=>h+n.span,0)+Math.max(0,items.length-1)*28;
    for(let i=nodes.length-1;i>=0;i--)nodes[i].span=Math.max(nodes[i].shape.height,stack(nodes[i].children));
    const height=stack(roots),width=widths.reduce((sum,w)=>sum+w+gap,0)-gap;
    const centerX=view.width/(2*view.zoom)-view.scrollX,centerY=view.height/(2*view.zoom)-view.scrollY;
    let start=anchor?anchor.x+anchor.width+gap:centerX-width/2,top=(anchor?anchor.y+anchor.height/2:centerY)-height/2,sign=1;
    const obstacles=[...all.values()].filter(e=>!anchor||e!==anchor&&e.containerId!==anchor.id).map(bounds);
    const area=()=>({x0:start-(sign>0&&anchor?gap:0),x1:start+width+(sign<0?gap:0),y0:top,y1:top+height});
    if(anchor){
      if(obstacles.some(r=>overlaps(area(),r,14))){
        start=anchor.x-gap-width;sign=-1;
        if(obstacles.some(r=>overlaps(area(),r,14)))throw Error("Free space beside this heading, or uncheck the attachment option.");
      }
    }else{
      for(const r of obstacles.sort((a,b)=>a.x0-b.x0))if(overlaps(area(),r,24))start=r.x1+48;
    }
    if(![start,top,width,height].every(finite)||Math.max(Math.abs(start)+width,Math.abs(top)+height)>1e9)
      throw Error("Move the view closer to the drawing origin.");
    function place(items,x,y,depth){
      for(const node of items){
        const mid=y+node.span/2,s=node.shape;
        position(node,sign>0?x:x-s.width,mid-s.height/2);
        all.set(s.id,s);
        place(node.children,x+sign*(widths[depth]+gap),mid-stack(node.children)/2,depth+1);
        y+=node.span+28;
      }
    }
    place(roots,start+(sign>0?0:width),top,0);
    const arrows=[],patches=new Map;
    function connect(from,items){
      const origin=[from.x+(sign>0?from.width:0),from.y+from.height/2];
      for(const child of items){
        const to=child.shape,dest=[to.x+(sign<0?to.width:0),to.y+to.height/2],x=dest[0]-sign*gap/2;
        const path=same(origin[1],dest[1])?[origin,dest]:[origin,[x,origin[1]],[x,dest[1]],dest];
        const a=route(newArrow(),binding(from,[sign>0?1:0,.5]),binding(to,[sign>0?0:1,.5]),path,all);
        arrows.push(a);to.boundElements.push(routeRef(a));
        if(from!==anchor)from.boundElements.push(routeRef(a));
      }
    }
    if(anchor){
      connect(anchor,roots);
      patches.set(anchor.id,{boundElements:[...(anchor.boundElements||[]),...arrows.map(routeRef)]});
    }
    for(const node of nodes)connect(node.shape,node.children);
    const boxes=nodes.map(n=>n.shape);
    return {patches,append:[...arrows,...nodes.flatMap(n=>[n.shape,n.label])],arrows,
      select:roots[0].shape.id,boxes,frame:anchor?[anchor,...boxes]:boxes};
  }
  async function toolPlan(elements,ids,tool,locks,input,view,guard){
    const target=toolTarget(elements,ids,tool,locks);
    if(input.attach&&!target.anchor)throw Error("Select one unlocked heading, or create a separate map.");
    if(!input.attach)target.anchor=null;
    const out=tool==="pasteOutline"?outlinePlan(target,input.text,view):insertPlan(target,input.text);
    if(out.arrows.length){
      const fresh=[...elements,...out.append];
      await globalThis.RevEditorOrganize.verifyRoutes(fresh,out.patches,out.arrows.map(a=>a.id),guard,[],{includeUnpatchedManaged:false});
    }
    guard();return out;
  }
  const api=Object.freeze({plan,body,closestPair,outline,toolTarget,toolPlan});
  Object.defineProperty(globalThis,"RevEditorConnections",{value:api,configurable:true});
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
})();
