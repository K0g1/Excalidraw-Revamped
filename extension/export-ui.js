/* Loaded only in the isolated local workspace. Nothing is rendered or sent to
 * the disposable exporter until the user clicks Download in the private dialog. */
(() => {
  "use strict";
  const P=globalThis.RevExportPolicy;
  async function renderInFrame(owner,board,spec,signal,valid){
    return new Promise((resolve,reject)=>{
      const frame=document.createElement("iframe"), token=crypto.randomUUID(),channel=new MessageChannel;
      frame.title="Offline drawing renderer";frame.tabIndex=-1;frame.setAttribute("aria-hidden","true");
      // A display:none iframe can suspend font/image decoding in Chromium.
      frame.style.cssText="position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;opacity:.02;pointer-events:none";
      frame.setAttribute("sandbox","allow-same-origin allow-scripts");frame.referrerPolicy="no-referrer";
      const u=new URL(chrome.runtime.getURL("editor-pane.html"));u.hash="board-export-"+token;
      const origin=u.protocol+"//"+u.host;let used=false,finished=false;
      const aborted=()=>end(new DOMException("Export cancelled.","AbortError"));
      const end=(err,result)=>{
        if(finished)return;finished=true;clearTimeout(timer);signal.removeEventListener("abort",aborted);
        window.removeEventListener("message",ready);channel.port1.close();channel.port2.close();frame.remove();if(err)reject(err);else resolve(result);
      };
      let opened=false;
      function ready(ev){
        // Trust readiness from this exact packaged frame, not its initial
        // about:blank load. The one-time capability is never broadcast on window.
        if(opened||ev.source!==frame.contentWindow||ev.origin!==origin||ev.data?.kind!=="exr-export-frame-ready-v1")return;
        if(!valid()){aborted();return;}opened=true;
        try{frame.contentWindow.postMessage({kind:"exr-export-open-v1",token},origin,[channel.port2]);}
        catch{end(Error("The local export renderer could not start."));}
      }
      window.addEventListener("message",ready);
      const timer=setTimeout(()=>end(Error("The drawing took too long to export. Try a smaller resolution or fewer objects.")),90000);
      if(signal.aborted){aborted();return;}signal.addEventListener("abort",aborted,{once:true});
      channel.port1.onmessage=({data:m})=>{
        if(!valid()){aborted();return;}
        if(m?.ready===true&&!used){
          used=true;try{channel.port1.postMessage({kind:"render",scene:board,settings:spec});}catch{end(Error("This drawing could not be transferred to the local renderer."));}return;
        }
        const blob=m?.blob;
        if(used&&m?.ok===true&&blob instanceof Blob&&blob.type===P.formats[spec.format]&&blob.size>0&&blob.size<=P.limits.outputBytes)end(null,blob);
        else end(Error(typeof m?.error==="string"?m.error.slice(0,240):"The renderer returned an invalid export."));
      };
      channel.port1.onmessageerror=()=>end(Error("The offline renderer could not read the drawing."));channel.port1.start();
      frame.addEventListener("error",()=>end(Error("The local export renderer could not load.")),{once:true});
      frame.src=u.href;owner.append(frame);
    });
  }
  async function open({sh,dialog,node,btn,loadPrefs,savePrefs,scene,valid,stem,notify}){
    const prefs=P.preferred(await loadPrefs());if(!valid())throw Error("The active drawing changed. Open Export drawing again.");
    const ac=new AbortController;
    try{
      await dialog("Export drawing",(card,end)=>{
        let busy=false;
        const form=node("div","list");
        const row=(title,el)=>{const l=node("label","field");el.setAttribute("aria-label",title);l.append(node("span","grow",title),el);form.append(l);return l;};
        const select=(list,value)=>{const s=node("select");for(const [v,title] of list){const item=node("option","",title);item.value=v;s.append(item);}s.value=value;return s;};
        const num=(min,max,val)=>{const i=node("input");i.type="number";i.min=min;i.max=max;i.step="1";i.value=val;return i;};
        const format=select([["png","PNG"],["svg","SVG"],["pdf","PDF"]],prefs.format);row("Format",format);
        const edge=num(P.limits.edgeMin,P.limits.edgeMax,prefs.edge), sizeRow=row("Long edge (px)",edge);
        const dpi=select([[150,"150 dpi"],[300,"300 dpi"],[600,"600 dpi"]],String(prefs.pdfDpi)),dpiRow=row("Print resolution",dpi);
        const pad=num(0,P.limits.paddingMax,prefs.padding);row("Padding (drawing units)",pad);
        const trans=node("input");trans.type="checkbox";trans.checked=prefs.transparent;const transRow=row("Transparent background",trans);
        const hint=node("p","muted"),status=node("p","form-error");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
        const buttons=node("div","buttons"),go=btn("Download",async()=>{
          if(busy||!card.isConnected)return;
          if(!valid()){status.textContent="The active drawing changed. Reopen Export drawing.";return;}
          if(!pad.reportValidity()||(format.value==="png"&&!edge.reportValidity()))return;
          let settings;
          try{settings=P.settings({format:format.value,edge:format.value==="png"?edge.valueAsNumber:
            (edge.validity.valid&&Number.isInteger(edge.valueAsNumber)?edge.valueAsNumber:prefs.edge),
            padding:pad.valueAsNumber,pdfDpi:Number(dpi.value),transparent:trans.checked});}
          catch(e){status.textContent=e.message;return;}
          busy=true;go.disabled=true;[format,edge,dpi,pad,trans].forEach(el=>el.disabled=true);status.textContent="Preparing download…";
          const current=()=>!ac.signal.aborted&&card.isConnected&&valid();
          try{
            if(!current())throw Error("The active drawing changed. Reopen Export drawing.");
            const board=P.drawing(await scene());if(!current())throw Error("The active drawing changed. Reopen Export drawing.");
            const blob=await renderInFrame(sh,board,settings,ac.signal,current);
            if(!current())throw Error("The active drawing changed. Reopen Export drawing.");
            const name=stem+"."+settings.format;
            const url=URL.createObjectURL(blob),link=node("a");link.href=url;link.download=name;link.hidden=true;sh.append(link);
            try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
            void savePrefs(settings);end(true);notify("Download requested: "+name);
          }catch(e){if(!ac.signal.aborted&&card.isConnected)status.textContent=e.message||"The drawing could not be exported.";}
          finally{busy=false;go.disabled=false;[format,edge,dpi,pad,trans].forEach(el=>el.disabled=false);}
        },{cls:"primary"});
        const adjust=()=>{const f=format.value;sizeRow.hidden=f!=="png";dpiRow.hidden=f!=="pdf";transRow.hidden=f==="pdf";status.textContent="";
          hint.textContent=f==="png"?"The longer side sets the resolution. The shorter side keeps the drawing’s proportions.":f==="svg"?
          "Scalable vector shapes and text, with embedded images.":"One image-based PDF page that fits the drawing. The longer side is 11 inches. Use SVG for vector shapes and text.";};
        format.addEventListener("change",adjust);adjust();
        buttons.append(btn("Cancel",()=>end(null)),go);card.append(form,hint,status,buttons);
      });
    }finally{ac.abort();}
  }
  Object.defineProperty(globalThis,"RevExportUI",{value:Object.freeze({open})});
})();
