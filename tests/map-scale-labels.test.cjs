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
    const item=scene.get(o.containerId),owner=item?.type==="arrow"?item:null;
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
  return {state,writes,all:()=>els,run:()=>core.command({type:'scaleText',...opts}),
    fit:settings=>core.command({type:'fitText',settings})};
}
test.beforeEach(()=>{use(basic);globalThis.document=doc;});
test.afterEach(()=>{use(native);delete globalThis.document;});

test('Scale follows a certified organized caption as one edit; legacy and uncertified Fit remain guarded',async()=>{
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

function titleFor(els,i=0,options={}){
  const a=els[i];
  const t={...box(a.id+'-title','text',a.x+a.width/2-18,a.y+a.height/2-10,36,20),
    containerId:a.id,text:'Tide',originalText:'Tide',fontFamily:2,fontSize:16,lineHeight:1.25,textAlign:'center',
    verticalAlign:'middle',autoResize:true,...options};
  a.boundElements.push({type:'text',id:t.id});els.push(t);return t;
}
const world=e=>e.points.map(([x,y])=>[x+e.x,y+e.y]);
const near=(p,q)=>assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<=1e-4,[p,q]);
test('strict Fit uses the certified managed caption plan, skips a locked or damaged link, and commits nothing on actual ink conflicts',async()=>{
  const els=drawing();titleFor(els);const before=structuredClone(els),h=editor(els);
  assert.deepEqual(await h.fit(),{changed:1,unchanged:0,skipped:0,reasons:{}});
  const [a,b,e,l]=h.all();
  assert.equal(h.writes.length,1);assert.equal(h.writes[0].captureUpdate,'IMMEDIATELY');assert.deepEqual(els,before);
  assert.ok(a.width<els[0].width-100);assert.equal(b,els[1]);assert.notEqual(e.x,els[2].x);assert.notEqual(l.x,els[3].x);
  assert.ok(org.isManagedRoute(e));assert.deepEqual([e.startBinding,e.endBinding],[els[2].startBinding,els[2].endBinding]);
  assert.equal(l.originalText,els[3].originalText);assert.equal((await h.fit()).unchanged,1);assert.equal(h.writes.length,1);
  for(const [why,damage] of [
    ['lockedConnector',([,,,l])=>l.locked=true],
    ['managedConnector',([,,e])=>e.points[1][0]++],
    ['incompleteBinding',([,b])=>b.boundElements=[]]
  ]){
    const src=drawing();titleFor(src);damage(src);const skip=editor(src);
    assert.deepEqual((await skip.fit()).reasons,{[why]:1});assert.equal(skip.writes.length,0);
  }
  const crossed=drawing();titleFor(crossed);crossed.push(box('note','rectangle',411,40,3,3));
  await org.verifyRoutes(crossed,new Map(),['e']); // before Fit only
  let conflict;const reject=editor(crossed);
  await assert.rejects(reject.fit(),err=>{conflict=err;return err.organizeInkConflict===true&&/arrow label needs more room/.test(err.message);});
  assert.equal(conflict.arrowId,'e');assert.equal(conflict.obstacleId,'note');assert.equal(reject.writes.length,0);
});
test('strict Fit checks the unchanged organized lanes and masks and rejects a snapshotted route edit before committing',async()=>{
  const f=[...drawing(),...drawing('adj-',160)];titleFor(f,0,{fontSize:110});
  await org.verifyRoutes(f,new Map(),['e','adj-e']);
  const h=editor(f);
  await assert.rejects(h.fit({paddingEm:2}),e=>e.organizeInkConflict===true&&e.arrowId==='adj-e');
  assert.equal(h.writes.length,0);assert.equal(h.all(),f);
  // Hold the read-only ink pass. A direct caption-placement edit uses the
  // same native object with no version bump, so a version-only guard fails.
  const g=drawing();titleFor(g);const open=editor(g);
  const real=globalThis.RevEditorOrganize;
  const set=o=>Object.defineProperty(globalThis,'RevEditorOrganize',{value:o,configurable:true});
  let release,entered;const ready=new Promise(r=>{entered=r;});
  try{
    set({...real,async verifyRoutes(...args){entered();await new Promise(r=>{release=r;});return real.verifyRoutes(...args);}});
    const pending=open.fit();await ready;g[3].labelPosition=.36;release();
    await assert.rejects(pending,/canceled/i);assert.equal(open.writes.length,0);
  }finally{set(real);}
});
test('pinned native History replays a verified managed Fit with affected tips and caption, preserving manual waypoints',
  {skip:native&&fs.existsSync(path.join(__dirname,'../editor-deps/node_modules/@excalidraw/history'))?false:'Build editor-deps for native history'},async()=>{
    const E=require('../editor-deps/node_modules/@excalidraw/element'),H=require('../editor-deps/node_modules/@excalidraw/history');
    const env={textMetrics:{getLineWidth:s=>s.length*9}},opt={excludedProperties:new Set(['version','versionNonce']),renderEnvironment:env};
    E.setCustomTextMetricsProvider(env.textMetrics);use(native);
    try{
      let reflows=0;
      for(const [bent,side] of [[false,'a'],[false,'b'],[true,'a'],[true,'b']]){
        const f=drawing(),[a,b,e,l]=f;
        f.forEach((o,i)=>o.index='a'+i);
        const t=titleFor(f,side==='a'?0:1);t.index='a4';
        const caption='A naturally wrapped arrow caption can recover space with a fitted endpoint';
        l.originalText=caption;l.labelPosition=bent?.47:.5;
        if(bent){e.points=[[0,0],[110,0],[140,64],[330,64],[380,0],[439,0]];e.roundness={type:2};}
        Object.assign(e,native.canonicalRoute(e,map(f)));e.customData=org.stampRoute(e);
        Object.assign(l,native.wrap(l,E.getBoundTextMaxWidth(e,l)));
        Object.assign(l,org.arrowLabelPosition(e,l));
        await org.verifyRoutes(f,new Map(),['e']);
        const h=editor(f,[side]),before=structuredClone(f),result=await h.fit();
        assert.deepEqual(result,{changed:1,unchanged:0,skipped:0,reasons:{}},JSON.stringify({bent,side}));
        assert.deepEqual(f,before);assert.equal(h.writes.length,1);assert.equal(h.writes[0].captureUpdate,'IMMEDIATELY');
        const after=h.all(),w=after[2],label=after[3];
        if(label.text!==l.text)reflows++;
        assert.ok(org.isManagedRoute(w));assert.equal(w.customData.extra,'retained');assert.equal(label.labelPosition,l.labelPosition);
        assert.equal(label.originalText,caption);assert.deepEqual([w.startBinding,w.endBinding],[e.startBinding,e.endBinding]);
        for(const [i,p] of world(w).entries())if(i>0&&i<w.points.length-1)near(p,world(e)[i]);
        const old=map(before),now=map(after),d=H.ElementsDelta.calculate(old,now),[undo]=d.inverse().applyTo(now,now,opt),[redo]=d.applyTo(structuredClone(undo),undo,opt);
        for(const [current,expected] of [[undo,before],[redo,after]]){
          const r=current.get('e'),l=current.get('t');
          assert.ok(org.isManagedRoute(r));assert.deepEqual(r.customData,expected[2].customData);
          assert.equal(l.text,expected[3].text);assert.equal(l.originalText,caption);
          assert.deepEqual([l.width,l.height],[expected[3].width,expected[3].height]);
          const p=org.arrowLabelPosition(r,l);near([p.x,p.y],[expected[3].x,expected[3].y]);
          for(const [i,q] of world(r).entries())near(q,world(expected[2])[i]);
          for(const k of ['x','y','width','height'])assert.equal(current.get(side)[k],expected.find(n=>n.id===side)[k]);
        }
      }
      assert.ok(reflows,'fixture must test a real caption wrap transition');
    }finally{E.setCustomTextMetricsProvider(undefined);}
  });
