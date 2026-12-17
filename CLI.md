# Turn Folio CLI

Run the commands from the project folder with Node.js. The CLI uses built-in modules and the same parser, number ranges and exporters as the browser. No packages to install.

## Share three of eight messages

```sh
node cli.cjs examples/save-en.json --list
node cli.cjs examples/save-en.json --select "3-4,8" --format md --title "Fix Save" --note "Test retries."
```

The fictional thread starts with two clicks on Save creating two drafts. The handoff keeps the decision in **#3**, the guard in **#4** and the retry result in **#8**. The room name in #5 appears in the list and stays out of this export.

| Option | Behavior |
| --- | --- |
| `FILE` or `-` | Supply exactly one file or use `-` to read standard input to the end. |
| `--list` | Print a numbered row, speaker and short excerpt for every readable message. The excerpts can contain private text. |
| `--select "3-4,8"` | Include those message numbers. Ranges are inclusive. Repeated numbers merge and messages keep their original order. |
| `--format html`, `md` or `txt` | Choose printable HTML (default), Markdown or plain text. |
| `--lang en` or `zh` | Set English (default) or Chinese labels. The message text stays in its original language. |
| `--title` and `--note` | Add a title of up to 200 UTF-16 code units and an optional handoff note. Both appear in the export. |
| `--help` | Print a short command reference. |

Choose either `--list` or `--select`. Only exports accept format, title and note. Numbers count readable messages from 1 after parsing. Check [input formats](FORMATS.md) for skipped records and [exports](EXPORTS.md) for formatting details.

The CLI reads one UTF-8 input up to 20 MiB (20,971,520 bytes). A leading BOM is accepted. Invalid UTF-8, NUL bytes, unreadable records and invalid ranges can reject the input. On an input or option error it exits with status 1, leaves standard output empty and prints a short diagnostic to standard error without quoting the conversation.

Successful output goes to standard output in UTF-8. The CLI writes no files and makes no network requests. A shell or downstream tool can save that output. Review the selected text, title and note before sharing. Shell history can retain arguments.

## 中文用法

在项目目录用 Node.js 运行以下命令。命令行和网页共用解析、编号选择和导出逻辑，无需安装依赖。

```powershell
node cli.cjs examples/save-zh.json --list --lang zh
node cli.cjs examples/save-zh.json --select "3-4,8" --format md --lang zh --title "修复重复保存" --note "失败后重试"
```

这段虚构对话有 8 条消息。第 3 条确定同一时间只允许保存一次，第 4 条提供防重复保存的代码，第 8 条记录双击和失败重试的结果。列表里能看到第 5 条中的排练室名「杜松」，上面的交接稿只包含 **#3、#4、#8**。

- 传入一个文件路径，或用 `-` 从标准输入读到结束。文件和管道都按 UTF-8 读取，最多 20 MiB。允许开头的 BOM，拒绝无效编码和空字符。
- `--list` 逐行显示编号、角色和简短摘录。列表可能包含私密信息。`--select` 按解析后的可读消息编号选择，范围包含两端，重复编号自动合并，结果保留原顺序。两种模式必须选其一。
- `--format` 支持 `html`、`md`、`txt`，默认 HTML。`--lang zh` 使用中文标签，默认 `en`。正文语言保持原样。导出时可加 `--title` 和 `--note`，标题上限为 200 个 UTF-16 代码单元。
- 结果以 UTF-8 写到标准输出。参数、解析或选取失败时退出码为 1，标准输出为空，错误提示不回显正文。程序只读取指定输入，不扫描目录、不联网、不写文件。分享前检查正文、标题和说明，命令行参数可能留在终端历史中。

## PowerShell and UTF-8

To avoid an extra conversion, pass a file path directly. For a pipeline, these two native commands passed Chinese UTF-8 text intact in PowerShell 7.7.0 with Node.js 24.9.0. The last message includes `只写入了一次`.

在 PowerShell 中优先直接传文件路径。下面的管道在 PowerShell 7.7.0 和 Node.js 24.9.0 中验证过，最后一条能看到「只写入了一次」。如果另用 `>` 重定向，保存编码由所用终端决定，请用 UTF-8 重新打开并核对中文。

```powershell
node -e "process.stdout.write(require('node:fs').readFileSync('examples/save-zh.json'))" | node cli.cjs - --select "3-4,8" --format txt --lang zh
```

Run the CLI tests with `node --test test/cli.test.cjs`. 全部测试只使用虚构数据。
