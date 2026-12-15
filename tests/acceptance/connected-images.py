#!/usr/bin/env python3
"""Synthetic connected images, from native drawing to OPFS save and reopen.

Use the same --zip, --digest, --browser, --version, --out and optional
--installed switches as v08-map-workflow.py. No live host or user files.
"""
import importlib.util
import io
import json
import math
from pathlib import Path
import sys

from PIL import Image

spec = importlib.util.spec_from_file_location('maps', Path(__file__).with_name('v08-map-workflow.py'))
maps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(maps)
workflow, native, eventually = maps.workflow, maps.native, maps.eventually

LEGACY = 'rev-crop-00000000-0000-4000-8000-000000000001'
SHARED = 'rev-file-00000000-0000-4000-8000-000000000001'
RED, BLUE, GREEN, GOLD = '#cc3855', '#205aad', '#189458', '#f9af20'


def index(elements):
    return {e['id']:e for e in elements if not e.get('isDeleted')}


def seed(store):
    # Two boards intentionally reuse one file ID with different bytes.
    # The older crop has no source record. The Plan crop is made in the UI.
    def striped(left, right):
        return store.evaluate("""([left,right])=>{
          const canvas=document.createElement("canvas");
          canvas.width=288;canvas.height=160;
          const g=canvas.getContext('2d');
          g.fillStyle='#26334b';g.fillRect(0,0,288,160);
          g.fillStyle=left;g.fillRect(24,20,120,120);
          g.fillStyle=right;g.fillRect(144,20,120,120);
          return canvas.toDataURL();
        }""", [left,right])

    def fixture(left, right, colors, other):
        scene = maps.board([
            (left,95,125,200,100,'',16,'transparent',False),
            (right,850,160,216,108,'',16,'#dbeafe',False),
            ('loose',410,435,144,80,'',16,'transparent',False)],
            [(left,right,'compare',120,.37)])
        by_id = index(scene['elements'])
        scene['files'] = {
            k:dict(id=k,dataURL=striped(*palette),mimeType='image/png',created=100,version=1)
            for k,palette in [(SHARED,colors),('still',other)]}
        for key in (left,right,'loose'):
            if key==right and left!=LEGACY:
                continue
            e = by_id[key]
            e.update(type='image',fileId='still' if key=='loose' else SHARED,status='saved',
                     scale=[-1 if key==left else 1,1],roughness=0,roundness=None,
                     strokeColor='transparent',backgroundColor='transparent',strokeWidth=1,
                     customData={'note':'retain-'+key},crop=None)
            if key!='loose':
                e['crop']=dict(x=24,y=20,width=240,height=120,naturalWidth=288,naturalHeight=160)
        return scene

    data = {'Scratch.excalidraw':fixture(LEGACY,'photo',(RED,BLUE),(GREEN,GOLD)),
            'Mirror.excalidraw':fixture('mirror','frame-box',(GREEN,GOLD),(RED,BLUE))}
    store.evaluate("""async scenes=>{
      const db=await RevWorkspaceCore.Database.open();
      try {
        const m=await RevWorkspaceCore.Manager.open(db);
        for(const [path,scene] of Object.entries(scenes)) {
          const current=await m.read(path);
          await m.save(path,scene,current.revision);
        }
      } finally {db.db.close()}
    }""", data)


def images(scene):
    # Everything except position and native per-edit bookkeeping is immutable.
    return {k:{f:v for f,v in e.items() if f not in ('x','y','version','versionNonce','updated')}
            for k,e in scene.items() if e['type']=='image'}


def same(actual, expected):
    assert list(actual)==list(expected), 'Element IDs or stacking order changed'
    assert images(actual)==images(expected), 'Image identity, crop, style or bytes reference changed'
    for k,e in expected.items():
        if e['type']=='arrow':
            marker='revampedMindMapRouteV1'
            assert (actual[k].get('customData') or {}).get(marker)==(e.get('customData') or {}).get(marker)
    return maps.stable(actual,expected)


def check_label(target, scene, edge_id):
    edge = scene[edge_id]
    label = scene[edge_id+'-label']
    assert label['originalText']=='compare' and label['labelPosition']==.37
    assert edge['boundElements']==[dict(id=label['id'],type='text')]
    assert label['containerId']==edge_id
    l,t,r,b = target.evaluate("""id=>{
      const all=new Map("""+native.NATIVE+""".getSceneElements().map(e=>[e.id,e]));
      return RevFitMetrics.nativeBounds({...all.get(id)},all);
    }""",label['id'])
    assert l<r and t<b
    for e in scene.values():
        if e['type'] not in ('rectangle','image'):
            continue
        assert r+3<=e['x'] or l>=e['x']+e['width']+3 or b+3<=e['y'] or t>=e['y']+e['height']+3
    for i,field in [(0,'startBinding'),(-1,'endBinding')]:
        x,y = edge['points'][i]
        x+=edge['x']
        y+=edge['y']
        owner=scene[edge[field]['elementId']]
        assert dict(id=edge_id,type='arrow') in owner['boundElements']
        assert math.hypot(max(0,l-x,x-r),max(0,t-y,y-b)) >= (30 if i else 15)


def screen_box(target, element):
    canvas = target.locator('canvas.interactive').first.bounding_box()
    sx,sy,z = target.evaluate('()=>{const a='+native.NATIVE+'.getAppState();return [a.scrollX,a.scrollY,a.zoom.value]}')
    return (canvas['x']+(element['x']+sx)*z,canvas['y']+(element['y']+sy)*z,
            element['width']*z,element['height']*z)


def run(page, ax, disk, out, report, passed, reference, navigation_idle):
    key,mouse = page.keyboard.press,page.mouse
    get = lambda target=page:index(native.native_elements(target))

    def frame(name):
        page.wait_for_timeout(220)
        return Image.open(io.BytesIO(page.screenshot(path=out/(name+'.png'))))

    def colors(shot,target,e,expected):
        # Visible page pixels, not a file decode. First sample sits inside
        # the removed border in an uncropped image, so catches lost crops.
        x,y,w,h = screen_box(target,e)
        observed=[]
        for u,hex_color in zip((.03,.73),expected):
            pixel=shot.getpixel((round(x+w*u),round(y+h*.55)))[:3]
            assert max(abs(a-b) for a,b in zip(pixel,bytes.fromhex(hex_color[1:])))<=4,(e['id'],pixel,hex_color)
            observed.append(pixel)
        return observed

    def history(target,before,after):
        key('Control+z')
        eventually(lambda:same(get(target),before),5)
        key('Control+Shift+z')
        eventually(lambda:same(get(target),after),5)

    def saved(path,after,files):
        def check():
            s=disk(path)
            assert s['files']==files, 'Original embedded file collection must be preserved'
            assert all(k not in json.dumps(s) for k in ('Rocks.pdf','cropSource','imageHash','pdfHash'))
            return same(index(s['elements']),after)
        eventually(check)

    def pdf_frame():
        named=lambda f:f.url==reference+'pdf-pane.html'
        pdf=next((f for f in page.frames if named(f)),None) or page.wait_for_event('framenavigated',predicate=named)
        pdf.locator('#select:enabled').wait_for()
        return pdf

    def region(pdf):
        return pdf.locator('#selection').evaluate("""el=>{
          const r=el.getBoundingClientRect(),b=el.parentElement.getBoundingClientRect();
          return [(r.x-b.x)/b.width,(r.y-b.y)/b.height,(r.right-b.x)/b.width,(r.bottom-b.y)/b.height];
        }""")

    def close_pdf(pdf):
        with page.expect_event('framedetached',predicate=lambda f:f==pdf):
            pdf.locator('#close').click()
        navigation_idle(ax)

    def drag(start,end,hold_for_save=False):
        mouse.move(*start,steps=8)
        page.wait_for_timeout(150)
        mouse.down()
        mouse.move(*end,steps=15)
        if hold_for_save:
            # Cross the autosave quiet period before release. Confirm the
            # actual preview checkpoint, rather than assuming a CPU speed.
            page.wait_for_timeout(900)  # saveQuietMs = 650
            eventually(lambda:any(e['type']=='arrow' for e in disk()['elements']))
            ax.find('Save status: Saved locally','button')
        else:
            page.wait_for_timeout(150)
        mouse.up()

    # No manufactured bindings here: crop a real page, draw R then A in the
    # native editor. Capturing the result also exercises current orbit ports
    # which have neither "focus" nor "gap" fields on this renderer.
    assert not get()
    ax.click('Rocks.pdf','treeitem',contains=True)
    key('Enter')
    pdf=pdf_frame()
    pdf.locator('#page').fill('3')
    pdf.locator('#page').press('Enter')
    pdf.locator('#surface[data-page="3"] #pageBitmap').wait_for()
    pdf.locator('#select').click()
    pdf.locator('.corner.se').press('Shift+ArrowLeft')
    original_region=region(pdf)
    pdf.locator('#cropBody').press('Enter')
    crop=eventually(lambda:next((e for e in disk()['elements'] if e['type']=='image'),None))
    cid=crop['id']
    files=disk()['files']
    assert cid.startswith('rev-crop-') and files[crop['fileId']]['dataURL'].startswith('data:image/png;base64,')
    close_pdf(pdf)
    native.select_native(page,[])
    canvas=page.locator('canvas.interactive').first.bounding_box()
    x=canvas['x']+.63*canvas['width']
    y=canvas['y']+.51*canvas['height']
    key('r')
    drag((x,y),(x+192,y+126))
    owner=eventually(lambda:next((e for e in get().values() if e['type']=='rectangle'),None))
    key('Escape')
    ix,iy,iw,ih=screen_box(page,get()[cid])
    bx,by,_,bh=screen_box(page,owner)
    key('a')
    drag((ix+iw+5,iy+.15*ih),(bx-5,by+.8*bh),hold_for_save=True)
    key('Escape')
    edge=eventually(lambda:next((e for e in get().values() if e['type']=='arrow'),None))
    aid=edge['id']
    before=get()
    assert (edge['startBinding']['elementId'],edge['endBinding']['elementId'])==(cid,owner['id'])
    for obj in (cid,owner['id']):
        assert before[obj]['boundElements']==[dict(id=aid,type='arrow')]
    frame('native-input')
    saved(workflow.BOARD,before,files)
    passed('Slow native arrow from the page-three crop persisted both bindings after a mid-drag autosave')

    # Entering crop mode does not itself count as a drag. Reject edits even
    # between handle drags, leaving both scene and saved file unchanged.
    native.select_native(page,[cid])
    key('Enter')
    cropping=lambda:page.evaluate('()=>'+native.NATIVE+'.getAppState().croppingElementId')
    eventually(lambda:cropping()==cid)
    key('Alt+Shift+k')
    ax.find('before optimizing connections.',contains=True)
    ax.click('Organize mind map','button')
    ax.find('before organizing.',contains=True)
    assert cropping()==cid and get()==before
    saved(workflow.BOARD,before,files)
    key('Escape')
    eventually(lambda:not cropping())
    passed('Both commands rejected during an active crop, without editing the board or adding a map edit')

    # Optimize shortens the diagonal without moving either owner.
    native.select_native(page,[cid])
    key('Alt+Shift+k')
    eventually(lambda:get()[aid]['points']!=edge['points'])
    fast=get()
    assert fast[cid]==before[cid] and fast[owner['id']]==before[owner['id']]
    assert math.hypot(*fast[aid]['points'][-1])<math.hypot(*edge['points'][-1])-10
    key('Alt+Shift+k')
    ax.find('Connections are already optimized.',contains=True)
    assert get()==fast
    history(page,before,fast)
    passed('Optimize on the crop shortened its real arrow, repeat was a no-op, native Undo and Redo matched')

    # An explicit wire and crop keep the other endpoint a stationary anchor.
    native.select_native(page,[cid,aid])
    ax.click('Organize mind map','button')
    eventually(lambda:get()[cid]['x']!=fast[cid]['x'])
    placed=get()
    assert images(placed)==images(fast)
    assert maps.boxes(placed,[owner['id']])==maps.boxes(fast,[owner['id']])
    assert placed[aid]['startBinding']['elementId']==cid and placed[aid]['endBinding']['elementId']==owner['id']
    key('Alt+Shift+o')
    ax.find('Already organized.',contains=True)
    assert get()==placed
    history(page,fast,placed)
    saved(workflow.BOARD,placed,files)
    native.select_native(page,[])
    frame('native-placed')
    passed('Selected Organize moved only the crop and wire, no-op repeat and one-step history preserved its exact PNG')

    # A live drag after Organize must still move the bound native tip.
    ix,iy,iw,ih=screen_box(page,placed[cid])
    start=(ix+.4*iw,iy+.55*ih)
    drag(start,(start[0]-72,start[1]-48))
    eventually(lambda:get()[cid]['x']<placed[cid]['x']-60)
    moved=get()
    assert images(moved)==images(placed) and moved[aid]['x']<placed[aid]['x']-60
    assert moved[aid]['startBinding']['elementId']==cid
    assert moved[aid]['endBinding']['elementId']==owner['id']
    assert maps.boxes(moved,[owner['id']])==maps.boxes(placed,[owner['id']])
    key('Control+z')
    eventually(lambda:same(get(),placed))
    saved(workflow.BOARD,placed,files)
    passed('Dragging the organized crop moved its native tip, and Undo restored the organized route')

    ax.click('Scratch','tab')
    eventually(lambda:LEGACY in get())
    navigation_idle(ax)
    ax.click('Plan','tab')
    eventually(lambda:same(get(),placed))
    navigation_idle(ax)
    native.select_native(page,[cid])
    ax.click('Jump to PDF source','button')
    pdf=pdf_frame()
    pdf.locator('#surface[data-page="3"] #selection').wait_for()
    assert max(abs(a-b) for a,b in zip(original_region,region(pdf)))<.002
    frame('returned-to-source')
    close_pdf(pdf)
    passed('Reopened the organized image, then jumped to the same page and crop region without embedding PDF metadata')

    ax.click('Scratch','tab')
    eventually(lambda:LEGACY in get())
    navigation_idle(ax)
    base=get()
    legacy_files=disk('Scratch.excalidraw')['files']
    link=LEGACY+'-photo'
    native.select_native(page,[])
    key('Alt+Shift+o')
    eventually(lambda:get()[link]['points']!=base[link]['points'])
    left=get()
    assert left['loose']==base['loose'] and images(left)==images(base)
    assert maps.boxes(left,[LEGACY,'photo'])!=maps.boxes(base,[LEGACY,'photo'])
    check_label(page,left,link)
    saved('Scratch.excalidraw',left,legacy_files)
    passed('Whole-board Organize handled two labelled image endpoints and did not move the loose image')

    ax.click('Mirror','treeitem',contains=True,button='right')
    with page.expect_event('framenavigated',predicate=lambda f:f.url==reference+'editor-pane.html') as mounted:
        ax.click('Open in other pane','menuitem')
    other=mounted.value
    native.await_native(other)
    navigation_idle(ax)
    eventually(lambda:'mirror' in get(other))
    original=get(other)
    right_files=disk('Mirror.excalidraw')['files']
    assert legacy_files[SHARED]['dataURL']!=right_files[SHARED]['dataURL']
    edge_id='mirror-frame-box'
    native.select_native(other,['mirror'])
    ax.click('Optimize connections','button')
    eventually(lambda:len(get(other)[edge_id]['points'])==2)
    short=get(other)
    for k in ('mirror','frame-box','loose'):
        assert short[k]==original[k]
    check_label(other,short,edge_id)
    saved('Mirror.excalidraw',short,right_files)
    passed('Secondary toolbar optimized its selected crop and caption without moving either owner')

    native.select_native(other,['mirror',edge_id])
    key('Alt+Shift+o')
    eventually(lambda:get(other)['mirror']['x']!=short['mirror']['x'])
    right=get(other)
    assert images(right)==images(original) and right['loose']==original['loose']
    check_label(other,right,edge_id)
    history(other,short,right)
    saved('Mirror.excalidraw',right,right_files)
    same(get(),left)
    saved('Scratch.excalidraw',left,legacy_files)
    for target in [page,other]:
        native.select_native(target,[])
        key('Shift+1')
        page.wait_for_timeout(320)
    shot=frame('both-panes')
    report['visibleSamples']={
        'left':colors(shot,page,left[LEGACY],(BLUE,RED)),
        'adjacent':colors(shot,page,left['photo'],(RED,BLUE)),
        'right':colors(shot,other,right['mirror'],(GOLD,GREEN))}
    passed('Secondary Organize and history isolated. Different same-ID files, mirrored crops and visible RGB pixels match in both panes')


if __name__=='__main__':
    workflow.main(sys.modules[__name__])
