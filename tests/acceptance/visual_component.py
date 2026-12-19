#!/usr/bin/env python3
"""Render the real production workspace UI over the live editor using synthetic storage.

This independent visual check is not evidence of an installed extension or local disk I/O.
"""
import argparse, os, json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from live import Ax, Report, URL, blank, rectangle, eventually
from gestures import shortcut_workflow,tab_workflow,multiselect_drag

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
        for n in ['editor.js','keyboard.js','ui-theme.js','settings-studio.js']:ev((d/n).read_text())
        p.add_style_tag(content=(d/'styles.css').read_text());
        ev('''(()=>{const names=['Reading','Field notes.excalidraw','Research map.excalidraw','Sketchbook.excalidraw','Drop one.excalidraw','Drop two.excalidraw'];const meta=new Map();const rows=names.map((n,i)=>({name:n,path:n,kind:i?'file':'directory'}));const s={activeId:null,activeName:'Studio notebook',workspaces:async()=>s.activeId?[{id:'qa',name:'Studio notebook',active:s.activeId==='qa'},{id:'other',name:'Second notebook',active:s.activeId==='other'}]:[],list:async dir=>s.activeId==='other'?[{path:'Only board.excalidraw',name:'Only board.excalidraw',kind:'file'}]:rows.filter(x=>(x.path.includes('/')?x.path.split('/').slice(0,-1).join('/'):'')===(dir||'')),move:async(p,to)=>{const e=rows.find(x=>x.path===p);if(!e)throw Error('Missing synthetic file');e.path=(to?to+'/':'')+e.name;return {path:e.path}},search:async q=>rows.filter(x=>(x.name.toLowerCase()).includes(q.toLowerCase())),read:async path=>({scene:path==='Research map.excalidraw'?DEMO:BLANK,revision:'synthetic-v1'}),save:async()=>({revision:'synthetic-v2'}),changed:async()=>false,getMeta:async(k,f)=>meta.has(s.activeId+'/'+k)?meta.get(s.activeId+'/'+k):f,setMeta:async(k,v)=>meta.set(s.activeId+'/'+k,v),getDraft:async()=>null,clearDraft:async()=>{},keepDraft:async()=>{},permission:async()=> 'granted',pick:async()=>{s.activeId='qa';return s},use:async(id)=>{s.activeId=id;s.activeName=id==='other'?'Second notebook':'Studio notebook';return s},listTrash:async()=>[]};Object.defineProperty(window,'RevWorkspace',{value:{open:async()=>s}})})()'''.replace('DEMO',demo).replace('BLANK',blankJ));ev((d/'app.js').read_text());
        def snap(file):p.wait_for_timeout(350);p.screenshot(path=str(out/(file+'.png')),timeout=25000);return file+'.png'
        def onboarding():ax.find('Choose folder','button');return snap('onboarding')
        r.run('onboarding_appearance',onboarding)
        def settings():ax.click('Keyboard shortcuts','button');ax.click('Find a command',['textbox','searchbox']);p.keyboard.type('connected shape');ax.find('Remap Add a connected shape right','button',6,True);v=snap('shortcuts');ax.click('Done','button');return v
        r.run('searchable_shortcuts',settings)
        r.run('user_shortcut_conflict_remap_reset',lambda:shortcut_workflow(p,ax))
        def workspace():ax.click('Choose folder','button');ax.find('Research map','treeitem',10,True);p.wait_for_timeout(300);ax.click('Research map','treeitem',6,True);p.keyboard.press('Enter');p.wait_for_timeout(900);print('UI post-open tabs:',ax.names(['tab']),flush=True);ax.find('Research map','tab',6,True);p.wait_for_timeout(1100);sc=ev('RevEditor.getElements("primary")');assert len(sc)==9,sc;return snap('workspace-light')
        r.run('workspace_light',workspace)
        def promo():
            items=[a for a in p.get_by_text('Try Excalidraw+',exact=True).all() if a.is_visible()];name=p.locator('.excalidraw button').evaluate_all("""bs=>bs.filter(b=>[b.getAttribute('aria-label'),b.getAttribute('title'),b.innerText,b.getAttribute('data-testid')].some(x=>x&&/share|live collaboration|collab-button/i.test(x))&&b.getClientRects().length>0).map(b=>[b.getAttribute('aria-label'),b.title,b.getAttribute('data-testid'),b.innerText])""");print('Share candidates / trial',name,len(items),flush=True);assert not items and bool(name),'Trial or Share visibility incorrect';return {'visible_native_share':True,'visible_trial':False,'native_layers':p.locator('.excalidraw canvas').count()}
        r.run('live_promotional_ui',promo)
        def dark():
            # Alt+Shift+D is not guessed: use native Excalidraw's public command
            # palette / hamburger theme control if the live app exposes one.
            menu=p.locator('button[data-testid="main-menu-trigger"]');menu.click();p.wait_for_timeout(150);available=ax.names(['button','menuitem','radio','menuitemradio','switch']);found=[n for n in available if 'dark' in n.lower()];assert found,{'theme_controls':available[-35:]};ax.click(found[0],['button','menuitem','radio','menuitemradio','switch']);p.keyboard.press('Escape');eventually(lambda:p.locator('#exr-shell').get_attribute('data-theme')=='dark',6);return snap('workspace-dark')
        r.run('workspace_dark',dark);r.run('theme_rerender_promo',promo)
        def return_workspace():
            ax.click('Workspace folders','button');ax.click('Second notebook',['menuitem','menuitemradio','menuitemcheckbox','button']);ax.find('Only board','treeitem',7,True)
            ax.click('Workspace folders','button');ax.click('Studio notebook',['menuitem','menuitemradio','menuitemcheckbox','button']);ax.find('Research map','treeitem',7,True)
        r.run('pin_reorder_switch_and_restore_tabs',lambda:tab_workflow(p,ax,['Research map','Field notes','Sketchbook'],return_workspace))
        # Leave the original geometry/one-tab conditions for the later loss regressions.
        for other in ('Field notes','Sketchbook'):
            if other in ax.names(['tab']):
                ax.click(other,'tab',button='right')
                if 'Unpin tab' in ax.names(['menuitem','menuitemradio','menuitemcheckbox']):
                    ax.click('Unpin tab',['menuitem','menuitemcheckbox','menuitemradio']);ax.click(other,'tab',button='right')
                ax.click('Close tab',['menuitem','button']);p.wait_for_timeout(330)
                if 'Close pinned tab?' in ax.names(['dialog']):ax.click('Close tab','button');p.wait_for_timeout(190)
        def moved():
            return ev('RevWorkspace.open().then(async s=>{const a=await s.list("Reading"),r=await s.list("");return a.filter(x=>x.name.startsWith("Drop ")).length===2&&!r.some(x=>x.name.startsWith("Drop "));})')
        r.run('native_two_file_multiselect_and_drag_in_fixture',lambda:multiselect_drag(p,ax,'Drop one','Drop two','Reading',moved))
        def area_draw():
            cv=p.locator('.excalidraw canvas.interactive, .excalidraw canvas').last;bb=cv.bounding_box();assert bb
            x=int(bb['x']+bb['width']*.25);y=int(bb['y']+bb['height']*.55);p.mouse.click(x,y);p.keyboard.press('r');p.mouse.move(x+25,y+11);p.mouse.down();p.mouse.move(x+95,y+89,steps=8);p.mouse.up();p.keyboard.press('Escape');p.wait_for_timeout(220)
        def geo():return [(e['id'],e['type'],e['x'],e['y'],e['width'],e['height']) for e in ev('RevEditor.getElements("primary")') if not e.get('isDeleted')]
        def trigger(note):ax.click(note,'treeitem',7,True);p.keyboard.press('Enter')
        def protect(note):
            count_before=len(geo());area_draw();before=geo();assert len(before)>count_before,(count_before,len(before));trigger(note);ax.find('Keep the current drawing?','dialog',7);ax.click('Cancel','button');p.wait_for_timeout(200);assert geo()==before,'Unlinked native geometry changed after cancellation';return {'native_elements_preserved_on_cancel':len(before),'new_rectangle_verified':True}
        def close_gate():
            ax.click('Close Research map','button');eventually(lambda:len(ax.names(['tab']))==0);return protect('Research map')
        r.run('closing_final_tab_protects_future_unlinked_drawing',close_gate)
        def switch_gate():
            # Reopen a known board; test-confirm discarding only the synthetic test shape.
            trigger('Research map');
            try:ax.click('Open without saving','button',2)
            except Exception:pass
            ax.find('Research map','tab',7,True);ax.click('Workspace folders','button');ax.click('Second notebook',['menuitem','menuitemradio','menuitemcheckbox','button']);ax.find('Only board','treeitem',7,True);return protect('Only board')
        r.run('empty_workspace_protects_unlinked_drawing',switch_gate);r.flush();b.close();return all(v['status']=='pass' for v in r.cases.values())
if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--extension',required=True);a.add_argument('--browser',required=True);a.add_argument('--output',required=True);a.add_argument('--proxy-env',action='store_true');sys.exit(0 if main(a.parse_args()) else 1)
