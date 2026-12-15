#!/usr/bin/env node
// Replay the independently generated comparison controls. Only load a
// specific historical release as a baseline; never fetch source from the web.
"use strict";
const {readFileSync}=require("node:fs");
const {createHash}=require("node:crypto");
const {resolve,join}=require("node:path");
const {deepStrictEqual}=require("node:assert");
const {ray,scrambleControl}=require("../fixtures/organize-corpus.cjs");
const {labelBox,evaluate}=require("../fixtures/organize-measures.cjs");
const {topology}=require("../benchmark-organize.cjs");
const {benchmark}=require("./transfer.cjs");
const digest=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
const opts=process.argv.slice(2);
const requested=opts.find(v=>v.startsWith("--engine="))?.slice(9);
const solver=requested?resolve(requested):join(__dirname,"../../extension/organize-layout.js");
const file=opts.find(v=>v.startsWith("--baseline="))?.slice(11);
if(opts.length!==Number(!!file)+Number(!!requested)+Number(opts.includes("--check")))
  throw Error("Use --engine=FILE, --baseline=FILE or --check");
const old=file&&resolve(file);
if(old&&digest(old)!=="ac4af462d538340f0023a39bf9dc83c5a02eca425a9cd1163461bde9d3401286")
  throw Error("Use organize-layout.js from the v0.7.0 release");
const solverSha256=digest(solver);
const current=benchmark({ray,scrambleControl,labelBox,evaluate,topology},require(solver).layoutMindmap,
  old&&require(old).layoutMindmap);
if(solverSha256!==digest(solver))throw Error("Planner changed during the transfer replay");
const record={solverSha256,...(old?{baselineSha256:digest(old)}:{}),...current};
const line=JSON.stringify(record,(_,v)=>typeof v==="number"?Number(v.toFixed(5)):v);
if(opts.includes("--check")){
  const expected=JSON.parse(readFileSync(join(__dirname,"transfer-report.json")));
  if(!old){
    delete expected.baselineSha256;
    for(const group of [expected.summary,expected.clean,...Object.values(expected.byFamily)]){
      delete group.baseline;delete group.actualVsBaseline;
    }
    for(const row of expected.records)delete row.baseline;
  }
  deepStrictEqual(JSON.parse(line),expected);
}
process.stdout.write(line+"\n");
if(record.failures.length||record.baselineFailures.length)process.exitCode=1;

