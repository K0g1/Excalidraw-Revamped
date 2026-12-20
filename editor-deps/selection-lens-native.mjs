/* The magnifier's pinned native rasterizer. No workspace handles, network,
 * downloads, scene updates or editor instance are created by this endpoint. */
import {exportScene,getCommonBounds} from "@excalidraw/excalidraw";
import {measureStaticImage,readClosableRaster,withClosableRaster,getClosablyLeasedRaster,releaseClosableLease,createClosableRasterLease} from "./static-image.mjs";
const checkedFiles=new WeakMap();
const MAX_PIXELS=12*1024*1024;
const invalid=()=>{throw Error("Selection cannot fit the live preview budget.");};
export async function renderSelectionLens({elements,files,editingId,width,height,dpr,theme},allowLease=false) {
  if(!Array.isArray(elements)||!elements.length||elements.length>1500||
      !Number.isFinite(width)||width<1||width>720||!Number.isFinite(height)||height<1||height>480||
      !Number.isFinite(dpr)||dpr<1||dpr>2||!files||typeof files!=="object")invalid();
  let points=0,bytes=0,text=0,pixels=0;
  for(const e of elements){
    if(!e||[e.x,e.y,e.width,e.height].some(v=>!Number.isFinite(v)||Math.abs(v)>1e8))invalid();
    if((points+=e.points?.length||0)>120000||(text+=(e.text?.length||0)+(e.originalText?.length||0))>256000)invalid();
  }
  const only=elements.length===1&&elements[0].type==="image"&&!editingId&&Object.keys(files).length===1&&
    Object.hasOwn(files,elements[0].fileId)?files[elements[0].fileId]:null;
  const release=allowLease===true?null:allowLease?.release;
  if(!only)release?.();
  let raster=null;
  for(const v of Object.values(files)){
    if(typeof v?.dataURL!=="string"||!/^data:image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml)[;,]/i.test(v.dataURL)||
      (bytes+=v.dataURL.length)>16*1024*1024)invalid();
    if(v===only)raster=(allowLease?getClosablyLeasedRaster(v.dataURL,allowLease===true?undefined:allowLease):null)??readClosableRaster(v.dataURL,MAX_PIXELS);
    if(!raster)pixels+=await measureStaticImage(v,checkedFiles,MAX_PIXELS-pixels);
  }
  if(!raster){
    if(allowLease===true)releaseClosableLease(); // Preserve the primary helper's non-image fallback.
    else if(only)release?.(); // A native non-image owner was already released above.
  }
  const [l,t,r,b]=getCommonBounds(elements,new Map(elements.map(e=>[e.id,e])));
  if(![l,t,r,b].every(Number.isFinite))invalid();
  // Keep a little room for rough edges and pressure strokes even when a
  // horizontal/vertical connector has nearly zero extent on its minor axis.
  const ink=elements.reduce((n,e)=>Math.max(n,Number(e.strokeWidth)||0),1);
  const w=Math.max(2,r-l)+ink*3,h=Math.max(2,b-t)+ink*3;
  const margin=Math.min(15,height*.13,width*.13);
  const scale=Math.min((width-margin*2)/w,(height-margin*2)/h,24);
  const x=(l+r)/2-width/(2*scale), y=(t+b)/2-height/(2*scale);
  const data={elements:editingId?elements.map(e=>e.id===editingId?{...e,opacity:0}:e):elements,files};
  // Keep the active text in bounds but never paint it twice: the visual
  // proxy for its live native textarea supplies text and caret while editing.
  if(!data.elements.length)return {x,y,scale};
  async function render(environment) {
    const canvas=await exportScene({type:"canvas",data,config:{theme:theme==="dark"?"dark":"light",
      x,y,width:width/scale,height:height/scale,fit:"none",origin:"canvas",padding:0,
      scale:scale*dpr,canvasBackgroundColor:false,frames:{outline:true,name:false,clip:false},environment}});
    try{return {x,y,scale,bitmap:await createImageBitmap(canvas)};}
    finally{canvas.width=canvas.height=1;}
  }
  if(raster){
    const result=await withClosableRaster(raster,only.dataURL,render,undefined,allowLease);
    if(result)return result;
    await measureStaticImage(only,checkedFiles,MAX_PIXELS);
  }
  return render();
}
// A real secondary editor never shares a source with another adapter, even
// when a React/API replacement happens in the same extension document.
export function createNativeSelectionLensRenderer() {
  const owner=createClosableRasterLease();
  return Object.assign(async req=>{
    try{return await renderSelectionLens(req,owner);}
    catch(error){owner.release();throw error;}
  },{releaseImage:owner.release});
}
export function selectionLensRenderMode() {
  const token=location.hash.match(/^#selection-lens-([\da-f-]{36})$/i)?.[1];
  if(!token)return false;
  if(parent===window)return true;
  const host="https://excalidraw.com";
  let claimed=false;
  function open(ev){
    if(claimed||ev.source!==parent||ev.origin!==host||ev.data?.kind!=="exr-selection-lens-open-v1"||
      ev.data.token!==token||ev.ports.length!==1)return;
    claimed=true;window.removeEventListener("message",open);
    const port=ev.ports[0];let busy=false,assets=Object.create(null);
    port.onmessage=async({data:m})=>{
      if(m?.kind==="release-image"){releaseClosableLease();return;}
      if(busy||m?.kind!=="render"||!Number.isSafeInteger(m.serial))return;
      busy=true;
      try{
        if(!Array.isArray(m.assetIds)||m.assetIds.length>1500||typeof m.replace!=="object"||!m.replace||!m.request)invalid();
        const files=Object.create(null);
        for(const id of m.assetIds){
          if(typeof id!=="string"||!id.length||id.length>200)invalid();
          files[id]=Object.hasOwn(m.replace,id)?m.replace[id]:assets[id];
        }
        // Never retain unselected image bytes or retransmit unchanged bytes on
        // a drag. The native image loader receives the same URL for its cache.
        assets=files;
        const v=await renderSelectionLens({...m.request,files},!document.hidden);
        try{port.postMessage({serial:m.serial,ok:true,...v},v.bitmap?[v.bitmap]:[]);}catch{v.bitmap?.close();}
      }catch{
        releaseClosableLease();
        port.postMessage({serial:m.serial,ok:false});
      }
      finally{busy=false;}
    };
    port.start();port.postMessage({ready:true});
    window.addEventListener("pagehide",()=>{releaseClosableLease();port.close();},{once:true});
  }
  document.addEventListener("visibilitychange",()=>{if(document.hidden)releaseClosableLease();});
  window.addEventListener("message",open);
  parent.postMessage({kind:"exr-selection-lens-frame-ready-v1"},host);
  return true;
}
