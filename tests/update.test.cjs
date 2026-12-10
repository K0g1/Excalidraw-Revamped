/* Real shipped helpers/worker with a deterministic, no-network Chrome API double. */
"use strict";
const {test}=require("node:test"), assert=require("node:assert/strict"), vm=require("node:vm"), fs=require("node:fs"), path=require("node:path");
const C=require("../extension/update-core.js"), root=path.join(__dirname,"../extension");
const release=(v,more={})=>({status:"complete",url:C.releases+"/tag/v"+v,title:"Release Beta "+v+" · K0g1/Excalidraw-Revamped · GitHub",...more});
test("only clean Chrome version tuples compare, numerically, padding equivalent segments",()=>{
  for(const [a,b,expected] of [["0.10.0","0.2.0",1],["1.2","1.2.0.0",0],["1.0.0.1","1",1],["65535.0.1","65535.0.2",-1]])
    assert.equal(C.compare(a,b),expected);
  for(const x of [undefined,null,{},1,"0","00.2","1.02","65536.0.1","0.1.0-beta","1.1.1.1.1","１.２.３","1.2.3\n"])
    assert.equal(C.parts(x),null);
  assert.equal(C.newer("1.0.0","2.0"),null);
});
test("a completed release needs the exact repo, tag format and GitHub release title",()=>{
  assert.deepEqual(C.inspectedTag(release("0.2.0")),{kind:"observed",version:"0.2.0"});
  for(const tab of [release("1.0.0",{status:"loading"}),release("1.0.0",{pendingUrl:"elsewhere"}),
    release("1.0.0",{title:"Page not found · GitHub"}),release("1.0.0",{title:"Sign in to GitHub · GitHub"}),
    release("1.0.0",{title:"Release v1.0.0 · Evil/Other · GitHub"}),release("1.0.0?copy"),
    release("1.0.0#asset"), release("01.2.0"),release("1.0.0/"),release("1.0.0-beta.1"),
    {url:"https://github.com.attacker.invalid/K0g1/Excalidraw-Revamped/releases/tag/v1.0.0"},
    {url:"https://another.invalid",get title(){throw Error("unrelated title was read");}}])
    assert.notEqual(C.inspectedTag(tab).kind,"observed");
});
const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);},fire(...args){return this.listeners.map(f=>f(...args));}});
const area=()=>({v:{},async get(keys){return Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(k=>[k,this.v[k]]));},async set(values){Object.assign(this.v,values);},async remove(k){delete this.v[k];}});
function setup({native=false}={}){
  const rt={id:"testid",getURL:p=>"chrome-extension://testid/"+p,onMessage:event(),onInstalled:event(),onStartup:event(),onUpdateAvailable:event(),
    getManifest:()=>({version:"0.2.0",...(native?{update_url:"https://clients2.google.com/service/update2/crx"}:{})}),
    getContexts:async()=>h.contexts, requestUpdateCheck:async()=>{h.checks++;return h.reply;},reload:()=>{h.reloads++;}};
  const chrome={runtime:rt,storage:{local:area(),session:area()},action:{onClicked:event(),setTitle:async o=>{h.title=o.title;},setBadgeText:async o=>{h.badge=o.text;}},
    permissions:{contains:async p=>{assert.deepEqual([...p.permissions],["scripting"]);return h.optin;}},
    scripting:{executeScript:async options=>{h.injections.push(options);return [{frameId:0,result:h.versions}];}},
    tabs:{onRemoved:event(),onCreated:event(),onUpdated:event(),query:async o=>{if(h.fail)throw Error("query failed");return o.url?h.boards:h.tabs;},
      sendMessage:async(...args)=>h.sent.push(args),create:async o=>{h.open.push(o.url);return {id:31};},update:async()=>({id:31,windowId:2})},
    windows:{update:async()=>{}}};
  const h={chrome,rt,open:[],sent:[],tabs:[],boards:[],contexts:[],reloads:0,checks:0,
    reply:{status:"no_update"}, fail:false,optin:false,injections:[],versions:[]};
  vm.runInNewContext(fs.readFileSync(path.join(root,"update-worker.js"),"utf8"),{chrome,RevUpdateCore:C});
  h.ui={id:rt.id,frameId:0,tab:{id:50},url:rt.getURL("updates.html")};
  h.canvas={id:rt.id,frameId:0,tab:{id:7},url:"https://excalidraw.com/"};
  h.call=(op,s=h.ui,extra={})=>new Promise(resolve=>{
    const used=rt.onMessage.listeners[0]({type:"exr-updates-v1",op,...extra},s,resolve);
    if(used!==true)resolve(null);
  });
  h.tick=()=>new Promise(resolve=>setImmediate(resolve));
  return h;
}
test("unpacked does not make a browser or GitHub update check or claim it is current",async()=>{
  const h=setup(), state=await h.call("status");
  assert.equal(state.data.installed,"0.2.0");assert.equal(state.data.native,false);
  assert.equal((await h.call("check")).data.result,"manual");assert.equal(h.checks,0);
  assert.equal((await h.call("apply",h.ui,{version:"99.0.0"})).data.result,"not-staged");assert.equal(h.reloads,0);
});
test("clicked release stores only its number, not its title/URL; not latest or staged; no downgrade",async()=>{
  const h=setup();h.tabs.push({id:7});await h.call("hello",h.canvas);
  h.chrome.action.onClicked.fire(release("0.10.0"));await h.tick();
  assert.deepEqual(Object.values(h.chrome.storage.local.v),["0.10.0"]);
  assert.equal(h.badge,"↑");assert.ok(h.sent.some(x=>x[0]===7&&x[1].state.observed==="0.10.0"));
  assert.equal(h.open.at(-1),h.rt.getURL("updates.html#tag-0.10.0"));
  h.chrome.action.onClicked.fire(release("0.1.0"));await h.tick();assert.equal((await h.call("status")).data.observed,"0.10.0");
  const reported=await h.call("apply");assert.equal(reported.data.result,"not-staged");assert.equal(h.reloads,0);
  h.chrome.action.onClicked.fire(release("60.0.0",{title:"Page not found · GitHub"}));await h.tick();
  assert.equal((await h.call("status")).data.observed,"0.10.0");assert.equal(h.open.at(-1),h.rt.getURL("updates.html#unverified"));
});
test("only top-frame private update page may ask to apply, not host, extra path or other sender",async()=>{
  const h=setup();
  for(const source of [{...h.ui,id:"other"},{...h.ui,tab:null},{...h.ui,frameId:1},{...h.ui,url:h.rt.getURL("updates.html?bad")},
    {...h.ui,url:"https://github.com/K0g1/Excalidraw-Revamped/releases"},{...h.ui,url:"https://excalidraw.com/?room=shared"}])
    assert.equal(await h.call("apply",source),null);
  assert.equal((await h.call("apply",h.canvas)).ok,false);
  for(const op of ["stage","remember","open-url","install"])assert.equal((await h.call(op)).ok,false);
  assert.equal(h.reloads,0);
});
test("native events respect a newer version; actual user checks are separate and handle throttle",async()=>{
  const h=setup({native:true}); h.reply={status:"throttled"};
  assert.equal((await h.call("check")).data.result,"throttled");assert.equal(h.checks,1);
  for(const version of ["", "0.1.0","0.2.0","1.2.3-bad"])h.rt.onUpdateAvailable.fire({version});await h.tick();
  assert.equal((await h.call("status")).data.staged,null);
  h.reply={status:"update_available",version:"1.3.0"};assert.equal((await h.call("check")).data.staged,"1.3.0");
  h.rt.onUpdateAvailable.fire({version:"1.2.0"});await h.tick();assert.equal((await h.call("status")).data.staged,"1.3.0");
  assert.equal((await h.call("check")).data.result,"staged");assert.equal(h.checks,2);assert.equal(h.reloads,0);
});
test("Chrome-staged apply refuses open drawings, navigated registered tabs, companion, split and unknown state",async()=>{
  const h=setup();h.rt.onUpdateAvailable.fire({version:"0.3.0"});await h.tick();
  h.boards=[{id:19}]; assert.equal((await h.call("apply")).data.result,"boards-open"); h.boards=[];
  h.tabs=[{id:7}];await h.call("hello",h.canvas);assert.equal((await h.call("apply")).data.result,"boards-open");
  h.chrome.tabs.onRemoved.fire(7);await h.tick(); h.tabs=[];
  for(const suffix of ["workspace-picker.html#companion","editor-pane.html"]){
    h.contexts=[{documentUrl:h.rt.getURL(suffix)}];assert.equal((await h.call("apply")).data.result,"workspace-open");
  }
  h.contexts=[];h.fail=true;assert.equal((await h.call("apply")).ok,false);assert.equal(h.reloads,0);
  h.fail=false;assert.equal((await h.call("apply")).data.result,"applying");assert.equal(h.reloads,1);
});
const listing=(extra={})=>({id:15,status:"complete",url:C.releases,title:"Releases · K0g1/Excalidraw-Revamped · GitHub",...extra});
test("release-list checks are opt-in, fixed to the explicit current top frame and return numeric versions only",async()=>{
  const h=setup();h.chrome.action.onClicked.fire(listing());await h.tick();
  assert.equal(h.injections.length,0);assert.equal(h.open.at(-1),h.rt.getURL("updates.html#enable"));
  h.optin=true;
  for(const x of [{title:"Sign in to GitHub · GitHub"},{url:C.releases+"?page=2"},{url:C.releases+"#releases"},{status:"loading"},{pendingUrl:"https://example.com/"}]){
    h.chrome.action.onClicked.fire(listing(x));await h.tick();
  }
  assert.equal(h.injections.length,0);
  h.chrome.action.onClicked.fire(listing());await h.tick();assert.equal(h.open.at(-1),h.rt.getURL("updates.html#unverified-list"));
  h.versions=["2.1.0","other","65536.6.6","1.10.0","PRIVATE-TITLE",null];h.chrome.action.onClicked.fire(listing());await h.tick();
  assert.equal(h.injections.at(-1).target.tabId,15);assert.deepEqual([...h.injections.at(-1).target.frameIds],[0]);
  assert.equal(h.injections.at(-1).world,"ISOLATED");assert.equal(h.injections.at(-1).func,C.releaseNumbersOnOpenedList);
  assert.equal(h.open.at(-1),h.rt.getURL("updates.html#list-2.1.0"));assert.deepEqual(Object.values(h.chrome.storage.local.v),["2.1.0"]);
  assert.equal((await h.call("apply")).data.result,"not-staged");
});
test("release-list metadata: skip drafts, author prose, hidden sections, mismatching tag/heading, invalid source and unrelated tabs",()=>{
  const shown=(tag,extras={})=>{
    const node=(value,body=false)=>({textContent:value,getAttribute:()=>value,closest:()=>body?{}:null});
    const where=extras.body||false, title={tagName:"H2"}, href=extras.href||"/K0g1/Excalidraw-Revamped/releases/tag/"+tag;
    const groups={".Label":(extras.labels||[]).map(x=>node(x,where)),"a.Link--primary[href]":[node(href,where)],
      "relative-time[datetime]":[node(extras.date||"2026-10-01T10:00:00Z",where)]};
    return {id:"title-"+tag,title,hidden:!!extras.hidden,contains:n=>n===title&&!extras.foreign,
      getClientRects:()=>[{}],getAttribute:k=>k==="aria-labelledby"?"title-"+tag:"release-"+tag,
      querySelectorAll:key=>groups[key]};
  };
  const sections=[shown("v0.3.0",{labels:["Pre-release"]}),shown("v1.0.0",{labels:["Latest"]}),shown("v9.0.0",{labels:["Draft"]}),
    shown("v8.0.0",{href:"/elsewhere"}),shown("v7.0.0",{body:true}),shown("v6.0.0",{foreign:true}),shown("v5.0.0",{hidden:true}),shown("v4.0.0",{date:"none"}),shown("v0.4.0-alpha")];
  let touches=0;const context={window:{},location:{href:C.releases},document:{readyState:"complete",title:listing().title,
    querySelectorAll:()=>{touches++;return sections;},getElementById:id=>sections.find(s=>s.id===id)?.title}};
  context.window.top=context.window;
  const run=()=>[...vm.runInNewContext("("+C.releaseNumbersOnOpenedList.toString()+")()",context)];
  assert.deepEqual(run(),["0.3.0","1.0.0"]);const called=touches;
  context.location.href=C.releases+"?page=2";assert.deepEqual(run(),[]);context.location.href=C.releases;
  context.document.title="Page not found · GitHub";assert.deepEqual(run(),[]);context.document.title=listing().title;
  context.window.top={};assert.deepEqual(run(),[]);assert.equal(touches,called);
});
test("Chrome does not reload if a tab opens while the save guard is being checked",async()=>{
  const h=setup();h.rt.onUpdateAvailable.fire({version:"2.2.0"});await h.tick();
  h.rt.getContexts=async()=>{h.chrome.tabs.onCreated.fire({id:19});return [];};
  assert.equal((await h.call("apply")).data.result,"tabs-changed");assert.equal(h.reloads,0);
});
