/* Uses the actual planner, formatter and native editor adapter. The small
 * mock below records API writes; installed native undo is a separate test. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const ROOT=path.resolve(__dirname,".."), COMPOSE=process.env.REV_COMPOSED_ROOT?path.resolve(process.env.REV_COMPOSED_ROOT):ROOT;
const src=n=>require(fs.existsSync(path.join(COMPOSE,"extension",n))?path.join(COMPOSE,"extension",n):path.join(ROOT,"extension",n));
src("editor-fit.js");src("editor-organize.js");src("editor-core.js");const engine=src("organize-layout.js");
// Lightweight synthetic path provider for transaction-only tests. The browser
// track below uses ShapeCache and both actual native rough passes, not this shim.
globalThis.RevFitMetrics={font:e=>e.fontSize+"px Arial",wrap:(e,max)=>{const src=e.originalText,words=src.split(" "),lines=[""];for(const token of words){const i=lines.length-1,q=(lines[i]+" "+token).trim();if(lines[i]&&q.length*10>max)lines.push(token);else lines[i]=q;}return {text:lines.join("\n"),width:Math.max(...lines.map(x=>x.length*10)),height:lines.length*e.fontSize*e.lineHeight};},ink:e=>[{type:"path",width:e.strokeWidth||1,ops:e.points.map((p,i)=>({op:i?"lineTo":"move",data:p}))}]};
const blank=(id,type,x=0,y=0)=>({id,type,x,y,width:100,height:60,angle:0,locked:false,groupIds:[],frameId:null,isDeleted:false,version:3,versionNonce:100,updated:16,boundElements:[],strokeWidth:1,seed:74,link:"https://example.invalid/"});
function scene(){
  const b=blank("anchor","rectangle",40,150),a=blank("child","diamond",66,166),c=blank("child2","ellipse",91,172),out=[b,a,c];
  function link(s,t,id){s.boundElements.push({type:"arrow",id});if(s!==t)t.boundElements.push({type:"arrow",id});
    out.push({...blank(id,"arrow",s.x+4,s.y+4),width:21,height:6,points:[[0,0],[21,6]],startBinding:{elementId:s.id,mode:"orbit",fixedPoint:[1,.5],gap:3},endBinding:{elementId:t.id,mode:"orbit",fixedPoint:[0,.5],gap:3},startArrowhead:null,endArrowhead:"arrow",elbowed:false});}
  for(const [i,s] of [b,a,c].entries()){const l={...blank("label"+i,"text",s.x+5,s.y+5),containerId:s.id,fontFamily:2,fontSize:20+(i===0?12:0),lineHeight:1.25,textAlign:"center",verticalAlign:"middle",text:"old",originalText:["Research map","Read primary sources","Explain the finding"][i]};s.boundElements.push({type:"text",id:l.id});out.push(l);}
  link(b,a,"edgeA");link(b,c,"edgeB");out.push(blank("figure","image",9000,8000));return out;
}
function adapter(elems=scene()){
  let els=elems;const writes=[];
  const ui={selectedElementIds:{},activeTool:{type:"selection"},lockedMultiSelections:{}};
  const doc={createElement:()=>({getContext:()=>({font:"",measureText:t=>({width:t.length*10})})})};
  const api={getAppState:()=>ui,getSceneElements:()=>els.filter(x=>!x.isDeleted),getSceneElementsIncludingDeleted:()=>els,getFiles:()=>({}),addFiles(){},updateScene(v){writes.push(v);if(v.elements)els=v.elements;},onChange(){return()=>{};}};
  const ed=RevEditorCore.adapter(api,{ownerDocument:doc,querySelector:()=>null},()=>{});
  return {ed,writes,ui,doc,get:()=>els,
    prepare:async(ids)=>ed.command({type:"prepareOrganize",...(ids?{ids}:{})}),commit:async p=>ed.command({type:"commitOrganize",token:p.token,layout:engine.layoutMindmap(p.graph)})};
}
test("all map: real solver, native fit, single write, same geometry yields no second history entry, metadata and assets untouched", async()=>{
 const t=adapter(),g=t.get(),frozen=structuredClone(g),p=await t.prepare();assert.equal(p.graph.nodes.length,3);assert.deepEqual(t.get(),frozen);
 const r=await t.commit(p);assert.ok(r.moved>=1);assert.equal(r.fit,3);assert.equal(r.rerouted,2);assert.equal(t.writes.length,1);assert.equal(t.writes[0].captureUpdate,"IMMEDIATELY");assert.equal(t.writes[0].appState,undefined);
 assert.equal(t.get().at(-1),g.at(-1));assert.equal(t.get().find(e=>e.id==="label0").fontSize,32);
 assert.deepEqual(t.get().map(x=>[x.id,x.seed,x.link,x.groupIds,x.frameId,x.originalText,x.boundElements]),g.map(x=>[x.id,x.seed,x.link,x.groupIds,x.frameId,x.originalText,x.boundElements]));
 const first=structuredClone(t.get());assert.equal((await t.commit(await t.prepare())).changed,0);assert.deepEqual(t.get(),first);assert.equal(t.writes.length,1);
 const reload=adapter(structuredClone(first));assert.equal((await reload.commit(await reload.prepare())).changed,0);assert.equal(reload.writes.length,0);
});
test("native selection never implies consent to reorganize a connected neighbor or an unselected label owner",async()=>{
 const a=scene();for(const n of a){if(n.id==="child2"||n.id==="label2"){n.x+=900;n.y+=300;}if(n.id==="child"||n.id==="label1")n.x+=300;}
 // The shared scramble starts with its tips inside the boxes. Use the
 // actual outer ports after moving the child, before testing a local fit.
 Object.assign(a.find(e=>e.id==="edgeA"),{x:143,y:180,width:220,height:16,points:[[0,0],[220,16]]});
 const t=adapter(a);for(const chosen of [["figure"],["label2"],["nonexistent"]]){
  const p=await t.prepare(chosen);assert.equal(p.empty,true);assert.equal(t.writes.length,0);
 }
 const p=await t.prepare(["child"]);assert.deepEqual(p.graph.nodes.map(n=>n.id),["child"]);assert.deepEqual(p.graph.edges,[]);
 const r=await t.commit(p);assert.ok(r.changed);const after=t.get();
 for(const old of a)if(!["child","label1","edgeA"].includes(old.id))assert.equal(after.find(n=>n.id===old.id),old,old.id);
 assert.equal(after.find(n=>n.id==="edgeA").points.length,2);
 assert.deepEqual([after.find(n=>n.id==="edgeA").x,after.find(n=>n.id==="edgeA").y],[143,180]);
 assert.deepEqual(after.find(n=>n.id==="edgeA").startBinding,a.find(n=>n.id==="edgeA").startBinding);
});
test("an explicitly selected edge alone can reroute without moving or fitting either endpoint", async()=>{
 const a=scene(),remain=new Set(["anchor","child","edgeA","label0","label1"]);const base=a.filter(e=>remain.has(e.id));
 base.find(n=>n.id==="anchor").boundElements=base.find(n=>n.id==="anchor").boundElements.filter(r=>r.id!=="edgeB");
 base.find(n=>n.id==="child").x+=400;
 const t=adapter(base),p=await t.prepare(["edgeA"]);assert.ok(p.graph.nodes.every(n=>n.locked));
 const r=await t.commit(p);assert.equal(r.moved,0);assert.equal(r.fit,0);assert.ok(r.rerouted);
 for(const old of base)if(old.id!=="edgeA")assert.equal(t.get().find(e=>e.id===old.id),old);
 assert.equal((await t.commit(await t.prepare(["edgeA"]))).changed,0);
});
test("selected disconnected nodes form a stable nonoverlapping grid; no arrows invented or unselected objects moved",async()=>{
 const a=[blank("one","rectangle"),blank("two","rectangle"),blank("three","diamond"),blank("untouched","image",1010,1200)];
 const t=adapter(a),p=await t.prepare(["one","two","three"]),r=await t.commit(p);
 assert.ok(r.moved>=2);const b=t.get();assert.equal(b.length,4);assert.equal(b[3],a[3]);assert.ok(b.slice(0,3).every((n,i)=>b.slice(i+1,3).every(m=>n.x+n.width<=m.x||m.x+m.width<=n.x||n.y+n.height<=m.y||m.y+m.height<=n.y)));
 assert.equal((await t.commit(await t.prepare(["three","two","one"]))).changed,0);
});
test("selecting both ends of an unselected hand-routed arrow preserves its waypoint count, world-space bends and style",async()=>{
 const a=[blank("one","rectangle",0,0),blank("two","rectangle",240,0)];
 const arrow={...blank("by-hand","arrow",100,30),width:140,height:120,strokeStyle:"dashed",points:[[0,0],[48,-100],[90,-120],[140,0]],startBinding:{elementId:"one",mode:"orbit",fixedPoint:[1,.5],gap:4},endBinding:{elementId:"two",mode:"orbit",fixedPoint:[0,.5],gap:4}};
 a.forEach(s=>s.boundElements=[{id:arrow.id,type:"arrow"}]);a.push(arrow);const t=adapter(a),p=await t.prepare(["one","two"]);await t.commit(p);
 const r=t.get().find(e=>e.id===arrow.id),m=e=>e.points.slice(1,-1).map(([x,y])=>[e.x+x,e.y+y]);assert.deepEqual(m(r),m(arrow));assert.equal(r.points.length,4);assert.equal(r.strokeStyle,arrow.strokeStyle);assert.equal(r.customData,undefined);
});
function boundary(kind="rectangle",{inside=false,reverse=false,bend=false}={}){
 const mover=blank("moving","rectangle"),fixed={...blank("neighbor",kind,400,0),locked:true};
 const start=inside?50:104,end=inside?450:396;
 const points=[[start,30],...(bend?[[250,-90]]:[]),[end,30]];
 const bind=(e,x)=>({elementId:e.id,mode:inside?"inside":"orbit",fixedPoint:[inside ? .5 : x,.5],gap:4});
 const bindings=[bind(mover,1),bind(fixed,0)];
 if(reverse){points.reverse();bindings.reverse();}
 const [x,y]=points[0],arrow={...blank("link","arrow",x,y),width:end-start,height:bend?120:0,
   points:points.map(([u,v])=>[u-x,v-y]),startBinding:bindings[0],endBinding:bindings[1],startArrowhead:null,endArrowhead:"arrow"};
 for(const e of [mover,fixed])e.boundElements=[{type:"arrow",id:arrow.id}];
 return [mover,fixed,arrow];
}
// Feed a possible one-node packing into the actual commit adapter. Neither the
// outside endpoint nor the fixed wire is sent to the worker for re-routing.
async function moveOnly(t,x,y){
 const p=await t.prepare(["moving"]);
 assert.deepEqual(p.graph.nodes.map(n=>n.id),["moving"]);
 assert.deepEqual(p.graph.edges,[]);
 return t.ed.command({type:"commitOrganize",token:p.token,layout:{ok:true,positions:[{...p.graph.nodes[0],x,y}],routes:[]}});
}
test("local Organize refuses a back-face ray through an untouched owner, in either direction",async()=>{
 for(const type of ["rectangle","text","ellipse","diamond"])for(const reverse of [false,true]){
   const initial=boundary(type,{reverse}),t=adapter(initial),before=structuredClone(initial);
   await assert.rejects(moveOnly(t,600,0),/Include the arrow/);
   assert.equal(t.writes.length,0);assert.deepEqual(t.get(),before);
 }
 // A clear diagonal may cross the empty corner of the bounding box.
 for(const type of ["ellipse","diamond"]){
   const initial=boundary(type),t=adapter(initial);
   assert.ok((await moveOnly(t,390,-200)).changed);assert.equal(t.writes.length,1);
   assert.equal(t.get()[1],initial[1]);assert.equal(t.get()[2].endBinding,initial[2].endBinding);
 }
});
test("a fixed bend cannot be swallowed, and an inside anchor allows only its exit leg",async()=>{
 for(const reverse of [false,true]){
   for(const [x,inside] of [[200,false],[190,true],[200,true]]){
     const initial=boundary("rectangle",{bend:true,reverse,inside}),t=adapter(initial),before=structuredClone(initial);
     await assert.rejects(moveOnly(t,x,-120),/cross its own shape|collapsed/);
     assert.equal(t.writes.length,0);assert.deepEqual(t.get(),before);
   }
   const initial=boundary("rectangle",{bend:true,reverse,inside:true}),t=adapter(initial);
   assert.ok((await moveOnly(t,50,-100)).changed);assert.equal(t.writes.length,1);
   const e=t.get()[2],points=e.points.map(([x,y])=>[e.x+x,e.y+y]);
   assert.deepEqual(reverse?points.reverse():points,[[100,-70],[250,-90],[450,30]]);
   assert.equal(e.startBinding,initial[2].startBinding);assert.equal(e.endBinding,initial[2].endBinding);
 }
});
test("a curved preserved shaft cannot bow through its owner between clear waypoints",async()=>{
 const saved=globalThis.RevFitMetrics;
 try{
   globalThis.RevFitMetrics={...saved,ink:e=>[{type:"path",width:1,ops:[
     {op:"move",data:[0,0]},{op:"bcurveTo",data:[-180,0,-120,0,...e.points.at(-1)]}
   ]}]};
   const t=adapter(boundary());
   await assert.rejects(moveOnly(t,50,0),/Include the arrow/);assert.equal(t.writes.length,0);
 }finally{globalThis.RevFitMetrics=saved;}
});
function boundaryChain({cx=500,cy=180,by=0,dx=-520,dy=0,single=false}={}){
 const box=(id,x,y,w=140,h=90)=>({...blank(id,"rectangle",x,y),width:w,height:h,strokeWidth:2,roughness:0});
 const a=box("a",0,0,180,100),b=box("b",900,by),c=box("c",cx,cy),d=box("d",dx,dy),els=[a,b,c,d];
 c.locked=true;
 const links=[[a,b,"ab"],[d,a,"da"]];
 if(!single)links.push([b,c,"bc"]);
 for(const [A,B,id] of links){
   const side=A.x<B.x?1:0,dx=B.x+B.width*(1-side)-A.x-A.width*side,dy=B.y+B.height/2-A.y-A.height/2;
   const bind=(n,x)=>({elementId:n.id,fixedPoint:[x,.5],mode:"orbit"});
   const link={...blank(id,"arrow",A.x+A.width*side,A.y+A.height/2),width:Math.abs(dx),height:Math.abs(dy),points:[[0,0],[dx,dy]],
     startBinding:bind(A,side),endBinding:bind(B,1-side),startArrowhead:null,endArrowhead:"arrow",strokeWidth:2,roughness:0};
   for(const n of [A,B])n.boundElements.push({id,type:"arrow"});
   const l={...blank("l"+id,"text",link.x+dx/2-15,link.y+dy/2-10),containerId:id,text:"via",originalText:"via",
     fontFamily:2,fontSize:16,lineHeight:1.25,labelPosition:.5,width:30,height:20};
   link.boundElements.push({id:l.id,type:"text"});els.push(link,l);
 }
 return els;
}
test("a local selection with two exterior labelled connections can include just the conflicting arrow",async()=>{
 const els=boundaryChain(),[,,c,d]=els;
 const t=adapter(els),before=structuredClone(els);
 await assert.rejects(t.commit(await t.prepare(["a","b","ab"])),/Include the arrow/);
 assert.equal(t.writes.length,0);assert.deepEqual(t.get(),before);
 const r=await t.commit(await t.prepare(["a","b","ab","bc"]));
 assert.ok(r.changed);assert.equal(t.writes.length,1);assert.equal(t.writes[0].captureUpdate,"IMMEDIATELY");
 assert.equal(t.get()[2],c);assert.equal(t.get()[3],d);
 const link=t.get().find(n=>n.id==="bc");
 assert.equal(link.endBinding.elementId,c.id);assert.ok(link.x+link.points.at(-1)[0]<c.x);
 assert.equal(t.get().find(n=>n.id==="lbc").containerId,link.id);
});
test("a local selection with moving exterior labels settles in one history step",async()=>{
 // Two boundaries used to cycle the child through three positions. A near
 // caption on one boundary instead nudged its hub a little on every press.
 for(const options of [{cx:140,cy:170,by:-60},{dx:-234,dy:140,single:true}]){
   const els=boundaryChain(options),t=adapter(els),ids=["a","b","ab"];
   const p=await t.prepare(ids);
   assert.deepEqual(p.graph.obstacles.map(o=>o.id),["c","d"]);
   assert.ok((await t.commit(p)).changed);
   const stable=t.get();
   assert.equal(stable[2],els[2]);assert.equal(stable[3],els[3]);
   const bc=stable.find(e=>e.id==="bc");
   if(bc){
     assert.equal(bc.endBinding,els.find(e=>e.id==="bc").endBinding);
     assert.notEqual(stable.find(e=>e.id==="lbc"),els.find(e=>e.id==="lbc"));
   }
   for(let i=0;i<5;i++)assert.equal((await t.commit(await t.prepare(ids))).changed,0);
   assert.equal(t.writes.length,1);assert.equal(t.get(),stable);
 }
});
test("the final projected exterior caption still vetoes a conflicting proposal",async()=>{
 const els=boundaryChain({cx:140,cy:170,by:-60}),ids=["a","b","ab"],source=adapter(els);
 const p=await source.prepare(ids),layout=engine.layoutMindmap(p.graph);
 await source.ed.command({type:"commitOrganize",token:p.token,layout});
 const l=source.get().find(e=>e.id==="lbc");
 // Replay the same valid geometry with a tiny piece of art under the
 // projected caption, far from its previous position and the moving box.
 const wall={...blank("art","image",l.x,l.y),width:2,height:2};
 const t=adapter([...els,wall]),q=await t.prepare(ids);
 const commit=()=>t.ed.command({type:"commitOrganize",token:q.token,layout});
 for(let i=1;i<RevEditorOrganize.inkRetryClearance.length;i++)assert.ok((await commit()).retry);
 await assert.rejects(commit(),e=>e.organizeInkConflict&&e.arrowId==="bc"&&e.obstacleId===wall.id);
 assert.equal(t.writes.length,0);
});
test("pinned exterior captions and fixed middle waypoints remain placement obstacles",async()=>{
 const els=boundaryChain(),[a]=els,bc=els.find(e=>e.id==="bc");
 a.locked=true;
 bc.points.splice(1,0,[-200,75]);els.find(e=>e.id==="lbc").labelPosition=null;
 const p=await adapter(els).prepare(["a","b","ab"]);
 assert.deepEqual(p.graph.obstacles.map(o=>o.id),["c","d","lbc","lda"]);
});
test("native history replays a local straight orbit and its caption without moving the outside binding",{
 skip:fs.existsSync(path.join(ROOT,"editor-deps/node_modules/@excalidraw/history"))&&
      fs.existsSync(path.join(ROOT,"extension/editor-vendor/fit-metrics.js"))?false:"Build editor-deps for native history"
},async()=>{
 const E=require(path.join(ROOT,"editor-deps/node_modules/@excalidraw/element"));
 const H=require(path.join(ROOT,"editor-deps/node_modules/@excalidraw/history"));
 const saved=Object.getOwnPropertyDescriptor(globalThis,"RevFitMetrics");
 const env={textMetrics:{getLineWidth:s=>s.length*10}};
 const opts={excludedProperties:new Set(["version","versionNonce"]),renderEnvironment:env};
 const map=els=>new Map(structuredClone(els).map(e=>[e.id,e]));
 const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+" vs "+b);
 try{
   E.setCustomTextMetricsProvider(env.textMetrics);
   src("editor-vendor/fit-metrics.js");
   for(const reverse of [false,true]){
     const els=boundaryChain({cx:140,cy:170,by:-60}),old=els.find(e=>e.id==="bc");
     if(reverse){
       const [u,v]=old.points[1];old.x+=u;old.y+=v;old.points[1]=[-u,-v];
       [old.startBinding,old.endBinding]=[old.endBinding,old.startBinding];
     }
     els.forEach((e,i)=>e.index="a"+i);
     for(const a of els.filter(e=>e.type==="arrow")){
       Object.assign(a,RevFitMetrics.canonicalRoute(a,map(els)));
       const l=els.find(e=>e.containerId===a.id);
       Object.assign(l,RevEditorOrganize.arrowLabelPosition(a,l));
     }
     const t=adapter(els),ids=["a","b","ab"];
     assert.ok((await t.commit(await t.prepare(ids))).changed);
     const fixed=reverse?"startBinding":"endBinding";
     assert.equal(t.get()[2],els[2]);assert.equal(t.get().find(e=>e.id==="bc")[fixed],old[fixed]);
     const before=map(els),after=map(t.get()),delta=H.ElementsDelta.calculate(before,after);
     const [undo]=delta.inverse().applyTo(after,after,opts);
     const [redo]=delta.applyTo(structuredClone(undo),undo,opts);
     for(const [expected,actual] of [[map(els),undo],[map(t.get()),redo]]){
       const a=actual.get("bc"),b=expected.get("bc"),l=actual.get("lbc");
       assert.deepEqual(a.startBinding,b.startBinding);assert.deepEqual(a.endBinding,b.endBinding);
       assert.equal(a.points.length,2);
       for(let i=0;i<2;i++){
         close(a.x+a.points[i][0],b.x+b.points[i][0]);close(a.y+a.points[i][1],b.y+b.points[i][1]);
       }
       const pos=RevEditorOrganize.arrowLabelPosition(a,l);
       close(l.x,pos.x);close(l.y,pos.y);assert.equal(l.containerId,a.id);assert.equal(l.text,"via");
     }
     assert.equal((await t.commit(await t.prepare(ids))).changed,0);assert.equal(t.writes.length,1);
   }
   // A nearly tangent original ray can miss the rectangle yet replay
   // from its opposite face. Refuse this instead of teleporting the tip.
   const els=boundaryChain({cx:740,cy:270,by:60});
   for(const a of els.filter(e=>e.type==="arrow"))Object.assign(a,RevFitMetrics.canonicalRoute(a,map(els)));
   const bad=adapter(els);
   await assert.rejects(bad.commit(await bad.prepare(["a","b","ab"])),/switch sides/);
   assert.equal(bad.writes.length,0);
 }finally{
   E.setCustomTextMetricsProvider(undefined);
   Object.defineProperty(globalThis,"RevFitMetrics",saved);
 }
});
test("Organize and Optimize cannot begin while a native selection is being dragged",async()=>{
 src("editor-connections.js");
 for(const field of ["selectedElementsAreBeingDragged","draggingElement"]){
  const t=adapter();t.ui[field]=true;
  await assert.rejects(t.prepare(),/dragging/);
  await assert.rejects(async()=>t.ed.command({type:"optimizeConnections"}),/dragging/);
  assert.equal(t.writes.length,0);
 }
});
test("concurrent board changes, native edits, selection, native lock, supersession and cancellation fail closed before committing",async()=>{
 for(const change of [(t)=>{t.get()[0].version++;},(t)=>{t.ui.selectedElementIds.new=true;},(t)=>{t.ui.lockedMultiSelections.x=true;},(t)=>{t.ui.viewModeEnabled=true;},
  t=>{t.get()[1].locked=true;},t=>{t.get()[0].boundElements.pop();},t=>{t.get()[3].labelPosition=.32;},
  t=>{t.get()[6].startBinding.fixedPoint[0]=.25;},t=>{t.get()[6].points[1][0]+=2;},t=>{t.get()[6].strokeWidth=8;},
  t=>{t.get()[4].text="different";},t=>{t.get()[6].endArrowhead="triangle";},t=>{t.get()[4].containerId="child2";},
  t=>t.ed.command({type:"cancelFit"}),t=>t.prepare(),t=>{t.ui.editingElement={};},t=>{t.ui.selectedElementsAreBeingDragged=true;}]){
   const t=adapter(),p=await t.prepare();await change(t);await assert.rejects(async()=>t.commit(p));assert.equal(t.writes.length,0);
 }
});
test("preserve locks and grouped / framed items, graph labels, broken bindings and referenced out-of-scope artifacts",async()=>{
 for(const mutate of [a=>{a[1].locked=true;},a=>{a[1].groupIds=["kept"];},a=>{a[1].frameId="frame";},a=>{a[4].locked=true;}]){
  const a=scene();mutate(a);const t=adapter(a),p=await t.prepare();assert.equal(p.graph.nodes.find(n=>n.id==="child").locked,true);
  const r=await t.commit(p);assert.ok(r.pinned);assert.equal(t.get()[1],a[1]);assert.equal(t.get()[4],a[4]);
 }
 const a=scene();a.find(x=>x.id==="edgeA").elbowed=true;const t=adapter(a),p=await t.prepare();assert.equal(p.graph.edges.length,1);assert.equal(p.graph.nodes.filter(n=>n.locked).length,2);
});
test("unusable/malicious geometry never partially commits",async()=>{
 for(const mutate of [l=>l.routes.pop(),l=>{l.positions[0].width=50000;},l=>{l.routes[0].points=[[1e5,1e5],[1e5,1e5]];},l=>{l.positions[0].x=Infinity;}]){const t=adapter(),p=await t.prepare(),l=engine.layoutMindmap(p.graph);assert.equal(l.ok,true);mutate(l);await assert.rejects(()=>t.ed.command({type:"commitOrganize",token:p.token,layout:l}));assert.equal(t.writes.length,0);}
});
test("inside fixed port and multisegment arrow remain semantically bound across native routing",async()=>{
 const a=scene(),edge=a.find(e=>e.id==="edgeA");edge.startBinding={elementId:"anchor",fixedPoint:[.52,.7],mode:"inside"};edge.points=[[0,0],[20,-10],[20,80],[44,30]];
 const t=adapter(a),p=await t.prepare();assert.equal(p.graph.edges.length,2);const r=await t.commit(p);assert.ok(r.rerouted);
 const out=t.get().find(e=>e.id==="edgeA"),box=t.get().find(e=>e.id==="anchor");assert.deepEqual(out.startBinding,edge.startBinding);assert.equal(out.endBinding.elementId,edge.endBinding.elementId);
 assert.ok(Math.abs(out.x-(box.x+box.width*.52))<.001);assert.ok(Math.abs(out.y-(box.y+box.height*.7))<.001);assert.equal((await t.commit(await t.prepare())).changed,0);
});

