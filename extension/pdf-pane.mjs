import {getDocument,GlobalWorkerOptions,AnnotationMode,PermissionFlag} from './pdf-renderer-assets/pdf.min.mjs';
import {limits,clamp,rectangle,valid,oriented,fixedCorner,keyAdjust,finitePage,scaleWithin,cropRaster} from './pdf-pane-geometry.mjs';

const assets=new URL('./pdf-renderer-assets/',import.meta.url);
GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',assets).href;
const $=id=>document.getElementById(id), scroller=$('scroller'),surface=$('surface'),selection=$('selection'),body=$('cropBody');
const MIME='application/x-revamped-pdf-crop-v1',TYPE='revamped-pdf-auth-v1',host='https://excalidraw.com';
let pointerMode=false;
const POINTER_TTL=16000;
const epochNow=()=>performance.timeOrigin+performance.now();
const eventStamp=e=>performance.timeOrigin+e.timeStamp;
const pointerName=t=>t==='mouse'||t==='pen'||t==='touch';
let port=null,doc=null,loading=null,generation=0,sequence=0,pageNumber=1,current=null,renderTask=null,cropTask=null;
let rotation=0,zoom=null,permitted=false,pointer=null,space=false,grant=null,busy=false,resizeTimer=null;
const boxes=new Map(),candidates=new Set;
const status=s=>{$('status').textContent=s;};
const notify=(type,v={})=>port?.postMessage({type,...v});
function expire(){if(grant){const token=grant.token;grant=null;notify('clearToken',{token});}}
function shown(){return oriented(boxes.get(pageNumber),rotation);}
function setBox(r,announce=false){
  if(pointer?.kind==='transfer')stopPointer();
  expire();
  if(valid(r))boxes.set(pageNumber,oriented(r,-rotation));else boxes.delete(pageNumber);
  drawBox();if(announce)status(valid(r)?'Crop ready. Drag it to the whiteboard or choose Add to canvas.':'Selection cleared.');
}
function drawBox(){
  const r=shown(),has=!!current&&!busy&&permitted&&valid(r);
  selection.hidden=!has;
  $('insert').disabled=$('clear').disabled=!has;
  if(!has)return;
  Object.assign(selection.style,{left:r.x0*100+'%',top:r.y0*100+'%',width:(r.x1-r.x0)*100+'%',height:(r.y1-r.y0)*100+'%'});
}
function controls(){
  const ok=!!doc;
  for(const k of ['page','minus','plus','fit','rotate'])$(k).disabled=!ok;
  $('prev').disabled=!ok||pageNumber<=1;$('next').disabled=!ok||pageNumber>=doc.numPages;
  $('select').disabled=!ok||!permitted||busy;$('page').value=pageNumber;$('page').max=doc?.numPages||1;$('count').textContent='/ '+(doc?.numPages||'–');
  $('fit').textContent=zoom===null?'Fit width':Math.round(zoom*100)+'%';drawBox();
}
function finishCanvas(canvas){if(canvas){canvas.width=1;canvas.height=1;}}
function cancelTasks(){try{renderTask?.cancel();}catch{}try{cropTask?.cancel();}catch{}renderTask=null;cropTask=null;}
function stopPointer(){
  const p=pointer;pointer=null;
  if(p){
    clearTimeout(p.timer);
    try{surface.releasePointerCapture(p.id);}catch{}
    if(p.kind==='transfer'&&p.moved)status('Crop ready.');
  }
  surface.classList.remove('panning','moving');
}
async function reset(){
  generation++;sequence++;stopPointer();expire();cancelTasks();clearTimeout(resizeTimer);boxes.clear();current=null;
  const old=loading;loading=null;doc=null;permitted=false;busy=false;zoom=null;rotation=0;pageNumber=1;
  surface.hidden=true;$('placeholder').hidden=false;$('placeholder').textContent='Open a PDF from your workspace.';
  finishCanvas($('pageBitmap'));controls();try{await old?.destroy();}catch{}
}
function loadingOptions(bytes){
  return {data:new Uint8Array(bytes),cMapUrl:new URL('cmaps/',assets).href,cMapPacked:true,
    standardFontDataUrl:new URL('standard_fonts/',assets).href,iccUrl:new URL('iccs/',assets).href,
    wasmUrl:new URL('wasm/',assets).href,useWorkerFetch:true,useWasm:false,
    disableWorkerRendering:true,enableXfa:false,isEvalSupported:false,disableRange:true,disableStream:true,
    disableAutoFetch:true,withCredentials:false,maxImageSize:16_000_000,canvasMaxAreaInBytes:32*1024*1024,
    // Rich/linked annotations, actions, embedded files and form controls are never exposed as interactive layers.
    verbosity:0};
}
async function openPDF(v){
  const expected=generation+1;await reset();if(generation!==expected)throw Error('PDF changed.');
  const b=v?.bytes;
  if(!(b instanceof ArrayBuffer)||b.byteLength<5||b.byteLength>limits.input||
    !new TextDecoder('latin1').decode(new Uint8Array(b,0,Math.min(1024,b.byteLength))).includes('%PDF-'))throw Error('Choose a valid PDF of 64 MiB or less.');
  const title=String(v.name||'Reference.pdf').split(/[\\/]/).pop().slice(0,180);
  $('name').textContent=title;$('name').title=title;$('placeholder').textContent='Opening PDF…';status('');
  const task=getDocument(loadingOptions(b));loading=task;
  try{
    const d=await task.promise;if(generation!==expected)throw Error('PDF changed.');
    doc=d;
    if(!Number.isSafeInteger(doc.numPages)||doc.numPages<1||doc.numPages>100000)throw Error('Unsupported PDF page count.');
    try{const flags=await d.getPermissions();permitted=flags===null||(Array.isArray(flags)&&flags.includes(PermissionFlag.COPY));}catch{permitted=false;}
    if(generation!==expected)throw Error('PDF changed.');
    controls();await paint();if(generation!==expected)throw Error('PDF changed.');
    if(!permitted)status('This PDF does not allow copying. Viewing only.');
    return {numPages:d.numPages,canCrop:permitted};
  }catch(e){
    if(generation!==expected)throw Error('PDF changed.');
    let cause=e?.name==='PasswordException'?'This PDF is password-protected. Open an unlocked copy from your workspace.':String(e?.message||'The PDF could not be opened.').slice(0,200);
    await reset();if(generation===expected+1){$('placeholder').textContent='Unable to open this PDF.';status(cause);}throw Error(cause);
  }
}
async function paint(){
  if(!doc)return;
  const id=++sequence,d=doc,n=pageNumber,g=generation;
  stopPointer();expire();cancelTasks();busy=true;controls();surface.setAttribute('aria-busy','true');
  let fresh=null,p=null;try{
    p=await d.getPage(n);if(id!==sequence||g!==generation)return;
    const angle=((p.rotate||0)+90*rotation)%360,unit=p.getViewport({scale:1,rotation:angle});
    finitePage(unit.width,unit.height);
    const cut=Math.max(1,scroller.clientWidth-24);const cssScale=scaleWithin(unit.width,unit.height,
      zoom===null?cut/unit.width:zoom*4/3,limits.maxLayout,limits.maxLayout**2);
    const w=Math.max(1,unit.width*cssScale),h=Math.max(1,unit.height*cssScale);
    const s=scaleWithin(unit.width,unit.height,cssScale*Math.min(3,devicePixelRatio||1),limits.edge,limits.displayPixels);
    const vp=p.getViewport({scale:s,rotation:angle});fresh=document.createElement('canvas');
    fresh.width=Math.max(1,Math.floor(vp.width));fresh.height=Math.max(1,Math.floor(vp.height));
    const rt=p.render({canvas:fresh,viewport:vp,annotationMode:AnnotationMode.ENABLE,background:'#fff'});renderTask=rt;await rt.promise;
    if(id!==sequence||g!==generation)return;
    const old=$('pageBitmap'),oldPage=current?.page;
    fresh.id='pageBitmap';fresh.setAttribute('role','img');fresh.setAttribute('aria-label','Page '+n+' of '+d.numPages);old.replaceWith(fresh);fresh=null;finishCanvas(old);
    surface.style.width=w+'px';surface.style.height=h+'px';surface.hidden=false;$('placeholder').hidden=true;
    current={page:p,number:n,angle,w:unit.width,h:unit.height,cssScale};if(oldPage&&oldPage!==p)oldPage.cleanup();
  }catch(e){
    if(id!==sequence||g!==generation||e?.name==='RenderingCancelledException')return;
    surface.hidden=true;$('placeholder').hidden=false;$('placeholder').textContent='This page could not be rendered.';
    current=null;throw e;
  }finally{
    finishCanvas(fresh);if(id===sequence&&g===generation){renderTask=null;busy=false;controls();surface.removeAttribute('aria-busy');}
  }
}
function repaint(){paint().catch(e=>{status(String(e.message||'The page could not be rendered.').slice(0,160));});}
function page(n){
  if(!doc)return;n=clamp(Math.round(n)||1,1,doc.numPages);if(n===pageNumber){$('page').value=n;return;}
  pageNumber=n;scroller.scrollTo(0,0);status('');repaint();
}
function zoomBy(v){if(!current)return;const f=zoom??current.cssScale*3/4;zoom=clamp(f*v,.15,5);repaint();}
$('next').onclick=()=>page(pageNumber+1);$('prev').onclick=()=>page(pageNumber-1);
$('page').onchange=()=>page(Number($('page').value));$('page').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();page(Number($('page').value));scroller.focus();}};
$('minus').onclick=()=>zoomBy(1/1.25);$('plus').onclick=()=>zoomBy(1.25);
$('fit').onclick=()=>{zoom=null;repaint();};$('rotate').onclick=()=>{rotation=(rotation+1)%4;repaint();};
$('focusBoard').onclick=e=>{if(e.isTrusted)notify('focusBoard');};
$('close').onclick=e=>{if(e.isTrusted)notify('close');};
$('clear').onclick=()=>{setBox(null,true);scroller.focus();};
$('select').onclick=e=>{if(!e.isTrusted||!current||!permitted||busy)return;setBox({x0:.25,y0:.25,x1:.75,y1:.75},true);body.focus();};
let measured=0;
new ResizeObserver(()=>{const w=scroller.clientWidth;if(w===measured)return;measured=w;
  if(zoom===null&&doc){clearTimeout(resizeTimer);resizeTimer=setTimeout(repaint,100);}
}).observe(scroller);
function point(e){
  const b=surface.getBoundingClientRect();
  return {x:clamp((e.clientX-b.left)/b.width),y:clamp((e.clientY-b.top)/b.height)};
}
surface.addEventListener('pointerdown',e=>{
  if(!e.isTrusted||!current||busy||pointer||!e.isPrimary||(e.button!==0&&e.button!==1))return;
  if(space||e.button===1){
    e.preventDefault();pointer={kind:'pan',id:e.pointerId,x:e.clientX,y:e.clientY,sx:scroller.scrollLeft,sy:scroller.scrollTop};
    surface.setPointerCapture(e.pointerId);surface.classList.add('panning');return;
  }
  if(!permitted)return;
  const corner=e.target.closest('.corner')?.dataset.corner;
  if(e.target===body&&!corner){
    if(!pointerMode||!pointerName(e.pointerType)||e.buttons!==1||!valid(shown()))return;
    const b=body.getBoundingClientRect();e.preventDefault();body.focus({preventScroll:true});
    pointer={kind:'transfer',id:e.pointerId,pointerType:e.pointerType,down:eventStamp(e),
      moved:false,x:e.clientX,y:e.clientY,ax:clamp((e.clientX-b.left)/b.width),ay:clamp((e.clientY-b.top)/b.height)};
    const started=pointer;started.timer=setTimeout(()=>{if(pointer===started)cancelGesture();},POINTER_TTL);
    // Chromium routing may strand capture in a cross-process extension iframe.
    // Completion may come directly here, or as a trusted release observed by
    // the authenticated isolated parent. Capture failure alone isn't a drop.
    try{surface.setPointerCapture(e.pointerId);}catch{}
    return;
  }
  const p=point(e);e.preventDefault();const prev=shown();
  pointer={kind:corner?'resize':'new',id:e.pointerId,original:prev,start:p,anchor:corner&&prev?fixedCorner(prev,corner):p,corner};
  surface.setPointerCapture(e.pointerId);surface.focus?.({preventScroll:true});
  if(!corner)setBox(null);
});
surface.addEventListener('pointermove',e=>{
  const p=pointer;if(!p||!e.isTrusted||e.pointerId!==p.id)return;
  if(p.kind==='pan'){scroller.scrollTo(p.sx-(e.clientX-p.x),p.sy-(e.clientY-p.y));return;}
  if(p.kind==='transfer'){
    if(!e.isPrimary||e.pointerType!==p.pointerType||e.buttons!==1){cancelGesture();return;}
    if(!p.moved&&Math.hypot(e.clientX-p.x,e.clientY-p.y)>=5){
      const at=eventStamp(e);
      if(!Number.isFinite(at)||at<p.down||at>epochNow()+3){cancelGesture();return;}
      const gesture={pid:p.id,pointerType:p.pointerType,at,released:false};
      const t=issueGrant(p.ax,p.ay,gesture);if(!t){cancelGesture();return;}
      p.token=t;p.moved=true;surface.classList.add('moving');status('Drop on the whiteboard. Escape cancels.');
      clearTimeout(p.timer);p.timer=setTimeout(()=>{if(pointer===p)cancelGesture();},POINTER_TTL);
      // Only an opaque identifier and trusted event metadata leave the source
      // frame at threshold. Rasterization is forbidden until a valid release.
      notify('pointerArm',{token:t,pid:p.id,pointerType:p.pointerType,at});
    }
    return;
  }
  const box=rectangle(p.anchor,point(e));if(valid(box))setBox(box);
});
surface.addEventListener('pointerup',e=>{
  const p=pointer;if(!p||!e.isTrusted||e.pointerId!==p.id)return;
  if(p.kind==='transfer'){
    const outside=e.clientX<0||e.clientY<0||e.clientX>=innerWidth||e.clientY>=innerHeight,g=grant;
    const r={pid:e.pointerId,pointerType:e.pointerType,at:eventStamp(e),button:e.button,buttons:e.buttons,primary:e.isPrimary};
    if(p.moved&&outside&&g?.token===p.token&&validRelease(g,r)){
      g.gesture.released=true;stopPointer();
      notify('pointerDrop',{token:p.token,pid:p.id,pointerType:p.pointerType,at:r.at,x:e.clientX,y:e.clientY,w:innerWidth,h:innerHeight});
    }else cancelGesture();
    return;
  }
  if(p.kind!=='pan'){
    const box=rectangle(p.anchor,point(e)),b=surface.getBoundingClientRect();
    if((box.x1-box.x0)*b.width>=5&&(box.y1-box.y0)*b.height>=5)setBox(box,true);
    else setBox(p.kind==='resize'?p.original:null,p.kind==='new'&&!!p.original);
  }
  stopPointer();
});
function cancelGesture(){
  if(!pointer)return;
  if(pointer.kind==='transfer'){
    if(grant?.token===pointer.token)expire();
  }else if(pointer.kind!=='pan')setBox(pointer.original);
  stopPointer();
}
surface.addEventListener('pointercancel',e=>{if(e.isTrusted&&pointer?.id===e.pointerId)cancelGesture();});
surface.addEventListener('lostpointercapture',e=>{if(e.isTrusted&&pointer?.id===e.pointerId)cancelGesture();});
function validRelease(g,r){
  return !!g.gesture&&r?.primary===true&&r.button===0&&r.buttons===0&&r.pid===g.gesture.pid&&r.pointerType===g.gesture.pointerType&&
    Number.isFinite(r.at)&&r.at>=g.gesture.at-3&&r.at<=g.gesture.at+POINTER_TTL&&r.at<=epochNow()+3;
}
function issueGrant(anchorX=.5,anchorY=.5,gesture=null){
  if(!current||busy||!permitted||!valid(shown())||cropTask)return null;
  expire();const token=crypto.randomUUID();grant={token,page:current,box:{...shown()},expires:performance.now()+(gesture?POINTER_TTL:90000),
    generation,anchorX:clamp(anchorX),anchorY:clamp(anchorY),gesture};
  return token;
}
function cancelTransfer(token){
  if(grant?.token===token&&grant.gesture){
    expire();
    if(pointer?.token===token)stopPointer();
    return;
  }
  if(cropTask&&cropPointerToken===token){try{cropTask.cancel();}catch{}cropPointerToken=null;}
}
body.addEventListener('dragstart',e=>{
  if(pointerMode||!e.isTrusted||!e.dataTransfer||space){e.preventDefault();return;}
  const rect=body.getBoundingClientRect();
  const token=issueGrant((e.clientX-rect.left)/Math.max(1,rect.width),(e.clientY-rect.top)/Math.max(1,rect.height));
  if(!token){e.preventDefault();return;}
  e.dataTransfer.clearData();e.dataTransfer.setData(MIME,token);e.dataTransfer.effectAllowed='copy';
  notify('drag',{token});
});
body.addEventListener('dragend',()=>{const g=grant;if(g)setTimeout(()=>{if(grant===g)expire();},2000);});
function keyboardInsert(e){
  if(!e.isTrusted)return;const t=issueGrant();if(t)notify('insert',{token:t});
}
$('insert').onclick=keyboardInsert;
document.addEventListener('keydown',e=>{
  if(e.isTrusted&&e.code==='KeyP'&&e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();notify('focusBoard');return;}
  if(!e.isTrusted||e.metaKey||e.ctrlKey||e.altKey||e.target?.matches('input,summary'))return;
  if(e.code==='Space'&&!e.target?.closest('button,details')&&!space){e.preventDefault();space=true;surface.classList.add('pan');return;}
  if(e.key==='Escape'){if(pointer)cancelGesture();else if(valid(shown())){setBox(null,true);scroller.focus();}return;}
  const handle=e.target?.dataset?.corner||(e.target===body?'move':null);
  if(handle&&valid(shown())&&!busy&&permitted){
    if(e.key==='Enter'&&e.target===body){e.preventDefault();keyboardInsert(e);return;}
    const d=({'ArrowLeft':[-1,0],'ArrowRight':[1,0],'ArrowUp':[0,-1],'ArrowDown':[0,1]})[e.key];
    if(d){e.preventDefault();const b=surface.getBoundingClientRect(),step=e.shiftKey?10:1;
      setBox(keyAdjust(shown(),handle,d[0]*step/b.width,d[1]*step/b.height,5/b.width,5/b.height));return;}
  }
  if(e.target===scroller&&e.key==='PageDown'){e.preventDefault();page(pageNumber+1);}
  if(e.target===scroller&&e.key==='PageUp'){e.preventDefault();page(pageNumber-1);}
});
function unpan(){space=false;surface.classList.remove('pan');}
document.addEventListener('keyup',e=>{if(e.code==='Space')unpan();});window.addEventListener('blur',()=>{unpan();if(pointer)cancelGesture();});
let cropPointerToken=null;
async function takeCrop(value){
  const g=grant;
  if(!g||g.token!==value?.token||g.expires<performance.now()||g.generation!==generation||!permitted||cropTask||busy)throw Error('Crop expired. Select or drag it again.');
  if(g.gesture){
    if(value.release){
      if(!validRelease(g,value.release)||!g.gesture.released&&pointer?.token!==g.token)throw Error('The original PDF drag is no longer active.');
      g.gesture.released=true;
    }
    if(!g.gesture.released)throw Error('Release the selected crop on the whiteboard first.');
    if(pointer?.token===g.token)stopPointer();
    cropPointerToken=g.token;
  }
  // Both child-local and parent-observed releases consume the same grant.
  grant=null;
  const {page,angle,w,h}=g.page,out=cropRaster(w,h,g.box),canvas=document.createElement('canvas');
  canvas.width=out.width;canvas.height=out.height;const vp=page.getViewport({scale:out.scale,rotation:angle});
  let rt;
  try{
    rt=page.render({canvas,viewport:vp,transform:[1,0,0,1,-out.left,-out.top],annotationMode:AnnotationMode.ENABLE,background:'#fff'});
    cropTask=rt;await rt.promise;
    if(g.generation!==generation||g.page!==current||!port)throw Error('PDF changed during crop.');
    const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
    if(!blob||blob.size>limits.encoded)throw Error('This crop is too large. Select a smaller area.');
    const bytes=await blob.arrayBuffer();
    if(g.generation!==generation||g.page!==current||!port)throw Error('PDF changed during crop.');
    return {bytes,mimeType:'image/png',pixelWidth:canvas.width,pixelHeight:canvas.height,
      width:out.logicalWidth,height:out.logicalHeight,anchorX:g.anchorX,anchorY:g.anchorY};
  }finally{finishCanvas(canvas);if(cropTask===rt)cropTask=null;if(cropPointerToken===g.token)cropPointerToken=null;}
}
async function request(m){
  if(m?.op==='close'){void reset();port?.close();port=null;return;}
  if(m?.op==='cancelPointer'&&typeof m.token==='string'){cancelTransfer(m.token);return;}
  if(!m||!Number.isSafeInteger(m.id)||m.id<1)return;
  const p=port;
  try{
    let val;if(m.op==='open')val=await openPDF(m.value);
    else if(m.op==='rename'){
      const name=String(m.value?.name||'Reference.pdf').split(/[\\/]/).pop().slice(0,180);
      $('name').textContent=name;$('name').title=name;val=true;
    }else if(m.op==='take')val=await takeCrop(m.value);
    else throw Error('Unknown PDF operation.');
    if(p===port)p.postMessage({id:m.id,ok:true,value:val},m.op==='take'?[val.bytes]:[]);
  }catch(e){if(p===port)p.postMessage({id:m.id,ok:false,error:String(e.message||'PDF operation failed.').slice(0,240)});}
}
function bind(event){
  if(port||event.source!==window.parent||event.origin!==host||event.data?.kind!=='excalidraw-revamped:pdf-v1'||event.ports.length!==1)return;
  const p=event.ports[0];if(candidates.size>=12){p.close();return;}candidates.add(p);
  const discard=()=>{candidates.delete(p);p.close();};
  const t=setTimeout(discard,2500);
  p.onmessage=async({data:m})=>{
    p.onmessage=null;clearTimeout(t);
    if(m?.op!=='authenticate'||typeof m.ticket!=='string'||!/^[a-f0-9]{64}$/.test(m.ticket)){discard();return;}
    let verified=false;try{verified=(await chrome.runtime.sendMessage({type:TYPE,op:'claim',token:m.ticket}))?.ok===true;}catch{}
    if(!verified||port||!candidates.has(p)){discard();return;}
    port=p;pointerMode=m.pointerDrop===true;body.draggable=!pointerMode;for(const other of candidates)if(other!==p)other.close();candidates.clear();
    window.removeEventListener('message',bind);port.onmessage=({data})=>{void request(data);};notify('ready');
  };p.start();
}
window.addEventListener('message',bind);
window.addEventListener('pagehide',()=>{void reset();port?.close();port=null;for(const p of candidates)p.close();candidates.clear();},{once:true});
