#!/usr/bin/env python3
"""Verify four physical-path Command+Control branch keys on GitHub-hosted macOS.

By default the exact new ZIP is installed fresh with no shortcut settings writes.
--upgrade-from-080 verifies an actual same-ID Chrome Developer Reload from the
published v0.8.0 with user-entered custom bindings. The separate historical
--reference-command-option requires the archived R8 ZIP and verifies Chrome's
reserved horizontal keys. --probe-command-control is a diagnostic Settings-only
alternate on older packages, not proof of release defaults. Measured arrow keys
and H are posted by fixed Quartz operations; no global permissions are requested.
"""

import argparse
import errno
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
DIRECTIONS = ("left", "up", "down", "right")
CONTROL_ALTERNATES = {f"branchArrow.{d}": f"Mod+Ctrl+Arrow{d.title()}" for d in DIRECTIONS}
OLD080_SHA = "74db9cc42b1ead6b0116d5e82b8dad9c47863cafde8e65fc8670282e1dead4f5"
REFERENCE_R8_SHA = "430cbcfa240815a42ba4f53e5e384b00c115df6b4ff5af7f0a2e45e6a3c0580b"
LEGACY_W_VIRTUAL_KEY = 0x0D
OLD_CUSTOM = {
    "focus.first": ("Focus the first visible element", "Alt+Shift+U"),
    "create.right": ("Add a shape right", "Alt+Shift+W"),
}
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
            "macos-command-control-alternate.json" if PARAM.probe_command_control else
            "macos-published-option-reference.json" if PARAM.reference_command_option else
            "macos-command-control-upgrade.json" if PARAM.upgrade_from_080 else "macos-hid.json")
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
    # Do not seed a keyboard preference, even an empty override map. Fresh
    # release input must exercise the shipped defaults with untouched settings.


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
    if (before or {}).get("overrides") or (before or {}).get("secondaryOverrides"):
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

def exact_keycap(displayed, *accepted):
    # Known presentation variants only. Matching substrings could accept an
    # extra modifier, the wrong physical letter, or an unrelated visible label.
    return isinstance(displayed,str) and tuple(displayed.split()) in accepted


def migrate_old_profile(q, reference, disk, report, navigation_idle):
    from live import eventually
    from installed_worker import IDENTITY, warm_owned_posix_worker, verify_launch_profile
    p=q.p;context=p.context;owner=reference.removeprefix("chrome-extension://").removesuffix("/")
    old_version="0.8.0";old=[owner,old_version,3,"workspace-worker.js"]
    if q.store.evaluate(IDENTITY)!=old or report["installedVersion"]!=old_version:
        raise ProbeError("FIXTURE_FAILED","The released v0.8.0 runtime is not active before the actual upgrade.")
    legacy=report["sameProfileUpgrade"]={"from":old_version,"oldZipSha256":OLD080_SHA,"originalExtensionId":owner}
    old_scene=disk()
    expected={ident:raw for ident,(_,raw) in OLD_CUSTOM.items()}
    # v0.8.0 has its own, single-slot Settings dialog. Make each real
    # user-configurable change there, not by seeding a future profile format.
    q.ui("Settings");q.ui("Customize shortcuts")
    for ident,(label,raw) in OLD_CUSTOM.items():
        q.ui("Find a command","searchbox");q.key("Mod+a");p.keyboard.insert_text(label)
        q.ui("Remap "+label);q.ui("Type a shortcut","textbox");q.key("Mod+a");p.keyboard.insert_text(raw);q.ui("Assign")
        eventually(lambda:(q.read_stored(G.PROFILE) or {}).get("overrides",{}).get(ident)==raw,6)
    q.shot("old-080-custom-shortcuts")
    q.ui("Done");q.paint()
    old_profile=q.read_stored(G.PROFILE)
    if old_profile.get("overrides")!=expected or "secondaryOverrides" in old_profile:
        raise ProbeError("FIXTURE_FAILED","The pre-upgrade persisted profile is not the expected old explicit key format.")
    legacy.update(authoredInOldRealSettings=True,legacyOverrides=expected)
    # Chrome can close extension pages at unload. Open a fresh *page on the
    # same extension origin* after Reload, not a fresh browser or profile.
    q.store.close()
    manager=context.new_page()
    try:
        # Only local Chrome's built-in management UI. A precise per-page
        # handler keeps these internal resources out of the board fixture.
        manager.route(re.compile(r"^chrome://(?:extensions|resources|theme)/"),lambda r:r.continue_())
        manager.goto("chrome://extensions/",wait_until="domcontentloaded",timeout=16000)
        manager.bring_to_front()
        dev=manager.locator("#devMode");dev.wait_for(state="visible",timeout=12000)
        if not (dev.get_attribute("aria-pressed")=="true" or dev.get_attribute("aria-checked")=="true" or dev.evaluate("e=>!!e.checked")):
            dev.click()
        card=manager.locator("extensions-item#"+owner)
        version=card.locator("#version");version.wait_for(state="visible",timeout=12000)
        button=card.locator("#dev-reload-button");button.wait_for(state="visible",timeout=10000)
        if version.inner_text().strip()!=old_version or card.get_attribute("id")!=owner or card.locator("#name").inner_text().strip()!="Excalidraw Revamped":
            raise ProbeError("FIXTURE_FAILED","Chrome Developer Reload did not identify the exact old installed card.")
        ext=EXTENSION;staged=ext.parent/"candidate"
        if (ext.name!="extension" or staged.parent!=ext.parent or ext.parent!=OWNED_ROOT or
            not ext.is_dir() or ext.is_symlink() or not staged.is_dir() or staged.is_symlink()):
            raise ProbeError("FIXTURE_FAILED","Refused to replace anything outside the two owned temporary code directories.")
        ext.rename(ext.parent/"legacy");staged.rename(ext)
        button.click()
        eventually(lambda:version.inner_text(timeout=1200).strip()==PARAM.version and card.get_attribute("id")==owner,18)
        legacy.update(managementCardVersionAfter=PARAM.version,sameCardId=True,mechanism="Chrome Developer Reload")
    finally:
        manager.close()
    report["oldInstalledWorkerStartup"]=report["installedWorkerStartup"]
    if warm_owned_posix_worker(context,EXTENSION,NEW_MANIFEST,report)!=reference:
        raise ProbeError("FIXTURE_FAILED","The verified new worker did not keep the exact installed extension origin.")
    verify_launch_profile(context,PROFILE,EXTENSION)
    prove_process(context.browser,PROC,PROFILE,EXTENSION)
    q.store=context.new_page()
    q.store.goto(reference+"workspace-picker.html#companion",wait_until="domcontentloaded",timeout=15000)
    def reopened_disk(path=G.w.BOARD):
        return q.store.evaluate("""async path=>{
          const db=await RevWorkspaceCore.Database.open();
          try{return (await (await RevWorkspaceCore.Manager.open(db)).read(path)).scene;}
          finally{db.db.close();}
        }""",path)
    q.disk=reopened_disk
    if q.store.evaluate(IDENTITY)!=[owner,PARAM.version,3,"workspace-worker.js"] or q.disk()!=old_scene:
        raise ProbeError("FIXTURE_FAILED","The exact upgraded runtime or saved old board did not survive Reload.")
    report["installedVersion"]=PARAM.version
    p.bring_to_front();p.reload(wait_until="domcontentloaded",timeout=35000);G.w.native.await_native(p)
    bridge=p.evaluate("""async()=>Promise.race([fixtureAsk('ready'),new Promise((_,bad)=>setTimeout(()=>bad(Error('Upgrade fixture did not open')),9000))])""")
    if not bridge.get("available"):raise ProbeError("FIXTURE_FAILED","The upgraded board fixture never became available.")
    q.ax=G.Ax(p);q.field("Plan","tab");q.field("Save status: Saved locally","button");navigation_idle(q.ax)
    eventually(lambda:set(q.els())=={ANCHOR},10)
    current=q.read_stored(G.PROFILE)
    if current.get("overrides")!=expected or current.get("secondaryOverrides"):
        raise ProbeError("FIXTURE_FAILED","The upgrade lost explicit old bindings or wrote an alternate into the profile.")
    legacy.update(upgradedExtensionId=owner,sameOwnedBrowserAndProfile=True,persistedOriginalBoardUnchanged=True,
                  explicitlyRetainedBindings=expected)
    # Observe real keycaps on the effective Settings rows. Read only: do not
    # assign a branch binding in either release lane.
    q.settings();q.ui("Keyboard shortcuts");q.ui("Find a command","searchbox");p.keyboard.insert_text("and select its arrow")
    def keycap(label):
        return G.node_value(q,"Remap "+label,"button",
            "const k=this.querySelector('kbd');return k&&k.getClientRects().length?k.textContent.trim():null")
    effective=legacy["readOnlyObservedNewDefaults"]={}
    for direction in DIRECTIONS:
        label="Add a connected shape "+direction+" and select its arrow"
        actual=effective[direction]=keycap(label)
        glyph={"left":"←","right":"→","up":"↑","down":"↓"}[direction]
        if not exact_keycap(actual,("⌘","⌃",glyph),("⌘","Ctrl",glyph)):
            raise ProbeError("FIXTURE_FAILED",f"The upgraded {direction} keycap did not expose Command+Control: {actual!r}.")
    q.shot("upgraded-new-defaults")
    retained=legacy["readOnlyObservedRetainedBindings"]={}
    for ident,(label,raw) in OLD_CUSTOM.items():
        q.ui("Find a command","searchbox");q.key("Mod+a");p.keyboard.insert_text(label)
        actual=retained[ident]=keycap(label)
        if not exact_keycap(actual,("⌥","Shift",raw[-1]),("⌥","⇧",raw[-1])):
            raise ProbeError("FIXTURE_FAILED",f"The retained custom keycap for {ident} did not show {raw}: {actual!r}.")
        q.shot("upgraded-retained-"+ident.replace(".","-"))
    q.ui("Done");q.paint()
    emit(report)


def run(page, ax, disk, out, report, passed, reference, navigation_idle):
    from live import eventually
    from installed_worker import IDENTITY
    global CURRENT
    mode = page.evaluate("navigator.platform")
    if "Mac" not in mode or not reference.startswith("chrome-extension://"):
        raise ProbeError("FIXTURE_FAILED", "Need native Mac platform and an installed extension.")
    report["navigatorPlatform"] = mode
    store = next(p for p in page.context.pages if p.url.startswith(reference + "workspace-picker.html"))
    q = G.Session(page, ax, disk, out, report, store)
    if PARAM.upgrade_from_080:
        CURRENT = "upgrade-old-profile"
        migrate_old_profile(q, reference, disk, report, navigation_idle)
        store=q.store
    else:
        untouched=q.read_stored(G.PROFILE)
        if untouched and (untouched.get("overrides") or untouched.get("secondaryOverrides")):
            raise ProbeError("FIXTURE_FAILED","Fresh release test did not begin with untouched shipped shortcuts.")
        report["freshDefaultsUntouched"]=True
    owner = reference.removeprefix("chrome-extension://").removesuffix("/")
    expected_runtime = [owner,report["installedVersion"],3,"workspace-worker.js"]
    sentinel_url = reference+"workspace-picker.html#companion"

    def open_exact_sentinel(tab):
        tab.goto(sentinel_url,wait_until="domcontentloaded")
        if tab.url!=sentinel_url or tab.evaluate(IDENTITY)!=expected_runtime:
            raise ProbeError("FIXTURE_FAILED","The adjacent browser sentinel was not the exact installed extension page.")

    anchor_id = ANCHOR
    report["fixtureSteps"] = []
    # v07's disk() is backed by the live companion page. Read it while that
    # page is still open, before enforcing the two-tab browser input barrier.
    persisted={e['id'] for e in q.disk()['elements'] if not e.get('isDeleted')}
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
        command_control=not PARAM.reference_command_option
        operation = "command-control-" + direction if command_control else direction
        expected_mods = ["Command", "Control" if command_control else "Option"]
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
        row["status"] = result_for(direction, row, command_control=command_control)
        print(direction, row["status"], flush=True)
        emit(report)
        if row["status"] == "PASS":
            suffix = "command-control-" if PARAM.probe_command_control else ""
            page.screenshot(path=str(out / ("hid-" + suffix + direction + ".png")), animations="disabled")
    if PARAM.upgrade_from_080:
        CURRENT="verify-retained-custom-action"
        old=setup_anchor(5);editor_id,_=identify_adjacent(0)
        legacy=report["sameProfileUpgrade"]
        action=legacy["retainedBindingActualAction"]={"chord":"Alt+Shift+W","transport":"Quartz cghidEventTap",
            "authoritativeTabsBefore":tabs(),"status":"UNVERIFIED"}
        arm()
        try:
            action["backend"]=posted=probe("legacy-option-shift-w","POSTED",proc=PROC)
            if posted.get("virtualKey")!=LEGACY_W_VIRTUAL_KEY or posted.get("modifiers")!=["Option","Shift"]:
                raise ProbeError("PROBE_LAUNCH_FAILED","Quartz did not attest the one retained W shortcut allowlisted for this arm.")
            until=time.monotonic()+4.2
            while time.monotonic()<until and active_id()==editor_id and set(q.els())==set(old):
                page.wait_for_timeout(65)
            page.wait_for_timeout(125)
            action["rendererKeyDown"]=observed=read_trace()
            action["authoritativeTabsAfter"]=tabs()
            action["sameActiveTab"]=action["authoritativeTabsAfter"]==action["authoritativeTabsBefore"]
            action["ownsChromeAfter"]=probe("front","FOREGROUND_VERIFIED",proc=PROC)["exactExecutableAndPID"]
            after=q.els();born=[v for k,v in after.items() if k not in old];native_pick=q.state()["selected"]
            delivered=observed==[{"code":"KeyW","trusted":True,"meta":False,"alt":True,
                                  "shift":True,"ctrl":False,"repeat":False}]
            action.update(trustedPhysicalW=delivered,previousSceneIntact=all(after.get(k)==e for k,e in old.items()),
                newElementTypes=[e.get("type") for e in born],nativeSelection=native_pick)
            child=born[0] if len(born)==1 else {}
            anchor=old[anchor_id]
            action["oneSelectedUnconnectedNodeToTheRight"]=(child.get("type")=="rectangle"
                and child["x"]>anchor["x"]+anchor["width"] and not child.get("boundElements")
                and native_pick==[child["id"]])
            stored=sentinel.evaluate("async k=>(await chrome.storage.local.get(k))[k]??null",G.PROFILE)
            action["samePersistedOverrides"]=bool(stored and stored.get("overrides")==legacy["explicitlyRetainedBindings"]
                                                     and not stored.get("secondaryOverrides"))
            if not delivered and not born and action["sameActiveTab"]:
                raise ProbeError("CHORD_DELIVERY_UNOBSERVED","The physical retained W chord did not reach the renderer.")
            if not all(action[k] for k in ("sameActiveTab","ownsChromeAfter","trustedPhysicalW","previousSceneIntact",
                                          "oneSelectedUnconnectedNodeToTheRight","samePersistedOverrides")):
                raise ProbeError("COMMAND_NOT_HANDLED","The retained physical W chord did not create one selected unconnected native node to the right in the same tab.")
            action["status"]="PASS"
            q.shot("upgraded-retained-physical-w")
        except ProbeError as e:
            action.update(status=e.status,reason=str(e))
            raise
        finally:
            disarm()
            emit(report)
    CURRENT = "finish"
    passed("Installed fixture remained in two disposable Chrome tabs with no external fixture requests; per-direction HID results are reported separately")


def summary(report):
    rows=report["cases"]
    results={name:row.get("status") for name,row in rows.items()}
    positive=report.get("positiveControl",{}).get("status")=="PASS"
    if PARAM.reference_command_option:
        expected={"left":"RESERVED_BROWSER_SHORTCUT","up":"PASS","down":"PASS","right":"RESERVED_BROWSER_SHORTCUT"}
        return ("OBSERVED_BROWSER_RESERVATIONS",0) if results==expected and positive else ("HISTORICAL_REFERENCE_CHANGED",1)
    states=set(results.values())
    if "RESERVED_BROWSER_SHORTCUT" in states:
        return "RESERVED_BROWSER_SHORTCUT", 1
    if states & STEPS_FAILED:
        return "COMMAND_NOT_HANDLED", 1
    if set(rows)==set(DIRECTIONS) and states=={"PASS"} and positive:
        if PARAM.upgrade_from_080 and report.get("sameProfileUpgrade",{}).get("retainedBindingActualAction",{}).get("status")!="PASS":
            return "FIXTURE_FAILED",2
        return "PASS", 0
    if states & STEPS_INCONCLUSIVE:
        return "CHORD_DELIVERY_UNOBSERVED", 77
    return "FIXTURE_FAILED", 2


def process_metadata():
    # Only numeric process-tree/session metadata, not system command lines or
    # inputs. Never signal a helper, other window or discovered process.
    r=subprocess.run(["/bin/ps","-axo","pid=,pgid=,ppid=,uid=,stat="],capture_output=True,text=True,timeout=4,check=True)
    rows={}
    for record in r.stdout.splitlines():
        p,g,parent,uid,state=record.split()
        rows[int(p)]=(int(g),int(parent),int(uid),state)
    if not rows:raise RuntimeError("No process metadata available")
    return rows


def scope_processes(leader, watched):
    rows=process_metadata()
    owned={leader}
    # Children launched by the owned Chrome and helpers that inherit its
    # unique session, including orphans still running after the parent quits.
    owned.update(pid for pid,row in rows.items() if row[0]==leader)
    n=-1
    while n!=len(owned):
        n=len(owned)
        owned.update(pid for pid,row in rows.items() if row[1] in owned)
    if any(rows[p][2]!=os.getuid() for p in owned if p in rows):
        raise RuntimeError("An unverified UID appeared in the disposable Chrome process scope")
    watched.update(p for p in owned if p in rows)
    return [pid for pid in sorted(watched) if pid in rows and not rows[pid][3].startswith("Z")]


def request_owned_close(browser,proc,watched):
    row={"requestedByBrowserCDP":False}
    try:
        c=browser.new_browser_cdp_session()
        try:
            li=c.send("SystemInfo.getProcessInfo")["processInfo"]
            if [x["id"] for x in li if x["type"]=="browser"]!=[proc.pid]:
                raise RuntimeError("The attached browser identity changed before close")
            owned={int(x["id"]) for x in li if int(x["id"])>1}
            table=process_metadata()
            if any(table[i][2]!=os.getuid() for i in owned if i in table):
                raise RuntimeError("Unsafe helper UID in owned CDP process table")
            watched.update(owned)
            scope_processes(proc.pid,watched)
            row["observedBrowserAndHelperPids"]=len(watched)
            row["requestedByBrowserCDP"]=True
            c.send("Browser.close")
            row["browserCloseAcknowledged"]=True
        finally:
            try:c.detach()
            except Exception:pass
    except Exception as e:
        # A successful Browser.close can disconnect CDP before acknowledging.
        # The reaped Popen child and helper check below are authoritative.
        row["closeReply"]=type(e).__name__
    # The Playwright scope will drop its connection. Only the proven
    # Browser.close above may ask the browser process to exit.
    return row


def clean_owned_temp(root,token,proc,session_verified,watched,close):
    info={"status":"PENDING","shutdown":close or {},"removedExactTemporaryDirectory":False,"browserReaped":proc is None}
    try:
        if proc is not None:
            if not session_verified:
                try:proc.wait(timeout=3)
                except subprocess.TimeoutExpired:pass
                raise RuntimeError("Cannot verify the test browser's isolated process session")
            try:proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                if proc.poll() is None and os.getpgid(proc.pid)!=proc.pid:
                    raise RuntimeError("Owned Chrome group changed; no signal was sent")
                # Popen sends only to the exact child still awaited by us.
                # Never signal a sampled PID or process group.
                if proc.poll() is None:
                    proc.terminate();info["directChildTerminationRequested"]=True
                try:proc.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    if proc.poll() is None and os.getpgid(proc.pid)==proc.pid:
                        proc.kill();info["directChildKillRequested"]=True
                    proc.wait(timeout=4)
            info["browserReaped"]=True
            info["browserExitCode"]=proc.returncode
            until=time.monotonic()+12
            while True:
                live=scope_processes(proc.pid,watched)
                info["remainingObservedHelpers"]=len(live)
                if not live:break
                if time.monotonic()>=until:
                    raise RuntimeError("One or more owned Chrome helpers are still live; no files were removed")
                time.sleep(.15)
        parent,dev,ino=token
        if not shutil.rmtree.avoids_symlink_attacks:
            raise RuntimeError("Refused cleanup without descriptor-safe directory removal")
        for delay in (0,.15,.35,.75,1.25):
            if delay:time.sleep(delay)
            st=root.lstat()
            if (root.parent!=parent or not root.name.startswith("exr-macos-hid-") or
                not stat.S_ISDIR(st.st_mode) or (st.st_dev,st.st_ino)!=(dev,ino) or st.st_uid!=os.getuid()):
                raise RuntimeError("Refused to delete an unverified or replaced temporary directory")
            if proc is not None and scope_processes(proc.pid,watched):
                raise RuntimeError("A browser helper is still running; refusing the temporary removal")
            info["deletionAttempts"]=info.get("deletionAttempts",0)+1
            try:
                shutil.rmtree(root)
                info.update(status="PASS",removedExactTemporaryDirectory=True)
                return info
            except OSError as e:
                if e.errno not in (errno.ENOTEMPTY,errno.EBUSY,errno.EEXIST):raise
        raise RuntimeError("The verified temporary directory was not removable after bounded retries")
    except Exception as e:
        info.update(status="TEARDOWN_FAILED",errorType=type(e).__name__,
                    reason=(str(e) if isinstance(e,RuntimeError) else "Owned cleanup command did not complete.")[:260])
        return info

def main():
    global PARAM, PROBE, PROC, G, CURRENT, OWNED_ROOT, EXTENSION, PROFILE, NEW_MANIFEST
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
                       help="Evaluate Settings-assigned Command+Control alternates on an older ZIP, not release defaults.")
    modes.add_argument("--upgrade-from-080", type=Path,
                       help="Physically reload the new release from the exact public v0.8.0 ZIP in the same profile.")
    modes.add_argument("--reference-command-option", action="store_true",
                       help="Use the exact archived R8 ZIP to match its published Option+Command directional outcomes.")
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
        "chordLane": ("candidate-command-control-alternate" if PARAM.probe_command_control else
                      "browser-preflight" if PARAM.browser_preflight_only else
                      "published-command-option-reference" if PARAM.reference_command_option else
                      "command-control-default-upgraded" if PARAM.upgrade_from_080 else "command-control-default-fresh"),
    }
    if PARAM.probe_command_control:
        report["manualFollowup"] = ("Candidate test only; no shortcut default should change without user approval. "
            "Positive H and each directional key use Quartz in a disposable, exact checked browser. "
            "The available alternate is assigned through Settings; existing Command+Option remains unchanged.")
    if PARAM.browser_preflight_only:
        report["input"]="Playwright/CDP on real headed native-sized Chrome; no Quartz posting or hardware assertion"
        report["contract"]={"controls":["H","Meta+Enter","Alt+E","Alt+C"],"OSAccelClaim":False}
        report.pop("manualFollowup",None)
    CURRENT="artifact"
    OWNED_ROOT=None; PROC=None; process_session_verified=False; watched=set();close_note=None;root_token=None
    rc=2
    emit(report)
    try:
        if (not PARAM.zip.is_file() or not re.fullmatch(r"[0-9a-f]{64}", PARAM.digest)
                or hashlib.sha256(PARAM.zip.read_bytes()).hexdigest()!=PARAM.digest):
            raise ProbeError("ARTIFACT_MISMATCH","The candidate ZIP digest did not match the supplied build digest.")
        if PARAM.upgrade_from_080 and (not PARAM.upgrade_from_080.is_file()
                or hashlib.sha256(PARAM.upgrade_from_080.read_bytes()).hexdigest()!=OLD080_SHA):
            raise ProbeError("ARTIFACT_MISMATCH","Upgrade requires the exact checked public v0.8.0 ZIP.")
        if PARAM.reference_command_option and PARAM.digest!=REFERENCE_R8_SHA:
            raise ProbeError("ARTIFACT_MISMATCH","Historical Option reference is scoped to the archived R8 ZIP.")
        runner_temp=Path(os.environ.get("RUNNER_TEMP",""))
        if not runner_temp.is_absolute() or not runner_temp.is_dir():
            raise ProbeError("RUNNER_SETUP_FAILED","The official runner did not provide a valid temporary directory.")
        runner_temp=runner_temp.resolve(strict=True)
        if not PARAM.browser.is_file() or not os.access(PARAM.browser,os.X_OK):
            raise ProbeError("LAUNCHER_FAILED","The specified Chrome executable is unavailable.")
        PARAM.browser=PARAM.browser.resolve(strict=True)
        if not str(PARAM.browser).endswith(CHROME_EXECUTABLES):
            raise ProbeError("LAUNCHER_FAILED","Use a full Chrome or Chromium macOS app executable, not a wrapper or headless shell.")

        OWNED_ROOT=Path(tempfile.mkdtemp(prefix="exr-macos-hid-",dir=runner_temp))
        root_st=OWNED_ROOT.lstat();root_token=(runner_temp,root_st.st_dev,root_st.st_ino)
        CURRENT="preflight"
        PROBE=compile_probe(OWNED_ROOT/"mac-key-probe")
        report["preflight"]=probe("browser-preflight" if PARAM.browser_preflight_only else "preflight","READY")
        emit(report)
        G=load_module("hid_gestures",HERE/"v081-gestures.py")
        EXTENSION=OWNED_ROOT/"extension";PROFILE=OWNED_ROOT/"chrome-profile"
        CURRENT="package"
        if PARAM.upgrade_from_080:
            manifest=G.w.native.unpack(PARAM.upgrade_from_080,EXTENSION,"0.8.0")
            NEW_MANIFEST=G.w.native.unpack(PARAM.zip,OWNED_ROOT/"candidate",PARAM.version)
        else:
            manifest=NEW_MANIFEST=G.w.native.unpack(PARAM.zip,EXTENSION,PARAM.version)
        PROFILE.mkdir()
        flags=chrome_flags(PROFILE,EXTENSION)
        CURRENT="launch"
        from playwright.sync_api import sync_playwright
        with (OWNED_ROOT/"chrome-startup.log").open("wb") as log:
            try:
                PROC=subprocess.Popen([str(PARAM.browser),*flags],stdout=log,stderr=log,
                    stdin=subprocess.DEVNULL,start_new_session=True)
                process_session_verified=(os.getpgid(PROC.pid)==PROC.pid)
            except OSError as e:
                raise ProbeError("LAUNCHER_FAILED",type(e).__name__) from e
            if not process_session_verified:
                raise ProbeError("LAUNCHER_FAILED","Expected a unique owned Chrome process session.")
            endpoint=wait_for_debugging(PROFILE,PROC)
            with sync_playwright() as pw:
                try:
                    browser=pw.chromium.connect_over_cdp(endpoint,timeout=18_000)
                except Exception as e:
                    raise ProbeError("LAUNCHER_FAILED","Couldn't attach to the owned local Chrome endpoint: "+type(e).__name__) from e
                verified=False
                try:
                    report["chromeProduct"]=prove_process(browser,PROC,PROFILE,EXTENSION)
                    verified=True
                    if len(browser.contexts)!=1:
                        raise ProbeError("LAUNCHER_FAILED","Expected only the disposable browser context.")
                    context=browser.contexts[0]
                    CURRENT="installed-worker"
                    from installed_worker import verify_launch_profile,warm_owned_posix_worker
                    if not context.pages:context.new_page()
                    report["installIsolation"]=verify_launch_profile(context,PROFILE,EXTENSION)
                    ref=warm_owned_posix_worker(context,EXTENSION,manifest,report)
                    CURRENT="fixture"
                    start=context.pages[0] if context.pages else context.new_page()
                    start.goto("about:blank")
                    for extra in context.pages[1:]:
                        if extra is not start:extra.close()
                    control_log=CONTROL_SCRIPT
                    if PARAM.browser_preflight_only:
                        control_log=control_log.replace("['KeyH',","['KeyH', 'Enter', 'KeyE', 'KeyC',")
                    elif PARAM.upgrade_from_080:
                        control_log=control_log.replace("['KeyH',","['KeyH', 'KeyW',")
                    context.add_init_script(script=control_log)
                    G.w.exercise(context,EXTENSION,manifest,report,PARAM.out,True,sys.modules[__name__],
                                 verified_installed_ref=ref)
                    if PARAM.browser_preflight_only:
                        required={"browser-new-node","browser-proportional-resize"}
                        ok=set(report["cases"])==required and all(x["status"]=="PASS" for x in report["cases"].values()) and report.get("positiveControl",{}).get("status")=="PASS"
                        report["status"],rc=("BROWSER_PREFLIGHT_PASS",0) if ok else ("FIXTURE_FAILED",2)
                    else:
                        report["status"],rc=summary(report)
                    report["interactionStatus"]=report["status"];emit(report)
                finally:
                    if verified:close_note=request_owned_close(browser,PROC,watched)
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
    report.setdefault("interactionStatus",report["status"])
    if OWNED_ROOT is not None:
        teardown=clean_owned_temp(OWNED_ROOT,root_token,PROC,process_session_verified,watched,close_note)
        report["teardown"]=teardown
        if teardown["status"]!="PASS":
            if rc==0:
                report["status"]="TEARDOWN_FAILED"
                report["reason"]=teardown["reason"]
            rc=2  # failed cleanup stays nonzero; an observed direction verdict stays intact
    emit(report)
    print(report["status"],report.get("reason",""),"interactions="+report["interactionStatus"],flush=True)
    return rc


if __name__ == "__main__":
    sys.exit(main())
