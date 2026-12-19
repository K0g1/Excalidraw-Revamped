'use strict';
// The production adapter and the pinned Excalidraw history/binding algorithms,
// without a browser. Only the host canvas for font-width measurement is pluggable.
// The trusted-input browser test is separate (v081-keyboard-nodes-browser.py).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module'),{pathToFileURL}=require('node:url');
const base=path.resolve(__dirname,'../editor-deps'),deps=createRequire(path.join(base,'package.json'));
const vendor=path.resolve(__dirname,'../extension/editor-vendor/fit-metrics.js');
let historyPath;try{historyPath=deps.resolve('@excalidraw/history');}catch{}
const built={skip:!historyPath||!fs.existsSync(vendor)?'Build the pinned editor first':false};
require('../extension/editor-core.js');
function environment(){
  let make;
  try{const {createCanvas}=require('@napi-rs/canvas');make=()=>createCanvas(32,32);}
  catch{
    // A dependency-free deterministic width oracle on CI without Skia.
    // Geometry, wrapping, history, re-binding and element versions remain native.
    make=()=>({getContext:()=>({font:'20px sans-serif',measureText(s){return {width:[...s].length*(parseFloat(this.font)||20)*.52};}})});
  }
  return {createCanvas:make};
}
const common=(id,type,x,y,w,h,index)=>({id,type,x,y,width:w,height:h,index,version:1,versionNonce:10,updated:1,seed:4,angle:0,strokeWidth:2,strokeColor:'#252525',roughness:0,backgroundColor:'transparent',strokeStyle:'solid',fillStyle:'solid',opacity:100,roundness:null,isDeleted:false,locked:false,groupIds:[],frameId:null,boundElements:[],link:null});
const table=a=>new Map(structuredClone(a).map(e=>[e.id,e]));
const visible=map=>[...map.values()].filter(e=>!e.isDeleted).map(e=>e.id).sort();
function nativeSession(){
  const a=common('a','rectangle',0,0,150,90,'a0'),b=common('b','rectangle',260,0,138,70,'a1');
  const t={...common('t','text',276,22,100,24,'a2'),containerId:'b',originalText:'Native label',text:'Native label',fontFamily:2,fontSize:20,lineHeight:1.15,textAlign:'center',verticalAlign:'middle',autoResize:true,strokeColor:'#7e3775'};
  const e={...common('e','arrow',156,45,98,10,'a3'),points:[[0,0],[98,-10]],startBinding:{elementId:'a',mode:'orbit',fixedPoint:[1,.5]},endBinding:{elementId:'b',mode:'orbit',fixedPoint:[0,.5]},startArrowhead:null,endArrowhead:'arrow',elbowed:false,customData:{revampedCreatedEdgeV1:{child:'b',parent:'a',edge:'e'}}};
  a.boundElements=[{type:'arrow',id:'e'}];b.boundElements=[{type:'arrow',id:'e'},{type:'text',id:'t'}];b.customData={revampedParentEdgeV1:{child:'b',parent:'a',edge:'e'}};
  const state={selectedElementIds:{b:true},activeTool:{type:'selection'}},writes=[];let els=[a,b,t,e];
  const host=RevEditorCore.adapter({getSceneElements:()=>els.filter(e=>!e.isDeleted),getSceneElementsIncludingDeleted:()=>els,getAppState:()=>state,getFiles:()=>({}),addFiles(){},onChange(){},updateScene(u){writes.push(u.captureUpdate);if(u.elements)els=u.elements;Object.assign(state,u.appState);}}, {querySelector:()=>null},()=>{});
  return {host,rows:()=>els,writes,cycle(){const n=els.find(e=>e.id==='b');return host.command({type:'cycleNode',id:n.id,version:n.version,nonce:n.versionNonce,fontSize:20,fontFamily:2});}};
}
test('pinned native ElementsDelta really undoes and redoes shape→standalone text, bindings, labels, and the owned-child delete in a single capture each',built,async t=>{
  const {ElementsDelta}=await import(pathToFileURL(historyPath).href),env=environment();
  require(vendor);const prior=globalThis.document;
  globalThis.document={createElement:name=>{if(name==='canvas')return env.createCanvas();throw Error('Unexpected element '+name);}};
  t.after(()=>{if(prior===undefined)delete globalThis.document;else globalThis.document=prior;});
  const s=nativeSession(),settings={renderEnvironment:env};
  for(const next of ['text','ellipse','diamond','rectangle']){
    const before=table(s.rows()),was=before.get('b').type,write=s.writes.length;
    s.cycle();assert.deepEqual(s.writes.slice(write),['IMMEDIATELY']);const after=table(s.rows());
    const delta=ElementsDelta.calculate(before,after);const [undo,changed]=delta.inverse().applyTo(table([...after.values()]),before,settings);
    assert.ok(changed);assert.equal(undo.get('b').type,was);assert.deepEqual(visible(undo),visible(before));
    assert.equal(undo.get('e').endBinding.elementId,'b');assert.equal(undo.get('b').boundElements.filter(b=>b.type==='arrow').length,1);
    const [redone]=delta.applyTo(undo,after,settings);
    assert.deepEqual(visible(redone),visible(after));assert.equal(redone.get('b').type,next);
    assert.equal(redone.get('e').endBinding.elementId,'b');assert.equal(redone.get('a').boundElements[0].id,'e');
    if(next==='text'){assert.equal(redone.get('b').originalText,'Native label');assert.equal(redone.get('b').containerId,null);assert.equal(redone.get('t').isDeleted,true);}
    else{assert.equal(redone.get('t').originalText,'Native label');assert.equal(redone.get('t').containerId,'b');assert.equal(redone.get('t').strokeColor,'#7e3775');}
  }
  const original=table(s.rows()),b=original.get('b'),priorWrites=s.writes.length;
  s.host.command({type:'remove',targets:[[b.id,b.version,b.versionNonce]]});
  assert.deepEqual(s.writes.slice(priorWrites),['IMMEDIATELY']);const removed=table(s.rows());assert.deepEqual(visible(removed),['a']);
  const delta=ElementsDelta.calculate(original,removed);const [undo]=delta.inverse().applyTo(removed,original,settings);
  assert.deepEqual(visible(undo),['a','b','e','t']);assert.equal(undo.get('e').endBinding.elementId,'b');assert.equal(undo.get('t').containerId,'b');
  const [redo]=delta.applyTo(undo,removed,settings);assert.deepEqual(visible(redo),['a']);
});
test('custom uniform scaling is one native Undo/Redo capture for a shape, caption, and its binding',built,async t=>{
  const {ElementsDelta}=await import(pathToFileURL(historyPath).href),env=environment();
  require(vendor);require('../extension/editor-fit.js');require('../extension/editor-scale.js');
  const prior=globalThis.document;
  globalThis.document={createElement:name=>{if(name==='canvas')return env.createCanvas();throw Error('Unexpected element '+name);}};
  t.after(()=>{if(prior===undefined)delete globalThis.document;else globalThis.document=prior;});
  const settings={renderEnvironment:env};
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);
  function verify(actual,expected){
    const box=actual.get('b'),label=actual.get('t'),wire=actual.get('e'),b0=expected.get('b'),l0=expected.get('t');
    for(const key of ['x','y','width','height','angle'])near(box[key],b0[key]);
    near(label.fontSize,l0.fontSize);assert.equal(label.originalText,l0.originalText);
    assert.equal(label.containerId,box.id);
    const keys=e=>e.boundElements.map(({type,id})=>type+":"+id).sort();
    assert.deepEqual(keys(box),keys(b0));
    assert.equal(wire.startBinding.elementId,'a');assert.equal(wire.endBinding.elementId,'b');
  }
  for(const scalingPercent of [112.5,137.43,200]){
    const s=nativeSession(),initial=table(s.rows());
    for(const direction of ['up','down']){
      const before=table(s.rows()),write=s.writes.length;
      const action=s.host.command({type:'scaleText',mode:'both',direction,scalingPercent,ids:['b','t']});
      assert.equal(action.changed,1);
      assert.deepEqual(s.writes.slice(write),['IMMEDIATELY']);
      const after=table(s.rows()),factor=direction==='up'?scalingPercent/100:100/scalingPercent;
      near(after.get('b').width,before.get('b').width*factor);
      near(after.get('t').fontSize,before.get('t').fontSize*factor);
      const delta=ElementsDelta.calculate(before,after);
      const [undo,changed]=delta.inverse().applyTo(table([...after.values()]),before,settings);
      assert.ok(changed);verify(undo,before);
      const [redo,restored]=delta.applyTo(undo,after,settings);
      assert.ok(restored);verify(redo,after);
    }
    verify(table(s.rows()),initial);
  }
});
