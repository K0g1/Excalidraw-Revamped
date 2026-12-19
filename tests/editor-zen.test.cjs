'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
require('../extension/editor-core.js');
// One actual adapter per "pane"; no browser layout or simulated FPS claims.
function pane() {
  const frames=new Map();let seq=0,notify,closed=0;
  globalThis.requestAnimationFrame=f=>{frames.set(++seq,f);return seq;};
  globalThis.cancelAnimationFrame=i=>frames.delete(i);
  const state={width:800,height:600,zoom:{value:1},gridSize:null,gridStep:5,
    gridModeEnabled:false,viewBackgroundColor:'#fff',lockedMultiSelections:{},zenModeEnabled:false};
  const files={},elements=[],events=[];
  const api={getAppState:()=>state,getSceneElements:()=>elements,getFiles:()=>files,
    addFiles(){},updateScene(){},onChange(fn){notify=fn;return()=>{closed++;notify=null;};}};
  const editor=RevEditorCore.adapter(api,{querySelector(){return null;}},(type,view)=>events.push({type,view}));
  const update=delta=>{Object.assign(state,delta);notify(elements,state,files);};
  const flush=()=>{for(const [k,f] of frames){frames.delete(k);f(0);}};
  return {editor,events,update,flush,frames,state,closed:()=>closed};
}
test('native Zen updates reuse the existing frame; repeated identical state never dirties a drawing or creates extra view events',()=>{
  const p=pane();
  for(let i=0;i<40;i++)p.update({zenModeEnabled:true});
  assert.equal(p.frames.size,1);p.flush();
  assert.deepEqual(p.events.map(e=>[e.type,e.view.zenModeEnabled]),[['view',true]]);
  p.update({zenModeEnabled:true});p.flush();assert.equal(p.events.length,1);
  p.update({zenModeEnabled:false});p.flush();
  assert.deepEqual(p.events.map(e=>[e.type,e.view.zenModeEnabled]),[['view',true],['view',false]]);
  assert.equal(Object.hasOwn(p.editor.getScene().appState,'zenModeEnabled'),false);
  p.update({zenModeEnabled:true});p.editor.close();assert.equal(p.closed(),1);
  p.flush();assert.equal(p.events.length,2);
});
test('a real mutable persisted lock still signals a drawing change; a camera-only notification does not',()=>{
  const p=pane();p.state.lockedMultiSelections.foo=true;p.update({scrollX:15});p.flush();
  assert.equal(p.events.filter(e=>e.type==='change').length,1);
  p.update({scrollY:50});p.flush();assert.equal(p.events.filter(e=>e.type==='change').length,1);
  delete p.state.lockedMultiSelections.foo;p.update({});p.flush();assert.equal(p.events.filter(e=>e.type==='change').length,2);
  for(const [k,v] of Object.entries({gridSize:12,gridStep:10,gridModeEnabled:true,viewBackgroundColor:'#ffeedd'})){
    const before=p.events.filter(e=>e.type==='change').length;p.update({[k]:v});p.flush();
    assert.equal(p.events.filter(e=>e.type==='change').length,before+1,k);
    assert.equal(p.editor.getScene().appState[k],v);
  }
  p.editor.close();
});
