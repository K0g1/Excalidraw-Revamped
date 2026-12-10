#!/usr/bin/env python3
"""Independent packaged-extension/live-Excalidraw checks. Uses only disposable profiles/files."""
import argparse, hashlib, json, os, re, statistics, subprocess, sys, tempfile, time, zipfile
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

URL='https://excalidraw.com/'

def blank():
    return {'type':'excalidraw','version':2,'source':'https://excalidraw.com','elements':[],'appState':{'viewBackgroundColor':'#ffffff'},'files':{}}

def rectangle(i):
    return {'id':f'qa-rect-{i}','type':'rectangle','x':(i%70)*30,'y':(i//70)*25,'width':22,'height':17,'angle':0,'strokeColor':'#1e1e1e','backgroundColor':'transparent','fillStyle':'solid','strokeWidth':1,'strokeStyle':'solid','roughness':0,'opacity':100,'groupIds':[],'frameId':None,'index':None,'roundness':None,'seed':i+1,'version':1,'versionNonce':i+1,'isDeleted':False,'boundElements':None,'updated':1,'link':None,'locked':False}

def material(path):
    return [e for e in json.loads(path.read_text())['elements'] if not e.get('isDeleted')]

def eventually(fn,timeout=12):
    t=time.monotonic();last=None
    while time.monotonic()-t<timeout:
        try:
            result=fn()
            if result: return result
        except Exception as ex: last=ex
        time.sleep(.12)
    raise AssertionError(str(last) if last else 'Condition not observed within '+str(timeout)+'s')

class Ax:
    """Read native accessibility tree, click a visible node by its real coordinates."""
    def __init__(self,pg): self.pg=pg; self.c=pg.context.new_cdp_session(pg)
    def nodes(self):
        return [n for n in self.c.send('Accessibility.getFullAXTree')['nodes'] if not n.get('ignored')]
    def find(self,names,roles=None,timeout=9,contains=False):
        if isinstance(names,str): names=[names]
        if isinstance(roles,str): roles=[roles]
        def seek():
            for n in self.nodes():
                role=n.get('role',{}).get('value'); name=n.get('name',{}).get('value','')
                if (not roles or role in roles) and any((s.casefold() in name.casefold() if contains else s.casefold()==name.casefold()) for s in names) and n.get('backendDOMNodeId'): return n
        return eventually(seek,timeout)
    def click(self,names,roles=None,timeout=9,contains=False,button='left'):
        node=self.find(names,roles,timeout,contains); b=node['backendDOMNodeId']; self.c.send('DOM.scrollIntoViewIfNeeded',{'backendNodeId':b}); quad=self.c.send('DOM.getBoxModel',{'backendNodeId':b})['model']['content']; x=sum(quad[::2])/4; y=sum(quad[1::2])/4
        self.pg.mouse.click(x,y,button=button); return node.get('name',{}).get('value','')
    def names(self,roles): return [n.get('name',{}).get('value','') for n in self.nodes() if n.get('role',{}).get('value') in roles]

class Report:
    def __init__(self,out): self.out=out;self.cases={};self.metadata={}; self.runtime={}
    def flush(self): (self.out/'observations.json').write_text(json.dumps({'metadata':self.metadata,'runtime':self.runtime,'cases':self.cases},indent=2)+'\n')
    def run(self,key,fn):
        start=time.perf_counter()
        try: evidence=fn(); self.cases[key]={'status':'pass','evidence':evidence}
        except Exception as e: self.cases[key]={'status':'fail','error':str(e).split('Call log:')[0][:300]}
        self.cases[key]['elapsed_ms']=round((time.perf_counter()-start)*1000,1);self.flush();print(key,self.cases[key]['status'],flush=True);return self.cases[key]['status']=='pass'
    def blocked(self,keys,why):
        for key in keys: self.cases.setdefault(key,{'status':'blocked','reason':why})
        self.flush()

def select_native_dir(path, timeout=16):
    """Type only into the transient chooser inside a disposable test X display."""
    def titles():
        p=subprocess.run(['xdotool','getactivewindow','getwindowname'],capture_output=True,text=True)
        return p.stdout.strip()
    eventually(lambda: bool(re.search(r'folder|directory|select a|choose a',titles(),re.I)) and 'excalidraw' not in titles().lower(),timeout)
    for args in [('key','ctrl+l'),('type','--clearmodifiers',str(path)),('key','Return')]: subprocess.run(['xdotool',*args],check=True);time.sleep(.25)
    time.sleep(.4)
    if re.search(r'folder|directory|select a|choose a',titles(),re.I) and 'excalidraw' not in titles().lower(): subprocess.run(['xdotool','key','Return'],check=True)

def root_bridge_audit(pg):
    v=pg.evaluate("""async () => {const h=document.querySelector('#exr-shell');const dbs=await indexedDB.databases();return {closed:!!h&&h.shadowRoot===null,globals:[typeof window.RevWorkspace,typeof window.RevKeyboard],databases:dbs.map(d=>d.name),bodyLeak:document.body.innerText.includes('qa-private-inactive-7d13'),htmlLeak:document.documentElement.outerHTML.includes('qa-private-inactive-7d13')};}""")
    assert v['closed'] and v['globals']==['undefined','undefined'] and not v['bodyLeak'] and not v['htmlLeak'] and not any(re.search('revamp|workspace',s or '',re.I) for s in v['databases']),v
    return v

def file_stats(pg):
    return pg.evaluate("""async () => {let times=[];for(let i=0;i<45;i++)times.push(await new Promise(r=>requestAnimationFrame(r)));let gaps=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);return {samples:gaps.length,median:gaps[Math.floor(gaps.length*.5)],p95:gaps[Math.floor(gaps.length*.95)],over_33ms:gaps.filter(x=>x>33).length,devicePixelRatio,viewport:[innerWidth,innerHeight]};}""")

def run(args):
    out=Path(args.output).resolve();out.mkdir(parents=True,exist_ok=True); report=Report(out)
    with tempfile.TemporaryDirectory(prefix='exr-independent-') as tmp:
        top=Path(tmp);provided=Path(args.extension).resolve();ext=provided
        if provided.is_file():
            report.metadata['artifact_sha256']=hashlib.sha256(provided.read_bytes()).hexdigest();ext=top/'unpacked';ext.mkdir()
            with zipfile.ZipFile(provided) as z:
                for i in z.infolist():
                    assert not i.filename.startswith('/') and '..' not in Path(i.filename).parts,'Invalid ZIP entry';z.extract(i,ext)
        assert (ext/'manifest.json').exists(),'manifest.json must be at archive root'
        manifest=json.loads((ext/'manifest.json').read_text());report.metadata.update(extension=manifest['name'],version=manifest['version'],target=URL,artifact_type='release ZIP' if provided.is_file() else 'unpacked directory')
        workspace=top/'boards';workspace.mkdir();stress=workspace/'Large folder';stress.mkdir(); (workspace/'Alpha.excalidraw').write_text(json.dumps(blank()));(workspace/'Beta.excalidraw').write_text(json.dumps(blank()));(workspace/'qa-private-inactive-7d13.excalidraw').write_text(json.dumps(blank()));
        for i in range(1000): (stress/f'Perf-{i:04d}.excalidraw').write_text(json.dumps(blank()))
        big=blank();big['elements']=[rectangle(i) for i in range(1500)];(workspace/'Large scene.excalidraw').write_text(json.dumps(big));
        with sync_playwright() as p:
            opts={'headless':not args.headed,'ignore_default_args':['--disable-extensions'],'args':['--disable-dev-shm-usage','--no-first-run',f'--disable-extensions-except={ext}',f'--load-extension={ext}'],'viewport':{'width':1440,'height':940},'device_scale_factor':1,'locale':'en-US'}
            if args.browser:opts['executable_path']=args.browser
            else:opts['channel']='chromium'
            if args.proxy_env:
                v=urlsplit(os.environ.get('HTTPS_PROXY','')); assert v.hostname; opts['proxy']={'server':f'{v.scheme}://{v.hostname}:{v.port}'};opts['ignore_https_errors']=True
                if v.username:opts['proxy'].update(username=v.username,password=v.password or '')
            c=p.chromium.launch_persistent_context(str(top/'profile'),**opts); pg=c.pages[0];ax=Ax(pg);pg.set_default_timeout(9000)
            report.metadata['runtime']=pg.evaluate('navigator.userAgent');report.flush()
            def native():
                r=pg.goto(URL,wait_until='domcontentloaded',timeout=90000);assert r and r.status==200 and pg.url.startswith(URL); pg.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=90000);return {'http':r.status,'title':pg.title(),'canvas_layers':pg.locator('.excalidraw canvas').count()}
            if not report.run('live_native_canvas',native): report.blocked(['extension_onboarding'],'Native host did not mount');c.close();return False
            def onboard():
                pg.locator('#exr-shell').wait_for(state='attached',timeout=18000);ax.find('Choose folder','button',12);pg.screenshot(path=str(out/'onboarding.png'));return 'Real extension host and visible Choose folder button on a fresh profile'
            if not report.run('installed_mv3_onboarding',onboard):report.blocked(['workspace_picker','filesystem','keyboard','splits','themes'],'Installed MV3 UI not present');c.close();return False
            report.run('host_origin_boundary_initial',lambda:root_bridge_audit(pg));
            def search_help():
                ax.click('Keyboard shortcuts','button');buttons=ax.names(['button']);texts=ax.names(['textbox','searchbox']);assert any(re.search('search|filter|command',n,re.I) for n in texts),texts;pg.keyboard.press('Escape');return {'filter_fields':texts,'button_count':len(buttons)}
            report.run('onboarding_shortcuts_search',search_help)
            if not args.headed:
                report.blocked(['workspace_picker','disk_autosave','external_changed','split_independence','performance'],'Native directory chooser must be tested in a disposable headed display');c.close();return False
            def select():
                ax.click('Choose folder','button'); q=eventually(lambda: next((t for t in c.pages if t.url.startswith('chrome-extension://') and t!=pg),None),12);q.wait_for_load_state('domcontentloaded');a=Ax(q);choices=a.names(['button']);print('Picker actions:',choices,flush=True);q.bring_to_front();a.click(['Choose folder','Select folder','Choose a folder','Select a folder','Open folder'],'button',8,True);select_native_dir(workspace);time.sleep(.6)
                # Chrome may present a browser-owned confirmation after the OS chooser.
                # Use only the emerging confirmation and focused extension-origin surface.
                if not q.is_closed():
                    try: axp=Ax(q);axp.click(['Allow','Continue','Confirm','Open workspace'],'button',1)
                    except Exception: pass
                eventually(lambda: any('Alpha' in n for n in ax.names(['treeitem'])),15); return {'expected_filename':'Alpha.excalidraw','synthetic_stress_files':1000}
            if not report.run('real_extension_origin_folder_picker',select):
                pg.screenshot(path=str(out/'picker-blocker.png'));report.blocked(['disk_autosave','split_independence','external_changed','large_workspace','round_trip'],'Could not grant a real synthetic disk folder; not substituting a fake handle');c.close();return False
            report.run('host_origin_boundary_mounted',lambda:root_bridge_audit(pg));
            def visible(label):
                try:return bool(ax.find(label,timeout=1.5))
                except Exception:return False
            def open_file(name): ax.click(name,'treeitem',8,True);pg.keyboard.press('Enter');pg.wait_for_timeout(800)
            def draw(target=pg,lo=(700,330),hi=(800,410)):
                target.mouse.click(690,295);target.keyboard.press('r');target.mouse.move(*lo);target.mouse.down();target.mouse.move(*hi,steps=5);target.mouse.up();target.keyboard.press('Escape')
            def autosave():
                open_file('Alpha');draw(); data=eventually(lambda:material(workspace/'Alpha.excalidraw'),14);assert any(e.get('type')=='rectangle' for e in data);return {'materials':len(data),'on_disk':True}
            report.run('disk_autosave',autosave)
            def no_promo():
                shell=pg.locator('body');assert not pg.get_by_text('Try Excalidraw+',exact=True).is_visible();assert pg.get_by_role('button',name='Share',exact=True).count() and pg.get_by_role('button',name='Share',exact=True).is_visible();return 'Rendered native canvas and Share retained; trial CTA not visible'
            report.run('native_share_and_promo',no_promo)
            pg.screenshot(path=str(out/'workspace-light.png'))
            def search_perf():
                t=time.perf_counter();ax.click('Search files',['searchbox','textbox','button']);pg.keyboard.type('Perf-0999');ax.find('Perf-0999','treeitem',15,True);dt=1000*(time.perf_counter()-t);pg.keyboard.press('Control+a');pg.keyboard.press('Backspace');pg.keyboard.press('Escape');return {'search_ms_including_trusted_input_and_AX_poll':round(dt,1),'synthetic_file_count':1000}
            report.run('thousand_file_search',search_perf)
            def large():
                t=time.perf_counter();open_file('Large scene');stats=file_stats(pg);stats['open_ms_including_800ms_settle']=round((time.perf_counter()-t)*1000,1);stats['source_elements']=1500;return stats
            report.run('large_scene_frame_sampling',large)
            pg.screenshot(path=str(out/'large-scene.png'))
            # Native unmodified importer, in a second fresh profile; no extension installed.
            def vanilla():
                assert material(workspace/'Alpha.excalidraw'),'No drawing to verify'; vanilla_opts={k:v for k,v in opts.items() if k not in ('ignore_default_args','args')}; v=p.chromium.launch_persistent_context(str(top/'vanilla'),**vanilla_opts);vp=v.pages[0]
                try:
                    vp.goto(URL,wait_until='domcontentloaded',timeout=90000);vp.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=90000);assert not vp.locator('#exr-shell').count();
                    with vp.expect_file_chooser(timeout=8000) as fc: vp.keyboard.press('Control+o')
                    fc.value.set_files(str(workspace/'Alpha.excalidraw'));vp.wait_for_timeout(1400);vp.screenshot(path=str(out/'unmodified-import.png'));n=vp.evaluate("""() => {const v=localStorage.getItem('excalidraw'); try {return (JSON.parse(v)||[]).filter(e=>!e.isDeleted&&e.type==='rectangle').length}catch{return 0}}""");assert n>0,'Unmodified host did not persist imported rectangle';return {'native_rectangles':n}
                finally:v.close()
            report.run('unmodified_excalidraw_import',vanilla)
            c.close();report.flush();return all(x['status']=='pass' for x in report.cases.values())

if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--extension',required=True);a.add_argument('--browser');a.add_argument('--output',required=True);a.add_argument('--headed',action='store_true');a.add_argument('--proxy-env',action='store_true',help='Explicit corporate test proxy only; accepts that proxy\'s test cert.');ar=a.parse_args();sys.exit(0 if run(ar) else 1)
