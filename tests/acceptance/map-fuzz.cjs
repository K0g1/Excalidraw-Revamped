#!/usr/bin/env node
/* Repeatable property sweep for eligible, obstacle-free trees and cyclic graphs.
 * --out=FILENAME captures compact JSON. --engine=PATH selects the candidate.
 * No runtime/library hooks; checking actual returned geometry through the independent oracle. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {metric,stable}=require('./map-corpus.cjs');
const args=Object.fromEntries(process.argv.slice(2).map(x=>{const i=x.indexOf('=');return i<0?[x,true]:[x.slice(0,i),x.slice(i+1)];}));
const {layoutMindmap}=require(path.resolve(args['--engine']||path.join(__dirname,'../../extension/organize-layout.js')));
const rand32=x=>{let s=x>>>0;return ()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296;};},cp=x=>JSON.parse(JSON.stringify(x));
function graph(shape,seed,n,nEdge=0,spread=1){
 const r=rand32(seed),nodes=Array.from({length:n},(_,i)=>({id:'item-'+String(i).padStart(4,'0'),type:'rectangle',x:r()*820-365,y:r()*610-265,width:42+Math.round(r()*(i%6===0?260:86))*spread,height:26+Math.round(r()*(i%9===2?90:35))*spread,fontSize:11+Math.round(r()*23)})),edges=[],pairs=new Set();
 function add(a,b){if(a===b||pairs.has([Math.min(a,b),Math.max(a,b)].join('/')))return false;pairs.add([Math.min(a,b),Math.max(a,b)].join('/'));if(r()<.42)[a,b]=[b,a];edges.push({id:'w'+String(edges.length).padStart(4,'0'),source:nodes[a].id,target:nodes[b].id});return true;}
 for(let i=1;i<n;i++){let a=shape==='chain'?i-1:shape==='comb'?(i%2?Math.max(0,i-2):i-1):shape==='star'?0:shape==='shallow'?Math.floor(r()*Math.ceil(Math.sqrt(i))):Math.floor(r()*i);add(a,i);}
 for(let k=0;k<nEdge;){if(add(Math.floor(r()*n),Math.floor(r()*n)))k++;}
 return {name:shape+'-'+seed+'-'+n,nodes,edges,obstacles:[],tree:nEdge===0};
}
const gs=[];for(let s=1;s<=7;s++){for(const t of ['random','chain','comb','shallow','star']){const n=13+(s*17)%78;gs.push(graph(t,8311+s,n));}gs.push(graph('random',700+s,31+s,4+s));}
gs.push(graph('chain',1349,500));gs.push(graph('comb',1350,256));gs.push(graph('star',1351,130));gs.push(graph('random',1352,150));gs.push(graph('random',1353,120,35));gs.push(graph('shallow',1354,90,0,2.3));
const rows=[],fail=[];for(const g of gs){
 const t=performance.now(),o=layoutMindmap(cp(g)),ms=+(performance.now()-t).toFixed(2),row={g:g.name,tree:g.tree,n:g.nodes.length,e:g.edges.length,ok:o.ok,reason:o.reason||null,ms};rows.push(row);
 if(!o.ok){fail.push([g.name,o.reason]);continue;}
 const next={...g,nodes:g.nodes.map(n=>({...n,...o.positions.find(p=>p.id===n.id)}))},r=layoutMindmap(next);const eq=r.ok&&JSON.stringify(stable(r))===JSON.stringify(stable(o));
 const shuffled=layoutMindmap({...g,nodes:[...g.nodes].reverse(),edges:[...g.edges].reverse()});const ord=shuffled.ok&&JSON.stringify(stable(shuffled))===JSON.stringify(stable(o));
 const m=metric(g,o);Object.assign(row,{repeat:eq,order:ord,overlaps:m.movableOverlaps,bodyHits:m.unrelatedBodyPenetrations,crossings:m.properUnrelatedCrossings,shared:m.sharedStrokeLength,aspect:+(Math.max(m.bounds.width,m.bounds.height)/Math.min(m.bounds.width,m.bounds.height)).toFixed(2)});
 if(!eq||!ord||m.movableOverlaps||m.unrelatedBodyPenetrations||g.tree&&m.properUnrelatedCrossings)fail.push([g.name,row]);
}
if(args['--out'])fs.writeFileSync(args['--out'],JSON.stringify({rows,failed:fail},null,2)+'\n');
console.log('TOTAL',rows.length,'succeeded',rows.filter(v=>v.ok).length,'invariant failures',fail.length,'tree crossings',rows.filter(x=>x.tree&&x.crossings>0).map(x=>[x.g,x.crossings]),'max aspect',rows.filter(x=>x.ok).sort((a,b)=>b.aspect-a.aspect).slice(0,4).map(x=>[x.g,x.aspect]),'max time',rows.slice().sort((a,b)=>b.ms-a.ms).slice(0,4).map(v=>[v.g,v.ms]),'failed',fail.slice(0,6));
if(fail.length)process.exitCode=1;

