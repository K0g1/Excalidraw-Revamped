const test=require('node:test'),assert=require('node:assert/strict');
require('../extension/editor-selection-lens.js');
const {projector}=globalThis.RevSelectionMagnifier;
const defaultShape={id:'node',type:'rectangle',version:2,x:10,y:20,width:100,height:44,strokeColor:'#123456',backgroundColor:'transparent',boundElements:[]};
function request(elements,files={}){return {elements,files,width:122,height:68,dpr:1,theme:'light',editingId:null}}
test('snapshot carries rendered data only, and reuses exact immutable projection for unchanged scene versions/files',()=>{
 const project=projector();const a={...defaultShape,customData:{note:'not-needed'},link:'file-location',unknownField:'not-needed',roundness:{type:2,custom:'not-needed'}};
 const i={...defaultShape,id:'image',type:'image',fileId:'asset'},f={id:'asset',dataURL:'data:image/png;base64,TEST',created:44,lastRetrieved:75,privateNote:'not-needed'};const req=request([a,i],{asset:f});
 const out=project(req),second=project(req);assert.equal(out.elements[0],second.elements[0]);assert.equal(out.files.asset,second.files.asset);assert.equal(out.elements[0].strokeColor,a.strokeColor);
 assert.equal(out.elements[0].link,null);assert(!JSON.stringify(out).includes('not-needed'));assert(!JSON.stringify(out).includes('file-location'));assert.deepEqual(Object.keys(out.files.asset).sort(),['created','dataURL','id','mimeType']);
 a.version++;a.width=144;assert.equal(project(req).elements[0].width,144);assert.equal(a.customData.note,'not-needed');assert.equal(a.link,'file-location');
});
test('bounded combined native text, stroke data and missing images fail closed without mutation',()=>{
 const p=projector(),text={...defaultShape,type:'text',text:'a'.repeat(70000)};
 assert.throws(()=>p(request([text,{...text,id:'two'}])));assert.equal(p(request([text])).elements.length,1);
 assert.throws(()=>p(request([{...defaultShape,type:'image',fileId:'absent'}])));assert.throws(()=>p(request([{...defaultShape,type:'freedraw',points:Array(120001)}])));
});
test('dimensions budget is checked before decode and cached per unchanged selected file only',async()=>{
 const {measureStaticImage}=await import('../editor-deps/static-image.mjs');
 let used=0,decodes=0,cleared=0,w=1600,h=900;const previous=globalThis.Image;
 globalThis.Image=class{constructor(){used++;this.complete=true;this.naturalWidth=w;this.naturalHeight=h;}async decode(){decodes++}removeAttribute(){cleared++}};
 try{const cache=new WeakMap(),f={dataURL:'data:image/png;base64,TEST'};assert.equal(await measureStaticImage(f,cache,2e6),1440000);assert.equal(used,1);assert.equal(decodes,0);
  assert.equal(await measureStaticImage(f,cache,2e6),1440000);assert.equal(used,1);
  await assert.rejects(measureStaticImage(f,cache,1e6));assert.equal(used,1);
  f.dataURL='data:image/png;base64,ALT';w=5000;h=3000;await assert.rejects(measureStaticImage(f,cache,12*2**20,true));assert.equal(decodes,0);
  w=30;h=40;assert.equal(await measureStaticImage(f,cache,12*2**20,true),1200);assert.equal(decodes,1);assert.equal(cleared,used);
 }finally{if(previous===undefined)delete globalThis.Image;else globalThis.Image=previous}
});

const rasterTools=()=>import('../editor-deps/static-image.mjs');
const syntheticURL=(mime,buf)=>`data:image/${mime};base64,${buf.toString('base64')}`;
// The header oracle does not promise valid compressed data or CRCs; decoding
// actual PNG/JPEG bytes and comparing their output is the browser's job.
function pngHeader(width,height,extras=[]) {
 const size=Buffer.alloc(13);size.writeUInt32BE(width);size.writeUInt32BE(height,4);size[8]=8;size[9]=2;
 const chunk=(tag,payload)=>{const b=Buffer.alloc(payload.length+12);b.writeUInt32BE(payload.length);b.write(tag,4);payload.copy(b,8);return b;};
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',size),
     ...extras.map(name=>chunk(name,Buffer.alloc(8))),chunk('IDAT',Buffer.from([1])),chunk('IEND',Buffer.alloc(0))]);
}
function jpegHeader(width,height,{orientation=0,progressive=false,lateOrientation=false,extra=[]}={}) {
 const marker=(kind,payload)=>{const lead=Buffer.alloc(4);lead[0]=255;lead[1]=kind;lead.writeUInt16BE(payload.length+2,2);
   return Buffer.concat([lead,payload]);};
 const frame=Buffer.from([8,0,0,0,0,1,1,0x11,0]);frame.writeUInt16BE(height,1);frame.writeUInt16BE(width,3);
 const orient=Buffer.from('45786966000049492a0008000000010012010300010000000100000000000000','hex');orient.writeUInt16LE(orientation,24);
 const exif=orientation?[marker(0xe1,orient)]:[];
 const pixels=[marker(0xda,Buffer.from([1,1,0,0,63,0])),Buffer.from([11,255,0,29,255,0xd0,1])];
 return Buffer.concat([Buffer.from([255,216]),...(lateOrientation?[]:exif),marker(progressive?0xc2:0xc0,frame),
   ...pixels,...(lateOrientation?exif:[]),...(progressive?pixels:[]),...extra,Buffer.from([255,217])]);
}
test('closable input preflight enforces encoded dimensions before allocating a decoded bitmap',async()=>{
 const {readClosableRaster}=await rasterTools(),max=12*1024*1024;
 for(const [codec,make] of [['png',pngHeader],['jpeg',jpegHeader]]){
   const b=make(1600,1250),r=readClosableRaster(syntheticURL(codec,b),max);
   assert.deepEqual([r.mimeType,r.width,r.height],[`image/${codec}`,1600,1250]);assert.deepEqual(Buffer.from(r.bytes),b);
   assert.throws(()=>readClosableRaster(syntheticURL(codec,make(9000,9000)),max),/source pixel limit/);
   assert.equal(readClosableRaster(syntheticURL(codec,b.subarray(0,-1)),max),null);
   assert.equal(readClosableRaster(syntheticURL(codec,make(0,1250)),max),null);
 }
 assert.deepEqual([readClosableRaster(syntheticURL('jpeg',jpegHeader(1600,1250,{orientation:2,progressive:true}))).width,
   readClosableRaster(syntheticURL('jpeg',jpegHeader(1600,1250,{orientation:6}))).width],[1600,1250]);
});
test('animation, alternate image types, malformed endings and unusual JPEGs remain on the native fallback',async()=>{
 const {readClosableRaster}=await rasterTools();
 for(const value of [undefined,'https://example.invalid/lens.png','data:image/gif;base64,QQ==','data:image/jpeg;base64,%%==',
    syntheticURL('png',Buffer.alloc(50)),syntheticURL('jpeg',pngHeader(5,5)),
    syntheticURL('png',pngHeader(5,5,['acTL'])),syntheticURL('png',pngHeader(5,5,['eXIf'])),
    syntheticURL('jpeg',jpegHeader(5,5,{orientation:99})),syntheticURL('jpeg',jpegHeader(5,5,{orientation:2,lateOrientation:true})),
    syntheticURL('jpeg',Buffer.concat([jpegHeader(5,5),jpegHeader(5,5)]))])assert.equal(readClosableRaster(value),null,value);
});
test('closable adapter holds the source only through asynchronous native output capture, without stale bytes',async()=>{
 const {readClosableRaster,withClosableRaster}=await rasterTools(),uses=[];
 for(const [w,h] of [[1600,1250],[320,240]]){
  const raw=syntheticURL('png',pngHeader(w,h)),raster=readClosableRaster(raw);
  let close=0,seen,encoded;
  const output=await withClosableRaster(raster,raw,async env=>{
    seen=env.createImage();assert.equal(seen.naturalWidth,w);assert.equal(seen.naturalHeight,h);
    await new Promise((resolve,reject)=>{seen.onload=resolve;seen.onerror=reject;seen.src=raw;});
    assert.equal(close,0);
    await Promise.resolve();assert.equal(close,0);
    return {bitmap:{tag:'native-output'}};
  },async(blob,opts)=>{assert.equal(blob.type,'image/png');assert.equal(opts.imageOrientation,'from-image');encoded=Buffer.from(await blob.arrayBuffer());return {width:w,height:h,close(){close++;}};});
  assert.equal(output.bitmap.tag,'native-output');assert.equal(close,1);assert.equal(seen.onload,null);
  assert.equal(Object.hasOwn(seen,'naturalWidth'),false);assert.equal(Object.hasOwn(seen,'src'),false);
  uses.push(encoded.toString('base64'));
 }
 assert.notEqual(uses[0],uses[1]);
});
test('closable adapter releases failed, mismatched, duplicate and unclaimed outputs',async()=>{
 const {readClosableRaster,withClosableRaster}=await rasterTools();
 const raw=syntheticURL('png',pngHeader(20,20)),raster=readClosableRaster(raw);
 const shape=(width,height,close)=>({width,height,close});
 let count=0,discarded=0,unexpected=0;
 const decode=async()=>shape(20,20,()=>count++);
 const load=(env,s)=>new Promise((ok,no)=>{const img=env.createImage();img.onload=ok;img.onerror=no;img.src=s;});
 assert.equal(await withClosableRaster(raster,raw,()=>{unexpected++;},async()=>shape(21,20,()=>count++)),null);
 assert.equal(unexpected,0);assert.equal(count,1);
 assert.equal(await withClosableRaster(raster,raw,env=>load(env,'different data'),decode),null);assert.equal(count,2);
 assert.equal(await withClosableRaster(raster,raw,async env=>{await load(env,raw);throw Error('raster failed');},decode),null);assert.equal(count,3);
 assert.equal(await withClosableRaster(raster,raw,async env=>{await load(env,raw);env.createImage();},decode),null);assert.equal(count,4);
 assert.equal(await withClosableRaster(raster,raw,async()=>({bitmap:{close(){discarded++;}}}),decode),null);
 assert.equal(count,5);assert.equal(discarded,1);
 assert.equal(await withClosableRaster(raster,raw,()=>{unexpected++;},async()=>{throw Error('decode failure');}),null);
 assert.equal(unexpected,0);
});

test('a same-source short lease reuses one source; replacement/hide closes it exactly once',async()=>{
 const {readClosableRaster,withClosableRaster,getClosablyLeasedRaster,releaseClosableLease}=await rasterTools();
 const a=syntheticURL('png',pngHeader(1600,1250)),b=syntheticURL('png',pngHeader(320,240));
 let allocations=0;const closed=[];let src;
 const decode=(w,h)=>async()=>{const index=++allocations;return {width:w,height:h,close(){closed.push(index);}};};
 const render=url=>async env=>{src=env.createImage();await new Promise((ok,no)=>{src.onload=ok;src.onerror=no;src.src=url;});return {bitmap:{}};};
 try{
  assert(await withClosableRaster(readClosableRaster(a),a,render(a),decode(1600,1250),true));
  assert(getClosablyLeasedRaster(a));assert.equal(getClosablyLeasedRaster(a).bytes,undefined);assert.equal(closed.length,0);
  assert(await withClosableRaster(getClosablyLeasedRaster(a),a,render(a),()=>assert.fail('same source unexpectedly decoded'),true));
  assert.equal(allocations,1);assert.equal(getClosablyLeasedRaster(b),null);assert.deepEqual(closed,[1]);
  assert(await withClosableRaster(readClosableRaster(b),b,render(b),decode(320,240),true));
  releaseClosableLease();releaseClosableLease();assert.deepEqual(closed,[1,2]);assert.equal(getClosablyLeasedRaster(b),null);
 }finally{releaseClosableLease();}
});
test('pause expires the lease, and over-cap and non-leased renders preserve the ordinary close-after-export path',async()=>{
 const {readClosableRaster,withClosableRaster,getClosablyLeasedRaster,releaseClosableLease}=await rasterTools();
 const run=async (w,h,eligible)=>{const url=syntheticURL('png',pngHeader(w,h));let closed=0;
  const decode=async()=>({width:w,height:h,close(){closed++;}});
  const render=async env=>{const x=env.createImage();await new Promise((ok,no)=>{x.onload=ok;x.onerror=no;x.src=url;});return {bitmap:{}};};
  assert(await withClosableRaster(readClosableRaster(url),url,render,decode,eligible));
  return {url,closed:()=>closed};
 };
 try{
  const atCap=await run(1600,1250,true);
  assert.equal(atCap.closed(),0);assert(getClosablyLeasedRaster(atCap.url));
  await new Promise(r=>setTimeout(r,230));
  assert.equal(atCap.closed(),1);assert.equal(getClosablyLeasedRaster(atCap.url),null);
  const beyond=await run(1600,1251,true);assert.equal(beyond.closed(),1);assert.equal(getClosablyLeasedRaster(beyond.url),null);
  const ordinary=await run(320,240,false);assert.equal(ordinary.closed(),1);assert.equal(getClosablyLeasedRaster(ordinary.url),null);
 }finally{releaseClosableLease();}
});
test('hide during an in-flight decode or render cannot repopulate a lease; in-use bitmaps close only after native output',async()=>{
 const {readClosableRaster,withClosableRaster,getClosablyLeasedRaster,releaseClosableLease}=await rasterTools();
 const url=syntheticURL('png',pngHeader(100,100)),raster=readClosableRaster(url);
 const render=async env=>{const x=env.createImage();await new Promise((ok,no)=>{x.onload=ok;x.onerror=no;x.src=url;});return {bitmap:{}};};
 const deferred=()=>{let resolve;const p=new Promise(r=>{resolve=r});return {promise:p,resolve};};
 let close=0;
 const bitmap=()=>({width:100,height:100,close(){close++;}});
 try{
  const pendingDecode=deferred(),running=withClosableRaster(raster,url,render,()=>pendingDecode.promise,true);
  releaseClosableLease();pendingDecode.resolve(bitmap());assert(await running);
  assert.equal(close,1);assert.equal(getClosablyLeasedRaster(url),null);
  assert(await withClosableRaster(raster,url,render,async()=>bitmap(),true));
  const started=deferred(),complete=deferred();
  const next=withClosableRaster(getClosablyLeasedRaster(url),url,async env=>{await render(env);started.resolve();return complete.promise;},()=>assert.fail('leased source should not decode'),true);
  await started.promise;releaseClosableLease();assert.equal(close,1);assert.equal(getClosablyLeasedRaster(url),null);
  complete.resolve({bitmap:{}});assert(await next);assert.equal(close,2);assert.equal(getClosablyLeasedRaster(url),null);
 }finally{releaseClosableLease();}
});
test('a failed export evicts an existing lease and a late stale source does not replace it',async()=>{
 const {readClosableRaster,withClosableRaster,getClosablyLeasedRaster,releaseClosableLease}=await rasterTools();
 const url=syntheticURL('png',pngHeader(100,100)),raster=readClosableRaster(url);let closed=0,opened=0;
 const decode=async()=>{opened++;return {width:100,height:100,close(){closed++;}};};
 const render=async env=>{const x=env.createImage();await new Promise((ok,no)=>{x.onload=ok;x.onerror=no;x.src=url;});return {bitmap:{}};};
 try{
  assert(await withClosableRaster(raster,url,render,decode,true));
  const result=await withClosableRaster(getClosablyLeasedRaster(url),url,async env=>{await render(env);throw Error('rasterization failed');},decode,true);
  assert.equal(result,null);assert.equal(closed,1);assert.equal(getClosablyLeasedRaster(url),null);
  assert(await withClosableRaster(raster,url,render,decode,true));assert.equal(opened,2);
 }finally{releaseClosableLease();}
 assert.equal(closed,2);
});

function leaseClock(){
 let now=0,next=0;const timers=new Map;
 return {now:()=>now,schedule:f=>{timers.set(++next,f);return next;},cancel:id=>timers.delete(id),
   advance:ms=>{now+=ms;},timers};
}
const renderLease=url=>async env=>{
 const x=env.createImage();
 await new Promise((ok,no)=>{x.onload=ok;x.onerror=no;x.src=url;});
 return {bitmap:{}};
};
test('separate owners roll a 180ms idle lease during 1.2s of actual source use, without retaining encoded bytes',async()=>{
 const {readClosableRaster,withClosableRaster,getClosablyLeasedRaster,createClosableRasterLease}=await rasterTools();
 const clock=leaseClock(),a=createClosableRasterLease(clock),b=createClosableRasterLease(clock);
 const url=syntheticURL('png',pngHeader(1600,1250)),raster=readClosableRaster(url);
 let decodes=0;const closed=[];
 const decode=async()=>{const id=++decodes;return {width:1600,height:1250,close(){closed.push(id);}};};
 const draw=owner=>withClosableRaster(getClosablyLeasedRaster(url,owner)??raster,url,renderLease(url),decode,owner);
 try{
  for(let i=0;i<25;i++){
   if(i)clock.advance(50);
   assert(await draw(a));
   assert.deepEqual(getClosablyLeasedRaster(url,a),{mimeType:'image/png',width:1600,height:1250});
  }
  assert.equal(decodes,1);assert.deepEqual(closed,[]);
  assert.equal(getClosablyLeasedRaster(url),null,'native owner never populates the primary helper cache');
  clock.advance(50);assert(await draw(b));assert.equal(decodes,2);
  const delayedA=[...clock.timers.values()][0];
  clock.advance(129);assert(getClosablyLeasedRaster(url,a));assert(getClosablyLeasedRaster(url,b));
  clock.advance(1);assert.equal(getClosablyLeasedRaster(url,a),null);assert.deepEqual(closed,[1]);
  assert(getClosablyLeasedRaster(url,b),'A expiring does not affect B');
  assert(await draw(a));assert.equal(decodes,3);
  delayedA();assert(getClosablyLeasedRaster(url,a),'late timer cannot retire a replacement generation');
  assert.deepEqual(closed,[1]);
 }finally{a.release();b.release();}
 assert.deepEqual(closed,[1,3,2]);assert.equal(clock.timers.size,0);
});
test('retiring an owner during a decode or borrow never overwrites its new source or a different owner',async()=>{
 const {readClosableRaster,withClosableRaster,createClosableRasterLease}=await rasterTools();
 const clock=leaseClock(),a=createClosableRasterLease(clock),b=createClosableRasterLease(clock);
 const first=syntheticURL('png',pngHeader(1600,1250)),next=syntheticURL('png',pngHeader(320,240));
 const closed=[],defer=()=>{let resolve;const p=new Promise(r=>{resolve=r;});return {p,resolve};};
 const fake=(url,id)=>{const {width,height}=readClosableRaster(url);return {width,height,close(){closed.push(id);}};};
 const draw=(owner,url,id)=>withClosableRaster(owner.peek(url)??readClosableRaster(url),url,renderLease(url),async()=>fake(url,id),owner);
 try{
  const waiting=defer();
  const stale=withClosableRaster(readClosableRaster(first),first,renderLease(first),()=>waiting.p,a);
  assert(await draw(b,first,'B'));
  a.release();assert(await draw(a,next,'next'));waiting.resolve(fake(first,'stale'));
  assert(await stale);assert.deepEqual(closed,['stale']);
  assert(a.peek(next));assert(b.peek(first));
  const ready=defer(),finish=defer();
  const borrow=withClosableRaster(a.peek(next),next,async env=>{
   await renderLease(next)(env);ready.resolve();return finish.p;
  },()=>assert.fail('current source unexpectedly decoded'),a);
  await ready.p;a.release();
  assert.deepEqual(closed,['stale']);assert.equal(a.peek(next),null);
  assert(await draw(a,first,'renewed'));finish.resolve({bitmap:{}});assert(await borrow);
  assert.deepEqual(closed,['stale','next']);assert(a.peek(first));assert(b.peek(first));
 }finally{a.release();b.release();}
 assert.deepEqual(closed,['stale','next','renewed','B']);assert.equal(clock.timers.size,0);
});

test('primary preview protocol immediately retires the previous raster on non-image render or error',async()=>{
 const {readFileSync}=require('node:fs'),{pathToFileURL}=require('node:url');
 const {getClosablyLeasedRaster,releaseClosableLease}=await rasterTools();
 const url=syntheticURL('png',pngHeader(80,50));
 const moduleURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
 // Run the actual primary protocol/render function with only the outside
 // canvas renderer and bitmap decoder supplied by this deterministic fixture.
 const outside=moduleURL(`
   export const getCommonBounds=()=>[0,0,80,50];
   export async function exportScene({data,config}){
     if(config.environment){
       const x=config.environment.createImage();
       await new Promise((ok,no)=>{x.onload=ok;x.onerror=no;x.src=Object.values(data.files)[0].dataURL;});
     }
     return {width:100,height:72};
   }
 `);
 const rasterURL=new URL('../editor-deps/static-image.mjs',pathToFileURL(__filename));
 const code=readFileSync(new URL('../editor-deps/selection-lens-native.mjs',pathToFileURL(__filename)),'utf8');
 const {selectionLensRenderMode}=await import(moduleURL(code
   .replace('"@excalidraw/excalidraw"',JSON.stringify(outside))
   .replace('"./static-image.mjs"',JSON.stringify(rasterURL.href))));
 const published=[],listeners=new Map;
 const port={start(){},postMessage(data){published.push(data);}};
 const parent={postMessage(){}},token='00000000-0000-0000-0000-000000000000';
 let decodes=0,closed=0,serial=0;
 const globals={location:{hash:'#selection-lens-'+token},parent,performance:{now:()=>0},
   window:{addEventListener:(k,fn)=>listeners.set(k,fn),removeEventListener:k=>listeners.delete(k)},
   document:{hidden:false,addEventListener(){}},
   createImageBitmap:async source=>{
     if(source instanceof Blob){decodes++;return {width:80,height:50,close(){closed++;}};}
     return {width:source.width,height:source.height,close(){}};
   }};
 const saved=Object.fromEntries(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const img={...defaultShape,id:'crop',type:'image',fileId:'source'},file={dataURL:url};
 const render=async(elements,replace,ok)=>{
   await port.onmessage({data:{kind:'render',assetIds:Object.keys(replace),replace,serial:++serial,
     request:request(elements)}});
   assert.equal(published.at(-1).serial,serial);assert.equal(published.at(-1).ok,ok);
 };
 try{
  for(const [k,value] of Object.entries(globals))Object.defineProperty(globalThis,k,{configurable:true,writable:true,value});
  assert.equal(selectionLensRenderMode(),true);
  listeners.get('message')({source:parent,origin:'https://excalidraw.com',ports:[port],
    data:{kind:'exr-selection-lens-open-v1',token}});
  assert.deepEqual(published,[{ready:true}]);
  await render([img],{source:file},true);
  assert.equal(decodes,1);assert.equal(closed,0);assert(getClosablyLeasedRaster(url));
  await render([defaultShape],{},true);
  assert.equal(closed,1,'non-image primary result must retire the old bitmap immediately');
  assert.equal(getClosablyLeasedRaster(url),null);
  await render([img],{source:file},true);
  assert.equal(decodes,2);assert(getClosablyLeasedRaster(url));
  await render([defaultShape,img],{source:{dataURL:'not a data URL'}},false);
  assert.equal(closed,2,'preflight errors also retire the old bitmap immediately');
  assert.equal(getClosablyLeasedRaster(url),null);
 }finally{
  releaseClosableLease();
  for(const [key,prop] of Object.entries(saved))if(prop)Object.defineProperty(globalThis,key,prop);else delete globalThis[key];
 }
});
