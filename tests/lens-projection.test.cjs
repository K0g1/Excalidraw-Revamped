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
