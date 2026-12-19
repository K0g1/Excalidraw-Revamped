#!/usr/bin/env python3
"""Compare installed release ZIPs on identical offline synthetic native boards.

Run with v07-workflow.py's --zip/--digest/--version/--browser/--out + --installed.
No hardware FPS/GPU-power claims. Read the JSON metrics and raw frame samples
across independent runs; absolute times will vary on a shared/headless host.
"""
from pathlib import Path
import importlib.util
import math
import statistics
import sys
import time
from live import Ax, blank, rectangle, eventually

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('workflow', HERE/'v07-workflow.py')
workflow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(workflow)
NATIVE = workflow.native.NATIVE
COUNT = 2400


def seed(store):
    scene = blank()
    for i in range(COUNT):
        el = rectangle(i)
        el.update(type=('rectangle','ellipse','diamond')[i%3],
                  backgroundColor=('#ffffff','#f5e9f4','#e3f3ed','#ebf0ff')[i%4])
        scene['elements'].append(el)
    store.evaluate("""async ([path,s])=>{
      const db=await RevWorkspaceCore.Database.open();
      try{const m=await RevWorkspaceCore.Manager.open(db);
        const prev=await m.read(path);await m.save(path,s,prev.revision);}
      finally{db.db.close();}
    }""", [workflow.BOARD, scene])


def run(page, ax, disk, out, report, passed, reference, navigation_idle):
    c = page.context.new_cdp_session(page)
    c.send('Performance.enable')
    br = page.context.browser
    bcdp = br.new_browser_cdp_session() if br else None
    if bcdp:
        info=bcdp.send('SystemInfo.getInfo')['gpu']
        report['graphics']={k:info.get(k) for k in ['devices','featureStatus']}
    mkeys = ['TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration',
             'LayoutCount','RecalcStyleCount','V8CompileDuration']
    def metrics():
        selected={p['name']:p['value'] for p in c.send('Performance.getMetrics')['metrics'] if p['name'] in mkeys}
        return selected
    def procs():
        if not bcdp: return {}
        records=bcdp.send('SystemInfo.getProcessInfo')['processInfo']
        res={}
        for item in records:
            group=res.setdefault(item['type'],{'n':0,'cpu_s':0,'pids':[]})
            group['pids'].append(item['id'])
            group['n']+=1;group['cpu_s']+=item['cpuTime']
            try:
                with open('/proc/'+str(item['id'])+'/smaps_rollup') as fp:
                    pss=next(int(l.split()[1]) for l in fp if l.startswith('Pss:'))
                group['pss_kib']=group.get('pss_kib',0)+pss
                group['pssProcessCount']=group.get('pssProcessCount',0)+1
            except (OSError,StopIteration): pass
        return res
    def snap():
        nonlocal ax
        # AX node IDs created by the inspection session can lengthen the life
        # of detached controls. Keep the same inspection in both builds, but
        # measure once before and again after dropping its session entirely.
        c.send('HeapProfiler.collectGarbage')
        attached={'dom':c.send('Memory.getDOMCounters'),'heap':c.send('Runtime.getHeapUsage')}
        ax.c.detach();page.wait_for_timeout(120);c.send('HeapProfiler.collectGarbage')
        result={'dom':c.send('Memory.getDOMCounters'),'heap':c.send('Runtime.getHeapUsage'),
                'processes':procs(),'whileAccessibilityProbeAttached':attached}
        ax=Ax(page)
        return result
    def selected(tab):
        return any(p.get('name')=='selected' and p['value'].get('value') is True for p in ax.find(tab,'tab')['properties'])
    def cycle_tab():
        for name,n in [('Scratch',0),('Plan',COUNT)]:
            ax.click(name,'tab')
            eventually(lambda: selected(name) and page.evaluate('()=>'+NATIVE+'.getSceneElements().length')==n)
            navigation_idle(ax)
    def settings():
        ax.click('Settings','button')
        ax.find('Workspace settings','dialog')
        page.keyboard.press('Escape')
        eventually(lambda:not ax.names(['dialog']))
    def native_zen():
        for target in [True,False]:
            page.locator('.excalidraw').first.focus()
            page.keyboard.press('Alt+z')
            eventually(lambda: page.evaluate('()=>'+NATIVE+'.getAppState().zenModeEnabled')==target)
            page.mouse.move(880,2)
            page.mouse.move(880,21)
            page.mouse.move(880,220)
    def operation(name, fn):
        page.evaluate("""()=>{window.qaLongTasks=[];window.qaLongObserver=new PerformanceObserver(l=>{
          for(const e of l.getEntries())window.qaLongTasks.push(e.duration)});
          window.qaLongObserver.observe({entryTypes:['longtask']});}""")
        before=metrics();p0=procs();started=time.monotonic();result=fn()
        elapsed=time.monotonic()-started;after=metrics();p1=procs()
        long=page.evaluate("""async()=>{await new Promise(r=>setTimeout(r,0));
          for(const e of qaLongObserver.takeRecords())qaLongTasks.push(e.duration);
          qaLongObserver.disconnect();return qaLongTasks}""")
        record={'elapsed_s':round(elapsed,3),'renderer_cdp_delta':{k:round(after[k]-v,6) for k,v in before.items()},
                'long_tasks_ms':long,'process_cpu_delta_s':{k:round(v['cpu_s']-p0[k]['cpu_s'],4) for k,v in p1.items() if k in p0 and set(v['pids'])==set(p0[k]['pids'])}}
        report.setdefault('operations',{})[name]=record
        return result
    def pan(n):
        return page.evaluate("""async n=>{const a="""+NATIVE+""", frames=[];
          const start=a.getAppState(), x=start.scrollX,y=start.scrollY;let prev=null;
          for(let i=0;i<=n;i++){
            const t=await new Promise(requestAnimationFrame);
            if(prev!==null)frames.push(t-prev);prev=t;
            a.updateScene({appState:{scrollX:x+Math.sin(i*.05)*260,scrollY:y+Math.sin(i*.07)*155},captureUpdate:'NEVER'});
          }
          a.updateScene({appState:{scrollX:x,scrollY:y},captureUpdate:'NEVER'});return frames;}""",n)
    eventually(lambda:page.evaluate('()=>'+NATIVE+'.getSceneElements().length')==COUNT)
    report['workload']={'elements':COUNT,'tabPairsPerBatch':6,'settingsOpenClosePerBatch':8,
                        'zenEnterLeavePerBatch':8,'panFrames':180,'units':'Chrome primary-target DOM/V8 heap after the AX inspection CDP session is dropped (raw attached counters also retained), renderer CDP task seconds, process CPU seconds, Linux process PSS KiB when available; rAF interval ms. The runner’s scheduling is not a physical display benchmark.'}
    # Pointers/key focus are reset before every memory sample. Warm up lazy
    # native/UI caches before comparing two identical batches and re-collect.
    cycle_tab();settings();native_zen();pan(24)
    page.locator('.excalidraw').first.focus()
    page.wait_for_timeout(600)
    report['post_gc']={'warm':snap()}
    for batch in [1,2]:
        operation('tabPairs'+str(batch), lambda:[cycle_tab() for _ in range(6)])
        operation('settingsCycles'+str(batch),lambda:[settings() for _ in range(8)])
        operation('zenCycles'+str(batch),lambda:[native_zen() for _ in range(8)])
        page.locator('.excalidraw').first.focus()
        page.mouse.move(880,220)
        page.wait_for_timeout(600)
        report['post_gc']['batch'+str(batch)]=snap()
    passed('Repeated native Zen, opening/closing Settings, and switching blank / 2,400-element boards twice with the same input sequences')
    frames=operation('pan',lambda:pan(180))
    s=sorted(frames)
    report['pan_frame_ms']={'raw':[round(x,3) for x in frames],'median':round(statistics.median(s),2),
       'p95':round(s[math.ceil(len(s)*.95)-1],2),'p99':round(s[math.ceil(len(s)*.99)-1],2),
       'over25ms':sum(x>25 for x in s),'over50point5ms':sum(x>50.5 for x in s)}
    operation('idle2s', lambda:page.wait_for_timeout(2000))
    assert len(disk()['elements'])==COUNT
    assert selected('Plan') and len(frames)==180
    if bcdp:bcdp.detach()
    c.detach();ax.c.detach()
    passed('Measured fixed 180-frame native pan and no-input idle; saved synthetic scene stayed intact')


if __name__=='__main__':
    workflow.main(sys.modules[__name__])
