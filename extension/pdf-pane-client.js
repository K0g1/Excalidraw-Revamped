/* ISOLATED world only. No PDF bytes, fragment/token, or file URLs are ever sent
 * through a window event. The extension iframe receives one private port at its
 * exact extension origin; it has no file or workspace-selection privileges. */
(() => {
  'use strict';
  if(top!==window||location.origin!=='https://excalidraw.com')return;
  const MIME='application/x-revamped-pdf-crop-v1',MAX=64*1024*1024,MAX_PNG=12*1024*1024;
  const local=()=>location.pathname==='/'&&!location.search&&!location.hash;
  const tokenOK=t=>typeof t==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(t);
  const isDrag=e=>!!(e?.isTrusted&&e.dataTransfer&&Array.from(e.dataTransfer.types).includes(MIME));
  function validatePNG(x){
    if(x?.mimeType!=='image/png'||!(x.bytes instanceof ArrayBuffer)||x.bytes.byteLength<24||x.bytes.byteLength>MAX_PNG)
      throw Error('The selected image could not be read.');
    const d=new DataView(x.bytes),w=d.getUint32(16),h=d.getUint32(20);
    if(d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a||d.getUint32(12)!==0x49484452||w!==x.pixelWidth||h!==x.pixelHeight
      ||!(w>0&&h>0&&w<=3072&&h<=3072&&w*h<=4_000_000)||![x.width,x.height].every(v=>Number.isFinite(v)&&v>0&&v<20_000_000))
      throw Error('The selected image has invalid dimensions.');
    return x;
  }
  async function mount(container,{onInsert,onError,onClose,onFocusBoard,onPointerDrop}={}){
    if(!local()||!container?.isConnected)throw Error('Open a local editable board before opening a PDF.');
    const frame=document.createElement('iframe'),url=new URL(chrome.runtime.getURL('pdf-pane.html'));
    const origin=url.protocol+'//'+url.host;
    frame.title='Local PDF reference and crop selection';frame.style.cssText='width:100%;height:100%;border:0;display:block';
    frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('sandbox','allow-scripts allow-same-origin');
    let seq=0,closed=false,pendingToken=null,port=null,readyDone=false,lastOpen=0;
    const deferreds=new Map, abort=new AbortController, hooks={signal:abort.signal};
    let rejectMount,resolveMount;
    const ready=new Promise((r,j)=>{resolveMount=r;rejectMount=j;});
    const timer=setTimeout(()=>{if(!readyDone){rejectMount(Error('The local PDF pane did not load.'));close();}},25000);
    function live(){return !closed&&local()&&frame.isConnected&&frame.parentElement===container;}
    function close(){
      if(closed)return;closed=true;lastOpen++;pendingToken=null;clearTimeout(timer);abort.abort();
      if(!readyDone)rejectMount(Error('PDF pane closed.'));
      for(const p of deferreds.values()){clearTimeout(p.timer);p.reject(Error('PDF pane closed.'));}deferreds.clear();
      try{port?.postMessage({op:'close'});}catch{}port?.close();frame.remove();
    }
    window.addEventListener('pagehide',close,hooks);
    for(const k of ['hashchange','popstate'])window.addEventListener(k,()=>{if(!local())close();},hooks);
    window.navigation?.addEventListener('navigate',e=>{try{const u=new URL(e.destination.url);if(u.origin!==location.origin||u.pathname!=='/'||u.search||u.hash)close();}catch{close();}},hooks);
    function call(op,value,transfers=[],ms=50000){
      if(!live()||!port)return Promise.reject(Error('The PDF pane is closed.'));
      return new Promise((resolve,reject)=>{const id=++seq;
        const t=setTimeout(()=>{deferreds.delete(id);reject(Error('The PDF pane took too long to respond.'));},ms);
        deferreds.set(id,{resolve,reject,timer:t});
        try{port.postMessage({id,op,value},transfers);}catch(e){deferreds.delete(id);clearTimeout(t);reject(e);}
      });
    }
    const take=async(t,epoch)=>{const x=validatePNG(await call('take',{token:t}));if(!live()||epoch!==lastOpen)throw Error('The original PDF is no longer open.');return x;};
    const fail=e=>{try{onError?.(e instanceof Error?e:Error(String(e)));}catch{}};
    frame.addEventListener('load',async()=>{
      if(!live())return;
      // Any unexpected reload invalidates the previous PDF and drag capability.
      if(port){close();fail(Error('The PDF frame navigated. Open the PDF again.'));return;}
      let a;try{a=await chrome.runtime.sendMessage({type:'revamped-pdf-auth-v1',op:'mint'});}catch{}
      if(!a?.ok||typeof a.token!=='string'||!/^[a-f0-9]{64}$/.test(a.token)){rejectMount(Error('The local PDF session could not be authenticated.'));close();return;}
      if(!live())return;
      const ch=new MessageChannel;port=ch.port1;
      port.onmessage=({data:m})=>{
        if(!live()||!m)return;
        if(m.type==='ready'&&!readyDone){readyDone=true;clearTimeout(timer);resolveMount();return;}
        if(m.type==='drag'&&tokenOK(m.token)){pendingToken={token:m.token,expires:performance.now()+90000};return;}
        if(m.type==='clearToken'){pendingToken=null;return;}
        if(m.type==='focusBoard'){onFocusBoard?.();return;}
        if(m.type==='close'){close();onClose?.();return;}
        if(m.type==='error'){fail(Error(String(m.message||'The PDF viewer could not complete the operation.').slice(0,250)));return;}
        if(m.type==='pointerDrop'&&tokenOK(m.token)&&typeof onPointerDrop==='function'){
          pendingToken=null;const epoch=lastOpen,rect=frame.getBoundingClientRect();
          if(![m.x,m.y,m.w,m.h].every(Number.isFinite)||m.w<1||m.h<1||m.w>20000||m.h>20000)return;
          const clientX=rect.left+m.x*rect.width/m.w,clientY=rect.top+m.y*rect.height/m.h;
          if(clientX<0||clientY<0||clientX>=window.innerWidth||clientY>=window.innerHeight||
            (clientX>=rect.left&&clientX<=rect.right&&clientY>=rect.top&&clientY<=rect.bottom))return;
          let used=false;const until=performance.now()+3500;
          const claim=()=>{if(used||!live()||epoch!==lastOpen||performance.now()>until)throw Error('Crop expired. Drag it again.');
            used=true;return take(m.token,epoch);};
          try{Promise.resolve(onPointerDrop({clientX,clientY,take:claim})).catch(fail);}catch(e){fail(e);}return;
        }
        if(m.type==='insert'&&tokenOK(m.token)){
          pendingToken=null;const epoch=lastOpen;
          if(typeof onInsert==='function')void take(m.token,epoch).then(x=>{if(!live()||epoch!==lastOpen)throw Error('The PDF pane closed.');return onInsert(x);}).catch(fail);
          return;
        }
        const p=deferreds.get(m.id);if(!p)return;deferreds.delete(m.id);clearTimeout(p.timer);
        if(m.ok)p.resolve(m.value);else p.reject(Error(String(m.error||'PDF operation failed.').slice(0,260)));
      };
      port.onmessageerror=()=>{close();fail(Error('The PDF pane connection was lost.'));};port.start();
      frame.contentWindow.postMessage({kind:'excalidraw-revamped:pdf-v1'},origin,[ch.port2]);
      port.postMessage({op:'authenticate',ticket:a.token,pointerDrop:typeof onPointerDrop==='function'});
    },hooks);
    frame.src=url.href;container.append(frame);
    await ready;
    return Object.freeze({
      async open({name,bytes}){
        if(!(bytes instanceof Uint8Array)||!bytes.byteLength||bytes.byteLength>MAX)throw Error('Choose a PDF of 64 MiB or less.');
        // Do not copy unrelated bytes from a subarray's backing buffer.
        const buffer=bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength&&bytes.buffer instanceof ArrayBuffer?bytes.buffer:bytes.slice().buffer;
        const epoch=++lastOpen;pendingToken=null;const result=await call('open',{name:String(name||'Reference.pdf').split(/[\\/]/).pop().slice(0,180),bytes:buffer},[buffer],90000);
        if(!live()||epoch!==lastOpen)throw Error('A different PDF was opened.');return result;
      },
      async takeDrop(event){
        if(!live()||event?.type!=='drop'||!isDrag(event))return null;
        // The drag data store is only readable synchronously in this event.
        const t=event.dataTransfer.getData(MIME);if(!tokenOK(t)||!pendingToken||pendingToken.token!==t||pendingToken.expires<performance.now())return null;
        pendingToken=null;return take(t,lastOpen);
      },close
    });
  }
  Object.defineProperty(globalThis,'RevPdfPane',{value:Object.freeze({mount,isDrag,MIME})});
})();
