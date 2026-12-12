/* Optional component check: real Chromium FileSystemAccess handles + real IndexedDB in
 * a disposable origin-private filesystem. This is NOT a system-picker or a live site test.
 * Run: CHROME=/path/to/chrome node tests/workspace-browser.cjs (requires Playwright).
 */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const args=['--disable-dev-shm-usage'];
 if(process.env.EXR_SERVERLESS==='1')args.push('--no-sandbox','--single-process','--no-zygote','--disable-gpu');
 const browser=await chromium.launch({headless:true,...(process.env.CHROME?{executablePath:process.env.CHROME}:{}),args});
 try{
  const context=await browser.newContext();await context.route('https://storage-check.invalid/**',r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Workspace component test</title>'}));
  const page=await context.newPage();const core=path.join(__dirname,'../extension/workspace-core.js');
  await page.goto('https://storage-check.invalid/');await page.addScriptTag({path:core});
  const verified=await page.evaluate(async()=>{
   const {Manager,Database,blankScene}=RevWorkspaceCore;const db=await Database.open(), root=await(await navigator.storage.getDirectory()).getDirectoryHandle('Synthetic-'+crypto.randomUUID(),{create:true});
   const m=await Manager.open(db);await m.attach(root);const p=(await m.createFile('Board',blankScene())).path,base=await m.read(p);
   const next={...base.scene,elements:[{id:'disk-roundtrip',type:'text',text:'hello'}]};const saved=await m.save(p,next,base.revision);
   const raw=JSON.parse(await(await(await root.getFileHandle(p)).getFile()).text());
   const external={...base.scene,elements:[{id:'separate-writer',type:'text',text:'changed'}]};
   const alt=await(await root.getFileHandle(p)).createWritable();await alt.write(JSON.stringify(external));await alt.close();
   let caught=false;try{await m.save(p,next,saved.revision);}catch(e){caught=e.code==='CONFLICT';}
   const copy=await m.duplicate(p), recovery=await m.saveCopy(p,next);
   await m.createFolder('Section');await m.duplicate(p,'Section');const moved=await m.rename('Section/Board.excalidraw','Other');
   const rec=await m.remove(moved.path);await m.createFile(moved.path,blankScene());const restored=await m.restore(rec.token);
   const names=[copy.path,recovery.path,restored.path],opened=await Promise.all(names.map(x=>m.read(x)));
   // Persist the reference only in IndexedDB, independently of board bytes.
   const link={id:'rev-crop-'+crypto.randomUUID(),fileId:'rev-file-'+crypto.randomUUID(),pdf:'Chapter.pdf',
      imageHash:'1'.repeat(64),pdfHash:'2'.repeat(64),page:3,box:{x0:0,y0:.2,x1:1,y1:.7},rotation:2,zoom:null};
   await m.setCropSource(p,link);
   await m.setMeta('session',{open:p});
   await m.keepDraft(p,next,(await m.read(p)).revision,'synthetic-tab');
   return {link,browser:navigator.userAgent,actual:raw.elements[0].id,caught,recovery:(await m.read(restored.path)).scene.elements[0].id,id:m.activeId,names,opened:opened.map(x=>x.scene.elements[0].id)};
  });
  assert.equal(verified.actual,'disk-roundtrip');assert.equal(verified.caught,true);assert.equal(verified.recovery,'separate-writer');
  assert.equal(verified.names[0],'Board (copy).excalidraw');assert.match(verified.names[1],/^Board \(recovered [^)]+\)\.excalidraw$/);assert.equal(verified.names[2],'Section/Other (restored).excalidraw');
  assert.deepEqual(verified.opened,['separate-writer','disk-roundtrip','separate-writer']);
  await page.reload();await page.addScriptTag({path:core});
  const persisted=await page.evaluate(async link=>{
   const m=await RevWorkspaceCore.Manager.open(await RevWorkspaceCore.Database.open());
   const entries=await m.list(), board=await m.read('Board.excalidraw');
   const draft=await m.getDraft('Board.excalidraw','synthetic-tab');
   const source=await m.getCropSource('Board.excalidraw',link.id,link.fileId,link.imageHash);
   if(JSON.stringify(board.scene).includes(link.pdf)||source?.page!==link.page||source?.pdf!==link.pdf)
     throw Error('Source reference did not stay private or survive reload.');
   return {id:m.activeId,sameFile:board.scene.elements[0].id,draftId:draft.scene.elements[0].id,meta:await m.getMeta('session'),visible:entries.map(x=>x.name),containsInactiveRoot:entries.some(x=>x.name.startsWith('.'))};
  },verified.link);
  assert.equal(persisted.draftId,'disk-roundtrip');assert.equal(persisted.id,verified.id);assert.equal(persisted.sameFile,'separate-writer');assert.equal(persisted.meta.open,'Board.excalidraw');assert.equal(persisted.containsInactiveRoot,false);
  let search=null;
  if(process.argv.includes('--stress')){
    search=await page.evaluate(async()=>{
      const db=await RevWorkspaceCore.Database.open(),m=await RevWorkspaceCore.Manager.open(db);
      const root=m.root(),dir=await root.getDirectoryHandle('Many',{create:true});const t=performance.now();
      for(let i=0;i<2000;i+=25)await Promise.all(Array.from({length:25},(_,j)=>dir.getFileHandle('Board-'+String(i+j).padStart(4,'0')+'.excalidraw',{create:true})));
      const t0=performance.now(),list=await m.list('Many'),t1=performance.now(),one=await m.search('Board-19',{limit:200}),t2=performance.now(),two=await m.search('Board-199',{limit:200}),t3=performance.now();
      return {count:list.length,coldResults:one.length,warmResults:two.length,seedMs:Math.round(t0-t),listMs:Math.round(t1-t0),coldSearchMs:Math.round(t2-t1),warmSearchMs:Math.round(t3-t2)};
    });assert.equal(search.count,2000);assert.equal(search.coldResults,100);assert.equal(search.warmResults,10);
  }
  console.log(JSON.stringify({engine:'real Chromium OPFS + IDB; not a native OS picker test',browser:verified.browser,nativeWrites:true,parallelExternalConflict:true,restore:true,reloadHandles:true,crashDraftReload:true,cropSourceReload:true,metaIsolation:true,generatedBoardPaths:verified.names,visible:persisted.visible,search},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
