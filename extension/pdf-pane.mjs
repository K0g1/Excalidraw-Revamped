import {getDocument,GlobalWorkerOptions,AnnotationMode,PermissionFlag} from './pdf-renderer-assets/pdf.min.mjs';
import {limits,clamp,rectangle,valid,oriented,fixedCorner,keyAdjust,scaleWithin,cropRaster,PageStrip,pageGap,scrollRange} from './pdf-pane-geometry.mjs';
import {installFind} from './pdf-pane-search.mjs';

const assets=new URL('./pdf-renderer-assets/',import.meta.url);
GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',assets).href;
const $=id=>document.getElementById(id), scroller=$('scroller'),strip=$('strip'),selection=$('selection'),body=$('cropBody');
const MIME='application/x-revamped-pdf-crop-v1',TYPE='revamped-pdf-auth-v1',host='https://excalidraw.com';
let pointerMode=false,surface=strip;
const POINTER_TTL=16000;
const epochNow=()=>performance.timeOrigin+performance.now();
const eventStamp=e=>performance.timeOrigin+e.timeStamp;
const pointerName=t=>t==='mouse'||t==='pen'||t==='touch';
let port=null,doc=null,loading=null,generation=0,pageNumber=1,current=null,cropTask=null;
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
  const ok=!!layout;busy=!current?.bitmap;
  for(const k of ['page','minus','plus','fit','rotate'])$(k).disabled=!ok;
  $('prev').disabled=!ok||pageNumber<=1;$('next').disabled=!ok||pageNumber>=doc.numPages;
  $('select').disabled=!ok||!permitted||busy;if(!editingPage)$('page').value=pageNumber;$('page').max=doc?.numPages||1;$('count').textContent='/ '+(doc?.numPages||'–');
  $('fit').textContent=zoom===null?'Fit width':Math.round(zoom*100)+'%';drawBox();
}
function finishCanvas(canvas){if(canvas){canvas.width=1;canvas.height=1;}}
function cancelCrop(){try{cropTask?.cancel();}catch{}cropTask=null;cropPointerToken=null;}
function stopPointer(){
  const p=pointer;pointer=null;
  if(p){
    clearTimeout(p.timer);
    try{strip.releasePointerCapture(p.id);}catch{}
    if(p.kind==='transfer'&&p.moved)status('Crop ready.');
  }
  strip.classList.remove('panning');surface.classList.remove('moving');
}
async function reset(){
  find.reset();generation++;stopPointer();unpan();expire();cancelCrop();clearTimeout(resizeTimer);boxes.clear();clearStrip();
  layout=null;range=null;origin=lastScroll=running=0;editingPage=false;
  const old=loading;loading=null;doc=null;permitted=false;busy=false;zoom=null;rotation=0;pageNumber=1;
  strip.hidden=true;$('pageInfo').textContent='';status('');$('placeholder').hidden=false;$('placeholder').textContent='Open a PDF from your workspace.';
  controls();try{await old?.destroy();}catch{}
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
    if(!Number.isSafeInteger(d.numPages)||d.numPages<1||d.numPages>100000)throw Error('Unsupported PDF page count.');
    const flags=await d.getPermissions().catch(()=>[]);
    const first=await d.getPage(1),unit=first.getViewport({scale:1});
    if(generation!==expected)throw Error('PDF changed.');
    layout=new PageStrip(d.numPages,unit.width,unit.height);
    doc=d;permitted=flags===null||(Array.isArray(flags)&&flags.includes(PermissionFlag.COPY));
    strip.hidden=false;$('placeholder').hidden=true;rebuild();
    const initial=current;await initial.pending;
    if(generation!==expected)throw Error('PDF changed.');
    if(initial.error)throw initial.error;
    find.enable(permitted);
    if(!permitted)status('This PDF does not allow copying. Viewing only.');
    return {numPages:d.numPages,canCrop:permitted};
  }catch(e){
    if(generation!==expected)throw Error('PDF changed.');
    let cause=e?.name==='PasswordException'?'This PDF is password-protected. Open an unlocked copy from your workspace.':String(e?.message||'The PDF could not be opened.').slice(0,200);
    await reset();if(generation===expected+1){$('placeholder').textContent='Unable to open this PDF.';status(cause);}throw Error(cause);
  }
}
// Keep page coordinates separate from the scrollbar and from live PDF.js work.
// Only the visible rows plus one neighbour at either end have a DOM node.
const slots=new Map();
let layout=null,range=null,origin=0,lastScroll=0,frame=0,running=0,visible=null;
let paneWidth=0,paneHeight=0,editingPage=false;
function release(slot){
  slot.finishReveal?.();
  slots.delete(slot.number);
  try{slot.task?.cancel();}catch{}
  if(slot===current&&selection.contains(document.activeElement))scroller.focus({preventScroll:true});
  finishCanvas(slot.bitmap);slot.el.remove();
  slot.page?.cleanup();
}
function clearStrip(){
  cancelAnimationFrame(frame);frame=0;current=null;surface=strip;
  strip.append(selection);
  for(const slot of slots.values())release(slot);
}
function makeSlot(number){
  const el=document.createElement('div');
  el.className='pdfPage';el.dataset.page=number;
  el.dataset.message='Page '+number+'…';el.setAttribute('aria-busy','true');
  const slot={number,el};slots.set(number,slot);
  // Retain document order for assistive technology, including on scroll up.
  strip.insertBefore(el,slots.get(number+1)?.el??null);
  return slot;
}
function activate(slot){
  if(slot===current)return;
  if(pointer&&pointer.kind!=='pan')cancelGesture();
  expire();cancelCrop();
  if(current){
    current.el.removeAttribute('id');current.bitmap?.removeAttribute('id');
    if(selection.contains(document.activeElement))scroller.focus({preventScroll:true});
    if(permitted)status('');
  }
  current=slot;pageNumber=slot.number;surface=slot.el;
  surface.id='surface';if(slot.bitmap)slot.bitmap.id='pageBitmap';
  surface.append(selection);
  selection.setAttribute('aria-label','Selected area on page '+pageNumber);
  $('pageInfo').textContent='Page '+pageNumber+' of '+doc.numPages;
  controls();
}
function scrollY(){
  return range?range.fromTrack(scroller.scrollTop,lastScroll,origin):0;
}
function showPages(y,preferred){
  if(!layout)return;
  const view=scroller.clientHeight;
  range=scrollRange(layout.height,view);
  y=clamp(y,0,range.max);
  const oldTop=scroller.scrollTop,track=range.toTrack(y);
  // Recenter very long documents occasionally, before a sequence of small
  // 1:1 wheel steps can run out of physical scroll range.
  if(preferred||Math.abs(track-oldTop)>32768){
    strip.style.height=range.physical+'px';
    scroller.scrollTop=track;
  }
  lastScroll=scroller.scrollTop;
  origin=range.track===range.max?0:y-lastScroll;
  if(pointer?.kind==='pan')pointer.sy+=lastScroll-oldTop;
  visible=layout.window(y,view);
  const {first,last,from,to}=visible;
  let active=preferred??(y<=0?1:y>=range.max?doc.numPages:layout.at(y+Math.max(0,(view-pageGap)/2)));
  // A drag belongs to the page it started on, even across a page boundary.
  if(pointer&&pointer.kind!=='pan'&&pageNumber>=first&&pageNumber<=last)active=pageNumber;
  active=clamp(active,from,to);
  if(pointer&&pointer.kind!=='pan'&&pageNumber!==active)cancelGesture();
  for(const slot of slots.values())if(slot.number<from||slot.number>to)release(slot);
  let widest=layout.width;
  // Mount backwards so makeSlot can insert each row before its successor,
  // even when a jump up several pages leaves part of the old window in place.
  for(let n=to;n>=from;n--){
    const slot=slots.get(n)??makeSlot(n),size=layout.size(n);
    const top=layout.top(n)-origin;
    if(slot.top!==top||slot.width!==size.width||slot.height!==size.height){
      Object.assign(slot,size,{top});
      Object.assign(slot.el.style,{top:top+'px',left:Math.max(0,(layout.width-size.width)/2)+'px',
        width:size.width+'px',height:size.height+'px'});
    }
    widest=Math.max(widest,size.width);
  }
  strip.style.width=widest+'px';
  if(current?.number!==active&&scroller.scrollLeft>0)
    scroller.scrollLeft=Math.min(scroller.scrollLeft,Math.max(0,layout.size(active).width-layout.width));
  activate(slots.get(active));pump();
}
function syncScroll(){
  if(range&&lastScroll!==scroller.scrollTop)showPages(scrollY());
}
function onScroll(){
  if(!layout||frame)return;
  frame=requestAnimationFrame(()=>{frame=0;syncScroll();});
}
scroller.addEventListener('scroll',onScroll,{passive:true});
function pump(){
  while(running<2&&layout){
    // Visible pages always precede speculative work. No queue of skipped rows
    // accumulates while dragging the scrollbar through thousands of pages.
    const rank=n=>n===pageNumber?-1:n<visible.first||n>visible.last?Infinity:Math.abs(n-pageNumber);
    let next;
    for(const slot of slots.values())if(!slot.pending&&(!next||rank(slot.number)<rank(next.number)))next=slot;
    if(!next)break;
    const g=generation;running++;
    next.pending=paint(next).finally(()=>{if(g===generation){running--;pump();}});
  }
}
async function paint(slot){
  const n=slot.number,d=doc;
  const live=()=>doc===d&&slots.get(n)===slot;
  let fresh=null;
  try{
    const page=await d.getPage(n);
    if(!live())return;
    // A jump can land while getPage was pending, before the next scroll frame.
    syncScroll();if(!live())return;
    slot.page=page;
    const unit=page.getViewport({scale:1});
    const y=scrollY(),before=layout.top(pageNumber),oldHeight=current.height;
    if(layout.measure(n,unit.width,unit.height)){
      // Correct estimates above the reader without sliding the visible page.
      const offset=y-before;
      showPages(layout.top(pageNumber)+(offset>0?offset*layout.size(pageNumber).height/oldHeight:offset),pageNumber);
      if(!live())return;
    }
    slot.angle=((page.rotate||0)+90*rotation)%360;
    // A row under one viewport tall gets a proportional raster budget.
    // Full rows together spend <= 4 MP, plus at most two clipped rows and
    // two neighbours at <= 4 MP each. Crops still render from the original.
    const pixels=Math.max(1,Math.floor(limits.displayPixels*Math.min(1,slot.height/paneHeight)));
    const scale=scaleWithin(slot.w,slot.h,slot.cssScale*Math.min(3,devicePixelRatio||1),limits.edge,pixels);
    const vp=page.getViewport({scale,rotation:slot.angle});fresh=document.createElement('canvas');
    fresh.width=Math.max(1,Math.floor(vp.width));fresh.height=Math.max(1,Math.floor(vp.height));
    slot.task=page.render({canvas:fresh,viewport:vp,annotationMode:AnnotationMode.ENABLE,background:'#fff'});
    await slot.task.promise;
    if(!live())return;
    fresh.setAttribute('role','img');fresh.setAttribute('aria-label','Page '+n+' of '+d.numPages);
    if(slot===current)fresh.id='pageBitmap';
    slot.el.prepend(fresh);slot.bitmap=fresh;fresh=null;
    if(permitted)slot.el.classList.add('croppable');
    drawMatch(slot);
  }catch(e){
    if(!live())return;
    slot.error=e;slot.el.dataset.error='';
    const message='Page '+n+' could not be rendered.';
    slot.el.dataset.message=message;slot.el.setAttribute('role','img');slot.el.setAttribute('aria-label',message);
  }finally{
    finishCanvas(fresh);slot.task=null;
    slot.finishReveal?.();
    if(live()){
      slot.el.removeAttribute('aria-busy');
      if(slot===current)controls();
    }
  }
}
function rebuild(){
  if(!layout)return;
  clearTimeout(resizeTimer);syncScroll();
  const offset=current?scrollY()-layout.top(pageNumber):0;
  const oldHeight=current?.height??1;
  const x=current?(scroller.scrollLeft+Math.min(layout.width,current.width)/2)/current.width:.5;
  if(pointer)cancelGesture();
  if(match&&match.page===pageNumber&&matchVisible())match.center=true;
  expire();cancelCrop();clearStrip();
  paneWidth=scroller.clientWidth;paneHeight=Math.max(1,innerHeight);
  layout.configure(paneWidth-2*pageGap,paneHeight,zoom,rotation);
  const size=layout.size(pageNumber);
  // Preserve an in-page reading position. If the clicked page starts below
  // the viewport's top, leave its top edge at the same pixel instead.
  showPages(layout.top(pageNumber)+(offset>0?offset*size.height/oldHeight:offset),pageNumber);
  scroller.scrollLeft=clamp(x*size.width-layout.width/2,0,Math.max(0,size.width-layout.width));
}
let match=null;
const find=installFind({
  getDocument:()=>doc,
  reveal(hit){
    for(const mark of strip.querySelectorAll('.pdfMatch'))mark.remove();
    match=hit;
    if(!match)return;
    match.center=true;
    page(match.page,true);
    if(current.bitmap)drawMatch(current);
  }
});
function matchVisible(){
  const mark=strip.querySelector('.pdfMatch');
  if(!mark)return false;
  const a=mark.getBoundingClientRect(),b=scroller.getBoundingClientRect();
  return a.bottom>b.top&&a.top<b.bottom&&a.left<b.right&&a.right>b.left;
}
function drawMatch(slot){
  if(!match||match.page!==slot.number)return;
  const rects=match.rects.map(r=>oriented(r,rotation));
  for(const r of rects){
    const mark=document.createElement('span');mark.className='pdfMatch';
    mark.setAttribute('aria-hidden','true');
    Object.assign(mark.style,{left:r.x0*100+'%',top:r.y0*100+'%',width:(r.x1-r.x0)*100+'%',height:(r.y1-r.y0)*100+'%'});
    slot.el.append(mark);
  }
  if(!match.center||slot!==current||!rects.length)return;
  match.center=false;
  const r=rects[0],y=layout.top(slot.number)+pageGap+slot.height*(r.y0+r.y1)/2;
  showPages(y-scroller.clientHeight/2,slot.number);
  scroller.scrollLeft=slot.el.offsetLeft+pageGap+slot.width*(r.x0+r.x1)/2-scroller.clientWidth/2;
}
function page(n,fromSearch=false){
  if(!fromSearch){find.interrupt();if(match)match.center=false;}
  if(!layout)return;
  editingPage=false;
  n=clamp(Math.round(n)||1,1,doc.numPages);$('page').value=n;
  if(pointer)cancelGesture();
  showPages(layout.top(n),n);
}
function zoomBy(v){if(!current)return;const f=zoom??current.cssScale*3/4;zoom=clamp(f*v,.15,5);rebuild();}
$('next').onclick=()=>page(pageNumber+1);$('prev').onclick=()=>page(pageNumber-1);
$('page').oninput=()=>{editingPage=true;};
$('page').onblur=()=>{editingPage=false;$('page').value=pageNumber;};
$('page').onchange=()=>page(Number($('page').value));$('page').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();page(Number($('page').value));scroller.focus();}};
$('minus').onclick=()=>zoomBy(1/1.25);$('plus').onclick=()=>zoomBy(1.25);
$('fit').onclick=()=>{zoom=null;rebuild();};$('rotate').onclick=()=>{rotation=(rotation+1)%4;rebuild();};
// A newer interaction in this frame supersedes a handoff still in flight.
let focusVersion=0;
for(const name of ['pointerdown','keydown','focusin','blur'])
  window.addEventListener(name,()=>{focusVersion++;},true);
function focusBoard(e){
  if(e.isTrusted)notify('focusBoard',{version:++focusVersion});
}
$('focusBoard').onclick=focusBoard;
$('close').onclick=e=>{if(e.isTrusted)notify('close');};
$('clear').onclick=()=>{setBox(null,true);scroller.focus();};
$('select').onclick=e=>{if(!e.isTrusted||!current||!permitted||busy)return;setBox({x0:.25,y0:.25,x1:.75,y1:.75},true);body.focus();};
new ResizeObserver(()=>{
  if(!layout)return;
  if(paneWidth!==scroller.clientWidth||paneHeight!==innerHeight){
    clearTimeout(resizeTimer);resizeTimer=setTimeout(rebuild,100);
  }else showPages(scrollY(),pageNumber);
}).observe(scroller);
function point(e){
  const b=surface.getBoundingClientRect();
  return {x:clamp((e.clientX-b.left)/b.width),y:clamp((e.clientY-b.top)/b.height)};
}
strip.addEventListener('pointerdown',e=>{
  if(!e.isTrusted||!current||pointer||!e.isPrimary||(e.button!==0&&e.button!==1))return;
  if(space||e.button===1){
    e.preventDefault();pointer={kind:'pan',id:e.pointerId,x:e.clientX,y:e.clientY,sx:scroller.scrollLeft,sy:scroller.scrollTop};
    strip.setPointerCapture(e.pointerId);strip.classList.add('panning');return;
  }
  const target=slots.get(Number(e.target.closest('.pdfPage')?.dataset.page));
  if(!target?.bitmap)return;
  activate(target);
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
    try{strip.setPointerCapture(e.pointerId);}catch{}
    return;
  }
  const p=point(e);e.preventDefault();const prev=shown();
  pointer={kind:corner?'resize':'new',id:e.pointerId,original:prev,start:p,anchor:corner&&prev?fixedCorner(prev,corner):p,corner};
  strip.setPointerCapture(e.pointerId);scroller.focus({preventScroll:true});
  if(!corner)setBox(null);
});
strip.addEventListener('pointermove',e=>{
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
strip.addEventListener('pointerup',e=>{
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
strip.addEventListener('pointercancel',e=>{if(e.isTrusted&&pointer?.id===e.pointerId)cancelGesture();});
strip.addEventListener('lostpointercapture',e=>{if(e.isTrusted&&pointer?.id===e.pointerId)cancelGesture();});
function validRelease(g,r){
  return !!g.gesture&&r?.primary===true&&r.button===0&&r.buttons===0&&r.pid===g.gesture.pid&&r.pointerType===g.gesture.pointerType&&
    Number.isFinite(r.at)&&r.at>=g.gesture.at-3&&r.at<=g.gesture.at+POINTER_TTL&&r.at<=epochNow()+3;
}
function issueGrant(anchorX=.5,anchorY=.5,gesture=null){
  if(!current||busy||!permitted||!valid(shown())||cropTask)return null;
  expire();const token=crypto.randomUUID();grant={token,page:current,box:{...shown()},expires:performance.now()+(gesture?POINTER_TTL:90000),
    generation,rotation,zoom,anchorX:clamp(anchorX),anchorY:clamp(anchorY),gesture};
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
  if(!e.isTrusted||e.defaultPrevented||e.isComposing||e.keyCode===229)return;
  if(e.code==='KeyP'&&e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();focusBoard(e);return;}
  if(e.metaKey||e.ctrlKey||e.altKey||e.target?.matches('input,summary'))return;
  if(e.code==='Space'&&!e.target?.closest('button,details')){e.preventDefault();space=true;strip.classList.add('pan');return;}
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
function unpan(){space=false;strip.classList.remove('pan');}
document.addEventListener('keyup',e=>{if(e.code==='Space')unpan();});window.addEventListener('blur',()=>{unpan();if(pointer)cancelGesture();});
// Source data crosses only the authenticated PDF port. Coordinates are
// relative to the displayed page, not its raster, scrollbar or screen.
async function revealCrop(source){
  const {page:n,box,rotation:turns,zoom:scale}=source||{},d=doc;
  if(!d||!layout||!permitted||!Number.isInteger(n)||n<1||n>d.numPages||!valid(box)||
    !Number.isInteger(turns)||turns<0||turns>3||!(scale===null||Number.isFinite(scale)&&scale>=.15&&scale<=5))
    throw Error('The original crop region is unavailable.');
  // Measure before positioning: unseen pages may not match the cover.
  const target=await d.getPage(n);
  if(doc!==d)throw Error('A different PDF was opened.');
  const unit=target.getViewport({scale:1});
  layout.measure(n,unit.width,unit.height);
  if(rotation!==turns||zoom!==scale){rotation=turns;zoom=scale;rebuild();}
  page(n);
  const slot=current;
  showPages(layout.top(n)+pageGap+slot.height*(box.y0+box.y1)/2-scroller.clientHeight/2,n);
  scroller.scrollLeft=Math.max(0,slot.width*(box.x0+box.x1)/2-layout.width/2);
  setBox(box);
  // Painting is bounded to two jobs, so this slot may still be queued.
  // Resolve on paint or eviction. A later user scroll must always win.
  if(!slot.bitmap&&!slot.error)await new Promise(resolve=>{slot.finishReveal=resolve;});
  if(doc!==d||current!==slot||!slot.bitmap)throw Error('The original crop page is no longer visible.');
  status('Source on page '+n+'. Drag the selection to reuse it.');
  return true;
}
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
      width:out.logicalWidth,height:out.logicalHeight,anchorX:g.anchorX,anchorY:g.anchorY,
      source:{page:g.page.number,box:g.box,rotation:g.rotation,zoom:g.zoom}};
  }finally{finishCanvas(canvas);if(cropTask===rt)cropTask=null;if(cropPointerToken===g.token)cropPointerToken=null;}
}
async function request(m){
  if(m?.op==='close'){void reset();port?.close();port=null;return;}
  if(m?.op==='cancelPointer'&&typeof m.token==='string'){cancelTransfer(m.token);return;}
  if(!m||!Number.isSafeInteger(m.id)||m.id<1)return;
  const p=port;
  try{
    let val;if(m.op==='open')val=await openPDF(m.value);
    else if(m.op==='confirmFocus')val=m.value===focusVersion&&document.hasFocus();
    else if(m.op==='stepPage'){
      if(m.value!==1&&m.value!==-1)throw Error('Invalid PDF page step.');
      if(layout&&!pointer&&!cropTask){
        syncScroll();
        const next=pageNumber+m.value;
        if(next>=1&&next<=doc.numPages)page(next);
      }
      val=pageNumber;
    }
    else if(m.op==='rename'){
      const name=String(m.value?.name||'Reference.pdf').split(/[\\/]/).pop().slice(0,180);
      $('name').textContent=name;$('name').title=name;val=true;
    }else if(m.op==='take')val=await takeCrop(m.value);
    else if(m.op==='revealCrop')val=await revealCrop(m.value);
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
