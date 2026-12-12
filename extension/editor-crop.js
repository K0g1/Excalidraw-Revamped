/* Isolated world: only an explicitly claimed raster selection can leave the PDF pane.
 * Raw PDFs, workspace paths, renderer handles and the rest of each page never enter
 * the hosted editor. The chosen PNG and geometry are ordinary Excalidraw data. */
(() => {
  "use strict";
  const fail = text => { throw Error(text); };
  const limits = Object.freeze({ bytes: 12 * 1024 * 1024, pixels: 4000000, axis: 3072, board: 2400 });
  const bounded = (v,max) => Number.isFinite(v) && v>0 && v<=max;
  const anchor = (v) => Number.isFinite(v) ? Math.max(0,Math.min(1,v)) : 0.5;
  function viewportPoint(v,p) {
    if (!v || v.readOnly || v.editing) fail("Finish editing and use an editable local whiteboard.");
    if (!bounded(v.zoom,100) || ![v.offsetLeft,v.offsetTop,v.scrollX,v.scrollY].every(Number.isFinite) ||
        !bounded(v.width,100000) || !bounded(v.height,100000)) fail("The canvas position is unavailable; try again.");
    const x = p ? p.clientX-v.offsetLeft : v.width/2, y = p ? p.clientY-v.offsetTop : v.height/2;
    if (![x,y].every(Number.isFinite) || x<0 || y<0 || x>v.width || y>v.height) fail("Drop the selection inside the whiteboard.");
    return { x:x/v.zoom-v.scrollX, y:y/v.zoom-v.scrollY };
  }
  function geometry(p,point) {
    if (p?.mimeType!=="image/png" || !(p.bytes instanceof ArrayBuffer) || p.bytes.byteLength<33 || p.bytes.byteLength>limits.bytes)
      fail("The selection is not a supported PNG image; try a smaller crop.");
    const dv=new DataView(p.bytes), w=dv.getUint32(16), h=dv.getUint32(20);
    if (dv.getUint32(0)!==0x89504e47 || dv.getUint32(4)!==0x0d0a1a0a ||
        dv.getUint32(8)!==13 || dv.getUint32(12)!==0x49484452 ||
        !bounded(w,limits.axis) || !bounded(h,limits.axis) || w*h>limits.pixels ||
        w!==p.pixelWidth || h!==p.pixelHeight || !bounded(p.width,1e9) || !bounded(p.height,1e9))
      fail("The crop has invalid dimensions; select the area again.");
    const factor=Math.min(1,limits.board/Math.max(p.width,p.height)),width=p.width*factor,height=p.height*factor;
    const x=point.x-width*anchor(p.anchorX), y=point.y-height*anchor(p.anchorY);
    if (![x,y].every(n=>Number.isFinite(n)&&Math.abs(n)<=1e9)) fail("The crop is outside the editable canvas.");
    return {x,y,width,height,pixelWidth:w,pixelHeight:h};
  }
  function pngUrl(bytes) {
    return new Promise((res,rej)=>{
      const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=()=>rej(Error("The selected image could not be read.")); r.onabort=()=>rej(Error("Image insertion canceled."));
      r.readAsDataURL(new Blob([bytes],{type:"image/png"}));
    });
  }
  async function digest(bytes){
    const result=await crypto.subtle.digest("SHA-256",bytes);
    return Array.from(new Uint8Array(result),v=>v.toString(16).padStart(2,"0")).join("");
  }
  function imageDigest(url){
    if(typeof url!=="string"||!url.startsWith("data:image/png;base64,")||url.length>22+4*Math.ceil(limits.bytes/3))
      fail("Select a PDF crop with its original image intact.");
    return digest(new TextEncoder().encode(url));
  }
  function selected(view){
    if(view?.editing||view?.readOnly)return null;
    const ids=Object.entries(view?.selectedElementIds||{}).filter(([,v])=>v);
    if(ids.length!==1||!/^rev-crop-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ids[0][0]))return null;
    return ids[0][0];
  }
  Object.defineProperty(globalThis,"RevBoardCrop",{value:Object.freeze({viewportPoint,geometry,pngUrl,limits,digest,imageDigest,selected})});
})();
