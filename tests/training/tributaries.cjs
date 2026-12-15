#!/usr/bin/env node
/*
 * Tributaries: sealed, synthetic Organize control (not training examples).
 * From the repository root, print the witness fingerprint, or test a pinned module:
 *   node tests/training/tributaries.cjs --target-only
 *   node tests/training/tributaries.cjs --engine=PATH --sha256=HEX [--json]
 * Add --fixtures=DIR for a standalone copy. JSON contains measurements, never source.
 * One process, no draw files, fitted models, editor, network, or extra packages.
 * Captions are matched trials, not additional graphs. Crossings are reported
 * separately from safety; the witness is feasible, not a required layout.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {performance} = require('node:perf_hooks');
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const probes = [
  [6,'paste'], [13,'fold'], [24,'import'], [39,'selection'], [57,'retain'],
  [86,'press'], [127,'fold'], [191,'paste'], [268,'import'], [350,'press'], [1140,'fold']
];
// SHA-256 of JSON.stringify(cases), including both input disorders and witnesses.
const fingerprint = 'ee3cfbf1979ff7fe13cd9af54cfadabf7a2a0e006448fb631107649cd06e58e4';
const range = n => Array.from({length:n}, (_, i) => i);
const overlap = (a,b) => a.x < b.x+b.width && b.x < a.x+a.width &&
  a.y < b.y+b.height && b.y < a.y+a.height;

function build(n, kind, ray, labelBox) {
  let state = 0x71eb39cd ^ n;
  function pick(k) {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return Math.floor((state >>> 0) * k / 4294967296);
  }
  function mix(items) {
    const a = items.slice();
    for (let i=a.length-1; i>0; i--) {
      const j = pick(i+1); [a[i],a[j]] = [a[j],a[i]];
    }
    return a;
  }
  // Claim open sites in waves. A tip can continue, fork, or fan out three ways.
  // Leave a channel by nearby notes unless a different twig meets it. A lateral
  // reference is never the missing side of a four-cycle around a single fork.
  const walls = kind === 'selection' ? [[0,-1],[2,2]] : [];
  const dirs = [[1,0],[0,1],[-1,0],[0,-1]];
  const key = (x,y) => x+','+y;
  const taken = new Map([['0,0',0]]);
  const cells = [{x:0,y:0,d:1,p:-1,arm:0,children:0}], tips = [0], links = [];
  while (cells.length < n) {
    if (!tips.length) throw Error('No exposed tip');
    const [p] = tips.splice(pick(Math.min(tips.length,5)),1);
    const a = cells[p], quota = p ? 1+pick(3) : 3;
    for (const w of mix([-1,0,1])) {
      const d = (a.d+w+4)%4, x = a.x+dirs[d][0], y = a.y+dirs[d][1];
      if (taken.has(key(x,y)) || walls.some(([u,v]) => u===x && v===y)) continue;
      const near = dirs.map(([u,v]) => taken.get(key(x+u,y+v))).filter(i => i!=null && i!==p);
      const joins = near.filter(k => a.p!==cells[k].p && cells[a.p]?.p!==k && cells[cells[k].p]?.p!==p);
      if (near.length && (!joins.length || pick(100)<55)) continue;
      const i = cells.length;
      cells.push({x,y,d,p,arm:p ? a.arm : i,children:0});
      taken.set(key(x,y),i); tips.push(i);
      links.push([p,i,p && !pick(7) ? 'from' : 'feeds']);
      if (joins.length) links.push([i,joins[pick(joins.length)],'joins']);
      if (++a.children===quota || cells.length===n) break;
    }
  }

  // A drawing, independent of the solver. Fan headings are heavier; individual
  // observations are smaller. Neither the lattice nor ancestry leaves build().
  const ids = mix(range(n)), eids = mix(range(links.length));
  const centre = (x,y) => [315*x+53*y+pick(45)-22,188*y-38*x+pick(33)-16];
  const nodes = cells.map((c,i) => {
    const heading = !i || c.p===0 || c.children>1;
    const width = !i ? 278 : heading ? 194+pick(42) : 126+pick(70);
    const height = !i ? 141 : heading ? 96+pick(28) : 58+pick(52);
    const fontSize = !i ? 54 : heading ? 30+pick(9) : 16+pick(9);
    const type = !i || !pick(5) ? 'ellipse' : !pick(9) ? 'diamond' : 'rectangle';
    const [x,y] = centre(c.x,c.y);
    return {id:'v'+ids[i],type,width,height,fontSize,strokeWidth:heading ? 4 : 2,x:x-width/2,y:y-height/2};
  });
  const obstacles = walls.map(([i,j],k) => {
    const [x,y] = centre(i,j);
    return {id:'wall'+k,type:'rectangle',strokeWidth:4,x:x-120,y:y-67,width:240,height:134};
  });
  const routes = [], bounds = [];
  const edges = links.map(([a,b,relation],i) => {
    if (relation==='from') [a,b] = [b,a];
    const id = 'e'+eids[i], s = nodes[a], t = nodes[b];
    const points = ray(s,t).map(pair => pair.map(z => Math.round(z*1e6)/1e6));
    const [[x,y],[u,v]] = points;
    routes.push({id,points});
    bounds.push({x:Math.min(x,u),y:Math.min(y,v),width:Math.abs(u-x),height:Math.abs(v-y)});
    return {id,source:s.id,target:t.id,strokeWidth:relation==='joins' ? 1 : Math.min(s.strokeWidth,t.strokeWidth)};
  });
  const target = {ok:true,positions:mix(nodes.map(({id,x,y,width,height}) => ({id,x,y,width,height}))),
    routes:mix(routes)};
  const order = mix(range(edges.length)), slots = mix(range(n));
  const columns = Math.ceil(Math.sqrt(n*.65));
  const moved = mix(nodes.map((b,i) => {
    let x = b.x+b.width/2, y = b.y+b.height/2;
    const arm = cells[i].arm;
    switch (kind) {
      case 'retain': return {...b};
      case 'press': x *= .58; y *= .47; break;
      case 'import': x = slots[i]%columns*276; y = Math.floor(slots[i]/columns)*154; break;
      case 'selection': case 'paste': {
        const a = obstacles[i%2];
        x = (a ? a.x+120 : pick(3)*490) + pick(81)-40;
        y = (a ? a.y+67 : pick(2)*510) + pick(77)-38;
        break;
      }
      case 'fold': // Flip two whole subtrees, preserving the third and root.
        if (arm===1) x = -x;
        if (arm===2) y = -y;
        break;
      default: throw Error('Unknown disturbance');
    }
    return {...b,x:x-b.width/2,y:y-b.height/2};
  }));

  // Reserve actual mid-route caption rectangles, including unequal binding gaps.
  // Counting other routes' full bounding boxes is deliberately conservative.
  const marked = structuredClone(edges), occupied = nodes.concat(obstacles);
  let captions = 0;
  for (const i of mix(range(edges.length))) {
    const caption = links[i][2], label = {width:caption.length*(10+pick(4))+8,height:22+pick(9)};
    const trial = {...edges[i],caption,label,startGap:3+pick(9),endGap:3+pick(9)};
    const b = labelBox(trial,routes[i].points);
    const pad = {x:b.x-7,y:b.y-7,width:b.width+14,height:b.height+14};
    if (occupied.some(o => overlap(o,pad)) || bounds.some((o,j) => i!==j && overlap(o,pad))) continue;
    marked[i] = trial; occupied.push(b);
    if (++captions>=Math.ceil(edges.length/3)) break;
  }
  if (!captions) throw Error('Missing caption pair');
  return [edges,marked].map((list,flag) => ({
    id:n+'/'+kind+'/'+(flag ? 'caption' : 'plain'),
    input:{nodes:moved,edges:order.map(i => list[i]),obstacles},target
  }));
}

function measure(run,input,evaluate) {
  const copy = structuredClone(input);
  let ms, start = performance.now();
  try {
    const output = run(copy);
    ms = performance.now()-start;
    if (JSON.stringify(copy)!==JSON.stringify(input)) throw Error('Input mutated');
    const score = evaluate(input,output);
    if (score.ok) {
      const after = new Map(output.positions.map(p => [p.id,p]));
      score.moved = input.nodes.filter(({id,x,y}) => Math.hypot(after.get(id).x-x,after.get(id).y-y)>1e-5).length;
    }
    return {...score,ms};
  } catch (e) {return {ok:false,safe:false,reason:e.message,ms:ms ?? performance.now()-start};}
}

function summary(rows) {
  const safe = rows.filter(m => m.safe);
  const sum = k => safe.reduce((v,m) => v+m[k],0);
  const times = rows.map(m => m.ms).filter(Number.isFinite).sort((a,b) => a-b);
  return {cases:rows.length,safe:safe.length,refused:rows.filter(m => !m.ok).length,
    unsafe:rows.filter(m => m.ok && !m.safe).length,
    safeOnly:{nodes:sum('nodes'),edges:sum('edges'),labels:sum('labels'),crossings:sum('crossings'),
      incident:sum('incidentCrossings'),contacts:sum('contacts'),sharedLength:sum('sharedLength'),
      closeTraces:sum('closeTraces'),bends:sum('bends'),meanLength:safe.length ? sum('wire')/sum('edges') : null,
      meanBoardCohesionPct:safe.length ? sum('cohesionPct')/safe.length : null},
    p50ms:times[Math.ceil(times.length*.5)-1],p95ms:times[Math.ceil(times.length*.95)-1],maxMs:times.at(-1)};
}

function main(args) {
  const opt = {};
  for (const a of args) {
    const m = /^--(?:(target-only|json)|(engine|sha256|fixtures)=(.+))$/.exec(a);
    if (!m || (m[1]||m[2]) in opt) throw Error('Invalid argument '+a);
    opt[m[1]||m[2]] = m[3] || true;
  }
  if (opt['target-only'] ? opt.engine || opt.sha256 : !opt.engine || !/^[a-f0-9]{64}$/.test(opt.sha256))
    throw Error('Use --target-only OR --engine=PATH --sha256=HEX');
  const dir = path.resolve(opt.fixtures || path.join(__dirname,'../fixtures'));
  const {ray,evaluate} = require(path.join(dir,'organize-corpus.cjs'));
  const {labelBox} = require(path.join(dir,'organize-measures.cjs'));
  const cases = probes.flatMap(([n,k]) => build(n,k,ray,labelBox));
  const digest = createHash('sha256').update(JSON.stringify(cases)).digest('hex');
  if (digest!==fingerprint) throw Error('Control fingerprint mismatch');
  const rows = cases.map(({id,input,target}) => {
    const m = evaluate(input,target);
    if (!m.safe || m.crossings || m.incidentCrossings || m.contacts || m.sharedLength || m.closeTraces)
      throw Error('Invalid witness '+id+' '+JSON.stringify(m));
    return {id,obstacles:input.obstacles.length,target:m};
  });
  const report = {schema:1,node:process.version,source:sha(__filename),digest,graphs:probes.length,
    target:summary(rows.map(r => r.target))};
  if (opt.engine) {
    const file = path.resolve(opt.engine);
    if (sha(file)!==opt.sha256) throw Error('Engine hash mismatch');
    const api = require(file), run = typeof api==='function' ? api : api.layoutMindmap;
    if (typeof run!=='function') throw Error('Expected layoutMindmap');
    report.engine = opt.sha256;
    rows.forEach((r,i) => {r.actual = measure(run,cases[i].input,evaluate);});
    report.actual = summary(rows.map(r => r.actual));
    report.through350 = summary(rows.filter(r => r.target.nodes<=350).map(r => r.actual));
    report.hero = summary(rows.filter(r => r.target.nodes===1140).map(r => r.actual));
    report.failures = rows.filter(r => !r.actual.safe).map(r => r.id);
    if (report.failures.length) process.exitCode = 1;
  }
  if (opt.json) report.rows = rows;
  console.log(JSON.stringify(report));
}
if (require.main===module) {
  try {main(process.argv.slice(2));}
  catch (e) {console.error(e.message); process.exitCode = 2;}
}
