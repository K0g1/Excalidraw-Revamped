"""Exercise the production workspace UI with trusted input in a disposable Chromium.
The editor/workspace adapters are fixtures; neither disk IO nor screen refresh is attested.
Run with --browser PATH --out DIRECTORY after a build (no network required).
"""
import argparse
import importlib.util
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('ui_fixture', ROOT/'tests/ui_browser.py')
ui = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ui)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', required=True)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--extension', type=Path, default=ROOT/'extension')
    parser.add_argument('--measure-only', action='store_true',
                        help='Collect the baseline; report differences instead of asserting new behavior.')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    result = {'scope':'production shell, fixture editor and workspace, disposable cloud Chromium','checks':{}}
    def check(key, condition, evidence):
        result['checks'][key] = {'pass':bool(condition),'evidence':evidence}
        print('PASS' if condition else 'FAIL', key, evidence, flush=True)
        (args.out/'motion.json').write_text(json.dumps(result,indent=2))
        assert condition or args.measure_only, key

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.browser,headless=True,args=['--disable-dev-shm-usage'])
        result['browser'] = browser.version
        pg = browser.new_page(viewport={'width':1320,'height':810},reduced_motion='no-preference')
        pg.route('https://excalidraw.com/', lambda r:r.fulfill(content_type='text/html',body=ui.HTML))
        pg.goto('https://excalidraw.com/')
        pg.evaluate('('+ui.FIXTURE+')()')
        pg.evaluate('''()=>{const old=RevEditor.command;window.mapCommandCalls=[];
          RevEditor.command=async(p,c)=>{
            if(c.type==='prepareOrganize'){mapCommandCalls.push([p,c.type]);return {token:'draft',graph:{nodes:[],edges:[]}};}
            if(c.type==='commitOrganize'){mapCommandCalls.push([p,c.type]);return {changed:1,moved:1,fit:0,rerouted:0};}
            if(c.type==='optimizeConnections'){mapCommandCalls.push([p,c.type]);return {changed:1,unchanged:0,skipped:0};}
            return old(p,c);
          };
          chrome.runtime={async sendMessage(m){if(m.type==='exr.organize.geometry.v1')return {ok:true};return {ok:false};},onMessage:{addListener(){}}};
        }''')
        for name in ['keyboard.js','appearance.js','ui-theme.js','settings-studio.js','app.js']:
            pg.evaluate((args.extension/name).read_text())
        for name in ['styles.css','appearance.css']:
            pg.add_style_tag(content=(args.extension/name).read_text())
        q=lambda s:pg.evaluate_handle('s=>testShell().querySelector(s)',s).as_element()
        def button(name):
            return pg.evaluate_handle('n=>[...testShell().querySelectorAll("button")].find(b=>b.offsetWidth&&b.getAttribute("aria-label")===n)',name).as_element()
        def click(name):
            pg.wait_for_function('n=>[...testShell().querySelectorAll("button")].some(b=>b.offsetWidth&&b.getAttribute("aria-label")===n)',arg=name)
            button(name).click()
        def row(name):
            return pg.evaluate_handle('n=>[...testShell().querySelectorAll(".item")].find(r=>r.querySelector(".name")?.textContent===n)',name).as_element()
        def field(label):
            return pg.evaluate_handle('n=>[...testShell().querySelectorAll("label.field")].find(l=>l.querySelector("span")?.textContent===n)?.querySelector("input")',label).as_element()
        def box(handle):
            b=handle.bounding_box();return [round(b[k],3) for k in ['x','y','width','height']]
        def capture(name):pg.screenshot(path=str(args.out/(name+'.png')))
        click('Choose folder');pg.wait_for_function("!!testShell().querySelector('.tree .item')")
        pg.evaluate('testHost.seed(18)')
        click('Workspace options');click('Refresh files')
        row('Reference').dblclick()
        pg.wait_for_function("testShell().querySelector('[role=tab][aria-selected=true]')?.textContent==='Reference'")
        opt=button('Organize mind map')
        optimize=button('Optimize connections')
        assert 'Alt + Shift + O' in opt.get_attribute('title')
        assert 'Alt + Shift + K' in optimize.get_attribute('title')
        click('Organize mind map');pg.wait_for_function("testShell().querySelector('.toast').textContent.startsWith('Organized:')")
        pg.wait_for_function("document.activeElement.tagName==='CANVAS'")
        pg.keyboard.press('Alt+Shift+k');pg.wait_for_function("mapCommandCalls.length===3")
        click('Optimize connections');pg.wait_for_function("mapCommandCalls.length===4&&document.activeElement.tagName==='CANVAS'")
        pg.keyboard.press('Alt+Shift+o');pg.wait_for_function("mapCommandCalls.length===6")
        calls=pg.evaluate('mapCommandCalls')
        check('toolbar-and-shortcuts-use-same-pane-map-commands',
              calls==[['primary',k] for k in ['prepareOrganize','commitOrganize','optimizeConnections','optimizeConnections','prepareOrganize','commitOrganize']],calls)
        assert pg.evaluate("RevKeyboard.bind('optimizeConnections','F7').ok")
        pg.wait_for_function("testShell().querySelector('.bar .optimize').title.endsWith('(F7)')")
        assert pg.evaluate("RevKeyboard.reset('optimizeConnections').ok")
        geom_before = box(opt)
        pg.evaluate('testHost.nativeEdit()')
        pg.wait_for_function("testShell().querySelector('.bar .status')?.textContent==='Unsaved changes'")
        geom_dirty = box(opt)
        pg.wait_for_function("testShell().querySelector('.bar .status')?.textContent==='Saved locally'")
        geom_saved = box(opt)
        check('organize-hit-target-stable-across-save',geom_before==geom_dirty==geom_saved,
              {'saved':geom_before,'unsaved':geom_dirty,'afterSave':geom_saved})
        # Scroll into view first, then return to the tree via keyboard to verify
        # aria-activedescendant/focus separately from pointer selection.
        r=row('Reference');r.scroll_into_view_if_needed();r.click()
        pg.mouse.move(780,600);pg.wait_for_timeout(230)
        pointer=r.evaluate("e=>{const s=getComputedStyle(e);return {outline:s.outlineWidth,outlineStyle:s.outlineStyle,live:e.isConnected,keyboard:e.matches(':focus-visible'),shadow:s.boxShadow,border:s.borderLeftWidth,weight:getComputedStyle(e.querySelector('.name')).fontWeight,fill:s.backgroundColor}}")
        pg.keyboard.press('ArrowUp')
        keyboard=pg.evaluate("()=>{const t=testShell().querySelector('.tree'),e=testShell().getElementById(t.getAttribute('aria-activedescendant'));return {focus:t.matches(':focus-visible'),outline:getComputedStyle(e).outlineWidth,shadow:getComputedStyle(e).boxShadow}}")
        check('plain-pointer-highlight-and-keyboard-ring',(pointer['outline']=='0px' or pointer['outlineStyle']=='none') and pointer['shadow']=='none' and pointer['border']=='0px' and int(pointer['weight'])>=600 and keyboard['focus'] and keyboard['outline']=='2px',{'pointer':pointer,'keyboard':keyboard})
        # A real desktop pointer drag and keyboard resize leave exact geometry.
        g=q('.side-grip');b=box(g);x=b[0]+b[2]/2;y=b[1]+b[3]/2
        pg.mouse.click(x,y);orig=int(g.get_attribute('aria-valuenow'))
        pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(371,y,steps=14);pg.mouse.up()
        width=int(g.get_attribute('aria-valuenow'));pg.keyboard.press('ArrowLeft');kb=int(g.get_attribute('aria-valuenow'))
        check('divider-exact-release-and-keyboard',orig==264 and width==371 and kb==359 and not g.evaluate("e=>e.classList.contains('drag')"),[orig,width,kb])
        # Losing pointer capture (e.g. to browser tools) must release the grab.
        # releasePointerCapture is a real browser API. The subsequent move
        # generates trusted lostpointercapture; no forged events are involved.
        gb=box(g);x=gb[0]+gb[2]/2
        pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+12,y)
        g.evaluate('e=>e.releasePointerCapture(1)')
        pg.mouse.move(x+30,y);pg.mouse.up()
        check('lost-capture-clears-drag',not g.evaluate("e=>e.classList.contains('drag')"),g.get_attribute('class'))
        click('Settings')
        # The popover is keyboard/pointer accessible at its final coordinates on
        # the first frame. Only decorative ink, not hit-test geometry, may move.
        get_motion=lambda:pg.evaluate("""()=>{const d=testShell().querySelector('.dialog'),s=getComputedStyle(d);return {animation:s.animationName,transform:s.transform,duration:s.animationDuration}}""")
        normal=get_motion()
        pg.emulate_media(reduced_motion='reduce');os_off=get_motion()
        pg.emulate_media(reduced_motion='no-preference')
        duration=field('Transition duration (ms)');duration.fill('0');duration.press('Tab')
        zero=get_motion()
        duration.fill('140');duration.press('Tab')
        field('Animate navigation').uncheck();off=get_motion()
        check('motion-preferences-and-stable-surface',normal['animation']!='none' and normal['transform']=='none' and all(z['animation']=='none' or z['duration']=='0s' for z in [os_off,zero,off]),{'normal':normal,'systemOff':os_off,'durationZero':zero,'userOff':off})
        field('Animate navigation').check();click('Done')
        click('Settings');pg.wait_for_timeout(170);capture('settings-wide-light');click('Done')
        # Verify every essential toolbar action has a reachable hit target even
        # at a narrow width; saving text may collapse, its accessible label may not.
        for width,height,mode in [(1320,810,'light'),(850,600,'dark'),(375,700,'light'),(320,480,'dark')]:
            pg.set_viewport_size({'width':width,'height':height})
            pg.evaluate("mode=>document.querySelector('.excalidraw').classList.toggle('theme--dark',mode==='dark')",mode)
            pg.wait_for_timeout(190)
            bounds=pg.evaluate("""()=>{const r=testShell(),bs=[...r.querySelectorAll('.bar>button:not([hidden])')];return bs.map(b=>{const x=b.getBoundingClientRect(),el=r.elementFromPoint(x.x+x.width/2,x.y+x.height/2);return [b.getAttribute('aria-label'),x.left,x.right,x.height,!!el&&b.contains(el)]})}""")
            check('toolbar-'+str(width)+'-'+mode,all(0<=a and a<b<=width and h>=24 and hit for _,a,b,h,hit in bounds),{'width':width,'controls':[z[0] for z in bounds],'statusHit':next((z[-1] for z in bounds if z[0].startswith('Save status:')),False)})
            capture('shell-'+str(width)+'-'+mode)
        # Forced-color users retain non-color selection cues.
        pg.emulate_media(forced_colors='active',reduced_motion='reduce')
        fc=pg.evaluate("""()=>{const row=testShell().querySelector('.item[aria-current=true]');return getComputedStyle(row.querySelector('.name')).textDecorationLine}""")
        check('forced-colors-selected-note', 'underline' in fc,fc)
        # A file opened in the explorer must be visible in an overflowing tab
        # strip. Reveal only that strip, not the document or the canvas.
        pg.emulate_media(forced_colors='none',reduced_motion='no-preference')
        pg.set_viewport_size({'width':375,'height':700})
        pg.evaluate("testShell().querySelector('.tree').scrollTop=0")
        def open_visible(name):
            # Scrolling may replace a virtual DOM row between events on the
            # baseline. Resolve its fresh position before sending trusted input.
            pg.evaluate("n=>[...testShell().querySelectorAll('.item')].find(x=>x.querySelector('.name').textContent===n).scrollIntoView({block:'nearest'})",name)
            pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            x,y,w,h=box(row(name));pg.mouse.dblclick(x+w/2,y+h/2)
        for i in range(8):
            name='Data '+str(i)
            open_visible(name);pg.wait_for_function("n=>testShell().querySelector('[role=tab][aria-selected=true]')?.textContent===n",arg=name)
        pg.wait_for_timeout(100)
        def strip():
            return pg.evaluate("""()=>{const t=testShell().querySelector('.tabs'),a=t.querySelector('.tab[aria-current=true]');const v=t.getBoundingClientRect(),b=a.getBoundingClientRect();return {x:t.scrollLeft,left:b.left-v.left,right:v.right-b.right,windowX:window.scrollX,windowY:window.scrollY}}""")
        last=strip()
        open_visible('Data 0');pg.wait_for_function("testShell().querySelector('[role=tab][aria-selected=true]')?.textContent==='Data 0'");pg.wait_for_timeout(100)
        first=strip()
        check('newly-opened-active-tab-visible-in-both-directions',
              all(x['left']>=-1 and x['right']>=-1 and x['windowX']==0 and x['windowY']==0 for x in [last,first]) and last['x']>first['x'],[last,first])
        # Real scroll events over 3,000 synthetic notes. Count DOM allocation,
        # verify actual row labels/order/identity, and separately report timing.
        # Frame gaps are diagnostic on this machine, never a desktop refresh guarantee.
        pg.set_viewport_size({'width':1320,'height':810})
        pg.emulate_media(forced_colors='none',reduced_motion='no-preference')
        pg.evaluate('testHost.seed(3000)');click('Workspace options');click('Refresh files')
        pg.wait_for_function("testShell().querySelector('.tree').scrollHeight>85000")
        pg.mouse.move(110,355);pg.mouse.wheel(0,167)
        pg.wait_for_function("testShell().querySelector('.tree').scrollTop>0")
        scroll = pg.evaluate("""async()=>{const tree=testShell().querySelector('.tree');
          const frame=()=>new Promise(r=>requestAnimationFrame(r));
          const wait=async()=>{await frame();await frame();await frame();};
          const pick=n=>[...tree.querySelectorAll('.item')].find(e=>e.querySelector('.name').textContent===n);
          tree.scrollTop=300;await wait();const old=pick('Data 29');
          if(!old)throw Error('Initial visible note missing');
          let inserts=0,removals=0,gaps=[],maxRows=0;
          const cb=ms=>{for(const m of ms){for(const n of m.addedNodes)if(n.matches?.('.item'))inserts++;for(const n of m.removedNodes)if(n.matches?.('.item'))removals++;}};
          const observer=new MutationObserver(cb);observer.observe(tree,{childList:true});
          let then=await frame();
          for(let i=1;i<=100;i++){tree.scrollTop=300+6*i;const at=await frame();gaps.push(at-then);then=at;}
          await wait();cb(observer.takeRecords());observer.disconnect();
          const names=[...tree.querySelectorAll('.item .name')].map(n=>n.textContent);
          const ids=names.map(n=>Number(n.replace('Data ','')));maxRows=names.length;
          gaps.sort((a,b)=>a-b);return {inserts,removals,maxRows,
            sameNode:old===pick('Data 29'),visibleContiguous:ids.length>1&&ids.every((v,i)=>i===0||v===ids[i-1]+1),
            first:ids[0],last:ids.at(-1),p50ms:gaps[49],p95ms:gaps[94],maxms:gaps.at(-1)};}""")
        check('virtual-scroll-reuses-existing-visible-rows',
              scroll['sameNode'] and scroll['visibleContiguous'] and scroll['maxRows']<70 and
              1<=scroll['inserts']<=22 and scroll['first']==24,scroll)
        # Flush a large range jump, then verify data and ARIA after a keyboard
        # jump followed by a newly filtered dataset (not stale recycled DOM).
        pg.evaluate("()=>{const t=testShell().querySelector('.tree');t.scrollTop=t.scrollHeight;t.focus()}")
        pg.wait_for_function("()=>[...testShell().querySelectorAll('.tree .item .name')].some(x=>x.textContent==='Reference')")
        pg.keyboard.press('Home')
        pg.wait_for_function("()=>testShell().getElementById(testShell().querySelector('.tree').getAttribute('aria-activedescendant'))?.querySelector('.name').textContent==='Data 0'")
        q('input[type=search]').fill('Data 299')
        pg.wait_for_function("()=>[...testShell().querySelectorAll('.tree .item .name')].every(x=>x.textContent.includes('Data 299')) && testShell().querySelectorAll('.tree .item').length===11")
        check('virtual-tree-large-jumps-and-filter',True,{'filteredRows':11,'keyboardHome':'Data 0'})
        browser.close()
if __name__=='__main__':main()
