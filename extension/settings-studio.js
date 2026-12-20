/* Local settings studio. No files, boards, directory handles, remote assets or
 * page input are consulted by the portable profile format. */
(() => {
  "use strict";
  const FORMAT="excalidraw-revamped/preferences", VERSION=1, MAX_BYTES=96*1024;
  const POINTER_KEY="exr.selectionMode.v1", SCOPES=["preferences","shortcuts","themes"];
  const isRecord=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
  const keys=(x,allowed,required=allowed)=>isRecord(x)&&Object.keys(x).every(k=>allowed.includes(k))&&required.every(k=>Object.hasOwn(x,k));
  const has=(o,k)=>Object.hasOwn(o||{},k);
  function selected(scopes){return SCOPES.filter(s=>scopes?.includes(s));}
  function paperValue(x,P) {
    if(!keys(x,["mode","spacing","strength","ink","backdrop"],["mode","spacing","strength","ink"])
      ||!["blank","graph","dots"].includes(x.mode)||![16,20,28].includes(x.spacing)||![65,100,150].includes(x.strength)
      ||!(x.ink===null||P.hex(x.ink))||(has(x,"backdrop")&&!P.hex(x.backdrop)))throw Error("Invalid canvas paper settings.");
    return P.normalize(x);
  }
  function shortcutValue(x){
    if(!keys(x,["overrides","secondaryOverrides"])||!isRecord(x.overrides)||!isRecord(x.secondaryOverrides))throw Error("Invalid shortcut settings.");
    return {overrides:x.overrides,secondaryOverrides:x.secondaryOverrides};
  }
  // Validate the complete envelope before any storage write. Unknown sections,
  // unknown fields, malformed colors, unsupported future versions and conflicts
  // are errors, not instructions to reset a user's preferences.
  function parse(text){
    if(typeof text!=="string"||text.length>MAX_BYTES||new TextEncoder().encode(text).length>MAX_BYTES)throw Error("Settings files must be under 96 KB.");
    let parsed;try{parsed=JSON.parse(text);}catch{throw Error("This file is not valid JSON.");}
    if(!keys(parsed,["format","version","sections"])||parsed.format!==FORMAT||parsed.version!==VERSION)throw Error("Choose a version 1 Excalidraw Revamped settings file.");
    if(!keys(parsed.sections,SCOPES,[])||!Object.keys(parsed.sections).length)throw Error("This file has no supported settings sections.");
    return parsed;
  }
  function make(scopes,state){
    const sections={};
    for(const scope of selected(scopes)){
      if(scope==="preferences")sections.preferences={settings:state.keyboard.settings,paper:state.paper,pointer:state.pointer};
      if(scope==="shortcuts")sections.shortcuts=shortcutValue({overrides:state.keyboard.overrides,secondaryOverrides:state.keyboard.secondaryOverrides});
      if(scope==="themes")sections.themes=state.appearance;
    }
    if(!Object.keys(sections).length)throw Error("Choose at least one section.");
    return {format:FORMAT,version:VERSION,sections};
  }
  function inspect(doc,{K,A,P}){
    const data=doc.sections;
    let prefs, shortcuts, tones, paper, pointer;
    if(has(data,"preferences")){
      const p=data.preferences;
      if(!keys(p,["settings","paper","pointer"])||!isRecord(p.settings)||!["box","lasso"].includes(p.pointer))throw Error("Invalid workspace preferences.");
      prefs=p.settings;paper=paperValue(p.paper,P);pointer=p.pointer;
    }
    if(has(data,"shortcuts"))shortcuts=shortcutValue(data.shortcuts);
    if(has(data,"themes"))tones=A.validate(data.themes);
    if(prefs||shortcuts){
      // Reading is independent of the receiver's bindings. A valid source
      // shortcut can be incompatible with a movement modifier on this
      // installation; the user can still import the file's other sections.
      const read=K.readProfile({settings:prefs||{},overrides:{},secondaryOverrides:{},...shortcuts});
      if(prefs)prefs=read.settings;
      if(shortcuts)shortcuts=shortcutValue({overrides:read.overrides,secondaryOverrides:read.secondaryOverrides});
    }
    return {prefs,shortcuts,tones,paper,pointer};
  }
  function prepare(doc,scopes,deps){
    const use=selected(scopes).filter(s=>has(doc.sections,s));
    if(!use.length)throw Error("Select a section included in this file.");
    const {K,A,paperKey}=deps,{prefs,shortcuts,tones,paper,pointer}=inspect(doc,deps);
    const entries={};
    if(use.includes("preferences")||use.includes("shortcuts")){
      entries[K.profileKey]=K.validateProfile({...K.exportProfile(),...(use.includes("preferences")?{settings:prefs}:{}),...(use.includes("shortcuts")?shortcuts:{})});
    }
    if(use.includes("preferences")){entries[paperKey]=paper;entries[POINTER_KEY]=pointer;}
    if(use.includes("themes"))entries[A.key]=tones;
    return entries;
  }
  const transfer=Object.freeze({FORMAT,VERSION,MAX_BYTES,SCOPES,POINTER_KEY,make,parse,inspect,prepare});
  if(typeof module==="object"&&module.exports){module.exports=transfer;return;}

  const groups=[
    ["appearance","Appearance","palette"],["canvas","Canvas & selection","board"],["lens","Selection magnifier","search"],["shape","Default shape","plus"],
    ["inherit","Connected shapes","layers"],["fit","Fit shape to text","template"],["motion","Movement","right"],
    ["keys","Keyboard shortcuts","keys"],["backup","Import & export","download"]
  ];
  const motionFields=[
    ["step","Move increment (px)",.1,200,.1],["fineStep","Fine increment (px)",.01,100,.01],["coarseStep","Coarse increment (px)",.1,1000,.1],
    ["resizeStep","Resize increment (px)",1,500,1],["speed","Movement speed (px/s)",5,5000,5],["acceleration","Acceleration (px/s²)",0,10000,10],
    ["holdDelay","Hold delay (ms)",50,1000,5],["animationMs","Transition duration (ms)",0,1000,5]
  ];
  const fitFields=[
    ["fitPaddingEm", "Label padding (em)", 0.25, 2, 0.05],
    ["fitMaxWidthEm", "Maximum line width (em)", 8, 64, 1],
    ["fitAspectRatio", "Preferred width / height", 1, 4, 0.1],
  ];
  const fonts=[[5,"Excalifont"],[6,"Nunito"],[7,"Lilita One"],[8,"Comic Shanns"],[2,"Helvetica"],[3,"Cascadia"],[1,"Virgil"],[9,"Liberation Sans"],[10,"Assistant"]];
  const inherited=[
    ["branchInheritShape","Shape and corners"],["branchInheritSize","Copy source size"],["branchInheritFill","Fill color"],["branchInheritFillStyle","Fill pattern"],
    ["branchInheritStroke","Stroke color"],["branchInheritStrokeWidth","Stroke width"],["branchInheritStrokeStyle","Stroke style"],
    ["branchInheritFontSize","Font size"],["branchInheritFontFamily","Font family"],["branchInheritRoughness","Hand-drawn roughness"],
    ["branchInheritOpacity","Opacity"],
  ];
  const optNames={bg:"Panel surface",canvas:"Sidebar surface",ink:"Primary text",sub:"Secondary text",accent:"Accent",
    line:"Borders",wash:"Hover surface",selected:"Selected surface"};
  const svgNS="http://www.w3.org/2000/svg";
  function svgNode(name,attrs){
    const e=document.createElementNS(svgNS,name);
    for(const [k,v] of Object.entries(attrs||{}))e.setAttribute(k,String(v));
    return e;
  }

  // A small schematic made from the theme's actual roles, not a scene and
  // not a screenshot of the user's current board.
  function themePreview(node) {
    const box=node("div","theme-stage"),pic=svgNode("svg",{viewBox:"0 0 440 108","aria-hidden":"true",preserveAspectRatio:"xMidYMid meet"}),add=(tag,a)=>pic.append(svgNode(tag,a));
    const color=t=>"var(--sw-"+t+")";
    add("rect",{x:1,y:1,width:438,height:106,rx:9,fill:color("bg"),stroke:color("line")});
    add("path",{d:"M10 1h90v106H10Q1 107 1 98V10Q1 1 10 1Z",fill:color("canvas"),stroke:"none"});
    add("path",{d:"M100 1v106",stroke:color("line")});
    for(const [i,w] of [43,56,39,49].entries()){
      if(i===1)add("rect",{x:11,y:33,width:77,height:17,rx:4,fill:color("selected"),stroke:"none"});
      add("rect",{x:16,y:20+i*19,width:7,height:6,rx:1.7,fill:i===1?color("strong"):color("sub"),opacity:i===1?1:.6,stroke:"none"});
      add("rect",{x:30,y:21+i*19,width:w,height:4,rx:2,fill:i===1?color("strong"):color("sub"),opacity:i===1?.95:.5,stroke:"none"});
    }
    const branch=color("accent");
    add("path",{d:"M212 54h24q7 0 7-7V32q0-6 8-6h24m-32 27v22q0 7 8 7h24",fill:"none",stroke:branch,"stroke-width":1.7});
    for(const [x,y,w,h,on] of [[132,40,80,28,1],[276,14,101,23,0],[276,71,79,23,0]]){
      add("rect",{x,y,width:w,height:h,rx:on?8:5,fill:on?color("selected"):color("canvas"),stroke:on?branch:color("line"),"stroke-width":1.4});
      add("rect",{x:x+11,y:y+h/2-2,width:w-28,height:4,rx:2,fill:on?color("strong"):color("sub"),opacity:.8,stroke:"none"});
    }
    box.append(pic);
    return {box,paint(t){for(const [k,v] of Object.entries(t))box.style.setProperty("--sw-"+k,v);}};
  }


  function previewDiamond(x,y,dw,dh,w,h,rounded){
    // Use the pinned native getDiamondPoints offsets, then project its
    // proportional corner radius (one quarter of each half-diagonal).
    const cx=x+dw*(Math.floor(w/2)+1)/w,cy=y+dh*(Math.floor(h/2)+1)/h,right=x+dw,bottom=y+dh;
    if(!rounded)return ["polygon",{points:[cx,y,right,cy,cx,bottom,x,cy].join(" ")}];
    const rx=(cx-x)/4,ry=(cy-y)/4;
    const d=[
      `M ${cx+rx} ${y+ry} L ${right-rx} ${cy-ry} C ${right} ${cy} ${right} ${cy} ${right-rx} ${cy+ry}`,
      `L ${cx+rx} ${bottom-ry} C ${cx} ${bottom} ${cx} ${bottom} ${cx-rx} ${bottom-ry}`,
      `L ${x+rx} ${cy+ry} C ${x} ${cy} ${x} ${cy} ${x+rx} ${cy-ry}`,
      `L ${cx-rx} ${y+ry} C ${cx} ${y} ${cx} ${y} ${cx+rx} ${y+ry} Z`,
    ].join(" ");
    return ["path",{d}];
  }

  // This schematic uses the shape's style and a separate sample connector.
  // No CSS rule here affects the actual canvas.
  function shapePreview(node,K) {
    const box=node("figure","shape-stage"),svg=svgNode("svg",{viewBox:"0 0 318 100",role:"img","aria-label":"Default shape preview"}),cap=node("figcaption");
    box.append(svg,cap);
    const keys=["defaultShapeType","defaultWidth","defaultHeight","defaultFontSize","defaultFontFamily","defaultStrokeColor",
      "defaultFillColor","defaultRoughness","defaultStrokeWidth","defaultArrowWidth","defaultStrokeStyle","defaultOpacity","defaultFillStyle","defaultRounded"];
    let painted;
    function paint(p){
      if(painted&&keys.every(key=>p[key]===painted[key]))return;
      const type=p.defaultShapeType||"rectangle",isText=type==="text",w=p.defaultWidth||180;
      const fontSize=p.defaultFontSize||20,fontFamily=p.defaultFontFamily||5;
      const h=isText?fontSize*K.shapeTextLineHeight(fontFamily):p.defaultHeight||80;
      const scale=Math.min(1,156/w,70/h),dw=Math.max(2,w*scale),dh=Math.max(2,h*scale),x=24+(154-dw)/2,y=(100-dh)/2;
      const stroke=p.defaultStrokeColor||"#1b1b1f",fill=p.defaultFillColor||"transparent",rough=p.defaultRoughness??1;
      const sw=(p.defaultStrokeWidth||2)*scale,aw=(p.defaultArrowWidth||2)*scale;
      const dash=p.defaultStrokeStyle==="dashed"?"8 5":p.defaultStrokeStyle==="dotted"?"1 4":"none",g=svgNode("g",{opacity:(p.defaultOpacity??100)/100});
      const style=p.defaultFillStyle||"hachure";
      const hatch=!isText&&fill!=="transparent"&&style!=="solid";
      if(hatch){
        const defs=svgNode("defs",{}),pat=svgNode("pattern",{id:"exr-preview-hatch",width:7,height:7,patternUnits:"userSpaceOnUse"});
        pat.append(svgNode("path",{d:style==="zigzag"?"M-2 7 2 1 5 6 9 0":style==="cross-hatch"?"m-2 2 7-7m-7 14L9-2m-2 11 2-2M-2 5l4 4m-4-11L9 9m-4-11 4 4":"m-2 2 7-7m-7 14L9-2m-2 11 2-2",stroke:fill,fill:"none","stroke-width":1.6}));
        defs.append(pat);svg.replaceChildren(defs,g);
      }else svg.replaceChildren(g);
      if(!isText){
        const props={stroke,fill:fill==="transparent"?"none":style==="solid"?fill:"url(#exr-preview-hatch)","stroke-width":sw,"stroke-dasharray":dash,"stroke-linejoin":"round","stroke-linecap":"round"};
        const [tag,geo]=type==="ellipse"?["ellipse",{cx:x+dw/2,cy:y+dh/2,rx:dw/2,ry:dh/2}]
          :type==="diamond"?previewDiamond(x,y,dw,dh,w,h,p.defaultRounded)
          :["rect",{x,y,width:dw,height:dh,rx:p.defaultRounded?Math.min(w,h,128)*scale/4:0}]; // Native adaptive radius: at most 32 scene pixels.
        g.append(svgNode(tag,{...geo,...props}));
        if(rough>0)g.append(svgNode(tag,{...geo,stroke,fill:"none","stroke-width":sw*.52,"stroke-dasharray":dash,transform:"translate("+(.8*rough)+" "+(-.7*rough)+") rotate("+(.4*rough)+" "+(x+dw/2)+" 50)",opacity:.65}));
      }
      const label=svgNode("text",{x:isText?x:x+dw/2,y:50,fill:stroke,stroke:"none","text-anchor":isText?"start":"middle","dominant-baseline":"central","font-family":({1:"Virgil, cursive",2:"Helvetica, Arial, sans-serif",3:"Cascadia, monospace",5:"Excalifont, cursive",6:"Nunito, sans-serif",7:"'Lilita One', fantasy",8:"'Comic Shanns', monospace",9:"'Liberation Sans', sans-serif",10:"Assistant, sans-serif"})[fontFamily],"font-size":Math.max(2,Math.min(54,fontSize*scale))});
      label.textContent=isText?"Text":"Aa";g.append(label);
      const start=Math.min(x+dw+6,201),rise=8+aw*.45,head=266-aw*.55-10;
      // A keyboard-created branch arrow uses the native neutral solid style.
      // Only its width comes from the template, never the node group's opacity.
      svg.append(svgNode("path",{class:"preview-connector",d:"M"+start+" 50H266M"+head+" "+(50-rise)+" 266 50 "+head+" "+(50+rise),
        fill:"none",stroke:"#1b1b1f",opacity:1,"stroke-width":aw,"stroke-linecap":"round","stroke-linejoin":"round","stroke-dasharray":"none"}));
      cap.textContent=(isText?w+" px wide · Auto height":w+" × "+h+" px")+" · "+fontSize+" px type · "+(p.defaultArrowWidth||2)+" px connector";
      painted=p;
    }
    return {box,paint};
  }
  function render({card,end,initial="appearance",query="",node,btn,ico,K,A,appearance,P,paper,sh,fitTiming,openUpdates,choice,storage,again}){
    card.classList.add("studio");
    const oldHead=card.querySelector(".heading"),close=oldHead.querySelector("button");
    oldHead.remove();close.classList.add("studio-close");
    const frame=node("div","studio-frame"),rail=node("aside","studio-rail"),railHead=node("div","studio-rail-head"),
      searchWrap=node("div","studio-search"),search=node("input"),nav=node("nav","studio-nav"),
      main=node("div","studio-body"),footer=node("div","studio-footer"),feedback=node("div","form-error"),
      empty=node("div","studio-empty","No matching settings."),sections=new Map(),navButtons=new Map(),blocks=[],
      syncers=[],appearanceSync=[],searchHooks=[],reopeners=[];
    search.type="search";search.placeholder="Search settings";search.autocomplete="off";search.maxLength=160;search.setAttribute("aria-label","Search settings");
    search.setAttribute("autofocus","");searchWrap.append(ico("search"),search);
    const miniTitle=node("div","studio-title");miniTitle.append(ico("settings"),node("span","","Settings"));
    railHead.append(miniTitle,searchWrap);nav.setAttribute("aria-label","Settings categories");rail.append(railHead,nav);
    feedback.setAttribute("role","status");feedback.setAttribute("aria-live","polite");
    const version=globalThis.chrome?.runtime?.getManifest?.()?.version;
    const ver=node("div","studio-version");ver.append(node("span","","Excalidraw Revamped"));
    if(version)ver.append(node("small","","v"+version));rail.append(ver);
    footer.append(feedback,btn("Done",()=>end(true),{cls:"primary"}));frame.append(rail,main,footer);
    let currentId="", keyView=false, pendingScroll=0, currentTheme=appearance?.get(), keyEditor, commandIndex, activeRecording=null;
    const say=s=>{feedback.textContent=String(s||"").slice(0,300);};
    let period=0,isOpen=false,disposed=false;
    const active=(token=period)=>isOpen&&token===period&&card.isConnected;
    function setNav(id){
      if(currentId===id)return;currentId=id;
      for(const [k,b] of navButtons){if(k===id)b.setAttribute("aria-current","location");else b.removeAttribute("aria-current");}
    }
    function section(id,description){
      const meta=groups.find(g=>g[0]===id),wrap=node("section","studio-section"),title=node("h2","",meta[1]),content=node("div","studio-section-body");
      wrap.dataset.section=id;wrap.setAttribute("aria-labelledby","exr-studio-"+id);title.id="exr-studio-"+id;title.tabIndex=-1;wrap.append(title);
      if(description)wrap.append(node("p","studio-description",description));
      wrap.append(content);main.append(wrap);
      const group={id,wrap,title,content,meta};sections.set(id,group);return group;
    }
    function block(group,el,keywords="",matcher){
      group.content.append(el);blocks.push({group,el,keywords:keywords.toLowerCase(),matcher});return el;
    }
    function row(group,title,control,{keywords="",info="",labeled=true}={}){
      const l=node(labeled?"label":"div","field"),text=node("span","grow",title);
      if(info){const n=node("small","field-note",info);text.append(n);}
      l.append(text,control);block(group,l,keywords+" "+title+" "+info);return l;
    }
    const bool=(key,title,group,keywords="",extra)=>{
      const el=node("input","studio-switch");el.type="checkbox";el.id="exr-pref-"+key;el.setAttribute("aria-label",title);
      row(group,title,el,{keywords});
      const sync=p=>{el.checked=p[key]===true;extra?.(el.checked);};syncers.push(sync);
      el.addEventListener("change",e=>{if(e.isTrusted)apply({[key]:el.checked});});return el;
    };
    function choices(items){const s=node("select");for(const item of items){
      const [value,name]=Array.isArray(item)?item:[item,item];const o=node("option","",name);o.value=value;s.append(o);
    }return s;}
    function select(group,key,title,items,kind="string",keywords=""){
      const input=choices(items);input.id="exr-pref-"+key;input.setAttribute("aria-label",title);
      syncers.push(p=>{input.value=p[key];});input.addEventListener("change",e=>{if(e.isTrusted)apply({[key]:kind==="number"?Number(input.value):input.value});});
      row(group,title,input,{keywords});return input;
    }
    function number(group,[key,title,min,max,step],preview,help){
      const i=node("input");i.type="number";i.id=key==="holdDelay"?"exr-hold-delay":"exr-pref-"+key;i.min=min;i.max=max;i.step=step;i.setAttribute("aria-label",title);
      syncers.push(p=>{if(sh.activeElement!==i||i.valueAsNumber!==p[key])i.value=p[key];if(key==="holdDelay")i.disabled=!p.useHoldDelay;});
      i.addEventListener("change",e=>{if(e.isTrusted)apply({[key]:i.valueAsNumber});});
      const label=row(group,title,i,{info:help?.describe?.(K.prefs())||help?.text,keywords:help?.keywords});
      let refreshHelp;
      if(help){
        const note=label.querySelector(".field-note");note.id=i.id+"-note";
        if(help.describe)note.setAttribute("aria-live","polite");
        refreshHelp=p=>{
          note.hidden=help.show?.(p)===false;
          if(note.hidden)i.removeAttribute("aria-describedby");else i.setAttribute("aria-describedby",note.id);
          const message=help.describe?.(p);
          if(message&&message!==note.textContent)note.textContent=message;
        };
        syncers.push(refreshHelp);
      }
      if(preview||help?.describe)i.addEventListener("input",e=>{
        if(!e.isTrusted||i.value===""||!i.validity.valid)return;
        const draft={...K.prefs(),[key]:i.valueAsNumber};
        preview?.(draft);if(help?.describe)refreshHelp(draft);
      });
      return i;
    }
    function apply(patch){if(!active())return;const result=K.configure(patch);say(result.ok?"":result.error);sync();}
    const sync=()=>{const p=K.prefs();commandIndex=undefined;for(const fn of syncers)fn(p);};
    const syncTheme=v=>{if(!v)return;currentTheme=v;for(const fn of appearanceSync)fn(v);};
    card.addEventListener("exr-prefs-state",()=>{if(active())sync();});
    card.addEventListener("exr-theme-state",()=>{if(active())syncTheme(appearance?.get());});
    // Use simple native inputs for color pickers and an exact keyboard-editable hex.
    function colorControls(label,{transparent=false,edit,commit}={}){
      const box=node("div","accent-controls"),chip=node("input"),hex=node("input");
      chip.type="color";hex.type="text";hex.maxLength=18;hex.autocomplete="off";hex.spellcheck=false;hex.placeholder=transparent?"transparent":"#RRGGBB";
      chip.setAttribute("aria-label",label+" color");hex.setAttribute("aria-label",label+" hex");
      const parse=input=>{const raw=input.value.trim();if(transparent&&raw==="transparent")return raw;return raw.replace(/^#?/,"#");};
      for(const input of [chip,hex]){
        if(edit)input.addEventListener("input",e=>{const v=parse(input);if(e.isTrusted&&(v==="transparent"||/^#[a-f\d]{6}$/i.test(v)))edit(v.toLowerCase());});
        input.addEventListener("change",e=>{
          if(!e.isTrusted)return;const v=parse(input);
          if(!(v==="transparent"||/^#[a-f\d]{6}$/i.test(v))){say("Enter six hex digits, for example #167C80."+(transparent?" Or enter transparent.":""));return;}
          commit(v.toLowerCase());
        });
      }
      box.append(chip,hex);return {box,hex,paint(v){chip.value=v==="transparent"?"#ffffff":v;hex.value=v;}};
    }
    function addTheme(){
      const group=section("appearance","Choose the colors of your workspace. Drawings keep their own colors.");
      if(!appearance||!A){block(group,node("div","field-note","Interface palettes are not available in this window."));return;}
      const sample=themePreview(node),hero=node("div","theme-hero"),caption=node("div","theme-caption"),
        captionTitle=node("strong"),captionMode=node("small"),ramp=node("div","theme-ramp");
      const chips=["canvas","wash","selected","accent","strong"].map(k=>{const c=node("i");ramp.append(c);return [k,c];});
      caption.append(captionTitle,captionMode,ramp);hero.append(sample.box,caption);block(group,hero,"theme preview palette colors light dark",()=>false);
      const selectBox=choices(A.choices.map(([id,title])=>[id,title]));selectBox.id="exr-interface-palette";selectBox.setAttribute("aria-label","Interface palette");
      const picker=row(group,"Interface palette",selectBox,{keywords:"theme preset "+A.choices.map(c=>c[1]).join(" ")});
      let editing=false,browsing=false,editMode=sh.host.dataset.theme==="dark"?"dark":"light",saving=0;
      const change=async patch=>{
        if(!active())return;const ticket=++saving,token=period;
        try{await appearance.set(patch);if(active(token)&&ticket===saving)say("");}
        catch{if(active(token)&&ticket===saving)say("Could not save the interface color.");}
        if(active(token)&&ticket===saving)syncTheme(appearance.get());
      };
      const palette=id=>change(v=>({...v,palette:id}));
      selectBox.addEventListener("change",e=>{if(e.isTrusted)void palette(selectBox.value);});
      const custom=colorControls("Accent",{commit:accent=>change(v=>({...v,palette:"custom",accent}))});
      const customRow=row(group,"Custom accent",custom.box,{labeled:false,keywords:"hex custom palette"});customRow.id="exr-accent-row";
      const tools=node("div","theme-tools"),browse=btn("Browse 25 themes",()=>{browsing=!browsing;panels();}),tune=btn("Edit theme colors",()=>{editing=!editing;panels();});
      browse.setAttribute("aria-controls","exr-theme-gallery");tune.setAttribute("aria-controls","exr-theme-detail");tools.append(browse,tune);
      block(group,tools,"gallery presets edit theme colors advanced custom palette");
      const galleryOuter=node("div"),gallery=node("div","theme-gallery");gallery.id="exr-theme-gallery";gallery.setAttribute("aria-label","Theme gallery");galleryOuter.append(gallery);
      block(group,galleryOuter,"theme gallery presets "+A.presets.map(p=>p[1]).join(" "));
      const cards=new Map();
      function buildGallery(){
        if(cards.size)return;
        for(const [id,title] of A.presets){
          const b=btn(title,()=>palette(id),{cls:"theme-card"}),stripes=node("span","theme-strip");
          const swatches=Array.from({length:4},()=>node("i"));stripes.append(...swatches);b.prepend(stripes);b.setAttribute("aria-label","Use "+title+" theme");
          gallery.append(b);cards.set(id,{b,swatches});
        }
      }
      const advancedOuter=node("div"),advanced=node("div","theme-advanced");advanced.id="exr-theme-detail";
      advancedOuter.append(advanced);block(group,advancedOuter,"edit theme colors advanced hex light dark "+Object.values(optNames).join(" "));
      const modebar=node("div","theme-mode"),modes={};
      for(const [m,label] of [["light","Light"],["dark","Dark"]]){
        const b=btn(label,()=>{editMode=m;syncTheme(appearance.get());});b.setAttribute("aria-label","Edit "+m+" colors");modebar.append(b);modes[m]=b;
      }
      const reset=btn("Reset these colors",()=>{
        const id=currentTheme.palette,mode=editMode;
        return change(v=>{const next={...v,edits:{...v.edits,[id]:{...v.edits?.[id]}}};delete next.edits[id][mode];return next;});
      });
      modebar.append(reset);advanced.append(modebar);
      const edits=node("div","theme-fields"),fields={};advanced.append(edits);
      function buildColorControls(){
        if(Object.keys(fields).length)return;
        for(const k of A.editable){
        const field=node("div","theme-role"),label=optNames[k];
        const c=colorControls(k==="accent"?"Accent override":label,{edit:value=>paintSample({...currentTheme,edits:{...currentTheme.edits,[currentTheme.palette]:{...currentTheme.edits?.[currentTheme.palette],[editMode]:{...currentTheme.edits?.[currentTheme.palette]?.[editMode],[k]:value}}}},editMode==="dark"),
          commit:value=>{
            const id=currentTheme.palette,mode=editMode;
            return change(v=>({...v,edits:{...v.edits,[id]:{...v.edits?.[id],[mode]:{...v.edits?.[id]?.[mode],[k]:value}}}}));
          }});
        field.append(node("span","",label),c.box);edits.append(field);fields[k]=c;
        }
      }
      advanced.append(node("small","field-note","Text and surface colors adjust for contrast."));
      const native=node("input","studio-switch");native.type="checkbox";native.setAttribute("aria-label","Theme native editor controls");
      row(group,"Theme native editor controls",native,{keywords:"toolbar menu chrome native editor style colors"});
      native.addEventListener("change",e=>{if(e.isTrusted)void change(v=>({...v,nativeControls:native.checked}));});
      function paintSample(v,dark){
        const tones=A.swatch(v,dark);sample.paint(tones);
        for(const [k,chip] of chips)chip.style.backgroundColor=tones[k];
        captionTitle.textContent=A.choices.find(c=>c[0]===v.palette)?.[1]||"Palette";
        captionMode.textContent=dark?"Dark":"Light";
        return tones;
      }
      let panelState;
      function panels(){
        const q=search.value.trim().toLowerCase();
        const browseQ=!!q&&(A.presets.some(p=>p[1].toLowerCase().includes(q))||q.includes("gallery"));
        const terms=q.split(/\s+/).filter(Boolean);
        const editQ=!!q&&Object.values(optNames).some(n=>{
          const key=(n+" hex color custom edit light dark").toLowerCase();return terms.every(t=>key.includes(t));
        });
        const visibleGallery=browsing||browseQ,visibleDetail=editing||editQ,state=String(visibleGallery)+String(visibleDetail);
        if(panelState===state)return;
        panelState=state;gallery.hidden=!visibleGallery;advanced.hidden=!visibleDetail;
        if(visibleGallery)buildGallery();if(visibleDetail)buildColorControls();
        browse.setAttribute("aria-expanded",String(!gallery.hidden));tune.setAttribute("aria-expanded",String(!advanced.hidden));
        syncTheme(appearance.get());
      }
      appearanceSync.push(v=>{
        const dark=!advanced.hidden?editMode==="dark":sh.host.dataset.theme==="dark",uiDark=sh.host.dataset.theme==="dark";
        selectBox.value=v.palette;customRow.classList.toggle("conditional-off",v.palette!=="custom");if(!search.value||v.palette!=="custom")customRow.hidden=v.palette!=="custom";custom.paint(v.accent);
        native.checked=v.nativeControls!==false;const tones=paintSample(v,dark);
        if(!advanced.hidden){
          for(const [m,b] of Object.entries(modes))b.setAttribute("aria-pressed",String(m===editMode));
          const values=v.edits?.[v.palette]?.[editMode];
          reset.disabled=!Object.keys(values||{}).length;
          for(const [k,c] of Object.entries(fields))c.paint(values?.[k]||tones[k]);
        }
        if(!gallery.hidden)for(const [id,{b,swatches}] of cards){b.setAttribute("aria-pressed",String(id===v.palette));{const t=A.swatch({...v,palette:id},uiDark);for(const [i,k] of ["canvas","selected","accent","strong"].entries())swatches[i].style.backgroundColor=t[k];}}
      });
      searchHooks.push(panels);
      reopeners.push(()=>{
        editing=false;browsing=false;editMode=sh.host.dataset.theme==="dark"?"dark":"light";panelState=undefined;
      });
    }
    addTheme();
    const canvas=section("canvas","Choose how selection works and how the canvas looks on this device.");
    select(canvas,"boxSelectionMode","Box selection behavior",[["enclose","Fully enclosed"],["intersect","Touching the box"]],"string","marquee intersect overlap partial enclosed selection rectangle");
    bool("protectConnections","Protect connections when moving shapes",canvas,"move guard binding endpoint arrow connected detach");
    let paperView;
    if(paper){
      const wrap=node("div","studio-paper");block(canvas,wrap,"canvas paper graph dots blank pattern grid spacing strength ink automatic color display backdrop");
      paperView=paper.render(wrap);
    }
    const pointer=choices([["box","Box select"],["lasso","Lasso select"]]);pointer.setAttribute("aria-label","Pointer tool");let pointerSerial=0;
    row(canvas,"Pointer tool",pointer,{keywords:"selection lasso freehand polygon box"});
    const loadPointer=async()=>{const rev=++pointerSerial;try{const v=(await storage?.local?.get(POINTER_KEY))?.[POINTER_KEY];if(active()&&rev===pointerSerial)pointer.value=v==="lasso"?"lasso":"box";}catch{}};
    const pointerChanged=(changes,area)=>{
      if(area!=="local"||!has(changes,POINTER_KEY)||!active())return;
      ++pointerSerial;pointer.value=changes[POINTER_KEY].newValue==="lasso"?"lasso":"box";
    };
    pointer.addEventListener("change",async e=>{
      if(!e.isTrusted||!active())return;
      const token=period;
      try{++pointerSerial;await storage.local.set({[POINTER_KEY]:pointer.value});if(active(token))say("");}
      catch{if(active(token)){say("Could not save the pointer tool.");void loadPointer();}}
    });
    const lens=section("lens","See the selection without zooming in. While editing a label, click its preview to place the cursor. Drag the top or right edge to resize.");
    bool("lensEnabled","Show selection magnifier",lens,"loupe lens preview selection enable disable hide show");
    number(lens,["lensOpacity","Magnifier opacity (%)",...K.lensLimits.lensOpacity,1]);
    number(lens,["lensMaxWidth","Magnifier maximum width (px)",...K.lensLimits.lensMaxWidth,1]);
    const nowWidth=number(lens,["lensWidth","Magnifier width (px)",...K.lensLimits.lensWidth,1],undefined,{
      text:"The preview fits smaller panes without changing your saved width.",show:()=>true,
    });
    syncers.push(p=>{nowWidth.max=p.lensMaxWidth;});
    const shape=section("shape","Sets the shape created by Add a shape right ("+K.display("Mod+Enter")+" by default).");
    const preview=shapePreview(node,K);
    block(shape,preview.box,"preview dimensions default shape",()=>false);syncers.push(preview.paint);
    select(shape,"defaultShapeType","Shape type",[["rectangle","Rectangle"],["ellipse","Ellipse"],["diamond","Diamond"],["text","Text"]]);
    number(shape,["defaultWidth","Width (px)",8,4096,1],preview.paint);
    number(shape,["defaultHeight","Height (px)",8,4096,1],preview.paint,{
      text:"Standalone text follows its font height. This value still applies to boxes, ovals and diamonds.",
      show:p=>p.defaultShapeType==="text",
    });
    for(const [key,title,t] of [["defaultStrokeColor","Default stroke",false],["defaultFillColor","Default fill",true]]){
      const c=colorControls(title,{transparent:t,edit:v=>preview.paint({...K.prefs(),[key]:v}),commit:v=>apply({[key]:v})});
      c.hex.id="exr-pref-"+key;
      const line=node("div","accent-controls");line.append(c.box);
      if(t)line.append(btn("No fill",()=>apply({[key]:"transparent"})));
      row(shape,title+" color",line,{labeled:false,keywords:"hex background transparent outline color"});syncers.push(p=>c.paint(p[key]||(t?"transparent":"#1b1b1f")));
    }
    select(shape,"defaultFillStyle","Fill pattern",[["solid","Solid"],["hachure","Hachure"],["cross-hatch","Cross-hatch"],["zigzag","Zigzag"]]);
    select(shape,"defaultStrokeStyle","Stroke style",[["solid","Solid"],["dashed","Dashed"],["dotted","Dotted"]]);
    for(const f of [["defaultStrokeWidth","Stroke width (px)",.1,32,.1],["defaultArrowWidth","Connector width (px)",.1,32,.1],["defaultFontSize","Font size (px)",4,256,1]])number(shape,f,preview.paint);
    select(shape,"defaultFontFamily","Font family",fonts,"number");
    select(shape,"defaultRoughness","Hand-drawn roughness",[[0,"Architect"],[1,"Artist"],[2,"Cartoonist"]],"number");
    number(shape,["defaultOpacity","Opacity (%)",0,100,1],preview.paint);bool("defaultRounded","Rounded corners",shape);
    const inherit=section("inherit","Choose which properties new branches copy from the source. When a switch is off, the new branch uses your default shape settings.");
    for(const [k,label] of inherited)bool(k,label,inherit,"inherit copy source linked branch connected shape "+k);
    bool("followNewShapes","Center the view on new shapes",inherit,"camera follow new branch viewport");
    const fit=section("fit","One em equals the label’s font size. Increase padding for more space around text.");
    const timing=node("div","studio-radio");timing.setAttribute("role","radiogroup");timing.setAttribute("aria-label","When to fit shape to text");
    const timingKeys=[["manualFit","Fit shapes manually"],["autoFitAfterEdit","Fit shapes after editing their labels"],["autoFitTyping","Fit shapes while editing their labels"]];
    for(const [key,title] of timingKeys){
      const l=node("label","field"),i=node("input");i.type="radio";i.name="exr-fit-timing";i.id="exr-pref-"+key;
      i.addEventListener("change",e=>{if(e.isTrusted&&i.checked)apply({autoFitTyping:key==="autoFitTyping",autoFitAfterEdit:key==="autoFitAfterEdit"});});
      l.append(node("span","grow",title),i);timing.append(l);syncers.push(p=>{i.checked=key===fitTiming(p);});
    }
    block(fit,timing,timingKeys.flat().join(" ")+" timing text fit label");for(const f of fitFields)number(fit,f);
    const motion=section("motion");
    bool("animations","Animate navigation",motion,"motion animation pan transition");bool("useHoldDelay","Delay continuous arrow-key movement",motion,"hold");
    const percentFormat=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
    for(const f of motionFields){
      number(motion,f);
      if(f[0]!=="resizeStep")continue;
      number(motion,["scalingPercent","Scale up (%)",...K.scalingPercentLimits,"any"],undefined,{
        keywords:"scaling percentage proportion proportional resize factor enlarge shrink scale down option+e option+c option e option c alt+e alt+c alt e alt c ⌥e ⌥c",
        describe:p=>{
          const down=10000/p.scalingPercent,approximate=Math.abs(down-Number(down.toFixed(2)))>1e-9;
          return "Scale down to "+(approximate?"about ":"")+percentFormat.format(down)+"% of current size. Both the shape and its label scale.";
        },
      });
    }
    const mods=["Shift","Alt","Mod","Alt+Shift","Mod+Shift","Mod+Alt","Mod+Alt+Shift"].map(m=>[m,K.display(m)]);
    select(motion,"coarseModifier","Coarse adjustment modifier",mods);select(motion,"fineModifier","Fine adjustment modifier",mods);
    const keysGroup=section("keys","Assign a primary shortcut and an optional alternate. Chrome-managed shortcuts remain read-only.");
    const opener=btn("Customize shortcuts",()=>jump("keys"),{icon:"keys"});
    block(keysGroup,opener,"remap bind alternate command shortcuts primary keyboard");
    const keySuggestions=node("div","key-suggestions");keysGroup.content.append(keySuggestions);
    function commandList(q){
      const terms=q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      commandIndex??=K.commands().map(r=>[r,[r.label,r.category,r.binding,r.secondaryBinding,
        K.display(r.binding),K.display(r.secondaryBinding),r.limitation].join(" ").toLocaleLowerCase()]);
      return commandIndex.filter(([,text])=>terms.every(t=>text.includes(t))).map(([row])=>row);
    }
    function ensureKeyEditor(){
      if(keyEditor)return keyEditor;
      const keyPane=node("div","studio-key-editor"),filter=node("input");
      filter.type="search";filter.autocomplete="off";filter.maxLength=160;filter.placeholder="Find a command";filter.setAttribute("aria-label","Find a command");
      const recordTools=node("div","key-assignment"),typed=node("input");
      typed.type="text";typed.maxLength=72;typed.placeholder="e.g. Mod+Shift+P";typed.setAttribute("aria-label","Type a shortcut");
      const recMessage=node("span","field-note");recordTools.append(recMessage,typed);
      const commit=raw=>{
        const rec=activeRecording;if(!rec)return;const result=K.bind(rec.id,raw,rec.slot);
        if(!result.ok){say(result.error);recMessage.textContent=result.error;return;}
        say(raw?"Assigned "+K.display(raw)+" to "+rec.label+".":"Shortcut cleared.");commandIndex=undefined;paintCommands();filter.focus({preventScroll:true});
      };
      recordTools.append(btn("Assign",()=>commit(typed.value.trim())),btn("Clear",()=>commit("")),btn("Cancel recording",()=>{paintCommands();filter.focus();say("");}));
      typed.addEventListener("keydown",e=>{if(e.isTrusted&&e.key==="Enter"){e.preventDefault();commit(typed.value.trim());}});
      const keyList=node("div","studio-commands"),legend=node("div","key-columns");legend.append(node("span","","Command"),node("span","","Primary"),node("span","","Alternate"));
      keyPane.append(filter,recordTools,legend,keyList);keysGroup.content.append(keyPane);recordTools.hidden=true;
      function paintCommands(){
        activeRecording=null;recordTools.hidden=true;keyList.replaceChildren();const rows=commandList(filter.value);
        const categories=new Map();
        for(const r of rows){if(!categories.has(r.category))categories.set(r.category,[]);categories.get(r.category).push(r);}
        for(const [cat,list] of categories){keyList.append(node("h3","section",cat));
          for(const r of list){
            const line=node("div","command"),label=node("span","grow",r.label);line.append(label);
            if(!r.remappable){
              label.append(node("small","browser-managed",r.limitation||"Use the editor’s existing shortcut."));
              line.append(node("kbd","managed",K.display(r.binding)),node("span","locked-alternate","—"));
            }else{
              for(const slot of [0,1]){
                const value=(slot?r.secondaryBinding:r.binding)||"",def=(slot?r.defaultSecondaryBinding:r.defaultBinding)||"";
                const cell=node("div","key-cell"),key=node("kbd","",value?K.display(value):"Add");
                const button=node("button","key-record");button.type="button";button.setAttribute("aria-label",(slot?"Remap alternate ":"Remap ")+r.label);
                button.append(key);cell.append(button);
                if(value!==def){
                  const b=btn("Reset "+(slot?"alternate ":"")+r.label,()=>{
                    const res=K.reset(r.id,slot);say(res.ok?"Default restored.":res.error);commandIndex=undefined;paintCommands();
                    const target=[...keyList.querySelectorAll("button")].find(el=>el.getAttribute("aria-label")===button.getAttribute("aria-label"));(target||filter).focus({preventScroll:true});
                  },{short:true,icon:"back",cls:"key-reset"});cell.append(b);
                }
                button.addEventListener("click",e=>{
                  if(!e.isTrusted)return;
                  if(activeRecording?.key)activeRecording.key.textContent=activeRecording.value?K.display(activeRecording.value):"Add";
                  activeRecording={id:r.id,label:r.label,slot,button,key,value};typed.value=value;recordTools.hidden=false;key.textContent="Press keys…";
                  recMessage.textContent=(slot?"Alternate":"Primary")+" shortcut for "+r.label; say("Press the keys, or Tab to type a shortcut. Escape cancels.");
                  button.focus({preventScroll:true});
                });line.append(cell);
              }
            }
            keyList.append(line);
          }
        }
        if(!rows.length)keyList.append(node("div","empty","No matching commands."));
      }
      filter.addEventListener("input",e=>{if(e.isTrusted){say("");paintCommands();}});
      keyPane.addEventListener("keydown",e=>{
        if(!e.isTrusted||!activeRecording)return;
        if(e.key==="Escape"){
          e.preventDefault();e.stopPropagation();const b=activeRecording.button;activeRecording.key.textContent=activeRecording.value?K.display(activeRecording.value):"Add";
          activeRecording=null;recordTools.hidden=true;say("No change.");b.focus();return;
        }
        if(sh.activeElement!==activeRecording.button)return;
        e.preventDefault();e.stopPropagation();
        if(e.key==="Tab"){typed.focus();return;}
        const chord=K.chord(e);if(chord)commit(chord);
      },true);
      const reset=btn("Restore all defaults",async()=>{
        const token=period;
        const ok=await choice("Restore defaults?","Reset shortcuts, shape defaults, selection behavior, movement, and text-fit settings? Your themes, paper and drawings will stay unchanged.",[["Cancel",false],["Restore defaults",true,"primary"]]);
        // choice() closes this opening before showing its own dialog. Don't
        // revive a disposed surface or replace a later opening on resolution.
        if(disposed||period!==token+1)return;
        if(ok)K.reset();return again("keys");
      });
      keyPane.append(reset);
      return keyEditor={pane:keyPane,filter,paint:paintCommands,clear(){
        keyList.replaceChildren();recordTools.hidden=true;typed.value="";recMessage.textContent="";
      }};
    }
    const backup=section("backup","Transfer settings between installations. Boards, files, directory access, components and workspace history are never included.");
    row(backup,"Extension version"+(version?" · "+version:""),btn("Extension updates",openUpdates,{icon:"down"}),{labeled:false,keywords:"current version releases check updates"});
    const gates=new Map();
    for(const [id,title] of [["preferences","Workspace preferences"],["shortcuts","Key assignments"],["themes","Themes and custom colors"]]){
      const b=node("input","studio-switch");b.type="checkbox";b.checked=true;b.setAttribute("aria-label","Include "+title.toLowerCase());
      row(backup,title,b,{keywords:"backup import export transfer scope "+id});gates.set(id,b);
    }
    const bar=node("div","transfer-actions"),file=node("input");file.type="file";file.accept=".json,application/json";file.hidden=true;file.setAttribute("aria-label","Settings file");
    const pending=node("div","transfer-pending"),sum=node("span");pending.hidden=true;
    let draft=null,busy=false,fileToken=0,chooserPeriod=0;
    const scopes=()=>[...gates].filter(([,b])=>b.checked).map(([s])=>s);
    const scopeNames={preferences:"workspace preferences",shortcuts:"shortcuts",themes:"themes"};
    const deps={K,A,P,paperKey:globalThis.RevPaperSettings?.key||"exr.paper.v1"};
    const available=()=>{if(!A||!P||!paper||!appearance||!K.exportProfile||K.profileState?.()!=="ready")throw Error("Settings aren’t ready. Reopen Settings and try again.");};
    async function exportLocal(){
      if(!active())return;const token=period;
      try{
        available();const scope=scopes();if(!scope.length)throw Error("Choose at least one section.");
        await Promise.all([paper.flush?.()||paper.ready,appearance.flush?.()||appearance.ready,K.flushProfile?.()]);
        const selectedPointer=scope.includes("preferences")?(await storage.local.get(POINTER_KEY))?.[POINTER_KEY]:"box";
        if(!active(token))return;
        const doc=make(scope,{keyboard:K.exportProfile(),paper:P.normalize(paper.get()),appearance:A.normalize(appearance.get()),pointer:selectedPointer==="lasso"?"lasso":"box"});
        const json=JSON.stringify(doc,null,2)+"\n";parse(json);prepare(doc,scope,deps);
        const url=URL.createObjectURL(new Blob([json],{type:"application/json"})),a=node("a");a.download="excalidraw-revamped-settings.json";a.href=url;
        card.append(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60_000);}
        say("Exported "+scope.map(s=>scopeNames[s]).join(", ")+".");
      }catch(e){if(active(token))say(e.message||"Could not export settings.");}
    }
    function resetFile(){++fileToken;draft=null;file.value="";pending.hidden=true;}
    function updatePending(){
      if(!draft)return;
      const included=scopes().filter(k=>has(draft.sections,k));
      confirm.disabled=!included.length||busy;
      sum.textContent=included.length?"Replace "+included.map(k=>scopeNames[k]).join(", ")+" from this file?":"Select a section contained in the file.";
    }
    const confirm=btn("Apply imported settings",async()=>{
      if(busy||!draft||!active())return;
      const token=period;busy=true;updatePending();
      try{
        available();
        await Promise.all([paper.flush?.()||paper.ready,appearance.flush?.()||appearance.ready,K.flushProfile?.()]);
        if(!active(token)||!draft)return;
        const entries=prepare(draft,scopes(),deps); // rebuild from the latest unaffected settings
        await storage.local.set(entries); // one bounded local update, no clear or remove
        if(active(token)){resetFile();say("Imported settings.");void loadPointer();}
      }catch(e){if(active(token))say(e.message||"Import failed. Settings were not changed.");}
      finally{if(active(token)){busy=false;updatePending();}}
    },{cls:"primary"});
    pending.append(sum,confirm,btn("Cancel import",()=>{resetFile();say("Import cancelled.");}));
    file.addEventListener("change",async e=>{
      if(!e.isTrusted||busy||!active(chooserPeriod))return;
      const f=file.files?.[0],ticket=++fileToken;draft=null;pending.hidden=true;file.value="";
      if(!f)return;
      try{
        available();if(f.size>MAX_BYTES)throw Error("Settings files must be under 96 KB.");
        const doc=parse(await f.text());if(!active()||ticket!==fileToken)return;
        inspect(doc,deps);draft=doc;pending.hidden=false;updatePending();say("");
        (confirm.disabled?[...gates].find(([id])=>has(doc.sections,id))?.[1]:confirm)?.focus();
      }catch(err){if(active()&&ticket===fileToken)say(err.message||"Could not read this settings file.");}
    });
    for(const b of gates.values())b.addEventListener("change",e=>{if(e.isTrusted){updatePending();if(draft)say("");}});
    bar.append(btn("Export settings",exportLocal,{icon:"download"}),btn("Import settings",()=>{
      if(active()){chooserPeriod=period;file.click();}
    },{icon:"folder"}),file);
    block(backup,bar,"backup transfer file json export settings import settings download upload");
    backup.content.append(pending);main.append(empty);empty.hidden=true;
    function jump(id,focus=true,keyQuery=""){
      if(!sections.has(id))id="appearance";
      if(keyView&&id!=="keys")keyEditor.clear();
      keyView=id==="keys";activeRecording=null;search.value="";
      for(const {el} of blocks)el.hidden=el.classList.contains("conditional-off");
      for(const group of sections.values())group.wrap.hidden=keyView&&group.id!=="keys";
      keySuggestions.replaceChildren();opener.hidden=keyView;empty.hidden=true;
      if(keyView){
        const {pane,filter,paint}=ensureKeyEditor();pane.hidden=false;filter.value=keyQuery;
        paint();main.scrollTop=0;setNav(id);if(focus)filter.focus({preventScroll:true});
      }else{
        if(keyEditor)keyEditor.pane.hidden=true;
        searchHooks.forEach(fn=>fn());
        const g=sections.get(id);main.scrollTop+=g.wrap.getBoundingClientRect().top-main.getBoundingClientRect().top-18;
        setNav(id);if(focus)g.title.focus({preventScroll:true});
      }
    }
    function findAll(){
      const q=search.value.trim().toLowerCase(),terms=q.split(/\s+/).filter(Boolean);if(!q){jump(currentId==="keys"?"appearance":currentId,false);return;}
      if(keyView)keyEditor.clear();
      activeRecording=null;keyView=false;if(keyEditor)keyEditor.pane.hidden=true;
      empty.hidden=true;keySuggestions.replaceChildren();main.scrollTop=0;
      searchHooks.forEach(fn=>fn());const counts=new Map();
      for(const b of blocks){
        const title=b.group.meta[1].toLowerCase(),text=(b.keywords+" "+b.el.textContent+" "+title).toLowerCase();
        const match=b.matcher?b.matcher(q):terms.every(t=>text.includes(t));
        b.el.hidden=!match||b.el.classList.contains("conditional-off");
        if(match&&!b.el.hidden)counts.set(b.group,(counts.get(b.group)||0)+1);
      }
      const matching=commandList(q);
      if(matching.length){
        counts.set(keysGroup,1);
        const link=btn("View "+matching.length+" matching shortcut"+(matching.length===1?"":"s"),()=>jump("keys",true,q),{icon:"keys"});
        keySuggestions.append(link);
        for(const r of matching.slice(0,4))keySuggestions.append(btn(r.label,()=>jump("keys",true,r.label),{cls:"key-result"}));
      }
      for(const group of sections.values())group.wrap.hidden=!counts.has(group);
      empty.hidden=!!counts.size;setNav("");
    }
    for(const [id,title,icon] of groups){
      const b=btn(title,()=>jump(id),{icon,cls:"studio-jump"});b.dataset.target=id;nav.append(b);navButtons.set(id,b);
    }
    nav.addEventListener("keydown",e=>{
      if(!e.isTrusted||!["ArrowUp","ArrowDown","Home","End"].includes(e.key))return;
      const all=[...navButtons.values()],i=all.indexOf(sh.activeElement);if(i<0)return;
      e.preventDefault();all[e.key==="Home"?0:e.key==="End"?all.length-1:(i+(e.key==="ArrowDown"?1:-1)+all.length)%all.length].focus();
    });
    search.addEventListener("input",e=>{if(e.isTrusted){say("");findAll();}});
    card.addEventListener("keydown",e=>{
      if(!e.isTrusted||activeRecording)return;
      if((e.metaKey||e.ctrlKey)&&!e.altKey&&e.key?.toLowerCase()==="f"){
        const target=keyView?keyEditor.filter:search;e.preventDefault();target.focus();target.select();
      }
      if(e.key==="Escape"&&sh.activeElement===search&&search.value){e.preventDefault();search.value="";findAll();}
      if(e.key==="Enter"&&sh.activeElement===search&&search.value){
        e.preventDefault();const first=main.querySelector("section:not([hidden]) .studio-section-body > :not([hidden])");
        (first?.matches("button")?first:first?.querySelector("button,input:not([type=file]),select"))?.focus();
      }
    });
    main.addEventListener("scroll",()=>{
      if(!active()||keyView||search.value||pendingScroll)return;
      pendingScroll=requestAnimationFrame(()=>{
        pendingScroll=0;if(!active()||keyView||search.value)return;
        const top=main.getBoundingClientRect().top+80;
        const visible=[...sections.values()].filter(s=>!s.wrap.hidden);
        // The last category is shorter than the viewport, so its heading may
        // never cross the regular threshold even after a successful jump.
        const atEnd=main.scrollTop>0&&main.scrollHeight-main.clientHeight-main.scrollTop<=1;
        const current=atEnd?visible.at(-1):visible.findLast(s=>s.wrap.getBoundingClientRect().top<=top);
        if(current)setNav(current.id);
      });
    },{passive:true});
    function open(id="appearance",keyQuery=""){
      if(disposed||isOpen)return;
      isOpen=true;++period;
      currentTheme=appearance?.get();search.value="";say("");
      reopeners.forEach(reset=>reset());
      for(const gate of gates.values())gate.checked=true;
      pointer.value="box";storage?.onChanged?.addListener(pointerChanged);void loadPointer();
      paperView?.reset();
      sync();jump(id,false,keyQuery);
      if(id==="keys"){search.removeAttribute("autofocus");keyEditor.filter.setAttribute("autofocus","");}
      else{keyEditor?.filter.removeAttribute("autofocus");search.setAttribute("autofocus","");}
    }
    function closeView(){
      if(!isOpen)return;
      isOpen=false;++period;++pointerSerial;
      storage?.onChanged?.removeListener?.(pointerChanged);
      if(pendingScroll)cancelAnimationFrame(pendingScroll);
      pendingScroll=0;activeRecording=null;keyEditor?.clear();keyView=false;commandIndex=undefined;
      keySuggestions.replaceChildren();search.value="";say("");busy=false;chooserPeriod=0;resetFile();
      paperView?.pause();
    }
    card.addEventListener("exr-studio-close",closeView);
    card.append(frame,close);
    open(initial,query);
    return {open,dispose(){closeView();disposed=true;}};
  }
  Object.defineProperty(globalThis,"RevSettingsStudio",{value:Object.freeze({render,transfer})});
})();
