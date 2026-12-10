/* Trusted, extension-internal transport. Included in the isolated content world and
 * imported by the worker for its framed transport only. No DOM message/file handle API. */
(() => {
  "use strict";
  const G=globalThis, PORT="revamped-workspace-v1", PICK="revamped-picker-v1", CHUNK=512*1024, MAX=256*1024*1024;
  function issue(code,msg,details){const e=new Error(msg);e.name="WorkspaceError";e.code=code;if(details)e.details=details;return e;}
  function receiver(done,failed) {
    let expected=-1,parts=[],length=0,closed=false;
    return (packet)=>{
      if(closed)return;
      try {
        if(packet?.t==="one" && expected===-1){closed=true;done(packet.v);return;}
        if(packet?.t==="start"&&expected===-1&&Number.isSafeInteger(packet.n)&&packet.n>0&&packet.n<=MAX){
          expected=packet.n;return;
        }
        if(packet?.t==="part"&&expected>0&&typeof packet.s==="string"&&packet.s.length>0&&packet.s.length<=CHUNK&&length+packet.s.length<=expected){
          parts.push(packet.s);length+=packet.s.length;return;
        }
        if(packet?.t==="end"&&expected>0&&length===expected){
          closed=true;const v=JSON.parse(parts.join(""));parts=[];done(v);return;
        }
        throw issue("PROTOCOL","Interrupted or invalid workspace transfer.");
      }catch(e){closed=true;parts=[];failed(e);}
    };
  }
  async function transmit(port,value) {
    const text=JSON.stringify(value);
    if(text.length>MAX)throw issue("TOO_LARGE","This workspace transfer exceeds the memory safety limit.");
    if(text.length<=CHUNK){port.postMessage({t:"one",v:value});return;}
    port.postMessage({t:"start",n:text.length});
    for(let i=0;i<text.length;i+=CHUNK){
      port.postMessage({t:"part",s:text.slice(i,i+CHUNK)});
      if(i && i%(8*CHUNK)===0) await new Promise(r=>setTimeout(r,0));
    }
    port.postMessage({t:"end"});
  }
  const wire=Object.freeze({PORT,PICK,receiver,transmit,issue});
  Object.defineProperty(G,"RevWorkspaceWire",{value:wire,configurable:true});
  if(typeof document==="undefined"||!G.chrome?.runtime?.id||!G.window||window!==window.top)return;
  function rpc(op,args=[],id=null,signal) {
    return new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(issue("CANCELLED","Operation canceled."));return;}
      const port=chrome.runtime.connect({name:PORT});let settled=false;
      // A legitimately slow multi-file operation can outlast MV3 idle time. This
      // heartbeat ends with this one RPC (including abort, errors, and tab close).
      const pulse=setInterval(()=>{try{port.postMessage({t:"progress-ping"});}catch{}},18000);
      const end=(ok,v)=>{
        if(settled)return;settled=true;clearInterval(pulse);signal?.removeEventListener("abort",abort);
        try{port.disconnect();}catch{}(ok?resolve:reject)(v);
      };
      const abort=()=>end(false,issue("CANCELLED","Operation canceled."));
      signal?.addEventListener("abort",abort,{once:true});
      port.onMessage.addListener(receiver(reply=>{
        if(reply?.ok===true)end(true,reply.result);
        else end(false,issue(reply?.error?.code||"IO",reply?.error?.message||"Workspace operation failed.",reply?.error?.details));
      },e=>end(false,e)));
      port.onDisconnect.addListener(()=>{const err=chrome.runtime.lastError;if(!settled)end(false,issue("INTERRUPTED",err?.message||"The workspace service restarted. Recheck the file before retrying."));});
      transmit(port,{op,id,args}).catch(e=>end(false,e));
    });
  }
  const pickerWatch=new Map();
  chrome.runtime.onMessage.addListener((message,sender)=>{
    if(sender.id===chrome.runtime.id && !sender.tab && message?.type===PICK && message.finished && typeof message.ticket==="string"){
      const wake=pickerWatch.get(message.ticket);if(wake)wake();
    }
  });
  class Client {
    constructor(info) {this.activeId=info.activeId;this.activeName=info.activeName;}
    apply(info){this.activeId=info.activeId;this.activeName=info.activeName;return info;}
    workspaces(){return rpc("workspaces",[],this.activeId);}
    async use(id){return this.apply(await rpc("use",[id],this.activeId));}
    async choose(mode) {
      const ticket=crypto.randomUUID(),id=this.activeId;
      const {ticket:confirmed}=await rpc("beginPick",[mode,ticket],id);
      if(confirmed!==ticket)throw issue("IO","The folder picker did not open.");
      return new Promise((resolve,reject)=>{
        let finished=false,reading=false,timer;
        const finish=(ok,val)=>{if(finished)return;finished=true;clearTimeout(timer);pickerWatch.delete(ticket);(ok?resolve:reject)(val);};
        const check=async()=>{
          clearTimeout(timer);if(reading||finished)return;reading=true;
          try {
            const data=await rpc("pickerStatus",[ticket],id);
            if(data.state==="done") {finish(true,data);return;}
            if(data.state!=="pending") {finish(false,issue(data.code||"CANCELLED",data.message||"Folder selection canceled."));return;}
          }catch(e){finish(false,e);return;}
          finally{reading=false;}
          if(!finished)timer=setTimeout(check,2500);
        };
        pickerWatch.set(ticket,check);check();
      });
    }
    async pick(){const result=await this.choose("pick");return this.apply(await rpc("use",[result.workspaceId],this.activeId));}
    async permission(request=false) {
      if(!this.activeId)return "prompt";
      const oldId=this.activeId,state=await rpc("permission",[],oldId);
      if(!request || state==="granted")return state;
      await this.choose("permission");
      return rpc("permission",[],oldId);
    }
    list(p=""){return rpc("list",[p],this.activeId);}
    search(q,options={}){const {signal,...rest}=options||{};return rpc("search",[q,{limit:rest.limit,dir:rest.dir}],this.activeId,signal);}
    read(p){return rpc("read",[p],this.activeId);}
    save(p,scene,revision){return rpc("save",[p,scene,revision],this.activeId);}
    changed(p,rev){return rpc("changed",[p,rev],this.activeId);}
    createFile(p,scene){return rpc("createFile",scene===undefined?[p]:[p,scene],this.activeId);}
    createFolder(p){return rpc("createFolder",[p],this.activeId);}
    rename(p,n){return rpc("rename",[p,n],this.activeId);}
    move(p,d){return rpc("move",[p,d],this.activeId);}
    duplicate(p,d){return rpc("duplicate",d===undefined?[p]:[p,d],this.activeId);}
    remove(p){return rpc("remove",[p],this.activeId);}
    saveCopy(p,s){return rpc("saveCopy",[p,s],this.activeId);}
    keepDraft(p,s,rev){return rpc("keepDraft",[p,s,rev],this.activeId);}
    getDraft(p){return rpc("getDraft",[p],this.activeId);}
    clearDraft(p,token){return rpc("clearDraft",[p,token||null],this.activeId);}
    listTrash(){return rpc("listTrash",[],this.activeId);}
    restore(token){return rpc("restore",[token],this.activeId);}
    getMeta(k,v=null){return rpc("getMeta",[k,v],this.activeId);}
    setMeta(k,v){return rpc("setMeta",[k,v],this.activeId);}
  }
  Object.defineProperty(G,"RevWorkspace",{value:Object.freeze({open:async()=>new Client(await rpc("state"))}),configurable:false});
})();
