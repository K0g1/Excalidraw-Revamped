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
