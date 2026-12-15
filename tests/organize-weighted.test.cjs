"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {layoutMindmap,routeFixedMindmap,limits}=require("../extension/organize-layout.js");
const node=(id,more={})=>({id,x:0,y:0,width:110,height:50,fontSize:18,strokeWidth:1,...more});
const arrow=(id,source,target,more={})=>({id,source,target,strokeWidth:1,...more});
const length=points=>points.slice(1).reduce((s,b,i)=>s+Math.hypot(b[0]-points[i][0],b[1]-points[i][1]),0);
function run(g){
  const input=structuredClone(g),r=layoutMindmap(g);
  assert.deepEqual(g,input,"the layout mutated the editor graph");
  assert.ok(r.ok,r.reason);
  assert.equal(r.routes.length,g.edges.length);
  assert.equal(r.positions.length,g.nodes.length);
  assert.ok(r.metrics.work<=limits.work);
  return r;
}
function replay(g,r){
  const p=new Map(r.positions.map(n=>[n.id,n]));
  for(const h of [
    {...g,nodes:g.nodes.map(n=>({...n,...p.get(n.id)}))},
    {...g,nodes:[...g.nodes].reverse(),edges:[...g.edges].reverse()}
  ]){
    const result=run(h);
    assert.deepEqual(result.positions,r.positions);
    assert.deepEqual(result.routes,r.routes);
  }
}
function fan(kind,count=6){
  const nodes=Array.from({length:count+1},(_,i)=>node("n"+i));
  const edges=nodes.slice(1).map((n,i)=>arrow("e"+i,nodes[0].id,n.id));
  if(kind==="connector")for(const e of edges.slice(0,2))e.strokeWidth=4;
  for(const n of nodes.slice(0,3)){
    if(kind==="outline")n.strokeWidth=4;
    if(kind==="font")n.fontSize=46;
    if(kind==="body"){n.width=210;n.height=98;}
  }
  return {nodes,edges,obstacles:[]};
}

test("the emphasized pair wins room near the hub for each independent visual signal",()=>{
  for(const kind of ["connector","outline","font","body"]){
    const g=fan(kind),r=run(g),lengths=new Map(r.routes.map(e=>[e.id,length(e.points)]));
    const mean=a=>a.reduce((s,e)=>s+lengths.get(e.id),0)/a.length;
    assert.ok(mean(g.edges.slice(0,2))<.9*mean(g.edges.slice(2)),kind);
    assert.ok([...lengths.values()].every(d=>d>=35),"short, unreadable shaft");
    assert.equal(r.metrics.crossings+r.metrics.bends,0);
    replay(g,r);
  }
});
test("stroke and bounded shape size independently break centrality ties; labels do not resize",()=>{
  for(const [field,value] of [["strokeWidth",4],["width",460],["fontSize",42]]){
    for(const i of [1,2]){
      const nodes=[node("a"),node("b"),node("c")];
      nodes[i][field]=value;
      const g={nodes,edges:[arrow("ab","a","b"),arrow("bc","b","c"),arrow("ca","c","a")]};
      const r=run(g);
      assert.equal(r.metrics.components[0].hub,nodes[i].id);
      for(const p of r.positions){
        const old=nodes.find(n=>n.id===p.id);
        assert.deepEqual([p.width,p.height],[old.width,old.height]);
      }
    }
  }
});
test("an off-center edge label keeps the mask and both arrow tips in a straight corridor",()=>{
  for(const position of [undefined,.22,.5,.79]){
    const g=fan("connector",1),e=g.edges[0];
    Object.assign(e,{label:{width:195,height:38,...(position==null?{}:{position})},
      startGap:6,endGap:6,startHead:false,endHead:true,rounded:true});
    const r=run(g),points=r.routes[0].points;
    assert.equal(points.length,2);
    const [a,b]=points,d=length(points),t=position??.5;
    const ux=(b[0]-a[0])/d,uy=(b[1]-a[1])/d;
    // Measure separation from the actual tips after binding-gap trimming.
    const gap=z=>Math.hypot(Math.max(0,Math.abs(ux*z)-e.label.width/2-5),
      Math.max(0,Math.abs(uy*z)-e.label.height/2-5));
    assert.ok(gap((d-12)*t)>=13,"source hidden by the text mask");
    assert.ok(gap((d-12)*(1-t))>=27,"head hidden by the text mask");
    replay(g,r);
  }
});
test("selected branches keep an unselected anchor exact and avoid the surrounding board",()=>{
  const g=fan("outline");
  g.packSelected=true;
  Object.assign(g.nodes[0],{locked:true,x:-15.3456,y:-3.4});
  g.obstacles.push({x:150,y:-34,width:250,height:170});
  Object.assign(g.edges[0],{label:{width:86,height:21},strokeWidth:4});
  const r=run(g),locked=r.positions.find(p=>p.id==="n0");
  assert.deepEqual([locked.x,locked.y],[g.nodes[0].x,g.nodes[0].y]);
  for(const p of r.positions)for(const b of g.obstacles){
    assert.ok(p.x+p.width<=b.x||b.x+b.width<=p.x||p.y+p.height<=b.y||b.y+b.height<=p.y);
  }
  replay(g,r);
});
test("invalid stroke, gap and label geometry fail atomically in both modes",()=>{
  for(const change of [
    g=>g.nodes[0].strokeWidth=-1,
    g=>g.edges[0].strokeWidth=Infinity,
    g=>g.nodes[1].roughness=NaN,
    g=>g.nodes[1].externalDegree=-1,
    g=>g.edges[0].endGap=33,
    g=>g.edges[0].label={width:42,height:0},
    g=>g.edges[0].label={width:42,height:16,position:1.01}
  ]){
    const g=fan("outline");change(g);
    for(const plan of [layoutMindmap,routeFixedMindmap]){
      const r=plan(g);assert.equal(r.ok,false);
      assert.deepEqual(r.positions,[]);assert.deepEqual(r.routes,[]);
    }
  }
});

test("a local selection stays joined to its busiest boundary node, even opposite a larger title",()=>{
  const nodes=[node("boundary",{x:241.5264,y:-70.3,externalDegree:2}),node("title",{fontSize:64,width:325,strokeWidth:4})];
  const g={nodes,edges:[arrow("e","title","boundary")],packSelected:true,
    obstacles:[{x:-120000,y:-660,width:240000,height:30}]};
  const r=run(g),held=r.positions.find(n=>n.id==="boundary");
  assert.equal(r.metrics.components[0].hub,"boundary");
  assert.deepEqual([held.x,held.y],[nodes[0].x,nodes[0].y]);
  replay(g,r);
});

function lattice(columns,rows,labels=false){
  const nodes=[],edges=[];
  const add=(a,b)=>{
    const k=edges.length,style=labels&&k%31===3?{label:{width:61,height:21},startGap:6,endGap:6,endHead:true}:{};
    edges.push({id:"a"+k,source:"v"+a,target:"v"+b,...style});
  };
  for(let k=0;k<columns*rows;k++){
    const x=k%columns,y=Math.floor(k/columns);
    nodes.push({id:"v"+k,x:0,y:0,width:110+(7*k)%41,height:56+(13*k)%19,fontSize:16+k%3});
    if(x)add(k-1,k);
    if(y)add(k,k-columns);
    if(y&&x+1<columns)add(k,k-columns+1);
  }
  return {nodes,edges};
}

test("a 1,140-note triangle mesh recovers its neighborhoods from a single pile",()=>{
  const {evaluate}=require("./fixtures/organize-corpus.cjs"),g=lattice(38,30,true),r=run(g);
  assert.equal(r.positions.length,1140);
  assert.equal(r.routes.length,3285);
  const m=evaluate(g,r);
  assert.ok(m.safe,"a route or body collided with unrelated content");
  assert.ok(m.crossings<4&&m.bends<24,"a planar network should not turn into a knot");
  assert.ok(m.lengthMedian>60&&m.lengthMedian<260,"unexpectedly crushed or stretched mesh");
  replay(g,r);
});

test("disconnected sections are not packed through one another, even in the same pile",()=>{
  const {makeCase,evaluate}=require("./fixtures/organize-corpus.cjs");
  const {input:g}=makeCase({family:"islets",size:216,seed:17,labels:.03,scramble:"pile"});
  const r=run(g);
  assert.ok(r.metrics.components.length>3);
  assert.ok(evaluate(g,r).safe);
  replay(g,r);
});

test("over-limit graphs refuse atomically before reading any geometry",()=>{
  for(const key of ["nodes","edges","obstacles"]){
    const g={nodes:[],edges:[],obstacles:[],[key]:Array(limits[key]+1)};
    for(const plan of [layoutMindmap,routeFixedMindmap]){
      const r=plan(g);assert.equal(r.reason,"too-large");
      assert.deepEqual(r.positions,[]);assert.deepEqual(r.routes,[]);
    }
  }
});

test("only the outer note moves when a clean shaft is too short for its native label",()=>{
  const nodes=Array.from({length:9},(_,i)=>node("n"+i,{x:238*i,width:155,height:60,strokeWidth:2}));
  const edges=nodes.slice(1).map((n,i)=>arrow("e"+i,nodes[i].id,n.id,{strokeWidth:2}));
  Object.assign(edges[0],{label:{width:75,height:21,position:.5},startGap:6,endGap:6,rounded:true});
  const g={nodes,edges,obstacles:[]},r=run(g);
  const moved=r.positions.filter((n,i)=>n.x!==nodes[i].x||n.y!==nodes[i].y);
  assert.deepEqual(moved.map(n=>n.id),["n0"]);
  assert.ok(moved[0].x<0&&moved[0].x>=-120);
  assert.equal(r.metrics.bends+r.metrics.crossings,0);
  assert.ok(length(r.routes.find(e=>e.id==="e0").points)>150);
  replay(g,r);
  // A card permutation is a scramble, not a drawing to preserve.
  const scrambled={...g,nodes:nodes.map((n,i)=>({...n,x:nodes[(i*5)%9].x}))};
  const b=run(scrambled);
  assert.notEqual(b.metrics.components[0].solver,"retain-clear-map");
  assert.equal(b.metrics.crossings,0);
});

test("alternate reading rows and tree terraces fit common screens without turning the text",()=>{
  const {makeCase,evaluate}=require("./fixtures/organize-corpus.cjs");
  for(const [family,seed] of [["ribbon",18],["canopy",19]]){
    const {input:g}=makeCase({family,size:256,seed,labels:.03,scramble:"pile"});
    const r=run(g),m=evaluate(g,r),p=r.positions,old=new Map(g.nodes.map(n=>[n.id,n]));
    assert.ok(m.safe);
    assert.equal(m.crossings+m.bends,0);
    const width=Math.max(...p.map(n=>n.x+n.width))-Math.min(...p.map(n=>n.x));
    const height=Math.max(...p.map(n=>n.y+n.height))-Math.min(...p.map(n=>n.y));
    assert.ok(width/height>=.9&&width/height<=2.1,"extreme frame with an available clean alternative");
    for(const n of p)assert.deepEqual([n.width,n.height],[old.get(n.id).width,old.get(n.id).height]);
    replay(g,r);
  }
});

test("a spread-out direct drawing keeps its branches when rebuilding would introduce crossings",()=>{
  const {makeCase,evaluate}=require("./fixtures/organize-corpus.cjs");
  const {input:g}=makeCase({family:"archipelago",size:64,seed:42,scramble:"clean"});
  for(const n of g.nodes){
    n.x=2.15*(n.x+n.width/2)-n.width/2;
    n.y=1.90*(n.y+n.height/2)-n.height/2;
  }
  const r=run(g),a=evaluate(g,r),b=routeFixedMindmap(g);
  assert.ok(a.safe&&b.ok);
  assert.equal(a.crossings+a.bends,0);
  assert.ok(r.metrics.lineLength<b.metrics.lineLength*.8);
  const hub=r.metrics.components[0].hub,n=g.nodes.find(n=>n.id===hub),v=r.positions.find(n=>n.id===hub);
  assert.deepEqual([v.x,v.y],[n.x,n.y]);
  replay(g,r);
});

test("series of split and joined paths folds without crossings, shared strokes or clipped captions",()=>{
  const {evaluate}=require("./fixtures/organize-corpus.cjs");
  const g={nodes:[],edges:[]};
  function card(heading=false){
    const i=g.nodes.length,id="q"+(i*127%997);
    g.nodes.push(node(id,heading?{width:185,height:93,fontSize:36,strokeWidth:4}:
      {width:120+i%5*17,height:70+i%3*9,type:i%3?"rectangle":"ellipse"}));
    return id;
  }
  function link(a,b,bridge=false){
    const i=g.edges.length;
    if(i%3===0)[a,b]=[b,a];
    g.edges.push(arrow("r"+(i*53%997),a,b,bridge?{strokeWidth:4}:
      i%5===0?{label:{width:58,height:30}}:{}));
  }
  let exit;
  for(let block=0;block<12;block++){
    const shared=block%4===3,enter=shared?exit:card(true);
    if(exit&&!shared)link(exit,enter,true);
    exit=card(true);
    let last;
    for(let row=0;row<3+block%4;row++){
      const track=Array.from({length:3+block%2},()=>card());
      link(enter,track[0]);link(track.at(-1),exit);
      for(let j=1;j<track.length;j++)link(track[j-1],track[j]);
      if(last)link(last[row%3],track[row%3]);
      last=track;
    }
  }
  const r=run(g),m=evaluate(g,r);
  assert.ok(m.safe);
  assert.equal(m.crossings+m.incidentCrossings+m.contacts+m.sharedLength,0);
  assert.ok(m.straightPct>99&&m.areaFactor<10);
  replay(g,r);
});

function linkedReturnRails(){
  const nodes=[],edges=[];
  function card(){
    const i=nodes.length,id="s"+(73*i%1009);
    nodes.push(node(id,{type:["rectangle","ellipse","rectangle","diamond"][i%4],
      width:96+i%6*16,height:48+i%5*11,fontSize:i%8===0?31:18}));
    return id;
  }
  function join(a,b){
    const i=edges.length;
    if(i%3===1)[a,b]=[b,a];
    const style={strokeWidth:i%7===0?4:1};
    if(i%11===3)style.label={width:62,height:26};
    edges.push(arrow("t"+(97*i%1009),a,b,style));
  }
  // Two rails with alternating straight and diagonal ties. Each loop
  // returns to its entrance and reaches the next through a short stem.
  let last=card();
  for(let i=0;i<9;i++){
    const n=9+i%3,a=Array.from({length:n},card),b=Array.from({length:n},card);
    join(last,a[0]);join(a[0],b[0]);
    for(let j=1;j<n;j++){
      join(a[j-1],a[j]);join(b[j-1],b[j]);
      if(j%3===1||j===n-1)join(a[j],b[j]);
      if(j%3===2)join(b[j-1],a[j]);
    }
    last=b[0];
    for(let j=0;j<=i%3;j++){const k=card();join(last,k);last=k;}
  }
  return {nodes,edges};
}

test("linked returns fold into readable neighborhoods without kinks or crossing the captions",()=>{
  const {evaluate}=require("./fixtures/organize-corpus.cjs"),g=linkedReturnRails(),r=run(g),m=evaluate(g,r);
  assert.equal(r.metrics.components[0].solver,"interval-fold");
  assert.ok(m.safe);
  assert.equal(m.crossings+m.incidentCrossings+m.bends+m.contacts+m.sharedLength,0);
  assert.ok(m.areaFactor<20&&m.nearestMedian>60&&m.weightedMean<150,"crowded or stretched return links");
  replay(g,r);
});

test("a linked return selection keeps its external seam instead of folding the whole chain",()=>{
  const {evaluate}=require("./fixtures/organize-corpus.cjs"),g=linkedReturnRails(),seam=g.nodes[0];
  g.packSelected=true;
  Object.assign(seam,{x:-430.25,y:275,externalDegree:1});
  const r=run(g),p=r.positions.find(n=>n.id===seam.id);
  assert.ok(evaluate(g,r).safe);
  assert.notEqual(r.metrics.components[0].solver,"interval-fold");
  assert.equal(r.metrics.components[0].hub,seam.id);
  assert.deepEqual([p.x,p.y],[seam.x,seam.y]);
});

function wovenNotes(){
  const nodes=[],edges=[];
  function join(a,b){
    const i=edges.length;
    if(i%4===0)[a,b]=[b,a];
    const extra={strokeWidth:i%7===1?4:1};
    if(i%4===2)extra.label={width:55+i%5*6,height:24};
    edges.push(arrow("l"+(79*i%991),a,b,extra));
  }
  // Uneven rows with intermittent ties across the gaps. Some terminate
  // early so this is not the Cartesian product of two paths.
  let last;
  for(let row=0;row<14;row++){
    const band=[];
    for(let col=0;col<14+row%3;col++){
      const i=nodes.length,id="b"+(83*i%997);
      nodes.push(node(id,{width:90+i%5*19,height:52+i%4*11,
        type:["ellipse","rectangle","diamond"][i%3],fontSize:i%9?18:34}));
      if(col)join(band.at(-1),id);
      if(last?.[col]&&(row+col*3)%7<3)join(last[col],id);
      band.push(id);
    }
    last=band;
  }
  return {nodes,edges};
}

test("intermittent ties between uneven rows keep captions clear without long cross-board detours",()=>{
  const {evaluate}=require("./fixtures/organize-corpus.cjs"),g=wovenNotes(),r=run(g),m=evaluate(g,r);
  assert.equal(r.metrics.components[0].solver,"mesh-patch");
  assert.ok(m.safe);
  assert.ok(m.crossings<=2&&m.bends<=2);
  assert.equal(m.contacts+m.sharedLength+m.closeTraces,0);
  assert.ok(m.meanLength<155&&m.areaFactor<12);
  replay(g,r);
});

test("a sparse mesh selection keeps its external attachment and bypasses global reprojection",()=>{
  const {evaluate}=require("./fixtures/organize-corpus.cjs"),g=wovenNotes(),seam=g.nodes[0];
  g.packSelected=true;
  Object.assign(seam,{x:120.5,y:-234.25,externalDegree:1});
  const r=run(g),p=r.positions.find(n=>n.id===seam.id);
  assert.ok(evaluate(g,r).safe);
  assert.notEqual(r.metrics.components[0].solver,"mesh-patch");
  assert.equal(r.metrics.components[0].hub,seam.id);
  assert.deepEqual([p.x,p.y],[seam.x,seam.y]);
});

function comparisonFan(count=16){
  const nodes=[],edges=[];
  function card(tier){
    const i=nodes.length,id="q"+(83*i%997);
    nodes.push(node(id,{x:(i*83)%260,y:(i*41)%180,width:[146,88,61][tier]+13*(i%5),
      height:[103,62,36][tier]+i%4*10,type:tier?["rectangle","ellipse","rectangle","diamond"][i%4]:"rectangle",
      fontSize:[46,25,17][tier],strokeWidth:[4,2,1][tier],roughness:1}));
    return id;
  }
  function link(first,last,priority=false){
    const j=edges.length;
    if(j%4!==3)[first,last]=[last,first];
    const details={strokeWidth:priority?3:1,startGap:5.5,endGap:5.5};
    if(j%5<2)details.label={width:27+j%7*2,height:18};
    edges.push(arrow("l"+(151*j%997),first,last,details));
  }
  const hub=card(0);
  let heading;
  for(let a=0;a<count;a++){
    const head=card(1);
    link(hub,head,true);
    if(heading&&a%3!==0)link(head,heading);
    heading=head;
    let previous;
    for(let b=0;b<1+(a*7%4);b++){
      const entry=card(2);
      link(head,entry);
      if(previous&&a%2===0)link(entry,previous);
      previous=entry;
      let last=entry;
      for(let k=0;k<(a+b)%3;k++){
        const child=card(2);
        link(child,last);last=child;
      }
    }
  }
  return {nodes,edges};
}

test("unequal comparison spokes use the entire hub without tangled labels or shared terminals",()=>{
  const {evaluate}=require("./fixtures/organize-corpus.cjs");
  for(const count of [14,20]){
    const g=comparisonFan(count),r=run(g),m=evaluate(g,r);
    const hub=r.metrics.components[0].hub,edges=new Map(g.edges.map(e=>[e.id,e]));
    const terminals=[];
    for(const {id,points} of r.routes){
      const {source,target}=edges.get(id);
      if(source===hub)terminals.push(points[0]);
      if(target===hub)terminals.push(points.at(-1));
    }
    assert.ok(m.safe);
    assert.equal(m.crossings+m.incidentCrossings+m.contacts+m.sharedLength+m.bends+m.closeTraces,0);
    assert.equal(terminals.length,count);
    for(const [i,a] of terminals.entries())for(const b of terminals.slice(i+1)){
      assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])>11,"neighboring arrowheads nearly share one attachment");
    }
    assert.ok(m.weightedMean<350&&m.areaFactor<22,"the fan solved congestion by stretching too far");
    replay(g,r);
  }
});

test("a local comparison fan does not dislodge the external heading or its pinned connector",()=>{
  const {evaluate}=require("./fixtures/organize-corpus.cjs"),g=comparisonFan(12);
  const anchor=g.nodes[0];
  g.packSelected=true;
  Object.assign(anchor,{x:310.25,y:-73,externalDegree:1,locked:true});
  const e=g.edges[0],key=e.source===anchor.id?"startPort":"endPort";
  e[key]=[.5,.5];
  const r=run(g),p=r.positions.find(n=>n.id===anchor.id),route=r.routes.find(w=>w.id===e.id);
  assert.ok(evaluate(g,r).safe);
  assert.deepEqual([p.x,p.y],[anchor.x,anchor.y]);
  const port=route.points.at(key==="startPort"?0:-1);
  assert.deepEqual(port,[anchor.x+anchor.width/2,anchor.y+anchor.height/2]);
  replay(g,r);
});

test("a folded caption can clear a heavy neighbouring marker without drifting off its label",()=>{
  // Reduced from a synthetic margins board after native text measurement.
  // These controls fix the layout, not the arrows. A horizontal lane almost
  // clears both boxes but cuts through the wings on the link into node 0.
  const boxes=[
    [394.5,258.5,104,77,34,4],[350.5,453.5,69.5,49.5,22,2],
    [257,164,77.5,56.5,25,2],[283.5,315.5,70,51,16,2,"ellipse"],
    [596.5,305,47,36,16,2],[479,147,73.5,56.5,25,4],
    [399,41,56,40.5,18,1],[718,185.5,56,40.5,18,2]
  ];
  const links=[
    [0,3,2],[1,0,1,20.5],[2,1,1],[2,3,2],[2,5,4,20.5],[3,7,2,18],
    [4,0,1,20.5],[4,1,1,29.5],[5,4,2],[6,0,4],[6,5,2,29.5]
  ];
  const nodes=boxes.map(([x,y,width,height,fontSize,strokeWidth,type="rectangle"],i)=>
    node("n"+i,{x,y,width,height,fontSize,strokeWidth,type,roughness:1,locked:true}));
  const edges=links.map(([s,t,strokeWidth,w])=>arrow("n"+s+"-n"+t,"n"+s,"n"+t,{
    strokeWidth,roughness:0,startGap:5+nodes[s].strokeWidth/2,endGap:5+nodes[t].strokeWidth/2,
    endHead:true,...(w?{label:{width:w,height:18.5}}:{})
  }));
  const g={nodes,edges},result=run(g);
  const path=id=>result.routes.find(e=>e.id===id).points;
  const caption=path("n3-n7"),heavy=path("n6-n0");
  assert.equal(caption.length,4);
  assert.equal(heavy.length,2);
  const [,u,v]=caption,[a,b]=heavy;
  // Native orbit binding trims the tip where the final leg meets the
  // expanded top of node 0. Both 25px wings must remain below the shaft.
  const theta=Math.atan2(a[1]-b[1],a[0]-b[0]),rad=Math.PI/9;
  const y=nodes[0].y-7,x=b[0]+(y-b[1])*(a[0]-b[0])/(a[1]-b[1]);
  for(const angle of [theta-rad,theta+rad]){
    const px=x+25*Math.cos(angle),py=y+25*Math.sin(angle);
    assert.ok(u[0]<px&&px<v[0]);
    const gap=((py-u[1])*(v[0]-u[0])-(px-u[0])*(v[1]-u[1]))/
      Math.hypot(v[0]-u[0],v[1]-u[1]);
    assert.ok(gap>5,"the arrow wing must clear both painted half-widths plus breathing room");
  }
  assert.ok(Math.abs((u[0]+v[0])/2-511.665)<.01&&Math.abs((u[1]+v[1])/2-231.47)<.01,
    "the centre of the available caption corridor should be preserved");
  replay(g,result);
});
