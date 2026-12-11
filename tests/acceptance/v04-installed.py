#!/usr/bin/env python3
"""Independent v0.4 release ZIP trials. Disposable hosted CI only, no user data.
Native API used for observing, and occasionally synthetic viewport/selection setup.
Every command under test is initiated with trusted user-style input.
"""
import argparse, collections, hashlib, importlib.util, json, math, os, re, shutil, struct, subprocess, sys, tempfile, time, xml.etree.ElementTree as ET, zlib
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile
HERE=Path(__file__).resolve().parent
OLD='787e2033c46f40e8341c3cd8a54aad1948004648a29de86d74fa1f4e6b336901'
CONTRACT=json.loads((HERE/'v04-contract.json').read_text())
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
def index(rows):return {r['id']:r for r in rows if not r.get('isDeleted')}
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def file_rows(p):return list(index(json.loads(p.read_text())['elements']).values())
def body(e):return tuple(e.get(k) for k in ('id','x','y','width','height','angle','backgroundColor','text','originalText','fontSize','seed','locked'))
def file_map(path):return {str(k.relative_to(path)):digest(k) for k in path.rglob('*') if k.is_file()}
def bounds(pg,ax,name,role):
    n=ax.find(name,role,10);q=ax.c.send('DOM.getBoxModel',{'backendNodeId':n['backendDOMNodeId']})['model']['content'];return sum(q[::2])/4,sum(q[1::2])/4
def attr(ax,name,role,js='function(){let s=getComputedStyle(this);return {selected:this.getAttribute("aria-selected"),current:this.getAttribute("aria-current"),bg:s.backgroundColor,focus:s.outlineColor,title:this.title,value:this.value};}'):
    n=ax.find(name,role,2);c=ax.c;ref=c.send('DOM.resolveNode',{'backendNodeId':n['backendDOMNodeId']})['object']['objectId']
    try:return c.send('Runtime.callFunctionOn',{'objectId':ref,'functionDeclaration':js,'returnByValue':True})['result']['value']
    finally:c.send('Runtime.releaseObject',{'objectId':ref})
def keychoice(pg,ax,label,expected):
    # Read option labels, then select by trusted keyboard input. PNG/PDF and Classic/
    # Custom share initials; native typeahead may incorrectly cycle between them.
    options=attr(ax,label,'combobox','function(){return [...this.options].map(o=>o.textContent.trim())}')
    matches=[i for i,v in enumerate(options) if v.casefold().startswith(expected.casefold())]
    assert len(matches)==1,(label,expected,options)
    ax.click(label,'combobox');pg.keyboard.press('Home')
    for _ in range(matches[0]):pg.keyboard.press('ArrowDown')
    pg.keyboard.press('Enter')
    opt=attr(ax,label,'combobox','function(){return this.selectedOptions[0]?.textContent||this.value;}');assert expected.lower() in opt.strip().lower(),(label,expected,opt)
def fixture(h,kind):
    scene=h.blank();els=scene['elements']
    def box(i,x,y,w,hg,color):
        e=h.F.rectangle(len(els)+100);e.update(id=i,x=x,y=y,width=w,height=hg,backgroundColor=color,strokeColor=color,fillStyle='solid',roughness=0);els.append(e);return e
    if kind=='ordered':
        # Lexical and z order A,B,C deliberately differ from spatial B,C,A and gestures C,A,B.
        for key,x in [('a',440),('b',60),('c',250)]:box(key,x,140,91,62,'#00aa55')
    elif kind=='map':
        nodes={}
        for i,(k,x,y) in enumerate([('lf',100,95),('middle',105,105),('rt',115,115),('outside',560,80),('far-a',1000,390),('far-b',1009,394),('far-c',1013,404)]):
            nodes[k]=box(k,x,y,132,82,'#a5d8ff');lab=h.F.rectangle(500+i);lab.update(id=k+'-text',type='text',containerId=k,text=k,originalText=k,x=x+7,y=y+7,width=85,height=25,fontFamily=2,fontSize=20,lineHeight=1.25,textAlign='center',verticalAlign='middle',autoResize=True);els.append(lab);nodes[k]['boundElements']=[{'id':lab['id'],'type':'text'}]
        for i,(a,b) in enumerate([('lf','middle'),('middle','rt'),('rt','outside'),('far-a','far-b'),('far-b','far-c')]):
            s,t=nodes[a],nodes[b];x=s['x']+132;y=s['y']+41;dx=t['x']-x;dy=t['y']+41-y
            ar=h.F.rectangle(800+i);aid='edge-'+a+'-'+b
            ar.update(id=aid,type='arrow',x=x,y=y,width=abs(dx),height=abs(dy),points=[[0,0],[dx,dy]],startArrowhead=None,endArrowhead='arrow',elbowed=False,lastCommittedPoint=None,backgroundColor='transparent',startBinding={'elementId':a,'focus':0,'gap':0,'fixedPoint':[1,.5],'mode':'orbit'},endBinding={'elementId':b,'focus':0,'gap':0,'fixedPoint':[0,.5],'mode':'orbit'})
            els.append(ar);s['boundElements'].append({'type':'arrow','id':aid});t['boundElements'].append({'type':'arrow','id':aid})
    else:box('ink_'+kind,120,100,180,86,'#22aa55' if kind=='green' else '#bb3355')
    return scene
def rich_green(h):
    from base64 import b64encode
    import io
    from PIL import Image,ImageDraw
    scene=fixture(h,'green')
    rgba=Image.new('RGB',(32,20),'#ffee00');ImageDraw.Draw(rgba).rectangle((16,0,31,19),fill='#00caff')
    buf=io.BytesIO();rgba.save(buf,format='PNG');uid='embedded-synthetic-graphic'
    photo=h.F.rectangle(72);photo.update(id='real-image',type='image',x=128,y=111,width=48,height=30,fileId=uid,status='saved',scale=[1,1],crop=None)
    tag=h.F.rectangle(73);tag.update(id='native-font',type='text',x=191,y=110,width=64,height=25,text='Study Ω',originalText='Study Ω',fontFamily=1,fontSize=18,lineHeight=1.25,textAlign='left',verticalAlign='top',autoResize=True,strokeColor='#172b57')
    curve=h.F.rectangle(74);curve.update(id='curved-ink',type='line',x=140,y=175,width=120,height=22,points=[[0,0],[51,-22],[120,-2]],roundness={'type':2},backgroundColor='transparent',strokeColor='#bb26b3',roughness=0,strokeWidth=4,lastCommittedPoint=None,startBinding=None,endBinding=None,startArrowhead=None,endArrowhead=None)
    scene['elements'].extend([photo,tag,curve]);scene['files'][uid]={'id':uid,'mimeType':'image/png','dataURL':'data:image/png;base64,'+b64encode(buf.getvalue()).decode(),'created':1}
    return scene
def rich_ink(im):
    im=im.copy();im.thumbnail((320,320));px=list(im.getdata())
    found={name:sum(1 for p in px if p[3]>200 and max(abs(a-b) for a,b in zip(p,rgb))<44) for name,rgb in {'embeddedYellow':(255,238,0),'embeddedCyan':(0,202,255),'magentaLine':(187,38,179)}.items()}
    assert all(n>=7 for n in found.values()),('missing rich image or pen ink',found)
    return found
def download_picture_helper(src,ext,out):
    """Read actual Download bytes. SVG cannot contain javascript or remote resources.
    Rasterize with system pdftoppm/ImageMagick/PIL, never interpret the document as HTML."""
    from PIL import Image
    if ext=='svg':
        doc=ET.parse(src).getroot();assert doc.tag.rsplit('}',1)[-1]=='svg'
        assert not any(e.tag.rsplit('}',1)[-1] in ('script','foreignObject') for e in doc.iter())
        for e in doc.iter():
            for k,v in e.attrib.items():
                if k.rsplit('}',1)[-1] in ('href','src'):assert not re.match(r'(?:https?:)?//',v,re.I),('external image',v[:40])
        # Excalidraw's own SVG embeds font CSS. Rasterize locally through installed browser in the driver.
        return doc
    if ext=='pdf':
        assert src.read_bytes().startswith(b'%PDF-');n=subprocess.run(['pdfinfo',str(src)],capture_output=True,text=True,check=True).stdout
        assert re.search(r'^Pages:\s+1\s*$',n,re.M),n
        subprocess.run(['pdftoppm','-r','100','-f','1','-l','1','-png','-singlefile',str(src),str(out)],check=True,capture_output=True)
        return Image.open(str(out)+'.png').convert('RGBA')
    im=Image.open(src);assert im.format=='PNG';im.load();return im.convert('RGBA')
def color_check(im,expected):
    im=im.copy();im.thumbnail((256,256));pixels=list(im.getdata());n=len(pixels)
    rgb=(34,170,85) if expected=='green' else (187,51,85);wrong=(187,51,85) if expected=='green' else (34,170,85)
    def seen(wanted):return sum(1 for p in pixels if p[3]>240 and max(abs(a-b) for a,b in zip(p,wanted))<23)
    good,bad=seen(rgb),seen(wrong);assert good>=max(35,int(n*.012)) and bad<max(4,good*.005),(expected,im.size,good,bad)
    return {'pixelsSampled':n,'correctColor':good,'wrongPaneColor':bad}
class Trial:
    def __init__(self,h,pg,root,folder,ext,args,r):
        self.h,self.pg,self.ax,self.folder,self.root,self.ext,self.args,self.r=h,pg,h.Ax(pg),folder,root,ext,args,r
        self.reportdir=r.out;self.id=None;self.ctx=pg.context
    def case(self,key,fn):
        if not self.r.run(key,fn):raise RuntimeError(key+': '+str(self.r.cases[key].get('error')))
    def start(self):
        d=self.h.Installed(self.pg,self.folder,self.r);d.start();self.id=self.h.chosen_folder(self.pg,self.ax,self.folder,self.r)
        assert re.fullmatch('[a-p]{32}',self.id)
        assert self.pg.url==self.h.URL
        self.h.opened(self.pg,self.ax,self.folder,'Alpha');self.pg.wait_for_timeout(1100)
        return {'extensionId':self.id,'actualOSFolder':'boards','site':self.pg.url,'nativeIDs':list(index(self.h.native_elements(self.pg))),'runtime':self.pg.evaluate('navigator.userAgent')}
    def refresh(self):
        self.ax.click('Workspace folders','button');self.ax.click('Refresh files',['menuitem','button'])
    def edit(self,target,path):
        pg=self.pg;pre=index(self.h.native_elements(target));target.locator('.excalidraw').first.evaluate("e=>e.focus({preventScroll:true})")
        c=target.locator('canvas.interactive').first;c.wait_for(state='visible');box=c.bounding_box()
        # Prefer actual native R tool via key. Avoid left panel and top controls.
        x=box['x']+box['width']*.68;y=box['y']+box['height']*.70
        pg.keyboard.press('r');pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+45,y+38,steps=5);pg.mouse.up();pg.keyboard.press('Escape')
        diff=self.h.eventually(lambda:list(set(index(self.h.native_elements(target)))-set(pre)) or None,9);assert len(diff)==1,diff
        self.h.eventually(lambda:set(index(file_rows(path)))==set(pre)|set(diff),17);return diff[0]
    def tab(self,name):
        assert attr(self.ax,name,'tab')['selected']=='true'
        assert set(index(self.h.native_elements(self.pg)))==set(index(file_rows(self.folder/(name+'.excalidraw'))))
        a=attr(self.ax,name,'treeitem');return a['selected']=='true' or a['current'] in ('true','page')
    def reload(self):
        self.pg.reload(wait_until='domcontentloaded',timeout=90000);self.h.await_native(self.pg);self.pg.locator('#exr-shell').wait_for(state='attached',timeout=18000)
    def active_row(self,chosen,other):
        h,pg,ax=self.h,self.pg,self.ax
        def visible():
            a,b=attr(ax,chosen,'treeitem'),attr(ax,other,'treeitem')
            return {'active':a,'other':b} if (a['selected']=='true' or a['current'] in ('true','page')) and b['selected']!='true' and b['current'] not in ('true','page') and a['bg']!=b['bg'] and self.tab(chosen) else False
        return h.eventually(visible,12)
    def tabs(self):
        h,pg,ax=self.h,self.pg,self.ax;h.opened(pg,ax,self.folder,'Beta');base=digest(self.folder/'Beta.excalidraw');ax.click('Alpha','tab');pg.mouse.move(690,530)
        a=self.active_row('Alpha','Beta');self.edit(pg,self.folder/'Alpha.excalidraw');assert digest(self.folder/'Beta.excalidraw')==base
        ax.click('Beta','tab');pg.mouse.move(695,535);b=self.active_row('Beta','Alpha')
        pg.screenshot(path=str(self.r.out/'active-row-beta.png'));return {'alpha':a,'beta':b,'diskDirectionVerified':True}
    def restored(self,close=False):
        pg,ax,h=self.pg,self.ax,self.h;name='Beta';p=self.folder/(name+'.excalidraw');other={k:v for k,v in file_map(self.folder).items() if k!=p.name}
        old=set(index(file_rows(p)))
        if close:
            self.pg.close();self.pg=self.ctx.new_page();self.ax=h.Ax(self.pg);self.pg.bring_to_front()
            self.pg.goto(h.URL,wait_until='domcontentloaded',timeout=100000);h.await_native(self.pg)
        else:self.reload()
        # No workspace-row click, opener, restore, import, or prompt bypass is permitted here.
        h.eventually(lambda:self.tab(name),21);assert set(index(h.native_elements(self.pg)))==old
        changed=self.edit(self.pg,p);after=file_map(self.folder);assert all(after[k]==v for k,v in other.items())
        return {'writtenID':changed,'exactPath':str(p.relative_to(self.folder)),'decoysByteIdentical':len(other),'manualReopen':False}
    def rename(self,old,new=None):
        ax,pg=self.ax,self.pg;ax.click(old,'treeitem',12,True,button='right');ax.click('Rename',['menuitem','button'],8,True);ax.find('Rename','dialog')
        if new is None:pg.keyboard.press('Escape');return
        ax.click('Name','textbox');pg.keyboard.press('Control+a');pg.keyboard.insert_text(new);pg.keyboard.press('Enter')
    def renamed_tree(self):
        h,f,ax,pg=self.h,self.folder,self.ax,self.pg
        nest=f/'Nest';nest.mkdir();h.render(nest/'Child.excalidraw',fixture(h,'green'));(nest/'payload.bin').write_bytes(bytes(range(255)))
        self.refresh();ax.click('Nest','treeitem',12);pg.keyboard.press('Enter');ax.click('Child','treeitem',12);pg.keyboard.press('Enter')
        h.eventually(lambda:attr(ax,'Child','tab')['selected']=='true' and list(index(h.native_elements(pg)))==['ink_green'],12)
        old=nest/'Child.excalidraw';raw=digest(old)
        self.rename('Child','Inner.excalidraw');new=nest/'Inner.excalidraw';h.eventually(lambda:new.is_file() and not old.exists(),12);assert digest(new)==raw
        before=file_map(nest);self.rename('Nest','Renamed nest');dest=f/'Renamed nest';h.eventually(lambda:dest.is_dir() and not nest.exists(),16)
        assert file_map(dest)==before;tab=attr(ax,'Inner','tab');assert tab['selected']=='true' and tab['title'].endswith('Renamed nest/Inner.excalidraw'),tab
        self.edit(pg,dest/'Inner.excalidraw');assert not nest.exists() and digest(dest/'payload.bin')==before['payload.bin']
        return {'activeFileRemapped':tab['title'],'nestedByteDigests':before,'realAutosaveAtNewPath':True}
    def renamed_others(self):
        h,f=self.h,self.folder
        self.refresh();res={}
        for old,new in [('Reference.pdf','Updated.pdf'),('sample.bin','changed.bin')]:
            before=digest(f/old);self.rename(old,new);h.eventually(lambda:(f/new).is_file() and not (f/old).exists(),12);assert digest(f/new)==before;res[new]=before
        return res
    def refused(self):
        f=self.folder;pg,ax,h=self.pg,self.ax,self.h;before=file_map(f);self.rename('changed.bin');assert file_map(f)==before
        self.rename('changed.bin','Updated.pdf');pg.wait_for_timeout(900);assert file_map(f)==before,'collision changed on-disk files'
        # The resulting named collision can report a message/dialog and must not rename silently.
        if 'Rename' in ax.names(['dialog']):pg.keyboard.press('Escape')
        if set(ax.names(['dialog'])):pg.keyboard.press('Escape')
        prev=f.stat().st_mode&0o777;assert os.geteuid()!=0 and os.access(f,os.W_OK)
        try:
            f.chmod(0o555);assert not os.access(f,os.W_OK);self.rename('changed.bin','forbidden.bin');pg.wait_for_timeout(1200)
            assert file_map(f)==before and not (f/'forbidden.bin').exists()
        finally:f.chmod(prev)
        return {'collisionPreservedSourceAndDestination':True,'cancelPreservedAll':True,'nativeWriteDeniedOnDisposableOSDirectory':True,'byteDigestsVerified':len(before)}
    def words(self,target):return target.evaluate('()=>Object.keys('+self.h.NATIVE+'.getAppState().selectedElementIds).filter(k=>'+self.h.NATIVE+'.getAppState().selectedElementIds[k])')
    def real_click(self,target,k,shift=False):
        h,pg=self.h,self.pg;s=target.evaluate('k=>{const a='+h.NATIVE+';const e=a.getSceneElements().find(e=>e.id===k);const s=a.getAppState(),z=s.zoom.value;return [(s.scrollX+e.x+e.width/2)*z+s.offsetLeft,(s.scrollY+e.y+e.height/2)*z+s.offsetTop];}',k)
        if target!=pg:
            frame=target.frame_element().bounding_box();s=[s[0]+frame['x'],s[1]+frame['y']]
        if shift:pg.keyboard.down('Shift')
        try:pg.mouse.click(*s)
        finally:
            if shift:pg.keyboard.up('Shift')
        pg.wait_for_timeout(120)
    def edges(self):
        return [(e.get('startBinding',{}).get('elementId'),e.get('endBinding',{}).get('elementId')) for e in self.h.native_elements(self.pg) if e['type']=='arrow']
    def chain(self,reselect=False):
        h,pg,ax=self.h,self.pg,self.ax;h.opened(pg,ax,self.folder,'Order');h.show_shapes(pg,['a','b','c']);pg.keyboard.press('v')
        h.select_native(pg,[]);seq=[('c',False),('a',True),('b',True)]+([('a',True),('a',True)] if reselect else [])
        for k,shift in seq:self.real_click(pg,k,shift)
        assert set(self.words(pg))=={'a','b','c'},('native selection',self.words(pg));pg.keyboard.press('Alt+k')
        expected=[('c','b'),('b','a')] if reselect else [('c','a'),('a','b')]
        h.eventually(lambda:sorted(self.edges())==sorted(expected),10)
        current=index(h.native_elements(pg))
        for arrow in (a for a in current.values() if a['type']=='arrow'):
            for side in ('startBinding','endBinding'):assert any(b['type']=='arrow' and b['id']==arrow['id'] for b in current[arrow[side]['elementId']]['boundElements'])
        assert set(self.words(pg))=={'a','b','c'};pg.keyboard.press('Alt+k');pg.wait_for_timeout(550);assert sorted(self.edges())==sorted(expected)
        h.eventually(lambda:sum(e['type']=='arrow' for e in file_rows(self.folder/'Order.excalidraw'))==2,12)
        pg.screenshot(path=str(self.r.out/('reselected-chain.png' if reselect else 'ordered-chain.png')))
        pg.keyboard.press('Control+z');h.eventually(lambda:not self.edges(),8);h.eventually(lambda:not any(e['type']=='arrow' for e in file_rows(self.folder/'Order.excalidraw')),12)
        return {'clicks':seq,'bindingPairs':expected,'duplicateEdgesOnRepeat':0,'singleNativeUndo':True}
    def legacy(self):
        h,pg,ax=self.h,self.pg,self.ax;h.opened(pg,ax,self.folder,'Legacy');h.show_shapes(pg,['a','b','c']);h.select_native(pg,[])
        pg.keyboard.press('Alt+Enter');pg.wait_for_timeout(180);pg.keyboard.press('Alt+m');pg.wait_for_timeout(200);picked=self.words(pg);assert len(picked)==1
        pg.keyboard.press('Alt+n');pg.wait_for_timeout(180);pg.keyboard.press('Alt+m');pg.wait_for_timeout(220);pair=self.words(pg);assert len(pair)==2
        other=next(k for k in pair if k!=picked[0]);pg.keyboard.press('Alt+k');h.eventually(lambda:self.edges()==[(picked[0],other)],9)
        h.eventually(lambda:any(e['type']=='arrow' for e in file_rows(self.folder/'Legacy.excalidraw')),13)
        return {'markA':picked[0],'markB':other,'nativeEdge':self.edges()}
    def organize(self,whole=False):
        h,pg,ax=self.h,self.pg,self.ax
        if not whole:
            h.opened(pg,ax,self.folder,'Scope');h.show_shapes(pg,None);pg.wait_for_timeout(300)
            # Native undo repairs initially imported, estimated text/binding geometry
            # even without this extension. Obtain its repeatable baseline first, with
            # two reversible native test-fixture operations; compare EXACT data below.
            controls=[]
            for _ in range(2):
                pg.evaluate('()=>{const a='+h.NATIVE+';a.updateScene({elements:a.getSceneElements().map(e=>({...e,x:e.x+3,version:e.version+1,versionNonce:((e.versionNonce||0)+17)%2147483647})),captureUpdate:"IMMEDIATELY"});document.querySelector(".excalidraw").focus({preventScroll:true});}')
                pg.wait_for_timeout(260);pg.keyboard.press('Control+z');pg.wait_for_timeout(430)
                controls.append({k:body(e) for k,e in index(h.native_elements(pg)).items()})
            assert controls[0]==controls[1],('native import-history fixture did not stabilize',list(controls[1]))
        a=index(h.native_elements(pg));pr=self.folder/'Scope.excalidraw';selected=[] if whole else ['lf','middle','rt','edge-lf-middle','edge-middle-rt']
        h.select_native(pg,selected);ax.click('Organize mind map','button',16)
        should=['far-a','far-b','far-c'] if whole else ['lf','middle','rt'];rows=h.eventually(lambda:(b if any(body(a[k])!=body(b[k]) for k in should) else None) if (b:=index(h.native_elements(pg))) else None,16)
        if not whole:
            for k in ['outside','outside-text','far-a','far-b','far-c','far-a-text','far-b-text','far-c-text']:assert body(rows[k])==body(a[k]),('unselected moved',k)
            e=rows['edge-rt-outside'];assert e['startBinding']['elementId']=='rt' and e['endBinding']['elementId']=='outside'
        h.eventually(lambda:all(body(index(file_rows(pr))[k])==body(rows[k]) for k in should),17);before=pr.read_bytes()
        h.select_native(pg,selected);ax.click('Organize mind map','button');pg.wait_for_timeout(1600)
        assert all(body(e)==body(rows[k]) and e.get('points')==rows[k].get('points') for k,e in index(h.native_elements(pg)).items());assert pr.read_bytes()==before
        h.show_shapes(pg,should);pg.wait_for_timeout(250);pg.screenshot(path=str(self.r.out/('whole-layout.png' if whole else 'selection-layout.png')))
        if not whole:
            pg.locator('.excalidraw').first.evaluate('e=>e.focus({preventScroll:true})');pg.keyboard.press('Control+z')
            def undo_exact():
                restored=index(h.native_elements(pg));differences=[k for k in a if k not in restored or body(restored[k])!=body(a[k])]
                assert set(restored)==set(a) and not differences,('single native undo did not restore canonical import',differences[:12]);return True
            h.eventually(undo_exact,9)
        return {'selected':selected,'movedShapeIds':[k for k in should if body(a[k])!=body(rows[k])],'repeatChangedDiskBytes':False,'outsideScopePreserved':not whole}
    def native_colors(self):
        return self.pg.evaluate("""()=>{const e=document.querySelector('.excalidraw'),h=document.querySelector('#exr-shell');return {native:getComputedStyle(e).getPropertyValue('--color-primary').trim(),shell:getComputedStyle(h).getPropertyValue('--brand').trim(),palette:document.documentElement.dataset.exrPalette||'',mode:h.dataset.theme};}""")
    def theme(self,after=False):
        pg,ax,h=self.pg,self.ax,self.h;p=self.folder/'Alpha.excalidraw';old=file_map(self.folder);native=list(map(body,h.native_elements(pg)))
        if not after:
            prior=self.native_colors();ax.click('Settings','button');keychoice(pg,ax,'Interface palette','Ocean');ax.click('Done','button')
            out=h.eventually(lambda:(v if v['palette']=='ocean' and v['native']!=prior['native'] and v['shell']!=prior['shell'] else None) if (v:=self.native_colors()) else None,8);self.theme_ocean=out
            pg.screenshot(path=str(self.r.out/'theme-ocean.png'))
        else:
            self.reload();h.eventually(lambda:self.tab('Alpha'),18);out=h.eventually(lambda:(v if v['palette']=='ocean' and v['native']==self.theme_ocean['native'] and v['shell']==self.theme_ocean['shell'] else None) if (v:=self.native_colors()) else None,8)
            pg.locator('button[data-testid="main-menu-trigger"]').click();pg.wait_for_timeout(180);roles=['button','menuitem','radio','menuitemradio','switch'];dark=next(n for n in ax.names(roles) if 'dark' in n.lower());ax.click(dark,roles);pg.keyboard.press('Escape');h.eventually(lambda:self.native_colors()['mode']=='dark' and self.native_colors()['palette']=='ocean',8)
            pg.screenshot(path=str(self.r.out/'theme-dark.png'))
            # Put the native editor and palette back in their initial light mode for export.
            pg.locator('button[data-testid="main-menu-trigger"]').click();pg.wait_for_timeout(180);modes=[n for n in ax.names(roles) if 'light' in n.lower() or 'dark' in n.lower()];assert modes
            ax.click(next((n for n in modes if 'light' in n.lower()),modes[0]),roles);pg.keyboard.press('Escape');h.eventually(lambda:self.native_colors()['mode']=='light',9)
            ax.click('Settings','button');keychoice(pg,ax,'Interface palette','Classic');ax.click('Done','button')
        pg.wait_for_timeout(1100);assert file_map(self.folder)==old and list(map(body,h.native_elements(pg)))==native
        return {'appliedPalette':out,'surfaceScreenshot':True,'sceneAndPhysicalFilesUnchanged':True}
    def export(self,ext,expected,target=None):
        from PIL import Image
        target=target or self.pg;pg,ax,h=self.pg,self.ax,self.h;before=file_map(self.folder);scene=list(map(body,h.native_elements(target)))
        ax.click('Export drawing','button');ax.find('Export drawing','dialog',9)
        keychoice(pg,ax,'Format',ext)
        if ext=='png':
            ax.click('Long edge (px)','spinbutton');pg.keyboard.press('Control+a');pg.keyboard.insert_text('1003');pg.keyboard.press('Tab')
            c=attr(ax,'Transparent background','checkbox','function(){return {on:this.checked};}')
            if not c['on']:ax.click('Transparent background','checkbox')
        with pg.expect_download(timeout=30000) as ctx:ax.click('Download','button')
        dl=ctx.value;assert dl.failure() is None and dl.suggested_filename.lower().endswith('.'+ext),(dl.suggested_filename,dl.failure())
        expected_name='Alpha' if expected=='green' else 'Beta';assert expected_name.lower() in dl.suggested_filename.lower()
        stem=self.root/(expected+'-'+ext);src=stem.with_suffix('.'+ext);dl.save_as(str(src));img=download_picture_helper(src,ext,stem.with_name(stem.name+'-raster'));evidence={'length':src.stat().st_size,'sha256':digest(src),'name':dl.suggested_filename}
        if ext=='svg':
            # This must contain native vectors/text and an embedded image, not a single whole-board screenshot.
            tags=[e.tag.rsplit('}',1)[-1] for e in img.iter()]
            assert 'path' in tags and ('text' in tags or tags.count('path')>4) and 'image' in tags
            assert any(v.startswith('data:image/') for e in img.iter() for k,v in e.attrib.items() if k.rsplit('}',1)[-1] in ('href','src'))
            # Render as an image, not HTML. Do not open the SVG as an active document.
            from base64 import b64encode
            import io
            page=self.ctx.new_page()
            try:
                page.set_content('<img id="s" style="max-width:440px;height:auto" alt="QA SVG">');page.locator('img').evaluate('(i,data)=>{i.src=data}', 'data:image/svg+xml;base64,'+b64encode(src.read_bytes()).decode());page.wait_for_function('document.images[0].complete && document.images[0].naturalWidth>0')
                img=Image.open(io.BytesIO(page.locator('img').screenshot())).convert('RGBA');evidence['svgRendered']=True
            finally:page.close();pg.bring_to_front()
        if ext=='png':
            assert max(img.size)==1003 and img.width>img.height*1.3,img.size;alpha=img.getchannel('A');assert alpha.getextrema()==(0,255),alpha.getextrema();evidence['pngPixels']=list(img.size);evidence['transparent']=True
        evidence['ink']=color_check(img,expected)
        if expected=='green':evidence['richInk']=rich_ink(img)
        pg.wait_for_timeout(350);assert list(map(body,h.native_elements(target)))==scene and file_map(self.folder)==before
        return evidence
    def split_export(self):
        h,pg,ax=self.h,self.pg,self.ax;ax.click('Split view','button');ax.find('Open in other pane','dialog');ax.click('Beta','button')
        def ready():
            pg.wait_for_timeout(80);return next((f for f in pg.frames if urlsplit(f.url).hostname==self.id and urlsplit(f.url).path=='/editor-pane.html'),None)
        f=h.eventually(ready,22);h.await_native(f);h.eventually(lambda:'ink_red' in index(h.native_elements(f)),13)
        f.locator('canvas.interactive').first.click(position={'x':80,'y':150},force=True);h.eventually(lambda:attr(ax,'Beta','tab')['selected']=='true',9);pg.wait_for_timeout(1500)
        prior=self.native_colors();old=file_map(self.folder)
        ax.click('Settings','button');keychoice(pg,ax,'Interface palette','Evergreen');ax.click('Done','button')
        def both():
            value=self.native_colors();child=f.evaluate("()=>({pal:document.documentElement.dataset.exrPalette,color:getComputedStyle(document.querySelector('.excalidraw')).getPropertyValue('--color-primary').trim()})")
            return {'primary':value,'secondary':child} if value['palette']=='evergreen' and child['pal']=='evergreen' and child['color']==value['native'] and value['native']!=prior['native'] else None
        themes=h.eventually(both,11);pg.screenshot(path=str(self.r.out/'split-green-theme.png'))
        assert file_map(self.folder)==old
        f.locator('canvas.interactive').first.click(position={'x':80,'y':150},force=True);res=self.export('png','red',f);res['splitInterfaceColors']=themes;return res
    def upseed(self):
        h,pg,ax=self.h,self.pg,self.ax;ax.click('Settings','button');ax.click('Animate navigation','checkbox');ax.click('Done','button')
        h.opened(pg,ax,self.folder,'Beta');pg.wait_for_timeout(1400)
        self.oldpre=h.eventually(lambda:(v if v['keyboard']['settings']['animations'] is False else None) if (v:=h.snapshot_legacy(h.get_keeper(pg))) else None,9)
        self.oldbytes=file_map(self.folder);return {'knownWorkingOldVersion':'0.3.0','oldExtensionId':self.id,'populatedFiles':len(self.oldbytes),'retainedReadHandle':self.oldpre['read'],'animationDisabled':True}
    def upgrade(self):
        ctx,pg,ax,h=self.ctx,self.pg,self.ax,self.h;mg=ctx.new_page();mg.goto('chrome://extensions');mg.bring_to_front();toggle=mg.locator('#devMode');toggle.wait_for(state='visible')
        if toggle.get_attribute('aria-pressed')!='true' and toggle.get_attribute('aria-checked')!='true' and not toggle.evaluate('x=>!!x.checked'):toggle.click()
        card=mg.locator('extensions-item#'+self.id);ver=card.locator('#version');assert ver.inner_text().strip()=='0.3.0'
        assert card.locator('#name').inner_text().strip()=='Excalidraw Revamped' and self.root.name.startswith('exr-independent-') and self.ext.name=='unpacked' and not self.ext.is_symlink()
        fresh=self.root/'candidate';h.unpack(self.args.zip,fresh,self.args.version);self.ext.rename(self.root/'old');fresh.rename(self.ext)
        card.locator('#dev-reload-button').click();h.eventually(lambda:ver.inner_text().strip()==self.args.version and card.get_attribute('id')==self.id,16);mg.close()
        pg.bring_to_front();self.reload();return {'afterVersion':self.args.version,'sameId':self.id,'sameProfile':True,'ChromeDeveloperReload':True}
    def retained(self):
        h,pg,ax=self.h,self.pg,self.ax;keeper=next((p for p in self.ctx.pages if urlsplit(p.url).hostname==self.id and p.url.endswith('#companion')),None)
        temporary=keeper is None
        if temporary:keeper=self.ctx.new_page();keeper.goto('chrome-extension://'+self.id+'/workspace-picker.html#companion')
        try:new=h.snapshot_legacy(keeper)
        finally:
            if temporary:keeper.close();pg.bring_to_front()
        old=self.oldpre;assert (new['workspace'],new['active'])==(old['workspace'],old['active']) and new['keyboard']['settings']['animations'] is False and old['session']['tabs']==new['session']['tabs']
        assert file_map(self.folder)==self.oldbytes
        for k,v in old['keyboard']['overrides'].items():assert new['keyboard']['overrides'][k]==v
        return {'beforeAndAfterWorkspaceIdEqual':True,'previousTabOrderPreserved':True,'nondefaultPreferencePreserved':True,'allFileHashesEqual':True}
    def reopen_after_upgrade(self):
        h,pg,ax=self.h,self.pg,self.ax
        # When Chrome revokes file permissions after the developer reload, only use
        # a visible user reconnect to the already-chosen synthetic folder. Never re-select a board.
        def status():
            names=ax.names(['button'])
            if 'Save status: Reconnect folder' in names or any('reconnect folder' in x.casefold() for x in names):return 'reconnect'
            if 'Beta' in ax.names(['tab']) and attr(ax,'Beta','tab')['selected']=='true' and 'ink_red' in index(h.native_elements(pg)):return 'attached'
            return None
        x=h.eventually(status,18)
        if x=='reconnect':
            ax.click('Workspace folders','button');ax.click('Reconnect folder',['menuitem','button']);q=h.eventually(lambda:next((t for t in (pg.wait_for_timeout(60) or self.ctx.pages) if urlsplit(t.url).hostname==self.id and 'workspace-picker.html' in t.url and not t.url.endswith('#companion')),None),16)
            q.bring_to_front();q.locator('#title').filter(has_text=re.compile(r'^Reconnect your workspace$')).wait_for(timeout=14000);q.locator('#description').filter(has_text=re.compile(r'^Allow this extension to read and write boards in “boards”\.$')).wait_for(timeout=14000)
            q.get_by_role('button',name='Reconnect folder',exact=True).click();done=[False]
            def connected():
                pg.wait_for_timeout(90)
                if 'Beta' in ax.names(['tab']) and (attr(ax,'Beta','tab')['selected']=='true') and 'ink_red' in index(h.native_elements(pg)):return True
                if not done[0]:
                    for script,params in [('native_file_consent.py',['boards','--decision','Allow']),('fit-upgrade-restore-consent.py',[])]:
                        r=subprocess.run(['/usr/bin/python3',str(self.args.support/script),*params],capture_output=True,text=True,timeout=10)
                        if not r.returncode:done[0]=True;break
                return False
            h.eventually(connected,45);pg.bring_to_front()
        h.eventually(lambda:self.tab('Beta'),12);written=self.edit(pg,self.folder/'Beta.excalidraw')
        assert all(digest(self.folder/k)==v for k,v in self.oldbytes.items() if k!='Beta.excalidraw')
        return {'manualBoardOpen':False,'renewedFolderPermission':x=='reconnect','verifiedDestination':'Beta.excalidraw','writtenElementId':written}
def main():
    pa=argparse.ArgumentParser(description=__doc__);pa.add_argument('--track',required=True,choices=CONTRACT);pa.add_argument('--zip',type=Path,required=True);pa.add_argument('--version',required=True);pa.add_argument('--evidence',type=Path,required=True);pa.add_argument('--old-zip',type=Path);pa.add_argument('--browser',default=os.environ.get('EXR_BROWSER'));pa.add_argument('--support',type=Path,default=HERE);a=pa.parse_args()
    sys.path.insert(0,str(a.support));h=module('v04_test_driver_support',a.support/'fit-upgrade.py');from live import root_bridge_audit
    a.evidence.mkdir(exist_ok=True,parents=True);r=h.Report(a.evidence);cases=CONTRACT[a.track];r.metadata={'isolated_track':a.track,'artifact_sha256':digest(a.zip),'version':a.version}
    (a.evidence/'SHA256SUMS.txt').write_text(f"{r.metadata['artifact_sha256']}  excalidraw-revamped-v{a.version}.zip\n");r.flush()
    try:
        assert sys.flags.optimize==0 and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('DISPLAY'),'Uses an actual folder in a disposable headed CI environment'
        u=a.track=='v04-upgrade'
        if u:
            assert a.old_zip and digest(a.old_zip)==OLD,'Needs exact shipped v0.3.0 ZIP';r.metadata['baseline_sha256']=OLD;r.flush()
        with tempfile.TemporaryDirectory(prefix='exr-independent-') as td,h.sync_playwright() as pw:
            root=Path(td);f=root/'boards';f.mkdir();ext=root/'unpacked';h.unpack(a.old_zip if u else a.zip,ext,'0.3.0' if u else a.version)
            for name,kind in [('Alpha','green'),('Beta','red'),('Order','ordered'),('Legacy','ordered'),('Scope','map')]:h.render(f/(name+'.excalidraw'),rich_green(h) if name=='Alpha' and a.track=='v04-presentation' else fixture(h,kind))
            (f/'sample.bin').write_bytes(bytes([(i*197+31)%256 for i in range(3593)]));(f/'qa-private-inactive-7d13.bin').write_bytes(b'qa-inactive-payload-13478')
            import pdf_fixture as pf
            # Simple valid PDF necessary also for the read-only file listing, built without runtime network.
            (f/'Reference.pdf').write_bytes(pf.pdf())
            opts={'headless':False,'ignore_default_args':['--disable-extensions'],'args':['--disable-dev-shm-usage','--no-first-run','--force-renderer-accessibility','--disable-extensions-except='+str(ext),'--load-extension='+str(ext)],'accept_downloads':True,'viewport':{'width':1440,'height':940},'device_scale_factor':1,'locale':'en-US'}
            if a.browser:opts['executable_path']=a.browser
            else:opts['channel']='chromium'
            ctx=pw.chromium.launch_persistent_context(str(root/'profile'),**opts)
            try:
                d=Trial(h,ctx.pages[0],root,f,ext,a,r);r.onfailure=lambda k:d.pg.screenshot(path=str(a.evidence/('failure-'+k+'.png')),timeout=4500) and 'Recorded actual browser output'
                d.case(cases[0],d.start)
                if a.track=='v04-workspace':
                    steps=[d.tabs,lambda:d.restored(False),lambda:d.restored(True),d.renamed_tree,d.renamed_others,d.refused,lambda:root_bridge_audit(d.pg)]
                elif a.track=='v04-canvas':steps=[lambda:d.chain(False),lambda:d.chain(True),d.legacy,lambda:d.organize(False),lambda:d.organize(True)]
                elif a.track=='v04-presentation':steps=[lambda:d.theme(False),lambda:d.theme(True),lambda:d.export('svg','green'),lambda:d.export('png','green'),lambda:d.export('pdf','green'),d.split_export]
                else:steps=[d.upseed,d.upgrade,d.retained,d.reopen_after_upgrade]
                assert len(steps)+1==len(cases)
                for k,fn in zip(cases[1:],steps):d.case(k,fn)
            finally:ctx.close()
        assert all(r.cases.get(k,{}).get('status')=='pass' for k in cases)
    except Exception as e:
        r.metadata['error']=str(e).split('Call log:')[0][:840];r.blocked(cases,'Not measured after missing prerequisite or earlier failure');print(r.metadata['error'],file=sys.stderr);return 1
    r.flush();return 0
if __name__=='__main__':sys.exit(main())
