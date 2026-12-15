import Foundation
import JavaScriptCore

/// One candidate lookup, as returned by `macCompose` in mac/glue.js.
struct Composition {
    var key = ""            // pinyin actually converted (without a kept English prefix or pending initial)
    var offset = 0          // letters at the start that stay English, e.g. "confirm" in confirmshijian
    var pending = ""        // trailing initial kept for the next syllable
    var before = ""         // context the engine used, for learning
    var choices: [String] = []
    var note = ""
    var blocked = false     // the letters follow other text directly, so they are not pinyin
    var tooLong = false
    var autoSpace = false   // an English word after Chinese gets spaces on both sides
    var keepEnglish = false // Chinese readings exist, but Space keeps the English word
    var canForce = false    // no candidates, but a forced pinyin lookup would find some
    var completion: (key: String, value: String)?
}

enum EngineError: Error, CustomStringConvertible {
    case script(String)
    var description: String { if case .script(let s) = self { return s }; return "" }
}

/// Runs the shared DuoType engine (the same JavaScript as the browser build) in JavaScriptCore.
final class Engine {
    private let context: JSContext
    private let vault: Vault?
    private(set) var privateMode = false
    private(set) var storageUnavailable = false
    private var lastError: String?
    private(set) var loaded = 0

    init(script: URL, store: Vault?) throws {
        guard let context = JSContext() else { throw EngineError.script("JavaScriptCore is unavailable") }
        self.context = context
        self.vault = store
        context.exceptionHandler = { [weak self] _, value in
            self?.lastError = value?.toString() ?? "unknown script error"
        }
        // JavaScriptCore has no atob(); the engine uses it when Uint8Array.fromBase64 is missing.
        let atob: @convention(block) (String) -> String = { text in
            guard let data = Data(base64Encoded: text),
                  let s = NSString(data: data, encoding: String.Encoding.isoLatin1.rawValue) else { return "" }
            return s as String
        }
        context.setObject(atob, forKeyedSubscript: "atob" as NSString)
        let save: @convention(block) (String) -> Void = { [weak self] json in self?.write(json) }
        context.setObject(save, forKeyedSubscript: "nativeSave" as NSString)

        let source = try String(contentsOf: script, encoding: .utf8)
        context.evaluateScript(source, withSourceURL: script)
        if let error = lastError { throw EngineError.script(error) }
        do {
            if let text = try store?.load() {
                loaded = Int(call("macLoad", text)?.toInt32() ?? -1)
                if loaded < 0 { throw VaultError.invalid }
            }
        } catch {
            // Never replace unreadable data or mint a replacement key for it.
            storageUnavailable = true
            setPrivate(true)
        }
    }

    @discardableResult
    private func call(_ name: String, _ args: Any...) -> JSValue? {
        lastError = nil
        let result = context.objectForKeyedSubscript(name)?.call(withArguments: args)
        lastError = nil
        if storageUnavailable && !privateMode && name != "macPrivate" { setPrivate(true) }
        return result
    }

    /// Calls a function that reports problems by throwing a Chinese message.
    private func callChecked(_ name: String, _ args: Any...) throws -> JSValue? {
        lastError = nil
        let result = context.objectForKeyedSubscript(name)?.call(withArguments: args)
        if let error = lastError {
            lastError = nil
            throw EngineError.script(error.replacingOccurrences(of: "Error: ", with: ""))
        }
        if storageUnavailable { setPrivate(true); throw VaultError.unavailable }
        return result
    }

    private func write(_ json: String) {
        guard let vault, !privateMode, !storageUnavailable else { return }
        do { try vault.save(json) }
        catch { storageUnavailable = true }
    }

    func forgetSession() { call("macForgetSession") }

    func setPrivate(_ enabled: Bool) {
        let on = enabled || storageUnavailable
        privateMode = call("macPrivate", on)?.toBool() ?? true
    }

    func backup() throws {
        guard let vault, !privateMode, !storageUnavailable else { throw VaultError.unavailable }
        try vault.save(exportDictionary(), backup: true)
    }

    func restore() throws -> Int {
        guard let vault, !privateMode, !storageUnavailable else { throw VaultError.unavailable }
        return try importDictionary(vault.importWords())
    }

    func compose(_ raw: String, before: String, force: Bool) -> Composition {
        var c = Composition(key: raw, before: before)
        guard let d = call("macCompose", raw, before, force)?.toDictionary() as? [String: Any] else { return c }
        c.key = d["key"] as? String ?? raw
        c.offset = (d["offset"] as? NSNumber)?.intValue ?? 0
        c.pending = d["pending"] as? String ?? ""
        c.before = d["before"] as? String ?? before
        c.choices = d["choices"] as? [String] ?? []
        c.note = d["note"] as? String ?? ""
        c.blocked = d["blocked"] as? Bool ?? false
        c.tooLong = d["tooLong"] as? Bool ?? false
        c.autoSpace = d["autoSpace"] as? Bool ?? false
        c.keepEnglish = d["keepEnglish"] as? Bool ?? false
        c.canForce = d["canForce"] as? Bool ?? false
        if let comp = d["completion"] as? [String: Any], let k = comp["key"] as? String, let v = comp["value"] as? String {
            c.completion = (k, v)
        }
        return c
    }

    func commit(key: String, selected: String, explicit: Bool, before: String) {
        call("macCommit", key, selected, explicit, before)
    }
    func undo() { call("macUndo") }
    func forgetUndo() { call("macForget") }
    func marks(_ ch: String, before: String) -> String { call("macMarks", ch, before)?.toString() ?? ch }

    func pref(_ name: String) -> Any? {
        guard let json = call("macPrefs")?.toString(), let data = json.data(using: .utf8),
              let d = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return d[name]
    }
    func prefString(_ name: String) -> String { pref(name) as? String ?? "" }
    func prefBool(_ name: String) -> Bool { pref(name) as? Bool ?? false }
    @discardableResult func setPref(_ name: String, _ value: Any) -> Bool { call("macSetPref", name, value)?.toBool() ?? false }

    var entryCount: Int { Int(call("macCount")?.toInt32() ?? 0) }
    func exportDictionary() -> String { call("macExport")?.toString() ?? "[]" }
    func importDictionary(_ text: String) throws -> Int { Int(try callChecked("macImport", text)?.toInt32() ?? 0) }
    func pin(key: String, value: String) throws -> String { try callChecked("macPin", key, value)?.toString() ?? key }
    func clearDictionary() { call("macClear") }
}
