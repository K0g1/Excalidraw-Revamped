#!/usr/bin/env node
// Additional independent metamorphic assertions, including correct shape-outline coordinates.
const path=require('node:path'),assert=require('node:assert/strict');
const {layoutMindmap,limits}=require(path.resolve(process.argv[2]||path.join(__dirname,'../../extension/organize-layout.js')));
function scene(){const x=(-100),ns=['A','B','a1','a2','b1','b2'].map((id,i)=>({id,x:x+i*111.5,y:40+i*23,width:i===1?734:84,height:64,fontSize:i===0?36:14}));return {nodes:ns,edges:[['A','B'],['A','a1'],['A','a2'],['B','b1'],['B','b2']].map(([source,target],i)=>({id:'edge'+i,source,target})),obstacles:[]};}
const copy=x=>JSON.parse(JSON.stringify(x)),sort=x=>x.slice().sort((a,b)=>a.id.localeCompare(b.id,'en'));
function held(input,out,id){let a=input.nodes.find(v=>v.id===id),b=out.positions.find(v=>v.id===id);return a.x===b.x&&a.y===b.y;}
function once(g){const saved=JSON.stringify(g),o=layoutMindmap(g);assert.equal(JSON.stringify(g),saved,'mutated input');assert.ok(o.ok,o.reason);return o;}
const g=scene(),a=once(g);assert.ok(held(g,a,'A'),'larger type did not anchor an equal-degree, equal-closeness hub despite opposite box sizes');
const b=copy(g);b.nodes[0].width=1500;b.nodes[1].width=82;b.nodes[0].fontSize=14;b.nodes[1].fontSize=36;const b2=once(b);assert.ok(held(b,b2,'B'),'switching type sizes did not switch anchor');assert.ok(!held(b,b2,'A'),'visually huge low-font sibling outranked high-font peer');
const alt=copy(g);for(const n of alt.nodes)if(n.id!=='A'){n.x=120-n.x*4;n.y=(n.id.length===2?-19:65)+n.y*2;}const altOut=once(alt);assert.ok(held(alt,altOut,'A'));
for(const [typ,kind] of [['ellipse','elliptical'],['diamond','diamond']]){
 const m=scene();for(const n of m.nodes)n.type=typ;
 const o=once(m),P=new Map(o.positions.map(n=>[n.id,n])),E=new Map(m.edges.map(e=>[e.id,e]));
 for(const r of o.routes){const e=E.get(r.id);for(const [p,id] of [[r.points[0],e.source],[r.points.at(-1),e.target]]){const n=P.get(id),dx=Math.abs(p[0]-(n.x+n.width/2))/(n.width/2),dy=Math.abs(p[1]-(n.y+n.height/2))/(n.height/2);
 const d=typ==='ellipse'?Math.hypot(dx,dy):dx+dy;assert.ok(Math.abs(d-1)<.0001,kind+' endpoint off actual outline: '+JSON.stringify([id,d]));}}
}
const limit={nodes:Array.from({length:limits.nodes+1},(_,i)=>({id:'q'+i,x:i,y:0,width:10,height:10,fontSize:15})),edges:[]};const clipped=layoutMindmap(limit);assert.ok(!clipped.ok&&Array.isArray(clipped.positions)&&!clipped.positions.length,'over-limit fixture created partial scene');
const bad=scene();bad.edges[0].source='does-not-exist';const badO=layoutMindmap(bad);assert.ok(!badO.ok&&!badO.positions.length,'invalid binding mutated scene');
console.log('PASS: symmetric font-vs-box-size inversion, frozen high-degree anchors across scramble, immutable input, all ellipse and diamond endpoints meet real outlines, oversize/dangling binding fail closed.');

