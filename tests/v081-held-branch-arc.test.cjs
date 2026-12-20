'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const metricFile=process.env.EXR_HELD_ARC_METRICS||path.join(__dirname,'../extension/editor-vendor/fit-metrics.js');
const native=fs.existsSync(metricFile)&&fs.existsSync(path.join(__dirname,'../editor-deps/node_modules/@excalidraw/history'));
const skip=native?false:'Build the pinned editor dependencies to test native wedge geometry and history';
require(process.env.EXR_HELD_ARC_CORE||'../extension/editor-core.js');
require('../extension/editor-connections.js');

const el=(id,type,x,y,width,height,extra={})=>({id,type,x,y,width,height,angle:0,index:null,locked:false,isDeleted:false,
  boundElements:[],groupIds:[],frameId:null,strokeColor:'#192434',backgroundColor:'#cfb8ef',fillStyle:'solid',strokeStyle:'solid',
  strokeWidth:2,opacity:100,roughness:0,roundness:null,seed:53,version:1,versionNonce:17,updated:1,...extra});
const wedge=(id,start,sweep,angle=0)=>el(id,'ellipse',450,290,152,96,{arc:{start,sweep},angle,index:'a0'});
const index=rows=>new Map(rows.map(e=>[e.id,e])),distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const present=rows=>[...rows.values()].filter(e=>!e.isDeleted);
const localToWorld=(e,x,y)=>[e.x+e.width/2+Math.cos(e.angle)*x-Math.sin(e.angle)*y,
  e.y+e.height/2+Math.sin(e.angle)*x+Math.cos(e.angle)*y];
const worldToLocal=(e,[x,y])=>{
  const cx=x-e.x-e.width/2,cy=y-e.y-e.height/2;
  return [cx*Math.cos(e.angle)+cy*Math.sin(e.angle),-cx*Math.sin(e.angle)+cy*Math.cos(e.angle)];
};
function deps(){
  require(metricFile);
  return {E:require('../editor-deps/node_modules/@excalidraw/element'),
    H:require('../editor-deps/node_modules/@excalidraw/history'),metrics:globalThis.RevFitMetrics};
}

const overlayTests=new WeakSet();
function pane(t,H,source,obstacles=[],extra={}){
  const events=new Map(),writes=[],durable=[];
  let rows=[source,...obstacles],ghosts=[];
  const state={activeTool:{type:'selection'},width:1100,height:810,zoom:{value:1},scrollX:0,scrollY:0,
    selectedElementIds:{[source.id]:true},...extra};
  const root={matches:q=>q==='.excalidraw',contains:n=>n===root,focus(){},querySelector:()=>null,
    addEventListener(k,fn){if(!events.has(k))events.set(k,new Set());events.get(k).add(fn);},
    removeEventListener(k,fn){events.get(k)?.delete(fn);}};
  root.ownerDocument={activeElement:root,defaultView:{performance,requestAnimationFrame:()=>0,cancelAnimationFrame(){},
    addEventListener(){},removeEventListener(){}}};
  if(!overlayTests.has(t)){
    overlayTests.add(t);const overlay=Object.getOwnPropertyDescriptor(globalThis,'RevGhostPreview');
    t.after(()=>{if(overlay)Object.defineProperty(globalThis,'RevGhostPreview',overlay);else delete globalThis.RevGhostPreview;});
  }
  Object.defineProperty(globalThis,'RevGhostPreview',{configurable:true,value:{install:()=>({
    update({elements}){ghosts=elements;},setView(){},clear(){ghosts=[];},close(){ghosts=[];}
  })}});
  const by=()=>index(rows),store=new H.Store({scene:{getElementsMapIncludingDeleted:by},state});
  store.scheduleCapture();store.commit(by(),state);
  const history=new H.History(store);
  store.onDurableIncrementEmitter.on(i=>{history.record(i.delta);durable.push(i.delta);});
  const api={getAppState:()=>state,getSceneElements:()=>rows,getSceneElementsIncludingDeleted:()=>rows,
    getSceneElementsMapIncludingDeleted:by,getFiles:()=>({}),addFiles(){},onChange:()=>()=>{},
    updateScene(d){
      // Match pinned App.updateScene ordering. Computing the delta after
      // replacing rows loses already-present elements' backlink changes.
      const app=d.appState&&H.getObservedAppState({...store.snapshot.appState,...d.appState});
      store.scheduleMicroAction({action:d.captureUpdate,elements:d.elements,appState:app});
      writes.push(d);Object.assign(state,d.appState);
      if(d.elements){rows=d.elements;require('../editor-deps/node_modules/@excalidraw/element').syncInvalidIndices(rows);}
      store.commit(by(),state);
    }};
  const control=RevEditorCore.adapter(api,root,()=>{});
  t.after(()=>{
    const cancel=globalThis.cancelAnimationFrame;
    globalThis.cancelAnimationFrame??=()=>{};
    try{control.close();}
    finally{if(cancel)globalThis.cancelAnimationFrame=cancel;else delete globalThis.cancelAnimationFrame;}
  });
  const token=source.id+'-hold',command=(phase,tail)=>control.command({type:'branchDraft',phase,token,...tail});
  const signal=op=>{
    const ev={cancelable:true,target:root,detail:JSON.stringify([op,token,null,null]),
      preventDefault(){this.defaultPrevented=true;}};
    for(const f of events.get('exr-keyboard-branch-draft-v1')||[])f(ev);
    return ev.defaultPrevented===true;
  };
  let n=0;
  return {state,writes,durable,by,rows:()=>rows,ghosts:()=>ghosts,signal,command,
    begin(){assert.equal(signal('reserve'),true);return command('begin');},
    tap(dir,type='rectangle'){n++;
      return command('add',{dir,shape:el('child-'+n,type,0,0,100,68),arrow:el('edge-'+n,'arrow',0,0,1,1,{points:[[0,0],[1,1]]})});},
    insert(e){rows=[...rows,e];},
    history,capture(){store.scheduleCapture();store.commit(by(),state);},
    replay(action){const [next,app]=history[action](by(),state,{});rows=[...next.values()];Object.assign(state,app);store.commit(by(),state);}};
}

test('pinned store: source selection itself enables Undo; a held batch and its inverse never absorb a prior independent edit',{skip},t=>{
  // Model/store regression only. The installed Mac test observes real pointer
  // selection and Quartz or Playwright keys, with the same durable-delta oracle.
  const {H}=deps(),source=el('source','rectangle',235,262,112,72,{index:'a0'});
  const f=pane(t,H,source,[],{selectedElementIds:{},selectedGroupIds:{},lockedMultiSelections:{}});
  assert.ok(f.history.isUndoStackEmpty&&f.history.isRedoStackEmpty);
  f.state.selectedElementIds={[source.id]:true};f.capture();
  const picked=f.durable.at(-1);
  assert.equal(picked.elements.isEmpty(),true);
  assert.deepEqual(picked.appState.delta.inserted.selectedElementIds,{[source.id]:true});
  assert.equal(f.history.isUndoStackEmpty,false);
  assert.equal(f.history.isRedoStackEmpty,true);
  const unrelated=el('prior-edit','rectangle',880,80,84,47,{index:'a1'});
  f.insert(unrelated);f.capture();
  assert.deepEqual(Object.keys(f.durable.at(-1).elements.added),[unrelated.id]);
  const status=[f.history.undoStack.length,f.history.redoStack.length],cursor=f.durable.length;
  assert.equal(f.begin().status,'begun');
  for(const [i,dir] of ['right','right','up'].entries())assert.deepEqual(f.tap(dir),{status:'added',count:i+1});
  assert.equal(f.durable.length,cursor);
  assert.deepEqual([f.history.undoStack.length,f.history.redoStack.length],status);
  assert.deepEqual(present(f.by()).map(e=>e.id),[source.id,unrelated.id]);
  assert.equal(f.signal('release'),true);assert.equal(f.command('commit').status,'committed');
  const born=['child-1','child-2','child-3','edge-1','edge-2','edge-3'];
  for(const [i,op] of ['commit','undo','redo'].entries()){
    if(i)f.replay(op);
    assert.equal(f.durable.length,cursor+i+1,op+' was not a single drawing transaction');
    const d=f.durable.at(-1).elements,undo=op==='undo';
    assert.deepEqual(Object.keys(undo?d.removed:d.added).sort(),born);
    assert.deepEqual(Object.keys(undo?d.added:d.removed),[]);
    assert.deepEqual(Object.keys(d.updated),[source.id]);
    assert.deepEqual(present(f.by()).map(e=>e.id).sort(),[source.id,unrelated.id,...(undo?[]:born)].sort());
    assert.deepEqual(f.by().get(unrelated.id),unrelated);
  }
});

function verifyArrow(E,source,target,wire,scene,stage){
  assert.equal(wire.startBinding.elementId,source.id,stage);
  assert.equal(wire.endBinding.elementId,target.id,stage);
  assert.equal(wire.points.length,2,stage);
  const anchor=localToWorld(source,(wire.startBinding.fixedPoint[0]-.5)*source.width,
    (wire.startBinding.fixedPoint[1]-.5)*source.height);
  const nearest=E.getClosestPointOnEllipseArcOutline(source,scene,anchor);
  assert.ok(distance(anchor,nearest)<.025,[stage,'native outline',anchor,nearest]);
  const [beg,end]=wire.points.map(([x,y])=>[wire.x+x,wire.y+y]);
  for(let i=0;i<=20;i++)assert.equal(E.isPointInElement(beg.map((v,j)=>v+(end[j]-v)*i/20),source,scene),false,
    [stage,'wire crosses painted sector',i,anchor,beg,end]);
  if(stage==='preview')assert.ok(Math.abs(distance(beg,anchor)-wire.startBinding.gap)<.025,[stage,'visible binding gap']);
  return anchor;
}

test('held branches from a semicircle and rotated quarter/semicircle preview actual wedge ports and commit one native edit', {skip},t=>{
  const {E,H}=deps(),options={excludedProperties:new Set(['version','versionNonce']),renderEnvironment:{}};
  for(const [source,dirs] of [
    [wedge('half',0,Math.PI),['up','right','up']],
    [wedge('quarter',.22,Math.PI/2,.73),['right','right','down']],
    [wedge('rotated-half',4.8,Math.PI,-.33),['left','down','up']]
  ]){
    const f=pane(t,H,source),before=f.rows(),snapshot=structuredClone(before);
    assert.equal(f.begin().status,'begun');
    for(const [i,dir] of dirs.entries())assert.deepEqual(f.tap(dir,i===1?'ellipse':'rectangle'),{status:'added',count:i+1},[source.id,dir]);
    assert.deepEqual(f.rows(),snapshot);assert.equal(f.writes.length,0);assert.equal(f.durable.length,0);
    assert.deepEqual(f.state.selectedElementIds,{[source.id]:true});
    const preview=f.ghosts();assert.equal(preview.length,6);
    for(let i=0;i<preview.length;i+=2)verifyArrow(E,source,preview[i],preview[i+1],index([...before,...preview]),'preview');
    if(source.id==='half'){
      // Up from the flat edge, not from the invisible top of a full ellipse.
      const [,p]=preview;
      assert.ok(Math.abs(p.y-(source.y+source.height/2-4))<.1,p);
    }
    assert.equal(f.signal('release'),true);
    const out=f.command('commit');assert.equal(out.status,'committed');
    assert.equal(f.writes.length,1);assert.equal(f.writes[0].captureUpdate,'IMMEDIATELY');assert.equal(f.durable.length,1);
    assert.deepEqual(f.state.selectedElementIds,{[preview.at(-2).id]:true});assert.equal(f.ghosts().length,0);
    const after=f.by();assert.deepEqual(after.get(source.id).arc,source.arc);assert.deepEqual(before,snapshot);
    assert.deepEqual(after.get(source.id).boundElements.map(r=>r.id),preview.filter(e=>e.type==='arrow').map(e=>e.id));
    for(let i=0;i<preview.length;i+=2){
      const child=after.get(preview[i].id),arrow=after.get(preview[i+1].id);
      assert.deepEqual(child.boundElements,[{type:'arrow',id:arrow.id}]);
      assert.deepEqual(arrow.points,preview[i+1].points);
      verifyArrow(E,source,child,arrow,after,'committed');
    }
    const d=f.durable[0].elements,safe=structuredClone(after),[undo]=d.inverse().applyTo(safe,safe,options);
    assert.deepEqual(present(undo).map(e=>e.id),[source.id]);assert.deepEqual(undo.get(source.id).boundElements,source.boundElements);
    const [redo]=d.applyTo(structuredClone(undo),undo,options);
    for(let i=0;i<preview.length;i+=2)verifyArrow(E,redo.get(source.id),redo.get(preview[i].id),redo.get(preview[i+1].id),redo,'redo');
  }
});

test('pinned outline intersects both radial edges and the visible curve of a rotated quarter', {skip},()=>{
  const {metrics}=deps(),source=wedge('sector',0,Math.PI/2,.58),map=index([source]);
  const targets=[[46,-136],[ -147,31],[118,121]];
  const points=targets.map(([x,y],i)=>{
    const [cx,cy]=localToWorld(source,x,y);
    const node=el('target'+i,'rectangle',cx-26,cy-22,52,44);
    const result=metrics.branchArcPair(source,node,map);
    assert.ok(result);return worldToLocal(source,result[0]);
  });
  assert.ok(Math.abs(points[0][1])<.001&&points[0][0]>30&&points[0][0]<65,points[0]);
  assert.ok(Math.abs(points[1][0])<.001&&points[1][1]>18&&points[1][1]<43,points[1]);
  assert.ok(points[2].every(n=>n>0)&&Math.abs(Math.hypot(points[2][0]/76,points[2][1]/48)-1)<.001,points[2]);
});

test('arc branch preserves protection, crowded earlier ghosts and atomic late-collision rejection', {skip},t=>{
  const {H,metrics}=deps(),source=wedge('arc-block',.6,Math.PI/2,.68);
  const locked=pane(t,H,{...source,locked:true});
  assert.equal(locked.signal('reserve'),false);assert.equal(locked.writes.length,0);
  const malformed=pane(t,H,{...source,arc:{start:0,sweep:-1}});
  assert.equal(malformed.begin().status,'begun');assert.equal(malformed.tap('right').status,'crowded');
  assert.equal(malformed.command('commit').status,'empty');assert.equal(malformed.writes.length,0);
  const f=pane(t,H,source,[el('wall','rectangle',-1200,-40000,1600,80000,{index:'a1'})]);
  f.begin();assert.equal(f.tap('right').status,'added');
  const preview=f.ghosts();
  assert.deepEqual(f.tap('left'),{status:'crowded',count:1});
  assert.deepEqual(f.ghosts(),preview);assert.equal(f.writes.length,0);
  const [kid]=preview;
  f.insert(el('new-obstacle','rectangle',kid.x,kid.y,kid.width,kid.height,{index:'a2'}));
  assert.equal(f.signal('release'),true);assert.equal(f.command('commit').status,'changed');
  assert.equal(f.writes.length,0);assert.deepEqual(f.by().get(source.id),source);assert.equal(f.ghosts().length,0);
  assert.equal(metrics.branchArcPair({...source,arc:{start:.6,sweep:2*Math.PI}},kid,f.by()),undefined,
    'native full sweep uses the regular ellipse body');
});
