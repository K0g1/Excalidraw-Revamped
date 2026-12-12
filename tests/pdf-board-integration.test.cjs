const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
require("../extension/editor-core.js");require("../extension/editor-crop.js");
const v={width:600,height:400,offsetLeft:219,offsetTop:43,scrollX:-80,scrollY:17,zoom:2};
const pngUrl="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lte+NAAAAABJRU5ErkJggg==";
const png=()=>({mimeType:"image/png",bytes:Uint8Array.from(Buffer.from(pngUrl.split(",")[1],"base64")).buffer,pixelWidth:1,pixelHeight:1,width:88,height:88,anchorX:0.2,anchorY:0.7});
const {viewportPoint,geometry}=RevBoardCrop;
const cmd=(opts={})=>({type:"insertCrop",...geometry(png(),{x:100,y:200}),dataURL:pngUrl,...opts});
function fixture(){
  let elements=[],files={},state={selectedElementIds:{},collaborators:new Map(),...v,zoom:{value:2}},history=[],draws=[];
  const api={getSceneElements:()=>elements.filter(e=>!e.isDeleted),getSceneElementsIncludingDeleted:()=>elements,getFiles:()=>files,
    getAppState:()=>state,onChange:()=>()=>{},addFiles(records){for(const f of records)files={...files,[f.id]:f};},
    updateScene(diff){if(diff.captureUpdate==="IMMEDIATELY")history.push(elements);if(diff.elements)elements=diff.elements;
      state={...state,...diff.appState};draws.push(diff);}};
  return {ed:RevEditorCore.adapter(api,{querySelector:()=>null,clientWidth:600,clientHeight:400},()=>{}),
    api,history,draws,undo(){elements=history.pop();},state:()=>state,off(x){Object.assign(state,x);}};
}
test("drop uses physical editor offsets, zoom and pan, including a non-centre grab point; keyboard uses viewport centre",()=>{
  const grab=viewportPoint(v,{clientX:559,clientY:323});assert.deepEqual(grab,{x:250,y:123});
  assert.deepEqual(geometry(png(),grab),{x:232.4,y:61.400000000000006,width:88,height:88,pixelWidth:1,pixelHeight:1});
  assert.deepEqual(viewportPoint(v,null),{x:230,y:83});
  assert.deepEqual(geometry({...png(),anchorX:undefined,anchorY:undefined},grab),{x:206,y:79,width:88,height:88,pixelWidth:1,pixelHeight:1});
});
test("PNG-only bounds: wrong header, MIME, source pixel dimensions, file type, outside-canvas and editing rejected",()=>{
  for(const fixture of [{mimeType:"image/jpeg"},{bytes:new ArrayBuffer(9)},{bytes:new ArrayBuffer(40)},
    {pixelWidth:2},{pixelHeight:9},{width:0},{height:Infinity},{bytes:new Uint8Array(64)}]){
    assert.throws(()=>geometry({...png(),...fixture},{x:0,y:0}),/PNG|dimensions/);
  }
  for(const view of [{...v,readOnly:true},{...v,editing:true},{...v,zoom:0},{...v,width:0}])
    assert.throws(()=>viewportPoint(view,null),/editable|unavailable/);
  assert.throws(()=>viewportPoint(v,{clientX:2,clientY:44}),/inside/);
  const huge=geometry({...png(),width:4800,height:2400},{x:0,y:0});assert.equal(huge.width,2400);assert.equal(huge.height,1200);
});
test("native image is unique, selected, persisted, and captured as exactly one undo; blank undo exports no lost image bytes",async()=>{
  globalThis.requestAnimationFrame ||= cb=>setTimeout(cb,0);globalThis.cancelAnimationFrame ||= clearTimeout;
  const f=fixture(),a=f.ed.command(cmd()),b=f.ed.command(cmd());assert.notEqual(a.id,b.id);assert.notEqual(a.fileId,b.fileId);
  assert.equal(f.draws.length,2);assert.equal(f.history.length,2);
  for(const diff of f.draws)assert.equal(diff.captureUpdate,"IMMEDIATELY");
  assert.deepEqual(f.state().selectedElementIds,{[b.id]:true});
  const saved=JSON.parse(JSON.stringify(f.ed.getScene()));assert.deepEqual(Object.keys(saved.files).sort(),[a.fileId,b.fileId].sort());
  const board2=fixture(); await board2.ed.load(saved);
  const reopened=board2.ed.getScene();assert.equal(reopened.elements[0].fileId,a.fileId);assert.equal(reopened.files[a.fileId].dataURL,pngUrl);
  assert.equal(reopened.elements[1].fileId,b.fileId);assert.equal(reopened.files[b.fileId].dataURL,pngUrl);
  f.undo();assert.equal(f.ed.getScene().elements.length,1);assert.equal(Object.keys(f.ed.getScene().files).length,1);
  f.undo();assert.deepEqual(f.ed.getScene().files,{});assert.equal(f.ed.getScene().elements.length,0);
});
test("invalid or collaborative/readonly board cannot receive a crop or file bytes",()=>{
  const f=fixture();
  for(const changes of [{pixelWidth:23},{width:30000},{dataURL:pngUrl.replace("png","jpeg")},{x:Infinity}])assert.throws(()=>f.ed.command(cmd(changes)));
  f.off({collaborators:new Map([["present",{}]])});assert.throws(()=>f.ed.command(cmd()),/editable local/);
  f.off({collaborators:new Map(),viewModeEnabled:true});assert.throws(()=>f.ed.command(cmd()),/read-only/);
  assert.equal(f.draws.length,0);assert.deepEqual(f.api.getFiles(),{});
});
test("MV3 adds an exact-origin reference page, no exposed workspace libraries or privileges",()=>{
  const dir=path.join(__dirname,"../extension"),m=JSON.parse(fs.readFileSync(path.join(dir,"manifest.json")));
  assert.deepEqual(m.permissions.slice().sort(),["activeTab","storage"]);assert.deepEqual(m.optional_permissions,["scripting"]);
  const isolated=m.content_scripts.find(x=>x.js.includes("pdf-pane-client.js"));assert.equal(isolated.world,"ISOLATED");
  assert.equal(isolated.js.indexOf("pdf-pane-client.js")<isolated.js.indexOf("app.js"),true);
  assert.equal(isolated.js.indexOf("workspace-drop-client.js")<isolated.js.indexOf("app.js"),true);
  const war=m.web_accessible_resources.flatMap(x=>{assert.deepEqual(x.matches,["https://excalidraw.com/*"]);return x.resources;});
  assert.deepEqual(war.slice().sort(),["editor-pane.html","pdf-pane.html","workspace-drop.html"]);
});

test('source command recognizes one selected crop only, and metadata never enters the linked native scene',()=>{
  const f=fixture(),crop=f.ed.command(cmd({source:{path:'not-a-real-source.pdf',token:'not-for-the-editor'}}));
  const view={selectedElementIds:{[crop.id]:true}};
  assert.equal(RevBoardCrop.selected(view),crop.id);
  for(const other of [{editing:true},{readOnly:true},{selectedElementIds:{}},{selectedElementIds:{normal:true}},
      {selectedElementIds:{[crop.id]:true,another:true}}])
    assert.equal(RevBoardCrop.selected({...view,...other}),null);
  const scene=f.ed.getScene(),image=scene.elements[0];
  assert.equal(image.link,null);assert.equal(image.customData,undefined);
  assert.equal(JSON.stringify(scene).includes('not-a-real-source'),false);
  assert.equal(JSON.stringify(scene).includes('not-for-the-editor'),false);
  f.undo();assert.equal(f.ed.getScene().elements.length,0);
});
