#!/usr/bin/env python3
"""Check the exact static site (including project-relative URLs) or public deployment.
Uses only a disposable Chrome session, local static assets or public Pages URL. Nothing is submitted.
"""
import argparse, contextlib, hashlib, http.server, json, os, posixpath, re, tempfile, threading, time
from pathlib import Path
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright
BASE='/Excalidraw-Revamped/'
P=Path(__file__).resolve().parents[2]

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

def check(base, browser, out):
    results={};out.mkdir(parents=True,exist_ok=True)
    for name, width, height, motion in [('desktop',1440,900,'no-preference'),('mobile',390,844,'reduce'),('tablet',768,1024,'reduce')]:
        ctx=browser.new_context(viewport={'width':width,'height':height},reduced_motion=motion,device_scale_factor=1)
        p=ctx.new_page();p.set_default_timeout(7000)
        error=[];bad=[];requests=[]
        p.on('pageerror',lambda err:error.append(str(err)))
        p.on('response',lambda r:bad.append((r.status,r.url)) if r.status>=400 and r.url.startswith(base) else None)
        p.on('request',lambda r:requests.append(r.url))
        def go(path):p.goto(base+path,wait_until='domcontentloaded')
        def no_overflow():
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), ('horizontal overflow',name)
        try:
            go('');p.get_by_role('heading',level=1).first.wait_for()
            assert 'v0.8.1' in p.locator('.release').inner_text();no_overflow()
            assert p.locator('.actions a.primary').first.get_attribute('href')=='https://github.com/K0g1/Excalidraw-Revamped/releases/download/v0.8.1/excalidraw-revamped-v0.8.1.zip'
            if motion=='reduce':
                assert p.locator('html').get_attribute('data-motion')=='off' and p.locator('#motion').is_hidden()
                if p.locator('.menu-button').is_visible():
                    p.get_by_role('button',name='Navigation menu').click();assert p.locator('.menu-button').get_attribute('aria-expanded')=='true'
                    p.locator('#nav a[href="#/s/screens"]').click()
            else:
                p.locator('#motion').click();assert p.locator('html').get_attribute('data-motion')=='off'
                p.locator('#motion').click();assert p.locator('html').get_attribute('data-motion')=='on'
            go('#/s/screens/studio');p.locator('.topics button[aria-controls="about-studio"]').wait_for()
            assert p.locator('.camera-version').inner_text()=='v0.8.1'
            for view,file in [('Shape','studio-default.png'),('Theme','studio-appearance.png'),('Magnifier','studio-lens.png')]:
                p.locator('#versions').get_by_role('button',name=view,exact=True).click()
                p.wait_for_function('(name)=>{const i=document.querySelector("#shot");return i.complete&&i.naturalWidth>800&&i.src.endsWith(name)}',arg=file)
                p.locator('.capture').click();assert p.locator('#lightbox').is_visible()
                image=p.locator('#original').get_attribute('href');assert image.endswith(file);p.keyboard.press('Escape')
                assert p.locator('#lightbox').is_hidden()
            no_overflow();p.locator('.viewer').screenshot(path=str(out/(name+'-gallery.png')),animations='disabled')
            if name=='desktop':
                # Every existing gallery choice is still reachable and every variant loads.
                for btn in p.locator('.topics h3 button').all():
                    btn.click()
                    for b in p.locator('#versions button').all():
                        if b.get_attribute('data-movie') is not None or b.get_attribute('data-split') is not None:continue
                        b.click()
                        p.wait_for_function('()=>{const i=document.querySelector("#shot");return i.complete&&i.naturalWidth>0}')
                go('#/s/screens/organize')
                p.get_by_role('button',name='Compare',exact=True).press('Enter')
                slider=p.get_by_role('slider',name='Show more of the before image')
                assert slider.evaluate('el=>el===document.activeElement')
                description=p.locator('#'+slider.get_attribute('aria-describedby')).inner_text()
                assert 'Before: Scattered Field Atlas' in description and 'After: Field Atlas branches' in description
                slider.press('ArrowRight')
                assert slider.get_attribute('aria-valuetext')=='51% before, 49% after'
            go('#/docs/appearance');p.locator('#handbook article').get_by_role('heading',name='Workspace Studio',exact=True).wait_for()
            assert '25 presets' in p.locator('#handbook article').inner_text();no_overflow()
            go('#/docs/appearance/read-small-objects-without-zooming');p.locator('#handbook article #read-small-objects-without-zooming').wait_for()
            go('#/docs/releases/workspace-studio');p.locator('#handbook article #workspace-studio').wait_for()
            go('#/docs/keyboard/customize-every-key')
            assert p.locator('#customize-every-key').inner_text().startswith('Customize shortcuts')
            go('#/docs/shortcuts');p.locator('#key-search').fill('select its arrow');assert p.locator('#handbook article').get_by_text('Add a connected shape above and select its arrow',exact=True).is_visible()
            p.locator('#handbook [data-os="win"]').click();p.locator('#key-search').fill('Alt + Shift + I')
            assert p.locator('#commands-list').get_by_text('Cycle fill colour (10 colours)',exact=True).is_visible()
            p.locator('#key-search').fill('Alt + Shift + J')
            assert p.locator('#commands-list').get_by_text('Insert shape into arrow',exact=True).is_visible()
            p.locator('#handbook [data-os="mac"]').click();p.locator('#key-search').fill('Option + Shift + I')
            assert p.locator('#commands-list').get_by_text('Cycle fill colour (10 colours)',exact=True).is_visible()
            p.locator('#key-search').fill('');p.locator('[data-cap="Backtick"]').click();assert 'switcher' in p.locator('#key-result').inner_text().lower();no_overflow()
            go('#/');p.locator('.search-open').first.click();p.locator('#find').fill('Workspace Studio');p.wait_for_function('()=>document.querySelector("#hits").innerText.includes("Workspace Studio")');p.keyboard.press('Escape')
            assert p.locator('#finder').is_hidden()
            go('#/s/keys');p.locator('#commands button[data-act="ArrowRight"]').click()
            assert not p.locator('#undo').is_disabled();p.locator('#undo').click();no_overflow()
            assert not bad,(name,bad)
            assert not error,(name,error)
            results[name]=dict(width=width,height=height,motion=motion,failedRequests=bad,uncaught=error,resources=len(set(requests)))
        finally:
            ctx.close()
    (out/'report.json').write_text(json.dumps({'coverage':results,'version':'0.8.1'},indent=2)+'\n')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group();group.add_argument('--site',type=Path,default=P);group.add_argument('--url')
    parser.add_argument('--out',type=Path,required=True);parser.add_argument('--browser')
    args=parser.parse_args()
    with (contextlib.nullcontext(args.url.rstrip('/')+'/') if args.url else serve(args.site.resolve())) as url,sync_playwright() as pw:
        b=pw.chromium.launch(headless=True,**({'executable_path':args.browser} if args.browser else {}))
        try:check(url,b,args.out)
        finally:b.close()
    print('Passed desktop / mobile / tablet, gallery assets, keyboard, reduced motion, search, download and docs routes.')
if __name__=='__main__':main()
