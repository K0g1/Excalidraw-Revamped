"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const T=require("../extension/settings-studio.js"),A=require("../extension/appearance.js"),P=require("../extension/editor-paper.js"),UI=require("../extension/paper-settings.js");
const code=fs.readFileSync(path.join(__dirname,"../extension/keyboard.js"),"utf8");
const copy=v=>JSON.parse(JSON.stringify(v));
async function keyboard(legacy,editor,appCommands=[]) {
  const db={privateWorkspace:"/home/private/Patient One.excalidraw",components:"do not transfer"};
  if(legacy)db["exr.keyboard.v1"]=legacy;
  const writes=[],env={RevEditor:editor,document:{addEventListener(){}},navigator:{platform:"Linux"},crypto:require("node:crypto").webcrypto,
    structuredClone,performance,setTimeout,clearTimeout,console,addEventListener(){},dispatchEvent(){},CustomEvent:class{},
    chrome:{storage:{local:{get:async k=>({[k]:db[k]}),set:async updates=>{writes.push(updates);Object.assign(db,updates);}},onChanged:{addListener(){}}}}};
  env.parent=env;vm.runInNewContext(code,env);env.RevKeyboard.init({appCommands});await new Promise(r=>setImmediate(r));return {K:env.RevKeyboard,db,writes};
}
test("all transfer scopes are independent and preserve omitted settings, keyboard slots and themes",async()=>{
  const {K,db,writes}=await keyboard();assert.equal(K.profileState(),"ready");
  assert.ok(K.configure({defaultWidth:173,protectConnections:true,lensEnabled:false,lensOpacity:63,lensMaxWidth:310,lensWidth:275,scalingPercent:132.75,resizeStep:24}).ok);assert.ok(K.bind("create.right","Alt+Shift+F8",1).ok);
  const profile=K.exportProfile(),state={keyboard:profile,paper:{...P.defaults,mode:"dots",ink:"#123abc",backdrop:"#fffcee"},pointer:"lasso",
    appearance:A.validate({palette:"lilac",accent:"#1234ab",nativeControls:false,edits:{lilac:{dark:{bg:"#26232a"}}}})};
  const deps={K,P,A,paperKey:UI.key};
  const future=()=>{assert.ok(K.configure({defaultWidth:351,lensEnabled:true,lensOpacity:92,lensMaxWidth:420,lensWidth:260,scalingPercent:113.5,resizeStep:41}).ok);assert.ok(K.bind("create.right","Shift+F8",1).ok);};
  for(let mask=1;mask<=7;mask++) {
    const scope=T.SCOPES.filter((_,i)=>mask&(1<<i));const doc=copy(T.make(scope,state));const json=JSON.stringify(doc);
    assert.equal(doc.version,1);assert.deepEqual(Object.keys(doc.sections).sort(),[...scope].sort());assert.doesNotMatch(json,/Patient|\/home\/|do not transfer|privateWorkspace|exr\.components/);
    future();const next=T.prepare(T.parse(json),scope,deps);
    const allowed=[...(scope.includes("preferences")?[UI.key,T.POINTER_KEY]:[]),...(mask&3?[K.profileKey]:[]),...(scope.includes("themes")?[A.key]:[])];
    assert.deepEqual(Object.keys(next).sort(),allowed.sort());
    if(mask&3){
      const p=next[K.profileKey].settings;
      assert.equal(p.defaultWidth,mask&1?173:351);assert.equal(next[K.profileKey].secondaryOverrides["create.right"],mask&2?"Alt+Shift+F8":"Shift+F8");
      assert.deepEqual([p.lensEnabled,p.lensOpacity,p.lensMaxWidth,p.lensWidth],mask&1?[false,63,310,275]:[true,92,420,260]);
      assert.deepEqual([p.scalingPercent,p.resizeStep],mask&1?[132.75,24]:[113.5,41]);
    }
    if(mask&1){assert.deepEqual(next[UI.key],state.paper);assert.equal(next[T.POINTER_KEY],"lasso");}
    if(mask&4)assert.deepEqual(next[A.key],state.appearance);
  }
  assert.equal(db.privateWorkspace,"/home/private/Patient One.excalidraw");assert.ok(writes.every(row=>Object.keys(row).every(k=>k===K.profileKey)));
});
test("reject malformed, over-limit and future files; bounded scope never admits arbitrary storage keys",async()=>{
  const {K,writes}=await keyboard(),deps={K,A,P,paperKey:UI.key};
  const doc=copy(T.make(T.SCOPES,{keyboard:K.exportProfile(),paper:P.defaults,pointer:"box",appearance:A.defaults}));
  for(const bad of [null,"{}",'{"__proto__":{}}',"xyz",JSON.stringify({...doc,version:2}),JSON.stringify({...doc,shared:true}),
    JSON.stringify({...doc,sections:{...doc.sections,files:{}}}),JSON.stringify({...doc,sections:{}}), " ".repeat(T.MAX_BYTES+1), "界".repeat(T.MAX_BYTES/2)])
    assert.throws(()=>T.parse(bad));
  for(const change of [
    d=>d.preferences.settings.defaultWidth=50000,d=>d.preferences.settings.privatePath="secret",d=>d.preferences.paper.ink="url(test)",
    d=>d.preferences.settings.lensWidth=36,d=>d.preferences.settings.lensMaxWidth=900,d=>d.preferences.settings.lensOpacity=19.4,
    d=>d.preferences.settings.lensEnabled="true",d=>d.preferences.settings.scalingPercent=200.001,
    d=>d.preferences.settings.scalingPercent="125",d=>d.preferences.settings.scalingPercent=null,
    d=>d.preferences.paper.mode="fabric",d=>d.preferences.paper.backdrop="red",d=>d.preferences.unlisted="x",
    d=>d.preferences.pointer="unknown",d=>d.themes.palette="unknown",d=>d.themes.edits={classic:{light:{bg:"var(--hax)"}}},
    d=>d.themes.edits={classic:{pink:{bg:"#ffffff"}}},d=>d.themes.edits={classic:{light:{board:"#ff00ff"}}},
    d=>d.themes.nativeControls="yes",d=>d.shortcuts.overrides["create.right"]="Mod+T",
    d=>{d.shortcuts.overrides["create.right"]="Shift+F8";d.shortcuts.secondaryOverrides["create.right"]="Shift+F8";},
    d=>d.shortcuts.secondaryOverrides["nonexistent"]="Q",
    d=>d.shortcuts.path="/home/private",d=>d.preferences.paper=JSON.parse('{"__proto__":{}}')
  ]){
    const bad=copy(doc);change(bad.sections);assert.throws(()=>T.prepare(T.parse(JSON.stringify(bad)),["themes"],deps));
  }
  assert.equal(writes.length,0);assert.throws(()=>T.prepare(doc,[],deps));
});
test("an authentic mixed export can be reviewed without resolving unselected shortcuts against installed workspace defaults",async()=>{
  // Model the real installed workspace commands missing from bare K.init().
  // Read those definitions defensively, so this fixture tracks the host.
  const app=fs.readFileSync(path.join(__dirname,"../extension/app.js"),"utf8");
  const appCommands=[...app.matchAll(/\[\s*"(app\.(?:next|prev|tabLeft|tabRight))",\s*"([^"]+)",\s*"([^"]+)"/g)]
    .map(([,id,label,defaultBinding])=>({id,label,defaultBinding,category:"Workspace"}));
  assert.equal(appCommands.length,4);
  const source=await keyboard(undefined,undefined,appCommands),receiver=await keyboard(undefined,undefined,appCommands),K=receiver.K;
  const chord="Shift+ArrowRight",alt="Alt+Shift",owners=appCommands.map(cmd=>[cmd.id,cmd.defaultBinding]);
  assert.equal(source.K.configure({coarseModifier:alt}).ok,false,"the tab defaults really occupy the four alternate arrows");
  for(const [id,key] of owners){
    assert.equal(source.K.commands().find(r=>r.id===id).binding,key);
    assert.ok(source.K.bind(id,"").ok);
  }
  assert.ok(source.K.configure({coarseModifier:alt}).ok);
  assert.ok(source.K.bind("create.right",chord,1).ok);
  assert.ok(K.configure({defaultWidth:301,resizeStep:43}).ok);
  await K.flushProfile();
  const sourceValue={keyboard:source.K.exportProfile(),appearance:{...A.defaults,palette:"petal"}};
  const doc=T.parse(JSON.stringify(T.make(["shortcuts","themes"],sourceValue)));
  const deps={K,A,P,paperKey:UI.key},prior=copy(receiver.db),n=receiver.writes.length;
  const reread=T.prepare(doc,["shortcuts","themes"],{...deps,K:source.K});
  assert.equal(reread[K.profileKey].secondaryOverrides["create.right"],chord,"the export is valid for the originating profile");
  assert.equal(T.inspect(doc,deps).shortcuts.secondaryOverrides["create.right"],chord);
  assert.throws(()=>T.prepare(doc,["shortcuts","themes"],deps),/Shortcut conflict/);
  assert.deepEqual(copy(receiver.db),prior);assert.equal(receiver.writes.length,n);
  const applied=T.prepare(doc,["themes"],deps);
  assert.deepEqual(applied,{[A.key]:{...A.defaults,palette:"petal"}});
  Object.assign(receiver.db,applied);
  assert.deepEqual(copy(receiver.db[K.profileKey]),prior[K.profileKey]);
  assert.deepEqual([K.prefs().coarseModifier,K.prefs().resizeStep],["Shift",43]);
  for(const [id] of owners)assert.ok(K.bind(id,"").ok);
  assert.ok(K.configure({coarseModifier:alt}).ok); // a later receiver edit resolves the conflict
  const next=T.prepare(doc,["shortcuts"],deps);
  assert.deepEqual(Object.keys(next),[K.profileKey]);
  assert.equal(next[K.profileKey].secondaryOverrides["create.right"],chord);
  assert.deepEqual([next[K.profileKey].settings.defaultWidth,next[K.profileKey].settings.resizeStep],[301,43]);
});
test("0.8.0 selections can be exported without an install migration write and preserve the two legacy color decisions",async()=>{
  const legacy={settings:{branchInheritFill:false,branchInheritSize:false,fitPaddingEm:1.25},overrides:{"focus.forward":"F7"}};
  const {K,db,writes}=await keyboard(legacy),state={keyboard:K.exportProfile(),paper:P.normalize({mode:"dots",spacing:28}),pointer:"box",appearance:A.normalize({palette:"evergreen",accent:"#cf9988"})};
  const rec=T.prepare(T.parse(JSON.stringify(T.make(T.SCOPES,state))),T.SCOPES,{K,P,A,paperKey:UI.key});
  assert.equal(rec[K.profileKey].settings.branchInheritFill,false);assert.equal(rec[K.profileKey].settings.branchInheritStroke,false);
  assert.equal(rec[K.profileKey].settings.branchInheritFillStyle,false);assert.equal(rec[K.profileKey].settings.branchInheritSize,false);assert.equal(rec[K.profileKey].settings.fitPaddingEm,1.25);
  assert.deepEqual([rec[K.profileKey].settings.lensEnabled,rec[K.profileKey].settings.lensOpacity,rec[K.profileKey].settings.lensMaxWidth,rec[K.profileKey].settings.lensWidth],[true,92,420,260]);
  assert.equal(rec[K.profileKey].overrides["focus.forward"],"F7");assert.equal(rec[A.key].palette,"evergreen");assert.equal(rec[UI.key].spacing,28);
  assert.deepEqual(db[K.profileKey],legacy);assert.equal(writes.length,0,"reading, migrating in memory, and previewing must not rewrite the original");
});
test("magnifier width is profile-wide, survives a reload and clamps when a stored maximum shrinks",async()=>{
  const {K,db,writes}=await keyboard(),keys=["lensEnabled","lensOpacity","lensMaxWidth","lensWidth"],values=k=>keys.map(n=>k.prefs()[n]);
  assert.deepEqual(values(K),[true,92,420,260]);
  for(const patch of [{lensEnabled:1},{lensOpacity:9},{lensOpacity:100.5},{lensMaxWidth:721},{lensWidth:159},{lensWidth:"280"}])assert.equal(K.configure(patch).ok,false);
  assert.equal(writes.length,0);assert.deepEqual(values(K),[true,92,420,260]);
  assert.ok(K.configure({lensEnabled:false,lensOpacity:72,lensWidth:403}).ok);
  assert.ok(K.configure({lensMaxWidth:291}).ok);
  assert.deepEqual(values(K),[false,72,291,291]);
  await K.flushProfile();const again=await keyboard(copy(db[K.profileKey]));
  assert.deepEqual(values(again.K),[false,72,291,291]);assert.equal(again.writes.length,0);
  assert.ok(again.K.configure({lensMaxWidth:604}).ok);
  assert.deepEqual(values(again.K),[false,72,604,291]);
  assert.ok(again.K.reset().ok);assert.deepEqual(values(again.K),[true,92,420,260]);
});
test("proportional scaling keeps the 125% default, accepts precise fractional inputs and never rewrites the pixel resize increment",async()=>{
  const saved={overrides:{"focus.forward":"F7"},settings:{resizeStep:42}};
  const {K,db,writes}=await keyboard(saved),values=k=>[k.prefs().scalingPercent,k.prefs().resizeStep];
  assert.deepEqual(values(K),[125,42]);assert.equal(10000/K.prefs().scalingPercent,80);
  assert.deepEqual(db[K.profileKey],saved);assert.equal(writes.length,0);
  for(const v of [100,100.999,200.001,NaN,Infinity,undefined,"125",true,[],{}]){
    assert.equal(K.configure({scalingPercent:v}).ok,false);
  }
  assert.equal(writes.length,0);assert.deepEqual(values(K),[125,42]);
  for(const v of [101,101.001,200,199.999,144.375]){
    assert.ok(K.configure({scalingPercent:v}).ok);assert.deepEqual(values(K),[v,42]);
  }
  await K.flushProfile();const again=await keyboard(copy(db[K.profileKey]));
  assert.deepEqual(values(again.K),[144.375,42]);assert.equal(again.writes.length,0);
  assert.equal(again.K.exportProfile().overrides["focus.forward"],"F7");
  assert.ok(again.K.reset().ok);assert.deepEqual(values(again.K),[125,20]);
  const corrupt=await keyboard({overrides:{},secondaryOverrides:{},settings:{resizeStep:57,scalingPercent:"wrong"}});
  assert.deepEqual(values(corrupt.K),[125,57]);assert.equal(corrupt.writes.length,0);
});
test("25 curated themes have distinct light and dark paint; all text roles remain legible with clashing custom palettes",()=>{
  assert.equal(A.presets.length,25);const signatures=new Set();
  function check(t){
    for(const [fg,bgs,min] of [["ink",["bg","canvas","selected","wash"],4.5],["sub",["bg","canvas"],4.5],["strong",["selected"],4.5],
      ["accent",["bg"],4.49],["onbrand",["accent"],4.5]])for(const bg of bgs)
      assert.ok(A.contrast(t[fg],t[bg])>=min,fg+" vs "+bg+": "+JSON.stringify(t));
  }
  for(const [id] of A.presets){const theme={palette:id};const pair=[false,true].map(d=>A.swatch(theme,d));pair.forEach(check);signatures.add(JSON.stringify(pair));}
  assert.equal(signatures.size,25);
  let rng=12;const hex=()=>"#"+((rng=(Math.imul(rng,1664525)+1013904223)>>>0)&0xffffff).toString(16).padStart(6,"0");
  for(const mode of ["light","dark"])for(let i=0;i<128;i++){
    const fields=Object.fromEntries(A.editable.map(k=>[k,i===0?"#ffffff":i===1?"#000000":hex()]));
    const p=A.validate({palette:"plum",accent:"#00abcd",nativeControls:false,edits:{plum:{[mode]:fields}}});
    check(A.swatch(p,mode==="dark"));assert.deepEqual(A.swatch(p,mode!=="dark"),A.swatch({palette:"plum"},mode!=="dark"));
  }
});
test("legacy fonts, sidebar and native controls revert cleanly when the last Classic override is cleared",()=>{
  const attrs=new Map(),vars=new Map(),root={hasAttribute:n=>attrs.has(n),setAttribute:(n,v)=>attrs.set(n,v),removeAttribute:n=>attrs.delete(n),style:{setProperty:(k,v)=>vars.set(k,v),removeProperty:k=>vars.delete(k)}};
  const value={...A.defaults,nativeControls:false,edits:{classic:{light:{accent:"#226687"}}}};A.paint(root,value);
  assert.equal(attrs.get("data-exr-palette"),"classic");assert.equal(attrs.get("data-exr-native-tones"),"off");assert.ok(vars.size>20);
  A.paint(root,{...value,nativeControls:true});assert.equal(attrs.has("data-exr-native-tones"),false);
  A.paint(root,{...value,edits:{classic:{light:{}}}});assert.equal(attrs.size,0);assert.equal(vars.size,0);
});
test("disclosure and runtime UI code is local to the isolated shell, with no new exposed renderer resources",()=>{
  const manifest=require("../extension/manifest.json"),shell=manifest.content_scripts.find(c=>c.js.includes("app.js"));
  assert.equal(shell.world,"ISOLATED");assert.ok(shell.js.indexOf("settings-studio.js")<shell.js.indexOf("app.js"));
  assert.ok(manifest.content_scripts.filter(c=>c.world==="MAIN").every(c=>!c.js.includes("settings-studio.js")));
  assert.ok(!JSON.stringify(manifest.web_accessible_resources).includes("settings-studio"));
});

test("shell rendering unit: every keyboard preference has a reachable control; disclosures are lazy; search and both slots route to their own control",async()=>{
  // Deliberately tiny structural DOM. This does not test browser trust, paint,
  // focus traps, pixels or layout; the installed Playwright journey covers those.
  const out=[],elements=[],v={width:900,height:600,scrollX:0,scrollY:0,zoom:1,selectedElementIds:{}};
  const editor={getView:async()=>v,getElements:async()=>[...elements],async command(_,cmd){
    out.push(cmd);if(cmd.type==="patch"){elements.push(...cmd.elements);v.selectedElementIds=Object.fromEntries(cmd.selectedIds.map(id=>[id,true]));}return true;
  }};
  const {K}=await keyboard(undefined,editor),root={host:{dataset:{theme:"light"}}},doc={};
  let indexed=0,swatches=0,keyRecords=0,flushWait;
  const uiK={...K,commands(){indexed++;return K.commands();},flushProfile(){return flushWait||K.flushProfile();}};
  const uiA={...A,swatch(...v){swatches++;return A.swatch(...v);}};
  class El{
    constructor(tag){this.tag=tag;this._cls="";this._text="";this.children=[];this.attrs={};this.listeners={};this.dataset={};this.style={setProperty(){}};this.hidden=false;this.value="";this.scrollTop=0;this.ownerDocument=doc;}
    get className(){return this._cls;}
    set className(value){if(value==="key-record"&&this._cls!==value)keyRecords++;this._cls=value;}
    get classList(){const self=this;return {contains:v=>self.className.split(" ").includes(v),add:v=>{if(!self.classList.contains(v))self.className+=" "+v;},remove:v=>{self.className=self.className.split(" ").filter(c=>c!==v).join(" ");},toggle:(v,yes)=>yes?self.classList.add(v):self.classList.remove(v)};}
    get textContent(){return this._text+this.children.map(e=>e.textContent).join("");} set textContent(v){this._text=String(v);this.children=[];}
    append(...nodes){for(const e of nodes){e.remove();e.parent=this;this.children.push(e);}}
    prepend(...nodes){for(const e of [...nodes].reverse()){e.remove();e.parent=this;this.children.unshift(e);}}
    replaceChildren(...nodes){for(const e of this.children)e.parent=null;this.children=[];this.append(...nodes);}
    remove(){if(this.parent){this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null;}}
    get isConnected(){return this===card||!!this.parent?.isConnected;}get visible(){return this.isConnected&&!this.hidden&&(!this.parent||this.parent.visible);}
    setAttribute(k,v){this.attrs[k]=String(v);}getAttribute(k){return Object.hasOwn(this.attrs,k)?this.attrs[k]:null;}removeAttribute(k){delete this.attrs[k];}
    addEventListener(k,f){(this.listeners[k]??=[]).push(f);}
    async fire(k,extra={}){for(const fn of this.listeners[k]||[])await fn({isTrusted:true,type:k,target:this,...extra});}
    get all(){return this.children.flatMap(e=>[e,...e.all]);}
    querySelector(s){return this.all.find(el=>s[0]==="."?el.classList.contains(s.slice(1)):el.tag===s)||null;}
    querySelectorAll(s){return this.all.filter(el=>s[0]==="."?el.classList.contains(s.slice(1)):el.tag===s);}
    getBoundingClientRect(){return {top:0,left:0,right:400,bottom:200};}focus(){root.activeElement=this;}
  }
  doc.createElement=t=>new El(t);doc.createElementNS=(_,t)=>new El(t);
  const node=(t,c,s)=>{const e=new El(t);if(c)e.className=c;if(s)e.textContent=s;return e;};
  const btn=(label,f,opts={})=>{const e=node("button",opts.cls,label);e.setAttribute("aria-label",label);e.addEventListener("click",f);return e;};
  const card=node("section"),head=node("div","heading"),close=btn("Close dialog",()=>{});head.append(close);card.append(head);
  const writes=[],store=new Set(),storage={local:{get:async k=>({[k]:undefined}),set:async updates=>writes.push(updates)},onChanged:{addListener:f=>store.add(f),removeListener:f=>store.delete(f)}};
  const appearance=A.observe(storage,()=>void card.fire("exr-theme-state"));await appearance.ready;
  let frame;
  const env={document:doc,TextEncoder,requestAnimationFrame(f){frame=f;return 1;},cancelAnimationFrame(){},setTimeout,console,structuredClone};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../extension/settings-studio.js"),"utf8"),env);
  root.querySelector=()=>null;
  const paper=UI.connect(storage,root,()=>[],()=>true);
  const view=env.RevSettingsStudio.render({card,end(){},node,btn,ico:t=>node("svg"),K:uiK,A:uiA,appearance,P,paper,sh:root,fitTiming:p=>p.autoFitTyping?"autoFitTyping":p.autoFitAfterEdit?"autoFitAfterEdit":"manualFit",openUpdates(){},choice(){},storage,again(){}});
  const find=(name,visible=true)=>card.all.find(n=>n.getAttribute("aria-label")===name&&(!visible||n.visible));
  const byId=id=>card.all.find(n=>n.id===id);
  for(const k of Object.keys(K.prefs()))assert.ok(byId(k==="holdDelay"?"exr-hold-delay":"exr-pref-"+k),"missing UI for "+k);
  assert.equal(card.all.filter(n=>n.classList.contains("theme-card")).length,0);
  assert.ok(!find("Panel surface hex",false));assert.equal(keyRecords,0);
  assert.ok(!find("Find a command",false),"the closed shortcuts editor has not been built");
  assert.equal(swatches,1,"initial Appearance renders only the visible palette");
  assert.equal(indexed,0,"an open without a search does not index shortcut commands");
  const search=find("Search settings");search.value="panel surface hex";await search.fire("input");assert.ok(find("Panel surface hex"));
  assert.equal(swatches,2,"the advanced controls use the same swatch as the selected preview mode");
  search.value="magnifier opacity";await search.fire("input");assert.ok(find("Magnifier opacity (%)"));
  search.value="option+e";await search.fire("input");
  const scale=find("Scale up (%)"),reciprocal=byId("exr-pref-scalingPercent-note");
  assert.ok(scale?.visible);assert.equal(scale.value,125);assert.equal(scale.step,"any");
  assert.equal(indexed,1,"successive searches reuse the command names until bindings change");
  assert.equal(scale.getAttribute("aria-describedby"),reciprocal.id);
  assert.match(reciprocal.textContent,/^Scale down to 80% of current size\./);
  scale.value=150.25;scale.valueAsNumber=150.25;scale.validity={valid:true};await scale.fire("input");
  assert.match(reciprocal.textContent,/^Scale down to about 66[.,]56% of current size\./);
  assert.equal(K.prefs().scalingPercent,125,"typing previews before it saves");
  await scale.fire("change");
  assert.deepEqual([K.prefs().scalingPercent,K.prefs().resizeStep],[150.25,20]);
  search.value="scaling percentage";await search.fire("input");assert.ok(find("Scale up (%)"));
  search.value="doesnotmatchabc";await search.fire("input");assert.ok(card.querySelector(".studio-empty").visible);
  search.value="";await search.fire("input");await find("Browse 25 themes").fire("click");
  assert.equal(card.all.filter(n=>n.classList.contains("theme-card")&&n.visible).length,25);
  await find("Use Juniper fog theme").fire("click");await appearance.flush();assert.equal(appearance.get().palette,"juniper");
  search.value="Add a shape right";await search.fire("input");
  const createdBefore=keyRecords;
  await find("Add a shape right").fire("click");const filter=find("Find a command");
  assert.equal(root.activeElement,filter);assert.equal(filter.value,"Add a shape right");
  assert.equal(keyRecords-createdBefore,card.all.filter(n=>n.classList.contains("key-record")).length,"build only the requested matches");
  await find("Remap alternate Add a shape right").fire("click");const assign=find("Type a shortcut");assign.value="Alt+Shift+F8";await find("Assign").fire("click");
  const bound=K.commands().find(c=>c.id==="create.right");assert.equal(bound.binding,"Mod+Enter");assert.equal(bound.secondaryBinding,"Alt+Shift+F8");
  search.value=K.display(bound.secondaryBinding);await search.fire("input");assert.ok(find("Add a shape right"),"live search sees the newly assigned shortcut");
  await find("Keyboard shortcuts").fire("click");assert.equal(root.activeElement,filter);assert.equal(filter.value,"");
  await find("Default shape").fire("click");assert.equal(card.all.filter(n=>n.classList.contains("key-record")).length,0);
  const unchangedNode=find("Default shape preview").querySelector("g");
  const togg=byId("exr-pref-branchInheritFill");togg.checked=false;await togg.fire("change");assert.equal(K.prefs().branchInheritFill,false);assert.equal(K.prefs().branchInheritFillStyle,true);
  assert.equal(find("Default shape preview").querySelector("g"),unchangedNode,"preferences unrelated to the template do not rebuild the preview");
  assert.ok(K.configure({defaultWidth:156,defaultHeight:64,defaultStrokeColor:"#94194b",defaultStrokeStyle:"dashed",defaultOpacity:17,defaultArrowWidth:5,defaultRoughness:0}).ok);
  await card.fire("exr-prefs-state");await K.run("create.right");await K.run("branchArrow.right");
  const preview=find("Default shape preview"),arrow=preview.all.find(el=>el.getAttribute("class")==="preview-connector"),
    nodePaint=preview.querySelector("rect"),created=out.find(c=>c.type==="patch").elements[0],connector=out.find(c=>c.type==="createBranch").arrow;
  assert.deepEqual([nodePaint.getAttribute("stroke"),nodePaint.getAttribute("stroke-dasharray"),Number(nodePaint.parent.getAttribute("opacity"))*100],
    [created.strokeColor,"8 5",created.opacity]);
  assert.deepEqual([arrow.getAttribute("stroke"),arrow.getAttribute("stroke-dasharray"),Number(arrow.getAttribute("opacity"))*100,Number(arrow.getAttribute("stroke-width"))],
    [connector.strokeColor,"none",connector.opacity,connector.strokeWidth]);
  assert.equal(arrow.parent,preview,"node opacity cannot affect the connector");
  const type=find("Shape type");type.value="text";await type.fire("change");
  assert.ok(K.configure({defaultHeight:444,defaultFontFamily:3,defaultFontSize:30}).ok);await card.fire("exr-prefs-state");
  await K.run("create.right");const text=out.filter(c=>c.type==="patch").at(-1).elements[0],label=preview.querySelector("text");
  assert.equal(text.height,36);assert.equal(text.text,label.textContent);assert.equal(label.getAttribute("text-anchor"),"start");
  assert.equal(byId("exr-pref-defaultHeight").value,444);assert.ok(byId("exr-pref-defaultHeight-note").visible);
  assert.match(preview.parent.querySelector("figcaption").textContent,/156 px wide · Auto height · 30 px type/);
  type.value="rectangle";await type.fire("change");assert.equal(byId("exr-pref-defaultHeight").value,444);
  assert.ok(!byId("exr-pref-defaultHeight-note").visible);
  // The schematic preserves the native roundness algorithms, at preview scale.
  assert.ok(K.configure({defaultShapeType:"diamond",defaultWidth:181,defaultHeight:79,defaultRounded:true,defaultFillColor:"#ec94a4",defaultFillStyle:"solid"}).ok);
  await card.fire("exr-prefs-state");await K.run("create.right");
  assert.deepEqual({...out.filter(c=>c.type==="patch").at(-1).elements[0].roundness},{type:2});
  const diamondCurve=preview.querySelector("g").querySelector("path"),pathData=diamondCurve.getAttribute("d");
  assert.equal((pathData.match(/C /g)||[]).length,4,"all four tips use the native proportional cubic curves");
  assert.equal(diamondCurve.getAttribute("fill"),"#ec94a4");
  const scalePreview=Math.min(156/181,70/79),dw=181*scalePreview,dh=79*scalePreview;
  const x=24+(154-dw)/2,y=(100-dh)/2,cx=x+91*scalePreview,cy=y+40*scalePreview;
  const [mx,my,lx,ly]=pathData.match(/-?[\d.]+/g).slice(0,4).map(Number);
  assert.ok(Math.abs(mx-(cx+(cx-x)/4))<1e-9&&Math.abs(my-(y+(cy-y)/4))<1e-9);
  assert.ok(Math.abs(lx-(x+dw-(cx-x)/4))<1e-9&&Math.abs(ly-(cy-(cy-y)/4))<1e-9);
  const corner=find("Rounded corners");corner.checked=false;await corner.fire("change");
  await K.run("create.right");assert.equal(out.filter(c=>c.type==="patch").at(-1).elements[0].roundness,null);
  const sharp=preview.querySelector("g").querySelector("polygon");
  assert.deepEqual(sharp.getAttribute("points").split(" ").map(Number),[cx,y,x+dw,cy,cx,y+dh,x,cy]);
  assert.equal(preview.querySelector("g").querySelector("path"),null);
  type.value="rectangle";await type.fire("change");
  assert.equal(preview.querySelector("rect").getAttribute("rx"),"0");
  corner.checked=true;await corner.fire("change");await K.run("create.right");
  assert.equal(out.filter(c=>c.type==="patch").at(-1).elements[0].roundness.type,3);
  assert.equal(Number(preview.querySelector("rect").getAttribute("rx")),79*scalePreview/4);
  assert.ok(K.configure({defaultWidth:240,defaultHeight:160}).ok);await card.fire("exr-prefs-state");
  assert.equal(Number(preview.querySelector("rect").getAttribute("rx")),32*Math.min(156/240,70/160),"native rectangle corner cap scales with the rest of the preview");
  await find("Selection magnifier").fire("click");
  const show=find("Show selection magnifier"),width=find("Magnifier width (px)"),max=find("Magnifier maximum width (px)");
  assert.ok(show.checked);assert.equal(width.value,260);show.checked=false;await show.fire("change");
  max.valueAsNumber=210;await max.fire("change");
  assert.equal(K.prefs().lensEnabled,false);assert.equal(width.value,210);assert.equal(width.max,210);
  // At the scroll limit, Import & export is visible but its shorter section
  // cannot reach the top scroll-spy threshold. Keep the correct current row.
  await find("Import & export").fire("click");
  const body=card.querySelector(".studio-body");
  body.scrollHeight=2400;body.clientHeight=700;body.scrollTop=1700;
  for(const [id,y] of [["motion",10],["keys",180],["backup",370]]){
    const sec=body.all.find(e=>e.dataset.section===id);sec.getBoundingClientRect=()=>({top:y});
  }
  await body.fire("scroll");frame();
  assert.equal(find("Import & export").getAttribute("aria-current"),"location");
  body.scrollTop=1600;await body.fire("scroll");frame();
  assert.equal(find("Movement").getAttribute("aria-current"),"location");
  const file=find("Settings file",false),sameTemplate=find("Default stroke hex");
  const exportTheme=palette=>JSON.stringify(T.make(["themes"],{appearance:{...A.defaults,palette}}));
  file.click=()=>{};
  await find("Import settings").fire("click");
  file.files=[{size:100,text:async()=>exportTheme("blueprint")}];await file.fire("change");
  const confirm=find("Apply imported settings");
  assert.ok(confirm,"trusted file can be reviewed in its opening");
  const before=writes.length;
  let release;flushWait=new Promise(r=>release=r);
  const applying=confirm.fire("click");
  const scopes=find("Include workspace preferences");scopes.checked=false;await scopes.fire("change");
  assert.equal(store.size,3,"application observers plus the active Pointer tool hook");

  const hide=async()=>{await card.fire("exr-studio-close");card.hidden=true;};
  const showAgain=(id)=>{card.hidden=false;view.open(id);};
  await hide();assert.equal(store.size,2,"no Pointer watcher attached while closed");
  assert.ok(K.configure({defaultWidth:222}).ok);
  await card.fire("exr-prefs-state");
  assert.equal(byId("exr-pref-defaultWidth").value,240,"closed form does no hidden preference refresh work");

  showAgain("keys");assert.equal(store.size,3);
  assert.ok(filter.getAttribute("autofocus")!==null,"direct Keyboard shortcuts reopen uses its own focus target");
  assert.equal(filter.value,"");
  await hide();showAgain("appearance");
  assert.equal(byId("exr-pref-defaultWidth").value,222,"reopening reflects current preferences");
  assert.equal(find("Default stroke hex"),sameTemplate,"reusing never replaces the mounted form");
  assert.ok(scopes.checked,"transfer scope UI resets each opening");
  assert.ok(search.getAttribute("autofocus")!==null&&filter.getAttribute("autofocus")===null);
  assert.ok(!find("Apply imported settings"),"pending file does not survive a close");
  file.files=[{size:100,text:async()=>exportTheme("petal")}];await file.fire("change");
  assert.ok(!find("Apply imported settings"),"discard a change from the previous native chooser");
  await find("Import settings").fire("click");await file.fire("change");
  release();await applying;flushWait=null;
  assert.equal(writes.length,before,"the old confirmation cannot apply the new opening's pending file");
  assert.ok(find("Apply imported settings"),"an old continuation did not clear the new review");
  await find("Cancel import").fire("click");
  const controls=card.all.length;
  for(let i=0;i<16;i++){
    await hide();assert.equal(store.size,2);showAgain("appearance");
    assert.equal(store.size,3);assert.equal(card.all.length,controls);
  }
  await hide();view.dispose();view.open();
  assert.equal(store.size,2,"disposing a cached surface prevents stale reopening");
  paper.close();appearance.close();assert.equal(store.size,0);
});
