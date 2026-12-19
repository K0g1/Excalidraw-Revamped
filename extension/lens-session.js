/* Isolated workspace controller. The magnifier owns no boards or document data.
 * Only one pane receives an active token. Layout changes without a preference
 * change do not send new renderer messages. Each resize commits one numeric width. */
(() => {
  "use strict";
  const range=(value,fallback,lo,hi)=>Number.isFinite(value)?Math.min(hi,Math.max(lo,Math.round(value))):fallback;
  function settings(p={}) {
    const lensMaxWidth=range(p.lensMaxWidth,420,160,720);
    return {lensEnabled:p.lensEnabled!==false,lensOpacity:range(p.lensOpacity,92,10,100),
      lensWidth:Math.min(lensMaxWidth,range(p.lensWidth,260,160,720)),lensMaxWidth};
  }
  function create({send,primaryURL,saveWidth}) {
    const cache=new Map();let state=null,serial=0;
    function sync(next,force=null) {
      state=next;const p=settings(next.prefs);
      const active=next.open && p.lensEnabled ? (next.split&&next.active==="secondary"?"secondary":"primary") : null;
      // Deactivate the other pane first. Separate renderer calls are ordered on each port.
      for(const id of (active==="primary"?["secondary","primary"]:["primary","secondary"])) {
        if(id==="secondary"&&!next.split){cache.delete(id);continue;} // unmount destroys its native renderer
        const on=id===active, old=cache.get(id);
        if(!on && (!old||!old.active) && force!==id)continue;
        const v=on?{...p,type:"selectionLens",active:true,...(id==="primary"?{url:primaryURL()}:{})}
            :{type:"selectionLens",active:false,lensEnabled:p.lensEnabled};
        const key=on?[v.lensOpacity,v.lensWidth,v.lensMaxWidth].join("/"):null;
        if(id!==force && old?.active===on&&old?.key===key)continue;
        const record={active:on,key,generation:++serial};cache.set(id,record);
        try {Promise.resolve(send(id,v)).catch(()=>{if(cache.get(id)===record)cache.delete(id);});}
        catch {if(cache.get(id)===record)cache.delete(id);}
      }
    }
    function resized(id,w,gestureOK) {
      if(!gestureOK||!state?.open||!Number.isInteger(w)||w<160||w>720||
         id!==(state.split&&state.active==="secondary"?"secondary":"primary"))return false;
      const p=settings(state.prefs);if(!p.lensEnabled||w>p.lensMaxWidth||w===p.lensWidth)return false;
      saveWidth(w);return true;
    }
    return {sync,resized,reset:()=>{cache.clear();state=null;}};
  }
  Object.defineProperty(globalThis,"RevLensSession",{value:Object.freeze({settings,create}),configurable:true});
})();
