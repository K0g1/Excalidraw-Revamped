// This file deliberately never loads or executes an Organize implementation.
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {make,benchmark,parse,validWitness,compare,labelEffect}=require('./challenge.cjs');
const {evaluate}=require('../fixtures/organize-measures.cjs');
const {topology}=require('../benchmark-organize.cjs');

for(const family of ['stitch','iris']) {
  test(family+': exact sizes, connected simple graphs, clear labelled witnesses',()=>{
    for(const size of [8,9,10,11,12,13,14,17,33,97,100,149,150,151,313,1139,1140]) {
      const {input,target,id}=make({family,size,seed:5-size,labels:true});
      assert.equal(input.nodes.length,size);
      assert.equal(new Set(input.nodes.map(n=>n.id)).size,size);
      const pairs=new Set();
      for(const {source,target} of input.edges) {
        assert.notEqual(source,target);
        pairs.add([source,target].sort().join('/'));
      }
      assert.equal(pairs.size,input.edges.length);
      assert.doesNotThrow(()=>topology(input)); // also checks connectedness
      const m=evaluate(input,target);
      assert.ok(validWitness(m),id);
      assert.equal(m.labels,Math.round(m.edges*.25));
      assert.equal(m.bends,0);
      assert.equal(m.crampedPct,0);
      assert.ok(input.nodes.every(n=>n.label && n.width>=4*n.fontSize && n.height>=2*n.fontSize));
      assert.ok(input.edges.filter(e=>e.label).every(e=>e.caption && e.label.height>=28));
    }
  });

  test(family+': changing labels or scramble never changes the underlying graph',()=>{
    const spec={family,size:107,seed:183};
    const a=make(spec),b=make({...spec,labels:true}),c=make({...spec,scramble:'clean'});
    assert.deepEqual(make(spec),a);
    assert.deepEqual(a.target,b.target);
    assert.deepEqual(a.target,c.target);
    assert.deepEqual(a.input.nodes,b.input.nodes);
    assert.deepEqual(a.input.edges,c.input.edges);
    assert.notDeepEqual(a.input.nodes,c.input.nodes);
    assert.deepEqual(a.input.edges,b.input.edges.map(({id,source,target,strokeWidth})=>
      ({id,source,target,strokeWidth})));
    assert.equal(topology(a.input),topology(c.input));
    assert.notEqual(topology(a.input),topology(make({...spec,seed:184}).input));
    assert.ok(new Set(a.input.nodes.map(n=>n.fontSize)).size>10);
    assert.ok(new Set(a.input.nodes.map(n=>n.type)).size===3);
  });
}

test('frozen target-only schedule counts graphs separately from paired variants',()=>{
  const report=benchmark();
  assert.deepEqual(report.coverage,{graphs:20,topologyLowerBound:20,pairs:148,baselineEligible:72});
  assert.deepEqual(report.failures,[]);
  assert.equal(report.summary.target.safe,148);
  assert.equal(report.byScramble.clean.target.allRetained,36);
  assert.equal(report.summary.target.allRetained,36);
  assert.equal(report.bySize[1140].target.safe,4);
  assert.equal(report.byLabels.labelled.target.safe,74);
  assert.equal(report.byLabels.unlabelled.target.safe,74);
  assert.equal(new Set(report.records.map(r=>r.id)).size,148);
  assert.ok(report.records.every(r=>validWitness(r.target) && !r.actual && !r.baseline));
  for(const family of Object.keys(report.groups)) {
    const ms=report.records.filter(r=>r.family===family).map(r=>r.target);
    assert.ok(new Set(ms.map(m=>m.hubDegree)).size>=3);
    const densities=ms.map(m=>m.edges/m.nodes);
    assert.ok(Math.max(...densities)-Math.min(...densities)>.25);
  }
});

test('refusals and violations are never counted as zero-cost wins',()=>{
  const safe={ok:true,safe:true,crossings:3,meanLength:140,bends:2};
  const bad={ok:true,safe:false,crossings:0},refused={ok:false,safe:false};
  const c=compare([{actual:safe,baseline:{...safe,crossings:5}},
    {actual:safe,baseline:bad},{actual:bad,baseline:refused},{actual:refused,baseline:safe},
    {actual:safe,baselineSkipped:'labelled'}]);
  assert.deepEqual([c.pairs,c.safePairs,c.actualOnlySafe,c.baselineOnlySafe,c.neitherSafe],[4,1,1,1,1]);
  assert.equal(c.deltaActualMinusBaseline.crossings.meanChange,-2);
  assert.equal(c.deltaActualMinusBaseline.bends.equal,1);
  assert.equal(compare([]).deltaActualMinusBaseline.meanLength.meanChange,null);
});

test('label effects match the same scramble and keep unsafe twins out of geometry',()=>{
  const r={family:'iris',size:45,seed:3,scramble:'scatter'};
  const a=labelEffect([{...r,labels:3,actual:{safe:true,crossings:6}},
    {...r,labels:0,scramble:'clean',actual:{safe:true,crossings:0}},
    {...r,labels:0,actual:{safe:true,crossings:4}},
    {...r,labels:3,scramble:'clean',actual:{safe:false,crossings:0}}]);
  assert.deepEqual([a.pairs,a.safePairs,a.labelledOnlySafe,a.unlabelledOnlySafe],[2,1,0,1]);
  assert.equal(a.deltaLabelledMinusUnlabelled.crossings.meanChange,2);
  assert.equal(a.deltaLabelledMinusUnlabelled.crossings.labelledMean,6);
});

test('CLI requires an explicit mode and validates the entire schedule before loading modules',()=>{
  for(const args of [[],['--baseline=x'],['--target-only','--engine=x'],['--target-only','--baseline=x'],
    ['--target-only','--sizes=7'],['--target-only','--sizes=1141'],['--target-only','--scrambles=oops']])
    assert.throws(()=>parse(args));
  const opts=parse(['--target-only','--sizes=8,8,16','--seeds=-12','--scrambles=clean,pile']);
  assert.equal(benchmark({batches:opts.batches}).records.length,16);
});
