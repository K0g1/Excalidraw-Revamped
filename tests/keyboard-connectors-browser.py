#!/usr/bin/env python3
"""Offline pointer/keyboard parity on a real bundled editor.

Runs the production keyboard in both the isolated primary bridge (synthetic
host) and bundled split pane, using physical Chromium input. No network, real
workspaces, accounts or personal boards. Only fixtures, preferences and setup selections
are installed programmatically. All drags, nudges and history commands use
trusted events.
"""
import argparse
import importlib.util
import hashlib
import json
import math
import mimetypes
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit, unquote

from playwright.sync_api import sync_playwright

T = Path(__file__).resolve().parent
sys.path.insert(0, str(T / 'acceptance'))
from live import rectangle, blank, eventually


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, filename)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


host = module('offline_board', T / 'pdf-board-browser.py')
native = module('fitqa', T / 'acceptance' / 'fit-upgrade.py')
SITE = 'https://excalidraw.com/'
PANE = 'https://reference.test/'
CENTER = (720, 450)


def point(element):
    return element['x'] + element['width'] / 2, element['y'] + element['height'] / 2


def world(edge):
    return [(edge['x'] + x, edge['y'] + y) for x, y in edge['points']]


def index(scene):
    return {e['id']: e for e in scene['elements']}


def near(a, b, tolerance=.025):
    assert math.dist(a, b) < tolerance, (a, b)


def compare(expected, actual):
    """Exclude only native bookkeeping, not user content, binding mode or IDs."""
    assert set(expected) == set(actual)
    for name, before in expected.items():
        after = actual[name]
        for key in ('type', 'originalText', 'text', 'fontSize', 'fontFamily',
                    'groupIds', 'frameId', 'locked', 'angle', 'seed', 'strokeColor',
                    'strokeStyle', 'strokeWidth', 'backgroundColor', 'roughness',
                    'startBinding', 'endBinding', 'boundElements', 'containerId',
                    'labelPosition', 'customData', 'startArrowhead', 'endArrowhead',
                    'fileId', 'scale', 'roundness', 'link', 'fixedSegments', 'elbowed',
                    'opacity', 'fillStyle', 'startIsSpecial', 'endIsSpecial'):
            assert before.get(key) == after.get(key), (name, key, before.get(key), after.get(key))
        # The native renderer computes arrow-caption positions from the path;
        # x/y in a dragged file can intentionally be stale. Compare actual ink.
        fields = ('x', 'y', 'width', 'height')
        if before.get('containerId') == 'edge':
            fields = ('width', 'height')
        near([before[k] for k in fields], [after[k] for k in fields])
        assert len(before.get('points', [])) == len(after.get('points', []))
        for p, q in zip(before.get('points', []), after.get('points', [])):
            near(p, q)


def add(sc, name, kind, x, y, w, h, **props):
    i = len(sc['elements'])
    element = rectangle(i)
    element.update(id=name, type=kind, x=x, y=y, width=w, height=h,
                   boundElements=[], index='a' + str(i), strokeWidth=2)
    element.update(props)
    sc['elements'].append(element)
    return element


def text(sc, owner, name, value, position=None):
    x, y = point(owner)
    label = add(sc, name, 'text', x-22, y-9.2, 44, 18.4,
                text=value, originalText=value, fontFamily=2, fontSize=16,
                lineHeight=1.15, containerId=owner['id'], textAlign='center',
                verticalAlign='middle', autoResize=True)
    if position is not None:
        label['labelPosition'] = position
    owner['boundElements'].append({'id': name, 'type': 'text'})
    return label

def board(direction='Up', moving='a', variation='plain'):
    """Two nodes on opposite sides before and after the same displacement."""
    sc = blank()
    vx, vy = {'Up': (0, -1), 'Down': (0, 1), 'Left': (-1, 0), 'Right': (1, 0)}[direction]
    d = 220 if vx else 190 if variation == 'drag' else 130
    for name, w, h, fill in [('a', 124, 66, '#d3f9d8'), ('b', 196, 88, '#ffec99')]:
        x, y = CENTER
        if moving == name:
            x, y = x-vx*d, y-vy*d
        add(sc, name, 'rectangle', x-w/2, y-h/2, w, h,
            roughness=1, backgroundColor=fill, roundness={'type': 3})
    a, b = sc['elements']
    if variation == 'title':
        text(sc, a, 'title', 'North')
    elif variation == 'locked-peer':
        b['locked'] = True
    elif variation == 'rotated':
        a['angle'] = .41
        b['angle'] = -.19
    elif variation in ('diamond', 'ellipse'):
        a.update(type=variation, roundness=None)
    elif variation == 'group':
        a['groupIds'] = ['set']
        add(sc, 'sibling', 'rectangle', a['x']-120, a['y'], 40, 45, groupIds=['set'])

    # A one-unit offset from center prevents the host's exact-midpoint nudge.
    def tip(owner, side):
        dx, dy = (1 if moving == 'a' else -1) * side * vx, (1 if moving == 'a' else -1) * side * vy
        x, y = point(owner)
        shift = 0 if variation == 'drag' else 1
        return (x+dx*(owner['width']/2+6)+shift*abs(vy), y+dy*(owner['height']/2+6)+shift*abs(vx))

    x, y = tip(a, 1)
    p, q = tip(b, -1)
    pts = [[0, 0], [p-x, q-y]]

    def bind(owner, tx, ty):
        fx = (tx-owner['x'])/owner['width']
        fy = (ty-owner['y'])/owner['height']
        if variation != 'elbow':
            fx, fy = [min(1, max(0, v)) for v in (fx, fy)]
        return dict(elementId=owner['id'], mode='orbit', fixedPoint=[fx, fy], gap=6, focus=0)

    edge = add(sc, 'edge', 'arrow', x, y, abs(p-x), abs(q-y),
               points=pts, startBinding=bind(a, x, y), endBinding=bind(b, p, q),
               elbowed=variation == 'elbow', startArrowhead=None, endArrowhead='arrow',
               fixedSegments=None, lastCommittedPoint=None, customData={'note': 'untouched'})
    for owner in (a, b):
        owner['boundElements'].append({'id': 'edge', 'type': 'arrow'})
    if variation == 'legacy':
        for key in ('startBinding', 'endBinding'):
            del edge[key]['fixedPoint'], edge[key]['mode']
    elif variation == 'tilt':
        edge['angle'] = .16
    elif variation == 'inside':
        edge['startBinding'].update(mode='inside', fixedPoint=[.46, .61])
    elif variation == 'free':
        edge['endBinding'] = None
        b['boundElements'] = []
    elif variation == 'bend':
        edge.update(points=[[0, 0], [270, -25], [p-x, q-y]], width=270, roundness={'type': 2})
    elif variation == 'caption':
        text(sc, edge, 'words', 'An editable label that wraps across several lines', .37)
    elif variation == 'fixed':
        b['x'] += 170
        edge.update(elbowed=True, width=170,
                    points=[[0, 0], [0, -18], [170, -18], [170, q-y]],
                    fixedSegments=[{'index': 2, 'start': [0, -18], 'end': [170, -18]}])
        edge['startBinding'] = dict(elementId='a', mode='orbit', fixedPoint=[63/124, -6/66])
        edge['endBinding'] = dict(elementId='b', mode='orbit', fixedPoint=[99/196, 1+6/88])
    add(sc, 'untouched', 'rectangle', 1100, 230, 48, 58,
        customData={'value': [1, 3, 4]}, locked=True)
    return sc, (vx*2*d, vy*2*d)

def main():
    options = argparse.ArgumentParser()
    options.add_argument('--browser', default=os.environ.get('CHROMIUM_PATH'))
    options.add_argument('--extension', type=Path, default=T.parent/'extension')
    options.add_argument('--out', type=Path, required=True)
    args = options.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    ext = args.extension.resolve()

    def source(name):
        path = (ext/name).resolve()
        assert path.is_relative_to(ext)
        return path

    def serve(route):
        url = route.request.url
        if url == SITE:
            return route.fulfill(content_type='text/html', body=host.HTML)
        if not url.startswith((SITE, PANE)):
            return route.abort()
        path = source(unquote(urlsplit(url).path).lstrip('/'))
        if not path.is_file():
            return route.abort()
        return route.fulfill(content_type=mimetypes.guess_type(str(path))[0] or 'application/octet-stream',
                             body=path.read_bytes())

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.browser, headless=True, args=['--disable-dev-shm-usage'])
        context = browser.new_context(viewport={'width': 1440, 'height': 900})
        context.route('**/*', serve)
        page = context.new_page()
        errors, results = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(SITE, wait_until='domcontentloaded')
        native.await_native(page)
        for name in json.loads(source('manifest.json').read_text())['content_scripts'][0]['js']:
            page.evaluate(source(name).read_text())
        cdp = context.new_cdp_session(page)
        cid = cdp.send('Page.createIsolatedWorld', {
            'worldName': 'connector-keys', 'frameId': cdp.send('Page.getFrameTree')['frameTree']['frame']['id']
        })['executionContextId']

        def iso(code):
            out = cdp.send('Runtime.evaluate', {'contextId': cid, 'expression': code, 'awaitPromise': True,
                                                'returnByValue': True})
            assert 'exceptionDetails' not in out, out.get('exceptionDetails')
            return out['result'].get('value')

        iso("""globalThis.chrome={runtime:{getURL:n=>'https://reference.test/'+n},
            storage:{local:{get:async()=>({}),set:async()=>{}},onChanged:{addListener(){},removeListener(){}}}};
            globalThis.notices=[];true""")
        for name in ('editor.js', 'keyboard.js'):
            iso(source(name).read_text())
        iso('RevEditor.setEnabled(true)')
        iso("""RevKeyboard.init({isActive:()=>true,getPane:()=>'primary',notify:s=>notices.push(s)});true""")

        def call(name, *values):
            return iso('RevEditor.' + name + '(' + ','.join(map(json.dumps, [pane, *values])) + ')')

        def keys(code):
            return iso(code) if pane == 'primary' else target.evaluate(code)

        def configure(**cfg):
            result = keys('RevKeyboard.configure('+json.dumps(cfg)+')')
            assert result.get('ok'), result

        def paint():
            target.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))')

        def scene():
            return call('getScene')

        def reset(sc, z=1):
            call('loadScene', sc, {'token': 'fixture', 'camera': [*CENTER, z]})
            call('focus')
            page.keyboard.press('v')
            paint()
            assert call('getView')['zoom'] == z

        def select(ids):
            call('command', {'type': 'select', 'ids': ids})
            call('focus')
            paint()

        def key(k):
            page.keyboard.press(k)
            keys('RevKeyboard.flush().then(()=>true)')
            paint()

        def mouse(center, delta, z, steps=1):
            x, y = [v+(u-v)*z for v, u in zip(CENTER, center)]
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x+delta[0]*z, y+delta[1]*z, steps=steps)
            page.mouse.up()
            paint()

        def nudge(dx, dy):
            for distance, positive, negative in [(dy, 'Down', 'Up'), (dx, 'Right', 'Left')]:
                if distance:
                    configure(coarseStep=abs(distance), holdDelay=900, animations=False)
                    key('Shift+Arrow'+(positive if distance > 0 else negative))

        def label_ink():
            return target.evaluate('()=>{const a='+native.NATIVE+""",m=a.getSceneElementsMapIncludingDeleted();
                return RevFitMetrics.nativeBounds(m.get('words'), m)}""")

        def snap(name):
            image = page.screenshot(path=args.out/(pane+'-'+name+'.png'),
                                    clip={'x': 380, 'y': 115, 'width': 670, 'height': 650})
            return hashlib.sha256(image).hexdigest()

        def check_pair(direction='Up', moving='a', z=1, variation='plain', *, focus=False):
            sc, delta = board(direction, moving, variation)
            if variation == 'title':
                title = index(sc)['title']
                title.update(target.evaluate("e=>RevFitMetrics.wrap(e, 100)", title))
                x, y = point(index(sc)['a'])
                title.update(x=x-title['width']/2, y=y-title['height']/2)
            if variation == 'standalone':
                a = index(sc)['a']
                x, y = point(a)
                a.update(type='text', text='Standalone', originalText='Standalone', fontFamily=2,
                         fontSize=20, lineHeight=1.15, autoResize=True, textAlign='left',
                         verticalAlign='top', backgroundColor='transparent', roundness=None)
                a.update(target.evaluate("e=>RevFitMetrics.wrap(e, 180)", a))
                a.update(x=x-a['width']/2, y=y-a['height']/2)
            if variation == 'diagonal':
                delta = (150, delta[1])
            if variation == 'quarter':
                delta = (270, delta[1]/2)
            if variation == 'fixed':
                delta = (-110, 0)
            if variation == 'image':
                png = page.evaluate("""()=>{const c=document.createElement('canvas');c.width=124;c.height=66;
                    const t=c.getContext('2d');t.fillStyle='#9b88ec';t.fillRect(0,0,c.width,c.height);return c.toDataURL()}""")
                sc['files'] = {'tiny': {'id': 'tiny', 'mimeType': 'image/png', 'created': 1, 'dataURL': png}}
                index(sc)['a'].update(type='image', fileId='tiny', status='saved', scale=[1, 1], crop=None, roundness=None)
            reset(sc, z)
            start = point(index(sc)[moving])
            # Establish a native baseline for imported labels, nonrectangular
            # geometry and manual routes. Neither side uses the code under test.
            if variation not in ('plain', 'group', 'image', 'diagonal', 'drag'):
                mouse(start, (20, 0), z)
                mouse((start[0]+20, start[1]), (-20, 0), z)
                sc = scene()
                near(point(index(sc)[moving]), start)
                reset(sc, z)
            before = index(scene())
            mouse(start, delta, z, steps=7 if variation == 'drag' else 1)
            reference = index(scene())
            near(point(reference[moving]), [v+d for v, d in zip(start, delta)])
            if variation == 'caption':
                ink = label_ink()
            if variation == 'title':
                mouse_digest = snap('mouse')
            reset(sc, z)
            if focus:
                key('Alt+Enter')
                assert not call('getView')['selectedElementIds']
            else:
                page.mouse.click(*[v+(u-v)*z for v, u in zip(CENTER, start)])
                paint()
                assert call('getView')['selectedElementIds'].get(moving)
            nudge(*delta)
            saved = scene()
            after = index(saved)
            if variation == 'title':
                keyboard_digest = snap('keyboard')
                if pane == 'primary':
                    (args.out/'crossed.excalidraw').write_text(json.dumps(saved, allow_nan=False))
            compare(reference, after)
            assert before['untouched'] == after['untouched']
            if variation == 'caption':
                near(label_ink(), ink)
            if variation == 'image':
                assert saved['files'] == sc['files']
            old, new = world(before['edge']), world(after['edge'])
            if variation == 'bend':
                near(old[1], new[1])
            elif variation == 'free':
                near(old[-1], new[-1])
            elif variation == 'fixed':
                assert len(after['edge']['fixedSegments']) == 1
                near([old[1][1], old[2][1]], [new[1][1], new[2][1]])
            elif variation == 'elbow':
                assert len(new) > 2
                for (x, y), (u, v) in zip(new, new[1:]):
                    assert min(abs(x-u), abs(y-v)) < .01
                    for owner in (after['a'], after['b']):
                        left, top = owner['x'], owner['y']
                        assert (max(x, u) <= left or min(x, u) >= left+owner['width']
                                or max(y, v) <= top or min(y, v) >= top+owner['height'])
            elif variation in ('plain', 'title', 'image', 'drag', 'quarter', 'locked-peer'):
                # Independent of the reference: both tips must clear the
                # *facing* borders, never the far sides of either rectangle.
                axis = 1 if abs(delta[1]) > abs(delta[0]) else 0
                for i, name in enumerate(('a', 'b')):
                    box, other = after[name], after['b' if i == 0 else 'a']
                    coord = point(box)[axis]
                    sign = 1 if point(other)[axis] > coord else -1
                    gap = sign*(new[i][axis]-coord)-box['height' if axis else 'width']/2
                    assert abs(gap-6) < .025, (new, gap)
            count = sum(bool(d) for d in delta)
            for _ in range(count):
                key('Control+z')
            compare(before, index(scene()))
            for _ in range(count):
                key('Control+Shift+z')
            compare(after, index(scene()))
            reset(blank())
            reset(saved, z)
            compare(after, index(scene()))
            err = max(math.dist(p, q) for p, q in zip(world(reference['edge']), new))
            item = dict(pane=pane, variation=variation, direction=direction, moving=moving, zoom=z,
                        focus=focus, maxTipOrPathError=err, vertices=len(new), points=new)
            if variation == 'title':
                item.update(mouseSHA256=mouse_digest, keyboardSHA256=keyboard_digest)
            results.append(item)
            print('PASS', pane, variation, moving, direction, z, round(err, 6), flush=True)

        def check_gestures():
            sc, _ = board()
            reset(sc)
            before = index(scene())
            select(['a'])
            configure(step=1, holdDelay=70, speed=550, acceleration=0)
            key('Alt+ArrowUp')
            compare(before, index(scene()))  # navigation, not a nudge
            select(['a'])
            key('Control+Alt+Shift+ArrowRight')
            fine = index(scene())
            near(point(fine['a']), (CENTER[0]+.25, CENTER[1]+130))
            assert world(fine['edge']) != world(before['edge'])
            key('Control+z')
            compare(before, index(scene()))
            select(['a'])
            page.keyboard.down('ArrowUp')
            try:
                eventually(lambda: point(index(scene())['a'])[1] < CENTER[1]-125, 5)
            finally:
                page.keyboard.up('ArrowUp')
                keys('RevKeyboard.flush().then(()=>true)')
            paint()
            held = index(scene())
            src, dst = held['a'], held['b']
            (x, y), (u, v) = world(held['edge'])
            near((y, v), (src['y']+src['height']+6, dst['y']-6))
            key('Control+z')
            compare(before, index(scene()))
            key('Control+Shift+z')
            compare(held, index(scene()))
            results.append(dict(pane=pane, variation='held', points=world(held['edge'])))
            print('PASS', pane, 'navigation + fine + held + single undo/redo', flush=True)

        def check_protection():
            sc, _ = board()
            reset(sc)
            select(['b', 'a'])
            before = index(scene())
            nudge(-80, 0)
            after = index(scene())
            for i in ('a', 'b', 'edge'):
                near(point(after[i]), (point(before[i])[0]-80, point(before[i])[1]))
            assert before['edge']['points'] == after['edge']['points']
            key('Control+z')
            compare(before, index(scene()))
            select(['edge'])
            key('ArrowUp')
            compare(before, index(scene()))
            select(['a', 'edge'])
            nudge(0, -260)
            combo = index(scene())
            near([p[1] for p in world(combo['edge'])], [359, 400])
            for side in ('startBinding', 'endBinding'):
                assert combo['edge'][side] == before['edge'][side]
            key('Control+z')
            compare(before, index(scene()))
            for name in ['edge', 'words']:
                sc, _ = board(variation='caption')
                index(sc)[name]['locked'] = True
                reset(sc)
                select(['a'])
                untouched = scene()
                key('ArrowUp')
                assert scene() == untouched, name
            results.append(dict(pane=pane, variation='multi-selection and locks'))
            print('PASS', pane, 'multi-selection + stationary wire + protected edge and label', flush=True)

        def check_created(branch):
            sc, delta = board()
            sc['elements'] = sc['elements'][1 if branch else 0:2]
            for owner in sc['elements']:
                owner['boundElements'] = []
            reset(sc)
            select(['b' if branch else 'a'])
            for k in (['Control+ArrowUp'] if branch else ['Alt+m', 'Alt+ArrowUp', 'Alt+m', 'Alt+k']):
                key(k)
            connected = scene()
            edge = next(e for e in connected['elements'] if e['type']=='arrow')
            start, end = [edge[f+'Binding']['elementId'] for f in ('start', 'end')]
            moving = end if branch else start
            assert start == ('b' if branch else 'a') and (branch or end == 'b')
            center = point(index(connected)[moving])
            if branch:
                delta = (0, 2*(CENTER[1]-center[1]))
            mouse(center, delta, 1)
            expected = index(scene())
            key('Control+z')
            reference_undo = index(scene())
            reset(connected)
            select([moving])
            nudge(*delta)
            after = index(scene())
            compare(expected, after)
            new = world(after[edge['id']])
            near((new[0][1], new[1][1]),
                 (after[start]['y']+after[start]['height']+6, after[end]['y']-6))
            # Newly made branches start with a four-unit gap. Native Undo
            # can normalize that gap, so use the actual pointer Undo as oracle.
            key('Control+z')
            undo = index(scene())
            near(point(undo[moving]), center)
            compare(reference_undo, undo)
            key('Control+Shift+z')
            compare(after, index(scene()))
            kind = 'connected branch' if branch else 'Alt+K'
            results.append(dict(pane=pane, variation=kind, points=new))
            print('PASS', pane, kind, 'followed by crossover', flush=True)

        def check_native():
            # Native Excalidraw also supports ordinary one-unit nudges. Let its
            # own keyboard handler process a real event without the extension.
            sc, _ = board()
            reset(sc)
            select(['a'])
            key('ArrowRight')
            extension = index(scene())
            reset(sc)
            select(['a'])
            iso('RevKeyboard.destroy();true')
            page.keyboard.press('ArrowRight')
            paint()
            expected = index(scene())
            near(point(expected['a']), (721, 580))
            compare(expected, extension)
            results.append(dict(pane=pane, variation='native key', points=world(expected['edge'])))
            print('PASS', pane, 'native and extension ordinary keys', flush=True)

        def check_axis(direction, moving, contact):
            # At a world coordinate of exactly zero the pinned native fallback
            # can return a far-side focus. Use independent facing-side geometry.
            sc, delta = board(direction, moving)
            axis = 1 if delta[1] else 0
            coord, size = ('y', 'height') if axis else ('x', 'width')
            centers = [point(e)[axis] + (delta[axis] if e['id'] == moving else 0)
                     for e in sc['elements'][:2]]
            tips = [v + (1 if centers[1-i] > v else -1)*(sc['elements'][i][size]/2+6)
                    for i, v in enumerate(centers)]
            for el in sc['elements']:
                el[coord] -= tips[contact]
            reset(sc, .5)
            select([moving])
            before = index(scene())
            nudge(*delta)
            first = index(scene())
            near([p[axis] for p in world(first['edge'])], [p-tips[contact] for p in tips])
            key('ArrowRight' if axis else 'ArrowDown')
            second = index(scene())
            assert abs(world(second['edge'])[contact][axis]) < 1e-7
            for command, expected in [('Control+z', first), ('Control+z', before),
                                      ('Control+Shift+z', first), ('Control+Shift+z', second)]:
                key(command)
                compare(expected, index(scene()))
            results.append(dict(pane=pane, variation='world zero', direction=direction,
                                moving=moving, points=world(first['edge'])))
            print('PASS', pane, 'world zero', direction, moving, 'undo/redo twice', flush=True)

        for pane in ('primary', 'secondary'):
            target = page
            if pane == 'secondary':
                iso("""(()=>{const box=document.createElement('div');
                    box.style.cssText='position:fixed;inset:0;z-index:500';document.body.append(box);
                    return RevEditor.mountSecondary(box)})()""")
                target = next(f for f in page.frames if f.url.startswith(PANE+'editor-pane.html'))
                native.await_native(target)
                saved = json.loads((args.out/'crossed.excalidraw').read_text())
                reset(saved)
                compare(index(saved), index(scene()))
                results.append(dict(pane=pane, variation='saved file from primary'))
                print('PASS', pane, 'open serialized primary scene', flush=True)
            check_pair(variation='title')
            check_pair('Down', 'b', .5)
            check_pair('Right', 'a', 2)
            check_pair('Left', 'b', 1.5)
            check_pair('Up', 'a', 1, focus=True)
            check_gestures()
            check_protection()
            if pane == 'primary':
                for special in ['quarter', 'standalone', 'tilt', 'locked-peer', 'drag', 'diagonal',
                                'caption', 'ellipse', 'diamond', 'rotated', 'legacy', 'free', 'inside', 'group', 'bend', 'elbow', 'fixed', 'image']:
                    check_pair(variation=special)
                for case in [('Up', 'a', 0), ('Down', 'b', 1), ('Right', 'a', 1), ('Left', 'b', 0)]:
                    check_axis(*case)
                check_created(False)
                check_created(True)
                check_native()
        assert not errors, errors
        (args.out/'keyboard-connectors.json').write_text(
            json.dumps(dict(chromium=browser.version, comparisons=results), indent=2)+'\n')
        browser.close()


if __name__ == '__main__':
    main()

