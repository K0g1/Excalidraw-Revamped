"use strict";
/* Actual Settings renderer in a structural DOM and real V8 GC. Positive
 * control deliberately omits close notification. Not native Blink evidence. */
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const A=require("../../extension/appearance.js");
const P=require("../../extension/editor-paper.js");
const UI=require("../../extension/paper-settings.js");
const text=f=>fs.readFileSync(require.resolve("../../extension/"+f),"utf8");
const tick=()=>new Promise(r=>setImmediate(r));
if(typeof global.gc!=="function")throw Error("Run with node --expose-gc");
const observers=new Set(),watch=()=>{
  return {addListener:f=>observers.add(f),removeListener:f=>observers.delete(f)};
};
const storage={local:{get:async()=>({}),set:async()=>{}},onChanged:watch()};
const sh={host:{dataset:{theme:"light"}},querySelector:()=>null,activeElement:null};
let modal=null;
class El{
  constructor(tag){
    this.tag=tag;this.className="";this.children=[];this.attrs={};this.dataset={};this._text="";
    this.listeners=new Map();this.style={setProperty(){}};this.hidden=false;
    this.value="";this.scrollTop=0;this.ownerDocument=doc;
  }
  get classList(){return {contains:v=>this.className.split(" ").includes(v),add:v=>{if(!this.classList.contains(v))this.className+=" "+v;},
    remove:v=>{this.className=this.className.split(" ").filter(c=>c!==v).join(" ");},
    toggle:(v,on)=>{on?this.classList.add(v):this.classList.remove(v);}};}
  get textContent(){return this._text+this.children.map(e=>e.textContent).join("");}
  set textContent(v){this._text=String(v);this.replaceChildren();}
  append(...items){for(const e of items){e.remove();e.parent=this;this.children.push(e);}}
  replaceChildren(...items){for(const e of this.children)e.parent=null;this.children=[];this.append(...items);}
  remove(){if(this.parent){this.parent.children=this.parent.children.filter(e=>e!==this);this.parent=null;}}
  get isConnected(){return this===container||!!this.parent?.isConnected;}
  setAttribute(k,v){this.attrs[k]=String(v);}removeAttribute(k){delete this.attrs[k];}
  addEventListener(k,fn,opts={}){this.listeners.set(k,[...this.listeners.get(k)||[],{fn,once:opts.once}]);}
  fire(k){for(const entry of this.listeners.get(k)||[])entry.fn({target:this,type:k,isTrusted:true});
    this.listeners.set(k,(this.listeners.get(k)||[]).filter(row=>!row.once));}
  get all(){return this.children.flatMap(n=>[n,...n.all]);}
  querySelector(sel){return this.all.find(n=>sel.startsWith(".")?n.classList.contains(sel.slice(1)):n.tag===sel)||null;}
  getBoundingClientRect(){return {top:0,left:0,right:400,bottom:300};}
  focus(){sh.activeElement=this;}
}
const doc={createElement:t=>new El(t),createElementNS:(_,t)=>new El(t),addEventListener(){},removeEventListener(){}};
const container=new El("div");
const node=(tag,c,s)=>{const e=new El(tag);if(c)e.className=c;if(s)e.textContent=s;return e;};
const btn=(label,cb,opts={})=>{const el=node("button",opts.cls,label);el.setAttribute("aria-label",label);el.addEventListener("click",cb);return el;};
const ctx=vm.createContext({document:doc,chrome:{storage},navigator:{platform:"Linux"},performance,structuredClone,
  console,setTimeout,clearTimeout,requestAnimationFrame:setImmediate,cancelAnimationFrame:clearImmediate,
  addEventListener(){},dispatchEvent(){},CustomEvent:class{},TextEncoder});
ctx.parent=ctx;
vm.runInContext(text("keyboard.js"),ctx);
vm.runInContext(text("settings-studio.js"),ctx);
const K=ctx.RevKeyboard;K.init();
const appearance=A.observe(storage,()=>modal?.card.fire("exr-theme-state"));
const paper=UI.connect(storage,sh,()=>[],()=>true);
function cycle(closeNotification,requestScroll=false){
  const cover=node("div","cover"),card=node("section","dialog"),head=node("div","heading");
  function end(){
    if(closeNotification)card.fire("exr-studio-close");
    cover.remove();modal=null;sh.activeElement=null;
  }
  head.append(btn("Close dialog",end));card.append(head);cover.append(card);container.append(cover);
  modal={card,end};
  ctx.RevSettingsStudio.render({card,end,node,btn,ico:()=>node("svg"),K,A,appearance,P,paper,sh,
    fitTiming:()=> "manualFit",openUpdates(){},choice(){},storage,again(){}});
  const ref=new WeakRef(card);
  if(requestScroll)card.querySelector(".studio-body").fire("scroll");
  end();
  return ref;
}
async function collect(refs){
  for(let i=0;i<8;i++){await tick();global.gc();}
  await tick();return refs.filter(r=>r.deref()).length;
}
(async()=>{
  await tick();await appearance.ready;await paper.ready;
  const steady=observers.size;
  const good=Array.from({length:17},(_,i)=>cycle(true,i%2===0));
  assert.equal(observers.size,steady,"global storage callbacks must not accumulate on modal close");
  assert.equal(container.children.length,0);
  assert.equal(await collect(good),0,"all normally detached JS card graphs should collect");
  const deliberatelyUnclosedListeners=Array.from({length:3},()=>cycle(false));
  assert.equal(observers.size,steady+3);
  assert.equal(await collect(deliberatelyUnclosedListeners),3,"positive control has a real storage retention root");
  for(const ref of deliberatelyUnclosedListeners)ref.deref().fire("exr-studio-close");
  assert.equal(observers.size,steady);
  assert.equal(await collect(deliberatelyUnclosedListeners),0);
  console.log(JSON.stringify({scope:"Life-cycle of actual Settings JS closures in V8 with a structural DOM, not Chromium DOM/AX",
    cleanCycles:17,retainedAfterNormalClose:0,positiveControlWithCleanupSkipped:3,retainedAfterDelayedCleanup:0,
    applicationLifetimeStorageListeners:steady},null,2));
  paper.close();appearance.close?.();K.destroy();
})().catch(e=>{console.error(e);process.exitCode=1;});
