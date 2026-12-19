"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../extension/editor-paper.js");
const UI = require("../extension/paper-settings.js");

test("legacy profiles are blank; bounded profile values are the only renderer input",()=>{
  for (const v of [undefined,null,5,"dots",[],{mode:"constructor",ink:"var(--url)",strength:1e10,spacing:"20"}])
    assert.deepEqual(P.normalize(v),P.defaults);
  for (const value of ["red","#fff","rgb(1,2,3)","#ff112233",12,"#fff;{}","#123456 "]) assert.equal(P.hex(value),false);
  const input={mode:"dots",ink:"#FaAa12",strength:150,spacing:28,scene:"secret",url:"ignored"};
  assert.deepEqual(P.normalize(input),{mode:"dots",ink:"#faaa12",strength:150,spacing:28});
  assert.equal(input.ink,"#FaAa12");
  assert.deepEqual(P.normalize({mode:"graph",spacing:16,strength:65}),{mode:"graph",spacing:16,strength:65,ink:null});
});

test("zoom doubles detail without slipping world coordinates, even after very large negative pans",()=>{
  for(const dpr of [.5,1,1.25,1.5,2,3,4]) for (const size of [16,20,28])
    for(const z of [.1,.125,.22,.5,.999,1,1.2,1.49,2,7.5,15,30]) {
      const x=-1835254.348, y=130002.19;
      const g=P.geometry(z,x,y,dpr,size), next=P.geometry(z*2,x,y,dpr,size);
      assert.ok(g.unit >= size*dpr/2-1e-8 && g.unit < size*dpr);
      assert.ok(Math.abs(next.unit-g.unit)<1e-8);
      assert.ok(Math.abs(g.unit/(z*dpr)-2*next.unit/(z*2*dpr))<1e-8);
      assert.ok(g.ox>=0 && g.ox<g.period && g.oy>=0 && g.oy<g.period);
      for(const [scroll,offset] of [[x,g.ox],[y,g.oy]]) {
        const cycles=(Math.round(scroll*z*dpr)-offset)/g.period;
        assert.ok(Math.abs(cycles-Math.round(cycles))<1e-7);
      }
    }
  for (const z of [0,-1,Infinity,NaN,"1",1e10]) assert.equal(P.geometry(z,0,0,1,20),null);
  for (const v of [NaN,Infinity,undefined]) assert.equal(P.geometry(1,v,0,1,20),null);
  assert.equal(P.geometry(1,0,0,9999,20),null);
  assert.equal(P.geometry(1,0,0,1,0),null);
});

test("LOD changes only the new marks; intensities and radii are continuous at octave boundaries",()=>{
  for (const units of [[.07,.11,.19],[.36,.45,.6],[1,1.1,1.3]]) {
    const old=P.levels(1,...units), next=P.levels(0,...units);
    assert.equal(next[0],0);
    for (let x=-16;x<16;x++) for(let y=-16;y<16;y++)
      assert.ok(Math.abs(old[P.grade(x|y)] - next[P.grade(2*x|2*y)]) < 1e-12);
  }
  assert.deepEqual(Array.from({length:8},(_,i)=>P.grade(i)),[3,0,1,0,2,0,1,0]);
  for (const n of [.25,.5,1,2,8,16]) {
    assert.ok(P.geometry(n-1e-8,0,0,1,20).fade>.999999);
    assert.equal(P.geometry(n,0,0,1,20).fade,0);
  }
});

test("automatic and matching custom ink stay legible on the actual painted light or dark background",()=>{
  for(const v of [0,1,25,70,125,127,128,177,230,255]) {
    const background="#"+v.toString(16).padStart(2,"0").repeat(3);
    for(const ink of [null,"#ffffff","#000000",background,"#aa22ef"]) {
      const color=P.inkColor(ink,background,v>127);
      const [r,g,b]=color.match(/\d+/g).map(Number);
      assert.ok([r,g,b].every(x=>x>=0&&x<=255));
      assert.ok(Math.abs(.2126*r+.7152*g+.0722*b-v)>=99.4,[background,ink,color]);
    }
  }
  assert.equal(P.inkColor(null,null,true),P.inkColor(null,"#141414",false));
  assert.equal(P.inkColor(null,"rgba(0, 0, 0, 0)",false),P.inkColor(null,"#ffffff",false));
});

function fixture() {
  let tileCount=0;
  const ops=[],updates=[],frames=new Map(),timers=new Map();
  let id=0,enabled=true,shapeChanged=false;
  const win={
    requestAnimationFrame(f){frames.set(++id,f);return id;},
    cancelAnimationFrame(i){frames.delete(i);},
    setTimeout(f){timers.set(++id,f);return id;},
    clearTimeout(i){timers.delete(i);},
    Path2D:class{constructor(){this.rects=[];}rect(...args){this.rects.push(args);}},
    OffscreenCanvas:class{constructor(){tileCount++;}getContext(){return {beginPath(){},arc(){},fill(){}};}},
  };
  class Context {
    constructor(canvas) {
      this.canvas=canvas;
      this.t={a:1,b:0,c:0,d:1,e:0,f:0};
      this.fillStyle="#ffffff";
      this.globalAlpha=1;
      this.globalCompositeOperation="source-over";
    }
    setTransform(a,b,c,d,e,f){this.t={a,b,c,d,e,f};}
    resetTransform(){this.t={a:1,b:0,c:0,d:1,e:0,f:0};}
    getTransform(){return this.t;}
    save(){this.saved=[this.t,this.fillStyle,this.globalAlpha];}
    restore(){[this.t,this.fillStyle,this.globalAlpha]=this.saved;}
    clearRect(){ops.push("native-clear");}
    fillRect(){ops.push(typeof this.fillStyle==="string"?"native-fill":"dots");}
    fill(path){ops.push(["graph",path.rects.length]);}
    createPattern(){return {setTransform(t){ops.push(["matrix",t]);}};}
  }
  function surface(){
    const canvas={width:800,height:600,isConnected:true};
    const ctx=new Context(canvas);
    canvas.getContext=()=>ctx;
    return canvas;
  }
  let canvas=surface();
  const state={viewBackgroundColor:"#ffffff",scrollX:5,scrollY:-40,zoom:{value:1,meta:5}};
  const root={ownerDocument:{defaultView:win},isConnected:true,contains:c=>c===canvas,querySelectorAll:s=>{
    assert.match(s,/canvas\.excalidraw__canvas\.static$/);return [canvas];
  }};
  function paint() {
    const ctx=canvas.getContext("2d");
    ctx.setTransform(1,0,0,1,0,0);
    ctx.t.a=ctx.t.d=2;
    if(state.viewBackgroundColor!=="#ffffff")ctx.clearRect(0,0,400,300);
    if(state.viewBackgroundColor!=="transparent")ctx.fillRect(0,0,shapeChanged?200:400,300);
  }
  const api={getAppState:()=>state,updateScene(change){updates.push(change);paint();}};
  const controller=P.create(api,root,()=>enabled);
  return {ops,updates,controller,paint,state,root,Context,frames,timers,get canvas(){return canvas;},get ctx(){return canvas?.getContext("2d");},
    api,get tiles(){return tileCount;},disable(){enabled=false;},unsupported(){shapeChanged=true;},
    remount(){canvas.isConnected=false;canvas=surface();},
    frame(){for(const [k,cb] of [...frames]){frames.delete(k);cb();}}};
}

test("only the recognized static backdrop is painted, never subsequent fills, wrong transforms, or other contexts",()=>{
  const f=fixture(), ctx=f.ctx, c=f.controller, other=new f.Context({});
  const original=ctx.fillRect;
  assert.equal(c.configure({mode:"blank"}),true);
  assert.equal(f.updates.length,0);
  assert.equal(c.configure({mode:"graph"}),true);
  assert.notEqual(ctx.fillRect,original);
  assert.equal(other.fillRect,original);
  assert.equal(f.Context.prototype.fillRect,original);
  assert.deepEqual(f.updates,[{appState:{zoom:{value:1,meta:5}},captureUpdate:"NEVER"}]);
  assert.notEqual(f.updates[0].appState.zoom,f.state.zoom);
  assert.equal(f.ops[0],"native-fill");
  assert.equal(f.ops.filter(x=>x[0]==="graph").length,3);
  assert.ok(f.ops.filter(x=>x[0]==="graph").reduce((n,x)=>n+x[1],0)<60);
  assert.equal(ctx.t.a,2);
  assert.equal(ctx.globalAlpha,1);
  assert.equal(ctx.fillStyle,"#ffffff");
  f.ops.length=0;
  ctx.fillRect(0,0,400,300);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.t.e=1;
  ctx.fillRect(0,0,800,600);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillRect(0,0,800,599);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(3,0,800,600);
  ctx.fillRect(0,0,800,600);
  assert.deepEqual(f.ops,["native-fill","native-fill","native-fill","native-clear","native-fill"]);
  c.configure({mode:"graph"});
  assert.equal(f.updates.length,1,"unchanged paper is free");
  c.configure(P.defaults);
  assert.equal(ctx.fillRect,original);
  for(const method of ["fillRect","clearRect","setTransform"]) assert.equal(Object.hasOwn(ctx,method),false);
  assert.equal(f.updates.length,2);
  assert.equal(f.ops.at(-1),"native-fill");
  c.close();
  assert.equal(f.updates.length,2);
});

test("dots reuse the tile across pans, follow camera change, defer to snap grid and handle transparent backgrounds",()=>{
  const f=fixture();
  assert.equal(f.controller.configure({mode:"dots"}),true);
  const m=f.ops.find(x=>x[0]==="matrix")[1];
  f.state.scrollX+=30;
  f.paint();
  assert.equal(f.tiles,1);
  assert.notDeepEqual(f.ops.filter(x=>x[0]==="matrix").at(-1)[1],m);
  f.state.zoom.value=1.32;
  f.paint();
  assert.equal(f.tiles,2);
  assert.equal(f.updates.length,1);
  f.ops.length=0;
  f.state.gridModeEnabled=true;
  f.paint();
  assert.deepEqual(f.ops,["native-fill"]);
  f.state.gridModeEnabled=false;
  for(const bg of ["transparent","#abcdef80"]){
    f.state.viewBackgroundColor=bg;
    f.ops.length=0;
    f.paint();
    assert.equal(f.ops[0],"native-clear");
    assert.deepEqual(f.ops.filter(x=>x==="dots"),["dots"]);
  }
  f.ops.length=0;
  f.disable();
  f.paint();
  assert.deepEqual(f.ops,["native-clear","native-fill"]);
  f.controller.close();
  assert.equal(f.updates.length,1,"no update on protected navigation");
  assert.equal(Object.hasOwn(f.ctx,"fillRect"),false);
});

test("replacing the static canvas unhooks the old instance; host replacements survive teardown",()=>{
  const f=fixture();
  const old=f.ctx;
  f.controller.configure({mode:"graph"});
  f.remount();
  old.canvas.isConnected=true; // moved to a different editor in the same document
  f.ops.length=0;
  old.setTransform(1,0,0,1,0,0);
  old.fillRect(0,0,800,600);
  assert.deepEqual(f.ops,["native-fill"]);
  f.controller.checkMount();
  f.controller.checkMount();
  assert.equal(f.frames.size,1);
  f.frame();
  assert.equal(Object.hasOwn(old,"fillRect"),false);
  assert.equal(Object.hasOwn(f.ctx,"fillRect"),true);
  const host=()=>{};
  f.ctx.fillRect=host;
  f.controller.close();
  assert.equal(f.ctx.fillRect,host);
  assert.equal(Object.hasOwn(f.ctx,"clearRect"),false);
  assert.equal(f.frames.size,0);
  assert.equal(f.timers.size,0);
});

test("unknown, occupied and non-extensible rendering paths fail closed",async()=>{
  for(const lock of [ctx=>Object.preventExtensions(ctx),ctx=>{ctx.fillRect=ctx.fillRect;}]){
    const f=fixture();lock(f.ctx);
    assert.equal(f.controller.configure({mode:"graph"}),false);
    assert.equal(f.updates.length,0);
    assert.equal(Object.hasOwn(f.ctx,"setTransform"),false);
  }
  const ambiguous=fixture();
  ambiguous.root.querySelectorAll=()=>[ambiguous.canvas,{}];
  assert.equal(ambiguous.controller.configure({mode:"graph"}),false);
  assert.equal(Object.hasOwn(ambiguous.ctx,"fillRect"),false);
  const f=fixture();
  f.unsupported();
  const proof=f.controller.configure({mode:"dots"});
  assert.equal(f.controller.configure({mode:"dots"}),proof,"duplicate request must not preempt the renderer check");
  for(let i=0;i<10;i++)f.frame();
  assert.equal(await proof,false);
  assert.equal(f.frames.size,0);
  assert.equal(f.timers.size,0);
  assert.equal(Object.hasOwn(f.ctx,"fillRect"),false);
  assert.deepEqual(f.ops,["native-fill"]);
});

test("unavailable repaint APIs cannot leave a dangling hook; pending probes cancel on disable",async()=>{
  const unsupported=fixture();
  unsupported.api.updateScene=()=>{throw Error("host disposed");};
  assert.equal(unsupported.controller.configure({mode:"graph"}),false);
  assert.equal(Object.hasOwn(unsupported.ctx,"fillRect"),false);
  const late=fixture();
  late.unsupported();
  const pending=late.controller.configure({mode:"dots"});
  late.controller.configure(P.defaults);
  await pending;
  assert.equal(late.frames.size,0);
  assert.equal(late.timers.size,0);
  assert.equal(Object.hasOwn(late.ctx,"fillRect"),false);
  const disposed=fixture();
  disposed.unsupported();
  const pendingFrame=disposed.controller.configure({mode:"graph"});
  disposed.api.getAppState=()=>{throw Error("host disposed between paints");};
  for(let i=0;i<8;i++)disposed.frame();
  assert.equal(await pendingFrame,false);
  assert.equal(Object.hasOwn(disposed.ctx,"fillRect"),false);
  const grid=fixture();
  grid.state.gridModeEnabled=true;
  assert.equal(grid.controller.configure({mode:"dots"}),true);
  assert.equal(grid.updates.length,0,"do not refresh a view when only native snapping is visible");
  grid.state.gridModeEnabled=false;
  grid.paint();
  assert.equal(grid.ops.at(-1),"dots");
});

test("storage observes only paper, ignores stale reads, serializes patches and leaves failed settings uncommitted",async()=>{
  let resolve,changed,removed;
  const writes=[],seen=[];
  const storage={
    local:{
      get:key=>{assert.equal(key,UI.key);return new Promise(ok=>resolve=ok);},
      set:async record=>{writes.push(record); if(record[UI.key].strength===150)throw Error("full");},
    },
    onChanged:{addListener:fn=>changed=fn,removeListener:fn=>removed=fn},
  };
  const profile=UI.observe(storage,value=>seen.push(value));
  await Promise.resolve();
  changed({[UI.key]:{newValue:{mode:"dots",spacing:16}}},"local");
  changed({[UI.key]:{newValue:{mode:"graph"}}},"sync");
  changed({other:{newValue:{mode:"graph"}}},"local");
  resolve({[UI.key]:{mode:"blank"}});
  await profile.ready;
  assert.equal(profile.get().mode,"dots");
  assert.equal(seen.length,1);
  await Promise.all([profile.set({mode:"graph"}),profile.set({ink:"#ABCDEF"}),profile.set({spacing:28})]);
  assert.deepEqual(profile.get(),{mode:"graph",ink:"#abcdef",strength:100,spacing:28});
  assert.ok(writes.every(w=>Object.keys(w).length===1&&w[UI.key]));
  await assert.rejects(profile.set({strength:150}),/full/);
  assert.equal(profile.get().strength,100);
  changed({[UI.key]:{}},"local");
  assert.deepEqual(profile.get(),P.defaults);
  profile.close();
  assert.equal(removed,changed);
  changed({[UI.key]:{newValue:{mode:"dots"}}},"local");
  assert.deepEqual(profile.get(),P.defaults);
});

test("an edit made before initialization preserves the previous profile's unedited paper fields",async()=>{
  let resolve;
  const writes=[];
  const storage={local:{get:()=>new Promise(ok=>resolve=ok),set:async row=>writes.push(row)}};
  const profile=UI.observe(storage,()=>{});
  const ready=profile.set({mode:"dots"});
  await Promise.resolve();
  resolve({[UI.key]:{mode:"graph",ink:"#a21c22",spacing:28,strength:65}});
  await ready;
  assert.deepEqual(writes,[{[UI.key]:{mode:"dots",ink:"#a21c22",spacing:28,strength:65}}]);
  profile.close();
});

test("each open editor receives one bounded update, not a standing listener in the split frame",async()=>{
  let listener,removed;
  const storage={local:{get:async()=>({})},
    onChanged:{addListener:fn=>listener=fn,removeListener:fn=>removed=fn}};
  const calls=[],pending=[];
  const send=(id,value)=>{
    calls.push([id,value]);
    return new Promise(resolve=>pending.push(resolve));
  };
  const paper=UI.connect(storage,{querySelector:()=>null},()=>["primary","secondary"],send);
  await paper.apply("primary");
  assert.equal(calls.length,0,"a default blank profile needs no renderer command");
  const changed=next=>listener({[UI.key]:{newValue:next}},"local");
  changed({mode:"dots",ink:"#cb2244",path:"not sent"});
  changed({mode:"dots",ink:"#cb2244"});
  assert.deepEqual(calls,["primary","secondary"].map(id=>[id,{...P.defaults,mode:"dots",ink:"#cb2244"}]));
  changed({mode:"blank"});
  assert.deepEqual(calls.slice(2),["primary","secondary"].map(id=>[id,P.defaults]));
  for(const done of pending.slice(2))done(true);
  for(const late of pending.slice(0,2))late(false);
  await Promise.resolve();
  await Promise.resolve();
  const idle=paper.apply("secondary");
  assert.equal(calls.length,4,"a late response cannot reactivate an already disabled adapter");
  await idle;
  paper.close();
  assert.equal(removed,listener);
  changed({mode:"graph"});
  assert.equal(calls.length,4);
});

test("new assets are packaged only in the intended worlds and do not broaden access",()=>{
  const ext=path.join(__dirname,"../extension");
  const manifest=JSON.parse(fs.readFileSync(path.join(ext,"manifest.json"),"utf8"));
  const main=manifest.content_scripts.find(c=>c.world==="MAIN").js;
  const isolated=manifest.content_scripts.find(c=>c.js.includes("app.js")).js;
  assert.ok(main.indexOf("editor-paper.js")>=0 && main.indexOf("editor-paper.js")<main.indexOf("editor-core.js"));
  assert.ok(!main.includes("paper-settings.js"));
  assert.ok(isolated.indexOf("editor-paper.js")>=0 && isolated.indexOf("editor-paper.js")<isolated.indexOf("paper-settings.js"));
  assert.ok(isolated.indexOf("paper-settings.js")<isolated.indexOf("app.js"));
  assert.ok(!JSON.stringify(manifest.web_accessible_resources).includes("paper"));
  const pane=fs.readFileSync(path.join(ext,"editor-pane.html"),"utf8");
  assert.equal(pane.match(/src="editor-paper.js"/g).length,1);
  assert.ok(pane.indexOf("editor-paper.js")<pane.indexOf("editor-core.js"));
  assert.ok(!pane.includes("paper-settings.js"));
  assert.ok(!/chrome\.storage|\.prototype\.|postMessage\(|fetch\(|getImageData\(/.test(fs.readFileSync(path.join(ext,"editor-paper.js"),"utf8")));
});

test("an explicit display color can paint blank paper without changing drawing contents, file color, grid or history",()=>{
  const f=fixture(),before=structuredClone(f.state),native=f.ctx.fillRect;
  assert.deepEqual(P.normalize({...P.defaults,backdrop:"#FdEaC0"}),{...P.defaults,backdrop:"#fdeac0"});
  assert.deepEqual(P.normalize({...P.defaults,backdrop:"url(secret)"}),P.defaults);
  assert.equal(f.controller.configure({...P.defaults,backdrop:"#fdeac0"}),true);
  assert.deepEqual(f.state,before);assert.equal(f.ctx.fillStyle,"#ffffff");
  assert.deepEqual(f.ops,["native-fill","native-fill"],"only the background was painted a second time");
  assert.deepEqual(f.updates,[{appState:{zoom:{value:1,meta:5}},captureUpdate:"NEVER"}]);
  f.ctx.fillRect(0,0,40,30);assert.equal(f.ops.length,3,"a later native element fill was not repainted");
  f.ops.length=0;f.state.gridModeEnabled=true;f.paint();assert.deepEqual(f.ops,["native-fill"]);
  f.controller.configure(P.defaults);assert.equal(f.ctx.fillRect,native);
});
