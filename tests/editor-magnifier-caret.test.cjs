"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const C=require("../extension/editor-magnifier-caret.js");

test("idle canvas soft line breaks and trimmed spaces map to canonical textarea UTF-16 offsets",()=>{
  const original="optical  lens\r\n\r\n  keep indent\rfinal";
  const shown="optical\nlens\n\n  keep indent\nfinal";
  const m=C.offsetMap(original,shown),s=original.replace(/\r\n?/g,"\n");
  assert.equal(m.source,s);
  for(const word of ["optical","lens","  keep","final"])assert.equal(m.at(shown.indexOf(word)),s.indexOf(word),word);
  assert.equal(m.at(shown.indexOf("\n")),7);
  assert.equal(m.at(shown.indexOf("\n\n")+1),s.indexOf("\n\n")+1);
  assert.equal(m.at(shown.length),s.length);
  assert.equal(C.offsetMap("someone replaced this label","optical lens"),null);
  assert.equal(C.offsetMap("prefix lorem ipsum","prefix"),null);
});

test("caret hits never split ZWJ emoji, regional flags, skin tones, or a decomposed letter",()=>{
  const value="e\u0301👩🏽‍🚀🇨🇦✌🏽字";
  const cuts=[0,2,9,13,16,17];
  assert.deepEqual(C.boundaries(value),cuts);
  const same=C.offsetMap(value,value),derived=C.offsetMap(value,"é👩🏽‍🚀\n🇨🇦✌🏽字");
  for(let i=0;i<=value.length;i++)assert.ok(cuts.includes(same.at(i)),i);
  assert.equal(derived.at(1),2);
  assert.equal(derived.at(9),9);
  assert.equal(derived.at("é👩🏽‍🚀\n🇨🇦".length),13);
  assert.equal(derived.at("é👩🏽‍🚀\n🇨🇦✌🏽字".length),17);
  const t=C.offsetMap("one\ttwo","one        two");
  assert.equal(t.at(11),4);
  assert.equal(t.at(14),7);
});

test("exactly one logical owner and its reciprocal caption can expose an edit target",()=>{
  const text={id:"caption",type:"text",containerId:"arrow"};
  const arrow={id:"arrow",type:"arrow",boundElements:[{id:"caption",type:"text"}]};
  const free={id:"free",type:"text"};
  assert.deepEqual(C.labelFor([arrow,text],"caption"),{owner:arrow,label:text});
  assert.deepEqual(C.labelFor([free],null),{owner:null,label:free});
  assert.equal(C.labelFor([arrow,text],"free"),null);
  assert.equal(C.labelFor([text],null),null);
  assert.equal(C.labelFor([arrow,text,free],null),null);
  assert.equal(C.labelFor([free,arrow],null),null);
  assert.equal(C.labelFor([{...arrow,locked:true},text],null),null);
  assert.equal(C.labelFor([{...arrow,boundElements:[]},text],null),null);
});

function equalPair(a,b){
  assert.ok(a.length===b.length&&a.every((n,i)=>Math.abs(n-b[i])<.0001),`${a} differs from ${b}`);
}
test("project actual textarea corners, not a rotated bounding box, through zoom, scroll and split pane offsets",()=>{
  const w=182.47,h=52.7,wx=-132.58,wy=292.1;
  for(const angle of [0,.422,Math.PI/4,Math.PI/2,-2.7,Math.PI])for(const zoom of [.1,.75,1,2.4,7]){
    const state={zoom:{value:zoom},offsetLeft:718,offsetTop:93,scrollX:-44.4,scrollY:200.21};
    const ox=(wx+state.scrollX)*zoom+state.offsetLeft,oy=(wy+state.scrollY)*zoom+state.offsetTop;
    const cos=Math.cos(angle),sin=Math.sin(angle),m=[zoom*cos,zoom*sin,-zoom*sin,zoom*cos];
    const corners=[[0,0],[w,0],[0,h],[w,h]].map(([x,y])=>[ox+m[0]*x+m[2]*y,oy+m[1]*x+m[3]*y]);
    const rect={left:Math.min(...corners.map(p=>p[0])),top:Math.min(...corners.map(p=>p[1]))};
    equalPair(C.rectOrigin(rect,w,h,m),[ox,oy]);
    const project=(x,y)=>[1.7*(x+172),1.7*(y-269)],pose=C.textareaPose(rect,w,h,m,state,1.7,project);
    equalPair(pose,[1.7*cos,1.7*sin,-1.7*sin,1.7*cos,...project(wx,wy)]);
    equalPair(C.unproject([pose[4]+pose[0]*12+pose[2]*30,pose[5]+pose[1]*12+pose[3]*30],pose),[12,30]);
  }
});
test("rotating an idle label preserves its center for left, center or right aligned glyphs",()=>{
  const pose=C.idlePose(15,25,600,20,Math.PI/4,.6,(x,y)=>[x*.6+5,y*.6+17]);
  equalPair(C.unproject([(15+300)*.6+5,(25+10)*.6+17],pose),[300,10]);
});

function fixture(){
  const frames=new Map(),calls=[];
  let frame=0,focus=true,renderer,hitNode=null,hitOffset=0,editor,clock=1,data;
  class Events{
    constructor(){this.listeners=new Map();}
    addEventListener(k,cb){const a=this.listeners.get(k)||new Set;a.add(cb);this.listeners.set(k,a);}
    removeEventListener(k,cb){this.listeners.get(k)?.delete(cb);}
    fire(k,defaults={}){for(const cb of this.listeners.get(k)||[])cb({isTrusted:true,target:this,preventDefault(){},stopPropagation(){},...defaults});}
  }
  class Highlight extends Set{}
  const win=Object.assign(new Events(),{
    requestAnimationFrame(fn){frames.set(++frame,fn);return frame;},cancelAnimationFrame(i){frames.delete(i);},
    performance:{now:()=>clock},CSS:{highlights:new Map},Highlight,matchMedia:()=>Object.assign(new Events(),{matches:true}),
    MutationObserver:class{observe(){}disconnect(){}},KeyboardEvent:class{constructor(type,props){Object.assign(this,{type},props);}},
    DOMMatrixReadOnly:class{constructor(){Object.assign(this,{is2D:true,a:1,b:0,c:0,d:1});}},
    getComputedStyle(){return {width:"120px",height:"43.5px",lineHeight:"20px",fontSize:"16px",padding:"0px",
      transform:"none",color:"#111111",opacity:"1",fontFamily:"sans-serif",whiteSpace:"pre-wrap"};},
  });
  const doc=Object.assign(new Events(),{defaultView:win,hidden:false,activeElement:null,hasFocus:()=>focus,
    createElement:tag=>new Element(tag),createTextNode:value=>({data:value,get length(){return this.data.length;}}),
    caretPositionFromPoint(){return {offsetNode:hitNode,offset:hitOffset};},
    createRange(){return {setStart(node,offset){this.node=node;this.offset=offset;},setEnd(){},getBoundingClientRect(){
      const left=50+this.offset*8,top=140;return {left,right:left,width:0,top,bottom:top+18,height:18};}};}
  });
  class Element extends Events{
    constructor(tag){super();this.tag=tag;this.ownerDocument=doc;this.style={};this.attrs={};this.children=[];this.isConnected=true;
      this.hidden=false;this.clientWidth=200;this.clientHeight=124;this.lastSelection=null;}
    get firstChild(){return this.children[0];}
    getRootNode(){return doc;}
    append(...children){for(const n of children){this.children.push(n);n.parent=this;}}
    setAttribute(k,v){this.attrs[k]=v;}removeAttribute(k){delete this.attrs[k];}
    setSelectionRange(s,e,d){Object.assign(this,{selectionStart:s,selectionEnd:e,selectionDirection:d});this.lastSelection=[s,e,d];}
    matches(s){return s==="textarea.excalidraw-wysiwyg"&&this.tag==="textarea";}
    querySelector(s){return this.children.find(n=>n.matches(s)&&n.isConnected)||null;}
    getBoundingClientRect(){return this.tag==="textarea"?{left:10,top:14,width:120,height:43.5}:{left:0,top:100,width:200,height:124};}
    remove(){this.isConnected=false;if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
    closest(){return null;}
    focus(){doc.activeElement=this;}
    dispatchEvent(ev){assert.equal(this,root);assert.equal(ev.type,"keydown");assert.equal(ev.key,"Enter");calls.push("native Enter");enter();}
  }
  const root=new Element("canvas-root"),stage=new Element("magnifier-stage");root.append(stage);
  const label={id:"caption",type:"text",containerId:"shape",text:"optical\nlens",originalText:"optical lens",
    fontSize:16,lineHeight:1.25,x:10,y:14,height:40,width:120,version:1};
  const shape={id:"shape",type:"rectangle",boundElements:[{id:label.id,type:"text"}]};
  data=[shape,label];
  let state={selectedElementIds:{shape:true},activeTool:{type:"selection"},zoom:{value:1},offsetLeft:0,offsetTop:0};
  const api={getAppState:()=>state,getSceneElements:()=>data,getSceneElementsMapIncludingDeleted:()=>new Map(data.map(e=>[e.id,e])),
    updateScene(){assert.fail("The optics/caret bridge may not write to the board");}};
  global.RevFitMetrics={magnifierText:e=>({x:e.x,y:e.y,angle:0,font:"16px sans-serif",direction:"ltr"})};
  const originalOpen=()=>{state={...state,editingTextElement:label};
    editor=new Element("textarea");editor.value=label.originalText;editor.dir="auto";
    editor.setSelectionRange(0,editor.value.length,"forward");root.append(editor);editor.focus();
    root.fire("focusin",{target:editor});};
  let enter=originalOpen;
  renderer=C.install({root,api,stage,requestRender:()=>calls.push("redraw")});
  const update=()=>renderer.update({elements:[shape,label],appState:state,renderScale:2,sceneToLens:(x,y)=>[x*2,y*2]});
  const flush=()=>{const batch=[...frames.values()];frames.clear();batch.forEach(fn=>fn());};
  const zone=()=>stage.children.find(n=>n.className==="exr-magnifier-label");
  const ink=()=>zone().children[0],cursor=()=>zone().children[1];
  const tap=(i,extra={})=>{
    hitNode=ink().firstChild;hitOffset=i;
    const event={pointerId:1,isPrimary:true,button:0,clientX:62,clientY:148,...extra};
    zone().fire("pointerdown",event);zone().fire("pointerup",event);
  };
  return {renderer,root,stage,zone,ink,cursor,calls,doc,win,frames,flush,update,tap,label,shape,api,
    editor:()=>editor,stale:()=>data=[shape],activate:()=>originalOpen(),setClock:n=>clock=n,
    defer:()=>enter=()=>{},setFocus:b=>focus=b};
}

test("native entry/caret/selection reuse one textarea, restore highlight, and do not inject input",()=>{
  const f=fixture();
  f.update();f.update();assert.equal(f.frames.size,1);f.flush();
  assert.equal(f.zone().attrs.role,"button");assert.equal(f.ink().firstChild.data,"optical\nlens");
  assert.equal(f.root.children.filter(n=>n.tag==="textarea").length,0);
  f.tap(9);assert.deepEqual(f.calls,["native Enter"]);
  assert.equal(f.editor().selectionStart,9);assert.equal(f.editor().selectionEnd,9);
  f.flush();f.flush();
  assert.equal(f.renderer.getEditingId(),"caption");assert.equal(f.ink().firstChild.data,"optical lens");
  assert.equal(f.zone().attrs["aria-hidden"],"true");assert.equal(f.root.children.filter(n=>n.tag==="textarea").length,1);
  f.tap(2);assert.equal(f.editor().selectionStart,2);assert.equal(f.cursor().hidden,false);
  f.tap(5,{shiftKey:true});assert.deepEqual(f.editor().lastSelection,[2,5,"forward"]);
  assert.equal(f.cursor().hidden,true);assert.equal(f.win.CSS.highlights.size,1);
  f.tap(1,{shiftKey:true});assert.deepEqual(f.editor().lastSelection,[1,2,"backward"]);
  f.renderer.update(null);assert.equal(f.win.CSS.highlights.size,0);
  assert.equal(f.root.children.filter(n=>n.tag==="textarea").length,1,"hide must not end native edit");
  f.renderer.destroy();assert.equal(f.stage.children.length,0);assert.equal(f.frames.size,0);
  assert.equal(f.doc.listeners.get("selectionchange").size,0);
});
test("composition stays in the one native editor; stale, untrusted and inactive hits cannot open it",()=>{
  let f=fixture();
  f.update();f.flush();f.tap(1,{isTrusted:false});assert.deepEqual(f.calls,[]);
  f.stale();f.tap(1);assert.deepEqual(f.calls,[]);f.renderer.destroy();
  f=fixture();f.update();f.flush();f.tap(1);f.flush();
  const t=f.editor();f.root.fire("compositionstart",{target:t});
  f.tap(5);assert.equal(t.selectionStart,1);
  t.value="o漢字ptical lens";t.setSelectionRange(3,3);
  f.root.fire("input",{target:t,isComposing:true});f.flush();
  assert.equal(f.ink().firstChild.data,t.value);
  f.root.fire("compositionend",{target:t});f.tap(6);
  assert.equal(t.selectionStart,6);
  f.renderer.update(null);f.tap(3);assert.equal(t.selectionStart,6);
  f.renderer.destroy();
});
test("a pending idle hit is discarded if the pane/board changes before native focus",()=>{
  const f=fixture();f.defer();f.update();f.flush();f.tap(2);
  assert.deepEqual(f.calls,["native Enter"]);f.renderer.update(null);f.activate();
  assert.deepEqual(f.editor().lastSelection,[0,f.label.originalText.length,"forward"]);
  f.renderer.destroy();
});
test("unchanged idle lens does not schedule layout from repeated native camera notifications",()=>{
  const f=fixture();f.update();f.flush();assert.equal(f.frames.size,0);
  for(let i=0;i<480;i++)f.renderer.update({elements:[f.shape,f.label],renderScale:2,
    appState:{...f.api.getAppState(),scrollX:i,zoom:{value:.5+i*.01}},sceneToLens:(x,y)=>[x*2,y*2]});
  assert.equal(f.frames.size,0);
  f.label.version++;f.update();assert.equal(f.frames.size,1);
  f.renderer.destroy();
});
