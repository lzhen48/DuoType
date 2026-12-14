# DuoType

个人中英混合输入法。使用英文键盘连续输入英文和拼音，按空格确认首选，或用方向键展开候选，再按 1–9 选词。

## 试用

[下载 v0.2.0-preview 完整试用包](https://github.com/lzhen48/DuoType/releases/download/v0.2.0-preview/DuoType-v0.2.0-preview.zip)，解压后任选一种方式试打。[新版发行页](https://github.com/lzhen48/DuoType/releases/tag/v0.2.0-preview)也提供单独的 Windows 程序和浏览器版。对照版本见 [v0.1.0-preview 发行页](https://github.com/lzhen48/DuoType/releases/tag/v0.1.0-preview)。

- 浏览器版直接打开 `DuoType-Browser.html`，输入功能限于当前页面的试打区。
- Windows 64 位系统运行 `DuoType.exe` 即可打开桌面试打区。程序未签名，启动试打不会安装系统键盘。
- 打开 `DuoType-盲测对比.html` 查看每一题在旧版、新版以及关闭神经模型后的排名，也可以用 CSV 查阅全部记录。

| 输入 | 默认候选或操作结果 |
| --- | --- |
| `let's confirmshijian` | 空格选「let's confirm时间」，按 2 选「let's confirm事件」 |
| `I think zhege solution henhao` | I think 这个 solution 很好 |
| `zhognwen` | 中文 |
| `workshouji` | work手机 |
| `童年huiyi` / `明天的huiyi` | 童年回忆 / 明天的会议 |

退格撤销刚才的转换。Page Up 和 Page Down 翻页，Alt 加左右方向键在试打区修改拼音。更多操作见[使用说明](使用说明.txt)。

## 本地语言模型与盲测

桌面版和网页版内置同一份约 2.8 MB 的量化中文模型。模型根据每个字前后各最多四个字，对已有候选重新排序。新增的短语和语境提示也会影响候选。试试「用鼠标点youjian」和「没收到你的youjian」。个人词库仍在本机独立保存，输入时不需要联网、Python 或独立显卡。

在预先封存的 120 条新输入上，桌面版首选正确数从 58 增至 76，网页版从 59 增至 75。两版的连续长句都从 17/50 增至 21/50。保留新词库和语境提示，单独开启神经打分，两版各增加 8 条正确、退步 6 条。模型无法补出解码器没有生成的整句。首选出错时可展开候选，按数字选词。Windows 系统输入法组件尚未安装验证。

## 构建与回归测试

环境、编译命令和完整复测步骤见 [BUILD.txt](BUILD.txt)。源码包已包含构建所需的模型和词典。浏览器版构建会把网页写到仓库旁的 `../outputs/New folder/`。

从仓库根目录构建两版后，在 Windows x64 运行以下命令。

```powershell
python src/quality.py
python src/lm_stability.py
node src/browser-dom-test.cjs
node src/browser-hard-test.cjs
node src/browser-hot-test.cjs
```

`quality.py` 会检查曾经通过的用例是否出现退步。已知未通过的用例单独记录在 `src/quality-baseline.json`。下一轮盲测需另外准备新例句。

## 数据与隐私

输入和个人选词记忆在本机处理。浏览器默认仅保留本次会话，桌面版使用当前用户的 Windows 注册表。桌面试打程序默认定期检查公共热词表，网页端可选开启。更新功能只请求固定的词表地址。此仓库没有包含个人词典导出或下载的热词缓存。

词典来源与第三方使用说明见 [Notices.txt](Notices.txt)。本项目用于个人试用。
