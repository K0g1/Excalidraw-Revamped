import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import '../extension/editor-core.js';
import '../extension/editor-connections.js';
const code=await readFile(new URL('../extension/keyboard.js',import.meta.url),'utf8');
const scaleCode=await Promise.all(['editor-fit.js','editor-scale.js'].map(n=>readFile(new URL('../extension/'+n,import.meta.url),'utf8')));
const box=(id,x=20,y=20,extra={})=>({id,type:'rectangle',x,y,width:100,height:60,boundElements:[],groupIds:[],isDeleted:false,locked:false,...extra});
function fixture(elements=[],selected=[], extra={}){
  let now=0,seq=0,onView=null,onChange=null,nativeChange=null,ring=null,fullReads=0;
  const raf=new Map(),listeners=new Map(),log=[],notices=[],database=extra.database||{},appLog=[];
  const nativeListeners=new Map(),history=extra.history?{past:[],future:[],clicks:0,subscriptions:new Set(),pending:[]}:null;
  const nativeUndoButton=history&&{get disabled(){return !history.past.length;},click(){history.clicks++;history.undo();}};
  const nativeRedoButton=history&&{get disabled(){return !history.future.length;},click(){history.redoClicks++;history.redo();}};
  if(history)history.redoClicks=0;
  const root={focus(){},dispatchEvent(e){
    if(!e.target)e.target=root;
    for(const h of nativeListeners.get(e.type)||[])h(e);
    if(!e.type.startsWith('exr-keyboard-tab-')&&e.type!=='click')input(e.type,e);
    return !e.defaultPrevented;
  },matches:s=>s==='.excalidraw',closest:s=>s.includes('.excalidraw')?root:null,contains:n=>n===root,
  querySelector:s=>s==='button[data-testid="button-undo"]'?nativeUndoButton:s==='button[data-testid="button-redo"]'?nativeRedoButton:null,addEventListener(k,h){if(!nativeListeners.has(k))nativeListeners.set(k,new Set());nativeListeners.get(k).add(h);},
  removeEventListener(k,h){nativeListeners.get(k)?.delete(h);}},fakeNode=()=>({style:{},setAttribute(){},dataset:{},remove(){},focus(){},matches:()=>false});
  const canvasDocument={body:{append(el){if('exrKeyboardFocus' in el.dataset)ring=el;}},activeElement:root,querySelector(s){if(s==='.excalidraw, [data-exr-editor], canvas'||s==='.excalidraw, [data-exr-editor]')return root;return null;},addEventListener(){},removeEventListener(){},createElement:fakeNode};
  const addWindow=(k,h)=>{if(!listeners.has(k))listeners.set(k,[]);listeners.get(k).push(h);};
  const removeWindow=(k,h)=>{const row=listeners.get(k),at=row?.indexOf(h);if(at>=0)row.splice(at,1);};
  const schedule=cb=>{const id=++seq;raf.set(id,cb);return id;};
  const nativeWindow={addEventListener:addWindow,removeEventListener:removeWindow,performance:{now:()=>now},
    requestAnimationFrame:schedule,cancelAnimationFrame:id=>raf.delete(id)};
  if(extra.captureOrder)root.ownerDocument={defaultView:nativeWindow,activeElement:root,addEventListener:addWindow,removeEventListener:removeWindow,hidden:false};
  const v={cameraToken:null,sceneGeneration:0,scrollX:0,scrollY:0,zoom:1,width:900,height:600,offsetLeft:0,offsetTop:0,selectedElementIds:Object.fromEntries(selected.map(id=>[id,true])),...extra.view};
  const data=new Map(elements.map(e=>[e.id,e])),changes=new Set(),updates=[],nativeIndices=[];
  function notifyNativeChange(){
    const previous=globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame=schedule;
    try{nativeChange?.([...data.values()],v,{});}
    finally{if(previous)globalThis.requestAnimationFrame=previous;else delete globalThis.requestAnimationFrame;}
  }
  const image=()=>({rows:[...data.values()],selected:{...v.selectedElementIds}});
  if(history){
    const restore=state=>{data.clear();for(const e of state.rows)data.set(e.id,e);v.selectedElementIds={...state.selected};};
    const replay=(record,before,after)=>{
      const was=new Map(record[before].rows.map(e=>[e.id,e])),now=new Map(record[after].rows.map(e=>[e.id,e]));
      const added={},updated={},removed={};
      for(const [id,e] of now){if(!was.has(id))added[id]=e;else if(was.get(id)!==e)updated[id]=e;}
      for(const [id,e] of was)if(!now.has(id))removed[id]=e;
      restore(record[after]);history.emit({added,updated,removed});
    };
    history.undo=()=>{const record=history.past.pop();if(record){history.future.push(record);replay(record,'after','before');}};
    history.redo=()=>{const record=history.future.pop();if(record){history.past.push(record);replay(record,'before','after');}};
    history.emit=elements=>{for(const cb of history.subscriptions)cb({type:'durable',delta:{elements}});};
  }
  const bridgeApi={getAppState:()=>v,getSceneElements:()=>[...data.values()],getSceneElementsMapIncludingDeleted:()=>data,getFiles:()=>({}),onChange(cb){nativeChange=cb;return ()=>{nativeChange=null;};},addFiles(){},updateScene(u){
    const before=history&&image();updates.push(u);
    const normalizedBefore=nativeIndices.length;
    for(const e of u.elements||[]){
      if(extra.normalizeNativeIndices&&!data.has(e.id)&&e.index===null){
        const old={index:e.index,version:e.version,nonce:e.versionNonce};
        // Native Scene.replaceAllElements synchronizes missing fractional
        // indexes in place, including a version bump and a new nonce.
        Object.assign(e,{index:'a'+(nativeIndices.length+2),version:e.version+1,versionNonce:(e.versionNonce+1)%2147483647});
        nativeIndices.push({id:e.id,old,index:e.index,version:e.version,nonce:e.versionNonce});
      }
      data.set(e.id,e);
    }
    if(extra.publishInsideNativeWrite&&nativeIndices.length>normalizedBefore)notifyNativeChange();
    if(!extra.deferNative?.(u,v))Object.assign(v,u.appState);
    if(history&&u.captureUpdate==='IMMEDIATELY'){
      const prior=new Map(before.rows.map(e=>[e.id,e])),added={},updated={},removed={};
      for(const e of u.elements||[]){if(!prior.has(e.id))added[e.id]=e;else if(prior.get(e.id)!==e)updated[e.id]=e;}
      history.past.push({before,after:image()});history.future.length=0;
      const delta={added,updated,removed};if(extra.holdIncrement)history.pending.push(delta);else history.emit(delta);
    }
  }};
  if(history)bridgeApi.onIncrement=cb=>{history.subscriptions.add(cb);return ()=>history.subscriptions.delete(cb);};
  const attachNative=()=>RevEditorCore.adapter(bridgeApi,root,()=>{});
  let nativeBridge=extra.tabHost&&extra.captureOrder!=='keyboard-first'?attachNative():null;
  const editor={getView:async()=>({...v}),getElements:async()=>{fullReads++;return [...data.values()].filter(x=>!x.isDeleted);},
    getScene:async()=>({elements:[...data.values()],files:{}}),onView(fn){onView=fn;return ()=>{onView=null;};},
    async command(p,c){
      if(c.type==='cancelBranchDraft')return nativeBridge.command(c);
      if(c.type==='branchDraft'){
        log.push(structuredClone(c));
        const result=nativeBridge.command(c);
        if(result.status==='committed')onView?.({pane:p,view:{...v}});
        return result;
      }
      if(c.type==='followRoute'){
        const result=await nativeBridge.command(c);
        // Record the actual successful native selection, not attempted commands.
        if(result.committed&&c.ids!==null){log.push({type:'select',ids:[...c.ids],routeCommit:true});onView?.({pane:p,view:{...v}});}
        return result;
      }
      log.push(structuredClone(c));if(['connectMarks','createBranch','remove','cycleFill','cycleNode','prepareLabel','deleteOwned'].includes(c.type)){
      return (nativeBridge||RevEditorCore.adapter(bridgeApi,{querySelector:()=>null},()=>{})).command(c);}
      if(c.type==='focusGeometry'){const e=data.get(c.id);return e&&!e.isDeleted?{x:e.x,y:e.y,width:e.width,height:e.height,angle:e.angle||0}:null;}if(c.type==='scaleText'){
      const q=ctx.RevEditorScale.plan([...data.values()],c.ids,c,()=>{throw Error('unexpected text metrics in unlabelled fixture');});
      for(const [id,patch] of q.patches)data.set(id,{...data.get(id),...patch});return q.result;}
      if(c.type==='patch'||c.type==='legacyScale')for(const e of c.elements)data.set(e.id,e);
      if(c.type==='select'&&extra.captureOrder){const result=nativeBridge.command(c);onView?.({pane:p,view:{...v}});return result;}
      if(c.type==='select'||c.selectedIds)v.selectedElementIds=Object.fromEntries((c.ids||c.selectedIds).map(id=>[id,true]));
      if(c.type==='translate'&&(c.dx||c.dy))for(const id of c.ids){const e=data.get(id);if(e)data.set(id,{...e,x:e.x+c.dx,y:e.y+c.dy});}
      if(c.type==='viewport')Object.assign(v,c);onView?.({pane:p,view:{...v}});return true;}};
  if(extra.observe)editor.onChange=fn=>{onChange=fn;return()=>{onChange=null;};};
  const ctx=createContext({structuredClone,crypto:webcrypto,Map,Set,navigator:{platform:extra.mac?'MacIntel':'Linux x86_64'},RevEditor:editor,
    performance:{now:()=>now},document:canvasDocument,setTimeout,clearTimeout,console,Promise,
    CustomEvent:class{constructor(type,opts){Object.assign(this,opts,{type});}preventDefault(){if(this.cancelable)this.defaultPrevented=true;}},KeyboardEvent:class{constructor(type,opt){Object.assign(this,opt,{type,isTrusted:false});}},
    addEventListener:addWindow,removeEventListener:removeWindow,dispatchEvent(){},
    requestAnimationFrame:schedule,cancelAnimationFrame(id){raf.delete(id);},matchMedia:()=>({matches:false}),
    chrome:{storage:{local:{get:async k=>({[k]:database[k]}),set:async r=>{for(const [k,n] of Object.entries(r)){const oldValue=database[k];database[k]=structuredClone(n);for(const h of changes)h({[k]:{oldValue,newValue:n}},'local');}}},
      onChanged:{addListener:f=>changes.add(f),removeListener:f=>changes.delete(f)}}}});
  ctx.parent=ctx;for(const src of scaleCode)runInContext(src,ctx);runInContext(code,ctx);const K=ctx.RevKeyboard;
  K.init({getPane:()=> extra.pane||'primary',isActive:()=>true,notify:m=>notices.push(m),onAppCommand:i=>appLog.push(i),appCommands:extra.app||[]});
  if(extra.tabHost&&extra.captureOrder==='keyboard-first')nativeBridge=attachNative();
  function input(type,eventProps){
    const e={type,key:'',code:'',isTrusted:true,...(extra.tabHost?{target:root}:{}),getModifierState:()=>false,composedPath:()=>[root],preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;},...eventProps};
    for(const l of listeners.get(type)||[]){l(e);if(e.stopped)break;}return e;
  }
  function press(key,opts={}){const e=input('keydown',{key,code:key.length===1?'Key'+key.toUpperCase():key,...opts});return e;}
  function up(key){return input('keyup',{code:key,key});}
  async function frame(ms=16){now+=ms;const f=[...raf.values()];raf.clear();for(const cb of f)cb(now);await new Promise(r=>setImmediate(r));}
  return {K,ctx,v,data,log,updates,notices,history,press,up,frame,appLog,root,nativeWindow,database,input,ring:()=>ring,fullReads:()=>fullReads,pendingFrames:()=>raf.size,sceneChange:()=>onChange?.('primary'),
    nativeChange:notifyNativeChange,nativeIndices,camera:()=>onView?.({pane:extra.pane||'primary',view:{...v}})};
}
test('public command inventory and recorded Blankpaper keys, including ten styles',()=>{
  const {K}=fixture(),a=K.commands(),find=id=>a.find(x=>x.id===id)?.binding;
  assert.ok(a.length>=135);assert.equal(new Set(a.map(x=>x.id)).size,a.length);
  for(const [id,k] of [['tool.sticky','N'],['tool.text.alternate','8'],['native.theme','Mod+Alt+T'],['mark.toggle','Alt+M'],['mark.mode','Alt+Shift+M'],['focus.back','Shift+Tab'],['focus.forward','Tab'],['convert','`'],['branchArrow.up','Mod+Alt+ArrowUp'],['focus.islandNext','Alt+G'],['focus.part','F8'],['style.strokeColor','Alt+O'],['scaleUp','Alt+E'],['scaleDown','Alt+C'],['grow','Alt+]'],['shrink','Alt+['],['create.right','Mod+Enter'],['branch.up','Mod+ArrowUp'],['walk.left','Alt+ArrowLeft'],['components.insert','/'],['coarse.right','Shift+ArrowRight'],['fine.up','Mod+Alt+Shift+ArrowUp']])assert.equal(find(id),k,id);
  assert.equal(a.find(r=>r.id==='focus.back').secondaryBinding,'Alt+A');assert.equal(a.find(r=>r.id==='focus.forward').secondaryBinding,'Alt+F');
  assert.equal(a.filter(c=>c.category==='Style').length,10);
  assert.equal(find('style.backgroundColor'),'Alt+I');
  assert.equal(find('style.backgroundColorExtended'),'Alt+Shift+I');
  assert.equal(find('insertStep'),'Alt+Shift+J');
  assert.equal(new Set(a.filter(k=>k.binding).map(x=>x.binding)).size,a.filter(k=>k.binding).length);
});
test('platform events normalize physical Option keys, punctuation and IME, and show platform Mod',()=>{
  let f=fixture();assert.equal(f.K.chord({code:'Slash',key:'?',ctrlKey:true,shiftKey:true}),'Mod+Shift+/');
  assert.equal(f.K.chord({code:'KeyM',key:'µ',altKey:true}),'Alt+M');assert.equal(f.K.chord({key:'Process',isComposing:true}),'');
  f=fixture([],[],{mac:true});assert.equal(f.K.chord({key:'Enter',code:'Enter',metaKey:true}),'Mod+Enter');assert.ok(f.K.display('Mod+Enter').includes('⌘'));
});
test('settings persist, remap dispatches, conflicts and Chrome-reserved chords are rejected',async()=>{
  const f=fixture([],[],{app:[{id:'files.new',label:'New board',category:'Files',defaultBinding:'Mod+Alt+N'}]});
  assert.equal(f.K.bind('files.new','F9').ok,false,'do not overwrite a profile that has not loaded');
  await new Promise(r=>setImmediate(r));
  assert.equal(f.K.bind('create.right','Alt+M').ok,false);assert.equal(f.K.bind('create.right','Mod+W').ok,false);assert.equal(f.K.bind('files.new','Mod+Alt+Shift+ArrowUp').ok,false);
  assert.equal(f.K.bind('files.new','F9').ok,true);assert.equal(f.K.configure({speed:550,acceleration:0}).ok,true);
  f.press('F9');await f.K.flush();assert.deepEqual(f.appLog,['files.new']);assert.equal(f.K.prefs().speed,550);
  assert.equal(f.K.configure({fineModifier:'Alt'}).ok,false);assert.equal(f.K.configure({animationMs:-1}).ok,false);
  const f2=fixture([],[],{app:[{id:'files.new',label:'New board',category:'Files',defaultBinding:'Mod+Alt+N'}],database:f.database});
  await new Promise(r=>setImmediate(r));assert.equal(f2.K.commands().find(x=>x.id==='files.new').binding,'F9');
  assert.ok(f2.K.reset().ok);assert.equal(f2.K.prefs().speed,260);
});
test('text inputs, native controls, shell UI, IME and untrusted website-dispatched keys are left alone',async()=>{
  const f=fixture([box('a')],['a']);
  for (const e of [{isTrusted:false},{isComposing:true},{keyCode:229},{defaultPrevented:true},{composedPath:()=>[{matches:()=>true}]},{getModifierState:()=>true}]){
    const actual=f.press('Enter',{ctrlKey:true,...e});assert.notEqual(actual.stopped,true);
  }
  assert.notEqual(f.press('z',{ctrlKey:true}).stopped,true);await f.K.flush();assert.equal(f.log.length,0);
});
test('first shape, disconnected neighbor, directional branch and bidirectional links use standard scene objects',async()=>{
  const {K,data,log,v}=fixture();await K.run('create.right');const [a]=[...data.values()];assert.equal(a.type,'rectangle');
  await K.run('create.right');const b=[...data.values()][1];assert.ok(b.x>a.x);assert.equal(data.size,2);
  await K.run('branch.down');const n=[...data.values()].find(e=>e.type==='rectangle'&&e.id!==a.id&&e.id!==b.id),l=[...data.values()].find(e=>e.type==='arrow');
  assert.ok(n.y>b.y);assert.equal(l.startBinding.elementId,b.id);assert.equal(l.endBinding.elementId,n.id);assert.equal(data.get(b.id).boundElements[0].id,l.id);
  assert.ok(l.points.flat().every(Number.isFinite));assert.ok(log.some(e=>e.type==='createBranch'&&e.shape.id===n.id));assert.deepEqual(Object.keys(v.selectedElementIds),[n.id]);
});
test('focus does not select; marks are ordered and independently select multiple; follow walks through the edge',async()=>{
  const {K,data,v,log}=fixture([box('a'),box('b',230),box('c',450)]);await K.run('focus.first');assert.deepEqual(v.selectedElementIds,{});
  await K.run('mark.toggle');await K.run('focus.next');await K.run('mark.toggle');assert.deepEqual(v.selectedElementIds,{a:true,b:true});
  await K.run('connect');const ar=[...data.values()].find(e=>e.type==='arrow');assert.equal(ar.startBinding.elementId,'a');assert.equal(ar.endBinding.elementId,'b');assert.deepEqual(Object.keys(v.selectedElementIds),[ar.id]);
  await K.run('focus.first');await K.run('focus.forward');await K.run('focus.forward');
  await K.run('grow');assert.ok(data.get('b').width>100);assert.equal(data.get('a').width,100);
  await K.run('focus.back');await K.run('focus.back');await K.run('style.roughness');assert.equal(data.get('a').roughness,0);
  assert.ok(log.some(p=>p.type==='connectMarks'&&p.arrows[0].id===ar.id));
});
test('group/island and multi-select mode, styling text labels and safe deletion',async()=>{
  const a=box('a',50,30,{groupIds:['group']}),b=box('b',180,30,{groupIds:['group']}),c=box('c',350),txt=box('txt',355,32,{type:'text',containerId:'c',fontSize:20});
  const f=fixture([a,b,c,txt]);await f.K.run('focus.first');await f.K.run('focus.part');await f.K.run('focus.properties');assert.deepEqual(f.v.selectedElementIds,{b:true});
  await f.K.run('focus.clear');await f.K.run('focus.first');await f.K.run('focus.islandNext');await f.K.run('style.fontSize');assert.equal(f.data.get('txt').fontSize,28);
  await f.K.run('remove');assert.ok(f.data.get('c').isDeleted&&f.data.get('txt').isDeleted);assert.equal(f.data.get('a').isDeleted,false);
});
test('type cycles, styling, grow/shrink and reciprocal connector bounds remain valid',async t=>{
  textMetrics(t);
  const a=box('a'),f=fixture([a],['a']);await f.K.run('convert');assert.equal(f.data.get('a').type,'text');await f.K.run('convert');assert.equal(f.data.get('a').type,'ellipse');
  await f.K.run('convert');assert.equal(f.data.get('a').type,'diamond');await f.K.run('style.strokeColor');assert.ok(f.data.get('a').strokeColor);
  await f.K.run('grow');assert.ok(f.data.get('a').width>100);await f.K.run('shrink');assert.equal(f.data.get('a').width,100);
  await f.K.run('branch.right');const ar=[...f.data.values()].find(x=>x.type==='arrow');assert.ok(ar);
});
test('all eight tap directions have equal magnitude and discrete fine/coarse increments',async()=>{
  for(const [arrows,signs] of [[['ArrowRight'],[1,0]],[['ArrowLeft'],[-1,0]],[['ArrowUp'],[0,-1]],[['ArrowDown'],[0,1]],
    [['ArrowRight','ArrowUp'],[1,-1]],[['ArrowRight','ArrowDown'],[1,1]],[['ArrowLeft','ArrowUp'],[-1,-1]],[['ArrowLeft','ArrowDown'],[-1,1]]]){
    const f=fixture([box('a')],['a']);for(const key of arrows)f.press(key);for(const key of arrows)f.up(key);await f.K.flush();const e=f.data.get('a');
    const dx=e.x-20,dy=e.y-20;assert.equal(Math.sign(dx),signs[0]);assert.equal(Math.sign(dy),signs[1]);assert.ok(Math.abs(Math.hypot(dx,dy)-1)<1e-9);assert.deepEqual(f.log.map(x=>x.phase),['start','move','end']);
  }
  const f=fixture([box('a')],['a']);f.press('ArrowLeft',{shiftKey:true});f.up('ArrowLeft');await f.K.flush();assert.equal(f.data.get('a').x,15);
  f.press('ArrowRight',{ctrlKey:true,shiftKey:true,altKey:true});f.up('ArrowRight');await f.K.flush();assert.equal(f.data.get('a').x,15.25);
});
test('frame-driven hold accelerates, cancels opposite keys, stops on blur and does not depend on OS repeat',async()=>{
  const f=fixture([box('a')],['a']);f.press('ArrowRight');await f.K.flush();for(let i=0;i<36;i++)await f.frame(16);const before=f.data.get('a').x;assert.ok(before>80);
  f.press('ArrowLeft');for(let i=0;i<5;i++)await f.frame(16);assert.ok(Math.abs(f.data.get('a').x-before)<=1);
  f.input('blur',{});await f.K.flush();const after=f.data.get('a').x;await f.frame(500);assert.equal(f.data.get('a').x,after);assert.equal(f.log.filter(x=>x.phase==='end').length,1);
});
test('view-only / active text editor guards prohibit mutations',async()=>{
  const a=fixture([box('a')],['a'],{view:{readOnly:true}});await a.K.run('grow');assert.equal(a.data.get('a').width,100);
  const b=fixture([box('b')],['b'],{view:{editing:true}});await b.K.run('create.right');assert.equal(b.data.size,1);
});

test('workspace palette may dispatch a canvas action without blocking its own queue',async()=>{
  const f=fixture();f.K.init({appCommands:[{id:'app.palette',label:'Palette',category:'Workspace',defaultBinding:'Mod+K'}],onAppCommand:async()=>f.K.run('create.right')});
  await f.K.run('app.palette');assert.equal(f.data.size,1);
});
test('switching boards cancels a queued edit and an unfinished held movement',async()=>{
  const f=fixture([box('a')],['a']);const pending=f.K.run('create.right');f.K.clearFocus('primary');await pending;assert.equal(f.data.size,1);
  f.press('ArrowUp');f.K.clearFocus('primary');await f.K.flush();await f.frame(200);assert.equal(f.data.get('a').y,20);
});

test('trusted browser clipboard and image picker bindings cannot be captured, rebound/reset or simulated',async()=>{
  const f=fixture([box('a')],['a'],{database:{'exr.keyboard.v1':{overrides:{'native.copy':'F8','tool.image':''}}}});
  await new Promise(r=>setImmediate(r));
  for(const id of ['native.cut','native.copy','native.paste','native.plainPaste','native.copyPNG','native.copyStyle','native.pasteStyle','tool.image']){
    const row=f.K.commands().find(e=>e.id===id);
    assert.equal(row.remappable,false);assert.ok(row.limitation);assert.equal(row.binding,row.defaultBinding);
    assert.equal(f.K.bind(id,'F7').ok,false);assert.equal(f.K.reset(id).ok,false);assert.equal(await f.K.run(id),false);
  }
  assert.equal(f.K.bind('focus.first','Mod+C').ok,false);
  assert.notEqual(f.press('c',{ctrlKey:true}).stopped,true);
  assert.notEqual(f.press('9',{code:'Digit9'}).stopped,true);
  assert.equal(f.log.length,0);
});

test('all four branch actions place a reachable native bound node in the intended direction',async()=>{
  for(const [id,axis,dir] of [['up','y',-1],['right','x',1],['down','y',1],['left','x',-1]]){
    const f=fixture([box('root',330,270)],['root']);await f.K.run('branch.'+id);
    const chain=[...f.data.values()],a=f.data.get('root'),b=chain.find(e=>e.type==='rectangle'&&e.id!=='root'),e=chain.find(e=>e.type==='arrow');
    assert.equal(Math.sign(b[axis]-a[axis]),dir);assert.equal(e.startBinding.elementId,a.id);assert.equal(e.endBinding.elementId,b.id);
    assert.ok(a.boundElements.some(x=>x.id===e.id)&&b.boundElements.some(x=>x.id===e.id));
  }
});
test('all four disconnected actions move in the requested direction and leave graph unchanged',async()=>{
  for(const [id,axis,dir] of [['up','y',-1],['right','x',1],['down','y',1],['left','x',-1]]){
    const f=fixture([box('root',330,270)],['root']);await f.K.run('create.'+id);
    const [a,b]=[...f.data.values()];assert.equal(f.data.size,2);assert.equal(Math.sign(b[axis]-a[axis]),dir);assert.equal(b.boundElements.length,0);
  }
});
test('all four directional walk actions prefer connected nodes over nearer unrelated shapes',async()=>{
  for(const [id,x,y] of [['up',400,80],['right',700,350],['down',400,520],['left',80,350]]){
    const f=fixture([box('a',400,350),box('unconnected',(x+400)/2,(y+350)/2),box('neighbor',x,y),
      box('link',410,360,{type:'arrow',points:[[0,0],[60,30]],startBinding:{elementId:'a'},endBinding:{elementId:'neighbor'}})],['a']);
    await f.K.run('walk.'+id);assert.deepEqual(f.v.selectedElementIds,{neighbor:true},id);
  }
});
test('each style property changes on a selected shape or its bound label',async()=>{
  const f=fixture([box('a',20,20,{strokeColor:'#1e1e1e',backgroundColor:'transparent',strokeWidth:1,fillStyle:'hachure',roughness:0,opacity:100}),
    box('txt',24,25,{type:'text',containerId:'a',text:'sample',fontSize:16,fontFamily:1,textAlign:'left'})],['a']);
  for(const [id,item,value] of [['strokeColor','a','#e03131'],['backgroundColor','a','#ffc9c9'],['strokeWidth','a',2],['fillStyle','a','cross-hatch'],['roughness','a',1],
    ['opacity','a',75],['fontSize','txt',20],['fontFamily','txt',2],['textAlign','txt','center']]){
    await f.K.run('style.'+id);assert.equal(f.data.get(item)[id],value,id);
  }
  assert.equal(f.data.get('txt').text,'sample');
});
const fill='style.backgroundColor',moreFill='style.backgroundColorExtended';
const clear='transparent',red='#ffc9c9',yellow='#ffec99',green='#b2f2bb',blue='#a5d8ff',
  pink='#fcc2d7',purple='#d0bfff',turquoise='#96f2d7',lime='#d8f5a2',orange='#ffd8a8';
const swatch=(id,color=clear,extra={})=>box(id,20,20,{backgroundColor:color,version:3,fillStyle:'hachure',strokeColor:'#34a',...extra});
test('real key dispatch cycles exactly five or ten fills, interleaves both gestures and queues rapid taps',async()=>{
  const f=fixture([swatch('a')],['a'],{mac:true});await f.frame();
  const exercise=async(shift,expected)=>{
    const start=f.updates.length;
    for(const shiftKey of shift)assert.ok(f.press('Dead',{code:'KeyI',altKey:true,shiftKey}).stopped);
    await f.K.flush();
    assert.deepEqual(f.updates.slice(start).map(u=>u.elements[0].backgroundColor),expected);
  };
  await exercise(Array(5).fill(false),[red,yellow,green,blue,clear]);
  await exercise(Array(10).fill(true),[pink,red,purple,blue,turquoise,green,lime,yellow,orange,clear]);
  await exercise([false,true,false,true,true],[red,purple,blue,turquoise,green]);
  assert.equal(f.fullReads(),0,'the scene never crosses the keyboard bridge');
  assert.deepEqual(f.v.selectedElementIds,{a:true});
  assert.ok(f.updates.every((u,i)=>u.captureUpdate==='IMMEDIATELY'&&!u.appState&&u.elements[0].version===i+4));
  assert.ok(f.log.every(c=>c.type==='cycleFill'&&c.expectedSceneGeneration===0&&!c.elements));
});
test('mixed fills advance independently in one native history entry; either key reaches the next anchor from any intermediate',async()=>{
  for(const cmd of [fill,moreFill]){
    const mixed=[pink,purple,turquoise,lime,orange,'#123456',' #D0BFFF ','#D0BFFFFF'];
    const whites=['#fff','#FFFFFF','#ffff','white','rgb(255, 255, 255)','#0000','#abcdef00','TRANSPARENT'];
    const rows=[...mixed,...whites].map((color,i)=>swatch('box'+i,color,{type:i%2?'ellipse':'diamond'}));
    const sticky=swatch('note',orange,{type:'stickynote'});rows.push(sticky);
    const f=fixture(rows,rows.map(e=>e.id));await f.frame();
    assert.equal(await f.K.run(cmd),true);
    assert.equal(f.updates.length,1);assert.equal(f.updates[0].captureUpdate,'IMMEDIATELY');
    const expected=[red,blue,green,yellow,clear,clear,blue,blue,...whites.map(()=>cmd===fill?red:pink),'#ffffff'];
    for(const [i,before] of rows.entries()){
      const {versionNonce,updated,...after}=f.data.get(before.id);
      assert.deepEqual(after,{...before,version:4,backgroundColor:expected[i]});
    }
    assert.equal(await f.K.run(cmd),true);
    assert.equal(f.data.get(sticky.id).backgroundColor,cmd===fill?red:pink);
  }
});
test('fill expands groups within the editing scope, respecting native locks, frame ancestry and non-fillable members',async()=>{
  const items=[swatch('a',red,{groupIds:['inner','outer']}),swatch('b',blue,{groupIds:['inner','outer']}),
    swatch('c',lime,{groupIds:['outer']}),swatch('text',green,{type:'text',groupIds:['inner','outer'],containerId:'a'}),
    swatch('lock',clear,{locked:true,groupIds:['locked']}),swatch('sibling',blue,{groupIds:['locked']}),
    swatch('native'),swatch('grouped',blue,{groupIds:['nativeGroup']}),swatch('frame',clear,{type:'frame',locked:true}),
    swatch('nested',green,{frameId:'frame'}),swatch('gone',clear,{isDeleted:true}),swatch('line',yellow,{type:'arrow'}),
    swatch('img',red,{type:'image'}),swatch('other',blue)];
  const excluded=items.slice(3,-1);
  for(const [editingGroupId,expected] of [[null,[purple,turquoise,yellow]],['outer',[purple,turquoise,lime]],['inner',[purple,blue,lime]]]){
    const f=fixture(items,['a',...excluded.map(e=>e.id)],{view:{editingGroupId,lockedMultiSelections:{native:true,nativeGroup:true}}});
    await f.frame();assert.equal(await f.K.run(moreFill),true);
    assert.deepEqual(['a','b','c'].map(id=>f.data.get(id).backgroundColor),expected);
    for(const e of items.slice(3))assert.equal(f.data.get(e.id),e,e.id);
    // The text is itself a handle on the active inner group. Deselect it
    // too, leaving only locked, deleted and non-fillable targets.
    f.v.selectedElementIds=Object.fromEntries(excluded.slice(1).map(e=>[e.id,true]));
    assert.equal(await f.K.run(fill),false);assert.equal(f.updates.length,1,'no empty history entries');
  }
});
test('keyboard focus and explicit marks still direct fill, and queued changes cannot cross boards',async()=>{
  const f=fixture([swatch('a'),swatch('b',red),swatch('c',green)]);await f.frame();
  assert.equal(await f.K.run(fill),false);
  await f.K.run('focus.first');await f.K.run(fill);
  assert.deepEqual(f.v.selectedElementIds,{});assert.equal(f.data.get('a').backgroundColor,red);
  await f.K.run('mark.toggle');await f.K.run('focus.next');await f.K.run('mark.toggle');await f.K.run('focus.next');
  await f.K.run(moreFill);
  assert.deepEqual([...f.data.values()].map(e=>e.backgroundColor),[purple,purple,green]);
  const pending=f.K.run(fill);f.K.clearFocus('primary');assert.equal(await pending,false);assert.equal(f.updates.length,2);
});
test('an in-flight fill reads the latest native colour and refuses stale selections, protected or busy scenes',async()=>{
  const f=fixture([swatch('a'),swatch('b')],['a']);await f.frame();
  const command=f.ctx.RevEditor.command;
  let before=()=>f.data.set('a',swatch('a',purple,{x:999,version:80}));
  f.ctx.RevEditor.command=(...args)=>{before();return command(...args);};
  await f.K.run(fill);
  assert.equal(f.data.get('a').backgroundColor,blue);assert.equal(f.data.get('a').x,999);assert.equal(f.data.get('a').version,81);
  before=()=>{f.v.selectedElementIds={b:true};};await assert.rejects(f.K.run(fill),/select/);
  before=()=>{f.data.get('b').locked=true;};assert.equal(await f.K.run(moreFill),false);
  before=()=>{};f.data.get('b').locked=false;
  for(const flag of ['isResizing','isRotating','editingTextElement','selectedElementsAreBeingDragged','openDialog']){
    f.v[flag]=true;await assert.rejects(f.K.run(moreFill),/editing/);delete f.v[flag];
  }
  for(const flag of ['readOnly','editing','viewModeEnabled']){
    f.v[flag]=true;assert.equal(await f.K.run(fill),false);delete f.v[flag];
  }
  assert.equal(f.updates.length,1);assert.equal(f.data.get('b').backgroundColor,clear);
});
test('a colliding live ID and deletion tombstone never receive the same fill patch',()=>{
  const live=swatch('a'),old=swatch('a',yellow,{isDeleted:true,locked:true});
  const ed=RevEditorCore.adapter({getAppState:()=>({selectedElementIds:{a:true}}),getSceneElements:()=>[live],
    getSceneElementsIncludingDeleted:()=>[live,old],getFiles:()=>({}),onChange(){},addFiles(){},updateScene(){assert.fail('unexpected write');}},
    {querySelector:()=>null},()=>{});
  assert.throws(()=>ed.command({type:'cycleFill',selected:['a']}),/duplicate IDs/);
});
test('only a single selected arrow can prepare the old insert shortcut, never a mixed selection or a direct fill action',async()=>{
  const f=fixture([swatch('a')],['a']);await f.frame();
  await f.K.run('branch.right');
  const edge=[...f.data.values()].find(e=>e.type==='arrow'),before=f.updates.length;
  f.v.selectedElementIds={[edge.id]:true};
  // The native selection changed without a pointer event, so the new branch
  // still has its keyboard ring. Intercept only the handoff to the modal.
  const command=f.ctx.RevEditor.command;let prepared;
  f.ctx.RevEditor.command=async(...args)=>{
    const result=await command(...args);
    if(result.step){prepared=result;return {changed:0};}
    return result;
  };
  f.press('I',{altKey:true,shiftKey:true});await f.K.flush();
  assert.equal(f.updates.length,before);assert.ok(prepared?.step.token);assert.equal(prepared.changed,0);
  f.K.clearFocus('primary');f.ctx.RevEditor.command=command;
  assert.equal(await f.K.run(moreFill),false);assert.equal(await f.K.run(fill),false);
  f.v.selectedElementIds.a=true;
  f.press('I',{altKey:true,shiftKey:true});await f.K.flush();
  assert.equal(f.data.get('a').backgroundColor,pink);assert.equal(f.data.get(edge.id),edge);assert.equal(f.updates.length,before+1);
});
test('fine and coarse increments apply in all directions and functional resize respects user setting',async()=>{
  for(const [command,step] of [['fine',.7],['coarse',8]])for(const [dir,axis,sign] of [['up','y',-1],['right','x',1],['down','y',1],['left','x',-1]]){
    const f=fixture([box('a')],['a']);await new Promise(r=>setImmediate(r));assert.equal(f.K.configure({fineStep:.7,coarseStep:8,resizeStep:45}).ok,true);
    await f.K.run(command+'.'+dir);assert.ok(Math.abs(f.data.get('a')[axis]-20-step*sign)<1e-9);
    await f.K.run('grow');assert.equal(f.data.get('a').width,145);await f.K.run('shrink');assert.equal(f.data.get('a').width,100);
  }
});
test('stored partial preferences recover independently, string false disables motion and the shortcut table matches dispatch',async()=>{
 const raw={settings:{step:9,speed:"invalid",animations:"false",coarseModifier:"Alt",fineModifier:"Alt"},overrides:{"fine.up":"F2","coarse.up":"F2","focus.first":"Mod+C"}};
 const f=fixture([] ,[],{database:{"exr.keyboard.v1":raw}});await new Promise(r=>setImmediate(r));
 const prefs=f.K.prefs(),rows=f.K.commands();assert.equal(prefs.step,9);assert.equal(prefs.speed,260);assert.equal(prefs.animations,false);
 assert.equal(prefs.coarseModifier,"Alt");assert.notEqual(prefs.coarseModifier,prefs.fineModifier);
 assert.equal(rows.filter(r=>r.binding==="F2").length,1);assert.equal(rows.find(r=>r.id==="focus.first").binding,"");
 assert.equal(rows.find(r=>r.id==="native.copy").binding,"Mod+C");assert.equal(f.database["exr.keyboard.v1"],raw);
 assert.equal(f.K.configure({animations:"false"}).ok,false);
});
test('marked coincident or nearly zero-length shape pairs produce no hidden connector',async()=>{
 for(const dx of [0,0.001,80,100,100.01,100.49]){
   const f=fixture([box('a',10,40),box('b',10+dx,40)]);
   await f.K.run('focus.first');await f.K.run('mark.toggle');await f.K.run('focus.next');await f.K.run('mark.toggle');
   await assert.rejects(f.K.run('connect'),/farther apart/);
   assert.ok(![...f.data.values()].some(e=>e.type==='arrow'));assert.ok(!f.log.some(e=>e.type==='patch'));
 }
});

test('focus follows scene edits and clears on deletion; pan frames request no element data',async()=>{
 const f=fixture([box('a')],[],{observe:true});await f.K.run('focus.first');assert.equal(f.ring().style.left,'16px');
 const reads=f.fullReads();f.data.get('a').x=400;f.sceneChange();f.sceneChange();await f.frame();
 assert.equal(f.ring().style.left,'396px');assert.equal(f.log.filter(e=>e.type==='focusGeometry').length,1);
 f.v.scrollX=-20;for(let i=0;i<100;i++)f.camera();await f.frame();assert.equal(f.ring().style.left,'376px');
 assert.equal(f.log.filter(e=>e.type==='focusGeometry').length,1);assert.equal(f.fullReads(),reads);
 f.data.get('a').isDeleted=true;f.sceneChange();await f.frame();assert.equal(f.ring().hidden,true);
});
test('delayed pointer view from an old board is discarded',async()=>{
 const f=fixture([box('a')]);let resolve,resolveStarted;const started=new Promise(r=>resolveStarted=r);
 f.ctx.RevEditor.getView=()=>{resolveStarted();return new Promise(r=>resolve=r);};
 f.input('pointerdown');await started;f.K.clearFocus('primary');
 // A false old editing flag would steal the next key from the new text editor.
 f.v.editing=true;f.camera();resolve({...f.v,editing:false,selectedElementIds:{a:true}});await f.frame();
 assert.equal(f.press('ArrowRight').defaultPrevented,undefined);
});

test('bounded branch search refuses an occupied 61st slot without writing or silently overlapping',async()=>{
 const a=box("anchor",20,20),filled=Array.from({length:61},(_,i)=>box('busy'+i,190,20+96*i));
 const f=fixture([a,...filled],["anchor"]);assert.equal(await f.K.run('branch.right'),false);
 assert.equal(f.data.size,62);assert(f.notices.some(s=>s.includes('No free space')));assert(!f.log.some(c=>c.type==='patch'));
 f.data.delete('busy60');await f.K.run('branch.right');const added=[...f.data.values()].find(e=>e.type==='rectangle'&&e.id!=='anchor'&&!e.id.startsWith('busy'));
 assert.equal(added.x,190);assert.equal(added.y,20+96*60);
});

test('movement is captured immediately after native selection changes, before the next view notification',async()=>{
  const f=fixture([box('a')]);f.camera();f.v.selectedElementIds={a:true};
  const event=f.press('ArrowRight');f.up('ArrowRight');await f.K.flush();
  assert.equal(event.stopped,true);assert.equal(f.data.get('a').x,21);
  f.v.selectedElementIds={};f.camera();const before=f.log.length;
  const empty=f.press('ArrowRight');f.up('ArrowRight');await f.K.flush();
  assert.equal(empty.stopped,true);assert.equal(f.log.length,before);assert.equal(f.data.get('a').x,21);
});

test('silent same-ID board loads discard navigation memo, ring and marks even before a view event',async()=>{
  const f=fixture([box('a'),box('b',220)],[],{observe:true,view:{sceneGeneration:1}});
  await f.K.run('focus.first');await f.K.run('focus.next');await f.K.run('mark.toggle');
  assert.deepEqual(Object.keys(f.v.selectedElementIds),['b']);const reads=f.fullReads();
  // Loading is not a drawing edit: no change notification and same element IDs.
  f.data.set('b',box('b',3300));f.v.sceneGeneration++;f.v.selectedElementIds={};
  await f.K.run('focus.first');await f.K.run('focus.next');
  assert.equal(f.fullReads(),reads+1);assert.equal(f.ring().hidden,true);
  assert.ok(f.log.some(e=>e.type==='animateViewport'&&e.target==='b'));
  assert.deepEqual(f.v.selectedElementIds,{});
  // The view event also clears old marks/ring without needing a command.
  await f.K.run('focus.first');assert.equal(f.ring().hidden,false);
  f.v.sceneGeneration++;f.camera();assert.equal(f.ring().hidden,true);
});

test('connected branches refuse a locked focus but a detached shape can still be placed beside it',async()=>{
  const a=box('a',20,20,{locked:true}),f=fixture([a]);await f.K.run('focus.first');
  await assert.rejects(f.K.run('branch.right'),/anchor is locked/);
  assert.deepEqual([...f.data.values()],[a]);assert(f.log.some(e=>e.type==='createBranch'));
  await f.K.run('create.right');assert.equal(f.data.size,2);assert.equal(f.data.get('a'),a);
  assert.ok([...f.data.values()].every(e=>e.type==='rectangle'&&!e.boundElements.length));
  const empty=fixture();await empty.K.run('branch.right');
  assert.deepEqual([...empty.data.values()].map(e=>[e.type,e.boundElements.length]),[['rectangle',0]]);
});

test('an in-flight lookup, queued edit and held key cannot cross a silent board replacement',async()=>{
  for(const reuse of [false,true]){
    const f=fixture([box('old')],[],{observe:true,view:{sceneGeneration:1}});f.camera();
    let begin,release;
    const reached=new Promise(resolve=>begin=resolve),gate=new Promise(resolve=>release=resolve);
    const original=f.ctx.RevEditor.getElements;
    f.ctx.RevEditor.getElements=async()=>{const snapshot=await original();begin();await gate;return snapshot;};
    const late=f.K.run('focus.first');await reached;
    const queued=f.K.run('branch.right');f.press('ArrowRight');
    const id=reuse?'old':'fresh';f.data.clear();f.data.set(id,box(id,500));f.v.sceneGeneration=2;
    f.v.selectedElementIds={[id]:true};f.camera();release();f.up('ArrowRight');
    assert.equal(await late,false);assert.equal(await queued,false);await f.K.flush();await f.frame(180);
    assert.ok(!f.ring()||f.ring().hidden);assert.equal(f.data.size,1);assert.equal(f.data.get(id).x,500);
    assert.ok(!f.log.some(c=>['focus','patch','createBranch','translate','animateViewport'].includes(c.type)));
    assert.equal(await f.K.run('focus.first'),true);assert.equal(f.ring().style.left,'496px');
  }
});

test('a delayed initial view or focus acknowledgement cannot revert the active board or repaint its ring',async()=>{
 for(const delay of ['view','focus']){
  const f=fixture([box('a')],[],{observe:true,view:{sceneGeneration:8}});f.camera();
  let begin,release;const arrived=new Promise(r=>begin=r),gate=new Promise(r=>release=r);
  if(delay==='view'){const original=f.ctx.RevEditor.getView;f.ctx.RevEditor.getView=async()=>{const v=await original();begin();await gate;return v;};}
  else{const cmd=f.ctx.RevEditor.command;f.ctx.RevEditor.command=async(p,c)=>{const result=await cmd(p,c);if(c.type==='focus'){begin();await gate;}return result;};}
  const old=f.K.run('focus.first');await arrived;
  f.v.sceneGeneration++;f.data.clear();f.data.set('b',box('b',270));f.camera();release();
  assert.equal(await old,false);assert.ok(!f.ring()||f.ring().hidden);
  assert.equal(await f.K.run('focus.first'),true);assert.equal(f.ring().style.left,'266px');
 }
});

test('branch fill and size retain independent geometry and camera behavior; stroke now has its own toggle',async()=>{
  for(const fill of [true,false])for(const size of [true,false])for(const direction of ['left','right','up','down']){
    const a=box('anchor',260,225,{width:69,height:33,backgroundColor:'#df540f',fillStyle:'solid',strokeColor:'#ad0885'});
    const f=fixture([a],['anchor']);await new Promise(r=>setImmediate(r));
    assert.equal(f.K.configure({branchInheritFill:fill,branchInheritSize:size,followNewShapes:true}).ok,true);
    await f.K.run('branch.'+direction);const n=f.log.find(e=>e.type==='createBranch').shape;
    assert.deepEqual([n.width,n.height],size?[69,33]:[180,80]);
    assert.deepEqual([n.backgroundColor,n.strokeColor],[fill?'#df540f':'transparent','#ad0885']);
    assert.equal(direction==='right'?n.x-a.x-a.width:direction==='left'?a.x-n.x-n.width:direction==='up'?a.y-n.y-n.height:n.y-a.y-a.height,70);
    const pan=f.log.find(e=>e.type==='animateViewport');assert.equal(pan?.centered,true);assert.equal(pan?.target,n.id);
  }
});
test('v0.6 disabled hold delay moves continuously on the first frame and preserves stored milliseconds',async()=>{
  for(const enabled of [true,false]){
    const f=fixture([box('a')],['a']);await new Promise(r=>setImmediate(r));
    assert.equal(f.K.configure({useHoldDelay:enabled,holdDelay:480}).ok,true);
    f.press('ArrowRight');await f.K.flush();await f.frame(16);await f.frame(16);f.up('ArrowRight');await f.K.flush();
    assert.equal(f.data.get('a').x>21,!enabled);
    assert.equal(f.K.prefs().holdDelay,480);assert.equal(f.K.configure({useHoldDelay:'false'}).ok,false);
  }
});

test('signed boundary gaps keep narrow marked links pointing forward in both axes and directions',async()=>{
  for(const type of ['rectangle','ellipse','diamond'])for(const gap of [.5,1,3,8,8.01,20])for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const f=fixture([box('a',300,300,{type}),box('b',300+dx*(100+gap),300+dy*(60+gap),{type})]);
    for(const id of ['focus.first','mark.toggle','focus.next','mark.toggle','connect'])await f.K.run(id);
    const edge=[...f.data.values()].find(e=>e.type==='arrow'),[x,y]=edge.points[1],run=x*dx+y*dy;
    assert.equal(edge.startBinding.elementId,'a');assert.equal(edge.endBinding.elementId,'b');
    assert.ok(run>=.5);assert.equal(edge.startBinding.gap,edge.endBinding.gap);
    assert.ok(Math.abs(run+2*edge.startBinding.gap-gap)<1e-9);
    if(gap===20)assert.equal(run,12);if(gap===3)assert.equal(run,1);
  }
});
test('frame deletion releases grouped and locked contents, without deleting their labels or links',async()=>{
  for(const type of ['frame','magicframe']){
    const frame=box('parent',0,0,{type}),child=box('node',10,10,{frameId:frame.id,groupIds:['g'],boundElements:[{type:'text',id:'label'}]}),
      label=box('label',15,15,{frameId:frame.id,type:'text',containerId:child.id}),
      locked=box('locked',120,10,{frameId:frame.id,locked:true}),
      outside=box('outside',300,10),line=box('link',200,10,{type:'arrow',points:[[0,0],[20,0]],startBinding:{elementId:'parent'},endBinding:{elementId:'outside'}});
    const f=fixture([child,label,locked,frame,outside,line],['parent','node']);
    await f.K.run('remove');assert.ok(f.data.get('parent').isDeleted);
    for(const e of [child,label,locked]){
      const x=f.data.get(e.id);assert.equal(x.frameId,null);assert.equal(x.isDeleted,false);
      for(const k of ['x','y','locked','containerId','groupIds','boundElements'])assert.deepEqual(x[k],e[k]);
    }
    assert.strictEqual(f.data.get('outside'),outside);assert.equal(f.data.get('link').startBinding,null);
    assert.deepEqual(f.data.get('link').endBinding,line.endBinding);
  }
});

test('PDF page commands yield to native pan, IME, non-canvas focus and legacy bindings on both platforms',async()=>{
  const app=[{id:'app.pdfNext',defaultBinding:'Alt+PageDown',label:'Next PDF page'},
    {id:'app.pdfPrevious',defaultBinding:'Alt+PageUp',label:'Previous PDF page'}];
  for(const mac of [false,true]){
    const f=fixture([],[],{mac,app}),target={closest:s=>s==='.excalidraw'};
    let viewer=false;
    f.K.init({canStepPdf:()=>viewer});
    const chord={target,altKey:true};
    assert.ok(!f.press('PageDown',chord).stopped);
    await f.frame();
    assert.ok(!f.press('PageDown',chord).stopped);viewer=true;
    for(const event of [{isTrusted:false},{isComposing:true},{keyCode:229},{target:{}},
      {getModifierState:()=>true},{composedPath:()=>[{matches:()=>true}]}])
      assert.ok(!f.press('PageDown',{...chord,...event}).stopped);
    assert.ok(!f.press('PageDown',{target}).stopped);
    assert.ok(!f.press('PageUp',{target,shiftKey:true}).stopped);
    assert.equal(f.press('PageDown',chord).stopped,true);
    assert.equal(f.press('PageUp',chord).stopped,true);
    assert.equal(f.K.bind('app.pdfNext','PageUp').ok,false);
    assert.equal(f.K.bind('app.pdfNext','Alt+Shift+9').ok,true);
    assert.equal(f.press('Ç',{...chord,code:'Digit9',shiftKey:true}).stopped,true);
    await f.K.flush();assert.deepEqual(f.appLog,['app.pdfNext','app.pdfPrevious','app.pdfNext']);
    assert.equal(f.log.length,0);
    const legacy=fixture([],[],{mac,app,database:{'exr.keyboard.v1':{overrides:{'focus.first':'Alt+PageUp'}}}});
    await legacy.frame();
    assert.equal(legacy.K.commands().find(r=>r.id==='app.pdfPrevious').binding,'');
    assert.equal(legacy.K.commands().find(r=>r.id==='focus.first').binding,'Alt+PageUp');
  }
});

test('consume only the matching canvas move release, not navigation, lost focus or controls',async()=>{
  for(const mac of [false,true]){
    const f=fixture([box('a')],['a'],{mac});
    assert.notEqual(f.up('ArrowRight').stopped,true);
    for(const mods of [{},{shiftKey:true},{shiftKey:true,altKey:true,[mac?'metaKey':'ctrlKey']:true}]){
      assert.equal(f.press('ArrowRight',mods).stopped,true);
      assert.notEqual(f.input('keyup',{key:'ArrowRight',code:'ArrowRight',isTrusted:false}).stopped,true);
      assert.equal(f.up('ArrowRight').stopped,true);
      assert.notEqual(f.up('ArrowRight').stopped,true);
      await f.K.flush();
    }
    f.press('ArrowLeft',{altKey:true});
    assert.notEqual(f.up('ArrowLeft').stopped,true);await f.K.flush();
    assert.equal(f.press('ArrowRight',mac?{metaKey:true,ctrlKey:true}:{ctrlKey:true,altKey:true}).stopped,true);await f.K.flush();
    assert.equal(f.up('ArrowRight').stopped,true,'native keyup must not rebind the selected new arrow');
    assert.notEqual(f.up('ArrowRight').stopped,true);
    f.press('ArrowDown');f.input('blur');
    assert.notEqual(f.up('ArrowDown').stopped,true);await f.K.flush();
    f.press('ArrowUp');
    const input=f.input('keyup',{key:'ArrowUp',code:'ArrowUp',composedPath:()=>[{matches:()=>true}]});
    assert.notEqual(input.stopped,true);await f.K.flush();
    assert.notEqual(f.up('ArrowUp').stopped,true);
  }
});


// Focused unit verification of the actual adapter transactions. Only font metrics
// and the native geometry projector are stand-ins here; the packaged Chromium
// suite v081-keyboard-nodes-browser.py also renders these as real editor objects.
function textMetrics(t){
  const original=globalThis.RevFitMetrics;
  Object.defineProperty(globalThis,'RevFitMetrics',{value:{
    wrap(label,w){const chars=Math.max(1,Math.floor(w/(label.fontSize*.5))),lines=label.originalText.split('\n').flatMap(line=>line.match(new RegExp('.{1,'+chars+'}','gu'))||['']);
      return {text:lines.join('\n'),width:Math.max(1,...lines.map(x=>[...x].length*label.fontSize*.5)),height:lines.length*label.fontSize*label.lineHeight};},
    moveBoundArrow(edge,map,caption){const c=map.get(edge.endBinding.elementId),a=map.get(edge.startBinding.elementId);
      const x=a.x+a.width,y=a.y+a.height/2,dx=c.x-x,dy=c.y+c.height/2-y;
      return {geometry:{x,y,width:Math.abs(dx),height:Math.abs(dy),points:[[0,0],[dx,dy]]},text:caption&&{x:x+dx/2,y:y+dy/2,text:caption.text,width:caption.width,height:caption.height}};}
  },configurable:true});t.after(()=>Object.defineProperty(globalThis,'RevFitMetrics',{value:original,configurable:true}));
}
const settled=()=>new Promise(resolve=>setImmediate(resolve)),profileKey='exr.keyboard.v1';
const branchKeys=[['up','ArrowUp','y',-1,'↑'],['right','ArrowRight','x',1,'→'],
  ['down','ArrowDown','y',1,'↓'],['left','ArrowLeft','x',-1,'←']];
test('platform branch keys: four default arrow-first chords select the native connector and protect its physical keyup',async()=>{
  for(const mac of [true,false])for(const pane of ['primary','secondary'])for(const [dir,key,axis,delta,glyph] of branchKeys){
    const f=fixture([box('source',380,270)],['source'],{mac,pane,tabHost:true});await settled();f.camera();
    const r=f.K.commands().find(row=>row.id==='branchArrow.'+dir);
    const expected=(mac?'Mod+Ctrl+':'Mod+Alt+')+key;
    assert.equal(r.defaultBinding,expected);assert.equal(r.binding,expected);
    assert.equal(f.K.display(r.binding),(mac?'⌘ ⌃ ':'Ctrl + Alt + ')+glyph);
    const wrong=mac?{metaKey:true,altKey:true}:{ctrlKey:true,metaKey:true};
    const inEditor={matches:selector=>selector.includes('textarea')};
    assert.notEqual(f.press(key,wrong).stopped,true,'unassigned other platform chord');
    assert.notEqual(f.up(key).stopped,true,'unhandled keydown did not reserve arrow keyup');
    const mods=mac?{metaKey:true,ctrlKey:true}:{ctrlKey:true,altKey:true};
    assert.notEqual(f.press(key,{...mods,target:inEditor,composedPath:()=>[inEditor]}).stopped,true,'native label editor owns the key');
    assert.equal(f.K.chord({key,code:key,...mods}),expected);
    const down=f.press(key,mods);assert.equal(down.stopped,true);assert.equal(down.defaultPrevented,true);
    // Modifier keys may already be up when the physical direction is released.
    const up=f.up(key);assert.equal(up.stopped,true);assert.equal(up.defaultPrevented,true);
    assert.notEqual(f.up(key).stopped,true,'release guard is one shot');
    await f.K.flush();
    const add=f.log.find(c=>c.type==='createBranch');
    assert.equal(f.log.filter(c=>c.type==='createBranch').length,1);
    const link=f.data.get(add.arrow.id),child=f.data.get(add.shape.id),source=f.data.get('source');
    assert.equal(add.selectArrow,true);assert.deepEqual(f.v.selectedElementIds,{[link.id]:true});
    assert.equal(link.type,'arrow');assert.equal(child.type,'rectangle');assert.equal(Math.sign(child[axis]-source[axis]),delta);
    assert.equal(link.startBinding.elementId,source.id);assert.equal(link.endBinding.elementId,child.id);
    assert.ok(source.boundElements.some(x=>x.id===link.id)&&child.boundElements.some(x=>x.id===link.id));
  }
});

const metaDown=(f,code='MetaLeft')=>f.press('Meta',{code,metaKey:true});
const metaUp=(f,code='MetaLeft',held=false)=>f.input('keyup',{code,key:'Meta',metaKey:held});
const arrowTap=(f,key,repeat=false)=>f.press(key,{metaKey:true,repeat});
test('platform branch keys: Mac plain Mod commits on release, non-Mac plain Mod remains immediate',async()=>{
  for(const mac of [true,false])for(const [dir,key,axis,delta] of branchKeys){
    const f=fixture([box('source',380,270)],['source'],{mac,tabHost:true});await settled();f.camera();
    assert.equal(f.K.commands().find(r=>r.id==='branch.'+dir).binding,'Mod+'+key);
    if(mac)metaDown(f);
    const down=f.press(key,mac?{metaKey:true}:{ctrlKey:true});assert.equal(down.stopped,true);
    assert.equal(f.up(key).stopped===true,mac,'staging owns only the captured arrow release');
    await f.K.flush();
    if(mac){assert.equal(f.updates.length,0);assert.deepEqual(f.v.selectedElementIds,{source:true});metaUp(f);await f.K.flush();}
    const [id]=Object.keys(f.v.selectedElementIds),child=f.data.get(id),arrow=[...f.data.values()].find(e=>e.type==='arrow');
    assert.equal(child.type,'rectangle');assert.equal(Math.sign(child[axis]-f.data.get('source')[axis]),delta);
    assert.equal(arrow.startBinding.elementId,'source');assert.equal(arrow.endBinding.elementId,id);
    assert.equal(f.updates.length,1);assert.equal(f.updates[0].captureUpdate,'IMMEDIATELY');
    assert.equal(f.log.some(c=>c.type==='createBranch'),!mac);
  }
});

function observeGhost(t){
  const previous=Object.getOwnPropertyDescriptor(globalThis,'RevGhostPreview'),rows=[],elements=()=>rows.at(-1)?.elements||[];
  Object.defineProperty(globalThis,'RevGhostPreview',{value:{install(){
    return {update(e){rows.push(structuredClone(e));},setView(){},clear(){rows.push({elements:[]});},close(){rows.push({elements:[]});}};
  }},configurable:true});
  t.after(()=>previous?Object.defineProperty(globalThis,'RevGhostPreview',previous):delete globalThis.RevGhostPreview);
  return {rows,elements};
}
function nativeDraftFixture(elements,selected=['source'],extra={}){
  return fixture(elements,selected,{mac:true,pane:'secondary',tabHost:true,captureOrder:'adapter-first',...extra});
}
test('held branch draft: mixed-axis ghosts share original source, avoid real neighbors, then commit reciprocal ownership in one history capture',async t=>{
  const ghost=observeGhost(t),source=box('source',380,270,{type:'ellipse',strokeColor:'#123456',backgroundColor:'#aaccee',strokeWidth:3.25,
    version:8,boundElements:[{type:'text',id:'caption'}],customData:{revampedNodeStyleV1:{outgoingArrowWidth:4.5}}});
  const label=box('caption',392,289,{type:'text',containerId:'source',width:74,height:21,fontSize:33,fontFamily:2});
  const obstruction=box('block',558,268,{width:124,height:62});
  const f=nativeDraftFixture([source,label,obstruction],['caption']);f.camera();await settled();
  const initial=structuredClone([...f.data.values()]);
  assert.equal(f.K.configure({defaultFillColor:'#feeadd',branchInheritFill:false,defaultWidth:112,defaultHeight:66,branchInheritSize:false}).ok,true);
  metaDown(f);arrowTap(f,'ArrowRight');arrowTap(f,'ArrowRight',true);arrowTap(f,'ArrowRight');arrowTap(f,'ArrowUp');
  await f.K.flush();
  const visible=ghost.elements(),nodes=visible.filter(x=>x.type!=='arrow'),arrows=visible.filter(x=>x.type==='arrow');
  assert.equal(visible.length,6);assert.deepEqual([...f.data.values()],initial);assert.deepEqual(f.v.selectedElementIds,{caption:true});
  assert.equal(f.updates.length,0,'No scene, selection or history mutation while Meta is held');
  assert.ok(arrows.every(a=>a.startBinding.elementId==='source'&&a.strokeWidth===4.5));
  assert.ok(nodes.every(n=>n.type==='ellipse'&&n.customData.revampedNodeStyleV1.fontSize===33&&n.strokeColor==='#123456'&&n.backgroundColor==='#feeadd'));
  assert.equal(nodes[0].x,nodes[1].x);assert.notEqual(nodes[0].y,nodes[1].y);assert.ok(nodes[2].y+nodes[2].height<source.y);
  assert.ok(nodes[0].y>=obstruction.y+obstruction.height||nodes[0].y+nodes[0].height<=obstruction.y);
  metaUp(f);await f.K.flush();
  assert.equal(ghost.elements().length,0);assert.equal(f.updates.length,1);
  assert.equal(f.updates[0].captureUpdate,'IMMEDIATELY');
  assert.deepEqual(f.v.selectedElementIds,{[nodes.at(-1).id]:true});
  assert.deepEqual(f.data.get('caption'),label);assert.deepEqual(f.data.get('block'),obstruction);
  assert.equal(f.data.get('source').version,9,'Only one source revision for all new backlinks');
  for(const [i,node] of nodes.entries()){
    const wire=arrows[i],actual=f.data.get(node.id);
    assert.equal(f.data.get(wire.id).endBinding.elementId,node.id);
    assert.deepEqual(actual.customData.revampedParentEdgeV1,{parent:'source',edge:wire.id,child:node.id});
    assert.deepEqual(f.data.get(wire.id).customData.revampedCreatedEdgeV1,actual.customData.revampedParentEdgeV1);
    assert.ok(f.data.get('source').boundElements.some(x=>x.id===wire.id));
    assert.deepEqual(actual.boundElements,[{type:'arrow',id:wire.id}]);
  }
});

test('held branch draft: releasing before initial RPC still commits once, and both Meta keys must release',async t=>{
  const ghost=observeGhost(t);
  for(const [pane,captureOrder] of [['primary','keyboard-first'],['secondary','adapter-first']]){
    const f=nativeDraftFixture([box('source',380,270)],['source'],{pane,captureOrder});f.camera();await settled();
    const old=f.ctx.RevEditor.command;let enter,release;
    const arrived=new Promise(r=>enter=r),gate=new Promise(r=>release=r);
    f.ctx.RevEditor.command=async(p,c)=>{if(c.type==='branchDraft'&&c.phase==='begin'){enter();await gate;}return old(p,c);};
    metaDown(f);metaDown(f,'MetaRight');arrowTap(f,'ArrowRight');
    await arrived;
    arrowTap(f,'ArrowRight');metaUp(f,'MetaLeft',true);
    assert.equal(f.updates.length,0);
    assert.ok(!f.log.some(c=>c.phase==='commit'));
    metaUp(f,'MetaRight');metaUp(f,'MetaLeft');release();await f.K.flush();
    assert.equal(f.updates.length,1,[pane,'exactly one batch']);
    assert.equal(f.log.filter(c=>c.type==='branchDraft'&&c.phase==='commit').length,1);
    assert.equal([...f.data.values()].filter(e=>e.type==='arrow').length,2);
    assert.equal(ghost.elements().length,0,'No stale preview if Command released before loading');
  }
});

function draftGate(){
  let open;const promise=new Promise(resolve=>open=resolve);
  return {open,promise};
}
test('held branch draft: staged Command release is already native before the ACK or the next trusted Undo input',async t=>{
  const ghost=observeGhost(t),f=nativeDraftFixture([box('source',380,270)],['source'],{history:true});f.camera();await settled();
  metaDown(f);arrowTap(f,'ArrowRight');await f.K.flush();
  assert.equal(ghost.elements().length,2);assert.equal(f.updates.length,0);
  const original=f.ctx.RevEditor.command,arrived=draftGate(),reply=draftGate();
  f.ctx.RevEditor.command=async(p,c)=>{
    if(c.type==='branchDraft'&&c.phase==='commit'){const r=await original(p,c);arrived.open();await reply.promise;return r;}
    return original(p,c);
  };
  metaUp(f);
  assert.equal(f.updates.length,1,'Native mutation and its single durable capture happened on actual Command keyup');
  assert.equal(ghost.elements().length,0);assert.equal(f.history.past.length,1);
  await arrived.promise;
  metaDown(f);const undo=f.press('z',{metaKey:true});
  assert.notEqual(undo.stopped,true,'Existing native Undo remains trusted after commit, even without our ACK');
  f.history.undo();f.camera();metaUp(f);reply.open();await f.K.flush();
  assert.deepEqual([...f.data.keys()],['source']);assert.notEqual(f.ring()?.hidden,false);
  assert.equal(f.history.future.length,1);
});
async function pendingBranchSelection(f){
  f.camera();await settled();
  metaDown(f);arrowTap(f,'ArrowRight');await f.K.flush();
  metaUp(f);
  // Exact headed Mac receipt: +2 scene elements are visible while native
  // selectedElementIds (and potentially onChange) still report the old node.
  const wire=[...f.data.values()].find(e=>e.type==='arrow'),child=wire?.endBinding?.elementId;
  assert.ok(child,'staged Command release already mutated the native elements');
  assert.equal(f.nativeIndices.length,2);
  for(const e of f.nativeIndices){
    assert.equal(e.old.index,null);assert.equal(e.version,e.old.version+1);
    assert.notEqual(e.nonce,e.old.nonce);assert.equal(f.data.get(e.id).index,e.index);
  }
  assert.deepEqual(f.v.selectedElementIds,{source:true});
  f.nativeChange();await settled();
  return child;
}
const holdFirstBranchSelection=()=>{let first=true;return update=>{
  if(first&&update.captureUpdate==='IMMEDIATELY'&&update.elements?.some(e=>e.type==='arrow')){
    first=false;return true;
  }
  return false;
};};
const normalizationDuringPublication=()=>({
  deferNative:holdFirstBranchSelection(),normalizeNativeIndices:true,publishInsideNativeWrite:true
});
function publishBranchSelection(f,id){
  f.v.selectedElementIds={[id]:true};f.nativeChange();f.camera();
}
test('held branch selection publication gap: rapid second hold waits for the real native child, then forms two history entries',async t=>{
  observeGhost(t);
  for(const [pane,captureOrder] of [['primary','keyboard-first'],['secondary','adapter-first']]){
    const f=nativeDraftFixture([box('source',380,270)],['source'],
      {pane,captureOrder,history:true,...normalizationDuringPublication()});
    const first=await pendingBranchSelection(f);
    const at=f.log.length;
    metaDown(f);arrowTap(f,'ArrowUp');metaUp(f);
    await settled();
    assert.equal(f.updates.length,1,'An admitted successor cannot use the visibly old selection');
    assert.ok(f.log.slice(at).every(c=>c.phase!=='begin'),'Do not reserve the second draft before the exact native child selection');
    publishBranchSelection(f,first);await f.K.flush();
    const wires=[...f.data.values()].filter(e=>e.type==='arrow');
    assert.deepEqual(wires.map(e=>e.startBinding.elementId),['source',first]);
    assert.deepEqual(f.v.selectedElementIds,{[wires[1].endBinding.elementId]:true});
    assert.equal(f.history.past.length,2);
    const undo=f.press('z',{metaKey:true});assert.notEqual(undo.stopped,true);f.history.undo();
    assert.equal(f.data.size,3);assert.equal(f.data.get(first).id,first);
    f.history.undo();assert.deepEqual([...f.data.keys()],['source']);
    f.history.redo();f.history.redo();assert.equal(f.data.size,5);
  }
});

test('held branch selection publication gap: clicking a different node cancels the queued hold but next genuine chord uses the new source',async t=>{
  observeGhost(t);
  const f=nativeDraftFixture([box('source',380,270),box('other',130,460)],['source'],
    {history:true,...normalizationDuringPublication()});
  const first=await pendingBranchSelection(f);
  metaDown(f);arrowTap(f,'ArrowUp');metaUp(f);await settled();
  f.input('pointerdown',{button:0,isPrimary:true,pointerType:'mouse'});
  publishBranchSelection(f,'other');await f.K.flush();
  assert.deepEqual(f.v.selectedElementIds,{other:true});
  assert.equal(f.history.past.length,1,'Already released first branch is not reverted by a newer click');
  assert.ok(f.data.has(first));
  metaDown(f);arrowTap(f,'ArrowDown');metaUp(f);await f.K.flush();
  const wires=[...f.data.values()].filter(e=>e.type==='arrow');
  assert.deepEqual(wires.map(e=>e.startBinding.elementId),['source','other']);
  assert.equal(f.history.past.length,2);
});
test('held branch selection publication gap: same-ID mutation, foreign selection, invalid history, and lease expiry never consume stale holds',async t=>{
  observeGhost(t);
  for(const change of ['source-version','child-geometry','child-version-index','other-selected','old-after-new','foreign-history','deadline','hidden']){
    const f=nativeDraftFixture([box('source',380,270),box('other',130,460)],['source'],
      {history:true,...normalizationDuringPublication()});
    const first=await pendingBranchSelection(f);
    metaDown(f);arrowTap(f,'ArrowUp');metaUp(f);await settled();
    if(change==='source-version'){
      const source=f.data.get('source');f.data.set(source.id,{...source,version:(source.version||0)+1});
    }
    if(change==='child-geometry'){
      const e=f.data.get(first);f.data.set(first,{...e,x:e.x+3});
    }
    if(change==='child-version-index'){
      const e=f.data.get(first);f.data.set(first,{...e,index:'aV',version:e.version+1,versionNonce:e.versionNonce+1});
    }
    if(change==='other-selected')f.v.selectedElementIds={other:true};
    if(change==='old-after-new'){
      publishBranchSelection(f,first);
      // The callback has observed the real new child. The earlier selection
      // must never become an acceptable pending state again.
      f.v.selectedElementIds={source:true};
    }
    if(change==='foreign-history')f.history.emit({added:{},removed:{},updated:{other:f.data.get('other')}});
    if(change==='deadline')await f.frame(751);
    if(change==='hidden'){
      f.root.ownerDocument.hidden=true;f.input('visibilitychange');
    }
    f.nativeChange();await f.K.flush();
    assert.equal(f.updates.length,1,change);
    assert.equal(f.history.past.length,1,change);
  }
});
test('held branch selection publication gap: second hold Escape drops only itself; same-ID opposite pane cannot accept a late token',async t=>{
  const ghost=observeGhost(t);
  const context={pane:'primary',history:true,...normalizationDuringPublication()};
  const left=nativeDraftFixture([box('source',380,270)],['source'],context);
  const first=await pendingBranchSelection(left);
  metaDown(left);arrowTap(left,'ArrowUp');
  assert.equal(left.press('Escape',{metaKey:true}).defaultPrevented,true);
  metaUp(left);publishBranchSelection(left,first);await left.K.flush();
  assert.equal(left.history.past.length,1);assert.equal(left.data.size,3);
  assert.deepEqual(left.v.selectedElementIds,{[first]:true});assert.equal(ghost.elements().length,0);
  const undo=left.press('z',{metaKey:true});assert.notEqual(undo.defaultPrevented,true);left.history.undo();
  assert.deepEqual([...left.data.keys()],['source']);
  const freshLeft=nativeDraftFixture([box('source',380,270)],['source'],{...context,...normalizationDuringPublication()});
  const leftChild=await pendingBranchSelection(freshLeft);
  metaDown(freshLeft);arrowTap(freshLeft,'ArrowUp');metaUp(freshLeft);
  // Same native command the shell sends when a real second pane takes over.
  assert.equal(await freshLeft.ctx.RevEditor.command('primary',{type:'cancelBranchDraft'}),true);
  const right=nativeDraftFixture([box('source',110,180)],['source'],{pane:'secondary',history:true});
  right.camera();await settled();
  metaDown(right);arrowTap(right,'ArrowDown');metaUp(right);await right.K.flush();
  publishBranchSelection(freshLeft,leftChild);await freshLeft.K.flush();
  const wires=r=>[...r.data.values()].filter(e=>e.type==='arrow');
  assert.equal(wires(freshLeft).length,1);assert.equal(wires(right).length,1);
  assert.notEqual(wires(freshLeft)[0].endBinding.elementId,wires(right)[0].endBinding.elementId);
  assert.equal(wires(right)[0].startBinding.elementId,'source');
  assert.deepEqual(right.v.selectedElementIds,{[wires(right)[0].endBinding.elementId]:true});
  assert.equal(right.history.past.length,1);assert.equal(freshLeft.history.past.length,1);
});
test('held branch selection publication gap: an immediate native Undo waits for both exact selection and the first matching durable entry',async t=>{
  observeGhost(t);
  const f=nativeDraftFixture([box('source',380,270),box('unrelated',135,460)],['source'],
    {history:true,holdIncrement:true,...normalizationDuringPublication()});
  const first=await pendingBranchSelection(f);
  metaDown(f);assert.equal(f.press('z',{metaKey:true}).defaultPrevented,true);metaUp(f);
  await settled();
  assert.equal(f.history.clicks,0);
  // The first durable increment can arrive while native appState is stale.
  f.history.emit(f.history.pending.shift());
  await settled();assert.equal(f.history.clicks,0);
  publishBranchSelection(f,first);await f.K.flush();
  assert.equal(f.history.clicks,1);
  assert.deepEqual([...f.data.keys()],['source','unrelated']);
  assert.equal(f.history.future.length,1);
});

test('held branch draft: rapid separate Command releases consult the preceding real native child, both before commit and after ACK delay',async t=>{
  observeGhost(t);
  for(const [pane,captureOrder] of [['primary','keyboard-first'],['secondary','adapter-first']])for(const when of ['before','after']){
    const f=nativeDraftFixture([box('source',380,270)],['source'],
      {pane,captureOrder,history:true,normalizeNativeIndices:true,publishInsideNativeWrite:true});f.camera();await settled();
    const original=f.ctx.RevEditor.command,arrived=draftGate(),permit=draftGate();let first=true;
    f.ctx.RevEditor.command=async(p,c)=>{
      if(c.type==='branchDraft'&&c.phase==='commit'&&first){
        first=false;
        if(when==='before'){arrived.open();await permit.promise;return original(p,c);}
        const r=await original(p,c);arrived.open();await permit.promise;return r;
      }
      return original(p,c);
    };
    metaDown(f);arrowTap(f,'ArrowRight');metaUp(f);await arrived.promise;
    assert.equal(f.updates.length,when==='before'?0:1);
    metaDown(f);arrowTap(f,'ArrowDown');metaUp(f);
    metaDown(f);arrowTap(f,'ArrowLeft');metaUp(f);
    permit.open();await f.K.flush();
    assert.deepEqual(f.updates.map(x=>x.captureUpdate),['IMMEDIATELY','IMMEDIATELY','IMMEDIATELY']);
    const wires=[...f.data.values()].filter(e=>e.type==='arrow');
    assert.equal(wires.length,3);
    assert.deepEqual(wires.map(e=>e.startBinding.elementId),['source',wires[0].endBinding.elementId,wires[1].endBinding.elementId]);
    assert.deepEqual(f.v.selectedElementIds,{[wires[2].endBinding.elementId]:true});
  }
});
test('held branch draft: fast Undo behind two releases targets only the latest durable batch and leaves its real redo',async t=>{
  observeGhost(t);
  for(const [pane,captureOrder] of [['primary','keyboard-first'],['secondary','adapter-first']]){
    const sentinel=box('older-edit',120,170,{strokeColor:'#ff6400'});
    const f=nativeDraftFixture([box('source',380,270),sentinel],['source'],{pane,captureOrder,history:true});f.camera();await settled();
    const original=f.ctx.RevEditor.command,arrived=draftGate(),delivery=draftGate();let first=true;
    f.ctx.RevEditor.command=async(p,c)=>{
      if(c.type==='branchDraft'&&c.phase==='commit'&&first){first=false;arrived.open();await delivery.promise;}
      return original(p,c);
    };
    metaDown(f);arrowTap(f,'ArrowRight');metaUp(f);await arrived.promise;
    metaDown(f);arrowTap(f,'ArrowDown');arrowTap(f,'ArrowDown');metaUp(f);
    assert.equal(f.updates.length,0);
    metaDown(f);const undo=f.press('z',{metaKey:true});
    assert.equal(undo.stopped,true,'A delayed third input must not undo unrelated existing history');
    assert.equal(f.press('z',{metaKey:true,repeat:true}).stopped,true,'An autorepeat cannot undo an older step');
    metaUp(f);delivery.open();await f.K.flush();
    assert.equal(f.history.clicks,1);assert.equal(f.history.past.length,1);assert.equal(f.history.future.length,1);
    assert.deepEqual(f.data.get(sentinel.id),sentinel);
    const [parentEdge]=[...f.data.values()].filter(e=>e.type==='arrow');
    assert.equal(parentEdge.startBinding.elementId,'source');
    assert.equal(f.data.size,4);assert.deepEqual(f.updates.map(x=>x.captureUpdate),['IMMEDIATELY','IMMEDIATELY']);
    const restored=f.history.future.at(-1).after.rows.map(e=>e.id);
    const redo=f.press('z',{metaKey:true,shiftKey:true});
    assert.notEqual(redo.defaultPrevented,true);f.history.redo();
    assert.deepEqual([...f.data.keys()],restored,'Normal native Redo restores both sibling IDs in the latest batch');
  }
});
test('held branch draft: fast Undo waits for a matching durable increment after the native commit reply without blocking unrelated history',async t=>{
  observeGhost(t);
  for(const late of ['exact','foreign-after','foreign-before','pointer']){
    const config={history:true,holdIncrement:true},f=nativeDraftFixture([box('source',380,270),box('other',150,230)],['source'],config);
    f.camera();await settled();
    const original=f.ctx.RevEditor.command,arrived=draftGate(),delivery=draftGate(),waiting=draftGate();let first=true;
    f.ctx.RevEditor.command=async(p,c)=>{
      if(c.type==='branchDraft'&&c.phase==='commit'&&first){first=false;arrived.open();await delivery.promise;}
      if(c.type==='branchDraft'&&c.phase==='undo')waiting.open();
      return original(p,c);
    };
    metaDown(f);arrowTap(f,'ArrowRight');metaUp(f);await arrived.promise;
    metaDown(f);assert.equal(f.press('z',{metaKey:true}).stopped,true);metaUp(f);delivery.open();
    await waiting.promise;
    assert.equal(f.updates.length,1);assert.equal(f.history.pending.length,1);assert.equal(f.history.clicks,0);
    if(late==='pointer'){
      f.input('pointerdown',{button:0,isPrimary:true,pointerType:'mouse'});f.v.selectedElementIds={other:true};f.camera();
    }
    const foreign=()=>f.history.emit({added:{},updated:{other:f.data.get('other')},removed:{}});
    if(late==='foreign-before'){foreign();await settled();}
    f.history.emit(f.history.pending.shift());
    if(late==='foreign-after')foreign();
    await f.K.flush();
    assert.equal(f.history.clicks,late==='exact'?1:0,late);
    assert.equal(f.data.size,late==='exact'?2:4,late);
  }
});
test('held branch draft: rapid native Redo is an inverse of the pending branch Undo, never an older redo entry',async t=>{
  observeGhost(t);
  for(const [pane,captureOrder] of [['primary','keyboard-first'],['secondary','adapter-first']]){
    const other=box('earlier-redo',115,182),f=nativeDraftFixture([box('source',380,270),other],['source'],{pane,captureOrder,history:true});
    f.camera();await settled();
    const native=f.ctx.RevEditor.command,arrived=draftGate(),hold=draftGate();let once=true;
    const before={rows:[...f.data.values()],selected:{source:true}},after={...before,rows:before.rows.map(e=>e===other?{...other,strokeColor:'#445566'}:e)};
    f.history.future.push({before,after});
    f.ctx.RevEditor.command=async(p,c)=>{
      if(once&&c.type==='branchDraft'&&c.phase==='add'){once=false;arrived.open();await hold.promise;}
      return native(p,c);
    };
    metaDown(f);arrowTap(f,'ArrowRight');await arrived.promise;metaUp(f);
    metaDown(f);assert.equal(f.press('z',{metaKey:true}).stopped,true);f.input('keyup',{code:'KeyZ',key:'z',metaKey:true});metaUp(f);
    metaDown(f);assert.equal(f.press('Z',{metaKey:true,shiftKey:true}).stopped,true);metaUp(f);
    assert.equal(f.data.get(other.id).strokeColor,undefined);
    hold.open();await f.K.flush();
    assert.equal(f.history.clicks,1);assert.equal(f.history.redoClicks,1);assert.equal(f.history.past.length,1);
    assert.equal(f.history.future.length,0);assert.equal(f.data.get(other.id).strokeColor,undefined);
    assert.equal([...f.data.values()].filter(x=>x.type==='arrow').length,1);
    assert.deepEqual(f.updates.map(u=>u.captureUpdate),['IMMEDIATELY']);
  }
});
test('held branch draft: a late undo lease never invokes native Undo after unrelated durable history or a newer real pointer',async t=>{
  observeGhost(t);
  for(const kind of ['history','pointer']){
    const f=nativeDraftFixture([box('source',380,270),box('other',110,210)],['source'],{history:true});
    f.camera();await settled();
    const original=f.ctx.RevEditor.command,arrived=draftGate(),delivery=draftGate();let pause=true;
    f.ctx.RevEditor.command=async(p,c)=>{
      if(c.type==='branchDraft'&&c.phase==='commit'&&pause){pause=false;arrived.open();await delivery.promise;}
      if(c.type==='branchDraft'&&c.phase==='undo'){
        if(kind==='history')f.history.emit({added:{},updated:{other:f.data.get('other')},removed:{}});
        else{f.input('pointerdown',{button:0,isPrimary:true,pointerType:'mouse'});f.v.selectedElementIds={other:true};f.camera();}
      }
      return original(p,c);
    };
    metaDown(f);arrowTap(f,'ArrowRight');metaUp(f);await arrived.promise;
    metaDown(f);assert.equal(f.press('z',{metaKey:true}).stopped,true);metaUp(f);
    delivery.open();await f.K.flush();
    assert.equal(f.updates.length,1,kind);assert.equal(f.history.clicks,0,kind);
    if(kind==='pointer')assert.deepEqual(f.v.selectedElementIds,{other:true});
  }
});
test('held branch draft: logical editor-pane cancellation clears its preview before any native blur or Command keyup',async t=>{
  const ghost=observeGhost(t),f=nativeDraftFixture([box('source',380,270)]);
  f.camera();await settled();metaDown(f);arrowTap(f,'ArrowRight');await f.K.flush();
  assert.equal(ghost.elements().length,2);
  assert.equal(await f.ctx.RevEditor.command('secondary',{type:'cancelBranchDraft'}),true);
  assert.equal(ghost.elements().length,0);
  metaUp(f);await f.K.flush();assert.equal(f.updates.length,0);
});

test('held branch draft: Escape, physical interruption, new selection, another pane or a new board leaves no mutation',async t=>{
  const ghost=observeGhost(t);
  for(const kind of ['escape','pointer','guarded-control','blur','wheel','visibility','new-selection','board','pane','foreign-key','pagehide']){
    const extra={pane:'primary',captureOrder:'keyboard-first',mac:true,tabHost:true};
    const f=fixture([box('source',380,270),box('other',120,250)],['source'],extra);f.camera();await settled();
    metaDown(f);arrowTap(f,'ArrowDown');await f.K.flush();
    assert.equal(ghost.elements().length,2,kind);
    if(kind==='escape'){const ev=f.press('Escape',{metaKey:true});assert.equal(ev.stopped,true);}
    if(kind==='pointer')f.input('pointerdown',{button:0,isPrimary:true,pointerType:'mouse'});
    if(kind==='guarded-control'){
      const ctl={tagName:'BUTTON',matches:x=>x.includes('button')};
      const ev=f.input('pointerdown',{target:ctl,composedPath:()=>[ctl,f.root],button:0,isPrimary:true,pointerType:'mouse'});
      assert.notEqual(ev.stopped,true);assert.notEqual(ev.defaultPrevented,true);
    }
    if(kind==='blur')f.input('blur',{target:f.nativeWindow});
    if(kind==='wheel')f.input('wheel');
    if(kind==='visibility'){f.root.ownerDocument.hidden=true;f.input('visibilitychange');}
    if(kind==='new-selection'){f.v.selectedElementIds={other:true};f.camera();}
    if(kind==='board'){f.v.sceneGeneration=1;f.camera();}
    if(kind==='pane')extra.pane='secondary';
    if(kind==='foreign-key')f.press('F24',{metaKey:true});
    if(kind==='pagehide')f.input('pagehide');
    metaUp(f);await f.K.flush();
    assert.equal(f.data.size,2,kind);assert.equal(f.updates.length,0,kind);
    assert.equal(ghost.elements().length,0,kind);
  }
});

test('held branch draft: crowded addition retains the earlier ghost; a new collision before release cancels atomically',async t=>{
  const ghost=observeGhost(t),source=box('source',380,270),wall=box('wall',-1200,-30000,{width:1505,height:60000});
  for(const external of [false,true]){
    const f=nativeDraftFixture([source,wall]);f.camera();await settled();
    metaDown(f);arrowTap(f,'ArrowRight');await f.K.flush();
    assert.equal(ghost.elements().length,2);
    arrowTap(f,'ArrowLeft');arrowTap(f,'ArrowLeft');await f.K.flush();
    assert.equal(ghost.elements().length,2);
    assert.equal(f.notices.filter(n=>n.startsWith('No clear space')).length,1);
    const child=ghost.elements().find(x=>x.type!=='arrow');
    if(external)f.data.set('late-obstruction',box('late-obstruction',child.x,child.y));
    metaUp(f);await f.K.flush();
    assert.equal(ghost.elements().length,0);
    assert.equal(f.updates.length,external?0:1);
    if(external){assert.equal(f.data.size,3);assert.match(f.notices.at(-1),/No branches were added/);}
  }
});

test('held branch draft: capacity is bounded and announced once; releases retain every one of the 32 previewed branches',async t=>{
  const ghost=observeGhost(t),f=nativeDraftFixture([box('source',380,270)]);f.camera();await settled();
  metaDown(f);
  for(let i=0;i<36;i++)arrowTap(f,'ArrowRight');
  await f.K.flush();
  assert.equal(ghost.elements().length,64);
  assert.equal(f.notices.filter(n=>n.startsWith('32 branches ready')).length,1);
  assert.equal(f.updates.length,0);metaUp(f);await f.K.flush();
  assert.equal(f.data.size,65);assert.equal(f.updates.length,1);
  assert.equal(f.updates[0].captureUpdate,'IMMEDIATELY');
});

test('held branch draft: standalone fallback, custom shortcuts and connector-focused shortcuts retain immediate behavior',async()=>{
  const absent=nativeDraftFixture([],[]);absent.camera();await settled();
  metaDown(absent);arrowTap(absent,'ArrowRight');await absent.K.flush();
  assert.equal(absent.data.size,1);assert.ok(!absent.log.some(c=>c.type==='branchDraft'));
  const f=nativeDraftFixture([box('source',380,270)]);f.camera();await settled();
  assert.equal(f.K.bind('branch.right','Mod+F9').ok,true);
  metaDown(f);assert.equal(f.press('F9',{metaKey:true}).stopped,true);await f.K.flush();
  const id=Object.keys(f.v.selectedElementIds)[0];assert.notEqual(id,'source');
  assert.ok(f.log.some(c=>c.type==='createBranch'&&!c.selectArrow));
  assert.ok(!f.log.some(c=>c.type==='branchDraft'));
  assert.equal(f.press('ArrowRight',{metaKey:true,ctrlKey:true}).stopped,true);await f.K.flush();
  assert.equal(f.log.filter(c=>c.type==='createBranch'&&c.selectArrow).length,1);
  metaUp(f);await f.K.flush();
  assert.equal(f.data.get(Object.keys(f.v.selectedElementIds)[0]).type,'arrow');
});

test('platform branch keys: Mac resets reach the new default while explicit pre-upgrade bindings, clears and imported alternates stay intact',async()=>{
  const up='branchArrow.up',down='branchArrow.down',left='branchArrow.left',right='branchArrow.right',appId='app.myShortcut';
  const original={settings:{},overrides:{[up]:'Mod+Alt+ArrowUp',[down]:'',[appId]:'Mod+Ctrl+ArrowLeft'}};
  const app=[{id:appId,label:'My shortcut',defaultBinding:''}];
  const f=fixture([box('source',380,270)],['source'],{mac:true,app,database:{[profileKey]:original},tabHost:true});await settled();f.camera();
  const row=(k,id)=>k.commands().find(r=>r.id===id);
  assert.equal(f.database[profileKey],original,'no automatic migration writes or materialized defaults');
  assert.equal(row(f.K,up).defaultBinding,'Mod+Ctrl+ArrowUp');assert.equal(row(f.K,up).binding,'Mod+Alt+ArrowUp');
  assert.equal(row(f.K,down).binding,'');assert.equal(row(f.K,left).binding,'','preserve the explicit owner of the replacement default');
  assert.equal(row(f.K,right).binding,'Mod+Ctrl+ArrowRight');
  assert.notEqual(f.press('ArrowDown',{metaKey:true,ctrlKey:true}).stopped,true,'explicitly cleared shortcut stays clear');
  assert.notEqual(f.press('ArrowUp',{metaKey:true,ctrlKey:true}).stopped,true,'old override is not remapped automatically');
  assert.equal(f.press('ArrowUp',{metaKey:true,altKey:true}).stopped,true);assert.equal(f.up('ArrowUp').stopped,true);
  await f.K.flush();assert.equal(f.log.filter(c=>c.type==='createBranch').length,1);
  assert.equal(f.press('ArrowLeft',{metaKey:true,ctrlKey:true}).stopped,true);await f.K.flush();assert.deepEqual(f.appLog,[appId]);
  const backup=f.K.validateProfile({...original,secondaryOverrides:{[right]:'Alt+Shift+F8'}});
  const restored=fixture([],[],{mac:true,app,database:{[profileKey]:backup}});await settled();
  assert.deepEqual(Array.from(row(restored.K,right).bindings),['Mod+Ctrl+ArrowRight','Alt+Shift+F8']);
  assert.equal(row(restored.K,up).binding,'Mod+Alt+ArrowUp');assert.equal(row(restored.K,down).binding,'');
  assert.equal(row(restored.K,left).binding,'');assert.equal(row(restored.K,appId).binding,'Mod+Ctrl+ArrowLeft');
  assert.equal(restored.K.reset(left,0).ok,false,'cannot reset over a previous explicit owner');
  assert.equal(restored.K.reset(up,0).ok,true);assert.equal(row(restored.K,up).binding,'Mod+Ctrl+ArrowUp');
  await restored.K.flushProfile();assert.equal(Object.hasOwn(restored.K.exportProfile().overrides,up),false);
});

test('two shortcut slots dispatch, conflict, reset independently, survive reopen and never override a managed browser key',async()=>{
  for(const mac of [true,false]){
    const f=fixture([],[],{mac,app:[{id:'app.peek',label:'Peek',defaultBinding:'F7'}]});await settled();
    const row=(k,id)=>k.commands().find(r=>r.id===id),peek=()=>row(f.K,'app.peek'),pressed=[];
    assert.equal(f.K.bind('app.peek','F8',1).conflict,'focus.part');
    assert.equal(f.K.bind('app.peek','Mod+C',1).conflict,'native.copy');
    assert.equal(f.K.bind('native.copy','F9',1).ok,false);
    assert.equal(f.K.bind('app.peek','F7',1).ok,false,'no duplicate within an action');
    assert.equal(f.K.bind('app.peek','F9',1).ok,true);assert.deepEqual(Array.from(peek().bindings),['F7','F9']);
    for(const code of ['F7','F9']){pressed.push(f.press(code).stopped);await f.K.flush();}
    assert.deepEqual(pressed,[true,true]);assert.deepEqual(f.appLog,['app.peek','app.peek']);
    assert.equal(f.K.bind('app.peek','F10',0).ok,true);await f.K.flushProfile();
    const re=fixture([],[],{mac,app:[{id:'app.peek',label:'Peek',defaultBinding:'F7'}],database:f.database});await settled();
    assert.deepEqual(Array.from(row(re.K,'app.peek').bindings),['F10','F9']);assert.equal(re.K.reset('app.peek',0).ok,true);
    assert.deepEqual(Array.from(row(re.K,'app.peek').bindings),['F7','F9']);assert.equal(re.K.reset('app.peek',1).ok,true);
    assert.deepEqual(Array.from(row(re.K,'app.peek').bindings),['F7','']);
  }
});
test('old Tab and old outgoing/incoming custom bindings take precedence without any storage migration',async()=>{
  for(const [overrides,forward,back] of [
    [{},['Tab','Alt+F'],['Shift+Tab','Alt+A']],
    [{convert:'Tab'},['','Alt+F'],['Shift+Tab','Alt+A']],
    [{'focus.forward':'F9','focus.back':''},['F9',''],['','']],
    [{'app.legacy':'Tab','focus.back':'Alt+A'},['','Alt+F'],['Alt+A','']],
    [{'app.legacy':'Alt+F'},['Tab',''],['Shift+Tab','Alt+A']],
  ]){
    const legacy={overrides,settings:{branchInheritFill:false}},f=fixture([],[],{app:[{id:'app.legacy',label:'Legacy',defaultBinding:'F10'}],database:{[profileKey]:legacy}});
    await settled();assert.equal(f.database[profileKey],legacy);const r=id=>Array.from(f.K.commands().find(r=>r.id===id).bindings);
    assert.deepEqual(r('focus.forward'),forward);assert.deepEqual(r('focus.back'),back);
    assert.equal(f.K.prefs().branchInheritFill,false);assert.equal(f.K.prefs().branchInheritStroke,false);assert.equal(f.K.prefs().branchInheritFillStyle,false);
    assert.equal(f.K.prefs().branchInheritFontSize,false);
    assert.equal(f.K.validateProfile(f.K.exportProfile()).settings.branchInheritStroke,false);
  }
});
test('profile validation rejects out-of-bounds, foreign fields, held browser chords, duplicate aliases and displaced ordinary defaults',async()=>{
  const f=fixture();await settled();const o=f.K.exportProfile();assert.equal(f.K.validateProfile(o).settings.defaultShapeType,'rectangle');
  for(const patch of [{settings:{badField:true}},{settings:{defaultFontSize:NaN}},{settings:{defaultFontFamily:202}},{settings:{defaultFillColor:'url(data:foo)'}},
    {overrides:{'unknown.action':'F9'}},{overrides:{'branch.right':'Mod+T'}},{overrides:{'branch.left':'F9'},secondaryOverrides:{'branch.up':'F9'}},
    {overrides:{'branch.right':'R'}},{secondaryOverrides:{'branch.right':'H'}},{secondaryOverrides:{'branch.right':'Mod+C'}},{unrelated:[]}])
    assert.throws(()=>f.K.validateProfile({...o,...patch}));
  assert.equal(f.K.validateProfile({...o,overrides:{'tool.rect':'','branch.right':'R'}}).overrides['branch.right'],'R');
  assert.equal(f.database[profileKey],undefined);
});
test('new Cmd+Enter always uses configured node; all independent style flags read a real source label or use the configured fallback',async()=>{
  const anchor=box('src',25,40,{type:'diamond',width:76,height:83,strokeColor:'#aabbcc',backgroundColor:'#ddeeff',fillStyle:'solid',strokeWidth:3,strokeStyle:'dashed',
    roughness:2,opacity:62,roundness:null,boundElements:[{type:'text',id:'label'}]});
  const label=box('label',25,50,{type:'text',containerId:'src',fontSize:35,fontFamily:7});
  const f=fixture([anchor,label],['src']);await settled();
  const defaults={defaultShapeType:'ellipse',defaultWidth:161,defaultHeight:91,defaultStrokeColor:'#454545',defaultFillColor:'#c0ffee',
    defaultFillStyle:'cross-hatch',defaultStrokeWidth:2.25,defaultArrowWidth:4.5,defaultStrokeStyle:'dotted',defaultRoughness:0,defaultOpacity:87,defaultFontSize:19,defaultFontFamily:2};
  assert.equal(f.K.configure(defaults).ok,true);
  const source=()=>{f.K.clearFocus();f.v.selectedElementIds={src:true};};
  await f.K.run('create.right');const plain=f.data.get(Object.keys(f.v.selectedElementIds)[0]);
  assert.deepEqual([plain.type,plain.width,plain.height,plain.strokeColor,plain.backgroundColor,plain.strokeWidth,plain.strokeStyle,plain.roughness,plain.opacity],
    ['ellipse',161,91,'#454545','#c0ffee',2.25,'dotted',0,87]);assert.equal(plain.customData.revampedNodeStyleV1.fontFamily,2);
  const options={branchInheritFill:false,branchInheritFillStyle:true,branchInheritStroke:true,branchInheritStrokeWidth:false,branchInheritSize:false,branchInheritFontSize:true,
    branchInheritFontFamily:false,branchInheritShape:true,branchInheritStrokeStyle:true,branchInheritRoughness:false,branchInheritOpacity:true};
  assert.equal(f.K.configure(options).ok,true);source();await f.K.run('branchArrow.down');const arrow=f.data.get(Object.keys(f.v.selectedElementIds)[0]),node=f.data.get(arrow.endBinding.elementId);
  assert.deepEqual([node.type,node.width,node.height,node.strokeColor,node.backgroundColor,node.strokeWidth,node.strokeStyle,node.roughness,node.opacity,node.fillStyle],
    ['diamond',161,91,'#aabbcc','#c0ffee',2.25,'dashed',0,62,'solid']);
  assert.deepEqual([node.customData.revampedNodeStyleV1.fontFamily,node.customData.revampedNodeStyleV1.fontSize,arrow.strokeWidth],[2,35,4.5]);
  await f.K.run('focus.forward');assert.deepEqual(Object.keys(f.v.selectedElementIds),[node.id]);await f.K.run('focus.back');assert.deepEqual(Object.keys(f.v.selectedElementIds),[arrow.id]);
  for(const k in options)options[k]=!options[k];f.K.configure(options);source();await f.K.run('branch.up');
  const inverse=f.data.get(Object.keys(f.v.selectedElementIds)[0]);assert.deepEqual([inverse.type,inverse.width,inverse.height,inverse.strokeColor,inverse.backgroundColor,inverse.strokeWidth,
    inverse.strokeStyle,inverse.roughness,inverse.opacity,inverse.fillStyle,inverse.customData.revampedNodeStyleV1.fontSize,inverse.customData.revampedNodeStyleV1.fontFamily],
    ['ellipse',76,83,'#454545','#ddeeff',3,'dotted',2,87,'cross-hatch',19,7]);
});
test('default focus-only modifiers and physical backquote leave controls, IME and an empty canvas untouched',async t=>{
  textMetrics(t);const f=fixture();await settled();f.camera();
  for(const [key,code,mod] of [['Tab','Tab',{}],['Tab','Tab',{shiftKey:true}],['`','Backquote',{}]])assert.notEqual(f.press(key,{code,...mod}).stopped,true);
  f.data.set('n',box('n'));f.v.selectedElementIds={n:true};f.camera();
  for(const extra of [{isComposing:true},{getModifierState:()=>true},{composedPath:()=>[{matches:()=>true}]}])assert.notEqual(f.press('`',{code:'Backquote',...extra}).stopped,true);
  assert.equal(f.press('`',{code:'Backquote'}).stopped,true);await f.K.flush();assert.equal(f.data.get('n').type,'text');
});
test('a styled node cycles through four native types with original text, shape ID, label ID and native wire/backlinks intact',async t=>{
  textMetrics(t);
  const root=box('root',8,8),n=box('n',260,4,{strokeColor:'#334455',backgroundColor:'#ffeeaa',strokeWidth:4,opacity:87,roundness:{type:3},
    groupIds:['bundle'],boundElements:[{id:'text',type:'text'},{id:'e',type:'arrow'}],customData:{userStyle:'keep'}});
  const caption=box('text',284,20,{type:'text',originalText:'space  here\nnext',text:'space\nhere\nnext',containerId:'n',fontFamily:2,fontSize:21,lineHeight:1.15,
    strokeColor:'#123123',textAlign:'right',verticalAlign:'bottom',opacity:79,link:'https://example.org/',customData:{userLabel:true}});
  const wire=box('e',110,28,{type:'arrow',startBinding:{elementId:'root'},endBinding:{elementId:'n'},points:[[0,0],[146,0]],customData:{manual:true},
    boundElements:[{type:'text',id:'edgeLabel'}]});const edgeLabel=box('edgeLabel',160,23,{type:'text',containerId:'e',fontFamily:6,fontSize:17,lineHeight:1.25,text:'relationship',originalText:'relationship'});
  root.boundElements=[{type:'arrow',id:'e'}];const f=fixture([root,n,caption,wire,edgeLabel],['n']);await settled();await f.K.run('convert');
  const text=f.data.get('n');assert.equal(text.type,'text');assert.equal(text.containerId,null);assert.equal(text.originalText,caption.originalText);assert.equal(text.strokeColor,'#123123');
  assert.equal(f.data.get('text').isDeleted,true);assert.deepEqual(text.groupIds,['bundle']);assert.equal(f.data.get('e').endBinding.elementId,'n');assert.equal(f.data.get('edgeLabel').originalText,'relationship');
  assert.equal(f.updates.length,1);assert.equal(f.updates[0].captureUpdate,'IMMEDIATELY');
  f.data.delete('text'); // emulates native export/restore, which drops tombstones
  f.data.set('n',{...text,text:'Edited in plain text',originalText:'Edited in plain text',fontSize:23});
  for(const type of ['ellipse','diamond','rectangle']){await f.K.run('convert');const node=f.data.get('n'),c=f.data.get('text');assert.equal(node.type,type);
    assert.equal(c.originalText,'Edited in plain text');assert.equal(c.fontSize,23);assert.equal(c.strokeColor,'#123123');assert.equal(node.strokeColor,'#334455');
    assert.equal(c.containerId,'n');assert.equal(c.link,'https://example.org/');assert.equal(c.customData.userLabel,true);assert.equal(node.customData.userStyle,'keep');
    assert.equal(f.data.get('e').customData.manual,true);assert.equal(f.data.get('e').endBinding.elementId,'n');assert.equal(node.boundElements.some(b=>b.type==='arrow'&&b.id==='e'),true);}
  assert.deepEqual(f.data.get('n').roundness,{type:3});assert.ok(!Object.hasOwn(f.data.get('n'),'text'));
});
test('generated incoming edge and both labels delete atomically; manually added or rebound edges and descendants survive',async()=>{
  const f=fixture([box('parent')],['parent']);await settled();await f.K.run('branchArrow.right');
  const edge=f.data.get(Object.keys(f.v.selectedElementIds)[0]),child=f.data.get(edge.endBinding.elementId);
  await f.K.run('focus.forward');await f.K.run('branch.down');const grand=f.data.get(Object.keys(f.v.selectedElementIds)[0]);
  const below=f.data.get(grand.customData.revampedParentEdgeV1.edge),manual={...edge,id:'manual',customData:{},boundElements:[]};
  for(const [node,lab] of [[child,'childCaption'],[edge,'edgeCaption']]){
    f.data.set(node.id,{...f.data.get(node.id),boundElements:[...(f.data.get(node.id).boundElements||[]),...(node===child?[{id:'manual',type:'arrow'}]:[]),{id:lab,type:'text'}]});
    f.data.set(lab,box(lab,10,10,{type:'text',containerId:node.id,originalText:lab,text:lab}));
  }
  f.data.set(manual.id,manual);const par=f.data.get('parent');f.data.set('parent',{...par,boundElements:[...par.boundElements,{type:'arrow',id:'manual'}]});
  f.K.clearFocus();f.v.selectedElementIds={[child.id]:true};f.camera();
  const count=f.updates.length;await f.K.run('native.delete');assert.equal(f.updates.length,count+1);assert.equal(f.updates.at(-1).captureUpdate,'IMMEDIATELY');
  for(const id of [edge.id,child.id,'childCaption','edgeCaption'])assert.equal(f.data.get(id).isDeleted,true);
  for(const id of ['parent','manual',grand.id,below.id])assert.equal(f.data.get(id).isDeleted,false);
  assert.equal(f.data.get('manual').endBinding,null);assert.equal(f.data.get(below.id).startBinding,null);
  assert.ok(!f.data.get('parent').boundElements.some(b=>b.id===edge.id));
});
test('delete cascade refuses a locked generated edge and does not infer ownership from an arbitrary, duplicated or rebound edge',async()=>{
  for(const how of ['rebinding','copied receipt','removed backlink','locked']){
    const f=fixture([box('root'),box('other',450,110)],['root']);await settled();await f.K.run('branch.right');
    const n=f.data.get(Object.keys(f.v.selectedElementIds)[0]),e=f.data.get(n.customData.revampedParentEdgeV1.edge);
    if(how==='locked')f.data.set(e.id,{...e,locked:true});
    if(how==='rebinding')f.data.set(e.id,{...e,startBinding:{...e.startBinding,elementId:'other'}});
    if(how==='copied receipt'){f.data.set(n.id,{...n,customData:{...n.customData,revampedParentEdgeV1:{...n.customData.revampedParentEdgeV1,child:'original'}}});}
    if(how==='removed backlink'){const r=f.data.get('root');f.data.set(r.id,{...r,boundElements:[]});}
    const before=f.updates.length;
    if(how==='locked'){await assert.rejects(f.K.run('remove'),/locked/);assert.equal(f.updates.length,before);assert.ok(!f.data.get(n.id).isDeleted);}
    else{await f.K.run('remove');assert.equal(f.data.get(e.id).isDeleted,false);assert.equal(f.data.get(n.id).isDeleted,true);}
  }
});

test('diamond fitting cannot inflate the original compact rectangle; subsequent moves remain centered and explicit container resize starts a fresh geometry cycle',async t=>{
  textMetrics(t);const words='Words that wrap into a number of lines in the diamond';
  const node=box('n',10,20,{width:100,height:42,roundness:{type:3},boundElements:[{type:'text',id:'v'}]});
  const label=box('v',10,20,{type:'text',containerId:'n',fontFamily:2,fontSize:20,lineHeight:1.15,originalText:words,text:words,textAlign:'center',verticalAlign:'middle'});
  const f=fixture([node,label],['n']);await settled();const convert=()=>f.K.run('convert');
  await convert();await convert();await convert();const diamond=f.data.get('n');assert.ok(diamond.height>42);
  f.data.set('n',{...diamond,x:diamond.x+93,y:diamond.y-72});await convert();const rect=f.data.get('n');
  assert.deepEqual([rect.x,rect.y,rect.width,rect.height],[103,-52,100,42]);
  await convert();await convert();const ellipse=f.data.get('n');f.data.set('n',{...ellipse,width:380,height:170});
  await convert();await convert();const resized=f.data.get('n');assert.ok(resized.width>=380);assert.ok(resized.height>=170);
});

function tabBoard(){
  const wire=box('edge',125,49,{type:'arrow',points:[[0,0],[105,0]],startBinding:{elementId:'a'},endBinding:{elementId:'b'}});
  return [box('a',20,20,{boundElements:[{id:'edge',type:'arrow'}]}),wire,box('b',236,20,{boundElements:[{id:'edge',type:'arrow'}]}),box('solo',500)];
}
function freeTab(e){assert.equal(e.stopped,true,'stop only the old native canvas converter');assert.notEqual(e.defaultPrevented,true,'preserve real browser focus traversal');}
function graphTab(e){assert.equal(e.stopped,true);assert.equal(e.defaultPrevented,true,'consume only for a proven live graph hop');}
test('canvas Tab and Shift+Tab yield to browser focus at isolated and terminal nodes while valid routes select native objects',async()=>{
  for(const pane of ['primary','secondary']){
    const f=fixture(tabBoard(),['solo'],{tabHost:true,pane});f.camera();await settled();
    for(const where of [{solo:true},{},{b:true}]){f.v.selectedElementIds=where;freeTab(f.press('Tab'));}
    f.v.selectedElementIds={a:true};freeTab(f.press('Tab',{shiftKey:true}));
    // Never fetch scene/nav data during the synchronous "no destination" probe.
    assert.equal(f.fullReads(),0);
    graphTab(f.press('Tab'));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{edge:true});
    graphTab(f.press('Tab'));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{b:true});
    freeTab(f.press('Tab'));
    graphTab(f.press('Tab',{shiftKey:true}));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{edge:true});
    graphTab(f.press('Tab',{shiftKey:true}));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{a:true});
    // Native mutation arrives *before* the coalesced view/change callback.
    f.data.delete('edge');freeTab(f.press('Tab'));assert.deepEqual(f.v.selectedElementIds,{a:true});
  }
});
const hopKey=(f,key,extra={})=>key==='back'?f.press('Tab',{shiftKey:true,...extra}):
  key==='a'||key==='f'?f.press(key,{altKey:true,...extra}):f.press('Tab',extra);
const captureOrders=[['primary','keyboard-first'],['secondary','adapter-first']];
function physicalHop(f,key){
  const modifier=key==='back'?'Shift':key==='a'||key==='f'?'Alt':null;
  const mods=modifier==='Shift'?{shiftKey:true}:modifier==='Alt'?{altKey:true}:{};
  if(modifier)assert.notEqual(f.press(modifier,{code:modifier+'Left',...mods}).stopped,true);
  const event=key==='F9'?f.press(key):hopKey(f,key);
  f.up(key==='a'||key==='f'?'Key'+key.toUpperCase():key==='F9'?key:'Tab');
  if(modifier)assert.notEqual(f.up(modifier+'Left').stopped,true);
  return event;
}
test('native capture graph: physical modifiers, aliases and remaps in both real listener orders',async()=>{
  for(const [pane,captureOrder] of captureOrders)for(const [start,keys,ids] of [
    ['a',['tab','tab'],['edge','b']],['b',['back','back'],['edge','a']],
    ['a',['f','tab'],['edge','b']],['b',['a','back'],['edge','a']],
    ['a',['tab','a'],['edge','a']],['b',['back','f'],['edge','b']],
    ['b',['F9','a'],['edge','a']],['a',['tab','F9'],['edge','a']],
  ]){
    const f=fixture(tabBoard(),[start],{tabHost:true,pane,captureOrder});f.camera();await settled();
    if(keys.includes('F9'))assert.equal(f.K.bind('focus.back','F9').ok,true);
    for(const key of keys)graphTab(physicalHop(f,key));
    await f.K.flush();
    assert.deepEqual(f.log.filter(c=>c.type==='select').map(c=>c.ids[0]),ids,[pane,keys]);
    assert.deepEqual(f.v.selectedElementIds,{[ids.at(-1)]:true});
    assert.ok(f.updates.every(u=>u.captureUpdate==='NEVER'&&!Object.hasOwn(u,'elements')));
  }
});

test('native capture graph: fresh pointer edges use the same real history fast or serial at incoming and outgoing forks',async()=>{
  for(const [pane,captureOrder] of captureOrders)for(const incoming of [true,false])for(const rapid of [true,false]){
    const [a,edge,b]=tabBoard(),alt=box('other-edge',100,150,{type:'arrow',points:[[0,0],[100,50]],index:'a2'});
    const c=box('other-node',280,150,{boundElements:[{type:'arrow',id:alt.id}]});edge.index='a1';
    if(!incoming){edge.startBinding={elementId:b.id};edge.endBinding={elementId:a.id};}
    alt.startBinding={elementId:incoming?c.id:b.id};alt.endBinding={elementId:incoming?b.id:c.id};
    b.boundElements.push({type:'arrow',id:alt.id});
    const f=fixture([a,edge,b,alt,c],[],{tabHost:true,pane,captureOrder});f.camera();await settled();
    f.input('pointerdown',{button:0,isPrimary:true,pointerType:'mouse'});
    f.v.selectedElementIds={edge:true};f.camera(); // actual selection result of the native pointer, no keyboard ring
    const keys=incoming?['tab','back','back','tab','tab']:['back','tab','tab','back','back'];
    for(const key of keys){graphTab(physicalHop(f,key));if(!rapid)await f.K.flush();}
    await f.K.flush();
    assert.deepEqual(f.log.filter(x=>x.type==='select').map(x=>x.ids[0]),['b','other-edge','other-node','other-edge','b'],[pane,incoming,rapid]);
    assert.deepEqual(f.v.selectedElementIds,{b:true});
    assert.deepEqual([...f.data.keys()],['a','edge','b','other-edge','other-node']);
    assert.ok(f.updates.every(u=>u.captureUpdate==='NEVER'&&!u.elements));
  }
});

test('native capture graph: actual input, scene change or different native selection invalidates outstanding proof',async()=>{
  for(const [pane,captureOrder] of captureOrders)for(const operation of ['pointer','wheel','blur','pagehide','visibility','foreign','native-shortcut','different-selection','additional-selection','board','program-command']){
    const f=fixture(tabBoard(),['a'],{tabHost:true,pane,captureOrder});f.camera();await settled();
    let entered,release,other;
    const arriving=new Promise(r=>entered=r),ready=new Promise(r=>release=r);
    const getView=f.ctx.RevEditor.getView;
    f.ctx.RevEditor.getView=async(...args)=>{entered();await ready;return getView(...args);};
    graphTab(physicalHop(f,'tab'));await arriving;
    switch(operation){
      case 'pointer': f.input('pointerdown',{button:0,isPrimary:true,pointerType:'mouse'});break;
      case 'wheel': f.input('wheel');break;
      case 'blur': f.input('blur',{target:f.nativeWindow});break;
      case 'pagehide': f.input('pagehide');break;
      case 'visibility': f.root.ownerDocument.hidden=true;f.input('visibilitychange');break;
      case 'foreign': assert.notEqual(f.press('F24').stopped,true);break;
      case 'native-shortcut': assert.notEqual(f.press('a',{ctrlKey:true}).stopped,true);break;
      case 'different-selection': f.v.selectedElementIds={solo:true};f.camera();break;
      case 'additional-selection': f.v.selectedElementIds={a:true,solo:true};f.camera();break;
      case 'board': f.v.sceneGeneration=1;f.camera();break;
      case 'program-command': other=f.K.run('focus.clear');break;
    }
    release();await other;await f.K.flush();
    assert.equal(f.log.filter(c=>c.type==='select').length,0,[pane,operation]);
  }
});

test('native capture graph: busy canvas does not leak to the upstream converter or claim browser Tab',async()=>{
  for(const [pane,captureOrder] of captureOrders)for(const [state,key] of [
    [{isResizing:true},'tab'],[{isRotating:true},'back'],[{selectedElementsAreBeingDragged:true},'tab'],
  ]){
    const f=fixture(tabBoard(),[key==='back'?'b':'a'],{tabHost:true,pane,captureOrder});f.camera();await settled();
    Object.assign(f.v,state);
    freeTab(physicalHop(f,key));
    await f.K.flush();assert.equal(f.log.filter(c=>c.type==='select').length,0);
    Object.keys(state).forEach(k=>f.v[k]=false);
    graphTab(physicalHop(f,key));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{edge:true});
  }
});

test('atomic graph commit: delayed port cannot override a later trusted pointer or Escape',async()=>{
  for(const [pane,captureOrder] of captureOrders)for(const interrupt of ['pointer','escape','wheel','blur','selection']){
    const f=fixture(tabBoard(),['a'],{tabHost:true,pane,captureOrder});f.camera();await settled();
    let entered,release;
    const held=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
    const command=f.ctx.RevEditor.command;
    f.ctx.RevEditor.command=async(p,c)=>{
      if(['select','followRoute'].includes(c.type)&&c.ids?.[0]==='edge'){entered();await gate;}
      return command(p,c);
    };
    const before=structuredClone([...f.data.values()]);
    graphTab(physicalHop(f,'tab'));await held;
    graphTab(physicalHop(f,'tab')); // pending first hop still projects through the arrow
    try{
      if(interrupt==='pointer'){f.input('pointerdown',{button:0,isPrimary:true,pointerType:'mouse'});f.v.selectedElementIds={solo:true};}
      if(interrupt==='escape'){assert.notEqual(f.press('Escape').stopped,true);f.v.selectedElementIds={};}
      if(interrupt==='wheel')f.input('wheel');
      if(interrupt==='blur')f.input('blur',{target:f.nativeWindow});
      if(interrupt==='selection')f.v.selectedElementIds={a:true,solo:true};
      f.camera();
    }finally{release();}
    const selected={...f.v.selectedElementIds};
    await f.K.flush();
    assert.deepEqual(f.v.selectedElementIds,selected,[pane,interrupt]);
    assert.deepEqual([...f.data.values()],before,'Navigation cannot change board bytes');
    assert.ok(!f.ring()||f.ring().hidden,'No stale focus ring is drawn');
  }
});

test('graph overlay ACK: newer native selection or guarded inspector use cannot revive a stale ring or edit target',async()=>{
  for(const [pane,captureOrder] of captureOrders)for(const change of ['native-clear','native-different','guarded-duplicate']){
    const f=fixture(tabBoard(),['a'],{tabHost:true,pane,captureOrder});f.camera();await settled();
    let arrived,release;
    const reached=new Promise(r=>arrived=r),gate=new Promise(r=>release=r);
    const command=f.ctx.RevEditor.command;
    f.ctx.RevEditor.command=async(p,c)=>{
      const result=await command(p,c);
      if(c.type==='followRoute'&&c.to==='edge'){assert.equal(result.committed,true);arrived();await gate;}
      return result;
    };
    const wire=f.data.get('edge'),stroke=wire.strokeColor;
    graphTab(physicalHop(f,'tab'));await reached;
    assert.deepEqual(f.v.selectedElementIds,{edge:true});assert.ok(!f.ring()||f.ring().hidden);
    const next=change==='native-clear'?{}:{solo:true};
    try{
      if(change==='guarded-duplicate'){
        const control={tagName:'BUTTON',matches:selector=>selector.includes('button')};
        const down=f.input('pointerdown',{target:control,composedPath:()=>[control,f.root],button:0,isPrimary:true,pointerType:'mouse'});
        assert.notEqual(down.stopped,true);assert.notEqual(down.defaultPrevented,true);
      }
      f.v.selectedElementIds=next;f.camera(); // native mutation only, followed by the newer view
      freeTab(physicalHop(f,'tab')); // no route from the new selection, even before ACK
    }finally {release();}
    await f.K.flush();
    assert.deepEqual(f.v.selectedElementIds,next);
    assert.ok(!f.ring()||f.ring().hidden,[pane,change,'late ACK revived a ring']);
    graphTab(f.press('o',{altKey:true}));await f.K.flush();
    assert.equal(f.data.get(wire.id).strokeColor,stroke,[pane,change,'stale wire was edited']);
    if(change!=='native-clear')assert.ok(f.data.get('solo').strokeColor,'the latest native selection receives the edit');
    else assert.equal(f.data.get('solo').strokeColor,undefined);
  }
});

test('atomic graph commit: rejected selection leaves no speculative focus for the next command',async()=>{
  for(const [pane,captureOrder] of captureOrders){
    const f=fixture(tabBoard(),['a'],{tabHost:true,pane,captureOrder});f.camera();await settled();
    const command=f.ctx.RevEditor.command;
    f.ctx.RevEditor.command=async(p,c)=>{
      if(['select','followRoute'].includes(c.type)&&c.ids?.[0]==='edge')throw Error('Interrupted before native commit.');
      return command(p,c);
    };
    const before=f.data.get('edge').strokeColor;
    graphTab(physicalHop(f,'tab'));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{a:true});
    await f.K.run('style.strokeColor');
    assert.equal(f.data.get('edge').strokeColor,before,'An uncommitted edge is not the target of a later edit.');
    assert.ok(f.data.get('a').strokeColor,'The actual selected shape receives the later edit.');
  }
});

test('rapid graph key: accepts reverse after native selection commits but before the prior Tab acknowledgement',async()=>{
  for(const pane of ['primary','secondary']){
    const f=fixture(tabBoard(),['edge'],{pane,tabHost:true});f.camera();await settled();
    let entered,released;
    const didSelect=new Promise(r=>entered=r),gate=new Promise(r=>released=r);
    const command=f.ctx.RevEditor.command;
    f.ctx.RevEditor.command=async(p,c)=>{
      const result=await command(p,c);
      if(c.type==='followRoute'&&c.ids?.[0]==='b'){entered();await gate;}
      return result;
    };
    try{
      graphTab(hopKey(f,'tab'));
      await didSelect;
      assert.deepEqual(f.v.selectedElementIds,{b:true});
      graphTab(hopKey(f,'back'));
    }finally{released();}
    await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{edge:true});
  }
});

test('rapid graph key: same and opposite directions plus aliases project from the prior queued hop',async()=>{
  for(const pane of ['primary','secondary'])
    for(const [keys,expected] of [[['tab','tab'],'b'],[['tab','back'],'a'],[['back','back'],'a'],
      [['tab','a'],'a'],[['f','back'],'a'],[['f','f'],'b'],[['a','a'],'a']]){
      const start=['back','a'].includes(keys[0])?'b':'a',f=fixture(tabBoard(),[start],{pane,tabHost:true});
      f.camera();await settled();
      // Neither hop is committed at dispatch time.
      for(const key of keys)graphTab(hopKey(f,key));
      await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{[expected]:true},keys);
    }
});

function delayedFirstGraphSelection(pane,captureOrder,start) {
  let signal, apply;
  const wrote=new Promise(r=>signal=r);
  const f=fixture(tabBoard(),[start],{tabHost:true,pane,captureOrder,deferNative(update,v){
    // Model Excalidraw's batched updateScene: a queued setState write is
    // not yet visible to getAppState, even after a Promise microtask.
    if(!update.appState?.selectedElementIds?.edge||apply)return false;
    apply=()=>Object.assign(v,update.appState);signal();return true;
  }});
  return {f,wrote,commit:()=>apply()};
}
test('projected graph hop waits for actual native selection in both listener orders and directions',async()=>{
  for(const [pane,captureOrder] of captureOrders)
    for(const [start,keys,result] of [
      ['a',['f','tab'],'b'],['b',['a','back'],'a'],['a',['tab','a'],'a'],['b',['back','f'],'b'],
    ])for(const commitBeforeNextKey of [false,true]){
      const {f,wrote,commit}=delayedFirstGraphSelection(pane,captureOrder,start);f.camera();await settled();
      graphTab(physicalHop(f,keys[0]));await wrote;
      assert.deepEqual(f.v.selectedElementIds,{[start]:true});
      assert.equal(f.log.filter(c=>c.routeCommit).length,0,'no ACK for an unpainted selection');
      if(commitBeforeNextKey)commit();
      graphTab(physicalHop(f,keys[1]));
      if(!commitBeforeNextKey)commit();
      await f.frame(16);await f.K.flush();
      assert.deepEqual(f.log.filter(c=>c.routeCommit).map(c=>c.ids[0]),['edge',result],[pane,keys,commitBeforeNextKey]);
      assert.deepEqual(f.v.selectedElementIds,{[result]:true});
      await f.frame();assert.equal(f.pendingFrames(),0,'route observation left a scheduled frame');
    }
});
test('pending native graph selection yields to unrelated controls and cancels on new input, drawing, or selection',async()=>{
  for(const [pane,captureOrder] of captureOrders)
    for(const why of ['pointer','Escape','drawing','native-selection','text-focus','topology']){
      const {f,wrote,commit}=delayedFirstGraphSelection(pane,captureOrder,'a');f.camera();await settled();
      graphTab(physicalHop(f,'f'));await wrote;graphTab(physicalHop(f,'tab'));
      const field={matches:s=>s.includes('textarea'),closest:()=>null};
      const browserTab=()=>f.press('Tab',{target:field,composedPath:()=>[field]});
      const control=browserTab(); // unrelated UI does not belong to the canvas converter
      assert.notEqual(control.stopped,true);assert.notEqual(control.defaultPrevented,true);
      if(why==='pointer')f.input('pointerdown',{button:0,isPrimary:true,pointerType:'mouse'});
      if(why==='Escape')assert.notEqual(f.press('Escape').stopped,true,'Escape stays with the native canvas');
      if(why==='drawing')f.K.clearFocus(pane);
      if(why==='text-focus')f.v.editingTextElement={id:'caption'};
      if(why==='native-selection')f.v.selectedElementIds={edge:true,solo:true}; // candidate ID plus an extra never counts
      else if(why==='topology'){f.data.get('a').boundElements=[];commit();} // cannot use a removed graph relation
      else if(why==='text-focus')commit(); // even matching selection cannot authorize a hop in an active edit
      else f.v.selectedElementIds={solo:true};
      await f.frame(16);await f.K.flush();
      assert.equal(f.log.filter(c=>c.routeCommit).length,0,[pane,why]);
      assert.notEqual(f.v.selectedElementIds.b,true,[pane,why]);
      assert.equal(f.updates.filter(u=>Object.hasOwn(u.appState||{},'selectedElementIds')).length,1,'cancellation did not replay input');
      await f.frame();assert.equal(f.pendingFrames(),0,[pane,why,'route observation leaked a frame']);
      if(why==='pointer'||why==='drawing')freeTab(physicalHop(f,'tab'));
    }
});

test('rapid graph key: held repeats do not add hops; a dangling endpoint immediately releases real browser Tab',async()=>{
  const held=fixture(tabBoard(),['a'],{tabHost:true});held.camera();await settled();
  graphTab(hopKey(held,'tab'));
  for(let n=0;n<5;n++)graphTab(hopKey(held,'tab',{repeat:true}));
  await held.K.flush();assert.deepEqual(held.v.selectedElementIds,{edge:true});
  assert.equal(held.log.filter(c=>c.type==='select').length,1);
  const es=tabBoard();es.find(e=>e.id==='edge').endBinding=null;
  const dangling=fixture(es,['a'],{tabHost:true});dangling.camera();await settled();
  graphTab(hopKey(dangling,'tab'));
  freeTab(hopKey(dangling,'tab')); // the projected arrow has no outgoing endpoint
  await dangling.K.flush();assert.deepEqual(dangling.v.selectedElementIds,{edge:true});
  freeTab(hopKey(dangling,'tab',{repeat:true}));
});

test('rapid graph key: four queued hops close a directed cycle in exactly the requested order',async()=>{
  const es=tabBoard(),a=es[0],b=es[2];
  const back=box('return-edge',125,90,{type:'arrow',points:[[0,0],[105,0]],startBinding:{elementId:'b'},endBinding:{elementId:'a'}});
  a.boundElements.push({type:'arrow',id:back.id});b.boundElements.push({type:'arrow',id:back.id});es.push(back);
  const f=fixture(es,['a'],{tabHost:true});f.camera();await settled();
  for(let n=0;n<4;n++)graphTab(hopKey(f,'tab'));
  await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{a:true});
  assert.deepEqual(f.log.filter(c=>c.type==='select').map(c=>c.ids[0]),['edge','b','return-edge','a']);
});

test('rapid graph key: preserves branch order and skips the most recently visited edge when an alternative exists',async()=>{
  const [a,wire,b,solo]=tabBoard(),c=box('c',280,200,{boundElements:[{type:'arrow',id:'alternate'}]});
  wire.index='a1';const other={...wire,id:'alternate',index:'a2',endBinding:{elementId:'c'}};
  a.boundElements.unshift({type:'arrow',id:other.id}); // inverse of native scene order
  const f=fixture([a,wire,b,c,other,solo],['a'],{tabHost:true});f.camera();await settled();
  for(const key of ['tab','back','tab','tab'])graphTab(hopKey(f,key));
  await f.K.flush();assert.deepEqual(f.log.filter(c=>c.type==='select').map(c=>c.ids[0]),['edge','a','alternate','c']);
});

test('rapid graph key: literal Tab and Shift+Tab use the actual post-Escape canvas, not stale editing state',async()=>{
  for(const pane of ['primary','secondary'])for(const [key,start] of [['tab','a'],['back','b']]){
    const f=fixture(tabBoard(),[start],{pane,tabHost:true});await settled();
    f.v.editing=true;f.v.editingTextElement={type:'text',id:'qa-caption'};f.camera();
    const textarea={matches:s=>s.includes('textarea'),closest:()=>f.root};
    assert.notEqual(hopKey(f,key,{target:textarea,composedPath:()=>[textarea,f.root]}).stopped,true);
    assert.notEqual(hopKey(f,key).stopped,true,'an open native editor is not a canvas route');
    assert.notEqual(f.press('Escape',{target:textarea,composedPath:()=>[textarea,f.root]}).stopped,true);
    f.v.editing=false;f.v.editingTextElement=null; // no delivery of the new coalesced view yet
    f.v.selectedElementIds={solo:true};freeTab(hopKey(f,key));
    f.v.selectedElementIds={[start]:true};graphTab(hopKey(f,key));
    await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{edge:true});
  }
});

test('rapid graph key: native text, point and modal editors own the keys even before the cached view reports the edit',async()=>{
  for(const props of [{editingTextElement:{id:'caption'}},{selectedLinearElement:{isEditing:true}},{openDialog:'test'}]){
    const f=fixture(tabBoard(),['a'],{tabHost:true});f.camera();await settled();
    Object.assign(f.v,props); // native edit started, without an updated view
    for(const key of ['tab','back','a','f']){
      const event=hopKey(f,key);
      assert.notEqual(event.stopped,true,key);assert.notEqual(event.defaultPrevented,true,key);
    }
    await f.K.flush();assert.equal(f.log.length,0);
  }
});

test('rapid graph key: an explicit arrow focus ring is the source, independent of the native selection',async()=>{
  for(const pane of ['primary','secondary']){
    const [a,edge,b,solo]=tabBoard();
    const f=fixture([edge,a,b,solo],['solo'],{tabHost:true,pane});f.camera();await settled();
    await f.K.run('focus.first');assert.deepEqual(f.v.selectedElementIds,{solo:true});assert.equal(f.ring().hidden,false);
    graphTab(hopKey(f,'tab'));graphTab(hopKey(f,'back'));
    await f.K.flush();assert.deepEqual(f.log.filter(c=>c.type==='select').map(c=>c.ids[0]),['b','edge']);
    graphTab(hopKey(f,'back'));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{a:true});
  }
});

test('rapid graph key: a native topology change cannot redirect a queued shortcut to a different edge',async()=>{
  const f=fixture(tabBoard(),['a'],{tabHost:true});f.camera();await settled();
  let entered,release;
  const arriving=new Promise(r=>entered=r),ready=new Promise(r=>release=r);
  const getView=f.ctx.RevEditor.getView;
  f.ctx.RevEditor.getView=async(...args)=>{entered();await ready;return getView(...args);};
  graphTab(hopKey(f,'tab'));await arriving;
  const edge=f.data.get('edge'),a=f.data.get('a');
  f.data.delete(edge.id);f.data.set('replacement',{...edge,id:'replacement'});a.boundElements[0].id='replacement';
  release();await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{a:true});
  assert.equal(f.log.filter(c=>c.type==='select').length,0);
  graphTab(hopKey(f,'tab'));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{replacement:true});
});

test('rapid graph key: native Escape cancels projected hops and immediately returns real browser Tab to normal traversal',async()=>{
  const f=fixture(tabBoard(),['a'],{tabHost:true,pane:'secondary'});f.camera();await settled();
  let entered,release;
  const arriving=new Promise(r=>entered=r),ready=new Promise(r=>release=r);
  const getView=f.ctx.RevEditor.getView;
  f.ctx.RevEditor.getView=async(...args)=>{entered();await ready;return getView(...args);};
  graphTab(hopKey(f,'tab'));await arriving;graphTab(hopKey(f,'tab'));
  const esc=f.press('Escape');assert.notEqual(esc.stopped,true);
  f.v.selectedElementIds={};freeTab(hopKey(f,'back'));
  release();await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{});
  assert.equal(f.log.filter(c=>c.type==='select').length,0);
});

test('rapid graph key: Escape while a committed hop still awaits acknowledgement cancels later hops and erases its ring',async()=>{
  const f=fixture(tabBoard(),['a'],{tabHost:true});f.camera();await settled();
  let entered,release;
  const committed=new Promise(r=>entered=r),ready=new Promise(r=>release=r);
  const command=f.ctx.RevEditor.command;
  f.ctx.RevEditor.command=async(p,c)=>{
    const result=await command(p,c);
    if(c.type==='followRoute'){entered();await ready;}
    return result;
  };
  try{
    graphTab(hopKey(f,'tab'));await committed;
    assert.deepEqual(f.v.selectedElementIds,{edge:true});graphTab(hopKey(f,'tab'));
    f.v.editing=true;f.camera(); // deliberately stale: actual editor is not editing
    const esc=f.press('Escape');assert.notEqual(esc.stopped,true);
    f.v.selectedElementIds={};freeTab(hopKey(f,'back'));
  }finally{release();}
  await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{});
  assert.equal(f.log.filter(c=>c.type==='select').length,1);assert.ok(!f.ring()||f.ring().hidden);
});

test('Escape clears badge/ring and never steals native deselection or the next immediate Tab; native controls keep their own keys',async t=>{
  textMetrics(t);
  for(const pane of ['primary','secondary']){
    const f=fixture(tabBoard(),['a'],{tabHost:true,pane});f.camera();await settled();
    await f.K.run('focus.first');assert.equal(f.ring().hidden,false);
    await f.K.run('convert');assert.equal(f.data.get('a').type,'text');assert.equal(f.ring().hidden,false);
    const escape=f.press('Escape');assert.notEqual(escape.defaultPrevented,true);assert.notEqual(escape.stopped,true);assert.equal(f.ring().hidden,true);
    f.v.selectedElementIds={}; // genuine native Escape action; do not notify the keyboard yet
    freeTab(f.press('Tab'));freeTab(f.press('Tab',{shiftKey:true}));
    await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{});
    f.v.selectedElementIds={b:true};f.camera();await f.K.run('focus.back');assert.equal(f.ring().hidden,false);
    for(const extra of [{isComposing:true},{composedPath:()=>[{matches:()=>true}]}])for(const key of ['Tab','Escape']){
      const ev=f.press(key,extra);assert.notEqual(ev.stopped,true);assert.notEqual(ev.defaultPrevented,true);
      assert.equal(f.ring().hidden,false);
    }
    f.v.editing=true;f.v.editingTextElement={id:'typing'};f.camera();
    assert.notEqual(f.press('Escape').stopped,true);assert.equal(f.ring().hidden,false);
    f.v.editing=false;f.v.editingTextElement=null;f.camera();
    assert.equal(f.K.bind('native.escape','F9').ok,true);
    assert.equal(f.K.bind('focus.clear','Escape').ok,true);graphTab(f.press('Escape'));await f.K.flush();
    assert.equal(f.ring().hidden,true);assert.deepEqual(f.v.selectedElementIds,{edge:true},'custom Escape does not deselect native elements');
    assert.equal(f.K.bind('focus.clear','').ok,true);
    assert.equal(f.K.bind('focus.forward','F10').ok,true);freeTab(f.press('Tab'));
    graphTab(f.press('F10'));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{b:true});
    const alternate=f.press('a',{altKey:true});assert.equal(alternate.defaultPrevented,true);await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{edge:true});
  }
});
test('alternate graph follow can act after native text submit before the editing view updates',async()=>{
  for(const pane of ['primary','secondary'])for(const [key,anchor,id] of [['a','b','focus.back'],['f','a','focus.forward']]){
    for(const remap of [false,true]){
      const f=fixture(tabBoard(),[anchor],{tabHost:true,pane});await settled();
      if(remap)assert.equal(f.K.bind(id,'F10',1).ok,true);
      const opts=remap?{}:{altKey:true},press=(extra={})=>f.press(remap?'F10':key,{...opts,...extra});
      f.v.editing=true;f.v.editingTextElement={id:'label',type:'text'};f.camera();
      const textarea={matches:s=>s.includes('textarea'),closest:()=>f.root};
      assert.notEqual(press({target:textarea,composedPath:()=>[textarea,f.root]}).defaultPrevented,true);
      assert.notEqual(press().defaultPrevented,true,'an actual edit is not a live route even with canvas focus');
      f.v.editing=false;f.v.editingTextElement=null; // Escape committed; no camera() notification yet
      const toolbar={matches:s=>s.includes('button'),closest:()=>f.root};
      assert.notEqual(press({target:toolbar,composedPath:()=>[toolbar,f.root]}).defaultPrevented,true);
      assert.notEqual(press({target:{closest:()=>null}}).defaultPrevented,true);
      assert.notEqual(f.press('Enter',{ctrlKey:true}).defaultPrevented,true,'do not relax editing guards for other chords');
      f.v.selectedLinearElement={isEditing:true};
      assert.notEqual(press().defaultPrevented,true,'the live point editor retains its keys');
      f.v.selectedLinearElement=null;
      f.v.selectedElementIds={solo:true};
      assert.notEqual(press().defaultPrevented,true,'no live route must not be swallowed');
      f.v.selectedElementIds={[anchor]:true};
      assert.equal(press().defaultPrevented,true,'consume a rechecked non-Tab route');
      await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{edge:true});
    }
  }
});
test('native deselection dismisses a stale tracked ring, while an explicit ring and intentional keyboard marks remain navigable',async()=>{
  const f=fixture(tabBoard(),[],{tabHost:true});f.camera();await settled();
  await f.K.run('focus.first');assert.equal(f.ring().hidden,false);graphTab(f.press('Tab'));
  await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{edge:true});f.camera();
  f.v.selectedElementIds={}; // terminal native deselect *before* its view signal
  freeTab(f.press('Tab'));f.camera();assert.equal(f.ring().hidden,true);
  await f.K.run('focus.first');await f.K.run('mark.toggle');assert.deepEqual(f.v.selectedElementIds,{a:true});
  graphTab(f.press('Tab'));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{a:true},'do not overwrite explicit marks');
  graphTab(f.press('Tab'));await f.K.flush();assert.deepEqual(f.v.selectedElementIds,{a:true},'follow from the focused arrow despite marks elsewhere');
  freeTab(f.press('Tab'));
  const g=fixture(tabBoard(),[],{tabHost:true});g.camera();await settled();
  await g.K.run('focus.first');await g.K.run('mark.toggle');g.camera();
  await g.K.run('mark.toggle');g.camera();assert.equal(g.ring().hidden,false);
  graphTab(g.press('Tab'));await g.K.flush();assert.deepEqual(g.v.selectedElementIds,{edge:true});
});
test('a delayed native deselection cannot eat a newly queued keyboard-only focus after a canvas click',async()=>{
  for(const activeTool of ['lasso','selection'])for(const delivery of ['before-key','after-queued-key','after-focus']){
    const f=fixture(tabBoard(),['a'],{tabHost:true,observe:true,view:{activeTool}});await settled();f.camera();
    f.input('pointerdown',{target:f.root});
    f.v.selectedElementIds={}; // native click committed; the bridge notification can wait one frame
    if(delivery==='before-key')f.camera();
    const key=f.press('Enter',{altKey:true});assert.equal(key.stopped,true);
    if(delivery==='after-queued-key')f.camera();
    await f.K.flush();
    if(delivery==='after-focus')f.camera();
    assert.ok(f.log.some(c=>c.type==='focus'),[activeTool,delivery]);
    assert.equal(f.ring()?.hidden,false,[activeTool,delivery]);
    assert.deepEqual(f.v.selectedElementIds,{},'keyboard-only focus is not a native selection');
    f.press('Escape');f.camera();assert.equal(f.ring()?.hidden,true,'Escape still clears the explicit focus');
  }
});
test('native inspector trash is scoped to translated/known Actions controls and deletes only the actual owned arrow in the same undo entry',async()=>{
  for(const ui of ['desktop','compact']){
    const f=fixture([box('a')],['a'],{tabHost:true});await settled();await f.K.run('branch.right');
    const owned=[...f.data.values()].find(e=>e.type==='arrow'),child=f.data.get(owned.endBinding.elementId),manual={...owned,id:'manual',customData:{}};
    f.data.set(manual.id,manual);f.data.set(child.id,{...child,boundElements:[...child.boundElements,{id:manual.id,type:'arrow'}]});
    let target;
    const click=({label='Delete',registered=true,icon=false,isTrusted=true,disabled=false}={})=>{
      const button={disabled,matches:()=>registered,getAttribute:()=>label,querySelector:()=>icon?{}:null};
      target={closest:s=>s==='button.ToolIcon_type_button'?button:null};
      const ev={type:'click',target,isTrusted,preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;}};
      f.root.dispatchEvent(ev);return ev;
    };
    const n=f.updates.length;
    for(const negative of [{registered:false},{label:'Undo'},{isTrusted:false},{disabled:true}])assert.notEqual(click(negative).stopped,true);
    assert.equal(f.updates.length,n);
    const evt=ui==='desktop'?click():click({label:'Eliminar',icon:true});
    assert.equal(evt.defaultPrevented,true);
    assert.deepEqual(f.updates.slice(n).map(u=>u.captureUpdate),['IMMEDIATELY']);
    assert.equal(f.data.get(child.id).isDeleted,true);assert.equal(f.data.get(owned.id).isDeleted,true);
    assert.equal(f.data.get(manual.id).isDeleted,false);assert.equal(f.data.get(manual.id).endBinding,null);
    assert.equal(f.data.get('a').isDeleted,false);
  }
});

test('standalone text branch lanes, gaps, collision checks and connector endpoints use actual native text dimensions at every font size',async()=>{
  const width=100,nativeSize=(font,family)=>font*(family===2?1.15:1.25),near=(a,b)=>Math.abs(a-b)<1e-8;
  const touches=(n,b)=>n.x+n.width>b.x+2&&n.x<b.x+b.width-2&&n.y+n.height>b.y+2&&n.y<b.y+b.height-2;
  for(const family of [2,5])for(const fontSize of [20,60,80,100,140,256])for(const direction of ['right','left','down','up']){
    const anchor=box('parent',260,320,{width:114,height:64}),h=nativeSize(fontSize,family),horizontal=['left','right'].includes(direction);
    const bx=direction==='right'?anchor.x+anchor.width+70:direction==='left'?anchor.x-width-70:anchor.x+(anchor.width-width)/2;
    const by=direction==='down'?anchor.y+anchor.height+70:direction==='up'?anchor.y-h-70:anchor.y+(anchor.height-h)/2;
    for(const constrained of [false,true]){
      // Put the blocker just inside the text's trailing edge. At large font
      // sizes it is outside the old hypothetical 80px rectangle.
      const obstacle=box('blocker',bx+width-14,by+h-13,{width:18,height:18});
      const f=fixture(constrained?[anchor,obstacle]:[anchor],['parent']);
      await settled();assert.ok(f.K.configure({defaultShapeType:'text',defaultWidth:width,defaultHeight:80,defaultFontSize:fontSize,
        defaultFontFamily:family,branchInheritSize:false,branchInheritShape:false,branchInheritFontSize:false,branchInheritFontFamily:false}).ok);
      for(const [i,action] of ['branch','branchArrow','branch'].entries()){
        f.K.clearFocus();f.v.selectedElementIds={parent:true};
        assert.equal(await f.K.run(action+'.'+direction),true,[family,fontSize,direction,constrained,i]);
        const {shape,arrow}=f.log.filter(c=>c.type==='createBranch').at(-1);
        const row=i+(constrained?1:0);
        assert.ok(near(shape.x,bx+(horizontal?0:row*(width+36)))&&near(shape.y,by+(horizontal?row*(h+36):0)),
          [family,fontSize,direction,constrained,i,shape]);
        assert.equal(shape.width,width);assert.ok(near(shape.height,h));assert.equal(shape.type,'text');assert.equal(shape.autoResize,false);
        assert.equal(arrow.startBinding.elementId,'parent');assert.equal(arrow.endBinding.elementId,shape.id);
        assert.ok(arrow.points.flat().every(Number.isFinite));assert.ok(!constrained||!touches(shape,obstacle));
        for(const s of f.data.values())if(s.type==='text'&&s.id!==shape.id)assert.ok(!touches(shape,s));
        assert.deepEqual(Object.keys(f.v.selectedElementIds),[action==='branchArrow'?arrow.id:shape.id]);
      }
    }
  }
});

// Actual native adapter transactions using the same owner types as the canvas.
// The installed Mac suite separately measures rendered geometry and native undo.
for(const [kind,picked] of [['text','source'],['image','source'],['embeddable','source'],['rectangle','caption']]){
  test(`held branches resolve ${kind} anchor through ${picked} and delete only the last generated pair`,async t=>{
    const source=box('source',380,270,{type:kind,width:112,height:76,angle:.2,backgroundColor:'#c1d1d5'});
    if(kind==='text')Object.assign(source,{text:'Grove',originalText:'Grove',containerId:null,fontSize:20,fontFamily:2,lineHeight:1.15,textAlign:'left',verticalAlign:'top'});
    if(kind==='image')Object.assign(source,{fileId:'test-only',status:'saved',scale:[1,1]});
    const caption=box('caption',400,292,{type:'text',text:'Bound label',originalText:'Bound label',containerId:'source',fontSize:18,fontFamily:2,lineHeight:1.15});
    const content=picked==='caption'?[{...source,boundElements:[{type:'text',id:'caption'}]},caption]:[source];
    const ghost=observeGhost(t),f=nativeDraftFixture(content,[picked],{pane:'primary',captureOrder:'keyboard-first'});f.camera();await settled();
    metaDown(f);arrowTap(f,'ArrowRight');f.up('ArrowRight');arrowTap(f,'ArrowUp');f.up('ArrowUp');await f.K.flush();
    assert.equal(f.updates.length,0);assert.equal(ghost.elements().length,4);
    const children=ghost.elements().filter(x=>x.type!=='arrow'),edges=ghost.elements().filter(x=>x.type==='arrow');
    metaUp(f);await f.K.flush();assert.deepEqual(f.updates.map(x=>x.captureUpdate),['IMMEDIATELY']);
    assert.ok(edges.every(e=>f.data.get(e.id).startBinding.elementId==='source'));
    const [earlier,last]=children,own=edges.find(e=>e.endBinding.elementId===last.id),keep=edges.find(e=>e.endBinding.elementId===earlier.id);
    await f.K.run('remove');
    assert.equal(f.data.get(last.id).isDeleted,true);assert.equal(f.data.get(own.id).isDeleted,true);
    assert.equal(f.data.get(earlier.id).isDeleted,false);assert.equal(f.data.get(keep.id).isDeleted,false);
    const expected=picked==='caption'?[{type:'text',id:'caption'},{type:'arrow',id:keep.id}]:[{type:'arrow',id:keep.id}];
    assert.deepEqual(f.data.get('source').boundElements,expected);
  });
}
