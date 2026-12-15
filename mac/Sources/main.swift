import Cocoa
import Carbon
import InputMethodKit
import Security

// Refuse to run if a replacement signature removed isolation or granted networking.
guard let task = SecTaskCreateFromSelf(nil),
      SecTaskCopyValueForEntitlement(task, "com.apple.security.app-sandbox" as CFString, nil) as? Bool == true,
      SecTaskCopyValueForEntitlement(task, "com.apple.security.network.client" as CFString, nil) == nil,
      SecTaskCopyValueForEntitlement(task, "com.apple.security.network.server" as CFString, nil) == nil
else { exit(78) }

let args = CommandLine.arguments

// `DuoType --register` makes macOS aware of the installed bundle so it appears in
// System Settings → Keyboard → Input Sources. It does not turn the input method on.
if args.contains("--register") {
    let url = Bundle.main.bundleURL as CFURL
    let status = TISRegisterInputSource(url)
    print(status == noErr ? "Registered DuoType" : "TISRegisterInputSource failed: \(status)")
    exit(status == noErr ? 0 : 1)
}

// A self-test never reads or prints personal vocabulary.
if args.contains("--selftest") {
    guard let script = Bundle.main.url(forResource: "engine", withExtension: "js"),
          let engine = try? Engine(script: script, store: nil),
          engine.compose("women", before: "明天", force: false).choices.first == "我们"
    else { exit(1) }
    print("Offline sandbox and engine checks passed")
    exit(0)
}

guard let name = Bundle.main.infoDictionary?["InputMethodConnectionName"] as? String,
      let server = IMKServer(name: name, bundleIdentifier: Bundle.main.bundleIdentifier) else {
    exit(1)
}
if args.contains("--check-server") {
    withExtendedLifetime(server) { print("InputMethodKit server initialized") }
    exit(0)
}
_ = Shared.engine   // load the dictionary and model before the first key press
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
withExtendedLifetime(server) { app.run() }
