"use strict";
/* Real pinned native scene, marquee, drag/binding, wrap & container sizing engines;
 * deterministic text advances instead of a browser font/canvas. No DOM input,
 * compositor claims, user drawings, network, or release artefacts are required.
 * Optionally pass the published v0.8.0 extension directory to compare old live-fit.
 */
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,"../.."),deps=path.join(root,"editor-deps");
const {attach}=require(path.join(root,"extension/editor-interactions.js"));
const {build}=require(path.join(deps,"node_modules/esbuild"));
const snapshot=els=>JSON.parse(JSON.stringify(els,(k,v)=>["version","versionNonce","updated","index"].includes(k)?undefined:v));
const props=(id,type,x,y,width,height)=>({id,type,x,y,width,height,angle:0,seed:42,version:1,versionNonce:4,updated:47,groupIds:[],frameId:null,roundness:null,strokeStyle:"solid",roughness:0,strokeWidth:2,backgroundColor:"#ffffff",strokeColor:"#222222",fillStyle:"solid",opacity:100,isDeleted:false,locked:false,boundElements:[]});
function seed(){
  const a=props("a","rectangle",800,330,120,80),b=props("b","rectangle",400,330,120,80),w=props("wire","arrow",794,370,268,0);
  Object.assign(w,{backgroundColor:"transparent",points:[[0,0],[-268,0]],elbowed:false,startArrowhead:null,endArrowhead:"arrow",startBinding:{elementId:"a",mode:"orbit",fixedPoint:[0,.5]},endBinding:{elementId:"b",mode:"orbit",fixedPoint:[1,.5]}});
  for(const n of [a,b])n.boundElements.push({id:"wire",type:"arrow"});return [a,b,w].map((e,i)=>({...e,index:"a"+i}));
}
function canvasPrefs(scene,ids){
  const ev={isTrusted:true,isPrimary:true,pointerId:1,buttons:1,button:0,target:{matches:()=>true}};
  const win={on:{},addEventListener(k,fn){this.on[k]=fn;},removeEventListener(k){delete this.on[k];}};
  const a={activeTool:{type:"selection"},boxSelectionMode:"contain",selectedElementIds:Object.fromEntries(ids.map(id=>[id,true]))};
  let down,up;
  const api={getSceneElementsMapIncludingDeleted:()=>scene.getNonDeletedElementsMap(),getAppState:()=>a,
    updateScene:d=>{assert.equal(d.captureUpdate,"NEVER");assert.equal(d.elements,undefined);Object.assign(a,d.appState);},
    onPointerDown:cb=>{down=cb;return()=>down=null;},onPointerUp:cb=>{up=cb;return()=>up=null;}};
  const c=attach(api,{ownerDocument:{defaultView:win,addEventListener(){},removeEventListener(){}},contains:()=>true,closest:()=>null},()=>true);
  return {c,a,begin:id=>{const d={hit:{element:scene.getElement(id)},drag:{hasOccurred:false}};down(a.activeTool,d,ev);return d;},
    end:d=>up(a.activeTool,d,ev)};
}
(async()=>{
 const bundled=await build({stdin:{contents:'export {Scene,mutateElement,dragSelectedElements,getElementsWithinSelection,computeContainerDimensionForBoundText,getBoundTextMaxWidth,getBoundTextMaxHeight,wrapText,measureText} from "@excalidraw/element";',resolveDir:deps},format:"iife",globalName:"Native",platform:"browser",bundle:true,minify:true,conditions:["production","browser","module"],write:false});
 const realm=vm.createContext({console,window:{},self:{},document:{},navigator:{platform:"Linux",userAgent:"Chromium"},setTimeout,clearTimeout,TextEncoder,TextDecoder,URL,performance,crypto:globalThis.crypto});
 vm.runInContext(bundled.outputFiles[0].text,realm);const n=realm.Native;
 const report={engine:require(path.join(deps,"node_modules/@excalidraw/element/package.json")).version,
   scope:"Pinned Excalidraw scene/geometry/drag/text-layout kernels, deterministic text advances; not browser input or painted frames."};
 // A branch appends two index:null elements after an already-indexed source.
 // Scene.replaceAllElements assigns their fractional indices in place *inside*
 // its native write. Raw stamps taken before this call are not post-write proof.
 {
   const [initial,child,wire]=seed();
   const scene=new n.Scene([{...initial,boundElements:[]}]);
   const parent={...scene.getElement(initial.id),boundElements:[{type:"arrow",id:wire.id}],
     version:initial.version+1,versionNonce:17};
   child.index=null;wire.index=null;
   const next=[parent,child,wire],before=next.map(e=>[e.version,e.versionNonce,e.index]);
   const expected=snapshot(next);
   let inWrite=false,observed=false;
   const off=scene.onUpdate(()=>{
     if(!inWrite)return;
     for(const el of next)assert.equal(scene.getElement(el.id),el);
     observed=true;
   });
   inWrite=true;scene.replaceAllElements(next);inWrite=false;
   assert.equal(observed,true);
   assert.deepEqual(snapshot(next),expected); // geometry, ownership and endpoint bindings
   assert.deepEqual([parent.version,parent.versionNonce,parent.index],before[0]);
   for(const [i,el] of [child,wire].entries()){
     assert.equal(el.version,before[i+1][0]+1);
     assert.equal(typeof el.index,"string");
     assert.ok(Number.isSafeInteger(el.versionNonce));
   }
   assert.ok(parent.index<child.index&&child.index<wire.index);
   const normalized=next.map(e=>[e.version,e.versionNonce,e.index]);
   scene.replaceAllElements(next);
   assert.deepEqual(next.map(e=>[e.version,e.versionNonce,e.index]),normalized);
   const originalX=child.x;
   n.mutateElement(child,scene.getNonDeletedElementsMap(),{x:originalX+7});
   assert.equal(scene.getElement(child.id),child); // identity alone cannot attest later edits
   assert.equal(child.x,originalX+7);assert.equal(child.version,normalized[1][0]+1);
   off();scene.destroy();
   report.branchPublication={freshIndicesAssignedInPlace:2,modelVisibleInsideNativeWrite:true,
     repeatWithoutChangesPreservesStamps:true,laterInPlaceUserEditChangesStamp:true};
 }
 function drag(ids,guard,dx,dy){
   const scene=new n.Scene(seed()),ctl=canvasPrefs(scene,ids);ctl.c.configure({boxSelectionMode:"enclose",protectConnections:guard});
   const d=ctl.begin("a"),els=scene.getNonDeletedElements(),orig=new Map(els.map(e=>[e.id,structuredClone(e)]));
   n.dragSelectedElements({originalElements:orig},scene.getSelectedElements(ctl.a),{x:dx,y:dy},scene,{x:0,y:0},null);
   d.drag.hasOccurred=true;ctl.end(d);const result=snapshot(scene.getNonDeletedElements());
   assert.deepEqual(Object.keys(ctl.a.selectedElementIds),ids);ctl.c.close();scene.destroy();return result;
 }
 for(const [dx,dy] of [[-490,0],[260,-400],[0,-110],[325,200]]){
   const expected=drag(["a"],false,dx,dy),before=drag(["a","wire"],false,dx,dy),actual=drag(["a","wire"],true,dx,dy);
   assert.equal(before[2].endBinding,null);assert.deepEqual(before[1].boundElements,[]);
   assert.deepEqual(actual,expected);assert.equal(actual[2].startBinding.elementId,"a");assert.equal(actual[2].endBinding.elementId,"b");
   assert.deepEqual(actual[1].boundElements,[{id:"wire",type:"arrow"}]);
 }
 report.binding={nativeDetachedControl:true,guardMatchedOwnerOnlyNativeDrag:4};
 const scene=new n.Scene(seed()),ctl=canvasPrefs(scene,[]),rect=props("drag","selection",760,295,60,70);
 for(const [pref,expected] of [["enclose",[]],["intersect",["a"]]]){
   ctl.c.configure({boxSelectionMode:pref,protectConnections:true});
   assert.deepEqual(Array.from(n.getElementsWithinSelection(scene.getNonDeletedElements(),rect,scene.getNonDeletedElementsMap(),true,ctl.a.boxSelectionMode),e=>e.id),expected);
 }
 ctl.c.close();scene.destroy();report.marquee={fullAndPartial:2};
 function engine(dir){const c=vm.createContext({Intl,console});vm.runInContext(fs.readFileSync(path.join(dir,"editor-fit.js"),"utf8"),c);return c.RevEditorFit;}
 const advance=s=>[...s].reduce((a,g)=>a+(/\s/u.test(g)?4.5:g==="🍎"?18:g.codePointAt(0)>255?14:9),0);
 const env={textMetrics:{getLineWidth:s=>advance(s)}},font="18px Helvetica",snap=e=>[e.x+e.width/2,e.y+e.height/2];
 function wrap(l,w){const text=n.wrapText(l.originalText,font,w,env);return {text,...n.measureText(text,font,l.lineHeight,env)};}
 const measure=l=>{const m=s=>advance(s);m.wrap=w=>wrap(l,w);return m;};
 function profile(fit,type,current){
   let box={...props("shape",type,112.5,70.5,68,34),boundElements:[{id:"label",type:"text"}]},
     label={...props("label","text",113,72,38,22.5),text:"Start",originalText:"Start",fontFamily:2,fontSize:18,textAlign:"center",verticalAlign:"middle",lineHeight:1.25,containerId:"shape",autoResize:true};
   const start={...box,expected:{...box},pinCenter:true,preview:true},initial=snap(box),trace=[];
   function hostHeight(){const max=n.getBoundTextMaxHeight(box,label);
     if(label.height>max||box.height>start.height&&label.height<max)box.height=n.computeContainerDimensionForBoundText(label.height,type);
   }
   const apply=(text,submit=false)=>{
     if(!submit){label.originalText=text;Object.assign(label,wrap(label,n.getBoundTextMaxWidth(box,label)));hostHeight();}
     const plan=fit.plan([box,label],["shape"],{paddingEm:1,maxWidthEm:11},measure,{},null,current?{...start,preview:!submit}:null);
     assert.ok(!plan.result.skipped,JSON.stringify(plan.result));
     if(plan.patches.has("shape")){box={...box,...plan.patches.get("shape")};start.expected={...box};}
     if(plan.patches.has("label"))label={...label,...plan.patches.get("label")};
     if(!submit)hostHeight();
     trace.push(Math.hypot(snap(box)[0]-initial[0],snap(box)[1]-initial[1]));
   };
   let text="This pasted paragraph has many words to wrap before another hard line.";
   apply(text);
   for(const c of "\nSecond line with emoji 🍎 and a few more words")apply(text+=c);
   for(let i=0;i<29;i++)apply(text=text.slice(0,-1));apply(text,true);
   const final=fit.plan([box,label],["shape"],{paddingEm:1,maxWidthEm:11},measure);
   if(current){assert.equal(final.patches.size,0);assert.ok(Math.max(...trace)<1e-8,JSON.stringify(trace));}
   return {type,maxCenterDrift:+Math.max(...trace).toFixed(4),finalDrift:+trace.at(-1).toFixed(4),samples:trace.length};
 }
 const E=engine(path.join(root,"extension"));report.fixed=["rectangle","ellipse","diamond"].map(t=>profile(E,t,true));
 if(process.argv[2]){
   const old=engine(path.resolve(process.argv[2]));report.v080=["rectangle","ellipse","diamond"].map(t=>profile(old,t,false));
   assert.ok(report.v080.every(r=>r.maxCenterDrift>20),"The published control did not reproduce the moving center");
 }
 console.log(JSON.stringify(report,null,2));process.exit(0); // the native library starts global cleanup timers
})().catch(e=>{console.error(e?.stack||e);process.exit(1)});
