'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const metricFile=process.env.EXR_RESIZE_METRICS||path.join(__dirname,'../extension/editor-vendor/fit-metrics.js');
const hasNative=fs.existsSync(metricFile)&&fs.existsSync(path.join(__dirname,'../editor-deps/node_modules/@excalidraw/history'));
require('../extension/editor-organize.js');require('../extension/editor-fit.js');require('../extension/editor-scale.js');require('../extension/editor-core.js');
const el=(id,type,x,y,w,h)=>({id,type,x,y,width:w,height:h,angle:0,locked:false,isDeleted:false,groupIds:[],frameId:null,boundElements:[],strokeColor:'#161621',backgroundColor:'transparent',fillStyle:'solid',strokeWidth:1,strokeStyle:'solid',opacity:100,roughness:0,roundness:null,seed:53,version:1,versionNonce:13,updated:1});
const env={textMetrics:{getLineWidth:s=>s.length*8}},doc={fonts:{check:()=>true},createElement:()=>({getContext:()=>({measureText:s=>({width:s.length*8})})})};
const index=els=>new Map(els.map(e=>[e.id,e]));
const cloned=els=>index(structuredClone(els));
const world=e=>e.points.map(([x,y])=>[x+e.x,y+e.y]);
function equalPoint(p,q){assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<1e-4,`${p} != ${q}`);}
function wrapLabel(E,a,l){
  const text=E.wrapText(l.originalText,l.fontSize+'px Arial',E.getBoundTextMaxWidth(a,l),env);
  Object.assign(l,{text,...E.measureText(text,l.fontSize+'px Arial',l.lineHeight,env)});
  Object.assign(l,E.LinearElementEditor.getBoundTextElementPosition(a,l,new Map([[a.id,a],[l.id,l]])));
}
function scene(E,metrics,{bend=false,one=false,rotated=false,loop=false,locked=false}={}){
  const a=el('a','rectangle',35,130,160,110),b=el('b','ellipse',560,70,210,140);
  if(rotated){a.angle=Math.PI/5;b.angle=-Math.PI/8;}
  const e=el('edge','arrow',211,181,343,47);
  const bind=(t,x,y)=>({elementId:t.id,mode:'orbit',fixedPoint:[x,y],gap:4,focus:0});
  Object.assign(e,{points:bend?[[0,0],[75,-65],[142,16],[343,-47]]:[[0,0],[343,-47]],startBinding:bind(a,.96,.48),
    endBinding:one?null:loop?bind(a,.45,.95):bind(b,.04,.41),endArrowhead:'arrow',startArrowhead:null,elbowed:false,
    customData:{unrelated:'preserved'}});
  if(loop){e.points=[[0,0],[69,-28],[95,113],[-84,78]];}
  const text='one two three four five six seven eight nine ten eleven twelve';
  const l={...el('caption','text',0,0,10,19),fontSize:18,fontFamily:2,textAlign:'center',verticalAlign:'middle',lineHeight:1.25,
    labelPosition:bend?.36:null,containerId:e.id,autoResize:true,text,originalText:text,locked};
  e.boundElements.push({id:l.id,type:'text'});a.boundElements.push({id:e.id,type:'arrow'});
  if(!one&&!loop)b.boundElements.push({id:e.id,type:'arrow'});
  const out=[a,b,e,l];out.forEach((o,i)=>o.index='a'+i);
  const fields=one?['startBinding']:undefined;
  Object.assign(e,metrics.canonicalRoute(e,index(out),fields));wrapLabel(E,e,l);
  return out;
}
function harness(elements,ids){
  const state={selectedElementIds:Object.fromEntries(ids.map(id=>[id,true])),activeTool:{type:'selection'}};
  const writes=[],api={getAppState:()=>state,getSceneElements:()=>elements,getSceneElementsIncludingDeleted:()=>elements,
    getFiles:()=>({}),addFiles(){},updateScene:d=>{writes.push(d);elements=d.elements;},onChange:()=>()=>{}};
  const adapter=RevEditorCore.adapter(api,{ownerDocument:doc,querySelector:()=>null},()=>{});
  return {writes,all:()=>elements,run:direction=>adapter.command({type:'scaleText',ids,direction,mode:'both'})};
}
function assertProjection(E,metrics,result,before,opts){
  const m=index(result),[,,e,l]=result,[,,old,oldLabel]=before;
  assert.deepEqual(e.startBinding,old.startBinding);assert.deepEqual(e.endBinding,old.endBinding);
  assert.deepEqual(e.boundElements,old.boundElements);assert.equal(e.customData,old.customData);
  assert.equal(l.labelPosition,oldLabel.labelPosition);assert.equal(l.originalText,oldLabel.originalText);assert.equal(l.containerId,e.id);
  assert.notEqual(e.x,old.x);assert.equal(e.points.length,old.points.length);
  const pts=world(e),original=world(old),expected=world(metrics.canonicalRoute(old,m,opts.one?['startBinding']:undefined));
  for(let i=0;i<pts.length;i++)equalPoint(pts[i],i===0||i===pts.length-1&&!opts.one?expected[i]:original[i]);
  const pos=E.LinearElementEditor.getBoundTextElementPosition(e,l,m);
  equalPoint([l.x,l.y],[pos.x,pos.y]);
  assert.equal(l.text.replace(/\s/g,''),oldLabel.originalText.replace(/\s/g,''));
}
test('native labeled-arrow resize follows immediately: straight, bent, one-sided, two resized and rotated targets, and self-loop',
  {skip:hasNative?false:'Build the paired native editor dependencies'},async()=>{
    require(metricFile);const metrics=RevFitMetrics;
    const E=require('../editor-deps/node_modules/@excalidraw/element'),H=require('../editor-deps/node_modules/@excalidraw/history');
    globalThis.document=doc;E.setCustomTextMetricsProvider(env.textMetrics);
    try{
      for(const opts of [{},{bend:true},{bend:true,one:true},{bend:true,rotated:true,both:true},{bend:true,loop:true}]){
        const fixture=scene(E,metrics,opts),before=structuredClone(fixture),h=harness(fixture,opts.both?['a','b']:['a']);
        assert.equal((await h.run('up')).changed,opts.both?2:1);
        const after=h.all();assert.deepEqual(fixture,before);assert.equal(h.writes.length,1);assert.equal(h.writes[0].captureUpdate,'IMMEDIATELY');
        assertProjection(E,metrics,after,fixture,opts);
        const options={excludedProperties:new Set(['version','versionNonce']),renderEnvironment:env};
        const old=cloned(fixture),newer=cloned(after),delta=H.ElementsDelta.calculate(old,newer);
        const [undo]=delta.inverse().applyTo(newer,newer,options),[redo]=delta.applyTo(structuredClone(undo),undo,options);
        for(const [snapshot,expected] of [[undo,fixture],[redo,after]]){
          const edge=snapshot.get('edge'),text=snapshot.get('caption'),target=expected[2];
          edge.points.forEach((_,i)=>equalPoint(world(edge)[i],world(target)[i]));
          assert.equal(text.originalText,expected[3].originalText);assert.equal(text.text,expected[3].text);
          equalPoint([text.x,text.y],[expected[3].x,expected[3].y]);
        }
        assert.equal((await h.run('down')).changed,opts.both?2:1);assert.equal(h.writes.length,2);
        const reverted=h.all();reverted[2].points.forEach((_,i)=>equalPoint(world(reverted[2])[i],world(fixture[2])[i]));
        assert.equal(reverted[3].text,fixture[3].text);assert.equal(reverted[0].width,fixture[0].width);
      }
    }finally{delete globalThis.document;E.setCustomTextMetricsProvider(undefined);}
  });
test('malformed, one-way, protected, or false caption ownership does not gain write authority on resize',
  {skip:hasNative?false:'Build native metric dependencies'},async()=>{
    require(metricFile);const metrics=RevFitMetrics,E=require('../editor-deps/node_modules/@excalidraw/element');
    globalThis.document=doc;E.setCustomTextMetricsProvider(env.textMetrics);
    try{
      for(const corrupt of [([,,,l])=>l.locked=true, ([a])=>a.boundElements=[], ([,,e])=>e.boundElements=[],
        ([,,,l])=>l.text='wrong',([,,e])=>e.customData={revampedMindMapRouteV1:'r1:0000000000000000'},
        els=>els.push({...els[3],id:'dup'})]){
        const fixture=scene(E,metrics);corrupt(fixture);const h=harness(fixture,['a']);await h.run('up');
        assert.equal(h.all()[2],fixture[2]);assert.equal(h.all()[3],fixture[3]);assert.equal(h.all()[0].width,200);
      }
    }finally{delete globalThis.document;E.setCustomTextMetricsProvider(undefined);}
  });

test('native captioned elbows update without flattening and keep fixed world lanes and native History',
  {skip:hasNative?false:'Build native metric dependencies'},async()=>{
    require(metricFile);const metrics=RevFitMetrics,E=require('../editor-deps/node_modules/@excalidraw/element'),H=require('../editor-deps/node_modules/@excalidraw/history');
    globalThis.document=doc;E.setCustomTextMetricsProvider(env.textMetrics);
    const opt={excludedProperties:new Set(['version','versionNonce']),renderEnvironment:env};
    const comparable=wire=>wire.fixedSegments?.map(s=>[wire.x+s.start[0],wire.y+s.end[1]])||[];
    const elbow=options=>{
      const f=scene(E,metrics,options),[,,e,l]=f;
      const tip=e.points.at(-1);
      e.elbowed=true;e.points=[[0,0],[85,0],[85,87],[257,87],[257,tip[1]],tip];
      e.fixedSegments=options.fixed?[{start:[85,0],end:[85,87],index:2}]:null;
      e.startIsSpecial=e.endIsSpecial=null;
      const projection=metrics.moveBoundArrow(e,index(f),l,null,false);
      Object.assign(e,projection.geometry);Object.assign(l,projection.text);return f;
    };
    try{
      for(const opts of [{},{one:true},{rotated:true,both:true},{fixed:true}]){
        const before=elbow(opts),h=harness(before,opts.both?['a','b']:['a']);await h.run('up');
        const result=h.all(),[,,wire,label]=result,old=before[2];
        assert.equal(h.writes.length,1);assert.notEqual(wire.x,old.x);assert.ok(wire.elbowed);assert.ok(wire.points.length>=3);
        assert.deepEqual([wire.startBinding,wire.endBinding],[old.startBinding,old.endBinding]);
        assert.equal(label.originalText,before[3].originalText);assert.equal(label.labelPosition,before[3].labelPosition);
        const pts=world(wire);for(let i=1;i<pts.length;i++)assert.ok(Math.abs(pts[i][0]-pts[i-1][0])<1e-4||Math.abs(pts[i][1]-pts[i-1][1])<1e-4);
        if(opts.one)equalPoint(pts.at(-1),world(old).at(-1));
        const lanes=comparable(wire);assert.equal(lanes.length,opts.fixed?1:0);
        for(const [i,p] of lanes.entries())equalPoint(p,comparable(old)[i]);
        const original=cloned(before),edited=cloned(result),delta=H.ElementsDelta.calculate(original,edited);
        const [undo]=delta.inverse().applyTo(edited,edited,opt),[redo]=delta.applyTo(structuredClone(undo),undo,opt);
        for(const [snapshot,expected] of [[undo,before],[redo,result]]){
          const arrow=snapshot.get('edge'),text=snapshot.get('caption');
          assert.equal(arrow.points.length,expected[2].points.length);
          world(arrow).forEach((p,i)=>equalPoint(p,world(expected[2])[i]));
          assert.equal(text.originalText,expected[3].originalText);assert.equal(text.text,expected[3].text);
        }
        await h.run('down');const reverted=h.all();assert.equal(reverted[0].width,before[0].width);
        world(reverted[2]).forEach((p,i)=>equalPoint(p,world(old)[i]));
      }
      for(const corrupt of [([,,e])=>e.locked=true,([,,,l])=>l.locked=true,([,,e])=>e.fixedSegments=[{index:99,start:[1,2],end:[3,4]}]]){
        const f=elbow({fixed:true});corrupt(f);const h=harness(f,['a']);await h.run('up');
        assert.equal(h.all()[2],f[2]);assert.equal(h.all()[3],f[3]);assert.equal(h.all()[0].width,200);
      }
    }finally{delete globalThis.document;E.setCustomTextMetricsProvider(undefined);}
  });
