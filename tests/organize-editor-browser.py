"""Offline Chromium acceptance component: actual native Excalidraw renderer,
UI button and key events, real text metrics and graph code in a Web Worker.
The host, local-workspace storage and chrome.runtime transport are fixtures;
this is intentionally not an installed-extension or physical-disk receipt.
"""
import argparse,importlib.util,json,mimetypes,pathlib,time,urllib.parse
from playwright.sync_api import sync_playwright
H=pathlib.Path(__file__).resolve().parents[1]
def load_ref(p):
    tag=importlib.util.spec_from_file_location('qa_reference',p);m=importlib.util.module_from_spec(tag);tag.loader.exec_module(m);return m
def drawing():
    shapes=[];labels=[];arrows=[]
    def base(k,tp,x,y,w,h):
        return dict(id=k,type=tp,x=x,y=y,width=w,height=h,angle=0,strokeColor='#26394b',backgroundColor='transparent',fillStyle='solid',strokeStyle='solid',strokeWidth=1,roughness=0,opacity=100,groupIds=[],frameId=None,roundness=None,seed=13,version=1,versionNonce=17,isDeleted=False,boundElements=[],updated=231,link=None,locked=False)
    for i,(title,k,font) in enumerate([('Study plan','rectangle',34),('Interpret a result','ellipse',20),('Read the evidence','diamond',20),('Compare two models','rectangle',20),('Explain the result','rectangle',16),('Outline the next step','rectangle',16),('Check the source','rectangle',16),('Compare controls','rectangle',16),('Find examples','ellipse',16),('Read the axes','rectangle',16),('Name an assumption','rectangle',16),('Review notes','rectangle',16),('Draw a graph','rectangle',16),('Consider a limit','rectangle',16),('Question the model','rectangle',16)]):
        b=base('node'+str(i),k,130+((i*17)%45),110+((i*23)%57),65 if i!=0 else 220,52)
        b['backgroundColor']=['#e4f0ff','#f3eaff','#edfaee'][i%3];b['boundElements']=[dict(type='text',id='lbl'+str(i))];shapes.append(b)
        t=base('lbl'+str(i),'text',b['x']+3,b['y']+3,120,25)
        t.update(fontSize=font,fontFamily=2,lineHeight=1.15,text=title,originalText=title,containerId=b['id'],textAlign='center',verticalAlign='middle',autoResize=True);labels.append(t)
    for i,(a,b) in enumerate([(0,1),(0,2),(0,3),(1,4),(1,5),(2,6),(3,7),(3,8),(4,9),(4,10),(5,11),(5,12),(6,13),(6,14),(0,0)]):
        e=base('arrow'+str(i),'arrow',160+i*9,100,65,10)
        e.update(roundness={'type':2},roughness=1,strokeWidth=3,startArrowhead=None,endArrowhead='arrow',elbowed=False,points=[[0,0],[65,10]],startBinding=dict(elementId='node'+str(a),mode='orbit',fixedPoint=[1,.5],gap=4),endBinding=dict(elementId='node'+str(b),mode='orbit',fixedPoint=[0,.5],gap=4))
        for pos in dict.fromkeys([a,b]):shapes[pos]['boundElements'].append(dict(type='arrow',id=e['id']))
        arrows.append(e)
    items=arrows+shapes+labels
    for i,e in enumerate(items):e['index']='a'+('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'[i])
    return dict(type='excalidraw',version=2,source='https://excalidraw.com',elements=items,files={},appState={})
def run():
    p=argparse.ArgumentParser();p.add_argument('--base',type=pathlib.Path,default=H);p.add_argument('--integrated',type=pathlib.Path,default=H);p.add_argument('--browser',default='/usr/bin/chromium');p.add_argument('--out',type=pathlib.Path);a=p.parse_args()
    roots=[(v/'extension').resolve() for v in [a.integrated,H,a.base]]
    def src(n):
        for root in roots:
            f=(root/n).resolve()
            if f.is_relative_to(root) and f.is_file():return f
        raise OSError(n)
    template=load_ref(a.base/'tests/pdf-board-browser.py').HTML
    # The existing Hermetic fixture hosts the official bundled native editor.
    results=[];failures=[];scene=drawing()
    if a.out:a.out.mkdir(parents=True,exist_ok=True)
    def found(k,d=None):results.append(dict(check=k,evidence=d));print('PASS',k,d or '',flush=True)
    def shape_geom(els):
        return {e['id']:[round(e[k],4) for k in ('x','y','width','height')] for e in els if e['type'] in ['rectangle','ellipse','diamond']}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=a.browser,headless=True,args=['--disable-dev-shm-usage'])
        ctx=browser.new_context(viewport={'width':1450,'height':820},device_scale_factor=1);ctx.add_init_script("""if(location.hostname==='reference.test'){globalThis.chrome??={};chrome.runtime={getURL:p=>'https://reference.test/'+p,sendMessage:async m=>({ok:m.op==='claim'})};}""");page=ctx.new_page();page.on('pageerror',lambda e:failures.append(str(e)))
        init="""let listener;globalThis.chrome={runtime:{id:'fixture',getURL:p=>'https://reference.test/'+p,onMessage:{addListener:fn=>listener=fn}}};
          importScripts('/organize-layout.js','/organize-worker.js');
          onmessage=e=>listener(e.data,{id:'fixture',url:'https://excalidraw.com/',tab:{id:1},frameId:0},x=>postMessage(x));"""
        def serve(r):
            u=urllib.parse.urlsplit(r.request.url)
            if u.hostname not in ('excalidraw.com','reference.test'):return r.abort()
            if u.path=='/':return r.fulfill(content_type='text/html',body=template)
            if u.path=='/__local-map-worker.js':return r.fulfill(content_type='text/javascript',body=init)
            try:f=src(urllib.parse.unquote(u.path).lstrip('/'))
            except OSError:return r.abort()
            return r.fulfill(body=f.read_bytes(),content_type='text/javascript' if f.suffix in ['.js','.mjs'] else mimetypes.guess_type(f.name)[0] or 'application/octet-stream')
        ctx.route('**/*',serve);page.goto('https://excalidraw.com/',wait_until='domcontentloaded')
        page.locator('.excalidraw canvas').first.wait_for(state='visible',timeout=25000)
        for n in ['editor-vendor/fit-metrics.js','editor-fit.js','editor-scale.js','editor-organize.js','editor-core.js','editor-main.js']:page.evaluate(src(n).read_text())
        oracle=page.evaluate((H/'tests/organize-native-ink-oracle.js').read_text());found('native optical negative controls for curved and thick ink',oracle)
        cdp=ctx.new_cdp_session(page);fid=cdp.send('Page.getFrameTree')['frameTree']['frame']['id'];cid=cdp.send('Page.createIsolatedWorld',{'frameId':fid,'worldName':'organize-native-component'})['executionContextId']
        def iv(s):
            r=cdp.send('Runtime.evaluate',{'contextId':cid,'expression':s,'awaitPromise':True,'returnByValue':True})
            if r.get('exceptionDetails'):raise RuntimeError(r['exceptionDetails'].get('exception',{}).get('description',r['exceptionDetails']))
            return r['result'].get('value')
        setup="""(()=>{
          const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const s=attach.call(this,o);if(this.id==='exr-shell')globalThis.qaShadow=s;return s;};
          const worker=new Worker('/__local-map-worker.js');let res;worker.onmessage=e=>res(e.data);worker.onerror=e=>res({ok:false,reason:e.message});
          globalThis.chrome??={};chrome.runtime={getURL:p=>'https://reference.test/'+p,sendMessage:async m=>m.type==='exr.organize.geometry.v1'?new Promise(r=>{res=r;globalThis.qaGraph=structuredClone(m.graph);worker.postMessage(m);}):m.op==='mint'?{ok:true,token:'7'.repeat(64)}:{}};
          chrome.storage={local:{get:async()=>({}),set:async()=>{}},onChanged:{addListener(){}}};
          const entry={name:'Practice.excalidraw',path:'Practice.excalidraw',kind:'file',fileType:'board'};
          let file={revision:'1',scene:SCENE};const meta=new Map();
          const ws={activeId:'qa',activeName:'Test workspace',permission:async()=>'granted',workspaces:async()=>[],listEntries:async()=>[entry],list:async()=>[entry],
            entryInfo:async()=>entry,getMeta:async(k,d)=>meta.get(k)??d,setMeta:async(k,v)=>meta.set(k,v),
            read:async()=>structuredClone(file),save:async(p,scene,rev)=>{if(p!==entry.path||file.revision!==rev)throw Error('fixture conflict');file={revision:String(Number(rev)+1),scene:structuredClone(scene)};return {revision:file.revision};},
            getDraft:async()=>null,changed:async()=>false};globalThis.RevWorkspace={open:async()=>ws};globalThis.qaDisk=()=>structuredClone(file);
        })()""".replace('SCENE',json.dumps(scene))
        iv(setup)
        for n in ['editor.js','keyboard.js','ui-theme.js','settings-studio.js','editor-crop.js','pdf-pane-client.js','workspace-drop-client.js','app.js']:iv(src(n).read_text())
        iv("""(()=>{globalThis.qaNotices=[];const t=qaShadow.querySelector('.toast');new MutationObserver(()=>{if(t.textContent)qaNotices.push(t.textContent)}).observe(t,{childList:true,characterData:true,subtree:true});})()""")
        page.add_style_tag(content=src('styles.css').read_text())
        def wait(f,sec=15):
            start=time.monotonic();value=None
            while time.monotonic()-start<sec:
                value=f()
                if value:return value
                page.wait_for_timeout(60)
            raise RuntimeError(f'timed out: {value!r}; toast={iv("qaShadow.querySelector(\'.toast\')?.textContent")} notices={iv("qaNotices")} errors={failures}')
        def click(selector,double=False):
            box=wait(lambda:iv("(()=>{const b=qaShadow.querySelector("+json.dumps(selector)+")?.getBoundingClientRect();return b&&b.width&&[b.x+b.width/2,b.y+b.height/2]})()"))
            (page.mouse.dblclick if double else page.mouse.click)(*box)
        click('.item',True);wait(lambda:iv("qaShadow.querySelector('.tab[aria-current=true]')?.textContent"))
        native=lambda:iv("RevEditor.getScene('primary')")['elements']
        before=wait(lambda: (els if len(els:=native())==len(scene["elements"]) else None));before_shape=shape_geom(before)
        # Let native history normalize any imported bound-label metadata before
        # testing exact undo: two independent reversible 3px translations, no Organize.
        control="""()=>{let c=document.querySelector('.excalidraw canvas'),f;while(c&&!f){const k=Object.getOwnPropertyNames(c).find(x=>x.startsWith('__reactFiber$'));if(k)f=c[k];c=c.parentElement;}
          while(f){const a=f.memoizedProps?.value;if(typeof a?.getSceneElements==='function'&&typeof a?.updateScene==='function'){
            a.updateScene({elements:a.getSceneElements().map(e=>({...e,x:e.x+3,version:e.version+1,versionNonce:((e.versionNonce||0)+19)%2147483647})),captureUpdate:'IMMEDIATELY'});document.querySelector('.excalidraw').focus();return;}f=f.return;}throw Error('test setup could not locate native editor');}"""
        controls=[]
        for _ in range(2):
            page.evaluate(control);page.wait_for_timeout(250);page.keyboard.press('Control+z');page.wait_for_timeout(380);controls.append(shape_geom(native()))
        assert controls[0]==controls[1],('native history fixture not stable',controls)
        before=native();before_shape=shape_geom(before)
        if a.out:page.screenshot(path=a.out/'scrambled.png')
        click('[aria-label="Organize mind map"]');page.wait_for_timeout(600);print('Organize notices:',iv('qaNotices'),flush=True)
        if a.out:(a.out/'input-geometry.json').write_text(json.dumps(iv("qaGraph"),indent=2))
        assert not any('No route cleared' in x for x in iv('qaNotices')),iv('qaNotices')
        wait(lambda:iv("qaShadow.querySelector('.toast').textContent").startswith("Organized:"),30)
        after=native();summary=iv("qaShadow.querySelector('.toast').textContent")
        assert before_shape!=shape_geom(after)
        assert [e['id'] for e in before]==[e['id'] for e in after]
        src_text=lambda els:[(e['id'],e['fontSize'],e['originalText'],e['containerId']) for e in els if e['type']=='text']
        assert src_text(before)==src_text(after);found('physical toolbar click, native text/shape fit, graph routed in worker, same IDs, source text and fonts',summary)
        wait(lambda:shape_geom(iv('qaDisk().scene.elements'))==shape_geom(after));found('workspace autosave receives organized native elements')
        paths=[e for e in after if e['type']=='arrow' and len(e['points'])>2]
        assert paths and all(e['roundness']=={'type':2} and e['roughness']==1 and e['strokeWidth']==3 for e in paths), 'expected real rough, curved multipoint connectors'
        found('native rendered multipoint curves keep stroke width, roughness, and roundness',[{'id':e['id'],'points':len(e['points'])} for e in paths])
        click('[aria-label="Organize mind map"]');wait(lambda:iv("qaShadow.querySelector('.toast').textContent").startswith("Already organized"))
        assert native()==after;found('second physical click exactly preserves all native metadata')
        # Reframe, deliberately as a separate native user action, for a useful visual.
        page.keyboard.press('Shift+1');page.wait_for_timeout(250)
        if a.out:page.screenshot(path=a.out/'organized.png')
        page.keyboard.press('Control+z');wait(lambda:shape_geom(native())==before_shape);found('one native Undo restores every original shape')
        page.keyboard.press('Control+Shift+z');wait(lambda:shape_geom(native())==shape_geom(after));found('one native Redo restores every organized shape')
        # True close/reopen through production workspace UI, using file-shaped
        # fixture storage. Installed CI separately checks real on-disk bytes.
        redone=native()
        stamped=lambda els:page.evaluate("els=>els.filter(e=>e.type==='arrow').map(e=>[e.id,RevEditorOrganize.isManagedRoute(e)])",els)
        assert all(ok for _,ok in stamped(after)),stamped(after)
        assert all(ok for _,ok in stamped(redone)),stamped(redone)
        found('strict native route fingerprints survive Undo/Redo, including curved self-loop',len(stamped(redone)))
        wait(lambda:shape_geom(iv('qaDisk().scene.elements'))==shape_geom(redone))
        click('[aria-label="Close Practice"]');wait(lambda:iv("!qaShadow.querySelector('.tab')"))
        click('.item',True);wait(lambda:iv("!!qaShadow.querySelector('.tab[aria-current=true]')"))
        opened=wait(lambda:(els if len(els:=native())==len(after) else None))
        relevant=lambda e:[e['id'],e.get('points'),e.get('startBinding'),e.get('endBinding'),e.get('customData'),e.get('strokeWidth'),e.get('roundness'),e.get('roughness')]
        assert [relevant(e) for e in opened]==[relevant(e) for e in redone]
        click('[aria-label="Organize mind map"]');wait(lambda:iv("qaShadow.querySelector('.toast').textContent").startswith('Already organized'))
        assert native()==opened;found('physical close/reopen preserves stacking order, managed curved paths, arrows and exact second-click metadata')
        # Select a genuine three-node subtree within the still-connected larger
        # map. This is a *native selection*, not a stored mark. Its neighbors
        # and their label/connector geometry must survive the physical click.
        chosen=['node4','node9','node10','arrow8','arrow9']
        iv("RevEditor.command('primary',{type:'select',ids:"+json.dumps(chosen)+"})")
        pre=native();notices=len(iv('qaNotices'));click('[aria-label="Organize mind map"]')
        wait(lambda:any(n.startswith(('Organized:','Already organized.')) for n in iv('qaNotices')[notices:]),18)
        post=native();byid={e['id']:e for e in post};allowed=set(chosen+['lbl4','lbl9','lbl10','arrow3'])
        for old in pre:
            if old['id'] not in allowed:assert old==byid[old['id']],('selection escaped subtree',old['id'])
        assert iv("qaGraph.nodes.map(e=>e.id).sort()")==sorted(['node4','node9','node10'])
        for k in ['node4','node9','node10']:
            assert byid[k]['width']>0 and byid[k]['height']>0
        notices=len(iv('qaNotices'));click('[aria-label="Organize mind map"]');wait(lambda:any(n.startswith('Already organized') for n in iv('qaNotices')[notices:]),18)
        assert native()==post, [(e['id'],[k for k in e if e.get(k)!=byid[e['id']].get(k)]) for e in native() if e!=byid[e['id']]]
        found('localized toolbar scopes a connected 15-node graph to exactly three selected boxes; neighboring native records and repeat unchanged',{'selected':chosen,'changed':[e['id'] for e in pre if byid[e['id']]!=e]})
        # Use physical keys through the primary editor bridge. Compare the
        # autosaved file after Redo with the original resize, then reopen it.
        iv("RevEditor.command('primary',{type:'select',ids:['node0']})")
        iv("RevEditor.focus('primary')")
        original=shape_geom(native());page.keyboard.press('Alt+e')
        wait(lambda:abs(shape_geom(native())['node0'][2]-original['node0'][2]*1.25)<.001)
        scaled=native();scaled_geometry=shape_geom(scaled)
        def attachment(els):
            return [[e['id'],e['x'],e['y'],e['points'],e['startBinding'],e['endBinding'],e.get('customData')]
                for e in els if e['type']=='arrow' and 'node0' in (e['startBinding']['elementId'],e['endBinding']['elementId'])]
        expected=attachment(scaled);assert len(expected)>=3 and expected!=attachment(post)
        def saved():
            disk=iv('qaDisk().scene.elements')
            return shape_geom(disk)==scaled_geometry and attachment(disk)==expected
        wait(saved);page.keyboard.press('Control+z');wait(lambda:shape_geom(native())==original)
        wait(lambda:shape_geom(iv('qaDisk().scene.elements'))==original)
        page.keyboard.press('Control+Shift+z');wait(lambda:shape_geom(native())==scaled_geometry)
        redone=attachment(native());assert len(redone)==len(expected)
        # Native floating-point projection may differ by a few ulps. Check
        # replay at scene precision, then require literal equality on disk.
        for before,after in zip(expected,redone):
            assert before[0]==after[0] and before[4:]==after[4:] and len(before[3])==len(after[3])
            for p,q in zip([before[1:3],*before[3]],[after[1:3],*after[3]]):
                assert max(abs(x-y) for x,y in zip(p,q))<1e-8,(before[0],p,q)
        expected=redone
        wait(saved)
        click('[aria-label="Close Practice"]');wait(lambda:iv("!qaShadow.querySelector('.tab')"))
        click('.item',True);wait(lambda:iv("!!qaShadow.querySelector('.tab[aria-current=true]')"))
        wait(lambda:attachment(native())==expected)
        found('primary keyboard resize, native Undo/Redo, workspace autosave and reopen preserve managed routes',len(expected))
        assert not failures,failures
        if a.out:(a.out/'results.json').write_text(json.dumps({'scope':'offline browser component; not installed','checks':results,'errors':failures},indent=2)+'\n')
        browser.close()
if __name__=='__main__':run()

