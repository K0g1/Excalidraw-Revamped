#!/usr/bin/env node
/*
 * Independent Organize challenge. No scene files, layout calls or optimizer
 * feedback in generation. A witness proves feasibility; matching its pixels
 * is NOT an objective. Labels and scrambles of one graph are paired controls.
 *
 * node tests/training/challenge.cjs --target-only
 * node tests/training/challenge.cjs --engine=./candidate.js --baseline=./old.js
 * JSON only on stdout. Supply trusted local CommonJS modules, not URLs.
 */
'use strict';
const path=require('node:path');
const {createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {ALL_SCRAMBLES,ray,scrambleControl}=require('../fixtures/organize-corpus.cjs');
const {evaluate}=require('../fixtures/organize-measures.cjs');
const {topology}=require('../benchmark-organize.cjs');
const families=['stitch','iris'];
const range=n=>Array.from({length:n},(_,i)=>i);
function random(key) {
  let state=1+createHash('sha256').update(key).digest().readUInt32LE()%2147483646;
  return ()=>((state=48271*state%2147483647)-1)/2147483646;
}
function shuffle(items,r) {
  const a=items.slice();
  for(let i=a.length-1;i>0;i--) {
    const j=Math.floor(r()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

// Recursive guillotine cuts alternate axes. The root owns the empty strip
// between children, whose roots line up with it. Stitch facing boundaries
// through this strip away from the root, and shortcut some terminal corners.
// Each straight shortcut stays inside one empty unit quadrant.
function stitch(n,r) {
  const points=[],links=[],density=.12+.74*r();
  function cut(count,axis,approach=0) {
    const root=points.length,across=1-axis,face=new Map();
    points.push([0,0]);
    if(count===1) return;
    const left=Math.round((count-1)*(.29+.42*r()));
    for(const [side,k] of [[-1,left],[1,count-1-left]]) {
      if(!k) continue;
      const first=points.length;
      cut(k,across,-side);
      links.push([root,first]);
      const cells=range(k).map(i=>first+i);
      const shift=1-Math.min(...cells.map(i=>side*points[i][axis]));
      for(const i of cells) {
        const p=points[i];
        p[axis]+=side*shift;
        if(p[axis]!==side || p[across]===0) continue;
        if(k<=3 && r()<density) links.push([root,i]);
        // The incoming stem owns the half-strip on the parent's side.
        if(Math.sign(p[across])===approach) continue;
        if(side<0) face.set(p[across],i);
        else if(face.has(p[across]) && r()<density) links.push([face.get(p[across]),i]);
      }
    }
  }
  cut(n,Number(r()<.5));
  return {points,links};
}

// Grow a tree of rooms from a random exposed doorway. A room has a polygonal
// sequence of 4..8 boundary notes and one hub. Its rim may be open, and a
// random subset links inward. The first closed rim has at least three spokes.
// Centres are three lattice steps apart; only facing doors bridge rooms.
function iris(n,r) {
  const points=[],links=[],taken=new Set(),frontier=[],density=.14+.77*r();
  const dirs=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
  let room={x:0,y:0};
  while(points.length<n) {
    const {x,y,from,entry}=room, hub=points.length, left=n-hub;
    taken.add([x,y].join());
    // Reserve at least five vertices for the last room.
    const count=left<=9 ? left : 5+Math.floor(r()*Math.min(5,left-9));
    const corners=shuffle([1,3,5,7],r).slice(0,count-5);
    points.push([x,y]);
    const rim=[];
    for(const [i,[dx,dy]] of dirs.entries()) {
      if(i%2 && !corners.includes(i)) continue;
      const v=points.length;
      points.push([x+dx,y+dy]);
      rim.push(v);
      if(i===entry) links.push([from,v]);
      if(!(i%2)) frontier.push({x:x+3*dx,y:y+3*dy,from:v,entry:(i+4)%8});
    }
    const start=Math.floor(r()*rim.length);
    for(let j=0;j<rim.length;j++) {
      if(!hub || j!==start || r()<density) links.push([rim[j],rim[(j+1)%rim.length]]);
    }
    shuffle(rim,r).forEach((v,i)=>{
      if(i<(!hub?3:1) || r()<density) links.push([hub,v]);
    });
    if(points.length<n) do {
      const i=Math.floor(r()*frontier.length);
      room=frontier[i]; frontier[i]=frontier.at(-1); frontier.pop();
    } while(taken.has([room.x,room.y].join()));
  }
  return {points,links};
}

function make({family,size,seed,labels=false,scramble='scatter'}) {
  if(!families.includes(family)||!Number.isInteger(size)||size<8||size>1140||
    !Number.isSafeInteger(seed)||typeof labels!=='boolean') throw Error('Invalid challenge specification');
  const key=['challenge',family,size,seed].join('/'), r=random(key);
  const {points,links}=(family==='stitch'?stitch:iris)(size,r);
  const style=random(key+'/style'),order=random(key+'/order');
  const degree=Array(size).fill(0);
  for(const [a,b] of links) {degree[a]++; degree[b]++;}
  const hub=degree.indexOf(Math.max(...degree));
  // Conservative envelopes: at most 252 x 158 per card and 86 x 32 per
  // caption. Unit edges and diagonals leave room even for the largest pair.
  const dx=432+Math.floor(86*style()),dy=298+Math.floor(63*style());
  const ids=shuffle(range(size),order),eids=shuffle(range(links.length),order);
  const nodes=points.map(([u,v],i)=>{
    const core=i===hub || degree[i]>=4 || style()<.14;
    const fontSize=Math.floor(i===hub ? 48+8*style() : core ? 29+12*style() : 15+10*style());
    const type=fontSize>41 ? 'rectangle' : style()<.19 ? 'ellipse' : style()<.16 ? 'diamond' : 'rectangle';
    const width=Math.round(Math.max(fontSize*(type==='diamond'?5.6:4),91+160*style()));
    const height=Math.round(Math.max(fontSize*(type==='diamond'?3.3:2.25),52+105*style()));
    const tag=ids[i].toString(36).padStart(2,'0');
    return {id:'n'+tag,label:'P'+tag.toUpperCase(),type,fontSize,width,height,
      x:u*dx-width/2,y:v*dy-height/2,strokeWidth:core ? 4 : style()<.18 ? 1 : 2};
  });
  const edges=[],routes=[];
  for(const [i,pair] of links.entries()) {
    const [a,b]=style()<.3 ? pair.slice().reverse() : pair;
    const id='e'+eids[i].toString(36);
    const main=Math.min(nodes[a].fontSize,nodes[b].fontSize)>=29;
    const strokeWidth=style()<(main ? .8 : .1) ? 4 : style()<.22 ? 1 : 2;
    edges.push({id,source:nodes[a].id,target:nodes[b].id,strokeWidth});
    routes.push({id,points:ray(nodes[a],nodes[b])});
  }
  if(labels) {
    const caption=random(key+'/captions'),words=['via','needs','joins','uses','for','to','sets'];
    const count=Math.max(1,Math.round(edges.length*.25));
    for(const edge of shuffle(edges,caption).slice(0,count)) {
      const word=words[Math.floor(caption()*words.length)];
      Object.assign(edge,{caption:word,label:{width:26+12*word.length,height:32},startGap:4,endGap:4});
    }
  }
  const positions=nodes.map(({id,x,y,width,height})=>({id,x,y,width,height}));
  const base={key,nodes:shuffle(nodes,order),edges:shuffle(edges,order),
    target:{ok:true,positions:shuffle(positions,order),routes:shuffle(routes,order)}};
  return scrambleControl(base,{family,seed,scale:1,labels},scramble);
}

// Freeze the schedule separately from generator code. The largest boards
// are scale probes, not another sample of ordinary editing workloads.
const schedule=[
  {sizes:[64,101,138],seeds:[1907,6823,9137],scrambles:['scatter','pile','branches','clean']},
  {sizes:[1140],seeds:[4217],scrambles:['scatter']},
];
function* specs(batches=schedule) {
  for(const batch of batches) for(const family of families) for(const size of batch.sizes)
    for(const seed of batch.seeds) for(const labels of [false,true]) for(const scramble of batch.scrambles)
      yield {family,size,seed,labels,scramble};
}
function validWitness(m) {
  return m.safe && !m.crossings && !m.incidentCrossings && !m.contacts && !m.sharedLength && !m.closeTraces;
}
function inspect(input,result) {
  const m=evaluate(input,result);
  if(!m.ok) {
    // Do not publish an exception, file path or stack supplied by a module.
    const reason=typeof m.reason==='string' && /^[a-z][a-z0-9-]{0,50}$/.test(m.reason) ? m.reason : 'refused';
    return {ok:false,safe:false,reason};
  }
  const out=new Map(result.positions.map(p=>[p.id,p]));
  const retainedNodes=input.nodes.filter(n=>{
    const p=out.get(n.id);
    return Math.hypot(n.x-p.x,n.y-p.y)<=1e-5;
  }).length;
  return {...m,retainedNodes,retainedPct:100*retainedNodes/m.nodes,movedNodes:m.nodes-retainedNodes};
}
function run(input,engine) {
  const copy=structuredClone(input),start=performance.now();
  let ms;
  try {
    const result=engine(copy);
    ms=performance.now()-start;
    if(JSON.stringify(input)!==JSON.stringify(copy)) return {ok:false,safe:false,reason:'input-mutated',ms};
    return {...inspect(input,result),ms};
  } catch {
    return {ok:false,safe:false,reason:'exception',ms:ms??performance.now()-start};
  }
}
const measures=['crossings','incidentCrossings','contacts','sharedLength','closeTraces',
  'wire','meanLength','weightedMean','bends','bentRoutes','straightPct','retainedNodes',
  'retainedPct','areaFactor','cohesionPct','nearestMedian','crampedPct'];
const mean=a=>a.length ? a.reduce((s,x)=>s+x,0)/a.length : null;
const fields=(keys,fn)=>Object.fromEntries(keys.map(k=>[k,fn(k)]));
function summary(rows) {
  const safe=rows.filter(m=>m.safe), times=rows.map(m=>m.ms).filter(Number.isFinite).sort((a,b)=>a-b);
  const at=q=>times[Math.ceil(q*times.length)-1]??null;
  const sum=(key,items=safe)=>items.reduce((s,x)=>s+(x[key]||0),0);
  return {total:rows.length,safe:safe.length,refused:rows.filter(m=>!m.ok).length,
    unsafe:rows.filter(m=>m.ok&&!m.safe).length,allRetained:safe.filter(m=>m.movedNodes===0).length,
    violations:fields(['nodeOverlaps','obstacleOverlaps','portErrors','bodyHits','ownBodyHits','inkHits',
      'labelBoxHits','labelLineHits','labelLabelHits'],k=>sum(k,rows)),
    safeCounts:fields(['nodes','edges','labels','crossings','incidentCrossings','bends','bentRoutes',
      'retainedNodes','movedNodes'],k=>sum(k)),
    safeMeans:fields(measures,k=>mean(safe.map(x=>x[k]).filter(Number.isFinite))),
    ms:{p50:at(.5),p95:at(.95),max:at(1)}};
}
// Safety includes every eligible pair. Geometry is only compared on the
// intersection of safe outputs. Never credit a refusal as zero crossings.
function compare(rows) {
  const pairs=rows.filter(r=>r.baseline),matched=pairs.filter(r=>r.actual.safe && r.baseline.safe);
  const count=(a,b)=>pairs.filter(r=>r.actual.safe===a && r.baseline.safe===b).length;
  return {pairs:pairs.length,safePairs:matched.length,actualOnlySafe:count(true,false),
    baselineOnlySafe:count(false,true),neitherSafe:count(false,false),
    deltaActualMinusBaseline:fields(measures,k=>{
      const subset=matched.filter(r=>Number.isFinite(r.actual[k]) && Number.isFinite(r.baseline[k]));
      const changes=subset.map(r=>r.actual[k]-r.baseline[k]);
      const lower=changes.filter(x=>x< -1e-5).length,higher=changes.filter(x=>x>1e-5).length;
      return {pairs:subset.length,lower,higher,equal:subset.length-lower-higher,
        actualMean:mean(subset.map(r=>r.actual[k])),baselineMean:mean(subset.map(r=>r.baseline[k])),
        meanChange:mean(changes)};
    })};
}
// Same solver, same node coordinates, same bindings. Only captions change.
function labelEffect(rows) {
  const key=r=>[r.family,r.size,r.seed,r.scramble].join('/');
  const plain=new Map(rows.filter(r=>!r.labels).map(r=>[key(r),r.actual]));
  const pairs=rows.filter(r=>r.labels && plain.has(key(r)))
    .map(r=>({actual:r.actual,baseline:plain.get(key(r))}));
  if(!pairs.length) return;
  const c=compare(pairs);
  return {pairs:c.pairs,safePairs:c.safePairs,labelledOnlySafe:c.actualOnlySafe,
    unlabelledOnlySafe:c.baselineOnlySafe,neitherSafe:c.neitherSafe,
    deltaLabelledMinusUnlabelled:fields(measures,k=>{
      const {actualMean,baselineMean,...other}=c.deltaActualMinusBaseline[k];
      return {...other,labelledMean:actualMean,unlabelledMean:baselineMean};
    })};
}
function benchmark({engine,baseline,batches=schedule}={}) {
  if(baseline&&!engine) throw Error('A baseline needs an engine');
  const records=[],graphs=new Set(),signatures=new Set(),failures=[],baselineFailures=[];
  for(const spec of specs(batches)) {
    const {id,family,size,seed,scramble,input,target}=make(spec);
    const key=[family,size,seed].join('/');
    if(!graphs.has(key)) {graphs.add(key); signatures.add(topology(input));}
    const row={id,family,size,seed,scramble,labels:input.edges.filter(e=>e.label).length,
      target:inspect(input,target)};
    if(engine) row.actual=run(input,engine);
    if(baseline) {
      if(size>150 || row.labels) row.baselineSkipped=size>150 ? 'size-limit' : 'labelled';
      else {
        row.baseline=run(input,baseline);
        if(!row.baseline.safe) baselineFailures.push(id);
        row.deltaActualMinusBaseline=row.actual.safe && row.baseline.safe ?
          fields(measures,k=>Number.isFinite(row.actual[k]) && Number.isFinite(row.baseline[k]) ?
            row.actual[k]-row.baseline[k] : null) : null;
      }
    }
    if(!validWitness(row.target) || (engine&&!row.actual.safe)) failures.push(id);
    records.push(row);
  }
  const versions=['target'];
  if(engine) versions.push('actual');
  if(baseline) versions.push('baseline');
  const summarize=rows=>fields(versions,k=>summary(rows.map(r=>r[k]).filter(Boolean)));
  const group=key=>fields([...new Set(records.map(key))],v=>{
    const rows=records.filter(r=>key(r)===v);
    return {...summarize(rows),paired:baseline?compare(rows):undefined,labelEffect:engine?labelEffect(rows):undefined};
  });
  return {schema:1,node:process.version,batches,
    coverage:{graphs:graphs.size,topologyLowerBound:signatures.size,pairs:records.length,
      baselineEligible:records.filter(r=>!r.labels && r.size<=150).length},
    summary:summarize(records),paired:baseline?compare(records):undefined,
    labelEffect:engine?labelEffect(records):undefined,
    groups:group(r=>r.family),byLabels:group(r=>r.labels?'labelled':'unlabelled'),
    byScramble:group(r=>r.scramble),bySize:group(r=>r.size),
    failures,baselineFailures,records};
}

const help=`Usage: node tests/training/challenge.cjs --target-only
       node tests/training/challenge.cjs --engine=FILE [--baseline=FILE]
Optional custom schedule (replaces the frozen schedule, always both families):
  --sizes=101,138       8..1140
  --seeds=1907,6823     integers
  --scrambles=scatter   ${ALL_SCRAMBLES.join(', ')}

Targets and candidates are checked independently. Safety does not mean
crossing-free. Baseline is only called for unlabelled boards <=150 nodes.
Times exclude measurements. Exit 1: target or candidate failed. Exit 2: bad
invocation. Failures of the comparison baseline are reported separately.
`;
function parse(argv) {
  const opts={};
  for(const arg of argv) {
    const match=/^--(engine|baseline|seeds|sizes|scrambles)=(.+)$/.exec(arg);
    if(arg==='--target-only' && !opts.targets) opts.targets=true;
    else if(match && !Object.hasOwn(opts,match[1])) opts[match[1]]=match[2];
    else throw Error('Invalid or duplicate option');
  }
  if(opts.targets ? opts.engine||opts.baseline : !opts.engine) throw Error('Choose --target-only or --engine=FILE');
  if(opts.seeds||opts.sizes||opts.scrambles) {
    const list=s=>[...new Set(s.split(','))];
    function nums(s) {
      if(!/^-?\d+(,-?\d+)*$/.test(s)) throw Error('Expected integer list');
      return [...new Set(list(s).map(Number))];
    }
    const sizes=nums(opts.sizes||'101'),seeds=nums(opts.seeds||'1907'),scrambles=list(opts.scrambles||'scatter');
    if(!sizes.every(s=>s>=8&&s<=1140)||!seeds.every(Number.isSafeInteger)||
      !scrambles.every(s=>ALL_SCRAMBLES.includes(s))) throw Error('Invalid custom schedule');
    opts.batches=[{sizes,seeds,scrambles}];
  }
  return opts;
}
function load(file) {
  if(!file) return;
  const mod=require(path.resolve(file)),fn=typeof mod==='function' ? mod : mod.layoutMindmap;
  if(typeof fn!=='function') throw Error('Expected layoutMindmap');
  return fn;
}
if(require.main===module) {
  if(process.argv.includes('--help')) process.stdout.write(help);
  else try {
    const opts=parse(process.argv.slice(2));
    const report=benchmark({engine:load(opts.engine),baseline:load(opts.baseline),batches:opts.batches});
    process.stdout.write(JSON.stringify(report)+'\n');
    if(report.failures.length) process.exitCode=1;
  } catch {
    console.error('Check arguments and module exports. See --help.');
    process.exitCode=2;
  }
}
module.exports={make,benchmark,parse,validWitness,compare,labelEffect};
