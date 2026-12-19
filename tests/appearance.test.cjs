'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const A=require('../extension/appearance.js');
test('v0.3 missing key preserves exact Classic default and validates stored inputs',()=>{
  for(const input of [null,[],false,{palette:'__proto__',accent:'url(https://example.invalid)'}])assert.deepEqual(A.normalize(input),A.defaults);
  assert.deepEqual(A.normalize({palette:'custom',accent:'#AA00F1'}),{palette:'custom',accent:'#aa00f1'});
  for(const h of ['#f08','#1234567','#ff 0000',45,null,'red','url(a)'])assert.equal(A.isHex(h),false);
  assert.equal(new Set(A.choices.map(x=>x[0])).size,26);
});
test('palette contrast for 729 evenly sampled custom colors and all four presets in both modes',()=>{
  const steps=[0,32,64,96,128,156,192,224,255],seeds=A.choices.map(x=>x[2]).filter(Boolean);
  for(const r of steps)for(const g of steps)for(const b of steps)seeds.push('#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join(''));
  for(const seed of seeds)for(const dark of [false,true]){
    const t=A.tones(seed,dark);
    for(const [a,b,min] of [['ink','canvas',7],['sub','bg',4.5],['sub','canvas',4.5],['strong','selected',5.59],['onbrand','accent',4.5],['accent','bg',4.99],['accent','wash',3],['ink','selected',4.5]])
      assert.ok(A.contrast(t[a],t[b])>=min,seed+' '+dark+' '+a+'/'+b+': '+A.contrast(t[a],t[b]));
  }
});
test('paint/reset owns only fixed namespaced variables and removes all overrides on Classic',()=>{
  const attrs=new Map(),vars=new Map([['--board-swatch','red']]),root={setAttribute:(k,v)=>attrs.set(k,v),hasAttribute:k=>attrs.has(k),removeAttribute:k=>attrs.delete(k), style:{setProperty:(k,v)=>vars.set(k,v),removeProperty:k=>vars.delete(k)}};
  A.paint(root,A.defaults);assert.equal(vars.size,1);
  A.paint(root,{palette:'ocean'});assert.equal(attrs.get('data-exr-palette'),'ocean');assert.ok(vars.size>20);
  for(const [k,v] of vars)if(k!=='--board-swatch'){assert.match(k,/^--exr-(light|dark)-[a-z]+$/);assert.match(v,/^#[a-f0-9]{6}$/);}
  const first=new Map(vars);A.paint(root,{palette:'ocean'});assert.deepEqual(vars,first);
  A.paint(root,A.defaults);assert.equal(attrs.size,0);assert.deepEqual([...vars],[['--board-swatch','red']]);
});
test('stale initial read and wrong areas/keys cannot replace a fresh local choice',async()=>{
  let finish,listener,removed,gets=[],sets=[];const events=[];
  const storage={local:{get:k=>{gets.push(k);return new Promise(r=>finish=r);},set:v=>sets.push(v)},onChanged:{addListener:f=>listener=f,removeListener:f=>removed=f}};
  const c=A.observe(storage,x=>events.push(x));await Promise.resolve();
  listener({[A.key]:{newValue:{palette:'evergreen'}}},'local');
  finish({[A.key]:{palette:'ocean'}});await c.ready;
  assert.deepEqual(gets,[A.key]);assert.equal(c.get().palette,'evergreen');
  listener({secret:{newValue:1}},'local');listener({[A.key]:{newValue:{palette:'custom'}}},'sync');assert.equal(events.length,1);
  await Promise.all([c.set({palette:'graphite'}),c.set({palette:'custom',accent:'#ABCDEF'})]);
  assert.deepEqual(sets.map(v=>Object.keys(v)),[[A.key],[A.key]]);assert.deepEqual(c.get(),{palette:'custom',accent:'#abcdef'});
  c.close();assert.equal(removed,listener);listener({[A.key]:{newValue:{}}},'local');assert.equal(c.get().palette,'custom');
});
test('failed persistence is reported without committing the new option',async()=>{
  const c=A.observe({local:{get:async()=>({}),set:async()=>{throw Error('quota');}}},()=>{});await c.ready;
  await assert.rejects(c.set({palette:'custom'}));assert.deepEqual(c.get(),A.defaults);
});
test('all themed extension pages include packaged appearance assets and no new exposed resources',()=>{
  const dir=path.join(__dirname,'../extension'),m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
  const top=m.content_scripts.find(x=>x.js?.includes('app.js'));assert.ok(top.css.includes('appearance.css'));assert.ok(top.js.indexOf('appearance.js')<top.js.indexOf('app.js'));
  assert.ok(m.content_scripts.filter(x=>x.world==='MAIN').every(x=>!x.js.includes('appearance.js')));
  assert.ok(m.web_accessible_resources.every(x=>x.resources.every(y=>!y.includes('appearance'))));
  for(const name of ['pdf-pane','editor-pane','workspace-picker','workspace-drop','updates']){
    const html=fs.readFileSync(path.join(dir,name+'.html'),'utf8');
    for(const x of ['href="appearance.css"','src="appearance.js"'])assert.equal(html.split(x).length,2,name+' '+x);
  }
});
test('real frame bootstrap verifies its own extension ID/path and reads only the color preference',async()=>{
  const vm=require('node:vm'),code=fs.readFileSync(path.join(__dirname,'../extension/appearance.js'),'utf8');
  for(const location of [
    ...['pdf-pane','workspace-drop','editor-pane','workspace-picker','updates'].map(p=>({protocol:'chrome-extension:',hostname:'own',pathname:'/'+p+'.html',page:p})),
    {protocol:'https:',hostname:'own',pathname:'/pdf-pane.html'},
    {protocol:'chrome-extension:',hostname:'other',pathname:'/pdf-pane.html'},
    {protocol:'chrome-extension:',hostname:'own',pathname:'/unexpected.html'},
  ]){
    const attrs=new Map(),style=new Map(),keys=[];let changed=null;
    const env={location,document:{documentElement:{setAttribute:(k,v)=>attrs.set(k,v),hasAttribute:k=>attrs.has(k),removeAttribute:k=>attrs.delete(k),style:{setProperty:(k,v)=>style.set(k,v),removeProperty:k=>style.delete(k)}}},chrome:{runtime:{id:'own'},storage:{local:{get:async k=>{keys.push(k);return {[k]:{palette:'evergreen'}};}},onChanged:{addListener:f=>changed=f}}}};
    vm.runInNewContext(code,env);await new Promise(r=>setImmediate(r));
    assert.deepEqual(keys,location.page?[A.key]:[]);assert.equal(attrs.get('data-exr-ui-page'),location.page);
    if(location.page){assert.equal(attrs.get('data-exr-palette'),'evergreen');changed({[A.key]:{newValue:{palette:'ocean'}}},'local');assert.equal(attrs.get('data-exr-palette'),'ocean');changed({[A.key]:{}},'local');assert.equal(attrs.has('data-exr-palette'),false);assert.equal(style.size,0);}
    else{assert.equal(attrs.size,0);assert.equal(changed,null);}
  }
});
