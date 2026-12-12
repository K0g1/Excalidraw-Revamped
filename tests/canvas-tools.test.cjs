/* Synthetic geometry only. The browser track covers actual native text, ink,
 * keyboard dispatch, clipboard paste, selection, load and history. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const tools=require("../extension/editor-connections.js");
const org=require("../extension/editor-organize.js");
require("../extension/editor-core.js");
globalThis.RevFitMetrics={
  wrap(e,w){
    const chunks=e.originalText.match(new RegExp('.{1,'+Math.floor(w/9)+'}','gu'));
    return {text:chunks.join("\n"),width:Math.max(...chunks.map(x=>x.length*9)),height:chunks.length*e.fontSize*e.lineHeight};
  },
  canonicalRoute:()=>({}),
  ink:e=>[{type:"path",width:e.strokeWidth,ops:e.points.map((data,i)=>({op:i?"lineTo":"move",data}))}],
};
const view={width:1150,height:640,scrollX:-15,scrollY:22,zoom:1};
const box=(id,x=0,y=0,width=100,height=60)=>({id,type:"rectangle",x,y,width,height,angle:0,
  version:1,versionNonce:12,strokeWidth:1,roughness:0,groupIds:[],boundElements:[]});
const paste=(text,scene=[],ids=[],attach=false)=>tools.toolPlan(scene,ids,"pasteOutline",{},{text,attach},view,()=>{});
const split=(scene,text="Check",ids=["before"],locks={})=>tools.toolPlan(scene,ids,"insertStep",locks,{text},view,()=>{});
function pair(gap=300,vertical=false){
  const a=box("a"),b=box("b",vertical?0:100+gap,vertical?60+gap:0);
  const edge={...box("before",vertical?50:104,vertical?64:30,vertical?0:gap-8,vertical?gap-8:0),
    type:"arrow",strokeColor:"#4a00cd",strokeWidth:3,strokeStyle:"dashed",opacity:85,roughness:2,roundness:{type:2},
    points:[[0,0],vertical?[0,gap-8]:[gap-8,0]],startArrowhead:null,endArrowhead:"triangle",
    startBinding:{mode:"orbit",elementId:"a",fixedPoint:vertical?[.5,1]:[1,.5],gap:4,focus:0},
    endBinding:{mode:"orbit",elementId:"b",fixedPoint:vertical?[.5,0]:[0,.5],gap:4,focus:0},
    customData:{foreign:{v:42}},link:"https://example.invalid/",upstreamTag:"old"};
  for(const e of [a,b])e.boundElements.push({id:edge.id,type:"arrow",extra:true});
  return [a,b,edge];
}
function checkReciprocal(elements){
  const by=new Map(elements.map(e=>[e.id,e]));
  assert.equal(by.size,elements.length);
  for(const e of elements){
    const ids=e.type==="arrow"?[e.startBinding.elementId,e.endBinding.elementId]:e.type==="text"?[e.containerId]:[];
    for(const id of ids)assert.equal(by.get(id).boundElements.filter(x=>x.id===e.id&&x.type===e.type).length,1);
    for(const ref of e.boundElements||[]){
      const linked=by.get(ref.id);
      assert.ok(linked);assert.ok([linked.containerId,linked.startBinding?.elementId,linked.endBinding?.elementId].includes(e.id));
    }
  }
}
test("outline grammar preserves order, common margins, Plain Unicode, literal markup and duplicate labels",()=>{
  const got=tools.outline("\ufeff  • 主題 \r\n    1. first\r      ◦ Detail\n\n    - second\n  2)  2 + 2\u2028    * first\n    + <b>literal</b>");
  assert.deepEqual(got.map(r=>[r.text,r.depth,r.parent]),[["主題",0,null],["first",1,0],["Detail",2,1],
    ["second",1,0],["2 + 2",0,null],["first",1,4],["<b>literal</b>",1,4]]);
  assert.deepEqual(tools.outline("A\n\tB\n\t\tC\nD").map(e=>e.parent),[null,0,1,null]);
  assert.equal(tools.outline("-3°C\nA.B\n1.2%")[0].text,"-3°C");
});
test("invalid, empty, excessive and ambiguously indented input fails before any writes",async()=>{
  for(const value of [null,{},123,""," \n\t ","-","1. ","• \u200b","\ud800","A\0B","A\u202eB",
     "    A\n  B","A\n  B\n C","A\n  B\n      C","A\n\t\tB","A\n\tB\n  C","A\n \tB",
     "A\n\u00a0B","x".repeat(257),"a\n".repeat(121)," ".repeat(12000)+"A",
     Array.from({length:13},(_,i)=>" ".repeat(i)+"x").join("\n")])assert.throws(()=>tools.outline(value));
  for(const t of ["","\tA","A\nB","x".repeat(121),"\u200b"])await assert.rejects(split(pair(),t));
});
test("a forest makes only real native relationships, fits long lines and stays clear of existing items",async()=>{
  const art={...box("drawing",0,0,1200,1000),locked:true},snapshot=structuredClone(art);
  const plan=await paste("Root\n  Leaf\n    Child\n  Leaf\nRoot\n  "+"w".repeat(240),[art]);
  assert.equal(plan.boxes.length,6);assert.equal(plan.arrows.length,4);assert.equal(plan.patches.size,0);
  checkReciprocal(plan.append);assert.deepEqual(art,snapshot);assert.ok(plan.boxes.every(b=>b.x>1200));
  for(const a of plan.boxes)for(const b of plan.boxes)if(a!==b)
    assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
  assert.equal(plan.append.filter(e=>e.type==="text"&&e.originalText==="Leaf").length,2);
  assert.ok(plan.append.some(e=>e.text?.includes("\n")&&e.originalText==="w".repeat(240)));
  assert.ok(plan.arrows.every(org.isManagedRoute));
  const max=await paste(Array.from({length:120},(_,i)=>(i?"  ":"")+i).join("\n"));
  assert.equal(max.append.length,359);checkReciprocal(max.append);
});
test("attach all roots to the selected heading or its label, try both sides and never force locked content",async()=>{
  const a=box("heading"),l={...box("name",12,8,75,36),type:"text",containerId:a.id};
  a.boundElements.push({type:"text",id:l.id});
  const art=box("right",150,-100,200,450),scene=[a,l,art],before=structuredClone(scene);
  for(const ids of [["heading"],["name"],["name","heading"]]){
    const plan=await paste("A\n  B\nC",scene,ids,true);
    assert.ok(plan.boxes.every(e=>e.x+e.width<0));assert.deepEqual(scene,before);
    assert.equal(plan.arrows.filter(e=>e.startBinding.elementId===a.id).length,2);
    checkReciprocal([{...a,...plan.patches.get(a.id)},l,...plan.append]);
  }
  await assert.rejects(paste("X",[...scene,box("left",-250,-50,200,200)],["heading"],true),/space/);
  await assert.rejects(paste("X",[{...a,locked:true}],["heading"],true),/unlocked/);
  assert.equal((await paste("X",scene,["heading"],false)).patches.size,0);
});
test("insert preserves direction, outer ports, native style, links and foreign data exactly once",async()=>{
  for(const reversed of [false,true])for(const vertical of [false,true]){
    const scene=pair(330,vertical),[a,b,edge]=scene;
    if(reversed)[edge.startArrowhead,edge.endArrowhead]=[edge.endArrowhead,null];
    edge.endBinding.mode="inside";
    const snap=structuredClone(scene),plan=await split(scene),[first,second]=plan.arrows;
    assert.deepEqual(scene,snap);assert.equal(plan.boxes[0].id,plan.select);
    assert.equal(first.id,edge.id);assert.deepEqual(first.startBinding,edge.startBinding);
    assert.deepEqual(second.endBinding,edge.endBinding);
    assert.equal(first.endBinding.elementId,plan.select);assert.equal(second.startBinding.elementId,plan.select);
    for(const field of ["strokeColor","strokeStyle","opacity","roughness","strokeWidth","roundness","startArrowhead","endArrowhead"]){
      for(const e of plan.arrows)assert.deepEqual(e[field],edge[field]);
    }
    assert.deepEqual(first.customData.foreign,edge.customData.foreign);assert.equal(first.link,edge.link);assert.equal(first.upstreamTag,"old");
    assert.equal(second.customData.foreign,undefined);assert.equal(second.link,null);assert.equal(second.upstreamTag,undefined);
    assert.deepEqual(plan.patches.get(b.id),{boundElements:[{id:second.id,type:"arrow",extra:true}]});
    checkReciprocal([a,{...b,...plan.patches.get(b.id)},first,...plan.append]);
  }
});
test("short ordinary arrows take a clear side, including the mirror; crossings and both blocked refuse",async()=>{
  for(const vertical of [false,true]){
    const scene=pair(70,vertical),first=(await split(scene)).boxes[0];
    assert.ok(vertical?first.x<0:first.y<0);
    const art={...first,id:"firstSide",boundElements:[]};
    const next=(await split([...scene,art])).boxes[0];
    assert.ok(vertical?next.x>100:next.y>60);
    await assert.rejects(split([...scene,art,{...next,id:"secondSide",boundElements:[]}]),/clear space/);
  }
  await assert.rejects(split(pair(14)),/farther apart/);
  await assert.rejects(split([...pair(),{...box("cross",200,0,0,80),type:"arrow",points:[[0,0],[0,80]]}]),/cross/);
});
test("locked, damaged, detached, routed, labelled, framed, rotated and stale connectors all fail without mutation",async()=>{
  for(const patch of [{locked:true},{points:[[0,0],[70,1],[292,0]]},{elbowed:true},{lastCommittedPoint:[8,1]},
    {fixedSegments:[{}]},{angle:1},{groupIds:["g"]},{frameId:"f"},{opacity:0},{startArrowhead:"arrow"},
    {endArrowhead:null},{startBinding:null},{endBinding:{elementId:"missing",mode:"orbit",fixedPoint:[0,.5]}},
    {boundElements:[{type:"text",id:"label"}]},{customData:{revampedMindMapRouteV1:"r1:1234567812345678"}}]){
    const scene=pair();Object.assign(scene[2],patch);const before=structuredClone(scene);
    await assert.rejects(split(scene));assert.deepEqual(scene,before);
  }
  for(const k of ["a","b","before"])await assert.rejects(split(pair(),"Step",["before"],{[k]:true}));
  for(const f of [s=>s[0].locked=true,s=>s[1].angle=.1,s=>s[1].boundElements=[],s=>s[0].boundElements.push(s[0].boundElements[0]),
    s=>s.push({...box("caption"),type:"text",containerId:"before"}),s=>s.push({...s[0],id:"other"}),s=>s.push(s[0])]){
    const scene=pair();f(scene);await assert.rejects(split(scene));
  }
  for(const ids of [[],["missing"],["before","b"],["a"]])await assert.rejects(split(pair(),"Check",ids));
});
function transaction(scene=[],selectedElementIds={}){
  const writes=[],state={...view,selectedElementIds,lockedMultiSelections:{},zoom:{value:1}};
  const api={getAppState:()=>state,getSceneElementsIncludingDeleted:()=>scene,getSceneElements:()=>scene,getFiles:()=>({}),addFiles(){},
    updateScene(o){writes.push(o);Object.assign(state,o.appState);scene=o.elements;},onChange:()=>()=>{}};
  const ed=RevEditorCore.adapter(api,{querySelector:()=>null},()=>{});
  return {writes,state,ed,prepare:tool=>ed.command({type:"prepareCanvasTool",tool}),
    commit:async(h,text)=>ed.command({type:"applyCanvasTool",token:h.token,text})};
}
test("the adapter records one atomic write for each tool, retains input for correction and expires used tokens",async()=>{
  for(const insert of [false,true]){
    const t=insert?transaction(pair(),{before:true}):transaction(),h=t.prepare(insert?"insertStep":"pasteOutline");
    await assert.rejects(t.commit(h," "));assert.deepEqual(t.writes,[]);
    const r=await t.commit(h,insert?"Measure":"Heading\n  Check");
    assert.equal(t.writes.length,1);const w=t.writes[0];assert.equal(w.captureUpdate,"IMMEDIATELY");
    assert.deepEqual(w.appState.selectedElementIds,{[r.selected]:true});checkReciprocal(w.elements);
    await assert.rejects(t.commit(h,"Again"),/expired/);assert.equal(t.writes.length,1);
  }
});
test("guard stale plans, new selections, canceled dialogs and read-only boards, including mid-verification",async()=>{
  for(const change of [t=>t.state.viewModeEnabled=true,t=>t.state.selectedElementIds={a:true},t=>t.state.lockedMultiSelections={b:true},
    t=>t.state.editingTextElement={},t=>t.state.collaborators=new Set(["viewer"]),
    (t,h)=>t.ed.command({type:"cancelCanvasTool",token:h.token})]){
    const t=transaction(pair(),{before:true}),h=t.prepare("insertStep");change(t,h);
    await assert.rejects(t.commit(h,"Check"));assert.equal(t.writes.length,0);
  }
  const scene=pair(),t=transaction(scene,{before:true}),h=t.prepare("insertStep");
  const applying=t.commit(h,"Check");scene[0].x+=1;
  await assert.rejects(applying,/changed/);assert.deepEqual(t.writes,[]);
});
