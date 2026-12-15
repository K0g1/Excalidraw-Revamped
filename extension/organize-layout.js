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
  const LIMITS = Object.freeze({nodes:1536,edges:4608,obstacles:6000,work:48000000});
  // Keep the original per-click ceiling on ordinary boards. Very large
  // connected maps get a larger, still finite, allowance in the worker.
  const workLimit=input=>input?.nodes?.length>512||input?.edges?.length>1024?LIMITS.work:8000000;
  const EPS=1e-7, CLEAR=9+extraClear, NODE_GAP=38+2*extraClear, Q=1000;
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const clip=(v,a,b)=>Math.max(a,Math.min(b,v));
  const snap=v=>Math.round(v*Q)/Q || 0;
  const center=n=>[n.x+n.width/2,n.y+n.height/2];
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const finite=Number.isFinite;
  const coord=v=>finite(v)&&Math.abs(v)<=1e7;
  const validRect=(n,max=1e5)=>n&&coord(n.x)&&coord(n.y)&&finite(n.width)&&finite(n.height)&&n.width>0&&n.height>0&&n.width<=max&&n.height<=max;
  const validId=id=>typeof id==="string"&&id.length>0&&id.length<=512;
  const fail=(reason,edge)=>{const e=new Error(reason);e.organizeReason=reason;if(edge)e.organizeEdge=edge;throw e;};
  const same=(p,q)=>Math.abs(p[0]-q[0])<EPS&&Math.abs(p[1]-q[1])<EPS;
  const shape=n=>["ellipse","diamond"].includes(n.type)?n.type:"rectangle";
  const at=(n,x,y)=>({id:n.id,x,y,width:n.width,height:n.height,type:n.type,strokeWidth:n.strokeWidth,roughness:n.roughness});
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
  const validStroke=v=>v==null||finite(v)&&v>=0&&v<=1024;
  const validRoughness=v=>v==null||finite(v)&&v>=0&&v<=10;
  function parse(input) {
    if(!input||!Array.isArray(input.nodes)||!Array.isArray(input.edges)||!Array.isArray(input.obstacles??[]))fail("invalid-input");
    const obs=input.obstacles??[];
    if(input.nodes.length>LIMITS.nodes||input.edges.length>LIMITS.edges||obs.length>LIMITS.obstacles)fail("too-large");
    const ns=input.nodes.slice().sort((a,b)=>cmp(a?.id,b?.id)), byId=new Map();
    for(let i=0;i<ns.length;i++){
      const n=ns[i];
      if(!validRect(n)||!validId(n.id)||byId.has(n.id)||!validStroke(n.strokeWidth)||!validRoughness(n.roughness)||
        (n.externalDegree!=null&&(!Number.isSafeInteger(n.externalDegree)||n.externalDegree<0||n.externalDegree>1e6))||
        (n.fontSize!=null&&(!finite(n.fontSize)||n.fontSize<=0||n.fontSize>4096)))fail("invalid-node");
      ns[i]={...asOutput(n),i,externalDegree:n.externalDegree??0,type:shape(n),fontSize:n.fontSize??20,strokeWidth:n.strokeWidth??1,roughness:n.roughness??0,
        locked:n.locked===true,adj:new Map(),incoming:0,outgoing:0,degree:0,weight:0};byId.set(n.id,i);
    }
    const ids=new Set(), edges=input.edges.map(e=>{
      if(!e||!validId(e.id)||ids.has(e.id)||!byId.has(e.source)||!byId.has(e.target)||!validStroke(e.strokeWidth)||!validRoughness(e.roughness))fail("invalid-edge");
      for(const p of [e.startPort,e.endPort])if(p!=null&&(!Array.isArray(p)||p.length!==2||!p.every(a=>finite(a)&&a>=0&&a<=1)))fail("invalid-port");
      for(const g of [e.startGap,e.endGap])if(g!=null&&(!finite(g)||g<0||g>32))fail("invalid-gap");
      const l=e.label;
      if(l!=null&&(![l.width,l.height].every(x=>finite(x)&&x>0&&x<=1e5)||
        l.position!=null&&(!finite(l.position)||l.position<0||l.position>1)))fail("invalid-label");
      ids.add(e.id);
      return {id:e.id,u:byId.get(e.source),v:byId.get(e.target),startPort:e.startPort||null,endPort:e.endPort||null,
        strokeWidth:e.strokeWidth??1,roughness:e.roughness??0,startGap:e.startPort?0:e.startGap??4,endGap:e.endPort?0:e.endGap??4,
        startHead:e.startHead===true,endHead:e.endHead!==false,
        label:l==null?null:{width:l.width,height:l.height,...(l.position==null?{}:{position:l.position})},rounded:e.rounded===true};
    }).sort((a,b)=>cmp(a.id,b.id));
    for(const e of edges){
      const u=ns[e.u],v=ns[e.v];u.outgoing++;v.incoming++;u.degree++;if(u!==v)v.degree++;
      if(u===v)continue;
      for(const [a,b,forward] of [[u,v,1],[v,u,0]]){
        let link=a.adj.get(b.i);if(!link)a.adj.set(b.i,link={n:0,forward:0});link.n++;link.forward+=forward;
      }
    }
    const obstacles=obs.map(o=>{if(!validRect(o,2e7))fail("invalid-obstacle");return {x:o.x,y:o.y,width:o.width,height:o.height};})
      .sort((a,b)=>a.x-b.x||a.y-b.y||a.width-b.width||a.height-b.height);
    return {ns,edges,obstacles};
  }
  // Relative visual evidence, measured separately for each connected drawing.
  // Cap the top decile so one oversized title does not erase all the subtler
  // distinctions below it. An octave floor keeps rounding noise insignificant.
  function signal(values){
    const log=v=>Math.log2(Math.max(.25,v)),a=values.map(log).sort((a,b)=>a-b);
    const lo=a[Math.floor(.15*(a.length-1))],hi=a[Math.ceil(.9*(a.length-1))];
    const span=Math.max(1,hi-lo);
    return v=>clip((log(v)-lo)/span,0,1);
  }
  const median=a=>a.sort((a,b)=>a-b)[a.length>>1];
  // The projected label sits at a fraction of the visible shaft. Reserve
  // space on BOTH sides, including binding gaps and the painted arrowhead.
  function labelSpan(e,extent){
    const t=clip(e.label.position??.5,.04,.96),padding=22+extraClear+e.strokeWidth/2;
    return e.startGap+e.endGap+Math.max((extent/2+padding+(e.startHead?18:0))/t,
      (extent/2+padding+(e.endHead?18:0))/(1-t));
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
      // landmark approximation above that size.
      let pivot=queue[0];const samples=queue.length<=180?queue.length:12;
      for(let s=0;s<samples;s++){
        const d=walk(samples===queue.length?queue[s]:pivot);let far=-1;
        for(const k of queue){crowd[k]+=d[k];minDist[k]=Math.min(minDist[k],d[k]);if(minDist[k]>far){far=minDist[k];pivot=k;}}
      }
      let max=0,min=Infinity;for(const k of queue){max=Math.max(max,crowd[k]);min=Math.min(min,crowd[k]);}
      const font=signal(queue.map(k=>ns[k].fontSize)),ink=signal(queue.map(k=>ns[k].strokeWidth)),
        size=signal(queue.map(k=>Math.sqrt(ns[k].width*ns[k].height))),
        degree=signal(queue.map(k=>ns[k].adj.size));
      for(const k of queue){
        const v=ns[k],closeness=max===min?.5:(max-crowd[k])/(max-min);
        v.font=font(v.fontSize);v.ink=ink(v.strokeWidth);v.body=size(Math.sqrt(v.width*v.height));
        v.central=degree(v.adj.size)*(.52+.48*closeness);
        // Large type and a real junction outrank an accidentally long line of
        // text. Size is a bounded vote, not an unbounded mass proportional to area.
        v.weight=2.14*Math.log2(1+v.adj.size)+1.2*clip(Math.log2(Math.max(1,v.fontSize)/16),-2,2.5)
          +.12*Math.log2(1+v.degree)+.2*Math.log2(1+v.outgoing)+1.08*closeness
          +((v.incoming===0||v.outgoing===0)&&v.adj.size>=2?.62:0)+1.12*v.ink+.45*v.body;
      }
      for(const k of queue)owner[k]=comps.length;
      comps.push({members:queue,edges:[]});
    }
    for(const e of edges)comps[owner[e.u]].edges.push(e);
    for(const c of comps){
      const stroke=signal(c.edges.map(e=>e.strokeWidth));
      c.scale=median(c.members.map(k=>Math.sqrt(ns[k].width*ns[k].height)));
      c.typeSize=median(c.members.map(k=>ns[k].fontSize));
      c.gap=clip(20+0.2*c.scale+0.58*c.typeSize,40,110)+2*extraClear;
      const labelShare=c.edges.filter(e=>e.label).length/c.edges.length;
      c.hasLabels=labelShare>0;
      // Extra shoulder room is essential for dense captioned boards, where
      // both a text box and a bypass lane may occupy a single gap.
      c.pad=c.members.length>190||labelShare>=.12?
        Math.max(c.gap,72+2*extraClear)+Math.min(44,125*labelShare):.78*c.gap;
      let peak=0;
      for(const e of c.edges){
        const a=ns[e.u],b=ns[e.v],bold=stroke(e.strokeWidth);
        // A large title linked to a footnote is not a headline pair. Use
        // shared evidence, discount unlike outline weights, and allow a bold
        // connector to explicitly promote an otherwise quiet relationship.
        const face=Math.min(a.font,b.font)**2,
          ink=(.65*Math.min(a.ink,b.ink)+.35*Math.max(a.ink,b.ink))*(1-.8*Math.abs(a.ink-b.ink)),
          body=Math.min(a.body,b.body)**2,central=Math.min(a.central,b.central)**2;
        const evidence=3.2*face+1.8*ink+.68*body+.68*central+2.8*bold;
        e.strength=1+4.5*(1-Math.exp(-evidence/4.5));
        // Stroke salience shortens the target *visible gap*, not the distance
        // between centers. A minimum breathing space remains even at maximum
        // emphasis. Labels can independently require more room on either axis.
        e.ideal=c.gap+clip(6+0.24*c.scale+.7*c.typeSize,26,112)/e.strength**1.24;
        e.gx=e.label?Math.max(e.ideal,labelSpan(e,e.label.width)):e.ideal;
        e.gy=e.label?Math.max(e.ideal,labelSpan(e,e.label.height)):e.ideal;
        if(a===b)continue;
        peak=Math.max(peak,e.strength-1);
        for(const [u,v] of [[a,b],[b,a]]){
          const link=u.adj.get(v.i);
          link.strength=Math.max(link.strength||1,e.strength);
          link.gx=Math.max(link.gx||0,e.gx);link.gy=Math.max(link.gy||0,e.gy);
          if(e.label)link.labelled=true;
          u.weight+=.47*bold/Math.max(1,u.degree);
        }
      }
      c.hasSpine=peak>=.58;
      c.rank=(a,b)=>ns[b].weight-ns[a].weight||ns[b].outgoing-ns[a].outgoing||a-b;
      // With a local selection, protect the seam connecting it to the rest
      // of the map. This is an anchor preference, not a lock: the editor can
      // still fit its contents and resolve conflicts with stationary objects.
      c.hub=c.members.slice().sort((a,b)=>ns[b].externalDegree-ns[a].externalDegree||c.rank(a,b))[0];
      c.depths=walk(c.hub);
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
    const rung=c.gap+clip(1.7*c.typeSize,28,69),gap=c.gap;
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
    const links=c.edges.filter(e=>e.u!==e.v).map(e=>[local.get(e.u),local.get(e.v),e]),
      gap=c.gap+clip(1.12*c.typeSize,20,47),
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
        for(const [i,j,e] of links){
          let dx=p[j][0]-p[i][0],dy=p[j][1]-p[i][1],r=Math.hypot(dx,dy);
          if(r<.001){dx=(j>i?1:-1);dy=(i+j)%2?.3:-.3;r=Math.hypot(dx,dy);}
          const ux=dx/r,uy=dy/r,a=ns[V[i]],b=ns[V[j]],
            force=clip((r-rest(a,b,e,ux,uy))*.24*Math.sqrt(e.strength),-pitch*.7,pitch);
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

  // The first point on a center ray that separates the two complete boxes
  // on either axis. Unlike center-to-center springs, this also works for an
  // unusually wide heading above a narrow stack of multiline notes.
  function rest(a,b,e,ux,uy){
    return Math.min(((a.width+b.width)/2+e.gx)/Math.max(EPS,Math.abs(ux)),
      ((a.height+b.height)/2+e.gy)/Math.max(EPS,Math.abs(uy)));
  }
  function ray(a,b){
    const u=center(a),v=center(b),x=v[0]-u[0],y=v[1]-u[1];
    return [outline(a,x,y),outline(b,-x,-y)];
  }
  function labelRect(e,u,v){
    if(!e.label)return null;
    const {width,height}=e.label,d=dist(u,v)||1,t=e.label.position??.5,
      f=clip(t+((1-t)*e.startGap-t*e.endGap)/d,0,1);
    return {x:u[0]+f*(v[0]-u[0])-width/2,y:u[1]+f*(v[1]-u[1])-height/2,width,height,label:true};
  }
  // Shorten priority wires first. Penalize long outliers superlinearly, but
  // also penalize a shaft too short to distinguish the tips from the boxes.
  function wireCost(e,d){
    const goal=e.label?Math.min(e.gx,e.gy):e.ideal;
    const short=Math.max(0,0.78*goal-d),long=Math.max(0,d-1.75*goal);
    return (.72+0.76*(e.strength-1))*d+0.45*(e.strength-1)**2*Math.max(0,d-goal*.95)+3.5*short+0.095*long*Math.min(9,long/goal);
  }
  function candidateCost(c,ns,p,walls,idx,tick,full=false) {
    // Compare real visible rays, not center distances. Every edge of a modest
    // map is measured. Stratify the comparison on large boards and leave the
    // authoritative all-edge route check to the final pass.
    let cost=0;const lines=new Index(),N=c.edges.length;
    const count=N<=185||full?N:Math.min(N,112),unit=clip(c.scale,76,240);
    for(let i=0;i<count;i++){
      const e=c.edges[Math.floor(i*N/count)];if(e.u===e.v)continue;
      const u=p[e.u],v=p[e.v],[a,b]=ray(u,v),bb=pointBounds(a,b,CLEAR);
      cost+=wireCost(e,dist(a,b));
      const found=idx.query(bb).concat(walls.query(bb)),near=lines.query(bb);
      tick(found.length+near.length+1);
      for(const r of found)if(r!==u&&r!==v&&r.id!==u.id&&r.id!==v.id&&crossesBox(a,b,r,CLEAR))cost+=3.4*unit;
      for(const s of near)if(e.u!==s.u&&e.u!==s.v&&e.v!==s.u&&e.v!==s.v){
        const hit=intersection(a,b,s.a,s.b);
        cost+=hit<0?6.5*unit:2*hit;
      }
      if(e.label){
        const label=labelRect(e,a,b),sides=bounds(label,CLEAR),blocks=idx.query(sides).concat(walls.query(sides));
        tick(blocks.length+1);
        for(const r of blocks)if(intBox(label,r,CLEAR))cost+=8*unit;
      }
      lines.insert({a,b,u:e.u,v:e.v},bb);
    }
    return {base:cost/Math.max(1,count),movement:motion(c,ns,p)};
  }
  function motion(c,ns,p){
    let movement=0,mass=0;for(const k of c.members){const w=(1+Math.max(0,ns[k].weight))**2;mass+=w;
      movement+=Math.min(3000,Math.hypot(ns[k].x-p[k].x,ns[k].y-p[k].y))*w;}
    // This bounded distance is a metric. Fixed candidates + the triangle
    // inequality mean the preferred orientation remains preferred on replay.
    return .025*movement/Math.max(1,mass);
  }
  // Follow the simple graph, so reverse arrows and self-loops do not tear
  // a path apart. Turn on an exposed end card, never through its neighbors.
  function foldedPath(c,ns,order,wideFrame=false){
    const V=c.members,n=V.length,bodies=V.map(k=>ns[k]),
      aw=bodies.reduce((s,n)=>s+n.width,0)/n,ah=bodies.reduce((s,n)=>s+n.height,0)/n,
      rowGap=Math.max(71+2*extraClear,c.gap),loops=new Set(c.edges.filter(e=>e.u===e.v).map(e=>e.u)),
      wide=aw+rowGap,tall=Math.max(ah,median(bodies.map(n=>n.height))*1.18)+rowGap,
      target=Math.sqrt(n*wide*tall*1.25),result=[];
    // A single tall card sets an entire reading row's height. The high
    // quantile predicts that cost better than the mean on mixed note sizes.
    const spans=wideFrame?[Math.sqrt(1.32*(rowGap+bodies.map(n=>n.height).sort((a,b)=>a-b)[Math.floor(n*.91)])/tall)]:[.85,1,1.22];
    for(const f of spans){
      const centers=new Map(),channels=[],span=Math.max(wide*2.35,target*f);
      let i=0,sx=1,x=0,y=0,prevHeight=0;
      while(i<n){
        const start=i,stop=sx>0?span:0,run=[];
        let height=0;
        do{
          const k=order[i],a=ns[k];
          if(i!==start){
            const prev=ns[order[i-1]],link=prev.adj.get(k);
            const dx=(a.width+prev.width)/2+Math.max(rowGap,link.gx);
            if(i>start+1&&(x-stop)*sx+dx*.55>0)break;
            x+=sx*dx;
          }
          run.push([k,x]);height=Math.max(height,a.height);i++;
        }while(i<n);
        if(start){
          const u=order[start-1],v=order[start],link=ns[u].adj.get(v);
          const gap=Math.max(rowGap,link.gy,loops.has(u)||loops.has(v)?105:0);
          y+=(height+prevHeight)/2+gap;channels.push({u,v,side:1,lane:0});
        }
        run.forEach(([k,cx],j)=>{
          centers.set(k,[cx,y]);
          if(j)channels.push({u:run[j-1][0],v:k,side:sx>0?0:2,lane:0});
        });
        sx=-sx;prevHeight=height;
      }
      const home=centers.get(c.hub);
      for(const [k,v] of centers)centers.set(k,[v[0]-home[0],v[1]-home[1]]);
      result.push({centers,channels});
    }
    return result;
  }
  // An arm may be a path rather than a single leaf. Give each one an
  // open cone, measured in the typical aspect ratio of these cards. The
  // support of an axis-aligned box against each sloped boundary determines
  // exactly how far along the ray the first note can start. A heavier link
  // receives more angle and can therefore begin closer to the hub.
  function spokeFields(c,ns,kids){
    const h=c.hub,paths=kids.get(h).map(i=>{
      const path=[i];while(kids.get(path.at(-1)).length)path.push(kids.get(path.at(-1))[0]);
      return path;
    }).sort((a,b)=>b.length-a.length||c.rank(a[0],b[0]));
    const count=paths.length,gap=Math.max(NODE_GAP+4,c.gap*.8),
      W=median(c.members.map(k=>ns[k].width))+gap,H=median(c.members.map(k=>ns[k].height))+gap,
      incoming=new Map(),result=[];
    for(const e of c.edges)incoming.set(e.u===h||kids.get(e.u).includes(e.v)?e.v:e.u,e);
    const star=count===c.members.length-1;
    for(const tilt of (count>80?[0,.37]:[0,.29,-.85])){
      const stagger=star&&!c.hasLabels&&tilt>0, radiusRatio=tilt<0?.9:1,rx=radiusRatio*W,ry=H;
      const support=(a,t,pad)=>((a.width+pad)*Math.abs(Math.sin(t))/rx+(a.height+pad)*Math.abs(Math.cos(t))/ry)*.5;
      let weights=paths.map(()=>1),slots=[];
      for(let r=0;r<=4;r++){
        let cursor=tilt;const sum=weights.reduce((s,v)=>s+v,0);
        slots=weights.map(w=>{const half=Math.PI*w/sum,theta=cursor+half;cursor+=2*half;return {theta,half};});
        weights=paths.map(([i],j)=>{
          const n=ns[i],e=incoming.get(i),a=slots[j].theta;
          const load=Math.max(support(n,a,gap),e.label?1.4*support(e.label,a,CLEAR*3):0);
          return clip(load*Math.sqrt(e.strength),.29,1.95);
        });
      }
      const centers=new Map([[h,[0,0]]]);
      for(let j=0;j<count;j++){
        const {theta,half}=slots[j],ux=rx*Math.cos(theta),uy=ry*Math.sin(theta),den=Math.sin(half);
        const room=(a,pad)=>Math.max(support(a,theta-half,pad),support(a,theta+half,pad))/den;
        // In a one-ring fan, try staggered distances as well: an inner
        // leaf only has to miss the next spoke, not its distant end box.
        // Only keep this candidate if ordinary routing prefers it.
        let parent=h,r=0;
        for(const k of paths[j]){
          const a=ns[parent],b=ns[k],e=incoming.get(k);
          const radial=rest(a,b,e,ux,uy);
          let next=Math.max(r+radial,room(b,gap)*(stagger?(j%2?.72:.56):1));
          if(e.label){
            const t=e.u===parent?e.label.position??.5:1-(e.label.position??.5);
            next=Math.max(next,r+(room(e.label,2*CLEAR+12)-r)/Math.max(.05,t));
          }
          centers.set(k,[ux*next,uy*next]);parent=k;r=next;
        }
      }
      const channels=c.edges.map(e=>({u:e.u,v:e.v,radial:true,side:0,lane:0}));
      result.push({centers,channels});
    }
    return result;
  }
  /* Tree-specialized floorplanner. A subtree's root sits at its near corner,
   * exposed on both incoming faces. Its children either occupy a vertical stack
   * on the right or a horizontal strip below. Choosing that split independently
   * per subtree lets deep trees turn without putting a connector through a label.
   * Child envelopes are disjoint, connectors use their parent's private gutter,
   * and all ports on a fan follow the physical ordering of their targets.
   * Mirroring complete root branches puts the main hub in the middle. */
  function treeFloorplans(c,ns,T,transposed=false,wideFrame=false){
    const tree=c.members.length>1&&c.edges.length===c.members.length-1&&c.edges.every(e=>e.u!==e.v);
    const {hub,members}=c;
    if(members.length>=10&&members.every(k=>ns[k].adj.size<=2)&&members.some(k=>ns[k].adj.size===1)){
      // Fold a long unbranched concept chain into reading rows instead of a
      // 50-screen-long strip. Directional arrowheads still follow each original
      // edge. The row turns join the same outside column with zero crossings.
      const ends=members.filter(k=>ns[k].adj.size===1).sort((a,b)=>ns[b].outgoing-ns[a].outgoing||c.rank(a,b)),order=[ends[0]];
      while(order.length<members.length){const k=order.at(-1),prev=order.at(-2);order.push([...ns[k].adj.keys()].find(i=>i!==prev));}
      return foldedPath(c,ns,order,wideFrame);
    }
    if(!tree)return null;
    const kids=new Map(members.map(k=>[k,[]]));
    for(const k of members)if(k!==hub)kids.get(T.parent[k]).push(k);
    if(kids.get(hub).length>=7&&members.every(k=>k===hub||kids.get(k).length<=1))return spokeFields(c,ns,kids);
    const gutter=c.gap+clip(1.7*c.typeSize,24,62),gap=c.gap,choices=new Map();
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
  // Strip pendant subtrees before spending any area on their labels. The
  // remaining cyclic skeleton (plus paths to pinned nodes and the hub) stays
  // intact. Each removed vertex has exactly one already placed neighbor when
  // reinserted. This is true even for a tree hung from a cross-linked map.
  function peel(c,ns){
    const live=new Set(c.members),count=new Map(),queue=[],parent=new Map(),mass=new Map(),children=new Map();
    for(const k of c.members){
      const n=ns[k];count.set(k,n.adj.size);children.set(k,[]);
      mass.set(k,clip(Math.sqrt(n.width*n.height)/Math.max(1,c.scale),.6,4));
      if(n.adj.size===1&&k!==c.hub&&!n.locked)queue.push(k);
    }
    for(let i=0;i<queue.length;i++){
      const k=queue[i],p=[...ns[k].adj.keys()].find(j=>live.has(j));
      live.delete(k);parent.set(k,p);children.get(p).push(k);
      mass.set(p,mass.get(p)+mass.get(k));count.set(p,count.get(p)-1);
      if(count.get(p)===1&&p!==c.hub&&!ns[p].locked)queue.push(p);
    }
    const links=new Map(),core=[];
    for(const e of c.edges)if(parent.get(e.u)===e.v||parent.get(e.v)===e.u){
      const k=parent.get(e.u)===e.v?e.u:e.v;
      if(!links.has(k)||e.strength>links.get(k).strength)links.set(k,e);
    }else if(e.u!==e.v)core.push(e);
    return {live,children,mass,links,core};
  }
  // Solve the much smaller, cycle-bearing skeleton before inserting leaves.
  // Double-center the squared graph distances and recover two principal axes
  // by power iteration. Working in median-box units keeps wide text upright
  // without forcing an axis-aligned grid. This is a seed, not a final layout:
  // adjacent distances depend on the actual shapes, strokes and label budgets.
  function skeletonFields(c,ns,sk,tick){
    const V=[...sk.live],n=V.length,m=sk.core.length;
    if(n<3||n>106||m>2.2*n)return [];
    const budget=Math.min(2450000,tick.remaining()*.49),perPass=n*n*1.5+n*m,
      trials=Math.min(2,Math.floor((budget-n*(30*n+2*m))/(perPass*33)));
    if(trials<1)return [];
    const gap=c.gap,W=median(V.map(k=>ns[k].width))+gap,H=median(V.map(k=>ns[k].height))+gap,
      index=new Map(V.map((k,i)=>[k,i])),hub=index.get(c.hub),
      adj=V.map(k=>[...ns[k].adj.keys()].filter(j=>index.has(j)).map(j=>index.get(j))),
      links=sk.core.map(e=>[index.get(e.u),index.get(e.v),e]),
      D=[],G=new Float64Array(n*n),avg=new Float64Array(n),weight=new Float64Array(n*n),
      rw=V.map(k=>ns[k].width/(2*W)),rh=V.map(k=>ns[k].height/(2*H)),
      mass=V.map(k=>clip(1+.16*ns[k].weight,1,4)),load=V.map(k=>Math.sqrt(sk.children.get(k).length));
    let total=0;
    for(let i=0;i<n;i++){
      const d=new Int16Array(n);d.fill(-1);d[i]=0;
      const q=[i];for(let j=0;j<q.length;j++){
        const k=q[j];for(const l of adj[k])if(d[l]===-1){d[l]=d[k]+1;q.push(l);}
      }
      for(let j=0;j<n;j++)if(i!==j){
        avg[i]+=d[j]*d[j]/n;
        weight[i*n+j]=d[j]===1?3.4*Math.sqrt(ns[V[i]].adj.get(V[j]).strength):1/(d[j]*d[j]);
      }
      D.push(d);total+=avg[i]/n;
    }
    for(let i=0;i<n;i++)for(let j=0;j<n;j++)G[i*n+j]=-.5*(D[i][j]**2-avg[i]-avg[j]+total);
    function axis(prev){
      let a=Float64Array.from(V,(_,i)=>Math.cos((i+1)*(prev?3.75:2.33)));
      for(let round=0;round<13;round++){
        const v=new Float64Array(n);let projection=0,mag=0;
        for(let i=0;i<n;i++){
          for(let j=0;j<n;j++)v[i]+=G[i*n+j]*a[j];
          if(prev)projection+=prev[i]*v[i];
        }
        for(let i=0;i<n;i++){
          if(prev)v[i]-=projection*prev[i];
          mag+=v[i]**2;
        }
        mag=Math.sqrt(mag)||1;
        for(let i=0;i<n;i++)a[i]=v[i]/mag;
      }
      return a;
    }
    const A=axis(null),B=axis(A),scale=Math.sqrt(n*total/4),output=[];
    tick(n*(30*n+2*m));
    for(let trial=0;trial<trials;trial++){
      const x=new Float64Array(n),y=new Float64Array(n),angle=trial*.68,co=Math.cos(angle),si=Math.sin(angle);
      for(let i=0;i<n;i++){
        const t=i*(trial%2?2.4:3.88),r=trial<2?.08:Math.sqrt(i+1)*.6;
        x[i]=(trial<3?(A[i]*co-B[i]*si)*scale:0)+r*Math.cos(t);
        y[i]=(trial<3?(A[i]*si+B[i]*co)*scale:0)+r*Math.sin(t);
      }
      const room=trial%2?.18:.08;
      for(let it=0;it<33;it++){
        const progress=it/32;
        for(let step=0;step<n;step++){
          const i=it%2?n-step-1:step;
          let fx=0,fy=0,massSum=0;
          for(let j=0;j<n;j++)if(j!==i){
            const dx=x[i]-x[j],dy=y[i]-y[j],r=Math.sqrt(dx*dx+dy*dy)||1e-6,
              d=D[i][j],w=weight[i*n+j];
            let want=d*(1.15+room);
            if(d===1){
              const link=ns[V[i]].adj.get(V[j]);
              const rx=rw[i]+rw[j]+link.gx/W,ry=rh[i]+rh[j]+link.gy/H;
              const clear=Math.min(rx/Math.max(1e-6,Math.abs(dx)),ry/Math.max(1e-6,Math.abs(dy)))*r;
              want=(.83+.17*progress)*clear+room*(load[i]+load[j]);
            }
            fx+=w*(x[j]+dx*want/r);fy+=w*(y[j]+dy*want/r);massSum+=w;
          }
          const a=.83-.56*progress*progress;
          x[i]+=(fx/massSum-x[i])*a;y[i]+=(fy/massSum-y[i])*a;
        }
        // Project third-party boxes out of the short straight paths. Give a
        // blocked note and BOTH endpoints a share of the correction. A hub
        // moves less, so small supporting notes normally yield their space.
        if(it>5)for(const [i,j] of links){
          const dx=x[j]-x[i],dy=y[j]-y[i],mag=dx*dx+dy*dy;if(mag<1e-5)continue;
          const norm=Math.sqrt(mag),u=-dy/norm,v=dx/norm;
          for(let k=0;k<n;k++)if(k!==i&&k!==j){
            const a=x[k]-x[i],b=y[k]-y[i],t=(a*dx+b*dy)/mag;
            if(t<.02||t>.98)continue;
            const s=a*u+b*v,delta=(rw[k]+(CLEAR+8)/W)*Math.abs(u)+(rh[k]+(CLEAR+8)/H)*Math.abs(v)-Math.abs(s);
            if(delta<=0)continue;
            const pull=delta*(s<0?-1:1)*(.25+.61*progress),f=mass[k]/(mass[k]+mass[i]+mass[j]);
            x[k]+=u*pull*(1-f);y[k]+=v*pull*(1-f);
            x[i]-=u*pull*f*(1-t);y[i]-=v*pull*f*(1-t);x[j]-=u*pull*f*t;y[j]-=v*pull*f*t;
          }
        }
        for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
          const dx=x[j]-x[i],dy=y[j]-y[i],
            bx=rw[i]+rw[j]+gap/W-Math.abs(dx),by=rh[i]+rh[j]+gap/H-Math.abs(dy);
          if(bx<=0||by<=0)continue;
          const q=mass[j]/(mass[i]+mass[j]),f=.37+.68*progress;
          if(bx<by){const d=bx*(dx<0?-f:f);x[i]-=q*d;x[j]+=(1-q)*d;}
          else{const d=by*(dy<0?-f:f);y[i]-=q*d;y[j]+=(1-q)*d;}
        }
        tick(perPass);
      }
      output.push(new Map(V.map((k,i)=>[k,[(x[i]-x[hub])*W,(y[i]-y[hub])*H]])));
    }
    return output;
  }
  // Project short springs and clearance constraints together. Reopening a
  // blocked spoke by moving its endpoints and the obstructing box is usually
  // cheaper (and easier to read) than wrapping a ribbon around the obstruction.
  function settle(c,ns,q,walls,order,tick,guard=false){
    const V=c.members,n=ns.length,unit=clip(c.scale,60,260),p=q.slice(),
      x=new Float64Array(n),y=new Float64Array(n),inv=new Float64Array(n),
      gap=Math.max(NODE_GAP+2,c.pad),pad=CLEAR+Math.min(15,unit*.06),start=tick.remaining();
    for(const i of V){
      [x[i],y[i]]=center(p[i]);
      if(!ns[i].locked&&i!==c.hub)inv[i]=1/(.92+Math.sqrt(ns[i].adj.size)*.62+.2*ns[i].weight);
      if(inv[i])p[i]={...p[i]};
    }
    // A local uncrossing would be undone if the first spring step could
    // simply flip the same note back through its neighbor's wire. Remember
    // which side of nearby segments to reopen as the rectangles separate.
    const sides=guard?new Map():null;
    if(guard)for(const e of c.edges){
      const i=e.u,j=e.v,side=new Int8Array(n),dx=x[j]-x[i],dy=y[j]-y[i],norm=dx*dx+dy*dy||1;
      for(const k of V)if(k!==i&&k!==j){
        const u=x[k]-x[i],v=y[k]-y[i],t=(u*dx+v*dy)/norm;
        if(t>-.16&&t<1.16)side[k]=Math.sign(dx*v-dy*u);
      }
      sides.set(e,side);
    }
    if(guard)tick(c.edges.length*V.length);
    const seenWalls=walls.all.length;
    const move=(i,a,b)=>{x[i]+=a;y[i]+=b;p[i].x+=a;p[i].y+=b;};
    for(let iter=0;iter<31;iter++){
      if(tick.remaining()<150000||start-tick.remaining()>Math.max(240000,c.members.length*720)+(guard?V.length*c.edges.length:0))return null;
      const phase=iter/30,idx=new Index();
      // Ease off the springs so clearance constraints dominate at rest.
      const pull=guard?.146*(1-phase)+.014:.31*(1-phase)+.016;
      for(const e of c.edges){
        const i=e.u,j=e.v;if(i===j||inv[i]+inv[j]===0)continue;
        const dx=x[j]-x[i],dy=y[j]-y[i],r=Math.hypot(dx,dy)||1,ux=dx/r,uy=dy/r,
          delta=r-rest(p[i],p[j],e,ux,uy),
          weight=e.label&&delta<0?.72:Math.min(.54,pull*Math.sqrt(e.strength)),
          f=clip(delta*weight,-unit*.5,unit*(guard?.19:.5))/(inv[i]+inv[j]);
        if(inv[i])move(i,ux*f*inv[i],uy*f*inv[i]);
        if(inv[j])move(j,-ux*f*inv[j],-uy*f*inv[j]);
      }
      for(const i of V)idx.insert(i,bounds(p[i],unit*.12));
      let effort=V.length+c.edges.length;
      for(const e of c.edges){
        const i=e.u,j=e.v,dx=x[j]-x[i],dy=y[j]-y[i],r=Math.hypot(dx,dy);if(r<EPS)continue;
        const u=-dy/r,v=dx/r,bb=pointBounds([x[i],y[i]],[x[j],y[j]],pad),found=idx.query(bb);effort+=found.length;
        for(const k of found){
          if(k===i||k===j)continue;
          const ax=x[k]-x[i],ay=y[k]-y[i],t=(ax*dx+ay*dy)/(r*r);
          if(t<0||t>1)continue;
          const s=ax*u+ay*v,sign=(guard&&sides.get(e)[k])||Math.sign(s)||1,d=(p[k].width/2+pad)*Math.abs(u)+(p[k].height/2+pad)*Math.abs(v)-sign*s;
          if(d<=0)continue;
          const denom=inv[k]+inv[i]*(1-t)**2+inv[j]*t*t;if(!denom)continue;
          const f=sign*Math.min(d,unit*.68)*(.51+.46*phase)/denom;
          if(inv[k])move(k,u*f*inv[k],v*f*inv[k]);
          if(inv[i])move(i,-u*f*inv[i]*(1-t),-v*f*inv[i]*(1-t));
          if(inv[j])move(j,-u*f*inv[j]*t,-v*f*inv[j]*t);
        }
      }
      // Move on the cheaper separating axis. Avoid hard quantization until
      // the end; otherwise small corrections cannot propagate through a fan.
      for(const i of V){
        const a=p[i],hits=idx.query(bounds(a,gap));
        effort+=hits.length;
        for(const j of hits){
          if(j<=i||!inv[i]&&!inv[j])continue;
          const dx=x[j]-x[i],dy=y[j]-y[i],b=p[j],
            bx=(a.width+b.width)/2+gap-Math.abs(dx),by=(a.height+b.height)/2+gap-Math.abs(dy);
          if(bx<=0||by<=0)continue;
          const scale=(.66+.38*phase)/(inv[i]+inv[j]);
          const fx=bx<by?(dx<0?-bx:bx)*scale:0,fy=bx>=by?(dy<0?-by:by)*scale:0;
          if(inv[i])move(i,-fx*inv[i],-fy*inv[i]);
          if(inv[j])move(j,fx*inv[j],fy*inv[j]);
        }
        if(seenWalls&&inv[i]){
          const near=walls.query(bounds(a,gap));effort+=near.length;
          for(const b of near)if(intBox(a,b,gap)){
            const dx=x[i]-b.x-b.width/2,dy=y[i]-b.y-b.height/2,
              bx=(a.width+b.width)/2+gap-Math.abs(dx),by=(a.height+b.height)/2+gap-Math.abs(dy);
            if(bx<by)move(i,dx>0?bx:-bx,0);else move(i,0,dy>0?by:-by);
          }
        }
      }
      tick(effort);
    }
    const idx=new Index();if(!ns[c.hub].locked)idx.insert(p[c.hub],bounds(p[c.hub]));
    for(const i of order){
      const a=p[i],xy=freeLocation(ns[i],[snap(a.x),snap(a.y)],walls,idx,tick);
      p[i]=at(ns[i],...xy);idx.insert(p[i],bounds(p[i]));
    }
    return p;
  }
  // Crossing repair uses the affected terms only. Moving one note changes
  // its incident rays and nothing else, except other rays it may now obstruct.
  // Re-index replacements lazily; an outdated ray never contributes a cost.
  function untangle(c,ns,seed,walls,tick,budget=230000,loose=false){
    // In the provisional pass, score center lines: a crossing hidden by a
    // temporary overlap is still a crossing after the boxes are separated.
    const trace=(a,b)=>loose?[center(a),center(b)]:ray(a,b),hitCost=loose?3.5:c.members.length>190?45:21;
    const p=seed.slice(),unit=clip(c.scale,70,235),start=tick.remaining(),pad=CLEAR+3,
      span=Math.max(NODE_GAP+1,c.pad>.8*c.gap?c.pad:.73*c.gap),adj=new Map(),boxes=new Index(),lines=new Index(),rays=new Map();
    const stopped=()=>start-tick.remaining()>=budget||tick.remaining()<170000;
    const movable=i=>i!==c.hub&&!ns[i].locked;
    for(const i of c.members){
      boxes.insert({i,b:p[i]},bounds(p[i]));adj.set(i,[]);
    }
    const index=e=>{
      const [a,b]=trace(p[e.u],p[e.v]),s={e,a,b,label:labelRect(e,a,b)};
      lines.insert(s,pointBounds(a,b));rays.set(e,s);
      if(s.label)boxes.insert({s,b:s.label},bounds(s.label));
    };
    for(const e of c.edges)if(e.u!==e.v){adj.get(e.u).push(e);adj.get(e.v).push(e);index(e);}
    function nearby(bb,i,j){
      const rows=boxes.query(bb),found=[];tick(1+rows.length);
      for(const a of rows){
        if(a.s){const s=a.s;if(rays.get(s.e)!==s||s.e.u===i||s.e.v===i)continue;}
        else if(a.i===i||a.i===j||p[a.i]!==a.b)continue;
        found.push(a);
      }
      if(walls.all.length)for(const w of walls.query(bb))if(w.id!==ns[i].id&&w.id!==ns[j]?.id)found.push({b:w});
      return found;
    }
    const overlaps=(bb,i)=>{
      const found=lines.query(bb);tick(found.length+1);
      return found.filter(s=>s.e.u!==i&&s.e.v!==i&&rays.get(s.e)===s);
    };
    // Crossings at the central junction obscure more branches than an
    // isolated crossing near a leaf. Taper the penalty over three hops.
    const depth=e=>Math.min(c.depths[e.u],c.depths[e.v]);
    const bias=(a,b)=>loose&&c.refineCore?1+4*Math.max(0,1-.34*Math.min(depth(a),depth(b))):1;
    function cost(i,b,limit=Infinity){
      let cost=0;
      for(const r of nearby(bounds(b,span),i)){
        if(r.s){if(intBox(b,r.b,pad))cost+=20*unit;continue;}
        if(intBox(b,r.b,NODE_GAP)){
          if(!loose)return Infinity;
          const rx=Math.min(b.x+b.width-r.b.x,r.b.x+r.b.width-b.x),ry=Math.min(b.y+b.height-r.b.y,r.b.y+r.b.height-b.y);
          cost+=.9*unit+Math.min(rx+NODE_GAP,ry+NODE_GAP)*2;
        }
        if(intBox(b,r.b,span))cost+=.42*unit;
      }
      for(const s of overlaps(bounds(b,pad),i))if(crossesBox(s.a,s.b,b,pad))cost+=hitCost*unit;
      for(const e of adj.get(i)){
        const j=e.u===i?e.v:e.u,[a,z]=trace(b,p[j]),d=loose?dist(...ray(b,p[j])):dist(a,z);
        cost+=wireCost(e,d);
        if(cost>=limit)return Infinity;
        for(const r of nearby(pointBounds(a,z,pad),i,j))if(crossesBox(a,z,r.b,pad))cost+=hitCost*unit;
        for(const s of overlaps(pointBounds(a,z),i))if(s.e.u!==j&&s.e.v!==j){
          const v=intersection(a,z,s.a,s.b);if(v<0||v>.5)cost+=(loose?31:c.members.length>190?23:19)*unit*bias(e,s.e);
        }
        if(e.label){
          const label=e.u===i?labelRect(e,a,z):labelRect(e,z,a),bb=bounds(label,pad);
          if(intBox(b,label,pad)||intBox(p[j],label,pad))cost+=20*unit;
          for(const r of nearby(bb,i,j))if(intBox(label,r.b,pad))cost+=20*unit;
          for(const s of overlaps(bb,i))if(crossesBox(s.a,s.b,label,pad))cost+=20*unit;
        }
      }
      return cost;
    }
    // Two neighboring spokes may have no vacant site on the correct
    // side of one another. Try an atomic exchange in the provisional pass
    // and restore the previous index entries whenever it loses.
    function swap(i,j){
      if(!movable(i)||!movable(j)||ns[i].adj.has(j)||stopped())return false;
      const a=p[i],b=p[j],u=center(a),v=center(b);
      const before=cost(i,a)+cost(j,b),prev=new Map();
      for(const k of [i,j])for(const e of adj.get(k))prev.set(e,rays.get(e));
      p[i]=at(a,v[0]-a.width/2,v[1]-a.height/2);
      p[j]=at(b,u[0]-b.width/2,u[1]-b.height/2);
      for(const k of [i,j])boxes.insert({i:k,b:p[k]},bounds(p[k]));
      for(const e of prev.keys())index(e);
      if(cost(i,p[i])+cost(j,p[j])<before-1e-4)return true;
      p[i]=a;p[j]=b;for(const [e,s] of prev)rays.set(e,s);
      return false;
    }
    let changed=false;
    for(let pass=0;pass<(loose?4:3)&&!stopped();pass++){
      const priority=new Map(),pairs=[];
      const flag=(i,weight)=>{if(i!=null&&movable(i))priority.set(i,(priority.get(i)||0)+weight);};
      for(const {e,a,b} of rays.values()){
        for(const r of nearby(pointBounds(a,b,pad),e.u,e.v))if(crossesBox(a,b,r.b,pad)){
          flag(e.u,1);flag(e.v,1);flag(r.i,1.5);
        }
        for(const s of overlaps(pointBounds(a,b),e.u))if(s.e.u!==e.v&&s.e.v!==e.v&&intersection(a,b,s.a,s.b)<0){
          const pressure=2*bias(e,s.e);
          flag(e.u,pressure);flag(e.v,pressure);
          if(loose&&c.refineCore&&pass===0&&e.id<s.e.id)pairs.push([e,s.e,pressure]);
        }
        if(pass===0&&!loose&&dist(a,b)>e.ideal*1.75){flag(e.u,.25);flag(e.v,.25);}
      }
      const order=[...priority.keys()].sort((a,b)=>priority.get(b)/adj.get(b).length-priority.get(a)/adj.get(a).length||a-b);
      let edits=0;
      if(loose&&c.refineCore&&pass===0){
        pairs.sort((a,b)=>b[2]-a[2]);
        for(const [e,f] of pairs.slice(0,80)){
          let swapped=false;
          for(const i of [e.u,e.v])for(const j of [f.u,f.v])if(!swapped&&swap(i,j)){swapped=true;edits++;}
        }
      }
      for(const i of order){
        const n=ns[i],old=p[i],[x,y]=center(old);
        let best=old,score=cost(i,old);
        const test=(cx,cy)=>{
          const b=at(n,snap(cx-old.width/2),snap(cy-old.height/2)),s=cost(i,b,score);
          if(s<score-1e-4){best=b;score=s;}
        };
        let ax=0,ay=0,weight=0;
        const links=adj.get(i).slice().sort((a,b)=>b.strength-a.strength);
        for(const e of links){
          const j=e.u===i?e.v:e.u,[u,v]=center(p[j]);ax+=u*e.strength;ay+=v*e.strength;weight+=e.strength;
          if(links.length>4&&links.indexOf(e)>=4)continue;
          for(let z=0;z<12;z++){
            const a=Math.PI*(z/6+pass/19),dx=Math.cos(a),dy=Math.sin(a),
              d=rest(n,p[j],e,dx,dy)*(pass===1?1.22:1);
            test(u+d*dx,v+d*dy);
          }
        }
        test(ax/weight,ay/weight);
        for(const size of [.44,1.04,2.1])for(let t=0;t<8;t++){
          const angle=t*Math.PI/4;
          test(x+unit*size*Math.cos(angle),y+unit*size*Math.sin(angle));
        }
        if(best!==old){p[i]=best;boxes.insert({i,b:best},bounds(best));for(const e of links)index(e);edits++;}
        if(stopped())break;
      }
      if(!edits)break;changed=true;
    }
    return changed?p:null;
  }
  // Build a hierarchy of graph-distance nets, not a hierarchy of drawing
  // coordinates. Every coarse landmark is an actual note, and every level
  // inherits the last one's orientation before placing smaller neighborhoods.
  function atlasField(c,ns,tick,cache=null){
    const V=c.members,n=V.length,N=ns.length,m=c.edges.length,hub=c.hub;
    const work=n*(n+2*m);
    const project=!!cache?.D;
    if(n<3||!project&&work>tick.remaining()*.45)return null;
    const near=new Int16Array(N).fill(32000),chosen=cache?.chosen||[],level=cache?.level||[],adj=ns.map(a=>[...a.adj.keys()]),
      D=cache?.D||[],bfs=cache?.bfs||[],x=new Float64Array(N),y=new Float64Array(N);
    let root=hub;if(!project)tick(work);
    for(let l=project?n:0;l<n;l++){
      const depth=new Int16Array(N).fill(-1),q=new Uint16Array(n);
      q[0]=root;depth[root]=0;let end=1;
      for(let head=0;head<end;head++){
        const v=q[head],d=depth[v]+1;
        for(const k of adj[v])if(depth[k]<0){depth[k]=d;q[end++]=k;}
      }
      const old=root;let max=0;
      level[old]=near[old];chosen.push(old);D[old]=depth;bfs[old]=q;
      for(const k of V){
        near[k]=Math.min(near[k],depth[k]);
        if(near[k]>max){max=near[k];root=k;}
      }
    }
    if(cache&&!project)Object.assign(cache,{D,bfs,chosen,level});
    const mesh=project||m>1.48*n,pad=c.pad,W=median(V.map(i=>ns[i].width))+pad,H=median(V.map(i=>ns[i].height))+pad,
      want=Float64Array.from({length:n+1},(_,k)=>1.35*k**.92);
    if(mesh){
      // A planar cyclic region benefits from a map-wide frame of reference
      // before local spans are introduced. Only landmarks need an eigenproblem.
      const landmarks=chosen.slice(0,Math.min(40,n)),size=landmarks.length,
        avg=landmarks.map(i=>landmarks.reduce((s,j)=>s+D[i][j]*D[i][j],0)/size),
        total=avg.reduce((a,b)=>a+b)/size,
        gram=landmarks.map((i,v)=>landmarks.map((j,u)=>-.5*(D[i][j]*D[i][j]-avg[v]-avg[u]+total)));
      function basis(dst,other){
        const axis=Float64Array.from(landmarks,(_,i)=>Math.cos((i+1)*(other?3.75:2.33)));
        let norm=1;
        for(let step=0;step<21;step++){
          const next=new Float64Array(size);let dot=0;
          for(let i=0;i<size;i++){
            for(let j=0;j<size;j++)next[i]+=gram[i][j]*axis[j];
            if(other)dot+=next[i]*other[i];
          }
          if(other)for(let i=0;i<size;i++)next[i]-=dot*other[i];
          norm=Math.hypot(...next)||1;
          for(let i=0;i<size;i++)axis[i]=next[i]/norm;
        }
        for(const k of V){
          let sum=0;
          for(let j=0;j<size;j++){const d=D[k][landmarks[j]];sum+=axis[j]*(d*d-avg[j]);}
          // Beyond a long sequence of collinear landmarks the second
          // projection can be singular. Use just the deterministic nudge
          // on that axis and let the local springs open it up.
          dst[k]=(norm>EPS?-.5*sum/Math.sqrt(norm)*1.36:0)+.04*Math.sin((k+1)*(other?1.73:4.37));
        }
        return axis;
      }
      basis(y,basis(x));
      tick(42*size*size+2*n*size);
    }
    let prev=0,effort=0,spent=0;const reserve=tick.remaining()*.49;
    // Largest geodesic net first. Refine the inherited geometry through
    // coarse landmarks, then local springs using the real painted extents.
    for(let span=mesh?1:2**Math.floor(Math.log2(level[chosen[1]]));span>=1;span/=2){
      let count=prev;
      while(count<n&&level[chosen[count]]>=span)count++;
      if(count<=prev)continue;
      const active=chosen.slice(0,count),nb=[];
      for(let a=0;a<count;a++){
        const i=active[a],list=nb[i]=[];
        let sx=0,sy=0,sum=0,first=-1,steps=0;
        for(const j of bfs[i]){
          steps++;
          if(j===i||level[j]<span)continue;
          const d=D[i][j];
          if(d>span*2&&list.length>=17)break;
          if(first===-1)first=j;
          const link=span===1&&d===1?ns[i].adj.get(j):null;
          list.push({j,d,w:link?2.8*Math.sqrt(link.strength):(span/d)**2,link});
          if(!mesh&&a>=prev&&level[j]>span&&d<=span*3){
            const w=1/(d*d);sx+=x[j]*w;sy+=y[j]*w;sum+=w;
          }
          if(list.length>=48)break;
        }
        effort+=steps;
        if(!mesh&&a>=prev&&i!==hub){
          const t=(a+1)*3.88322,r=want[span]*(sum?.49:.84);
          x[i]=(sum?sx/sum:x[first])+Math.cos(t)*r;
          y[i]=(sum?sy/sum:y[first])+Math.sin(t)*r;
        }
      }
      const pitch=want[span],next=new Int32Array(N),rounds=span===1?23:32;
      for(let it=0;it<rounds;it++){
        const phase=it/(rounds-1),step=.91-.56*phase;
        const grid=new Map(),rad=pitch*1.72;
        for(let p=0;p<count;p++){
          const i=active[it%2?p:count-1-p],a=ns[i];
          let ax=0,ay=0,sum=0;
          for(const {j,d,w,link} of nb[i]){
            const dx=x[i]-x[j],dy=y[i]-y[j],r=Math.sqrt(dx*dx+dy*dy)||1e-5;
            let target=want[d];
            if(link){
              const sx=(a.width+ns[j].width)/2+Math.max(link.gx,pad),sy=(a.height+ns[j].height)/2+Math.max(link.gy,pad);
              target=Math.min(sx/(W*Math.max(1e-5,Math.abs(dx))),sy/(H*Math.max(1e-5,Math.abs(dy))))*r;
            }
            const f=w*(target-r)/r;
            ax+=dx*f;ay+=dy*f;sum+=w;
          }
          effort+=nb[i].length;
          if(sum){x[i]+=step*ax/sum;y[i]+=step*ay/sum;}
          // A folded arm may be graph-distant but physically nearby.
          const bx=Math.floor(x[i]/rad),by=Math.floor(y[i]/rad);
          for(let u=bx-1;u<=bx+1;u++)for(let v=by-1;v<=by+1;v++){
            let j=grid.get(gridKey(u,v));
            while(j!=null&&j!==-1){
              const dx=x[i]-x[j],dy=y[i]-y[j],r2=dx*dx+dy*dy;effort++;
              if(r2<rad*rad&&!ns[i].adj.has(j)){
                const r=Math.sqrt(r2)||1e-5,limit=Math.min(rad,want[D[i][j]]*.85);
                if(r<limit){
                  const q=(limit/r-1)*(.13+.15*phase);
                  x[i]+=dx*q;y[i]+=dy*q;x[j]-=dx*q;y[j]-=dy*q;
                }
              }
              j=next[j];
            }
          }
          const key=gridKey(bx,by);next[i]=grid.get(key)??-1;grid.set(key,i);
        }
        spent+=effort;tick(effort);effort=0;if(spent>reserve)return null;
      }
      prev=count;
    }
    return new Map(V.map(i=>[i,[(x[i]-x[hub])*W,(y[i]-y[hub])*H]]));
  }
  // Grow branches into unused space instead of snapping an entire level to
  // a shared column. Each ray pays for obstructions and crossings before the
  // box claims its space. Ample sectors favor large, high-priority branches.
  function growBranches(c,ns,skeleton,source,walls,tick,trial){
    const {live,children,mass,links,core}=skeleton,p=source.slice(),local=new Index(),traces=new Index(),
      unit=clip(c.scale,65,280),gap=Math.max(NODE_GAP+.1,.91*c.gap),origin=center(p[c.hub]),
      incoming=new Map(),roots=[...live].sort(c.rank),start=tick.remaining();
    const boxes=bb=>{const found=local.query(bb);if(walls.all.length)found.push(...walls.query(bb));tick(1+found.length);return found;};
    const strokes=bb=>{const found=traces.query(bb);tick(1+found.length);return found;};
    const reserve=(a,b,label)=>{
      traces.insert({a,b},pointBounds(a,b));
      if(label)local.insert(label,bounds(label));
    };
    for(const k of roots)if(!ns[k].locked)local.insert(p[k],bounds(p[k]));
    for(const e of core){
      const [a,b]=ray(p[e.u],p[e.v]);reserve(a,b,labelRect(e,a,b));
    }
    const tau=Math.PI*2,turn=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
    const heading=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
    for(let i=0;i<roots.length;i++){
      const k=roots[i],parent=p[k],base=center(parent),kids=children.get(k).slice();
      if(!kids.length)continue;
      if(tick.remaining()<130000||start-tick.remaining()>280000)return null;
      const used=incoming.has(k)?[incoming.get(k)+Math.PI]:
        [...ns[k].adj.keys()].filter(j=>live.has(j)).map(j=>heading(base,center(p[j]))).sort((a,b)=>a-b);
      // Open the fan into the largest existing gap. Bias a long unary branch
      // slightly toward the remaining space instead of forming a rigid ray.
      let opening=0,direction=[.19,-.61,1.13][trial%3];
      for(let j=0;j<used.length;j++){
        const gap=(j+1<used.length?used[j+1]:used[0]+tau)-used[j];
        if(gap>opening){opening=gap;direction=used[j]+gap/2;}
      }
      if(used.length===1&&kids.length===1)direction+=(trial===1?-.24:.18)*(i%3===1?-1:1);
      const span=used.length?Math.min(opening*.84,Math.PI*(.75+.13*Math.min(5,kids.length))):tau;
      const demand=j=>mass.get(j)**.43*(.85+.15*links.get(j).strength);
      kids.sort((a,b)=>demand(b)-demand(a)||c.rank(a,b));
      const slots=[],total=kids.reduce((s,j)=>s+demand(j),0);
      for(let j=0;j<kids.length;j++)if(j%2)slots.unshift(kids[j]);else slots.push(kids[j]);
      const aim=new Map();let theta=direction-span/2;
      for(const j of slots){const width=span*demand(j)/total;aim.set(j,theta+width/2);theta+=width;}
      for(const j of kids){
        const e=links.get(j),n=ns[j],target=aim.get(j),step=Math.PI/9,
          omega=Math.min(1.04,4.9/ns[k].adj.size),follow=children.get(j).length;
        let best=null,score=Infinity;
        // Direct separation first; a ray may slide past the nearest obstacle
        // as long as the entire resulting shaft is still visible.
        for(let d=0;d<19;d++){
          const angle=d===0?target:d===1?Math.round(target/(Math.PI/2))*Math.PI/2:
            target+(d%2?-1:1)*Math.floor(d/2)*step;
          const ux=Math.cos(angle),uy=Math.sin(angle),ideal=rest(parent,n,e,ux,uy);
          let cost=unit*(.36+.08*follow)*turn(angle,target)**2;
          for(const other of used)cost+=2*unit*Math.max(0,omega-turn(other,angle))**2;
          if(cost>=score)continue;
          let radius=ideal,r=null;
          for(let attempt=0;attempt<7;attempt++){
            r=at(n,snap(base[0]+radius*ux-n.width/2),snap(base[1]+radius*uy-n.height/2));
            const hits=boxes(bounds(r,gap)).filter(b=>b!==parent&&intBox(r,b,b.label?CLEAR:gap));
            if(!hits.length)break;
            for(const b of hits){
              const exit=(u,x,w,bx,bw)=>Math.abs(u)<EPS?Infinity:
                (bx+(u>0?bw+w/2+gap+.01:-w/2-gap-.01)-x)/u;
              radius=Math.max(radius,Math.min(exit(ux,base[0],r.width,b.x,b.width),
                exit(uy,base[1],r.height,b.y,b.height)));
            }
            r=null;if(radius>ideal+9*unit)break;
          }
          if(!r)continue;
          const [a,b]=ray(parent,r),label=e.u===k?labelRect(e,a,b):labelRect(e,b,a);
          cost+=.57*wireCost(e,dist(a,b))+.16*(radius-ideal)+.035*dist(center(r),origin);
          if(cost>=score)continue;
          for(const s of strokes(bounds(r,CLEAR)))if(crossesBox(s.a,s.b,r,CLEAR))cost+=18*unit;
          for(const w of boxes(pointBounds(a,b,CLEAR)))if(w!==parent&&crossesBox(a,b,w,CLEAR))cost+=16*unit;
          for(const s of strokes(pointBounds(a,b))){
            const hit=intersection(a,b,s.a,s.b);if(hit<0||hit>.05)cost+=24*unit;
          }
          if(label){
            for(const w of boxes(bounds(label,CLEAR)))if(intBox(label,w,CLEAR))cost+=20*unit;
            for(const s of strokes(bounds(label,CLEAR)))if(crossesBox(s.a,s.b,label,CLEAR))cost+=20*unit;
          }
          if(follow){
            const next=at(n,r.x+ux*(n.width+unit*.5),r.y+uy*(n.height+unit*.5));
            for(const q of boxes(bounds(next,gap*.5)))if(q!==parent&&intBox(q,next,gap*.5))cost+=2.6*unit;
          }
          if(cost<score){best={angle,r,a,b,label};score=cost;}
        }
        if(!best)return null;
        p[j]=best.r;used.push(best.angle);incoming.set(j,best.angle);roots.push(j);
        local.insert(best.r,bounds(best.r));reserve(best.a,best.b,best.label);
      }
    }
    return p;
  }
  // Score whole polylines. A one-corner detour is preferable to a crossing,
  // but it is not free; nor is a long wire with a short first segment.
  function routedCost(c,drawn){
    const r=drawn.stats,unit=clip(c.scale,78,240);
    let cost=unit*((c.members.length>=45?18:15)*r.crossings+3.6*r.bends+4.2*r.bentRoutes)+6*r.overlapLength+.27*(r.routePressure||0);
    for(let i=0;i<c.edges.length;i++){
      const q=drawn.routed[i].points;
      let length=0;for(let j=1;j<q.length;j++)length+=dist(q[j-1],q[j]);
      cost+=wireCost(c.edges[i],length);
    }
    return cost;
  }
  // Keep disconnected sections independent. In a crowded board, treating
  // previous boxes as individual obstacles lets the next section thread
  // straight through its neighbors. Translate a completed section as one
  // piece instead. Pinned and boundary-anchored sections never translate.
  function assemble(c,ns,q,rooms,canMove,tick){
    const blank=Math.max(80,Math.min(180,c.scale*.66))+extraClear;
    let x=Infinity,y=Infinity,endX=-Infinity,endY=-Infinity;
    for(const k of c.members){
      const r=q[k];x=Math.min(x,r.x);y=Math.min(y,r.y);endX=Math.max(endX,r.x+r.width);endY=Math.max(endY,r.y+r.height);
    }
    const r={x:x-blank,y:y-blank,width:endX-x+blank*2,height:endY-y+blank*2};
    if(canMove){
      const anchor=ns[c.hub],tx=anchor.x+r.x,ty=anchor.y+r.y;
      let [u,v]=freeLocation(r,[tx,ty],rooms,null,tick);
      // Fit whole sections against the exposed sides of earlier sections.
      // Include staying put. A bounded movement penalty breaks ties without
      // preserving the huge voids produced by scattered input coordinates.
      if(rooms.all.length<=48){
        const placed=rooms.all.map(o=>o.item).filter(o=>o.section);
        if(placed.length){
          const x0=Math.min(...placed.map(b=>b.x)),y0=Math.min(...placed.map(b=>b.y)),
            x1=Math.max(...placed.map(b=>b.x+b.width)),y1=Math.max(...placed.map(b=>b.y+b.height));
          const score=(a,b)=>{
            const w=Math.max(x1,a+r.width)-Math.min(x0,a),h=Math.max(y1,b+r.height)-Math.min(y0,b);
            return Math.sqrt(w*h)+.33*Math.abs(w-1.28*h)+.09*Math.min(6000,Math.hypot(a-tx,b-ty));
          };
          let best=score(u,v);
          const test=(a,b)=>{
            const s=score(a,b);if(s>=best-.01)return;
            const box={...r,x:a,y:b},hits=rooms.query(bounds(box,NODE_GAP));tick(hits.length+1);
            if(hits.some(o=>intBox(o,box,NODE_GAP)))return;
            best=s;u=a;v=b;
          };
          const gap=NODE_GAP+1;
          for(const b of placed)for(const f of [0,.5,1]){
            const a=b.x+f*(b.width-r.width),z=b.y+f*(b.height-r.height);
            test(b.x-r.width-gap,z);test(b.x+b.width+gap,z);
            test(a,b.y-r.height-gap);test(a,b.y+b.height+gap);
          }
        }
      }
      const dx=u===tx?anchor.x:snap(u-r.x),dy=v===ty?anchor.y:snap(v-r.y);
      for(const k of c.members){
        q[k]=k===c.hub?at(ns[k],dx,dy):at(ns[k],snap(q[k].x+dx),snap(q[k].y+dy));
      }
      r.x+=dx;r.y+=dy;
    }
    r.section=true;rooms.insert(r,bounds(r));
  }
  // Callers reject branching rungs. Traverse each remaining path from
  // an exposed end; any rows left unseen form a cycle.
  function comparisonPaths(list,near,rank){
    const unseen=new Set(list),result=[];
    for(const i of list.slice().sort(rank)){
      if(!unseen.has(i)||near.get(i)?.size===2)continue;
      const chain=[];let p=i;
      while(p!=null){chain.push(p);unseen.delete(p);p=[...(near.get(p)?.keys()||[])].find(j=>unseen.has(j));}
      result.push(chain);
    }
    return unseen.size?null:result;
  }
  // Spread the same comparison chains around the entire hub. Opposite
  // banks otherwise compete for just two faces when there are many spokes.
  // A long note needs more arc above the hub than to its left. Reproject its
  // tangential extent as the sectors move, keeping related rows consecutive.
  function comparisonOrbit(c,ns,chains,rows,lane,gap,tilt,aspect){
    const {hub,depths}=c,heads=chains.flat(),slots=[],weights=[],lines=[];
    const span=(n,t)=>Math.abs(Math.sin(t))*(n.width+gap)/aspect+Math.abs(Math.cos(t))*(n.height+gap);
    for(const k of heads)weights[k]=Math.max(Math.sqrt(ns[k].width*ns[k].height)+gap,rows.get(k).length*c.scale*.67);
    for(let pass=0;pass<5;pass++){
      let start=tilt;
      const total=heads.reduce((sum,k)=>sum+weights[k],0);
      for(const k of heads){
        const a=weights[k]*Math.PI/total,t=start+a;start+=2*a;
        const extent=rows.get(k).reduce((sum,i)=>sum+span(ns[i],t),0);
        slots[k]={t,a,extent};
        weights[k]=Math.max(span(ns[k],t),extent*.46);
      }
    }
    const radius=heads.reduce((sum,k)=>sum+span(ns[k],slots[k].t),0)/(2*Math.PI);
    for(const i of c.members)if(depths[i]>2)(lines[lane[i]]??=[]).push(i);
    const centers=new Map([[hub,[0,0]]]),channels=[];
    for(const k of heads){
      const {t,a,extent}=slots[k],dx=Math.cos(t)*aspect,dy=Math.sin(t);
      const r=Math.max(rest(ns[hub],ns[k],ns[hub].adj.get(k),dx,dy),
        .98*radius,span(ns[k],t)/Math.max(.25,2*Math.sin(a)));
      centers.set(k,[dx*r,dy*r]);channels.push({u:hub,v:k,radial:true});
      const start=Math.max(r+gap,extent/(2*a)*.91);
      let phase=t-a;
      for(const i of rows.get(k)){
        const half=span(ns[i],t)*a/extent,theta=phase+half;phase+=2*half;
        const ux=Math.cos(theta)*aspect,uy=Math.sin(theta);
        let d=Math.max(start,r+rest(ns[k],ns[i],ns[k].adj.get(i),ux,uy)),previous=i;
        centers.set(i,[ux*d,uy*d]);
        if(!lines[i])continue;
        for(const j of lines[i].sort((a,b)=>depths[a]-depths[b])){
          d+=rest(ns[previous],ns[j],ns[previous].adj.get(j),ux,uy);
          centers.set(j,[ux*d,uy*d]);previous=j;
        }
      }
    }
    return {centers,channels};
  }
  // A broad concept fan can have local cross-links between parallel
  // reasoning chains. Preserve those comparison rungs when the heading and
  // row graphs are paths. A real mesh, a join or a cycle uses other solvers.
  function comparisonBanks(c,ns,T,pitch,orbit=null){
    const {hub,members,depths,rank,edges}=c;
    if(T.branches.length<5||T.branches.length>72||members.length<14||
      members.some(k=>ns[k].locked||ns[k].externalDegree))return null;
    const bank=[],lane=[],lanes=new Map(T.branches.map(k=>[k,[]])),
      near=new Map(),rowGap=new Map(),gap=Math.max(c.gap+14,58+extraClear*2);
    for(const i of members.slice().sort((a,b)=>depths[a]-depths[b])){
      if(i===hub)continue;
      if(depths[i]===1){bank[i]=lane[i]=i;continue;}
      const k=T.parent[i];bank[i]=bank[k];
      if(depths[i]===2)lanes.get(k).push(lane[i]=i);
      else{
        lane[i]=lane[k];
        if([...ns[k].adj.keys()].filter(j=>depths[j]>depths[k]).length>1)return null;
      }
    }
    for(const e of edges){
      const i=e.u,j=e.v;
      if(i!==hub&&T.parent[i]===j||j!==hub&&T.parent[j]===i)continue;
      if(i===j||depths[i]!==depths[j]||depths[i]>1&&bank[i]!==bank[j])return null;
      for(const [a,b] of [[lane[i],lane[j]],[lane[j],lane[i]]]){
        if(!near.has(a))near.set(a,new Set());
        near.get(a).add(b);
        if(near.get(a).size>2)return null;
        rowGap.set(a,Math.max(rowGap.get(a)||gap,e.gy));
      }
    }
    if(!near.size)return null;
    const paths=list=>comparisonPaths(list,near,rank);
    const chains=paths(T.branches);
    if(!chains)return null;
    if(orbit){
      for(const [k,rows] of lanes){
        const lines=paths(rows);if(!lines)return null;
        lanes.set(k,lines.flat());
      }
      return comparisonOrbit(c,ns,chains,lanes,lane,gap,...orbit);
    }
    const bands=new Map(),heights=[],widths=new Map(),all=new Map(),rootWidth=Math.max(...T.branches.map(i=>ns[i].width));
    for(const k of T.branches){widths.set(k,[]);all.set(k,[]);}
    for(const i of members)if(depths[i]>1){
      const k=bank[i],d=depths[i],w=widths.get(k);
      all.get(k).push(i);
      heights[lane[i]]=Math.max(heights[lane[i]]||0,ns[i].height);
      const edge=ns[i].adj.get(T.parent[i]);
      if(!w[d])w[d]={width:0,gap};
      w[d].width=Math.max(w[d].width,ns[i].width);w[d].gap=Math.max(w[d].gap,edge.gx);
    }
    const locations=[],sides=[[],[]],total=[0,0];
    for(const [k,rows] of lanes){
      const lines=paths(rows);if(!lines)return null;
      let y=0,last;
      for(const i of lines.flat()){
        if(last!=null)y+=Math.max(rowGap.get(last)||gap,rowGap.get(i)||gap);
        locations[i]=y+heights[i]/2;y+=heights[i];last=i;
      }
      for(const i of rows)locations[i]-=y/2;
      const size=Math.max(y,ns[k].height)+Math.max(gap,rowGap.get(k)||gap);
      bands.set(k,{k,size});
    }
    const sizeOf=a=>a.reduce((s,k)=>s+bands.get(k).size,0);
    for(const a of chains.sort((a,b)=>sizeOf(b)-sizeOf(a)||rank(a[0],b[0]))){
      const s=Number(total[0]>=total[1]);total[s]+=sizeOf(a);
      if(sides[s].length%2)sides[s].unshift(...a);else sides[s].push(...a);
    }
    const centers=new Map([[hub,[0,0]]]),channels=[];
    for(let s=0;s<2;s++){
      const side=s?1:-1,heads=sides[s];
      // Headings contract towards the hub; full rows fan out beyond them.
      // A second, wider pitch can reserve more room for dense captions.
      const dims=heads.map(i=>Math.max(bands.get(i).size*pitch,ns[i].height+Math.max(gap,rowGap.get(i)||gap))),
        inner=dims.reduce((a,b)=>a+b,0);
      let top=-inner/2;
      const aisle=Math.max(gap,...heads.map(i=>ns[hub].adj.get(i).gx),inner*.12);
      const hx=ns[hub].width/2+aisle+rootWidth/2;
      let y=-total[s]/2;
      for(const [index,k] of heads.entries()){
        const h=bands.get(k).size,mid=y+h/2;
        const v=top+dims[index]/2;top+=dims[index];centers.set(k,[side*hx,v]);
        channels.push({u:hub,v:k,radial:true});
        y+=h;
        const w=widths.get(k);let x=hx+rootWidth/2;
        for(let d=2;d<w.length;d++){
          const col=w[d];x+=Math.max(col.gap,d===2?.23*h+.2*Math.abs(mid-v):0);
          col.x=x+col.width/2;x+=col.width;
        }
        for(const i of all.get(k))centers.set(i,[side*w[depths[i]].x,mid+locations[lane[i]]]);
      }
    }
    return {centers,channels};
  }
  // A chain of splits and joins may also have comparisons between
  // parallel strands. A breadth-first sweep from a distant endpoint
  // exposes the narrow necks without looking at card positions or text.
  // Only fold where a single wire joins two exposed anchor cards.
  function hingedBands(c,ns,tick,localSearch){
    if(c.members.length<6||c.edges.length<=c.members.length||
      c.members.some(i=>ns[i].locked||ns[i].externalDegree)||
      c.edges.some(e=>e.startPort||e.endPort||e.u===e.v||ns[e.u].adj.get(e.v).n!==1))return null;
    const depth=new Int32Array(ns.length);
    function layers(root){
      depth.fill(-1);depth[root]=0;
      const levels=[[root]];
      for(const row of levels)for(const i of row)for(const j of ns[i].adj.keys())if(depth[j]<0){
        depth[j]=depth[i]+1;(levels[depth[j]]??=[]).push(j);
      }
      return levels;
    }
    const start=layers(c.hub).at(-1).sort(c.rank)[0],levels=layers(start);
    if(levels.at(-1).length!==1)return null;
    // On smaller maps the local search can reopen cramped rungs. Start
    // these linked tracks closer, keeping both faces of each fold exposed.
    const relax=localSearch&&c.edges.some(e=>depth[e.u]===depth[e.v]);
    const gap=relax?Math.max(.82*c.gap,NODE_GAP+2):Math.max(c.gap,50+2*extraClear),cols=[],lane=[],near=new Map();
    let head,band;
    for(const [d,L] of levels.entries()){
      const col={L,w:Math.max(...L.map(i=>ns[i].width)),gap,label:false};
      cols.push(col);
      if(L.length===1){
        band=null;head=d;
        continue;
      }
      // A broad fan without usable face slots belongs to the general solver.
      if(L.length>32)return null;
      if(!band)band={head,h:0};
      col.band=band;
      // Every interior strand has exactly one predecessor and successor.
      // Reject unequal paths, internal joins and diagonals, never a partial band.
      for(const i of L){
        let prev,next;
        for(const j of ns[i].adj.keys()){
          if(depth[j]===d-1){if(prev!=null)return null;prev=j;}
          if(depth[j]===d+1){if(next!=null)return null;next=j;}
        }
        if(prev==null||next==null)return null;
        const r=lane[i]=d===head+1?{id:i,h:0,weight:0}:lane[prev];
        r.h=Math.max(r.h,ns[i].height);
        // Put short, salient links and narrow cards toward the middle. A
        // narrow card hidden behind a much wider one forces a detour.
        for(const j of [prev,next])if(levels[depth[j]].length===1)
          r.weight+=ns[i].adj.get(j).strength-5*ns[i].width/Math.max(40,c.scale);
      }
      for(const i of L)for(const [j,e] of ns[i].adj)if(depth[j]===d){
        const a=lane[i],b=lane[j];
        if(!near.has(a.id))near.set(a.id,new Map());
        const links=near.get(a.id);
        links.set(b.id,Math.max(links.get(b.id)||gap,e.labelled?e.gy:.8*e.gy));
        if(links.size>2)return null;
      }
    }
    for(const [d,col] of cols.entries()){
      if(!d)continue;
      for(const i of col.L)for(const [j,e] of ns[i].adj)if(depth[j]===d-1){
        if(e.labelled)col.label=true;
        col.gap=Math.max(col.gap,e.labelled?e.gx:.8*e.gx);
      }
      const B=col.band;
      if(!B||B.head!==d-1)continue;
      const chains=comparisonPaths(col.L,near,c.rank);
      if(!chains)return null;
      // The same order applies at every stage; preserve entire rung paths.
      const order=[],weight=a=>a.reduce((s,i)=>s+lane[i].weight,0)/a.length;
      for(const [j,a] of chains.sort((a,b)=>weight(b)-weight(a)).entries()){
        if((lane[a[0]].weight>lane[a.at(-1)].weight)===(j%2===1))a.reverse();
        if(j%2)order.unshift(...a);else order.push(...a);
      }
      let prev;
      for(const i of order){
        const r=lane[i];
        if(prev)B.h+=near.get(prev.id)?.get(r.id)||gap;
        r.y=B.h+r.h/2;B.h+=r.h;prev=r;
      }
      for(const [i,k] of order.entries()){
        const r=lane[k];
        r.y-=B.h/2;r.slot=.88*(2*i/(order.length-1)-1);
      }
    }
    // Keep a shared heading inside its panel. Only a wire between two
    // singleton levels can turn without cutting through a family.
    const panels=[];
    let p;
    for(const [d,col] of cols.entries()){
      const L=col.L,before=cols[d-1];
      if(!d||L.length===1&&before.L.length===1){
        p={cols:[],w:0,h:0,start:L[0],gap:col.gap};panels.push(p);
      }else{
        const fan=L.length===1?before:before.L.length===1?col:null;
        const shoulder=fan?fan.band.h*(relax ? .1 : col.label ? 1/6 : .12):0;
        p.w+=Math.max(col.gap,shoulder);
      }
      p.cols.push(col);col.x=p.w+col.w/2;p.w+=col.w;
      p.h=Math.max(p.h,col.band?.h||ns[L[0]].height);
      p.end=L[0];
    }
    const span=Math.sqrt(panels.reduce((s,p)=>s+(p.w+gap)*(p.h+gap),0)*1.44);
    if(panels.some(p=>p.w>2.4*span))return null;
    tick(c.members.length*10+c.edges.length*8);
    // A fold costs more between tall neighbors. Aim for a balanced frame,
    // aligning the exposed ends at each turn even when their widths differ.
    const run=Math.max(span,2.7*Math.max(...panels.map(p=>p.h))),centers=new Map(),channels=[];
    let x=0,y=0,sx=1,last,h=0;
    for(let i=0;i<panels.length;){
      const a=i;
      let w=0,tall=0,peak=0,best=Infinity;
      for(let z=a;z<panels.length;z++){
        const panel=panels[z],next=panels[z+1];
        w+=panel.w+(z===a?0:panel.gap);peak=Math.max(peak,panel.h);
        const corner=next ? .4*(panel.h+next.h) : 0;
        const score=Math.abs(w-run)+corner;
        if(score<best){best=score;i=z+1;tall=peak;}
        tick(1);if(w>=run)break;
      }
      if(last){
        const prev=last.end,j=panels[a].start;
        x+=sx*(ns[prev].width-ns[j].width)/2;
        y+=(h+tall)/2+Math.max(gap*1.6,ns[prev].adj.get(j).gy);
      }
      for(let z=a;z<i;z++){
        const panel=panels[z];if(z>a)x+=sx*panel.gap;
        for(const col of panel.cols)for(const k of col.L){
          const r=lane[k],turn=k===panel.start&&a>0&&z===a ? -1 :
            k===panel.end&&i<panels.length&&z===i-1 ? 1 : 0;
          centers.set(k,[x+sx*col.x,y+(r?.y??turn*(panel.h-ns[k].height)*(relax ? .4 : .25))]);
          if(r)for(const [j] of ns[k].adj)if(!lane[j]){
            channels.push({u:j,v:k,side:(depth[k]-depth[j])*sx>0?0:2,lane:r.slot});
          }
        }
        x+=sx*panel.w;last=panel;
      }
      h=tall;sx=-sx;
    }
    const [u,v]=centers.get(c.hub);
    for(const [i,[x,y]] of centers)centers.set(i,[x-u,y-v]);
    return {centers,channels};
  }
  // Separate a path of return-linked chains at its true cut edges.
  // A single global spring field can fold whole lobes across one another.
  // Give each lobe a local embedding, with its two gates facing the seam.
  function intervalChain(c,ns,p,walls,order,tick,best){
    const {members:V,edges:E,hub}=c,n=V.length;
    if(n<64||n!==ns.length||E.length<1.12*n||E.length>1.65*n||
      V.some(i=>Math.max(ns[i].width,ns[i].height)>1600||ns[i].locked||ns[i].externalDegree||ns[i].adj.size>4||ns[i].adj.size!==ns[i].degree)||
      E.some(e=>e.startPort||e.endPort||e.label&&Math.max(e.label.width,e.label.height)>600))return null;
    const ends=V.filter(i=>ns[i].degree===1).sort(c.rank);
    if(ends.length!==2)return null;
    // Nonrecursive low links. Stop if the bridge tree has side branches.
    const num=[],low=[],parent=[],stack=[ends[0]],cuts=[],walk=[];
    while(stack.length){
      const i=stack[stack.length-1];
      if(!num[i]){walk.push(i);num[i]=low[i]=walk.length;}
      let child=false;
      for(const j of ns[i].adj.keys()){
        if(!num[j]){parent[j]=i;stack.push(j);child=true;break;}
        if(j!==parent[i])low[i]=Math.min(low[i],num[j]);
      }
      if(child)continue;
      stack.pop();
      const a=parent[i];if(a===undefined)continue;
      low[a]=Math.min(low[a],low[i]);
      if(low[i]>num[a]){
        if(num[ends[1]]===undefined||num[ends[1]]<num[i])return null;
        cuts.push([a,i]);
      }
    }
    const end=new Set(cuts.map(a=>a[1])),blocks=[],by=[];
    for(const i of walk){
      if(!blocks.length||end.has(i)){by[i]=blocks.length;blocks.push([]);}
      else by[i]=by[parent[i]];
      blocks[by[i]].push(i);
    }
    // Only a chain of small, multiply linked blocks separated by stems.
    const parts=[];
    cuts.reverse();
    for(let j=0;j<blocks.length;j++){
      const keys=blocks[j];if(keys.length===1)continue;
      const a=cuts[j-1][1],b=cuts[j][0];
      if(keys.length<5||keys.length>64||!ns[a].adj.has(b))return null;
      parts.push({keys,a,j});
    }
    if(parts.length<2)return null;
    let from=0;
    const part=[];
    for(let i=0;i<parts.length;i++){
      const f=parts[i],to=i+1===parts.length?blocks.length:Math.ceil((f.j+parts[i+1].j)/2);
      if(f.j-from>4||to-f.j>5)return null;
      f.v=blocks.slice(from,to).flat().sort((a,b)=>a-b);
      f.in=from?cuts[from-1][1]:ends[0];
      f.out=to===blocks.length?ends[1]:cuts[to-1][0];
      for(const i of f.v)part[i]=f;
      f.edges=[];from=to;
    }
    for(const e of E)if(part[e.u]===part[e.v])part[e.u].edges.push(e);
    tick(20*n);
    const route=q=>routeGraph(ns,E,q,[],tick,new Map(),false,null,true);
    const initial=tick.remaining(),prior=route(best),r=prior.stats;
    const maxRoute=Math.max(490000,2100*n);
    if(initial-tick.remaining()>maxRoute||r.unrelatedCrossings<4)return null;
    const P=[],gap=Math.max(c.pad,c.gap+8);
    for(const f of parts){
      const v=f.v,map=new Map(v.map((i,j)=>[i,j]));
      const nodes=v.map((i,k)=>({...ns[i],i:k,adj:new Map([...ns[i].adj].filter(([j])=>map.has(j)).map(([j,z])=>[map.get(j),z]))}));
      const edges=f.edges.map(e=>({...e,u:map.get(e.u),v:map.get(e.v)}));
      const sub={...c,members:nodes.map(a=>a.i),hub:map.get(f.a),edges};
      // Favor fewer crossings inside each community, with a smaller
      // distance term to avoid stretching its links merely to separate them.
      const A=stressLayouts(sub,nodes,tick,true),B=atlasField(sub,nodes,tick);
      if(!B)return null;
      const loss=m=>{
        let z=0;
        const list=edges.map(e=>[m.get(e.u),m.get(e.v)]);
        for(let i=0;i<list.length;i++){
          const [a,b]=list[i];
          z+=dist(a,b)*.0002;
          for(let k=0;k<i;k++)if(intersection(a,b,list[k][0],list[k][1])<0)z++;
        }
        tick(list.length**2);
        return z;
      };
      const field=loss(A)<loss(B)?A:B;
      // Align the mean outward direction, retaining a separate
      // left-to-right order for the two gates.
      const get=i=>field.get(map.get(i)),a=get(f.in),b=get(f.out);
      let u=0,w=0;
      for(const i of f.keys){const q=get(i);u+=q[0]-(a[0]+b[0])/2;w+=q[1]-(a[1]+b[1])/2;}
      const d=Math.hypot(u,w);if(d<EPS)return null;
      u/=d;w/=d;
      const flip=(b[0]-a[0])*w<(b[1]-a[1])*u?-1:1;
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for(const i of v){
        const [x,y]=get(i),xx=1.1*flip*(x*w-y*u),yy=.85*(x*u+y*w);P[i]=[xx,yy];
        left=Math.min(left,xx-ns[i].width/2);right=Math.max(right,xx+ns[i].width/2);
        top=Math.min(top,yy-ns[i].height/2);bottom=Math.max(bottom,yy+ns[i].height/2);
      }
      for(const i of v){P[i][0]-=left;P[i][1]-=top;}
      f.width=right-left;f.height=bottom-top;
    }
    // Interleave the lobes along a common seam.
    let x=0;
    const right=[0,0];
    for(const [j,f] of parts.entries()){
      const side=j%2;
      x=Math.max(right[side],x-P[f.in][0]);
      for(const i of f.v){
        const [u,w]=P[i];P[i]=[x+u,(side?1:-1)*(w+gap/2)];
      }
      right[side]=x+f.width+gap;
      x=P[f.out][0]+(ns[f.out].width+(ns[parts[j+1]?.in]?.width||0))/2+gap;
    }
    // Fold an exceptionally wide seam back around a broad turn.
    // Carry each community rigidly through the turn, never shear cards.
    const depth=Math.max(...parts.map(f=>f.height));
    if(x>5*depth){
      const r=Math.max(depth,x*.086),start=(x-Math.PI*r)/2;
      for(const f of parts){
        const a=(P[f.in][0]+P[f.out][0])/2;
        if(a<=start)continue;
        const t=clip((a-start)/r,0,Math.PI),si=Math.sin(t),co=Math.cos(t);
        const x0=start+r*si-Math.max(0,a-start-Math.PI*r),y0=r*(1-co);
        for(const i of f.v){
          const [u,v]=P[i];P[i]=[x0+(u-a)*co-v*si,y0+(u-a)*si+v*co];
        }
      }
    }
    const q=p.slice(),[cx,cy]=center(p[hub]),[hx,hy]=P[hub];
    for(const i of V)if(i!==hub){
      const a=ns[i];q[i]=at(a,cx+P[i][0]-hx-a.width/2,cy+P[i][1]-hy-a.height/2);
    }
    const temp=untangle({...c,refineCore:true},ns,q,walls,tick,1800*n,true);
    const clean=settle(c,ns,temp||q,walls,order,tick,true);
    if(!clean)return null;
    const v=untangle(c,ns,clean,walls,tick,1900*n)||clean;
    // Reopen a little of the caption and crowding allowance that the
    // compacting pass consumed. Scale centers about the pinned hub only.
    const pitch=clip((c.pad-c.gap)/(8*c.scale),0,.05);
    if(pitch)for(const i of V)if(i!==hub){
      const a=v[i];
      v[i]=at(a,snap(a.x+pitch*(a.x+a.width/2-cx)),snap(a.y+pitch*(a.y+a.height/2-cy)));
    }
    if(v.some(a=>!validRect(a)))return null;
    const left=tick.remaining(),next=route(v),s=next.stats;
    if(left-tick.remaining()>maxRoute)return null;
    const frame=xs=>Math.max((Math.max(...xs.map(a=>a.x+a.width))-Math.min(...xs.map(a=>a.x)))/1.6,
      Math.max(...xs.map(a=>a.y+a.height))-Math.min(...xs.map(a=>a.y)));
    const longest=drawn=>Math.max(...drawn.routed.map(({points})=>points.slice(1).reduce((sum,b,i)=>sum+dist(points[i],b),0)));
    // The seam must earn its place after binding, including on captions.
    // Do not pay for fewer crossings with extra corners or a very long jump.
    const clears=s.unrelatedCrossings<=r.unrelatedCrossings-Math.max(3,.1*r.unrelatedCrossings);
    const opens=s.unrelatedCrossings<=r.unrelatedCrossings&&frame(v)*1.25<frame(best)&&
      s.bends<=r.bends-Math.max(3,.25*r.bends);
    if(!(clears||opens)||s.crossings>r.crossings||s.bends>r.bends||s.bentRoutes>r.bentRoutes||s.overlapLength>.1||
      s.lineLength>r.lineLength*1.05||s.emphasisLength>r.emphasisLength*1.05+EPS||
      frame(v)>frame(best)*1.05||longest(next)>longest(prior)*1.13)return null;
    return routedCost(c,next)/E.length+motion(c,ns,v)<routedCost(c,prior)/E.length+motion(c,ns,best)?v:null;
  }
  // Sparse meshes can fold over themselves when only their local geodesic
  // neighborhoods are expanded. Use two global axes for the entire mesh,
  // then project tightly before clearing the actual rectangles and labels.
  function meshPatch(c,ns,tick,best,prior,{order,cache}){
    const n=ns.length,m=c.edges.length,hub=c.hub;
    tick(18*n+6*m);
    const walls=new Index(),r=prior.stats;
    if(r.unrelatedCrossings<4||r.unrelatedCrossings>m*.38)return null;
    const compact={...c,pad:Math.max(c.gap,.77*c.pad)},field=atlasField(compact,ns,tick,cache);
    if(!field)return null;
    const [cx,cy]=center(best[hub]),q=best.slice();
    for(const i of order){
      const a=ns[i],[x,y]=field.get(i);
      q[i]=at(a,cx+x*.8-a.width/2,cy+y*.8-a.height/2);
    }
    const opened=settle(compact,ns,q,walls,order,tick);
    if(!opened)return null;
    const loose=untangle({...compact,refineCore:true},ns,opened,walls,tick,1050*n,true);
    const clean=loose&&settle(compact,ns,loose,walls,order,tick,true)||opened;
    let v=untangle(compact,ns,clean,walls,tick,680*n)||clean;
    // After compacting open the visible caption spans again, retaining the
    // side of each nearby card. Resolve final subpixel box constraints too.
    if(c.hasLabels){
      const trial=squeezeEmbedding(ns,c,v,[1,1,1],tick);
      const index=new Index();index.insert(trial[hub],bounds(trial[hub]));
      for(const i of order){
        const a=trial[i],xy=freeLocation(ns[i],[a.x,a.y],walls,index,tick);
        trial[i]=at(a,...xy);index.insert(trial[i],bounds(trial[i]));
      }
      v=trial;
    }
    if(v.some(a=>!validRect(a)))return null;
    const next=routeGraph(ns,c.edges,v,[],tick,new Map(),false,null,true),s=next.stats;
    const frame=xs=>Math.max((Math.max(...xs.map(a=>a.x+a.width))-Math.min(...xs.map(a=>a.x)))/1.6,
      Math.max(...xs.map(a=>a.y+a.height))-Math.min(...xs.map(a=>a.y)));
    const longest=drawn=>Math.max(...drawn.routed.map(({points})=>points.slice(1).reduce((sum,b,i)=>sum+dist(points[i],b),0)));
    // Compare real, rebound polylines. A cheap planar seed cannot displace
    // the incumbent by hiding a new excursion, bend or shared segment.
    if(s.unrelatedCrossings>r.unrelatedCrossings-Math.max(3,.15*r.unrelatedCrossings)||s.crossings>r.crossings||
      s.bends>r.bends||s.bentRoutes>r.bentRoutes||s.overlapLength>.1||s.lineLength>r.lineLength*1.02||
      s.emphasisLength>r.emphasisLength*1.02+EPS||frame(v)>frame(best)*1.05||longest(next)>longest(prior)*1.1)return null;
    return routedCost(c,next)/m+motion(c,ns,v)<routedCost(c,prior)/m+motion(c,ns,best)?{v,next}:null;
  }
  function placeGraph(ns,comps,obs,tick,packSelected=false){
    const occupied=new Index(),p=ns.map(n=>at(n,n.x,n.y)),skipped=ns.filter(n=>!n.degree).length;
    const fixed=[...obs,...p.filter((r,i)=>ns[i].locked||!ns[i].degree&&!packSelected)];
    const rooms=ns.length>=96&&comps.length>1?new Index():null;
    for(const a of fixed){occupied.insert(a,bounds(a));if(rooms)rooms.insert(a,bounds(a));}
    const stats=[],channelMap=new Map();
    let meshTrial=null;
    for(const c of comps){
      const separate=rooms&&!c.members.some(k=>ns[k].locked||ns[k].externalDegree);
      const walls=separate?new Index():occupied;
      const hub=ns[c.hub], pos=separate?[0,0]:hub.locked?[hub.x,hub.y]:freeLocation(hub,[hub.x,hub.y],walls,null,tick),
        hCenter=[pos[0]+hub.width/2,pos[1]+hub.height/2];
      const topo=topology(c,ns);
      const order=c.members.filter(k=>!ns[k].locked&&k!==c.hub).sort((a,b)=>c.depths[a]-c.depths[b]||c.rank(a,b));
      let best=null,bestCost=Infinity,bestChannels=null,bestKind=null;const finalists=new Map();
      function offer(centerOf,channels,bias,kind){
        const q=p.slice(),local=new Index();q[c.hub]=at(hub,...pos);if(!hub.locked)local.insert(q[c.hub],bounds(q[c.hub]));
        const fixed=c.hasLabels?new Set([c.hub,...c.members.filter(k=>ns[k].locked)]):null;
        for(const k of order){
          const n=ns[k],[u,v]=centerOf(k);let x=hCenter[0]+u,y=hCenter[1]+v;
          if(fixed){
            // Project away from an already placed neighbor before asking the
            // router to detour around text. Never displace a fixed endpoint.
            for(const [j,e] of n.adj)if(e.labelled&&fixed.has(j)){
              const [cx,cy]=center(q[j]),dx=x-cx,dy=y-cy,r=Math.hypot(dx,dy),ux=r?dx/r:0,uy=r?dy/r:1;
              const span=rest(n,q[j],e,ux,uy);
              if(span>r){x=cx+ux*span;y=cy+uy*span;}
            }
            fixed.add(k);
          }
          const xy=freeLocation(n,[snap(x-n.width/2),snap(y-n.height/2)],walls,local,tick);
          q[k]=at(n,...xy);local.insert(q[k],bounds(q[k]));
        }
        if(kind==="wide-rows"||kind==="radial-frame"||kind==="orbit-seed")return {q,kind,channels,movement:0};
        submit(q,local,channels,bias,kind);
      }
      function submit(q,local,channels,bias,kind){
        const rough=candidateCost(c,ns,q,walls,local,tick,kind?.includes("landmarks"));
        if(separate)rough.movement=0;
        let score=rough.base+rough.movement+bias;
        const verifyLarge=bulk&&cyclic&&kind?.includes("landmarks")&&c.edges.length<=1.55*c.members.length;
        if(kind&&(channels||verifyLarge||c.members.length<=190&&c.edges.length<=225||c.edges.length===c.members.length-1)){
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
      const degree=Math.max(...c.members.map(k=>ns[k].adj.size)),chain=c.members.length>=10&&degree<=2&&c.members.some(k=>ns[k].adj.size===1);
      const bulk=c.members.length>190||c.edges.length>225||ns.length>150&&comps.length>2;
      const cyclic=c.edges.length>=c.members.length;
      const useAtlas=!chain&&degree<=48&&(bulk?c.members.length>=6&&(cyclic||c.hasLabels):
        cyclic&&c.members.length>=46||c.members.length>=65&&c.hasLabels&&c.pad>c.gap+14);
      // Low-valence meshes may have many missing links. Save the geodesic
      // net so a second projection can reuse it without a second all-pairs pass.
      const meshCache=bulk&&useAtlas&&degree<=5&&c.members.length===ns.length&&!walls.all.length&&
        c.edges.length>1.15*ns.length&&c.edges.length<=1.48*ns.length&&
        !ns.some(n=>n.externalDegree||n.locked||n.degree!==n.adj.size||Math.max(n.width,n.height)>1600)&&
        !c.edges.some(e=>e.startPort||e.endPort||e.label&&Math.max(e.label.width,e.label.height)>600)?{}:null;
      if(useAtlas){
        const field=atlasField(c,ns,tick,meshCache);
        if(field){
          const q=p.slice();q[c.hub]=at(hub,...pos);
          for(const k of order){
            const n=ns[k],[dx,dy]=field.get(k);
            q[k]=at(n,hCenter[0]+dx-n.width/2,hCenter[1]+dy-n.height/2);
          }
          const project=(v,name)=>{
            if(!v)return;
            const idx=new Index();
            for(const k of c.members)if(!ns[k].locked)idx.insert(v[k],bounds(v[k]));
            submit(v,idx,null,0,name);
          };
          const smooth=settle(c,ns,q,walls,order,tick);
          if(smooth){
            project(smooth,"landmarks");
            if(degree<=16&&tick.remaining()>310000){
              const v=untangle(c,ns,smooth,walls,tick,650*c.members.length+60000);
              if(v){
                project(v,"polish-landmarks");
                if(!bulk)project(settle(c,ns,v,walls,order,tick),"post-landmarks");
              // Release congestion on a large cyclic board without dragging
              // entire families through a junction. Work on its two-core,
              // reopen the channels, then reinsert and verify every branch.
              if(bulk&&cyclic&&c.members.length>=160&&c.edges.length<=1.55*c.members.length&&degree<=13&&
                tick.remaining()>c.members.length*(2*c.edges.length+4200)+500000){
                const skeleton=peel(c,ns),nodes=[...skeleton.live];
                if(nodes.length>=3){
                  const core={...c,members:nodes,edges:skeleton.core,refineCore:true};
                  const trial=untangle(core,ns,v,walls,tick,900*c.members.length,true);
                  const smooth=trial&&settle(core,ns,trial,walls,order.filter(i=>skeleton.live.has(i)),tick,true);
                  const expanded=smooth&&growBranches(c,ns,skeleton,smooth,walls,tick,0);
                  const opened=expanded&&settle(c,ns,expanded,walls,order,tick,true);
                  if(opened){
                    project(opened,"reopen-landmarks");
                    project(untangle(c,ns,opened,walls,tick,620*c.members.length),"repair-landmarks");
                  }
                }
              }
              }
            }
          }else offer(k=>field.get(k),null,0,"landmarks");
        }
      }
      if(cyclic&&!walls.all.length&&tick.remaining()>620000){
        for(const pitch of (c.hasLabels?[.75,1]:[.75])){
          const banks=comparisonBanks(c,ns,topo,pitch);
          if(!banks)break;
          offer(k=>banks.centers.get(k),banks.channels,0,pitch===1?"open-banks":"comparison-banks");
        }
      }
      // Angular layouts have room for headings on all four faces. Compress
      // the outer lanes with a side-preserving spring pass, then let the
      // actual routed alternatives compete against the ordinary two banks.
      if(!bulk&&comps.length===1&&finalists.has("comparison-banks")&&topo.branches.length>=7&&
        topo.branches.length<=40&&!c.edges.some(e=>e.startPort||e.endPort||e.u===e.v||ns[e.u].adj.get(e.v).n>1)){
        const proposals=[[-2*Math.PI/9,1],[Math.PI/10,1.28],[Math.PI/4,1.28]];
        for(const [i,orbit] of proposals.entries()){
          if(tick.remaining()<2200000)break;
          const fan=comparisonBanks(c,ns,topo,1,orbit);
          if(!fan)break;
          const seed=offer(k=>fan.centers.get(k),fan.channels,0,"orbit-seed");
          const q=settle({...c,pad:Math.max(49,c.gap)},ns,seed.q,walls,order,tick,true);
          if(!q)continue;
          const local=new Index();
          for(const k of c.members)local.insert(q[k],bounds(q[k]));
          submit(q,local,fan.channels,0,"orbit-"+i);
        }
      }
      const bands=cyclic&&!walls.all.length&&tick.remaining()>300000&&hingedBands(c,ns,tick,!bulk);
      if(bands)offer(k=>bands.centers.get(k),bands.channels,0,"hinged-bands");
      const plans=treeFloorplans(c,ns,topo);
      const localSearch=!bulk;
      if(plans){
        for(const z of plans)for(const sx of [1,-1])for(const sy of [1,-1]){
          const flipped=z.channels.map(q=>({...q,side:q.side%2?(sy>0?q.side:(q.side+2)%4):(sx>0?q.side:(q.side+2)%4),lane:q.lane*(q.side%2?sx:sy)}));
          offer(k=>{const a=z.centers.get(k);return [a[0]*sx,a[1]*sy];},flipped,0,"terraces");
        }
      }else if(localSearch||!best)for(const vertical of (c.members.length<=190?[false,true]:[false])){
        const grid=coordinates(c,topo,ns,vertical);
        for(const alongSign of [1,-1])for(const crossSign of [1,-1]){
          offer(k=>{const u=grid.along[k]*alongSign,v=grid.across[k]*crossSign;return vertical?[v,u]:[u,v];},null,vertical?9:0,vertical?"layer-y":"layer-x");}
      }
      if(!plans&&localSearch){
        const spine=backbone(c,ns);
        if(spine)for(const z of spine.slice(0,5))for(const sx of [1,-1])for(const sy of [1,-1]){
          offer(k=>{const a=z.centers.get(k);return [a[0]*sx,a[1]*sy];},null,0,"backbone");
        }
      }
      // Compare deterministic collision/mass fields with topological terraces
      // and stress layouts using route geometry, not a scatterplot aesthetic.
      const force=localSearch?compassFields(c,ns,topo,tick):[];
      for(const [trial,m] of force.entries())for(const sx of [1,-1])for(const sy of [1,-1]){
        offer(k=>{const [x,y]=m.get(k);return [sx*x,sy*y];},null,0,"compass"+trial);
      }
      if(!plans&&localSearch&&c.members.length<=96)for(const [trial,m] of stressLayouts(c,ns,tick).entries())for(const expansion of (c.edges.length>=c.members.length*1.24&&c.members.length<=72?[1,1.23]:[1]))for(const sx of [1,-1])for(const sy of [1,-1]){
        offer(k=>{const [x,y]=m.get(k);return [sx*x*expansion,sy*y*expansion];},null,0,"stress"+trial+"-"+expansion);
      }
      // For small cross-linked maps a strong title spring can lock every
      // seed into the same tangle. Embed one neutral graph-distance seed, then
      // pull only its emphasized neighbors towards the hub by up to a quarter.
      // Also try the other orientation: swapping axes changes label clearance.
      // Use the ordinary route checks and the same font-aware score throughout.
      const mixed=localSearch&&!plans&&ns.length<=96&&c.hasSpine&&c.members.length>=4&&c.members.length<=48&&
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
      if(localSearch&&finalists.size&&!chain&&c.members.length<=190&&c.members.length>1&&c.edges.length<=1.75*c.members.length&&
        degree<=13&&tick.remaining()>600000){
        const skeleton=peel(c,ns),sources=[...finalists.values()].map(g=>g.slice().sort((a,b)=>a.base-b.base)[0])
          .filter(f=>!f.kind.includes("landmarks")).sort((a,b)=>a.base-b.base);
        const tryGraft=(seed,trial,kind)=>{
          const q=growBranches(c,ns,skeleton,seed,walls,tick,trial);
          if(!q)return;
          const local=new Index();for(const k of c.members)if(!ns[k].locked)local.insert(q[k],bounds(q[k]));
          submit(q,local,null,0,kind+trial);
          if(tick.remaining()>800000){
            const v=settle(c,ns,q,walls,order,tick);
            if(v){
              const clean=new Index();for(const j of c.members)if(!ns[j].locked)clean.insert(v[j],bounds(v[j]));
              submit(v,clean,null,0,"polish-"+kind+trial);
            }
          }
        };
        if(skeleton.links.size)for(let trial=0;trial<3;trial++)tryGraft(sources[trial%sources.length].q,trial,"branches");
        const fields=skeletonFields(c,ns,skeleton,tick);
        for(let trial=0;trial<fields.length+Number(fields.length>0);trial++){
          const field=fields[Math.max(0,trial-1)],expand=trial===1?1.43:1;
          const seed=sources[0].q.slice(),idx=new Index();
          if(!hub.locked)idx.insert(seed[c.hub],bounds(seed[c.hub]));
          for(const k of order)if(field.has(k)){
            const n=ns[k],[x,y]=field.get(k);
            const xy=freeLocation(n,[snap(hCenter[0]+x*expand-n.width/2),snap(hCenter[1]+y*expand-n.height/2)],walls,idx,tick);
            seed[k]=at(n,...xy);idx.insert(seed[k],bounds(seed[k]));
          }
          tryGraft(seed,trial,"skeleton");
        }
      }
      if(localSearch&&finalists.size&&degree<=13&&c.members.length>=6&&c.members.length<=150&&c.edges.length<=220&&tick.remaining()>680000){
        const ranked=[...finalists.values()].map(g=>g.slice().sort((a,b)=>a.base-b.base)[0]).sort((a,b)=>a.base-b.base);
        const seeds=ranked.filter(f=>!f.kind.includes("landmarks")).slice(0,4);
        const extra=ranked.find(f=>f.kind.includes("landmarks"));if(extra)seeds.push(extra);
        for(const [i,f] of seeds.entries()){
          if(tick.remaining()<680000)break;
          const v=untangle(c,ns,f.q,walls,tick);
          if(v){
            const clean=new Index();for(const j of c.members)if(!ns[j].locked)clean.insert(v[j],bounds(v[j]));
            submit(v,clean,null,0,"polish-final"+i);
            const u=settle(c,ns,v,walls,order,tick);
            if(u){
              const again=new Index();for(const j of c.members)if(!ns[j].locked)again.insert(u[j],bounds(u[j]));
              submit(u,again,null,0,"polish-post"+i);
            }
          }
        }
      }
      if(finalists.size&&tick.remaining()>50000){
        // Estimate with centerlines then test actual routed candidates. Choose
        // finalists ONLY from structural scores (never based on input node
        // motion), so choosing a finalist cannot change the field next click.
        const isTree=!!plans,small=c.members.length<=72,orders=[...finalists.values()].map(group=>
          group.sort((a,b)=>a.base-b.base)).sort((a,b)=>a[0].base-b[0].base);
        const groups=orders.slice(0,bulk?4:isTree?7:mixed?19:useAtlas?17:13),limit=bulk&&!isTree?1:isTree?(small&&!bulk?7:3):2;
        // A long tree terrace can look expensive before routing yet be the
        // only crossing-free proposal. Always include the private-gutter plan.
        const terrace=finalists.get("terraces");
        if(isTree&&terrace&&!groups.includes(terrace))groups.push(terrace);
        const ids=new Set(c.members.map(k=>ns[k].id)),outside=walls.all.map(e=>e.item).filter(r=>!ids.has(r.id)),
          allowance=Math.min(2800000,Math.floor(tick.remaining()*.52)),perTry=Math.min(isTree||bulk?700000:185000,Math.floor(allowance/(groups.length*limit)));
        const measured=[];
        let bestExact=Infinity;
        function scoreRoute(f,maxEmphasis=Infinity,probeOnly=false){
          let effort=0;const probe=n=>{if((effort+=n)>perTry)fail("probe-limit");tick(n);};
          const ch=new Map((f.channels||[]).map(q=>[Math.min(q.u,q.v)+":"+Math.max(q.u,q.v),q]));
          let drawn;try{drawn=routeGraph(ns,c.edges,f.q,[],probe,ch,false,[...outside,...c.members.map(k=>f.q[k])]);}
          catch(e){if(["no-clear-route","probe-limit"].includes(e.organizeReason))return;throw e;}
          const xs=c.members.map(k=>f.q[k]),w=Math.max(...xs.map(n=>n.x+n.width))-Math.min(...xs.map(n=>n.x)),
            h=Math.max(...xs.map(n=>n.y+n.height))-Math.min(...xs.map(n=>n.y)),area=xs.reduce((s,n)=>s+n.width*n.height,0);
          const rr=drawn.stats,space=(isTree?13:7)*Math.sqrt(w*h/Math.max(1,area))+82*Math.max(0,Math.abs(Math.log(w/h))-.85);
          // Do not buy a cleaner crossing count by making the important
          // backbone substantially longer than the best unmodified plan.
          if(rr.emphasisLength>maxEmphasis+EPS)return;
          const crossing=isTree?1e7*rr.unrelatedCrossings+1000*rr.crossings:0,
            shared=isTree&&rr.overlapLength>.1?40000+rr.overlapLength:0;
          const shape=crossing+shared+routedCost(c,drawn)/c.edges.length+space;
          measured.push({f,shape,w,h,rr,frame:Math.max(w/1.6,h),defects:rr.crossings+rr.bentRoutes,emphasis:rr.emphasisLength,crossings:rr.unrelatedCrossings});
          const actual=shape+f.movement;
          if(!probeOnly&&actual<bestExact-1e-7){bestExact=actual;best=f.q;bestChannels=f.channels;bestKind=f.kind;}
        }
        for(const group of groups)for(const f of group.slice(0,limit))scoreRoute(f);
        // The cheapest finalists can all be reflections of the same tree.
        // If every probe crossed a branch, try the other growth axis before
        // accepting a crossing; it has a different set of private gutters.
        if(terrace&&measured.length&&measured.every(r=>r.crossings)&&tick.remaining()>2*perTry){
          const tried=new Set(terrace.slice(0,limit).map(f=>f.channels[0]?.side%2));
          const alternate=terrace.find(f=>!tried.has(f.channels[0]?.side%2));
          if(alternate)scoreRoute(alternate);
        }
        // Repair the neighborhoods that are actually tangled after choosing
        // ports. A provisional move may borrow occupied space. Resolve all
        // rectangles and recheck all routes before competing with the seed;
        // an imperfect or unsuccessful repair can never displace a safe map.
        if(!isTree&&!bulk&&degree<=13&&c.members.length>=24&&c.edges.length<=1.55*c.members.length){
          const ordered=measured.sort((a,b)=>a.shape-b.shape);
          const ceiling=(ordered[0]?.emphasis??Infinity)*1.08;
          function repair(q,name){
            if(!q||tick.remaining()<300000)return;
            scoreRoute({q,kind:name,channels:null,movement:separate?0:motion(c,ns,q)},ceiling);
          }
          const seeds=ordered.slice(0,useAtlas?5:3);
          for(const [j,{f,defects}] of seeds.entries()){
            if(!defects||tick.remaining()<710000)break;
            const trial=untangle(c,ns,f.q,walls,tick,140000,true);
            if(!trial)continue;
            const opened=settle(c,ns,trial,walls,order,tick,true);
            if(!opened)continue;
            repair(opened,"untied"+j);
            const v=untangle(c,ns,opened,walls,tick,89000);
            if(v){
              repair(v,"untied-final"+j);
              if(tick.remaining()>530000)repair(settle(c,ns,v,walls,order,tick),"untied-post"+j);
            }
          }
        }

        // Test orientation alternatives only on elongated, unobstructed boards.
        // Keep all card text upright. A 16:10 frame must become substantially
        // easier to read, 4:3 must improve too, and square views must not
        // materially suffer. Never depend on the current pane or device.
        const current=measured.find(r=>r.f.q===best);
        if(current&&(current.w<.78*current.h||current.w>2.6*current.h)&&comps.length===1&&!walls.all.length&&
          c.members.length>=20&&!c.members.some(i=>ns[i].externalDegree)&&tick.remaining()>1500000){
          const compare=f=>scoreRoute(f,Infinity,true);
          if(chain){
            const z=treeFloorplans(c,ns,topo,false,true)[0];
            compare(offer(k=>z.centers.get(k),z.channels,0,"wide-rows"));
          }else if(terrace){
            const fit=f=>{
              const qs=c.members.map(k=>f.q[k]),w=Math.max(...qs.map(n=>n.x+n.width))-Math.min(...qs.map(n=>n.x)),
                h=Math.max(...qs.map(n=>n.y+n.height))-Math.min(...qs.map(n=>n.y));
              return Math.max(w/1.6,h);
            };
            const candidates=terrace.map(f=>({f,cost:fit(f)})).sort((a,b)=>a.cost-b.cost);
            if(candidates[0].cost*1.45<=current.frame)compare(candidates[0].f);
          }
          const base=current.rr;
          // Fit alone can conceal extremely long hops through negative space.
          // Count the viewport needed to see both ends and their full cards.
          const hop=q=>Math.max(...c.edges.map(({u,v})=>{
            const a=q[u],b=q[v];
            return Math.max((Math.max(a.x+a.width,b.x+b.width)-Math.min(a.x,b.x))/1.6,
              Math.max(a.y+a.height,b.y+b.height)-Math.min(a.y,b.y));
          }));
          const baselineHop=hop(best),trial=(q,kind)=>{if(q)compare({q,kind,channels:null,movement:0});};
          if(!isTree&&!bulk&&tick.remaining()>1600000){
            // A braided chain often has two orientations with the same number
            // of crossings. Contract the long axis of the wider proposal and
            // relax it without letting a note jump through a neighbouring wire.
            const fields=measured.filter(r=>r.frame*1.25<=current.frame&&r.crossings<=current.crossings)
              .sort((a,b)=>a.frame-b.frame||a.shape-b.shape).slice(0,2);
            for(const {w,h,f} of fields){
              if(tick.remaining()<1300000)break;
              const [x,y]=center(f.q[c.hub]),wide=w>1.6*h;
              const squeezed=f.q.map((n,i)=>i===c.hub?n:
                at(n,wide?n.x+.5*(x-n.x-n.width/2):n.x,wide?n.y:n.y+.5*(y-n.y-n.height/2)));
              trial(settle(c,ns,squeezed,walls,order,tick,true),"relaxed-spine");
            }
          }else if(isTree&&!chain&&bulk&&c.members.length<=280&&tick.remaining()>3100000){
            // Give spread-out trees a radial alternative before distributing
            // whole subtrees across long private gutters. Rotate positions,
            // never the cards. Recheck every outline, arrow and caption.
            for(const m of compassFields(c,ns,topo,tick)){
              const angle=Math.PI/8,co=Math.cos(angle),si=Math.sin(angle);
              const seed=offer(k=>{
                const [x,y]=m.get(k);return [x*co-y*si,x*si+y*co];
              },null,0,"radial-frame");
              const q=settle(c,ns,seed.q,walls,order,tick,true);
              if(!q)continue;
              trial(q,"radial-frame");
              const v=untangle(c,ns,q,walls,tick,340000);
              if(v)trial(settle(c,ns,v,walls,order,tick,true),"radial-branches");
            }
          }
          const alt=measured.filter(({f,w,h,frame,rr:r})=>frame*1.45<=current.frame&&
            Math.max(.75*w,h)*1.2<=Math.max(.75*current.w,current.h)&&
            Math.max(w,h)<=1.02*Math.max(current.w,current.h)&&r.overlapLength<=.1&&
            r.bends<=base.bends&&r.crossings<=base.crossings&&r.unrelatedCrossings<=base.unrelatedCrossings&&
            r.lineLength<=base.lineLength*1.1&&r.emphasisLength<=base.emphasisLength*1.1+EPS&&hop(f.q)<=baselineHop*1.1+EPS)
            .sort((a,b)=>a.frame-b.frame||a.shape-b.shape)[0];
          if(alt){best=alt.f.q;bestChannels=alt.f.channels;bestKind=alt.f.kind;}
        }
      }
      // Judge after the regular finalists, without displacing any existing
      // seed or consuming the work needed for final binding and captions.
      if(cyclic&&degree<=4&&!bestChannels&&comps.length===1&&!walls.all.length&&
        tick.remaining()>600000+c.members.length*(8250+c.edges.length)){
        // Leave a third of the original budget for final binding and the
        // small-map reverse-order pass; don't spend an already thin margin.
        const reserve=workLimit({nodes:ns,edges:c.edges})/3;
        const probe=n=>{if(n>probe.remaining())fail("probe-limit");tick(n);};
        probe.remaining=()=>tick.remaining()-reserve;
        if(probe.remaining()>c.members.length*3200)try{
          const v=intervalChain(c,ns,p,walls,order,probe,best);
          if(v){best=v;bestKind="interval-fold";}
        }catch(e){if(!["no-clear-route","probe-limit"].includes(e.organizeReason))throw e;}
      }
      if(meshCache?.D&&!bestChannels)meshTrial={order,cache:meshCache};
      if(bestChannels)for(const ch of bestChannels)channelMap.set(Math.min(ch.u,ch.v)+":"+Math.max(ch.u,ch.v),ch);
      if(rooms)assemble(c,ns,best,rooms,separate,tick);
      for(const k of c.members){p[k]=best[k];if(!ns[k].locked)occupied.insert(p[k],bounds(p[k]));}
      stats.push({size:c.members.length,solver:bestKind,hub:hub.id,hubMoved:Math.hypot(hub.x-p[c.hub].x,hub.y-p[c.hub].y)>EPS});
    }
    if(packSelected){
      const walls=occupied;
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
    return {p,stats,skipped,channelMap,meshTrial};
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
      const t=clip(-(sx*dx+sy*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(sx+t*dx,sy+t*dy)<1-2*EPS;
    }
    if(n.type==="diamond"){const [cx,cy]=center(n),f=p=>{const x=(p[0]-cx)*2/n.width,y=(p[1]-cy)*2/n.height;return [x+y,x-y];};
      return crossesBox(f(a),f(b),{x:-1,y:-1,width:2,height:2},-2*EPS);}
    return crossesBox(a,b,n,-2*EPS);
  }
  // The native arrow masks its own shaft behind its text, not other arrows.
  // A bound label is therefore a solid rectangle for *every other* connector.
  // The editor rechecks actual ink after native bindings snap to their targets.
  // CLEAR already includes a thin stroke and some antialiasing. Account for
  // larger strokes and the sketch renderer's second (offset) pass as well.
  const inkExtra=item=>item.caption?4:
    Math.max(0,((item.strokeWidth??1)-2)/2)+Math.max(0,2.5*(item.roughness??0)-1.5);
  const interpolate=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  // Orbit bindings intersect the segment with an expanded outline. At a
  // shallow angle that can be the *adjacent* side of the rectangle, or
  // tens of pixels along an ellipse. A gap measured along the shaft alone
  // would then place a dragged caption in the wrong part of the drawing.
  function orbitFraction(n,a,b,gap){
    const [cx,cy]=center(n),x=a[0]-cx,y=a[1]-cy,dx=b[0]-a[0],dy=b[1]-a[1];
    const rx=n.width/2+gap,ry=n.height/2+gap;
    if(n.type==="ellipse"){
      const u=dx/rx,v=dy/ry,p=x/rx,q=y/ry;
      const A=u*u+v*v,B=p*u+q*v,C=p*p+q*q-1;
      return (-B+Math.sqrt(Math.max(0,B*B-A*C)))/A;
    }
    const exit=(p,d,r)=>Math.abs(d)<EPS?Infinity:(r-Math.sign(d)*p)/Math.abs(d);
    if(n.type==="diamond"){
      const u=x/n.width,v=y/n.height,p=dx/n.width,q=dy/n.height;
      const r=.5+gap*Math.hypot(1/n.width,1/n.height);
      return Math.min(exit(u+v,p+q,r),exit(u-v,p-q,r));
    }
    return Math.min(exit(x,dx,rx),exit(y,dy,ry));
  }
  function inkPath(path,e,source,target,tick){
    const pts=path.slice(),last=pts.length-1;
    for(const [i,j,gap,n] of [[0,1,e.startGap,source],[last,last-1,e.endGap,target]]){
      if(!gap)continue;
      const a=path[i],b=path[j];
      // The legacy binding adapter caps gaps at a third of the leg. Native
      // orbit rebinding happens afterwards and may clip much farther.
      const native=Math.abs(gap-5-n.strokeWidth/2)<EPS;
      const trim=native?orbitFraction(n,a,b,gap):gap/dist(a,b);
      pts[i]=interpolate(a,b,clip(trim,0,native?1:1/3));
    }
    if(!e.rounded||last===1)return pts;
    // The pinned editor uses uniform Catmull-Rom curves with repeated end
    // points. Keep the samples in path order for both forms of native text
    // placement, including a label dragged to a specific arc-length fraction.
    const samples=[pts[0]],steps=12;
    tick(last*steps);
    for(let i=0;i<last;i++){
      const prev=pts[i-1]||pts[i],a=pts[i],b=pts[i+1],after=pts[i+2]||b;
      for(let k=1;k<=steps;k++){
        const t=k/steps,u=1-t,point=interpolate(a,b,t*t*(3-2*t));
        for(let j=0;j<2;j++)point[j]+=.5*t*u*(u*(b[j]-prev[j])-t*(after[j]-a[j]));
        samples.push(point);
      }
    }
    return samples;
  }
  function headArms(e,path,ink){
    // Estimate the ordinary native 25px marker. The last ink verifier in
    // the editor also knows the exact seed, marker kind and sketch curves.
    const arms=[],last=ink.length-1,stride=last/(path.length-1);
    const head=(i,step)=>{
      const tip=ink[i],base=ink[i+step*stride];
      // Native marker direction is sampled 70% into the terminal segment.
      const q=ink[i+step*Math.max(1,Math.round(stride*(i===0 ? .7 : .3)))];
      const d=dist(tip,q);if(d<EPS)return;
      const size=Math.min(25,dist(tip,base)/2),angle=(20+clip((25-size)/15,0,1)*10)*Math.PI/180;
      const x=(q[0]-tip[0])*size/d,y=(q[1]-tip[1])*size/d,c=Math.cos(angle),s=Math.sin(angle);
      for(const sign of [-1,1])arms.push([tip,[tip[0]+x*c+sign*y*s,tip[1]+y*c-sign*x*s]]);
    };
    if(e.startHead)head(0,1);
    if(e.endHead)head(last,-1);
    return arms;
  }
  // A crossing in the open is preferable to one that reads as an extra
  // arrowhead on another line. Also keep near-misses from looking like
  // T-junctions. This is a preference, never a reason to reject a channel.
  function approach(p,head,a,b,proper){
    const x=b[0]-a[0],y=b[1]-a[1],u=p[0]-a[0],v=p[1]-a[1];
    const t=clip((x*u+y*v)/(x*x+y*y||1),0,1),dx=u-t*x,dy=v-t*y;
    const reach=proper?(head?44:26):(head?25:18);
    const r=dx*dx+dy*dy;
    return r<reach*reach?(reach-Math.sqrt(r))*4:0;
  }
  function shaftPressure(e,ink,source,target){
    const a=ink[0],b=ink[1],length=dist(a,b);
    const need=30+20*Number(e.startHead)+20*Number(e.endHead)+e.strokeWidth;
    let pressure=2*Math.max(0,need-length)+3*Math.max(0,need-17-length);
    const shallow=(point,n)=>{
      if(n.type!=="rectangle")return 0;
      const [x,y]=center(n),axis=Math.abs(point[0]-x)/n.width>Math.abs(point[1]-y)/n.height?0:1;
      return Math.max(0,.35-Math.abs(b[axis]-a[axis])/(length||1))*110;
    };
    if(!e.startPort)pressure+=shallow(a,source);
    if(!e.endPort)pressure+=shallow(b,target);
    return pressure;
  }
  function caption(e,path,ink){
    const {width,height,position}=e.label,mid=path.length>>1;
    let anchor;
    if(position==null&&path.length%2)anchor=path[mid];
    else{
      // Legacy labels use the middle segment only, even for unequal legs.
      const stride=(ink.length-1)/(path.length-1),
        first=position==null?(mid-1)*stride:0,last=position==null?mid*stride:ink.length-1;
      let length=0;
      for(let k=first;k<last;k++)length+=dist(ink[k],ink[k+1]);
      let left=length*(position??.5);
      anchor=ink[last];
      for(let k=first;k<last;k++){
        const d=dist(ink[k],ink[k+1]);
        if(left<=d){anchor=interpolate(ink[k],ink[k+1],d?left/d:0);break;}
        left-=d;
      }
    }
    const [x,y]=anchor,box={x:x-width/2,y:y-height/2,width,height,caption:true};
    // Allow the mask (5px), head (up to 25px), and the stroke to stay
    // visible. Exclude both ends, including explicitly fixed inside ports.
    const clear=(p,head)=>Math.hypot(Math.max(0,Math.abs(p[0]-x)-width/2-5),Math.max(0,Math.abs(p[1]-y)-height/2-5))
      >=(head?27.5:13)+e.strokeWidth/2+extraClear*.75-EPS;
    return clear(ink[0],e.startHead)&&clear(ink.at(-1),e.endHead)?box:null;
  }
  // Short fixed spans need a real label shelf, not a pair of coincident
  // points that would move the text back onto a node on save or reopen.
  function captionDetours(e,source,target,facing,blocks,inkTraces,tick,measure){
    const a=center(source),b=center(target),middle=interpolate(a,b,.5),self=e.u===e.v;
    const {width,height,position}=e.label,base={x:middle[0]-width/2,y:middle[1]-height/2,width,height};
    const nearby=blocks.query(bounds(base,CLEAR));tick(nearby.length+1);
    const walls=nearby.filter(r=>r!==source&&r!==target&&intBox(r,base,CLEAR)).slice(0,6);
    for(const side of [(facing+1)%4,(facing+3)%4,facing,opposite(facing)]){
      const axis=side%2,sign=dir[side][axis],half=(axis?height:width)/2;
      const extreme=n=>axis?(sign>0?n.y+n.height:-n.y):(sign>0?n.x+n.width:-n.x);
      const reach=Math.max(extreme(source),extreme(target));
      const first=sidePort(source,side,e.slots[0][side],e.startPort),
        last=sidePort(target,side,e.slots[1][side],e.endPort);
      const room=half+Math.max(e.startGap,e.endGap)+36+extraClear+inkExtra(e);
      const lanes=new Set([reach+room]);
      if(walls.length)lanes.add(Math.max(reach+room,...walls.map(w=>extreme(w)+half+CLEAR+3)));
      if(position!=null&&Math.abs(position-.5)>.01){
        const length=Math.max((half+(e.startHead?35:21))/position,(half+(e.endHead?35:21))/(1-position));
        lanes.add(reach+Math.max(room*1.55,(length-Math.abs(first[1-axis]-last[1-axis]))/2+16));
      }
      let attempts=0;
      for(const distance of lanes){
        if(++attempts>6)break;
        if(!coord(distance)||distance-reach>Math.max(5*room,3*dist(a,b)))continue;
        const offset=p=>{const v=p.slice();v[axis]=sign*distance;return v;};
        const m=offset(middle),pocket={x:m[0]-width/2,y:m[1]-height/2,width,height};
        // Push a blocked shelf just past the obstructing body or line.
        // Recheck the next shelf as well, e.g. several labelled parallel links.
        const near=blocks.query(bounds(pocket,5)),ink=inkTraces.query(bounds(pocket,CLEAR));
        tick(near.length+ink.length+1);
        let next=distance;
        for(const n of near)if(intBox(n,pocket,CLEAR+5+inkExtra(n))){
          next=Math.max(next,extreme(n)+half+CLEAR+inkExtra(n)+8);
        }
        for(const s of ink)if(crossesBox(s.a,s.b,pocket,CLEAR+s.extra)){
          next=Math.max(next,sign*s.a[axis]+half+CLEAR+s.extra+4,sign*s.b[axis]+half+CLEAR+s.extra+4);
        }
        if(next>distance+EPS)lanes.add(next);
        if(!self){
          measure([e.startPort?first:outline(source,m[0]-a[0],m[1]-a[1]),m,
            e.endPort?last:outline(target,m[0]-b[0],m[1]-b[1])]);
        }
        measure([first,offset(first),offset(last),last]);
        if(self&&!e.startPort&&!e.endPort)for(const lane of [-.46,.46]){
          const u=sidePort(source,side,lane,null),v=sidePort(target,side,-lane,null);
          measure([u,offset(u),offset(v),v]);
        }
      }
    }
  }
  // If a short labelled pair is boxed in on both sides, the space beyond
  // one of its nodes may still be free. Leave the other on an adjacent
  // face and wind around that outer node without ever entering its body.
  function outsideCaption(e,source,target,facing,measure){
    const extent=(n,axis,sign)=>axis?(sign>0?n.y+n.height:-n.y):(sign>0?n.x+n.width:-n.x);
    for(const end of [1,0]){
      const side=end?facing:opposite(facing),axis=side%2,sign=dir[side][axis];
      const outer=end?target:source,inner=end?source:target;
      const tip=sidePort(outer,side,e.slots[end][side],end?e.endPort:e.startPort);
      const space=(axis?e.label.height:e.label.width)/2+46+extraClear+inkExtra(e);
      for(const flank of [(side+1)%4,(side+3)%4]){
        const start=sidePort(inner,flank,e.slots[1-end][flank],end?e.startPort:e.endPort);
        const dirSide=dir[flank][1-axis];
        const reach=Math.max(extent(outer,1-axis,dirSide),extent(inner,1-axis,dirSide));
        const back=opposite(flank),rear=sidePort(outer,back,e.slots[end][back],end?e.endPort:e.startPort);
        const lead=start.slice(),elbow=tip.slice(),tail=rear.slice();
        const pad=CLEAR+inkExtra(e)+Math.max(inkExtra(outer),inkExtra(inner))+6;
        lead[1-axis]=dirSide*(reach+pad);
        tail[1-axis]=-dirSide*(Math.max(extent(outer,1-axis,-dirSide),extent(inner,1-axis,-dirSide))+pad+14);
        // The shelf can stop in the gap before the second body. This
        // keeps it beside a single endpoint when a neighbor blocks the
        // rest of the side, e.g. a row of tightly staggered annotations.
        const low=extent(inner,axis,sign)+pad,high=-extent(outer,axis,-sign)-pad;
        if(low<=high){
          const entry=opposite(side),q=sidePort(outer,entry,e.slots[end][entry],end?e.endPort:e.startPort);
          const shift=extent(inner,1-axis,dirSide)+(axis?e.label.width:e.label.height)/2+46+extraClear;
          const alternatives=[start];
          if(!(end?e.startPort:e.endPort))alternatives.push(sidePort(inner,flank,0,null),sidePort(inner,flank,-.56*sign,null));
          for(const point of alternatives)for(const stage of [low,(low+high)/2,high]){
            const one=point.slice();one[1-axis]=dirSide*shift;
            const two=one.slice(),three=q.slice();two[axis]=three[axis]=sign*stage;
            const turn=[point,one,two,three,q];
            measure(end?turn:turn.reverse());
          }
        }
        for(const depth of [space,space*1.7,space-23]){
          elbow[axis]=sign*(extent(outer,axis,sign)+depth);
          const corner=lead.slice();corner[axis]=elbow[axis];
          const path=[start,lead,corner,elbow.slice(),tip];
          measure(end?path:path.reverse());
          const far=tail.slice();far[axis]=elbow[axis];
          const wrap=[start,lead,corner,far,tail,rear];
          measure(end?wrap:wrap.reverse());
          if(e.rounded)supportCurve(wrap,measure);
        }
      }
    }
  }
  // Long smooth spans can bow hundreds of pixels through a nearby shape
  // even on a clear rectilinear route. Put extra knots close to bends with
  // geometrically increasing spacing, not all along the long straight run.
  function supportCurve(path,measure){
    const p=clean(path),guided=[p[0]];
    for(let i=1;i<p.length;i++){
      const a=p[i-1],b=p[i],depth=clip(Math.floor(Math.log(dist(a,b)/14)/Math.log(3)),0,6);
      const unit=1/(2*3**depth-1);
      for(let j=i===1?1:0;j<depth;j++)guided.push(interpolate(a,b,unit*(3**(j+1)-1)/2));
      for(let j=depth-1;j>=(i===p.length-1?1:0);j--)guided.push(interpolate(a,b,1-unit*(3**(j+1)-1)/2));
      guided.push(b);
      if(guided.length>128)return;
    }
    if(guided.length>p.length)measure(guided,true);
  }
  function captionBounds(e,path,ink){
    let label=caption(e,path,ink);
    // A straight legacy binding trims along its shaft. The host's
    // Orbit mode instead trims on an expanded outline. At a shallow
    // angle the two caption centers can be tens of pixels apart.
    // Reserve the union so either renderer keeps the label clear.
    if(label&&path.length===2){
      const a=labelRect(e,path[0],path[1]);
      const x=Math.min(label.x,a.x),y=Math.min(label.y,a.y);
      label={x,y,width:Math.max(label.x,a.x)+label.width-x,
        height:Math.max(label.y,a.y)+label.height-y,caption:true};
    }
    return label;
  }
  // A first-choice wire only sees earlier wires. Revisit crowded terminals
  // against the *entire* committed drawing, including the native binding gaps
  // and the two wings of each arrowhead. No placement, graph or manual port
  // changes here. The original routing and safety checks remain authoritative.
  function junctions(edges,p,prior,tick){
    const index=new Index(),active=new Map();
    const line=(e,path,ink,arms,label)=>{
      const raw=[],shaft=[],box=label?bounds(label):pointBounds(path[0],path.at(-1));
      for(let i=1;i<path.length;i++)raw.push([path[i-1],path[i]]);
      for(let i=1;i<ink.length;i++)shaft.push([ink[i-1],ink[i]]);
      const painted=shaft.concat(arms);
      for(const [a,b] of raw.concat(painted)){
        box[0]=Math.min(box[0],a[0],b[0]);box[1]=Math.min(box[1],a[1],b[1]);
        box[2]=Math.max(box[2],a[0],b[0]);box[3]=Math.max(box[3],a[1],b[1]);
      }
      const tips=[[ink[0],e.u,e.startHead],[ink.at(-1),e.v,e.endHead]];
      return {e,path,raw,ink,shaft,painted,arms,label,tips,box};
    };
    // Inserting a new route invalidates its old entry by identity. Keeping
    // the old entry costs at most one record per edge in this single pass.
    const save=w=>{active.set(w.e,w);index.insert(w,w.box);};
    for(const e of edges){
      const path=prior.get(e.id).points,ink=inkPath(path,e,p[e.u],p[e.v],tick);
      tick(path.length+ink.length);
      save(line(e,path,ink,headArms(e,path,ink),e.label&&captionBounds(e,path,ink)));
    }
    function distance(q,a,b){
      const x=b[0]-a[0],y=b[1]-a[1],u=q[0]-a[0],v=q[1]-a[1];
      const t=clip((x*u+y*v)/(x*x+y*y||1),0,1);
      return Math.hypot(u-t*x,v-t*y);
    }
    function gap(a,b,c,d){
      return intersection(a,b,c,d)?0:Math.min(distance(a,c,d),distance(b,c,d),distance(c,a,b),distance(d,a,b));
    }
    function assess(w,old,length,pressure,chan){
      const {e,box,ink,path}=w,margin=CLEAR+inkExtra(e)+22;
      const near=index.query([box[0]-margin,box[1]-margin,box[2]+margin,box[3]+margin]);
      tick(1+near.length);
      let unrelated=0,shared=0,over=0,crashes=0,forks=0,tight=0,ports=0,crowd=0,back=0,stub=0,contacts=0;
      const bends=path.length-2,axis=center(p[e.u]),target=center(p[e.v]),span=dist(axis,target)||1;
      const added=old&&path.length>old.w.path.length,incidents=new Set();
      let turn=0,reverse=0;
      for(let i=2;i<path.length;i++){
        const u=path[i-2],v=path[i-1],z=path[i],len=dist(u,v)*dist(v,z);
        const cos=((v[0]-u[0])*(z[0]-v[0])+(v[1]-u[1])*(z[1]-v[1]))/(len||1);
        if(added&&cos<.72)return;
        turn=Math.max(turn,-cos);
      }
      for(const [a,b,sign,head] of [[ink[0],ink[1],1,e.startHead],[ink.at(-1),ink.at(-2),-1,e.endHead]]){
        const d=dist(a,b),cos=sign*((b[0]-a[0])*(target[0]-axis[0])+(b[1]-a[1])*(target[1]-axis[1]))/(span*d||1);
        if(cos<-.08)back++;
        const to=sign>0?target:axis;
        reverse=Math.max(reverse,dist(b,to)-dist(a,to));
        stub+=Math.max(0,(head?28:16)-d);
      }
      if(old&&(back>old.back||reverse>Math.max(18,old.reverse)+EPS||turn>Math.max(.15,old.turn)+EPS||
        stub>old.stub+EPS||length>old.length+Math.min(36,5+old.length*(added?.04:.14))))return;
      for(const other of near){
        const f=other.e;
        if(e===f||active.get(f)!==other)continue;
        tick(1+w.raw.length*other.raw.length+w.painted.length*other.painted.length);
        // A later label is not in the greedy router's obstacle index yet.
        if(old){
          if(other.label&&(w.raw.some(([a,b])=>crossesBox(a,b,other.label,CLEAR+4+inkExtra(e)))||
            w.painted.some(([a,b])=>crossesBox(a,b,other.label,CLEAR+4+inkExtra(e)))))return;
          if(w.label&&(other.label&&intBox(w.label,other.label,CLEAR+9)||
            other.raw.some(([a,b])=>crossesBox(a,b,w.label,CLEAR+4+inkExtra(f)))||
            other.painted.some(([a,b])=>crossesBox(a,b,w.label,CLEAR+4+inkExtra(f)))))return;
        }
        const sameEnd=e.u===f.u||e.u===f.v||e.v===f.u||e.v===f.v;
        const pad=.5*(e.strokeWidth+f.strokeWidth)+.5;
        if(old&&sameEnd&&chan){
          for(const [i,n] of [[0,e.u],[-1,e.v]])if(n===f.u||n===f.v){
            const [x,y]=center(p[n]),q=other.path.at(n===f.u?0:-1),prev=old.w.path.at(i),next=w.path.at(i);
            const turn=v=>cross(q[0]-x,q[1]-y,v[0]-x,v[1]-y);
            if(turn(prev)*turn(next)<-EPS&&dist(prev,next)>EPS&&
              (q[0]-x)*(prev[0]-x)+(q[1]-y)*(prev[1]-y)>0&&!old.shared)return;
          }
        }
        for(const [a,b] of w.raw)for(const [c,d] of other.raw){
          const v=intersection(a,b,c,d);
          if(v<0){if(sameEnd)shared++;else unrelated++;}else{
            over+=v;
            if(!sameEnd&&gap(a,b,c,d)<pad)contacts++;
          }
        }
        if(old&&(over>old.over+EPS||unrelated>old.unrelated||shared>old.shared||contacts>old.contacts))return;
        let alert=0;
        const before=crashes+forks,nearby=tight+ports;
        // Count each affected marker separately, not just the worst distance
        // anywhere on a long wire. Moving through two heads is worse than one.
        const test=(a,b,both)=>{
          for(const [tip,node,head] of a.tips){
            let room=Infinity;
            for(const [u,v] of b.shaft)room=Math.min(room,distance(tip,u,v));
            if(head&&room<pad+28){
              let wing=Infinity;
              for(const [u,v] of a.arms)if(u===tip)for(const [c,d] of b.shaft)wing=Math.min(wing,gap(u,v,c,d));
              if(wing<=pad)crashes++;
              alert=Math.max(alert,9*Math.max(0,pad+7-wing));
            }
            if(head&&room<pad+13)tight++;
            alert=Math.max(alert,5*Math.max(0,pad+(head?22:12)-room));
            if(both&&sameEnd)for(const [end,id] of b.tips)if(node===id){
              const d=dist(tip,end);
              if(d<pad+9)ports++;
              alert=Math.max(alert,7*Math.max(0,pad+17-d));
            }
          }
        };
        test(w,other,true);test(other,w,false);
        if(w.arms.length&&other.arms.length){
          let wing=Infinity;
          for(const [a,b] of w.arms)for(const [c,d] of other.arms)if(dist(a,c)<57+pad)wing=Math.min(wing,gap(a,b,c,d));
          if(wing<=pad)forks++;
          alert=Math.max(alert,9*Math.max(0,pad+7-wing));
        }
        if(old&&(crashes>old.crashes||tight>old.tight||forks>old.forks||ports>old.ports))return;
        if(crashes+forks>before||tight+ports>nearby){
          if(old&&!old.incidents.has(f)&&(added||crashes+forks>before))return;
          incidents.add(f);
        }
        crowd+=alert;
      }
      if(added&&(crashes>=old.crashes||ports||tight||forks||contacts||stub||back))return;
      const score=length+58*bends+150*(unrelated+shared)+4*over+300*(crashes+forks)+92*(tight+ports)+crowd+160*back+4*stub+120*turn+2*reverse+.3*pressure;
      if(old&&(score>old.score-3||crowd>old.crowd+10||
        crashes===old.crashes&&tight===old.tight&&ports===old.ports&&forks===old.forks&&back===old.back&&
        stub>=old.stub-EPS&&path.length===old.w.path.length&&crowd>=old.crowd-12))return;
      return {w,score,length,crashes,tight,ports,forks,crowd,back,stub,unrelated,shared,over,contacts,turn,reverse,incidents};
    }
    return {active,line,save,assess};
  }
  // Slide one end at a time, on or toward the visible face. For a folded
  // detour try dropping redundant doglegs, retaining any useful waypoint.
  function refineTerminals(e,source,target,original,measure,blocks,tick,chan){
    const path=original.w.path,n=path.length,fold=n>2;
    if(!original.crashes&&!original.tight&&!original.forks&&!original.ports&&!original.back&&!(fold&&(original.stub||original.turn>.35||original.reverse>18||n>4)))return;
    const aim=(box,q)=>{const z=center(box);return outline(box,q[0]-z[0],q[1]-z[1]);};
    const a=center(source),b=center(target),d=dist(a,b)||1;
    if(fold){
      measure(ray(source,target));
      const elbow=q=>measure([aim(source,q),q,aim(target,q)]);
      for(const t of [.5,.35,.65])for(const h of [25,-25,53,-53,75,-75,96,-96,121,-121]){
        const q=interpolate(a,b,t);
        elbow([q[0]+h*(a[1]-b[1])/d,q[1]+h*(b[0]-a[0])/d]);
      }
      const walls=blocks.query(pointBounds(a,b,CLEAR));tick(walls.length+1);
      for(const r of walls.filter(r=>r!==source&&r!==target&&crossesBox(a,b,r,CLEAR+8)).slice(0,4)){
        const [x,y,u,v]=bounds(r,CLEAR+inkExtra(r)+inkExtra(e)+9);
        for(const c of [x,u])for(const z of [y,v])elbow([c,z]);
        if(n>3)for(const [l,r] of [[[x,y],[x,v]],[[u,y],[u,v]],[[x,y],[u,y]],[[x,v],[u,v]]]){
          const [q,z]=dist(a,l)<dist(a,r)?[l,r]:[r,l];
          measure([aim(source,q),q,z,aim(target,z)]);
        }
      }
      for(let i=1;i<n-1;i++){
        for(const axis of [0,1])for(const shift of [-30,-15,15,30]){
          const q=path.map(v=>v.slice());
          q[i][axis]+=shift;
          if(i<n-2&&path[i][axis]===path[i+1][axis])q[i+1][axis]+=shift;
          measure(q);
        }
        const u=path[i],a=aim(source,u),b=aim(target,u);
        measure([a,u,b]);
        if(i>1)measure([a,...path.slice(i)]);
        if(i<n-2)measure([...path.slice(0,i+1),b]);
        for(let j=i+1;j<n-1;j++)measure([a,u,path[j],aim(target,path[j])]);
      }
    }
    const ends=[];
    for(const [i,box,z] of [[0,source,path[1]],[n-1,target,path[n-2]]]){
      const choices=[];ends.push(choices);
      const [x,y]=center(box),dx=z[0]-x,dy=z[1]-y;
      const offer=q=>{const v=path.slice();v[i]=q;measure(v);};
      offer(aim(box,z));
      for(const side of [dx>=0?0:2,dy>=0?1:3]){
        const axis=side%2;
        if(Math.abs(axis?dy:dx)<(axis?box.height:box.width)*.5)continue;
        for(const t of [0,-.34,.34,-.67,.67,-.17,.17,-.51,.51]){
          const q=sidePort(box,side,t,null);
          offer(q);
          if([0,.34,.67].includes(Math.abs(t)))choices.push(q);
        }
      }
    }
    if(!fold&&(original.crashes||original.forks||original.back||original.ports)){
      for(const x of ends[0])for(const y of ends[1])measure([x,y]);
      // A shallow deviation is reserved for an actual marker/shaft hit.
      // Preserve both endpoints, and leave a deliberate polar fan untouched.
      if(!chan&&original.crashes&&!e.rounded&&original.length>96){
        const [x,y]=path;
        for(const t of [.25,.5,.75])for(const h of [9,-9,18,-18,31,-31]){
          const q=interpolate(x,y,t);
          measure([x,[q[0]+h*(x[1]-y[1])/original.length,q[1]+h*(y[0]-x[0])/original.length],y]);
        }
      }
    }
  }
  // A crowded caption cannot just be shifted if a box sits beside its mask.
  // Swing the two bends about the middle of the labelled segment instead.
  // Try nearby lanes on ONE facing side at a time, keeping the opposite port
  // fixed. Every trial is compared to the best path already found, not the
  // initial detour. Never trade one marker collision for another.
  function pivotCaption(source,target,prior,measure){
    const [s,a,b,t]=prior.w.path,L=dist(a,b);
    if(L<96)return;
    const dx=(b[0]-a[0])/L,dy=(b[1]-a[1])/L;
    const ports=(box,elbow)=>{
      const [x,y]=center(box),u=elbow[0]-x,v=elbow[1]-y;
      const side=Math.abs(u)*box.height>Math.abs(v)*box.width?(u<0?2:0):(v<0?3:1);
      return [0,-.34,.34].map(lane=>sidePort(box,side,lane,null));
    };
    const starts=ports(source,a),ends=ports(target,b);
    // Limit the swing to one standard marker plus a two-pixel margin.
    const sweep=Math.min(27,L*.08),inset=Math.min(42,L*.10);
    for(const h of [sweep,-sweep,sweep/2,-sweep/2]){
      const u=[a[0]+inset*dx-h*dy,a[1]+inset*dy+h*dx];
      const v=[b[0]-inset*dx+h*dy,b[1]-inset*dy-h*dx];
      measure([s,u,v,t],false,prior);
      for(const p of starts)measure([p,u,v,t],false,prior);
      for(const q of ends)measure([s,u,v,q],false,prior);
    }
  }
  function routeGraph(ns,edges,p,obs,tick,channelMap,reverseOrder=false,visible=null,rescue=false,priority=[],prior=null){
    const blocks=new Index(),traces=new Index(),groups=new Map(),routed=[],right=new Map();
    const inkTraces=edges.some(e=>e.label)?new Index():null,loopFaces=new Map();
    for(const box of visible||[...obs,...p])blocks.insert(box,bounds(box,CLEAR+inkExtra(box)));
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
      const key=e=>dist(center(p[e.u]),center(p[e.v]))/((1+.015*Math.min(20,ns[e.u].degree+ns[e.v].degree))*Math.sqrt(e.strength??1)*(e.label?1.65:1));
      return key(a)-key(b)||cmp(a.id,b.id);});
    if(reverseOrder)sequence.reverse();
    for(const id of priority)sequence.unshift(...sequence.splice(sequence.findIndex(e=>e.id===id),1));
    const stats={crossings:0,unrelatedCrossings:0,overlapLength:0,lineLength:0,bends:0,gridSearches:0,
      emphasisLength:0,bentRoutes:0,routePressure:0};
    const busy=edges.length>210,ledger=prior&&junctions(edges,p,prior,tick);
    if(prior){
      const lookup=new Map(edges.map(e=>[e.id,e]));
      sequence.splice(0,sequence.length,...Array.from(prior.keys(),id=>lookup.get(id)));
    }
    for(const e of sequence){
      const source=p[e.u],target=p[e.v],sCtr=center(source),tCtr=center(target),dx=tCtr[0]-sCtr[0],dy=tCtr[1]-sCtr[1],self=e.u===e.v;
      const facing=Math.abs(dx)>=Math.abs(dy)?(dx>=0?0:2):(dy>=0?1:3);
      const extra=inkExtra(e),margin=CLEAR+extra+.35;
      const checkInk=ledger||inkTraces||e.rounded||e.roughness||
        e.startGap===5+source.strokeWidth/2||e.endGap===5+target.strokeWidth/2;
      const spaceTips=e.strength||e.label;
      if(e.label&&(e.label.position===0||e.label.position===1))fail("no-clear-route");
      let best=null,bestScore=Infinity,bestGeom=null,entangled=false;
      const curvedFallback=[];
      let original=null,proposed=null;
      const measure=(points,supported=false,pivot=null)=>{
        const path=supported?points:clean(points);if(path.length<2||path.length>256||e.label&&self&&path.length<4)return;
        if(e.label)for(let k=2;k<path.length;k++){
          const a=path[k-2],b=path[k-1],c=path[k];
          if(Math.abs(cross(b[0]-a[0],b[1]-a[1],c[0]-b[0],c[1]-b[1]))<1e-6&&
            (b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])<0)return;
        }
        let hits=0,ix=0,unrelated=0,over=0,length=0,crowd=0,skim=0;
        for(let k=1;k<path.length;k++){
          const a=path[k-1],b=path[k],bb=pointBounds(a,b,extra+(spaceTips?11:0));
          const walls=blocks.query(bb),near=traces.query(spaceTips?pointBounds(a,b,37):bb);
          tick(1+walls.length+near.length);
          for(const r of walls){
            if(r===source||r===target){
              const entering=(r===source&&k===1&&e.startPort)||(r===target&&k===path.length-1&&e.endPort);
              if(!entering&&interior(a,b,r))hits++;
            }else{
              const clearance=CLEAR+extra+inkExtra(r);
              if(crossesBox(a,b,r,clearance)){hits++;if(r.caption)entangled=true;}
              else if(spaceTips&&crossesBox(a,b,r,clearance+11))skim=24;
            }
          }
          for(const s of near){
            const x=intersection(a,b,s.a,s.b);
            if(x<0){
              ix++;
              if(s.u!==e.u&&s.u!==e.v&&s.v!==e.u&&s.v!==e.v)unrelated++;
            }else over+=x;
            if(spaceTips&&!hits){
              crowd=Math.max(crowd,approach(a,k===1&&e.startHead,s.a,s.b,x<0),
                approach(b,k===path.length-1&&e.endHead,s.a,s.b,x<0),
                approach(s.a,s.start,a,b,x<0),approach(s.b,s.end,a,b,x<0));
            }
          }
          length+=dist(a,b);
        }
        const bends=path.length-2,lead=bends?Math.max(0,24-dist(path[0],path[1]))+Math.max(0,24-dist(path.at(-2),path.at(-1))):0;
        let label=null,ink=null,arms=null,pressure=crowd+skim;
        if(spaceTips&&!bends&&!hits){
          ink=inkPath(path,e,source,target,tick);
          pressure+=shaftPressure(e,ink,source,target);
        }
        let score=length+(e.strength?103:68)*bends+168*ix+2.3*over+3.2*lead+pressure;
        if(bestGeom&&!bestGeom.hits&&(hits||!ledger&&score>=bestScore-1e-6))return;
        if(checkInk&&!hits){
          if(!ink)ink=inkPath(path,e,source,target,tick);
          if(e.label){
            label=captionBounds(e,path,ink);
            if(!label)hits++;
            else{
              const near=inkTraces.query(bounds(label,CLEAR)),walls=blocks.query(bounds(label,5));
              tick(near.length+walls.length+1);
              for(const r of walls)if(intBox(r,label,CLEAR+5+inkExtra(r))){
                hits++;if(r.caption)entangled=true;break;
              }
              if(!hits&&near.some(t=>crossesBox(t.a,t.b,label,CLEAR+t.extra))){hits++;entangled=true;}
            }
          }
          if(!hits){
            const blocked=(a,b)=>{
              const near=blocks.query(pointBounds(a,b,extra));tick(1+near.length);
              return near.some(r=>r!==source&&r!==target&&crossesBox(a,b,r,CLEAR+extra+inkExtra(r)));
            };
            arms=headArms(e,path,ink);
            if(arms.some(([a,b])=>blocked(a,b)||label&&crossesBox(a,b,label,7.5+e.strokeWidth/2+e.roughness)))hits++;
            if(!hits&&e.rounded&&path.length>2){
              for(let k=1;k<ink.length;k++)if(blocked(ink[k-1],ink[k])){
                if(rescue&&!supported&&path.length<=12&&curvedFallback.length<8)curvedFallback.push(path);
                hits++;break;
              }
            }
          }
        }
        if(ledger){
          if(hits)return;
          const wire=original?ledger.line(e,path,ink,arms,label):ledger.active.get(e);
          const grade=ledger.assess(wire,pivot||original,length,pressure,chan);
          if(!grade||pivot&&(grade.crashes||path.length!==4))return;
          if(!original)original=grade;
          score=grade.score;
          if(score<bestScore-1e-6)proposed=grade;
        }
        if(!bestGeom||hits<bestGeom.hits||(hits===bestGeom.hits&&score<bestScore-1e-6)){
          best=path;bestScore=score;bestGeom={hits,ix,unrelated,over,length,bends,label,ink,arms,pressure};
        }
      };
      const chan=channelMap.get(Math.min(e.u,e.v)+":"+Math.max(e.u,e.v));
      if(ledger){
        const path=prior.get(e.id).points;
        measure(path,true);
        if(original&&!self&&!e.startPort&&!e.endPort&&e.bundle===1&&path.length<=10&&(!e.rounded||path.length===2)){
          refineTerminals(e,source,target,original,measure,blocks,tick,chan);
          // Leave room for the rest of the terminal pass. Small selections
          // receive a smaller total allowance than whole maps do.
          if(proposed.crashes&&proposed.w.path.length===4&&e.label&&e.label.position==null&&
            !e.rounded&&!chan&&tick.remaining()>Math.min(60000,20000+400*edges.length))
            pivotCaption(source,target,proposed,measure);
          if(proposed!==original)ledger.save(proposed.w);
        }
      }else{
        const radial=chan?.radial&&!self&&!e.startPort&&!e.endPort&&e.bundle===1;
        // The polar layout already orders a fan around its true perimeter.
        // Sliding a single spoke for prettier tips can invert that order.
        if(radial)measure(ray(source,target));
        else if(chan&&!chan.radial&&!e.startPort&&!e.endPort){
          const src=p[chan.u],dst=p[chan.v],f=chan.side,t=opposite(f),
            a=sidePort(src,f,chan.lane,null),b=sidePort(dst,t,0,null),axis=f%2,run=Math.max(0,Math.abs(b[axis]-a[axis])),
            lead=Math.max(margin,Math.min(28,run*.40)),s=stub(src,a,f,lead),g=stub(dst,b,t,lead),
            fan=[a,s,g,b],straight=[a,b];
          // A two-point native arrow draws its head at full scale; never introduce
          // tiny rounded hooks when the direct line is already safe and legible.
          measure(chan.u===e.u?straight:straight.reverse());
          measure(chan.u===e.u?fan:fan.reverse());
        }
        const cleanRun=()=>bestGeom&&!bestGeom.hits&&!bestGeom.ix&&bestGeom.over<.01&&bestGeom.pressure<4;
        const clearFan=chan&&bestGeom&&!bestGeom.hits&&!bestGeom.ix&&bestGeom.over<.01&&
          (radial||bestGeom.pressure<4)&&(!e.label||!bestGeom.bends);
        if(!self&&!clearFan){
          // One center-to-center ray, clipped to the actual ellipse/diamond/box.
          // Parallel links get physically distinct ports rather than painting the
          // same line twice. Source and target are never swapped.
          if(e.bundle===1){
            const sa=e.startPort?fromPort(source,e.startPort):sCtr,ta=e.endPort?fromPort(target,e.endPort):tCtr;
            measure([e.startPort?sa:outline(source,ta[0]-sCtr[0],ta[1]-sCtr[1]),e.endPort?ta:outline(target,sa[0]-tCtr[0],sa[1]-tCtr[1])]);
          }else measure([sidePort(source,facing,e.slots[0][facing],e.startPort),sidePort(target,opposite(facing),e.slots[1][opposite(facing)],e.endPort)]);
        }
        if((e.strength||e.label)&&!(radial&&clearFan)&&!self&&!e.startPort&&!e.endPort&&e.bundle===1){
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
        if(!self&&!clearFan&&!cleanRun()){
          // A wide label has many possible legal straight connections. Try
          // sliding its port before inventing a corner. Existing inside ports
          // are immutable. Distinct parallel edges cannot share an identical ray.
          for(const l of [0,-.42,.42])for(const r of [0,-.42,.42]){
            const v=sidePort(source,facing,clip(e.slots[0][facing]+l*.7,-.65,.65),e.startPort);
            const w=sidePort(target,opposite(facing),clip(e.slots[1][opposite(facing)]+r*.7,-.65,.65),e.endPort);
            measure([v,w]);
            if(cleanRun())break;
          }
          if((e.strength||e.label)&&!cleanRun()){
            // A merely diagonal pair may expose two usable sets of faces.
            // Try the far sides of both intervals before paying for a bend.
            for(const s of [facing,facing%2?(dx>0?0:2):(dy>0?1:3)]){
              const axis=s%2,span=n=>axis?n.height:n.width;
              if(Math.abs(tCtr[axis]-sCtr[axis])<=(span(source)+span(target))/2)continue;
              for(const u of e.startPort?[0]:[-.66,.66,0])for(const v of e.endPort?[0]:[-.66,.66,0]){
                measure([sidePort(source,s,u,e.startPort),sidePort(target,opposite(s),v,e.endPort)]);
              }
              if(cleanRun())break;
            }
            if(!cleanRun()&&(!bestGeom||bestGeom.hits||bestGeom.ix||bestGeom.pressure>=16)){
              // Diagonal links can also leave the top and arrive on the
              // side. This often moves a crossing off the tip of a sibling.
              const h=dx>=0?0:2,v=dy>=0?1:3;
              for(const [s,t] of [[h,opposite(v)],[v,opposite(h)]]){
                for(const u of e.startPort?[0]:[0,-.6,.6])for(const w of e.endPort?[0]:[0,-.6,.6]){
                  measure([sidePort(source,s,u,e.startPort),sidePort(target,t,w,e.endPort)]);
                }
                if(cleanRun())break;
              }
            }
          }
          if(e.bundle===1&&(!bestGeom||bestGeom.hits)&&edges.length<=210){
            // Short visibility detours: try one corner of a blocking box before
            // falling back to a multi-elbow orthogonal corridor.
            const blocked=blocks.query(pointBounds(sCtr,tCtr,CLEAR)).filter(b=>b!==source&&b!==target&&crossesBox(sCtr,tCtr,b,CLEAR));
            for(const q of blocked.slice(0,4))for(const x of [q.x-CLEAR-6,q.x+q.width+CLEAR+6])for(const y of [q.y-CLEAR-6,q.y+q.height+CLEAR+6]){
              const v=e.startPort?fromPort(source,e.startPort):outline(source,x-sCtr[0],y-sCtr[1]),w=e.endPort?fromPort(target,e.endPort):outline(target,x-tCtr[0],y-tCtr[1]);
              measure([v,[x,y],w]);
            }
            if(checkInk&&(!bestGeom||bestGeom.hits)){
              for(const q of blocked.slice(0,3))for(const axis of [facing%2,1-facing%2]){
                const floor=axis?q.y:q.x,ceil=floor+(axis?q.height:q.width),
                  side=axis?q.x:q.y,extent=axis?q.width:q.height,near=CLEAR+extra+inkExtra(q)+7,
                  space=near+(axis?e.label?.width??0:e.label?.height??0)/2;
                for(const offset of [side-space,side+extent+space]){
                  const pt=k=>axis?[offset,k]:[k,offset];
                  const [a,b]=sCtr[axis]<tCtr[axis]?[pt(floor-near),pt(ceil+near)]:[pt(ceil+near),pt(floor-near)];
                  measure([e.startPort?fromPort(source,e.startPort):outline(source,a[0]-sCtr[0],a[1]-sCtr[1]),
                    a,b,e.endPort?fromPort(target,e.endPort):outline(target,b[0]-tCtr[0],b[1]-tCtr[1])]);
                }
              }
            }
          }
        }
        if(e.label&&(self||!bestGeom||bestGeom.hits||bestGeom.ix||bestGeom.over>.01)){
          captionDetours(e,source,target,facing,blocks,inkTraces,tick,measure);
          if(rescue&&!self&&(!bestGeom||bestGeom.hits))outsideCaption(e,source,target,facing,measure);
        }
        // A short U between consecutive fan slots can look like a resize
        // handle, especially when the native self-arrow tip snaps to the
        // outline. Give its return leg room and prefer faces away from the
        // other links, including ones that have not yet been routed.
        let clearLoop=false;
        if(self&&!e.label&&!e.startPort&&!e.endPort){
          let faces=loopFaces.get(e.u);
          if(!faces){
            const load=[0,0,0,0],span=clip(.36*Math.max(source.width,source.height),34,48);
            tick(ns[e.u].adj.size+1);
            for(const j of ns[e.u].adj.keys()){
              const [x,y]=center(p[j]),u=x-sCtr[0],v=y-sCtr[1];
              load[Math.abs(u)>=Math.abs(v)?(u>=0?0:2):(v>=0?1:3)]++;
            }
            faces=[1,3,0,2].map(side=>{
              const size=side%2?source.width:source.height,width=Math.min(.56*size,span);
              return {side,width,lane:width/size};
            }).sort((a,b)=>load[a.side]-load[b.side]||b.width-a.width);
            loopFaces.set(e.u,faces);
          }
          loop:for(const depth of [42,34])for(const {side,lane} of faces){
            const u=sidePort(source,side,-lane,null),v=sidePort(source,side,lane,null);
            measure([u,stub(source,u,side,depth),stub(source,v,side,depth),v]);
            if(cleanRun()){clearLoop=true;break loop;}
          }
        }
        if(!clearFan&&!clearLoop&&(self||!bestGeom||bestGeom.hits||bestGeom.ix||bestGeom.over>.01)){
          const opts=self?[[0,0],[1,1],[2,2],[3,3],[0,3],[1,0],[2,1],[3,2],[0,1],[2,3]]:
            [[facing,opposite(facing)],[(facing+1)%4,(facing+1)%4],[(facing+3)%4,(facing+3)%4],
             [facing,(facing+1)%4],[(facing+1)%4,opposite(facing)],[facing,(facing+3)%4],[(facing+3)%4,opposite(facing)]];
          const ports=[];
          for(const [s,t] of opts){
            const start=sidePort(source,s,e.slots[0][s],e.startPort),end=sidePort(target,t,e.slots[1][t],e.endPort);
            const lead=(n,pt,face)=>{
              const short=margin+inkExtra(n),long=stub(n,pt,face,Math.max(short,self?34:27));
              const near=blocks.query(pointBounds(pt,long,extra));tick(near.length+1);
              return near.some(r=>r!==n&&crossesBox(pt,long,r,CLEAR+extra+inkExtra(r)))?stub(n,pt,face,short):long;
            };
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
            for(const path of curvedFallback){
              supportCurve(path,measure);
              if(bestGeom&&!bestGeom.hits)break;
            }
          }
          if(!bestGeom||bestGeom.hits){
            // Orthogonal visibility-grid A* for walls requiring several turns.
            // Try a few port pairs. Exposed corner tracks are sorted deterministically.
            const candidates=ports.slice(0,busy?3:6);
            const tryGrid=(wide,offset=null)=>{for(const o of candidates){
              stats.gridSearches++;const way=findDetour(o.a,o.b,blocks,tick,wide,extra,offset);
              if(way){
                const path=[o.start,...way,o.end];
                measure(path);
                if((offset||wide)&&e.rounded&&(!bestGeom||bestGeom.hits))supportCurve(path,measure);
              }
              if(bestGeom&&!bestGeom.hits)break;
            }};
            tryGrid(false);
            if(rescue&&checkInk&&(!bestGeom||bestGeom.hits)){
              // A tight shortest polyline may put its text in a narrow neck or
              // bow the smooth curve into the wall. Add wider visibility tracks.
              if(e.rounded)tryGrid(false,[5,5]);
            }
            if(rescue&&checkInk&&(!bestGeom||bestGeom.hits)){
              tryGrid(false,[16+(e.label?.width??0)/2,16+(e.label?.height??0)/2]);
            }
            // Only a real routing failure gets a broader visibility grid. Do
            // not change routes that already work, speculative placement scores,
            // or the optional reverse-order refinement. All attempts share tick.
            if(rescue&&(!bestGeom||bestGeom.hits))tryGrid(true);
          }
        }
        if(spaceTips&&bestGeom&&!bestGeom.hits&&bestGeom.pressure>=16&&best.length>3&&best.length<=8){
          // In a narrow aisle, keep the original pair of faces and slide
          // an existing elbow track before adding yet another bend.
          const line=best;
          for(let i=1;i<line.length-2;i++){
            const axis=line[i][0]===line[i+1][0]?0:line[i][1]===line[i+1][1]?1:-1;
            if(axis<0)continue;
            for(const delta of [-9,9,-18,18]){
              const path=line.map(p=>p.slice());
              path[i][axis]+=delta;path[i+1][axis]+=delta;
              measure(path);
            }
          }
        }
      }
      // If no safe route was found within the explicit search bound, never apply
      // a partial scene with a connector running through someone else's drawing.
      if(!bestGeom||bestGeom.hits){
        // A previous detour can consume the last usable caption pocket.
        // Rebuild at most twice with the stranded edge first, sharing the
        // same click budget. Never change a successful drawing's order.
        if(rescue&&entangled&&right.size&&priority.length<2&&!priority.includes(e.id)&&tick.remaining()>50000){
          return routeGraph(ns,edges,p,obs,tick,channelMap,reverseOrder,visible,true,[...priority,e.id]);
        }
        fail("no-clear-route",e);
      }
      stats.emphasisLength+=((e.strength??1)-1)*bestGeom.length;stats.bentRoutes+=Number(bestGeom.bends>0);
      stats.crossings+=bestGeom.ix;stats.overlapLength+=bestGeom.over;stats.lineLength+=bestGeom.length;stats.bends+=bestGeom.bends;
      stats.unrelatedCrossings+=bestGeom.unrelated;
      stats.routePressure+=bestGeom.pressure;
      for(let i=1;i<best.length;i++)traces.insert({a:best[i-1],b:best[i],u:e.u,v:e.v,
        start:i===1&&e.startHead,end:i===best.length-1&&e.endHead},pointBounds(best[i-1],best[i]));
      if(inkTraces){
        const {ink,label,arms}=bestGeom;
        if(label)blocks.insert(label,bounds(label,CLEAR+inkExtra(label)));
        const add=(a,b)=>inkTraces.insert({a,b,extra},pointBounds(a,b,extra));
        for(let i=1;i<ink.length;i++)add(ink[i-1],ink[i]);
        for(const [a,b] of arms)add(a,b);
      }
      right.set(e.id,{id:e.id,points:best.map(a=>a.map(x=>Object.is(x,-0)?0:x))});
    }
    for(const e of edges)routed.push(right.get(e.id));
    stats.overlapLength=snap(stats.overlapLength);stats.lineLength=snap(stats.lineLength);
    return {routed,stats,order:right};
  }
  function findDetour(start,goal,blocks,tick,wide,extra,offset){
    for(const margin of wide?[1800]:[90,420]){
      const region=pointBounds(start,goal,margin),near=blocks.query(region),cen=[(start[0]+goal[0])/2,(start[1]+goal[1])/2];
      near.sort((a,b)=>dist(center(a),cen)-dist(center(b),cen)||a.x-b.x||a.y-b.y);
      const cap=wide?90:margin===90?15:26;
      let subset=near.slice(0,cap);
      // A long inter-cluster link has different walls at either end. A
      // midpoint-only sample can leave it no way out of its own cluster.
      if(near.length>cap&&dist(start,goal)>850){
        const closest=p=>blocks.query(pointBounds(p,p,480))
          .sort((a,b)=>dist(center(a),p)-dist(center(b),p)||a.x-b.x||a.y-b.y).slice(0,cap>>2);
        subset=[...new Set([...closest(start),...closest(goal),...subset])].slice(0,cap);
        tick(near.length+1);
      }
      const xs=new Set([start[0],goal[0],region[0],region[2]]),ys=new Set([start[1],goal[1],region[1],region[3]]);
      for(const r of subset){const sep=CLEAR+extra+inkExtra(r)+.22,u=sep+(offset?.[0]||0),v=sep+(offset?.[1]||0);
        xs.add(r.x-u);xs.add(r.x+r.width+u);ys.add(r.y-v);ys.add(r.y+r.height+v);}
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
          if(safe==null){const u=[X[x],Y[y]],v=[X[a],Y[b]],walls=blocks.query(pointBounds(u,v,extra));tick(1+walls.length);
            safe=!walls.some(r=>crossesBox(u,v,r,CLEAR+extra+inkExtra(r)));checked.set(key,safe);}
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
    const limit=workLimit(input);let work=0;const tick=n=>{if(n>limit-work){work=limit;fail("work-limit");}work+=n;};tick.remaining=()=>limit-work;
    try{
      const {ns,edges,obstacles}=parse(input),p=ns.map(n=>at(n,n.x,n.y)),{routed,stats}=routeGraph(ns,edges,p,obstacles,tick,new Map(),false,null,true);
      return {ok:true,positions:p.map(asOutput),routes:routed,metrics:{...stats,work},warnings:[]};
    }catch(e){if(!e.organizeReason)throw e;return {ok:false,reason:e.organizeReason,positions:[],routes:[],metrics:{work},warnings:[]};}
  }
  // A straight hand layout can have short spans where the native text mask
  // would hide the tip. Before rebuilding the map, try to lengthen only the
  // affected arrows. Prefer moving a peripheral note, never the main hub.
  function reopenCaptions(ns,edges,p,orig,hub,tick){
    const bent=orig&&new Set(orig.routed.filter(w=>w.points.length>2).map(w=>w.id));
    const moved=new Set(),rank=i=>ns[i].weight+2*ns[i].degree;
    for(const e of edges)if(e.label&&e.u!==e.v&&!e.startPort&&!e.endPort&&(!bent||bent.has(e.id))){
      const {u,v}=e,a=p[u],b=p[v],x=center(a),y=center(b),d=dist(x,y);
      if(d<EPS)continue;
      const dx=(y[0]-x[0])/d,dy=(y[1]-x[1])/d;
      const shift=(g,f)=>f?at(g,snap(g.x+dx*f),snap(g.y+dy*f)):g;
      const fits=z=>{
        tick(1);
        const pts=ray(a,z),ink=inkPath(pts,e,a,z,tick),lab=caption(e,pts,ink);
        return lab&&!headArms(e,pts,ink).some(([s,t])=>crossesBox(s,t,lab,7.5+e.strokeWidth/2+e.roughness));
      };
      let lo=0,hi=115;
      if(fits(b)||!fits(shift(b,hi)))continue;
      for(let z=0;z<6;z++){
        const mid=.5*(lo+hi);
        if(fits(shift(b,mid)))hi=mid;else lo=mid;
      }
      const shares=rank(u)<rank(v)?[1,0]:[0,1];
      for(const f of [...shares,.5,.3,.7]){
        if(f&&u===hub||f<1&&v===hub)continue;
        const na=shift(a,-(hi+5)*f),nb=shift(b,(hi+5)*(1-f)),near=14+2*extraClear;
        tick(p.length);
        if(!validRect(na)||!validRect(nb)||p.some((o,j)=>j!==u&&j!==v&&
          (f&&intBox(o,na,near)||f<1&&intBox(o,nb,near))))continue;
        if(f)moved.add(u);if(f<1)moved.add(v);
        p[u]=na;p[v]=nb;break;
      }
    }
    return moved.size>0&&moved.size<=Math.ceil(ns.length*.165);
  }
  // Re-layout is destructive to a reader's mental map. Compare the existing
  // arrangement only when there is enough clearance and it already looks like
  // a compact, essentially planar straight-line drawing. Scrambles, distant
  // titles and dense annotations must not qualify by accident. This candidate
  // cannot displace a cleaner computed drawing merely to save wire or motion.
  function readableOriginal(ns,edges,obs,placed,drawn,tick,component){
    const hub=component?.hub;
    if(ns.length<6||!edges.length||tick.remaining()<30000||
      !placed.some((p,i)=>p.x!==ns[i].x||p.y!==ns[i].y))return null;
    const positions=ns.map(n=>at(n,n.x,n.y)),index=new Index(),art=new Index(),gap=14+2*extraClear;
    for(const o of obs)art.insert(o,bounds(o));
    let changes=0,close=0;
    // Repair a handful of colliding boxes rather than dissolving a clean
    // map. Fixed items are inserted first. Larger, more connected topics are
    // then protected from displacement by lower-ranked labels.
    const byRank=ns.slice().sort((a,b)=>Number(b.locked||!b.degree)-Number(a.locked||!a.degree)||b.weight-a.weight||a.i-b.i);
    for(const v of byRank){
      let n=positions[v.i];const walls=index.query(bounds(n,gap)),decorations=art.query(bounds(n));tick(1+walls.length+decorations.length);
      // An existing decoration may intentionally sit closer than a node gutter.
      // Retaining its position is safe if the bodies do not intersect.
      // A few close but disjoint notes are common on hand-drawn maps. Do not
      // turn that local choice into a mandate to reset the whole canvas.
      if(walls.some(o=>intBox(n,o,gap))&&++close>Math.max(1,ns.length*.16))return null;
      if(decorations.some(o=>intBox(n,o))||walls.some(o=>intBox(n,o,2*extraClear))){
        if(!drawn||++changes>Math.max(1,Math.floor(ns.length*.05))||v.locked||!v.degree||tick.remaining()<100000)return null;
        const target=[n.x,n.y],xy=freeLocation(v,target,index,art,tick);
        if(dist(target,xy)>Math.max(n.width,n.height)||!validRect(at(v,...xy)))return null;
        n=positions[v.i]=at(v,...xy);
      }
      index.insert(n,bounds(n));
    }
    const allowance=Math.min(Math.max(65000,edges.length*160),tick.remaining()>>2);let spent=0;
    const probe=n=>{if((spent+=n)>allowance)fail("probe-limit");tick(n);};
    const reroute=links=>routeGraph(ns,links,positions,obs,probe,new Map());
    let orig;
    try{
      try{orig=reroute(edges);}
      catch(e){if(e.organizeReason!=="no-clear-route")throw e;}
      if(!orig||orig.stats.bends>Math.floor(edges.length/30)){
        if(!drawn||hub==null||changes||obs.length||edges.length>240||!edges.some(e=>e.label)||
          ns.some(n=>!n.degree||n.locked||n.externalDegree))return null;
        // Only a clean original skeleton qualifies. Removing captions is
        // diagnostic only: this drawing can never be returned to the caller.
        const plain=reroute(edges.map(e=>({...e,label:null}))).stats;
        if(plain.unrelatedCrossings||plain.bends||plain.overlapLength>.1||plain.crossings>1)return null;
        if(!reopenCaptions(ns,edges,positions,orig,hub,probe))return null;
        orig=reroute(edges);
        if(orig.stats.unrelatedCrossings)return null;
      }
    }catch(e){if(["probe-limit","no-clear-route"].includes(e.organizeReason))return null;throw e;}
    const r=orig.stats;
    // No replacement was safely routable. Retain only an already perfect,
    // untouched embedding: every link direct, no crossings or shared tracks.
    if(!drawn)return !r.bends&&!r.crossings&&r.overlapLength<=.1?{positions,orig}:null;
    if(compactEnough(ns,edges,orig,drawn.stats))return {positions,orig};
    return !changes&&!obs.length?compactOriginal(ns,component,positions,placed,orig,drawn,tick):null;
  }
  // A clean, spread-out drawing can be too large to retain, but still be
  // a better starting point than a compact proposal that has crossings.
  // Contract each axis about the hub using the median ratio of preferred
  // span to actual span. One long cross-link cannot determine the squeeze.
  function compactOriginal(ns,c,p,placed,orig,drawn,tick){
    const a=orig.stats,b=drawn.stats;
    if(!c||!b.unrelatedCrossings||a.crossings||a.bends||a.overlapLength>.1||
      ns.length>320||c.edges.length>2*ns.length||tick.remaining()<950000||
      ns.some(n=>n.locked||n.externalDegree||!n.degree||p[n.i].x!==n.x||p[n.i].y!==n.y)||
      c.edges.some(e=>e.startPort||e.endPort||e.u===e.v))return null;
    const origin=center(p[c.hub]),ratios=[[],[]];
    for(const n of ns)for(const [k,e] of n.adj)if(n.i<k){
      const m=ns[k],x=Math.abs(n.x-m.x+(n.width-m.width)/2),y=Math.abs(n.y-m.y+(n.height-m.height)/2);
      const w=(n.width+m.width)/2+.84*e.gx,h=(n.height+m.height)/2+.84*e.gy;
      if(x*h>y*w)ratios[0].push(w/x);else ratios[1].push(h/y);
    }
    const scale=ratios.map(v=>v.length?clip(median(v),.1,1):1);
    if(Math.min(...scale)>.84)return null;
    const q=p.map((n,i)=>{
      if(i===c.hub)return n;
      const [x,y]=center(n),[u,v]=origin;
      return at(n,u+(x-u)*scale[0]-n.width/2,v+(y-v)*scale[1]-n.height/2);
    });
    const order=c.members.filter(k=>k!==c.hub).sort((i,j)=>c.depths[i]-c.depths[j]||c.rank(i,j));
    const frame=(boxes,aspect=1.5)=>Math.max((Math.max(...boxes.map(n=>n.x+n.width))-Math.min(...boxes.map(n=>n.x)))/aspect,
      Math.max(...boxes.map(n=>n.y+n.height))-Math.min(...boxes.map(n=>n.y)));
    let budget=Math.min(450000,tick.remaining()>>2);
    const check=n=>{if((budget-=n)<0)fail("probe-limit");tick(n);};
    check.remaining=()=>budget;
    const ordinary=attempt(q,false);
    if(ordinary||b.unrelatedCrossings<2||c.edges.length<30||Math.min(...scale)>.4||
      a.lineLength<1.8*b.lineLength)return ordinary;
    const area=boxes=>(Math.max(...boxes.map(n=>n.x+n.width))-Math.min(...boxes.map(n=>n.x)))*
      (Math.max(...boxes.map(n=>n.y+n.height))-Math.min(...boxes.map(n=>n.y)));
    if(area(p)<2*area(placed))return null;
    // Only the very sparse, perfectly straight inputs get the more
    // expensive projection. Start with a wide frame, loosen the gutters
    // if a caption loses its lane, then retry without changing the aspect.
    budget=Math.min(520000,tick.remaining()>>2);
    for(const scale of [[.32,.24,.84],[.4,.32,1],[.34,.34,1]]){
      if(budget<50000)break;
      const candidate=attempt(scale,true);
      if(candidate)return candidate;
    }
    return null;
    function attempt(seed,projected){
      try{
        const v=projected?squeezeEmbedding(ns,c,p,seed,check):settle(c,ns,seed,new Index(),order,check,true);
        if(!v||frame(v)>Math.min(.86*frame(p),1.15*frame(placed))||frame(v,1)>1.2*frame(placed,1))return null;
        const [hx,hy]=origin,index=new Index(),gap=NODE_GAP-11;
        for(let i=0;i<v.length;i++){
          const [x,y]=center(p[i]),[nx,ny]=center(v[i]);
          if(!validRect(v[i])||(x-hx)*(nx-hx)+(y-hy)*(ny-hy)<-EPS)return null;
          if(projected){
            const hits=index.query(bounds(v[i],gap));check(1+hits.length);
            if(hits.some(o=>intBox(v[i],o,gap)))return null;
            index.insert(v[i],bounds(v[i]));
          }
        }
        const candidate=routeGraph(ns,c.edges,v,[],check,new Map()),r=candidate.stats;
        const limit=projected?1.26:1.1;
        if(r.crossings||r.bends||r.overlapLength>.1||r.lineLength>Math.min(.8*a.lineLength,limit*b.lineLength)||
          r.emphasisLength>Math.min(.9*a.emphasisLength,limit*b.emphasisLength)+EPS||
          !compactEnough(ns,c.edges,candidate,b))return null;
        return {positions:v,orig:candidate,compacted:true};
      }catch(e){if(["probe-limit","no-clear-route"].includes(e.organizeReason))return null;throw e;}
    }
  }
  // An affine squeeze preserves the angular order of straight fans. Unlike
  // free springs, these projected springs remember each link's long axis and
  // the side of each ray on which intervening bodies started. The ends move
  // with the blockers: fixing every hub during projection can pin a tall fan
  // against itself. Translate the finished drawing back onto the exact hub.
  function squeezeEmbedding(ns,c,p,[sx,sy,gutter],tick){
    const n=p.length,original=p.map(center),x=original.map(a=>a[0]*sx),y=original.map(a=>a[1]*sy),
      inv=ns.map(o=>1/(1+.08*Math.max(0,o.weight))),boxes=p.map(o=>({...o})),pad=CLEAR+(gutter<1?11:17);
    const springs=c.edges.map(e=>{
      const i=e.u,j=e.v,dx=original[j][0]-original[i][0],dy=original[j][1]-original[i][1];
      const w=(p[i].width+p[j].width)/2+gutter*e.gx,h=(p[i].height+p[j].height)/2+gutter*e.gy;
      const across=Math.abs(dx)*h>Math.abs(dy)*w;
      return {i,j,e,main:across?x:y,alt:across?y:x,target:across?Math.sign(dx)*w:Math.sign(dy)*h,
        aligned:Math.abs(across?dy:dx)<1};
    });
    const shift=(val,i,j,step)=>{
      const d=step/(inv[i]+inv[j]);
      val[i]+=d*inv[i];val[j]-=d*inv[j];
    };
    for(let pass=0;pass<108;pass++){
      // Stop pulling first, then release ray constraints. The final passes
      // belong solely to body clearance. Actual routing is verified later.
      const phase=pass/95,pull=.3*Math.max(0,1-phase/.72),finish=pass>=96,gap=NODE_GAP+(finish?0:gutter<1?6:10);
      if(pull)for(const {i,j,e,main,alt,target,aligned} of springs){
        const delta=main[j]-main[i]-target;
        shift(main,i,j,clip(delta*(delta*target<0?.78:pull*Math.sqrt(e.strength)),-70,70));
        if(!aligned)shift(alt,i,j,(alt[j]-alt[i])*pull*.5);
      }
      if(!finish)for(const {i,j,e,main,target} of springs)if(e.label){
        const delta=main[j]-main[i]-target;
        if(delta*target<0)shift(main,i,j,delta*.92);
      }
      const idx=new Index();
      for(let i=0;i<n;i++){
        const a=boxes[i];a.x=x[i]-a.width/2;a.y=y[i]-a.height/2;
        idx.insert(i,bounds(a,pad));
      }
      tick(n+(finish?0:c.edges.length));
      if(!finish)for(const {e,i,j} of springs){
        const dx=x[j]-x[i],dy=y[j]-y[i],r=Math.hypot(dx,dy);if(r<EPS)continue;
        const ux=-dy/r,uy=dx/r,near=idx.query(pointBounds([x[i],y[i]],[x[j],y[j]],pad));
        tick(near.length);
        for(const k of near){
          if(k===i||k===j)continue;
          const ax=x[k]-x[i],ay=y[k]-y[i],t=(ax*dx+ay*dy)/(r*r);
          if(t<0||t>1)continue;
          const a=original[i],b=original[j],q=original[k];
          const side=Math.sign((b[0]-a[0])*(q[1]-a[1])-(b[1]-a[1])*(q[0]-a[0]))||Math.sign(ax*ux+ay*uy)||1;
          const cap=e.label&&Math.abs(t-(e.label.position??.5))<.25?e.label:null;
          const delta=((p[k].width+(cap?.width||0))/2+pad)*Math.abs(ux)+
            ((p[k].height+(cap?.height||0))/2+pad)*Math.abs(uy)-side*(ax*ux+ay*uy);
          if(delta<=0)continue;
          const d=side*Math.min(160,delta)*.85/(inv[k]+inv[i]*(1-t)**2+inv[j]*t*t);
          x[k]+=ux*d*inv[k];y[k]+=uy*d*inv[k];
          x[i]-=ux*d*inv[i]*(1-t);y[i]-=uy*d*inv[i]*(1-t);
          x[j]-=ux*d*inv[j]*t;y[j]-=uy*d*inv[j]*t;
        }
      }
      let worst=0;
      for(let i=0;i<n;i++){
        const a=boxes[i],hits=idx.query(bounds(a,gap));tick(hits.length);
        for(const j of hits){
          if(i>=j)continue;
          const b=boxes[j],dx=x[j]-x[i],dy=y[j]-y[i],rx=(a.width+b.width)/2+gap,ry=(a.height+b.height)/2+gap;
          if(Math.abs(dx)>=rx||Math.abs(dy)>=ry)continue;
          const bx=rx-Math.abs(dx),by=ry-Math.abs(dy),sx=original[j][0]-original[i][0],sy=original[j][1]-original[i][1];
          worst=Math.max(worst,Math.min(bx,by));
          if(bx<by)shift(x,i,j,dx-Math.sign(phase>.72?dx||1:sx||dx||1)*rx);
          else shift(y,i,j,dy-Math.sign(phase>.72?dy||1:sy||dy||1)*ry);
        }
      }
      if(finish&&worst<1)break;
    }
    const h=c.hub;
    return p.map((o,i)=>i===h?o:at(o,snap(original[h][0]+x[i]-x[h]-o.width/2),snap(original[h][1]+y[i]-y[h]-o.height/2)));
  }
  function compactEnough(ns,edges,orig,b){
    const r=orig.stats;
    const modest=edges.length>=30&&r.bends<=Math.floor(edges.length/30)&&r.crossings<=Math.floor(edges.length/20);
    if(r.overlapLength>.1||r.bends>Math.floor(edges.length/30)||r.crossings>Math.floor(edges.length/20)||
      (!modest&&(r.crossings>b.crossings||r.bends>b.bends&&r.crossings>=b.crossings))||
      !b.bends&&r.crossings>=b.crossings&&r.lineLength>(modest?1.85:1.25)*b.lineLength||
      r.lineLength>1.9*b.lineLength||r.emphasisLength>(modest?3.15:2.4)*b.emphasisLength+EPS)return false;
    const relative=edges.map((e,i)=>{
      const a=ns[e.u],b=ns[e.v],pts=orig.routed[i].points;
      let length=0;for(let j=1;j<pts.length;j++)length+=dist(pts[j-1],pts[j]);
      return length/Math.max(Math.sqrt(Math.max(a.width,a.height)*Math.max(b.width,b.height)),
        e.label?Math.max(e.gx,e.gy):0);
    }).sort((a,b)=>a-b);
    // Allow occasional long cross-links. A compact, mostly straight backbone
    // matters more to a reader than the single most distant relationship.
    // On an otherwise tangled redraw, allow a wider direct fan if even
    // the emphasized wires would be shorter. Apply the same test on replay.
    if(modest&&!r.crossings&&!r.bends&&b.unrelatedCrossings>=2&&r.overlapLength<=.1&&
      relative.at(-1)<=9&&r.lineLength<=1.26*b.lineLength&&r.emphasisLength<=1.26*b.emphasisLength+EPS){
      const shorter=r.lineLength<=.9*b.lineLength&&r.emphasisLength<=.9*b.emphasisLength+EPS;
      if(relative[Math.floor(relative.length*.9)]<=(shorter?3.5:2.25)&&relative[Math.floor(relative.length*.95)]<=(shorter?4.6:3.1))return true;
    }
    if(relative[Math.floor(relative.length*.9)]>(modest?2.15:1.55)||
      relative[Math.floor(relative.length*.95)]>(modest?3.1:5)||relative.at(-1)>(modest?11:5))return false;
    return true;
  }
  // A large caption or a crowded junction can require more room than a
  // reasonable default gutter. Open *only* its rows and columns: the clamped
  // offsets are monotone, so two movable rectangles can never get closer on
  // either axis. Re-check fixed objects and re-route every wire before use.
  function widenCorridor(ns,comps,p,obs,edge,amount,tick){
    const c=comps.find(t=>t.members.includes(edge.u));if(!c)return null;
    const a=center(p[edge.u]),b=center(p[edge.v]),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],
      limit=mid.map((_,i)=>Math.max(145,c.scale*1.32,Math.min(770,Math.abs(a[i]-b[i])*.65))),
      off=(x,d)=>amount*clip(x-mid[d],-limit[d],limit[d]),
      base=center(p[c.hub]),q=p.slice(),walls=new Index();
    const moving=new Set(c.members.filter(i=>i!==c.hub&&!ns[i].locked));
    for(const o of obs)walls.insert(o,bounds(o));
    for(let i=0;i<p.length;i++)if(!moving.has(i))walls.insert(p[i],bounds(p[i]));
    let changed=false;
    for(const i of moving){
      const old=p[i],[x,y]=center(old),v=at(old,snap(old.x+off(x,0)-off(base[0],0)),snap(old.y+off(y,1)-off(base[1],1)));
      const hits=walls.query(bounds(v,NODE_GAP-.01));tick(hits.length+1);
      if(!validRect(v)||hits.some(o=>intBox(v,o,NODE_GAP-.01)))return null;
      if(old.x!==v.x||old.y!==v.y)changed=true;
      q[i]=v;walls.insert(v,bounds(v));
    }
    return changed?q:null;
  }
  function layoutMindmap(input){
    const limit=workLimit(input);let work=0;const tick=n=>{if(n>limit-work){work=limit;fail("work-limit");}work+=n;};tick.remaining=()=>limit-work;
    try{
      const {ns,edges,obstacles}=parse(input),cs=analyze(ns,edges);let {p,stats,skipped,channelMap,meshTrial}=placeGraph(ns,cs,obstacles,tick,input.packSelected===true);
      for(const b of p)if(!validRect(b))fail("outside-scene");
      // Explicit Select All and an implicit whole-map click should agree.
      // A loose or disconnected selection, in contrast, requested packing.
      const mayRetain=!input.packSelected||!skipped&&cs.length===1;
      let result,retries=0,preserved=null;
      for(;;){
        try{result=routeGraph(ns,edges,p,obstacles,tick,channelMap,false,null,true);break;}
        catch(e){
          const edge=e.organizeEdge,t=edge?.label?.position;
          if(e.organizeReason!=="no-clear-route"||!edge||t===0||t===1)throw e;
          // On large drawings the first adjustment can expose another
          // crowded branch. Reuse the same fixed work allowance.
          const q=retries<(ns.length>512?12:3)&&tick.remaining()>=Math.max(90000,edges.length*260)&&
            widenCorridor(ns,cs,p,obstacles,edge,.48+.24*retries,tick);
          if(q){p=q;retries++;continue;}
          if(mayRetain)preserved=readableOriginal(ns,edges,obstacles,p,null,tick);
          if(!preserved)throw e;
          result=preserved.orig;break;
        }
      }
      // Compare only after normal corridor retries. Keep the incumbent and
      // its exact routes if a trial runs out of room or out of work.
      if(meshTrial&&!preserved&&tick.remaining()>1100000+ns.length*2800){
        const probe=n=>{if(n>probe.remaining())fail("probe-limit");tick(n);};
        probe.remaining=()=>tick.remaining()-limit/3;
        if(probe.remaining()>ns.length*2400)try{
          const trial=meshPatch(cs[0],ns,probe,p,result,meshTrial);
          if(trial){p=trial.v;result=trial.next;stats[0].solver="mesh-patch";}
        }catch(e){if(!["no-clear-route","probe-limit"].includes(e.organizeReason))throw e;}
      }
      if(edges.length<=155&&result.stats.crossings>=4&&work<limit*.72){
        const quality=r=>r.lineLength+r.emphasisLength+230*r.crossings+2*r.overlapLength+86*r.bends+35*r.bentRoutes+.8*(r.routePressure||0);
        try{const alt=routeGraph(ns,edges,p,obstacles,tick,channelMap,true);if(quality(alt.stats)<quality(result.stats)-EPS)result=alt;}
        catch(e){if(!["no-clear-route","work-limit"].includes(e.organizeReason))throw e;}
      }
      if(mayRetain){
        preserved=preserved||readableOriginal(ns,edges,obstacles,p,result,tick,cs.length===1?cs[0]:null);
        if(preserved){
          p=preserved.positions;result=preserved.orig;
          stats=stats.map((c,i)=>{const k=cs[i].hub;
            return {...c,solver:preserved.compacted?"compact-clear-map":"retain-clear-map",hubMoved:Math.hypot(ns[k].x-p[k].x,ns[k].y-p[k].y)>EPS};});
        }
      }
      // Terminal cleanup is optional. Spend only the remaining slice of
      // this click's deterministic work cap, never sacrifice a valid map.
      const allowance=Math.min(900000,20000+edges.length*3000);
      if(result.order&&edges.length>=3&&tick.remaining()>allowance&&
        (result.stats.routePressure>=32||result.stats.crossings||result.stats.bends)){
        let left=allowance;
        const probe=n=>{if(n>left)fail("probe-limit");tick(n);left-=n;};
        probe.remaining=()=>left;
        try{
          const polished=routeGraph(ns,edges,p,obstacles,probe,channelMap,false,null,false,[],result.order);
          polished.stats.gridSearches=result.stats.gridSearches;
          // The trial already checks each obstruction and label. Cap the
          // whole-board cost as well, including crossings of incident edges.
          const before=result.stats,after=polished.stats;
          if(after.lineLength<=before.lineLength*1.02&&after.crossings<=before.crossings&&
            after.unrelatedCrossings<=before.unrelatedCrossings&&after.overlapLength<=before.overlapLength+EPS)result=polished;
        }catch(e){if(!["no-clear-route","probe-limit"].includes(e.organizeReason))throw e;}
      }
      const {routed,stats:lines}=result;
      const warnings=[];if(lines.crossings)warnings.push("some-connectors-cross");if(lines.overlapLength>1)warnings.push("some-connectors-share-a-track");
      return {ok:true,positions:p.map(asOutput),routes:routed,metrics:{...lines,components:stats,isolated:skipped,clearanceRetries:retries,work},warnings};
    }catch(e){
      if(!e.organizeReason)throw e;
      return {ok:false,reason:e.organizeReason,positions:[],routes:[],metrics:{work},warnings:[]};
    }
  }
  return Object.freeze({layoutMindmap,routeFixedMindmap,limits:LIMITS});
});
