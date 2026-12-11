/* Both realms use the same pinned native metrics as the bundled editor. The
 * release builds this as a local IIFE; an installed extension makes no fetch. */
import {getFontString,getVerticalOffset,isRTL} from "@excalidraw/common";
import {wrapText,measureText,ShapeCache,getElementBounds,updateBoundPoint} from "@excalidraw/element";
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
const nativeBounds=(e,map)=>getElementBounds({...e},map);
Object.defineProperty(globalThis,"RevFitMetrics",{value:Object.freeze({font,wrap,baseline,isRTL,ink,nativeBounds,canonicalRoute}),configurable:true});
