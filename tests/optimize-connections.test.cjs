"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const S=require("../extension/editor-connections.js");
require("../extension/editor-organize.js");require("../extension/editor-core.js");
const near=(x,y,tol=1e-5)=>assert.ok(Math.abs(x-y)<tol,x+" vs "+y);
const node=(id,x,y,width=100,height=80,type="rectangle")=>({id,type,x,y,width,height,angle:0,groupIds:[],frameId:null,strokeWidth:1,roughness:0,boundElements:[],version:1,versionNonce:1,updated:1});
const bind=(n,f)=>({elementId:n.id,mode:"orbit",gap:0,fixedPoint:f});
function link(a,b,id){const e={...node(id,a.x,a.y,140,72,"arrow"),points:[[0,0],[91,14],[140,72]],startBinding:bind(a,[.1,.3]),endBinding:bind(b,[.95,.8]),startArrowhead:null,endArrowhead:"arrow",strokeStyle:"dashed",customData:{appFlag:true}};
  for(const s of new Set([a,b]))s.boundElements.push({id,type:"arrow"});return e;}
function points(e){return e.points.map(([x,y])=>[x+e.x,y+e.y]);}
global.RevFitMetrics={ink:e=>[{type:"path",width:e.strokeWidth,ops:e.points.map((p,i)=>({op:i?"lineTo":"move",data:p}))}]};
const plan=(els,ids=[],locks={})=>S.plan(els,ids,locks);
const apply=(els,r)=>els.map(e=>r.patches.has(e.id)?{...e,...r.patches.get(e.id)}:e);
test("offset parallel faces choose the shortest horizontal line inside the overlap, retain foreign metadata; second press no-op",async()=>{
  const a=node("a",0,0,120,130),b=node("b",250,90,100,80),e=link(a,b,"e"),els=[a,b,e],snap=structuredClone(els);
  const r=await plan(els),out=apply(els,r);assert.equal(r.result.changed,1);assert.deepEqual(points(out[2]),[[120,110],[250,110]]);assert.equal(out[0],a);assert.equal(out[1],b);
  assert.deepEqual(els,snap);assert.equal(out[2].customData.appFlag,true);assert.equal(out[2].endBinding.elementId,"b");assert.equal(out[2].strokeStyle,e.strokeStyle);
  assert.deepEqual((await plan(out)).result,{changed:0,skipped:0,unchanged:1,reasons:{}});
});
test("one selected node targets incident arrows, one selected arrow only itself, unrelated or stale selection never falls back to all",async()=>{
  const a=node("a",0,0),b=node("b",300,0),c=node("c",0,300),es=[...[[a,b,"ab"],[a,c,"ac"],[b,c,"bc"]].map(args=>link(...args))],all=[a,b,c,...es];
  for(const [ids,expected] of [[["a"],["ab","ac"]],[["bc"],["bc"]],[["missing"],[]],[[],["ab","ac","bc"]]])assert.deepEqual([...(await plan(all,ids)).patches.keys()],expected);
});
test("closest pair is exact for diamond, rounded rectangle and elliptical vertical/horizontal tips, rotates with scene",()=>{
 for(const t of ["ellipse","diamond","rectangle"]){const n=node("a",0,0,140,80,t),m=node("b",260,-20,80,120,t);n.roundness=m.roundness={type:3};
  const [p,q]=S.closestPair(S.body(n),S.body(m));near(p[0],140);near(q[0],260);near(p[1],40);near(q[1],40);
  const theta=.47,c=Math.cos(theta),s=Math.sin(theta),rot=([x,y])=>[x*c-y*s,x*s+y*c],R=e=>{const [x,y]=rot([e.x+e.width/2,e.y+e.height/2]);return {...e,x:x-e.width/2,y:y-e.height/2,angle:theta};};
  const [P,Q]=S.closestPair(S.body(R(n)),S.body(R(m)));near(Math.hypot(Q[0]-P[0],Q[1]-P[1]),120,1e-4);
 }
});
test("curved outlines: distance agrees with independent densely sampled perimeter pairs",()=>{
 const a=node("a",0,0,230,50,"ellipse"),b=node("b",180,170,90,160,"ellipse");a.angle=.6;b.angle=-.62;
 const [p,q]=S.closestPair(S.body(a),S.body(b)),L=Math.hypot(p[0]-q[0],p[1]-q[1]);
 const samples=e=>Array.from({length:680},(_,i)=>{const rad=2*Math.PI*i/680,x=e.width/2*Math.cos(rad),y=e.height/2*Math.sin(rad);return [e.x+e.width/2+x*Math.cos(e.angle)-y*Math.sin(e.angle),e.y+e.height/2+x*Math.sin(e.angle)+y*Math.cos(e.angle)];});
 const u=samples(a),v=samples(b);let min=Infinity;for(const p of u)for(const q of v)min=Math.min(min,Math.hypot(p[0]-q[0],p[1]-q[1]));near(L,min,.015);
});
test("partially occluded parallel corridor shifts to another shortest horizontal line; full-height obstruction leaves manual path untouched",async()=>{
 let a=node("a",0,0,100,100),b=node("b",300,0,100,100),e=link(a,b,"e"),wall=node("wall",160,35,20,30);
 let r=await plan([a,b,e,wall]),p=points({...e,...r.patches.get("e")});near(p[0][1],p[1][1]);near(p[1][0]-p[0][0],200);assert.ok(p[0][1]<35||p[0][1]>65);
 wall.y=-100;wall.height=300;r=await plan([a,b,e,wall]);assert.equal(r.result.reasons.obstructed,1);assert.equal(r.patches.size,0);
});
test("inside port is fixed; orphan labels, elbows, self, locks, one-sided and broken backlinks stay intact",async()=>{
 const a=node("a",0,0),b=node("b",300,50),e=link(a,b,"e");e.startBinding={...e.startBinding,mode:"inside",fixedPoint:[.25,.25]};
 const [p]=points({...e,...(await plan([a,b,e])).patches.get("e")});assert.deepEqual(p,[25,20]);
 for(const make of [x=>x.locked=true,x=>x.elbowed=true,x=>x.fixedSegments=[1],x=>x.boundElements=[{type:"text",id:"label"}],x=>x.endBinding={...x.endBinding,elementId:"a"},x=>x.startBinding=null]){
  const copy=structuredClone(e);make(copy);const r=await plan([a,b,copy]);assert.equal(r.patches.size,0);assert.equal(r.result.skipped,1);
 }
 assert.equal((await plan([a,b,e],[],{e:true})).result.reasons.locked,1);
 const bad={...b,boundElements:[]};assert.equal((await plan([a,bad,e])).result.reasons.binding,1);
});
test("native-ink-only collision excludes that arrow, not a valid arrow on another part of the board",async()=>{
 const a=node("a",0,0),b=node("b",300,0),c=node("c",0,300),d=node("d",300,300),bad=link(a,b,"ab"),ok=link(c,d,"cd"),wall=node("wall",190,75,20,10),saved=global.RevFitMetrics;
 try{global.RevFitMetrics={ink:e=>e.id!=="ab"?saved.ink(e):[{type:"path",width:1,ops:[{op:"move",data:[0,0]},{op:"bcurveTo",data:[80,60,120,60,200,0]}]}]};
 const r=await plan([a,b,c,d,bad,ok,wall]);assert.deepEqual([...r.patches.keys()],["cd"]);assert.equal(r.result.reasons.obstructed,1);
 }finally{global.RevFitMetrics=saved;}
});
test("real adapter uses current native selection, one history transaction, no writes on repeat or view-only",async()=>{
 const a=node("a",0,0),b=node("b",250,50),e=link(a,b,"e"),ui={selectedElementIds:{e:true},lockedMultiSelections:{},activeTool:{type:"selection"}},writes=[];
 let els=[a,b,e];const api={getAppState:()=>ui,getSceneElements:()=>els,getFiles:()=>({}),addFiles(){},updateScene:p=>{writes.push(p);els=p.elements;},onChange:()=>()=>{}};
 const ed=RevEditorCore.adapter(api,{querySelector:()=>null},()=>{});assert.equal((await ed.command({type:"optimizeConnections"})).changed,1);assert.equal(writes[0].captureUpdate,"IMMEDIATELY");assert.equal(writes[0].appState,undefined);
 assert.equal((await ed.command({type:"optimizeConnections"})).unchanged,1);assert.equal(writes.length,1);
 ui.viewModeEnabled=true;assert.throws(()=>ed.command({type:"optimizeConnections"}));assert.equal(writes.length,1);
});
test("rotated overlapping owners do not receive a collapsed straight cut, including grazing contact",async()=>{
 const a=node("a",0,0,270,35,"ellipse"),b=node("b",37,-.5,270,35,"ellipse");a.angle=b.angle=.04;
 assert.equal((await plan([a,b,link(a,b,"ab")])).result.reasons.obstructed,1);
});
test("pane switch cancels an in-flight optimize with zero native writes",async()=>{
 const a=node("a",0,0),b=node("b",250,50),e=link(a,b,"e"),ui={selectedElementIds:{},lockedMultiSelections:{},activeTool:{type:"selection"}},writes=[],els=[a,b,e];
 const api={getAppState:()=>ui,getSceneElements:()=>els,getFiles:()=>({}),addFiles(){},updateScene:p=>writes.push(p),onChange:()=>()=>{}};
 const ed=RevEditorCore.adapter(api,{querySelector:()=>null},()=>{}),pending=ed.command({type:"optimizeConnections"});
 ed.command({type:"cancelOptimize"});await assert.rejects(pending,/changed/);assert.equal(writes.length,0);
});
test("in-place edits to a label, binding, waypoint or lock during Optimize cancel the entire write",async()=>{
 for(const mutate of [
  ({l})=>{l.labelPosition=.7;},({l})=>{l.text="Updated";},({l})=>{l.locked=true;},({l})=>{l.containerId=null;},
  ({e})=>{e.endBinding.fixedPoint[0]=.15;},({e})=>{e.points[1][0]=95;},({e})=>{e.strokeWidth=3;},
  ({e})=>{e.boundElements.pop();},({a})=>{a.boundElements.pop();}
 ]){
   const a=node("a",0,0),b=node("b",400,20),e=link(a,b,"e");
   const l={...node("l",110,20,62,20,"text"),text:"contains",originalText:"contains",containerId:e.id,fontSize:16};
   e.boundElements.push({id:l.id,type:"text"});
   const els=[a,b,e,l],writes=[],ui={selectedElementIds:{e:true},lockedMultiSelections:{},activeTool:{type:"selection"}};
   const api={getAppState:()=>ui,getSceneElements:()=>els,getFiles:()=>({}),addFiles(){},updateScene:p=>writes.push(p),onChange:()=>()=>{}};
   const ed=RevEditorCore.adapter(api,{querySelector:()=>null},()=>{}),pending=ed.command({type:"optimizeConnections"});
   mutate({a,b,e,l});await assert.rejects(pending,/changed/);assert.equal(writes.length,0);
 }
});
