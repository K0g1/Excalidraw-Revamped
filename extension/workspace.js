/* Trusted, extension-internal transport. Included in the isolated content world and
 * imported by the worker for its framed transport only. No DOM message/file handle API. */
(() => {
  "use strict";
  const G=globalThis, PORT="revamped-workspace-v1", PICK="revamped-picker-v1", CHUNK=512*1024, MAX=256*1024*1024;
  function issue(code,msg,details){const e=new Error(msg);e.name="WorkspaceError";e.code=code;if(details)e.details=details;return e;}
  // Shared by the local worker (closed boards) and the isolated shell (live
  // boards). Never index metadata, links, image bytes, or a stale originalText.
  const boardSpace=s=>s.normalize("NFC").replace(/\s+/gu," ").trim();
  // Recovery drafts are in IndexedDB. Visible directories named Drafts,
  // Backups or Attachments can contain ordinary user drawings.
  const boardFolder=dir=>typeof dir==="string" && (!dir || dir.split("/").every(
    d=>d && !/^(?:\.|__MACOSX$|node_modules$|\$RECYCLE\.BIN$|System Volume Information$|__pycache__$|(?:excalidraw[-_ ]revamped[-_ ])?trash$)/i.test(d)));
  const boardQuery=text=>{
    if(typeof text!=="string" || text.length>128)throw issue("INVALID_PATH","Search for up to 128 characters.");
    const q=boardSpace(text);
    return q?new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"iu"):null;
  };
  function boardMatches(elements,query,max=151) {
    const invalid=()=>{throw issue("INVALID_SCENE","This board contains invalid elements.");};
    if(!Array.isArray(elements)||elements.length>250000)invalid();
    const ids=new Map(),matches=[];
    for(const e of elements){
      if(!e || typeof e.id!=="string" || !e.id || e.id.length>512 || ids.has(e.id) ||
         ["__proto__","prototype","constructor"].includes(e.id))invalid();
      ids.set(e.id,e);
    }
    const visible=e=>e && !e.isDeleted && e.opacity!==0;
    for(const e of elements){
      if(!visible(e)||e.containerId&&!visible(ids.get(e.containerId))||e.frameId&&!visible(ids.get(e.frameId)))continue;
      const raw=e.type==="text"?e.text:e.type==="frame"||e.type==="magicframe"?e.name:null;
      if(typeof raw!=="string"||!raw)continue;
      let text=boardSpace(raw),hit=query.exec(text);
      // A narrow container can wrap a word mid-letter. Only consider the
      // unwrapped source if it has exactly the same non-space characters.
      if(!hit && e.type==="text" && typeof e.originalText==="string" && e.originalText!==raw){
        const original=boardSpace(e.originalText);
        if(original.replaceAll(" ","")===text.replaceAll(" ","")){text=original;hit=query.exec(text);}
      }
      if(!hit)continue;
      const start=hit.index,end=start+hit[0].length;
      let a=Math.max(0,start-34),b=Math.min(text.length,end+54);
      if(a && /[\uDC00-\uDFFF]/u.test(text[a]))a--;
      if(b<text.length && /[\uDC00-\uDFFF]/u.test(text[b]))b++;
      matches.push({id:e.id,before:(a?"…":"")+text.slice(a,start),hit:hit[0],after:text.slice(end,b)+(b<text.length?"…":"")});
      if(matches.length>=max)break;
    }
    return matches;
  }
  Object.defineProperty(G,"RevBoardSearch",{value:Object.freeze({folder:boardFolder,query:boardQuery,matches:boardMatches,limit:150}),configurable:true});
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
  // Chrome serializes runtime ports to JSON. Encode one bounded slice per ACK,
  // never a whole PDF/base64 string. No web page event or DOM mutation carries
  // these packets; they stay on chrome.runtime's extension-owned channels.
  const FILE_PORT="revamped-file-transfer-v1", FILE_CHUNK=192*1024, FILE_LIMIT=64*1024*1024;
  const DROP_LIMIT=32, DROP_BYTES=256*1024*1024;
  function packBytes(bytes) {
    if(!(bytes instanceof Uint8Array)||bytes.length===0||bytes.length>FILE_CHUNK)throw issue("PROTOCOL","Invalid file chunk.");
    let s="";
    for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(s);
  }
  function unpackBytes(data,count) {
    if(!Number.isSafeInteger(count)||count<1||count>FILE_CHUNK||typeof data!=="string"||data.length!==4*Math.ceil(count/3))throw issue("PROTOCOL","Invalid file chunk length.");
    let decoded;try{decoded=atob(data);}catch{throw issue("PROTOCOL","Invalid file chunk encoding.");}
    if(decoded.length!==count || btoa(decoded)!==data)throw issue("PROTOCOL","Invalid file chunk encoding.");
    return Uint8Array.from(decoded,c=>c.charCodeAt(0));
  }
  const wire=Object.freeze({PORT,PICK,receiver,transmit,issue,FILE_PORT,FILE_CHUNK,FILE_LIMIT,packBytes,unpackBytes});
  Object.defineProperty(G,"RevWorkspaceWire",{value:wire,configurable:true});
  if(typeof document==="undefined"||!G.chrome?.runtime?.id||!G.window)return;
  const inDropFrame=()=>window!==window.top && location.href===chrome.runtime.getURL?.("workspace-drop.html");
  if(window!==window.top && !inDropFrame())return;
  function rpc(op,args=[],id=null,signal,onProgress) {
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
      const receive=receiver(reply=>{
        if(reply?.ok===true)end(true,reply.result);
        else end(false,issue(reply?.error?.code||"IO",reply?.error?.message||"Workspace operation failed.",reply?.error?.details));
      },e=>end(false,e));
      port.onMessage.addListener(packet=>{
        if(settled)return;
        if(op==="searchBoards"&&packet?.t==="board-count"){
          try{onProgress?.(packet.count);}catch{}
        }else receive(packet);
      });
      port.onDisconnect.addListener(()=>{const err=chrome.runtime.lastError;if(!settled)end(false,issue("INTERRUPTED",err?.message||"The workspace service restarted. Recheck the file before retrying."));});
      transmit(port,{op,id,args}).catch(e=>end(false,e));
    });
  }
  function plainCanvas() {
    return location.origin==="https://excalidraw.com"&&location.pathname==="/"&&!location.search&&!location.hash;
  }
  // One outstanding request per port. Browser storage permission is rechecked
  // by the service worker; a workspace switch never retargets an existing copy.
  function fileLink(signal,mode="pdf") {
    const allowed=mode==="import"?inDropFrame:plainCanvas;
    if(signal?.aborted||!allowed())throw issue("CANCELLED","File operation canceled.");
    const port=chrome.runtime.connect({name:FILE_PORT});let pending=null,closed=false;
    const close=(err)=>{
      if(closed)return;closed=true;signal?.removeEventListener("abort",abort);
      if(pending){clearTimeout(pending.timer);pending.reject(err||issue("INTERRUPTED","File transfer ended."));pending=null;}
      try{port.disconnect();}catch{}
    };
    const abort=()=>close(issue("CANCELLED","File operation canceled."));
    signal?.addEventListener("abort",abort,{once:true});
    port.onMessage.addListener(reply=>{
      if(!pending)return close(issue("PROTOCOL","Unexpected file response."));
      const job=pending;pending=null;clearTimeout(job.timer);
      if(reply?.t==="error"){const e=issue(reply.error?.code||"IO",reply.error?.message||"File transfer failed.",reply.error?.details);job.reject(e);close(e);}
      else job.resolve(reply);
    });
    port.onDisconnect.addListener(()=>{const err=chrome.runtime.lastError;close(issue("INTERRUPTED",err?.message||"File transfer interrupted. Recheck the destination before retrying."));});
    function request(packet){
      if(closed||signal?.aborted||!allowed())return Promise.reject(issue("CANCELLED","File transfer canceled."));
      if(pending)return Promise.reject(issue("PROTOCOL","Another chunk is pending."));
      return new Promise((resolve,reject)=>{
        pending={resolve,reject,timer:setTimeout(()=>close(issue("TIMEOUT","The file transfer timed out. Check the destination before retrying.")),90000)};
        try{port.postMessage(packet);}catch(e){close(e);}
      });
    }
    return {request,close};
  }
  async function sendDroppedFile(ticket,file,signal,progress) {
    const link=fileLink(signal,"import");
    try{
      const ack=await link.request({t:"begin",mode:"import",ticket,name:file.name,size:file.size});
      if(ack?.t!=="ready")throw issue("PROTOCOL","File copy was not accepted.");
      for(let offset=0;offset<file.size;){
        const bytes=new Uint8Array(await file.slice(offset,offset+FILE_CHUNK).arrayBuffer());
        if(bytes.length!==Math.min(FILE_CHUNK,file.size-offset))throw issue("CONFLICT","The dropped file changed during the transfer.");
        const r=await link.request({t:"chunk",offset,data:packBytes(bytes)});
        offset+=bytes.length;
        if(r?.t!=="ack"||r.offset!==offset)throw issue("PROTOCOL","The copy did not acknowledge this chunk.");
        progress(offset);
      }
      const result=await link.request({t:"finish"});
      if(result?.t!=="done"||result.entry?.kind!=="file")throw issue("PROTOCOL","No completed file receipt.");
      return result.entry;
    }finally{link.close();}
  }
  async function receivePdf(id,path,signal) {
    const link=fileLink(signal);
    try{
      const meta=await link.request({t:"begin",mode:"pdf",id,path});
      if(meta?.t!=="ready"||!Number.isSafeInteger(meta.size)||meta.size<8||meta.size>FILE_LIMIT)throw issue("PROTOCOL","The PDF size was invalid.");
      const result=new Uint8Array(meta.size);
      for(let offset=0;offset<meta.size;){
        const packet=await link.request({t:"pull",offset});
        if(packet?.t!=="chunk"||packet.offset!==offset)throw issue("PROTOCOL","Out-of-order PDF data.");
        const count=Math.min(FILE_CHUNK,meta.size-offset);
        result.set(unpackBytes(packet.data,count),offset);offset+=count;
      }
      return result;
    }finally{link.close();}
  }
  function captureFiles(event) {
    if(!(event instanceof DragEvent)||event.type!=="drop"||!event.isTrusted||!inDropFrame())throw issue("PERMISSION","Drop files from your computer into this folder.");
    const dt=event.dataTransfer;
    if(!dt||!Array.from(dt.types||[]).includes("Files"))throw issue("INVALID_FILE","This is not a desktop file drop.");
    const items=[],failed=[];let ignored=0,selected=0,total=0;
    for(const item of Array.from(dt.items||[])){
      if(item.kind!=="file"){ignored++;continue;}
      const f=item.getAsFile();
      if(!f){ignored++;continue;}
      let entry=null,proof=null;
      // A site can populate a page drag with File objects. Require the browser's
      // native entry/handle as well as a trusted drop. Capture while the drag
      // data store is readable (before the first await). Never traverse folders.
      try{entry=item.webkitGetAsEntry?.();}catch{}
      if(entry?.isDirectory){ignored++;continue;}
      if(!entry?.isFile){
        try{const h=item.getAsFileSystemHandle?.();if(h)proof=Promise.resolve(h).then(v=>v?.kind==="file",()=>false);}catch{}
        if(!proof){ignored++;continue;}
      }
      if(++selected>DROP_LIMIT||!Number.isSafeInteger(f.size)||f.size>FILE_LIMIT||total+f.size>DROP_BYTES){
        failed.push({name:f.name,code:"TOO_LARGE",message:"Drop up to 32 files, 64 MiB each and 256 MiB total."});continue;
      }
      total+=f.size;items.push({f,proof});
    }
    return {items,failed,ignored};
  }
  if(inDropFrame()){
    const local=Object.freeze({
      capture:captureFiles,
      async upload(captured,ticket,{signal,onProgress}={}){
        if(!inDropFrame()||!/^[a-f0-9]{64}$/.test(ticket))throw issue("PERMISSION","This file drop is not authorized.");
        const result={imported:[],failed:captured.failed,ignored:captured.ignored};
        for(const [i,{f,proof}] of captured.items.entries()){
          if(signal?.aborted||!inDropFrame())throw issue("CANCELLED","File copy canceled. Files already copied were kept.");
          if(proof && !await proof){result.ignored++;continue;}
          try{
            const progress=(copied)=>{try{onProgress?.({index:i,count:captured.items.length,copied,total:f.size});}catch{}};
            progress(0);
            result.imported.push(await sendDroppedFile(ticket,f,signal,progress));
          }catch(e){result.failed.push({name:f.name,code:e.code||"IO",message:e.message||"Could not copy file."});}
        }
        return result;
      },
    });
    Object.defineProperty(G,"RevWorkspaceDropFiles",{value:local});
    return;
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
    search(q,options={}){const {signal,...rest}=options||{};return rpc("search",[q,{limit:rest.limit,dir:rest.dir,kind:rest.kind}],this.activeId,signal);}
    listEntries(p=""){return rpc("listEntries",[p],this.activeId);}
    entryInfo(p){return rpc("entryInfo",[p],this.activeId);}
    getExplorer(){return rpc("getExplorer",[],this.activeId);}
    updateExplorer(request){return rpc("updateExplorer",[request],this.activeId);}
    fileStats(paths,signal){return rpc("fileStats",[paths],this.activeId,signal);}
    searchEntries(q,options={}){const {signal,limit,dir,kind}=options||{};return rpc("searchEntries",[q,{limit,dir,kind}],this.activeId,signal);}
    searchBoards(q,{dir="",open=[],signal,onProgress}={}){
      return rpc("searchBoards",[q,{dir,open}],this.activeId,signal,onProgress);
    }
    readPdf(p,{signal}={}){return receivePdf(this.activeId,p,signal);}
    read(p,{signal}={}){return rpc("read",[p],this.activeId,signal);}
    save(p,scene,revision){return rpc("save",[p,scene,revision],this.activeId);}
    changed(p,rev){return rpc("changed",[p,rev],this.activeId);}
    createFile(p,scene){return rpc("createFile",scene===undefined?[p]:[p,scene],this.activeId);}
    createFolder(p){return rpc("createFolder",[p],this.activeId);}
    rename(p,n){return rpc("rename",[p,n],this.activeId);}
    renameEntry(p,n,kind){return rpc("renameEntry",kind?[p,n,kind]:[p,n],this.activeId);}
    archiveCanvas(p,s,reason){return rpc("archiveCanvas",[p,s,reason],this.activeId);}
    listCanvasBackups(){return rpc("listCanvasBackups",[],this.activeId);}
    recoverCanvas(token){return rpc("recoverCanvas",[token],this.activeId);}
    getUiSession(){return rpc("getUiSession",[],this.activeId);}
    setUiSession(s){return rpc("setUiSession",[s],this.activeId);}
    move(p,d,kind){return rpc("move",kind?[p,d,kind]:[p,d],this.activeId);}
    moveFolder(p,d,placement=null){return rpc("moveFolder",[p,d,placement],this.activeId);}
    duplicate(p,d){return rpc("duplicate",d===undefined?[p]:[p,d],this.activeId);}
    remove(p,kind){return rpc("remove",kind?[p,kind]:[p],this.activeId);}
    saveCopy(p,s){return rpc("saveCopy",[p,s],this.activeId);}
    keepDraft(p,s,rev){return rpc("keepDraft",[p,s,rev],this.activeId);}
    getDraft(p){return rpc("getDraft",[p],this.activeId);}
    clearDraft(p,token){return rpc("clearDraft",[p,token||null],this.activeId);}
    listTrash(){return rpc("listTrash",[],this.activeId);}
    restore(token){return rpc("restore",[token],this.activeId);}
    setCropSource(board,source){return rpc("setCropSource",[board,source],this.activeId);}
    getCropSource(board,id,fileId,hash){return rpc("getCropSource",[board,id,fileId,hash],this.activeId);}
    getMeta(k,v=null){return rpc("getMeta",[k,v],this.activeId);}
    setMeta(k,v){return rpc("setMeta",[k,v],this.activeId);}
  }
  Object.defineProperty(G,"RevWorkspace",{value:Object.freeze({open:async()=>new Client(await rpc("state"))}),configurable:false});
})();
