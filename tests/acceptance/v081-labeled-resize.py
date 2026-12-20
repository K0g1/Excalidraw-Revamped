#!/usr/bin/env python3
"""Independent installed-browser regression: proportional/explicit Fit and native after-edit Fit with saved labelled edges.
Use --baseline --version 0.8.0 on the official old ZIP. A baseline can be REPRODUCED,
NOT_REPRODUCED or BLOCKED; never count a setup failure as a reproduction or a passing fix.
Same CLI as v081-gestures.py; --hosted uses the real deployed Excalidraw website.
Only synthetic drawings. No product resize function is called or monkeypatched.
"""
import importlib.util,json,math,sys,time,traceback
from pathlib import Path
from urllib.parse import urlsplit
from live import is_split_frame, TrustedFrameCanvasPointer
HERE=Path(__file__).resolve().parent
sp=importlib.util.spec_from_file_location('independent_resize_support',HERE/'v081-gestures.py');h=importlib.util.module_from_spec(sp);sys.modules[sp.name]=h;sp.loader.exec_module(h)
w,N=h.w,h.N; h.TESTS.clear()
BASE=['resize-manual-source','resize-manual-target']
CUSTOM=['resize-manual-custom-150-source','resize-manual-custom-150-target']
FIT=['fit-manual-source','fit-manual-target']
MANAGED=['fit-optimized-source','fit-optimized-target']
STOCK_AFTER='fit-after-edit-click-shrink-target'
AFTER={
    'fit-after-edit-escape-grow-source': ('source','Escape',True,'after','main'),
    STOCK_AFTER: ('target','click-away',False,'after','main'),
    'fit-after-edit-off-control-source': ('source','Escape',False,'off','main'),
    'fit-after-edit-managed-escape-source': ('source','Escape',False,'after','managed'),
    'fit-after-edit-split-enter-target': ('target','Mod+Enter',False,'after','split'),
    'fit-during-edit-grow-source': ('source','Escape',True,'live','main'),
    'fit-during-edit-managed-shrink-target': ('target','Mod+Enter',False,'live','managed'),
}
IDS=BASE+CUSTOM+FIT+MANAGED+list(AFTER)
FIT_KEY='Alt+Shift+E'
OLD_SKIP='1 skipped. A connected arrow is locked, bent, rotated or labeled. Its layout was left alone.'
class ProductFailure(AssertionError):pass
DARK='#183754'; WIRE='#0b7753'; PIGMENT='#aa176f'; BOX='#f6cf83'; END='#a9dce6'
def fixture(case=None):
    es=[]
    for i,(name,cy) in enumerate([('plain',270),('caption',540)]):
        a=h.shape(33+i,name+'-source',320,cy-52,'rectangle',240,104);b=h.shape(43+i,name+'-target',906,cy-48,'ellipse',180,96)
        a.update(strokeColor=DARK,backgroundColor=BOX,strokeWidth=2);b.update(strokeColor=DARK,backgroundColor=END,strokeWidth=2)
        if case in AFTER and AFTER[case][2]:
            # Same center, short starting label. Native typing may grow
            # height, but widening for this phrase is the after-edit feature.
            node=a if AFTER[case][0]=='source' else b
            narrow=110 if node is a else 132
            node['x']+=(node['width']-narrow)/2;node['width']=narrow
        edge=h.arrow(a,b,name+'-wire');edge.update(strokeColor=WIRE,strokeWidth=3,roughness=0)
        es.extend([a,b,edge])
        if name=='caption':
            t=h.rectangle(51);v='Drifts east';wid=91;hei=27.6;mid=(edge['x']*2+edge['points'][-1][0])/2
            t.update(id='manual-caption',type='text',x=mid-wid/2,y=cy-hei/2,width=wid,height=hei,text=v,originalText=v,fontSize=24,fontFamily=2,lineHeight=1.15,textAlign='center',verticalAlign='middle',autoResize=True,containerId=edge['id'],strokeColor=PIGMENT,backgroundColor='transparent')
            edge['boundElements']=[{'type':'text','id':t['id']}];es.append(t)
    witness=h.shape(93,case+'-witness' if case else 'pixel-size-witness',644,676,'rectangle',144,56);witness.update(backgroundColor='#e2e4e9',strokeColor=DARK,strokeWidth=2);es.append(witness)
    for i,e in enumerate(es): e['index']='a'+'0123456789'[i];e['versionNonce']=800+i
    return h.scene(es)

def fit_board_title(case):
    return 'QA '+' '.join(case.split('-'))
def fit_board_path(case):
    return fit_board_title(case)+'.excalidraw'

def seed(s):
    # Observe only the tested shortcuts in this disposable synthetic tab, before
    # the extension's document_idle capture handler can consume them.
    s.context.add_init_script("""(()=>{const split=location.protocol==='chrome-extension:'&&location.pathname==='/editor-pane.html'&&!location.hash;
      if(location.hostname!=='excalidraw.com'&&!split)return;
      const keys=[],moves={n:0};window.__qaResizeInput={keys,moves,early:true};
      for(const t of ['pointermove','pointerdown','pointerup'])window.addEventListener(t,e=>{if(e.isTrusted)moves.n++},{capture:true,passive:true});
      window.addEventListener('keydown',e=>{if(e.isTrusted&&(['Escape','Enter'].includes(e.key)||['KeyE','KeyC','KeyZ','KeyK'].includes(e.code)&&(e.altKey||e.ctrlKey||e.metaKey)))keys.push([e.code,e.altKey,e.ctrlKey,e.metaKey,e.shiftKey])},{capture:true,passive:true});})()""")
    # Separate saved boards prevent the manual Fit cases from leaving the
    # organized cases already fitted. The witness distinguishes their native
    # scenes even when both have the same synthetic arrow/shape IDs.
    boards=[[fit_board_title(case),fixture(case)] for case in h.PARAM.cases if case in FIT+MANAGED or case in AFTER]
    s.evaluate('''async ([path,scene,boards])=>{const d=await RevWorkspaceCore.Database.open();try{
      const m=await RevWorkspaceCore.Manager.open(d),old=await m.read(path);await m.save(path,scene,old.revision);
      for(const [name,drawing] of boards)await m.createFile(name,drawing);
    }finally{d.db.close()}}''',[w.BOARD,fixture(),boards])
h.seed=seed

# A read-only geometry/pixel observer in the native rendering world. Sample the
# Excalidraw static canvas, not a helper, DOM overlay, or inferred text.x value.
# Translate screen to scene coordinates once so screenshots on different DPRs compare.
MONITOR="""base=>{
 const api="""+N+""", selector='.excalidraw__canvas-wrapper > canvas.excalidraw__canvas.static';
 const canvas=()=>document.querySelector(selector);
 if(!canvas())throw Error('Cannot inspect the native static canvas; this host may have changed.');
 const palette=[[11,119,83],[170,23,111],[246,207,131],[169,220,230]];
 const colors=['wire','caption','source','target'];
 if(!window.__qaResizeInput?.early)throw Error('Physical-input observer did not initialize before native capture handlers.');
 function snap(lane,pixels=true){
  const es=new Map(api.getSceneElements().filter(e=>!e.isDeleted).map(e=>[e.id,e])), a=es.get(lane+'-source'),b=es.get(lane+'-target'),w=es.get(lane+'-wire'),t=es.get('manual-caption'),s=api.getAppState();
  const arr=p=>[w.x+p[0],w.y+p[1]],shape=e=>[e.x,e.y,e.width,e.height],bound=e=>(e.boundElements||[]).some(ref=>ref.id===w.id && ref.type==='arrow');
  const txt=e=>{const x=[...es.values()].find(v=>v.type==='text'&&v.containerId===e.id);
    return x?{id:x.id,text:x.originalText,fontSize:x.fontSize,fontFamily:x.fontFamily}:null;};
  const other=lane==='plain'?'caption':'plain',pa=es.get(other+'-source'),pb=es.get(other+'-target'),pw=es.get(other+'-wire');
  const q={t:performance.now(),a:shape(a),b:shape(b),nodeText:{source:txt(a),target:txt(b)},
    other:[shape(pa),shape(pb),pw.points.map(([x,y])=>[x+pw.x,y+pw.y]),txt(pa),txt(pb),other==='caption'?shape(t):null],start:arr(w.points[0]),end:arr(w.points.at(-1)),points:w.points.map(arr),
    bound:[w.startBinding?.elementId,w.endBinding?.elementId,bound(a),bound(b)],
    anchor:[w.startBinding?.fixedPoint,w.endBinding?.fixedPoint],modes:[w.startBinding?.mode,w.endBinding?.mode],
    managedStamp:w.customData?.revampedMindMapRouteV1??null,
    caption:lane==='caption'?{id:t.id,text:t.originalText,wrapped:t.text,fontSize:t.fontSize,fontFamily:t.fontFamily,position:t.labelPosition??null,box:shape(t),owner:t.containerId,reciprocal:(w.boundElements||[]).some(ref=>ref.type==='text'&&ref.id===t.id)}:null,
    camera:[s.zoom.value,s.scrollX,s.scrollY],pointer:window.__qaResizeInput.moves.n,
    editing:!!(s.editingTextElement||s.editingElement||document.querySelector('textarea.excalidraw-wysiwyg'))};
  if(!pixels)return q;
  const c=canvas(),r=c.getBoundingClientRect(),ctx=c.getContext('2d'),z=s.zoom.value,dx=c.width/r.width,dy=c.height/r.height;
  const screen=(wx,wy)=>[(wx+s.scrollX)*z+s.offsetLeft,(wy+s.scrollY)*z+s.offsetTop], cy=lane==='plain'?270:540;
  const [x0,y0]=screen(250,cy-29),[x1,y1]=screen(1170,cy+29),l=Math.max(0,Math.floor((x0-r.left)*dx)),rr=Math.min(c.width,Math.ceil((x1-r.left)*dx)),u=Math.max(0,Math.floor((y0-r.top)*dy)),d=Math.min(c.height,Math.ceil((y1-r.top)*dy));
  if(rr<=l||d<=u)throw Error('Native rail not visible in the measured viewport.');
  const A=ctx.getImageData(l,u,rr-l,d-u).data, stats=palette.map(()=>[Infinity,Infinity,-Infinity,-Infinity,0,0,0]);
  const sw=rr-l;for(let i=0,p=0;i<A.length;i+=4,p++){if(A[i+3]<200)continue;const R=A[i],G=A[i+1],B=A[i+2];
    // Cheap exact-preselect for chromatic ink and fills; never include white or toolbar pixels.
    if(Math.max(R,G,B)-Math.min(R,G,B)<33)continue;
    let k=0;for(const cs of palette){if(Math.abs(R-cs[0])<26&&Math.abs(G-cs[1])<26&&Math.abs(B-cs[2])<26){const m=stats[k],x=p%sw+l,y=Math.floor(p/sw)+u;m[0]=Math.min(x,m[0]);m[1]=Math.min(y,m[1]);m[2]=Math.max(x,m[2]);m[3]=Math.max(y,m[3]);m[4]+=x;m[5]+=y;m[6]++;break;}k++;}}
  const wx=x=>(x/dx+r.left-s.offsetLeft)/z-s.scrollX,wy=y=>(y/dy+r.top-s.offsetTop)/z-s.scrollY;
  q.ink=Object.fromEntries(stats.map((m,i)=>[colors[i],m[6]?{l:wx(m[0]),r:wx(m[2]),top:wy(m[1]),bottom:wy(m[3]),cx:wx(m[4]/m[6]),cy:wy(m[5]/m[6]),n:m[6]}:null]));return q;
 }
 function arm(lane,field){
   const start=snap(lane),base=start[field][2],st=performance.now();let n=0,changed=0;
   const trace={start,firstChangedFrames:[],done:false,keyCount:window.__qaResizeInput.keys.length};
   window.__qaResizeTrace=trace;
   function frame(){if(window.__qaResizeTrace!==trace)return;const v=snap(lane,false);n++;
     if(Math.abs(v[field][2]-base)>.01){changed++;if(changed<=4)trace.firstChangedFrames.push(snap(lane));}
     if(changed>=4||performance.now()-st>1300||n>130){trace.done=true;trace.after=snap(lane);trace.keyEvents=window.__qaResizeInput.keys.slice(trace.keyCount);return;}
     requestAnimationFrame(frame);}
   requestAnimationFrame(frame);
 }
 function armClose(lane){
   const trace={start:snap(lane),firstClosedFrames:[],done:false,keyCount:window.__qaResizeInput.keys.length};
   const start=performance.now();window.__qaResizeClose=trace;
   function frame(){
     if(window.__qaResizeClose!==trace)return;
     if(!snap(lane,false).editing)trace.firstClosedFrames.push(snap(lane));
     if(trace.firstClosedFrames.length>=4||performance.now()-start>1600){
       trace.done=true;trace.after=snap(lane);trace.keyEvents=window.__qaResizeInput.keys.slice(trace.keyCount);return;
     }
     requestAnimationFrame(frame);
   }
   requestAnimationFrame(frame);
 }
 window.__qaResize={snap,arm,armClose};return base;
}"""

def perf(q):return q.p.evaluate('performance.now()')
def board_tab(q):
    case=getattr(q,'_qa_fit_case',None)
    return fit_board_title(case) if case else 'Plan'
def disk_obj(q):
    case=getattr(q,'_qa_fit_case',None)
    path=fit_board_path(case) if case else w.BOARD
    return {e['id']:e for e in q.disk(path)['elements'] if not e.get('isDeleted')}

def frame_primary_rails(q):
    # Test the actual canvas location. The full-window Mac fixture is
    # 1016×537 on the runner. At 1× with a zero origin the lower caption can
    # be below the system viewport even when CDP advertises a larger page.
    q.paint()
    q.p.evaluate('native=>{const a='+N+''',s=a.getAppState();
      let z=1,x=0,y=0;
      if(native){
        const r=document.querySelector('.excalidraw canvas.static').getBoundingClientRect(),v=visualViewport;
        const left=Math.max(r.left,v.offsetLeft),right=Math.min(r.right,v.offsetLeft+v.width);
        const top=Math.max(r.top,v.offsetTop),bottom=Math.min(r.bottom,v.offsetTop+v.height);
        z=Math.min(1,(right-left-58)/980,(bottom-top-68)/560);
        if(!Number.isFinite(z)||z<.35)throw Error('The real content area cannot show both labelled rails.');
        x=((left+right)/2-s.offsetLeft)/z-709;
        y=((top+bottom)/2-s.offsetTop)/z-466;
      }
      a.updateScene({appState:{zoom:{value:z},scrollX:x,scrollY:y},captureUpdate:"NEVER"});
    }''',q.desktop_cdp is not None)
    q.paint()
def close(a,b,tol=2):return abs(a-b)<=tol
def stage(q,lane,side,key,stem):
    field='a' if side=='source' else 'b'
    q.p.evaluate('([l,f])=>window.__qaResize.arm(l,f)',[lane,field]);q.key(key)
    # Read only. No pointer, focus, native command, reload or tab switch until
    # all four geometries and actual visible native text have been inspected.
    q.p.wait_for_function('window.__qaResizeTrace.done',timeout=5200)
    v=q.p.evaluate('window.__qaResizeTrace');out=q.p.screenshot(path=q.out/(stem+'.png'),caret='initial',animations='allow')
    assert out[:8]==b'\x89PNG\r\n\x1a\n'
    assert v['start']['pointer']==v['after']['pointer'] and all(x['pointer']==v['start']['pointer'] for x in v['firstChangedFrames']),'Pointer changed before the geometric/visible result was captured'
    codes={'Alt+e':'KeyE','Alt+c':'KeyC',FIT_KEY:'KeyE','Mod+z':'KeyZ','Mod+Shift+z':'KeyZ'}
    assert any(e[0]==codes[key] and (e[1] if key.startswith('Alt') else (e[2] or e[3])) and e[4]==('Shift+' in key) for e in v['keyEvents']),(key,v['keyEvents'])
    return v

def exercise_lane(q,lane,side,variant='default'):
    q.pick(lane+'-'+side);q.paint();q.p.wait_for_timeout(110);base=q.p.evaluate('l=>__qaResize.snap(l)',lane)
    assert base['ink']['source'] and base['ink']['target'] and base['ink']['wire'],('Native initial geometry not visible',lane,base['ink'])
    if lane=='caption':assert base['ink']['caption'] and base['ink']['caption']['n']>=22,('No actual native caption ink',base)
    else:assert not base['ink']['caption']
    q.p.screenshot(path=q.out/('resize-'+variant+'-'+side+'-'+lane+'-before.png'),animations='allow')
    states={'initial':base};traces={};field='a' if side=='source' else 'b'
    for name,key in [('grow','Alt+e'),('shrink','Alt+c'),('undo','Mod+z'),('redo','Mod+Shift+z')]:
        # Refuse to turn an unrelated history item into purported resize proof.
        if name=='undo' and not any(abs(states['initial'][field][2]-states[x][field][2])>1 for x in ('grow','shrink')):break
        trace=stage(q,lane,side,key,'resize-'+variant+'-'+side+'-'+lane+'-'+name)
        traces[name]=trace;states[name]=trace['after']
    return {'states':states,'traces':traces}

def camera_equal(a,b):
    return all(abs(x-y)<.02 for x,y in zip(a,b))
def errors(row,lane,side,reference=None,scale=1.25,require_font=False):
    states=row['states'];start=states['initial'];f='a' if side=='source' else 'b';pos='start' if f=='a' else 'end';pixel='l' if f=='a' else 'r';problems=[]
    def bad(t,msg,val):problems.append({'stage':t,'check':msg,'actual':val})
    for n,factor in [('grow',scale),('shrink',1),('undo',scale),('redo',1)]:
        if n not in states:bad(n,'gesture or undo/redo not performed because no resize landed',None);continue
        s=states[n];ex=start[f][2]*factor;precision=.0001 if require_font else .6
        if not close(s[f][2],ex,precision):bad(n,'selected node must resize to requested width',[s[f][2],ex])
        if not close(s[f][3],start[f][3]*factor,precision):bad(n,'resizing changed the aspect ratio',[s[f][3],start[f][3]*factor])
        if not all(close(s[f][i]+s[f][i+2]/2,start[f][i]+start[f][i+2]/2,.7) for i in [0,1]):bad(n,'selected node lost its center',s[f])
        if require_font:
            old=start['nodeText'][side];new=s['nodeText'][side]
            if old is None or new is None or old['id']!=new['id'] or new['text']!='Tide' or not close(new['fontSize'],old['fontSize']*factor,.0001):bad(n,'shape label font did not use the same reciprocal percentage',[old,new,factor])
        if s.get('other')!=start.get('other'):bad(n,'resizing one lane changed the other lane geometry or typography',s.get('other'))
        if s['bound']!=[lane+'-source',lane+'-target',True,True] or s['anchor']!=start['anchor'] or s['modes']!=start['modes']:bad(n,'reciprocal endpoints, binding points, or binding modes changed',s['bound'])
        if not camera_equal(start['camera'],s['camera']):bad(n,'camera changed before reading endpoint',s['camera'])
        if not s['ink']['wire'] or not all(s['ink'].get(x) for x in ['source','target']):bad(n,'cannot see both actual nodes and connector',s['ink']);continue
        if lane=='caption' and (not s['caption'] or s['caption']['owner']!='caption-wire' or s['caption']['text']!='Drifts east' or not s['caption']['reciprocal'] or not s['ink']['caption']):bad(n,'native caption disappeared/unbound',s['caption']);continue
        # For each native stage, at latest one completed-paint interval after
        # the resized body becomes visible, the associated ink must follow too.
        frames=row['traces'][n]['firstChangedFrames'];tmp=[]
        if frames:
            old=row['traces'][n]['start'];shape_edge='r' if side=='source' else 'l';real=next((ix for ix,ss in enumerate(frames) if ss['ink'][side] and abs(ss['ink'][side][shape_edge]-old['ink'][side][shape_edge])>6),None)
            if real is None:bad(n,'scene changed but resized body did not paint within four frames',None)
            else:tmp=[('first-visible-resize',frames[min(real+1,len(frames)-1)])]
        if not frames:bad(n,'no changed native frame after trusted keyboard input',s[f])
        for desc,curr in [*tmp,('before-next-pointer',s)]:
            if not curr['ink']['wire']:bad(n,desc+' native wire is absent',None);continue
            border=lambda o:o[f][0]+(o[f][2] if f=='a' else 0)
            border_move=border(curr)-border(start);tip=curr[pos][0]-start[pos][0];shown=curr['ink']['wire'][pixel]-start['ink']['wire'][pixel]
            # Native can canonicalize an initial 6px seeded gap by a few px.
            if abs(tip-border_move)>7:bad(n,desc+' bound endpoint did not follow resized node',[round(tip,2),round(border_move,2)])
            if abs(shown-tip)>3.5:bad(n,desc+' actual ink did not follow native endpoint',[round(shown,2),round(tip,2)])
            other='end' if pos=='start' else 'start'
            if abs(curr[other][0]-start[other][0])>7:bad(n,desc+' stationary endpoint moved',curr[other])
            if lane=='caption':
                cap=curr['ink']['caption']
                if not cap:bad(n,desc+' no visible native caption',None);continue
                delta=cap['cx']-start['ink']['caption']['cx'];mid=(curr['start'][0]+curr['end'][0]-start['start'][0]-start['end'][0])/2
                if abs(delta-mid)>3:bad(n,desc+' painted caption did not follow native midpoint',[round(delta,2),round(mid,2)])
                if reference:
                    rs=reference['states'][n];r0=reference['states']['initial'];rd=rs[pos][0]-r0[pos][0]
                    rmid=(rs['start'][0]+rs['end'][0]-r0['start'][0]-r0['end'][0])/2
                    if abs(tip-rd)>6:bad(n,desc+' labelled endpoint differs from equivalent unlabelled control',[round(tip,2),round(rd,2)])
                    if abs(delta-rmid)>4:bad(n,desc+' visible label did not move with equivalent unlabelled geometry',[round(delta,2),round(rmid,2)])
    return problems

def native_caption_setup(q):
    # Normal native editing provides genuine persisted font widths/positions:
    # replacing the provisional seed text avoids guessing a font's text box.
    # All of these setup gestures precede the zero-pointer observation window.
    tab=board_tab(q)
    if tab in q._qa_native_caption_boards:return
    edge=q.els()['caption-wire'];a,b=edge['points'][0],edge['points'][-1];x=edge['x']+(a[0]+b[0])/2;y=edge['y']+(a[1]+b[1])/2
    q.p.mouse.dblclick(*q.xy(x,y));area=q.p.locator('textarea.excalidraw-wysiwyg');area.wait_for(timeout=5500)
    assert area.input_value()=='Drifts east',('Failed to open pre-existing native arrow caption',area.input_value())
    q.key('Mod+a');q.p.keyboard.insert_text('Drifts east.');q.key('Backspace');q.key('Escape');area.wait_for(state='detached',timeout=5500)
    e=q.els()['manual-caption'];assert e['containerId']=='caption-wire' and e['originalText']=='Drifts east'
    def match():
        l=disk_obj(q).get('manual-caption',{});return l.get('originalText')=='Drifts east' and all(l.get(k)==e.get(k) for k in ['x','y','width','height'])
    h.eventually(match,14);q.ui('Scratch','tab');h.eventually(lambda:'caption-wire' not in q.els(),7);q.ui(tab,'tab');h.eventually(lambda:'caption-wire' in q.els(),8)
    frame_primary_rails(q);q._qa_native_caption_boards.add(tab)

def configure_scale(q):
    ctl='Scale up (%)';px='Resize increment (px)';read=lambda n:h.node_value(q,n,'spinbutton','return Number(this.value)')
    hint=lambda:h.node_value(q,ctl,'spinbutton',r"const ids=(this.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);return ids.map(id=>this.getRootNode().getElementById(id)?.textContent||'').join(' ')")
    q.settings();q.ui('Search settings','searchbox');q.p.keyboard.insert_text('scaling percentage');q.field(ctl,'spinbutton');q.key('Escape');q.ui('Movement')
    assert read(ctl)==125 and read(px)==20,(read(ctl),read(px))
    assert '80%' in hint(),hint()
    for name,value in [(px,37),(ctl,150)]:
        q.ui(name,'spinbutton')
        assert h.node_value(q,name,'spinbutton','return this.getRootNode().activeElement===this'),('Native settings field did not receive input focus',name,q.state())
        q.key('Mod+a');q.p.keyboard.insert_text(str(value));q.key('Tab');q.paint()
    try:actual=h.eventually(lambda:(t if (t:=hint()) and '66.67%' in t else None),4)
    except AssertionError as exc:
        raise ProductFailure(f'Focused custom scale controls did not show their reciprocal: hint={hint()!r}, percent={read(ctl)!r}, pixels={read(px)!r}') from exc
    assert read(px)==37 and read(ctl)==150
    h.eventually(lambda:(q.read_stored(h.PROFILE) or {}).get('settings',{}).get('scalingPercent')==150 and q.read_stored(h.PROFILE)['settings']['resizeStep']==37,5)
    q.p.screenshot(path=q.out/'resize-custom-150-settings.png');q.ui('Done')
    q.p.reload(wait_until='domcontentloaded');w.native.await_native(q.p);q.ax=h.Ax(q.p);q.field('Plan','tab');h.eventually(lambda:'pixel-size-witness' in q.els(),8)
    q.settings();q.ui('Movement');assert read(ctl)==150 and read(px)==37 and '66.67%' in hint();q.ui('Done')
    frame_primary_rails(q)
    # Deliberately exercise shape-only pixel commands on an isolated body, then
    # compare the proportional command on the independent arrow fixtures.
    q.pick('pixel-size-witness');n=q.els()['pixel-size-witness'];q.key('Alt+BracketRight')
    plus=h.eventually(lambda:(v if abs((v:=q.els()['pixel-size-witness'])['width']-n['width']-37)<.5 else None),6)
    q.key('Alt+BracketLeft');h.eventually(lambda:abs(q.els()['pixel-size-witness']['width']-n['width'])<.5,6)
    return {'defaultPercent':125,'newPercent':150,'downAsPresented':actual,'exactDownFactor':1/1.5,'independentPixelIncrement':37,'pixelWitnessWidth':[n['width'],plus['width'],q.els()['pixel-size-witness']['width']],'bothValuesReopened':True}

def ready_scene(els,case=None):
    expected={e['id'] for e in fixture(case)['elements']};extras=set(els)-expected
    return expected<=set(els) and all(els[k].get('type')=='text' and els[k].get('originalText')=='Tide' and els[k].get('containerId') in [p+'-'+t for p in ['plain','caption'] for t in ['source','target']] for k in extras)
def add_font_controls(q,side):
    for lane in ['plain','caption']:
        ident=lane+'-'+side
        has=lambda:next((x for x in q.els().values() if x['type']=='text' and x.get('containerId')==ident and x.get('originalText')=='Tide'),None)
        if has():continue
        q.pick(ident);q.key('Enter');a=q.p.locator('textarea.excalidraw-wysiwyg');a.wait_for(timeout=5500);assert a.input_value()==''
        q.p.keyboard.insert_text('Tide');q.key('Escape');a.wait_for(state='detached',timeout=5500);t=h.eventually(has,6)
        h.eventually(lambda:disk_obj(q).get(t['id'],{}).get('originalText')=='Tide',14)

def disk_matches(q):
    ds=disk_obj(q);now=q.els()
    if set(ds)!=set(now):return False
    for id in ds:
        for k in ['x','y','width','height','points','text','originalText','fontSize','fontFamily','containerId','labelPosition','boundElements','startBinding','endBinding','customData']:
            if ds[id].get(k)!=now[id].get(k):return False
    return True

def fit_notice(q):
    rows=q.ax.names(['StaticText','status'])
    return next((v for v in rows if v.startswith(('Fitted ','Already fits.','1 skipped.'))),'')

def fit_lane(q,case,lane,side):
    q.pick(lane+'-'+side);q.paint();q.p.wait_for_timeout(100)
    base=q.p.evaluate('l=>__qaResize.snap(l)',lane)
    assert all(base['ink'][x] for x in ['source','target','wire']),('Synthetic native rail is not visible',lane)
    assert bool(base['ink']['caption'])==(lane=='caption'),('Independent caption ink fixture missing or contaminated',lane)
    label=base['nodeText'][side]
    assert label and label['text']=='Tide' and math.isfinite(label.get('fontFamily') or 0) and (label.get('fontFamily') or 0)>0,(
        'Native shape label telemetry missing text or font family',lane,label)
    # Manual and optimized routes each need independent image receipts.
    stem=case+'-'+lane
    q.p.screenshot(path=q.out/(stem+'-before.png'),animations='allow')
    field='a' if side=='source' else 'b'
    tr=stage(q,lane,side,FIT_KEY,stem+'-after')
    states={'initial':base,'fit':tr['after']};traces={'fit':tr};notice=fit_notice(q)
    fit_happened=abs(tr['after'][field][2]-base[field][2])>1
    if fit_happened:
        for name,key in [('undo','Mod+z'),('redo','Mod+Shift+z')]:
            th=stage(q,lane,side,key,stem+'-'+name);traces[name]=th;states[name]=th['after']
    return {'states':states,'traces':traces,'notice':notice,'fitHappened':fit_happened}

def fit_errors(row,lane,side,reference=None):
    """A native geometry transition is necessary, and its first visible body
    paint, rail endpoint and caption must appear together before pointer input."""
    begin=row['states']['initial'];f='a' if side=='source' else 'b';other='b' if f=='a' else 'a'
    end='start' if f=='a' else 'end';far='end' if f=='a' else 'start';edge='r' if f=='a' else 'l';tip='l' if f=='a' else 'r';out=[]
    def bad(stage,check,value=None):out.append({'stage':stage,'check':check,'actual':value})
    def border(row):return row[f][0]+(row[f][2] if f=='a' else 0)
    target=row['states']['fit']
    if not row['fitHappened'] or target[f][2]>=begin[f][2]-30 or target[f][3]>=begin[f][3]-12:
        bad('fit','Alt+Shift+E did not shrink the intentionally roomy shape',target[f]);return out
    if row['notice']!='Fitted 1 shape.':bad('fit','expected honest success announcement, not a skipped caption warning',row['notice'])
    for name,want in [('fit',target),('undo',begin),('redo',target)]:
        val=row['states'].get(name)
        if val is None:bad(name,'missing a real native history transition');continue
        trace=row['traces'][name]
        old=trace['start']
        if not all(close(a,b,.12) for a,b in zip(want[f],val[f])):bad(name,'single Undo/Redo did not restore the exact fitted hull',[want[f],val[f]])
        if val[other]!=begin[other] or val['other']!=begin['other']:bad(name,'unselected owners or other lane changed')
        if not all(close(val[f][i]+val[f][i+2]/2,begin[f][i]+begin[f][i+2]/2,.12) for i in [0,1]):bad(name,'selected owner lost its center',val[f])
        label=val['nodeText'][side];old_label=begin['nodeText'][side]
        if not label or any(label[k]!=old_label[k] for k in ['id','text','fontSize','fontFamily']):bad(name,'fit changed the owner label identity, logical text or font',label)
        if not camera_equal(val['camera'],begin['camera']):bad(name,'camera changed during Fit',val['camera'])
        if val['bound']!=[lane+'-source',lane+'-target',True,True] or val['anchor']!=begin['anchor'] or val['modes']!=begin['modes']:
            bad(name,'two reciprocal bindings or fixed ports changed',val['bound'])
        if lane=='caption':
            actual=val['caption'];original=begin['caption']
            if not actual or not actual['reciprocal'] or any(actual[k]!=original[k] for k in ['id','owner','text','fontSize','fontFamily','position']):
                bad(name,'caption lost native ownership, content, styling or manual placement',actual)
        first=next((v for v in trace['firstChangedFrames'] if v['ink'][side] and
            abs(v['ink'][side][edge]-old['ink'][side][edge])>12),None)
        if first is None:bad(name,'the resized native shape never painted in the first four changed frames');continue
        for where,v in [('first-visible-paint',first),('before-next-pointer',val)]:
            if not v['ink']['wire'] or not all(v['ink'][x] for x in ['source','target']):
                bad(name,where+' native ink missing',v['ink']);continue
            movement=v[end][0]-old[end][0]
            shown=v['ink']['wire'][tip]-old['ink']['wire'][tip]
            expected=border(v)-border(old)
            if abs(movement-expected)>6:bad(name,where+' endpoint did not follow the selected border',[movement,expected])
            if abs(shown-movement)>3.5:bad(name,where+' wire model and painted tip disagree',[shown,movement])
            if abs(v[far][0]-begin[far][0])>2:bad(name,where+' stationary owner endpoint lost its attachment',v[far])
            if lane=='caption':
                cap=v['ink']['caption'];oldcap=old['ink']['caption']
                if not cap or not oldcap:bad(name,where+' native caption ink missing');continue
                mid=sum(v[tip_id][0]-old[tip_id][0] for tip_id in ['start','end'])/2
                actual=cap['cx']-oldcap['cx']
                if abs(actual-mid)>3:bad(name,where+' real caption did not move with the arrow',[actual,mid])
            if reference:
                plain=reference['states'][name];plain_old=reference['traces'][name]['start']
                if not close(v[f][2],plain[f][2],.25):bad(name,where+' caption changed owner fit relative to plain control',[v[f][2],plain[f][2]])
                if not close(movement,plain[end][0]-plain_old[end][0],4):
                    bad(name,where+' labelled tip differs from equivalent unlabelled control',[v[end][0],plain[end][0]])
        if name in ['undo','redo']:
            if len(val['points'])!=len(want['points']) or any(not close(p[axis],q[axis],.55) for p,q in zip(val['points'],want['points']) for axis in [0,1]):
                bad(name,'native replay changed a saved endpoint',[val['points'],want['points']])
            if lane=='caption' and (not val['ink']['caption'] or any(not close(val['ink']['caption'][k],want['ink']['caption'][k],1.5) for k in ['cx','cy'])):
                bad(name,'native replay did not restore the visible caption',val['ink']['caption'])
    return out

def optimize_caption_setup(q):
    key='caption-wire';stored=disk_obj(q);wire=stored[key]
    assert not (wire.get('customData') or {}).get('revampedMindMapRouteV1'),'A fresh managed test must earn its own Optimize stamp'
    # A synthetic manual detour for the genuine Optimize command to replace.
    # No route verifier or resize helper is called by the test. The trusted
    # Optimize shortcut, not the staging step, earns the persisted stamp.
    q.p.evaluate('id=>{const a='+N+''';const rows=a.getSceneElementsIncludingDeleted().map(e=>e.id!==id?e:{
        ...e,points:[e.points[0],[90,-56],[180,-44],e.points.at(-1)],height:56,
        version:e.version+1,versionNonce:(e.versionNonce+1)%2147483647});
        a.updateScene({elements:rows,captureUpdate:"NEVER"}); }''',key)
    h.eventually(lambda:len(q.els()[key]['points'])==4,6);q.pick('caption-source');q.paint();q.key('Alt+Shift+K')
    def optimized():
        edge=q.els()[key];d=edge.get('customData') or {}
        return len(edge['points'])==2 and d.get('revampedMindMapRouteV1','').startswith('r1:') and edge
    end=h.eventually(optimized,10)
    h.eventually(lambda:disk_obj(q).get(key,{}).get('customData')==end['customData'],14)
    q.ui('Scratch','tab');h.eventually(lambda:key not in q.els(),7)
    q.ui(board_tab(q),'tab');h.eventually(lambda:key in q.els() and optimized(),8)
    frame_primary_rails(q)

def one_fit(q,name):
    side=name.rsplit('-',1)[1];q.prefs();managed=name in MANAGED
    if managed and h.PARAM.baseline:raise ValueError('The managed Fit acceptance lane belongs only to the new package')
    q._qa_fit_case=name
    q.open_seeded(fit_board_title(name),{e['id'] for e in fixture(name)['elements']})
    frame_primary_rails(q)
    h.eventually(lambda:ready_scene(q.els(),name),10);assert ready_scene(disk_obj(q),name)
    native_caption_setup(q);add_font_controls(q,side)
    if managed:optimize_caption_setup(q)
    before=disk_obj(q)
    expected={e['id']:(e['width'],e['height']) for e in fixture(name)['elements'] if e['id'].endswith(('-source','-target'))}
    assert {k:(before[k]['width'],before[k]['height']) for k in expected}==expected,'Fit must start from its own unfitted OPFS fixture'
    assert before['manual-caption']['containerId']=='caption-wire'
    assert bool((before['caption-wire'].get('customData') or {}).get('revampedMindMapRouteV1'))==managed
    q.p.evaluate(MONITOR,None)
    plain=fit_lane(q,name,'plain',side)
    labelled=fit_lane(q,name,'caption',side)
    # Retain the raw native observations even when the interpretation fails.
    raw={'fixturePath':fit_board_path(name),'plain':plain,'labelled':labelled}
    (q.out/(name+'-observed.json')).write_text(json.dumps(raw,indent=2,ensure_ascii=False)+'\n')
    control=fit_errors(plain,'plain',side)
    fault=fit_errors(labelled,'caption',side,plain if not control else None)
    h.eventually(lambda:disk_matches(q),14)
    old_notice=labelled['notice']==OLD_SKIP
    # A baseline reproduction is specific, not any arbitrary acceptance failure:
    # unlabelled control succeeds; exact old skip warning; the saved owner,
    # label and wire did not change and no history replay was driven.
    state=labelled['states']
    if managed and set(state)=={'initial','fit','undo','redo'}:
        stamps=[state[k]['managedStamp'] for k in ['initial','fit','undo','redo']]
        if not all(s and s.startswith('r1:') for s in stamps) or stamps[0]!=stamps[2] or stamps[1]!=stamps[3] or stamps[0]==stamps[1]:
            fault.append({'stage':'history','check':'Optimize provenance was not refreshed and reversibly replayed','actual':stamps})
    stable=['a','b','nodeText','points','bound','anchor','modes','caption','managedStamp']
    unchanged=all(state['initial'][k]==state['fit'][k] for k in stable) and not labelled['traces']['fit']['firstChangedFrames']
    after=disk_obj(q)
    caption_ids=['caption-source','caption-target','caption-wire','manual-caption',*(k for k,e in before.items() if e.get('containerId') in ['caption-source','caption-target'])]
    disk_unchanged=all(before[k]==after[k] for k in caption_ids)
    reproduced=not control and old_notice and unchanged and disk_unchanged and set(state)=={'initial','fit'}
    result={'verifiedSavedFixture':True,'captionReauthoredWithNativeWYSIWYGAndReopened':True,'verifiedFinalOPFS':True,
        'fixturePath':fit_board_path(name),'side':side,'expectedScaleFactor':None,'actualSettings':{},'plainControlFailures':control,'labelledFailures':fault,
        'fitChord':FIT_KEY,'exactOldSkipObserved':old_notice,'oldWarningReadFromNativeAX':old_notice,'genuineOptimizeProvenance':managed,
        'baselineCaptionSceneUnchanged':unchanged,'baselineCaptionOPFSUnchanged':disk_unchanged,
        'singleNativeUndoRedo':{'plain':set(plain['states'])=={'initial','fit','undo','redo'},'caption':set(state)=={'initial','fit','undo','redo'}},
        'plain':plain,'labelled':labelled}
    (q.out/(name+'-frames.json')).write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
    if control:return ('BLOCKED' if h.PARAM.baseline else 'FAIL'),result
    if h.PARAM.baseline:return ('REPRODUCED' if reproduced else 'NOT_REPRODUCED'),result
    return ('FAIL' if fault else 'PASS'),result

def after_snap(surface,lane):
    return surface.evaluate('l=>__qaResize.snap(l)',lane)

def after_paint(surface):
    surface.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')

def native_edit_caret(area):
    # Caret blink is not reliable in a screenshot. Read the active native
    # textarea's range/geometry as well, without setting focus or selection.
    return area.evaluate('''t=>{
      const r=t.getBoundingClientRect(),css=getComputedStyle(t);
      return {focused:t.ownerDocument.activeElement===t,selection:[t.selectionStart,t.selectionEnd],
        length:t.value.length,box:[r.x,r.y,r.width,r.height],caretColor:css.caretColor,
        visible:css.visibility==='visible'&&Number(css.opacity)>0&&r.width>0&&r.height>0};
    }''')

def after_xy(surface,q,x,y):
    local=surface.evaluate('([x,y])=>{const s='+N+'.getAppState();return [s.offsetLeft+(x+s.scrollX)*s.zoom.value,s.offsetTop+(y+s.scrollY)*s.zoom.value]}',[x,y])
    if surface is q.p:return local
    bounding=surface.frame_element().bounding_box()
    return [local[0]+bounding['x'],local[1]+bounding['y']]

def after_lane(q,surface,case,lane,side,close_key,grow):
    rid=lane+'-'+side
    # The narrow growth fixture's center is inside Tide's native editing
    # target, not a safe body hit. Verify clear fill before a single click.
    # The only action allowed to open the WYSIWYG is the explicit Enter below.
    body=surface.evaluate('''id=>{
      const a='''+N+''',s=a.getAppState(),es=a.getSceneElements().filter(e=>!e.isDeleted);
      const o=es.find(e=>e.id===id),t=es.find(e=>e.containerId===id&&e.type==='text');
      const x=o.x+.24*o.width,y=o.y+.30*o.height;
      const pixel=[s.offsetLeft+(x+s.scrollX)*s.zoom.value,s.offsetTop+(y+s.scrollY)*s.zoom.value];
      const target=document.elementFromPoint(...pixel);
      const labelBox=t&&[t.x,t.y,t.width,t.height],pad=6;
      const clear=t&&t.originalText==='Tide'&&(x<t.x-pad||x>t.x+t.width+pad||y<t.y-pad||y>t.y+t.height+pad);
      const inside=o.angle===0&&(o.type==='rectangle'||o.type==='ellipse'&&
        ((x-o.x-o.width/2)/(o.width/2))**2+((y-o.y-o.height/2)/(o.height/2))**2<1);
      return {pixel,hit:!!target?.closest('.excalidraw canvas,.excalidraw__canvas-wrapper'),target:target?.tagName??null,
        clear,inside,labelBox,shape:[o.x,o.y,o.width,o.height],editing:!!(s.editingTextElement||s.editingElement||
          document.querySelector('textarea.excalidraw-wysiwyg'))};
    }''',rid)
    assert body['clear'] and body['inside'] and body['hit'] and not body['editing'],('Unsafe body hit before Enter',body)
    if surface is q.p:q.p.mouse.click(*body['pixel'])
    else:TrustedFrameCanvasPointer(q.p,surface).click(lambda:tuple(body['pixel']),receipt=body.setdefault('nativePointer',{}))
    area=surface.locator('textarea.excalidraw-wysiwyg')
    assert not area.count(),('Body click opened the native text editor before explicit Enter',body)
    # Playwright's page-side polling evaluates a string and cannot run on
    # the packaged MV3 editor. Poll trusted, read-only native observations
    # from the driver, equally on the hosted document and the extension pane.
    h.eventually(lambda:surface.evaluate('''id=>{const a='''+N+''',s=a.getAppState(),ids=Object.keys(s.selectedElementIds).filter(k=>s.selectedElementIds[k]);
      return ids.length===1&&ids[0]===id&&!s.editingTextElement&&!s.editingElement;}''',rid),6)
    after_paint(surface)
    initial=after_snap(surface,lane)
    assert initial['nodeText'][side]['text']=='Tide' and not initial['editing']
    assert initial['ink']['wire'] and initial['ink'][side],('Fixture rail not visible',initial)
    if lane=='caption':assert initial['ink']['caption'],initial
    pictures={}
    def screenshot(stage):
        pictures[stage]=case+'-'+lane+'-'+stage+'.png'
        q.p.screenshot(path=q.out/pictures[stage],caret='initial',animations='allow')
    screenshot('before')
    q.key('Enter')
    area.wait_for(timeout=5500);assert area.input_value()=='Tide'
    title='Fresh rain brings salt into the bay and the reeds use each drop' if grow else 'Bay'
    preview=None;caret={'opened':native_edit_caret(area)}
    q.key('Mod+a')
    if AFTER[case][3]=='live':
        surface.evaluate('([l,f])=>__qaResize.arm(l,f)',[lane,'a' if side=='source' else 'b'])
    q.p.keyboard.insert_text(title);assert area.input_value()==title
    if AFTER[case][3]=='live':
        h.eventually(lambda:surface.evaluate('()=>window.__qaResizeTrace.done'),4.5)
        preview=surface.evaluate('()=>window.__qaResizeTrace')
        assert area.input_value()==title and preview['after']['editing'],'Preview requires the native editor to remain open'
        assert preview['after']['pointer']==preview['start']['pointer'],'Extra pointer input before live Fit'
    caret['afterInput']=native_edit_caret(area)
    screenshot('while-typing')
    if preview:
        # Trusted arrow keys should move the native caret, not the selected
        # node or its newly fitted arrow. Verify before touching the canvas.
        q.key('ArrowLeft');caret['left']=native_edit_caret(area);screenshot('caret-left')
        q.key('ArrowRight');caret['returned']=native_edit_caret(area)
        after_paint(surface);caret['afterArrows']=after_snap(surface,lane)
    if close_key=='click-away':
        # Position the pointer before measuring. Only the submit click may
        # arrive between the typing snapshot and closed native paint.
        q.p.mouse.move(*after_xy(surface,q,1088,670))
    after_paint(surface)
    surface.evaluate('l=>__qaResize.armClose(l)',lane)
    if close_key=='click-away':q.p.mouse.down();q.p.mouse.up()
    else:q.key(close_key)
    h.eventually(lambda:surface.evaluate('()=>window.__qaResizeClose.done'),4.5)
    trace=surface.evaluate('window.__qaResizeClose')
    count=2 if close_key=='click-away' else 0
    assert trace['after']['pointer']==trace['start']['pointer']+count,('Extra pointer input before observation',trace)
    assert all(trace['start']['pointer']<=v['pointer']<=trace['after']['pointer'] for v in trace['firstClosedFrames'])
    assert not trace['after']['editing'] and trace['firstClosedFrames'],('Native textarea did not submit',trace)
    if close_key=='Escape':assert any(e[0]=='Escape' for e in trace['keyEvents']),trace['keyEvents']
    if close_key=='Mod+Enter':assert any(e[0]=='Enter' and (e[2] or e[3]) for e in trace['keyEvents']),trace['keyEvents']
    assert trace['after']['nodeText'][side]['text']==title,('Native text was not submitted',trace['after'])
    screenshot('submit')
    states={'initial':initial,'after':trace['after']}
    for epoch,key,text in [('undo','Mod+z','Tide'),('redo','Mod+Shift+z',title)]:
        q.key(key);after_paint(surface)
        states[epoch]=after_snap(surface,lane)
        screenshot(epoch)
        # Detect the unwanted case where native Undo only reverts the fit.
        if states[epoch]['nodeText'][side]['text']!=text:break
    return {'states':states,'trace':trace,'newText':title,'close':close_key,'bodyClick':body,'preview':preview,
            'nativeCaret':caret,'screenshots':pictures}

def first_resized_body(frames,previous,final,side,edge,border):
    # AppState can already contain the final Fit when requestAnimationFrame
    # still sees the *whole* previous canvas. For live edits the previous
    # canvas is the preview, not the pre-edit shape. Match the newly painted
    # border at its measured world displacement; never choose a frame by
    # its connector/caption pixels (those are the evidence under test).
    start,painted=previous['ink'][side],final['ink'][side]
    if not start or not painted:return None
    expected=start[edge]+border(final)-border(previous)
    tolerance=max(2.3,1.8/previous['camera'][0])
    return next((s for s in frames if s['ink'][side] and
        abs(s['ink'][side][edge]-expected)<=tolerance and
        all(abs(s['ink'][side][k]-painted[k])<=tolerance for k in ('top','bottom'))),None)


def after_errors(result,lane,side,grow,enabled,live=False):
    states=result['states'];before=states['initial'];after=states['after'];trace=result['trace']
    f='a' if side=='source' else 'b';other='b' if f=='a' else 'a'
    tip='start' if f=='a' else 'end';far='end' if f=='a' else 'start'
    body_edge='r' if f=='a' else 'l';wire_edge='l' if f=='a' else 'r'
    faults=[]
    def bad(check,actual=None):faults.append({'check':check,'actual':actual})
    def border(v):return v[f][0]+(v[f][2] if f=='a' else 0)
    def near_point(x,y,t=.6):return all(close(m,n,t) for m,n in zip(x,y))
    delta=after[f][2]-before[f][2]
    if not live and abs(trace['start'][f][2]-before[f][2])>.2:bad('Width changed while typing; after-edit is separate',trace['start'][f])
    if enabled and not (delta>24 if grow else delta<-28):bad('No expected Fit at the real textarea close',delta)
    if not enabled and (abs(delta)>.2 or not near_point(after[tip],before[tip])):bad('Fit happened in the no-fit control',after)
    if enabled:
        first=first_resized_body(trace['firstClosedFrames'],trace['start'],after,side,body_edge,border)
        if first is None:bad('No fitted body painted in the first four textarea-closed frames')
        samples=([('first visible paint',first)] if first else [])+[('before next pointer',after)]
        if live:
            preview=result['preview'];during=preview['after']
            delta=during[f][2]-before[f][2]
            if not (delta>24 if grow else delta<-28):bad('The shape did not fit before closing the native text editor',delta)
            caret=result['nativeCaret'];end=len(result['newText'])
            for stage,want in [('afterInput',end),('left',end-1),('returned',end)]:
                c=caret[stage]
                if not c['focused'] or not c['visible'] or c['selection']!=[want,want] or c['length']!=end:
                    bad('Native text caret or focus was lost after live Fit: '+stage,c)
            if any(caret['afterArrows'][key]!=during[key] for key in ['a','b','points','bound','caption','nodeText']):
                bad('Moving the caret changed the fitted shape, arrow or caption',caret['afterArrows'])
            painted=first_resized_body(preview['firstChangedFrames'],preview['start'],during,side,body_edge,border)
            if not painted:bad('No resized native shape painted in the first four live frames')
            else:samples.append(('first visible live paint',painted))
            samples.append(('during native typing',during))
        for where,v in samples:
            if not camera_equal(v['camera'],before['camera']):
                bad(where+' unexpectedly changed the viewport',v['camera'])
            if not near_point([v[f][i]+v[f][i+2]/2 for i in (0,1)],
                              [before[f][i]+before[f][i+2]/2 for i in (0,1)],.3):
                bad(where+' moved the editable shape away from its original center',v[f])
            if v['bound']!=before['bound'] or v['anchor']!=before['anchor'] or v['modes']!=before['modes']:
                bad(where+' changed a binding, port, or reciprocal reference',v['bound'])
            if lane=='caption' and (not v['caption']['reciprocal'] or any(v['caption'][k]!=before['caption'][k]
                for k in ['id','owner','text','fontFamily','fontSize','position'])):
                bad(where+' changed caption ownership, content or style')
            offset=v[tip][0]-before[tip][0];want=border(v)-border(before)
            if abs(offset-want)>6 or not near_point(v[far],before[far],2):bad(where+' tips did not follow their original owners',[v[tip],v[far],want])
            if not v['ink']['wire'] or abs(v['ink']['wire'][wire_edge]-before['ink']['wire'][wire_edge]-offset)>4.5:
                bad(where+' wire pixels did not follow the new native endpoint',v['ink']['wire'])
            if lane=='caption':
                cap=v['ink']['caption'];mid=sum(v[k][0]-before[k][0] for k in ['start','end'])/2
                if not cap or abs(cap['cx']-before['ink']['caption']['cx']-mid)>4.5:
                    bad(where+' caption pixels did not follow native midpoint',[cap,mid])
    for name,want in [('after',after),('undo',before),('redo',after)]:
        v=states.get(name)
        if not v:bad('Missing native '+name);continue
        text='Tide' if name=='undo' else result['newText']
        if v['nodeText'][side]['text']!=text:bad(name+' did not include the native title text',v['nodeText'][side])
        if v['bound']!=before['bound'] or v['anchor']!=before['anchor'] or v['modes']!=before['modes']:
            bad(name+' disturbed reciprocal bindings or original ports',v['bound'])
        if v[other]!=before[other] or v['other']!=before['other']:bad(name+' changed an unrelated shape or rail')
        if not near_point(v[f],want[f],.2) or len(v['points'])!=len(want['points']) or any(
            not near_point(x,y) for x,y in zip(v['points'],want['points'])):bad(name+' did not restore hull and wire in one history step',v)
        if lane=='caption':
            cap=v['caption'];expected=before['caption']
            if not cap or not cap['reciprocal'] or any(cap[k]!=expected[k] for k in ['id','owner','text','fontFamily','fontSize','position']):
                bad(name+' changed the caption content, ownership or typography',cap)
            painted=v['ink']['caption'];target=want['ink']['caption']
            if not painted or not target or any(not close(painted[k],target[k],2.3) for k in ['cx','cy']):
                bad(name+' did not restore visible caption bounds',painted)
        if before['managedStamp'] and (not v['managedStamp'] or v['managedStamp']!=want['managedStamp']):
            bad(name+' lost certified route provenance')
    if before['managedStamp'] and enabled and after['managedStamp']==before['managedStamp']:bad('The moved route stamp did not refresh')
    return faults

def after_split_frame(q):
    ext=urlsplit(q.store.url).hostname
    return next((f for f in q.p.frames if is_split_frame(f,q.p,ext)),None)

def close_after_split(q,surface):
    # A cached Frame.is_detached() getter does not pump Playwright's event
    # channel. Arm the real detach before the user's Close Split interaction,
    # and require the original renderer (not another helper frame) to depart.
    with q.p.expect_event('framedetached',predicate=lambda removed:removed is surface,timeout=8000) as closed:
        q.ui('Split view')
    assert closed.value is surface and surface.is_detached()

def open_after_split(q,case):
    ext=urlsplit(q.store.url).hostname
    q.ax.click(fit_board_title(case),'treeitem',button='right')
    with q.p.expect_event('framenavigated',predicate=lambda fr:is_split_frame(fr,q.p,ext),timeout=20000) as opening:
        q.ui('Open in other pane','menuitem')
    surface=opening.value
    w.native.await_native(surface)
    h.eventually(lambda:surface.evaluate('id=>'+N+'.getSceneElements().some(e=>e.id===id)',case+'-witness'),9)
    return surface

# Content read after the first-paint and undo/redo gates. Compare the closed
# file, independently reopened native elements and native paint, not versions
# or editor-local selection state. Only sub-pixel native rounding is allowed.
REOPEN_STABLE=('type','text','originalText','fontSize','fontFamily','containerId','labelPosition',
    'boundElements','startBinding','endBinding','customData','strokeColor','backgroundColor')
REOPEN_NUMERIC=('x','y','width','height','angle')
def reopen_content(elements):
    return {e['id']:{k:e.get(k) for k in REOPEN_STABLE+REOPEN_NUMERIC+('points',)} for e in elements}

def reopen_differences(saved,visible):
    faults=[]
    if set(saved)!=set(visible):faults.append({'elementIDs':sorted(set(saved)^set(visible))})
    for ident in sorted(set(saved)&set(visible)):
        a,b=saved[ident],visible[ident]
        for k in REOPEN_STABLE:
            if a[k]!=b[k]:faults.append({'id':ident,'field':k,'saved':a[k],'reopened':b[k]})
        for k in REOPEN_NUMERIC:
            if not close(a[k],b[k],.05):faults.append({'id':ident,'field':k,'saved':a[k],'reopened':b[k]})
        p,q=a['points'],b['points']
        if (p is None)!=(q is None) or p is not None and (len(p)!=len(q) or
            any(len(x)!=len(y) or any(not close(u,v,.05) for u,v in zip(x,y)) for x,y in zip(p,q))):
            faults.append({'id':ident,'field':'points','saved':p,'reopened':q})
    return faults

def reopen_after_fit(q,surface,case,raw):
    q.require_saved()
    saved=reopen_content(disk_obj(q).values())
    split=surface is not q.p
    if split:
        close_after_split(q,surface)
        h.eventually(lambda:q.p.evaluate("()=>!!document.activeElement?.closest('.excalidraw')"),6)
    # Use the installed workspace's actual Close and tree Open. This leaves
    # a different native board on screen before the manager reads the OPFS
    # file again. The split version also requires a newly mounted renderer.
    if split:
        assert case+'-witness' not in q.els(),'Closed right board was already present on the left'
        reopened=open_after_split(q,case)
        assert reopened is not surface,'The right-side file must be reloaded into a new renderer'
    else:
        q.ui('Close '+fit_board_title(case))
        h.eventually(lambda:case+'-witness' not in q.els() and
            fit_board_title(case) not in q.ax.names(['tab']),8)
        q.open_seeded(fit_board_title(case),set(saved));reopened=q.p
    q.require_saved()
    reopened.evaluate('([z,x,y])=>'+N+'.updateScene({appState:{zoom:{value:z},scrollX:x,scrollY:y},captureUpdate:"NEVER"})',
        raw['caption']['states']['redo']['camera'])
    after_paint(reopened);reopened.evaluate(MONITOR,None)
    visible=reopen_content(w.native.native_elements(reopened))
    faults=reopen_differences(saved,visible)
    disk_after=reopen_content(disk_obj(q).values())
    if disk_after!=saved:faults.append({'check':'OPFS content changed while reopening'})
    painted={}
    for lane,row in raw.items():
        before=row['states']['redo'];now=painted[lane]=after_snap(reopened,lane)
        if now['editing'] or now['nodeText']!=before['nodeText'] or now['bound']!=before['bound']:
            faults.append({'lane':lane,'check':'Saved text or reciprocal bindings changed'})
        for color in ['source','target','wire']+(['caption'] if lane=='caption' else []):
            a,b=before['ink'][color],now['ink'][color]
            if not a or not b or any(not close(a[k],b[k],2.3) for k in ['l','r','top','bottom','cx','cy']):
                faults.append({'lane':lane,'check':color+' paint changed','before':a,'reopened':b})
    data={'path':fit_board_path(case),'splitRendererRemounted':split,'saved':saved,'reopened':visible,
        'nativePaint':painted,'failures':faults}
    file=case+'-reopened.json'
    (q.out/file).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
    q.p.screenshot(path=q.out/(case+'-reopened.png'),animations='allow')
    return file,faults

def after_edit(q,case):
    side,method,grow,mode,location=AFTER[case]
    expected={e['id'] for e in fixture(case)['elements']}
    q.prefs({'autoFitAfterEdit':False,'autoFitTyping':False,'lensEnabled':False})
    q._qa_fit_case=case;q.open_seeded(fit_board_title(case),expected)
    frame_primary_rails(q)
    native_caption_setup(q);add_font_controls(q,side)
    if location=='managed':optimize_caption_setup(q)
    assert ready_scene(disk_obj(q),case)
    q.prefs({'autoFitAfterEdit':mode=='after','autoFitTyping':mode=='live','lensEnabled':False,'fitPaddingEm':.8})
    prefs=q.read_stored(h.PROFILE)['settings']
    assert prefs['autoFitAfterEdit']==(mode=='after') and prefs['autoFitTyping']==(mode=='live')
    return measure_after_edit(q,case,side,method,grow,mode,location)

def measure_after_edit(q,case,side,method,grow,mode,location):
    surface=q.p;unrelated=None
    if location=='split':
        q.ui('Plan','tab');h.eventually(lambda:'pixel-size-witness' in q.els(),8)
        unrelated=q.disk(w.BOARD)
        surface=open_after_split(q,case)
        h.eventually(lambda:surface.evaluate('()=>{const s='+N+""".getAppState(),r=document.querySelector('.excalidraw__canvas-wrapper canvas')?.getBoundingClientRect();
          return !!r && s.width>150 && s.height>150 && Math.abs(r.width-s.width)<2 && Math.abs(r.height-s.height)<2;}"""),5)
        surface.evaluate('()=>{const a='+N+';const s=a.getAppState(),z=Math.min(.60,(s.width-26)/810);a.updateScene({appState:{zoom:{value:z},scrollX:s.width/2/z-705,scrollY:s.height/2/z-450},captureUpdate:"NEVER"})}')
        after_paint(surface)
    try:
        surface.evaluate(MONITOR,None)
        raw={}
        lanes=['plain','caption'] if case==STOCK_AFTER else ['caption']
        for lane in lanes:
            raw[lane]=after_lane(q,surface,case,lane,side,method,grow)
            (q.out/(case+'-observed.json')).write_text(json.dumps(raw,indent=2,ensure_ascii=False)+'\n')
        control=after_errors(raw['plain'],'plain',side,grow,True) if 'plain' in raw else []
        labelled=after_errors(raw['caption'],'caption',side,grow,mode in ('after','live') and not h.PARAM.baseline,live=mode=='live')
        if location=='split':
            assert q.disk(w.BOARD)==unrelated,'Right-tile fit changed the left board'
            def persisted():
                saved=disk_obj(q);visible={e['id']:e for e in w.native.native_elements(surface)}
                return set(saved)==set(visible) and all(
                    saved[k].get(field)==visible[k].get(field) for k in saved for field in
                    ['x','y','width','height','points','originalText','text','startBinding','endBinding','boundElements','customData'])
            h.eventually(persisted,14)
        else:h.eventually(lambda:disk_matches(q),14)
        reopened=None;reopen_failures=[]
        if not h.PARAM.baseline and not (control or labelled) and (case==STOCK_AFTER or location=='split'):
            reopened,reopen_failures=reopen_after_fit(q,surface,case,raw)
            if unrelated is not None and q.disk(w.BOARD)!=unrelated:
                reopen_failures.append({'check':'Reopening the right-tile file changed the left file'})
        if control:status='BLOCKED' if h.PARAM.baseline else 'FAIL'
        elif h.PARAM.baseline:status='NOT_REPRODUCED' if labelled else 'REPRODUCED'
        else:status='FAIL' if labelled or reopen_failures else 'PASS'
        return status,{'fixturePath':fit_board_path(case),'surface':location,'side':side,'closeMethod':method,'afterEdit':mode=='after',
            'liveFit':mode=='live','plainControlFailures':control,'labelledFailures':labelled,'firstClosedFrames':len(raw['caption']['trace']['firstClosedFrames']),
            'oneUndoRedo':set(raw['caption']['states'])=={'initial','after','undo','redo'},'finalOPFS':True,
            'reopenEvidence':reopened,'postRedoReopenFailures':reopen_failures,
            'leftFileUnchanged':unrelated is not None and q.disk(w.BOARD)==unrelated,'frameEvidence':case+'-observed.json'}
    finally:
        if location=='split':
            remaining=after_split_frame(q)
            if remaining:close_after_split(q,remaining)
            q._qa_fit_case=None


def one(q,name):
    if getattr(q,'_qa_fit_case',None):
        q.ui('Plan','tab');h.eventually(lambda:ready_scene(q.els()),8);q._qa_fit_case=None
    side=name.rsplit('-',1)[1];q.prefs();frame_primary_rails(q)
    custom=name in CUSTOM;factor=1.5 if custom else 1.25;variant='150pct' if custom else 'default'
    h.eventually(lambda:ready_scene(q.els()),10);stored=disk_obj(q);assert ready_scene(stored) and stored['manual-caption']['containerId']=='caption-wire'
    assert all('customData' not in e or not e['customData'] for e in stored.values()),'Fixture must use manual, never organizer-stamped arrows'
    native_caption_setup(q);prefs={}
    if custom:
        if h.PARAM.baseline:raise ValueError('Custom percentage belongs only to the new package')
        prefs=configure_scale(q)
        add_font_controls(q,side)
    q.p.evaluate(MONITOR,None)
    plain=exercise_lane(q,'plain',side,variant);control=errors(plain,'plain',side,scale=factor,require_font=custom)
    labelled=exercise_lane(q,'caption',side,variant);fault=errors(labelled,'caption',side,plain,scale=factor,require_font=custom)
    # Snapshot the actual final disk state only after the before-pointer reads.
    h.eventually(lambda:disk_matches(q),14)
    result={'verifiedSavedFixture':True,'captionReauthoredWithNativeWYSIWYGAndReopened':True,'verifiedFinalOPFS':True,'side':side,'expectedScaleFactor':factor,'actualSettings':prefs,'plainControlFailures':control,'labelledFailures':fault,'plain':plain,'labelled':labelled}
    (q.out/(name+'-frames.json')).write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
    if control:return ('BLOCKED' if h.PARAM.baseline else 'FAIL'),result
    return ('REPRODUCED' if fault else 'NOT_REPRODUCED') if h.PARAM.baseline else ('FAIL' if fault else 'PASS'),result

def run(page,ax,disk,out,report,passed,reference,navigation_idle,desktop_cdp=None):
    store=next(p for p in page.context.pages if p.url.startswith(reference+'workspace-picker.html'));q=h.Session(page,ax,disk,out,report,store,desktop_cdp);report['platform']=page.evaluate('navigator.platform');report['cases']={}
    q._qa_native_caption_boards=set()
    # Settings fields, caption authoring, split clicks and captures must
    # agree with the actual window for the entire native journey.
    with h.physical_viewport(q,'nativeCaptionViewport'):
        run_cases(q,out,report,passed)

def run_cases(q,out,report,passed):
    for name in h.PARAM.cases:
        try:
            if name in AFTER:
                status,evidence=after_edit(q,name)
                report['cases'][name]={'status':status,**evidence}
                print(status,name,flush=True);h.write(report);continue
            status,r=(one_fit if name in FIT+MANAGED else one)(q,name)
            report['cases'][name]={'status':status,'factor':r['expectedScaleFactor'],'settings':r['actualSettings'],'plainControlFailures':r['plainControlFailures'],'labelledFailures':r['labelledFailures'],'frameEvidence':name+'-frames.json','beforePointer':True,'nativeCanvasPixelRead':True,'finalOPFS':True}
            if name in FIT+MANAGED:report['cases'][name].update(chord=r['fitChord'],fixturePath=r['fixturePath'],exactOldSkipObserved=r['exactOldSkipObserved'],genuineOptimizeProvenance=r['genuineOptimizeProvenance'],
              singleNativeUndoRedo=r['singleNativeUndoRedo'],baselineCaptionOPFSUnchanged=r['baselineCaptionOPFSUnchanged'])
        except Exception as exc:
            status='FAIL' if isinstance(exc,ProductFailure) else 'BLOCKED';report['cases'][name]={'status':status,'reason':str(exc)[:800],'where':traceback.format_exc().splitlines()[-7:]}
            try:q.p.screenshot(path=out/('blocked-'+name+'.png'))
            except Exception:pass
            # A setup error must not strand the next independent synthetic
            # board behind an open Settings sheet or an editing textarea.
            try:q.close_settings();q.key('Escape');q.paint()
            except Exception:pass
        print(status,name,flush=True);h.write(report)
    statuses=[r['status'] for r in report['cases'].values()]
    if 'BLOCKED' in statuses:report['result']='BLOCKED'
    elif h.PARAM.baseline:report['result']='REPRODUCED' if all(s=='REPRODUCED' for s in statuses) else 'NOT_REPRODUCED'
    else:report['result']='PASS' if all(s=='PASS' for s in statuses) else 'FAIL'
    if report['result'] in ('REPRODUCED','PASS'):passed('Unlabelled controls and saved labelled-arrow Scale/Fit observations completed without uncaught page errors or unexpected fixture requests')
    h.write(report)
h.run=run
h.TESTS.update(dict.fromkeys(BASE+CUSTOM,one));h.TESTS.update(dict.fromkeys(FIT+MANAGED,one_fit));h.TESTS.update(dict.fromkeys(AFTER,after_edit))

if __name__=='__main__':
    if not any(k=='--only' or k.startswith('--only=') or k=='--cases' or k.startswith('--cases=') for k in sys.argv):
        # The managed cases need a clean fixture with real Optimize provenance.
        sys.argv+=['--only',','.join(BASE+FIT+[STOCK_AFTER] if '--baseline' in sys.argv else IDS)]
    rc=h.main(native_settings=True)
    if h.PARAM.baseline:
        report=json.loads((h.PARAM.out/'observations.json').read_text());print('Official baseline classification:',report['result'],flush=True);sys.exit(0 if report['result']=='REPRODUCED' else 1)
    sys.exit(rc)
