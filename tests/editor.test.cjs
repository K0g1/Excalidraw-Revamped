const test=require("node:test"),assert=require("node:assert/strict");
require("../extension/editor-core.js");
const {validateScene,translated,exportState,adapter}=globalThis.RevEditorCore;
const el=(id,ext={})=>({id,type:"rectangle",x:0,y:0,width:10,height:10,version:1,...ext});
const scene=(els,files={})=>({type:"excalidraw",version:2,elements:els,appState:{viewBackgroundColor:"#ffffff"},files});
test("validates a whole standard board before replacing a prior scene",()=>{
  assert.ok(validateScene(scene([el("a")])));
  assert.throws(()=>validateScene(scene([el("a"),el("a")])),/Duplicate/);
  assert.throws(()=>validateScene(scene([el("future",{type:"future-unknown"})])),/unsupported/);
  assert.throws(()=>validateScene(scene([el("img",{type:"image",fileId:"missing"})])),/missing/);
  const d=scene([el("a",{x:NaN})]);assert.throws(()=>validateScene(d));
});
test("preserves sibling drawings; bound text, frame children, and connected endpoints track translation",()=>{
 const original=[el("frame",{type:"frame"}),el("child",{frameId:"frame"}),el("label",{type:"text",containerId:"child"}),el("still"),el("link",{type:"arrow",points:[[0,0],[30,10]],endBinding:{elementId:"child"}})];
 const x=translated(original,["frame"],4,6);
 assert.deepEqual(x.map(e=>[e.x,e.y]),[[4,6],[4,6],[4,6],[0,0],[0,0]]);
 assert.equal(x[3],original[3]);assert.deepEqual(x[4].points,[[0,0],[34,16]]);assert.equal(original[0].x,0);
});
test("exports only public persisted app-state fields",()=>{assert.deepEqual(exportState({viewBackgroundColor:"#eee",name:"not serialized",collaborators:{private:true},gridModeEnabled:false}),{viewBackgroundColor:"#eee",gridModeEnabled:false});});
test("never exports unreferenced assets belonging to a previous open drawing",()=>{
 const files={secret:{id:"secret",dataURL:"data:image/png;base64,AAAA",mimeType:"image/png"}};
 const api={getAppState:()=>({}),getSceneElements:()=>[el("id")],getFiles:()=>files,addFiles(){},updateScene(){},onChange(){return ()=>{};}};
 const a=adapter(api,{querySelector(){return null;}},()=>{});assert.deepEqual(a.getScene().files,{});
});
test("refuses to overwrite with an incomplete binary payload, and refuses mutations when read-only",()=>{
 const api={getAppState:()=>({viewModeEnabled:true}),getSceneElements:()=>[el("img",{type:"image",fileId:"missing"})],getFiles:()=>({}),addFiles(){},updateScene(){throw Error("must not run")},onChange(){return()=>{};}};
 const a=adapter(api,{querySelector(){return null;}},()=>{});assert.throws(()=>a.getScene(),/incomplete/);assert.throws(()=>a.command({type:"translate",dx:1,dy:1,ids:["img"]}),/read-only/);
});
