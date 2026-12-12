/* ISOLATED world only. No PDF bytes, fragment/token, or file URLs are ever sent
 * through a window event. The extension iframe receives one private port at its
 * exact extension origin; it has no file or workspace-selection privileges. */
(() => {
  'use strict';
  if(top!==window||location.origin!=='https://excalidraw.com')return;
  const MIME='application/x-revamped-pdf-crop-v1',MAX=64*1024*1024,MAX_PNG=12*1024*1024;
  const POINTER_TTL=16000, RELEASE_TTL=5000;
  const local=()=>location.pathname==='/'&&!location.search&&!location.hash;
  const epochNow=()=>performance.timeOrigin+performance.now(),eventStamp=e=>performance.timeOrigin+e.timeStamp;
  const pointerName=t=>t==='mouse'||t==='pen'||t==='touch';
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
  async function mount(container,{onInsert,onError,onClose,onFocusBoard,onPointerArm,onPointerDrop}={}){
    if(!local()||!container?.isConnected)throw Error('Open a local editable board before opening a PDF.');
    const frame=document.createElement('iframe'),url=new URL(chrome.runtime.getURL('pdf-pane.html'));
    const origin=url.protocol+'//'+url.host;
    frame.title='Local PDF reference and crop selection';frame.style.cssText='width:100%;height:100%;border:0;display:block';
    frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('sandbox','allow-scripts allow-same-origin');
    let seq=0,closed=false,pendingToken=null,port=null,readyDone=false,lastOpen=0,gesture=null;
    const deferreds=new Map, abort=new AbortController, hooks={signal:abort.signal};
    let rejectMount,resolveMount;
    const ready=new Promise((r,j)=>{resolveMount=r;rejectMount=j;});
    const timer=setTimeout(()=>{if(!readyDone){rejectMount(Error('The local PDF pane did not load.'));close();}},25000);
    function live(){return !closed&&local()&&frame.isConnected&&frame.parentElement===container;}
    function close(){
      if(closed)return;cancelPointerDrag();closed=true;lastOpen++;pendingToken=null;clearTimeout(timer);abort.abort();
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
    const take=async(t,epoch,release)=>{const x=validatePNG(await call('take',{token:t,...(release?{release}:{})}));if(!live()||epoch!==lastOpen)throw Error('The original PDF is no longer open.');return x;};
    const fail=e=>{if(e?.name==='AbortError')return;try{onError?.(e instanceof Error?e:Error(String(e)));}catch{}};
    const sendCancel=token=>{try{port?.postMessage({op:'cancelPointer',token});}catch{}};
    const cancelled=()=>new DOMException('The PDF drag was canceled.','AbortError');
    function cancelPointerDrag(tell=true){
      const g=gesture;gesture=null;
      if(g){clearTimeout(g.timer);if(tell)sendCancel(g.token);}
    }
    function arm(m){
      if(!readyDone||typeof onPointerDrop!=='function'||!tokenOK(m.token)||!Number.isSafeInteger(m.pid)||m.pid<0||
        !pointerName(m.pointerType)||!Number.isFinite(m.at)||m.at>epochNow()+3||m.at+POINTER_TTL<epochNow())return;
      cancelPointerDrag();
      let guard;
      try{guard=onPointerArm ? onPointerArm() : ()=>true;}catch(e){fail(e);}
      if(typeof guard!=='function'){sendCancel(m.token);return;}
      const g={token:m.token,pid:m.pid,pointerType:m.pointerType,down:m.at,open:lastOpen,phase:'armed',guard};
      gesture=g;g.timer=setTimeout(()=>{if(gesture===g)cancelPointerDrag();},Math.max(1,Math.min(POINTER_TTL,g.down+POINTER_TTL-epochNow())));
    }
    function withinRelease(g,pid,pointerType,at){
      return live()&&g===gesture&&g.phase==='armed'&&g.open===lastOpen&&pid===g.pid&&pointerType===g.pointerType&&
        Number.isFinite(at)&&at>=g.down-3&&at<=g.down+POINTER_TTL&&at<=epochNow()+3;
    }
    async function finish(g,clientX,clientY,release){
      const r=frame.getBoundingClientRect();
      if(![clientX,clientY].every(Number.isFinite)||clientX<0||clientY<0||clientX>=innerWidth||clientY>=innerHeight||
        (clientX>=r.left&&clientX<=r.right&&clientY>=r.top&&clientY<=r.bottom))return cancelPointerDrag();
      g.phase='released';clearTimeout(g.timer);
      const deadline=performance.now()+RELEASE_TTL;
      g.timer=setTimeout(()=>{if(gesture===g)cancelPointerDrag();},RELEASE_TTL);
      const claim=async()=>{
        if(gesture!==g||g.phase!=='released'||!live()||g.open!==lastOpen||performance.now()>deadline)throw cancelled();
        g.phase='claiming';clearTimeout(g.timer);
        let x;
        try{x=await take(g.token,g.open,release);}catch(e){if(gesture!==g)throw cancelled();throw e;}
        if(gesture!==g)throw cancelled();
        return x;
      };
      try{
        if(g.guard(clientX,clientY))await onPointerDrop({clientX,clientY,take:claim,via:release?'parent':'frame'});
      }catch(e){fail(e);}
      finally{if(gesture===g)cancelPointerDrag(g.phase!=='claiming');}
    }
    window.addEventListener('pointerup',e=>{
      const g=gesture;
      if(!g||g.phase!=='armed'||!e.isTrusted||e.pointerId!==g.pid)return;
      if(!e.isPrimary||e.button!==0||e.buttons!==0||!withinRelease(g,e.pointerId,e.pointerType,eventStamp(e))){
        cancelPointerDrag();return;
      }
      // An OOPIF can retain pointer capture without ever receiving pointerup.
      // Only a genuinely dispatched native top-frame release may finish it.
      // The same token still needs the active canvas's independent hit check.
      const release={pid:e.pointerId,pointerType:e.pointerType,at:eventStamp(e),button:e.button,buttons:e.buttons,primary:e.isPrimary};
      void finish(g,e.clientX,e.clientY,release);
    },{...hooks,capture:true});
    const cancelNative=e=>{if(gesture&&e.isTrusted)cancelPointerDrag();};
    window.addEventListener('pointerdown',cancelNative,{...hooks,capture:true});
    window.addEventListener('pointercancel',e=>{if(e.pointerId===gesture?.pid)cancelNative(e);},{...hooks,capture:true});
    window.addEventListener('pointermove',e=>{
      if(gesture?.phase==='armed'&&e.pointerId===gesture.pid&&e.buttons!==1)cancelNative(e);
    },{...hooks,capture:true});
    window.addEventListener('keydown',e=>{if(e.key==='Escape')cancelNative(e);},{...hooks,capture:true});
    // Chromium can post the OOPIF click before the parent sees the frame
    // take focus. Complete on that transition, never on a timer or a retry.
    let pendingFocus=null;
    const ownsFocus=()=>live()&&document.hasFocus()&&frame.getRootNode().activeElement===frame;
    for(const name of ['pointerdown','keydown','focusin','visibilitychange'])
      window.addEventListener(name,()=>{pendingFocus=null;},{...hooks,capture:true});
    async function handoff(){
      const request=pendingFocus;
      if(!request||request.checking||!ownsFocus())return;
      // Child input doesn't bubble into this document. Confirm the original
      // gesture is still current on both sides before leaving the viewer.
      request.checking=true;
      try{
        const ok=await call('confirmFocus',request.version);
        if(ok===true&&request===pendingFocus&&ownsFocus())onFocusBoard?.();
      }catch(e){if(request===pendingFocus&&live())fail(e);}
      finally{if(request===pendingFocus)pendingFocus=null;}
    }
    window.addEventListener('blur',e=>{if(e.target===window){cancelNative(e);void handoff();}},hooks);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelPointerDrag();},hooks);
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
        if(m.type==='clearToken'){if(pendingToken?.token===m.token)pendingToken=null;if(gesture?.token===m.token)cancelPointerDrag(false);return;}
        if(m.type==='pointerArm'){arm(m);return;}
        if(m.type==='focusBoard'){
          if(Number.isSafeInteger(m.version)&&document.hasFocus()){
            pendingFocus={version:m.version};
            void handoff();
          }
          return;
        }
        if(m.type==='close'){close();onClose?.();return;}
        if(m.type==='error'){fail(Error(String(m.message||'The PDF viewer could not complete the operation.').slice(0,250)));return;}
        if(m.type==='pointerDrop'){
          const g=gesture;
          if(!g||g.token!==m.token||!withinRelease(g,m.pid,m.pointerType,m.at))return;
          const r=frame.getBoundingClientRect();
          if(![m.x,m.y,m.w,m.h].every(Number.isFinite)||m.w<1||m.h<1||m.w>20000||m.h>20000){cancelPointerDrag();return;}
          const clientX=r.left+m.x*r.width/m.w,clientY=r.top+m.y*r.height/m.h;
          void finish(g,clientX,clientY,null);return;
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
        cancelPointerDrag();pendingFocus=null;const epoch=++lastOpen;pendingToken=null;const result=await call('open',{name:String(name||'Reference.pdf').split(/[\\/]/).pop().slice(0,180),bytes:buffer},[buffer],90000);
        if(!live()||epoch!==lastOpen)throw Error('A different PDF was opened.');return result;
      },
      async stepPage(delta){
        if(delta!==1&&delta!==-1)throw Error('Choose the previous or next PDF page.');
        return call('stepPage',delta);
      },
      async rename(name){
        return call('rename',{name:String(name||'Reference.pdf').split(/[\\/]/).pop().slice(0,180)});
      },
      async revealCrop({page,box,rotation,zoom}){
        // Only numeric view state. No source path, workspace ID, digest,
        // element ID or file ID is needed by the renderer.
        const {x0,y0,x1,y1}=box;
        cancelPointerDrag();pendingFocus=null;pendingToken=null;
        return call('revealCrop',{page,box:{x0,y0,x1,y1},rotation,zoom});
      },
      async takeDrop(event){
        if(!live()||event?.type!=='drop'||!isDrag(event))return null;
        // The drag data store is only readable synchronously in this event.
        const t=event.dataTransfer.getData(MIME);if(!tokenOK(t)||!pendingToken||pendingToken.token!==t||pendingToken.expires<performance.now())return null;
        pendingToken=null;return take(t,lastOpen);
      },cancelPointerDrag,close
    });
  }
  Object.defineProperty(globalThis,'RevPdfPane',{value:Object.freeze({mount,isDrag,MIME})});
})();
