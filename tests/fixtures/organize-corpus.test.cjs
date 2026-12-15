'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {TRAIN,HOLDOUT,STRESS,VARIED,SHOWCASE,ALL_SCRAMBLES,makeCase,cases,evaluate}=require('./organize-corpus.cjs');
const {labelBox}=require('./organize-measures.cjs');

test('all procedural controls have complete, clear targets with intended connectivity',()=>{
  const families=new Set();
  for(const c of cases({split:'all',sizes:[28],scrambles:['scatter'],labels:true})) {
    families.add(c.family);
    const m=evaluate(c.input,c.target);
    assert.equal(m.safe,true,c.id);
    assert.equal(m.crossings+m.incidentCrossings+m.contacts+m.sharedLength,0,c.id);
    assert.equal(m.bends>0,c.family==='feedback');
    assert.ok(m.labels>0 && m.nearestMedian>0,c.id);
    const adj=new Map(c.input.nodes.map(n=>[n.id,[]]));
    for(const {source:a,target:b} of c.input.edges) {
      adj.get(a).push(b);adj.get(b).push(a);
    }
    const seen=new Set([c.input.nodes[0].id]);
    for(const k of seen) for(const other of adj.get(k)) seen.add(other);
    assert.equal(seen.size===c.size,c.family!=='islets',c.id);
  }
  assert.equal(families.size,TRAIN.length+HOLDOUT.length+STRESS.length+VARIED.length+SHOWCASE.length);
});

test('scrambles preserve typography, bindings and the same independent target',()=>{
  const spec={families:['archipelago'],seeds:[17],sizes:[42],scrambles:ALL_SCRAMBLES};
  const batch=[...cases(spec)], first=batch[0];
  assert.equal(batch.length,ALL_SCRAMBLES.length);
  const metadata=c=>c.input.nodes.map(({x,y,...n})=>n);
  for(const c of batch) {
    assert.deepEqual(c,makeCase(c));
    assert.deepEqual(metadata(c),metadata(first));
    assert.deepEqual(c.input.edges,first.input.edges);
    assert.deepEqual(c.target,first.target);
    if(c!==first) assert.notDeepEqual(c.input.nodes,first.input.nodes);
  }
  const labelled=makeCase({...first,labels:true});
  assert.deepEqual(labelled.target,first.target);
  assert.deepEqual(labelled.input.nodes,first.input.nodes);
  assert.notDeepEqual(makeCase({...first,seed:18}).target,first.target);
  first.input.edges[0].source='changed';
  assert.notEqual(batch[1].input.edges[0].source,'changed');
  const tiny=[...cases({families:['canopy'],sizes:[6],seeds:[1,2,3,4,5],
    scrambles:['perturb','clean']})];
  for(let i=0;i<tiny.length;i+=2) assert.notDeepEqual(tiny[i].input.nodes,tiny[i+1].input.nodes);
});

const rect=(id,x,y)=>({id,x,y,width:40,height:20,type:'rectangle',fontSize:20,strokeWidth:2});
const line=(id,source,target)=>({id,source,target,strokeWidth:4});
test('proper crossings, multipoint arrows, shared tracks and invalid results are distinct',()=>{
  const nodes=[rect('a',0,0),rect('b',200,0),rect('c',100,-100),rect('d',100,100)];
  const input={nodes,edges:[line('ab','a','b'),line('cd','c','d')]};
  const r={ok:true,positions:nodes,routes:[
    {id:'ab',points:[[40,10],[200,10]]},{id:'cd',points:[[120,-80],[120,100]]}]};
  const m=evaluate(input,r);
  assert.equal(m.crossings,1);
  assert.equal(m.incidentCrossings+m.bends+m.sharedLength,0);
  assert.equal(m.wire,340);
  for(const e of input.edges) e.label={width:40,height:20};
  const clash=evaluate(input,r);
  assert.equal(clash.labelLabelHits,1);
  assert.equal(clash.labelLineHits,2);
  assert.equal(clash.safe,false);
  for(const e of input.edges) delete e.label;
  r.routes[1].points=[[120,-80],[120,10],[170,10],[120,100]];
  const shared=evaluate(input,r);
  assert.equal(shared.bentRoutes,1);
  assert.equal(shared.bends,2);
  assert.equal(shared.sharedLength,50);
  assert.equal(shared.crossings,0);
  r.routes[0].points.reverse();
  assert.equal(evaluate(input,r).portErrors,1);
  r.routes.pop();
  assert.equal(evaluate(input,r).ok,false);
});

test('captions, binding gaps and conservative stroke envelopes catch off-centre hits',()=>{
  const e={...line('ab','a','b'),label:{width:40,height:40},startGap:18,endGap:4};
  const p=[[40,10],[200,10]];
  assert.equal(labelBox(e,p).x,107);
  assert.equal(labelBox(e,[p[0],[130,-30],p[1]]).y,-50);
  assert.equal(labelBox(e,[p[0],[80,-30],[120,10],p[1]]).x,80);
  const nodes=[rect('a',0,0),rect('b',200,0),rect('c',100,26)];
  const input={nodes,edges:[e]}, r={ok:true,positions:nodes,routes:[{id:e.id,points:p}]};
  const m=evaluate(input,r);
  assert.equal(m.labelBoxHits,1);
  assert.equal(m.bodyHits+m.inkHits,0);
  assert.equal(m.safe,false);
  delete e.label;
  nodes[2].y=12;
  const near=evaluate(input,r);
  assert.equal(near.bodyHits,0);
  assert.equal(near.inkHits,1);
  nodes[2].y=9;
  assert.equal(evaluate(input,r).bodyHits,1);
});

test('prominent link cohorts require two headings, while stroke is independent',()=>{
  const a=rect('a',0,0),b=rect('b',500,0),c=rect('c',600,0),d=rect('d',720,0);
  a.fontSize=b.fontSize=50;
  const input={nodes:[a,b,c,d],edges:[line('ab','a','b'),{...line('cd','c','d'),strokeWidth:2}]};
  const r={ok:true,positions:input.nodes,routes:[
    {id:'ab',points:[[40,10],[500,10]]},{id:'cd',points:[[640,10],[720,10]]}]};
  const m=evaluate(input,r);
  assert.equal(m.headlineMean,460);
  assert.equal(m.secondaryMean,80);
  assert.ok(m.weightedMean>m.meanLength);
  b.fontSize=20;
  const mixed=evaluate(input,r);
  assert.equal(mixed.headlineLinks,0);
  assert.equal(mixed.heavyMean,460);
  assert.ok(mixed.weightedMean<m.weightedMean);
});
