#!/usr/bin/env python3
"""Test exact editor and keyboard components as MV3 scripts on excalidraw.com.

This is a focused harness, not a release installation. It uses a fresh Chrome
profile and synthetic library files, and never opens an account or an actual
workspace folder. It exercises the real file chooser entry point (CDP supplies
the fixture file), extension storage, trusted keyboard events and host scene.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(Path(__file__).parent / 'acceptance'))
from live import Ax, Report, URL, blank, eventually, rectangle


def run(args):
    out = Path(args.output).resolve()
    out.mkdir(exist_ok=True, parents=True)
    report = Report(out)
    fixture_name = 'Keyboard QA fixture 7n3'
    marker = 'data-exr-qa-installed-7n3'
    renamed = 'Keyboard QA renamed 7n3'
    src = Path(args.extension).resolve()
    names = ['editor-core.js', 'editor-main.js', 'editor.js', 'keyboard.js']
    with tempfile.TemporaryDirectory(prefix='exr-keyboard-') as folder:
        temp = Path(folder)
        ext = temp / 'extension'
        ext.mkdir()
        for name in names:
            shutil.copy2(src / name, ext / name)
        # Written only by our ephemeral installed extension. The marker is a
        # readiness probe, not authority: the driver independently verifies
        # Chrome's actual runtime ID and manifest in the candidate world.
        (ext / 'fixture-probe.js').write_text(
            'if (chrome.runtime?.id && globalThis.RevKeyboard && globalThis.RevEditor) ' +
            'document.documentElement.setAttribute(' + json.dumps(marker) + ', chrome.runtime.id);'
        )
        (ext / 'manifest.json').write_text(json.dumps({
            'name': fixture_name, 'version': '0.0.1', 'manifest_version': 3, 'permissions': ['storage'],
            'content_scripts': [
                {'matches': ['https://excalidraw.com/*'], 'js': names[:2], 'world': 'MAIN', 'run_at': 'document_start'},
                {'matches': ['https://excalidraw.com/*'], 'js': names[2:]+['fixture-probe.js'], 'world':'ISOLATED', 'run_at': 'document_idle'},
            ]}))
        lib = temp / 'shapes.excalidrawlib'
        lib.write_text(json.dumps({'type': 'excalidrawlib', 'version': 2, 'libraryItems': [
            {'name': 'External example', 'elements': [rectangle(170)]},
            {'name': 'Skip embed without network', 'elements': [{**rectangle(171), 'type': 'iframe', 'link': 'https://example.invalid/'}]},
        ]}))
        with sync_playwright() as pw:
            opts = {'headless': not args.headed, 'executable_path': args.browser,
                    'args': ['--disable-dev-shm-usage', '--no-first-run', '--force-renderer-accessibility', f'--disable-extensions-except={ext}', f'--load-extension={ext}'],
                    'ignore_default_args': ['--disable-extensions'], 'viewport': {'width': 1350, 'height': 950}}
            if args.proxy_env:
                v = urlsplit(os.environ['HTTPS_PROXY'])
                opts['proxy'] = {'server': f'{v.scheme}://{v.hostname}:{v.port}'}
                opts['ignore_https_errors'] = True
                if v.username:
                    opts['proxy'].update(username=v.username, password=v.password or '')
            if args.components_only:
                for k in ('ignore_default_args','viewport','ignore_https_errors'):
                    opts.pop(k,None)
                opts['args']=[arg for arg in opts['args'] if not arg.startswith(('--load-extension=', '--disable-extensions-except='))]
                browser=pw.chromium.launch(**opts)
                b=browser.new_context(ignore_https_errors=args.proxy_env,viewport={'width':1350,'height':950})
                p=b.new_page()
            else:
                browser=None
                b=pw.chromium.launch_persistent_context(str(temp / 'profile'), **opts)
                p=b.pages[0]
            ax = Ax(p)
            c = ax.c
            contexts = []
            c.on('Runtime.executionContextCreated', lambda e: contexts.append(e['context']))
            c.send('Runtime.enable')
            r = p.goto(URL, wait_until='domcontentloaded', timeout=90000)
            assert r and r.status == 200
            p.locator('.excalidraw canvas').first.wait_for(state='visible', timeout=90000)
            frame = c.send('Page.getFrameTree')['frameTree']['frame']['id']
            if args.components_only:
                context_id=c.send('Page.createIsolatedWorld',{'frameId':frame,'worldName':'revamped-components-test'})['executionContextId']
            else:
                p.locator('html['+marker+']').wait_for(state='attached', timeout=30000)
                installed_id = p.locator('html').get_attribute(marker)
                if not installed_id or len(installed_id)!=32 or any(x not in 'abcdefghijklmnop' for x in installed_id):
                    raise AssertionError('The focused test extension did not supply a valid Chrome runtime ID.')
                verify = '''(() => ({
                    id: globalThis.chrome?.runtime?.id || null,
                    name: globalThis.chrome?.runtime?.getManifest?.()?.name || null,
                    installed: typeof globalThis.chrome?.storage?.local?.get === 'function' &&
                               typeof globalThis.RevKeyboard?.init === 'function' &&
                               typeof globalThis.RevEditor?.getScene === 'function'
                }))()'''
                # Do not depend on context names/origins (Chrome versions have
                # used the page origin, an empty name, or the extension name).
                # Attach before navigation, then replay the live contexts after
                # the content script marker to avoid a missed context event.
                c.send('Runtime.disable')
                contexts.clear()
                c.send('Runtime.enable')
                def actual_extension_world():
                    p.wait_for_timeout(100)
                    for x in reversed(tuple(contexts)):
                        meta=x.get('auxData',{})
                        if meta.get('isDefault') or (meta.get('frameId') and meta['frameId']!=frame):
                            continue
                        try:
                            info=c.send('Runtime.evaluate',{'expression':verify,'contextId':x['id'],'returnByValue':True})
                        except Exception:
                            continue  # Navigation can remove a previous frame context.
                        if info.get('result',{}).get('value')=={'id':installed_id,'name':fixture_name,'installed':True}:
                            return x['id']
                    return None
                try:
                    context_id=eventually(actual_extension_world, 25)
                except AssertionError as e:
                    seen=[{'name':x.get('name',''),'type':x.get('auxData',{}).get('type',''),'mainFrame':x.get('auxData',{}).get('frameId')==frame} for x in contexts]
                    raise AssertionError(f'The installed extension marker was present, but no matching Chrome isolated world was found; visible worlds: {seen!r}') from e

            def ev(s):
                e = c.send('Runtime.evaluate', {'expression': s, 'contextId': context_id, 'awaitPromise': True, 'returnByValue': True})
                if 'exceptionDetails' in e:
                    raise RuntimeError(e['exceptionDetails'].get('exception', {}).get('description', e['exceptionDetails']['text']))
                return e['result'].get('value')

            if args.components_only:
                for name in names[:2]:
                    p.evaluate((ext/name).read_text())
                ev('''globalThis.chrome={storage:(()=>{
                  const cells={},listeners=new Set();
                  const entries={getKeys:async()=>Object.keys(cells),get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:typeof keys==='string'?[keys]:Object.keys(cells)).filter(k=>Object.hasOwn(cells,k)).map(k=>[k,structuredClone(cells[k])])),
                    set:async rows=>{const changes={};for(const [key,value] of Object.entries(rows)){changes[key]={oldValue:cells[key],newValue:value};cells[key]=structuredClone(value);}for(const l of listeners)l(changes,'local');},
                    remove:async key=>{const old=cells[key];delete cells[key];for(const l of listeners)l({[key]:{oldValue:old,newValue:undefined}},'local');}};
                  return {local:entries,onChanged:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)}};
                })()};void 0;''')
                for name in names[2:]:
                    ev((ext/name).read_text())

            def rows():
                return ev("chrome.storage.local.get(null).then(x=>Object.values(x).filter(z=>z?.elements).map(({name,elements})=>({name,types:elements.map(e=>e.type)})))")

            def canvas(key=''):
                ev('RevEditor.focus()')
                if key:
                    p.keyboard.press(key)

            init = "(async()=>{await RevEditor.setEnabled(true);await RevEditor.ready();globalThis.notices=[];RevKeyboard.init({isActive:()=>true,getPane:()=> 'primary',notify:m=>notices.push(m)});await RevEditor.focus();return true;})()"
            ev(init)
            scene = blank()
            scene['elements'] = [rectangle(1)]
            ev('RevEditor.loadScene("primary",'+json.dumps(scene)+')')
            report.metadata.update(scope=('exact module isolated browser harness with a synthetic storage adapter and live excalidraw.com, not MV3 installation or native storage persistence' if args.components_only else 'exact module MV3 harness with Chrome storage and live excalidraw.com, not complete release package'), browser=p.evaluate('navigator.userAgent'), source_sha256={n:hashlib.sha256((ext/n).read_bytes()).hexdigest() for n in names})
            report.flush()

            def named_save():
                ev("RevEditor.command('primary',{type:'select',ids:['qa-rect-1']})")
                canvas('Control+Alt+l')
                ax.find('Save component','dialog')
                p.keyboard.type(fixture_name)
                p.keyboard.press('Enter')
                hit = eventually(lambda: next((r for r in rows() if r['name'] == fixture_name), None))
                assert hit['types'] == ['rectangle']
                assert p.locator('[data-exr-key-dialog]').count() == 0
                return {'stored_items':len(rows())}

            def insert():
                canvas('/')
                ax.find('Insert component','dialog')
                p.keyboard.type('fixture 7n3')
                p.keyboard.press('Enter')
                ids=eventually(lambda: (v if len(v := ev('RevEditor.getElements().then(a=>a.map(e=>e.id))')) == 2 else None))
                assert len(set(ids))==2 and 'qa-rect-1' in ids
                return {'drawing_count':len(ids),'new_object_id':True}

            def rename():
                canvas('Control+Alt+m')
                ax.find('Manage components','dialog')
                p.keyboard.type('fixture 7n3')
                p.keyboard.press('Enter')
                ax.click('Rename component','button')
                ax.find('Rename component','dialog')
                p.keyboard.press('Control+a')
                p.keyboard.type(renamed)
                p.keyboard.press('Enter')
                name=eventually(lambda: next((r['name'] for r in rows() if r['name'] == renamed), None))
                assert not any(r['name']==fixture_name for r in rows())
                return {'renamed_to':name}

            def import_fixture():
                canvas('Control+Alt+Shift+l')
                ax.find('Import component library','dialog')
                assert p.evaluate("document.querySelector('[data-exr-key-dialog]').shadowRoot===null")
                with p.expect_file_chooser() as fc:
                    p.keyboard.press('Enter')
                fc.value.set_files(lib)
                hit=eventually(lambda: next((r for r in rows() if r['name']=='External example'),None))
                assert hit['types']==['rectangle'] and not any(r['name'].startswith('Skip') for r in rows())
                assert len(ev('RevEditor.getElements()'))==2
                return {'imported_shapes':hit['types'],'unsafe_embed_omitted':True,'scene_unchanged':True}

            def reload_verify():
                # Reinitialize the keyboard controller. The release harness uses Chrome storage; component mode uses its explicit fixture.
                before=rows()
                assert {r['name'] for r in before}=={renamed,'External example'}
                ev('RevKeyboard.destroy()')
                ev(init)
                assert rows()==before
                return {'persisted_items':len(before)}

            def delete():
                canvas('Control+Alt+m')
                ax.find('Manage components','dialog')
                p.keyboard.type('renamed 7n3')
                p.keyboard.press('Enter')
                ax.click('Remove component','button')
                ax.find('Remove component?','dialog')
                p.keyboard.press('Escape')
                assert any(r['name']==renamed for r in rows())
                canvas('Control+Alt+m')
                ax.find('Manage components','dialog')
                p.keyboard.type('renamed 7n3')
                p.keyboard.press('Enter')
                ax.click('Remove component','button')
                ax.click('Remove “'+renamed+'”','button')
                remaining=eventually(lambda: (x if len(x:=rows())==1 else None))
                assert remaining[0]['name']=='External example' and len(ev('RevEditor.getElements()'))==2
                return {'cancel_protected':True,'confirmed_removed':True,'placed_instances_unaffected':True}

            for name,case in [('save_named_component',named_save),('search_and_stamp_component',insert),('rename_component',rename),
                              ('import_standard_library',import_fixture),('persistence_across_keyboard_controller_reinit',reload_verify),
                              ('remove_component_with_confirmation',delete)]:
                report.run(name,case)
            b.close()
            if browser:
                browser.close()
    return all(x['status'] == 'pass' for x in report.cases.values())


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--browser', required=True)
    p.add_argument('--extension', required=True)
    p.add_argument('--output', required=True)
    p.add_argument('--proxy-env', action='store_true')
    p.add_argument('--headed', action='store_true', help='Use a real test display (e.g. headed Linux CI with Xvfb).')
    p.add_argument('--components-only', action='store_true', help='Use isolated code and synthetic storage if MV3 runtime is unavailable.')
    sys.exit(0 if run(p.parse_args()) else 1)
