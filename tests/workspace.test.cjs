/* Actual temp-directory bytes with a failure-injectable adapter for Chrome's handle
 * interface. No user files, external network, package dependencies, or global settings. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),P=require('node:path'),os=require('node:os'),vm=require('node:vm');
const crypto=require('node:crypto').webcrypto;
const modulePath=P.join(__dirname,'../extension/workspace-core.js');
const G={crypto,Blob,TextEncoder,TextDecoder,setTimeout,Intl,navigator:{},DOMException,Date};
vm.runInNewContext(require('node:fs').readFileSync(modulePath,'utf8'),G);
const {Manager,blankScene}=G.RevWorkspaceCore;
const scene=(name)=>({...blankScene(),elements:[{id:name,type:'text',text:name}]});
const code=c=>e=>e.code===c;
const kv=()=>{const stores=new Map();const get=t=>{if(!stores.has(t))stores.set(t,new Map());return stores.get(t);};return {
  get:async(t,k)=>get(t).get(JSON.stringify(k)),put:async(t,k,v)=>void get(t).set(JSON.stringify(k),v),del:async(t,k)=>void get(t).delete(JSON.stringify(k)),all:async t=>[...get(t).values()],prefix:async(t,p)=>[...get(t)].filter(([k])=>p.every((v,i)=>JSON.parse(k)[i]===v)).map(([,v])=>v)
};};
function dom(name,msg=name){return new DOMException(msg,name);}
class Disk {
  constructor(root,opts,kind='directory'){this.p=root;this.opts=opts;this.name=P.basename(root);this.kind=kind;}
  async queryPermission(){return this.opts.permission;}
  async requestPermission(){return this.opts.permission;}
  async isSameEntry(b){return this.p===b?.p;}
  async resolve(other){
    let rel;try{rel=P.relative(await fs.realpath(this.p),await fs.realpath(other.p));}catch{return null;}
    await this.opts.hooks.resolved?.(this,other);
    return !rel?[]:rel.startsWith('..')||P.isAbsolute(rel)?null:rel.split(P.sep);
  }
  async child(n,kind,create){
    const p=P.join(this.p,n);let st;
    try{st=await fs.stat(p);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(!st&&create){if(kind==='file'){await fs.writeFile(p,'',{flag:'wx'});}else await fs.mkdir(p);st=await fs.stat(p);}
    if(!st){await this.opts.hooks.absent?.(this,n,kind);throw dom('NotFoundError');}
    if((st.isDirectory()?'directory':'file')!==kind)throw dom('TypeMismatchError');
    return new Disk(p,this.opts,kind);
  }
  getDirectoryHandle(n,o={}){this.opts.lookups=(this.opts.lookups||0)+1;return this.child(n,'directory',o.create);}
  getFileHandle(n,o={}){return this.child(n,'file',o.create);}
  async *entries(){for(const name of await fs.readdir(this.p)){const p=P.join(this.p,name);let st;try{st=await fs.stat(p);}catch{continue;}yield[name,new Disk(p,this.opts,st.isDirectory()?'directory':'file')];}}
  async getFile(){try{const contents=await fs.readFile(this.p);await this.opts.hooks.read?.(this,contents);return new Blob([contents]);}catch(e){if(e.code==='ENOENT')throw dom('NotFoundError');throw e;}}
  async createWritable({mode}){
    assert.equal(mode,'exclusive');if(this.opts.permission!=='granted')throw dom('NotAllowedError');
    const handle=this;let buf,abort=false;
    return {
      async write(b){if(handle.opts.hooks.write)await handle.opts.hooks.write(handle,b);buf=Buffer.from(await b.arrayBuffer());},
      async close(){if(handle.opts.hooks.close)await handle.opts.hooks.close(handle);if(abort)throw Error('aborted');await fs.writeFile(handle.p,buf);if(handle.opts.hooks.afterClose)await handle.opts.hooks.afterClose(handle);},
      async abort(){abort=true;handle.opts.aborts++;}
    };
  }
  async removeEntry(n,o){
    assert.equal(o.recursive,false,'source cleanup must never recursively remove a tree');
    if(this.opts.hooks.remove)await this.opts.hooks.remove(this,n);
    const p=P.join(this.p,n),s=await fs.stat(p);
    if(s.isDirectory()){try{await fs.rmdir(p);}catch(e){if(e.code==='ENOTEMPTY')throw dom('InvalidModificationError');throw e;}}
    else await fs.unlink(p);
    await this.opts.hooks.afterRemove?.(this,n);
  }
}
async function run(fn){
  const temp=await fs.mkdtemp(P.join(os.tmpdir(),'exr-store-test-'));
  const root=P.join(temp,'Boards');await fs.mkdir(root);
  const opts={permission:'granted',aborts:0,hooks:{}},db=kv(),h=new Disk(root,opts);
  const m=await Manager.open(db);await m.attach(h);
  try {return await fn({m,h,root,db,temp,opts});}finally{await fs.rm(temp,{recursive:true,force:true});}
}
const diskScene=async(root,p)=>JSON.parse(await fs.readFile(P.join(root,p),'utf8'));
test('native-format creation, read, direct save, conflict on missing baseline and untouched unrelated files',()=>run(async({m,root})=>{
  await fs.writeFile(P.join(root,'personal.txt'),'untouched');
  await m.createFolder('Week 1');const x=await m.createFile('Week 1/Notes',scene('a'));
  assert.equal(x.path,'Week 1/Notes.excalidraw');
  const a=await m.read(x.path);assert.equal(a.scene.type,'excalidraw');assert.match(a.revision,/^\d+:[0-9a-f]{64}$/);
  assert.equal(await m.changed(x.path,a.revision),false);
  await assert.rejects(m.save(x.path,scene('b')),code('CONFLICT'));
  const b=await m.save(x.path,scene('b'),a.revision);assert.notEqual(a.revision,b.revision);
  assert.equal((await diskScene(root,x.path)).elements[0].text,'b');
  assert.equal(await m.changed(x.path,a.revision),true);
  assert.deepEqual(JSON.parse(JSON.stringify(await m.list())),[{path:'Week 1',name:'Week 1',kind:'directory'}]);
  assert.equal(await fs.readFile(P.join(root,'personal.txt'),'utf8'),'untouched');
}));
test('equal-length concurrent external change with preserved mtime is caught; retains both sides on demand',()=>run(async({m,root})=>{
  const p=(await m.createFile('Same',scene('A'))).path, observed=await m.read(p);
  const fp=P.join(root,p),stat=await fs.stat(fp);await fs.writeFile(fp,JSON.stringify(scene('B')));await fs.utimes(fp,stat.atime,stat.mtime);
  assert.equal(await m.changed(p,observed.revision),true);await assert.rejects(m.save(p,scene('C'),observed.revision),code('CONFLICT'));
  const cp=await m.saveCopy(p,scene('C'));assert.match(cp.path,/^Same \(recovered \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\)\.excalidraw$/);
  assert.equal((await diskScene(root,p)).elements[0].id,'B');assert.equal((await diskScene(root,cp.path)).elements[0].id,'C');assert.equal((await m.read(cp.path)).scene.elements[0].id,'C');
  assert.ok((await m.list()).some(e=>e.path===cp.path));
}));
test('external write while staging aborts original replacement; detached path cannot be silently recreated',()=>run(async({m,root,opts})=>{
  const p=(await m.createFile('Board',scene('old'))).path,rev=(await m.read(p)).revision;
  opts.hooks.write=async h=>{delete opts.hooks.write;await fs.writeFile(h.p,JSON.stringify(scene('external')));};
  await assert.rejects(m.save(p,scene('mine'),rev),code('CONFLICT'));assert.equal(opts.aborts,1);
  assert.equal((await diskScene(root,p)).elements[0].id,'external');
  await fs.rename(P.join(root,p),P.join(root,'external.excalidraw'));assert.equal(await m.changed(p,rev),true);
  await assert.rejects(m.save(p,scene('mine'),rev),code('CONFLICT'));await assert.rejects(fs.stat(P.join(root,p)));
}));
test('cross-tab competing saves serialize; stale write cannot override first writer',()=>run(async({m,db,root})=>{
  const p=(await m.createFile('Same',scene('0'))).path,rev=(await m.read(p)).revision, other=await Manager.open(db,m.activeId);
  const outcomes=await Promise.allSettled([m.save(p,scene('1'),rev),other.save(p,scene('2'),rev)]);
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(outcomes.filter(x=>x.status==='rejected'&&x.reason.code==='CONFLICT').length,1);
  assert.equal((await diskScene(root,p)).elements[0].id,'1');
}));
test('storage permission loss and disk-full abort; no incomplete original in either case',()=>run(async({m,root,opts})=>{
  const p=(await m.createFile('Board',scene('old'))).path,rev=(await m.read(p)).revision;
  opts.permission='denied';assert.equal(await m.permission(), 'denied');
  await assert.rejects(m.save(p,scene('mine'),rev),code('PERMISSION'));await assert.rejects(m.createFile('Never'),code('PERMISSION'));
  opts.permission='granted';opts.hooks.close=()=>{throw dom('QuotaExceededError');};
  await assert.rejects(m.save(p,scene('mine'),rev),e=>G.RevWorkspaceCore.translate(e).code==='QUOTA');assert.equal(opts.aborts,1);assert.equal((await diskScene(root,p)).elements[0].id,'old');
}));
test('rename, move, duplicate, nested boards, soft delete, nonclobber restore and retained physical journal',()=>run(async({m,root})=>{
  await m.createFolder('A');await m.createFolder('A/Sub');await m.createFolder('B');await m.createFile('A/Sub/N',scene('entry'));
  let e=await m.duplicate('A');assert.equal(e.path,'A (copy)');
  e=await m.rename('A (copy)','Drafts');assert.equal(e.path,'Drafts');assert.equal((await m.list('Drafts/Sub'))[0].name,'N.excalidraw');
  e=await m.move('Drafts','B');assert.equal(e.path,'B/Drafts');
  await assert.rejects(m.move('B','B/Drafts'),code('INVALID_PATH'));await assert.rejects(m.rename('B','A'),code('EXISTS'));
  const rec=await m.remove('B/Drafts');assert.equal(rec.state,'removed');assert.equal((await m.list('B')).length,0);
  assert.equal((await diskScene(root,rec.recoveryPath+'/Sub/N.excalidraw')).elements[0].id,'entry');
  assert.equal((await m.listTrash())[0].token,rec.token);
  await m.createFolder('B/Drafts');const restored=await m.restore(rec.token);assert.equal(restored.path,'B/Drafts (restored)');
  assert.equal((await diskScene(root,restored.path+'/Sub/N.excalidraw')).elements[0].id,'entry');
  assert.equal((await m.listTrash()).length,0);assert.equal((await fs.stat(P.join(root,rec.recoveryPath))).isDirectory(),true);
}));
test('an unrelated folder or hidden file is never deleted, relocated or recursively copied',()=>run(async({m,root})=>{
  await m.createFolder('Mixed');await m.createFile('Mixed/Note');await fs.writeFile(P.join(root,'Mixed/.hidden-secret'),'KEEP');
  await assert.rejects(m.remove('Mixed'),code('MIXED_FOLDER'));await assert.rejects(m.duplicate('Mixed'),code('MIXED_FOLDER'));
  assert.equal((await m.listTrash()).length,0);assert.equal(await fs.readFile(P.join(root,'Mixed/.hidden-secret'),'utf8'),'KEEP');
  await fs.writeFile(P.join(root,'manual.txt'),'KEEP');await assert.rejects(m.remove('manual.txt'),code('UNSUPPORTED'));assert.equal(await fs.readFile(P.join(root,'manual.txt'),'utf8'),'KEEP');
}));
test('concurrent new file survives source cleanup; all original boards present at verified destination',()=>run(async({m,root,opts})=>{
  await m.createFolder('Old');await m.createFolder('Dest');await m.createFile('Old/N',scene('complete'));
  opts.hooks.remove=async(owner,n)=>{if(n==='Old')await fs.writeFile(P.join(owner.p,'Old','unexpected.txt'),'survived race');};
  await assert.rejects(m.move('Old','Dest'),e=>e.details?.partial===true);
  assert.equal(await fs.readFile(P.join(root,'Old/unexpected.txt'),'utf8'),'survived race');
  assert.equal((await diskScene(root,'Old/N.excalidraw')).elements[0].id,'complete');
  assert.equal((await diskScene(root,'Dest/Old/N.excalidraw')).elements[0].id,'complete');
}));
test('source remains intact on failed staged transfer; duplicate collision does not overwrite',()=>run(async({m,root,opts})=>{
  const p=(await m.createFile('N',scene('n'))).path;
  await m.createFolder('To');await m.createFile('To/N',scene('other'));
  await assert.rejects(m.move(p,'To'),code('EXISTS'));assert.equal((await diskScene(root,'To/N.excalidraw')).elements[0].id,'other');
  opts.hooks.write=()=>{throw dom('QuotaExceededError');};
  await assert.rejects(m.duplicate(p,'To'));
  assert.equal((await diskScene(root,p)).elements[0].id,'n');assert.equal((await diskScene(root,'To/N.excalidraw')).elements[0].id,'other');
}));
test('unsafe paths, external directory aliases, unsupported extensions, malformed scenes are rejected',()=>run(async({m,root,temp})=>{
  for(const p of ['../out','/out','sub//bad','.hidden','bad\\x','CON','a/b.','a:bad','x\u202Ename'])await assert.rejects(m.createFile(p,scene('x')),code('INVALID_PATH'));
  await assert.rejects(m.createFile('bad',{type:'other',elements:[]}),code('INVALID_SCENE'));
  await fs.writeFile(P.join(root,'Corrupt.excalidraw'),'{bad');await assert.rejects(m.read('Corrupt.excalidraw'),code('INVALID_SCENE'));
  const external=P.join(temp,'Other');await fs.mkdir(external);await fs.writeFile(P.join(external,'Secret.excalidraw'),JSON.stringify(scene('outside')));
  await fs.symlink(external,P.join(root,'Alias'));
  await assert.rejects(m.read('Alias/Secret.excalidraw'),code('PERMISSION'));await assert.rejects(m.createFile('Alias/New'),code('PERMISSION'));await assert.rejects(fs.stat(P.join(external,'New.excalidraw')));
}));
test('workspace IDs are persistent and metadata/disk writes stay bound to original root',()=>run(async({m,db,temp,root,opts,h})=>{
  const idA=m.activeId;await m.setMeta('tabs',['A']);const mA=await Manager.open(db,idA);
  const other=P.join(temp,'Other');await fs.mkdir(other);await m.attach(new Disk(other,opts));const idB=m.activeId;
  assert.notEqual(idA,idB);assert.equal((await Manager.open(db)).activeId,idB);assert.equal(await m.getMeta('tabs','none'),'none');await m.setMeta('tabs',['B']);
  await mA.createFile('Original');await m.createFile('Second');assert.equal((await fs.stat(P.join(root,'Original.excalidraw'))).isFile(),true);await assert.rejects(fs.stat(P.join(root,'Second.excalidraw')));
  await m.attach(h);assert.equal(m.activeId,idA);assert.equal((await m.workspaces()).length,2);assert.deepEqual(await m.getMeta('tabs'),['A']);
}));
test('large folder navigation/search: 2,000 disk files, capped results, cancellation, no scene body reads',()=>run(async({m,root})=>{
  await m.createFolder('Series');const raw=JSON.stringify(blankScene());const t=performance.now();
  for(let i=0;i<2000;i+=100)await Promise.all(Array.from({length:100},(_,j)=>fs.writeFile(P.join(root,'Series','Lecture-'+String(i+j).padStart(4,'0')+'.excalidraw'),raw)));
  const begin=performance.now();const rows=await m.list('Series'),found=await m.search('Lecture-19',{limit:11});const duration=performance.now()-begin;
  assert.equal(rows.length,2000);assert.equal(rows[0].name,'Lecture-0000.excalidraw');assert.equal(found.length,11);
  await assert.rejects(m.search('no',{signal:{aborted:true}}),code('CANCELLED'));
  console.log('# 2,000-file real-disk adapter: list + capped search '+Math.round(duration)+' ms; seed '+Math.round(begin-t)+' ms. Not a Chromium FPS measurement.');
}));

test('surviving dirty drafts: persist despite revoked write grant, isolate live tabs; stale token cannot clear another edit',()=>run(async({m,opts})=>{
 const p=(await m.createFile('Draft',scene('disk'))).path,rev=(await m.read(p)).revision,liveA=async actor=>actor==='session:1';
 opts.permission='denied';
 const A=await m.keepDraft(p,scene('A'),rev,'session:1');assert.equal((await m.getDraft(p,'session:1')).scene.elements[0].id,'A');
 assert.equal(await m.getDraft(p,'session:2',liveA),null);assert.equal(await m.clearDraft(p,A.token,'session:2',liveA),false);
 const AA=await m.keepDraft(p,scene('AA'),rev,'session:1');assert.equal(await m.clearDraft(p,A.token,'session:1'),false);
 const current=await m.getDraft(p,'newsession:4',async()=>false);assert.equal(current.own,false);assert.equal(current.scene.elements[0].id,'AA');
 assert.equal(await m.clearDraft(p,AA.token,'newsession:4',async()=>false),true);assert.equal(await m.getDraft(p,'session:1'),null);
}));
test('typed search caps matching results, reuses names-only cache and traverses without repeated path lookup',()=>run(async({m,root,opts})=>{
  for(const p of ['Alpha','Alpha/Deep','Alpha/Deep/Search Folder'])await fs.mkdir(P.join(root,p));
  for(let i=0;i<12;i++)await fs.writeFile(P.join(root,'Search-'+i+'.excalidraw'),'');
  await fs.writeFile(P.join(root,'Alpha','Search.txt'),'');
  await fs.writeFile(P.join(root,'Alpha','Search.pdf'),'');
  opts.lookups=0;
  const dirs=await m.search('search',{limit:1,kind:'directory'});
  assert.equal(dirs[0].path,'Alpha/Deep/Search Folder');
  assert.equal(opts.lookups,0,'child handles carry the recursive root traversal');
  assert.equal((await m.search('search',{limit:1}))[0].kind,'file');
  assert.equal((await m.search('search',{limit:1,dir:'Alpha',kind:'directory'}))[0].path,dirs[0].path);
  assert.equal(opts.lookups,1,'explicit scoped base resolved only once');
  const docs=await m.searchEntries('search',{limit:20,kind:'document'});
  assert.equal(docs.length,13);
  assert.equal(docs.at(-1).path,'Alpha/Search.pdf');
  const ctrl=new AbortController();ctrl.abort();
  await assert.rejects(m.search('search',{kind:'directory',signal:ctrl.signal}),code('CANCELLED'));
  await assert.rejects(m.search('search',{kind:'other'}),code('WRONG_KIND'));
}));
test('search uses a short-lived names-only index; create and rename invalidate it immediately',()=>run(async({m})=>{
 await m.createFile('Morning');assert.equal((await m.search('mor')).length,1);await m.createFile('Morning Two');
 assert.equal((await m.search('mor')).length,2);await m.rename('Morning.excalidraw','Afternoon');
 assert.equal((await m.search('mor')).length,1);assert.equal((await m.search('after')).length,1);
}));

test('board copy/recovery/restore names keep the full suffix, reopen in the explorer and never overwrite',()=>run(async({m,root})=>{
 const name='Jane’s Plan.ExCaLiDrAw', p=(await m.createFile(name,scene('Plan'))).path;
 const duplicate=await m.duplicate(p);
 assert.equal(duplicate.path,'Jane’s Plan (copy).ExCaLiDrAw');
 assert.equal((await m.read(duplicate.path)).scene.elements[0].id,'Plan');
 await m.save(duplicate.path,scene('New draft'),(await m.read(duplicate.path)).revision);
 const second=await m.duplicate(p);
 assert.equal(second.path,'Jane’s Plan (copy 2).ExCaLiDrAw');
 assert.equal((await m.read(second.path)).scene.elements[0].id,'Plan');
 assert.equal((await m.read(duplicate.path)).scene.elements[0].id,'New draft');
 const conflict=await m.saveCopy(p,scene('local edited'));
 assert.match(conflict.path,/^Jane’s Plan \(recovered [^)]+\)\.ExCaLiDrAw$/);
 assert.equal((await m.read(conflict.path)).scene.elements[0].id,'local edited');
 assert.equal((await m.read(p)).scene.elements[0].id,'Plan');
 const trash=await m.remove(p);await m.createFile(p,scene('Replacement'));
 await m.createFile('Jane’s Plan (restored).ExCaLiDrAw',scene('Other file'));
 const restored=await m.restore(trash.token);
 assert.equal(restored.path,'Jane’s Plan (restored 2).ExCaLiDrAw');
 assert.equal((await m.read(restored.path)).scene.elements[0].id,'Plan');
 assert.equal((await m.read(p)).scene.elements[0].id,'Replacement');
 assert.equal((await m.read('Jane’s Plan (restored).ExCaLiDrAw')).scene.elements[0].id,'Other file');
 assert.equal((await diskScene(root,trash.recoveryPath)).elements[0].id,'Plan');
 const names=(await m.list()).map(x=>x.name);for(const n of [duplicate.path,second.path,conflict.path,restored.path])assert.ok(names.includes(n),n);
}));

test('explicit same-folder Rename preserves binary formats, hidden children, empty directories and old capabilities',()=>run(async({m,root})=>{
  await m.createFolder('Lab');await m.createFolder('Lab/Empty');
  await m.createFile('Lab/Figures',scene('real board'));
  const payload=Buffer.from([0,13,10,255,0,173,234]);
  for(const name of ['photo.PDF','.DS_Store','lecture.bin'])await fs.writeFile(P.join(root,'Lab',name),payload);
  const x=await m.renameEntry('Lab/photo.PDF','Café');
  assert.equal(x.path,'Lab/Café.PDF');assert.equal(x.fileType,'pdf');
  await assert.rejects(m.rename('Lab/Café.PDF','old-surface'),code('UNSUPPORTED'));
  await assert.rejects(m.renameEntry('Lab/Café.PDF','../escape'),code('INVALID_PATH'));
  await assert.rejects(m.renameEntry('Lab','Else/where'),code('INVALID_PATH'));
  await assert.rejects(m.renameEntry('Lab',''),code('INVALID_PATH'));
  await assert.rejects(m.renameEntry('Lab/Café.PDF','lecture.bin'),code('EXISTS'));
  await m.createFolder('Occupied');await assert.rejects(m.renameEntry('Lab','Occupied'),code('EXISTS'));
  await assert.rejects(m.remove('Lab'),code('MIXED_FOLDER'));
  const moved=await m.renameEntry('Lab','Course Notes');
  assert.equal(moved.kind,'directory');
  for (const n of ['Café.PDF','.DS_Store','lecture.bin'])assert.deepEqual(await fs.readFile(P.join(root,moved.path,n)),payload);
  assert.ok((await fs.stat(P.join(root,moved.path,'Empty'))).isDirectory());
  assert.equal((await m.read('Course Notes/Figures.excalidraw')).scene.elements[0].id,'real board');
  assert.equal((await m.renameEntry('Course Notes/lecture.bin','lecture.bin')).path,'Course Notes/lecture.bin');
  await assert.rejects(fs.stat(P.join(root,'Lab')),e=>e.code==='ENOENT');
}));

test('rename fallback never removes a changed original or replaces an occupied destination; partial copies are recoverable',()=>run(async({m,opts,root})=>{
  const src=P.join(root,'Original.dat'),dst=P.join(root,'Taken.dat');
  await fs.writeFile(src,'v1');await fs.writeFile(dst,'separate');
  await assert.rejects(m.renameEntry('Original.dat','Taken.dat'),code('EXISTS'));
  assert.equal(await fs.readFile(dst,'utf8'),'separate');assert.equal(await fs.readFile(src,'utf8'),'v1');
  opts.hooks.write=async h=>{if(h.name==='New.dat'){delete opts.hooks.write;await fs.writeFile(src,'v2');}};
  await assert.rejects(m.renameEntry('Original.dat','New.dat'),e=>e.code==='CONFLICT'&&e.details?.partial);
  assert.equal(await fs.readFile(src,'utf8'),'v2');assert.equal(await fs.readFile(P.join(root,'New.dat'),'utf8'),'v1');
  opts.hooks.write=async h=>{if(h.name==='Collision.dat'){delete opts.hooks.write;await fs.writeFile(h.p,'external contents');}};
  await assert.rejects(m.renameEntry('Original.dat','Collision.dat'),code('EXISTS'));
  assert.equal(await fs.readFile(src,'utf8'),'v2');assert.equal(await fs.readFile(P.join(root,'Collision.dat'),'utf8'),'external contents');
}));

test('rename checks source directory containment before copying and preserves pending drafts',()=>run(async({m,root,temp})=>{
  await m.createFolder('Week');await m.createFile('Week/Notes',scene('disk'));
  const p='Week/Notes.excalidraw',rev=(await m.read(p)).revision;
  const d=await m.keepDraft(p,scene('draft'),rev,'otherTab');
  await assert.rejects(m.renameEntry('Week','Block 1'),code('BUSY'));
  assert.equal((await m.getDraft(p,'otherTab')).token,d.token);await m.clearDraft(p,d.token,'otherTab');
  const out=P.join(temp,'not-workspace');await fs.writeFile(out,'external');await fs.symlink(out,P.join(root,'Week','external.txt'));
  await assert.rejects(m.renameEntry('Week','Moved'),code('PERMISSION'));
  assert.equal(await fs.readFile(out,'utf8'),'external');assert.ok(!(await fs.readdir(root)).includes('Moved'));
}));

test('case-only file and folder rename on a case-insensitive adapter uses verified staging; staging failure leaves original',()=>run(async({m,h,opts,root})=>{
  const fold=async p=>{const x=await fs.readdir(P.dirname(p));return P.join(P.dirname(p),x.find(n=>n.toLowerCase()===P.basename(p).toLowerCase())??P.basename(p));};
  class Fold extends Disk {
    async child(n,k,create){const actual=P.basename(await fold(P.join(this.p,n)));const c=await super.child(actual,k,create);return new Fold(c.p,c.opts,c.kind);}
    async *entries(){for await(const [n,c] of super.entries())yield[n,new Fold(c.p,c.opts,c.kind)];}
  }
  m.row.handle=new Fold(h.p,h.opts);
  await m.createFolder('Lectures');await fs.writeFile(P.join(root,'Lectures','Sheet.pdf'),'pdf');
  assert.equal((await m.renameEntry('Lectures/Sheet.pdf','SHEET.pdf')).path,'Lectures/SHEET.pdf');
  assert.deepEqual(await fs.readdir(P.join(root,'Lectures')),['SHEET.pdf']);
  await m.renameEntry('Lectures','lectures');assert.deepEqual(await fs.readdir(root),['lectures']);
  assert.equal(await fs.readFile(P.join(root,'lectures','SHEET.pdf'),'utf8'),'pdf');
  opts.hooks.write=async handle=>{if(handle.name==='Sheet.pdf'){delete opts.hooks.write;throw dom('QuotaExceededError');}};
  await assert.rejects(m.renameEntry('lectures/SHEET.pdf','Sheet.pdf'),e=>['QUOTA','EXISTS'].includes(e.code));
  const names=await fs.readdir(P.join(root,'lectures')),safe=await Promise.all(names.map(n=>fs.readFile(P.join(root,'lectures',n),'utf8')));
  assert.ok(safe.includes('pdf'),'the verified copy must survive interrupted case-only rename');
}));

test('verified previous canvases survive a manager restart; recovery makes a separate file, never overwrites the bound file',()=>run(async({m,db,root})=>{
  const p=(await m.createFile('Last board',scene('disk'))).path,base=(await m.read(p)).revision;
  const a=await m.archiveCanvas(p,scene('unsaved'),'native');assert.equal((await m.archiveCanvas(p,scene('unsaved'),'native')).token,a.token);
  const b=await m.archiveCanvas(p,scene('other draft'),'draft');assert.notEqual(a.token,b.token);
  assert.deepEqual(await fs.readdir(root),[p]);const resumed=await Manager.open(db);
  assert.equal((await resumed.listCanvasBackups()).length,2);
  const copy=await resumed.recoverCanvas(a.token);
  assert.equal((await resumed.read(copy.path)).scene.elements[0].id,'unsaved');
  assert.equal((await resumed.read(p)).revision,base);
  assert.deepEqual([...(await resumed.listCanvasBackups())].map(x=>x.token),[b.token]);
  await assert.rejects(resumed.recoverCanvas('unknown'),code('INVALID_PATH'));
}));

test('recovery dedup repairs a stale same-length archive before it can discard a verified native snapshot',()=>run(async({m,db})=>{
  const p=(await m.createFile('Draft',scene('disk'))).path,real=scene('ABCD'),other=scene('WXYZ');
  const {token}=await m.archiveCanvas(p,real,'draft'),base=['resume-backup',m.activeId,token];
  const bad=new Blob([JSON.stringify(other)]);
  assert.equal(bad.size,(await db.get('meta',base)).size);
  await db.put('meta',base,bad);assert.equal((await m.archiveCanvas(p,real,'draft')).token,token);
  const copy=await m.recoverCanvas(token);assert.equal((await m.read(copy.path)).scene.elements[0].id,'ABCD');
}));

test('an earlier draft blocks destructive operations on the board and ancestors, not siblings or safe duplicates',()=>run(async({m,root,db})=>{
  for(const dir of ['Notes','Notes/Deep','Notes 2','Moved'])await m.createFolder(dir);
  const p=(await m.createFile('Notes/Deep/Study',scene('v1'))).path;
  const revision=(await m.read(p)).revision;
  const draft=await m.keepDraft(p,scene('unsaved-v2'),revision,'prior');
  const next=await Manager.open(db);
  for(const path of [p,'Notes/Deep','Notes']){
    for(const op of [()=>next.renameEntry(path,'New'),()=>next.rename(path,'New'),()=>next.move(path,'Moved'),()=>next.remove(path)]){
      await assert.rejects(op(),e=>e.code==='BUSY'&&e.message.includes('Recover a previous canvas'));
      assert.equal((await next.getDraft(p,'prior')).token,draft.token);
      assert.equal((await next.read(p)).revision,revision);
    }
  }
  assert.deepEqual(await fs.readdir(P.join(root,'Moved')),[]);
  assert.equal((await next.listTrash()).length,0);
  assert.ok(!(await fs.readdir(root)).includes(G.RevWorkspaceCore.TRASH),'no trash journal before the draft check');
  assert.equal((await next.move('Notes 2','Moved')).path,'Moved/Notes 2');
  assert.equal((await next.read((await next.duplicate(p)).path)).revision,revision);
  assert.equal((await next.getDraft(p,'prior')).scene.elements[0].id,'unsaved-v2');
}));

test('a draft write in flight finishes before another tab can move or trash its source',()=>run(async({m,db})=>{
  await m.createFolder('Notes');await m.createFolder('Dest');
  const p=(await m.createFile('Notes/Draft',scene('original'))).path,revision=(await m.read(p)).revision;
  const other=await Manager.open(db),put=db.put;
  let release,started;
  const gate=new Promise(go=>{release=go;}),entered=new Promise(go=>{started=go;});
  db.put=async(...args)=>{if(args[0]==='drafts'){started();await gate;}return put(...args);};
  const checkpoint=m.keepDraft(p,scene('pending'),revision,'open-tab');
  await entered;
  const attempts=Promise.allSettled([other.move('Notes','Dest'),other.remove(p)]);
  await new Promise(r=>setImmediate(r));release();
  await checkpoint;
  assert.deepEqual((await attempts).map(x=>x.reason?.code),['BUSY','BUSY']);
  assert.equal((await m.read(p)).revision,revision);
  assert.equal((await other.listCanvasBackups('viewer',async x=>x==='open-tab')).length,0);
  assert.equal((await other.getDraft(p,'open-tab')).scene.elements[0].id,'pending');
}));

test('a late second-tab checkpoint after a move remains discoverable; reuse never replaces either version',()=>run(async({m,db,opts,root})=>{
  await m.createFolder('Notes');await m.createFolder('Dest');
  const p=(await m.createFile('Notes/Study',scene('on disk'))).path,rev=(await m.read(p)).revision;
  const other=await Manager.open(db);
  let late,written=false;
  opts.hooks.remove=async(_owner,n)=>{
    if(n!=='Study.excalidraw')return;
    late=other.keepDraft(p,scene('after the move began'),rev,'older-tab').then(r=>{written=true;return r;});
    await new Promise(r=>setImmediate(r));assert.equal(written,false,'the transfer must still hold the workspace lock');
  };
  await m.move('Notes','Dest');const saved=await late;
  const resumed=await Manager.open(db);
  const rows=await resumed.listCanvasBackups('viewer');
  assert.equal(rows.length,1);assert.equal(rows[0].path,p);assert.equal(rows[0].baseRevision,rev);
  assert.equal(rows[0].time,saved.modifiedAt);
  assert.ok(!('blob' in rows[0])&&!('actor' in rows[0]));
  await assert.rejects(resumed.recoverCanvas(rows[0].token,'viewer',async actor=>actor==='older-tab'),code('BUSY'));
  await m.createFolder('Notes');await m.createFile(p,scene('replacement'));
  const copy=await resumed.recoverCanvas(rows[0].token,'viewer');
  assert.ok(!copy.path.includes('/'));assert.equal((await resumed.read(copy.path)).revision,copy.revision);
  assert.equal(await fs.readFile(P.join(root,copy.path),'utf8'),JSON.stringify(scene('after the move began')));
  assert.equal((await resumed.read('Dest/'+p)).revision,rev);
  assert.equal((await resumed.read(p)).scene.elements[0].id,'replacement');
  assert.equal((await resumed.listCanvasBackups()).length,0);
}));

test('an interrupted move leaves both verified copies and the late draft recoverable after restart',()=>run(async({m,db,opts})=>{
  await m.createFolder('Moved');const p=(await m.createFile('Study',scene('v1'))).path,revision=(await m.read(p)).revision;
  const other=await Manager.open(db);let pending;
  opts.hooks.remove=()=>{pending=other.keepDraft(p,scene('unsaved'),revision,'live');throw dom('InvalidModificationError');};
  await assert.rejects(m.move(p,'Moved'),e=>e.code==='BUSY'&&e.details?.partial);
  await pending;const resumed=await Manager.open(db);
  for(const file of [p,'Moved/'+p])assert.equal((await resumed.read(file)).revision,revision);
  const [row]=await resumed.listCanvasBackups('next');
  assert.equal((await resumed.read((await resumed.recoverCanvas(row.token,'next')).path)).scene.elements[0].id,'unsaved');
}));

test('missing or replaced parent: independent save and trash restore use non-clobbering root paths',()=>run(async({m,root})=>{
  await m.createFolder('Notes');
  const p=(await m.createFile('Notes/Study',scene('original'))).path;
  const removed=await m.remove(p);
  await m.createFile('Notes/Article',scene('before'));
  const old='Notes/Article.excalidraw',base=(await m.read(old)).revision;
  await fs.rename(P.join(root,'Notes'),P.join(root,'Readings'));
  await m.createFile('Study',scene('other'));await m.createFile('Study (restored)',scene('other 2'));
  const restored=await m.restore(removed.token);
  assert.equal(restored.path,'Study (restored 2).excalidraw');
  for(const [path,id] of [[restored.path,'original'],[removed.recoveryPath,'original'],['Study.excalidraw','other'],['Study (restored).excalidraw','other 2']])
    assert.equal(await fs.readFile(P.join(root,path),'utf8'),JSON.stringify(scene(id)));
  await assert.rejects(m.save(old,scene('new'),base),code('CONFLICT'));
  const copy=await m.saveCopy(old,scene('new'));
  assert.match(copy.path,/^Article \(recovered [^)]+\)\.excalidraw$/);
  assert.equal((await m.read(copy.path)).revision,copy.revision);
  assert.equal((await m.read('Readings/Article.excalidraw')).revision,base);
  await assert.rejects(fs.stat(P.join(root,'Notes')),e=>e.code==='ENOENT');
  await fs.writeFile(P.join(root,'Notes'),'replacement file');
  const next=await m.saveCopy(old,scene('third'));
  assert.ok(!next.path.includes('/')&&next.path!==copy.path);
  assert.equal((await m.read(next.path)).scene.elements[0].id,'third');
  assert.equal((await m.read(copy.path)).scene.elements[0].id,'new');
  assert.equal(await fs.readFile(P.join(root,'Notes'),'utf8'),'replacement file');
}));

test('recovery refuses revoked permission and out-of-workspace aliases without silently falling back',()=>run(async({m,root,temp,opts})=>{
  await m.createFolder('Study');
  const p=(await m.createFile('Study/Note',scene('backup'))).path,r=await m.remove(p);
  await fs.rename(P.join(root,'Study'),P.join(temp,'Away'));
  opts.permission='denied';
  await assert.rejects(m.saveCopy(p,scene('x')),code('PERMISSION'));
  await assert.rejects(m.restore(r.token),code('PERMISSION'));
  opts.permission='granted';await fs.symlink(P.join(temp,'Away'),P.join(root,'Study'));
  await assert.rejects(m.saveCopy(p,scene('x')),code('PERMISSION'));
  await assert.rejects(m.restore(r.token),code('PERMISSION'));
  assert.equal((await m.listTrash())[0].token,r.token);
  assert.equal((await diskScene(root,r.recoveryPath)).elements[0].id,'backup');
  assert.deepEqual(await fs.readdir(P.join(temp,'Away')),[]);
  assert.equal((await m.list()).length,1);
}));

test('stale recovery selection, late same-size replacement, and quota failure retain the newest draft',()=>run(async({m,root,opts})=>{
  const p=(await m.createFile('Study',scene('disk'))).path,revision=(await m.read(p)).revision;
  await m.keepDraft(p,scene('first'),revision,'previous');
  const [old]=await m.listCanvasBackups();
  const current=await m.keepDraft(p,scene('local'),revision,'previous');
  await assert.rejects(m.recoverCanvas(old.token),code('BUSY'));
  const [latest]=await m.listCanvasBackups();
  opts.hooks.close=()=>{throw dom('QuotaExceededError');};
  await assert.rejects(m.recoverCanvas(latest.token),code('QUOTA'));
  assert.equal((await m.getDraft(p,'previous')).token,current.token);
  delete opts.hooks.close;
  let altered;
  opts.hooks.afterClose=async h=>{altered=h.p;await fs.writeFile(h.p,JSON.stringify(scene('other')));};
  await assert.rejects(m.recoverCanvas(latest.token),code('CONFLICT'));
  assert.equal(await fs.readFile(altered,'utf8'),JSON.stringify(scene('other')));
  assert.equal((await m.getDraft(p,'previous')).token,current.token);
  assert.equal((await m.read(p)).revision,revision);
  delete opts.hooks.afterClose;
  const verified=await m.recoverCanvas(latest.token);
  assert.equal((await m.read(verified.path)).scene.elements[0].id,'local');
  assert.equal(await m.getDraft(p,'previous'),null);
}));

test('long CJK and four-byte Unicode stems: duplicate, recover and restore fit encoded limits including collisions',()=>run(async({m,root})=>{
  for(const stem of ['圖'.repeat(80),'🗂'.repeat(61)]){
    const name=stem+'.ExCaLiDrAw',p=(await m.createFile(name,scene('original'))).path;
    const copy=await m.duplicate(p),second=await m.duplicate(p),recovery=await m.saveCopy(p,scene('edited'));
    const removed=await m.remove(p);
    await m.createFile(p,scene('reused'));
    const restored=await m.restore(removed.token);
    for(const [entry,suffix,value] of [[copy,' (copy)','original'],[second,' (copy 2)','original'],[recovery,' (recovered ','edited'],[restored,' (restored)','original']]){
      assert.ok(Buffer.byteLength(entry.name)<=255);
      assert.ok(entry.name.includes(suffix)&&entry.name.endsWith('.ExCaLiDrAw'));
      assert.ok(stem.startsWith(entry.name.slice(0,entry.name.indexOf(' ('))));
      assert.equal(Buffer.from(entry.name).toString('utf8'),entry.name);
      assert.equal(await fs.readFile(P.join(root,entry.path),'utf8'),JSON.stringify(scene(value)));
    }
    assert.equal((await m.read(p)).scene.elements[0].id,'reused');
    assert.equal((await diskScene(root,removed.recoveryPath)).elements[0].id,'original');
  }
}));

test('a dotted PDF title keeps its extension and binary data while real explicit extensions are respected',()=>run(async({m,root})=>{
  const data=Buffer.from([37,80,68,70,45,49,46,52,10,0,190]);
  await fs.writeFile(P.join(root,'Lecture.PDF'),data);
  const renamed=await m.renameEntry('Lecture.PDF','Lecture 1.2');
  assert.equal(renamed.path,'Lecture 1.2.PDF');assert.equal(renamed.fileType,'pdf');
  assert.deepEqual(await fs.readFile(P.join(root,renamed.path)),data);
  const other=await m.renameEntry(renamed.path,'Explicit.bin');
  assert.equal(other.fileType,'other');assert.deepEqual(await fs.readFile(P.join(root,other.path)),data);
}));

test('a concurrent save can invalidate an open File snapshot; reread once by name and hash only the fresh bytes',()=>run(async({m,root})=>{
  const p=(await m.createFile('Reading',scene('version one'))).path,open=m.entry.bind(m);
  const first=await m.read(p);let count=0;
  m.entry=async q=>{
    const row=await open(q),get=row.h.getFile.bind(row.h);
    if(++count===1)row.h.getFile=async()=>{
      const stale=await get();
      await fs.writeFile(P.join(root,q),JSON.stringify(scene('version two')));
      return {size:stale.size,arrayBuffer:async()=>{throw dom('NotReadableError');}};
    };
    return row;
  };
  const fresh=await m.read(p);assert.equal(count,2);
  assert.equal(fresh.scene.elements[0].id,'version two');
  assert.notEqual(fresh.revision,first.revision);assert.equal(fresh.revision,(await m.read(p)).revision);
  await assert.rejects(m.save(p,scene('unrelated'),first.revision),code('CONFLICT'));
  assert.equal((await diskScene(root,p)).elements[0].id,'version two');
}));

test('board read retry is bounded and rechecks access, file identity, size and syntax',()=>run(async({m,opts,root})=>{
  const p=(await m.createFile('Reading',scene('original'))).path,open=m.entry.bind(m);
  for(const issue of ['busy','denied','changed','oversize','corrupt','other']){
    let attempts=0;
    m.entry=async q=>{
      const row=await open(q);
      if(++attempts===1||issue==='busy'){
        row.h.getFile=async()=>({size:24,arrayBuffer:async()=>{
          if(issue==='denied')opts.permission='denied';
          throw dom(issue==='other'?'NotAllowedError':'NotReadableError');
        }});
      } else if(issue==='changed')row.h.isSameEntry=async()=>false;
      else if(issue==='oversize')row.h.getFile=async()=>({size:1024*1024*1024});
      else if(issue==='corrupt')row.h.getFile=async()=>new Blob(['{']);
      return row;
    };
    const expected={busy:'NotReadableError',denied:'PERMISSION',changed:'CONFLICT',oversize:'TOO_LARGE',corrupt:'INVALID_SCENE',other:'NotAllowedError'}[issue];
    await assert.rejects(m.read(p),e=>e.name===expected||e.code===expected,issue);
    assert.equal(attempts,['denied','other'].includes(issue)?1:2,issue);
    opts.permission='granted';
    assert.equal((await diskScene(root,p)).elements[0].id,'original');
  }
}));

const cropRecord=(change={})=>({
  id:'rev-crop-'+crypto.randomUUID(),fileId:'rev-file-'+crypto.randomUUID(),imageHash:'a'.repeat(64),
  pdfHash:'b'.repeat(64),pdf:'Notes/Ref.PDF',page:7,box:{x0:.23,x1:.77,y0:.32,y1:.81},rotation:3,zoom:1.5,...change,
});
const sourceFor=(m,path,c)=>m.getCropSource(path,c.id,c.fileId,c.imageHash);
test('crop links remain private, workspace-scoped and bound to an exact original board, element, file and PNG',()=>run(async({m,db,root,temp,opts})=>{
  await m.createFolder('Notes');const board=(await m.createFile('Notes/Study',scene('private'))).path;
  const disk=await fs.readFile(P.join(root,board)),source=cropRecord({token:'discard',bytes:'discard',url:'discard'});
  await m.setCropSource(board,source);
  assert.deepEqual(await fs.readFile(P.join(root,board)),disk,'source metadata must never mutate the scene');
  const [stored]=await db.prefix('meta',['crop-source-v1',m.activeId]);
  assert.ok(!JSON.stringify(stored).includes('discard'));
  const reloaded=await Manager.open(db),live=await sourceFor(reloaded,board,source);
  assert.equal(live.pdf,source.pdf);assert.equal(live.page,7);assert.equal(live.rotation,3);
  assert.deepEqual(Object.keys(live).sort(),['box','page','pdf','pdfHash','rotation','zoom']);
  await assert.rejects(m.setCropSource(board,source),code('EXISTS'));
  for(const change of [{id:'other'},{id:cropRecord().id},{fileId:cropRecord().fileId},{imageHash:'c'.repeat(64)}])
    assert.equal(await sourceFor(m,board,{...source,...change}),null);
  assert.equal(await sourceFor(m,(await m.duplicate(board)).path,source),null);
  const other=P.join(temp,'Elsewhere');await fs.mkdir(other);await m.attach(new Disk(other,opts));
  assert.equal(await sourceFor(m,board,source),null);
  await m.setCropSource(board,{...source,pdf:'Different.pdf'});
  assert.equal((await sourceFor(m,board,source)).pdf,'Different.pdf');
  assert.equal((await sourceFor(reloaded,board,source)).pdf,source.pdf);
  opts.permission='denied';
  await assert.rejects(sourceFor(reloaded,board,source),code('PERMISSION'));
}));
test('crop map follows internal board, PDF and ancestor renames, board moves, and non-clobbering restores only',()=>run(async({m,root,db})=>{
  for(const name of ['Notes','Elsewhere'])await m.createFolder(name);
  const board=(await m.createFile('Notes/Study',scene('old'))).path,c=cropRecord();
  await fs.writeFile(P.join(root,c.pdf),'%PDF-1.4\n');
  await m.setCropSource(board,c);
  await m.renameEntry('Notes','Course');
  assert.equal((await sourceFor(m,'Course/Study.excalidraw',c)).pdf,'Course/Ref.PDF');
  assert.equal(await sourceFor(m,board,c),null);
  const renamed=await m.renameEntry('Course/Study.excalidraw','Summary');
  const moved=await m.move(renamed.path,'Elsewhere');
  await assert.rejects(m.renameEntry('Course/Ref.PDF','../Bad'),code('INVALID_PATH'));
  assert.equal((await sourceFor(m,moved.path,c)).pdf,'Course/Ref.PDF');
  const removed=await m.remove('Elsewhere');
  await m.createFolder('Elsewhere');await m.createFile(moved.path,scene('new'));
  assert.equal(await sourceFor(m,moved.path,c),null);
  await m.renameEntry('Course/Ref.PDF','Week 1.2');
  const restored=await m.restore(removed.token),resumed=await Manager.open(db);
  assert.equal(restored.path,'Elsewhere (restored)');
  assert.equal((await sourceFor(resumed,restored.path+'/Summary.excalidraw',c)).pdf,'Course/Week 1.2.PDF');
  assert.equal(await sourceFor(resumed,moved.path,c),null);
  assert.equal((await m.read(moved.path)).scene.elements[0].id,'new');
}));
test('malformed crop metadata cannot name an external, hidden, non-PDF or out-of-range source',()=>run(async({m,db})=>{
  for(const invalid of [{pdf:'../a.pdf'},{pdf:'https://invalid.test/a.pdf'},{pdf:'Hidden/.private.pdf'},{pdf:'other.txt'},
      {page:-1},{page:1.2},{page:100001},{rotation:4},{zoom:0},{zoom:Infinity},{box:{x0:0,y0:0,x1:1.2,y1:1}},
      {box:{x0:0,y0:0,x1:1,y1:NaN}},{id:'unnamed'},{fileId:'file'},{imageHash:'fake'},{pdfHash:'fake'}]){
    await assert.rejects(m.setCropSource('Local.excalidraw',cropRecord(invalid)),e=>['INVALID_PATH','INVALID_FILE'].includes(e.code));
  }
  assert.equal((await db.prefix('meta',['crop-source-v1',m.activeId])).length,0);
}));

const paint=path=>({op:'style',path,icon:'flask',color:'#AA33CC',highlight:'#12ab8f'});
const pinFolder=path=>({op:'pin',path,pinned:true});
const styleOf=(prefs,path)=>new Map(prefs.styles).get(path);
const ranksOf=(prefs,path)=>Array.from(new Map(prefs.orders).get(path)||[]);
const setOrder=async(m,dir,names)=>m.updateExplorer({
  op:'order',dir,names,revision:(await m.getExplorer())?.revision??null,
});
test('explorer preferences are local, independent of resume, atomic across tabs, and separate per registered root',()=>run(async({m,db,root,temp,opts})=>{
  for(const p of ['A','B','__proto__','__proto__/constructor'])await m.createFolder(p);
  const path=(await m.createFile('A/Board',scene('draft'))).path;
  const before=await fs.readFile(P.join(root,path)),id=m.activeId,other=await Manager.open(db,id);
  assert.equal(await m.getExplorer(),null);
  opts.hooks.write=opts.hooks.remove=()=>assert.fail('a cosmetic change must not touch the filesystem');
  await Promise.all([m.updateExplorer(paint('__proto__')),other.updateExplorer(pinFolder('__proto__')),
    other.updateExplorer({op:'sort',fileSort:'smallest',folderSort:'za',groups:'files'})]);
  await setOrder(m,'',['__proto__','B','A']);
  await other.setMeta('workspace-ui-v1',{sort:'az',favs:['B']});
  const saved=await (await Manager.open(db)).getExplorer();
  const style=styleOf(saved,'__proto__');
  assert.equal(saved.fileSort,'smallest');assert.equal(saved.folderSort,'manual');assert.equal(saved.groups,'files');
  assert.equal(style.icon,'flask');assert.equal(style.color,'#aa33cc');assert.equal(style.pinned,true);
  assert.deepEqual(ranksOf(saved,''),['__proto__','B','A']);
  assert.deepEqual(await fs.readdir(root),['A','B','__proto__']);
  assert.deepEqual(await fs.readFile(P.join(root,path)),before);
  const separate=P.join(temp,'Separate');await fs.mkdir(separate);
  await other.attach(new Disk(separate,opts));await other.createFolder('__proto__');
  assert.equal(await other.getExplorer(),null);
  await other.updateExplorer(pinFolder('__proto__'));
  assert.equal(styleOf(await other.getExplorer(),'__proto__').icon,'folder');
  assert.deepEqual(await m.getExplorer(),saved);
  assert.equal(saved.baseSort,'za');
  const reset={op:'sort',folderSort:'manual',fileSort:'smallest',groups:'files',clearOrder:''};
  await assert.rejects(m.updateExplorer({...reset,revision:null}),code('CONFLICT'));
  const cleared=await m.updateExplorer({...reset,revision:saved.revision});
  assert.equal(cleared.orders.length,0);assert.equal(styleOf(cleared,'__proto__').pinned,true);
}));
test('explorer rejects unsafe data, missing siblings, duplicate ranks and stale concurrent changes without saving them',()=>run(async({m,opts})=>{
  await m.createFolder('A');await m.createFolder('B');
  const original=await setOrder(m,'',['B','A']);
  const order={op:'order',dir:'',revision:original.revision,names:['A','B']};
  for(const invalid of [paint('../A'),pinFolder('.hidden'),{...paint('A'),icon:'<svg>'},{...paint('A'),color:'red'},
      {...paint('A'),highlight:'url(invalid)'},{...pinFolder('A'),pinned:1},
      {op:'sort',folderSort:'az',fileSort:'az',groups:'files',clearOrder:'/etc',revision:original.revision},
      {op:'sort',fileSort:'az',folderSort:'za',groups:'arbitrary'},{op:'remove'},{...order,names:['A','A']},
      {...order,names:['A','B/Child']}]){
    await assert.rejects(m.updateExplorer(invalid),code('INVALID_PATH'));
  }
  for(const names of [['A','missing'],['B'],['B','A','extra']])
    await assert.rejects(m.updateExplorer({...order,names}),code('CONFLICT'));
  await assert.rejects(m.updateExplorer({...order,names:Array(20001).fill('B')}),code('TOO_LARGE'));
  assert.deepEqual(await m.getExplorer(),original);
  await m.createFolder('C');
  await assert.rejects(m.updateExplorer(order),code('CONFLICT'));
  const updated=await m.updateExplorer(pinFolder('A'));
  await assert.rejects(m.updateExplorer({...order,names:['A','B','C']}),code('CONFLICT'));
  opts.permission='denied';
  await assert.rejects(m.updateExplorer(paint('A')),code('PERMISSION'));
  opts.permission='granted';assert.deepEqual(await m.getExplorer(),updated);
}));
test('date/size sorting requests only public file metadata and handles deletion, bounds, cancellation and escaping links',()=>run(async({m,root,temp,opts})=>{
  await m.createFolder('A');await fs.writeFile(P.join(root,'A','Note.txt'),'fixture');
  const data=await m.fileStats(['missing.txt','A/Note.txt','A']);
  assert.equal(data.length,1);assert.deepEqual(Object.keys(data[0]).sort(),['modified','path','size']);
  assert.equal(data[0].path,'A/Note.txt');assert.equal(data[0].size,7);
  await assert.rejects(m.fileStats(['A/.secret']),code('INVALID_PATH'));
  await assert.rejects(m.fileStats(['../away']),code('INVALID_PATH'));
  await assert.rejects(m.fileStats(Array(385).fill('A/Note.txt')),code('TOO_LARGE'));
  await assert.rejects(m.fileStats(['A/Note.txt'],{aborted:true}),code('CANCELLED'));
  const away=P.join(temp,'External.txt');await fs.writeFile(away,'out of bounds');
  await fs.symlink(away,P.join(root,'A','Alias.txt'));
  await assert.rejects(m.fileStats(['A/Alias.txt']),code('PERMISSION'));
  opts.permission='denied';await assert.rejects(m.fileStats(['A/Note.txt']),code('PERMISSION'));
}));
test('rename, confirmed move with a saved placement and restore remap complete branches, never similarly named folders',()=>run(async({m,db,root})=>{
  for(const p of ['Bio','Biology','Bio/N','Bio/M','Target','Target/Sibling'])await m.createFolder(p);
  await m.createFile('Bio/N/Board',scene('preserve'));
  await m.updateExplorer(paint('Bio/N'));await m.updateExplorer(pinFolder('Bio'));
  await m.updateExplorer(pinFolder('Biology'));await setOrder(m,'Bio',['N','M']);
  await setOrder(m,'',['Target','Bio','Biology']);await m.renameEntry('Bio','Music','directory');
  const prefs=await m.getExplorer();assert.deepEqual(ranksOf(prefs,''),['Target','Music','Biology']);
  assert.deepEqual(ranksOf(prefs,'Music'),['N','M']);assert.equal(styleOf(prefs,'Music/N').icon,'flask');
  assert.equal(styleOf(prefs,'Biology').pinned,true);assert(!styleOf(prefs,'Bio/N'));
  const placement={revision:prefs.revision,names:['Music','Sibling']};
  await assert.rejects(m.moveFolder('Music','Target',{...placement,revision:null}),code('CONFLICT'));
  await assert.rejects(m.moveFolder('Music','Target',{...placement,names:['Music']}),code('CONFLICT'));
  assert.deepEqual(await fs.readdir(P.join(root,'Target')),['Sibling']);
  const moved=await m.moveFolder('Music','Target',placement);
  const restart=await Manager.open(db),saved=await restart.getExplorer();
  assert.equal(moved.path,'Target/Music');assert.deepEqual(ranksOf(saved,''),['Target','Biology']);
  assert.deepEqual(ranksOf(saved,'Target'),['Music','Sibling']);assert.deepEqual(ranksOf(saved,moved.path),['N','M']);
  assert.equal(styleOf(saved,moved.path+'/N').color,'#aa33cc');assert.equal(styleOf(saved,moved.path).pinned,true);
  const rec=await restart.remove(moved.path),trashed=await m.getExplorer();
  assert(!styleOf(trashed,moved.path));assert.deepEqual(ranksOf(trashed,'Target'),['Sibling']);
  await m.createFolder(moved.path);await m.updateExplorer(paint(moved.path));
  const recovered=await m.restore(rec.token),restored=await restart.getExplorer();
  assert.notEqual(recovered.path,moved.path);assert.equal(styleOf(restored,moved.path).pinned,false);
  assert.equal(styleOf(restored,recovered.path).pinned,true);
  assert.equal(styleOf(restored,recovered.path+'/N').icon,'flask');
  assert.deepEqual(ranksOf(restored,recovered.path),['N','M']);
  assert.deepEqual(await db.prefix('meta',['explorer-trash-v1',m.activeId]),[]);
  assert.equal((await diskScene(root,recovered.path+'/N/Board.excalidraw')).elements[0].id,'preserve');
}));
test('a newly created folder never inherits stale path-based pins, colors or child orders after an outside deletion',()=>run(async({m,root})=>{
  for(const p of ['A','A/Child','A2'])await m.createFolder(p);
  await m.updateExplorer(pinFolder('A'));await m.updateExplorer(paint('A/Child'));await m.updateExplorer(paint('A2'));
  await setOrder(m,'',['A2','A']);await setOrder(m,'A',['Child']);
  await fs.rename(P.join(root,'A'),P.join(root,'External'));
  const created=await m.createFolder('A'),prefs=await m.getExplorer();
  assert.equal(created.explorerChanged,true);assert(!styleOf(prefs,'A'));assert(!styleOf(prefs,'A/Child'));
  assert.equal(styleOf(prefs,'A2').icon,'flask');assert.deepEqual(ranksOf(prefs,''),['A2']);assert.deepEqual(ranksOf(prefs,'A'),[]);
}));
test('a duplicate at a reused name drops stale style, pin and rank without changing the original or its sibling',()=>run(async({m,root,db})=>{
  for(const name of ['S','S/N','S (copy)','S (copy)/N','Sibling'])await m.createFolder(name);
  await m.updateExplorer(paint('S'));await m.updateExplorer(pinFolder('S (copy)'));
  await m.updateExplorer(paint('S (copy)/N'));await m.updateExplorer(pinFolder('Sibling'));
  await setOrder(m,'',['S (copy)','Sibling','S']);await setOrder(m,'S (copy)',['N']);
  await fs.rename(P.join(root,'S (copy)'),P.join(root,'External'));
  const copy=await m.duplicate('S'),prefs=await (await Manager.open(db)).getExplorer();
  assert.equal(copy.path,'S (copy)');assert.equal(copy.explorerChanged,true);
  assert(!styleOf(prefs,copy.path));assert(!styleOf(prefs,copy.path+'/N'));
  assert.deepEqual(ranksOf(prefs,copy.path),[]);assert.deepEqual(ranksOf(prefs,''),['Sibling','S']);
  assert.equal(styleOf(prefs,'S').icon,'flask');assert.equal(styleOf(prefs,'Sibling').pinned,true);
  assert.deepEqual(await fs.readdir(P.join(root,'External')),['N']);
}));
for(const point of ['read','resolve']){
  test('an external edit during final backup '+point+' survives with the verified destination retained',()=>run(async({m,root,opts})=>{
    await m.createFolder('S');await m.createFolder('D');
    const p=(await m.createFile('S/Board',scene('v1'))).path,dest=P.join(root,'D',p);
    let reads=0,wrote=false;
    const edit=async()=>{
      if(reads!==2||wrote)return;
      wrote=true;await fs.writeFile(P.join(root,p),JSON.stringify(scene('v2')));
    };
    opts.hooks.read=async(h,data)=>{if(h.p===dest&&data.length){reads++;if(point==='read')await edit();}};
    opts.hooks.resolved=async(_,h)=>{if(h.p===dest&&point==='resolve')await edit();};
    await assert.rejects(m.moveFolder('S','D'),e=>e.code==='CONFLICT'&&e.details?.partial);
    assert(wrote,'late writer must actually run');
    assert.equal((await diskScene(root,p)).elements[0].id,'v2');
    assert.equal((await diskScene(root,'D/'+p)).elements[0].id,'v1');
  }));
}
test('an empty source swapped to an unrelated file during final destination checks is never unlinked',()=>run(async({m,root,opts})=>{
  await m.createFolder('S');await m.createFolder('D');
  const src=P.join(root,'S'),dest=P.join(root,'D','S');
  let sawDestination=false,verifiedSource=false,swapped=false;
  opts.hooks.resolved=async(_,h)=>{
    if(h.p===dest){
      if(verifiedSource&&!swapped){
        swapped=true;await fs.rename(src,P.join(root,'Elsewhere'));await fs.writeFile(src,'unrelated');
      }
      sawDestination=true;
    }
    if(sawDestination&&h.p===src)verifiedSource=true;
  };
  await assert.rejects(m.moveFolder('S','D'),e=>e.code==='CONFLICT'&&e.details?.partial);
  assert(swapped);assert.equal(await fs.readFile(src,'utf8'),'unrelated');
  assert.deepEqual(await fs.readdir(P.join(root,'Elsewhere')),[]);
}));
for(const check of [3,4]){
  test('never merge into a directory populated during destination check '+check,()=>run(async({m,root,opts})=>{
    await m.createFolder('S');await m.createFolder('D');
    const board=(await m.createFile('S/Board',scene('safe'))).path,dest=P.join(root,'D','S');
    let checks=0;
    opts.hooks.absent=async(parent,name)=>{
      if(P.join(parent.p,name)===dest&&++checks===check){
        await fs.mkdir(dest);await fs.writeFile(P.join(dest,'unrelated.txt'),'keep');
      }
    };
    await assert.rejects(m.moveFolder('S','D'),code('EXISTS'));
    assert.equal(checks,check);assert.deepEqual(await fs.readdir(dest),['unrelated.txt']);
    assert.equal(await fs.readFile(P.join(dest,'unrelated.txt'),'utf8'),'keep');
    assert.equal((await diskScene(root,board)).elements[0].id,'safe');
  }));
}
test('a stale trash confirmation cannot select a replacement of the other kind',()=>run(async({m,root})=>{
  const p='Swap.excalidraw';await m.createFolder(p);
  await assert.rejects(m.remove(p,'file'),code('CONFLICT'));
  await fs.rename(P.join(root,p),P.join(root,'Original'));await m.createFile(p,scene('new'));
  await assert.rejects(m.remove(p,'directory'),code('CONFLICT'));
  assert.deepEqual(await m.listTrash(),[]);assert.equal((await m.read(p)).scene.elements[0].id,'new');
}));
test('registered roots and their ancestors cannot move, rename or enter trash; nested draft recovery still works',()=>run(async({m,db,root,opts})=>{
  for(const p of ['S','S/Sub','D'])await m.createFolder(p);
  const inner=await Manager.open(db);await inner.attach(new Disk(P.join(root,'S','Sub'),opts));
  for(const p of ['S','S/Sub']){
    for(const attempt of [()=>m.moveFolder(p,'D'),()=>m.move(p,'D'),()=>m.renameEntry(p,'Moved'),
      ()=>m.rename(p,'Moved'),()=>m.remove(p,'directory')])await assert.rejects(attempt(),code('BUSY'));
  }
  const p=(await inner.createFile('Board',scene('disk'))).path,rev=(await inner.read(p)).revision;
  const draft=await inner.keepDraft(p,scene('recover'),rev,'writer');
  await assert.rejects(m.moveFolder('S','D'),code('BUSY'));
  const recovered=await inner.recoverCanvas('draft:'+draft.token,'writer');
  assert.equal((await inner.read(recovered.path)).scene.elements[0].id,'recover');
  assert.equal((await inner.read(p)).revision,rev);assert.deepEqual(await m.listTrash(),[]);
  assert.deepEqual(await fs.readdir(P.join(root,'D')),[]);
}));
for(const mover of ['ancestor','descendant']){
  test('drafts through another root protect source and target when the '+mover+' moves a folder',()=>run(async({m,db,root,opts})=>{
    for(const path of ['S','S/Plan','S/Plan/N','S/Plan 2','S/D'])await m.createFolder(path);
    const p=(await m.createFile('S/Plan/N/Notes',scene('v1'))).path,rev=(await m.read(p)).revision;
    const other=await Manager.open(db);await other.attach(new Disk(P.join(root,'S'),opts));
    const [moving,writing,local,remote]=mover==='ancestor'?[m,other,'S/','']:[other,m,'','S/'];
    const from=local+'Plan',to=local+'D';
    for(const d of ['Plan','D/Plan']){
      const at=remote+d+'/N/Notes.excalidraw',draft=await writing.keepDraft(at,scene('v2'),rev,'writer');
      await assert.rejects(moving.moveFolder(from,to),code('BUSY'));
      if(d==='Plan'){
        await assert.rejects(moving.remove(from),code('BUSY'));
        await assert.rejects(moving.renameEntry(from,'New'),code('BUSY'));
        assert.equal((await moving.moveFolder(local+'Plan 2',to)).path,to+'/Plan 2');
      }
      assert.equal((await writing.getDraft(at,'writer')).token,draft.token);
      await writing.clearDraft(at,draft.token,'writer');
    }
    assert.equal((await m.read(p)).revision,rev);
    assert.equal((await moving.moveFolder(from,to)).path,to+'/Plan');
  }));
}
test('overlapping roots serialize competing saves but do not block reads or search during a staged write', {timeout:5000},()=>run(async({m,db,root,opts})=>{
  await m.createFolder('S');
  const p=(await m.createFile('S/Notes',scene('disk'))).path,rev=(await m.read(p)).revision;
  const other=await Manager.open(db);await other.attach(new Disk(P.join(root,'S'),opts));
  let release,start,writers=0;
  const gate=new Promise(r=>{release=r;}),entered=new Promise(r=>{start=r;});
  opts.hooks.close=async()=>{writers++;start();await gate;};
  const one=m.save(p,scene('first'),rev);
  await entered;
  const both=Promise.allSettled([one,other.save('Notes.excalidraw',scene('second'),rev)]);
  try{
    assert.equal((await other.read('Notes.excalidraw')).revision,rev);
    assert.equal((await other.search('Notes'))[0].path,'Notes.excalidraw');
  }finally{release();}
  const result=await both;
  assert.equal(writers,1);assert.equal(result[0].status,'fulfilled');assert.equal(result[1].reason.code,'CONFLICT');
  assert.equal((await diskScene(root,p)).elements[0].id,'first');
}));
test('overlapping roots remap only their own settings, in both directions; an unavailable unrelated root cannot block them',()=>run(async({m,root,temp,opts,db})=>{
  for(const p of ['S','S/Project','S/Project/Sub','S/Target'])await m.createFolder(p);
  const inner=await Manager.open(db);await inner.attach(new Disk(P.join(root,'S'),opts));
  const elsewhere=P.join(temp,'Away'),outside=await Manager.open(db);
  await fs.mkdir(elsewhere);
  const unavailable=new Disk(elsewhere,opts);await outside.attach(unavailable);
  await outside.createFolder('Project');const untouched=await outside.updateExplorer(pinFolder('Project'));
  unavailable.resolve=async()=>{throw dom('NotAllowedError');};
  await m.updateExplorer(pinFolder('S/Project'));await setOrder(m,'S/Project',['Sub']);
  await inner.updateExplorer(paint('Project'));await inner.moveFolder('Project','Target');
  assert(!styleOf(await m.getExplorer(),'S/Project'));
  assert.equal(styleOf(await m.getExplorer(),'S/Target/Project').pinned,true);
  assert.deepEqual(ranksOf(await m.getExplorer(),'S/Target/Project'),['Sub']);
  assert.equal(styleOf(await inner.getExplorer(),'Target/Project').pinned,false);
  await m.renameEntry('S/Target/Project','Plans','directory');
  const parent=styleOf(await m.getExplorer(),'S/Target/Plans'),child=styleOf(await inner.getExplorer(),'Target/Plans');
  assert.equal(parent.icon,'folder');assert.equal(parent.pinned,true);
  assert.equal(child.icon,'flask');assert.equal(child.pinned,false);
  assert(!styleOf(await inner.getExplorer(),'Target/Project'));
  assert.deepEqual(await outside.getExplorer(),untouched);
}));
for(const operation of ['move out','move in','trash','duplicate']){
  test('a new folder in a nested workspace cannot inherit the old alias pin after '+operation,()=>run(async({m,db,root,opts})=>{
    for(const p of ['S','S/Project','D'])await m.createFolder(p);
    const inner=await Manager.open(db);await inner.attach(new Disk(P.join(root,'S'),opts));
    await inner.updateExplorer(pinFolder('Project'));
    if(operation==='trash')await m.remove('S/Project','directory');
    else await m.moveFolder('S/Project','D');
    if(operation==='move in'||operation==='duplicate'){
      await m.createFolder('Project');await m.updateExplorer(paint('Project'));
      if(operation==='move in')await m.moveFolder('Project','S');
      else await m.duplicate('Project','S');
    }else await m.createFolder('S/Project');
    const restart=await Manager.open(db,inner.activeId);
    assert.equal((await restart.entryInfo('Project')).kind,'directory');
    assert(!styleOf(await restart.getExplorer(),'Project'));
    if(operation==='move in')assert.equal(styleOf(await m.getExplorer(),'S/Project').icon,'flask');
  }));
}
for(const mode of ['removed','overwritten']){
  test('last containment check cannot leave a '+mode+' destination as the only copy',()=>run(async({m,root,opts})=>{
    await m.createFolder('S');await m.createFolder('D');
    const p=(await m.createFile('S/Board',scene('original'))).path,target=P.join(root,'D',p);
    const verify=m.verify.bind(m);
    let armed=false,hit=false;
    m.verify=async(h,...args)=>{await verify(h,...args);if(h.p===P.join(root,'S'))armed=true;};
    opts.hooks.resolved=async(_,h)=>{
      if(!armed||hit||h.p!==target)return;
      hit=true;
      if(mode==='removed')await fs.unlink(target);else await fs.writeFile(target,'newer');
    };
    await assert.rejects(m.moveFolder('S','D'));
    assert(hit);assert.equal((await diskScene(root,p)).elements[0].id,'original');
    if(mode==='overwritten')assert.equal(await fs.readFile(target,'utf8'),'newer');
    assert.equal((await m.listCanvasBackups()).length,0);
  }));
}
for(const type of ['pdf','excalidraw'])for(const occupied of [false,true]){
  test('interrupted '+type+' removal with destination gone and source '+(occupied?'occupied':'vacant'),()=>run(async({m,root,db,opts,temp})=>{
    await m.createFolder('Source');await m.createFolder('Target');
    const path='Source/Item.'+type,file=P.join(root,path),target=P.join(root,'Target',path);
    const bytes=Buffer.from(type==='pdf'?'%PDF-1.7\nlesson\n%%EOF':JSON.stringify(scene('key note')));
    await fs.writeFile(file,bytes);
    let hit=false;
    opts.hooks.afterRemove=async(parent,name)=>{
      if(P.join(parent.p,name)!==file)return;
      hit=true;await fs.unlink(target);if(occupied)await fs.writeFile(file,'outside edit');
    };
    await assert.rejects(m.moveFolder('Source','Target'),e=>e.details?.partial&&
      (occupied?e.message.includes('Interrupted move'):e.details.rolledBack===1));
    assert(hit);
    const restart=await Manager.open(db,m.activeId),items=await restart.listCanvasBackups();
    if(!occupied){
      assert.equal(items.length,0);assert.deepEqual(await fs.readFile(file),bytes);return;
    }
    assert.equal(await fs.readFile(file,'utf8'),'outside edit');
    assert.equal(items.length,1);const [item]=items;
    assert.equal(item.path,path);assert.equal(item.reason,'Interrupted move');
    assert.deepEqual(Object.keys(item).sort(),['path','reason','time','token']);
    await assert.rejects(restart.moveFolder('Source','Target'),code('BUSY'));
    await assert.rejects(restart.recoverCanvas('move:'+crypto.randomUUID()),code('BUSY'));
    const other=P.join(temp,'Other');await fs.mkdir(other);
    const wrong=new Manager(db,{id:m.activeId,handle:new Disk(other,opts)});
    assert.equal((await wrong.listCanvasBackups()).length,0);
    await assert.rejects(wrong.recoverCanvas(item.token),code('BUSY'));
    assert.deepEqual(await fs.readdir(other),[]);
    opts.permission='denied';await assert.rejects(restart.recoverCanvas(item.token),code('PERMISSION'));
    opts.permission='granted';assert.equal((await restart.listCanvasBackups())[0].token,item.token);
    opts.hooks.afterClose=h=>fs.writeFile(h.p,'interference');
    await assert.rejects(restart.recoverCanvas(item.token),code('CONFLICT'));
    delete opts.hooks.afterClose;
    const attempts=await Promise.allSettled([restart.recoverCanvas(item.token),m.recoverCanvas(item.token)]);
    const [success]=attempts.filter(x=>x.status==='fulfilled');
    assert.equal(attempts.filter(x=>x.reason?.code==='BUSY').length,1);
    assert(!success.value.path.includes('/'));assert(success.value.path.endsWith('.'+type));
    assert.deepEqual(await fs.readFile(P.join(root,success.value.path)),bytes);
    assert.equal(await fs.readFile(file,'utf8'),'outside edit');assert.equal((await m.listCanvasBackups()).length,0);
  }));
}
for(const failure of ['quota','corruption']){
  test('staging '+failure+' stops a folder move before source removal',()=>run(async({m,root,db,opts})=>{
    await m.createFolder('A');await m.createFolder('B');
    const p=(await m.createFile('A/Board',scene('safe'))).path,put=db.put;
    let hit=false,removed=false;
    db.put=async(table,key,value)=>{
      if(table==='meta'&&key[0]==='folder-move-recovery-v1'){
        hit=true;if(failure==='quota')throw dom('QuotaExceededError');
        value={...value,blob:new Blob(['damaged'])};
      }
      return put(table,key,value);
    };
    opts.hooks.remove=()=>{removed=true;};
    await assert.rejects(m.moveFolder('A','B'),code(failure==='quota'?'QUOTA':'STORAGE'));
    assert(hit);assert(!removed);assert.equal((await diskScene(root,p)).elements[0].id,'safe');
    assert.equal((await m.listCanvasBackups()).length,0);
  }));
}
test('dedicated folder move preserves PDF bytes, empty directories, board signatures and crop sources without widening legacy actions',()=>run(async({m,root,db})=>{
  for(const p of ['Notes','Notes/Empty','Destination'])await m.createFolder(p);
  const board=(await m.createFile('Notes/Study',scene('payload'))).path,source=cropRecord();
  const data=Buffer.from('%PDF-1.7\n\x00fixture\n%%EOF','binary');
  await fs.writeFile(P.join(root,source.pdf),data);await m.setCropSource(board,source);
  const before=await m.read(board);
  for(const f of [()=>m.move('Notes','Destination'),()=>m.rename('Notes','Another'),()=>m.duplicate('Notes'),()=>m.remove('Notes')])
    await assert.rejects(f(),code('MIXED_FOLDER'));
  assert.deepEqual(await m.listTrash(),[]);
  const result=await m.moveFolder('Notes','Destination'),next=await Manager.open(db);
  assert.equal(result.path,'Destination/Notes');assert.equal(result.kind,'directory');
  assert.equal((await next.read('Destination/'+board)).revision,before.revision);
  assert.equal((await sourceFor(next,'Destination/'+board,source)).pdf,'Destination/'+source.pdf);
  assert.equal(await sourceFor(next,board,source),null);
  assert.deepEqual(await fs.readdir(P.join(root,result.path,'Empty')),[]);
  assert.deepEqual(await fs.readFile(P.join(root,'Destination',source.pdf)),data);
  assert.deepEqual(await fs.readdir(root),['Destination']);
  assert.equal((await next.moveFolder(result.path,'')).path,'Notes');
}));
test('confirmed folder move refuses hidden or unsupported contents, malformed PDFs and outside aliases before copying anything',()=>run(async({m,root,temp})=>{
  await m.createFolder('A');await m.createFolder('Target');await m.createFile('A/Board',scene('local'));
  await m.createFolder('A/Nested');const saved=await m.updateExplorer(pinFolder('A'));
  const away=P.join(temp,'Away');await fs.writeFile(away,'outside');
  for(const [name,expected] of [['.DS_Store','MIXED_FOLDER'],['A.txt','MIXED_FOLDER'],['broken.Pdf','INVALID_PDF'],['Alias.excalidraw','PERMISSION']]){
    const f=P.join(root,'A','Nested',name);
    if(name==='Alias.excalidraw')await fs.symlink(away,f);else await fs.writeFile(f,'untouched');
    await assert.rejects(m.moveFolder('A','Target'),code(expected));
    assert.deepEqual(await fs.readdir(P.join(root,'Target')),[]);
    assert.deepEqual(await m.getExplorer(),saved);assert.equal((await diskScene(root,'A/Board.excalidraw')).elements[0].id,'local');
    assert.equal(await fs.readFile(f,'utf8'),name==='Alias.excalidraw'?'outside':'untouched');
    await fs.unlink(f);
  }
}));
test('cycle, collision, stale kind, and unsaved source or destination draft never permit a confirmed folder transfer',()=>run(async({m,root,db})=>{
  for(const p of ['A','A/N','Target','Other','Target/A'])await m.createFolder(p);
  const board=(await m.createFile('A/Study',scene('original'))).path,rev=(await m.read(board)).revision;
  await m.createFile('Target/A/Study',scene('existing'));
  for(const d of ['A','A/N',''])await assert.rejects(m.moveFolder('A',d),code('INVALID_PATH'));
  await assert.rejects(m.moveFolder('A','Target'),code('EXISTS'));
  await assert.rejects(m.moveFolder(board,'Target'),code('WRONG_KIND'));
  await assert.rejects(m.renameEntry(board,'Wrong','directory'),code('CONFLICT'));
  await assert.rejects(m.move('A','Other','file'),code('CONFLICT'));
  const other=await Manager.open(db);
  for(const path of [board,'Other/'+board]){
    const draft=await m.keepDraft(path,scene('new work'),rev,'editing');
    await assert.rejects(other.moveFolder('A','Other'),code('BUSY'));
    assert.equal((await m.getDraft(path,'editing')).token,draft.token);
    await m.clearDraft(path,draft.token,'editing');
  }
  assert.equal((await diskScene(root,'Target/A/Study.excalidraw')).elements[0].id,'existing');
  assert.equal((await m.read(board)).revision,rev);assert.deepEqual(await fs.readdir(P.join(root,'Other')),[]);
}));
test('a source moved out of the workspace during rollback is never written through a replacement link',()=>run(async({m,root,temp,opts})=>{
  await m.createFolder('A');await m.createFolder('Target');
  const path=(await m.createFile('A/Board',scene('original'))).path;
  const external=P.join(temp,'Elsewhere'),original=await fs.readFile(P.join(root,path));
  opts.hooks.remove=async(d,name)=>{
    if(name!=='A')return;
    await fs.rename(P.join(d.p,name),external);await fs.symlink(external,P.join(d.p,name));
    throw dom('InvalidModificationError');
  };
  await assert.rejects(m.moveFolder('A','Target'),e=>e.details?.partial&&e.details?.skipped>0);
  assert.deepEqual(await fs.readdir(external),[]);
  assert.deepEqual(await fs.readFile(P.join(root,'Target',path)),original);
}));
for(const mode of ['quota','replaced','revoked','late sibling']){
  test('a confirmed folder move retains original boards and preferences on '+mode,()=>run(async({m,root,opts})=>{
    await m.createFolder('A');await m.createFolder('Target');
    const board=(await m.createFile('A/Study',scene('keep'))).path;
    const original=await fs.readFile(P.join(root,board)),saved=await m.updateExplorer(pinFolder('A'));
    if(mode==='quota')opts.hooks.close=()=>{throw dom('QuotaExceededError');};
    if(mode==='replaced')opts.hooks.afterClose=h=>fs.writeFile(h.p,'new destination');
    if(mode==='revoked')opts.hooks.afterClose=()=>{opts.permission='denied';};
    if(mode==='late sibling')opts.hooks.remove=async(dir,n)=>{
      if(n==='A')await fs.writeFile(P.join(dir.p,'A','new.txt'),'new sibling');
    };
    await assert.rejects(m.moveFolder('A','Target'),e=>e.details?.partial===true);
    opts.permission='granted';
    assert.deepEqual(await fs.readFile(P.join(root,board)),original);assert.deepEqual(await m.getExplorer(),saved);
    if(mode==='replaced')assert.equal(await fs.readFile(P.join(root,'Target',board),'utf8'),'new destination');
    if(mode==='late sibling'){
      assert.equal(await fs.readFile(P.join(root,'A','new.txt'),'utf8'),'new sibling');
      assert.deepEqual(await fs.readFile(P.join(root,'Target',board)),original);
    }
  }));
}
