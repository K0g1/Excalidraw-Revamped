#!/usr/bin/env python3
"""Independent installed Selection magnifier acceptance. Same CLI as v081-gestures.py.
Default = packaged, native React/Excalidraw on a synthetic host; --hosted = public
Excalidraw. Always a disposable browser, synthetic art, and real pointer/key input.
For click-to-caret, compare clicks against Chromium's own live native textarea,
not a product offset/selection method. Never use real boards as fixtures.
"""
import base64, io, json, math, importlib.util, statistics, sys, time
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('independent_lens_support',HERE/'v081-gestures.py');h=importlib.util.module_from_spec(spec);sys.modules[spec.name]=h;spec.loader.exec_module(h)
w,N,eventually=h.w,h.N,h.eventually
h.TESTS.clear()
LENS='aside.exr-selection-magnifier';LAYER='.exr-lens-stage';VIEW='canvas.exr-lens-bitmap';CARET='[data-exr-magnifier-caret],.exr-magnifier-caret';LABEL='[data-exr-magnifier-label],.exr-magnifier-label';EDIT='textarea.excalidraw-wysiwyg';FILE='8b00102309cedbb4567890aacddef1234567890f'
ROOT='lens-note';SECOND='lens-other-note';RTL='lens-turn';TEXT='lens-words';EDGE='lens-edge';ASSET='lens-image';INK='lens-ink'
ROOT_FILL='#ffce73';ROT_FILL='#89d8bc';INK_COLOR='#a92376';ARROW_COLOR='#345384';TEXT_COLOR='#503e9c'
PIGMENTS=['#eb5850','#1979b8','#25a268','#f2c03b']

def image_data():
    im=Image.new('RGB',(128,72));d=ImageDraw.Draw(im)
    for i,v in enumerate(PIGMENTS):x=i%2*64;y=i//2*36;d.rectangle((x,y,x+63,y+35),fill=v)
    d.line((11,12,36,15,54,23),fill='#ffffff',width=4);d.ellipse((85,40,101,56),outline='#102a43',width=3)
    b=io.BytesIO();im.save(b,format='PNG');return 'data:image/png;base64,'+base64.b64encode(b.getvalue()).decode()

def box(key,x,y,wid,hei,fill,kind='rectangle',angle=0):
    e=h.shape(len(key)*3,key,x,y,kind,wid,hei);e.update(backgroundColor=fill,strokeColor='#345384',fillStyle='solid',angle=angle,strokeWidth=2,roughness=0);return e

def text(key,x,y,value,wid,hei,f=19,owner=None,angle=0,color=TEXT_COLOR,align='left',family=2):
    e=h.rectangle(31+len(key));e.update(id=key,type='text',x=x,y=y,width=wid,height=hei,angle=angle,text=value,originalText=value,containerId=owner,fontSize=f,fontFamily=family,lineHeight=1.15 if family==2 else 1.2,textAlign=align,verticalAlign='middle' if owner else 'top',autoResize=not owner,strokeColor=color,backgroundColor='transparent');return e

def fixture(other=False):
    if other:
        a=box(SECOND,370,260,220,82,'#e5acd2');b=text('other-label',390,288,'Second board only',181,25,20,SECOND);a['boundElements']=[{'id':b['id'],'type':'text'}];return h.scene([a,b])
    a=box(ROOT,348,160,280,142,ROOT_FILL);v='Field notes\nWater and moss';ta=text('lens-note-label',361,207,v,242,43.7,19,ROOT,family=3);a['boundElements']=[{'id':ta['id'],'type':'text'}]
    b=box(RTL,731,196,194,125,ROT_FILL,angle=.23);tb=text('lens-turn-label',741,232,'Stream survey',170,32,19,RTL,.23,align='center');b['boundElements']=[{'id':tb['id'],'type':'text'}]
    oval=box('lens-oval',665,429,155,76,'#d798ca','ellipse');rh=box('lens-diamond',907,383,125,91,'#adca69','diamond')
    ar=h.arrow(a,oval,EDGE);ar.update(strokeColor=ARROW_COLOR,strokeWidth=3,roughness=0)
    ex=ar['x']+ar['points'][-1][0]/2;ey=ar['y']+ar['points'][-1][1]/2;artext=text('lens-edge-label',ex-20,ey-10,'feeds',42,21,17,EDGE,align='center');ar['boundElements']=[{'type':'text','id':artext['id']}]
    tx=text(TEXT,474,590,'River basin  Ω',200,30,24,align='left')
    pen=box(INK,375,421,140,62,'transparent','freedraw');pen.update(strokeColor=INK_COLOR,roughness=0,strokeWidth=3,points=[[0,46],[12,8],[25,56],[43,12],[58,50],[79,24],[91,30],[120,2],[140,17]],pressures=[.25,.45,.9,.6,.3,.5,.7,.9,.6],simulatePressure=False,lastCommittedPoint=None)
    pic=box(ASSET,857,565,156,87.75,'transparent','image');pic.update(fileId=FILE,status='saved',scale=[1,1],crop=None)
    s=h.scene([a,ta,b,tb,oval,rh,ar,artext,tx,pen,pic]);s['files']={FILE:{'id':FILE,'dataURL':image_data(),'mimeType':'image/png','created':1,'lastRetrieved':1}};return s

def seed(store):
    for path,sc in [(w.BOARD,fixture()),('Scratch.excalidraw',fixture(True))]:
        for i,e in enumerate(sc['elements']):e['index']='a'+('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]);e['versionNonce']=700+i
        store.evaluate('''async ([path,s])=>{const db=await RevWorkspaceCore.Database.open();try{const m=await RevWorkspaceCore.Manager.open(db),v=await m.read(path);await m.save(path,s,v.revision)}finally{db.db.close()}}''',[path,sc]);

h.seed=seed

def read_disk(q,path):return q.store.evaluate('''async path=>{const db=await RevWorkspaceCore.Database.open();try{const m=await RevWorkspaceCore.Manager.open(db),x=await m.read(path);return {revision:x.revision,scene:x.scene}}finally{db.db.close()}}''',path)
def app_state(f):return f.evaluate('()=>{const a='+N+'.getAppState();return {zoom:a.zoom.value,x:a.scrollX,y:a.scrollY,ox:a.offsetLeft,oy:a.offsetTop,w:a.width,h:a.height,sel:Object.keys(a.selectedElementIds).filter(i=>a.selectedElementIds[i])}}')
def elements(f):return {e['id']:e for e in w.native.native_elements(f)}
def world(f,x,y):
    a=app_state(f);ox=oy=0
    if not hasattr(f,'main_frame'):
        b=f.frame_element().bounding_box();ox,oy=b['x'],b['y']
    return ox+a['ox']+(x+a['x'])*a['zoom'],oy+a['oy']+(y+a['y'])*a['zoom']

def camera(f):a=app_state(f);return [a[k] for k in ['zoom','x','y']]
def assert_cam(x,y):assert max(abs(u-v) for u,v in zip(x,y))<.02,(x,y)
def lens(f):return f.locator(LENS)
def geom(f):
    it=lens(f);it.wait_for(state='visible',timeout=6500);b=it.bounding_box();assert b and b['width']>0;return b

def same_box(a,b,tol=1.25):return all(abs(a[k]-b[k])<=tol for k in ('x','y','width','height'))
def side(w):return w['y']+w['height']
def right(w):return w['x']+w['width']
INSPECTOR='.excalidraw [data-viewport-ui-name="stylesPanel"], .excalidraw .selected-shape-actions-container, .excalidraw .App-menu__left'
FOOTER='.excalidraw .zoom-actions, .excalidraw .undo-redo-buttons, .excalidraw [data-viewport-ui="bottom"]'
def boxes(f,selector):
    result=[]
    for item in f.locator(selector).all():
        # bounding_box() returns top-frame CSS coordinates, including for
        # controls inside the actual installed split renderer.
        if item.is_visible():
            b=item.bounding_box()
            if b and b['width']>0 and b['height']>0:result.append(b)
    return result

def disjoint(a,b,tol=1):
    return right(a)<=b['x']+tol or right(b)<=a['x']+tol or side(a)<=b['y']+tol or side(b)<=a['y']+tol

def dock_geometry(f,box,require_inspector=False):
    surface=f.locator('.excalidraw').first.bounding_box()
    assert surface and box['x']>=surface['x']+8 and right(box)<=right(surface)-5 and side(box)<=side(surface)-10,(box,surface)
    inspector=boxes(f,INSPECTOR);footer=boxes(f,FOOTER)
    assert (not require_inspector or inspector) and all(disjoint(box,ctrl) for ctrl in inspector+footer),(box,inspector,footer)
    return {'pane':surface,'inspector':inspector,'footer':footer,'lens':box}

def viewport_measurements(f):
    # Read the native control footprints rather than the product's calculated
    # docking state. Native viewport classes assure that the check has crossed
    # the desktop/mobile boundary it intends to exercise.
    return f.evaluate("""()=>{
      const p=document.querySelector('.excalidraw');if(!p)return null;
      const span=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
      const occupied=sel=>[...p.querySelectorAll(sel)].filter(e=>{
        const r=e.getBoundingClientRect(),s=getComputedStyle(e);
        return r.width>0&&r.height>0&&!e.closest('[hidden],[aria-hidden=true]')&&
          s.visibility==='visible'&&s.display!=='none'&&s.opacity!=='0';
      }).map(span);
      return {pane:span(p),viewport:[innerWidth,innerHeight],phone:p.classList.contains('excalidraw--mobile'),
        phoneBar:occupied('[data-viewport-ui="bottom"]'),
        footer:occupied('[data-viewport-ui="bottom"],.App-mobile-menu,.zoom-actions,.undo-redo-buttons'),
        toolbar:occupied('.App-toolbar-container')};
    }""")

def vertical_safe_width(m):
    r=m['pane'];view_bottom=min(side(r),m['viewport'][1]);height=view_bottom-r['y']
    # Regardless of the horizontal dock, its fixed 3:2 rectangle must have
    # the native toolbar above and a lower margin above the native footer.
    top=[12];bottom=[64]
    for box in m['footer']:
        if box['y']<view_bottom and side(box)>r['y']:
            bottom.append(math.ceil(view_bottom-box['y']+10))
    for box in m['toolbar']:
        if box['y']<view_bottom and side(box)>r['y']:
            if box['y']>r['y']+height*.5:bottom.append(math.ceil(view_bottom-box['y']+10))
            else:top.append(math.ceil(side(box)-r['y']+10))
    return max(0,math.floor((height-max(top)-max(bottom))*1.5))
def settle(q):q.p.wait_for_timeout(90);q.paint()
def readbox(q):return q.read_stored(h.PROFILE) or {}
def setting(q,key,default):return readbox(q).get('settings',{}).get(key,default)
def visible(f):return lens(f).count()>0 and lens(f).first.is_visible()
def box_image(q,f=None):
    f=f or q.p;by=geom(f);img=q.p.screenshot(clip=by,caret='initial',animations='allow');return Image.open(io.BytesIO(img)).convert('RGB'),by

def camera_setup(q):
    # Fixture layout only. The tests compare view before/after actual interaction.
    p=q.p
    if any(v.get('status')=='FAIL' for v in q.report.get('cases',{}).values()):q.prefs() # quarantine setup left by an earlier failed scenario
    if ROOT not in elements(p):q.ui('Plan','tab');eventually(lambda:ROOT in elements(p),8)
    p.keyboard.press('Escape');p.keyboard.press('Escape');p.evaluate('()=>'+N+'.updateScene({appState:{zoom:{value:1},scrollX:0,scrollY:0},captureUpdate:"NEVER"})');q.paint();p.mouse.click(*world(p,285,535));p.keyboard.press('v');q.paint()

def selection_point(e):
    x=e['x']+e['width']*.23;y=e['y']+e['height']*.48
    if e['type']=='rectangle':
        # A second click on a selected caption enters native text edit. When
        # explicitly selecting its owner, hit a painted corner, away from the
        # label. The split-pane journey deliberately reactivates an already
        # selected node and must not open a text editor for a selection click.
        x=e['x']+min(12,e['width']*.14);y=e['y']+min(13,e['height']*.14)
    if e['type']=='arrow':px,py=e['points'][-1];x=e['x']+px*.28;y=e['y']+py*.28
    if e['type']=='freedraw':pa,pb=e['points'][3:5];x=e['x']+(pa[0]+pb[0])/2;y=e['y']+(pa[1]+pb[1])/2
    if e['type']=='text':x=e['x']+6;y=e['y']+e['height']*.55
    if e.get('angle'):
        ox,oy=center(e);dx,dy=x-ox,y-oy;c=math.cos(e['angle']);s=math.sin(e['angle']);x,y=ox+dx*c-dy*s,oy+dx*s+dy*c
    return x,y

def choose(q,id,f=None):
    f=f or q.p;x,y=selection_point(elements(f)[id]);
    q.p.mouse.click(*world(f,x,y));eventually(lambda:app_state(f)['sel']==[id],5);geom(f)

def color(hex):return tuple(int(hex[s:s+2],16) for s in (1,3,5))
def ink_bounds(img,col,tol=43):
    r,g,b=color(col);pix=img.load();pts=[]
    for y in range(3,img.height-3):
        for x in range(3,img.width-3):
            a,c,d=pix[x,y];
            if (a-r)**2+(c-g)**2+(d-b)**2<tol**2:pts.append((x,y))
    if len(pts)<8:return None
    xs,ys=zip(*pts);return (min(xs),min(ys),max(xs),max(ys),len(pts))

def wait_color(q,id,ref):
    def obs():
        im,b=box_image(q);m=ink_bounds(im,ref);return (m,im,b) if m else None
    try:return eventually(obs,9)
    except Exception as ex:raise AssertionError(f'{id} did not paint expected synthetic color {ref}: {ex}')

def center(e):return e['x']+e['width']/2,e['y']+e['height']/2

def pix_snapshot(q,name):q.p.screenshot(path=q.out/(name+'.png'),caret='initial',animations='allow')

@h.register('lens-native-art-and-fixed-position')
def art(q):
    camera_setup(q);assert not visible(q.p),'no selection should hide the magnifier';records={};ref=None;cam=camera(q.p);unrelated=read_disk(q,'Scratch.excalidraw')
    for id,col in [(ROOT,ROOT_FILL),('lens-oval','#d798ca'),('lens-diamond','#adca69'),(EDGE,ARROW_COLOR),(TEXT,TEXT_COLOR),(INK,INK_COLOR),(ASSET,PIGMENTS[0])]:
        choose(q,id);m,im,b=wait_color(q,id,col)
        if ref:assert same_box(ref,b),(id,ref,b)
        else:ref=b;assert abs(b['width']-260)<=2 and abs(b['width']/b['height']-1.5)<.02,b
        ratio=max((m[2]-m[0]+1)/im.width,(m[3]-m[1]+1)/im.height);assert ratio>.28,(id,m,im.size)
        records[id]={'paintRatio':round(ratio,3),'colorPixels':m[-1]};assert_cam(cam,camera(q.p))
        if id in (ROOT,ASSET,INK):im.save(q.out/(id+'-magnified.png'));pix_snapshot(q,'lens-selected-'+id)
        if id==ASSET:
            tiles=[ink_bounds(im,c) for c in PIGMENTS];assert all(tiles),tiles
            centers=[((v[0]+v[2])/2,(v[1]+v[3])/2) for v in tiles];assert centers[0][0]<centers[1][0] and centers[0][1]<centers[2][1] and centers[2][0]<centers[3][0],centers
            records[id]['fourImageQuadrants']=centers
    docking=dock_geometry(q.p,ref);r=docking['pane'];z=q.p.locator('.excalidraw .zoom-actions').first.bounding_box()
    assert z and side(ref)<=z['y']+1,(r,z,ref)
    assert read_disk(q,'Scratch.excalidraw')==unrelated
    q.p.mouse.click(*world(q.p,278,535));eventually(lambda:not visible(q.p),5)
    a=app_state(q.p);fac=.45;vp=[a['w']/(2*fac)-675,a['h']/(2*fac)-390]
    q.p.evaluate('([factor,sx,sy])=>'+N+'.updateScene({appState:{zoom:{value:factor},scrollX:sx,scrollY:sy},captureUpdate:"NEVER"})',[fac,*vp]);q.paint();small=camera(q.p)
    assert abs(small[0]-fac)<.001;choose(q,ROOT);ink,_img,b=wait_color(q,ROOT,ROOT_FILL);assert same_box(ref,b) and ink[-1]>100;assert_cam(small,camera(q.p));pix_snapshot(q,'lens-context-zoomed-out')
    return {'fixedBox':ref,'nativeEditor':r,'nativeZoomControls':z,'assets':records,'viewUnchanged':True,'unrelatedFileUnchanged':True,'noneHidesLens':True,'fixedBoxAt45PercentZoom':b}

@h.register('lens-native-inspector-remains-accessible')
def inspector_dock(q):
    camera_setup(q);choose(q,ROOT);_,_,ref=wait_color(q,ROOT,ROOT_FILL)
    observed=dock_geometry(q.p,ref,require_inspector=True)
    assert ref['x']>=max(right(b) for b in observed['inspector'])+5,(ref,observed['inspector'])
    # The selected shape's actual native opacity slider was under the R4
    # preview. Use trusted pointer input on its real visible browser box.
    slider=q.p.locator(', '.join(s+' input[type="range"][data-testid="opacity"]' for s in INSPECTOR.split(', '))).first
    slider.wait_for(state='visible',timeout=5000)
    b=slider.bounding_box();assert b and disjoint(ref,b)
    x=b['x']+b['width']*.34;y=b['y']+b['height']*.5
    assert slider.evaluate('(e,[x,y])=>document.elementFromPoint(x,y)===e',[x,y]),(x,y,b)
    pose=camera(q.p);original=elements(q.p)[ROOT]['opacity']
    q.p.mouse.click(x,y);eventually(lambda:elements(q.p)[ROOT]['opacity']!=original,5)
    changed=elements(q.p)[ROOT]['opacity'];assert changed<original
    assert same_box(ref,geom(q.p));assert_cam(pose,camera(q.p));dock_geometry(q.p,geom(q.p),True)
    pix_snapshot(q,'lens-docked-next-to-native-controls')
    q.p.locator('.excalidraw').first.focus();q.key('Mod+z');eventually(lambda:elements(q.p)[ROOT]['opacity']==original,5)
    return {**observed,'reachableOpacitySlider':b,'nativeOpacityBeforeClick':original,'nativeOpacityAfterClick':changed,
            'noCameraChange':True,'lensUnchangedWithStyleEdit':True}

@h.register('lens-multiselect-and-temporary-viewport-clamp')
def multi(q):
    camera_setup(q);choose(q,ROOT);frame=geom(q.p);other=read_disk(q,'Scratch.excalidraw');cam=camera(q.p)
    e=elements(q.p)['lens-oval'];q.p.keyboard.down('Shift')
    try:q.p.mouse.click(*world(q.p,e['x']+e['width']/2,e['y']+e['height']/2))
    finally:q.p.keyboard.up('Shift')
    eventually(lambda:set(app_state(q.p)['sel'])=={ROOT,'lens-oval'},5)
    def correct_group():
        im,b=box_image(q);a=ink_bounds(im,ROOT_FILL);z=ink_bounds(im,'#d798ca')
        return [a,z] if a and z and not ink_bounds(im,'#adca69') else None
    group=eventually(correct_group,8);assert group[0][0]<group[1][0] and group[0][1]<group[1][1] and same_box(frame,geom(q.p))
    assert not lens(q.p).locator('[data-exr-magnifier-label]:visible').count(), 'An ambiguous multiselection must not claim one canonical editable label'
    assert_cam(cam,camera(q.p));pix_snapshot(q,'lens-selected-group')
    q.settings();q.ui('Selection magnifier');q.set_text('Magnifier width (px)',390,'spinbutton');q.ui('Done');choose(q,ROOT);full=geom(q.p);assert abs(full['width']-390)<2,full
    saved=readbox(q).get('settings',{}).get('lensWidth');assert saved==390
    orig=q.p.viewport_size
    measured=q.report.setdefault('lensClampGeometry',{})
    try:
        # Isolate actual height pressure without flipping into the mobile
        # native editor. The original 580×235 case did both at once.
        q.p.set_viewport_size({'width':orig['width'],'height':345});settle(q)
        desktop=eventually(lambda:(v if (v:=viewport_measurements(q.p)) and not v['phone'] and v['pane']['width']>1000 else None),5)
        measured['shortDesktop']={'native':desktop,'verticalSafeWidth':vertical_safe_width(desktop)}
        pix_snapshot(q,'lens-short-desktop-geometry')
        compact=geom(q.p);measured['shortDesktop']['lens']=compact
        assert 95<compact['width']<full['width']-50 and abs(compact['width']/compact['height']-1.5)<.03,(compact,full,desktop)
        assert abs(compact['width']-min(full['width'],vertical_safe_width(desktop)))<=3,(compact,desktop)
        assert app_state(q.p)['sel']==[ROOT] and setting(q,'lensWidth',260)==390
        dock_geometry(q.p,compact)
        # Reproduce R5's original viewport on purpose. The native mobile
        # footer, not a race or a permissive visibility branch, decides if
        # there is enough measured space for a usable projection.
        q.p.set_viewport_size({'width':580,'height':235});settle(q)
        phone=eventually(lambda:(v if (v:=viewport_measurements(q.p)) and v['phone'] and v['phoneBar'] else None),5)
        phone_max=min(vertical_safe_width(phone),max(0,math.floor(min(right(phone['pane']),580)-phone['pane']['x']-24)))
        measured['phone']={'native':phone,'safeWidth':phone_max,'expectedVisible':phone_max>=96}
        pix_snapshot(q,'lens-phone-geometry')
        eventually(lambda:visible(q.p)==(phone_max>=96),5)
        if phone_max>=96:
            mobile=geom(q.p);measured['phone']['lens']=mobile
            assert 95<=mobile['width']<=phone_max+2 and abs(mobile['width']/mobile['height']-1.5)<.03,(mobile,phone)
            dock_geometry(q.p,mobile)
        assert app_state(q.p)['sel']==[ROOT] and setting(q,'lensWidth',260)==390
        # The existing 64px bottom clearance and 12px upper clearance
        # guarantee no usable 96px lens in this intentionally tiny viewport.
        q.p.set_viewport_size({'width':410,'height':155});settle(q)
        tiny=eventually(lambda:(v if (v:=viewport_measurements(q.p)) and v['phone'] and v['viewport']==[410,155] else None),5)
        measured['tiny']={'native':tiny,'verticalSafeWidth':vertical_safe_width(tiny),'expectedVisible':False}
        pix_snapshot(q,'lens-tiny-withdrawn')
        assert measured['tiny']['verticalSafeWidth']<96,tiny
        eventually(lambda:not visible(q.p),5)
        assert app_state(q.p)['sel']==[ROOT] and setting(q,'lensWidth',260)==390
    finally:q.p.set_viewport_size(orig);settle(q)
    recovered=geom(q.p);measured['restoredDesktop']={'lens':recovered}
    assert same_box(recovered,full) and setting(q,'lensWidth',260)==390 and read_disk(q,'Scratch.excalidraw')==other
    assert_cam(cam,camera(q.p))
    q.settings();q.ui('Selection magnifier');q.set_text('Magnifier width (px)',260,'spinbutton');q.ui('Done')
    return {'selectedPigmentBounds':group,'groupPreservedBox':frame,'beforeViewportClamp':full,'compactPixels':compact,
            'phoneAndTinyGeometry':measured,'savedWidthSurvived':390,'unrelatedFileUnchanged':True}

@h.register('lens-settings-drag-persistence')
def resize(q):
    camera_setup(q);choose(q,ROOT);wait_color(q,ROOT,ROOT_FILL);before=geom(q.p);q.ui('Toggle explorer');settle(q);closed=geom(q.p);assert closed['x']<before['x']-40 and abs(closed['width']-before['width'])<2,(before,closed);q.ui('Toggle explorer');settle(q);assert same_box(before,geom(q.p))
    q.settings();q.ui('Selection magnifier');q.set_text('Magnifier opacity (%)',64,'spinbutton');q.set_text('Magnifier maximum width (px)',352,'spinbutton');q.set_text('Magnifier width (px)',235,'spinbutton');q.ui('Done');choose(q,ROOT)
    b=eventually(lambda:(v if abs((v:=geom(q.p))['width']-235)<2 else None),4)
    alpha=q.p.locator(LAYER).evaluate('e=>parseFloat(getComputedStyle(e).opacity)');assert abs(alpha-.64)<.015,alpha;cam=camera(q.p)
    def pull(frac,dx,dy):
        a=geom(q.p);x=a['x']+a['width']*frac[0];y=a['y']+a['height']*frac[1];q.p.mouse.move(x,y);q.p.mouse.down();q.p.mouse.move(x+dx,y+dy,steps=8);q.p.mouse.up();settle(q);b=geom(q.p);assert abs(b['width']/b['height']-1.5)<.02 and abs(a['x']-b['x'])<2 and abs(side(a)-side(b))<2,(a,b);return b
    b1=pull((.995,.55),48,0);assert b1['width']>=b['width']+25,(b,b1);b2=pull((.50,.01),0,-25);assert b2['width']>b1['width']+10,(b1,b2)
    b3=pull((.983,.022),250,-150);assert abs(b3['width']-352)<2,b3
    b4=pull((.983,.022),-320,195);assert abs(b4['width']-160)<2,b4;eventually(lambda:setting(q,'lensWidth',260)==160,4);assert_cam(cam,camera(q.p))
    q.settings();q.ui('Selection magnifier');q.ui('Show selection magnifier','checkbox');q.ui('Done');choose_without_lens(q,ROOT);eventually(lambda:not visible(q.p),4)
    eventually(lambda:setting(q,'lensEnabled',True) is False,6)
    q.p.reload(wait_until='domcontentloaded');w.native.await_native(q.p);q.ax=h.Ax(q.p)
    assert setting(q,'lensEnabled',True) is False, 'The disabled magnifier setting did not survive the real reload'
    assert setting(q,'lensOpacity',92)==64 and setting(q,'lensMaxWidth',420)==352 and setting(q,'lensWidth',260)==160
    verified=observe_reopened_disabled_lens(q,ROOT)
    q.settings();q.ui('Selection magnifier');q.ui('Show selection magnifier','checkbox');q.set_text('Magnifier width (px)',260,'spinbutton');q.set_text('Magnifier maximum width (px)',420,'spinbutton');q.set_text('Magnifier opacity (%)',92,'spinbutton');q.ui('Done')
    return {'sidebarOpen':before,'sidebarClosed':closed,'actualAlpha':alpha,'sideWidths':[b1['width'],b2['width']],'clamps':[b3['width'],b4['width']],'disabledAndDimensionsSurviveReload':True,'verifiedNativePickAfterResume':verified}

# Resume may expose persisted tab names and upstream native elements before
# the installed workspace completes a recovery/replace and lifts #root.inert.
# Prove the intended shape is painted under an interactive hit *before* input.
NATIVE_RESUME_WITNESS="""([id,color])=>{
  const api="""+N+""", a=api.getAppState(), root=document.querySelector('.excalidraw'),
    e=api.getSceneElements().find(e=>e.id===id&&!e.isDeleted),
    canvas=root?.querySelector('canvas.excalidraw__canvas.static');
  const interactive=root?.querySelector('canvas.excalidraw__canvas.interactive');
  if(!e||!canvas||!interactive)return {ready:false,hasShape:!!e,hasPaint:!!canvas,hasInteractive:!!interactive};
  // Known synthetic unrotated gold rectangle; stay outside the native label.
  const z=a.zoom.value, x=a.offsetLeft+(e.x+a.scrollX+Math.min(12,e.width*.14))*z,
    y=a.offsetTop+(e.y+a.scrollY+Math.min(13,e.height*.14))*z;
  const hit=document.elementFromPoint(x,y),b=canvas.getBoundingClientRect(), ib=interactive.getBoundingClientRect();
  const trace={xy:[x,y],bounds:[ib.x,ib.y,ib.width,ib.height],target:hit&&[hit.tagName,String(hit.className).slice(0,155)],
     nativeTarget:hit===interactive,inert:!!root.closest('[inert]'),activeDoc:document.hasFocus(),
     loading:!!a.isLoading,readonly:!!a.viewModeEnabled,dialog:!!a.openDialog,
     selected:Object.keys(a.selectedElementIds||{}).filter(k=>a.selectedElementIds[k]), paint:[], shape:[e.x,e.y,e.width,e.height,e.angle]};
  if(b.width&&b.height&&(x>b.left+3&&x<b.right-3&&y>b.top+3&&y<b.bottom-3)){
    try{const c=canvas.getContext('2d'),vx=(x-b.left)*canvas.width/b.width,vy=(y-b.top)*canvas.height/b.height;
      trace.paint=[[0,0],[-2,0],[2,0],[0,-2],[0,2]].map(([u,v])=>Array.from(c.getImageData(Math.floor(vx+u),Math.floor(vy+v),1,1).data));
    }catch(error){trace.paintError=error.name;}
  }
  trace.ready=trace.nativeTarget&&!trace.inert&&trace.activeDoc&&!trace.loading&&!trace.readonly&&!trace.dialog&&
    trace.selected.length===0&&a.activeTool.type==='selection'&&trace.paint.length===5&&
    trace.paint.every(p=>p[3]>=240&&p.slice(0,3).every((n,i)=>Math.abs(n-color[i])<28));
  return trace;
}"""

def observe_reopened_disabled_lens(q,id):
    p=q.p;probe=q.report.setdefault('lensReloadSelection',{});last=None
    get=lambda a,k:next((v.get('value',{}).get('value') for v in a.get('properties',[]) if v.get('name')==k),None)
    def ready():
        nonlocal last
        # One AX snapshot avoids treating an already visible but not yet
        # selected tab, or a mounted native renderer, as a resumed workspace.
        rows={(a.get('role',{}).get('value'),a.get('name',{}).get('value')):a for a in q.ax.nodes()}
        tab=rows.get(('tab','Plan'),{});tabs=rows.get(('tablist','Open whiteboards'),{})
        native=p.evaluate(NATIVE_RESUME_WITNESS,[id,color(ROOT_FILL)])
        pending={'planSelected':get(tab,'selected') in (True,'true'),'tablistMounted':bool(tabs),
                 'navigationBusy':get(tabs,'busy') in (True,'true'),'savedLocallyReported':('button','Save status: Saved locally') in rows,**native}
        probe['lastPreflight']=pending
        if not (pending['planSelected'] and pending['tablistMounted'] and not pending['navigationBusy'] and pending['savedLocallyReported'] and pending['ready']):
            last=None;return None
        signature=(native['xy'],native['bounds'],native['shape'])
        stable=last==signature;last=signature
        return pending if stable else None
    try:witness=eventually(ready,9)
    except AssertionError as ex:raise AssertionError('No stable painted native click target after workspace reload: '+str(probe.get('lastPreflight'))) from ex
    p.evaluate("""()=>{
      const canvas=document.querySelector('.excalidraw canvas.excalidraw__canvas.interactive'),events=[];
      const watch=e=>{if(e.isTrusted && events.length<8)events.push({kind:e.type,native:e.composedPath()[0]===canvas,xy:[e.clientX,e.clientY]});};
      const names=['pointerdown','pointerup','click'];
      names.forEach(n=>window.addEventListener(n,watch,{capture:true,passive:true}));
      window.__qaLensResumePick=()=>{names.forEach(n=>window.removeEventListener(n,watch,true));delete window.__qaLensResumePick;return events;};
    }""")
    # Single physical-path click, never retry a consumed or misdirected one.
    p.mouse.click(*witness['xy']);events=p.evaluate('()=>window.__qaLensResumePick()');probe['actualTrustedInput']=events
    assert all(any(e['kind']==name and e['native'] and max(abs(x-y) for x,y in zip(e['xy'],witness['xy']))<1 for e in events)
               for name in ('pointerdown','pointerup')),('Measured click did not reach actual native canvas',witness,events)
    try:eventually(lambda:app_state(p)['sel']==[id],4)
    except AssertionError as ex:raise AssertionError('A proven trusted native canvas click failed to select the painted item after completed resume: '+str(events)) from ex
    display=p.evaluate("""selector=>new Promise(resolve=>{
      const start=performance.now();let visibleFrames=0,totalFrames=0;
      function frame(n){totalFrames++;const el=document.querySelector(selector);
        if(el&&el.getClientRects().length){const style=getComputedStyle(el);if(style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0)visibleFrames++;}
        if(n-start<420)requestAnimationFrame(frame);else resolve({visibleFrames,totalFrames});}
      requestAnimationFrame(frame);
    })""",LENS)
    probe['paintAfterSelection']=display
    assert display['visibleFrames']==0 and not visible(p) and app_state(p)['sel']==[id],probe
    pix_snapshot(q,'lens-disabled-after-native-reopen')
    return probe

def choose_without_lens(q,id):
    e=elements(q.p)[id];q.p.mouse.click(*world(q.p,*selection_point(e)));eventually(lambda:app_state(q.p)['sel']==[id],4)

def textbox(q,f=None):return (f or q.p).locator(EDIT)
def utf16(s):return len(s.encode('utf-16-le'))//2
def insert_at(text,index,extra):
    s=text.encode('utf-16-le');return (s[:2*index]+extra.encode('utf-16-le')+s[2*index:]).decode('utf-16-le')
def offset(area):return area.evaluate('n=>n.selectionStart')
def identity(q,area):area.evaluate('e=>window.__qaNativeTextArea=e');assert q.p.locator(EDIT).count()==1

def start_text(q,id,words=None):
    choose(q,id);q.key('Enter');area=textbox(q);area.wait_for(timeout=5500);identity(q,area)
    if words is not None:q.key('Mod+a');q.p.keyboard.insert_text(words)
    q.p.wait_for_timeout(180);q.paint();assert area.evaluate('n=>document.activeElement===n');return area

def end_text(q,id,expected):
    q.key('Mod+Enter');textbox(q).wait_for(state='detached',timeout=5500)
    def find(es):return next((e for e in es if not e.get('isDeleted') and (e.get('containerId')==id or e['id']==id and e['type']=='text') and e.get('originalText')==expected),None)
    assert eventually(lambda:find(elements(q.p).values()),7) and eventually(lambda:find(q.disk()['elements']),15)

def current_native_point(q,area,which):
    # Compare trusted canonical mouse clicks. Pick a point whose caret offset
    # is stable under ±2 px so bitmap antialiasing does not decide the oracle.
    r=area.bounding_box();v=area.input_value();encoded=v.encode('utf-16-le');seen=[];best=None
    for yf in (.38,.58,.73,.23,.82):
        for xf in (.47,.62,.31,.71,.22,.81,.39,.15,.52,.90,.12,.28,.57,.66):
            x=r['x']+xf*r['width'];y=r['y']+yf*r['height']
            if not q.p.evaluate('([x,y])=>document.elementFromPoint(x,y)===window.__qaNativeTextArea',[x,y]):continue
            local=[]
            for dx in [0,-2,2]:q.p.mouse.click(x+dx,y);local.append(offset(area))
            if len(set(local))!=1 or not 0<local[0]<utf16(v):continue
            n=local[0];seen.append(n)
            if which is None or n in which:return [x,y,n]
            if best is None:best=[x,y,n]
    raise AssertionError('No stable native click in requested character range: '+str({'wanted':list(which) if which else None,'seen':sorted(set(seen)),'bounds':r,'text':v[:90]}))

def native_envelope(q,id):
    e=elements(q.p)[id];cx,cy=center(e);a=e['angle'];hw=e['width']/2;hh=e['height']/2
    dx=hw*abs(math.cos(a))+hh*abs(math.sin(a));dy=hw*abs(math.sin(a))+hh*abs(math.cos(a));l,t=world(q.p,cx-dx,cy-dy);r,b=world(q.p,cx+dx,cy+dy);return l,t,r,b

def mapped_click(q,area,id,col,point):
    m,im,lb=wait_color(q,id,col);l,t,r,b=native_envelope(q,id);x,y,ref=point
    # Use only reproduced fill pixels plus the observed native shape envelope.
    # Never use the product's projection, mirror hit-test, or caret mapping.
    lx=lb['x']+(m[0]+(x-l)/(r-l)*(m[2]-m[0]))*lb['width']/im.width
    ly=lb['y']+(m[1]+(y-t)/(b-t)*(m[3]-m[1]))*lb['height']/im.height
    q.key('Home');q.key('Home');initial=offset(area)
    if initial==ref:q.key('End');initial=offset(area)
    # Original native object must stay active. Do not use locator.press/focus
    # after clicking the preview; doing so would hide a broken focus handoff.
    q.p.mouse.click(lx,ly);q.paint();assert q.p.locator(EDIT).count()==1
    assert area.evaluate('n=>document.activeElement===n&&window.__qaNativeTextArea===n')
    actual=offset(area);assert actual==ref,{'nativeClick':point,'lensClick':[lx,ly],'Xbefore':initial,'actualUTF16':actual,'inkBounds':m,'nativeEnvelope':[l,t,r,b]}
    return [lx,ly]

def blink(q,id):
    # Initial caret appearance prevents Playwright's normal screenshot caret hiding.
    q.p.mouse.move(1255,115);frames=[];times=[]
    for i in range(11):
        im,b=box_image(q);frames.append(im);times.append(time.monotonic());q.p.wait_for_timeout(125)
    deltas=[];first=frames[0]
    for i,im in enumerate(frames[1:],1):
        diff=ImageChops.difference(first,im).convert('L').point(lambda p:255 if p>24 else 0);box=diff.getbbox()
        if box:deltas.append([i,box,diff.histogram()[255]])
    candidate=next((v for v in deltas if 0<v[1][2]-v[1][0]<8 and 5<=v[1][3]-v[1][1]<100 and v[2]<600),None)
    assert candidate,{'pulseWindowSeconds':times[-1]-times[0],'differences':deltas}
    first.save(q.out/'native-lens-caret-phase-a.png');frames[candidate[0]].save(q.out/'native-lens-caret-phase-b.png');return {'changedBox':candidate[1],'changedPixels':candidate[2],'sampleTimeSec':round(times[-1]-times[0],2)}

@h.register('lens-native-midword-and-flashing-caret')
def caret(q):
    camera_setup(q);q.p.emulate_media(reduced_motion='no-preference');unrelated=read_disk(q,'Scratch.excalidraw');words='Harbor notes. The river reaches the sea.\nA new leaf opens here.'
    area=start_text(q,ROOT,words);before=geom(q.p);cam=camera(q.p);target=current_native_point(q,area,None);lp=mapped_click(q,area,ROOT,ROOT_FILL,target)
    # Regression from a real installed crop: upstream canvas z-index painted
    # the opaque shape on top of its live DOM text. DOM presence or a valid
    # caret offset alone cannot tell whether a person can actually read it.
    m,image,_=wait_color(q,ROOT,ROOT_FILL);interior=image.crop((m[0]+5,m[1]+5,m[2]-5,m[3]-5))
    glyphs=ink_bounds(interior,TEXT_COLOR,70)
    assert glyphs and glyphs[-1]>=40,{'opaqueFillBounds':m,'visibleLiveGlyphs':glyphs}
    second=current_native_point(q,area,set(range(1,utf16(words)))-{target[2]});lp2=mapped_click(q,area,ROOT,ROOT_FILL,second)
    # Both hit locations have already been checked independently against native
    # textarea clicks. Use only preview clicks to test a ranged selection.
    q.p.mouse.click(*lp);q.p.keyboard.down('Shift')
    try:q.p.mouse.click(*lp2)
    finally:q.p.keyboard.up('Shift')
    selected=area.evaluate('e=>[e.selectionStart,e.selectionEnd,e.selectionDirection]');assert selected[:2]==sorted([target[2],second[2]]) and selected[2]==('forward' if target[2]<second[2] else 'backward'),selected
    q.p.mouse.click(*lp);q.paint();assert offset(area)==target[2] and area.evaluate('e=>e.selectionStart===e.selectionEnd&&document.activeElement===e&&window.__qaNativeTextArea===e')
    assert_cam(cam,camera(q.p));pulse=blink(q,ROOT);assert same_box(before,geom(q.p));marker='§Q';q.p.keyboard.insert_text(marker);q.paint();expected=insert_at(words,target[2],marker)
    assert area.input_value()==expected and offset(area)==target[2]+utf16(marker)
    eventually(lambda:marker in lens(q.p).inner_text() or lens(q.p).evaluate('(n,s)=>n.textContent.includes(s)',marker),4)
    assert q.p.locator(LENS+' textarea,'+LENS+' [contenteditable="true"]').count()==0
    pix_snapshot(q,'lens-caret-live');end_text(q,ROOT,expected);assert read_disk(q,'Scratch.excalidraw')==unrelated
    return {'opaqueFillLiveGlyphPixels':glyphs[-1],'nativeReferenceUTF16':target[2],'nativeClickXY':target[:2],'magnifierClickXY':lp,'secondNativeUTF16':second[2],'secondMagnifierClickXY':lp2,'actualShiftClickSelection':selected,'inserted':marker,'sameTextarea':True,'bitmapBlink':pulse,'fixedBox':before,'savedExactText':True,'otherFileUnchanged':True}

@h.register('lens-wrapped-rotated-bidi-emoji-ime')
def unicode(q):
    camera_setup(q);words='Delta אבגדה 42 🙂\nFlow around this bend past the moss.';area=start_text(q,RTL,words);cam=camera(q.p)
    first=utf16(words.partition('אבגדה')[0]);target=current_native_point(q,area,set(range(first,first+6)));p=mapped_click(q,area,RTL,ROT_FILL,target)
    assert_cam(cam,camera(q.p));composed='泉'
    record='''e=>{window.__qaIME=[];for(const t of ["compositionstart","compositionupdate","compositionend","beforeinput","input"])e.addEventListener(t,v=>{if(v.isTrusted)window.__qaIME.push([v.type,v.data,v.inputType||null])},true)}'''
    # Compare the actual composition lifecycle to a plain native textarea in
    # this Chrome revision, rather than assuming a particular end-event timing.
    control=q.p.context.new_page()
    try:
        control.set_content('<textarea autofocus></textarea>');control.bring_to_front();ctrl=control.locator('textarea');ctrl.click();ctrl.evaluate(record)
        diag=control.context.new_cdp_session(control)
        try:
            diag.send('Input.imeSetComposition',{'text':'水','selectionStart':1,'selectionEnd':1});assert ctrl.input_value()=='水'
            diag.send('Input.insertText',{'text':composed});eventually(lambda:ctrl.input_value()==composed,3)
            control.wait_for_timeout(300);reference=control.evaluate('window.__qaIME')
        finally:diag.detach()
    finally:control.close();q.p.bring_to_front()
    # Some native text engines finish pending composition when backgrounded.
    # Restore focus by a real preview click at the known offset, not by setting
    # the textarea value or manually fabricating DOM composition events.
    q.p.mouse.click(*p);q.paint();assert offset(area)==target[2] and area.evaluate('e=>document.activeElement===e')
    area.evaluate(record);c=q.p.context.new_cdp_session(q.p)
    try:
        c.send('Input.imeSetComposition',{'text':'水','selectionStart':1,'selectionEnd':1});q.paint();assert '水' in area.input_value()
        eventually(lambda:lens(q.p).evaluate("n=>n.textContent.includes('水')"),5)
        expected=insert_at(words,target[2],composed)
        c.send('Input.insertText',{'text':composed});eventually(lambda:area.input_value()==expected,3)
        q.p.wait_for_timeout(300);events=q.p.evaluate('window.__qaIME')
        def kinds(es):return {e[0] for e in es}
        assert {'compositionstart','compositionupdate','input'}<=kinds(reference) and kinds(reference)<=kinds(events),(reference,events)
        assert any(e[0]=='compositionupdate' and e[1]=='水' for e in events),events
        assert any(e[0]=='input' and e[1]==composed for e in events),events
        eventually(lambda:lens(q.p).evaluate("n=>n.textContent.includes('泉')"),5)
    finally:c.detach()
    assert area.input_value()==expected,(expected,area.input_value());assert '🙂' in expected;end_text(q,RTL,expected)
    return {'unicode':True,'rotatedDegrees':round(.23*180/math.pi,1),'bidiUTF16':target[2],'nativeClickXY':target[:2],'magnifierClickXY':p,'IME':'Chromium CDP vs equally driven plain textarea; not a physical platform IME','nativeControl':reference,'events':events,'emojiAndWrappedTextSaved':True}

def range_point(q,needle,idx,f=None):
    f=f or q.p
    xy=f.evaluate('''([selector,needle,idx])=>{const surface=document.querySelector(selector),hits=Array.from(surface.querySelectorAll('.exr-magnifier-text'));for(const h of hits){const walk=document.createTreeWalker(h,NodeFilter.SHOW_TEXT);let n;while(n=walk.nextNode()){const at=n.textContent.indexOf(needle);if(at<0)continue;const r=document.createRange();r.setStart(n,at+idx);r.setEnd(n,at+idx+1);const b=r.getBoundingClientRect();if(b.width&&b.height)return [b.left+b.width*.2,b.top+b.height*.52]}}return null}''',[LENS,needle,idx])
    if xy and f is not q.p:
        b=f.frame_element().bounding_box();xy=[xy[0]+b['x'],xy[1]+b['y']]
    return xy

def idle_activate(q,f,id,phrase,index,marker,path):
    # The preview starts idle. Never call Enter, focus(), send a product
    # command, open an editor manually, or adjust a native selection range.
    assert textbox(q,f).count()==0
    src=next(v for v in elements(f).values() if v.get('containerId')==id and v['type']=='text');original=src['originalText'];target=utf16(original.partition(phrase)[0])+index
    xy=eventually(lambda:range_point(q,phrase,index,f),5);q.p.mouse.click(*xy);a=textbox(q,f);a.wait_for(timeout=5300);q.paint()
    assert a.count()==1 and a.evaluate('e=>document.activeElement===e && e.selectionStart===e.selectionEnd') and offset(a)==target,{'nativeOffset':offset(a),'expected':target,'point':xy}
    assert f.locator(LENS+' textarea,'+LENS+' [contenteditable="true"]').count()==0
    q.p.keyboard.insert_text(marker);expected=insert_at(original,target,marker);assert a.input_value()==expected
    q.key('Mod+Enter');a.wait_for(state='detached',timeout=5500)
    eventually(lambda:any(e.get('containerId')==id and e.get('originalText')==expected for e in q.disk(path)['elements'] if not e.get('isDeleted')),15)
    assert sum(e.get('containerId')==id and e['type']=='text' for e in elements(f).values())==1
    return {'id':id,'clickedXY':xy,'nativeUTF16':target,'savedMarker':marker,'existingNativeLabelId':src['id']}

@h.register('lens-idle-click-starts-native-edit')
def idle(q):
    camera_setup(q);choose(q,ROOT);before=read_disk(q,'Scratch.excalidraw');src=next(e for e in elements(q.p).values() if e.get('containerId')==ROOT and e['type']=='text');phrase=next((w for w in src['originalText'].split() if len(w)>3),None);assert phrase
    row=idle_activate(q,q.p,ROOT,phrase,2,'Ω',w.BOARD);assert read_disk(q,'Scratch.excalidraw')==before;return row

@h.register('lens-standalone-and-arrow-labels')
def standalone(q):
    camera_setup(q);results={}
    for id,words in [(EDGE,'abcdef arrow'),(TEXT,'abcdef free text')]:
        area=start_text(q,id,words);xy=eventually(lambda:range_point(q,'abcdef',3),5)
        q.key('End');q.p.mouse.click(*xy);q.paint();assert textbox(q).count()==1 and area.evaluate('n=>n===window.__qaNativeTextArea&&document.activeElement===n')
        assert offset(area)==3,{'id':id,'paintedDigit':3,'reported':offset(area),'clicked':xy}
        q.p.keyboard.insert_text('§');expected=insert_at(words,3,'§');assert area.input_value()==expected;end_text(q,id,expected);results[id]=3
    return {'savedUTF16InsertionOffsets':results,'oneNativeInput':True}

def recentre(f,id):
    e=elements(f)[id];x,y=center(e);f.evaluate('([x,y])=>{const a='+N+',s=a.getAppState();a.updateScene({appState:{zoom:{value:.8},scrollX:s.width/1.6-x,scrollY:s.height/1.6-y},captureUpdate:"NEVER"})}',[x,y]);f.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')

@h.register('lens-active-split-no-cross-board-content')
def split(q):
    camera_setup(q);choose(q,ROOT);wait_color(q,ROOT,ROOT_FILL);original_left=read_disk(q,w.BOARD);original_right=read_disk(q,'Scratch.excalidraw')
    q.ax.click('Scratch','tab',button='right');q.ui('Open in other pane','menuitem')
    ext=h.urlsplit(q.store.url);expected=f'{ext.scheme}://{ext.netloc}/editor-pane.html'
    def real_split():
        q.p.wait_for_timeout(25)  # pump Playwright's sync OOPIF events
        return next((f for f in q.p.frames if f.parent_frame is q.p.main_frame and f.url==expected and not f.is_detached()),None)
    f=eventually(real_split,20);w.native.await_native(f);eventually(lambda:SECOND in elements(f),8)
    recentre(q.p,ROOT);recentre(f,SECOND);left=camera(q.p);right=camera(f);choose(q,SECOND,f);eventually(lambda:not visible(q.p),5)
    b=geom(f);fb=f.frame_element().bounding_box();assert b['x']>=fb['x'] and b['x']+b['width']<=fb['x']+fb['width']+1
    dock_geometry(f,b)
    def pink():
        im,bb=box_image(q,f);pink=ink_bounds(im,'#e5acd2');return pink and not ink_bounds(im,ROOT_FILL)
    assert eventually(pink,7);pix_snapshot(q,'lens-active-right-pane');choose(q,ROOT);eventually(lambda:not visible(f),6);wait_color(q,ROOT,ROOT_FILL)
    assert_cam(left,camera(q.p));assert_cam(right,camera(f));assert read_disk(q,w.BOARD)==original_left and read_disk(q,'Scratch.excalidraw')==original_right
    choose(q,SECOND,f);eventually(lambda:not visible(q.p),5);edited=idle_activate(q,f,SECOND,'Second',3,'§','Scratch.excalidraw');assert read_disk(q,w.BOARD)==original_left and textbox(q).count()==0;assert_cam(left,camera(q.p));assert_cam(right,camera(f))
    q.ui('Split view');return {'activePanes':['right','left'],'rightLens':b,'rightFrame':fb,'noCrossPanePigment':True,'bothFilesUnchangedBySelection':True,'rightPaneEdit':edited,'leftFileUnchangedAfterRightEdit':True,'bothCamerasUnchanged':True}

def url_path(s):return h.urlsplit(s).path

if __name__=='__main__':sys.exit(h.main())
