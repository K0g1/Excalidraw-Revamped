#!/usr/bin/env node
/* Streaming, lossless synthetic graph archive. No planner, editor or imports
 * from saved boards. Run with --help for build, audit and extraction commands. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {createHash}=require('node:crypto'),{isDeepStrictEqual}=require('node:util');
const {createInterface}=require('node:readline'),{pipeline}=require('node:stream/promises');
const {TRAIN,STRESS,VARIED,ALL_SCRAMBLES,makeCase,evaluate,ray,scrambleControl}=require('../fixtures/organize-corpus.cjs');
const {topology}=require('../benchmark-organize.cjs');
const format='revamped-organize-synthetic-v1';
const header={format,starts:ALL_SCRAMBLES,types:['rectangle','ellipse','diamond'],
  units:'scene',coordinates:'top-left',routes:'clipped centre rays unless overridden'};
const start3=['scatter','permute','pile'];
const families=[...TRAIN,...STRESS,...VARIED];
// Each series names a source selection, not another copy of every scramble.
// Never include the reserved test families in an archive for development.
const series=[
  ['rank',TRAIN,[29,66,105,122],21,36,false],
  ['comparison',TRAIN,[35,100,118,135],13,18,false],
  ['smoke',TRAIN,[36,114],1,4,false],
  ['core',TRAIN,[6,20,46,72,96,100,108,114,120,126,130,220,300],101,148,.03],
  ['walkthrough',TRAIN,[24,64,120],1,20,.03],
  ['stress',STRESS,[6,20,46,96,118,128,220],201,216,true],
  ['varied',VARIED,[2,3,5,8,18,41,76,107,130,203],1,8,.05],
  ['tiny',[...TRAIN,...STRESS],[2,3,5],1,10,false],
  ['scale',families,[2,5,36,72,114,228,342,456,570,912,1140,1280,1536],17,17,.03],
];
function* templates() {
  for(const [group,list,sizes,first,last,labels] of series) {
    for(const family of list) for(const size of sizes) for(let seed=first;seed<=last;seed++)
      yield {group,family,size,seed,labels};
  }
}
const number=id=>parseInt(id.slice(1),36);
const node=i=>'n'+i.toString(36),edge=i=>'e'+i.toString(36);
function encode(c,group) {
  if(c.scramble!=='clean') throw Error('Expected an unscrambled target');
  const {nodes,edges}=c.input;
  const points=new Map(c.target.routes.map(r=>[r.id,r.points]));
  const byID=new Map(nodes.map(n=>[n.id,n])), override=[];
  for(const e of edges) {
    const p=points.get(e.id);
    if(e.source===e.target || !isDeepStrictEqual(p,ray(byID.get(e.source),byID.get(e.target))))
      override.push([number(e.id),...p]);
  }
  const ns=nodes.map(n=>[number(n.id),n.x,n.y,n.width,n.height,n.fontSize,header.types.indexOf(n.type),n.strokeWidth]);
  const es=edges.map(e=>{
    const a=[number(e.id),number(e.source),number(e.target),e.strokeWidth];
    if(e.label) a.push(e.label.width,e.label.height,e.startGap,e.endGap,e.caption);
    return a;
  });
  return {group,family:c.family,seed:c.seed,size:c.size,scale:c.scale,labels:c.labels,
    nodes:ns,edges:es,positions:c.target.positions.map(n=>number(n.id)),
    routes:c.target.routes.map(r=>number(r.id)),override};
}
function decode(record,noLabels=false) {
  const {family,size,seed,scale}=record;
  const nodes=record.nodes.map(([i,x,y,width,height,fontSize,shape,strokeWidth])=>
    ({id:node(i),x,y,width,height,fontSize,type:header.types[shape],strokeWidth}));
  const edges=record.edges.map(([i,s,t,strokeWidth,width,height,startGap,endGap,caption])=>{
    const e={id:edge(i),source:node(s),target:node(t),strokeWidth};
    if(width!==undefined&&!noLabels) Object.assign(e,{label:{width,height},caption,startGap,endGap});
    return e;
  });
  const byID=new Map(nodes.map(n=>[n.id,n])),byEdge=new Map(edges.map(e=>[e.id,e]));
  const manual=new Map(record.override.map(([i,...p])=>[edge(i),p]));
  const positions=record.positions.map(i=>{
    const {id,x,y,width,height}=byID.get(node(i));
    return {id,x,y,width,height};
  });
  const routes=record.routes.map(i=>{
    const e=byEdge.get(edge(i));
    return {id:e.id,points:manual.get(e.id)??ray(byID.get(e.source),byID.get(e.target))};
  });
  const base={key:[family,size,seed].join('/'),nodes,edges,target:{ok:true,positions,routes}};
  return {base,spec:{family,size,seed,scale,labels:noLabels ? false : record.labels}};
}
function replay(row,scramble='clean',noLabels=false) {
  const {base,spec}=decode(row,noLabels);
  return scrambleControl(base,spec,scramble);
}
const digest=()=>createHash('sha256');
async function fileHash(file) {
  const h=digest();
  for await(const part of fs.createReadStream(file)) h.update(part);
  return h.digest('hex');
}
const key=c=>[c.family,c.size,c.seed].join('/');
const tier=n=>n<=8?'tiny':n<90?'medium':n<=160?'standard':n<=600?'expanded':n<1100?'large':'xl';
function certification() {
  const ids=new Set(), signatures=new Set(), groups={},tiers={};
  const counts=()=>({templates:0,nodes:0,links:0,captions:0,loops:0,disconnected:0});
  const total=counts();
  function accept(row,original) {
    const c=replay(row);
    if(original&&!isDeepStrictEqual(c,original)) throw Error('Round-trip mismatch: '+key(c));
    if(ids.has(key(c))) throw Error('Duplicate template: '+key(c));
    ids.add(key(c));
    const m=evaluate(c.input,c.target);
    const loops=c.input.edges.filter(e=>e.source===e.target).length;
    if(!m.safe||m.crossings||m.incidentCrossings||m.contacts||m.sharedLength||m.bentRoutes!==loops)
      throw Error('Unclear target: '+key(c)+' '+JSON.stringify(m));
    const separate=c.family==='islets'&&c.size>=4;
    signatures.add(topology(c.input,separate));
    for(const bucket of [total,groups[row.group]??=counts(),tiers[tier(c.size)]??=counts()]) {
      bucket.templates++;bucket.nodes+=m.nodes;bucket.links+=m.edges;bucket.captions+=m.labels;
      bucket.loops+=loops;bucket.disconnected+=Number(separate);
    }
  }
  return {accept,summary:()=>({total,groups,tiers,topologyLowerBound:signatures.size,
    startsPerTemplate:ALL_SCRAMBLES.length,replayableStarts:ids.size*ALL_SCRAMBLES.length})};
}
async function build(out,manifest,examples) {
  const start=process.hrtime.bigint(),cpu=process.cpuUsage();
  const hash=digest(),cert=certification();
  let count=0,bytes=0,last;
  if(examples) fs.mkdirSync(examples,{recursive:true});
  async function* records() {
    const line=obj=>{
      const s=JSON.stringify(obj)+'\n';
      hash.update(s);bytes+=Buffer.byteLength(s);return s;
    };
    yield line(header);
    for(const {group,...spec} of templates()) {
      if(last!==group) {console.error('Generating',group,'after',count,'templates');last=group;}
      const c=makeCase({...spec,scramble:'clean'}),row=encode(c,group),encoded=line(row);
      cert.accept(JSON.parse(encoded),c);
      if(examples && (group==='tiny'&&spec.family==='canopy'&&spec.size===5&&spec.seed===1 ||
        group==='varied'&&spec.family==='feedback'&&spec.size===8&&spec.seed===1))
        fs.writeFileSync(path.join(examples,spec.family+'.json'),JSON.stringify(replay(row,'scatter'),null,2)+'\n');
      count++;
      yield encoded;
    }
  }
  await pipeline(records(),zlib.createGzip({level:9,mtime:0}),fs.createWriteStream(out));
  const file=fs.openSync(out,'r'),gzipHeader=Buffer.alloc(10);
  try {fs.readSync(file,gzipHeader,0,10,0);}
  finally {fs.closeSync(file);}
  if(gzipHeader.readUInt32LE(4)!==0) throw Error('Nonzero gzip timestamp');
  const report={format,artifact:path.basename(out),bytes:fs.statSync(out).size,sha256:await fileHash(out),
    jsonlBytes:bytes,jsonlSha256:hash.digest('hex'),...cert.summary(),series:series.map(
      ([group,families,sizes,first,last,labels])=>({group,families,sizes,first,last,labels})),
    starts:ALL_SCRAMBLES,rankStartBySeedModulo3:start3,comparisonStarts:[...start3,'perturb']};
  if(manifest) fs.writeFileSync(manifest,JSON.stringify(report,null,2)+'\n');
  const usage=process.cpuUsage(cpu);
  console.error(JSON.stringify({seconds:Number(process.hrtime.bigint()-start)/1e9,
    cpuSeconds:(usage.user+usage.system)/1e6,maxRssKiB:process.resourceUsage().maxRSS,
    node:process.version,zlib:process.versions.zlib,gzipHeader:gzipHeader.toString('hex')}));
  console.log(JSON.stringify(report));
}
async function* read(file) {
  const source=fs.createReadStream(file),stream=source.pipe(zlib.createGunzip());
  source.on('error',err=>stream.destroy(err));
  const lines=createInterface({input:stream,crlfDelay:Infinity});
  try {for await(const line of lines) yield line;}
  finally {lines.close();stream.destroy();source.destroy();}
}
async function inspect(options) {
  const file=options.verify||options.extract;
  const expected=options.manifest&&JSON.parse(fs.readFileSync(options.manifest,'utf8'));
  if(expected&&await fileHash(file)!==expected.sha256) throw Error('Archive SHA-256 mismatch');
  const hash=digest(),cert=certification(),order=templates();
  let count=0;
  for await(const line of read(file)) {
    const row=JSON.parse(line);
    hash.update(line+'\n');
    if(!count++) {
      if(!isDeepStrictEqual(row,header)) throw Error('Unknown archive header');
      continue;
    }
    if(options.extract) {
      if(key(row)!==options.id) continue;
      process.stdout.write(JSON.stringify(replay(row,options.scramble||'clean',!!options['no-labels']))+'\n');
      return;
    }
    const spec=order.next().value;
    if(!spec || key(spec)!==key(row) || spec.group!==row.group || spec.labels!==row.labels)
      throw Error('Unexpected template: '+key(row));
    cert.accept(row);
  }
  if(options.extract) throw Error('No matching family/size/seed in this archive');
  if(!count||!order.next().done) throw Error('Incomplete archive');
  const summary=cert.summary(),jsonlSha256=hash.digest('hex');
  if(expected && (jsonlSha256!==expected.jsonlSha256 ||
    Object.entries(summary).some(([k,v])=>!isDeepStrictEqual(expected[k],v)))) throw Error('Manifest mismatch');
  console.log(JSON.stringify({jsonlSha256,...summary}));
}
const help=`node tests/training/export-corpus.cjs
  --out=dataset.jsonl.gz [--manifest=manifest.json] [--examples=DIR]
  --verify=dataset.jsonl.gz [--manifest=manifest.json]
  --extract=dataset.jsonl.gz --id=FAMILY/SIZE/SEED [--scramble=NAME] [--no-labels]
`;
async function main() {
  const options={};
  for(const arg of process.argv.slice(2)) {
    const match=/^--(out|manifest|verify|extract|examples|id|scramble)=(.+)$/.exec(arg);
    if(match) options[match[1]]=match[2];
    else if(arg==='--no-labels') options['no-labels']=true;
    else if(arg==='--help') return process.stdout.write(help);
    else throw Error('Unknown option: '+arg);
  }
  if(!Object.keys(options).length) options.out='dataset.jsonl.gz';
  if([options.out,options.verify,options.extract].filter(Boolean).length!==1) throw Error(help);
  if(options.out) return build(options.out,options.manifest,options.examples);
  return inspect(options);
}
if(require.main===module) main().catch(err=>{console.error(err.message);process.exitCode=1;});
module.exports={header,templates,encode,decode,replay};
