/* The lens never owns editable text. It projects a readonly replica of the
 * native textarea's layout, and sends only a native selection/caret change
 * back to that exact renderer. No scene mutations, input synthesis or editor
 * discovery across panes. */
(() => {
  "use strict";
  const WYSIWYG="textarea.excalidraw-wysiwyg", LIMIT=64_000;
  const finite=Number.isFinite, eol=s=>s.replace(/\r\n?/g,"\n");
  const segmenter=typeof Intl.Segmenter==="function"?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null;
  function boundaries(value){
    return segmenter?[...Array.from(segmenter.segment(value),s=>s.index),value.length]:[0,value.length];
  }
  function lower(list,n){
    let l=0,r=list.length;
    while(l<r){const i=(l+r)>>>1;if(list[i]<n)l=i+1;else r=i;}
    return l;
  }
  function nearBoundary(list,index){
    const i=lower(list,index);
    if(i===0)return list[0];
    if(i>=list.length)return list[list.length-1];
    return index-list[i-1]<list[i]-index?list[i-1]:list[i];
  }
  function folded(value,tabs=false){
    // Native wrap can normalize decomposed characters, and stored canvas text
    // can expand legacy tabs. Map each transformed position back to the
    // original UTF-16 boundary before addressing the actual textarea.
    const marks=boundaries(value),offsets=[0];
    let stream="";
    for(let i=1;i<marks.length;i++){
      const start=marks[i-1],end=marks[i],cluster=value.slice(start,end);
      const part=tabs&&cluster==="\t"?"        ":cluster.normalize("NFC");
      stream+=part;
      for(let j=1;j<=part.length;j++)offsets.push(j*2<part.length?start:end);
    }
    return {stream,offsets};
  }
  function offsetMap(original,rendered){
    const source=eol(original),display=eol(rendered);
    if(source===display){
      const cuts=boundaries(source);
      return {source,at:n=>nearBoundary(cuts,n)};
    }
    function match(tabs){
      const a=folded(source,tabs),b=folded(display);
      const target=b.stream,offsets=[];
      let si=0,ti=0;
      // Match the actual stored/rendered visual lines, not a new wrapping
      // pass with potentially different fonts. Only soft breaks and their
      // discarded horizontal spaces may be skipped, never visible glyphs.
      for(const line of target.split("\n")){
        while(!a.stream.startsWith(line,si)&&/[ \t]/u.test(a.stream[si]||""))++si;
        if(!a.stream.startsWith(line,si))return null;
        for(let j=0;j<=line.length;j++)offsets[ti+j]=a.offsets[si+j];
        si+=line.length;ti+=line.length;
        if(ti<target.length){
          ++ti;
          let end=si;
          while(/[ \t]/u.test(a.stream[end]||""))++end;
          if(a.stream[end]==="\n")si=end+1;
        }
      }
      if(a.stream.slice(si).trim())return null;
      // At the internal code units of a displayed grapheme, choose a whole
      // source grapheme even if either string used a different normalization.
      const displayCuts=boundaries(display),displayToFold=new Map([[0,0]]);
      for(let i=1,j=0;i<displayCuts.length;i++){
        j+=display.slice(displayCuts[i-1],displayCuts[i]).normalize("NFC").length;
        displayToFold.set(displayCuts[i],j);
      }
      return {source,at:n=>offsets[displayToFold.get(nearBoundary(displayCuts,n))]};
    }
    return match(false)||match(true);
  }
  function editingId(a){
    const e=a?.editingTextElement||a?.editingElement;
    return e?.type==="text"?e.id:null;
  }
  function labelFor(elements,active){
    // Exactly one logical object. Its caption is part of that object, not a
    // second selected item. Do not guess which label a multi-selection meant.
    if(!Array.isArray(elements)||elements.length<1||elements.length>2)return null;
    const text=elements.filter(e=>e?.type==="text"&&!e.isDeleted);
    if(text.length!==1)return null;
    const label=text[0];
    if(active&&label.id!==active||label.locked)return null;
    const owner=label.containerId?elements.find(e=>e?.id===label.containerId):null;
    if(label.containerId&&(!owner||owner.locked||owner.isDeleted||
      !owner.boundElements?.some(b=>b.type==="text"&&b.id===label.id)))return null;
    if(elements.length!==(owner?2:1))return null;
    return {label,owner};
  }
  // Affine layout in CSS pixels. A rotated element's client rect is the
  // bounding rectangle, not the transformed top-left corner.
  function rectOrigin(rect,w,h,[a,b,c,d]){
    return [rect.left-Math.min(0,a*w)-Math.min(0,c*h),rect.top-Math.min(0,b*w)-Math.min(0,d*h)];
  }
  function unproject([x,y],[a,b,c,d,tx,ty]){
    const det=a*d-b*c;if(!det)return [NaN,NaN];
    return [(d*(x-tx)-c*(y-ty))/det,(a*(y-ty)-b*(x-tx))/det];
  }
  function textareaPose(rect,w,h,m,a,scale,project){
    const z=a.zoom?.value;
    if(![w,h,z,scale,...m].every(finite)||w<0||h<0||z<=0||scale<=0)return null;
    const [x,y]=rectOrigin(rect,w,h,m),sx=(x-(a.offsetLeft||0))/z-(a.scrollX||0),sy=(y-(a.offsetTop||0))/z-(a.scrollY||0);
    const target=project(sx,sy),ratio=scale/z;
    return [m[0]*ratio,m[1]*ratio,m[2]*ratio,m[3]*ratio,...target];
  }
  function idlePose(x,y,w,h,angle,s,project){
    const cos=Math.cos(angle),sin=Math.sin(angle),u=w/2,v=h/2;
    const origin=project(x+u-cos*u+sin*v,y+v-sin*u-cos*v);
    return [s*cos,s*sin,-s*sin,s*cos,...origin];
  }
  const px=n=>`${n}px`;
  const typography=["fontFamily","fontSize","fontWeight","fontStyle","fontStretch","fontVariant","fontKerning",
    "fontFeatureSettings","fontVariationSettings","lineHeight","direction","textAlign","textIndent",
    "letterSpacing","wordSpacing","tabSize","whiteSpace","wordBreak","overflowWrap","textRendering","hyphens"];
  let highlights=0;
  function install({root,api,stage,requestRender}){
    const doc=root.ownerDocument,win=doc?.defaultView;
    if(!win||stage.ownerDocument!==doc)return null;
    const zone=doc.createElement("div"),ink=doc.createElement("div"),cursor=doc.createElement("span"),
      sentinel=doc.createElement("span"),text=doc.createTextNode(""),style=doc.createElement("style");
    zone.className="exr-magnifier-label";zone.setAttribute("data-exr-magnifier-label","");zone.setAttribute("data-exr-ui","");
    ink.className="exr-magnifier-text";ink.setAttribute("aria-hidden","true");
    cursor.className="exr-magnifier-caret";cursor.setAttribute("data-exr-magnifier-caret","");
    cursor.setAttribute("aria-hidden","true");cursor.hidden=true;
    sentinel.textContent="\u200b";sentinel.hidden=true;
    ink.append(text,sentinel);zone.append(ink,cursor);stage.append(style,zone);
    const highlightName=`exr-lens-label-selection-${++highlights}`;
    style.textContent=`::highlight(${highlightName}){background-color:rgb(123 100 220 / 36%)}`;
    const registry=win.CSS?.highlights,highlight=registry&&win.Highlight?new win.Highlight():null,
      motion=win.matchMedia?.("(prefers-reduced-motion: reduce)");
    Object.assign(zone.style,{position:"absolute",left:"0",top:"0",transformOrigin:"0 0",pointerEvents:"auto",
      cursor:"text",touchAction:"manipulation",padding:"0",margin:"0",border:"0"});
    Object.assign(ink.style,{display:"block",position:"absolute",inset:"0",minWidth:"0",minHeight:"0",
      padding:"0",margin:"0",border:"0",background:"transparent"});
    Object.assign(cursor.style,{position:"absolute",pointerEvents:"none",background:"currentColor",borderRadius:"1px"});
    zone.hidden=true;
    let view=null,record=null,watching=null,frame=0,layoutDirty=false,notice=0,disposed=false,
      selectionKey=null,blink=null,gesture=null,pending=null,liveId=null,idleKey=null;
    const range=doc.createRange(),composing=new WeakSet();
    const observer=typeof win.MutationObserver==="function"?new win.MutationObserver(()=>schedule(true)):null;
    const active=()=>!disposed&&!!view&&root.isConnected&&stage.isConnected&&!root.closest?.("[inert]")&&!doc.hidden;
    const aNow=()=>api.getAppState();
    const textarea=()=>root.querySelector(WYSIWYG);
    const setObserved=t=>{
      if(watching===t)return;
      observer?.disconnect();watching=t;
      if(t)observer?.observe(t,{attributes:true,attributeFilter:["style","dir","class"]});
    };
    function setLive(id){
      if(liveId===id)return;
      liveId=id;
      // Let the renderer suppress glyphs, not label geometry. Callbacks may
      // synchronously reenter update(); defer and coalesce the mode change.
      if(!notice)notice=win.requestAnimationFrame(()=>{notice=0;if(!disposed&&view)requestRender?.();});
    }
    function clearSelection(){
      blink?.cancel();blink=null;cursor.hidden=true;
      highlight?.clear();registry?.delete(highlightName);selectionKey=null;
    }
    function hide(){
      if(record){record=null;clearSelection();}
      zone.hidden=true;gesture=null;setObserved(null);setLive(null);
    }
    function schedule(layout=false){
      if(!active())return;
      layoutDirty||=layout;
      if(!frame)frame=win.requestAnimationFrame(()=>{
        frame=0;const refreshLayout=layoutDirty;layoutDirty=false;
        if(refreshLayout)refresh();else paintSelection();
      });
    }
    function footprint(style,t){
      const sizes=axis=>{
        const raw=parseFloat(style[axis]),pad=axis==="width"?["Left","Right"]:["Top","Bottom"];
        const extra=style.boxSizing==="border-box"?0:pad.reduce((sum,p)=>sum+(parseFloat(style["padding"+p])||0)+(parseFloat(style["border"+p+"Width"])||0),0);
        return finite(raw)?raw+extra:(axis==="width"?t.offsetWidth:t.offsetHeight);
      };
      return [sizes("width"),sizes("height")];
    }
    function getLiveLayout(t,a){
      const cs=win.getComputedStyle(t),[w,h]=footprint(cs,t),rect=t.getBoundingClientRect();
      let m;
      try{m=new win.DOMMatrixReadOnly(cs.transform==="none"?undefined:cs.transform);}
      catch{return null;}
      if(!m.is2D||rect.width<=0||rect.height<=0)return null;
      const pose=textareaPose(rect,w,h,[m.a,m.b,m.c,m.d],a,view.renderScale,view.sceneToLens);
      const lh=parseFloat(cs.lineHeight)||parseFloat(cs.fontSize)*1.25;
      if(!pose?.every(finite)||!finite(lh)||lh<=0)return null;
      return {pose,w:Math.max(1,w),h:Math.max(lh,h),lh,css:Object.fromEntries(typography.map(k=>[k,cs[k]])),
        padding:cs.padding,color:cs.color||"currentColor",opacity:cs.opacity,bidi:t.dir==="auto"?"plaintext":cs.unicodeBidi};
    }
    function getIdleLayout(label,owner){
      const helper=globalThis.RevFitMetrics?.magnifierText;
      if(!helper)return null;
      const map=new Map([[label.id,label]]);
      if(owner)map.set(owner.id,owner);
      let p;try{p=helper(label,map);}catch{return null;}
      const w=Math.max(1,label.width),lh=label.fontSize*label.lineHeight,h=Math.max(lh,label.height);
      if(![p.x,p.y,p.angle,w,lh,h].every(finite)||lh<=0)return null;
      const pose=idlePose(p.x,p.y,w,h,p.angle,view.renderScale,view.sceneToLens);
      if(!pose.every(finite))return null;
      return {pose,w,h,lh,font:p.font,css:{lineHeight:px(lh),direction:p.direction,
        textAlign:label.textAlign||"left",whiteSpace:"pre",wordBreak:"normal",overflowWrap:"normal"},
        color:"transparent",opacity:"1",padding:"0",bidi:"normal"};
    }
    function applyLayout(next){
      const {value,layout:L,t}=next,old=record;
      const key=JSON.stringify(L);
      if(old?.layoutKey!==key){
        zone.style.width=px(L.w);zone.style.height=px(L.h);
        zone.style.transform=`matrix(${L.pose.join(",")})`;
        ink.style.font=L.font||"";
        // A previous native font can have non-default longhands. Clear them
        // before setting the new idle shorthand or new live layout.
        if(!L.font)for(const k of typography)ink.style[k]="";
        Object.assign(ink.style,L.css,{padding:L.padding,color:L.color,opacity:L.opacity,unicodeBidi:L.bidi,
          boxSizing:"border-box"});
        cursor.style.color=t&&!/^(transparent|rgba\(.+,\s*0\))$/i.test(L.color)?L.color:"currentColor";
      }
      if(old?.value!==value){text.data=value;sentinel.hidden=!!value&&!value.endsWith("\n");}
      if(old?.t!==t||old?.label.id!==next.label.id||!old){
        if(t){zone.tabIndex=-1;zone.removeAttribute("role");zone.setAttribute("aria-hidden","true");zone.removeAttribute("aria-label");}
        else{zone.tabIndex=0;zone.setAttribute("role","button");zone.removeAttribute("aria-hidden");
          zone.setAttribute("aria-label","Edit selected text");}
      }
      record={...next,layoutKey:key,cuts:old?.value===value?old.cuts:null};
      zone.hidden=false;
      if(old?.value!==value||old?.layoutKey!==key||old?.t!==t)selectionKey=null;
    }
    function refresh(){
      if(!active()){
        hide();return;
      }
      const a=aNow(),id=editingId(a),target=labelFor(view.elements,id);
      if(!target||a.viewModeEnabled||a.openDialog||a.isLoading){
        hide();return;
      }
      const {label,owner}=target;
      const t=id?textarea():null;
      setObserved(t);
      if(id&&!t){hide();return;}
      const original=label.originalText??label.text;
      if(typeof original!=="string"||original.length>LIMIT){hide();return;}
      const value=t?t.value:eol(label.text??original);
      if(value.length>LIMIT){hide();return;}
      const mapped=t?null:(record&&!record.t&&record.value===value&&record.original===original?record.mapped:offsetMap(original,value));
      const layout=t?getLiveLayout(t,a):getIdleLayout(label,owner);
      if(!layout||(!t&&!mapped)){hide();return;}
      applyLayout({label,owner,original,t,value,layout,mapped});
      setLive(t?id:null);applyPending();paintSelection();
    }
    function clientMatrix(){
      const r=record,stageRect=stage.getBoundingClientRect();
      // The overlay and the bitmap share the same CSS origin. Allow a parent
      // scale (e.g. shell animation), without measuring rotated glyph boxes
      // as though the zoomed/rotated text were axis-aligned.
      const x=stage.clientWidth?stageRect.width/stage.clientWidth:1,
        y=stage.clientHeight?stageRect.height/stage.clientHeight:1;
      const [a,b,c,d,tx,ty]=r.layout.pose;
      return [a*x,b*y,c*x,d*y,stageRect.left+tx*x,stageRect.top+ty*y];
    }
    function caretPoint(pos,m){
      const node=!sentinel.hidden&&pos===text.length?sentinel.firstChild:text;
      const offset=node===text?pos:0;
      range.setStart(node,offset);range.setEnd(node,offset);
      const rect=range.getBoundingClientRect();
      if(!rect.width&&!rect.height)return null;
      return unproject([(rect.left+rect.right)/2,(rect.top+rect.bottom)/2],m);
    }
    function paintSelection(){
      const t=record?.t;
      if(!t||doc.activeElement!==t||!t.isConnected||!doc.hasFocus()){
        if(selectionKey!==null||!cursor.hidden||highlight?.size)clearSelection();return;
      }
      const s=t.selectionStart,e=t.selectionEnd;
      if(s===null||e===null||t.value!==record.value)return;
      const key=s+":"+e+":"+t.selectionDirection;
      if(key===selectionKey)return;selectionKey=key;
      blink?.cancel();blink=null;
      highlight?.clear();registry?.delete(highlightName);
      if(s!==e){
        cursor.hidden=true;
        if(highlight){const selected=doc.createRange();selected.setStart(text,s);selected.setEnd(text,e);
          highlight.add(selected);registry.set(highlightName,highlight);}
        return;
      }
      const local=caretPoint(s,clientMatrix());
      if(!local?.every(finite)){cursor.hidden=true;return;}
      const h=record.layout.lh*.88;
      Object.assign(cursor.style,{left:px(local[0]),top:px(local[1]-h/2),width:px(1.45/view.renderScale),height:px(h)});
      cursor.hidden=false;
      if(!motion?.matches&&typeof cursor.animate==="function")blink=cursor.animate(
        [{opacity:1,offset:0},{opacity:1,offset:.55},{opacity:0,offset:.551},{opacity:0,offset:1}],
        {duration:1050,iterations:Infinity});
    }
    function cuts(){return record.cuts??=boundaries(record.value);}
    function domHit(x,y){
      const tree=zone.getRootNode();
      const pos=doc.caretPositionFromPoint?.(x,y,tree===doc?undefined:{shadowRoots:[tree]});
      if(pos?.offsetNode===text)return pos.offset;
      if(pos?.offsetNode===sentinel.firstChild)return text.length;
      // Chromium also supports the older API. Retargeted ranges and anything
      // outside this mirror are not usable (never inspect a sibling editor).
      const r=doc.caretRangeFromPoint?.(x,y);
      if(r?.startContainer===text)return r.startOffset;
      if(r?.startContainer===sentinel.firstChild)return text.length;
      return null;
    }
    function hit(x,y){
      const list=cuts(),m=clientMatrix(),target=unproject([x,y],m);
      if(!target.every(finite))return null;
      let actual=null;
      try{actual=domHit(x,y);}catch{/* Engine returned no DOM caret. */}
      if(actual!==null){
        // If an engine reports a code unit inside a multi-codepoint grapheme,
        // prefer the visually nearest whole break, not half of an emoji.
        const i=lower(list,actual);
        if(list[i]===actual||i===0)return list[i];
        const a=caretPoint(list[i-1],m),b=caretPoint(list[i],m);
        return a&&b&&Math.hypot(target[0]-a[0],target[1]-a[1])<Math.hypot(target[0]-b[0],target[1]-b[1])?list[i-1]:list[i];
      }
      // A click in the short part of a line, or at an empty terminal line,
      // may yield only the enclosing block. Search browser Range positions
      // by visual line (monotone Y), then use the nearest shaped position.
      const pos=new Map(),point=i=>{
        if(!pos.has(i))pos.set(i,caretPoint(list[i],m));
        return pos.get(i);
      };
      const byY=y0=>{
        let lo=0,hi=list.length;
        while(lo<hi){const mid=(lo+hi)>>>1;if((point(mid)?.[1]??Infinity)<y0)lo=mid+1;else hi=mid;}
        return lo;
      };
      const i=Math.min(list.length-1,byY(target[1]));
      const a=point(Math.max(0,i-1)),b=point(i);
      const nearest=!a?b:!b?a:Math.abs(target[1]-a[1])<=Math.abs(target[1]-b[1])?a:b;
      if(!nearest)return null;
      const tolerance=record.layout.lh*.42;
      const start=byY(nearest[1]-tolerance),end=Math.min(list.length,byY(nearest[1]+tolerance));
      let best=null,distance=Infinity;
      // Bound a fallback in absurdly long single-line labels. In normal
      // layout the exact browser hit above succeeds for text itself.
      if(end-start>1024){
        const first=point(start),last=point(end-1);
        if(!first||!last)return list[i];
        return Math.abs(first[0]-target[0])<=Math.abs(last[0]-target[0])?list[start]:list[end-1];
      }
      for(let j=start;j<end;j++){
        const p=point(j);if(!p)continue;
        const d=Math.abs(p[0]-target[0]);
        if(d<distance){best=list[j];distance=d;}
      }
      return best??list[i];
    }
    function applyPending(){
      if(!pending)return;
      const p=pending;
      if(p.until<win.performance.now()){pending=null;return;}
      const t=textarea();
      if(editingId(aNow())!==p.id||t!==doc.activeElement||!t?.isConnected)return;
      pending=null;
      // If text changed since the idle bitmap, don't guess what that old
      // offset means in the replacement. The native editor keeps its own
      // default selection in that case.
      if(t.value!==p.source)return;
      t.setSelectionRange(p.offset,p.offset);
    }
    function selectAt(offset,shift=false){
      const r=record;
      if(!active()||!r||!Number.isInteger(offset))return false;
      const a=aNow();
      if(a.viewModeEnabled||a.isLoading||a.openDialog||a.selectedLinearElement?.isEditing||
        a.editingLinearElement?.isEditing||a.activeEmbeddable?.state==="active")return false;
      if(r.t){
        const t=textarea();
        if(t!==r.t||editingId(a)!==r.label.id||t.value!==r.value||composing.has(t))return false;
        const anchor=shift?(t.selectionDirection==="backward"?t.selectionEnd:t.selectionStart):offset;
        t.focus({preventScroll:true});
        t.setSelectionRange(Math.min(anchor,offset),Math.max(anchor,offset),offset<anchor?"backward":"forward");
        paintSelection();return true;
      }
      if(textarea()||editingId(a)||!["selection","lasso"].includes(a.activeTool?.type||"selection"))return false;
      const ids=Object.keys(a.selectedElementIds||{}).filter(id=>a.selectedElementIds[id]);
      if(ids.length!==1||ids[0]!==((r.owner||r.label).id)||a.lockedMultiSelections?.[ids[0]])return false;
      const current=api.getSceneElementsMapIncludingDeleted?.()||new Map(api.getSceneElements().map(e=>[e.id,e]));
      const label=current.get(r.label.id),owner=r.owner&&current.get(r.owner.id),value=label?.originalText??label?.text;
      if(label?.type!=="text"||label.isDeleted||label.locked||typeof value!=="string"||eol(value)!==r.mapped.source||
        r.owner&&(!owner||owner.isDeleted||owner.locked||label.containerId!==owner.id||
          !owner.boundElements?.some(b=>b.type==="text"&&b.id===label.id))||!r.owner&&label.containerId)return false;
      const p=r.mapped.at(offset);
      if(!Number.isInteger(p))return false;
      pending={id:r.label.id,source:r.mapped.source,offset:p,until:win.performance.now()+800};
      root.focus({preventScroll:true});
      // Same native Enter path as editing the selected drawing item, only for
      // an existing caption or free text. No synthetic typing or pointer hits.
      root.dispatchEvent(new win.KeyboardEvent("keydown",{key:"Enter",code:"Enter",bubbles:true,cancelable:true,composed:true}));
      applyPending();schedule(true);return true;
    }
    const own=e=>{e.preventDefault();e.stopPropagation();};
    zone.addEventListener("pointerdown",e=>{
      if(!e.isTrusted||e.button!==0||e.isPrimary===false||e.altKey||e.ctrlKey||e.metaKey||!active()||!record)return;
      own(e);gesture={id:e.pointerId,x:e.clientX,y:e.clientY,label:record.label.id,shift:e.shiftKey};
    });
    zone.addEventListener("pointerup",e=>{
      const g=gesture;gesture=null;
      if(!e.isTrusted||!g||e.pointerId!==g.id||record?.label.id!==g.label)return;
      own(e);if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>6||composing.has(textarea()))return;
      // An input or camera callback may be queued; use the current DOM.
      refresh();if(record?.label.id!==g.label)return;
      const offset=hit(e.clientX,e.clientY);
      if(offset!==null)selectAt(offset,g.shift);
    });
    zone.addEventListener("pointerleave",()=>gesture=null);
    zone.addEventListener("pointercancel",()=>gesture=null);
    zone.addEventListener("click",e=>{e.stopPropagation();if(e.isTrusted&&e.detail===0&&!record?.t&&record)selectAt(record.value.length);});
    zone.addEventListener("keydown",e=>{
      if(!e.isTrusted||!["Enter"," "].includes(e.key)||record?.t||!record)return;
      own(e);selectAt(record.value.length);
    });
    const off=[];
    function listen(node,event,fn,capture=false){
      node?.addEventListener(event,fn,capture);off.push(()=>node?.removeEventListener(event,fn,capture));
    }
    const native=e=>e.target?.matches?.(WYSIWYG);
    listen(root,"focusin",e=>{if(native(e)){applyPending();schedule(true);}},true);
    listen(root,"focusout",e=>{if(native(e))schedule(true);},true);
    listen(root,"beforeinput",e=>{if(native(e))pending=null;},true);
    listen(root,"input",e=>{if(native(e)){if(e.isComposing===true)composing.add(e.target);schedule(true);}},true);
    listen(root,"compositionstart",e=>{if(native(e))composing.add(e.target);},true);
    listen(root,"compositionend",e=>{if(native(e)){composing.delete(e.target);schedule(true);}},true);
    listen(root,"keyup",e=>{if(e.target===watching)schedule();},true);
    listen(root,"select",e=>{if(e.target===watching)schedule();},true);
    listen(doc,"selectionchange",()=>{if(watching===doc.activeElement)schedule();});
    listen(doc,"visibilitychange",()=>{if(doc.hidden){clearSelection();gesture=null;pending=null;}else schedule(true);});
    listen(win,"focus",()=>schedule());
    listen(win,"blur",()=>{clearSelection();gesture=null;});
    listen(motion,"change",()=>{selectionKey=null;schedule();});
    return {
      update(next){
        view=next;
        if(!next){
          if(frame){win.cancelAnimationFrame(frame);frame=0;}layoutDirty=false;
          idleKey=null;pending=null;hide();return;
        }
        const state=next.appState||aNow();
        if(!editingId(state)&&!pending&&!record?.t&&!state.openDialog&&!state.viewModeEnabled){
          // While idle this overlay is scene-space only. Native pan/zoom
          // notifications must not schedule layout on an unchanged preview.
          const pair=labelFor(next.elements,null),l=pair?.label,o=pair?.owner;
          const key=l?JSON.stringify([l.id,l.version,l.versionNonce,l.x,l.y,l.angle,l.width,l.height,
            o?.version,o?.versionNonce,o?.angle,next.renderScale,...next.sceneToLens(0,0)]):"no-label";
          if(key===idleKey)return;
          idleKey=key;
        }else{
          idleKey=null;
        }
        schedule(true);
      },
      getEditingId(){return liveId&&record?.t?.isConnected&&editingId(aNow())===liveId?liveId:null;},
      destroy(){
        if(disposed)return;disposed=true;view=null;pending=null;
        if(frame)win.cancelAnimationFrame(frame);if(notice)win.cancelAnimationFrame(notice);
        observer?.disconnect();off.forEach(fn=>fn());clearSelection();zone.remove();style.remove();
      }
    };
  }
  const api=Object.freeze({install,offsetMap,boundaries,nearBoundary,labelFor,rectOrigin,unproject,textareaPose,idlePose});
  Object.defineProperty(globalThis,"RevMagnifierCaret",{value:api,configurable:true});
  if(typeof module==="object"&&module.exports)module.exports=api;
})();
