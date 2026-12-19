#!/usr/bin/env python3
"""Independent installed-browser regression: physical Option+C/E on a saved manual labelled edge.
Use --baseline --version 0.8.0 on the official old ZIP. A baseline can be REPRODUCED,
NOT_REPRODUCED or BLOCKED; never count a setup failure as a reproduction or a passing fix.
Same CLI as v081-gestures.py; --hosted uses the real deployed Excalidraw website.
Only synthetic drawings. No product resize function is called or monkeypatched.
"""
import importlib.util,json,math,sys,time,traceback
from pathlib import Path
HERE=Path(__file__).resolve().parent
sp=importlib.util.spec_from_file_location('independent_resize_support',HERE/'v081-gestures.py');h=importlib.util.module_from_spec(sp);sys.modules[sp.name]=h;sp.loader.exec_module(h)
w,N=h.w,h.N; h.TESTS.clear()
IDS=['resize-manual-source','resize-manual-target']
DARK='#183754'; WIRE='#0b7753'; PIGMENT='#aa176f'; BOX='#f6cf83'; END='#a9dce6'
def fixture():
    es=[]
    for i,(name,cy) in enumerate([('plain',270),('caption',540)]):
        a=h.shape(33+i,name+'-source',320,cy-52,'rectangle',240,104);b=h.shape(43+i,name+'-target',906,cy-48,'ellipse',180,96)
        a.update(strokeColor=DARK,backgroundColor=BOX,strokeWidth=2);b.update(strokeColor=DARK,backgroundColor=END,strokeWidth=2)
        edge=h.arrow(a,b,name+'-wire');edge.update(strokeColor=WIRE,strokeWidth=3,roughness=0)
        es.extend([a,b,edge])
        if name=='caption':
            t=h.rectangle(51);v='Drifts east';wid=91;hei=27.6;mid=(edge['x']*2+edge['points'][-1][0])/2
            t.update(id='manual-caption',type='text',x=mid-wid/2,y=cy-hei/2,width=wid,height=hei,text=v,originalText=v,fontSize=24,fontFamily=2,lineHeight=1.15,textAlign='center',verticalAlign='middle',autoResize=True,containerId=edge['id'],strokeColor=PIGMENT,backgroundColor='transparent')
            edge['boundElements']=[{'type':'text','id':t['id']}];es.append(t)
    for i,e in enumerate(es): e['index']='a'+'0123456789'[i];e['versionNonce']=800+i
    return h.scene(es)

def seed(s):
    # Observe only three shortcuts in this disposable synthetic tab, before
    # the extension's document_idle capture handler can consume them.
    s.context.add_init_script("""(()=>{if(location.hostname!=='excalidraw.com')return;
      const keys=[],moves={n:0};window.__qaResizeInput={keys,moves,early:true};
      for(const t of ['pointermove','pointerdown','pointerup'])window.addEventListener(t,e=>{if(e.isTrusted)moves.n++},{capture:true,passive:true});
      window.addEventListener('keydown',e=>{if(e.isTrusted&&['KeyE','KeyC','KeyZ'].includes(e.code)&&(e.altKey||e.ctrlKey||e.metaKey))keys.push([e.code,e.altKey,e.ctrlKey,e.metaKey,e.shiftKey])},{capture:true,passive:true});})()""")
    s.evaluate('''async ([path,scene])=>{const d=await RevWorkspaceCore.Database.open();try{const m=await RevWorkspaceCore.Manager.open(d),old=await m.read(path);await m.save(path,scene,old.revision)}finally{d.db.close()}}''',[w.BOARD,fixture()])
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
  const q={t:performance.now(),a:shape(a),b:shape(b),start:arr(w.points[0]),end:arr(w.points.at(-1)),points:w.points.map(arr),
    bound:[w.startBinding?.elementId,w.endBinding?.elementId,bound(a),bound(b)],
    anchor:[w.startBinding?.fixedPoint,w.endBinding?.fixedPoint],modes:[w.startBinding?.mode,w.endBinding?.mode],
    caption:lane==='caption'?{id:t.id,text:t.originalText,box:shape(t),owner:t.containerId,reciprocal:(w.boundElements||[]).some(ref=>ref.type==='text'&&ref.id===t.id)}:null,
    camera:[s.zoom.value,s.scrollX,s.scrollY],pointer:window.__qaResizeInput.moves.n};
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
 window.__qaResize={snap,arm};return base;
}"""

def perf(q):return q.p.evaluate('performance.now()')
def disk_obj(q):
    return {e['id']:e for e in q.disk()['elements'] if not e.get('isDeleted')}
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
    codes={'Alt+e':'KeyE','Alt+c':'KeyC','Mod+z':'KeyZ','Mod+Shift+z':'KeyZ'};assert any(e[0]==codes[key] and (e[1] if key.startswith('Alt') else (e[2] or e[3])) for e in v['keyEvents']),(key,v['keyEvents'])
    return v

def exercise_lane(q,lane,side):
    q.pick(lane+'-'+side);q.paint();q.p.wait_for_timeout(110);base=q.p.evaluate('l=>__qaResize.snap(l)',lane)
    assert base['ink']['source'] and base['ink']['target'] and base['ink']['wire'],('Native initial geometry not visible',lane,base['ink'])
    if lane=='caption':assert base['ink']['caption'] and base['ink']['caption']['n']>=22,('No actual native caption ink',base)
    else:assert not base['ink']['caption']
    q.p.screenshot(path=q.out/('resize-'+side+'-'+lane+'-before.png'),animations='allow')
    states={'initial':base};traces={};field='a' if side=='source' else 'b'
    for name,key in [('grow','Alt+e'),('shrink','Alt+c'),('undo','Mod+z'),('redo','Mod+Shift+z')]:
        # Refuse to turn an unrelated history item into purported resize proof.
        if name=='undo' and not any(abs(states['initial'][field][2]-states[x][field][2])>1 for x in ('grow','shrink')):break
        trace=stage(q,lane,side,key,'resize-'+side+'-'+lane+'-'+name)
        traces[name]=trace;states[name]=trace['after']
    return {'states':states,'traces':traces}

def camera_equal(a,b):
    return all(abs(x-y)<.02 for x,y in zip(a,b))
def errors(row,lane,side,reference=None):
    states=row['states'];start=states['initial'];f='a' if side=='source' else 'b';pos='start' if f=='a' else 'end';pixel='l' if f=='a' else 'r';problems=[]
    def bad(t,msg,val):problems.append({'stage':t,'check':msg,'actual':val})
    for n,factor in [('grow',1.25),('shrink',1),('undo',1.25),('redo',1)]:
        if n not in states:bad(n,'gesture or undo/redo not performed because no resize landed',None);continue
        s=states[n];ex=start[f][2]*factor
        if not close(s[f][2],ex,.6):bad(n,'selected node must resize to requested width',[s[f][2],ex])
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
    if getattr(q,'_qa_caption_ready',False):return
    edge=q.els()['caption-wire'];a,b=edge['points'][0],edge['points'][-1];x=edge['x']+(a[0]+b[0])/2;y=edge['y']+(a[1]+b[1])/2
    q.p.mouse.dblclick(*q.xy(x,y));area=q.p.locator('textarea.excalidraw-wysiwyg');area.wait_for(timeout=5500)
    assert area.input_value()=='Drifts east',('Failed to open pre-existing native arrow caption',area.input_value())
    q.key('Mod+a');q.p.keyboard.insert_text('Drifts east.');q.key('Backspace');q.key('Escape');area.wait_for(state='detached',timeout=5500)
    e=q.els()['manual-caption'];assert e['containerId']=='caption-wire' and e['originalText']=='Drifts east'
    def match():
        l=disk_obj(q).get('manual-caption',{});return l.get('originalText')=='Drifts east' and all(l.get(k)==e.get(k) for k in ['x','y','width','height'])
    h.eventually(match,14);q.ui('Scratch','tab');h.eventually(lambda:'caption-wire' not in q.els(),7);q.ui('Plan','tab');h.eventually(lambda:'caption-wire' in q.els(),8)
    q.p.evaluate('()=>'+N+'.updateScene({appState:{zoom:{value:1},scrollX:0,scrollY:0},captureUpdate:"NEVER"})');q.paint();q._qa_caption_ready=True

def one(q,name):
    side=name.rsplit('-',1)[1];q.prefs();q.p.evaluate('()=>'+N+'.updateScene({appState:{zoom:{value:1},scrollX:0,scrollY:0},captureUpdate:"NEVER"})');q.paint()
    expected={e['id'] for e in fixture()['elements']};h.eventually(lambda:set(q.els())==expected,10);stored=disk_obj(q);assert set(stored)==expected and stored['manual-caption']['containerId']=='caption-wire'
    assert all('customData' not in e or not e['customData'] for e in stored.values()),'Fixture must use manual, never organizer-stamped arrows'
    native_caption_setup(q);q.p.evaluate(MONITOR,None)
    plain=exercise_lane(q,'plain',side);control=errors(plain,'plain',side)
    labelled=exercise_lane(q,'caption',side);fault=errors(labelled,'caption',side,plain) if not control else []
    # Snapshot the actual final disk state only after the before-pointer reads.
    def persisted():
        ds=disk_obj(q);now=q.els()
        if set(ds)!=set(now):return False
        for id in ds:
            for k in ['x','y','width','height','points','text','originalText','containerId','startBinding','endBinding']:
                if ds[id].get(k)!=now[id].get(k):return False
        return True
    h.eventually(persisted,14)
    result={'verifiedSavedFixture':True,'captionReauthoredWithNativeWYSIWYGAndReopened':True,'verifiedFinalOPFS':True,'side':side,'plainControlFailures':control,'labelledFailures':fault,'plain':plain,'labelled':labelled}
    (q.out/(name+'-frames.json')).write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
    if control:return 'BLOCKED',result
    return ('REPRODUCED' if fault else 'NOT_REPRODUCED') if h.PARAM.baseline else ('FAIL' if fault else 'PASS'),result

def run(page,ax,disk,out,report,passed,reference,navigation_idle):
    store=next(p for p in page.context.pages if p.url.startswith(reference+'workspace-picker.html'));q=h.Session(page,ax,disk,out,report,store);report['platform']=page.evaluate('navigator.platform');report['cases']={}
    for name in h.PARAM.cases:
        try:
            status,r=one(q,name)
            report['cases'][name]={'status':status,'plainControlFailures':r['plainControlFailures'],'labelledFailures':r['labelledFailures'],'frameEvidence':name+'-frames.json','beforePointer':True,'nativeCanvasPixelRead':True,'finalOPFS':True}
        except Exception as exc:
            status='BLOCKED';report['cases'][name]={'status':status,'reason':str(exc)[:800],'where':traceback.format_exc().splitlines()[-7:]}
            try:q.p.screenshot(path=out/('blocked-'+name+'.png'))
            except Exception:pass
        print(status,name,flush=True);h.write(report)
    statuses=[r['status'] for r in report['cases'].values()]
    if 'BLOCKED' in statuses:report['result']='BLOCKED'
    elif h.PARAM.baseline:report['result']='REPRODUCED' if 'REPRODUCED' in statuses else 'NOT_REPRODUCED'
    else:report['result']='PASS' if all(s=='PASS' for s in statuses) else 'FAIL'
    if report['result'] in ('REPRODUCED','PASS'):passed('Both unlabelled controls and saved manual labelled-arrow observations completed with no uncaught page errors or unexpected fixture requests')
    h.write(report)
h.run=run
h.TESTS.update(dict.fromkeys(IDS,one))

if __name__=='__main__':
    if '--baseline' in sys.argv and not any(k=='--only' or k.startswith('--only=') or k=='--cases' or k.startswith('--cases=') for k in sys.argv):sys.argv+=['--only',','.join(IDS)]
    rc=h.main()
    if h.PARAM.baseline:
        report=json.loads((h.PARAM.out/'observations.json').read_text());print('Official baseline classification:',report['result'],flush=True);sys.exit(0 if report['result']=='REPRODUCED' else 1)
    sys.exit(rc)
