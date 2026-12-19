/* Independent fixture geometry; browser acceptance uses real Excalidraw as a second oracle. */
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
require('../extension/editor-fit.js');require('../extension/editor-scale.js');require('../extension/editor-core.js');
const S=globalThis.RevEditorScale;
const base=(id,type,extra={})=>({id,type,x:100,y:60,width:200,height:130,angle:0,version:1,versionNonce:30,updated:0,
  strokeWidth:1,groupIds:[],locked:false,isDeleted:false,...extra});
function pair(id='a',type='rectangle',sp={},lp={}){
  const b=base(id,type,{...sp,boundElements:[{id:id+'L',type:'text'}]});
  return [b,base(id+'L','text',{containerId:id,fontSize:20,lineHeight:1.25,fontFamily:2,
    textAlign:'center',verticalAlign:'middle',text:'Test case',originalText:'Test case',...lp})];
}
const opts=(direction='up',mode='both',increment=20)=>({direction,mode,increment});
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
function measure(el){
  const width=s=>Array.from(s).length*.5*el.fontSize;
  width.wrap=cap=>{
    const lines=[];
    for(const p of el.originalText.split('\n')){
      let line='';
      for(const word of p.split(' ')){
        if(line&&width(line+' '+word)>cap){lines.push(line);line=word;}else line=line?line+' '+word:word;
      }lines.push(line);
    }
    return {text:lines.join('\n'),width:Math.max(...lines.map(width)),height:lines.length*el.fontSize*el.lineHeight};
  };return width;
}
const material=(e,r)=>e.map(n=>r.patches.has(n.id)?{...n,...r.patches.get(n.id)}:n);
const center=e=>[e.x+e.width/2,e.y+e.height/2];
const groupId={g:true};
function edge(box,extra={}){box.boundElements.push({id:'w',type:'arrow'});return base('w','arrow',{
  angle:0,x:box.x+box.width+3,y:box.y+box.height/2,width:173,height:30,points:[[0,0],[173,30]],startBinding:{elementId:box.id,mode:'orbit',focus:0,gap:3},...extra});}
test('reciprocal resize restores shape/font, never substitutes logical text, and uses real-sized native metrics',()=>{
  const types=['rectangle','ellipse','diamond'];
  for(const type of types){
    const original='Hello\n\nCafe\u0301 中文';
    const els=pair('a',type,{width:480,height:300,angle:.56,groupIds:['g'],roundness:type==='rectangle'?{type:3}:null},
      {text:original,originalText:original,textAlign:type==='rectangle'?'center':'right',verticalAlign:type==='rectangle'?'middle':'bottom',groupIds:['g']});
    const before=structuredClone(els), dims=[];
    const up=S.plan(els,['aL','a','aL'],opts(),e=>{dims.push(e.fontSize);return measure(e)});
    assert.deepEqual(up.result,{changed:1,unchanged:0,skipped:0,reasons:{}});assert.deepEqual(dims,[25]);
    const [b,l]=material(els,up);near(b.width,600);near(b.height,375);assert.deepEqual(center(b),center(els[0]));
    assert.deepEqual(b.boundElements,els[0].boundElements);assert.equal(l.containerId,b.id);assert.equal(l.originalText,original);
    assert.equal(l.fontSize,25);assert.equal(l.angle,b.angle);assert.equal(l.lineHeight,1.25);assert.equal(l.textAlign,els[1].textAlign);
    assert.equal(l.text,original);assert.deepEqual(l.groupIds,els[1].groupIds);assert.deepEqual(els,before);
    const [b2,l2]=material([b,l],S.plan([b,l],['aL'],opts('down'),measure));
    for(const k of ['x','y','width','height','angle'])near(b2[k],els[0][k]);
    near(l2.fontSize,els[1].fontSize);assert.equal(l2.originalText,original);
  }
});
test('scale is per node, selects labels, preserves font-size hierarchy and independent centers; hull-only keeps font',()=>{
  const a=pair('a','rectangle',{x:-110},{fontSize:12}),b=pair('b','ellipse',{x:700,angle:.5},{fontSize:28,originalText:'B',text:'B'}),empty=base('empty','diamond');
  const scene=[...a,...b,empty],p=S.plan(scene,['aL','b','empty'],opts(),measure),n=material(scene,p);
  assert.equal(p.result.changed,3);near(n[1].fontSize,15);near(n[3].fontSize,35);near(n[1].fontSize/n[3].fontSize,12/28);
  for(const i of [0,2,4])assert.deepEqual(center(n[i]),center(scene[i]));
  const only=S.plan(scene,['a','bL'],opts('up','shape',36),measure),scaled=material(scene,only);
  for(const i of [0,2]){near(scaled[i].width,scene[i].width+36);near(scaled[i+1].fontSize,scene[i+1].fontSize);}
});
test('configurable scale and its unrounded reciprocal preserve proportions, centers, and bound native text',()=>{
  for(const scalingPercent of [101,112.5,137.43,163,200]){
    const factor=scalingPercent/100,original='Optical\nnote\n\nCafé 🙂',fontSize=23.7;
    const src=pair('a','rectangle',{x:-52.3,y:9.77,width:405.36,height:296.23,angle:.49},
      {fontSize,originalText:original,text:original,textAlign:'right',verticalAlign:'bottom'});
    const originalScene=structuredClone(src),seen=[];
    const take=e=>{seen.push(e.fontSize);return measure(e);};
    const up=S.plan(src,['aL'],{...opts(),scalingPercent},take),grown=material(src,up);
    assert.equal(up.result.changed,1);
    near(grown[0].width,src[0].width*factor);near(grown[0].height,src[0].height*factor);
    near(center(grown[0])[0],center(src[0])[0]);near(center(grown[0])[1],center(src[0])[1]);
    near(grown[1].fontSize,fontSize*factor);near(seen[0],grown[1].fontSize);
    assert.equal(grown[1].text,original);assert.equal(grown[1].originalText,original);
    for(const k of ['containerId','fontFamily','textAlign','verticalAlign','lineHeight'])assert.equal(grown[1][k],src[1][k],k);
    assert.equal(grown[1].angle,src[0].angle);assert.deepEqual(grown[0].boundElements,src[0].boundElements);
    const down=S.plan(grown,['a'],{...opts('down'),scalingPercent},take),restored=material(grown,down);
    assert.equal(down.result.changed,1);
    for(const k of ['x','y','width','height','angle'])near(restored[0][k],src[0][k]);
    near(restored[1].fontSize,fontSize);near(seen[1],fontSize);
    assert.equal(restored[1].originalText,original);
    assert.deepEqual(src,originalScene,'the planner does not mutate its input');
  }
});
test('malformed percentages fail closed; pixel scaling, size limits and locks stay independent',()=>{
  const src=pair();
  for(const scalingPercent of [NaN,Infinity,-Infinity,null,'137',true,{},0,100,100.99,200.01]){
    assert.throws(()=>S.plan(src,['a'],{...opts(),scalingPercent},measure),/Invalid scaling percentage/);
  }
  const shape=material(src,S.plan(src,['a'],{...opts('up','shape',29),scalingPercent:Infinity},measure));
  near(shape[0].width,229);near(shape[1].fontSize,20);
  const limited=pair('a','rectangle',{}, {fontSize:600});
  assert.deepEqual(S.plan(limited,['a'],{...opts(),scalingPercent:200},measure).result.reasons,{scaleLimit:1});
  assert.deepEqual(S.plan(limited,['a'],{...opts(),scalingPercent:150},measure).result.reasons,{scaleTextClipped:1});
  src[1].locked=true;
  const blocked=S.plan(src,['a'],{...opts(),scalingPercent:135},measure);
  assert.equal(blocked.patches.size,0);assert.equal(blocked.result.reasons.locked,1);
});
test('two endpoints on a single edge adjust once to new shape boundaries; unrelated binding remains unchanged',()=>{
  const a=pair('a'),b=pair('b','rectangle',{x:500});
  const w=edge(a[0],{width:191,height:0,points:[[0,0],[191,0]],endBinding:{elementId:'b',gap:6,mode:'orbit',fixedPoint:[0,.5]}});
  b[0].boundElements.push({id:'w',type:'arrow'});const src=[...a,...b,w];
  const u=S.plan(src,['a','b'],opts(),measure),[A,,B,,W]=material(src,u);assert.equal(u.patches.size,5);
  near(W.x,A.x+A.width+3);near(W.y,center(A)[1]);near(W.x+W.points[1][0],B.x-6);
  assert.deepEqual(W.startBinding,w.startBinding);assert.deepEqual(W.endBinding,w.endBinding);
  const one=material(src,S.plan(src,['a'],opts('down'),measure))[4];near(one.x+one.points[1][0],w.x+w.points[1][0]);
});
test('unsupported objects, malformed label bindings and locked objects/groups/frames are skipped atomically',()=>{
 for(const [why,mk,locks] of [
  ['unsupportedShape',e=>{e[0].type='stickynote';}],['unsupportedShape',e=>{e[0].type='ellipse';e[0].arc={startAngle:0,endAngle:1};}],
  ['locked',e=>{e[0].locked=true;}],['locked',e=>{e[1].locked=true;}],['locked',e=>{e[1].groupIds=['g'];},groupId],
  ['locked',e=>{e[0].frameId='f';e.push(base('f','frame',{locked:true}));}],
  ['incompleteBinding',e=>{e[0].boundElements=[];}],
  ['incompleteBinding',e=>{e.push({...e[1],id:'extraL'});}],['missingOriginalText',e=>{delete e[1].originalText;}],
  ['textTooLong',e=>{e[1].originalText='a'.repeat(8193);}],
 ]){
   const src=pair();mk(src);const bef=structuredClone(src),z=S.plan(src,['aL'],opts(),measure,locks);
   assert.equal(z.result.changed,0,why);assert.equal(z.result.reasons[why],1,why);assert.equal(z.patches.size,0,why);assert.deepEqual(src,bef,why);
 }
});
test('unlocked shape can resize beside protected connectors; manual waypoints and far end remain fixed',()=>{
 const protectedCases=[{locked:true},{elbowed:true},{fixedSegments:[{}]},{angle:.3},
    {boundElements:[{type:'text',id:'arrow-label'}]},{groupIds:['g']},{frameId:'lockedFrame'}];
 for(const extra of protectedCases){
   const src=pair(),arrow=edge(src[0],extra),frame=base('lockedFrame','frame',{locked:true});
   const scene=[...src,arrow,frame],old=structuredClone(scene);
   const z=S.plan(scene,['aL'],opts(),measure,groupId),n=material(scene,z);
   assert.deepEqual(z.result,{changed:1,unchanged:0,skipped:0,reasons:{}});
   assert.strictEqual(n[2],arrow);assert.deepEqual(scene,old);
   near(n[0].width,250);
 }
 const src=pair(),arrow=edge(src[0],{y:125,points:[[0,0],[40,-25],[80,40],[173,30]]});
 src[0].boundElements.push({id:'ghost',type:'arrow'});
 const original=structuredClone([...src,arrow]),before=world(arrow);
 const z=S.plan([...src,arrow],['aL'],opts(),measure),n=material([...src,arrow],z);
 assert.equal(z.result.changed,1);near(n[0].width,250);
 const resized=n[2];assert.equal(resized.points.length,4);near(world(resized)[0][0],328);
 assert.deepEqual(world(resized).slice(1),before.slice(1));
 assert.deepEqual(resized.startBinding,arrow.startBinding);
 assert.deepEqual([...src,arrow],original);
});
test('many manual connectors reuse one projected scene for native tip adjustments',()=>{
 const scene=pair(),a=scene[0],previous=globalThis.RevFitMetrics,maps=new Set();
 const count=240;
 for(let i=0;i<count;i++){
   const id='w'+i;
   a.boundElements.push({id,type:'arrow'});
   scene.push(base(id,'arrow',{x:304,y:125,width:230,height:22,points:[[0,0],[100,-22],[230,0]],
     startBinding:{elementId:a.id,mode:'orbit',fixedPoint:[1,.5001],gap:4}}));
 }
 globalThis.RevFitMetrics={canonicalRoute(arrow,map,fields){
   maps.add(map);assert.deepEqual(fields,['startBinding']);
   const host=map.get('a');assert.equal(host.width,250);
   return {...arrow,x:329,points:[[0,0],[75,-22],[205,0]]};
 }};
 try{
   const z=S.plan(scene,['aL'],opts(),measure),n=material(scene,z);
   assert.equal(maps.size,1);
   assert.equal(z.patches.size,count+2);
   for(let i=2;i<n.length;i++)assert.deepEqual(world(n[i]).slice(1),world(scene[i]).slice(1));
 }finally{globalThis.RevFitMetrics=previous;}
});
test('clip/size limits leave pairs alone, no partial clamp; shape-only shrink does not change font to force a fit',()=>{
 for(const [why,dir,mode,sp,lp] of [
  ['scaleLimit','down','both',{}, {fontSize:4}],['scaleLimit','up','both',{}, {fontSize:900}],
  ['scaleLimit','down','shape',{width:15,height:10},{}],['scaleLimit','up','both',{width:1000000},{}],
  ['scaleTextClipped','down','shape',{width:60,height:28},{fontSize:12,originalText:'Keep me'}],
  ['scaleTextClipped','up','both',{width:90,height:40},{fontSize:21,originalText:'unbreakable'}],
  ['roundedTextEdge','down','both',{roundness:{type:3},width:250,height:200},{textAlign:'left',verticalAlign:'top'}],
 ]){
   const src=pair('a','rectangle',sp,lp),z=S.plan(src,['a'],opts(dir,mode),measure);
   assert.equal(z.patches.size,0,why);assert.equal(z.result.reasons[why],1,why);
 }
 for(const bad of [{direction:'up'},{direction:'diagonal',mode:'both'},opts('up','shape',Infinity),opts('up','shape',false)])assert.throws(()=>S.options(bad),/Invalid/);
 const a=pair(),ready=pair('b'),z=S.plan([...a,...ready],['a','b'],opts(),(el)=>{if(el.id==='aL'){const e=Error('missing');e.fitReason='fontUnavailable';throw e;}return measure(el);});
 assert.equal(z.result.changed,1);assert.equal(z.result.reasons.fontUnavailable,1);assert.equal(z.patches.has('a'),false);
});
function harness(fontWait=false,src=pair()){
 const state={selectedElementIds:{a:true},collaborators:new Map(),activeTool:{type:'selection'}};
 let elements=src,ready=!fontWait,finish;const history=[],requests=[];
 const doc={fonts:{*[Symbol.iterator](){yield {family:'Helvetica'};},check(){return ready;},load(css,s){requests.push([css,s]);return new Promise(r=>{finish=()=>{ready=true;r();}});}},
  createElement:()=>({getContext:()=>({font:'',measureText(s){return {width:s.length*parseFloat(this.font)*.5};}})})};
 const api={getAppState:()=>state,getSceneElements:()=>elements,getSceneElementsIncludingDeleted:()=>elements,getFiles:()=>({}),addFiles(){},
   updateScene(d){history.push(d);if(d.elements)elements=d.elements;},onChange(){return ()=>{};}};
 const editor=globalThis.RevEditorCore.adapter(api,{ownerDocument:doc,querySelector:()=>null,closest:()=>null},()=>{});
 return {editor,state,history,requests,finish:()=>finish(),src,get:()=>elements};
}
test('one native history capture for a shape and its label; unsupported/readonly/shared/editing boards never write',()=>{
 const old=globalThis.RevFitMetrics;globalThis.RevFitMetrics={font:e=>e.fontSize+'px Helvetica',wrap:(e,w)=>measure(e).wrap(w)};
 try{
  const h=harness(),z=h.editor.command({type:'scaleText',...opts(),ids:['a','aL']});
  assert.equal(z.changed,1);assert.equal(h.history.length,1);assert.equal(h.history[0].captureUpdate,'IMMEDIATELY');assert.equal(h.get()[1].fontSize,25);
  assert.equal(h.get()[0].version,2);assert.equal(h.get()[1].version,2);assert.deepEqual(h.state.selectedElementIds,{a:true});
  h.state.collaborators.set('b',{});assert.throws(()=>h.editor.command({type:'scaleText',...opts()}),/editable local/);
  h.state.collaborators.clear();h.state.isResizing=true;assert.throws(()=>h.editor.command({type:'scaleText',...opts()}),/finish editing/);
  h.state.isResizing=false;h.state.viewModeEnabled=true;assert.throws(()=>h.editor.command({type:'scaleText',...opts()}),/read-only/);assert.equal(h.history.length,1);
  h.state.viewModeEnabled=false;h.get()[0].locked=true;assert.equal(h.editor.command({type:'scaleText',...opts()}).skipped,1);assert.equal(h.history.length,1);
 }finally{globalThis.RevFitMetrics=old;}
});
test('cold fonts measured at target size before commit; no late write if selection, board, source, or collaboration changes',async()=>{
 const old=globalThis.RevFitMetrics;globalThis.RevFitMetrics={font:e=>e.fontSize+'px Helvetica',wrap:(e,w)=>measure(e).wrap(w)};
 try{
  for(const change of [null,h=>{h.state.selectedElementIds={};},h=>{h.src[1].originalText='different';},h=>{h.editor.command({type:'cancelFit'});},h=>{h.state.collaborators.set('x',{});}]){
    const h=harness(true),p=h.editor.command({type:'scaleText',...opts()});await Promise.resolve();assert.deepEqual(h.requests,[['25px Helvetica','Test case']]);assert.equal(h.history.length,0);
    if(change)change(h);h.finish();
    if(change){await assert.rejects(p,/canceled/);assert.equal(h.history.length,0);}else{const r=await p;assert.equal(r.changed,1);assert.equal(h.history.length,1);}
  }
 }finally{globalThis.RevFitMetrics=old;}
});

function syntheticRoutes(){
  function fingerprint(a){
    return JSON.stringify([a.id,a.x,a.y,a.width,a.height,a.points,a.startBinding,a.endBinding,a.strokeWidth,a.roughness,a.roundness,a.endArrowhead]);
  }
  const stampRoute=a=>({...a.customData,revampedMindMapRouteV1:'r1:'+fingerprint(a)});
  const hasManagedRoute=a=>a?.type==='arrow'&&typeof a.customData?.revampedMindMapRouteV1==='string';
  const isManagedRoute=a=>hasManagedRoute(a)&&a.customData.revampedMindMapRouteV1==='r1:'+fingerprint(a);
  return {isManagedRoute,hasManagedRoute,stampRoute,verifyRoutes:async(_old,_patches,_ids,guard)=>{guard();return true;}};
}
function organizedPoly(org,{tip=212,inside=false}={}){
  const a=pair('a','rectangle',{x:0,y:0,width:160,height:100},{originalText:'Map focus'}),
    b=pair('b','rectangle',{x:510,y:95,width:120,height:100},{originalText:'Nearby'}),y=50,y2=145;
  const raw=[
    [inside?80:164,y],[tip,y],[tip,y2],[506,y2]];
  const [x]=raw[0];const w=base('w','arrow',{x,y,width:506-x,height:95,points:raw.map(p=>[p[0]-x,p[1]-y]),
    startBinding:{elementId:'a',gap:4,fixedPoint:[inside?.5:1,.5],mode:inside?'inside':'orbit'},
    endBinding:{elementId:'b',gap:4,fixedPoint:[0,.5],mode:'orbit'},customData:{originalSource:'retain'}});
  w.customData=org.stampRoute(w);
  for(const entry of [a[0],b[0]])entry.boundElements.push({type:'arrow',id:'w'});
  return [...a,...b,w];
}
const world=e=>e.points.map(p=>[e.x+p[0],e.y+p[1]]);

test('a managed bent route scales with its hub, retaining waypoints, bindings, actual gaps and provenance on repeat/reversal',()=>{
  const prior=globalThis.RevEditorOrganize,org=globalThis.RevEditorOrganize=syntheticRoutes();
  try{
    const e=organizedPoly(org),z=S.plan(e,['a','bL'],opts(),measure),after=material(e,z),r=after[4];
    assert.equal(z.result.changed,2);assert.deepEqual([...z.managed],['w']);assert.ok(org.isManagedRoute(r));
    assert.equal(r.customData.originalSource,'retain');assert.deepEqual(r.startBinding,e[4].startBinding);assert.deepEqual(r.endBinding,e[4].endBinding);
    assert.deepEqual(world(r).slice(1,-1),world(e[4]).slice(1,-1));near(world(r)[0][0],184);near(world(r).at(-1)[0],491);
    assert.equal(e[4].customData.revampedMindMapRouteV1,'r1:'+JSON.stringify([e[4].id,e[4].x,e[4].y,e[4].width,e[4].height,e[4].points,e[4].startBinding,e[4].endBinding,e[4].strokeWidth,e[4].roughness,e[4].roundness,e[4].endArrowhead]));
    const down=material(after,S.plan(after,['aL','b'],opts('down'),measure));
    down[4].points.forEach((p,i)=>p.forEach((v,j)=>near(v,e[4].points[i][j])));
    assert.ok(org.isManagedRoute(down[4]));
    const edited=structuredClone(after);edited[4].points[2][1]+=1;
    assert.equal(org.isManagedRoute(edited[4]),false);
    function assertEditedResizes(src){
      const plan=S.plan(src,['a'],opts(),measure),n=material(src,plan);
      assert.equal(plan.result.changed,1);assert.equal(plan.result.skipped,0);assert.equal(plan.managed.size,0);
      assert.equal(org.isManagedRoute(n[4]),false);
      assert.deepEqual(world(n[4]).slice(1),world(src[4]).slice(1));
      assert.deepEqual(n[4].startBinding,src[4].startBinding);assert.deepEqual(n[4].endBinding,src[4].endBinding);
    }
    assertEditedResizes(edited);
    const manual=structuredClone(after);delete manual[4].customData.revampedMindMapRouteV1;
    assertEditedResizes(manual);
    for(const tweak of [a=>{a.roughness=2;},a=>{a.endArrowhead='triangle';},a=>{a.startBinding.gap=9;}]){
      const edited=structuredClone(after);tweak(edited[4]);assertEditedResizes(edited);
    }
    const coincident=organizedPoly(org,{tip:176});const hit=S.plan(coincident,['a'],opts(),measure);
    assert.equal(hit.result.changed,1);
    const repaired=material(coincident,hit);assert.deepEqual(world(repaired[4])[1],[196,50]);assert.deepEqual(world(repaired[4])[2],[176,145]);
    const oblique=organizedPoly(org,{tip:172});
    oblique[4].points[2][0]=-30;oblique[4].points[2][1]=0;
    oblique[4].customData=org.stampRoute(oblique[4]);
    const blocked=S.plan(oblique,['a'],opts(),measure);assert.equal(blocked.result.changed,1);assert.equal(blocked.patches.has('w'),false);
    const inside=organizedPoly(org,{inside:true}),safe=material(inside,S.plan(inside,['a'],opts(),measure));
    assert.deepEqual(world(safe[4])[0],[80,50]);assert.deepEqual(safe[4].startBinding,inside[4].startBinding);
  }finally{globalThis.RevEditorOrganize=prior;}
});
test('managed ink failure leaves only the path untouched, while stale operations still cancel atomically',async()=>{
 const old=globalThis.RevFitMetrics,prior=globalThis.RevEditorOrganize,org=globalThis.RevEditorOrganize=syntheticRoutes();
 globalThis.RevFitMetrics={font:e=>e.fontSize+'px Helvetica',wrap:(e,w)=>measure(e).wrap(w)};
 try{
  for(const outcome of ['ok','obstacle','stale']){
    const h=harness(false,organizedPoly(org));
    let proceed,scope;
    org.verifyRoutes=async(els,patches,affected,guard)=>{
      scope={els,patches,affected};await new Promise(r=>{proceed=r});guard();
      if(outcome==='obstacle')throw Object.assign(Error('The rendered arrow would cross an obstacle.'),{organizeInkConflict:true,arrowId:'w'});
    };
    const p=h.editor.command({type:'scaleText',...opts()});assert.ok(p instanceof Promise);assert.equal(h.history.length,0);assert.deepEqual([...scope.affected],['w']);
    assert.equal(world({...h.src[4],...scope.patches.get('w')})[1][0],212);
    if(outcome==='stale')h.editor.command({type:'cancelFit'});
    proceed();
    if(outcome==='ok'){
      const r=await p;assert.equal(r.changed,1);assert.equal(h.history.length,1);assert.equal(h.history[0].captureUpdate,'IMMEDIATELY');assert.ok(org.isManagedRoute(h.get()[4]));
    }else if(outcome==='obstacle'){
      const r=await p;assert.equal(r.changed,1);assert.equal(h.history.length,1);
      assert.strictEqual(h.get()[4],h.src[4], 'unsafe connector was left unchanged');
      near(h.get()[0].width,h.src[0].width*1.25);
    }else{
      await assert.rejects(p,/canceled/);assert.equal(h.history.length,0);assert.strictEqual(h.get(),h.src);
    }
  }
 }finally{globalThis.RevFitMetrics=old;globalThis.RevEditorOrganize=prior;}
});
test('legacy native geometry keeps current binary IDs and common-center result; lock and managed path safety are checked before a write',()=>{
 const fs=require('node:fs'),path=require('node:path'),f=JSON.parse(fs.readFileSync(path.join(__dirname,'map-scale-v010-resize.json'),'utf8'));
 const src=structuredClone(f.elements);src.find(e=>e.id==='photo').fileId='actual-native-id';
 const h=harness(false,src);assert.equal(h.editor.command({type:'legacyScale',elements:f.expect.grow}),true);
 for(const wanted of f.expect.grow){
   const got=h.get().find(e=>e.id===wanted.id);for(const k of ['x','y','width','height','points','fontSize'])assert.deepEqual(got[k],wanted[k]);
 }
 assert.equal(h.get().find(e=>e.id==='photo').fileId,'actual-native-id');assert.equal(h.history.length,1);
 assert.throws(()=>h.editor.command({type:'legacyScale',elements:f.expect.shrink}),/selection changed/);assert.equal(h.history.length,1);
 const a=pair(),arr=edge(a[0],{locked:true}),unsafe=harness(false,[...a,arr]);
 assert.throws(()=>unsafe.editor.command({type:'legacyScale',elements:[{...a[0],width:a[0].width+20}]}),/locked/);assert.equal(unsafe.history.length,0);
 const prior=globalThis.RevEditorOrganize,org=globalThis.RevEditorOrganize=syntheticRoutes();
 try{
  const poly=organizedPoly(org),changed={...poly[0],x:-10,y:-6.25,width:180,height:112.5},r=S.legacyPlan(poly,[changed],{});
  assert.deepEqual(world({...poly[4],...r.patches.get('w')}).slice(1,-1),world(poly[4]).slice(1,-1));
  assert.equal(r.patches.has('aL'),false);assert.ok(org.isManagedRoute({...poly[4],...r.patches.get('w')}));
 }finally{globalThis.RevEditorOrganize=prior;}
});
