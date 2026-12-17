// Parse one supplied transcript. No file, network or storage access.
;(function (root) {
  'use strict'

  function fail(code, line) {
    const error = new Error(code)
    error.code = code
    if (line !== undefined) error.line = line
    throw error
  }

  const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
  const role = x => x === 'assistant' || x === 'user'
  const visible = x => typeof x === 'string' && /\S/.test(x)
  const hidden = x => x.isMeta || x.isSidechain || x.isCompactSummary ||
    x.isSynthetic || x.isVisible === false || x.hidden || x.isApiErrorMessage ||
    x.channel === 'analysis' || x.phase === 'analysis' || x.visibility === 'hidden'

  // Recognize whole injected blocks only at their start. Do not search the
  // middle of a real answer for words or tags it happens to quote.
  const context = /^\s*(?:#\s*AGENTS\.md instructions for\b|<(?:environment_context|permissions instructions|instructions|skills_instructions|turn_aborted|collaboration_mode|system-reminder|command-name|local-command-caveat|local-command-stdout|local-command-stderr|task-notification|subagent_notification|ide_opened_file|ide_selection)\b)/i

  function readText(content, format, speaker, warnings) {
    const parts = Array.isArray(content) ? content : [content]
    const values = []
    let omitted = false
    for (const part of parts) {
      let value
      if (typeof part === 'string') value = part
      else if (object(part) && !part.thought && !hidden(part) &&
               (part.type === 'text' || part.type === 'input_text' || part.type === 'output_text' ||
                (format === 'gemini' && part.type === undefined &&
                 !part.functionCall && !part.functionResponse && !part.inlineData && !part.fileData))) {
        value = part.text
      }
      if (typeof value !== 'string' ||
          (speaker === 'user' && format !== 'messages' && context.test(value))) {
        omitted = true
      } else values.push(value)
    }
    const text = values.join('\n')
    if (omitted && visible(text)) warnings.add('text_only')
    return text
  }

  function finish(format, turns, count, warnings) {
    if (!turns.length) fail('no_turns')
    return {format, turns, skipped: count - turns.length, warnings: [...warnings]}
  }

  function markdown(source) {
    const turns = [], warnings = new Set()
    let section, fence, count = 0, line = 0
    function close(end) {
      if (!section || !role(section.speaker)) return
      // Drop the heading separator, not indentation, trailing spaces or
      // additional blank lines. Keep the original newline style in the body.
      const text = source.slice(section.start, end)
        .replace(/^(?:\r\n|\r|\n)/, '')
        .replace(/(?:\r\n|\r|\n)$/, '')
      if (visible(text)) turns.push({id: turns.length + 1, role: section.speaker, text, line: section.line})
    }
    const lines = /([^\r\n]*)(\r\n|\n|\r|$)/g
    while (lines.lastIndex < source.length) {
      const match = lines.exec(source)
      const row = match[1]
      line++
      if (fence) {
        const end = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(row)
        if (end && end[1][0] === fence[0] && end[1].length >= fence.length) fence = null
        continue
      }
      const start = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(row)
      if (start && !(start[1][0] === '`' && start[2].includes('`'))) {
        fence = start[1]
        continue
      }
      const head = /^ {0,3}##[ \t]+(user|assistant|system|developer|tool|function|reasoning)(?:[ \t]+#+)?[ \t]*$/i.exec(row)
      if (!head) continue
      close(match.index)
      section = {speaker: head[1].toLowerCase(), start: lines.lastIndex, line}
      count++
    }
    if (!count) fail('unsupported')
    close(source.length)
    if (fence) warnings.add('unclosed_fence')
    return finish('markdown', turns, count, warnings)
  }

  function records(source) {
    let value
    try {
      value = JSON.parse(source)
    } catch {
      const rows = []
      const lines = source.split(/\r\n|\n|\r/)
      for (let i = 0; i < lines.length; i++) {
        if (!visible(lines[i])) continue
        let row
        try {
          row = JSON.parse(lines[i])
        } catch {
          // A pretty-printed JSON document with invalid syntax is not a
          // JSONL file. Do not report its opening brace as a corrupt row.
          if (!rows.length && /^[ \t]*[\[{][ \t]*$/.test(lines[i])) fail('invalid_json')
          fail('invalid_json', i + 1)
        }
        if (!object(row)) fail('invalid_json', i + 1)
        rows.push({row, line: i + 1})
      }
      return rows
    }
    const list = Array.isArray(value) ? value : value?.messages
    if (Array.isArray(list)) return list.map((row, i) => ({row, line: i + 1}))
    if (!object(value)) fail('unsupported')
    const line = source.slice(0, source.search(/\S/)).split(/\r\n|\n|\r/).length
    return [{row: value, line}]
  }

  function detect(rows) {
    let generic = false, claude = false, gemini = false
    for (const {row} of rows) {
      if (!object(row)) continue
      if (['response_item', 'event_msg', 'session_meta', 'turn_context'].includes(row.type) &&
          object(row.payload)) return 'codex'
      if (role(row.type) && object(row.message)) claude = true
      if (row.type === 'gemini' || (row.type === 'user' && row.role === undefined && 'content' in row)) gemini = true
      if (typeof row.role === 'string') generic = true
    }
    if (claude) return 'claude'
    if (gemini) return 'gemini'
    if (generic || !rows.length) return 'messages'
    fail('unsupported')
  }

  function readRecord(row, format, warnings) {
    if (!object(row) || hidden(row)) return
    let speaker, content, source
    if (format === 'codex') {
      const p = row.payload
      if (!object(p) || hidden(p)) return
      source = row.type
      if (source === 'event_msg') {
        if (p.type === 'user_message') speaker = 'user'
        else if (p.type === 'agent_message') speaker = 'assistant'
        else return
        content = p.message
      } else if (source === 'response_item' && p.type === 'message') {
        if (p.recipient && p.recipient !== 'all') return
        speaker = p.role
        content = p.content
      } else return
    } else if (format === 'claude') {
      const message = row.message
      if (!role(row.type) || !object(message) || hidden(message) ||
          (message.role !== undefined && message.role !== row.type)) return
      speaker = row.type
      content = message.content
    } else if (format === 'gemini') {
      if (row.type === 'user') speaker = 'user'
      else if (row.type === 'gemini') speaker = 'assistant'
      else return
      content = Object.hasOwn(row, 'displayContent') ? row.displayContent : row.content
    } else {
      if (row.type && row.type !== 'message' && row.type !== row.role) return
      speaker = row.role
      content = row.content
    }
    if (!role(speaker)) return
    const text = readText(content, format, speaker, warnings)
    if (visible(text)) return {speaker, text, source}
  }

  // Codex can log one visible message twice in either order. Match copies
  // one for one within a run of the same speaker. Independent repeats from
  // the same source and repeats in subsequent turns must survive.
  function structured(source) {
    const rows = records(source)
    const format = detect(rows)
    const turns = [], warnings = new Set(), pending = new Map()
    let speaker
    for (const {row, line} of rows) {
      if (format === 'codex' && row?.type === 'event_msg' &&
          ['task_started', 'task_complete', 'turn_aborted'].includes(row.payload?.type)) pending.clear()
      const item = readRecord(row, format, warnings)
      if (!item) continue
      if (format === 'codex') {
        if (speaker !== item.speaker) pending.clear()
        speaker = item.speaker
        const key = item.text.replace(/\r\n?/g, '\n').trim()
        const count = pending.get(key) || 0
        const change = item.source === 'event_msg' ? 1 : -1
        pending.set(key, count + change)
        if (count * change < 0) {
          warnings.add('codex_mirrors')
          continue
        }
      }
      turns.push({id: turns.length + 1, role: item.speaker, text: item.text, line})
    }
    return finish(format, turns, rows.length, warnings)
  }

  function parse(raw) {
    if (typeof raw !== 'string') fail('input')
    const source = raw.replace(/^\uFEFF/, '')
    if (!visible(source)) fail('empty')
    if (/^\s*[\[{]/.test(source)) return structured(source)
    // A corrupt JSONL first record may have lost its opening brace.
    if (!/^ {0,3}##[ \t]+(?:user|assistant)\b/im.test(source) &&
        /^[ \t]*\{[ \t]*"(?:type|role|timestamp)"[ \t]*:/m.test(source)) return structured(source)
    return markdown(source)
  }

  const api = Object.freeze({parse})
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.TurnParse = api
})(globalThis)
