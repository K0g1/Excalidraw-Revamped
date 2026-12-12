'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
require('../extension/editor-core.js');
globalThis.requestAnimationFrame??=fn=>setTimeout(fn,0);globalThis.cancelAnimationFrame??=clearTimeout;
const node=(id,x=1,extra={})=>({id,type:'rectangle',x,y:0,width:40,height:30,angle:0,version:2,isDeleted:false,groupIds:[],boundElements:[],...extra});
const xPosition={'2':1,'10':80,'1':160,x:240,branch:400};
const arrow=(id,src,dst)=>({...node(id),type:'arrow',x:4,y:2,width:30,height:0,points:[[0,0],[xPosition[src]>xPosition[dst]?-30:30,0]],endArrowhead:'arrow',startArrowhead:null,startBinding:{elementId:src},endBinding:{elementId:dst}});
const sel=ids=>Object.fromEntries(ids.map(id=>[id,true]));
function harness(){
  let a={activeTool:{type:'selection'},selectedElementIds:{},lockedMultiSelections:{}},es=[node('2'),node('10',80),node('1',160),node('x',240)],onChange=null,emits=[];
  const listeners=new Map(),win={addEventListener(k,fn){assert(!listeners.has(k));listeners.set(k,fn)},removeEventListener(k){listeners.delete(k)}};
  const cv={tagName:'CANVAS',closest:()=>({})},root={ownerDocument:{defaultView:win},contains:x=>x===cv,closest:()=>null,querySelector:()=>null};
  const api={getAppState:()=>a,getSceneElements:()=>es.filter(e=>!e.isDeleted),getSceneElementsIncludingDeleted:()=>es,getFiles:()=>({}),addFiles(){},onChange(fn){onChange=fn;return ()=>{}},updateScene(update){emits.push(update);if(update.elements)es=update.elements;if(update.appState)Object.assign(a,update.appState);onChange(es,a,{})}};
  const ed=RevEditorCore.adapter(api,root,()=>{}),evt=(key,opts={})=>listeners.get(key)?.({target:cv,isTrusted:true,isPrimary:true,pointerId:9,pointerType:'mouse',button:0,clientX:44,clientY:55,...opts});
  const pick=(ids,shift=true,opts={})=>{evt('pointerdown',{shiftKey:shift,...opts});a.selectedElementIds=sel(ids);onChange(es,a,{});evt('pointerup',{shiftKey:shift,...opts});};
  const order=()=>ed.getView().clickChain,build=()=>{const q=order();return {type:'connectSelection',serial:q.serial,nodes:q.ids.map(id=>{const e=es.find(z=>z.id===id);return [id,e.type,e.x,e.y,e.width,e.height,e.angle||0]}),arrows:q.ids.slice(1).map((id,i)=>arrow('link'+i+'-'+Math.random(),q.ids[i],id))}};
  const ordinary=()=>{pick(['10']);pick(['10','2']);pick(['10','2','1']);};
  return {a,ed,evt,pick,order,build,ordinary,emits,els:()=>es,mutate:fn=>{fn(es);onChange(es,a,{})},select:ids=>{a.selectedElementIds=sel(ids);onChange(es,a,{})},close:()=>ed.close(),listeners};
}
test('rapid trusted selection changes use click deltas, support reselect and never sort integer IDs',()=>{
  const h=harness();h.ordinary();assert.deepEqual(h.order().ids,['10','2','1']);h.pick(['10','1']);h.pick(['10','2','1']);assert.deepEqual(h.order().ids,['10','1','2']);h.close();assert.equal(h.listeners.size,0);
});
test('new directed edges atomically merge into the latest shape data without losing labels, ids, or selection',()=>{
  const h=harness();h.ordinary();const c=h.build();h.mutate(es=>{const mid=es.find(e=>e.id==='2');mid.boundElements=[{id:'lbl',type:'text'}];mid.strokeColor='blue';});assert.deepEqual(h.ed.command(c),{created:2,existing:0});assert.equal(h.emits.length,1);assert.equal(h.emits[0].captureUpdate,'IMMEDIATELY');assert.equal(h.emits[0].appState,undefined);const q=h.els().find(e=>e.id==='2');assert.equal(q.strokeColor,'blue');assert.deepEqual(q.boundElements.map(e=>e.id),['lbl',...c.arrows.map(e=>e.id)]);assert.deepEqual(h.ed.command(h.build()),{created:0,existing:2});assert.equal(h.emits.length,1);h.close();
});
test('an existing start-head reverse counts in its actual arrow direction; a two-headed edge counts both ways',()=>{
  const h=harness();h.mutate(es=>{es.push({...arrow('rev','2','10'),startArrowhead:'arrow',endArrowhead:null},{...arrow('double','1','2'),startArrowhead:'arrow'});});h.ordinary();assert.deepEqual(h.ed.command(h.build()),{created:0,existing:2});assert.deepEqual(h.emits,[]);h.close();
});
test('oppositely directed edge alone does not mask the requested direction',()=>{
  const h=harness();h.mutate(es=>es.push(arrow('rev','2','10')));h.pick(['10'],false);h.pick(['10','2']);assert.deepEqual(h.ed.command(h.build()),{created:1,existing:0});h.close();
});
test('selection, geometry and board races abort before adding even the first edge',async()=>{
  for(const what of ['geometry','selection','board']){const h=harness();h.ordinary();const c=h.build();if(what==='geometry')h.mutate(es=>{es[0].x+=1});if(what==='selection')h.select(['10','1']);if(what==='board')await h.ed.load({type:'excalidraw',version:2,elements:h.els(),appState:{},files:{}});const before=h.emits.length;assert.throws(()=>h.ed.command(c),/changed|moved/);assert.equal(h.emits.length,before);h.close();}
});
test('mixed selection, locked parent, nested frame, broken ancestor, readonly or editing fail without mutation',()=>{
  for(const mode of ['line','locked','group','frame','missingFrame','edit','readonly']){const h=harness();h.ordinary();const c=h.build();if(mode==='line')h.els()[0].type='line';if(mode==='locked')h.els()[0].locked=true;if(mode==='group'){h.els()[0].groupIds=['g'];h.a.lockedMultiSelections.g=true;}if(mode==='frame'){h.els()[0].frameId='x';h.els().at(-1).locked=true;}if(mode==='missingFrame')h.els()[0].frameId='not-here';if(mode==='edit')h.a.editingTextElement={id:'1'};if(mode==='readonly')h.a.viewModeEnabled=true;assert.throws(()=>h.ed.command(c));assert.deepEqual(h.emits,[]);h.close();}
});
test('malformed arrows, duplicate IDs and colliding tombstone don’t leave partial backlinks',()=>{
  for(const mode of ['wrongTarget','duplicate','tombstone','badPoints','reversed']){const h=harness();h.ordinary();const c=h.build();if(mode==='wrongTarget')c.arrows[1].endBinding.elementId='x';if(mode==='duplicate')c.arrows[1].id=c.arrows[0].id;if(mode==='tombstone')h.els().push(node(c.arrows[1].id,0,{isDeleted:true}));if(mode==='reversed')c.arrows[1].points[1][0]*=-1;if(mode==='badPoints')c.arrows[1].points[1][0]=NaN;assert.throws(()=>h.ed.command(c));assert.deepEqual(h.emits,[]);h.close();}
});
test('a drag returning to its origin, cancelled pointer, untrusted events and grouped selections cannot supply an order',()=>{
  for(const mode of ['move','cancel','untrusted','multi','marquee','nonselection']){const h=harness();h.pick(['10'],false);const opts=mode==='untrusted'?{isTrusted:false}:{};if(mode==='nonselection')h.a.activeTool={type:'arrow'};h.evt('pointerdown',{shiftKey:true,...opts});if(mode==='move')h.evt('pointermove',{clientX:90});if(mode==='cancel')h.evt('pointercancel');h.select(mode==='multi'||mode==='marquee'?['10','2','1']:['10','2']);h.evt('pointerup',opts);assert.equal(h.order(),null,mode);h.close();}
});
test('orders stay per adapter and vanish on Escape, undo, select-all or external selection',()=>{
  const one=harness(),two=harness();one.ordinary();assert.equal(two.order(),null);two.pick(['2'],false);two.pick(['1','2']);assert.deepEqual(two.order().ids,['2','1']);for(const key of [{key:'Escape'},{key:'z',code:'KeyZ',metaKey:true},{key:'a',code:'KeyA',ctrlKey:true}]){one.select([]);one.ordinary();one.evt('keydown',key);assert.equal(one.order(),null);}assert.deepEqual(two.order().ids,['2','1']);one.close();two.close();
});

test('the explicit mark pair uses the same direction/lock guards, preserves reverse edges and selects one new arrow',()=>{
  const h=harness(),source='10',target='2';
  const cmd=()=>({type:'connectMarks',cameraToken:null,nodes:[source,target].map(id=>{const e=h.els().find(z=>z.id===id);return [id,e.type,e.x,e.y,e.width,e.height,e.angle||0];}),arrows:[arrow('added',source,target)]});
  h.mutate(es=>es.push(arrow('reverse',target,source)));const c=cmd();
  h.mutate(es=>es.find(e=>e.id===source).locked=true);assert.throws(()=>h.ed.command(c),/unlocked/);
  assert(!h.emits.length);h.mutate(es=>es.find(e=>e.id===source).locked=false);
  assert.deepEqual(h.ed.command(c),{created:1,existing:0});assert.deepEqual(h.emits[0].appState.selectedElementIds,{added:true});
  const repeat=cmd();repeat.arrows[0].id='second-attempt';assert.deepEqual(h.ed.command(repeat),{created:0,existing:1});assert.equal(h.emits.length,1);
  assert.throws(()=>h.ed.command({...repeat,cameraToken:'old'}),/changed/);h.close();
});

const branch=h=>{
  const e=h.els().find(e=>e.id==='10'),v=h.ed.getView();return {type:'createBranch',cameraToken:v.cameraToken,sceneGeneration:v.sceneGeneration,
    anchor:[e.id,e.type,e.x,e.y,e.width,e.height,e.angle||0],shape:node('branch',400),arrow:arrow('br','10','branch')};
};
test('connected branch rejects a live lock, locked group/frame, moved anchor, stale scene or newly occupied space without any write',async()=>{
  for(const mode of ['lock','native-lock','group','peer','parent','broken-parent','moved','deleted','board','crowded','collision','edit']){
    const h=harness(),c=branch(h),anchor=h.els().find(e=>e.id==='10');
    if(mode==='lock')anchor.locked=true;
    if(mode==='native-lock')h.a.lockedMultiSelections['10']=true;
    if(mode==='group'){anchor.groupIds=['g'];h.a.lockedMultiSelections.g=true;}
    if(mode==='peer'){anchor.groupIds=['g'];h.els()[0].groupIds=['g'];h.els()[0].locked=true;}
    if(mode==='parent'){anchor.frameId='x';h.els().at(-1).type='frame';h.els().at(-1).locked=true;}
    if(mode==='broken-parent')anchor.frameId='missing';
    if(mode==='moved')anchor.x++;
    if(mode==='deleted')anchor.isDeleted=true;
    if(mode==='board')await h.ed.load({type:'excalidraw',version:2,elements:structuredClone(h.els()),appState:{},files:{}});
    if(mode==='crowded')h.els().push(node('crowded',400));
    if(mode==='collision')h.els().push(node('branch',10,{isDeleted:true}));
    if(mode==='edit')h.a.openDialog='library';
    const before=JSON.stringify(h.els()),writes=h.emits.length;
    assert.throws(()=>h.ed.command(c),/locked|moved|changed|Invalid/,mode);
    assert.equal(h.emits.length,writes,mode);assert.equal(JSON.stringify(h.els()),before,mode);h.close();
  }
});
test('a connected branch adds a shape and reciprocal arrow in one undo transaction without rewriting fresh anchor properties',()=>{
  const h=harness(),c=branch(h),before=h.els().find(e=>e.id==='10');
  before.strokeColor='fresh-color';before.boundElements=[{id:'label',type:'text'}];
  assert.equal(h.ed.command(c),true);assert.equal(h.emits.length,1);assert.equal(h.emits[0].captureUpdate,'IMMEDIATELY');
  assert.deepEqual(h.a.selectedElementIds,{branch:true});
  assert.deepEqual(h.els().map(e=>e.id),['2','10','1','x','branch','br']);
  const a=h.els().find(e=>e.id==='10'),b=h.els().find(e=>e.id==='branch'),e=h.els().at(-1);
  assert.equal(a.strokeColor,'fresh-color');
  assert.deepEqual(a.boundElements,[{id:'label',type:'text'},{id:'br',type:'arrow'}]);
  assert.deepEqual(b.boundElements,[{id:'br',type:'arrow'}]);assert.deepEqual([e.startBinding.elementId,e.endBinding.elementId],['10','branch']);h.close();
});

test('the actual renderer refuses an old keyboard generation before selection or generic scene mutation',async()=>{
  const h=harness(),old=h.ed.getView().sceneGeneration;
  await h.ed.load({type:'excalidraw',version:2,elements:[node('10',500)],appState:{},files:{}});
  const before=JSON.stringify(h.els()),writes=h.emits.length;
  for(const c of [{type:'select',ids:['10']},{type:'patch',elements:[node('10',0)]}]){
    assert.throws(()=>h.ed.command({...c,expectedSceneGeneration:old}),/drawing changed/);
    assert.equal(JSON.stringify(h.els()),before);assert.equal(h.emits.length,writes);
  }
  h.ed.command({type:'select',ids:['10'],expectedSceneGeneration:h.ed.getView().sceneGeneration});
  assert.deepEqual(h.a.selectedElementIds,{'10':true});h.close();
});
