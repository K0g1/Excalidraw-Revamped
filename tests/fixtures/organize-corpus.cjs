/*
 * Seeded, dependency-free Organize controls. Nothing here reads a drawing,
 * calls the planner, or copies a production layout. Build one clear drawing
 * first; every scramble changes coordinates, not bindings or box dimensions.
 * IDs and list order are permuted independently of construction/reading order.
 *
 * A target is one witness that the graph can be drawn legibly, not a unique
 * right answer. Score measured geometry (organize-measures.cjs), not pixels.
 */
'use strict';
const {intersection, through} = require('../acceptance/map-corpus.cjs');
const {evaluate, labelBox} = require('./organize-measures.cjs');
const TRAIN = ['canopy', 'spine', 'plume', 'neighborhoods', 'archipelago'];
// Distinct constructions, not just unseen seeds of the development families.
const HOLDOUT = ['corona', 'braid'];
const STRESS = ['switchyard', 'whorl'];
const VARIED = ['truss', 'feedback', 'ribbon', 'islets'];
const SHOWCASE = ['observatory', 'transit'];
const SCRAMBLES = ['scatter', 'permute', 'pile', 'perturb', 'clean'];
const ALL_SCRAMBLES = [...SCRAMBLES, 'squash', 'branches'];
const SPLITS = {train:TRAIN,holdout:HOLDOUT,showcase:SHOWCASE,stress:STRESS,varied:VARIED,
  all:[...TRAIN,...HOLDOUT,...STRESS,...VARIED,...SHOWCASE]};
const tau = 2 * Math.PI;
const middle = n => [n.x + n.width / 2, n.y + n.height / 2];
const at = (n, x, y) => ({...n, x:x - n.width / 2, y:y - n.height / 2});
const gap = (a, b) => Math.max(a.x - b.x - b.width, b.x - a.x - a.width,
  a.y - b.y - b.height, b.y - a.y - a.height);
const around = (b, r) => ({x:b.x-r, y:b.y-r, width:b.width+2*r, height:b.height+2*r});
function hits(a,b,rect,pad=0) {
  if(Math.max(a[0],b[0])<rect.x-pad || Math.min(a[0],b[0])>rect.x+rect.width+pad ||
     Math.max(a[1],b[1])<rect.y-pad || Math.min(a[1],b[1])>rect.y+rect.height+pad) return false;
  return through(a,b,pad ? around(rect,pad) : rect);
}
function random(key) {
  let s = 2166136261;
  for (const c of key) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let a = Math.imul(s ^ (s >>> 15), s | 1);
    a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
    return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(items, r) {
  const a = items.slice();
  for (let i = a.length-1; i > 0; --i) {
    const j = Math.floor(r() * (i+1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// Intersect a centre ray with the true shape, not the enclosing rectangle.
function port(a, b) {
  const [x, y] = middle(a), [u, v] = middle(b);
  const dx = (u-x)*2/a.width, dy = (v-y)*2/a.height;
  const d = a.type === 'ellipse' ? Math.hypot(dx,dy) :
    a.type === 'diamond' ? Math.abs(dx)+Math.abs(dy) : Math.max(Math.abs(dx),Math.abs(dy));
  return [x+(u-x)/d, y+(v-y)/d];
}
const ray = (a, b) => [port(a,b), port(b,a)];
const slots = n => Array.from({length:n}, (_, i) => i);
function box(r, level) {
  const fontSize = Math.round(level===2 ? 74+69*r() : level ? 40+29*r() : 19+13*r());
  const f = Math.sqrt(fontSize / 26);
  const width = Math.round((150+238*r()) * f * (r()<.033 ? 1.7 : 1));
  const height = Math.round((94+112*r()) * f * (r()<.035 ? 1.8 : 1));
  const p = r(), type = p<.72 ? 'rectangle' : p<.93 ? 'ellipse' : 'diamond';
  return {width, height, fontSize, type, strokeWidth:r()<(level ? .48 : .10) ? 4 : r()<.08 ? 1 : 2};
}
// A second, smaller writing style. Only broad distributional properties
// (type scale, spacing, stroke mix, branching) were informed by the aggregate
// geometry of hand-drawn maps. Every node, binding and position is synthetic.
function compactBox(r, level) {
  const fontSize=Math.round(level===2 ? 66+17*r() : level ? 31+16*r() : 15+9*r());
  const f=Math.sqrt(fontSize/21);
  return {fontSize, width:Math.round((111+148*r())*f), height:Math.min(218,Math.round((51+91*r())*f)),
    type:r()<.8 ? 'rectangle' : 'ellipse',strokeWidth:r()<(level ? .72 : .16) ? 4 : 2};
}

// Grow an irregular map outwards. A new box must fit both the empty space
// AND the already drawn spokes; local links between branches come last.
function grow(family, n, r) {
  const nodes = [], links = [], lines = [], degree = [], heading = [];
  const crown = Math.min(n, Math.max(4,Math.min(9,Math.round(Math.sqrt(n))+1)));
  const ring = family==='corona', spine = family==='spine', islands = family==='archipelago';
  const shape=islands ? compactBox : box;
  const count = ring || spine ? crown : 1;
  function clear(a, b, fresh) {
    const [p, q] = ray(a,b);
    const x0=Math.min(p[0],q[0]),y0=Math.min(p[1],q[1]);
    const x1=Math.max(p[0],q[0]),y1=Math.max(p[1],q[1]);
    for (const c of nodes) if (c!==a && c!==b && hits(p,q,c,14)) return false;
    for (const [u,v] of lines) {
      if (fresh && hits(u,v,b,14)) return false;
      if(Math.max(u[0],v[0])<x0-1e-6 || Math.min(u[0],v[0])>x1+1e-6 ||
         Math.max(u[1],v[1])<y0-1e-6 || Math.min(u[1],v[1])>y1+1e-6) continue;
      const {proper, contact, shared} = intersection(p,q,u,v);
      if (proper || contact || shared) return false;
    }
    return true;
  }
  function link(i, j) {
    links.push([i,j]); lines.push(ray(nodes[i],nodes[j])); degree[i]++; degree[j]++;
  }
  function add(b, angle, parent) {
    degree.push(0); heading.push(angle);
    nodes.push(b);
    if (parent!=null) link(parent, nodes.length-1);
  }
  if (ring) {
    // A cycle of coequal headings, rather than the single centre of a tree.
    const tops = slots(crown).map(() => box(r,1));
    const rx = (150+Math.max(...tops.map(x=>x.width))) / (1.39*Math.sin(Math.PI/crown));
    const ry = (150+Math.max(...tops.map(x=>x.height))) / (1.39*Math.sin(Math.PI/crown));
    const offset = r()*tau;
    for (let i=0; i<crown; i++) {
      const t = offset + i*tau/crown;
      add(at(tops[i],rx*Math.cos(t),ry*Math.sin(t)),t,i ? i-1 : null);
    }
    link(crown-1,0);
  } else add(at(shape(r,2),0,0),r()*tau);
  const branchLimit = slots(n).map(()=>1+Math.floor(3*r()));
  branchLimit[0] = family==='plume' ? 7 : 4;
  const full = new Set();
  function place(k, b, angle, space) {
    const a=nodes[k], [x,y]=middle(a), u=Math.cos(angle), v=Math.sin(angle);
    const distance = Math.min(((a.width+b.width)/2+space)/Math.abs(u),
      ((a.height+b.height)/2+space)/Math.abs(v));
    const next=at(b,x+u*distance,y+v*distance);
    if (nodes.some(c=>gap(c,next)<(islands ? 27 : 60)) || !clear(a,next,true)) return false;
    add(next,angle,k);
    return true;
  }
  if (islands) {
    // Plant remote hubs along short radial stems, then fan them out before
    // growing their descendants. Compass-aligned links mix with diagonal rays.
    const hubs=[], arms=Math.min(7,Math.max(3,Math.round(Math.sqrt(n)/2)));
    function shoot(k,b,angle,space) {
      for (const dt of [0,.19,-.19,.45,-.45,.76,-.76]) {
        if(place(k,b,angle+dt,space)) return nodes.length-1;
      }
      return null;
    }
    for (let i=0; i<arms && nodes.length<n; i++) {
      const angle=tau*i/arms+Math.PI/2;
      let stem=0;
      if(n>28) stem=shoot(0,shape(r,0),angle,85+99*r()+75*Math.abs(Math.sin(angle)));
      if(stem==null) continue;
      const hub=shoot(stem,shape(r,1),angle,82+94*r()+80*Math.abs(Math.sin(angle)));
      if(hub!=null) hubs.push(hub);
    }
    for (const k of hubs) {
      const leaves=4+Math.floor(5*r());
      for(let j=0;j<leaves && nodes.length<n;j++) {
        const v=heading[k]+(j%2 ? 1 : -1)*Math.floor((j+1)/2)*tau/(leaves+1);
        shoot(k,shape(r,Number(r()<.22)), r()<.55 ? Math.round(2*v/Math.PI)*Math.PI/2 : v, 76+151*r());
      }
    }
  }
  for (let i=nodes.length; i<n; ++i) {
    const trunk = spine && i<count;
    const leading = family==='plume' && i<=7;
    const b=shape(r, trunk || leading || r()<.22 ? 1 : 0);
    let parents;
    if (trunk) parents=[i-1];
    else if (leading) parents=[0];
    else if (family==='canopy') {
      parents=slots(i).filter(j=>!full.has(j) && degree[j]<branchLimit[j]+Number(j>0));
    } else {
      // Some branches fork early, others develop long stems. Take a fresh
      // random order each step rather than exposing generation order to tests.
      const branch=islands ? r() : .5;
      const limit=family==='neighborhoods' ? 5 : branch<.43 ? 2 : branch>.74 ? 4 : 3;
      parents=shuffle(slots(i).filter(j=>degree[j]<limit),r);
      if (spine && (i-count)<2*count) parents.unshift((i-count)%count);
    }
    let done=false;
    for (const k of parents.slice(0,9)) {
      const basis = trunk ? .31*Math.sin(i*1.7) :
        leading ? heading[0]+i*tau/7 :
        spine && k<count ? ((i-count)<count ? -1 : 1)*Math.PI/2 :
        family==='neighborhoods' ? tau*r() : heading[k];
      const start=basis+(r()-.5)*(trunk||leading ? .18 : 1.58);
      for (let attempt=0; attempt<12; attempt++) {
        let angle=start + attempt*2.399963229728653;
        if(islands && r()<.69) {
          const direction=Math.atan2(2.12*Math.sin(angle),Math.cos(angle));
          angle=Math.round(2*direction/Math.PI)*Math.PI/2;
        }
        const space=islands ? 48+224*r()**2 : (76+157*r()**2)*(trunk||leading ? .90 : 1);
        if (place(k,b,angle,space)) {done=true; break;}
      }
      if (done) break;
      // Stop retrying buried ancestors before every remaining descendant.
      if (family==='canopy') full.add(k);
    }
    if (!done) {
      // An exposed rightmost face always has an empty horizontal ray.
      const k=slots(i).reduce((x,y)=>nodes[x].x+nodes[x].width>nodes[y].x+nodes[y].width ? x : y);
      if (!place(k,b,0,125)) throw Error('No exposed face');
    }
  }
  const extra = {canopy:0, plume:.035, spine:.08, neighborhoods:.31, corona:.12, archipelago:.14}[family];
  let budget=Math.round(n*extra);
  if (budget) {
    const taken=new Set(links.map(([i,j])=>Math.min(i,j)*n+Math.max(i,j)));
    const candidates=[];
    for (let j=0; j<n; j++) for (let i=0; i<j; i++) {
      if (taken.has(i*n+j)) continue;
      const span=gap(nodes[i],nodes[j]);
      const leafCost=islands ? 76*(Number(degree[i]===1)+Number(degree[j]===1)) : 0;
      if (span<420) candidates.push([i,j,(span+leafCost)*(.65+r())]);
    }
    candidates.sort((a,b)=>a[2]-b[2]);
    for (const [i,j] of candidates) {
      if (degree[i]>=7 || degree[j]>=7 || !clear(nodes[i],nodes[j],false)) continue;
      link(i,j);
      if (!--budget) break;
    }
  }
  return {nodes,links};
}

// Independent holdout construction: a woven network of vertical and horizontal
// links. Keep a spanning tree of the irregular mesh, then restore some rungs.
function braid(n,r) {
  const cols=Math.ceil(Math.sqrt(n*.7)), rows=Math.ceil(n/cols);
  const cells=slots(n).map(i=>box(r,Number(i%cols===Math.floor(cols/2) || r()<.13)));
  const xs=Array(cols).fill(0),ys=Array(rows).fill(0), possible=[];
  cells.forEach((b,i)=>{
    const x=i%cols,y=Math.floor(i/cols);
    xs[x]=Math.max(xs[x],b.width); ys[y]=Math.max(ys[y],b.height);
    if(x) possible.push([i-1,i]);
    if(y) possible.push([i-cols,i]);
  });
  function offsets(sizes) {
    let cursor=0;
    return sizes.map(s=>{const c=cursor+s/2;cursor+=s+100+70*r();return c;});
  }
  const x=offsets(xs),y=offsets(ys);
  const nodes=cells.map((b,i)=>at(b,x[i%cols]+30*r(),y[Math.floor(i/cols)]+30*r()));
  const root=slots(n), links=[],spare=[];
  const find=i=>root[i]===i ? i : (root[i]=find(root[i]));
  for(const p of shuffle(possible,r)) {
    const [a,b]=p.map(find);
    if(a===b) spare.push(p);
    else {root[a]=b;links.push(p);}
  }
  return {nodes,links:links.concat(spare.slice(0,Math.round(n*.23)))};
}

// A directed sequence of splits and merges. Rows fold back so the long
// dependency path fits on a board without reversing any arrow direction.
function switchyard(n,r) {
  const cols=Math.max(4,Math.round(Math.sqrt(n))), nodes=[], links=[];
  const boxes=slots(n).map(i=>compactBox(r,Number(i%5===0)));
  const pitch=Math.max(...boxes.map(b=>b.width))+110;
  const offset=Math.max(...boxes.map(b=>b.height))+70;
  let prev=[];
  for(let row=0;nodes.length<n;row++) {
    for(let j=0;j<cols && nodes.length<n;j++) {
      const x=(row%2 ? cols-j-1 : j)*pitch;
      const fork=j>0 && j<cols-1 && prev.length===1 && nodes.length+2<n && r()<.73;
      const next=[];
      for(const lane of fork ? [-.5,.5] : [0]) {
        const i=nodes.length;
        nodes.push(at(boxes[i],x,(row*2+lane)*offset));
        for(const a of prev) links.push([a,i]);
        next.push(i);
      }
      prev=next;
    }
  }
  return {nodes,links};
}
// Stress a single high-degree hub. In normalized coordinates any two arm
// centrelines past the first ring have room for the largest leaf rectangle.
function whorl(n,r) {
  const k=Math.min(n-1,22,Math.max(5,Math.round(1.75*Math.sqrt(n)))), offset=tau*r();
  const boxes=slots(n-1).map(i=>compactBox(r,Number(i<k)));
  const sx=Math.max(...boxes.map(b=>b.width))+52, sy=Math.max(...boxes.map(b=>b.height))+52;
  const nodes=[at(compactBox(r,2),0,0)], links=[], ends=Array(k).fill(0), radii=Array(k).fill(0);
  for(const [i,b] of boxes.entries()) {
    const j=i<k ? i : Math.floor(r()*k), angle=offset+tau*j/k;
    const dx=sx*Math.cos(angle),dy=sy*Math.sin(angle),a=nodes[ends[j]], space=80+110*r();
    const step=Math.min(((a.width+b.width)/2+space)/Math.abs(dx),((a.height+b.height)/2+space)/Math.abs(dy));
    radii[j]=Math.max(k>2 ? 1.5/Math.sin(tau/k) : 1.5,radii[j]+step);
    links.push([ends[j],i+1]);ends[j]=i+1;
    nodes.push(at(b,dx*radii[j],dy*radii[j]));
  }
  return {nodes,links};
}

// A planar triangular truss. Each adjacent pair of rows shares a variable
// fraction of its two possible diagonals, from a sparse strip to a dense mesh.
function truss(n,r) {
  const nodes=[], links=[], boxes=slots(n).map(i=>compactBox(r,Number(i%7===0)));
  const cols=Math.max(2,Math.round(Math.sqrt(n)*(.48+.92*r())));
  const x=Math.max(...boxes.map(b=>b.width))+120, y=Math.max(...boxes.map(b=>b.height))+92;
  const density=.15+.85*r();
  for(let i=0;i<n;i++) {
    const row=Math.floor(i/cols),col=i%cols,shift=row%2;
    nodes.push(at(boxes[i],(col+shift*.5)*x+18*r(),row*y+14*r()));
    if(col) links.push([i-1,i]);
    if(!row) continue;
    if(!col || r()<density) links.push([i-cols,i]);
    const other=col+(shift ? 1 : -1);
    if(other>=0 && other<cols && r()<density) links.push([i,(row-1)*cols+other]);
  }
  return {nodes,links};
}
// A long path in reading order. Ribbon uses narrow tall cards and wide
// headlines. Feedback reserves real lanes for reverse links and self-loops.
function pathMap(n,r,loops) {
  const nodes=[],links=[],boxes=slots(n).map(i=>{
    const b=compactBox(r,Number(i%6===0));
    if(loops) return {...b,type:'rectangle'};
    const kind=r();
    if(kind<.20) return {...b,width:72+Math.floor(60*r()),height:230+Math.floor(260*r())};
    if(kind<.46) return {...b,width:490+Math.floor(520*r()),height:44+Math.floor(46*r())};
    return {...b,type:r()<.3 ? 'diamond' : b.type};
  });
  const cols=Math.max(2,Math.round(Math.sqrt(n)*(loops ? .95 : .22+1.32*r())));
  let y=0;
  for(let i=0;i<n;) {
    const row=Math.floor(i/cols), batch=boxes.slice(i,i+cols);
    const h=Math.max(...batch.map(b=>b.height));
    // The first and last positions share their x coordinate with the
    // neighbouring row's turn, so the connector cannot cut a corner.
    let x=nodes.length ? middle(nodes.at(-1))[0] : 0;
    for(let j=0;j<batch.length;j++) {
      const b=batch[j];
      if(j) x+=(row%2 ? -1 : 1)*((b.width+batch[j-1].width)/2+82+115*r());
      nodes.push(at(b,x,y+h/2));
      if(i) {
        if(loops && j && (i===1||r()<.20)) links.push([i-1,i,-1],[i,i-1,1]);
        else links.push([i-1,i]);
      }
      if(loops && (i===0||j>0 && r()<.11)) links.push([i,i,2]);
      i++;
    }
    y+=h+(loops ? 232 : 94)+Math.round(86*r());
  }
  return {nodes,links};
}
function track(a,b,lane) {
  if(!lane) return ray(a,b);
  if(lane===2) {
    const x=a.x+a.width*.3,z=a.x+a.width*.7;
    return [[x,a.y],[x,a.y-85],[z,a.y-85],[z,a.y]];
  }
  const y=middle(a)[1]+lane*Math.min(a.height,b.height)*.23;
  return a.x<b.x ? [[a.x+a.width,y],[b.x,y]] : [[a.x,y],[b.x+b.width,y]];
}
// Separate connected maps, including a mix of trees and shortcut-rich cores.
function islets(n,r) {
  const count=Math.min(Math.floor(n/2),Math.max(2,Math.round(Math.sqrt(n)/2)));
  const cols=Math.ceil(Math.sqrt(count)), nodes=[], links=[];
  let x=0,y=0,rowHeight=0;
  for(let i=0;i<count;i++) {
    const size=Math.floor((n-nodes.length)/(count-i));
    const plan=grow(i%2 ? 'canopy' : 'archipelago',size,r);
    const x0=Math.min(...plan.nodes.map(b=>b.x)),y0=Math.min(...plan.nodes.map(b=>b.y));
    const width=Math.max(...plan.nodes.map(b=>b.x+b.width))-x0;
    const height=Math.max(...plan.nodes.map(b=>b.y+b.height))-y0;
    if(i && i%cols===0) {y+=rowHeight+440;x=0;rowHeight=0;}
    const offset=nodes.length;
    for(const b of plan.nodes) nodes.push({...b,x:b.x-x0+x,y:b.y-y0+y});
    for(const [a,b] of plan.links) links.push([a+offset,b+offset]);
    x+=width+440;rowHeight=Math.max(rowHeight,height);
  }
  return {nodes,links};
}

// Two editorial controls have explicit, legible names for visual checks.
// Their placements and graph structure do not depend on the tested engine.
function observatory() {
  const plan = [
    ['Night watch', 0, 0, 475, 193, 62],
    ['Plan', -506, -204, 277, 155, 45, 0],
    ['Sky', 0, -384, 270, 154, 46, 0],
    ['Optics', 546, -206, 315, 165, 47, 0],
    ['Observe', 542, 223, 331, 168, 46, 0],
    ['Logbook', -509, 238, 342, 170, 45, 0],
    ['Moonrise', -988, -388, 266, 131, 29, 1],
    ['Forecast', -988, -82, 260, 143, 29, 1],
    ['Cloud cover', -568, -617, 299, 155, 29, 1],
    ['Darkness', -65, -735, 290, 139, 29, 2],
    ['Filters', 455, -621, 252, 136, 28, 3],
    ['Tripod', 1008, -380, 229, 128, 27, 3],
    ['Focus', 1004, -87, 203, 137, 28, 3],
    ['Find stars', 1118, 217, 264, 135, 28, 4],
    ['Track', 947, 525, 219, 135, 27, 4],
    ['Exposure', 473, 599, 291, 147, 30, 4],
    ['Compare', -3, 479, 258, 146, 30, 5],
    ['Readings', -538, 670, 257, 143, 28, 5],
    ['Sketches', -978, 492, 264, 147, 30, 5],
    ['Time', -1055, 190, 198, 118, 27, 5],
  ];
  const nodes=plan.map(([label,x,y,width,height,fontSize],i)=>at({label,width,height,fontSize,
    strokeWidth:i<6 ? 4 : 2, type:[0,6,9,11,14,18].includes(i) ? 'ellipse' : 'rectangle'},x,y));
  const links=plan.slice(1).map((p,i)=>[p[6],i+1]);
  links.push([8,2],[4,16],[12,13]);
  return {nodes,links};
}
function transit() {
  // An east-west trunk, staggered north/south services and eight transfers.
  const lanes=[
    ['Bay',4,3,-73], ['Cove',4,4,20], ['Grove',6,5,91], ['Orchard',3,6,8],
    ['Wharf',7,3,-80], ['Central',5,6,-61], ['Market',6,5,48],
    ['Garden',3,4,87], ['Canal',6,5,2], ['Museum',4,4,-83], ['Heights',3,4,-34],
  ];
  const nodes=[],links=[],lookup=new Map();
  const north=['Park','Creek','Hill','Forest','Gate','Lodge','Ridge'];
  const south=['Walk','Street','River','Bridge','Pier','Beach'];
  const id=(x,y)=>lookup.get(x+','+y);
  lanes.forEach(([name,up,down,shift],x)=>{
    for (const y of [0,...slots(up).map(i=>-1-i),...slots(down).map(i=>1+i)]) {
      const label = y ? name+'\n'+(y<0?north:south)[Math.abs(y)-1] : name;
      const width = y ? 207 + 15*Math.max(...label.split('\n').map(s=>s.length)) : 275+19*name.length;
      const height = y ? 136+11*((x+Math.abs(y))%4) : 192;
      const b={label,width,height,fontSize:y ? 24+(x+Math.abs(y))%8 : x===5 ? 72 : 49,
        strokeWidth:y ? 2 : 4, type:y && y%3 ? 'rectangle' : 'ellipse'};
      const i=nodes.length;
      lookup.set(x+','+y,i);
      nodes.push(at(b, (x-5)*559+Math.round(65*Math.sin(.77*y+.4*x)), y*320+shift));
      if(y) links.push([id(x,y-Math.sign(y)),i]);
      else if(x) links.push([id(x-1,0),i]);
    }
  });
  for (const [x,y] of [[0,-3],[2,3],[3,-2],[4,-5],[5,5],[6,-3],[8,4],[9,-2]])
    links.push([id(x,y),id(x+1,y)]);
  return {nodes,links};
}

// Only add captions where the independent target really has space. The
// labelled and unlabelled versions have identical nodes, edges, and targets.
function captions(edges, routes, nodes, fraction, r, scale, family) {
  const placed=[];
  const goal=Math.round(fraction*edges.length) || 1;
  const watch=['first','check','set up','start','record','time','check','check','needs',
    'choose','mount','adjust','locate','follow','set','review','save','draw','note','affects','then','helps'];
  for(const i of shuffle(slots(edges.length),r)) {
    if(routes[i].points.length!==2) continue;
    const edge=edges[i], [a,b]=routes[i].points;
    const words=family==='observatory' ? [watch[i]] : ['via','next','to','from','then','near','along'];
    for(const word of shuffle(words,r)) {
      const label={width:(8+word.length*(15+Math.floor(r()*8)))*scale, height:(21+Math.floor(r()*18))*scale};
      const startGap=r()<.1 ? Math.floor(r()*25) : 4;
      const endGap=r()<.1 ? Math.floor(r()*25) : 4;
      const trial={...edge,label,startGap,endGap};
      const rect=labelBox(trial,[a,b]), pad=around(rect,10*scale);
      if(nodes.some(n=>gap(n,pad)<0) || placed.some(q=>gap(q,pad)<0) ||
        routes.some((q,j)=>j!==i && (q.points.length===2 ? hits(...q.points,pad) :
          q.points.some((p,k)=>k>0 && hits(q.points[k-1],p,pad))))) continue;
      Object.assign(edge,{label,caption:word,startGap,endGap});
      placed.push(rect);
      break;
    }
    if(placed.length>=goal) break;
  }
}
function control({family,seed,size,labels,scale}) {
  const showcase=SHOWCASE.includes(family);
  if (!SPLITS.all.includes(family)) throw Error('Unknown family: '+family);
  const min=HOLDOUT.includes(family) ? 6 : 2;
  if (!Number.isSafeInteger(seed) || !showcase && (!Number.isInteger(size)||size<min||size>1536) ||
      !Number.isFinite(scale)||scale<.25||scale>4 || !(Number(labels)>=0&&Number(labels)<=1))
    throw Error('Expected integer seed, size '+min+'..1536, scale .25..4 and labels false/true/0..1');
  const key=[family,showcase ? 'showcase' : size, seed].join('/');
  const r=random(key), order=random(key+'/order'), style=random(key+'/style');
  const plan=family==='observatory' ? observatory() : family==='transit' ? transit() :
    family==='braid' ? braid(size,r) : family==='switchyard' ? switchyard(size,r) :
    family==='truss' ? truss(size,r) : family==='islets' ? islets(size,r) :
    family==='ribbon'||family==='feedback' ? pathMap(size,r,family==='feedback') :
    family==='whorl' ? whorl(size,r) : grow(family,size,r);
  const ids=(prefix,list)=>shuffle(slots(list.length),order).map(i=>prefix+i.toString(36));
  const nid=ids('n',plan.nodes),eid=ids('e',plan.links);
  const nodes=plan.nodes.map((q,i)=>({...q,id:nid[i],
    x:q.x*scale,y:q.y*scale,width:q.width*scale,height:q.height*scale,fontSize:q.fontSize*scale}));
  const edges=[],routes=[];
  for(let i=0; i<plan.links.length; ++i) {
    let [a,b,lane]=plan.links[i];
    if(!showcase && !STRESS.includes(family) && !VARIED.includes(family) && style()<.18) [a,b]=[b,a];
    const main=Math.min(nodes[a].fontSize,nodes[b].fontSize)>=40*scale;
    const strokeWidth=family==='archipelago' ? (style()<.04 ? 4 : 2) :
      style()<(main ? .56 : .09) ? 4 : style()<.14 ? 1 : 2;
    edges.push({id:eid[i],source:nid[a],target:nid[b],strokeWidth});
    routes.push({id:eid[i],points:track(nodes[a],nodes[b],lane)});
  }
  if(labels) captions(edges,routes,nodes,labels===true ? .25 : labels,random(key+'/labels'),scale,family);
  const positions=nodes.map(({id,x,y,width,height})=>({id,x,y,width,height}));
  return {key,nodes:shuffle(nodes,order),edges:shuffle(edges,order),
    target:{ok:true,positions:shuffle(positions,order),routes:shuffle(routes,order)}};
}
// Swap two connected neighbourhoods as a whole. A solver can preserve local
// relationships here even though the through-links have become a tangle.
function displace(base,r) {
  const adj=new Map(base.nodes.map(b=>[b.id,[]]));
  for(const e of base.edges) {
    adj.get(e.source).push(e.target);adj.get(e.target).push(e.source);
  }
  function distances(id) {
    const d=new Map([[id,0]]);
    for(const [i,v] of d) for(const j of adj.get(i)) if(!d.has(j)) d.set(j,v+1);
    return d;
  }
  const a=distances(base.nodes[Math.floor(r()*base.nodes.length)].id);
  const b=distances([...a.keys()].at(-1)), groups=[[0,0,0],[0,0,0]];
  const side=n=>a.size===adj.size ? Number(a.get(n.id)>b.get(n.id)) : Number(!a.has(n.id));
  for(const n of base.nodes) {
    const g=groups[side(n)],[x,y]=middle(n);
    g[0]+=x;g[1]+=y;g[2]++;
  }
  const [p,q]=groups.map(([x,y,count])=>[x/count,y/count]);
  return n=>{
    const s=side(n) ? -1 : 1;
    return {...n,x:n.x+s*(q[0]-p[0]),y:n.y+s*(q[1]-p[1])};
  };
}
function scrambleControl(base,spec,scramble) {
  if(!ALL_SCRAMBLES.includes(scramble)) throw Error('Unknown scramble: '+scramble);
  const {family,seed,labels,scale}=spec, size=base.nodes.length;
  const r=random(base.key+'/scramble/'+scramble), shuffled=shuffle(base.nodes,r);
  const points=base.nodes.map(middle);
  const lo=[0,1].map(i=>Math.min(...points.map(p=>p[i])));
  const span=[0,1].map(i=>Math.max(...points.map(p=>p[i]))-lo[i]);
  const rand=(i)=>lo[i]+span[i]*r();
  const clouds=slots(3).map(()=>[rand(0),rand(1)]);
  const move=scramble==='branches' && displace(base,r);
  const nodes=base.nodes.map((n,i)=>{
    switch(scramble) {
      case 'clean': return {...n};
      case 'permute': return at(n,...middle(shuffled[i]));
      case 'scatter': return at(n,rand(0),rand(1));
      case 'squash': return at(n,lo[0]+.69*(points[i][0]-lo[0]),lo[1]+.38*(points[i][1]-lo[1]));
      case 'branches': return move(n);
      case 'pile': {
        const [x,y]=clouds[Math.floor(r()*clouds.length)];
        return at(n,x+(r()-.5)*220*scale,y+(r()-.5)*145*scale);
      }
      case 'perturb': return r()<.24 ? {...n,x:n.x+(r()-.5)*490*scale,y:n.y+(r()-.5)*390*scale} : {...n};
    }
  });
  // A tiny board may draw the identity permutation or skip every perturbation.
  // Reserve unchanged inputs for the explicit retention control.
  if(scramble!=='clean' && nodes.every((q,i)=>
    Math.abs(q.x-base.nodes[i].x)+Math.abs(q.y-base.nodes[i].y)<1e-6)) {
    if(scramble==='permute') {
      nodes[0]=at(base.nodes[0],...middle(base.nodes[1]));
      nodes[1]=at(base.nodes[1],...middle(base.nodes[0]));
    } else nodes[Math.floor(r()*size)].x+=135*scale;
  }
  const id=[family,size,seed,scale,labels===true ? .25 : Number(labels),scramble].join('/');
  return {id,family,size,seed,scale,labels,scramble,
    input:{nodes,edges:structuredClone(base.edges),obstacles:[]},target:structuredClone(base.target)};
}
function makeCase({family='canopy',seed=1,size=36,scramble='scatter',labels=false,scale=1}={}) {
  const spec={family,seed,size,labels,scale};
  return scrambleControl(control(spec),spec,scramble);
}
function* cases({split='train',families,sizes=[36,108],seeds=[1],scrambles=SCRAMBLES,labels=false,scale=1}={}) {
  if(!Object.hasOwn(SPLITS,split)) throw Error('Unknown split: '+split);
  for(const family of families||SPLITS[split]) for(const size of SHOWCASE.includes(family) ? [0] : sizes)
    for(const seed of seeds) for(const flag of Array.isArray(labels) ? labels : [labels]) {
      const spec={family,size,seed,labels:flag,scale}, base=control(spec);
      for(const s of scrambles) yield scrambleControl(base,spec,s);
    }
}
module.exports={TRAIN,HOLDOUT,STRESS,VARIED,SHOWCASE,SPLITS,SCRAMBLES,ALL_SCRAMBLES,
  makeCase,cases,evaluate,ray,scrambleControl};
