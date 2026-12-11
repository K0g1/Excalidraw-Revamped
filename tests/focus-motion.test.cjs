"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
require("../extension/editor-core.js");
globalThis.requestAnimationFrame??=f=>setTimeout(f,0);globalThis.cancelAnimationFrame??=clearTimeout;
const rectangle=(id,x,y)=>({id,type:"rectangle",x,y,width:80,height:40,angle:0});
const objects=[rectangle("far",1300,400),rectangle("next",-900,-300),rectangle("near",120,100)];
function events(){const map=new Map();return {
  addEventListener(k,f){if(!map.has(k))map.set(k,new Set);map.get(k).add(f);},removeEventListener(k,f){map.get(k)?.delete(f);},
  fire(k,e={}){for(const f of map.get(k)||[])f({type:k,target:this,isTrusted:true,...e});}
};}
function fixture(){
 let t=0,n=0;const raf=new Map,frames=[],media=Object.assign(events(),{matches:false});
 const win=Object.assign(events(),{performance:{now:()=>t},requestAnimationFrame(f){raf.set(++n,f);return n;},cancelAnimationFrame(n){raf.delete(n);},matchMedia:()=>media});
 const doc=Object.assign(events(),{defaultView:win,hidden:false}),root={ownerDocument:doc,querySelector:()=>null,contains:()=>false,closest:()=>null};
 let els=objects.slice(),state={width:600,height:400,zoom:{value:1},scrollX:0,scrollY:0};
 const api={getAppState:()=>state,getSceneElements:()=>els,getFiles:()=>({}),addFiles(){},onChange(){},updateScene(u){frames.push(u);if(u.elements)els=u.elements;if(u.appState)Object.assign(state,u.appState);}};
 const ed=RevEditorCore.adapter(api,root,()=>{}),view=()=>ed.getView();
 const ask=(target,duration=140,request=target,stamp=view())=>ed.command({type:"animateViewport",target,duration,request,cameraToken:stamp.cameraToken,inputGeneration:stamp.inputGeneration});
 const frame=dt=>{t+=dt;const q=Array.from(raf.values());raf.clear();q.forEach(f=>f(t));};
 return {win,doc,media,ed,ask,frame,frames,raf,view,state,setHidden:()=>{doc.hidden=true;doc.fire('visibilitychange');}};
}
test("one native animation retargets from rendered position and ends exactly without scene/history writes",()=>{
 const f=fixture();f.ask("far");assert.equal(f.raf.size,1);f.frame(35);const midpoint=f.state.scrollX;assert(midpoint<0&&midpoint>-1040);
 f.ask("next");assert.equal(f.raf.size,1);assert.equal(f.state.scrollX,midpoint);
 f.frame(35);assert(f.state.scrollX>midpoint);f.frame(105);assert.equal(f.raf.size,0);
 assert.deepEqual([f.state.scrollX,f.state.scrollY],[1160,480]);assert(f.frames.every(u=>u.captureUpdate==="NEVER"&&!u.elements));
});
test("trusted wheel/press, pane loss, reduced motion change and hidden page prevent obsolete camera updates",()=>{
 for(const cancel of [f=>f.win.fire('wheel'),f=>f.win.fire('pointerdown'),f=>f.win.fire('keydown',{key:'Escape'}),f=>f.win.fire('blur'),f=>f.media.fire('change',{matches:true}),f=>f.setHidden()]){
   const f=fixture(),stale=f.view();f.ask("far");f.frame(16);cancel(f);const count=f.frames.length;assert.equal(f.raf.size,0);
   f.ask("far",140,"old-queued-command",stale);f.frame(300);assert.equal(f.frames.length,count);
 }
 const f=fixture();f.media.matches=true;f.ask("far");assert.equal(f.raf.size,0);assert.deepEqual([f.state.scrollX,f.state.scrollY],[-1040,-220]);
});
test("retargeting to an already-visible shape, explicit viewport or resize cancels a pending glide",()=>{
 const f=fixture();f.ask("far");f.ask("near");assert.equal(f.raf.size,0);assert.equal(f.frames.length,0);
 f.ask("far");f.ed.command({type:"viewport",cameraToken:null,scrollX:9,scrollY:21});f.frame(200);assert.deepEqual([f.state.scrollX,f.state.scrollY],[9,21]);
 f.ask("far");f.state.width=900;f.frame(150);assert.equal(f.raf.size,0);assert.equal(f.state.scrollX,9);
 f.ask("far");f.ed.close();f.frame(600);assert.equal(f.state.scrollX,9);
});
test("a stale board's start or cancellation cannot interrupt a new file's own animation",async()=>{
 const f=fixture(),sc={type:"excalidraw",version:2,appState:{},files:{},elements:objects},load=id=>f.ed.load({scene:sc,cameraToken:id,camera:[300,200,1]});
 await load("file-a");const old=f.view();f.ask("far");f.frame(25);await load("file-b");assert.equal(f.raf.size,0);
 f.ask("next");f.ed.command({type:"stopViewport",cameraToken:"file-a"});f.ask("far",140,"stale",old);f.frame(140);
 assert.deepEqual([f.state.scrollX,f.state.scrollY],[1160,480]);
});
