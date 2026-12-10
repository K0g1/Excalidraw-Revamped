'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(p.join(__dirname,'../extension/keyboard.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r)),KEY='exr.keyboard.v1';
async function session({mac=false,pane='primary',overrides={},delay=false,profile=null,scene=null,selected=null}={}){
 let ready;const gate=delay?new Promise(r=>{ready=r;}):null;
 const log=[],events=new Map(),writes=[],native={matches:()=>false},saved=profile||{overrides,settings:{resizeStep:30}};
 const box={id:'a',type:'rectangle',x:5,y:5,width:110,height:60,groupIds:[],boundElements:[]};
 const board={selectedElementIds:Object.fromEntries((selected||['a','aL']).map(id=>[id,true])),zoom:1},
   editor={getView:async()=>({...board}),getElements:async()=>scene||[box],
   async command(p,c){log.push([p,structuredClone(c)]);return c.type==='legacyScale'?true:{changed:1,skipped:0,reasons:{}};}};
 const doc={body:{},activeElement:native,querySelector:q=>q.includes('[data-exr-editor]')?native:null,
   addEventListener(){},createElement(){return {style:{},setAttribute(){},remove(){}}}};
 const ctx=vm.createContext({document:doc,structuredClone,performance,console,setTimeout,clearTimeout,RevEditor:editor,
   navigator:{platform:mac?'MacIntel':'Win32'},CustomEvent:class{},addEventListener(k,f){const q=events.get(k)||[];q.push(f);events.set(k,q);},dispatchEvent(){},
   chrome:{storage:{local:{get:async()=>{if(gate)await gate;return {[KEY]:saved};},set:async d=>{writes.push(d);}},onChanged:{addListener(){}}}}});
 ctx.parent=ctx;vm.runInContext(code,ctx);const K=ctx.RevKeyboard;
 K.init({getPane:()=>pane,isActive:()=>true,notify(){},appCommands:[{id:'app.example',label:'Example',category:'Workspace',defaultBinding:'F6'}],onAppCommand:id=>log.push(['app',id])});
 await tick();
 function press(code,key,d={}){
   const ev={key,code,altKey:true,isTrusted:true,getModifierState:()=>false,composedPath:()=>[native],...d,
     preventDefault(){this.defaultPrevented=true;},stopImmediatePropagation(){this.stopped=true;}};
   for(const f of events.get('keydown')||[])f(ev);return ev;
 }
 return {K,log,press,finish:()=>ready(),writes,row:id=>K.commands().find(x=>x.id===id)};
}
test('all four physical keyboard gestures dispatch exact mode and pane on Mac and Windows, with no repeat action',async()=>{
 for(const mac of [true,false])for(const pane of ['primary','secondary']){
  const f=await session({mac,pane});
  for(const [id,code,key,dir,mode,bind] of [
   ['scaleUp','KeyE',mac?'Dead':'e','up','both','Alt+E'],['scaleDown','KeyC',mac?'ç':'c','down','both','Alt+C'],
   ['grow','BracketRight',mac?'‘':']','up','shape','Alt+]'],['shrink','BracketLeft',mac?'“':'[','down','shape','Alt+[']]){
   assert.equal(f.row(id).binding,bind);const prior=f.log.length;assert.equal(f.press(code,key).stopped,true);
   await f.K.flush();const [at,info]=f.log.at(-1);assert.equal(at,pane);
   if(mode==='both')assert.deepEqual(info,{type:'scaleText',ids:['a','aL'],direction:dir,mode});
   else {assert.equal(info.type,'legacyScale');assert.equal(info.elements[0].width,dir==='up'?140:80);}
   assert.equal(f.log.length,prior+1);
   f.press(code,key,{repeat:true});f.press(code,key,{isComposing:true});f.press(code,key,{isTrusted:false});await f.K.flush();assert.equal(f.log.length,prior+1);
  }
 }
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
