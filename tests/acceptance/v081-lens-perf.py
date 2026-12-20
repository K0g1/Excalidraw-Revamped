#!/usr/bin/env python3
"""Measure the installed selection magnifier on one 2,400-object synthetic board.

Use the v07 workflow CLI with --installed. Compares default ON (lens iframe
cold), OFF, and ON again in the same profile after browser caches warm. A
second image selection before the lens iframe expires isolates a warm helper.
Numbers apply to this runner only. No display FPS or GPU utilization claims.
"""
import base64
from collections import defaultdict
import importlib.util
import io
import math
import random
import statistics
import sys
import time
from pathlib import Path

from PIL import Image, ImageDraw
from live import blank, rectangle, eventually

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('lensperf_workflow', HERE/'v07-workflow.py')
w = importlib.util.module_from_spec(spec)
spec.loader.exec_module(w)
N = w.native.NATIVE
LENS = 'aside.exr-selection-magnifier'
BMAP = 'canvas.exr-lens-bitmap'
IMAGE = 'magnifier-benchmark-image'
TEXT = 'magnifier-benchmark-label'
FILE = 'a57c0cbac12e6458ebea8aaef1d3a8c0b36d9830'
ORIGINAL = 'Field sample 123'
ENTRY = 'Synthetic note 789'
OBJECTS = 2400
TAPS = 50
MIN_TAP_MS = 48
ASSET_PIGMENT = (184, 33, 111)


def shape_tap(i):
    # A first selection opens the native inspector. Keep the complete grid
    # outside its physical left lane, including the first column on every row.
    return (252 + i%10*103, 85 + i//10*78)


def pigment(i):
    # Unique, non-grey interiors so a stale image cannot match the next shape.
    return (25+(i%10)*23, 26+(i//10)*46, 108+(i%3)*48)


def image_data():
    # 2,000,000 real source pixels; contrast tiles and texture are generated.
    # A fixed-seed granular background produces a nontrivial compressed asset;
    # a solid center provides an unambiguous raster observation even at lens size.
    src = random.Random(81).randbytes(1600*1250)
    im = Image.frombytes('L',(1600,1250),src).convert('RGB')
    draw = ImageDraw.Draw(im)
    draw.rectangle((500,365,1110,880),fill=ASSET_PIGMENT)
    for i,c in enumerate([(230,115,35),(35,125,200),(24,160,92),(225,188,55)]):
        draw.rectangle((65+i*365,65,229+i*365,220),fill=c)
    stream = io.BytesIO()
    im.save(stream,format='PNG')
    return 'data:image/png;base64,'+base64.b64encode(stream.getvalue()).decode('ascii')


def seed(store):
    scene = blank()
    for i in range(OBJECTS-2):
        el = rectangle(i)
        if i<TAPS:
            x,y=shape_tap(i)
            el.update(x=x,y=y,width=66,height=41,type=('rectangle','ellipse','diamond')[i%3],
                      backgroundColor='#%02x%02x%02x'%pigment(i))
        else:
            el.update(x=2400+(i%65)*40,y=1300+(i//65)*31,type=('rectangle','ellipse','diamond')[i%3],
                      width=33,height=24,backgroundColor='#d2e1f5' if i%2 else '#e1d1fa')
        scene['elements'].append(el)
    picture=rectangle(OBJECTS-2)
    picture.update(id=IMAGE,x=258,y=511,width=160,height=125,type='image',fileId=FILE,status='saved',scale=[1,1],crop=None)
    label=rectangle(OBJECTS-1)
    label.update(id=TEXT,type='text',x=440,y=535,width=182,height=32,text=ORIGINAL,originalText=ORIGINAL,
                 containerId=None,fontFamily=2,fontSize=24,lineHeight=1.15,textAlign='left',verticalAlign='top',autoResize=True)
    scene['elements'] += [picture,label]
    scene['files']={FILE:{'id':FILE,'dataURL':image_data(),'mimeType':'image/png','created':1,'lastRetrieved':1}}
    store.evaluate('''async ([path,s])=>{
      const db=await RevWorkspaceCore.Database.open();
      try{const m=await RevWorkspaceCore.Manager.open(db),prev=await m.read(path);await m.save(path,s,prev.revision);}
      finally{db.db.close();}
    }''',[w.BOARD,scene])


def distribution(raw):
    seq=sorted(raw)
    if not seq:return {'n':0}
    pct=lambda q:seq[math.ceil(len(seq)*q)-1]
    return {'n':len(seq),'p50':round(statistics.median(seq),3),'p95':round(pct(.95),3),
            'p99':round(pct(.99),3),'max':round(seq[-1],3)}


PROBE = '''()=>{
  const native=__NATIVE__, lens='aside.exr-selection-magnifier', bitmap='canvas.exr-lens-bitmap';
  const asleep=t=>new Promise(r=>setTimeout(r,t));
  const frame=()=>new Promise(requestAnimationFrame);
  let pointing=null,records=[],longs=null,longObserver=null,raf=0,prev=null;
  function physical(e){if(e.isTrusted&&pointing&&pointing.t===null)pointing.t=performance.now();}
  document.addEventListener('pointerup',physical,true);
  const active=()=>{const o=native.getAppState().selectedElementIds||{};return Object.keys(o).filter(k=>o[k]);};
  const visible=()=>{const a=document.querySelector(lens);return !!a&&!a.hidden&&a.offsetWidth>0&&a.offsetHeight>0;};
  function pixelWitness(c,x,y,expected){
    if(!c||x<2||y<2||x+2>=c.width||y+2>=c.height)return false;
    ++pointing.pixelReads;
    const p=c.getContext('2d').getImageData(x-2,y-2,5,5).data;
    for(let i=0;i<p.length;i+=4)if(p[i+3]>240&&Math.max(...expected.map((v,j)=>Math.abs(p[i+j]-v)))<=10)return true;
    return false;
  }
  function pixels(expected){
    const panel=document.querySelector(lens),c=panel?.querySelector(bitmap);if(!c||panel.hidden||c.width<=2||c.height<=2)return false;
    return pixelWitness(c,Math.floor(c.width/2),Math.floor(c.height/2),expected);
  }
  function witness(p){
    if(p.mode==='native-raster'){
      // Existing native visible canvas only. No extra canvas or decoded
      // image allocation in the OFF arm.
      const c=document.querySelector('.excalidraw__canvas-wrapper > canvas.excalidraw__canvas.static');
      if(!c)return false;
      const r=c.getBoundingClientRect(),[x,y]=p.point;
      return r.width>0&&r.height>0&&pixelWitness(c,
        Math.floor((x-r.x)*c.width/r.width),Math.floor((y-r.y)*c.height/r.height),p.rgb);
    }
    if(p.mode==='lens-ready'){
      const a=document.querySelector(lens),c=a?.querySelector(bitmap);
      // A different image ID clears the existing bitmap to 1x1 before it
      // paints. Observe its size attributes rather than reading the pixels.
      return p.resized&&visible()&&c?.width>2&&c.height>2&&a.querySelector('.exr-lens-status')?.hidden===true;
    }
    return pixels(p.rgb);
  }
  window.__qaLensPerf={
    active,visible,
    arm(id,rgb,on,mode='default',point=null){
      const p=pointing={id,rgb,on,mode,point,t:null,pixelReads:0,resized:false,observer:null};
      if(mode==='lens-ready'){
        const c=document.querySelector(lens+' '+bitmap);
        if(!c)throw Error('Cold Lens boundary must paint before no-readback selection');
        p.observer=new MutationObserver(()=>{p.resized=true;});
        p.observer.observe(c,{attributes:true,attributeFilter:['width','height']});
      }
    },
    async tap(minimum){
      const p=pointing;if(!p||p.t===null)throw Error('No trusted pointer release was measured');
      const timeout=performance.now()+6500;let selected=null,paint=null;
      do{
        const ids=active(),match=ids.length===1&&ids[0]===p.id;
        if(match&&selected===null)selected=performance.now()-p.t;
        if(match&&!p.on&&visible())throw Error('Magnifier painted while disabled');
        if(match&&(p.on||p.mode==='native-raster')&&witness(p)){
          await frame(); // next animation opportunity following the observed raster/paint
          if((p.on?visible():!visible())&&witness(p)){paint=performance.now()-p.t;break;}
        }
        if(match&&!p.on&&p.mode!=='native-raster')break;
        await frame();
      }while(performance.now()<timeout);
      p.observer?.disconnect();
      if(selected===null||(p.on||p.mode==='native-raster')&&paint===null)throw Error('Expected native selection/raster not seen: '+p.id+' '+active());
      const left=minimum-(performance.now()-p.t);if(left>0)await asleep(left);
      pointing=null;return {id:p.id,selectionObservedMs:selected,matchingRasterNextFrameObservedMs:paint,
        witness:p.mode==='lens-ready'?'dom-paint':p.mode==='native-raster'?'native-5x5-pixel':p.on?'lens-5x5-pixel':'selection-only',pixelReadbacks:p.pixelReads};
    },
    sampleStart(){
      records=[];longs=[];prev=null;
      const tick=t=>{if(prev!==null)records.push(t-prev);prev=t;raf=requestAnimationFrame(tick);};
      raf=requestAnimationFrame(tick);
      if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
        longObserver=new PerformanceObserver(list=>longs.push(...list.getEntries().map(e=>e.duration)));
        longObserver.observe({type:'longtask'});
      }
    },
    sampleStop(){
      cancelAnimationFrame(raf);raf=0;
      if(longObserver){longs.push(...longObserver.takeRecords().map(e=>e.duration));longObserver.disconnect();longObserver=null;}
      return {framesMs:records,longTasksMs:longs};
    },
    dispose(){pointing?.observer?.disconnect();document.removeEventListener('pointerup',physical,true);delete window.__qaLensPerf;}
  };
}'''.replace('__NATIVE__',N)


def run(page,ax,disk,out,report,passed,reference,navigation_idle):
    assert report['mode'].startswith('installed'), 'The resource check requires the actual installed ZIP (--installed).'
    c=ax.c
    c.send('Performance.enable')
    browser=page.context.browser
    try:b=browser.new_browser_cdp_session() if browser else None
    except Exception:b=None
    deadline=time.monotonic()+145
    perf_names={'TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','LayoutCount','RecalcStyleCount','V8CompileDuration','Timestamp'}
    paint_names={'Paint','RasterTask','CompositeLayers','UpdateLayerTree','Commit','DrawFrame'}
    trace=[];trace_complete=[True];trace_warnings=[];trace_active=[False]
    def trace_batch(payload):
        for e in payload.get('value',[]):
            if e.get('name') in paint_names and e.get('ph') in ('X','I','i','B','E'):
                trace.append((e['name'],e.get('pid'),e.get('tid'),e.get('dur',0),e.get('ph')))
    def trace_end(_):trace_complete[0]=True
    c.on('Tracing.dataCollected',trace_batch);c.on('Tracing.tracingComplete',trace_end)

    def perf():
        return {v['name']:v['value'] for v in c.send('Performance.getMetrics')['metrics'] if v['name'] in perf_names}
    def primary():
        return {'heap':c.send('Runtime.getHeapUsage'),'dom':c.send('Memory.getDOMCounters')}
    def processes(with_pss=False):
        if not b:return {}
        summary={}
        try:items=b.send('SystemInfo.getProcessInfo')['processInfo']
        except Exception:return {}
        for item in items:
            k=item['type'];pid=item['id'];v=summary.setdefault(k,{'cpu_s':0,'pids':[]})
            v['cpu_s']+=item['cpuTime'];v['pids'].append(pid)
            if with_pss:
                try:
                    with open(f'/proc/{pid}/smaps_rollup') as f:pss=next(int(line.split()[1]) for line in f if line.startswith('Pss:'))
                    v['pssKiB']=v.get('pssKiB',0)+pss;v['pssProcessCount']=v.get('pssProcessCount',0)+1
                except (OSError,StopIteration):pass
        return summary
    def settle_state():
        c.send('HeapProfiler.collectGarbage')
        groups=processes(True)
        return {**primary(),'processes':groups,'allObservedProcessPssKiB':sum(g['pssKiB'] for g in groups.values())
                if groups and all(g.get('pssProcessCount')==len(g['pids']) for g in groups.values()) else None}
    def gpu():
        if not b:return None
        try:info=b.send('SystemInfo.getInfo')['gpu']
        except Exception:return None
        return {k:info.get(k) for k in ['devices','featureStatus']}
    def trace_start():
        trace.clear();trace_complete[0]=False
        try:
            c.send('Tracing.start',{'categories':'devtools.timeline','transferMode':'ReportEvents'});trace_active[0]=True
        except Exception as e:
            trace_active[0]=False;trace_warnings.append(str(e)[:240])
    def trace_snapshot():
        if not trace_active[0]:return None
        try:
            c.send('Tracing.end');deadline=time.monotonic()+6
            while not trace_complete[0] and time.monotonic()<deadline:page.wait_for_timeout(20)
            if not trace_complete[0]:trace_warnings.append('Trace did not finish inside the 6 s collection deadline');return None
            result=defaultdict(lambda:{'events':0,'completeTraceMs':0})
            for name,pid,tid,dur,ph in trace:
                if ph=='E':continue
                row=result[name];row['events']+=1;row['completeTraceMs']+=dur/1000
            return {k:{'events':v['events'],'completeTraceMs':round(v['completeTraceMs'],3)} for k,v in result.items()}
        finally:
            trace_active[0]=False
    def idle_or_work(name,fn,frames=False,painting=False):
        p0=processes();before=perf()
        if painting:trace_start()
        if frames:page.evaluate('()=>__qaLensPerf.sampleStart()')
        started=time.monotonic();v=fn();elapsed=time.monotonic()-started
        watch=page.evaluate('()=>__qaLensPerf.sampleStop()') if frames else None
        after=perf();p1=processes()
        paints=trace_snapshot() if painting else None
        cpu={k:round(g['cpu_s']-p0[k]['cpu_s'],6) for k,g in p1.items()
             if k in p0 and set(g['pids'])==set(p0[k]['pids'])}
        report['lens']['operations'][name]={
            'operationWallSeconds':round(elapsed,3),'rendererCdpDelta':{k:round(after[k]-before[k],6) for k in before if k in after and k!='Timestamp'},
            'processCpuDeltaSecondsStablePidsOnly':cpu,'processInventoryBefore':p0,'processInventoryAfter':p1,
            'schedulingProbe': (None if watch is None else {**watch,'distributionMs':distribution(watch['framesMs']),
                'over25ms':sum(v>25 for v in watch['framesMs']),'over50ms':sum(v>50 for v in watch['framesMs'])}),
            'browserTracePaintAndRaster':paints}
        return v
    def target(id):
        return page.evaluate('''id=>{
          const a='''+N+''',e=a.getSceneElements().find(x=>x.id===id),s=a.getAppState();
          if(!e)return null;
          return [s.offsetLeft+(e.x+e.width/2+s.scrollX)*s.zoom.value,s.offsetTop+(e.y+e.height/2+s.scrollY)*s.zoom.value];
        }''',id)
    def visible():return page.evaluate('()=>__qaLensPerf.visible()')
    def deselect():
        page.keyboard.press('Escape')
        eventually(lambda:page.evaluate('()=>__qaLensPerf.active().length===0 && !__qaLensPerf.visible()'),5)
    def mode(want):
        ax.click('Settings','button');ax.click('Selection magnifier','button')
        def checked():
            row=ax.find('Show selection magnifier','checkbox')
            return next(p['value']['value'] for p in row['properties'] if p['name']=='checked') in (True,'true')
        if checked()!=want:ax.click('Show selection magnifier','checkbox')
        eventually(lambda:checked()==want,5)
        ax.click('Done','button');assert not visible()
    def canvas_hit(id):
        coords=centers[id]
        hit=page.evaluate("""([x,y])=>{
          const e=document.elementFromPoint(x,y),rect=e?.getBoundingClientRect();
          return {hit:e?.matches('canvas.interactive')===true,tag:e?.tagName,
            className:typeof e?.className==='string'?e.className.slice(0,140):null,
            rect:rect&&[rect.x,rect.y,rect.width,rect.height]};
        }""",coords)
        if not hit['hit']:
            report['lens']['blockedFixturePoint']={'id':id,'coords':coords,**hit}
            raise AssertionError(f'Synthetic destination {id} at {coords} is not a real canvas hit: {hit}')
        return coords
    def tap(id,rgb,enabled):
        if time.monotonic()>deadline:raise AssertionError('The synthetic lens workload exceeded its 145-second interaction budget')
        coords=canvas_hit(id)
        page.evaluate('([id,c,on])=>__qaLensPerf.arm(id,c,on)',[id,rgb,enabled]);page.mouse.click(*coords)
        return page.evaluate('ms=>__qaLensPerf.tap(ms)',MIN_TAP_MS)
    def typing():
        page.mouse.dblclick(*canvas_hit(TEXT));edit=page.locator('textarea.excalidraw-wysiwyg')
        edit.wait_for(state='visible',timeout=6500)
        assert edit.count()==1 and edit.input_value()==ORIGINAL
        records=[]
        for value in [ENTRY,ORIGINAL,ENTRY,ORIGINAL]:
            page.keyboard.press('Control+a');page.keyboard.type(value,delay=14)
            observed=edit.input_value();assert observed==value,(observed,value)
            records.append(len(value))
        page.keyboard.press('Escape');edit.wait_for(state='detached',timeout=6500)
        assert page.evaluate('id=>'+N+'.getSceneElements().find(e=>e.id===id).originalText',TEXT)==ORIGINAL
        deselect();return records
    def phase(name,enabled):
        data=report['lens']['phases'][name]={}
        data['noSelectionBeforeGC']=settle_state()
        idle_or_work(name+'/noSelectionQuiet2s', lambda:page.wait_for_timeout(2000))
        def repeated():
            raw=[];samples=[primary()]
            for i in range(TAPS):
                raw.append(tap(f'qa-rect-{i}',pigment(i),enabled))
                if (i+1)%5==0:samples.append(primary())
            return raw,samples
        timings,samples=idle_or_work(name+'/50ShapeSelections',repeated,frames=True,painting=True)
        data['pointerSelections']=timings
        data['rastersMsExcludingFirst']=distribution([v['matchingRasterNextFrameObservedMs'] for v in timings[1:]
                                                       if v['matchingRasterNextFrameObservedMs'] is not None])
        data['primaryTargetMemorySamplesEvery5Taps']=samples
        data['sampledPeakDelta']={
            'v8HeapUsedBytes':max(v['heap']['usedSize'] for v in samples)-samples[0]['heap']['usedSize'],
            **{k:max(v['dom'][k] for v in samples)-samples[0]['dom'][k] for k in ['documents','nodes','jsEventListeners']}}
        data['imageFirst']=idle_or_work(name+'/imageFirst',lambda:tap(IMAGE,ASSET_PIGMENT,enabled),frames=True,painting=True)
        data['selectedImagePostGC']=settle_state()
        idle_or_work(name+'/selectedImageQuiet2s',lambda:page.wait_for_timeout(2000))
        if enabled and name=='defaultOnCold':page.screenshot(path=out/'lens-2mp.png')
        deselect()
        data['imageImmediateReselect']=idle_or_work(name+'/imageImmediateReselect',lambda:tap(IMAGE,ASSET_PIGMENT,enabled),frames=True)
        deselect()
        data['typedCharacterCounts']=idle_or_work(name+'/fourNativeLabelEdits',typing,frames=True,painting=True)
        page.wait_for_timeout(2200)  # feature's 1.8 s helper release plus headroom
        assert not visible();data['noSelectionAfterGC']=settle_state()
    report['lens']={'workload':{'objects':OBJECTS,'timedDistinctShapeSelectionsPerPhase':TAPS,'minimumTapCadenceMs':MIN_TAP_MS,
        'syntheticImagePixels':2000000,'typingInputSetsPerPhase':4,'quietDwellMs':2000,'settingsTransitionsAfterPhases':6},
        'operations':{},'phases':{},'graphicsCapabilitiesOnly':gpu(),'traceWarnings':trace_warnings,
        'notes':[
          'One fresh installed profile on one exact ZIP. Order is default ON (cold helper) → OFF → ON (browser cache warm; first helper still new after OFF). Immediate image reselection captures warm helper separately. Fixed order, not a significance test.',
          'Every scheduled shape and text coordinate must hit the actual interactive canvas before trusted input. Trusted mouse release to the next rAF with matching actual raster pixels after selection; values include automation scheduling and pixel probe. Not OS/display presentation time. The OFF run has no lens latency.',
          'Peak memory is a sampled high-water difference from primary-target V8/DOM snapshots every 5 selections. GC snapshots are taken at each named stable state. Out-of-process lens memory is not counted as page heap.',
          'Linux PSS reports complete browser process groups only where smaps_rollup is readable. Process CPU deltas exclude groups whose PIDs change; see inventory. GPU process CPU and capability metadata do not measure hardware GPU load.',
          'rAF and long-task probes only run during interaction samples; quiet CPU periods do not schedule benchmark rAF, tracing, or polling. Trace category devtools.timeline runs equally in the observed interaction phases and counts browser trace events, not GPU/display frames. Durations can overlap across threads.']}
    eventually(lambda:page.evaluate('()=>'+N+'.getSceneElements().length')==OBJECTS)
    page.evaluate('()=>'+N+'.updateScene({appState:{zoom:{value:1},scrollX:0,scrollY:0,theme:"light"},captureUpdate:"NEVER"})')
    page.locator('.excalidraw').first.focus();page.keyboard.press('v');page.evaluate(PROBE)
    try:
        centers={k:target(k) for k in [*(f'qa-rect-{i}' for i in range(TAPS)),IMAGE,TEXT]}
        surface=page.locator('.excalidraw').first.bounding_box()
        assert all(surface['x']<x<surface['x']+surface['width'] and surface['y']<y<surface['y']+surface['height'] for x,y in centers.values())
        assert not visible()  # leave default setting alone for the cold run
        phase('defaultOnCold',True)
        mode(False);phase('disabled',False)
        mode(True);phase('reEnabledWarmBrowser',True)
        passed('Default ON/OFF/re-enabled: 50 trusted selections, real 2 MP raster and warm reselection, four live editor inputs, and paired quiet samples on the same board')
        report['lens']['toggles']={'startPostGC':settle_state(),'samples':[]}
        for i,enabled in enumerate([False,True]*3,1):
            mode(enabled);result=tap(IMAGE,ASSET_PIGMENT,enabled);deselect()
            if i%2==0:
                page.wait_for_timeout(2200)
                report['lens']['toggles']['samples'].append({'transitions':i,'lastImage':result,'noSelectionPostGC':settle_state()})
        saved=disk();assert len(saved['elements'])==OBJECTS and set(saved['files'])=={FILE}
        assert next(e['originalText'] for e in saved['elements'] if e['id']==TEXT)==ORIGINAL
        # Condense exact paired deltas without treating this one fixed-order
        # sample as proof of a cross-hardware speedup or a leakage trend.
        phases=report['lens']['phases'];ops=report['lens']['operations'];off='disabled'
        def difference(a,b):return None if a is None or b is None else round(a-b,6)
        report['lens']['summaryVsDisabled']={}
        for on in ['defaultOnCold','reEnabledWarmBrowser']:
            pa,pb=phases[on],phases[off];comparisons={}
            for state in ['noSelectionBeforeGC','selectedImagePostGC','noSelectionAfterGC']:
                a,b0=pa[state],pb[state]
                comparisons[state]={'v8HeapUsedBytes':difference(a['heap']['usedSize'],b0['heap']['usedSize']),
                    'allObservedProcessPssKiB':difference(a['allObservedProcessPssKiB'],b0['allObservedProcessPssKiB']),
                    **{k:difference(a['dom'][k],b0['dom'][k]) for k in ['documents','nodes','jsEventListeners']}}
            for stage in ['noSelectionQuiet2s','selectedImageQuiet2s','50ShapeSelections','fourNativeLabelEdits']:
                a,b0=[ops[k+'/'+stage] for k in [on,off]]
                comparisons[stage]={k:difference(a['rendererCdpDelta'].get(k),b0['rendererCdpDelta'].get(k))
                                    for k in ['TaskDuration','ScriptDuration','LayoutDuration','LayoutCount']}
            report['lens']['summaryVsDisabled'][on]=comparisons
        passed('Six preference transitions with real selection, deselection and post-GC snapshots; board object count, image asset and final text intact')
    finally:
        page.evaluate('()=>__qaLensPerf?.dispose()')
        c.remove_listener('Tracing.dataCollected',trace_batch);c.remove_listener('Tracing.tracingComplete',trace_end)
        if b:b.detach()


if __name__=='__main__':
    w.main(sys.modules[__name__])
