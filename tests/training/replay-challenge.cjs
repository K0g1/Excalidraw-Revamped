#!/usr/bin/env node
// Exercise the two independent synthetic families and compare deterministic
// geometry only. Timings depend on the host and are never a scoring feature.
'use strict';
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {join,resolve}=require('node:path');
const {deepStrictEqual}=require('node:assert/strict');
const challenge=require('./challenge.cjs');

function report(engine,baseline) {
  const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
  if(baseline&&hash(baseline)!=='ac4af462d538340f0023a39bf9dc83c5a02eca425a9cd1163461bde9d3401286')
    throw Error('Use the planner from the v0.7.0 release for the baseline');
  const load=file=>{
    const mod=require(file);
    const solver=typeof mod==='function'?mod:mod.layoutMindmap;
    if(typeof solver!=='function')throw Error('Expected layoutMindmap');
    return solver;
  };
  const solverSha256=hash(engine);
  const {schema,batches,coverage,summary,paired,labelEffect,groups,byScramble,bySize,failures,baselineFailures}=
    challenge.benchmark({engine:load(engine),baseline:baseline&&load(baseline)});
  const withoutTimings=({ms,...data})=>data;
  const brief=rows=>Object.fromEntries(Object.entries(rows).map(([key,{actual:a}])=>
    [key,{total:a.total,safe:a.safe,unchanged:a.allRetained,...a.safeCounts,
      meanLength:a.safeMeans.meanLength,cohesionPct:a.safeMeans.cohesionPct}]));
  if(solverSha256!==hash(engine))throw Error('Planner changed during the challenge replay');
  const result={schema,challengeSha256:hash(join(__dirname,'challenge.cjs')),solverSha256,
    batches,coverage,target:withoutTimings(summary.target),current:withoutTimings(summary.actual),
    groups:brief(groups),byScramble:brief(byScramble),bySize:brief(bySize),labelEffect,failures};
  if(baseline)result.comparison={baselineSha256:hash(baseline),baseline:withoutTimings(summary.baseline),
    paired,baselineFailures};
  return result;
}
if(require.main===module){
  let engine=join(__dirname,'../../extension/organize-layout.js'),baseline,check=false;
  for(const arg of process.argv.slice(2)){
    if(arg==='--check')check=true;
    else if(arg.startsWith('--engine='))engine=resolve(arg.slice(9));
    else if(arg.startsWith('--baseline='))baseline=resolve(arg.slice(11));
    else throw Error('Use --engine=FILE, --baseline=FILE or --check');
  }
  const actual=report(engine,baseline);
  if(check){
    const expected=JSON.parse(readFileSync(join(__dirname,'challenge-report.json'),'utf8'));
    if(!baseline)delete expected.comparison;
    deepStrictEqual(actual,expected);
  }
  process.stdout.write(JSON.stringify(actual,null,2)+'\n');
  if(actual.failures.length||actual.comparison?.baselineFailures.length)process.exitCode=1;
}
