#!/usr/bin/env python3
"""Independent v0.8.1 user journeys on an installed release ZIP, not injected commands.

Default: offline pinned official React/Excalidraw renderer, synthetic excalidraw.com
host, actual MV3 worlds, worker, preference storage, workspace transport and OPFS.
--hosted instead loads the actual public excalidraw.com app in a disposable profile.
No user data. The test seeds synthetic drawings/preferences and observes native state;
all user-visible actions under evaluation are Playwright keyboard/pointer interactions.
"""
import argparse, base64, hashlib, importlib.util, json, os, re, subprocess, sys, tempfile, time, traceback
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from live import Ax, eventually, blank, rectangle
from canvas_input import INPUT_CANVAS

HERE=Path(__file__).resolve().parent
s=importlib.util.spec_from_file_location('v081_renderer',HERE/'v07-workflow.py')
w=importlib.util.module_from_spec(s);s.loader.exec_module(w)
N=w.native.NATIVE
DESKTOP_VIEWPORT={'width':1550,'height':940}
PROFILE='exr.keyboard.v1'
TESTS={}

def register(name):
    def install(fn): TESTS[name]=fn;return fn
    return install

def shape(i,key,x,y,kind='rectangle',w=140,h=80):
    e=rectangle(i);e.update(id=key,x=x,y=y,type=kind,width=w,height=h,backgroundColor='#d1f0ed',fillStyle='solid',strokeColor='#25499c',strokeWidth=3,roughness=0)
    return e

def arrow(owner,recipient,key='reference-edge'):
    ax,ay=owner['x']+owner['width']+6,owner['y']+owner['height']/2
    bx,by=recipient['x']-6,recipient['y']+recipient['height']/2
    e=rectangle(300);e.update(id=key,type='arrow',x=ax,y=ay,width=abs(bx-ax),height=abs(by-ay),
      points=[[0,0],[bx-ax,by-ay]],startArrowhead=None,endArrowhead='arrow',lastCommittedPoint=None,elbowed=False,
      startBinding={'elementId':owner['id'],'focus':0,'gap':6,'fixedPoint':[1,.5],'mode':'orbit'},
      endBinding={'elementId':recipient['id'],'focus':0,'gap':6,'fixedPoint':[0,.5],'mode':'orbit'})
    for v in (owner,recipient):v['boundElements']=[*(v.get('boundElements') or []),{'type':'arrow','id':key}]
    return e

def board(text=False,edge=False,kind='rectangle'):
    root=shape(1,'map-root',430,300,kind,168,92);peer=shape(2,'manual-peer',840,525,'diamond',128,78)
    out=[root,peer];root['customData']={'qaKeep':'blueprint'}
    if text:
        t=rectangle(20); t.update(id='root-label',type='text',x=452,y=330,width=124,height=31,text='Café λ',originalText='Café λ',
          containerId=root['id'],fontSize=23,fontFamily=2,lineHeight=1.15,verticalAlign='middle',textAlign='center',autoResize=True,strokeColor='#513048')
        root['boundElements']=[{'type':'text','id':t['id']}];out.append(t)
    if edge:out.append(arrow(root,peer))
    return out

def scene(es):return {**blank(),'elements':es}

TAB_FIXTURE='QA Tab isolated'
CHAIN_RIGHT='QA Link split right'
CHAIN_RIGHT_PREFIX='second-chain-'
CHAIN_POSITIONS={'C':(466,482),'D':(344,192),'B':(963,270),'A':(680,276)}
CHAIN_PRIMARY=tuple(f'QA Link {i}' for i in range(1,6))

def chain_nodes(prefix):
    return [shape(i+88,prefix+k,*CHAIN_POSITIONS[k],'rectangle',116,66) for i,k in enumerate(('C','D','B','A'))]

# Each real pane opens a distinct linked file. A diamond-shaped graph probes
# ambiguous incoming and outgoing traversal, not just a deterministic chain.
NAV_FILES={'left':'QA Route left','right':'QA Route right'}
def nav_graph(side):
    p='route-'+side+'-'
    def n(i,k,x,y):return shape(i,p+k,x,y,'rectangle',100,60)
    a=n(300,'A',10,60);b=n(301,'B',450,60);c=n(302,'C',10,290);d=n(303,'D',450,-150)
    es=[a,b,c,d,arrow(a,b,p+'AB'),arrow(c,b,p+'CB'),arrow(a,d,p+'AD')]
    for i,e in enumerate(es):e.update(index='a'+str(i),versionNonce=701+i,seed=811+i)
    return scene(es)

def keyboard_fixtures(cases):
    files=[]
    if 'tab-fallback-and-escape-focus' in cases:
        files.append([TAB_FIXTURE,blank()])
    if 'ordered-click-chain-and-option-k' in cases:
        files.extend([stem,scene(chain_nodes(f'chain-{i}-'))] for i,stem in enumerate(CHAIN_PRIMARY,1))
        files.append([CHAIN_RIGHT,scene(chain_nodes(CHAIN_RIGHT_PREFIX))])
    if 'real-split-fast-graph-navigation' in cases:
        files.extend([name,nav_graph(side)] for side,name in NAV_FILES.items())
    return files

def seed(store):
    # First render really resumes a pre-existing drawing through workspace RPC.
    # Each later keyboard scenario opens its own linked fixture, with saved IDs
    # already matching the drawing. Replacing all IDs in a linked Plan via the
    # host API correctly triggers the user's overwrite safeguard.
    cases=getattr(globals().get('PARAM'), 'cases', ())
    if 'directed-label-and-follow' in cases:
        # Passive, early observer. Do not send/stop events or insert work
        # between rapid strokes. Only collect the tested navigation keys.
        store.context.add_init_script("""(()=>{
          if(self!==top||location.origin!=='https://excalidraw.com'||location.pathname!=='/')return;
          window.__qaDirectedRoute={trace:null};
          window.addEventListener('keydown',e=>{
            const t=window.__qaDirectedRoute.trace;
            if(!t||!e.isTrusted||!(e.code==='Tab'||e.altKey&&['KeyA','KeyF'].includes(e.code)))return;
            t.input.push({code:e.code,alt:e.altKey,shift:e.shiftKey,repeat:e.repeat,
              canvas:!!e.target?.closest?.('.excalidraw,[data-exr-editor]'),focused:document.hasFocus()});
          },{capture:true,passive:true});
          window.addEventListener('exr-keyboard-tab-route-v1',e=>{
            const t=window.__qaDirectedRoute.trace;
            if(!t||typeof e.detail!=='string'||e.detail.length>8500)return;
            let data;try{data=JSON.parse(e.detail);}catch{return;}
            if(!Array.isArray(data)||data.length!==6)return;
            const dir=data[0],token=data[4],prior=data[5];
            // Record the event without scheduling work between strokes;
            // the driver reads its final claimed state after dispatch.
            t.route.push({event:e,operation:dir,queuesHop:!!token,projected:!!prior});
          },{capture:true,passive:true});
        })()""")
    store.evaluate('''async ([path,s,fixtures])=>{
      const db=await RevWorkspaceCore.Database.open();
      try{
        const m=await RevWorkspaceCore.Manager.open(db),old=await m.read(path);
        await m.save(path,s,old.revision);
        for(const [name,drawing] of fixtures)await m.createFile(name,drawing);
      }finally{db.db.close();}
    }''',[w.BOARD,scene(board(True,True)),keyboard_fixtures(cases)])

class Session:
    def __init__(self,p,ax,disk,out,report,prefs,desktop_cdp=None):
        self.p=p;self.ax=ax;self.disk=disk;self.out=out;self.report=report;self.store=prefs
        self.desktop_cdp=desktop_cdp;self.mod='Meta' if p.evaluate("/Mac/.test(navigator.platform)") else 'Control'
    def state(self):return self.p.evaluate('()=>{const a='+N+', s=a.getAppState();return {selected:Object.keys(s.selectedElementIds).filter(i=>s.selectedElementIds[i]),zoom:s.zoom.value,x:s.scrollX,y:s.scrollY,ox:s.offsetLeft,oy:s.offsetTop,width:s.width,height:s.height,zen:s.zenModeEnabled,tool:s.activeTool.type}}')
    def els(self):return {e['id']:e for e in w.native.native_elements(self.p)}
    def key(self,ch):self.p.keyboard.press(ch.replace('Mod',self.mod))
    def arrow_first_key(self,direction):
        # Product defaults have different physical modifiers. Never emulate a
        # literal Control on macOS by treating it as the platform's Mod.
        assert direction in ('Left','Up','Down','Right')
        key=('Meta+Control+' if self.mod=='Meta' else 'Control+Alt+')+'Arrow'+direction
        self.report.setdefault('arrowFirstRendererStrokes',[]).append(key)
        self.key(key)
    def paint(self):self.p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    def shot(self,id):self.p.screenshot(path=self.out/(id+'.png'),animations='disabled')
    def prefs(self,settings=None,secondary=None,overrides=None):
        raw={'settings':{'animations':False,**(settings or {})},'overrides':overrides or {},'secondaryOverrides':secondary or {}}
        self.store.evaluate('async ([k,v])=>await chrome.storage.local.set({[k]:v})',[PROFILE,raw]);self.p.wait_for_timeout(130);self.paint()
    def close_settings(self):
        if any(n=='Done' for n in self.ax.names(['button'])):
            self.ax.click('Done','button',2);self.paint()
    def load(self,elements):
        self.close_settings();self.key('Escape');self.key('Escape');self.p.locator('.excalidraw').first.focus();self.key('v')
        self.sequence=getattr(self,'sequence',0)+1
        elements=[{**e,'version':self.sequence+2,'versionNonce':self.sequence*1000+i+7,'index':'a'+str(i)} for i,e in enumerate(elements)]
        self.p.evaluate('es=>{const a='+N+';a.updateScene({elements:es,appState:{scrollX:0,scrollY:0,zoom:{value:1},selectedElementIds:{},selectedGroupIds:{},editingGroupId:null},captureUpdate:"NEVER"})}',elements)
        eventually(lambda:set(self.els())=={e['id'] for e in elements},6);self.paint()
        self.click(320,650);self.paint()
    def saved_or_issue(self):
        options=('Review replacement','Resolve disk change','Save needs attention','Reconnect folder','Saved locally')
        seen=set(self.ax.names(['button']))
        return next((x for x in options if 'Save status: '+x in seen),None)
    def require_saved(self):
        status=eventually(self.saved_or_issue,10)
        assert status=='Saved locally',{'unexpectedSaveGate':status,'nativeIds':list(self.els())}
    def start_keyboard_fixture(self):
        self.close_settings()
        protected=[w.BOARD,'Scratch.excalidraw']
        before={path:self.disk(path) for path in protected}
        # Earlier independent in-memory cases deliberately set up whole scenes
        # on Plan. Resolve only that case's *synthetic* uncommitted replacement
        # using the real review dialog; never bypass validation or overwrite.
        status=eventually(self.saved_or_issue,10)
        if status=='Review replacement':
            self.ui('Save status: Review replacement')
            self.field('Replace this whiteboard?','dialog')
            self.ui('Open disk version')
            self.field('Save status: Saved locally','button')
        self.require_saved()
        after={path:self.disk(path) for path in protected}
        changed=[path for path in protected if after[path]!=before[path]]
        self.report.setdefault('keyboardFixturePreparation',[]).append({
            'initialStatus':status,'openedDiskVersion':status=='Review replacement','changedFiles':changed})
        assert after==before,{'protectedDiskFilesChanged':changed,'initialSaveStatus':status}
        return before,status=='Review replacement'
    def open_seeded(self,name,ids):
        # Actual workspace navigation is what associates scene IDs with this
        # file's reigning revision and resets native history/selection.
        self.ui(name,'treeitem');self.key('Enter')
        def opened():
            tab=self.ax.find(name,'tab',1)
            picked=any(p.get('name')=='selected' and p.get('value',{}).get('value') is True for p in tab.get('properties',[]))
            return picked and set(self.els())==set(ids)
        eventually(opened,12)
        self.require_saved();self.paint()
    def xy(self,x,y):v=self.state();return v['ox']+(x+v['x'])*v['zoom'],v['oy']+(y+v['y'])*v['zoom']
    def click(self,x,y):self.p.mouse.click(*self.xy(x,y))
    def pick(self,id):
        e=self.els()[id];self.click(e['x']+e['width']*.38,e['y']+e['height']*.43)
        eventually(lambda:self.state()['selected']==[id],4)
    def selected(self,id):return self.state()['selected']==[id]
    def ui(self,name,role='button'):return self.ax.click(name,role,5)
    def field(self,name,role):return self.ax.find(name,role,5)
    def set_text(self,name,value,role='textbox'):
        self.ui(name,role);self.key('Mod+a');self.p.keyboard.insert_text(str(value));self.key('Tab');self.paint()
    def read_stored(self,key):return self.store.evaluate('async k=>(await chrome.storage.local.get(k))[k]??null',key)
    def settings(self):
        self.ui('Settings');self.field('Search settings','searchbox')
    def drag(self,a,b):
        self.p.mouse.move(*self.xy(*a));self.p.mouse.down();self.p.mouse.move(*self.xy(*b),steps=9);self.p.mouse.up();self.paint()

@register('control-native-pointer-create-save')
def control(q):
    q.prefs();q.load(board());q.pick('map-root');q.key('Mod+Enter')
    e=eventually(lambda:next((e for id,e in q.els().items() if id not in ('map-root','manual-peer') and e['type']=='rectangle'),None),6)
    eventually(lambda:any(a['id']==e['id'] for a in q.disk()['elements'] if not a.get('isDeleted')),14)
    q.key('Mod+z');eventually(lambda:e['id'] not in q.els(),5);q.key('Mod+Shift+z');eventually(lambda:e['id'] in q.els(),5)
    return {'createdNode':True,'savedToOPFS':True,'oneUndoRedo':True}

@register('directed-label-and-follow')
def directed(q):
    q.prefs();q.load(board());q.pick('map-root');q.arrow_first_key('Right')
    edges=eventually(lambda:[e for e in q.els().values() if e['type']=='arrow'],5);assert len(edges)==1
    e=edges[0];id=e['id'];target=e['endBinding']['elementId'];assert e['startBinding']['elementId']=='map-root'
    eventually(lambda:q.selected(id),4)
    q.key('Enter');area=q.p.locator('textarea.excalidraw-wysiwyg');area.wait_for(timeout=4500)
    q.p.keyboard.insert_text('enables Ω');q.key('Escape');area.wait_for(state='detached',timeout=4500)
    assert eventually(lambda:any(v.get('originalText')=='enables Ω' and v.get('containerId')==id for v in q.els().values()),6)
    trace=q.report['directedFollowEvidence']=[]
    def traverse(stage,keys,expected):
        row={'stage':stage,'keys':list(keys),'expected':expected};trace.append(row)
        q.p.evaluate("()=>{window.__qaDirectedRoute.trace={input:[],route:[]};}")
        try:
            for key in keys:q.key(key)
            def observed():
                row['selected']=q.state()['selected']
                return row['selected']==[expected]
            assert eventually(observed,4),row
        finally:
            row['trustedKeyboard']=q.p.evaluate("""()=>{
                const t=window.__qaDirectedRoute.trace;window.__qaDirectedRoute.trace=null;
                return {input:t.input,route:t.route.map(({event,...r})=>({...r,claimed:event.defaultPrevented}))};
            }""")
        key_codes={'Tab':'Tab','Shift+Tab':'Tab','Alt+f':'KeyF','Alt+a':'KeyA'}
        want=[(key_codes[k],k.startswith('Alt+'),k.startswith('Shift+')) for k in keys]
        seen=[(k['code'],k['alt'],k['shift']) for k in row['trustedKeyboard']['input']
              if k['canvas'] and k['focused'] and not k['repeat']]
        assert seen==want,row
    traverse('first literal Tab immediately after label Escape',('Tab',),target)
    traverse('reverse as soon as the native child is selected',('Shift+Tab',),id)
    traverse('continue to original source',('Shift+Tab',),'map-root')
    traverse('two rapid literal outgoing hops',('Tab','Tab'),target)
    traverse('two rapid literal incoming hops',('Shift+Tab','Shift+Tab'),'map-root')
    traverse('legacy outgoing alias and literal key',('Alt+f','Tab'),target)
    traverse('legacy incoming alias and literal key',('Alt+a','Shift+Tab'),'map-root')
    traverse('select labeled connector',('Tab',),id)
    live=q.els();arrow=live[id]
    assert arrow['startBinding']['elementId']=='map-root' and arrow['endBinding']['elementId']==target
    assert any(v.get('originalText')=='enables Ω' and v.get('containerId')==id for v in live.values())
    q.shot('arrow-label-route')
    return {'followStages':trace,'savedArrowLabel':'enables Ω','linksStayedBound':True}

@register('cycle-content-bindings-and-history')
def cycle(q):
    q.prefs();q.load(board(True,True));q.pick('map-root');snap=q.els();order=[]
    for t in ('text','ellipse','diamond','rectangle'):
        q.key('Backquote');e=eventually(lambda:q.els().get('map-root') if q.els().get('map-root',{}).get('type')==t else None,4);es=q.els()
        labels=[v for v in es.values() if v.get('originalText')=='Café λ'];assert len(labels)==1 and labels[0]['fontSize']==23 and labels[0]['fontFamily']==2,(t,labels)
        assert es['reference-edge']['startBinding']['elementId']=='map-root' and es['reference-edge']['endBinding']['elementId']=='manual-peer'
        assert e['customData'].get('qaKeep')=='blueprint';order.append(t)
    restored=q.els()['map-root'];before=snap['map-root']
    for k in ['x','y','width','height','backgroundColor','strokeColor','strokeWidth','fillStyle','angle','groupIds']:
        assert restored[k]==before[k],(k,before[k],restored[k])
    q.key('Mod+z');eventually(lambda:q.els()['map-root']['type']=='diamond',4);q.key('Mod+Shift+z');eventually(lambda:q.els()['map-root']['type']=='rectangle',4)
    tight=board(True);tight[0].update(width=100,height=42);phrase='A compact box holding an unusually long label';tight[-1].update(text=phrase,originalText=phrase,fontSize=14,width=92,height=32.2,x=434,y=306,lineHeight=1.15)
    q.load(tight);q.pick('map-root');original=q.els()['map-root'];largest=[original['width'],original['height']]
    for kind in ('text','ellipse','diamond'):
        q.key('Backquote');new=eventually(lambda:q.els().get('map-root') if q.els()['map-root']['type']==kind else None,4)
        largest=[max(largest[i],new[v]) for i,v in enumerate(('width','height'))]
    initial_center_y=new['y']+new['height']/2;q.key('ArrowDown');moved=eventually(lambda:(x if (x:=q.els()['map-root'])['y']>new['y']+.5 else None),4);current_center=moved['y']+moved['height']/2
    assert current_center>initial_center_y+.5;q.key('Backquote');last=eventually(lambda:(x if (x:=q.els()['map-root'])['type']=='rectangle' else None),4)
    assert (last['width'],last['height'])==(original['width'],original['height']) and abs(last['y']+last['height']/2-current_center)<.05,last
    assert any(e.get('containerId')=='map-root' and e.get('originalText')==phrase for e in q.els().values())
    return {'order':order,'compactOriginal':[original['width'],original['height']],'largestIntermediate':largest,'compactRestored':[last['width'],last['height']],'preserved':['stable node ID','text','font family & size','both bindings','custom data','size & position','style','one-step undo/redo','compact-label original size after move']}

@register('independent-inheritance')
def inheritance(q):
    q.prefs({'defaultShapeType':'diamond','defaultWidth':206,'defaultHeight':103,'defaultFillColor':'#ffdb95','defaultStrokeWidth':1,
      'defaultFontSize':16,'defaultFontFamily':3,'branchInheritShape':False,'branchInheritSize':False,'branchInheritFill':False,
      'branchInheritStroke':True,'branchInheritStrokeWidth':False,'branchInheritFontSize':True,'branchInheritFontFamily':False})
    q.load(board(True,kind='ellipse'));q.pick('map-root');q.key('Mod+ArrowDown')
    child=eventually(lambda:next((v for k,v in q.els().items() if k not in ['map-root','root-label','manual-peer'] and v['type']=='diamond'),None),5)
    assert (child['width'],child['height'],child['backgroundColor'],child['strokeColor'],child['strokeWidth'])==(206,103,'#ffdb95','#25499c',1),child
    q.key('Enter');a=q.p.locator('textarea.excalidraw-wysiwyg');a.wait_for(timeout=4500);q.p.keyboard.insert_text('Check type');q.key('Escape');a.wait_for(state='detached',timeout=4500)
    t=eventually(lambda:next((v for v in q.els().values() if v.get('containerId')==child['id'] and v.get('originalText')=='Check type'),None),6)
    assert (t['fontSize'],t['fontFamily'])==(23,3),(t['fontSize'],t['fontFamily'])
    return {'child':'diamond','size':[206,103],'fill':'default','strokeColor':'source','strokeWidth':'default','fontSize':'source','fontFamily':'default'}

@register('generated-delete-preserves-manual-wire')
def deletion(q):
    q.prefs();q.load(board());q.pick('map-root');q.key('Mod+ArrowRight');es=eventually(lambda:q.els() if any(e['type']=='arrow' for e in q.els().values()) else None,5)
    e=next(e for e in es.values() if e['type']=='arrow');kid=e['endBinding']['elementId'];man=arrow(es['manual-peer'],es[kid],'manually-wired')
    # Synthetic setup for an unrelated incoming edge. Never invoke a deletion helper.
    q.p.evaluate('v=>'+N+'.updateScene({elements:v,captureUpdate:"IMMEDIATELY"})',[*es.values(),man]);q.paint()
    ids=set(es)|{'manually-wired'};eventually(lambda:{e['id'] for e in q.disk()['elements'] if not e.get('isDeleted')}==ids,15)
    q.ui('Scratch','tab');eventually(lambda:len(q.els())==0,6);q.ui('Plan','tab');eventually(lambda:set(q.els())==ids,8)
    q.pick(kid);q.key('Delete')
    eventually(lambda:kid not in q.els() and e['id'] not in q.els(),5);post=q.els();assert set(post)=={'map-root','manual-peer','manually-wired'}
    assert post['manually-wired']['startBinding']['elementId']=='manual-peer' and post['manually-wired'].get('endBinding') is None
    q.key('Mod+z');eventually(lambda:kid in q.els() and e['id'] in q.els(),5)
    assert q.els()['manually-wired']['endBinding']['elementId']==kid
    q.key('Mod+Shift+z');eventually(lambda:kid not in q.els() and e['id'] not in q.els(),5)
    q.key('Mod+z');eventually(lambda:kid in q.els(),5);q.pick(kid)
    trash=q.p.locator('.selected-shape-actions .buttonList > button[aria-label="Delete"]:visible,.compact-action-item > button[aria-label="Delete"]:visible').first
    trash.wait_for(timeout=5500);trash.click();eventually(lambda:e['id'] not in q.els() and kid not in q.els(),5)
    assert 'manually-wired' in q.els();q.key('Mod+z');eventually(lambda:kid in q.els() and e['id'] in q.els(),5)
    return {'verifiedOnDisk':True,'reopenedFromAnotherBoard':True,'ownedIncomingRemoved':True,'manualIncomingSurvived':True,'oneUndoRestoredBothBindings':True,'nativeInspectorDeleteAndUndo':True}

@register('crossing-marquee-in-both-directions')
def box(q):
    es=[shape(11,'wholly',530,340),shape(12,'clipped',703,340),shape(13,'outside',900,340)];results={}
    for mode,want in [('enclose',{'wholly'}),('intersect',{'wholly','clipped'})]:
        for direction,a,b in [('forward',(508,315),(744,452)),('backward',(744,452),(508,315))]:
            q.prefs({'boxSelectionMode':mode});q.load(es);q.drag(a,b);eventually(lambda:set(q.state()['selected'])==want,4);results[mode+'-'+direction]=sorted(q.state()['selected'])
    return results

def backend_value(q,backend_id,body):
    c=q.ax.c;o=c.send('DOM.resolveNode',{'backendNodeId':backend_id})['object']['objectId']
    try:return c.send('Runtime.callFunctionOn',{'objectId':o,'functionDeclaration':'function(){'+body+'}','returnByValue':True})['result'].get('value')
    finally:c.send('Runtime.releaseObject',{'objectId':o})

def node_value(q,name,role,body):
    return backend_value(q,q.field(name,role)['backendDOMNodeId'],body)

def set_cdp_viewport(cdp,size):
    width,height=size['width'],size['height']
    cdp.send('Emulation.setDeviceMetricsOverride',{'width':width,'height':height,
        'screenWidth':width,'screenHeight':height,'deviceScaleFactor':1,'mobile':False,
        'screenOrientation':{'type':'landscapePrimary' if width>height else 'portraitPrimary',
                             'angle':0 if width>height else 90}})

@contextmanager
def physical_viewport(q,receipt_key):
    if q.desktop_cdp is None:
        yield None;return
    boot=q.report['nativeBoot']
    # Fixed world coordinates in the other cases need the large CDP layout.
    # Studio and split-pane input must fit the actual Mac window. An emulated
    # point on a 1550px page can lie beyond the runner's 1016px content area.
    native=boot['nativeViewport']
    assert q.p.viewport_size is None and native['unemulated'],native
    receipt=q.report[receipt_key]={'stage':'enter','controls':[]}
    try:
        q.desktop_cdp.send('Emulation.clearDeviceMetricsOverride')
        want={'content':native['contentSize'],'visual':native['contentSize'],
              'window':native['windowSize']}
        def recovered():
            receipt['observed']=q.p.evaluate("""()=>({content:[innerWidth,innerHeight],
              visual:[visualViewport.width,visualViewport.height],window:[outerWidth,outerHeight]})""")
            return receipt['observed']==want
        eventually(recovered,5)
        receipt['stage']='ready'
        yield receipt
    finally:
        set_cdp_viewport(q.desktop_cdp,DESKTOP_VIEWPORT);q.paint()
        receipt['restoredCDPViewport']=q.p.evaluate('[innerWidth,innerHeight]')
        assert receipt['restoredCDPViewport']==[DESKTOP_VIEWPORT['width'],DESKTOP_VIEWPORT['height']],receipt

def choose(q,name,label,native=None):
    if native is None:
        values=node_value(q,name,'combobox','return [...this.options].map(v=>v.textContent)');i=values.index(label)
        node=q.field(name,'combobox');q.ax.c.send('DOM.focus',{'backendNodeId':node['backendDOMNodeId']})
        q.key('Home')
        for _ in range(i):q.key('ArrowDown')
        q.key('Tab');q.paint()
        assert node_value(q,name,'combobox','return this.selectedOptions[0].textContent')==label
        return

    backend_id=q.field(name,'combobox')['backendDOMNodeId']
    read=lambda js:backend_value(q,backend_id,js)
    row={'control':name,'requestedLabel':label}
    native['controls'].append(row)
    read("this.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});return true")
    q.paint()
    row['before']=read("""const b=this.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2,
      root=this.getRootNode(),scroller=this.closest('.studio-body')?.getBoundingClientRect(),
      preview=this.closest('.studio-section')?.querySelector('.shape-stage')?.getBoundingClientRect();
      const covers=p=>p&&p.width>0&&p.height>0&&x>=p.left&&x<p.right&&y>=p.top&&y<p.bottom;
      return {box:[b.x,b.y,b.width,b.height],center:[x,y],viewport:[innerWidth,innerHeight],
        visible:this instanceof HTMLSelectElement&&!this.disabled&&this.isConnected&&
          this.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&b.width>0&&b.height>0&&
          x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&!!covers(scroller)&&!covers(preview)&&
          root.elementFromPoint(x,y)===this&&
          (root===document||document.elementFromPoint(x,y)===root.host),
        selected:this.selectedOptions[0]?.textContent,labels:[...this.options].map(o=>o.textContent)};""")
    before=row['before'];key=label[0].lower()
    assert before and before['visible'] and before['viewport']==native['observed']['content'],row
    assert before['selected']!=label and [n for n in before['labels'] if n.lower().startswith(key)]==[label],row
    # A Mac select uses arrows to open the system popup; CDP cannot reliably
    # drive that popup. Use the browser's closed-select keyboard type-ahead.
    # Focus alone never mutates a value. Observe, but never dispatch, events.
    q.ax.c.send('DOM.focus',{'backendNodeId':backend_id})
    assert read('return document.hasFocus()&&this.getRootNode().activeElement===this'),row
    read("""const ctl=new AbortController(), keys=[],changes=[];
      this.__exrQaSelect={ctl,keys,changes};
      this.addEventListener('keydown',e=>keys.push({key:e.key,trusted:e.isTrusted}),{signal:ctl.signal});
      this.addEventListener('change',e=>changes.push({label:this.selectedOptions[0]?.textContent,
        value:this.value,trusted:e.isTrusted}),{signal:ctl.signal});
      return true;""")
    try:
        q.key(key);q.paint()
        row['after']=read("""const p=this.__exrQaSelect;return {keys:p.keys,changes:p.changes,
          selected:this.selectedOptions[0]?.textContent,value:this.value};""")
        after=row['after']
        assert after and after['selected']==label and after['keys']==[{'key':key,'trusted':True}],row
        assert after['changes']==[{'label':label,'value':after['value'],'trusted':True}],row
    finally:
        read("this.__exrQaSelect?.ctl.abort();delete this.__exrQaSelect;return true")

def eq_button(q,name,state):return any(v.get('name')=='pressed' and v['value'].get('value') in (state,str(state).lower()) for v in q.field(name,'button').get('properties',[]))

@register('settings-search-preview-real-shape')
def preview(q):
    q.prefs();q.load(board())
    with physical_viewport(q,'nativeSettingsViewport') as native:
        q.settings();q.ui('Search settings','searchbox');q.p.keyboard.insert_text('no matches for blueprint 721');q.field('No matching settings.','StaticText')
        q.key('Escape');q.ui('Search settings','searchbox');q.p.keyboard.insert_text('protect connections');q.field('Protect connections when moving shapes','checkbox');q.key('Escape')
        q.ui('Default shape')
        if native is not None:
            bounds=node_value(q,'Done','button',"""const d=this.closest('.studio').getBoundingClientRect(),
              b=this.getBoundingClientRect();return [d.left,d.top,d.right,d.bottom,b.left,b.top,b.right,b.bottom];""")
            width,height=native['observed']['content']
            native['dialogAndDoneBounds']=bounds
            assert bounds and all(0<=l<r<=width and 0<=t<b<=height
                for l,t,r,b in (bounds[:4],bounds[4:])),native
        choose(q,'Shape type','Diamond',native);q.set_text('Width (px)',218,'spinbutton');q.set_text('Height (px)',96,'spinbutton');q.set_text('Default fill hex','#f3da92');choose(q,'Fill pattern','Solid',native)
        q.set_text('Default stroke hex','#3f4572');q.set_text('Connector width (px)',5,'spinbutton')
        # Re-anchor the visible preview after scrolling across fields.
        q.ui('Default shape');q.field('Default shape preview','image');q.shot('shape-preview');q.ui('Done')
        if native is not None:
            expected={'defaultShapeType':'diamond','defaultFillStyle':'solid'}
            def stored_selects():
                saved=(q.read_stored(PROFILE) or {}).get('settings',{})
                return {key:saved.get(key) for key in expected}
            eventually(lambda:stored_selects()==expected,5)
            native['storedSettings']=stored_selects();native['stage']='complete'
    plan=q.field('Plan','tab')
    assert any(x.get('name')=='selected' and x.get('value',{}).get('value') is True for x in plan.get('properties',[]))
    q.pick('map-root');q.key('Mod+Enter')
    els=eventually(lambda:q.els() if len(q.els())>2 else None,6);kid=next(e for id,e in els.items() if id not in ('map-root','manual-peer'))
    def style(e):return tuple(e.get(k) for k in ('type','width','height','backgroundColor','strokeColor','fillStyle'))
    assert set(els)=={'map-root','manual-peer',kid['id']}
    assert style(kid)==('diamond',218,96,'#f3da92','#3f4572','solid'),kid
    eventually(lambda:q.selected(kid['id']),4)
    q.key('Mod+ArrowRight');edge=eventually(lambda:next((v for v in q.els().values() if v['type']=='arrow'),None),5)
    origin=kid['id'];target=(edge.get('endBinding') or {}).get('elementId');wire=edge['id']
    expected=set(els)|{wire,target}
    assert target and len(expected)==5,edge
    def graph_matches(elements):
        if set(elements)!=expected:return False
        source,dest,connector=(elements[i] for i in (origin,target,wire))
        return (style(source)==style(kid) and dest['type']=='diamond' and connector['type']=='arrow'
            and connector.get('endArrowhead')=='arrow' and connector.get('strokeWidth')==5
            and all((connector.get(binding) or {}).get('elementId')==node['id']
                    and sum(b.get('id')==wire and b.get('type')=='arrow' for b in (node.get('boundElements') or []))==1
                    for binding,node in (('startBinding',source),('endBinding',dest))))
    eventually(lambda:graph_matches(q.els()),5)
    receipt=q.report['configuredShapeSave']={'board':w.BOARD,'sourceId':origin,'targetId':target,
        'connectorId':wire,'nativeReciprocalGraph':True}
    def persisted():
        saved={e['id']:e for e in q.disk(w.BOARD)['elements'] if not e.get('isDeleted')}
        receipt.update(observedDiskIds=sorted(saved),visibleSaveStatus=q.saved_or_issue())
        return graph_matches(saved) and receipt['visibleSaveStatus']=='Saved locally'
    # Do not put a genuine pending Plan write across the next journey's disk
    # protection baseline. Verify the exact native action reached OPFS first.
    eventually(persisted,14);q.require_saved()
    receipt['persistedReciprocalGraph']=True
    q.shot('configured-shape-on-canvas')
    return {'emptySearch':True,'queryFoundCheckbox':True,'previewFoundInAX':True,'createdDimensions':[218,96],
        'fill':'#f3da92','stroke':'#3f4572','newArrowWidth':5,'nativeAndSavedConnectorGraph':True}

@register('both-custom-shortcuts-in-canvas-no-dialog-leak')
def shortcuts(q):
    q.prefs();q.load(board());q.settings();q.ui('Keyboard shortcuts');q.ui('Find a command','searchbox');q.p.keyboard.insert_text('Add a shape right')
    label='Add a shape right';q.ui('Remap alternate '+label);q.key('Alt+Shift+u')
    eventually(lambda:(q.read_stored(PROFILE) or {}).get('secondaryOverrides',{}).get('create.right') in ('Alt+Shift+U','Alt+Shift+u'),5)
    assert not (q.read_stored(PROFILE) or {}).get('overrides',{}).get('create.right')
    q.shot('two-bindings');q.ui('Find a command','searchbox');q.key('Mod+a');q.p.keyboard.insert_text('`');q.key('Tab');q.key('Shift+Tab');assert set(q.els())=={'map-root','manual-peer'}
    q.ui('Done');q.pick('map-root');q.key('Alt+Shift+u');eventually(lambda:len(q.els())==3,4);q.key('Mod+Enter');eventually(lambda:len(q.els())==4,4)
    return {'primary':'Mod+Enter','alternate':'Alt+Shift+U','bothCreatedExactlyOneElement':True,'formInputDidNotChangeScene':True}

@register('themes-polish-and-light-dark-edits')
def themes(q):
    q.prefs();q.load(board());before={k:(v['backgroundColor'],v['strokeColor']) for k,v in q.els().items()};q.settings();q.ui('Appearance');q.ui('Browse 25 themes')
    labels=[n for n in q.ax.names(['button']) if n.startswith('Use ') and n.endswith(' theme')];assert len(labels)==len(set(labels))==25,labels
    themeKey='exr.appearance.v1';vis={};chosen=None
    for i,label in enumerate(labels):
        q.ui(label);eventually(lambda:eq_button(q,label,True),4)
        sample=q.p.evaluate('''()=>{let c=getComputedStyle(document.documentElement);return ['light','dark'].map(m=>['bg','canvas','accent','ink','selected'].map(k=>c.getPropertyValue('--exr-'+m+'-'+k).trim()).join('/')).join('|')}''')
        assert sample not in vis,(label,vis.get(sample),sample);vis[sample]=label
        if i==4:chosen=label;q.shot('theme-gallery')
    assert chosen
    q.ui(chosen);q.ui('Edit theme colors');q.ui('Edit dark colors');q.set_text('Panel surface hex','#272331');q.paint()
    profile=eventually(lambda:q.read_stored(themeKey) if (q.read_stored(themeKey) or {}).get('edits') else None,5);chosen_id=profile['palette'];assert profile['edits'][chosen_id]['dark']['bg']=='#272331'
    assert profile['edits'][chosen_id].get('light',{}).get('bg')!='#272331'
    q.shot('theme-color-editor')
    label='Theme native editor controls';measure=node_value(q,label,'checkbox',"const r=this.getBoundingClientRect(),p=getComputedStyle(this,'::before');return [this.checked,r.width,r.height,parseFloat(getComputedStyle(this).borderRadius),p.content,parseFloat(p.width)]")
    assert measure[0] and measure[1]>measure[2]>0 and measure[3]>=measure[2]/2 and measure[4] not in ('none','normal') and 0<measure[5]<measure[2],measure
    checkbox=q.field(label,'checkbox');q.ax.c.send('DOM.focus',{'backendNodeId':checkbox['backendDOMNodeId']});q.key('Space');eventually(lambda:q.read_stored(themeKey).get('nativeControls') is False,4);q.key('Space');eventually(lambda:q.read_stored(themeKey).get('nativeControls') is not False,4)
    original=q.p.viewport_size or DESKTOP_VIEWPORT
    resize=(lambda size:set_cdp_viewport(q.desktop_cdp,size)) if q.desktop_cdp else q.p.set_viewport_size
    try:
        resize({'width':420,'height':735});q.paint();q.ui('Appearance');q.shot('settings-narrow')
        r=node_value(q,'Done','button',"const a=this.closest('.studio').getBoundingClientRect(),b=this.getBoundingClientRect();return [a.left,a.right,a.top,a.bottom,b.right,b.bottom,innerWidth,innerHeight]")
        assert r[0]>=-1 and r[1]<=r[6]+1 and r[2]>=-1 and r[3]<=r[7]+1 and r[4]<=r[6]+1 and r[5]<=r[7]+1,r
    finally:resize(original);q.paint()
    q.ui('Done');assert before=={k:(v['backgroundColor'],v['strokeColor']) for k,v in q.els().items()}
    return {'presets':len(labels),'distinctObservedLightDarkPairs':len(vis),'labels':labels,'darkOnlyOverride':'#272331','drawingColorsUnchanged':True,'toggleKeyboardAccessible':True,'pillAndThumbPx':measure[1:4]+measure[5:],'narrowViewport':[420,735]}

@register('backup-success-cancel-and-invalid-version')
def backup(q):
    q.prefs({'defaultWidth':194,'defaultHeight':84});q.load(board());q.settings();q.ui('Import & export')
    with q.p.expect_download(timeout=6000) as d:q.ui('Export settings')
    raw=Path(d.value.path()).read_text();doc=json.loads(raw);assert set(doc)=={'format','version','sections'} and doc['version']==1
    assert set(doc['sections'])=={'preferences','shortcuts','themes'} and doc['sections']['preferences']['settings']['defaultWidth']==194
    assert not any(s in raw for s in ('manual-peer','map-root',w.BOARD,'Workflow'))
    def choose_file(value):
        with q.p.expect_file_chooser(timeout=4500) as f:q.ui('Import settings')
        pick=f.value;control=pick.element
        control.evaluate("""el=>{delete el.dataset.qaChangeTrusted;el.addEventListener('change',e=>{
          el.dataset.qaChangeTrusted=String(e.isTrusted);
        },{once:true});}""")
        pick.set_files(value);q.paint()
        return control.evaluate("el=>el.dataset.qaChangeTrusted")
    prior=q.read_stored(PROFILE)
    doc['sections']['preferences']['settings']['defaultWidth']=289
    # Playwright FilePayload dispatches a page-created change event. The
    # extension must ignore this intentionally untrusted negative control.
    assert choose_file({'name':'synthetic.json','mimeType':'application/json','buffer':json.dumps(doc).encode()})=='false'
    assert 'Apply imported settings' not in q.ax.names(['button']) and q.read_stored(PROFILE)==prior
    with tempfile.TemporaryDirectory(prefix='exr-settings-chooser-') as td:
        invalid=Path(td)/'future-version.json';invalid.write_text(json.dumps({**doc,'version':999}),encoding='utf-8')
        valid=Path(td)/'portable-settings.json';valid.write_text(json.dumps(doc),encoding='utf-8')
        # File paths go through Chromium's DOM.setFileInputFiles, which
        # provides a browser-trusted change. Keep the files alive through
        # the confirmation read; this is not native OS chooser automation.
        assert choose_file(invalid)=='true'
        q.field('Choose a version 1 Excalidraw Revamped settings file.','StaticText')
        assert q.read_stored(PROFILE)==prior
        assert choose_file(valid)=='true'
        q.field('Apply imported settings','button');assert q.read_stored(PROFILE)==prior
        q.ui('Cancel import');assert q.read_stored(PROFILE)==prior
        assert choose_file(valid)=='true'
        q.ui('Apply imported settings');eventually(lambda:q.read_stored(PROFILE)['settings']['defaultWidth']==289,6)
    q.ui('Done');return {'versioned':True,'allThreeSections':True,'excludesDrawingData':True,'syntheticChangeIgnored':True,
        'browserTrustedFileChanges':3,'unknownVersionRejected':True,'cancelPreservedPrior':True,'appliedWidth':289}

@register('zen-real-key-and-top-edge')
def zen(q):
    q.prefs();q.load(board());q.p.mouse.move(900,215);q.key('Alt+z');eventually(lambda:q.state()['zen'],4)
    eventually(lambda:q.p.locator('#exr-shell').get_attribute('data-zen') is not None,4)
    q.p.wait_for_timeout(400);assert not q.p.evaluate("document.elementFromPoint(750,23)?.id==='exr-shell'")
    q.p.mouse.move(750,1);q.p.wait_for_timeout(220);q.p.mouse.move(750,23);assert q.p.evaluate("document.elementFromPoint(750,23)?.id==='exr-shell'")
    q.p.mouse.move(900,215);q.key('Alt+z');eventually(lambda:not q.state()['zen'],4)
    return {'enteredViaNativeShortcut':True,'hiddenAreaPassesHitTesting':True,'edgeReveal':True,'restored':True}

def focus_input(q,selector):
    loc=q.p.locator(selector);loc.wait_for(timeout=4500);return loc

@register('fit-paint-stability-and-history')
def jitter(q):
    root,caption='qa-live-fit-root','qa-live-fit-label'
    q.prefs({'autoFitTyping':True,'autoFitAfterEdit':False,'fitMaxWidthEm':12,'fitPaddingEm':.6})
    es=board(True);es[0].update(id=root,width=86,height=34,boundElements=[{'id':caption,'type':'text'}])
    es[1]['id']='qa-live-fit-peer'
    es[-1].update(id=caption,containerId=root,x=434,y=303,width=62,height=26)
    q.load(es);q.p.evaluate('()=>'+N+'.history?.clear?.()');q.pick(root);pre=q.els()[root]
    q.key('Enter');txt=focus_input(q,'textarea.excalidraw-wysiwyg');q.paint();opened=q.els()[root]
    # This old, deliberately undersized fixture may be raised to the native
    # minimum just by opening the textarea, before there is any input. That
    # is separate from the jitter while the user is actually typing.
    assert all(abs(pre[k]-opened[k])<.1 for k in ('x','y','width')),(pre,opened)
    assert 0<=opened['height']-pre['height']<8,(pre['height'],opened['height'])
    cx,cy=opened['x']+opened['width']/2,opened['y']+opened['height']/2
    q.p.evaluate('''id=>{const a='''+N+''';window.__qaPaints=[];const loop=()=>{const t=document.querySelector('textarea.excalidraw-wysiwyg');const box=a.getSceneElements().find(v=>v.id===id);if(t&&box){window.__qaPaints.push([t.value.length,box.x+box.width/2,box.y+box.height/2,box.width,box.height]);requestAnimationFrame(loop)}};loop()}''',root)
    txt.press('End');q.p.keyboard.insert_text(' one two three four five.');txt.press('End');txt.press_sequentially(' The second line with symbols.',delay=40)
    txt.press('End');txt.press('Backspace');txt.press('Backspace');q.paint()
    val=txt.input_value();assert val=='Café λ one two three four five. The second line with symbol',val
    q.key('Mod+Enter');txt.wait_for(state='detached',timeout=4500);q.paint();frames=q.p.evaluate('window.__qaPaints')
    (q.out/'typing-frames.json').write_text(json.dumps(frames));assert len(frames)>=6
    peak=max(frames,key=lambda v:((v[1]-cx)**2+(v[2]-cy)**2))
    error=((peak[1]-cx)**2+(peak[2]-cy)**2)**.5
    assert error<.1,{'maxCenterDelta':error,'peak':peak,'openingOnlyDelta':abs(opened['height']-pre['height'])/2,'sample':frames[::max(1,len(frames)//8)]}
    after=q.els();assert after[caption]['originalText']==val
    assert (after[root]['width'],after[root]['height'])!=(opened['width'],opened['height'])
    committed_delta=((after[root]['x']+after[root]['width']/2-cx)**2+(after[root]['y']+after[root]['height']/2-cy)**2)**.5
    assert committed_delta<.1,{'commitCenterDelta':committed_delta,'final':after[root]}
    # Check one real Undo reverts both the text and the grown hull; native
    # history is allowed to normalize the originally undersized height.
    q.key('Mod+z')
    eventually(lambda:(els:=q.els())[caption]['originalText']=='Café λ' and abs(els[root]['width']-pre['width'])<.1,5)
    q.key('Mod+Shift+z')
    eventually(lambda:(els:=q.els())[caption]['originalText']==val and
        all(abs(els[root][k]-after[root][k])<.1 for k in ('x','y','width','height')),5)
    return {'paintSamples':len(frames),'nativeOpeningOnlyDisplacementPx':abs(opened['height']-pre['height'])/2,
        'maximumCenterDisplacementDuringInputPx':error,'commitCenterDisplacementPx':committed_delta,
        'editedTextRetained':True,'resized':True,'nativeUndoRedo':True}

@register('arrow-protection-and-direct-edit')
def protection(q):
    q.prefs({'protectConnections':True})
    # A synthetic mixed selection is setup; dragging, Undo, selecting its arrow and
    # native label editing are genuine user actions. One guard must not freeze arrows.
    def seed_wire(tag,bent=False):
        owner,peer,edge=(tag+'-'+k for k in ('root','peer','edge'))
        # Native StoreSnapshot ignores replacement elements with the same ID
        # and an older version. These are new fixtures, not user board loads;
        # do not inherit a higher-version element or a prior test's Undo entry.
        a,b=board();a['id']=owner;b['id']=peer;it=arrow(a,b,edge)
        if bent:
            tail=it['points'][-1];it['points']=[[0,0],[.52*tail[0],.24*tail[1]],tail]
        q.load([a,b,it]);q.p.evaluate('()=>'+N+'.history?.clear?.()')
        return owner,peer,edge
    def bindings(e):return tuple((e.get(k) or {}).get('elementId') for k in ('startBinding','endBinding'))
    def outline(e):return [e[k] for k in ('x','y','width','height','angle')]
    def path(e):return [[e['x']+x,e['y']+y] for x,y in e['points']]
    owner,peer,wire=seed_wire('qa-guard-drag')
    w.native.select_native(q.p,[owner,wire]);q.paint()
    start=q.els()[owner];q.drag((start['x']+60,start['y']+25),(start['x']+40,start['y']+115));moved=q.els()
    assert moved[owner]['y']-start['y']>70,(start,moved[owner])
    assert bindings(moved[wire])==(owner,peer),moved[wire]
    assert set(q.state()['selected'])=={owner,wire},'the mixed selection was lost after pointer release'
    q.key('Mod+z');q.paint();undone=q.els()
    assert outline(undone[owner])==outline(start) and bindings(undone[wire])==(owner,peer),{'undo':outline(undone[owner]),'fixture':outline(start),'bindings':bindings(undone[wire])}
    q.key('Mod+Shift+z');q.paint();redone=q.els()
    assert outline(redone[owner])==outline(moved[owner]) and bindings(redone[wire])==(owner,peer),{'redo':outline(redone[owner]),'moved':outline(moved[owner]),'bindings':bindings(redone[wire])}
    w.native.select_native(q.p,[wire]);q.paint();p1,p2=path(redone[wire]);mid=((p1[0]+p2[0])/2,(p1[1]+p2[1])/2)
    q.drag(mid,(mid[0],mid[1]-62));still=q.els()
    assert path(still[wire])==path(redone[wire]) and bindings(still[wire])==(owner,peer),{'arrowOnlyBefore':path(redone[wire]),'arrowOnlyAfter':path(still[wire])}
    q.key('Enter');area=focus_input(q,'textarea.excalidraw-wysiwyg');q.p.keyboard.insert_text('manually editable');q.key('Escape');area.wait_for(state='detached',timeout=4500)
    assert any(v.get('containerId')==wire and v.get('originalText')=='manually editable' for v in q.els().values())
    # Excalidraw's explicit point editor is Mod+double-click on a simple arrow.
    # Its middle vertex must remain editable even though a plain drag is guarded.
    owner,peer,wire=seed_wire('qa-guard-points',True)
    it=q.els()[wire];px,py=it['points'][1];at=(it['x']+px*.55,it['y']+py*.55);q.click(*at);eventually(lambda:q.selected(wire),3)
    q.p.keyboard.down(q.mod)
    try:q.p.mouse.dblclick(*q.xy(*at))
    finally:q.p.keyboard.up(q.mod)
    eventually(lambda:q.p.evaluate('()=>!!'+N+'.getAppState().selectedLinearElement?.isEditing'),4)
    point=(it['x']+px,it['y']+py);q.drag(point,(point[0]+9,point[1]-40))
    updated=q.els()[wire];ux,uy=updated['points'][1];assert abs(updated['y']+uy-point[1])>20,(point,updated['points'])
    assert bindings(updated)==(owner,peer),updated
    q.key('Escape');return {'mixedSelectionMoved':True,'bothEndsStillBound':True,'nativeUndoRedo':True,
        'arrowOnlyDidNotMove':True,'arrowLabelEditable':True,'explicitMiddleVertexEditable':True}

@register('tab-fallback-and-escape-focus')
def tab_fallback(q):
    # Do not set focus or selection with JavaScript/CDP here. Click the actual
    # native canvas/shapes (and build one rectangle with the real drawing tool).
    q.prefs();trace=[]
    evidence=q.report['tabFallbackEvidence']={'nativeFocusMoves':trace}
    unrelated,recovered=q.start_keyboard_fixture()
    q.open_seeded(TAB_FIXTURE,set())
    def fixture(es=None):
        q.click(330,640);q.key('Escape');q.key('Escape');q.key('v')
        q.p.evaluate("""es=>{const a="""+N+""";a.updateScene({...(es?{elements:es}:{}),appState:{
          scrollX:0,scrollY:0,zoom:{value:1},currentItemBackgroundColor:'transparent',
          currentItemStrokeColor:'#232323',currentItemStrokeWidth:2,currentItemOpacity:100},captureUpdate:"NEVER"})}""",es)
        q.paint();q.click(330,640);q.paint()
    def remember():
        focused=q.p.evaluate('''()=>{window.__qaTabBefore=document.activeElement;return document.activeElement?.matches('.excalidraw,.excalidraw canvas.interactive')}''')
        assert focused,'the user action did not actually focus the native canvas'
    def ordinary(ch,escaped=False):
        remember()
        if escaped:q.key('Escape')   # intentionally no wait/read between Escape and Tab
        q.key(ch)
        focus=eventually(lambda:q.p.evaluate('''()=>{const f=document.activeElement;if(f===window.__qaTabBefore||f?.closest('.ConvertElementTypePopup,.convert-element-type-popup'))return null;return {tag:f?.tagName,role:f?.getAttribute('role'),name:f?.getAttribute('aria-label'),shell:f?.id==='exr-shell'}}'''),3)
        assert not q.p.locator('.ConvertElementTypePopup,.convert-element-type-popup').count(), 'Unclaimed canvas Tab re-opened upstream conversion instead of traversing focus'
        if escaped:assert q.state()['selected']==[],q.state()
        trace.append({'gesture':ch,'afterEscape':escaped,'actualFocus':focus})
    fixture()
    for ch in ('Tab','Shift+Tab'):
        q.click(350,610);ordinary(ch)
    q.click(350,610);q.key('r');q.drag((505,295),(660,380));q.key('v')
    isolated=eventually(lambda:next((e['id'] for e in q.els().values() if e['type']=='rectangle'),None),4)
    node=q.els()[isolated]
    assert node['backgroundColor']=='transparent' and not node.get('boundElements'),node
    q.key('Escape');q.click(350,610);q.paint()
    q.click(node['x']+node['width']*.38,node['y']+node['height']*.43);q.paint()
    assert q.state()['selected']==[],'A bare transparent shape should not intercept clicks on empty interior'
    for ch in ('Tab','Shift+Tab'):
        # A bare transparent rectangle is hit-tested on its visible stroke.
        q.click(node['x']+node['width']/2,node['y']);eventually(lambda:q.selected(isolated),4)
        ordinary(ch);assert q.els()[isolated]['type']=='rectangle'
    # Keep the native rectangle (and its ID) when adding the synthetic route.
    fixture([q.els()[isolated],*board()]);q.pick('map-root');q.arrow_first_key('Right');edge=eventually(lambda:next((v for v in q.els().values() if v['type']=='arrow'),None),5);kid=edge['endBinding']['elementId'];eventually(lambda:q.selected(edge['id']),4)
    q.key('Tab');eventually(lambda:q.selected(kid),4);ordinary('Tab');assert q.selected(kid)
    # Use a real route first to set a keyboard ring, then deselect immediately
    # before testing either direction. Stale ring must not select another item.
    for ch in ('Tab','Shift+Tab'):
        q.pick('map-root');q.key('Alt+f');eventually(lambda:q.selected(edge['id']),4);ordinary(ch,True)
    # WYSIWYG's genuine handling indents/outdents, rather than traversing a graph.
    phrase='native label'
    q.pick(kid);q.key('Enter');field=q.p.locator('textarea.excalidraw-wysiwyg');field.wait_for(timeout=4500);q.p.keyboard.insert_text(phrase)
    q.key('Tab');assert field.input_value()=='    '+phrase;q.key('Shift+Tab');assert field.input_value()==phrase
    evidence['nativeTextareaIndentOutdent']=True
    q.key('Escape');field.wait_for(state='detached',timeout=4500)
    # Escape in the real WYSIWYG submits and restores the edited container's
    # selection and canvas focus. Do not re-click the label and reopen editing
    # before sending Option+A: that would test label hit behavior, not a key.
    remember()
    selection=q.state()['selected']
    evidence['afterTextEscape']={'selection':selection,'expectedContainer':kid,'nativeCanvasFocused':True}
    assert selection==[kid],evidence['afterTextEscape']
    q.key('Alt+a');eventually(lambda:q.selected(edge['id']),4)
    evidence['legacyIncomingSelection']=edge['id']
    def saved_label():
        return next((e for e in q.disk(TAB_FIXTURE+'.excalidraw')['elements']
                     if not e.get('isDeleted') and e.get('containerId')==kid and e.get('originalText')==phrase),None)
    eventually(saved_label,12);q.require_saved()
    assert {path:q.disk(path) for path in unrelated}==unrelated,'Tab probe touched other linked boards'
    return {'nativeFocusMoves':trace,'actualNewNativeRectangle':True,'transparentInteriorPassedThrough':True,
            'nativeOutlineSelected':True,'nativeTextareaIndentOutdent':True,'legacyAltFAndA':True,
            'boundLabelSaved':True,'isolatedLinkedFixture':TAB_FIXTURE,
            'previousSyntheticReplacementRecovered':recovered,'unrelatedFilesUnchanged':True}


def close_fixture_split(q,frame,receipt):
    # The next independent case must not inherit a retained secondary. If
    # cleanup fails as well, keep the original failure and also report cleanup.
    primary=sys.exc_info()[1]
    try:
        if not frame.is_detached():
            # is_detached() only reads Playwright's local cache. The real
            # frame goes away asynchronously after the native close click.
            # Subscribe first and let the protocol deliver the exact event.
            with q.p.expect_event('framedetached',predicate=lambda removed:removed is frame,timeout=7000) as closed:
                q.ui('Split view')
            receipt['exactDetachEvent']=closed.value is frame
        assert frame.is_detached() and frame not in q.p.frames
        receipt['closed']=True
    except Exception as e:
        receipt.update(closed=False,error=str(e).split('Call log:')[0][:300])
        if primary is None:raise

@register('ordered-click-chain-and-option-k')
def ordered_connections(q):
    # Z-order/creation is C,D,B,A; spatial x order is D,C,A,B. Neither
    # encodes any requested directed sequence. No extension selection or
    # connect API is called. Each pick and Alt+K is real browser input.
    from live import is_split_frame,TrustedFrameCanvasPointer
    prefix='chain-';iteration=0;right=CHAIN_RIGHT_PREFIX;right_pointer=None
    trace=q.report.setdefault('orderedClickEvidence',[]);q.prefs()
    unrelated,recovered=q.start_keyboard_fixture()
    def board_path(pfx):
        return (CHAIN_RIGHT if pfx==right else CHAIN_PRIMARY[int(pfx.split('-')[1])-1])+'.excalidraw'
    def native(f):return {e['id']:e for e in w.native.native_elements(f) if not e.get('isDeleted')}
    def selected(f):return f.evaluate('()=>{const a='+N+'.getAppState();return Object.keys(a.selectedElementIds).filter(id=>a.selectedElementIds[id])}')
    def pick(k,which,shift=False,f=None,pfx=None):
        pfx=pfx or prefix;f=f or q.p;e=native(f)[pfx+k]
        def point():
            return f.evaluate('([x,y])=>{const a='+N+'.getAppState();return [a.offsetLeft+(x+a.scrollX)*a.zoom.value,a.offsetTop+(y+a.scrollY)*a.zoom.value]}',[e['x']+e['width']*.36,e['y']+e['height']*.38])
        row={'attempted':pfx+k,'shift':shift,'pane':'primary' if f is q.p else 'secondary','file':board_path(pfx)}
        trace.append(row)
        if f is q.p:
            if shift:q.p.keyboard.down('Shift')
            try:q.p.mouse.click(*point())
            finally:
                if shift:q.p.keyboard.up('Shift')
        else:
            right_pointer.click(point,shift=shift,receipt=row.setdefault('framePointer',{}))
        row['clicked']=pfx+k
        def selection_reached():
            row['selected']=selected(f)
            return which is None or set(row['selected'])=={pfx+x for x in which}
        eventually(selection_reached,5)
    def edges(E):
        return [((e.get('startBinding') or {}).get('elementId'),(e.get('endBinding') or {}).get('elementId')) for e in E.values() if e['type']=='arrow']
    def expect(want,f=None,pfx=None,from_disk=False):
        pfx=pfx or prefix;f=f or q.p;want=[(pfx+a,pfx+b) for a,b in want]
        actual=[]
        def state():
            E={e['id']:e for e in q.disk(board_path(pfx))['elements'] if not e.get('isDeleted')} if from_disk else native(f)
            actual[:]=edges(E)
            if from_disk and q.saved_or_issue() in ('Review replacement','Resolve disk change','Save needs attention','Reconnect folder'):
                raise RuntimeError('Unexpected save guard on seeded '+board_path(pfx))
            if sorted(actual,key=str)!=sorted(want,key=str):return False
            for e in E.values():
                if e['type']!='arrow':continue
                if e.get('endArrowhead')!='arrow' or e.get('startArrowhead') is not None:return False
                for k in ['startBinding','endBinding']:
                    node=E[e[k]['elementId']]
                    if sum(b['id']==e['id'] and b['type']=='arrow' for b in (node.get('boundElements') or []))!=1:return False
            return True
        try:eventually(state,14 if from_disk else 5)
        except AssertionError as ex:raise AssertionError({'expectedEdges':want,'actualEdges':actual,'nativeSelection':selected(f),'disk':from_disk,'file':board_path(pfx),'saveStatus':q.saved_or_issue(),'actions':trace[-6:]}) from ex
        trace.append({'edges':list(actual),'onDisk':from_disk,'pane':'secondary' if pfx==right else 'primary','file':board_path(pfx)})
    def reset():
        # New linked file/IDs per scenario, without replacing the saved IDs
        # under a connected editor or leaking history from the previous test.
        nonlocal prefix,iteration
        iteration+=1;prefix='chain-'+str(iteration)+'-'
        name=CHAIN_PRIMARY[iteration-1]
        q.open_seeded(name,{prefix+k for k in CHAIN_POSITIONS})
        trace.append({'linkedFixture':name,'saveStatus':q.saved_or_issue()})
        expect([]);expect([],from_disk=True)
    def key():trace.append({'key':'Alt+K'});q.key('Alt+k')
    reset();pick('A','A');pick('B','AB',True);key();expect([('A','B')]);expect([('A','B')],from_disk=True)
    # No stale prefix from a previous completed construction.
    pick('D','D');pick('C','DC',True);key();expect([('A','B'),('D','C')])
    reset();pick('B','B');pick('A','BA',True);pick('C','BAC',True);key();expect([('B','A'),('A','C')]);expect([('B','A'),('A','C')],from_disk=True)
    q.shot('ordered-click-chain');q.key('Mod+z');expect([]);q.key('Mod+Shift+z');expect([('B','A'),('A','C')])
    # Existing Shift-first convention from a blank canvas.
    reset();pick('C','C',True);pick('A','CA',True);pick('B','CAB',True);key();expect([('C','A'),('A','B')])
    # Remove/reattach B: its new position is the end, not the old position.
    reset();pick('A','A');pick('B','AB',True);pick('C','ABC',True);pick('B','AC',True);pick('B','ACB',True);key();expect([('A','C'),('C','B')])
    reset();pick('A','A');pick('C','AC',True);q.click(335,630);eventually(lambda:not selected(q.p),4);key();q.paint();q.p.wait_for_timeout(160);expect([])
    # Real marquee can select exactly two eligible nodes but cannot supply a
    # chronological click order. Option+K must not invent a direction.
    q.drag((635,239),(1110,367));eventually(lambda:set(selected(q.p))=={prefix+'A',prefix+'B'},5)
    key();q.paint();q.p.wait_for_timeout(180);expect([]);expect([],from_disk=True)
    q.click(335,630);eventually(lambda:not selected(q.p),4)
    # Old explicit mark sequence is keyboard-only after its first anchor.
    q.pick(prefix+'A');q.key('Alt+m');q.key('Alt+ArrowRight');q.key('Alt+m');eventually(lambda:set(selected(q.p))=={prefix+'A',prefix+'B'},5);key();expect([('A','B')])
    expect([('A','B')],from_disk=True);q.require_saved()
    left_before=q.disk(board_path(prefix))
    expect([],pfx=right,from_disk=True)
    # Leave an uncommitted pair in the main renderer, then activate the
    # secondary and connect its own independent, different click sequence.
    pick('D','D');pick('B','DB',True);q.ax.click(CHAIN_RIGHT,'treeitem',button='right')
    ext_id=urlsplit(q.store.url).hostname
    # Arm the actual Playwright OOPIF event before the trusted menu click.
    # Re-reading Page.frames without yielding to Playwright only sees its old
    # local list, even when Chromium has already opened a visible editor.
    with q.p.expect_event('framenavigated',predicate=lambda frame:is_split_frame(frame,q.p,ext_id),timeout=20000) as opened:
        q.ui('Open in other pane','menuitem')
    f=opened.value
    try:
        trace.append({'splitFrameNavigated':urlsplit(f.url).path})
        w.native.await_native(f)
        right_ids={right+k for k in CHAIN_POSITIONS}
        eventually(lambda:set(native(f))==right_ids,8)
        trace.append({'rightNativeSceneReady':sorted(right_ids)})
        f.evaluate('()=>'+N+'.updateScene({appState:{zoom:{value:.62},scrollX:-192,scrollY:20},captureUpdate:"NEVER"})');q.paint()
        right_pointer=TrustedFrameCanvasPointer(q.p,f)
        pick('A','A',False,f,right);pick('C','AC',True,f,right);pick('B','ACB',True,f,right);key()
        expect([('A','C'),('C','B')],f,right);expect([('A','C'),('C','B')],f,right,True);expect([('A','B')],from_disk=True)
        assert q.disk(board_path(prefix))==left_before,'Right split edit changed the left file'
        assert {path:q.disk(path) for path in unrelated}==unrelated,'Option+K probe changed Plan or Scratch'
        q.shot('ordered-click-secondary')
    finally:
        cleanup={};trace.append({'splitCleanup':cleanup});close_fixture_split(q,f,cleanup)
    return {'sourceOrder':['C','D','B','A'],'twoNode':['A→B'],'threeNode':['B→A','A→C'],'singleUndoRedo':True,'oldShiftFirst':['C→A','A→B'],'toggleRetractsAndReappends':['A→C','C→B'],'blankCancels':True,'explicitAltM':['A→B'],'marqueeDidNotInventOrder':True,'secondaryOnly':['A→C','C→B'],'bothFilesSavedWithCorrectBacklinks':True,'unrelatedFilesUnchanged':True,'previousSyntheticReplacementRecovered':recovered}


@register('real-split-fast-graph-navigation')
def split_traversal(q):
    with physical_viewport(q,'nativeGraphSplitViewport'):
        return split_routes(q)

def split_routes(q):
    # A real split has a second Window, real editable renderer, and a different
    # order of listener registration. No follow/select test hook or synthetic
    # DOM keyboard event is used in either editor.
    from live import is_split_frame, TrustedFrameCanvasPointer
    q.prefs();protected,_=q.start_keyboard_fixture()
    refs={s:{e['id'] for e in nav_graph(s)['elements']} for s in NAV_FILES}
    q.open_seeded(NAV_FILES['left'],refs['left']);ext_id=urlsplit(q.store.url).hostname
    q.ax.click(NAV_FILES['right'],'treeitem',button='right')
    with q.p.expect_event('framenavigated',predicate=lambda f:is_split_frame(f,q.p,ext_id),timeout=20000) as entering:
        q.ui('Open in other pane','menuitem')
    right=entering.value;panes={'left':q.p,'right':right}
    obs=q.report.setdefault('actualSplitGraphNavigation',{'secondaryURLPath':urlsplit(right.url).path})
    pointers={}
    def ids(f):return {e['id'] for e in w.native.native_elements(f) if not e.get('isDeleted')}
    def sel(f):return f.evaluate('()=>{const d='+N+'.getAppState().selectedElementIds;return Object.keys(d).filter(k=>d[k])}')
    def id_(side,k):return 'route-'+side+'-'+k
    def stage(side):
        # Frame the whole synthetic graph ONCE. A prior Tab can legitimately
        # select B before its separate reveal centers B. The previous fixture
        # repeatedly changed the camera in this interval and clicked a stale
        # desktop pixel. Here every destination is already on screen.
        f=panes[side]
        ready=lambda:f.evaluate("""selector=>{const s="""+N+""".getAppState(),c=document.querySelector(selector);
          if(!c)return false;const r=c.getBoundingClientRect();
          return r.width>120 && r.height>120 && Math.abs(r.width-s.width)<2 && Math.abs(r.height-s.height)<2;}""",INPUT_CANVAS)
        eventually(ready,5)
        expected=f.evaluate("""selector=>{
          const a="""+N+""",s=a.getAppState(),r=document.querySelector(selector).getBoundingClientRect();
          const nodes=a.getSceneElements().filter(e=>!e.isDeleted&&e.type==='rectangle'),loX=Math.min(...nodes.map(n=>n.x)),
            hiX=Math.max(...nodes.map(n=>n.x+n.width)),loY=Math.min(...nodes.map(n=>n.y)),hiY=Math.max(...nodes.map(n=>n.y+n.height));
          const z=Math.min(.76,.46*r.width/(hiX-loX),.54*r.height/(hiY-loY));
          const x=(r.left+.75*r.width-s.offsetLeft)/z-(loX+hiX)/2,y=(r.top+.36*r.height-s.offsetTop)/z-(loY+hiY)/2;
          a.updateScene({appState:{zoom:{value:z},scrollX:x,scrollY:y},captureUpdate:'NEVER'});
          return {zoom:z,scroll:[x,y],size:[r.width,r.height]};
        }""",INPUT_CANVAS)
        f.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        obs.setdefault('stagedOnce',{})[side]=expected
        def visible():
            return f.evaluate("""()=>{const a="""+N+""",s=a.getAppState(),z=s.zoom.value;
              return a.getSceneElements().filter(e=>e.type==='rectangle'&&!e.isDeleted).every(e=>
                (s.scrollX+e.x)*z>0&&(s.scrollY+e.y)*z>0&&
                (s.scrollX+e.x+e.width)*z<s.width&&(s.scrollY+e.y+e.height)*z<s.height);
            }""")
        assert eventually(visible,5),('Not all navigation destinations are visible',side,expected)
    def pick(side,k,*,test_occlusion=False):
        f=panes[side];eid=id_(side,k)
        # Read the CURRENT native projection on each hover attempt, including
        # after the cursor move. No retargeted/repeated click or scene selection.
        def native_point():
            return f.evaluate("""([id,selector])=>{
              const a="""+N+""",s=a.getAppState(),e=a.getSceneElements().find(el=>el.id===id),z=s.zoom.value;
              const p=(x,y)=>[s.offsetLeft+(s.scrollX+x)*z,s.offsetTop+(s.scrollY+y)*z];
              const spots=e.type==='arrow'?[.42,.56,.67,.28].map(t=>p(e.x+t*e.points.at(-1)[0],e.y+t*e.points.at(-1)[1])):
                [[.39,.43],[.57,.54],[.73,.32],[.26,.71]].map(([dx,dy])=>p(e.x+dx*e.width,e.y+dy*e.height));
              // The magnifier may intentionally let pointer input through its
              // pixels. A real user still needs to SEE the target underneath.
              const glass=document.querySelector('.exr-selection-magnifier:not([hidden])')?.getBoundingClientRect();
              const safe=spots.find(([x,y])=>(!glass||x<glass.left||x>glass.right||y<glass.top||y>glass.bottom)&&
                document.elementFromPoint(x,y)?.matches(selector));
              if(!safe)throw Error('No unobscured canvas hit for '+id);
              return safe;
            }""",[eid,INPUT_CANVAS])
        if test_occlusion:
            # Exercise the negative oracle in the same real split canvas. A
            # DOM overlay with pointer capture must NOT pass either as native
            # canvas or as a successful click; remove it before the real pick.
            point=native_point();pointer=pointers[side]
            blocked=obs['realOverlayWitness']={'node':eid,'point':point}
            f.evaluate("""([x,y])=>{
              const layer=document.createElement('div');layer.id='qa-input-overlay';
              layer.setAttribute('aria-hidden','true');
              Object.assign(layer.style,{position:'fixed',left:(x-10)+'px',top:(y-10)+'px',
                width:'20px',height:'20px',zIndex:'2147483647',pointerEvents:'auto'});
              document.body.append(layer);
            }""",point)
            before=pointer.cursor_events();selection=sel(f)
            try:
                try:pointer.click(lambda:point,receipt=blocked,timeout=.25)
                except AssertionError:
                    assert not blocked['clickIssued'] and (blocked.get('canvasHit') or {}).get('tag')=='DIV',blocked
                    assert blocked['ownerHit']['atFrame'],blocked
                else:raise AssertionError('Input oracle clicked a real overlay before the canvas')
                trace=pointer.cursor_events()
                assert trace['seq']==before['seq'] and sel(f)==selection,('Overlay changed native input',blocked,trace)
                blocked['nativePointerEvents']=[];blocked['unchangedSelection']=selection
            finally:f.evaluate("()=>document.getElementById('qa-input-overlay')?.remove()")
        receipt={'node':eid,'nativeSelectionBefore':sel(f)}
        obs.setdefault('trustedRightPicks' if side=='right' else 'trustedLeftPicks',[]).append(receipt)
        pointers[side].click(native_point,receipt=receipt)
        def picked():
            receipt['nativeSelectionAfter']=sel(f)
            return receipt['nativeSelectionAfter']==[eid]
        try:eventually(picked,5)
        except AssertionError as ex:raise AssertionError({'singleCanvasPickDidNotSelect':receipt}) from ex
    def emit(k):
        # Trust real physical modifier-down/up events. Deliberately release
        # Shift/Option between strokes, not just while a chord is held.
        mods=k.split('+')[:-1]
        for mod in mods:q.p.keyboard.down(mod)
        try:q.p.keyboard.press(k.split('+')[-1])
        finally:
            for mod in reversed(mods):q.p.keyboard.up(mod)
    def route(side,label,start,keys,want,waits=()):
        f=panes[side];peer=panes['right' if side=='left' else 'left']
        pick(side,start,test_occlusion=side=='right' and label=='rapid literal outgoing');peer_before=sel(peer)
        row={'stage':label,'start':start,'realKeys':keys,'expected':want,'intermediateWaits':list(waits)}
        obs.setdefault(side,[]).append(row)
        for i,k in enumerate(keys):
            emit(k)
            if i<len(waits):eventually(lambda:sel(f)==[id_(side,waits[i])],5)
        def end():
            row['nativeSelection']=sel(f)
            return row['nativeSelection']==[id_(side,want)]
        assert eventually(end,6),row
        assert sel(peer)==peer_before,(side,label,peer_before,sel(peer))
    def persistent(side):
        return {e['id']:(e['type'],e['x'],e['y'],e.get('startBinding'),e.get('endBinding'))
                for e in q.disk(NAV_FILES[side]+'.excalidraw')['elements'] if not e.get('isDeleted')}
    try:
        w.native.await_native(right)
        for side,f in panes.items():eventually(lambda:ids(f)==refs[side],10)
        pointers.update({side:TrustedFrameCanvasPointer(q.p,q.p.main_frame if side=='left' else f) for side,f in panes.items()})
        before={s:persistent(s) for s in panes}
        for side in panes:stage(side)
        for side in ('right','left'):
            route(side,'rapid literal outgoing','C',['Tab','Tab'],'B')
            route(side,'physically separate Shift+Tabs','D',['Shift+Tab','Shift+Tab'],'A')
            route(side,'separate Option/Alt aliases','C',['Alt+f','Alt+f'],'B')
            route(side,'clicked incoming, user-paced','AB',['Tab','Shift+Tab'],'CB',('B','CB'))
            route(side,'same incoming, rapid','AB',['Tab','Shift+Tab'],'CB')
            route(side,'clicked outgoing, reversed rapid','AB',['Shift+Tab','Tab'],'AD')
        q.prefs(secondary={'focus.forward':'Alt+Shift+J','focus.back':'Alt+Shift+U'})
        for side in ('right','left'):
            route(side,'custom to literal outgoing','C',['Alt+Shift+j','Tab'],'B')
            route(side,'custom to literal incoming','D',['Alt+Shift+u','Shift+Tab'],'A')
        # Keep auto-reveal coverage separate from fixed-camera routing. Stage
        # the off-screen destination before issuing either key; never race a
        # test-owned pan against the user's queued reveal after selection.
        for side in panes:
            f=panes[side];peer=panes['right' if side=='left' else 'left']
            f.evaluate("""id=>{const a="""+N+""",s=a.getAppState(),e=a.getSceneElements().find(el=>el.id===id);
              const z=1.25;a.updateScene({appState:{zoom:{value:z},scrollX:.70*s.width/z-e.x-e.width/2,
                scrollY:.44*s.height/z-e.y-e.height/2},captureUpdate:'NEVER'});}""",id_(side,'C'))
            f.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
            def destination_box():
                return f.evaluate("""id=>{const a="""+N+""",s=a.getAppState(),e=a.getSceneElements().find(el=>el.id===id),z=s.zoom.value;
                  const l=(s.scrollX+e.x)*z,t=(s.scrollY+e.y)*z;
                  return {left:l,top:t,right:l+e.width*z,bottom:t+e.height*z,width:s.width,height:s.height,
                    camera:[s.scrollX,s.scrollY,z]};}""",id_(side,'B'))
            pick(side,'C');peer_before=sel(peer);first=destination_box()
            assert first['left']>=first['width'],('Destination must start beyond the pane',side,first)
            row={'keys':['Tab','Tab'],'before':first}
            obs.setdefault('offscreenReveal',{})[side]=row
            emit('Tab');emit('Tab')
            def arrived():
                box=row['after']=destination_box();row['selection']=sel(f)
                return (row['selection']==[id_(side,'B')] and box['camera']!=first['camera'] and
                        0<=box['left']<box['right']<=box['width'] and 0<=box['top']<box['bottom']<=box['height'])
            assert eventually(arrived,6),row
            assert sel(peer)==peer_before,(side,'revealed target changed peer selection')
        assert all(persistent(s)==before[s] for s in panes),'Navigation rewrote geometry or graph bindings'
        assert {path:q.disk(path) for path in protected}==protected,'Navigation changed an unrelated board'
        q.shot('rapid-navigation-in-two-live-editors')
        return {'twoRealEditors':True,'twoDistinctFiles':True,'unchangedDrawingGeometry':True,'selections':obs}
    finally:
        try:close_fixture_split(q,right,obs.setdefault('splitCleanup',{}))
        finally:q.prefs()


@register('v080-control-existing-behavior')
def baseline(q):
    q.prefs();q.load(board(True,True));q.pick('map-root');pre=set(q.els());q.key('Mod+Alt+ArrowRight');q.paint()
    # The released build already lets the bundled editor create a branch on
    # this chord, but selects its child. The new behavior is *which object
    # owns focus*, not the absence of a preexisting native shortcut.
    new=eventually(lambda:{k:v for k,v in q.els().items() if k not in pre} if len(q.els())>=len(pre)+2 else None,5)
    wire=next(v for v in new.values() if v['type']=='arrow');kid=wire['endBinding']['elementId']
    assert len(new)==2 and wire['startBinding']['elementId']=='map-root' and kid in new
    eventually(lambda:q.selected(kid),4);assert not q.selected(wire['id'])
    q.pick('map-root');q.key('Backquote');q.paint();assert q.els()['map-root']['type']=='rectangle'
    q.ui('Settings');q.field('Workspace settings','dialog');q.shot('baseline-settings-080');absent=not any(n=='Search settings' for n in q.ax.names(['searchbox','textbox']));assert absent
    q.key('Escape');return {'oldChordCreatedConnectedChild':True,'oldChordFocusedChildNotArrow':True,'backquoteDidNotConvertShape':True,'noStudioSearch':True}


def write(report):
    (PARAM.out/'observations.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')

def run(page,ax,disk,out,report,passed,reference,navigation_idle,desktop_cdp=None):
    store=next(p for p in page.context.pages if p.url.startswith(reference+'workspace-picker.html'))
    q=Session(page,ax,disk,out,report,store,desktop_cdp);q.p.set_default_timeout(6000)
    report['platform']=q.p.evaluate('navigator.platform');report['cases']={}
    for name in PARAM.cases:
        start=time.monotonic()
        try:
            result=TESTS[name](q);report['cases'][name]={'status':'PASS','observed':result};print('PASS',name,flush=True)
        except Exception as e:
            row=report['cases'][name]={'status':'FAIL','reason':str(e).split('Call log:')[0][:850],'location':[f'{Path(fr.filename).name}:{fr.lineno} {fr.name}: {fr.line}' for fr in traceback.extract_tb(e.__traceback__)[-7:]]}
            try:
                row['native']=q.state();row['ids']={k:v['type'] for k,v in q.els().items()};row['controls']=q.ax.names(['button','dialog','searchbox','combobox','textbox'])[-60:];q.shot('failed-'+name)
            except Exception as ex:row['diagnosticError']=str(ex)[:210]
            print('FAIL',name,row['reason'],flush=True)
            try:q.close_settings();q.key('Escape');q.paint()
            except Exception:pass
        report['cases'][name]['seconds']=round(time.monotonic()-start,2);write(report)
    report['result']='PASS' if all(row['status']=='PASS' for row in report['cases'].values()) else 'FAIL';write(report)
    if report['result']=='FAIL':raise AssertionError('Failed independent gestures: '+', '.join(k for k,v in report['cases'].items() if v['status']!='PASS'))
    try:passed('All independent input journeys completed without uncaught page errors or fixture-network requests')
    except Exception:
        report['result']='FAIL';raise


def hosted(ctx,ext,manifest,report):
    from installed_worker import installed_worker
    _,base=installed_worker(ctx,manifest,timeout=18000)
    report['installedVersion']=manifest['version']
    p0=ctx.new_page();p0.goto(base+'workspace-picker.html#companion');p0.evaluate(w.SEED,base64.b64encode(w.slides()).decode());seed(p0)
    def disk(path=w.BOARD):return p0.evaluate('''async path=>{const db=await RevWorkspaceCore.Database.open();try{const m=await RevWorkspaceCore.Manager.open(db);return (await m.read(path)).scene}finally{db.db.close()}}''',path)
    page=ctx.new_page();page.bring_to_front();page.goto(w.HOST,wait_until='domcontentloaded',timeout=65000);w.native.await_native(page)
    ax=Ax(page);ax.find('Plan','tab',20);ax.find('Save status: Saved locally','button',20)
    expected={e['id'] for e in disk()['elements'] if not e.get('isDeleted')}
    eventually(lambda:{e['id'] for e in w.native.native_elements(page)}==expected,12);assert expected,'Hosted run needs a nonempty synthetic seed'
    report['hostedPage']={'title':page.title(),'url':page.url,'hostRootMounted':True,'loadedSyntheticSeed':True,'responseSource':'public network (not routed to a fixture)'}
    run(page,ax,disk,PARAM.out,report,lambda s:None,base,lambda ax:None)


class MacLongFixture:
    fit_native_window=True
    diagnose_native_boot=True
    def __init__(self, seed_fixture, run_fixture, *, native_settings=False):
        # The labeled resize driver overrides these two callbacks.
        self.seed,self.run_fixture=seed_fixture,run_fixture
        self.native_settings=native_settings;self.desktop_cdp=None

    def run(self,*args,**options):
        if self.native_settings:options['desktop_cdp']=self.desktop_cdp
        return self.run_fixture(*args,**options)

    def configure_fixture_viewport(self,page,receipt):
        # Physical desktop metrics measured before any emulation. Keep the
        # raw world-space fixture coordinates and pixel oracles unchanged.
        # This lane tests CDP events, NOT physical desktop coordinates or HID.
        receipt['desktopFixture']={'stage':'configure','nativeCanvasReady':True}
        if self.native_settings:
            # Keep both override and clear on one CDP owner. Don't allow
            # Playwright to cache a fictitious viewport for native screenshots.
            if self.desktop_cdp is None:self.desktop_cdp=page.context.new_cdp_session(page)
            set_cdp_viewport(self.desktop_cdp,DESKTOP_VIEWPORT)
        else:page.set_viewport_size(DESKTOP_VIEWPORT)
        seen=eventually(lambda:page.evaluate("""(v)=>{
          const c=document.querySelector('.excalidraw canvas');
          if(innerWidth!==v.width||innerHeight!==v.height||!c||!c.getBoundingClientRect().height)
            return null;
          return [innerWidth,innerHeight,outerWidth,outerHeight];
        }""",DESKTOP_VIEWPORT),7)
        receipt['desktopFixture'].update(stage='ready',contentSize=seen[:2],
            windowSize=seen[2:],emulatedForCDP=True)


@contextmanager
def mac_desktop_context(pw, profile, ext, report):
    # The native/HID lane uses this same exact headful process, but remains
    # separate. Here we do not compile the Swift helper or post macOS input.
    launcher=w.module('mac_standalone_launcher',HERE/'v081-macos-hid.py')
    if not launcher.runner_ok():
        raise RuntimeError('--mac-native-boot requires an official GitHub-hosted macOS runner')
    binary=Path(PARAM.browser).resolve(strict=True)
    if not binary.is_file() or not os.access(binary,os.X_OK) or not str(binary).endswith(launcher.CHROME_EXECUTABLES):
        raise RuntimeError('Expected a full headed Chrome/Chromium Mac app executable')
    profile.mkdir()
    phase=report['macLauncher']={'kind':'owned-standalone-CDP','stage':'start'}
    with tempfile.TemporaryFile() as log:
        proc=subprocess.Popen([str(binary),*launcher.chrome_flags(profile,ext)],
            stdin=subprocess.DEVNULL,stdout=log,stderr=log)
        try:
            phase['stage']='local-endpoint'
            endpoint=launcher.wait_for_debugging(profile,proc)
            phase['stage']='verify-owned-browser'
            browser=pw.chromium.connect_over_cdp(endpoint,timeout=18000)
            try:
                phase['chromeProduct']=launcher.prove_process(browser,proc,profile,ext)
                if len(browser.contexts)!=1 or not browser.contexts[0].pages:
                    raise RuntimeError('Expected one disposable Chrome context with the initial page')
                phase['stage']='fixture'
                yield browser.contexts[0]
                phase['stage']='complete'
            finally:
                browser.close()
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:proc.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    proc.kill();proc.wait(timeout=5)


@contextmanager
def persistent_context(pw,profile,opts):
    ctx=pw.chromium.launch_persistent_context(profile,**opts)
    try:yield ctx
    finally:ctx.close()


def main(*,native_settings=False):
    global PARAM
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('--zip',type=Path,required=True);a.add_argument('--digest',required=True);a.add_argument('--browser',required=True);a.add_argument('--version',default='0.8.1');a.add_argument('--out',type=Path,required=True)
    a.add_argument('--headed',action='store_true',help='Use the real GUI browser for this Playwright input lane.');
    a.add_argument('--mac-native-boot',action='store_true',help='Official macOS CI: boot the actual headful native window, then calibrate the long-form CDP fixture viewport. Does not send HID input.')
    a.add_argument('--hosted',action='store_true');a.add_argument('--installed',action='store_true',help='Compatibility flag. This suite always installs the supplied ZIP.');a.add_argument('--only','--cases',dest='only',help='Comma-separated case names; unknown or repeated labels fail');a.add_argument('--baseline',action='store_true',help='Run v0.8.0 control assertions instead of v0.8.1 acceptance.')
    PARAM=a.parse_args();PARAM.out=PARAM.out.resolve();PARAM.out.mkdir(parents=True,exist_ok=True)
    if PARAM.mac_native_boot and (not PARAM.headed or PARAM.hosted):
        a.error('--mac-native-boot requires --headed with the offline installed fixture')
    PARAM.cases=PARAM.only.split(',') if PARAM.only else ['control-native-pointer-create-save','v080-control-existing-behavior'] if PARAM.baseline else [k for k in TESTS if not k.startswith('v080-')]
    unknown=set(PARAM.cases)-set(TESTS)
    if unknown:a.error('unknown case name(s): '+', '.join(sorted(unknown)))
    if len(PARAM.cases)!=len(set(PARAM.cases)):a.error('duplicate case names')
    assert __debug__ and hashlib.sha256(PARAM.zip.read_bytes()).hexdigest()==PARAM.digest
    report={'version':PARAM.version,'sha256':PARAM.digest,'surface':('Live hosted excalidraw.com; actual MV3 package and OPFS' if PARAM.hosted else 'Offline synthetic host; real pinned official Excalidraw renderer, installed MV3 package, service worker, isolated content scripts and OPFS'),'mode':'installed','passed':[],'cases':{},'result':'BLOCKED'};write(report)
    try:
        with tempfile.TemporaryDirectory(prefix='exr081-review-') as td,sync_playwright() as pw:
            ext=Path(td).resolve()/'extension';m=w.native.unpack(PARAM.zip,ext,PARAM.version)
            opts={'viewport':DESKTOP_VIEWPORT,'screen':{'width':1920,'height':1250},'executable_path':PARAM.browser,'headless':not PARAM.headed,'accept_downloads':True,'ignore_default_args':['--disable-extensions'],
                  'args':['--disable-dev-shm-usage','--force-renderer-accessibility','--site-per-process','--disable-extensions-except='+str(ext),'--load-extension='+str(ext)]}
            profile=Path(td).resolve()/'profile'
            launch=(mac_desktop_context(pw,profile,ext.resolve(),report) if PARAM.mac_native_boot
                    else persistent_context(pw,profile,opts))
            with launch as ctx:
                report['installIsolation']=w.verify_launch_profile(ctx,profile,ext)
                if PARAM.mac_native_boot:
                    from installed_worker import warm_owned_posix_worker
                    ref=warm_owned_posix_worker(ctx,ext,m,report)
                report['browser']=ctx.pages[0].evaluate('navigator.userAgent');write(report)
                if PARAM.hosted:hosted(ctx,ext,m,report)
                elif PARAM.mac_native_boot:
                    w.exercise(ctx,ext,m,report,PARAM.out,True,MacLongFixture(seed,run,native_settings=native_settings),
                               verified_installed_ref=ref)
                else:w.exercise(ctx,ext,m,report,PARAM.out,True,sys.modules[__name__])
    except Exception as ex:
        if report['result']!='FAIL':report['result']='BLOCKED'
        info=str(ex); relevant=[ln.strip() for ln in info.splitlines() if ('FATAL:' in ln or 'socket() failed' in ln)];report['runnerObservation']=(info.splitlines()[0]+'; '+'; '.join(dict.fromkeys(relevant)))[:790] if relevant else info.split('Call log:')[0][:790];write(report);print(report['result'],report['runnerObservation'],flush=True);return 1
    write(report);return 0 if report['result']=='PASS' else 1

if __name__=='__main__':sys.exit(main(native_settings=True))
