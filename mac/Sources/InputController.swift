import Cocoa
import InputMethodKit
import Carbon

/// Process-wide state shared by every text field's controller.
enum Shared {
    static let storeURL: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("DuoType", isDirectory: true).appendingPathComponent("profile.duotype")
    }()

    static let engine: Engine = {
        guard let script = Bundle.main.url(forResource: "engine", withExtension: "js"),
              let engine = try? Engine(script: script, store: Vault(url: storeURL)) else { exit(1) }
        return engine
    }()

    static let panel = CandidatePanel()
}

/// Maps a key event to DuoType's key model.
enum KeyMapper {
    static func map(_ event: NSEvent) -> KeyInput {
        let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
        if flags.contains(.command) || flags.contains(.control) { return .other }
        let alt = flags.contains(.option)
        switch event.keyCode {
        case 49: return .space(shift: flags.contains(.shift))
        case 36, 76: return .enter
        case 53: return .escape
        case 51: return .backspace
        case 48: return .tab
        case 123: return .left(alt: alt)
        case 124: return .right(alt: alt)
        case 125: return .down
        case 126: return .up
        case 116: return .pageUp
        case 121: return .pageDown
        case 122: return .function(1)
        case 120: return .function(2)
        case 99: return .function(3)
        case 118: return .function(4)
        case 96: return .function(5)
        case 97: return .function(6)
        case 98: return .function(7)
        case 100: return .function(8)
        case 101: return .function(9)
        case 109: return .function(10)
        case 103: return .function(11)
        case 111: return .function(12)
        case 117, 115, 119: return .other   // forward delete, home, end
        default: break
        }
        if alt { return .other }   // Option types special characters; leave those to the app
        guard let chars = event.characters, !chars.isEmpty,
              chars.unicodeScalars.allSatisfy({ $0.value >= 0x20 && $0.value < 0x7f }) else { return .other }
        return .text(chars, numpad: flags.contains(.numericPad))
    }
}

/// Talks to the app's text field through InputMethodKit.
final class ClientAdapter: TextClient {
    weak var client: (IMKTextInput & NSObjectProtocol)?
    private static let noRange = NSRange(location: NSNotFound, length: NSNotFound)

    private var insertionPoint: Int? {
        guard let client else { return nil }
        let marked = client.markedRange()
        if marked.location != NSNotFound && marked.length > 0 { return marked.location }
        let selected = client.selectedRange()
        return selected.location == NSNotFound ? nil : selected.location
    }

    func textBeforeCursor(maxLength: Int) -> String? {
        guard let client, let end = insertionPoint else { return nil }
        if end == 0 { return "" }
        let start = max(0, end - maxLength)
        return client.attributedSubstring(from: NSRange(location: start, length: end - start))?.string
    }

    func setMarkedText(_ text: String, caret: Int) {
        guard let client else { return }
        let attributes: [NSAttributedString.Key: Any] = [.underlineStyle: NSUnderlineStyle.single.rawValue]
        let marked = NSAttributedString(string: text, attributes: attributes)
        let position = (String(text.prefix(caret)) as NSString).length
        client.setMarkedText(marked, selectionRange: NSRange(location: position, length: 0), replacementRange: Self.noRange)
    }

    func commitText(_ text: String) {
        client?.insertText(text, replacementRange: Self.noRange)
    }

    func replaceTextBeforeCursor(expected: String, withMarked marked: String) -> Bool {
        guard let client, let end = insertionPoint else { return false }
        let length = (expected as NSString).length
        guard end >= length else { return false }
        let range = NSRange(location: end - length, length: length)
        guard client.attributedSubstring(from: range)?.string == expected else { return false }
        let text = NSAttributedString(string: marked, attributes: [.underlineStyle: NSUnderlineStyle.single.rawValue])
        client.setMarkedText(text, selectionRange: NSRange(location: (marked as NSString).length, length: 0), replacementRange: range)
        return true
    }

    /// The line rectangle at the start of the composition, in screen coordinates.
    func caretRect() -> NSRect {
        var rect = NSRect.zero
        client?.attributes(forCharacterIndex: 0, lineHeightRectangle: &rect)
        return rect
    }
}

@objc(DuoTypeInputController)
final class InputController: IMKInputController {
    private let adapter = ClientAdapter()
    private lazy var composer: Composer = {
        let c = Composer(engine: Shared.engine)
        c.client = adapter
        c.secureInput = { IsSecureEventInputEnabled() }
        c.onChange = { [weak self] in self?.refreshPanel() }
        return c
    }()

    override init!(server: IMKServer!, delegate: Any!, client inputClient: Any!) {
        super.init(server: server, delegate: delegate, client: inputClient)
        adapter.client = inputClient as? (IMKTextInput & NSObjectProtocol)
    }

    override func recognizedEvents(_ sender: Any!) -> Int {
        Int(NSEvent.EventTypeMask.keyDown.rawValue)
    }

    override func handle(_ event: NSEvent!, client sender: Any!) -> Bool {
        // Check before reading characters, requesting context or mapping shortcuts.
        guard !IsSecureEventInputEnabled(), let event, event.type == .keyDown,
              let c = sender as? (IMKTextInput & NSObjectProtocol) else { composer.reset(); return false }
        if adapter.client !== c { composer.reset(); adapter.client = c }
        return composer.handle(KeyMapper.map(event))
    }

    override func activateServer(_ sender: Any!) {
        super.activateServer(sender)
        adapter.client = sender as? (IMKTextInput & NSObjectProtocol)
        composer.reset()
    }

    override func deactivateServer(_ sender: Any!) {
        if let c = sender as? (IMKTextInput & NSObjectProtocol), c === adapter.client {
            composer.commitRaw()
        }
        composer.reset()
        adapter.client = nil
        Shared.panel.hide()
        super.deactivateServer(sender)
    }

    override func commitComposition(_ sender: Any!) {
        guard let c = sender as? (IMKTextInput & NSObjectProtocol), adapter.client === c else {
            composer.reset(); return
        }
        composer.commitRaw()
    }

    private func refreshPanel() {
        guard composer.isComposing, !IsSecureEventInputEnabled() else { Shared.panel.hide(); return }
        let model = CandidateModel(items: composer.visible, highlighted: composer.highlighted, note: Shared.engine.privateMode ? "隐私模式  " + composer.note : composer.note,
                                   page: composer.page, pages: composer.pageCount, expanded: composer.expanded)
        Shared.panel.onPick = { [weak self] i in self?.composer.pick(visibleIndex: i) }
        Shared.panel.show(model, near: adapter.caretRect())
    }

    // MARK: - Menu

    override func menu() -> NSMenu! {
        let engine = Shared.engine
        let menu = NSMenu(title: "DuoType")
        func add(_ title: String, _ action: Selector, on: Bool = false, tag: Int = 0, key: String = "") {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: "")
            item.state = on ? .on : .off
            item.tag = tag
            if !key.isEmpty { item.title = "\(title)　\(key)" }
            menu.addItem(item)
        }
        let language = engine.prefString("language")
        add("智能混输", #selector(setLanguage(_:)), on: language == "auto", tag: 0)
        add("中文优先", #selector(setLanguage(_:)), on: language == "zh", tag: 1)
        add("纯英文", #selector(setLanguage(_:)), on: language == "en", tag: 2, key: engine.prefString("toggle"))
        menu.addItem(.separator())
        add("人名优先", #selector(toggleNames(_:)), on: engine.prefBool("name"), key: engine.prefString("names"))
        add("编程模式", #selector(toggleCode(_:)), on: engine.prefBool("code"), key: engine.prefString("program"))
        menu.addItem(.separator())
        let marks = engine.prefString("marks")
        add("自动标点", #selector(setMarks(_:)), on: marks == "auto", tag: 0)
        add("中文标点", #selector(setMarks(_:)), on: marks == "zh", tag: 1)
        add("英文标点", #selector(setMarks(_:)), on: marks == "en", tag: 2)
        menu.addItem(.separator())
        add("模糊拼音", #selector(toggleFuzzy(_:)), on: engine.prefBool("fuzzy"))
        add("自动纠错", #selector(toggleCorrection(_:)), on: engine.prefBool("correction"))
        if !engine.storageUnavailable {
            add("隐私模式（本次运行）", #selector(togglePrivate(_:)), on: engine.privateMode)
        } else {
            menu.addItem(NSMenuItem(title: "加密存储不可用 · 已暂停保存", action: nil, keyEquivalent: ""))
        }
        if !engine.privateMode && !engine.storageUnavailable {
            add("学习选词", #selector(toggleLearn(_:)), on: engine.prefBool("learn"))
            menu.addItem(.separator())
            add("添加个人词条…", #selector(addPhrase(_:)))
            add("导入个人词库…", #selector(importDictionary(_:)))
            add("导出个人词库…", #selector(exportDictionary(_:)))
            add("清空个人词库…", #selector(clearDictionary(_:)))
        }
        add("在访达中显示数据", #selector(revealData(_:)))
        menu.addItem(.separator())
        add("关于 DuoType", #selector(about(_:)))
        return menu
    }

    /// InputMethodKit passes the menu item inside a dictionary.
    private func item(_ sender: Any?) -> NSMenuItem? {
        if let item = sender as? NSMenuItem { return item }
        return (sender as? [String: Any])?[kIMKCommandMenuItemName] as? NSMenuItem
    }

    private func setAndRefresh(_ name: String, _ value: Any) {
        composer.commitRaw()
        Shared.engine.setPref(name, value)
    }

    @objc func setLanguage(_ sender: Any?) {
        setAndRefresh("language", ["auto", "zh", "en"][max(0, min(2, item(sender)?.tag ?? 0))])
    }
    @objc func setMarks(_ sender: Any?) {
        setAndRefresh("marks", ["auto", "zh", "en"][max(0, min(2, item(sender)?.tag ?? 0))])
    }
    @objc func toggleNames(_ sender: Any?) { setAndRefresh("name", !Shared.engine.prefBool("name")) }
    @objc func toggleCode(_ sender: Any?) { setAndRefresh("code", !Shared.engine.prefBool("code")) }
    @objc func toggleFuzzy(_ sender: Any?) { setAndRefresh("fuzzy", !Shared.engine.prefBool("fuzzy")) }
    @objc func toggleCorrection(_ sender: Any?) { setAndRefresh("correction", !Shared.engine.prefBool("correction")) }
    @objc func togglePrivate(_ sender: Any?) {
        composer.commitRaw()
        composer.reset()
        Shared.engine.setPrivate(!Shared.engine.privateMode)
    }

    @objc func toggleLearn(_ sender: Any?) { setAndRefresh("learn", !Shared.engine.prefBool("learn")) }

    private func alert(_ title: String, _ text: String = "") {
        NSApp.activate(ignoringOtherApps: true)
        let a = NSAlert()
        a.messageText = title
        a.informativeText = text
        a.runModal()
    }

    @objc func addPhrase(_ sender: Any?) {
        guard !Shared.engine.privateMode, !Shared.engine.storageUnavailable else { return }
        composer.commitRaw()
        NSApp.activate(ignoringOtherApps: true)
        let a = NSAlert()
        a.messageText = "添加个人词条"
        a.informativeText = "输入简拼和词句。以后输入简拼按空格，或输入开头几个字母按 F9 补全。"
        let key = NSTextField(frame: NSRect(x: 0, y: 30, width: 280, height: 24))
        key.placeholderString = "简拼，例如 bwcyx"
        let value = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        value.placeholderString = "词句，例如 帮我 check 一下"
        let box = NSView(frame: NSRect(x: 0, y: 0, width: 280, height: 54))
        box.addSubview(key); box.addSubview(value)
        a.accessoryView = box
        a.addButton(withTitle: "保存")
        a.addButton(withTitle: "取消")
        a.window.initialFirstResponder = key
        guard a.runModal() == .alertFirstButtonReturn else { return }
        do {
            let saved = try Shared.engine.pin(key: key.stringValue, value: value.stringValue)
            alert("已保存词条", saved)
        } catch {
            alert("没有保存", "请检查词条格式和加密存储权限。")
        }
    }

    @objc func importDictionary(_ sender: Any?) {
        guard !Shared.engine.privateMode, !Shared.engine.storageUnavailable else { return }
        composer.commitRaw()
        NSApp.activate(ignoringOtherApps: true)
        let a = NSAlert()
        a.messageText = "合并本机词库？"
        a.informativeText = "从数据目录导入 import.json（如有），否则读取本机加密备份 words.duotype。同名词条将被覆盖。请只使用可信文件。"
        a.addButton(withTitle: "导入")
        a.addButton(withTitle: "取消")
        guard a.runModal() == .alertFirstButtonReturn else { return }
        do {
            let n = try Shared.engine.restore()
            alert("已导入 \(n) 条", "如使用明文 import.json，请手动移除原文件。")
        } catch { alert("导入失败", "请检查本机文件和钥匙串权限。") }
    }

    @objc func exportDictionary(_ sender: Any?) {
        guard !Shared.engine.privateMode, !Shared.engine.storageUnavailable else { return }
        composer.commitRaw()
        NSApp.activate(ignoringOtherApps: true)
        let a = NSAlert()
        a.messageText = "保存本机加密备份？"
        a.informativeText = "将替换数据目录中的 words.duotype，恢复时需要本机钥匙串中的原密钥。"
        a.addButton(withTitle: "备份")
        a.addButton(withTitle: "取消")
        guard a.runModal() == .alertFirstButtonReturn else { return }
        do { try Shared.engine.backup(); alert("已保存加密备份") }
        catch { alert("无法保存加密备份") }
    }

    @objc func clearDictionary(_ sender: Any?) {
        guard !Shared.engine.privateMode, !Shared.engine.storageUnavailable else { return }
        composer.commitRaw()
        NSApp.activate(ignoringOtherApps: true)
        let a = NSAlert()
        a.messageText = "清空个人词库？"
        a.informativeText = "将删除全部 \(Shared.engine.entryCount) 条个人词条和语境记录，无法撤销。已有的加密备份将保留。"
        a.alertStyle = .warning
        a.addButton(withTitle: "清空")
        a.addButton(withTitle: "取消")
        if a.runModal() == .alertFirstButtonReturn { Shared.engine.clearDictionary() }
    }

    @objc func revealData(_ sender: Any?) {
        let folder = Shared.storeURL.deletingLastPathComponent()
        NSWorkspace.shared.activateFileViewerSelecting([folder])
    }

    @objc func about(_ sender: Any?) {
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
        alert("DuoType \(version)", "中英混合输入法 macOS 版。与浏览器版使用同一套本地引擎和语言模型，输入内容只在本机处理。\n个人词库：\(Shared.storeURL.path)")
    }
}
