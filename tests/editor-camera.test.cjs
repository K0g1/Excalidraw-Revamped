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
