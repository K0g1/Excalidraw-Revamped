#!/usr/bin/env python3
"""Observe real Chrome's handling of CGEvent-posted branch shortcuts on a hosted Mac.

Default: measure the published Command+Option+arrows. --probe-command-control
uses the existing Settings UI to assign Command+Control as an alternate to each
of the four branch commands only in the exact, checked, disposable profile.
CDP is for fixture setup/readback, not posting the measured Quartz keys.
Exit 0: all four commands verified; 1: an observed browser intercept or product
failure; 77: native input/foreground cannot be verified; 2: runner/setup error.
Read macos-hid.json for per-direction outcomes. No permission prompts or changes.
"""

import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
DIRECTIONS = ("left", "up", "down", "right")
CONTROL_ALTERNATES = {f"branchArrow.{d}": f"Mod+Ctrl+Arrow{d.title()}" for d in DIRECTIONS}
VIRTUAL_ARROW = {"left": 0x7B, "right": 0x7C, "down": 0x7D, "up": 0x7E}
fit_native_window = True
diagnose_native_boot = True
CHROME_EXECUTABLES = (
    "/Chromium.app/Contents/MacOS/Chromium",
    "/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "/Google Chrome.app/Contents/MacOS/Google Chrome",
)
INPUT_LIMITS = {"directionSet": list(DIRECTIONS), "requiredControl": "physical H position"}
STEPS_INCONCLUSIVE = {
    "REFUSED_RUNNER", "NO_GUI_SESSION", "HID_PERMISSION_DENIED", "FOREGROUND_REFUSED",
    "FOREGROUND_LOST_DURING_POST", "HID_CONTROL_UNOBSERVED",
    "CHORD_DELIVERY_UNOBSERVED", "EDITOR_TAB_NOT_FOCUSED", "BROWSER_CONTROL_UNOBSERVED",
}
STEPS_FAILED = {"RESERVED_BROWSER_SHORTCUT", "COMMAND_NOT_HANDLED", "CONTROL_WRONG_EFFECT"}
CONTROL_SCRIPT = """(() => {
  if (self !== top || location.origin !== 'https://excalidraw.com' || location.pathname !== '/') return;
  const accepted = new Set(['KeyH', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight']);
  const trace = [];
  let armed = false;
  window.__exrMacHIDFixture = {
    arm() { trace.length = 0; armed = true; },
    read() { return trace.slice(); },
    disarm() { armed = false; }
  };
  // Init script precedes the app's isolated-world idle handler. No listeners
  // for arbitrary keys, no content recording, no prevention or synthesis.
  addEventListener('keydown', e => {
    if (armed && accepted.has(e.code) && trace.length < 12)
      trace.push({code:e.code, trusted:e.isTrusted, meta:e.metaKey, alt:e.altKey,
                  shift:e.shiftKey, ctrl:e.ctrlKey, repeat:e.repeat});
  }, { capture:true, passive:true });
})();"""


class ProbeError(Exception):
    def __init__(self, status, reason):
        self.status = status
        super().__init__(reason)


def emit(payload):
    name = ("macos-browser-preflight.json" if PARAM.browser_preflight_only else
            "macos-command-control-alternate.json" if PARAM.probe_command_control else "macos-hid.json")
    path = PARAM.out / name
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    temp.replace(path)


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def runner_ok():
    return (
        sys.platform == "darwin" and os.getuid() != 0
        and os.environ.get("GITHUB_ACTIONS") == "true"
        and os.environ.get("RUNNER_OS") == "macOS"
        and os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted"
    )


def compile_probe(to):
    cmd = ["/usr/bin/xcrun", "--sdk", "macosx", "swiftc", "-O",
           "-module-cache-path", str(to.parent / "swift-cache"),
           str(HERE / "mac-key-probe.swift"), "-o", str(to)]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=75)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise ProbeError("PROBE_BUILD_FAILED", type(e).__name__) from e
    if r.returncode:
        raise ProbeError("PROBE_BUILD_FAILED", r.stderr.strip()[-900:] or "swiftc failed")
    return to


def probe(op, expect, *, proc=None):
    if proc is not None and proc.poll() is not None:
        raise ProbeError("LAUNCHER_FAILED", "The owned Chrome process exited.")
    cmd = [str(PROBE), op]
    if proc is not None:
        cmd.extend([str(proc.pid), str(PARAM.browser)])
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=5)
        x = json.loads(r.stdout)
        status = x["status"]
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired) as e:
        raise ProbeError("PROBE_LAUNCH_FAILED", "Swift helper did not return a status: " + type(e).__name__) from e
    if status != expect or r.returncode:
        raise ProbeError(status, x.get("detail", "Swift helper refused this operation."))
    if expect == "POSTED" and not (x.get("postedEvents") == 2 and x.get("tap") == "cghidEventTap"
                                   and x.get("exactExecutableAndPID") is True):
        raise ProbeError("PROBE_LAUNCH_FAILED", "Swift helper did not attest to two foreground-guarded HID events.")
    return x


def chrome_flags(profile, ext):
    # Keep both Mac CDP lanes on the same proven native Chrome boot path.
    return [
        "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0",
        "--user-data-dir=" + str(profile), "--enable-automation", "--no-first-run",
        "--no-default-browser-check", "--disable-background-networking", "--disable-component-update",
        "--disable-sync", "--disable-default-apps", "--use-mock-keychain",
        "--disable-search-engine-choice-screen", "--force-renderer-accessibility", "--site-per-process",
        "--disable-extensions-except=" + str(ext), "--load-extension=" + str(ext),
        "--window-size=1000,660", "about:blank",
    ]


def wait_for_debugging(profile, proc):
    path = profile / "DevToolsActivePort"
    until = time.monotonic() + 25
    while time.monotonic() < until:
        if proc.poll() is not None:
            raise ProbeError("LAUNCHER_FAILED", f"Chrome exited ({proc.returncode}) before its local debugging endpoint was ready.")
        if path.is_file():
            lines = path.read_text().splitlines()
            if (len(lines) == 2 and lines[0].isdigit() and 1 <= int(lines[0]) <= 65535
                    and re.fullmatch(r"/devtools/browser/[0-9a-fA-F-]{36}", lines[1])):
                return "ws://127.0.0.1:" + lines[0] + lines[1]
        time.sleep(.1)
    raise ProbeError("LAUNCHER_FAILED", "Chrome did not publish its local debugging endpoint.")


def prove_process(browser, proc, profile, ext):
    cdp = browser.new_browser_cdp_session()
    try:
        processes = cdp.send("SystemInfo.getProcessInfo")["processInfo"]
        owner = [row["id"] for row in processes if row["type"] == "browser"]
        argv = cdp.send("Browser.getBrowserCommandLine")["arguments"]
        if (
            owner != [proc.pid] or "--user-data-dir=" + str(profile) not in argv
            or "--load-extension=" + str(ext) not in argv
            or any(arg.startswith("--headless") for arg in argv)
        ):
            raise ProbeError("LAUNCHER_FAILED", "CDP did not describe the exact owned, headed, disposable Chrome process.")
        return cdp.send("Browser.getVersion")["product"]
    finally:
        cdp.detach()


ANCHOR = "hid-fixture-anchor"


def seed(store):
    # Seed the exact compact one-shape board in OPFS before the installed
    # editor opens. Do not replace a resumed native board over a live scene.
    scene = G.scene([G.shape(1, ANCHOR, 235, 162, "rectangle", 132, 75)])
    store.evaluate("""async ([path,data])=>{
      const db=await RevWorkspaceCore.Database.open();
      try{const m=await RevWorkspaceCore.Manager.open(db),old=await m.read(path);await m.save(path,data,old.revision);}
      finally{db.db.close();}
    }""", [G.w.BOARD,scene])
    # Only non-keyboard rendering preferences. All accelerator assignments
    # and movement modifiers are the release defaults.
    store.evaluate("""() => chrome.storage.local.set({
      'exr.keyboard.v1': {overrides:{},secondaryOverrides:{},settings:{animations:false,lensEnabled:false}}
    })""")


def layout(direction, anchor, child):
    ax, ay = anchor["x"] + anchor["width"]/2, anchor["y"] + anchor["height"]/2
    bx, by = child["x"] + child["width"]/2, child["y"] + child["height"]/2
    dx, dy = bx-ax, by-ay
    return ({"left": -dx, "right": dx, "up": -dy, "down": dy}[direction] > 40
            and abs(dy if direction in ("left", "right") else dx) < 2)


def result_for(direction, row, *, command_control=False):
    trace = row["rendererKeyDown"]
    code = "Arrow" + direction.title()
    delivered = any(
        e == {"code": code, "trusted": True, "meta": True, "alt": not command_control,
              "shift": False, "ctrl": command_control, "repeat": False} for e in trace
    )
    if row["ownsChromeAfter"] is not True:
        return "FOREGROUND_LOST_DURING_POST"
    if row["activeTargetAfter"] == "sentinel":
        # chrome.tabs.query(active) is the browser's own selection witness.
        # DOM visibility can report both tabs visible under CDP. No direction
        # event at all plus a real adjacent-tab switch and unchanged drawing
        # is an accelerator interception, not an editor failure.
        if not row["boardChanged"] and not any(e.get("trusted") and e.get("code")==code for e in trace):
            return "RESERVED_BROWSER_SHORTCUT"
        return "COMMAND_NOT_HANDLED"
    if delivered and row["activeTargetAfter"] == "editor" and row["correctBranch"]:
        return "PASS"
    if delivered or row["boardChanged"]:
        return "COMMAND_NOT_HANDLED"
    return "CHORD_DELIVERY_UNOBSERVED"


def install_control_alternates(q, sentinel):
    from live import eventually
    # Assign real user-editable Alternate slots through the installed Settings
    # UI. The checked package, published primary assignments and stored default
    # seed are left intact. Physical chord evaluation starts after this closes.
    q.store = sentinel
    before = q.read_stored(G.PROFILE)
    if before.get("overrides") or before.get("secondaryOverrides"):
        raise ProbeError("FIXTURE_FAILED", "Alternate lane must begin with the unmodified shipped keyboard profile.")
    q.settings()
    q.ui("Keyboard shortcuts")
    q.ui("Find a command", "searchbox")
    q.p.keyboard.insert_text("and select its arrow")
    expected_primary = {"left":"←", "right":"→", "up":"↑", "down":"↓"}
    effective = {}
    for direction in DIRECTIONS:
        command = f"branchArrow.{direction}"
        label = f"Add a connected shape {direction} and select its arrow"
        q.ui("Remap alternate " + label)
        q.ui("Type a shortcut", "textbox")
        q.p.keyboard.insert_text(CONTROL_ALTERNATES[command])
        q.ui("Assign")
        eventually(lambda: (q.read_stored(G.PROFILE) or {}).get("secondaryOverrides", {}).get(command) == CONTROL_ALTERNATES[command], 5)
        primary = G.node_value(q, "Remap " + label, "button", "return this.textContent.trim()")
        alternate = G.node_value(q, "Remap alternate " + label, "button", "return this.textContent.trim()")
        if not all(token in primary for token in ("⌘", "⌥", expected_primary[direction])) or not all(
            token in alternate for token in ("⌘", "Ctrl", expected_primary[direction])
        ):
            raise ProbeError("FIXTURE_FAILED", f"Settings did not visibly retain both {direction} bindings.")
        effective[command] = {"primaryDisplayed": primary, "alternateDisplayed": alternate}
    stored = q.read_stored(G.PROFILE)
    if stored.get("overrides") != {} or stored.get("secondaryOverrides") != CONTROL_ALTERNATES:
        raise ProbeError("FIXTURE_FAILED", "The four test alternates displaced a shipped primary or changed another binding.")
    q.shot("command-control-alternates-settings")
    q.ui("Done")
    q.paint()
    return {"viaInstalledSettingsTypedAlternate": True, "shippedPrimaryBindingsUnchanged": True,
            "durableAlternateOverrides": stored["secondaryOverrides"], "effectiveRows": effective}

def run(page, ax, disk, out, report, passed, reference, navigation_idle):
    from live import eventually
    from installed_worker import IDENTITY
    global CURRENT
    mode = page.evaluate("navigator.platform")
    if "Mac" not in mode or not reference.startswith("chrome-extension://"):
        raise ProbeError("FIXTURE_FAILED", "Need native Mac platform and an installed extension.")
    report["navigatorPlatform"] = mode
    store = next(p for p in page.context.pages if p.url.startswith(reference + "workspace-picker.html"))
    owner = reference.removeprefix("chrome-extension://").removesuffix("/")
    expected_runtime = [owner,report["installedVersion"],3,"workspace-worker.js"]
    sentinel_url = reference+"workspace-picker.html#companion"

    def open_exact_sentinel(tab):
        tab.goto(sentinel_url,wait_until="domcontentloaded")
        if tab.url!=sentinel_url or tab.evaluate(IDENTITY)!=expected_runtime:
            raise ProbeError("FIXTURE_FAILED","The adjacent browser sentinel was not the exact installed extension page.")

    q = G.Session(page, ax, disk, out, report, store)
    anchor_id = ANCHOR
    report["fixtureSteps"] = []
    # v07's disk() is backed by the live companion page. Read it while that
    # page is still open, before enforcing the two-tab browser input barrier.
    persisted={e['id'] for e in disk()['elements'] if not e.get('isDeleted')}
    if persisted!={anchor_id}:
        raise ProbeError("FIXTURE_FAILED", "The deliberately persisted HID anchor is missing or mixed with other shapes.")
    report["savedFixture"]={"verifiedBeforeClosingCompanion":True,"elementCount":len(persisted)}
    context = page.context
    sentinel = next((p for p in context.pages if p.url == "about:blank"), None)
    if sentinel is None:
        raise ProbeError("FIXTURE_FAILED", "Chrome did not open the expected first disposable tab.")
    open_exact_sentinel(sentinel)
    for p in list(context.pages):
        if p is not page and p is not sentinel:
            p.close()
    report["tabObservation"]="Read-only Chrome tabs.query from the verified installed companion tab"
    page.bring_to_front()
    report["activation"] = probe("browser-activate" if PARAM.browser_preflight_only else "activate", "FOREGROUND_VERIFIED", proc=PROC)

    def tabs():
        if sentinel.is_closed() or sentinel.url != sentinel_url:
            raise ProbeError("FIXTURE_FAILED","The verified adjacent sentinel disappeared.")
        rows = sentinel.evaluate("""async () => (await chrome.tabs.query({windowType:'normal'}))
          .map(({id,index,windowId,active})=>({id,index,windowId,active}))
          .sort((a,b)=>a.index-b.index)""")
        if len(rows) != 2 or len({r["windowId"] for r in rows}) != 1 or sum(r["active"] for r in rows) != 1:
            raise ProbeError("FIXTURE_FAILED", "The disposable browser did not have exactly two tabs in one window.")
        return rows

    def active_id():
        return next(r["id"] for r in tabs() if r["active"])

    def visible(p):
        return p.evaluate("document.visibilityState === 'visible'")

    def focus_state():
        return page.evaluate("""()=>{
          const active=document.activeElement;
          return {visible:!document.hidden,focused:document.hasFocus(),
            tag:active?.tagName??null,tool:active?.closest('[data-testid]')?.getAttribute('data-testid')??null,
            nativeCanvas:!!active?.matches('.excalidraw,canvas.excalidraw__canvas.interactive')};
        }""")

    def canvas_focus():
        f=focus_state()
        return f["visible"] and f["focused"] and f["nativeCanvas"]

    def choose_sentinel():
        sentinel.bring_to_front()
        try:eventually(lambda: sentinel.evaluate("!document.hidden && document.hasFocus()"), 6)
        except AssertionError as e:
            raise ProbeError("EDITOR_TAB_NOT_FOCUSED", "The owned Chrome sentinel could not receive real tab focus.") from e
        return active_id()

    sentinel_id=choose_sentinel()

    def identify_adjacent(expected_position):
        before=tabs()
        row=next(r for r in before if r["active"])
        other=next(r for r in before if not r["active"])
        if row["index"]!=expected_position or row["id"]==sentinel_id or other["id"]!=sentinel_id or not canvas_focus():
            raise ProbeError("FIXTURE_FAILED", "The intended editor tab and the adjacent browser sentinel were not both verified.")
        return row["id"],sentinel_id

    def setup_anchor(i):
        step={"iteration":i,"stage":"activate-exact-browser-tab"}
        report["fixtureSteps"].append(step)
        page.bring_to_front()
        try:
            eventually(lambda:page.evaluate("!document.hidden && document.hasFocus()") and active_id()!=sentinel_id,6)
        except AssertionError as e:
            raise ProbeError("EDITOR_TAB_NOT_FOCUSED", "The real editor tab did not become active in the owned Chrome window.") from e
        step["stage"]="verify-saved-fixture"
        if i==0:
            eventually(lambda:set(q.els())=={anchor_id},8)
        elif anchor_id not in q.els():
            raise ProbeError("FIXTURE_FAILED", "The saved directional anchor disappeared between native inputs.")
        # H deliberately enters the Hand tool. Return with a real pointer hit
        # in the native toolbar, never by posting a synthetic test chord.
        if q.state()["tool"]!="selection":
            page.locator('.excalidraw .App-toolbar .ToolIcon[data-testid="toolbar-selection"]').first.click(timeout=4500)
            eventually(lambda:q.state()["tool"]=="selection",4)
        # A previous valid branch may have adjusted the camera. Restore only
        # the default fixture view, leaving the actual scene and history intact.
        page.evaluate("()=>"+G.N+".updateScene({appState:{scrollX:0,scrollY:0,zoom:{value:1}},captureUpdate:'NEVER'})")
        q.paint();step["stage"]="native-pointer-selection"
        e=q.els()[anchor_id];x,y=q.xy(e["x"]+e["width"]*.38,e["y"]+e["height"]*.43)
        hit=page.evaluate("""([x,y])=>{
          const e=document.elementFromPoint(x,y);
          return {viewport:[innerWidth,innerHeight],hit:!!e?.closest('.excalidraw__canvas.interactive')};
        }""",[x,y]);step.update(hit=hit,anchorViewportPoint=[x,y])
        if not hit["hit"]:
            raise ProbeError("FIXTURE_FAILED", "The compact synthetic anchor did not land on the visible native canvas.")
        q.pick(anchor_id)
        step["afterTrustedCanvasClick"]=focus_state()
        # On macOS the toolbar pointer recovery can retain focus on Selection
        # even after a real canvas click that correctly selects the shape.
        # That BUTTON is intentionally excluded by the production key guard.
        # Establish canvas focus explicitly only in pre-input fixture setup.
        if not canvas_focus():
            page.locator('.excalidraw').first.focus(timeout=3500)
        try:
            eventually(canvas_focus, 5)
        except AssertionError as e:
            raise ProbeError("EDITOR_TAB_NOT_FOCUSED", "The actual fixture canvas could not receive focus.") from e
        q.paint();step["armedFocus"]=focus_state()
        if not canvas_focus() or not q.selected(anchor_id):
            raise ProbeError("EDITOR_TAB_NOT_FOCUSED", "Real native focus and the pointer-selected anchor did not persist through paint.")
        step["stage"]="ready-for-hid"
        return q.els()

    def arm():
        if not canvas_focus():
            raise ProbeError("EDITOR_TAB_NOT_FOCUSED", "The fixture canvas lost focus before posting.")
        page.evaluate("window.__exrMacHIDFixture.arm()")

    def read_trace():
        return page.evaluate("window.__exrMacHIDFixture.read()")

    def disarm():
        page.evaluate("window.__exrMacHIDFixture.disarm()")

    CURRENT = "positive-control"
    baseline = setup_anchor(0)
    editor_id, _ = identify_adjacent(1)
    arm()
    if PARAM.browser_preflight_only:
        page.keyboard.press("h")
        h={"source":"Playwright/CDP headed Chrome", "quartzPosting":False}
    else:
        h=probe("control", "POSTED", proc=PROC)
    try:
        eventually(lambda: any(e["code"] == "KeyH" and e["trusted"] for e in read_trace())
                   and q.state()["tool"] == "hand", 4)
    except AssertionError:
        pass
    report["positiveControl"] = control = {
        "backend": h, "rendererKeyDown": read_trace(),
        "toolAfter": q.state()["tool"], "sameBoard": q.els() == baseline,
        "sameTab": active_id() == editor_id,
        "foreground": probe("browser-front" if PARAM.browser_preflight_only else "front", "FOREGROUND_VERIFIED", proc=PROC),
    }
    disarm()
    if not any(e == {"code": "KeyH", "trusted": True, "meta": False, "alt": False,
                     "shift": False, "ctrl": False, "repeat": False} for e in control["rendererKeyDown"]):
        control["status"] = "BROWSER_CONTROL_UNOBSERVED" if PARAM.browser_preflight_only else "HID_CONTROL_UNOBSERVED"
        source="Playwright/CDP" if PARAM.browser_preflight_only else "Quartz"
        raise ProbeError(control["status"], f"No unmodified, trusted H arrived via {source}. The tested chords were not posted.")
    control["status"] = "PASS" if control["sameTab"] and control["sameBoard"] and control["toolAfter"] == "hand" else "CONTROL_WRONG_EFFECT"
    if control["status"] != "PASS":
        raise ProbeError(control["status"], "Trusted H did not select the Hand tool while leaving the board and active tab unchanged.")
    emit(report)

    if PARAM.browser_preflight_only:
        # Browser-observed keyboard controls on the *same actual GUI window*
        # used in the Quartz lane. These cannot attest OS accelerator priority.
        CURRENT="browser-shortcut-control"
        before=setup_anchor(1);arm();q.key("Mod+Enter")
        try:
            eventually(lambda:len(q.els())==len(before)+1,5)
        finally:
            ar=read_trace()
            report["browserNewNodeObservation"]={"trustedRendererKeys":ar,"afterFocus":focus_state(),
                "newNodeCount":len(set(q.els())-set(before))}
            disarm()
        added=set(q.els())-set(before)
        assert len(added)==1 and any(r["code"]=="Enter" and r["meta"] and r["trusted"] and not r["alt"] for r in ar)
        report["cases"]["browser-new-node"]={"status":"PASS","trustedRendererKeys":ar,"newNodeCount":len(added)}
        CURRENT="browser-resize-control"
        reset=setup_anchor(2);width=reset[anchor_id]["width"]
        arm();q.key("Alt+e");eventually(lambda:abs(q.els()[anchor_id]["width"]-1.25*width)<.1,5)
        enlarged=q.els()[anchor_id]["width"]
        q.key("Alt+c");eventually(lambda:abs(q.els()[anchor_id]["width"]-width)<.1,5)
        trace=read_trace();disarm()
        assert all(any(r["code"]==code and r["alt"] and r["trusted"] and not r["meta"] for r in trace) for code in ["KeyE","KeyC"])
        assert active_id()==editor_id,"The actual owned Chrome tab changed during the browser-only control."
        probe("browser-front","FOREGROUND_VERIFIED",proc=PROC)
        report["cases"]["browser-proportional-resize"]={"status":"PASS","trustedRendererKeys":trace,"widths":[width,enlarged,q.els()[anchor_id]["width"]]}
        page.screenshot(path=str(out/"browser-preflight-native-canvas.png"),animations="disabled")
        passed("Trusted browser controls H, Command+Enter and Option+E/C changed the expected native tools and drawing on the real unmagnified Mac viewport. No Quartz keystrokes in this preflight.")
        return

    if PARAM.probe_command_control:
        CURRENT = "configure-test-alternates"
        report["testOnlyAlternates"] = install_control_alternates(q, sentinel)
        emit(report)

    for i, direction in enumerate(DIRECTIONS, 1):
        CURRENT = direction
        if direction == "right":
            # Place the sibling to the right without relying on tab wrapping.
            old = sentinel
            sentinel = context.new_page()
            open_exact_sentinel(sentinel)
            old.close()
            sentinel_id=choose_sentinel()
        before = setup_anchor(i)
        editor_id, sentinel_id = identify_adjacent(0 if direction == "right" else 1)
        row = report["cases"][direction] = {
            "tabOrder": ["editor", "sentinel"] if direction == "right" else ["sentinel", "editor"],
            "activeTargetBefore": "editor", "authoritativeTabsBefore": tabs(),
        }
        arm()
        operation = "command-control-" + direction if PARAM.probe_command_control else direction
        expected_mods = ["Command", "Control" if PARAM.probe_command_control else "Option"]
        row["backend"] = posting = probe(operation, "POSTED", proc=PROC)
        if posting.get("modifiers") != expected_mods or posting.get("virtualKey") != VIRTUAL_ARROW[direction]:
            raise ProbeError("PROBE_LAUNCH_FAILED", "Quartz did not attest the one allowlisted chord selected for this arm.")
        until = time.monotonic() + 4.2
        while time.monotonic() < until:
            if active_id() != editor_id or set(q.els()) != set(before):
                break
            page.wait_for_timeout(65)
        # Let the native model, selected IDs and tab visibility settle once.
        # No focus changes or browser commands occur between posting and reading.
        page.wait_for_timeout(125)
        observed_tabs = tabs()
        latest = next(r["id"] for r in observed_tabs if r["active"])
        after = q.els()
        selection = q.state()["selected"]
        trace = read_trace()
        disarm()
        try:
            foreground = probe("front", "FOREGROUND_VERIFIED", proc=PROC)
        except ProbeError as e:
            row.update(status=e.status, reason=str(e), rendererKeyDown=trace, ownsChromeAfter=False)
            raise
        added = {i: e for i, e in after.items() if i not in before}
        links = [e for e in added.values() if e["type"] == "arrow"]
        link = links[0] if len(links)==1 else {}
        child = added.get((link.get("endBinding") or {}).get("elementId"))
        def reciprocal(node):
            return sum(r.get("type")=="arrow" and r.get("id")==link.get("id") for r in (node.get("boundElements") or []))==1
        bound = (
            bool(link) and child is not None and anchor_id in after
            and (link.get("startBinding") or {}).get("elementId") == anchor_id
            and (link.get("endBinding") or {}).get("elementId") == child["id"]
            and reciprocal(after[anchor_id]) and reciprocal(child)
            and link.get("endArrowhead")=="arrow"
        )
        correct = (
            len(added)==2 and bound and child["type"]=="rectangle"
            and (link.get("customData") or {}).get("revampedCreatedEdgeV1", {}).get("child")==child["id"]
            and selection==[link["id"]] and layout(direction, before[anchor_id], child)
            and all(k in after and after[k]==e for k,e in before.items() if k!=anchor_id)
        )
        row.update({
            "rendererKeyDown": trace, "ownsChromeAfter": foreground["exactExecutableAndPID"],
            "authoritativeTabsAfter": observed_tabs,
            "activeTargetAfter": "editor" if latest == editor_id else "sentinel" if latest == sentinel_id else "unknown",
            "editorVisible": visible(page), "sentinelVisible": visible(sentinel),
            "boardChanged": after != before, "newElementTypes": sorted(x["type"] for x in added.values()),
            "selectedNewArrow": len(links) == 1 and selection == [links[0]["id"]],
            "correctBranch": correct, "reciprocalNativeArrowBindings": bound,
        })
        row["status"] = result_for(direction, row, command_control=PARAM.probe_command_control)
        print(direction, row["status"], flush=True)
        emit(report)
        if row["status"] == "PASS":
            suffix = "command-control-" if PARAM.probe_command_control else ""
            page.screenshot(path=str(out / ("hid-" + suffix + direction + ".png")), animations="disabled")
    CURRENT = "finish"
    passed("Installed fixture remained in two disposable Chrome tabs with no external fixture requests; per-direction HID results are reported separately")


def summary(report):
    states = {row["status"] for row in report["cases"].values() if "status" in row}
    if "RESERVED_BROWSER_SHORTCUT" in states:
        return "RESERVED_BROWSER_SHORTCUT", 1
    if states & STEPS_FAILED:
        return "COMMAND_NOT_HANDLED", 1
    if set(report["cases"]) == set(DIRECTIONS) and states == {"PASS"} and report.get("positiveControl", {}).get("status") == "PASS":
        return "PASS", 0
    if states & STEPS_INCONCLUSIVE:
        return "CHORD_DELIVERY_UNOBSERVED", 77
    return "FIXTURE_FAILED", 2


def main():
    global PARAM, PROBE, PROC, G, CURRENT
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--zip", type=Path, required=True)
    p.add_argument("--digest", required=True)
    p.add_argument("--version", default="0.8.1")
    p.add_argument("--browser", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    modes = p.add_mutually_exclusive_group()
    modes.add_argument("--browser-preflight-only", action="store_true",
                       help="Actual headed Mac viewport and trusted Playwright/CDP controls only; no Quartz.")
    modes.add_argument("--probe-command-control", action="store_true",
                       help="Evaluate four Settings-assigned Command+Control alternates in the disposable test profile only.")
    PARAM = p.parse_args()
    if not runner_ok():
        print("REFUSED_RUNNER: test is restricted to official non-root GitHub-hosted macOS runners; no browser or helper was started.", flush=True)
        return 77
    if not __debug__:
        p.error("assertions must be enabled")
    PARAM.out = PARAM.out.resolve()
    PARAM.out.mkdir(parents=True, exist_ok=True)
    report = {
        "status": "NOT_RUN", "version": PARAM.version, "sha256": PARAM.digest,
        "macOS": platform.mac_ver()[0], "arch": platform.machine(), "headed": True,
        "input": "Quartz CGEvent at cghidEventTap, not manual hardware and not CDP keyboard events",
        "contract": INPUT_LIMITS, "cases": {}, "passed": [],
        "chordLane": "candidate-command-control-alternate" if PARAM.probe_command_control else
                    "browser-preflight" if PARAM.browser_preflight_only else "published-command-option",
        "manualFollowup": "With the exact candidate in a new Chrome test profile, open two tabs, select one shape, and press each Command+Option+arrow. Record whether a bound arrow was created and selected, the active browser tab changed, or no input was observed. Do not change runner Accessibility settings.",
    }
    if PARAM.probe_command_control:
        report["manualFollowup"] = ("Candidate test only; no shortcut default should change without user approval. "
            "Positive H and each directional key use Quartz in a disposable, exact checked browser. "
            "The available alternate is assigned through Settings; existing Command+Option remains unchanged.")
    if PARAM.browser_preflight_only:
        report["input"]="Playwright/CDP on real headed native-sized Chrome; no Quartz posting or hardware assertion"
        report["contract"]={"controls":["H","Meta+Enter","Alt+E","Alt+C"],"OSAccelClaim":False}
        report.pop("manualFollowup")
    CURRENT = "artifact"
    emit(report)
    try:
        if (not PARAM.zip.is_file() or not re.fullmatch(r"[0-9a-f]{64}", PARAM.digest)
                or hashlib.sha256(PARAM.zip.read_bytes()).hexdigest() != PARAM.digest):
            raise ProbeError("ARTIFACT_MISMATCH", "The candidate ZIP digest did not match the supplied build digest.")
        runner_temp = Path(os.environ.get("RUNNER_TEMP", ""))
        if not runner_temp.is_absolute() or not runner_temp.is_dir():
            raise ProbeError("RUNNER_SETUP_FAILED", "The official runner did not provide a valid temporary directory.")
        if not PARAM.browser.is_file() or not os.access(PARAM.browser, os.X_OK):
            raise ProbeError("LAUNCHER_FAILED", "The specified Chrome executable is unavailable.")
        PARAM.browser = PARAM.browser.resolve(strict=True)
        if not str(PARAM.browser).endswith(CHROME_EXECUTABLES):
            raise ProbeError("LAUNCHER_FAILED", "Use a full Chrome or Chromium macOS app executable, not a wrapper or headless shell.")
        with tempfile.TemporaryDirectory(prefix="exr-macos-hid-", dir=runner_temp) as d:
            root = Path(d)
            CURRENT = "preflight"
            PROBE = compile_probe(root / "mac-key-probe")
            report["preflight"] = probe("browser-preflight" if PARAM.browser_preflight_only else "preflight", "READY")
            emit(report)
            G = load_module("hid_gestures", HERE / "v081-gestures.py")
            ext = root / "extension"
            CURRENT = "package"
            manifest = G.w.native.unpack(PARAM.zip, ext, PARAM.version)
            profile = root / "chrome-profile"
            profile.mkdir()
            flags = chrome_flags(profile, ext)
            CURRENT = "launch"
            from playwright.sync_api import sync_playwright
            with (root / "chrome-startup.log").open("wb") as log:
                try:
                    PROC = subprocess.Popen([str(PARAM.browser), *flags], stdout=log, stderr=log,
                                            stdin=subprocess.DEVNULL)
                except OSError as e:
                    raise ProbeError("LAUNCHER_FAILED", type(e).__name__) from e
                try:
                    endpoint = wait_for_debugging(profile, PROC)
                    with sync_playwright() as pw:
                        try:
                            browser = pw.chromium.connect_over_cdp(endpoint, timeout=18_000)
                        except Exception as e:
                            raise ProbeError("LAUNCHER_FAILED", "Couldn't attach to the owned local Chrome endpoint: " + type(e).__name__) from e
                        try:
                            report["chromeProduct"] = prove_process(browser, PROC, profile, ext)
                            if len(browser.contexts) != 1:
                                raise ProbeError("LAUNCHER_FAILED", "Expected only the disposable browser context.")
                            context = browser.contexts[0]
                            CURRENT = "installed-worker"
                            from installed_worker import verify_launch_profile, warm_owned_posix_worker
                            if not context.pages:context.new_page()
                            report["installIsolation"]=verify_launch_profile(context,profile,ext)
                            ref=warm_owned_posix_worker(context,ext,manifest,report)
                            CURRENT = "fixture"
                            start = context.pages[0] if context.pages else context.new_page()
                            start.goto("about:blank")
                            for extra in context.pages[1:]:
                                if extra is not start:
                                    extra.close()
                            control_log=CONTROL_SCRIPT.replace("['KeyH',", "['KeyH', 'Enter', 'KeyE', 'KeyC',") if PARAM.browser_preflight_only else CONTROL_SCRIPT
                            context.add_init_script(script=control_log)
                            G.w.exercise(context, ext, manifest, report, PARAM.out, True, sys.modules[__name__],
                                         verified_installed_ref=ref)
                        finally:
                            browser.close()
                finally:
                    if PROC.poll() is None:
                        PROC.terminate()
                        try:
                            PROC.wait(timeout=8)
                        except subprocess.TimeoutExpired:
                            PROC.kill()
                            PROC.wait(timeout=8)
        if PARAM.browser_preflight_only:
            required={"browser-new-node","browser-proportional-resize"}
            ok=set(report["cases"])==required and all(x["status"]=="PASS" for x in report["cases"].values()) and report.get("positiveControl",{}).get("status")=="PASS"
            report["status"], rc=("BROWSER_PREFLIGHT_PASS",0) if ok else ("FIXTURE_FAILED",2)
        else:
            report["status"], rc = summary(report)
    except ProbeError as e:
        report["status"], report["reason"], report["stage"] = e.status, str(e), CURRENT
        if CURRENT in DIRECTIONS:
            report["cases"].setdefault(CURRENT, {}).update(status=e.status, reason=str(e))
        rc = 77 if e.status in STEPS_INCONCLUSIVE else 1 if e.status in STEPS_FAILED else 2
    except Exception as e:
        report["status"] = "LAUNCHER_FAILED" if CURRENT == "launch" else "FIXTURE_FAILED"
        report["stage"] = CURRENT
        report["reason"] = (type(e).__name__ + ": " + str(e).split("Call log:")[0])[:650]
        rc = 2
    emit(report)
    print(report["status"], report.get("reason", ""), flush=True)
    return rc


if __name__ == "__main__":
    sys.exit(main())
