# DuoType

Type English and Mandarin Pinyin in the same sentence without switching keyboards. DuoType runs as a native input method on macOS. You can also try it in a browser or the Windows desktop editor.

[Set up macOS](#macos) · [Try the browser preview](#browser) · [Build for Windows](BUILD.txt) · [Privacy](#local-processing-and-privacy)

![DuoType browser demo showing how Space converts zhege and henhao in an English sentence, then converts only the Pinyin part of confirmshijian.](docs/duotype-demo.gif)

## Try it

- **macOS 12 or later** — [Build and install DuoType](#macos) to type in apps that support macOS input methods. The Mac version is available from source for Apple silicon and Intel Macs.
- **Browser** — [Build the HTML file](#browser) and open it in Chrome or Edge. Typing works inside the page’s editor. You can use it offline on a Mac or PC.
- **Windows x64** — [Build the preview](BUILD.txt) and run `DuoType.exe` to open the desktop editor. The preview is unsigned. Opening the editor leaves your system keyboard settings unchanged. The optional system input method still needs installation testing.

Use lowercase Pinyin without tone marks. Try these examples with the default settings.

| Type | Result | What to notice |
| --- | --- | --- |
| `I think zhege solution henhao` | I think 这个 solution 很好 | English and Chinese can alternate within a sentence. |
| `Let's confirmshijian` | Let's confirm时间 | Leave out the space before Pinyin. Press **2** to choose 事件 instead. |
| `workshouji` | work手机 | DuoType keeps the English prefix. |
| `zhognwen` | 中文 | It can correct transposed letters. |
| `童年huiyi` | 童年回忆 | After “childhood,” the first suggestion means “memories.” |
| `明天的huiyi` | 明天的会议 | After “tomorrow’s,” the same Pinyin suggests “meeting.” |

On Mac and in the browser, try typing `women`. **Space** keeps the English word. Press **↓** then **1** to choose 我们 (“we”). After a Chinese character, **Space** confirms the Chinese suggestion directly. You can also type `women2026` without the digits selecting a suggestion.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| **Space** or **Enter** | Confirm the highlighted suggestion |
| **Arrow keys** | Expand the list, then move the highlight |
| **1–9** | Choose a suggestion on the current page |
| **Page Up / Page Down** | Browse more suggestions |
| **Backspace** | Undo the last conversion immediately |
| **Esc** | Keep the original letters |
| **Option + ← / →** on Mac, **Alt + ← / →** in the previews | Move the cursor within the Pinyin |

See the [Mac guide](mac/README.md) or the [Windows and browser guide in Chinese](使用说明.txt) for more shortcuts and dictionary settings.

## Local processing and privacy

All three versions bundle the dictionary and a 2.8 MB quantized Mandarin language model. It uses up to four characters on either side to rerank existing suggestions. Typing works offline without Python or a dedicated GPU.

### Mac privacy controls

The Mac input method works offline. Its sandbox denies incoming and outgoing network connections. It has no telemetry, cloud dictionary or update checker. The app or website you type into still receives your text.

- **Learning is off by default.** Enable it in the input menu to remember confirmed choices. DuoType encrypts the profile and local dictionary backups with AES-256-GCM. The key stays in the local Mac Keychain.
- **Private Mode** hides saved suggestions and completions, pauses learning and prevents preference writes for the session. Select **隐私模式（本次运行）** in the input menu to toggle it.
- **Secure input** bypasses composition when macOS reports Secure Event Input. Custom fields may omit that signal. Keep the ABC keyboard available for sensitive text.
- **Temporary text** stays in memory. DuoType clears composition, undo and context when you switch apps and does not log typing, suggestions or error details.

See [Mac privacy and storage](mac/README.md#privacy-and-offline-operation) for backup, recovery and migration instructions.

### Windows and browser

The browser keeps learned choices in memory by default. You can opt into persistent browser storage. The Windows editor stores learned choices in the current user’s registry. Exported dictionaries are plain JSON. Keep them private.

The Windows editor checks for public vocabulary updates by default. The browser makes these checks optional. You can disable them in Settings. Updates request a fixed public list from GitHub without sending typed text or personal entries.

## Windows and browser preview results

The v0.2.0 preview was evaluated on 120 previously unseen inputs. The table counts how often the first suggestion matched the expected answer.

| Preview | v0.1.0 | v0.2.0 |
| --- | ---: | ---: |
| Windows | 58 / 120 | 76 / 120 |
| Browser | 59 / 120 | 75 / 120 |

Long sentences remain the hardest cases. Both previews improved from 17 to 21 correct first suggestions out of 50. The model can only rank phrases the decoder generates. With the updated dictionaries held constant, enabling the model helped on eight cases and hurt on six in each preview.

The [120 examples](src/blind-120.tsv) now serve as regression cases. Use fresh examples for future blind evaluations.

## Build and test

### macOS

Install Python 3 and the Xcode Command Line Tools. From the repository root, build and test the app before installing it.

```sh
mac/build.sh
build/mac/duotype-tests
mac/test-sandbox.sh
```

The build produces `build/mac/DuoType.app` with an ad-hoc signature. It is not notarized. Close any running copy of DuoType before the sandbox test. That test checks local input method registration, blocked network connections and a disposable Keychain entry.

Run `mac/install.sh` to install or replace DuoType for your account. In **System Settings → Keyboard → Input Sources → Edit**, choose **+ → Chinese, Simplified → DuoType 中英**. Switch input sources with the menu bar or **Control + Space**. See the [Mac guide](mac/README.md) for keyboard shortcuts and removal.

### Browser

From the repository root, build the browser preview with Python 3. The project includes the model and dictionaries.

```sh
python3 src/browser-build.py
```

Open `../outputs/New folder/DuoType-Browser.html`. The build replaces any existing file at that path.

Run the browser checks with Node.js 20 or later.

```sh
node src/browser-test.cjs
node src/browser-dom-test.cjs
node src/browser-hard-test.cjs
node src/browser-hot-test.cjs
```

### Windows

For the Windows build and full comparison, follow [BUILD.txt](BUILD.txt). Once both previews are built on Windows x64, run the regression and model stability checks.

```powershell
python src/quality.py
python src/lm_stability.py
```

The regression check flags new misses against the [recorded baseline](src/quality-baseline.json). See [Notices.txt](Notices.txt) for dictionary sources and third-party terms.

DuoType is a personal preview project.
