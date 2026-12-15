/* Isolated top-world controller. No File or binary payload is accepted here. */
(() => {
  "use strict";
  const AUTH="revamped-private-drop-v1",KIND="excalidraw-revamped:private-drop-v1";
  const local=()=>window===top&&location.href==="https://excalidraw.com/";
  if(!local())return;
  const valid=t=>typeof t==="string"&&/^[a-f0-9]{64}$/.test(t);
  function mount(container,{permit,onDone,onError,dark=false}={}){
    const url=new URL(chrome.runtime.getURL("workspace-drop.html")),origin=url.protocol+"//"+url.host;
    const frame=document.createElement("iframe");
    frame.title="Private file drop";
    frame.setAttribute("sandbox","allow-scripts allow-same-origin");
    frame.setAttribute("referrerpolicy","no-referrer");
    let closed=false,loaded=false,ready=false,port=null,current=null,revision=0,job=null,focus=false;
    let darkMode=dark===true;
    const live=()=>!closed&&local()&&frame.isConnected&&frame.parentElement===container;
    const post=(type,fields={})=>port?.postMessage({type,...fields});
    const auth=(op,fields={})=>chrome.runtime.sendMessage({type:AUTH,op,...fields});
    const ok=()=>current && !!permit?.(current.id,current.dir) && live();
    const report=e=>onError?.(String(e?.message||e||"Private file drop is unavailable.").slice(0,230));
    const trailer=setTimeout(()=>{if(!ready){report("Private file drop could not be opened. Toggle the explorer to retry.");close();}},20000);
    function revoke(){
      if(job?.grant)void auth("revoke",{token:job.grant}).catch(()=>{});
      job=null;
    }
    function close(){
      if(closed)return;closed=true;clearTimeout(trailer);
      revoke();try{post("close");}catch{}port?.close();frame.remove();
    }
    function show(){
      if(ready&&live())post("scope",current?{label:current.label,revision}:{});
    }
    function deny(j,reason){
      if(j!==job)return;
      post("deny",{id:j.id,reason});revoke();
    }
    function count(n){return Number.isSafeInteger(n)&&n>=0&&n<=65536?n:0;}
    async function receive(m){
      if(!live())return;
      if(m?.type==="ready"&&!ready){
        ready=true;clearTimeout(trailer);post("theme",{dark:darkMode});show();if(focus){post("focus");focus=false;}return;
      }
      if(!ready||!Number.isSafeInteger(m?.id)||m.id<=0)return;
      if(m.type==="complete"){
        if(m.id!==job?.id){
          // The iframe may itself reject a native file/folder-only drop before asking.
          if(!job)onDone?.({imported:0,failed:count(m.failed),skipped:count(m.skipped),error:String(m.error||"").slice(0,220)});
          return;
        }
        const done={imported:count(m.imported),failed:count(m.failed),skipped:count(m.skipped),error:String(m.error||"").slice(0,220)};
        revoke();onDone?.(done);return;
      }
      if(m.type==="begin"){
        if(job||revision!==m.revision||!ok()||!Number.isSafeInteger(m.count)||m.count<1||m.count>32){
          post("deny",{id:m.id,reason:"Select the destination folder and finish any open action before dropping files."});return;
        }
        const j={id:m.id,rev:revision,scope:current,count:m.count};job=j;
        try{
          const a=await auth("hello");
          if(j!==job)return;
          if(!ok()||j.rev!==revision||!a?.ok||!valid(a.token))return deny(j,"Private file drop is no longer authorized.");
          j.proof=a.token;post("prove",{id:j.id,token:j.proof});
        }catch(e){deny(j,"Private file drop could not start. Try again.");}
      }else if(m.type==="proven"&&m.id===job?.id&&job.proof&&!job.grant&&!job.pending){
        const j=job;j.pending=true;
        if(!ok()||j.rev!==revision)return deny(j,"The destination changed. No files were copied.");
        try{
          const a=await auth("batch",{token:j.proof,id:j.scope.id,dir:j.scope.dir,count:j.count});
          if(j!==job||!live()){
            if(a?.ok&&valid(a.token))void auth("revoke",{token:a.token}).catch(()=>{});
            return;
          }
          if(!a?.ok||!valid(a.token))return deny(j,"The private file drop was not authorized.");
          j.grant=a.token;
          if(j.rev!==revision||!ok())return deny(j,"The destination changed. No files were copied.");
          post("permit",{id:j.id,ticket:j.grant});
        }catch(e){deny(j,"The private file drop could not be authorized.");}
      }
    }
    frame.addEventListener("load",async()=>{
      if(!live())return;
      if(loaded){report("Private file drop navigated away. Toggle the explorer to retry.");close();return;}
      loaded=true;
      try{
        const a=await auth("hello");if(!live())return;if(!a?.ok||!valid(a.token))throw Error("Private file drop could not be authenticated.");
        const c=new MessageChannel();port=c.port1;port.onmessage=({data})=>{void receive(data);};
        port.onmessageerror=()=>{report("Private file drop disconnected.");close();};
        frame.contentWindow.postMessage({kind:KIND},origin,[c.port2]);
        post("authenticate",{token:a.token});
      }catch(e){report(e);close();}
    });
    frame.src=url.href;container.append(frame);
    return Object.freeze({
      // Presentation only. No new request, grant, scope or revision.
      theme(value){
        if(typeof value!=="boolean"||value===darkMode)return;
        darkMode=value;
        if(ready&&live())post("theme",{dark:darkMode});
      },
      scope(v){
        if(v?.id===current?.id&&v?.dir===current?.dir&&v?.label===current?.label)return;
        current=v||null;revision++;show();
      },
      focus(){if(ready){frame.focus();post("focus");}else{focus=true;frame.focus();}},
      close
    });
  }
  Object.defineProperty(globalThis,"RevWorkspaceDrop",{value:Object.freeze({mount})});
})();
