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
  let now=0,seq=0,onView=null,onChange=null,ring=null,fullReads=0;
  const raf=new Map(),listeners=new Map(),log=[],notices=[],database=extra.database||{},appLog=[];
  const root={focus(){},dispatchEvent(e){input(e.type,e);return true;},matches:()=>false},fakeNode=()=>({style:{},setAttribute(){},dataset:{},remove(){},focus(){},matches:()=>false});
  const canvasDocument={body:{append(el){if('exrKeyboardFocus' in el.dataset)ring=el;}},activeElement:root,querySelector(s){if(s==='.excalidraw, [data-exr-editor], canvas'||s==='.excalidraw, [data-exr-editor]')return root;return null;},addEventListener(){},removeEventListener(){},createElement:fakeNode};
  const v={cameraToken:null,sceneGeneration:0,scrollX:0,scrollY:0,zoom:1,width:900,height:600,offsetLeft:0,offsetTop:0,selectedElementIds:Object.fromEntries(selected.map(id=>[id,true])),...extra.view};
  const data=new Map(elements.map(e=>[e.id,e])),changes=new Set(),updates=[];
  const editor={getView:async()=>({...v}),getElements:async()=>{fullReads++;return [...data.values()].filter(x=>!x.isDeleted);},
    getScene:async()=>({elements:[...data.values()],files:{}}),onView(fn){onView=fn;return ()=>{onView=null;};},
    async command(p,c){log.push(structuredClone(c));if(c.type==='connectMarks'||c.type==='createBranch'||c.type==='remove'||c.type==='cycleFill'){
      const adapter=RevEditorCore.adapter({getAppState:()=>v,getSceneElements:()=>[...data.values()],getFiles:()=>({}),onChange(){},addFiles(){},updateScene(u){updates.push(u);for(const e of u.elements||[])data.set(e.id,e);Object.assign(v,u.appState);}}, {querySelector:()=>null},()=>{});
      return adapter.command(c);}
      if(c.type==='focusGeometry'){const e=data.get(c.id);return e&&!e.isDeleted?{x:e.x,y:e.y,width:e.width,height:e.height,angle:e.angle||0}:null;}if(c.type==='scaleText'){
      const q=ctx.RevEditorScale.plan([...data.values()],c.ids,c,()=>{throw Error('unexpected text metrics in unlabelled fixture');});
      for(const [id,patch] of q.patches)data.set(id,{...data.get(id),...patch});return q.result;}
      if(c.type==='patch'||c.type==='legacyScale')for(const e of c.elements)data.set(e.id,e);
      if(c.type==='select'||c.selectedIds)v.selectedElementIds=Object.fromEntries((c.ids||c.selectedIds).map(id=>[id,true]));
      if(c.type==='translate'&&(c.dx||c.dy))for(const id of c.ids){const e=data.get(id);if(e)data.set(id,{...e,x:e.x+c.dx,y:e.y+c.dy});}
      if(c.type==='viewport')Object.assign(v,c);onView?.({pane:p,view:{...v}});return true;}};
  if(extra.observe)editor.onChange=fn=>{onChange=fn;return()=>{onChange=null;};};
  const ctx=createContext({structuredClone,crypto:webcrypto,Map,Set,navigator:{platform:extra.mac?'MacIntel':'Linux x86_64'},RevEditor:editor,
    performance:{now:()=>now},document:canvasDocument,setTimeout,clearTimeout,console,Promise,
    CustomEvent:class{constructor(type){this.type=type;}},KeyboardEvent:class{constructor(type,opt){Object.assign(this,opt,{type,isTrusted:false});}},
    addEventListener(k,f){if(!listeners.has(k))listeners.set(k,[]);listeners.get(k).push(f);},removeEventListener(){},dispatchEvent(){},
    requestAnimationFrame(f){const id=++seq;raf.set(id,f);return id;},cancelAnimationFrame(id){raf.delete(id);},matchMedia:()=>({matches:false}),
    chrome:{storage:{local:{get:async k=>({[k]:database[k]}),set:async r=>{for(const [k,n] of Object.entries(r)){const oldValue=database[k];database[k]=structuredClone(n);for(const h of changes)h({[k]:{oldValue,newValue:n}},'local');}}},
      onChanged:{addListener:f=>changes.add(f),removeListener:f=>changes.delete(f)}}}});
  ctx.parent=ctx;for(const src of scaleCode)runInContext(src,ctx);runInContext(code,ctx);const K=ctx.RevKeyboard;
  K.init({getPane:()=> 'primary',isActive:()=>true,notify:m=>notices.push(m),onAppCommand:i=>appLog.push(i),appCommands:extra.app||[]});
  function input(type,extra){
    const e={key:'',code:'',isTrusted:true,getModifierState:()=>false,composedPath:()=>[root],preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;},...extra};
    for(const l of listeners.get(type)||[])l(e);return e;
  }
  function press(key,opts={}){const e=input('keydown',{key,code:key.length===1?'Key'+key.toUpperCase():key,...opts});return e;}
  function up(key){return input('keyup',{code:key,key});}
  async function frame(ms=16){now+=ms;const f=[...raf.values()];raf.clear();for(const cb of f)cb(now);await new Promise(r=>setImmediate(r));}
  return {K,ctx,v,data,log,updates,notices,press,up,frame,appLog,root,database,input,ring:()=>ring,fullReads:()=>fullReads,sceneChange:()=>onChange?.('primary'),camera:()=>onView?.({pane:'primary',view:{...v}})};
}
test('public command inventory and recorded Blankpaper keys, including ten styles',()=>{
  const {K}=fixture(),a=K.commands(),find=id=>a.find(x=>x.id===id)?.binding;
  assert.ok(a.length>=135);assert.equal(new Set(a.map(x=>x.id)).size,a.length);
  for(const [id,k] of [['tool.sticky','N'],['tool.text.alternate','8'],['native.theme','Mod+Alt+T'],['mark.toggle','Alt+M'],['mark.mode','Alt+Shift+M'],['focus.back','Alt+A'],['focus.islandNext','Alt+G'],['focus.part','F8'],['style.strokeColor','Alt+O'],['scaleUp','Alt+E'],['scaleDown','Alt+C'],['grow','Alt+]'],['shrink','Alt+['],['create.right','Mod+Enter'],['branch.up','Mod+ArrowUp'],['walk.left','Alt+ArrowLeft'],['components.insert','/'],['coarse.right','Shift+ArrowRight'],['fine.up','Mod+Alt+Shift+ArrowUp']])assert.equal(find(id),k,id);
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
test('type cycles, styling, grow/shrink and reciprocal connector bounds remain valid',async()=>{
  const a=box('a'),f=fixture([a],['a']);await f.K.run('convert');assert.equal(f.data.get('a').type,'rectangle');await f.K.run('convert');assert.equal(f.data.get('a').type,'diamond');
  await f.K.run('convert');assert.equal(f.data.get('a').type,'ellipse');await f.K.run('style.strokeColor');assert.ok(f.data.get('a').strokeColor);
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
    const f=fixture([box('a')],['a']);assert.equal(f.K.configure({fineStep:.7,coarseStep:8,resizeStep:45}).ok,true);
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

test('v0.6 independent branch fill and size, physical gap and camera follow',async()=>{
  for(const fill of [true,false])for(const size of [true,false])for(const direction of ['left','right','up','down']){
    const a=box('anchor',260,225,{width:69,height:33,backgroundColor:'#df540f',fillStyle:'solid',strokeColor:'#ad0885'});
    const f=fixture([a],['anchor']);await new Promise(r=>setImmediate(r));
    assert.equal(f.K.configure({branchInheritFill:fill,branchInheritSize:size,followNewShapes:true}).ok,true);
    await f.K.run('branch.'+direction);const n=f.log.find(e=>e.type==='createBranch').shape;
    assert.deepEqual([n.width,n.height],size?[69,33]:[180,80]);
    assert.deepEqual([n.backgroundColor,n.strokeColor],fill?['#df540f','#ad0885']:['transparent','#1b1b1f']);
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
    f.press('ArrowDown');f.input('blur');
    assert.notEqual(f.up('ArrowDown').stopped,true);await f.K.flush();
    f.press('ArrowUp');
    const input=f.input('keyup',{key:'ArrowUp',code:'ArrowUp',composedPath:()=>[{matches:()=>true}]});
    assert.notEqual(input.stopped,true);await f.K.flush();
    assert.notEqual(f.up('ArrowUp').stopped,true);
  }
});
