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
test("selection of a bound label, free text shape or edge expands only the connected component; ignores disconnected decoration",async()=>{
 const a=scene(),other=scene().map(e=>({...e,id:"Z"+e.id,containerId:e.containerId?"Z"+e.containerId:undefined,x:e.x+3400,boundElements:e.boundElements.map(r=>({...r,id:"Z"+r.id})),startBinding:e.startBinding&&{...e.startBinding,elementId:"Z"+e.startBinding.elementId},endBinding:e.endBinding&&{...e.endBinding,elementId:"Z"+e.endBinding.elementId}}));
 for(const selection of [["label2"],["edgeA"],["child"]]){const t=adapter([...a,...other]),p=await t.prepare(selection);assert.equal(p.graph.nodes.length,3);await t.commit(p);assert.deepEqual(t.get().slice(a.length),other);}
 assert.equal((await adapter(a).prepare(["figure"])).empty,true);
});
test("concurrent board changes, native edits, selection, native lock, supersession and cancellation fail closed before committing",async()=>{
 for(const change of [(t)=>{t.get()[0].version++;},(t)=>{t.ui.selectedElementIds.new=true;},(t)=>{t.ui.lockedMultiSelections.x=true;},(t)=>{t.ui.viewModeEnabled=true;},
  t=>t.ed.command({type:"cancelFit"}),t=>t.prepare(),t=>{t.ui.editingElement={};}]){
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

