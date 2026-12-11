/* Local interface colors. No editor commands, scene access, or network I/O. */
(() => {
  'use strict';
  const key='exr.appearance.v1', defaultAccent='#177c80';
  const choices=Object.freeze([
    ['classic','Classic violet',null], ['ocean','Ocean blue','#1275a6'],
    ['evergreen','Evergreen','#247957'], ['terracotta','Terracotta','#aa502e'],
    ['graphite','Graphite','#576373'], ['custom','Custom accent',null],
  ].map(Object.freeze));
  const ids=new Set(choices.map(x=>x[0]));
  const defaults=Object.freeze({palette:'classic',accent:defaultAccent});
  const isHex=x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x);
  const normalize=x=>({palette:ids.has(x?.palette)?x.palette:'classic',accent:isHex(x?.accent)?x.accent.toLowerCase():defaultAccent});
  const equal=(a,b)=>a.palette===b.palette&&a.accent===b.accent;
  const bytes=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const toHex=a=>'#'+a.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
  function mix(a,b,t){const x=bytes(a),y=bytes(b);return toHex(x.map((v,i)=>v+(y[i]-v)*t));}
  function lum(h){const a=bytes(h).map(x=>{const c=x/255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;});return .2126*a[0]+.7152*a[1]+.0722*a[2];}
  function contrast(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
  // Search in sRGB and compare the rounded (painted) result. Black/white or very
  // saturated custom accents cannot give invisible buttons on a matching surface.
  function readable(color,bg,aim,to){
    if(contrast(color,bg)>=aim)return color;
    let lo=0,hi=1;
    for(let i=0;i<11;i++){const t=(lo+hi)/2;if(contrast(mix(color,to,t),bg)>=aim)hi=t;else lo=t;}
    return mix(color,to,hi);
  }
  function tones(seed,dark){
    const pole=dark?'#ffffff':'#000000', base=dark?'#1e2024':'#ffffff';
    const bg=mix(base,seed,dark?.048:.013), canvas=mix(base,seed,dark?.076:.043),
      ink=dark?'#f2f2f3':'#1a2025', sub=dark?'#b5b8bd':'#535b64',
      accent=readable(seed,bg,5,pole), selected=mix(bg,accent,dark?.235:.15),
      strong=readable(accent,selected,5.6,pole), hover=mix(accent,pole,.13);
    return {bg,canvas,ink,sub,accent,selected,strong,hover,
      wash:mix(bg,accent,dark?.125:.075),line:mix(bg,ink,dark?.21:.145),
      active:mix(hover,pole,.13),onbrand:contrast(accent,'#ffffff')>=contrast(accent,'#111318')?'#ffffff':'#111318'};
  }
  const roles=Object.keys(tones(defaultAccent,false));
  function paint(root,input){
    const v=normalize(input);const seed=v.palette==='custom'?v.accent:choices.find(x=>x[0]===v.palette)[2];
    if(!seed){
      if(!root.hasAttribute('data-exr-palette'))return;
      root.removeAttribute('data-exr-palette');
      for(const mode of ['light','dark'])for(const t of roles)root.style.removeProperty('--exr-'+mode+'-'+t);
      return;
    }
    for(const mode of ['light','dark'])for(const [t,hex] of Object.entries(tones(seed,mode==='dark')))
      root.style.setProperty('--exr-'+mode+'-'+t,hex);
    root.setAttribute('data-exr-palette',v.palette);
  }
  // Read and subscribe only to the extension's one local preference. Subscribe
  // first: a slow initial get must not undo a user edit or an arriving change.
  function observe(storage,onValue){
    let current=normalize(),generation=0,disposed=false,queue=Promise.resolve();
    function accept(x){const v=normalize(x);if(disposed||equal(v,current))return;current=v;onValue({...v});}
    function changed(changes,area){if(area!=='local'||!Object.hasOwn(changes,key))return;generation++;accept(changes[key]?.newValue);}
    storage?.onChanged?.addListener(changed);
    const start=generation;
    const ready=Promise.resolve().then(()=>storage?.local?.get(key)).then(record=>{
      if(generation===start)accept(record?.[key]);
    }).catch(()=>{});
    async function set(x){
      const value=normalize(x);++generation;
      const write=async()=>{
        if(disposed||!storage?.local?.set)throw Error('Interface color could not be saved.');
        await storage.local.set({[key]:value});accept(value);
      };
      const job=queue.then(write,write);queue=job.catch(()=>{});return job;
    }
    return Object.freeze({get:()=>({...current}),set,ready,close:()=>{disposed=true;storage?.onChanged?.removeListener?.(changed);}});
  }
  const api=Object.freeze({choices,defaults,isHex,normalize,tones,contrast,paint,observe,key});
  if(typeof module==='object'&&module.exports){module.exports=api;return;}
  Object.defineProperty(globalThis,'RevAppearance',{value:api});
  // Extension-owned frames/pages read the same preference directly. No new
  // message channel, parent pathname, or scene information crosses the boundary.
  if(location.protocol==='chrome-extension:'&&location.hostname===globalThis.chrome?.runtime?.id){
    const page=/^\/(editor-pane|pdf-pane|workspace-drop|workspace-picker|updates)\.html$/.exec(location.pathname)?.[1];
    if(page){
      const root=document.documentElement;root.setAttribute('data-exr-ui-page',page);
      observe(globalThis.chrome.storage,v=>paint(root,v));
    }
  }
})();
