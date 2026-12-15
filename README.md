# DuoType

Type English and Mandarin Pinyin in the same sentence without switching keyboards. DuoType keeps English words in place and suggests Chinese characters as you type. Press **Space** to accept the first suggestion or **1–9** to pick another.

[Download the preview bundle](https://github.com/lzhen48/DuoType/releases/download/v0.2.0-preview/DuoType-v0.2.0-preview.zip) · [Browse individual downloads](https://github.com/lzhen48/DuoType/releases/tag/v0.2.0-preview) · [Build from source](BUILD.txt)

![DuoType browser demo showing how Space converts zhege and henhao in an English sentence, then converts only the Pinyin part of confirmshijian.](docs/duotype-demo.gif)

## Try it

- **Browser** — Open `DuoType-Browser.html` in Chrome or Edge. Typing works inside the page’s editor. You can use it offline on a Mac or PC.
- **Windows x64** — Run `DuoType.exe` to open the desktop editor. The preview is unsigned. Opening the editor leaves your system keyboard settings unchanged. The optional system input method still needs installation testing.

Use lowercase Pinyin without tone marks. Try these examples with the default settings.

| Type | Result | What to notice |
| --- | --- | --- |
| `I think zhege solution henhao` | I think 这个 solution 很好 | English and Chinese can alternate within a sentence. |
| `Let's confirmshijian` | Let's confirm时间 | Leave out the space before Pinyin. Press **2** to choose 事件 instead. |
| `workshouji` | work手机 | DuoType keeps the English prefix. |
| `zhognwen` | 中文 | It can correct transposed letters. |
| `童年huiyi` | 童年回忆 | After “childhood,” the first suggestion means “memories.” |
| `明天的huiyi` | 明天的会议 | After “tomorrow’s,” the same Pinyin suggests “meeting.” |

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| **Space** or **Enter** | Confirm the highlighted suggestion |
| **Arrow keys** | Expand the list, then move the highlight |
| **1–9** | Choose a suggestion on the current page |
| **Page Up / Page Down** | Browse more suggestions |
| **Backspace** | Undo the last conversion immediately |
| **Esc** | Keep the original letters |
| **Alt + ← / →** | Move the cursor within the Pinyin in the preview editor |

See the [full user guide in Chinese](使用说明.txt) for more shortcuts and personal dictionary settings.

## Local processing and privacy

Both previews bundle the dictionary and a 2.8 MB quantized Mandarin language model. It uses up to four characters on either side to rerank existing suggestions. Typing works offline without Python or a dedicated GPU.

The browser keeps learned choices in memory by default. You can opt into persistent browser storage. The Windows editor stores learned choices in the current user’s registry. Exported dictionaries are plain JSON. Keep them private.

The Windows editor checks for public vocabulary updates by default. The browser makes these checks optional. You can disable them in Settings. Updates request a fixed public list from GitHub without sending typed text or personal entries.

## Preview results

The [v0.2.0 preview](https://github.com/lzhen48/DuoType/releases/tag/v0.2.0-preview) was evaluated on 120 previously unseen inputs. The table counts how often the first suggestion matched the expected answer.

| Preview | [v0.1.0](https://github.com/lzhen48/DuoType/releases/tag/v0.1.0-preview) | v0.2.0 |
| --- | ---: | ---: |
| Windows | 58 / 120 | 76 / 120 |
| Browser | 59 / 120 | 75 / 120 |

Long sentences remain the hardest cases. Both previews improved from 17 to 21 correct first suggestions out of 50. The model can only rank phrases the decoder generates. With the updated dictionaries held constant, enabling the model helped on eight cases and hurt on six in each preview.

The download bundle includes a side-by-side HTML report and CSV results. The [120 examples](src/blind-120.tsv) now serve as regression cases. Use fresh examples for future blind evaluations.

## Build and test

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

For the Windows build and full comparison, follow [BUILD.txt](BUILD.txt). Once both previews are built on Windows x64, run the regression and model stability checks.

```powershell
python src/quality.py
python src/lm_stability.py
```

The regression check flags new misses against the [recorded baseline](src/quality-baseline.json). See [Notices.txt](Notices.txt) for dictionary sources and third-party terms.

DuoType is a personal preview project.
