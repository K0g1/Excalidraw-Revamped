/* Pure local CPU work in the existing extension worker. No storage, external
 * request, clipboard, filesystem, or native-host capability is used here. */
(() => {
  "use strict";
  const type="exr.organize.geometry.v1";
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(m?.type!==type)return false;
    const ok=s?.id===chrome.runtime.id&&Number.isInteger(s?.tab?.id)&&s.tab.id>=0&&
      ((s.frameId===0&&s.url==="https://excalidraw.com/")||
       (s.frameId>0&&s.url===chrome.runtime.getURL("editor-pane.html")));
    if(!ok){reply({ok:false,reason:"Open an editable local whiteboard before organizing."});return false;}
    try{
      const graph=m.graph,engine=globalThis.RevampedOrganizeLayout,limits=engine.limits;
      if(!Array.isArray(graph?.nodes)||!Array.isArray(graph.edges)||!Array.isArray(graph.obstacles)||
         graph.nodes.length>limits.nodes||graph.edges.length>limits.edges||graph.obstacles.length>limits.obstacles)throw Error("This map exceeds the layout limits.");
      reply(m.mode==="fixed"?engine.routeFixedMindmap(graph):engine.layoutMindmap(graph));
    }catch(e){reply({ok:false,reason:String(e?.message||"The map could not be organized.").slice(0,180)});}
    return false;
  });
})();
