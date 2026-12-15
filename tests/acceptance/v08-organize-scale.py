#!/usr/bin/env python3
"""Synthetic large-map stress and visual replay using the actual packaged editor.

Run with v08-map-workflow.py arguments, plus --family, --size, --seed,
--labels and --scramble, or --transfer-case with a full control ID.
Default: an offline, disposable profile and OPFS.
Only the chrome.runtime API is simulated unless --installed is specified.
"""
import argparse
from collections import defaultdict, deque
import importlib.util
import json
import math
from pathlib import Path
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('maps', HERE / 'v08-map-workflow.py')
maps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(maps)
workflow, native = maps.workflow, maps.native
eventually = maps.eventually

# Observe the real worker in fixture mode without changing the extension code.
# Store only timing and size counters, never geometry or file contents.
workflow.SHELL = workflow.SHELL.replace("return sendGeometry(worker,m,0);", """
  const start = performance.now();
  const result = await sendGeometry(worker,m,0);
  const el = document.documentElement;
  const calls = JSON.parse(el.dataset.mapCalls || '[]');
  calls.push({ok:result.ok,reason:result.reason,nodes:m.graph.nodes.length,
      edges:m.graph.edges.length,work:result.metrics?.work,
      start,end:performance.now()});
  el.dataset.mapCalls = JSON.stringify(calls);
  return result;""")


def synthetic(args):
    """Only the graph's input is loaded. Targets are never shown to the solver."""
    if args.transfer_case:
        return json.loads(subprocess.check_output([
            'node', '-e', """
                (()=>{
                const {cases}=require('./tests/training/transfer.cjs');
                const {ray,scrambleControl}=require('./tests/fixtures/organize-corpus.cjs');
                const {labelBox}=require('./tests/fixtures/organize-measures.cjs');
                for(const {id,input,scramble} of cases({ray,scrambleControl,labelBox})){
                  if(id===process.argv[1]){
                    process.stdout.write(JSON.stringify({id,input,scramble}));
                    return;
                  }
                }
                throw Error('Unknown transfer case');
                })();
            """, args.transfer_case],
            cwd=HERE.parent.parent))
    config = dict(family=args.family, size=args.size, seed=args.seed,
                  scramble=args.scramble, labels=args.labels)
    return json.loads(subprocess.check_output([
        'node', '-e', """
          const {makeCase}=require('./tests/fixtures/organize-corpus.cjs');
          const {id,input}=makeCase(JSON.parse(process.argv[1]));
          process.stdout.write(JSON.stringify({id,input}));
        """, json.dumps(config)], cwd=HERE.parent.parent))


def native_board(graph):
    nodes, edges = graph['input']['nodes'], graph['input']['edges']
    by_id = {n['id']: n for n in nodes}
    adj = defaultdict(set)
    for e in edges:
        adj[e['source']].add(e['target'])
        adj[e['target']].add(e['source'])
    order = sorted(by_id, key=lambda k: (-by_id[k]['fontSize']-len(adj[k])*1.5,k))
    hub = order[0]
    roots = [hub] + [k for k in order[1:] if len(adj[k])>2][:9]
    fills = ['#a5d8ff','#d0bfff','#96f2d7','#ffc9c9','#ffec99','#ffd8a8','#d8f5a2','#fcc2d7','#b2f2bb']
    pale = ['#e7f5ff','#f3f0ff','#e6fcf5','#fff5f5','#fff9db','#fff4e6','#f4fce3','#fff0f6','#ebfbee']
    region = {k: i%len(fills) for i,k in enumerate(roots)}
    queue = deque(roots[1:]+[hub])
    while queue:
        k = queue.popleft()
        for j in sorted(adj[k]):
            if j not in region:
                region[j] = region[k]
                queue.append(j)

    def fill(k):
        if k == hub:
            return '#b2f2bb'
        return (fills if k in roots or len(adj[k])>=3 else pale)[region.get(k,0)]

    def name(n):
        if n.get('label'):
            return n['label']
        if n['id'] == hub:
            return 'Survey'
        i = int(n['id'][1:],36)
        places = ('Haven Cove Pine Mill Creek Falls Grove Lake Hill Bay Peak Ridge Cape Loop').split()
        areas = ('East West Stone Wood Park Bell Oak Low New High Blue Clay Palm Spring '
                 'Rock Iron North South Day Port Long Gate Brick Fox Fog Old Wind Sun').split()
        area, place = divmod(i, len(places))
        band, area = divmod(area, len(areas))
        suffix = '' if band == 0 else ' '+str(1+band)
        return areas[area]+'\n'+places[place]+suffix

    scene = maps.board(
        [(n['id'], n['x'], n['y'], n['width'], n['height'], name(n), n['fontSize'],
          fill(n['id']), False) for n in nodes],
        [(e['source'], e['target'], e.get('caption',''), 0, None) for e in edges])
    links = {e['source']+'-'+e['target']:e for e in edges}
    assert len(links) == len(edges), 'This UI fixture requires unique directed endpoint pairs.'
    for cur in scene['elements']:
        if cur['type']=='rectangle':
            n = by_id[cur['id']]
            cur.update(type=n['type'],strokeWidth=n['strokeWidth'])
            if n['type']!='rectangle':
                cur['roundness'] = None
        elif cur['type']=='arrow':
            cur.update(strokeWidth=links[cur['id']]['strokeWidth'])
    return scene


def seed(store):
    store.evaluate("""async ([path, payload])=>{
      const scene = JSON.parse(payload);
      const db = await RevWorkspaceCore.Database.open();
      try {
        const m = await RevWorkspaceCore.Manager.open(db);
        const current = await m.read(path);
        await m.save(path,scene,current.revision);
      } finally { db.db.close() }
    }""", [workflow.BOARD, json.dumps(native_board(graph),separators=(',',':'))])
    print('Stored synthetic fixture in OPFS', graph['id'], flush=True)


def measure_viewports(scene,nodes):
    """A device-independent 16:10 workspace and the least readable single link."""
    def corners(box):
        yield box['x'],box['y']
        yield box['x']+box['width'],box['y']+box['height']
    def bounds(points):
        x,y=zip(*points)
        return max(x)-min(x),max(y)-min(y)
    def span(w,h):
        return max(w/1.6,h)
    w,h=bounds(point for key in nodes for point in corners(scene[key]))
    worst=0
    for e in scene.values():
        if e['type']!='arrow':
            continue
        endpoints=[scene[e[name]['elementId']] for name in ('startBinding','endBinding')]
        points=[(e['x']+x, e['y']+y) for x,y in e['points']]
        for box in endpoints:
            points.extend(corners(box))
        worst=max(worst,span(*bounds(points)))
    return dict(width=round(w,2),height=round(h,2),fit=round(1000/span(w,h),4),
                largestLinkSpan=round(worst,2))


def run(page, ax, disk, out, report, passed, reference, navigation_idle):
    nodes = {n['id'] for n in graph['input']['nodes']}
    edges = graph['input']['edges']
    labels = [e['source']+'-'+e['target']+'-label' for e in edges if e.get('caption')]
    index = lambda els: {e['id']:e for e in els if not e.get('isDeleted')}
    # Transfer serialized scene data once instead of a separate Playwright
    # object handle for every property on several thousand native objects.
    def get():
        expr = '()=>JSON.stringify(' + native.NATIVE + '.getSceneElements())'
        return index(json.loads(page.evaluate(expr)))
    page.set_viewport_size({'width':2250,'height':1490})
    print('Loaded packaged editor',flush=True)
    report.update(case=graph['id'], nodes=len(nodes), edges=len(edges), captions=len(labels))
    count = len(nodes)*2 + len(edges) + len(labels)
    eventually(lambda: page.evaluate('()=>'+native.NATIVE+'.getSceneElements().length') == count, 30)

    def screenshot(name):
        print('Capturing',name,flush=True)
        native.select_native(page,[])
        page.keyboard.press('Shift+1')
        page.wait_for_timeout(600)
        page.screenshot(path=out/(name+'.png'))
        return get()

    def organize(again=False):
        # Only the report observer lives on the page's animation clock. The
        # floating-point timings are smoke evidence, not hardware guarantees.
        page.evaluate("""()=>{
          document.documentElement.dataset.mapCalls='[]';
          const a=window.mapTiming={frames:[],stop:false};
          requestAnimationFrame(function tick(t){
            a.frames.push(t); if(!a.stop)requestAnimationFrame(tick)
          });
        }""")
        start = time.monotonic()
        ax.click('Organize mind map','button')
        def notice():
            for n in ax.nodes():
                s = n.get('name',{}).get('value') or ''
                if s.startswith(('Organized:', 'Already organized.', 'No route cleared',
                                 'This map exceeds', 'This map exceeded', 'This board has',
                                 'No editable', 'The board or selection changed',
                                 'Could not', 'The map could not', 'Organize supports',
                                 'Organize handles')) or 'Nothing was changed.' in s:
                    return s
        text = eventually(notice, 125)
        timing = page.evaluate("""()=>{
          const a=window.mapTiming;a.stop=true;
          const calls=JSON.parse(document.documentElement.dataset.mapCalls || '[]');
          const gaps=a.frames.slice(1).map((t,i)=>t-a.frames[i]).sort((a,b)=>a-b);
          return {frames:a.frames.length, longestFrameMs:gaps.at(-1),
            frameP95Ms:gaps[Math.floor(gaps.length*.95)],
            calls:calls.map(({start,end,...c})=>({...c,ms:Math.round(end-start),
              framesWhilePlanning:a.frames.filter(t=>t>=start&&t<=end).length}))};
        }""")
        timing.update(message=text,seconds=round(time.monotonic()-start,3))
        report['repeat' if again else 'first'] = timing
        print(timing, flush=True)
        assert text.startswith(('Organized:', 'Already organized.')), text
        if again:
            assert text.startswith('Already organized.'), text
        page.wait_for_timeout(280)

    before = screenshot('scrambled')
    if options.history:
        # The synthetic generator intentionally varies shape sizes independently
        # of text. On the first history replay Excalidraw expands an undersized
        # container, even for a color-only edit. Predict that exact native delta
        # BEFORE running Organize. No tolerance for movement or extra growth.
        undo_boxes=maps.boxes(before,nodes)
        growth=page.evaluate('''()=>{
          const els='''+native.NATIVE+'''.getSceneElements(), all=new Map(els.map(e=>[e.id,e]));
          const changed=[];
          for(const e of els){
            if(!['rectangle','ellipse','diamond'].includes(e.type))continue;
            const label=all.get(e.boundElements?.find(b=>b.type==='text')?.id);
            if(!label)continue;
            const inner=d=>(e.type==='ellipse'?Math.round(d/2*Math.SQRT2):
              e.type==='diamond'?Math.round(d/2):d)-10;
            const outer=d=>{
              const s=Math.ceil(d)+10;
              return e.type==='ellipse'?Math.round(s/Math.SQRT2*2):e.type==='diamond'?s*2:s;
            };
            const m=RevFitMetrics.wrap(label,inner(e.width));
            const width=m.width>inner(e.width)?outer(m.width):e.width;
            const height=m.height>inner(e.height)?outer(m.height):e.height;
            if(width!==e.width||height!==e.height)changed.push([e.id,width,height]);
          }
          return changed;
        }''')
        for key,w,h in growth:
            x,y,_,_,angle=undo_boxes[key]
            undo_boxes[key]=(x,y,w,h,angle)
        report['nativeImportReflow']=len(growth)
    organize()
    after = screenshot('organized')
    assert list(before)==list(after) and len(after)==count
    for k,e in after.items():
        for field in ('type','id','originalText','containerId','fontSize','strokeWidth',
                      'backgroundColor','strokeColor','locked','groupIds','frameId','labelPosition'):
            assert before[k].get(field)==e.get(field), (k,field)
        if e['type']=='arrow':
            for key in ('startBinding','endBinding'):
                assert e[key]['elementId']==before[k][key]['elementId'], (k,key)
    view=report['viewport']=measure_viewports(after,nodes)
    print('16:10 reference frame',view,flush=True)
    if options.min_overview is not None:
        assert view['fit']>=options.min_overview,view
    if options.max_span is not None:
        assert view['largestLinkSpan']<=options.max_span,view
    if options.min_overview is not None or options.max_span is not None:
        passed('Overview fit and single-link span satisfy this fixture’s readability guard')
    report['changed'] = sum(any(before[k][f]!=after[k][f] for f in ('x','y','width','height')) for k in nodes)
    report['bent'] = sum(len(e['points'])>2 for e in after.values() if e['type']=='arrow')
    if labels:
        report['minTipClearance'] = maps.audit_labels(page,before,after,labels)
    if graph.get('scramble', options.scramble) != 'clean' and len(nodes)>2:
        assert report['changed']>0
    eventually(lambda:maps.stable(index(disk()['elements']),after),30)
    passed('Native IDs, stack, arrow endpoints, text, styles and OPFS geometry agree')
    # Let the first notice disappear before observing the repeated action.
    page.wait_for_timeout(5000)
    organize(True)
    maps.stable(get(),after)
    passed('Second toolbar click made no geometry, binding or text changes')
    if options.history and report['changed']:
        # Undo a real Organize on imported data, without pre-normalizing bindings.
        # Native history can snap old orbit ports. Check each endpoint owner and
        # original words, then inspect the *drawn* Redo labels and saved records.
        def replay(key, expected):
            expected_boxes=undo_boxes if expected is before else maps.boxes(expected,nodes)
            page.keyboard.press(key)
            def check_boxes():
                actual_boxes=maps.boxes(get(),nodes)
                if actual_boxes==expected_boxes:
                    return True
                changes=[(k,expected_boxes[k],actual_boxes.get(k)) for k in sorted(nodes)
                         if expected_boxes[k]!=actual_boxes.get(k)]
                raise AssertionError((key,len(changes),changes[:5]))
            eventually(check_boxes,8)
            page.wait_for_timeout(400)
            actual=get()
            assert list(actual)==list(expected)
            for k,e in actual.items():
                src=expected[k]
                for field in ('originalText','type','containerId','labelPosition','strokeWidth','fontSize'):
                    assert e.get(field)==src.get(field), (k,field)
                if e['type']=='arrow':
                    for field in ('startBinding','endBinding'):
                        assert e[field]['elementId']==src[field]['elementId'], (k,field)
            return actual
        replay('Control+z',before)
        restored=replay('Control+Shift+z',after)
        if labels:
            report['redoTipClearance']=maps.audit_labels(page,before,restored,labels)
        eventually(lambda:maps.stable(index(disk()['elements']),restored),30)
        passed('Undo restored box positions and exact native import sizes. Redo preserved endpoints, text, label clearance and OPFS.')
        after=restored
    if options.details:
        counts=defaultdict(int)
        for edge in edges:
            counts[edge['source']]+=1
            counts[edge['target']]+=1
        hub=max(sorted(nodes), key=lambda k: (counts[k], after[k]['width']))
        views=[('hub',hub)]
        if labels:
            # A distinct captioned branch, not another crop of the main hub.
            def distance(k):
                return math.hypot(after[k]['x']-after[hub]['x'], after[k]['y']-after[hub]['y'])
            views.append(('caption',max(sorted(labels),key=distance)))
        # Always show the worst detour by length, not just the main hub.
        # Include both endpoint boxes and enough margin for the native toolbar.
        def path_length(e):
            pts=e['points']
            return sum(math.dist(a,b) for a,b in zip(pts,pts[1:]))
        if edges:
            longest=max((e for e in after.values() if e['type']=='arrow'),key=path_length)
            report['longestLength']=round(path_length(longest),1)
            report['longestID']=longest['id']
            views.append(('longest',longest['id']))
        for name,k in views:
            page.evaluate('''([key,showRoute])=>{
              const api='''+native.NATIVE+''', a=api.getAppState(), els=new Map(api.getSceneElements().map(e=>[e.id,e]));
              const e=els.get(key);
              let value=.85,x=e.x+e.width/2,y=e.y+e.height/2;
              if(showRoute){
                const ends=[e.startBinding,e.endBinding].map(b=>els.get(b.elementId));
                const xs=e.points.map(p=>p[0]+e.x),ys=e.points.map(p=>p[1]+e.y);
                for(const box of ends){xs.push(box.x,box.x+box.width);ys.push(box.y,box.y+box.height)}
                const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
                x=Math.min(...xs)+w/2;y=Math.min(...ys)+h/2;
                value=Math.max(.1,Math.min(.85,.82*a.width/w,.75*a.height/h));
              }
              api.updateScene({captureUpdate:'NEVER',appState:{zoom:{value},
                scrollX:a.width/(2*value)-x,scrollY:a.height/(2*value)-y}});
            }''', [k,name=='longest'])
            page.wait_for_timeout(450)
            page.screenshot(path=out/(name+'.png'))
            maps.stable(get(),after)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument('--history', action='store_true', help='Verify one-step native Undo, Redo and saved readback.')
    parser.add_argument('--details', action='store_true', help='Capture hub, caption and longest route at reading zoom.')
    parser.add_argument('--min-overview', type=float, help='Minimum fit scale on a 1600 x 1000 canvas, before margins.')
    parser.add_argument('--max-span', type=float, help='Largest allowed link span including its endpoints, in 16:10 scene units.')
    parser.add_argument('--transfer-case', help='Full ID from tests/training/transfer-report.json.')
    parser.add_argument('--family', default='archipelago')
    parser.add_argument('--size', type=int, default=114)
    parser.add_argument('--seed', type=int, default=7)
    parser.add_argument('--scramble', default='scatter')
    parser.add_argument('--labels', type=float, default=.025)
    options, tail = parser.parse_known_args()
    sys.argv[1:] = tail
    graph = synthetic(options)
    workflow.main(sys.modules[__name__])
