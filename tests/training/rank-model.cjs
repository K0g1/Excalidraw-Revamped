#!/usr/bin/env node
/*
 * Tiny, offline pairwise logistic ranker. Node built-ins only.
 * This experiment never runs in the extension. See ranker.md for the split.
 */
'use strict';

const fs = require('node:fs');
const zlib = require('node:zlib');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

const sum = xs => xs.reduce((total, x) => total + x, 0);
const mean = xs => sum(xs) / Math.max(1, xs.length);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const round = x => +x.toFixed(8);

// Target geometry error is independent of the score used to create finalists.
// In a second experiment, also charge for avoidable visual complexity, normalized
// by edge count, so that a 120-node board does not count four times as much.
function loss(c, visual) {
  const { cross, bends, shared, edges } = c.raw;
  return c.loss.err + (visual ? (8 * cross + 2.5 * bends + 0.05 * shared) / edges : 0);
}

function fit(rows, keys, visual) {
  const points = rows.flatMap(g => g.choices);
  const scale = keys.map(key => {
    const v = points.map(c => c.f[key]);
    const center = mean(v);
    return Math.sqrt(mean(v.map(t => (t - center) ** 2))) || 1;
  });
  const weights = Array(keys.length).fill(0);
  const pairs = [];
  for (const { choices } of rows) {
    const examples = [];
    for (let i = 0; i < choices.length; i++) for (let j = i + 1; j < choices.length; j++) {
      const a = choices[i], b = choices[j];
      const s = Math.sign(loss(a, visual) - loss(b, visual));
      if (!s) continue;
      examples.push(keys.map((key, k) => s * (a.f[key] - b.f[key]) / scale[k]));
    }
    // Each graph receives equal total weight, irrespective of the size of
    // the feasible candidate pool. Rank by differences, not absolute quality.
    for (const delta of examples) pairs.push({ delta, w: 1 / (rows.length * examples.length) });
  }
  const l2 = 0.015;
  const step = 1 / (0.25 * sum(pairs.map(p => p.w * dot(p.delta, p.delta))) + l2);
  for (let epoch = 0; epoch < 260; epoch++) {
    const grad = weights.map(value => -l2 * value);
    for (const { w, delta } of pairs) {
      const g = w / (1 + Math.exp(dot(weights, delta)));
      for (let i = 0; i < grad.length; i++) grad[i] += g * delta[i];
    }
    for (let i = 0; i < weights.length; i++) weights[i] += grad[i] * step;
  }
  // No intercept. Convert the coefficients back into original feature units.
  const coef = Object.fromEntries(keys.map((key, i) => [key, weights[i] / scale[i]]));
  return { pairs: pairs.length, coefficients: coef };
}

function aggregate(graphs, scorer) {
  const selected = graphs.map(g => {
    let best = g.choices[0];
    for (const c of g.choices.slice(1)) if (scorer(c) < scorer(best) - 1e-12) best = c;
    return best;
  });
  const total = key => round(sum(selected.map(c => c.raw[key])));
  const avg = fn => round(mean(selected.map(fn)));
  return {
    graphs: graphs.length,
    alternatives: sum(graphs.map(g => g.choices.length)),
    changes: selected.filter((c, i) => c !== graphs[i].choices[0]).length,
    closer: selected.filter((c, i) => c.loss.err < graphs[i].choices[0].loss.err - 1e-9).length,
    worse: selected.filter((c, i) => c.loss.err > graphs[i].choices[0].loss.err + 1e-9).length,
    geometricError: avg(c => c.loss.err),
    visualLoss: avg(c => loss(c, true)),
    nearestFiveRecall: avg(c => c.loss.near),
    cohesionPct: avg(c => c.raw.cohesion),
    viewportScaleCost: avg(c => c.raw.fit),
    edges: total('edges'),
    crossings: total('cross'),
    bends: total('bends'),
    sharedPixels: total('shared')
  };
}

function run(data) {
  const graphs = data.toString('utf8').trim().split('\n').map(line => JSON.parse(line));
  const keys = Object.keys(graphs[0].choices[0].f);
  assert.equal(new Set(graphs.map(g => g.id)).size, graphs.length);
  for (const row of graphs) {
    assert(row.choices.length >= 2);
    assert(['canopy','spine','plume','neighborhoods','archipelago'].includes(row.family));
    assert(row.seed >= 21 && row.seed <= 36);
    for (const c of row.choices) {
      assert(keys.every(k => Number.isFinite(c.f[k])));
      assert(Number.isFinite(loss(c, true)));
    }
  }
  // Partition entire graphs before computing feature scales. No candidate
  // from a destination graph is fitted or used to select hyperparameters.
  const train = graphs.filter(g => g.seed <= 32 && g.family !== 'archipelago');
  const fresh = graphs.filter(g => g.seed > 32 && g.family !== 'archipelago');
  const unseen = graphs.filter(g => g.family === 'archipelago');
  assert(train.length && fresh.length && unseen.length);
  const imitation = fit(train, keys, false);
  const visual = fit(train, keys, true);
  const predict = model => c => sum(keys.map(k => c.f[k] * model.coefficients[k]));
  const assess = rows => ({
    // The exact planner choice is always first, including viewport overrides.
    rules: aggregate(rows, () => 0),
    imitation: aggregate(rows, predict(imitation)),
    visual: aggregate(rows, predict(visual)),
    oracleImitation: aggregate(rows, c => c.loss.err)
  });
  return {
    format: 1,
    observationsSHA256: createHash('sha256').update(data).digest('hex'),
    candidateGraphs: graphs.length,
    trainingGraphs: train.length,
    models: { imitation, visual },
    freshSeeds: assess(fresh),
    unseenFamily: assess(unseen),
    combinedEvaluation: assess([...fresh, ...unseen])
  };
}

if (require.main === module) {
  const filename = process.argv[2];
  if (!filename) throw Error('Specify rank-candidates.jsonl.gz');
  const bytes = fs.readFileSync(filename);
  const report = run(filename.endsWith('.gz') ? zlib.gunzipSync(bytes) : bytes);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
module.exports = { run, loss };
