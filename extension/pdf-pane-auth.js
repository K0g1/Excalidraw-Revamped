/* Imported only by the extension service worker. In-memory, short-lived
 * two-party tickets; a worker restart deliberately invalidates all tickets.
 * The extension never accepts externally connectable messages or page claims. */
(()=>{
  'use strict';
  const rt=chrome.runtime,TYPE='revamped-pdf-auth-v1',URL=rt.getURL('pdf-pane.html'),tickets=new Map;
  const valid=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
  rt.onMessage.addListener((m,s,reply)=>{
    if(m?.type!==TYPE)return;
    const authenticated=s?.id===rt.id&&Number.isInteger(s?.tab?.id)&&s.tab.id>=0&&(!s.documentLifecycle||s.documentLifecycle==='active');
    if(!authenticated){reply({ok:false});return;}
    const now=Date.now();
    for(const [t,v] of tickets)if(v.until<=now)tickets.delete(t);
    if(m.op==='mint'&&s.frameId===0&&s.url==='https://excalidraw.com/'){
      // One outstanding registration per top-level tab; unrelated tabs cannot redeem it.
      for(const [t,v] of tickets)if(v.tab===s.tab.id)tickets.delete(t);
      if(tickets.size>=128){reply({ok:false});return;}
      const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
      tickets.set(token,{tab:s.tab.id,until:now+30000});reply({ok:true,token});return;
    }
    if(m.op==='claim'&&s.frameId>0&&s.url===URL&&valid(m.token)){
      const rec=tickets.get(m.token);
      if(rec&&rec.tab===s.tab.id){tickets.delete(m.token);reply({ok:true});return;}
    }
    reply({ok:false});
  });
})();
