const {test}=require('node:test'),assert=require('node:assert/strict');
require('../extension/lens-session.js');const {create,settings}=globalThis.RevLensSession;
const initial=()=>({open:true,split:false,active:'primary',prefs:{}}),url='chrome-extension://fixture/editor-pane.html';
function rig(send=()=>{}){let events=[],widths=[];const s=create({send:(id,o)=>{events.push([id,o]);return send(id,o)},primaryURL:()=>url,saveWidth:w=>widths.push(w)});return {s,events,widths}}
test('safe ranges: default, integers, invalid and saved oversized width',()=>{
 assert.deepEqual(settings(),{lensEnabled:true,lensOpacity:92,lensWidth:260,lensMaxWidth:420});
 assert.deepEqual(settings({lensEnabled:false,lensOpacity:1.1,lensWidth:1000,lensMaxWidth:411.8}),{lensEnabled:false,lensOpacity:10,lensWidth:412,lensMaxWidth:412});
 assert.deepEqual(settings({lensWidth:Infinity,lensMaxWidth:NaN,lensOpacity:null}),settings());
});
test('zero idle messaging; disable once; no board or files are forwarded',()=>{
 const {s,events}=rig(),i=initial();s.sync({...i,open:false});s.sync({...i,prefs:{lensEnabled:false}});assert.equal(events.length,0);
 s.sync({...i,prefs:{board:'do-not-forward',path:'private'}});for(let j=0;j<150;j++)s.sync({...i});
 assert.deepEqual(events,[['primary',{...settings(),type:'selectionLens',active:true,url}]]);
 s.sync({...i,open:false});s.sync({...i,open:false});assert.deepEqual(events.at(-1),['primary',{type:'selectionLens',active:false,lensEnabled:true}]);assert.equal(events.length,2);
});
test('active pane transfer deactivates before enabling, real split reconnect is replayed and local URL never leaves primary',()=>{
 const {s,events}=rig(),i=initial();s.sync(i);s.sync({...i,split:true});assert.equal(events.length,1);
 s.sync({...i,split:true,active:'secondary'});assert.deepEqual(events.slice(1).map(([k,o])=>[k,o.active,'url'in o]),[['primary',false,false],['secondary',true,false]]);
 s.sync({...i,split:true});assert.deepEqual(events.slice(3).map(([k,o])=>[k,o.active]),[['secondary',false],['primary',true]]);
 s.sync({...i,split:true,active:'secondary'});s.sync(i);s.sync({...i,split:true,active:'secondary'},'secondary');assert.equal(events.at(-1)[1].active,true);
 s.sync({...i,split:true,active:'secondary'},'secondary');assert.equal(events.at(-1)[0],'secondary');assert.equal('url'in events.at(-1)[1],false);
});
test('only actual enabled active pane numeric user resize saves once; viewport has no write path',()=>{
 const {s,widths}=rig(),i=initial();assert.equal(s.resized('primary',300,true),false);s.sync({...i,split:true,active:'secondary'});
 for(const [id,w,g] of [['primary',300,true],['secondary',300,false],['secondary','300',true],['secondary',301.1,true],['secondary',159,true],['secondary',421,true],['secondary',260,true]])assert.equal(s.resized(id,w,g),false);
 assert.equal(s.resized('secondary',380,true),true);assert.deepEqual(widths,[380]);s.sync({...i,split:true,active:'secondary',prefs:{lensWidth:380}});
 assert.equal(s.resized('secondary',380,true),false);s.sync({...i,prefs:{lensEnabled:false}});assert.equal(s.resized('primary',400,true),false);s.reset();assert.equal(s.resized('primary',400,true),false);
});
test('a disconnected renderer is retried without undoing a newer successful delivery',async()=>{
 let failed,first=true;const a=rig(()=>{if(first){first=false;return Promise.reject(Error('renderer unavailable'))}});a.s.sync(initial());await new Promise(r=>setImmediate(r));a.s.sync(initial());assert.equal(a.events.length,2);
 const b=rig(()=>{if(!failed)return new Promise((_,reject)=>{failed=reject})});b.s.sync(initial());b.s.sync({...initial(),prefs:{lensWidth:300}});failed(Error('old epoch'));await new Promise(r=>setImmediate(r));b.s.sync({...initial(),prefs:{lensWidth:300}});assert.equal(b.events.length,2);
});
