"""Low-level QA transport tests; intentionally never open a display or a user browser."""
import importlib.util
from io import BytesIO
from pathlib import Path
import unittest
from unittest import mock

from PIL import Image

ROOT = Path(__file__).resolve().parent / "acceptance"


def module(file):
    spec = importlib.util.spec_from_file_location(file, ROOT / file)
    out = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(out)
    return out


X11 = module("visual-x11.py")
V = module("v081-visual-session.py")


class TransportTests(unittest.TestCase):
    def test_uses_balanced_native_keysyms_and_disallows_arbitrary_commands(self):
        expected = ["keydown", "Control_L", "keydown", "Alt_L", "keydown", "Left", "keyup", "Left",
                    "keyup", "Alt_L", "keyup", "Control_L"]
        self.assertEqual(X11.key_events(V.key_chord("Mod+Alt+ArrowLeft")), expected)
        self.assertEqual(X11.key_events(V.key_chord("Alt+Shift+u")),
                         ["keydown", "Alt_L", "keydown", "Shift_L", "keydown", "u", "keyup", "u",
                          "keyup", "Shift_L", "keyup", "Alt_L"])
        self.assertEqual(X11.key_events(V.key_chord("Space")), ["keydown", "space", "keyup", "space"])
        for raw in ("Mod+l", "Alt+Tab", "Mod+Shift+Escape", "q;echo", "--window", "Alt+F4"):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                V.key_chord(raw)
        for raw in ("keydown", "xdotool", "--window", "Control+Control+a", "Super_L+a"):
            with self.subTest(raw=raw), self.assertRaises(X11.NativeInputBlocked):
                X11.key_events(raw)

    def test_non_hosted_mode_never_starts_xvfb_or_a_browser(self):
        desk = X11.Desktop("/dev/null", "/usr/bin/false", "/dev/null")
        with mock.patch.object(X11, "hosted_only", return_value=False), mock.patch.object(X11.subprocess, "Popen") as boot:
            with self.assertRaisesRegex(X11.NativeInputBlocked, "requires-disposable"):
                desk.__enter__()
            boot.assert_not_called()

    def test_input_checks_window_first_and_never_uses_xsendevent_targeting(self):
        desk = X11.Desktop("/dev/null", "/usr/bin/false", "/dev/null")
        actions = []
        desk.xdo = lambda *cmd: actions.append(cmd)
        desk.guard = mock.Mock(side_effect=X11.NativeInputBlocked("native-chrome-window-changed"))
        with self.assertRaisesRegex(X11.NativeInputBlocked, "window-changed"):
            desk.input("mousemove", 10, 27)
        self.assertEqual(actions, [])
        desk.guard.side_effect = None
        desk.input("mousemove", 10, 27)
        self.assertEqual(actions, [("mousemove", 10, 27)])

    def test_current_action_types_fit_the_native_plan_but_wheel_and_resize_are_rejected(self):
        actions = [{"op": "move", "x": 7, "y": 9, "steps": 12},
                   {"op": "click", "x": 33, "y": 4, "modifiers": ["Shift"]},
                   {"op": "drag", "x": 2, "y": 2, "to_x": 100, "to_y": 80},
                   {"op": "key", "key": "Alt+Shift+u"}, {"op": "screenshot"}]
        for action in actions:
            V.validate_action(action, V.SIZE)
        def plan(rows):
            return {"profiles": {"fresh": [{"actions": rows}], "upgraded": []}}
        X11.require_native_plan(plan(actions))
        for extra in ({"op": "wheel", "x": 44, "y": 44, "delta_x": 0, "delta_y": 300},
                      {"op": "resize", "width": 560, "height": 620}):
            V.validate_action(extra, V.SIZE)
            with self.assertRaisesRegex(X11.NativeInputBlocked, "unsupported-native-operation"):
                X11.require_native_plan(plan([*actions, extra]))

    def test_click_and_key_use_only_native_commands_and_balance_shift(self):
        desk = X11.Desktop("/dev/null", "/usr/bin/false", "/dev/null")
        desk.guard, desk.input, desk.point = mock.Mock(), mock.Mock(), mock.Mock()
        page = object()  # no keyboard or mouse surface to fall back to
        desk.execute(page, {"op": "click", "x": 11, "y": 20, "modifiers": ["Shift"]}, V.key_chord)
        desk.point.assert_called_once_with(11, 20)
        desk.input.assert_called_once_with("keydown", "Shift_L", "click", "--repeat", 1,
                                           "--delay", "95", "1", "keyup", "Shift_L")
        desk.input.reset_mock()
        desk.execute(page, {"op": "key", "key": "Shift+Tab"}, V.key_chord)
        desk.input.assert_called_once_with("keydown", "Shift_L", "keydown", "Tab", "keyup", "Tab", "keyup", "Shift_L")
        self.assertEqual(desk.guard.call_args_list, [mock.call(page)]*4)

    def test_an_interrupted_drag_releases_our_button_or_blocks(self):
        desk = X11.Desktop("/dev/null", "/usr/bin/false", "/dev/null")
        desk.guard, desk.input = mock.Mock(), mock.Mock()
        desk.size, desk.origin = (110, 85), (20, 31)
        desk.certified = (0, 0, 110, 85)
        desk.point = mock.Mock(side_effect=[None, X11.NativeInputBlocked("native-window-geometry-changed")])
        with self.assertRaisesRegex(X11.NativeInputBlocked, "geometry"):
            desk.execute(object(), {"op":"drag", "x": 4, "y": 5, "to_x": 20, "to_y": 20}, V.key_chord)
        self.assertEqual(desk.input.call_args_list, [mock.call("mousedown", "1"), mock.call("mouseup", "1")])

    def test_capture_can_reobserve_pdf_edge_race_without_replaying_input(self):
        desk = X11.Desktop("/dev/null", "/usr/bin/false", "/dev/null")
        desk.size, desk.origin, desk.certified = (150, 93), (0, 0), (0, 0, 150, 93)
        desk.guard, desk.paint, desk.input = mock.Mock(), mock.Mock(), mock.Mock()
        visible = Image.new("RGB", (150,93), (247,246,251))
        late = visible.copy()
        late.paste((12,14,20), (130,0,150,93))
        desk.view_frame = mock.Mock(return_value=visible)
        desk.root_frame = mock.Mock(side_effect=[late, visible])
        target = BytesIO()
        receipt = desk.capture(object(), target)
        self.assertEqual(receipt["captureAttempts"], 2)
        self.assertEqual(receipt["captureComparisonRetries"], ["native-viewport-edge-strip-mismatch"])
        self.assertEqual(Image.open(target).tobytes(), visible.tobytes())
        desk.paint.assert_called_once()
        desk.input.assert_not_called()

        desk.root_frame = mock.Mock(return_value=late)
        target = BytesIO()
        with self.assertRaisesRegex(X11.NativeInputBlocked, "edge-strip-mismatch"):
            desk.capture(object(), target)
        self.assertEqual(target.getvalue(), b"")
        self.assertEqual(desk.root_frame.call_count,3)
        desk.input.assert_not_called()

    def test_dense_edge_bands_find_and_remove_thin_browser_chrome(self):
        view = Image.new("RGB", (150, 93), (248, 249, 252))
        clipped = view.copy()
        clipped.paste((100, 120, 160), (0, 0, 150, 5))
        clipped.paste((0, 0, 0), (0, 81, 150, 93))
        clipped.paste((40, 60, 70), (148, 0, 150, 93))
        self.assertGreater(X11.agreement(view, view.copy()), .97)
        with self.assertRaisesRegex(X11.NativeInputBlocked, "edge-strip-mismatch"):
            X11.checked_edges(view, clipped, (0, 0, 150, 93))
        self.assertEqual(X11.measured_crop(view, clipped), (0, 5, 148, 81))
        self.assertEqual(X11.checked_edges(view, clipped, (0, 5, 148, 81)),
                         {"top": 1.0, "right": 1.0, "bottom": 1.0, "left": 1.0})
        clipped.paste((0, 0, 0), (0, 62, 150, 93))
        with self.assertRaisesRegex(X11.NativeInputBlocked, "edge-strip-obscured"):
            X11.measured_crop(view, clipped)

    def test_every_corner_is_proven_three_pixels_inside_what_we_export(self):
        rect = (2, 6, 146, 83)
        view = Image.new("RGB", (150, 93), (251, 251, 252))
        loc = X11.corner_locations(rect)
        self.assertEqual(loc, [(5, 9), (125, 9), (125, 71), (5, 71)])
        for (x, y), colors in zip(loc, X11.CORNERS, strict=True):
            for i,color in enumerate(colors):
                view.paste(color, (x+i*6, y, x+(i+1)*6, y+9))
        X11.verify_corners(view, view.copy(), rect)
        for x,y in loc:
            shifted = view.copy()
            shifted.putpixel((x,y), (0, 0, 0))
            with self.assertRaisesRegex(X11.NativeInputBlocked, "corner-witness-clipped"):
                X11.verify_corners(view, shifted, rect)

    def test_native_window_size_uses_measured_viewport_delta_not_chrome_offsets(self):
        desk = X11.Desktop("/dev/null", "/usr/bin/false", "/dev/null")
        desk.bind_window, desk.frame_now, desk.guard = mock.Mock(), mock.Mock(), mock.Mock()
        page, ctx, c = mock.MagicMock(), mock.MagicMock(), mock.MagicMock()
        ctx.new_cdp_session.return_value = c
        page.evaluate.side_effect = [[1800,1168,1], [1500,930], [1500,930,1]]
        bounds = {"windowState":"normal","width":1880,"height":1220}
        c.send.side_effect = [{"windowId":11,"bounds":bounds}, {"bounds":bounds}, {}]
        actual = desk.size_physical_viewport(ctx, page, (1500,930))
        self.assertEqual(actual, {"physicalViewport":[1500,930],"viewportEmulation":False,"outerBoundsAdjustments":1})
        c.send.assert_called_with("Browser.setWindowBounds", {"windowId":11,"bounds":{"width":1580,"height":982}})
        desk.guard.assert_called_once_with(page, frame=False)
        c.detach.assert_called_once()

    def test_uncertified_plan_edges_never_become_native_click_targets(self):
        desk = X11.Desktop("/dev/null", "/usr/bin/false", "/dev/null")
        desk.origin, desk.certified = (41, 57), (2, 6, 148, 81)
        desk.verify_plan_points([{"actions":[{"op":"click","x":90,"y":24}]}])
        self.assertEqual(desk.at(90,24),(131,81))
        with self.assertRaisesRegex(X11.NativeInputBlocked, "outside-verified-viewport"):
            desk.verify_plan_points([{"actions":[{"op":"drag","x":90,"y":24,"to_x":96,"to_y":82}]}])

    def test_calibration_proves_desktop_origin_not_chrome_bar_guesses(self):
        view = Image.new("RGB", (120, 88), (240, 237, 230))
        markers = [(4, 6), (95, 13), (68, 71)]
        for (x, y), colors in zip(markers, X11.MARKERS, strict=True):
            for i, color in enumerate(colors):
                view.paste(color, (x+i*6, y, x+(i+1)*6, y+9))
        desk = Image.new("RGB", (320, 280), (15, 25, 30))
        desk.paste(view, (29, 91))
        self.assertEqual(X11.origin_for(view, desk, markers), (29, 91))
        self.assertEqual(X11.agreement(view, desk.crop((29, 91, 149, 179))), 1)
        x, y = markers[1]
        tile = view.crop((x, y, x+18, y+9))
        double = desk.copy()
        double.paste(tile, (180, 200))
        with self.assertRaisesRegex(X11.NativeInputBlocked, "not-unique"):
            X11.origin_for(view, double, markers)
        different = desk.copy()
        different.paste((240, 237, 230), (29+x, 91+y, 29+x+18, 91+y+9))
        different.paste(tile, (30+x, 91+y))
        with self.assertRaisesRegex(X11.NativeInputBlocked, "non-unit"):
            X11.origin_for(view, different, markers)


if __name__ == "__main__":
    unittest.main()
