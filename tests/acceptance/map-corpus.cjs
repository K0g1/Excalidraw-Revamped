#!/usr/bin/env node
/* Independent black-box oracle for the public Organize layout API.
 * Run: node tests/acceptance/map-corpus.cjs [--engine=PATH] [--out=DIR]
 * All inputs and measured outputs are synthetic. No network, dependencies, or real boards.
 * Does not use engine-reported metrics to score its geometry. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const args=Object.fromEntries(process.argv.slice(2).map(a=>{const i=a.indexOf('=');return i<0?[a,true]:[a.slice(0,i),a.slice(i+1)];}));
const EPS=1e-6;
const cmp=(a,b)=>a<b?-1:a>b?1:0, eq=(a,b)=>Math.abs(a-b)<=EPS, clone=x=>JSON.parse(JSON.stringify(x));
const rounded=x=>Math.round(x*100)/100;
const role={hub:['Study plan','What connects these ideas?'],a:['Sources','Evidence', 'First principles','Common pitfalls'],b:['Cross-check','Collect examples','Read diagrams','Compare models'],tiny:['Recall','Label','Model','Draft','Check','Apply']};
function rnd(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function shuffle(a,seed){const r=rnd(seed),b=a.slice();for(let i=b.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b;}
function node(id,w=92,h=44,font=18,label=id){return {id,x:0,y:0,width:w,height:h,fontSize:font,label,type:'rectangle'};}
function edge(source,target,id){return {id:id||source+'→'+target,source,target};}
function F(name,nodes,edges,extra={}){return {name,nodes,edges,obstacles:[],...extra};}
function scramble(f,seed,freezeRoot=false){
 const g=clone(f),r=rnd(seed);const scale=g.scrambleScale||Math.max(70,Math.sqrt(g.nodes.length)*34);
 for(const [i,n] of g.nodes.entries())if(!n.locked&&!(freezeRoot&&n.id===g.hub)){
   n.x=Math.round((r()-.52)*scale*2.8-(i%7===0?scale*.08:0));n.y=Math.round((r()-.48)*scale*1.65);
 }return g;
}
function corpus(){
 const tree=(name,N,fan,extra={})=>{const ns=[],es=[];for(let i=0;i<N;i++){
   const p=i?Math.floor((i-1)/fan):-1,id='n'+String(i).padStart(3,'0'),depth=i===0?0:(i<=fan?1:i<=fan*(fan+1)?2:3);
   const labels=depth===0?role.hub:depth===1?role.a:depth===2?role.b:role.tiny;
   const label=labels[i%labels.length]+(i?' '+String(i):'');
   ns.push(node(id,depth===0?135:depth===1?110:90,depth===0?61:44,depth===0?29:depth===1?23:16,label));
   if(p>=0)es.push(edge('n'+String(p).padStart(3,'0'),id));
 }return F(name,ns,es,{hub:ns[0].id,expectCollapse:true,...extra});};
 const study=tree('weighted-study-tree',13,3);
 const paradox=F('font-not-box-size',[node('large-type',96,66,35,'Lead idea'),node('link',110,90,17,'Context'),node('giant-box',594,180,12,'Footnote'),node('leaf-a',89,46,15,'Finding A'),node('leaf-b',89,46,15,'Finding B'),node('leaf-c',89,46,15,'Evidence')],[edge('large-type','link'),edge('link','giant-box'),edge('giant-box','leaf-a'),edge('large-type','leaf-b'),edge('leaf-c','leaf-b')],{hub:'large-type'});
 const star=F('hub-with-many-ports',[node('hub',124,106,28,'Protein families'),...Array.from({length:26},(_,i)=>node('leaf'+i,74+i%5*5,36,14,'Item '+i))],Array.from({length:26},(_,i)=>i%3===1?edge('leaf'+i,'hub'):edge('hub','leaf'+i)),{hub:'hub',expectCollapse:true});
 const k=F('nonplanar-K5',Array.from({length:5},(_,i)=>node('v'+i,100,52,22-i,'Concept '+String.fromCharCode(65+i))),[],{hub:'v0',nonplanar:true});for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)k.edges.push(edge('v'+i,'v'+j));
 const k33=F('nonplanar-K3-3',Array.from({length:6},(_,i)=>node('p'+i,72,48,18,'Pair '+i)),[],{nonplanar:true});for(let i=0;i<3;i++)for(let j=3;j<6;j++)k33.edges.push(edge('p'+i,'p'+j));
 const cycle=tree('cycles-and-diamond',19,2,{expectCollapse:false,hub:'n001'});cycle.edges.push(edge('n008','n001'),edge('n001','n000'),edge('n017','n004'),edge('n013','n002'),edge('n005','n016'),edge('n012','n014'));
 const forest=F('disconnected-and-isolates',[],[]);for(let g=0;g<4;g++){const t=tree('g',g+2,2);for(const n of t.nodes)forest.nodes.push({...n,id:'g'+g+n.id});for(const e of t.edges)forest.edges.push({id:'g'+g+e.id,source:'g'+g+e.source,target:'g'+g+e.target});}forest.nodes.push(node('standalone',98,37,17,'Independent'));
 const locked=tree('fixed-walls-and-locked-anchors',15,3,{expectCollapse:false});Object.assign(locked.nodes[0],{x:30,y:30,locked:true});Object.assign(locked.nodes[1],{x:550,y:270,locked:true});locked.obstacles=[{id:'wall',x:200,y:-40,width:45,height:199},{id:'locked-sticky',x:-190,y:40,width:89,height:126}];
 const long=F('multilingual-varied-aspects',[node('hub',140,66,28,'Lecture themes'),node('中文',160,82,22,'骨骼肌细胞 自我检测'),node('عربي',213,70,24,'ربط الأفكار الجديدة'),node('wrap',354,150,14,'A long original label requiring careful wrapping'),node('tall',70,214,20,'Tall multi-line label'),node('emoji',105,65,20,'👩🏽‍🔬 + 👨‍👩‍👦 + é'),node('small',62,36,12,'Small')],[edge('hub','中文'),edge('عربي','hub'),edge('hub','wrap'),edge('tall','عربي'),edge('emoji','hub'),edge('emoji','small')],{hub:'hub',expectCollapse:true});
 const big100=tree('100-node-tree',100,4),big500=tree('500-node-tree',500,4);
 const many=tree('dense-cyclic-mixed',47,3,{expectCollapse:false});const rand=rnd(74),pair=new Set(many.edges.map(e=>e.source+'/'+e.target));for(let i=0;i<42;i++){const a=many.nodes[Math.floor(rand()*47)].id,b=many.nodes[Math.floor(rand()*47)].id;if(a!==b&&!pair.has(a+'/'+b)){many.edges.push(edge(a,b));pair.add(a+'/'+b);}}
 const pin=F('fixed-endpoint-ports',[{...node('left',90,64,24,'Left fixed'),locked:true,x:-180,y:-5},{...node('right',100,70,20,'Right fixed'),locked:true,x:230,y:75},node('helper',94,48,15,'Other branch')],[{...edge('left','right'),startPort:[1,.25],endPort:[0,.75]},edge('right','helper')],{obstacles:[{id:'notice',x:0,y:-25,width:112,height:135}]});
 const duplicate=F('parallel-antiparallel-self-loop',[node('a',90,64,23,'Concept A'),node('b',95,74,20,'Concept B'),node('c',89,45,17,'Concept C')],[edge('a','b','ab1'),edge('a','b','ab2'),edge('b','a','ba'),edge('a','a','aa'),edge('c','b')],{allowUnsupportedEdges:true});
 const crowd=F('overlapping-fixed-impossible',[{...node('fixed-1'),x:10,y:10,locked:true},{...node('fixed-2'),x:20,y:20,locked:true},node('float')],[edge('fixed-1','float'),edge('float','fixed-2')],{intentionalFixedOverlap:true});
 return [study,paradox,star,k,k33,cycle,forest,locked,long,pin,duplicate,crowd,many,big100,big500];
}
function box(n){return {x:n.x,y:n.y,r:n.x+n.width,b:n.y+n.height};}
function centre(n){return [n.x+n.width/2,n.y+n.height/2];}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function overlaps(a,b){let A=box(a),B=box(b);return Math.min(A.r,B.r)-Math.max(A.x,B.x)>EPS&&Math.min(A.b,B.b)-Math.max(A.y,B.y)>EPS;}
function through(a,b,n){ // Liang–Barsky against a slightly inset open rectangle (tangencies are not penetrations).
 const x=[a[0],a[1]],d=[b[0]-a[0],b[1]-a[1]],lo=[n.x+1e-5,n.y+1e-5],hi=[n.x+n.width-1e-5,n.y+n.height-1e-5];let t=0,u=1;
 for(let i=0;i<2;i++){if(lo[i]>=hi[i])return false;if(Math.abs(d[i])<EPS){if(x[i]<lo[i]||x[i]>hi[i])return false;}else{let l=(lo[i]-x[i])/d[i],h=(hi[i]-x[i])/d[i];if(l>h)[l,h]=[h,l];t=Math.max(t,l);u=Math.min(u,h);if(t>=u-EPS)return false;}}
 return u-t>EPS;
}
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const sign=x=>x<-EPS?-1:x>EPS?1:0;
function intersection(a,b,c,d){
 // Orthogonal bends may intersect exactly on a corner. Report separately as contact;
 // collinear overlap is not counted as proper crossing, and is measured independently.
 const o=[cross(a,b,c),cross(a,b,d),cross(c,d,a),cross(c,d,b)].map(sign);
 if(o[0]*o[1]<0&&o[2]*o[3]<0)return {proper:1,contact:0,shared:0};
 const inside=(p,q,x)=>x[0]>=Math.min(p[0],q[0])-EPS&&x[0]<=Math.max(p[0],q[0])+EPS&&x[1]>=Math.min(p[1],q[1])-EPS&&x[1]<=Math.max(p[1],q[1])+EPS;
 if(o.every(x=>x===0)){const ax=Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1])?0:1;const v=Math.min(Math.max(a[ax],b[ax]),Math.max(c[ax],d[ax]))-Math.max(Math.min(a[ax],b[ax]),Math.min(c[ax],d[ax]));return {proper:0,contact:Math.abs(v)<=EPS?1:0,shared:v>EPS?v*dist(a,b)/Math.max(EPS,Math.abs(a[ax]-b[ax])):0};}
 return {proper:0,contact:(!o[0]&&inside(a,b,c)||!o[1]&&inside(a,b,d)||!o[2]&&inside(c,d,a)||!o[3]&&inside(c,d,b))?1:0,shared:0};
}
function inputScene(g){const N=new Map(g.nodes.map(n=>[n.id,n]));return {positions:g.nodes,routes:g.edges.map(e=>({id:e.id,points:[centre(N.get(e.source)),centre(N.get(e.target))]}))};}
function metric(g,res){
 const P=new Map(res.positions.map(n=>[n.id,n])),R=new Map(res.routes.map(e=>[e.id,e.points])),observed=[],penetrations=[],involved=new Set;
 const all=[...res.positions,...(g.obstacles||[])];let overlapsAny=0,lockedPairs=0,obstaclePairs=0,proper=0,contact=0,shared=0,sharedPairs=0,totalLength=0,segments=0,pairedCross=0,directedMismatch=0,maxEndpointDistance=0,backtracks=0,portSample=[];
 function endpointError(pt,rect){const B=box(rect),ox=Math.max(B.x-pt[0],0,pt[0]-B.r),oy=Math.max(B.y-pt[1],0,pt[1]-B.b);return ox||oy?Math.hypot(ox,oy):Math.min(pt[0]-B.x,B.r-pt[0],pt[1]-B.y,B.b-pt[1]);}
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)if(overlaps(all[i],all[j])){
  overlapsAny++;const obs=i>=res.positions.length||j>=res.positions.length;if(obs)obstaclePairs++;
  if((all[i].locked||g.nodes.find(n=>n.id===all[i].id)?.locked||i>=res.positions.length)&&(all[j].locked||g.nodes.find(n=>n.id===all[j].id)?.locked||j>=res.positions.length))lockedPairs++;
  if(observed.length<12)observed.push([all[i].id,all[j].id]);
 }
 let raw=[];
 for(const e of g.edges){const pts=R.get(e.id);if(!pts||pts.length<2)continue;const A=P.get(e.source),B=P.get(e.target);if(!A||!B)continue;
  const errA=endpointError(pts[0],A),errB=endpointError(pts.at(-1),B);maxEndpointDistance=Math.max(maxEndpointDistance,errA,errB);
  if(errA>1||errB>1){directedMismatch++;if(portSample.length<5)portSample.push([e.id,rounded(errA),rounded(errB)]);}
  const seg=[];for(let j=1;j<pts.length;j++){const a=pts[j-1],b=pts[j];if(dist(a,b)<EPS)continue;totalLength+=dist(a,b);segments++;seg.push([a,b]);}raw.push({e,seg});
  if(seg.length>1)for(let j=1;j<seg.length;j++){const [a,b]=seg[j-1],[c,d]=seg[j];if(Math.abs(cross(a,b,d))<EPS&&(b[0]-a[0])*(d[0]-c[0])+(b[1]-a[1])*(d[1]-c[1])<-EPS)backtracks++;}
  for(const n of all){if([e.source,e.target].includes(n.id))continue;if(seg.some(([a,b])=>through(a,b,n))){if(penetrations.length<12)penetrations.push([e.id,n.id]);involved.add(JSON.stringify([e.id,n.id]));}}
 }
 for(let i=0;i<raw.length;i++)for(let j=i+1;j<raw.length;j++){
  const A=raw[i],B=raw[j],incident=A.e.source===B.e.source||A.e.source===B.e.target||A.e.target===B.e.source||A.e.target===B.e.target;let ct=0,co=0,sp=0;
  for(const [a,b] of A.seg)for(const [c,d] of B.seg){if(Math.max(a[0],b[0])+EPS<Math.min(c[0],d[0])||Math.max(c[0],d[0])+EPS<Math.min(a[0],b[0])||Math.max(a[1],b[1])+EPS<Math.min(c[1],d[1])||Math.max(c[1],d[1])+EPS<Math.min(a[1],b[1]))continue;const r=intersection(a,b,c,d);ct+=r.proper;co+=r.contact;sp+=r.shared;}
  if(!incident){proper+=ct;pairedCross+=ct>0?1:0;contact+=co>0?1:0;}if(sp>EPS){sharedPairs++;shared+=sp;}
 }
 const minX=Math.min(...res.positions.map(n=>n.x)),minY=Math.min(...res.positions.map(n=>n.y)),maxX=Math.max(...res.positions.map(n=>n.x+n.width)),maxY=Math.max(...res.positions.map(n=>n.y+n.height)),bends=res.routes.reduce((a,v)=>a+Math.max(0,v.points.length-2),0);
 const hub=g.hub&&P.get(g.hub),sourceHub=g.nodes.find(n=>n.id===g.hub),moves=g.nodes.filter(n=>P.has(n.id)).map(n=>({id:n.id,move:dist(centre(n),centre(P.get(n.id)))}));
 return {nodeOverlaps:overlapsAny,movableOverlaps:overlapsAny-lockedPairs,lockedOverlaps:lockedPairs,obstacleOverlaps:obstaclePairs,
  unrelatedBodyPenetrations:involved.size,properUnrelatedCrossings:proper,crossingEdgePairs:pairedCross,contactingUnrelatedPairs:contact,sharedEdgePairs:sharedPairs,sharedStrokeLength:rounded(shared),
  edgeLength:rounded(totalLength),segments,bends,backtracks,maxEndpointDistance:rounded(maxEndpointDistance),endpointMismatch:directedMismatch,
  bounds:{width:rounded(maxX-minX),height:rounded(maxY-minY)},hubMovesPx:hub?rounded(dist(centre(hub),centre(sourceHub))):null,
  medianOtherMovePx:rounded(moves.filter(n=>n.id!==g.hub).map(n=>n.move).sort((a,b)=>a-b)[Math.floor((moves.length-(hub?1:0))/2)]||0),
  sample:{overlaps:observed,penetration:penetrations,ports:portSample}};
}
function stable(r){const id=(a,b)=>cmp(a.id,b.id);return {positions:r.positions.map(n=>[n.id,n.x,n.y,n.width,n.height]).sort((a,b)=>cmp(a[0],b[0])),routes:r.routes.map(e=>[e.id,e.points]).sort((a,b)=>cmp(a[0],b[0]))};}
const json=x=>JSON.stringify(x),hash=x=>crypto.createHash('sha256').update(json(x)).digest('hex');
function course(g,r){return {...clone(g),nodes:g.nodes.map(n=>({...n,...r.positions.find(a=>a.id===n.id)}))};}
function fixtureReport(g,layout){
 const input=clone(g),t=performance.now(),r=layout(clone(g)),ms=rounded(performance.now()-t),checks={},errors=[];
 const must=(key,yes)=>{checks[key]=Boolean(yes);if(!yes)errors.push(key);};
 if(!r?.ok){return{fixture:g.name,n:g.nodes.length,e:g.edges.length,ok:false,reason:r?.reason||'no result',ms,warning:r?.warnings,result:r,errors:['accepted expected working graph']};}
 const R=stable(r),C=course(g,r);const sorted=x=>x.slice().sort(cmp);
 must('nodeIDsExact',json(sorted(r.positions.map(n=>n.id)))===json(sorted(g.nodes.map(n=>n.id))));
 must('edgeIDsExact',g.allowUnsupportedEdges?r.routes.every(e=>g.edges.some(v=>v.id===e.id)):json(sorted(r.routes.map(e=>e.id)))===json(sorted(g.edges.map(e=>e.id))));
 must('numericFinite',r.positions.every(n=>[n.x,n.y,n.width,n.height].every(Number.isFinite)&&n.width>0&&n.height>0)&&r.routes.every(e=>e.points.length>=2&&e.points.every(p=>p.length===2&&p.every(Number.isFinite))));
 must('fixedAndDimensions',g.nodes.every(n=>{const q=r.positions.find(z=>z.id===n.id);return q&&eq(n.width,q.width)&&eq(n.height,q.height)&&(!n.locked||eq(n.x,q.x)&&eq(n.y,q.y));}));
 const again=layout(clone(C));must('repeatExact',again?.ok&&json(stable(again))===json(R));
 const repeat=layout(clone(g));must('replayExact',repeat?.ok&&json(stable(repeat))===json(R));
 const shuffled=layout({...clone(g),nodes:shuffle(clone(g.nodes),23),edges:shuffle(clone(g.edges),74),obstacles:shuffle(clone(g.obstacles),92)});must('sourceOrderInvariant',shuffled?.ok&&json(stable(shuffled))===json(R));
 const reversedEdgeSupport=r.routes.every(e=>g.edges.some(a=>a.id===e.id));must('routesMatchOriginalEdges',reversedEdgeSupport);
 const after=metric(g,r),before=metric(g,inputScene(g));must('zeroMovableOverlaps',after.movableOverlaps===0);
 if(!g.intentionalFixedOverlap)must('noOtherBodyHits',after.unrelatedBodyPenetrations===0);
 if(!g.intentionalFixedOverlap&&!g.allowUnsupportedEdges)must('portsOnIntendedShapes',after.endpointMismatch===0);
 let alternate=null;if(g.nodes.length<=100){const alt=scramble(g,997,true),out=layout(clone(alt));if(out?.ok){alternate={samePositionsWithHubFixed:json(stable(out))===json(R),after:metric(alt,out)};}}
 return {fixture:g.name,n:g.nodes.length,e:g.edges.length,ms,ok:true,checks,errors,inputHash:hash(input),geometryHash:hash(R),warnings:r.warnings||[],before,after,alternate,raw:{input:g,result:r}};
}
function main(){
 const fixtures=corpus().map((g,i)=>scramble(g,0x70b+i));
 if(args['--fixtures-only']){console.log(json(fixtures.map(f=>({name:f.name,n:f.nodes.length,e:f.edges.length}))));return;}
 const mod=require(path.resolve(args['--engine']||path.join(__dirname,'../../extension/organize-layout.js'))),layout=typeof mod==='function'?mod:(mod.layoutMindmap||mod.RevampedOrganizeLayout?.layoutMindmap);
 if(typeof layout!=='function')throw Error('layoutMindmap export required');
 const out=args['--out'];if(out)fs.mkdirSync(out,{recursive:true});const reports=[];let failures=0;
 for(const g of fixtures){if(args['--only']&&!g.name.includes(args['--only']))continue;let q;try{q=fixtureReport(g,layout);}catch(e){q={fixture:g.name,n:g.nodes.length,e:g.edges.length,ok:false,errors:[String(e)],stack:e.stack};}
  if(out&&q.raw)fs.writeFileSync(path.join(out,g.name+'.json'),json(q.raw));delete q.raw;delete q.result;reports.push(q);failures+=q.errors.length;
  console.log(q.fixture,JSON.stringify({n:q.n,e:q.e,ms:q.ms,errors:q.errors,reason:q.reason,before:q.before&&[q.before.nodeOverlaps,q.before.unrelatedBodyPenetrations,q.before.properUnrelatedCrossings,q.before.edgeLength],after:q.after&&[q.after.nodeOverlaps,q.after.unrelatedBodyPenetrations,q.after.properUnrelatedCrossings,q.after.edgeLength],size:q.after?.bounds,hub:q.after&&[q.after.hubMovesPx,q.after.medianOtherMovePx]}));
 }
 if(out)fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify({schema:1,engine:args['--engine']||'extension/organize-layout.js',node:process.version,reports},null,2)+'\n');
 if(failures){console.error(failures+' failed invariants; see metrics JSON.');process.exitCode=1;}
}
if(require.main===module)main();module.exports={corpus,scramble,metric,intersection,through,fixtureReport,stable};

