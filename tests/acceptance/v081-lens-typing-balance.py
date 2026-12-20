#!/usr/bin/env python3
"""Counterbalance true installed lens-on/off typing on two 2,400-object panes.

Uses the same fixed 2MP image/pane/caption order within each comparison. A
short targeted diagnostic, not a physical refresh rate or GPU benchmark.
"""
import hashlib
import importlib.util
from pathlib import Path
import sys
import time

from live import TrustedFrameCanvasPointer, blank, eventually, rectangle

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('lens_typing_fixture',HERE/'v081-lens-perf.py')
perf=importlib.util.module_from_spec(spec);spec.loader.exec_module(perf)
w,N=perf.w,perf.N
LENS,IMAGE,FILE=perf.LENS,perf.IMAGE,perf.FILE
FREE,BOX,CAPTION='balance-free','balance-box','balance-bound'
TEXTAREA='textarea.excalidraw-wysiwyg'
ORIGINAL='Field sample 123'
BOUND={'primary':'Field sample 123','secondary':'Field sample 321'}
OWNER_RGB={'primary':[255,238,198],'secondary':[210,239,243]}
TRANSIENT='Longer label 98765'
ORDER=(False,True,True,False,True,False,False,True)
# Two primary-first and two secondary-first in each mode; both orders occur
# in each of the two counterbalanced blocks.
LEFT_FIRST=(True,True,False,False,False,True,False,True)
DRAW_FIELDS=('id','type','x','y','width','height','angle','strokeColor','backgroundColor',
             'strokeWidth','strokeStyle','fillStyle','roughness','opacity','fontFamily','fontSize',
             'lineHeight','textAlign','verticalAlign','containerId','boundElements','text','originalText',
             'fileId','status','crop','scale','roundness','autoResize')
WATCH=(FREE,BOX,CAPTION,IMAGE)
PHASE_FIELDS=('fontFamily','fontSize','fontStyle','fontWeight','color','direction','textAlign','lineHeight')
CAPS={'objectsPerPane':perf.OBJECTS,'sourceImagePixels':2_000_000,'maxLensBackingPixels':720*480*4,
      'maxPrimaryLensWorkerFrames':1,'blocks':8,'textTargetsPerPane':2,'paneVisitsPerBlock':2,
      'inputTransactionsPerTarget':2,'interactionDeadlineSeconds':195}
CAMERA='()=>{const s='+N+'.getAppState();return [s.zoom.value,s.scrollX,s.scrollY]}'
# A native double-click may select a word or the whole label. Show a genuine
# mirrored DOM selection in that state; a collapsed native selection (after
# the trusted ArrowLeft) must show a caret instead. The animation may be in its
# blink-off frame, so check the displayed caret's shape, not its opacity.
PAINTED_WITNESS="""([requireCaret,pigment])=>{
  const a=document.querySelector('aside.exr-selection-magnifier'),
    t=document.querySelector('textarea.excalidraw-wysiwyg'),ink=a?.querySelector('.exr-magnifier-text'),
    node=ink?.firstChild,caret=a?.querySelector('.exr-magnifier-caret:not([hidden])');
  const start=t?.selectionStart??null,end=t?.selectionEnd??null;
  const live=!!t&&document.activeElement===t;
  const panel=!!a&&!a.hidden;
  const glyphs=panel&&!!t&&!!ink&&!ink.closest('[hidden]')&&typeof node?.data==='string'&&node.data===t.value&&node.data.length>0;
  let glyphVisible=false,ownerPaint=!pigment;
  if(glyphs){
    const r=document.createRange();r.selectNodeContents(node);
    const g=r.getBoundingClientRect(),b=a.querySelector('.exr-lens-stage').getBoundingClientRect();
    const color=getComputedStyle(ink).color;
    glyphVisible=!!g.width&&!!g.height&&g.right>b.left&&g.left<b.right&&g.top<b.bottom&&g.bottom>b.top&&
      color!=='transparent'&&color!=='rgba(0, 0, 0, 0)';
  }
  if(pigment&&panel){
    const c=a.querySelector('canvas.exr-lens-bitmap');
    if(c.width>=9&&c.height>=9){
      const p=c.getContext('2d').getImageData(Math.floor(c.width/2)-4,Math.floor(c.height/2)-4,9,9).data;
      let hits=0;
      for(let i=0;i<p.length;i+=4)if(p[i+3]>=235&&pigment.every((v,j)=>Math.abs(v-p[i+j])<=12))++hits;
      ownerPaint=hits>=30;
    }
  }
  const mirrored=live&&glyphVisible&&ownerPaint;
  const collapsed=start!==null&&start===end;
  const cursor=!!caret&&caret.getBoundingClientRect().height>0;
  const selected=!collapsed&&mirrored&&[...CSS.highlights??[]].some(([name,highlight])=>
    name.startsWith('exr-lens-label-selection-')&&[...highlight].some(r=>
      r.startContainer===node&&r.endContainer===node&&r.startOffset===start&&r.endOffset===end));
  return {ready:mirrored&&(collapsed?cursor:!requireCaret&&selected&&!cursor),
    mirrored,glyphVisible,ownerPaint,collapsed,cursor,selected,start,end,panelVisible:panel,nativeActive:live};
}"""



def seeded_board(url,side):
    s=blank();offset=11 if side=='secondary' else 0
    owner_fill='#%02x%02x%02x'%tuple(OWNER_RGB[side])
    for i in range(perf.OBJECTS-4):
        el=rectangle(i)
        el.update(x=2400+(i%70)*38,y=1200+(i//70)*35,width=29,height=26,
                  type=('rectangle','diamond','ellipse')[i%3],backgroundColor=('#d5f1ee','#f1e7fa')[i%2])
        s['elements'].append(el)
    def item(i,key,kind,x,y,width,height,**extra):
        e=rectangle(perf.OBJECTS-4+i)
        e.update(id=key,type=kind,x=x,y=y,width=width,height=height,versionNonce=802+i+offset,**extra)
        s['elements'].append(e)
    item(0,IMAGE,'image',264,106,152,119,fileId=FILE,status='saved',scale=[1,1],crop=None)
    opts={'text':ORIGINAL,'originalText':ORIGINAL,'fontFamily':2,'fontSize':23,'lineHeight':1.15,
          'textAlign':'left','verticalAlign':'top','autoResize':True,'strokeColor':'#243553','backgroundColor':'transparent'}
    item(1,FREE,'text',265,265,183,29,containerId=None,**opts)
    item(2,BOX,'rectangle',264,356,219,88,strokeColor='#60456c',backgroundColor=owner_fill,
         fillStyle='solid',boundElements=[{'type':'text','id':CAPTION}])
    item(3,CAPTION,'text',283,384,181,29,containerId=BOX,
         **{**opts,'text':BOUND[side],'originalText':BOUND[side],'textAlign':'center','verticalAlign':'middle','autoResize':False})
    s['files']={FILE:{'id':FILE,'dataURL':url,'mimeType':'image/png','created':1,'lastRetrieved':1}}
    return s


def seed(store):
    url=perf.image_data()
    for side,path in (('primary',w.BOARD),('secondary','Mirror.excalidraw')):
        store.evaluate("""async ([path,s])=>{
          const db=await RevWorkspaceCore.Database.open();
          try {const m=await RevWorkspaceCore.Manager.open(db),p=await m.read(path);
               await m.save(path,s,p.revision);}
          finally {db.db.close();}
        }""",[path,seeded_board(url,side)])


def mode(ax,page,enabled):
    ax.click('Settings','button');ax.click('Selection magnifier','button')
    def checked():
        row=ax.find('Show selection magnifier','checkbox')
        return next(p['value']['value'] for p in row['properties'] if p['name']=='checked') in (True,'true')
    if checked()!=enabled:ax.click('Show selection magnifier','checkbox')
    eventually(lambda:checked()==enabled,5)
    ax.click('Done','button')
    page.wait_for_function("!document.querySelector('body > #root').inert")


def wait_for_pane(page,frame,predicate,arg=None,*,timeout_ms=30000,condition):
    if frame is page:
        return page.wait_for_function(predicate,arg=arg,timeout=timeout_ms)
    # Playwright's injected JS poller can be blocked by the packaged MV3
    # document's CSP. The runner polls direct read-only evaluations in the
    # real pane; it never changes the page CSP, the frame, or any input.
    deadline=time.monotonic()+timeout_ms/1000
    while True:
        if frame.evaluate(predicate,arg):return
        remaining_ms=1000*(deadline-time.monotonic())
        if remaining_ms<=0:
            raise AssertionError(f'Secondary editor did not achieve {condition} within {timeout_ms} ms')
        frame.wait_for_timeout(min(16,remaining_ms))


def picked_scene(frame):
    return frame.evaluate("""([keys,fields])=>{
      const a="""+N+""",es=a.getSceneElements().filter(e=>!e.isDeleted);
      return {count:es.length,objects:es.filter(e=>keys.includes(e.id))
        .map(e=>Object.fromEntries(fields.map(k=>[k,e[k]??null]))),
        filePresent:Object.hasOwn(a.getFiles(),"""+repr(FILE)+""")};
    }""",[WATCH,DRAW_FIELDS])


def test_pane(page,frame):
    def point(key,*,screen=True):
        x,y=frame.evaluate("""id=>{
          const a="""+N+""",s=a.getAppState(),e=a.getSceneElements().find(v=>v.id===id);
          const [x,y]=[s.offsetLeft+(e.x+e.width/2+s.scrollX)*s.zoom.value,s.offsetTop+(e.y+e.height/2+s.scrollY)*s.zoom.value];
          const found=document.elementFromPoint(x,y);
          if(!found?.matches('canvas.interactive'))throw Error('Trusted point intercepted for '+id+' by '+(found?.tagName||'nothing'));
          return [x,y];
        }""",key)
        if screen and frame is not page:
            b=frame.frame_element().bounding_box()
            return x+b['x'],y+b['y']
        return x,y
    return point


def run(page,ax,disk,out,report,passed,reference,navigation_idle):
    deadline=time.monotonic()+CAPS['interactionDeadlineSeconds']
    def budget():
        if time.monotonic()>deadline:raise AssertionError('Bounded lens typing workload time exceeded')
    assert report['mode'].startswith('installed')
    ax.click('Mirror','treeitem',button='right')
    with page.expect_event('framenavigated',predicate=lambda f:f.parent_frame is page.main_frame and
                           f.url==reference+'editor-pane.html',timeout=16000) as attached:
        ax.click('Open in other pane','menuitem')
    secondary=attached.value
    w.native.await_native(secondary);navigation_idle(ax)
    panes={'primary':page,'secondary':secondary}
    contexts={key:page.context.new_cdp_session(p) for key,p in panes.items()}
    browser=page.context.browser
    browser_cdp=browser.new_browser_cdp_session() if browser else None
    num_metrics={'TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','LayoutCount','RecalcStyleCount'}
    report['lensTypingBalance']={'order':list(ORDER),'primaryFirst':list(LEFT_FIRST),'caps':CAPS,'blocks':[],
        'notes':['Eight same-profile OFF/ON blocks, ABBA/BAAB. Each target receives the same input via a trusted real editor, from the same normalized drawing, with the same thumbnail warm-up in the active pane.',
                 'Settings, image/warmup and correctness wait are outside measured typing. Edit-open, typing and commit stages are distinct; tracing/GC absent in timed regions.',
                 'Browser rAF/read-only scheduling and renderer/CDP CPU. These do not measure panel scan-out or physical GPU utilization. Single-run distributions include scheduling noise.']}
    data=report['lensTypingBalance'];points={k:test_pane(page,p) for k,p in panes.items()}
    right_pointer=TrustedFrameCanvasPointer(page,secondary)
    data['secondaryThumbnailInput']=[]
    listeners={}
    def sample_cpu():
        if not browser_cdp:return {}
        results={}
        for v in browser_cdp.send('SystemInfo.getProcessInfo')['processInfo']:
            group=results.setdefault(v['type'],{'cpu':0,'pids':[]});group['cpu']+=v['cpuTime'];group['pids'].append(v['id'])
        return results
    def snap():
        out={k:{'v8':c.send('Runtime.getHeapUsage')['usedSize'],'dom':c.send('Memory.getDOMCounters')} for k,c in contexts.items()}
        cpu=sample_cpu();pss=[]
        for v in cpu.values():
            for pid in v['pids']:
                try:
                    with open(f'/proc/{pid}/smaps_rollup') as f:
                        pss.append(next(int(line.split()[1]) for line in f if line.startswith('Pss:')))
                except (OSError,StopIteration):
                    return {'targetsAfterGC':out,'testBrowserPssKiB':None}
        return {'targetsAfterGC':out,'testBrowserPssKiB':sum(pss) if pss else None}
    def measurement(name,fn):
        budget();frame=panes[name];c=contexts[name]
        def m():return {p['name']:p['value'] for p in c.send('Performance.getMetrics')['metrics'] if p['name'] in num_metrics}
        before=m();start_cpu=sample_cpu()
        frame.evaluate('()=>__qaLensPerf.sampleStart()');start=time.monotonic()
        try:value=fn()
        finally:raw=frame.evaluate('()=>__qaLensPerf.sampleStop()')
        wall=time.monotonic()-start;after=m();cpu=sample_cpu()
        return value,{'wallSeconds':round(wall,4),'targetCdpDelta':{k:round(after[k]-v,6) for k,v in before.items()},
            'stableProcessCpuSeconds':{k:round(g['cpu']-start_cpu[k]['cpu'],5) for k,g in cpu.items()
                if k in start_cpu and set(g['pids'])==set(start_cpu[k]['pids'])},
            'frameIntervalsMs':raw['framesMs'],'longTasksMs':raw['longTasksMs']}
    def consume(frame,key,enabled=None):
        frame.evaluate('([id,rgb,on])=>__qaLensPerf.arm(id,rgb,on)',[IMAGE,list(perf.ASSET_PIGMENT),bool(enabled)])
        if key=='secondary':
            row={'block':data['blocks'][-1]['block'] if data['blocks'] else 0,'enabled':enabled}
            data['secondaryThumbnailInput'].append(row)
            # A frame-local DOM hit does not prove the parent compositor
            # routes input to this OOPIF after Settings releases inert.
            # This warm-up runs outside the timed typing/commit stages.
            right_pointer.click(lambda:points[key](IMAGE,screen=False),receipt=row)
        else:
            page.mouse.click(*points[key](IMAGE))
        if enabled is not None:return frame.evaluate('()=>__qaLensPerf.tap(0)')
        wait_for_pane(page,frame,'id=>__qaLensPerf.active().includes(id)',IMAGE,condition='native image selection')
    def open_text(frame,key,target,expected):
        page.mouse.dblclick(*points[key](target))
        edit=frame.locator(TEXTAREA);edit.wait_for(state='visible',timeout=6000)
        assert edit.count()==1 and edit.input_value()==expected
        return edit
    def committed(frame,id,expected):
        e=frame.evaluate("id=>"+N+".getSceneElements().find(e=>e.id===id)?.originalText",id)
        assert e==expected,(id,e)
    def painted(frame,enabled,stage,key,id,require_caret=False):
        if not enabled:
            assert not frame.evaluate('()=>__qaLensPerf.visible()')
            return {'disabled':True}
        args=[require_caret,OWNER_RGB[key] if id==CAPTION else None]
        try:
            wait_for_pane(page,frame,'(args)=>('+PAINTED_WITNESS+')(args).ready',
                args,timeout_ms=5000,condition=f'{stage} glyph/caret and raster witness')
            return frame.evaluate(PAINTED_WITNESS,args)
        except Exception:
            data['failedPaintWitness']={'stage':stage,'pane':key,'label':id,**frame.evaluate(PAINTED_WITNESS,args)}
            raise
    def clear(frame):
        page.keyboard.press('Escape')
        wait_for_pane(page,frame,'()=>!__qaLensPerf.visible() && __qaLensPerf.active().length===0',
            timeout_ms=5000,condition='empty selection and hidden Lens')
    styles={}
    try:
        for key,frame in panes.items():
            c=contexts[key];c.send('Performance.enable')
            wait_for_pane(page,frame,'count=>'+N+'.getSceneElements().length===count',CAPS['objectsPerPane'],
                timeout_ms=13000,condition='complete synthetic scene')
            frame.evaluate('()=>'+N+'.updateScene({appState:{zoom:{value:1},scrollX:0,scrollY:0,theme:"light"},captureUpdate:"NEVER"})')
            frame.evaluate(perf.PROBE)
            frame.evaluate("""()=>{
              window.qaBalanceInput=0;const fn=e=>{
                if(e.isTrusted&&e.target instanceof HTMLTextAreaElement&&e.target.classList.contains('excalidraw-wysiwyg'))++window.qaBalanceInput;
              };document.addEventListener('input',fn,true);window.qaBalanceDone=()=>document.removeEventListener('input',fn,true);
            }""");listeners[key]=frame
        mode(ax,page,False)
        # Establish native normalized text geometry once, on both panes, before
        # measuring. Reopen/close an unchanged real textarea, no API writes.
        for key,frame in panes.items():
            consume(frame,key,False)
            for target,id in ((FREE,FREE),(BOX,CAPTION)):
                expected=BOUND[key] if id==CAPTION else ORIGINAL
                edit=open_text(frame,key,target,expected)
                style=edit.evaluate('(t,fields)=>fields.map(k=>getComputedStyle(t)[k])',PHASE_FIELDS)
                styles[key+'/'+id]=style
                page.keyboard.press('Escape');edit.wait_for(state='detached',timeout=6000)
                committed(frame,id,expected);clear(frame)
        baseline={k:picked_scene(f) for k,f in panes.items()}
        camera={k:f.evaluate(CAMERA) for k,f in panes.items()}
        data['baselineStyle']=styles;data['baselineMemory']=snap()

        for i,enabled in enumerate(ORDER):
            budget();mode(ax,page,enabled)
            entry={'block':i+1,'lensEnabled':enabled,'panes':{}};data['blocks'].append(entry)
            for key in (('primary','secondary') if LEFT_FIRST[i] else ('secondary','primary')):
                frame=panes[key]
                thumb=consume(frame,key,enabled)
                if enabled:
                    pixels=frame.locator(LENS+' '+perf.BMAP).evaluate('c=>c.width*c.height')
                    assert 0<pixels<=CAPS['maxLensBackingPixels']
                    assert sum('editor-pane.html#selection-lens-' in f.url for f in page.frames)<=CAPS['maxPrimaryLensWorkerFrames']
                peer=panes['secondary' if key=='primary' else 'primary']
                eventually(lambda:not peer.evaluate('()=>__qaLensPerf.visible()'),5)
                visit={'thumbnail':thumb,'edits':[]};entry['panes'][key]=visit
                for target,id in ((FREE,FREE),(BOX,CAPTION)):
                    expected=BOUND[key] if id==CAPTION else ORIGINAL
                    edit,opened=measurement(key,lambda:open_text(frame,key,target,expected))
                    style=edit.evaluate('(t,fields)=>fields.map(k=>getComputedStyle(t)[k])',PHASE_FIELDS)
                    assert style==styles[key+'/'+id],(key,id,style)
                    first_witness=painted(frame,enabled,"edit-open",key,id)
                    start=frame.evaluate('qaBalanceInput')
                    def type_both():
                        for value in (TRANSIENT,expected):
                            page.keyboard.press('Control+a')
                            page.keyboard.type(value,delay=15)
                            assert edit.input_value()==value
                        page.keyboard.press('ArrowLeft')
                    _,typed=measurement(key,type_both)
                    delivered=frame.evaluate('qaBalanceInput')-start
                    assert delivered==len(TRANSIENT)+len(expected),(key,id,delivered)
                    assert edit.evaluate('e=>[e.selectionStart,e.selectionEnd]')==[len(expected)-1]*2
                    typed_witness=painted(frame,enabled,"after-trusted-arrow-left",key,id,require_caret=True)
                    def close_text():
                        page.keyboard.press('Escape')
                        edit.wait_for(state='detached',timeout=6000)
                    _,closed=measurement(key,close_text)
                    committed(frame,id,expected);clear(frame)
                    visit['edits'].append({'label':id,'trustedInputs':delivered,'opened':opened,'typed':typed,
                        'committed':closed,'witnesses':{'editOpen':first_witness,'afterTyping':typed_witness}})
                assert frame.evaluate(CAMERA)==camera[key],(frame.evaluate(CAMERA),camera[key])
                assert picked_scene(frame)==baseline[key],(key,picked_scene(frame),baseline[key])
            if i in (1,3,5,7):
                # Outside measured intervals; same GC schedule per pair.
                for c in contexts.values():c.send('HeapProfiler.collectGarbage')
                entry['postPairMemory']=snap()
        def summarize(rows):
            fs=[x for r in rows for x in r['frameIntervalsMs']]
            longs=[x for r in rows for x in r['longTasksMs']]
            return {'samples':len(rows),'frames':perf.distribution(fs),'tasksOver50Ms':len(longs),
                'maxTaskMs':max(longs,default=0),'frameGapsOver25Ms':sum(x>25 for x in fs),
                'frameGapsOver50Ms':sum(x>50.5 for x in fs),
                'perSampleTaskMs':perf.distribution([r['targetCdpDelta']['TaskDuration']*1000 for r in rows])}
        data['summary']={}
        for key in panes:
            data['summary'][key]={}
            for m,on in [('off',False),('on',True)]:
                e=[e for b in data['blocks'] if b['lensEnabled'] is on for e in b['panes'][key]['edits']]
                data['summary'][key][m]={id:{stage:summarize([v[stage] for v in e if v['label']==id])
                    for stage in ['opened','typed','committed']} for id in (FREE,CAPTION)}
        images=[]
        for key,path in (('primary',w.BOARD),('secondary','Mirror.excalidraw')):
            saved=disk(path)
            assert len(saved['elements'])==CAPS['objectsPerPane'] and set(saved['files'])=={FILE}
            texts={e['id']:e.get('originalText') for e in saved['elements'] if e['id'] in (FREE,CAPTION)}
            assert texts=={FREE:ORIGINAL,CAPTION:BOUND[key]},texts
            images.append(hashlib.sha256(saved['files'][FILE]['dataURL'].encode()).hexdigest())
        assert images[0]==images[1]
        data['onDiskImageSha256']=images[0]
        passed('Counterbalanced installed lens typing: 32 native edit sessions, two panes, real 2MP thumbnails, verified live caret, same native glyph styles and stable OPFS')
    finally:
        if not secondary.is_detached():
            secondary.evaluate('()=>window.qaOwnedCanvasInput?.abort.abort()')
        for key,frame in listeners.items():frame.evaluate('()=>{__qaLensPerf?.dispose();qaBalanceDone?.()}')
        for c in contexts.values():c.detach()
        if browser_cdp:browser_cdp.detach()


if __name__=='__main__':
    w.main(sys.modules[__name__])
