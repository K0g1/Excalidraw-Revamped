const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const moduleText=fs.readFileSync(new URL('../extension/editor-selection-lens.js',`file://${__filename}`),'utf8');
function fixture(render){
  const frames=new Map,events=[],constructed=[];
  let id=0,app={theme:'light',selectedElementIds:{}},readOnly=false;
  class Element {
    constructor(tag){this.tagName=tag;this.style={setProperty(){}};this.children=[];this.attrs={};this.parent=null;this.hidden=false;
      this.clientWidth=970;this.clientHeight=675;this.isConnected=true;this.ownerDocument=doc;this.handlers={};this.width=0;this.height=0;}
    append(...children){for(const element of children){this.children.push(element);element.parent=this;}}
    setAttribute(k,v){this.attrs[k]=v;}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
    querySelector(sel){return this.children.find(e=>e.matches(sel));}
    matches(sel){return sel==='.'+this.className;}
    closest(){return null;}
    addEventListener(k,cb){this.handlers[k]=cb;}
    focus(){}setPointerCapture(){}
    getContext(){return {drawImage:()=>events.push('paint')};}
  }
  const timers=new Map;
  const win={requestAnimationFrame:f=>{frames.set(++id,f);return id;},cancelAnimationFrame:i=>frames.delete(i),
    setTimeout:f=>{timers.set(++id,f);return id;},clearTimeout:i=>timers.delete(i),queueMicrotask,devicePixelRatio:1,
    ResizeObserver:class{constructor(f){this.cb=f;constructed.push(this);}observe(){}disconnect(){this.observed=false;}}};
  const doc={defaultView:win,createElement:t=>new Element(t)};
  const surface=new Element('div');surface.className='excalidraw';
  const e=(id,type,index,extra)=>({id,type,index,x:0,y:0,width:25,height:25,version:1,versionNonce:11,...extra});
  const a=e('a','rectangle','a0',{boundElements:[{id:'label',type:'text'},{id:'arrow',type:'arrow'}]});
  const l=e('label','text','a2',{containerId:'a',text:'hello'}),arrow=e('arrow','arrow','a1'),img=e('img','image','a3',{fileId:'a1'});
  const elems=[a,arrow,l,img],assets={a1:{dataURL:'data:image/png;base64,cw=='},unselected:{dataURL:'data:image/png;base64,Zm9v'}};
  const api={getAppState:()=>app,getFiles:()=>assets,getSceneElements:()=>elems,getSceneElementsMapIncludingDeleted:()=>new Map(elems.map(e=>[e.id,e]))};
  const calls=[];let caret=null;
  const context=vm.createContext({RevMagnifierCaret:{install:()=>({update:()=>{},destroy(){events.push('destroy');},getEditingId:()=>caret})}});
  vm.runInContext(moduleText,context);
  const lens=context.RevSelectionMagnifier.install({root:surface,api,isAllowed:()=>!readOnly,notify:n=>events.push(n),
    nativeRender:async r=>{calls.push(structuredClone(r));return render?await render(r):{x:0,y:0,scale:1,bitmap:{width:r.width,height:r.height,close(){events.push('bitmap-close');}}};}});
  const set=(sel,extra={})=>{app={...app,...extra,selectedElementIds:sel};lens.changed(elems,app,assets);};
  const step=async()=>{const f=frames.values().next().value;if(!f)return;
    frames.delete(frames.keys().next().value);return await f();};
  return {lens,calls,frames,events,set,step,surface,a,l,assets,constructed,setCaret:id=>{caret=id;},
    block:()=>{readOnly=true;lens.changed(elems,app,assets);}};
}
const prefs={active:true,lensEnabled:true,lensWidth:260,lensMaxWidth:420,lensOpacity:92};
const box=f=>f.surface.querySelector('.exr-selection-magnifier');
const fire=(element,type,body)=>element.handlers[type]({isTrusted:true,preventDefault(){},stopPropagation(){},...body});
test('renders ordered selected objects plus bound labels once, excludes neighbors and unrelated assets, and stops when inactive',async()=>{
  const f=fixture();f.lens.configure(prefs);assert.equal(f.frames.size,0);assert.equal(box(f),undefined);
  f.set({a:true,img:true});assert.equal(f.frames.size,1);await f.step();
  assert.deepEqual(f.calls[0].elements.map(e=>e.id),['a','label','img']);assert.deepEqual(Object.keys(f.calls[0].files),['a1']);
  assert.equal(box(f).style.width,'260px');assert.equal(box(f).style.height,'173px');
  assert.deepEqual(f.events,['paint','bitmap-close']);
  for(let i=0;i<70;i++)f.set({a:true,img:true},{scrollX:i});
  assert.equal(f.frames.size,0);assert.equal(f.calls.length,1);
  f.set({a:true,img:true},{zoom:{value:5}});assert.equal(f.frames.size,0);
  f.a.version++;f.set({a:true,img:true});await f.step();assert.equal(f.calls.length,2);
  f.lens.configure({...prefs,active:false});assert.equal(box(f),undefined);assert.equal(f.frames.size,0);
  assert.ok(f.events.includes('destroy'));
});
test('remembers a single editing object, applies selected panel width without viewport persistence, accepts real resize keys and edges',async()=>{
  const f=fixture();f.lens.configure(prefs);f.set({a:true});await f.step();
  f.setCaret('label');f.set({}, {editingTextElement:f.l});await f.step();
  assert.deepEqual(f.calls.at(-1).elements.map(e=>e.id),['a','label']);assert.equal(f.calls.at(-1).editingId,'label');
  const root=box(f),grip=root.querySelector('.exr-lens-resize');
  f.surface.clientWidth=200;f.constructed[0].cb();assert.equal(root.style.width,'176px');assert.equal(f.events.filter(Number.isInteger).length,0);
  f.surface.clientWidth=900;f.constructed[0].cb();assert.equal(root.style.width,'260px');
  fire(grip,'keydown',{key:'End'});assert.equal(root.style.width,'420px');assert.equal(f.events.at(-1),420);
  const edge=root.children.find(e=>e.className.endsWith('edge-right'));
  fire(edge,'pointerdown',{button:0,pointerId:3,clientX:410,clientY:200});
  fire(edge,'pointermove',{pointerId:3,clientX:365,clientY:210});
  fire(edge,'pointerup',{pointerId:3});assert.equal(root.style.width,'375px');assert.equal(f.events.at(-1),375);
  f.lens.configure({...prefs,lensWidth:375});f.set({}, {editingTextElement:null});assert.equal(root.hidden,true);
  await f.step();assert.equal(f.frames.size,0);
});
test('never applies stale asynchronous pixels after a selection or board change',async()=>{
  let resolve;
  const f=fixture(()=>new Promise(r=>resolve=r));f.lens.configure(prefs);f.set({a:true});
  const old=f.step();f.lens.reset();f.set({img:true});resolve({x:0,y:0,scale:1,bitmap:{width:200,height:120,close(){f.events.push('stale-closed');}}});
  await old;assert.deepEqual(f.events,['stale-closed']);assert.equal(f.frames.size,1);
  const next=f.step();f.lens.configure({...prefs,lensEnabled:false});
  resolve({x:1,y:2,scale:2,bitmap:{width:200,height:120,close(){f.events.push('disabled-closed');}}});
  await next;assert.deepEqual(f.events,['stale-closed','destroy','disabled-closed']);assert.equal(f.frames.size,0);
});
