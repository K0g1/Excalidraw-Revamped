'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(p.join(__dirname,'../extension/keyboard.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r)),KEY='exr.keyboard.v1';
async function session({mac=false,pane='primary',overrides={},delay=false,profile=null,scene=null,selected=null,optimizeResult=null}={}){
 let ready;const gate=delay?new Promise(r=>{ready=r;}):null;
 const log=[],events=new Map(),writes=[],notices=[],native={matches:()=>false},saved=profile||{overrides,settings:{resizeStep:30}};
 const box={id:'a',type:'rectangle',x:5,y:5,width:110,height:60,groupIds:[],boundElements:[]};
 const board={selectedElementIds:Object.fromEntries((selected||['a','aL']).map(id=>[id,true])),zoom:1},
   editor={getView:async()=>({...board}),getElements:async()=>scene||[box],
   async command(p,c){log.push([p,structuredClone(c)]);
     if(c.type==='optimizeConnections'&&optimizeResult)return optimizeResult;
     if(c.type==='prepareOrganize')return {token:'native',graph:{nodes:[],edges:[]}};
     if(c.type==='commitOrganize')return {changed:1,moved:1,fit:0,rerouted:0};
     return c.type==='legacyScale'?true:{changed:1,unchanged:0,skipped:0,reasons:{}};}};
 const doc={body:{},activeElement:native,querySelector:q=>q.includes('[data-exr-editor]')?native:null,
   addEventListener(){},createElement(){return {style:{},setAttribute(){},remove(){}}}};
 const ctx=vm.createContext({document:doc,structuredClone,performance,console,setTimeout,clearTimeout,RevEditor:editor,
   navigator:{platform:mac?'MacIntel':'Win32'},CustomEvent:class{},addEventListener(k,f){const q=events.get(k)||[];q.push(f);events.set(k,q);},dispatchEvent(){},
   chrome:{runtime:{sendMessage:async c=>{log.push(['worker',structuredClone(c)]);return {ok:true};}},storage:{local:{get:async()=>{if(gate)await gate;return {[KEY]:saved};},set:async d=>{writes.push(d);}},onChanged:{addListener(){}}}}});
 ctx.parent=ctx;vm.runInContext(code,ctx);const K=ctx.RevKeyboard;
 K.init({getPane:()=>pane,isActive:()=>true,notify:m=>notices.push(m),appCommands:[{id:'app.example',label:'Example',category:'Workspace',defaultBinding:'F6'}],onAppCommand:id=>log.push(['app',id])});
 await tick();
 function press(code,key,d={}){
   const ev={key,code,altKey:true,isTrusted:true,getModifierState:()=>false,composedPath:()=>[native],...d,
     preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;}};
   for(const f of events.get('keydown')||[])f(ev);return ev;
 }
 return {K,log,notices,press,finish:()=>ready(),writes,row:id=>K.commands().find(x=>x.id===id)};
}
test('all four physical keyboard gestures dispatch exact mode and pane on Mac and Windows, with no repeat action',async()=>{
 for(const mac of [true,false])for(const pane of ['primary','secondary']){
  const f=await session({mac,pane});
  for(const [id,code,key,dir,mode,bind] of [
   ['scaleUp','KeyE',mac?'Dead':'e','up','both','Alt+E'],['scaleDown','KeyC',mac?'ç':'c','down','both','Alt+C'],
   ['grow','BracketRight',mac?'‘':']','up','shape','Alt+]'],['shrink','BracketLeft',mac?'“':'[','down','shape','Alt+[']]){
   assert.equal(f.row(id).binding,bind);const prior=f.log.length;assert.equal(f.press(code,key).stopped,true);
   await f.K.flush();const [at,info]=f.log.at(-1);assert.equal(at,pane);
   if(mode==='both')assert.deepEqual(info,{type:'scaleText',ids:['a','aL'],direction:dir,mode,scalingPercent:125});
   else {assert.equal(info.type,'legacyScale');assert.equal(info.elements[0].width,dir==='up'?140:80);}
   assert.equal(f.log.length,prior+1);
   f.press(code,key,{repeat:true});f.press(code,key,{isComposing:true});f.press(code,key,{isTrusted:false});await f.K.flush();assert.equal(f.log.length,prior+1);
  }
 }
});
test('saved and live percentage changes affect only uniform scaling in each pane and the command palette',async()=>{
 for(const pane of ['primary','secondary']){
  const f=await session({pane,profile:{overrides:{},settings:{scalingPercent:137.5,resizeStep:17}}});
  for(const [code,key,direction] of [['KeyE','e','up'],['KeyC','c','down']]){
   assert.ok(f.press(code,key).stopped);await f.K.flush();
   assert.deepEqual(f.log.at(-1),[pane,{type:'scaleText',ids:['a','aL'],mode:'both',direction,scalingPercent:137.5}]);
  }
  assert.equal(f.K.configure({scalingPercent:175}).ok,true);
  assert.equal(await f.K.run('scaleDown'),true);assert.equal(f.log.at(-1)[1].scalingPercent,175);
  f.press('BracketRight',']');await f.K.flush();
  assert.equal(f.log.at(-1)[1].type,'legacyScale');assert.equal(f.log.at(-1)[1].elements[0].width,127);
  assert.equal(f.K.prefs().resizeStep,17);
 }
 const invalid=await session({profile:{overrides:{},settings:{scalingPercent:Infinity,resizeStep:12}}});
 assert.equal(await invalid.K.run('scaleUp'),true);
 assert.equal(invalid.log.at(-1)[1].scalingPercent,125);assert.equal(invalid.K.prefs().resizeStep,12);
 assert.equal(invalid.writes.length,0,'ignore corrupt values without rewriting the profile');
});
test('explicitly remapped or cleared legacy defaults, including collisions in later workspace commands, win after upgrade',async()=>{
 for(const old of [{grow:'F9',shrink:''},{grow:'Alt+E',shrink:'F7','app.example':'Alt+['},{'app.example':'Alt+E'},{'app.example':'Alt+]'}]){
  const f=await session({overrides:old});
  for(const [id,ch] of Object.entries(old))assert.equal(f.row(id).binding,ch,id);
  if(Object.hasOwn(old,'grow')||old['app.example']==='Alt+E')assert.equal(f.row('scaleUp').binding,'');
  if(Object.hasOwn(old,'shrink'))assert.equal(f.row('scaleDown').binding,'');
  if(old['app.example']==='Alt+]')assert.equal(f.row('grow').binding,'');
  const active=f.K.commands().map(x=>x.binding).filter(Boolean);assert.equal(active.length,new Set(active).size);
  assert.equal(f.writes.length,0,'no upgrade write');assert.equal(await f.K.run('scaleUp'),true,'still in palette');assert.equal(f.log.at(-1)[1].mode,'both');
  if(old.grow==='Alt+E'){f.press('KeyE','e');await f.K.flush();assert.equal(f.log.at(-1)[1].type,'legacyScale');assert.equal(f.K.reset('scaleUp').ok,false);}
  if(old.grow==='F9'){assert.equal(f.K.reset('scaleUp').ok,true);assert.equal(f.row('scaleUp').binding,'Alt+E');assert.equal(f.row('grow').binding,'F9');}
  if(old['app.example']==='Alt+E'){f.press('KeyE','e');await f.K.flush();assert.deepEqual(f.log.at(-1),['app','app.example']);}
 }
});
test('new shortcut defaults stay inactive while the old profile loads, and cannot overwrite it',async()=>{
 const f=await session({overrides:{grow:'F9','app.example':'Alt+E'},delay:true});
 assert.notEqual(f.press('KeyE','e').stopped,true);assert.notEqual(f.press('BracketRight',']').stopped,true);
 assert.equal(await f.K.run('scaleDown'),false);assert.equal(f.K.bind('scaleDown','F7').ok,false);assert.equal(f.K.reset('grow').ok,false);assert.deepEqual(f.writes,[]);assert.deepEqual(f.log,[]);
 f.finish();await tick();assert.equal(f.row('app.example').binding,'Alt+E');assert.equal(f.row('scaleUp').binding,'');assert.equal(f.row('grow').binding,'F9');
 assert.equal(f.K.bind('scaleDown','F9').ok,false);assert.equal(f.K.bind('scaleDown','F7').ok,true);
});

test('published v0.1 sparse payloads: settings/unrelated remaps receive new defaults; an explicitly re-saved old default stays shape-only',async()=>{
 const verified=JSON.parse(fs.readFileSync(p.join(__dirname,'map-scale-v010-profiles.json'),'utf8'));
 assert.equal(verified.releaseSha256,'94ba3b6ee72f2be35f060b7308adbc0c9a760c7d76ce1e8da8e6e3a31aa5581d');
 assert.equal(verified.keyboardSha256,'c9b238cb3c9c75c5b855ad46dc8f5451f6ab70c78b831e319b183e728eca34f8');
 const expected={settingsOnly:{},unrelatedRemap:{'focus.next':'F7'},explicitPriorDefault:{grow:'Alt+E'},explicitClear:{shrink:''}};
 for(const [name,profile] of Object.entries(verified.profiles)){
  assert.deepEqual(profile.overrides,expected[name]);const f=await session({profile});
  assert.equal(f.row('scaleUp').binding,name==='explicitPriorDefault'?'':'Alt+E');
  assert.equal(f.row('scaleDown').binding,name==='explicitClear'?'':'Alt+C');
  if(name==='explicitPriorDefault')assert.equal(f.row('grow').binding,'Alt+E');
  if(name==='unrelatedRemap')assert.equal(f.row('focus.next').binding,'F7');
  assert.equal(f.K.prefs().resizeStep,profile.settings.resizeStep);assert.equal(f.writes.length,0);
 }
});

test('actual published v0.1 grow/shrink geometry is unchanged for a mixed group on the original explicit remaps',async()=>{
 const frozen=JSON.parse(fs.readFileSync(p.join(__dirname,'map-scale-v010-resize.json'),'utf8'));
 assert.equal(frozen.releaseSha256,'94ba3b6ee72f2be35f060b7308adbc0c9a760c7d76ce1e8da8e6e3a31aa5581d');
 assert.equal(frozen.keyboardSha256,'c9b238cb3c9c75c5b855ad46dc8f5451f6ab70c78b831e319b183e728eca34f8');
 const f=await session({mac:true,scene:frozen.elements,selected:frozen.selected,profile:frozen.profile});
 for(const [id,key] of [['grow','F9'],['shrink','F10']]){
  assert.equal(f.row(id).binding,key);f.press(key,key,{altKey:false});await f.K.flush();
  assert.equal(f.log.at(-1)[1].type,'legacyScale');
  assert.deepEqual(f.log.at(-1)[1].elements,frozen.expect[id],id+' must preserve the v0.1 mixed group transform');
 }
});

test('map shortcuts dispatch on both platforms and panes; Organize scopes native selection, Optimize reads it in the renderer',async()=>{
 for(const mac of [true,false])for(const pane of ['primary','secondary']){
  const f=await session({mac,pane,selected:['b','w']});
  assert.equal(f.row('organizeMap').binding,'Alt+Shift+O');
  assert.equal(f.row('optimizeConnections').binding,'Alt+Shift+K');
  assert.equal(f.press('KeyO',mac?'Ø':'O',{shiftKey:true}).stopped,true);
  await f.K.flush();
  assert.deepEqual(f.log.map(([p,k])=>[p,k.type]),[[pane,'prepareOrganize'],['worker','exr.organize.geometry.v1'],[pane,'commitOrganize']]);
  assert.deepEqual(f.log[0][1].ids,['b','w']);
  assert.equal(f.log[0][1].requireCurrentSelection,true);
  assert.match(f.notices.at(-1),/^Organized:/);
  f.log.length=0;
  assert.equal(f.press('KeyK',mac?'':'K',{shiftKey:true}).stopped,true);
  for(const event of [{repeat:true},{isComposing:true},{isTrusted:false}])f.press('KeyK','K',{shiftKey:true,...event});
  await f.K.flush();
  assert.deepEqual(f.log,[[pane,{type:'optimizeConnections'}]]);
  assert.match(f.notices.at(-1),/^Optimized 1 connection/);
 }
});
test('new map defaults neither displace stored shortcuts nor consume keys before the profile loads',async()=>{
 const f=await session({overrides:{'app.example':'Alt+Shift+O','focus.previous':'Alt+Shift+K'},delay:true});
 for(const [code,key] of [['KeyO','O'],['KeyK','K']])assert.notEqual(f.press(code,key,{shiftKey:true}).stopped,true);
 assert.equal(f.K.bind('organizeMap','F7').ok,false);assert.deepEqual(f.writes,[]);
 f.finish();await tick();
 assert.equal(f.row('organizeMap').binding,'');assert.equal(f.row('optimizeConnections').binding,'');
 assert.equal(f.row('app.example').binding,'Alt+Shift+O');assert.equal(f.row('focus.previous').binding,'Alt+Shift+K');
 assert.deepEqual(f.writes,[]);assert.equal(await f.K.run('optimizeConnections'),true);
 assert.equal(f.K.bind('optimizeConnections','Alt+Shift+K').ok,false);
 const restored=await session({overrides:{organizeMap:'F7',optimizeConnections:''}});
 assert.equal(restored.row('organizeMap').binding,'F7');assert.equal(restored.row('optimizeConnections').binding,'');
});

test("outline and step shortcuts protect existing bindings, typing and IME on both platform profiles",async()=>{
 for(const mac of [true,false])for(const pane of ['primary','secondary'])for(const [cmd,code,key] of [['pasteOutline','KeyV','V'],['insertStep','KeyJ','J']]){
   const chord='Alt+Shift+'+key;
   let t=await session({mac,pane,overrides:{'app.example':chord},delay:true});
   const stroke=()=>t.press(code,key,{shiftKey:true});
   assert.equal(stroke().stopped,undefined);t.finish();await tick();
   assert.equal(t.row(cmd).binding,'');assert.equal(t.row('app.example').binding,chord);
   assert.ok(stroke().stopped);await t.K.flush();assert.deepEqual(t.log.at(-1),['app','app.example']);assert.equal(t.writes.length,0);
   t=await session({mac,pane});assert.equal(t.row(cmd).binding,chord);
   for(const d of [{isComposing:true},{keyCode:229},{isTrusted:false},{composedPath:()=>[{matches:()=>true}]}]){
    assert.equal(t.press(code,key,{shiftKey:true,...d}).stopped,undefined);
   }
   t.press(code,key,{shiftKey:true,repeat:true});await t.K.flush();assert.equal(t.log.length,0);
   assert.ok(t.press(code,mac?'Dead':key,{shiftKey:true}).stopped);await t.K.flush();
   assert.deepEqual(t.log[0],[pane,{type:'prepareCanvasTool',tool:cmd}]);
 }
});

test('fill shortcuts use physical I on Mac and Windows in each pane, and never consume text, IME or AltGr',async()=>{
 for(const mac of [true,false])for(const pane of ['primary','secondary']){
  const f=await session({mac,pane,selected:['a']});
  for(const extended of [false,true]){
   const stroke=(extra={})=>f.press('KeyI',mac?(extended?'ˆ':'Dead'):(extended?'I':'i'),{shiftKey:extended,...extra});
   for(const d of [{isComposing:true},{keyCode:229},{isTrusted:false},{defaultPrevented:true},
     {getModifierState:key=>key==='AltGraph'},{composedPath:()=>[{matches:()=>true}]}])assert.equal(stroke(d).stopped,undefined);
   assert.ok(stroke().stopped);
   stroke({repeat:true});await f.K.flush();
   assert.deepEqual(f.log.splice(0),[[pane,{type:'cycleFill',selected:['a'],targets:null,extended,insertOnArrow:extended}]]);
  }
  assert.equal(f.press('KeyI','i',{altKey:false}).stopped,undefined,'native eyedropper');
  assert.equal(f.press('KeyJ','J',{shiftKey:true}).stopped,true);
  await f.K.flush();assert.deepEqual(f.log[0],[pane,{type:'prepareCanvasTool',tool:'insertStep'}]);
 }
});

test('upgrade protects old I/J owners and cleared bindings, including later workspace registrations',async()=>{
 const ext='style.backgroundColorExtended',main='style.backgroundColor';
 for(const [overrides,disabled,shiftIOwner,arrowAlias=false] of [
   [{insertStep:'Alt+Shift+I'},[ext],'insertStep'],
   [{'app.example':'Alt+Shift+I'},[ext],'app.example'],
   [{'app.example':'Alt+Shift+J'},['insertStep'],ext],
   [{'app.example':'Alt+I'},[main],ext,true],
   [{[main]:'Alt+Shift+I',insertStep:'F7'},[ext],main],
   [{[main]:'',[ext]:'',insertStep:''},[main,ext,'insertStep'],null]
 ]){
   const f=await session({overrides,delay:true});
   for(const [code,key,shiftKey] of [['KeyI','i',false],['KeyI','I',true],['KeyJ','J',true]])
    assert.equal(f.press(code,key,{shiftKey}).stopped,undefined);
   for(const id of [main,ext,'insertStep']){
     assert.equal(f.K.bind(id,'F9').ok,false);
     assert.equal(f.K.reset(id).ok,false);
     assert.equal(await f.K.run(id),false);
   }
   assert.deepEqual(f.log,[]);f.finish();await tick();
   for(const [id,chord] of Object.entries(overrides))assert.equal(f.row(id).binding,chord,id);
   for(const id of disabled)assert.equal(f.row(id).binding,'',id);
   const active=f.K.commands().map(r=>r.binding).filter(Boolean);
   assert.equal(active.length,new Set(active).size);
   f.press('KeyI','I',{shiftKey:true});await f.K.flush();
   if(shiftIOwner==='insertStep'){
     assert.equal(f.K.reset(ext).conflict,'insertStep');
     assert.deepEqual(f.log[0],['primary',{type:'prepareCanvasTool',tool:'insertStep'}]);
   }else if(shiftIOwner==='app.example')assert.deepEqual(f.log,[['app','app.example']]);
   else if(!shiftIOwner)assert.deepEqual(f.log,[]);
   else {
     const event=f.log[0][1];
     assert.equal(event.type,'cycleFill');assert.equal(event.extended,shiftIOwner===ext);assert.equal(event.insertOnArrow,arrowAlias);
   }
   assert.deepEqual(f.writes,[],'loading and using an older profile never migrates it');
 }
});

test('the single-arrow compatibility gesture belongs only to untouched shortcut defaults, not the palette',async()=>{
 const ext='style.backgroundColorExtended',f=await session();
 const gesture=async(code='KeyI')=>{
   f.press(code,'I',{shiftKey:true});await f.K.flush();
   const last=f.log.at(-1)[1];assert.equal(last.type,'cycleFill');assert.equal(last.extended,true);
   return last.insertOnArrow;
 };
 assert.ok(await gesture());assert.equal(await f.K.run(ext),true);assert.equal(f.log.at(-1)[1].insertOnArrow,false);
 assert.equal(f.K.bind(ext,'Alt+Shift+J').conflict,'insertStep');
 assert.equal(f.K.bind(ext,'Option+Shift+U').ok,true);assert.equal(await gesture('KeyU'),false);
 assert.equal(f.K.reset(ext).ok,true);assert.ok(await gesture());
 for(const key of ['F7','','Alt+Shift+J']){
   assert.equal(f.K.bind('insertStep',key).ok,true);assert.equal(await gesture(),false);
 }
 assert.equal(f.K.reset('insertStep').ok,true);assert.ok(await gesture());
});

test('a blocked caption gets an actionable hint, even when another connection is optimal',async()=>{
 const f=await session({optimizeResult:{changed:0,unchanged:1,skipped:1,reasons:{obstructed:1}}});
 assert.equal(await f.K.run('optimizeConnections'),false);
 assert.match(f.notices.at(-1),/more space for the arrows and labels/);
});
