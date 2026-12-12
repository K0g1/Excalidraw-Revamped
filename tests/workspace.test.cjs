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
  async resolve(other){try{const rel=P.relative(await fs.realpath(this.p),await fs.realpath(other.p));return !rel?[]:rel.startsWith('..')||P.isAbsolute(rel)?null:rel.split(P.sep);}catch{return null;}}
  async child(n,kind,create){
    const p=P.join(this.p,n);let st;
    try{st=await fs.stat(p);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(!st&&create){if(kind==='file'){await fs.writeFile(p,'',{flag:'wx'});}else await fs.mkdir(p);st=await fs.stat(p);}
    if(!st)throw dom('NotFoundError');
    if((st.isDirectory()?'directory':'file')!==kind)throw dom('TypeMismatchError');
    return new Disk(p,this.opts,kind);
  }
  getDirectoryHandle(n,o={}){this.opts.lookups=(this.opts.lookups||0)+1;return this.child(n,'directory',o.create);}
  getFileHandle(n,o={}){return this.child(n,'file',o.create);}
  async *entries(){for(const name of await fs.readdir(this.p)){const p=P.join(this.p,name);let st;try{st=await fs.stat(p);}catch{continue;}yield[name,new Disk(p,this.opts,st.isDirectory()?'directory':'file')];}}
  async getFile(){try{const contents=await fs.readFile(this.p);return new Blob([contents]);}catch(e){if(e.code==='ENOENT')throw dom('NotFoundError');throw e;}}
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
