'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {templates,encode,replay}=require('./export-corpus.cjs');
const {makeCase,TRAIN,STRESS,VARIED,HOLDOUT,ALL_SCRAMBLES}=require('../fixtures/organize-corpus.cjs');

test('public template catalog has no duplicates or holdout graphs',()=>{
  const ids=new Set(), rank=[],comparison=[];
  for(const spec of templates()) {
    const key=[spec.family,spec.size,spec.seed].join('/');
    assert.ok(!HOLDOUT.includes(spec.family));
    assert.ok(!ids.has(key),key);
    ids.add(key);
    if(spec.group==='rank') rank.push(spec);
    if(spec.group==='comparison') comparison.push(spec);
  }
  assert.equal(rank.length,320);
  assert.equal(comparison.length,120);
  for(const family of [...TRAIN,...STRESS,...VARIED])
    for(const size of [2,5,114,228,570,1140,1536]) assert.ok(ids.has([family,size,17].join('/')));
});

test('archive replays every start and exact routes without running a planner',()=>{
  for(const family of [...TRAIN,...STRESS,...VARIED]) {
    const spec={family,size:15,seed:17,labels:true};
    const row=JSON.parse(JSON.stringify(encode(makeCase({...spec,scramble:'clean'}),'test')));
    for(const scramble of ALL_SCRAMBLES) {
      assert.deepEqual(replay(row,scramble),makeCase({...spec,scramble}));
      assert.deepEqual(replay(row,scramble,true),makeCase({...spec,scramble,labels:false}));
    }
  }
});
