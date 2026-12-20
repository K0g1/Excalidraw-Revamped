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
  // A fixture may reauthor the same route and caption objects. Give the
  // native path-length and label-position caches fresh identities.
  const current={...a};
  Object.assign(l,E.LinearElementEditor.getBoundTextElementPosition(current,{...l},new Map([[a.id,current],[l.id,l]])));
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
  return {writes,all:()=>elements,run:direction=>adapter.command({type:'scaleText',ids,direction,mode:'both'}),
    fit:()=>adapter.command({type:'fitText',ids})};
}
function assertProjection(E,metrics,result,before,opts){
  const m=index(result),[,,e,l]=result,[,,old,oldLabel]=before;
  assert.deepEqual(e.startBinding,old.startBinding);assert.deepEqual(e.endBinding,old.endBinding);
  assert.deepEqual(e.boundElements,old.boundElements);assert.equal(e.customData,old.customData);
  assert.equal(l.labelPosition,oldLabel.labelPosition);assert.equal(l.originalText,oldLabel.originalText);assert.equal(l.containerId,e.id);
  assert.ok(world(e).some((p,i)=>Math.hypot(p[0]-world(old)[i][0],p[1]-world(old)[i][1])>.1));assert.equal(e.points.length,old.points.length);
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

function ownerLabel(E,box,key,source='Short title'){
  const l={...el(key,'text',0,0,1,1),containerId:box.id,originalText:source,text:source,
    fontSize:20,fontFamily:2,lineHeight:1.25,textAlign:'center',verticalAlign:'middle',autoResize:true};
  Object.assign(l,E.measureText(l.text,'20px Arial',l.lineHeight,env));
  const [w,h]=[l.width,l.height];
  Object.assign(l,{x:box.x+(box.width-w)/2,y:box.y+(box.height-h)/2,index:'a'+key});
  box.boundElements.push({type:'text',id:key});return l;
}
test('Fit commits the selected source, target or both and the true arrow caption as one reversible native edit',
  {skip:hasNative?false:'Build the paired native editor dependencies'},async()=>{
    require(metricFile);const metrics=RevFitMetrics,E=require('../editor-deps/node_modules/@excalidraw/element'),H=require('../editor-deps/node_modules/@excalidraw/history');
    globalThis.document=doc;E.setCustomTextMetricsProvider(env.textMetrics);
    try{
      let reflows=0;
      const geometry=({x,y,width,height,text})=>[x,y,width,height,text];
      const options={excludedProperties:new Set(['version','versionNonce']),renderEnvironment:env};
      for(const [opts,ids] of [
        [{},['a']],[{},['b']],[{bend:true},['a-text']],[{bend:true},['b']],
        [{bend:true,one:true},['a']],[{bend:true,rotated:true},['a','b']],[{bend:true,loop:true},['a']],
        [{},['a','b']]
      ]){
        const fixture=scene(E,metrics,opts),[a,b,,caption]=fixture;
        fixture.push(ownerLabel(E,a,'a-text','Title'),ownerLabel(E,b,'b-text','Tide'));
        // Fit to the smaller owner lengthens a wire and uses the native
        // wrapping width, so include deterministic lines with a real reflow.
        if(!opts.bend){
          caption.originalText='Bound caption with a center anchor and measured text';
          wrapLabel(E,fixture[2],caption);
        }
        const before=structuredClone(fixture),h=harness(fixture,ids),r=await h.fit();
        assert.deepEqual(r,{changed:ids.length,skipped:0,unchanged:0,reasons:{}},JSON.stringify({opts,ids}));
        assert.deepEqual(fixture,before);assert.equal(h.writes.length,1);assert.equal(h.writes[0].captureUpdate,'IMMEDIATELY');
        const after=h.all(),owner=ids.map(id=>id[0]),newer=cloned(after);
        assertProjection(E,metrics,after,fixture,opts);
        if(caption.text!==newer.get(caption.id).text)reflows++;
        for(const src of [a,b]){
          const n=newer.get(src.id),l=newer.get(src.id+'-text');
          assert.deepEqual(n.boundElements,src.boundElements);assert.equal(n.angle,src.angle);
          assert.equal(l.fontSize,20);assert.equal(l.originalText,src===a?'Title':'Tide');
          if(owner.includes(src.id)){
            equalPoint([n.x+n.width/2,n.y+n.height/2],[src.x+src.width/2,src.y+src.height/2]);
            assert.ok(n.width<src.width-10);
          }else assert.deepEqual(n,src);
        }
        const old=cloned(before),delta=H.ElementsDelta.calculate(old,newer);
        const [undo]=delta.inverse().applyTo(newer,newer,options),[redo]=delta.applyTo(structuredClone(undo),undo,options);
        for(const [snapshot,expected] of [[undo,before],[redo,after]]){
          const edge=snapshot.get('edge'),l=snapshot.get('caption');
          assert.deepEqual([edge.startBinding,edge.endBinding],[expected[2].startBinding,expected[2].endBinding]);
          assert.equal(edge.points.length,expected[2].points.length);world(edge).forEach((p,i)=>equalPoint(p,world(expected[2])[i]));
          assert.equal(l.originalText,expected[3].originalText);assert.equal(l.labelPosition,expected[3].labelPosition);
          assert.equal(l.text,expected[3].text);
          assert.deepEqual([l.width,l.height],[expected[3].width,expected[3].height]);
          // Native History can leave stored arrow-text x/y from its earlier
          // reflow pass. The real renderer, hit testing and export derive the
          // visible position from the current points and final caption box.
          const displayed=E.LinearElementEditor.getBoundTextElementPosition(edge,l,snapshot);
          equalPoint([displayed.x,displayed.y],[expected[3].x,expected[3].y]);
          for(const id of ['a','b'])assert.deepEqual(geometry(snapshot.get(id)),geometry(expected.find(e=>e.id===id)));
        }
        assert.equal((await h.fit()).unchanged,ids.length);assert.equal(h.writes.length,1,'a second Fit must make no history entry');
      }
      assert.ok(reflows>0,'fixture must exercise actual native rewrapping');
    }finally{delete globalThis.document;E.setCustomTextMetricsProvider(undefined);}
  });

test('Fit keeps protected and malformed arrows atomic with the owning shape and recomputes dependent connectors',
  {skip:hasNative?false:'Build native metric dependencies'},async()=>{
    require(metricFile);const metrics=RevFitMetrics,E=require('../editor-deps/node_modules/@excalidraw/element');
    globalThis.document=doc;E.setCustomTextMetricsProvider(env.textMetrics);
    const set=m=>Object.defineProperty(globalThis,'RevFitMetrics',{value:m,configurable:true});
    try{
      for(const [reason,damage] of [
        ['lockedConnector',([,,e])=>e.locked=true],['lockedConnector',([,,,l])=>l.locked=true],
        ['incompleteBinding',([,b])=>b.boundElements=[]],['incompleteBinding',([,,e])=>e.boundElements=[]],
        ['complexConnector',([,,e])=>e.angle=.25],['complexConnector',([,,,l])=>l.text='Mismatched caption'],
        ['complexConnector',([,,e])=>e.startBinding.mode='unexpected']
      ]){
        const f=scene(E,metrics);f.push(ownerLabel(E,f[0],'a-text'));damage(f);const h=harness(f,['a']);
        assert.deepEqual((await h.fit()).reasons,{[reason]:1});assert.equal(h.writes.length,0);assert.equal(h.all(),f);
      }
      const f=scene(E,metrics),[a,b]=f,c=el('c','rectangle',1000,126,210,100);
      const e={...structuredClone(f[2]),id:'fail',x:780,y:176,points:[[0,0],[216,0]],width:216,height:0,
        boundElements:null,startBinding:{elementId:b.id,mode:'orbit',fixedPoint:[1,.5]},
        endBinding:{elementId:c.id,mode:'orbit',fixedPoint:[0,.5]}};
      b.boundElements.push({type:'arrow',id:e.id});c.boundElements.push({type:'arrow',id:e.id});
      f.push(c,e,ownerLabel(E,a,'a-text'),ownerLabel(E,b,'b-text'),ownerLabel(E,c,'c-text'));
      // The first projection is allowed, then the second native wire reports
      // unsupported geometry. Recheck A→B against the restored B geometry.
      const snapshots=[];
      set({...metrics,moveBoundArrow(w,map,...args){
        if(w.id==='fail')throw Error('Projection failed');
        snapshots.push(map.get('b').width);return metrics.moveBoundArrow(w,map,...args);
      }});
      // A second reciprocal caption sends this wire through the native path.
      const l={...f[3],id:'failing-caption',containerId:e.id};e.boundElements=[{type:'text',id:l.id}];f.push(l);
      const h=harness(f,['a','b','c']),r=await h.fit();
      assert.deepEqual(r,{changed:1,skipped:2,unchanged:0,reasons:{complexConnector:2}});
      assert.equal(snapshots.length,2);assert.ok(snapshots[0]<b.width);assert.equal(snapshots[1],b.width);
      assert.equal(h.all().find(o=>o.id==='fail'),e);assert.equal(h.all().find(o=>o.id===l.id),l);
      assertProjection(E,metrics,h.all(),f,{});
    }finally{set(metrics);delete globalThis.document;E.setCustomTextMetricsProvider(undefined);}
  });

// Use the same ordering as the pinned WYSIWYG submit: native text update,
// scheduleCapture, observe the text editor's close, then Store.commit.
function submittedFrame(E,H,fixture,ownerId,source,{mode='after',settings={},beforeClose=()=>{},withReplayHook=false}={}){
  globalThis.cancelAnimationFrame??=clearTimeout;
  let rows=structuredClone(fixture);
  const state={selectedElementIds:{[ownerId]:true},activeTool:{type:'selection'}};
  const by=()=>index(rows),store=new H.Store({scene:{getElementsMapIncludingDeleted:by},state});
  const durable=[],writes=[],listeners=new Map(),states=new Map();
  store.onDurableIncrementEmitter.on(e=>durable.push(e.delta));
  store.scheduleAction('NEVER');store.commit(by(),state);
  const root={ownerDocument:doc,querySelector:()=>null,addEventListener(key,fn){
    if(!listeners.has(key))listeners.set(key,[]);listeners.get(key).push(fn);
  },removeEventListener(){}};
  const api={getAppState:()=>state,getSceneElements:()=>rows,getSceneElementsIncludingDeleted:()=>rows,
    getSceneElementsMapIncludingDeleted:by,getFiles:()=>({}),addFiles(){},onChange:()=>()=>{},
    onStateChange(k,f){states.set(k,f);return ()=>states.delete(k);},
    updateScene(update){writes.push(update);store.scheduleMicroAction({action:update.captureUpdate,elements:update.elements});rows=update.elements;}};
  if(withReplayHook)api.onIncrement=()=>()=>{};
  const adapter=RevEditorCore.adapter(api,root,()=>{});
  adapter.command({type:'typingFitPrefs',enabled:mode!=='manual',afterEdit:mode==='after',settings});
  const title=by().get(ownerId+'-text'),input={value:title.originalText,matches:q=>q==='textarea.excalidraw-wysiwyg'};
  state.editingTextElement=title;
  const event=()=>({isTrusted:true,target:input});
  const fire=k=>listeners.get(k)?.forEach(fn=>fn(event()));
  const previews=[];fire('focusin');
  for(const value of (Array.isArray(source)?source:[source])){
    const current=by().get(title.id);
    state.editingTextElement=current;fire('beforeinput');input.value=value;
    const nativeScene=new E.Scene(by(),{skipValidation:true});
    nativeScene.mutateElement(current,{text:value,originalText:value});
    E.redrawTextBoundingBox(current,by().get(ownerId),nativeScene,env);
    fire('input');
    if(Array.isArray(source))previews.push(structuredClone(rows));
  }
  const during=structuredClone(rows),typedWrites=writes.length;
  beforeClose(rows);const preFit=rows;
  store.scheduleCapture();state.editingTextElement=null;
  const ended=states.get('editingTextElement');
  ended(null);store.commit(by(),state);ended(null);store.commit(by(),state);
  adapter.close();
  return {during,preFit,typedWrites,writes,durable,rows,previews};
}
function replayClose(E,H,h,before,live=false){
  assert.equal(h.durable.length,1,'text and enclosing fit share the one native durable delta');
  if(live)assert.ok(h.typedWrites>=1,'live fitting must update before the native textarea closes');
  else{
    assert.equal(h.typedWrites,0,'after-edit must not write while the native textarea is active');
    assert.equal(h.writes.length,1);
  }
  assert.ok(h.writes.every(w=>w.captureUpdate==='EVENTUALLY'));
  const opt={excludedProperties:new Set(['version','versionNonce']),renderEnvironment:env},cur=cloned(h.rows);
  const d=h.durable[0].elements,[undo]=d.inverse().applyTo(cur,cur,opt),[redo]=d.applyTo(structuredClone(undo),undo,opt);
  for(const [m,f] of [[undo,before],[redo,h.rows]]){
    const edge=m.get('edge'),label=m.get('caption'),want=index(f);
    assert.deepEqual([edge.startBinding,edge.endBinding],[want.get('edge').startBinding,want.get('edge').endBinding]);
    assert.equal(edge.points.length,want.get('edge').points.length);
    world(edge).forEach((p,i)=>equalPoint(p,world(want.get('edge'))[i]));
    const pos=E.LinearElementEditor.getBoundTextElementPosition(edge,label,m),t=want.get('caption');
    equalPoint([pos.x,pos.y],[t.x,t.y]);assert.equal(label.text,t.text);assert.equal(label.originalText,t.originalText);
    for(const id of ['a','b','a-text','b-text'])if(want.has(id)){
      const now=m.get(id),old=want.get(id);
      assert.equal(now.originalText,old.originalText);
      for(const k of ['x','y','width','height'])assert.ok(Math.abs(now[k]-old[k])<.015,[id,k,now[k],old[k]]);
    }
    if(want.get('edge').customData?.revampedMindMapRouteV1)assert.ok(RevEditorOrganize.isManagedRoute(edge));
  }
}
test('native submit folds an attached caption and both tips into the text Undo/Redo, also on a large scene',
  {skip:hasNative?false:'Build the paired native editor dependencies'},()=>{
    require(metricFile);const E=require('../editor-deps/node_modules/@excalidraw/element'),H=require('../editor-deps/node_modules/@excalidraw/history');
    globalThis.document=doc;E.setCustomTextMetricsProvider(env.textMetrics);
    try{
      for(const [owner,grow,bend,large] of [['a',true,false,false],['b',false,false,false],['a',false,true,true]]){
        const f=scene(E,RevFitMetrics,{bend}),i=owner==='a'?0:1;
        if(grow)f[i]={...f[i],width:96,version:f[i].version+1};
        const box=f[i];
        Object.assign(f[2],RevFitMetrics.canonicalRoute({...f[2]},index(f)));
        wrapLabel(E,f[2],f[3]);
        const t=ownerLabel(E,box,owner+'-text','Tide');f.push(t);
        E.redrawTextBoundingBox(t,box,new E.Scene(index(f),{skipValidation:true}),env);
        if(large)for(let i=0;i<300;i++)f.push({...el('detached-'+i,'rectangle',70*i,900,40,30),index:null});
        if(large)E.syncInvalidIndices(f);
        const source=grow?'Fresh rain brings salt into the bay and the plants use each drop.':'Bay';
        const h=submittedFrame(E,H,f,owner,source),a=index(h.rows).get(owner);
        assert.equal(h.during.find(e=>e.id===owner).width,box.width);
        assert.ok(grow?a.width>box.width+15:a.width<box.width-15,[owner,grow,box.width,a.width]);
        assertProjection(E,RevFitMetrics,h.rows,h.preFit,{bend});
        if(large)assert.deepEqual(h.rows.slice(-300),f.slice(-300));
        replayClose(E,H,h,f);
      }
    }finally{delete globalThis.document;E.setCustomTextMetricsProvider(undefined);}
  });

test('native live fit moves the real caption and both bound ports while editing and shares the undo with the text',
  {skip:hasNative?false:'Build the paired native editor dependencies'},()=>{
    require(metricFile);const E=require('../editor-deps/node_modules/@excalidraw/element'),H=require('../editor-deps/node_modules/@excalidraw/history');
    globalThis.document=doc;E.setCustomTextMetricsProvider(env.textMetrics);
    try{
      for(const [id,bend,large] of [['a',false,false],['b',true,true]]){
        const f=scene(E,RevFitMetrics,{bend}),initial=index(f),owner=initial.get(id);
        const title=ownerLabel(E,owner,id+'-text','Tide');f.push(title);
        // A real native ellipse rounds its inner text area independently
        // of its outer hull. Seed the actual saved position for exact Undo.
        E.redrawTextBoundingBox(title,owner,new E.Scene(index(f),{skipValidation:true}),env);
        if(large){for(let i=0;i<300;i++)f.push(el('idle-'+i,'rectangle',60*i,900,40,30));E.syncInvalidIndices(f);}
        const text=['Across the bay a strong tide carries the boat past the rocks','Bay'];
        const h=submittedFrame(E,H,f,id,text,{mode:'live'});
        assert.ok(h.previews[0].find(e=>e.id===id).width>owner.width+20,'grow while native text is still being edited');
        assert.ok(h.previews[1].find(e=>e.id===id).width<owner.width-20,'shrink before closing the editor');
        for(const [k,rows] of h.previews.entries()){
          const m=index(rows),wire=m.get('edge'),caption=m.get('caption'),now=m.get(id);
          equalPoint([now.x+now.width/2,now.y+now.height/2],[owner.x+owner.width/2,owner.y+owner.height/2]);
          assert.equal(m.get(id+'-text').originalText,text[k]);
          assert.deepEqual([wire.startBinding,wire.endBinding,wire.boundElements],[f[2].startBinding,f[2].endBinding,f[2].boundElements]);
          assert.equal(caption.containerId,wire.id);assert.equal(caption.labelPosition,f[3].labelPosition);
          assert.equal(caption.originalText,f[3].originalText);assert.equal(caption.fontSize,f[3].fontSize);
          const route=world(RevFitMetrics.canonicalRoute(f[2],m));const shown=world(wire);
          equalPoint(shown[0],route[0]);equalPoint(shown.at(-1),route.at(-1));
          shown.slice(1,-1).forEach((p,i)=>equalPoint(p,world(f[2])[i+1]));
          const pos=E.LinearElementEditor.getBoundTextElementPosition(wire,caption,m);
          equalPoint([caption.x,caption.y],[pos.x,pos.y]);
          if(large)assert.deepEqual(rows.slice(-300),f.slice(-300));
        }
        replayClose(E,H,h,f,true);
      }
    }finally{delete globalThis.document;E.setCustomTextMetricsProvider(undefined);}
  });

test('live and after-edit preserve locked/malformed connections; off never writes geometry',
  {skip:hasNative?false:'Build the paired native editor dependencies'},()=>{
    require(metricFile);const E=require('../editor-deps/node_modules/@excalidraw/element'),H=require('../editor-deps/node_modules/@excalidraw/history');
    globalThis.document=doc;E.setCustomTextMetricsProvider(env.textMetrics);
    try{
      for(const [mode,protect] of [
        ['manual',()=>{}],...['after','live'].flatMap(mode=>[
          [mode,([,,wire])=>wire.locked=true],[mode,([,,,caption])=>caption.locked=true],
          [mode,([,target])=>target.boundElements=[]]]),
      ]){
        const f=scene(E,RevFitMetrics,{bend:true});f.push(ownerLabel(E,f[0],'a-text','Tide'));
        protect(f);const h=submittedFrame(E,H,f,'a','Bay',{mode});
        assert.equal(h.writes.length,0);assert.equal(h.durable.length,1);assert.equal(h.rows[0].width,f[0].width);
        assert.deepEqual([h.rows[2],h.rows[3]],[f[2],f[3]]);assert.equal(h.rows[4].originalText,'Bay');
      }
    }finally{delete globalThis.document;E.setCustomTextMetricsProvider(undefined);}
  });

test('organized caption securely fits before native capture, with the same clearance gate and no timeout write',
  {skip:hasNative?false:'Build the paired native editor dependencies'},()=>{
    require(metricFile);const E=require('../editor-deps/node_modules/@excalidraw/element'),H=require('../editor-deps/node_modules/@excalidraw/history');
    globalThis.document=doc;E.setCustomTextMetricsProvider(env.textMetrics);
    try{
      const f=scene(E,RevFitMetrics);
      f[0]={...f[0],x:35,y:130,width:200,height:110,version:2};
      f[1]={...f[1],x:700,y:130,width:200,height:110,type:'rectangle',version:2};
      const [a,b,e,l]=f,org=RevEditorOrganize;
      e.startBinding.fixedPoint=[1,.5];e.endBinding.fixedPoint=[0,.5];
      Object.assign(e,{x:240.5,y:185.011,width:454,height:0,points:[[0,0],[454,0]]});
      Object.assign(e,RevFitMetrics.canonicalRoute({...e},index(f)));
      e.customData=org.stampRoute(e);
      l.originalText='via the tide';wrapLabel(E,e,l);
      f.push(ownerLabel(E,a,'a-text','Tide'));
      const obstacle=el('block','rectangle',396,177,6,3);
      for(const mode of ['after','live']){
        const h=submittedFrame(E,H,f,'a','Bay',{mode});assert.ok(h.rows[0].width<f[0].width-30);replayClose(E,H,h,f,mode==='live');
        if(mode==='live'){
          assert.ok(h.during[0].width<f[0].width-30);
          assert.ok(org.isManagedRoute(h.during[2]));assert.notDeepEqual(h.during[2].points,f[2].points);
          const pos=E.LinearElementEditor.getBoundTextElementPosition(h.during[2],h.during[3],index(h.during));
          equalPoint([h.during[3].x,h.during[3].y],[pos.x,pos.y]);
          const restored=submittedFrame(E,H,f,'a',['Bay','Tide'],{mode});
          equalPoint([restored.during[0].x,restored.during[0].y],[a.x,a.y]);
          equalPoint([restored.during[0].width,restored.during[0].height],[a.width,a.height]);
          equalPoint([restored.during[3].x,restored.during[3].y],[l.x,l.y]);
          // Native captures one durable text delta; intermediate keystrokes
          // are not undo positions. Observe only the private geometry cache's
          // route-stamped entries (never element or label maps) in this test.
          const tracked=new Set,put=Map.prototype.set;
          let repeated;
          try{
            Map.prototype.set=function(k,v){
              if(typeof k==='string'&&k.startsWith('r1:')&&Array.isArray(v?.points)&&v.id===undefined)tracked.add(k);
              return put.call(this,k,v);
            };
            repeated=submittedFrame(E,H,f,'a',Array.from({length:16},(_,i)=>'a'.repeat(i+1)),{mode,withReplayHook:true});
          }finally{Map.prototype.set=put;}
          assert.ok(repeated.typedWrites>=12);assert.equal(repeated.durable.length,1);
          assert.deepEqual([...tracked].sort(),[e.customData.revampedMindMapRouteV1,repeated.rows[2].customData.revampedMindMapRouteV1].sort(),
            'only original and submitted route geometry belong in durable undo history');
        }
        const blocked=submittedFrame(E,H,[...f,obstacle],'a','Bay',{mode});
        assert.equal(blocked.durable.length,1);assert.equal(blocked.writes.length,0);
        assert.deepEqual(blocked.rows[2],f[2]);assert.deepEqual(blocked.rows[3],f[3]);
      }
      // An expired budget cannot commit a partial route/label pair.
      const cold=org.verifyRoutesNow(f,new Map(),[e.id],[e.id],performance.now()-1);
      assert.equal(cold,false);
    }finally{delete globalThis.document;E.setCustomTextMetricsProvider(undefined);}
  });
