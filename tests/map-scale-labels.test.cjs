/* Scale is a best-effort follower of Organize/Optimize, not authority to
 * take ownership of an arbitrary labelled arrow. All drawings are synthetic. */
'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const org=require('../extension/editor-organize.js');
require('../extension/editor-fit.js');require('../extension/editor-scale.js');require('../extension/editor-core.js');
const S=globalThis.RevEditorScale;
const vendor=path.join(__dirname,'../extension/editor-vendor/fit-metrics.js');
if(fs.existsSync(vendor))require(vendor);
const native=globalThis.RevFitMetrics;
const use=metrics=>Object.defineProperty(globalThis,'RevFitMetrics',{value:metrics,configurable:true});
const opts={direction:'up',mode:'both'};
const doc={fonts:{check:()=>true},createElement:()=>({getContext:()=>({measureText:s=>({width:s.length*9})})})};
const box=(id,type,x,y,width,height)=>({id,type,x,y,width,height,angle:0,locked:false,isDeleted:false,groupIds:[],
  frameId:null,boundElements:[],strokeColor:'#101828',backgroundColor:'transparent',fillStyle:'solid',strokeWidth:1,
  strokeStyle:'solid',opacity:100,roughness:0,roundness:null,seed:53,version:1,versionNonce:13,updated:1});
const map=els=>new Map(structuredClone(els).map(e=>[e.id,e]));
const basic={
  font:e=>e.fontSize+'px Helvetica',wrap:l=>({text:l.originalText,width:l.originalText.length*9,height:20}),
  ink:e=>[{type:'path',width:1,ops:e.points.map((data,i)=>({op:i?'lineTo':'move',data}))}],
  canonicalRoute(e,scene){
    const a=scene.get(e.startBinding.elementId),b=scene.get(e.endBinding.elementId);
    const x=a.x+a.width+5.5,y=a.y+a.height/2,width=b.x-5.5-x;
    return {x,y,width,height:0,points:[[0,0],[width,0]]};
  },
  nativeBounds(o,scene){
    const owner=scene.get(o.containerId);
    const x=owner?owner.x+owner.width*o.labelPosition-o.width/2:o.x,y=owner?owner.y-o.height/2:o.y;
    return [x,y,x+o.width,y+o.height];
  }
};
function drawing(prefix='',y=0){
  const a=box(prefix+'a','rectangle',0,y,240,100),b=box(prefix+'b','rectangle',690,y,240,100);
  const bind=(n,f)=>({elementId:n.id,mode:'orbit',fixedPoint:[f,.5],gap:4,focus:0});
  const e={...box(prefix+'e','arrow',245.5,y+50,439,0),points:[[0,0],[439,0]],startBinding:bind(a,1),
    endBinding:bind(b,0),startArrowhead:null,endArrowhead:'arrow',elbowed:false,customData:{extra:'retained'}};
  const l={...box(prefix+'t','text',451.5,y+40,27,20),containerId:e.id,labelPosition:.5,text:'via',originalText:'via',
    fontFamily:2,fontSize:16,lineHeight:1.25,textAlign:'center',verticalAlign:'middle',autoResize:true};
  for(const n of [a,b])n.boundElements.push({id:e.id,type:'arrow'});
  e.boundElements.push({id:l.id,type:'text'});e.customData=org.stampRoute(e);
  return [a,b,e,l];
}
function editor(els,ids=['a'],lockedMultiSelections={}){
  const state={selectedElementIds:Object.fromEntries(ids.map(k=>[k,true])),activeTool:{type:'selection'},lockedMultiSelections};
  const writes=[];
  const api={getAppState:()=>state,getSceneElements:()=>els.filter(e=>!e.isDeleted),getSceneElementsIncludingDeleted:()=>els,
    getFiles:()=>({}),addFiles(){},updateScene:u=>{writes.push(u);els=u.elements;},onChange:()=>()=>{}};
  const core=RevEditorCore.adapter(api,{ownerDocument:doc,querySelector:()=>null},()=>{});
  return {state,writes,all:()=>els,run:()=>core.command({type:'scaleText',...opts})};
}
test.beforeEach(()=>{use(basic);globalThis.document=doc;});
test.afterEach(()=>{use(native);delete globalThis.document;});

test('Scale follows a certified organized caption as one edit; strict Fit and legacy have a separate safety policy',async()=>{
  const els=drawing(),[a,,e,l]=els,old=structuredClone(els),h=editor(els);
  assert.equal((await h.run()).changed,1);assert.equal(h.writes.length,1);
  assert.equal(h.writes[0].captureUpdate,'IMMEDIATELY');assert.deepEqual(els,old);
  const [A,B,E,L]=h.all();
  assert.equal(A.width,300);assert.equal(B,els[1]);assert.equal(E.x,275.5);assert.equal(L.x,466.5);
  assert.ok(org.isManagedRoute(E));assert.equal(E.customData.extra,'retained');
  assert.deepEqual(E.boundElements,e.boundElements);assert.equal(L.labelPosition,l.labelPosition);
  assert.equal(L.containerId,e.id);assert.equal(L.originalText,l.originalText);
  assert.throws(()=>S.legacyPlan(els,[{...a,width:300}],{}),/unsupported/);
  const title={...l,id:'title',containerId:a.id};a.boundElements.push({id:title.id,type:'text'});
  const fit=RevEditorFit.plan([...els,title],['a'],{},RevEditorFit.makeMeasurer(doc));
  assert.equal(fit.result.reasons.managedConnector,1);assert.equal(fit.patches.size,0);
});
test('untrusted, damaged or protected captions and routes stay untouched without vetoing Scale',async()=>{
  for(const breakLink of [
    ([,,e])=>delete e.customData,([,,e])=>e.points[1][1]++,([,,e])=>e.elbowed=true,
    ([,,e])=>e.locked=true,([,,e])=>e.groupIds=['g'],([,,e])=>e.frameId='frame',
    ([,,,l])=>l.locked=true,([,,,l])=>l.groupIds=['g'],([,,,l])=>l.frameId='frame',
    ([,,,l])=>l.containerId='orphan',([,,,l])=>l.isDeleted=true,([,,,l])=>l.labelPosition=1,
    ([,,,l])=>l.lineHeight=0,([,,,l])=>l.angle=.3,([,,,l])=>delete l.originalText,
    ([,b])=>b.boundElements=[],([,b])=>b.boundElements.push({id:'t',type:'text'}),
    els=>els.push({...els[3],id:'other'}),els=>els.push({...els[3],isDeleted:true}),
    // Moving a host without its arrow leaves the route stamp intact.
    // Native projection, rather than the stamp alone, must reject it.
    ([,b])=>b.x+=25,
    ()=>({t:true}),()=>({e:true})
  ]){
    const els=drawing(),locks=breakLink(els),before=structuredClone(els),h=editor(els,['a'],typeof locks==='object'?locks:{});
    assert.equal((await h.run()).changed,1,String(breakLink));assert.equal(h.all()[0].width,300);
    assert.equal(h.all()[2],els[2],String(breakLink));assert.equal(h.all()[3],els[3],String(breakLink));
    assert.deepEqual(els,before);
  }
});
test('failed native checks drop both optional patches, and a label-only collision spares a clear neighbor',async()=>{
  const broken=()=>{throw Error('Unavailable');};
  for(const metrics of [{wrap:broken},{canonicalRoute:broken},{nativeBounds:broken},{ink:broken},
      {wrap:()=>({width:NaN,height:10,text:'via'})},{ink:null}]){
    use({...basic,...metrics});const els=drawing(),h=editor(els);assert.equal((await h.run()).changed,1);
    assert.equal(h.all()[0].width,300);assert.equal(h.all()[2],els[2]);assert.equal(h.all()[3],els[3]);
  }
  use(basic);
  // Above the shaft, inside only the shifted caption mask.
  const els=[...drawing(),...drawing('clear-',300),box('wall','rectangle',492,37,2,1)];
  await org.verifyRoutes(els,new Map(),['e','clear-e']);
  const h=editor(els,['a','clear-a']);assert.equal((await h.run()).changed,2);
  assert.equal(h.all()[2],els[2]);assert.equal(h.all()[3],els[3]);
  assert.equal(h.all()[6].x,275.5);assert.equal(h.all()[7].x,466.5);
  assert.equal(h.writes.length,1);
});
test('in-place changes while measuring drop the whole pair; selection changes still cancel the entire edit',async()=>{
  for(const change of [([,,,l])=>l.labelPosition=.3,([,,,l])=>l.locked=true,([,,e])=>e.points[1][1]++,
      ([,b])=>b.boundElements.push({id:'t',type:'text'}),([,,e])=>e.boundElements=[],([,,,l])=>l.fontSize=20]){
    const els=drawing(),h=editor(els),pending=h.run();assert.equal(h.writes.length,0);change(els);
    assert.equal((await pending).changed,1);assert.equal(h.all()[0].width,300);
    assert.equal(h.all()[2],els[2],String(change));assert.equal(h.all()[3],els[3],String(change));
  }
  const h=editor(drawing()),pending=h.run();h.state.selectedElementIds={b:true};
  await assert.rejects(pending,/canceled/);assert.equal(h.writes.length,0);
});
test('a cold caption is committed with its host only after real metrics are available',async()=>{
  for(const outcome of ['ready','missing','rebound']){
    let loaded=false,release;
    const ready=new Promise(r=>{release=r;});
    globalThis.document={...doc,fonts:{check:()=>loaded,load:()=>ready}};
    const els=drawing(),h=editor(els),pending=h.run();await Promise.resolve();
    assert.equal(h.writes.length,0);
    if(outcome==='rebound')els[3].containerId='new-owner';
    loaded=outcome!=='missing';release();
    assert.equal((await pending).changed,1);assert.equal(h.writes.length,1);assert.equal(h.all()[0].width,300);
    assert.equal(h.all()[2]===els[2],outcome!=='ready');
    assert.equal(h.all()[3]===els[3],outcome!=='ready');
  }
});

test('pinned native history preserves caption reflow, both projected tips, bends and route stamps',
  {skip:native&&fs.existsSync(path.join(__dirname,'../editor-deps/node_modules/@excalidraw/history'))?false:'Build editor-deps for native history'},async()=>{
    const E=require('../editor-deps/node_modules/@excalidraw/element'),H=require('../editor-deps/node_modules/@excalidraw/history');
    const env={textMetrics:{getLineWidth:s=>s.length*9}},options={excludedProperties:new Set(['version','versionNonce']),renderEnvironment:env};
    // Only the glyph advance is synthetic. Projection, wrapping, ink, curves,
    // label placement and Undo/Redo are from the pinned editor.
    function wrap(l,max){
      const font=l.fontSize+'px Arial',text=E.wrapText(l.originalText,font,max,env);
      return {text,...E.measureText(text,font,l.lineHeight,env)};
    }
    E.setCustomTextMetricsProvider(env.textMetrics);use({...native,wrap});
    try{
      for(const [bent,position] of [[false,.5],[true,.35],[true,null]]){
        const els=drawing(),[,b,e,l]=els;els.forEach((o,i)=>o.index='a'+i);
        if(bent){
          b.y=150;e.points=[[0,0],[90,0],[349,150],[439,150]];e.height=150;
          e.roundness={type:2};l.labelPosition=position;
        }else l.originalText='one two three four five six seven';
        Object.assign(e,native.canonicalRoute(e,map(els)));e.customData=org.stampRoute(e);
        Object.assign(l,wrap(l,E.getBoundTextMaxWidth(e,l)));Object.assign(l,org.arrowLabelPosition(e,l));
        const h=editor(els);assert.equal((await h.run()).changed,1);assert.equal(h.writes.length,1);
        const [,,next,t]=h.all();assert.notEqual(next.x,e.x);assert.ok(org.isManagedRoute(next));
        if(!bent){assert.equal(l.height,20);assert.equal(t.height,40);}
        const before=map(els),after=map(h.all()),delta=H.ElementsDelta.calculate(before,after);
        const [undo]=delta.inverse().applyTo(after,after,options),[redo]=delta.applyTo(structuredClone(undo),undo,options);
        for(const [current,expected] of [[undo,els],[redo,h.all()]]){
          const edge=current.get('e'),caption=current.get('t');
          assert.ok(org.isManagedRoute(edge));assert.deepEqual(edge.customData,expected[2].customData);
          assert.equal(caption.originalText,l.originalText);assert.equal(caption.labelPosition,l.labelPosition);
          assert.equal(caption.text,expected[3].text);
          for(const key of ['x','y','width','height'])assert.ok(Math.abs(caption[key]-expected[3][key])<1e-5,key);
          const canonical=native.canonicalRoute(edge,current);
          for(const [i,[x,y]] of edge.points.entries()){
            assert.ok(Math.hypot(edge.x+x-canonical.x-canonical.points[i][0],edge.y+y-canonical.y-canonical.points[i][1])<1e-5);
            if(i>0&&i+1<edge.points.length)assert.ok(Math.hypot(edge.x+x-e.x-e.points[i][0],edge.y+y-e.y-e.points[i][1])<1e-5);
          }
          await org.verifyRoutes([...current.values()],new Map(),['e'],()=>{},['e']);
        }
      }
    }finally{E.setCustomTextMetricsProvider(undefined);}
  });
