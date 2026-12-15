#!/usr/bin/env node
/* Reproduce the release sweep with the packaged solver and ordinary Node.
 * No downloaded corpora, npm packages, network services or wall-time scores. */
'use strict';
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {deepStrictEqual}=require('node:assert/strict');
const {spawnSync}=require('node:child_process');

const previous='ac4af462d538340f0023a39bf9dc83c5a02eca425a9cd1163461bde9d3401286';
const batches=[
  ['comparison','train','35,100,118,135','13..18','scatter,permute,pile,perturb','false',true],
  ['reserved','holdout','8,36,72,98,114,135,220','41..43','scatter,pile,perturb','false',true],
  ['reserved-labels','holdout','8,36,72,98,114,135,220','41..43','scatter,pile,perturb','true'],
  ['reserved-large','holdout','342,570,1140','44,47','scatter,pile','.10'],
  ['stress','stress','19,36,81,107,114,127,220','5..7','pile,squash,branches','both'],
  ['many-labels','varied','8,52,114,158','50..52','branches,permute','.45'],
  ['retention','train','36,72,114,128','260..263','clean','both'],
  ...['train','stress','varied'].map(split=>
    ['scale-'+split,split,'2,5,36,72,114,228,342,456,570,912,1140,1280,1536','17','scatter,pile','.03'])
];
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
function compact(report){
  const {options,coverage,summary,paired,records,failures}=report;
  const strip=({ms,...values})=>values;
  const current=strip(summary.actual);
  const result={options,coverage,current,failures};
  if(summary.baseline){
    result.baseline=strip(summary.baseline);
    const {crossings,bends,meanLength,crampedPct}=paired.deltaActualMinusBaseline;
    result.delta={crossings,bends,meanLength,crampedPct};
  }
  if(options.scrambles[0]==='clean')result.unchangedPositions=
    records.filter(r=>r.actual.safe&&r.actual.movedNodes===0).length;
  return result;
}
function main(argv){
  let engine=join(__dirname,'../../extension/organize-layout.js'),baseline,only,check=false;
  for(const arg of argv){
    if(arg==='--check')check=true;
    else if(arg.startsWith('--engine='))engine=resolve(arg.slice(9));
    else if(arg.startsWith('--baseline='))baseline=resolve(arg.slice(11));
    else if(arg.startsWith('--only='))only=arg.slice(7);
    else throw Error('Use --engine=FILE, --baseline=FILE, --only=NAME or --check');
  }
  if(only!==undefined&&!batches.some(b=>b[0]===only))throw Error('Unknown batch: '+only);
  if(baseline&&digest(baseline)!==previous)throw Error('Expected the original v0.7.0 organize-layout.js');
  const result={schema:1,solverSha256:digest(engine),runs:{}};
  const expected=check&&JSON.parse(readFileSync(join(__dirname,'validation.json'),'utf8'));
  if(check)deepStrictEqual(result.solverSha256,expected.solverSha256,'Planner differs from the recorded release');
  let failed=false;
  for(const [name,split,sizes,seeds,scrambles,labels,compare] of batches){
    if(only&&name!==only)continue;
    const options=['--engine='+engine,'--split='+split,'--sizes='+sizes,'--seeds='+seeds,
      '--scrambles='+scrambles,'--labels='+labels,'--json'];
    if(compare&&baseline){
      options.push('--baseline='+baseline);
      result.baselineSha256=previous;
      if(check)deepStrictEqual(expected.baselineSha256,previous);
    }
    const cmd=spawnSync(process.execPath,['--max-old-space-size=350',join(__dirname,'../benchmark-organize.cjs'),...options],
      {encoding:'utf8',maxBuffer:16*1024*1024});
    if(cmd.error||![0,1].includes(cmd.status)||!cmd.stdout)throw cmd.error||Error(cmd.stderr||'Benchmark failed');
    if(result.solverSha256!==digest(engine))throw Error('Planner changed during '+name);
    const batch=compact(JSON.parse(cmd.stdout));
    if(cmd.status||batch.failures.length)failed=true;
    console.error(name,batch.current.safe+'/'+batch.current.total,'safe');
    if(check){
      const wanted=expected.runs[name];
      if(!baseline){delete wanted.baseline;delete wanted.delta;}
      deepStrictEqual(batch,wanted,name+' differs from the recorded release');
    }
    result.runs[name]=batch;
  }
  if(failed)process.exitCode=1;
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
}
if(require.main===module)main(process.argv.slice(2));

