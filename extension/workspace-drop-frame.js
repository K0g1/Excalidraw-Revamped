/* Chrome's actual extension-origin file target. File and ArrayBuffer objects
 * never travel over its top-frame control channel. */
(() => {
  "use strict";
  if(window===top||location.href!==chrome.runtime.getURL("workspace-drop.html"))return;
  const HOST="https://excalidraw.com",KIND="excalidraw-revamped:private-drop-v1",AUTH="revamped-private-drop-v1";
  const zone=document.getElementById("drop-zone"),desc=document.getElementById("drop-destination"),status=document.getElementById("drop-status");
  const ticket=t=>typeof t==="string"&&/^[a-f0-9]{64}$/.test(t);
  let port=null,target=null,active=null,serial=0;
  const candidates=new Set();
  const fileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes("Files");
  const tell=(type,args={})=>port?.postMessage({type,...args});
  function readout(text){status.textContent=text;if(text)status.title=text;else status.removeAttribute("title");}
  function update(){
    desc.textContent=active?.label||target?.label||"Select a workspace folder";desc.title=desc.textContent;
    zone.setAttribute("aria-disabled",String(!target||!!active));
  }
  function reset(){
    active?.controller.abort();if(active)clearTimeout(active.timeout);active=null;target=null;zone.removeAttribute("data-over");update();
  }
  async function currentMessage(m){
    // This handler is bound only to the authenticated port. The optional
    // appearance signal is deliberately independent of any in-flight copy.
    if(m?.type==="theme"){
      if(typeof m.dark==="boolean")document.documentElement.dataset.theme=m.dark?"dark":"light";
      return;
    }
    if(m?.type==="close"){reset();port?.close();port=null;return;}
    if(m?.type==="focus"){zone.focus();return;}
    if(m?.type==="scope"){
      target=Number.isSafeInteger(m.revision)&&typeof m.label==="string"&&m.label.length<=4096?{revision:m.revision,label:m.label}:null;
      update();return;
    }
    if(m?.id!==active?.id||!active||active.ticket)return;
    const run=active;
    if(m.type==="deny"){finish(run,null,String(m.reason||"Choose a local workspace folder."));return;}
    if(m.type==="prove"&&ticket(m.token)&&!run.proved){
      run.proved=true;let proof;
      try{proof=await chrome.runtime.sendMessage({type:AUTH,op:"claim",token:m.token});}catch{}
      if(active!==run)return;
      if(!proof?.ok){finish(run,null,"Private import could not be authenticated. Try dropping the files again.");return;}
      tell("proven",{id:run.id});return;
    }
    if(m.type!=="permit"||!ticket(m.ticket)||!run.proved)return;
    run.ticket=m.ticket;clearTimeout(run.timeout);
    void RevWorkspaceDropFiles.upload(run.files,run.ticket,{signal:run.controller.signal,onProgress:p=>readout("Copying "+(p.index+1)+" of "+p.count+"…")})
      .then(r=>finish(run,r),e=>finish(run,null,e.message));
  }
  function finish(run,r,error){
    if(active!==run)return;
    clearTimeout(run.timeout);active=null;update();
    if(run.ticket)void chrome.runtime.sendMessage({type:AUTH,op:"revoke",token:run.ticket}).catch(()=>{});
    const imported=r?.imported.length||0,failed=r?.failed.length||0,skipped=r?.ignored||0;
    const explanation=String(error||r?.failed[0]?.message||(!imported&&skipped?"Drop individual files, not folders.":"")).slice(0,220);
    readout(error?explanation:imported+" copied"+(failed?", "+failed+" failed":"")+(skipped?", "+skipped+" skipped":""));
    tell("complete",{id:run.id,imported,failed,skipped,error:explanation});
  }
  window.addEventListener("dragover",e=>{
    if(!e.isTrusted||!fileDrag(e))return;
    e.preventDefault();e.stopImmediatePropagation();
    const accepts=!!target&&!active&&zone.contains(e.target);
    e.dataTransfer.dropEffect=accepts?"copy":"none";zone.toggleAttribute("data-over",accepts);
  },true);
  window.addEventListener("dragleave",()=>zone.removeAttribute("data-over"),true);
  window.addEventListener("drop",e=>{
    if(!e.isTrusted||!fileDrag(e))return;
    e.preventDefault();e.stopImmediatePropagation();zone.removeAttribute("data-over");
    if(!port||!target||active||!zone.contains(e.target))return;
    try{
      const files=RevWorkspaceDropFiles.capture(e),run={id:++serial,controller:new AbortController(),files,ticket:null,proved:false,label:target.label};
      active=run;update();if(!files.items.length){finish(run,{imported:[],failed:files.failed,ignored:files.ignored});return;}
      readout("Preparing file copy…");
      run.timeout=setTimeout(()=>finish(run,null,"Private file drop timed out. Try dragging the files again."),16000);
      tell("begin",{id:run.id,revision:target.revision,count:files.items.length});
    }catch(err){readout(String(err?.message||"This file drop could not be read.").slice(0,220));}
  },true);
  function bind(e){
    if(port||e.source!==parent||e.origin!==HOST||e.data?.kind!==KIND||e.ports.length!==1)return;
    const p=e.ports[0];if(candidates.size>=6){p.close();return;}
    candidates.add(p);
    const discard=()=>{candidates.delete(p);p.close();};
    const timeout=setTimeout(discard,5500);
    p.onmessage=async({data:m})=>{
      p.onmessage=null;
      if(m?.type!=="authenticate"||!ticket(m.token)){clearTimeout(timeout);discard();return;}
      let r;try{r=await chrome.runtime.sendMessage({type:AUTH,op:"claim",token:m.token});}catch{}
      clearTimeout(timeout);if(port||!candidates.has(p)||!r?.ok){discard();return;}
      port=p;for(const other of candidates)if(other!==p)other.close();candidates.clear();
      window.removeEventListener("message",bind);port.onmessage=({data})=>{void currentMessage(data);};tell("ready");
    };
    p.start();
  }
  window.addEventListener("message",bind);
  window.addEventListener("pagehide",()=>{reset();port?.close();for(const p of candidates)p.close();candidates.clear();},{once:true});
})();
