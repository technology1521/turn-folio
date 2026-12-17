# Export a selection

Turn Folio exports the messages you pass to it in their supplied order. It keeps their original numbers, including gaps. Review the selected text, title and note before sharing. A name or path typed inside those fields remains part of the document.

```js
const TurnRender = require('./render.js')
const turns = [
  { id: 3, role: 'user', text: 'Where does the path turn?', line: 7 },
  { id: 9, role: 'assistant', text: 'At the old lighthouse.', line: 26 }
]
const options = { title: 'Trail notes', lang: 'en', note: 'Check the tide.' }

const page = TurnRender.html(turns, options)
const notes = TurnRender.markdown(turns, options)
const transcript = TurnRender.text(turns, options)
```

A classic browser script exposes the same methods on `globalThis.TurnRender`. Each returns a string synchronously. Save it as UTF-8 with a matching extension. The module reads no files, storage or history and makes no requests.

| Method | Save as | What readers see |
| --- | --- | --- |
| `html` | `.html` | A self-contained page with a title, selected message count, optional handoff note and numbered messages. Open it in a browser to read or print. |
| `markdown` | `.md` | A title, section headings, paragraphs and fenced code for a Markdown reader. |
| `text` | `.txt` | Numbered speaker labels and the original message strings, including their line endings and fence markers. |

Use `lang: 'zh'` for Chinese headings or `'en'` for English. The default is English. A blank title becomes “Conversation” or “对话记录”. The title fits on one source line. A blank note is omitted. The renderer leaves the language of the messages alone.

Only `id`, `role` and `text` are read from each message. The caller chooses which records to include and edits them before calling the renderer. Use positive safe integers for message numbers and either `user` or `assistant` for the role. Other fields, including `line`, filenames and timestamps, are ignored. Empty selections produce the document heading and any supplied note. Invalid roles, IDs and non-string content are rejected.

## Code and images

Start a block on its own line with at least three backticks or tildes and zero to three leading spaces. End with the same character repeated at least as many times. Each message starts with a fresh parser, so an unfinished block ends at the message boundary. Spaces, tabs and blank lines inside the block are preserved. HTML and Markdown use LF line breaks in messages. Simple language labels such as `js` and `python` are retained. Unknown hints and diagram directives are dropped. Use the plain text export for a literal copy of every marker.

The HTML page displays prose as text, including inline markup and image references. Its only styling comes from an embedded stylesheet. In print, the stylesheet asks the browser to keep short messages with their headings. Long code blocks wrap on narrow pages and can continue onto the next printed page. For a clean PDF, turn off the browser’s own print headers and footers if they include a local filename.

The Markdown export encodes angle brackets, ampersands and square brackets in ordinary prose. Image references and raw HTML remain visible as text in standard Markdown readers. Code stays literal inside fences. Third-party readers can add their own link previews and extensions. Use the standalone HTML or plain text for an offline copy with predictable behavior.

## 中文使用说明

将选好的消息数组交给 `TurnRender.html`、`TurnRender.markdown` 或 `TurnRender.text`。三个函数都直接返回字符串。使用 `{ title: '海边笔记', lang: 'zh', note: '出发前核对潮汐。' }` 设置标题、界面语言和交接说明。示例中的第 3 条和第 9 条会保留原编号。源文件行号和其他附加字段不会写入文档。

导出前请检查所选正文、标题和说明中是否包含不想分享的内容。用浏览器打印 HTML 时，短消息会尽量和标题放在同一页，长代码块可以跨页。分享 PDF 前请关闭浏览器的页眉和页脚，避免附带本地文件路径。需要逐字保留原始换行、代码围栏和标记时选择纯文本。Markdown 中的图片标记按文字显示。未闭合的代码块会在本条消息末尾结束。

Run `node --test test/render.test.cjs` from the project root to check all three formats with synthetic messages.
