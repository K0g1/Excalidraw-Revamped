#!/usr/bin/env python3
"""Prove atomic graph follow in the exact installed pinned editor, with real input.

Hold one existing MessagePort request before its native handler. The fixture does
not replace extension files, issue selection commands or fabricate user input.
It uses only its synthetic linked workspace and an owned disposable profile.
"""
from contextlib import contextmanager
from pathlib import Path
import importlib.util
import sys

spec = importlib.util.spec_from_file_location('v081_route_gestures', Path(__file__).with_name('v081-gestures.py'))
h = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = h
spec.loader.exec_module(h)

CASE = 'atomic-graph-commit-after-pointer-and-escape'
BOARD = 'QA Atomic route'
SOURCE, WIRE, TARGET, SOLO = ('qa-atomic-source', 'qa-atomic-wire', 'qa-atomic-target', 'qa-atomic-solo')
GATE = """(() => {
  if (window !== top || location.origin !== 'https://excalidraw.com' || location.pathname !== '/') return;
  let port, saved, pending, armed = false, armedAt, keys = [], clicks = [];
  const bridge = e => {
    if (e.source !== window || e.origin !== location.origin || e.data?.kind !== 'excalidraw-revamped:local-editor-v1' ||
        e.ports.length !== 1) return;
    port = e.ports[0];
    window.removeEventListener('message', bridge, true);
  };
  window.addEventListener('message', bridge, true);
  window.addEventListener('keydown', e => {
    if (armed && e.isTrusted && keys.length < 8 && (e.code === 'Tab' || e.code === 'Escape')) keys.push(e);
  }, true);
  window.addEventListener('pointerdown', e => {
    if (armed && e.isTrusted && clicks.length < 4)
      clicks.push({canvas:e.target?.tagName==='CANVAS' && !!e.target.closest('.excalidraw'),button:e.button});
  }, true);
  const observed = () => ({request:pending ? {
      id:pending.data.id, command:pending.data.value.type
    } : null, keys:keys.map(e=>({code:e.code,repeat:e.repeat,canceled:e.defaultPrevented})), clicks:[...clicks]});
  window.__qaAtomicRoute = {
    ready: () => !!port && typeof port.onmessage === 'function',
    arm() {
      if (armed || !this.ready()) return false;
      saved = port.onmessage; armed = true; armedAt=performance.now(); keys = []; clicks = []; pending = null;
      port.onmessage = e => {
        const m=e.data, v=m?.value;
        // Allow the earlier product as a negative control, but do not hold
        // any exploratory, styling, workspace, clipboard or disk operation.
        if (!pending && m?.op==='command' && Number.isSafeInteger(m.id) &&
            (v?.type==='followRoute' || v?.type==='select') &&
            v.ids?.length===1 && v.ids[0]==='qa-atomic-wire') { pending=e; return; }
        return saved.call(port,e);
      };
      return true;
    },
    observed,
    async release() {
      if (!pending || !armed) throw Error('No exact installed native follow packet was held');
      const event = pending, record = observed(), handler = saved, post = port.postMessage;
      record.elapsedFromArmMs=performance.now()-armedAt;
      const descriptor = Object.getOwnPropertyDescriptor(port,'postMessage');
      let reply = null;
      port.onmessage = handler; armed = false; saved = null; pending = null;
      port.postMessage = function(payload,...args) {
        if (payload?.id===record.request.id) reply={ok:payload.ok,committed:payload.result?.committed??null};
        return post.call(this,payload,...args);
      };
      try { await handler.call(port,event); }
      finally {
        if(descriptor)Object.defineProperty(port,'postMessage',descriptor);else delete port.postMessage;
      }
      return {...record,reply};
    },
    discard() {
      if (armed) port.onmessage = saved;
      armed = false; pending = null; saved = null;
    },
  };
})();"""

original_context = h.persistent_context
original_seed = h.seed


@contextmanager
def context_with_gate(pw, profile, options):
    with original_context(pw, profile, options) as context:
        context.add_init_script(GATE)
        yield context


def seed(store):
    original_seed(store)
    a = h.shape(501, SOURCE, 470, 260)
    b = h.shape(502, TARGET, 830, 260)
    solo = h.shape(503, SOLO, 630, 525)
    items = [a, b, solo, h.arrow(a, b, WIRE)]
    for index, item in enumerate(items):
        item.update(index='a' + str(index), versionNonce=8250 + index)
    store.evaluate("""async ([name,scene])=>{
      const db=await RevWorkspaceCore.Database.open();
      try {await (await RevWorkspaceCore.Manager.open(db)).createFile(name,scene);}
      finally {db.db.close();}
    }""", [BOARD, h.scene(items)])


def revision(q, path):
    return q.store.evaluate("""async path=>{
      const db=await RevWorkspaceCore.Database.open();
      try {return (await (await RevWorkspaceCore.Manager.open(db)).read(path)).revision;}
      finally {db.db.close();}
    }""", path)


def race(q):
    board_path = BOARD + '.excalidraw'
    ids = {SOURCE, WIRE, TARGET, SOLO}
    protected, _ = q.start_keyboard_fixture()
    q.prefs()
    q.open_seeded(BOARD, ids)
    saved = revision(q, board_path)
    before = q.els()
    q.p.wait_for_function('()=>window.__qaAtomicRoute?.ready()')
    evidence = q.report['atomicRouteCommitEvidence'] = []
    q.pick(SOURCE)
    q.key('Tab'); q.key('Tab')
    h.eventually(lambda: q.selected(TARGET), 4)
    q.key('Shift+Tab'); q.key('Shift+Tab')
    h.eventually(lambda: q.selected(SOURCE), 4)
    evidence.append({'rapidRoundTrip': True, 'opfsRevision': revision(q, board_path)})
    for mode, wanted in [('pointer', [SOLO]), ('escape', [])]:
        row = {'mode':mode, 'wantedNativeSelection':wanted}; evidence.append(row)
        q.pick(SOURCE)
        assert q.p.evaluate('window.__qaAtomicRoute.arm()')
        try:
            q.key('Tab')
            h.eventually(lambda: q.p.evaluate('window.__qaAtomicRoute.observed().request'), 4)
            q.key('Tab')  # a second accepted hop must not survive revocation either
            pressed = q.p.evaluate('window.__qaAtomicRoute.observed()')
            row['held'] = pressed
            assert pressed['keys'] == [{'code':'Tab','repeat':False,'canceled':True}]*2, pressed
            assert q.selected(SOURCE), 'The first command has not been delivered to the renderer'
            if mode == 'pointer':
                q.pick(SOLO)  # real CDP coordinates, only a trusted hit is accepted
                assert q.p.evaluate('window.__qaAtomicRoute.observed().clicks') == [{'canvas':True,'button':0}]
            else:
                q.key('Escape')
                h.eventually(lambda: q.state()['selected'] == [], 3)
            # Capture the real native reply after that physical gesture has
            # selected a different shape or deselected. No time-based release.
            delivered = q.p.evaluate('window.__qaAtomicRoute.release()')
            row['released'] = delivered
            assert delivered['elapsedFromArmMs'] < 4000, 'Do not mistake natural proof expiry for gesture cancellation.'
            q.paint()
            row['selectionAfterNativeReply'] = q.state()['selected']
            row['visibleRings'] = q.p.locator('[data-exr-keyboard-focus]:visible').count()
            row['opfsRevision'] = revision(q, board_path)
            assert row['selectionAfterNativeReply'] == wanted and row['visibleRings'] == 0, row
            assert delivered['request']['command'] == 'followRoute' and delivered['reply'] == {'ok':True,'committed':False}, row
            assert q.els() == before and row['opfsRevision'] == saved, row
            q.shot('atomic-route-'+mode)
        finally:
            q.p.evaluate('window.__qaAtomicRoute.discard()')
    q.ui('Scratch','tab')
    h.eventually(lambda: set(q.els()) != ids, 5)
    q.open_seeded(BOARD, ids)
    assert revision(q, board_path) == saved and q.disk(board_path)['elements']
    assert all(q.disk(p)==contents for p,contents in protected.items())
    return {'matchedOriginalNativeBridge':True,'rapidRoundTrip':True,'pointerWon':True,
            'escapeWon':True,'savedOpfsRevisionUnchangedAfterReopen':True,'trace':evidence}


if __name__ == '__main__':
    disallowed = {'--hosted','--mac-native-boot','--baseline','--only','--cases'}
    if any(arg.split('=',1)[0] in disallowed for arg in sys.argv[1:]):
        raise SystemExit('This fixture runs only on the installed package and pinned synthetic host.')
    h.persistent_context = context_with_gate
    h.seed = seed
    h.TESTS.clear()
    h.TESTS[CASE] = race
    h.__doc__ = __doc__
    raise SystemExit(h.main())
