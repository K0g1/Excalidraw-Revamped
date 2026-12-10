/* Service worker only. A scope binds exactly the same tab, the browser-supplied
 * frame and document identities, and a folder selected through the isolated UI. */
(() => {
  "use strict";
  const rt=chrome.runtime,url=rt.getURL("workspace-drop.html"),type="revamped-private-drop-v1";
  const hellos=new Map(),bindings=new Map(),scopes=new Map(),cap=64*1024*1024,total=256*1024*1024;
  const ticket=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
  const doc=x=>typeof x==="string"&&x.length>0&&x.length<=128;
  const id=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
  const rand=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
  const inside=s=>s?.id===rt.id&&Number.isInteger(s.tab?.id)&&s.tab.id>=0&&doc(s.documentId)&&(!s.documentLifecycle||s.documentLifecycle==="active");
  const isFrame=s=>inside(s)&&Number.isInteger(s.frameId)&&s.frameId>0&&s.url===url;
  const isTop=s=>inside(s)&&s.frameId===0&&s.url==="https://excalidraw.com/";
  const same=(a,b)=>a.tab===b.tab.id&&a.frame===b.frameId&&a.doc===b.documentId;
  const cut=()=>{const now=Date.now();for(const m of [hellos,bindings,scopes])for(const [k,v] of m)if(v.until<=now)m.delete(k);return now;};
  rt.onMessage.addListener((m,s,respond)=>{
    if(m?.type!==type)return;
    const now=cut();let result={ok:false};
    if(m.op==="hello"&&isTop(s)){
      for(const [k,r] of hellos)if(r.tab===s.tab.id)hellos.delete(k);
      if(hellos.size<128){const token=rand();hellos.set(token,{tab:s.tab.id,topDoc:s.documentId,until:now+30000});result={ok:true,token};}
    }else if(m.op==="claim"&&isFrame(s)&&ticket(m.token)){
      const r=hellos.get(m.token);
      if(r?.tab===s.tab.id&&bindings.size<128){
        hellos.delete(m.token);
        // Verified with runtime sender, not a claim received from window.postMessage.
        bindings.set(m.token,{tab:s.tab.id,topDoc:r.topDoc,frame:s.frameId,doc:s.documentId,until:now+30000});
        result={ok:true,frame:s.frameId,doc:s.documentId};
      }
    }else if(m.op==="batch"&&isTop(s)&&ticket(m.token)&&id(m.id)&&typeof m.dir==="string"&&m.dir.length<=4096&&
      Number.isInteger(m.count)&&m.count>=1&&m.count<=32&&scopes.size<128){
      const r=bindings.get(m.token);
      if(r&&r.tab===s.tab.id&&r.topDoc===s.documentId){
        bindings.delete(m.token);
        for(const [k,r] of scopes)if(r.tab===s.tab.id)scopes.delete(k);
        const token=rand();
        scopes.set(token,{...r,id:m.id,dir:m.dir,count:m.count,bytes:0,until:now+300000});
        result={ok:true,token};
      }
    }else if(m.op==="revoke"&&ticket(m.token)){
      const r=scopes.get(m.token);
      if(r&&(isTop(s)&&r.tab===s.tab.id&&r.topDoc===s.documentId||isFrame(s)&&same(r,s))){scopes.delete(m.token);result={ok:true};}
    }
    respond(result);
  });
  function authorize(s,token,bytes){
    cut();if(!isFrame(s)||!ticket(token)||!Number.isSafeInteger(bytes)||bytes<0||bytes>cap)return null;
    const r=scopes.get(token);
    if(!r||!same(r,s)||r.bytes+bytes>total)return null;
    r.bytes+=bytes;if(--r.count===0)scopes.delete(token);
    return {id:r.id,dir:r.dir};
  }
  Object.defineProperty(globalThis,"RevDropAuthority",{value:Object.freeze({isFrame,authorize})});
})();
