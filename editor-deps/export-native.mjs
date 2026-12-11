/* User-invoked visual export renderer. Its frame has no file handles, board paths,
 * runtime messages or download powers. It returns just the requested artifact. */
import {exportScene,Fonts} from "@excalidraw/excalidraw";
const fail=message=>{throw Error(message);};
function checkedSVG(svg,embedded=false) {
  // Detached SVG. Keep static graphics, text, image data and local fragment refs.
  // Reject active/network content rather than silently exporting a different image.
  if(svg?.localName!=="svg"||svg.querySelector("parsererror,script,foreignObject,iframe,object,embed,animate,animateMotion,animateTransform,set"))
    fail("An SVG contains non-static or unreadable content. Use a static image instead.");
  const nodes=[svg,...svg.querySelectorAll("*")];
  if(nodes.length>200000)fail("SVG exceeds the visual export budget.");
  for(const el of nodes){
    if(el.namespaceURI!=="http://www.w3.org/2000/svg"||/^(?:script|foreignobject|iframe|object|embed|animate.*|set|discard|handler|listener|audio|video|link)$/i.test(el.localName))
      fail("Active or non-SVG content cannot be exported.");
    for(const a of [...el.attributes]){
      const v=a.value.trim();
      if(/^on/i.test(a.localName))fail("Active SVG content cannot be exported.");
      if(["href","src","base"].includes(a.localName)&&v&&!v.startsWith("#")&&!/^data:image\/(?:png|jpeg|gif|avif|webp|bmp)[;,]/i.test(v)){
        if(!embedded&&/^data:image\/svg\+xml[;,]/i.test(v))readSVG(v);
        else fail("The SVG references an external resource. Embed the image before exporting.");
      }
      if(/url\(/i.test(v)&&cssExternal(v))fail("An SVG style references an external resource.");
    }
    if(el.localName==="style"&&cssExternal(el.textContent))fail("An SVG style references an external resource.");
  }
}
function cssExternal(css) {
  if(/@(?!font-face\b)|\b(?:image-set|cross-fade|paint|element|src|var|attr)\s*\(|\\|\/\*/i.test(css))return true;
  for(const m of css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gis)){
    if(!/^(?:#|data:(?:font\/(?:woff2?|ttf|otf)|application\/(?:font-woff2?|octet-stream)|image\/(?:png|jpeg|gif|webp))[;,])/i.test(m[2]))return true;
  }return false;
}
function readSVG(data){
  const comma=data.indexOf(","),header=data.slice(0,comma),payload=data.slice(comma+1);
  let xml;
  try{xml=/;base64/i.test(header)?new TextDecoder().decode(Uint8Array.from(atob(payload),s=>s.charCodeAt(0))):decodeURIComponent(payload);}catch{fail("An embedded SVG could not be decoded.");}
  if(xml.length>8*2**20||/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml))fail("Embedded SVG must be static and under 8 MiB.");
  const img=new DOMParser().parseFromString(xml,"image/svg+xml");
  checkedSVG(img.documentElement,true);
}
async function validateImages(files) {
  let pixels=0;
  for(const {dataURL} of Object.values(files)){
    if(/^data:image\/svg\+xml[;,]/i.test(dataURL))readSVG(dataURL);
    const im=new Image();im.src=dataURL;
    try{
      await new Promise((resolve,reject)=>{if(im.complete){if(im.naturalWidth)resolve();else reject();}else{im.onload=resolve;im.onerror=reject;}});
      pixels+=im.naturalWidth*im.naturalHeight;
      if(!im.naturalWidth||!im.naturalHeight)throw Error();
      if(pixels>RevExportPolicy.limits.imagePixels)fail("Embedded images exceed the 32-megapixel source limit.");
      await im.decode();
    }catch(e){throw Error(e?.message?.includes("source limit")?e.message:"An embedded image could not be rendered. No incomplete file was downloaded.");}
    finally{im.onload=im.onerror=null;im.removeAttribute("src");}
  }
}
const enc=new TextEncoder(),ascii=s=>enc.encode(s);
async function pdfFromCanvas(canvas){
  // Lossless DeviceRGB strips, streamed into a single Flate image. Text stays
  // crisp without JPEG artifacts; a PDF reader scales the single page uniformly.
  const {width:w,height:h}=canvas,ctx=canvas.getContext("2d",{willReadFrequently:true});
  let y=0;
  const rgb=new ReadableStream({pull(controller){
    if(y>=h){controller.close();return;}
    const rows=Math.min(32,h-y),rgba=ctx.getImageData(0,y,w,rows).data,out=new Uint8Array(w*rows*3);
    for(let a=0,b=0;a<rgba.length;a+=4){const alpha=rgba[a+3]/255;
      for(let k=0;k<3;k++)out[b++]=Math.round(255+(rgba[a+k]-255)*alpha);}
    y+=rows;controller.enqueue(out);
  }});
  const compressed=await new Response(rgb.pipeThrough(new CompressionStream("deflate"))).blob();
  const pageW=(792*w/Math.max(w,h)).toFixed(4),pageH=(792*h/Math.max(w,h)).toFixed(4);
  const paint=ascii(`q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Board Do\nQ\n`);
  let len=0;const parts=[],offsets=[0];
  const put=d=>{if(typeof d==="string")d=ascii(d);parts.push(d);len+=d.size??d.byteLength;};
  const obj=(n,...body)=>{offsets[n]=len;put(`${n} 0 obj\n`);body.forEach(put);put("\nendobj\n");};
  put("%PDF-1.4\n");put(new Uint8Array([37,226,227,207,211,10]));
  obj(1,"<< /Type /Catalog /Pages 2 0 R >>");obj(2,"<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Board 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4,`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${compressed.size} >>\nstream\n`,compressed,"\nendstream");
  obj(5,`<< /Length ${paint.byteLength} >>\nstream\n`,paint,"endstream");
  const xref=len;
  put("xref\n0 6\n0000000000 65535 f \n");for(const off of offsets.slice(1))put(`${String(off).padStart(10,"0")} 00000 n \n`);
  put(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts,{type:"application/pdf"});
}
// Embed the shipped WOFF2 ranges without Excalidraw's WebAssembly subsetting
// worker. Extension CSP disallows wasm-eval. Fetch only pinned local font URLs.
function unicodeMatches(range,points){
  if(!range||range.toLowerCase()==="u+0-10ffff")return true;
  for(const s of range.split(",")){
    const m=s.trim().match(/^U\+([a-f\d?]+)(?:-([a-f\d]+))?$/i);if(!m)continue;
    const lo=parseInt(m[1].replaceAll("?","0"),16),hi=parseInt((m[2]||m[1]).replaceAll("?","f"),16);
    if(points.some(p=>p>=lo&&p<=hi))return true;
  }return false;
}
async function embeddedFonts(svg){
  const used=new Map();
  for(const e of svg.querySelectorAll("text")){
    let familyList=e.getAttribute("font-family")||e.style.fontFamily||"";
    // Preserve the native face when present; on another device, supply its
    // portable metric-compatible fallback rather than relying on an arbitrary sans.
    if(/(?:^|,)\s*Helvetica\s*(?:,|$)/i.test(familyList)&&!familyList.includes("Liberation Sans")){
      familyList=familyList.replace(/\bHelvetica\b/,"Helvetica, Liberation Sans");
      e.setAttribute("font-family",familyList);
    }
    const families=familyList.split(",");
    for(let name of families){
      name=name.trim().replace(/^['"]|['"]$/g,"");const set=used.get(name)||new Set;
      for(const c of e.textContent)set.add(c.codePointAt(0));
      used.set(name,set);
    }
  }
  const rules=[],seen=new Set(),base=new URL("editor-vendor/fonts/",document.baseURI).href;
  for(const font of Fonts.registered.values())for(const item of font.fontFaces){
    const chars=used.get(item.cssFamily);if(!chars?.size)continue;
    const ff=item.fontFace;
    if(!unicodeMatches(ff.unicodeRange,[...chars]))continue;
    const href=item.urls.map(String).find(u=>u.startsWith(base));if(!href)continue;
    const key=item.cssFamily+" "+href;if(seen.has(key))continue;seen.add(key);
    const res=await fetch(href);if(!res.ok)fail("A bundled font could not be embedded.");
    const bytes=new Uint8Array(await res.arrayBuffer());let raw="";
    for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
    rules.push('@font-face{font-family:'+JSON.stringify(item.cssFamily)+';font-weight:'+ff.weight+';font-style:'+ff.style+
      ';unicode-range:'+ff.unicodeRange+';src:url(data:font/woff2;base64,'+btoa(raw)+') format("woff2");}');
  }
  const style=svg.querySelector("style.style-fonts");
  if(style)style.textContent=rules.join("\n");
}
async function render(scene,spec) {
  const P=globalThis.RevExportPolicy, v=P.settings(spec),data=P.drawing(scene);
  await validateImages(data.files);
  const edge=v.format==="pdf"?11*v.pdfDpi:v.edge;
  const config={theme:"light",padding:v.padding,embedScene:false,canvasBackgroundColor:v.transparent&&v.format!=="pdf"?false:undefined};
  if(v.format==="svg"){
    const svg=await exportScene({type:"svg",data,config:{...config,renderEmbeddables:false,skipInliningFonts:true}});
    await embeddedFonts(svg);checkedSVG(svg);
    return new Blob([svg.outerHTML.replaceAll("&nbsp;","&#160;")],{type:"image/svg+xml"});
  }
  const canvas=await exportScene({type:"canvas",data,config:{...config,scale:(w,h)=>P.rasterScale(w,h,edge)}});
  try{
    if(Math.max(canvas.width,canvas.height)!==edge||canvas.width*canvas.height>P.limits.outputPixels)fail("The renderer could not produce the requested resolution.");
    if(v.format==="pdf")return await pdfFromCanvas(canvas);
    return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("PNG encoding failed.")),"image/png"));
  }finally{canvas.width=canvas.height=1;}
}
export function exportMode(){
  const token=location.hash.match(/^#board-export-([\da-f]{8}-[\da-f-]{27})$/i)?.[1];
  if(!token)return false;
  if(window===parent)return true;
  let claimed=false;
  window.addEventListener("message",ev=>{
    if(claimed||ev.source!==parent||ev.origin!=="https://excalidraw.com"||ev.data?.kind!=="exr-export-open-v1"||
       ev.data.token!==token||ev.ports?.length!==1)return;
    claimed=true;
    const port=ev.ports[0];
    port.onmessage=async({data:m})=>{port.onmessage=null;
      try{
        if(m?.kind!=="render")fail("Export request was invalid.");
        const blob=await render(m.scene,m.settings);
        if(!blob.size||blob.size>RevExportPolicy.limits.outputBytes)fail("Export exceeds the 96 MiB file limit.");
        port.postMessage({ok:true,blob});
      }catch(e){port.postMessage({ok:false,error:String(e?.message||"Drawing could not be exported.").slice(0,240)});}
      finally{port.close();}
    };port.start();port.postMessage({ready:true});
  });
  parent.postMessage({kind:"exr-export-frame-ready-v1"},"https://excalidraw.com");return true;
}
