(() => {
  "use strict";
  const sel=document.querySelector("#select"),cancel=document.querySelector("#cancel"),title=document.querySelector("#title"),desc=document.querySelector("#description"),status=document.querySelector("#status");
  let manager,mode,busy=false,token="",epoch=0;
  const waitingDescription="Choose a dedicated folder for your .excalidraw files. Folder access stays with this extension, not the website.";
  const ask=async(action,extra={},ticket=token)=>{
    const r=await chrome.runtime.sendMessage({type:"revamped-picker-v1",action,ticket,...extra});
    if(!r?.ok)throw Object.assign(new Error(r?.error?.message||"This folder request is no longer available."),{code:r?.error?.code});
    return r.result;
  };
  const companion=()=>{
    // Keep the same Chrome extension-origin document open. Closing Chrome's last
    // tab for that origin can revoke a session-only local filesystem grant.
    mode="companion";token="";manager=null;history.replaceState(null,"","#companion");
    document.title="Workspace access · Excalidraw Revamped";
    title.textContent="Workspace access";
    desc.textContent="Keep this tab open while you work. Closing it or restarting Chrome may require reconnecting your folder.";
    sel.textContent="Return to Excalidraw";cancel.textContent="Close access tab";
    status.textContent="";sel.disabled=false;cancel.disabled=false;
  };
  const top=async()=>{
    const version=++epoch;token=location.hash.slice(1);
    if(token==="companion"){companion();return;}
    mode=null;manager=null;sel.disabled=true;cancel.disabled=false;
    document.title="Choose a workspace · Excalidraw Revamped";
    title.textContent="Choose a workspace folder";desc.textContent=waitingDescription;status.textContent="";
    sel.textContent="Choose folder";cancel.textContent="Cancel";
    try{
      const request=await ask("prepare"), m=await RevWorkspaceCore.Manager.open(await RevWorkspaceCore.Database.open(),request.workspaceId);
      if(version!==epoch)return;
      manager=m;mode=request.mode;
      if(mode==="permission"){
        title.textContent="Reconnect your workspace";desc.textContent="Allow this extension to read and write boards in “"+manager.activeName+"”.";
        sel.textContent="Reconnect folder";
      }else if(typeof window.showDirectoryPicker!=="function"){throw new Error("This browser does not support local folder selection. Use Chrome on desktop.");}
      sel.disabled=false;sel.focus();
    }catch(e){if(version===epoch){status.textContent=e.message;cancel.textContent="Close";}}
  };
  sel.addEventListener("click",async event=>{
    if(!event.isTrusted||busy||sel.disabled)return;
    if(mode==="companion"){try{await ask("return");}catch(e){status.textContent=e.message;}return;}
    if(!mode||!manager)return;
    busy=true;sel.disabled=true;cancel.disabled=true;status.textContent="";
    const myToken=token,version=epoch,m=manager;
    try{
      if(mode==="pick"){
        // No await before opening the picker: Chrome requires user activation.
        const h=await window.showDirectoryPicker({id:"excalidraw-revamped-v1",mode:"readwrite"});await m.attach(h);
      }else{
        const state=await m.permission(true);
        if(state!=="granted")throw new Error("Chrome didn’t grant folder access. Try again, or cancel to return without changing your files.");
      }
      await ask("finish",{workspaceId:m.activeId},myToken);
      if(version===epoch)companion();
    }catch(e){if(version===epoch)status.textContent=e.name==="AbortError"?"No folder selected.":e.message;}
    finally{busy=false;if(version===epoch){sel.disabled=false;cancel.disabled=false;}}
  });
  cancel.addEventListener("click",async e=>{
    if(!e.isTrusted||busy)return;
    if(mode==="companion"){window.close();return;}
    cancel.disabled=true;
    try{if((await ask("cancel")).keep){companion();return;}}catch{}
    window.close();
  });
  addEventListener("hashchange",()=>{void top();});
  void top();
})();
