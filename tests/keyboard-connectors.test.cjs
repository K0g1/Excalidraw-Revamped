'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
require('../extension/editor-core.js');
const {translated,adapter}=RevEditorCore;
const vendor=path.join(__dirname,'../extension/editor-vendor/fit-metrics.js');
if(fs.existsSync(vendor))require(vendor);
const native=globalThis.RevFitMetrics;
const built={skip:native?false:'Build editor-deps for the native binding matrix'};
function use(t,moveBoundArrow){
  const set=value=>Object.defineProperty(globalThis,'RevFitMetrics',{value,configurable:true});
  set({moveBoundArrow});t.after(()=>set(native));
}
const item=(id,props={})=>({id,type:'rectangle',x:0,y:0,width:100,height:60,angle:0,strokeWidth:2,
  roundness:{type:3},version:1,versionNonce:1,groupIds:[],locked:false,boundElements:[],...props});
const link=(a,b,props={})=>item('edge',{type:'arrow',points:[[0,0],[0,-98]],x:50,y:154,width:0,height:98,
  startBinding:{elementId:a,mode:'orbit',fixedPoint:[.5,0]},endBinding:{elementId:b,mode:'orbit',fixedPoint:[.5,1]},
  roundness:null,elbowed:false,startArrowhead:null,endArrowhead:'arrow',customData:{name:'route'},...props});
function fixture(){
  const a=item('a',{y:190}),b=item('b',{x:-80,y:-20,width:260,height:100});
  const e=link('a','b',{y:184});
  for(const node of [a,b])node.boundElements=[{id:e.id,type:'arrow'}];
  return [a,b,e];
}
function caption(e){
  e.boundElements=[{id:'words',type:'text'}];
  return item('words',{type:'text',text:'one two',originalText:'one two',containerId:e.id,labelPosition:.2});
}
const geometry=({x,y,width,height,points})=>({x,y,width,height,points});
const world=e=>e.points.map(([x,y])=>[x+e.x,y+e.y]);

test('all affected owners are staged before either tip is projected; IDs, styles, labels and images survive',t=>{
  const [a,b,e]=fixture(),label=caption(e),other=item('other'),gone=item('gone',{isDeleted:true});
  Object.assign(a,{type:'image',fileId:'picture',scale:[-1,1],crop:{x:10,y:20}});
  const sc=[e,label,b,gone,other,a],before=structuredClone(sc),calls=[],touched=new Map;
  use(t,(wire,by,text,offset)=>{
    calls.push([wire.id,by.get('a').y,by.get('other').y,by.get('b').y,text.id,offset]);
    return {geometry:{x:50,y:-124,width:0,height:98,points:[[0,0],[0,98]]},
      text:{x:10,y:20,width:32,height:40,text:'one\ntwo'}};
  });
  const out=translated(sc,['a','other','edge'],0,-380,{},touched);
  assert.deepEqual(calls,[['edge',-190,-380,-20,'words',null]]);
  assert.deepEqual([...touched.keys()],['edge','words','other','a']);
  assert.deepEqual(sc,before);
  assert.equal(out[2],b);assert.equal(out[3],gone);
  assert.deepEqual(out.map(x=>x.id),sc.map(x=>x.id));
  for(const key of ['startBinding','endBinding','boundElements','customData','endArrowhead'])assert.equal(out[0][key],e[key]);
  for(const key of ['originalText','labelPosition','containerId'])assert.equal(out[1][key],label[key]);
  assert.equal(out[1].text,'one\ntwo');assert.equal(out[1].version,2);
  for(const key of ['fileId','scale','crop'])assert.equal(out[5][key],a[key]);
  assert.deepEqual(world(out[0]),[[50,-124],[50,-26]]);
});

test('rigid selections and self-loops move once; a wire cannot walk away from a stationary anchor',t=>{
  use(t,()=>{throw Error('rigid move should not project');});
  const [a,b,e]=fixture(),label=caption(e),sc=[a,b,e,label];
  assert.equal(translated(sc,['edge'],12,9),sc);
  for(const ids of [['b','a'],['edge','a','b','words']]){
    const next=translated(sc,ids,12,9);
    next.forEach((x,i)=>assert.deepEqual([x.x,x.y,x.version],[sc[i].x+12,sc[i].y+9,2]));
    assert.equal(next[2].points,e.points);
  }
  const loop=link('a','a',{points:[[0,0],[20,60],[90,0]]});
  assert.equal(translated([loop,a],['a'],12,9)[0].x,loop.x+12);
});

test('a moved frame carries its own bends while a separate wire stays in scene space',t=>{
  const [a,b,e]=fixture(),frame=item('f',{type:'frame'}),calls=[];
  a.frameId=e.frameId='f';
  const other=link('a','b',{id:'outside'});
  use(t,(wire,by,label,offset)=>{calls.push([wire.id,offset]);return {geometry:geometry(wire)};});
  translated([a,b,frame,e,other],['f'],3,2);
  assert.deepEqual(calls,[['edge',{x:3,y:2}],['outside',null]]);
});

test('locked labels, locked siblings, stale frame ancestry and native locks reject the whole move',t=>{
  const [a,b,e]=fixture(),words=caption(e);
  let calls=0;use(t,()=>{calls++;});
  for(const [change,locks] of [
    [{words:{locked:true}}],[{edge:{groupIds:['g']},b:{groupIds:['g'],locked:true}}],
    [{words:{frameId:'missing'}}],[{edge:{groupIds:['g']}},{g:true}],[{},{words:true}],
  ]){
    const sc=[a,b,e,words].map(x=>({...x,...change[x.id]})),before=structuredClone(sc);
    assert.throws(()=>translated(sc,['a'],3,0,locks),/locked|selection changed/);
    assert.deepEqual(sc,before);
  }
  assert.equal(calls,0);
});

test('bad geometry never commits a partial projection or contaminates a prior gesture preview',t=>{
  const [a,b,e]=fixture(),extra=link('a','b',{id:'second'}),sc=[a,e,b,extra],before=structuredClone(sc);
  const touched=new Map([['a',a]]),previous=[...touched];
  for(const bad of [()=>null,()=>{throw Error('invalid owner');},()=>({geometry:{...geometry(e),width:NaN}}),
    ()=>({geometry:{...geometry(e),points:[[0,0],[1,1],[2,2]]}})]){
    use(t,wire=>wire.id==='second'?bad():{geometry:geometry(wire)});
    assert.throws(()=>translated(sc,['a'],0,4,{},touched),/bound arrow/);
    assert.deepEqual([...touched],previous);assert.deepEqual(sc,before);
  }
  use(t,undefined);
  assert.throws(()=>translated(sc,['a'],0,4),/bound arrow/);
});

test('the next preview uses unsignaled live edits, not a cached label, anchor or unrelated scene',t=>{
  const [a,b,e]=fixture(),words=caption(e),other=item('untouched'),seen=[],writes=[];
  let els=[a,b,e,words,other];
  const api={getSceneElements:()=>els,getFiles:()=>({}),getAppState:()=>({selectedElementIds:{a:true}}),
    updateScene(u){writes.push(u.captureUpdate);els=u.elements;},onChange(){return ()=>{};},addFiles(){}};
  const ed=adapter(api,{querySelector:()=>null},()=>{});
  const move=(phase,dx=0)=>ed.command({type:'translate',phase,gesture:'held',dx,ids:['a']});
  use(t,(wire,by,label)=>{
    seen.push([wire.endBinding.fixedPoint,by.get('b').x,label?.text]);
    return {geometry:geometry(wire)};
  });
  move('start');move('move',2);
  els[1]={...els[1],x:456};
  els[2]={...els[2],endBinding:{...e.endBinding,fixedPoint:[.2,.6]},customData:{external:true}};
  const changedText=els[3]={...els[3],text:'a newer edit'};
  const unrelated=els[4]={...other,customData:{untouched:true}};
  move('move',1);move('end');
  assert.deepEqual(seen,[[[.5,1],-80,'one two'],[[.2,.6],456,undefined]]);
  assert.deepEqual(writes,['EVENTUALLY','EVENTUALLY','IMMEDIATELY']);
  assert.equal(els[3],changedText);assert.equal(els[4],unrelated);
  assert.equal(els[2].customData.external,true);
});

test('native source/target crossover follows either owner in one jump or one-unit increments',built,()=>{
  for(const moving of ['a','b'])for(const count of [1,380]){
    let sc=fixture();const original=structuredClone(sc);
    for(let i=0;i<count;i++)sc=translated(sc,[moving],0,(moving==='a'?-380:380)/count);
    const [a,b,e]=sc,[[x,y],[u,v]]=world(e);
    assert.ok(Math.abs(y-a.y-a.height-6)<.001&&Math.abs(v-b.y+6)<.001);
    assert.ok(Math.abs(x-u)<.01);
    for(const key of ['startBinding','endBinding','customData'])assert.deepEqual(e[key],original[2][key]);
    const still=moving==='a'?1:0;
    assert.deepEqual(sc[still],original[still]);
  }
});

test('native projections recover after coincident anchors without editing the source',built,()=>{
  for(const length of [0,.00001]){
    const [a,b,e]=fixture();e.points=[[0,0],[0,length]];
    const sc=[a,b,e],before=structuredClone(sc);
    const moved=translated(sc,['a'],0,-380);
    assert.deepEqual(world(moved[2]).map(p=>Math.round(p[1])),[-124,-26]);
    assert.deepEqual(sc,before);
  }
});

test('native fan-out updates eligible edges only, retaining manual waypoints and a fixed inside anchor',built,()=>{
  const [a,b,e]=fixture(),via=link('a','b',{id:'via',points:[[0,0],[155,15],[0,-98]],width:155,height:113});
  const inside=link('a','b',{id:'inside',startBinding:{elementId:'a',mode:'inside',fixedPoint:[.61,.44]}});
  const free=link('a','b',{id:'free',endBinding:null}),unrelated=link('b','c',{id:'other'});
  const sc=[e,via,a,inside,b,free,unrelated,item('c')],before=structuredClone(sc);
  const out=translated(sc,['a'],90,-370),next=out[2];
  assert.deepEqual(world(out[1])[1],world(via)[1]);
  assert.deepEqual(world(out[5])[1],world(free)[1]);
  const [x,y]=world(out[3])[0];
  assert.ok(Math.abs(x-next.x-next.width*.61)<1e-9&&Math.abs(y-next.y-next.height*.44)<1e-9);
  assert.equal(out[6],unrelated);assert.deepEqual(sc,before);
});

test('native frame movement carries manual control points without detaching the external owner',built,()=>{
  const [a,b,e]=fixture(),f=item('frame',{type:'frame'});
  a.frameId=e.frameId=f.id;
  Object.assign(e,{points:[[0,0],[175,-20],[0,-98]],width:175,height:98});
  const sc=[f,e,a,b],before=structuredClone(sc);
  const [,edge,,other]=translated(sc,['frame'],-12,35);
  const [u,v]=world(e)[1], [x,y]=world(edge)[1];
  assert.ok(Math.abs(x-u+12)<1e-9&&Math.abs(y-v-35)<1e-9);
  assert.equal(other,b);assert.equal(edge.endBinding,e.endBinding);
  assert.deepEqual(sc,before);
});

test('native binding errors abort instead of inventing, removing or stealing an endpoint',built,()=>{
  for(const change of [{endBinding:{elementId:'missing'}},
    {endBinding:{elementId:'edge'}},{endBinding:{elementId:'b',mode:'inside'}},
    {endBinding:{elementId:'b',mode:'unsupported'}},{startBinding:{elementId:'a',fixedPoint:[Infinity,1]}}]){
    const sc=fixture();Object.assign(sc[2],change);
    const before=structuredClone(sc);
    assert.throws(()=>translated(sc,['a'],0,-380),/bound arrow/);
    assert.deepEqual(sc,before);
  }
});


test('only an unambiguous zero border is repaired; nearby positions and manual bindings stay native',built,()=>{
  for(const offset of [25,26,27,123,124,125]){
    const sc=fixture();for(const e of sc)e.y+=offset;
    const before=structuredClone(sc),next=translated(sc,['a'],0,-380);
    const tips=world(next[2]).map(p=>Math.round(p[1]));
    assert.deepEqual(tips,[-124+offset,-26+offset]);
    assert.deepEqual(next[2].startBinding,before[2].startBinding);
    assert.deepEqual(next[2].endBinding,before[2].endBinding);
    assert.deepEqual(sc,before);
  }
  // A constant +64 probe translation would put the other end on zero.
  const negative=fixture();
  for(const e of negative)e.y+=26;
  assert.deepEqual(world(translated(negative,['a'],0,-346)[2]).map(p=>Math.round(p[1])),[-64,0]);
  for(const alter of [
    (a,b,e)=>{e.startBinding.mode='inside';},
    (a,b,e)=>{e.groupIds=['route'];},
    (a,b,e)=>{e.points.splice(1,0,[25,-42]);},
    (a,b,e)=>{e.boundElements=[{id:'user',type:'text'}];},
    (a,b,e)=>{b.locked=true;},
  ]){
    const sc=fixture();for(const e of sc)e.y+=26;
    alter(...sc);
    const out=translated(sc,['a'],0,-380);
    const raw=native.moveBoundArrow(sc[2],new Map(out.map(e=>[e.id,e])),null,null);
    assert.deepEqual(geometry(out[2]),raw.geometry);
  }
});
