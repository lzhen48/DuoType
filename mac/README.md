# DuoType for macOS

A native macOS input method (InputMethodKit) for DuoType's mixed Chinese and English typing.

It runs the **same engine as the browser build**: `src/browser-engine.js` and the local language model, packed into
`build/engine-web.js` by `src/browser-build.py`. It runs in JavaScriptCore, which is part of macOS. The Mac adds its own privacy controls and encrypted storage. A fix to the browser engine reaches the Mac on the next build.

| Piece | File |
| --- | --- |
| Engine bridge (JavaScriptCore) | `Sources/Engine.swift` + `glue.js` |
| Key handling, the same rules as `src/browser-ui.js` | `Sources/Composer.swift` |
| InputMethodKit controller, menu, dictionary dialogs | `Sources/InputController.swift` |
| Candidate window | `Sources/CandidatePanel.swift` |
| Key-by-key tests (no install needed) | `Tests/main.swift` |

## Build and test

Requires Python 3 and the Xcode Command Line Tools (`xcode-select --install`). You don't need Xcode.

```bash
mac/build.sh
build/mac/duotype-tests build/mac/DuoType.app/Contents/Resources/engine.js
build/mac/DuoType.app/Contents/MacOS/DuoType --selftest
build/mac/DuoType.app/Contents/MacOS/DuoType --check-server
```

`build.sh` produces `build/mac/DuoType.app`, ad-hoc signed and built for each architecture the compiler supports.
It works around a known Command Line Tools defect, a duplicate `SwiftBridging` module map, for its own build only.

## Install

```bash
mac/install.sh
```

This copies the app to `~/Library/Input Methods` and registers it. Then open **System Settings → Keyboard → Input Sources → Edit… → + →
Chinese, Simplified → DuoType 中英**. Switch to it with the input menu or Control‑Space. To remove it, switch to another
input source and run `mac/uninstall.sh`.

This personal build is ad-hoc signed and has no notarization. Build locally from trusted source.

## Keys

The Mac keyboard supports these keys.

- **Space / Return**: confirm the highlighted candidate. **1–9**: pick. **↓ ↑ ← →**: expand the 3×3 grid and move.
- **PageUp / PageDown** or **- / =**: page. **Esc**: keep the letters as typed. **Shift‑Space**: keep English and add a space.
- **Backspace** right after a conversion: turns it back into pinyin.
- **Option‑← / →**: move inside the pinyin to fix a letter.
- **F9**: complete a saved or often-used phrase. **F6**: plain English. **F7**: names first. **F4**: code mode.
  On a Mac laptop, hold **fn** for F‑keys, or use the menu.
- A word that is also English, such as `women` or `beijing`, is converted after Chinese text. On its own, Space keeps
  the English, digits type themselves (`women2026`), and ↓ opens the Chinese. Capitalized words such as `Beijing`
  work the same way.
- When no candidate shows but the letters are pinyin, **↓** looks them up as pinyin.

The input menu (the 双 icon in the menu bar) has the modes, punctuation style, fuzzy pinyin, correction and learning
switches. It also has 添加个人词条, 导入 / 导出 / 清空 for the personal dictionary.

## Privacy and offline operation

- The macOS app bundles the model and dictionary. It contains no online updater, telemetry or cloud lookup. App Sandbox permits registration of just the local InputMethodKit name `com.duotype.inputmethod.DuoType_Connection` through a Mach registration exception. Startup checks for the sandbox and refuses either network entitlement. The host app or website still receives the text you enter and may handle it online.
- The controller checks macOS Secure Event Input before mapping keys and drops active composition state when secure input is detected. This depends on the host flagging sensitive entry. For untrusted or custom password controls, switch to ABC before typing. Keep ABC enabled as a fallback.
- Temporary state includes the composition, undo, candidates and up to 40 UTF-16 units of surrounding client text. Focus changes clear references to this state and the lookup cache. This is logical clearing, with no guarantee of physical memory erasure. The app does not log typing, candidates or exception details.
- **学习选词** is off on a fresh profile. Turn it on to save confirmed word preferences, counts and hashed context preferences. Switching it off stops learning and retains existing entries. **清空个人词库** removes the active profile's entries. Separate backups remain.
- **隐私模式（本次运行）** hides personal suggestions and completions and suspends learning, dictionary operations and preference writes. Toggle again to restore the normal profile. This choice lasts only for the running process. Local language-model predictions still use nearby text.

### Encrypted storage

Choose **在访达中显示数据** to find the sandbox's local Application Support/DuoType directory. The profile is named `profile.duotype`. The directory is owner-only (0700), excluded from normal backups, and the files use 0600. CryptoKit AES-256-GCM authenticates the data with a local, non-synchronizing Keychain key. Ad-hoc rebuilds may prompt for Keychain access. An unavailable key or failed authentication suspends persistence and personalization. Keep the existing files and restart after restoring access. Losing the key makes encrypted files unrecoverable.

**导出个人词库** replaces the local encrypted vocabulary backup `words.duotype` after confirmation. It requires the same Keychain key. **导入个人词库** merges that backup unless a local `import.json` exists, which takes priority. Same-key entries will be replaced. These actions use only the app's local directory.

For a one-time migration, place a trusted JSON dictionary or a copy of an older `~/Library/Application Support/DuoType/user.json` in this folder as `import.json` (4 MiB maximum). Import explicitly, verify your entries, then remove the plaintext copies when safe. Legacy settings and context preferences are skipped. DuoType never automatically opens or deletes the original. It does not export plaintext.

### Privacy verification

The unit tests use disposable keys and synthetic input. Run `mac/test-sandbox.sh` after building for a separate test app signed with the same entitlements. It checks that macOS denies TCP and UDP loopback connections and verifies a disposable Keychain entry and encrypted storage. No remote host is contacted. The test program is separate from the keyboard. The script also checks actual server startup diagnostics. Run it and `--check-server` with other copies of DuoType closed.

For an installed test, use synthetic text in two apps. Switch away with an unfinished composition and verify the next field has no stale candidates or undo. Check a native secure password field with dummy text. Verify there is no candidate window or new learned entry. Repeat with your usual browser. Do not use real credentials for tests.
