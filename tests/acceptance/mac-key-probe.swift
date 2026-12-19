// Test-only. Never ask for Accessibility access, alter TCC, capture the screen,
// read arbitrary input, or send a key to another application.
import AppKit
import CoreGraphics
import Foundation
import Darwin

func finish(_ status: String, _ code: Int32, _ detail: String = "",
            _ evidence: [String: Any] = [:]) -> Never {
    var row = evidence
    row["status"] = status
    if !detail.isEmpty { row["detail"] = detail }
    if let data = try? JSONSerialization.data(withJSONObject: row, options: [.sortedKeys]),
       let json = String(data: data, encoding: .utf8) {
        print(json)
    }
    exit(code)
}

let env = ProcessInfo.processInfo.environment
guard env["GITHUB_ACTIONS"] == "true", env["RUNNER_OS"] == "macOS",
      env["RUNNER_ENVIRONMENT"] == "github-hosted", getuid() != 0 else {
    finish("REFUSED_RUNNER", 77, "Only the non-root account on a GitHub-hosted macOS runner may run this probe.")
}
guard let session = CGSessionCopyCurrentDictionary() as? [String: Any],
      (session[kCGSessionOnConsoleKey] as? NSNumber)?.boolValue == true,
      (session[kCGSessionLoginDoneKey] as? NSNumber)?.boolValue == true,
      CGDisplayIsActive(CGMainDisplayID()) != 0 else {
    finish("NO_GUI_SESSION", 77, "No active logged-in Quartz console/display. Nothing was posted.")
}
let args = Array(CommandLine.arguments.dropFirst())
// Separate no-post browser checks do not request or imply an HID grant.
// They can verify the logged-in display and exact owned foreground process.
if args == ["browser-preflight"] {
    finish("READY", 0, "", ["guiConsole": true, "noHIDPostingAttempted": true])
}
let browserFocusOnly = ["browser-front", "browser-activate"].contains(args.first ?? "")
if !browserFocusOnly && !CGPreflightPostEventAccess() {
    finish("HID_PERMISSION_DENIED", 77, "Quartz preflight denied event posting. No prompt was requested and nothing was posted.")
}
if args == ["preflight"] {
    finish("READY", 0, "", ["guiConsole": true, "postingPreflight": true])
}

// Hardware virtual key positions from HIToolbox/Events.h. Fixed test
// chords only: no general key encoder, timing, modifier argument, mouse or loop.
let keys: [String: CGKeyCode] = [
    "control": 0x04, "left": 0x7b, "right": 0x7c, "down": 0x7d, "up": 0x7e,
    "legacy-option-shift-w": 0x0d,
    "command-control-left": 0x7b, "command-control-right": 0x7c,
    "command-control-down": 0x7d, "command-control-up": 0x7e,
]
guard args.count == 3, let pid = Int32(args[1]), pid > 1,
      ["front", "activate", "browser-front", "browser-activate"].contains(args[0]) || keys[args[0]] != nil,
      args[2].hasPrefix("/") else {
    finish("PROBE_ARGUMENTS_INVALID", 2)
}
let action = args[0]
let expectedURL = URL(fileURLWithPath: args[2]).resolvingSymlinksInPath().standardizedFileURL
let browserBundles = [
    "/Chromium.app/Contents/MacOS/Chromium",
    "/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "/Google Chrome.app/Contents/MacOS/Google Chrome",
]
guard browserBundles.contains(where: { expectedURL.path.hasSuffix($0) }) else {
    finish("FOREGROUND_REFUSED", 77, "The passed executable is not a recognized Chrome-family app bundle.")
}
func matches(_ app: NSRunningApplication?) -> Bool {
    guard let app = app, app.processIdentifier == pid, !app.isTerminated,
          let url = app.executableURL else { return false }
    return url.resolvingSymlinksInPath().standardizedFileURL.path == expectedURL.path
}
func ownForeground() -> Bool {
    return matches(NSWorkspace.shared.frontmostApplication)
}
guard let ownedApp = NSRunningApplication(processIdentifier: pid), matches(ownedApp) else {
    finish("FOREGROUND_REFUSED", 77, "The exact launched browser PID and executable are not registered with AppKit.")
}
if ["activate", "browser-activate"].contains(action), !ownForeground() {
    // Only the precisely matched, freshly launched test app may be activated.
    // This is not a keyboard event and does not request Accessibility access.
    _ = ownedApp.activate(options: [.activateIgnoringOtherApps])
    for _ in 0..<30 {
        if ownForeground() { break }
        RunLoop.current.run(until: Date().addingTimeInterval(0.05))
    }
}
guard ownForeground() else {
    finish("FOREGROUND_REFUSED", 77, "The exact disposable Chrome instance is not the frontmost app. Nothing was posted.")
}
if ["front", "activate", "browser-front", "browser-activate"].contains(action) {
    finish("FOREGROUND_VERIFIED", 0, "", ["exactExecutableAndPID": true])
}

guard let vk = keys[action],
      let source = CGEventSource(stateID: .hidSystemState),
      let down = CGEvent(keyboardEventSource: source, virtualKey: vk, keyDown: true),
      let up = CGEvent(keyboardEventSource: source, virtualKey: vk, keyDown: false) else {
    finish("HID_EVENT_CONSTRUCTION_FAILED", 2)
}
let flags: CGEventFlags
let modifiers: [String]
switch action {
case "control":
    flags = []; modifiers = []
case "legacy-option-shift-w":
    flags = [.maskAlternate, .maskShift]; modifiers = ["Option", "Shift"]
case "command-control-left", "command-control-right", "command-control-up", "command-control-down":
    flags = [.maskCommand, .maskControl]; modifiers = ["Command", "Control"]
default:
    flags = [.maskCommand, .maskAlternate]; modifiers = ["Command", "Option"]
}
down.flags = flags
up.flags = flags
guard ownForeground() else {
    finish("FOREGROUND_REFUSED", 77, "Focus changed before key-down. Nothing was posted.")
}
down.post(tap: .cghidEventTap)
// Never send a release to another app. No separate modifier hold was posted.
guard ownForeground() else {
    finish("FOREGROUND_LOST_DURING_POST", 77,
           "Focus changed after key-down. A release to a different app was withheld.",
           ["postedEvents": 1])
}
up.post(tap: .cghidEventTap)
finish("POSTED", 0, "", ["exactExecutableAndPID": true, "postedEvents": 2,
                           "tap": "cghidEventTap", "virtualKey": Int(vk), "modifiers": modifiers])
