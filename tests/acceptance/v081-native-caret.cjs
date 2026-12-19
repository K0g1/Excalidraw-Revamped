"use strict";
/* Pinned native label geometry and wrap offsets, without a browser or board
 * writes. Browser-facing trusted input and painting are separate lens tracks. */
const assert=require("node:assert/strict"),path=require("node:path"),vm=require("node:vm");
const deps=path.resolve(__dirname,"../../editor-deps");
const {build}=require(path.join(deps,"node_modules/esbuild"));
const {offsetMap,boundaries}=require("../../extension/editor-magnifier-caret.js");
(async()=>{
  const bundle=await build({
    stdin:{contents:'import "./fit-metrics.mjs"; import {wrapText,normalizeText} from "@excalidraw/element"; globalThis.NativeFixture={wrapText,normalizeText};',resolveDir:deps},
    bundle:true,platform:"browser",treeShaking:true,conditions:["production","browser","module"],
    format:"iife",target:["chrome119"],minify:true,write:false,
  });
  const realm=vm.createContext({console,window:{},document:{},navigator:{platform:"Linux",userAgent:"Chromium"},
    setTimeout,clearTimeout,TextEncoder,TextDecoder,URL,performance,crypto:globalThis.crypto});
  vm.runInContext(bundle.outputFiles[0].text,realm);
  const place=realm.RevFitMetrics.magnifierText,{wrapText,normalizeText}=realm.NativeFixture;
  // The caption is centered on the actual connector; stale stored x/y are
  // deliberately elsewhere. Rotated boxes inherit the owner's angle while
  // an arrow caption stays upright; free text keeps its own angle.
  const label={id:"label",type:"text",containerId:"arrow",text:"Caption",x:-200,y:-200,width:32,height:20,
    fontSize:16,fontFamily:2,angle:.5,version:1};
  const arrow={id:"arrow",type:"arrow",x:100,y:90,width:100,height:60,angle:0,points:[[0,0],[100,60]],version:1,
    seed:40,roughness:0,strokeStyle:"solid",strokeWidth:1};
  const arrowLabel=place(label,new Map([["arrow",arrow],["label",label]]));
  assert.deepEqual([arrowLabel.x,arrowLabel.y,arrowLabel.angle],[134,110,0]);
  const owner={id:"box",type:"rectangle",x:102,y:89,width:98,height:50,angle:.42,version:1};
  const rotated=place({...label,containerId:"box",x:129,y:96,text:"עברית abc"},new Map([["box",owner]]));
  assert.deepEqual([rotated.x,rotated.y,rotated.angle,rotated.direction],[129,96,.42,"rtl"]);
  const free=place({...label,containerId:null,text:"Delta אבגדה",x:10,y:23},new Map);
  assert.deepEqual([free.x,free.y,free.angle,free.direction],[10,23,.5,"ltr"]);
  const renderEnv={textMetrics:{getLineWidth:s=>[...s].reduce((n,c)=>n+(c===" "?4:/\p{Extended_Pictographic}/u.test(c)?18:9),0)}};
  const cases=[
    ["water and moss\r\nnotes from the edge of the lake","moss"],
    ["Delta אבגדה 42 🙂\nFlow around this bend","אבגדה"],
    ["Cells\tflow around a bend\n\n  indented view","indented"],
    ["cafe\u0301 👩🏽‍🚀 🇨🇦 near the sea","🇨🇦"],
  ];
  let placements=0;
  for(const [original,key] of cases)for(const width of [54,76,111,158,230,Infinity]){
    const display=wrapText(normalizeText(original),"16px Helvetica",width,renderEnv);
    const m=offsetMap(original,display);
    assert.ok(m,JSON.stringify({original,display,width}));
    const renderedIndex=display.indexOf(key);
    if(renderedIndex>=0){assert.equal(m.at(renderedIndex),m.source.indexOf(key));placements++;}
    const valid=boundaries(m.source);
    for(let i=0;i<=display.length;i++)assert.ok(valid.includes(m.at(i)),JSON.stringify({display,i}));
  }
  assert.ok(placements>=20,placements);
  console.log(JSON.stringify({scope:"Actual pinned native placement/wrapping kernels; browser input is not measured here.",
    geometryCases:3,wrappedCases:cases.length*6,verifiedMarkerPlacements:placements},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
