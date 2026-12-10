import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
const code=await readFile(new URL('../extension/keyboard.js',import.meta.url),'utf8');
const scaleCode=await Promise.all(['editor-fit.js','editor-scale.js'].map(n=>readFile(new URL('../extension/'+n,import.meta.url),'utf8')));
const box=(id,x=20,y=20,extra={})=>({id,type:'rectangle',x,y,width:100,height:60,boundElements:[],groupIds:[],isDeleted:false,locked:false,...extra});
function fixture(elements=[],selected=[], extra={}){
  let now=0,seq=0,onView=null;
  const raf=new Map(),listeners=new Map(),log=[],notices=[],database=extra.database||{},appLog=[];
  const root={focus(){},dispatchEvent(e){input(e.type,e);return true;},matches:()=>false},fakeNode=()=>({style:{},setAttribute(){},dataset:{},remove(){},focus(){},matches:()=>false});
  const canvasDocument={body:{append(){}},activeElement:root,querySelector(s){if(s==='.excalidraw, [data-exr-editor], canvas'||s==='.excalidraw, [data-exr-editor]')return root;return null;},addEventListener(){},removeEventListener(){},createElement:fakeNode};
  const v={scrollX:0,scrollY:0,zoom:1,width:900,height:600,offsetLeft:0,offsetTop:0,selectedElementIds:Object.fromEntries(selected.map(id=>[id,true])),...extra.view};
  const data=new Map(elements.map(e=>[e.id,e])),changes=new Set();
  const editor={getView:async()=>({...v}),getElements:async()=>[...data.values()].filter(x=>!x.isDeleted),
    getScene:async()=>({elements:[...data.values()],files:{}}),onView(fn){onView=fn;return ()=>{onView=null;};},
    async command(p,c){log.push(structuredClone(c));if(c.type==='scaleText'){
      const q=ctx.RevEditorScale.plan([...data.values()],c.ids,c,()=>{throw Error('unexpected text metrics in unlabelled fixture');});
      for(const [id,patch] of q.patches)data.set(id,{...data.get(id),...patch});return q.result;}
      if(c.type==='patch'||c.type==='legacyScale')for(const e of c.elements)data.set(e.id,e);
      if(c.type==='select'||c.selectedIds)v.selectedElementIds=Object.fromEntries((c.ids||c.selectedIds).map(id=>[id,true]));
      if(c.type==='translate'&&(c.dx||c.dy))for(const id of c.ids){const e=data.get(id);if(e)data.set(id,{...e,x:e.x+c.dx,y:e.y+c.dy});}
      if(c.type==='viewport')Object.assign(v,c);onView?.({pane:p,view:{...v}});return true;}};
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
  return {K,ctx,v,data,log,notices,press,up,frame,appLog,root,database,input};
}
test('public command inventory and recorded Blankpaper keys, including nine styles',()=>{
  const {K}=fixture(),a=K.commands(),find=id=>a.find(x=>x.id===id)?.binding;
  assert.ok(a.length>=135);assert.equal(new Set(a.map(x=>x.id)).size,a.length);
  for(const [id,k] of [['tool.sticky','N'],['tool.text.alternate','8'],['native.theme','Mod+Alt+T'],['mark.toggle','Alt+M'],['mark.mode','Alt+Shift+M'],['focus.back','Alt+A'],['focus.islandNext','Alt+G'],['focus.part','F8'],['style.strokeColor','Alt+O'],['scaleUp','Alt+E'],['scaleDown','Alt+C'],['grow','Alt+]'],['shrink','Alt+['],['create.right','Mod+Enter'],['branch.up','Mod+ArrowUp'],['walk.left','Alt+ArrowLeft'],['components.insert','/'],['coarse.right','Shift+ArrowRight'],['fine.up','Mod+Alt+Shift+ArrowUp']])assert.equal(find(id),k,id);
  assert.equal(a.filter(c=>c.category==='Style').length,9);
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
  const {K,data,log}=fixture();await K.run('create.right');const [a]=[...data.values()];assert.equal(a.type,'rectangle');
  await K.run('create.right');const b=[...data.values()][1];assert.ok(b.x>a.x);assert.equal(data.size,2);
  await K.run('branch.down');const n=[...data.values()].find(e=>e.type==='rectangle'&&e.id!==a.id&&e.id!==b.id),l=[...data.values()].find(e=>e.type==='arrow');
  assert.ok(n.y>b.y);assert.equal(l.startBinding.elementId,b.id);assert.equal(l.endBinding.elementId,n.id);assert.equal(data.get(b.id).boundElements[0].id,l.id);
  assert.ok(l.points.flat().every(Number.isFinite));assert.ok(log.some(e=>e.type==='patch'&&e.selectedIds?.includes(n.id)));
});
test('focus does not select; marks are ordered and independently select multiple; follow walks through the edge',async()=>{
  const {K,data,v,log}=fixture([box('a'),box('b',230),box('c',450)]);await K.run('focus.first');assert.deepEqual(v.selectedElementIds,{});
  await K.run('mark.toggle');await K.run('focus.next');await K.run('mark.toggle');assert.deepEqual(v.selectedElementIds,{a:true,b:true});
  await K.run('connect');const ar=[...data.values()].find(e=>e.type==='arrow');assert.equal(ar.startBinding.elementId,'a');assert.equal(ar.endBinding.elementId,'b');
  await K.run('focus.first');await K.run('focus.forward');await K.run('focus.forward');
  await K.run('grow');assert.ok(data.get('b').width>100);assert.equal(data.get('a').width,100);
  await K.run('focus.back');await K.run('focus.back');await K.run('style.roughness');assert.equal(data.get('a').roughness,0);
  assert.ok(log.some(p=>p.selectedIds?.includes(ar.id)));
});
test('group/island and multi-select mode, styling text labels and safe deletion',async()=>{
  const a=box('a',50,30,{groupIds:['group']}),b=box('b',180,30,{groupIds:['group']}),c=box('c',350),txt=box('txt',355,32,{type:'text',containerId:'c',fontSize:20});
  const f=fixture([a,b,c,txt]);await f.K.run('focus.first');await f.K.run('focus.part');await f.K.run('focus.properties');assert.deepEqual(f.v.selectedElementIds,{b:true});
  await f.K.run('focus.clear');await f.K.run('focus.first');await f.K.run('focus.islandNext');await f.K.run('style.fontSize');assert.equal(f.data.get('txt').fontSize,28);
  await f.K.run('remove');assert.ok(f.data.get('c').isDeleted&&f.data.get('txt').isDeleted);assert.equal(f.data.get('a').isDeleted,false);
});
test('type cycles, nine style commands, grow/shrink and reciprocal connector bounds remain valid',async()=>{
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
test('all nine style actions change the intended properties on a selected shape or its bound label',async()=>{
  const f=fixture([box('a',20,20,{strokeColor:'#1e1e1e',backgroundColor:'transparent',strokeWidth:1,fillStyle:'hachure',roughness:0,opacity:100}),
    box('txt',24,25,{type:'text',containerId:'a',text:'sample',fontSize:16,fontFamily:1,textAlign:'left'})],['a']);
  for(const [id,item,value] of [['strokeColor','a','#e03131'],['backgroundColor','a','#ffc9c9'],['strokeWidth','a',2],['fillStyle','a','cross-hatch'],['roughness','a',1],
    ['opacity','a',75],['fontSize','txt',20],['fontFamily','txt',2],['textAlign','txt','center']]){
    await f.K.run('style.'+id);assert.equal(f.data.get(item)[id],value,id);
  }
  assert.equal(f.data.get('txt').text,'sample');
});
test('fine and coarse increments apply in all directions and functional resize respects user setting',async()=>{
  for(const [command,step] of [['fine',.7],['coarse',8]])for(const [dir,axis,sign] of [['up','y',-1],['right','x',1],['down','y',1],['left','x',-1]]){
    const f=fixture([box('a')],['a']);assert.equal(f.K.configure({fineStep:.7,coarseStep:8,resizeStep:45}).ok,true);
    await f.K.run(command+'.'+dir);assert.ok(Math.abs(f.data.get('a')[axis]-20-step*sign)<1e-9);
    await f.K.run('grow');assert.equal(f.data.get('a').width,145);await f.K.run('shrink');assert.equal(f.data.get('a').width,100);
  }
});
