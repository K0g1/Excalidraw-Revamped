/* Workspace engine. Loaded only by the extension service worker and its picker.
 * Does not run on excalidraw.com. Paths are relative to a user-selected handle. */
(() => {
  "use strict";
  const G = globalThis;
  const TRASH = ".excalidraw-revamped-trash";
  const MARK = "revamped-recycle-v1.json";
  const BOARD = /\.excalidraw$/i;
  const PDF = /\.pdf$/i;
  // A single attachment is bounded both here (at the disk boundary) and on the
  // transport. The extension never executes or tries to preview arbitrary files.
  const MAX_ATTACHMENT_BYTES = 64 * 1024 * 1024;
  const SEP = "/";
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const memoryLocks = new Map();
  // Names only, not handles or scene bytes. A short-lived index avoids rewalking
  // thousands of OS entries on every keystroke; mutations invalidate immediately.
  const searchIndex = new Map(), generations = new Map();
  function invalidate(id) {
    if(id.startsWith("draft:")||id==="register")return;
    generations.set(id,(generations.get(id)||0)+1);
    for(const [key,v] of searchIndex)if(v.id===id)searchIndex.delete(key);
  }
  const MAX_BOARD_BYTES = 192 * 1024 * 1024;
  const DB_NAME = "excalidraw-revamped-vault-v1";
  function fault(code, message, details) {
    const error = new Error(message); error.name = "WorkspaceError"; error.code = code;
    if (details) error.details = details;
    return error;
  }
  function translate(e) {
    if (e?.name === "WorkspaceError") return e;
    const table = {
      AbortError: ["CANCELLED", "Selection or operation canceled."],
      NotAllowedError: ["PERMISSION", "Folder access was not granted. Reconnect the workspace."],
      SecurityError: ["PERMISSION", "Chrome blocked access to this folder."],
      NotFoundError: ["NOT_FOUND", "The file or folder no longer exists at this path."],
      TypeMismatchError: ["WRONG_KIND", "A file and a folder cannot share this name."],
      NoModificationAllowedError: ["BUSY", "Another writer is using this file or the folder is not empty."],
      InvalidModificationError: ["BUSY", "The folder is not empty or the file is in use."],
      QuotaExceededError: ["QUOTA", "The disk or browser storage is full. Your original has been retained where possible."],
      NotReadableError: ["CONFLICT", "The file changed or became unreadable during this operation."],
      InvalidStateError: ["BUSY", "Chrome could not complete the file operation. Try again."],
      DataError: ["STORAGE", "Chrome could not persist workspace data."],
    };
    const x = table[e?.name];
    return fault(x?.[0] || "IO", x?.[1] || String(e?.message || "The file operation failed.").slice(0, 360));
  }
  const part = (s) => {
    if (typeof s !== "string" || !s || s.length > 255 || /^[.]/u.test(s) ||
        /[.\s]$/u.test(s) || /[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)) {
      throw fault("INVALID_PATH", "Choose a visible file or folder name without path separators or reserved characters.");
    }
    return s;
  };
  const path = (s, allowRoot = false) => {
    if (s === "" && allowRoot) return "";
    if (typeof s !== "string" || !s || s.length > 4096) throw fault("INVALID_PATH", "Expected a relative workspace path.");
    s.split(SEP).forEach(part);
    return s;
  };
  const join = (a,b) => a ? a + SEP + b : b;
  const leaf = p => p.slice(p.lastIndexOf(SEP) + 1);
  const dir = p => p.includes(SEP) ? p.slice(0, p.lastIndexOf(SEP)) : "";
  const record = (p,kind) => ({ path:p, name:leaf(p), kind });
  // Explorer settings live in the extension origin only. Keep them separate
  // from per-tab resume checkpoints: a late camera save from an older tab
  // must never overwrite a pin, a custom order or a folder's appearance.
  const explorerKey=id=>["workspace-explorer-v1",id];
  const moveSlot=id=>["folder-move-recovery-v1",id];
  const moveRecoveryHint="Choose Workspace folders → Recover a previous canvas → Interrupted move to save a separate copy.";
  const automaticSorts=["az","za","color","icon"];
  const folderSorts=[...automaticSorts,"manual"];
  const fileSorts=["az","za","type","recent","newest","oldest","largest","smallest"];
  const folderIcons=new Set(["folder","book","notebook","layers","archive","flask","code","briefcase",
    "globe","music","heart","star","image","calendar","spark","check"]);
  const invalidExplorer=()=>fault("INVALID_PATH","Invalid folder preference.");
  const isChoice=(v,options)=>{if(!options.includes(v))throw invalidExplorer();return v;};
  function folderStyle(v) {
    const color=x=>{if(typeof x!=="string" || x!==""&&!/^#[0-9a-f]{6}$/i.test(x))throw invalidExplorer();return x.toLowerCase();};
    if(!folderIcons.has(v?.icon)||typeof v.pinned!=="boolean")throw invalidExplorer();
    return {icon:v.icon,color:color(v.color),highlight:color(v.highlight),pinned:v.pinned};
  }
  function orderedNames(names) {
    if(!Array.isArray(names)||names.length>20000)throw fault("TOO_LARGE","Choose a folder with at most 20,000 subfolders to reorder.");
    const entries=names.map(part);
    if(new Set(entries).size!==entries.length)throw invalidExplorer();
    return entries;
  }
  function unpackExplorer(data) {
    const state={revision:null,folderSort:null,baseSort:null,fileSort:null,groups:"folders",styles:new Map(),orders:new Map()};
    if(data==null)return state;
    if(typeof data.revision!=="string"||data.revision.length!==36||
       !Array.isArray(data.styles)||!Array.isArray(data.orders))throw invalidExplorer();
    state.revision=data.revision;
    state.folderSort=isChoice(data.folderSort,[null,...folderSorts]);
    state.baseSort=isChoice(data.baseSort??null,[null,...automaticSorts]);
    state.fileSort=isChoice(data.fileSort,[null,...fileSorts]);
    state.groups=isChoice(data.groups,["folders","files"]);
    for(const [p,v] of data.styles)state.styles.set(path(p),folderStyle(v));
    for(const [p,v] of data.orders)state.orders.set(path(p,true),orderedNames(v));
    return state;
  }
  function packExplorer(state) {
    const v={...state,styles:[...state.styles],orders:[...state.orders]};
    if(JSON.stringify(v).length>1000000)throw fault("TOO_LARGE","Folder preferences are full. Reset some custom orders or styles.");
    return v;
  }
  // Component boundaries matter: moving Bio must not change Biology. The
  // root entry in a manual order is stored as a leaf name, not a full path.
  function hasFolderState(state,p) {
    if(state.orders.get(dir(p))?.includes(leaf(p)))return true;
    for(const m of [state.styles,state.orders])for(const k of m.keys())
      if(k===p||k.startsWith(p+"/"))return true;
    return false;
  }
  function mapFolders(state,from,to) {
    const inside=(p,root)=>p===root||p.startsWith(root+"/");
    for(const field of ["styles","orders"]){
      const source=state[field],next=new Map();
      for(const [p,value] of source){
        if(inside(p,from)){
          if(to!==null)next.set(path(to+p.slice(from.length)),value);
        }else if(to===null||!inside(p,to))next.set(p,value);
      }
      state[field]=next;
    }
    if(to!==null){
      const target=state.orders.get(dir(to));
      if(target)state.orders.set(dir(to),target.filter(name=>name!==leaf(to)));
    }
    const order=state.orders.get(dir(from));
    if(order){
      const updated=to!==null&&dir(from)===dir(to)
        ?order.map(name=>name===leaf(from)?leaf(to):name)
        :order.filter(name=>name!==leaf(from));
      if(updated.length)state.orders.set(dir(from),updated);
      else state.orders.delete(dir(from));
    }
  }
  function attachmentRecord(p,kind) {
    return {...record(p,kind),fileType:kind==="directory"?"folder":BOARD.test(p)?"board":PDF.test(p)?"pdf":"other"};
  }
  function sizeLimit(size) {
    if (!Number.isSafeInteger(size) || size<0) throw fault("INVALID_FILE","Invalid file size.");
    if (size>MAX_ATTACHMENT_BYTES) throw fault("TOO_LARGE","Files larger than 64 MiB cannot be imported or opened here.");
  }
  function withSuffix(stem,suffix) {
    // Keep the entire suffix and original extension. encodeInto stops at a
    // code point boundary and reports the corresponding UTF-16 slice length.
    const encoder=new TextEncoder(),room=255-encoder.encode(suffix).length;
    const {read}=encoder.encodeInto(stem,new Uint8Array(Math.max(0,room)));
    if(!read)throw fault("INVALID_PATH","The filename is too long for a copy.");
    return part(stem.slice(0,read)+suffix);
  }
  async function importName(d,name) {
    // Preserve arbitrary extensions, including their original spelling. Use the
    // volume's own lookup (not our text casing rules) for collision detection.
    if (!await find(d,name)) return name;
    const dot=name.lastIndexOf("."), stem=dot>0?name.slice(0,dot):name, ext=dot>0?name.slice(dot):"";
    for(let n=2;n<=10000;n++){
      const candidate=withSuffix(stem," ("+n+")"+ext);
      if(!await find(d,candidate))return candidate;
    }
    throw fault("EXISTS","Too many copies already have that name.");
  }
  const boardPath = (p) => { path(p); if (!BOARD.test(p)) throw fault("UNSUPPORTED", "Only .excalidraw boards can be opened or changed."); return p; };
  const namedBoard = (p) => path(BOARD.test(path(p)) ? p : p + ".excalidraw");
  const cropNamespace="crop-source-v1";
  const cropIds=(id,file)=>typeof id==="string"&&typeof file==="string"&&
    /^rev-crop-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)&&
    /^rev-file-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(file);
  const digestOK=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
  function checkedCrop(board,record) {
    boardPath(board);
    const {id,fileId,imageHash,pdfHash,pdf,page,rotation,zoom,box}=record||{};
    const {x0,y0,x1,y1}=box||{};
    if(!cropIds(id,fileId)||!digestOK(imageHash)||!digestOK(pdfHash)||!PDF.test(path(pdf))||
       !Number.isInteger(page)||page<1||page>100000||!Number.isInteger(rotation)||rotation<0||rotation>3||
       !(zoom===null||Number.isFinite(zoom)&&zoom>=.15&&zoom<=5)||
       ![x0,y0,x1,y1].every(Number.isFinite)||x0<0||x1>1||x0>=x1||y0<0||y1>1||y0>=y1)
      throw fault("INVALID_FILE","The crop's local source is invalid.");
    // Only this small projection goes into extension storage. In particular
    // neither arbitrary renderer metadata nor image/PDF bytes are retained.
    return {board,id,fileId,imageHash,pdfHash,pdf,page,rotation,zoom,box:{x0,y0,x1,y1}};
  }
  const blankScene = () => ({ type:"excalidraw", version:2, source:"https://excalidraw.com", elements:[], appState:{ viewBackgroundColor:"#ffffff" }, files:{} });
  function checkScene(v) {
    if (!v || v.type !== "excalidraw" || !Array.isArray(v.elements) ||
        (v.files != null && (typeof v.files !== "object" || Array.isArray(v.files))) ||
        (v.appState != null && (typeof v.appState !== "object" || Array.isArray(v.appState)))) {
      throw fault("INVALID_SCENE", "This is not a standard .excalidraw board. The original was not replaced.");
    }
    return v;
  }
  const checkLimit = (n) => { if (n > MAX_BOARD_BYTES) throw fault("TOO_LARGE","This board exceeds the 192 MiB safety limit. Use native Excalidraw import/export for this file."); };
  function encode(scene) {
    checkScene(scene);
    const blob = new Blob([JSON.stringify(scene)], {type:"application/json"}); checkLimit(blob.size); return blob;
  }
  const yieldTask = () => new Promise(resolve => setTimeout(resolve,0));
  const uuid = () => G.crypto.randomUUID();
  const iso = () => new Date().toISOString();
  const stamp = () => iso().slice(0,19).replace("T"," ").replaceAll(":","-");
  const formatHash = buf => Array.from(new Uint8Array(buf), x => x.toString(16).padStart(2, "0")).join("");
  async function sign(blob) {
    checkLimit(blob.size);
    return String(blob.size) + ":" + formatHash(await G.crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
  }
  // Rename is an explicit, name-only action. For large attachments hash bounded
  // slices; neither a clock/size comparison nor decoding and re-encoding a PDF
  // is a sufficient integrity check before removal of the original.
  async function renameSignature(f) {
    if(f.size<=8*1024*1024)return sign(f);
    const chunks=[];
    for(let i=0;i<f.size;i+=4*1024*1024){
      const buf=await f.slice(i,i+4*1024*1024).arrayBuffer();
      chunks.push(new Uint8Array(await G.crypto.subtle.digest("SHA-256",buf)));
    }
    return f.size+":chunks:"+formatHash(await G.crypto.subtle.digest("SHA-256",await new Blob(chunks).arrayBuffer()));
  }
  async function find(parent, name) {
    try { return await parent.getFileHandle(name); } catch (e) {
      if (e.name === "NotFoundError") return null;
      if (e.name !== "TypeMismatchError") throw e;
      try { return await parent.getDirectoryHandle(name); } catch (d) {
        if (d.name === "NotFoundError") return null; throw d;
      }
    }
  }
  const existsError = name => fault("EXISTS", "An entry named “" + name + "” already exists. Choose another name.");
  const copyLabel = (name, postfix, n, extension=BOARD) => {
    const ext = name.match(extension)?.[0] ?? "";
    const base = name.slice(0, name.length - ext.length);
    const suffix = " (" + postfix + (n ? " " + (n+1) : "") + ")" + ext;
    return withSuffix(base,suffix);
  };
  async function availableName(parent, src, postfix, extension=BOARD) {
    for (let i=0;i<10000;i++) { const n = copyLabel(src,postfix,i,extension); if (!(await find(parent,n))) return n; }
    throw fault("EXISTS", "There are too many similarly named copies. Choose a different name.");
  }
  async function checkContained(root, child, relative) {
    // resolve() returns null for handles outside the chosen tree. Chrome doesn't expose OS symlink metadata.
    if (typeof root.resolve !== "function") throw fault("UNSUPPORTED", "This browser cannot verify folder containment.");
    const resolved = await root.resolve(child);
    const parts=relative!==undefined?relative.split("/").filter(Boolean):null;
    if (!resolved || (parts && (resolved.length !== parts.length || resolved.some((v,i)=>v.normalize("NFC")!==parts[i].normalize("NFC"))))) {
      throw fault("PERMISSION", "The selected entry no longer resolves inside the workspace.");
    }
  }
  async function writeBlob(handle,blob, preClose) {
    const stream = await handle.createWritable({ mode:"exclusive" });
    let done=false;
    try {
      if (preClose) await preClose(); // recheck after obtaining Chrome's writable lease
      await stream.write(blob);
      if (preClose) await preClose(); // an editor outside Chrome may have changed the original meanwhile
      await stream.close(); done=true;
    } finally {
      if (!done) { try { await stream.abort(); } catch { /* original error is authoritative */ } }
    }
  }
  async function newFile(parent, name, blob, preClose) {
    if (await find(parent,name)) throw existsError(name);
    // The native picker API has no O_EXCL. Use an origin-wide lock (outer caller), and
    // never truncate a nonempty file that appeared after the existence check.
    const f = await parent.getFileHandle(name,{create:true});
    const check = async () => {
      if(preClose)await preClose(f);
      const current=await find(parent,name);
      if (!current || current.kind!=="file" || !await f.isSameEntry(current) || (await f.getFile()).size!==0) throw existsError(name);
    };
    try {await writeBlob(f,blob,check);}
    catch(e) {
      const error=translate(e);
      // No O_EXCL or atomic ownership test: do not delete a path another program may
      // have just created, even if it currently reads as empty.
      throw fault(error.code,error.message+" Check the new destination before trying again.",{partial:true,destinationName:name});
    }
    return f;
  }
  async function newDirectory(parent,name,verify) {
    // getDirectoryHandle(create:true) can also open an existing directory.
    // Chrome offers no exclusive mkdir, so recheck as late as possible and
    // never merge our children into a folder that is already populated.
    if(await find(parent,name))throw existsError(name);
    const created=await parent.getDirectoryHandle(name,{create:true});
    await verify(created);
    for await(const _ of created.entries())throw existsError(name);
    return created;
  }

  class Database {
    constructor(db) { this.db=db; }
    static async open() {
      if (!G.indexedDB) throw fault("STORAGE", "IndexedDB is unavailable in this browser.");
      const r = G.indexedDB.open(DB_NAME,1);
      return new Promise((resolve,reject) => {
        r.onupgradeneeded = () => {
          const db=r.result;
          for (const s of ["roots","meta","tickets","trash","drafts"]) {
            if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
          }
        };
        r.onsuccess=()=> {r.result.onversionchange=()=>r.result.close();resolve(new Database(r.result));};
        r.onerror=()=>reject(r.error); r.onblocked=()=>reject(fault("BUSY","Close other extension pages and reopen this workspace."));
      });
    }
    tx(table,mode,op) {
      return new Promise((resolve,reject) => {
        const tx=this.db.transaction(table,mode);
        let req;
        try { req=op(tx.objectStore(table)); } catch(e) { tx.abort(); reject(e); return; }
        tx.oncomplete=()=>resolve(req?.result); tx.onerror=()=>reject(tx.error || req?.error); tx.onabort=()=>reject(tx.error || req?.error || fault("STORAGE","Storage transaction canceled."));
      });
    }
    get(t,k) { return this.tx(t,"readonly",s=>s.get(k)); }
    put(t,k,v) { return this.tx(t,"readwrite",s=>s.put(v,k)); }
    del(t,k) { return this.tx(t,"readwrite",s=>s.delete(k)); }
    all(t) { return this.tx(t,"readonly",s=>s.getAll()); }
    prefix(t,keys) { const range=IDBKeyRange.bound(keys,[...keys,[]],false,true);return this.tx(t,"readonly",s=>s.getAll(range)); }
    async draftPaths(id) {
      // Destructive-operation guards need only paths, never the draft blobs.
      const range=IDBKeyRange.bound([id],[id,[]],false,true);
      const keys=await this.tx("drafts","readonly",s=>s.getAllKeys(range));
      return keys.map(([,p])=>p);
    }
  }
  async function underLock(id,fn,changesDisk=true) {
    // Registered roots can overlap. Serialize writes, rolling drafts and
    // registration across IDs without taking locks for reads or searches.
    // Resume archives have a separate lock: recovery calls saveCopy inside it.
    const key="revamped-workspace-"+(id.startsWith("draft:resume:")?id:"mutations");
    const task=changesDisk?async()=>{invalidate(id);try{return await fn();}finally{invalidate(id);}}:fn;
    if (G.navigator?.locks?.request) return G.navigator.locks.request(key,{mode:"exclusive"},task);
    // Fallback serializes within this worker when Web Locks isn't exposed.
    const prev=memoryLocks.get(key)||Promise.resolve(), cur=prev.catch(()=>{}).then(task);
    memoryLocks.set(key,cur);
    try { return await cur; } finally { if (memoryLocks.get(key)===cur) memoryLocks.delete(key); }
  }
  class Manager {
    constructor(db, row=null) { this.db=db; this.row=row; }
    static async open(db, id) {
      if (id === undefined) id=await db.get("meta","lastWorkspace");
      return new Manager(db,id ? await db.get("roots",id) || null : null);
    }
    get activeId(){return this.row?.id||null;}
    get activeName(){return this.row?.name||"";}
    state(){return {activeId:this.activeId,activeName:this.activeName};}
    async workspaces(){return (await this.db.all("roots")).map(({id,name})=>({id,name,active:id===this.activeId})).sort((a,b)=>collator.compare(a.name,b.name));}
    async attach(handle) {
      if (handle?.kind!=="directory" || typeof handle.queryPermission!=="function") throw fault("INVALID_PATH","Choose a local folder.");
      if (await handle.queryPermission({mode:"readwrite"})!=="granted") throw fault("PERMISSION","Read and write access is required.");
      // Persist and deduplicate only inside the extension's origin, never the host web page's IDB.
      return underLock("register",async()=>{
        let row;
        for (const r of await this.db.all("roots")) {
          try { if (await handle.isSameEntry(r.handle)) { row=r;break; } } catch { /* an offline/removed root is not this root */ }
        }
        row={ id:row?.id||uuid(), name:handle.name||"Workspace", handle };
        await this.db.put("roots",row.id,row);
        await this.use(row.id);
        return this.state();
      });
    }
    async use(id) {
      const row=await this.db.get("roots",id);
      if (!row) throw fault("NOT_FOUND","This workspace is no longer registered.");
      this.row=row; await this.db.put("meta","lastWorkspace",id); return this.state();
    }
    root() { if (!this.row) throw fault("NO_WORKSPACE","Choose a workspace folder first."); return this.row.handle; }
    async permission(request=false) {
      const h=this.root();
      return request ? h.requestPermission({mode:"readwrite"}) : h.queryPermission({mode:"readwrite"});
    }
    async allowed(write=false) {
      const h=this.root();
      if (await h.queryPermission({mode:write?"readwrite":"read"})!=="granted") throw fault("PERMISSION","Reconnect this workspace to grant folder access.");
      return h;
    }
    async folder(p="") {
      path(p,true); const root=this.root(); let h=root;
      if (p) for (const segment of p.split(SEP)) h=await h.getDirectoryHandle(segment);
      if (p) await checkContained(root,h,p);
      return h;
    }
    async inspectHandle(p) {
      path(p); const parent=await this.folder(dir(p)), h=await find(parent,leaf(p));
      if (!h) throw fault("NOT_FOUND","This entry no longer exists.");
      await checkContained(this.root(),h,p);
      return {parent,h};
    }
    async entry(p){
      const resolved=await this.inspectHandle(p);
      if(resolved.h.kind==="file") boardPath(p); // old write/move/trash surface stays board-only
      return resolved;
    }
    async entryInfo(p) {
      await this.allowed(); if(p==="")return {path:"",name:this.activeName,kind:"directory",fileType:"folder"};
      const {h}=await this.inspectHandle(p);return attachmentRecord(p,h.kind);
    }
    // Only requested for an explicit date/size sort. Listing and searching
    // remain names-only by default. Never read a file body or return a handle.
    async fileStats(paths,signal) {
      if(!Array.isArray(paths)||paths.length>384)throw fault("TOO_LARGE","Too many files in one metadata request.");
      for(const p of paths)path(p);
      const root=await this.allowed(),folders=new Map(),rows=[];
      let index=0,stopped=false;
      const check=()=>{if(stopped||signal?.aborted)throw fault("CANCELLED","File sorting canceled.");};
      async function scan(manager) {
        while(index<paths.length){
          check();
          const i=index++,p=paths[i],parent=dir(p);
          try{
            if(!folders.has(parent))folders.set(parent,manager.folder(parent));
            const h=await (await folders.get(parent)).getFileHandle(leaf(p));
            await checkContained(root,h,p);
            check();
            const f=await h.getFile();
            check();
            await checkContained(root,h,p);
            rows[i]={path:p,size:Number.isSafeInteger(f.size)?f.size:null,
              modified:Number.isFinite(f.lastModified)?f.lastModified:null};
          }catch(e){
            // A disappearing entry must not hide the rest of the directory.
            if(!["NOT_FOUND","WRONG_KIND","CONFLICT","BUSY"].includes(translate(e).code))throw e;
          }
        }
      }
      try{
        await Promise.all(Array.from({length:Math.min(8,paths.length)},()=>scan(this)));
        check();await this.allowed();return rows.filter(Boolean);
      }finally{stopped=true;}
    }
    async getExplorer() {
      this.root();
      const data=await this.db.get("meta",explorerKey(this.activeId));
      return data==null?null:packExplorer(unpackExplorer(data));
    }
    async storeExplorer(state) {
      state.revision=uuid();
      const data=packExplorer(state);
      await this.db.put("meta",explorerKey(this.activeId),data);
      return data;
    }
    async checkOrder(state,directory,request,incoming=null) {
      if(request?.revision!==state.revision)
        throw fault("CONFLICT","Folder settings changed in another tab. Refresh files and try again.");
      const names=orderedNames(request?.names);
      const live=new Set((await this.list(directory)).filter(e=>e.kind==="directory").map(e=>e.name));
      if(incoming!==null){
        if(live.has(incoming))throw existsError(incoming);
        live.add(incoming);
      }
      if(live.size!==names.length||names.some(n=>!live.has(n)))
        throw fault("CONFLICT","The folder list changed. Refresh files and try again.");
      return names;
    }
    async updateExplorer(request) {
      this.root();
      return underLock(this.activeId,async()=>{
        await this.allowed();
        const state=unpackExplorer(await this.db.get("meta",explorerKey(this.activeId)));
        switch(request?.op){
          case "sort":
            state.folderSort=isChoice(request.folderSort,folderSorts);
            if(state.folderSort!=="manual")state.baseSort=state.folderSort;
            state.fileSort=isChoice(request.fileSort,fileSorts);
            state.groups=isChoice(request.groups,["folders","files"]);
            if(request.clearOrder!=null){
              if(request.revision!==state.revision)
                throw fault("CONFLICT","Folder settings changed in another tab. Refresh files and try again.");
              state.orders.delete(path(request.clearOrder,true));
            }
            break;
          case "order": {
            const p=path(request.dir,true);
            state.orders.set(p,await this.checkOrder(state,p,request));
            state.folderSort="manual";
            break;
          }
          case "pin":
          case "style": {
            const p=path(request.path);
            await this.folder(p);
            const before=state.styles.get(p)||{icon:"folder",color:"",highlight:"",pinned:false};
            const v=request.op==="pin"?folderStyle({...before,pinned:request.pinned})
              :folderStyle({icon:request.icon,color:request.color,highlight:request.highlight,pinned:before.pinned});
            if(v.icon==="folder"&&!v.color&&!v.highlight&&!v.pinned)state.styles.delete(p);
            else state.styles.set(p,v);
            break;
          }
          default:throw invalidExplorer();
        }
        return this.storeExplorer(state);
      },false);
    }
    // Called only after a verified filesystem operation under its workspace
    // lock. Cosmetic metadata errors cannot turn a completed move into a
    // misleading "move failed" receipt or trigger another disk operation.
    async remapAfter(from,result,options={}) {
      await this.remapCropSources(from,result,options);
      if(result.kind!=="directory")return result;
      // A nested workspace may also have its own preferences for this same
      // directory. Remap only an independently verified, in-scope pair. Never
      // transfer style values, orders, crop links or drafts across IDs.
      for(const alias of options.aliases||[]){
        try{
          const {row,from,to}=alias;
          if((await row.handle.resolve(options.moved))?.join("/")!==to)continue;
          invalidate(row.id);
          const raw=await this.db.get("meta",explorerKey(row.id));
          if(!raw)continue;
          const state=unpackExplorer(raw);
          if(!hasFolderState(state,from)&&!hasFolderState(state,to))continue;
          mapFolders(state,from,to);
          await new Manager(this.db,row).storeExplorer(state);
        }catch{result.explorerStale=true;}
      }
      if(options.moved)await this.freshAliases(options.moved,result,options.aliases);
      try{
        const {trash,restore,order}=options,id=this.activeId;
        const raw=await this.db.get("meta",explorerKey(id));
        if(!raw&&!restore&&!order)return result;
        const state=unpackExplorer(raw),archive=["explorer-trash-v1",id,trash||restore];
        if(restore){
          const saved=await this.db.get("meta",archive);
          mapFolders(state,result.path,null);
          if(saved){
            for(const field of ["styles","orders"])for(const [p,v] of saved[field]){
              const target=path(result.path+p.slice(from.length));
              state[field].set(target,field==="styles"?folderStyle(v):orderedNames(v));
            }
          }
        }else{
          if(trash){
            const capture=m=>[...m].filter(([p])=>p===from||p.startsWith(from+"/"));
            const styles=capture(state.styles),orders=capture(state.orders);
            if(styles.length||orders.length)await this.db.put("meta",archive,{styles,orders});
          }
          mapFolders(state,from,trash?null:result.path);
          if(order){
            state.orders.set(dir(result.path),order);
            state.folderSort="manual";
          }
        }
        await this.storeExplorer(state);
        if(restore)await this.db.del("meta",archive);
      }catch{result.explorerStale=true;}
      return result;
    }
    // Same handle/containment checks as the board path, but no reading arbitrary
    // blobs or passing handles to the content script. Only an explicit PDF open
    // may request a non-board's bytes.
    async pdfSnapshot(p) {
      if(!PDF.test(path(p))) throw fault("UNSUPPORTED","Choose a PDF to open it in the viewer.");
      await this.allowed(); const {h}=await this.inspectHandle(p);
      if(h.kind!=="file") throw fault("WRONG_KIND","Select a PDF file, not a folder.");
      const file=await h.getFile();sizeLimit(file.size);
      const header=await file.slice(0,10).text();
      if(!/^%PDF-\d\.\d/.test(header))throw fault("INVALID_PDF","This file does not start with a valid PDF header.");
      return file;
    }
    async checkImport(dest,name,size) {
      path(dest,true);part(name);path(join(dest,name));sizeLimit(size);
      await this.allowed(true);return this.folder(dest);
    }
    async importFile(dest,name,blob,signal) {
      if(!(blob instanceof Blob))throw fault("INVALID_FILE","Expected file bytes from a desktop drop.");
      const guard=()=>{if(signal?.aborted)throw fault("CANCELLED","File transfer canceled.");};
      guard();await this.checkImport(dest,name,blob.size);
      return underLock(this.activeId,async()=>{
        guard();const d=await this.checkImport(dest,name,blob.size),newName=await importName(d,name);
        path(join(dest,newName));guard();
        const live=async(handle)=>{
          guard();const current=await this.checkImport(dest,newName,blob.size);
          if(!await d.isSameEntry(current))throw fault("CONFLICT","The destination folder changed during the copy.");
          await checkContained(this.root(),handle,join(dest,newName));
        };
        const written=await newFile(d,newName,blob,live);
        await checkContained(this.root(),written,join(dest,newName));
        // Confirm actual on-disk bytes without holding two full copies in JS
        // memory or interpreting the source. Never delete a concurrently edited
        // destination, even if verification fails.
        const actual=await written.getFile(), conflict=()=>fault("CONFLICT","The copied file changed on disk. Check the destination before retrying.");
        if(actual.size!==blob.size)throw conflict();
        for(let i=0;i<blob.size;i+=256*1024){
          guard();
          const end=Math.min(blob.size,i+256*1024);
          const [a,b]=await Promise.all([blob.slice(i,end).arrayBuffer(),actual.slice(i,end).arrayBuffer()]);
          const expected=new Uint8Array(a),found=new Uint8Array(b);
          if(expected.length!==found.length||expected.some((v,n)=>v!==found[n]))throw conflict();
        }
        return attachmentRecord(join(dest,newName),"file");
      });
    }
    list(p="",signal){return this.scanNames(p,signal,false);}
    listEntries(p="",signal){return this.scanNames(p,signal,true);}
    async scanNames(p,signal,allFiles) {
      await this.allowed();
      return this.collectNames(await this.folder(p),p,signal,allFiles);
    }
    async collectNames(d,p,signal,allFiles,children) {
      const cancel=()=>{if(signal?.aborted)throw fault("CANCELLED","Search canceled.");};
      cancel();const result=[];let count=0;
      for await (const [name,h] of d.entries()) {
        if(++count%64===0)cancel();
        if (name.startsWith(".") || (!allFiles && h.kind==="file" && !BOARD.test(name))) continue;
        try {part(name);} catch {continue;}
        const relative=join(p,name);
        result.push((allFiles?attachmentRecord:record)(relative,h.kind));
        if(children && h.kind==="directory")children.set(relative,h);
      }
      cancel();
      return result.sort((a,b)=>(a.kind!==b.kind ? (a.kind==="directory"?-1:1) : collator.compare(a.name,b.name)));
    }
    search(query,opts={}){return this.searchNames(query,opts,false);}
    searchEntries(query,opts={}){return this.searchNames(query,opts,true);}
    async searchNames(query,opts,allFiles) {
      if(typeof query!=="string" || query.length>1024) throw fault("INVALID_PATH","Enter a shorter search.");
      const needle=query.trim().toLocaleLowerCase(); if(!needle) return [];
      const cancel=()=>{if(opts.signal?.aborted)throw fault("CANCELLED","Search canceled.");};
      cancel();const root=await this.allowed();cancel();
      const limit=Math.min(10000,Math.max(1,Number(opts.limit)||250)),base=path(opts.dir||"",true),id=this.activeId;
      const kind=opts.kind;
      if(kind!==undefined && !["directory","file","document"].includes(kind))throw fault("WRONG_KIND","Unknown search result kind.");
      const eligible=r=>(!kind||r.kind===kind||(kind==="document"&&r.kind==="file"&&(BOARD.test(r.name)||PDF.test(r.name))))&&r.path.toLocaleLowerCase().includes(needle);
      const key=JSON.stringify([id,base,allFiles]),existing=searchIndex.get(key),start=Date.now(),generation=generations.get(id)||0;
      const match=(rows)=>{const result=[];for(const r of rows)if(eligible(r)){result.push(r);if(result.length>=limit)break;}return result;};
      if(existing && existing.expires>start)return match(existing.rows);
      const todo=[{path:base,handle:await this.folder(base)}],rows=[],first=[];let cacheable=true;
      for (let ix=0;ix<todo.length;ix++) {
        cancel();
        const item=todo[ix],children=new Map();todo[ix]=null;
        let entries;
        try {
          // Use the handle returned by the parent, but still prove the exact
          // workspace-relative path immediately before reading its entries.
          let handle=item.handle;
          if(ix>0){
            path(item.path);await this.allowed();
            try{await checkContained(root,handle,item.path);}
            catch(e){
              // A concurrent desktop rename may invalidate the enumerated
              // handle. A fresh scoped lookup decides whether to skip, use a
              // replacement at the same path, or refuse an out-of-scope entry.
              if(e.code!=="PERMISSION")throw e;
              handle=await this.folder(item.path);
            }
          }
          entries=await this.collectNames(handle,item.path,opts.signal,allFiles,children);
        } catch(e) {
          if(ix>0 && (e.name==="NotFoundError"||e.code==="NOT_FOUND")) continue; throw e;
        }
        for (const e of entries) {
          if(cacheable) {rows.push(e);if(rows.length>50000){cacheable=false;rows.length=0;}}
          if(first.length<limit && eligible(e))first.push(e);
          if(e.kind==="directory")todo.push({path:e.path,handle:children.get(e.path)});
        }
        if(!cacheable&&first.length>=limit)return first;
        if(ix%16===15)await yieldTask();
      }
      cancel();
      if(cacheable&&(generations.get(id)||0)===generation){
        searchIndex.set(key,{id,rows,expires:Date.now()+3500});while(searchIndex.size>3)searchIndex.delete(searchIndex.keys().next().value);
      }
      return first;
    }
    // Deliberately separate from the name cache. Read at most one board at a
    // time, in the extension worker; never retain a text index across queries.
    async searchBoards(query,{dir:base="",open=[],signal,onProgress}={}) {
      const search=G.RevBoardSearch,needle=search.query(query);
      const result={matches:[],boards:0,skipped:0,oversized:0,limited:false};
      path(base,true);
      if(!search.folder(base))throw fault("INVALID_PATH","Choose a visible board folder outside auxiliary folders.");
      if(!Array.isArray(open)||open.length>2)throw fault("INVALID_PATH","Invalid open-board list.");
      const live=new Set(open.map(boardPath));
      if(!needle)return result;
      const cancel=()=>{if(signal?.aborted)throw fault("CANCELLED","Search canceled.");};
      cancel();
      const root=await this.allowed(),start=Date.now(),queue=[{prefix:base,handle:await this.folder(base)}];
      const perBoard=32*1024*1024,readBudget=256*1024*1024;
      let bytesRead=0,entries=0,examined=0,lastReport=0;
      const unavailable=e=>{
        const problem=translate(e);
        if(["PERMISSION","CANCELLED","UNSUPPORTED"].includes(problem.code))throw problem;
        result.skipped++;
      };
      const report=()=>{
        if(Date.now()-lastReport>=100){lastReport=Date.now();onProgress?.(result.boards);}
      };
      for(let i=0;i<queue.length;i++){
        cancel();
        if(Date.now()-start>30000){result.limited=true;break;}
        const {prefix,handle}=queue[i],items=[];
        queue[i]=null;
        try{
          if(prefix){await checkContained(root,handle,prefix);cancel();}
          for await(const [name,h] of handle.entries()){
            cancel();
            if(++entries>20000){result.limited=true;break;}
            if(h.kind==="directory"?!search.folder(name):h.kind!=="file"||!BOARD.test(name))continue;
            try{part(name);}catch{continue;}
            if(prefix.length+name.length+(prefix?1:0)>4096){result.skipped++;continue;}
            items.push({name,h});
          }
        }catch(e){if(i===0)throw translate(e);unavailable(e);continue;}
        items.sort((a,b)=>collator.compare(a.name,b.name)|| (a.name<b.name?-1:a.name>b.name?1:0));
        for(const {name,h} of items){
          cancel();
          const p=join(prefix,name);
          if(h.kind==="directory"){
            if(queue.length<1024)queue.push({prefix:p,handle:h});
            else result.limited=true;
            continue;
          }
          if(live.has(p))continue;
          if(++examined>1024 || Date.now()-start>30000){result.limited=true;break;}
          if(examined%16===0){await yieldTask();cancel();}
          try{
            await this.allowed();cancel();
            await checkContained(root,h,p);cancel();
            const file=await h.getFile();cancel();
            if(!Number.isSafeInteger(file.size)||file.size<0){result.skipped++;continue;}
            if(file.size>perBoard){result.oversized++;continue;}
            if(bytesRead+file.size>readBudget){result.limited=true;break;}
            bytesRead+=file.size;
            const bytes=await file.arrayBuffer();cancel();
            if(bytes.byteLength!==file.size){result.skipped++;continue;}
            const scene=checkScene(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));
            if(scene.version!==1&&scene.version!==2){result.skipped++;continue;}
            const found=search.matches(scene.elements,needle,search.limit+1-result.matches.length);
            if(found.length){
              const revision=bytes.byteLength+":"+formatHash(await G.crypto.subtle.digest("SHA-256",bytes));
              cancel();
              for(const match of found)result.matches.push({...match,path:p,revision});
            }
            result.boards++;report();
            if(result.matches.length>search.limit){result.matches.pop();result.limited=true;break;}
          }catch(e){unavailable(e);}
        }
        if(result.limited)break;
      }
      cancel();await this.allowed();cancel();
      return result;
    }
    async read(p) {
      boardPath(p);
      // Chromium invalidates a File snapshot when another tab commits a save
      // between getFile() and arrayBuffer(). Refresh that snapshot once, only
      // for a read of the same authorized file. Never retry a write or a save
      // precondition, or join a stale revision to the new contents.
      const root=this.root();
      const snapshot=async previous=>{
        if(await this.allowed()!==root || this.root()!==root)
          throw fault("CONFLICT","The workspace changed while opening this board.");
        const {h}=await this.entry(p);
        if(previous && !await h.isSameEntry(previous))
          throw fault("CONFLICT","The board was replaced while opening it.");
        const file=await h.getFile();
        checkLimit(file.size);
        return {h,file};
      };
      const {h,file}=await snapshot();
      let bytes;
      try { bytes=await file.arrayBuffer(); }
      catch(e) {
        if(e.name!=="NotReadableError")throw e;
        bytes=await (await snapshot(h)).file.arrayBuffer();
      }
      if(this.root()!==root)throw fault("CONFLICT","The workspace changed while opening this board.");
      let scene; try {scene=JSON.parse(new TextDecoder().decode(bytes));} catch {throw fault("INVALID_SCENE","This board is not valid JSON. The original was not changed.");}
      checkScene(scene);
      return {scene,revision:bytes.byteLength+":"+formatHash(await G.crypto.subtle.digest("SHA-256",bytes))};
    }
    async changed(p,revision) {
      boardPath(p); await this.allowed();
      try { const {h}=await this.entry(p), f=await h.getFile();
        if (typeof revision!=="string" || !revision.startsWith(f.size+":")) return true;
        return (await sign(f))!==revision;
      } catch(e) {if (e.code==="NOT_FOUND"||e.name==="NotFoundError"||e.name==="TypeMismatchError") return true; throw e;}
    }
    async createFile(p,scene=blankScene()) {
      p=namedBoard(p); const blob=encode(scene); await this.allowed(true);
      return underLock(this.activeId,async()=>{const d=await this.folder(dir(p));await newFile(d,leaf(p),blob);return record(p,"file");});
    }
    async createFolder(p) {
      path(p); await this.allowed(true);
      return underLock(this.activeId,async()=>{
        const d=await this.folder(dir(p));
        if(await find(d,leaf(p)))throw existsError(leaf(p));
        await this.allowed(true);await checkContained(this.root(),d,dir(p));
        const created=await newDirectory(d,leaf(p),h=>checkContained(this.root(),h,p));
        return this.freshFolder(record(p,"directory"),created);
      });
    }
    // Create and duplicate both materialize a new folder. An external move
    // or deletion must not pass an old pin, style or manual rank to it.
    async clearFolderState(p) {
      const raw=await this.db.get("meta",explorerKey(this.activeId));
      if(!raw)return false;
      const state=unpackExplorer(raw);
      if(!hasFolderState(state,p))return false;
      mapFolders(state,p,null);
      await this.storeExplorer(state);
      return true;
    }
    // A new name may be inside a second workspace even if its source was
    // outside. Only clear that root's own stale preference at the verified
    // target, never an alias already remapped with both endpoints in scope.
    async freshAliases(handle,result,mapped=[]) {
      try{
        const skip=new Set([this.activeId,...mapped.map(a=>a.row.id)]);
        for(const row of await this.db.all("roots")){
          if(skip.has(row.id))continue;
          let relative;
          try{relative=await row.handle.resolve(handle);}catch{continue;}
          if(!relative?.length)continue;
          invalidate(row.id);
          await new Manager(this.db,row).clearFolderState(path(relative.join("/")));
        }
      }catch{result.explorerStale=true;}
    }
    async freshFolder(result,handle) {
      try{
        if(await this.clearFolderState(result.path))result.explorerChanged=true;
      }catch{result.explorerStale=true;}
      await this.freshAliases(handle,result);
      return result;
    }
    async save(p,scene,expectedRevision) {
      boardPath(p); const blob=encode(scene);
      if (typeof expectedRevision!=="string" || !/^\d+:[a-f\d]{64}$/.test(expectedRevision)) throw fault("CONFLICT","Open the current disk version before saving.");
      await this.allowed(true);
      return underLock(this.activeId,async()=>{
        let h;try {({h}=await this.entry(p));} catch(e) {if(e.code==="NOT_FOUND"||e.name==="NotFoundError") throw fault("CONFLICT","The original was removed or renamed. Save a separate copy."); throw e;}
        const current=async()=>{
          // Re-resolve by name too: an external app can replace a path rather than edit in place.
          const other=await find(await this.folder(dir(p)),leaf(p));
          if (!other || other.kind!=="file" || !(await h.isSameEntry(other))) throw fault("CONFLICT","The file was replaced on disk. Save a separate copy.");
          if ((await sign(await other.getFile()))!==expectedRevision) throw fault("CONFLICT","The file changed on disk. Your version was not written over it.");
        };
        await current();
        const revision=await sign(blob);
        if(revision!==expectedRevision) {
          await writeBlob(h,blob,current);
          if ((await sign(await h.getFile()))!==revision) throw fault("CONFLICT","A separate writer changed the file during save. Keep your version as a separate copy.");
        }
        return {revision};
      });
    }
    async recoveryFolder(p) {
      // Never recreate an absent parent, follow a moved handle or fall back
      // on a permission/containment error. A replacement file is not a folder.
      const parent=dir(p);
      try {return {parent,folder:await this.folder(parent)};}
      catch(e) {
        if(!parent||!["NotFoundError","TypeMismatchError"].includes(e.name))throw e;
        return {parent:"",folder:this.root()};
      }
    }
    // Called with the workspace lock held. Verify what can actually be reopened
    // by name, not just the stream or the handle used to stage the write.
    async writeRecovery(p,blob,fromMove=false) {
      const pdf=fromMove&&PDF.test(path(p));
      if(pdf){
        sizeLimit(blob.size);
        if(!/^%PDF-\d\.\d/.test(await blob.slice(0,10).text()))throw fault("INVALID_PDF","The saved copy has no PDF header.");
      }else boardPath(p);
      await this.allowed(true);
      const {parent,folder}=await this.recoveryFolder(p);
      const name=await availableName(folder,leaf(p),"recovered "+stamp(),pdf?PDF:BOARD);
      const target=path(join(parent,name)),revision=await sign(blob);
      const check=async handle=>{
        await this.allowed(true);
        if(!await folder.isSameEntry(await this.folder(parent)))throw fault("CONFLICT","The recovery folder changed.");
        await checkContained(this.root(),handle,target);
      };
      const handle=await newFile(folder,name,blob,check);
      await check(handle);
      const {h}=await this.inspectHandle(target);
      if(h.kind!=="file"||!await h.isSameEntry(handle)||await sign(await h.getFile())!==revision)
        throw fault("CONFLICT","The recovery file changed before it could be verified. Your draft was not cleared.");
      return {...record(target,"file"),revision};
    }
    async saveCopy(p,scene) {
      boardPath(p);this.root();const blob=encode(scene);
      return underLock(this.activeId,()=>this.writeRecovery(p,blob));
    }
    async snapshot(h,mode=null) {
      // Generic move, duplicate and trash remain board-only. A specifically
      // confirmed folder move uses rename-strength containment and verification
      // but NEVER its broad permission to preserve hidden or arbitrary files.
      const strict=!!mode,renameTree=mode==="rename",folderMove=mode?.kind==="folder";
      const signature=strict?renameSignature:sign;
      const resolved=strict?await this.root().resolve(h):null;
      if(strict&&!resolved)throw fault("PERMISSION","The selected item is outside this workspace.");
      const tree=[];
      let bytes=0;
      const scan=async(entry,rel,depth)=>{
        if(depth>100) throw fault("TOO_DEEP","This folder is nested too deeply to move safely.");
        if(strict && tree.length>=25000)throw fault("TOO_LARGE","Use your file manager for folders containing more than 25,000 entries.");
        await checkContained(this.root(),entry,strict?join(resolved.join("/"),rel).replace(/\/$/,""):undefined);
        if(folderMove&&rel){path(join(mode.from,rel));path(join(mode.to,rel));}
        if (entry.kind==="file") {
          const f=await entry.getFile();
          if(folderMove){
            if(PDF.test(rel)){
              sizeLimit(f.size);
              if(!/^%PDF-\d\.\d/.test(await f.slice(0,10).text()))
                throw fault("INVALID_PDF","A file named .pdf has no PDF header. Move this folder in your system file manager.");
            }else checkLimit(f.size);
            if((bytes+=f.size)>512*1024*1024)
              throw fault("TOO_LARGE","Use your system file manager for folders larger than 512 MiB.");
          }
          tree.push({rel,kind:"file",h:entry,size:f.size,revision:await signature(f)});return;
        }
        tree.push({rel,kind:"directory",h:entry});
        for await(const [name,child] of entry.entries()) {
          if(folderMove&&(name.startsWith(".")||!["file","directory"].includes(child.kind)||
              child.kind==="file"&&!BOARD.test(name)&&!PDF.test(name)))
            throw fault("MIXED_FOLDER","Only folders of whiteboards and PDFs can move here. Use your system file manager for hidden or other files.");
          if (!renameTree&&!folderMove && (name.startsWith(".") || (child.kind==="file"&&!BOARD.test(name)))) throw fault("MIXED_FOLDER","This folder contains hidden or non-board files. Manage it in your system file manager instead.");
          // A directory rename preserves its existing children, including dotfiles
          // such as .DS_Store. Hidden paths still cannot be individually selected
          // through the RPC, and cannot point to another entry or escape the root.
          if(renameTree&&name.startsWith(".")){
            if(!/^\.+$/.test(name))part(name.replace(/^\.+/,""));
            else throw fault("INVALID_PATH","This folder contains a reserved filename.");
          }else part(name);
          await scan(child,join(rel,name),depth+1);
        }
      };
      await scan(h,"",0);return tree;
    }
    async verify(h,original,mode=null) {
      const now=await this.snapshot(h,mode),expected=new Map(original.map(e=>[e.rel,e]));
      if (now.length!==expected.size || now.some(e=>{const was=expected.get(e.rel);return !was||was.kind!==e.kind||e.revision!==was.revision;})) {
        throw fault("CONFLICT","The folder changed during the operation. Both copies were left in place.");
      }
    }
    // Hold at most one current file per workspace across the unlink gap. A
    // File or File.slice can itself become unreadable if its path changes;
    // detach bounded chunks, commit and hash the *stored* blob before removal.
    // A crash leaves a separately recoverable record, never a replayed write.
    async ownsMoveSlot(saved) {
      return !!(saved&&saved.workspaceId===this.activeId&&saved.root&&await this.root().isSameEntry(saved.root));
    }
    async stageMoveFile(file,e,from) {
      if(file.size!==e.size)throw fault("CONFLICT","The copy changed during the move.");
      checkLimit(file.size);
      const chunks=[],step=4*1024*1024;
      for(let i=0;i<file.size;i+=step)chunks.push(new Blob([await file.slice(i,i+step).arrayBuffer()]));
      const key=moveSlot(this.activeId),token="move:"+uuid(),p=path(join(from,e.rel));
      const blob=new Blob(chunks);
      if(await renameSignature(blob)!==e.revision)throw fault("CONFLICT","The copy changed during the move.");
      await this.db.put("meta",key,{workspaceId:this.activeId,root:this.root(),blob,token,path:p,revision:e.revision,time:iso()});
      const saved=await this.db.get("meta",key);
      if(saved?.token!==token||!await this.ownsMoveSlot(saved)||saved.path!==p||saved.revision!==e.revision||
         !(saved.blob instanceof Blob)||await renameSignature(saved.blob)!==e.revision){
        if(saved?.token===token)await this.db.del("meta",key);
        throw fault("STORAGE","Could not verify the recovery copy. The original has not been removed.");
      }
      return {key,blob,rel:e.rel,atRisk:false};
    }
    async transfer(src, srcParent, dstParent, dstName, removeSource, initial,mode=null) {
      const strict=!!mode,signature=strict?renameSignature:sign;
      if (await find(dstParent,dstName)) throw existsError(dstName);
      const snap=initial||await this.snapshot(src,mode);
      const sourceDir=strict?await this.root().resolve(srcParent):null;
      const destinationDir=strict?await this.root().resolve(dstParent):null;
      if(strict&&(!sourceDir||!destinationDir))throw fault("PERMISSION","A folder moved outside the workspace.");
      if(mode?.kind==="folder"){
        await checkContained(this.root(),src,mode.from);
        await checkContained(this.root(),srcParent,dir(mode.from));
        await checkContained(this.root(),dstParent,dir(mode.to));
      }
      const expected=(dir,base,relative)=>[...dir,base,...(relative?relative.split("/"):[])].join("/");
      const targetCheck=async(entry,e)=>{
        if(!strict)return;
        await this.allowed(true);
        await checkContained(this.root(),entry,expected(destinationDir,dstName,e.rel));
      };
      const copied=new Map(), originals=new Map(snap.map(e=>[e.rel,e.h])), removed=[]; let dst,rescue;
      try {
        for (const e of snap) {
          const parent=e.rel ? copied.get(dir(e.rel)) : dstParent, name=e.rel ? leaf(e.rel):dstName;
          if (await find(parent,name)) throw existsError(name);
          if(strict){
            await this.allowed(true);
            await checkContained(this.root(),e.h,expected(sourceDir,src.name,e.rel));
            await checkContained(this.root(),parent,e.rel?expected(destinationDir,dstName,dir(e.rel)):destinationDir.join("/"));
          }
          if(e.kind==="file") {
            const file=await e.h.getFile();
            if(await signature(file)!==e.revision)throw fault("CONFLICT","Source changed during copy.");
            const n=await newFile(parent,name,file,strict?handle=>targetCheck(handle,e):undefined);copied.set(e.rel,n);if(!e.rel)dst=n;
          } else {
            const n=await newDirectory(parent,name,h=>strict?targetCheck(h,e):checkContained(this.root(),h));
            copied.set(e.rel,n);if(!e.rel)dst=n;
          }
        }
        await this.verify(dst,snap,mode);
        if(!removeSource)return dst;
        await this.verify(src,snap,mode);
        // Never recursively unlink a live tree. Unexpected new entries survive; a partial move
        // is recoverable because a full, hash-verified destination already exists.
        const files=snap.filter(e=>e.kind==="file"),dirs=snap.filter(e=>e.kind==="directory").reverse();
        for (const e of [...files,...dirs]) {
          const owner=e.rel?originals.get(dir(e.rel)):srcParent;
          const name=e.rel?leaf(e.rel):src.name;
          const backup=copied.get(e.rel);
          const checkDestination=async()=>{
            const destination=await find(e.rel?copied.get(dir(e.rel)):dstParent,e.rel?leaf(e.rel):dstName);
            if(!destination||destination.kind!==e.kind||!await destination.isSameEntry(backup))
              throw fault("CONFLICT","The destination changed during the move.");
            await targetCheck(destination,e);
          };
          if(mode?.kind==="folder"&&e.kind==="file"){
            await checkDestination();
            rescue=await this.stageMoveFile(await backup.getFile(),e,mode.from);
          }
          await checkDestination();
          if(strict){
            await this.allowed(true);
            await checkContained(this.root(),owner,e.rel?expected(sourceDir,src.name,dir(e.rel)):sourceDir.join("/"));
            await checkContained(this.root(),e.h,expected(sourceDir,src.name,e.rel));
          }
          if(e.kind==="file"&&await signature(await backup.getFile())!==e.revision)
            throw fault("CONFLICT","Destination changed during move. No further entries were removed.");
          // Resolve by name and verify the source LAST. A desktop editor can
          // replace it during any backup read or containment check. Chrome
          // has no atomic compare-and-unlink or lock against external writers.
          const current=await find(owner,name);
          if(!current||current.kind!==e.kind||!await current.isSameEntry(e.h)||
             e.kind==="file"&&await signature(await current.getFile())!==e.revision)
            throw fault("CONFLICT","Source changed during move. No further entries were removed.");
          // A rejected filesystem promise need not prove the entry still
          // exists. Preserve recovery even if the removal outcome is unclear.
          if(rescue)rescue.atRisk=true;
          await owner.removeEntry(name,{recursive:false});removed.push(e);
          if(rescue){
            await checkDestination();
            if(await signature(await backup.getFile())!==e.revision)
              throw fault("CONFLICT","Destination changed during removal.");
            await this.db.del("meta",rescue.key);
            rescue=null;
          }
        }
        return dst;
      } catch(e) {
        if(dst) {
          const original=translate(e);
          let rolledBack=0, skipped=0;
          if(removed.length&&src.kind==="directory"){
            // Reverse only confirmed removals. Never replace newly created source files
            // or write into a source folder whose identity changed outside the app.
            try {
              const rootNow=await find(srcParent,src.name);
              if(!rootNow||!(await src.isSameEntry(rootNow)))throw fault("CONFLICT","Source location changed.");
              const rollbackCheck=async(handle,rel)=>{
                if(!strict)return;
                await this.allowed(true);
                await checkContained(this.root(),handle,expected(sourceDir,src.name,rel));
              };
              await rollbackCheck(rootNow,"");
              const rebuilt=new Map([["",rootNow]]);
              const removedDirs=new Set(removed.filter(e=>e.kind==="directory").map(e=>e.rel));
              for(const e of snap.filter(e=>e.rel&&e.kind==="directory")){
                const parent=rebuilt.get(dir(e.rel));
                if(!parent){skipped++;continue;}
                const name=leaf(e.rel),current=await find(parent,name);
                if(removedDirs.has(e.rel)){
                  if(current){skipped++;continue;}
                  await rollbackCheck(parent,dir(e.rel));
                  const restored=await newDirectory(parent,name,h=>rollbackCheck(h,e.rel));
                  rebuilt.set(e.rel,restored);rolledBack++;
                }else if(current&&await current.isSameEntry(e.h)){rebuilt.set(e.rel,current);}
              }
              for(const e of removed.filter(e=>e.kind==="file").reverse()){
                const parent=rebuilt.get(dir(e.rel)),name=leaf(e.rel),backup=copied.get(e.rel);
                if(!parent||!backup||await find(parent,name)){skipped++;continue;}
                const staged=rescue?.rel===e.rel;
                if(!staged)await targetCheck(backup,e);
                const blob=staged?rescue.blob:await backup.getFile();
                if(await signature(blob)!==e.revision){skipped++;continue;}
                await rollbackCheck(parent,dir(e.rel));
                const restored=await newFile(parent,name,blob,strict?h=>rollbackCheck(h,e.rel):undefined);
                if(staged){
                  await rollbackCheck(restored,e.rel);
                  const current=await find(parent,name);
                  if(!current||current.kind!=="file"||!await current.isSameEntry(restored)||
                     await signature(await current.getFile())!==e.revision){skipped++;continue;}
                  rescue.atRisk=false;
                }
                rolledBack++;
              }
            }catch{skipped++;}
          }
          if(rescue&&!rescue.atRisk){
            try{await this.db.del("meta",rescue.key);rescue=null;}catch{ /* keep the verified recovery available */ }
          }
          const note=removed.length?(skipped?" Unchanged items were restored where possible; check both folders.":" Removed source entries were restored without overwriting changes."):"";
          const hint=rescue?moveRecoveryHint+" ":"";
          throw fault(original.code,hint+original.message+note+" Check the destination before retrying.",{partial:true,destinationName:dstName,rolledBack,skipped});
        }
        throw e;
      }
    }
    // The mutation lock covers the registry and rolling drafts. Compare
    // component paths relative to a common root; an overlapping workspace
    // can have a checkpoint for either end of this move under a different ID.
    async guardDrafts(source,...paths) {
      const root=this.root(),selected=paths.map(p=>p.normalize("NFC")),aliases=[];
      const within=(p,base)=>p===base||p.startsWith(base+"/");
      const draftPaths=async id=>this.db.draftPaths?this.db.draftPaths(id):
        (await this.db.prefix("drafts",[id])).map(row=>row.path);
      const check=async(row,localPrefix="",draftPrefix="")=>{
        const targets=selected.map(p=>join(localPrefix,p).normalize("NFC"));
        for(const name of await draftPaths(row.id)){
          const p=join(draftPrefix,name).normalize("NFC");
          if(targets.some(target=>within(p,target)))
            throw fault("BUSY","Save outstanding edits in the other tab or use Workspace options → Recover a previous canvas before moving, renaming or trashing this item.");
        }
        if(row.id===this.activeId||source.kind!=="directory"||paths.length!==2)return;
        if(draftPrefix&&paths.some(p=>!p.startsWith(draftPrefix+"/")))return;
        // For cosmetics require exact spellings, not just NFC-equivalence.
        // The target will be resolved separately after a successful move.
        try{
          const [from,to]=paths.map(p=>path(draftPrefix?p.slice(draftPrefix.length+1):join(localPrefix,p)));
          if((await row.handle.resolve(source))?.join("/")===from)aliases.push({row,from,to});
        }catch{ /* optional alias is not proven */ }
      };
      await check(this.row);
      for(const row of await this.db.all("roots")){
        const {id,handle}=row;
        if(id===this.activeId)continue;
        if(source.kind==="directory"&&await source.resolve(handle)!==null)
          throw fault("BUSY","This folder is or contains another workspace. Move its contents from that workspace instead.");
        const nested=await root.resolve(handle);
        if(nested!==null){
          const prefix=nested.join("/"),normalized=prefix.normalize("NFC");
          if(!prefix||selected.some(p=>within(p,normalized)||within(normalized,p)))await check(row,"",prefix);
        }else{
          let enclosing;
          try{enclosing=await handle.resolve(root);}
          catch{
            // A disconnected, non-nested root cannot itself be moved here.
            // Without a checkpoint there's no reason to block other folders.
            if((await draftPaths(id)).length)
              throw fault("BUSY","Reconnect your other workspace to check its unsaved edits before moving this item.");
            continue;
          }
          if(enclosing!==null)await check(row,enclosing.join("/"));
        }
      }
      return aliases;
    }
    async reorder(p,destDir,destName,move,duplicate,expectedKind) {
      path(p);path(destDir,true);if(destName!==undefined)part(destName);await this.allowed(true);
      return underLock(this.activeId,async()=>{
        const {h,parent}=await this.entry(p),to=await this.folder(destDir);
        if(expectedKind&&h.kind!==expectedKind)throw fault("CONFLICT","The item changed. Refresh files and try again.");
        // Resolve handles, not only textual path: covers case-insensitive volumes.
        if (h.kind==="directory" && typeof h.resolve==="function" && await h.resolve(to)!==null) throw fault("INVALID_PATH","A folder cannot be moved or copied into itself.");
        let name=destName || h.name;
        if(h.kind==="file" && !BOARD.test(name)) name=part(name+".excalidraw");
        if(!duplicate && join(destDir,name)===p)return record(p,h.kind);
        if(duplicate && await find(to,name))name=await availableName(to,name,"copy");
        const target=path(join(destDir,name));
        const aliases=move?await this.guardDrafts(h,p,target):null;
        const moved=await this.transfer(h,parent,to,name,move);
        const result=record(target,h.kind);
        if(move)return this.remapAfter(p,result,{aliases,moved});
        return h.kind==="directory"?this.freshFolder(result,moved):result;
      });
    }
    rename(p,name){part(name);return this.reorder(p,dir(p),name,true,false);}
    async renameEntry(p,input,expectedKind) {
      path(p);part(input);await this.allowed(true);
      return underLock(this.activeId,async()=>{
        const {h,parent}=await this.inspectHandle(p),old=h.name;
        if(expectedKind&&expectedKind!==h.kind)throw fault("CONFLICT","The item changed. Refresh files and try again.");
        let name=input;
        if(h.kind==="file"){
          const suffix=old.match(/\.[^.]+$/)?.[0]||"";
          if(BOARD.test(old)&&!BOARD.test(name))name+=suffix;
          // A dotted version number in a PDF title is still part of its stem.
          else if(suffix&&(!name.includes(".")||(PDF.test(old)&&/\.\d+$/.test(name))))name+=suffix;
        }
        part(name);path(join(dir(p),name));
        const result=attachmentRecord(join(dir(p),name),h.kind);
        if(name===old)return result;
        const collision=await find(parent,name);
        if(collision && !await collision.isSameEntry(h))throw existsError(name);
        const aliases=await this.guardDrafts(h,p,result.path);
        if(!collision){
          const moved=await this.transfer(h,parent,parent,name,true,null,"rename");
          return this.remapAfter(p,result,{aliases,moved});
        }
        // A case-insensitive volume aliases the two spellings. Take a verified
        // temporary copy first; do not call native move(), which can replace a
        // separately created destination. Recoverable visible name on interruption.
        const staging=part("Rename recovery "+uuid()+(h.kind==="file"?(old.match(/\.[^.]+$/)?.[0]||""):""));
        const temp=await this.transfer(h,parent,parent,staging,true,null,"rename");
        let moved;
        try{moved=await this.transfer(temp,parent,parent,name,true,null,"rename");}
        catch(e){
          const err=translate(e);
          try{
            if(!await find(parent,old))await this.transfer(temp,parent,parent,old,true,null,"rename");
            else throw fault("EXISTS","Original name is now occupied.");
          }catch{
            throw fault(err.code,"Rename stopped. A verified copy was kept as “"+staging+"”. Inspect both names before retrying.",{partial:true,destinationName:staging});
          }
          throw fault(err.code,err.message+" The original name was restored.");
        }
        return this.remapAfter(p,result,{aliases,moved});
      });
    }
    // Private extension storage only; preserve a divergent native drawing before
    // resuming the authoritative workspace file. An on-disk copy is created only
    // when the user chooses Recover. Metadata and bytes live in separate keys.
    async archiveCanvas(p,scene,reason) {
      boardPath(p);this.root();const blob=encode(scene),revision=await sign(blob),token=revision.split(":")[1];
      const base=["resume-backup",this.activeId,token],idx=["resume-index",this.activeId,token];
      return underLock("draft:resume:"+this.activeId,async()=>{
        const prev=await this.db.get("meta",idx);
        if(prev){
          const old=await this.db.get("meta",base);
          if(old instanceof Blob && old.size===blob.size && prev.revision===revision && await sign(old)===revision)return {token};
        }
        await this.db.put("meta",base,blob);
        const stored=await this.db.get("meta",base);
        if(!(stored instanceof Blob)||await sign(stored)!==revision)throw fault("STORAGE","Could not verify the recovery copy; the current canvas was kept.");
        await this.db.put("meta",idx,{token,path:p,reason:reason==="draft"?"Unsaved edits":"Previous canvas",time:iso(),revision});
        return {token};
      });
    }
    async listCanvasBackups(actor,live=async()=>false){
      this.root();
      const items=await this.db.prefix("meta",["resume-index",this.activeId]);
      const move=await this.db.get("meta",moveSlot(this.activeId));
      if(await this.ownsMoveSlot(move))items.push({token:move.token,path:move.path,reason:"Interrupted move",time:move.time});
      // A delayed checkpoint can arrive *after* a move or external rename.
      // Include it even when the old path no longer exists. No scene bytes
      // or other tabs' actor IDs cross the wire with this list.
      for(const r of await this.db.prefix("drafts",[this.activeId])){
        if(r.actor!==actor&&await live(r.actor))continue;
        items.push({token:"draft:"+r.token,path:r.path,reason:"Unsaved draft",time:r.modifiedAt,baseRevision:r.revision});
      }
      return items.sort((a,b)=>b.time.localeCompare(a.time));
    }
    async recoverCanvas(token,actor,live=async()=>false) {
      this.root();
      if(typeof token==="string"&&/^move:[a-f0-9-]{36}$/.test(token)){
        return underLock(this.activeId,async()=>{
          const key=moveSlot(this.activeId),saved=await this.db.get("meta",key);
          if(saved?.token!==token||!await this.ownsMoveSlot(saved))throw fault("BUSY","This recovery changed. Recheck the recovery list.");
          if(!(saved.blob instanceof Blob)||await renameSignature(saved.blob)!==saved.revision)
            throw fault("STORAGE","The recovery copy could not be verified. Nothing was written.");
          const result=await this.writeRecovery(leaf(path(saved.path)),saved.blob,true);
          try{await this.db.del("meta",key);}
          catch{throw fault("STORAGE","Saved "+result.name+" in the workspace root. The recovery record could not be cleared. Check the file before retrying.");}
          return result;
        });
      }
      if(typeof token==="string"&&/^draft:[a-f0-9-]{36}$/.test(token)){
        return underLock(this.activeId,async()=>{
          const rows=await this.db.prefix("drafts",[this.activeId]);
          const r=rows.find(row=>"draft:"+row.token===token);
          if(!r||r.actor!==actor&&await live(r.actor))throw fault("BUSY","The draft changed or is open in another tab. Recheck the recovery list.");
          checkScene(JSON.parse(await r.blob.text()));
          const entry=await this.writeRecovery(leaf(r.path),r.blob);
          // The same lock protects keepDraft/clearDraft; never consume a
          // newer checkpoint if the selection was stale.
          await this.db.del("drafts",[...this.draftPrefix(r.path),r.actor]);
          return entry;
        });
      }
      if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))throw fault("INVALID_PATH","Invalid recovery item.");
      return underLock("draft:resume:"+this.activeId,async()=>{
        const base=["resume-backup",this.activeId,token],idx=["resume-index",this.activeId,token];
        const [m,b]=await Promise.all([this.db.get("meta",idx),this.db.get("meta",base)]);
        if(!m||!b||await sign(b)!==m.revision)throw fault("STORAGE","The recovery copy could not be verified. Nothing was written.");
        const entry=await this.saveCopy(leaf(m.path),JSON.parse(await b.text()));
        if((await this.read(entry.path)).revision!==m.revision)throw fault("CONFLICT","The new recovery file changed. The archived copy is still available.");
        await this.db.del("meta",idx);await this.db.del("meta",base);
        return entry;
      });
    }
    move(p,destDir,expectedKind){return this.reorder(p,destDir,undefined,true,false,expectedKind);}
    async moveFolder(p,destDir,placement=null) {
      path(p);path(destDir,true);await this.allowed(true);
      return underLock(this.activeId,async()=>{
        if(await this.db.get("meta",moveSlot(this.activeId)))throw fault("BUSY",moveRecoveryHint);
        const {h,parent}=await this.inspectHandle(p),to=await this.folder(destDir);
        if(h.kind!=="directory")throw fault("WRONG_KIND","Select a folder to move.");
        if(typeof h.resolve!=="function"||await h.resolve(to)!==null)
          throw fault("INVALID_PATH","A folder cannot be moved into itself.");
        if(await parent.isSameEntry(to))throw fault("INVALID_PATH","That folder is already here.");
        const target=path(join(destDir,h.name));
        if(await find(to,h.name))throw existsError(h.name);
        const aliases=await this.guardDrafts(h,p,target);
        let order=null;
        if(placement!==null){
          const state=unpackExplorer(await this.db.get("meta",explorerKey(this.activeId)));
          order=await this.checkOrder(state,destDir,placement,h.name);
          mapFolders(state,p,target);
          state.orders.set(destDir,order);
          packExplorer(state); // refuse an impossible placement before touching disk
        }
        const moved=await this.transfer(h,parent,to,h.name,true,null,{kind:"folder",from:p,to:target});
        return this.remapAfter(p,record(target,"directory"),{order,aliases,moved});
      });
    }
    duplicate(p,destDir=dir(p)){return this.reorder(p,destDir,undefined,false,true);}
    async recycleRoot() {
      const root=this.root();let h=await find(root,TRASH);
      if(!h) {
        h=await root.getDirectoryHandle(TRASH,{create:true});
        await newFile(h,MARK,new Blob([JSON.stringify({format:"excalidraw-revamped/trash",version:1})]));
      }
      if(h.kind!=="directory")throw fault("EXISTS","The recovery-folder name is already in use.");
      const marker=await find(h,MARK);
      if(!marker||marker.kind!=="file")throw fault("EXISTS","An unrelated folder already uses the recovery-folder name.");
      const f=await marker.getFile();
      if(f.size>1024) throw fault("EXISTS","The recovery folder could not be verified.");
      let parsed;try{parsed=JSON.parse(await f.text());}catch{}
      if(parsed?.format!=="excalidraw-revamped/trash"||parsed.version!==1)throw fault("EXISTS","The recovery folder could not be verified.");
      return h;
    }
    async remove(p,expectedKind) {
      path(p);await this.allowed(true);
      return underLock(this.activeId,async()=>{
        const {h,parent}=await this.entry(p);
        if(expectedKind&&h.kind!==expectedKind)throw fault("CONFLICT","The item changed. Refresh files and try again.");
        await this.guardDrafts(h,p);
        const initial=await this.snapshot(h);
        const vault=await this.recycleRoot(), token=uuid();
        const bin=await vault.getDirectoryHandle(token,{create:true});
        const r={token,workspaceId:this.activeId,originalPath:p,path:p,kind:h.kind,recoveryPath:TRASH+"/"+token+"/"+h.name,removedAt:iso(),state:"pending"};
        await this.db.put("trash",token,r);
        // Write a manifest next to the copy; projects stay recoverable after uninstall.
        await newFile(bin,".recovery.json",new Blob([JSON.stringify({originalPath:p,removedAt:r.removedAt,kind:r.kind},null,2)]));
        await this.transfer(h,parent,bin,h.name,true,initial);
        r.state="removed";await this.db.put("trash",token,r);
        return this.remapAfter(p,r,{trash:token});
      });
    }
    async listTrash(){return (await this.db.all("trash")).filter(r=>r.workspaceId===this.activeId && r.state!=="restored").sort((a,b)=>b.removedAt.localeCompare(a.removedAt));}
    async restore(token) {
      if(typeof token!=="string"||token.length>100)throw fault("INVALID_PATH","Invalid restore token.");
      await this.allowed(true);
      return underLock(this.activeId,async()=>{
        const r=await this.db.get("trash",token);
        if(!r||r.workspaceId!==this.activeId||r.state!=="removed")throw fault("NOT_FOUND","This recovery item is not available.");
        const base=leaf(path(r.originalPath)), {parent,folder}=await this.recoveryFolder(r.originalPath);
        const bin=await (await this.recycleRoot()).getDirectoryHandle(token),h=await find(bin,base);
        if(!h||h.kind!==r.kind)throw fault("NOT_FOUND","The recovery copy is missing.");
        const name=await find(folder,base)?await availableName(folder,base,"restored"):base;
        const target=path(join(parent,name));
        const copy=await this.transfer(h,bin,folder,name,false); // verified copy, backup remains on disk
        await checkContained(this.root(),copy,target);
        if(!await copy.isSameEntry((await this.entry(target)).h))throw fault("CONFLICT","The restored file moved. The backup is still available.");
        await this.db.put("trash",token,{...r,state:"restored"});
        return this.remapAfter(r.originalPath,record(target,h.kind),{restore:token,moved:copy});
      });
    }
    draftPrefix(p) { boardPath(p);this.root();return [this.activeId,p]; }
    async keepDraft(p,scene,revision,actor) {
      // Fully local; a revoked disk permission must not prevent saving a recovery draft.
      const prefix=this.draftPrefix(p),blob=encode(scene);
      if(typeof revision!=="string"||!/^\d+:[a-f\d]{64}$/.test(revision))throw fault("CONFLICT","A recovery draft needs the board revision it was based on.");
      const r={workspaceId:this.activeId,path:p,actor,token:uuid(),modifiedAt:iso(),revision,blob};
      await underLock(this.activeId,()=>this.db.put("drafts",[...prefix,actor],r),false);
      return {token:r.token,modifiedAt:r.modifiedAt};
    }
    async draftRecords(p) {return this.db.prefix("drafts",this.draftPrefix(p));}
    async getDraft(p,actor,live=async()=>false) {
      const rows=await this.draftRecords(p),own=rows.find(x=>x.actor===actor);
      let chosen=own;
      if(!chosen)for(const r of rows.sort((a,b)=>b.modifiedAt.localeCompare(a.modifiedAt))) {
        if(!await live(r.actor)){chosen=r;break;}
      }
      if(!chosen)return null;
      const v=JSON.parse(await chosen.blob.text());
      return {scene:checkScene(v),revision:chosen.revision,modifiedAt:chosen.modifiedAt,token:chosen.token,own:chosen.actor===actor};
    }
    async clearDraft(p,token,actor,live=async()=>false) {
      if(token!=null&&(typeof token!=="string"||token.length>100))throw fault("INVALID_PATH","Invalid recovery token.");
      const prefix=this.draftPrefix(p);
      return underLock(this.activeId,async()=>{
        const rows=await this.draftRecords(p);
        const r=token?rows.find(x=>x.token===token):rows.find(x=>x.actor===actor);
        if(!r || (r.actor!==actor && await live(r.actor)))return false;
        await this.db.del("drafts",[...prefix,r.actor]);return true;
      },false);
    }
    // Crop references are local capabilities, not scene data. A path alone
    // or a pasted matching image is insufficient to identify the source.
    async setCropSource(board,data) {
      const r=checkedCrop(board,data);
      await this.allowed();
      return underLock(this.activeId,async()=>{
        const key=[cropNamespace,this.activeId,r.id,r.fileId];
        if(await this.db.get("meta",key))throw fault("EXISTS","This crop already has a source.");
        await this.db.put("meta",key,r);
        return true;
      },false);
    }
    async getCropSource(board,id,fileId,imageHash) {
      boardPath(board);
      if(!cropIds(id,fileId)||!digestOK(imageHash))return null;
      await this.allowed();
      return underLock(this.activeId,async()=>{
        const r=await this.db.get("meta",[cropNamespace,this.activeId,id,fileId]);
        if(!r||r.trashed||r.board!==board||r.id!==id||r.fileId!==fileId||r.imageHash!==imageHash)return null;
        const {pdf,pdfHash,page,rotation,zoom,box}=checkedCrop(board,r);
        return {pdf,pdfHash,page,rotation,zoom,box};
      },false);
    }
    // Run only after a successful verified move, while holding its lock.
    // Never report a failed disk move for a subsequent metadata failure.
    async remapCropSources(from,result,{trash,restore}={}) {
      const within=p=>p===from||p.startsWith(from+"/");
      const move=p=>within(p)?result.path+p.slice(from.length):p;
      try{
        for(const row of await this.db.prefix("meta",[cropNamespace,this.activeId])){
          const next={...row};
          // A reused name must not inherit a trashed board's links, even
          // when the replacement is a copy with identical image IDs.
          if(trash){
            if(row.trashed||!within(row.board))continue;
            next.trashed=trash;
          }else if(restore){
            if(row.trashed!==restore||!within(row.board))continue;
            delete next.trashed;
            next.board=move(row.board);
          }else{
            if(!row.trashed)next.board=move(row.board);
            next.pdf=move(row.pdf);
            if(next.board===row.board&&next.pdf===row.pdf)continue;
          }
          await this.db.put("meta",[cropNamespace,this.activeId,row.id,row.fileId],next);
        }
      }catch{result.cropLinksStale=true;}
      return result;
    }
    metaKey(key) {
      if(!this.activeId)throw fault("NO_WORKSPACE","Choose a workspace folder first.");
      if(typeof key!=="string" || !key || key.length>180)throw fault("INVALID_PATH","Invalid workspace setting name.");return ["workspace",this.activeId,key];
    }
    async getMeta(k,fallback=null){const value=await this.db.get("meta",this.metaKey(k));return value===undefined?fallback:value;}
    async setMeta(k,v){const text=JSON.stringify(v);if(typeof text!=="string"||text.length>500000)throw fault("TOO_LARGE","Workspace settings are too large.");await this.db.put("meta",this.metaKey(k),v);return true;}
  }
  Object.defineProperty(G,"RevWorkspaceCore",{value:Object.freeze({Manager,Database,translate,fault,blankScene,TRASH,MAX_BOARD_BYTES,MAX_ATTACHMENT_BYTES}),configurable:true});
})();
