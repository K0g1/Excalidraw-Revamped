import {exportMode} from "./export-native.mjs";
import {createNativeSelectionLensRenderer,selectionLensRenderMode} from "./selection-lens-native.mjs";
import React from "react";
import {createRoot} from "react-dom/client";
import {Excalidraw} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";


const container=document.getElementById("board");let app;
let editor=null,api=null,port=null,enabled=false,theme=matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light",keyboardInstalled=false,workspaceCommands=[],toastTimer=0;
const connected=()=>enabled&&!!port;
function notice(text){let n=document.getElementById("notice");if(!n){n=document.createElement("div");n.id="notice";n.setAttribute("role","status");document.body.append(n);}n.textContent=String(text).slice(0,240);clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.textContent="",2400);}
function send(type,value){if(connected())port.postMessage({type,value});}
const safeKeyboard=()=>{if(keyboardInstalled||!globalThis.RevKeyboard?.init||!editor)return;
  const cfg={getPane:()=>"secondary",isActive:()=>connected(),onAppCommand:id=>{if(typeof id==="string"&&id.length<90){send("app",id);return true;}return false;},notify:notice,appCommands:workspaceCommands};
  try{globalThis.RevKeyboard.init(cfg);keyboardInstalled=true;}catch(e){notice(e.message);}
};
const viewAPI={getScene:async(_p,o)=>editor.getScene(o?.files!==false),getElements:async()=>editor.elements(),getView:async()=>editor.getView(),
  command:async(_p,c)=>editor.command(c),focus:async()=>editor.focus(),allowed:()=>connected(),ready:async()=>({available:!!editor}),onChange:cb=>{changeListeners.add(cb);return()=>changeListeners.delete(cb);},onView:cb=>{listeners.add(cb);return()=>listeners.delete(cb);}};
const listeners=new Set,changeListeners=new Set;
Object.defineProperty(globalThis,"RevEditor",{value:viewAPI,configurable:false});
function gotApi(a){if(!a||a===api)return;api=a;editor?.close();
  editor=RevEditorCore.adapter(a,container,(t,v)=>{send(t,v);if(t==="change")for(const f of changeListeners)f("secondary");if(t==="view")for(const f of listeners)f({pane:"secondary",view:v});},connected,{renderSelectionLens:createNativeSelectionLensRenderer()});
  safeKeyboard();}
function draw(){(app??=createRoot(container)).render(React.createElement(Excalidraw,{
  onExcalidrawAPI:gotApi,theme,name:"Workspace drawing",handleKeyboardGlobally:false,detectScroll:true,
  autoFocus:false,validateEmbeddable:false,UIOptions:{canvasActions:{export:false,saveAsImage:false,loadScene:false,saveToActiveFile:false,toggleTheme:false}},
  onLinkOpen:(_e,ev)=>ev.preventDefault(),
}));}
async function ready(){for(let i=0;i<150;i++){if(editor){safeKeyboard();return {available:true};}await new Promise(r=>setTimeout(r,70));}throw Error("Bundled Excalidraw did not start.");}
if(!exportMode()&&!selectionLensRenderMode()) window.addEventListener("message",ev=>{
  if(ev.source!==parent||ev.origin!=="https://excalidraw.com"||ev.data?.kind!=="excalidraw-revamped:secondary-v1"||!ev.ports[0]||port)return;
  port=ev.ports[0];enabled=true;
  port.onmessage=async({data:m})=>{if(!m||!Number.isSafeInteger(m.id)||m.id<1||typeof m.op!=="string")return;
    try{let result;
      if(m.op==="ready")result=await ready();
      else if(m.op==="config"){const c=m.value||{};if(c.theme==="dark"||c.theme==="light"){theme=c.theme;draw();}
        if(c.interactionPrefs)await editor.command({type:"canvasInteractionPrefs",boxSelectionMode:c.interactionPrefs.boxSelectionMode,protectConnections:c.interactionPrefs.protectConnections});
        if(c.typingFit)await editor.command({type:"typingFitPrefs",enabled:c.typingFit.enabled===true,afterEdit:c.typingFit.afterEdit===true,settings:c.typingFit.settings});
        if(Array.isArray(c.appCommands)){workspaceCommands=c.appCommands.filter(x=>x&&typeof x.id==="string").slice(0,150);if(keyboardInstalled)globalThis.RevKeyboard.init({appCommands:workspaceCommands});}
        result=true;
      }else{await ready();switch(m.op){case"scene":result=editor.getScene(m.value!==false);break;case"elements":result=editor.elements();break;case"view":result=editor.getView();break;case"load":result=await editor.load(m.value);break;case"command":result=await editor.command(m.value);break;case"focus":result=editor.focus();break;default:throw Error("Unsupported pane command.");}}
      port.postMessage({id:m.id,ok:true,result});
    }catch(e){port.postMessage({id:m.id,ok:false,error:String(e?.message||"Pane operation failed").slice(0,220)});}
  };port.start();draw();
},{capture:true});
document.addEventListener("pointerdown",ev=>{if(ev.isTrusted)send("focus");},true);
window.addEventListener("focus",()=>send("focus"));
window.addEventListener("pagehide",()=>{enabled=false;port?.close();editor?.close();},{once:true});
