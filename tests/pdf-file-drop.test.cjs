/* Synthetic native-drop and Chrome messaging adapters, actual on-disk fixtures.
 * The shipped client and worker run in separate JS worlds; no user files/network.
 * Tests also exercise bounded-port order, access controls and early disconnect. */
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs/promises'), sync=require('node:fs'), p=require('node:path'), os=require('node:os'), vm=require('node:vm');
const {webcrypto:crypto,randomBytes}=require('node:crypto');
const ext=p.resolve(__dirname,'../extension'), plain='https://excalidraw.com/';
const parse=x=>JSON.parse(JSON.stringify(x));
const event=()=>({fn:[],addListener(cb){this.fn.push(cb);},emit(...a){this.fn.forEach(cb=>cb(...a));}});
const tick=()=>new Promise(r=>setImmediate(r));
const code=c=>e=>e.code===c;
const problem=n=>new DOMException(n,n);
class Disk {
  constructor(path,opt,kind='directory'){this.path=path;this.kind=kind;this.name=p.basename(path);this.opt=opt;}
  async queryPermission({mode}){return this.opt[mode];}
  async isSameEntry(other){return this.path===other?.path;}
  async resolve(other){const rel=p.relative(await fs.realpath(this.path),await fs.realpath(other.path));return rel==='..'||rel.startsWith('..'+p.sep)||p.isAbsolute(rel)?null:rel?rel.split(p.sep):[];}
  async at(name,kind,create){
    const path=p.join(this.path,name);let stat;
    try{stat=await fs.stat(path);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(!stat&&create){if(kind==='file')await fs.writeFile(path,'',{flag:'wx'});else await fs.mkdir(path);stat=await fs.stat(path);}
    if(!stat)throw problem('NotFoundError');
    if((stat.isDirectory()?'directory':'file')!==kind)throw problem('TypeMismatchError');
    return new Disk(path,this.opt,kind);
  }
  getFileHandle(n,o={}){return this.at(n,'file',o.create);}
  getDirectoryHandle(n,o={}){return this.at(n,'directory',o.create);}
  async *entries(){for(const n of await fs.readdir(this.path)){const path=p.join(this.path,n),s=await fs.stat(path);yield [n,new Disk(path,this.opt,s.isDirectory()?'directory':'file')];}}
  async getFile(){this.opt.opened.push(this.path);return new Blob([await fs.readFile(this.path)]);}
  async createWritable({mode}){
    assert.equal(mode,'exclusive'); if(this.opt.readwrite!=='granted')throw problem('NotAllowedError');
    let pending=null;const owner=this;
    return {async write(blob){if(owner.opt.beforeWrite)await owner.opt.beforeWrite(owner.path);pending=Buffer.from(await blob.arrayBuffer());},
      async close(){await fs.writeFile(owner.path,pending);},async abort(){pending=null;}};
  }
  async removeEntry(n,{recursive}){assert.equal(recursive,false);const path=p.join(this.path,n);if((await fs.stat(path)).isDirectory())await fs.rmdir(path);else await fs.unlink(path);}
}
function dbStore(){
  const rows=new Map(),get=t=>{if(!rows.has(t))rows.set(t,new Map());return rows.get(t);};
  return {get:async(t,k)=>get(t).get(JSON.stringify(k)),put:async(t,k,v)=>{get(t).set(JSON.stringify(k),v);},del:async(t,k)=>get(t).delete(JSON.stringify(k)),all:async t=>[...get(t).values()],
    prefix:async(t,keys)=>[...get(t)].filter(([k])=>keys.every((v,i)=>JSON.parse(k)[i]===v)).map(([,v])=>v)};
}
function wires(sender,workers,observe){
  let dead=false;const pair=[0,1].map(()=>({onMessage:event(),onDisconnect:event()}));
  for(let i=0;i<2;i++){
    const other=pair[1-i];
    pair[i].postMessage=pkt=>{if(dead)throw Error('Port closed');const copy=parse(pkt);
      setImmediate(()=>{if(!dead){observe(i?'fromWorker':'toWorker',copy);other.onMessage.emit(copy);}});};
    pair[i].disconnect=()=>{if(dead)return;dead=true;setImmediate(()=>pair.forEach(port=>port.onDisconnect.emit()));};
  }
  return name=>{pair[0].name=pair[1].name=name;pair[1].sender=sender;workers.emit(pair[1]);return pair[0];};
}
class Gesture {constructor(items,{trusted=true,type='drop',types=['Files']}={}){this.type=type;this.isTrusted=trusted;this.dataTransfer={types,items};}}
function item(name,bytes,mode='desktop'){
  const f=new File([bytes],name);return {kind:'file',getAsFile:()=>f,
    webkitGetAsEntry:()=>mode==='desktop'?{isFile:true}:mode==='directory'?{isDirectory:true}:null,
    getAsFileSystemHandle:()=>Promise.resolve(mode==='fallback'?{kind:'file'}:null)};
}
async function fixture(fn){
  const tmp=await fs.mkdtemp(p.join(os.tmpdir(),'rev-native-drop-')),root=p.join(tmp,'workspace');
  await fs.mkdir(root);const opt={read:'granted',readwrite:'granted',opened:[]},db=dbStore(),id='local-test-id',s={id,frameId:0,url:plain,documentId:'user-tab',tab:{id:10,windowId:1}};
  const workerChrome={runtime:{id,getURL:n=>'chrome-extension://'+id+'/'+n,onConnect:event(),onMessage:event()},tabs:{onRemoved:event()},storage:{session:{}}};
  const sandbox={crypto,Blob,TextEncoder,TextDecoder,Uint8Array,DOMException,AbortController,Intl,URL,btoa,atob,setTimeout,clearTimeout,setInterval,clearInterval};
  const worker=vm.createContext({...sandbox,navigator:{},chrome:workerChrome});
  worker.importScripts=(...names)=>{for(const n of names)if(['workspace-core.js','workspace.js','workspace-drop-auth.js'].includes(n)){
    vm.runInContext(sync.readFileSync(p.join(ext,n),'utf8'),worker,{filename:n});
    if(n==='workspace-core.js')worker.RevWorkspaceCore.Database.open=async()=>db;
  }};
  vm.runInContext(sync.readFileSync(p.join(ext,'workspace-worker.js'),'utf8'),worker,{filename:'workspace-worker.js'});
  const m=await worker.RevWorkspaceCore.Manager.open(db);await m.attach(new Disk(root,opt));
  const packets=[],state={onPacket:null};
  function raw(name,src=s){return wires(src,workerChrome.runtime.onConnect,(way,pkt)=>{packets.push({way,t:pkt.t,offset:pkt.offset,length:typeof pkt.data==='string'?pkt.data.length:0});state.onPacket?.(way,pkt);})(name);}
  const runtime={id,onMessage:event(),connect:({name})=>raw(name)};
  const client=vm.createContext({...sandbox,document:{},window:{},File,DragEvent:Gesture,location:new URL(plain),chrome:{runtime}});client.window.top=client.window;
  vm.runInContext(sync.readFileSync(p.join(ext,'workspace.js'),'utf8'),client,{filename:'client/workspace.js'});
  const AUTH='revamped-private-drop-v1',getURL=workerChrome.runtime.getURL;
  const say=(sender,op,fields={})=>new Promise(resolve=>workerChrome.runtime.onMessage.emit({type:AUTH,op,...fields},sender,resolve));
  function importer(top=s){
    const source={...top,frameId:8,documentId:'private-'+top.tab.id,url:getURL('workspace-drop.html')},
      rt={id,getURL,onMessage:event(),connect:({name})=>raw(name,source)};
    const frame=vm.createContext({...sandbox,document:{},window:{top:{}},File,DragEvent:Gesture,location:new URL(source.url),chrome:{runtime:rt}});
    vm.runInContext(sync.readFileSync(p.join(ext,'workspace.js'),'utf8'),frame,{filename:'frame/workspace.js'});
    const grant=async (dir,count=1)=>{
      const {ok,token}=await say(top,'hello');assert.equal(ok,true);
      assert.equal((await say(source,'claim',{token})).ok,true);
      const a=await say(top,'batch',{token,id:m.activeId,dir,count});assert.equal(a.ok,true);return a.token;
    };
    return {source,frame,grant,async put(e,dir='',opts){
      const items=frame.RevWorkspaceDropFiles.capture(e);
      if(!items.items.length)return {imported:[],failed:items.failed,ignored:items.ignored};
      const t=await grant(dir,items.items.length);
      try{return await frame.RevWorkspaceDropFiles.upload(items,t,opts);}
      finally{await say(source,'revoke',{token:t});}
    }};
  }
  try{
    const ws=await client.RevWorkspace.open(),drop=importer(),other=importer({...s,documentId:'other-tab',tab:{id:11}});
    assert.equal(ws.importDroppedFiles,undefined);
    assert.equal(client.RevWorkspaceDropFiles,undefined);
    return await fn({ws,root,tmp,worker,m,opt,raw,packets,state,src:s,client,drop,other,say});
  }
  finally{await fs.rm(tmp,{recursive:true,force:true});}
}
function req(port,pkt){return new Promise((resolve,reject)=>{const prev=port.onMessage.fn;port.onMessage.fn=[r=>{port.onMessage.fn=prev;resolve(r);}];try{port.postMessage(pkt);}catch(e){reject(e);}});}
test('discovering visible files does not open their bytes; legacy board-only lookup and folder safety survive',()=>fixture(async({root,ws,opt})=>{
  await fs.mkdir(p.join(root,'Week'));await fs.writeFile(p.join(root,'Week','board.excalidraw'),'{}');await fs.writeFile(p.join(root,'Week','drawing.PDF'),'%PDF-1.7');
  await fs.writeFile(p.join(root,'Week','source.jsx'),'not executed');await fs.writeFile(p.join(root,'Week','.secret'),'invisible');
  const rows=parse(await ws.listEntries('Week'));
  assert.deepEqual(rows.map(r=>[r.name,r.fileType]),[['board.excalidraw','board'],['drawing.PDF','pdf'],['source.jsx','other']]);
  assert.ok(rows.every(r=>Object.keys(r).sort().join(',')==='fileType,kind,name,path'));
  assert.deepEqual(parse(await ws.list('Week')).map(r=>r.name),['board.excalidraw']);
  assert.deepEqual(parse(await ws.search('source')),[]);assert.equal((await ws.searchEntries('source'))[0].name,'source.jsx');
  assert.equal((await ws.entryInfo('Week/source.jsx')).fileType,'other');
  assert.equal((await ws.entryInfo('Week')).fileType,'folder');assert.equal((await ws.entryInfo('')).path,'');
  assert.deepEqual(opt.opened,[]);
  for(const op of [()=>ws.read('Week/drawing.PDF'),()=>ws.remove('Week/source.jsx'),()=>ws.move('Week/drawing.PDF',''),()=>ws.duplicate('Week/source.jsx'),()=>ws.rename('Week/drawing.PDF','New')]){
    await assert.rejects(op(),code('UNSUPPORTED'));
  }
  await assert.rejects(ws.remove('Week'),code('MIXED_FOLDER'));
}));
test('private drop theme sends only a boolean over the ready port, without retargeting or issuing another grant',async()=>{
  const sent=[],calls=[],events={},frame={isConnected:true,setAttribute(){},addEventListener:(k,f)=>events[k]=f,
    contentWindow:{postMessage(){}},remove(){this.isConnected=false;}};
  const container={append(n){n.parentElement=this;}},port={postMessage:msg=>sent.push(parse(msg)),close(){}};
  const world={window:{},location:{href:plain},document:{createElement:()=>frame},URL,setTimeout,clearTimeout,
    MessageChannel:class {constructor(){this.port1=port;this.port2={};}},
    chrome:{runtime:{getURL:k=>'chrome-extension://test/'+k,sendMessage:async m=>{
      calls.push(m.op);return {ok:true,token:'a'.repeat(64)};
    }}}};
  world.top=world.window;
  vm.runInNewContext(sync.readFileSync(p.join(ext,'workspace-drop-client.js'),'utf8'),world);
  const box=world.RevWorkspaceDrop.mount(container);
  try{
    box.scope({id:'private',dir:'Nested',label:'Into /Nested'});await events.load();
    box.theme(true);assert.deepEqual(sent.map(m=>m.type),['authenticate']);
    port.onmessage({data:{type:'ready'}});
    box.theme('false');box.theme(true);box.theme(false);
    assert.deepEqual(sent.filter(m=>m.type==='theme'),[{type:'theme',dark:true},{type:'theme',dark:false}]);
    assert.deepEqual(sent.filter(m=>m.type==='scope'),[{type:'scope',label:'Into /Nested',revision:1}]);
    assert.deepEqual(calls,['hello']);
  }finally{box.close();}
});
test('private drop theme requires the existing authenticated parent port and rejects malformed or unknown appearance messages',async()=>{
  const bindings={},calls=[],nodes=new Map(),dataset={},parent={};
  const frame={window:{addEventListener:(k,f)=>bindings[k]=f,removeEventListener:k=>delete bindings[k]},top:{},parent,
    location:{href:'chrome-extension://test/workspace-drop.html'},setTimeout,clearTimeout,
    document:{documentElement:{dataset},getElementById(k){if(!nodes.has(k))nodes.set(k,{setAttribute(){}});return nodes.get(k);}},
    chrome:{runtime:{getURL:k=>'chrome-extension://test/'+k,sendMessage:async m=>{calls.push(m.op);return {ok:true};}}}};
  vm.runInNewContext(sync.readFileSync(p.join(ext,'workspace-drop-frame.js'),'utf8'),frame);
  const connect=(source=parent,origin='https://excalidraw.com')=>{
    const port={start(){},close(){this.closed=true;},postMessage(m){this.reply=m.type;}};
    bindings.message({data:{kind:'excalidraw-revamped:private-drop-v1'},ports:[port],source,origin});return port;
  };
  assert.equal(connect({}).onmessage,undefined);assert.equal(connect(parent,'https://other.test').onmessage,undefined);
  const denied=connect();await denied.onmessage({data:{type:'theme',dark:true}});
  assert(denied.closed);assert.equal(dataset.theme,undefined);
  const live=connect();await live.onmessage({data:{type:'authenticate',token:'b'.repeat(64)}});
  assert.equal(live.reply,'ready');
  live.onmessage({data:{type:'scope',label:'Into /Archive',revision:7}});
  for(const bad of [null,0,1,'true',{},[true]])live.onmessage({data:{type:'theme',dark:bad}});
  live.onmessage({data:{type:'newer-message',dark:true}});
  assert.equal(dataset.theme,undefined);
  for(const dark of [true,false]){
    live.onmessage({data:{type:'theme',dark}});
    assert.equal(dataset.theme,dark?'dark':'light');assert.equal(nodes.get('drop-destination').textContent,'Into /Archive');
  }
  assert.deepEqual(calls,['claim']);
});
test('real on-disk multi-file copy: PDF, binary, arbitrary extension, zero-byte file, directory skip; source bytes exact',()=>fixture(async({ws,root,packets,opt,drop:dropper})=>{
  await fs.mkdir(p.join(root,'Nested'));const pdf=Buffer.concat([Buffer.from('%PDF-1.7\n'),randomBytes(811321)]),bin=Buffer.from([0,255,1,26,0]);
  const drop=new Gesture([item('Lect üre.PDF',pdf),item('image.raw',bin,'fallback'),item('inert.html','<b>literal bytes</b>'),item('EMPTY',''),item('directory','x','directory'),{kind:'string'}]);
  const changes=[];const r=await dropper.put(drop,'Nested',{onProgress:a=>changes.push(a)});
  assert.deepEqual(parse(r.failed),[]);assert.equal(r.ignored,2);assert.equal(r.imported.length,4);assert.equal(r.imported[0].fileType,'pdf');
  assert.deepEqual(await fs.readFile(p.join(root,'Nested','Lect üre.PDF')),pdf);assert.deepEqual(await fs.readFile(p.join(root,'Nested','image.raw')),bin);
  assert.equal(await fs.readFile(p.join(root,'Nested','inert.html'),'utf8'),'<b>literal bytes</b>');assert.equal((await fs.stat(p.join(root,'Nested','EMPTY'))).size,0);
  assert.ok(changes.filter(x=>x.index===0).length>=5);assert.ok(packets.filter(x=>x.t==='chunk').every(x=>x.length<=256*1024));
  opt.opened.length=0;await ws.listEntries('Nested');await ws.entryInfo('Nested/Lect üre.PDF');assert.deepEqual(opt.opened,[],'Import/listing never opens PDF for display');
  const bytes=await ws.readPdf('Nested/Lect üre.PDF');assert.deepEqual(Buffer.from(bytes),pdf);
  assert.ok(packets.filter(x=>x.t==='pull').length>=5);assert.deepEqual(await fs.readdir(root),['Nested']);
  await assert.rejects(ws.readPdf('Nested/inert.html'),code('UNSUPPORTED'));await assert.rejects(ws.read('Nested/EMPTY'),code('UNSUPPORTED'));
}));
test('existing filename, directory, and competing imports are never overwritten; last extension preserved',()=>fixture(async({ws,root,drop,other})=>{
  await fs.writeFile(p.join(root,'sample.tar.gz'),'original');await fs.mkdir(p.join(root,'paper.PDF'));
  const [a,b]=await Promise.all([drop.put(new Gesture([item('sample.tar.gz','a'),item('paper.PDF','x')]),''),other.put(new Gesture([item('sample.tar.gz','b')]))]);
  assert.equal(a.failed.length+b.failed.length,0);assert.deepEqual([a.imported[0].name,b.imported[0].name].sort(),['sample.tar (2).gz','sample.tar (3).gz']);
  assert.equal(await fs.readFile(p.join(root,'sample.tar.gz'),'utf8'),'original');
  assert.equal(await fs.readFile(p.join(root,a.imported[0].name),'utf8'),'a');assert.equal(await fs.readFile(p.join(root,b.imported[0].name),'utf8'),'b');
  assert.equal(a.imported[1].name,'paper (2).PDF');assert.ok((await fs.stat(p.join(root,'paper.PDF'))).isDirectory());
  await assert.rejects(ws.readPdf(a.imported[1].name),code('INVALID_PDF'));
}));
test('synthetic/non-drop/page-origin items, traversal, hidden names, reserved names, and escaped aliases cannot read/write',()=>fixture(async({ws,root,tmp,drop})=>{
  for(const g of [new Gesture([item('fake.txt','x')],{trusted:false}),new Gesture([item('fake.txt','x')],{type:'dragover'})])await assert.rejects(drop.put(g),code('PERMISSION'));
  await assert.rejects(drop.put(new Gesture([],{types:['text/uri-list']})),code('INVALID_FILE'));
  const none=await drop.put(new Gesture([item('web-generated.html','fake','page')]));
  assert.equal(none.ignored,1);assert.equal(none.imported.length,0);
  const bad=await drop.put(new Gesture(['../escape','bad\\name','.env','CON','a\u202ename'].map(n=>item(n,'x'))));
  assert.equal(bad.imported.length,0);assert.ok(bad.failed.every(x=>x.code==='INVALID_PATH'));
  const outside=p.join(tmp,'outside');await fs.mkdir(outside);await fs.writeFile(p.join(outside,'foreign.pdf'),'%PDF-1.7\nsecret');
  await fs.symlink(outside,p.join(root,'Alias'));
  for(const target of ['../outside','Alias']){
    const denied=await drop.put(new Gesture([item('not-written.txt','x')]),target);
    assert.equal(denied.imported.length,0);assert.ok(['INVALID_PATH','PERMISSION'].includes(denied.failed[0].code));
  }
  await assert.rejects(ws.readPdf('Alias/foreign.pdf'),code('PERMISSION'));assert.deepEqual(await fs.readdir(outside),['foreign.pdf']);
  const noMesh=await drop.put(new Gesture([item('nope','x')]),'Missing');assert.equal(noMesh.failed[0].code,'NOT_FOUND');
}));
test('permissions checked when committing and pulling: revoke during transfer and never write final bytes',()=>fixture(async({ws,root,opt,state,drop})=>{
  opt.readwrite='denied';const r=await drop.put(new Gesture([item('No.bin','no')]));
  assert.equal(r.failed[0].code,'PERMISSION');opt.readwrite='granted';
  state.onPacket=(way,msg)=>{if(way==='fromWorker'&&msg.t==='ack')opt.readwrite='denied';};
  const r2=await drop.put(new Gesture([item('Again.bin',randomBytes(207200))]));
  assert.equal(r2.failed[0].code,'PERMISSION');assert.deepEqual(await fs.readdir(root),[]);
  await fs.writeFile(p.join(root,'Example.pdf'),Buffer.concat([Buffer.from('%PDF-2.0\n'),randomBytes(207200)]));
  state.onPacket=(way,msg)=>{if(way==='fromWorker'&&msg.t==='chunk')opt.read='denied';};
  await assert.rejects(ws.readPdf('Example.pdf'),code('PERMISSION'));assert.ok((await fs.stat(p.join(root,'Example.pdf'))).size>207200);
}));
test('private importer admits only exact tab/frame/document, cannot redirect grants, and validates stream order and completion',()=>fixture(async({ws,root,worker,raw,src,drop,other,say})=>{
  const name=worker.RevWorkspaceWire.FILE_PORT,id=ws.activeId;
  for(const bad of [{...src,url:plain+'#room=shared'},{...src,id:'site'},{...src,frameId:2}]){
    const port=raw(name,bad);await assert.rejects(req(port,{t:'begin',mode:'pdf',id,path:'seed.pdf'}),/Port closed/);
  }
  const runt=async (who,packet)=>{const p=raw(name,who);try{return await req(p,packet);}finally{p.disconnect();}};
  const t=await drop.grant('');
  for(const who of [src,other.source,{...drop.source,documentId:'reloaded'}, {...drop.source,frameId:30}]){
    const r=await runt(who,{t:'begin',mode:'import',ticket:t,name:'outside',size:0});assert.equal(r.error?.code,'PERMISSION');
  }
  assert.equal((await runt(drop.source,{t:'begin',mode:'pdf',id,path:'seed.pdf'})).error?.code,'PERMISSION','importer has no independent PDF read capability');
  const invalidBegin=async (args,dir='')=>{
    const ticket=await drop.grant(dir);
    const r=await runt(drop.source,{t:'begin',mode:'import',ticket,name:'x',size:0,...args});
    return r.error?.code;
  };
  assert.equal(await invalidBegin({id:'other'}),'PERMISSION');
  assert.equal(await invalidBegin({dir:'redirect'}),'PERMISSION');
  assert.equal(await invalidBegin({size:64*1024*1024+1}),'PERMISSION');
  assert.equal(await invalidBegin({size:-1}),'PERMISSION');
  assert.equal(await invalidBegin({},'../out'),'INVALID_PATH');
  const l=await say(src,'hello');assert.equal((await say(other.source,'claim',{token:l.token})).ok,false);
  assert.equal((await say(drop.source,'claim',{token:l.token})).ok,true);
  assert.equal((await say(drop.source,'claim',{token:l.token})).ok,false);
  for(const wrong of [{t:'finish'},{t:'chunk',offset:3,data:'QUE='},{t:'chunk',offset:0,data:'A==='},{t:'chunk',offset:0,data:'zzzzzzzz'},{t:'pull',offset:0}]){
    const port=raw(name,drop.source),ticket=await drop.grant('');
    assert.equal((await req(port,{t:'begin',mode:'import',ticket,name:'x',size:2})).t,'ready');
    assert.equal((await req(port,wrong)).error?.code,'PROTOCOL');port.disconnect();
  }
  const incomplete=raw(name,drop.source),ticket=await drop.grant('');
  assert.equal((await req(incomplete,{t:'begin',mode:'import',ticket,name:'partial',size:10})).t,'ready');incomplete.disconnect();await tick();
  assert.deepEqual(await fs.readdir(root),[]);
}));
test('over-limit count and bytes clearly reported; ordinary URLs, script and text-only drops never count as files',()=>fixture(async({ws,root,drop})=>{
  const files=Array.from({length:33},(_,i)=>item('f'+i,''));
  const r=await drop.put(new Gesture(files));assert.equal(r.imported.length,32);assert.equal(r.failed[0].code,'TOO_LARGE');
  // No giant allocation: the browser source mock only reports this size. It is
  // rejected before the file is sliced or transmitted.
  const big={kind:'file',getAsFile:()=>({name:'huge',size:65*1024*1024}),webkitGetAsEntry:()=>({isFile:true})};
  const n=await drop.put(new Gesture([big]));assert.equal(n.imported.length,0);assert.equal(n.failed[0].code,'TOO_LARGE');assert.equal((await fs.readdir(root)).length,32);
}));

test('isolated workspace client persists a bounded crop reference through the real worker without altering source files',()=>fixture(async({ws,root,opt})=>{
  const {path}=await ws.createFile('Notes');
  const bytes=await fs.readFile(p.join(root,path));
  await fs.writeFile(p.join(root,'Ref.pdf'),'%PDF-1.4\n');
  const crop={id:'rev-crop-'+crypto.randomUUID(),fileId:'rev-file-'+crypto.randomUUID(),pdf:'Ref.pdf',imageHash:'1'.repeat(64),
    pdfHash:'2'.repeat(64),page:4,rotation:1,zoom:null,box:{x0:.1,y0:.2,x1:.3,y1:.4}};
  const lookup=board=>ws.getCropSource(board,crop.id,crop.fileId,crop.imageHash);
  await ws.setCropSource(path,crop);
  assert.equal((await lookup(path)).page,4);
  const moved=await ws.renameEntry(path,'Other');
  await ws.renameEntry('Ref.pdf','Handout');
  assert.equal(await lookup(path),null);assert.equal((await lookup(moved.path)).pdf,'Handout.pdf');
  assert.deepEqual(await fs.readFile(p.join(root,moved.path)),bytes);
  opt.read='denied';await assert.rejects(lookup(moved.path),code('PERMISSION'));
}));
