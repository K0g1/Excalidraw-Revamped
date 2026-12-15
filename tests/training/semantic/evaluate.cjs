#!/usr/bin/env node
'use strict';

// Opt-in, local experiment. No file arguments, training or product hooks.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { layoutMindmap } = require('../../../extension/organize-layout.js');
const { evaluate } = require('../../fixtures/organize-measures.cjs');
const maps = require('./maps.cjs');
const both = [0, 1], methods = ['structure', 'tfidf', 'guarded'];
const gap = (a, b) => Math.hypot(Math.max(0, a.x-b.x-b.width, b.x-a.x-a.width),
  Math.max(0, a.y-b.y-b.height, b.y-a.y-a.height));

// All labels use fixed-size boxes. Both detail nodes start piled at the
// same point, so swapping them also preserves aggregate movement costs.
function graph(shape) {
  const nodes = [], edges = [];
  function add(id, parent, width, height, fontSize, strokeWidth) {
    nodes.push({ id, width, height, fontSize, strokeWidth, x: 0, y: 0 });
    if (parent) edges.push({ id: 'e'+id, source: parent, target: id, strokeWidth });
  }
  add('root', null, 245, 105, 30, 4);
  for (const i of both) {
    const p = 'p'+i;
    add(p, shape === 'chain' && i === 1 ? 'p0' : 'root', 240, 90, 24, 3);
    for (const j of both) {
      add(p+'h'+j, p, 200, 80, 19, 2);
      add(p+'n'+j, p, 274, 89, 16, 1);
    }
  }
  return { nodes, edges };
}

// A narrow test for interchangeable sibling leaves in this generator only.
// An order constraint is a veto even if the styles and bindings match.
function exchangeable(g, a, b, ordered = new Set()) {
  function signature(id) {
    const node = g.nodes.find(n => n.id === id);
    const incident = g.edges.filter(e => e.source === id || e.target === id);
    if (!node || node.locked || ordered.has(id) || incident.length !== 1 ||
        incident[0].target !== id) return null;
    return JSON.stringify([{ ...node, id: null }, { ...incident[0], id: null, target: null }]);
  }
  const left = signature(a);
  return a !== b && left !== null && left === signature(b);
}

function allowedMasks(g, ordered) {
  const masks = [0];
  for (const i of both) if (exchangeable(g, 'p'+i+'n0', 'p'+i+'n1', ordered)) {
    masks.push(...masks.map(mask => mask | (1 << i)));
  }
  return masks;
}

function shortlist(shape) {
  const g = graph(shape), out = layoutMindmap(g), base = evaluate(g, out);
  assert.ok(base.safe, out.reason || base.reason);
  assert.equal(base.crossings + base.incidentCrossings + base.sharedLength, 0);
  assert.ok(!exchangeable(g, 'p0n0', 'p1n0')); // Different parents.
  assert.ok(!exchangeable(g, 'p0n0', 'p0h0')); // Different emphasis.
  assert.deepEqual(allowedMasks(g, new Set(['p0n1'])), [0, 2]);
  assert.deepEqual(allowedMasks(g, new Set(['p0n0', 'p1n1'])), [0]);
  const changed = structuredClone(g);
  changed.nodes.find(n => n.id === 'p0n1').locked = true;
  changed.edges.find(e => e.target === 'p1n0').strokeWidth++;
  assert.deepEqual(allowedMasks(changed), [0]);
  const masks = allowedMasks(g);
  assert.deepEqual(masks, [0, 1, 2, 3]);
  const options = masks.map(mask => {
    const slots = new Map();
    for (const i of both) if (mask & (1 << i)) {
      const a = 'p'+i+'n0', b = 'p'+i+'n1';
      // Move each note and give its original, still-bound arrow the matching
      // slot's polyline. Never exchange text, bindings or arrow directions.
      slots.set(a, b).set(b, a).set('e'+a, 'e'+b).set('e'+b, 'e'+a);
    }
    const moved = rows => rows.map(r => ({ ...r, id: slots.get(r.id) || r.id }));
    const positions = moved(out.positions), routes = moved(out.routes);
    const m = evaluate(g, { ok: true, positions, routes });
    assert.ok(m.safe);
    for (const k of ['crossings', 'incidentCrossings', 'sharedLength', 'bends', 'wire', 'weightedMean', 'area']) {
      assert.ok(Math.abs(m[k] - base[k]) < 1e-7, 'structural mismatch: '+k);
    }
    const at = Object.fromEntries(positions.map(n => [n.id, n]));
    // Two possible one-to-one associations: straight (0) or crossed (1).
    const costs = both.map(i => both.map(flip => {
      const p = 'p'+i;
      return gap(at[p+'h0'], at[p+'n'+flip]) + gap(at[p+'h1'], at[p+'n'+(1-flip)]);
    }));
    return { mask, costs };
  });
  for (const { mask, costs } of options) for (const i of both) {
    const flip = (mask >> i) & 1;
    assert.equal(costs[i][0], options[0].costs[i][flip]);
    assert.equal(costs[i][1], options[0].costs[i][1-flip]);
    assert.ok(Math.abs(costs[i][0]-costs[i][1]) > 1, 'indistinguishable slots');
  }
  return { options, summary: { shape, nodes: base.nodes, arrows: base.edges,
    verifiedTiedLayouts: options.length, pairsScoredPerBoard: 8 } };
}

// Index the quartet once. Only four heading-detail pair scores are needed.
function preference(strings) {
  const words = strings.map(s => s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  const df = new Map();
  for (const row of words) for (const w of new Set(row)) df.set(w, (df.get(w) || 0) + 1);
  const vectors = words.map(row => {
    const v = new Map();
    for (const w of row) v.set(w, (v.get(w) || 0) + 1 + Math.log((1+words.length)/(1+df.get(w))));
    const norm = Math.hypot(...v.values()) || 1;
    for (const [w, f] of v) v.set(w, f/norm);
    return v;
  });
  const pairs = words.map(ws => new Set(ws.slice(1).map((b, i) => ws[i]+' '+b)));
  const scores = both.map(h => both.map(d => {
    let cosine = 0, sharedPairs = 0;
    for (const [w, x] of vectors[h]) cosine += x * (vectors[d+2].get(w) || 0);
    for (const key of pairs[h]) if (pairs[d+2].has(key)) sharedPairs++;
    return { cosine, sharedPairs };
  }));
  const epsilon = 1e-9;
  const diff = scores[0][0].cosine + scores[1][1].cosine - scores[0][1].cosine - scores[1][0].cosine;
  const tfidf = Math.abs(diff) < epsilon ? null : Number(diff < 0);
  const wins = (a, b) => a.cosine > b.cosine + epsilon ||
    (Math.abs(a.cosine-b.cosine) < epsilon && a.sharedPairs > b.sharedPairs);
  let guarded = null;
  if (!['no', 'not', 'never', 'without'].some(w => df.has(w))) {
    // Require strict, reciprocal choices. Word order only breaks cosine ties.
    for (const flip of both) if (both.every(h => {
      const d = h ^ flip, match = scores[h][d];
      return wins(match, scores[h][1-d]) && wins(match, scores[1-h][d]);
    })) guarded = flip;
  }
  return { structure: null, tfidf, guarded };
}

function choose(options, preferences) {
  // Baseline-first, then ascending mask: ties never move an undecided branch.
  const score = o => preferences.reduce((s, f, i) => s + (f === null ? 0 : o.costs[i][f]), 0);
  return options.reduce((a, b) => score(b) < score(a) - 1e-7 ? b : a);
}

function trials(boards, layouts) {
  const rows = [];
  for (const [index, board] of boards.entries()) {
    const { options } = layouts[index % layouts.length];
    // Counterbalance which of the two opaque node IDs carries each detail.
    let original;
    for (const order of both) {
      const votes = board.branches.map(b => preference([...b.headings, ...both.map(j => b.details[j ^ order])]));
      if (!order) original = votes;
      else for (const k of methods) for (const i of both) {
        const first = original[i][k];
        assert.equal(votes[i][k], first === null ? null : 1-first, 'preference follows ID order');
      }
      const picks = Object.fromEntries(methods.map(k => [k, choose(options, votes.map(v => v[k]))]));
      for (const i of both) {
        const cue = board.branches[i].cue;
        const result = {};
        for (const k of methods) {
          const moved = !!(picks[k].mask & (1 << i));
          const abstained = votes[i][k] === null;
          if (cue === 'generic') assert.ok(abstained);
          if (abstained) assert.ok(!moved);
          const costs = picks[k].costs[i];
          const intended = costs[order], reversed = costs[1-order];
          assert.ok(Math.abs(intended-reversed) > 1);
          result[k] = { correct: intended < reversed, opposite: reversed < intended,
            gap: intended/2, moved, abstained };
        }
        rows.push({ cue, result });
      }
    }
  }
  return rows;
}

function summary(boards, layouts, gapsOnly) {
  const all = trials(boards, layouts);
  const labelled = all.filter(r => r.cue !== 'generic');
  if (gapsOnly) return Object.fromEntries(methods.map(k => {
    const mean = labelled.reduce((s, row) => s + row.result[k].gap, 0)/labelled.length;
    return [k, Number(mean.toFixed(3))];
  }));
  const count = (rows, fn) => rows.filter(r => fn(r.result)).length;
  const totals = {}, byCue = {};
  for (const k of methods) {
    const correct = count(labelled, r => r[k].correct);
    const helped = count(labelled, r => !r.structure.correct && r[k].correct);
    const hurt = count(labelled, r => r.structure.correct && !r[k].correct);
    const abstained = count(labelled, r => r[k].abstained);
    assert.equal(correct, labelled.length/2 + helped - hurt);
    totals[k] = { correct, helped, hurt, abstained };
  }
  for (const cue of new Set(labelled.map(r => r.cue))) {
    const rows = labelled.filter(r => r.cue === cue);
    byCue[cue] = { trials: rows.length };
    for (const k of methods) byCue[cue][k] = count(rows, r => r[k].correct);
  }
  const generic = all.filter(r => r.cue === 'generic');
  const decoys = boards.reduce((n, b) => n+b.branches[0].headings.filter(h =>
    b.branches[1].details.includes(h)).length, 0);
  if (byCue.crossBranch) assert.ok(decoys > 0 && generic.length > 0);
  return { boards: boards.length, labelledBranches: labelled.length/2, trials: labelled.length,
    totals, correctByCue: byCue, controls: { exactCrossBranchDecoys: decoys,
      genericTrials: generic.length, genericChanges: count(generic, r => methods.some(k => r[k].moved)) } };
}

function run(gapsOnly) {
  const layouts = ['fork', 'chain'].map(shortlist);
  const titles = [...maps.development, ...maps.unseenTopics, ...maps.stress].map(b => b.title);
  assert.equal(new Set(titles).size, titles.length);
  const results = Object.fromEntries(['development', 'unseenTopics', 'stress'].map(split =>
    [split, summary(maps[split], layouts, gapsOnly)]));
  if (gapsOnly) return { meanSceneUnitsPerIntendedPair: results };
  const twin = trials([maps.ambiguity], layouts), hiddenIntent = {};
  for (const k of methods) {
    const first = twin.filter(r => r.result[k].correct).length;
    const opposite = twin.filter(r => r.result[k].opposite).length;
    assert.equal(first + opposite, twin.length);
    hiddenIntent[k] = { first, opposite, total: 2*twin.length };
  }
  return { experiment: 'synthetic-sibling-ties-v1',
    dataSha256: createHash('sha256').update(JSON.stringify(maps)).digest('hex'),
    geometry: layouts.map(l => l.summary),
    ...results, hiddenIntent };
}

const args = process.argv.slice(2);
assert.ok(!args.length || (args.length === 1 && ['--check', '--save', '--gaps'].includes(args[0])),
  'Usage: node evaluate.cjs [--check|--save|--gaps]');
const filename = path.join(__dirname, 'report.json');
const json = JSON.stringify(run(args[0] === '--gaps'), null, 2)+'\n';
if (args[0] === '--check') {
  assert.equal(json, fs.readFileSync(filename, 'utf8'));
  console.log('Synthetic sibling-tie report matches.');
} else if (args[0] === '--save') fs.writeFileSync(filename, json);
else process.stdout.write(json);
