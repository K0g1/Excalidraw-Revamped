(() => {
  "use strict";
  const token=location.hash.slice(1),sel=document.querySelector("#select"),cancel=document.querySelector("#cancel"),title=document.querySelector("#title"),desc=document.querySelector("#description"),status=document.querySelector("#status");
  let manager,mode,busy=false,closed=false;
  const ask=async(action,extra={})=>{
    const r=await chrome.runtime.sendMessage({type:"revamped-picker-v1",action,ticket:token,...extra});
    if(!r?.ok)throw Object.assign(new Error(r?.error?.message||"This folder request is no longer available."),{code:r?.error?.code});
    return r.result;
  };
  const finish=()=>{closed=true;sel.disabled=true;cancel.textContent="Close";window.close();};
  const top=async()=>{
    const request=await ask("prepare");
    mode=request.mode;manager=await RevWorkspaceCore.Manager.open(await RevWorkspaceCore.Database.open(),request.workspaceId);
    if(mode==="permission"){
      title.textContent="Reconnect your workspace";desc.textContent="Allow this extension to read and write boards in “"+manager.activeName+"”.";
      sel.textContent="Reconnect folder";
    }else if(typeof window.showDirectoryPicker!=="function"){throw new Error("This browser does not support local folder selection. Use Chrome on desktop.");}
    sel.disabled=false;sel.focus();
  };
  sel.addEventListener("click",async event=>{
    if(!event.isTrusted||busy||closed||sel.disabled)return;
    busy=true;sel.disabled=true;status.textContent="";
    try{
      if(mode==="pick"){
        // No await before opening the picker: Chrome requires user activation.
        const h=await window.showDirectoryPicker({id:"excalidraw-revamped-v1",mode:"readwrite"});await manager.attach(h);
      }else{
        const state=await manager.permission(true);
        if(state!=="granted")throw new Error("Chrome didn’t grant folder access. Try again, or cancel to return without changing your files.");
      }
      await ask("finish",{workspaceId:manager.activeId});status.textContent="Folder ready. Returning to Excalidraw.";finish();
    }catch(e){status.textContent=e.name==="AbortError"?"No folder selected.":e.message;}
    finally{busy=false;if(!closed)sel.disabled=false;}
  });
  cancel.addEventListener("click",async e=>{
    if(!e.isTrusted)return;
    try{if(!closed)await ask("cancel");}catch{}finish();
  });
  top().catch(e=>{status.textContent=e.message;cancel.textContent="Close";});
})();
