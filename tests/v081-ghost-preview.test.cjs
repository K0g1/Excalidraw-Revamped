const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const assert=require('node:assert/strict');

const code=readFileSync(resolve(__dirname,'../extension/editor-ghost-preview.js'),'utf8');
const css=readFileSync(resolve(__dirname,'../extension/ghost-preview.css'),'utf8');
const ctx=vm.createContext({requestAnimationFrame(){throw Error('preview scheduled work');},setTimeout(){throw Error('preview scheduled work');}});
vm.runInContext(code,ctx);
const G=ctx.RevGhostPreview;
const view=Object.freeze({zoom:1.25,scrollX:-30,scrollY:11,width:910,height:650});
const item=(type,overrides={})=>Object.freeze({id:type,type,x:108.25,y:-16,width:120,height:60,strokeColor:'#e06040',...overrides});

class Node {
  constructor(doc,name){this.ownerDocument=doc;this.name=name;this.parentNode=null;this.children=[];this.attrs=new Map();this.writes=[];this.style={value:new Map,setProperty:(k,v)=>this.style.value.set(k,String(v))};}
  setAttribute(k,v){this.attrs.set(k,v);this.writes.push(k);}
  getAttribute(k){return this.attrs.get(k)??null;}
  get isConnected(){return this.name==='document'||!!this.parentNode?.isConnected;}
  append(...items){for(const n of items)this.insertBefore(n,null);}
  insertBefore(n,sibling){const index=sibling?this.children.indexOf(sibling):this.children.length;assert.ok(index>=0);n.remove();n.parentNode=this;this.children.splice(index,0,n);}
  remove(){const p=this.parentNode;if(p){p.children.splice(p.children.indexOf(this),1);this.parentNode=null;}}
  replaceWith(n){const p=this.parentNode;p.insertBefore(n,this);this.remove();}
  matches(s){return s[0]==='.'&&this.getAttribute('class')?.split(' ').includes(s.slice(1));}
  closest(s){for(let n=this;n;n=n.parentNode)if(s==='[inert]'&&n.attrs.has('inert'))return n;return null;}
  querySelector(s){for(const n of this.children){if(n.matches(s))return n;const deep=n.querySelector(s);if(deep)return deep;}return null;}
  descendant(predicate){for(const n of this.children){if(predicate(n))return n;const next=n.descendant(predicate);if(next)return next;}return null;}
  addEventListener(){throw Error('preview installed DOM listeners');}
}
function fixture(){
  const doc={createElementNS(ns,n){assert.equal(ns,'http://www.w3.org/2000/svg');return new Node(doc,n);}};
  const body=new Node(doc,'document'),host=new Node(doc,'board'),pane=new Node(doc,'surface');
  pane.setAttribute('class','excalidraw');body.append(host);host.append(pane);
  return {doc,body,host,pane};
}
const marker=(node,attr)=>node.descendant(n=>n.attrs.has(attr));

test('ray endpoints, actual zero-origin transform, shape corners and native font metadata',()=>{
  assert.equal(G.pose(view),'matrix(1.25 0 0 1.25 -37.5 13.75)');
  assert.equal(G.pose({...view,zoom:{value:.25}}),'matrix(0.25 0 0 0.25 -7.5 2.75)');
  assert.equal(G.pose({...view,zoom:0}),null);
  assert.equal(G.pose({...view,readOnly:true}),null);
  assert.equal(G.pose({...view,editing:true}),null);
  assert.equal(G.geometry(item('rectangle')).path,'M0 0H120V60H0Z');
  assert.match(G.geometry(item('rectangle',{roundness:{type:3}})).path,/^M15 0H105Q/);
  assert.match(G.geometry(item('diamond',{roundness:{type:2}})).path,/Q60 0/);
  assert.match(G.geometry(item('ellipse')).path,/^M0 30A60 30/);
  assert.equal(G.geometry(item('rectangle',{angle:Math.PI/2})).transform,'translate(108.25 -16) rotate(90 60 30)');
  const text=G.geometry(item('text',{fontFamily:3,fontSize:24,text:'Safe <tag>\r\nsecond',lineHeight:1.2,textAlign:'right'}));
  assert.equal(text.text.join('|'),'Safe <tag>|second');assert.equal(text.align,'end');assert.equal(text.font,'Cascadia');
  assert.ok(Math.abs(text.lineHeight-28.8)<1e-8);
  assert.match(G.geometry(item('image')).decoration,/^M\d/);
});

test('real linear point origin, reversal, mixed endpoint types and explicit null',()=>{
  const a=item('arrow',{width:140,height:25,points:[[0,0],[-80,0],[-140,25]],angle:Math.PI,startArrowhead:'bar',endArrowhead:'arrow'});
  const g=G.geometry(a);
  assert.equal(g.path,'M0 0L-80 0L-140 25');assert.match(g.heads,/L-140 25L/);
  assert.equal(g.transform,'translate(108.25 -16) rotate(180 -70 12.5)');
  assert.equal(G.geometry({...a,startArrowhead:null,endArrowhead:null}).heads,'');
  assert.equal(G.geometry({...a,points:[[],null]}),null);
  assert.equal(G.geometry({...a,points:Array.from({length:130},()=>[0,0])}),null);
  assert.equal(G.geometry({...a,strokeColor:'url(https://unwanted.invalid)'}).ink,null);
  assert.equal(G.geometry({...a,strokeColor:'#abcde'}).ink,null);
});

test('own editor only, noninteractive SVG hooks and one camera-attribute change on pan',()=>{
  const {pane,host,doc}=fixture(),other=fixture(),allowed={value:true};
  const lens=new Node(doc,'aside');lens.setAttribute('class','exr-selection-magnifier');pane.append(lens);
  const R=G.install({root:host,isAllowed:()=>allowed.value});
  const rectangle=item('rectangle',{opacity:62,roughness:1,strokeStyle:'dotted',backgroundColor:'#f4ca90',fillStyle:'cross-hatch'});
  const arrow=item('arrow',{points:[[0,0],[28,-23]],endArrowhead:'arrow'});
  assert.equal(R.update({elements:[rectangle,arrow],view}),true);
  const svg=marker(pane,'data-exr-branch-preview'),camera=svg.children[0],body=marker(camera.children[1],'data-exr-branch-ghost');
  assert.equal(svg.parentNode,pane);assert.equal(pane.children[0],svg);assert.equal(other.pane.children.length,0);
  assert.equal(svg.getAttribute('aria-hidden'),'true');assert.equal(svg.getAttribute('focusable'),'false');
  assert.equal(body.getAttribute('data-ghost-stroke'),'dotted');
  assert.equal(body.style.value.get('--exr-ghost-opacity'),'0.62');
  assert.ok(body.querySelector('.exr-branch-ghost-hatch'));assert.equal(body.querySelector('.exr-branch-ghost-ink').getAttribute('vector-effect'),'non-scaling-stroke');
  assert.equal(camera.children[0].children[0].getAttribute('data-ghost-kind'),'arrow');
  assert.equal(R.update({elements:[rectangle,arrow],view}),true);
  assert.equal(camera.children[1].children[0],body);assert.equal(camera.writes.filter(k=>k==='transform').length,1);
  assert.equal(R.setView({...view,zoom:2,scrollX:5}),true);
  assert.equal(camera.getAttribute('transform'),'matrix(2 0 0 2 10 22)');assert.equal(camera.children[1].children[0],body);
  assert.equal(R.update({elements:[rectangle],view}),true);assert.equal(camera.children[0].children.length,0);
  allowed.value=false;assert.equal(R.setView(view),false);assert.equal(svg.isConnected,false);assert.equal(lens.isConnected,true);
});

test('no stale preview on scene/permission cancellation, no references across mount or disposal',()=>{
  const {pane,host}=fixture(),R=G.install({root:pane});
  const txt=item('text',{text:'<img autoplay onload=never>'});
  assert.equal(R.update({elements:[],view}),false);assert.equal(pane.children.length,0);
  assert.equal(R.update({elements:[txt],view}),true);
  let svg=marker(pane,'data-exr-branch-preview');
  assert.equal(svg.querySelector('.exr-branch-ghost-text').children[0].textContent,txt.text);
  host.setAttribute('inert','');assert.equal(R.update({elements:[txt],view}),false);assert.equal(svg.isConnected,false);
  host.attrs.delete('inert');assert.equal(R.update({elements:[txt],view}),true);
  svg=marker(pane,'data-exr-branch-preview');R.clear();assert.equal(svg.isConnected,false);
  assert.equal(R.update({elements:[txt],view}),true);R.close();
  assert.equal(R.update({elements:[txt],view}),false);assert.equal(R.setView(view),false);assert.equal(pane.children.length,0);
});

test('CSS is pane-scoped, has desktop/high-contrast layers and never animates',()=>{
  assert.match(css,/\.excalidraw>\.exr-branch-ghost/);
  assert.match(css,/overflow:hidden/);assert.match(css,/pointer-events:none!important/);
  assert.match(css,/--zIndex-interactiveCanvas/);assert.match(css,/forced-colors:active/);
  assert.match(css,/theme--dark/);assert.match(css,/stroke-dasharray/);
  assert.doesNotMatch(css,/animation\s*:|transition\s*:|@keyframes/);
});
