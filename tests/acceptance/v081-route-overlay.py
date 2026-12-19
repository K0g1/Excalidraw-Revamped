#!/usr/bin/env python3
"""Installed pinned renderer: late successful reply cannot restore stale focus.

The adapter and its native mutation run on time. Hold only their successful
reply on the actual extension bridge, then use the native inspector's Duplicate
button and an actual canvas style shortcut. Synthetic board and disposable
profile only. This never changes the package, a selection via script, or the UI
before the held reply apart from normal Playwright keyboard and mouse input.
"""
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit
import importlib.util
import json
import sys

spec = importlib.util.spec_from_file_location('v081_original_route_gate', Path(__file__).with_name('v081-route-commit.py'))
route = importlib.util.module_from_spec(spec)
spec.loader.exec_module(route)
h = route.h

CASE = 'late-committed-route-ack-does-not-change-later-edit-target'
ACK_GATE = """(() => {
  if (window !== top || location.origin !== 'https://excalidraw.com' || location.pathname !== '/') return;
  let port, handler, send, descriptor, matched, held, started, armed = false;
  const pointer = [];
  const bridge = e => {
    if (e.source !== window || e.origin !== location.origin || e.data?.kind !== 'excalidraw-revamped:local-editor-v1' ||
        e.ports.length !== 1) return;
    port=e.ports[0];window.removeEventListener('message',bridge,true);
  };
  window.addEventListener('message',bridge,true);
  window.addEventListener('pointerdown',e=>{
    if(armed&&e.isTrusted&&pointer.length<4)pointer.push({button:e.button,control:e.target?.closest('button')?.getAttribute('aria-label')??null});
  },true);
  function restore(){
    if(!armed)return;
    port.onmessage=handler;
    if(descriptor)Object.defineProperty(port,'postMessage',descriptor);else delete port.postMessage;
    armed=false;
  }
  function status(){return {request:matched,reply:held?{ok:held.payload.ok,committed:held.payload.result?.committed??null}:null,
    pointer:[...pointer],elapsedMs:started===undefined?null:performance.now()-started};}
  window.__qaRouteOverlay = {
    ready:()=>!!port&&typeof port.onmessage==='function',
    arm(){
      if(armed||!this.ready())return false;
      handler=port.onmessage;send=port.postMessage;descriptor=Object.getOwnPropertyDescriptor(port,'postMessage');
      armed=true;started=performance.now();pointer.length=0;matched=null;held=null;
      port.onmessage=function(event){
        const m=event.data,v=m?.value;
        if(!matched&&m?.op==='command'&&Number.isSafeInteger(m.id)&&v?.type==='followRoute'&&
          v.from==='qa-atomic-source'&&v.to==='qa-atomic-wire')matched=m.id;
        return handler.call(port,event);
      };
      port.postMessage=function(payload,...args){
        if(!held&&matched!==null&&payload?.id===matched){held={payload,args};return;}
        return send.call(port,payload,...args);
      };
      return true;
    },
    status,
    release(){
      if(!armed||!held)throw Error('No exact outgoing graph result is held');
      const record=status(), reply=held;
      restore();held=null;
      send.call(port,reply.payload,...reply.args);
      return record;
    },
    discard(){ restore();held=null; },
  };
})();"""


@contextmanager
def context_with_ack_gate(pw, profile, options):
    with route.original_context(pw, profile, options) as ctx:
        ctx.add_init_script(ACK_GATE)
        yield ctx


@contextmanager
def keyboard_receipts(q):
    """Read the existing extension flush promise, not a new command or fake ACK."""
    session = q.p.context.new_cdp_session(q.p)
    contexts = {}
    session.on('Runtime.executionContextCreated', lambda e: contexts.update({e['context']['id']: e['context']}))
    session.on('Runtime.executionContextDestroyed', lambda e: contexts.pop(e['executionContextId'], None))
    try:
        session.send('Runtime.enable')
        root = session.send('Page.getFrameTree')['frameTree']['frame']['id']
        extension = urlsplit(q.store.url).hostname
        identify = ("typeof globalThis.RevKeyboard?.flush==='function' && "
                    "typeof globalThis.RevEditor?.command==='function' && globalThis.chrome?.runtime?.id===" + json.dumps(extension))

        def execution_context():
            for cid, context in list(contexts.items()):
                hints = context.get('auxData', {})
                if hints.get('frameId') != root or hints.get('isDefault') is not False:
                    continue
                reply = session.send('Runtime.evaluate', {'expression':identify, 'contextId':cid, 'returnByValue':True})
                if reply.get('result', {}).get('value') is True:
                    return cid

        owner = h.eventually(execution_context, 4)

        def await_settled():
            reply = session.send('Runtime.evaluate', {
                'expression':'globalThis.RevKeyboard.flush().then(()=>true)',
                'contextId':owner, 'awaitPromise':True, 'returnByValue':True})
            assert reply.get('result', {}).get('value') is True, reply.get('exceptionDetails')

        yield await_settled
    finally:
        session.detach()


def case(q):
    board = route.BOARD + '.excalidraw'
    ids = {route.SOURCE, route.WIRE, route.TARGET, route.SOLO}
    protected, _ = q.start_keyboard_fixture()
    q.prefs()
    q.open_seeded(route.BOARD, ids)
    q.p.wait_for_function('()=>window.__qaRouteOverlay?.ready()')
    row = q.report['lateCommittedAckEvidence'] = {}
    with keyboard_receipts(q) as settled:
        q.pick(route.SOURCE)
        assert q.p.evaluate('window.__qaRouteOverlay.arm()')
        try:
            q.key('Tab')

            def committed():
                held = q.p.evaluate('window.__qaRouteOverlay.status()')
                return held if (held['reply'] == {'ok':True,'committed':True} and q.selected(route.WIRE)) else None

            row['heldSuccessfulReply'] = h.eventually(committed, 4)
            focus_ring = q.p.locator('[data-exr-keyboard-focus]:visible')
            assert focus_ring.count() == 0
            duplicate = q.p.locator(
                '.selected-shape-actions .buttonList > button[aria-label="Duplicate"]:visible,'
                '.compact-action-item > button[aria-label="Duplicate"]:visible'
            ).first
            duplicate.click()  # actual native property inspector, not a scene API operation

            def native_duplicate():
                selected = q.state()['selected']
                if len(selected) != 1 or selected[0] in ids:
                    return None
                item = q.els().get(selected[0])
                return item['id'] if item and item['type']=='arrow' else None

            new_wire = h.eventually(native_duplicate, 3)
            row['newNativeSelection'] = new_wire
            before_style = q.els()
            assert route.WIRE in before_style
            row['releasedReply'] = q.p.evaluate('window.__qaRouteOverlay.release()')
            assert row['releasedReply']['pointer'] == [{'button':0,'control':'Duplicate'}],row
            settled()  # Wait for receiver to process the actual held reply.
            row['elapsedUntilIsolatedAckMs'] = q.p.evaluate('window.__qaRouteOverlay.status().elapsedMs')
            assert row['elapsedUntilIsolatedAckMs'] < 4000, 'Do not mistake the 5-second route expiry for reconciliation.'
            row['visibleRingsAfterReply'] = focus_ring.count()
            assert q.selected(new_wire) and q.els() == before_style
            # Restore canvas keyboard focus without a new click that would
            # erase the very stale ring/target being tested.
            q.p.locator('.excalidraw').first.focus()
            assert q.p.evaluate("document.activeElement?.matches('.excalidraw, canvas.interactive')")
            q.key('Alt+o')
            settled()
            after_style = q.els()
            changed = sorted(k for k in before_style if after_style[k].get('strokeColor') != before_style[k].get('strokeColor'))
            row['strokeTargets'] = changed
            assert row['visibleRingsAfterReply'] == 0 and changed == [new_wire], row
            h.eventually(lambda: any(e['id']==new_wire and e.get('strokeColor')==after_style[new_wire].get('strokeColor')
                                     for e in q.disk(board)['elements']), 12)
            saved = {e['id']:e for e in q.disk(board)['elements']}
            assert saved[route.WIRE].get('strokeColor') == before_style[route.WIRE].get('strokeColor')
            assert all(q.disk(p)==contents for p,contents in protected.items())
            q.shot('native-duplicate-receives-style')
        finally:
            q.p.evaluate('window.__qaRouteOverlay.discard()')
    return {'successfulReplyHeldAfterNativeCommit':True,'realInspectorDuplicate':True,
            'oldRingAbsent':True,'newNativeSelectionReceivedStyle':True,'savedOriginalWireUnchanged':True}


if __name__ == '__main__':
    disallowed = {'--hosted','--mac-native-boot','--baseline','--only','--cases'}
    if any(arg.split('=',1)[0] in disallowed for arg in sys.argv[1:]):
        raise SystemExit('This fixture runs only on the installed package and pinned synthetic host.')
    h.persistent_context = context_with_ack_gate
    h.seed = route.seed
    h.TESTS.clear()
    h.TESTS[CASE] = case
    h.__doc__ = __doc__
    raise SystemExit(h.main())
