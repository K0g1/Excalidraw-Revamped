#!/usr/bin/env python3
"""Independent v0.8.1 user journeys on an installed release ZIP, not injected commands.

Default: offline pinned official React/Excalidraw renderer, synthetic excalidraw.com
host, actual MV3 worlds, worker, preference storage, workspace transport and OPFS.
--hosted instead loads the actual public excalidraw.com app in a disposable profile.
No user data. The test seeds synthetic drawings/preferences and observes native state;
all user-visible actions under evaluation are Playwright keyboard/pointer interactions.
"""
import argparse, base64, hashlib, importlib.util, json, os, re, sys, tempfile, time, traceback
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from live import Ax, eventually, blank, rectangle

HERE=Path(__file__).resolve().parent
s=importlib.util.spec_from_file_location('v081_renderer',HERE/'v07-workflow.py')
w=importlib.util.module_from_spec(s);s.loader.exec_module(w)
N=w.native.NATIVE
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

def seed(store):
    # First render really resumes a pre-existing drawing through workspace RPC.
    store.evaluate('''async ([path,s])=>{const db=await RevWorkspaceCore.Database.open();try{const m=await RevWorkspaceCore.Manager.open(db),old=await m.read(path);await m.save(path,s,old.revision)}finally{db.db.close()}}''',[w.BOARD,scene(board(True,True))])

class Session:
    def __init__(self,p,ax,disk,out,report,prefs):self.p=p;self.ax=ax;self.disk=disk;self.out=out;self.report=report;self.store=prefs;self.mod='Meta' if p.evaluate("/Mac/.test(navigator.platform)") else 'Control'
    def state(self):return self.p.evaluate('()=>{const a='+N+', s=a.getAppState();return {selected:Object.keys(s.selectedElementIds).filter(i=>s.selectedElementIds[i]),zoom:s.zoom.value,x:s.scrollX,y:s.scrollY,ox:s.offsetLeft,oy:s.offsetTop,width:s.width,height:s.height,zen:s.zenModeEnabled,tool:s.activeTool.type}}')
    def els(self):return {e['id']:e for e in w.native.native_elements(self.p)}
    def key(self,ch):self.p.keyboard.press(ch.replace('Mod',self.mod))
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
    q.prefs();q.load(board());q.pick('map-root');q.key('Mod+Alt+ArrowRight')
    edges=eventually(lambda:[e for e in q.els().values() if e['type']=='arrow'],5);assert len(edges)==1
    e=edges[0];id=e['id'];target=e['endBinding']['elementId'];assert e['startBinding']['elementId']=='map-root'
    eventually(lambda:q.selected(id),4)
    q.key('Enter');area=q.p.locator('textarea.excalidraw-wysiwyg');area.wait_for(timeout=4500)
    q.p.keyboard.insert_text('enables Ω');q.key('Escape');area.wait_for(state='detached',timeout=4500)
    assert eventually(lambda:any(v.get('originalText')=='enables Ω' and v.get('containerId')==id for v in q.els().values()),6)
    q.key('Tab');eventually(lambda:q.selected(target),4);q.key('Shift+Tab');eventually(lambda:q.selected(id),4)
    q.key('Shift+Tab');eventually(lambda:q.selected('map-root'),4);q.key('Tab');eventually(lambda:q.selected(id),4)
    q.shot('arrow-label-route');return {'trustedKeys':['Mod+Alt+Right','Enter','Escape','Tab','Shift+Tab','Shift+Tab','Tab'],'savedArrowLabel':'enables Ω','linksStayedBound':True}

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

def node_value(q,name,role,body):
    n=q.field(name,role);c=q.ax.c;o=c.send('DOM.resolveNode',{'backendNodeId':n['backendDOMNodeId']})['object']['objectId']
    try:return c.send('Runtime.callFunctionOn',{'objectId':o,'functionDeclaration':'function(){'+body+'}','returnByValue':True})['result'].get('value')
    finally:c.send('Runtime.releaseObject',{'objectId':o})

def choose(q,name,label):
    values=node_value(q,name,'combobox','return [...this.options].map(v=>v.textContent)');i=values.index(label)
    node=q.field(name,'combobox');q.ax.c.send('DOM.focus',{'backendNodeId':node['backendDOMNodeId']})
    q.key('Home')
    for _ in range(i):q.key('ArrowDown')
    q.key('Tab');q.paint()
    assert node_value(q,name,'combobox','return this.selectedOptions[0].textContent')==label

def eq_button(q,name,state):return any(v.get('name')=='pressed' and v['value'].get('value') in (state,str(state).lower()) for v in q.field(name,'button').get('properties',[]))

@register('settings-search-preview-real-shape')
def preview(q):
    q.prefs();q.load(board());q.settings();q.ui('Search settings','searchbox');q.p.keyboard.insert_text('no matches for blueprint 721');q.field('No matching settings.','StaticText')
    q.key('Escape');q.ui('Search settings','searchbox');q.p.keyboard.insert_text('protect connections');q.field('Protect connections when moving shapes','checkbox');q.key('Escape')
    q.ui('Default shape');choose(q,'Shape type','Diamond');q.set_text('Width (px)',218,'spinbutton');q.set_text('Height (px)',96,'spinbutton');q.set_text('Default fill hex','#f3da92');choose(q,'Fill pattern','Solid')
    q.set_text('Default stroke hex','#3f4572');q.set_text('Connector width (px)',5,'spinbutton')
    # Re-anchor the visible preview after scrolling across fields.
    q.ui('Default shape');q.field('Default shape preview','image');q.shot('shape-preview');q.ui('Done');q.pick('map-root');q.key('Mod+Enter')
    els=eventually(lambda:q.els() if len(q.els())>2 else None,6);kid=next(e for id,e in els.items() if id not in ('map-root','manual-peer'))
    assert (kid['type'],kid['width'],kid['height'],kid['backgroundColor'],kid['strokeColor'],kid['fillStyle'])==('diamond',218,96,'#f3da92','#3f4572','solid'),kid
    q.key('Mod+ArrowRight');edge=eventually(lambda:next((v for v in q.els().values() if v['type']=='arrow'),None),5);assert edge['strokeWidth']==5
    q.shot('configured-shape-on-canvas');return {'emptySearch':True,'queryFoundCheckbox':True,'previewFoundInAX':True,'createdDimensions':[218,96],'fill':'#f3da92','stroke':'#3f4572','newArrowWidth':5}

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
    original=q.p.viewport_size
    try:
        q.p.set_viewport_size({'width':420,'height':735});q.paint();q.ui('Appearance');q.shot('settings-narrow')
        r=node_value(q,'Done','button',"const a=this.closest('.studio').getBoundingClientRect(),b=this.getBoundingClientRect();return [a.left,a.right,a.top,a.bottom,b.right,b.bottom,innerWidth,innerHeight]")
        assert r[0]>=-1 and r[1]<=r[6]+1 and r[2]>=-1 and r[3]<=r[7]+1 and r[4]<=r[6]+1 and r[5]<=r[7]+1,r
    finally:q.p.set_viewport_size(original);q.paint()
    q.ui('Done');assert before=={k:(v['backgroundColor'],v['strokeColor']) for k,v in q.els().items()}
    return {'presets':len(labels),'distinctObservedLightDarkPairs':len(vis),'labels':labels,'darkOnlyOverride':'#272331','drawingColorsUnchanged':True,'toggleKeyboardAccessible':True,'pillAndThumbPx':measure[1:4]+measure[5:],'narrowViewport':[420,735]}

@register('backup-success-cancel-and-invalid-version')
def backup(q):
    q.prefs({'defaultWidth':194,'defaultHeight':84});q.load(board());q.settings();q.ui('Import & export')
    with q.p.expect_download(timeout=6000) as d:q.ui('Export settings')
    raw=Path(d.value.path()).read_text();doc=json.loads(raw);assert set(doc)=={'format','version','sections'} and doc['version']==1
    assert set(doc['sections'])=={'preferences','shortcuts','themes'} and doc['sections']['preferences']['settings']['defaultWidth']==194
    assert not any(s in raw for s in ('manual-peer','map-root',w.BOARD,'Workflow'))
    def upload(data):
        with q.p.expect_file_chooser(timeout=4500) as f:q.ui('Import settings')
        f.value.set_files({'name':'preferences.json','mimeType':'application/json','buffer':json.dumps(data).encode()});q.paint()
    prior=q.read_stored(PROFILE);upload({**doc,'version':999});q.field('Choose a version 1 Excalidraw Revamped settings file.','StaticText');assert q.read_stored(PROFILE)==prior
    doc['sections']['preferences']['settings']['defaultWidth']=289;upload(doc);q.field('Apply imported settings','button');assert q.read_stored(PROFILE)==prior;q.ui('Cancel import');assert q.read_stored(PROFILE)==prior
    upload(doc);q.ui('Apply imported settings');eventually(lambda:q.read_stored(PROFILE)['settings']['defaultWidth']==289,6)
    q.ui('Done');return {'versioned':True,'allThreeSections':True,'excludesDrawingData':True,'unknownVersionRejected':True,'cancelPreservedPrior':True,'appliedWidth':289}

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
    q.prefs({'autoFitTyping':True,'autoFitAfterEdit':False,'fitMaxWidthEm':12,'fitPaddingEm':.6});es=board(True);es[0].update(width=86,height=34);es[-1].update(x=434,y=303,width=62,height=26)
    q.load(es);q.pick('map-root');pre=q.els()['map-root'];q.key('Enter');txt=focus_input(q,'textarea.excalidraw-wysiwyg');q.paint();cx,cy=pre['x']+pre['width']/2,pre['y']+pre['height']/2
    q.p.evaluate('''()=>{const a='''+N+''';window.__qaPaints=[];const loop=()=>{const t=document.querySelector('textarea.excalidraw-wysiwyg');const box=a.getSceneElements().find(v=>v.id==='map-root');if(t&&box){window.__qaPaints.push([t.value.length,box.x+box.width/2,box.y+box.height/2,box.width,box.height]);requestAnimationFrame(loop)}};loop()}''')
    txt.press('End');q.p.keyboard.insert_text(' one two three four five.');txt.press('End');txt.press_sequentially(' The second line with symbols.',delay=40);q.paint();val=txt.input_value();q.key('Mod+Enter');txt.wait_for(state='detached',timeout=4500);q.paint();frames=q.p.evaluate('window.__qaPaints');assert len(frames)>=6
    error=max(((a-cx)**2+(b-cy)**2)**.5 for _,a,b,_,_ in frames);assert error<.1,{'maxCenterDelta':error,'sample':frames[::max(1,len(frames)//8)]}
    after=q.els();label=next(v for v in after.values() if v.get('containerId')=='map-root');assert label['originalText']==val
    assert after['map-root']['width']!=pre['width'] or after['map-root']['height']!=pre['height']
    (q.out/'typing-frames.json').write_text(json.dumps(frames));return {'paintSamples':len(frames),'maximumCenterDisplacementPx':error,'editedTextRetained':True,'resized':True}

@register('arrow-protection-and-direct-edit')
def protection(q):
    q.prefs({'protectConnections':True})
    # A synthetic mixed selection is setup; dragging, Undo, selecting its arrow and
    # native label editing are genuine user actions. One guard must not freeze arrows.
    es=board(edge=True);q.load(es);w.native.select_native(q.p,['map-root','reference-edge']);q.paint()
    start=q.els()['map-root'];q.drag((start['x']+60,start['y']+25),(start['x']+40,start['y']+115));moved=q.els()
    assert moved['map-root']['y']-start['y']>70
    edge=moved['reference-edge'];assert edge['startBinding']['elementId']=='map-root' and edge['endBinding']['elementId']=='manual-peer'
    q.key('Mod+z');eventually(lambda:abs(q.els()['map-root']['y']-start['y'])<.05,5)
    w.native.select_native(q.p,['reference-edge']);q.key('Enter');area=focus_input(q,'textarea.excalidraw-wysiwyg');q.p.keyboard.insert_text('manually editable');q.key('Escape');area.wait_for(state='detached',timeout=4500)
    assert any(v.get('containerId')=='reference-edge' and v.get('originalText')=='manually editable' for v in q.els().values())
    # Excalidraw's explicit point editor is Mod+double-click on a simple arrow.
    # Its middle vertex must remain editable even though a plain drag is guarded.
    es=board(edge=True);edge=es[-1];tail=edge['points'][-1];edge['points']=[[0,0],[.52*tail[0],.24*tail[1]],tail];q.load(es)
    it=q.els()['reference-edge'];px,py=it['points'][1];at=(it['x']+px*.55,it['y']+py*.55);q.click(*at);eventually(lambda:q.selected('reference-edge'),3)
    q.p.keyboard.down(q.mod)
    try:q.p.mouse.dblclick(*q.xy(*at))
    finally:q.p.keyboard.up(q.mod)
    eventually(lambda:q.p.evaluate('()=>!!'+N+'.getAppState().selectedLinearElement?.isEditing'),4)
    point=(it['x']+px,it['y']+py);q.drag(point,(point[0]+9,point[1]-40))
    updated=q.els()['reference-edge'];ux,uy=updated['points'][1];assert abs(updated['y']+uy-point[1])>20,(point,updated['points'])
    assert updated['startBinding']['elementId']=='map-root' and updated['endBinding']['elementId']=='manual-peer'
    q.key('Escape');return {'mixedSelectionMoved':True,'bothEndsStillBound':True,'nativeUndo':True,'arrowLabelEditable':True,'explicitMiddleVertexEditable':True}

@register('tab-fallback-and-escape-focus')
def tab_fallback(q):
    # Do not set focus or selection with JavaScript/CDP here. Click the actual
    # native canvas/shapes (and build one rectangle with the real drawing tool).
    q.close_settings();q.prefs();trace=[]
    def fixture(es):
        q.click(330,640);q.key('Escape');q.key('Escape');q.key('v')
        q.p.evaluate('es=>{const a='+N+';a.updateScene({elements:es,appState:{scrollX:0,scrollY:0,zoom:{value:1}},captureUpdate:"NEVER"})}',es)
        q.paint();q.click(330,640);q.paint()
    def remember():
        focused=q.p.evaluate('''()=>{window.__qaTabBefore=document.activeElement;return document.activeElement?.matches('.excalidraw,.excalidraw canvas.interactive')}''')
        assert focused,'the user action did not actually focus the native canvas'
    def ordinary(ch,escaped=False):
        remember()
        if escaped:q.key('Escape')   # intentionally no wait/read between Escape and Tab
        q.key(ch)
        focus=eventually(lambda:q.p.evaluate('''()=>{const f=document.activeElement;if(f===window.__qaTabBefore||f?.closest('.ConvertElementTypePopup'))return null;return {tag:f?.tagName,role:f?.getAttribute('role'),name:f?.getAttribute('aria-label'),shell:f?.id==='exr-shell'}}'''),3)
        assert not q.p.locator('.ConvertElementTypePopup').count(), 'Unclaimed canvas Tab re-opened upstream conversion instead of traversing focus'
        if escaped:assert q.state()['selected']==[],q.state()
        trace.append({'gesture':ch,'afterEscape':escaped,'actualFocus':focus})
    fixture([])
    for ch in ('Tab','Shift+Tab'):
        q.click(350,610);ordinary(ch)
    q.click(350,610);q.key('r');q.drag((505,295),(660,380));q.key('v')
    isolated=eventually(lambda:next((e['id'] for e in q.els().values() if e['type']=='rectangle'),None),4)
    for ch in ('Tab','Shift+Tab'):
        q.pick(isolated);ordinary(ch);assert q.els()[isolated]['type']=='rectangle'
    fixture(board());q.pick('map-root');q.key('Mod+Alt+ArrowRight');edge=eventually(lambda:next((v for v in q.els().values() if v['type']=='arrow'),None),5);kid=edge['endBinding']['elementId'];eventually(lambda:q.selected(edge['id']),4)
    q.key('Tab');eventually(lambda:q.selected(kid),4);ordinary('Tab');assert q.selected(kid)
    # Use a real route first to set a keyboard ring, then deselect immediately
    # before testing either direction. Stale ring must not select another item.
    for ch in ('Tab','Shift+Tab'):
        q.pick('map-root');q.key('Alt+f');eventually(lambda:q.selected(edge['id']),4);ordinary(ch,True)
    # WYSIWYG's genuine handling indents/outdents, rather than traversing a graph.
    q.pick(kid);q.key('Enter');field=q.p.locator('textarea.excalidraw-wysiwyg');field.wait_for(timeout=4500);q.p.keyboard.insert_text('native label')
    q.key('Tab');assert field.input_value()=='    native label';q.key('Shift+Tab');assert field.input_value()=='native label'
    q.key('Escape');field.wait_for(state='detached',timeout=4500);q.pick(kid);q.key('Alt+a');eventually(lambda:q.selected(edge['id']),4)
    return {'nativeFocusMoves':trace,'actualNewNativeRectangle':True,'nativeTextareaIndentOutdent':True,'legacyAltFAndA':True}


@register('v080-control-existing-behavior')
def baseline(q):
    q.prefs();q.load(board(True,True));q.pick('map-root');pre=set(q.els());q.key('Mod+Alt+ArrowRight');q.paint();q.p.wait_for_timeout(160);assert set(q.els())==pre
    q.key('Backquote');q.paint();assert q.els()['map-root']['type']=='rectangle'
    q.ui('Settings');q.field('Workspace settings','dialog');q.shot('baseline-settings-080');absent=not any(n=='Search settings' for n in q.ax.names(['searchbox','textbox']));assert absent
    q.key('Escape');return {'baselineDidNotCreateArrowOnNewChord':True,'backquoteDidNotConvertShape':True,'noStudioSearch':True}


def write(report):
    (PARAM.out/'observations.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')

def run(page,ax,disk,out,report,passed,reference,navigation_idle):
    store=next(p for p in page.context.pages if p.url.startswith(reference+'workspace-picker.html'))
    q=Session(page,ax,disk,out,report,store);q.p.set_default_timeout(6000)
    report['platform']=q.p.evaluate('navigator.platform');report['cases']={}
    for name in PARAM.cases:
        start=time.monotonic()
        try:
            result=TESTS[name](q);report['cases'][name]={'status':'PASS','observed':result};print('PASS',name,flush=True)
        except Exception as e:
            row=report['cases'][name]={'status':'FAIL','reason':str(e).split('Call log:')[0][:850],'location':traceback.format_exc().splitlines()[-4:]}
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
    worker=next((x for x in ctx.service_workers if x.url.startswith('chrome-extension://')),None) or ctx.wait_for_event('serviceworker',timeout=18000)
    base=worker.url.rsplit('/',1)[0]+'/';ident=worker.evaluate('()=>[chrome.runtime.id,chrome.runtime.getManifest().version]');assert ident==[urlsplit(base).hostname,manifest['version']]
    report['installedVersion']=ident[1]
    p0=ctx.new_page();p0.goto(base+'workspace-picker.html#companion');p0.evaluate(w.SEED,base64.b64encode(w.slides()).decode());seed(p0)
    def disk(path=w.BOARD):return p0.evaluate('''async path=>{const db=await RevWorkspaceCore.Database.open();try{const m=await RevWorkspaceCore.Manager.open(db);return (await m.read(path)).scene}finally{db.db.close()}}''',path)
    page=ctx.new_page();page.bring_to_front();page.goto(w.HOST,wait_until='domcontentloaded',timeout=65000);w.native.await_native(page)
    ax=Ax(page);ax.find('Plan','tab',20);ax.find('Save status: Saved locally','button',20)
    expected={e['id'] for e in disk()['elements'] if not e.get('isDeleted')}
    eventually(lambda:{e['id'] for e in w.native.native_elements(page)}==expected,12);assert expected,'Hosted run needs a nonempty synthetic seed'
    report['hostedPage']={'title':page.title(),'url':page.url,'hostRootMounted':True,'loadedSyntheticSeed':True,'responseSource':'public network (not routed to a fixture)'}
    run(page,ax,disk,PARAM.out,report,lambda s:None,base,lambda ax:None)


def main():
    global PARAM
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('--zip',type=Path,required=True);a.add_argument('--digest',required=True);a.add_argument('--browser',required=True);a.add_argument('--version',default='0.8.1');a.add_argument('--out',type=Path,required=True)
    a.add_argument('--hosted',action='store_true');a.add_argument('--installed',action='store_true',help='Compatibility flag. This suite always installs the supplied ZIP.');a.add_argument('--only','--cases',dest='only',help='Comma-separated case names; unknown or repeated labels fail');a.add_argument('--baseline',action='store_true',help='Run v0.8.0 control assertions instead of v0.8.1 acceptance.')
    PARAM=a.parse_args();PARAM.out=PARAM.out.resolve();PARAM.out.mkdir(parents=True,exist_ok=True)
    PARAM.cases=PARAM.only.split(',') if PARAM.only else ['control-native-pointer-create-save','v080-control-existing-behavior'] if PARAM.baseline else [k for k in TESTS if not k.startswith('v080-')]
    unknown=set(PARAM.cases)-set(TESTS)
    if unknown:a.error('unknown case name(s): '+', '.join(sorted(unknown)))
    if len(PARAM.cases)!=len(set(PARAM.cases)):a.error('duplicate case names')
    assert __debug__ and hashlib.sha256(PARAM.zip.read_bytes()).hexdigest()==PARAM.digest
    report={'version':PARAM.version,'sha256':PARAM.digest,'surface':('Live hosted excalidraw.com; actual MV3 package and OPFS' if PARAM.hosted else 'Offline synthetic host; real pinned official Excalidraw renderer, installed MV3 package, service worker, isolated content scripts and OPFS'),'mode':'installed','passed':[],'cases':{},'result':'BLOCKED'};write(report)
    try:
        with tempfile.TemporaryDirectory(prefix='exr081-review-') as td,sync_playwright() as pw:
            ext=Path(td)/'extension';m=w.native.unpack(PARAM.zip,ext,PARAM.version)
            opts={'viewport':{'width':1550,'height':940},'screen':{'width':1920,'height':1250},'executable_path':PARAM.browser,'headless':True,'accept_downloads':True,'ignore_default_args':['--disable-extensions'],
                  'args':['--disable-dev-shm-usage','--force-renderer-accessibility','--site-per-process','--disable-extensions-except='+str(ext),'--load-extension='+str(ext)]}
            ctx=pw.chromium.launch_persistent_context(Path(td)/'profile',**opts)
            try:
                report['browser']=ctx.pages[0].evaluate('navigator.userAgent');write(report)
                if PARAM.hosted:hosted(ctx,ext,m,report)
                else:w.exercise(ctx,ext,m,report,PARAM.out,True,sys.modules[__name__])
            finally:ctx.close()
    except Exception as ex:
        if report['result']!='FAIL':report['result']='BLOCKED'
        info=str(ex); relevant=[ln.strip() for ln in info.splitlines() if ('FATAL:' in ln or 'socket() failed' in ln)];report['runnerObservation']=(info.splitlines()[0]+'; '+'; '.join(dict.fromkeys(relevant)))[:790] if relevant else info.split('Call log:')[0][:790];write(report);print(report['result'],report['runnerObservation'],flush=True);return 1
    write(report);return 0 if report['result']=='PASS' else 1

if __name__=='__main__':sys.exit(main())
