const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const moduleText=fs.readFileSync(new URL('../extension/editor-selection-lens.js',`file://${__filename}`),'utf8');
function fixture(render,nativeCleanup=false){
  const frames=new Map,events=[],constructed=[],mutations=[],caretUpdates=[];
  let id=0,app={theme:'light',selectedElementIds:{}},readOnly=false;
  class Element {
    constructor(tag){this.tagName=tag;this.style={setProperty(){}};this.children=[];this.attrs={};this.parent=null;this.hidden=false;
      this.clientWidth=970;this.clientHeight=675;this.isConnected=true;this.ownerDocument=doc;this.handlers={};this.width=0;this.height=0;}
    append(...children){for(const element of children){this.children.push(element);element.parent=this;}}
    setAttribute(k,v){this.attrs[k]=v;}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
    querySelector(sel){return this.querySelectorAll(sel)[0];}
    querySelectorAll(sel){return this.children.flatMap(e=>[...(e.matches(sel)?[e]:[]),...e.querySelectorAll(sel)]);}
    matches(sel){return sel.split(',').some(s=>s==='.'+this.className||s===this.selector);}
    closest(){return this.unavailable?this:null;}
    getBoundingClientRect(){const [left,top,width,height]=this.rect||[0,0,this.clientWidth,this.clientHeight];return {left,top,width,height,right:left+width,bottom:top+height};}
    addEventListener(k,cb){this.handlers[k]=cb;}
    focus(){}setPointerCapture(){}
    getContext(){return {drawImage:()=>events.push('paint'),clearRect:()=>events.push('clear-raster')};}
  }
  const timers=new Map;
  const win={requestAnimationFrame:f=>{frames.set(++id,f);return id;},cancelAnimationFrame:i=>frames.delete(i),
    setTimeout:f=>{timers.set(++id,f);return id;},clearTimeout:i=>timers.delete(i),queueMicrotask,devicePixelRatio:1,
    getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'}),
    MutationObserver:class{constructor(f){this.cb=f;mutations.push(this);}observe(){this.active=true;}disconnect(){this.active=false;}},
    ResizeObserver:class{constructor(f){this.cb=f;constructed.push(this);this.targets=new Set();}observe(e){this.targets.add(e);}unobserve(e){this.targets.delete(e);}disconnect(){this.targets.clear();}}};
  const pageEvents=new Map;
  const doc={defaultView:win,createElement:t=>new Element(t),hidden:false,
    addEventListener:(k,f)=>pageEvents.set(k,f),removeEventListener:k=>pageEvents.delete(k)};
  const surface=new Element('div');surface.className='excalidraw';
  const e=(id,type,index,extra)=>({id,type,index,x:0,y:0,width:25,height:25,version:1,versionNonce:11,...extra});
  const a=e('a','rectangle','a0',{boundElements:[{id:'label',type:'text'},{id:'arrow',type:'arrow'}]});
  const l=e('label','text','a2',{containerId:'a',text:'hello'}),arrow=e('arrow','arrow','a1'),img=e('img','image','a3',{fileId:'a1'});
  const elems=[a,arrow,l,img],assets={a1:{dataURL:'data:image/png;base64,cw=='},unselected:{dataURL:'data:image/png;base64,Zm9v'}};
  const api={getAppState:()=>app,getFiles:()=>assets,getSceneElements:()=>elems,getSceneElementsMapIncludingDeleted:()=>new Map(elems.map(e=>[e.id,e]))};
  const calls=[];let caret=null;
  const context=vm.createContext({RevMagnifierCaret:{install:()=>({update:value=>caretUpdates.push(value),destroy(){events.push('destroy');},getEditingId:()=>caret})}});
  vm.runInContext(moduleText,context);
  const nativeRender=async r=>{calls.push(structuredClone(r));return render?await render(r):
    {x:0,y:0,scale:1,bitmap:{width:r.width,height:r.height,close(){events.push('bitmap-close');}}};};
  if(nativeCleanup)nativeRender.releaseImage=()=>events.push('source-release');
  const lens=context.RevSelectionMagnifier.install({root:surface,api,isAllowed:()=>!readOnly,notify:n=>events.push(n),nativeRender});
  const set=(sel,extra={})=>{app={...app,...extra,selectedElementIds:sel};lens.changed(elems,app,assets);};
  const step=async()=>{const f=frames.values().next().value;if(!f)return;
    frames.delete(frames.keys().next().value);return await f();};
  const flush=async()=>{for(let i=0;frames.size&&i<6;i++)await step();assert.equal(frames.size,0,'Dock should not leave queued idle frames');};
  const control=(selector,rect)=>{const x=doc.createElement('div');x.selector=selector;x.rect=rect;surface.append(x);return x;};
  const forceChange=()=>lens.changed(elems,app,assets);
  const visibility=hidden=>{doc.hidden=hidden;pageEvents.get('visibilitychange')?.();};
  return {lens,calls,frames,events,set,step,flush,control,forceChange,visibility,pageEvents,surface,a,l,arrow,img,assets,constructed,mutations,caretUpdates,setCaret:id=>{caret=id;},addImage:(id,crop)=>{elems.push(e(id,'image','a4',{fileId:'a1',crop}));},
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
  f.surface.clientWidth=200;f.constructed[0].cb();await f.flush();assert.equal(root.style.width,'176px');assert.equal(f.events.filter(Number.isInteger).length,0);
  f.surface.clientWidth=900;f.constructed[0].cb();await f.flush();assert.equal(root.style.width,'260px');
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

test('docks beyond verified inspector and above native controls, then stays put while colors or labels change',async()=>{
  const f=fixture();f.surface.rect=[264,43,970,675];
  const inspector=f.control('[data-viewport-ui-name="stylesPanel"]',[279,118,196,540]);
  const discardedDesktop=f.control('.layer-ui__wrapper',[264,43,970,675]);inspector.remove();discardedDesktop.append(inspector);
  const zoom=f.control('.zoom-actions',[279,667,96,36]);
  const mobile=f.control('[data-viewport-ui="bottom"]',[490,624,460,79]);mobile.unavailable=true;
  f.lens.configure(prefs);f.set({a:true});await f.flush();
  const panel=box(f);assert.equal(panel.style.left,'221px');assert.equal(panel.style.bottom,'64px');assert.equal(panel.style.width,'260px');
  assert.ok(f.constructed[0].targets.has(inspector)&&f.constructed[0].targets.has(zoom));
  inspector.rect=[279,118,155,430];f.constructed[0].cb();await f.flush();
  assert.equal(panel.style.left,'221px');assert.equal(f.calls.length,1,'just reading another inspector height must not redraw the bitmap');
  inspector.remove();f.mutations[0].cb([{type:'childList',addedNodes:[],removedNodes:[inspector]}]);await f.flush();
  f.setCaret('label');f.set({a:true},{editingTextElement:f.l});await f.flush();assert.equal(panel.style.left,'221px');
  assert.equal(f.constructed[0].targets.has(inspector),false);
  // Native compact bottom bar may appear without a scene event. Leave it an
  // actual clear lane rather than using the old constant 64px blindly.
  discardedDesktop.remove();mobile.remove();
  const adopted=f.control('[data-viewport-ui="bottom"]',[490,624,460,79]);
  f.mutations[0].cb([{type:'childList',addedNodes:[adopted],removedNodes:[discardedDesktop]}]);await f.flush();
  assert.ok(f.constructed[0].targets.has(adopted));
  assert.equal(panel.style.bottom,'104px');assert.equal(panel.style.left,'221px');
  f.set({},{editingTextElement:null});assert.equal(panel.hidden,true);
  assert.equal(f.mutations[0].active,false);assert.equal(f.constructed[0].targets.size,0);
  f.set({a:true});await f.flush();assert.equal(panel.style.left,'12px');
});

test('unusable tiny split hides instead of covering controls and returns at the saved width after resize',async()=>{
  const f=fixture();f.surface.clientWidth=240;f.surface.clientHeight=330;
  const inspector=f.control('.selected-shape-actions-container',[14,60,165,228]);
  f.lens.configure(prefs);f.set({a:true});await f.flush();
  const panel=box(f);assert.equal(panel.hidden,true);assert.equal(f.calls.length,0);
  f.surface.clientWidth=380;f.constructed[0].cb();await f.flush();assert.equal(panel.hidden,false);
  assert.equal(panel.style.left,'189px');assert.equal(panel.style.width,'179px');
  f.surface.clientWidth=740;f.constructed[0].cb();await f.flush();
  assert.equal(panel.style.width,'260px');assert.equal(f.events.filter(Number.isInteger).length,0);
  inspector.unavailable=true;f.set({a:true},{zenModeEnabled:true});await f.flush();
  assert.equal(panel.style.left,'12px','native Zen is an explicit docking reset');
});


test('reset and re-enable discard captured editing state and resume at the newly measured lane',async()=>{
  const f=fixture();f.lens.configure(prefs);f.setCaret('label');f.set({a:true},{editingTextElement:f.l});await f.flush();
  assert.equal(f.calls.at(-1).editingId,'label');f.lens.reset();assert.equal(box(f).hidden,true);
  f.setCaret(null);f.lens.configure({...prefs,lensEnabled:false});assert.equal(box(f),undefined);
  f.control('[data-viewport-ui-name="stylesPanel"]',[14,60,190,325]);
  f.set({img:true},{editingTextElement:null});assert.equal(f.frames.size,0);
  f.lens.configure(prefs);await f.flush();assert.equal(box(f).style.left,'214px');
  assert.equal(f.calls.at(-1).editingId,null);assert.equal(f.calls.at(-1).elements[0].id,'img');
});

test('cold render never exposes stale pixels or an unexplained blank panel, and invalid pixels fail visibly',async()=>{
  const commits=[];
  const f=fixture(()=>new Promise(resolve=>commits.push(resolve)));f.lens.configure(prefs);
  const status=()=>box(f).querySelector('.exr-lens-status');
  f.set({a:true});const first=f.step();
  assert.equal(status().hidden,false);assert.match(status().textContent,/Preparing preview/);
  commits.shift()({x:0,y:0,scale:1,bitmap:{width:120,height:100,close(){}}});await first;
  assert.equal(status().hidden,true);
  f.set({img:true});const next=f.step();
  assert.equal(status().hidden,false);assert.match(status().textContent,/Preparing preview/);
  commits.shift()({x:0,y:0,scale:1,bitmap:null});await next;
  assert.equal(status().hidden,false);assert.match(status().textContent,/unavailable/);
  assert.equal(f.events.filter(x=>x==='paint').length,1);assert.equal(f.frames.size,0);
});

test('live isolated text updates exact rotated fit and native caret without exporting invisible glyphs',async()=>{
  const f=fixture(); const label=f.l;
  Object.assign(label,{containerId:null,x:14,y:35,width:84,height:23,angle:Math.PI/6,strokeWidth:2});
  f.lens.configure(prefs);f.set({label:true});await f.flush();
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].editingId,null);
  f.setCaret('label');f.set({},{editingTextElement:label});await f.flush();
  const panel=box(f),bitmap=panel.querySelector('.exr-lens-bitmap');
  assert.equal(bitmap.width,1);assert.equal(f.calls.length,1);
  const open=f.caretUpdates.at(-1);assert.equal(open.elements[0],label);
  const corner=(px,py)=>{
    const c=Math.cos(label.angle),s=Math.sin(label.angle);
    return [px*c-py*s+56,px*s+py*c+46.5];
  };
  const xs=[corner(-42,-11.5),corner(42,-11.5),corner(-42,11.5),corner(42,11.5)];
  const wr=Math.max(...xs.map(x=>x[0]))-Math.min(...xs.map(x=>x[0]));
  const hr=Math.max(...xs.map(x=>x[1]))-Math.min(...xs.map(x=>x[1]));
  assert.ok(Math.abs(open.renderScale-Math.min(228/(wr+6),141/(hr+6)))<1e-10);
  assert.deepEqual(Array.from(open.sceneToLens(56,46.5),Math.round),[129,86]);
  for(let i=0;i<25;i++){
    label.text=i%2?'same width':'same size';label.version++;label.versionNonce++;
    f.set({},{editingTextElement:label});
  }
  assert.equal(f.frames.size,0,'glyph-only edits are owned by the native DOM overlay');
  label.width+=62;label.version++;f.set({},{editingTextElement:label});await f.flush();
  assert.notEqual(open.renderScale,f.caretUpdates.at(-1).renderScale);
  assert.equal(f.calls.length,1,'new genuine bounds still need no transparent raster');
  f.setCaret(null);f.set({label:true},{editingTextElement:null});await f.flush();
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].elements[0].text,label.text);
  label.version++;f.set({label:true});await f.flush();
  assert.equal(f.calls.length,3);assert.equal(f.events.filter(e=>e==='clear-raster').length,1);
  assert.equal(f.events.filter(e=>e==='bitmap-close').length,3);
});
test('caption owner raster and native arrow notch still repaint when live label bounds change',async()=>{
  const f=fixture();Object.assign(f.l,{containerId:'arrow'});
  Object.assign(f.arrow,{boundElements:[{id:'label',type:'text'}]});
  f.lens.configure(prefs);f.setCaret('label');f.set({},{editingTextElement:f.l});await f.flush();
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].editingId,'label');
  assert.deepEqual(f.calls[0].elements.map(e=>e.id),['arrow','label']);
  f.l.width++;f.l.version++;f.set({},{editingTextElement:f.l});await f.flush();
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].elements[1].width,f.l.width);
});

test('native lease release follows deselect, crop replacement, hidden tab, board reset and close synchronously',async()=>{
  const f=fixture(null,true),releaseCount=()=>f.events.filter(x=>x==='source-release').length;
  f.lens.configure(prefs);f.set({img:true});await f.flush();
  let n=releaseCount();
  f.img.version++;f.img.crop={x:1,y:2,width:10,height:10};f.forceChange();await f.flush();
  assert.equal(releaseCount(),n,'crop change still uses exactly the selected source');
  f.assets.a1.dataURL='data:image/png;base64,AAAA';f.forceChange();
  assert.equal(releaseCount(),++n,'replaced bytes must release even when the same file object and scene key are reused');
  await f.flush();assert.match(f.calls.at(-1).files.a1.dataURL,/AAAA/);
  f.visibility(true);assert.equal(releaseCount(),++n);assert.equal(box(f).hidden,true);
  const paused=f.calls.length;f.forceChange();await f.flush();assert.equal(f.calls.length,paused);
  f.visibility(false);await f.flush();assert.equal(f.calls.length,paused+1);
  n=releaseCount();f.set({});assert.equal(releaseCount(),++n,'deselect is synchronous');
  f.set({img:true});await f.flush();n=releaseCount();f.lens.reset();
  assert.equal(releaseCount(),++n,'board replacement is synchronous');
  f.set({img:true});await f.flush();n=releaseCount();f.lens.configure({...prefs,active:false});
  assert.equal(releaseCount(),++n,'pane handoff is synchronous');
  f.lens.close();assert.equal(f.pageEvents.has('visibilitychange'),false);
  assert.equal(releaseCount(),n,'closing an already-empty owner does not release again');
});
test('native source lease is invalidated on failing raster output without waiting for a new pick',async()=>{
  const f=fixture(()=>Promise.reject(Error('native render test failure')),true);
  f.lens.configure(prefs);f.set({img:true});
  const count=()=>f.events.filter(x=>x==='source-release').length,n=count();
  await f.flush();assert.equal(count(),n+1);f.lens.close();
});

test('a replacement on the same asset object never paints the obsolete in-flight crop',async()=>{
  let deliveries=[];
  const f=fixture(()=>new Promise(resolve=>deliveries.push(resolve)),true);f.lens.configure(prefs);
  f.set({img:true});const old=f.step();
  f.assets.a1.dataURL='data:image/png;base64,AAAA';f.forceChange();
  deliveries.shift()({x:0,y:0,scale:1,bitmap:{width:180,height:90,close(){f.events.push('obsolete-closed');}}});
  await old;assert.ok(f.events.includes('obsolete-closed'));assert.ok(!f.events.includes('paint'));
  const fresh=f.step();
  deliveries.shift()({x:0,y:0,scale:1,bitmap:{width:180,height:90,close(){}}});
  await fresh;assert.equal(f.events.filter(e=>e==='paint').length,1);f.lens.close();
});

test('native pane invalidation happens once even while the retired image render is unwinding',async()=>{
  let deliver;
  const f=fixture(()=>new Promise(resolve=>{deliver=resolve;}),true);
  f.lens.configure(prefs);f.set({img:true});const old=f.step();
  const releases=()=>f.events.filter(x=>x==='source-release').length;
  assert.equal(releases(),0);
  f.block();assert.equal(releases(),1);
  for(let i=0;i<64;i++)f.forceChange();
  assert.equal(releases(),1);
  deliver({x:0,y:0,scale:1,bitmap:{width:180,height:90,close(){f.events.push('retired-closed');}}});
  await old;assert.ok(f.events.includes('retired-closed'));assert.ok(!f.events.includes('paint'));
  f.lens.close();assert.equal(releases(),1);
});
test('different crop views of one exact source repaint independently without releasing its decode',async()=>{
  let deliver;
  const f=fixture(()=>new Promise(resolve=>{deliver=resolve;}),true);
  const crop=x=>({x,y:0,width:40,height:40,naturalWidth:128,naturalHeight:128});
  f.img.crop=crop(0);f.addImage('same-file',crop(64));f.lens.configure(prefs);
  f.set({img:true});const first=f.step();
  const releases=()=>f.events.filter(x=>x==='source-release').length;
  f.set({'same-file':true});assert.equal(releases(),0);
  const result=()=>({x:0,y:0,scale:1,bitmap:{width:180,height:90,close(){f.events.push('crop-output-closed');}}});
  deliver(result());
  await first;assert.ok(f.events.includes('crop-output-closed'));assert.ok(!f.events.includes('paint'));
  const next=f.step();deliver(result());await next;
  assert.deepEqual(f.calls.map(req=>[req.elements[0].id,req.elements[0].crop.x]),[['img',0],['same-file',64]]);
  assert.equal(f.events.filter(x=>x==='paint').length,1);assert.equal(releases(),0);
  f.set({});assert.equal(releases(),1);
  f.lens.close();assert.equal(releases(),1);
});
