#!/usr/bin/env python3
"""Mac-only exact-installed Command key-up batch gate.

Default: real Quartz cghidEventTap events in a disposable official Mac runner.
--cdp: separate browser-trusted Playwright comparator on that same platform.
Synthetic boards only. No staging API, settings mutation, real account, user board,
OS permission changes, document event dispatch, or a retry of any selection click.
"""
import argparse
import base64
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import select
import struct
import subprocess
import sys
import time
from contextlib import contextmanager
from urllib.parse import urlsplit

HERE=Path(__file__).resolve().parent
GHOST='[data-exr-branch-preview]'
BODY='[data-exr-branch-ghost]:not([data-ghost-kind="arrow"]):not([data-ghost-kind="line"]) .exr-branch-ghost-ink'
NAMES=('batch','quick','repeat','escape','blur','pane','secondary','connector','rapid','immediate-undo','partial-ellipse')
SECONDARY='QA Held command other'
BATCH_CAPTION='qa-held-start-title'
ROUTE_GEOMETRY=('x','y','width','height','points')
UNDO=('holdCommand','zDown','zUp','releaseCommand')
REDO=('holdCommand','holdShift','zDown','zUp','releaseShift','releaseCommand')
QUICK_RIGHT=('holdCommand','rightDown','rightUp','releaseCommand')
QUICK_UP=('holdCommand','upDown','upUp','releaseCommand')
PLANS={
    'batch': [('holdCommand',),('rightDown','rightUp'),('rightDown','rightUp'),('upDown','upUp'),('releaseCommand',)],
    'quick': [('holdCommand','rightDown','rightUp','releaseCommand')],
    'repeat': [('holdCommand','rightDown'),('rightRepeat','rightRepeat'),('rightUp',),('releaseCommand',)],
    'escape': [('holdCommand','rightDown','rightUp'),('escapeDown','escapeUp'),('releaseCommand',)],
    'blur': [('holdCommand','rightDown','rightUp'),('firstTabDown','firstTabUp'),('releaseCommand',)],
    'pane': [('holdCommand','rightDown','rightUp'),('releaseCommand',)],
    'secondary': [('holdCommand','rightDown','rightUp'),('upDown','upUp'),('releaseCommand',)],
    'connector': [('holdCommand','holdControl','rightDown','rightUp'),('releaseControl','releaseCommand')],
    'rapid': [QUICK_RIGHT+QUICK_UP,UNDO,UNDO,REDO,REDO],
    'immediate-undo': [QUICK_RIGHT+UNDO,REDO],
}
KEYS={'holdCommand':'MetaLeft','releaseCommand':'MetaLeft','holdControl':'ControlLeft','releaseControl':'ControlLeft',
      'rightDown':'ArrowRight','rightRepeat':'ArrowRight','rightUp':'ArrowRight','upDown':'ArrowUp','upUp':'ArrowUp',
      'escapeDown':'Escape','escapeUp':'Escape','holdShift':'ShiftLeft','releaseShift':'ShiftLeft',
      'zDown':'KeyZ','zUp':'KeyZ','firstTabDown':'Digit1','firstTabUp':'Digit1'}
HID_KEYS={'MetaLeft':0x37,'ControlLeft':0x3b,'ArrowRight':0x7c,'ArrowUp':0x7e,'Escape':0x35,'ShiftLeft':0x38,
          'KeyZ':0x06,'Digit1':0x12}
ACTIVE_SCENARIOS=NAMES
ALL_KEYS=[*dict.fromkeys(KEYS.values()),'MetaRight','KeyH']
INIT="""(() => {
  const ownHost=location.origin==='https://excalidraw.com'&&location.pathname==='/'&&self===top;
  const editorSplit=location.protocol==='chrome-extension:'&&location.pathname==='/editor-pane.html'&&!location.hash&&self!==top;
  if(!ownHost&&!editorSplit)return;
  const keys=new Set("""+json.dumps(ALL_KEYS)+""");
  const empty=()=>({events:[],frames:[],lifecycle:[],sequence:0,armed:false});
  window.__qaHeldBranch=empty();
  for(const type of ['keydown','keyup'])window.addEventListener(type,e=>{
    const t=window.__qaHeldBranch;
    if(t.armed&&e.isTrusted&&keys.has(e.code)&&t.events.length<64){
      const row={type,code:e.code,repeat:e.repeat,meta:e.metaKey,ctrl:e.ctrlKey,
        alt:e.altKey,shift:e.shiftKey,visible:!document.hidden,sequence:++t.sequence};
      if(t.readInstant)Object.assign(row,t.readInstant(),{rendererTimeMs:performance.now()});
      t.events.push(row);
    }
  },{capture:true,passive:true});
  function note(e){
    const t=window.__qaHeldBranch;
    if(t.armed&&e.isTrusted&&t.lifecycle.length<32){
      t.lifecycle.push({type:e.type,visible:!document.hidden,focused:document.hasFocus(),sequence:++t.sequence,
                        ghostAtEvent:!!document.querySelector('[data-exr-branch-preview]')});
    }
  }
  for(const type of ['focus','blur'])window.addEventListener(type,e=>{
    if(e.target===window)note(e);
  },{capture:true,passive:true});
  document.addEventListener('visibilitychange',note,{capture:true,passive:true});
})();"""
G=None
H=None
CDP=False


def module(name,filename):
    s=importlib.util.spec_from_file_location(name,HERE/filename);m=importlib.util.module_from_spec(s)
    sys.modules[name]=m;s.loader.exec_module(m);return m


def board_name(label):
    return 'Plan' if label=='batch' else ('QA Held command '+label if label!='other' else SECONDARY)


def board_path(label):
    return G.w.BOARD if label=='batch' else board_name(label)+'.excalidraw'


def anchor_id(label):
    return 'qa-held-branch-'+label


def elements(label):
    a=G.shape(1,anchor_id(label),150 if label=='secondary-right' else 235,262,'rectangle',112,72)
    # Native History undoes the last backlink to an empty array, even
    # if the imported unbound shape used null. Seed the native canonical
    # value and keep exact authored geometry/bindings comparisons on replay.
    a['boundElements']=[]
    if label=='partial-ellipse':
        # Native Excalidraw pie sector: solid left half with a vertical painted
        # diameter. Right is intentionally the invisible side of the full oval.
        a.update(type='ellipse',y=182,width=132,height=84,arc={'start':math.pi/2,'sweep':math.pi},
                 backgroundColor='#cfb8ef',fillStyle='solid',strokeWidth=2,roughness=0)
    if label!='batch':return [a]
    t=G.rectangle(2);t.update(id=BATCH_CAPTION,type='text',x=254,y=285,width=74,height=26,
        text='Draft',originalText='Draft',containerId=a['id'],fontSize=20,fontFamily=2,
        verticalAlign='middle',textAlign='center',lineHeight=1.15,autoResize=True)
    a['boundElements']=[{'type':'text','id':t['id']}]
    return [a,t]


def seed(store):
    # The runner's fixture data includes exactly these independent linked boards.
    # Do not modify keyboard prefs or replace the open editor with a raw scene.
    if CDP:store.context.add_init_script(script=INIT)
    extra=tuple(l for l in ('other','secondary-right') if ('pane' if l=='other' else 'secondary') in ACTIVE_SCENARIOS)
    tail=[[board_name(l),G.scene(elements(l))] for l in (*ACTIVE_SCENARIOS,*extra) if l!='batch']
    store.evaluate("""async ([path,data,files])=>{
      const db=await RevWorkspaceCore.Database.open();
      try{
        const m=await RevWorkspaceCore.Manager.open(db),old=await m.read(path);
        await m.save(path,data,old.revision);
        for(const [name,scene] of files)await m.createFile(name,scene);
      }finally{db.db.close();}
    }""",[G.w.BOARD,G.scene(elements('batch')),tail])


def save_report(report,out):
    dst=out/'held-command-branch.json';tmp=dst.with_suffix('.tmp')
    tmp.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n');tmp.replace(dst)


class QuartzPlan:
    def __init__(self,binary,label):
        self.label=label;self.buffer=b'';self.index=0;self.finished=False
        self.process=subprocess.Popen([str(binary),label,str(H.PROC.pid),str(H.PARAM.browser)],
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        try:
            ack=self.read(5)
            assert ack=={'status':'READY','plan':label,'phases':len(PLANS[label]),
                         'tap':'cghidEventTap','exactExecutableAndPID':True},ack
        except Exception:
            self.close();raise

    def read(self,seconds):
        stop=time.monotonic()+seconds;pipe=self.process.stdout
        while b'\n' not in self.buffer:
            t=stop-time.monotonic()
            if t<=0 or not select.select([pipe],[],[],t)[0]:raise AssertionError('No bounded response from the owned Quartz program')
            data=os.read(pipe.fileno(),4096)
            if not data:raise AssertionError('The owned Quartz program stopped before attesting input')
            self.buffer+=data
            assert len(self.buffer)<16000,'Unexpected response size from fixed Quartz program'
        raw,self.buffer=self.buffer.split(b'\n',1)
        return json.loads(raw)

    def next(self):
        sequence=PLANS[self.label][self.index]
        self.process.stdin.write(b'\n');self.process.stdin.flush()
        receipt=self.read(5)
        assert receipt.get('status')=='POSTED' and receipt.get('phase')==self.index and receipt.get('tap')=='cghidEventTap' and receipt.get('exactExecutableAndPID') is True,receipt
        steps=receipt['events']
        assert tuple(e['event'] for e in steps)==sequence,receipt
        for event,step in zip(steps,sequence):
            assert (event['virtualKey']==HID_KEYS[KEYS[step]] and event['repeat']==(step=='rightRepeat')
                    and event['down']!=(step.startswith('release') or step.endswith('Up'))),receipt
        self.index+=1
        if self.index==len(PLANS[self.label]):
            end=self.read(5);assert end=={'status':'DONE','knownKeysReleased':True},end
            assert self.process.wait(timeout=3)==0
            self.finished=True
        return receipt

    def close(self):
        if not self.process.stdin.closed:self.process.stdin.close()
        # EOF is the abort signal, not permission to post into another app.
        if self.process.poll() is None:
            try:self.process.wait(timeout=13)
            except subprocess.TimeoutExpired:
                self.process.kill();self.process.wait(timeout=3)
                raise AssertionError('The fixed Quartz program did not acknowledge its fail-safe EOF')
        self.process.stdout.close()


class BrowserPlan:
    def __init__(self,p,label):
        self.p=p;self.label=label;self.index=0;self.held=set()
    def next(self):
        names={'MetaLeft':'Meta','ControlLeft':'Control','ShiftLeft':'Shift','KeyZ':'z'}
        # CDP keyboard events are renderer-trusted but do not operate native
        # Chrome accelerators. The separate blur comparator activates the
        # verified companion through Chrome's tab API while Meta stays down.
        phases=(PLANS['blur'][0],PLANS['blur'][-1]) if self.label=='blur' else PLANS[self.label]
        actions=phases[self.index]
        for step in actions:
            code=KEYS[step];key=names.get(code,code)
            if step.startswith('release') or step.endswith('Up'):
                self.p.keyboard.up(key);self.held.discard(key)
            else:self.p.keyboard.down(key);self.held.add(key)
        self.index+=1
        return {'transport':'trusted Playwright/CDP (not Quartz)','steps':actions}
    def close(self):
        try:
            if 'Meta' in self.held:
                # Abort a live draft before unwinding a failed fixture. It is
                # not a second attempt and cannot turn that failure into PASS.
                self.p.keyboard.press('Escape')
        finally:
            for key in ('Escape','z','ArrowUp','ArrowRight','Control','Shift','Meta'):
                if key in self.held:self.p.keyboard.up(key)


def compile_native():
    target=H.OWNED_ROOT/'mac-branch-batch-probe'
    cmd=['/usr/bin/xcrun','--sdk','macosx','swiftc','-O','-module-cache-path',str(target.parent/'swift-cache'),
         str(HERE/'mac-branch-batch-probe.swift'),'-o',str(target)]
    res=subprocess.run(cmd,capture_output=True,text=True,timeout=70)
    assert res.returncode==0,res.stderr[-1500:]
    return target


def key_event(trace,code,*,t='keydown',meta=True,ctrl=False,repeat=False,shift=False):
    return any((e['type'],e['code'],e['meta'],e['ctrl'],e['alt'],e['shift'],e['repeat'])==
               (t,code,meta,ctrl,False,shift,repeat) for e in trace)


def blur_handoff(trace):
    keys=trace['events']
    hold=next((row for row in keys if key_event([row],'MetaLeft')),None)
    first=next((row for row in keys if key_event([row],'ArrowRight')),None)
    if not hold or not first:return None
    assert hold['sequence']<first['sequence'] and hold['visible'] and first['visible'],keys
    release=next((row for row in keys if key_event([row],'MetaLeft',t='keyup',meta=False)),None)
    lost=[row for row in trace['lifecycle'] if row['sequence']>first['sequence'] and
          (release is None or row['sequence']<release['sequence'])]
    blur=next((row for row in lost if row['type']=='blur' and not row['focused']),None)
    hidden=next((row for row in lost if row['type']=='visibilitychange' and not row['visible']),None)
    if not blur or not hidden:return None
    start=min(blur,hidden,key=lambda x:x['sequence'])
    if any(row['type']=='keydown' and first['sequence']<row['sequence']<start['sequence'] for row in keys):
        raise AssertionError({'inputCouldHaveCanceledDraftBeforeBrowserBlur':keys,'firstLoss':start})
    assert start['ghostAtEvent'],{'ghostDisappearedBeforeTrustedForegroundLoss':start}
    return {'blur':blur,'hidden':hidden,'trustedCommandDown':hold,'trustedArrowDown':first,
            'firstForegroundLossSawLiveGhost':True}


def same_arc(first,second):
    # Native restore can round angles by one floating-point ULP. Keep the
    # precise before/after native invariant, but allow this at the OPFS seam.
    return first==second or (
        isinstance(first,dict) and isinstance(second,dict) and set(first)==set(second)=={'start','sweep'}
        and all(isinstance(first[k],(int,float)) and isinstance(second[k],(int,float))
                and math.isclose(first[k],second[k],rel_tol=0,abs_tol=1e-9) for k in ('start','sweep')))


def visible_arc_tip(a,wire):
    near=wire['points'][0];tip=[wire['x']+near[0],wire['y']+near[1]]
    cx,cy=a['x']+a['width']/2,a['y']+a['height']/2
    # The right-facing boundary in the fixture is the painted vertical
    # diameter. Tolerances allow the native gap but exclude the hidden rim.
    assert (wire.get('angle',0)==0 and abs(tip[0]-cx)<12 and abs(tip[1]-cy)<a['height']/2+4
            and a['x']+a['width']-tip[0]>a['width']*.3),{'startTip':tip,'paintedFlatDiameterX':cx}
    return {'nativeStartTip':tip,'paintedFlatDiameterX':cx,
            'rejectedFullEllipseRightEdgeX':a['x']+a['width'],'startBinding':wire['startBinding']}


def geometry_view(elements):
    # History replay legitimately refreshes version counters. Keep IDs, actual
    # native geometry, links, style, labels and custom authored data in the test.
    volatile={'version','versionNonce','updated','index'}
    return {k:{f:v for f,v in e.items() if f not in volatile} for k,e in elements.items()}


def drawing_deltas(trace):
    # A durable native app-state change (e.g. selecting a shape) can enable
    # Undo even with zero changes to drawing elements. Keep it in the receipt,
    # but never count it as a committed or reverted drawing.
    return [r for r in trace['durable'] if any(r[k] for k in ('added','removed','updated'))]


def assert_branch_delta(row,source,born,*,undo=False,remeasured_caption=None):
    plus,minus=('removed','added') if undo else ('added','removed')
    updated=set(row['updated'])
    # Only the source may change on commit. On Undo/Redo the pinned editor
    # may also report the bound caption it remeasured. The caller must first
    # prove that caption's text, geometry, styling and identity survived.
    permitted={source} if remeasured_caption is None else {source,remeasured_caption}
    assert set(row[plus])==set(born) and not row[minus] and source in updated and updated<=permitted,{
        'expectedSingleNativeDrawingDelta':{'sourceBacklinkUpdate':source,plus:sorted(born),
                                           'allowedRemeasuredCaption':remeasured_caption},
        'actual':row}


def assert_replayed_originals(expected,replayed,caption):
    # Preserve source, original z-order, content, bindings and every semantic
    # field; version, nonce, wall-clock stamp and fractional index are native
    # bookkeeping. The R12 Mac Undo matched exact bounds and the replayed
    # text pixels were identical. Allow only floating-point roundoff in the
    # remeasured caption's four layout values, not a visible displacement.
    assert list(expected)==list(replayed),{'expectedOriginalOrder':list(expected),'actual':list(replayed)}
    was,now=geometry_view(expected),geometry_view(replayed)
    a,b=was.pop(caption),now.pop(caption)
    fields=('x','y','width','height')
    previous={f:a.pop(f) for f in fields};current={f:b.pop(f) for f in fields}
    assert all(math.isclose(previous[f],current[f],rel_tol=0,abs_tol=1e-9) for f in fields),{
        'replayedCaptionGeometryChanged':caption,'before':previous,'after':current}
    assert a==b,{'replayedCaptionContentOrStyleChanged':caption,'before':a,'after':b}
    assert was==now,{'replayedOriginalSourceChanged':{'before':was,'after':now}}
    bookkeeping={k:{f:replayed[k].get(f) for f in ('version','versionNonce','updated','index')
                     if e.get(f)!=replayed[k].get(f)} for k,e in expected.items()}
    return {'captionId':caption,'boundsBefore':previous,'boundsAfter':current,
            'text':b['originalText'],'unchangedOriginalIds':list(expected),
            'bookkeepingUpdates':{k:v for k,v in bookkeeping.items() if v}}


def assert_projected_chain_replay(authored,replayed,projected):
    # History reattaches a restored arrow and a surviving arrow incident to
    # the updated box. Geometry may differ from its just-authored shape; the
    # only permitted change is the pinned native projection of that exact
    # earlier wire using the EXPECTED owners, not whatever the editor returned.
    assert list(authored)==list(replayed),{
        'replaySceneOrderChanged':{'expected':list(authored),'actual':list(replayed)}}
    expected,actual=geometry_view(authored),geometry_view(replayed)
    receipt={}
    def same_coords(want,got):
        if isinstance(want,list):
            return isinstance(got,list) and len(want)==len(got) and all(same_coords(a,b) for a,b in zip(want,got))
        return type(want) in (int,float) and type(got) in (int,float) and math.isfinite(want) and math.isfinite(got) and math.isclose(
            want,got,rel_tol=0,abs_tol=1e-9)
    for id,bounds in projected.items():
        assert id in expected and expected[id]['type']=='arrow' and set(bounds)==set(ROUTE_GEOMETRY),{
            'unexpectedProjectionTarget':id,'fields':list(bounds)}
        got={k:actual[id].get(k) for k in ROUTE_GEOMETRY}
        assert all(same_coords(bounds[k],got[k]) for k in ROUTE_GEOMETRY),{
            'nativeReplayDidNotMatchExpectedRoute':id,'expected':bounds,'actual':got}
        receipt[id]={'authored':{k:expected[id][k] for k in ROUTE_GEOMETRY},
                     'expectedNativeProjection':bounds,'observedReplay':got}
        expected[id].update(bounds)
        actual[id].update(bounds)  # only already-proven floating-point roundoff
    changed=[k for k in expected if expected[k]!=actual[k]]
    assert not changed,{'unexpectedReplayDrawingChanges':{k:{'expected':expected[k],'actual':actual[k]} for k in changed}}
    return receipt


def capture_css_png(page,session,destination,expected):
    def metrics():
        return page.evaluate('()=>[innerWidth,innerHeight,devicePixelRatio,visualViewport.scale]')
    before=metrics()
    assert before==[*expected,1,1],{'cdpScreenshotUnexpectedMetrics':before,'expectedCSS':expected}
    # Use the same CDP owner as the device-metrics override; specifically no
    # viewport clip. Playwright's Page.screenshot clip used another session
    # and R12 reset the renderer to its physical desktop after the first PNG.
    response=session.send('Page.captureScreenshot',{'format':'png','fromSurface':True,
                                                    'captureBeyondViewport':False})
    data=base64.b64decode(response['data'],validate=True)
    destination.write_bytes(data)
    assert data[:16]==b'\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR','Compositor did not return a PNG'
    measured=list(struct.unpack('>II',data[16:24]))
    after=metrics()
    assert before==after and measured==list(expected),{
        'cdpScreenshotChangedViewport':{'before':before,'after':after,'pngSize':measured,
                                        'expectedCSS':expected}}
    return {'capture':'owned CDP compositor surface without clip','viewportBefore':before,
            'viewportAfter':after,'pngCSSPixels':measured}


def trace_burst(rows,second):
    # Both user gestures must appear in the intended physical order inside a
    # single phase. Platform suppression of an Arrow keyup isn't a missing
    # second Command release. No other magic readiness event is sampled.
    wanted=[('keydown','MetaLeft',True),('keydown','ArrowRight',True),
            ('keyup','MetaLeft',False),('keydown','MetaLeft',True),
            ('keydown',second,True),('keyup','MetaLeft',False)]
    actual=[e for e in rows if e['code']=='MetaLeft' or e['type']=='keydown' and e['code'] in ('ArrowRight',second)]
    assert [(e['type'],e['code'],e['meta']) for e in actual]==wanted,actual
    assert all(not any(e[k] for k in ('ctrl','shift','alt','repeat')) for e in actual),actual
    a,first_release,second_press=actual[1],actual[2],actual[4]
    delta=second_press['rendererTimeMs']-first_release['rendererTimeMs']
    assert delta>=0,actual
    return {'firstArrow':a,'firstCommandRelease':first_release,'secondKey':second_press,
            'deliveredMsBetweenReleaseAndSecondKey':delta,
            'interveningTestOrRendererReadinessGate':False}


def links_on_chain(before,after,source):
    born={k:e for k,e in after.items() if k not in before}
    assert set(before)<=set(after) and len(born)==4
    links=[e for e in born.values() if e['type']=='arrow']
    assert len(links)==2 and all((e.get('endBinding') or {}).get('elementId') in born for e in links)
    start=lambda e:(e.get('startBinding') or {}).get('elementId')
    end=lambda e:e['endBinding']['elementId']
    first=[e for e in links if start(e)==source]
    assert len(first)==1,{'expectedOnlyTheFirstWireFromTheOriginalSource':links}
    a=first[0];b=next(e for e in links if e['id']!=a['id']);kid,endkid=end(a),end(b)
    assert start(b)==kid and kid!=endkid,{'secondWireMustUseFirstCommittedSelection':links}
    assert born[kid]['type']==born[endkid]['type']=='rectangle'
    return a,kid,b,endkid


def ghost(surface):
    return surface.evaluate("""([root,body])=>{
      const read=r=>[r.x,r.y,r.width,r.height], groups=[...document.querySelectorAll(root)];
      return {groups:groups.length,items:groups.flatMap(g=>[...g.querySelectorAll('[data-exr-branch-ghost]')]
        .map(e=>e.dataset.ghostKind??null)),bodies:groups.flatMap(g=>[...g.querySelectorAll(body)].map(p=>{
          const style=getComputedStyle(p),svg=p.closest('svg'),s=getComputedStyle(svg);
          const b=p.getBBox(), c=svg.querySelector('.exr-branch-ghost-camera');
          const m=c.getScreenCTM().inverse().multiply(p.getScreenCTM());
          const points=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]]
            .map(([x,y])=>new DOMPoint(x,y).matrixTransform(m));
          const X=points.map(v=>v.x),Y=points.map(v=>v.y),l=Math.min(...X),t=Math.min(...Y);
          return {screen:read(p.getBoundingClientRect()),world:[l,t,Math.max(...X)-l,Math.max(...Y)-t],
            visible:style.visibility==='visible'&&s.display!=='none'&&Number(s.opacity)>0&&p.getBoundingClientRect().width>1};
        })),viewport:[innerWidth,innerHeight]};
    }""",[GHOST,BODY])


def check_figure(before_png,ghost_png,g):
    from PIL import Image,ImageChops
    base=Image.open(before_png).convert('RGB');draft=Image.open(ghost_png).convert('RGB')
    assert base.size==draft.size==tuple(g['viewport']),(base.size,draft.size,g['viewport'])
    out=[]
    for body in g['bodies']:
        px,py,w,h=body['screen'];l,t,r,b=(round(px),round(py),round(px+w),round(py+h))
        assert body['visible'] and 0<l<r<base.width and 0<t<b<base.height,body
        crop=ImageChops.difference(base.crop((l,t,r,b)),draft.crop((l,t,r,b)))
        changed=sum(1 for pixel in crop.getdata() if max(pixel)>18)
        assert changed>=60,{'ghostBodyIsNotVisiblyPainted':body,'changedPixels':changed}
        out.append({'screenBoxCSS':body['screen'],'worldBox':body['world'],'changedPixels':changed})
    return out


def geometric_graph(before,after,source,sides,selection,*,arrow_first=False,kind='rectangle'):
    assert set(before)<=set(after),{'removedOriginalNativeElements':sorted(set(before)-set(after))}
    assert all(after[k]==e for k,e in before.items() if k!=source),'The remaining native scene changed'
    born={k:v for k,v in after.items() if k not in before}
    arrows=[e for e in born.values() if e.get('type')=='arrow'];bodies={k:e for k,e in born.items() if e.get('type')==kind}
    assert len(born)==2*len(sides) and len(arrows)==len(bodies)==len(sides),born
    marks=[];topology=[]
    # A brand-new native child may add a backlink, but the original rectangle
    # and any bound label must otherwise retain their position and styling.
    source_before,source_after=before[source],after[source]
    keep=('type','x','y','width','height','angle','strokeColor','backgroundColor','fillStyle','strokeWidth')
    assert all(source_before.get(k)==source_after.get(k) for k in keep)
    assert all(b in (source_after.get('boundElements') or []) for b in (source_before.get('boundElements') or []))
    def backlinks(e,wire):
        return sum(x.get('id')==wire and x.get('type')=='arrow' for x in (e.get('boundElements') or []))
    taken=set()
    a=after[source]
    for wire in arrows:
        assert (wire.get('startBinding') or {}).get('elementId')==source,wire
        target=(wire.get('endBinding') or {}).get('elementId')
        assert target in bodies and target not in taken and wire.get('endArrowhead')=='arrow',wire
        child=bodies[target];taken.add(target)
        assert backlinks(a,wire['id'])==backlinks(child,wire['id'])==1,wire
        assert len(child.get('boundElements') or [])==1,child
        if child['x']>a['x']+a['width']:direction='right'
        elif child['y']+child['height']<a['y'] and child['x']<=a['x']+a['width'] and child['x']+child['width']>=a['x']:direction='up'
        else:raise AssertionError({'childOutsideRequestedDirection':child,'source':a})
        marks.append(direction)
        topology.append({'sourceId':source,'destinationId':target,'connectorId':wire['id'],
            'direction':direction,'destinationBox':[child[k] for k in ('x','y','width','height')],
            'startBinding':wire['startBinding'],'endBinding':wire['endBinding']})
    assert sorted(marks)==sorted(sides),(marks,sides)
    right=[e['destinationBox'] for e in topology if e['direction']=='right']
    if len(right)>1:
        assert max(e[0] for e in right)-min(e[0] for e in right)<.5,right
    for i,a in enumerate(topology):
        x,y,w,h=a['destinationBox']
        for b in topology[:i]:
            X,Y,W,L=b['destinationBox']
            assert x>=X+W-.25 or X>=x+w-.25 or y>=Y+L-.25 or Y>=y+h-.25,(a,b)
    pick=next((e for e in topology if e['direction']==sides[-1] and
               selection==[e['connectorId'] if arrow_first else e['destinationId']]),None)
    assert pick is not None,{'unexpectedFinalSelection':selection,'topology':topology}
    return topology


class Journey:
    def __init__(self,q,reference,report):
        self.q=q;self.p=q.p;self.reference=reference;self.report=report
        self.browser=q.p.context;self.store=q.store;self.fixture_report=report['cases']
        self.binary=None
    def tabs(self):
        tabs=self.store.evaluate("""async()=> (await chrome.tabs.query({windowType:'normal'}))
          .map(({id,windowId,index,active})=>({id,windowId,index,active})).sort((a,b)=>a.index-b.index)""")
        assert len(tabs)==2 and len({t['windowId'] for t in tabs})==1 and sum(t['active'] for t in tabs)==1,tabs
        return tabs
    def active(self):return next(t['id'] for t in self.tabs() if t['active'])
    def focus(self):
        return self.p.evaluate("""()=>({visible:!document.hidden,focused:document.hasFocus(),
          canvas:!!document.activeElement?.matches('.excalidraw,.excalidraw canvas.interactive'),
          activeTag:document.activeElement?.tagName})""")
    def activate_owned_tab(self,old,new):
        assert {old,new}=={self.editor,self.sentinel}
        return self.store.evaluate("""async ([old,dest])=>{
          const rows=await chrome.tabs.query({windowType:'normal'});
          const a=rows.find(t=>t.id===old),b=rows.find(t=>t.id===dest);
          if(rows.length!==2||!a?.active||!b||b.active||a.windowId!==b.windowId)
            throw Error('The two verified disposable tabs no longer own this window');
          const activated=await chrome.tabs.update(dest,{active:true});
          if(activated.id!==dest||!activated.active||activated.windowId!==a.windowId)
            throw Error('Chrome did not acknowledge activation of the owned companion/editor tab');
          return {transport:'Chrome native tab activation',tabId:activated.id,windowId:activated.windowId,active:true};
        }""",[old,new])
    def await_tab_focus(self,on_companion,evidence,field):
        wanted=self.sentinel if on_companion else self.editor
        def observed():
            tabs=self.tabs();active=next(t['id'] for t in tabs if t['active'])
            editor=self.focus()
            companion=self.store.evaluate('()=>({visible:!document.hidden,focused:document.hasFocus()})')
            state={'tabs':tabs,'activeTab':active,'editor':editor,'companion':companion}
            evidence[field]=state
            fore,back=(companion,editor) if on_companion else (editor,companion)
            if active==wanted and fore['visible'] and fore['focused'] and not back['visible'] and not back['focused']:
                return state
        try:return G.eventually(observed,6)
        except AssertionError as e:
            raise AssertionError({'expectedRealForegroundTab':wanted,'actual':evidence.get(field)}) from e
    def pick(self,label):
        q=self.q;e=q.els()[anchor_id(label)]
        at=q.xy(e['x']+e['width']*.24,e['y']+e['height']*.25)
        assert self.p.evaluate("p=>!!document.elementFromPoint(...p)?.closest('.excalidraw canvas.interactive')",at),at
        self.p.mouse.click(*at)
        G.eventually(lambda:q.selected(anchor_id(label)),5)
        state=self.focus()
        # Delineate fixture focus setup from blur/pane assertions. There is
        # still exactly one actual click on the selected synthetic source.
        if not state['canvas']:
            self.p.locator('.excalidraw').first.focus(timeout=3200)
        G.eventually(lambda:all(self.focus()[k] for k in ('visible','focused','canvas')),5)
        return {'clickViewportCSS':at,'originalFocus':state,'readyFocus':self.focus()}
    def history(self):
        return {n:G.node_value(self.q,n,'button',
            "return this.disabled===true||this.getAttribute('aria-disabled')==='true'") for n in ('Undo','Redo')}
    def saved(self,label,es):
        expect=set(es)
        def ready():
            disk={e['id']:e for e in self.q.disk(board_path(label))['elements'] if not e.get('isDeleted')}
            fields=('type','x','y','width','height','points','containerId','boundElements','startBinding','endBinding','originalText')
            return (set(disk)==expect and all(same_arc(es[k].get('arc'),v.get('arc'))
                and all(es[k].get(f)==v.get(f) for f in fields) for k,v in disk.items())
                and self.q.saved_or_issue()=='Saved locally')
        G.eventually(ready,14);return self.q.disk(board_path(label))
    def type_prior_caption(self):
        # Imported hard-coded glyph bounds aren't necessarily what this Mac's
        # fonts lay out. Native history correctly remeasures a bound caption on
        # replay. Establish geometry through an actual independent text edit,
        # then require the exact same caption, bounds and ID after one Undo.
        q=self.q;source=anchor_id('batch');caption=BATCH_CAPTION
        assert q.els()[caption]['originalText']=='Draft'
        pick=self.pick('batch')
        q.key('Enter');area=self.p.locator('textarea.excalidraw-wysiwyg')
        area.wait_for(state='visible',timeout=4500)
        G.eventually(lambda:area.evaluate('el=>document.activeElement===el') and area.input_value()=='Draft',4)
        q.key('Mod+a');self.p.keyboard.insert_text('Main idea')
        G.eventually(lambda:area.input_value()=='Main idea',4)
        q.key('Escape');area.wait_for(state='detached',timeout=4500)
        def updated():
            es=q.els()
            return es if set(es)=={source,caption} and es[caption].get('containerId')==source and es[caption].get('originalText')=='Main idea' else None
        after=G.eventually(updated,5);self.saved('batch',after)
        self.report['priorNativeCaptionEdit']={'pick':pick,'id':caption,'before':'Draft','after':'Main idea',
            'nativeTextBounds':[after[caption][k] for k in ('x','y','width','height')],'savedToOPFS':True}
    def stage_board(self,label):
        want={e['id'] for e in elements(label)}
        if label!='batch':self.q.open_seeded(board_name(label),want)
        G.eventually(lambda:set(self.q.els())==want,8);self.q.require_saved()
        self.nav_idle(self.q.ax)
        if label=='batch':self.type_prior_caption()
        # The pinned editor records selection in its own Undo history. Witness
        # the genuine pick separately rather than resetting or seeding history,
        # or asserting that a *post-click* Undo button is disabled.
        before=self.q.els();prior=self.q.state()['selected'];buttons=self.history()
        self.arm()
        try:
            armed=self.pick(label);self.q.paint();source=anchor_id(label)
            if prior!=[source]:
                G.eventually(lambda:any(source in row['selectedAdded'] for row in self.trace()['durable']),5)
            trace=self.trace()
            assert not drawing_deltas(trace) and self.q.els()==before,trace
            armed.update(selectionBefore=prior,historyControlsBeforeClick=buttons,
                         nativeSetupDeltas=trace['durable'],sourceSelectedWithoutDrawingEdit=True)
        finally:self.disarm()
        assert set(self.q.els())==want
        return armed
    def arm(self,surface=None,*,timing=False):
        (surface or self.p).evaluate("""timing=>{const t=window.__qaHeldBranch;
          if(!t)throw Error('Early passive input witness unavailable');
          if(t.armed)throw Error('Already armed');
          const a="""+G.N+""";
          if(typeof a.onIncrement!=='function')throw Error('Native history-increment observer unavailable');
          t.events=[];t.frames=[];t.durable=[];t.lifecycle=[];t.sequence=0;t.armed=true;
          t.off=a.onIncrement(e=>{
            if(e.type!=='durable')return;
            const d=e.delta.elements,state=e.delta.appState.delta;
            // Never mutate, clear or inject into native history. A known edit
            // in each commit case serves as a positive control for this observer.
            t.durable.push({added:Object.keys(d.added).sort(),removed:Object.keys(d.removed).sort(),
              updated:Object.keys(d.updated).sort(),selectedAdded:Object.keys(state.inserted.selectedElementIds||{}).sort(),
              selectedRemoved:Object.keys(state.deleted.selectedElementIds||{}).sort()});
          });
          let prev='';
          t.readInstant=timing?()=>{const ids=a.getAppState().selectedElementIds;
            return {selectedAtCapture:Object.keys(ids).filter(k=>ids[k]),
                    elementCountAtCapture:a.getSceneElements().length};
          }:null;
          const sample=()=>{if(!t.armed)return;const s=a.getAppState();
            const row={elements:a.getSceneElements().filter(x=>!x.isDeleted).map(x=>x.id).sort(),
                       selected:Object.keys(s.selectedElementIds).filter(k=>s.selectedElementIds[k]).sort()};
            const str=JSON.stringify(row);if(str!==prev&&t.frames.length<32){prev=str;t.frames.push(row)}
            t.frame=requestAnimationFrame(sample);
          };sample();
        }""",timing)
    def trace(self,surface=None):
        return (surface or self.p).evaluate("()=>({events:__qaHeldBranch.events,frames:__qaHeldBranch.frames,durable:__qaHeldBranch.durable,lifecycle:__qaHeldBranch.lifecycle})")
    def disarm(self,surface=None):
        (surface or self.p).evaluate("()=>{const t=__qaHeldBranch;t.armed=false;cancelAnimationFrame(t.frame);t.off?.();t.off=null}")
    @contextmanager
    def plan(self,label):
        sender=BrowserPlan(self.p,label) if CDP else QuartzPlan(self.binary,label)
        try:yield sender
        finally:sender.close()
    def secondary(self,label='other'):
        from live import is_split_frame, TrustedFrameCanvasPointer
        ext=urlsplit(self.reference).hostname
        self.q.ax.click(board_name(label),'treeitem',button='right')
        with self.p.expect_event('framenavigated',predicate=lambda f:is_split_frame(f,self.p,ext),timeout=18000) as opened:
            self.q.ui('Open in other pane','menuitem')
        frame=opened.value
        G.w.native.await_native(frame)
        G.eventually(lambda:{e['id'] for e in G.w.native.native_elements(frame)}=={anchor_id(label)},10)
        return frame,TrustedFrameCanvasPointer(self.p,frame)
    def close_secondary(self,right):
        assert not right.is_detached(),'Expected the owning live split before close'
        with self.p.expect_event('framedetached',predicate=lambda f:f is right,timeout=12000):
            self.q.ui('Split view')
        def primary_ready():
            state=self.focus()
            released=G.node_value(self.q,'Split view','button',"return this.getAttribute('aria-pressed')==='false'")
            return state if released and all(state[k] for k in ('visible','focused','canvas')) else None
        # The next single tree Enter must not race protect()/unmount, which
        # can otherwise reject navigation or open the file in the old pane.
        ready=G.eventually(primary_ready,8);self.q.paint()
        return {'closedExactSecondaryFrame':right.is_detached(),'primaryReadyFocus':ready}
    def assert_staging(self,label,before,disk,history,entry,n,*,kind='rectangle'):
        if n:
            look=G.eventually(lambda:(x if len((x:=ghost(self.p))['bodies'])==n and x['groups']==1 else None),4)
            assert look['items'].count(kind)==look['items'].count('arrow')==n,look
            assert len(look['items'])==2*n and all(x['visible'] for x in look['bodies']),look
        else:look=G.eventually(lambda:(x if (x:=ghost(self.p))['groups']==0 else None),4)
        state=self.q.state()
        entry.update(ghost=look,nativeIds=sorted(self.q.els()),selected=state['selected'],
                     camera=[state[k] for k in ('zoom','x','y')],snapshot=self.trace(),status=self.q.saved_or_issue())
        assert self.q.els()==before and state['selected']==[anchor_id(label)],entry
        assert self.q.disk(board_path(label))==disk and entry['status']=='Saved locally',entry
        assert self.history()==history and entry['camera']==self.base_camera,entry
        assert not entry['snapshot']['durable'],{'nativeHistoryChangedWhileHeld':entry['snapshot']['durable']}
        assert entry['snapshot']['frames']==[{'elements':sorted(before),'selected':[anchor_id(label)]}],entry
        entry['opfsUnchanged']=entry['nativeHistoryControlsUnchanged']=True
        return look
    def prepare(self,label):
        r=self.fixture_report[label]={'status':'UNVERIFIED','armed':self.stage_board(label),'phases':[]}
        before=self.q.els();disk=self.saved(label,before);history=self.history()
        assert ghost(self.p)['groups']==0
        # A newly opened board has no redoable drawing. A genuine source
        # selection may have enabled Undo (and is witnessed separately above).
        assert history['Redo'],{'unexpectedRedoInFreshFixture':history}
        if r['armed']['nativeSetupDeltas']:
            assert not history['Undo'],{'selectionCaptureDidNotEnableUndo':history}
        p=self.q.state();self.base_camera=[p[k] for k in ('zoom','x','y')]
        r.update(before={k:[e[f] for f in ('type','x','y','width','height')] for k,e in before.items()},
                 nativeHistoryControlsAfterSourcePick=history,browserTabsBefore=self.tabs(),cameraBefore=self.base_camera)
        return r,before,disk,history
    def send(self,plan,r):
        row={'transportReceipt':plan.next()};r['phases'].append(row)
        return row
    def shot(self,stem):
        dest=self.q.out/(stem+'.png')
        if self.q.desktop_cdp is None:
            self.p.screenshot(path=dest,animations='allow',scale='css')
            return
        expected=[G.DESKTOP_VIEWPORT[k] for k in ('width','height')]
        self.report.setdefault('cdpScreenshotReceipts',{})[stem]=capture_css_png(
            self.p,self.q.desktop_cdp,dest,expected)
    def commit(self,label,r,before,sides,*,arrow_first=False,check_disk=True,kind='rectangle'):
        def found():
            after=self.q.els()
            return after if len(after)==len(before)+2*len(sides) else None
        after=G.eventually(found,8);self.q.paint()
        assert ghost(self.p)['groups']==0
        tab=self.tabs()
        assert tab==r['browserTabsBefore']
        selection=self.q.state()['selected']
        topo=geometric_graph(before,after,anchor_id(label),sides,selection,arrow_first=arrow_first,kind=kind)
        r.update(postCommitIds=sorted(after),newElements=len(after)-len(before),topology=topo,selection=selection,
                 browserTabsAfter=tab,postCommitObservation=self.trace())
        n=len(after)
        committed=G.eventually(lambda:drawing_deltas(self.trace()),5)
        assert len(committed)==1,{'expectedExactlyOneDurableDrawingTransaction':committed}
        assert_branch_delta(committed[0],anchor_id(label),set(after)-set(before))
        r['singleDurableCommit']=committed[0]
        seen={tuple(row['elements']) for row in r['postCommitObservation']['frames']}
        assert seen and seen<= {tuple(sorted(before)),tuple(sorted(after))} and any(len(x)==n for x in seen),seen
        if check_disk:self.saved(label,after);r['commitSavedToOPFS']=True
        if not CDP:
            assert H.probe('front','FOREGROUND_VERIFIED',proc=H.PROC)['exactExecutableAndPID']
        return after
    def release_observed(self):
        return G.eventually(lambda:key_event(self.trace()['events'],'MetaLeft',t='keyup',meta=False),5)
    def check_keys(self,label,trace):
        rows=trace['events']
        assert key_event(rows,'MetaLeft',meta=True),rows
        if label not in ('blur',):assert key_event(rows,'MetaLeft',t='keyup',meta=False),rows
        right=sum(1 for r in rows if r['type']=='keydown' and r['code']=='ArrowRight'
                 and r['meta'] and not r['ctrl'] and not r['repeat'])
        if label!='connector':
            assert right==(2 if label=='batch' else 1),rows
            assert key_event(rows,'ArrowRight'),rows
        else:assert key_event(rows,'ArrowRight',ctrl=True),rows
        if label in ('batch','secondary'):assert key_event(rows,'ArrowUp'),rows
        if label=='repeat':assert sum(1 for r in rows if r['type']=='keydown' and r['code']=='ArrowRight' and r['meta'] and r['repeat'])>=2,rows
        if label=='escape':assert key_event(rows,'Escape'),rows
    def batch(self,label):
        r,before,disk,history=self.prepare(label);q=self.q
        stem='held-command'
        if label=='batch':self.shot(stem+'-before')
        self.arm()
        try:
            with self.plan(label) as native:
                phases={'batch':(0,1,2,3),'quick':(),'repeat':(1,1,1)}[label]
                for count in phases:
                    entry=self.send(native,r);draft=self.assert_staging(label,before,disk,history,entry,count)
                    if label=='repeat' and len(r['phases'])==2:
                        G.eventually(lambda:len([e for e in self.trace()['events'] if e['repeat']])>=2,4)
                    if label=='batch' and count==3:
                        self.shot(stem+'-preview')
                        r['paintedGhosts']=check_figure(q.out/(stem+'-before.png'),q.out/(stem+'-preview.png'),draft)
                        # Recheck after a true screenshot and OPFS read while
                        # Command remains down, so ghosts cannot be transient.
                        self.assert_staging(label,before,disk,history,entry,count)
                self.send(native,r);self.release_observed()
                sides=['right','right','up'] if label=='batch' else ['right']
                after=self.commit(label,r,before,sides)
                self.check_keys(label,self.trace())
                if label=='batch':
                    # Match the three shown ghost extents to actual model
                    # boxes, allowing native rough stroke expansion.
                    left=[e['destinationBox'] for e in r['topology']]
                    for painted in r['paintedGhosts']:
                        box=painted['worldBox']
                        hits=[e for e in left if all(abs(x-y)<=3 for x,y in zip(e,box))]
                        assert len(hits)==1,{'paintedGhostBox':box,'unmatchedCommittedBoxes':left}
                        left.remove(hits[0])
                    assert not left
                    self.shot(stem+'-release')
                    # Native Undo and Redo are real browser key actions, not a
                    # Store API. One Undo must remove every committed sibling.
                    q.key('Mod+z');G.eventually(lambda:set(q.els())==set(before),5)
                    restored=q.els()
                    assert before[BATCH_CAPTION]['originalText']=='Main idea','Fixture lacked the earlier text edit'
                    r['originalsAfterUndo']=assert_replayed_originals(before,restored,BATCH_CAPTION)
                    self.saved(label,restored)
                    q.key('Mod+Shift+z');G.eventually(lambda:set(q.els())==set(after),5)
                    redo=q.els()
                    original_subset=lambda scene:{k:v for k,v in scene.items() if k in before}
                    r['originalsAfterRedo']=assert_replayed_originals(original_subset(after),original_subset(redo),BATCH_CAPTION)
                    # The earlier caption and the original source were checked
                    # exactly above. Compare the distinct native sibling graph
                    # as well, without counting the remeasured text as a node.
                    graph=lambda scene:geometry_view({k:v for k,v in scene.items() if k!=BATCH_CAPTION})
                    assert geometric_graph(graph(restored),graph(redo),anchor_id(label),sides,r['selection'])==r['topology']
                    self.saved(label,redo)
                    changes=G.eventually(lambda:(d if len(d:=drawing_deltas(self.trace()))>=3 else None),5)
                    assert len(changes)==3,changes
                    assert_branch_delta(changes[0],anchor_id(label),set(after)-set(before))
                    for row,undo in zip(changes[1:],(True,False)):
                        assert_branch_delta(row,anchor_id(label),set(after)-set(before),undo=undo,
                                            remeasured_caption=BATCH_CAPTION)
                    r.update(nativeCommitUndoRedoDeltas=changes,singleNativeUndoRedo=True,
                             unchangedEarlierCaptionSavedAfterBothHistoryActions=True,
                             historyTransport='trusted native browser shortcuts via Playwright/CDP')
                r['status']='PASS'
        finally:self.disarm()
    def cancel(self,label):
        r,before,disk,history=self.prepare(label);q=self.q
        right=right_before=None
        if label=='pane':
            right,pointer=self.secondary()
            right_before=q.disk(board_path('other'))
            # Opening a pane may resize the primary but it does not choose our
            # saved source figure. Establish the new exact native origin.
            r['armedAfterSplit']=self.pick(label)
            s=q.state();self.base_camera=[s[k] for k in ('zoom','x','y')]
        self.arm()
        try:
            with self.plan(label) as native:
                self.assert_staging(label,before,disk,history,self.send(native,r),1)
                if label=='escape':self.send(native,r)
                elif label=='blur':
                    r['blurTransition']={}
                    proof=r['blurTransition'];self.await_tab_focus(False,proof,'before')
                    assert not key_event(self.trace()['events'],'MetaLeft',t='keyup',meta=False)
                    if CDP:
                        assert 'Meta' in native.held
                        proof['activation']=self.activate_owned_tab(self.editor,self.sentinel)
                    else:
                        # Chrome's Cmd+1 selects the first tab without any
                        # intervening modifier change on the original editor.
                        assert [t['id'] for t in proof['before']['tabs']]==[self.sentinel,self.editor]
                        row=self.send(native,r)
                        proof['activation']=row['transportReceipt']
                        steps=proof['activation']['events']
                        assert all(x['command'] and not x['control'] and not x['shift'] for x in steps),steps
                    self.await_tab_focus(True,proof,'whileCommandHeld')
                    proof['rendererHandoffBeforeRelease']=G.eventually(lambda:blur_handoff(self.trace()),5)
                    assert not key_event(self.trace()['events'],'MetaLeft',t='keyup',meta=False)
                    r['actualTabChangedWhileHeld']=True
                else:
                    def at():
                        surface=right
                        return surface.evaluate("""id=>{const a="""+G.N+""",s=a.getAppState(),e=a.getSceneElements().find(e=>e.id===id);
                          return [s.offsetLeft+(e.x+e.width*.3+s.scrollX)*s.zoom.value,s.offsetTop+(e.y+e.height*.3+s.scrollY)*s.zoom.value];}""",anchor_id('other'))
                    pointer.click(at,receipt=r.setdefault('realSecondPanePointer',{}))
                    G.eventually(lambda:right.evaluate('id=>'+G.N+'.getAppState().selectedElementIds[id]===true',anchor_id('other')),5)
                    r['actualSecondarySelection']=anchor_id('other')
                G.eventually(lambda:ghost(self.p)['groups']==0,5)
                self.send(native,r)
                if label=='blur':
                    self.await_tab_focus(True,proof,'afterCommandRelease')
                    proof['returnActivation']=self.activate_owned_tab(self.sentinel,self.editor)
                    self.await_tab_focus(False,proof,'returned')
                elif label=='escape':self.release_observed()
                q.paint()
                r['cancelledWhileHeld']=True;r['nativeObservation']=self.trace()
                self.check_keys(label if label!='pane' else 'blur',r['nativeObservation'])
                assert not drawing_deltas(r['nativeObservation']),r['nativeObservation']['durable']
                assert q.els()==before and q.disk(board_path(label))==disk and ghost(self.p)['groups']==0
                if right:
                    assert q.disk(board_path('other'))==right_before and ghost(right)['groups']==0
                    assert {e['id'] for e in G.w.native.native_elements(right)}=={anchor_id('other')}
                    r['splitClose']=self.close_secondary(right)
                assert self.tabs()==r['browserTabsBefore']
                r['status']='PASS';r['nothingEmittedToOPFS']=True
        finally:self.disarm()
    def secondary_commit(self):
        q=self.q;label='secondary';right_label='secondary-right';source=anchor_id(right_label)
        r,primary,left_disk,_=self.prepare(label)
        left_selection=q.state()['selected']
        right,pointer=self.secondary(right_label)
        def ro():
            return {e['id']:e for e in G.w.native.native_elements(right)}
        def selected():
            return right.evaluate('()=>{const a='+G.N+'.getAppState().selectedElementIds;return Object.keys(a).filter(k=>a[k])}')
        def at():
            return right.evaluate("""id=>{const a="""+G.N+""",s=a.getAppState(),e=a.getSceneElements().find(e=>e.id===id);
              return [s.offsetLeft+(e.x+e.width*.25+s.scrollX)*s.zoom.value,s.offsetTop+(e.y+e.height*.25+s.scrollY)*s.zoom.value];}""",source)
        def unchanged_primary():
            assert q.els()==primary and ghost(self.p)['groups']==0
            assert q.state()['selected']==r['leftSelectionAfterRightPick']
            assert q.disk(board_path(label))==left_disk and self.tabs()==r['browserTabsBefore']
        # Stage only the synthetic camera to keep both preview children inside
        # the compact actual split; the source pick and every command are native.
        right.evaluate("""()=>{const a="""+G.N+""";a.updateScene({appState:{zoom:{value:.68},scrollX:0,scrollY:0},captureUpdate:'NEVER'})}""")
        q.paint();pointer.click(at,receipt=r.setdefault('realRightPanePointer',{}))
        G.eventually(lambda:selected()==[source] and right.evaluate('document.hasFocus()'),5)
        before=ro();stored=self.saved(right_label,before)
        r.update(leftSelectionBefore=left_selection,leftSelectionAfterRightPick=q.state()['selected'],rightSourceId=source)
        unchanged_primary()
        self.arm(right)
        try:
            with self.plan(label) as native:
                for n in (1,2):
                    row=self.send(native,r)
                    row['ghost']=g=G.eventually(lambda:(v if len((v:=ghost(right))['bodies'])==n and v['groups']==1 else None),4)
                    assert g['items'].count('rectangle')==g['items'].count('arrow')==n,g
                    assert ro()==before and selected()==[source] and q.disk(board_path(right_label))==stored
                    assert q.saved_or_issue()=='Saved locally'
                    trace=self.trace(right)
                    assert trace['frames']==[{'elements':sorted(before),'selected':[source]}] and not trace['durable'],trace
                    unchanged_primary()
                self.shot('held-command-secondary-preview')
                self.send(native,r)
                G.eventually(lambda:len(ro())==len(before)+4 and ghost(right)['groups']==0,8)
                q.paint();after=ro();selected_after=selected()
                r['topology']=geometric_graph(before,after,source,['right','up'],selected_after)
                changes=G.eventually(lambda:drawing_deltas(self.trace(right)),5)
                assert len(changes)==1,changes
                assert_branch_delta(changes[0],source,set(after)-set(before))
                r['rightTrace']=self.trace(right);r['rightSelection']=selected_after
                self.check_keys(label,r['rightTrace'])
                observed={tuple(row['elements']) for row in r['rightTrace']['frames']}
                assert observed=={tuple(sorted(before)),tuple(sorted(after))},observed
                self.saved(right_label,after);unchanged_primary()
                self.shot('held-command-secondary-release')
                q.key('Mod+z');G.eventually(lambda:set(ro())==set(before),5)
                restored=ro();assert all(restored[k].get('boundElements')==v.get('boundElements') for k,v in before.items())
                self.saved(right_label,restored);unchanged_primary()
                q.key('Mod+Shift+z');G.eventually(lambda:set(ro())==set(after),5)
                redo=ro()
                assert geometric_graph(restored,redo,source,['right','up'],selected_after)==r['topology']
                self.saved(right_label,redo);unchanged_primary()
                r.update(uniqueSecondaryEditor=True,oneSecondaryNativeUndoRedo=True,
                         primarySceneAndOPFSUnchanged=True,secondarySceneSavedToOPFS=True)
        finally:
            if not right.is_detached():self.disarm(right)
        r['splitClose']=self.close_secondary(right)
        r['status']='PASS'
    def connector(self):
        label='connector';r,before,_,_=self.prepare(label)
        self.arm()
        try:
            with self.plan(label) as native:
                self.send(native,r)
                # No release yet: original Cmd+Ctrl gesture must have already
                # written exactly one arrow-selected branch and no ghost.
                a=self.commit(label,r,before,['right'],arrow_first=True,check_disk=False)
                self.send(native,r);self.release_observed()
                assert ghost(self.p)['groups']==0 and self.q.els()==a and self.tabs()==r['browserTabsBefore']
                self.check_keys(label,self.trace());self.saved(label,a)
                r.update(status='PASS',commitSavedToOPFS=True,wasImmediateBeforeCommandRelease=True)
        finally:self.disarm()
    def read_after_burst(self,second):
        # Only after the entire fixed burst has been posted. Its final
        # KeyUp may still be queued on a busy Chromium main thread.
        def witness():
            t=self.trace()
            return t if sum(1 for r in t['events'] if r['code']=='MetaLeft' and r['type']=='keyup')==2 else None
        t=G.eventually(witness,5)
        return trace_burst(t['events'],second)
    def project_history_routes(self,scene,wires):
        if not wires:return {}
        # Use the same pinned renderer's pure binding calculation on the
        # expected historical snapshot, with no editor reads or writes.
        result=self.p.evaluate("""([rows,wires])=>{
          const by=new Map(rows.map(e=>[e.id,e]));
          const project=globalThis.RevFitMetrics?.canonicalRoute;
          if(typeof project!=='function')throw Error('Pinned binding projection unavailable');
          return Object.fromEntries(wires.map(id=>[id,project(by.get(id),by)]));
        }""",[list(scene.values()),wires])
        assert set(result)==set(wires),result
        return result
    def rapid(self):
        label='rapid';q=self.q;r,before,_,_=self.prepare(label);origin=anchor_id(label)
        self.arm(timing=True)
        try:
            with self.plan(label) as native:
                self.send(native,r)  # both Complete Cmd gestures in this one native phase
                timing=self.read_after_burst('ArrowUp')
                r['rapidSelectionDelivery']=timing
                G.eventually(lambda:len(q.els())==len(before)+4 and ghost(self.p)['groups']==0,8)
                q.paint();final=q.els()
                first,kid,second,last=links_on_chain(before,final,origin)
                assert q.state()['selected']==[last],q.state()
                timing['secondArrowSawFirstCreatedChild']=timing['secondKey']['selectedAtCapture']==[kid]
                timing['secondArrowSawOriginalSelection']=timing['secondKey']['selectedAtCapture']==[origin]
                r.update(twoIndependentPhysicalGestures=True,firstConnector=first['id'],firstChild=kid,
                    secondConnector=second['id'],secondChild=last,actualChain=[origin,kid,last])
                one=set(before)|{first['id'],kid}
                single={k:v for k,v in final.items() if k in one}
                single[kid]={**single[kid],'boundElements':[b for b in single[kid]['boundElements'] if b['id']!=second['id']]}
                first_graph=geometric_graph(geometry_view(before),geometry_view(single),origin,['right'],[kid])
                second_graph=geometric_graph(geometry_view(single),geometry_view(final),kid,['up'],[last])
                assert first_graph[0]['connectorId']==first['id'] and second_graph[0]['connectorId']==second['id']
                r['preHistoryTopology']=[first_graph,second_graph]
                frames=self.trace()['frames']
                signatures=[set(row['elements']) for row in frames]
                assert signatures[-1]==set(final) and all(k in (set(before),one,set(final)) for k in signatures),frames
                r['preHistoryPaintedSceneChanges']=frames
                self.saved(label,final)
                history=((False,single,[first['id']]),(False,before,[]),
                         (True,single,[first['id']]),(True,final,[first['id'],second['id']]))
                for redo,expected,wires in history:
                    ids=set(expected)
                    projected=self.project_history_routes(expected,wires)
                    cursor=len(self.trace()['events']);step=self.send(native,r)
                    G.eventually(lambda:set(q.els())==ids and ghost(self.p)['groups']==0,6)
                    q.paint();now=q.els();observed=self.trace()['events'][cursor:]
                    assert len([e for e in observed if key_event([e],'KeyZ',shift=redo)])==1,observed
                    replay=assert_projected_chain_replay(expected,now,projected)
                    step.update(history='redo' if redo else 'undo',expectedNativeIds=sorted(ids),
                                rendererHistoryKeys=observed,verifiedNativeRouteReprojection=replay)
                    self.saved(label,now)
                assert self.tabs()==r['browserTabsBefore']
                r.update(status='PASS',twoNativeUndoAndTwoRedo=True,allStatesSavedToOPFS=True)
        finally:self.disarm()
    def immediate_undo(self):
        label='immediate-undo';q=self.q;r,seed,_,_=self.prepare(label);origin=anchor_id(label)
        # A genuine prior native drawing edit with its own history entry. An
        # incorrectly routed Undo could silently remove this sibling instead
        # of the fresh branch. Never seed this witness straight into history.
        q.key('r');G.eventually(lambda:q.state()['tool']=='rectangle',4)
        q.drag((481,106),(565,153));q.key('v')
        witness=G.eventually(lambda:next((x['id'] for x in q.els().values() if x['id'] not in seed and x['type']=='rectangle'),None),5)
        assert set(q.els())=={*seed,witness}
        r.update(priorIndependentNativeEdit=witness,armedAfterPriorEdit=self.pick(label))
        before=q.els();self.saved(label,before)
        assert not self.history()['Undo'] and self.history()['Redo'],self.history()
        self.shot('held-command-immediate-undo-before')
        self.arm(timing=True)
        try:
            with self.plan(label) as native:
                self.send(native,r)  # no poll/paint/read between physical release and immediate Cmd+Z
                timing=self.read_after_burst('KeyZ')
                r['immediateUndoDelivery']=timing
                # Do not mistake the unchanged pre-branch scene for success:
                # only a genuinely redoable native transaction is sufficient.
                G.eventually(lambda:geometry_view(q.els())==geometry_view(before) and not self.history()['Redo']
                             and ghost(self.p)['groups']==0,8)
                undone=q.els();self.saved(label,undone)
                self.shot('held-command-immediate-undo')
                r.update(priorIndependentEditStayedNativeAndSaved=witness in undone,
                    nativeRedoEnabledAfterBurst=True,baselineNativeIds=sorted(before))
                mark=len(self.trace()['events']);step=self.send(native,r)
                G.eventually(lambda:len(q.els())==len(before)+2 and ghost(self.p)['groups']==0,8)
                q.paint();after=q.els();selected=q.state()['selected']
                # Native history can retain the current selection rather than
                # select a restored child. Verify exact scene, not Redo focus.
                child=next(e['id'] for e in after.values() if e['id'] not in before and e['type']=='rectangle')
                r['topology']=geometric_graph(geometry_view(before),geometry_view(after),origin,['right'],[child])
                step['observedSelectionAfterNativeRedo']=selected
                step['rendererHistoryKeys']=self.trace()['events'][mark:]
                assert len([e for e in step['rendererHistoryKeys'] if key_event([e],'KeyZ',shift=True)])==1,step
                changes=G.eventually(lambda:(d if len(d:=drawing_deltas(self.trace()))>=3 else None),5)
                assert len(changes)==3,changes
                for row,undo in zip(changes,(False,True,False)):
                    assert_branch_delta(row,origin,set(after)-set(before),undo=undo)
                r['immediateCommitUndoRedoDeltas']=changes
                timing['undoSawNewChildSelected']=timing['secondKey']['selectedAtCapture']==[child]
                timing['undoSawPreCommitSelection']=timing['secondKey']['selectedAtCapture']==[origin]
                assert self.tabs()==r['browserTabsBefore'] and witness in after
                self.saved(label,after)
                self.shot('held-command-immediate-redo')
                r.update(status='PASS',oneNativeRedoRestoredOnlyBranch=True,finalGeometrySaved=True)
        finally:self.disarm()
    def partial_ellipse(self):
        from PIL import Image
        label='partial-ellipse';q=self.q;r,before,disk,history=self.prepare(label)
        source=anchor_id(label);a=before[source]
        assert a['type']=='ellipse' and a['angle']==0 and same_arc(a.get('arc'),{'start':math.pi/2,'sweep':math.pi}),a
        stem='held-command-native-arc'
        self.shot(stem+'-source')
        # Look at native painted pixels; don't let a full ellipse carrying an
        # unavailable/ignored arc property pass this test as a real wedge.
        canvas=Image.open(q.out/(stem+'-source.png')).convert('RGB')
        def sample(fraction):
            x,y=q.xy(a['x']+a['width']*fraction,a['y']+a['height']*.5)
            assert self.p.evaluate("p=>!!document.elementFromPoint(...p)?.closest('.excalidraw canvas.interactive')",[x,y]),[x,y]
            px,py=round(x),round(y)
            return [x,y],[canvas.getpixel((px+dx,py+dy)) for dx,dy in ((0,0),(-2,0),(2,0),(0,-2),(0,2))]
        at_painted,painted=sample(.27);at_missing,missing=sample(.73)
        expected=(207,184,239)
        assert sum(sum(abs(x-y) for x,y in zip(v,expected))<50 for v in painted)>=4,painted
        assert all(min(v)>=225 for v in missing),missing
        r['nativePaintWitness']={'paintedViewportPoint':at_painted,'paintedPixels':painted,
            'invisibleViewportPoint':at_missing,'invisiblePixels':missing}
        self.arm()
        try:
            # Reuse the existing narrowly allowlisted hold-Right, then release
            # script. It emits no blur or pointer input in this scenario.
            with self.plan('pane') as native:
                r['fixedScriptReused']='hold Command and tap Right; release Command in second phase'
                row=self.send(native,r)
                visible=self.assert_staging(label,before,disk,history,row,1,kind='ellipse')
                self.shot(stem+'-preview')
                r['paintedGhost']=check_figure(q.out/(stem+'-source.png'),q.out/(stem+'-preview.png'),visible)
                self.send(native,r);self.release_observed()
                after=self.commit(label,r,before,['right'],kind='ellipse')
                self.check_keys(label,self.trace())
                wire=after[r['topology'][0]['connectorId']]
                assert after[source]['arc']==a['arc']
                r['visibleBoundaryEndpoint']={**visible_arc_tip(a,wire),'sourceArcUnchanged':True}
                self.shot(stem+'-committed')
                q.key('Mod+z')
                G.eventually(lambda:geometry_view(q.els())==geometry_view(before),5)
                self.saved(label,q.els())
                assert self.tabs()==r['browserTabsBefore'] and ghost(self.p)['groups']==0
                r.update(status='PASS',oneNativeUndoRestoredOriginalWedge=True)
        finally:self.disarm()
    def positive(self):
        self.arm()
        try:
            before=self.q.els();self.p.bring_to_front();self.pick('batch')
            if CDP:
                self.p.keyboard.press('h')
                transport={'transport':'Playwright/CDP','postedThroughQuartz':False}
            else:
                H.probe('activate','FOREGROUND_VERIFIED',proc=H.PROC)
                transport=H.probe('control','POSTED',proc=H.PROC)
            G.eventually(lambda:self.q.state()['tool']=='hand' and key_event(self.trace()['events'],'KeyH',meta=False),5)
            assert self.q.els()==before and self.active()==self.editor
            self.report['positiveControl']={'status':'PASS','receipt':transport,'trace':self.trace()}
            self.p.locator('.excalidraw .App-toolbar .ToolIcon[data-testid="toolbar-selection"]').first.click(timeout=4500)
            G.eventually(lambda:self.q.state()['tool']=='selection',4)
        finally:self.disarm()
    def run(self,nav_idle):
        self.nav_idle=nav_idle
        # The companion is the verified extension tab already used for OPFS.
        # Keep it as the sole adjacent tab, and observe Chrome's own active IDs.
        for p in list(self.browser.pages):
            if p is not self.store and p is not self.p:
                assert p.url=='about:blank','Unexpected extra browser tab in the disposable profile'
                p.close()
        if not CDP:H.probe('activate','FOREGROUND_VERIFIED',proc=H.PROC)
        self.store.bring_to_front();G.eventually(lambda:self.store.evaluate('document.hasFocus()'),5)
        self.sentinel=self.active();self.p.bring_to_front()
        G.eventually(lambda:self.active()!=self.sentinel,5);self.editor=self.active()
        if not CDP:
            H.probe('activate','FOREGROUND_VERIFIED',proc=H.PROC)
            self.binary=compile_native()
        prefs=self.q.read_stored(G.PROFILE)
        assert not (prefs or {}).get('overrides') and not (prefs or {}).get('secondaryOverrides')
        self.report['untouchedDefaults']=True
        self.positive()
        for name in ACTIVE_SCENARIOS:
            try:
                if name in ('escape','blur','pane'):self.cancel(name)
                elif name=='connector':self.connector()
                elif name=='secondary':self.secondary_commit()
                elif name=='rapid':self.rapid()
                elif name=='immediate-undo':self.immediate_undo()
                elif name=='partial-ellipse':self.partial_ellipse()
                else:self.batch(name)
            except Exception as e:
                row=self.fixture_report.setdefault(name,{})
                row.update(status='FAIL',reason=str(e).split('Call log:')[0][:1200])
                try:
                    row['partialNativeTrace']=self.trace()
                    row['currentFocus']=self.focus()
                    row['observedGhosts']=ghost(self.p)
                    self.shot('held-command-failed-'+name)
                except Exception as error:row['diagnosticError']=str(error)[:300]
                raise
            finally:save_report(self.report,self.q.out)


def run(page,ax,disk,out,report,passed,reference,navigation_idle,desktop_cdp=None,**_):
    assert 'Mac' in page.evaluate('navigator.platform') and reference.startswith('chrome-extension://')
    assert CDP==(desktop_cdp is not None),'Expected CDP owner only for the Playwright comparator'
    if not CDP:assert page.viewport_size is None,'The real Quartz window must not be emulated'
    sy=next(p for p in page.context.pages if p.url==reference+'workspace-picker.html#companion')
    q=G.Session(page,ax,disk,out,report,sy,desktop_cdp)
    report.update(chordLane='held-command-branch-batch',requestedScenarios=list(ACTIVE_SCENARIOS),cases={},
                   backend='Playwright/CDP' if CDP else 'Quartz cghidEventTap',
                   nativeViewport=page.evaluate('[innerWidth,innerHeight,outerWidth,outerHeight]'))
    try:
        Journey(q,reference,report).run(navigation_idle)
        passed('Exact installed renderer completed held-Command scenario(s): '+', '.join(ACTIVE_SCENARIOS))
        assert {n for n,r in report['cases'].items() if r['status']=='PASS'}==set(ACTIVE_SCENARIOS)
    except Exception as e:
        report['result']='FAIL'
        # Keep the causal failure visible even if runner cleanup independently
        # fails after this callback exits. Do not suppress either failure.
        report['primaryFailure']={'type':type(e).__name__,'reason':str(e).split('Call log:')[0][:1000]}
        failed=next((k for k,v in report['cases'].items() if v['status']=='FAIL'),None)
        print('Held-Command primary failure:',failed or 'setup',type(e).__name__,flush=True)
        save_report(report,out);raise
    report['result']='PASS';save_report(report,out)


def main():
    global G,H,CDP,ACTIVE_SCENARIOS
    G=module('held_gestures','v081-gestures.py')
    if '-h' in sys.argv or '--help' in sys.argv:
        print(__doc__+'\nusage: v081-held-branch.py --zip ZIP --digest SHA256 --version 0.8.1 --browser CHROME --out DIR [--cdp] [--scenario NAME]')
        return 0
    scope=argparse.ArgumentParser(add_help=False,allow_abbrev=False)
    scope.add_argument('--scenario',choices=NAMES)
    selected,remaining=scope.parse_known_args(sys.argv[1:])
    ACTIVE_SCENARIOS=(selected.scenario,) if selected.scenario else NAMES
    sys.argv[1:]=remaining
    if '--cdp' in sys.argv:
        CDP=True;sys.argv.remove('--cdp')
        if any(a.split('=')[0] in ('--hosted','--baseline','--only','--cases') for a in sys.argv[1:]):
            raise SystemExit('Use only the exact installed macOS CDP lane.')
        G.TESTS.clear();G.TESTS['held-command-branch-batch']=run
        G.seed=seed;G.run=run
        sys.argv.extend(['--headed','--mac-native-boot'])
        return G.main(native_settings=True)
    if any(a.split('=')[0] in ('--browser-preflight-only','--probe-command-control','--upgrade-from-080','--reference-command-option') for a in sys.argv[1:]):
        raise SystemExit('Use the dedicated release-default exerciser for any other Quartz mode.')
    H=module('held_mac_launcher','v081-macos-hid.py')
    # Reuse the original isolated browser/profile verification and teardown.
    # These are test-module callbacks, not replacement product handlers.
    H.seed=seed;H.run=run;H.CONTROL_SCRIPT=INIT;H.INPUT_LIMITS={'fixedPlans':list(PLANS),'sendsOnlyToOwnedForegroundChrome':True}
    H.emit=lambda report:save_report(report,H.PARAM.out)
    H.summary=lambda report:('PASS',0) if report.get('result')=='PASS' and report.get('positiveControl',{}).get('status')=='PASS' and (
        {name for name,row in report['cases'].items() if row['status']=='PASS'}==set(ACTIVE_SCENARIOS)) else ('FIXTURE_FAILED',2)
    return H.main()


if __name__=='__main__':sys.exit(main())
