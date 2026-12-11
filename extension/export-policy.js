/* Shared by the isolated user gesture and the disposable, offline export frame. */
(() => {
  "use strict";
  const MiB=2**20, formats=Object.freeze({png:"image/png",svg:"image/svg+xml",pdf:"application/pdf"});
  const limits=Object.freeze({elements:20000,points:500000,inputChars:80*MiB,outputBytes:96*MiB,
    imagePixels:32*MiB,outputPixels:32*MiB,edgeMin:64,edgeMax:8192,paddingMax:128});
  const defaults=Object.freeze({format:"png",edge:2048,padding:16,transparent:false,pdfDpi:300});
  function settings(v={}) {
    if(!v||!Object.hasOwn(formats,v.format)||!Number.isInteger(v.edge)||v.edge<limits.edgeMin||v.edge>limits.edgeMax||
       !Number.isInteger(v.padding)||v.padding<0||v.padding>limits.paddingMax||typeof v.transparent!=="boolean"||
       ![150,300,600].includes(v.pdfDpi))throw Error("Choose valid export settings before downloading.");
    return {format:v.format,edge:v.edge,padding:v.padding,transparent:v.transparent,pdfDpi:v.pdfDpi};
  }
  function preferred(v) {try{return settings(v);}catch{return {...defaults};}}
  const visible=e=>e&&!e.isDeleted&&e.type!=="selection";
  function drawing(scene) {
    if(!scene||!Array.isArray(scene.elements))throw Error("The active drawing could not be read.");
    const input=scene.elements.filter(visible);
    if(!input.length)throw Error("This drawing is empty. Add a shape before exporting.");
    if(input.length>limits.elements)throw Error("Visual exports support up to 20,000 elements. Export a .excalidraw copy for the complete drawing.");
    const files=Object.create(null);
    let chars=0,points=0,textChars=0;
    const elements=input.map(e=>{
      if(!["rectangle","diamond","ellipse","text","line","arrow","freedraw","image","frame","stickynote"].includes(e.type))
        throw Error("This drawing contains an unsupported live or custom object. Use Export a copy to preserve it.");
      if(![e.x,e.y,e.width,e.height].every(n=>Number.isFinite(n)&&Math.abs(n)<=1e9))throw Error("Drawing coordinates exceed the export limit.");
      if(e.type==="text"&&typeof e.fontFamily==="string"&&!/^\d+$/.test(e.fontFamily))throw Error("This drawing uses a custom online font. Choose a bundled font before exporting.");
      const textSize=(e.text?.length||0)+(e.originalText?.length||0);chars+=textSize;textChars+=textSize;
      if(textChars>2e6)throw Error("Text exceeds the visual export budget.");
      for(const key of ["strokeColor","backgroundColor"]){
        if(e[key]!=null&&(typeof e[key]!=="string"||e[key].length>100||/url|var\(|@|[;{}]/i.test(e[key])))throw Error("A shape has an unsupported export color.");
      }
      if(e.points) {points+=e.points.length;if(points>limits.points)throw Error("This drawing has too many stroke points for a visual export.");}
      if(e.type==="image"){
        const id=e.fileId, f=id&&Object.hasOwn(scene.files||{},id)&&scene.files[id];
        if(!f||typeof f.dataURL!=="string"||!/^data:image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml)[;,]/i.test(f.dataURL))
          throw Error("An embedded image is missing or unsupported. No file was exported.");
        if(!Object.hasOwn(files,id)){chars+=f.dataURL.length;files[id]={id,mimeType:f.mimeType,dataURL:f.dataURL,created:0};}
      }
      if(chars>limits.inputChars)throw Error("Embedded images or text exceed the visual export budget. Export a smaller drawing.");
      // Do not transport non-rendering metadata or link targets to exported files.
      const {customData,link,...visual}=e;
      return {...visual,link:null};
    });
    const color=scene.appState?.viewBackgroundColor;
    if(color!=null&&(typeof color!=="string"||color.length>100||/url|var\(|@|[;{}]/i.test(color)))throw Error("The board background is not a static export color.");
    return {elements,appState:{viewBackgroundColor:color||"#ffffff"},files};
  }
  function rasterScale(w,h,edge) {
    if(!(w>0&&h>0&&Number.isFinite(w)&&Number.isFinite(h)))throw Error("Drawing bounds could not be measured.");
    const scale=edge/Math.max(w,h);
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    if(Math.max(width,height)>limits.edgeMax||width*height>limits.outputPixels)throw Error("These dimensions exceed the 32-megapixel export limit. Choose a smaller resolution.");
    return scale;
  }
  const api=Object.freeze({formats,limits,defaults,settings,preferred,drawing,rasterScale});
  Object.defineProperty(globalThis,"RevExportPolicy",{value:api});
  if(typeof module==="object"&&module.exports)module.exports=api;
})();
