/* MV3 extension-owned workspace authority; no external/front-page message channel. */
"use strict";
importScripts("workspace-core.js","workspace.js");
const {Manager,Database,translate,fault}=globalThis.RevWorkspaceCore;
const {PORT,PICK,receiver,transmit}=globalThis.RevWorkspaceWire;
const PAGE=chrome.runtime.getURL("workspace-picker.html");
const EXPIRY=15*60*1000;
const COMPANION_KEY="revamped-access-companion-v1";
let dbPromise;
function database(){return dbPromise||(dbPromise=Database.open().catch(e=>{dbPromise=null;throw e;}));}
const knownId = value=>typeof value==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
function tabNumber(s){return Number.isInteger(s?.tab?.id)&&s.tab.id>=0;}
function trustedSite(sender){
  if(sender?.id!==chrome.runtime.id||!tabNumber(sender)||sender.frameId!==0)return false;
  try {
    const u=new URL(sender.url);
    return u.origin==="https://excalidraw.com" && u.pathname==="/" && !u.hash && !u.search;
  }catch{return false;}
}
function trustedPicker(sender){
  if(sender?.id!==chrome.runtime.id||!tabNumber(sender)||sender.frameId!==0)return false;
  try{const u=new URL(sender.url);u.hash="";u.search="";return u.href===PAGE;}catch{return false;}
}
function packed(e){const x=translate(e);return {code:x.code,message:x.message,...(x.details?{details:x.details}:{})};}
async function ping(r){
  const filter=r.sourceDoc?{documentId:r.sourceDoc}:{frameId:0};
  try{await chrome.tabs.sendMessage(r.sourceTab,{type:PICK,finished:true,ticket:r.ticket},filter);}catch{}
}
async function focusTab(id) {
  if (!Number.isInteger(id)) return false;
  try {
    const tab=await chrome.tabs.update(id,{active:true});
    if(Number.isInteger(tab?.windowId))await chrome.windows.update(tab.windowId,{focused:true}).catch(()=>{});
    return Boolean(tab);
  } catch { return false; }
}
async function keeperRecord(){
  return (await chrome.storage.session.get(COMPANION_KEY))[COMPANION_KEY];
}
async function keeperTab(){
  // getContexts is scoped to this extension by Chrome. Never select/hijack a tab
  // merely from a remembered numeric ID: the user could have navigated it elsewhere.
  const rec=await keeperRecord();
  const pages=await chrome.runtime.getContexts({contextTypes:["TAB"]}).catch(()=>[]);
  const safe=pages.find(c=>c.frameId===0&&Number.isInteger(c.tabId)&&
    (c.documentUrl===PAGE+"#companion" || (c.tabId===rec?.tabId&&(c.documentUrl===PAGE||c.documentUrl?.startsWith(PAGE+"#")))));
  return safe?.tabId ?? null;
}
async function startPicker(db,source,id,[mode,ticket]) {
  if(!["pick","permission"].includes(mode)||!knownId(ticket))throw fault("INVALID_PATH","Invalid folder request.");
  if(mode==="permission"&&(!knownId(id)||!await db.get("roots",id)))throw fault("NOT_FOUND","Unknown workspace.");
  const now=Date.now();
  for(const old of await db.all("tickets")) {
    if(old.expires<now)await db.del("tickets",old.ticket);
    else if(old.state==="pending") {
      if(Number.isInteger(old.pickerTab)&&await focusTab(old.pickerTab))throw fault("BUSY","A folder picker is already open. Finish or cancel it first.");
      await db.del("tickets",old.ticket);
    }
  }
  const keeper=await keeperTab();
  const r={ticket,mode,workspaceId:id||null,sourceTab:source.tab.id,sourceDoc:source.documentId||null,pickerTab:keeper,reused:keeper!==null,expires:now+EXPIRY,state:"pending"};
  await db.put("tickets",ticket,r);
  try {
    if(r.reused){
      // The fragment changes without leaving the permission-owning origin.
      const t=await chrome.tabs.update(keeper,{url:PAGE+"#"+ticket,active:true});
      if(Number.isInteger(t?.windowId))await chrome.windows.update(t.windowId,{focused:true}).catch(()=>{});
    }else{
      const t=await chrome.tabs.create({url:PAGE+"#"+ticket,windowId:source.tab.windowId,active:true});
      r.pickerTab=t.id;await db.put("tickets",ticket,r);
    }
  }catch(e){await db.del("tickets",ticket);throw e;}
  return {ticket};
}
let startingPicker=false;
async function beginPick(db,source,id,args){
  if(startingPicker)throw fault("BUSY","A folder picker is already opening.");
  startingPicker=true;
  try{return await startPicker(db,source,id,args);}finally{startingPicker=false;}
}
const actions=new Set(["workspaces","list","search","read","save","changed","createFile","createFolder","rename","move","duplicate","remove","saveCopy","listTrash","restore","getMeta","setMeta"]);
let sessionPromise;
function browserSession(){
  if(!sessionPromise)sessionPromise=(async()=>{
    const key="revamped-draft-session-v1", existing=(await chrome.storage.session.get(key))[key];
    if(knownId(existing))return existing;
    const v=crypto.randomUUID();await chrome.storage.session.set({[key]:v});return v;
  })().catch(e=>{sessionPromise=null;throw e;});
  return sessionPromise;
}
async function draftActor(source){
  const session=await browserSession();
  return {actor:session+":"+source.tab.id,live:async other=>{
    if(typeof other!=="string"||!other.startsWith(session+":"))return false;
    const id=Number(other.slice(session.length+1));if(!Number.isInteger(id)||id<0)return false;
    try{return Boolean(await chrome.tabs.get(id));}catch{return false;}
  }};
}
async function handle(source,packet,abort) {
  if(!trustedSite(source))throw fault("PERMISSION","Only the main private Excalidraw canvas may use the workspace.");
  const {op,args,id}=packet||{};
  if(typeof op!=="string"||!Array.isArray(args)||args.length>4||(id!==null&&id!==undefined&&!knownId(id)))throw fault("INVALID_PATH","Invalid workspace request.");
  const db=await database();
  if(op==="beginPick")return beginPick(db,source,id,args);
  if(op==="pickerStatus"){
    const [token]=args,r=knownId(token)&&await db.get("tickets",token);
    if(!r||r.sourceTab!==source.tab.id||r.sourceDoc!==(source.documentId||null))throw fault("CANCELLED","The folder request has expired.");
    if(r.state==="pending"&&r.expires<Date.now())return {state:"expired",code:"CANCELLED",message:"The folder request timed out. Open it again."};
    return {state:r.state,workspaceId:r.workspaceId,message:r.message,code:r.code};
  }
  if(op==="state")return (await Manager.open(db)).state();
  const manager=await Manager.open(db,id);
  if(op==="use"){if(!knownId(args[0]))throw fault("NOT_FOUND","Unknown workspace.");return manager.use(args[0]);}
  if(op==="permission")return manager.permission(false);
  if(["keepDraft","getDraft","clearDraft"].includes(op)){
    const {actor,live}=await draftActor(source);
    if(op==="keepDraft")return manager.keepDraft(args[0],args[1],args[2],actor);
    if(op==="getDraft")return manager.getDraft(args[0],actor,live);
    return manager.clearDraft(args[0],args[1],actor,live);
  }
  if(!actions.has(op))throw fault("UNSUPPORTED","Unknown workspace operation.");
  if(op==="search"){return manager.search(args[0],{limit:args[1]?.limit,dir:args[1]?.dir,signal:abort.signal});}
  return manager[op](...args);
}
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!==PORT)return;
  if(!trustedSite(port.sender)){port.disconnect();return;}
  let alive=true;const abort=new AbortController();
  port.onDisconnect.addListener(()=>{alive=false;abort.abort();});
  const respond=async data=>{if(alive){try{await transmit(port,data);}catch(e){if(alive)try{port.postMessage({t:"one",v:{ok:false,error:packed(e)}});}catch{}}}};
  const receive=receiver(async request=>{
    try{const result=await handle(port.sender,request,abort);await respond({ok:true,result});}
    catch(e){await respond({ok:false,error:packed(e)});}
  },e=>{void respond({ok:false,error:packed(e)});});
  port.onMessage.addListener(packet=>{if(packet?.t!=="progress-ping")receive(packet);});
});
// Messages from only our (not web-accessible) chooser document. Never accept a folder path from the page.
chrome.runtime.onMessage.addListener((msg,sender,sendResponse)=>{
  if(msg?.type!==PICK || !trustedPicker(sender))return false;
  (async()=>{
    if(msg.action==="return"){
      const rec=await keeperRecord();
      if(rec?.tabId!==sender.tab.id||!await focusTab(rec.sourceTab))throw fault("NOT_FOUND","Go back to your Excalidraw tab to continue.");
      return {};
    }
    if(!knownId(msg.ticket)||!["prepare","finish","cancel"].includes(msg.action))throw fault("INVALID_PATH","Invalid picker request.");
    const db=await database();let r=await db.get("tickets",msg.ticket);
    // A newly created tab can load before tabs.create() + subsequent IDB commit complete.
    for(let i=0;r?.pickerTab===null&&i<15;i++){await new Promise(x=>setTimeout(x,30));r=await db.get("tickets",msg.ticket);}
    if(!r||r.pickerTab!==sender.tab.id||r.expires<Date.now()||r.state!=="pending")throw fault("CANCELLED","This picker is closed or expired. Reopen it from Excalidraw.");
    if(msg.action==="prepare")return {mode:r.mode,workspaceId:r.workspaceId,reused:r.reused};
    let keep=r.reused;
    if(msg.action==="finish"){
      if(!knownId(msg.workspaceId)||!await db.get("roots",msg.workspaceId)||(r.mode==="permission"&&msg.workspaceId!==r.workspaceId))throw fault("PERMISSION","Folder access could not be verified.");
      r.workspaceId=msg.workspaceId;r.state="done";keep=true;
    }else{r.state="cancel";r.message="Folder selection canceled.";r.code="CANCELLED";}
    if(keep)await chrome.storage.session.set({[COMPANION_KEY]:{tabId:r.pickerTab,sourceTab:r.sourceTab}});
    await db.put("tickets",r.ticket,r);
    if(keep)try{await chrome.tabs.update(r.pickerTab,{url:PAGE+"#companion"});}catch{}
    await focusTab(r.sourceTab);
    await ping(r);
    return {keep};
  })().then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:packed(e)}));
  return true;
});
chrome.tabs.onRemoved.addListener(tabId=>{
  void(async()=>{
    const db=await database();
    for(const r of await db.all("tickets"))if(r.state==="pending"&&r.pickerTab===tabId){
      // Re-read after any concurrently completed picker message.
      const cur=await db.get("tickets",r.ticket);if(cur?.state!=="pending")continue;
      cur.state="cancel";cur.code="CANCELLED";cur.message="Folder picker closed.";await db.put("tickets",r.ticket,cur);await ping(cur);
    }
  })().catch(()=>{});
});
importScripts("update-core.js","update-worker.js");
