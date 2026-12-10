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
test("empty native white/dark theme is untouched; custom background and grid settings count as content",()=>{
 const {hasNativeContent}=RevEditorCore;
 for(const c of [undefined,"#fff","#ffff","#FFFFFF","#FFFFFFFF","white","rgb(255, 255, 255)","rgba(255,255,255,1.0)","rgb(255 255 255 / 100%)"]){
  assert.equal(hasNativeContent([],{theme:"dark",viewBackgroundColor:c,gridSize:20,gridStep:5}),false,c);
 }
 assert.equal(hasNativeContent([],{theme:"light",viewBackgroundColor:"#ff99cc"}),true);
 assert.equal(hasNativeContent([],{theme:"dark",viewBackgroundColor:"#121212"}),true);
 assert.equal(hasNativeContent([],{theme:"light",viewBackgroundColor:"transparent"}),true);
 assert.equal(hasNativeContent([],{gridModeEnabled:true}),true);
 assert.equal(hasNativeContent([],{gridSize:32,gridStep:8}),true);
});
const pixels=url=>({id:"same",dataURL:"data:image/png;base64,"+url,mimeType:"image/png",created:1});
const painter=(accept=true)=>{
 let elements=[],store={};
 const api={getAppState:()=>({}),getSceneElements:()=>elements,getFiles:()=>store,
  addFiles(files){if(accept)for(const f of files)store={...store,[f.id]:store[f.id]||f};},
  updateScene({elements:e}){if(e)elements=e;},onChange(){return()=>{};}};
 return {api,editor:adapter(api,{querySelector(){return null;}},()=>{})};
};
test("keep original image IDs on disk but use separate native cache IDs for colliding files",async()=>{
  globalThis.requestAnimationFrame ||= callback=>setTimeout(callback,0);
  globalThis.cancelAnimationFrame ||= clearTimeout;
  const red=pixels("RED"),blue=pixels("BLUE");
  const image=i=>el(i,{type:"image",fileId:"same"});
  const {api,editor}=painter();
  await editor.load(scene([image("red")],{same:red}));
  assert.equal(api.getSceneElements()[0].fileId,"same");
  await editor.load(scene([image("blue")],{same:blue}));
  const internal=api.getSceneElements()[0].fileId;
  assert.notEqual(internal,"same");
  assert.equal(api.getFiles().same.dataURL,red.dataURL);
  assert.equal(api.getFiles()[internal].dataURL,blue.dataURL);
  assert.equal(editor.elements()[0].fileId,"same");
  assert.equal(editor.getScene().files.same.dataURL,blue.dataURL);
  await editor.load(scene([image("red")],{same:red}));
  assert.equal(editor.getScene().files.same.dataURL,red.dataURL);
  await editor.load(scene([image("blue")],{same:blue}));
  assert.equal(api.getSceneElements()[0].fileId,internal,"fixed-size alias cache avoids allocating on repeated switches");
  editor.command({type:"patch",elements:[image("another-red")],files:{same:red}});
  const out=editor.getScene(), added=out.elements[1].fileId;
  assert.notEqual(added,"same");
  assert.equal(out.files.same.dataURL,blue.dataURL);
  assert.equal(out.files[added].dataURL,red.dataURL);
  assert.equal(out.elements[0].fileId,"same");
  assert.equal(api.getFiles()[api.getSceneElements()[1].fileId].dataURL,red.dataURL);
});
test("refuses to replace current elements when the host won't stage the image bytes",async()=>{
 const {api,editor}=painter(false);
 api.updateScene({elements:[el("keep-current")]});
 await assert.rejects(()=>editor.load(scene([el("blocked",{type:"image",fileId:"same"})],{same:pixels("BLOCK")})),/could not isolate/);
 assert.equal(api.getSceneElements()[0].id,"keep-current");
});
