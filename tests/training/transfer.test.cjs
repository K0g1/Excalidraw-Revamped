// Check the independent targets without loading a planner.
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {cases,benchmark}=require('./transfer.cjs');
const {ray,scrambleControl}=require('../fixtures/organize-corpus.cjs');
const {evaluate,labelBox}=require('../fixtures/organize-measures.cjs');
const {topology}=require('../benchmark-organize.cjs');
const first=require('./transfer-first.json');
const helpers={ray,scrambleControl,evaluate,labelBox,topology};

test('transfer controls are identical to the first blind batch and every witness remains feasible',()=>{
  const check=benchmark(helpers);
  assert.equal(check.fixturesSHA256,first.fixturesSHA256);
  assert.deepEqual(check.coverage,{cases:96,graphs:48,topologyLowerBound:45,baselineEligible:42});
  assert.equal(check.summary.target.safe,96);
  assert.equal(check.summary.target.clear,96);
  assert.deepEqual(check.failures,[]);
  assert.deepEqual(check.records.map(r=>r.id),first.records.map(r=>r.id));
});
test('caption twins keep the same scrambled nodes, edges and witness geometry',()=>{
  let plain,seen=0;
  for(const c of cases(helpers)){
    if(c.id.endsWith('/plain')){
      assert.equal(plain,undefined);
      plain=c;
      continue;
    }
    assert.ok(plain&&c.id===plain.id.replace('/plain','/captioned'));
    assert.deepEqual(c.input.nodes,plain.input.nodes);
    assert.ok(c.input.edges.some(e=>e.label&&e.caption));
    assert.deepEqual(c.input.edges.map(({label,caption,...e})=>e),plain.input.edges);
    assert.deepEqual(c.target,plain.target);
    plain=undefined;
    seen++;
  }
  assert.equal(seen,48);
  assert.equal(plain,undefined);
});
