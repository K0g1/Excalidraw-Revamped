const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {key,preferences,pointerButton}=require("../extension/selection-mode.js");
const {applyMode,attach,mask,outline,legacySelection,legacyHit}=require("../extension/editor-lasso.js");

const inside=(p,poly)=>mask(poly).inside(p),enclosed=(shape,poly)=>mask(poly).enclosed(shape);
function storage(){
  let deliver;
  const listeners=new Set(),writes=[];
  const origin=new Promise(r=>{deliver=r;});
  return {listeners,writes,deliver,local:{
    get:k=>{assert.equal(k,key);return origin;},
    set:async value=>{writes.push(value);}
  },onChanged:{addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn)},
  change(mode,area="local",k=key){for(const fn of listeners)fn({[k]:{newValue:mode}},area);}};
}
test("the isolated preference handles slow reads, shared writes, corrupt values and teardown",async()=>{
  const store=storage(),received=[],pref=preferences(store,v=>received.push(v));
  store.change("lasso","sync");store.change("lasso","local","other");
  assert.equal(pref.get(),null);
  store.change("lasso");store.deliver({[key]:"box"});await pref.ready;
  assert.deepEqual(received,["lasso"]);assert.equal(store.writes.length,0);
  for(const bad of [{mode:"box"},false,"Lasso","__proto__","selection"]){
    store.change(bad);await assert.rejects(pref.save(bad),/save/);
  }
  assert.equal(pref.get(),"lasso");assert.deepEqual(store.writes,[]);
  await pref.save("box");store.change("box");
  assert.deepEqual(store.writes,[{[key]:"box"}]);assert.deepEqual(received,["lasso","box"]);
  store.change("lasso");store.change(undefined);
  assert.equal(pref.get(),"box");
  pref.close();assert.equal(store.listeners.size,0);
  await assert.rejects(pref.save("lasso"));assert.equal(store.writes.length,1);
});
test("a late receipt never supersedes another pane, failed storage never signals a successful save",async()=>{
  const s=storage(),seen=[],pref=preferences(s,v=>seen.push(v));
  s.deliver({[key]:"lasso"});await pref.ready;
  let finish;s.local.set=()=>new Promise(ok=>{finish=ok;});
  const saving=pref.save("box");s.change("box");s.change("lasso");finish();await saving;
  assert.deepEqual(seen,["lasso","box","lasso"]);
  s.local.set=async()=>{throw Error("Storage disabled");};
  await assert.rejects(pref.save("box"),/disabled/);assert.equal(pref.get(),"lasso");
  pref.close();
});
test("the pointer context target excludes other tools, disabled controls and non-toolbar items",()=>{
  function control(id,enabled=true,toolbar=true,legacy=false){
    const button={dataset:{testid:id},value:legacy?"selection":"",disabled:!enabled,getAttribute:()=>null};
    const el=Object.assign(legacy?{dataset:{}}:button,{
      closest:q=>q===".excalidraw .App-toolbar"&&toolbar?{}:null,
      matches:()=>!legacy,querySelector:()=>button});
    return pointerButton({closest:()=>el});
  }
  assert.ok(control("toolbar-selection"));assert.ok(control("toolbar-lasso"));
  assert.ok(control(undefined,true,true,true));assert.ok(!control("toolbar-arrow"));
  assert.ok(!control("toolbar-lasso",false));assert.ok(!control("toolbar-lasso",true,false));
});
function fixture(){
  const a={activeTool:{type:"selection",locked:false},preferredSelectionTool:{type:"selection",initialized:true},
    cursorButton:"up",selectedElementIds:{keep:true},selectedGroupIds:{untouched:true}};
  const writes=[],tools=[];
  const api={getAppState:()=>a,
    setActiveTool:(tool,options)=>{tools.push([tool,options]);a.activeTool={...a.activeTool,...tool};},
    updateScene:change=>{writes.push(change);Object.assign(a,change.appState);}};
  return {a,writes,tools,api};
}
test("native choice updates only transient toolbar state, preserves selection and leaves drawing tools alone in the other pane",()=>{
  const {a,api,writes,tools}=fixture();
  a.activeTool.type="freedraw";
  assert.ok(applyMode(api,a,"lasso",false));
  assert.deepEqual(writes,[{appState:{preferredSelectionTool:{type:"lasso",initialized:true}},captureUpdate:"NEVER"}]);assert.deepEqual(tools,[]);
  assert.equal(a.activeTool.type,"freedraw");
  applyMode(api,a,"lasso",true);
  assert.deepEqual(tools,[[{type:"lasso",fromSelection:false},{keepSelection:true}]]);
  applyMode(api,a,"lasso",false);assert.equal(writes.length,1);assert.equal(tools.length,1);
  applyMode(api,a,"box",true);assert.equal(a.activeTool.type,"selection");
  assert.deepEqual(a.selectedElementIds,{keep:true});assert.deepEqual(a.selectedGroupIds,{untouched:true});
  assert.ok(writes.every(c=>c.captureUpdate==="NEVER"&&!c.elements));
});
test("an older host without preferredSelectionTool never gets an unsupported native tool",()=>{
  const {a,api,writes,tools}=fixture();delete a.preferredSelectionTool;
  assert.ok(applyMode(api,a,"lasso",true));assert.equal(writes.length,0);assert.equal(tools.length,0);
  a.activeTool.type="rectangle";applyMode(api,a,"lasso",true);assert.equal(tools[0][0].type,"selection");
  delete api.setActiveTool;a.activeTool.type="rectangle";assert.equal(applyMode(api,a,"lasso",true),false);
});
test("the renderer checks editor state, rejects untyped inputs, defers live-gesture changes and reconciles compact-to-wide resets",()=>{
  const {a,api,writes}=fixture(),tasks=new Map();
  const win=new EventTarget(),doc=new EventTarget();
  let counter=0,enabled=true;
  Object.assign(win,{document:doc,top:win,requestAnimationFrame:fn=>{tasks.set(++counter,fn);return counter;},cancelAnimationFrame:id=>tasks.delete(id)});
  doc.defaultView=win;
  const root={ownerDocument:doc,isConnected:true,closest:()=>null};
  const control=attach(api,root,()=>enabled);
  const flush=()=>{for(const [id,fn] of tasks){tasks.delete(id);fn();}};
  for(const condition of ["viewModeEnabled","isCollaborating","isResizing","isRotating","openDialog","editingTextElement","newElement","selectedElementsAreBeingDragged"]){
    a[condition]=true;assert.equal(control.set("lasso",true),false);delete a[condition];
  }
  for(const input of ["selection",false,{type:"lasso"},null])assert.equal(control.set(input,true),false);
  assert.equal(control.set("lasso",1),false);
  enabled=false;assert.equal(control.set("lasso",true),false);enabled=true;
  a.cursorButton="down";control.set("lasso",false);control.changed(a);flush();assert.equal(writes.length,0);
  a.cursorButton="up";control.changed(a);flush();assert.equal(a.activeTool.type,"lasso");
  control.changed(a);a.preferredSelectionTool.type="selection";control.changed(a);flush();
  assert.equal(a.preferredSelectionTool.type,"lasso");
  control.close();assert.equal(control.set("box",true),false);assert.equal(tasks.size,0);
});
const el=(id,x,y,more={})=>({id,type:"rectangle",x,y,width:10,height:10,angle:0,groupIds:[],...more});
const box=[[0,0],[100,0],[100,100],[0,100]];
const notch=[[0,0],[100,0],[100,100],[60,100],[60,35],[40,35],[40,100],[0,100]];
test("legacy geometry checks actual edges, boundary points, a concave notch, negative polylines and rotation",()=>{
  assert.equal(inside([10,80],notch),true);assert.equal(inside([55,60],notch),false);
  assert.equal(inside([100,70],notch),true);
  assert.ok(!enclosed([[5,61],[95,61]],notch));
  const staggered=[[0,0],[100,0],[100,100],[75,100],[75,60],[75,20],[63,20],[63,60],[63,100],[0,100]];
  assert.ok(!enclosed([[10,60],[90,60]],staggered)); // both crossings are exact polygon vertices
  assert.ok(enclosed([[5,61],[5,10],[85,10],[95,61]],notch));
  assert.ok(enclosed(outline(el("ellipse",5,5,{type:"ellipse"})),box));
  assert.ok(!enclosed(outline(el("tilted",90,50,{angle:Math.PI/4})),box));
  assert.ok(enclosed(outline(el("diamond",5,5,{type:"diamond",angle:Math.PI/4})),box));
  const line=outline(el("line",90,90,{type:"line",points:[[0,0],[-75,-65]]}));
  assert.deepEqual(line,[[90,90],[15,25]]);
  assert.ok(!enclosed(line,notch));assert.ok(enclosed(line,box));
});
test("legacy drag detection uses the real diagonal, not its entire bounding rectangle",()=>{
  const arrow=el("arrow",0,0,{type:"arrow",points:[[0,0],[100,100]],strokeWidth:4});
  const over=p=>legacyHit(arrow,outline(arrow),[0,0,100,100],p,8);
  assert.equal(over([0,95]),false);
  assert.equal(over([48,53]),true);
  assert.equal(over([-7,-7]),true);
  assert.equal(over([-9,-9]),false);
  assert.equal(over([100,100]),true);
});
test("indexed polygon bands agree with a reference parity scan of irregular outlines",()=>{
  let seed=23;
  const next=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2**32);
  for(const len of [3,4,9,64,101,203,511]){
    const shape=Array.from({length:len},(_,i)=>{
      const t=2*Math.PI*i/len,r=5+next()*75;
      return [r*Math.sin(t)+310,r*Math.cos(t)-711];
    });
    const region=mask(shape);
    for(const vertex of shape)assert.ok(region.inside(vertex));
    for(let n=0;n<300;n++){
      const x=230+next()*160,y=-791+next()*160;
      let winding=0;
      for(let i=0,j=len-1;i<len;j=i++){
        const [x0,y0]=shape[j],[x1,y1]=shape[i];
        if((y0<=y&&y<y1)||(y1<=y&&y<y0))
          if(x0+(x1-x0)*(y-y0)/(y1-y0)>x)winding++;
      }
      assert.equal(region.inside([x,y]),winding%2===1);
    }
  }
});
test("legacy selection respects bound labels, grouped and locked items, frames, modifiers, and makes no mutations",()=>{
  const els=[el("inside",7,5),el("caption",8,5,{type:"text",containerId:"inside"}),
    el("A",10,25,{groupIds:["group"]}),el("B",23,25,{groupIds:["group"]}),
    el("C",35,25,{groupIds:["broken"]}),el("D",45,25,{groupIds:["broken"],locked:true}),
    el("locked",10,40,{locked:true}),el("old",200,300),el("gone",3,3,{isDeleted:true}),
    el("connector",10,50,{type:"arrow",points:[[0,0],[52,0]]}),el("caption2",125,125,{type:"text",containerId:"connector"}),
    el("frame",25,60,{type:"frame",width:30,height:30}),el("child",33,65,{frameId:"frame"}),
    el("lost",70,65,{frameId:"missing"}),el("cycle",80,65,{frameId:"cycle"})];
  const a={selectedElementIds:{old:true}},snapshot=JSON.stringify([els,a]);
  const selected=legacySelection(els,box,a,false);
  assert.deepEqual(selected.selectedElementIds,{inside:true,A:true,B:true,frame:true});
  assert.deepEqual(selected.selectedGroupIds,{group:true});
  assert.deepEqual(legacySelection(els,box,a,true).selectedElementIds,{...selected.selectedElementIds,old:true});
  assert.deepEqual(legacySelection(els,box,{...a,lockedMultiSelections:{group:true,inside:true}},false).selectedElementIds,{frame:true});
  assert.deepEqual(legacySelection(els,[],a,true).selectedElementIds,{old:true});
  assert.equal(JSON.stringify([els,a]),snapshot);
});
test("the extension and split editor load both scripts in their intended worlds without new permissions",()=>{
  const root=path.join(__dirname,"../extension"),manifest=require(path.join(root,"manifest.json"));
  const main=manifest.content_scripts.find(e=>e.world==="MAIN").js;
  assert.ok(!main.includes("selection-mode.js"));
  assert.deepEqual(main.slice(-4),["editor-lasso.js","editor-paper.js","editor-core.js","editor-main.js"]);
  const isolated=manifest.content_scripts.find(e=>e.js.includes("selection-mode.js"));
  assert.equal(isolated.world,"ISOLATED");assert.ok(isolated.js.indexOf("editor.js")>isolated.js.indexOf("selection-mode.js"));
  const pane=fs.readFileSync(path.join(root,"editor-pane.html"),"utf8");
  assert.ok(pane.indexOf("selection-mode.js")>0&&pane.indexOf("selection-mode.js")<pane.indexOf("editor-lasso.js")&&pane.indexOf("editor-lasso.js")<pane.indexOf("editor-core.js"));
  assert.deepEqual(manifest.permissions,["storage","activeTab"]);
  for(const file of ["selection-mode.js","editor-lasso.js"]){
    assert.doesNotMatch(fs.readFileSync(path.join(root,file),"utf8"),/\b(localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|postMessage|innerHTML|eval)\b/);
  }
});
