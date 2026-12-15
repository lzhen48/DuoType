import Foundation

/// The text field the input method is typing into.
protocol TextClient: AnyObject {
    /// Text to the left of the insertion point (outside any marked text), or nil if the app won't say.
    func textBeforeCursor(maxLength: Int) -> String?
    /// Shows `text` as the underlined composition, with the caret at `caret` characters.
    func setMarkedText(_ text: String, caret: Int)
    /// Inserts `text`, replacing the current composition.
    func commitText(_ text: String)
    /// If the text just left of the cursor equals `expected`, turns it back into the composition `marked`.
    func replaceTextBeforeCursor(expected: String, withMarked marked: String) -> Bool
}

enum KeyInput: Equatable {
    case text(String, numpad: Bool)   // printable ASCII from the key
    case space(shift: Bool)
    case enter, escape, backspace, tab
    case left(alt: Bool), right(alt: Bool), up, down
    case pageUp, pageDown
    case function(Int)
    case other                         // anything the input method leaves to the app
}

/// DuoType's key handling. It follows src/browser-ui.js, with the letters being typed held as
/// marked text instead of plain text in a text box.
final class Composer {
    let engine: Engine
    weak var client: TextClient?
    var secureInput: () -> Bool = { false }
    var onChange: (() -> Void)?

    private(set) var buffer: [Character] = []
    private(set) var caret = 0
    private(set) var comp = Composition()
    private(set) var active = 0
    private(set) var page = 0
    private(set) var expanded = false
    private var force = false
    private var before = ""
    /// What was inserted by the last conversion, for Backspace to undo it.
    private var recent: (inserted: String, raw: String, before: String)?
    /// Recently typed text, used as context when the app can't report the text before the cursor.
    private(set) var tail = ""

    static let punctuation: Set<String> = [",", ".", "!", "?", ";", ":"]
    static let contextLength = 40

    init(engine: Engine) { self.engine = engine }

    var isComposing: Bool { !buffer.isEmpty }
    var raw: String { String(buffer) }
    /// Candidates the user can confirm. With keepEnglish they are hidden until the list is expanded.
    var list: [String] { comp.keepEnglish && !expanded ? [] : comp.choices }
    /// Candidates to show: the confirmable ones, or the optional Chinese readings of an English word.
    var shownList: [String] { comp.choices }
    var pageCount: Int { (shownList.count + 8) / 9 }
    var visible: [String] {
        let start = page * 9
        guard start < shownList.count else { return [] }
        return Array(shownList[start..<min(shownList.count, start + (expanded ? 9 : 3))])
    }
    /// Index of the highlighted candidate within `visible`, or nil when nothing is highlighted.
    var highlighted: Int? {
        if comp.keepEnglish && !expanded { return nil }
        let i = active - page * 9
        return i >= 0 && i < visible.count ? i : nil
    }
    var note: String { comp.note }

    // MARK: - Keys

    /// Returns true when the key was used by the input method.
    func handle(_ key: KeyInput) -> Bool {
        guard !secureInput() else { reset(); return false }
        if case .function(let n) = key, handleFunction("F\(n)") { return true }
        return buffer.isEmpty ? handleIdle(key) : handleComposing(key)
    }

    private func handleFunction(_ name: String) -> Bool {
        if name == engine.prefString("toggle") {
            commitRaw()
            engine.setPref("language", engine.prefString("language") == "en" ? "auto" : "en")
            changed(); return true
        }
        if name == engine.prefString("names") || name == engine.prefString("program") {
            let field = name == engine.prefString("names") ? "name" : "code"
            engine.setPref(field, !engine.prefBool(field))
            if isComposing { resetMenu(); update() } else { changed() }
            return true
        }
        if name == engine.prefString("complete"), isComposing, let entry = comp.completion {
            commitChoice(entry.value, token: entry.key, mark: "", explicit: true)
            return true
        }
        guard isComposing, !shownList.isEmpty else { return false }
        if name == engine.prefString("more") { toggleExpanded(); return true }
        if name == engine.prefString("next") { changePage(page + 1); return true }
        if name == engine.prefString("prev") { changePage(page - 1); return true }
        return false
    }

    private func handleIdle(_ key: KeyInput) -> Bool {
        switch key {
        case .text(let s, _):
            if isLetter(s) && engine.prefString("language") != "en" {
                recent = nil
                engine.forgetUndo()
                before = contextBefore()
                buffer = Array(s); caret = 1
                resetMenu(); update()
                return true
            }
            recent = nil
            if Self.punctuation.contains(s) {
                let mark = engine.marks(s, before: contextBefore())
                if mark != s { insert(mark); return true }
            }
            remember(typed: s)
            return false
        case .backspace:
            if let r = recent, let client, client.replaceTextBeforeCursor(expected: r.inserted, withMarked: r.raw) {
                engine.undo()
                recent = nil
                tail = String(tail.dropLast(r.inserted.count))
                before = r.before
                buffer = Array(r.raw); caret = buffer.count
                resetMenu(); update()
                return true
            }
            recent = nil
            tail = String(tail.dropLast())
            return false
        case .space:
            recent = nil; remember(typed: " "); return false
        case .enter:
            recent = nil; remember(typed: "\n"); return false
        default:
            recent = nil; tail = ""; return false
        }
    }

    private func handleComposing(_ key: KeyInput) -> Bool {
        switch key {
        case .text(let s, let numpad):
            if isLetter(s) {
                buffer.insert(contentsOf: Array(s), at: caret); caret += s.count
                resetMenu(); update(); return true
            }
            // While a word is kept as English (women2026), digits and -/= type themselves until ↓ expands the list.
            if !list.isEmpty {
                if let n = Int(s), (1...9).contains(n) {
                    if engine.prefBool("code") && !expanded { commitRaw(); return false }
                    let index = page * 9 + n - 1
                    if engine.prefString("select") == "digits" || numpad, index < shownList.count {
                        commitChoice(shownList[index], mark: "", explicit: true)
                        return true
                    }
                }
                if (s == "-" || s == "=") && shownList.count > 9 && !(engine.prefBool("code") && !expanded) {
                    changePage(page + (s == "-" ? -1 : 1)); return true
                }
            }
            if Self.punctuation.contains(s) {
                if !list.isEmpty {
                    if engine.prefBool("code") { commitRaw(); return false }
                    commitChoice(list[active], mark: s, explicit: expanded || force)
                } else {
                    let r = raw
                    insert(r + engine.marks(s, before: before + r))
                }
                return true
            }
            commitRaw(); return false

        case .space(let shift):
            if shift { insert(raw + " "); return true }
            if !list.isEmpty && engine.prefString("confirm") == " " {
                commitChoice(list[active], mark: "", explicit: expanded || force)
            } else if comp.autoSpace {
                insert(" " + raw + " ")
            } else {
                insert(raw + " ")
            }
            return true

        case .enter:
            if !list.isEmpty {
                commitChoice(list[active], mark: "", explicit: expanded || force)
                return true
            }
            commitRaw(); return false

        case .escape:
            insert(raw); return true   // 保留原文

        case .backspace:
            guard caret > 0 else { return true }
            buffer.remove(at: caret - 1); caret -= 1
            if buffer.isEmpty { clearComposition(); return true }
            resetMenu(); update(); return true

        case .left(alt: true), .right(alt: true):
            if case .left = key { caret = max(0, caret - 1) } else { caret = min(buffer.count, caret + 1) }
            client?.setMarkedText(raw, caret: caret)
            changed(); return true

        case .left, .right, .up, .down:
            if shownList.isEmpty {
                if comp.canForce, key == .down { force = true; update() }
                return true
            }
            let delta: Int
            switch key {
            case .left: delta = -1
            case .right: delta = 1
            case .down: delta = 3
            default: delta = -3
            }
            if !expanded {
                expanded = true; active = page * 9
            } else if active + delta >= 0 && active + delta < shownList.count {
                active += delta; page = active / 9
            }
            changed(); return true

        case .tab:
            if !shownList.isEmpty && engine.prefString("more") == "Tab" { toggleExpanded() }
            return true

        case .pageUp:
            if engine.prefString("prev") == "PageUp" { changePage(page - 1) }
            return true
        case .pageDown:
            if engine.prefString("next") == "PageDown" { changePage(page + 1) }
            return true

        case .function, .other:
            commitRaw(); return false
        }
    }

    // MARK: - Mouse and focus

    /// Picks the candidate at `index` within `visible`, e.g. after a click in the candidate window.
    func pick(visibleIndex index: Int) {
        guard !secureInput(), index >= 0 && index < visible.count else { reset(); return }
        let i = page * 9 + index
        guard isComposing, i < shownList.count else { return }
        commitChoice(shownList[i], mark: "", explicit: true)
    }

    /// Keeps the typed letters as they are, e.g. when the app takes focus away.
    func commitRaw() {
        guard !secureInput() else { reset(); return }
        guard isComposing else { return }
        insert(raw)
    }

    /// Drops the composition without inserting anything, e.g. when the app already cleared it.
    func reset() {
        buffer = []; caret = 0; comp = Composition(); resetMenu()
        recent = nil; tail = ""; before = ""
        engine.forgetSession()
        changed()
    }

    // MARK: - Internals

    private func isLetter(_ s: String) -> Bool {
        !s.isEmpty && s.unicodeScalars.allSatisfy { ($0.value >= 65 && $0.value <= 90) || ($0.value >= 97 && $0.value <= 122) }
    }

    private func contextBefore() -> String {
        guard !secureInput() else { return "" }
        return client?.textBeforeCursor(maxLength: Self.contextLength) ?? tail
    }

    private func remember(typed s: String) {
        tail = String((tail + s).suffix(Self.contextLength))
    }

    private func resetMenu() { active = 0; page = 0; expanded = false; force = false }

    private func update() {
        comp = engine.compose(raw, before: before, force: force)
        if active >= shownList.count || page * 9 >= shownList.count { active = 0; page = 0 }
        client?.setMarkedText(raw, caret: caret)
        changed()
    }

    private func changed() { onChange?() }

    private func toggleExpanded() {
        expanded.toggle(); active = page * 9; changed()
    }

    private func changePage(_ to: Int) {
        guard to >= 0 && to < pageCount else { return }
        page = to; active = page * 9; expanded = true; changed()
    }

    private func clearComposition() {
        buffer = []; caret = 0; comp = Composition(); resetMenu()
        client?.setMarkedText("", caret: 0)
        changed()
    }

    /// Inserts plain text and ends the composition.
    private func insert(_ text: String) {
        buffer = []; caret = 0; comp = Composition(); resetMenu()
        recent = nil
        client?.commitText(text)
        remember(typed: text)
        changed()
    }

    /// Converts the composition into `value`, learning the choice, as commit() does in the browser.
    private func commitChoice(_ value: String, token: String? = nil, mark: String, explicit: Bool) {
        guard !secureInput() else { reset(); return }
        let prefix = String(buffer.prefix(comp.offset))
        let pending = comp.pending
        var selected = value
        if !pending.isEmpty && value.hasSuffix(pending) { selected = String(value.dropLast(pending.count)) }
        let rawAll = raw
        let context = before
        engine.commit(key: token ?? comp.key, selected: selected, explicit: explicit, before: comp.before)

        if !pending.isEmpty {
            // The trailing initial starts the next word, so keep composing it.
            let text = prefix + selected
            client?.commitText(text)
            remember(typed: text)
            recent = nil
            before = String((context + text).suffix(Self.contextLength))
            buffer = Array(pending); caret = buffer.count
            resetMenu()
            if mark.isEmpty { update() } else { insert(pending + engine.marks(mark, before: pending)) }
            return
        }
        let text = prefix + selected + (mark.isEmpty ? "" : engine.marks(mark, before: selected))
        buffer = []; caret = 0; comp = Composition(); resetMenu()
        client?.commitText(text)
        remember(typed: text)
        recent = (text, rawAll, context)
        changed()
    }
}
