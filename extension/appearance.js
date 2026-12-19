/* Local interface colors. No editor commands, scene access, or network I/O. */
(() => {
  'use strict';
  const key='exr.appearance.v1', defaultAccent='#177c80';
  // Accent, light surface, light sidebar, dark surface, dark sidebar, dark accent.
  // Classic and the four legacy palettes keep their original colors on upgrade.
  const presets=Object.freeze([
    ['classic','Classic violet','#6965db','#ffffff','#fbfafc','#242328','#1f1e23','#a8a5ff'],
    ['ocean','Ocean blue','#1275a6'], ['evergreen','Evergreen','#247957'],
    ['terracotta','Terracotta','#aa502e'], ['graphite','Graphite','#576373'],
    ['alpine','Alpine lake','#08758b','#f9fdff','#e2f2f5','#13272c','#183339','#78d6de'],
    ['orchard','Pear orchard','#5e711a','#fffef5','#edf1d9','#25291a','#303622','#c4d87b'],
    ['blueprint','Blueprint','#275fba','#f6faff','#e2edfc','#122137','#192e4b','#96c0ff'],
    ['linen','Natural linen','#79603b','#fffaf0','#f0e8d8','#2a261f','#352f24','#d9bf8f'],
    ['petal','Cherry blossom','#a24867','#fff9fa','#fae8ec','#30212a','#3b2731','#f2a5be'],
    ['kiln','Potter’s kiln','#9d4d30','#fff9f3','#f6e6dc','#30221d','#3e2d24','#efa586'],
    ['juniper','Juniper fog','#44735c','#f8fcf9','#e4eee7','#202c25','#29382e','#a2cdb0'],
    ['lilac','Lilac dusk','#78539c','#fcf9ff','#efe7f5','#282130','#372a41','#cca8e6'],
    ['citrus','Citrus peel','#986017','#fffdf3','#fcf0cc','#2c2617','#39311b','#efc36b'],
    ['lagoon','Deep lagoon','#087a76','#f3fffb','#d8f1eb','#102b2a','#173a35','#67d5bf'],
    ['inkwell','Fountain pen','#394373','#fbfbff','#eaebf4','#202235','#292d44','#b2b8e9'],
    ['sandstone','Sandstone','#8c633e','#fff9f2','#efddca','#30251f','#3e3026','#ddb18c'],
    ['cobalt','Cobalt studio','#224cca','#f8f9ff','#e4e9ff','#172142','#1e2b55','#99aeff'],
    ['moss','Moss & bark','#69733c','#fafbed','#e8ead2','#29291d','#353525','#c6ce8c'],
    ['glacier','Glacier','#407594','#f6fcff','#e0edf3','#1c2934','#253543','#a0cce8'],
    ['plum','Plum ink','#8a446f','#fff9fd','#f4e4ef','#2f1e2a','#402438','#e0a2ce'],
    ['oxide','Red oxide','#ab423e','#fff9f6','#f5e3de','#301f20','#412929','#f39b90'],
    ['noir','Silver gelatin','#4f535b','#fafafa','#e9e9ea','#19191b','#242427','#c4c6cb'],
    ['pistachio','Pistachio cream','#588144','#f8fcf1','#e5efd6','#1f2c21','#2d3826','#aed18b'],
    ['aurora','Aurora','#6f50a8','#f8fcff','#e3efee','#1c2431','#243443','#c6a2f0'],
  ].map(Object.freeze));
  const choices=Object.freeze([...presets.map(p=>Object.freeze([p[0],p[1],p[0]==='classic'?null:p[2]])), Object.freeze(['custom','Custom accent',null])]);
  const ids=new Set(choices.map(x=>x[0]));
  const defaults=Object.freeze({palette:'classic',accent:defaultAccent});
  const editable=Object.freeze(['bg','canvas','ink','sub','accent','line','wash','selected']);
  const modes=['light','dark'];
  const isHex=x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x);
  const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  function normalize(x) {
    const v={palette:ids.has(x?.palette)?x.palette:'classic',accent:isHex(x?.accent)?x.accent.toLowerCase():defaultAccent};
    if(x?.nativeControls===false)v.nativeControls=false;
    // Fixed palette, mode, and role names only; no site-controlled CSS.
    for(const id of ids)for(const mode of modes)for(const role of editable) {
      const val=x?.edits?.[id]?.[mode]?.[role];
      if(isHex(val))(((v.edits??={})[id]??={})[mode]??={})[role]=val.toLowerCase();
    }
    return v;
  }
  function validate(x) {
    const keys=(v,allowed)=>plain(v)&&Object.keys(v).every(k=>allowed.includes(k));
    if(!keys(x,['palette','accent','nativeControls','edits'])||!ids.has(x.palette)||!isHex(x.accent)||
       (Object.hasOwn(x,'nativeControls')&&typeof x.nativeControls!=='boolean')||
       (Object.hasOwn(x,'edits')&&(!keys(x.edits,[...ids])||Object.values(x.edits).some(byMode=>
         !keys(byMode,modes)||Object.values(byMode).some(roles=>!keys(roles,editable)||Object.values(roles).some(c=>!isHex(c)))))))
      throw Error('Invalid theme or theme color.');
    return normalize(x);
  }
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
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
  function swatch(input,dark=false){
    const v=input||defaults, mode=dark?'dark':'light', id=v.palette||'classic';
    const p=presets.find(x=>x[0]===id), edits=v.edits?.[id]?.[mode]||{};
    const seed=id==='custom'?(isHex(v.accent)?v.accent:defaultAccent):p?.[dark?7:2]||p?.[2]||defaultAccent;
    const base=tones(seed,dark);
    if(!p?.[3]&&!Object.keys(edits).length)return base;
    const pole=dark?'#ffffff':'#000000',opposite=dark?'#000000':'#ffffff';
    // Keep high-contrast text and distinguish surfaces, even for conflicting custom chips.
    const surf=color=>readable(color,pole,7.2,opposite);
    const bg=surf(edits.bg||p?.[dark?5:3]||base.bg),canvas=surf(edits.canvas||p?.[dark?6:4]||base.canvas);
    const wash=surf(edits.wash||mix(bg,seed,dark?.14:.08));
    const selected=surf(edits.selected||mix(bg,seed,dark?.24:.15));
    const targets=[bg,canvas,wash,selected];
    const legible=(color,ratio,on=targets)=>on.reduce((v,b)=>readable(v,b,ratio,pole),color);
    const ink=legible(edits.ink||mix(pole,seed,dark?.07:.25),7);
    const sub=legible(edits.sub||mix(ink,bg,dark?.27:.30),4.5);
    const accent=legible(edits.accent||seed,4.5,[bg,canvas,wash]),strong=legible(accent,5.6);
    const hover=mix(accent,pole,.13),active=mix(hover,pole,.13);
    return {bg,canvas,ink,sub,accent,selected,strong,hover,wash,line:edits.line||mix(canvas,ink,dark?.25:.18),
      active,onbrand:contrast(accent,'#ffffff')>=contrast(accent,'#000000')?'#ffffff':'#000000'};
  }
  function paint(root,input){
    const v=normalize(input), styled=v.palette!=='classic'||!!v.edits?.classic;
    if(v.nativeControls===false&&styled)root.setAttribute('data-exr-native-tones','off');
    else if(root.hasAttribute('data-exr-native-tones'))root.removeAttribute('data-exr-native-tones');
    if(!styled){
      if(!root.hasAttribute('data-exr-palette'))return;
      root.removeAttribute('data-exr-palette');
      for(const mode of modes)for(const t of roles)root.style.removeProperty('--exr-'+mode+'-'+t);
      return;
    }
    for(const mode of modes)for(const [t,hex] of Object.entries(swatch(v,mode==='dark')))
      root.style.setProperty('--exr-'+mode+'-'+t,hex);
    root.setAttribute('data-exr-palette',v.palette);
  }
  // Read and subscribe only to the extension's one local preference. Subscribe
  // first: a slow initial get must not undo a user edit or an arriving change.
  function observe(storage,onValue){
    let current=normalize(),generation=0,disposed=false,queue=Promise.resolve();
    function accept(x){const v=normalize(x);if(disposed||equal(v,current))return;current=v;onValue(JSON.parse(JSON.stringify(v)));}
    function changed(changes,area){if(area!=='local'||!Object.hasOwn(changes,key))return;generation++;accept(changes[key]?.newValue);}
    storage?.onChanged?.addListener(changed);
    const start=generation;
    const ready=Promise.resolve().then(()=>storage?.local?.get(key)).then(record=>{
      if(generation===start)accept(record?.[key]);
    }).catch(()=>{});
    async function set(x){
      const write=async()=>{
        if(disposed||!storage?.local?.set)throw Error('Interface color could not be saved.');
        const value=normalize(typeof x==='function'?x(JSON.parse(JSON.stringify(current))):x);
        const before=generation;await storage.local.set({[key]:value});if(before===generation)accept(value);
      };
      const job=queue.then(()=>ready).then(write,write);queue=job.catch(()=>{});return job;
    }
    return Object.freeze({get:()=>JSON.parse(JSON.stringify(current)),set,ready,flush:()=>queue,close:()=>{disposed=true;storage?.onChanged?.removeListener?.(changed);}});
  }
  const api=Object.freeze({choices,presets,editable,defaults,isHex,normalize,validate,tones,swatch,contrast,paint,observe,key});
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
