#!/usr/bin/env python3
import argparse, importlib.util, json, math, mimetypes, os, sys, subprocess, pathlib
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright
# Component evidence only: real pinned native editor and keys, with
# offline fixture transport for the layout command. No extension install test.
TEST=pathlib.Path(__file__).resolve().parent
p=argparse.ArgumentParser()
p.add_argument('--extension',type=pathlib.Path,required=True)
p.add_argument('--out',type=pathlib.Path,required=True)
p.add_argument('--qa',type=pathlib.Path,default=TEST/'acceptance')
p.add_argument('--fixtures',type=pathlib.Path,default=TEST/'organize-editor-browser.py')
p.add_argument('--browser',default=os.environ.get('CHROMIUM_PATH'))
args=p.parse_args()
sys.path.insert(0,str(args.qa.resolve()))
def load(name,fn):
    sp=importlib.util.spec_from_file_location(name,fn); m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);return m
q=load('fqa',args.qa/'fit-upgrade.py')
O=load('orgqa',args.fixtures)
e=args.extension.resolve();out=args.out.resolve();out.mkdir(parents=True,exist_ok=True)
active='https://excalidraw.com/';realm='https://local-editor.test/'
def checknear(a,b,tol=.028):assert abs(a-b)<tol,(a,b)
def world(x):return [(x['x']+p[0],x['y']+p[1]) for p in x['points']]
def anchored(els,edge,field):
    binding=edge[field];node=els[binding['elementId']];fx,fy=binding['fixedPoint']
    return (node['x']+node['width']*fx,node['y']+node['height']*fy)

with sync_playwright() as p:
    b=p.chromium.launch(headless=True,**({'executable_path':args.browser} if args.browser else {}),args=['--disable-dev-shm-usage']); c=b.new_context(viewport={'width':1450,'height':850});tab=c.new_page()
    def serve(rt):
        u=rt.request.url
        if u==active or u==active+'test':return rt.fulfill(status=200,content_type='text/html',body='<style>body{margin:0}iframe{width:100vw;height:100vh;border:0}</style><iframe src="'+realm+'editor-pane.html"></iframe>')
        if u.startswith(realm):
            f=(e/unquote(urlsplit(u).path).lstrip('/')).resolve()
            if f.is_relative_to(e) and f.is_file():return rt.fulfill(body=f.read_bytes(),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
        return rt.abort()
    c.route('**/*',serve)
    tab.goto(active);tab.wait_for_timeout(400);frame=next(f for f in tab.frames if f.url.startswith(realm))
    tab.evaluate('''origin=>{const c=new MessageChannel(),pending=new Map();let i=0;
        window.ask=(op,value)=>new Promise((ok,no)=>{const id=++i;pending.set(id,[ok,no]);c.port1.postMessage({id,op,value});});
        c.port1.onmessage=({data:m})=>{if(!m.id)return;const set=pending.get(m.id);pending.delete(m.id);m.ok?set[0](m.result):set[1](Error(m.error));};
        document.querySelector('iframe').contentWindow.postMessage({kind:'excalidraw-revamped:secondary-v1'},origin,[c.port2]);}''',realm.rstrip('/'))
    assert tab.evaluate("ask('ready')")['available'];q.await_native(frame)
    def ask(op,val=None):return tab.evaluate('([o,v])=>ask(o,v)',[op,val])
    def native():return q.F.index(q.native_elements(frame))
    def notice():return frame.locator('#notice').inner_text() if frame.locator('#notice').count() else ''
    def select(ids):q.select_native(frame,ids)
    def press(key):tab.keyboard.press(key);tab.wait_for_timeout(450)
    def layout(scene,m='layoutMindmap'):
        return json.loads(subprocess.check_output(['node','-e','const f=require(process.argv[1]);process.stdout.write(JSON.stringify(f[process.argv[2]](JSON.parse(require("fs").readFileSync(0,"utf8")))))',str(e/'organize-layout.js'),m],input=json.dumps(scene),text=True))
    def org(m='layoutMindmap'):
        r=ask('command',{'type':'prepareOrganize','ids':[]})
        l=layout(r['graph'],m)
        print(m,l['ok'],l.get('reason'),[(a['id'],len(a['points'])) for a in l.get('routes',[])],flush=True);assert l['ok'],l
        return ask('command',{'type':'commitOrganize','token':r['token'],'layout':l})
    src=O.drawing(); ask('load',src);tab.wait_for_timeout(450);r=org();tab.wait_for_timeout(350);old=native()
    degree={k:sum(k in (a.get('startBinding',{}).get('elementId'),a.get('endBinding',{}).get('elementId')) for a in old.values() if a['type']=='arrow' and len(a['points'])>=3) for k in old if k.startswith('node')}
    if not any(degree.values()):
        # Force a genuinely non-straight, native routed arrow using pinned centers
        # and an unrelated obstacle. Not a hand-tagged arrow: the real app's
        # prepare, pinned-layout worker entry, commit, and ink verifier produce it.
        src=O.drawing()
        for elem in src['elements']:
            if elem['id'] not in ['node0','node1','lbl0','lbl1','arrow0']:continue
            if elem['id']=='node0':elem.update(x=40,y=125,width=360,height=190,boundElements=[{'type':'text','id':'lbl0'},{'type':'arrow','id':'arrow0'}])
            if elem['id']=='node1':elem.update(x=930,y=195,width=360,height=190,boundElements=[{'type':'text','id':'lbl1'},{'type':'arrow','id':'arrow0'}])
        src['elements']=[x for x in src['elements'] if x['id'] in ['node0','node1','lbl0','lbl1','arrow0']]
        wall={**src['elements'][1],'id':'wall','x':570,'y':110,'width':140,'height':190,'locked':True,'roundness':None,'boundElements':[], 'strokeWidth':2,'index':'aZ'}
        src['elements'].append(wall);ask('load',src);tab.wait_for_timeout(450);r=org('routeFixedMindmap'); tab.wait_for_timeout(350);old=native();degree={'node0':1}
    hub=max(degree,key=degree.get);label='lbl'+hub[4:]
    connected=[x for x in old.values() if x['type']=='arrow' and hub in [x['startBinding']['elementId'],x['endBinding']['elementId']]];bent=[x for x in connected if len(x['points'])>=3]
    assert bent and all(x['customData']['revampedMindMapRouteV1'].startswith('r1:') for x in bent)
    select([hub]);q.show_shapes(frame,None);tab.wait_for_timeout(200);select([hub]);tab.screenshot(path=str(out/'organized-before.png'))
    (out/'organized-scene.json').write_text(json.dumps(old))
    press('Alt+e');cur=native();print('resize',hub,notice(),flush=True)
    checknear(cur[label]['fontSize'],old[label]['fontSize']*1.25)
    checknear(cur[hub]['width'],old[hub]['width']*1.25);checknear(cur[hub]['height'],old[hub]['height']*1.25)
    repaired={}
    for a in connected:
        dest=cur[a['id']];checknear(len(a['points']),len(dest['points']))
        for i,(u,v) in enumerate(zip(world(a)[1:-1],world(dest)[1:-1]),1):
            if math.dist(u,v)<.025:continue
            field='startBinding' if i==1 and a['startBinding']['elementId']==hub else 'endBinding' if i==len(a['points'])-2 and a['endBinding']['elementId']==hub else None
            assert field,('a deep waypoint moved',a['id'],i,u,v)
            p0=anchored(old,a,field);p1=anchored(cur,dest,field)
            assert math.dist((v[0]-u[0],v[1]-u[1]),(p1[0]-p0[0],p1[1]-p0[1]))<.025
            repaired.setdefault(a['id'],set()).add(i)
        assert a['startBinding']==dest['startBinding'] and a['endBinding']==dest['endBinding']
        for idx,field in [(0,'startBinding'),(-1,'endBinding')]:
            p=world(a)[idx];qpt=world(dest)[idx]
            checknear(math.dist(p,anchored(old,a,field)),math.dist(qpt,anchored(cur,dest,field)))
            if dest[field]['elementId']!=hub:assert math.dist(p,qpt)<.025
    tab.screenshot(path=str(out/'organized-scale.png'))
    press('Control+z');undo=native();checknear(undo[hub]['width'],old[hub]['width']);checknear(undo[label]['fontSize'],old[label]['fontSize'])
    assert undo[bent[0]['id']]['customData']==bent[0]['customData']
    press('Control+Shift+z');redo=native();checknear(redo[label]['fontSize'],cur[label]['fontSize']);assert redo[bent[0]['id']]['customData']==cur[bent[0]['id']]['customData']
    for before,derived in [(old,undo),(cur,redo)]:
        for route in connected:
            arid=route['id'];v0,v1=before[arid],derived[arid]
            assert len(v0['points'])==len(v1['points'])
            for x,y in zip(world(v0),world(v1)):assert math.dist(x,y)<.025,(arid,x,y)
            for field in ['startBinding','endBinding','strokeWidth','strokeStyle','roundness','startArrowhead','endArrowhead','roughness','customData']:
                assert v0.get(field)==v1.get(field),(arid,field)
    assert frame.evaluate("es=>es.every(e=>RevEditorOrganize.isManagedRoute(e))",[redo[a['id']] for a in connected])
    select([hub]);press('Alt+c');restored=native();print('shrink',notice(),ask('view'),flush=True)
    checknear(restored[hub]['width'],old[hub]['width']);checknear(restored[label]['fontSize'],old[label]['fontSize'])
    for a in connected:
        for idx,(u,v) in enumerate(zip(world(a),world(restored[a['id']]))):
            if idx in repaired.get(a['id'],set()) or repaired.get(a['id']) and idx in (0,len(a['points'])-1):continue
            assert math.dist(u,v)<.025,(a['id'],idx,u,v)
    before_hull=native();select([hub]);press('Alt+]');larger_hull=native()
    checknear(larger_hull[hub]['width'],before_hull[hub]['width']+20)
    checknear(larger_hull[label]['fontSize'],before_hull[label]['fontSize'])
    press('Control+z');checknear(native()[hub]['width'],before_hull[hub]['width'])
    clean=ask('scene');(out/'wire-roundtrip.excalidraw').write_text(json.dumps(clean))
    ask('load',json.loads((out/'wire-roundtrip.excalidraw').read_text()));tab.wait_for_timeout(400);select([hub]);press('Alt+e');post=native()
    checknear(post[label]['fontSize'],cur[label]['fontSize'])
    stale=ask('scene')
    a=next(x for x in stale['elements'] if x['id']==bent[0]['id']);a['points'][1][0]+=2
    ask('load',stale);tab.wait_for_timeout(350);select([hub]);before_manual=native();press('Alt+e');after_manual=native()
    # An edited bend revokes organizer ownership, not permission to resize
    # the unlocked shape. The terminal points may follow that shape only.
    checknear(after_manual[hub]['width'],before_manual[hub]['width']*1.25)
    checknear(after_manual[label]['fontSize'],before_manual[label]['fontSize']*1.25)
    manual=a['id'];prior=before_manual[manual];result=after_manual[manual]
    assert len(prior['points'])==len(result['points'])
    for idx,(u,v) in enumerate(zip(world(prior),world(result))):
        if idx==0 and prior['startBinding']['elementId']==hub:continue
        if idx==len(prior['points'])-1 and prior['endBinding']['elementId']==hub:continue
        assert math.dist(u,v)<.025,(manual,idx,u,v)
    for field in ['startBinding','endBinding','strokeWidth','strokeStyle','roundness','startArrowhead','endArrowhead','roughness','customData']:
        assert prior.get(field)==result.get(field),(manual,field)
    assert not frame.evaluate('e=>RevEditorOrganize.isManagedRoute(e)',result)
    report={'renderer':b.version,'layout':r,'actualManagedBends':len(bent),'hub':hub,'connectedArrows':len(connected),
      'deeperAbsoluteWaypointsAndEndpointGaps':True,'shortTerminalLeadsRepaired':sum(map(len,repaired.values())),'actualFontAndBothShapeAxes':True,'oneNativeUndoRedo':True,'reciprocalKey':True,
      'reopenedSavedManagedRoute':True,'oldShapeOnlyResizeAfterOrganize':True,'manualWaypointsPreservedDuringResize':True,'manualToast':notice()}
    print(json.dumps(report,indent=2));(out/'native-route.json').write_text(json.dumps(report,indent=2)+'\n')
