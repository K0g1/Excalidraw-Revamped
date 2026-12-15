'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../extension/app.js'),'utf8');
// Run the shell's real changed -> timer -> snapshot -> recovery -> save code.
// The clock, editor, workspace storage and cosmetic rank update are substituted. No Chrome API.
const section=(from,to)=>{const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a);return source.slice(a,b);};
const autosave=section('  function cancelTimer(p)','  async function protect('),makePane=section('  const newPane =','  const panes =');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function harness(){
 let clock=0,serial=0,sceneNo=0,savedNo=0,draftNo=0,gate=null,readGate=null,failSave=false,failDraft=false;
 const timers=new Map(),log=[],messages=[],flights=new Set(),workspace={activeId:'fixture'};
 const p={console,Set,Promise,Date,performance:{now:()=>clock},ws:workspace,panel:{open:true},epoch:0,
  setTimeout(f,delay){const id=++serial;timers.set(id,{f,at:clock+delay});return id},clearTimeout:id=>timers.delete(id),
  clean:()=>true,status:()=>{},lastActivityAt:0,errorMessage:e=>e.message,showMessage:m=>messages.push(m),persistNow:async()=>{},
  refreshFileRank:()=>{},
  E:{async getScene(){const n=sceneNo;log.push(['read',clock,n]);if(readGate)await readGate;return {elements:[{id:'stable',x:n}]}}},
  perform(fn){const job=Promise.resolve().then(fn).catch(e=>messages.push(e.message));flights.add(job);job.finally(()=>flights.delete(job));return job;}};
 Object.assign(workspace,{async keepDraft(board,scene){const n=scene.elements[0].x;log.push(['draft',clock,n]);if(failDraft)throw Error('Quota');draftNo=n;return {token:'d'+n}},async clearDraft(){log.push(['clear',clock,draftNo]);draftNo=0},async save(board,scene){const n=scene.elements[0].x;log.push(['save',clock,n]);if(gate)await gate;if(failSave)throw Object.assign(Error('Conflict'),{code:'CONFLICT'});savedNo=n;return {revision:'r'+n}}});
 vm.createContext(p);vm.runInContext(makePane+'\nconst panes={primary:newPane(),secondary:newPane()};globalThis.panes=panes;panes.primary.path="Study.excalidraw";panes.primary.revision="r0";'+autosave,p);
 async function to(t){assert.ok(t>=clock);for(;;){const row=[...timers].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!row||row[1].at>t)break;timers.delete(row[0]);clock=row[1].at;row[1].f();await settle()}clock=t;await settle()}
 const held=(name)=>{let resolve;const wait=new Promise(r=>{resolve=r});if(name==='read')readGate=wait;else gate=wait;return ()=>{if(name==='read')readGate=null;else gate=null;resolve()}};
 return {p,log,messages,timers,to,held,change(){++sceneNo;p.changed('primary')},state(){return {savedNo,draftNo}},fail(s,d=false){failSave=s;failDraft=d}};
}
const saves=h=>h.log.filter(x=>x[0]==='save'),drafts=h=>h.log.filter(x=>x[0]==='draft');
test('short burst has one normal trailing save and keeps write-ahead ordering',async()=>{
 const h=harness();h.change();await h.to(180);h.change();await h.to(829);assert.equal(saves(h).length,0);await h.to(830);
 assert.deepEqual(h.log.map(x=>x[0]),['read','draft','save','clear']);assert.equal(h.state().savedNo,2);assert.equal(h.timers.size,0);
});
test('a failed explorer rank refresh cannot undo or misreport a verified autosave',async()=>{
 const h=harness(),updates=[];
 h.p.refreshFileRank=(path,saved)=>{updates.push([path,saved]);throw Error('Explorer unavailable');};
 h.change();await h.p.flush('primary');await settle();
 assert.deepEqual(updates,[['Study.excalidraw',true]]);
 assert.deepEqual(h.state(),{savedNo:1,draftNo:0});
 assert.equal(h.p.panes.primary.error,'');assert.equal(h.p.panes.primary.conflict,false);
 assert.equal(h.timers.size,0);assert.equal(h.messages.at(-1),'Explorer unavailable');
 h.fail(true);h.change();await h.to(1000);
 assert.equal(updates.length,1,'a rejected write must not change the sort rank');
});
test('continuous edits checkpoint within every five-second window and settle on the final revision',async()=>{
 const h=harness();for(let n=0;n<100;n++){await h.to(n*300);h.change();assert.equal(h.timers.size,1)}await h.to(31000);
 const times=saves(h).map(s=>s[1]);assert.equal(times[0],5000);assert.ok(times.length>=5&&times.length<=7);for(let n=1;n<times.length;n++)assert.ok(times[n]-times[n-1]<=5300);assert.equal(h.state().savedNo,100);assert.equal(h.state().draftNo,0);
});
test('slow save does not queue competing writes or re-read the editor for each event',async()=>{
 const h=harness(),release=h.held('save');h.change();await h.to(650);for(let i=1;i<=40;i++){await h.to(650+300*i);h.change()};
 assert.equal(h.timers.size,0);assert.equal(saves(h).length,1);assert.equal(h.log.filter(x=>x[0]==='read').length,1);release();await settle();await h.to(12650);await settle();assert.deepEqual(saves(h).map(x=>x[2]),[1,41]);assert.equal(h.state().savedNo,41);assert.equal(h.timers.size,0);
});
test('stale timer never reads a replaced pane, path or similarly named file in a different workspace',async()=>{
 for(const how of ['epoch','root','pane','path','cancel']){const h=harness();h.change();const task=[...h.timers.values()][0].f;
 if(how==='epoch')h.p.epoch++;if(how==='root')h.p.ws.activeId='Elsewhere';if(how==='pane')h.p.panes.primary={...h.p.panes.primary};if(how==='path')h.p.panes.primary.path='Different.excalidraw';if(how==='cancel')h.p.cancelTimer(h.p.panes.primary);
 task();await settle();assert.equal(h.log.length,0,how);}
});
test('conflict/quota does not retry the original or loop recovery after editing stops',async()=>{
 const h=harness(),release=h.held('save');h.fail(true);h.change();await h.to(650);h.change();release();await settle();await h.to(3000);assert.equal(saves(h).length,1);assert.equal(drafts(h).length,2);assert.equal(h.state().draftNo,2);assert.equal(h.timers.size,0);
 h.fail(true,true);h.change();await h.to(20000);assert.equal(saves(h).length,1);assert.equal(drafts(h).length,3);assert.equal(h.timers.size,0);
});
test('slow recovery capture cannot store an old snapshot under a newly selected workspace',async()=>{
 const h=harness();h.p.panes.primary.conflict=true;const release=h.held('read');h.change();await h.to(650);h.p.ws.activeId='Elsewhere';h.p.epoch++;release();await settle();assert.equal(drafts(h).length,0);assert.equal(saves(h).length,0);
});
test('explicit navigation flush is immediate and invalidates the pending timed callback',async()=>{
 const h=harness();h.change();const old=[...h.timers.values()][0].f;await h.p.flush('primary');old();await h.to(12000);assert.equal(saves(h).length,1);assert.equal(saves(h)[0][1],0);assert.equal(h.timers.size,0);
});
test('an explicit flush joining a failed save does not discard recovery for edits made in flight',async()=>{
 const h=harness(),release=h.held('save');h.fail(true);h.change();await h.to(650);h.change();
 const joined=h.p.flush('primary').catch(()=>{});release();await joined;await settle();await h.to(4000);
 assert.deepEqual(saves(h).map(x=>x[2]),[1]);assert.deepEqual(drafts(h).map(x=>x[2]),[1,2]);assert.deepEqual(h.state(),{savedNo:0,draftNo:2});assert.equal(h.timers.size,0);
});

test('wholesale replacement stays guarded without a matching submitted outline, gesture and exact inverse receipt',async()=>{
 for(const reason of ['unrelated','original','no submit','no undo','expired','different owner','duplicate','missing','extra','restamped','unsupported']){
  const h=harness(),{p}=h,pane=p.panes.primary;
  const id=['a','b','c','d','e'],token='loaded-board';
  pane.cameraToken=token;
  if(reason==='original')pane.ids=new Set(id);
  if(reason!=='no submit')p.rememberOutline('primary',{ids:id,cameraToken:reason==='different owner'?'stale-board':token},'pasteOutline');
  pane.ids=new Set(id);
  if(pane.soloOutline&&reason!=='no undo')pane.soloOutline.until=reason==='expired'?-1:15000;
  const scene={elements:reason==='unrelated'?[{id:'foreign'}]:[]};
  const actions=[];
  p.E.getScene=async()=>scene;
  p.E.command=async(_pane,command)=>{
   actions.push(command.type);
   assert.equal(command.cameraToken,token);
   if(reason==='unsupported')throw Error('Missing native history');
   return ({duplicate:['a','b','c','d','d'],missing:id.slice(1),extra:[...id,'x'],restamped:['q','b','c','d','e']})[reason]||id;
  };
  p.ws.keepDraft=async()=>({token:'protected'});
  p.ws.save=async()=>{actions.push('save');return {revision:'wrong'};};
  h.change();
  await assert.rejects(p.flush('primary'),e=>e.code==='REPLACED',reason);
  assert.equal(pane.replaced,true,reason);assert.equal(pane.revision,'r0',reason);
  assert.equal(pane.draftToken,'protected',reason);
  assert.equal(actions.includes('save'),false,reason);
  if(['unrelated','original','no submit','no undo','expired','different owner'].includes(reason))assert.deepEqual(actions,[],reason);
 }
});

test('a validated outline Undo never bypasses a disk revision conflict or clears its draft',async()=>{
 const h=harness(),{p}=h,pane=p.panes.primary,ids=['box','label'];
 pane.cameraToken='board';
 p.rememberOutline('primary',{ids,cameraToken:'board'},'pasteOutline');
 pane.ids=new Set(ids);pane.soloOutline.until=15000;
 p.E.getScene=async()=>({elements:[]});
 p.E.command=async()=>ids;
 p.ws.keepDraft=async()=>({token:'protected'});
 p.ws.save=async(_path,_scene,revision)=>{
  assert.equal(revision,'r0');throw Object.assign(Error('Newer revision'),{code:'CONFLICT'});
 };
 h.change();await assert.rejects(p.flush('primary'),e=>e.code==='CONFLICT');
 assert.equal(pane.conflict,true);assert.equal(pane.replaced,false);
 assert.equal(pane.draftToken,'protected');assert.equal(pane.soloOutline.until,0);
});
