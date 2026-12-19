"""Bounded XTEST transport for the disposable, headed visual-review VM only."""
from io import BytesIO
import os
from pathlib import Path
import platform
import re
import secrets
import subprocess
import sys
import time

from PIL import Image

SCREEN = (1920, 1280)
DISPLAY_RANGE = range(101, 920)
NATIVE_OPS = frozenset(("click", "move", "drag", "key", "screenshot"))
BUTTON = {"left": "1", "middle": "2", "right": "3"}
MOD = {"Control": "Control_L", "Alt": "Alt_L", "Shift": "Shift_L"}
KEY = {"ArrowLeft": "Left", "ArrowRight": "Right", "ArrowUp": "Up", "ArrowDown": "Down",
       "Enter": "Return", "Escape": "Escape", "Tab": "Tab", "Backspace": "BackSpace",
       "Delete": "Delete", "Space": "space", "Home": "Home", "End": "End",
       "PageUp": "Prior", "PageDown": "Next", "F8": "F8", "Minus": "minus",
       "Equal": "equal", "Backquote": "grave", "Slash": "slash",
       "BracketLeft": "bracketleft", "BracketRight": "bracketright"}
MARKERS = (
    ((37, 221, 109), (244, 21, 143), (63, 51, 222)),
    ((227, 98, 18), (2, 213, 225), (155, 12, 79)),
    ((121, 35, 250), (19, 179, 78), (201, 160, 5)),
)
MARK_SIZE = (18, 9)
CORNERS = (
    ((17, 181, 229), (237, 39, 95), (97, 214, 20)),
    ((217, 83, 165), (28, 201, 94), (134, 55, 13)),
    ((50, 23, 191), (209, 112, 25), (20, 169, 146)),
    ((191, 23, 92), (46, 90, 207), (81, 211, 33)),
)
EDGE_INSET = 3  # CSS px from every emitted corner to the witness patch
MAX_TRIM = 16  # Never silently recrop a substantially obscured fixture.
EDGE_MATCH = .97


class NativeInputBlocked(RuntimeError):
    """The receipt exposes a fixed reason, never OS paths or input content."""


def required(test, reason):
    if not test:
        raise NativeInputBlocked(reason)


def hosted_only():
    return (platform.system() == "Linux" and os.getuid() != 0
            and os.environ.get("GITHUB_ACTIONS") == "true"
            and os.environ.get("RUNNER_OS") == "Linux"
            and os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted"
            and os.environ.get("GITHUB_REPOSITORY") == "K0g1/Excalidraw-Revamped"
            and os.environ.get("GITHUB_REF_NAME") == "qa/v081-visual-x11")


def require_native_plan(plan):
    # No invisible pixel-wheel approximation and no CDP resize mixed into
    # native review. The existing screenshot-first plans use these operations.
    required(all(a["op"] in NATIVE_OPS for group in plan["profiles"].values()
                 for batch in group for a in batch["actions"]), "unsupported-native-operation")


def key_events(canonical):
    *mods, key = canonical.split("+")
    required(all(x in MOD for x in mods) and len(mods) == len(set(mods)), "invalid-native-modifiers")
    target = KEY.get(key, key if re.fullmatch("[a-z0-9]", key) else None)
    required(target is not None, "invalid-native-key")
    held = [MOD[m] for m in mods]
    return [*sum((["keydown", x] for x in held), []), "keydown", target, "keyup", target,
            *sum((["keyup", x] for x in reversed(held)), [])]


def marker_matches(desktop, tile):
    """Find a unique complete solid-pixel marker, never assume title-bar height."""
    w, h = desktop.size
    tw, th = tile.size
    raw = desktop.tobytes()
    needle = tile.crop((0, 0, tw, 1)).tobytes()
    match = []
    start = 0
    while True:
        start = raw.find(needle, start)
        if start < 0:
            break
        if start % 3 == 0:
            x, y = (start // 3) % w, (start // 3) // w
            if x + tw <= w and y + th <= h and desktop.crop((x, y, x + tw, y + th)).tobytes() == tile.tobytes():
                match.append((x, y))
                if len(match) > 1:
                    break
        start += 1
    required(len(match) == 1, "native-calibration-marker-not-unique")
    return match[0]


def origin_for(view, desktop, markers):
    tw, th = MARK_SIZE
    deltas = []
    for (x, y), colors in zip(markers, MARKERS, strict=True):
        tile = view.crop((x, y, x + tw, y + th))
        required(tuple(tile.getpixel((3 + 6*i, th//2)) for i in range(3)) == colors,
                 "viewport-calibration-marker-not-rendered")
        dx, dy = marker_matches(desktop, tile)
        deltas.append((dx - x, dy - y))
    required(len(set(deltas)) == 1, "native-calibration-non-unit-transform")
    x, y = deltas[0]
    w, h = view.size
    required(0 <= x <= desktop.width - w and 0 <= y <= desktop.height - h,
             "native-calibration-outside-display")
    return x, y


def pixel_agreement(a, b, points):
    points = list(points)
    return sum(max(abs(p-q) for p, q in zip(a.getpixel(xy), b.getpixel(xy))) <= 5
               for xy in points) / len(points)


def agreement(a, b):
    required(a.size == b.size, "native-viewport-shape-mismatch")
    return pixel_agreement(a, b, ((x, y) for y in range(4, a.height, 9) for x in range(4, a.width, 11)))


def edge_agreement(view, frame, rect, *, middle=False):
    """Check the four separate edge strips, not a whole-image average."""
    l, t, r, b = rect
    w, h = r-l, b-t
    required(w >= 50 and h >= 50, "native-certified-crop-too-small")
    x = range(l+w//6 if middle else l, r-w//6 if middle else r, 2)
    y = range(t+h//6 if middle else t, b-h//6 if middle else b, 2)
    return {
        "top": pixel_agreement(view, frame, ((xx, yy) for xx in x for yy in range(t, t+4))),
        "right": pixel_agreement(view, frame, ((xx, yy) for yy in y for xx in range(r-4, r))),
        "bottom": pixel_agreement(view, frame, ((xx, yy) for xx in x for yy in range(b-4, b))),
        "left": pixel_agreement(view, frame, ((xx, yy) for yy in y for xx in range(l, l+4))),
    }


def measured_crop(view, frame):
    """Find the first stable 4px edge band on each side, close to the real edge."""
    required(view.size == frame.size, "native-viewport-shape-mismatch")
    w, h = view.size
    candidates = [
        ("top", lambda n: (0, n, w, h)),
        ("right", lambda n: (0, 0, w-n, h)),
        ("bottom", lambda n: (0, 0, w, h-n)),
        ("left", lambda n: (n, 0, w, h)),
    ]
    insets = {}
    for side, candidate in candidates:
        for n in range(MAX_TRIM+1):
            if edge_agreement(view, frame, candidate(n), middle=True)[side] >= EDGE_MATCH:
                insets[side] = n
                break
        required(side in insets, "native-edge-strip-obscured")
    rect = insets["left"], insets["top"], w-insets["right"], h-insets["bottom"]
    checked_edges(view, frame, rect)
    return rect


def checked_edges(view, frame, rect):
    scores = edge_agreement(view, frame, rect)
    required(min(scores.values()) >= EDGE_MATCH, "native-viewport-edge-strip-mismatch")
    return {k: round(v, 5) for k, v in scores.items()}


def corner_locations(rect):
    l, t, r, b = rect
    w, h = MARK_SIZE
    i = EDGE_INSET
    return [(l+i, t+i), (r-i-w, t+i), (r-i-w, b-i-h), (l+i, b-i-h)]


def verify_corners(view, frame, rect):
    w, h = MARK_SIZE
    for (x, y), colors in zip(corner_locations(rect), CORNERS, strict=True):
        tile = view.crop((x, y, x+w, y+h))
        required(tuple(tile.getpixel((3+6*i, h//2)) for i in range(3)) == colors,
                 "native-viewport-corner-witness-not-rendered")
        required(frame.crop((x, y, x+w, y+h)).tobytes() == tile.tobytes(),
                 "native-viewport-corner-witness-clipped")


def describe_crop(rect):
    l, t, r, b = rect
    return {"x": l, "y": t, "width": r-l, "height": b-t}


def x11_env(home, display, auth):
    # A separate HOME/DISPLAY/cookie and no ambient Desktop/Wayland/IPC/token environment.
    return {"PATH": os.defpath, "HOME": str(home), "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8",
            "DISPLAY": display, "XAUTHORITY": str(auth), "TMPDIR": str(home)}


class Desktop:
    def __init__(self, work, browser, profile):
        self.work, self.browser, self.profile = Path(work), Path(browser).resolve(), Path(profile).resolve()
        self.procs = []
        self.owner = None
        self.origin = self.frame = self.size = self.certified = None

    def command(self, executable, *argv, text=True):
        return subprocess.run((executable, *map(str, argv)), env=self.env, stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              timeout=6, check=True, text=text).stdout

    def xdo(self, *argv):
        return self.command("/usr/bin/xdotool", *argv).strip()

    def __enter__(self):
        required(hosted_only(), "native-transport-requires-disposable-github-hosted-linux")
        d = self.work / "isolated-display"
        d.mkdir(mode=0o700)
        auth = d / "authority"
        auth.touch(mode=0o600)
        slots = [n for n in DISPLAY_RANGE if not Path(f"/tmp/.X{n}-lock").exists()
                 and not Path(f"/tmp/.X11-unix/X{n}").exists()]
        required(bool(slots), "no-private-disposable-display")
        self.display = ":" + str(secrets.choice(slots))
        self.env = x11_env(d, self.display, auth)
        try:
            self.command("/usr/bin/xauth", "-f", auth, "add", self.display,
                         "MIT-MAGIC-COOKIE-1", secrets.token_hex(16))
            server = subprocess.Popen(("/usr/bin/Xvfb", self.display, "-auth", str(auth), "-nolisten", "tcp",
                                       "-screen", "0", f"{SCREEN[0]}x{SCREEN[1]}x24"),
                                      env=self.env, stdin=subprocess.DEVNULL,
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            self.procs.append(server)
            until = time.monotonic() + 6
            while True:
                required(server.poll() is None and time.monotonic() < until, "private-xvfb-not-ready")
                try:
                    if self.xdo("getdisplaygeometry") == "%d %d" % SCREEN:
                        break
                except (OSError, subprocess.SubprocessError):
                    time.sleep(.075)
            self.command("/usr/bin/setxkbmap", "-layout", "us")
            # Default WM global shortcuts (for example Ctrl+Alt+arrows) would
            # test Openbox policy rather than actual Chrome X11 accelerators.
            config = d / "openbox.xml"
            config.write_text("""<?xml version="1.0"?>
<openbox_config xmlns="http://openbox.org/3.4/rc"><focus><focusNew>yes</focusNew><followMouse>no</followMouse></focus>
<desktops><number>1</number></desktops><keyboard/><mouse/></openbox_config>
""", encoding="utf-8")
            self.procs.append(subprocess.Popen(("/usr/bin/openbox", "--config-file", str(config)), env=self.env,
                                               stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                               stderr=subprocess.DEVNULL))
            until = time.monotonic() + 6
            while True:
                required(self.procs[-1].poll() is None and time.monotonic() < until, "private-wm-not-ready")
                if re.search(r"window id # 0x[0-9a-f]+", self.command("/usr/bin/xprop", "-root", "_NET_SUPPORTING_WM_CHECK"), re.I):
                    break
                time.sleep(.075)
            return self
        except BaseException:
            self.__exit__()
            raise

    def __exit__(self, *_):
        for p in reversed(self.procs):
            if p.poll() is None:
                p.terminate()
                try:
                    p.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait(timeout=4)

    @property
    def browser_env(self):
        return {k: self.env[k] for k in ("DISPLAY", "XAUTHORITY")}

    def owner_now(self):
        required(len(self.procs) == 2 and all(p.poll() is None for p in self.procs), "private-display-ended")
        # EWMH activation and effective X keyboard focus must agree; do not
        # try to activate or send a command to an unexpected native window.
        window = self.xdo("getactivewindow")
        focus = self.xdo("getwindowfocus")
        required(window.isdigit() and int(window) > 0 and focus == window, "native-window-not-foreground")
        pid = self.xdo("getwindowpid", window)
        required(pid.isdigit() and int(pid) > 1, "native-window-has-no-pid")
        proc = Path("/proc") / pid
        cmd = (proc / "cmdline").read_bytes().split(b"\x00")
        wanted = os.fsencode("--user-data-dir=" + str(self.profile))
        required(proc.stat().st_uid == os.getuid() and (proc / "exe").resolve(strict=True) == self.browser
                 and cmd.count(wanted) == 1 and b"--ozone-platform=x11" in cmd
                 and not any(s.startswith((b"--headless", b"--type=")) for s in cmd),
                 "native-window-not-our-headed-chrome")
        # Never export the PID, arguments or paths; PID + start time is only
        # a runtime guard against reuse. Fail closed if native focus changes.
        started = (proc / "stat").read_text().rsplit(")", 1)[1].split()[19]
        return window, pid, started

    def frame_now(self):
        required(self.owner is not None and self.owner_now() == self.owner, "native-chrome-window-changed")
        return self.xdo("getwindowgeometry", "--shell", self.owner[0])

    def guard(self, page=None, frame=True):
        now = self.frame_now()
        if frame:
            required(now == self.frame and self.origin is not None and self.certified is not None,
                     "native-window-geometry-changed")
        if page is not None:
            actual = page.evaluate("()=>[innerWidth,innerHeight,devicePixelRatio,document.visibilityState,document.hasFocus()]")
            required(actual == [*self.size, 1, "visible", True], "native-viewport-focus-or-dimensions-changed")

    def root_frame(self):
        script = ("from PIL import ImageGrab;import os,sys;"
                  "ImageGrab.grab(xdisplay=os.environ['DISPLAY']).save(sys.stdout.buffer,'PNG')")
        buf = self.command(sys.executable, "-c", script, text=False)
        im = Image.open(BytesIO(buf)).convert("RGB")
        required(im.size == SCREEN, "native-root-frame-dimensions-changed")
        return im

    @staticmethod
    def view_frame(page):
        return Image.open(BytesIO(page.screenshot(animations="disabled", timeout=12000))).convert("RGB")

    @staticmethod
    def paint(page):
        page.evaluate("()=>Promise.race([new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))),new Promise(ok=>setTimeout(ok,500))])")

    def bind_window(self, page):
        if self.owner is None:
            stop = time.monotonic() + 5
            while True:
                try:
                    self.owner = self.owner_now()
                    break
                except (OSError, subprocess.SubprocessError, NativeInputBlocked):
                    required(time.monotonic() < stop, "cannot-identify-exact-foreground-browser")
                    page.wait_for_timeout(70)
        self.frame_now()

    def size_physical_viewport(self, ctx, page, size):
        # No Emulation.setDeviceMetricsOverride in this lane. Resize the real
        # owned browser window using a measured content-vs-outer difference.
        # This is setup, not a replay action, and never posts keyboard/mouse.
        self.bind_window(page)
        self.size = tuple(size)
        w, h = self.size
        c = ctx.new_cdp_session(page)
        adjusted = 0
        try:
            original = c.send("Browser.getWindowForTarget")
            window = original["windowId"]
            required(original["bounds"]["windowState"] == "normal", "native-window-not-normal")
            for _ in range(4):
                self.frame_now()
                aw, ah, scale = page.evaluate("()=>[innerWidth,innerHeight,devicePixelRatio]")
                required(scale == 1, "native-browser-dpr-not-one")
                if (aw, ah) == self.size:
                    self.guard(page, frame=False)
                    return {"physicalViewport": [aw, ah], "viewportEmulation": False, "outerBoundsAdjustments": adjusted}
                bounds = c.send("Browser.getWindowBounds", {"windowId": window})["bounds"]
                nw, nh = bounds["width"]+w-aw, bounds["height"]+h-ah
                required(bounds["windowState"] == "normal" and w <= nw <= SCREEN[0] and h <= nh <= SCREEN[1],
                         "native-measured-window-bounds-outside-private-display")
                self.frame_now()
                c.send("Browser.setWindowBounds", {"windowId": window, "bounds": {"width": nw, "height": nh}})
                adjusted += 1
                # Allow the WM configuration and web compositor to catch up
                # before reading the actual (unemulated) content area again.
                for _ in range(12):
                    actual = page.evaluate("()=>[innerWidth,innerHeight]")
                    if actual == [w, h]:
                        break
                    page.wait_for_timeout(80)
            raise NativeInputBlocked("native-physical-viewport-could-not-be-sized")
        finally:
            c.detach()

    def set_witnesses(self, page, locations, palette):
        page.evaluate("""([loc,palette,id])=>{
          document.getElementById(id)?.remove();
          const parent=document.createElement('div');parent.id=id;
          parent.style.cssText='position:fixed;inset:0;margin:0;padding:0;pointer-events:none;z-index:2147483647';
          loc.forEach(([x,y],i)=>{
            const m=document.createElement('div');
            m.style.cssText='position:absolute;left:'+x+'px;top:'+y+'px;width:18px;height:9px;display:flex;box-sizing:border-box';
            for(const rgb of palette[i]){const p=document.createElement('div');
              p.style.cssText='width:6px;height:9px;flex:none;background:rgb('+rgb.join(',')+');';m.append(p);}
            parent.append(m);
          });
          document.documentElement.append(parent);
        }""", [locations, palette, "exr-x11-private-calibration"])
        self.paint(page)

    def calibrate(self, page, size):
        self.bind_window(page)
        self.size = tuple(size)
        self.guard(page, frame=False)
        frame = self.frame_now()
        w, h = self.size
        locations = [(35, 35), (w-53, 41), (w-61, h-46)]
        # Three unique inner anchors fix the real origin. Then certify all four
        # edge bands and put exact color witnesses 3px inside the emitted
        # corners. Chrome compositor shadows/borders cannot pass as page pixels.
        try:
            self.set_witnesses(page, locations, MARKERS)
            view, root = self.view_frame(page), self.root_frame()
            required(view.size == self.size, "native-screenshot-size-differs-from-physical-viewport")
            self.origin = origin_for(view, root, locations)
            x, y = self.origin
            box = (x, y, x+w, y+h)
            physical = root.crop(box)
            rect = measured_crop(view, physical)
            self.set_witnesses(page, corner_locations(rect), CORNERS)
            revised, rroot = self.view_frame(page), self.root_frame()
            checked = rroot.crop(box)
            verify_corners(revised, checked, rect)
            edges = checked_edges(revised, checked, rect)
            score = agreement(revised.crop(rect), checked.crop(rect))
            required(score >= .95, "native-calibration-pixels-diverge")
            self.frame, self.certified = frame, rect
            self.guard(page)
            return {"threeUniqueMarkers": True, "unitScale": True, "viewport": list(self.size),
                    "desktop": list(SCREEN), "sampleAgreement": round(score, 5),
                    "viewportCrop": describe_crop(rect), "edgeBandAgreement": edges,
                    "fourCornerWitnesses": True, "cornerWitnessInset": EDGE_INSET}
        finally:
            page.evaluate("()=>document.getElementById('exr-x11-private-calibration')?.remove()")
            self.paint(page)

    def at(self, x, y):
        l, t, r, b = self.certified
        required(type(x) is int and type(y) is int and l <= x < r and t <= y < b,
                 "native-pointer-outside-verified-viewport")
        ox, oy = self.origin
        return ox+x, oy+y

    def verify_plan_points(self, batches):
        # Fail before any review input, not halfway through replay. Coordinates
        # remain viewport CSS px; the crop origin is published in the receipt.
        for batch in batches:
            for action in batch["actions"]:
                for x, y in (("x", "y"), ("to_x", "to_y")):
                    if x in action:
                        self.at(action[x], action[y])

    def input(self, *cmd):
        self.guard()
        # No --window flag: xdotool generates XTEST events delivered by the
        # server through normal physical-focus routing, not XSendEvent or CDP.
        self.xdo(*cmd)

    def pointer(self):
        return dict(m.split("=", 1) for m in self.xdo("getmouselocation", "--shell").splitlines() if "=" in m)

    def point(self, x, y):
        sx, sy = self.at(x, y)
        self.input("mousemove", sx, sy)
        location = self.pointer()
        required(location.get("X") == str(sx) and location.get("Y") == str(sy) and location.get("SCREEN") == "0",
                 "native-pointer-did-not-reach-calibrated-coordinate")

    def execute(self, page, action, normalize):
        self.guard(page)
        op = action["op"]
        required(op in NATIVE_OPS, "unsupported-native-operation")
        if op == "key":
            self.input(*key_events(normalize(action["key"])))
        elif op in ("move", "click", "drag"):
            x, y = action["x"], action["y"]
            b = BUTTON[action.get("button", "left")]
            if op == "move":
                pos = self.pointer()
                ox, oy = self.origin
                l, t, r, b = self.certified
                px, py = int(pos.get("X", "-1"))-ox, int(pos.get("Y", "-1"))-oy
                steps = action.get("steps", 1)
                if pos.get("SCREEN") == "0" and l <= px < r and t <= py < b:
                    for step in range(1, steps):
                        self.point(round(px+(x-px)*step/steps), round(py+(y-py)*step/steps))
                        time.sleep(.01)
                self.point(x, y)
            else:
                self.point(x, y)
                if op == "click":
                    shift = action.get("modifiers") == ["Shift"]
                    self.input(*(["keydown", "Shift_L"] if shift else []), "click",
                                "--repeat", action.get("count", 1), "--delay", "95", b,
                                *(["keyup", "Shift_L"] if shift else []))
                else:
                    steps = action.get("steps", 8)
                    self.at(action["to_x"], action["to_y"])
                    self.input("mousedown", b)
                    try:
                        for step in range(1, steps + 1):
                            self.point(round(x+(action["to_x"]-x)*step/steps),
                                       round(y+(action["to_y"]-y)*step/steps))
                            time.sleep(.012)
                    finally:
                        # If ownership was lost, never release into an unknown
                        # window: the failure closes the dedicated Xvfb server.
                        self.input("mouseup", b)
        # Check both real X11 focus and the exact document after every action.
        self.guard(page)

    def positive_control(self, page, size):
        # An about:blank tab in the exact launched browser: no editor content
        # or keyboard state is touched by the physical positive control.
        required(page.url == "about:blank", "native-positive-control-not-disposable")
        page.set_content("""<!doctype html><title>Disposable X11 control</title>
<input aria-label="Native input probe" style="position:fixed;top:80px;left:80px;width:120px;height:32px">
<script>const p=document.querySelector('input');window.events=[];
for(const t of ['pointermove','pointerdown','pointerup','keydown','keyup'])
 p.addEventListener(t,e=>events.push([t,e.isTrusted,e.clientX??null,e.clientY??null,e.key??null,e.shiftKey]));</script>""")
        self.calibrate(page, size)
        self.point(105, 97)
        self.execute(page, {"op": "click", "x": 123, "y": 96}, str)
        self.execute(page, {"op": "key", "key": "Shift+q"}, str)
        self.execute(page, {"op": "key", "key": "q"}, str)
        actual = page.evaluate("()=>[document.querySelector('input').value,window.events]")
        value, events = actual
        required(value == "Qq" and all(e[1] for e in events)
                 and ["pointermove", True, 105, 97, None, False] in events
                 and ["pointerdown", True, 123, 96, None, False] in events
                 and ["pointerup", True, 123, 96, None, False] in events
                 and ["keydown", True, None, None, "Q", True] in events
                 and ["keyup", True, None, None, "Q", True] in events
                 and ["keydown", True, None, None, "q", False] in events
                 and ["keyup", True, None, None, "q", False] in events,
                 "native-trusted-input-positive-control-failed")
        return {"trustedPointerCoordinates": True, "trustedKeyDownAndUp": True,
                "shiftAndReleaseVerified": True, "harmlessLettersEnteredOnceEach": True}

    def capture(self, page, target):
        # Page and X11 screenshots are sequential. A document can visually
        # commit an OOPIF frame between them, particularly the first PDF paint.
        # Re-observe the SAME capture only, before writing either image. No
        # keyboard or mouse, no widened tolerance/crop, and never a retry of
        # the action that preceded this receipt.
        retries = []
        for attempt in range(1, 4):
            self.guard(page)
            view, root = self.view_frame(page), self.root_frame()
            x, y = self.origin
            w, h = self.size
            physical = root.crop((x, y, x+w, y+h))
            rect = self.certified
            try:
                edges = checked_edges(view, physical, rect)
                shot = physical.crop(rect)
                score = agreement(shot, view.crop(rect))
                required(score >= .95, "native-viewport-disagrees-with-page-screenshot")
            except NativeInputBlocked as e:
                if attempt == 3 or str(e) not in ("native-viewport-edge-strip-mismatch",
                                                "native-viewport-disagrees-with-page-screenshot"):
                    raise
                self.guard(page)
                retries.append(str(e))
                self.paint(page)
                continue
            self.guard(page)
            shot.save(target, format="PNG")
            return {"captureTransport": "X11 root crop", "sampleAgreement": round(score, 5),
                    "viewportCrop": describe_crop(rect), "edgeBandAgreement": edges,
                    "captureAttempts": attempt, "captureComparisonRetries": retries}
