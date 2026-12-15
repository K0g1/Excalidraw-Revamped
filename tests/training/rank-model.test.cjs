'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { run } = require('./rank-model.cjs');
const { makeCase } = require('../fixtures/organize-corpus.cjs');
const { instrumentedSolver, collect, targetLoss } = require('./rank-candidates.cjs');

test('candidate study measures a real graph without mutating it or the installed solver', () => {
  const graph = makeCase({ family:'canopy', size:29, seed:21, scramble:'scatter', labels:false });
  const original = structuredClone(graph);
  const old = globalThis.RevampedOrganizeLayout;
  const row = collect(graph, instrumentedSolver());
  assert.equal(globalThis.RevampedOrganizeLayout, old);
  assert.deepEqual(graph, original);
  assert(row.choices.length >= 2);
  assert(row.choices.every(c => Number.isFinite(c.loss.err)));
  assert.equal(targetLoss(graph, graph.target).err, 0);
  const reversed = structuredClone(graph.target);
  for (const box of reversed.positions) box.x = -box.x - box.width + 90;
  assert(targetLoss(graph, reversed).err < 1e-10);
});

test('fresh-seed and unseen-family targets do not leak into model fitting', () => {
  function rows(x) {
    return Buffer.from([['canopy',22],['spine',33],['archipelago',21]].map(([family,seed],i)=>
      JSON.stringify({id:family, family,seed, choices:[0,1].map(j => ({
        f:{w:j},loss:{err:i && x ? 1-j : j,near:.5},base:j,
        raw:{cross:0,bends:0,shared:0,edges:1,cohesion:1,fit:1}
      }))})).join('\n'));
  }
  const original = run(rows(false)), flipped = run(rows(true));
  assert.deepEqual(original.models, flipped.models);
  assert.equal(original.trainingGraphs, 1);
  assert.equal(original.combinedEvaluation.rules.graphs, 2);
  assert.notEqual(original.combinedEvaluation.imitation.geometricError,
    flipped.combinedEvaluation.imitation.geometricError);
});
