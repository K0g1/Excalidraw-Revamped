#!/usr/bin/env node
/* Independent black-box comparison against the actual prior engine, not a screenshot
   oracle for the hand-drawn renderer. Deliberately new motifs and dimensions, seeded at
   acceptance-design time. CLI: node THIS --old=/.../v03/organize-layout.js
   --new=/.../v04/organize-layout.js --out=/tmp/qa [--support=/.../map-corpus.cjs] */
'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const args=Object.fromEntries(process.argv.slice(2).map(a=>{let i=a.indexOf('=');return [a.slice(2,i),a.slice(i+1)];})),mapOracle=require(path.resolve(args.support||path.join(__dirname,'map-corpus.cjs')));
const engine=p=>require(path.resolve(p)).layoutMindmap;
const rand=seed=>{let x=seed%2147483647;return ()=> (x=x*16807%2147483647)/2147483647;};
const motifs={
  'seminar':(add)=>{for(let g=1;g<5;g++){add(0,g);for(let j=1;j<5;j++)add(g,4*g+j);}add(7,13);add(10,19);},
  'lateral':(add)=>{for(let i=0;i<6;i++){add(i,i+1);add(i+7,i+8);add(i,i+7);}add(6,13);},
  'reserve':(add)=>{for(let k=0;k<3;k++)for(let j=1;j<6;j++)add(k*6,k*6+j);add(0,6);add(6,12);},
  'cycle-chords':(add)=>{const n=13;for(let i=0;i<n;i++){add(i,(i+1)%n);if(i%4===0)add(i,(i+4)%n);}},
  'shallow':(add)=>{for(let i=1;i<20;i++)add(Math.floor((i-1)/4),i);},
  'causal-diamond':(add)=>{for(let g=0;g<4;g++){const z=3*g;add(z,z+1);add(z,z+2);add(z+1,z+3);add(z+2,z+3);}},
  'fundamental':(add)=>{for(let i=1;i<17;i++)add(i%4?0:Math.max(i-1,0),i);},
  'varied-chain':(add)=>{for(let i=0;i<17;i++){add(i,i+1);if(i%3===0)add(i,18+i/3);}},
};
function scene(motif,seed) {
 const edges=[],nodes=[],r=rand(seed);let n=0;
 motifs[motif]((a,b)=>{n=Math.max(n,a+1,b+1);edges.push({id:'r'+edges.length,source:'p'+a,target:'p'+b});});
 for(let i=0;i<n;i++){nodes.push({id:'p'+i,type:'rectangle',x:Math.round( (r()-.50)*230),y:Math.round((r()-.65)*230),
 width:i%7===6?175+Math.round(r()*55):82+Math.round(r()*49),height:36+Math.round(r()*34),
 fontSize:i===0?29:i%5===1?23:14+Math.round(r()*3),label:i?'Review '+i:'Topic overview'});}
 return {name:motif+'-'+seed,nodes,edges,obstacles:[],hub:'p0'};
}
const median=xs=>{xs=xs.toSorted((a,b)=>a-b);return xs.length%2?xs[(xs.length-1)/2]:(xs[xs.length/2]+xs[xs.length/2-1])/2;};
const near=(a,b)=>Math.hypot(Math.max(a.x-b.x-b.width,b.x-a.x-a.width,0),Math.max(a.y-b.y-b.height,b.y-a.y-a.height,0));
const rnd=n=>Math.round(n*10)/10;
function score(g,o){
 const q=mapOracle.metric(g,o), ds=o.positions.map(a=>Math.min(...o.positions.filter(b=>a!==b).map(b=>near(a,b)))),k=0;
 const turns=o.routes.map(route=>{let a=route.points[0],b=null,ang=[];for(let i=1;i<route.points.length;i++){let t=route.points[i];if(Math.hypot(t[0]-a[0],t[1]-a[1])<.1)continue;
 let c=Math.atan2(t[1]-a[1],t[0]-a[0]);if(b!==null){let d=Math.abs(Math.atan2(Math.sin(c-b),Math.cos(c-b)));ang.push(d*180/Math.PI);}
 a=t;b=c;}return ang.filter(n=>n>=8).length;});
 const direct=turns.filter(n=>n===0).length;
 return {medianNearestBodyClearance:rnd(median(ds)),minimumBodyClearance:rnd(Math.min(...ds)),area:rnd(q.bounds.width*q.bounds.height),wire:rnd(q.edgeLength),crossings:q.properUnrelatedCrossings,penetrations:q.unrelatedBodyPenetrations,nodeOverlap:q.movableOverlaps,straight:direct,arrowCount:turns.length,bends:turns.reduce((a,b)=>a+b,0),vertices:q.segments,shared:q.sharedStrokeLength};
}
function run(g,fun){
 const a=fun(structuredClone(g));if(!a.ok)return {ok:false,reason:a.reason};
 const replay=fun({...structuredClone(g),nodes:g.nodes.map(n=>({...n,...a.positions.find(p=>p.id===n.id)}))});
 const shuffled=fun({...structuredClone(g),edges:[...g.edges].reverse(),nodes:[...g.nodes].reverse()});
 const eq=(x,y)=>x?.ok&&y?.ok&&JSON.stringify(mapOracle.stable(x))===JSON.stringify(mapOracle.stable(y));
 return {ok:true,repeat:eq(a,replay),order:eq(a,shuffled),metrics:score(g,a),drawing:a};
}
function render(g,pr){
 const rows=Object.entries(pr);let html='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="390" viewBox="0 0 1200 390"><rect width="100%" height="100%" fill="#fff"/>';
 for(let i=0;i<rows.length;i++){const [k,r]=rows[i];if(!r.ok)continue;const {positions:n,routes:l}=r.drawing;
 const mx=Math.min(...n.map(e=>e.x)),my=Math.min(...n.map(e=>e.y)),w=Math.max(...n.map(e=>e.x+e.width))-mx,h=Math.max(...n.map(e=>e.y+e.height))-my,s=Math.min(565/w,347/h),ox=i*600+15+(565-w*s)/2,oy=38+(342-h*s)/2;
 html+='<text x="'+(i*600+10)+'" y="20" font-family="sans-serif" font-size="15">'+k+' · '+g.name+' · '+r.metrics.straight+'/'+r.metrics.arrowCount+' direct</text><g transform="translate('+ox+','+oy+') scale('+s+') translate('+(-mx)+','+(-my)+')">';
 for(const e of l){const p=e.points;html+='<polyline fill="none" stroke="#4e5c73" stroke-width="2.4" points="'+p.map(o=>o.join(',')).join(' ')+'"/>';const z=p.at(-1),u=p.at(-2),a=Math.atan2(z[1]-u[1],z[0]-u[0]);html+='<path fill="none" stroke="#4e5c73" stroke-width="2" d="M '+(z[0]-Math.cos(a+.48)*9)+','+(z[1]-Math.sin(a+.48)*9)+' L '+z+' L '+(z[0]-Math.cos(a-.48)*9)+','+(z[1]-Math.sin(a-.48)*9)+'"/>';}
 for(const n1 of n){const tn=g.nodes.find(x=>x.id===n1.id);html+='<rect x="'+n1.x+'" y="'+n1.y+'" width="'+n1.width+'" height="'+n1.height+'" rx="5" fill="'+(n1.id==='p0'?'#d0e6ec':'#f1f3f8')+'" stroke="#78859b" stroke-width="2"/><text x="'+(n1.x+n1.width/2)+'" y="'+(n1.y+n1.height/2+4)+'" text-anchor="middle" font-family="sans-serif" fill="#263751" font-size="'+(tn.fontSize*.77)+'">'+tn.label+'</text>';}html+='</g>';}return html+'</svg>';
}
const old=engine(args.old),ne=engine(args.new),out=args.out;
if(out)fs.mkdirSync(out,{recursive:true});let rec=[];
for(const [i,m] of Object.keys(motifs).entries())for(const seed of [8761+i*31,82111+i*47]){
 const g=scene(m,seed),pair={prior:run(g,old),candidate:run(g,ne)};
 if(out&&(seed===8761+i*31))fs.writeFileSync(path.join(out,m+'.svg'),render(g,pair));
 for(const v of Object.values(pair))delete v.drawing;
 rec.push({id:g.name,...pair});
}
const invariantFailures=rec.filter(v=>!v.candidate.ok||!v.candidate.repeat||!v.candidate.order||v.candidate.metrics.nodeOverlap||v.candidate.metrics.penetrations).map(v=>v.id);
const pairs=rec.filter(v=>v.candidate.ok&&v.prior.ok);
function summary(key){const rows=pairs.map(r=>r[key].metrics);const sum=k=>rows.reduce((a,r)=>a+r[k],0);return {comparable:rows.length,arrows:sum('arrowCount'),direct:sum('straight'),meaningfulBends:sum('bends'),properCrossings:sum('crossings'),medianNearestGap:rnd(median(rows.map(q=>q.medianNearestBodyClearance))),medianArea:rnd(median(rows.map(q=>q.area))),medianWire:rnd(median(rows.map(q=>q.wire)))};}
const report={scope:'Deterministic pure engine outputs, independent of renderer (see separate native ink and UI gates). New seeded corpus; semantic bends ≥8 degrees; gap to nearest box computed in scene units. Geometrically constrained layouts need not all improve.',prior:summary('prior'),candidate:summary('candidate'),invariantFailures,scenes:rec};
if(out)fs.writeFileSync(path.join(out,'benchmark.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({prior:report.prior,candidate:report.candidate,invariantFailures},null,2));if(invariantFailures.length)process.exitCode=1;
