/* Static image geometry checks shared by offline exports and the live selection lens. */
const fail=message=>{throw Error(message);};
export function checkedSVG(svg,embedded=false) {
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
// Read metadata without constructing a raster surface. Cache only a weakly
// held file object and URL; a changed asset is measured again.
export async function measureStaticImage(file,cache,remaining=Infinity,decode=false) {
  const {dataURL}=file;
  const prior=cache?.get(file);if(prior?.url===dataURL&&!decode){if(prior.pixels>remaining)fail("Embedded images exceed the source pixel limit.");return prior.pixels;}
  if(/^data:image\/svg\+xml[;,]/i.test(dataURL))readSVG(dataURL);
  const im=new Image();im.decoding="async";im.src=dataURL;
  try{
    await new Promise((resolve,reject)=>{if(im.complete){if(im.naturalWidth)resolve();else reject();}else{im.onload=resolve;im.onerror=reject;}});
    const n=im.naturalWidth*im.naturalHeight;if(!Number.isSafeInteger(n)||n<=0)throw Error("Unreadable image.");
    if(n>remaining)fail("Embedded images exceed the source pixel limit.");
    if(decode)try{await im.decode();}catch{fail("An embedded image could not be rendered. No incomplete file was downloaded.");}
    cache?.set(file,{url:dataURL,pixels:n});return n;
  }finally{im.onload=im.onerror=null;im.removeAttribute("src");}
}
export async function validateImages(files) {
  let pixels=0;
  for(const file of Object.values(files)){
    try{pixels+=await measureStaticImage(file,null,RevExportPolicy.limits.imagePixels-pixels,true);}
    catch(e){if(e?.message?.includes("pixel limit"))fail("Embedded images exceed the 32-megapixel source limit.");throw e;}
  }
}
