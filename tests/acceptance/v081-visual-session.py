#!/usr/bin/env python3
"""Screenshot-first inspection of an exact installed ZIP, never a live website.

Start a candidate/ branch (or qa/v081-visual-session) with .github/qa-exploration.json bound to
one checked build and empty profiles. Inspect 00-initial.png from each lane,
then append a batch with "after": "initial" (or the previous batch's ID) using
coordinates from the last screenshot. The next run relaunches a disposable
profile and replays that prefix before applying the new batch. No profile,
downloads, arbitrary script, URL, selector, or file input is part of this API.
Use "move" to hover (including over the Zen reveal strip), "click" with
"modifiers": ["Shift"] for native multiselect, and "key" with lowercase letters,
"Shift+a" or "Space" to type via the actual keyboard. Native X11 screenshots
contain only the certified viewport crop: add viewportCrop.x/y from the
receipt to image-relative click coordinates before entering them in this plan.
"""
import argparse
import base64
from contextlib import nullcontext
import hashlib
import importlib.util
import json
import mimetypes
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
HOST = "https://excalidraw.com/"
SIZE = (1500, 930)
VERSION = "0.8.1"
OLD_VERSION = "0.8.0"
OLD_SHA = "74db9cc42b1ead6b0116d5e82b8dad9c47863cafde8e65fc8670282e1dead4f5"
PROFILES = ("fresh", "upgraded")
BUTTONS = {"left", "right", "middle"}
ARROWS = {"ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"}
MOD_KEYS = {
    "Mod": {"a", "d", "f", "g", "k", "y", "z", "Enter", *ARROWS},
    "Mod+Shift": {"b", "g", "k", "l", "p", "z"},
    "Mod+Alt": {*ARROWS, "m", "t", "l"},
    "Mod+Alt+Shift": {*ARROWS, "l", "t", "y"},
}
PUNCT = { "-": "Minus", "=": "Equal", "`": "Backquote", "/": "Slash", "[": "BracketLeft", "]": "BracketRight"}
BASE_KEYS = {"Tab", "Enter", "Escape", "Backspace", "Delete", "Space", "Home", "End", "PageUp", "PageDown", "F8", *ARROWS, *PUNCT.values()}


def fail(where):
    raise ValueError(f"Invalid visual session plan ({where}).")


def fields(value, required, optional=()):
    return isinstance(value, dict) and set(required) <= set(value) <= set(required) | set(optional)


def bounded(value, low, high):
    return type(value) is int and low <= value <= high


def matches(regex, raw):
    return isinstance(raw, str) and re.fullmatch(regex, raw) is not None


def key_chord(raw):
    if not isinstance(raw, str) or not 1 <= len(raw) <= 38:
        fail("key chord")
    parts = raw.split("+")
    key, mods = parts[-1], parts[:-1]
    if len(set(mods)) != len(mods) or any(k not in ("Mod", "Alt", "Shift") for k in mods):
        fail("key modifier")
    key = PUNCT.get(key, key)
    if not (key in BASE_KEYS or matches(r"[a-z0-9]", key)):
        fail("key name or browser accelerator")
    names = "+".join(m for m in ("Mod", "Alt", "Shift") if m in mods)
    if "Mod" in mods and key not in MOD_KEYS.get(names, set()):
        fail("browser accelerator")
    if "Alt" in mods and "Mod" not in mods and key not in ARROWS | set("abcdefgijklmnopqrsuvwxyz") | {"Backspace", "Enter", "Slash", "BracketLeft", "BracketRight"}:
        fail("Alt chord")
    return "+".join([*([names.replace("Mod", "Control")] if names else []), key])


def validate_action(action, size):
    if not isinstance(action, dict):
        fail("action object")
    op = action.get("op")
    required = {
        "click": ("x", "y"), "move": ("x", "y"), "key": ("key",), "drag": ("x", "y", "to_x", "to_y"),
        "wheel": ("x", "y", "delta_x", "delta_y"), "resize": ("width", "height"), "screenshot": (),
    }
    optional = {"click": ("button", "count", "modifiers"), "move": ("steps",), "drag": ("button", "steps")}
    if not isinstance(op, str) or op not in required or not fields(action, ("op", *required[op]), optional.get(op, ())):
        fail("action operation or fields")
    for x, y in (("x", "y"), ("to_x", "to_y")):
        if x in action and not (bounded(action[x], 0, size[0] - 1) and bounded(action[y], 0, size[1] - 1)):
            fail("pointer outside viewport")
    if op == "key":
        key_chord(action["key"])
    elif op in ("click", "drag"):
        b = action.get("button", "left")
        if not isinstance(b, str) or b not in BUTTONS:
            fail("pointer button")
        if op == "click":
            count, mods = action.get("count", 1), action.get("modifiers", [])
            if not bounded(count, 1, 2):
                fail("click count")
            if mods not in ([], ["Shift"]) or mods and (b != "left" or count != 1):
                fail("only Shift+single-left-click may use a modifier")
        if op == "drag" and (b == "right" or not bounded(action.get("steps", 8), 2, 24)):
            fail("drag button or step count")
    elif op == "move" and not bounded(action.get("steps", 1), 1, 24):
        fail("move step count")
    elif op == "wheel":
        if not all(bounded(action[d], -720, 720) for d in ("delta_x", "delta_y")) or not (action["delta_x"] or action["delta_y"]):
            fail("wheel delta")
    elif op == "resize":
        if not bounded(action["width"], 560, 1760) or not bounded(action["height"], 520, 1100):
            fail("viewport")
        return action["width"], action["height"]
    return size


def load_plan(path):
    if path.stat().st_size > 128 * 1024:
        fail("file size")

    def unique(items):
        result = {}
        for k, v in items:
            if k in result:
                fail("duplicate JSON property")
            result[k] = v
        return result

    plan = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique)
    if not fields(plan, ("schema", "candidate", "profiles")) or not bounded(plan["schema"], 1, 1) or not fields(plan["profiles"], PROFILES):
        fail("schema")
    candidate = plan["candidate"]
    if candidate is not None and (
        not fields(candidate, ("run_id", "revision", "sha256"))
        or not bounded(candidate["run_id"], 1, 10**15)
        or not matches(r"[0-9a-f]{40}", candidate["revision"])
        or not matches(r"[0-9a-f]{64}", candidate["sha256"])
    ):
        fail("exact build identity")
    for lane in PROFILES:
        sections = plan["profiles"][lane]
        if not isinstance(sections, list) or len(sections) > 8 or sections and candidate is None:
            fail("profile batch count or missing build")
        size, previous, seen, shots = SIZE, "initial", {"initial"}, 0
        for batch in sections:
            if (not fields(batch, ("id", "after", "actions")) or not matches(r"[a-z][a-z0-9-]{0,27}", batch["id"])
                or batch["id"] in seen or batch["after"] != previous
                or not isinstance(batch["actions"], list) or not 1 <= len(batch["actions"]) <= 18):
                fail("batch chronology or size")
            for action in batch["actions"]:
                size = validate_action(action, size)
                shots += action["op"] == "screenshot"
            if shots > 12:
                fail("screenshot count")
            previous = batch["id"]
            seen.add(previous)
    return plan


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def module(path):
    spec = importlib.util.spec_from_file_location("visual_workflow_helpers", path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def paint(page):
    # The next click comes from an observed frame, not an arbitrary sleep during
    # a pointer gesture. Two frames settle resize/scroll without rewiring the UI.
    page.evaluate("()=>Promise.race([new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))),new Promise(ok=>setTimeout(ok,500))])")


def execute(page, a):
    op = a["op"]
    if op == "key":
        page.keyboard.press(key_chord(a["key"]))
    elif op == "click":
        shift = a.get("modifiers") == ["Shift"]
        if shift:
            page.keyboard.down("Shift")
        try:
            page.mouse.click(a["x"], a["y"], button=a.get("button", "left"), click_count=a.get("count", 1))
        finally:
            if shift:
                page.keyboard.up("Shift")
    elif op == "move":
        page.mouse.move(a["x"], a["y"], steps=a.get("steps", 1))
    elif op == "wheel":
        page.mouse.move(a["x"], a["y"])
        page.mouse.wheel(a["delta_x"], a["delta_y"])
    elif op == "drag":
        b = a.get("button", "left")
        page.mouse.move(a["x"], a["y"]); page.mouse.down(button=b)
        try:
            page.mouse.move(a["to_x"], a["to_y"], steps=a.get("steps", 8))
        finally:
            page.mouse.up(button=b)
    elif op == "resize":
        page.set_viewport_size({"width": a["width"], "height": a["height"]})
    elif op != "screenshot":
        fail("operation")


def inspect(args, plan, out, report):
    from playwright.sync_api import sync_playwright
    from live import Ax, blank, eventually, rectangle
    from installed_worker import installed_worker, verify_launch_profile
    native_module = module(HERE / "visual-x11.py") if args.transport == "x11" else None
    if native_module:
        native_module.require_native_plan(plan)
        if not native_module.hosted_only():
            raise native_module.NativeInputBlocked("native-transport-requires-disposable-github-hosted-linux")
    w = module(HERE / "v07-workflow.py")
    u = w.native
    lane = args.profile
    upgrade = lane == "upgraded"
    if not plan["candidate"] or digest(args.zip) != plan["candidate"]["sha256"]:
        raise RuntimeError("Candidate ZIP does not match the bound build digest.")
    if upgrade and (not args.baseline_zip or digest(args.baseline_zip) != OLD_SHA):
        raise RuntimeError("The upgrade lane requires the checked v0.8.0 ZIP.")
    if not upgrade and args.baseline_zip:
        raise RuntimeError("Do not provide a legacy ZIP to the fresh lane.")

    def shape(i, name, x, y, width, height, color, kind="rectangle"):
        return {**rectangle(i), "id": name, "x": x, "y": y, "width": width, "height": height,
                "type": kind, "backgroundColor": color}

    left = shape(1, "qa-start", 440, 330, 160, 90, "#c9e6d1")
    right = shape(2, "qa-next", 763, 330, 155, 90, "#cddff2", "ellipse")
    other = shape(3, "qa-island", 470, 560, 133, 90, "#f1dfb7", "diamond")
    tag = {**shape(4, "qa-label", 463, 360, 114, 28, "transparent", "text"), "containerId": left["id"],
           "text": "Start here", "originalText": "Start here", "fontFamily": 2, "fontSize": 21,
           "lineHeight": 1.15, "textAlign": "center", "verticalAlign": "middle", "autoResize": True}
    wire = {**shape(5, "qa-edge", 606, 375, 151, 0, "transparent", "arrow"),
            "points": [[0, 0], [151, 0]], "startArrowhead": None, "endArrowhead": "arrow", "elbowed": False,
            "startBinding": {"elementId": left["id"], "mode": "orbit", "fixedPoint": [1, .5]},
            "endBinding": {"elementId": right["id"], "mode": "orbit", "fixedPoint": [0, .5]}}
    left["boundElements"] = [{"type": "text", "id": tag["id"]}, {"type": "arrow", "id": wire["id"]}]
    right["boundElements"] = [{"type": "arrow", "id": wire["id"]}]
    scene = {**blank(), "elements": [left, tag, right, wire, other]}
    shell = w.resume.HTML.replace('<script src="/editor-core.js"></script>', "")
    errors, network = [], 0
    def desktop_for(tmp):
        if native_module:
            return native_module.Desktop(tmp, args.browser, Path(tmp) / "profile")
        return nullcontext(None)
    with tempfile.TemporaryDirectory(prefix="exr-visual-") as tmp, desktop_for(tmp) as desktop, sync_playwright() as pw:
        work = Path(tmp)
        ext = work / "extension"
        if upgrade:
            u.unpack(args.baseline_zip, ext, OLD_VERSION)
            u.unpack(args.zip, work / "candidate", VERSION)
        else:
            u.unpack(args.zip, ext, VERSION)
        flags = ["--disable-dev-shm-usage", "--force-renderer-accessibility", "--site-per-process",
                 "--disable-quic", "--host-resolver-rules=MAP * ~NOTFOUND",
                 "--proxy-server=http://127.0.0.1:9", "--proxy-bypass-list=<-loopback>",
                 "--disable-extensions-except=" + str(ext), "--load-extension=" + str(ext)]
        home = work / "browser-home"
        home.mkdir()
        env = {"PATH": os.defpath, "HOME": str(home), "LANG": "C.UTF-8", "TZ": "UTC", "TMPDIR": str(work)}
        if desktop:
            env.update(desktop.browser_env)
            flags.extend(["--ozone-platform=x11", "--force-device-scale-factor=1",
                          "--window-size=1880,1220", "--window-position=12,12"])
        report["stage"] = "disposable_browser"
        viewport = {"no_viewport": True} if desktop else {
            "viewport": {"width": SIZE[0], "height": SIZE[1]}, "screen": {"width": 1920, "height": 1200},
        }
        ctx = pw.chromium.launch_persistent_context(
            work / "profile", executable_path=args.browser, headless=not bool(desktop), args=flags, env=env,
            ignore_default_args=["--disable-extensions"], accept_downloads=False,
            locale="en-US", timezone_id="UTC", color_scheme="light", reduced_motion="reduce",
            **viewport,
        )
        try:
            report["installIsolation"] = verify_launch_profile(ctx, work / "profile", ext)
            if desktop:
                report["stage"] = "size_owned_native_viewport"
                launch_page = ctx.pages[0]
                launch_page.bring_to_front()
                report["nativeFraming"] = desktop.size_physical_viewport(ctx, launch_page, SIZE)
            installed_manifest = json.loads((ext / "manifest.json").read_text(encoding="utf-8"))
            _, reference = installed_worker(ctx, installed_manifest, timeout=22000)
            owner = urlsplit(reference).hostname
            extension_origin = reference.rstrip("/")

            def route(r):
                nonlocal network
                url = urlsplit(r.request.url)
                if r.request.url.startswith(extension_origin + "/") or (
                    upgrade and url.scheme == "chrome" and url.netloc in {"extensions", "resources", "theme"}
                ):
                    return r.continue_()
                if url.scheme == "https" and url.netloc == "excalidraw.com" and not url.query and r.request.method == "GET":
                    if url.path == "/":
                        return r.fulfill(content_type="text/html", body=shell)
                    path = (ext / unquote(url.path).removeprefix("/")).resolve()
                    if url.path.startswith("/editor-vendor/") and path.is_relative_to(ext / "editor-vendor") and path.is_file():
                        mime = "text/javascript" if path.suffix in (".js", ".mjs") else mimetypes.guess_type(path)[0]
                        return r.fulfill(content_type=mime or "application/octet-stream", body=path.read_bytes())
                    if url.path == "/favicon.ico":
                        return r.fulfill(status=204)
                network += 1
                return r.abort()

            ctx.route("**/*", route)
            report["stage"] = "seed_checked_extension"
            store = ctx.new_page()
            store.goto(extension_origin + "/workspace-picker.html#companion")
            store.evaluate(w.SEED, base64.b64encode(w.slides()).decode())
            store.evaluate("""async ([path,scene,legacy])=>{
              const db=await RevWorkspaceCore.Database.open();
              try{
                const m=await RevWorkspaceCore.Manager.open(db),old=await m.read(path);
                await m.save(path,scene,old.revision);
                if(legacy)await chrome.storage.local.set({"exr.keyboard.v1":{
                  overrides:{"focus.first":"Alt+Shift+U"},settings:{animations:false,branchInheritFill:false,branchInheritSize:false}
                }});
              }finally{db.db.close();}
            }""", [w.BOARD, scene, upgrade])
            store.close()
            page = ctx.pages[0]
            page.set_default_timeout(8000)

            def opened():
                page.bring_to_front()
                page.goto(HOST, wait_until="domcontentloaded", timeout=35000)
                u.await_native(page)
                page.evaluate("async()=>await fixtureAsk('ready')")
                ax = Ax(page)
                ax.find("Plan", "tab", 20)
                ax.find("Save status: Saved locally", "button", 20)
                eventually(lambda: {v["id"] for v in u.native_elements(page)} == {v["id"] for v in scene["elements"]}, 16)
                ax.c.detach()
                paint(page)

            if upgrade:
                # Installation setup only. Coordinate review below never uses a
                # Playwright click or key in native mode, including on failure.
                report["stage"] = "reload_from_public_v080"
                opened()
                manager = ctx.new_page(); manager.goto("chrome://extensions/"); manager.bring_to_front()
                toggle = manager.locator("#devMode"); toggle.wait_for(state="visible")
                if toggle.get_attribute("aria-pressed") != "true" and toggle.get_attribute("aria-checked") != "true" and not toggle.evaluate("x=>!!x.checked"):
                    toggle.click()
                card = manager.locator("extensions-item#" + owner)
                label = card.locator("#version")
                if label.inner_text().strip() != OLD_VERSION:
                    raise RuntimeError("The legacy browser profile was not installed.")
                ext.rename(work / "legacy"); (work / "candidate").rename(ext)
                card.locator("#dev-reload-button").click()
                eventually(lambda: label.inner_text().strip() == VERSION and card.get_attribute("id") == owner, 20)
                installed_worker(ctx, json.loads((ext / "manifest.json").read_text(encoding="utf-8")), owner=owner, timeout=22000)
                manager.close()
                report["upgraded"] = {"old_sha256": OLD_SHA, "same_id_and_profile": True, "mechanism": "Chrome Developer Reload"}
            store = ctx.new_page(); store.goto(extension_origin + "/workspace-picker.html#companion")
            if store.evaluate("()=>[chrome.runtime.id,chrome.runtime.getManifest().version]") != [owner, VERSION]:
                raise RuntimeError("Checked candidate version is not installed.")
            store.close()
            page.on("pageerror", lambda e: errors.append(type(e).__name__))
            # Cancel the browser's native file picker and downloads; the plan
            # has no filesystem entrypoint, even if it clicks an import control.
            page.on("filechooser", lambda e: e.set_files([]))
            report["stage"] = "open_synthetic_canvas"
            opened()
            report["chromium"] = page.evaluate("()=>navigator.userAgent.match(/(?:Headless)?Chrome\\/([0-9.]+)/)?.[1]||null")
            report["prefers_reduced_motion"] = page.evaluate("()=>matchMedia('(prefers-reduced-motion: reduce)').matches")
            if not report["prefers_reduced_motion"]:
                raise RuntimeError("Chromium did not activate the required reduced-motion media preference.")

            if desktop:
                report["stage"] = "verify_native_input"
                probe = ctx.new_page()
                probe.bring_to_front()
                try:
                    positive = desktop.positive_control(probe, SIZE)
                finally:
                    probe.close()
                page.bring_to_front()
                paint(page)
                if page.url != HOST or len(ctx.pages) != 1:
                    raise RuntimeError("The native preflight did not restore the fixture tab.")
                calibration = desktop.calibrate(page, SIZE)
                desktop.verify_plan_points(plan["profiles"][lane])
                report["nativeInput"] = {"headed": True, "privateXvfb": True, "reviewUsedPlaywrightInput": False,
                                         "exactForegroundChrome": True, "positiveControl": positive,
                                         "calibration": calibration, "completedActions": 0}

            def capture(name, after):
                if page.url != HOST:
                    raise RuntimeError("The browser left the fixed visual fixture.")
                target = out / (name + ".png")
                if desktop:
                    shot_receipt = desktop.capture(page, target)
                else:
                    page.screenshot(path=target, animations="disabled")
                    shot_receipt = {}
                viewport_size = {"width": SIZE[0], "height": SIZE[1]} if desktop else page.viewport_size
                report["captures"].append({"image": target.name, "after": after, "viewport": viewport_size,
                                           "sha256": digest(target), **shot_receipt})
                (out / "observations.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

            report["stage"] = "coordinate_actions"
            capture("00-initial", "initial")
            for i, batch in enumerate(plan["profiles"][lane], 1):
                report["active_batch"] = batch["id"]
                for j, action in enumerate(batch["actions"], 1):
                    if page.url != HOST or len(ctx.pages) != 1:
                        raise RuntimeError("The previous action left the visual fixture.")
                    report["active_action"] = j
                    if desktop:
                        desktop.execute(page, action, key_chord)
                        report["nativeInput"]["completedActions"] += 1
                    else:
                        execute(page, action)
                    if page.is_closed() or page.url != HOST or len(ctx.pages) != 1:
                        raise RuntimeError("The action left the visual fixture.")
                    paint(page)
                    if action["op"] == "screenshot":
                        capture(f"{i:02d}-{batch['id']}-step{j:02d}", batch["id"])
                capture(f"{i:02d}-{batch['id']}", batch["id"])
            if errors:
                raise RuntimeError("Uncaught page error in the synthetic fixture.")
        finally:
            report["blocked_request_count"] = network
            ctx.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--plan", type=Path, required=True)
    ap.add_argument("--validate-plan", action="store_true", help="Print injection-safe workflow outputs; does not open Chrome.")
    ap.add_argument("--zip", type=Path)
    ap.add_argument("--baseline-zip", type=Path)
    ap.add_argument("--browser")
    ap.add_argument("--profile", choices=PROFILES)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--transport", choices=("playwright", "x11"), default="playwright",
                    help="Use native XTEST only on the dedicated hosted Linux review branch.")
    a = ap.parse_args()
    if not __debug__:
        ap.error("Do not disable the installed fixture assertions.")
    try:
        plan = load_plan(a.plan)
    except (ValueError, OSError, UnicodeError, RecursionError):
        ap.error("The visual plan was invalid; no commands ran.")
    build = plan["candidate"]
    if a.validate_plan:
        print("ready=" + ("true" if build else "false"))
        if build:
            for k in ("run_id", "revision", "sha256"):
                print(f"{k}={build[k]}")
        return 0
    if not (build and a.zip and a.browser and a.profile and a.out):
        ap.error("Bind the plan to a checked artifact and supply --zip, --browser, --profile and --out.")
    a.out.mkdir(parents=True, exist_ok=True)
    report = {"scope": "Exact installed extension on a synthetic offline fixture; agent-directed screenshots, not a release gate",
              "stage": "validate_transport", "status": "in_progress", "profile": a.profile, "candidate": build, "captures": [],
              "inputTransport": "x11-xtest" if a.transport == "x11" else "playwright"}
    result = 0
    try:
        inspect(a, plan, a.out, report)
        report["status"] = "captured"
        report.pop("stage", None)
        report.pop("active_batch", None)
        report.pop("active_action", None)
    except Exception as exc:
        report["status"] = "blocked"
        # Do not publish diagnostic URLs, input values, OS paths or traces.
        report["failure_type"] = type(exc).__name__
        if report["failure_type"] == "NativeInputBlocked":
            reason = str(exc)
            if matches(r"[a-z0-9-]{1,80}", reason):
                report["nativeBlocker"] = reason
        result = 1
    finally:
        (a.out / "observations.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return result


if __name__ == "__main__":
    sys.exit(main())
