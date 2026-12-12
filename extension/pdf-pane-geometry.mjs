/** Geometry is normalized to the page in its intrinsic PDF /Rotate orientation.
 * This keeps selections independent of CSS fit, pixel ratio and displayed turns. */
export const limits = Object.freeze({input:64*1024*1024, displayPixels:4_000_000,
  cropPixels:4_000_000, edge:3072, encoded:12*1024*1024, maxLayout:16384});
export const clamp=(n,min=0,max=1)=>Math.max(min,Math.min(max,n));
export function rectangle(a,b){
  return {x0:clamp(Math.min(a.x,b.x)),y0:clamp(Math.min(a.y,b.y)),
          x1:clamp(Math.max(a.x,b.x)),y1:clamp(Math.max(a.y,b.y))};
}
export function valid(r){return !!r&&[r.x0,r.y0,r.x1,r.y1].every(Number.isFinite)
  &&r.x0>=0&&r.y0>=0&&r.x1<=1&&r.y1<=1&&r.x1>r.x0&&r.y1>r.y0;}
export function oriented(r,steps){
  if(!r)return null;
  for(let i=0;i<((steps%4)+4)%4;i++)r={x0:1-r.y1,y0:r.x0,x1:1-r.y0,y1:r.x1};
  return r;
}
export function fixedCorner(r,corner){
  return {x:corner.endsWith('w')?r.x1:r.x0,y:corner.startsWith('n')?r.y1:r.y0};
}
export function keyAdjust(r,handle,dx,dy,minX,minY){
  if(handle==='move'){
    dx=clamp(dx,-r.x0,1-r.x1);dy=clamp(dy,-r.y0,1-r.y1);
    return {x0:r.x0+dx,y0:r.y0+dy,x1:r.x1+dx,y1:r.y1+dy};
  }
  const s={...r};
  if(handle.endsWith('w'))s.x0=clamp(s.x0+dx,0,Math.max(0,s.x1-minX));
  else s.x1=clamp(s.x1+dx,Math.min(1,s.x0+minX),1);
  if(handle.startsWith('n'))s.y0=clamp(s.y0+dy,0,Math.max(0,s.y1-minY));
  else s.y1=clamp(s.y1+dy,Math.min(1,s.y0+minY),1);
  return s;
}
export function finitePage(w,h){
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w>10_000_000||h>10_000_000)
    throw Error('Unsupported PDF page dimensions.');
}
export function scaleWithin(w,h,wanted,edge,pixels){
  finitePage(w,h);
  return Math.min(wanted,edge/w,edge/h,Math.sqrt(pixels/w/h));
}
export function cropRaster(w,h,r){
  finitePage(w,h);if(!valid(r))throw Error('Select part of a page first.');
  const dw=(r.x1-r.x0)*w,dh=(r.y1-r.y0)*h;
  if(dw<.005||dh<.005)throw Error('Select a larger area.');
  const s=scaleWithin(dw,dh,8/3,limits.edge,limits.cropPixels);
  const width=Math.max(1,Math.floor(dw*s)),height=Math.max(1,Math.floor(dh*s));
  return {scale:s,width,height,left:w*s*r.x0,top:h*s*r.y0,
    logicalWidth:Math.max(1,dw*4/3),logicalHeight:Math.max(1,dh*4/3)};
}

// Page numbers are 1-based. Unseen pages use the first page's aspect ratio.
// A Fenwick tree stores the exceptions: no PDF fetch, DOM node or linear walk
// for each skipped page when jumping to the end of a long document.
export const pageGap=12;
export class PageStrip {
  constructor(count,w,h){
    finitePage(w,h);
    if(!Number.isSafeInteger(count)||count<1||count>100000)throw Error('Unsupported PDF page count.');
    this.count=count;this.first={w,h};this.sizes=new Map();this.delta=new Float64Array(count+1);
  }
  configure(width,height,zoom,rotation){
    this.width=Math.max(1,width);this.zoom=zoom;this.swap=rotation%2!==0;
    // Even a stack of unusually thin strips needs a usable hit area and a
    // bounded number of placeholders. Never distort a page to fill the row.
    this.minRow=Math.max(pageGap+1,Math.ceil(height/12));
    this.delta.fill(0);this.defaultSize=this.scaled(this.first);
    for(const [n,unit] of this.sizes)this.add(n,this.scaled(unit).row-this.defaultSize.row);
  }
  scaled(unit){
    const w=this.swap?unit.h:unit.w,h=this.swap?unit.w:unit.h;
    const cssScale=scaleWithin(w,h,this.zoom===null?this.width/w:this.zoom*4/3,limits.maxLayout,limits.maxLayout**2);
    if(!Number.isFinite(cssScale))throw Error('Unsupported PDF page dimensions.');
    const width=Math.max(1,w*cssScale),height=Math.max(1,h*cssScale);
    return {w,h,cssScale,width,height,row:Math.max(this.minRow,height+pageGap)};
  }
  size(n){return this.sizes.has(n)?this.scaled(this.sizes.get(n)):this.defaultSize;}
  add(n,d){for(let i=n;i<=this.count;i+=i&-i)this.delta[i]+=d;}
  measure(n,w,h){
    finitePage(w,h);
    if(!Number.isInteger(n)||n<1||n>this.count)throw Error('Invalid page number.');
    if(this.sizes.has(n)||(w===this.first.w&&h===this.first.h))return false;
    const unit={w,h},size=this.scaled(unit);
    this.sizes.set(n,unit);this.add(n,size.row-this.defaultSize.row);return true;
  }
  top(n){
    let y=(n-1)*this.defaultSize.row;
    for(let i=n-1;i>0;i-=i&-i)y+=this.delta[i];
    return y;
  }
  get height(){return this.top(this.count)+this.size(this.count).height;}
  at(y){
    let left=1,right=this.count;
    while(left<right){
      const mid=Math.ceil((left+right)/2);
      if(this.top(mid)<=y)left=mid;else right=mid-1;
    }
    return left;
  }
  window(y,view){
    const first=this.at(y),last=this.at(y+view);
    return {first,last,from:Math.max(1,first-1),to:Math.min(this.count,last+1)};
  }
}

// Blink clamps very tall CSS boxes. Compress only the scrollbar's range, not
// the page positions in the viewport. Adjacent wheel deltas remain 1:1.
export function scrollRange(height,view){
  const physical=Math.min(height,16_000_000);
  const end=h=>Math.max(0,Math.round(h+2*pageGap)-view);
  const max=end(height),track=end(physical);
  // Do not shrink the ends of the track. On the penultimate page, a small
  // wheel movement should not hit the hard stop and skip the remaining pages.
  const pad=Math.min(65536,track/4);
  function map(y,a,b){
    if(a===b||y<=pad)return y;
    if(y>=a-pad)return b-(a-y);
    return pad+(y-pad)*(b-2*pad)/(a-2*pad);
  }
  return {physical,max,track,
    toTrack:y=>map(y,max,track),
    fromTrack:(y,last,origin)=>max===track?y:
      y===0||y===track||Math.abs(y-last)>Math.max(4096,view*2)?map(y,track,max):clamp(y+origin,0,max)};
}
