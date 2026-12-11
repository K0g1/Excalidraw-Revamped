"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{performance}=require("node:perf_hooks");
const {layoutMindmap:run,limits}=require("../extension/organize-layout.js");
const rect=(id,x=0,y=0,w=108,h=46,font=19,more={})=>({id,x,y,width:w,height:h,fontSize:font,...more});
const edge=(id,source,target,more={})=>({id,source,target,...more});
const rand=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
function connected(seed,n=18,density=.16,kinds=true){
  const r=rand(seed),ns=Array.from({length:n},(_,i)=>rect("n"+String(i).padStart(3,"0"),Math.round((r()-.5)*320),Math.round((r()-.5)*320),80+Math.round(r()*60),35+Math.round(r()*24),i===0?38:16+Math.round(r()*9),{type:kinds?["rectangle","ellipse","diamond"][i%3]:"rectangle"}));
  const edges=[];function add(i,j){edges.push(edge("e"+String(edges.length).padStart(4,"0"),ns[i].id,ns[j].id));}
  for(let i=1;i<n;i++)add(Math.floor(r()*i),i);
  for(let i=0;i<Math.round(density*n);i++){const a=Math.floor(r()*n),b=Math.floor(r()*n);if(a!==b)add(a,b);}
  return {nodes:ns,edges};
}
const shuffled=(a,seed)=>{const r=rand(seed),out=a.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;};
function replay(g,x){const moved=new Map(x.positions.map(n=>[n.id,n]));return {...g,nodes:g.nodes.map(n=>({...n,...moved.get(n.id)}))};}
function sameGeometry(a,b){assert.equal(b.ok,true,b.reason);assert.deepEqual(b.positions,a.positions);assert.deepEqual(b.routes,a.routes);}
function overlaps(a,b){return a.x<b.x+b.width-1e-5&&a.x+a.width>b.x+1e-5&&a.y<b.y+b.height-1e-5&&a.y+a.height>b.y+1e-5;}
function check(g,x,strict=true){
  assert.equal(x.ok,true,x.reason);assert.equal(x.positions.length,g.nodes.length);assert.equal(x.routes.length,g.edges.length);
  const p=new Map(x.positions.map(a=>[a.id,a])),raw=new Map(g.nodes.map(a=>[a.id,a]));
  for(const n of g.nodes){const b=p.get(n.id);assert.ok(b);assert.ok([b.x,b.y].every(Number.isFinite));assert.equal(b.width,n.width);assert.equal(b.height,n.height);
    if(n.locked){assert.equal(b.x,n.x);assert.equal(b.y,n.y);}}
  for(let i=0;i<x.positions.length;i++)for(let j=i+1;j<x.positions.length;j++){const a=x.positions[i],b=x.positions[j];if(!strict&&raw.get(a.id).locked&&raw.get(b.id).locked)continue;assert.equal(overlaps(a,b),false,"box "+a.id+"/"+b.id);}
  const graph=new Map(g.edges.map(a=>[a.id,a]));
  for(const route of x.routes){
    const e=graph.get(route.id),s=p.get(e.source),t=p.get(e.target),first=route.points[0],last=route.points.at(-1);
    assert.ok(route.points.length>=2);
    function border(v,box,pt,fixed){
      if(fixed){assert.deepEqual(pt,[box.x+box.width*fixed[0],box.y+box.height*fixed[1]]);return;}
      const u=(pt[0]-box.x)*2/box.width-1,w=(pt[1]-box.y)*2/box.height-1;
      const d=v.type==="diamond"?Math.abs(u)+Math.abs(w):v.type==="ellipse"?Math.hypot(u,w):Math.max(Math.abs(u),Math.abs(w));
      assert.ok(Math.abs(d-1)<1e-5,"wrong port on "+v.id+" ("+d+")");
    }
    border(raw.get(s.id),s,first,e.startPort);border(raw.get(t.id),t,last,e.endPort);
    // Independent sample-based obstacle oracle, in addition to the exact clipper in the module.
    for(let k=1;k<route.points.length;k++){
      const a=route.points[k-1],b=route.points[k];assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));
      for(let j=0;j<31;j++){const f=(j+.5)/31,px=a[0]*(1-f)+b[0]*f,py=a[1]*(1-f)+b[1]*f;
        for(const n of [...x.positions,...(g.obstacles||[])]){if(n.id===s.id||n.id===t.id)continue;
          assert.ok(!(px>n.x+.0001&&px<n.x+n.width-.0001&&py>n.y+.0001&&py<n.y+n.height-.0001),route.id+" through "+n.id);}}
    }
  }
}
test("single hub stays exactly put, handwritten unrelated item and locked node remain fixed",()=>{
  const g={nodes:[rect("hub",17.6721,-25.05,110,56,40),rect("a",20,100),rect("b",-250,-100),rect("c",0,0),rect("paper",750,310),rect("d",280,-202,95,45,18,{locked:true})],
    edges:["a","b","c","d"].map(s=>edge(s+"-bound","hub",s)),obstacles:[{x:150,y:135,width:40,height:60}]};
  const out=run(g);check(g,out);const p=new Map(out.positions.map(a=>[a.id,a]));
  assert.equal(p.get("hub").x,17.6721);assert.equal(p.get("paper").x,750);assert.equal(out.metrics.isolated,1);sameGeometry(out,run(replay(g,out)));
});
test("font and connectivity weights determine the anchor, not box area",()=>{
  const g={nodes:[rect("a",80,30,1000,500,12),rect("b",10,60,35,20,45),rect("c",500,90,100,50,15)],
    edges:[edge("a","a","b"),edge("b","b","c"),edge("c","c","a")]};
  const out=run(g);check(g,out);assert.equal(out.metrics.components[0].hub,"b");
  assert.equal(out.positions.find(e=>e.id==="b").x,10);sameGeometry(out,run(replay(g,out)));
});
test("coordinates and routing are deterministic across shuffled input and 20 scrambled cyclic maps",()=>{
  let work=0;for(let seed=1;seed<=20;seed++){
    const g=connected(seed,16,.45),before=JSON.stringify(g),out=run(g);check(g,out);assert.equal(JSON.stringify(g),before);
    sameGeometry(out,run(replay(g,out)));
    sameGeometry(out,run({...g,nodes:shuffled(g.nodes,51),edges:shuffled(g.edges,91)}));
    work=Math.max(work,out.metrics.work);
  }console.log("20-seed maximum work",work);
});
test("crossing-free balanced star, plus positive-length self-loops and parallel/reversed arrows",()=>{
  const g={nodes:Array.from({length:13},(_,i)=>rect("n"+i,0,0,94,42,i?18:40)),edges:Array.from({length:12},(_,i)=>edge("s"+i,"n0","n"+(i+1)))};
  const x=run(g);check(g,x);assert.equal(x.metrics.crossings,0);assert.equal(x.metrics.overlapLength,0);sameGeometry(x,run(replay(g,x)));
  const h={nodes:[rect("a"),rect("b",15,0,100,50,26,{type:"ellipse"})],
    edges:[edge("a1","a","b"),edge("a2","b","a"),edge("a3","a","b"),edge("loop","a","a")]};
  const y=run(h);check(h,y);assert.equal(new Set(y.routes.map(r=>JSON.stringify(r.points))).size,4);
  const loop=y.routes.find(r=>r.id==="loop");assert.ok(loop.points.length>=4);sameGeometry(y,run(replay(h,y)));
});
test("bound interior coordinates survive and components avoid locked overlaps across scopes",()=>{
  const g={nodes:[rect("rootA"),rect("endA"),rect("rootB"),rect("endB"),rect("fixed",132,-22,140,60,18,{locked:true})],
    edges:[edge("x","rootA","endA",{startPort:[.25,.41],endPort:[.72,.22]}),edge("y","rootB","endB"),edge("z","fixed","endB")],
    obstacles:[{x:120,y:110,width:260,height:42},{x:-50,y:-160,width:50,height:80}]};
  const out=run(g);check(g,out);sameGeometry(out,run(replay(g,out)));
});
test("dense nonplanar graph has honest residuals; input safeguards never emit partial changes",()=>{
  const n=9,g={nodes:Array.from({length:n},(_,i)=>rect("v"+i,(i%2)*40,i,90,46,i?18:27)),edges:[]};
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)g.edges.push(edge(i+"."+j,"v"+i,"v"+j));
  const out=run(g);check(g,out);assert.ok(out.metrics.crossings || out.metrics.overlapLength>0);sameGeometry(out,run(replay(g,out)));
  const sample=rect("x");for(const bad of [{nodes:[sample,sample],edges:[]},{nodes:[sample],edges:[edge("e","x","missing")]},
    {nodes:[{...sample,width:-1}],edges:[]},{nodes:[sample],edges:[edge("e","x","x",{endPort:[-1,2]})]},
    {nodes:Array(1+limits.nodes).fill(sample),edges:[]}]){
      const r=run(bad);assert.equal(r.ok,false);assert.deepEqual(r.positions,[]);assert.deepEqual(r.routes,[]);}
});
test("cross-scene blockers and immutable enclosed endpoints give a safe, explicit no-op",()=>{
  const g={nodes:[rect("u",0,0,40,40,20,{locked:true}),rect("v",200,0,40,40,20,{locked:true})],
    edges:[edge("t","u","v")],obstacles:[{x:95,y:-50,width:35,height:130}]};
  const r=run(g);check(g,r);assert.ok(r.routes[0].points.length>=3);
  const blocked=run({...g,obstacles:[{x:-30,y:-30,width:100,height:100}]});assert.equal(blocked.ok,false);assert.equal(blocked.reason,"no-clear-route");assert.deepEqual(blocked.positions,[]);
});
test("large tree: report cloud runtime, workload, consistency and deterministic limits",()=>{
  for(const n of [84,220]){
    const g=connected(167,n,0,false),t=performance.now(),r=run(g),ms=performance.now()-t;
    console.log("scaled-test",JSON.stringify({n,ms:Math.round(ms),result:r.ok,reason:r.reason,work:r.metrics.work,gridSearches:r.metrics.gridSearches,crossings:r.metrics.crossings,bends:r.metrics.bends}));
    assert.equal(r.ok,true,r.reason);assert.ok(r.metrics.work<=limits.work);assert.ok(ms<12000);sameGeometry(r,run(replay(g,r)));
  }
});
test("route-only resize never moves arbitrary nodes and maintains optional interior ports",()=>{
  const f=require("../extension/organize-layout.js").routeFixedMindmap,g={nodes:[rect("p",-200,4,190,78),rect("q",190,10,85,67)],
    edges:[edge("e","q","p",{startPort:[.76,.31]})],obstacles:[{x:45,y:-30,width:65,height:145}]};
  const r=f(g);check(g,r);assert.ok(r.routes[0].points.length>2);for(const n of g.nodes){const p=r.positions.find(a=>a.id===n.id);assert.equal(p.x,n.x);assert.equal(p.y,n.y);}
  sameGeometry(r,f(g));const bad=f({...g,obstacles:[{x:110,y:-100,width:300,height:450}]});assert.equal(bad.ok,false);assert.deepEqual(bad.routes,[]);
});
test("a long dependency chain folds into legible reading rows with no shared strokes or crossings",()=>{
  const g={nodes:Array.from({length:260},(_,i)=>rect("p"+i,0,0,92+i%10,40,17)),edges:Array.from({length:259},(_,i)=>edge(i+"to"+(i+1),"p"+i,"p"+(i+1)))};
  const r=run(g);assert.equal(r.ok,true,r.reason);assert.equal(r.metrics.crossings,0);assert.equal(r.metrics.overlapLength,0);
  const width=Math.max(...r.positions.map(n=>n.x+n.width))-Math.min(...r.positions.map(n=>n.x)),height=Math.max(...r.positions.map(n=>n.y+n.height))-Math.min(...r.positions.map(n=>n.y));assert.ok(Math.max(width/height,height/width)<2.4);
  sameGeometry(r,run(replay(g,r)));
});
test("scrambled seven-label native geometry with a hub self-loop gets a real clear route",()=>{
  const dims=[[198.07,76.5],[162.516,98.647],[206.344,136],[140.936,68],[97.873,55.509],[95.186,54.603],[89.842,54.603]];
  const g={nodes:dims.map(([w,h],i)=>rect("z"+i,98+i*8,150+i*4,w,h,i===0?34:i<4?20:16,{type:i===1?"ellipse":i===2?"diamond":"rectangle"})),
    edges:[[0,1],[0,2],[0,3],[1,4],[1,5],[2,6],[0,0]].map(([a,b],i)=>edge("e"+i,"z"+a,"z"+b))};
  const r=run(g);check(g,r);assert.ok(r.routes.at(-1).points.length>=4);sameGeometry(r,run(replay(g,r)));
});
test("a bounded native ink clearance adds real room; default and retry plans stay deterministic",()=>{
  const g=connected(23,13,0,false),pad=(a,b)=>Math.max(a.x-b.x-b.width,b.x-a.x-a.width,a.y-b.y-b.height,b.y-a.y-a.height);
  for(const n of [0,6,14,24]){const h={...g,inkClearance:n},r=run(h);assert.equal(r.ok,true,r.reason);
    for(let i=0;i<r.positions.length;i++)for(let j=0;j<i;j++)assert.ok(pad(r.positions[i],r.positions[j])>=12.99+2*n);
    sameGeometry(r,run(replay(h,r)));}
  const bad=run({...g,inkClearance:1e5});assert.equal(bad.reason,"invalid-clearance");assert.deepEqual(bad.positions,[]);
});

test('wide detours rescue large cross-linked boards without relaxing solid-body checks',()=>{
  const {metric}=require('./acceptance/map-corpus.cjs');
  for(const [n,seed] of [[200,731],[300,751]]){
    const g=connected(seed,n,.24),before=JSON.stringify(g),r=run(g);
    assert.equal(r.ok,true,r.reason);assert.equal(r.positions.length,n);assert.equal(r.routes.length,g.edges.length);
    const m=metric(g,r);assert.equal(m.movableOverlaps,0);assert.equal(m.unrelatedBodyPenetrations,0);
    assert.ok(r.metrics.work<=limits.work);assert.equal(JSON.stringify(g),before);
    sameGeometry(r,run(replay(g,r)));sameGeometry(r,run({...g,nodes:g.nodes.slice().reverse(),edges:g.edges.slice().reverse()}));
  }
});
test('large routes that already worked keep their pre-rescue geometry',()=>{
  const {createHash}=require('node:crypto'),r=run(connected(731,160,.24));
  assert.equal(r.ok,true,r.reason);
  // Fixed synthetic fixture from v0.4.0. Extra search must not supersede
  // an already clear port pair or change the layout candidate ranking.
  assert.equal(createHash('sha256').update(JSON.stringify([r.positions,r.routes])).digest('hex'),'b4a7546cebc2db6413232e06e1f6f9351de141355bd4e84d4359053439f62590');
});
test('fixed endpoints inside a solid obstacle remain an atomic, bounded refusal',()=>{
  const {routeFixedMindmap}=require('../extension/organize-layout.js');
  const g={nodes:[rect('a',0,0,70,40),rect('b',280,0,70,40)],edges:[edge('ab','a','b')],obstacles:[{x:-15,y:-15,width:110,height:75}]};
  const r=routeFixedMindmap(g);assert.equal(r.ok,false);assert.equal(r.reason,'no-clear-route');assert.deepEqual(r.positions,[]);assert.deepEqual(r.routes,[]);assert.ok(r.metrics.work<=limits.work);
});

test('spatial buckets preserve clear routes across signed cells and near scene coordinate limits',()=>{
  const {routeFixedMindmap}=require('../extension/organize-layout.js');
  const graph={nodes:[rect('a',-110,-25,70,40),rect('b',245,-25,70,40)],edges:[edge('e','a','b')],
    obstacles:[{id:'wall',x:55,y:-58,width:38,height:100}]};
  const ref=routeFixedMindmap(graph);assert.equal(ref.ok,true);assert.ok(ref.routes[0].points.length>2);
  for(const [dx,dy] of [[-193,385],[-1100000,-6700000],[9750000,-9600000],[-9300000,9700000]]){
    const shift=n=>({...n,x:n.x+dx,y:n.y+dy}),moved={...graph,nodes:graph.nodes.map(shift),obstacles:graph.obstacles.map(shift)},r=routeFixedMindmap(moved);
    check(moved,r);const actual=r.routes[0].points,expected=ref.routes[0].points;assert.equal(actual.length,expected.length);
    for(let i=0;i<actual.length;i++){assert.ok(Math.abs(actual[i][0]-dx-expected[i][0])<1e-7);assert.ok(Math.abs(actual[i][1]-dy-expected[i][1])<1e-7);}
  }
});
