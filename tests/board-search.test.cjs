/* No real files or accounts: exercise production scan, boundaries, and MV3
 * wire with a disposable handle tree. The paired browser test uses real OPFS. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto').webcrypto;
const src=n=>fs.readFileSync(path.resolve(__dirname,'../extension',n),'utf8');
const load=(ctx,name)=>vm.runInContext(src(name),ctx,{filename:name});
const context=()=>vm.createContext({Blob,TextDecoder,TextEncoder,crypto,Intl,URL,AbortController,navigator:{},setInterval,clearInterval,setTimeout,clearTimeout,console});
const env=context();load(env,'workspace-core.js');load(env,'workspace.js');
const {Manager,blankScene}=env.RevWorkspaceCore,search=env.RevBoardSearch;
const text=(id,value,extra={})=>({id,type:'text',text:value,x:1,y:2,width:3,height:4,...extra});
const board=(...elements)=>({...blankScene(),elements});
const code=c=>e=>e.code===c;
const plain=v=>JSON.parse(JSON.stringify(v));
function fixture(){
  const calls=[],handles=new Map(),opts={permission:'granted'},id=crypto.randomUUID();
  function make(p,kind,data){
    const h={kind,path:p,name:p.split('/').at(-1),data,children:new Map(),
      async queryPermission(){return opts.permission;},
      async resolve(other){return other.alias?null:other.path.split('/');},
      async *entries(){calls.push(['list',p]);if(h.error)throw h.error;yield* h.children.entries();},
      async getDirectoryHandle(n){const d=h.children.get(n);if(!d)throw new DOMException('missing','NotFoundError');return d;},
      async getFile(){calls.push(['file',p]);if(h.error)throw h.error;
        if(h.custom)return h.custom();
        const blob=new Blob([typeof h.data==='string'?h.data:JSON.stringify(h.data)]);
        return {size:blob.size,arrayBuffer:async()=>{calls.push(['bytes',p]);return blob.arrayBuffer();}};}
    };
    handles.set(p,h);return h;
  }
  const root=make('','directory');
  function file(p,data){
    let dir=root;
    const parts=p.split('/');
    for(const part of parts.slice(0,-1)){
      const prefix=dir.path?dir.path+'/'+part:part;
      if(!dir.children.has(part))dir.children.set(part,make(prefix,'directory'));
      dir=dir.children.get(part);
    }
    const h=make(p,'file',data);dir.children.set(h.name,h);return h;
  }
  const row={id,name:'Local',handle:root};
  const manager=new Manager(null,row);
  return {manager,row,file,calls,opts,handles,read:()=>calls.filter(([op])=>op==='bytes').map(([,p])=>p)};
}
test('literal, normalized visible text, mid-word wraps and frame names only; no metadata or deleted text',()=>{
  const els=[text('a','Café  +  [4]\ncase'),text('wrap','Comple\nment',{originalText:'Complement'}),
    {type:'rectangle',id:'parent',name:'not indexed'},text('bound','Complement and complement',{containerId:'parent'}),
    {type:'frame',id:'named',name:'Complement frame'},text('removed','Complement',{isDeleted:true}),
    text('secret','Updated',{originalText:'Complement'}),text('deleted-parent','Complement',{containerId:'removed'}),
    text('hidden','Complement',{opacity:0}),{type:'image',id:'image',link:'Complement',text:'Complement',customData:{x:'Complement'}}];
  const hits=q=>plain(search.matches(els,search.query(q))).map(x=>x.id);
  assert.deepEqual(hits('   CAFE\u0301 + [4]  CASE'),['a']);
  assert.deepEqual(hits('complement'),['wrap','bound','named']);
  assert.deepEqual(hits('.*'),[]);assert.deepEqual(hits('not indexed'),[]);
  assert.equal(search.query('  '),null);
  assert.throws(()=>search.query('a'.repeat(129)),code('INVALID_PATH'));
  assert.throws(()=>search.matches([text('a','yes'),text('a','no')],search.query('yes')),code('INVALID_SCENE'));
});
test('recursive scoped scan reads no hidden/auxiliary paths, links, drafts, excluded live boards or attachments',async()=>{
  const f=fixture(),needle='補體',ok=board(text('a',needle),text('b',needle));
  for(const n of ['Course/1/Notes.excalidraw','Course/2/Notes.EXCALIDRAW','Course/live.excalidraw',
    'Course/.hidden.excalidraw','Course/other.json','Course/Reference.pdf','Course2/outside.excalidraw','Other.excalidraw',
    ...['.git','.excalidraw-revamped-trash','Trash','Excalidraw Revamped Trash','$RECYCLE.BIN','__pycache__','node_modules','__MACOSX'].map(d=>'Course/'+d+'/x.excalidraw')])f.file(n,ok);
  const scan=()=>f.manager.searchBoards(needle,{dir:'Course',open:['Course/live.excalidraw']});
  const a=await scan();
  assert.deepEqual(f.read(),['Course/1/Notes.excalidraw','Course/2/Notes.EXCALIDRAW']);
  assert.equal(a.boards,2);assert.equal(a.matches.length,4);assert.equal(a.skipped,0);
  assert.equal(new Set(a.matches.map(h=>h.path+'#'+h.id)).size,4);
  assert.deepEqual(plain(await scan()),plain(a));
  assert.equal(f.read().length,4,'a new query must read fresh bytes');
  assert.equal(f.calls.some(([,p])=>p.includes('Trash')||p.includes('.git')),false);
  await assert.rejects(f.manager.searchBoards(needle,{dir:'../Course'}),code('INVALID_PATH'));
  await assert.rejects(f.manager.searchBoards(needle,{dir:'Course/Trash'}),code('INVALID_PATH'));
  await assert.rejects(f.manager.searchBoards(needle,{dir:'Course/.hidden'}),code('INVALID_PATH'));
});
test('normal drawing folders named Drafts, Attachments and Backup work as scopes and descendants',async()=>{
  const f=fixture(),needle='Working label',ok=board(text('a',needle));
  const dirs=['Drafts','Attachment','Attachments','Backup','Backups','Course/Drafts/Backup'];
  const boards=dirs.map(dir=>dir+'/Notes.excalidraw');
  for(const p of boards)f.file(p,ok);
  for(const name of ['.hidden','Trash','.excalidraw-revamped-trash','$RECYCLE.BIN','System Volume Information']){
    const dir='Drafts/'+name;
    f.file(dir+'/Other.excalidraw',ok);
    await assert.rejects(f.manager.searchBoards(needle,{dir}),code('INVALID_PATH'));
  }
  f.file('Attachments/image.png',ok);
  const root=await f.manager.searchBoards(needle);
  assert.deepEqual(plain(root.matches).map(r=>r.path).sort(),boards.slice().sort());
  assert.deepEqual(f.read().sort(),boards.slice().sort());
  for(const [i,dir] of dirs.entries()){
    const scoped=await f.manager.searchBoards(needle,{dir});
    assert.deepEqual(plain(scoped.matches).map(r=>r.path),[boards[i]]);
  }
});
test('stale same-size rewrite changes digest; minimal snippet never returns files, full text, raw metadata, links or extra fields',async()=>{
  const f=fixture(),prefix='a'.repeat(100)+'📘'.repeat(30),suffix='b'.repeat(100);
  const h=f.file('A.excalidraw',{...board(text('id',prefix+'Hit'+suffix,{link:'private URL'})),files:{attachment:'bytes'},customData:{secret:true}});
  const one=await f.manager.searchBoards('HIT');
  const hit=one.matches[0];
  assert.match(hit.revision,/^\d+:[a-f0-9]{64}$/);
  assert.ok(hit.before.length<=36&&hit.after.length<=56);
  assert.deepEqual(Object.keys(hit).sort(),['after','before','hit','id','path','revision']);
  assert.doesNotMatch(JSON.stringify(one),/secret|private URL|attachment|bytes/);
  h.data.elements[0].text=prefix+'HIT'+suffix;
  const two=await f.manager.searchBoards('hit');
  assert.notEqual(two.matches[0].revision,hit.revision);
  assert.equal(two.matches[0].revision.split(':')[0],hit.revision.split(':')[0]);
  h.data.elements[0].text=prefix+'NEW'+suffix;
  assert.equal((await f.manager.searchBoards('hit')).matches.length,0);
});
test('empty query is inert; revoked permissions and a moved handle abort rather than leaking partial matches',async()=>{
  const f=fixture(),a=f.file('A.excalidraw',board(text('one','word'))),b=f.file('B.excalidraw',a.data);
  assert.equal((await f.manager.searchBoards('  ')).boards,0);assert.equal(f.calls.length,0);
  f.opts.permission='denied';await assert.rejects(f.manager.searchBoards('word'),code('PERMISSION'));
  assert.equal(f.calls.length,0);
  f.opts.permission='granted';b.alias=true;await assert.rejects(f.manager.searchBoards('word'),code('PERMISSION'));
  assert.deepEqual(f.read(),['A.excalidraw']);
  b.alias=false;
  await assert.rejects(f.manager.searchBoards('word',{onProgress:()=>{f.opts.permission='denied';}}),code('PERMISSION'));
  assert.deepEqual(f.read(),['A.excalidraw','A.excalidraw']);
});
test('oversize rejected before reading; invalid, disappearing and duplicate-ID boards do not hide other results',async()=>{
  const f=fixture();let materialized=false;
  f.file('A.excalidraw',null).custom=async()=>({size:32*1024*1024+1,arrayBuffer(){materialized=true;}});
  f.file('B.excalidraw','{broken');f.file('C.excalidraw',null).error=new DOMException('gone','NotFoundError');
  f.file('D.excalidraw',board(text('bad','word'),text('bad','word')));
  f.file('E.excalidraw',board(text('good','word')));f.file('Folder/X.excalidraw',null);
  f.handles.get('Folder').error=new DOMException('unplugged','NotReadableError');
  const hits=await f.manager.searchBoards('word');
  assert.equal(materialized,false);assert.equal(hits.oversized,1);assert.equal(hits.skipped,4);
  assert.equal(hits.matches.length,1);assert.equal(hits.matches[0].id,'good');
});
test('cancellation during read and before dispatch stops further materialization and suppresses results',async()=>{
  const f=fixture(),ctrl=new AbortController(),data=board(text('one','word'));
  f.file('A.excalidraw',null).custom=()=>{const b=new Blob([JSON.stringify(data)]);return {size:b.size,arrayBuffer(){ctrl.abort();return b.arrayBuffer();}};};
  f.file('B.excalidraw',data);
  for(let i=0;i<2;i++)await assert.rejects(f.manager.searchBoards('word',{signal:ctrl.signal}),code('CANCELLED'));
  assert.deepEqual(f.calls,[['list',''],['file','A.excalidraw']]);
});
test('bounded reads and matches, with counts and explicit truncation rather than false completeness',async()=>{
  const f=fixture();
  for(let i=0;i<1111;i++)f.file('Course/'+i+'.excalidraw',board(text('id','one')));
  let records=[];
  const all=await f.manager.searchBoards('xyz',{onProgress:n=>records.push(n)});
  assert.equal(all.boards,1024);assert.equal(all.limited,true);assert.equal(f.read().length,1024);
  assert.ok(records.length>0&&records.every((n,i)=>n>0&&(!i||n>=records[i-1])));
  const some=await f.manager.searchBoards('one');
  assert.equal(some.matches.length,150);assert.equal(some.limited,true);
  assert.equal(some.matches[149].path,'Course/149.excalidraw');
  const many=fixture();
  many.file('Huge.excalidraw',board(...Array.from({length:3500},(_,i)=>text('x'+i,'one'))));
  const hits=await many.manager.searchBoards('one');assert.equal(hits.matches.length,150);assert.equal(hits.limited,true);
});
test('shipped isolated RPC and worker port: progress is count-only, tab scoping enforced, disconnect cancels work',async()=>{
  const f=fixture(),ctx=context(),ui=context(),event=()=>({list:[],addListener(fn){this.list.push(fn);},fire(...args){for(const fn of this.list)fn(...args);}});
  const id='local-fixture-extension',getURL=n=>'chrome-extension://'+id+'/'+n,packets=[];
  const sender={id,frameId:0,tab:{id:7},url:'https://excalidraw.com/'};
  const db={get:async(t,k)=>t==='roots'&&k===f.row.id?f.row:t==='meta'&&k==='lastWorkspace'?f.row.id:undefined};
  ctx.chrome={runtime:{id,getURL,onConnect:event(),onMessage:event(),onInstalled:event(),onStartup:event(),onUpdateAvailable:event()},
    storage:{session:{get:async()=>({})}},tabs:{onRemoved:event()},action:{onClicked:event()}};
  ctx.importScripts=(...ns)=>{for(const n of ns){load(ctx,n);if(n==='workspace-core.js')ctx.RevWorkspaceCore.Database.open=async()=>db;}};
  load(ctx,'workspace-worker.js');
  const packet={op:'searchBoards',id:f.row.id,args:['secret',{dir:''}]};
  for(const extra of [{frameId:1},{url:sender.url+'#room=public'},{id:'wrong-extension'}])
    await assert.rejects(ctx.handle({...sender,...extra},packet,new AbortController()),code('PERMISSION'));
  await assert.rejects(ctx.handle(sender,{...packet,id:null},new AbortController()),code('NO_WORKSPACE'));
  assert.deepEqual(f.calls,[]);
  const connect=({name})=>{
    let active=true;
    const client={name,onMessage:event(),onDisconnect:event()},worker={name,sender,onMessage:event(),onDisconnect:event()};
    client.postMessage=p=>queueMicrotask(()=>active&&worker.onMessage.fire(plain(p)));
    worker.postMessage=p=>{packets.push(plain(p));queueMicrotask(()=>active&&client.onMessage.fire(plain(p)));};
    worker.disconnect=client.disconnect=()=>{if(active){active=false;worker.onDisconnect.fire();client.onDisconnect.fire();}};
    ctx.chrome.runtime.onConnect.fire(worker);
    return client;
  };
  ui.window=ui;ui.top=ui;ui.document={};ui.chrome={runtime:{id,getURL,connect,onMessage:event()}};
  load(ui,'workspace.js');
  const wire=await ui.RevWorkspace.open();
  f.file('A.excalidraw',board(text('one','secret')));
  f.file('B.excalidraw',board(text('two','secret')));
  const counts=[],reply=await wire.searchBoards('secret',{onProgress:n=>counts.push(n)});
  assert.equal(reply.matches.length,2);assert.equal(counts[0],1);
  assert.deepEqual(packets.filter(p=>p.t==='board-count'),counts.map(count=>({t:'board-count',count})));
  f.calls.length=0;
  const ctrl=new AbortController();
  await assert.rejects(wire.searchBoards('secret',{signal:ctrl.signal,onProgress:()=>ctrl.abort()}),code('CANCELLED'));
  await new Promise(r=>setTimeout(r,5));assert.deepEqual(f.read(),['A.excalidraw']);
});
