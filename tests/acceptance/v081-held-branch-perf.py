#!/usr/bin/env python3
"""Measure an exact installed held-Command draft on a disposable real Mac.

Browser-trusted Mac Chromium Playwright/CDP, not Quartz or physical keyboard/
display measurement. The same primary pane handles 2,400 and 10,000 objects;
a short distinct secondary fixture checks routing. Timing never gates a release.
"""
import importlib.util
import json
from pathlib import Path
import sys
import time
from urllib.parse import urlsplit

HERE=Path(__file__).resolve().parent
CASES=((2400,'Plan','qa-branch-perf-2400'),(10000,'QA Branch 10k','qa-branch-perf-10000'))
SPLIT=('QA Branch other','qa-branch-perf-secondary')
G=None
EARLY="""(()=>{
  const main=self===top&&location.origin==='https://excalidraw.com'&&location.pathname==='/';
  const split=self!==top&&location.protocol==='chrome-extension:'&&location.pathname==='/editor-pane.html'&&!location.hash;
  if(!main&&!split)return;
  const trace=window.__qaBranchTiming={receiver:null};
  for(const type of ['keydown','keyup'])window.addEventListener(type,e=>{
    if(!e.isTrusted||!trace.receiver||!['MetaLeft','ArrowRight','ArrowUp'].includes(e.code))return;
    trace.receiver({type,code:e.code,meta:e.metaKey,ctrl:e.ctrlKey,alt:e.altKey,shift:e.shiftKey,
      repeat:e.repeat,foreground:document.hasFocus()&&!document.hidden,t:performance.now()});
  },{capture:true,passive:true});
})();"""
MONITOR="""([source,count])=>{
  const a=__EDITOR__,early=window.__qaBranchTiming;
  if(!early||early.receiver)throw Error('Early trusted key observer unavailable');
  const root=document.querySelector('.excalidraw'),q='[data-exr-branch-preview]',Camera='.exr-branch-ghost-camera';
  const native=()=>a.getSceneElements().length,
    selected=()=>Object.keys(a.getAppState().selectedElementIds).filter(k=>a.getAppState().selectedElementIds[k]),
    camera=()=>{const s=a.getAppState();return [s.zoom.value,s.scrollX,s.scrollY,s.width,s.height];},
    firstPose=JSON.stringify(camera()),firstEls=a.getSceneElements();
  let mode='prepare',frame=0,lastFrame=null,stroke=null,observer=null,off=null,busy=true;
  const r={keys:[],taps:[],frames:{},longTasks:{},invalid:[],precommitCallbacks:0,firstNativeChange:null,firstCommitFrame:null,firstNoGhostFrame:null,
    phaseSnapshot:{},initialCamera:JSON.parse(firstPose),wallAnchorTime:null,allPausesExcluded:true};
  function invalid(why){
    if(r.invalid.length<8&&!r.invalid.includes(why))r.invalid.push(why);
  }
  const state=()=>{
    const g=root.querySelector(q),c=g?.querySelector(Camera);
    return {hasGhost:!!g,links:c?.children[0]?.children.length||0,bodies:c?.children[1]?.children.length||0,count:native(),picked:selected()};
  };
  function heldCheck(s,nativeCallback=false){
    if(s.count!==count||s.picked.length!==1||s.picked[0]!==source)invalid('native scene count/selection changed while held');
    if(firstPose!==JSON.stringify(camera()))invalid('native camera changed while held');
    if(nativeCallback&&a.getSceneElements()!==firstEls)invalid('native scene array replaced while held');
  }
  if(typeof a.onChange==='function'){
    off=a.onChange(()=>{
      if(mode==='held'){r.precommitCallbacks++;heldCheck(state(),true);}
      if(mode==='release'&&r.releaseKey!==undefined&&r.firstNativeChange===null&&native()!==count)
        r.firstNativeChange={t:performance.now(),count:native(),selected:selected()};
    });
  }
  early.receiver=e=>{
    if(r.keys.length<140)r.keys.push(e);
    if(e.type==='keydown'&&(e.code==='ArrowRight'||e.code==='ArrowUp')){
      if(stroke&&!stroke.stableAt)invalid('later tap issued before earlier stable ghost');
      stroke={from:e.t,key:e.code,appearanceAt:null,stableAt:null};
      r.taps.push(stroke);
    }else if(e.type==='keyup'&&e.code==='MetaLeft')r.releaseKey=e.t;
  };
  const sample=t=>{
    if(!busy)return;
    const now=performance.now(),s=state();
    if(mode!=='pause'&&lastFrame!==null){
      const f=r.frames[mode]??=[];
      if(f.length>=2500)invalid('frame sample budget exceeded');
      else f.push(t-lastFrame);
    }
    lastFrame=t;
    if(mode==='held'){
      heldCheck(s);
      const n=r.taps.length;
      if(s.bodies>n||s.links>n)invalid('ghost count exceeds delivered keys');
      if(stroke&&s.bodies===n&&s.links===n&&s.hasGhost){
        if(stroke.appearanceAt===null)stroke.appearanceAt=now;
        else if(stroke.stableAt===null)stroke.stableAt=now;
      }
    }
    if(mode==='release'&&r.releaseKey!==undefined){
      if(s.count!==count&&r.firstCommitFrame===null)r.firstCommitFrame={t:now,count:s.count,picked:s.picked};
      if(!s.hasGhost&&r.firstNoGhostFrame===null)r.firstNoGhostFrame=now;
    }
    if(mode==='afterIdle'&&(s.hasGhost||s.count!==count+r.expectedNew))invalid('ghost or unexpected scene during post-release idle');
    frame=requestAnimationFrame(sample);
  };
  const longPhase=e=>Object.keys(r.phaseSnapshot).find(name=>{
    const y=r.phaseSnapshot[name];return e.startTime>=y[0]&&e.startTime<(y[1]??Infinity);
  });
  function collect(entries){
    for(const e of entries){
      const name=longPhase(e);if(name&&name!=='pause'){
        const dest=r.longTasks[name]??[];
        if(dest.length<160)dest.push({offsetMs:e.startTime-r.phaseSnapshot[name][0],durationMs:e.duration});
      }
    }
  }
  if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
    observer=new PerformanceObserver(ev=>collect(ev.getEntries()));observer.observe({type:'longtask'});
  }
  r.nativeChangeObserver=typeof off==='function';r.longTaskObserver=!!observer;
  early.run={r,state,move(next,expectedNew){
    const t=performance.now();if(r.phaseSnapshot[mode])r.phaseSnapshot[mode][1]=t;
    mode=next;r.phaseSnapshot[next]=[t];lastFrame=null;if(expectedNew!==undefined)r.expectedNew=expectedNew;
    if(mode==='held')heldCheck(state());
  },close(){
    busy=false;cancelAnimationFrame(frame);early.receiver=null;
    if(typeof off==='function')off();
    if(r.phaseSnapshot[mode])r.phaseSnapshot[mode][1]=performance.now();
    if(observer){collect(observer.takeRecords());observer.disconnect();}
    return r;
  }};
  frame=requestAnimationFrame(sample);
}"""

def write(report,out):
    p=out/'held-branch-native-performance.json';tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps(report,indent=2)+'\n');tmp.replace(p)

def seed(store):
    store.context.add_init_script(script=EARLY)
    template=G.shape(1,'template',0,0,'rectangle',100,60)
    template.update(strokeWidth=2,roughness=0,backgroundColor='transparent',fillStyle='solid',roundness=None)
    store.evaluate("""async ([primary,second,other,base,sc])=>{
      function fixture(q,label,amount){
        const elements=[{...base,id:label,x:230,y:230,index:null,boundElements:[]}];
        for(let i=1;i<amount;i++)elements.push({...base,index:null,id:label+'-off-'+i,
          versionNonce:i+17,seed:i+13,type:i%2?'rectangle':'diamond',width:55+i%23,height:35+i%19,
          x:-4800-(i%100)*94,y:5400+Math.floor(i/100)*83,angle:(i%5===0 ? .18 : 0),boundElements:[]});
        return {...sc,elements};
      }
      const db=await RevWorkspaceCore.Database.open();
      try{
        const m=await RevWorkspaceCore.Manager.open(db),p=await m.read(primary[0]);
        await m.save(primary[0],fixture(...primary),p.revision);
        await m.createFile(second[0]+'.excalidraw',fixture(...second));
        await m.createFile(other[0]+'.excalidraw',fixture(...other));
      }finally{db.db.close();}
    }""",[[G.w.BOARD,CASES[0][2],CASES[0][0]], [CASES[1][1],CASES[1][2],CASES[1][0]], [*SPLIT,1],template,G.scene([])])

def plain_native(surface,code,arg=None):
    return surface.evaluate(code.replace('__EDITOR__',G.N),arg)

def wait_renderer(page,surface,predicate,*,arg=None,timeout):
    if surface is page:
        # Preserve the primary performance lane's existing rAF polling cadence.
        return surface.wait_for_function(predicate,arg=arg,timeout=timeout*1000)
    # The installed extension iframe has MV3 CSP that forbids the Playwright
    # function poller's in-page eval. Read only the named condition through
    # a fresh Playwright evaluate; do not alter CSP, render state or input.
    return G.eventually(lambda:surface.evaluate(predicate,arg),timeout)

def wait_scene(page,surface,prefix,count):
    wait_renderer(page,surface,'([key,n])=>{const a='+G.N+';return a.getSceneElements().length===n && a.getSceneElementsMapIncludingDeleted?.().has(key);}',
                  arg=[prefix,count],timeout=16)

def select_source(page,surface,source,pointer):
    # No drawing/state-history write: normalize only the pane's ephemeral
    # camera before any idle/timed phase. Native auto-fit would show the bulk
    # of the intentionally off-view scene rather than the anchor on a real Mac.
    check=plain_native(surface,"""id=>{
      const a=__EDITOR__,s=a.getAppState(),o=a.getSceneElementsMapIncludingDeleted().get(id),z=.18;
      a.updateScene({appState:{scrollX:s.width*.47/z-o.x-o.width/2,scrollY:s.height*.50/z-o.y-o.height/2,
        zoom:{value:z}},captureUpdate:'NEVER'});return [s.width,s.height];
    }""",source)
    assert min(check)>200,check
    surface.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    point=lambda:plain_native(surface,"""id=>{
      const a=__EDITOR__,s=a.getAppState(),o=a.getSceneElementsMapIncludingDeleted().get(id);
      // The source is transparent, so its center is not painted. Hit its
      // straight top stroke, independent of the zoom-specific outline slop.
      const p=[s.offsetLeft+(o.x+o.width*.5+s.scrollX)*s.zoom.value,s.offsetTop+(o.y+s.scrollY)*s.zoom.value];
      if(!document.elementFromPoint(...p)?.matches('canvas.interactive'))throw Error('Source stroke does not hit the owning native canvas');
      return p;
    }""",source)
    if pointer is None:
        from live import TrustedFrameCanvasPointer
        assert surface is page
        pointer=TrustedFrameCanvasPointer(page,page.main_frame)
    evidence={'target':'painted top stroke of the transparent source'}
    pointer.click(point,receipt=evidence)
    def canvas_focus():
        return surface.evaluate("()=>!!document.activeElement?.matches('.excalidraw,.excalidraw canvas.interactive')")
    evidence['pointerLeftCanvasFocused']=canvas_focus()
    if not evidence['pointerLeftCanvasFocused']:
        # The same native macOS toolbar behavior observed in the Quartz
        # fixture may retain a Button focus after the one correct source
        # selection. Normalize focus during setup, never during a sample.
        surface.locator('.excalidraw').first.focus(timeout=3500)
    wait_renderer(page,surface,("id=>{const a="+G.N+".getAppState(),ids=Object.keys(a.selectedElementIds).filter(k=>a.selectedElementIds[k]);"
      "return document.hasFocus()&&!document.hidden&&!!document.activeElement?.matches('.excalidraw,.excalidraw canvas.interactive')"
      "&&ids.length===1&&ids[0]===id;}"),arg=source,timeout=5)
    evidence['nativeCanvasFocusedAndSourceAloneSelected']=True
    return evidence

def asset(scene):
    return {e['id']:e for e in scene['elements'] if not e.get('isDeleted')}

def verify_graph(baseline,final,source,keys,selection):
    assert set(baseline)<=set(final)
    assert all(final[id]==e for id,e in baseline.items() if id!=source),'An original neighbor changed'
    original=baseline[source];anchor=final[source]
    keep=('type','x','y','width','height','angle','strokeColor','backgroundColor','fillStyle','strokeWidth')
    assert all(original.get(k)==anchor.get(k) for k in keep)
    born={id:e for id,e in final.items() if id not in baseline}
    assert len(born)==len(keys)*2
    arrows=[e for e in born.values() if e.get('type')=='arrow'];bodies={id:e for id,e in born.items() if e.get('type')=='rectangle'}
    assert len(arrows)==len(bodies)==len(keys) and set(bodies)=={e['endBinding']['elementId'] for e in arrows}
    assert set(x['id'] for x in anchor['boundElements'] if x['type']=='arrow')=={e['id'] for e in arrows}
    pairs=[];directions=[]
    for wire in arrows:
        assert wire['startBinding']['elementId']==source and wire['endArrowhead']=='arrow'
        child=bodies[wire['endBinding']['elementId']]
        assert child['boundElements']==[{'id':wire['id'],'type':'arrow'}]
        if child['x']>anchor['x']+anchor['width']:directions.append('ArrowRight')
        elif child['y']+child['height']<anchor['y']:directions.append('ArrowUp')
        else:raise AssertionError('Branch is not on the requested side')
        pairs.append((child['id'],wire['id'],[child[k] for k in ('x','y','width','height')]))
    assert sorted(directions)==sorted(keys)
    for i,(_,_,(x,y,w,h)) in enumerate(pairs):
        for _,_,(X,Y,W,H) in pairs[:i]:
            assert x>=X+W-.25 or X>=x+w-.25 or y>=Y+H-.25 or Y>=y+h-.25,'New branches overlap'
    assert len(selection)==1 and selection[0] in bodies
    return pairs

def summarize(raw):
    seq=sorted(raw)
    if not seq:return {'count':0}
    from math import ceil
    return {'count':len(seq),'p50Ms':round(seq[ceil(.50*len(seq))-1],3),
        'p95Ms':round(seq[ceil(.95*len(seq))-1],3),'maxMs':round(seq[-1],3)}

def cpu_snapshot(session,browser):
    out={}
    if session:
        try:out['targetSecondsOrCount']={r['name']:r['value'] for r in session.send('Performance.getMetrics')['metrics']
            if r['name'] in ('TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','LayoutCount')}
        except Exception:pass
    if browser:
        try:out['browserProcessCpuSeconds']={str(r['id']):{'type':r['type'],'cpu':r['cpuTime']}
            for r in browser.send('SystemInfo.getProcessInfo')['processInfo']}
        except Exception:pass
    return out

def cpu_delta(a,b):
    x=a.get('targetSecondsOrCount',{});y=b.get('targetSecondsOrCount',{})
    before=a.get('browserProcessCpuSeconds',{});after=b.get('browserProcessCpuSeconds',{})
    return {'target':{k:round(y[k]-x[k],6) for k in x.keys()&y.keys()},
        'stableBrowserProcessesOnly':{pid:{'type':r['type'],'cpuSeconds':round(r['cpu']-before[pid]['cpu'],6)}
          for pid,r in after.items() if pid in before and r['type']==before[pid]['type'] and r['cpu']>=before[pid]['cpu']},
        'changedProcessIds':sorted(before.keys()^after.keys())}

def arm(page,surface,disk,path,source,count,keys,evidence,cpu_browser,peer=None):
    deadline=time.monotonic()+65
    baseline={e['id']:e for e in plain_native(surface,'()=>__EDITOR__.getSceneElements()')}
    saved=disk(path)
    assert len(baseline)==len(asset(saved))==count and set(baseline)==set(asset(saved))
    view=select_source(page,surface,source,evidence.pop('pointer',None))
    evidence['pointer']=view
    # Verify the actual visible bounds after calibration, not just the
    # seed's nominal coordinates. This scan is outside every timed phase.
    evidence['objectsIntersectingNativeViewport']=plain_native(surface,'''()=>{
      const a=__EDITOR__,s=a.getAppState(),z=s.zoom.value,c=Math.SQRT2;
      return a.getSceneElements().filter(e=>{
        const x=(e.x+e.width/2+s.scrollX)*z,y=(e.y+e.height/2+s.scrollY)*z,
          h=c*Math.max(e.width,e.height)*z/2;
        return x+h>0&&x-h<s.width&&y+h>0&&y-h<s.height;
      }).length;
    }''')
    assert evidence['objectsIntersectingNativeViewport']==1,evidence
    if peer is not None:assert peer.evaluate("!document.querySelector('[data-exr-branch-preview]')")
    session=None
    try:
        session=page.context.new_cdp_session(surface)
        session.send('Performance.enable')
    except Exception:
        if session:session.detach()
        session=None
    def phase(name,expected=None):surface.evaluate('([n,e])=>__qaBranchTiming.run.move(n,e)',[name,expected])
    def snap():return cpu_snapshot(session,cpu_browser)
    started=False;meta=False
    try:
        plain_native(surface,MONITOR,[source,count]);started=True
        phase('beforeIdle');surface.wait_for_timeout(450)
        pre=snap();phase('held')
        page.keyboard.down('Meta');meta=True
        for i,key in enumerate(keys,1):
            assert time.monotonic()<deadline,'Bounded held-branch measurement expired'
            page.keyboard.press(key)
            wait_renderer(page,surface,'i=>!!__qaBranchTiming.run.r.taps[i-1]?.stableAt',arg=i,timeout=5)
        phase('pause');held=snap()
        staged=surface.evaluate('()=>__qaBranchTiming.run.state()')
        assert staged['hasGhost'] and staged['bodies']==staged['links']==len(keys) and staged['picked']==[source]
        assert {e['id']:e for e in plain_native(surface,'()=>__EDITOR__.getSceneElements()')}==baseline
        assert disk(path)==saved,'Real OPFS drawing changed before Command release'
        assert surface.evaluate('document.hasFocus()&&!document.hidden'),'Owner lost foreground before release'
        if peer is not None:assert peer.evaluate("!document.querySelector('[data-exr-branch-preview]')")
        release0=snap();phase('release')
        page.keyboard.up('Meta');meta=False
        wait_renderer(page,surface,"""n=>{const t=__qaBranchTiming.run.r;
          return t.firstCommitFrame?.count===n && t.firstNoGhostFrame!==null;}""",arg=count+2*len(keys),timeout=6)
        phase('pause');release1=snap()
        final={e['id']:e for e in plain_native(surface,'()=>__EDITOR__.getSceneElements()')}
        selected=surface.evaluate('()=>__qaBranchTiming.run.state().picked')
        pairs=verify_graph(baseline,final,source,keys,selected)
        page.keyboard.press('Escape')
        wait_renderer(page,surface,"()=>{const s=__qaBranchTiming.run.state();return !s.hasGhost&&!s.picked.length;}",timeout=6)
        phase('afterIdle',2*len(keys));i0=snap();surface.wait_for_timeout(700);i1=snap()
        readback=surface.evaluate('()=>__qaBranchTiming.run.close()');started=False
        assert not readback['invalid'],readback['invalid']
        inputrows=readback['keys'];delivered=[e for e in inputrows if e['type']=='keydown' and e['code'].startswith('Arrow')]
        assert [e['code'] for e in delivered]==list(keys)
        assert all(e['meta'] and e['foreground'] and not any(e[k] for k in ('ctrl','alt','shift','repeat')) for e in delivered)
        meta_events=[(e['type'],e['meta'],e['foreground']) for e in inputrows if e['code']=='MetaLeft']
        assert meta_events==[('keydown',True,True),('keyup',False,True)],meta_events
        marks=['type','x','y','width','height','points','startBinding','endBinding','boundElements']
        def persisted():
            current=disk(path);records=asset(current)
            return current['files']==saved['files'] and set(records)==set(final) and all(all(final[k].get(f)==records[k].get(f) for f in marks) for k in final)
        G.eventually(persisted,14)
        taps=readback['taps'];gap={k:{**summarize(v),'over25Ms':sum(x>25 for x in v),'over50Point5Ms':sum(x>50.5 for x in v)}
             for k,v in readback['frames'].items()}
        evidence.update(source=source,initialCount=count,worldBranchPairs=pairs,staged=staged,firstCommitState=readback['firstCommitFrame'],
          precommitNativeAndSavedStateUnchanged=True,nativeSavedTopology=True,readback=readback,
          tapToFirstFrame=summarize([t['appearanceAt']-t['from'] for t in taps]),
          tapToSecondStableFrame=summarize([t['stableAt']-t['from'] for t in taps]),frameIntervals=gap,
          releaseToNativeOnChangeMs=(None if not readback['firstNativeChange'] else readback['firstNativeChange']['t']-readback['releaseKey']),
          releaseToFirstCommittedRafMs=readback['firstCommitFrame']['t']-readback['releaseKey'],
          releaseToNoGhostRafMs=readback['firstNoGhostFrame']-readback['releaseKey'],
          cpuDeltas={'held':cpu_delta(pre,held),'release':cpu_delta(release0,release1),'afterIdle':cpu_delta(i0,i1)})
    finally:
        if meta:
            try:page.keyboard.press('Escape')
            finally:page.keyboard.up('Meta')
        open_surface=not page.is_closed() and (surface is page or not surface.is_detached())
        if started and open_surface:
            try:evidence['incompleteInputTrace']=surface.evaluate('()=>__qaBranchTiming.run.close()')
            except Exception:pass
        if session:session.detach()

def configure_native(self,page,report):
    assert page.viewport_size is None,'Benchmark must not emulate a different desktop size'
    report['desktopFixture']={'nativeCanvasReady':True,'emulatedForCDP':False,
        'screen':page.evaluate('[innerWidth,innerHeight,outerWidth,outerHeight,screen.width,screen.height]')}

def run(page,ax,disk,out,report,passed,reference,navigation_idle,**_):
    from live import is_split_frame,TrustedFrameCanvasPointer
    assert page.viewport_size is None and 'Mac' in page.evaluate('navigator.platform')
    store=next(p for p in page.context.pages if p.url==reference+'workspace-picker.html#companion')
    q=G.Session(page,ax,disk,out,report,store)
    profile=q.read_stored(G.PROFILE) or {}
    assert not profile.get('overrides') and not profile.get('secondaryOverrides')
    report['heldBranchPerformance']={'transport':'headed real macOS Chromium with trusted Playwright/CDP input; not Quartz',
        'timing':'rAF observations in browser, controlled taps; timing is not a pass threshold or panel scanout',
        'cadence':'Primary waits for rAF; the MV3 secondary uses passive host polling between inputs. Compare only identical workloads in the same pane.',
        'cpu':'CDP target counters and stable browser PID CPU where exposed, never physical GPU workload',
        'region':'Native-size viewport; camera only normalized before timing. Some batch ghosts are clipped; timings are of stable SVG geometry, not a pixel witness.',
        'idle':'Selected source before the hold, no selection after intentional Escape. Untouched shortcut/default Lens preferences.',
        'arms':[]}
    recorded=report['heldBranchPerformance']['arms']
    browser=None
    if page.context.browser:
        try:browser=page.context.browser.new_browser_cdp_session()
        except Exception:pass
    try:
        for n,name,id in CASES:
            row={'name':name,'pane':'primary'};recorded.append(row)
            if name!='Plan':q.ui(name,'treeitem');q.key('Enter')
            wait_scene(page,page,id,n);navigation_idle(ax);q.require_saved()
            arm(page,page,disk,G.w.BOARD if name=='Plan' else name+'.excalidraw',id,n,['ArrowRight']*32,row,browser)
            row['status']='PASS';write(report,out)
        ext=urlsplit(reference).hostname
        ax.click(SPLIT[0],'treeitem',button='right')
        with page.expect_event('framenavigated',predicate=lambda f:is_split_frame(f,page,ext),timeout=18000) as opened:
            q.ui('Open in other pane','menuitem')
        secondary=opened.value;G.w.native.await_native(secondary);wait_scene(page,secondary,SPLIT[1],1);navigation_idle(ax)
        row={'name':SPLIT[0],'pane':'secondary','pointer':TrustedFrameCanvasPointer(page,secondary)};recorded.append(row)
        arm(page,secondary,disk,SPLIT[0]+'.excalidraw',SPLIT[1],1,['ArrowRight','ArrowRight','ArrowUp'],row,browser,peer=page)
        row['status']='PASS'
        passed('Trusted Mac browser held-Command timing with 32 independent additions on each synthetic large board and secondary ownership')
        report['result']='PASS'
    except Exception as e:
        if recorded:recorded[-1].update(status='FAIL',error=str(e).split('Call log:')[0][:850])
        report['result']='FAIL'
        raise
    finally:
        for row in recorded:
            if row.get('pointer') and not isinstance(row['pointer'],dict):row.pop('pointer')
        if browser:browser.detach()
        write(report,out)

def main():
    global G
    if any(a.split('=')[0] in ('--hosted','--baseline','--only','--cases','--headed','--mac-native-boot') for a in sys.argv[1:]):
        raise SystemExit('This lane always uses the exact headed official Mac browser and dedicated synthetic workload.')
    spec=importlib.util.spec_from_file_location('held_perf_boot',HERE/'v081-gestures.py')
    G=importlib.util.module_from_spec(spec);sys.modules[spec.name]=G;spec.loader.exec_module(G)
    G.TESTS.clear();G.TESTS['held-branch-native-performance']=run
    G.seed=seed;G.run=run;G.MacLongFixture.configure_fixture_viewport=configure_native
    sys.argv.extend(['--headed','--mac-native-boot'])
    return G.main()

if __name__=='__main__':sys.exit(main())
