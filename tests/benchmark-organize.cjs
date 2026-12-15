#!/usr/bin/env node
/* A development benchmark for the pure Organize API, not a renderer or CI
 * timing gate. This deliberately has no global "quality" score. Compare safe
 * cases head-to-head, and always report refusals and geometric failures too.
 *
 * node tests/benchmark-organize.cjs --help
 * node tests/benchmark-organize.cjs --baseline=../old/extension/organize-layout.js
 * node tests/benchmark-organize.cjs --target-only --seeds=1..50 --scrambles=all
 * node tests/benchmark-organize.cjs --split=holdout --seeds=101..103 --json=out.json
 */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {createHash}=require('node:crypto');
const {TRAIN,HOLDOUT,STRESS,VARIED,SHOWCASE,SPLITS,ALL_SCRAMBLES,cases,evaluate}=require('./fixtures/organize-corpus.cjs');
const help=`Usage: node tests/benchmark-organize.cjs [options]
  --engine=PATH          layoutMindmap module (default: extension/organize-layout.js)
  --baseline=PATH        optional other version for paired comparisons
  --split=train          train | holdout | stress | varied | showcase | all
  --families=LIST        comma-separated subset within the selected split
      train: ${TRAIN.join(', ')}
      holdout: ${HOLDOUT.join(', ')}
      stress: ${STRESS.join(', ')}
      varied: ${VARIED.join(', ')}
      showcase: ${SHOWCASE.join(', ')} (fixed sizes)
  --sizes=36,108         number of boxes, 2..1536 (holdout: at least 6)
  --seeds=1              integer, comma-separated list, or inclusive 1..20
  --scrambles=scatter    ${ALL_SCRAMBLES.join(', ')} | all
  --labels=false         false | true (~25%) | fraction (e.g. .03) | both
  --scale=1              multiply all dimensions, .25..4
  --target-only          validate procedural targets without loading an engine
  --json[=PATH]          full measurements as JSON to stdout or a file

Run holdouts only after tuning. Scrambles of one topology are paired
stress tests, not independent graphs. Labels measure default unrounded
geometry, not native renderer safety. Wall times exclude verification.
Exit code 1 indicates an unsuccessful or unsafe candidate or target.
`;
function args(argv) {
  const options={};
  const flags=['target-only','help','json'];
  const keys=['engine','baseline','split','families','sizes','seeds','scrambles','labels','scale','json'];
  for(const arg of argv) {
    const [,key,value]=/^--([a-z-]+)(?:=(.+))?$/.exec(arg)||[];
    if(value===undefined ? !flags.includes(key) : !keys.includes(key)) throw Error('Invalid argument: '+arg);
    options[key]=value??true;
  }
  if(options.help) return options;
  const {split='train',families,seeds='1',sizes='36,108',scrambles='scatter',labels='false',scale='1'}=options;
  if(!Object.hasOwn(SPLITS,split)) throw Error('Unknown split: '+split);
  const list=s=>s.split(',').map(x=>x.trim());
  const nums=s=>list(s).map(x=>{
    if(!/^-?\d+$/.test(x)||!Number.isSafeInteger(Number(x))) throw Error('Expected integer: '+x);
    return Number(x);
  });
  let batch;
  if(seeds.includes('..')) {
    const [a,b,...tail]=nums(seeds.replaceAll('..',','));
    if(b<a || b-a>10000 || tail.length) throw Error('Expected an ascending interval of up to 10001 seeds');
    batch=Array.from({length:b-a+1},(_,i)=>a+i);
  } else batch=nums(seeds);
  const selected=families ? list(families) : SPLITS[split];
  if(selected.some(f=>!SPLITS[split].includes(f))) throw Error('Family not in '+split+' split');
  const flagsByName={false:false,true:true,both:[false,true]};
  if(options['target-only'] && (options.engine||options.baseline)) throw Error('No engine with --target-only');
  return {...options,batch:{split,families:selected,sizes:nums(sizes),seeds:batch,scale:Number(scale),
    scrambles:scrambles==='all'? ALL_SCRAMBLES : list(scrambles),
    labels:Object.hasOwn(flagsByName,labels) ? flagsByName[labels] : Number(labels)}};
}
function load(file) {
  const implementation=require(path.resolve(file));
  const run=typeof implementation==='function' ? implementation : implementation.layoutMindmap;
  if(typeof run!=='function') throw Error('Expected layoutMindmap in '+file);
  return run;
}
function measure(input,run) {
  const copy=structuredClone(input);
  const t=performance.now();
  let result;
  try {result=run(copy);}
  catch(err) {return {ok:false,safe:false,reason:'exception: '+err.message,ms:performance.now()-t};}
  const ms=performance.now()-t;
  if(JSON.stringify(input)!==JSON.stringify(copy)) return {ok:false,safe:false,reason:'input-mutated',ms};
  const m=evaluate(input,result);
  if(m.ok) {
    const after=new Map(result.positions.map(n=>[n.id,n]));
    m.movedNodes=input.nodes.filter(n=>{
      const q=after.get(n.id);
      return Math.hypot(q.x-n.x,q.y-n.y)>1e-5;
    }).length;
  }
  return {...m,ms};
}
const round=x=>Number(x.toFixed(3));
const mean=a=>a.length ? round(a.reduce((u,v)=>u+v,0)/a.length) : null;
const fields=['crossings','incidentCrossings','contacts','sharedLength','closeTraces',
  'bends','bentRoutes','straightPct','horizontalPct','verticalPct','diagonalPct',
  'meanLength','weightedMean','headlineMean','secondaryMean','heavyMean',
  'gapP20','gapMedian','nearestMedian','crampedPct','areaFactor','occupancyPct','aspect','cohesionPct',
  'hubSpan','hubStraightPct','movedNodes'];
function summary(observations) {
  const safe=observations.filter(x=>x.safe);
  const times=observations.map(x=>x.ms).filter(Number.isFinite).sort((a,b)=>a-b);
  const pct=p=>times.length ? round(times[Math.ceil(p*times.length)-1]) : null;
  const safeMeans={};
  for(const key of fields) safeMeans[key]=mean(safe.map(x=>x[key]).filter(Number.isFinite));
  const sum=key=>safe.reduce((t,x)=>t+x[key],0);
  const violations={};
  for(const key of ['nodeOverlaps','obstacleOverlaps','portErrors','bodyHits','ownBodyHits',
    'inkHits','labelBoxHits','labelLineHits','labelLabelHits']) {
    violations[key]=observations.reduce((t,x)=>t+(x[key]||0),0);
  }
  return {total:observations.length,refused:observations.filter(x=>!x.ok).length,
    unsafe:observations.filter(x=>x.ok&&!x.safe).length,safe:safe.length,violations,
    safeCounts:{edges:sum('edges'),crossings:sum('crossings'),bends:sum('bends'),bentRoutes:sum('bentRoutes')},
    safeMeans,ms:{p50:pct(.5),p95:pct(.95),max:pct(1)}};
}
function compare(records) {
  const matched=records.filter(r=>r.actual.safe && r.baseline.safe);
  const deltas={};
  for(const key of fields) {
    const changes=matched.filter(r=>[r.actual[key],r.baseline[key]].every(Number.isFinite))
      .map(r=>r.actual[key]-r.baseline[key]);
    deltas[key]={pairs:changes.length,lower:changes.filter(x=>x<-.00001).length,
      higher:changes.filter(x=>x>.00001).length,meanChange:mean(changes)};
  }
  return {safePairs:matched.length,deltaActualMinusBaseline:deltas};
}
// Do not count more scrambles, captions, renamed nodes or new box dimensions
// as evidence of more graph structures. Different refinement traces certify
// different undirected topologies. Matching traces need not prove equality.
function topology(input,allowSeparate=false) {
  const index=new Map(input.nodes.map((n,i)=>[n.id,i]));
  const adj=input.nodes.map(()=>[]);
  for(const {source:a,target:b} of input.edges) {
    adj[index.get(a)].push(index.get(b));
    adj[index.get(b)].push(index.get(a));
  }
  const seen=new Set([0]);
  for(const i of seen) for(const j of adj[i]) seen.add(j);
  if(!allowSeparate && seen.size!==adj.length) throw Error('Disconnected target');
  let colors=adj.map(a=>a.length);
  const trace=[];
  for(let step=0;step<4;step++) {
    const keys=adj.map((a,i)=>[colors[i],...a.map(j=>colors[j]).sort((x,y)=>x-y)].join('/'));
    const sorted=keys.slice().sort();
    const ids=new Map(sorted.map((v,i)=>[v,i]));
    colors=keys.map(v=>ids.get(v));
    trace.push(sorted);
  }
  return createHash('sha256').update(JSON.stringify(trace)).digest('hex');
}
function benchmark(options) {
  const run=options['target-only'] ? null : load(options.engine||path.join(__dirname,'../extension/organize-layout.js'));
  const baseline=options.baseline && load(options.baseline);
  const records=[], topologies=new Set(), graphs=new Set();
  let previous, target;
  for(const c of cases(options.batch)) {
    const {id,family,size,seed,scramble,input}=c;
    const graph=[family,size,seed].join('/');
    if(!graphs.has(graph)) {graphs.add(graph);topologies.add(topology(input,family==='islets'));}
    const key=id.slice(0,id.lastIndexOf('/'));
    if(key!==previous) {target=evaluate(input,c.target);previous=key;}
    const record={id,family,size,seed,scramble,labels:target.labels,target};
    if(run) record.actual=measure(input,run);
    if(baseline) record.baseline=measure(input,baseline);
    records.push(record);
  }
  const versions=['target'];
  if(run) versions.push('actual');
  if(baseline) versions.push('baseline');
  const summaries=rows=>Object.fromEntries(versions.map(k=>[k,summary(rows.map(r=>r[k]))]));
  const groups={};
  for(const family of options.batch.families) groups[family]=summaries(records.filter(r=>r.family===family));
  const failures=records.filter(r=>!r.target.safe||r.target.crossings||r.target.incidentCrossings||
    r.target.contacts||r.target.sharedLength||r.actual&&!r.actual.safe).map(r=>r.id);
  const coverage={graphs:graphs.size,topologyLowerBound:topologies.size,pairs:records.length};
  return {schema:1,node:process.version,options:options.batch,coverage,summary:summaries(records),
    groups,paired:baseline?compare(records):undefined,failures,records};
}
function main() {
  const options=args(process.argv.slice(2));
  if(options.help) return process.stdout.write(help);
  const report=benchmark(options);
  if(options.json===true) process.stdout.write(JSON.stringify(report)+'\n');
  else {
    if(options.json) fs.writeFileSync(options.json,JSON.stringify(report,null,2)+'\n');
    console.log('coverage',JSON.stringify(report.coverage));
    for(const [name,s] of Object.entries(report.summary)) console.log(name,JSON.stringify(s));
    if(report.paired) console.log('matched',JSON.stringify(report.paired));
    if(report.failures.length) console.error('Failed controls:',report.failures.slice(0,10).join(', '));
  }
  if(report.failures.length) process.exitCode=1;
}
if(require.main===module) {
  try {main();}
  catch(err) {console.error(err.message);process.exitCode=2;}
}
module.exports={topology};
