/* One-shot layout for a selected Excalidraw shape and its existing bound label.
 * Works in each editor's own document; never touches file handles or preferences. */
(() => {
  "use strict";
  const defaults = Object.freeze({ paddingEm: 0.55, maxWidthEm: 24, aspectRatio: 1.8 });
  const EPS = 0.0001;
  const FONT_WAIT_MS = 2300;
  const fontNames = new Map([[1,"Virgil"],[2,"Helvetica"],[3,"Cascadia"],[5,"Excalifont"],[6,"Nunito"],[7,"Lilita One"],[8,"Comic Shanns"],[9,"Liberation Sans"],[10,"Assistant"]]);
  const shapes = new Set(["rectangle","ellipse","diamond"]);
  const finite = Number.isFinite;
  const close = (a,b) => finite(a) && finite(b) && Math.abs(a-b) < EPS;
  const clamp = (n,min,max,fall) => finite(n) ? Math.min(max,Math.max(min,n)) : fall;
  const settings = input => ({
    paddingEm: clamp(input?.paddingEm,.25,2,defaults.paddingEm),
    maxWidthEm: clamp(input?.maxWidthEm,8,64,defaults.maxWidthEm),
    aspectRatio: clamp(input?.aspectRatio,1,4,defaults.aspectRatio)
  });
  const fail = code => { const err = Error(code); err.fitReason = code; throw err; };
  const changed = (e,p) => Object.keys(p).some(k => typeof p[k] === "number" ? !close(e[k] ?? (k==="angle"?0:NaN),p[k]) : p[k] !== e[k]);
  const center = e => [e.x+e.width/2,e.y+e.height/2];
  const finiteBox = e => [e.x,e.y,e.width,e.height,e.angle??0].every(finite) && e.width>=0 && e.height>=0;
  const factor = type => type==="diamond" ? .5 : type==="ellipse" ? Math.SQRT1_2 : 1;
  const graphemes = new Intl.Segmenter(undefined,{granularity:"grapheme"});
  const words = new Intl.Segmenter(undefined,{granularity:"word"});
  // A run of Chinese/Japanese/Thai may contain no spaces. Prefer the browser's
  // word boundaries, with Unicode grapheme clusters as a last resort for URLs etc.
  const noSpaces = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  function tokens(para) {
    const out=[];
    for(const run of para.match(/[ \t]+|[^ \t]+/gu)||[]) {
      if(!noSpaces.test(run)){out.push(run);continue;}
      let opening="";
      for(const {segment} of words.segment(run)) {
        if(/^[\p{Ps}\p{Pi}]+$/u.test(segment)){opening+=segment;continue;}
        if(out.length && /^[\p{Pe}\p{Pf}\p{Po}]+$/u.test(segment))out[out.length-1]+=opening+segment;
        else out.push(opening+segment);
        opening="";
      }
      if(opening)out.push(opening);
    }
    return out;
  }
  function wrap(paragraphs, cap, measure) {
    const lines=[]; let splits=0;
    for(const para of paragraphs) {
      let line="",gap="";
      for(const word of para){
        if(/^[ \t]+$/u.test(word)){gap+=word;continue;}
        const candidate=line+gap+word;
        if(measure(candidate)<=cap){line=candidate;gap="";continue;}
        if(line){lines.push(line);line="";gap="";}
        // Spaces at a deliberate paragraph start are part of its indentation.
        const token=gap+word;gap="";
        if(measure(token)<=cap){line=token;continue;}
        for(const {segment} of graphemes.segment(token)) {
          if(line && measure(line+segment)>cap){lines.push(line);line="";splits++;}
          line+=segment;
        }
      }
      // A soft wrap may elide its break space; the complete logical text,
      // including trailing whitespace, always remains in originalText.
      lines.push(line+gap);
    }
    return {lines,splits};
  }
  function cssFont(el) {
    const family = fontNames.get(el.fontFamily);
    if(!family)fail("unsupportedFont");
    const stack = el.fontFamily===5 ? '"Excalifont","Xiaolai",sans-serif,"Segoe UI Emoji"'
      : el.fontFamily===2 ? '"Helvetica",Arial,sans-serif,"Segoe UI Emoji"'
      : '"'+family+'",'+([3,8].includes(el.fontFamily)?"monospace":"sans-serif")+',"Segoe UI Emoji"';
    return el.fontSize+"px "+stack;
  }
  function makeMeasurer(doc) {
    const ctx=doc?.createElement("canvas")?.getContext("2d");
    if(!ctx)fail("noTextMeasurer");
    if("textRendering" in ctx)ctx.textRendering="optimizeLegibility";
    ctx.textAlign="left";
    ctx.textBaseline="alphabetic";
    const fonts=doc?.fonts, caches=new Map(), pending=new Map();
    const registered=fonts&&typeof fonts[Symbol.iterator]==="function"?new Set(Array.from(fonts,face=>
      String(face.family).trim().replace(/^['"]|['"]$/g,"").toLowerCase())):null;
    function measureFor(el,source) {
      if(!finite(el.fontSize)||el.fontSize<1||el.fontSize>1024)fail("unsupportedMetrics");
      const fallback=cssFont(el),native=globalThis.RevFitMetrics;
      const css=native?native.font(el):fallback;
      // Helvetica is intentionally a system family in Excalidraw. The other
      // supported built-ins are native web fonts; check() alone would return
      // true for a missing family and silently measure the fallback.
      if(el.fontFamily!==2&&registered&&!registered.has(fontNames.get(el.fontFamily).toLowerCase()))fail("fontUnavailable");
      if(fonts&&!fonts.check(css,source)){
        // A face already registered in this pane may still be cold if its
        // label is offscreen. Only the known font descriptor and selected
        // text reach the browser's existing registry; no URLs are supplied.
        if(typeof fonts.load==="function"){
          let request=pending.get(el.fontFamily);
          if(!request){request={css,text:[]};pending.set(el.fontFamily,request);}
          request.text.push(source);
        }
        fail("fontLoading");
      }
      ctx.font=css;
      const direction=native?.isRTL?.(source)?"rtl":"ltr";
      ctx.direction=direction;
      const cacheKey=css+";"+direction;
      let cache=caches.get(cacheKey);
      if(!cache){cache=new Map();caches.set(cacheKey,cache);}
      const ink = s=>{
        if(cache.has(s))return cache.get(s);
        const m=ctx.measureText(s);
        // Use advance width for wrapping and native alignment. Ink can extend
        // past that advance (e.g. italic flourishes); reserve its overhang too.
        if(!finite(m.width)||m.width<0)fail("noTextMeasurer");
        const metric={width:m.width,left:m.actualBoundingBoxLeft,right:m.actualBoundingBoxRight,
          ascent:m.actualBoundingBoxAscent,descent:m.actualBoundingBoxDescent,overhang:Math.max(0,
            finite(m.actualBoundingBoxLeft)?m.actualBoundingBoxLeft:0,
            finite(m.actualBoundingBoxRight)?m.actualBoundingBoxRight-m.width:0)};
        if(cache.size<8192)cache.set(s,metric);
        return metric;
      };
      const measure=s=>ink(s).width;
      measure.overhang=s=>ink(s).overhang;
      measure.ink=ink;
      if(native){
        measure.wrap=max=>native.wrap(el,max);
        if(native.baseline)measure.baseline=lineHeight=>native.baseline(el,lineHeight);
      }
      return measure;
    }
    measureFor.waitForFonts = (timeout=FONT_WAIT_MS) => {
      if(!pending.size)return null;
      const queued=[...pending.values()];pending.clear();
      // Each family's actual text covers all registered Unicode-range faces
      // it needs. No generic document readiness wait or font discovery.
      const work=queued.map(request=>Promise.resolve().then(()=>fonts.load(request.css,request.text.join("\n"))));
      let clock;
      const timedOut=new Promise(resolve=>{clock=setTimeout(resolve,Math.max(0,Math.min(FONT_WAIT_MS,timeout)));});
      return Promise.race([Promise.allSettled(work),timedOut]).finally(()=>clearTimeout(clock));
    };
    return measureFor;
  }
  // Native sharp/rounded rectangles share the same fixed label anchor, so
  // even a large box can put left/top-aligned text into the rounded corner.
  // Excalidraw draws a quadratic corner; a circular quarter-arc of equal
  // radius is slightly farther inside at every point and is a safe envelope.
  function roundedInkFits(shape,w,h,actual,ax,ay,lineHeight,measure) {
    const round=shape.roundness,proportional=.25*Math.min(w,h),
      radius=round.type===3?Math.min(round.value??32,proportional):proportional;
    if(!radius)return true;
    const stroke=Math.max(0,finite(shape.strokeWidth)?shape.strokeWidth/2:0);
    const rough=clamp(shape.roughness,0,4,0);
    const spare=stroke+.5+.8*rough+(shape.strokeStyle==="dashed"||shape.strokeStyle==="dotted"?.25:0);
    const baseline=measure.baseline?.(lineHeight);
    const x=5+ax*(w-10-actual.width),y=5+ay*(h-10-actual.height);
    return actual.text.split("\n").every((line,row)=>{
      if(!line.trim())return true;
      const m=measure.ink?.(line), advance=m?.width??measure(line);
      const inkLeft=finite(m?.left)?m.left:measure.overhang?.(line)||0;
      const inkRight=finite(m?.right)?m.right:advance+(measure.overhang?.(line)||0);
      const anchor=x+ax*(actual.width-advance);
      const lineTop=y+row*lineHeight;
      const inkTop=finite(m?.ascent)&&finite(baseline)?baseline-m.ascent:0;
      const inkBottom=finite(m?.descent)&&finite(baseline)?baseline+m.descent:lineHeight;
      // This rectangle contains the entire line's visible ink. Test the pair
      // of coordinates closest to any border, including overhanging glyphs.
      const dx=Math.min(anchor-inkLeft,w-(anchor+inkRight));
      const dy=Math.min(lineTop+inkTop,h-(lineTop+inkBottom));
      return dx+EPS>=spare&&dy+EPS>=spare&&
        (radius<=spare||Math.hypot(Math.max(0,radius-dx),Math.max(0,radius-dy))<=radius-spare+EPS);
    });
  }
  function layout(shape,text,opts,measure,live=false) {
    const source=text.originalText;
    if(typeof source!=="string")fail("missingOriginalText");
    if(!source.trim())fail("emptyText");
    if(source.length>8192)fail("textTooLong");
    const font=text.fontSize;
    if(!finite(font)||font<1||font>1024||!finite(text.lineHeight)||text.lineHeight<=0||text.lineHeight>5)fail("unsupportedMetrics");
    if(!finiteBox(shape)||!finiteBox(text))fail("unsupportedGeometry");
    if(!measure("M"))fail("noTextMeasurer");
    const lineHeight=font*text.lineHeight, pad=Math.max(5,opts.paddingEm*font,(finite(shape.strokeWidth)?shape.strokeWidth:1)/2+1);
    const src=source.replace(/\r\n?/g,"\n").replace(/\t/g,"        ").split("\n");
    const raw=src.map(s=>measure(s||" ")), nat=Math.max(...raw);
    const total=raw.reduce((a,b)=>a+b,0), softCap=font*opts.maxWidthEm;
    const max=Math.min(nat,softCap), fast=live&&typeof measure.wrap==="function";
    const parts=fast?[]:src.map(tokens);
    // Do not break long ordinary words merely to hit a pretty aspect ratio.
    // Words longer than the user's cap and scripts without spaces still wrap.
    let longest=0;
    for(const par of parts)for(const t of par)if(!noSpaces.test(t)&&!/^ +$/.test(t)&&measure(t)<=softCap)longest=Math.max(longest,measure(t));
    const min=Math.min(max,Math.max(font*6,longest));
    const ideal=clamp(Math.sqrt(total*lineHeight*opts.aspectRatio),min,max,max);
    // A live label grows along a hard line up to its configured wrap width.
    // Do not re-optimize the aspect ratio on each letter: that can unwrap an
    // earlier word and then wrap it again while the caret is on another line.
    // The final edit still uses the same balanced layout as one-shot Fit.
    const widths=new Set(live?[max]:[max,min,ideal]);
    if(!live&&max>min)for(const multiplier of [.70,.82,.93,1.08,1.20,1.36,1.55])widths.add(clamp(ideal*multiplier,min,max,max));
    let best=null;
    // A real renderer already has the exact Unicode wrapper and cached font
    // metrics. Live typing has a single target width; don't tokenize a long
    // pasted paragraph twice just to score that sole candidate.
    const first=fast?measure.wrap(max):null;
    if(first)best={lines:first.text.split("\n"),ink:first.width,h:first.height,score:0};
    for(const width of first?[]:widths){
      const {lines,splits}=wrap(parts,width+1e-6,measure);
      const advances=lines.map(s=>measure(s||" ")), ink=Math.max(...advances), h=lineHeight*lines.length;
      const w=ink+2*pad,hh=h+2*pad, ratio=w/hh;
      let score=Math.abs(Math.log(ratio/opts.aspectRatio))+Math.log1p(lines.length)*.025+splits*.14;
      // Ragged endings in a paragraph are preferable to dozens of single-word lines,
      // but avoid an isolated single word when an equally balanced layout exists.
      if(lines.length>1 && src.length===1 && ink>0){
        const last=advances.at(-1)/ink;
        score+=Math.max(0,.36-last)*.62;
      }
      if(!best || score<best.score-1e-8)best={lines,ink,h,score};
    }
    const f=factor(shape.type),rounded=shape.type==="rectangle"&&shape.roundness;
    if(rounded&&(![1,2,3].includes(rounded.type)||
       (rounded.type===3&&rounded.value!=null&&(!finite(rounded.value)||rounded.value<0))))fail("unsupportedGeometry");
    const ax=text.textAlign==="left"?0:text.textAlign==="right"?1:.5;
    const ay=text.verticalAlign==="top"?0:text.verticalAlign==="bottom"?1:.5;
    const getOverhang=lines=>measure.overhang?Math.max(0,...lines.map(s=>measure.overhang(s))):0;
    function clearance(ink,h,overhang) {
      let inset=pad+overhang;
      if(rounded) {
        // Initial balanced layout; check actual ink after native anchors and
        // wrapping are applied, rather than assuming symmetric padding.
        const cornerLoss=1-Math.SQRT1_2, k=.25*cornerLoss;
        const stroke=Math.max(0,finite(shape.strokeWidth)?shape.strokeWidth/2:0);
        const proportional=(k*Math.min(ink,h)+stroke)/(1-2*k);
        const limit=rounded.type===3?(rounded.value??32)*cornerLoss+stroke:Infinity;
        inset=Math.max(inset,Math.min(proportional,limit)+overhang);
      }
      return inset;
    }
    const inset=clearance(best.ink,best.h,getOverhang(best.lines));
    const targetW=live?Math.min(nat+2*inset,softCap+10):best.ink+2*inset;
    // Native bound text has a fixed 5px inset on its anchored edge. If an
    // original line exceeds the configured limit, keep native wrapping under
    // the same requested cap, including when the user selects wide margins.
    const limitW=nat>softCap?(f===1?softCap:Math.floor(softCap))+10:Infinity;
    const nativeSize=size=>(f===1?size:Math.round(size))-10;
    function dimensions(width,extraH=0) {
      let w=Math.min(width,limitW);
      const actual=first&&close(nativeSize(w),max)?first:measure.wrap?measure.wrap(nativeSize(w)):{text:best.lines.join("\n"),width:best.ink,height:best.h};
      if(typeof actual.text!=="string"||![actual.width,actual.height].every(finite)||actual.width<0||actual.height<=0)fail("unsupportedMetrics");
      if(actual.width>nativeSize(w)+.501)w=actual.width+10; // one unbreakable grapheme
      return {w,h:actual.height+2*clearance(actual.width,actual.height,getOverhang(actual.text.split("\n")))+extraH,actual};
    }
    let dim=dimensions(targetW);
    if(rounded) {
      const safe=({w,h,actual})=>roundedInkFits(shape,w,h,actual,ax,ay,lineHeight,measure);
      if(!safe(dim)) {
        let alternative=null;
        // With a centered axis there is usually room to move ink inside the
        // curve without changing either native text alignment. Keep the
        // choice bounded and deterministic, and prefer the least extra space.
        if(ax===.5||ay===.5){
          const amount=clamp(Math.min(dim.w,dim.h)*.25,4,96,24);
          const extraX=ax===.5&&targetW<limitW,extraY=ay===.5;
          for(const multiplier of [.25,.5,1,2]){
            const added=amount*multiplier;
            const trials=[];
            if(extraY)trials.push(dimensions(targetW,added));
            if(extraX)trials.push(dimensions(targetW+added));
            if(extraX&&extraY)trials.push(dimensions(targetW+added,added));
            alternative=trials.find(safe);
            if(alternative)break;
          }
        }
        // When a native anchor puts glyphs across an existing curved edge,
        // never change the user's edge style, alignment, or text to force it.
        if(!alternative)fail("roundedTextEdge");
        dim=alternative;
      }
    }
    const {w:insideW,actual}=dim;
    let insideH=dim.h,outerH=insideH/f;
    if(live){
      // While a native textarea is open, its own height manager can collapse
      // excess padding to the minimum text height (or expand a smaller box).
      // Give both writers one fixed point. Keep the requested extra vertical
      // padding and balanced aspect ratio for submission, in the SAME undo.
      // These are the native computeContainerDimensionForBoundText rules.
      const inner=Math.ceil(actual.height)+10;
      outerH=shape.type==="ellipse"?Math.round(inner*Math.SQRT2):shape.type==="diamond"?2*inner:inner;
      insideH=outerH*f;
      // Do not preview ink outside a rounded corner just to force a compact box.
      if(rounded&&!roundedInkFits(shape,insideW,insideH,actual,ax,ay,lineHeight,measure))fail("roundedTextEdge");
    }
    const outerW=insideW/f,[cx,cy]=center(shape);
    if(![outerW,outerH,cx,cy,cx-outerW/2,cy-outerH/2].every(finite))fail("unsupportedGeometry");
    // Keep the host's existing alignment anchor. Native undo, redo, or the
    // next text edit recalculates this derived position from the container.
    // Ellipse and diamond interiors use rounded widths/heights on that path.
    const availableW=nativeSize(insideW),availableH=nativeSize(insideH);
    const left=cx-insideW/2+5, top=cy-insideH/2+5;
    const pivotX=left+availableW/2,pivotY=top+availableH/2;
    const offsetX=(ax-.5)*(availableW-actual.width),offsetY=(ay-.5)*(availableH-actual.height);
    const angle=shape.angle||0,c=Math.cos(angle),s=Math.sin(angle);
    return {
      shape:{x:cx-outerW/2,y:cy-outerH/2,width:outerW,height:outerH},
      text:{x:pivotX+offsetX*c-offsetY*s-actual.width/2,y:pivotY+offsetX*s+offsetY*c-actual.height/2,
        width:actual.width,height:actual.height,angle,text:actual.text}
    };
  }
  function properArrow(a) {
    return a?.type==="arrow" && !a.locked && !a.elbowed && !a.fixedSegments?.length &&
      !a.boundElements?.length && !a.lastCommittedPoint && close(a.angle||0,0) && finiteBox(a) &&
      Array.isArray(a.points) && a.points.length===2 &&
      a.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(finite)) &&
      close(a.points[0][0],0) && close(a.points[0][1],0) &&
      [a.startBinding,a.endBinding].every(b=>!b || b.mode==null || ["orbit","inside"].includes(b.mode));
  }
  function border(t,dx,dy,w,h) {
    const vx=Math.abs(dx)/(w/2),vy=Math.abs(dy)/(h/2);
    const norm=t==="ellipse"?Math.hypot(vx,vy):t==="diamond"?vx+vy:Math.max(vx,vy);
    return norm>1e-12 ? 1/norm : 0;
  }
  // Preserve the side and the actual gap at the attachment, not a guessed
  // default gap. For an interior binding, preserve its normalized position.
  function resizeEndpoint(point, old, next, binding) {
    const [cx,cy]=center(old), angle=old.angle||0,c=Math.cos(angle),s=Math.sin(angle);
    const dx=point[0]-cx,dy=point[1]-cy;
    let u=dx*c+dy*s,v=-dx*s+dy*c;
    if(binding.mode==="inside"){
      u*=next.width/old.width;v*=next.height/old.height;
    }else{
      const len=Math.hypot(u,v);
      if(len < EPS) return point;
      const ux=u/len,uy=v/len;
      const oldBoundary=border(old.type,ux,uy,old.width,old.height);
      const newBoundary=border(old.type,ux,uy,next.width,next.height);
      const distance=Math.max(0,newBoundary+len-oldBoundary);
      u=distance*ux;v=distance*uy;
    }
    const [nx,ny]=center(next);
    return [nx+u*c-v*s,ny+u*s+v*c];
  }
  const xy=p=>Array.isArray(p)&&p.length===2&&p.every(finite);
  const world=a=>a.points.map(([x,y])=>[a.x+x,a.y+y]);
  const visibleText=s=>s.replace(/\s/g,"");
  // Elbow route interiors are allowed to recalculate, but a manually fixed
  // segment must keep its axis and world lane. Native stores those points
  // relative to the first tip, so raw offsets cannot be compared directly.
  function fixedLanes(segments,x,y,n){
    if(segments==null)return [];
    if(!Array.isArray(segments)||segments.length>n-1)return null;
    const seen=new Set(),out=[];
    for(const s of segments){
      if(!Number.isInteger(s?.index)||s.index<1||s.index>=n||seen.has(s.index)||!xy(s.start)||!xy(s.end))return null;
      const dx=Math.abs(s.start[0]-s.end[0]),dy=Math.abs(s.start[1]-s.end[1]);
      if(dx<=EPS&&dy<=EPS||dx>EPS&&dy>EPS)return null;
      out.push([dx<=EPS?"x":"y",dx<=EPS?x+s.start[0]:y+s.start[1]]);seen.add(s.index);
    }
    return out;
  }
  function projectNativeWire(a,projected,caption){
    const {moveBoundArrow}=globalThis.RevFitMetrics||{};
    if(!moveBoundArrow)return null;
    const previousLanes=a.elbowed?fixedLanes(a.fixedSegments,a.x,a.y,a.points.length):[];
    if(!previousLanes)return null;
    try{
      // Native drag/resize projects both tips and runs the native wrapping
      // algorithm. A self-loop's non-elbow path must keep user waypoints
      // rather than translate them as part of moving its common owner.
      const {geometry:g,text}=moveBoundArrow(a,projected,caption,null,false);
      if(!g||!Array.isArray(g.points)||g.points.length<2||g.points.length>256||(!a.elbowed&&g.points.length!==a.points.length)||
         !g.points.every(xy)||Math.hypot(...g.points[0])>EPS||Math.hypot(...g.points.at(-1))<=EPS||
         !finiteBox({...g,angle:0})||
         (caption&&(!text||!finiteBox({...text,angle:0})||text.height<=0||
          typeof text.text!=="string"||visibleText(text.text)!==visibleText(caption.originalText))))return null;
      const points=world({...a,...g}),before=world(a),last=points.length-1,tail=before.at(-1);
      if(!points.every(xy)||!before.every(xy)||
         (!a.startBinding&&Math.hypot(points[0][0]-before[0][0],points[0][1]-before[0][1])>EPS)||
         (!a.endBinding&&Math.hypot(points[last][0]-tail[0],points[last][1]-tail[1])>EPS))return null;
      if(a.elbowed){
        const lanes=fixedLanes(g.fixedSegments,g.x,g.y,g.points.length);
        if(!lanes||lanes.length!==previousLanes.length||lanes.some(([axis,p],i)=>axis!==previousLanes[i][0]||Math.abs(p-previousLanes[i][1])>EPS)||
           points.some(([x,y],i)=>i&&Math.abs(x-points[i-1][0])>EPS&&Math.abs(y-points[i-1][1])>EPS))return null;
      }else if(points.slice(1,-1).some(([x,y],i)=>Math.hypot(x-before[i+1][0],y-before[i+1][1])>EPS)||
         points.some((p,i)=>i&&Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1])<=EPS))return null;
      const moved=points.length!==before.length||points.some(([x,y],i)=>Math.hypot(x-before[i][0],y-before[i][1])>EPS);
      const handles=a.elbowed&&(JSON.stringify(g.fixedSegments)!==JSON.stringify(a.fixedSegments)||
        g.startIsSpecial!==a.startIsSpecial||g.endIsSpecial!==a.endIsSpecial);
      const next=caption&&{x:text.x,y:text.y,width:text.width,height:text.height,text:text.text};
      const label=next&&changed(caption,next)?{id:caption.id,patch:next}:null;
      // Distinguish a valid no-op from a failed projection. Strict Fit may
      // not resize an owner if the affected wire cannot be projected.
      const wire=moved||handles?{x:g.x,y:g.y,width:g.width,height:g.height,points:g.points,
        ...(a.elbowed?{fixedSegments:g.fixedSegments,startIsSpecial:g.startIsSpecial,endIsSpecial:g.endIsSpecial}:{})}:null;
      return {wire,caption:label};
    }catch{return null;}
  }
  function groupLocked(e,byId,lockedGroups) {
    let f=e,trail=new Set();
    const locked=id=>lockedGroups && Object.hasOwn(lockedGroups,id) && lockedGroups[id];
    while(f){
      if(f.locked || locked(f.id) || trail.has(f.id) || f.groupIds?.some(locked))return true;
      if(!f.frameId)return false;
      trail.add(f.id);
      f=byId.get(f.frameId);
    }
    return true; // missing or deleted frame
  }
  // The typing hot path has ONE box. A scan is still necessary to detect a
  // broken arrow/label pointing at the box without a reciprocal reference, but
  // never build full-board adjacency maps for thousands of unrelated nodes on
  // every keystroke. Include every affected wire/label and its frame ancestry.
  // Final native caption projection also needs the opposite owners, but
  // those owners never enter the resize selection.
  function typingScene(elements,box,label,index,withEndpoints=false) {
    if(!index||elements.length<256||!Array.isArray(box.boundElements||[]))return elements;
    const wires=new Set((box.boundElements||[]).filter(b=>b?.type==="arrow").map(b=>b.id));
    const relevant=new Map([[box.id,box],[label.id,label]]);
    for(const e of elements){
      if(e.isDeleted)continue;
      if(e.type==="arrow"&&(e.startBinding?.elementId===box.id||e.endBinding?.elementId===box.id)||
        e.type==="text"&&(e.containerId===box.id||wires.has(e.containerId)))relevant.set(e.id,e);
    }
    for(const e of relevant.values()){
      if(withEndpoints&&e.type==="arrow")for(const id of [e.startBinding?.elementId,e.endBinding?.elementId]){
        const owner=id&&!relevant.has(id)&&index.get(id);
        if(owner&&!owner.isDeleted)relevant.set(id,owner);
      }
      const frame=e.frameId&&!relevant.has(e.frameId)&&index.get(e.frameId);
      if(frame&&!frame.isDeleted)relevant.set(frame.id,frame);
    }
    return [...relevant.values()];
  }
  // The optional strategy is an internal function from this renderer, never command data.
  // Fit requires safe connected geometry. Proportional Scale treats connector updates as best effort.
  // Organizer-owned routes must also pass their caller's native ink verification before commit.
  function plan(elements, ids, rawOpts, measurer, lockedGroups, strategy=null, editStart=null, typing=false, routes=null) {
    const opts=settings(rawOpts),byId=new Map(),labels=new Map(),arrows=new Map();
    function append(map,id,x){if(!id)return;let a=map.get(id);if(!a){a=[];map.set(id,a);}a.push(x);}
    for(const e of elements){
      if(e.isDeleted)continue;
      byId.set(e.id,e);
      if(e.type==="text"&&e.containerId)append(labels,e.containerId,e);
      if(e.type==="arrow"){
        append(arrows,e.startBinding?.elementId,e);
        if(e.startBinding?.elementId!==e.endBinding?.elementId)append(arrows,e.endBinding?.elementId,e);
      }
    }
    const result={changed:0,unchanged:0,skipped:0,reasons:{}}, patches=new Map(), resized=new Map(),affectedArrows=new Set(),visited=new Set();
    function skip(k){result.skipped++;result.reasons[k]=(result.reasons[k]||0)+1;}
    const permissive=strategy?.permissiveConnectors===true, wirePlans=new Map(), resizedLabels=new Map(), reciprocal=new Map();
    let charBudget=40000,captionBudget=40000;
    function hasReciprocal(owner,id){
      if(!owner||!Array.isArray(owner.boundElements))return false;
      let counts=reciprocal.get(owner.id);
      if(!counts){
        counts=new Map();reciprocal.set(owner.id,counts);
        for(const r of owner.boundElements)if(r?.type==="arrow")counts.set(r.id,(counts.get(r.id)||0)+1);
      }
      return counts.get(id)===1;
    }
    function inspectWire(a){
      if(wirePlans.has(a.id))return wirePlans.get(a.id);
      let out;
      try{
        if(groupLocked(a,byId,lockedGroups))fail("lockedConnector");
        const actual=labels.get(a.id)||[],refs=a.boundElements??[],caption=actual[0];
        if(!Array.isArray(refs)||refs.length!==actual.length||actual.length>1||
           caption&&(refs[0]?.id!==caption.id||refs[0]?.type!=="text"))fail("incompleteBinding");
        if(caption&&groupLocked(caption,byId,lockedGroups))fail("lockedConnector");
        const stamped=globalThis.RevEditorOrganize?.hasManagedRoute?.(a);
        if(stamped){
          if(!routes)fail("managedConnector");
          const reason=routes.inspect(a,caption);
          if(reason)fail(reason);
          out={kind:"managed"};
        }else if(properArrow(a)){
          out={kind:"simple"};
        }else if(permissive&&!caption){
          out={kind:"manual"};
        }else{
          // A live textarea uses the preceding lightweight path. Only
          // explicit geometry commands can read complete endpoint owners,
          // wait for arrow fonts, and commit an atomic caption update.
          if(typing||!globalThis.RevFitMetrics?.moveBoundArrow||!finiteBox(a)||!close(a.angle||0,0)||
             a.lastCommittedPoint||!a.elbowed&&a.fixedSegments?.length||
             !Array.isArray(a.points)||a.points.length<2||a.points.length>256||
             !a.points.every(xy)||Math.hypot(...a.points[0])>EPS||Math.hypot(...a.points.at(-1))<=EPS)fail("complexConnector");
          const bindings=[a.startBinding,a.endBinding].filter(Boolean);
          if(!bindings.length||bindings.some(b=>!xy(b.fixedPoint)||!["orbit","inside"].includes(b.mode)))fail("complexConnector");
          for(const id of new Set(bindings.map(b=>b.elementId))){
            const owner=byId.get(id);
            if(!hasReciprocal(owner,a.id))fail("incompleteBinding");
            if(!finiteBox(owner)||owner.width<=0||owner.height<=0)fail("complexConnector");
          }
          if(caption){
            const source=caption.originalText;
            if(!finiteBox(caption)||!finite(caption.lineHeight)||caption.lineHeight<=0||caption.lineHeight>5||
               typeof source!=="string"||!source.trim()||typeof caption.text!=="string"||
               visibleText(caption.text)!==visibleText(source))fail("complexConnector");
            if(source.length>8192||source.length>captionBudget)fail("textTooLong");
            // Queue the caption's actual font with the owning shape's font.
            // The adapter then replans once, not a second Undo transaction.
            measurer(caption,source);
            captionBudget-=source.length;
          }
          out={kind:"native",caption};
        }
      }catch(err){if(!err.fitReason)throw err;out={reason:err.fitReason};}
      wirePlans.set(a.id,out);return out;
    }
    for(const id of new Set(ids)){
      let shape=byId.get(id);
      if(shape?.type==="text"&&shape.containerId)shape=byId.get(shape.containerId);
      const key=shape?.id||id;if(visited.has(key))continue;visited.add(key);
      if(!shape){skip("missing");continue;}
      // Native sticky notes own the font size and reserve a date footer. Arcs
      // also label outside their ellipse. Do not turn either into a plain box.
      if(!shapes.has(shape.type)||shape.arc!=null){skip("unsupportedShape");continue;}
      if(!finiteBox(shape)||shape.width<EPS||shape.height<EPS){skip("unsupportedGeometry");continue;}
      if(groupLocked(shape,byId,lockedGroups)){skip("locked");continue;}
      const actual=labels.get(shape.id)||[],refs=shape.boundElements;
      if(refs!=null && !Array.isArray(refs)){skip("incompleteBinding");continue;}
      const bound=refs||[];
      if(bound.some(b=>!b||typeof b.id!=="string"||!["text","arrow"].includes(b.type))){skip("incompleteBinding");continue;}
      const advertised=bound.filter(b=>b.type==="text");
      const hasLabel=actual.length>0||advertised.length>0;
      if(!hasLabel&&!strategy){skip("noBoundText");continue;}
      if(hasLabel&&(actual.length!==1||advertised.length!==1||actual[0].id!==advertised[0].id)){skip("incompleteBinding");continue;}
      const label=actual[0];
      if(label&&groupLocked(label,byId,lockedGroups)){skip("locked");continue;}
      const links=arrows.get(shape.id)||[],advertisedLinks=bound.filter(b=>b.type==="arrow");
      if(!permissive){
        const advertisedIds=new Set(advertisedLinks.map(b=>b.id));
        if(advertisedIds.size!==advertisedLinks.length||advertisedIds.size!==links.length||links.some(a=>!advertisedIds.has(a.id))){
          skip("incompleteBinding");continue;
        }
      }
      const source=label?.originalText;
      if(label){
        if(typeof source!=="string"||!source.trim()&&!strategy?.allowEmptyText){skip(typeof source==="string"?"emptyText":"missingOriginalText");continue;}
        if(source.length>8192||source.length>charBudget){skip("textTooLong");continue;}
        charBudget-=source.length;
      }
      try{
        // Ignore temporary native height growth when centering a submitted
        // label. A move, rotation or width change invalidates the old anchor.
        const grew=editStart && editStart.height>0 && editStart.height<shape.height &&
          ["id","type","x","y","width","angle"].every(k=>editStart[k]===shape[k]);
        const expected=editStart?.expected;
        const pinned=editStart?.pinCenter===true&&expected&&shape.id===editStart.id&&shape.type===editStart.type&&
          close(shape.angle||0,editStart.angle||0)&&close(shape.x,expected.x)&&close(shape.y,expected.y)&&close(shape.width,expected.width);
        // A replacement, move or manual resize from another source must not
        // snap back to the geometry captured by this textarea.
        if(editStart?.pinCenter&&!pinned){skip("editAnchorChanged");continue;}
        const anchor=pinned?{...shape,x:editStart.x,y:editStart.y,width:editStart.width,height:editStart.height}
          :grew?{...shape,height:editStart.height}:shape;
        const layouted=strategy?strategy(shape,label,measurer,roundedInkFits):layout(anchor,label,opts,measurer(label,source),!!editStart?.preview);
        const cs=changed(shape,layouted.shape),ct=!!label&&changed(label,layouted.text);
        if(!cs&&!ct){result.unchanged++;continue;}
        if(cs){
          if(!permissive){
            const blocked=links.find(a=>inspectWire(a).reason);
            if(blocked){skip(inspectWire(blocked).reason);continue;}
            resizedLabels.set(shape.id,label?.id);
          }
          patches.set(shape.id,layouted.shape);
          resized.set(shape.id,{...shape,...layouted.shape});
          for(const a of links)if(!inspectWire(a).reason)affectedArrows.add(a);
        }
        if(ct)patches.set(label.id,layouted.text);
        result.changed++;
      }catch(err){if(!err.fitReason)throw err;skip(err.fitReason);}
    }
    const managed=new Set();
    // Many attached paths can share the same enlarged nodes. Build the
    // projected native lookup lazily, once for the whole resize.
    let projected;
    const projectedMap=()=>{
      if(!projected){
        projected=new Map(byId);
        for(const [id,e] of resized)projected.set(id,e);
      }
      return projected;
    };
    const queue=[...affectedArrows];
    function rollback(a,reason="complexConnector"){
      // Retract both changed owners, if any, rather than leave a stale tip
      // or caption. Reproject other links touching the rolled back nodes;
      // each owner is removed only once and unrelated nodes still fit.
      for(const id of new Set([a.startBinding?.elementId,a.endBinding?.elementId])){
        if(!resized.delete(id))continue;
        projected?.set(id,byId.get(id));
        patches.delete(id);patches.delete(resizedLabels.get(id));
        result.changed--;skip(reason);
        for(const other of arrows.get(id)||[])if(other!==a&&!affectedArrows.has(other)&&!inspectWire(other).reason){
          affectedArrows.add(other);queue.push(other);
        }
      }
    }
    for(let i=0;i<queue.length;i++){
      const a=queue[i],{kind,caption}=inspectWire(a);
      affectedArrows.delete(a);
      patches.delete(a.id);if(caption)patches.delete(caption.id);
      managed.delete(a.id);
      if(!resized.has(a.startBinding?.elementId)&&!resized.has(a.endBinding?.elementId))continue;
      if(kind==="managed"){
        try{
          const patch=routes.reposition(a,byId,resized,projectedMap);
          if(patch)patches.set(a.id,patch);
          // Even an unchanged tip needs clearance against its resized owner.
          if(patch||!permissive)managed.add(a.id);
        }catch(err){
          if(!err.fitReason)throw err;
          if(!permissive)rollback(a,"managedConnector");
        }
        continue;
      }
      if(kind==="native"||kind==="manual"){
        const out=kind==="native"?projectNativeWire(a,projectedMap(),caption)
          :strategy.repositionManualArrow(a,byId,resized,resizeEndpoint,projectedMap);
        if(!out&&!permissive){rollback(a);continue;}
        if(out?.wire)patches.set(a.id,out.wire);
        if(out?.caption)patches.set(out.caption.id,out.caption.patch);
        continue;
      }
      const ends=a.points.map((p,i)=>{
        const binding=i?a.endBinding:a.startBinding;
        const old=byId.get(binding?.elementId),next=resized.get(binding?.elementId);
        const pt=[a.x+p[0],a.y+p[1]];
        return old&&next?resizeEndpoint(pt,old,next,binding):pt;
      });
      const [[x,y],[ex,ey]]=ends,dx=ex-x,dy=ey-y;
      if(!close(a.x,x)||!close(a.y,y)||!close(a.points[1][0],dx)||!close(a.points[1][1],dy))patches.set(a.id,{x,y,width:Math.abs(dx),height:Math.abs(dy),points:[[0,0],[dx,dy]]});
    }
    return {result,patches,managed,permissiveConnectors:strategy?.permissiveConnectors===true};
  }
  Object.defineProperty(globalThis,"RevEditorFit",{value:Object.freeze({defaults,settings,makeMeasurer,plan,typingScene}),configurable:true});
})();
