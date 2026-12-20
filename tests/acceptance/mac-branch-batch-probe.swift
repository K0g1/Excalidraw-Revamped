// Test-only fixed Quartz scripts for an owned, disposable GitHub-hosted Mac Chrome.
// No general key encoder, mouse events, global input observation, prompts or TCC changes.
import AppKit
import CoreGraphics
import Foundation
import Darwin
import Dispatch

func report(_ row: [String: Any]) {
    guard let bytes = try? JSONSerialization.data(withJSONObject: row, options: [.sortedKeys]),
          let line = String(data: bytes, encoding: .utf8) else { exit(2) }
    print(line)
    fflush(stdout)
}

func refuse(_ status: String) -> Never {
    report(["status": status])
    exit(77)
}

let env = ProcessInfo.processInfo.environment
guard env["GITHUB_ACTIONS"] == "true", env["RUNNER_OS"] == "macOS",
      env["RUNNER_ENVIRONMENT"] == "github-hosted", getuid() != 0 else { refuse("REFUSED_RUNNER") }
guard let session = CGSessionCopyCurrentDictionary() as? [String: Any],
      (session[kCGSessionOnConsoleKey] as? NSNumber)?.boolValue == true,
      (session[kCGSessionLoginDoneKey] as? NSNumber)?.boolValue == true,
      CGDisplayIsActive(CGMainDisplayID()) != 0 else { refuse("NO_GUI_SESSION") }
guard CGPreflightPostEventAccess() else { refuse("HID_PERMISSION_DENIED") }

enum Step: String {
    case holdCommand, releaseCommand, holdControl, releaseControl, holdShift, releaseShift
    case rightDown, rightRepeat, rightUp, upDown, upUp, escapeDown, escapeUp, zDown, zUp
    case firstTabDown, firstTabUp
}

let undo: [Step] = [.holdCommand, .zDown, .zUp, .releaseCommand]
let redo: [Step] = [.holdCommand, .holdShift, .zDown, .zUp, .releaseShift, .releaseCommand]
let quickRight: [Step] = [.holdCommand, .rightDown, .rightUp, .releaseCommand]
let quickUp: [Step] = [.holdCommand, .upDown, .upUp, .releaseCommand]

// One advance byte selects the next phase of a fixed finite script. There is
// no key, timing, modifier, count, or target parameter at the input pipe.
let plans: [String: [[Step]]] = [
    "batch": [[.holdCommand], [.rightDown, .rightUp], [.rightDown, .rightUp],
              [.upDown, .upUp], [.releaseCommand]],
    "quick": [[.holdCommand, .rightDown, .rightUp, .releaseCommand]],
    "repeat": [[.holdCommand, .rightDown], [.rightRepeat, .rightRepeat],
               [.rightUp], [.releaseCommand]],
    "escape": [[.holdCommand, .rightDown, .rightUp], [.escapeDown, .escapeUp], [.releaseCommand]],
    // Chrome's native Command+1, while the original Command remains held.
    // The Python witness has verified exactly two tabs and the disposable
    // workspace companion is first. No shortcut is sent to another app.
    "blur": [[.holdCommand, .rightDown, .rightUp], [.firstTabDown, .firstTabUp], [.releaseCommand]],
    "pane": [[.holdCommand, .rightDown, .rightUp], [.releaseCommand]],
    "secondary": [[.holdCommand, .rightDown, .rightUp], [.upDown, .upUp], [.releaseCommand]],
    "connector": [[.holdCommand, .holdControl, .rightDown, .rightUp], [.releaseControl, .releaseCommand]],
    // Both gestures or the immediate Undo are one uninterrupted native phase.
    // No external observation/ack or app readiness handshake between actions.
    "rapid": [quickRight + quickUp, undo, undo, redo, redo],
    "immediate-undo": [quickRight + undo, redo]
]
let args = Array(CommandLine.arguments.dropFirst())
guard args.count == 3, let phases = plans[args[0]], let pid = Int32(args[1]),
      pid > 1, args[2].hasPrefix("/") else { refuse("PROBE_ARGUMENTS_INVALID") }
let exe = URL(fileURLWithPath: args[2]).resolvingSymlinksInPath().standardizedFileURL.path
let browsers = ["/Chromium.app/Contents/MacOS/Chromium",
                "/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
                "/Google Chrome.app/Contents/MacOS/Google Chrome"]
guard browsers.contains(where: { exe.hasSuffix($0) }) else { refuse("FOREGROUND_REFUSED") }

func isOwned(_ app: NSRunningApplication?) -> Bool {
    guard let app, app.processIdentifier == pid, !app.isTerminated, let url = app.executableURL else { return false }
    return url.resolvingSymlinksInPath().standardizedFileURL.path == exe
}
func isForeground() -> Bool { isOwned(NSWorkspace.shared.frontmostApplication) }
guard isOwned(NSRunningApplication(processIdentifier: pid)), isForeground(),
      let source = CGEventSource(stateID: .hidSystemState) else { refuse("FOREGROUND_REFUSED") }

var command = false, control = false, shift = false, right = false, up = false, escape = false, z = false, one = false

func post(_ step: Step) -> [String: Any]? {
    guard isForeground() else { return nil }
    let vk: CGKeyCode, pressed: Bool, modifier: Bool
    switch step {
    case .holdCommand, .releaseCommand:
        vk = 0x37; pressed = step == .holdCommand; modifier = true
    case .holdControl, .releaseControl:
        vk = 0x3b; pressed = step == .holdControl; modifier = true
    case .holdShift, .releaseShift:
        vk = 0x38; pressed = step == .holdShift; modifier = true
    case .rightDown, .rightRepeat, .rightUp:
        vk = 0x7c; pressed = step != .rightUp; modifier = false
    case .upDown, .upUp:
        vk = 0x7e; pressed = step == .upDown; modifier = false
    case .escapeDown, .escapeUp:
        vk = 0x35; pressed = step == .escapeDown; modifier = false
    case .zDown, .zUp:
        vk = 0x06; pressed = step == .zDown; modifier = false
    case .firstTabDown, .firstTabUp:
        vk = 0x12; pressed = step == .firstTabDown; modifier = false
    }
    guard let event = CGEvent(keyboardEventSource: source, virtualKey: vk, keyDown: pressed),
          isForeground() else { return nil }
    if modifier { event.type = .flagsChanged }
    switch step {
    case .holdCommand, .releaseCommand: command = pressed
    case .holdControl, .releaseControl: control = pressed
    case .holdShift, .releaseShift: shift = pressed
    case .rightDown, .rightUp: right = pressed
    case .upDown, .upUp: up = pressed
    case .escapeDown, .escapeUp: escape = pressed
    case .zDown, .zUp: z = pressed
    case .firstTabDown, .firstTabUp: one = pressed
    case .rightRepeat: break
    }
    var flags: CGEventFlags = []
    if command { flags.insert(.maskCommand) }
    if control { flags.insert(.maskControl) }
    if shift { flags.insert(.maskShift) }
    event.flags = flags
    if step == .rightRepeat {
        event.setIntegerValueField(.keyboardEventAutorepeat, value: 1)
    }
    event.post(tap: .cghidEventTap)
    return ["event": step.rawValue, "virtualKey": Int(vk), "modifiers": modifier,
            "down": pressed, "repeat": step == .rightRepeat, "command": command, "control": control, "shift": shift]
}

// EOF, deadline, or caller error is never permission to post to a new app.
// Release only tracked held keys and only while this exact Chrome is foreground.
func cleanKnownKeys() -> Bool {
    for step in [right ? Step.rightUp : nil, up ? .upUp : nil, escape ? .escapeUp : nil, z ? .zUp : nil,
                 one ? .firstTabUp : nil, shift ? .releaseShift : nil, control ? .releaseControl : nil].compactMap({ $0 }) {
        if post(step) == nil { return false }
    }
    if command {
        // An aborted caller must never commit a still-held draft simply by
        // releasing Command during cleanup. Escape is scoped to owned Chrome.
        for step in [Step.escapeDown, .escapeUp, .releaseCommand] {
            if post(step) == nil { return false }
        }
    }
    return !(command || control || shift || right || up || escape || z || one)
}
func advance() -> Bool {
    var descriptor = pollfd(fd: STDIN_FILENO, events: Int16(POLLIN), revents: 0)
    // Bounded even if the Python orchestrator independently crashes or stalls.
    guard Darwin.poll(&descriptor, 1, 12000) == 1 else { return false }
    var token: UInt8 = 0
    return Darwin.read(STDIN_FILENO, &token, 1) == 1 && token == 10
}

report(["status": "READY", "plan": args[0], "phases": phases.count, "tap": "cghidEventTap",
        "exactExecutableAndPID": true])
for (i, phase) in phases.enumerated() {
    guard advance() else {
        report(["status": "HANDSHAKE_ABORTED", "knownKeysReleased": cleanKnownKeys()])
        exit(2)
    }
    var observed: [[String: Any]] = []
    let start = DispatchTime.now().uptimeNanoseconds
    let tight = i == 0 && (args[0] == "rapid" || args[0] == "immediate-undo")
    let delay = tight ? 0.006 : 0.018
    for step in phase {
        let beforePost = DispatchTime.now().uptimeNanoseconds
        guard var result = post(step) else {
            report(["status": "FOREGROUND_LOST", "phase": i, "knownKeysReleased": cleanKnownKeys()])
            exit(77)
        }
        result["phaseOffsetMs"] = Double(beforePost - start) / 1_000_000
        observed.append(result)
        Thread.sleep(forTimeInterval: delay)
    }
    report(["status": "POSTED", "phase": i, "tap": "cghidEventTap", "events": observed,
            "nominalInterEventMs": delay * 1000, "exactExecutableAndPID": true])
}
guard !(command || control || shift || right || up || escape || z || one) else {
    report(["status": "SCRIPT_LEFT_KEYS_HELD", "knownKeysReleased": cleanKnownKeys()])
    exit(2)
}
report(["status": "DONE", "knownKeysReleased": true])
