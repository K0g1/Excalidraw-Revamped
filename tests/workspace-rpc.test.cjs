/* Defensive unit checks for the shipped internal dispatch and large JSON framing.
 * No browser profile or user content is read and no real route or requests are sent. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto').webcrypto,dir=path.resolve(__dirname,'../extension');
const listeners=()=>({list:[],addListener(fn){this.list.push(fn);}});
function harness(){
 const id='test-extension-id',ext='chrome-extension://'+id+'/',tabsCreated=[],tabUpdates=[],notices=[],vals=new Map(),session={},contexts=[];
 const db={
  get:async(t,k)=>vals.get(t+JSON.stringify(k)),
  put:async(t,k,v)=>{vals.set(t+JSON.stringify(k),structuredClone(v));},del:async(t,k)=>vals.delete(t+JSON.stringify(k)),
  prefix:async(t,keys)=>[...vals].filter(([k])=>k.startsWith(t)&&keys.every((v,i)=>JSON.parse(k.slice(t.length))[i]===v)).map(([,v])=>structuredClone(v)),
  all:async(t)=>[...vals].filter(([k])=>k.startsWith(t)).map(([,v])=>structuredClone(v))
 };
 const chrome={
  action:{onClicked:listeners()},
  runtime:{id,getURL:p=>ext+p,onConnect:listeners(),onMessage:listeners(),onInstalled:listeners(),onStartup:listeners(),onUpdateAvailable:listeners(),getContexts:async()=>contexts},storage:{session:{get:async k=>({[k]:session[k]}),set:async v=>Object.assign(session,v)}},
  windows:{update:async()=>{}},
  tabs:{onRemoved:listeners(),create:async o=>{tabsCreated.push(o);return {id:200+tabsCreated.length};},update:async(id,update)=>{tabUpdates.push({id,update});return {id,windowId:1};},sendMessage:async(...args)=>{notices.push(args);},get:async i=>({id:i})}
 };
 const ctx=vm.createContext({chrome,crypto,Blob,TextDecoder,URL,AbortController,Intl,setTimeout,clearTimeout,navigator:{},console});
 const load=n=>vm.runInContext(fs.readFileSync(path.join(dir,n),'utf8'),ctx,{filename:n});
 ctx.importScripts=(...names)=>{for(const n of names){load(n);if(n==='workspace-core.js')ctx.RevWorkspaceCore.Database.open=async()=>db;}};
 load('workspace-worker.js');
 const sender={id,url:'https://excalidraw.com/',frameId:0,documentId:'doc-1',tab:{id:7,windowId:1}};
 // Chrome offers a message to all listeners. The typed handlers which do
 // not own it must neither respond nor hold its async response channel.
 const dispatch=(message,source,reply)=>{
  let replies=0;
  const results=chrome.runtime.onMessage.list.map(fn=>fn(message,source,value=>{
   assert.equal(++replies,1,'More than one listener replied to a typed message.');
   reply(value);
  }));
  assert.ok(results.filter(x=>x===true).length<=1,'More than one listener held the typed response channel.');
  return results.includes(true);
 };
 return {ctx,chrome,db,ext,tabsCreated,tabUpdates,notices,sender,contexts,dispatch,call:(op,args=[],workspace=null,src=sender)=>ctx.handle(src,{op,id:workspace,args},new AbortController())};
}
test('accepts only the extension’s top-frame private canvas; rejects shared or other surfaces',async()=>{
 const h=harness();assert.equal(h.ctx.trustedSite(h.sender),true);
 for(const extra of [{id:'other'},{tab:null},{frameId:1},{url:'https://example.org/'},{url:'https://excalidraw.com/#room=shared'},{url:'https://excalidraw.com/?json=shared'},{url:'https://excalidraw.com/?unknown=1'},{url:'https://excalidraw.com/elsewhere'}]){
  assert.equal(h.ctx.trustedSite({...h.sender,...extra}),false);
  await assert.rejects(h.call('state',[],null,{...h.sender,...extra}),e=>e.code==='PERMISSION');
 }
 await assert.rejects(h.call('unknown-operation'),e=>e.code==='UNSUPPORTED');
 assert.equal((await h.call('state')).activeId,null);
});
test('picker tickets are scoped to the creating document and extension tab; unrelated route cannot complete',async()=>{
 const h=harness(),ticket=crypto.randomUUID();let result=await h.call('beginPick',['pick',ticket]);
 assert.equal(result.ticket,ticket);assert.equal(h.tabsCreated[0].url,h.ext+'workspace-picker.html#'+ticket);
 assert.equal((await h.call('pickerStatus',[ticket])).state,'pending');
 await assert.rejects(h.call('pickerStatus',[ticket],null,{...h.sender,documentId:'different'}),e=>e.code==='CANCELLED');
 await assert.rejects(h.call('beginPick',['pick',crypto.randomUUID()]),e=>e.code==='BUSY');
 const select={...h.sender,url:h.ext+'workspace-picker.html#'+ticket,tab:{id:201,windowId:1}},receive=h.dispatch;
 const message={type:'revamped-picker-v1',action:'prepare',ticket};
 assert.equal(receive(message,h.sender,()=>{}),false); // a site content script is not a picker page
 const ask=(data,source)=>new Promise(resolve=>{const accepted=receive(data,source,resolve);assert.equal(accepted,true);});
 assert.equal((await ask(message,select)).result.mode,'pick');assert.equal((await ask(message,{...select,tab:{id:99}})).ok,false);
 await ask({...message,action:'cancel'},select);result=await h.call('pickerStatus',[ticket]);assert.equal(result.state,'cancel');
 assert.equal(h.notices[0][0],7);assert.equal(h.notices[0][2].documentId,'doc-1');
 assert.equal((await ask(message,select)).ok,false);
});
test('framing round-trips a multi-part Unicode scene and rejects incomplete payloads',async()=>{
 const h=harness(),v={elements:[{type:'text',text:'📘à'.repeat(490000)}]},wire=h.ctx.RevWorkspaceWire;
 const packets=[];await wire.transmit({postMessage:p=>packets.push(structuredClone(p))},v);assert.ok(packets.length>3);let value,err;
 const receive=wire.receiver(x=>{value=x;},e=>{err=e;});for(const packet of packets)receive(packet);
 assert.equal(err,undefined);assert.equal(value.elements[0].text,v.elements[0].text);
 let bad;const parse=wire.receiver(()=>assert.fail('should not dispatch incomplete request'),e=>{bad=e;});parse({t:'start',n:10});parse({t:'part',s:'123'});parse({t:'end'});assert.equal(bad.code,'PROTOCOL');
 const invalid=wire.receiver(()=>assert.fail('invalid request dispatched'),e=>{bad=e;});invalid({t:'start',n:1024**4});assert.equal(bad.code,'PROTOCOL');
});

test('closing a successful picker no longer retires the session document; active keeper is reused',async()=>{
 const h=harness(),t1=crypto.randomUUID(),workspaceId=crypto.randomUUID();
 await h.call('beginPick',['pick',t1]);
 await h.db.put('roots',workspaceId,{id:workspaceId,name:'Fixture'});
 const select={...h.sender,url:h.ext+'workspace-picker.html#'+t1,tab:{id:201,windowId:1}};
 const ask=(source,ticket,action,extra={})=>new Promise(resolve=>assert.equal(h.dispatch({type:'revamped-picker-v1',action,ticket,...extra},source,resolve),true));
 const finished=await ask(select,t1,'finish',{workspaceId});assert.equal(finished.result.keep,true);
 assert.equal((await h.call('pickerStatus',[t1])).state,'done');
 assert.deepEqual(h.tabUpdates.map(x=>[x.id,x.update.url||null,x.update.active||null]),[[201,h.ext+'workspace-picker.html#companion',null],[7,null,true]]);
 h.contexts.push({tabId:201,frameId:0,documentUrl:h.ext+'workspace-picker.html#companion'});
 const t2=crypto.randomUUID(),alternate={...h.sender,tab:{id:17,windowId:1}};
 await h.call('beginPick',['permission',t2],workspaceId,alternate);
 assert.equal(h.tabsCreated.length,1);assert.equal(h.tabUpdates.at(-1).id,201);assert.equal(h.tabUpdates.at(-1).update.url,h.ext+'workspace-picker.html#'+t2);
 const second={...select,url:h.ext+'workspace-picker.html#'+t2};
 assert.equal((await ask(second,t2,'prepare')).result.reused,true);
 assert.equal((await ask(second,t2,'cancel')).result.keep,true);
 assert.equal(h.tabUpdates.at(-1).id,17);
 const keeper={...select,url:h.ext+'workspace-picker.html#companion'};
 assert.equal((await ask(keeper,'','return')).ok,true);
 const third=crypto.randomUUID();h.contexts.length=0;await h.call('beginPick',['pick',third]);
 assert.equal(h.tabsCreated.length,2,'a user-navigated or closed tab must not be hijacked');
});


test('the local organizer cannot intercept picker replies or expose workspace state',async()=>{
 const h=harness(),p={x:0,y:0,width:80,height:40,fontSize:18},graph={
  nodes:[{id:'root',...p},{id:'leaf',...p}],edges:[{id:'edge',source:'root',target:'leaf'}],obstacles:[]
 };
 const message={type:'exr.organize.geometry.v1',graph};
 for (const [sender,want] of [[h.sender,true],[{...h.sender,frameId:5,url:h.ext+'editor-pane.html'},true],[{...h.sender,id:'external-origin'},false],[{...h.sender,url:h.sender.url+'#shared'},false],[{...h.sender,frameId:2,url:h.ext+'pdf-pane.html'},false]]){
  let result;
  assert.equal(h.dispatch(message,sender,r=>{result=r}),false,'pure geometry must not open an asynchronous picker channel');
  assert.equal(result.ok,want);
  if(want){assert.equal(result.positions.length,2);assert.equal(result.routes.length,1);}
 }
 assert.equal(h.tabsCreated.length,0);assert.equal((await h.call('state')).activeId,null);
});

test('same-tab reload remembers its own file and root; fresh tabs fall back to durable workspace state',async()=>{
  const h=harness(),id=crypto.randomUUID(),second=crypto.randomUUID();
  for(const [k,n] of [[id,'First workspace'],[second,'Second workspace']])await h.db.put('roots',k,{id:k,name:n});
  const tab7=h.sender,tab8={...tab7,tab:{...tab7.tab,id:8},documentId:'other'},fresh={...tab7,tab:{...tab7.tab,id:9},documentId:'fresh'};
  await h.call('use',[id],null,tab7);await h.call('setUiSession',[{primary:'A.excalidraw'}],id,tab7);
  await h.call('use',[id],null,tab8);await h.call('setUiSession',[{primary:'B.excalidraw'}],id,tab8);
  assert.equal((await h.call('getUiSession',[],id,{...tab7,documentId:'reload'})).primary,'A.excalidraw');
  assert.equal((await h.call('getUiSession',[],id,fresh)).primary,'B.excalidraw');
  await h.call('use',[second],null,tab8);await h.call('setUiSession',[{primary:'Z.excalidraw'}],second,tab8);
  assert.equal((await h.call('state',[],null,tab7)).activeId,id);
  assert.equal((await h.call('state',[],null,tab8)).activeId,second);
  assert.equal((await h.call('state',[],null,fresh)).activeId,second);
});

test('a verified edit on an older tab becomes the new-tab target; an out-of-order earlier save cannot steal it back',async()=>{
  const h=harness(),id=crypto.randomUUID(),second=crypto.randomUUID(),now=Date.now();
  for(const [i,n] of [[id,'Current'],[second,'Other']])await h.db.put('roots',i,{id:i,name:n});
  const a=h.sender,b={...a,tab:{...a.tab,id:15},documentId:'b'},newTab={...a,tab:{...a.tab,id:19},documentId:'new'};
  await h.call('setUiSession',[{primary:'Old.excalidraw',_activityAt:now-20}],id,a);
  await h.call('setUiSession',[{primary:'Other.excalidraw',_activityAt:now-10}],second,b);
  assert.equal((await h.call('state',[],null,newTab)).activeId,second);
  await h.call('setUiSession',[{primary:'Old.excalidraw',_activityAt:now}],id,a);
  await h.call('setUiSession',[{primary:'Other.excalidraw',_activityAt:now-3}],second,b);
  assert.equal((await h.call('state',[],null,newTab)).activeId,id);
  assert.equal((await h.call('getUiSession',[],id,newTab)).primary,'Old.excalidraw');
  assert.equal((await h.call('state',[],null,b)).activeId,second);
});

test('two browser tabs may keep different cameras for the same file; a late camera-only checkpoint cannot steal new-tab state',async()=>{
  const h=harness(),id=crypto.randomUUID(),other=crypto.randomUUID(),now=Date.now()-50;
  for(const key of [id,other])await h.db.put('roots',key,{id:key,name:'Disposable workspace'});
  const a=h.sender,b={...a,tab:{...a.tab,id:15},documentId:'b'},fresh={...a,tab:{...a.tab,id:19},documentId:'c'};
  const board='same.excalidraw',record=(x,t)=>({primary:board,cameras:[[board,[x,x+2,1.75]]],_activityAt:t});
  await h.call('setUiSession',[record(10,now)],id,a);
  await h.call('setUiSession',[record(30,now+1)],id,b);
  await h.call('setUiSession',[record(13,now)],id,a); // later storage completion, older navigation
  const read=async(s,ws=id)=>(await h.call('getUiSession',[],ws,s)).cameras?.[0]?.[1]?.[0];
  assert.equal(await read({...a,documentId:'reload-A'}),13);
  assert.equal(await read({...b,documentId:'reload-B'}),30);assert.equal(await read(fresh),30);
  await h.call('setUiSession',[record(-200,now+3)],other,b);
  assert.equal(await read(fresh,other),-200);assert.equal(await read(fresh,id),30);
  assert.equal(await read(a,id),13);
});

test('the recovery menu uses the caller tab, ignores actor overrides and isolates unrelated workspaces',async()=>{
  const h=harness(),id=crypto.randomUUID(),other=crypto.randomUUID(),a=h.sender,b={...a,tab:{...a.tab,id:22}};
  for(const k of [id,other])await h.db.put('roots',k,{id:k,name:'Fixture',handle:{}});
  const p='Absent/Draft.excalidraw',scene=h.ctx.RevWorkspaceCore.blankScene();
  const receipt=await h.call('keepDraft',[p,scene,'1:'+'a'.repeat(64)],id,a);
  const [own]=await h.call('listCanvasBackups',[],id,a);
  assert.equal(own.token,'draft:'+receipt.token);
  assert.equal((await h.call('listCanvasBackups',[],other,a)).length,0);
  const fake=(await h.ctx.draftActor(a)).actor;
  assert.equal((await h.call('listCanvasBackups',[fake],id,b)).length,0);
  await assert.rejects(h.call('recoverCanvas',[own.token,fake],id,b),e=>e.code==='BUSY');
  assert.equal((await h.call('getDraft',[p],id,a)).token,receipt.token);
  h.chrome.tabs.get=async()=>{throw Error('tab closed');};
  const [orphan]=await h.call('listCanvasBackups',[],id,b);
  assert.equal(orphan.path,p);assert.equal(orphan.token,own.token);
  assert.ok(!('actor' in orphan)&&!('blob' in orphan)&&!('scene' in orphan));
});
