#!/usr/bin/env python3
"""Check the submitted ZIP using real key events, toolbar, native renderer and OPFS.

Usage matches v07-workflow.py.  Without --installed the MV3 host / transport
are fixtures. All boards and interactions here are synthetic and disposable.
"""
import importlib.util
import math
import sys
from pathlib import Path

from live import blank, eventually, rectangle

spec = importlib.util.spec_from_file_location('workflow', Path(__file__).with_name('v07-workflow.py'))
workflow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(workflow)
native = workflow.native


def board(nodes, edges=()):
    """Native two-way bindings; this fixture never invokes a product command."""
    scene = blank()
    els = scene['elements']
    boxes = {}

    def add(id, kind, x, y, w, h, **kw):
        e = rectangle(len(els))
        e.update(id=id, type=kind, x=x, y=y, width=w, height=h, boundElements=[], **kw)
        els.append(e)
        return e

    def text(owner, value, center, size, position=None):
        w = max(len(t) for t in value.splitlines()) * size * .55
        h = size * 1.15 * len(value.splitlines())
        obj = add(owner['id']+'-label', 'text', center[0]-w/2, center[1]-h/2, w, h,
                  fontFamily=2, fontSize=size, lineHeight=1.15, text=value,
                  originalText=value, containerId=owner['id'], textAlign='center',
                  verticalAlign='middle', autoResize=True)
        if position is not None:
            obj['labelPosition'] = position
        owner['boundElements'].append(dict(type='text', id=obj['id']))

    for id, x, y, w, h, title, font, fill, lock in nodes:
        box = boxes[id] = add(id, 'rectangle', x, y, w, h, backgroundColor=fill,
                              strokeWidth=4 if font>24 else 2, locked=lock,
                              roundness={'type':3}, roughness=1)
        if title:
            text(box, title, (x+w/2, y+h/2), font)
    for left, right, title, bend, pos in edges:
        a,b = boxes[left], boxes[right]
        x = a['x']+a['width']+4
        y = a['y']+a['height']/2
        dx = b['x']-4-x
        dy = b['y']+b['height']/2-y
        points = [[0,0], [dx,dy]]
        if bend:
            points.insert(1,[dx/2,dy/2+bend])
        def binding(box, side):
            return dict(elementId=box['id'], mode='orbit', fixedPoint=[side,.5], focus=0, gap=4)
        edge = add(left+'-'+right, 'arrow', x,y,abs(dx),
                   max(p[1] for p in points)-min(p[1] for p in points),
                   points=points, strokeWidth=2, startBinding=binding(a,1),
                   endBinding=binding(b,0), startArrowhead=None, endArrowhead='arrow',
                   elbowed=False,lastCommittedPoint=None,roundness={'type':2} if bend else None)
        if left==right:
            # Leave through the right side and return to the top. A native
            # self-loop is referenced exactly once by the single owner.
            px,py=-a['width']/2-4,-a['height']/2-4
            edge.update(points=[[0,0],[80,0],[80,py-80],[px,py-80],[px,py]],
                        width=80-px,height=80-py,roundness=None)
            edge['endBinding'].update(fixedPoint=[.5,0])
        for host in ((a,) if left==right else (a,b)):
            host['boundElements'].append(dict(id=edge['id'], type='arrow'))
        if title:
            t = .5 if pos is None else pos
            text(edge, title, (x+dx*t,y+dy*t+bend), 16, pos)
    return scene


def seed(store):
    palette = board([
        ('sample',100,135,330,175,'Colour',32,'transparent',False),
        ('other',515,135,330,175,'Second',28,'#ffc9c9',False),
        ('locked',930,135,330,175,'Locked',28,'#ffec99',True)])
    layout = board([
        ('sky',480,350,295,144,'Night sky',38,'#a5d8ff',False),
        ('find',125,220,225,110,'Find',28,'#d0bfff',False),
        ('lens',680,95,215,105,'Lens',26,'#96f2d7',False),
        ('record',230,415,240,104,'Record',26,'#ffec99',False),
        ('star',700,275,205,90,'Constellations',18,'#f3f0ff',False),
        ('map',440,158,226,100,'Star map',18,'#f3f0ff',False),
        ('angle',827,493,213,90,'Field of view',18,'#e6fcf5',False),
        ('date',941,177,201,96,'Time',18,'#fff9db',False),
        ('note',365,553,187,88,'Journal',18,'#fff9db',False)],
        [('sky','find','locate',50,None),('sky','lens','through',0,None),
         ('sky','record','log',0,None),('find','star','',0,None),
         ('find','map','with',0,.3),('lens','angle','',0,None),
         ('record','date','',0,None),('record','note','',0,None)])
    optimize = board([
        ('north',135,95,200,105,'North',22,'#ffc9c9',False),
        ('east',860,95,200,105,'East',22,'#a5d8ff',False),
        ('south',135,455,200,105,'South',22,'#b2f2bb',False),
        ('west',860,455,200,105,'West',22,'#ffec99',False)],
        [('north','east','uses',155,None),('south','west','follows',124,.3)])
    # The editor recomputes caption wrapping on Redo, using the arrow's
    # horizontal span rather than the full length of its polyline.
    caption = 'Check connections to the northern route before drawing the last link across the river and hills'
    long_map = board([
        ('source',0,0,140,90,'',18,'#ffc9c9',False),
        ('destination',1800,0,140,90,'',18,'#a5d8ff',False)],
        [('source','destination',caption,110,.5)])
    narrow = board([
        ('start',0,0,140,90,'',18,'#ffc9c9',False),
        ('finish',0,205,140,90,'',18,'#a5d8ff',False)],
        [('start','finish',caption,0,.5)])
    edge, words = narrow['elements'][-2:]
    edge.update(x=146,y=45,width=1500,height=205,
                points=[[0,0],[1500,0],[1500,205],[0,205]])
    edge['endBinding'].update(fixedPoint=[1,.5])
    words.update(x=1646-words['width']/2,y=147.5-words['height']/2)
    store.evaluate("""async scenes=>{
      const db=await RevWorkspaceCore.Database.open();
      try {
        const m=await RevWorkspaceCore.Manager.open(db);
        for (const [path,scene] of Object.entries(scenes)) {
          if(path==='Long route.excalidraw' || path==='Narrow gap.excalidraw'){
            await m.createFile(path,scene);
            continue;
          }
          const current=await m.read(path);
          await m.save(path,scene,current.revision);
        }
      } finally {db.db.close()}
    }""", {workflow.BOARD:palette, 'Scratch.excalidraw':layout, 'Mirror.excalidraw':optimize,
           'Long route.excalidraw':long_map,'Narrow gap.excalidraw':narrow})


def boxes(scene, keys):
    return {key:tuple(e.get(k) for k in ('x','y','width','height','angle'))
            for key,e in scene.items() if key in keys}


def durable(scene):
    # Excalidraw can lazily remeasure text on first draw. Compare the displayed
    # words and their bindings, and track the geometry of actual paths/boxes.
    def fingerprint(e):
        fields = ['id','type','text','originalText','fontFamily','fontSize',
                  'containerId','labelPosition','locked','groupIds','frameId',
                  'strokeColor','backgroundColor','strokeWidth','startArrowhead',
                  'endArrowhead','boundElements','startBinding','endBinding']
        if e['type'] != 'text':
            fields += ['x','y','width','height','angle','points','roundness']
        return {k:e.get(k) for k in fields}
    return {k:fingerprint(e) for k,e in scene.items()}


def stable(actual, expected):
    a,b = durable(actual),durable(expected)
    assert a.keys()==b.keys(), a.keys()^b.keys()
    for k in b:
        if a[k]!=b[k]:
            raise AssertionError((k,{f:(a[k][f],b[k][f]) for f in b[k] if a[k][f]!=b[k][f]}))
    return True


def audit_labels(target, before, after, label_ids):
    assert list(after)==list(before), 'IDs or stacking order changed'
    native_rects=target.evaluate('''()=>{
      const all=new Map('''+native.NATIVE+'''.getSceneElements().map(e=>[e.id,e]));
      return Object.fromEntries([...all.values()].filter(e=>e.type==='text' &&
        all.get(e.containerId)?.type==='arrow').map(e=>
          [e.id,RevFitMetrics.nativeBounds({...e},all)]));
    }''')
    assert set(native_rects)==set(label_ids)
    shapes=[obj for obj in after.values() if obj['type'] in ('rectangle','ellipse','diamond')]
    assert all(not obj.get('angle') for obj in shapes)
    occupied=[]
    clear=[]
    for name,rect in native_rects.items():
        label = after[name]
        saved = before[name]
        assert label['text'].split()==saved['text'].split(), name
        for field in ['containerId','originalText','fontSize','fontFamily',
                      'labelPosition','strokeColor','angle','textAlign','verticalAlign']:
            assert label.get(field)==saved.get(field), (name,field)
        edge = after[label['containerId']]
        assert edge['boundElements']==[{'id':name,'type':'text'}]
        for key in ('startBinding','endBinding'):
            node = edge[key]['elementId']
            assert node==before[edge['id']][key]['elementId']
            assert {'id':edge['id'],'type':'arrow'} in after[node]['boundElements']
        l,t,r,b = rect
        # Synthetic fixtures are axis-aligned. Test the true ellipse/diamond
        # support rather than treating their empty corners as solid pixels.
        for shape in shapes:
            rx,ry=shape['width']/2,shape['height']/2
            cx,cy=shape['x']+rx,shape['y']+ry
            dx=max(0,l-3-cx,cx-r-3)/rx
            dy=max(0,t-3-cy,cy-b-3)/ry
            distance={'rectangle':max(dx,dy),'ellipse':math.hypot(dx,dy),'diamond':dx+dy}[shape['type']]
            assert distance>=1-1e-6, (name,rect,shape['id'],distance)
        for x1,y1,x2,y2 in occupied:
            assert r+3<=x1 or x2+3<=l or b+3<=y1 or y2+3<=t, (name,rect,(x1,y1,x2,y2))
        occupied.append(rect)
        for i,head in ((0,'startArrowhead'),(-1,'endArrowhead')):
            x,y=edge['points'][i]
            x+=edge['x']
            y+=edge['y']
            clearance=math.hypot(max(0,l-x,x-r),max(0,t-y,y-b))
            # 5px native mask and at least 10px of visible shaft or 25px head.
            assert clearance>=(30 if edge.get(head) else 15), (name,head,clearance)
            clear.append(clearance)
    return round(min(clear),2)


def run(page, ax, disk, out, report, passed, reference, navigation_idle):
    key = page.keyboard.press
    index = lambda els:{e['id']:e for e in els if not e.get('isDeleted')}
    get = lambda:index(native.native_elements(page))
    select = lambda *ids:native.select_native(page, list(ids))
    colors = lambda:tuple(get()[k]['backgroundColor'] for k in ('sample','other','locked'))
    clear,pink,red,purple,blue,teal,green,lime,yellow,orange = [
        'transparent','#fcc2d7','#ffc9c9','#d0bfff','#a5d8ff','#96f2d7',
        '#b2f2bb','#d8f5a2','#ffec99','#ffd8a8']
    normal,extended = 'Alt+i','Alt+Shift+i'

    def gesture(k, expected):
        key(k)
        eventually(lambda:colors()==expected,3)

    def frame(name):
        page.wait_for_timeout(175)
        page.screenshot(path=out/(name+'.png'))

    def normalize(target):
        # The editor snaps orbit bindings onto shape outlines on its first
        # history replay. Perform a native translation and Undo twice before
        # recording the reference geometry. Neither action involves the plugin.
        controls=[]
        for _ in range(2):
            target.evaluate("""()=>{
              const a="""+native.NATIVE+""";
              a.updateScene({elements:a.getSceneElements().map(e=>({...e,x:e.x+3,
                version:e.version+1,versionNonce:(e.versionNonce+19)%2147483647})),
                captureUpdate:'IMMEDIATELY'});
              document.querySelector('.excalidraw').focus();
            }""")
            page.wait_for_timeout(240)
            key('Control+z')
            page.wait_for_timeout(330)
            controls.append(index(native.native_elements(target)))
        stable(controls[1],controls[0])
        return controls[1]

    eventually(lambda:'sample' in get())
    select('sample')
    for color in (red,yellow,green,blue,clear):
        gesture(normal,(color,red,yellow))
    passed('Plain fill traverses all five anchors, including transparent')
    for color in (pink,red,purple,blue,teal,green,lime,yellow,orange,clear):
        gesture(extended,(color,red,yellow))
    passed('Shift fill traverses ten distinct colours and wraps around')
    gesture(normal,(red,red,yellow))
    gesture(extended,(purple,red,yellow))
    gesture(normal,(blue,red,yellow))
    gesture('Control+z',(purple,red,yellow))
    gesture('Control+Shift+z',(blue,red,yellow))
    passed('Red to purple to blue, single Undo and Redo')
    select('sample','other','locked')
    gesture(extended,(teal,purple,yellow))
    frame('filled')
    gesture('Control+z',(blue,red,yellow))
    gesture('Control+Shift+z',(teal,purple,yellow))
    eventually(lambda:index(disk()['elements'])['sample']['backgroundColor']==teal)
    passed('Mixed selection advances independently, locked object is unchanged, OPFS autosaved')

    ax.click('Scratch','tab')
    eventually(lambda:'sky' in get())
    navigation_idle(ax)
    select()
    key('Shift+1')
    page.wait_for_timeout(300)
    before=normalize(page)
    frame('before')
    ax.click('Organize mind map','button')
    eventually(lambda:get()['sky-find']['points']!=before['sky-find']['points'],15)
    page.wait_for_timeout(250)
    after=get()
    select()
    key('Shift+1')
    page.wait_for_timeout(350)
    frame('after')
    passed('Toolbar organized a graph containing labelled arrows')
    report['mapNodeCount']=len([e for e in after.values() if e['type']=='rectangle'])

    label_ids=['sky-find-label','sky-lens-label','sky-record-label','find-map-label']
    assert after['find-map-label']['labelPosition']==.3
    report['organizeClearance']=audit_labels(page,before,after,label_ids)
    eventually(lambda:stable(index(disk('Scratch.excalidraw')['elements']),after))
    passed('Four labels preserved, including a moved one. Native bounds clear shapes and arrowheads')
    key('Alt+Shift+o')
    page.wait_for_timeout(730)
    stable(get(),after)
    key('Control+z')
    eventually(lambda:stable(get(),before))
    key('Control+Shift+z')
    eventually(lambda:stable(get(),after))
    passed('Repeat Organize leaves one undoable transaction, and Redo restores it')
    ax.click('Plan','tab')
    eventually(lambda:colors()==(teal,purple,yellow))
    navigation_idle(ax)
    ax.click('Scratch','tab')
    eventually(lambda:stable(get(),after))
    navigation_idle(ax)
    audit_labels(page,before,get(),label_ids)
    passed('Reopening the board retains all paths, bindings, fills and native label positions')

    # First-ever native Undo on a fresh imported board. Excalidraw can snap
    # old orbit ports; compare original shape geometry and original text, then
    # verify the actual post-Redo ink, not just the planned coordinates.
    ax.click('Long route','treeitem',contains=True)
    key('Enter')
    eventually(lambda:'source' in get())
    navigation_idle(ax)
    select()
    key('Shift+1')
    page.wait_for_timeout(350)
    prior=get()
    link='source-destination'
    ax.click('Organize mind map','button')
    eventually(lambda:get()[link]['points']!=prior[link]['points'],14)
    page.wait_for_timeout(450)
    placed=get()
    report['wideCaptionBeforeRedo']=audit_labels(page,prior,placed,[link+'-label'])
    key('Control+z')
    eventually(lambda:boxes(get(),['source','destination'])==boxes(prior,['source','destination']))
    undone=get()
    assert undone[link+'-label']['originalText']==prior[link+'-label']['originalText']
    assert len(undone[link]['points'])==len(prior[link]['points'])
    key('Control+Shift+z')
    eventually(lambda:boxes(get(),['source','destination'])==boxes(placed,['source','destination']))
    page.wait_for_timeout(500)
    redone=get()
    report['wideCaptionAfterRedo']=audit_labels(page,prior,redone,[link+'-label'])
    key('Shift+1')
    frame('long-route-redo')
    eventually(lambda:stable(index(disk('Long route.excalidraw')['elements']),redone))
    passed('First native Undo and Redo retain long caption, bindings and clear tips on an imported map')

    ax.click('Narrow gap','treeitem',contains=True)
    key('Enter')
    eventually(lambda:'start-finish' in get())
    navigation_idle(ax)
    select('start-finish')
    key('Shift+1')
    page.wait_for_timeout(350)
    unshortened=get()
    ax.click('Optimize connections','button')
    def optimization_notice():
        return any((n.get('name',{}).get('value') or '').startswith((
            'Optimized ', 'No clear shortcut.', 'No connections could be optimized.',
            'Connections are already optimized.')) for n in ax.nodes())
    eventually(optimization_notice,8)
    page.wait_for_timeout(300)
    result=get()
    assert boxes(result,['start','finish'])==boxes(unshortened,['start','finish'])
    audit_labels(page,unshortened,result,['start-finish-label'])
    if result['start-finish']['points']!=unshortened['start-finish']['points']:
        key('Control+z')
        eventually(lambda:len(get()['start-finish']['points'])==4)
        key('Control+Shift+z')
        eventually(lambda:len(get()['start-finish']['points'])==2)
        page.wait_for_timeout(410)
        audit_labels(page,unshortened,get(),['start-finish-label'])
    frame('narrow-gap')
    passed('Optimize leaves no long caption covering a short vertical span, including after Redo')
    ax.click('Scratch','tab')
    eventually(lambda:stable(get(),after))
    navigation_idle(ax)

    ax.click('Mirror','treeitem',contains=True,button='right')
    with page.expect_event('framenavigated',predicate=lambda f:f.url==reference+'editor-pane.html') as mounted:
        ax.click('Open in other pane','menuitem')
    other=mounted.value
    native.await_native(other)
    ax.find('Mirror','tab')
    navigation_idle(ax)
    mirror=lambda:index(native.native_elements(other))
    pick=lambda *ids:native.select_native(other,list(ids))
    eventually(lambda:'north' in mirror())
    pick()
    key('Shift+1')
    page.wait_for_timeout(340)
    original=normalize(other)
    frame('parallel-before')
    pick('north-east')
    key('Alt+Shift+k')
    eventually(lambda:len(mirror()['north-east']['points'])==2)
    upper=mirror()
    assert len(upper['south-west']['points'])==3
    assert boxes(upper,['north','east','south','west'])==boxes(original,['north','east','south','west'])
    for k in ('south','south-label','west','west-label','south-west','south-west-label'):
        assert upper[k]==original[k], k
    key('Control+z')
    eventually(lambda:stable(mirror(),original))
    key('Control+Shift+z')
    eventually(lambda:stable(mirror(),upper))
    passed('Selected labelled arrow straightens in a secondary pane, one-step history, other pair untouched')
    pick()
    ax.click('Optimize connections','button')
    eventually(lambda:len(mirror()['south-west']['points'])==2)
    optimized=mirror()
    ids=['north-east-label','south-west-label']
    assert optimized['south-west-label']['labelPosition']==.3
    report['optimizeClearance']=audit_labels(other,original,optimized,ids)
    assert boxes(optimized,['north','east','south','west'])==boxes(original,['north','east','south','west'])
    frame('parallel-after')
    eventually(lambda:stable(index(disk('Mirror.excalidraw')['elements']),optimized))
    stable(get(),after)
    passed('Optimize toolbar shortens the other labelled path, saves it, leaves all boxes and primary pane undisturbed')
    pick('north','east')
    key('Alt+Shift+o')

    eventually(lambda:boxes(mirror(),['north','east'])!=boxes(optimized,['north','east']))
    localized=mirror()
    for k in ('south','south-label','west','west-label','south-west','south-west-label'):
        assert localized[k]==optimized[k], k
    audit_labels(other,optimized,localized,ids)
    frame('localized')
    key('Control+z')
    eventually(lambda:stable(mirror(),optimized))
    key('Control+Shift+z')
    eventually(lambda:stable(mirror(),localized))
    passed('Local Organize moves only connected selection, preserves the other labelled pair and one-step history')


if __name__=='__main__':
    workflow.main(sys.modules[__name__])
