"""Offline explorer regression with the real editor, worker and OPFS.

Default: use the v07 synthetic Chrome message transport and isolated shell.
--installed: load the actual unpacked extension in extension-capable Chromium.
All host requests are intercepted locally. Only disposable synthetic state.
"""
import argparse
import base64
import importlib.util
import json
import mimetypes
import sys
import tempfile
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / 'acceptance'))
from live import Ax, eventually
from gestures import multiselect_drag

spec = importlib.util.spec_from_file_location('maps', HERE / 'acceptance' / 'v08-map-workflow.py')
maps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(maps)
flow = maps.workflow
HOST = flow.HOST


def artwork():
    return maps.board([
        ('centre', 380, 306, 235, 84, 'Field guide', 32, '#b2f2bb', False),
        ('west', 70, 185, 155, 68, 'Wetlands', 22, '#a5d8ff', False),
        ('north', 216, 49, 138, 58, 'Herons', 20, '#e7f5ff', False),
        ('east', 765, 150, 162, 62, 'Meadows', 22, '#ffec99', False),
        ('south', 720, 496, 168, 72, 'Woodland', 22, '#d0bfff', False),
        ('map', 100, 490, 155, 66, 'Trail maps', 20, '#ffc9c9', False),
    ], [('west','centre','',26,None), ('centre','south','',-28,None),
        ('centre','east','',30,None), ('map','centre','',-16,None),
        ('west','north','',-20,None)])


SEED = """async data=>{
  const {Database,Manager,blankScene}=RevWorkspaceCore,db=await Database.open();
  const m=await Manager.open(db),root=await navigator.storage.getDirectory();
  await m.attach(await root.getDirectoryHandle('Weekend',{create:true}));
  await m.createFolder('Fieldwork');
  await m.setMeta('workspace-ui-v1',{side:true,tabs:[],view:'files'});
  await m.attach(await root.getDirectoryHandle('Sketchbooks',{create:true}));
  for(const p of ['Archive','Fieldwork','Illustration','Reading','Week 2','Week 10',
    'Fieldwork/Maps','Fieldwork/Observations','Fieldwork/Sketches','Fieldwork/Observations/May']){
    await m.createFolder(p);
  }
  await m.createFile('Fieldwork/Observations/Field guide',data.scene);
  const pdf=new Blob([Uint8Array.from(atob(data.pdf),x=>x.charCodeAt(0))]);
  await m.importFile('Fieldwork/Observations','Species.pdf',pdf);
  await m.createFile('Agenda',blankScene());
  await new Promise(r=>setTimeout(r,20));
  await m.createFile('Journal',data.scene);
  await new Promise(r=>setTimeout(r,20));
  await m.importFile('','Reference.PDF',pdf);
  await m.importFile('Reading','Read me.txt',new Blob(['Keep this file untouched.']));
  const path='Fieldwork/Observations/Field guide.excalidraw';
  await m.setMeta('workspace-ui-v1',{tabs:[path,'Agenda.excalidraw','Journal.excalidraw'],
    primary:path,secondary:null,recent:[path,'Journal.excalidraw','Agenda.excalidraw'],
    favs:['Fieldwork/Observations'],pins:[path],side:true,
    folds:['Fieldwork','Fieldwork/Observations'],active:'primary',split:false});
  db.db.close();
}"""

INVENTORY = """const tree={};
  async function walk(dir,prefix){
    for await(const [name,h] of dir.entries()){
      const p=prefix+name;
      if(h.kind==='directory'){tree[p+'/']=null;await walk(h,p+'/');continue;}
      const file=await h.getFile(),sum=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
      tree[p]=[file.lastModified,Array.from(new Uint8Array(sum)).join('.')];
    }
  }
  await walk(m.root(),'');return tree;"""


def exercise(ctx, ext, installed, out, report):
    manifest = json.loads((ext / 'manifest.json').read_text())
    errors, outside = [], []
    shell = flow.resume.HTML.replace('<script src="/editor-core.js"></script>', '')
    if installed:
        worker = next((w for w in ctx.service_workers if w.url.startswith('chrome-extension://')), None)
        worker = worker or ctx.wait_for_event('serviceworker', timeout=20000)
        root = worker.url.rsplit('/', 1)[0] + '/'
        assert worker.evaluate('chrome.runtime.id') == urlsplit(root).hostname
        assert worker.evaluate('chrome.runtime.getManifest().version') == manifest['version']
        report['installedVersion']=manifest['version']
    else:
        main = next(g['js'] for g in manifest['content_scripts'] if g['world']=='MAIN')
        shell = flow.resume.HTML.replace('<script src="/editor-core.js"></script>',
                                        ''.join(f'<script src="/{n}"></script>' for n in main))

    def serve(r):
        url = urlsplit(r.request.url)
        if installed and url.scheme=='chrome-extension' and r.request.url.startswith(root):
            return r.continue_()
        if url.hostname not in ('excalidraw.com', 'reference.test'):
            outside.append(url.hostname)
            return r.abort()
        if url.path=='/':
            return r.fulfill(content_type='text/html', body=shell)
        if url.path=='/seed':
            return r.fulfill(content_type='text/html', body='<title>Disposable folder fixture</title>')
        if url.path=='/test-worker.js':
            return r.fulfill(content_type='text/javascript', body=flow.WORKER)
        f = (ext/unquote(url.path).lstrip('/')).resolve()
        if not f.is_relative_to(ext) or not f.is_file():
            return r.abort()
        mime = 'text/javascript' if f.suffix in ('.js','.mjs') else mimetypes.guess_type(f)[0]
        return r.fulfill(content_type=mime or 'application/octet-stream', body=f.read_bytes())

    ctx.route('**/*', serve)
    if not installed:
        ctx.add_init_script("""if(location.hostname==='reference.test'){"""+flow.PORT+"""
          let worker;
          globalThis.chrome??={};
          chrome.runtime={getURL:k=>'https://reference.test/'+k,sendMessage:async m=>{
            if(m.type==='exr.organize.geometry.v1'&&location.pathname==='/editor-pane.html'){
              worker??=new Worker('/test-worker.js');
              return sendGeometry(worker,m,1);
            }
            return {ok:m.op==='claim'&&m.token==='a'.repeat(64)};
          }};
          chrome.storage={local:{get:async()=>({})},onChanged:{addListener(){}}};}""")
    store = ctx.new_page()
    if installed:
        store.goto(root+'workspace-picker.html#companion')
    else:
        store.goto(HOST+'seed')
        store.add_script_tag(path=str(ext/'workspace-core.js'))
    store.evaluate(SEED, dict(pdf=base64.b64encode(flow.slides()).decode(), scene=artwork()))

    def storage(js):
        return store.evaluate("""async()=>{const db=await RevWorkspaceCore.Database.open();
          try{const m=await RevWorkspaceCore.Manager.open(db);"""+js+"""
          }finally{db.db.close();}}""")

    def inventory():
        return storage(INVENTORY)

    def prefs():
        return storage("return await m.getExplorer();") or {}

    def session():
        return storage("return await m.getMeta('workspace-ui-v1');")

    def passed(check):
        assert not errors and not outside, (errors, outside)
        report['passed'].append(check)
        print('PASS', check, flush=True)

    page = ctx.new_page()
    page.set_default_timeout(6500)
    page.on('pageerror', lambda e:errors.append(getattr(e,'stack',None) or str(e)))
    ax = Ax(page)
    key = page.keyboard.press

    def boot():
        page.bring_to_front()
        page.goto(HOST,wait_until='domcontentloaded')
        flow.native.await_native(page)
        page.evaluate("async()=>await fixtureAsk('ready')")
        if not installed:
            c = ctx.new_cdp_session(page)
            fid = c.send('Page.getFrameTree')['frameTree']['frame']['id']
            cid = c.send('Page.createIsolatedWorld',{'frameId':fid,'worldName':'folder-ui'})['executionContextId']

            def inject(text):
                res = c.send('Runtime.evaluate',{'contextId':cid,'expression':text,'awaitPromise':True})
                assert not res.get('exceptionDetails'),res.get('exceptionDetails')

            # The private drop frame asks for 'hello'; older v07 fixtures
            # only provide a token for 'mint'. Do not alter the real client.
            inject(flow.SHELL.replace("m.op==='mint'","['mint','hello'].includes(m.op)"))
            for group in manifest['content_scripts']:
                if group['world']=='ISOLATED':
                    for file in group['js']:
                        inject((ext/file).read_text())
                    for file in group.get('css',[]):
                        page.add_style_tag(path=str(ext/file))
            c.detach()
        ax.find('Field guide', 'tab')
        ax.find('Save status: Saved locally','button')
        eventually(lambda:not any(p['name']=='busy' and p['value'].get('value')
            for p in ax.find('Open whiteboards','tablist').get('properties',[])))
        eventually(lambda:'centre' in [e['id'] for e in flow.native.native_elements(page)])

    def inspect(label, role, code):
        node = ax.find(label,role)
        obj = ax.c.send('DOM.resolveNode',{'backendNodeId':node['backendDOMNodeId']})['object']['objectId']
        try:
            res = ax.c.send('Runtime.callFunctionOn',{'objectId':obj,
                'functionDeclaration':'function(){'+code+'}', 'returnByValue':True})
            assert not res.get('exceptionDetails'),res.get('exceptionDetails')
            return res['result'].get('value')
        finally:
            ax.c.send('Runtime.releaseObject',{'objectId':obj})

    def rows(view='Files'):
        return inspect(view,'tree',"""return [...this.querySelectorAll('.item')].map(item=>{
          const r=item.getBoundingClientRect(),name=item.querySelector('.name');
          return {path:name.title,text:name.textContent,selected:item.getAttribute('aria-selected')==='true',
            current:item.getAttribute('aria-current')==='true',desc:item.getAttribute('aria-description'),
            drop:item.dataset.drop,x:r.left,y:r.top,w:r.width,h:r.height,
            focus:item.id===this.getAttribute('aria-activedescendant'),nameWidth:name.offsetWidth,
            color:getComputedStyle(item.querySelector(':scope>svg')).color};
        });""")

    def row(path):
        return eventually(lambda:next((e for e in rows() if e['path']==path),None),5)

    def order(parent=''):
        return [e['path'].split('/')[-1] for e in rows() if e['path'].rpartition('/')[0]==parent]

    def shot(name):
        page.wait_for_timeout(165)
        page.screenshot(path=out/(name+'.png'))

    def drop_theme(scheme):
        frame=next(f for f in page.frames if f.url.endswith('/workspace-drop.html'))
        body=frame.evaluate("""()=>({paper:getComputedStyle(document.body).backgroundColor,
          ink:getComputedStyle(document.body).color,
          scheme:document.documentElement.dataset.theme,
          target:document.querySelector('#drop-destination').textContent})""")
        return body if body.get('scheme')==scheme else None

    def button(name):
        ax.click(name,'button')

    def menu(name):
        ax.click(name,'menuitem')

    def click_row(path,right=False):
        r=row(path)
        page.mouse.click(r['x']+.5*r['w'], r['y']+.5*r['h'], button='right' if right else 'left')

    def edit(path):
        click_row(path,True)
        menu('Customize folder…')
        ax.find('Customize folder','dialog')
        ax.find('Name','textbox')

    def replace(text):
        key('Control+a')
        page.keyboard.insert_text(text)

    def select(name,index):
        ax.click(name,'combobox')
        key('Home')
        for _ in range(index):
            key('ArrowDown')
        key('Enter')
        assert inspect(name,'combobox','return this.selectedIndex;')==index

    def sort(folders,files,groups=0):
        button('Sort files')
        select('Folders',folders)
        select('Files',files)
        select('Group',groups)
        button('Apply')
        expected=[['az','za','manual','color','icon'][folders],
                  ['az','za','type','recent','newest','oldest','largest','smallest'][files],
                  ['folders','files'][groups]]
        def matches():
            current=prefs()
            return [current.get(k) for k in ('folderSort','fileSort','groups')]==expected
        eventually(matches)
        page.wait_for_timeout(70)

    def drag(source,target,fraction,marker=None,capture=None):
        a=row(source)
        b=row(target) if target else inspect('Workspace folders','button',
            'const r=this.getBoundingClientRect(); return {x:r.left,y:r.top,w:r.width,h:r.height};')
        x,y=a['x']+a['w']*.53,a['y']+a['h']*.5
        u,v=b['x']+b['w']*.61,b['y']+b['h']*fraction
        page.mouse.move(x,y)
        page.mouse.down()
        try:
            page.mouse.move(x+14,y+2,steps=4)
            page.mouse.move(u,v,steps=12)
            page.mouse.move(u+1,v)
            page.wait_for_timeout(80)
            if marker:
                actual=row(target).get('drop') if target else inspect('Workspace folders','button',
                    'return this.closest(".side-head").dataset.drop;')
                assert actual==marker, (source,target,marker,actual)
            if capture:
                shot(capture)
        finally:
            page.mouse.up()
        page.wait_for_timeout(60)

    def confirm(source,destination):
        ax.find('Move folder?','dialog')
        text=inspect('Move folder?','dialog','return this.innerText;')
        target='/'+destination if destination else 'Sketchbooks (root)'
        assert '/'+source in text and target in text,text
        assert 'Close other editors before moving.' in text
        button('Move')

    def refresh():
        button('Workspace folders')
        menu('Refresh files')
        page.wait_for_timeout(110)

    try:
        boot()
        original=inventory()
        light=eventually(lambda:drop_theme('light'))
        assert light['scheme']=='light',light
        assert order()[:6]==['Archive','Fieldwork','Illustration','Reading','Week 2','Week 10']
        assert not page.evaluate('document.querySelector("#exr-shell").shadowRoot')
        assert not page.evaluate('document.body.innerText.includes("Observations")')
        key('Shift+1')
        page.wait_for_timeout(190)
        passed('Real private shell, bundled editor, native OPFS, numeric initial sort and no host DOM exposure')

        click_row('Fieldwork')
        button('New…')
        menu('New folder')
        ax.find('Name','textbox')
        replace('../outside')
        key('Enter')
        ax.find('New folder','dialog')
        replace('Maps')
        key('Enter')
        ax.find('That name is already in use here.','StaticText')
        replace('Print studies')
        ax.click('Book','radio')
        key('ArrowRight')
        assert inspect('Notebook','radio','return this.getAttribute("aria-checked");')=='true'
        ax.click('Icon color: Teal','radio')
        ax.click('Highlight: Blue','radio')
        assert inspect('New folder','dialog','return this.querySelectorAll("input[type=color]").length;')==2
        shot('new-folder')
        key('Escape')
        assert inventory()==original and not prefs()
        passed('New folder validates names and duplicates, previews native colors and keyboard-selected icon; Escape writes nothing')

        edit('Fieldwork/Observations')
        ax.click('Notebook','radio')
        ax.click('Icon color: Blue','radio')
        ax.click('Highlight: Teal','radio')
        ax.click('Icon color hex','textbox')
        replace('#156d94')
        key('Tab')
        assert inspect('Customize folder','dialog','return this.querySelector("input[type=color]").value;')=='#156d94'
        shot('customize-light')
        button('Save')
        eventually(lambda:dict(prefs().get('styles',[])).get('Fieldwork/Observations',{}).get('color')=='#156d94')
        eventually(lambda:'Notebook' in row('Fieldwork/Observations')['desc'])
        click_row('Fieldwork/Observations',True)
        menu('Pin folder')
        eventually(lambda:order('Fieldwork')[0]=='Observations')
        assert 'Pinned folder' in row('Fieldwork/Observations')['desc']
        assert session()['pins']==['Fieldwork/Observations/Field guide.excalidraw']
        assert session()['favs']==['Fieldwork/Observations']
        edit('Fieldwork/Observations')
        button('Reset style')
        button('Cancel')
        assert 'Notebook' in row('Fieldwork/Observations')['desc']
        click_row('Fieldwork')
        key('ArrowLeft')
        eventually(lambda:'Observations' not in order('Fieldwork'))
        button('Pinned folders')
        ax.click('Observations','treeitem',contains=True)
        key('Enter')
        eventually(lambda:'Observations' in order('Fieldwork'))
        shot('pinned-folder')
        focus=inspect('Files','tree',"""const r=this.querySelector('.item.focused');
          const board=this.querySelector('.item[aria-current=true]');
          return !!r&&parseInt(getComputedStyle(r).outlineWidth)>=2&&getComputedStyle(this).outlineStyle==='none'&&
            getComputedStyle(board).backgroundColor!==getComputedStyle(r).backgroundColor;""")
        assert focus,'Show one clear row focus ring and distinct selected folder and current board fills'
        page.emulate_media(forced_colors='active')
        assert inspect('Files','tree',"""const r=this.querySelector('.item.focused');
          return getComputedStyle(r).outlineStyle==='dashed'&&parseInt(getComputedStyle(r).outlineWidth)>=2;""")
        page.emulate_media(forced_colors='none')
        passed('Custom hex, style reset cancellation, independent folder pin, favorite and board tab pin, reveal from Pinned folders')

        click_row('Archive')
        key('Shift+F10')
        ax.find('Customize folder…','menuitem')
        key('Home')
        key('ArrowDown')
        key('ArrowDown')
        key('Enter')
        ax.find('Customize folder','dialog')
        assert inspect('Name','textbox','return this.getRootNode().activeElement===this && this.selectionEnd===this.value.length;')
        key('Tab')
        key('Tab')
        assert inspect('Folder','radio','return this.getRootNode().activeElement===this;')
        key('ArrowDown')
        assert inspect('Globe','radio','return this.getAttribute("aria-checked");')=='true'
        ax.click('Icon color hex','textbox')
        replace('#fffad0')
        button('Save')
        eventually(lambda:'#fffad0' in row('Archive')['desc'])
        ink=row('Archive')['color']
        assert ink!='rgb(255, 250, 208)',ink
        click_row('Archive',True)
        menu('Pin folder')
        eventually(lambda:row('Archive')['desc'].startswith('Pinned folder'))
        assert row('Archive')['color']==ink and dict(prefs()['styles'])['Archive']['color']=='#fffad0'
        click_row('Archive',True)
        menu('Unpin folder')
        eventually(lambda:not row('Archive')['desc'].startswith('Pinned folder'))
        for path,icon,color in [('Archive','Archive','Orange'),('Reading','Book','Violet'),('Illustration','Image','Teal')]:
            edit(path)
            ax.click(icon,'radio')
            ax.click('Icon color: '+color,'radio')
            button('Save')
            eventually(lambda:icon+' icon' in row(path)['desc'])
        assert inventory()==original
        passed('Keyboard context menu, editable name focus, roving radios, and contrast-adjusted pin styling retain the exact chosen color')

        button('Sort files')
        ax.find('Sort files and folders','dialog')
        shot('sort-popover')
        key('Escape')
        sort(1,1,1)
        assert order()[:4]==['Reference.PDF','Journal.excalidraw','Agenda.excalidraw','Week 10'],order()
        sort(0,2)
        assert order()[-3:]==['Agenda.excalidraw','Journal.excalidraw','Reference.PDF']
        sort(3,3)
        assert order()[:3]==['Archive','Illustration','Reading'],order()
        assert order()[-3:]==['Journal.excalidraw','Agenda.excalidraw','Reference.PDF']
        ax.click('Agenda','tab')
        eventually(lambda:order()[-3:]==['Agenda.excalidraw','Journal.excalidraw','Reference.PDF'])
        ax.click('Field guide','tab')
        eventually(lambda:row('Fieldwork/Observations/Field guide.excalidraw')['current'])
        sort(4,4)
        assert order()[:6]==['Archive','Reading','Fieldwork','Week 2','Week 10','Illustration']
        assert order()[-3:]==['Reference.PDF','Journal.excalidraw','Agenda.excalidraw']
        sort(1,5)
        assert order()[-3:]==['Agenda.excalidraw','Journal.excalidraw','Reference.PDF']
        sort(0,6)
        assert order()[-3:]==['Journal.excalidraw','Reference.PDF','Agenda.excalidraw']
        sort(0,7)
        assert order()[-3:]==['Agenda.excalidraw','Reference.PDF','Journal.excalidraw']
        sort(0,0)
        assert inventory()==original
        passed('Independent numeric name, type, recently opened, modified and size directions, group order; untouched timestamps and hashes')

        sort(1,0)
        descending=order()
        drag('Fieldwork/Sketches','Fieldwork/Maps',.9,'after')
        eventually(lambda:order('Fieldwork')==['Observations','Maps','Sketches'])
        assert order()==descending
        button('Sort files')
        ax.click('Clear custom order in /Fieldwork','checkbox')
        button('Apply')
        eventually(lambda:'Fieldwork' not in dict(prefs()['orders']))
        assert order()==descending and order('Fieldwork')==['Observations','Sketches','Maps']
        sort(0,0)
        before_pin_guard=prefs()
        drag('Fieldwork/Sketches','Fieldwork/Observations',.1)
        assert prefs()==before_pin_guard and not ax.names(['dialog'])
        passed('First drag preserves other branches, reset affects only its named parent, and a pin boundary cannot silently reorder or move')

        drag('Reading','Archive',.1,'before','drag-reorder')
        eventually(lambda:order()[0]=='Reading')
        drag('Week 10','Illustration',.9,'after')
        assert order()[:6]==['Reading','Archive','Fieldwork','Illustration','Week 10','Week 2']
        drag('Fieldwork/Sketches','Fieldwork/Maps',.12,'before')
        eventually(lambda:order('Fieldwork')==['Observations','Sketches','Maps'])
        assert not ax.names(['dialog'])
        click_row('Illustration')
        key('Alt+ArrowUp')
        eventually(lambda:order()[2]=='Illustration')
        assert row('Illustration')['selected'] and row('Illustration')['focus']
        key('Alt+ArrowDown')
        eventually(lambda:order()[3]=='Illustration')
        before=order()
        sort(0,0)
        assert order()[0]=='Archive'
        sort(2,0)
        assert order()==before
        boot()
        assert order()==before and order('Fieldwork')==['Observations','Sketches','Maps']
        assert 'Notebook' in row('Fieldwork/Observations')['desc'] and row('Fieldwork/Observations')['desc'].startswith('Pinned folder')
        assert inventory()==original
        passed('Both real row edges, nested and root order, Alt+Arrow keys, retained custom order after sort and reload, zero disk mutation')

        drag('Fieldwork','Fieldwork/Observations',.5)
        assert not ax.names(['dialog']) and inventory()==original
        drag('Fieldwork/Observations','Illustration',.5,'into','drag-move')
        ax.find('Move folder?','dialog')
        shot('move-confirm')
        key('Enter')  # safe default
        eventually(lambda:not ax.names(['dialog']))
        assert inventory()==original
        assert inspect('Files','tree','return this.getRootNode().activeElement===this;')
        drag('Reading','Illustration',.5,'into')
        confirm('Reading','Illustration')
        ax.find('Only folders of whiteboards and PDFs',contains=True)
        assert inventory()==original
        passed('Cycle refused, highlighted move and separate path confirmation, safe default, focus restored, unknown child blocks the complete move')

        drag('Fieldwork/Observations','Illustration',.5,'into')
        confirm('Fieldwork/Observations','Illustration')
        moved='Illustration/Observations'
        actual=eventually(lambda:row(moved))
        assert actual['desc'].startswith('Pinned folder')
        after=inventory()
        for n in ['Field guide.excalidraw','Species.pdf']:
            assert after[moved+'/'+n][1]==original['Fieldwork/Observations/'+n][1]
        assert not any(p.startswith('Fieldwork/Observations/') for p in after)
        new=moved+'/Field guide.excalidraw'
        eventually(lambda:session()['primary']==new)
        assert session()['pins']==[new] and session()['favs']==[moved]
        assert row(new)['current']
        click_row(moved,True)
        menu('Unpin folder')
        eventually(lambda:'Pinned folder' not in row(moved)['desc'])
        drag(moved,'Fieldwork/Maps',.1,'before')
        ax.find('Move folder?','dialog')
        assert 'Before Maps' in inspect('Move folder?','dialog','return this.innerText;')
        confirm(moved,'Fieldwork')
        eventually(lambda:order('Fieldwork')==['Sketches','Observations','Maps'])
        assert session()['primary']=='Fieldwork/Observations/Field guide.excalidraw'
        assert 'Notebook' in row('Fieldwork/Observations')['desc']
        passed('Confirmed move into another parent and between its siblings preserves board and PDF hashes, empty children, pin, favorite, title and rank')

        storage("await m.createFolder('Illustration/Observations');await m.createFile('Illustration/Observations/Untouched');")
        saved=inventory()
        drag('Fieldwork/Observations','Illustration',.5,'into')
        confirm('Fieldwork/Observations','Illustration')
        ax.find('already exists at the destination',contains=True)
        assert saved==inventory()
        passed('A folder created externally after rendering cannot be merged, overwritten or deleted by dropping onto that parent')

        click_row('Fieldwork/Observations',True)
        menu('Pin folder')
        eventually(lambda:order('Fieldwork')[0]=='Observations')
        click_row('Fieldwork')
        key('F2')
        ax.find('Rename','dialog')
        replace('Expeditions')
        key('Enter')
        new='Expeditions/Observations/Field guide.excalidraw'
        eventually(lambda:session()['primary']==new)
        assert session()['pins']==[new] and session()['favs']==['Expeditions/Observations']
        eventually(lambda:row(new)['current'])
        assert 'Fieldwork' not in dict(prefs()['orders'])
        assert dict(prefs()['orders'])['Expeditions']==['Sketches','Observations','Maps']
        assert 'Notebook' in row('Expeditions/Observations')['desc']
        boot()
        assert order()[2]=='Expeditions'
        assert order('Expeditions')==['Observations','Sketches','Maps']
        assert session()['primary']==new
        passed('Ancestor rename remaps custom order, nested pin/style, favorites and active tab across reload')

        sort(2,4)
        current=inventory()
        before_count=len(flow.native.native_elements(page))
        canvas=page.locator('canvas.interactive').first.bounding_box()
        x=canvas['x']+.7*canvas['width']
        y=canvas['y']+.7*canvas['height']
        page.mouse.click(x,y)
        key('r')
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+60,y+43,steps=7)
        page.mouse.up()
        eventually(lambda:len(storage('return (await m.read('+json.dumps(new)+')).scene.elements;'))>before_count)
        changed=inventory()
        assert [p for p in changed if changed[p]!=current[p]]==[new]
        eventually(lambda:order('Expeditions/Observations')==['May','Field guide.excalidraw','Species.pdf'])
        key('Control+z')
        eventually(lambda:len(storage('return (await m.read('+json.dumps(new)+')).scene.elements.filter(e=>!e.isDeleted);'))==before_count)
        sort(2,0)
        passed('A real post-move native gesture autosaves only the remapped board, refreshes its date rank and preserves native undo')

        kept=inventory()
        button('Workspace folders')
        ax.click('Weekend','menuitemcheckbox')
        eventually(lambda:order()==['Fieldwork'])
        assert not prefs() and 'Pinned folders' not in ax.names(['button'])
        button('Workspace folders')
        ax.click('Sketchbooks','menuitemcheckbox')
        eventually(lambda:order('Expeditions')==['Observations','Sketches','Maps'])
        # An exact match can relink immediately; a divergent native canvas
        # offers Resume. Neither path may cause a disk write on switch.
        ax.find(['Save status: Resume Field guide.excalidraw','Save status: Saved locally'],'button')
        assert inventory()==kept and session()['primary']==new
        assert 'centre' in [e['id'] for e in flow.native.native_elements(page)]
        assert row('Expeditions/Observations')['desc'].startswith('Pinned folder')
        passed('Workspace switch isolates same-name folders and restores preferences on return')

        click_row('Expeditions')
        button('New…')
        menu('New folder')
        ax.find('Name','textbox')
        replace('Illustrations 画')
        ax.click('Image','radio')
        ax.click('Icon color: Violet','radio')
        ax.click('Highlight: Pink','radio')
        button('Create')
        eventually(lambda:row('Expeditions/Illustrations 画')['selected'])
        assert 'Expeditions/Illustrations 画/' in inventory()
        assert dict(prefs()['styles'])['Expeditions/Illustrations 画']['icon']=='image'
        passed('Explicit native name and style submission creates a new Unicode child, focuses it and persists its appearance')

        boot()
        key('Shift+1')
        click_row('Expeditions/Illustrations 画')
        # The host and browser can explicitly disagree. The private frame
        # follows only the app, and changing theme must not retarget a drop.
        page.emulate_media(color_scheme='dark')
        page.evaluate("()=>fixtureAsk('config',{theme:'light'})")
        chosen=eventually(lambda:(d if (d:=drop_theme('light')) and d['target'].endswith('Illustrations 画') else None))
        page.emulate_media(color_scheme='light')
        page.evaluate("()=>fixtureAsk('config',{theme:'dark'})")
        eventually(lambda:page.evaluate('document.querySelector("#exr-shell").dataset.theme')=='dark')
        dark=eventually(lambda:drop_theme('dark'))
        assert dark['paper']=='rgb(31, 30, 35)' and dark['target']==chosen['target'],(chosen,dark)
        assert light['paper']==chosen['paper']=='rgb(251, 250, 252)',(light,chosen)
        report['dropFrame']={'light':chosen,'dark':dark}
        assert inspect('Files','tree',"""const iframe=this.getRootNode().querySelector('.private-drop iframe');
          return getComputedStyle(iframe).filter==='none'&&getComputedStyle(this.getRootNode().host).filter==='none';""")
        edit('Expeditions/Illustrations 画')
        shot('customize-dark')
        page.set_viewport_size({'width':320,'height':480})
        page.wait_for_timeout(180)
        assert inspect('Customize folder','dialog','return this.scrollWidth<=this.clientWidth+1;')
        assert inspect('Save','button','const r=this.getBoundingClientRect(); return r.bottom<innerHeight && this.getRootNode().elementFromPoint(r.left+1,r.top+5)===this;')
        assert page.evaluate('document.querySelector("#exr-shell").dataset.theme')=='dark'
        shot('customize-narrow')
        key('Escape')
        assert all(r['nameWidth']>10 for r in rows()),rows()
        button('Sort files')
        assert inspect('Sort files and folders','dialog','return this.scrollWidth<=this.clientWidth+1;')
        shot('sort-narrow')
        key('Escape')
        page.set_viewport_size({'width':1360,'height':900})
        page.wait_for_timeout(175)
        assert page.evaluate('document.querySelector("#exr-shell").dataset.theme')=='dark'
        shot('explorer-dark')
        passed('Dark and 320px layouts keep controls reachable and folder names visible without horizontal scroll')
        page.evaluate("()=>fixtureAsk('config',{theme:'light'})")
        restored=eventually(lambda:drop_theme('light'))
        assert restored==chosen,(chosen,restored)
        passed('Private drop frame follows both app theme changes after reload without filtering images or retargeting the destination')

        drag('Expeditions/Illustrations 画',None,.5,'into')
        confirm('Expeditions/Illustrations 画',None)
        eventually(lambda:'Illustrations 画' in order())
        assert 'Illustrations 画/' in inventory()
        assert dict(prefs()['styles'])['Illustrations 画']['icon']=='image'
        passed('Drop onto workspace header moves a nested folder to the root with confirmation and appearance intact')

        def moved_two():
            observed=inventory()
            return 'Archive/Agenda.excalidraw' in observed and 'Archive/Journal.excalidraw' in observed
        multiselect_drag(page,ax,'Agenda','Journal','Archive',moved_two)
        assert 'Agenda.excalidraw' not in inventory() and 'Journal.excalidraw' not in inventory()
        passed('Existing real multi-board drag retains selection and now commits only after Move')

        sort(0,0)
        storage("""await m.createFolder('A field');
          await m.createFolder('A field (copy)');
          await m.updateExplorer({op:'pin',path:'A field (copy)',pinned:true});""")
        refresh()
        assert row('A field (copy)')['desc'].startswith('Pinned folder')
        storage("await m.root().removeEntry('A field (copy)',{recursive:false});")
        click_row('A field',True)
        menu('Duplicate')
        eventually(lambda:'A field (copy)/' in inventory() and
                   'Pinned folder' not in row('A field (copy)')['desc'])
        assert 'A field (copy)' not in dict(prefs()['styles'])
        passed('A duplicate at a reused path clears the stale pin in private metadata and in the live tree')

        storage("""await m.createFolder('A stale.excalidraw');
          await m.createFolder('A stale.excalidraw/Nested');
          await m.updateExplorer({op:'pin',path:'A stale.excalidraw/Nested',pinned:true});""")
        refresh()
        click_row('A stale.excalidraw',True)
        menu('Move to trash')
        ax.find('Move to trash?','dialog')
        storage("""await (await m.folder('A stale.excalidraw')).removeEntry('Nested',{recursive:false});
          await m.root().removeEntry('A stale.excalidraw',{recursive:false});
          await m.createFile('A stale.excalidraw');""")
        button('Move to trash')
        ax.find('The item changed.',contains=True)
        assert 'A stale.excalidraw' in inventory() and not storage('return await m.listTrash();')
        button('Pinned folders')
        ax.find('Observations','treeitem',contains=True)
        assert not any('Nested' in name for name in ax.names(['treeitem']))
        ax.click('Observations','treeitem',contains=True)
        key('Enter')
        eventually(lambda:'A field' in order())
        passed('Trash rejects a folder swapped to a board during confirmation; a stale nested pin cannot block the remaining navigator')

        storage("""const id=m.activeId;
          for(const p of ['A shared','A shared/Project','A shared/Other'])await m.createFolder(p);
          const alias=await RevWorkspaceCore.Manager.open(db);
          await alias.attach(await m.folder('A shared'));
          await m.use(id);
          const p=(await alias.createFile('Project/Shared')).path;
          await alias.keepDraft(p,RevWorkspaceCore.blankScene(),(await alias.read(p)).revision,'test-writer');""")
        refresh()
        before_shared=inventory()
        drag('A shared','Archive',.5,'into')
        confirm('A shared','Archive')
        ax.find('contains another workspace',contains=True)
        assert inventory()==before_shared
        click_row('A shared')
        if 'Project' not in order('A shared'):
            key('ArrowRight')
        eventually(lambda:'Project' in order('A shared'))
        drag('A shared/Project','A shared/Other',.5,'into')
        confirm('A shared/Project','A shared/Other')
        ax.find('Save outstanding edits',contains=True)
        assert inventory()==before_shared
        restored=storage("""const row=(await m.workspaces()).find(w=>w.name==='A shared');
          const alias=await RevWorkspaceCore.Manager.open(db,row.id);
          const [draft]=await alias.listCanvasBackups('test-writer');
          const recovered=await alias.recoverCanvas(draft.token,'test-writer');
          const archived=await alias.archiveCanvas('Sample.excalidraw',RevWorkspaceCore.blankScene(),'native');
          const second=await alias.recoverCanvas(archived.token);
          return [recovered.path,second.path,(await alias.listCanvasBackups('test-writer')).length];""")
        assert restored[0].startswith('Shared (recovered ') and restored[1].startswith('Sample (recovered ') and restored[2]==0
        passed('Worker protects registered roots and drafts at overlapping paths; rolling and archived recovery finish under real Web Locks')

        # Inject a failure only in the disposable OPFS page. The app and
        # worker are not patched. Simulate a writer deleting the destination
        # just as the source is unlinked, then occupying its old name.
        recovery=storage("""await m.createFolder('A rescue');await m.createFolder('A receiver');
          const p=(await m.createFile('A rescue/Recovery')).path,revision=(await m.read(p)).revision;
          const src=await m.folder('A rescue'),proto=FileSystemDirectoryHandle.prototype,remove=proto.removeEntry;
          let fired=false,error='';
          proto.removeEntry=async function(name,options){
            const result=await remove.call(this,name,options);
            if(!fired&&name==='Recovery.excalidraw'&&await this.isSameEntry(src)){
              fired=true;
              await remove.call(await m.folder('A receiver/A rescue'),name,{recursive:false});
              const h=await src.getFileHandle(name,{create:true}),w=await h.createWritable({mode:'exclusive'});
              await w.write('preserve outside edit');await w.close();
            }
            return result;
          };
          try{await m.moveFolder('A rescue','A receiver');}catch(e){error=e.message;}
          finally{proto.removeEntry=remove;}
          const item=(await m.listCanvasBackups()).find(x=>x.reason==='Interrupted move');
          return {fired,error,revision,item};""")
        assert recovery['fired'] and 'Interrupted move' in recovery['error'],recovery
        assert set(recovery['item'])=={'path','token','reason','time'}
        pending=inventory()
        boot()
        def open_recovery():
            button('Workspace folders')
            menu('Recover a previous canvas')
            ax.find('Recover a previous canvas','dialog')
            ax.find('Interrupted move · Recovery.excalidraw','button',contains=True)
        open_recovery()
        assert inspect('Recover a previous canvas','dialog',
                       'return [...this.querySelectorAll(".recovery-item>.clip")].every(n=>n.scrollWidth<=n.clientWidth+1);')
        shot('move-recovery')
        key('Escape')
        eventually(lambda:not ax.names(['dialog']))
        assert pending==inventory()
        open_recovery()
        for _ in range(15):
            focused=inspect('Recover a previous canvas','dialog',
                            'return this.getRootNode().activeElement?.textContent||"";')
            if 'Interrupted move' in focused:
                break
            key('Tab')
        assert 'Interrupted move' in focused,focused
        key('Enter')
        # OPFS can enumerate a temporary swap file during createWritable.
        # The worker consumes the slot only after reopening the final path.
        eventually(lambda:not storage("return (await m.listCanvasBackups()).some(x=>x.reason==='Interrupted move');"))
        finished=inventory()
        added=set(finished)-set(pending)
        assert len(added)==1,added
        recovered=added.pop()
        assert recovered.startswith('Recovery (recovered ') and recovered.endswith('.excalidraw'),recovered
        assert storage('return (await m.read('+json.dumps(recovered)+')).revision;')==recovery['revision']
        assert all(finished[p]==v for p,v in pending.items())
        passed('An interrupted move with both paths lost survives reload; Escape retains the private slot and keyboard recovery saves one verified root copy')
    except Exception:
        print('Errors:',errors,'outside:',outside,'AX:',ax.names(['dialog','treeitem','status','button','StaticText'])[-50:],flush=True)
        shot('folder-failure')
        raise


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--extension',type=Path,default=HERE.parent/'extension')
    parser.add_argument('--browser',required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--installed',action='store_true')
    args=parser.parse_args()
    if not __debug__:
        raise RuntimeError('Assertions must be enabled')
    ext=args.extension.resolve()
    args.out.mkdir(exist_ok=True,parents=True)
    flags=['--disable-dev-shm-usage','--force-renderer-accessibility']
    opts=dict(headless=True,executable_path=args.browser,args=flags,viewport={'width':1360,'height':900})
    if args.installed:
        opts['ignore_default_args']=['--disable-extensions']
        flags.extend(['--disable-extensions-except='+str(ext),'--load-extension='+str(ext)])
    report={'passed':[],'scope':'installed extension' if args.installed else 'synthetic Chrome transport',
            'workspace':'disposable OPFS','complete':False}
    with tempfile.TemporaryDirectory(prefix='folder-ui-') as tmp,sync_playwright() as pw:
        ctx=pw.chromium.launch_persistent_context(tmp,**opts)
        try:
            exercise(ctx,ext,args.installed,args.out,report)
            report['complete']=True
        finally:
            ctx.close()
            (args.out/'folder-ui.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':
    main()
