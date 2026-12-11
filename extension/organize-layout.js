/* Local mind-map organizer. Pure scene geometry: no DOM, file access or randomness.
 * Input positions are top-left scene coordinates after native label fitting.
 * Output includes ABSOLUTE polyline vertices, in the original arrow direction.
 * All search/size limits use deterministic operation counts, never elapsed time. */
(function (root, factory) {
  "use strict";
  const planners=new Map([0,6,14,24].map(v=>[v,factory(v)]));
  const run=(name,input)=>{const p=planners.get(input?.inkClearance??0);
    return p?p[name](input):{ok:false,reason:"invalid-clearance",positions:[],routes:[],metrics:{work:0},warnings:[]};};
  const api=Object.freeze({limits:planners.get(0).limits,layoutMindmap:input=>run("layoutMindmap",input),routeFixedMindmap:input=>run("routeFixedMindmap",input)});
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) Object.defineProperty(root, "RevampedOrganizeLayout", { value: api, configurable: true });
})(typeof globalThis === "object" ? globalThis : this, function (extraClear) {
  "use strict";
  const LIMITS = Object.freeze({nodes:512,edges:1024,obstacles:600,work:8000000});
  const EPS=1e-7, CLEAR=9+extraClear, NODE_GAP=28+2*extraClear, Q=1000;
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const clip=(v,a,b)=>Math.max(a,Math.min(b,v));
  const snap=v=>Math.round(v*Q)/Q || 0;
  const center=n=>[n.x+n.width/2,n.y+n.height/2];
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const finite=Number.isFinite;
  const coord=v=>finite(v)&&Math.abs(v)<=1e7;
  const validRect=n=>n&&coord(n.x)&&coord(n.y)&&finite(n.width)&&finite(n.height)&&n.width>0&&n.height>0&&n.width<=1e5&&n.height<=1e5;
  const validId=id=>typeof id==="string"&&id.length>0&&id.length<=512;
  const fail=reason=>{const e=new Error(reason);e.organizeReason=reason;throw e;};
  const same=(p,q)=>Math.abs(p[0]-q[0])<EPS&&Math.abs(p[1]-q[1])<EPS;
  const shape=n=>["ellipse","diamond"].includes(n.type)?n.type:"rectangle";
  const at=(n,x,y)=>({id:n.id,x,y,width:n.width,height:n.height,type:n.type});
  const asOutput=n=>({id:n.id,x:n.x,y:n.y,width:n.width,height:n.height});
  function bounds(r,pad=0){return [r.x-pad,r.y-pad,r.x+r.width+pad,r.y+r.height+pad];}
  function intBox(a,b,pad=0) {return a.x < b.x+b.width+pad-EPS && a.x+a.width+pad > b.x+EPS && a.y < b.y+b.height+pad-EPS && a.y+a.height+pad > b.y+EPS;}
  function pointBounds(a,b,pad=0){return [Math.min(a[0],b[0])-pad,Math.min(a[1],b[1])-pad,Math.max(a[0],b[0])+pad,Math.max(a[1],b[1])+pad];}
  // Coarse spatial buckets for blockers and committed segments. Very large items go
  // on one shared list, never into a million grid buckets.
  // Checked coordinates fit in these axes, including safety margins. Falling
  // back outside that range keeps the identity valid if input limits change.
  const gridKey=(x,y)=>x>=-524288&&x<524288&&y>=-524288&&y<524288 ? x*1048576+y : x+":"+y;
  class Index {
    constructor(){this.rows=new Map();this.big=[];this.all=[];this.stamp=0;}
    insert(item,bb){
      const entry={item,bb,seen:0};this.all.push(entry);
      const a=Math.floor(bb[0]/192),b=Math.floor(bb[1]/192),c=Math.floor(bb[2]/192),d=Math.floor(bb[3]/192);
      if((c-a+1)*(d-b+1)>100){this.big.push(entry);return;}
      for(let x=a;x<=c;x++)for(let y=b;y<=d;y++){const k=gridKey(x,y);let row=this.rows.get(k);if(!row)this.rows.set(k,row=[]);row.push(entry);}
    }
    query(bb){
      const out=[], stamp=++this.stamp, a=Math.floor(bb[0]/192),b=Math.floor(bb[1]/192),c=Math.floor(bb[2]/192),d=Math.floor(bb[3]/192);
      const append=e=>{if(e.seen===stamp)return;e.seen=stamp;const r=e.bb;
        if(r[0]<=bb[2]+EPS&&r[1]<=bb[3]+EPS&&r[2]>=bb[0]-EPS&&r[3]>=bb[1]-EPS)out.push(e.item);};
      if((c-a+1)*(d-b+1)>120){this.all.forEach(append);return out;}
      for(let x=a;x<=c;x++)for(let y=b;y<=d;y++){const row=this.rows.get(gridKey(x,y));if(row)row.forEach(append);}
      this.big.forEach(append);return out;
    }
  }
  class Heap {
    constructor(){this.a=[];this.serial=0;}
    push(cost,obj){const a=this.a,t={cost,obj,seq:this.serial++};let i=a.length;a.push(t);while(i){const p=(i-1)>>1;if(a[p].cost<cost||(a[p].cost===cost&&a[p].seq<t.seq))break;a[i]=a[p];i=p;}a[i]=t;}
    pop(){const a=this.a,top=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let j=i*2+1;if(j+1<a.length&&(a[j+1].cost<a[j].cost||(a[j+1].cost===a[j].cost&&a[j+1].seq<a[j].seq)))j++;
      if(last.cost<a[j].cost||(last.cost===a[j].cost&&last.seq<a[j].seq))break;a[i]=a[j];i=j;}a[i]=last;}return top;}
  }
  function parse(input) {
    if(!input||!Array.isArray(input.nodes)||!Array.isArray(input.edges)||!Array.isArray(input.obstacles??[]))fail("invalid-input");
    const obs=input.obstacles??[];
    if(input.nodes.length>LIMITS.nodes||input.edges.length>LIMITS.edges||obs.length>LIMITS.obstacles)fail("too-large");
    const ns=input.nodes.slice().sort((a,b)=>cmp(a?.id,b?.id)), byId=new Map();
    for(let i=0;i<ns.length;i++){
      const n=ns[i];if(!validRect(n)||!validId(n.id)||byId.has(n.id)||(n.fontSize!=null&&(!finite(n.fontSize)||n.fontSize<=0||n.fontSize>4096)))fail("invalid-node");
      ns[i]={...asOutput(n),i,type:shape(n),fontSize:n.fontSize??20,locked:n.locked===true,adj:new Map(),incoming:0,outgoing:0,degree:0,weight:0};byId.set(n.id,i);
    }
    const ids=new Set(), edges=input.edges.map(e=>{
      if(!e||!validId(e.id)||ids.has(e.id)||!byId.has(e.source)||!byId.has(e.target))fail("invalid-edge");
      for(const p of [e.startPort,e.endPort])if(p!=null&&(!Array.isArray(p)||p.length!==2||!p.every(a=>finite(a)&&a>=0&&a<=1)))fail("invalid-port");
      ids.add(e.id);return {id:e.id,u:byId.get(e.source),v:byId.get(e.target),startPort:e.startPort||null,endPort:e.endPort||null};
    }).sort((a,b)=>cmp(a.id,b.id));
    for(const e of edges){
      const u=ns[e.u],v=ns[e.v];u.outgoing++;v.incoming++;u.degree++;if(u!==v)v.degree++;
      if(u===v)continue;
      for(const [a,b,forward] of [[u,v,1],[v,u,0]]){
        let link=a.adj.get(b.i);if(!link)a.adj.set(b.i,link={n:0,forward:0});link.n++;link.forward+=forward;
      }
    }
    const obstacles=obs.map(o=>{if(!validRect(o))fail("invalid-obstacle");return {x:o.x,y:o.y,width:o.width,height:o.height};})
      .sort((a,b)=>a.x-b.x||a.y-b.y||a.width-b.width||a.height-b.height);
    return {ns,edges,obstacles};
  }
  function analyze(ns,edges){
    const visited=new Uint8Array(ns.length), comps=[],owner=new Int32Array(ns.length);owner.fill(-1);
    const walk=(from)=>{const depth=new Int32Array(ns.length);depth.fill(-1);depth[from]=0;const queue=[from];
      for(let i=0;i<queue.length;i++)for(const k of ns[queue[i]].adj.keys())if(depth[k]===-1){depth[k]=depth[queue[i]]+1;queue.push(k);}return depth;};
    for(const n of ns){
      if(visited[n.i]||!n.degree)continue;
      const queue=[n.i];visited[n.i]=1;
      for(let i=0;i<queue.length;i++)for(const k of ns[queue[i]].adj.keys())if(!visited[k]){visited[k]=1;queue.push(k);}
      queue.sort((a,b)=>a-b);
      const crowd=new Float64Array(ns.length),minDist=new Float64Array(ns.length);minDist.fill(Infinity);
      // All-node closeness on modest components; deterministic farthest-point
      // landmark approximation above that size. Box area never enters importance.
      let pivot=queue[0];const samples=queue.length<=180?queue.length:12;
      for(let s=0;s<samples;s++){
        const d=walk(samples===queue.length?queue[s]:pivot);let far=-1;
        for(const k of queue){crowd[k]+=d[k];minDist[k]=Math.min(minDist[k],d[k]);if(minDist[k]>far){far=minDist[k];pivot=k;}}
      }
      let max=0,min=Infinity;for(const k of queue){max=Math.max(max,crowd[k]);min=Math.min(min,crowd[k]);}
      for(const k of queue){
        const v=ns[k],closeness=max===min?.5:(max-crowd[k])/(max-min);
        v.weight=2.14*Math.log2(1+v.adj.size)+1.08*Math.log2(Math.max(1,v.fontSize)/16)
          +.12*Math.log2(1+v.degree)+.2*Math.log2(1+v.outgoing)+.98*closeness+((v.incoming===0||v.outgoing===0)&&v.adj.size>=2?.62:0);
      }
      const rank=(a,b)=>ns[b].weight-ns[a].weight||ns[b].outgoing-ns[a].outgoing||a-b;
      const hub=queue.slice().sort(rank)[0], depths=walk(hub);
      const c={members:queue,hub,depths,rank,edges:[]};for(const k of queue)owner[k]=comps.length;comps.push(c);
    }
    for(const e of edges)comps[owner[e.u]].edges.push(e);
    // Measure emphasis within THIS connected map. A 32pt/32pt pair in a map
    // written at 16pt should outrank 32pt/16pt; a uniformly 32pt map should
    // not be squeezed. The quieter endpoint is the bottleneck. Normalize by
    // log font ratios (one octave minimum), and cap strength at 4:1 so a title
    // cannot collapse its neighbors. Painted shape area is deliberately absent.
    for(const c of comps){
      const fonts=c.members.map(k=>ns[k].fontSize),lo=Math.min(...fonts),
        scale=Math.max(1,Math.log2(Math.max(...fonts)/lo));
      let peak=0;
      for(const e of c.edges){
        const a=ns[e.u],b=ns[e.v],emphasis=Math.log2(Math.min(a.fontSize,b.fontSize)/lo)/scale;
        e.strength=1+3*emphasis*emphasis;
        if(a!==b){a.adj.get(e.v).strength=e.strength;b.adj.get(e.u).strength=e.strength;peak=Math.max(peak,e.strength-1);}
      }
      c.hasSpine=peak>=.45;
    }
    return comps.sort((a,b)=>ns[b.hub].weight-ns[a.hub].weight||b.members.length-a.members.length||a.hub-b.hub);
  }
  function topology(c,ns){
    const {hub,members,depths,rank}=c, n=ns.length, parent=new Int32Array(n), children=Array.from({length:n},()=>[]), branch=new Int32Array(n),size=new Int32Array(n);
    const bfs=members.slice().sort((a,b)=>depths[a]-depths[b]||rank(a,b));
    for(const k of bfs){size[k]=1;if(k===hub)continue;
      const ps=[...ns[k].adj.keys()].filter(j=>depths[j]===depths[k]-1);
      ps.sort((a,b)=>ns[b].adj.get(k).strength-ns[a].adj.get(k).strength||ns[b].adj.get(k).n-ns[a].adj.get(k).n||children[a].length-children[b].length||rank(a,b));
      parent[k]=ps[0];children[ps[0]].push(k);branch[k]=ps[0]===hub?k:branch[ps[0]];
    }
    for(let i=bfs.length-1;i>0;i--)size[parent[bfs[i]]]+=size[bfs[i]];
    const branches=children[hub].slice().sort((a,b)=>size[b]-size[a]||rank(a,b)), groups=new Map(), inter=new Map();
    const link=(a,b,strength)=>{if(a===hub||b===hub||branch[a]===branch[b])return;let m=inter.get(branch[a]);if(!m)inter.set(branch[a],m=new Map());m.set(branch[b],strength+(m.get(branch[b])||0));};
    for(const e of c.edges){link(e.u,e.v,e.strength);link(e.v,e.u,e.strength);}
    let left=0,right=0;
    for(const k of branches){const amount=size[k],dir=ns[hub].adj.get(k);let cutL=0,cutR=0;
      for(const [other,w] of inter.get(k)||[]){if(groups.get(other)===-1)cutR+=w;if(groups.get(other)===1)cutL+=w;}
      const pen=Math.min(5,Math.sqrt(members.length)/2);
      const scoreL=Math.abs(left+amount-right)+cutL*pen+(dir.forward>dir.n/2?.35:0),scoreR=Math.abs(left-right-amount)+cutR*pen+(dir.forward<dir.n/2?.35:0);
      const side=scoreL<scoreR?-1:1;groups.set(k,side);if(side<0)left+=amount;else right+=amount;
    }
    const tier=new Int32Array(n),layers=new Map([[0,[hub]]]), visit=(k)=>{
      const t=tier[k];if(k!==hub){if(!layers.has(t))layers.set(t,[]);layers.get(t).push(k);}
      children[k].sort(rank);for(const j of children[k]){tier[j]=groups.get(branch[j])*depths[j];visit(j);}
    };visit(hub);
    const levels=[...layers.keys()].sort((a,b)=>a-b);
    // Alternating barycenter sweeps reduce inversions between adjacent layers.
    // Retain the best sampled edge ordering, not blindly the last sweep.
    let bestLayers=new Map([...layers].map(([i,a])=>[i,a.slice()])),best=Infinity;
    const index=new Float64Array(n), reindex=t=>{const a=layers.get(t);a.forEach((k,j)=>{index[k]=(j+.5)/a.length;});};
    levels.forEach(reindex);
    const pairEdges=new Map();
    for(const e of c.edges)if(Math.abs(tier[e.u]-tier[e.v])===1){const f=tier[e.u]<tier[e.v]?e.u:e.v,g=f===e.u?e.v:e.u;
      if(!pairEdges.has(tier[f]))pairEdges.set(tier[f],[]);pairEdges.get(tier[f]).push([f,g]);}
    function inversions(){
      let total=0;
      for(const [lev,list] of pairEdges){
        const lo=layers.get(lev),hi=layers.get(lev+1),r=new Map(hi.map((k,i)=>[k,i+1])),l=new Map(lo.map((k,i)=>[k,i]));
        const ordered=list.map(([u,v])=>[l.get(u),r.get(v)]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const bit=new Int32Array(hi.length+1);
        let seen=0;for(const [,p] of ordered){let le=0;for(let j=p;j>0;j-=j&-j)le+=bit[j];total+=seen-le;
          for(let j=p;j<bit.length;j+=j&-j)bit[j]++; seen++;}
      }return total;
    }
    for(let sweep=0;sweep<6;sweep++){
      const score=inversions();if(score<best){best=score;bestLayers=new Map([...layers].map(([i,a])=>[i,a.slice()]));if(!score)break;}
      const seq=sweep%2?levels.slice().reverse():levels, sign=sweep%2?1:-1;
      for(const t of seq){const a=layers.get(t);if(a.length<2)continue;
        const scored=a.map((k,i)=>{let s=0,w=0;for(const [j,ed] of ns[k].adj)if(tier[j]===t+sign){s+=index[j]*ed.n*ed.strength;w+=ed.n*ed.strength;}return [k,w?s/w:index[k],i];});
        scored.sort((h,j)=>h[1]-j[1]||h[2]-j[2]);layers.set(t,scored.map(e=>e[0]));reindex(t);}
    }
    return {tier,layers:bestLayers,levels,parent,branches};
  }
  // Weighted least-squares projection onto ordered, nonoverlapping intervals.
  // Pool-adjacent-violators gives the exact optimum for one column in O(n).
  function project(target,extent,weights,gap) {
    const m=target.length,offset=new Float64Array(m),blocks=[];
    for(let i=0;i<m;i++){if(i)offset[i]=offset[i-1]+(extent[i-1]+extent[i])/2+gap;
      blocks.push({lo:i,hi:i,w:weights[i],sum:(target[i]-offset[i])*weights[i]});
      while(blocks.length>1){const r=blocks.at(-1),l=blocks.at(-2);if(l.sum/l.w<=r.sum/r.w)break;
        l.hi=r.hi;l.sum+=r.sum;l.w+=r.w;blocks.pop();}}
    const out=new Float64Array(m);for(const b of blocks)for(let i=b.lo;i<=b.hi;i++)out[i]=offset[i]+b.sum/b.w;return out;
  }
  function coordinates(c,T,ns,vertical) {
    const n=ns.length,main=k=>vertical?ns[k].height:ns[k].width,cross=k=>vertical?ns[k].width:ns[k].height;
    const along=new Float64Array(n),across=new Float64Array(n),centerByLevel=new Map([[0,0]]),sizes=new Map();
    const typical=c.members.map(k=>ns[k].fontSize).sort((a,b)=>a-b)[c.members.length>>1];
    const rung=clip(2.65*typical,54,104)+2*extraClear,gap=clip(1.72*typical,32,74)+2*extraClear;
    for(const t of T.levels){const a=T.layers.get(t);sizes.set(t,Math.max(...a.map(main)));}
    for(const sign of [-1,1]){
      for(let t=sign;T.layers.has(t);t+=sign){const p=t-sign;
        centerByLevel.set(t,centerByLevel.get(p)+sign*((sizes.get(t)+sizes.get(p))/2+rung));}}
    for(const t of T.levels){const a=T.layers.get(t),extent=a.map(cross),height=extent.reduce((s,x)=>s+x,0)+gap*(a.length-1);
      let v=-height/2;for(let i=0;i<a.length;i++){const k=a[i];along[k]=centerByLevel.get(t);across[k]=v+extent[i]/2;v+=extent[i]+gap;}}
    for(let sweep=0;sweep<9;sweep++){const seq=sweep%2?T.levels.slice().reverse():T.levels;
      for(const t of seq){if(!t)continue;const a=T.layers.get(t),target=[],weights=[];
        for(const k of a){let w=.22,bias=0;for(const [j,e] of ns[k].adj){const influence=e.n*e.strength*(Math.abs(T.tier[j]-t)===1?1:.35);w+=influence;bias+=across[j]*influence;}
          target.push(bias/w);weights.push(1+Math.log2(1+ns[k].degree));}
        const v=project(target,a.map(cross),weights,gap);a.forEach((k,i)=>{across[k]=v[i];});}}
    return {along,across};
  }
  function freeLocation(n,target,walls,local,tick) {
    const heap=new Heap(),seen=new Set(),tk=(x,y)=>x+":"+y;
    const push=(x,y)=>{x=snap(x);y=snap(y);const k=tk(x,y);if(!seen.has(k)){seen.add(k);heap.push(Math.hypot(x-target[0],y-target[1]),[x,y]);}};
    const hits=box=>{
      const a=walls.query(bounds(box,NODE_GAP)).concat(local?local.query(bounds(box,NODE_GAP)):[]);tick(1+a.length);
      return a.filter(w=>intBox(box,w,NODE_GAP));
    };
    // Keep the exact original hub coordinate; a second press must not quantize it.
    if(!hits(at(n,...target)).length)return target;
    push(...target);
    for(let i=0;i<42&&heap.a.length;i++){
      const [x,y]=heap.pop().obj,b=at(n,x,y),blockers=hits(b);
      if(!blockers.length)return [x,y];
      for(const r of blockers.slice(0,8)){
        push(r.x+r.width+NODE_GAP+.005,y);push(r.x-n.width-NODE_GAP-.005,y);
        push(x,r.y+r.height+NODE_GAP+.005);push(x,r.y-n.height-NODE_GAP-.005);
      }
    }
    // Finite escape even in a huge cluster: place beyond the occupied union.
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for(const bucket of [walls,local])if(bucket)for(const {item:a} of bucket.all){l=Math.min(l,a.x);r=Math.max(r,a.x+a.width);t=Math.min(t,a.y);b=Math.max(b,a.y+a.height);}
    const fallback=[[l-n.width-NODE_GAP-1,target[1]],[r+NODE_GAP+1,target[1]],[target[0],t-n.height-NODE_GAP-1],[target[0],b+NODE_GAP+1]];
    fallback.sort((a,b)=>dist(a,target)-dist(b,target));return fallback[0].map(snap);
  }
  // Segment clipping against an OPEN rectangle. Touching an obstacle's padded
  // edge is valid; entering its interior, however briefly, is not.
  function crossesBox(a,b,r,pad=0) {
    const left=r.x-pad+EPS,top=r.y-pad+EPS,right=r.x+r.width+pad-EPS,bottom=r.y+r.height+pad-EPS;
    if(left>=right||top>=bottom)return false;
    let low=0,high=1;
    for(const [start,delta,min,max] of [[a[0],b[0]-a[0],left,right],[a[1],b[1]-a[1],top,bottom]]){
      if(Math.abs(delta)<EPS){if(start<min||start>max)return false;continue;}
      const p=(min-start)/delta,q=(max-start)/delta;low=Math.max(low,Math.min(p,q));high=Math.min(high,Math.max(p,q));if(high<low)return false;}
    return high>=low;
  }
  const cross=(x,y,u,v)=>x*v-y*u;
  // Separate positive-length collinear overlap from a proper interior crossing;
  // termini merely touching at the same bound node incur no crossing cost.
  function intersection(a,b,p,q) {
    const x=b[0]-a[0],y=b[1]-a[1],u=q[0]-p[0],v=q[1]-p[1],dx=p[0]-a[0],dy=p[1]-a[1],det=cross(x,y,u,v);
    if(Math.abs(det)>1e-6){const s=cross(dx,dy,u,v)/det,t=cross(dx,dy,x,y)/det;
      return s>1e-6&&s<1-1e-6&&t>1e-6&&t<1-1e-6?-1:0;}
    if(Math.abs(cross(dx,dy,x,y))>1e-5)return 0;
    const mag=x*x+y*y;if(mag<EPS)return 0;
    const d1=(dx*x+dy*y)/mag,d2=((q[0]-a[0])*x+(q[1]-a[1])*y)/mag;
    return Math.max(0,Math.min(1,Math.max(d1,d2))-Math.max(0,Math.min(d1,d2)))*Math.sqrt(mag);
  }
  // Graph-distance stress majorization is a second, structurally independent
  // proposal for cyclic / multi-parent maps. It complements the layered solver:
  // connected communities can occupy the plane instead of lining up in columns.
  // The equivalent constrained spring model has (hop distance)^-2 weights.
  // A short deterministic AABB-separation pass protects differently sized labels.
  function stressLayouts(c,ns,tick,neutralSeed=false){
    const V=c.members,n=V.length;if(n<3||n>145)return [];
    const local=new Map(V.map((k,i)=>[k,i])),edges=V.map(k=>[...ns[k].adj.keys()].map(j=>local.get(j))),D=[],h=local.get(c.hub);
    for(let i=0;i<n;i++){const row=new Int16Array(n);row.fill(-1);row[i]=0;const q=[i];
      for(let j=0;j<q.length;j++){const k=q[j];for(const l of edges[k])if(row[l]<0){row[l]=row[k]+1;q.push(l);}}
      D.push(row);}
    function far(k){let m=-1,a=k;for(let i=0;i<n;i++)if(D[k][i]>m){m=D[k][i];a=i;}return a;}
    const A=far(h),B=far(A),ab=D[A][B],X=V.map((_,i)=>(D[A][i]*D[A][i]-D[B][i]*D[B][i])/(2*ab));
    let error=-1,C=h;for(let i=0;i<n;i++){const d=D[A][i]**2-(X[i]-X[A])**2;if(d>error){error=d;C=i;}}
    const E=far(C),ce=Math.max(1,D[C][E]),Y=V.map((_,i)=>(D[C][i]*D[C][i]-D[E][i]*D[E][i])/(2*ce));
    const half=V.map(k=>[ns[k].width/2,ns[k].height/2]),av=half.map(a=>a[0]+a[1]).sort((a,b)=>a-b)[n>>1],
      pitch=clip(1.7*av,64,250),w=new Float64Array(n*n),ideal=new Float64Array(n*n),weightSum=new Float64Array(n);
    for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(i!==j){const hops=D[i][j],z=i*n+j;const strength=neutralSeed?1:(ns[V[i]].adj.get(V[j])?.strength??1);
      w[z]=(hops===1?2.3*strength:1)/(hops*hops);
      ideal[z]=pitch*hops/Math.sqrt(strength)+.34*(half[i][0]+half[i][1]+half[j][0]+half[j][1]-2*av);weightSum[i]+=w[z];}
    const results=[],attempts=neutralSeed?1:n<=73?3:2;
    for(let trial=0;trial<attempts;trial++){
      const x=Float64Array.from(V,(_,i)=>pitch*(trial===0?X[i]+.08*Math.cos(i*2.4):Math.sqrt(i+1)*Math.cos((i+1)*(trial===1?2.4:3.88)))),
        y=Float64Array.from(V,(_,i)=>pitch*(trial===0?Y[i]+.12*Math.sin(i*2.4):Math.sqrt(i+1)*Math.sin((i+1)*(trial===1?2.4:3.88))));
      for(let iter=0;iter<37;iter++){
        for(let k=0;k<n;k++){const i=iter%2?n-1-k:k;let ax=0,ay=0;
          for(let j=0;j<n;j++)if(i!==j){const z=i*n+j,dx=x[i]-x[j],dy=y[i]-y[j],r=Math.sqrt(dx*dx+dy*dy)||1e-6,
            u=ideal[z]/r;ax+=w[z]*(x[j]+dx*u);ay+=w[z]*(y[j]+dy*u);}
          x[i]=.18*x[i]+.82*ax/weightSum[i];y[i]=.18*y[i]+.82*ay/weightSum[i];}
        const alpha=iter<20?.36:.72;
        for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const dx=x[j]-x[i],dy=y[j]-y[i],
          bx=half[i][0]+half[j][0]+NODE_GAP+3-Math.abs(dx),by=half[i][1]+half[j][1]+NODE_GAP+3-Math.abs(dy);
          if(bx<=0||by<=0)continue;const k=1/(1+Math.pow(1.45,clip(ns[V[i]].weight-ns[V[j]].weight,-5,5)));
          if(bx<by*1.06){const v=(dx>=0?1:-1)*(bx+.01)*alpha;x[i]-=k*v;x[j]+=(1-k)*v;}
          else{const v=(dy>=0?1:-1)*(by+.01)*alpha;y[i]-=k*v;y[j]+=(1-k)*v;}}
        tick(n*n*1.5);
      }
      results.push(V.map((_,i)=>[x[i]-x[h],y[i]-y[h]]));
    }
    if(neutralSeed)return new Map(V.map((v,i)=>[v,results[0][i]]));
    if(n>=12&&n<=72&&c.edges.length<=132){
      // Refine topology-blind spring minima. Each feasible move is judged on the
      // only terms it changes: incident edge lengths/crossings, edges through
      // this label, and incident edges through neighbors' label boxes.
      const es=c.edges.filter(e=>e.u!==e.v).map(e=>[local.get(e.u),local.get(e.v),e.strength]),inc=V.map((_,i)=>es.filter(e=>e[0]===i||e[1]===i)),
        non=V.map((_,i)=>es.filter(e=>e[0]!==i&&e[1]!==i)),priority=[...Array(n).keys()].sort((a,b)=>Number(b===h)-Number(a===h)||c.rank(V[a],V[b]));
      for(const raw of results.slice(0,2)){
        const P=raw.map(v=>v.slice()),box=P.map((v,i)=>at(ns[V[i]],v[0]-half[i][0],v[1]-half[i][1])),staticIdx=new Index();
        for(const i of priority){const b=box[i],xy=freeLocation(ns[V[i]],[b.x,b.y],staticIdx,null,tick);b.x=xy[0];b.y=xy[1];P[i]=center(b);staticIdx.insert(b,bounds(b));}
        const feasible=(i,b)=>!box.some((q,j)=>i!==j&&intBox(q,b,NODE_GAP+.001));
        function score(i,u,b){
          let len=0,hit=0,ix=0;
          for(const [a,z] of non[i])if(crossesBox(P[a],P[z],b,CLEAR))hit++;
          for(const e of inc[i]){const j=e[0]===i?e[1]:e[0],v=P[j];len+=dist(u,v)*e[2];
            for(let k=0;k<n;k++)if(k!==i&&k!==j&&crossesBox(u,v,box[k],CLEAR))hit++;
            for(const [a,z] of non[i])if(a!==j&&z!==j&&intersection(u,v,P[a],P[z])<0)ix++;}
          tick(non[i].length+inc[i].length*(n+non[i].length));
          return len+hit*235+ix*150+.018*Math.max(1,ns[V[i]].weight)*dist(u,P[h]);
        }
        for(const stride of [.68,.37,.21])for(const i of priority){
          if(i===h)continue;const base=P[i],n0=ns[V[i]];let best=P[i],rBest=box[i],cost=score(i,base,rBest);
          const candidates=[[1,0],[0,1],[-1,0],[0,-1],[.707,.707],[-.707,.707],[.707,-.707],[-.707,-.707]].map(([a,b])=>[base[0]+pitch*stride*a,base[1]+pitch*stride*b]);
          for(const cand of candidates){const b=at(n0,cand[0]-half[i][0],cand[1]-half[i][1]);if(!feasible(i,b))continue;
            const s=score(i,cand,b);if(s<cost-1e-6){best=cand;rBest=b;cost=s;}}
          P[i]=best;box[i]=rBest;
        }
        results.push(P.map(a=>[a[0]-P[h][0],a[1]-P[h][1]]));
      }
    }
    // A simple cycle has a convex, crossing-free embedding: follow the cycle
    // rather than sorting by IDs (which can scramble topology).
    if(c.edges.length===n&&edges.every(a=>a.length===2)){
      const circle=[h];let last=-1,j=h;for(let k=1;k<n;k++){const v=edges[j].filter(a=>a!==last).sort((a,b)=>a-b)[0];circle.push(v);last=j;j=v;}
      const weights=circle.map(i=>2*Math.hypot(...half[i])+NODE_GAP),sum=weights.reduce((s,a)=>s+a,0),loc=new Array(n);let angle=0;
      for(let i=0;i<n;i++){const a=2*Math.PI*(angle+weights[i]/2)/sum,r=Math.max(pitch,sum/(2*Math.PI)*1.08);loc[circle[i]]=[r*Math.cos(a),r*Math.sin(a)];angle+=weights[i];}
      results.push(loc.map(a=>[a[0]-loc[h][0],a[1]-loc[h][1]]));
    }
    return results.map(a=>new Map(V.map((v,i)=>[v,a[i]])));
  }
  // Deterministic force proposals. Start from graph topology rather than the
  // scrambled canvas. Weighted sectors give each branch room; springs then
  // measure the free space *between box outlines*, not center-to-center
  // distance. Near-field collisions separate full label rectangles. Hubs have
  // greater mass and the chosen hub never drifts. A fixed integration schedule
  // and stable traversal order replace the timing/randomness of an animation.
  function compassFields(c,ns,T,tick){
    const V=c.members,N=V.length;if(N<3||N>280)return [];
    const local=new Map(V.map((k,i)=>[k,i])),H=local.get(c.hub),kids=V.map(()=>[]),mass=new Float64Array(N),sectors=new Float64Array(N),maxD=Math.max(...V.map(k=>c.depths[k]));
    for(let i=0;i<N;i++){const k=V[i],v=ns[k];mass[i]=1+Math.max(0,v.weight)*.7+.36*Math.sqrt(v.outgoing);if(i!==H)kids[local.get(T.parent[k])].push(i);}
    const order=V.map((_,i)=>i).sort((u,v)=>c.depths[V[v]]-c.depths[V[u]]||u-v);
    for(const i of order){
      kids[i].sort((a,b)=>sectors[b]-sectors[a]||c.rank(V[a],V[b]));
      // Angular demand includes subtree size and typographic width, while
      // central importance still does not depend on the painted box area.
      const v=ns[V[i]];sectors[i]=Math.max(1,Math.sqrt(v.width*v.height)/96,Math.pow(kids[i].reduce((s,k)=>s+sectors[k],0),.94));
    }
    const links=c.edges.filter(e=>e.u!==e.v).map(e=>[local.get(e.u),local.get(e.v),e.strength]),
      typical=V.map(k=>ns[k].fontSize).sort((a,b)=>a-b)[N>>1],gap=clip(2.55*typical,47,90)+2*extraClear,
      diam=V.map(k=>Math.hypot(ns[k].width,ns[k].height)).sort((a,b)=>a-b)[N>>1],pitch=Math.max(36,diam*.73+gap);
    const tree=c.edges.length===N-1,fields=[];
    // Near-linear broad-phase work for large graphs; budget per candidate is
    // bounded independently, so a dense layout cannot starve final routing.
    const trials=N<=75?[0,1]:[0];
    for(const trial of trials){
      let effort=0;const charge=k=>{effort+=k;if(effort>Math.min(580000,N<=75?250000:580000)||tick.remaining()<90000)return false;tick(k);return true;};
      const seed=Array(N),phi=trial?-.71:-Math.PI/2;
      function sector(i,start,span){
        const angle=start+span/2,d=c.depths[V[i]],r=d*pitch;
        seed[i]=i===H?[0,0]:[Math.cos(angle)*r,Math.sin(angle)*r];
        const K=kids[i],sum=K.reduce((s,x)=>s+sectors[x],0);let used=0;
        for(const k of K){const s=span*sectors[k]/sum;sector(k,start+used,s);used+=s;}
      }
      sector(H,phi,Math.PI*2);
      const p=seed.map(q=>q.slice()),vel=V.map(()=>[0,0]),iterations=N>130?46:67;
      let clipped=false;
      for(let pass=0;pass<iterations;pass++){
        const f=V.map(()=>[0,0]),idx=new Index(),boxes=V.map((k,i)=>at(ns[k],p[i][0]-ns[k].width/2,p[i][1]-ns[k].height/2));
        for(let i=0;i<N;i++){const box=boxes[i];idx.insert(i,bounds(box,gap*.68));}
        let steps=N+links.length,phase=pass/(iterations-1);
        for(let i=0;i<N;i++){
          const a=ns[V[i]],b=boxes[i],reach=gap*(trial?.84:.70);
          for(const j of idx.query(bounds(b,reach))){
            if(j<=i)continue;steps++;const q=boxes[j],other=ns[V[j]],dx=p[j][0]-p[i][0],dy=p[j][1]-p[i][1],
              bx=(a.width+other.width)/2+reach-Math.abs(dx),by=(a.height+other.height)/2+reach-Math.abs(dy);
            if(bx<=0||by<=0)continue;
            const axis=bx<by?0:1,delta=axis?dy:dx,sign=delta>0?1:delta<0?-1:((i+j+axis)%2?1:-1),
              force=Math.min(pitch,(axis?by:bx)*(.48+phase*.28))*sign;
            f[i][axis]-=force;f[j][axis]+=force;
          }
        }
        for(const [i,j,strength] of links){
          let dx=p[j][0]-p[i][0],dy=p[j][1]-p[i][1],r=Math.hypot(dx,dy);
          if(r<.001){dx=(j>i?1:-1);dy=(i+j)%2?.3:-.3;r=Math.hypot(dx,dy);}
          const ux=dx/r,uy=dy/r,a=ns[V[i]],b=ns[V[j]],
            radial=n=>1/Math.max(Math.abs(ux)*2/n.width,Math.abs(uy)*2/n.height),
            rest=radial(a)+radial(b)+Math.max(NODE_GAP+2,gap*(1+.14*Math.log2(1+Math.max(a.adj.size,b.adj.size)))/Math.sqrt(strength)),
            force=clip((r-rest)*.24*Math.sqrt(strength),-pitch*.7,pitch);
          f[i][0]+=ux*force;f[i][1]+=uy*force;f[j][0]-=ux*force;f[j][1]-=uy*force;
        }
        if(!charge(steps)){clipped=true;break;}
        const stepCap=pitch*(.15*(1-phase)+.023),pull=tree?.052:.019;
        for(let i=0;i<N;i++)if(i!==H){
          // Preserve a weak topological compass; no force is derived from
          // the user's old non-hub coordinates, preserving replay stability.
          for(let d=0;d<2;d++)vel[i][d]=.57*vel[i][d]+(f[i][d]+(seed[i][d]-p[i][d])*pull)/(mass[i]+.15*Math.abs(ns[V[i]].degree));
          const v=vel[i],s=Math.min(1,stepCap/(Math.hypot(...v)||1));p[i][0]+=v[0]*s;p[i][1]+=v[1]*s;
        }
      }
      if(!clipped)fields.push(new Map(V.map((k,i)=>[k,p[i]])));
    }
    return fields;
  }

  function candidateCost(c,ns,p,walls,idx,tick) {
    // Deterministic stratified estimates for comparing large maps rather than
    // O(E²V) work on every orientation. Full route checks happen after selection.
    let len=0,blocking=0,crossings=0,movement=0;const lines=[],N=c.edges.length;
    const checkCount=N<=150?N:Math.min(N,76),starts=[];
    if(!N)return {base:0,movement:0};
    for(let i=0;i<checkCount;i++)starts.push(Math.floor(i*N/checkCount));
    for(const i of starts){
      const e=c.edges[i];if(e.u===e.v)continue;
      const u=p[e.u],v=p[e.v],a=center(u),b=center(v);
      // Compare the extra cost on visible wire, not the width of a large title.
      const gap=Math.hypot(Math.max(0,u.x-v.x-v.width,v.x-u.x-u.width),Math.max(0,u.y-v.y-v.height,v.y-u.y-u.height));
      len+=dist(a,b)+(e.strength-1)*gap;const bb=pointBounds(a,b,2);
      const found=idx.query(bb).concat(walls.query(bb));tick(found.length+lines.length+1);
      for(const r of found)if(r.id!==ns[e.u].id&&r.id!==ns[e.v].id&&crossesBox(a,b,r,1))blocking++;
      for(const [s,t,u,v] of lines)if(e.u!==u&&e.u!==v&&e.v!==u&&e.v!==v&&intersection(a,b,s,t)<0)crossings++;
      lines.push([a,b,e.u,e.v]);
    }
    let mass=0;for(const k of c.members){const w=Math.pow(1+Math.max(0,ns[k].weight),2);mass+=w;movement+=Math.min(3000,Math.hypot(ns[k].x-p[k].x,ns[k].y-p[k].y))*w;}
    // The movement term is a fixed multiple of a weighted (bounded) metric:
    // for a fixed set of canonical candidates, the chosen layout remains its own
    // minimizer on the next application (triangle inequality). Ties use loop order.
    return {base:(len+blocking*220+crossings*(c.hasSpine&&c.members.length<=48&&c.edges.length>c.members.length?250:145))/Math.max(1,lines.length),movement:.055*movement/Math.max(1,mass)};
  }
  /* Tree-specialized floorplanner. A subtree's root sits at its near corner,
   * exposed on both incoming faces. Its children either occupy a vertical stack
   * on the right or a horizontal strip below. Choosing that split independently
   * per subtree lets deep trees turn without putting a connector through a label.
   * Child envelopes are disjoint, connectors use their parent's private gutter,
   * and all ports on a fan follow the physical ordering of their targets.
   * Mirroring complete root branches puts the main hub in the middle. */
  function treeFloorplans(c,ns,T,transposed=false){
    const tree=c.members.length>1&&c.edges.length===c.members.length-1&&c.edges.every(e=>e.u!==e.v);
    if(!tree)return null;
    const {hub,members}=c, kids=new Map(members.map(k=>[k,[]]));
    for(const k of members)if(k!==hub)kids.get(T.parent[k]).push(k);
    if(members.length>=10&&members.every(k=>ns[k].adj.size<=2)){
      // Fold a long unbranched concept chain into reading rows instead of a
      // 50-screen-long strip. Directional arrowheads still follow each original
      // edge. The row turns join the same outside column with zero crossings.
      const ends=members.filter(k=>ns[k].adj.size===1).sort((a,b)=>ns[b].outgoing-ns[a].outgoing||c.rank(a,b)),order=[ends[0]];
      while(order.length<members.length){const k=order.at(-1),prev=order.at(-2);order.push([...ns[k].adj.keys()].find(i=>i!==prev));}
      const aw=members.reduce((v,k)=>v+ns[k].width,0)/members.length,ah=members.reduce((v,k)=>v+ns[k].height,0)/members.length;
      const target=Math.sqrt(1.45*members.length*(ah+35)/(aw+35)),seen=new Set(),result=[];
      for(const f of [.83,1,1.22]){
        const count=Math.max(3,Math.round(target*f));if(seen.has(count))continue;seen.add(count);
        const cols=new Float64Array(count),rows=new Float64Array(Math.ceil(order.length/count)),cells=[];
        order.forEach((k,i)=>{const r=Math.floor(i/count),col=r%2?count-1-i%count:i%count;
          cells.push([col,r]);cols[col]=Math.max(cols[col],ns[k].width);rows[r]=Math.max(rows[r],ns[k].height);});
        const mid=arr=>{let s=0;return arr.map((w,i)=>{const v=s+w/2;s+=w+47+2*extraClear;return v;});},X=mid(cols),Y=mid(rows),centers=new Map(),channels=[];
        order.forEach((k,i)=>{const [a,b]=cells[i];centers.set(k,[X[a],Y[b]]);if(i){
          const [x,y]=cells[i-1],side=b!==y?1:a>x?0:2;channels.push({u:order[i-1],v:k,side,lane:0});}});
        const base=centers.get(hub);for(const [k,v] of centers)centers.set(k,[v[0]-base[0],v[1]-base[1]]);result.push({centers,channels});
      }
      return result;
    }
    if(kids.get(hub).length===members.length-1&&members.length>=9){
      const kids0=kids.get(hub).slice().sort(c.rank),K=kids0.length,plans=[];
      // A box and a finite ray separate on X, Y, or the ray's normal (SAT).
      // All centers scale from the hub, so each axis gives an exact minimum
      // radius; no guessed circle diameter or repeated pixel stepping is needed.
      for(const [rot,ratio,stagger] of (K<=90?[[0,1,0],[.38,1.25,0],[.85,1.55,.30],[.19,1.3,.40],[.48,1,.34]]:[[0,1.25,0],[.35,1.2,.32]])){
        let angles=kids0.map((_,i)=>2*Math.PI*(i+.5)/K+rot);
        for(let pass=0;pass<4;pass++){
          const weights=kids0.map((k,i)=>{const n=ns[k],a=angles[i];return Math.abs(Math.sin(a))*n.width/ratio+Math.abs(Math.cos(a))*n.height+17;});
          const sum=weights.reduce((s,v)=>s+v,0);let seen=0;
          angles=weights.map(w=>{const a=rot+2*Math.PI*(seen+w/2)/sum;seen+=w;return a;});
        }
        const vec=angles.map((a,i)=>{const s=1+(i%2?1:-1)*stagger;return [s*ratio*Math.cos(a),s*Math.sin(a)];});
        const safe=(extent,d)=>Math.abs(d)>EPS?extent/Math.abs(d):Infinity;
        let radius=0;
        for(let i=0;i<K;i++){
          const v=vec[i],n=ns[kids0[i]];
          radius=Math.max(radius,Math.min(safe((n.width+ns[hub].width)/2+NODE_GAP+2,v[0]),safe((n.height+ns[hub].height)/2+NODE_GAP+2,v[1])));
          for(let j=0;j<K;j++)if(j!==i){const w=vec[j],m=ns[kids0[j]],hx=m.width/2+CLEAR+2,hy=m.height/2+CLEAR+2;
            if(i<j)radius=Math.max(radius,Math.min(safe((n.width+m.width)/2+NODE_GAP+2,v[0]-w[0]),safe((n.height+m.height)/2+NODE_GAP+2,v[1]-w[1])));
            const ax=Math.max(0,Math.min(0,v[0])-w[0],w[0]-Math.max(0,v[0])),ay=Math.max(0,Math.min(0,v[1])-w[1],w[1]-Math.max(0,v[1]));
            const norm=Math.abs(v[0]*w[1]-v[1]*w[0]);
            radius=Math.max(radius,Math.min(safe(hx,ax),safe(hy,ay),safe(Math.abs(v[1])*hx+Math.abs(v[0])*hy,norm)));
          }
        }
        const centers=new Map([[hub,[0,0]]]);kids0.forEach((k,i)=>centers.set(k,[radius*vec[i][0],radius*vec[i][1]]));plans.push({centers,channels:[]});
      }
      return plans;
    }
    const typical=members.map(k=>ns[k].fontSize).sort((a,b)=>a-b)[members.length>>1],
      gutter=clip(typical*3.15,61,112)+2*extraClear,gap=clip(typical*1.72,32,68)+2*extraClear,choices=new Map();
    function choose(raw,cap){
      raw.sort((a,b)=>a.w-b.w||a.h-b.h||a.wire-b.wire);
      const frontier=[];let h=Infinity;for(const o of raw){if(o.h<h-.001){frontier.push(o);h=o.h;}}
      if(frontier.length<=cap)return frontier;
      const keep=new Set(),pick=fn=>{let s=Infinity,r;for(const a of frontier){const t=fn(a);if(t<s){s=t;r=a;}}keep.add(r);};
      pick(a=>a.w*a.h);pick(a=>a.wire);const lo=Math.log2(frontier[0].w/frontier[0].h),hi=Math.log2(frontier.at(-1).w/frontier.at(-1).h);
      for(let i=0;i<cap-2;i++){const target=lo+(hi-lo)*i/(cap-3);pick(a=>Math.abs(Math.log2(a.w/a.h)-target));}
      return [...keep];
    }
    const order=members.slice().sort((a,b)=>c.depths[b]-c.depths[a]||a-b);
    for(const k of order){
      if(k===hub)continue;const n=ns[k],group=kids.get(k);if(!group.length){choices.set(k,[{k,w:n.width,h:n.height,wire:0,entries:[]}]);continue;}
      const acc=[];
      for(const vertical of [false,true]){
        const axis=o=>vertical?o.h:o.w,across=o=>vertical?o.w:o.h;
        const min=Math.max(...group.map(j=>Math.min(...choices.get(j).map(axis))));
        const all=[...new Set(group.flatMap(j=>choices.get(j).map(axis)).filter(v=>v>=min))].sort((a,b)=>a-b);
        const thresholds=all.length<=24?all:Array.from({length:24},(_,i)=>all[Math.round(i*(all.length-1)/23)]);
        for(const limit of thresholds){
          const entries=group.map(j=>choices.get(j).filter(a=>axis(a)<=limit+.001).sort((a,b)=>across(a)-across(b)||a.wire-b.wire)[0])
            .sort((a,b)=>across(a)-across(b)||c.rank(a.k,b.k));let span=0,mx=0,wire=0;
          for(const a of entries){mx=Math.max(mx,axis(a));wire+=a.wire+Math.hypot(gutter,span);span+=across(a)+gap;}
          span-=gap;acc.push({k,vertical,entries,wire,w:vertical?Math.max(n.width,span):n.width+gutter+mx,h:vertical?n.height+gutter+mx:Math.max(n.height,span)});
        }
      }
      choices.set(k,choose(acc,9));
    }
    const h=ns[hub],rootKids=kids.get(hub),min=Math.max(...rootKids.map(k=>Math.min(...choices.get(k).map(a=>a.w)))),
      widths=[...new Set(rootKids.flatMap(k=>choices.get(k).map(a=>a.w)).filter(w=>w>=min))].sort((a,b)=>a-b);
    const plans=[];
    for(const threshold of widths.length<=20?widths:Array.from({length:20},(_,i)=>widths[Math.round(i*(widths.length-1)/19)])){
      const sides=[[],[]],high=[0,0],wide=[0,0];let wire=0;
      const trees=rootKids.map(k=>choices.get(k).filter(a=>a.w<=threshold+.001).sort((a,b)=>a.h-b.h||a.wire-b.wire)[0])
        .sort((a,b)=>b.h-a.h||c.rank(a.k,b.k));
      for(const a of trees){const dir=ns[hub].adj.get(a.k),s=high[0]===high[1]?(dir.forward>dir.n/2?1:0):high[0]<high[1]?0:1;
        sides[s].push(a);high[s]+=a.h+gap;wide[s]=Math.max(wide[s],a.w);wire+=a.wire;}
      const w=h.width+wide[0]+wide[1]+gutter*sides.filter(a=>a.length).length,hh=Math.max(h.height,high[0]-gap,high[1]-gap);
      plans.push({w,h:hh,sides,wire});
    }
    const best=choose(plans,7);
    // Evaluate compactness before rendering candidate positions. The aspect
    // penalty is symmetric in log space, not a mandate to fill a square.
    best.sort((a,b)=>(a.w*a.h*(1+.28*Math.abs(Math.log2(a.w/a.h/1.4))))-(b.w*b.h*(1+.28*Math.abs(Math.log2(b.w/b.h/1.4)))));
    const result=best.slice(0,3).map(plan=>{
      const centers=new Map([[hub,[0,0]]]),channels=[];
      function fill(o,ox,oy,sx,sy){
        const n=ns[o.k];centers.set(o.k,[ox+sx*n.width/2,oy+sy*n.height/2]);
        let cross=0;const entries=o.entries,side=o.vertical?(sy>0?1:3):(sx>0?0:2);
        for(let i=0;i<entries.length;i++){const a=entries[i],x=ox+sx*(o.vertical?cross:n.width+gutter),y=oy+sy*(o.vertical?n.height+gutter:cross);
          const sign=o.vertical?sx:sy;channels.push({u:o.k,v:a.k,side,lane:entries.length<2?0:sign*.72*(i*2/(entries.length-1)-1)});
          fill(a,x,y,sx,sy);cross+=(o.vertical?a.w:a.h)+gap;}
      }
      for(let s=0;s<2;s++){const arr=plan.sides[s],sx=s?1:-1,span=arr.reduce((a,o)=>a+o.h,0)+Math.max(0,arr.length-1)*gap;
        // Alternate larger branches about the centre rather than concatenating
        // all heavy blocks on one side.
        const placed=[];let above=0,below=0;for(const o of arr){if(above<=below){placed.unshift(o);above+=o.h+gap;}else{placed.push(o);below+=o.h+gap;}}
        let y=-span/2;
        for(let i=0;i<placed.length;i++){const o=placed[i],sy=(y+o.h/2)<0?-1:1,oy=sy<0?y+o.h:y;
          channels.push({u:hub,v:o.k,side:s?0:2,lane:placed.length<2?0:.72*(i*2/(placed.length-1)-1)});
          fill(o,sx*(h.width/2+gutter),oy,sx,sy);y+=o.h+gap;}
      }
      return {centers,channels};
    });
    // A root can also feed top/bottom stacks; labels stay upright. Evaluate a
    // transposed working geometry, then reflect the entire plan back to scene
    // coordinates. This avoids pathological aspect ratios in broad canopies.
    if(!transposed&&members.length>=7){
      const rotated=treeFloorplans(c,ns.map(n=>({...n,width:n.height,height:n.width})),T,true);
      for(const a of rotated)result.push({centers:new Map([...a.centers].map(([k,p])=>[k,[p[1],p[0]]])),
        channels:a.channels.map(q=>({...q,side:[1,0,3,2][q.side]}))});
    }
    return result;
  }
  // Keep a legible high-emphasis backbone even when cross-links create cycles.
  // Kruskal chooses a maximum-emphasis spanning tree (parallel links count only
  // once); real edges not chosen here are still present in scoring and routing.
  // This is a candidate, never a forced tree drawing of the full graph.
  function backbone(c,ns){
    if(!c.hasSpine||c.members.length<4||c.members.length>140||c.edges.length<c.members.length||
      c.edges.length>2.4*c.members.length)return null;
    const rep=Array.from({length:ns.length},(_,i)=>i),find=k=>{while(rep[k]!==k){rep[k]=rep[rep[k]];k=rep[k];}return k;},
      selected=[],near=Array.from({length:ns.length},()=>[]);
    const ranked=c.edges.filter(e=>e.u!==e.v).sort((a,b)=>b.strength-a.strength||
      ns[b.u].adj.get(b.v).n-ns[a.u].adj.get(a.v).n||
      Math.min(c.depths[a.u],c.depths[a.v])-Math.min(c.depths[b.u],c.depths[b.v])||
      cmp(a.id,b.id));
    for(const e of ranked){const a=find(e.u),b=find(e.v);if(a===b)continue;
      rep[a]=b;selected.push(e);near[e.u].push(e.v);near[e.v].push(e.u);
      if(selected.length===c.members.length-1)break;}
    const parent=new Int32Array(ns.length),depths=new Int32Array(ns.length),queue=[c.hub];depths.fill(-1);depths[c.hub]=0;
    for(let i=0;i<queue.length;i++)for(const j of near[queue[i]])if(depths[j]===-1){
      depths[j]=depths[queue[i]]+1;parent[j]=queue[i];queue.push(j);}
    // treeFloorplans' path/star shortcuts inspect adjacency, so give them the
    // actual backbone adjacency rather than that of the original cyclic graph.
    const nodes=ns.map((v,i)=>({...v,adj:new Map(near[i].map(j=>[j,v.adj.get(j)]))}));
    return treeFloorplans({...c,edges:selected,depths},nodes,{parent});
  }
  function placeGraph(ns,comps,obs,tick,packSelected=false){
    const walls=new Index(),p=ns.map(n=>at(n,n.x,n.y)),skipped=ns.filter(n=>!n.degree).length;
    const fixed=[...obs,...p.filter((r,i)=>ns[i].locked||!ns[i].degree&&!packSelected)];
    for(const a of fixed)walls.insert(a,bounds(a));
    const stats=[],channelMap=new Map();
    for(const c of comps){
      const hub=ns[c.hub], pos=hub.locked?[hub.x,hub.y]:freeLocation(hub,[hub.x,hub.y],walls,null,tick),
        hCenter=[pos[0]+hub.width/2,pos[1]+hub.height/2];
      const topo=topology(c,ns);
      const order=c.members.filter(k=>!ns[k].locked&&k!==c.hub).sort((a,b)=>c.depths[a]-c.depths[b]||c.rank(a,b));
      let best=null,bestCost=Infinity,bestChannels=null,bestKind=null;const finalists=new Map();
      function offer(centerOf,channels,bias,kind){
        const q=p.slice(),local=new Index();q[c.hub]=at(hub,...pos);if(!hub.locked)local.insert(q[c.hub],bounds(q[c.hub]));
        for(const k of order){
          const n=ns[k],[u,v]=centerOf(k),x=snap(hCenter[0]+u-n.width/2),y=snap(hCenter[1]+v-n.height/2);
          const xy=freeLocation(n,[x,y],walls,local,tick);q[k]=at(n,...xy);local.insert(q[k],bounds(q[k]));
        }
        const rough=candidateCost(c,ns,q,walls,local,tick);
        let score=rough.base+rough.movement+bias;
        if(kind&&(channels||c.members.length<=72&&c.edges.length<=132||c.hasSpine&&c.members.length<=140&&c.edges.length<=190||c.edges.length===c.members.length-1)){
          if(!finalists.has(kind))finalists.set(kind,[]);
          finalists.get(kind).push({q,kind,channels,base:rough.base+bias,movement:rough.movement});
        }
        if(channels){
          let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,density=0;
          for(const k of c.members){const r=q[k];minX=Math.min(minX,r.x);maxX=Math.max(maxX,r.x+r.width);minY=Math.min(minY,r.y);maxY=Math.max(maxY,r.y+r.height);density+=r.width*r.height;}
          const sx=maxX-minX,sy=maxY-minY;
          score+=97*Math.abs(Math.log2(sx/sy/1.45))+20*Math.sqrt(sx*sy/density);
        }
        if(score<bestCost-1e-7){bestCost=score;best=q;bestChannels=channels;bestKind=kind||"terraces";}
      }
      const plans=treeFloorplans(c,ns,topo);
      if(plans){
        for(const z of plans)for(const sx of [1,-1])for(const sy of [1,-1]){
          const flipped=z.channels.map(q=>({...q,side:q.side%2?(sy>0?q.side:(q.side+2)%4):(sx>0?q.side:(q.side+2)%4),lane:q.lane*(q.side%2?sx:sy)}));
          offer(k=>{const a=z.centers.get(k);return [a[0]*sx,a[1]*sy];},flipped,0,"terraces");
        }
      }else for(const vertical of (c.members.length<=190?[false,true]:[false])){
        const grid=coordinates(c,topo,ns,vertical);
        for(const alongSign of [1,-1])for(const crossSign of [1,-1]){
          offer(k=>{const u=grid.along[k]*alongSign,v=grid.across[k]*crossSign;return vertical?[v,u]:[u,v];},null,vertical?9:0,vertical?"layer-y":"layer-x");}
      }
      if(!plans){
        const spine=backbone(c,ns);
        if(spine)for(const z of spine.slice(0,5))for(const sx of [1,-1])for(const sy of [1,-1]){
          offer(k=>{const a=z.centers.get(k);return [a[0]*sx,a[1]*sy];},null,0,"backbone");
        }
      }
      // Compare deterministic collision/mass fields with topological terraces
      // and stress layouts using route geometry, not a scatterplot aesthetic.
      const force=compassFields(c,ns,topo,tick);
      for(const [trial,m] of force.entries())for(const sx of [1,-1])for(const sy of [1,-1]){
        offer(k=>{const [x,y]=m.get(k);return [sx*x,sy*y];},null,0,"compass"+trial);
      }
      if(!plans)for(const [trial,m] of stressLayouts(c,ns,tick).entries())for(const expansion of (c.edges.length>=c.members.length*1.24&&c.members.length<=72?[1,1.23]:[1]))for(const sx of [1,-1])for(const sy of [1,-1]){
        offer(k=>{const [x,y]=m.get(k);return [sx*x*expansion,sy*y*expansion];},null,0,"stress"+trial+"-"+expansion);
      }
      // For small cross-linked maps a strong title spring can lock every
      // seed into the same tangle. Embed one neutral graph-distance seed, then
      // pull only its emphasized neighbors towards the hub by up to a quarter.
      // Also try the other orientation: swapping axes changes label clearance.
      // Use the ordinary route checks and the same font-aware score throughout.
      const mixed=!plans&&ns.length<=96&&c.hasSpine&&c.members.length>=4&&c.members.length<=48&&
        c.edges.length>c.members.length&&c.edges.length<=78&&tick.remaining()>2200000;
      if(mixed){
        const seed=stressLayouts(c,ns,tick,true),attraction=new Float64Array(ns.length);
        for(const e of c.edges)if(e.u!==e.v){
          const amount=Math.sqrt((e.strength-1)/3);
          for(const k of [e.u,e.v])attraction[k]=Math.max(amount,attraction[k]);
        }
        for(const transpose of [false,true])for(const shrink of [.25,.125,0])for(const size of [1,1.125,1.23,1.3]){
          for(const sx of [1,-1])for(const sy of [1,-1]){
            offer(k=>{
              const [x,y]=seed.get(k),f=size*(1-shrink*attraction[k]);
              return transpose?[sx*y*f,sy*x*f]:[sx*x*f,sy*y*f];
            },null,0,"balanced-"+Number(transpose)+"-"+size+"-"+shrink);
          }
        }
      }
      if(finalists.size&&tick.remaining()>50000){
        // Estimate with centerlines then test actual routed candidates. Choose
        // finalists ONLY from structural scores (never based on input node
        // motion), so choosing a finalist cannot change the field next click.
        const isTree=!!plans,small=c.members.length<=72,orders=[...finalists.values()].map(group=>
          group.sort((a,b)=>a.base-b.base)).sort((a,b)=>a[0].base-b[0].base);
        const groups=orders.slice(0,isTree?4:mixed?30:14),limit=isTree?(small?7:3):2;
        const ids=new Set(c.members.map(k=>ns[k].id)),outside=walls.all.map(e=>e.item).filter(r=>!ids.has(r.id)),
          allowance=Math.min(2800000,Math.floor(tick.remaining()*.52)),perTry=Math.min(isTree?700000:185000,Math.floor(allowance/(groups.length*limit)));
        let bestExact=Infinity;
        for(const group of groups)for(const f of group.slice(0,limit)){
          let effort=0;const probe=n=>{if((effort+=n)>perTry)fail("probe-limit");tick(n);};
          const ch=new Map((f.channels||[]).map(q=>[Math.min(q.u,q.v)+":"+Math.max(q.u,q.v),q]));
          let rr;try{rr=routeGraph(ns,c.edges,f.q,[],probe,ch,false,[...outside,...c.members.map(k=>f.q[k])]).stats;}
          catch(e){if(["no-clear-route","probe-limit"].includes(e.organizeReason))continue;throw e;}
          const xs=c.members.map(k=>f.q[k]),w=Math.max(...xs.map(n=>n.x+n.width))-Math.min(...xs.map(n=>n.x)),
            h=Math.max(...xs.map(n=>n.y+n.height))-Math.min(...xs.map(n=>n.y)),area=xs.reduce((s,n)=>s+n.width*n.height,0);
          const space=(isTree?13:7)*Math.sqrt(w*h/Math.max(1,area))+82*Math.max(0,Math.abs(Math.log(w/h))-.85);
          const crossing=isTree?(rr.crossings?1e6+rr.crossings*1000:0):0,shared=isTree&&rr.overlapLength>.1?40000+rr.overlapLength:0;
          const pathCost=mixed?
            1.65*rr.lineLength+1.4*rr.emphasisLength+1450*rr.crossings+360*rr.bends+400*rr.bentRoutes:
            .53*rr.lineLength+rr.emphasisLength+650*rr.crossings+235*rr.bends+250*rr.bentRoutes;
          const actual=crossing+shared+(pathCost+4.2*rr.overlapLength)/c.edges.length+space+f.movement;
          if(actual<bestExact-1e-7){bestExact=actual;best=f.q;bestChannels=f.channels;bestKind=f.kind;}
        }
      }
      if(bestChannels)for(const ch of bestChannels)channelMap.set(Math.min(ch.u,ch.v)+":"+Math.max(ch.u,ch.v),ch);
      for(const k of c.members){p[k]=best[k];if(!ns[k].locked)walls.insert(p[k],bounds(p[k]));}
      stats.push({size:c.members.length,solver:bestKind,hub:hub.id,hubMoved:Math.hypot(hub.x-p[c.hub].x,hub.y-p[c.hub].y)>EPS});
    }
    if(packSelected){
      const loose=ns.filter(n=>!n.locked&&!n.degree).sort((a,b)=>b.fontSize-a.fontSize||a.i-b.i);
      if(loose.length){
        // Sort by actual text emphasis then stable ID. A fixed leader, not the
        // previous bounding-box midpoint, makes the grid a true fixed point.
        const root=loose[0],xy=freeLocation(root,[root.x,root.y],walls,null,tick),
          cols=Math.ceil(Math.sqrt(loose.length)),w=Array(cols).fill(0),h=Array(Math.ceil(loose.length/cols)).fill(0);
        loose.forEach((n,i)=>{w[i%cols]=Math.max(w[i%cols],n.width);h[Math.floor(i/cols)]=Math.max(h[Math.floor(i/cols)],n.height);});
        const offsets=(size,start)=>{let x=start;return size.map(z=>{const a=x;x+=z+NODE_GAP+10;return a;});},X=offsets(w,xy[0]),Y=offsets(h,xy[1]);
        loose.forEach((n,i)=>{const v=freeLocation(n,[X[i%cols],Y[Math.floor(i/cols)]],walls,null,tick);p[n.i]=at(n,...v);walls.insert(p[n.i],bounds(p[n.i]));});
      }
    }
    return {p,stats,skipped,channelMap};
  }
  function outline(n,dx,dy){
    const [cx,cy]=center(n),rx=n.width/2,ry=n.height/2;if(Math.abs(dx)+Math.abs(dy)<EPS)dx=1;
    const ux=dx/rx,uy=dy/ry;
    const s=n.type==="ellipse"?Math.hypot(ux,uy):n.type==="diamond"?Math.abs(ux)+Math.abs(uy):Math.max(Math.abs(ux),Math.abs(uy));
    return [cx+dx/s,cy+dy/s];
  }
  const fromPort=(n,p)=>[n.x+p[0]*n.width,n.y+p[1]*n.height];
  const opposite=s=>(s+2)%4,dir=[[1,0],[0,1],[-1,0],[0,-1]];
  function sidePort(n,s,lane,custom){
    if(custom)return fromPort(n,custom);
    const [cx,cy]=center(n),t=clip(lane,-.68,.68),r=s%2?n.height/2:n.width/2;
    const f=n.type==="ellipse"?Math.sqrt(1-t*t):n.type==="diamond"?1-Math.abs(t):1;
    return s%2?[cx+t*n.width/2,cy+dir[s][1]*r*f]:[cx+dir[s][0]*r*f,cy+t*n.height/2];
  }
  function stub(n,r,s,g){
    return s===0?[n.x+n.width+g,r[1]]:s===1?[r[0],n.y+n.height+g]:s===2?[n.x-g,r[1]]:[r[0],n.y-g];
  }
  function clean(points){
    const out=[];
    for(const raw of points){const p=raw.slice();if(out.length&&same(p,out.at(-1)))continue;
      while(out.length>=2){const a=out.at(-2),b=out.at(-1),x=b[0]-a[0],y=b[1]-a[1],u=p[0]-b[0],v=p[1]-b[1];
        if(Math.abs(cross(x,y,u,v))>1e-6||x*u+y*v<0)break;out.pop();}
      out.push(p);}
    return out;
  }
  function interior(a,b,n){
    if(n.type==="ellipse"){
      const [cx,cy]=center(n),sx=(a[0]-cx)*2/n.width,sy=(a[1]-cy)*2/n.height,dx=(b[0]-a[0])*2/n.width,dy=(b[1]-a[1])*2/n.height;
      const t=clip(-(sx*dx+sy*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(sx+t*dx,sy+t*dy)<.99999;
    }
    if(n.type==="diamond"){const [cx,cy]=center(n),f=p=>{const x=(p[0]-cx)*2/n.width,y=(p[1]-cy)*2/n.height;return [x+y,x-y];};
      return crossesBox(f(a),f(b),{x:-1,y:-1,width:2,height:2},-1e-5);}
    return crossesBox(a,b,n,-.00001);
  }
  function routeGraph(ns,edges,p,obs,tick,channelMap,reverseOrder=false,visible=null,rescue=false){
    const blocks=new Index(),traces=new Index(),groups=new Map(),routed=[],right=new Map();
    for(const box of visible||[...obs,...p])blocks.insert(box,bounds(box,CLEAR));
    for(const e of edges){const key=Math.min(e.u,e.v)+":"+Math.max(e.u,e.v);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);}
    for(const g of groups.values())for(let i=0;i<g.length;i++){g[i].bundle=g.length;g[i].lane=g.length===1?0:(i-(g.length-1)/2)*Math.min(.25,1.3/g.length);}
    // Every incident arrow has a separate ordered slot per face, not just
    // parallel duplicates. This avoids the illusion of fewer crossings created
    // by painting several orthogonal arrows over exactly the same stroke.
    const incident=new Map();
    for(const e of edges){e.slots=[[],[]];for(const [k,j,z] of [[e.u,e.v,0],[e.v,e.u,1]]){
      let a=incident.get(k);if(!a)incident.set(k,a=[]);a.push({e,j,z});}}
    for(const [k,a] of incident){const origin=center(p[k]);
      for(let side=0;side<4;side++){const angle=o=>{if(o.j===k)return o.z?.32:-.32;
        const c=center(p[o.j]),x=c[0]-origin[0],y=c[1]-origin[1];return side%2?x/(Math.abs(y)+p[k].height*.3):y/(Math.abs(x)+p[k].width*.3);};
        const ordered=a.map(o=>[o,angle(o)]).sort((u,v)=>u[1]-v[1]||cmp(u[0].e.id,v[0].e.id)||u[0].z-v[0].z);
        ordered.forEach(([o],i)=>{o.e.slots[o.z][side]=a.length===1?0:.63*(i*2/(a.length-1)-1);});}}
    // Short, heavily bound local connectors get first choice of clear channels.
    const sequence=edges.slice().sort((a,b)=>{
      const key=e=>dist(center(p[e.u]),center(p[e.v]))/((1+.015*Math.min(20,ns[e.u].degree+ns[e.v].degree))*Math.sqrt(e.strength??1));
      return key(a)-key(b)||cmp(a.id,b.id);});
    if(reverseOrder)sequence.reverse();
    const stats={crossings:0,overlapLength:0,lineLength:0,bends:0,gridSearches:0,emphasisLength:0,bentRoutes:0};
    const busy=edges.length>210;
    for(const e of sequence){
      const source=p[e.u],target=p[e.v],sCtr=center(source),tCtr=center(target),dx=tCtr[0]-sCtr[0],dy=tCtr[1]-sCtr[1],self=e.u===e.v;
      const facing=Math.abs(dx)>=Math.abs(dy)?(dx>=0?0:2):(dy>=0?1:3);
      const margin=CLEAR+.35;
      let best=null,bestScore=Infinity,bestGeom=null;
      const measure=points=>{
        const path=clean(points);if(path.length<2)return;
        let hits=0,ix=0,over=0,length=0;
        for(let k=1;k<path.length;k++){
          const a=path[k-1],b=path[k],bb=pointBounds(a,b),walls=blocks.query(bb),near=traces.query(bb);
          tick(1+walls.length+near.length);
          for(const r of walls){
            if(r===source||r===target){
              const entering=(r===source&&k===1&&e.startPort)||(r===target&&k===path.length-1&&e.endPort);
              if(!entering&&interior(a,b,r))hits++;
            }else if(crossesBox(a,b,r,CLEAR))hits++;
          }
          for(const s of near){const x=intersection(a,b,s.a,s.b);if(x<0)ix++;else over+=x;}
          length+=dist(a,b);
        }
        const bends=path.length-2,lead=bends?Math.max(0,24-dist(path[0],path[1]))+Math.max(0,24-dist(path.at(-2),path.at(-1))):0;
        const score=length+(e.strength?103:68)*bends+168*ix+2.3*over+3.2*lead;
        if(!bestGeom||hits<bestGeom.hits||(hits===bestGeom.hits&&score<bestScore-1e-6)){
          best=path;bestScore=score;bestGeom={hits,ix,over,length,bends};
        }
      };
      const chan=channelMap.get(Math.min(e.u,e.v)+":"+Math.max(e.u,e.v));
      if(chan&&!e.startPort&&!e.endPort){
        const src=p[chan.u],dst=p[chan.v],f=chan.side,t=opposite(f),
          a=sidePort(src,f,chan.lane,null),b=sidePort(dst,t,0,null),axis=f%2,run=Math.max(0,Math.abs(b[axis]-a[axis])),
          lead=Math.max(CLEAR+.35,Math.min(28,run*.40)),s=stub(src,a,f,lead),g=stub(dst,b,t,lead),
          fan=[a,s,g,b],straight=[a,b];
        // A two-point native arrow draws its head at full scale; never introduce
        // tiny rounded hooks when the direct line is already safe and legible.
        measure(chan.u===e.u?straight:straight.reverse());
        measure(chan.u===e.u?fan:fan.reverse());
      }
      const clearFan=chan&&bestGeom&&!bestGeom.hits&&!bestGeom.ix&&bestGeom.over<.01;
      if(!self&&!clearFan){
        // One center-to-center ray, clipped to the actual ellipse/diamond/box.
        // Parallel links get physically distinct ports rather than painting the
        // same line twice. Source and target are never swapped.
        if(e.bundle===1){
          const sa=e.startPort?fromPort(source,e.startPort):sCtr,ta=e.endPort?fromPort(target,e.endPort):tCtr;
          measure([e.startPort?sa:outline(source,ta[0]-sCtr[0],ta[1]-sCtr[1]),e.endPort?ta:outline(target,sa[0]-tCtr[0],sa[1]-tCtr[1])]);
        }else measure([sidePort(source,facing,e.slots[0][facing],e.startPort),sidePort(target,opposite(facing),e.slots[1][opposite(facing)],e.endPort)]);
      }
      if(e.strength&&!self&&!e.startPort&&!e.endPort&&e.bundle===1){
        // When the projections overlap, a horizontal/vertical straight line
        // can be shorter and clearer than a skew centre ray. Sample the shared
        // interval, avoiding corners, and use the TRUE outline on both sides.
        // The existing solid-body and crossing checks decide if the lane works.
        for(let axis=0;axis<2;axis++){
          const ac=axis?1:0,perp=1-ac,hw=(n,dim)=>(dim?n.height:n.width)/2,
            ss=ac?(dy>0?1:3):(dx>0?0:2);
          if(Math.abs(tCtr[ac]-sCtr[ac])<=hw(source,ac)+hw(target,ac))continue;
          const low=Math.max(sCtr[perp]-.68*hw(source,perp),tCtr[perp]-.68*hw(target,perp)),
            high=Math.min(sCtr[perp]+.68*hw(source,perp),tCtr[perp]+.68*hw(target,perp));
          if(low>high)continue;
          for(const frac of [.5,.18,.82]){
            const coord=low+(high-low)*frac;
            measure([sidePort(source,ss,(coord-sCtr[perp])/hw(source,perp),null),
              sidePort(target,opposite(ss),(coord-tCtr[perp])/hw(target,perp),null)]);
          }
        }
      }
      if(!self&&!clearFan&&(!bestGeom||bestGeom.hits||bestGeom.ix||bestGeom.over>.01)){
        // A wide label has many possible legal straight connections. Try
        // sliding its port before inventing a corner. Existing inside ports
        // are immutable. Distinct parallel edges cannot share an identical ray.
        for(const l of [0,-.42,.42])for(const r of [0,-.42,.42]){
          const v=sidePort(source,facing,clip(e.slots[0][facing]+l*.7,-.65,.65),e.startPort);
          const w=sidePort(target,opposite(facing),clip(e.slots[1][opposite(facing)]+r*.7,-.65,.65),e.endPort);
          measure([v,w]);
          if(!bestGeom.hits&&!bestGeom.ix&&bestGeom.over<.01)break;
        }
        if(e.bundle===1&&bestGeom.hits&&edges.length<=210){
          // Short visibility detours: try one corner of a blocking box before
          // falling back to a multi-elbow orthogonal corridor.
          const blocked=blocks.query(pointBounds(sCtr,tCtr,CLEAR)).filter(b=>b!==source&&b!==target&&crossesBox(sCtr,tCtr,b,CLEAR));
          for(const q of blocked.slice(0,4))for(const x of [q.x-CLEAR-6,q.x+q.width+CLEAR+6])for(const y of [q.y-CLEAR-6,q.y+q.height+CLEAR+6]){
            const v=e.startPort?fromPort(source,e.startPort):outline(source,x-sCtr[0],y-sCtr[1]),w=e.endPort?fromPort(target,e.endPort):outline(target,x-tCtr[0],y-tCtr[1]);
            measure([v,[x,y],w]);
          }
        }
      }
      if(!clearFan&&(self||!bestGeom||bestGeom.hits||bestGeom.ix||bestGeom.over>.01)){
        const opts=self?[[0,0],[1,1],[2,2],[3,3],[0,3],[1,0],[2,1],[3,2],[0,1],[2,3]]:
          [[facing,opposite(facing)],[(facing+1)%4,(facing+1)%4],[(facing+3)%4,(facing+3)%4],
           [facing,(facing+1)%4],[(facing+1)%4,opposite(facing)],[facing,(facing+3)%4],[(facing+3)%4,opposite(facing)]];
        const ports=[];
        for(const [s,t] of opts){
          const start=sidePort(source,s,e.slots[0][s],e.startPort),end=sidePort(target,t,e.slots[1][t],e.endPort);
          const lead=(n,pt,face)=>{const long=stub(n,pt,face,Math.max(CLEAR+.35,self?34:27)),near=blocks.query(pointBounds(pt,long));tick(near.length+1);
            return near.some(r=>r!==n&&crossesBox(pt,long,r,CLEAR))?stub(n,pt,face,margin):long;};
          const a=lead(source,start,s),b=lead(target,end,t);
          ports.push({start,end,a,b});
          if(self&&s===t&&!e.startPort&&!e.endPort){
            // Distinct same-face ports can form a small U in a narrow aisle.
            // Retain a real loop even when the adjacent three faces are blocked.
            for(const span of [11,22,32])measure([start,stub(source,start,s,span),stub(target,end,t,span),end]);
          }
          const offer=inner=>measure([start,a,...inner,b,end]);
          offer([[a[0],b[1]]]);offer([[b[0],a[1]]]);
          if(!self){
            const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;offer([[mx,a[1]],[mx,b[1]]]);offer([[a[0],my],[b[0],my]]);
          }
          if(bestGeom&&!bestGeom.hits&&!bestGeom.ix&&bestGeom.over<.01&&busy)break;
        }
        if(!bestGeom||bestGeom.hits){
          // Orthogonal visibility-grid A* for walls requiring several turns.
          // Try a few port pairs. Exposed corner tracks are sorted deterministically.
          const candidates=ports.slice(0,busy?3:6);
          const tryGrid=wide=>{for(const o of candidates){
            stats.gridSearches++;const way=findDetour(o.a,o.b,blocks,tick,wide);
            if(way)measure([o.start,...way,o.end]);
            if(bestGeom&&!bestGeom.hits)break;
          }};
          tryGrid(false);
          // Only a real routing failure gets a broader visibility grid. Do
          // not change routes that already work, speculative placement scores,
          // or the optional reverse-order refinement. All attempts share tick.
          if(rescue&&(!bestGeom||bestGeom.hits))tryGrid(true);
        }
      }
      // If no safe route was found within the explicit search bound, never apply
      // a partial scene with a connector running through someone else's drawing.
      if(!bestGeom||bestGeom.hits)fail("no-clear-route");
      stats.emphasisLength+=((e.strength??1)-1)*bestGeom.length;stats.bentRoutes+=Number(bestGeom.bends>0);
      stats.crossings+=bestGeom.ix;stats.overlapLength+=bestGeom.over;stats.lineLength+=bestGeom.length;stats.bends+=bestGeom.bends;
      for(let i=1;i<best.length;i++)traces.insert({a:best[i-1],b:best[i]},pointBounds(best[i-1],best[i]));
      right.set(e.id,{id:e.id,points:best.map(a=>a.map(x=>Object.is(x,-0)?0:x))});
    }
    for(const e of edges)routed.push(right.get(e.id));
    stats.overlapLength=snap(stats.overlapLength);stats.lineLength=snap(stats.lineLength);
    return {routed,stats};
  }
  function findDetour(start,goal,blocks,tick,wide){
    const sep=CLEAR+.22;
    for(const margin of wide?[1800]:[90,420]){
      const region=pointBounds(start,goal,margin),near=blocks.query(region),cen=[(start[0]+goal[0])/2,(start[1]+goal[1])/2];
      near.sort((a,b)=>dist(center(a),cen)-dist(center(b),cen)||a.x-b.x||a.y-b.y);
      const subset=near.slice(0,wide?90:margin===90?15:26),xs=new Set([start[0],goal[0],region[0],region[2]]),ys=new Set([start[1],goal[1],region[1],region[3]]);
      for(const r of subset){xs.add(r.x-sep);xs.add(r.x+r.width+sep);ys.add(r.y-sep);ys.add(r.y+r.height+sep);}
      const X=[...xs].sort((a,b)=>a-b),Y=[...ys].sort((a,b)=>a-b),nx=X.length,ny=Y.length;
      // Charge the wider grid allocation and queue visits to the request's
      // existing deterministic budget. Individual searches are capped too.
      if(wide)tick(nx*ny*3);
      const first=X.indexOf(start[0])+nx*Y.indexOf(start[1]),last=X.indexOf(goal[0])+nx*Y.indexOf(goal[1]);
      const metric=p=>Math.abs(X[p%nx]-goal[0])+Math.abs(Y[Math.floor(p/nx)]-goal[1]);
      const heap=new Heap(),cost=new Float64Array(nx*ny*3),prev=new Int32Array(cost.length),checked=new Map();
      cost.fill(Infinity);prev.fill(-1);cost[first*3]=0;heap.push(metric(first),[first*3,0]);
      let result=-1,steps=0;
      while(heap.a.length&&steps++<(wide?60000:9600)){
        if(wide)tick(1);
        const [index,g]=heap.pop().obj;if(g>cost[index]+EPS)continue;
        const spot=Math.floor(index/3),old=index%3,x=spot%nx,y=Math.floor(spot/nx);if(spot===last){result=index;break;}
        for(const [dx,dy,d] of [[1,0,1],[0,1,2],[-1,0,1],[0,-1,2]]){
          const a=x+dx,b=y+dy;if(a<0||b<0||a>=nx||b>=ny)continue;
          const next=a+nx*b,ni=next*3+d,t=g+Math.abs(X[x]-X[a])+Math.abs(Y[y]-Y[b])+(old&&old!==d?20:0);
          if(t>=cost[ni]-EPS)continue;
          const key=Math.min(spot,next)*nx*ny+Math.max(spot,next);let safe=checked.get(key);
          if(safe==null){const u=[X[x],Y[y]],v=[X[a],Y[b]],walls=blocks.query(pointBounds(u,v));tick(1+walls.length);
            safe=!walls.some(r=>crossesBox(u,v,r,CLEAR));checked.set(key,safe);}
          if(!safe)continue;
          cost[ni]=t;prev[ni]=index;heap.push(t+metric(next),[ni,t]);
        }
      }
      if(result!==-1){const points=[];for(let i=result;i!==-1;i=prev[i]){const k=Math.floor(i/3);points.push([X[k%nx],Y[Math.floor(k/nx)]]);}
        return clean(points.reverse());}
    }return null;
  }
  // Never repositions a box, not even an overlapping movable one. Useful for
  // retargeting an explicitly identified subset of owned multisegment arrows
  // after a size change. Output stays atomic; unrelated paths are not supplied.
  function routeFixedMindmap(input){
    let work=0;const tick=n=>{if(n>LIMITS.work-work){work=LIMITS.work;fail("work-limit");}work+=n;};tick.remaining=()=>LIMITS.work-work;
    try{
      const {ns,edges,obstacles}=parse(input),p=ns.map(n=>at(n,n.x,n.y)),{routed,stats}=routeGraph(ns,edges,p,obstacles,tick,new Map(),false,null,true);
      return {ok:true,positions:p.map(asOutput),routes:routed,metrics:{...stats,work},warnings:[]};
    }catch(e){if(!e.organizeReason)throw e;return {ok:false,reason:e.organizeReason,positions:[],routes:[],metrics:{work},warnings:[]};}
  }
  // Re-layout is destructive to a reader's mental map. Compare the existing
  // arrangement only when there is enough clearance and it already looks like
  // a compact, essentially planar straight-line drawing. Scrambles, distant
  // titles and dense annotations must not qualify by accident. This candidate
  // cannot displace a cleaner computed drawing merely to save wire or motion.
  function readableOriginal(ns,edges,obs,placed,drawn,tick){
    if(ns.length<6||!edges.length||edges.length>190||tick.remaining()<30000||
      !placed.some((p,i)=>p.x!==ns[i].x||p.y!==ns[i].y))return null;
    const positions=ns.map(n=>at(n,n.x,n.y)),index=new Index(),art=new Index(),gap=14+2*extraClear;
    for(const o of obs)art.insert(o,bounds(o));
    let changes=0;
    // Repair a handful of colliding boxes rather than dissolving a clean
    // map. Fixed items are inserted first. Larger, more connected topics are
    // then protected from displacement by lower-ranked labels.
    const byRank=ns.slice().sort((a,b)=>Number(b.locked||!b.degree)-Number(a.locked||!a.degree)||b.weight-a.weight||a.i-b.i);
    for(const v of byRank){
      let n=positions[v.i];const walls=index.query(bounds(n,gap)),decorations=art.query(bounds(n));tick(1+walls.length+decorations.length);
      // An existing decoration may intentionally sit closer than a node gutter.
      // Retaining its position is safe if the bodies do not intersect.
      if(decorations.some(o=>intBox(n,o))||walls.some(o=>intBox(n,o,gap))){
        if(++changes>Math.max(1,Math.floor(ns.length*.05))||v.locked||!v.degree||tick.remaining()<100000)return null;
        const target=[n.x,n.y],xy=freeLocation(v,target,index,art,tick);
        if(dist(target,xy)>Math.max(n.width,n.height)||!validRect(at(v,...xy)))return null;
        n=positions[v.i]=at(v,...xy);
      }
      index.insert(n,bounds(n));
    }
    const allowance=Math.min(65000,tick.remaining()>>2);let spent=0;
    const probe=n=>{if((spent+=n)>allowance)fail("probe-limit");tick(n);};
    let orig;try{orig=routeGraph(ns,edges,positions,obs,probe,new Map());}
    catch(e){if(["probe-limit","no-clear-route"].includes(e.organizeReason))return null;throw e;}
    const r=orig.stats,b=drawn.stats;
    if(r.bends>Math.floor(edges.length/45)||r.overlapLength>.1||r.crossings>Math.floor(edges.length/30)||
      (r.bends>b.bends&&r.crossings>=b.crossings)||
      r.crossings>b.crossings||
      r.crossings===b.crossings&&!b.bends&&(r.lineLength>1.12*b.lineLength||r.emphasisLength>1.14*b.emphasisLength+EPS)||
      r.lineLength>1.9*b.lineLength||r.emphasisLength>2.1*b.emphasisLength+EPS)return null;
    const relative=edges.map((e,i)=>{
      const a=ns[e.u],b=ns[e.v],pts=orig.routed[i].points;
      return dist(pts[0],pts[1])/Math.sqrt(Math.max(a.width,a.height)*Math.max(b.width,b.height));
    }).sort((a,b)=>a-b);
    if(relative[Math.floor(relative.length*.9)]>1.55||relative.at(-1)>5)return null;
    return {positions,orig};
  }
  function layoutMindmap(input){
    let work=0;const tick=n=>{if(n>LIMITS.work-work){work=LIMITS.work;fail("work-limit");}work+=n;};tick.remaining=()=>LIMITS.work-work;
    try{
      const {ns,edges,obstacles}=parse(input),cs=analyze(ns,edges);let {p,stats,skipped,channelMap}=placeGraph(ns,cs,obstacles,tick,input.packSelected===true);
      for(const b of p)if(!validRect(b))fail("outside-scene");
      let result=routeGraph(ns,edges,p,obstacles,tick,channelMap,false,null,true);
      if(edges.length<=155&&result.stats.crossings>=4&&work<LIMITS.work*.72){
        const quality=r=>r.lineLength+r.emphasisLength+230*r.crossings+2*r.overlapLength+86*r.bends+35*r.bentRoutes;
        try{const alt=routeGraph(ns,edges,p,obstacles,tick,channelMap,true);if(quality(alt.stats)<quality(result.stats)-EPS)result=alt;}
        catch(e){if(!["no-clear-route","work-limit"].includes(e.organizeReason))throw e;}
      }
      if(!input.packSelected){
        const preserved=readableOriginal(ns,edges,obstacles,p,result,tick);
        if(preserved){
          p=preserved.positions;result=preserved.orig;
          stats=stats.map((c,i)=>{const k=cs[i].hub;
            return {...c,solver:"retain-clear-map",hubMoved:Math.hypot(ns[k].x-p[k].x,ns[k].y-p[k].y)>EPS};});
        }
      }
      const {routed,stats:lines}=result;
      const warnings=[];if(lines.crossings)warnings.push("some-connectors-cross");if(lines.overlapLength>1)warnings.push("some-connectors-share-a-track");
      return {ok:true,positions:p.map(asOutput),routes:routed,metrics:{...lines,components:stats,isolated:skipped,work},warnings};
    }catch(e){
      if(!e.organizeReason)throw e;
      return {ok:false,reason:e.organizeReason,positions:[],routes:[],metrics:{work},warnings:[]};
    }
  }
  return Object.freeze({layoutMindmap,routeFixedMindmap,limits:LIMITS});
});
