import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {oriented,rectangle,keyAdjust,fixedCorner,valid,cropRaster,scaleWithin,limits} from '../extension/pdf-pane-geometry.mjs';
const original={x0:.11,y0:.22,x1:.58,y1:.71};
test('normalized clipped reverse selection and four changes of orientation',()=>{
  assert.deepEqual(rectangle({x:1.2,y:.9},{x:.2,y:-3}),{x0:.2,y0:0,x1:1,y1:.9});
  for(let i=-7;i<8;i++){const back=oriented(oriented(original,i),-i);for(const k of Object.keys(back))assert.ok(Math.abs(back[k]-original[k])<1e-12);}
});
test('independent crop origin, round-down sizes and huge input limits',()=>{
  const r=cropRaster(600,800,{x0:.2,y0:.25,x1:.6,y1:.75});
  assert.equal(r.scale,8/3);assert.ok(Math.abs(r.left-320)<1e-8);assert.ok(Math.abs(r.logicalWidth-320)<1e-8);
  for (const [w,h] of [[600,800],[18000,16000],[5,9500000],[9e6,9e6]]){
    const v=cropRaster(w,h,original);assert.ok(v.width<=limits.edge&&v.height<=limits.edge&&v.width*v.height<=limits.cropPixels);
  }
  assert.throws(()=>cropRaster(Infinity,22,original));
  assert.throws(()=>cropRaster(20,40,{...original,y0:NaN}));
});
test('move clamps whole box and corner adjustment never inverts',()=>{
  const r={x0:.25,y0:.25,x1:.75,y1:.75};assert.deepEqual(keyAdjust(r,'move',3,-3,.01,.01),{x0:.5,y0:0,x1:1,y1:.5});
  for(const corner of ['nw','ne','sw','se'])for(const sign of [-1,1]){
    const rr=keyAdjust(r,corner,sign,sign,.03,.03);assert.ok(valid(rr));assert.deepEqual(fixedCorner(rr,corner),fixedCorner(r,corner));}
});
test('only isolated local main-frame may mint; only same-tab packaged child may consume once',()=>{
  let listener;const rt={id:'testid',getURL:x=>'chrome-extension://testid/'+x,onMessage:{addListener:fn=>listener=fn}};
  vm.runInNewContext(fs.readFileSync(new URL('../extension/pdf-pane-auth.js',import.meta.url),'utf8'),{chrome:{runtime:rt},crypto:crypto.webcrypto,Uint8Array});
  const req=(s,m)=>{let r;listener({type:'revamped-pdf-auth-v1',...m},s,x=>r=x);return r;};
  const top={id:rt.id,tab:{id:87},frameId:0,url:'https://excalidraw.com/'};
  const frame={...top,url:rt.getURL('pdf-pane.html'),frameId:17};
  for(const s of [{...top,id:'other'},{...top,url:top.url+'#room=123'},{...top,url:top.url+'?x'},{...top,frameId:2},frame])
    assert.equal(req(s,{op:'mint'}).ok,false);
  const t=req(top,{op:'mint'}).token;assert.match(t,/^[0-9a-f]{64}$/);
  for(const s of [top,{...frame,tab:{id:23}},{...frame,frameId:0},{...frame,url:frame.url+'#tag'},{...frame,id:'foreign'}])
    assert.equal(req(s,{op:'claim',token:t}).ok,false);
  assert.equal(req(frame,{op:'claim',token:t}).ok,true);assert.equal(req(frame,{op:'claim',token:t}).ok,false);
});
