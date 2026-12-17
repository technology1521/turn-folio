# Turn Folio · 对话交接稿

[在线打开](https://technology1521.github.io/turn-folio/?lang=zh) · [English](README.md) · [下载离线单文件](https://github.com/technology1521/turn-folio/releases/latest/download/turn-folio.html) · [命令行用法](CLI.md)

从一段很长的 AI 对话里，挑出需求、修复代码和验证结果，整理成一份可打印的交接稿。保留原消息编号，接手的人能按编号回查上下文。支持导出 HTML、Markdown 和纯文本。

[![八条对话里选出第 3、4、8 条，保留原编号交给接手人。](docs/preview-zh.png)](https://technology1521.github.io/turn-folio/?lang=zh)

## 用重复保存的问题试一次

[虚构示例](examples/save-zh.json)有八条消息。用户连点两次保存，生成了两份草稿。交接时可以只带上这三条。

| 原编号 | 要交接的内容 |
| --- | --- |
| **#3** | 同一时间只允许保存一次，失败后仍能重试。 |
| **#4** | 写入时锁定保存按钮，在 `finally` 中解除锁定。 |
| **#8** | 相隔 80 毫秒连点两次，只写入了一次。模拟失败后可以重试。 |

打开工具，示例已选好三条。再勾选 **#5**，交接稿里会多出排练室的名字。取消勾选，切换到 **Markdown** 并点「预览文件」。在预览里搜不到「杜松」，最后一条仍然是 #8。

## 整理自己的对话

1. 拖入一份 UTF-8 对话文件，或点「粘贴对话」。导入后默认不选中任何消息。
2. 搜索正文，筛选含代码的消息，也可以点「按编号添加」并输入 `3-4, 8`。搜索和筛选会保留之前的选择。
3. 点铅笔查看全文或编辑副本，按需补充标题和交接说明。关闭页面会丢弃编辑中的副本。
4. 点「预览文件」核对全文。编辑区会缩短长消息，下载文件包含选中的完整内容。

| 格式 | 适用场合 |
| --- | --- |
| HTML | 离线阅读、打印。用浏览器打开下载文件，选择打印即可另存为 PDF。 |
| Markdown | 写 PR、Issue 或项目笔记，代码块与下一条消息分开。 |
| TXT | 保留正文里的标记和原始文本。 |

浏览器版和可选的 Node 命令行工具都没有运行时依赖。[离线版](https://github.com/technology1521/turn-folio/releases/latest/download/turn-folio.html)下载后双击打开即可。

## 输入格式与隐私

- 可读取 Codex JSONL、Claude Code JSONL、Gemini CLI JSON 中的部分文本记录、通用消息数组，以及用 `## User` 和 `## Assistant` 分段的 Markdown。每次导入一段对话，上限 20 MiB。详见[格式说明](FORMATS.md)。
- 工具只处理手选的文件或粘贴的内容。无需登录，页面不上传对话，也不把草稿写入浏览器存储。下载内容包括标题、说明和已选正文。分享前请检查姓名、路径等信息。
- 编号按解析出的可读消息从 1 开始排列。空记录、部分元数据、工具记录和重复事件会被跳过。工具不会重建分支或回滚历史。同一段对话的不同导出版本可能会有不同编号。
- HTML 将内嵌链接和图片显示为文本。Markdown 会转义正文里的链接方括号和 HTML 分隔符。代码块和换行处理详见[导出说明](EXPORTS.md)。

## 本地使用

```sh
node cli.cjs examples/save-zh.json --list
node cli.cjs examples/save-zh.json --select 3-4,8 --format md --lang zh
node build.cjs
node --test test/parse.test.cjs test/selection.test.cjs test/render.test.cjs test/cli.test.cjs
```

构建后打开 `docs/index.html`。[贡献说明](CONTRIBUTING.md)里有浏览器测试方法。如需反馈格式问题，请用最小的虚构示例复现。

[MIT 许可](LICENSE) · [更多离线工具](https://technology1521.github.io/zh/)
