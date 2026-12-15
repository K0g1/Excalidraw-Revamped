#!/usr/bin/env node
/* Capture the routed finalists from the local, checked-out solver in memory.
 * No product file, scene, user profile or browser is read or changed.
 */
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { gzipSync } = require('node:zlib');
const { createHash } = require('node:crypto');
const { makeCase, evaluate } = require('../fixtures/organize-corpus.cjs');

function instrumentedSolver() {
  // This is deliberately test-only. No callback, score override, or training
  // code is shipped in the browser. If the finalist loop changes, fail closed.
  const source = fs.readFileSync(path.join(__dirname, '../../extension/organize-layout.js'), 'utf8');
  const marker = 'const actual=shape+f.movement;';
  const decision = 'if(bestChannels)for(const ch of bestChannels)';
  if ([marker, decision].some(key => source.split(key).length !== 2))
    throw Error('Update the finalist probe for this solver revision.');
  // A later readability guard may prefer a wider candidate. Record the
  // actual finalist identity rather than guessing it from the base cost.
  const capture = 'onFinalist({key:f.q, kind:f.kind,positions:xs.map(asOutput),routes:drawn.routed,actual});';
  let buffer = [], winner;
  const context = { exports: {} };
  const measured = vm.compileFunction(
    source.replace(marker,marker+capture).replace(decision,'onWinner(best);'+decision),
    ['onFinalist', 'onWinner', 'module', 'globalThis'], {filename:'organize-layout.js'});
  measured(row => buffer.push(row), key => {winner=key;}, context, {});
  return input => {
    buffer = [];
    winner = undefined;
    const out = context.exports.layoutMindmap(input);
    return out.ok ? buffer.map(r => ({...r, chosen:r.key === winner})) : [];
  };
}

const mean = xs => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const quantile = (xs, p) => xs.slice().sort((x, y) => x - y)[Math.floor(p * (xs.length - 1))];
const dist = (a, b) => Math.hypot(a.x + a.width/2 - b.x - b.width/2, a.y + a.height/2 - b.y - b.height/2);
const scale = box => Math.sqrt(box.width * box.height);

function targetLoss(g, r) {
  // Supervision uses relative target geometry. Absolute coordinates, reflection,
  // axis direction, creation order and label strings contribute no score.
  const ids = g.input.nodes.map(e => e.id);
  const neighbors = new Map(ids.map(id => [id, new Set()]));
  for (const { source, target } of g.input.edges) {
    neighbors.get(source).add(target);
    neighbors.get(target).add(source);
  }
  function aligned(o) {
    const byId = new Map(o.positions.map(n => [n.id, n]));
    return ids.map(id => byId.get(id));
  }
  const expected = aligned(g.target), proposed = aligned(r);
  const n = ids.length, unit = mean(expected.map(scale));
  const a = [], b = [], local = [], all = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const u = dist(expected[i], expected[j]) / unit;
    const v = dist(proposed[i], proposed[j]) / unit;
    a.push(u);
    b.push(v);
    if (neighbors.get(ids[i]).has(ids[j])) local.push(Math.abs(Math.log((v + .1) / (u + .1))));
  }
  const sa = quantile(a, .5), sb = quantile(b, .5);
  for (let i = 0; i < a.length; i++) {
    all.push(Math.abs(Math.log((b[i] / sb + .035) / (a[i] / sa + .035))));
  }
  let count = 0;
  for (let i = 0; i < n; i++) {
    function nearest(positions) {
      return positions.map((p, j) => [j, dist(p, positions[i])])
        .sort((x, y) => x[1] - y[1] || x[0] - y[0]).slice(1, 6).map(x => x[0]);
    }
    const keys = new Set(nearest(expected));
    count += nearest(proposed).filter(k => keys.has(k)).length;
  }
  const near = count / (5 * n), shape = mean(all), branch = mean(local);
  return { err: .34 * shape + .33 * branch + .33 * (1 - near), shape, branch, near };
}

function features(g, r, m) {
  const unit = quantile(g.input.nodes.map(scale), .5);
  const lines = r.routes.map(line => line.points.slice(1).reduce((u, v, i) =>
    u + Math.hypot(v[0] - line.points[i][0], v[1] - line.points[i][1]), 0));
  const w = Math.max(...r.positions.map(e => e.x+e.width)) - Math.min(...r.positions.map(e => e.x));
  const h = Math.max(...r.positions.map(e => e.y+e.height)) - Math.min(...r.positions.map(e => e.y));
  const l = Math.max(m.edges, 1);
  return {
    cross: m.crossings/l, inc: m.incidentCrossings/l, shared: m.sharedLength/(unit*l),
    bent: m.bentRoutes/l, bends: m.bends/l, stubs: lines.filter(x => x < .26*unit).length/l,
    detours: lines.filter(x => x > 3.5*unit).length/l,
    worst: quantile(lines, 1)/unit, tail: quantile(lines, .96)/unit, avg: m.meanLength/unit,
    headline: (m.headlineMean || m.meanLength)/unit, weighted: m.weightedMean/unit,
    axis: m.diagonalPct/100, fit: Math.max(w/1.45, h)/(Math.sqrt(m.nodes)*unit),
    aspect: Math.abs(Math.log(w/(1.45*h))), area: m.areaFactor, cramped: m.crampedPct/100,
    gap: m.gapMedian/unit, lowGap: m.gapP20/unit, highGap: m.gapP80/unit,
    hub: (m.hubSpan || 0)/360, cohesion: m.cohesionPct/100, nearest: m.nearestMedian/unit
  };
}

function collect(g, probe) {
  const sorted = probe(g.input).sort((x, y) => Number(y.chosen) - Number(x.chosen) || x.actual - y.actual);
  if (!sorted[0]?.chosen) return;
  const seen = new Set(), choices = [];
  for (const r of sorted) {
    const m = evaluate(g.input, { ok: true, ...r });
    if (!m.safe) { if (r.chosen) return; continue; }
    const f = features(g, r, m);
    if (Object.values(f).some(x => !Number.isFinite(x))) throw Error('Invalid ranker feature');
    const key = JSON.stringify(Object.values(f).map(x => Math.round(x * 1000)));
    if (seen.has(key)) continue;
    seen.add(key);
    const raw = { cross: m.crossings, bends: m.bends, shared: m.sharedLength, edges: m.edges,
      cohesion: m.cohesionPct, fit: f.fit };
    choices.push({ kind: r.kind, base: r.actual, f, loss: targetLoss(g, r), raw });
  }
  // An experimental model should never appear to defeat the release planner by
  // comparing against a different, lower-ranked substitute for its own choice.
  if (choices.length < 2) return;
  return { id: g.id, family: g.family, seed: g.seed, choices };
}

function collectRows(firstSeed, lastSeed) {
  const probe = instrumentedSolver();
  const results = [];
  let cases = 0;
  for (let seed = firstSeed; seed <= lastSeed; seed++) {
    for (const family of ['canopy', 'spine', 'plume', 'neighborhoods', 'archipelago']) {
      for (const size of [29, 66, 105, 122]) {
        const scramble = ['scatter', 'permute', 'pile'][seed%3];
        const datum = collect(makeCase({ family, size, seed, scramble, labels: false }), probe);
        if (datum) results.push(datum);
        cases++;
      }
    }
    console.error('Seeds:', firstSeed, 'to', seed, 'graphs:', cases, 'with competing choices:', results.length);
  }
  return results.map(r => JSON.stringify(r));
}

// Optional two-way replay for the time-limited release builder. Each worker
// gets a full, disjoint seed interval. Join in seed order, never finish order.
async function main() {
  const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
  if (!isMainThread) return parentPort.postMessage(collectRows(...workerData));
  const [filename, mode, ...extra] = process.argv.slice(2);
  if (!filename?.endsWith('.jsonl.gz') || (mode && mode !== '--parallel') || extra.length)
    throw Error('Specify an output .jsonl.gz filename and optionally --parallel.');
  const partition = range => new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: range });
    let rows;
    worker.once('message', value => { rows = value; });
    worker.once('error', reject);
    worker.once('exit', code => {
      if (code || !Array.isArray(rows)) reject(Error('Incomplete ranking data for seeds ' + range));
      else resolve(rows);
    });
  });
  const results = mode === '--parallel'
    ? (await Promise.all([partition([21, 28]), partition([29, 36])])).flat()
    : collectRows(21, 36);
  if (!results.length) throw Error('No finalists captured');
  const raw = Buffer.from(results.join('\n') + '\n');
  fs.writeFileSync(filename, gzipSync(raw, { level: 9 }));
  console.error('Decoded JSONL SHA256:', createHash('sha256').update(raw).digest('hex'));
}

if (require.main === module) main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
module.exports = { instrumentedSolver, collect, targetLoss };
