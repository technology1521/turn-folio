# Turn Folio input formats

Pass one UTF-8 transcript, already decoded to a JavaScript string, to `TurnParse.parse(raw)` in a browser or `require('./parse.js').parse(raw)` in Node. The parser works in memory. All examples below are fictional and omit unrelated fields.

Use one conversation and one format per input. The examples describe a subset of each upstream format. Review excerpts before sharing them. Paths and private information inside visible messages can survive parsing.

## Codex JSONL · `codex`

```jsonl
{"type":"event_msg","payload":{"type":"user_message","message":"Which path reaches the pier?"}}
{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Which path reaches the pier?"}]}}
{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Take the short path."}]}}
```

This example yields two turns on lines 1 and 3. Visible `user_message` and `agent_message` events and user or assistant message items are eligible. Progress commentary can appear as its own turn. The parser skips rollout metadata, tools, known environment blocks, developer and system instructions, analysis and reasoning records.

Within a run by one speaker, matching copies from different record types pair one for one. The first occurrence supplies its text and line number. The comparison ignores surrounding whitespace and CRLF differences. Repeated records from the same source remain distinct. A speaker change, task start, completion or abort resets matching. A mirrored copy with different wording may remain. Identical text in opposite sources without a boundary can merge. The parser does not replay branches, rollbacks, compactions or streaming deltas.

The field names follow OpenAI’s [protocol events](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/protocol.rs) and [message and content types](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/models.rs).

## Claude Code JSONL · `claude`

```jsonl
{"type":"user","message":{"role":"user","content":"When does the workshop begin?"}}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"At noon."}]}}
```

User and assistant records carry text under `message.content`. A nested role must agree with the outer type when present. The parser retains text blocks and omits tools, thinking, metadata, sidechains, compact summaries and synthetic records. Each retained record gets its own turn. See Anthropic’s [session message envelope](https://code.claude.com/docs/en/agent-sdk/typescript#return-type-sessionmessage).

## Gemini CLI JSON · `gemini`

```json
{"messages":[{"type":"user","content":[{"text":"List the colors."}]},{"type":"gemini","content":"Blue and yellow."}]}
```

The [Gemini CLI recording types](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/services/chatRecordingTypes.ts) define the messages array. `gemini` becomes `assistant`. When present, `displayContent` takes precedence over `content`, including an empty display value. Strings, text parts and arrays of those parts work. Tool calls, thoughts, file data, errors and informational records are ignored.

## Generic messages · `messages`

```json
{"messages":[{"role":"user","content":"Choose a flower."},{"role":"assistant","content":"Iris."}]}
```

A bare array, a single message object, and a sequence of JSON objects on separate lines also work. Use `user` or `assistant` and a string or typed text blocks in `content`. Supported block types are `text`, `input_text` and `output_text`. The parser never recursively searches tool results for text. It does not unpack archives, traverse conversation trees, or parse HTML and PDFs.

## Markdown · `markdown`

````markdown
## User

Can you show a literal heading?

## Assistant

```md
## User
```
````

Level-two User and Assistant headings are case-insensitive. The heading line, one optional blank line immediately after it and one terminal line break are structural. Body indentation, trailing spaces, further blank lines and line endings are preserved. Backtick and tilde fences protect heading-like lines, including a shorter fence inside a longer one. System, Developer, Tool, Function and Reasoning headings end the preceding message and start a skipped section. Other headings inside a message stay in its text. Preamble text is ignored. This reader does not implement all Markdown constructs.

## Output and diagnostics

```json
{"format":"messages","turns":[{"id":1,"role":"user","text":"Choose a flower.","line":1},{"id":2,"role":"assistant","text":"Iris.","line":2}],"skipped":0,"warnings":[]}
```

IDs start at 1. `line` is the one-based physical JSONL line, the one-based array position, or the Markdown heading line. Blank JSONL lines do not count as records. `skipped` counts discarded records or recognized Markdown sections, including mirrored copies and empty messages. A mixed record with retained text counts as one turn. Separate text parts are joined with a single LF. Original spaces and Unicode in retained strings remain intact. A leading UTF-8 BOM is accepted.

Known injected context markers at the start of provider user blocks are filtered heuristically. A message starting with a literal context marker may be omitted. Unmarked injected prose may survive. Treat every retained turn as untrusted plain text.

| Warning code | Meaning |
| --- | --- |
| `text_only` | A mixed record retained text and discarded other parts. |
| `codex_mirrors` | A matching Codex copy was skipped. |
| `unclosed_fence` | A Markdown fence continued through the end of the file. |

Warnings appear at most once each. Errors throw with `error.code`. A corrupt JSONL record rejects the entire import and includes a one-based `error.line` when available. A malformed multi-line JSON document may lack a precise location. Error messages contain the code only.

| Error code | Meaning |
| --- | --- |
| `input` | The input is not a string. |
| `empty` | Only whitespace or a BOM was supplied. |
| `invalid_json` | JSON syntax failed or a JSONL record was not an object. |
| `unsupported` | The input has no recognized transcript shape. |
| `no_turns` | The recognized structure contains no eligible nonblank text. |

Run `node --test test/parse.test.cjs` to exercise the parser with fictional records.
