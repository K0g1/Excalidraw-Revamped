/* Run with the packaged metrics when available. tests/acceptance/connected-images.py
 * additionally exercises actual native drawing, history and rendered assets. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const org=require("../extension/editor-organize.js");
require("../extension/editor-connections.js");
const engine=require("../extension/organize-layout.js");
require("../extension/editor-fit.js");require("../extension/editor-core.js");
if(fs.existsSync(__dirname+"/../extension/editor-vendor/fit-metrics.js"))require("../extension/editor-vendor/fit-metrics.js");
else globalThis.RevFitMetrics={ink:e=>[{type:"path",width:e.strokeWidth,ops:e.points.map((data,i)=>({op:i?"lineTo":"move",data}))}]};

const node=(id,x=0,y=0,type="rectangle")=>({id,type,x,y,width:140,height:90,angle:0,
  groupIds:[],frameId:null,isDeleted:false,locked:false,boundElements:[],strokeColor:"#222222",
  backgroundColor:"transparent",fillStyle:"solid",strokeWidth:2,strokeStyle:"solid",opacity:100,
  roughness:0,roundness:null,seed:91,version:1,versionNonce:7,updated:1});
const image=(id,x,y)=>({...node(id,x,y,"image"),fileId:"asset-private",status:"saved",
  crop:{x:16,y:10,width:280,height:180,naturalWidth:384,naturalHeight:220},scale:[-1,1],
  link:"https://example.invalid/private",strokeColor:"transparent",customData:{private:"not-worker-data"}});
function connect(a,b,id,bend=84){
  const x=a.x+a.width+4,y=a.y+a.height/2,dx=b.x-x-4,dy=b.y+b.height/2-y;
  const points=[[0,0],...(bend?[[dx/2,bend]]:[]),[dx,dy]];
  const bind=(e,side)=>({elementId:e.id,mode:"orbit",fixedPoint:[side,.5]});
  for(const owner of new Set([a,b]))owner.boundElements.push({id,type:"arrow"});
  return {...node(id,x,y,"arrow"),points,width:Math.abs(dx),height:Math.max(0,bend,dy)-Math.min(0,bend,dy),
    startBinding:bind(a,1),endBinding:bind(b,0),startArrowhead:null,endArrowhead:"arrow",elbowed:false,lastCommittedPoint:null};
}
function editor(elements,ids=[],locks={}){
  const ui={selectedElementIds:Object.fromEntries(ids.map(id=>[id,true])),activeTool:{type:"selection"},lockedMultiSelections:locks};
  const writes=[],doc={createElement:()=>({getContext:()=>({})})};
  const api={getAppState:()=>ui,getSceneElements:()=>elements.filter(e=>!e.isDeleted),
    getSceneElementsIncludingDeleted:()=>elements,getFiles:()=>({}),addFiles(){assert.fail("map tool wrote files");},
    updateScene:p=>{writes.push(p);elements=p.elements;},onChange:()=>()=>{}};
  const view=RevEditorCore.adapter(api,{ownerDocument:doc,querySelector:()=>null},()=>{});
  const call=(type,rest={})=>view.command({type,...rest});
  const prepare=()=>call("prepareOrganize"),commit=(p,layout)=>call("commitOrganize",{token:p.token,layout});
  return {ui,writes,prepare,commit,get:id=>elements.find(e=>e.id===id),all:()=>elements,optimize:()=>call("optimizeConnections"),
    async organize(p){
      p=p||await prepare();if(p.empty)return p;
      let graph=p.graph;
      for(const clearance of org.inkRetryClearance){
        assert.equal(graph.inkClearance??0,clearance);
        const result=await commit(p,engine.layoutMindmap(graph));
        if(!result.retry)return result;
        graph=result.graph;
      }
      assert.fail("ink retries exhausted");
    }};
}
function immutable({x,y,updated,version,versionNonce,...rest}){return rest;}
function tips(e){return e.points.map(([x,y])=>[x+e.x,y+e.y]);}
function pair(x=500){
  const a=image("source"),b=image("target",x),e=connect(a,b,"edge");
  return [a,b,e];
}

test("connected images organize as rectangles, never send image data to the worker, and only change position",async()=>{
  for(const selected of [false,true]){
    const [a,b,e]=pair(55),c=node("box",10,20),d=connect(b,c,"other"),loose=image("loose",1200,900);
    const els=[a,b,c,d,e,loose],before=structuredClone(els),t=editor(els,selected?els.map(x=>x.id):[]);
    const p=await t.prepare();
    assert.deepEqual(p.graph.nodes.map(n=>n.id),["box","source","target"]);
    assert.deepEqual(p.graph.obstacles.map(n=>n.id),["loose"]);
    assert.doesNotMatch(JSON.stringify(p.graph),/asset-private|not-worker-data|"(fileId|customData|naturalWidth|scale|crop|link)":/);
    const {moved,fit,rerouted}=await t.organize(p);
    assert.ok(moved>=2);assert.equal(fit,0);assert.equal(rerouted,2);
    assert.ok([a,b].some(o=>o.x!==t.get(o.id).x||o.y!==t.get(o.id).y));
    for(const o of [a,b])assert.deepEqual(immutable(t.get(o.id)),immutable(o));
    for(const link of [e,d]){
      const after=t.get(link.id);
      assert.equal(after.startBinding.elementId,link.startBinding.elementId);
      assert.equal(after.endBinding.elementId,link.endBinding.elementId);
      assert.ok(org.isManagedRoute(after));
    }
    assert.equal(t.get(loose.id),loose);assert.deepEqual(els,before);
    assert.equal(t.writes[0].captureUpdate,"IMMEDIATELY");
    assert.equal((await t.organize()).changed,0);assert.equal(t.writes.length,1);
    const again=editor(structuredClone(t.all()),selected?els.map(x=>x.id):[]);
    assert.equal((await again.organize()).changed,0);assert.equal(again.writes.length,0);
  }
});

test("image-only arrow selection fixes both owners and keeps motion inside the command scope",async()=>{
  const [a,b,e]=pair(),c=image("loose",1000,900),t=editor([a,b,e,c],[e.id]);
  const p=await t.prepare();
  assert.equal(p.graph.nodes.length,2);assert.ok(p.graph.nodes.every(n=>n.locked));
  const result=await t.organize(p);
  assert.equal(result.moved,0);assert.equal(result.rerouted,1);
  for(const n of [a,b,c])assert.equal(t.get(n.id),n);
  assert.equal(t.get(e.id).points.length,2);
  for(const ids of [[c.id],["gone"]]){
    const v=editor([a,b,e,c],ids);
    assert.ok((await v.prepare()).empty);assert.equal((await v.optimize()).changed,0);assert.equal(v.writes.length,0);
  }
});

test("a selected crop follows a boundary binding without moving the manual bend or the unselected endpoint",async()=>{
  for(const reverse of [false,true])for(const inside of [false,true]){
    const [a,b,e]=pair();
    if(inside){
      e.startBinding={...e.startBinding,mode:"inside",fixedPoint:[.25,.25]};
      e.x=35;e.y=22.5;e.points=[[0,0],[285,-90],[461,22.5]];
    }
    const id=reverse?b.id:a.id,fixed=reverse?a:b;
    const t=editor([a,b,e],[id]),p=await t.prepare(),old=tips(e);
    assert.deepEqual(p.graph.nodes.map(n=>n.id),[id]);assert.deepEqual(p.graph.edges,[]);
    assert.equal(p.graph.nodes[0].externalDegree,1);
    const output={...p.graph.nodes[0],x:reverse?540:40,y:-40};
    const r=await t.commit(p,{ok:true,positions:[output],routes:[]});
    assert.equal(r.moved,1);assert.equal(t.get(fixed.id),fixed);
    const fresh=t.get(e.id);assert.equal(fresh.points.length,3);
    const path=tips(fresh);
    for(const i of [1,reverse?0:2])for(const k of [0,1])assert.ok(Math.abs(path[i][k]-old[i][k])<1e-6);
    assert.equal(fresh[reverse?"startBinding":"endBinding"],e[reverse?"startBinding":"endBinding"]);
    if(inside)assert.deepEqual(fresh.startBinding,e.startBinding);
  }
});

test("protected or invalid image attachments do not grant permission to move an image",async()=>{
  for(const change of [{locked:true},{frameId:"frame"},{groupIds:["group"]},{angle:.3}]){
    const [a,b,e]=pair();Object.assign(a,change);
    const t=editor([a,b,e]);await t.organize();
    assert.equal(t.get(a.id),a);
  }
  for(const mutate of [e=>e.locked=true,e=>e.elbowed=true,e=>e.fixedSegments=[{}],e=>e.endBinding=null,
    (e,a)=>a.boundElements=[],(e,a)=>a.boundElements.push({id:e.id,type:"arrow"}),(e,a)=>a.isDeleted=true]){
    const [a,b,e]=pair();mutate(e,a);
    const t=editor([a,b,e]);
    assert.ok((await t.prepare()).empty);
    assert.equal((await t.optimize()).changed,0);
    assert.equal(t.writes.length,0);
  }
});

test("Optimize accepts real image-to-image ports, keeps inside points and only touches incident paths",async()=>{
  for(const inside of [false,true])for(const reverse of [false,true]){
    const [a,b,e]=pair(),c=image("third",0,400),d=image("fourth",500,400),f=connect(c,d,"other");
    if(inside)e.startBinding={...e.startBinding,mode:"inside",fixedPoint:[.25,.375]};
    const t=editor([a,b,e,c,d,f],[reverse?b.id:a.id]),old=structuredClone(t.all());
    assert.equal((await t.optimize()).changed,1);
    const link=t.get(e.id),[start,end]=tips(link);
    assert.equal(link.points.length,2);assert.ok(org.isManagedRoute(link));
    assert.equal(link.startBinding.elementId,a.id);assert.equal(link.endBinding.elementId,b.id);
    if(inside){
      assert.deepEqual(link.startBinding,e.startBinding);
      assert.deepEqual(start,[a.width*.25,a.height*.375]);
    }else assert.ok(start[0]>=a.width&&start[0]-a.width<7);
    assert.ok(end[0]<=b.x&&b.x-end[0]<7);
    for(const v of [a,b,c,d,f])assert.equal(t.get(v.id),v);
    assert.deepEqual(old,[a,b,e,c,d,f]);
    assert.equal((await t.optimize()).unchanged,1);assert.equal(t.writes.length,1);
  }
  const [a,b,e]=pair(),blocker={...image("art",230,-150),height:400};
  const blocked=editor([a,b,e,blocker]);
  assert.equal((await blocked.optimize()).reasons.obstructed,1);assert.equal(blocked.writes.length,0);
});

test("legacy images with absent crop/scale and older gap bindings organize without creating metadata",async()=>{
  const [a,b,e]=pair(60);
  for(const v of [a,b]){delete v.crop;delete v.scale;delete v.status;}
  for(const field of ["startBinding","endBinding"])e[field]={elementId:e[field].elementId,gap:5,focus:0};
  const t=editor([a,b,e]);
  assert.ok((await t.organize()).moved);
  for(const v of [a,b])assert.deepEqual(immutable(t.get(v.id)),immutable(v));
  for(const field of ["startBinding","endBinding"]){
    const binding=t.get(e.id)[field];
    assert.equal(binding.elementId,e[field].elementId);assert.equal(binding.gap,5);assert.equal(binding.focus,0);
  }
});

test("active crop mode and mid-flight image changes cancel both commands without partial history",async()=>{
  for(const [field,value] of [["croppingElementId","source"],["isCropping",true]]){
    const t=editor(pair());t.ui[field]=value;
    await assert.rejects(t.prepare(),/cropping/);
    await assert.rejects(t.optimize(),/cropping/);assert.equal(t.writes.length,0);
  }
  for(const change of [t=>{t.ui.croppingElementId="source";},t=>{t.ui.isCropping=true;},
    t=>{t.get("source").crop.x++;},t=>{t.get("target").crop.naturalHeight++;},t=>{t.get("source").crop=null;},
    t=>{t.get("source").scale[0]=1;},t=>{t.get("source").fileId="new-file";},t=>{t.get("target").status="pending";}]){
    const t=editor(pair()),p=await t.prepare();
    change(t);
    await assert.rejects(t.commit(p,engine.layoutMindmap(p.graph)),/changed/);
    assert.equal(t.writes.length,0);
    const s=editor(pair()),pending=s.optimize();
    change(s);
    await assert.rejects(pending,/changed/);assert.equal(s.writes.length,0);
  }
});

test("an accidental native text-container claim never fits or drags an image",async()=>{
  const [a,b,e]=pair(),label={...node("legacy-label",10,10,"text"),text:"unrelated",originalText:"unrelated",
    containerId:a.id,fontFamily:2,fontSize:18,lineHeight:1.15};
  a.boundElements.push({id:label.id,type:"text"});
  for(const ids of [[],[a.id],[a.id,e.id]]){
    const t=editor([a,b,e,label],ids);assert.ok((await t.prepare()).empty);assert.equal(t.writes.length,0);
  }
});
