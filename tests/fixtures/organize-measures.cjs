/* Geometry-only measurements for synthetic controls. No planner scores,
 * hidden graph hints or chosen template coordinates enter the measurements.
 * "Ink" is a conservative stroke-width envelope about straight segments.
 * Native curves, arrowheads, text fitting and editor transactions still need
 * the separate installed-browser tests. Percent fields use a 0..100 scale.
 */
'use strict';
const {intersection,through}=require('../acceptance/map-corpus.cjs');
const EPS=1e-6;
const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const centre=n=>[n.x+n.width/2,n.y+n.height/2];
const stroke=o=>o.strokeWidth??1;
const inflate=(n,d)=>({x:n.x-d,y:n.y-d,width:n.width+2*d,height:n.height+2*d});
const overlaps=(a,b)=>a.x<b.x+b.width-EPS && b.x<a.x+a.width-EPS &&
  a.y<b.y+b.height-EPS && b.y<a.y+a.height-EPS;
const gap=(a,b)=>Math.hypot(Math.max(0,a.x-b.x-b.width,b.x-a.x-a.width),
  Math.max(0,a.y-b.y-b.height,b.y-a.y-a.height));
const quantile=(a,p)=>a.length ? a.slice().sort((x,y)=>x-y)[Math.floor(p*(a.length-1))] : null;
const average=a=>a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
const percent=(a,b)=>b ? 100*a/b : null;
function labelBox(e,points) {
  const {width,height}=e.label, n=points.length;
  let [x,y]=points[Math.floor(n/2)];
  if(n%2===0) {
    const [u,v]=points[n/2-1], d=Math.hypot(x-u,y-v);
    // Only a two-point route has its central pair shortened by binding gaps.
    const s=n===2&&!e.startPort ? Math.min(d/3,e.startGap??4) : 0;
    const t=n===2&&!e.endPort ? Math.min(d/3,e.endGap??4) : 0;
    const f=.5+(s-t)/(2*(d||1));
    x=u+(x-u)*f; y=v+(y-v)*f;
  }
  return {id:e.id,x:x-width/2,y:y-height/2,width,height};
}
function onPort(p,n,fixed) {
  if(fixed) return dist(p,[n.x+n.width*fixed[0],n.y+n.height*fixed[1]])<EPS;
  const x=(p[0]-n.x)*2/n.width-1,y=(p[1]-n.y)*2/n.height-1;
  const f=n.type==='diamond' ? Math.abs(x)+Math.abs(y) :
    n.type==='ellipse' ? Math.hypot(x,y) : Math.max(Math.abs(x),Math.abs(y));
  return Math.abs(f-1)<EPS;
}
function pointLine(a,b,p) {
  const x=b[0]-a[0], y=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
  return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y);
}
function reenters(a,b,n) {
  const xy=p=>[(p[0]-n.x)*2/n.width-1,(p[1]-n.y)*2/n.height-1];
  if(n.type==='ellipse') return pointLine(xy(a),xy(b),[0,0])<1-EPS;
  if(n.type==='diamond') {
    const rotate=([x,y])=>[x+y,x-y];
    return through(rotate(xy(a)),rotate(xy(b)),{x:-1,y:-1,width:2,height:2});
  }
  return through(a,b,n);
}
function conflicts(lines) {
  let crossings=0,incidentCrossings=0,crossingPairs=0,contacts=0,sharedLength=0,closeTraces=0;
  // Sweep the actual route envelopes. The narrow phase still compares every
  // segment of both arrows, including returns on self-loops.
  // Keep the historical summation order on the small ranker fixtures.
  const sweep=lines.length>256;
  if(sweep) lines.sort((a,b)=>a.left-b.left);
  for(let i=0;i<lines.length;i++) for(let j=sweep?i+1:0;j<(sweep?lines.length:i);j++) {
    if(sweep && lines[j].left>lines[i].right+EPS) break;
    if(lines[j].top>lines[i].bottom+EPS || lines[j].bottom<lines[i].top-EPS) continue;
    const {edge:e,segments:u}=lines[i],{edge:f,segments:v}=lines[j];
    const incident=[e.source,e.target].some(x=>x===f.source||x===f.target);
    const margin=(stroke(e)+stroke(f))/2;
    let count=0,touch=false,shared=0,near=false;
    for(const [a,b] of u) for(const [c,d] of v) {
      if(Math.max(a[0],b[0])+margin<Math.min(c[0],d[0]) ||
         Math.max(c[0],d[0])+margin<Math.min(a[0],b[0]) ||
         Math.max(a[1],b[1])+margin<Math.min(c[1],d[1]) ||
         Math.max(c[1],d[1])+margin<Math.min(a[1],b[1])) continue;
      const x=intersection(a,b,c,d);
      count+=x.proper; touch=touch||x.contact; shared+=x.shared;
      if(!incident && !count && !touch && !shared &&
        Math.min(pointLine(a,b,c),pointLine(a,b,d),pointLine(c,d,a),pointLine(c,d,b))<margin) near=true;
    }
    sharedLength+=shared;
    if(incident) incidentCrossings+=count;
    else {
      crossings+=count; crossingPairs+=Number(count>0);
      contacts+=Number(!!touch); closeTraces+=Number(near&&!count&&!touch&&!shared);
    }
  }
  return {crossings,incidentCrossings,crossingPairs,contacts,sharedLength,closeTraces};
}
function spacing(nodes,adj,lines) {
  const near=[],ems=[];
  const byID=new Map(nodes.map(n=>[n.id,n])), sorted=nodes.slice().sort((a,b)=>a.x-b.x);
  const maxWidth=Math.max(...nodes.map(n=>n.width));
  let recall=0,degree=0,hub=null,nodeOverlaps=0;
  for(const a of nodes) {
    const neighbors=adj.get(a.id), k=neighbors.size;
    // The furthest linked neighbour provides an exact upper bound on
    // k-nearest distance. Keep ties around the cutoff, not every far box.
    const limit=k ? Math.max(...[...neighbors].map(id=>gap(a,byID.get(id))))+2*EPS : Infinity;
    let lo=0,hi=sorted.length;
    while(lo<hi) {
      const mid=(hi+lo)>>>1;
      if(sorted[mid].x<a.x-limit-maxWidth) lo=mid+1; else hi=mid;
    }
    const others=[];
    for(let i=lo;i<sorted.length;i++) {
      const b=sorted[i];
      if(b.x>a.x+a.width+limit) break;
      if(b===a || b.y>a.y+a.height+limit || b.y+b.height<a.y-limit) continue;
      const d=gap(a,b);
      if(d<=limit) others.push([d,neighbors.has(b.id)]);
      if(a.id<b.id && overlaps(a,b)) nodeOverlaps++;
    }
    others.sort((x,y)=>x[0]-y[0]);
    if(others.length) {
      near.push(others[0][0]);
      ems.push(others[0][0]/(a.fontSize||20));
    }
    if(!k) continue;
    // Local cohesion = graph neighbours recovered among the k closest boxes,
    // k = this node's distinct degree. Split ties evenly, never by ID order.
    const cutoff=others[k-1][0];
    let before=0,tied=0,tiedCorrect=0;
    for(const [d,connected] of others) {
      if(d<cutoff-EPS) {before++;recall+=Number(connected);}
      else if(d<=cutoff+EPS) {tied++;tiedCorrect+=Number(connected);}
      else break;
    }
    recall+=(k-before)*tiedCorrect/tied;
    degree+=k;
    if(!hub || k>adj.get(hub.id).size || k===adj.get(hub.id).size &&
      ((a.fontSize||20)>(hub.fontSize||20) || a.fontSize===hub.fontSize&&a.id<hub.id)) hub=a;
  }
  let hubSpan=null,hubStraightPct=null;
  if(hub) {
    const [x,y]=centre(hub);
    const around=nodes.filter(n=>adj.get(hub.id).has(n.id)).map(n=>{
      const [u,v]=centre(n);return Math.atan2(v-y,u-x);
    }).sort((x,y)=>x-y);
    const gaps=around.map((q,i)=>i ? q-around[i-1] : q-around.at(-1)+2*Math.PI);
    hubSpan=360-Math.max(...gaps)*180/Math.PI;
    const spokes=lines.filter(({edge:e})=>e.source===hub.id||e.target===hub.id);
    hubStraightPct=percent(spokes.filter(l=>l.segments.length===1).length,spokes.length);
  }
  return {nodeOverlaps,nearestP20:quantile(near,.2),nearestMedian:quantile(near,.5),
    nearestP80:quantile(near,.8),nearestEmMedian:quantile(ems,.5),
    crampedPct:percent(ems.filter(x=>x<2).length,ems.length),
    cohesionPct:percent(recall,degree),hubDegree:hub?adj.get(hub.id).size:0,hubSpan,hubStraightPct};
}
function evaluate(input,result) {
  const fail=reason=>({ok:false,safe:false,reason});
  if(!result?.ok) return fail(result?.reason||'no-result');
  const {positions,routes}=result;
  if(!Array.isArray(positions)||!Array.isArray(routes) ||
     positions.length!==input.nodes.length || routes.length!==input.edges.length) return fail('incomplete');
  const outputs=new Map(positions.map(p=>[p?.id,p]));
  const paths=new Map(routes.map(r=>[r?.id,r?.points]));
  const byId=new Map(),adj=new Map();
  for(const n of input.nodes) {
    const p=outputs.get(n.id);
    if(!p||![p.x,p.y,p.width,p.height].every(Number.isFinite)||
       p.width!==n.width||p.height!==n.height||n.locked&&(n.x!==p.x||n.y!==p.y)) return fail('invalid-node');
    byId.set(n.id,{...n,x:p.x,y:p.y});adj.set(n.id,new Set());
  }
  const nodes=[...byId.values()], walls=[...nodes,...(input.obstacles||[])];
  const font=quantile(nodes.map(n=>n.fontSize||20),.5);
  const typical=quantile(input.edges.map(stroke),.5);
  const lines=[],labels=[],headline=[],secondary=[],heavy=[],gaps=[],lengths=[];
  let bends=0,bentRoutes=0,portErrors=0,bodyHits=0,inkHits=0,ownBodyHits=0,obstacleOverlaps=0;
  let horizontal=0,vertical=0;
  let labelBoxHits=0,labelLineHits=0,labelLabelHits=0,weight=0,weighted=0,wire=0;
  for(const a of nodes) for(const o of input.obstacles||[]) obstacleOverlaps+=Number(overlaps(a,o));
  for(const e of input.edges) {
    const a=byId.get(e.source),b=byId.get(e.target),p=paths.get(e.id);
    if(!Array.isArray(p)||p.length<2 || !p.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite)))
      return fail('invalid-route');
    if(!onPort(p[0],a,e.startPort)||!onPort(p.at(-1),b,e.endPort)) portErrors++;
    if(a!==b) {adj.get(a.id).add(b.id);adj.get(b.id).add(a.id);}
    const segments=[];
    let length=0,loX=p[0][0],loY=p[0][1],hiX=loX,hiY=loY;
    for(let i=1;i<p.length;i++) {
      const u=p[i-1],v=p[i],d=dist(u,v);
      if(d<EPS) return fail('collapsed-segment');
      length+=d;
      loX=Math.min(loX,v[0]);hiX=Math.max(hiX,v[0]);
      loY=Math.min(loY,v[1]);hiY=Math.max(hiY,v[1]);
      if(i>1) {
        const q=p[i-2];
        if((u[0]-q[0])*(v[0]-u[0])+(u[1]-q[1])*(v[1]-u[1])<(1-1e-8)*d*dist(q,u)) bends++;
      }
      segments.push([u,v]);
    }
    // Count every multipoint route even if its waypoints happen to be collinear.
    bentRoutes+=Number(p.length>2);
    if(p.length===2) {
      const angle=Math.atan2(hiY-loY,hiX-loX)*180/Math.PI;
      horizontal+=Number(angle<8);
      vertical+=Number(angle>82);
    }
    if(e.label) labels.push(labelBox(e,p));
    const pad=stroke(e)/2;
    lines.push({edge:e,segments,left:loX-pad,right:hiX+pad,top:loY-pad,bottom:hiY+pad});
    for(const n of walls) {
      if(n===a||n===b) {
        if(segments.some(([u,v],i)=>!(i===0&&n===a&&e.startPort) &&
          !(i===segments.length-1&&n===b&&e.endPort) && reenters(u,v,n))) ownBodyHits++;
      } else {
        const margin=(stroke(e)+stroke(n))/2;
        if(hiX<n.x-margin || loX>n.x+n.width+margin ||
           hiY<n.y-margin || loY>n.y+n.height+margin) continue;
        const pad=inflate(n,margin);
        bodyHits+=Number(segments.some(([u,v])=>through(u,v,n)));
        inkHits+=Number(segments.some(([u,v])=>through(u,v,pad)));
      }
    }
    // Independent, continuous weight: both ends must be emphasized. Keep
    // heavy strokes and large-to-large links visible as raw cohorts, too.
    const ratio=Math.min(a.fontSize||20,b.fontSize||20)/font;
    const w=Math.max(1,ratio)*Math.sqrt(stroke(e)/typical);
    weight+=w;weighted+=w*length;wire+=length;lengths.push(length);gaps.push(gap(a,b));
    (ratio>=1.4 ? headline : secondary).push(length);
    if(stroke(e)>typical) heavy.push(length);
  }
  for(const [i,label] of labels.entries()) {
    for(const b of walls) labelBoxHits+=Number(overlaps(label,inflate(b,stroke(b)/2)));
    for(let j=0;j<i;j++) labelLabelHits+=Number(overlaps(label,labels[j]));
    for(const {edge:e,segments,left,right,top,bottom} of lines) if(e.id!==label.id) {
      if(right<label.x || left>label.x+label.width || bottom<label.y || top>label.y+label.height) continue;
      const pad=inflate(label,stroke(e)/2);
      labelLineHits+=Number(segments.some(([u,v])=>through(u,v,pad)));
    }
  }
  const local=spacing(nodes,adj,lines);
  const safe=!(local.nodeOverlaps+obstacleOverlaps+portErrors+ownBodyHits+inkHits+bodyHits+
    labelBoxHits+labelLineHits+labelLabelHits);
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  const include=([x,y])=>{x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1);};
  for(const b of nodes.concat(labels)){include([b.x,b.y]);include([b.x+b.width,b.y+b.height]);}
  for(const {points} of routes) points.forEach(include);
  const width=x1-x0,height=y1-y0,area=width*height;
  const areaFactor=area/nodes.reduce((sum,b)=>sum+b.width*b.height,0);
  return {ok:true,safe,nodes:nodes.length,edges:lines.length,labels:labels.length,
    portErrors,obstacleOverlaps,ownBodyHits,bodyHits,inkHits,labelBoxHits,labelLineHits,labelLabelHits,
    ...local,...conflicts(lines),bends,bentRoutes,straightPct:percent(lines.length-bentRoutes,lines.length),
    horizontalPct:percent(horizontal,lines.length),verticalPct:percent(vertical,lines.length),
    diagonalPct:percent(lines.length-bentRoutes-horizontal-vertical,lines.length),
    wire,meanLength:average(lengths),lengthMedian:quantile(lengths,.5),lengthP80:quantile(lengths,.8),
    weightedMean:weight?weighted/weight:null,headlineLinks:headline.length,headlineMean:average(headline),
    secondaryMean:average(secondary),heavyLinks:heavy.length,heavyMean:average(heavy),
    gapP20:quantile(gaps,.2),gapMedian:quantile(gaps,.5),gapP80:quantile(gaps,.8),
    area,areaFactor,occupancyPct:100/areaFactor,
    aspect:Math.max(width,height)/Math.min(width,height)};
}
module.exports={evaluate,labelBox};
