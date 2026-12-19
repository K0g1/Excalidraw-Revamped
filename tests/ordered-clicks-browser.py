#!/usr/bin/env python3
"""Offline component test: actual bundled Excalidraw, trusted pointer/key events,
real native selection, bindings and history. No real account or workspace used.
Usage: python3 tests/ordered-clicks-browser.py --out /tmp/click-proof --browser /usr/bin/chromium
"""
import argparse, importlib.util, json, mimetypes, os, pathlib, sys
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright
T=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(T/'acceptance'))
from live import rectangle, blank, eventually
spec=importlib.util.spec_from_file_location('fitqa',T/'acceptance'/'fit-upgrade.py');qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
p=argparse.ArgumentParser();p.add_argument('--extension',type=pathlib.Path,default=T.parent/'extension');p.add_argument('--out',type=pathlib.Path,required=True);p.add_argument('--browser',default=os.environ.get('CHROMIUM_PATH'));args=p.parse_args();ext=args.extension.resolve();args.out.mkdir(exist_ok=True,parents=True)
site='https://excalidraw.com/'; origin='https://local-editor.test'; records={}
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--disable-dev-shm-usage']);c=b.new_context(viewport={'width':1240,'height':850});tab=c.new_page()
    def route(r):
        u=r.request.url
        if u==site: return r.fulfill(content_type='text/html',body=f'<style>*{{margin:0}}iframe{{width:100vw;height:100vh;border:0;display:block}}</style><iframe src="{origin}/editor-pane.html"></iframe>')
        if u.startswith(origin+'/'):
            f=(ext/unquote(urlsplit(u).path).lstrip('/')).resolve()
            if f.is_relative_to(ext) and f.is_file():return r.fulfill(content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream',body=f.read_bytes())
        return r.abort()
    c.route('**/*',route);tab.goto(site);f=next(f for f in tab.frames if f.url.startswith(origin))
    tab.evaluate('''origin=>{const c=new MessageChannel(),pending=new Map();let i=0;
       window.ask=(op,value)=>new Promise((ok,no)=>{const id=++i;pending.set(id,[ok,no]);c.port1.postMessage({id,op,value});});
       c.port1.onmessage=({data:m})=>{if(!m.id)return;const h=pending.get(m.id);pending.delete(m.id);m.ok?h[0](m.result):h[1](Error(m.error));};
       document.querySelector('iframe').contentWindow.postMessage({kind:'excalidraw-revamped:secondary-v1'},origin,[c.port2]);}''',origin)
    def ask(op,v=None):return tab.evaluate('([o,v])=>ask(o,v)',[op,v])
    assert ask('ready')['available'];qa.await_native(f)
    coords={'30':(590,210),'2':(900,430),'11':(480,570),'44':(950,650)}
    def scene():
        result=blank()
        for j,(id,(x,y)) in enumerate(coords.items()):
            el=rectangle(j+1);el.update(id=id,x=x-50,y=y-33,width=100,height=66,backgroundColor='#9ed6bf',fillStyle='solid',locked=False,boundElements=[],groupIds=[]);result['elements'].append(el)
        return result
    def reset(sc=None):
        ask('load',sc or scene());f.evaluate('()=>'+qa.NATIVE+'.updateScene({appState:{scrollX:0,scrollY:0,zoom:{value:1}},captureUpdate:"NEVER"})');tab.wait_for_timeout(150);ask('focus');tab.keyboard.press('v')
    def notice():return f.locator('#notice').inner_text() if f.locator('#notice').count() else ''
    def click(id,shift=False):
        if shift:tab.keyboard.down('Shift')
        tab.mouse.click(*coords[id]);
        if shift:tab.keyboard.up('Shift')
    def links():return [(e['startBinding']['elementId'],e['endBinding']['elementId']) for e in qa.native_elements(f) if e['type']=='arrow' and e.get('startBinding') and e.get('endBinding')]
    def press(k='Alt+k'):
        tab.keyboard.press(k);tab.wait_for_timeout(75)
    def chain(order):
        obs=ask('view');assert (obs.get('clickChain') or {}).get('ids')==order,(order,obs,notice())
    def same(expected):
        observed=links();assert observed==expected,(observed,expected,notice(),ask('view'))
    # Deliberately use numeric ids whose JS enumeration order differs from BOTH z-order and click order.
    reset();click('11',True);click('30',True);click('2',True);chain(['11','30','2']);press();same([('11','30'),('30','2')]);after=ask('scene');checked={e['id']:e for e in after['elements']}
    for edge in [e for e in after['elements'] if e['type']=='arrow']:
        assert edge['endArrowhead']=='arrow'
        for n in ('startBinding','endBinding'):assert {'id':edge['id'],'type':'arrow'} in checked[edge[n]['elementId']]['boundElements']
    assert len(checked['30']['boundElements'])==2 and not checked['44']['boundElements'];assert set(ask('view')['selectedElementIds'])=={'11','30','2'}
    tab.screenshot(path=str(args.out/'shift-chain.png'));records['shift_first_native_order_and_backlinks']=links();press();same([('11','30'),('30','2')]);assert 'already connected' in notice();records['repeat_no_duplicate']=True
    press('Control+z');same([]);assert all(not e.get('boundElements') for e in qa.native_elements(f));press('Control+Shift+z');same([('11','30'),('30','2')]);records['one_native_undo_redo']=True
    reset(after);assert not ask('view').get('clickChain');click('11');click('30',True);click('44',True);chain(['11','30','44']);press();same([('11','30'),('30','2'),('30','44')]);records['existing_edges_and_roundtrip']=True
    reset();click('2');click('30',True);click('44',True);click('30',True);click('30',True);chain(['2','44','30']);press();same([('2','44'),('44','30')]);records['reselect_goes_to_end']=True
    labeled=scene();label=labeled['elements'][0].copy();label.update(id='caption',type='text',x=560,y=196,width=60,height=25,originalText='Alpha',text='Alpha',containerId='30',fontSize=20,fontFamily=2,autoResize=True,lineHeight=1.25,textAlign='center',verticalAlign='middle',boundElements=None,backgroundColor='transparent');labeled['elements'][0]['boundElements']=[{'type':'text','id':'caption'}];labeled['elements'].insert(1,label)
    reset(labeled);click('11');click('30',True);chain(['11','30']);press();same([('11','30')]);assert any(e['id']=='caption' and e.get('text')=='Alpha' for e in qa.native_elements(f));records['click_bound_label_targets_container']=True
    # A disconnected native line is not a bindable shape. One invalid node must
    # not leave the prefix of an unrelated, otherwise valid chain drawn.
    mixed=scene();bad=mixed['elements'][-1];bad.update(type='line',x=900,y=650,width=100,height=0,points=[[0,0],[100,0]],strokeWidth=3,roughness=0,roundness=None,backgroundColor='transparent',startBinding=None,endBinding=None,startArrowhead=None,endArrowhead=None)
    reset(mixed);click('30');click('2',True);click('44',True);assert not ask('view').get('clickChain');press();same([]);records['line_in_chain_rejects_every_edge']=True
    # Multi-element Shift-click of a *group* adds a set, not an ordered pick.
    grouped=scene();grouped['elements'][2]['groupIds']=['team'];grouped['elements'][3]['groupIds']=['team'];reset(grouped);click('30');click('11',True);assert set(ask('view')['selectedElementIds'])=={'30','11','44'};press();same([]);records['bulk_group_refused']=True
    reset();click('2');click('30',True);press('Escape');press();same([]);records['esc_cancels']=True
    reset();tab.mouse.move(405,155);tab.mouse.down();tab.mouse.move(1010,730,steps=16);tab.mouse.up();tab.wait_for_timeout(90);assert len(ask('view')['selectedElementIds'])>=3;assert not ask('view').get('clickChain');press();same([]);records['marquee_refused']=True
    reset();click('30');click('11',True);press('v');press('a');press();same([]);records['arrow_tool_refused']=True
    reset();click('30');click('11',True);press('Delete');press();same([]);records['delete_invalidates']=True
    reset();click('30');click('11',True);reset();press();same([]);records['other_board_with_same_ids']=True
    reset();click('30');click('11',True);tab.mouse.dblclick(*coords['30']);tab.wait_for_timeout(90);assert ask('view')['editing'];press();same([]);press('Escape');records['typing_not_intercepted']=True
    reset();press('Alt+Enter');press('Alt+m');press('Alt+n');press('Alt+m');press('Alt+n');press('Alt+m');press();same([('2','11')]);records['legacy_last_two_marks']=True
    print(json.dumps({'chromium':b.version,**records},indent=2));(args.out/'observations.json').write_text(json.dumps({'chromium':b.version,**records},indent=2)+'\n');b.close()
