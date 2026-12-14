# DuoType

个人中英混合输入法。使用英文键盘连续输入英文和拼音，按空格确认首选，或用方向键展开候选，再按 1–9 选词。

## 试用

在 [v0.1.0-preview 发行页](https://github.com/lzhen48/DuoType/releases/tag/v0.1.0-preview) 下载 `DuoType-v0.1.0-preview.zip`，解压后任选一种方式。

- 浏览器版直接打开 `DuoType-Browser.html`，输入功能限于当前页面的试打区。
- Windows 64 位系统运行 `DuoType.exe` 即可打开桌面试打区。程序未签名，启动试打不会安装系统键盘。
- 打开 `DuoType-测试报告.html` 查看可搜索的测试结果，或用 CSV 查阅全部记录。

| 输入 | 默认候选或操作结果 |
| --- | --- |
| `let's confirmshijian` | 空格选「let's confirm时间」，按 2 选「let's confirm事件」 |
| `I think zhege solution henhao` | I think 这个 solution 很好 |
| `zhognwen` | 中文 |
| `workshouji` | work手机 |
| `童年huiyi` / `明天的huiyi` | 童年回忆 / 明天的会议 |

退格撤销刚才的转换。Page Up 和 Page Down 翻页，Alt 加左右方向键在试打区修改拼音。更多操作见[使用说明](使用说明.txt)。

## 版本范围

这是长句语义和同音字优化前的测试基线。两版共用 11,748 行测试输入，覆盖首选、英文保护、错拼、连续拼音、重复输入与候选操作。40 条保留样本中两版各有 29 条达到预期，其中日常整句首选正确 8/15。已知难点包括「带伞／代三」「没电／没点」和部分短英文词接拼音。Windows 系统输入法组件尚未安装验证。

## 构建与回归测试

环境、编译命令和完整复测步骤见 [BUILD.txt](BUILD.txt)。仓库已包含构建所需的三份词典数据。浏览器版构建会把网页写到仓库旁的 `../outputs/New folder/`。

从仓库根目录构建两版后，在 Windows x64 运行以下命令。

```powershell
python src/quality.py
node src/browser-dom-test.cjs
node src/browser-hard-test.cjs
node src/browser-hot-test.cjs
```

`quality.py` 会检查曾经通过的用例是否出现退步。已知未通过的用例单独记录在 `src/quality-baseline.json`。下一轮盲测需另外准备新例句。

## 数据与隐私

输入和个人选词记忆在本机处理。浏览器默认仅保留本次会话，桌面版使用当前用户的 Windows 注册表。桌面试打程序默认定期检查公共热词表，网页端可选开启。更新功能只请求固定的词表地址。此仓库没有包含个人词典导出或下载的热词缓存。

词典来源与第三方使用说明见 [Notices.txt](Notices.txt)。本项目用于个人试用。
