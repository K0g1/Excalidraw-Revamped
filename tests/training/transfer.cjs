#!/usr/bin/env node
/*
 * Organize transfer controls, version 1. Synthetic only. No training, scene
 * reads, solver calls or pass-rate feedback in generation. A witness proves
 * feasibility; it isn't a pixel target. One graph contributes two cases.
 *
 * node tests/training/transfer.cjs --target-only
 * node tests/training/transfer.cjs --fixtures > transfer.ndjson
 * node tests/training/transfer.cjs --engine=extension/organize-layout.js --baseline=old.js
 *
 * All geometry is in scene units. Figure-sized rectangles stand in for
 * thumbnails. Native text fit, curves, arrowheads and editing are out of scope.
 */
'use strict';
const path=require('node:path');
const {createHash}=require('node:crypto');
const range=n=>Array.from({length:n},(_,i)=>i);
const int=(r,n)=>Math.floor(r()*n);
const choose=(r,a)=>a[int(r,a.length)];
function random(key) {
  let x=createHash('sha256').update(key).digest().readUInt32LE()||1;
  return ()=>{x^=x<<13; x^=x>>>17; x^=x<<5; return (x>>>0)/4294967296;};
}
function shuffle(a,r) {
  a=a.slice();
  for(let i=a.length-1;i>0;i--) {
    const j=int(r,i+1);
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
const schedule=[
  [2,'pile'],[5,'scatter'],[9,'clean'],[17,'perturb'],[21,'branches'],[29,'permute'],
  [37,'squash'],[52,'pile'],[68,'clean'],[79,'scatter'],[95,'branches'],[114,'scatter'],
  [132,'perturb'],[149,'clean'],[350,'permute'],[1140,'scatter']
];

// A single index opens onto two uneven banks of topic headings. Bank
// headings, not just terminal notes, can refer to their neighbours. A topic
// expands into its own ragged rows, with optional comparisons between rows.
function index({n,r,add,link}) {
  const root=add(0,0,-1,'title');
  const k=Math.min(n-1,20,Math.round(1.55*Math.sqrt(n)));
  const counts=Array(k).fill(1);
  for(let i=1+k;i<n;i++) counts[int(r,k)]++;
  for(const side of [-1,1]) {
    const bank=range(k).filter(i=>i%2===Number(side>0));
    let y=0,previous;
    const bands=bank.map(group=>{
      const count=counts[group]-1, rows=Array(Math.min(count,2+int(r,4))).fill(1);
      for(let i=rows.length;i<count;i++) rows[int(r,rows.length)]++;
      const height=320*Math.max(1,rows.length)+230+int(r,210);
      y+=height;
      return {group,rows,mid:y-height/2};
    });
    const axis=side*Math.max(780,Math.ceil(y*.23));
    for(const {group,rows,mid} of bands) {
      const head=add(axis,mid-y/2,group,'heading');
      link(root,head);
      if(previous!==undefined && (group<4 || r()<.57)) link(previous,head,{priority:true});
      previous=head;
      let last=[];
      rows.forEach((length,i)=>{
        const row=[];
        for(let j=0;j<length;j++) {
          const v=add(axis+side*(800+410*j),mid-y/2+(i-(rows.length-1)/2)*320,group);
          link(j?row.at(-1):head,v);
          if(j<last.length && r()<(j ? .16 : .42)) link(last[j],v);
          row.push(v);
        }
        last=row;
      });
    }
  }
}

// Reading order folds between panels. Nested references occupy outside
// gutters like pen brackets in a margin. A containing bracket is always
// farther out than any bracket it encloses. The two sides are independent.
function margins({n,r,add,link}) {
  let start=0,x=0,y=0,flow=1;
  while(start<n) {
    let count=Math.min(n-start,22+int(r,17));
    if(n-start-count<8) count=n-start;
    const arcs=[],used=new Set();
    function nest(lo,hi,side,outer=false) {
      if(hi-lo<2) return 0;
      if(!outer && hi-lo>7 && r()<.47) {
        const cut=lo+3+int(r,hi-lo-5);
        return Math.max(nest(lo,cut,side),nest(cut+1,hi,side));
      }
      if(!outer) {lo+=int(r,2);hi-=int(r,2);}
      if(used.has(lo+':'+hi)) lo++;
      if(hi-lo<2) return 0;
      used.add(lo+':'+hi);
      const level=1+nest(lo+1,hi-1,side);
      arcs.push([lo,hi,side*level]);
      return level;
    }
    const left=nest(1,count-2,-1,true),right=nest(1,count-2,1,true);
    x+=870+360*left;
    let indent=0;
    for(let i=0;i<count;i++) {
      if(i) y+=flow*(286+int(r,132));
      indent=Math.max(0,Math.min(4,indent+int(r,3)-1));
      const id=add(x+(indent-2)*51,y,start,!i?'title':i===count-1||r()<.16?'heading':'note');
      if(id) link(id-1,id,{priority:!i});
    }
    for(const [a,b,lane] of arcs)
      link(start+a,start+b,{gutter:x+Math.sign(lane)*324+lane*360,priority:b-a>=5});
    x+=350+360*right;
    flow=-flow;
    start+=count;
  }
}

// Comparison panels have two anchors and a stack of independent examples.
// Paths fan out and reconverge; vertical links compare matching stages. A
// folded walk between panels leaves the two anchor faces unobstructed.
function gallery({n,r,add,link}) {
  const across=Math.max(2,Math.round(Math.sqrt(n/17)));
  let x=0,y=0,flow=1,left=n;
  for(let group=0;left;group++) {
    if(group && group%across===0) {flow=-flow;y+=3150+int(r,380);}
    else if(group) x+=flow*(860+int(r,240));
    const choices=[];
    for(let k=3;k<=7;k++) for(let m=1;m<=3;m++) {
      const rem=left-(2+k*m);
      if(!rem||rem>=5) choices.push([k,m]);
    }
    const [rows,cols]=left<=9?[left-2,1]:choose(r,choices);
    const reach=700+rows*140,pitch=320+int(r,38);
    const a=add(x,y,group,'title');
    if(a) link(a-1,a,{priority:true});
    let last=[];
    const ends=[];
    for(let i=0;i<rows;i++) {
      const row=[];
      for(let j=0;j<cols;j++) {
        const kind=!j&&(cols>1||r()<.66)?'figure':j===cols-1?'marker':'note';
        const v=add(x+flow*(reach+490*j),y+(i-(rows-1)/2)*pitch,group,kind);
        link(j?row.at(-1):a,v);
        if(i && (i===1&&!j||r()<.33)) link(last[j],v);
        row.push(v);
      }
      ends.push(row.at(-1));
      last=row;
    }
    x+=flow*(2*reach+(cols-1)*490);
    const b=add(x,y,group,'heading');
    if(!rows) link(a,b);
    for(const end of ends) link(end,b);
    left-=2+rows*cols;
  }
}
const families={index,margins,gallery};

function card(kind,r) {
  const primary=kind==='title'||kind==='heading';
  const fontSize=kind==='title'?45+int(r,15):primary?32+int(r,11):15+int(r,11);
  const type=kind==='marker'?'ellipse':kind==='figure'||kind==='title'?'rectangle':
    choose(r,['rectangle','rectangle','rectangle','ellipse','diamond']);
  const width=kind==='figure'?264+int(r,112):
    Math.max((type==='diamond'?6:4)*fontSize,106+int(r,122));
  const height=kind==='figure'?130+int(r,68):
    Math.max((type==='diamond'?4:2.5)*fontSize,57+int(r,70));
  const strokeWidth=r()<(primary ? .76 : .11)?4:r()<.24?1:2;
  return {width,height,type,fontSize,strokeWidth};
}
function bracket(a,b,x) {
  const face=n=>[n.x+(n.x<x?n.width:0),n.y+n.height/2];
  return [face(a),[x,face(a)[1]],[x,face(b)[1]],face(b)];
}

// Reserve one or two genuinely long captions, giving bridges/returns first
// choice, and mix short one- and two-line captions elsewhere. Eligibility
// depends solely on the independently generated witness. A 10-unit halo
// protects captions from other strokes and boxes, including other captions.
function annotate(edges,target,priority,r,labelBox) {
  const occupied=target.positions.slice(), paths=new Map(target.routes.map(q=>[q.id,q.points]));
  function clear({x,y,width:w,height:h},id) {
    const l=x-10,t=y-10,u=x+w+10,v=y+h+10;
    if(occupied.some(b=>b.x<u&&b.y<v&&b.x+b.width>l&&b.y+b.height>t)) return false;
    for(const [other,p] of paths) if(id!==other) for(let i=1;i<p.length;i++) {
      const [a,b]=p[i-1],[c,d]=p[i];
      if(Math.max(a,c)<l||Math.min(a,c)>u||Math.max(b,d)<t||Math.min(b,d)>v) continue;
      const s=c-a,z=d-b;
      if(Math.abs((l+u-2*a)*z-(t+v-2*b)*s)<=Math.abs(s)*(v-t)+Math.abs(z)*(u-l)) return false;
    }
    return true;
  }
  const order=shuffle(edges,r),needed=edges.length<10?1:2;
  const count=Math.max(needed,Math.round(edges.length*choose(r,[.17,.27,.38,.48])));
  const long=[['compare the earlier notes',296,38],['same idea,\ndifferent example',228,62]];
  const short=[['via',48,28],['also',65,32],['try',52,26],['next\nstep',72,56],['see',55,34]];
  let total=0;
  for(const wide of [true,false]) {
    const list=wide?order.slice().sort((a,b)=>Number(priority.has(b.id))-Number(priority.has(a.id))):order;
    for(const e of list) {
      if(total===(wide?needed:count)) break;
      if(e.label) continue;
      const [caption,width,height]=choose(r,wide?long:short);
      const label={width,height},box=labelBox({...e,label},paths.get(e.id));
      if(!clear(box,e.id)) continue;
      Object.assign(e,{caption,label});
      occupied.push(box);
      total++;
    }
    if(total!==(wide?needed:count)) throw Error('Insufficient witness caption space');
  }
}

function* cases({ray,scrambleControl,labelBox}) {
  for(const [f,family] of Object.keys(families).entries()) for(const [i,[size,scramble]] of schedule.entries()) {
    const seed=5417+7919*(schedule.length*f+i),key=['transfer-v1',family,size,seed].join('/');
    const r=random(key),style=random(key+'/style'),order=random(key+'/order');
    const ids=shuffle(range(size),order),nodes=[],links=[],regions={};
    function add(x,y,group,kind='note') {
      const tag=ids[nodes.length].toString(36).padStart(2,'0'),id='p'+tag;
      const b=card(kind,style),label=(kind==='figure'?'F':'N')+tag.toUpperCase();
      regions[id]=group;
      return nodes.push({...b,id,label,x:x-b.width/2,y:y-b.height/2})-1;
    }
    families[family]({n:size,r,add,link:(a,b,opts={})=>links.push({a,b,...opts})});
    if(nodes.length!==size) throw Error('Incorrect node count');
    const edgeIDs=shuffle(range(links.length),order),priority=new Set(),routes=[];
    const edges=links.map(({a,b,gutter,priority:important},j)=>{
      if(style()<.31) [a,b]=[b,a];
      const s=nodes[a],t=nodes[b],id='l'+edgeIDs[j].toString(36);
      const points=gutter===undefined?ray(s,t):bracket(s,t,gutter);
      routes.push({id,points});
      if(important) priority.add(id);
      const emphasis=Math.min(s.fontSize,t.fontSize)>30||important;
      const strokeWidth=style()<(emphasis ? .79 : .13)?4:style()<.32?1:2;
      return {id,source:s.id,target:t.id,strokeWidth,
        startGap:choose(style,[4,4,4,14]),endGap:choose(style,[4,4,6,18])};
    });
    const positions=nodes.map(({id,x,y,width,height})=>({id,x,y,width,height}));
    const target={ok:true,positions:shuffle(positions,order),routes:shuffle(routes,order)};
    const base={key,nodes:shuffle(nodes,order),edges:shuffle(edges,order),target};
    const {input}=scrambleControl(base,{family,seed,scale:1,labels:false},scramble);
    const twin=structuredClone(input);
    annotate(twin.edges,target,priority,random(key+'/captions'),labelBox);
    const common={family,size,seed,scramble,regions,target};
    for(const board of [input,twin]) {
      const id=[family,size,seed,scramble,board===input?'plain':'captioned'].join('/');
      yield {id,...common,input:board};
    }
  }
}

// A secondary grouping diagnostic, not a safety gate. Never send group
// assignments to a solver. Rectangular extents can include semantic whitespace:
// a foreign centre inside one does not by itself prove poor composition.
function mixing(positions,regions) {
  const boxes=new Map();
  for(const {id,x,y,width,height} of positions) {
    const group=regions[id],b=boxes.get(group)||[Infinity,Infinity,-Infinity,-Infinity];
    boxes.set(group,[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x+width),Math.max(b[3],y+height)]);
  }
  if(boxes.size<2) return null;
  let count=0;
  for(const p of positions) {
    const x=p.x+p.width/2,y=p.y+p.height/2;
    for(const [g,[l,t,r,b]] of boxes) if(regions[p.id]!==g&&x>l&&x<r&&y>t&&y<b) {count++;break;}
  }
  return 100*count/positions.length;
}
const violations=['nodeOverlaps','obstacleOverlaps','portErrors','ownBodyHits','bodyHits','inkHits',
  'labelBoxHits','labelLineHits','labelLabelHits'];
const traffic=['crossings','incidentCrossings','contacts','sharedLength','closeTraces'];
const metrics=[...traffic,'bends','straightPct','weightedMean','headlineMean','heavyMean',
  'crampedPct','cohesionPct','areaFactor','nearestMedian','regionMixPct','movedNodes'];
const fields=(keys,fn)=>Object.fromEntries(keys.map(k=>[k,fn(k)]));
const sum=a=>a.reduce((s,v)=>s+v,0);
const mean=a=>a.length?sum(a)/a.length:null;
const fail=reason=>({ok:false,safe:false,reason});
function inspect(c,result,evaluate) {
  const m=evaluate(c.input,result);
  if(!m.ok) return fail(typeof m.reason==='string'&&/^[a-z][a-z0-9-]{0,48}$/.test(m.reason)?m.reason:'refused');
  const byID=new Map(result.positions.map(p=>[p.id,p]));
  const movedNodes=c.input.nodes.filter(n=>{
    const q=byID.get(n.id);
    return Math.hypot(n.x-q.x,n.y-q.y)>1e-5;
  }).length;
  return {...m,movedNodes,regionMixPct:mixing(result.positions,c.regions)};
}
function run(c,solver,evaluate) {
  const input=structuredClone(c.input);
  try {
    const result=solver(input);
    if(JSON.stringify(c.input)!==JSON.stringify(input)) return fail('mutated-input');
    return inspect(c,result,evaluate);
  } catch {return fail('exception');}
}
function summary(rows) {
  const safe=rows.filter(m=>m.safe);
  return {cases:rows.length,safe:safe.length,refused:rows.filter(m=>!m.ok).length,
    unsafe:rows.filter(m=>m.ok&&!m.safe).length,unchanged:safe.filter(m=>!m.movedNodes).length,
    clear:safe.filter(m=>traffic.every(k=>!m[k])).length,
    violations:fields(violations,k=>sum(rows.map(m=>m[k]||0))),
    safeTotals:fields(['nodes','edges','labels','bends',...traffic],k=>sum(safe.map(m=>m[k]))),
    safeMeans:fields(metrics,k=>mean(safe.map(m=>m[k]).filter(Number.isFinite)))};
}
// Count all refusals and safety losses. Compare geometry only for pairs
// where BOTH layouts were safe and each metric exists on both sides.
function compare(pairs) {
  const matched=pairs.filter(([a,b])=>a.safe&&b.safe);
  const count=(x,y)=>pairs.filter(([a,b])=>a.safe===x&&b.safe===y).length;
  return {pairs:pairs.length,bothSafe:matched.length,firstOnlySafe:count(true,false),
    secondOnlySafe:count(false,true),neitherSafe:count(false,false),
    firstMinusSecond:fields(metrics,k=>{
      const p=matched.filter(([a,b])=>Number.isFinite(a[k])&&Number.isFinite(b[k]));
      const changes=p.map(([a,b])=>a[k]-b[k]);
      return {pairs:p.length,lower:changes.filter(x=>x< -1e-5).length,higher:changes.filter(x=>x>1e-5).length,
        firstMean:mean(p.map(([a])=>a[k])),secondMean:mean(p.map(([,b])=>b[k])),delta:mean(changes)};
    })};
}
const line=c=>JSON.stringify(c)+'\n';
function benchmark(helpers,engine,baseline) {
  const {evaluate,topology}=helpers,signature=new Set(),hash=createHash('sha256');
  const records=[],failures=[],baselineFailures=[];
  for(const c of cases(helpers)) {
    hash.update(line(c));
    const {id,family,size,seed,scramble,input,target}=c;
    const labels=input.edges.filter(e=>e.label);
    if(!labels.length) signature.add(topology(input));
    const row={id,family,size,seed,scramble,labels:labels.length,
      wideLabels:labels.filter(e=>e.label.width>=200).length,target:inspect(c,target,evaluate)};
    if(!row.target.safe||traffic.some(k=>row.target[k])) failures.push({id,stage:'witness'});
    if(engine) {
      row.actual=run(c,engine,evaluate);
      if(!row.actual.safe) failures.push({id,stage:'actual'});
    }
    if(baseline && !labels.length && size<=150) {
      row.baseline=run(c,baseline,evaluate);
      if(!row.baseline.safe) baselineFailures.push(id);
    }
    records.push(row);
  }
  function summarize(group) {
    const versions=['target',...(engine?['actual']:[]),...(baseline?['baseline']:[])];
    const out=fields(versions,k=>summary(group.map(r=>r[k]).filter(Boolean)));
    if(baseline) out.actualVsBaseline=compare(group.filter(r=>r.baseline).map(r=>[r.actual,r.baseline]));
    if(engine) {
      const plain=new Map(group.filter(r=>!r.labels).map(r=>[r.seed,r.actual]));
      out.captionedVsPlain=compare(group.filter(r=>r.labels).map(r=>[r.actual,plain.get(r.seed)]));
    }
    return out;
  }
  return {schema:1,fixturesSHA256:hash.digest('hex'),
    coverage:{cases:records.length,graphs:records.length/2,topologyLowerBound:signature.size,
      baselineEligible:records.filter(r=>!r.labels&&r.size<=150).length},
    summary:summarize(records),clean:summarize(records.filter(r=>r.scramble==='clean')),
    byFamily:fields(Object.keys(families),f=>summarize(records.filter(r=>r.family===f))),
    failures,baselineFailures,records};
}
function load(file) {
  if(!file) return;
  const mod=require(path.resolve(file)),run=typeof mod==='function'?mod:mod.layoutMindmap;
  if(typeof run!=='function') throw Error('Expected layoutMindmap');
  return run;
}
function main(argv) {
  const opts={};
  for(const arg of argv) {
    const [,key,value,flag]=/^--(engine|baseline|tests)=(.+)$|^--(fixtures|target-only)$/.exec(arg)||[];
    const name=key||flag;
    if(!name||Object.hasOwn(opts,name)) throw Error('Invalid or duplicate option');
    opts[name]=value||true;
  }
  if([opts.engine,opts.fixtures,opts['target-only']].filter(Boolean).length!==1||opts.baseline&&!opts.engine)
    throw Error('Choose one operation');
  const tests=path.resolve(opts.tests||path.join(__dirname,'..'));
  const {ray,scrambleControl}=require(path.join(tests,'fixtures/organize-corpus.cjs'));
  const {labelBox,evaluate}=require(path.join(tests,'fixtures/organize-measures.cjs'));
  const {topology}=require(path.join(tests,'benchmark-organize.cjs'));
  const helpers={ray,scrambleControl,labelBox,evaluate,topology};
  if(opts.fixtures) {
    for(const c of cases(helpers)) process.stdout.write(line(c));
    return;
  }
  const report=benchmark(helpers,load(opts.engine),load(opts.baseline));
  const round=(k,x)=>typeof x==='number'?Number(x.toFixed(5)):x;
  process.stdout.write(JSON.stringify(report,round)+'\n');
  if(report.failures.length) process.exitCode=1;
}
if(require.main===module) {
  if(process.argv.includes('--help')) console.log(
    'node tests/training/transfer.cjs (--fixtures | --target-only | --engine=FILE [--baseline=FILE])\n'+
    'Optional --tests=DIR when running outside tests/training. Load only trusted local modules.\n'+
    'Baseline: plain boards through 150 nodes. Output: NDJSON fixtures or deterministic JSON report.\n'+
    'Exit 1: failed witness or candidate; baseline failures are listed separately. Exit 2: run error.');
  else try {main(process.argv.slice(2));}
  catch {console.error('Transfer run failed. Check arguments and modules. See --help.');process.exitCode=2;}
}
module.exports={cases,benchmark};
