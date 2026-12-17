# Contributing to Turn Folio

A useful report has a few fictional messages, the message numbers you expected, and the actual result. Include your browser and operating system when the problem involves the editor or a download. Replace real names, paths, chat text, account details and other sensitive data. Keep private transcripts out of public issues.

For a parser change, add a small fictional input to `test/parse.test.cjs`. Explain which records should be visible and how duplicate messages should behave. See [FORMATS.md](FORMATS.md) for the current format boundaries. Export changes should cover message numbering, code blocks and excluded text.

## Run locally

Use Node.js 22 or newer. The editor build, CLI and unit tests use built-in modules only.

```sh
node build.cjs
node build.cjs --check
node --test test/parse.test.cjs test/render.test.cjs test/selection.test.cjs test/cli.test.cjs
```

For browser checks, install Playwright locally and use a local Chrome installation. Set `BROWSER_CHANNEL` to `msedge` for Microsoft Edge.

```sh
npm install --no-save --no-package-lock playwright
node test/browser.cjs
```

The browser check uses a fresh offline context with the fictional examples, checks downloaded files and fails on external requests. Keep `docs/index.html` in sync with the sources by rebuilding after edits.

## 提交反馈

请用虚构消息复现问题，并说明期望出现的编号、实际结果、浏览器和操作系统。请勿提交真实聊天记录、个人信息或本机路径。改动解析器时，用小样本说明应保留和跳过的记录。修改浏览器代码后请重新生成 `docs/index.html`。
