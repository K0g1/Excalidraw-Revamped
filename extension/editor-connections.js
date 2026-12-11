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
  function boxIndex(boxes){
    const cells=new Map(),big=[];
    function walk(l,t,r,b,f){
      l=Math.floor(l/192);t=Math.floor(t/192);r=Math.floor(r/192);b=Math.floor(b/192);
      if((r-l+1)*(b-t+1)>128)return false;
      for(let x=l;x<=r;x++)for(let y=t;y<=b;y++)f(x+":"+y);
      return true;
    }
    for(const o of boxes)if(!walk(o.x0,o.y0,o.x1,o.y1,k=>{if(!cells.has(k))cells.set(k,[]);cells.get(k).push(o);}))big.push(o);
    return (a,b,pad)=>{
      const set=new Set(big);
      if(!walk(Math.min(a[0],b[0])-pad,Math.min(a[1],b[1])-pad,Math.max(a[0],b[0])+pad,Math.max(a[1],b[1])+pad,k=>{for(const e of cells.get(k)||[])set.add(e);}))return boxes;
      return set;
    };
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
  function straight(A,B,fa,fb,query,e){
    const pair=closestPair(A,B,fa,fb),gap=3+(e.strokeWidth||1)/2+2*(e.roughness||0);
    if(dist(...pair)<EPS)return null; // overlapping endpoints / self-links
    const blockers=([p,q])=>[...query(p,q,gap)].filter(o=>o.id!==A.id&&o.id!==B.id&&o.owner!==A.id&&o.owner!==B.id&&intersects(p,q,o,gap));
    const hits=blockers(pair);if(!hits.length)return pair;
    // Before leaving an intentional detour alone, try straight corridors:
    // either side of each obstruction, then projected facing ports. All
    // candidates are checked against the entire scene; no elbow is invented.
    const candidates=[],add=(p,q)=>{if(dist(p,q)>EPS)candidates.push([p,q]);};
    const pSide=(k,at)=>closest(k,at);
    for(const o of hits.slice(0,12)){
      for(const y of [o.y0-gap-1,o.y1+gap+1])add(fa||pSide(A,[B.x,y]),fb||pSide(B,[A.x,y]));
      for(const x of [o.x0-gap-1,o.x1+gap+1])add(fa||pSide(A,[x,B.y]),fb||pSide(B,[x,A.y]));
    }
    for(const k of [A,B])for(const f of [-.85,-.45,0,.45,.85]){
      const dx=k===A?B.x-A.x:A.x-B.x,dy=k===A?B.y-A.y:A.y-B.y,d=Math.hypot(dx,dy)||1,span=Math.max(k.a,k.b)*2;
      const v=pSide(k,[k.x+dx-f*span*dy/d,k.y+dy+f*span*dx/d]);
      add(k===A&&!fa?v:fa||closest(A,v),k===B&&!fb?v:fb||closest(B,v));
    }
    candidates.sort((u,v)=>dist(...u)-dist(...v));
    // Reject a port on a back face: its path into the open corridor must
    // initially travel away from the shape, never through its label.
    const exits=(k,p,q)=>{
      const d=dist(p,q),step=Math.min(1,d/3),t=step/d;
      const next=[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
      return dist(next,closest(k,next))>step*1e-4;
    };
    return candidates.find(([p,q])=>(fa||exits(A,p,q))&&(fb||exits(B,q,p))&&!blockers([p,q]).length)||null;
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
  async function plan(elements,ids,locks={},guard=()=>{}){
    if(elements.length>12000)throw Error("Optimize connections supports up to 12,000 items on a board.");
    const all=new Map(),shapes=new Map(),boxes=[],patches=new Map(),selected=new Set(ids);
    const result={changed:0,unchanged:0,skipped:0,reasons:{}},skip=r=>{result.skipped++;result.reasons[r]=(result.reasons[r]||0)+1;};
    let t=performance.now();
    const yieldIfBusy=async()=>{if(performance.now()-t>10){await new Promise(r=>setTimeout(r,0));guard();t=performance.now();}};
    for(const e of elements)if(!e.isDeleted){if(all.has(e.id))throw Error("Duplicate element ID. Nothing was optimized.");
      all.set(e.id,e);const b=body(e);if(b)shapes.set(e.id,b);if(e.type!=="arrow")boxes.push(bounds(e));
      if((all.size&63)===0)await yieldIfBusy();}
    const query=boxIndex(boxes);
    for(const a of all.values()){
      if(a.type!=="arrow")continue;
      const from=a.startBinding?.elementId,to=a.endBinding?.elementId;
      if(selected.size&&!selected.has(a.id)&&!selected.has(from)&&!selected.has(to))continue;
      await yieldIfBusy();
      const reason=eligible(a,locks),A=shapes.get(from),B=shapes.get(to);
      if(reason||!A||!B){skip(reason||"binding");continue;}
      const backlink=k=>all.get(k)?.boundElements?.some(v=>v?.type==="arrow"&&v.id===a.id);
      if(!backlink(from)||!backlink(to)){skip("binding");continue;}
      const pair=straight(A,B,port(A,a.startBinding),port(B,a.endBinding),query,a);
      if(!pair){skip("obstructed");continue;}
      const delta=geometry(a,A,B,pair,all);if(!delta){skip("obstructed");continue;}
      if(a.points.length===2&&same(a.x,delta.x)&&same(a.y,delta.y)&&same(a.width,delta.width)&&same(a.height,delta.height)&&
        a.points.every((p,i)=>dist(p,delta.points[i])<EPS)&&delta.startBinding===a.startBinding&&delta.endBinding===a.endBinding){result.unchanged++;continue;}
      const meta=globalThis.RevEditorOrganize?.stampRoute({...a,...delta});if(meta!==undefined&&meta!==a.customData)delta.customData=meta;
      patches.set(a.id,delta);
    }
    if(patches.size){
      // Batch optical verification, not just a centerline check: rough ink
      // or the actual arrowhead may touch a nearby shape. Reject only that
      // connector, never a safe change elsewhere on the whiteboard.
      await globalThis.RevEditorOrganize.verifyRoutes(elements,patches,[...patches.keys()],guard,[],{rejectEdge:id=>{if(patches.delete(id))skip("obstructed");}});
    }
    guard();result.changed=patches.size;return {patches,result};
  }
  const api=Object.freeze({plan,body,closestPair});
  Object.defineProperty(globalThis,"RevEditorConnections",{value:api,configurable:true});
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
})();
