// Key-by-key tests for the macOS input method, run without installing it.
// Usage: duotype-tests <path to engine.js>
import Foundation
import CryptoKit

/// A text field that behaves like a Cocoa text view: committed text, marked text, caret at the end.
final class FakeField: TextClient {
    var text = ""
    var marked = ""
    var reads = 0
    var reportsContext = true
    func textBeforeCursor(maxLength: Int) -> String? { reads += 1; return reportsContext ? String(text.suffix(maxLength)) : nil }
    func setMarkedText(_ s: String, caret: Int) { marked = s }
    func commitText(_ s: String) { text += s; marked = "" }
    func replaceTextBeforeCursor(expected: String, withMarked raw: String) -> Bool {
        guard reportsContext, text.hasSuffix(expected) else { return false }
        text.removeLast(expected.count); marked = raw; return true
    }
}

let script = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "build/mac/DuoType.app/Contents/Resources/engine.js")
let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
let url = folder.appendingPathComponent("test.duotype")
let testKey = SymmetricKey(size: .bits256)
let store = Vault(url: url) { _ in testKey }

let started = Date()
let engine = try! Engine(script: script, store: store)
print(String(format: "engine loaded in %.2fs", Date().timeIntervalSince(started)))

var passed = 0, failed = 0
func check(_ name: String, _ got: String, _ want: String) {
    if got == want { passed += 1; print("ok   \(name)") }
    else { failed += 1; print("FAIL \(name)\n     got  \(got.debugDescription)\n     want \(want.debugDescription)") }
}

check("learning defaults off", String(engine.prefBool("learn")), "false")
engine.setPref("learn", true)
var field = FakeField()
var composer = Composer(engine: engine)

/// Starts a fresh field with optional existing text, like loading an example in the browser.
func fresh(_ text: String = "") {
    field = FakeField(); field.text = text
    composer = Composer(engine: engine)
    composer.client = field
}

/// Presses a key. Keys the input method doesn't use are typed by the "app", as a real text field would.
func press(_ key: KeyInput) {
    if composer.handle(key) { return }
    switch key {
    case .text(let s, _): field.text += s
    case .space: field.text += " "
    case .enter: field.text += "\n"
    case .backspace: if !field.text.isEmpty { field.text.removeLast() }
    default: break
    }
}

/// Types characters one key at a time. Space is the space bar.
func type(_ s: String) {
    for ch in s { press(ch == " " ? .space(shift: false) : .text(String(ch), numpad: false)) }
}

func shown() -> String { composer.visible.joined(separator: " ") }

// MARK: Documented examples (使用说明.txt and README.md)

fresh(); type("let's confirmshijian "); check("let's confirmshijian + space", field.text, "let's confirm时间")
press(.backspace); check("backspace restores the pinyin", field.marked, "confirmshijian")
press(.text("2", numpad: false)); check("then 2 picks 事件", field.text, "let's confirm事件")

fresh(); type("I think zhege solution henhao "); check("word by word mixed sentence", field.text, "I think 这个 solution 很好")
fresh(); type("Now i am typing in english, xianzaiwoxiangyongzhongwen "); check("English then long pinyin", field.text, "Now i am typing in english, 现在我想用中文")

for (input, want) in [("zhognwen", "中文"), ("workshouji", "work手机"), ("wsm", "为什么"), ("zongwen", "中文"), ("nihaoo", "你好"),
                      ("jintiandewanfanwolaizuonifuzexiwan", "今天的晚饭我来做你负责洗碗"),
                      ("woxiangshuruyigefeichangchangdejuzi", "我想输入一个非常长的句子"), ("zhaogefandazi", "找个饭搭子")] {
    fresh(); type(input + " "); check(input, field.text, want)
}

for (prefix, input, want) in [("童年", "huiyi", "回忆"), ("明天的", "huiyi", "会议"), ("练习", "dazi", "打字"), ("饭", "dazi", "搭子"),
                              ("写个", "dazi", "大字"), ("公司要求每天如实记录加班", "gongshi", "工时"),
                              ("教授在黑板上写下了一条数学", "gongshi", "公式"), ("发邮件之前别忘了检查", "fujian", "附件"),
                              ("用鼠标点", "youjian", "右键"), ("没收到你的", "youjian", "邮件")] {
    fresh(prefix); type(input + " "); check(prefix + input, field.text, prefix + want)
}

// MARK: Keys

fresh(); type("shijian"); press(.down); press(.right(alt: false)); press(.space(shift: false)); check("↓ → space picks 事件", field.text, "事件")
fresh(); type("shi"); let firstPage = composer.visible.first ?? ""
press(.pageDown); check("PageDown goes to page 2", "\(composer.page)", "1")
let secondPage = composer.visible.first ?? ""
press(.text("1", numpad: false)); check("1 picks first item of page 2", field.text, secondPage)
check("page 2 differs from page 1", "\(firstPage != secondPage)", "true")
fresh(); type("shi"); press(.pageDown); press(.pageUp); check("PageUp returns to page 1", "\(composer.page)", "0")
fresh(); type("nihao"); press(.escape); check("Esc keeps the letters", field.text, "nihao")
fresh(); type("Hello"); press(.space(shift: true)); type("pengyou "); check("Shift+Space keeps English", field.text, "Hello 朋友")
fresh(); type("niho"); press(.left(alt: true)); type("a"); check("Alt+← edits inside the pinyin", field.marked, "nihao")
press(.space(shift: false)); check("then space converts", field.text, "你好")
fresh(); type("wo,hao.ok?"); check("punctuation after Chinese and English", field.text, "我，好。ok?")
fresh(); type("ni"); press(.backspace); press(.backspace); check("backspace clears the composition", field.marked + field.text, "")
fresh(); type("nihao"); press(.enter); check("Enter confirms the candidate", field.text, "你好")
fresh(); type("I"); press(.enter); check("Enter with no candidates keeps letters and adds a newline", field.text, "I\n")

// MARK: Learning, completion and personal dictionary

fresh(); type("huiyi"); let before = shown()
press(.text("2", numpad: false)); fresh(); type("huiyi"); let after = composer.visible.first ?? ""
check("picking 回忆 once puts it first (was \(before))", after, "回忆")
fresh(); type("shijian"); press(.text(String((composer.visible.firstIndex(of: "事件") ?? 0) + 1), numpad: false))
fresh(); type("shi"); press(.function(9)); check("F9 completes a learned word", field.text, "事件")
_ = try! engine.pin(key: "bwcyx", value: "帮我 check 一下")
fresh(); type("bwc"); press(.function(9)); check("F9 completes a saved phrase", field.text, "帮我 check 一下")
fresh(); type("bwcyx "); check("full abbreviation + space", field.text, "帮我 check 一下")

// MARK: Modes

fresh(); press(.function(6)); type("nihao "); check("F6 English mode types letters", field.text, "nihao ")
press(.function(6)); check("F6 again returns to smart mode", engine.prefString("language"), "auto")
fresh(); press(.function(7)); type("zhangwei"); check("F7 names mode", composer.visible.first ?? "", "张伟"); press(.function(7))
fresh(); press(.function(4)); type("zhongwenzhushi"); check("F4 code mode ranks 注释", composer.visible.first ?? "", "中文注释")
press(.escape); press(.function(4))
engine.setPref("language", "zh"); fresh(); type("women "); check("中文优先 converts women", field.text, "我们"); engine.setPref("language", "auto")

// MARK: Words that are also English

fresh("明天"); type("women "); check("明天 + women converts", field.text, "明天我们")
fresh("我在"); type("beijing "); check("我在 + beijing converts", field.text, "我在北京")
fresh(); type("women"); check("women alone offers 我们", "\(composer.visible.contains("我们"))", "true")
press(.space(shift: false)); check("but space keeps women", field.text, "women ")
fresh(); type("women"); press(.down); press(.space(shift: false)); check("↓ then space picks the Chinese", field.text, composer.engine.compose("women", before: "", force: false).choices.first ?? "?")
fresh(); type("I love you "); check("I love you stays English", field.text, "I love you ")
fresh(); type("he is a man "); check("he is a man stays English", field.text, "he is a man ")

// MARK: Digits after English words, and capitalized words

for k in "women beijing shanghai wang chi long fan he you men ban die bang hang tan pen bin an gang pin min tie sun".split(separator: " ") {
    fresh(); type("\(k)2026 "); check("\(k)2026 stays literal", field.text, "\(k)2026 ")
}
fresh(); type("women"); press(.down); press(.text("1", numpad: false)); check("↓ then 1 picks 我们", field.text, "我们")
fresh("明天"); type("women1"); check("after Chinese a digit still picks", field.text, "明天我们")
fresh(); type("women-ish v2=3"); check("hyphen and = stay literal", field.text, "women-ish v2=3")
fresh(); type("Women"); check("Women offers 我们", "\(composer.visible.contains("我们"))", "true")
press(.space(shift: false)); check("Space keeps Women", field.text, "Women ")
type("Beijing2026 "); check("Beijing2026 stays literal", field.text, "Women Beijing2026 ")
fresh(); type("Shanghai"); press(.down); press(.space(shift: false)); check("Shanghai ↓ space picks 上海", field.text, "上海")
fresh("我在"); type("Beijing "); check("capital after Chinese keeps its case", field.text, "我在Beijing ")
for w in ["Hello", "Kevin", "Python", "NBA", "I"] {
    fresh(); type(w); check("\(w) offers nothing", "\(composer.visible.isEmpty)", "true")
}
fresh(); let top = engine.compose("Confirmshijian", before: "", force: false).choices.first ?? "?"
type("Confirmshijian "); check("Confirmshijian still converts", field.text, "Confirm" + top)

// MARK: Limits and fallbacks

fresh(); type(String(repeating: "wo", count: 101)); check("over 200 letters shows a hint", "\(composer.note.contains("200"))", "true")
press(.backspace); press(.backspace); check("hint clears under the limit", "\(composer.note.contains("200"))", "false")
fresh(); field.reportsContext = false; type("nihao zhongwen "); check("works when the app hides its text", field.text, "你好中文")
fresh(); field.reportsContext = false; type("mingtiande"); press(.space(shift: false)); type("huiyi ")
check("uses its own typed text as context then", field.text, "明天的会议")

// MARK: Saved between launches

let reloaded = try! Engine(script: script, store: store)
check("learned words survive a restart", reloaded.compose("huiyi", before: "", force: false).choices.first ?? "", "回忆")
check("saved phrases survive a restart", "\(reloaded.entryCount >= 3)", "true")
do { _ = try reloaded.importDictionary("[{\"key\":\"abc\""); check("bad JSON is rejected", "accepted", "rejected") }
catch { check("bad JSON gives a Chinese message", String(describing: error), "文件不是有效的 JSON") }

// Synthetic data only. No access to the user's Keychain or app profile.
func verify(_ name: String, _ condition: Bool) { check(name, String(condition), "true") }
let sealed = try! Data(contentsOf: url)
verify("no plaintext phrases on disk", sealed.range(of: Data("帮我 check 一下".utf8)) == nil)
func permissions(_ path: URL) -> Int {
    (try? FileManager.default.attributesOfItem(atPath: path.path)[.posixPermissions] as? NSNumber)?.intValue ?? -1
}
verify("owner-only dictionary and folder", permissions(url) == 0o600 && permissions(folder) == 0o700)
let original = engine.exportDictionary()
engine.setPrivate(true)
verify("private mode hides vocabulary and disables learning", engine.privateMode && !engine.prefBool("learn") && engine.entryCount == 0)
fresh(); type("bwc"); verify("private F9 unavailable", composer.comp.completion == nil)
fresh(); type("bwcyx"); verify("no pinned result", !composer.shownList.contains("帮我 check 一下"))
fresh(); type("huiyi"); verify("no learned preference", composer.visible.first == "会议")
press(.text("2", numpad: false)); press(.backspace)
verify("private mode rejects learning, pinning and imports", !engine.setPref("learn", true)
       && (try? engine.pin(key: "test", value: "测试")) == nil && (try? engine.importDictionary(original)) == nil)
verify("private backup denied", (try? engine.backup()) == nil)
engine.setPref("language", "en")
verify("private activity writes nothing", engine.entryCount == 0 && (try? Data(contentsOf: url)) == sealed)
engine.setPrivate(false)
verify("restore original preferences and entries", engine.prefString("language") == "auto" && engine.exportDictionary() == original)
fresh("明天"); type("women")
composer.secureInput = { true }
composer.pick(visibleIndex: 0)
verify("secure focus drops pending choice", field.text == "明天" && composer.visible.isEmpty && composer.raw.isEmpty)
verify("secure input passes letters through", !composer.handle(.text("x", numpad: false)))
verify("secure input passes mode keys through", !composer.handle(.function(6)) && engine.prefString("language") == "auto")
verify("no secure read, insert or learning", field.reads == 1 && (try? Data(contentsOf: url)) == sealed)
fresh("明天"); type("women "); composer.reset()
verify("focus reset removes undo and context", !composer.handle(.backspace) && composer.tail.isEmpty && composer.comp.before.isEmpty)
fresh(); type("nihao"); composer.secureInput = { true }; composer.commitRaw()
verify("secure focus never flushes into the client", field.text.isEmpty && composer.raw.isEmpty)
try! engine.backup()
let backup = folder.appendingPathComponent("words.duotype")
let encryptedWords = try! Data(contentsOf: backup)
verify("backup encrypted and restricted", permissions(backup) == 0o600 && encryptedWords.range(of: Data("帮我 check 一下".utf8)) == nil)
let count = engine.entryCount
engine.clearDictionary()
verify("encrypted backup restores entries", (try? engine.restore()) == count && engine.entryCount == count)
let wrongKey = Vault(url: url) { _ in SymmetricKey(size: .bits256) }
verify("wrong key rejected", (try? wrongKey.load()) == nil)
var corrupt = try! Data(contentsOf: url)
corrupt[corrupt.count-1] ^= 1
try! corrupt.write(to: url)
let locked = try! Engine(script: script, store: Vault(url: url) { _ in testKey })
locked.setPrivate(false)
locked.setPref("language", "zh")
verify("tampering locks storage without overwriting", locked.storageUnavailable && locked.privateMode && (try? Data(contentsOf: url)) == corrupt)
let missing = try! Engine(script: script, store: Vault(url: url) { _ in throw VaultError.unavailable })
verify("missing key preserves ciphertext", missing.privateMode && missing.storageUnavailable && (try? Data(contentsOf: url)) == corrupt)

let failedStore = Vault(url: folder.appendingPathComponent("blocked.duotype")) { _ in throw VaultError.unavailable }
let blocked = try! Engine(script: script, store: failedStore)
verify("save failure locks learning", (try? blocked.pin(key: "xyz", value: "测试")) == nil && blocked.privateMode
       && blocked.entryCount == 0 && !FileManager.default.fileExists(atPath: failedStore.url.path))
verify("legacy Mac import reads only vocabulary", (try? engine.importDictionary("{\"version\":1,\"words\":" + original + "}")) != nil)

print("\n\(passed) passed, \(failed) failed")
try? FileManager.default.removeItem(at: folder)
exit(failed == 0 ? 0 : 1)
