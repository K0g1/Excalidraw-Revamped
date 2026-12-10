#!/usr/bin/env python3
"""Render the real production workspace UI over the live editor using synthetic storage.

This independent visual check is not evidence of an installed extension or local disk I/O.
"""
import argparse, os, json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from live import Ax, Report, URL, blank, rectangle, eventually

def scene():
    s=blank();docs=[('Capture','Notice the starting point',480,255,'#dbe4ff'),('Connect','Group related ideas',735,350,'#d3f9d8'),('Revisit','Choose the next thread',485,465,'#fff3bf')]
    for i,(title,sub,x,y,bg) in enumerate(docs):
        root=rectangle(i);root.update(id=f'box-{i}',width=193,height=86,x=x,y=y,backgroundColor=bg,strokeColor='#495057',roundness={'type':3},roughness=1,strokeWidth=1);s['elements'].append(root)
        for j,(label,size,t,color) in enumerate([(title,22,12,'#212529'),(sub,14,50,'#495057')]):
            e=rectangle(i*20+j+50);e.update(id=f'text-{i}-{j}',type='text',x=x+15,y=y+t,width=177,height=size*1.25,text=label,originalText=label,fontSize=size,fontFamily=1,autoResize=False,textAlign='left',verticalAlign='top',containerId=None,lineHeight=1.25,strokeColor=color);s['elements'].append(e)
    return s

def main(args):
    out=Path(args.output);out.mkdir(exist_ok=True,parents=True);r=Report(out);d=Path(args.extension);r.metadata['mode']='Live native editor and actual workspace UI components; synthetic storage adapter (not the installed extension or OS folder picker)';
    blankJ=json.dumps(blank());demo=json.dumps(scene());
    with sync_playwright() as pw:
        kw={'executable_path':args.browser,'headless':True,'args':['--disable-dev-shm-usage']};
        if args.proxy_env:kw['proxy']={'server':os.environ['HTTPS_PROXY']}
        b=pw.chromium.launch(**kw);p=b.new_page(ignore_https_errors=args.proxy_env,viewport={'width':1380,'height':875});c=p.context.new_cdp_session(p);ax=Ax(p);p.goto(URL,wait_until='domcontentloaded',timeout=90000);p.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=90000)
        frame=c.send('Page.getFrameTree')['frameTree']['frame']['id'];ctx=c.send('Page.createIsolatedWorld',{'frameId':frame,'worldName':'rev-visual-test'})['executionContextId'];
        def ev(src):
            z=c.send('Runtime.evaluate',{'expression':src,'contextId':ctx,'awaitPromise':True,'returnByValue':True});
            if 'exceptionDetails'in z:raise ValueError(z['exceptionDetails'].get('exception',{}).get('description','Failed')[:300]);
            return z['result'].get('value')
        for n in ['editor-core.js','editor-main.js']:p.evaluate((d/n).read_text())
        for n in ['editor.js','keyboard.js','ui-theme.js']:ev((d/n).read_text())
        p.add_style_tag(content=(d/'styles.css').read_text());
        ev('''(()=>{const names=['Reading','Field notes.excalidraw','Research map.excalidraw','Sketchbook.excalidraw'];const meta=new Map();const rows=names.map((n,i)=>({name:n,path:n,kind:i?'file':'directory'}));const s={activeId:null,workspaces:async()=>s.activeId?[{id:'qa',name:'Studio notebook',active:true}]:[],list:async dir=>dir?[]:rows,search:async q=>rows.filter(x=>(x.name.toLowerCase()).includes(q.toLowerCase())),read:async path=>({scene:path==='Research map.excalidraw'?DEMO:BLANK,revision:'synthetic-v1'}),save:async()=>({revision:'synthetic-v2'}),changed:async()=>false,getMeta:async(k,f)=>meta.has(k)?meta.get(k):f,setMeta:async(k,v)=>meta.set(k,v),getDraft:async()=>null,clearDraft:async()=>{},keepDraft:async()=>{},permission:async()=> 'granted',pick:async()=>{s.activeId='qa';return s},use:async()=>s,listTrash:async()=>[]};Object.defineProperty(window,'RevWorkspace',{value:{open:async()=>s}})})()'''.replace('DEMO',demo).replace('BLANK',blankJ));ev((d/'app.js').read_text());
        def snap(file):p.wait_for_timeout(350);p.screenshot(path=str(out/(file+'.png')),timeout=25000);return file+'.png'
        def onboarding():ax.find('Choose folder','button');return snap('onboarding')
        r.run('onboarding_appearance',onboarding)
        def settings():ax.click('Keyboard shortcuts','button');ax.click('Find a command',['textbox','searchbox']);p.keyboard.type('connected shape');ax.find('Remap Add a connected shape right','button',6,True);v=snap('shortcuts');ax.click('Done','button');return v
        r.run('searchable_shortcuts',settings)
        def workspace():ax.click('Choose folder','button');ax.click('Research map','treeitem',10,True);p.keyboard.press('Enter');ax.find('Research map','tab',12,True);p.wait_for_timeout(1100);sc=ev('RevEditor.getElements("primary")');assert len(sc)==9,sc;return snap('workspace-light')
        r.run('workspace_light',workspace)
        def promo():
            items=[a for a in p.get_by_text('Try Excalidraw+',exact=True).all() if a.is_visible()];share=p.get_by_role('button',name='Share',exact=True);assert not items and share.count()>0 and share.first.is_visible(),'Trial or Share visibility incorrect';return {'visible_native_share':True,'visible_trial':False,'native_layers':p.locator('.excalidraw canvas').count()}
        r.run('live_promotional_ui',promo)
        def dark():
            # Alt+Shift+D is not guessed: use native Excalidraw's public command
            # palette / hamburger theme control if the live app exposes one.
            menu=p.locator('button[data-testid="main-menu-trigger"]');menu.click();p.wait_for_timeout(150);available=ax.names(['button','menuitem','radio','menuitemradio','switch']);found=[n for n in available if 'dark' in n.lower()];assert found,{'theme_controls':available[-35:]};ax.click(found[0],['button','menuitem','radio','menuitemradio','switch']);p.keyboard.press('Escape');eventually(lambda:p.locator('#exr-shell').get_attribute('data-theme')=='dark',6);return snap('workspace-dark')
        r.run('workspace_dark',dark);r.run('theme_rerender_promo',promo);r.flush();b.close();return all(v['status']=='pass' for v in r.cases.values())
if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--extension',required=True);a.add_argument('--browser',required=True);a.add_argument('--output',required=True);a.add_argument('--proxy-env',action='store_true');sys.exit(0 if main(a.parse_args()) else 1)
