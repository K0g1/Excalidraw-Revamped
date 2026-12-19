/* Both realms use the same pinned native metrics as the bundled editor. The
 * release builds this as a local IIFE; an installed extension makes no fetch. */
import {getFontString,getVerticalOffset,isRTL} from "@excalidraw/common";
import {wrapText,measureText,ShapeCache,getElementBounds,updateBoundPoint,
  isBindableElement,LinearElementEditor,moveFrameArrows,mutateElement,updateBoundArrow,
  getElementAbsoluteCoords,getTextElementAngle} from "@excalidraw/element";
const font = element => getFontString(element);
const baseline=(element,lineHeight)=>getVerticalOffset(element.fontFamily,element.fontSize,lineHeight);
function wrap(element, width) {
  const css=font(element), text=wrapText(element.originalText,css,width);
  const size=measureText(text,css,element.lineHeight);
  return {text,width:size.width,height:size.height};
}
// The path sets are the exact deterministic native sketch: both rough passes,
// cubics, free-end arrowheads and fill sets. Do not substitute a straight
// waypoint test when the renderer itself draws curves.
function ink(el) {
  const shape=ShapeCache.generateElementShape({...el}, {isExporting:true,theme:"light",canvasBackgroundColor:"#ffffff",embedsValidationStatus:null});
  return (Array.isArray(shape)?shape:[shape]).filter(Boolean).flatMap(d=>(d.sets||[]).map(s=>({
    type:s.type,ops:s.ops,width:s.type==="fillPath"?0:s.type==="fillSketch"?Math.max(0,d.options.fillWeight||1):Math.max(0,d.options.strokeWidth||1)
  })));
}
// Compute both tips using the native history/redo binding algorithm before
// storing a managed route. The interior scene-space waypoints stay untouched.
function canonicalRoute(arrow,map,fields){
  if(arrow.type!=="arrow"||arrow.elbowed||arrow.angle||arrow.points.length<2)throw Error("Unsupported canonical arrow.");
  const raw=arrow.points.map(p=>[arrow.x+p[0],arrow.y+p[1]]);
  for(const [field,i] of [["startBinding",0],["endBinding",raw.length-1]]){
    if(fields&&!fields.includes(field))continue;
    const b=arrow[field],el=map.get(b?.elementId);
    if(!el||!Array.isArray(b.fixedPoint))throw Error("Cannot canonicalize a missing native binding.");
    const local=updateBoundPoint(arrow,field,b,el,map);
    if(local){
      if(!local.every(Number.isFinite))throw Error("Native binding returned invalid coordinates.");
      raw[i]=[arrow.x+local[0],arrow.y+local[1]];
    }
  }
  const [x,y]=raw[0],points=raw.map(p=>[p[0]-x,p[1]-y]),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return {x,y,width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys),points};
}
// The same helpers Excalidraw calls for a drag or a native nudge. Restrict
// their mutable scene to one private arrow and its verified caption. Binding
// owners supply geometry only; the adapter owns history, versions and writes.
function moveBoundArrow(arrow,map,label,frameOffset,boundElementMoved=true){
  const copy=b=>b&&{...b,fixedPoint:b.fixedPoint&&[...b.fixedPoint]};
  const wire={...arrow,startBinding:copy(arrow.startBinding),endBinding:copy(arrow.endBinding),
    points:arrow.points.map(p=>[...p]),boundElements:null};
  if(arrow.fixedSegments)wire.fixedSegments=arrow.fixedSegments.map(s=>({...s,start:[...s.start],end:[...s.end]}));
  const local=new Map([[wire.id,wire]]);
  for(const binding of [wire.startBinding,wire.endBinding]){
    if(!binding)continue;
    const owner=map.get(binding.elementId);
    if(!isBindableElement(owner)||owner.isDeleted)throw Error("Missing binding owner.");
    local.set(owner.id,owner);
  }
  const caption=label&&{...label};
  if(caption){
    wire.boundElements=[{type:"text",id:caption.id}];
    local.set(caption.id,caption);
  }
  const scene={
    getNonDeletedElementsMap:()=>local,
    mutateElement(target,patch,options){
      if(target!==wire&&target!==caption)throw Error("Unexpected binding target.");
      return mutateElement(target,local,patch,options);
    }
  };
  if(frameOffset)moveFrameArrows([wire.id],frameOffset,scene);
  else updateBoundArrow(wire,scene,local,undefined,boundElementMoved);
  const {x,y,width,height,points}=wire,geometry={x,y,width,height,points};
  if(wire.elbowed)Object.assign(geometry,{fixedSegments:wire.fixedSegments,
    startIsSpecial:wire.startIsSpecial,endIsSpecial:wire.endIsSpecial});
  const text=caption&&{text:caption.text,width:caption.width,height:caption.height,
    ...LinearElementEditor.getBoundTextElementPosition(wire,caption,local)};
  return {geometry,text};
}
const nativeBounds=(e,map)=>getElementBounds({...e},map);
// Readonly scene placement for the magnifier's idle label hit layer, including
// native arrow caption positions (which are not always in the label's x/y).
function magnifierText(element,map) {
  const [x,y]=getElementAbsoluteCoords(element,map);
  return {x,y,angle:getTextElementAngle(element,map.get(element.containerId)||null),
    font:font(element),direction:isRTL(element.text)?"rtl":"ltr"};
}
Object.defineProperty(globalThis,"RevFitMetrics",{value:Object.freeze({font,wrap,baseline,isRTL,ink,nativeBounds,canonicalRoute,moveBoundArrow,magnifierText}),configurable:true});
