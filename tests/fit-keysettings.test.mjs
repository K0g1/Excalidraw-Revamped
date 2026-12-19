import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';

const file=p=>readFile(new URL(p,import.meta.url),'utf8');
const code=await file('../extension/keyboard.js');
const STORE='exr.keyboard.v1', chord='Alt+Shift+E';
const defaults={paddingEm:.55,maxWidthEm:24,aspectRatio:1.8};
const tick=()=>new Promise(r=>setImmediate(r));
const appAction={id:'app.files',label:'Browse files',category:'Workspace',defaultBinding:'Mod+Alt+A'};
const shape=id=>({id,type:'rectangle',x:10,y:10,width:100,height:50,locked:false});
async function setup({mac=false,saved,readGate,selected=['shape'],pane='primary',initial={},result={changed:1,skipped:0,unchanged:0}}={}){
  const log=[],notices=[],app=[],listeners={},db=saved?{[STORE]:structuredClone(saved)}:{},writes=[];
  const root={matches:()=>false},storageListeners=new Set();
  const node=()=>({style:{},dataset:{},setAttribute(){},remove(){}});
  const document={activeElement:root,body:{append(){}},addEventListener(){},createElement:node,
    querySelector(q){return q.includes('[data-exr-editor]')?root:null;}};
  const view={selectedElementIds:Object.fromEntries(selected.map(id=>[id,true])),zoom:1,width:1000,height:600,scrollX:0,scrollY:0,...initial};
  const scene=[shape('one'),{...shape('two'),x:210}];
  const editor={getView:async p=>({...view}),getElements:async()=>scene,
    async command(p,c){log.push({p,c:structuredClone(c)});return c.type==='fitText'?result:true;},onChange:()=>()=>{}};
  const ctx=createContext({document,structuredClone,console,setTimeout,clearTimeout,performance,
    navigator:{platform:mac?'MacIntel':'Win32'},RevEditor:editor,CustomEvent:class{},
    addEventListener(k,f){(listeners[k]||=[]).push(f);},removeEventListener(){},dispatchEvent(){},
    chrome:{storage:{local:{get:async k=>{if(readGate)await readGate;return {[k]:db[k]};},set:async kv=>{for(const [k,v] of Object.entries(kv)){
      const oldValue=db[k];db[k]=structuredClone(v);writes.push(k);for(const fn of storageListeners)fn({[k]:{newValue:v,oldValue}},'local');}}},
      onChanged:{addListener:f=>storageListeners.add(f),removeListener:f=>storageListeners.delete(f)}}}});
  ctx.parent=ctx;runInContext(code,ctx);const K=ctx.RevKeyboard;
  K.init({getPane:()=>pane,isActive:()=>true,notify:s=>notices.push(s),appCommands:[appAction],onAppCommand:id=>app.push(id)});
  await tick();
  const entry=id=>K.commands().find(r=>r.id===id);
  function key({key=mac?'´':'E',code='KeyE',altKey=true,shiftKey=true,...opts}={}){
    const event={isTrusted:true,key,code,altKey,shiftKey,composedPath:()=>[root],getModifierState:()=>false,
      preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;},...opts};
    for(const handler of listeners.keydown||[])handler(event);return event;
  }
  return {K,entry,key,view,log,notices,db,writes,app};
}

test('Mac Option and Windows Alt invoke the same remappable fit; one command in the active pane',async()=>{
  for(const mac of [false,true])for(const pane of ['primary','secondary']){
    const f=await setup({mac,pane,selected:['box','bound-label']});
    assert.equal(f.entry('fitText').binding,chord);assert.equal(f.entry('fitText').remappable,true);
    assert(f.K.search('fit shape to text').includes('fitText'));
    const event=f.key();assert.equal(event.stopped,true);await f.K.flush();
    assert.deepEqual(f.log,[{p:pane,c:{type:'fitText',ids:['box','bound-label'],settings:defaults}}]);
    assert.match(f.notices.at(-1),/Fitted 1 shape/);
    assert.deepEqual(f.view.selectedElementIds,{box:true,'bound-label':true});
    f.key({repeat:true});await f.K.flush();assert.equal(f.log.length,1,'holding the shortcut must not create repeated undo entries');
    if(mac){
      for(const eventKey of ['Dead','É','€']){
        assert.equal(f.key({key:eventKey,code:'KeyE'}).stopped,true);
        await f.K.flush();
      }
      assert.equal(f.log.length,4,'physical E must work even when Option changes the delivered character');
    }
  }
});

test('legacy mappings win regardless of command order, and upgrades do not write older settings',async()=>{
  for(const id of ['grow','components.manage','app.files']){
    const old={overrides:{[id]:'Shift+Alt+E','shrink':'F7'},settings:{step:11,animations:false,resizeStep:36}};
    const f=await setup({saved:old});
    assert.equal(f.entry('fitText').binding,'');assert.equal(f.entry(id).binding,chord);
    assert.equal(f.entry('shrink').binding,'F7');assert.equal(f.K.prefs().step,11);
    assert.equal(f.K.prefs().animations,false);assert.equal(f.K.prefs().fitPaddingEm,.55);
    assert.deepEqual(f.writes,[]);assert.deepEqual(f.db[STORE],old);
    assert.equal(f.K.reset('fitText').ok,false,'cannot steal the old chord using Reset');
    assert.equal(f.K.bind('fitText','F6').ok,true);assert.equal(f.K.bind(id,'F6').ok,false);
    if(id==='app.files'){f.key();await tick();assert.deepEqual(f.app,['app.files']);}
    assert.equal(await f.K.run('fitText'),true,'an unbound action is still searchable/runnable');
    await f.K.flush();const again=await setup({saved:f.db[STORE]});
    assert.equal(again.entry(id).binding,chord);assert.equal(again.entry('fitText').binding,'F6');
  }
});

test('a slow first read cannot let a new default steal a legacy key or erase saved settings',async()=>{
  let ready;const readGate=new Promise(r=>{ready=r;});
  const saved={overrides:{'app.files':chord},settings:{step:19}};
  const f=await setup({saved,readGate});
  assert.notEqual(f.key().stopped,true);await f.K.flush();
  assert.equal(await f.K.run('fitText'),false);assert.match(f.notices.at(-1),/shortcuts are loading/);
  assert.equal(f.K.configure({autoFitAfterEdit:true}).ok,false);
  assert.equal(f.K.configure({fitAspectRatio:1.6}).ok,false);assert.equal(f.K.bind('fitText','F6').ok,false);assert.equal(f.K.reset('fitText').ok,false);
  assert.equal(f.log.length,0);assert.deepEqual(f.writes,[]);assert.deepEqual(f.db[STORE],saved);
  ready();await tick();assert.equal(f.entry('fitText').binding,'');assert.equal(f.K.prefs().step,19);
  f.key();await tick();assert.deepEqual(f.app,['app.files']);assert.equal(f.log.length,0);
});

test('fit preferences round-trip; invalid input preserves other prefs and never modifies the board',async()=>{
  const f=await setup({saved:{overrides:{grow:'F7'},settings:{coarseStep:17,fitPaddingEm:999,fitMaxWidthEm:32}}});
  assert.equal(f.K.prefs().coarseStep,17);assert.equal(f.K.prefs().fitPaddingEm,.55);
  assert.equal(f.K.prefs().fitMaxWidthEm,32);assert.equal(f.entry('grow').binding,'F7');
  for(const [key,lo,hi] of [['fitPaddingEm',.25,2],['fitMaxWidthEm',8,64],['fitAspectRatio',1,4]]){
    assert.equal(f.K.configure({[key]:lo}).ok,true);assert.equal(f.K.configure({[key]:hi}).ok,true);
    for(const bad of [lo-.01,hi+.01,NaN,Infinity,'no number','',null,true,{},[1]]){
      assert.equal(f.K.configure({[key]:bad}).ok,false);assert.equal(f.K.prefs()[key],hi);
    }
  }
  await f.K.flush();assert.equal(f.log.length,0,'changing preferences must not refit any drawing');
  const newf=await setup({saved:f.db[STORE]});await newf.K.run('fitText');
  assert.deepEqual(newf.log[0].c.settings,{paddingEm:2,maxWidthEm:64,aspectRatio:4});
  assert.equal(newf.K.prefs().coarseStep,17);assert.equal(newf.entry('grow').binding,'F7');
});

test('fit timing is opt-in, preserves v0.6 live preferences, and resets to manual',async()=>{
  for (const autoFitTyping of [true,false]){
    const saved={overrides:{fitText:'F6'},settings:{autoFitTyping,fitPaddingEm:.75}};
    const f=await setup({saved});
    assert.equal(f.K.prefs().autoFitAfterEdit,false);assert.equal(f.K.prefs().autoFitTyping,autoFitTyping);
    assert.deepEqual(f.writes,[]);
    assert.equal(f.K.configure({autoFitAfterEdit:'true'}).ok,false);
    assert.equal(f.K.configure({autoFitAfterEdit:true,autoFitTyping:false}).ok,true);
    await f.K.flush();assert.equal(f.writes.length,1);assert.deepEqual(f.log,[]);
    const again=await setup({saved:f.db[STORE]});
    assert.equal(again.K.prefs().autoFitAfterEdit,true);assert.equal(again.K.prefs().autoFitTyping,false);
    assert.equal(again.entry('fitText').binding,'F6');assert.equal(again.K.prefs().fitPaddingEm,.75);
    again.K.reset();assert.equal(again.K.prefs().autoFitAfterEdit,false);assert.equal(again.K.prefs().autoFitTyping,false);
  }
});

test('editable and read-only contexts, empty selection, IME, and synthetic input never make changes',async()=>{
  for(const initial of [{editing:true},{editingElementId:'text'},{readOnly:true},{viewModeEnabled:true}]){
    const f=await setup({initial});
    assert.equal(await f.K.run('fitText'),false);assert.equal(f.log.length,0);
    if(initial.readOnly||initial.viewModeEnabled)assert.match(f.notices[0],/view mode/);
  }
  const empty=await setup({selected:[]});assert.equal(await empty.K.run('fitText'),false);
  assert.equal(empty.log.length,0);assert.match(empty.notices.at(-1),/Select a rectangle/);
  const f=await setup();
  for(const opts of [{isTrusted:false},{isComposing:true},{keyCode:229},{getModifierState:()=>true},{defaultPrevented:true},{composedPath:()=>[{matches:()=>true}]}]){
    assert.notEqual(f.key(opts).stopped,true);await f.K.flush();assert.equal(f.log.length,0);
  }
});

test('focused shape and ordered marks target only those ids without changing the native selection to fit',async()=>{
  const f=await setup({selected:['pointer-target']});
  await f.K.run('focus.first');f.log.length=0;await f.K.run('fitText');
  assert.deepEqual(f.log.map(x=>x.c.type),['fitText']);assert.deepEqual(f.log[0].c.ids,['one']);
  await f.K.run('mark.toggle');await f.K.run('focus.next');await f.K.run('mark.toggle');f.log.length=0;
  await f.K.run('fitText');assert.deepEqual(f.log.map(x=>x.c.type),['fitText']);assert.deepEqual(f.log[0].c.ids,['one','two']);
});

test('no-op and mixed selections give an honest result; a queued fit is cancelled on a board switch',async()=>{
  for(const [result,text,changed] of [
    [{changed:0,unchanged:1,skipped:0},/Already fits/,false],
    [{changed:0,unchanged:0,skipped:3},/unlocked rectangle/,false],
    [{changed:0,unchanged:0,skipped:1,reasons:{fontLoading:1}},/font has not loaded/,false],
    [{changed:0,unchanged:0,skipped:2,reasons:{complexConnector:2}},/connected arrow can’t be repositioned safely/,false],
    [{changed:0,unchanged:0,skipped:1,reasons:{lockedConnector:1}},/connected arrow or its label is locked/,false],
    [{changed:0,unchanged:0,skipped:1,reasons:{managedConnector:1}},/can’t safely update this organized connection/,false],
    [{changed:0,unchanged:0,skipped:1,reasons:{roundedTextEdge:1}},/rounded corner.*Center the label or use square corners/,false],
    [{changed:0,unchanged:0,skipped:3,reasons:{missingOriginalText:1,locked:2}},/group is locked/,false],
    [{changed:2,unchanged:0,skipped:1},/Fitted 2 shapes\. 1 skipped/,true]
  ]){
    const f=await setup({result});assert.equal(await f.K.run('fitText'),changed);
    assert.match(f.notices.at(-1),text);assert.equal(f.log.length,1);
  }
  const f=await setup();const waiting=f.K.run('fitText');f.K.clearFocus('primary');
  assert.equal(await waiting,false);assert.equal(f.log.length,0);
});

test('both shortcut guides match the actual resolver and the settings use its bounds and defaults',async()=>{
  for(const [platform,mac,pretty] of [['MAC',true,'Option + Shift + E'],['WINDOWS',false,'Alt + Shift + E']]){
    const f=await setup({mac}),docs=await file('../docs/SHORTCUTS-'+platform+'.md');
    assert.equal(f.entry('fitText').defaultBinding,chord);
    assert.ok(docs.includes('| Fit shape to text | `'+pretty+'` |'));assert.ok(docs.includes('0.55 em, 24 em, 1.8'));
  }
  const source=await file('../extension/settings-studio.js');
  for(const [id,name,low,hi] of [['fitPaddingEm','Label padding (em)',0.25,2],['fitMaxWidthEm','Maximum line width (em)',8,64],['fitAspectRatio','Preferred width / height',1,4]]){
    assert.ok(source.includes('["'+id+'", "'+name+'", '+low+', '+hi+','));
  }
});
