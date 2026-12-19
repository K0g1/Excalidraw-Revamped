/* Keyboard layer. No network, eval, access to React internals or page-owned storage. */
(() => {
  'use strict';
  const W = globalThis, doc = () => W.document;
  if (W.RevKeyboard) return;
  const KEY = 'exr.keyboard.v1', COMPONENTS = 'exr.components.v1', ITEM = 'exr.component.v2:';
  const dirs = {up:[0,-1],right:[1,0],down:[0,1],left:[-1,0]};
  const names = {up:'Up',right:'Right',down:'Down',left:'Left'};
  const shapeDefaults=Object.freeze({
    defaultShapeType:'rectangle',defaultStrokeColor:'#1b1b1f',defaultFillColor:'transparent',
    defaultStrokeWidth:2,defaultArrowWidth:2,defaultFontSize:20,defaultFontFamily:5,
    defaultWidth:180,defaultHeight:80,defaultFillStyle:'hachure',defaultStrokeStyle:'solid',
    defaultRoughness:1,defaultOpacity:100,defaultRounded:true,
    branchInheritStroke:true,branchInheritFillStyle:true,branchInheritStrokeWidth:true,branchInheritFontSize:true,branchInheritFontFamily:true,
    branchInheritShape:true,branchInheritStrokeStyle:true,branchInheritRoughness:true,branchInheritOpacity:true,
  });
  const choices={defaultShapeType:['rectangle','ellipse','diamond','text'],defaultFontFamily:[1,2,3,5,6,7,8,9,10],
    defaultFillStyle:['solid','hachure','cross-hatch','zigzag'],defaultStrokeStyle:['solid','dashed','dotted'],
    defaultRoughness:[0,1,2],boxSelectionMode:['enclose','intersect']};
  const lensLimits=Object.freeze({lensOpacity:Object.freeze([10,100]),lensMaxWidth:Object.freeze([160,720]),lensWidth:Object.freeze([160,720])});
  const lensNames={lensOpacity:'Magnifier opacity',lensMaxWidth:'Magnifier maximum width',lensWidth:'Magnifier width'};
  const scalingPercentLimits=Object.freeze([101,200]);
  const defaults = Object.freeze({...shapeDefaults,boxSelectionMode:'enclose',protectConnections:false,lensEnabled:true,lensOpacity:92,lensMaxWidth:420,lensWidth:260,step:1,coarseStep:5,fineStep:0.25,resizeStep:20,scalingPercent:125,fitPaddingEm:0.55,fitMaxWidthEm:24,fitAspectRatio:1.8,speed:260,acceleration:700,holdDelay:155,useHoldDelay:true,branchInheritFill:true,branchInheritSize:true,autoFitTyping:false,autoFitAfterEdit:false,followNewShapes:false,animationMs:140,animations:true,coarseModifier:'Shift',fineModifier:'Mod+Alt+Shift'});
  const limits = {defaultStrokeWidth:[0.1,32],defaultArrowWidth:[0.1,32],defaultFontSize:[4,256],defaultWidth:[8,4096],defaultHeight:[8,4096],defaultOpacity:[0,100],step:[0.1,200],coarseStep:[0.1,1000],fineStep:[0.01,100],resizeStep:[1,500],fitPaddingEm:[0.25,2],fitMaxWidthEm:[8,64],fitAspectRatio:[1,4],speed:[5,5000],acceleration:[0,10000],holdDelay:[50,1000],animationMs:[0,1000]};
  const fitFieldNames={fitPaddingEm:'Label padding (em)',fitMaxWidthEm:'Maximum line width (em)',fitAspectRatio:'Preferred width / height'};
  const fitNumber=v=>typeof v==='number'||(typeof v==='string'&&v.trim()!=='')?Number(v):NaN;
  const scaling=new Set(['scaleUp','scaleDown','grow','shrink']);
  const priorOwner={scaleUp:'grow',scaleDown:'shrink'};
  const mapCommands=new Set(['organizeMap','optimizeConnections','pasteOutline','insertStep']);
  const extendedFill='style.backgroundColorExtended',fillCommands=new Set(['style.backgroundColor',extendedFill]);
  const pdfCommands=new Set(['app.pdfNext','app.pdfPrevious']);
  const TAB_ROUTE='exr-keyboard-tab-route-v1';
  const tabRouteCommands=new Set(['focus.forward','focus.back']);
  const upgradeCommands=new Set(['convert','focus.forward','focus.back',...Object.keys(dirs).map(d=>'branchArrow.'+d)]);
  const protectedShortcut=id=>upgradeCommands.has(id)||scaling.has(id)||id==='fitText'||mapCommands.has(id)||fillCommands.has(id)||pdfCommands.has(id);
  const base=[], directionIds=new Map(), nativeDefaults=new Map();
  const clipboard='Chrome handles this clipboard shortcut. Use its shown keys or the editor’s clipboard menu; Revamped does not request clipboard access.';
  const imagePicker='Use 9 or the editor’s Insert image button. The native picker requires a user gesture.';
  const browserManaged={'native.cut':clipboard,'native.copy':clipboard,'native.paste':clipboard,'native.plainPaste':clipboard,
    'native.copyPNG':clipboard,'native.copyStyle':clipboard,'native.pasteStyle':clipboard,'tool.image':imagePicker};
  function def(id,label,category,defaultBinding='',extra={}) {base.push({id,label,category,defaultBinding,...extra});}
  for (const [dir,d] of Object.entries(dirs)) {
    const arrow='Arrow'+names[dir], label=dir;
    def('create.'+dir,'Add a shape '+label,'Drawing',dir==='right'?'Mod+Enter':'');
    def('branch.'+dir,'Add a connected shape '+label,'Drawing','Mod+'+arrow);
    // Command+Option+arrows overlap macOS/browser accelerators. This is a
    // platform default only; an explicitly saved shortcut still wins.
    def('branchArrow.'+dir,'Add a connected shape '+label+' and select its arrow','Drawing',(isMac()?'Mod+Ctrl+':'Mod+Alt+')+arrow);
    def('walk.'+dir,'Follow the diagram '+label,'Navigation','Alt+'+arrow);
    for (const [prefix,text,mod] of [['move','Move',''],['coarse','Move by a larger step','Shift+'],['fine','Move by a fine step','Mod+Alt+Shift+']]) {
      const id=prefix+'.'+dir;def(id,text+' '+dir,'Movement',mod+arrow);directionIds.set(id,{dir,mode:prefix==='move'?'normal':prefix});
    }
  }
  [
    ['focus.first','Focus the first visible element','Alt+Enter'],['focus.next','Focus the next element','Alt+N'],
    ['focus.previous','Focus the previous element','Alt+P'],['focus.part','Focus the next part of a group','F8'],
    ['focus.forward','Follow the outgoing connection','Tab','Alt+F'],['focus.back','Follow the incoming connection','Shift+Tab','Alt+A'],
    ['focus.islandNext','Next unconnected element or branch','Alt+G'],['focus.islandPrevious','Previous unconnected element or branch','Alt+B'],
    ['focus.clear','Clear the focus ring','Alt+X'],['focus.properties','Open properties of the target','Alt+Q'],
  ].forEach(([i,l,k,alt])=>def(i,l,'Navigation',k,{defaultSecondaryBinding:alt}));
  [
    ['mark.toggle','Mark or unmark the focused element','Alt+M'],['mark.mode','Add elements to the selection while navigating','Alt+Shift+M'],
    ['connect','Connect marks or Shift-clicked shapes','Alt+K'],['remove','Delete the focused element','Alt+Backspace'],
    ['scaleUp','Enlarge shape and text','Alt+E'],['scaleDown','Shrink shape and text','Alt+C'],
    // Preserve these v0.1 command IDs: older explicit remaps must still resize the shape only.
    ['grow','Enlarge shape only','Alt+]'],['shrink','Shrink shape only','Alt+['],
    ['fitText','Fit shape to text','Alt+Shift+E'],
    ['organizeMap','Organize mind map','Alt+Shift+O'],
    ['optimizeConnections','Optimize connections','Alt+Shift+K'],
    ['pasteOutline','Paste outline as mind map','Alt+Shift+V'],
    ['insertStep','Insert shape into arrow','Alt+Shift+J'],
    ['convert','Cycle the shape or connector type','`'],['mermaid','Open Mermaid diagram insertion','Mod+Alt+Shift+T'],
    ['ink','Convert selected ink to a shape','Mod+Alt+Shift+O'],['pen','Toggle pen mode','Mod+Alt+Shift+Y'],
  ].forEach(([i,l,k])=>def(i,l,'Drawing',k));
  [
    ['strokeColor','Stroke colour','O'],['backgroundColor','Fill colour','I'],['backgroundColorExtended','Fill colour (10 colours)','Shift+I'],
    ['strokeWidth','Stroke width','W'],['fillStyle','Fill pattern','L'],
    ['roughness','Sketch style','D'],['opacity','Opacity','T'],['fontSize','Label size','U'],['fontFamily','Label font','Y'],['textAlign','Label alignment','J']
  ].forEach(([i,l,k])=>def('style.'+i,'Cycle '+l.toLowerCase(),'Style','Alt+'+k));
  def('components.add','Save selected elements as a component','Components','Mod+Alt+L');
  def('components.insert','Find and insert a saved component','Components','/');
  def('components.manage','Manage saved components','Components','Mod+Alt+M');
  def('components.import','Import an Excalidraw component library','Components','Mod+Alt+Shift+L');
  // These commands are executed by the editor. Unmodified defaults pass through
  // as real trusted keystrokes, preserving the host's selection-sensitive logic.
  const native=[
    ['label','Edit label / crop image / finish line','Enter'],['escape','Deselect or finish drawing','Escape'],
    ['undo','Undo','Mod+Z'],['redo','Redo','Mod+Shift+Z'],['redoAlt','Redo (alternate)','Mod+Y'],
    ['cut','Cut','Mod+X'],['copy','Copy','Mod+C'],['paste','Paste','Mod+V'],
    ['duplicate','Duplicate selection','Mod+D'],['delete','Delete selected elements','Delete'],
    ['copyStyle','Copy appearance','Mod+Alt+C'],['pasteStyle','Paste appearance','Mod+Alt+V'],
    ['copyPNG','Copy selection as PNG','Alt+Shift+C'],['fontDown','Reduce font size','Mod+Shift+,'],['fontUp','Increase font size','Mod+Shift+.'],
    ['lock','Toggle element lock','Mod+Shift+L'],['link','Add a link','Mod+Shift+K','Mod+K'],
    ['group','Group','Mod+G'],['ungroup','Ungroup','Mod+Shift+G'],['back','Send backward','Mod+['],['front','Bring forward','Mod+]'],
    ['backmost','Send to back',isMac()?'Mod+Alt+[':'Mod+Shift+['],['frontmost','Bring to front',isMac()?'Mod+Alt+]':'Mod+Shift+]'],
    ['flipH','Flip horizontally','Shift+H'],['flipV','Flip vertically','Shift+V'],
    ['spacingH','Distribute horizontally','Alt+H'],['spacingV','Distribute vertically','Alt+V'],
    ['alignU','Align top edges','Mod+Shift+ArrowUp'],['alignR','Align right edges','Mod+Shift+ArrowRight'],
    ['alignD','Align bottom edges','Mod+Shift+ArrowDown'],['alignL','Align left edges','Mod+Shift+ArrowLeft'],
    ['selectAll','Select all','Mod+A'],['lockTool','Keep active tool','Q'],['zoomIn','Zoom in','Mod+='],['zoomOut','Zoom out','Mod+-'],
    ['zoomReset','Reset zoom','Mod+0'],['fit','Fit the drawing','Shift+1'],['fitSelection','Frame the selection','Shift+2'],
    ['zoomSelection','Zoom to selection','Shift+3'],['find','Find canvas text','Mod+F'],['stats','Show element dimensions','Alt+/'],
    ['grid','Toggle grid',"Mod+'"],['zen','Toggle zen mode','Alt+Z'],['snap','Toggle snapping','Alt+S'],['view','Toggle view mode','Alt+R'],
  ];
  // Confirmed against the live editor's Help dialog and toolbar tooltips.
  // Each numeric alias gets its own row so changing one needn't change the other.
  const toolsNative=[['hand','Hand','H'],['select','Selection','V','1'],['rect','Rectangle','R','2'],
    ['diamond','Diamond','D','3'],['ellipse','Ellipse','O','4'],['arrow','Arrow','A','5'],
    ['line','Line','L','6'],['draw','Freehand','P','7'],['text','Text','T','8'],
    ['sticky','Sticky note','N'],['image','Insert an image','9'],['erase','Eraser','E','0'],
    ['frame','Frame','F'],['laser','Laser pointer','K'],['bucket','Bucket fill','B'],
    ['shapeDraw','Draw to shape','Shift+X'],['color','Pick color from the canvas','I']];
  for(const [name,label,key,alt] of toolsNative){
    def('tool.'+name,label,'Native tools',key,{native:key});nativeDefaults.set(key,'tool.'+name);
    if(alt){def('tool.'+name+'.alternate',label+' (alternate)','Native tools',alt,{native:alt});nativeDefaults.set(alt,'tool.'+name+'.alternate');}
  }
  native.push(['strokePicker','Open stroke colour picker','S'],['fillPicker','Open background colour picker','G'],
    ['fontPicker','Open font picker','Shift+F'],['colourStroke','Pick stroke colour on canvas','Shift+S'],['colourFill','Pick fill colour on canvas','Shift+G'],
    ['wrap','Wrap or unwrap selection','W'],['textAuto','Toggle text auto-resizing','','Alt+W'],
    ['theme','Switch native light/dark theme','Mod+Alt+T','Alt+Shift+D'],['nativePalette','Open native command palette','Mod+Shift+P'],
    ['pageUp','Pan one page up','PageUp'],['pageDown','Pan one page down','PageDown'],
    ['pageLeft','Pan one page left','Shift+PageUp'],['pageRight','Pan one page right','Shift+PageDown'],
    ['plainPaste','Paste unformatted text','Mod+Shift+V'],['editPoints','Edit selected line or arrow points','','Mod+Enter']);
  for (const [id,title,key,host=key] of native){def('native.'+id,title,'Native editor',key,{native:host});nativeDefaults.set(key,'native.'+id);}
  let settings={...defaults}, overrides={},secondaryOverrides={}, records=[], byId=new Map(), keyMap=new Map(), options={}, mounted=false;
  let raf=0,motion=null,busy=Promise.resolve(), overlay=null, ring=null, syncVersion=0;
  let loaded=false,profileState='loading',typeBadge=null,activeRun=null;
  const profileNotice=()=>profileState==='failed'?'Saved shortcuts could not be read. Reload the tab and try again.':'Your saved shortcuts are loading. Try again in a moment.';
  const triggers=new WeakSet(), states=new Map(),held=new Map(),branchArrowReleases=new Set();
  function state(p){if(!states.has(p))states.set(p,{focus:null,previous:null,marks:[],selectMode:false,view:null,box:null,refresh:0,glide:null});return states.get(p);}
  const pane=()=>options.getPane?.()||'primary', ed=()=>W.RevEditor;
  function notice(msg) {if(options.notify) options.notify(msg);else {try{W.dispatchEvent(new CustomEvent('exr-keyboard-notice',{detail:msg}));}catch{}}}
  function isMac(){return /Mac|iPad|iPhone/i.test(W.navigator?.userAgentData?.platform||W.navigator?.platform||'');}
  function uid(){return W.crypto.randomUUID?.()||Array.from(W.crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(36)).join('');}
  const nonce=()=>W.crypto.getRandomValues(new Uint32Array(1))[0]>>>1;
  function clone(x){return W.structuredClone?W.structuredClone(x):JSON.parse(JSON.stringify(x));}
  function finite(x,f){return Number.isFinite(x)?x:f;}
  const rafFn=f=>W.requestAnimationFrame?W.requestAnimationFrame(f):W.setTimeout(()=>f(performance.now()),16);
  const cancel=f=>W.cancelAnimationFrame?W.cancelAnimationFrame(f):W.clearTimeout(f);
  function chord(ev) {
    if(!ev||ev.isComposing||ev.key==='Process'||ev.keyCode===229||ev.getModifierState?.('AltGraph'))return '';
    const c=ev.code||'', physical={Comma:',',Period:'.',Slash:'/',Semicolon:';',Quote:"'",Minus:'-',Equal:'=',Backquote:'`',BracketLeft:'[',BracketRight:']',Backslash:'\\',Space:'Space'};
    let key=(/^Key[A-Z]$/.test(c)?c.slice(3):/^Digit[0-9]$/.test(c)?c.slice(5):physical[c]||ev.key||c);
    if(key.length===1) key=key===' '?'Space':key.toUpperCase();
    if(!key||['Control','Meta','Alt','Shift','AltGraph','Unidentified','Dead'].includes(key))return '';
    const mod=isMac()?ev.metaKey:ev.ctrlKey, unusual=isMac()?ev.ctrlKey:ev.metaKey;
    return [...(mod?['Mod']:[]),...(unusual?[isMac()?'Ctrl':'Meta']:[]),...(ev.altKey?['Alt']:[]),...(ev.shiftKey?['Shift']:[]),key].join('+');
  }
  const modList=['Mod','Ctrl','Meta','Alt','Shift'];
  function norm(input) {
    if(input==null||input==='')return '';
    if(typeof input!=='string'||input.length>72)throw Error('Use one key with optional modifiers.');
    const parts=input.trim().split('+').map(s=>s.trim()).map(k=>({cmd:'Mod',command:'Mod',option:'Alt',control:'Ctrl',mod:'Mod',meta:'Meta',ctrl:'Ctrl',shift:'Shift',alt:'Alt',return:'Enter',esc:'Escape',space:'Space',up:'ArrowUp',right:'ArrowRight',down:'ArrowDown',left:'ArrowLeft'}[k.toLowerCase()]||k));
    const key=parts.pop();if(!key||parts.some(p=>!modList.includes(p))||modList.includes(key)||new Set(parts).size!==parts.length)throw Error('Use one non-modifier key.');
    let canonical=key.length===1?key.toUpperCase():key;
    if(!/^(?:[A-Z0-9,./;'=\[\]\\`-]|Arrow(?:Up|Down|Left|Right)|F(?:[1-9]|1[0-9]|2[0-4])|Space|Enter|Tab|Backspace|Delete|Escape|Home|End|PageUp|PageDown|Insert)$/.test(canonical))throw Error('That key is not supported.');
    // Ctrl on non-Mac and Meta on Mac are the platform's Mod in event matching.
    const mods=new Set(parts.map(p=>p===(isMac()?'Meta':'Ctrl')?'Mod':p));
    return [...modList.filter(m=>mods.has(m)),canonical].join('+');
  }
  const display=k=>(k||'Unassigned').split('+').map(x=>({Mod:isMac()?'⌘':'Ctrl',Ctrl:isMac()?'⌃':'Ctrl',Alt:isMac()?'⌥':'Alt',Shift:'Shift',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',Enter:'Enter'}[x]||x)).join(isMac()?' ':' + ');
  const slots=['binding','secondaryBinding'],defaultSlots=['defaultBinding','defaultSecondaryBinding'];
  const reserved=k=>/^(Mod\+(?:T|W|N|L|R|Shift\+T)|Alt\+F4|F5|F11|F12)$/.test(k);
  const keyOwner=(key)=>key&&keyMap.get(key);
  function indexProfile(prefs,primary,secondary){
    const rows=[],ids=new Map(),keys=new Map(),maps=[primary,secondary];
    for(const rec of [...base,...(options.appCommands||[])]){
      if(!rec||typeof rec.id!=='string'||ids.has(rec.id))continue;
      const kind=rec.id.split('.')[0],original=(kind==='coarse'||kind==='fine')?prefs[kind+'Modifier']+'+Arrow'+names[rec.id.split('.')[1]]:rec.defaultBinding;
      const r={...rec,defaultBinding:norm(original||''),defaultSecondaryBinding:norm(rec.defaultSecondaryBinding||'')};
      if(Object.hasOwn(browserManaged,r.id)){r.remappable=false;r.limitation=browserManaged[r.id];}
      for(const [i,slot] of slots.entries()){
        const explicit=r.remappable!==false&&Object.hasOwn(maps[i],r.id);
        try{r[slot]=explicit?norm(maps[i][r.id]):r[defaultSlots[i]];}catch{r[slot]=r[defaultSlots[i]];}
      }
      rows.push(r);ids.set(r.id,r);
    }
    // Upgrade defaults never steal an existing shortcut, even from a workspace
    // command registered later. Explicitly freed v0.1 scale chords stay free.
    for(const r of rows)for(const [i,slot] of slots.entries()){
      if(!r[slot]||Object.hasOwn(maps[i],r.id))continue;
      if(!i&&priorOwner[r.id]&&Object.hasOwn(primary,priorOwner[r.id])||
        protectedShortcut(r.id)&&rows.some(other=>other!==r&&slots.some((s,j)=>other[s]===r[slot]&&
          (Object.hasOwn(maps[j],other.id)||!protectedShortcut(other.id)))))r[slot]='';
    }
    // Browser-owned commands cannot be displaced; explicit assignments then
    // beat defaults in either slot. Ignore malformed saved collisions in the
    // dispatcher and show exactly which chords are actually usable.
    const appeals=rows.flatMap(r=>slots.map((s,i)=>({r,s,rank:r.remappable===false?0:Object.hasOwn(maps[i],r.id)?1:2}))).sort((a,b)=>a.rank-b.rank);
    for(const {r,s} of appeals){
      const k=r[s];if(!k)continue;
      const owner=keys.get(k);
      if(owner){r.limitation=display(k)+' belongs to '+owner.label+'. Choose another shortcut.';r[s]='';}
      else keys.set(k,r);
    }
    return {rows,ids,keys};
  }
  function reindex(){const t=indexProfile(settings,overrides,secondaryOverrides);records=t.rows;byId=t.ids;keyMap=t.keys;}
  const signal=()=>{try{W.dispatchEvent(new CustomEvent('exr-keymap-change'));}catch{}};
  const store=()=>W.chrome?.storage?.local;
  let persistence=Promise.resolve(),issuedWrite=0,finishedWrite=0;
  const echoes=new Map();
  function exportProfile(){return {overrides:{...overrides},secondaryOverrides:{...secondaryOverrides},settings:{...settings}};}
  const profileStamp=value=>JSON.stringify(['overrides','secondaryOverrides','settings'].map(k=>Object.entries(value?.[k]||{}).sort(([a],[b])=>a<b?-1:a>b?1:0)));
  function persist(){
    const payload=exportProfile(),rev=++issuedWrite,stamp=profileStamp(payload);
    persistence=persistence.catch(()=>{}).then(async()=>{
      echoes.set(stamp,rev);if(echoes.size>40)echoes.delete(echoes.keys().next().value);
      try{await store()?.set({[KEY]:payload});}catch{echoes.delete(stamp);notice('Could not save keyboard settings.');}
      finally{finishedWrite=Math.max(finishedWrite,rev);}
    });return persistence;
  }
  function readSetting(key,value) {
    if(key==='scalingPercent'){
      const [lo,hi]=scalingPercentLimits;
      if(!Number.isFinite(value)||value<lo||value>hi)throw Error('Scale up (%) must be between '+lo+' and '+hi+'.');
      return value;
    }
    if(Object.hasOwn(lensLimits,key)){
      const [lo,hi]=lensLimits[key];
      if(!Number.isInteger(value)||value<lo||value>hi)throw Error(lensNames[key]+' must be a whole number between '+lo+' and '+hi+'.');
      return value;
    }
    if(Object.hasOwn(limits,key)){
      const [lo,hi]=limits[key],v=fitNumber(value);
      if(!Number.isFinite(v)||v<lo||v>hi)throw Error((fitFieldNames[key]||key)+' must be between '+lo+' and '+hi+'.');
      return v;
    }
    if(Object.hasOwn(choices,key)){
      if(!choices[key].includes(value))throw Error('Choose a supported value for '+key+'.');
      return value;
    }
    if(key==='defaultStrokeColor'||key==='defaultFillColor'){
      if(key==='defaultFillColor'&&value==='transparent')return value;
      if(typeof value!=='string'||!/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value))throw Error('Choose a hex colour for '+key+'.');
      return value.toLowerCase();
    }
    if(typeof defaults[key]==='boolean'){
      if(typeof value!=='boolean')throw Error('Choose on or off for '+key+'.');
      return value;
    }
    if(key==='coarseModifier'||key==='fineModifier'){
      if(!['Shift','Alt','Mod','Alt+Shift','Mod+Shift','Mod+Alt','Mod+Alt+Shift'].includes(value))throw Error('Choose a valid modifier combination.');
      return value;
    }
  }
  function applySettings(input,partial=false){
    const next=partial?{...settings}:{...defaults};
    for(const [key,value] of Object.entries(input||{}))if(Object.hasOwn(defaults,key))next[key]=readSetting(key,value);
    if(next.coarseModifier===next.fineModifier)throw Error('Choose different fine and coarse modifiers.');
    next.lensWidth=Math.min(next.lensWidth,next.lensMaxWidth);
    return next;
  }
  function accept(value){
    profileState='ready';if(value===undefined)return;
    overrides={...value?.overrides};secondaryOverrides={...value?.secondaryOverrides};
    // A previously remapped Alt+F/A was intentionally freed; don't resurrect
    // it as a secondary. Keep the old combined checkbox's stroke AND fill
    // behavior, and the formerly non-inherited typography. No upgrade write.
    const legacy=value&&typeof value==='object'&&!Object.hasOwn(value,'secondaryOverrides');
    if(legacy)for(const id of ['focus.forward','focus.back'])if(Object.hasOwn(overrides,id))secondaryOverrides[id]='';
    const next={...defaults};
    if(legacy){next.branchInheritFontSize=next.branchInheritFontFamily=false;
      if(typeof value.settings?.branchInheritFill==='boolean')next.branchInheritStroke=next.branchInheritFillStyle=value.settings.branchInheritFill;}
    for(const [key,input] of Object.entries(value?.settings||{}))if(Object.hasOwn(defaults,key)){
      // Salvage unrelated settings in a partial or legacy profile. Never turn
      // on animations from an unrecognized stored value or rewrite the profile.
      try{next[key]=readSetting(key,key==='animations'&&input==='false'?false:key==='animations'&&input==='true'?true:input);}
      catch{if(key==='animations')next.animations=false;}
    }
    if(next.coarseModifier===next.fineModifier){
      if(next.coarseModifier!==defaults.fineModifier)next.fineModifier=defaults.fineModifier;
      else next.coarseModifier=defaults.coarseModifier;
    }
    next.lensWidth=Math.min(next.lensWidth,next.lensMaxWidth);
    settings=next;reindex();signal();
  }
  // Read the shape and contents of a portable keyboard profile without
  // resolving them against the receiving installation's default chords.
  // That cross-check belongs to the final, selected merge in validateProfile.
  function readProfile(input){
    const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
    if(!object(input)||Object.keys(input).some(k=>!['overrides','secondaryOverrides','settings'].includes(k))||
      !object(input.settings)||!object(input.overrides)||input.secondaryOverrides!==undefined&&!object(input.secondaryOverrides))throw Error('Invalid keyboard settings format.');
    if(Object.keys(input.settings).some(k=>!Object.hasOwn(defaults,k)))throw Error('Unknown keyboard setting.');
    const prefs=applySettings(input.settings),maps=[{},{}],seen=new Set;
    if(!Object.hasOwn(input,'secondaryOverrides')){
      if(typeof input.settings.branchInheritFill==='boolean')for(const k of ['branchInheritStroke','branchInheritFillStyle'])if(!Object.hasOwn(input.settings,k))prefs[k]=input.settings.branchInheritFill;
      for(const k of ['branchInheritFontSize','branchInheritFontFamily'])if(!Object.hasOwn(input.settings,k))prefs[k]=false;
    }
    for(const [i,map] of [input.overrides,input.secondaryOverrides||{}].entries())for(const [id,raw] of Object.entries(map)){
      if(!byId.has(id)||byId.get(id).remappable===false||typeof raw!=='string')throw Error('Unknown or managed shortcut: '+id+'.');
      const k=norm(raw);
      if(k&&(reserved(k)||seen.has(k)))throw Error('Reserved or duplicate shortcut: '+display(k)+'.');
      if(k)seen.add(k);maps[i][id]=k;
    }
    if(!Object.hasOwn(input,'secondaryOverrides'))for(const id of ['focus.forward','focus.back'])if(Object.hasOwn(maps[0],id))maps[1][id]='';
    return {settings:prefs,overrides:maps[0],secondaryOverrides:maps[1]};
  }
  function validateProfile(input){
    const profile=readProfile(input),maps=[profile.overrides,profile.secondaryOverrides];
    const t=indexProfile(profile.settings,...maps);
    for(const [i,map] of maps.entries())for(const [id,k] of Object.entries(map)){
      if(!k)continue;
      // Only versioned, explicitly displaceable *upgrade* defaults can
      // yield to a previously saved chord. An import cannot silently turn
      // off an ordinary native/tool default that the binding UI protects.
      const displaced=t.rows.some(other=>defaultSlots.some((d,j)=>(other.id!==id||i!==j)&&
        !Object.hasOwn(maps[j],other.id)&&other[d]===k&&!protectedShortcut(other.id)));
      if(displaced||t.ids.get(id)[slots[i]]!==k)throw Error('Shortcut conflict: '+display(k)+'.');
    }
    return profile;
  }
  function bind(id,k,i=0){try{
    const row=byId.get(id);if(!row||![0,1].includes(i))throw Error('Unknown command or binding slot.');
    if(profileState!=='ready')throw Error(profileNotice());
    if(row.remappable===false)throw Error(row.limitation||'This binding is managed by Chrome.');
    k=norm(k);const other=keyOwner(k);
    if(other&&(other!==row||row[slots[1-i]]===k))return {ok:false,conflict:other.id,error:'Already assigned to '+other.label+'.'};
    if(reserved(k))throw Error('Chrome reserves this shortcut. Choose another.');
    if(i)secondaryOverrides={...secondaryOverrides,[id]:k};else overrides={...overrides,[id]:k};
    reindex();persist();signal();return {ok:true};
  }catch(e){return {ok:false,error:e.message};}}
  function reset(id,i){
    if(profileState!=='ready')return {ok:false,error:profileNotice()};
    if(id){
      const r=byId.get(id),which=i===undefined?[0,1]:[i];if(!r||which.some(n=>![0,1].includes(n)))return {ok:false,error:'Unknown command or binding slot.'};
      if(r.remappable===false)return {ok:false,error:r.limitation||'This binding is managed by Chrome.'};
      for(const n of which){
        const k=r[defaultSlots[n]],conflict=keyOwner(k);
        if(conflict&&(conflict!==r||i!==undefined&&r[slots[1-n]]===k))return {ok:false,error:'Default key is in use by '+conflict.label+'.',conflict:conflict.id};
      }
      for(const n of which){const map=n?secondaryOverrides:overrides;
        if(!n&&priorOwner[id]&&Object.hasOwn(overrides,priorOwner[id]))map[id]=r.defaultBinding;
        else delete map[id];}
    }else{overrides={};secondaryOverrides={};settings={...defaults};}
    reindex();persist();signal();return {ok:true};
  }
  function configure(patch){try{
    if(profileState!=='ready')throw Error(profileNotice());
    const next=applySettings(patch,true);
    if(patch.coarseModifier||patch.fineModifier){for(const mod of [next.coarseModifier,next.fineModifier])for(const dir of Object.keys(dirs)){
      const candidate=norm(mod+'+Arrow'+names[dir]),other=records.find(r=>slots.some(k=>r[k]===candidate)&&!r.id.startsWith('coarse.')&&!r.id.startsWith('fine.'));
      if(other)throw Error(display(candidate)+' is already used by '+other.label+'. Rebind it first.');}}
    if(settings.animations&&!next.animations)interruptPan();
    const keysChanged=next.coarseModifier!==settings.coarseModifier||next.fineModifier!==settings.fineModifier;
    settings=next;if(keysChanged)reindex();persist();signal();return {ok:true};}catch(e){return {ok:false,error:e.message};}}
  const emptyProfile=()=>({settings:{},overrides:{},secondaryOverrides:{}});
  const storageChanged=(changes,area)=>{
    if(area!=='local'||!changes[KEY])return;
    ++syncVersion;const value=changes[KEY].newValue||emptyProfile(),stamp=profileStamp(value);
    const echo=echoes.get(stamp);
    if(echo!==undefined){echoes.delete(stamp);if(echo<issuedWrite||profileStamp(exportProfile())===stamp)return;}
    if(finishedWrite<issuedWrite){
      // A cross-tab write raced a local edit. Settle in storage's final order
      // rather than reinstalling old onChanged payloads over a newer draft.
      const seq=syncVersion;void persistence.then(()=>store()?.get(KEY)).then(result=>{if(seq===syncVersion)accept(result?.[KEY]||emptyProfile());}).catch(()=>{});
    }else accept(value);
  };
  function init(opts={}){
    options={...options,...opts};
    if(!options.getPane&&W.parent!==W)options.getPane=()=> 'secondary';
    reindex();
    if(!mounted){
      mounted=true;const v=++syncVersion;
      if(!loaded){loaded=true;profileState='loading';Promise.resolve().then(()=>store()?.get(KEY)).then(x=>{if(v===syncVersion)accept(x?.[KEY]);}).catch(()=>{if(v===syncVersion&&profileState!=='ready')profileState='failed';});}
      W.chrome?.storage?.onChanged?.addListener(storageChanged);
      W.addEventListener?.('keydown',keyDown,true);W.addEventListener?.('keyup',keyUp,true);
      W.addEventListener?.('blur',releaseAll);W.addEventListener?.('pagehide',releaseAll);
      doc()?.addEventListener('visibilitychange',visibility);
      W.addEventListener?.('pointerdown',pointer,true);W.addEventListener?.('wheel',interruptPan,{capture:true,passive:true});
      if(ed()?.onChange) sceneUnsub=ed().onChange(changed=>{const p=typeof changed==='string'?changed:changed?.pane||pane(),st=state(p);st.memo=null;st.generation=(st.generation||0)+1;queueFocusRefresh(p);});
      if(ed()?.onView) optUnsub=ed().onView(({pane:p,view})=>{if(!p||!view)return;const s=state(p);s.viewSerial=(s.viewSerial||0)+1;observeView(p,view);if(s.box)drawRing(p);});
    }return API;
  }
  let optUnsub=null,sceneUnsub=null;
  function destroy(){mounted=false;syncVersion++;if(profileState!=='ready')loaded=false;releaseAll();interruptPan();for(const s of states.values()){if(s.refresh)cancel(s.refresh);s.refresh=0;s.focusSerial=(s.focusSerial||0)+1;}optUnsub?.();optUnsub=null;sceneUnsub?.();sceneUnsub=null;
    W.chrome?.storage?.onChanged?.removeListener(storageChanged);W.removeEventListener?.('keydown',keyDown,true);W.removeEventListener?.('keyup',keyUp,true);W.removeEventListener?.('blur',releaseAll);W.removeEventListener?.('pagehide',releaseAll);W.removeEventListener?.('pointerdown',pointer,true);W.removeEventListener?.('wheel',interruptPan,true);doc()?.removeEventListener('visibilitychange',visibility);ring?.remove();ring=null;closeDialog();}
  function visibility(){if(doc()?.hidden)releaseAll();}
  const ctl='input,textarea,select,button,a[href],[role="textbox"],[role="combobox"],[role="menu"],[role="dialog"],[role="listbox"],[role="button"],[role="tree"],[role="slider"],[role="tablist"],[aria-modal="true"],[contenteditable]:not([contenteditable="false"]),#exr-shell,[data-exr-ui],[data-exr-key-dialog]';
  function guarded(e){
    if(e?.isComposing||e?.keyCode===229)return true;
    const path=e?.composedPath?.()||[e?.target];
    return path.some(el=>el?.matches?.(ctl)||el?.isContentEditable)||!!doc()?.activeElement?.matches?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
  }
  function interruptPan(e){if(e&&!e.isTrusted)return;if(e?.type==='wheel')cancelBranchHold();for(const [p,s] of states)stopViewport(p,s);}
  function pointer(e){if(!e.isTrusted)return;cancelBranchHold();closeType();const p=pane(),s=state(p);
    // Native inspector controls can change selection too. Revoke only an
    // outstanding hop, without swallowing the control or clearing focus.
    if(guarded(e)){cancelFollow(s);return;}
    interruptPan(e);clearNavigation(p,s);
    // Native pointer selection runs after this capture listener.
    const board=s.boardEpoch||0,seq=s.pointerSerial=(s.pointerSerial||0)+1,view=s.viewSerial||0;
    const current=()=>mounted&&pane()===p&&board===(s.boardEpoch||0)&&seq===s.pointerSerial&&view===(s.viewSerial||0);
    W.setTimeout(()=>{if(current())ed()?.getView?.(p).then?.(v=>{if(current())observeView(p,v);}).catch?.(()=>{});},40);
  }
  function canHandle(e){
    if(!e?.isTrusted||e.defaultPrevented||triggers.has(e)||options.isActive?.()===false||overlay||guarded(e))return false;
    if(!doc()?.querySelector('.excalidraw, [data-exr-editor], canvas'))return false;
    // The native color palette stays mounted with aria-modal=true even while
    // closed. Only a real open modal or the focused event path owns the keys.
    const modal=doc().querySelector('dialog[open],.Modal .Modal__content,[role="alertdialog"][aria-modal="true"]');
    if(modal&&modal.getClientRects().length&&!modal.closest('[hidden],[inert],[aria-hidden="true"]'))return false;
    return true;
  }
  function probeRoute(surface,dir,focusId,generation,previous=null,token=null,prior=null){
    const detail=JSON.stringify([dir,focusId,generation,previous,token,prior]);
    return !surface.dispatchEvent(new CustomEvent(TAB_ROUTE,{bubbles:true,cancelable:true,detail}));
  }
  function cancelFollow(s){
    const pending=s.tabPending;if(!pending)return;
    s.followFence=(s.followFence||0)+1;s.tabPending=null;
    probeRoute(pending.surface,'cancel',null,s.loadedScene??null,null,pending.token);
  }
  const followCurrent=(s,c)=>!c||c.nav===(s.nav||0)&&c.fence===(s.followFence||0);
  const branchDraftTopic='exr-keyboard-branch-draft-v1',commandKeys=new Set(),branchHolds=[];
  const lastBranchHold=()=>branchHolds.at(-1);
  let branchSuppressed=false,branchHistoryKey=null;
  const commandSide=e=>e.code==='MetaLeft'||e.code==='MetaRight'?e.code:
    e.key==='Meta'?(e.location===2?'MetaRight':'MetaLeft'):null;
  function branchDraftProof(g,op,focused=null){
    const detail=JSON.stringify([op,g.token,g.generation,focused]);
    return !g.surface.dispatchEvent(new CustomEvent(branchDraftTopic,{bubbles:true,cancelable:true,detail}));
  }
  function cancelBranchHold(suppress=true,includeReleased=true){
    const g=lastBranchHold();if(!g||g.released&&!includeReleased)return;
    const canceled=includeReleased?branchHolds.splice(0):[branchHolds.pop()];
    branchSuppressed=suppress&&!g.released;
    for(const hold of canceled)branchDraftProof(hold,'cancel');
  }
  function branchHoldCurrent(g){
    if(!branchHolds.includes(g))return false;
    if(pane()!==g.p||g.epoch!==(state(g.p).boardEpoch||0)||options.isActive?.()===false){
      cancelBranchHold();return false;
    }
    return true;
  }
  function branchDraftNotice(g,key,msg){
    if(!g.notices.has(key)){g.notices.add(key);notice(msg);}
  }
  function branchDraftQueue(g,fn){
    const task=busy.catch(()=>{}).then(()=>{if(branchHoldCurrent(g))return fn();});
    busy=task.catch(err=>{
      if(branchHolds.includes(g)){cancelBranchHold();notice(err?.message||String(err));}
    });
    return busy;
  }
  function tapBranchDraft(g,dir){
    if(g.pending>=64){branchDraftNotice(g,'queue','Release Command to add the pending branches.');return;}
    g.pending++;
    branchDraftQueue(g,async()=>{
      try{
        if(!g.spec){
          const start=await cmd(g.p,{type:'branchDraft',phase:'begin',token:g.token});
          if(!branchHoldCurrent(g))return;
          if(start?.status!=='begun'){cancelBranchHold();return;}
          g.spec=branchShapeSpec(start.anchor,start.label,g.settings);
        }
        const shape=branchShape(g.spec,0,0);
        const arrow={...make('arrow',0,0,1,1),points:[[0,0],[1,1]],strokeWidth:g.spec.arrowWidth};
        const result=await cmd(g.p,{type:'branchDraft',phase:'add',dir,shape,arrow,token:g.token,preview:!g.released});
        if(!branchHoldCurrent(g))return;
        if(result?.status==='canceled'){cancelBranchHold();return;}
        if(result?.status==='limit'||result?.status==='added'&&result.count===32)
          branchDraftNotice(g,'limit','32 branches ready; release Command to add them.');
        if(result?.status==='crowded')branchDraftNotice(g,'crowded',result.count?
          'No clear space for another branch there. Release Command to add the pending branches, or press Esc to cancel.':
          'No clear space for a branch there. Try another direction, or press Esc to cancel.');
      }finally{g.pending--;}
    });
  }
  function startBranchDraft(p,s,surface,dir,e){
    if(branchSuppressed||e.repeat)return true;
    if(motion){finishMotion();held.clear();return true;}
    const prior=lastBranchHold();
    if(prior&&branchHoldCurrent(prior)&&!prior.released){tapBranchDraft(prior,dir);return true;}
    if(branchHolds.length>=8){branchDraftNotice(prior,'holds','Wait for the pending branches to finish.');return true;}
    const g={p,surface,epoch:s.boardEpoch||0,generation:s.loadedScene??null,token:uid(),
      settings:{...settings},pending:0,notices:new Set(),released:false,spec:null};
    const focused=!s.focusTracksSelection&&s.focus||s.marks.at(-1)||null;
    if(!prior||!branchHolds.includes(prior)||!branchDraftProof(g,'queue',prior.token)){
      if(branchHolds.length)cancelBranchHold(false);
      if(!branchDraftProof(g,'reserve',focused)){
        // The valid no-source case still uses the existing standalone
        // creation. Never fall through to immediate branching when native
        // refused to reserve a real source (locked, busy, wrong board).
        if(branchDraftProof(g,'unanchored',focused))return false;
        return true;
      }
    }
    branchHolds.push(g);tapBranchDraft(g,dir);return true;
  }
  function releaseBranchDraft(){
    const g=lastBranchHold();if(!g||g.released||!branchHoldCurrent(g))return;
    g.released=true;
    if(!g.pending)branchDraftProof(g,'release');
    branchDraftQueue(g,async()=>{
      const r=await cmd(g.p,{type:'branchDraft',phase:'commit',token:g.token});
      if(!branchHoldCurrent(g))return;
      if(!g.undoPending)branchHolds.splice(branchHolds.indexOf(g),1);
      if(r?.status==='changed'){notice('Space next to the source changed. No branches were added.');return;}
      if(r?.status!=='committed')return;
      const s=state(g.p);s.memo=null;s.generation=(s.generation||0)+1;
      // Like a graph hop, a delayed successful ACK is not authority to
      // publish focus over a more recent native selection or board. Leave a
      // pending Undo's native receipt live for its history check.
      if(g.undoPending||!branchDraftProof(g,'settled',r.last.id))return;
      s.marks=[];s.selectMode=false;
      // A new physical hold already owns what comes next. Leave its live
      // source selected, without briefly animating or repainting old focus.
      if(!branchHolds.length)await focus(g.p,r.last,{centered:g.settings.followNewShapes,tracksSelection:true});
    });
  }
  function requestBranchUndo(g){
    if(g.undoPending)return true;
    if(!branchDraftProof(g,'requestUndo'))return false;
    g.undoPending=true;
    const s=state(g.p);s.marks=[];s.selectMode=false;clearRing(g.p);
    branchDraftQueue(g,async()=>{
      await cmd(g.p,{type:'branchDraft',phase:'undo',token:g.token});
      const i=branchHolds.indexOf(g);if(i>=0&&!g.redoPending)branchHolds.splice(i,1);
    });
    return true;
  }
  function requestBranchRedo(g){
    if(g.redoPending)return true;
    if(branchDraftProof(g,'redoNative'))return false;
    g.redoPending=true;
    branchDraftQueue(g,async()=>{
      await cmd(g.p,{type:'branchDraft',phase:'redo',token:g.token});
      const i=branchHolds.indexOf(g);if(i>=0)branchHolds.splice(i,1);
    });
    return true;
  }
  function keyDown(e){
    if(!e?.isTrusted)return;
    if(isMac()&&commandSide(e)){commandKeys.add(commandSide(e));return;}
    const lastHold=lastBranchHold(),code=e.code||e.key,arrowKey=/^Arrow(Up|Down|Left|Right)$/.test(e.key);
    if(!e.repeat&&arrowKey)branchArrowReleases.delete(code);
    if(!e.repeat&&branchHistoryKey===code)branchHistoryKey=null;
    if(e.key==='Escape'&&lastHold&&!lastHold.released){
      const owns=canHandle(e)&&pane()===lastHold.p;
      cancelBranchHold(true,false);
      if(owns){e.preventDefault();e.stopImmediatePropagation();return;}
    }
    const k=chord(e);if(!k)return; // A bare physical modifier is not a new action.
    const r=keyMap.get(k),p=pane(),s=state(p),allowed=canHandle(e);
    const tab=k==='Tab'||k==='Shift+Tab',route=tabRouteCommands.has(r?.id),escape=r?.id==='native.escape'&&k==='Escape';
    const drafting=isMac()&&r?.id.startsWith('branch.')&&k===r.defaultBinding;
    if(lastHold&&(!drafting||!allowed))cancelBranchHold(true,false);
    // Only the shortcut owner knows remaps and aliases. Cancel on a real
    // unrelated key, while a literal Tab that simply yields to browser focus
    // must not discard an already accepted hop at the end of the route.
    if((!route||!allowed)&&(!tab||r&&!route))cancelFollow(s);
    if(!allowed)return;
    const editing=!!(s.view?.editing||s.view?.editingElementId);
    const undo=r?.id==='native.undo'&&k===norm(r.native),redo=['native.redo','native.redoAlt'].includes(r?.id)&&k===norm(r.native);
    const surface=(tab||route||escape||drafting||undo||redo)?e.target?.closest?.('.excalidraw,[data-exr-editor]'):null;
    if((undo||redo)&&surface&&(e.repeat&&branchHistoryKey===code||lastHold?.released&&lastHold.p===p&&
      (undo?requestBranchUndo(lastHold):lastHold.undoPending&&requestBranchRedo(lastHold)))){
      branchHistoryKey=code;e.preventDefault();e.stopImmediatePropagation();return;
    }
    if(drafting&&surface&&profileState==='ready'&&startBranchDraft(p,s,surface,r.id.split('.')[1],e)){
      if(arrowKey&&!e.repeat)branchArrowReleases.add(e.code||e.key);
      e.preventDefault();e.stopImmediatePropagation();return;
    }
    const generation=s.loadedScene??null;
    // Do not hand unclaimed canvas Tab to upstream's old type converter.
    // Let the live editor distinguish a real edit from a canvas that has just
    // regained focus, even before its coalesced editing flag catches up.
    const canvasReady=()=>surface&&probeRoute(surface,'ready',null,generation);
    const browserTab=()=>{if(canvasReady())e.stopImmediatePropagation();};
    if(typeBadge&&r?.id!=='convert')closeType();
    if(!r){
      if(tab){browserTab();return;}
      if(nativeDefaults.has(k)&&!slots.some(s=>byId.get(nativeDefaults.get(k))?.[s]===k)){e.preventDefault();e.stopImmediatePropagation();}
      return;
    }
    // A cold-start read may still reveal a legacy owner of the new default.
    if(protectedShortcut(r.id)&&profileState!=='ready'){if(tab)browserTab();return;}
    // No viewer (including two-board splits), no claim on the shortcut.
    if(pdfCommands.has(r.id)&&(!options.canStepPdf?.()||!e.target?.closest?.('.excalidraw')))return;
    const editFocused=r.id==='native.label'&&s.focus&&!s.marks.length&&s.view&&!s.view.selectedElementIds?.[s.focus]&&(!s.view.activeTool||['selection','lasso'].includes(s.view.activeTool));
    if(escape&&(surface?canvasReady():!editing))clearNavigation(p,s);
    if(r.remappable===false||(r.native&&k===norm(r.native)&&!editFocused))return;
    // A real editor still owns its keys; only graph follow on the actual
    // canvas can recheck the coalesced editing flag after native submission.
    if(editing&&(!route||!surface)){if(tab)browserTab();return;}
    // The cached view can trail a native selection by one frame. Never use
    // its empty selection to hand a movement key to the native fallback,
    // which nudges even locked elements when selected programmatically.
    // startMove reads the current selection; no selection is a no-op.
    if(r.id==='convert'&&!s.focus&&!selection(s.view).length){if(tab)browserTab();return;}
    let tabContext=null;
    if(route){
      if(tab&&!surface)return; // workspace controls and browser focus are not canvas navigation
      if(surface){
        const pending=s.tabPending,dir=r.id==='focus.forward'?'out':'in';
        const nativeStart=editing&&!pending,focusId=nativeStart||s.focusTracksSelection?null:s.focus;
        const depth=(pending?.depth||0)+1,token=e.repeat?null:uid();
        const available=depth<=16&&probeRoute(surface,dir,focusId,generation,s.previous,token,pending?.token??null);
        if(available){if(token)tabContext={token,dir,depth,nav:s.nav||0,fence:s.followFence||0,nativeStart,surface};}
        else if(tab){browserTab();return;}
        else if(editing||pending||!canvasReady())return; // preserve the unqueued alias fallback on the live canvas
      }
    }
    e.preventDefault();e.stopImmediatePropagation();
    if(directionIds.has(r.id)){
      if(e.repeat||held.has(e.code||e.key))return;
      const d=directionIds.get(r.id);startMove(e.code||e.key,d.dir,p,d.mode);return;
    }
    if(e.repeat)return;
    if(r.id.startsWith('branchArrow.')&&arrowKey)branchArrowReleases.add(e.code||e.key);
    // v0.7 used Alt+Shift+I to insert a step. Keep that gesture on one
    // selected arrow only, never on palette invocation or after a remap.
    const insertOnArrow=r.id===extendedFill&&k===r.defaultBinding&&[r,byId.get('insertStep')].every(
      row=>row.binding===row.defaultBinding&&!Object.hasOwn(overrides,row.id));
    if(tabContext)s.tabPending=tabContext;
    const finish=(accepted,error)=>{
      if(tabContext&&!accepted&&followCurrent(s,tabContext))cancelFollow(s);
      if(tabContext&&s.tabPending===tabContext)s.tabPending=null;
      if(error)notice(error.message||String(error));
    };
    run(r.id,p,insertOnArrow,tabContext).then(result=>finish(result),error=>finish(false,error));
  }
  function keyUp(e){
    if(!e.isTrusted)return;
    if(branchHistoryKey===(e.code||e.key))branchHistoryKey=null;
    const side=isMac()&&commandSide(e);
    if(side){
      commandKeys.delete(side);
      if(!commandKeys.size&&!e.metaKey){branchSuppressed=false;releaseBranchDraft();}
      return;
    }
    if(branchArrowReleases.delete(e.code||e.key)){
      // The native release can rebind selected arrows although it never saw
      // the matching keydown. Protect staged inputs and new arrow endpoints,
      // but never consume releases in a form or after a lost focus.
      if(canHandle(e)){e.preventDefault();e.stopImmediatePropagation();}return;
    }
    if(!held.delete(e.code||e.key))return;
    // Excalidraw rebinds selected arrows on arrow-key release even when it
    // never saw a nudge. Don't let that second edit replace saved anchors.
    if(/^Arrow(Up|Down|Left|Right)$/.test(e.key)&&canHandle(e)){e.preventDefault();e.stopImmediatePropagation();}
    if(!held.size)finishMotion();
  }
  function releaseAll(){cancelBranchHold(false);branchSuppressed=false;branchHistoryKey=null;commandKeys.clear();held.clear();branchArrowReleases.clear();finishMotion();closeType();}
  const viewData=v=>({...v,viewModeEnabled:!!(v?.viewModeEnabled||v?.readOnly),zoom:typeof v?.zoom==='number'?v.zoom:v?.zoom?.value||1});
  const selection=v=>Object.keys(v?.selectedElementIds||{}).filter(id=>v.selectedElementIds[id]);
  class ChangedDrawing extends Error {constructor(){super('The drawing changed before the command finished.');}}
  function assertEpoch(p,epoch=activeRun?.p===p?activeRun.epoch:undefined){
    if(epoch!==undefined&&epoch!==(state(p).boardEpoch||0))throw new ChangedDrawing();
  }
  function resetBoard(p,s,owner){
    s.boardEpoch=(s.boardEpoch||0)+1;
    if(motion?.p===p&&motion!==owner)releaseAll();
    closeDialog();clearNavigation(p,s);s.view=null;s.memo=null;s.generation=(s.generation||0)+1;
  }
  function observeView(p,v,owner){
    const s=state(p),generation=v.sceneGeneration;
    // Loading a drawing deliberately does not dirty it. Its new view still
    // tells both keyboard worlds to drop previous geometry and marks, even
    // when the next drawing happens to reuse the same element IDs.
    if(Number.isSafeInteger(generation)){
      if(s.loadedScene!==undefined&&s.loadedScene!==generation){
        resetBoard(p,s,owner);
        // A new key can discover the replacement before its view event. Only
        // its initial live-view read may adopt the new board, never later work.
        if(owner){owner.epoch=s.boardEpoch;owner.nav=s.nav;}
      }
      s.loadedScene=generation;
    }
    // Keep focus through a text/point editor's temporary selection changes.
    // A native deselect only invalidates navigation still owned by that
    // selection. A pointerdown may already have cleared it; its later view
    // notification must not cancel an explicit keyboard-only focus queued
    // by the user between the pointerdown and that notification.
    if(!selection(v).length&&!v.editing&&!s.view?.editing){
      if(!s.unmarking&&(s.focusTracksSelection||s.marks.length||s.selectMode)&&selection(s.view).length){
        clearNavigation(p,s);if(owner)owner.nav=s.nav;
      }
      s.unmarking=false;
    }
    return s.view=v;
  }
  async function readInitialView(p,owner){
    const epoch=owner.epoch;assertEpoch(p,epoch);
    const v=await ed().getView(p);assertEpoch(p,epoch);
    return observeView(p,viewData(v),owner);
  }
  async function sceneEls(p,forNavigation=false){
    const s=state(p),epoch=s.boardEpoch||0;assertEpoch(p);
    if(forNavigation&&sceneUnsub&&s.memo)return s.memo;
    for(let attempt=0;attempt<2;attempt++){
      const revision=s.generation||0;
      const a=ed()?.getElements?await ed().getElements(p):(await ed().getScene(p)).elements;
      assertEpoch(p,epoch);
      if(revision!==(s.generation||0))continue;
      const result=(a?.elements||a||[]).filter(e=>!e.isDeleted);
      if(forNavigation&&sceneUnsub)s.memo=result;return result;
    }
    throw new ChangedDrawing();
  }
  async function cmd(p,data){
    const s=state(p),epoch=s.boardEpoch||0;assertEpoch(p);
    if(['fitText','scaleText','legacyScale','cycleFill','cycleNode','patch','remove','translate','createBranch','applyCanvasTool'].includes(data.type)){s.memo=null;s.generation=(s.generation||0)+1;}
    // A pane may already have replaced its scene before its view reaches the
    // keyboard. Check the scene identity again where the command actually runs.
    const result=await ed()?.command(p,Number.isSafeInteger(s.loadedScene)?{...data,expectedSceneGeneration:s.loadedScene}:data);
    assertEpoch(p,epoch);
    if(result===false||result?.ok===false)throw Error(result?.error||'The editor could not apply the change.');return result;
  }
  function vector(values){let x=0,y=0;for(const t of values){const d=dirs[t.dir];x+=d[0];y+=d[1];}
    x=Math.sign(x);y=Math.sign(y);const n=Math.hypot(x,y);return n?[x/n,y/n]:[0,0];}
  function startMove(code,dir,p,mode){
    const now=performance.now();if(motion&&motion.p!==p)releaseAll();
    held.set(code,{dir,mode});const newGesture=!motion;
    if(newGesture){motion={p,gesture:uid(),epoch:state(p).boardEpoch||0,start:now,last:now,dx:0,dy:0,active:true,first:true,pending:false,wasTicked:false,ending:false,step:0};
      const m=motion;busy=busy.catch(()=>{}).then(async()=>{
        const s=state(p),v=await readInitialView(p,m);
        if(v.editing||v.editingElementId||v.viewModeEnabled)return;
        m.ids=selection(v);if(!m.ids.length&&s.focus)m.ids=[s.focus];
        if(!m.ids.length)return;
        m.started=true;await cmd(p,{type:'translate',ids:m.ids,dx:0,dy:0,phase:'start',gesture:m.gesture});
        if(m.epoch!==(s.boardEpoch||0))return;
        if(m.ending)await drain(m);else if(!raf)raf=rafFn(t=>tick(t,m));
      }).catch(err=>{if(!(err instanceof ChangedDrawing))notice(err.message);});}
    // A tap should move once even when keyup lands before the first frame.
    const step=mode==='fine'?settings.fineStep:mode==='coarse'?settings.coarseStep:settings.step;
    // Coalesce simultaneously pressed directions into one normalized initial step.
    const v=vector(held.values());if(!motion.wasTicked){motion.dx=v[0]*step;motion.dy=v[1]*step;}
    else{motion.dx+=dirs[dir][0]*step;motion.dy+=dirs[dir][1]*step;}
  }
  function tick(t,m){
    raf=0;if(m!==motion||m.ending||!held.size)return;
    const elapsed=t-m.start, dt=Math.min(50,Math.max(0,t-m.last))/1000;m.last=t;
    const vec=vector(held.values()), modes=[...held.values()].map(x=>x.mode);
    const scale=modes.includes('fine')?settings.fineStep/settings.step:modes.includes('coarse')?settings.coarseStep/settings.step:1;
    const delay=settings.useHoldDelay?settings.holdDelay:0;
    if(elapsed>=delay){
      const speed=Math.min(settings.speed*4,settings.speed+settings.acceleration*(elapsed-delay)/1000)*scale;
      m.dx+=vec[0]*speed*dt;m.dy+=vec[1]*speed*dt;
    }
    m.wasTicked=true;drain(m).catch(err=>{if(m.epoch!==(state(m.p).boardEpoch||0))return;notice(err.message);if(motion===m)releaseAll();});raf=rafFn(t2=>tick(t2,m));
  }
  async function drain(m){
    if(m.epoch!==(state(m.p).boardEpoch||0)){m.ended=true;return;}if(!m.started||m.pending||m.ended)return m.flight;
    m.pending=true;m.flight=(async()=>{
      do{const dx=m.dx,dy=m.dy;m.dx=0;m.dy=0;
        if(dx||dy){await cmd(m.p,{type:'translate',ids:m.ids,dx,dy,phase:'move',gesture:m.gesture});
          const s=state(m.p);if(!sceneUnsub&&s.box&&m.ids.includes(s.focus)){s.box={...s.box,x:s.box.x+dx,y:s.box.y+dy};drawRing(m.p);}}}
      while(m.ending&&(m.dx||m.dy));
      if(m.ending&&!m.ended){m.ended=true;await cmd(m.p,{type:'translate',ids:m.ids,dx:0,dy:0,phase:'end',gesture:m.gesture});}
    })().finally(()=>{m.pending=false;});return m.flight;
  }
  function finishMotion(){
    if(raf)cancel(raf);raf=0;if(!motion)return;const m=motion;motion=null;m.ending=true;
    busy=busy.catch(()=>{}).then(()=>drain(m)).catch(err=>{if(m.epoch===(state(m.p).boardEpoch||0))notice(err.message);});
  }
  // The focus rectangle is presentation only. Marked IDs, not the rectangle,
  // become Excalidraw's selection. User drawing data never lives in the overlay.
  function clearNavigation(p,s=state(p)){
    if(lastBranchHold()?.p===p)cancelBranchHold();
    cancelFollow(s);s.nav=(s.nav||0)+1;s.unmarking=false;s.marks=[];s.selectMode=false;
    clearRing(p);
  }
  function clearRing(p){
    const s=state(p);if(p===pane())closeType();s.focus=null;s.focusTracksSelection=false;s.previous=null;s.box=null;
    if(s.refresh)cancel(s.refresh);s.refresh=0;s.focusSerial=(s.focusSerial||0)+1;
    stopViewport(p,s);
    if(ring?.dataset.exrPane===p)ring.hidden=true;
  }
  // Camera notifications repaint the cached box without fetching the scene. Only
  // drawing edits request fresh bounds, and at most one such request is in flight.
  function queueFocusRefresh(p){
    const s=state(p);if(!mounted||!s.focus||s.refresh||s.readingFocus)return;
    s.refresh=rafFn(async()=>{
      s.refresh=0;if(!mounted||!s.focus)return;
      const id=s.focus,life=s.focusSerial||0,generation=s.generation||0;
      s.readingFocus=true;
      try{
        const box=await ed().command(p,{type:'focusGeometry',id});
        if(!mounted||s.focus!==id||life!==(s.focusSerial||0)||generation!==(s.generation||0))return;
        if(box===null){s.marks=s.marks.filter(x=>x!==id);clearRing(p);}
        else if(box&&[box.x,box.y,box.width,box.height].every(Number.isFinite)){s.box=box;drawRing(p);}
      }catch{/* The pane might have been closed while the request was in flight. */}
      finally{s.readingFocus=false;if(mounted&&s.focus&&generation!==(s.generation||0))queueFocusRefresh(p);}
    });
  }
  function closeType(){if(typeBadge)typeBadge.remove();typeBadge=null;}
  function typeName(e){return e.type==='arrow'?(e.elbowed?'Elbow arrow':e.roundness?'Curved arrow':'Straight arrow'):e.type[0].toUpperCase()+e.type.slice(1);}
  function showType(e,v){if(!doc()?.body)return;
    if(!typeBadge){typeBadge=doc().createElement('div');typeBadge.setAttribute('role','status');typeBadge.style.cssText='position:fixed;z-index:25;pointer-events:none;border-radius:6px;padding:3px 9px;font:12px/1.5 system-ui;background:var(--exr-ui-accent,var(--color-primary,#625ccd));color:var(--exr-ui-onbrand,#fff);';doc().body.append(typeBadge);}
    typeBadge.dataset.exrShape=e.id;typeBadge.textContent=typeName(e);const b=bounds(e),z=v.zoom||1;
    typeBadge.style.left=Math.min((W.innerWidth||v.width||900)-120,Math.max(v.offsetLeft||0,(b.x+(v.scrollX||0))*z+(v.offsetLeft||0)))+'px';
    typeBadge.style.top=Math.max(v.offsetTop||0,(b.y+(v.scrollY||0))*z+(v.offsetTop||0)-30)+'px';
  }
  function drawRing(p) {
    const s=state(p),v=s.view,b=s.box;if(!v||!b||!doc()?.body||p!==pane())return;
    if(!ring){ring=doc().createElement('div');ring.setAttribute('aria-hidden','true');ring.dataset.exrKeyboardFocus='';ring.style.cssText='position:fixed;pointer-events:none;z-index:24;border:2px dashed var(--exr-ui-accent,var(--color-primary,#6965db));box-sizing:border-box;border-radius:5px;transform-origin:center;';doc().body.append(ring);}
    ring.dataset.exrPane=p;const z=viewData(v).zoom,ox=finite(v.offsetLeft,0),oy=finite(v.offsetTop,0),x=ox+(b.x+finite(v.scrollX,0))*z,y=oy+(b.y+finite(v.scrollY,0))*z,w=Math.max(8,b.width*z+8),h=Math.max(8,b.height*z+8);
    ring.hidden=x+w<ox||y+h<oy||x>ox+(v.width||W.innerWidth)||y>oy+(v.height||W.innerHeight);
    if(!ring.hidden)Object.assign(ring.style,{left:(x-4)+'px',top:(y-4)+'px',width:w+'px',height:h+'px',transform:'rotate('+(b.angle||0)+'rad)'});
  }
  function bounds(e){
    if(e.points?.length){let minX=0,minY=0,maxX=0,maxY=0;for(const [x,y] of e.points){minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY);}
      return {x:e.x+minX,y:e.y+minY,width:maxX-minX,height:maxY-minY,angle:e.angle||0};}
    return {x:e.x,y:e.y,width:Math.abs(e.width||0),height:Math.abs(e.height||0),angle:e.angle||0};
  }
  const center=e=>{const b=bounds(e);return [b.x+b.width/2,b.y+b.height/2];};
  function visible(e,v){const b=bounds(e),z=v.zoom;return b.x+b.width>=-v.scrollX&&b.y+b.height>=-v.scrollY&&b.x<-v.scrollX+(v.width||W.innerWidth||800)/z&&b.y<-v.scrollY+(v.height||W.innerHeight||600)/z;}
  function stopViewport(p,s){
    const glide=s.glide;if(!glide)return;s.glide=null;
    void ed()?.command?.(p,{type:'stopViewport',...glide}).catch?.(()=>{});
  }
  function viewportTo(p,s,e,centered=false){
    const v=s.view;if(!v)return;
    if(!centered&&visible(e,v)&&!s.glide)return;
    const token={cameraToken:v.cameraToken,request:uid()},duration=settings.animations?settings.animationMs:0;
    s.glide=token;
    // The renderer checks the actual live viewport, cancels any predecessor,
    // respects reduced motion and accepts only the originating board/input epoch.
    void cmd(p,{type:'animateViewport',...token,inputGeneration:v.inputGeneration,target:e.id,duration,centered})
      .catch(()=>{if(s.glide===token)s.glide=null;});
  }
  async function focus(p,e,{select=false,ensure=true,centered=false,tracksSelection=select,from=null,route=null,focused=null}={}){
    assertEpoch(p);if(!e)return false;const s=state(p);
    const current=()=>activeRun?.p!==p||activeRun.nav===(s.nav||0)&&followCurrent(s,activeRun.tabContext);
    if(!current())return false;
    const marks=s.selectMode&&!s.marks.includes(e.id)?[...s.marks,e.id]:s.marks;
    const ids=s.selectMode?marks:select?[e.id]:null;
    if(route){
      const result=await cmd(p,{type:'followRoute',token:route.token,dir:route.dir,from,to:e.id,focused,ids});
      // The native selection can change again while a successful ACK
      // travels back. Do not publish routing history or an edit target
      // until its committed receipt still matches the live selection.
      if(result?.committed!==true||!current()||
         !probeRoute(route.surface,'settled',e.id,s.loadedScene??null,null,route.token))return false;
    }
    if(from||s.focus!==e.id)s.previous=from||s.focus;
    if(s.focus!==e.id)s.focusSerial=(s.focusSerial||0)+1;
    s.focus=e.id;s.focusTracksSelection=tracksSelection;s.box=bounds(e);s.marks=marks;
    if(!route&&ids){await cmd(p,{type:'select',ids});}
    assertEpoch(p);if(!current())return false;
    drawRing(p);if(ensure)viewportTo(p,s,e,centered);return true;
  }
  function make(type,x,y,width,height,template={},v={}){
    const now=Date.now();
    return {id:uid(),type,x,y,width,height,angle:0,
      strokeColor:template.strokeColor||v.currentItemStrokeColor||'#1b1b1f',backgroundColor:template.backgroundColor||v.currentItemBackgroundColor||'transparent',
      fillStyle:template.fillStyle||v.currentItemFillStyle||'hachure',strokeWidth:template.strokeWidth??v.currentItemStrokeWidth??2,strokeStyle:template.strokeStyle||v.currentItemStrokeStyle||'solid',
      roughness:template.roughness??v.currentItemRoughness??1,opacity:template.opacity??v.currentItemOpacity??100,
      roundness:type==='rectangle'?(template.roundness||{type:3}):null,groupIds:[],frameId:null,index:null,
      seed:nonce(),version:1,versionNonce:nonce(),isDeleted:false,boundElements:[],updated:now,link:null,locked:false};
  }
  const bindable=e=>e&&['rectangle','ellipse','diamond','image','text','frame','magicframe','embeddable'].includes(e.type)&&!e.containerId;
  const shapeTextLineHeight=family=>family===3?1.2:[2,7,9].includes(family)?1.15:1.25;
  function branchShapeSpec(anchor,label,prefs){
    const source=anchor?.type==='text'?anchor:label?.type==='text'&&label.containerId===anchor?.id?label:null;
    const sourcePrefs=anchor?.customData?.revampedNodeStyleV1;
    const value=(toggle,field,fallback)=>prefs[toggle]&&anchor?.[field]!=null?anchor[field]:fallback;
    const type=prefs.branchInheritShape&&['rectangle','diamond','ellipse','text'].includes(anchor?.type)?anchor.type:prefs.defaultShapeType;
    const fontSize=anchor&&prefs.branchInheritFontSize&&(source?.fontSize||sourcePrefs?.fontSize)||prefs.defaultFontSize;
    const fontFamily=anchor&&prefs.branchInheritFontFamily&&(source?.fontFamily||sourcePrefs?.fontFamily)||prefs.defaultFontFamily;
    const width=value('branchInheritSize','width',prefs.defaultWidth)||prefs.defaultWidth;
    // Native standalone text uses its actual font line-height, not box height.
    const lineHeight=type==='text'?shapeTextLineHeight(fontFamily):null;
    const height=lineHeight?fontSize*lineHeight:value('branchInheritSize','height',prefs.defaultHeight)||prefs.defaultHeight;
    const style={strokeColor:value('branchInheritStroke','strokeColor',prefs.defaultStrokeColor),
      backgroundColor:value('branchInheritFill','backgroundColor',prefs.defaultFillColor),fillStyle:value('branchInheritFillStyle','fillStyle',prefs.defaultFillStyle),
      strokeWidth:value('branchInheritStrokeWidth','strokeWidth',prefs.defaultStrokeWidth),strokeStyle:value('branchInheritStrokeStyle','strokeStyle',prefs.defaultStrokeStyle),
      roughness:value('branchInheritRoughness','roughness',prefs.defaultRoughness),opacity:value('branchInheritOpacity','opacity',prefs.defaultOpacity)};
    const roundness=type==='rectangle'||type==='diamond'?anchor&&prefs.branchInheritShape&&['rectangle','diamond'].includes(anchor.type)?
      anchor.roundness??null:prefs.defaultRounded?{type:type==='rectangle'?3:2}:null:null;
    const out=Number(sourcePrefs?.outgoingArrowWidth),arrowWidth=Number.isFinite(out)&&out>=.1&&out<=32?out:prefs.defaultArrowWidth;
    return {type,width,height,style,roundness,lineHeight,fontFamily,fontSize,arrowWidth,defaultArrowWidth:prefs.defaultArrowWidth};
  }
  function branchShape(spec,x,y){
    const {type,width,height,style,roundness,fontSize,fontFamily,lineHeight,defaultArrowWidth}=spec;
    const shape=make(type,x,y,width,height,style);
    shape.roundness=roundness;
    shape.customData={revampedNodeStyleV1:{fontSize,fontFamily,outgoingArrowWidth:defaultArrowWidth}};
    if(type==='text')Object.assign(shape,{text:'Text',originalText:'Text',containerId:null,fontSize,fontFamily,lineHeight,
      textAlign:'left',verticalAlign:'top',autoResize:false});
    return shape;
  }
  function endpoint(e,target) {
    const b=bounds(e),[cx,cy]=center(e),[tx,ty]=center(target),angle=e.angle||0,cos=Math.cos(angle),sin=Math.sin(angle);
    let dx=(tx-cx)*cos+(ty-cy)*sin,dy=-(tx-cx)*sin+(ty-cy)*cos;
    if(!dx&&!dy)dx=1;const w=Math.max(0.5,b.width/2),h=Math.max(0.5,b.height/2);
    const f=e.type==='ellipse'?1/Math.hypot(dx/w,dy/h):e.type==='diamond'?1/(Math.abs(dx)/w+Math.abs(dy)/h):1/Math.max(Math.abs(dx)/w,Math.abs(dy)/h);
    const lx=dx*f,ly=dy*f;
    return {x:cx+lx*cos-ly*sin,y:cy+lx*sin+ly*cos,fixedPoint:[0.5+lx/(2*w),0.5+ly/(2*h)]};
  }
  function connectorGeometry(a,b){
    const pa=endpoint(a,b),pb=endpoint(b,a),[ax,ay]=center(a),[bx,by]=center(b);
    const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
    // Project the two boundary points onto the *directed* center ray.
    // A length alone would treat overlapping shapes as a usable corridor.
    const span=(pb.x-pa.x)*ux+(pb.y-pa.y)*uy;
    if(!Number.isFinite(span)||len<.5||span<.5)
      throw Error('Move the two shapes farther apart before connecting them.');
    const gap=Math.min(4,span/3,(span-.5)/2),run=span-2*gap;
    return {x:pa.x+ux*gap,y:pa.y+uy*gap,dx:run*ux,dy:run*uy,pa,pb,gap};
  }
  function arrowBetween(a,b,v={}){
    const {x,y,dx,dy,pa,pb,gap}=connectorGeometry(a,b);
    return {...make('arrow',x,y,Math.abs(dx),Math.abs(dy),{},v),points:[[0,0],[dx,dy]],startArrowhead:null,endArrowhead:'arrow',elbowed:false,
      startBinding:{elementId:a.id,mode:'orbit',fixedPoint:pa.fixedPoint,focus:0,gap},endBinding:{elementId:b.id,mode:'orbit',fixedPoint:pb.fixedPoint,focus:0,gap}};
  }
  const endpointStamp=e=>[e.id,e.type,e.x,e.y,e.width,e.height,e.angle||0];
  function stepList(list,id,n){if(!list.length)return null;const i=list.findIndex(e=>e.id===id);return list[i<0?(n>0?0:list.length-1):(i+n+list.length)%list.length];}
  function drawingOrder(els,parts=false){
    const groups=new Set();return els.filter(e=>{if(e.containerId)return false;if(parts||!e.groupIds?.length)return true;
      const group=e.groupIds[e.groupIds.length-1];if(groups.has(group))return false;groups.add(group);return true;});
  }
  function adjacency(els) {
    const adj=new Map(els.map(x=>[x.id,[]]));for(const a of els){if(a.type!=='arrow')continue;
      for(const [id,act] of [[a.startBinding?.elementId,'out'],[a.endBinding?.elementId,'in']]){
        if(!adj.has(id))continue;adj.get(id).push({id:a.id,act});adj.get(a.id).push({id,act:act==='in'?'out':'in'});}}
    return adj;
  }
  function islands(els) {
    const adj=adjacency(els),seen=new Set(),ids=new Map(),reps=[];
    for(const e of drawingOrder(els)){if(seen.has(e.id))continue;const stack=[e.id];reps.push(e);seen.add(e.id);
      while(stack.length){const id=stack.pop();ids.set(id,e.id);for(const n of adj.get(id)||[]){if(!seen.has(n.id)){seen.add(n.id);stack.push(n.id);}}}}
    return {reps,ids};
  }
  function directional(els,e,dir){
    const [x,y]=center(e),[vx,vy]=dirs[dir],other=els.filter(n=>n.id!==e.id&&bindable(n)).map(n=>{const [a,b]=center(n),dx=a-x,dy=b-y;
      const dot=dx*vx+dy*vy,cross=Math.abs(dx*vy-dy*vx);return {n,dot,score:Math.hypot(dx,dy)+4*cross};}).filter(n=>n.dot>2).sort((a,b)=>a.score-b.score);
    const neigh=new Set(els.filter(a=>a.type==='arrow').flatMap(a=>a.startBinding?.elementId===e.id?[a.endBinding?.elementId]:a.endBinding?.elementId===e.id?[a.startBinding?.elementId]:[]));
    return (other.find(n=>neigh.has(n.n.id))||other[0])?.n;
  }
  function selectedTargets(els,s,v){const ids=new Set(s.marks.length?s.marks:s.focus?[s.focus]:selection(v));
    const selectedGroups=new Set();for(const e of els)if(ids.has(e.id)&&e.groupIds?.length)selectedGroups.add(e.groupIds.at(-1));
    return els.filter(e=>!e.locked&&(ids.has(e.id)||e.groupIds?.some(g=>selectedGroups.has(g))));}
  const styles={strokeColor:['#1e1e1e','#e03131','#2f9e44','#1971c2','#f08c00'],
    strokeWidth:[1,2,4],fillStyle:['hachure','cross-hatch','solid'],roughness:[0,1,2],opacity:[100,75,50,25],fontSize:[16,20,28,36],fontFamily:[1,2,3,5],textAlign:['left','center','right']};
  function nextVal(list,x){return list[(list.indexOf(x)+1)%list.length];}
  function sizeGroup(selected,k){
    const bb=selected.map(bounds),x=Math.min(...bb.map(b=>b.x)),y=Math.min(...bb.map(b=>b.y)),r=Math.max(...bb.map(b=>b.x+b.width)),bot=Math.max(...bb.map(b=>b.y+b.height)),w=Math.max(1,r-x),h=Math.max(1,bot-y);
    const fac=Math.max(0.1,(Math.max(w,h)+k)/Math.max(w,h));const cx=(x+r)/2,cy=(y+bot)/2;
    return selected.map(e=>({...e,x:cx+(e.x-cx)*fac,y:cy+(e.y-cy)*fac,width:Math.max(1,e.width*fac),height:Math.max(1,e.height*fac),
      ...(e.points?{points:e.points.map(([px,py])=>[px*fac,py*fac])}:{}),...(e.type==='text'?{fontSize:Math.max(4,e.fontSize*fac)}:{})}));
  }
  function refreshLinks(els,changed){
    const original=new Map(els.map(e=>[e.id,e])),patches=new Map(changed.map(e=>[e.id,e])),all=new Map(els.map(e=>[e.id,patches.get(e.id)||e]));
    for(const e of els){
      if(e.type==='text'&&e.containerId&&patches.has(e.containerId)&&!patches.has(e.id)){
        const before=original.get(e.containerId),after=patches.get(e.containerId);
        if(before&&after){const [x,y]=center(before),[nx,ny]=center(after);patches.set(e.id,{...e,x:e.x+nx-x,y:e.y+ny-y});}}
      if(e.type!=='arrow'||patches.has(e.id)||!Array.isArray(e.points)||e.points.length!==2)continue;
      const a=all.get(e.startBinding?.elementId),b=all.get(e.endBinding?.elementId);
      if(!a||!b||(!patches.has(a.id)&&!patches.has(b.id)))continue;
      const {x,y,dx,dy}=connectorGeometry(a,b);
      patches.set(e.id,{...e,x,y,width:Math.abs(dx),height:Math.abs(dy),points:[[0,0],[dx,dy]]});
    }
    return [...patches.values()];
  }
  const fitSkipHelp={
    missing:'The selected item is no longer on this board.',unsupportedShape:'Select a rectangle, ellipse or diamond with a bound label.',
    unsupportedGeometry:'The shape’s dimensions cannot be fitted safely.',locked:'A selected shape, label or group is locked.',
    incompleteBinding:'A label or connector has an incomplete binding; its shape was left alone.',noBoundText:'The shape has no bound label. Double-click inside the shape to add one.',
    emptyText:'The bound label is empty.',missingOriginalText:'The original label text is unavailable; its existing line breaks were left alone.',
    lockedConnector:'A connected arrow or its label is locked. Unlock it before fitting the shape.',
    managedConnector:'Fit to text can’t safely update this organized connection. The shape was left unchanged.',
    complexConnector:'A connected arrow can’t be repositioned safely. The shape was left unchanged.',
    roundedTextEdge:'The label would cross a rounded corner. Center the label or use square corners, then try again.',
    textTooLong:'The text exceeds the fit limit. Try fewer or shorter labels.',unsupportedFont:'The label uses a font that cannot be measured safely.',
    fontLoading:'The label’s font has not loaded yet. Let it load, then try again.',
    fontUnavailable:'The label’s font isn’t available here. Choose an available font to fit the shape.',unsupportedMetrics:'The label could not be measured safely.',
    noTextMeasurer:'Font measurements are unavailable in this editor.'
  };
  function fitNotice({changed,skipped,unchanged,reasons}){
    const summary=changed?'Fitted '+changed+' shape'+(changed===1?'':'s')+'.':unchanged?'Already fits.':'';
    if(!skipped)return summary||'No bound label to fit.';
    const reason=Object.entries(reasons||{}).filter(([k,n])=>Object.hasOwn(fitSkipHelp,k)&&n>0).sort((a,b)=>b[1]-a[1])[0]?.[0];
    return [summary,skipped+' skipped.',reason?fitSkipHelp[reason]:!summary?'Use an unlocked rectangle, ellipse or diamond with a bound label.':''].filter(Boolean).join(' ');
  }
  const readActions=new Set(['focus.first','focus.next','focus.previous','focus.part','focus.forward','focus.back','focus.islandNext','focus.islandPrevious','focus.clear','focus.properties']);
  function run(id,p=pane(),insertOnArrow=false,tabContext=null){
    const r=byId.get(id);if(!r)return Promise.reject(Error('Unknown command.'));
    if(r.remappable===false){notice(r.limitation||'Use the displayed Chrome shortcut.');return Promise.resolve(false);}
    if(id!=='convert')closeType();
    cancelBranchHold(true,false);
    const s=state(p);
    if(!tabContext&&!tabRouteCommands.has(id))cancelFollow(s);
    finishMotion();held.clear();
    // A workspace command may open a palette and call run() itself. It must
    // not await that nested call while holding the serialized canvas queue.
    if(!base.some(e=>e.id===id))return Promise.resolve().then(()=>options.onAppCommand?.(id,{pane:p}));
    const epoch=s.boardEpoch||0,nav=s.nav||0;const task=busy.catch(()=>{}).then(async()=>{
      if(epoch!==(s.boardEpoch||0)||!followCurrent(s,tabContext))return false;activeRun={p,epoch,nav,tabContext};
      try{return await perform(r,p,insertOnArrow,tabContext);}catch(e){if(e instanceof ChangedDrawing)return false;throw e;}finally{activeRun=null;}});busy=task.catch(()=>{});return task;
  }
  async function perform(r,p,insertOnArrow,tabContext){
    const id=r.id;
    if(!base.some(x=>x.id===id))return options.onAppCommand?.(id,{pane:p});
    if(!ed())throw Error('The drawing editor is not ready.');
    if(r.native){
      if(id==='native.label'){const s=state(p),v=await readInitialView(p,activeRun);if(s.focus&&!s.marks.length&&!v.selectedElementIds?.[s.focus])await cmd(p,{type:'select',ids:[s.focus]});
        const node=s.focus&&!s.marks.length?s.focus:selection(v).length===1?selection(v)[0]:null;if(node)await cmd(p,{type:'prepareLabel',id:node});}
      if(id==='native.delete'&&(await cmd(p,{type:'deleteOwned'}))?.handled)return true;
      if(id==='native.escape'){const v=await readInitialView(p,activeRun);if(!v.editing&&!v.editingElementId)clearNavigation(p);}
      return nativeKey(p,r.native);
    }
    const s=state(p),v=await readInitialView(p,activeRun);if(v.editing||v.editingElementId)return false;
    if(v.viewModeEnabled&&!readActions.has(id)&&!id.startsWith('walk.')){notice('Leave view mode to edit the drawing.');return false;}
    if(scaling.has(id)&&profileState!=='ready'){notice(profileNotice());return false;}
    if(id==='scaleUp'||id==='scaleDown'){
      const ids=s.marks.length?[...s.marks]:s.focus?[s.focus]:selection(v);
      if(!ids.length){notice('Select a rectangle, diamond or ellipse, or its bound text.');return false;}
      const result=await cmd(p,{type:'scaleText',ids,direction:id==='scaleUp'?'up':'down',mode:'both',scalingPercent:settings.scalingPercent});
      if(!result||!Number.isInteger(result.changed))throw Error('The editor could not confirm the resize.');
      const changed=result.changed;
      if(changed&&s.focus){
        const target=(await sceneEls(p,true)).find(e=>e.id===s.focus);
        if(target){s.box=bounds(target);drawRing(p);}
      }
      const why=Object.entries(result.reasons||{}).sort((a,b)=>b[1]-a[1])[0]?.[0];
      const help={scaleLimit:'That would exceed the supported size range.',
        scaleTextClipped:'The label would not fit. Use Fit shape to text first.',
        unsupportedShape:'Use a rectangle, full ellipse or diamond. Sticky notes size their own text.'};
      const detail=help[why]||fitSkipHelp[why]||'';
      notice([(changed?'Resized '+changed+' shape'+(changed===1?'':'s')+'.':'No shapes resized.'),
        result.skipped?result.skipped+' skipped.':'',result.skipped?detail:''].filter(Boolean).join(' '));
      return changed>0;
    }
    if(id==='fitText'){
      if(profileState!=='ready'){notice(profileNotice());return false;}
      const ids=s.marks.length?[...s.marks]:s.focus?[s.focus]:selection(v);
      if(!ids.length){notice('Select a rectangle, ellipse or diamond with a bound label.');return false;}
      // Fit is one native history transaction. Never replace labels with new text,
      // change the native selection, or issue a second command to rewrap a label.
      const result=await cmd(p,{type:'fitText',ids,settings:{paddingEm:settings.fitPaddingEm,maxWidthEm:settings.fitMaxWidthEm,aspectRatio:settings.fitAspectRatio}});
      if(!result||!Number.isInteger(result.changed))throw Error('The editor could not confirm the text fit.');
      const {changed}=result;
      if(changed&&s.focus){
        // Only a visible keyboard focus ring needs fresh geometry after the fit.
        const target=(await sceneEls(p,true)).find(e=>e.id===s.focus);
        if(target){s.box=bounds(target);drawRing(p);}
      }
      notice(fitNotice(result));
      return changed>0;
    }
    if(fillCommands.has(id)||id==='pasteOutline'||id==='insertStep'){
      if(profileState!=='ready'){notice(profileNotice());return false;}
      let tool=id,prepared;
      if(fillCommands.has(id)){
        const selected=selection(v),targets=s.marks.length?[...s.marks]:s.focus?[s.focus]:null;
        if(!selected.length&&!targets)return false;
        const result=await cmd(p,{type:'cycleFill',selected,targets,extended:id===extendedFill,insertOnArrow});
        if(!Number.isInteger(result?.changed))throw Error('The editor could not confirm the fill change.');
        if(!result.step)return result.changed>0;
        tool='insertStep';prepared=result.step;
      }else prepared=await cmd(p,{type:'prepareCanvasTool',tool});
      const {token,canAttach}=prepared;
      if(!token)throw Error('The drawing tool is unavailable.');
      let result;
      try{
        result=await canvasToolDialog(tool,canAttach,(text,attach)=>cmd(p,{type:'applyCanvasTool',token,text,attach}));
      }finally{
        if(!result)try{await cmd(p,{type:'cancelCanvasTool',token});}catch{}
      }
      if(!result)return false;
      if(result.outline)options.onOutline?.(p,result.outline,tool);
      clearRing(p);s.marks=[];s.selectMode=false;
      if(p===pane())await ed().focus(p);
      notice(tool==='insertStep'?'Inserted one shape. Press Enter to edit its label.':
        'Added '+result.boxes+' shape'+(result.boxes===1?'':'s')+' and '+result.arrows+' arrow'+(result.arrows===1?'':'s')+'.');
      return true;
    }
    if(id==='optimizeConnections'){
      if(profileState!=='ready'){notice(profileNotice());return false;}
      // The adapter reads current native selection, not a cached keyboard ring.
      const r=await cmd(p,{type:'optimizeConnections'});
      if(!r||!Number.isInteger(r.changed)||!Number.isInteger(r.unchanged)||!Number.isInteger(r.skipped))
        throw Error('The editor could not confirm the connection update.');
      const summary=r.changed?'Optimized '+r.changed+' connection'+(r.changed===1?'':'s')+'.':
        r.reasons?.obstructed?'No clear shortcut. Leave more space for the arrows and labels.':
        r.skipped?'No connections could be optimized.':r.unchanged?'Connections are already optimized.':'No bound connections to optimize.';
      notice(summary+(r.skipped?' '+r.skipped+' left unchanged.':''));
      if(r.changed){s.memo=null;s.generation=(s.generation||0)+1;
        if(s.focus){const target=(await sceneEls(p,true)).find(e=>e.id===s.focus);if(target){s.box=bounds(target);drawRing(p);}}}
      return r.changed>0;
    }
    if(id==='organizeMap'){
      if(profileState!=='ready'){notice(profileNotice());return false;}
      // Selection scopes the command. An old navigation ring is not a native
      // selection and must not silently replace the promised whole-board scope.
      const ids=selection(v);
      notice('Organizing the mind map…');
      const prep=await cmd(p,{type:'prepareOrganize',ids,requireCurrentSelection:true,settings:{paddingEm:settings.fitPaddingEm,maxWidthEm:settings.fitMaxWidthEm,aspectRatio:settings.fitAspectRatio}});
      if(prep?.empty){notice(prep.message);return false;}
      if(!prep?.graph||typeof prep.token!=='string')throw Error('The editor could not prepare this map.');
      let finished=false;
      try{
        let graph=prep.graph,r;
        for(let i=0;i<4;i++){
        const layout=await W.chrome.runtime.sendMessage({type:'exr.organize.geometry.v1',graph});
        if(!layout?.ok){const msgs={'too-large':'This map exceeds the organizer limits.','no-clear-route':'No route cleared the surrounding items. Make room around the fixed items, then try again.','work-limit':'This map exceeded the layout search budget. Try one connected component at a time.','outside-scene':'The organized map would extend outside supported scene bounds.'};throw Error(msgs[layout?.reason]||'The map could not be organized safely. Nothing was changed.');}
        if(pane()!==p)throw Error('The active pane changed. No layout was applied.');
        r=await cmd(p,{type:'commitOrganize',token:prep.token,layout});
        if(!r?.retry)break;
        graph=r.graph;notice('Making more room for arrowheads…');
        }
        finished=!r?.retry;
        if(!r||!Number.isInteger(r.changed))throw Error('The editor could not confirm the map layout.');
        const detail=[r.pinned?r.pinned+' fixed.':'',r.unfitted?r.unfitted+' kept their existing box size.':'',...(r.warnings||[]).slice(0,1).map(w=>({'some-connectors-cross':'Some arrows still cross.','some-connectors-share-a-track':'Some arrows share part of a path.'}[w]||'Some routing constraints remain.'))].filter(Boolean).join(' ');
        const verb=r.changed?'Organized: '+r.moved+' moved, '+r.fit+' fitted, '+r.rerouted+' rerouted.':'Already organized.';
        notice([verb,detail].filter(Boolean).join(' '));
        if(r.changed){s.memo=null;s.generation=(s.generation||0)+1;}
        if(r.changed&&s.focus){const el=(await sceneEls(p,true)).find(e=>e.id===s.focus);if(el){s.box=bounds(el);drawRing(p);}}
        return !!r.changed;
      }finally{if(!finished)try{await ed().command(p,{type:'cancelOrganize',token:prep.token});}catch{}}
    }
    if(id==='focus.clear'){clearRing(p);return true;}
    if(id==='mark.mode'){s.selectMode=!s.selectMode;if(!s.selectMode){s.marks=[];}notice(s.selectMode?'Select mode on.':'Select mode off.');return true;}
    if(id==='mermaid')return nativeFeature('mermaid',p);
    if(id==='pen')return nativeFeature('pen',p);
    if(id==='components.manage')return manageComponent();
    if(id==='components.import')return importLibrary();
    const els=await sceneEls(p,id.startsWith('focus.')||id.startsWith('walk.')),by=new Map(els.map(x=>[x.id,x]));
    s.marks=s.marks.filter(x=>by.has(x));if(!by.has(s.focus)){s.focus=null;s.box=null;}
    if(!followCurrent(s,tabContext))return false;
    const focusId=tabContext&&(tabContext.nativeStart||s.focusTracksSelection)?null:s.focus;
    const current=by.get(focusId)||by.get(selection(v)[0]), targets=selectedTargets(els,s,v),all=drawingOrder(els);
    const [kind,arg]=id.split('.');
    if(kind==='create'||kind==='branch'||kind==='branchArrow'){
      if(profileState!=='ready'){notice(profileNotice());return false;}
      const anchor=bindable(current)?current:null,d=dirs[arg],branch=kind!=='create'&&!!anchor;
      if(kind==='branchArrow'&&!anchor){notice('Select the shape to connect from first.');return false;}
      const label=branch?by.get(anchor.boundElements?.find(ref=>ref.type==='text')?.id):null;
      const spec=branchShapeSpec(branch?anchor:null,label,settings),w=spec.width,h=spec.height;
      const vw=v.width||W.innerWidth||800,vh=v.height||W.innerHeight||600;
      let x=vw/(2*v.zoom)-(v.scrollX||0)-w/2,y=vh/(2*v.zoom)-(v.scrollY||0)-h/2;
      if(anchor){x=d[0]>0?anchor.x+anchor.width+70:d[0]<0?anchor.x-w-70:anchor.x+(anchor.width-w)/2;
        y=d[1]>0?anchor.y+anchor.height+70:d[1]<0?anchor.y-h-70:anchor.y+(anchor.height-h)/2;}
      // Keep a branch visible: do not stack a second sibling on top of the first.
      if(anchor){
        const occupied=()=>els.some(e=>!e.containerId&&e.type!=='arrow'&&x+w>e.x+2&&x<e.x+e.width-2&&y+h>e.y+2&&y<e.y+e.height-2);
        let attempts=0;while(occupied()){
          if(attempts++===60){notice('No free space next to this shape. Clear some room or choose another direction.');return false;}
          if(d[0])y+=h+36;else x+=w+36;
        }
      }
      const shape=branchShape(spec,x,y);
      let target=shape;
      if(branch){
        const arrow=arrowBetween(anchor,shape,v);arrow.strokeWidth=spec.arrowWidth;
        if(kind==='branchArrow')target=arrow;
        await cmd(p,{type:'createBranch',cameraToken:v.cameraToken??null,sceneGeneration:v.sceneGeneration,
          anchor:endpointStamp(anchor),shape,arrow,selectArrow:kind==='branchArrow'});
      }else await cmd(p,{type:'patch',elements:[shape],selectedIds:[shape.id]});
      s.marks=[];s.selectMode=false;return focus(p,target,{centered:settings.followNewShapes,tracksSelection:true});
    }
    if(id==='focus.first'){
      await cmd(p,{type:'focus'});const e=all.find(el=>visible(el,v))||all[0];return focus(p,e);
    }
    if(id==='focus.next'||id==='focus.previous'||id==='focus.part'){
      let list=all;if(id==='focus.part'&&current?.groupIds?.length){const g=current.groupIds.at(-1);list=els.filter(e=>e.groupIds?.includes(g)&&!e.containerId);}
      return focus(p,stepList(list,s.focus||current?.id,id==='focus.previous'?-1:1));
    }
    if(id==='focus.islandNext'||id==='focus.islandPrevious'){
      const i=islands(els);return focus(p,stepList(i.reps,i.ids.get(current?.id),id.endsWith('Previous')?-1:1));
    }
    if(id==='focus.forward'||id==='focus.back'){
      if(!current)return tabContext?false:focus(p,all[0]);const adj=adjacency(els),candidates=(adj.get(current.id)||[]).filter(x=>x.act===(id==='focus.forward'?'out':'in'));
      const n=candidates.find(x=>x.id!==s.previous)||candidates[0];
      return focus(p,by.get(n?.id),{select:!s.marks.length&&!v.viewModeEnabled,from:current.id,route:tabContext,focused:focusId});
    }
    if(kind==='walk'){if(!current)return focus(p,all.find(e=>visible(e,v))||all[0],{select:true});const n=directional(els,current,arg);return focus(p,n,{select:!s.marks.length});}
    if(id==='mark.toggle'){
      if(!current)return false;const i=s.marks.indexOf(current.id);if(i<0)s.marks.push(current.id);else s.marks.splice(i,1);
      // Clearing the final keyboard mark is deliberate; the standalone
      // keyboard ring is not an abandoned native selection.
      if(!s.marks.length){s.unmarking=true;s.focusTracksSelection=false;}
      try{await cmd(p,{type:'select',ids:[...s.marks]});}catch(err){s.unmarking=false;throw err;}
      return true;
    }
    if(id==='connect'){
      // Explicit Alt+M marks keep their original last-pair semantics. A native
      // click chain is proven inside its own editor, not inferred from z-order.
      if(!s.marks.length&&v.clickChain){
        const chosen=v.clickChain.ids.map(k=>by.get(k));
        if(chosen.some(e=>!bindable(e)||e.locked)){notice('Select unlocked shapes or standalone text, one at a time.');return false;}
        const nodes=chosen.map(endpointStamp);
        const arrows=chosen.slice(1).map((e,i)=>arrowBetween(chosen[i],e,v));
        const result=await cmd(p,{type:'connectSelection',serial:v.clickChain.serial,nodes,arrows});
        if(!Number.isInteger(result?.created))throw Error('The editor could not confirm the connections.');
        notice(result.created?`Added ${result.created} arrow${result.created===1?'':'s'}.`:'These shapes are already connected in that order.');return true;
      }
      const pair=(s.marks.length>=2?s.marks.slice(-2):[s.previous,current?.id]).map(x=>by.get(x));
      if((!s.marks.length&&selection(v).length>1)||pair.some(x=>!bindable(x))||pair[0].id===pair[1].id){
        notice('Click the first shape, then Shift-click the others in order, or mark two with '+display(byId.get('mark.toggle').binding)+'.');return false;}
      const a=arrowBetween(...pair,v),nodes=pair.map(endpointStamp);
      const result=await cmd(p,{type:'connectMarks',cameraToken:v.cameraToken??null,nodes,arrows:[a]});
      if(!Number.isInteger(result?.created))throw Error('The editor could not confirm the connection.');
      if(!result.created){notice('These shapes are already connected in that order.');return true;}
      s.marks=[];return focus(p,a,{tracksSelection:true});
    }
    if(id==='focus.properties'){
      if(current&&!s.marks.length)await cmd(p,{type:'select',ids:[current.id]});await cmd(p,{type:'properties'});return true;
    }
    if(kind==='components'){return arg==='add'?saveComponent(p,els,selection(v).length?selection(v):targets.map(e=>e.id)):pickComponent(p,v);}
    if(directionIds.has(id)){
      const item=directionIds.get(id),delta=(item.mode==='coarse'?settings.coarseStep:item.mode==='fine'?settings.fineStep:settings.step),[x,y]=dirs[item.dir],ids=targets.map(e=>e.id);
      if(!ids.length)return false;await cmd(p,{type:'translate',ids,dx:0,dy:0,phase:'start'});await cmd(p,{type:'translate',ids,dx:x*delta,dy:y*delta,phase:'move'});await cmd(p,{type:'translate',ids,dx:0,dy:0,phase:'end'});return true;
    }
    if(!targets.length)return false;
    let patches=[];
    if(id==='remove'){
      // Resolve children, labels and backlinks against the live native drawing.
      await cmd(p,{type:'remove',targets:targets.map(e=>[e.id,e.version,e.versionNonce])});
      s.marks=[];clearRing(p);return true;
    }else if(id==='grow'||id==='shrink'){
      patches=refreshLinks(els,sizeGroup(targets,id==='grow'?settings.resizeStep:-settings.resizeStep));
    }else if(id==='convert'){
      if(!current||!['rectangle','text','ellipse','diamond','line','arrow'].includes(current.type)||current.containerId)return false;
      if(['rectangle','text','ellipse','diamond'].includes(current.type)){
        const result=await cmd(p,{type:'cycleNode',id:current.id,version:current.version,nonce:current.versionNonce,
          fontSize:settings.defaultFontSize,fontFamily:settings.defaultFontFamily});
        if(!result?.id)return false;
        if(await focus(p,result,{ensure:false,tracksSelection:true})){showType(result,v);return true;}return false;
      }else if(['arrow','line'].includes(current.type)){
        if(current.elbowed)patches=[{...current,elbowed:false,roundness:null,fixedSegments:null}];
        else if(!current.roundness)patches=[{...current,roundness:{type:2},elbowed:false}];
        else if(current.type==='arrow'){const [first,last]=[current.points[0],current.points.at(-1)];patches=[{...current,roundness:null,elbowed:true,points:[first,[(first[0]+last[0])/2,first[1]],[(first[0]+last[0])/2,last[1]],last],fixedSegments:null}];}
        else patches=[{...current,roundness:null}];
      }else return false;
    }else if(kind==='style'){
      const textStyle=['fontSize','fontFamily','textAlign'].includes(arg);
      const ts=new Set(targets.map(e=>e.id)),affected=textStyle?els.filter(e=>e.type==='text'&&(ts.has(e.id)||ts.has(e.containerId))&&!e.locked):targets;
      patches=affected.map(e=>{const val=nextVal(styles[arg],e[arg]);const out={...e,[arg]:val};
        if(arg==='fontSize'&&e.fontSize){const k=val/e.fontSize;out.height=e.height*k;if(!e.containerId)out.width=e.width*k;}
        return out;});
    }else if(id==='ink'){
      // Preserve handwritten content unless its stroke is plainly closed.
      for(const e of targets.filter(x=>x.type==='freedraw'&&x.points?.length>=6)){const b=bounds(e),start=e.points[0],end=e.points.at(-1),scale=Math.max(b.width,b.height);if(scale<5||Math.hypot(end[0]-start[0],end[1]-start[1])>scale*.24)continue;
        const [cx,cy]=center(e);let radial=0,square=0;
        for(const [xx,yy] of e.points){const dx=(e.x+xx-cx)/Math.max(1,b.width/2),dy=(e.y+yy-cy)/Math.max(1,b.height/2);radial+=Math.abs(Math.hypot(dx,dy)-1);square+=Math.abs(Math.max(Math.abs(dx),Math.abs(dy))-1);}
        const shaped={...e,type:radial<square?'ellipse':'rectangle',x:b.x,y:b.y,width:b.width,height:b.height,roundness:null};delete shaped.points;delete shaped.pressures;delete shaped.lastCommittedPoint;delete shaped.simulatePressure;patches.push(shaped);}
      if(!patches.length){notice('Select a closed freehand loop to convert.');return false;}
    }
    if(!patches.length)return false;
    await cmd(p,{type:id==='grow'||id==='shrink'?'legacyScale':'patch',elements:patches});if(id==='convert')showType(patches[0],v);
    const changed=patches.find(e=>e.id===s.focus);if(changed){s.box=bounds(changed);drawRing(p);}return true;
  }
  function nativeTarget(){return doc()?.querySelector('.excalidraw, [data-exr-editor]');}
  async function nativeKey(p,ch){
    await cmd(p,{type:'focus'});const t=nativeTarget();if(!t)return false;
    const parts=norm(ch).split('+'),key=parts.pop(),lower=key.length===1?key.toLowerCase():key;
    const punc={',':'Comma','.':'Period','/':'Slash',';':'Semicolon',"'":'Quote','-':'Minus','=':'Equal','[':'BracketLeft',']':'BracketRight','\\':'Backslash','`':'Backquote'};
    const code=/^[A-Z]$/.test(key)?'Key'+key:/^\d$/.test(key)?'Digit'+key:(punc[key]||key);
    for(const type of ['keydown','keyup']){
      const shifted={'1':'!','2':'@','3':'#','4':'$','5':'%','6':'^','7':'&','8':'*','9':'(','0':')',',':'<','.':'>','/':'?',';':':',"'":'"','-':'_','=':'+','[':'{',']':'}','\\':'|','`':'~'};
      const event=new KeyboardEvent(type,{key:parts.includes('Shift')&&lower.length===1?(shifted[lower]||lower.toUpperCase()):lower,code,bubbles:true,cancelable:true,composed:true,
        altKey:parts.includes('Alt'),shiftKey:parts.includes('Shift'),metaKey:parts.includes('Meta')||(isMac()&&parts.includes('Mod')),ctrlKey:parts.includes('Ctrl')||(!isMac()&&parts.includes('Mod'))});
      triggers.add(event);t.dispatchEvent(event);
    }return true;
  }
  async function nativeFeature(f,p){
    const host=nativeTarget();if(!host)return false;
    let nodes=[...host.querySelectorAll('button,[role="button"],[role="menuitem"]')];
    const matches=(n,re)=>re.test([n.textContent,n.title,n.getAttribute('aria-label'),n.dataset?.testid].join(' '));
    let hit=nodes.find(n=>matches(n,f==='mermaid'?/\bmermaid\b/i:/\bpen mode\b/i));
    if(!hit){
      const menu=nodes.find(n=>matches(n,/extra tools|more tools|more shapes/i));
      if(menu){menu.click();await new Promise(resolve=>rafFn(resolve));nodes=[...doc().querySelectorAll('button,[role="button"],[role="menuitem"]')];hit=nodes.find(n=>matches(n,f==='mermaid'?/\bmermaid\b/i:/\bpen mode\b/i));}
    }
    if(hit){hit.click();return true;}
    if(f==='pen'){
      try{await cmd(p,{type:'penMode'});return true;}catch{/* Only expose a feature the installed host provides. */}
    }
    notice(f==='mermaid'?'Mermaid insertion is unavailable in this editor build.':'Pen mode is unavailable on this device.');return false;
  }
  function closeDialog(){const old=overlay;if(old){overlay=null;old.host.remove();old.resolve(null);old.before?.focus?.({preventScroll:true});}}
  // Native modal in the invoking pane. Clipboard operations stay inside the
  // form control. No readText(), clipboard permission or synthetic paste.
  function canvasToolDialog(tool,canAttach,commit){
    closeDialog();
    return new Promise(resolve=>{
      const d=doc(),before=d.activeElement,outline=tool==='pasteOutline';
      const el=(tag,text)=>{const n=d.createElement(tag);if(text)n.textContent=text;return n;};
      const host=el('div');host.setAttribute('data-exr-key-dialog','');
      const shadow=host.attachShadow({mode:'closed'}),dialog=el('dialog'),style=el('style');
      const title=outline?'Paste outline as mind map':'Insert shape into arrow';
      const dark=!!d.querySelector('.theme--dark,.excalidraw.theme--dark,[data-theme="dark"]');
      style.textContent=`
        dialog{box-sizing:border-box;width:min(448px,calc(100vw - 28px));max-height:calc(100vh - 32px);
          overflow:auto;margin:auto;padding:20px;border-radius:16px;border:1px solid #8885;
          color-scheme:${dark?'dark':'light'};color:${dark?'#f5f5f7':'#202029'};background:${dark?'#24242c':'white'};
          box-shadow:0 16px 52px #1010182b;font:14px/1.45 system-ui;text-align:left}
        dialog::backdrop{background:#14141c66}
        h2{margin:0 0 12px;font-size:17px;font-weight:650}p{margin:0 0 12px;color:inherit;font-size:13px}
        input,textarea,button{font:inherit;color:inherit}
        input[type=text],textarea{display:block;width:100%;padding:10px 12px;box-sizing:border-box;border:1px solid #8888;border-radius:8px;background:#7771}
        textarea{resize:vertical;min-height:84px;height:min(31vh,205px);tab-size:2;white-space:pre;overflow:auto;font-family:ui-monospace,monospace}
        label{display:flex;align-items:center;gap:6px;margin-top:12px}input[type=checkbox]{accent-color:var(--exr-ui-accent,#625ccd)}
        :focus-visible{outline:2px solid var(--exr-ui-accent,#625ccd);outline-offset:2px}
        footer{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:flex-end;margin-top:16px}
        small{margin-right:auto;opacity:.78}button{cursor:pointer;background:#7772;font-weight:550;border:0;border-radius:8px;padding:8px 12px}
        button:last-child{background:var(--exr-ui-accent,#514abb);color:var(--exr-ui-onbrand,white)}
        button:disabled{cursor:progress;opacity:.55}[role=alert]:not(:empty){margin-top:12px;color:${dark?'#ffaaa4':'#a12b24'}}
        @media(forced-colors:active){button,input,textarea{border:1px solid ButtonText}}
      `;
      const input=el(outline?'textarea':'input'),submit=el('button',outline?'Create map':'Insert shape'),cancelBtn=el('button','Cancel');
      const footer=el('footer'),err=el('div'),attach=el('input'),hint=el('p',outline?
        'One point per line. Indent children with spaces or tabs. Bullets and numbers are optional.':
        'Name the step between the two connected shapes.');
      dialog.setAttribute('aria-label',title);err.setAttribute('role','alert');
      input.setAttribute('aria-label',outline?'Outline':'Step label');input.spellcheck=false;input.autocomplete='off';
      if(outline)input.placeholder='- Main idea\n  - First branch\n    - Detail\n  - Second branch';
      else{input.type='text';input.value='Step';}
      dialog.append(el('h2',title),hint,input);
      if(outline&&canAttach){
        const label=el('label');attach.type='checkbox';attach.checked=true;
        label.append(attach,'Attach to the selected heading');dialog.append(label);
      }
      if(outline)footer.append(el('small',isMac()?'⌘ Enter':'Ctrl + Enter'));
      footer.append(cancelBtn,submit);dialog.append(err,footer);
      shadow.append(style,dialog);d.body.append(host);overlay={host,resolve,before};
      let pending=false,rejected=false;
      function end(result){
        if(overlay?.host!==host)return;
        overlay=null;dialog.close();host.remove();before?.focus?.({preventScroll:true});resolve(result);
      }
      async function apply(){
        if(pending||rejected)return;
        pending=true;err.textContent='';submit.disabled=cancelBtn.disabled=attach.disabled=input.readOnly=true;
        try{
          if(input.value.length>(outline?12000:120))throw Error(outline?'Use at most 12,000 characters.':'Use at most 120 characters.');
          end(await commit(input.value,outline&&canAttach&&attach.checked));
        }catch(error){
          pending=false;submit.disabled=cancelBtn.disabled=attach.disabled=input.readOnly=false;
          err.textContent=error.message||'Could not add the shapes.';input.focus();
        }
      }
      submit.onclick=e=>{if(e.isTrusted)void apply();};
      cancelBtn.onclick=e=>{if(e.isTrusted&&!pending)end(null);};
      dialog.addEventListener('cancel',e=>{e.preventDefault();if(!pending)end(null);});
      // Read only the text the user explicitly pasted into this field. In
      // particular, never let a single-line control silently flatten a list
      // or accept an oversized prefix as a complete map.
      const limit=outline?12000:120;
      const fits=text=>input.value.length-input.selectionEnd+input.selectionStart+text.length<=limit;
      input.addEventListener('paste',e=>{
        const text=e.clipboardData?.getData('text/plain');
        if(!e.isTrusted||!text||!fits(text)||!outline&&/[\r\n\t\u2028\u2029]/u.test(text)){
          e.preventDefault();rejected=true;err.textContent=outline?'Paste plain text up to 12,000 characters.':'Paste one plain-text line up to 120 characters.';
        }
      });
      input.addEventListener('beforeinput',e=>{
        if(e.data&&!e.isComposing&&!fits(e.data)){e.preventDefault();rejected=true;err.textContent='Use at most '+limit+' characters.';}
      });
      input.addEventListener('input',()=>{rejected=false;err.textContent='';});
      for(const name of ['dragover','drop'])shadow.addEventListener(name,e=>{e.preventDefault();e.stopPropagation();});
      for(const name of ['copy','cut','paste','beforeinput','input','keyup'])shadow.addEventListener(name,e=>e.stopPropagation());
      shadow.addEventListener('keydown',e=>{
        e.stopPropagation();
        if(!e.isTrusted||e.isComposing||e.keyCode===229)return;
        if(e.key==='Escape'){e.preventDefault();if(!pending)end(null);}
        else if(e.key==='Enter'&&e.target===input&&(!outline||e.metaKey||e.ctrlKey)){
          e.preventDefault();if(!e.repeat)void apply();
        }
      });
      dialog.showModal();input.focus();if(!outline)input.select();
    });
  }
  function dialog({title,placeholder,save,items=[],initial='',hint='',acceptFiles=false,choices=false}){
    closeDialog();return new Promise(resolve=>{
      const d=doc();if(!d?.body){resolve(null);return;}
      const before=d.activeElement,host=d.createElement('div');host.setAttribute('data-exr-key-dialog','');
      const shadow=host.attachShadow({mode:'closed'}),style=d.createElement('style');
      const dark=doc().querySelector('.theme--dark,.excalidraw.theme--dark,[data-theme="dark"]');
      style.textContent=':host{position:fixed;inset:0;display:grid;place-items:center;z-index:2147483638;background:#15151a66;font:14px/1.45 system-ui;color:'+(dark?'#f1f0f5':'#1b1b1f')+'}section{box-sizing:border-box;width:min(420px,calc(100vw - 32px));max-height:min(70vh,600px);padding:18px;border:1px solid '+(dark?'#43434a':'#d7d7df')+';border-radius:14px;background:'+(dark?'#25252b':'#fff')+';box-shadow:0 12px 40px #0003}h2{font-size:16px;margin:0 0 12px}input,button{font:inherit;color:inherit}input{box-sizing:border-box;width:100%;background:transparent;border:1px solid #9998;padding:8px;border-radius:7px}ul{max-height:36vh;overflow:auto;padding:0;list-style:none}li button{width:100%;text-align:left;background:none;border:none;border-radius:6px;padding:7px}li button[aria-selected=true],button:focus-visible,input:focus-visible{outline:2px solid var(--exr-ui-accent,#8580e8)}footer{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}footer button{border:0;border-radius:7px;padding:6px 12px;background:#7772}footer button:last-child:not(:first-child){background:var(--exr-ui-accent,#625ccd);color:var(--exr-ui-onbrand,white)}';
      const el=(tag,t)=>{const x=d.createElement(tag);if(t)x.textContent=t;return x;};
      const section=el('section');section.setAttribute('role','dialog');section.setAttribute('aria-modal','true');section.setAttribute('aria-label',title);
      const h=el('h2',title),input=el('input'),ul=el('ul'),footer=el('footer'),cancelBtn=el('button','Cancel');input.type='text';input.placeholder=placeholder;input.setAttribute('aria-label',placeholder);
      const use=save?el('button','Save'):null;let cursor=0,matches=[];
      if(initial){input.value=initial;input.select();}
      if(acceptFiles){input.type='file';input.accept='.excalidrawlib,application/json';input.addEventListener('change',e=>{if(e.isTrusted&&input.files?.[0])finish(input.files[0]);});}
      if(choices)input.hidden=true;
      function finish(value){if(!overlay||overlay.host!==host)return;overlay=null;host.remove();before?.focus?.({preventScroll:true});resolve(value);}
      function render(){ul.replaceChildren();matches=items.filter(x=>x.name.toLocaleLowerCase().includes(input.value.trim().toLocaleLowerCase()));cursor=Math.max(0,Math.min(cursor,matches.length-1));if(save||acceptFiles)return;
        for(const [i,item] of matches.entries()){const li=el('li'),b=el('button',item.name);b.type='button';b.setAttribute('aria-selected',String(i===cursor));b.addEventListener('click',e=>{if(e.isTrusted)finish(item);});li.append(b);ul.append(li);}
        if(!matches.length)ul.append(el('li',items.length?'No matching components.':'No saved components.'));}
      cancelBtn.onclick=e=>{if(e.isTrusted)finish(null);};if(use){use.onclick=e=>{if(e.isTrusted&&input.value.trim())finish(input.value.trim().slice(0,100));};footer.append(cancelBtn,use);}else footer.append(cancelBtn);
      section.append(h);if(hint)section.append(el('p',hint));section.append(input);if(!save&&!acceptFiles)section.append(ul);section.append(footer);shadow.append(style,section);d.body.append(host);overlay={host,resolve,before};
      input.oninput=()=>{cursor=0;render();};render();
      shadow.addEventListener('keydown',e=>{
        e.stopPropagation();if(!e.isTrusted)return;
        if(e.key==='Escape'){e.preventDefault();finish(null);return;}
        if(e.key==='Tab'){const fs=[...(!choices?[input]:[]),...shadow.querySelectorAll('button')],i=fs.indexOf(shadow.activeElement);if(e.shiftKey&&i===0){e.preventDefault();fs.at(-1)?.focus();}else if(!e.shiftKey&&i===fs.length-1){e.preventDefault();fs[0].focus();}return;}
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){if(!save&&!acceptFiles){e.preventDefault();cursor+=e.key==='ArrowDown'?1:-1;render();ul.children[cursor]?.scrollIntoView({block:'nearest'});}return;}
        if(e.key==='Enter'&&shadow.activeElement===input&&!acceptFiles){e.preventDefault();if(save){if(input.value.trim())finish(input.value.trim().slice(0,100));}else if(matches[cursor])finish(matches[cursor]);}
      });host.addEventListener('pointerdown',e=>{
        if(!e.isTrusted)return;
        // Closed ShadowRoots retarget every interior pointer to the host. Only
        // a real click outside the dialog bounds should dismiss as a backdrop.
        const box=section.getBoundingClientRect();
        if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)finish(null);
      });(choices?ul.querySelector('button')||cancelBtn:input).focus();if(initial&&!acceptFiles)input.select();
    });
  }
  async function libraryRows(){
    const st=store();if(!st)return [];
    const keys=st.getKeys?await st.getKeys():null;
    const data=keys?await st.get([COMPONENTS,...keys.filter(k=>k.startsWith(ITEM))]):await st.get(null);
    const by=new Map((Array.isArray(data?.[COMPONENTS])?data[COMPONENTS]:[]).filter(r=>r&&r.id&&r.name).map(r=>[r.id,r]));
    for(const [key,value] of Object.entries(data||{})){
      if(!key.startsWith(ITEM))continue;const id=key.slice(ITEM.length);
      if(value===null)by.delete(id);else if(value?.id===id)by.set(id,value);
    }return [...by.values()].sort((a,b)=>a.name.localeCompare(b.name));
  }
  const componentsList=libraryRows;
  const sameName=(a,b)=>a.toLocaleLowerCase()===b.toLocaleLowerCase();
  async function writeComponents(entries){
    if(!store())throw Error('Browser storage is unavailable.');
    try{await store().set(entries);}catch{throw Error('Not enough local extension storage. No components were changed.');}
  }
  const serializedComponents=fn=>W.navigator?.locks?W.navigator.locks.request('exr-components',fn):fn();
  async function manageComponent(){
    const picked=await dialog({title:'Manage components',placeholder:'Find a component',items:await componentsList()});if(!picked)return false;
    const action=await dialog({title:picked.name,placeholder:'Choose an action',choices:true,items:[{name:'Rename component',id:'rename'},{name:'Remove component',id:'remove'}]});if(!action)return false;
    const newName=action.id==='rename'?await dialog({title:'Rename component',placeholder:'Component name',save:true,initial:picked.name}):'';
    if(action.id==='rename'&&!newName)return false;
    if(action.id==='remove'&&!await dialog({title:'Remove component?',placeholder:'Confirm removal',choices:true,hint:'This removes the saved component. Copies already placed on boards will stay.',items:[{name:'Remove “'+picked.name+'”',id:'confirm'}]}))return false;
    const done=await serializedComponents(async()=>{
      const rows=await componentsList(),active=rows.find(x=>x.id===picked.id);
      if(!active||active.name!==picked.name){notice('The saved component changed in another tab. Open the manager again.');return false;}
      if(action.id==='rename'&&rows.some(x=>x.id!==active.id&&sameName(x.name,newName))){notice('A component already has that name.');return false;}
      // One key per component prevents unrelated concurrent edits from replacing each other.
      // Legacy array records are hidden by a tombstone; new records can be removed outright.
      const key=ITEM+active.id;
      if(action.id==='remove'){
        const old=await store()?.get(COMPONENTS);
        if(old?.[COMPONENTS]?.some(e=>e?.id===active.id))await writeComponents({[key]:null});
        else await store().remove(key);
      }else await writeComponents({[key]:{...active,name:newName}});
      return true;
    });
    if(done)notice(action.id==='rename'?'Component renamed.':'Component removed.');return done;
  }
  const record=(o)=>o&&typeof o==='object'&&!Array.isArray(o);
  const libTypes=new Set(['rectangle','diamond','ellipse','arrow','line','freedraw','text','frame','stickynote']);
  const libFields=['id','type','x','y','width','height','angle','strokeColor','backgroundColor','fillStyle','strokeWidth','strokeStyle','roughness',
    'opacity','roundness','groupIds','frameId','index','seed','version','versionNonce','boundElements','isDeleted','updated','locked','points',
    'startBinding','endBinding','startArrowhead','endArrowhead','lastCommittedPoint','elbowed','fixedSegments','startIsSpecial','endIsSpecial',
    'containerId','text','originalText','fontSize','fontFamily','textAlign','verticalAlign','lineHeight','autoResize','pressures','simulatePressure','name','label'];
  function parseLibrary(s){
    if(!record(s)||s.type!=='excalidrawlib'||![1,2].includes(s.version))throw Error('Choose a standard Excalidraw library file.');
    const raw=s.version===1?(s.library||s.libraryItems):s.libraryItems;
    if(!Array.isArray(raw)||!raw.length||raw.length>200)throw Error('That library has no components or exceeds the 200-item limit.');
    const recognized=[],unsupported=[];
    const validId=id=>typeof id==='string'&&id.length>0&&id.length<=512&&!['__proto__','constructor','prototype'].includes(id);
    for(let i=0;i<raw.length;i++){
      const entry=raw[i], name=typeof entry?.name==='string'&&entry.name.trim()?entry.name.trim().slice(0,100):'Component '+(i+1);
      const es=Array.isArray(entry)?entry:entry?.elements;const ids=new Set();
      if(!Array.isArray(es)||!es.length||es.length>500||es.some(e=>{
        if(!record(e)||!validId(e.id)||ids.has(e.id)||!libTypes.has(e.type)||![e.x,e.y,e.width,e.height].every(Number.isFinite))return true;
        ids.add(e.id);return ['arrow','line','freedraw'].includes(e.type)&&(!Array.isArray(e.points)||e.points.length>25000||e.points.some(p=>!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])));
      })){unsupported.push(name);continue;}
      const elements=es.filter(e=>!e.isDeleted).map(e=>{
        const clean=Object.fromEntries(libFields.filter(k=>Object.hasOwn(e,k)).map(k=>[k,e[k]]));
        const groups=Array.isArray(e.groupIds)?e.groupIds.filter(validId):[],bound=Array.isArray(e.boundElements)?e.boundElements.filter(b=>record(b)&&validId(b.id)&&['arrow','text'].includes(b.type)).map(b=>({id:b.id,type:b.type})):[];
        function binding(b){if(!record(b)||!validId(b.elementId))return null;
          const f=b.fixedPoint;if(Array.isArray(f)&&f.length===2&&f.every(Number.isFinite))return {elementId:b.elementId,fixedPoint:[f[0],f[1]],mode:['orbit','inside','skip'].includes(b.mode)?b.mode:'orbit'};
          return {elementId:b.elementId,focus:finite(b.focus,0),gap:finite(b.gap,4),fixedPoint:null};}
        const props={...make(e.type,e.x,e.y,e.width,e.height),...clean,groupIds:groups,boundElements:bound,link:null};
        if(e.type==='arrow'||e.type==='line'){props.startBinding=binding(e.startBinding);props.endBinding=binding(e.endBinding);}
        return props;
      });if(elements.length)recognized.push({id:uid(),name,elements,files:{}});else unsupported.push(name);
    }
    if(!recognized.length)throw Error('No supported drawing components were found. External embeds and component images are not imported.');
    return {recognized,unsupported};
  }
  async function importLibrary(){
    const f=await dialog({title:'Import component library',placeholder:'Choose an Excalidraw library file',hint:'Choose a local .excalidrawlib file. This won’t change the current board.',acceptFiles:true});
    if(!f)return false;if(f.size>5*1024*1024)throw Error('Select an Excalidraw library under 5 MB.');
    let value;try{value=JSON.parse(await f.text());}catch{throw Error('That file is not a readable Excalidraw library.');}
    const {recognized,unsupported}=parseLibrary(value);
    const count=await serializedComponents(async()=>{
      const names=new Set((await componentsList()).map(row=>row.name.toLocaleLowerCase())),writes={};
      for(const row of recognized){const base=row.name;let suffix=2;
        while(names.has(row.name.toLocaleLowerCase()))row.name=base.slice(0,90)+' ('+(suffix++)+')';
        names.add(row.name.toLocaleLowerCase());writes[ITEM+row.id]=row;}
      await writeComponents(writes);return recognized.length;
    });
    notice('Imported '+count+' component'+(count===1?'':'s')+(unsupported.length?' and skipped '+unsupported.length+' unsupported item'+(unsupported.length===1?'':'s')+'.':'.'));
    return true;
  }
  async function saveComponent(p,els,ids){
    const selected=new Set(ids);if(!ids.length){notice('Select something on the canvas first.');return false;}
    let progress=true;while(progress){progress=false;for(const e of els)if(!selected.has(e.id)&&(selected.has(e.containerId)||selected.has(e.frameId))){selected.add(e.id);progress=true;}}
    const picks=els.filter(e=>selected.has(e.id));if(!picks.length)return false;
    const name=await dialog({title:'Save component',placeholder:'Component name',save:true});if(!name)return false;
    const imageIds=new Set(picks.filter(e=>e.type==='image'&&e.fileId).map(e=>e.fileId));
    const scene=imageIds.size?await ed().getScene(p):null,files={};for(const id of imageIds){if(!scene?.files?.[id])throw Error('Image is still loading; component not saved.');files[id]=scene.files[id];}
    const add=async()=>{const list=await componentsList();if(list.some(x=>sameName(x.name,name))){notice('A component already has that name.');return false;}
      const row={id:uid(),name,elements:clone(picks),files:clone(files)};await writeComponents({[ITEM+row.id]:row});return true;};
    const ok=await serializedComponents(add);if(ok)notice('Saved “'+name+'”.');return ok;
  }
  async function pickComponent(p,v) {
    const component=await dialog({title:'Insert component',placeholder:'Find a component',items:await componentsList()});if(!component)return false;
    const list=component.elements,ids=new Map(list.map(e=>[e.id,uid()])),groups=new Map(),bb=list.map(bounds);
    const loX=Math.min(...bb.map(b=>b.x)),loY=Math.min(...bb.map(b=>b.y)),hiX=Math.max(...bb.map(b=>b.x+b.width)),hiY=Math.max(...bb.map(b=>b.y+b.height));
    const dx=(v.width||W.innerWidth||800)/(2*v.zoom)-(v.scrollX||0)-(loX+hiX)/2,dy=(v.height||W.innerHeight||600)/(2*v.zoom)-(v.scrollY||0)-(loY+hiY)/2;
    const ref=b=>b&&ids.has(b.elementId)?{...b,elementId:ids.get(b.elementId)}:null;
    const copies=list.map(e=>({...clone(e),id:ids.get(e.id),x:e.x+dx,y:e.y+dy,index:null,seed:nonce(),version:1,versionNonce:nonce(),updated:Date.now(),
      groupIds:(e.groupIds||[]).map(g=>{if(!groups.has(g))groups.set(g,uid());return groups.get(g);}),frameId:ids.get(e.frameId)||null,
      boundElements:(e.boundElements||[]).filter(b=>ids.has(b.id)).map(b=>({...b,id:ids.get(b.id)})),
      ...(Object.hasOwn(e,'containerId')?{containerId:ids.get(e.containerId)||null}:{}),
      ...(Object.hasOwn(e,'startBinding')?{startBinding:ref(e.startBinding),endBinding:ref(e.endBinding)}:{})}));
    const selectedIds=copies.filter(e=>!e.containerId).map(e=>e.id);
    await cmd(p,{type:'patch',elements:copies,files:component.files||{},selectedIds});
    return focus(p,copies.find(e=>!e.containerId),{tracksSelection:true});
  }
  reindex();
  const API=Object.freeze({init,destroy,commands:()=>records.map(({id,label,category,binding,secondaryBinding,defaultBinding,defaultSecondaryBinding,remappable,limitation})=>({id,label,category,binding,secondaryBinding,bindings:[binding,secondaryBinding],defaultBinding,defaultSecondaryBinding,remappable:remappable!==false,limitation:limitation||''})),bind,reset,configure,profileState:()=>profileState,flushProfile:()=>persistence,profileKey:KEY,exportProfile,readProfile,validateProfile,
    prefs:()=>({...settings}),lensLimits,scalingPercentLimits,shapeTextLineHeight,chord,display,run,clearFocus:(p=pane())=>{const s=state(p);resetBoard(p,s);s.loadedScene=undefined;},
    defaults:()=>({...defaults}),flush:()=>Promise.all([busy,persistence]),
    search:(q='')=>records.filter(r=>(r.label+' '+r.category+' '+r.binding+' '+r.secondaryBinding).toLowerCase().includes(q.toLowerCase())).map(r=>r.id)});
  W.RevKeyboard=API;
})();
