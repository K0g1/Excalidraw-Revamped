/* Geometry contracts for native bound arrow text. These tests use no editor or
 * canvas stubs. Actual sketch paths and undo are verified by the browser suite. */
"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const {layoutMindmap:layout,routeFixedMindmap:fixed,limits}=require("../extension/organize-layout.js");
const {through}=require("./acceptance/map-corpus.cjs");
const node=(id,x,y,width=120,height=70,type="rectangle")=>({id,x,y,width,height,type,strokeWidth:2});
const label=(width=90,height=24,position=null)=>({width,height,position});
const edge=(id,source="a",target="b",data={})=>({id,source,target,label:label(),strokeWidth:2,...data});
const pair=x=>[node("a",0,0),node("b",x,0)];
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mix=(a,b,t)=>a.map((v,i)=>(1-t)*v+t*b[i]);
const pad=(b,k)=>({x:b.x-k,y:b.y-k,width:b.width+2*k,height:b.height+2*k});
const disjoint=(a,b)=>a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y;
const clearance=(p,r)=>Math.hypot(Math.max(0,r.x-p[0],p[0]-r.x-r.width),Math.max(0,r.y-p[1],p[1]-r.y-r.height));

// Independent high-resolution cubic flattening, using De Casteljau rather
// than the planner's estimate. Gaps in these pure fixtures are explicit.
function rendered(e,points){
  const p=points.slice(),last=p.length-1;
  if(!e.startPort)p[0]=mix(points[0],points[1],Math.min(1/3,(e.startGap??4)/d(points[0],points[1])));
  if(!e.endPort)p[last]=mix(points[last],points[last-1],Math.min(1/3,(e.endGap??4)/d(points[last],points[last-1])));
  const parts=[];
  for(let i=0;i<last;i++){
    const a=p[i],b=p[i+1],prev=p[i-1]||a,next=p[i+2]||b,part=[a];
    if(e.rounded&&last>1){
      const u=a.map((v,j)=>v+(b[j]-prev[j])/6),v=b.map((w,j)=>w+(a[j]-next[j])/6);
      for(let k=1;k<96;k++){
        const t=k/96,left=mix(a,u,t),middle=mix(u,v,t),right=mix(v,b,t);
        part.push(mix(mix(left,middle,t),mix(middle,right,t),t));
      }
    }
    part.push(b);parts.push(part);
  }
  const segments=parts.map(part=>part.slice(1).map((b,i)=>[part[i],b]));
  const path=segments.flat();
  if(!e.label)return {e,p,path};
  const {width,height,position}=e.label;
  const i=p.length>>1,route=position==null?segments[i-1]:path;
  let center=p[i];
  if(position!=null||p.length%2===0){
    let left=route.reduce((sum,s)=>sum+d(...s),0)*(position??.5);
    for(const [a,b] of route){
      const length=d(a,b);
      if(length>=left){center=mix(a,b,left/length);break;}
      left-=length;
    }
  }
  return {e,p,path,mask:pad({x:center[0]-width/2,y:center[1]-height/2,width,height},5)};
}
function check(input,run=fixed){
  const before=structuredClone(input),r=run(input);
  assert.ok(r.ok,r.reason);assert.ok(r.metrics.work<=limits.work);
  assert.deepEqual(input,before);
  assert.equal(r.routes.length,input.edges.length);
  assert.equal(r.positions.length,input.nodes.length);
  const edges=new Map(input.edges.map(e=>[e.id,e]));
  const drawn=r.routes.map(q=>rendered(edges.get(q.id),q.points));
  const objects=[...r.positions,...(input.obstacles||[])];
  for(const n of input.nodes)if(n.locked||run===fixed){
    const p=r.positions.find(t=>t.id===n.id);
    assert.deepEqual([p.x,p.y,p.width,p.height],[n.x,n.y,n.width,n.height]);
  }
  for(const {mask,e,p} of drawn)if(mask){
    for(const n of objects)assert.ok(disjoint(mask,pad(n,1)),e.id+" covers "+n.id);
    assert.ok(clearance(p[0],mask)>=(e.startHead?25:10),e.id+" hides its tail");
    assert.ok(clearance(p.at(-1),mask)>=(e.endHead===false?10:25),e.id+" hides its head");
    for(const other of drawn)if(e!==other.e){
      if(other.mask)assert.ok(disjoint(mask,other.mask),e.id+" collides with "+other.e.id);
      assert.ok(!other.path.some(([a,b])=>through(a,b,pad(mask,other.e.strokeWidth/2))),e.id+" over "+other.e.id);
    }
  }
  const replay=run({...input,nodes:input.nodes.map(n=>({...n,...r.positions.find(t=>t.id===n.id)})).reverse(),
    edges:input.edges.slice().reverse(),obstacles:input.obstacles?.slice().reverse()});
  assert.equal(replay.ok,true,replay.reason);
  assert.deepEqual(replay.positions,r.positions);assert.deepEqual(replay.routes,r.routes);
  return r;
}

test("clear labelled arrows stay direct, with room for both native markers and a dragged label",()=>{
  for(const position of [null,.3,.5,.72]){
    const r=check({nodes:pair(550),edges:[edge("ab","a","b",{label:label(108,25,position),startGap:15,endGap:3,startHead:true})]});
    assert.equal(r.routes[0].points.length,2);
    assert.equal(r.routes[0].points[0][0],120);
    assert.equal(r.routes[0].points[1][0],550);
  }
});

test("when a caption swallows the wire, Organize makes room while fixed routing finds a shelf",()=>{
  const g={nodes:pair(173),edges:[edge("ab","a","b",{label:label(168,45),rounded:true})]};
  assert.ok(check(g).routes[0].points.length>2);
  const r=check(g,layout);assert.equal(r.routes[0].points.length,2);
  assert.ok(r.positions.some(p=>p.x!==g.nodes.find(n=>n.id===p.id).x||p.y!==0));
});

test("an obstacle beside a clear shaft is still a wall for its off-center label",()=>{
  const g={nodes:pair(590),edges:[edge("caption","a","b",{label:label(90,24,.3),startGap:7,endGap:17})],
    obstacles:[{id:"annotation",x:215,y:14,width:61,height:9}]};
  const r=check(g);
  assert.equal(r.routes[0].points.length,2,"slide the ports before inventing a corner");
  assert.ok(r.routes[0].points.some(p=>p[1]>35));
});

test("a clear centerline cannot hide a marker arm inside a neighboring annotation",()=>{
  const obstacle={id:"note",x:427,y:20,width:10,height:4};
  const e=edge("caption","a","b",{startGap:6,endGap:6,roughness:1});
  const r=check({nodes:pair(460),edges:[e],obstacles:[obstacle]});
  assert.equal(r.routes[0].points.length,2);
  const [a,b]=r.routes[0].points;
  const tip=mix(b,a,6/d(a,b));
  for(const sign of [-1,1]){
    const angle=Math.atan2(a[1]-b[1],a[0]-b[0])+sign*Math.PI/9;
    const arm=[tip[0]+25*Math.cos(angle),tip[1]+25*Math.sin(angle)];
    assert.ok(!through(tip,arm,pad(obstacle,4)),"marker cuts through note");
  }
});

test("an obstructed caption can go around a fixed body instead of through it",()=>{
  const nodes=[node("a",0,0,187,83),node("b",-8,132,203,75)];
  const obstacles=[node("west",-197,42,155,77),node("east",245,-24,170,131),
    node("sw",-266,300,293,77),node("se",231,301,197,74)];
  const e=edge("caption","a","b",{label:label(88,22),startGap:6,endGap:6,roughness:1});
  const r=check({nodes,edges:[e],obstacles});
  assert.ok(r.routes[0].points.length>=4);
});

test("a tight locked hub keeps useful visible shafts on its straight spokes",()=>{
  const nodes=[node("a",0,0,200,200),node("b",238,40),node("c",40,-108),node("d",40,238)]
    .map(n=>({...n,locked:true}));
  const edges=nodes.slice(1).map(n=>edge("link-"+n.id,"a",n.id,{label:null,startGap:6,endGap:6}));
  const r=check({nodes,edges},layout);
  assert.equal(r.metrics.crossings+r.metrics.bends,0);
  for(const {points:[a,b]} of r.routes){
    // The native 6px gaps are normal to the faces, not along the wire.
    const visible=d(a,b)*(38-12)/38;
    assert.ok(visible>=36,"label-free arrow reduced to its tip");
  }
});

test("legacy and dragged labels clear each other and previously committed curved ink",()=>{
  for(const rounded of [false,true])for(const position of [null,.5]){
    const g={nodes:[...pair(360),node("c",180,-200),node("d",180,200)],
      edges:[edge("ab","a","b",{rounded,label:label(90,24,position)}),edge("cd","c","d",{rounded,label:label(90,24,position)})]};
    const r=check(g);
    assert.equal(r.routes.filter(p=>p.points.length===2).length,1);
  }
});

test("the reverse order also protects an unlabelled route crossing a future text box",()=>{
  const nodes=[...pair(460),node("c",230,-112),node("d",230,112)];
  for(const [source,target] of [["a","b"],["b","a"]]){
    check({nodes,edges:[edge("existing","c","d",{label:null}),edge("new",source,target,{label:label(76,27,.5)})]});
  }
});

test("locked elliptical/diamond anchors and inside port fractions survive a wide, curved detour",()=>{
  const nodes=[node("a",-420,-20,170,100,"ellipse"),node("b",140,15,145,93,"diamond")].map(n=>({...n,locked:true}));
  const e=edge("label","b","a",{label:label(185,42,.35),rounded:true,startPort:[.33,.68],endPort:[.63,.41]});
  for(const inkClearance of [0,6,14,24]){
    const r=check({nodes,edges:[e],inkClearance,obstacles:[{id:"sketch",x:-132,y:-42,width:143,height:150}]});
    const pts=r.routes[0].points;
    assert.deepEqual(pts[0],[140+.33*145,15+.68*93]);
    assert.deepEqual(pts.at(-1),[-420+.63*170,-20+.41*100]);
    assert.ok(pts.length>2);
  }
});

test("parallel and antiparallel captions keep separate tracks instead of sharing one arrow",()=>{
  const edges=Array.from({length:6},(_,i)=>edge("p"+i,i%2?"b":"a",i%2?"a":"b",{label:label(90,24,.5),rounded:true}));
  const r=check({nodes:pair(360),edges});
  assert.equal(new Set(r.routes.map(q=>JSON.stringify(q.points))).size,edges.length);
  assert.equal(r.metrics.overlapLength,0);
});

test("a small busy node gives its return arrow a readable face without bending its neighbors",()=>{
  for(const run of [fixed,layout])for(const rounded of [false,true])for(const vertical of [false,true]){
    const nodes=["a","b","c"].map((id,i)=>{
      const offset=[0,-190,190][i];
      return {...node(id,vertical?0:offset,vertical?offset:0,58,54),locked:true};
    });
    const style={label:null,rounded,startGap:6,endGap:6};
    const edges=[edge("loop","a","a",style),edge("in","b","a",style),edge("out","a","c",style)];
    const r=check({nodes,edges},run);
    assert.equal(r.metrics.crossings+r.metrics.overlapLength,0);
    assert.equal(r.metrics.bends,2);
    const q=r.routes.find(t=>t.id==="loop");
    assert.equal(q.points.length,4);
    const {p:[a,b,c,z]}=rendered(edges[0],q.points);
    assert.ok(d(a,b)>=28&&d(z,c)>=28,"short loop legs collapse to a marker");
    assert.ok(d(b,c)>=28&&d(b,c)<=50,"separate the tips without oversized detours");
    assert.equal(a[vertical?0:1],z[vertical?0:1],"keep the line of travel free");
  }
});

test("self-loops retain a compact fallback in a tight aisle and respect inside ports",()=>{
  const nodes=[node("a",0,0,58,54)],style={label:null,startGap:6,endGap:6};
  const obstacles=[node("west",-58,-18,38,90),node("east",78,-18,38,90),
    node("north",-18,-63,94,43),node("south",-15,88,90,30)];
  const e=edge("loop","a","a",style),r=check({nodes,edges:[e],obstacles});
  const points=r.routes[0].points;
  assert.equal(points.length,4);
  assert.ok(points[1][1]>54&&points[1][1]<=79);
  for(const [a,b] of rendered(e,points).path)for(const wall of obstacles)
    assert.ok(!through(a,b,pad(wall,8)));
  const pinned={...e,startPort:[.25,.45],endPort:[.75,.55]};
  const path=check({nodes,edges:[pinned]}).routes[0].points;
  assert.deepEqual(path[0],[58*.25,54*.45]);
  assert.deepEqual(path.at(-1),[58*.75,54*.55]);
});

test("multiple labelled loops stay visible even on a diamond with a dragged label",()=>{
  for(const rounded of [false,true]){
    const nodes=[node("a",0,0,150,65,"diamond")];
    const edges=Array.from({length:4},(_,i)=>edge("loop"+i,"a","a",{rounded,label:label(90,24,.7),startHead:i===3}));
    const r=check({nodes,edges});
    assert.ok(r.routes.every(q=>q.points.length>=4));
  }
});

test("impossible or malformed captions refuse the whole operation without moving fixed artwork",()=>{
  const nodes=[...pair(220),node("c",570,32)],edges=[edge("first"),edge("bad","b","c")];
  for(const run of [fixed,layout])for(const bad of [label(-2),label(45,Infinity),label(82,30,1.1),label(90,24,0),label(90,24,1)]){
    const r=run({nodes,edges:[edges[0],{...edges[1],label:bad}]});
    assert.equal(r.ok,false);assert.deepEqual(r.positions,[]);assert.deepEqual(r.routes,[]);
    assert.ok(r.metrics.work<=limits.work);
  }
  const blocked=fixed({nodes,edges,obstacles:[{id:"sheet",x:-60,y:-60,width:210,height:197}]});
  assert.equal(blocked.reason,"no-clear-route");assert.deepEqual(blocked.routes,[]);
});

test("a connected 1,140-node labelled board routes deterministically on fixed geometry",()=>{
  const nodes=[],edges=[];
  for(let i=0;i<1140;i++){
    const row=Math.floor(i/38),col=row%2?37-i%38:i%38;
    nodes.push({...node("n"+i,col*340,row*280),roughness:i%2});
    if(i)edges.push(edge("e"+i,"n"+(i-1),"n"+i,{startGap:6,endGap:6,rounded:i%3===0,
      label:i%4===0?label(96,24,.5):null,roughness:i%2}));
  }
  const r=fixed({nodes,edges});
  assert.ok(r.ok,r.reason);
  assert.equal(r.routes.length,1139);
  assert.equal(r.metrics.bends+r.metrics.crossings+r.metrics.gridSearches,0);
  assert.ok(r.metrics.work<1e6);
  const again=fixed({nodes:nodes.slice().reverse(),edges:edges.slice().reverse()});
  assert.deepEqual(again.routes,r.routes);
  assert.deepEqual(again.positions,r.positions);
});
