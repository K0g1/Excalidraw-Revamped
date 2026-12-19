"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
require("../extension/editor-fit.js");require("../extension/editor-core.js");
const {plan,makeMeasurer,settings}=globalThis.RevEditorFit;
const gr=new Intl.Segmenter(undefined,{granularity:"grapheme"});
const glyphs=s=>Array.from(gr.segment(s),x=>x.segment);
const widthFor=font=>s=>glyphs(s).reduce((a,g)=>a+font*(g===" "?.3:/^[il!.,]$/.test(g)?.25:/^[MW]$/.test(g)?.9:.6),0);
const metrics=el=>widthFor(el.fontSize);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,String(a)+" != "+b);
const plain=(id,type,props={})=>({id,type,x:100,y:80,width:220,height:140,angle:0,isDeleted:false,locked:false,groupIds:[],frameId:null,version:3,versionNonce:404,updated:47,...props});
function pair(original="A useful figure note",type="rectangle",prefs={}){
 const {box={},label={}}=prefs;
 const b=plain("shape",type,{boundElements:[{id:"label",type:"text"}],...box});
 const l=plain("label","text",{containerId:b.id,originalText:original,text:"stale wrapped text",fontSize:20,fontFamily:2,lineHeight:1.25,textAlign:"center",verticalAlign:"middle",autoResize:true,...label});
 return [b,l];
}
const p=(els,ids=["shape"],opts={})=>plan(els,ids,opts,metrics);
const merged=(els,z)=>els.map(e=>z.patches.has(e.id)?{...e,...z.patches.get(e.id)}:e);
const center=e=>[e.x+e.width/2,e.y+e.height/2];
const factor=e=>e.type==="ellipse"?Math.SQRT1_2:e.type==="diamond"?.5:1;
function inside(b,l,pad){
 const f=factor(b);
 assert.ok(b.width*f+.51>=l.width+10); // host's minimum 5px around a width-capped label
 assert.ok(b.height*f+.51>=l.height+2*pad);
 const [cx,cy]=center(b),[tx,ty]=center(l),angle=b.angle||0,c=Math.cos(angle),s=Math.sin(angle);
 const ox=(tx-cx)*c+(ty-cy)*s,oy=-(tx-cx)*s+(ty-cy)*c;
 assert.ok(Math.abs(ox)+l.width/2<=b.width*f/2-5+.8);
 assert.ok(Math.abs(oy)+l.height/2<=b.height*f/2-5+.8);
 if(l.textAlign==="right")assert.ok(ox>=-.6);
 if(l.verticalAlign==="bottom")assert.ok(oy>=-.6);
 for(const line of l.text.split("\n"))assert.ok(widthFor(l.fontSize)(line)<=l.width+1e-6);
}
test("centered independent rectangle, ellipse and diamond fit; preserve original and mixed element state; second invocation is literally empty",()=>{
 for(const type of ["rectangle","ellipse","diamond"]){
  const orig=pair("Short title\n\nFirst point and a second, deliberately longer point.",type,{box:{angle:.63,customData:{keep:1}},label:{textAlign:"right",verticalAlign:"bottom",foo:"yes"}});
  const frozen=structuredClone(orig),q=p(orig,["shape","label","shape"]);
  assert.deepEqual(q.result,{changed:1,unchanged:0,skipped:0,reasons:{}});
  const [b,l]=merged(orig,q);near(center(b)[0],center(orig[0])[0]);near(center(b)[1],center(orig[0])[1]);
  inside(b,l,11);assert.equal(l.angle,.63);assert.equal(l.originalText,orig[1].originalText);assert.equal(l.textAlign,"right");assert.equal(l.fontSize,20);
  assert.equal(b.customData.keep,1);assert.equal(l.foo,"yes");assert.equal(b.boundElements[0].id,l.id);assert.equal(l.containerId,b.id);
  assert.match(l.text,/Short title\n\n/);assert.deepEqual(orig,frozen);
  const second=p([b,l]);assert.equal(second.patches.size,0);assert.equal(second.result.unchanged,1);
 }
});
test("a label shorter than the target shrinks; a too-small shape grows; font size and padding scale in scene units",()=>{
 const small=pair("Title","rectangle",{box:{width:1,height:1}}),large=pair("Title","rectangle",{box:{width:800,height:700}});
 const a=merged(small,p(small))[0],b=merged(large,p(large))[0];near(a.width,b.width);near(a.height,b.height);
 assert.ok(a.width>small[0].width && b.width<large[0].width);
 const at=pair("uniform scale test that should wrap","rectangle"),bt=pair(at[1].originalText,"rectangle",{label:{fontSize:40}});
 const aa=merged(at,p(at)),bb=merged(bt,p(bt));
 near(bb[0].width,aa[0].width*2);near(bb[0].height,aa[0].height*2);assert.equal(aa[1].text,bb[1].text);
 const largerPad=merged(large,p(large,["shape"],{paddingEm:1.2}));near(largerPad[0].width-b.width,2*(24-11));
});
test("width and aspect settings affect actual wrapping, input prefs finite and clamped, zero selection means zero edits",()=>{
 const els=pair("The harbor route follows the river past the new library and then turns south onto a tree lined public avenue.");
 const narrow=merged(els,p(els,["label"],{maxWidthEm:8})),wide=merged(els,p(els,["label"],{maxWidthEm:64,aspectRatio:4}));
 assert.ok(narrow[1].width<=160+1e-6);assert.ok(wide[0].width>narrow[0].width);assert.ok(wide[0].height<narrow[0].height);
 assert.deepEqual(settings({paddingEm:0,maxWidthEm:1e5,aspectRatio:NaN}),{paddingEm:.25,maxWidthEm:64,aspectRatio:1.8});
 assert.equal(p(els,[]).patches.size,0);const low=merged(els,p(els,["shape"],{aspectRatio:1}));assert.ok(wide[0].width>low[0].width);
});
test("mixed scripts, CJK, bidi, hard blank lines and unsplittable grapheme clusters preserve logical source and units",()=>{
 const family="👨‍👩‍👦", combined="e\u0301", input="مرحبا بالعالم\n\n"+family.repeat(24)+"\n"+combined.repeat(55)+"\n今日、東京の図書館に行く。";
 const els=pair(input),[b,l]=merged(els,p(els,["label"],{maxWidthEm:8}));inside(b,l,11);assert.equal(l.originalText,input);
 assert.ok(l.text.includes("\n\n"));const raw=glyphs(input.replace(/\s/g,"")),rendered=glyphs(l.text.replace(/\s/g,""));assert.deepEqual(raw,rendered);
 for(const line of l.text.split("\n")){assert.ok(!line.startsWith("\u200d")&&!line.endsWith("\u200d"));assert.ok(!line.startsWith("\u0301"));}
});
test("legal two-point geometry gap and far endpoint remain fixed, both selected ends adjusted just once",()=>{
 const els=pair("Hi"),[box]=els;box.boundElements.push({id:"edge",type:"arrow"});
 // Right-side endpoint includes 4 scene units of gap from the current shape.
 const a=plain("edge","arrow",{x:box.x+box.width+4,y:center(box)[1],width:200,height:0,points:[[0,0],[200,0]],startBinding:{elementId:"shape",mode:"orbit",fixedPoint:[1,.5],focus:0,gap:4}});
 const base=[...els,a],checked=merged(base,p(base)),[newBox,,newEdge]=checked;
 near(newEdge.x,newBox.x+newBox.width+4);near(newEdge.y,center(newBox)[1]);
 near(newEdge.x+newEdge.points[1][0],a.x+200);assert.equal(newEdge.startBinding,a.startBinding);
 assert.equal(p(checked).patches.size,0);
 const other=plain("other","rectangle",{x:580,y:80,width:100,height:140,boundElements:[{id:"otherText",type:"text"},{id:"edge",type:"arrow"}]});
 const ot={...els[1],id:"otherText",containerId:"other",originalText:"second",text:"second"};
 const endX=other.x-6;a.points[1]=[endX-a.x,0];a.width=endX-a.x;a.endBinding={elementId:"other",mode:"orbit",fixedPoint:[0,.5],gap:6};
 const both=[...base,other,ot], got=merged(both,p(both,["shape","other"]));
 near(got[2].x,got[0].x+got[0].width+4);near(got[2].x+got[2].points[1][0],got[3].x-6);near(got[2].width,Math.abs(got[2].points[1][0]));
});
test("rotated container has stable center, and interior connector keeps its normalized attachment",()=>{
 const a=Math.PI/2,els=pair("Title","rectangle",{box:{angle:a}}),box=els[0];
 box.boundElements.push({id:"edge",type:"arrow"});const [cx,cy]=center(box);
 const arr=plain("edge","arrow",{x:cx,y:cy+box.width*.25,points:[[0,0],[200,120]],width:200,height:120,startBinding:{elementId:box.id,mode:"inside",fixedPoint:[.75,.5]}});
 const base=[...els,arr],[nb,,edge]=merged(base,p(base));near(edge.x,cx);near(edge.y,cy+nb.width*.25);near(center(nb)[0],cx);near(center(nb)[1],cy);
});
test("unsafe or ambiguous selection skips without modifying any member of that pair",()=>{
 for(const [reason,mk] of [
 ["locked",x=>{x[0].locked=true;}],["locked",x=>{x[1].locked=true;}],
 ["locked",x=>{x[0].frameId="f";x.push(plain("f","frame",{locked:true}));}],
 ["locked",x=>{x[1].frameId="missing";}],
 ["emptyText",x=>{x[1].originalText=" \n ";}],["unsupportedShape",x=>{x[0].type="stickynote";}],
 ["unsupportedShape",x=>{x[0].type="ellipse";x[0].arc={start:1,sweep:1};}],
 ["noBoundText",x=>{x[1].containerId=null;x[0].boundElements=[];}],
 ["incompleteBinding",x=>{x[0].boundElements=[];}],
 ["incompleteBinding",x=>{x.push({...x[1],id:"secondLabel"});}],
 ["missingOriginalText",x=>{delete x[1].originalText;}],["textTooLong",x=>{x[1].originalText="x".repeat(8193);}],
 ["unsupportedMetrics",x=>{x[1].fontSize=0;}],
 ["complexConnector",x=>{x[0].boundElements.push({id:"edge",type:"arrow"});x.push(plain("edge","arrow",{points:[[0,0],[1,5]],elbowed:true,startBinding:{elementId:"shape"}}));}],
 ["complexConnector",x=>{x[0].boundElements.push({id:"edge",type:"arrow"});x.push(plain("edge","arrow",{points:[[0,0],[1,5]],locked:true,startBinding:{elementId:"shape"}}));}],
 ["incompleteBinding",x=>{x[0].boundElements.push({id:"missingEdge",type:"arrow"});}]
 ]){
  const arr=pair();mk(arr);const r=p(arr);assert.equal(r.patches.size,0,reason);assert.equal(r.result.reasons[reason],1,reason);
 }
 const group=pair("map","rectangle",{box:{groupIds:["protected"]}});
 for(const id of ["protected","shape","label"])assert.equal(plan(group,["shape"],{},metrics,{[id]:true}).result.reasons.locked,1);
});
test("browser measurer uses selected font, guards unknown / loading faces, and caches canvas measurements",()=>{
 const ctx={font:"",textRendering:"",calls:0,measureText(v){this.calls++;return {width:v.length*8};}},doc={createElement(){return {getContext:()=>ctx};},fonts:{check:()=>true}};
 const el=pair()[1],factory=makeMeasurer(doc),w=factory(el,"abc");near(w("Wi"),16);near(w("Wi"),16);assert.equal(ctx.calls,1);assert.match(ctx.font,/20px.*Helvetica/);
 assert.throws(()=>factory({...el,fontFamily:77},"abc"),/unsupportedFont/);doc.fonts.check=()=>false;assert.throws(()=>factory(el,"abc"),/fontLoading/);
});
test("adapter applies one native immediate transaction, keeps deleted/sibling entries, and never writes no-op, empty, typed or locked data",()=>{
 let els=[...pair(),plain("untouched","image"),plain("tombstone","rectangle",{isDeleted:true})],history=[];
 const ui={selectedElementIds:{shape:true,label:false},activeTool:{type:"selection"}};
 const doc={createElement:()=>({getContext:()=>({font:"",measureText:s=>({width:widthFor(20)(s)})})})};
 const api={getAppState:()=>ui,getSceneElements:()=>els.filter(x=>!x.isDeleted),getSceneElementsIncludingDeleted:()=>els,getFiles:()=>({}),addFiles(){},updateScene(delta){history.push(delta);els=delta.elements;},onChange(){return ()=>{};}};
 const ed=RevEditorCore.adapter(api,{ownerDocument:doc,querySelector:()=>null},()=>{});
 const original=els,req={type:"fitText",settings:{}};
 assert.equal(ed.command(req).changed,1);assert.equal(history.length,1);assert.equal(history[0].captureUpdate,"IMMEDIATELY");assert.equal(history[0].appState,undefined);
 assert.equal(els[2],original[2]);assert.equal(els[3],original[3]);assert.equal(els[0].version,original[0].version+1);
 assert.equal(ed.command(req).unchanged,1);assert.equal(ed.command({...req,ids:[]}).changed,0);assert.equal(history.length,1);
 ui.viewModeEnabled=true;assert.throws(()=>ed.command(req),/read-only/);ui.viewModeEnabled=false;ui.editingTextElement=els[1];assert.throws(()=>ed.command(req),/Finish editing/);assert.equal(history.length,1);
});

test("fit on submit only arms on trusted changes and drops stale, cancelled, locked or unrelated edits",()=>{
 globalThis.cancelAnimationFrame??=clearTimeout;
 function edit(){
  const listeners={},history=[],ui={selectedElementIds:{other:true}};
  const scene=[...pair("Start"),plain("other","rectangle")];
  ui.editingTextElement=scene[1];
  const doc={createElement:()=>({getContext:()=>({font:"",measureText:s=>({width:widthFor(20)(s)})})})};
  const root={ownerDocument:doc,querySelector:()=>null,addEventListener(k,fn){listeners[k]=fn;},removeEventListener(k){delete listeners[k];}};
  const api={getAppState:()=>ui,getSceneElements:()=>scene,getFiles:()=>({}),addFiles(){},updateScene:d=>history.push(d),
    onChange(){return ()=>{};},onStateChange(k,fn){listeners[k]=fn;return ()=>{delete listeners[k];};}};
  const ed=RevEditorCore.adapter(api,root,()=>{});
  const prefs={type:"typingFitPrefs",enabled:true,afterEdit:true,settings:{paddingEm:1}};
  ed.command(prefs);
  const input=(text,props={})=>{
    listeners.input({isTrusted:true,target:{matches:()=>true,value:text},...props});
    scene[1]={...scene[1],originalText:text,text};
    assert.equal(history.length,0,"must not update while typing");
  };
  const finish=()=>{ui.editingTextElement=null;listeners.editingTextElement(null);};
  return {ed,scene,ui,history,input,finish,prefs};
 }
 const ok=edit();ok.input("New");ok.ed.command(ok.prefs);ok.finish();ok.finish();
 assert.equal(ok.history.length,1);assert.equal(ok.history[0].captureUpdate,"EVENTUALLY");assert.equal(ok.history[0].appState,undefined);
 assert.equal(ok.history[0].elements[2],ok.scene[2]);assert.equal(ok.history[0].elements[1].originalText,"New");
 assert.deepEqual(ok.ui.selectedElementIds,{other:true});ok.ed.close();
 for(const change of [
   f=>f.input("Start"),f=>f.input(" "),f=>f.input("x".repeat(8193)),
   f=>{f.scene[1].originalText="Start";}, // native cancel restores the old text
   f=>{f.scene[1].containerId="other";},f=>{f.scene[0].isDeleted=true;},
   f=>{f.scene[0].locked=true;},f=>{f.scene[1].locked=true;},f=>{f.ui.lockedMultiSelections={shape:true};},
   f=>{f.ui.viewModeEnabled=true;},f=>{f.ui.collaborators=new Map([["a",{}]]);},
   f=>{f.ed.command({...f.prefs,enabled:false});},f=>{f.scene[0].boundElements=[];},
   f=>{f.scene[0].boundElements=[null];},f=>{f.scene[0].boundElements={};}
 ]){
  const h=edit();h.input("New");change(h);h.finish();assert.equal(h.history.length,0,String(change));h.ed.close();
 }
 for(const props of [{isTrusted:false},{isComposing:true}]){
   const h=edit();h.input("Edited",props);h.finish();assert.equal(h.history.length,0);h.ed.close();
 }
});

test("rounded rectangle clearance includes ink that overhangs the advance and the quarter-circle border",()=>{
 const els=pair("Columns\nColumns\nColumns\nColumns","rectangle",{box:{roundness:{type:3},strokeWidth:3},label:{fontSize:32}});
 const factory=el=>{const m=widthFor(el.fontSize);m.overhang=()=>6;return m;};
 const checked=plan(els,["shape"],{paddingEm:.25},factory),[shape,label]=merged(els,checked),radius=Math.min(32,Math.min(shape.width,shape.height)*.25);
 const inset=(shape.width-label.width)/2;assert.ok(inset>=6+radius*(1-Math.SQRT1_2)+shape.strokeWidth/2-1e-6);
 const malformed=pair("Keep unchanged","rectangle",{box:{roundness:{type:3,value:"not numeric"}}});
 assert.deepEqual(p(malformed).result.reasons,{unsupportedGeometry:1});
});

test("twelve 12px corner-aligned lines are not fitted through a 32px rounded curve, with sharp and safely aligned controls",()=>{
 const source=Array(12).fill("MATH NUCLEI BOUNDARY TEST").join("\n");
 const box={x:0,y:0,width:265,height:267,strokeWidth:3,roughness:0,strokeStyle:"solid",roundness:{type:3}};
 const label={x:5,y:5,width:183,height:180,fontFamily:2,fontSize:12,originalText:source,text:source,lineHeight:1.25};
 // These conservative simulated canvas ink bounds establish the known dangerous
 // top and bottom corners. The live component check uses the real font/renderer.
 const measured=el=>{
  const m=widthFor(el.fontSize);
  m.baseline=()=>11;
  m.ink=line=>({left:0,right:m(line),width:m(line),ascent:9,descent:2});
  return m;
 };
 for(const textAlign of ["left","right"])for(const verticalAlign of ["top","bottom"]){
  const e=pair(source,"rectangle",{box,label:{...label,textAlign,verticalAlign}}), snapshot=structuredClone(e);
  const q=plan(e,["shape"],{},measured);
  assert.equal(q.patches.size,0);assert.equal(q.result.reasons.roundedTextEdge,1);assert.deepEqual(e,snapshot);
  const sharp=pair(source,"rectangle",{box:{...box,roundness:null},label:{...label,textAlign,verticalAlign}});
  const q2=plan(sharp,["shape"],{},measured);assert.equal(q2.result.changed,1);assert.equal(q2.result.skipped,0);
 }
 for(const [textAlign,verticalAlign] of [["left","middle"],["center","top"],["center","middle"]]){
  const e=pair(source,"rectangle",{box,label:{...label,textAlign,verticalAlign}}),q=plan(e,["shape"],{},measured);
  assert.equal(q.result.changed,1, JSON.stringify(q.result));const [b,l]=merged(e,q);
  assert.equal(b.roundness,box.roundness);
  assert.equal(l.textAlign,textAlign);assert.equal(l.verticalAlign,verticalAlign);assert.equal(l.fontSize,12);assert.equal(l.originalText,source);
  const after=plan([b,l],["shape"],{},measured);assert.equal(after.patches.size,0);assert.equal(after.result.unchanged,1);
 }
 const small=pair("OK","rectangle",{box:{...box},label:{fontFamily:2,fontSize:12,lineHeight:1.25,textAlign:"left",verticalAlign:"top"}});
 assert.equal(plan(small,["shape"],{},measured).result.changed,1);
});

function fontHarness(list=pair("Unseen Cascadia","ellipse",{label:{fontFamily:3}})){
 let loaded=false,requests=[],history=[],selection={shape:true},inert=false,available=true,finish,error;
 const fonts={
  [Symbol.iterator]:function*(){yield {family:"Cascadia"};},
  check:css=>!css.includes("Cascadia")||loaded,
  load:(css,text)=>{requests.push({css,text});return new Promise((resolve,reject)=>{
   finish=()=>{loaded=true;resolve([{family:"Cascadia"}]);};error=()=>reject(Error("face request failed"));
  });}
 };
 const doc={fonts,createElement:()=>({getContext:()=>({font:"",measureText(s){return {width:widthFor(parseFloat(this.font))(s)};}})})};
 let scene=list; const state={selectedElementIds:selection,activeTool:{type:"selection"}};
 const root={ownerDocument:doc,querySelector:()=>null,closest:()=>inert?root:null};
 const api={getAppState:()=>state,getSceneElements:()=>scene,getSceneElementsIncludingDeleted:()=>scene,getFiles:()=>({}),
  addFiles(){},updateScene(d){history.push(d);if(d.elements)scene=d.elements;if(d.appState)Object.assign(state,d.appState);},onChange(){return ()=>{};}};
 return {fonts,doc,state,requests,history,setInert:v=>inert=v,setAvailable:v=>available=v,scene:()=>scene,replace:s=>{scene=s;},
  resolve:()=>finish(),reject:()=>error(),editor:RevEditorCore.adapter(api,root,()=>{},()=>available)};
}
function additional(ids,source,font,size){
 const [b,l]=pair(source,"rectangle",{label:{fontFamily:font,fontSize:size}});
 return [{...b,id:ids[0],boundElements:[{id:ids[1],type:"text"}]},{...l,id:ids[1],containerId:ids[0]}];
}
test("first Fit loads only selected registered font faces, deduplicates by family with both texts, then commits once",async()=>{
 const first=pair("Lead line résumé","ellipse",{label:{fontFamily:3,fontSize:16}});
 const second=additional(["second","secondLabel"],"東京 – second",3,28),ready=additional(["ready","readyLabel"],"Helvetica",2,20);
 const notSelected=additional(["unselected","unselectedLabel"],"never requested",3,20);
 const h=fontHarness([...first,...second,...ready,...notSelected]);h.state.selectedElementIds={shape:true,secondLabel:true,ready:true};
 const pending=h.editor.command({type:"fitText"});
 assert.ok(pending instanceof Promise);
 assert.equal(h.history.length,0);
 await Promise.resolve();assert.equal(h.requests.length,1);
 assert.match(h.requests[0].css,/Cascadia/);
 assert.deepEqual(h.requests[0].text.split("\n"),["Lead line résumé","東京 – second"]);
 h.resolve();const result=await pending;
 assert.equal(result.changed,3);assert.equal(result.skipped,0);assert.equal(h.history.length,1);
 assert.equal(h.history[0].captureUpdate,"IMMEDIATELY");
 assert.equal(h.scene()[1].originalText,"Lead line résumé");
 assert.equal(h.scene()[3].originalText,"東京 – second");
 assert.equal(h.scene()[5].fontFamily,2);
 assert.equal(h.scene()[7],notSelected[1]);
 const secondFit=h.editor.command({type:"fitText"});
 assert.equal(secondFit.unchanged,3);assert.equal(h.requests.length,1);
 assert.equal(h.history.length,1);
});
test("unregistered fonts are not loaded and a failed face doesn't block ready labels",async()=>{
 const [b,l]=pair("Missing configured font","ellipse",{label:{fontFamily:7}});
 const h=fontHarness([b,l]);const result=h.editor.command({type:"fitText"});
 assert.deepEqual(result.reasons,{fontUnavailable:1});
 assert.equal(h.requests.length,0);assert.equal(h.history.length,0);
 const first=pair("Font network failure","ellipse",{label:{fontFamily:3}}),second=additional(["works","textOK"],"Helvetica",2,20);
 const k=fontHarness([...first,...second]);k.state.selectedElementIds={shape:true,works:true};
 const pending=k.editor.command({type:"fitText"});
 await Promise.resolve();assert.equal(k.requests.length,1);k.reject();
 const got=await pending;
 assert.deepEqual(got,{changed:1,unchanged:0,skipped:1,reasons:{fontLoading:1}});
 assert.equal(k.history.length,1);assert.equal(k.scene()[0],first[0]);assert.equal(k.scene()[1],first[1]);
});
test("browser font wait has a deadline, starts no retry, and late fonts can be used only by another intentional Fit",async()=>{
 const h=fontHarness();
 const measured=makeMeasurer(h.doc),label=h.scene()[1];
 assert.throws(()=>measured(label,label.originalText),/fontLoading/);
 await measured.waitForFonts(18);
 assert.equal(h.requests.length,1);
 assert.ok(!h.fonts.check("18px Cascadia"));
 assert.equal(measured.waitForFonts(18),null);
 h.resolve();await Promise.resolve();
 assert.ok(measured(label,label.originalText)("M")>0);
 assert.deepEqual(h.history,[]);
});
test("in-flight font waits abort safely on changed text/revision, selection, edit mode, lock, or pane/workspace lifecycle",async()=>{
 for(const [reason,advance] of [
  ["same ID, different source board",h=>h.replace(structuredClone(h.scene()))],
  ["in-place edit",h=>{h.scene()[1].version++;h.scene()[1].width+=4;}],
  ["in-place source without geometry",h=>{h.scene()[1].originalText="Different then while waiting";}],
  ["selection",h=>{h.state.selectedElementIds={};}],
  ["editor drag",h=>{h.state.draggingElement=h.scene()[0];}],
  ["board opening lock",h=>h.setInert(true)],
  ["cross-pane lock message",h=>h.editor.command({type:"cancelFit"})],
  ["read-only",h=>{h.state.viewModeEnabled=true;}],
  ["unmounted pane or shared page",h=>h.setAvailable(false)]
 ]){
  const h=fontHarness(),pending=h.editor.command({type:"fitText"});
  await Promise.resolve();assert.equal(h.requests.length,1,reason);
  advance(h);const board=h.scene();h.resolve();
  await assert.rejects(pending,/canceled|read-only/,reason);
  assert.equal(h.history.length,0,reason);assert.equal(h.scene(),board,reason);
 }
});

test("live fit corrects native height changes in the same input turn, keeps the edit center and yields the normal final fit",()=>{
  const doc={createElement:()=>({getContext:()=>({measureText:s=>({width:widthFor(20)(s)})})})};
  let els=pair("Start","rectangle",{box:{x:216.5,y:211.5,width:67,height:36},label:{text:"Start",width:51,height:25}});
  const ui={selectedElementIds:{shape:true},editingTextElement:els[1],activeTool:{type:"selection"}};
  const writes=[],watch={},callbacks={};
  const root={ownerDocument:doc,querySelector:()=>null,closest:()=>null,addEventListener(k,fn){watch[k]=fn;},removeEventListener(k){delete watch[k];}};
  const api={getAppState:()=>ui,getSceneElements:()=>els,getFiles:()=>({}),addFiles(){},
    onChange(){return ()=>{};},onStateChange(k,fn){callbacks[k]=fn;return ()=>{};},
    updateScene(d){writes.push(d);if(d.elements)els=d.elements;}};
  const ed=RevEditorCore.adapter(api,root,()=>{});ed.command({type:"typingFitPrefs",enabled:true,settings:{paddingEm:1,maxWidthEm:10}});
  const original=structuredClone(els),origin=center(els[0]),area={value:"Start",matches:q=>q==="textarea.excalidraw-wysiwyg"};
  const ev=(v={})=>({isTrusted:true,target:area,...v});
  watch.focusin(ev());watch.beforeinput(ev());
  // Simulate the pinned editor's synchronous increase at its old width before
  // the real submit. The old live-fit re-centered around the increased height.
  function native(text,height){
    area.value=text;els[0]={...els[0],height};
    els[1]={...els[1],originalText:text,text};ui.editingTextElement=els[1];
  }
  for(const [text,h] of [["This text wraps at a narrow width.",236],["New\nSecond line\nThird",184],["Smaller",47]]){
    native(text,h);const n=writes.length;watch.input(ev());
    assert.ok(writes.length>n,"no wait for the next frame");
    assert.deepEqual(center(els[0]),origin);assert.equal(els[1].originalText,text);
    // Native autogrow/autoshrink now agrees with this live box.
    assert.equal(els[0].height,Math.ceil(els[1].height)+10);
  }
  native("Start",70);watch.input(ev());assert.deepEqual([els[0].x,els[0].y,els[0].width,els[0].height],
    ["x","y","width","height"].map(k=>original[0][k]));
  native("Unfinished",95);watch.input(ev());const n=writes.length;
  native("入力",els[0].height);watch.input(ev({isComposing:true}));assert.equal(writes.length,n);
  watch.compositionend(ev());assert.deepEqual(center(els[0]),origin);assert.equal(els[1].originalText,"入力");
  native("",170);watch.input(ev());
  assert.deepEqual([els[0].x,els[0].y,els[0].width,els[0].height],["x","y","width","height"].map(k=>original[0][k]));
  native("Final\nline",200);watch.input(ev());
  ui.editingTextElement=null;callbacks.editingTextElement(null);
  assert.deepEqual(center(els[0]),origin);assert.equal(els[1].originalText,"Final\nline");
  assert.ok(els[0].height>=els[1].height+40);
  assert.equal(ed.command({type:"fitText",ids:["shape"],settings:{paddingEm:1,maxWidthEm:10}}).changed,0);
  assert.ok(writes.every(v=>v.captureUpdate==="EVENTUALLY"&&!v.appState));ed.close();
});

test("a live-fit session cannot snap back a shape moved elsewhere, or escape a locked wire, even with the same text ID",()=>{
  const es=pair("A long label"),start={...es[0],expected:{...es[0]},pinCenter:true,preview:true};
  for(const mod of [{x:180},{width:300},{angle:.4},{type:"ellipse"}]){
    const changed=[{...es[0],...mod},es[1]];
    const z=plan(changed,["shape"],{},metrics,{},null,start);assert.equal(z.patches.size,0);assert.equal(z.result.reasons.editAnchorChanged,1);
  }
  const wire=plain("wire","arrow",{points:[[0,0],[200,0]],startBinding:{elementId:"shape"},locked:true});
  const locked=[{...es[0],boundElements:[...es[0].boundElements,{id:"wire",type:"arrow"}]},es[1],wire];
  assert.equal(plan(locked,["shape"],{},metrics,{},null,start).patches.size,0);
});

test("live fit indexes only the active neighborhood on big boards, rejecting hidden, locked and malformed relationships like full fit",()=>{
  const link=plain("wire","arrow",{x:320,y:150,width:140,height:0,points:[[0,0],[140,0]],startBinding:{elementId:"shape",gap:1},endBinding:null,elbowed:false});
  for(const kind of ["clean","orphan-wire","extra-label","caption","locked-frame","deleted-frame"]){
    const data=pair("Start"),[b,l]=data;data.push(link,...Array.from({length:2000},(_,i)=>plain("idle-"+i,"rectangle")));
    if(kind!=="orphan-wire")b.boundElements.push({id:"wire",type:"arrow"});
    if(kind==="caption"||kind==="extra-label")data.push(plain("other","text",{containerId:kind==="caption"?"wire":"shape"}));
    if(kind.endsWith("frame")){
      b.frameId="inner";data.push(plain("inner","frame",{frameId:"outer"}),plain("outer","frame",{locked:kind==="locked-frame",isDeleted:kind==="deleted-frame"}));
    }
    const small=globalThis.RevEditorFit.typingScene(data,b,l,new Map(data.map(e=>[e.id,e])));
    assert.ok(small.length<7);const full=plan(data,["shape"],{},metrics),narrow=plan(small,["shape"],{},metrics);
    assert.deepEqual(narrow.result,full.result);assert.deepEqual([...narrow.patches],[...full.patches]);
  }
});
