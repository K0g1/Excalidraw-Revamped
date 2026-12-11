const {test}=require("node:test"),assert=require("node:assert/strict");
const P=require("../extension/export-policy.js"),rect={id:"r",type:"rectangle",x:0,y:0,width:100,height:50};
const image={...rect,id:"i",type:"image",fileId:"pic"};
const file={id:"pic",mimeType:"image/png",dataURL:"data:image/png;base64,AAAA",privateNote:"not transported"};
test("valid defaults and bounded numeric settings",()=>{
 assert.deepEqual(P.settings(P.defaults),P.defaults);
 for(const [key,bad] of Object.entries({format:["pdfx","constructor","toString"],edge:[63,8193,64.5,NaN,"2048"],padding:[129,-1],pdfDpi:[72,"300"],transparent:[1,null]}))
  for(const val of bad){const x={...P.defaults,[key]:val};assert.throws(()=>P.settings(x));assert.deepEqual(P.preferred(x),P.defaults);}
});
test("raster resolution uses the long edge and refuses oversized square buffers",()=>{
 for(const [w,h,v,expected] of [[31,110,2048,[577,2048]],[110,31,8192,[8192,2309]],[80,80,64,[64,64]]]){
  const s=P.rasterScale(w,h,v);assert.deepEqual([Math.round(w*s),Math.round(h*s)],expected);}
 for(const d of [[0,4,500],[Infinity,2,500],[8,8,8192]])assert.throws(()=>P.rasterScale(...d));
});
test("drawing contains visible primitives and just the referenced embedded asset",()=>{
 const scene={elements:[{...rect,customData:{secret:"redacted"},link:"https://sample.invalid"},image,{...rect,id:"gone",isDeleted:true}],files:{pic:file,unused:{...file,id:"unused"}}};
 const d=P.drawing(scene);assert.deepEqual(Object.keys(d.files),["pic"]);assert.equal(d.files.pic.privateNote,undefined);assert.equal(d.elements.length,2);assert.equal(d.elements[0].link,null);assert.ok(!d.elements[0].customData);assert.ok(scene.elements[0].customData);
});
test("refuses empty or unsupported content and missing image bytes",()=>{
 for(const elements of [[],[{...rect,x:NaN}],[{...rect,type:"iframe"}],[{...rect,type:"custom"}],[{...rect,type:"text",fontFamily:"provider:abc"}],[image],Array.from({length:20001},()=>rect)])
  assert.throws(()=>P.drawing({elements,files:{}}));
});
