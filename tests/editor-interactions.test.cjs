"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {attach,movable}=require("../extension/editor-interactions.js");
const items=[{id:"a",type:"rectangle"},{id:"b",type:"ellipse"},{id:"wire",type:"arrow",
  startBinding:{elementId:"a"},endBinding:{elementId:"b"}},{id:"caption",type:"text",containerId:"wire"},
  {id:"free",type:"arrow"},{id:"line",type:"line"},{id:"half",type:"arrow",startBinding:{elementId:"a"}}];
const by=new Map(items.map(e=>[e.id,e]));
const ids=a=>Object.keys(a.selectedElementIds||{});
const record=a=>Object.fromEntries(a.map(k=>[k,true]));
function fixture(){
  const target=(name,matcher)=>({name,matches:matcher,listeners:new Map(),addEventListener(k,fn){this.listeners.set(k,fn);},removeEventListener(k){this.listeners.delete(k);},fire(k,e){return this.listeners.get(k)?.(e);}});
  const win=target("window"),doc=target("document"),canvas=target("canvas",s=>s.includes("canvas.interactive"));
  doc.defaultView=win;
  const root=Object.assign(target("editor"),{isConnected:true,ownerDocument:doc,closest:()=>null,contains:e=>e===canvas});
  const a={activeTool:{type:"selection"},boxSelectionMode:"contain",selectedElementIds:{},selectedGroupIds:{}},writes=[];
  let down,up,available=true,nudges=[];
  const c=attach({getAppState:()=>a,getSceneElementsMapIncludingDeleted:()=>by,
    onPointerDown:cb=>{down=cb;return()=>down=null;},onPointerUp:cb=>{up=cb;return()=>up=null;},
    updateScene:v=>{writes.push(v);Object.assign(a,v.appState);}},root,()=>available,(...args)=>nudges.push(args));
  const pref=(mode="enclose",guard=true)=>c.configure({boxSelectionMode:mode,protectConnections:guard});
  const event=(o={})=>({isTrusted:true,isPrimary:true,button:0,buttons:1,pointerId:2,clientX:0,clientY:0,
    target:canvas,stopImmediatePropagation(){this.stopped=true;},preventDefault(){this.prevented=true;},...o});
  function start(hit,selected,extra={},opts={}){
    a.selectedElementIds=record(selected);
    const state={drag:{hasOccurred:false},hit:{element:by.get(hit),hasHitCommonBoundingBoxOfSelectedElements:false},...extra};
    down(a.activeTool,state,event(opts));return state;
  }
  return {a,root,canvas,c,win,doc,writes,pref,start,event,nudges,
    end:d=>up(a.activeTool,d,event()),available:v=>available=v};
}
test("movement removes only independently selected arrows and captions; owner moves still project them",()=>{
  assert.deepEqual(movable(["wire"],by),[]);
  assert.deepEqual(movable(["a","wire","caption","half","free","line"],by),["a","line"]);
  assert.deepEqual(movable(["wire","a","b","caption"],by),["wire","a","b","caption"]);
  assert.deepEqual(movable(["a","half"],by),["a"]);assert.deepEqual(movable(["line"],by),["line"]);
});
test("native box mode is ephemeral, local to rectangular selection, restores the old preference and rejects bad bridge inputs",async()=>{
  const x=fixture();assert.equal(x.c.configure({boxSelectionMode:"anything",protectConnections:true}),false);
  assert.equal(x.c.configure({boxSelectionMode:"intersect",protectConnections:"yes"}),false);
  assert.equal(x.writes.length,0);x.pref("intersect");assert.equal(x.a.boxSelectionMode,"overlap");
  x.a.activeTool={type:"lasso"};x.c.changed(x.a);await Promise.resolve();assert.equal(x.a.boxSelectionMode,"contain");
  x.a.activeTool={type:"selection"};x.c.changed(x.a);await Promise.resolve();assert.equal(x.a.boxSelectionMode,"overlap");
  x.c.close();assert.equal(x.a.boxSelectionMode,"contain");
  assert.ok(x.writes.every(d=>d.captureUpdate==="NEVER"&&!("elements" in d)));
});
test("native drag sees the moving owner only; release/cancel restores the exact mixed selection, never rewrites scene geometry",()=>{
  const x=fixture();x.pref();
  for(const finish of ["up","pointercancel","lostpointercapture"]){
    const d=x.start("a",["a","wire"]);assert.deepEqual(ids(x.a),["a"]);
    const e=x.event();x.win.fire("pointermove",e);assert.equal(e.stopped,undefined);
    d.drag.hasOccurred=true;
    if(finish==="up")x.end(d);else x.win.fire(finish,e);
    assert.deepEqual(ids(x.a),["a","wire"]);
  }
  x.start("a",["a","wire"]);x.a.selectedElementIds={b:true};x.win.fire("pointercancel",x.event());
  assert.deepEqual(ids(x.a),["b"]);assert.ok(x.writes.every(d=>d.captureUpdate==="NEVER"&&!d.elements));
  x.c.close();
});
test("an arrow click, Shift click, label/edit, native handles of shapes and selection marquee remain native",()=>{
  const x=fixture();x.pref();
  for(const kind of ["wire","free","half"]){
    const d=x.start(kind,[kind]);const e=x.event();x.win.fire("pointermove",e);assert.equal(e.stopped,true);
    assert.deepEqual(ids(x.a),[kind]);x.end(d);
    assert.equal(x.win.fire("pointermove",x.event()),undefined);
  }
  for(const [hit,sel,data,opts] of [["a",["a"],{},{}],
     ["a",["a","wire"],{resize:{handleType:"nw"}},{}],
     ["wire",["wire"],{hit:{element:by.get("wire"),arrowLabel:true}},{}],
     [null,[],{},{}],["a",["a","wire"],{}, {isTrusted:false}]]){
    const d=x.start(hit,sel,data,opts),e=x.event();x.win.fire("pointermove",e);assert.ok(!e.stopped);x.end(d);
  }
  x.a.selectedLinearElement={elementId:"wire",isEditing:true};
  const point=x.start("wire",["wire"]),move=x.event();x.win.fire("pointermove",move);assert.ok(!move.stopped);x.end(point);
  delete x.a.selectedLinearElement;
  const d=x.start("wire",["a","wire"],{}, {shiftKey:true});assert.deepEqual(ids(x.a),["a","wire"]);x.end(d);
  x.pref("enclose",false);x.start("free",["free"]);const e=x.event();x.win.fire("pointermove",e);assert.ok(!e.stopped);
  x.c.close();
});
test("native fallback nudge and normal remappable translation cover unbound arrows and mixed selections without intercepting inspector or text keys",()=>{
  const x=fixture();x.pref();x.a.selectedElementIds=record(["wire","a"]);x.a.gridModeEnabled=true;x.a.gridSize=20;
  let e=x.event({key:"ArrowRight"});x.root.fire("keydown",e);assert.equal(e.prevented,true);assert.deepEqual(x.nudges,[[["a"],20,0]]);
  x.a.selectedElementIds=record(["free"]);e=x.event({key:"ArrowLeft"});x.root.fire("keydown",e);assert.equal(e.stopped,true);assert.equal(x.nudges.length,1);
  e=x.event({key:"ArrowLeft",target:{matches:()=>false}});x.root.fire("keydown",e);assert.ok(!e.stopped);
  x.a.editingTextElement={id:"note"};e=x.event({key:"ArrowLeft"});x.root.fire("keydown",e);assert.ok(!e.stopped);
  assert.deepEqual(x.c.targets(["a","free","wire"]),["a"]);x.pref("enclose",false);assert.deepEqual(x.c.targets(["a","free","wire"]),["a","free","wire"]);x.c.close();
});
test("ten thousand members are restored with one linear membership pass and no scene-wide move polling",()=>{
  const x=fixture();x.pref();const many=[];
  for(let i=0;i<10000;i++){let id="bulk"+i;by.set(id,{id,type:"rectangle"});many.push(id);}
  const d=x.start(many[0],[...many,"wire"]);assert.equal(ids(x.a).length,10000);d.drag.hasOccurred=true;x.end(d);
  assert.deepEqual(ids(x.a),[...many,"wire"]);x.c.close();many.forEach(id=>by.delete(id));
});
