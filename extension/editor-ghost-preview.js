/* The staged branch overlay owns SVG only: no scene/file API, network,
 * observers, animation clock, or events. The adapter supplies one pane.
 * The immutable element DTO is the same projected geometry used to commit. */
(() => {
  "use strict";
  const NS="http://www.w3.org/2000/svg",MAX_ELEMENTS=512, MAX_POINTS=128;
  const kinds=new Set(["rectangle","ellipse","diamond","text","image","arrow","line"]);
  const fonts={1:"Virgil",2:"Helvetica, Arial",3:"Cascadia",5:"Excalifont",6:"Nunito",
    7:"Lilita One",8:"Comic Shanns",9:"Liberation Sans",10:"Assistant"};
  const finite=n=>typeof n==="number"&&Number.isFinite(n);
  const bounded=(n,lo,hi,f)=>finite(n)?Math.min(hi,Math.max(lo,n)):f;
  const value=n=>Math.round(n*1e5)/1e5;
  const pair=p=>p?.map(value).join(" ");
  let sequence=0;
  function color(v){
    // Serialized native colors, not CSS variables, pattern URLs or external
    // resources that a drawing could point at. The theme glows are CSS-owned.
    if(typeof v!=="string"||v.length>80)return null;
    const s=v.trim();
    return /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|[a-z]{1,24}|(?:rgba?|hsla?|hwb|oklch|oklab|lch|lab)\([\d\s.,/+%a-z-]+\))$/i.test(s)?s.toLowerCase():null;
  }
  const inkColor=v=>{const s=color(v);return s==="transparent"||s==="none"?null:s;};
  function pose(view){
    const z=finite(view?.zoom)?view.zoom:view?.zoom?.value,x=view?.scrollX,y=view?.scrollY;
    if(!finite(z)||z<=0||z>30||!finite(x)||!finite(y)||Math.max(Math.abs(x),Math.abs(y))>1e9||view.readOnly||view.viewModeEnabled||view.editing)return null;
    return `matrix(${z} 0 0 ${z} ${x*z} ${y*z})`;
  }
  function corner(n,r){
    if(r?.type===3)return Math.min(n*.25,bounded(r.value,0,n,32));
    return r?.type===1||r?.type===2?n*.25:0;
  }
  function rect(w,h,r){
    return r>0?`M${r} 0H${w-r}Q${w} 0 ${w} ${r}V${h-r}Q${w} ${h} ${w-r} ${h}H${r}Q0 ${h} 0 ${h-r}V${r}Q0 0 ${r} 0Z`:`M0 0H${w}V${h}H0Z`;
  }
  function ellipse(w,h){
    return `M0 ${h/2}A${w/2} ${h/2} 0 1 0 ${w} ${h/2}A${w/2} ${h/2} 0 1 0 0 ${h/2}Z`;
  }
  function diamond(w,h,r){
    const points=[[w/2,0],[w,h/2],[w/2,h],[0,h/2]];
    if(!r)return "M"+points.map(pair).join("L")+"Z";
    const q=Math.min(.35,r/Math.hypot(w/2,h/2)),near=(a,b)=>[a[0]+(b[0]-a[0])*q,a[1]+(b[1]-a[1])*q];
    return points.map((p,i)=>`${i?"L":"M"}${pair(near(p,points[(i+3)%4]))}Q${pair(p)} ${pair(near(p,points[(i+1)%4]))}`).join("")+"Z";
  }
  function arrowHead(p,tip,kind,weight){
    if(!["arrow","triangle","triangle_outline","circle","circle_outline","bar","diamond","diamond_outline"].includes(kind))return "";
    const dx=tip[0]-p[0],dy=tip[1]-p[1],d=Math.hypot(dx,dy);
    if(!d)return "";
    const a=dx/d,b=dy/d,leg=Math.min(d*.45,10+2*weight),side=leg*.48;
    const from=(forward,lateral)=>[tip[0]+a*forward-b*lateral,tip[1]+b*forward+a*lateral];
    const left=from(-leg,side),right=from(-leg,-side);
    if(kind==="bar")return "M"+pair(from(0,side))+"L"+pair(from(0,-side));
    if(kind.startsWith("circle")){
      const center=from(-side,0),r=value(side);
      return `M${value(center[0]-r)} ${value(center[1])}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
    }
    return "M"+pair(left)+"L"+pair(tip)+"L"+pair(right)+
      (kind.startsWith("diamond")?"L"+pair(from(-leg*2,0))+"Z":kind.startsWith("triangle")?"Z":"");
  }
  function geometry(e){
    if(!e||!kinds.has(e.type)||e.isDeleted||![e.x,e.y,e.width,e.height].every(n=>finite(n)&&Math.abs(n)<=1e8))return null;
    const w=e.width,h=e.height,angle=finite(e.angle)?value((e.angle%(2*Math.PI))*180/Math.PI):0;
    const isLink=e.type==="arrow"||e.type==="line",stroke=bounded(e.strokeWidth,.1,32,2);
    let path,decoration="",heads="",cx=w/2,cy=h/2;
    if(isLink){
      const pts=e.points;
      if(!Array.isArray(pts)||pts.length<2||pts.length>MAX_POINTS||!pts.every(p=>Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(n=>finite(n)&&Math.abs(n)<=1e8)))return null;
      const clean=pts.map(p=>[p[0],p[1]]);
      path="M"+clean.map(pair).join("L");
      const xx=clean.map(p=>p[0]),yy=clean.map(p=>p[1]);
      cx=(Math.min(...xx)+Math.max(...xx))/2;cy=(Math.min(...yy)+Math.max(...yy))/2;
      const first=clean[0],last=clean.at(-1),
        second=clean.find(p=>p[0]!==first[0]||p[1]!==first[1]),
        penultimate=clean.findLast(p=>p[0]!==last[0]||p[1]!==last[1]);
      if(second&&e.startArrowhead)heads+=arrowHead(second,first,e.startArrowhead,stroke);
      const end=Object.hasOwn(e,"endArrowhead")?e.endArrowhead:e.type==="arrow"?"arrow":null;
      if(penultimate&&end)heads+=arrowHead(penultimate,last,end,stroke);
    }else{
      if(w<=0||h<=0)return null;
      const r=corner(Math.min(w,h),e.roundness);
      path=e.type==="ellipse"?ellipse(w,h):e.type==="diamond"?diamond(w,h,r):rect(w,h,r);
      if(e.type==="image"){
        const x=w*.24,y=h*.74,r=Math.min(w,h)*.055,u=w*.62,v=h*.33;
        decoration=`M${x} ${y}l${w*.19} ${-h*.24} ${w*.13} ${h*.13} ${w*.12} ${-h*.15} ${w*.15} ${h*.26}M${u-r} ${v}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
      }
    }
    const align=e.textAlign==="center"?"middle":e.textAlign==="right"?"end":"start";
    const size=bounded(e.fontSize,1,512,20),lineHeight=bounded(e.lineHeight,.5,4,1.25)*size;
    const text=e.type==="text"&&typeof e.text==="string"?e.text.slice(0,512).replace(/\r\n?/g,"\n").split("\n").slice(0,16):null;
    const opacity=bounded(e.opacity,0,100,100)/100;
    return {kind:e.type,isLink,w,h,path,heads,decoration,text,size,lineHeight,align,font:fonts[e.fontFamily]||"system-ui",
      transform:`translate(${value(e.x)} ${value(e.y)})`+(angle?` rotate(${angle} ${value(cx)} ${value(cy)})`:""),
      stroke,opacity,rough:e.roughness===2?2:e.roughness===1?1:0,
      strokeStyle:e.strokeStyle==="dotted"?"dotted":e.strokeStyle==="dashed"?"dashed":"solid",
      fillStyle:e.fillStyle==="cross-hatch"?"cross-hatch":e.fillStyle==="hachure"?"hachure":"solid",
      ink:inkColor(e.strokeColor),fill:!isLink?inkColor(e.backgroundColor):null};
  }
  function install({root,isAllowed=()=>true}){
    const doc=root?.ownerDocument;
    if(!doc)return null;
    let surface=null,svg=null,camera=null,links=null,nodes=null,previousPose=null,closed=false;
    const entries=new Map();
    const create=(tag,attrs={},className="")=>{
      const e=doc.createElementNS(NS,tag);
      for(const [name,v] of Object.entries(attrs))e.setAttribute(name,String(v));
      if(className)e.setAttribute("class",className);
      return e;
    };
    const allowed=()=>!closed&&root.isConnected&&!root.closest?.("[inert]")&&isAllowed();
    function clear(){
      svg?.remove();svg=camera=links=nodes=surface=previousPose=null;entries.clear();
    }
    function mount(target){
      clear();surface=target;
      svg=create("svg",{"aria-hidden":true,focusable:false,width:"100%",height:"100%","data-exr-branch-preview":""},"exr-branch-ghost");
      camera=create("g",{},"exr-branch-ghost-camera");links=create("g");nodes=create("g");
      camera.append(links,nodes);svg.append(camera);
      const lens=target.querySelector(".exr-selection-magnifier");
      target.insertBefore(svg,lens?.parentNode===target?lens:null);
    }
    function setView(view){
      if(!svg)return false;
      const next=pose(view);
      if(!next||!allowed()||!surface.isConnected){clear();return false;}
      if(next!==previousPose){camera.setAttribute("transform",next);previousPose=next;}
      return true;
    }
    const strokePath=(d,c)=>create("path",{d,"vector-effect":"non-scaling-stroke"},c);
    function draw(spec){
      const {kind,path,heads,decoration,text,size,lineHeight,align,font,transform,stroke,opacity,strokeStyle,fillStyle,ink,fill}=spec;
      const element=create("g",{transform,"data-exr-branch-ghost":"","data-ghost-kind":kind,"data-ghost-stroke":strokeStyle,"data-ghost-roughness":spec.rough},"exr-branch-ghost-item");
      element.style.setProperty("--exr-ghost-width",bounded(stroke*.65+1,1.2,4.3,2)+"px");
      element.style.setProperty("--exr-ghost-opacity",opacity);
      if(ink)element.style.setProperty("--exr-ghost-ink",ink);
      if(fill){
        element.append(create("path",{d:path,fill},"exr-branch-ghost-fill"));
        if(fillStyle!=="solid"){
          const id="exr-ghost-hatch-"+(++sequence);
          const pat=create("pattern",{id,patternUnits:"userSpaceOnUse",width:8,height:8});
          pat.append(create("path",{d:"M-2 2L2 -2M0 8L8 0M6 10L10 6"+(fillStyle==="cross-hatch"?"M-2 6L2 10M0 0L8 8M6 -2L10 2":""),fill:"none",stroke:fill,"stroke-width":"1.4"}));
          const defs=create("defs");defs.append(pat);
          element.append(defs,create("path",{d:path,fill:`url(#${id})`},"exr-branch-ghost-hatch"));
        }
      }
      for(const mode of ["dark","light","ink"]){
        element.append(strokePath(path,"exr-branch-ghost-"+mode));
        if(heads)element.append(strokePath(heads,"exr-branch-ghost-"+mode+" exr-branch-ghost-head"));
      }
      if(decoration)element.append(strokePath(decoration,"exr-branch-ghost-decoration"));
      if(text){
        const x=align==="middle"?spec.w/2:align==="end"?spec.w:0;
        const title=create("text",{x,y:0,"text-anchor":align,"dominant-baseline":"hanging","font-family":font,"font-size":size,"vector-effect":"non-scaling-stroke"},"exr-branch-ghost-text");
        for(let i=0;i<text.length;i++){
          const span=create("tspan",{x,y:value(i*lineHeight)});span.textContent=text[i];title.append(span);
        }
        element.append(title);
      }
      return element;
    }
    function update({elements,view}={}){
      if(!Array.isArray(elements)||elements.length<1||elements.length>MAX_ELEMENTS||!allowed()||!pose(view)){clear();return false;}
      const target=root.matches?.(".excalidraw")?root:root.querySelector?.(".excalidraw");
      if(!target?.isConnected){clear();return false;}
      if(target!==surface||!svg?.isConnected)mount(target);
      if(!setView(view))return false;
      const seen=new Set();
      for(let i=0;i<elements.length;i++){
        const e=elements[i],key=typeof e?.id==="string"&&e.id.length<=220?"id:"+e.id:"offset:"+i;
        if(seen.has(key))continue;
        const prior=entries.get(key);
        if(prior?.source===e){seen.add(key);continue;}
        const spec=geometry(e);
        if(!spec)continue;
        const node=draw(spec),parent=spec.isLink?links:nodes;
        if(prior?.node.parentNode===parent)prior.node.replaceWith(node);
        else{prior?.node.remove();parent.append(node);}
        seen.add(key);entries.set(key,{source:e,node});
      }
      for(const [key,record] of entries)if(!seen.has(key)){record.node.remove();entries.delete(key);}
      if(!entries.size){clear();return false;}
      return true;
    }
    return {update,setView,clear,close(){closed=true;clear();}};
  }
  Object.defineProperty(globalThis,"RevGhostPreview",{value:Object.freeze({install,geometry,pose})});
})();
