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
   await m.createFolder('Section');await m.duplicate(p,'Section');const moved=await m.rename('Section/Board.excalidraw','Other');
   const rec=await m.remove(moved.path),restored=await m.restore(rec.token);
   await m.setMeta('session',{open:p});return {browser:navigator.userAgent,actual:raw.elements[0].id,caught,recovery:(await m.read(restored.path)).scene.elements[0].id,id:m.activeId};
  });
  assert.equal(verified.actual,'disk-roundtrip');assert.equal(verified.caught,true);assert.equal(verified.recovery,'separate-writer');
  await page.reload();await page.addScriptTag({path:core});
  const persisted=await page.evaluate(async()=>{
   const m=await RevWorkspaceCore.Manager.open(await RevWorkspaceCore.Database.open());
   const entries=await m.list(), board=await m.read('Board.excalidraw');
   return {id:m.activeId,sameFile:board.scene.elements[0].id,meta:await m.getMeta('session'),visible:entries.map(x=>x.name),containsInactiveRoot:entries.some(x=>x.name.startsWith('.'))};
  });
  assert.equal(persisted.id,verified.id);assert.equal(persisted.sameFile,'separate-writer');assert.equal(persisted.meta.open,'Board.excalidraw');assert.equal(persisted.containsInactiveRoot,false);
  console.log(JSON.stringify({engine:'real Chromium OPFS + IDB; not a native OS picker test',browser:verified.browser,nativeWrites:true,parallelExternalConflict:true,restore:true,reloadHandles:true,metaIsolation:true,visible:persisted.visible},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
