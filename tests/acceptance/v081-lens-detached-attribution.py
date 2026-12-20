#!/usr/bin/env python3
"""Isolate exact installed Lens/native detached nodes on fresh Linux Chromium profiles.

Four synthetic arms; no repeated Settings opens, AX snapshots or DOM inspector
handles while measuring. Final Chromium detached-tree class/listener sampling is
for attribution only and happens after all counter/weak-reference snapshots.
"""
import argparse
import hashlib
import importlib.util
import json
import re
import statistics
from pathlib import Path
import sys
import tempfile
import time
from playwright.sync_api import sync_playwright

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('lens_detached_perf',HERE/'v081-lens-perf.py')
perf=importlib.util.module_from_spec(spec);spec.loader.exec_module(perf)
w,N=perf.w,perf.N
ARMS=('native-only-off','native-and-lens-constant-on','preference-only-no-selection','native-image-and-lens-transitions')
LONG_ARMS=('long-native-only-off','long-native-and-lens-on')
ALT='magnifier-benchmark-orange-crop'
ALT_PIGMENT=(230,115,35)
WARMUP=4
PER_BLOCK=6
BLOCKS=6
MAX_BLOCKS=24
EXTENDED=False
MATCHED=False
NATIVE_CONTROL=False
PROFILE='exr.keyboard.v1'
PAIRS=6
ARM=None
CAPS={'pairs':PAIRS,'steps':2*PAIRS,'syntheticObjects':perf.OBJECTS,'sourceImagePixels':2_000_000,'quietAfterPairMs':2250}

# WeakRefs record identities; do not keep removed tree wrappers alive as
# element handles. Attach only inside the owned top editor.
WATCH="""()=>{
  const sets={lens:new WeakSet,native:new WeakSet}, refs={lens:[],native:[]};
  const selectors={lens:'.exr-selection-magnifier,.exr-lens-stage,.exr-lens-bitmap,.exr-magnifier-label',
    native:'.selected-shape-actions-container,[data-viewport-ui-name="stylesPanel"],.App-menu__left,.zoom-actions,.App-toolbar-container'};
  window.__qaLensWeak={
    take(){
      for(const [label,selector] of Object.entries(selectors)){
        for(const e of document.querySelectorAll(selector))if(!sets[label].has(e)){
          sets[label].add(e);refs[label].push(new WeakRef(e));
        }
      }
    },
    summary(){
      return Object.fromEntries(Object.entries(refs).map(([kind,list])=>{
        const counts={distinctSeen:list.length,connected:0,detached:0,collected:0};
        for(const r of list){const e=r.deref();if(!e)counts.collected++;else if(e.isConnected)counts.connected++;else counts.detached++;}
        return [kind,counts];
      }));
    }
  };
}"""

def set_mode(store,value):
    store.evaluate("""async ([k,lensEnabled])=>chrome.storage.local.set({[k]:{
        settings:{lensEnabled,animations:false,lensOpacity:92,lensWidth:260,lensMaxWidth:420},overrides:{},secondaryOverrides:{}}})
    """,[PROFILE,value])

def seed(store):
    perf.seed(store)
    if not NATIVE_CONTROL:  # Published v0.8.0 has no Lens preference.
        set_mode(store,ARM in ('native-and-lens-constant-on','long-native-and-lens-on'))
    if ARM in LONG_ARMS:
        # Create a second selectable native image element, not another file.
        # Its crop is wholly inside the existing 2MP PNG's orange quadrant.
        store.evaluate('''async ([path,id,alt])=>{
          const db=await RevWorkspaceCore.Database.open();
          try{
            const m=await RevWorkspaceCore.Manager.open(db),old=await m.read(path);
            const scene=old.scene,first=scene.elements.find(e=>e.id===id),index=scene.elements.length-3;
            if(first?.type!=="image"||scene.elements[index]?.type==="image")throw Error("Wrong synthetic image fixture");
            scene.elements[index]={...first,id:alt,index:scene.elements[index].index,x:654,y:516,width:156,height:124,
              versionNonce:first.versionNonce+51,crop:{x:81,y:79,width:134,height:118,naturalWidth:1600,naturalHeight:1250}};
            await m.save(path,scene,old.revision);
          }finally{db.db.close();}
        }''',[w.BOARD,perf.IMAGE,ALT])

def detached_group(tree):
    def walk(n):
        yield n
        for k in ('children','shadowRoots','pseudoElements'):
            for c in n.get(k,[]):yield from walk(c)
        for k in ('templateContent','contentDocument'):
            if isinstance(n.get(k),dict):yield from walk(n[k])
    lens=False;native=False;owner={}
    for n in walk(tree):
        tags=n.get('attributes',[])
        attrs=dict(zip(tags[::2],tags[1::2]))
        css=attrs.get('class','').split()
        if any(x=='exr-selection-magnifier' or x.startswith(('exr-lens-','exr-magnifier-')) for x in css):
            lens=True;owner['lens']=' '.join(css)[:120]
        if attrs.get('data-viewport-ui-name') or any(x in {'App-menu__left','selected-shape-actions-container',
                'zoom-actions','layer-ui__wrapper','App-toolbar-container','ToolIcon','Stack'} for x in css):
            native=True;owner['native']=' '.join(css)[:120]
    return ('mixed-tree' if lens and native else 'lens' if lens else 'native' if native else 'unclassified'),owner

def detached_report(cdp):
    out={'roots':{}}
    try:
        rows=cdp.send('DOM.getDetachedDomNodes')['detachedNodes']
    except Exception as e:
        return {'unavailable':str(e).splitlines()[0][:180]}
    out['totalRoots']=len(rows)
    # Whole-document metrics come from before the inspector call; do not
    # infer event ownership from counters when the root/handler was not seen.
    complete=0
    for row in rows:
        tree=row.get('treeNode',{}); kind,classes=detached_group(tree)
        agg=out['roots'].setdefault(kind,{'count':0,'retainedNodeIds':0,'queriedRoots':0,'listenerRecords':0,'examples':[]})
        agg['count']+=1;agg['retainedNodeIds']+=len(row.get('retainedNodeIds',[]))
        if len(agg['examples'])<4:agg['examples'].append({'nodeName':tree.get('nodeName'),'knownClasses':classes})
        if kind=='unclassified' or complete>=120:continue
        ident=({'backendNodeId':tree['backendNodeId']} if tree.get('backendNodeId') else
               {'nodeId':tree['nodeId']} if tree.get('nodeId') else None)
        if not ident:continue
        object_id=None
        try:
            result=cdp.send('DOM.resolveNode',ident)
            object_id=result['object'].get('objectId')
            if object_id:
                a=cdp.send('DOMDebugger.getEventListeners',{'objectId':object_id,'depth':-1,'pierce':True})
                agg['queriedRoots']+=1;agg['listenerRecords']+=len(a['listeners']);complete+=1
        except Exception:
            continue
        finally:
            if object_id:
                try:cdp.send('Runtime.releaseObject',{'objectId':object_id})
                except Exception:pass
    return out

# Report OS accounting separately from live V8 allocations. Anonymous/private pages
# may be allocator caches; post-GC process PSS by itself does not prove a leak.
MEMORY_FIELDS=('Rss','Pss','Pss_Anon','Pss_File','Pss_Shmem','Private_Clean',
               'Private_Dirty','Anonymous','SwapPss')

def linux_memory(pid):
    try:
        with open(f'/proc/{pid}/smaps_rollup') as f:
            fields={name:int(parts[0]) for line in f if ':' in line
                    for name,rest in [line.split(':',1)] if name in MEMORY_FIELDS
                    for parts in [rest.split()] if len(parts)==2 and parts[1]=='kB'}
        return fields
    except (OSError,ValueError):
        return {}

SMAPS_HEADER=re.compile(r'^[0-9a-f]+-[0-9a-f]+\s+[rwxps-]{4}\s+[0-9a-f]+\s+[0-9a-f]+:[0-9a-f]+\s+(\d+)(?:\s+(.*))?$')
SMAPS_FIELDS=('Rss','Pss','Shared_Clean','Shared_Dirty','Private_Clean','Private_Dirty','Anonymous','SwapPss')

def mapping_class(inode,name):
    name=(name or '').strip().lower()
    leaf=name.rsplit('/',1)[-1]
    if name.startswith(('/memfd:','memfd:')):return 'memfd'
    if 'ashmem' in name and name.startswith('/dev/'):return 'ashmem-device'
    if name.startswith('/dev/shm/') or name.startswith('[anon_shmem:'):return 'shared-memory'
    if name.startswith(('/dev/dri/','/dev/nvidia','/dev/dxg')):return 'graphics-device'
    if name.startswith(('/tmp/','/var/tmp/','/dev/shm/')) and ('chromium' in leaf or 'chrome' in leaf):
        return 'chromium-temp-deleted' if name.endswith(' (deleted)') else 'chromium-temp'
    if 'swiftshader' in leaf or leaf.startswith(('libegl','libgles','libvulkan')):return 'graphics-library'
    if name.startswith('/tmp/') or name.startswith('/var/tmp/'):
        return 'other-temp-deleted' if name.endswith(' (deleted)') else 'other-temp'
    if name=='[heap]':return 'anonymous-heap'
    if name.startswith('[stack'):return 'anonymous-stack'
    if not inode or (name.startswith('[') and name.endswith(']')):return 'other-anonymous'
    if leaf.endswith(('.pak','.bin','.dat','.so')) or leaf in ('chrome','chromium'):
        return 'code-or-packaged-resource'
    return 'other-mapped-file-deleted' if name.endswith(' (deleted)') else 'other-mapped-file'

def mapped_memory(pid):
    # Never publish raw memory addresses, filenames or filesystem paths. CDP
    # supplies only PIDs belonging to this disposable, checked browser.
    groups={}
    try:
        with open(f'/proc/{pid}/smaps') as f:
            cohort=None
            for line in f:
                head=SMAPS_HEADER.match(line)
                if head:
                    inode,name=head.groups()
                    cohort=groups.setdefault(mapping_class(int(inode),name),{'mappings':0})
                    cohort['mappings']+=1
                elif cohort is not None and ':' in line:
                    label,value=line.split(':',1)
                    if label in SMAPS_FIELDS:
                        parts=value.split()
                        if len(parts)==2 and parts[1]=='kB':cohort[label]=cohort.get(label,0)+int(parts[0])
        return groups
    except (OSError,ValueError):
        return {}

def trajectory(samples):
    # First/last thirds reduce sensitivity to one noisy endpoint. Never use this
    # descriptive delta, or a single successful run, to assert an asymptote.
    width=max(1,len(samples)//3)
    def compare(values):
        if not values or any(v is None for v in values):return None
        first=statistics.median(values[:width]);last=statistics.median(values[-width:])
        return {'firstMedian':first,'lastMedian':last,'delta':last-first}
    return {'blocksPerWindow':width,'pssKiB':compare([s['pssKiB'] for s in samples]),
            'primaryLiveV8UsedBytes':compare([s['v8UsedBytes'] for s in samples]),
            'primaryBackingStoreBytes':compare([s['primaryHeapBytes'].get('backingStorageSize') for s in samples]),
            'helperFrames':compare([s['helperFrames'] for s in samples]),
            'documents':compare([s['dom']['documents'] for s in samples]),
            'nodes':compare([s['dom']['nodes'] for s in samples]),
            'listeners':compare([s['dom']['jsEventListeners'] for s in samples])}

def run_long(page,ax,disk,report,passed,reference,out):
    ax.c.detach()
    cdp=page.context.new_cdp_session(page)
    browser=page.context.browser
    b=browser.new_browser_cdp_session() if browser else None
    enable=ARM=='long-native-and-lens-on'
    receipt=report['lensLongResources']={
        'enabled':enable,'publicNativeOnlyControl':NATIVE_CONTROL,'browserProduct':b.send('Browser.getVersion')['product'] if b else None,
        'warmupPicks':WARMUP,'measuredPicks':PER_BLOCK*BLOCKS,
        'stepsPerBlock':PER_BLOCK,'matchedReadbackControl':MATCHED,'blocks':[],'minimumTapMs':perf.MIN_TAP_MS,'idleMs':CAPS['quietAfterPairMs'],
        'notes':['Fresh installed profile. Alternating two real image elements referencing one unchanged 2MP OPFS asset. One is a native crop with a distinct orange pixel oracle.',
                 'Every warm and idle process snapshot reports all readable Chrome PIDs and roles. A null total means a PID was unreadable, not zero. Same-PID figures are intersections with the first corresponding warm/idle phase, never cross-profile.',
                 'Idle begins immediately after deselection, waits beyond the timeout for helper release, then collects primary V8 garbage. All strict document checks use the same quiet collected pre-pick baseline.',
                 'A known extra real iframe document after the final measurement checks that the document guard rejects retention; it never changes the measured selection workload. No hardware GPU measurements or OS memory pressure. Optional final Chromium cache-pressure sample is diagnostic, not ordinary idle.',
                 'Matched ON reads Lens pixels only for two warmup and two final-block selections; all intermediate cold renderer epochs use non-pixel DOM paint checks. Matched OFF reads only the existing native canvas.']}
    page.wait_for_function("()=>"+N+".getSceneElements().length===2400")
    page.evaluate('()=>'+N+'.updateScene({appState:{zoom:{value:1},scrollX:0,scrollY:0},captureUpdate:"NEVER"})')
    page.evaluate(perf.PROBE)
    deadline=time.monotonic()+max(95,12*BLOCKS)
    initial=disk()
    digests={id:hashlib.sha256(f['dataURL'].encode('ascii')).hexdigest() for id,f in initial['files'].items()}
    assert set(digests)=={perf.FILE}
    assert {e['id']:e['fileId'] for e in initial['elements'] if e['type']=='image'}=={
        perf.IMAGE:perf.FILE,ALT:perf.FILE}
    receipt['soleAssetDataSha256']=digests[perf.FILE]
    initial_documents=None
    def count_helper():
        return sum(f.url.startswith(reference+'editor-pane.html#selection-lens-') for f in page.frames)
    def probe(stage,baseline=None,*,mappings=False):
        processes=[]
        if b:
            for row in b.send('SystemInfo.getProcessInfo')['processInfo']:
                v={'pid':row['id'],'kind':row['type'],'pssKiB':None}
                v['rollupKiB']=linux_memory(v['pid'])
                v['pssKiB']=v['rollupKiB'].get('Pss')
                if mappings:v['mapClassesKiB']=mapped_memory(v['pid'])
                processes.append(v)
        live={x['pid']:x for x in processes if x['pssKiB'] is not None}
        heap=cdp.send('Runtime.getHeapUsage')
        result={'stage':stage,'dom':cdp.send('Memory.getDOMCounters'),
            'primaryHeapBytes':heap,'v8UsedBytes':heap['usedSize'],
            'helperFrames':count_helper(),'processes':processes,
            'pssKiB':sum(x['pssKiB'] for x in live.values()) if processes and len(live)==len(processes) else None}
        if baseline:
            old={x['pid']:x for x in baseline['processes'] if x['pssKiB'] is not None}
            same=sorted(pid for pid in old.keys()&live.keys() if old[pid]['kind']==live[pid]['kind'])
            result['samePidPssVsWarmup']={'pids':same,
                'baselineKiB':sum(old[pid]['pssKiB'] for pid in same) if same else None,
                'currentKiB':sum(live[pid]['pssKiB'] for pid in same) if same else None}
        return result
    def require_idle(s,documents):
        assert s['helperFrames']==0,'Lens helper did not release after deselection and idle grace'
        if documents is not None:
            assert s['dom']['documents']==documents,('Unexpected retained documents after idle',s['dom'],documents)
    def idle(baseline=None,stage='same-idle-after-release-and-gc',*,mappings=False):
        page.keyboard.press('Escape')
        page.wait_for_function("()=>__qaLensPerf.active().length===0 && !__qaLensPerf.visible()",timeout=5000)
        page.wait_for_timeout(CAPS['quietAfterPairMs'])
        for _ in range(2):
            cdp.send('HeapProfiler.collectGarbage');page.wait_for_timeout(45)
        s=probe(stage,baseline,mappings=mappings)
        receipt['lastIdleBeforeGuard']=s # preserve raw evidence if the gate fires
        require_idle(s,initial_documents)
        return s
    def picks(count,*,verify_boundaries=False):
        out=[]
        for i in range(count):
            assert time.monotonic()<deadline,'Bounded long resource workload deadline exceeded'
            id,pigment=(perf.IMAGE,perf.ASSET_PIGMENT) if i%2==0 else (ALT,ALT_PIGMENT)
            point=page.evaluate("""id=>{
                const a="""+N+""",s=a.getAppState(),e=a.getSceneElements().find(v=>v.id===id);
                if(!e||e.type!=="image")throw Error("Missing synthetic image");
                const [x,y]=[s.offsetLeft+(e.x+e.width/2+s.scrollX)*s.zoom.value,s.offsetTop+(e.y+e.height/2+s.scrollY)*s.zoom.value];
                if(!document.elementFromPoint(x,y)?.matches("canvas.interactive"))throw Error("Synthetic image point did not hit the native canvas");
                return [x,y];
            }""",id)
            if not MATCHED:mode='default'
            elif not enable:mode='native-raster'
            elif verify_boundaries and i in (0,count-1):mode='default'
            else:mode='lens-ready'
            page.evaluate('args=>__qaLensPerf.arm(...args)',[id,list(pigment),enable,mode,point])
            page.mouse.click(*point)
            sample=page.evaluate('ms=>__qaLensPerf.tap(ms)',perf.MIN_TAP_MS)
            if mode=='lens-ready':assert sample['pixelReadbacks']==0 and sample['witness']=='dom-paint'
            if mode=='native-raster':assert sample['pixelReadbacks']>=2 and sample['witness']=='native-5x5-pixel'
            if MATCHED and mode=='default':assert sample['pixelReadbacks']>=2 and sample['witness']=='lens-5x5-pixel'
            out.append(sample)
        assert [s['id'] for s in out]==[perf.IMAGE,ALT]*(count//2)
        return out
    try:
        # Fresh renderer attachment briefly reports extra native documents,
        # even with Lens OFF. Freeze the exact document gate only after both
        # the same idle interval and the same two primary collections.
        receipt['startupBeforeIdleGC']=probe('fresh-attachment-before-idle-gc')
        receipt['startup']=idle(stage='before-first-preview-idle-and-gc',mappings=EXTENDED)
        initial_documents=receipt['startup']['dom']['documents']
        assert initial_documents>=1
        receipt['warmupSelections']=picks(WARMUP,verify_boundaries=True)
        warm=receipt['warmupSelected']=probe('after-warmup-selected')
        assert warm['helperFrames']<=int(enable),'Unexpected Lens helper while selected'
        quiet=receipt['warmupIdle']=idle()
        for i in range(1,BLOCKS+1):
            row={'block':i,'totalPicks':WARMUP+i*PER_BLOCK,'selections':picks(PER_BLOCK,verify_boundaries=i==BLOCKS)}
            receipt['blocks'].append(row)
            row['warm']=probe('warm-selected',warm)
            assert row['warm']['helperFrames']<=int(enable),'Unexpected Lens helper while selected'
            row['idle']=idle(quiet,mappings=EXTENDED and i in (1,BLOCKS//2,BLOCKS))
            # A timed-out runner still has the latest fully completed block.
            (out/'workflow.partial').write_text(json.dumps(report))
            (out/'workflow.partial').replace(out/'workflow.json')
        if MATCHED and enable:
            measured=[pick for block in receipt['blocks'] for pick in block['selections']]
            assert sum(pick['pixelReadbacks']>0 for pick in measured)==2
        receipt['ordinaryIdleTrend']=trajectory([block['idle'] for block in receipt['blocks']])
        if EXTENDED:
            # No new selection or input during these measurements. Do not press
            # Escape again (even on an empty selection it dispatches an event).
            receipt['terminalIdle']=[]
            last_idle=time.monotonic()
            for at_seconds in (15,45):
                page.wait_for_timeout(max(0,1000*(last_idle+at_seconds-time.monotonic())))
                for _ in range(2):
                    cdp.send('HeapProfiler.collectGarbage');page.wait_for_timeout(45)
                sample=probe('uninterrupted-idle-and-gc',quiet,mappings=at_seconds==45)
                sample['secondsSinceLastIdle']=round(time.monotonic()-last_idle,3)
                require_idle(sample,initial_documents);receipt['terminalIdle'].append(sample)
        final=disk()
        assert final['elements']==initial['elements'] and final['files']==initial['files'],'Pure image selection changed the saved board or asset'
        # Positive control after every measurement: a real extra same-origin
        # document (no script or networking) must trip the exact same guard.
        page.evaluate('''()=>{
          const f=document.createElement("iframe");f.id="qaExtraLensDocument";
          f.hidden=true;f.inert=true;f.srcdoc="<p id=qaExtraLensMarker>synthetic control</p>";
          document.body.append(f);
        }''')
        control=receipt['positiveDocumentControl']={}
        try:
            page.wait_for_function('()=>!!document.getElementById("qaExtraLensDocument")?.contentDocument?.getElementById("qaExtraLensMarker")')
            control['withExtra']=probe('known-extra-document-after-measurements')
            assert control['withExtra']['dom']['documents']>initial_documents,control['withExtra']
            try:require_idle(control['withExtra'],initial_documents)
            except AssertionError as e:
                assert e.args[0][0]=='Unexpected retained documents after idle'
                control['strictGuardRejectedExtra']=True
            else:raise AssertionError('Document guard accepted a known extra document')
        finally:
            page.evaluate('()=>document.getElementById("qaExtraLensDocument")?.remove()')
        control['afterRemoval']=idle(quiet,stage='settled-after-control-document-removal')
        if EXTENDED:
            # This is a notification inside this disposable Chrome only. It
            # never induces OS pressure and is deliberately after every normal
            # sample. A reduction suggests reclaimable memory, not its owner.
            pressure=receipt['optionalCachePressure']={'level':'critical','scope':'disposable Chromium only'}
            pressure['before']=probe('before-test-only-pressure',quiet,mappings=True)
            try:
                cdp.send('Memory.simulatePressureNotification',{'level':'critical'})
            except Exception as e:
                pressure['available']=False;pressure['reason']=str(e).splitlines()[0][:180]
            else:
                pressure['available']=True
                page.wait_for_timeout(3000)
                for _ in range(2):
                    cdp.send('HeapProfiler.collectGarbage');page.wait_for_timeout(45)
                pressure['after']=probe('post-test-only-pressure-and-gc',quiet,mappings=True)
        passed('Trusted image/crop picks preserved the 2MP asset and board, all idle document counts, and zero idle helpers; '+('verified both distinct Lens rasters' if enable else 'verified native selection with no Lens visible'))
    finally:
        page.evaluate('()=>__qaLensPerf?.dispose()')
        cdp.detach()
        if b:b.detach()

def run(page,ax,disk,out,report,passed,reference,navigation_idle):
    if ARM in LONG_ARMS:
        return run_long(page,ax,disk,report,passed,reference,out)
    ax.c.detach()
    cdp=page.context.new_cdp_session(page)
    browser=page.context.browser
    b=browser.new_browser_cdp_session() if browser else None
    store=next(p for p in page.context.pages if p.url.startswith(reference+'workspace-picker.html'))
    receipt=report['lensDetached']={'samples':[],'arm':ARM,'caps':CAPS}
    page.wait_for_function("()=>"+N+".getSceneElements().length===2400")
    page.evaluate('()=>'+N+'.updateScene({appState:{zoom:{value:1},scrollX:0,scrollY:0},captureUpdate:"NEVER"})')
    page.evaluate(perf.PROBE); page.evaluate(WATCH)
    def helper_count():
        # CDP frame inventory without binding element handles.
        return sum(f.url.startswith(reference+'editor-pane.html#selection-lens-') for f in page.frames)
    def snapshot(step,selection_samples):
        page.wait_for_timeout(CAPS['quietAfterPairMs'])
        for _ in range(2):
            cdp.send('HeapProfiler.collectGarbage');page.wait_for_timeout(45)
        counters=cdp.send('Memory.getDOMCounters')
        heap=cdp.send('Runtime.getHeapUsage')
        weak=page.evaluate('()=>__qaLensWeak.summary()')
        helper=helper_count()
        assert helper==0,'Transient renderer frame outlived empty selection and release grace'
        pss=None
        if b:
            totals=[]
            for row in b.send('SystemInfo.getProcessInfo')['processInfo']:
                try:
                    with open(f"/proc/{row['id']}/smaps_rollup") as f:
                        totals.append(next(int(l.split()[1]) for l in f if l.startswith('Pss:')))
                except (OSError,StopIteration):
                    totals=[];break
            if totals:pss=sum(totals)
        receipt['samples'].append({'step':step,'dom':counters,'v8UsedBytes':heap['usedSize'],
                                   'weakRefs':weak,'helperFramesDuringIdle':helper,'pssKiB':pss,
                                   'selectionSamples':selection_samples})
    point=page.evaluate("""id=>{
        const a="""+N+""",s=a.getAppState(),e=a.getSceneElements().find(v=>v.id===id);
        return [s.offsetLeft+(e.x+e.width/2+s.scrollX)*s.zoom.value,s.offsetTop+(e.y+e.height/2+s.scrollY)*s.zoom.value];
    }""",perf.IMAGE)
    initial=ARM=='native-and-lens-constant-on'
    switching=ARM in ('preference-only-no-selection','native-image-and-lens-transitions')
    scene_actions=ARM!='preference-only-no-selection'
    last=time.monotonic()
    try:
        snapshot(0,[])
        samples=[]
        for i in range(1,2*PAIRS+1):
            if time.monotonic()-last>95:raise AssertionError('Bounded per-profile interaction timeout')
            mode=(i%2==1 if switching else initial)
            if switching:set_mode(store,mode)
            # The same pause every step; controls run the same renderer focus.
            page.wait_for_timeout(180)
            if scene_actions:
                hit=page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.matches('canvas.interactive')===true",point)
                assert hit,'Synthetic image tap did not hit the actual native canvas'
                page.evaluate('([id,p,on])=>__qaLensPerf.arm(id,p,on)',[perf.IMAGE,list(perf.ASSET_PIGMENT),mode])
                page.mouse.click(*point)
                samples.append(page.evaluate('()=>__qaLensPerf.tap(0)'))
                page.evaluate('()=>__qaLensWeak.take()')
                page.keyboard.press('Escape')
            page.wait_for_function("()=>__qaLensPerf.active().length===0 && !__qaLensPerf.visible()",timeout=5500)
            if i%2==0:
                snapshot(i,samples);samples=[]
        data=disk();assert len(data['elements'])==perf.OBJECTS and set(data['files'])=={perf.FILE}
        receipt['detached']=detached_report(cdp)
        passed('Fresh installed profile completed its isolated native/Lens selection arm without changing the drawing')
    finally:
        page.evaluate('()=>__qaLensPerf?.dispose()')
        cdp.detach()
        if b:b.detach()

def main():
    global ARM,BLOCKS,EXTENDED,NATIVE_CONTROL,MATCHED
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--zip',required=True,type=Path);p.add_argument('--digest',required=True)
    p.add_argument('--browser',required=True);p.add_argument('--version',default='0.8.1')
    p.add_argument('--out',required=True,type=Path)
    modes=p.add_mutually_exclusive_group()
    modes.add_argument('--long-resources',action='store_true',help='Append standard warm ON/OFF trajectories to the short detached-tree arms')
    modes.add_argument('--image-only',choices=('candidate','native-control','matched'),help='Run only extended image trajectories (matched varies pixel sampling on the candidate).')
    p.add_argument('--blocks',type=int,choices=range(6,MAX_BLOCKS+1),help='Measured blocks of six image/crop picks for --image-only (maximum 144 picks)')
    a=p.parse_args()
    if a.blocks is not None and not a.image_only:p.error('--blocks requires --image-only')
    EXTENDED=bool(a.image_only);NATIVE_CONTROL=a.image_only=='native-control';MATCHED=a.image_only=='matched'
    if EXTENDED and (a.version=='0.8.0')!=NATIVE_CONTROL:p.error('Use --image-only native-control only with the public v0.8.0')
    BLOCKS=(a.blocks or (12 if MATCHED else MAX_BLOCKS)) if EXTENDED else 6
    assert __debug__ and hashlib.sha256(a.zip.read_bytes()).hexdigest()==a.digest
    if NATIVE_CONTROL and a.digest!='74db9cc42b1ead6b0116d5e82b8dad9c47863cafde8e65fc8670282e1dead4f5':p.error('Wrong published v0.8.0 archive digest')
    arms=(LONG_ARMS[:1] if NATIVE_CONTROL else LONG_ARMS) if EXTENDED else (ARMS+LONG_ARMS if a.long_resources else ARMS)
    a.out.mkdir(parents=True,exist_ok=True)
    failure=[]
    with tempfile.TemporaryDirectory(prefix='exr-lens-retention-') as td,sync_playwright() as pw:
        td=Path(td).resolve(); ext=td/'extension';manifest=w.native.unpack(a.zip,ext,a.version)
        for ARM in arms:
            out=a.out/ARM;out.mkdir(exist_ok=True)
            report={'mode':'installed synthetic Lens attribution','sha256':a.digest,'version':a.version,'passed':[]}
            flags=['--disable-dev-shm-usage','--site-per-process','--disable-extensions-except='+str(ext),'--load-extension='+str(ext)]
            profile=td/ARM
            ctx=None
            try:
                ctx=pw.chromium.launch_persistent_context(profile,headless=True,executable_path=a.browser,args=flags,
                    ignore_default_args=['--disable-extensions'],viewport={'width':1630,'height':960},screen={'width':1920,'height':1280})
                report['installIsolation']=w.verify_launch_profile(ctx,profile,ext)
                w.exercise(ctx,ext,manifest,report,out,True,sys.modules[__name__])
                report['complete']=True
            except Exception as e:
                report['error']=str(e).split('Call log:')[0];failure.append(ARM)
            finally:
                try:
                    if ctx is not None:ctx.close()
                finally:(out/'workflow.json').write_text(json.dumps(report,indent=2)+'\n')
    if failure:raise AssertionError('Preserved failed lens attribution arms: '+', '.join(failure))

if __name__=='__main__':
    main()
