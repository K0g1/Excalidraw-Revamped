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

// A deliberately narrow fast path for a single static PNG/JPEG. Parse the
// encoded header before requesting a decoded surface. Unsupported structures
// use the existing native image path rather than changing their rendering.
const PNG_MAGIC=[137,80,78,71,13,10,26,10];
function pngSize(bytes,v) {
  if(bytes.length<45||!PNG_MAGIC.every((n,i)=>bytes[i]===n))return null;
  let p=8,size=null,sawPixels=false;
  for(let n=0;p+12<=bytes.length&&n<65536;n++){
    const length=v.getUint32(p),tag=v.getUint32(p+4),next=p+length+12;
    if(next>bytes.length)return null;
    if(tag===0x49484452){ // IHDR
      if(p!==8||length!==13)return null;
      size={width:v.getUint32(p+8),height:v.getUint32(p+12),orientation:1};
    } else if(!size)return null;
    else if([0x6163544c,0x6663544c,0x66644154,0x65584966].includes(tag))return null; // APNG or EXIF
    else if(tag===0x49444154&&length)sawPixels=true;
    else if(tag===0x49454e44)return length===0&&sawPixels&&next===bytes.length?size:null;
    p=next;
  }
  return null;
}
function exifOrientation(view,start,end) {
  const t=start+6;if(t+8>end)return null;
  const order=view.getUint16(t),le=order===0x4949;
  if(!le&&order!==0x4d4d||view.getUint16(t+2,le)!==42)return null;
  const offset=view.getUint32(t+4,le),ifd=t+offset;
  if(offset<8||ifd+2>end)return null;
  const count=view.getUint16(ifd,le);
  if(ifd+2+count*12+4>end)return null;
  let value=1,found=false;
  for(let n=0;n<count;n++){
    const p=ifd+2+n*12;
    if(view.getUint16(p,le)!==0x112)continue;
    if(found||view.getUint16(p+2,le)!==3||view.getUint32(p+4,le)!==1)return null;
    value=view.getUint16(p+8,le);found=true;
    if(value<1||value>8)return null;
  }
  return value;
}
function jpegSize(bytes,v) {
  if(bytes[0]!==255||bytes[1]!==216)return null;
  let index=2,size=null,orientation=1,sawExif=false,inScan=false,sawScan=false;
  for(let n=0;index<bytes.length&&n<65536;n++){
    const at=inScan?bytes.indexOf(255,index):index;
    if(at<0||bytes[at]!==255)return null;
    index=at+1;
    while(bytes[index]===255)index++;
    const marker=bytes[index++];
    if(inScan&&(marker===0||marker>=0xd0&&marker<=0xd7)){n--;continue;} // stuffed byte/restart
    inScan=false;
    if(marker===0xd9)return sawScan&&size&&index===bytes.length?{...size,orientation}:null;
    if(marker===0xd8||marker===0xdc||marker<0xc0||marker>=0xd0&&marker<=0xd7||index+2>bytes.length)return null;
    const length=v.getUint16(index),p=index+2,end=index+length;
    if(length<2||end>bytes.length)return null;
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)){
      // Only the ordinary 8-bit baseline/sequential/progressive single frame.
      if(size||sawScan||![0xc0,0xc1,0xc2].includes(marker)||length<8||
          bytes[p]!==8||![1,3].includes(bytes[p+5])||length!==8+3*bytes[p+5])return null;
      size={width:v.getUint16(p+3),height:v.getUint16(p+1)};
    } else if(marker===0xda){
      if(!size||length<6||!bytes[p]||bytes[p]>3||length!==6+2*bytes[p])return null;
      inScan=sawScan=true;
    } else if(marker===0xe1&&length>=8&&v.getUint32(p)===0x45786966&&v.getUint16(p+4)===0){
      if(sawExif||sawScan)return null;
      sawExif=true;orientation=exifOrientation(v,p,end);
      if(orientation===null)return null;
    } else if(marker===0xe2&&length>=6&&v.getUint32(p)===0x4d504600)return null; // MPF
    index=end;
  }
  return null;
}

export function readClosableRaster(dataURL,remaining=Infinity) {
  if(typeof dataURL!=="string"||dataURL.length>16*1024*1024)return null;
  const comma=dataURL.indexOf(","),prefix=dataURL.slice(0,comma);
  if(prefix!=="data:image/png;base64"&&prefix!=="data:image/jpeg;base64")return null;
  const payload=dataURL.slice(comma+1);
  if(!payload.length||payload.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(payload))return null;
  let bytes;
  try{
    if(typeof Uint8Array.fromBase64==="function")bytes=Uint8Array.fromBase64(payload,{lastChunkHandling:"strict"});
    else {
      const binary=atob(payload);bytes=new Uint8Array(binary.length);
      for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    }
  }catch{return null;}
  const mimeType=prefix.slice(5,-7),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const size=mimeType==="image/png"?pngSize(bytes,view):jpegSize(bytes,view);
  if(!size?.width||!size.height)return null;
  if(size.width*size.height>remaining)fail("Embedded images exceed the source pixel limit.");
  const swapped=size.orientation>=5;
  return {bytes,mimeType,width:swapped?size.height:size.width,height:swapped?size.width:size.height};
}

// Each owner keeps at most one inferred static source (<=2MP). An idle
// entry past its deadline cannot be borrowed, even if Chrome throttles the
// timer; it closes on the delivered lifecycle/timer or the next lookup.
const PREVIEW_LEASE_MS=180, LEASE_PIXEL_LIMIT=2_000_000;
export function createClosableRasterLease({now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout}={}) {
  let source=null,requested=null,timer=0,epoch=0;
  function discard(record) {
    if(!record||record.closed)return;
    record.retired=true;
    if(!record.busy){record.closed=true;record.bitmap.close();}
  }
  function release() {
    epoch++;
    cancel(timer);timer=0;requested=null;
    const old=source;source=null;discard(old);
  }
  function peek(url) {
    if(source&&(source.url!==url||!source.busy&&now()>=source.until))release();
    return source?.meta??null;
  }
  function begin(url) {
    peek(url);
    if(requested!==url){release();requested=url;}
    const record=source&&!source.busy?source:null;
    if(record){record.busy=true;cancel(timer);timer=0;}
    return {generation:epoch,record};
  }
  function stash(generation,url,raster,bitmap) {
    if(generation!==epoch||source||requested!==url)return null;
    const {bytes,...meta}=raster;
    return source={url,bitmap,meta,busy:true,retired:false,closed:false};
  }
  function end(record,generation,accepted) {
    if(!record){if(!accepted&&generation===epoch)release();return;}
    record.busy=false;
    if(record.retired||source!==record){discard(record);return;}
    if(!accepted){release();return;}
    cancel(timer);
    record.until=now()+PREVIEW_LEASE_MS;
    const expire=()=>{
      if(source!==record||record.busy)return;
      const remaining=record.until-now();
      if(remaining>0){timer=schedule(expire,remaining);return;}
      release();
    };
    timer=schedule(expire,PREVIEW_LEASE_MS);
  }
  return Object.freeze({release,peek,begin,stash,end});
}
// Keep the existing independent primary helper lease in its own document.
const primaryLease=createClosableRasterLease();
export const releaseClosableLease=primaryLease.release;
export function getClosablyLeasedRaster(url,owner=primaryLease) {return owner.peek(url);}
export async function withClosableRaster(raster,dataURL,render,decode=globalThis.createImageBitmap,allowLease=false) {
  if(!raster||typeof decode!=="function")return null;
  const owner=allowLease===true?primaryLease:allowLease||null;
  const usable=owner&&raster.width*raster.height<=LEASE_PIXEL_LIMIT;
  if(owner&&!usable)owner.release();
  let bitmap,result,requests=0,loads=0,done=false,accepted=false,own=false;
  let {record,generation}=usable?owner.begin(dataURL):{record:null,generation:null};
  try{
    if(record)bitmap=record.bitmap;
    else {
      // A lease may have expired between the metadata read and borrowing.
      // Revalidate exactly that source instead of passing absent bytes to Blob.
      const input=raster.bytes?raster:readClosableRaster(dataURL,raster.width*raster.height);
      if(!input)return null;
      bitmap=await decode(new Blob([input.bytes],{type:input.mimeType}),{imageOrientation:"from-image"});own=true;
    }
    // Trust the browser's decoded dimensions only if they agree with the
    // preflight/orientation, before handing the source to the native renderer.
    if(bitmap.width!==raster.width||bitmap.height!==raster.height)return null;
    const source=bitmap;
    Object.defineProperties(source,{
      naturalWidth:{value:source.width,configurable:true},naturalHeight:{value:source.height,configurable:true},
      src:{configurable:true,set(value){
        queueMicrotask(()=>{
          if(done)return;
          const good=value===dataURL&&loads===0&&typeof source.onload==="function";
          if(good)loads++;
          const callback=good?source.onload:source.onerror;
          source.onload=source.onerror=null;
          if(good)callback?.call(source);
          else callback?.call(source,Error("Unexpected image source in preview."));
        });
      }},
    });
    // The pinned Excalidraw image loader uses the factory's src/onload
    // interface. Canvas still receives the actual decoded ImageBitmap.
    result=await render({createImage(){
      if(++requests!==1)throw Error("Expected one preview image source.");
      return source;
    }});
    accepted=requests===1&&loads===1&&!!result;
    if(accepted&&own&&usable){
      record=owner.stash(generation,dataURL,raster,bitmap);if(record)own=false;
    }
    return accepted?result:null;
  }catch{return null;}
  finally{
    done=true;
    if(!accepted)result?.bitmap?.close();
    if(bitmap){
      try{bitmap.onload=bitmap.onerror=null;delete bitmap.src;delete bitmap.naturalWidth;delete bitmap.naturalHeight;}
      catch{/* A browser that cannot adapt the bitmap still needs cleanup. */}
      if(own)bitmap.close();
    }
    if(usable)owner.end(record,generation,accepted);
  }
}
