/* Compare the same production native onChange callback under Node/V8. No DOM
 * paint, browser compositor, storage or hardware refresh timing is simulated.
 * node --expose-gc tests/benchmark-view-notify.cjs [/path/to/extension/editor-core.js] [--allocation]
 */
'use strict';
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks'),path=require('node:path');
const file=path.resolve(process.argv.slice(2).find(x=>!x.startsWith('--'))||path.join(__dirname,'../extension/editor-core.js'));require(file);
const frames=new Map();let sequence=0;
globalThis.requestAnimationFrame=f=>{frames.set(++sequence,f);return sequence;};
globalThis.cancelAnimationFrame=k=>frames.delete(k);
const flush=()=>{for(const [k,f] of frames){frames.delete(k);f(0);}};
const els=Array.from({length:2400},(_,i)=>({id:'s'+i,type:'rectangle',x:i%60*28,y:Math.floor(i/60)*25,width:20,height:17,isDeleted:false}));
const files={},state={width:1366,height:917,zoom:{value:1},scrollX:0,scrollY:0,activeTool:{type:'selection'},gridSize:null,gridStep:5,gridModeEnabled:false,viewBackgroundColor:'#ffffff',lockedMultiSelections:{},selectedElementIds:{}};
let cb,changes=0,views=0;
const native={getAppState:()=>state,getSceneElements:()=>els,getSceneElementsIncludingDeleted:()=>els,getFiles:()=>files,addFiles(){},updateScene(){},onChange(f){cb=f;return()=>{cb=null;};}};
const root={querySelector:()=>null,clientWidth:1366,clientHeight:917,getBoundingClientRect:()=>({top:0,left:0})};
const a=RevEditorCore.adapter(native,root,t=>{if(t==='view')views++;else if(t==='change')changes++;});
const counts={burst:180000,withFrame:30000};
function round(name){
  const cpu=process.cpuUsage(),t=performance.now();
  for(let i=0;i<counts[name];i++){state.scrollX=i%3000;cb(els,state,files);if(name==='withFrame')flush();}
  flush();
  const ms=performance.now()-t,used=process.cpuUsage(cpu);
  return {wallMs:Math.round(ms*100)/100,cpuMs:Math.round((used.user+used.system)/10)/100};
}
const median=vs=>[...vs].sort((a,b)=>a-b)[Math.floor(vs.length/2)];
const report={node:process.version,cpu:require('node:os').cpus()[0].model,counts,raw:{}};
async function sampleAllocations(){
  // V8's sampling profiler counts transient JS allocation, including objects
  // reclaimed by GC. This is not resident RAM or the browser's native heap.
  const {Session}=require('node:inspector/promises'),inspector=new Session;
  inspector.connect();const interval=16*1024;
  try{
    round('burst');round('burst');global.gc?.();
    const before=process.memoryUsage().heapUsed;
    await inspector.post('HeapProfiler.startSampling',{samplingInterval:interval,includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true});
    for(let i=0;i<3;i++)round('burst');
    const {profile}=await inspector.post('HeapProfiler.stopSampling');
    const sizes={};let callbackBytes=0,loopBytes=0;
    function visit(n,inside,inLoop){
      const f=n.callFrame;inside=inside||f.functionName==='callback'&&f.url.endsWith('editor-core.js');
      inLoop=inLoop||f.functionName==='round'&&f.url.endsWith('benchmark-view-notify.cjs');
      if(inLoop)loopBytes+=n.selfSize;
      if(inside&&n.selfSize){callbackBytes+=n.selfSize;sizes[f.functionName||'(anonymous)']=(sizes[f.functionName||'(anonymous)']||0)+n.selfSize;}
      for(const c of n.children||[])visit(c,inside,inLoop);
    }
    visit(profile.head,false,false);
    report.allocation={interval,callbacks:counts.burst*3,sampledBytesRootedAtLoop:loopBytes,sampledBytesRootedAtNoninlinedCallback:callbackBytes,
      estimatedBytesPerCallback:Math.round(loopBytes/(counts.burst*3)),byLeaf:sizes,
      postGCHeapBeforeBytes:before};
  }finally{inspector.disconnect();}
}
async function main(){
if(process.argv.includes('--allocation'))await sampleAllocations();
else for(const name of Object.keys(counts)){
  round(name);round(name);
  const runs=report.raw[name]=[];
  for(let i=0;i<7;i++){global.gc?.();runs.push(round(name));}
  report[name]=Object.fromEntries(['cpuMs','wallMs'].map(k=>[k,median(runs.map(r=>r[k]))]));
}
assert.equal(changes,0);if(!process.argv.includes('--allocation'))assert.ok(views>=9*counts.withFrame);
state.lockedMultiSelections.s9=true;cb(els,state,files);flush();assert.equal(changes,1);
delete state.lockedMultiSelections.s9;cb(els,state,files);flush();assert.equal(changes,2);
state.gridModeEnabled=true;cb(els,state,files);flush();assert.equal(changes,3);
a.close();
if(report.allocation){global.gc?.();report.allocation.postGCHeapAfterBytes=process.memoryUsage().heapUsed;}
console.log(JSON.stringify(report,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
