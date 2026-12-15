/* Synthetic native bindings only. Run after building editor-deps to include
 * the pinned renderer's real marker paths and curve-length calculations. */
"use strict";
const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs"),path=require("node:path");
const ext=path.resolve(__dirname,"../extension");
const org=require(path.join(ext,"editor-organize.js"));
const opt=require(path.join(ext,"editor-connections.js"));
const worker=require(path.join(ext,"organize-layout.js"));
require(path.join(ext,"editor-fit.js"));require(path.join(ext,"editor-core.js"));
const metricsFile=path.join(ext,"editor-vendor/fit-metrics.js");
if(fs.existsSync(metricsFile))require(metricsFile);
const native=globalThis.RevFitMetrics;
const setMetrics=value=>Object.defineProperty(globalThis,"RevFitMetrics",{value,configurable:true});
const basic={
  font:l=>l.fontSize+"px Arial",
  wrap:l=>({text:l.originalText,width:l.originalText.length*9,height:l.fontSize*l.lineHeight}),
  ink:a=>[{type:"path",width:a.strokeWidth,ops:a.points.map((data,i)=>({op:i?"lineTo":"move",data}))}]
};
setMetrics(basic);
const item=(id,type,x,y,width,height)=>({id,type,x,y,width,height,angle:0,locked:false,isDeleted:false,groupIds:[],
  frameId:null,boundElements:[],strokeColor:"#101828",backgroundColor:"transparent",fillStyle:"solid",strokeWidth:2,
  strokeStyle:"solid",opacity:100,roughness:0,roundness:null,seed:53,version:1,versionNonce:13,updated:1});
function bindText(a,id,text,width,height,position=null){
  a.boundElements.push({id,type:"text"});
  // The persisted coordinates intentionally predate a drag. Only the
  // reciprocal binding and native route describe the visible position.
  return {...item(id,"text",-830,-720,width,height),containerId:a.id,text,originalText:text,
    labelPosition:position,fontSize:16,fontFamily:2,lineHeight:1.25,autoResize:true,textAlign:"center",
    verticalAlign:"middle",strokeColor:"#364fc7",opacity:77,link:"https://example.invalid/notes",customData:{ref:"local"}};
}
function pair(prefix="",dy=0,position=.3,distance=500){
  const a=item(prefix+"a","rectangle",0,dy,140,90),b=item(prefix+"b","rectangle",distance,dy,140,90);
  const binding=(id,f,gap)=>({elementId:id,fixedPoint:[f,.5],mode:"orbit",gap,focus:0});
  const len=distance-148;
  const e={...item(prefix+"e","arrow",144,dy+45,len,110),points:[[0,0],[len/2,110],[len,0]],
    startBinding:binding(a.id,1,4),endBinding:binding(b.id,0,4),startArrowhead:null,endArrowhead:"arrow",elbowed:false,
    strokeStyle:"dashed",strokeColor:"#1e40af",roughness:1,strokeWidth:3,customData:{foreign:"untouched"}};
  for(const n of [a,b])n.boundElements.push({id:e.id,type:"arrow"});
  const l=bindText(e,prefix+"t","maps →\n关联",72,40,position);
  return [a,b,e,l];
}
// Serpentine spine plus orthogonal cross-links. All 1,140 vertices and
// 1,400 edges have their own native text: 5,080 independent records.
function lattice(){
  const nodes=[],els=[],cols=38,rows=30;
  for(let i=0;i<cols*rows;i++){
    const n=item("n"+i,"rectangle",390*(i%cols),260*Math.floor(i/cols),140,90);
    const t=bindText(n,"title"+i,"Vertex",54,20);
    t.x=n.x+43;t.y=n.y+35;nodes.push(n);els.push(n,t);
  }
  let count=0;
  function connect(a,b){
    const i=count++,u=Math.sign(b.x-a.x),v=Math.sign(b.y-a.y);
    const dx=b.x-a.x-u*148,dy=b.y-a.y-v*98;
    const e={...item("e"+i,"arrow",a.x+70+u*74,a.y+45+v*49,Math.abs(dx)||25,Math.abs(dy)||25),
      points:[[0,0],[dx/2+25*v,dy/2+25*u],[dx,dy]],startArrowhead:null,endArrowhead:"arrow",
      startBinding:{elementId:a.id,mode:"orbit",fixedPoint:[.5+u/2,.5+v/2],gap:4},
      endBinding:{elementId:b.id,mode:"orbit",fixedPoint:[.5-u/2,.5-v/2],gap:4}};
    for(const n of [a,b])n.boundElements.push({id:e.id,type:"arrow"});
    els.push(e,bindText(e,"caption"+i,"relates",63,20,.5));
  }
  let prev;
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    const curr=nodes[row*cols+(row%2?cols-1-col:col)];
    if(prev)connect(prev,curr);prev=curr;
  }
  for(let i=0;count<1400;i++)if(i%cols&&i%cols!==cols-1)connect(nodes[i],nodes[i+cols]);
  return els;
}
function editor(els,ids=[],locks={}){
  const writes=[],ui={selectedElementIds:Object.fromEntries(ids.map(id=>[id,true])),activeTool:{type:"selection"},lockedMultiSelections:locks};
  const ownerDocument={createElement:()=>({getContext:()=>({measureText:v=>({width:9*v.length})})})};
  const api={getAppState:()=>ui,getSceneElements:()=>els.filter(e=>!e.isDeleted),getSceneElementsIncludingDeleted:()=>els,
    getFiles:()=>({}),addFiles(){},updateScene:p=>{writes.push(p);els=p.elements;},onChange:()=>()=>{}};
  const ed=RevEditorCore.adapter(api,{ownerDocument,querySelector:()=>null},()=>{});
  const prepare=()=>ed.command({type:"prepareOrganize"});
  const commit=(p,layout)=>ed.command({type:"commitOrganize",token:p.token,layout});
  return {writes,ui,all:()=>els,get:id=>els.find(e=>e.id===id),prepare,commit,optimize:()=>ed.command({type:"optimizeConnections"}),
    async organize(p){
      p=p||await prepare();if(p.empty)return p;
      let graph=p.graph;
      for(const margin of org.inkRetryClearance){
        assert.equal(graph.inkClearance??0,margin);
        const result=await commit(p,worker.layoutMindmap(graph));
        if(!result.retry)return result;
        graph=result.graph;
      }
      assert.fail("unexpected retry");
    }};
}
const near=(u,v)=>assert.ok(Math.abs(u-v)<1e-5,u+" vs "+v);
const world=e=>e.points.map(([x,y])=>[e.x+x,e.y+y]);
function checkBinding(t,initial){
  const before=initial[2],old=initial[3],e=t.get(before.id),l=t.get(old.id);
  assert.deepEqual(t.all().map(x=>x.id),initial.map(x=>x.id));
  for(const k of ["id","boundElements","seed","strokeWidth","strokeStyle","strokeColor","roughness","roundness","startArrowhead","endArrowhead"])
    assert.deepEqual(e[k],before[k],k);
  for(const k of ["startBinding","endBinding"]){
    assert.equal(e[k].elementId,before[k].elementId);assert.equal(e[k].mode,before[k].mode);
    assert.equal(e[k].gap,before[k].gap);
  }
  assert.equal(e.customData.foreign,"untouched");
  for(const k of Object.keys(old))if(!["x","y","version","versionNonce","updated"].includes(k))assert.deepEqual(l[k],old[k],k);
  assert.equal(l.containerId,e.id);assert.deepEqual(e.boundElements,[{type:"text",id:l.id}]);
  const at=org.arrowLabelPosition(e,l);near(l.x,at.x);near(l.y,at.y);
  assert.equal(t.writes.length,1);assert.equal(t.writes[0].captureUpdate,"IMMEDIATELY");assert.equal(t.writes[0].appState,undefined);
}

test("Organize sends only numeric label geometry, keeps references, one native write; repeat and reload are no-ops",async()=>{
  const elements=[...pair(),item("art","image",3000,3000,200,200)],before=structuredClone(elements);
  const t=editor(elements),p=await t.prepare(),edge=p.graph.edges[0];
  assert.deepEqual(edge.label,{width:72,height:40,position:.3});
  assert.equal(edge.strokeWidth,3);assert.equal(edge.roughness,1);assert.ok(p.graph.nodes.every(e=>e.strokeWidth===2&&e.roughness===0&&!e.locked));
  assert.equal(edge.startHead,false);assert.equal(edge.endHead,true);assert.equal(edge.startGap,4);
  assert.deepEqual(p.graph.obstacles.map(e=>e.id),["art"]);
  assert.doesNotMatch(JSON.stringify(p.graph),/maps|关联|example\.invalid|foreign|fontFamily|strokeColor/);
  assert.deepEqual(elements,before);const result=await t.organize(p);assert.equal(result.rerouted,1);
  checkBinding(t,before);assert.equal(t.get("art"),elements.at(-1));assert.ok(org.isManagedRoute(t.get("e")));
  const saved=structuredClone(t.all());assert.equal((await t.organize()).changed,0);assert.equal(t.writes.length,1);
  assert.deepEqual(t.all(),saved);const reload=editor(saved);assert.equal((await reload.organize()).changed,0);assert.equal(reload.writes.length,0);
});
test("selecting only the arrow works between fixed anchors; a label or a stale selection grants no permission",async()=>{
  for(const operation of ["organize","optimize"]){
    const a=pair("",0,null),before=structuredClone(a),t=editor(a,["e"]);
    const r=await t[operation]();assert.ok(r.changed);checkBinding(t,before);
    assert.equal(t.get("a"),a[0]);assert.equal(t.get("b"),a[1]);assert.equal((await t[operation]()).changed,0);
    for(const ids of [["t"],["missing"]]){
      const noop=editor(a,ids);await noop[operation]();assert.equal(noop.writes.length,0);
    }
  }
});
test("a selected shape takes its boundary tip and dragged arrow label along, keeping the other endpoint and world bends",async()=>{
  for(const manual of [false,true]){
    const els=pair(),[a,b,e]=els;
    e.points=manual?[[0,0],[70,125],[260,125],[352,0]]:[[0,0],[352,0]];
    e.height=manual?125:0;
    const title=bindText(a,"box-title","Start",45,20);title.x=45;title.y=35;els.push(title);
    const before=structuredClone(els),t=editor(els,["a"]),p=await t.prepare();
    assert.deepEqual(p.graph.nodes.map(n=>n.id),["a"]);assert.deepEqual(p.graph.edges,[]);
    const result=await t.organize(p);assert.equal(result.fit,1);checkBinding(t,before);assert.equal(t.get("b"),b);
    const after=t.get("e");
    assert.equal(after.endBinding,e.endBinding);assert.deepEqual(world(after).slice(1),world(e).slice(1));
    assert.deepEqual(after.customData,e.customData);assert.notEqual(after.x,e.x);
    assert.equal((await t.organize()).changed,0);
  }
});
test("selecting a hub and one child reserves the two exterior captions without moving either neighbor",async()=>{
  const hub=item("hub","rectangle",0,0,133,84),els=[hub];
  for(const [i,y] of [-285,0,285].entries()){
    const child=item("n"+i,"rectangle",620,y,i===0?151:121,95);
    const e={...item("e"+i,"arrow",139,42,475,Math.abs(y+5.5)),
      startBinding:{elementId:hub.id,mode:"orbit",fixedPoint:[1,.5]},
      endBinding:{elementId:child.id,mode:"orbit",fixedPoint:[0,.5]},points:[[0,0],[475,y+5.5]],
      startArrowhead:null,endArrowhead:"arrow"};
    for(const n of [hub,child])n.boundElements.push({id:e.id,type:"arrow"});
    const l=bindText(e,"t"+i,"relates",75,20,.5);Object.assign(l,org.arrowLabelPosition(e,l));els.push(child,e,l);
  }
  const t=editor(els,["hub","n0","e0"]),p=await t.prepare();
  assert.equal(p.graph.nodes.find(n=>n.id==="hub").externalDegree,2);
  for(const id of ["n1","n2","t1","t2"])assert.ok(p.graph.obstacles.some(o=>o.id===id));
  assert.ok((await t.organize(p)).changed);
  for(const e of [hub,...els.slice(4)])assert.equal(t.get(e.id),e);
  assert.equal((await t.organize()).changed,0);
});
test("Optimize counts arrows, not text patches, keeps a manually dragged fraction and does not move a neighboring map",async()=>{
  const els=[...pair(),...pair("else-",600,null)],before=structuredClone(els),t=editor(els,["a"]);
  const r=await t.optimize();assert.deepEqual(r,{changed:1,skipped:0,unchanged:0,reasons:{}});
  checkBinding(t,before);const e=t.get("e"),l=t.get("t");
  assert.equal(e.points.length,2);assert.ok(org.isManagedRoute(e));
  near(l.x+l.width/2,e.x+e.points[1][0]*.3);near(l.y+l.height/2,e.y+e.points[1][1]*.3);
  for(const old of els)if(!["e","t"].includes(old.id))assert.equal(t.get(old.id),old);
  assert.equal((await t.optimize()).unchanged,1);assert.equal(t.writes.length,1);
  const reload=editor(structuredClone(t.all()),["e"]);assert.equal((await reload.optimize()).changed,0);assert.equal(reload.writes.length,0);
});
test("both commands keep a fixed inside port and a double-headed labelled arrow",async()=>{
  for(const operation of ["organize","optimize"]){
    const els=pair("",0,.5,650),e=els[2];e.startArrowhead="triangle";e.startBinding={elementId:"a",mode:"inside",fixedPoint:[.31,.6]};
    const t=editor(els,["e"]),r=await t[operation]();assert.ok(r.changed);checkBinding(t,els);
    assert.equal(t.get("e").startBinding,e.startBinding);near(t.get("e").x,140*.31);near(t.get("e").y,90*.6);
  }
});
test("older focus/gap bindings with no mode or fixed point remain connected",async()=>{
  for(const operation of ["organize","optimize"]){
    const els=pair("",0,null);
    for(const b of [els[2].startBinding,els[2].endBinding]){delete b.mode;delete b.fixedPoint;}
    const t=editor(els,["e"]);assert.ok((await t[operation]()).changed);checkBinding(t,els);
    const e=t.get("e");
    for(const b of [e.startBinding,e.endBinding]){
      assert.equal(b.focus,0);assert.ok(b.fixedPoint.every(f=>Number.isFinite(f)&&f>=0&&f<=1));
    }
    assert.equal((await t[operation]()).changed,0);
  }
});
test("orphan, ambiguous, stale, locked, grouped, framed and unsupported arrow bindings are never written",async()=>{
  const invalid=[
    ([,,,l])=>l.locked=true,([,,e])=>e.locked=true,([,,,l])=>l.groupIds=["g"],([,,,l])=>l.frameId="frame",
    ([,,,l])=>l.angle=.2,([,,,l])=>l.isDeleted=true,([,,,l])=>l.containerId="stranger",
    ([,,,l])=>l.labelPosition=1.2,([,,,l])=>l.width=0,([,,,l])=>l.boundElements.push({type:"arrow",id:"bad"}),
    ([,,e])=>e.boundElements=[],([,,e])=>e.boundElements.push(e.boundElements[0]),([,,e])=>e.boundElements[0].type="arrow",
    ([,,e])=>e.fixedSegments=[1],([,,e])=>e.elbowed=true,([,,e])=>e.startBinding.fixedPoint=[NaN,1],([,,e])=>e.endBinding.fixedPoint=null,
    ([a])=>a.boundElements=[],([a])=>a.boundElements.push(a.boundElements[0]),([a])=>a.boundElements.push({type:"text",id:"t"}),
    arr=>arr.push({...arr[3],id:"extra"}),arr=>arr.push({...item("x","image",1500,500,120,80),boundElements:[{type:"arrow",id:"e"}]})
  ];
  for(const change of invalid){
    const els=pair();change(els);const before=structuredClone(els),t=editor(els);
    assert.ok((await t.prepare()).empty,String(change));assert.equal((await t.optimize()).skipped,1,String(change));
    assert.deepEqual(els,before);assert.equal(t.writes.length,0);
  }
  for(const locks of [{t:true},{e:true}]){
    const t=editor(pair(),[],locks);assert.ok((await t.prepare()).empty);assert.equal((await t.optimize()).reasons.locked,1);assert.equal(t.writes.length,0);
  }
});
test("an end-pinned or protected label skips only that link and does not block independent safe arrows",async()=>{
  for(const operation of ["organize","optimize"])for(const position of [0,1,.5]){
    const fixed=pair("fixed-",1800,position);if(position===.5)fixed[3].locked=true;
    const els=[...pair(),...fixed],t=editor(els),result=await t[operation]();
    if(operation==="organize"){assert.equal(result.pinned,2);assert.equal(result.rerouted,1);}
    else{assert.equal(result.changed,1);assert.equal(result.skipped,1);}
    for(const e of fixed)assert.equal(t.get(e.id),e);
    checkBinding(t,els);
  }
});
test("a distant unsupported or damaged fixed link remains protected without blocking the selection",async()=>{
  for(const operation of ["organize","optimize"])for(const damage of [
    ([,,,l])=>l.labelPosition=NaN,([,,e])=>e.points[1]=null,
    ([,,e])=>e.roundness={type:2},([,,e])=>e.points.length=1
  ]){
    const fixed=pair("fixed-",1800,.5);damage(fixed);
    const els=[...pair(),...fixed],t=editor(els,["e"]),result=await t[operation]();
    assert.ok(result.changed,String(damage));checkBinding(t,els);
    for(const e of fixed)assert.equal(t.get(e.id),e);
  }
  const wire={...item("fixed","arrow",270,45,100,0),points:[[0,0],[100,0]],locked:true};
  const l=bindText(wire,"fixed-t","unmeasurable",80,28,NaN);
  const t=editor([...pair(),wire,l],["e"]);
  assert.equal((await t.optimize()).reasons.obstructed,1,"reserve the entire uncertain span when it is nearby");
  assert.equal(t.writes.length,0);
});
test("a deleted duplicate of a live label cannot receive that label's patch",async()=>{
  const els=pair();els.push({...els[3],isDeleted:true});
  const t=editor(els);await assert.rejects(t.prepare(),/repeated ID/);await assert.rejects(t.optimize(),/repeated ID/);
  assert.equal(t.writes.length,0);
});
test("1,140 connected nodes, 1,400 labelled arrows: both user commands and a tiny local selection",async()=>{
  const els=lattice(),m=org.inventory(els,[],{});
  assert.equal(m.nodes.size,1140);assert.equal(m.edges.size,1400);assert.equal(m.edgeLabels.size,1400);
  const map=editor(els),organized=await map.organize();
  assert.equal(organized.fit,1140);assert.equal(organized.rerouted,1400);
  assert.equal((await map.organize()).changed,0);assert.equal(map.writes.length,1);
  const selected=editor(els,els.map(e=>e.id)),plan=await selected.prepare();
  assert.equal(plan.graph.nodes.length,1140);assert.equal(plan.graph.edges.length,1400);
  assert.equal((await selected.organize(plan)).rerouted,1400);assert.equal(selected.writes.length,1);
  const whole=editor(els),r=await whole.optimize();
  assert.deepEqual(r,{changed:1400,unchanged:0,skipped:0,reasons:{}});
  assert.equal((await whole.optimize()).changed,0);assert.equal(whole.writes.length,1);
  const local=editor(els,["n0"]),p=await local.prepare();
  assert.equal(p.graph.nodes.length,1);assert.equal(p.graph.edges.length,0);
  assert.ok(p.graph.obstacles.length>5000);
  const result=await local.organize(p);assert.equal(result.fit,1);
  assert.equal(local.writes.length,1);
  const edited=new Set(["n0","title0","e0","caption0"]);
  for(const [i,e] of local.all().entries())if(!edited.has(e.id))assert.equal(e,els[i]);
});
test("a tiny selection on a dense map can compact fixed owner/text pairs, never dropping the real label extent",()=>{
  const els=lattice(),index=new Map(els.map(e=>[e.id,e]));
  for(let i=1;i<=1600;i++){
    const k=1+(i-1)%1399,id="extra"+i;
    const e={...index.get("e"+k),id,boundElements:[]};
    for(const b of [e.startBinding,e.endBinding])index.get(b.elementId).boundElements.push({id,type:"arrow"});
    els.push(e,bindText(e,"extra-t"+i,"alternate",105,28,.25));
  }
  const m=org.inventory(els,["n0"],{});
  assert.equal(els.length,8280);assert.equal(m.obstacles.length,4138);
  const box=m.obstacles.find(o=>o.id==="extra1"),l=m.all.get("extra-t1"),at=org.arrowLabelPosition(m.all.get("extra1"),l);
  assert.ok(box.x<=at.x-5&&box.y<=at.y-5&&box.x+box.width>=at.x+l.width+5&&box.y+box.height>=at.y+l.height+5);
});
test("oversized selections, link counts, obstacle counts and scenes fail before a transaction",async()=>{
  const nodes=Array.from({length:1537},(_,i)=>item("n"+i,"rectangle",0,0,100,80));
  assert.throws(()=>org.inventory(nodes,nodes.map(n=>n.id),{}),/1,536/);
  const [a,b,prototype]=pair();a.boundElements=[];b.boundElements=[];
  const links=Array.from({length:4609},(_,i)=>{
    const id="e"+i;
    for(const n of [a,b])n.boundElements.push({id,type:"arrow"});
    return {...prototype,id,boundElements:[]};
  });
  assert.throws(()=>org.inventory([a,b,...links],[],{}),/4,608/);
  const fixed=Array.from({length:6001},(_,i)=>item("i"+i,"image",0,0,1,1));
  assert.throws(()=>org.inventory([...pair(),...fixed],["e"],{}),/6,000/);
  const huge=Array(12001).fill(a);
  assert.throws(()=>org.inventory(huge,[],{}),/too large/);
  await assert.rejects(opt.plan(huge,[]),/12,000/);
});
test("Optimize shifts a clear line when just its caption hits a wall, and leaves short unreadable links alone",async()=>{
  const els=pair("",0,.5),wall=item("wall","rectangle",306,66,30,28);
  els[3].height=28;els.push(wall);
  const t=editor(els);assert.equal((await t.optimize()).changed,1);checkBinding(t,els);
  const l=t.get("t");assert.ok(l.y+l.height+5<wall.y);assert.equal(t.get("wall"),wall);
  for(const offset of [0,35]){
    const close=pair("",0,.5,204);close[1].y+=offset;close[3].width=160;const locked=editor(close);
    assert.equal((await locked.optimize()).reasons.obstructed,1);assert.equal(locked.writes.length,0);
  }
});
test("parallel labelled wires reserve distinct readable corridors regardless of input order",async()=>{
  const [a,b,e,l]=pair("",0,.5),f={...structuredClone(e),id:"f",boundElements:[]};
  const m=bindText(f,"m","parallel",75,18,.5);l.height=18;
  for(const n of [a,b]){n.height=160;n.boundElements.push({id:"f",type:"arrow"});}
  let expected;
  for(const items of [[a,b,e,l,f,m],[m,f,e,l,b,a]]){
    const t=editor(items);assert.equal((await t.optimize()).changed,2);
    const paths=["e","f"].map(id=>world(t.get(id)));assert.ok(Math.abs(paths[0][0][1]-paths[1][0][1])>=30);
    if(expected)assert.deepEqual(paths,expected);expected=paths;
    assert.equal((await t.optimize()).changed,0);assert.equal(t.writes.length,1);
  }
});
test("unselected native ink, including a fixed unbound wire and an arrowhead, can veto a projected label",async()=>{
  const els=pair("",0,.5),a=els[2];a.points=[[0,0],[352,0]];a.height=0;
  const wire={...item("fixed","arrow",320,-100,0,300),points:[[0,0],[0,300]],locked:true};
  const check=items=>org.verifyRoutes(items,new Map(),["e"]);
  await check(els);
  await assert.rejects(check([...els,wire]),e=>e.organizeInkConflict&&e.arrowId==="fixed"&&e.obstacleId==="t");
  try{
    setMetrics({...basic,ink:e=>[...basic.ink(e),{type:"fillPath",width:0,ops:[
      {op:"move",data:[175,-35]},{op:"lineTo",data:[197,35]},{op:"lineTo",data:[151,35]}]}]});
    await assert.rejects(check(els),e=>e.organizeInkConflict&&e.arrowId==="e"&&e.obstacleId==="t");
  }finally{setMetrics(basic);}
});
test("Optimize finds another straight corridor when fixed bends would cut through a caption",async()=>{
  const wire={...item("fixed","arrow",280,-110,80,155),points:[[0,0],[0,155],[80,155],[80,0]],locked:true};
  const els=[...pair("",0,.5),wire],t=editor(els,["e"]);
  assert.equal((await t.optimize()).changed,1);checkBinding(t,els);
  assert.ok(t.get("t").y-5>45);assert.equal(t.get(wire.id),wire);
  assert.equal((await t.optimize()).changed,0);
});
test("a fixed curve can bow through a caption even when every chord misses; only that proposed pair is rejected",async()=>{
  const wire={...item("curve","arrow",255,-450,130,460),points:[[0,0],[35,460],[95,460],[130,0]],
    roundness:{type:2},locked:true,startArrowhead:null,endArrowhead:null};
  const stub={...basic,ink:e=>e.id==="curve"?[{type:"path",width:2,ops:[
    {op:"move",data:[35,460]},{op:"bcurveTo",data:[50,520,80,520,95,460]}
  ]}]:basic.ink(e)};
  try{
    for(const metrics of [stub,native].filter(Boolean)){
      setMetrics(metrics);
      const protectedPair=pair("",0,.5),els=[...pair("safe-",600),...protectedPair,wire];
      const t=editor(els,["e","safe-e"]),r=await t.optimize();
      assert.equal(r.changed,1);assert.equal(r.reasons.obstructed,1);
      for(const fixed of [...protectedPair,wire])assert.equal(t.get(fixed.id),fixed);
      checkBinding(t,els);
    }
  }finally{setMetrics(basic);}
});
test("a rejected caption returns to its old path, forcing re-verification of nearby edits but not undoing safe independent routes",async()=>{
  const first=pair("a-",0,null),second=pair("b-",300,null),safe=pair("c-",640,null);
  second[2].points[1][1]=-300;second[2].height=300;
  const wall=item("wall","rectangle",300,393,40,20),els=[...first,...second,...safe,wall];
  try{
    setMetrics({...basic,ink:e=>e.id==="b-e"&&e.points.length===2?[{type:"path",width:3,ops:[
      {op:"move",data:[0,0]},{op:"bcurveTo",data:[80,72,272,72,352,0]}]}]:basic.ink(e)});
    const {patches,result}=await opt.plan(els,[]);
    assert.equal(result.changed,1);assert.equal(result.reasons.obstructed,2);
    assert.deepEqual([...patches.keys()].sort(),["c-e","c-t"]);
  }finally{setMetrics(basic);}
});
test("a long chain of reverted captions is bounded and does not cancel a safe independent Optimize edit",async()=>{
  const els=[];
  for(let i=0;i<12;i++){
    const row=pair("row"+i+"-",i*300,null);
    if(i){row[2].points[1][1]=-300;row[2].height=300;}
    els.push(...row);
  }
  els.push(...pair("free-",7000,null),item("wall","rectangle",300,3393,40,20));
  try{
    setMetrics({...basic,ink:e=>e.id==="row11-e"&&e.points.length===2?[{type:"path",width:3,ops:[
      {op:"move",data:[0,0]},{op:"bcurveTo",data:[80,72,272,72,352,0]}]}]:basic.ink(e)});
    const t=editor(els),result=await t.optimize();
    assert.equal(result.changed,1);assert.equal(result.reasons.obstructed,12);assert.equal(t.writes.length,1);
    for(const e of els)if(!["free-e","free-t"].includes(e.id))assert.equal(t.get(e.id),e);
    assert.equal(t.get("free-e").points.length,2);
    await org.verifyRoutes(t.all(),new Map(),["free-e"]);
  }finally{setMetrics(basic);}
});
test("a malformed worker path which hides a label under its endpoint retries, then cancels with zero history entries",async()=>{
  const t=editor(pair("",0,null),["e"]),p=await t.prepare();
  const layout={ok:true,positions:p.graph.nodes,routes:[{id:"e",points:[[140,45],[155,45],[500,45]]}]};
  for(let i=1;i<org.inkRetryClearance.length;i++)assert.equal((await t.commit(p,layout)).graph.inkClearance,org.inkRetryClearance[i]);
  await assert.rejects(t.commit(p,layout),/label/i);assert.equal(t.writes.length,0);
});
test("clear managed routes survive a narrower repeat, never a manual edit, stale label, explicit selection or new obstruction",async()=>{
  const stub={...basic,canonicalRoute:({x,y,points,width,height})=>({x,y,points,width,height})};
  try{
    for(const metrics of [stub,native].filter(Boolean)){
      setMetrics(metrics);
      const original=editor(pair("",0,.5));assert.equal((await original.optimize()).changed,1);
      for(const mode of ["repeat","manual","binding","staleText","selected","shape","foreign"]){
        const els=structuredClone(original.all()),e=els[2],l=els[3];
        if(mode==="manual"){e.points[1][1]+=3;e.height=3;Object.assign(l,org.arrowLabelPosition(e,l));}
        if(mode==="binding")e.startBinding.fixedPoint[1]=.4;
        if(mode==="staleText")l.x++;
        if(mode==="foreign"){
          const f={...item("fixed","arrow",185,45,60,0),points:[[0,0],[60,0]],locked:true,startArrowhead:null,endArrowhead:null};
          els.push(f,bindText(f,"fixed-t","fixed",30,20,.5));
        }
        const t=editor(els,mode==="selected"?["e"]:[]),p=await t.prepare();
        const shift=mode==="shape"?20:0;
        const layout={ok:true,positions:p.graph.nodes.map(n=>n.id!=="b"?n:{...n,x:n.x+shift}),
          routes:[{id:"e",points:[[140,78],[500+shift,78]]}],metrics:{components:[{solver:"retain-clear-map"}]}};
        const r=await t.commit(p,layout);
        assert.equal(t.writes.length,mode==="repeat"?0:1,mode);assert.equal(r.rerouted,mode==="repeat"?0:1,mode);
        if(mode==="foreign")assert.equal(t.get("fixed-t"),els.at(-1));
      }
    }
  }finally{setMetrics(basic);}
});
test("pinned native curve geometry preserves legacy, centered, and dragged labels at their actual rendered coordinates",
  {skip:native?false:"Build editor-deps to load the native metric bundle"},async()=>{
    try{
      setMetrics(native);
      const [,,preview,caption]=pair("",0,.5);
      const old=org.arrowLabelPosition(preview,caption);
      preview.points[1][1]+=50;
      near(org.arrowLabelPosition(preview,caption).y,old.y+50);
      for(const position of [null,.3,.5,.7]){
        const els=pair("",0,position,650);els[2].roundness={type:2};els[2].roughness=1;
        const t=editor(els,["e"]),p=await t.prepare();
        assert.equal(p.graph.edges[0].rounded,true);assert.equal(p.graph.edges[0].startGap,6);
        const points=[[140,45],[275,-148],[385,-110],[650,45]];
        const result=await t.commit(p,{ok:true,positions:p.graph.nodes,routes:[{id:"e",points}]});
        assert.equal(result.rerouted,1);checkBinding(t,els);
        const l=t.get("t"),map=new Map(t.all().map(e=>[e.id,e])),rect=native.nativeBounds(l,map);
        near(l.x,rect[0]);near(l.y,rect[1]);
        if(position==null)assert.ok(Math.abs(l.y+l.height/2+129)>1,"curve arc is not the linear midpoint");
        const clean=editor(t.all(),["e"]);assert.equal((await clean.optimize()).changed,1);
        checkBinding(clean,t.all());assert.equal((await clean.optimize()).changed,0);
      }
    }finally{setMetrics(basic);}
  });

test("Optimize keeps a shorter clear straight line, but a blocked line or a covered tip can take a longer alternate",async()=>{
  try{
    for(const metrics of [basic,native].filter(Boolean))for(const mode of ["clear","blocked","covered"]){
      setMetrics(metrics);
      const els=pair("",0,.5,245),[a,b,e,l]=els;
      a.height=b.height=250;
      Object.assign(l,{width:45,height:18,text:"short",originalText:"short"});
      const f=mode==="covered"?.5:.35,dy=250*(1-2*f);
      Object.assign(e,{roughness:0,strokeWidth:2,x:146,y:f*250,width:93,height:dy,points:[[0,0],[93,dy]]});
      e.startBinding.fixedPoint=[1,f];e.endBinding.fixedPoint=[0,1-f];
      if(mode==="blocked")els.push(item("wall","rectangle",154,95,9,11));
      if(metrics.canonicalRoute)Object.assign(e,metrics.canonicalRoute(e,new Map(els.map(o=>[o.id,o]))));
      Object.assign(l,org.arrowLabelPosition(e,l));
      const t=editor(els,["e"]),check=()=>org.verifyRoutes(t.all(),new Map(),["e"]);
      if(mode==="clear"){
        await check();assert.equal((await t.optimize()).unchanged,1);
        assert.equal(t.writes.length,0);assert.equal(t.get("e"),e);
      }else{
        await assert.rejects(check(),err=>err.organizeInkConflict&&err.obstacleId===(mode==="covered"?"t":"wall"));
        assert.equal((await t.optimize()).changed,1);checkBinding(t,els);
        assert.ok(Math.hypot(...t.get("e").points[1])>Math.hypot(...e.points[1]));await check();
      }
    }
  }finally{setMetrics(basic);}
});

test("Optimize keeps a shorter clear bent or curved path and can still fix a blocked or detached original",async()=>{
  try{
    for(const metrics of [basic,native].filter(Boolean))for(const rounded of metrics===native?[false,true]:[false]){
      setMetrics(metrics);
      for(const mode of ["clear","blocked","bow","detached","shortcut","diamond"]){
        if(mode==="diamond"&&!metrics.canonicalRoute)continue;
        const a=item("a","rectangle",0,0,120,400),b=item("b","rectangle",620,0,120,400);
        const dx=mode==="detached"?424:488;
        const e={...item("e","arrow",126,130,dx,140),roundness:rounded?{type:2}:null,
          points:[[0,0],[164,0],[324,140],[dx,140]],startArrowhead:null,endArrowhead:"arrow",elbowed:false,
          startBinding:{elementId:"a",fixedPoint:[1,.325],mode:"orbit"},
          endBinding:{elementId:"b",fixedPoint:[0,.675],mode:"orbit"},customData:{foreign:"untouched"}};
        for(const n of [a,b])n.boundElements.push({id:"e",type:"arrow"});
        const l=bindText(e,"t","if",18,20,.5),els=[a,b,e,l];
        if(mode!=="shortcut")els.push(item("first","rectangle",210,150,60,250),item("second","rectangle",470,0,60,250));
        if(mode==="diamond"){
          for(const n of [a,b])Object.assign(n,{type:"diamond",y:-100,height:600});
          els[4].height=els[5].height=350;els[5].y=-100;
          e.startBinding.fixedPoint=[1-70/600,.5-70/600];e.endBinding.fixedPoint=[70/600,.5+70/600];
          Object.assign(e,metrics.canonicalRoute(e,new Map(els.map(o=>[o.id,o]))));
        }
        Object.assign(l,org.arrowLabelPosition(e,l));
        if(mode==="blocked")els.push(item("block","rectangle",155,125,16,10));
        // This tiny obstacle clears every chord, but not the native curve.
        if(mode==="bow")els.push(item("bow","rectangle",210,117,6,5));
        const t=editor(els,["e"]),check=()=>org.verifyRoutes(t.all(),new Map(),["e"]);
        const blocked=mode==="blocked"||mode==="bow"&&rounded;
        if(blocked)await assert.rejects(check(),err=>err.obstacleId===(mode==="bow"?"bow":"block"));
        else await check();
        const r=await t.optimize();
        if(!blocked&&mode!=="detached"&&mode!=="shortcut"){
          assert.equal(r.unchanged,1);assert.equal(t.writes.length,0);
          assert.equal(t.get(e.id),e);assert.equal(t.get(l.id),l);
        }else{
          assert.equal(r.changed,1);checkBinding(t,els);await check();
          const next=t.get(e.id);assert.equal(next.points.length,2);
          const oldLength=164+Math.hypot(160,140)+dx-324;
          assert.equal(Math.hypot(...next.points[1])<oldLength,mode==="shortcut");
          assert.equal((await t.optimize()).changed,0);assert.equal(t.writes.length,1);
        }
      }
    }
  }finally{setMetrics(basic);}
});

test("Optimize recognizes both saved and native-resolved inside midpoint anchors",
  {skip:native?false:"Build editor-deps for native midpoint projection"},async()=>{
    try{
      setMetrics(native);
      for(const f of [.49,.49991,.5,.50009,.51])for(const h of [290,270]){
        const a=item("a","rectangle",0,0,120,400),b=item("b","rectangle",620,0,120,400);
        const e={...item("e","arrow",120,f*400,494,345-f*400),points:[[0,0],[494,345-f*400]],
          startArrowhead:null,endArrowhead:"arrow",elbowed:false,
          startBinding:{elementId:"a",fixedPoint:[1,f],mode:"inside"},
          endBinding:{elementId:"b",fixedPoint:[0,.8625],mode:"orbit"}};
        for(const n of [a,b])n.boundElements.push({id:"e",type:"arrow"});
        const l=bindText(e,"t","if",18,20,.5),els=[a,b,e,l,item("wall","rectangle",470,0,60,h)];
        Object.assign(e,native.canonicalRoute(e,new Map(els.map(o=>[o.id,o]))));
        Object.assign(l,org.arrowLabelPosition(e,l));
        await org.verifyRoutes(els,new Map(),[e.id]);
        const t=editor(els,[e.id]),r=await t.optimize();
        assert.equal(t.get(e.id).startBinding,e.startBinding);
        if(h===290){
          assert.equal(r.unchanged,1);assert.equal(t.writes.length,0);
        }else{
          assert.equal(r.changed,1);assert.ok(Math.hypot(...t.get(e.id).points[1])<Math.hypot(...e.points[1]));
          await org.verifyRoutes(t.all(),new Map(),[e.id]);
        }
      }
    }finally{setMetrics(basic);}
  });

test("both commands measure cold imported captions only after fonts load, and respect a stale-board guard",async()=>{
  for(const command of ["organize","optimize"])for(const stale of [false,true]){
    const els=pair("",0,.5),l=els[3];
    Object.assign(l,{width:4,height:8,text:"start",originalText:"start"});
    let loaded=false;
    const doc={createElement:()=>({getContext:()=>({})}),fonts:{
      check:()=>loaded,load:async(css,text)=>{assert.equal(text,l.text);loaded=true;}
    }};
    const guard=()=>{if(stale&&loaded)throw Error("board changed");};
    const run=()=>command==="organize"?org.prepare(els,[],{},{},doc,guard):opt.plan(els,[],{},guard,doc);
    if(stale)await assert.rejects(run(),/board changed/);
    else{
      const plan=await run();
      const dims=command==="organize"?plan.graph.edges[0].label:plan.patches.get(l.id);
      assert.equal(dims.width,45);assert.equal(dims.height,20);
    }
    assert.ok(loaded);assert.equal(l.width,4);assert.equal(l.height,8);
  }
});

test("real native Undo and Redo keep projected wraps, explicit newlines, bindings and visible tips",
  {skip:native&&fs.existsSync(path.join(__dirname,"../editor-deps/node_modules/@excalidraw/history"))?false:"Build editor-deps for native history"},async()=>{
    const E=require("../editor-deps/node_modules/@excalidraw/element");
    const H=require("../editor-deps/node_modules/@excalidraw/history");
    // Only the glyph advances are synthetic. Use the pinned text wrapper,
    // sizing, Bézier bounds, marker paths, binding projection and history.
    const env={textMetrics:{getLineWidth:s=>s.length*9}};
    const wrap=(l,max)=>{
      const font=l.fontSize+"px Arial",text=E.wrapText(l.originalText,font,max,env);
      return {text,...E.measureText(text,font,l.lineHeight,env)};
    };
    const map=items=>new Map(structuredClone(items).map(e=>[e.id,e]));
    const opts={excludedProperties:new Set(["version","versionNonce"]),renderEnvironment:env};
    const long=Array(12).fill("between").join(" "),multi="First line\n"+long+"\nLast line";
    try{
      E.setCustomTextMetricsProvider(env.textMetrics);setMetrics({...native,wrap});
      for(const [command,words,distance,h=0,x=0,fraction=.5] of [
        ["organize",long,1800],["organize","relation between two drawings",650],["organize",multi,1800,0,0,.35],
        ["optimize",long,1800,205],["optimize",long,1800,380],["optimize",multi,1800,430],
        ["optimize",long,1800,500,650,.35]
      ]){
        const els=pair("",0,fraction,distance),[,b,e,l]=els;
        if(h){
          b.x=x;b.y=h;
          Object.assign(e,{x:146,y:45,width:1500,height:h,points:[[0,0],[1500,0],[1500,h],[x,h]]});
          e.endBinding.fixedPoint=[1,.5];
        }
        els.forEach((obj,i)=>obj.index="a"+i);
        Object.assign(e,native.canonicalRoute(e,map(els)));l.originalText=words;
        Object.assign(l,wrap(l,E.getBoundTextMaxWidth(e,l)));Object.assign(l,org.arrowLabelPosition(e,l));
        await org.verifyRoutes(els,new Map(),["e"]);
        const t=editor(els),p=command==="organize"?await t.prepare():null;
        if(p){
          assert.doesNotMatch(JSON.stringify(p.graph),/between|drawings|First line/);
          assert.ok(p.graph.edges[0].label.height>=wrap(l,11*l.fontSize).height);
        }
        const r=await t[command](p);
        if(h===205){
          assert.equal(r.reasons.obstructed,1);assert.equal(t.writes.length,0);
          assert.equal(t.get("e"),e);assert.equal(t.get("t"),l);continue;
        }
        assert.ok(r.changed);assert.equal(t.writes.length,1);assert.equal(t.writes[0].captureUpdate,"IMMEDIATELY");
        const before=map(els),after=map(t.all()),placed=t.get(l.id);
        const delta=H.ElementsDelta.calculate(before,after);
        const [undo]=delta.inverse().applyTo(after,after,opts);
        const [redo]=delta.applyTo(structuredClone(undo),undo,opts);
        assert.equal(undo.get(l.id).originalText,words);assert.equal(undo.get(e.id).points.length,e.points.length);
        assert.ok(placed.height>l.height,"fixture changes the required line count");
        for(const current of [map(t.all()),redo]){
          const arrow=current.get(e.id),label=current.get(l.id),expected=wrap(label,E.getBoundTextMaxWidth(arrow,label));
          assert.equal(label.text,expected.text);assert.equal(label.text,placed.text);
          near(label.width,expected.width);near(label.height,expected.height);near(label.x,placed.x);near(label.y,placed.y);
          for(const key of ["containerId","originalText","fontFamily","fontSize","labelPosition","strokeColor","customData"])
            assert.deepEqual(label[key],l[key],key);
          assert.deepEqual(arrow.boundElements,e.boundElements);
          await org.verifyRoutes([...current.values()],new Map(),[e.id]);
        }
        assert.equal((await t[command]()).changed,0);assert.equal(t.writes.length,1);
      }
    }finally{E.setCustomTextMetricsProvider(undefined);setMetrics(basic);}
  });
