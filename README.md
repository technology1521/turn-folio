# Turn Folio

[Open the editor](https://technology1521.github.io/turn-folio/?lang=en) · [中文](README.zh-CN.md) · [Download one HTML file](https://github.com/technology1521/turn-folio/releases/latest/download/turn-folio.html) · [Command line](CLI.md)

Pick the decision, the code and the test result from a long AI chat. Keep the original message numbers so a teammate can find the context. Export just those messages as a printable HTML page, Markdown or plain text.

[![An eight-message conversation becomes a handoff containing messages 3, 4 and 8.](docs/preview.png)](https://technology1521.github.io/turn-folio/?lang=en)

## Try the double-save bug

The [sample](examples/save-en.json) contains eight fictional messages. Two rapid clicks made two drafts. A teammate needs three details to finish the fix.

| Message | What goes in the handoff |
| --- | --- |
| **#3** | Allow one save at a time. Enable retries after failure. |
| **#4** | Keep a lock around the write and release it in the `finally` block. |
| **#8** | Two clicks 80 ms apart produced one write. Retrying after a failure worked. |

Open the editor. The three messages are already selected. Add **#5** to see a rehearsal room name in the handoff, then uncheck it. Choose **Markdown → Preview file** and look for `Juniper`. The name is gone. Message #8 is still #8.

## Make your own

1. Drop a single UTF-8 transcript or choose **Paste chat**. Your own imports start with nothing selected.
2. Search the text, filter to messages with code, or use **Add by number** with `3-4, 8`. Search changes the visible list and keeps the previous selection.
3. Use the pencil to edit a copy. Change the title or add a note for the next person. Closing the tab discards the working copy.
4. Check **Preview file** for the full text. The editing pane shortens long messages. **Download** saves the full selection.

| Format | Good for |
| --- | --- |
| HTML | Reading and printing. Open the download in a browser and use Print to save a PDF. |
| Markdown | A pull request, issue or project note. Fenced code stays separate from the next message. |
| TXT | Keeping the message text and its original markup. |

The browser tool and the optional Node CLI have no runtime dependencies. The [offline file](https://github.com/technology1521/turn-folio/releases/latest/download/turn-folio.html) works by double-clicking it after download.

## Input and privacy

- [Supported records](FORMATS.md) include text from Codex JSONL, Claude Code JSONL, Gemini CLI JSON, generic message arrays and Markdown with `## User` and `## Assistant` headings. Use one conversation per file, up to 20 MiB.
- The editor reads only the file or text you supply. It makes no uploads, needs no account and stores no draft in browser storage. The title, note and selected text go into the download. Review them for names, paths and other details before sharing.
- Numbers count readable messages in input order. Empty records and recognized tools, metadata and duplicate events can be skipped. Branches and rollbacks are not replayed. Different versions of the same conversation may have different numbers.
- HTML treats embedded links and images as text. Markdown encodes link brackets and HTML delimiters in prose. [Export details](EXPORTS.md) explain the handling of code blocks and line endings.

## From a checkout

```sh
node cli.cjs examples/save-en.json --list
node cli.cjs examples/save-en.json --select 3-4,8 --format md
node build.cjs
node --test test/parse.test.cjs test/selection.test.cjs test/render.test.cjs test/cli.test.cjs
```

Open `docs/index.html` to try the build. See [CONTRIBUTING.md](CONTRIBUTING.md) for browser tests and how to report a format issue using a small fictional transcript.

[MIT License](LICENSE) · [More offline tools](https://technology1521.github.io/)
