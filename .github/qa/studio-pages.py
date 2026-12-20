#!/usr/bin/env python3
"""Check the exact staged or public site in a disposable Chromium session."""
import argparse, contextlib, http.server, json, re, threading
from pathlib import Path
from urllib.parse import urljoin
from playwright.sync_api import expect, sync_playwright

BASE='/Excalidraw-Revamped/'
P=Path(__file__).resolve().parents[2]
VERSION='v0.8.1'
VERSION_PAINTED=re.compile(r'^'+re.escape(VERSION)+r'$',re.IGNORECASE)
DOWNLOAD='https://github.com/K0g1/Excalidraw-Revamped/releases/download/'+VERSION+'/excalidraw-revamped-'+VERSION+'.zip'
VIEWPORTS=[('desktop',1440,900,'no-preference'),('mobile',390,844,'reduce'),('tablet',768,1024,'reduce')]
WAIT=7000

@contextlib.contextmanager
def serve(root):
    class Handler(http.server.SimpleHTTPRequestHandler):
        def do_GET(self):
            path,sep,q=self.path.partition('?')
            if not path.startswith(BASE):return self.send_error(404)
            self.path='/'+path[len(BASE):]+(sep+q if sep else '')
            return super().do_GET()
        def log_message(self, *_):pass
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),lambda *a,**k:Handler(*a,**k,directory=str(root)))
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    try:yield f'http://127.0.0.1:{server.server_port}'+BASE
    finally:server.shutdown();server.server_close();thread.join(3)

def version(badge):
    expect(badge).to_be_visible()
    expect(badge).to_have_text(VERSION)
    # Chromium innerText honors the release badge's CSS text-transform. Only
    # presentation case may differ: the entire visible token must still match.
    expect(badge).to_have_text(VERSION_PAINTED,use_inner_text=True)
    return {'markup':badge.text_content().strip(),'rendered':badge.inner_text().strip()}

def viewport(p,base,name,motion,row,out):
    def go(path):
        p.goto(base+path,wait_until='domcontentloaded')
        expect(p).to_have_url(base+path)
    def no_overflow():
        size=p.evaluate('()=>[document.documentElement.scrollWidth,innerWidth]')
        assert size[0]<=size[1]+1, {'horizontalOverflow':size[0]-size[1],'widths':size}
    def image(selector='#shot',file=None,min_width=0):
        shot=p.locator(selector);expect(shot).to_be_visible()
        actual=shot.get_attribute('src')
        assert actual,{'missingSource':selector}
        expected=urljoin(base,'assets/images/'+file) if file else urljoin(base,actual)
        assert expected.startswith(urljoin(base,'assets/images/')),{'outsideGallery':expected}
        shot.scroll_into_view_if_needed()  # real lazy loading, not a programmatic preload
        p.wait_for_function('''([s,u,w])=>{const i=document.querySelector(s);
          return i?.currentSrc===u&&i.complete&&i.naturalWidth>w&&i.naturalHeight>0}''',arg=[selector,expected,min_width],timeout=WAIT)
        return expected
    book=p.locator('#handbook article')
    def section(slug,anchor,title):
        path='#/docs/'+slug+'/'+anchor;go(path)
        heading=book.locator('h2#'+anchor);expect(heading).to_be_in_viewport()
        expect(heading.get_by_role('link',name='Link to '+title,exact=True)).to_have_attribute('href',path)

    row['stage']='landing'
    go('');expect(p.locator('#title')).to_be_visible()
    row['releaseBadge']=version(p.locator('.release > span'));no_overflow()
    download=p.get_by_role('link',name='Get the extension',exact=True)
    expect(download).to_be_visible();expect(download).to_have_attribute('href',DOWNLOAD)
    row['stage']='motion/navigation'
    reduced=motion=='reduce';html=p.locator('html');motion_toggle=p.locator('#motion')
    assert p.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")==reduced
    if reduced:
        expect(html).to_have_attribute('data-motion','off');expect(motion_toggle).to_be_hidden()
        assert download.evaluate("e=>{const s=getComputedStyle(e);return s.animationName==='none'&&s.transitionDuration==='0s'}")
        menu=p.get_by_role('button',name='Navigation menu',exact=True)
        expect(menu).to_be_visible();expect(menu).to_have_attribute('aria-controls','nav')
        expect(menu).to_have_attribute('aria-expanded','false');menu.click();expect(menu).to_have_attribute('aria-expanded','true')
        p.get_by_role('navigation',name='Main',exact=True).get_by_role('link',name='Workspace',exact=True).click()
        expect(p).to_have_url(base+'#/s/screens');expect(menu).to_have_attribute('aria-expanded','false')
    else:
        expect(html).to_have_attribute('data-motion','on')
        p.get_by_role('button',name='Pause animation',exact=True).click();expect(html).to_have_attribute('data-motion','off')
        p.get_by_role('button',name='Play animation',exact=True).click();expect(html).to_have_attribute('data-motion','on')

    row['stage']='Workspace Studio gallery'
    go('#/s/screens/studio');expect(p.locator('.light-table')).to_have_attribute('data-exhibit','studio')
    expect(p.locator('.topics button[aria-controls="about-studio"]')).to_have_attribute('aria-expanded','true')
    row['galleryBadge']=version(p.locator('.camera-version'))
    versions=p.get_by_role('group',name='Screenshot version',exact=True)
    for view,file in [('Shape','studio-default.png'),('Theme','studio-appearance.png'),('Magnifier','studio-lens.png')]:
        row['stage']='gallery: '+view
        choice=versions.get_by_role('button',name=view,exact=True)
        choice.click();expect(choice).to_have_attribute('aria-pressed','true')
        expected=image(file=file,min_width=800)
        p.get_by_role('button',name='Enlarge screenshot: Workspace Studio, '+view,exact=True).click()
        dialog=p.get_by_role('dialog',name='Full screenshot',exact=True);expect(dialog).to_be_visible()
        source=dialog.get_by_role('link',name='Original image',exact=True)
        expect(source).to_be_visible();expect(source).to_have_attribute('href',expected)
        expect(source).to_have_attribute('target','_blank')
        assert {'noopener','noreferrer'} <= set((source.get_attribute('rel') or '').split())
        image('#lightbox .zoom img',file,800)
        p.keyboard.press('Escape');expect(dialog).to_be_hidden()
    no_overflow();gallery=name+'-gallery.png'
    p.locator('.viewer').screenshot(path=out/gallery,animations='disabled');row['galleryScreenshot']=gallery
    if name=='desktop':
        row['stage']='existing gallery'
        for btn in p.locator('.topics h3 button').all():
            btn.click();expect(btn).to_have_attribute('aria-expanded','true');image()
            for choice in p.locator('#versions button:not([data-movie]):not([data-split])').all():
                choice.click();expect(choice).to_have_attribute('aria-pressed','true');image()
        row['stage']='keyboard comparison'
        go('#/s/screens/organize');expect(p.locator('.light-table')).to_have_attribute('data-exhibit','organize')
        versions.get_by_role('button',name='Compare',exact=True).press('Enter')
        slider=p.get_by_role('slider',name='Show more of the before image',exact=True)
        expect(slider).to_be_focused();expect(slider).to_have_attribute('aria-describedby','compare-description')
        desc=p.locator('#compare-description')
        expect(desc).to_contain_text('Before: Scattered Field Atlas');expect(desc).to_contain_text('After: Field Atlas branches')
        slider.press('ArrowRight');expect(slider).to_have_attribute('aria-valuetext','51% before, 49% after')

    row['stage']='handbook and deep links'
    go('#/docs/appearance');expect(book.get_by_role('heading',name='Workspace Studio',level=1,exact=True)).to_be_visible()
    expect(book.get_by_text('Browse 25 themes',exact=True)).to_be_visible();no_overflow()
    section('appearance','read-small-objects-without-zooming','Read small objects without zooming')
    row['stage']='after-edit Fit instructions and release notes'
    fit_path='#/docs/fit/fit-after-editing-a-label'
    discover=book.get_by_role('link',name='Fit shapes after editing their labels',exact=True)
    expect(discover).to_be_visible();expect(discover).to_have_attribute('href',fit_path)
    section('releases','workspace-studio','Workspace Studio')
    released=book.locator('li').filter(has_text='Fit shapes after editing their labels')
    expect(released).to_contain_text('ordinary attached arrow’s tip and existing caption follow')
    expect(released).to_contain_text('No extra Fit shortcut or nudge. Manual Fit remains the default.')
    expect(released.get_by_role('link',name='Fit after editing a label',exact=True)).to_have_attribute('href',fit_path)
    section('fit','fit-after-editing-a-label','Fit after editing a label')
    instructions=book.locator('p').filter(has_text='With after-edit selected instead of live fitting,')
    expect(instructions).to_have_text('With after-edit selected instead of live fitting, the box fits automatically when you finish changing its label. If an ordinary attached arrow has its own caption, the arrow tip and existing caption move with the box. No Fit shortcut or nudge is needed.')
    instructions.scroll_into_view_if_needed();expect(instructions).to_be_in_viewport()
    expect(book.locator('li').filter(has_text='Fit shapes manually')).to_contain_text('is the default')
    expect(book.locator('p').filter(has_text='A locked arrow or caption')).to_contain_text('unsafe route can leave the box unchanged')
    live=book.locator('li').filter(has_text='Fit shapes while editing their labels')
    expect(live).to_contain_text('the tip and its existing caption follow the changing box before you finish editing.')
    row['afterEditFit']={'fitArticle':True,'studioLink':True,'releasesLinkAndScope':True,'liveFitContrast':True}
    no_overflow()
    row['stage']='Mac branch preview discovery, deep link, and visible instructions'
    ghost_path='#/docs/keyboard/preview-branches-on-mac'
    section('releases','workspace-studio','Workspace Studio')
    ghost_release=book.locator('li').filter(has_text='preview three branches from the same shape')
    expect(ghost_release.get_by_role('link',name='Preview branches on Mac',exact=True)).to_have_attribute('href',ghost_path)
    expect(ghost_release).to_contain_text('one Undo removes the batch after release')
    section('appearance','shape-defaults-and-branches','Shape defaults and branches')
    ghost_link=book.get_by_role('link',name='preview branches before adding them',exact=True)
    expect(ghost_link).to_have_attribute('href',ghost_path)
    ghost_link.click();expect(p).to_have_url(base+ghost_path)
    ghost_heading=book.locator('h2#preview-branches-on-mac')
    expect(ghost_heading).to_be_in_viewport()
    expect(ghost_heading.get_by_role('link',name='Link to Preview branches on Mac',exact=True)).to_have_attribute('href',ghost_path)
    for part,phrase in [
        ('one above the same starting shape','→ → ↑'),
        ('Holding down an arrow key','does not add repeats'),
        ('select the last new shape','One Undo removes the whole batch'),
        ('before releasing Command','nothing from the batch is saved'),
    ]:
        key_step=book.locator('ol > li').filter(has_text=part)
        expect(key_step).to_contain_text(phrase)
        key_step.scroll_into_view_if_needed();expect(key_step).to_be_in_viewport()
    other_keys=book.locator('p').filter(has_text='still adds one branch immediately')
    expect(other_keys).to_contain_text('still adds a branch immediately')
    expect(other_keys).to_contain_text('still add a separate shape')
    row['macBranchPreview']={'studioLinkFollowed':True,'releaseLink':True,'visibleStepsAndKeyDifferences':True}
    no_overflow()
    section('keyboard','customize-every-key','Customize shortcuts')
    row['stage']='platform-specific handbook keys'
    go('#/docs/keyboard/create-and-connect')
    row['branchShortcuts']={}
    methods=(('↑','above'),('→','on the right'),('↓','below'),('←','on the left'))
    key_labels=book.locator('[data-branch-arrows] .chord')
    def os_switch(os):
        page_switch=p.locator('#handbook').get_by_role('button',name=os,exact=True)
        page_switch.click();expect(page_switch).to_have_attribute('aria-pressed','true')
    for os,mods in [('Mac',['Command','Control']),('Windows',['Ctrl','Alt'])]:
        os_switch(os)
        expect(key_labels).to_have_count(4)
        assert key_labels.evaluate_all("rows=>rows.map(r=>[...r.querySelectorAll('kbd')].map(k=>k.title))")==[
            mods+[arrow] for arrow,_ in methods]
        row['branchShortcuts'][os]={'handbook':True,'directions':[arrow for arrow,_ in methods]}
        no_overflow()
    expect(book.get_by_text('Chrome can use',exact=False)).to_contain_text('switch browser tabs')
    row['stage']='shortcut map; literal Mac Control and unchanged Windows'
    go('#/docs/shortcuts');search=book.get_by_role('searchbox',name='Filter shortcuts',exact=True)
    commands=p.locator('#commands-list')
    layers=book.get_by_role('group',name='Modifiers',exact=True)
    result=p.locator('#key-result')
    search.fill('select its arrow')
    expect(commands.get_by_text('and select its arrow',exact=False)).to_have_count(4)
    for os,first,second,queries in [
        ('Mac','Command','Control',['Ctrl+Cmd+↑','Command + Control + ArrowRight','Control + Command + Down arrow','⌘⌃←']),
        ('Windows','Ctrl','Alt',['Ctrl + Alt + ↑','Ctrl + Alt + ArrowRight','Control + Alt + Down arrow','Ctrl + Alt + ←']),
    ]:
        os_switch(os)
        if os=='Windows':expect(layers.locator('[data-mod=Control]')).to_be_hidden()
        layers.get_by_role('button',name='Clear',exact=True).click()
        primary=layers.get_by_role('button',name=first,exact=True)
        secondary=layers.get_by_role('button',name=second,exact=True)
        primary.press('Enter');secondary.press('Enter')
        expect(primary).to_have_attribute('aria-pressed','true');expect(secondary).to_have_attribute('aria-pressed','true')
        for (arrow,direction),query in zip(methods,queries,strict=True):
            action='Add a connected shape '+direction+' and select its arrow'
            search.fill(query)
            expect(commands.locator(':scope > div')).to_have_count(1)
            expect(commands.get_by_text(action,exact=True)).to_be_visible()
            cap=book.get_by_role('button',name=arrow+': '+action,exact=True)
            expect(cap).to_be_enabled();cap.press('Enter');expect(result).to_contain_text(action)
            assert result.locator('kbd').evaluate_all('ks=>ks.map(k=>k.title)')==[first,second,arrow]
        if os=='Mac':
            palette=book.locator('.console')
            assert palette.evaluate('''e=>{const b=e.getBoundingClientRect();return b.left>=0&&
              b.right<=innerWidth&&[...e.querySelectorAll('.mod-row button:not([hidden])')].every(a=>{
                const r=a.getBoundingClientRect();return r.width>0&&r.left>=b.left&&r.right<=b.right;
              });}''')
            palette.screenshot(path=out/(name+'-mac-shortcut-map.png'),animations='disabled')
            search.fill('⌘⌥←')
            expect(commands.get_by_text('and select its arrow',exact=False)).to_have_count(0)
            layers.get_by_role('button',name='Clear',exact=True).click()
            primary.press('Enter');layers.get_by_role('button',name='Option',exact=True).press('Enter')
            for arrow,_ in methods:expect(book.locator('[data-cap="'+arrow+'"]')).to_be_disabled()
        row['branchShortcuts'][os].update(exactSearchAndLayer=True)
        no_overflow()
    for os,modifier in [('Windows','Alt'),('Mac','Option')]:
        os_switch(os);search.fill(modifier+' + Shift + I')
        fill=commands.get_by_text('Cycle fill colour (10 colours)',exact=True)
        insert=commands.get_by_text('Insert shape into arrow',exact=True)
        expect(fill).to_be_visible();expect(insert).to_have_count(0)
        search.fill(modifier+' + Shift + J');expect(insert).to_be_visible();expect(fill).to_have_count(0)
    layers.get_by_role('button',name='Clear',exact=True).click()
    search.fill('');book.locator('[data-cap="Backtick"]').click()
    expect(result).to_contain_text('Open or cycle the shape/connector type switcher');no_overflow()
    row['stage']='global Mac chord search and deep link'
    global_button=p.get_by_role('button',name='Search docs and shortcuts',exact=True)
    global_button.click();global_finder=p.get_by_role('dialog',name='Search the handbook',exact=True)
    global_finder.get_by_role('searchbox',name='Search docs and shortcuts',exact=True).fill('⌘⌃←')
    hit=global_finder.get_by_role('link',name=re.compile(r'^Add a connected shape on the left and select its arrow'))
    expect(hit).to_be_visible();expect(global_finder.locator('#hits a')).to_have_count(1)
    expect(hit).to_have_attribute('href',re.compile(r'^#/docs/shortcuts/all-bindings\?q='))
    hit.click();expect(global_finder).to_be_hidden()
    expect(commands.get_by_text('Add a connected shape on the left and select its arrow',exact=True)).to_be_visible()
    row['branchShortcuts']['Mac']['globalExactSearchLink']=True;no_overflow()
    row['stage']='site search'
    go('#/');p.get_by_role('button',name='Search docs and shortcuts',exact=True).click()
    finder=p.get_by_role('dialog',name='Search the handbook',exact=True)
    finder.get_by_role('searchbox',name='Search docs and shortcuts',exact=True).fill('Workspace Studio')
    hit=finder.locator('#hits a[href="#/docs/appearance"]');expect(hit).to_be_visible();expect(hit).to_contain_text('Workspace Studio')
    p.keyboard.press('Escape');expect(finder).to_be_hidden()
    row['stage']='keyboard playground'
    go('#/s/keys');p.locator('#commands button[data-act="ArrowRight"]').click()
    undo=p.locator('#undo');expect(undo).to_be_enabled();undo.click();expect(undo).to_be_disabled();no_overflow()
    # The sample uses real key events independently of the handbook's binding strings.
    canvas=p.locator('#canvas'); cards=canvas.locator('.note'); ghost=canvas.locator('[data-preview-star]')
    os_demo=lambda os:p.locator('#keys [data-os="'+os+'"]').click()
    os_demo('mac');expect(p.locator('#batch-help')).to_be_visible();canvas.focus();expect(cards).to_have_count(3)
    p.keyboard.down('Meta')
    for key in ['ArrowRight','ArrowRight','ArrowUp']:p.keyboard.press(key)
    expect(ghost).to_have_count(3);expect(cards).to_have_count(3);expect(undo).to_be_disabled()
    loc=canvas.evaluate("""el=>[...el.querySelectorAll('[data-preview-star] rect')].map(r=>[+r.getAttribute('x')+64,+r.getAttribute('y')+29])""")
    assert loc[0][0]>270 and loc[1][0]>270 and loc[2][1]<188 and loc[0]!=loc[1],loc
    expect(canvas.locator('.chosen')).to_have_attribute('aria-label','Vega')
    canvas.screenshot(path=out/(name+'-batch-preview.png'),animations='disabled')
    p.keyboard.up('Meta');expect(ghost).to_have_count(0);expect(cards).to_have_count(6)
    expect(canvas.locator('.chosen')).to_have_attribute('aria-label','Polaris')
    with p.expect_download() as saved:p.locator('#save-drawing').click()
    scene=json.loads(Path(saved.value.path()).read_text())
    assert [(e['startBinding']['elementId'],e['endBinding']['elementId']) for e in scene['elements']
        if e['type']=='arrow' and e['id'] in ['branch-3','branch-4','branch-5']]==[('star-0','star-3'),('star-0','star-4'),('star-0','star-5')]
    canvas.focus();p.keyboard.press('Meta+z');expect(cards).to_have_count(3);expect(undo).to_be_disabled()
    p.keyboard.down('Meta');p.keyboard.down('ArrowLeft');p.keyboard.down('ArrowLeft');p.keyboard.up('ArrowLeft');expect(ghost).to_have_count(1)
    p.keyboard.press('Escape');p.keyboard.up('Meta');expect(ghost).to_have_count(0);expect(cards).to_have_count(3);expect(undo).to_be_disabled()
    p.keyboard.down('Meta');p.keyboard.press('ArrowDown');expect(ghost).to_have_count(1)
    p.locator('#reset').focus();p.keyboard.up('Meta');expect(ghost).to_have_count(0);expect(cards).to_have_count(3)
    os_demo('win');expect(p.locator('#batch-help')).to_be_hidden();canvas.focus();p.keyboard.down('Control');p.keyboard.press('ArrowRight')
    expect(cards).to_have_count(4);expect(ghost).to_have_count(0);expect(undo).to_be_enabled()
    p.keyboard.up('Control');p.keyboard.press('Control+z');expect(cards).to_have_count(3);expect(undo).to_be_disabled();no_overflow()
    row['playground']={'macPreviewCommittedAsSiblings':3,'macUndo':1,'macCancelRepeatAndBlur':True,'windowsImmediate':True}

def save(out, report):
    (out/'report.json').write_text(json.dumps(report,indent=2)+'\n')

def failure(exc, startup=False):
    message=str(exc)
    if startup:
        lines=message.splitlines()
        detail=list(dict.fromkeys(line.strip() for line in lines if '[err]' in line))
        message='\n'.join(lines[:1]+detail[:4]) if detail else message
    return {'type':type(exc).__name__,'message':message[:1600]}

def check(base,browser,out,report):
    for name,width,height,motion in VIEWPORTS:
        row=report['coverage'][name]={'status':'FAIL','stage':'context startup','width':width,'height':height,'motion':motion}
        error=[];bad=[];requests=set();ctx=p=None
        try:
            ctx=browser.new_context(viewport={'width':width,'height':height},reduced_motion=motion,device_scale_factor=1)
            p=ctx.new_page();p.set_default_timeout(WAIT)
            p.on('pageerror',lambda err,items=error:items.append(str(err)))
            p.on('response',lambda r,items=bad:items.append((r.status,r.url)) if r.status>=400 and r.url.startswith(base) else None)
            p.on('requestfailed',lambda r,items=bad:items.append((r.failure,r.url)) if r.url.startswith(base) and r.failure!='net::ERR_ABORTED' else None)
            p.on('request',lambda r,items=requests:items.add(r.url))
            viewport(p,base,name,motion,row,out)
            row['stage']='browser errors';assert not bad,bad;assert not error,error
            row.update(status='PASS',stage='complete')
        except Exception as exc:
            row['failure']=failure(exc)
            if p and not p.is_closed():
                row['url']=p.url
                try:
                    shot=name+'-failed.png'
                    p.screenshot(path=out/shot,animations='disabled',timeout=5000)
                    row['failureScreenshot']=shot
                except Exception as screenshot_error:row['screenshotError']=failure(screenshot_error)
        finally:
            if ctx:
                with contextlib.suppress(Exception):ctx.close()
            row.update(failedRequests=bad,uncaught=error,resources=len(requests))
            save(out,report)
        print(name,row['status'],row['stage'],flush=True)
    return all(v['status']=='PASS' for v in report['coverage'].values())

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group();group.add_argument('--site',type=Path,default=P);group.add_argument('--url')
    parser.add_argument('--out',type=Path,required=True);parser.add_argument('--browser')
    args=parser.parse_args();args.out.mkdir(parents=True,exist_ok=True)
    report={'status':'RUNNING','coverage':{},'version':VERSION[1:]};save(args.out,report)
    try:
        with (contextlib.nullcontext(args.url.rstrip('/')+'/') if args.url else serve(args.site.resolve())) as url,sync_playwright() as pw:
            b=pw.chromium.launch(headless=True,**({'executable_path':args.browser} if args.browser else {}))
            try:report['status']='PASS' if check(url,b,args.out,report) else 'FAIL'
            finally:b.close()
    except Exception as exc:
        blocked=not report['coverage']
        report.update(status='BLOCKED' if blocked else 'FAIL',runnerError=failure(exc,startup=blocked))
        for name,width,height,motion in VIEWPORTS:
            report['coverage'].setdefault(name,{'status':'BLOCKED','stage':'browser unavailable','width':width,'height':height,'motion':motion})
    save(args.out,report)
    if report['status']!='PASS':
        print(report['status']+': inspect report.json and any failure screenshots.',flush=True);return 1
    print('Passed desktop / mobile / tablet, gallery assets, keyboard, reduced motion, search, download and docs routes.')
    return 0
if __name__=='__main__':raise SystemExit(main())
