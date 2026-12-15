const test=require("node:test"),assert=require("node:assert/strict");
require("../extension/editor-core.js");
globalThis.requestAnimationFrame??=f=>setTimeout(f,0);
globalThis.cancelAnimationFrame??=clearTimeout;
const rect=id=>({id,type:"rectangle",x:5,y:5,width:100,height:50,version:1});
const scene=id=>({type:"excalidraw",version:2,elements:[rect(id)],appState:{viewBackgroundColor:"#fff"},files:{}});
function fixture(root={}){
  const box={width:1000,height:700,scrollX:1,scrollY:2,zoom:{value:1}};
  let state={...box},elements=[],fits=0;const history=[],calls=[];
  const api={getAppState:()=>state,getSceneElements:()=>elements,getFiles:()=>({}),addFiles(){},onChange(){return()=>{};},
    updateScene(e){calls.push(e);if(e.elements)elements=e.elements;state={...state,...e.appState};},
    scrollToContent(){fits++;state={...state,scrollX:400,scrollY:500,zoom:{value:.5}};},history:{clear(){history.push(1);}}};
  return {ed:RevEditorCore.adapter(api,{querySelector(){return null;},...root},()=>{}),api,history,calls,fits:()=>fits};
}
const load=(f,id,camera=null)=>f.ed.load({scene:scene(id),cameraToken:id,camera});
test("first visit still fits content; a saved view places the correct world centre in a differently sized pane, in one native no-history transaction",async()=>{
  const f=fixture();const first=await load(f,"a");assert.equal(f.fits(),1);assert.equal(first.current.cameraToken,"a");
  f.api.updateScene({appState:{scrollX:51.25,scrollY:-73.75,zoom:{value:1.25},width:640,height:400}});
  const start=f.calls.length;
  const second=await load(f,"b",[125.5,-409.75,2]);assert.equal(f.calls.length,start+1);assert.equal(f.fits(),1);
  assert.deepEqual([second.previous.cameraToken,second.previous.scrollX,second.previous.scrollY,second.previous.zoom],["a",51.25,-73.75,1.25]);
  assert.deepEqual([second.current.cameraToken,second.current.scrollX,second.current.scrollY,second.current.zoom],["b",34.5,509.75,2]);
  assert.equal(f.calls.at(-1).captureUpdate,"NEVER");assert.deepEqual(f.ed.getScene(),{...scene("b"),source:"https://excalidraw.com",appState:{gridSize:null,gridStep:5,gridModeEnabled:false,lockedMultiSelections:{},viewBackgroundColor:"#fff"}});
});
test("rejected file retains previous camera/identity; corrupt saved camera falls back to ordinary first-open framing",async()=>{
  const f=fixture();await load(f,"keep",[0,0,1]);const b=scene("bad");b.elements[0].x=NaN;
  const prev={...f.ed.getView()};await assert.rejects(()=>f.ed.load({scene:b,cameraToken:"bad",camera:[3,4,2]}),/Invalid/);
  assert.deepEqual(f.ed.getView(),prev);assert.equal(f.ed.elements()[0].id,"keep");
  const bad=[[0,0,0],[0,0,100],[1e18,0,1],[0,Infinity,1],null,{"scrollX":1}];
  for(const [i,c] of bad.entries())await load(f,"b"+i,c);
  assert.equal(f.fits(),bad.length);
});
test("untrusted camera-like drawing fields do not drive navigation; native scene access and legacy boolean load result remain compatible",async()=>{
  const f=fixture(),s=scene("a");s.appState.zoom={value:20};s.appState.scrollX=1e8;s.camera=[9000,9000,5];
  assert.equal(await f.ed.load(s),true);assert.equal(f.fits(),1);assert.equal(f.ed.getView().zoom,.5);assert.equal(f.ed.getView().cameraToken,null);
  assert.deepEqual(f.ed.getScene().appState.zoom,{value:20},"existing unknown file metadata stays intact rather than storing the UI camera there");
});
test("an old board's already queued keyboard camera animation cannot overwrite the restored viewport",async()=>{
  const f=fixture();await load(f,"out",[0,0,1]);await load(f,"in",[180,72,1.5]);
  const before=f.ed.getView();const n=f.calls.length;
  assert.equal(f.ed.command({type:"viewport",cameraToken:"out",scrollX:999,scrollY:-999,zoom:3}),true);
  assert.equal(f.calls.length,n);assert.deepEqual(f.ed.getView(),before);
  f.ed.command({type:"viewport",cameraToken:"in",scrollX:6,scrollY:7});
  assert.equal(f.ed.getView().scrollX,6);assert.equal(f.ed.getView().scrollY,7);
});
test("post-load camera-only onChange does not mark an untouched file dirty when the native visible and all-element arrays differ",async()=>{
  let callback,visible=[],all=[],state={width:900,height:700,zoom:{value:1}},files={};const sent=[];
  const api={getAppState:()=>state,getSceneElements:()=>visible,getSceneElementsIncludingDeleted:()=>all,getFiles:()=>files,
    addFiles(){},onChange(cb){callback=cb;return()=>{};},
    updateScene(e){if(e.elements){all=e.elements;visible=all.filter(x=>!x.isDeleted);}state={...state,...e.appState};}};
  const ed=RevEditorCore.adapter(api,{querySelector(){return null;}},t=>sent.push(t));
  await ed.load({scene:scene("a"),cameraToken:"a",camera:[0,0,1]});
  state={...state,scrollX:40,scrollY:-80};callback(all,state,files);
  await new Promise(r=>setTimeout(r,10));assert(!sent.includes("change"));
  all=[...all,rect("extra")];visible=[...all];callback(all,state,files);
  await new Promise(r=>setTimeout(r,10));assert(sent.includes("change"),"genuine drawing change must still save");
});

test("split cold restore uses the displayed half-width pane while the native resize notification is held, without a late snap after a user pan",async()=>{
  // Keep the native state at the historical 1,136px single-pane size for
  // the entire load and its two paint frames, including returned view events.
  const f=fixture({clientWidth:568,clientHeight:807});
  f.api.updateScene({appState:{width:1136,height:807}});
  const pose=[555.8044433593751,301.05549112955725,1];
  const n=f.calls.length, receipt=await load(f,"split",pose);
  const centre=v=>[v.width/(2*v.zoom)-v.scrollX,v.height/(2*v.zoom)-v.scrollY,v.zoom];
  assert.equal(f.api.getAppState().width,1136);
  assert.deepEqual(centre(receipt.current),pose);assert.equal(receipt.current.width,568);
  assert.equal(f.calls.length,n+1);assert.equal(f.fits(),0);
  assert.equal(f.calls[n].appState.scrollX,284-pose[0]);
  assert.equal(f.calls[n].captureUpdate,"NEVER");
  // The user's next pan takes priority over any old navigation. Releasing
  // the delayed resize must not undo it or make a second native write.
  f.api.updateScene({appState:{scrollX:41,scrollY:-70}});
  f.api.updateScene({appState:{width:568}});
  await new Promise(r=>setTimeout(r,15));
  assert.deepEqual(centre(f.ed.getView()),[243,473.5,1]);assert.equal(f.calls.length,n+3);
});

test("legacy and linked loads publish a new keyboard-view generation without a drawing edit",async()=>{
  const sent=[];let current=[];
  const state={width:900,height:700,zoom:{value:1}};
  const api={getAppState:()=>state,getSceneElements:()=>current,getFiles:()=>({}),addFiles(){},onChange(){},
    updateScene(u){if(u.elements)current=u.elements;Object.assign(state,u.appState);}};
  const ed=RevEditorCore.adapter(api,{querySelector:()=>null},(t,v)=>sent.push([t,v]));
  assert.equal(ed.getView().sceneGeneration,0);
  await ed.load(scene("same"));await ed.load(scene("same"));
  await ed.load({scene:scene("same"),cameraToken:"one",camera:[0,0,1]});
  assert.deepEqual(sent.map(([t,v])=>[t,v.sceneGeneration,v.cameraToken]),
    [["view",1,null],["view",2,null],["view",3,"one"]]);
});

test("first-open scattered arrows fit before a full-size native bitmap can be allocated; saved poses still win",async()=>{
  const f=fixture(),s=scene("first");
  for(let i=0;i<200;i++)s.elements.push({id:"line"+i,type:"arrow",x:4000,y:3000,width:8000,height:6000,
    points:[[0,0],[-8000,-6000]],version:1});
  s.elements.push({...rect("gone"),x:1e9,isDeleted:true});
  s.appState.zoom={value:3};s.appState.scrollY=2e9;
  const cold=await f.ed.load({scene:s,cameraToken:"cold",camera:null});
  assert.equal(f.fits(),0);assert.equal(f.calls.length,1);
  const first=f.calls[0].appState;
  assert.equal(first.zoom.value,.1);
  assert.deepEqual([first.scrollX,first.scrollY],[5000,3500]);
  assert.equal(f.calls[0].captureUpdate,"NEVER");
  assert.equal(cold.current.zoom,.1);
  assert.deepEqual(f.ed.elements(),s.elements);
  const saved=await f.ed.load({scene:s,cameraToken:"saved",camera:[140,350,2]});
  assert.deepEqual([saved.current.zoom,saved.current.scrollX,saved.current.scrollY],[2,110,-175]);
  assert.equal(f.fits(),0);
  for(const e of s.elements)if(e.type==="arrow")e.isDeleted=true;
  await f.ed.load({scene:s,cameraToken:"deleted",camera:null});
  assert.equal(f.fits(),1);
});

test("first-open framing ignores a dragged caption's stale storage coordinates",async()=>{
  const f=fixture(),s=scene("first");
  for(let i=0;i<100;i++){
    const id="edge"+i,label=id+"-label";
    s.elements.push({id,type:"arrow",x:146,y:45+2*i,width:3352,height:2000,
      points:[[0,0],[1750,2000],[3352,0]],version:1,boundElements:[{id:label,type:"text"}]},
      {id:label,type:"text",containerId:id,x:35000,y:-48000,width:72,height:40,version:1});
  }
  const first=await f.ed.load({scene:s,cameraToken:"first",camera:null});
  const {width,height,zoom,scrollX,scrollY}=first.current;
  const x=width/(2*zoom)-scrollX,y=height/(2*zoom)-scrollY;
  assert.ok(x>1600&&x<2000&&y>900&&y<1300);
  assert.deepEqual(f.ed.elements(),s.elements);
});

function signalPane(){
  let change,increment,elements=[],allowed=true;const files={},state={width:900,height:700,zoom:{value:1}},edits=[];
  const notify=(items,type="durable")=>increment({type,delta:{elements:{added:{},removed:{},updated:{},...items}}});
  const api={getAppState:()=>state,getSceneElements:()=>elements,getFiles:()=>files,addFiles(){},
    onChange(f){change=f;return()=>{};},onIncrement(f){increment=f;return()=>{};},
    updateScene(p){
      if(p.elements){elements=p.elements;notify({added:{loaded:{}}});}
      Object.assign(state,p.appState);change(elements,state,files);
    }};
  const ed=RevEditorCore.adapter(api,{querySelector:()=>null},name=>{
    if(name==="change")edits.push(structuredClone(elements));
  },()=>allowed);
  return {ed,edits,notify,api,state,render:()=>change(elements,state,files),
    replace:e=>{elements=e;change(elements,state,files);},block:()=>{allowed=false;}};
}
const paint=()=>new Promise(requestAnimationFrame);

test("an autosaved preview gets one final signal for in-place native bindings, not hover or selection",async()=>{
  const p=signalPane(),box=rect("box"),wire={id:"wire",type:"arrow",version:1};
  p.replace([box,wire]);await paint();
  assert.equal(p.edits.length,1);
  for(let i=0;i<60;i++){wire.version++;p.notify({updated:{wire:{}}},"ephemeral");p.render();}
  p.state.scrollX=40;p.state.selectedElementIds={box:true};p.notify({});p.render();await paint();
  assert.equal(p.edits.length,1,"no durable element delta");
  box.boundElements=[{id:"wire",type:"arrow"}];box.version++;wire.version++;
  p.notify({added:{wire:{}},updated:{box:{}}});p.render();await paint();
  assert.equal(p.edits.length,2);assert.deepEqual(p.edits[1][0].boundElements,box.boundElements);
  // A new array and a durable signal for the same frame are not two edits.
  p.replace([box]);p.notify({removed:{wire:{}}});await paint();
  assert.equal(p.edits.length,3);
  box.x++;p.notify({updated:{box:{}}});await paint();
  assert.equal(p.edits.length,4);
  p.ed.close();
});

test("durable change notifications cannot cross a load, blocked editor, closed adapter or pane",async()=>{
  const left=signalPane(),right=signalPane();
  left.notify({added:{old:{}}});right.notify({updated:{keep:{}}});
  await left.ed.load({scene:scene("incoming"),cameraToken:"new",camera:[0,0,1]});await paint();
  assert.equal(left.edits.length,0,"neither the prior edit nor the load belongs to the incoming file");
  assert.equal(right.edits.length,1,"the other pane retains its pending save");
  left.notify({updated:{incoming:{}}});left.block();
  right.notify({removed:{keep:{}}});right.ed.close();await paint();
  assert.equal(left.edits.length,0);assert.equal(right.edits.length,1);
  left.ed.close();
});
