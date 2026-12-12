// Search only the PDF.js text stream. Offscreen pages need neither a bitmap
// nor a DOM text layer. Page text lives only for counting or locating one hit.
import {clamp,finitePage,valid} from './pdf-pane-geometry.mjs';

const maxRuns=20000,maxChars=262144;
export function fold(text){
  return text.normalize('NFKC').toUpperCase().replace(/[\u00ad\u200b]/gu,'').replace(/\s+/gu,' ');
}

export function occurrences(text,query,ordinal=-1){
  if(!query)return ordinal<0?0:-1;
  let count=0;
  for(let pos=0;(pos=text.indexOf(query,pos))!==-1;pos+=query.length){
    if(count===ordinal)return pos;
    count++;
  }
  return ordinal<0?count:-1;
}

// Store one cumulative count per matching page, not one object per word.
export function lookup(rows,index){
  let lo=0,hi=rows.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(rows[mid].end<=index)lo=mid+1;else hi=mid;
  }
  return lo<rows.length&&index>=0?{page:rows[lo].page,ordinal:index-(rows[lo-1]?.end??0)}:null;
}

export async function readText(page,signal){
  signal.throwIfAborted();
  const viewport=page.getViewport({scale:1});
  finitePage(viewport.width,viewport.height);
  const reader=page.streamTextContent().getReader();
  const cancel=()=>{void reader.cancel(Error('PDF search canceled.')).catch(()=>{});};
  const runs=[],styles=Object.create(null),parts=[];
  let length=0,complete=false;
  signal.addEventListener('abort',cancel,{once:true});
  try{
    for(;;){
      const {done,value}=await reader.read();
      signal.throwIfAborted();
      if(done){complete=true;break;}
      Object.assign(styles,value.styles);
      for(const item of value.items){
        if(typeof item.str!=='string')continue;
        if(runs.length>=maxRuns||length+item.str.length+Number(!!item.hasEOL)>maxChars)throw Error('PDF text limit');
        runs.push({item,start:length});
        parts.push(item.str);length+=item.str.length;
        if(item.hasEOL){parts.push('\n');length++;}
      }
    }
  }finally{
    signal.removeEventListener('abort',cancel);
    if(!complete&&!signal.aborted)cancel();
    reader.releaseLock();
  }
  const raw=parts.join(''),text=fold(raw);
  return {text,raw,styles,runs,viewport};
}

// Translate folded UTF-16 offsets back to original text, including ligatures,
// combining accents, and a phrase spanning multiple lines or font changes.
export function sourceRange(raw,start,end){
  let at=0,from=-1,space=false;
  for(const match of raw.matchAll(/.\p{M}*/gsu)){
    const part=fold(match[0]);
    if(!part)continue;
    if(space&&part===' ')continue;
    space=part===' ';
    if(from<0&&at+part.length>start)from=match.index;
    at+=part.length;
    if(at>=end)return [from,match.index+match[0].length];
  }
  return null;
}

let context;
function fraction(str,i,family){
  if(i<=0)return 0;
  if(i>=str.length)return 1;
  context??=document.createElement('canvas').getContext('2d');
  context.font='100px '+(family||'sans-serif');
  return clamp(context.measureText(str.slice(0,i)).width/context.measureText(str).width||i/str.length);
}

// TextItem.width fixes the length of the whole glyph run. Approximate the
// two interior offsets using PDF.js's font family. The viewport applies the
// crop origin, user unit and intrinsic page rotation to all four corners.
export function rectangles(content,query,ordinal){
  const {text,raw,styles,runs,viewport}=content;
  const hit=occurrences(text,query,ordinal);
  const span=hit<0?null:sourceRange(raw,hit,hit+query.length);
  if(!span)return [];
  const [start,end]=span,rects=[];
  for(const {item,start:base} of runs){
    if(base>=end)break;
    const {str,transform,dir}=item;
    if(base+str.length<=start||!fold(str).trim()||!transform)continue;
    const style=styles[item.fontName]||{};
    const [a,b,c,d,x,y]=transform;
    const angle=Math.atan2(b,a)-(style.vertical?Math.PI/2:0);
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const height=Math.hypot(c,d),width=style.vertical?item.height:item.width;
    const ascent=height*(Number.isFinite(style.ascent)?style.ascent:0.8);
    let x0=1,y0=1,x1=0,y1=0;
    for(const index of [start-base,end-base]){
      const part=fraction(str,index,style.fontFamily);
      const along=width*(dir==='rtl'?1-part:part);
      for(const up of [ascent,ascent-height]){
        const [px,py]=viewport.convertToViewportPoint(x+cos*along-sin*up,y+sin*along+cos*up);
        const u=clamp(px/viewport.width),v=clamp(py/viewport.height);
        x0=Math.min(x0,u);y0=Math.min(y0,v);x1=Math.max(x1,u);y1=Math.max(y1,v);
      }
    }
    // A pathological phrase must not create thousands of overlay nodes.
    if(rects.length>=512)return [];
    if(valid({x0,y0,x1,y1}))rects.push({x0,y0,x1,y1});
  }
  return rects;
}

// The query, text and match geometry never leave this extension frame.
export function installFind({getDocument,reveal}){
  const $=id=>document.getElementById(id);
  const toggle=$('find'),bar=$('findBar'),input=$('findQuery'),count=$('findCount');
  const prev=$('findPrev'),next=$('findNext');
  let session=null,timer=0;
  function cancel(){
    clearTimeout(timer);timer=0;
    session?.scan.abort();session?.seek?.abort();session=null;
    reveal(null);
    count.textContent='';count.removeAttribute('aria-busy');
    prev.disabled=next.disabled=true;
  }
  function close(){
    cancel();input.value='';bar.hidden=true;toggle.setAttribute('aria-expanded','false');
  }
  function open(){
    if(toggle.disabled)return;
    bar.hidden=false;toggle.setAttribute('aria-expanded','true');input.focus();input.select();
  }
  function progress(s){
    if(session!==s)return;
    const messages=[];
    if(s.total)messages.push(s.index<0?s.total+' found':(s.index+1)+' / '+s.total);
    if(!s.done)messages.push('Searching '+s.scanned+' / '+s.pdf.numPages+' pages');
    else if(!s.total)messages.push(s.text?'No matches':s.skipped?'No text found on searched pages':'No searchable text. Scans need OCR.');
    if(s.skipped)messages.push(s.skipped+(s.skipped===1?' page skipped':' pages skipped'));
    if(s.noLocation)messages.push('Highlight unavailable');
    count.textContent=messages.join(' · ');count.setAttribute('aria-busy',String(!s.done));
    prev.disabled=next.disabled=!s.total;
  }
  function interrupt(){
    // A page command while the input is debouncing also wins over auto-jump.
    if(timer)start(false);
    if(!session)return;
    session.auto=false;session.seek?.abort();
  }
  // Lookup is independent of the sequential count. Only re-read the requested
  // page, including after wrapping around a very large number of matches.
  async function select(s,index,alreadyRead){
    if(session!==s||!s.total)return;
    s.auto=false;s.seek?.abort();s.seek=new AbortController();
    const {signal}=s.seek;
    s.index=(index+s.total)%s.total;s.noLocation=false;
    const at=lookup(s.rows,s.index);
    progress(s);
    try{
      const content=alreadyRead||await readText(await s.pdf.getPage(at.page),signal);
      if(signal.aborted||s!==session)return;
      const rects=rectangles(content,s.query,at.ordinal);
      s.noLocation=!rects.length;
      reveal({page:at.page,rects});
    }catch{
      if(signal.aborted||s!==session)return;
      s.noLocation=true;reveal({page:at.page,rects:[]});
    }
    progress(s);
  }
  async function scan(s){
    const {signal}=s.scan;
    let redraw=performance.now();
    for(let n=1;n<=s.pdf.numPages;n++){
      try{
        const content=await readText(await s.pdf.getPage(n),signal);
        if(signal.aborted)return;
        if(content.text.trim())s.text=true;
        const hits=occurrences(content.text,s.query);
        if(hits){
          s.total+=hits;s.rows.push({page:n,end:s.total});
          if(s.auto)void select(s,0,content);
        }
      }catch{
        if(signal.aborted)return;
        s.skipped++;
      }
      s.scanned=n;
      if(performance.now()-redraw>=125){
        progress(s);redraw=performance.now();
      }
    }
    s.done=true;progress(s);
  }
  function start(auto=true){
    clearTimeout(timer);timer=0;
    const pdf=getDocument(),query=fold(input.value).trim();
    if(!pdf||!query||toggle.disabled||bar.hidden)return;
    const s=session={pdf,query,rows:[],total:0,index:-1,skipped:0,scanned:0,auto,scan:new AbortController()};
    progress(s);void scan(s);
  }
  function changed(){
    cancel();
    // Avoid starting a worker stream for every key in a fast burst.
    if(input.value.trim())timer=setTimeout(start,140);
  }
  function move(step){
    if(timer){start();return;}
    const s=session;
    if(s?.total)void select(s,s.index<0?(step>0?0:-1):s.index+step);
  }
  toggle.onclick=()=>{if(bar.hidden)open();else close();};
  $('findClose').onclick=()=>{close();toggle.focus();};
  input.oninput=e=>{if(e.isComposing)cancel();else changed();};
  input.oncompositionend=changed;
  next.onclick=()=>move(1);prev.onclick=()=>move(-1);
  document.addEventListener('keydown',e=>{
    if(!e.isTrusted||e.isComposing||e.keyCode===229||e.defaultPrevented)return;
    if(!toggle.disabled&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.code==='KeyF'){
      e.preventDefault();open();return;
    }
    if(!bar.contains(e.target))return;
    if(e.key==='Escape'){e.preventDefault();close();toggle.focus();}
    else if(e.target===input&&e.key==='Enter'){e.preventDefault();move(e.shiftKey?-1:1);}
  });
  for(const name of ['pointerdown','wheel','keydown'])
    $('scroller').addEventListener(name,interrupt,{passive:true});
  return {
    interrupt,
    reset(){close();toggle.disabled=true;},
    enable(allowed){
      toggle.disabled=!allowed;
      toggle.title=allowed?'Find in PDF (Ctrl or Command + F)':'Search unavailable. This PDF restricts text copying.';
    }
  };
}
