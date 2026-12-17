'use strict'
const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const {parse} = require('../parse.js')

const lines = rows => rows.map(r => JSON.stringify(r)).join('\n')
const event = (type, message) => ({type: 'event_msg', payload: {type, message}})
const item = (role, text) => ({type: 'response_item',
  payload: {type: 'message', role, content: [{type: role === 'user' ? 'input_text' : 'output_text', text}]}})
const msg = (role, content) => ({role, content})
const claude = (type, content) => ({type, message: msg(type, content)})
const turn = (id, role, text, line) => ({id, role, text, line})

test('one script also works as a browser global without Node', () => {
  const scope = {}
  vm.runInNewContext(fs.readFileSync(require.resolve('../parse.js'), 'utf8'), scope)
  const text = '## User\nMeet by the garden gate.'
  assert.equal(JSON.stringify(scope.TurnParse.parse(text)), JSON.stringify(parse(text)))
})

test('Codex pairs mirrors in either order and preserves repeated rounds', () => {
  const raw = lines([
    {type: 'session_meta', payload: {title: 'fixture'}},
    item('user', '  蓝色 🪁 '), event('user_message', '蓝色 🪁'),
    event('agent_message', 'Found it.'), item('assistant', 'Found it.'),
    event('user_message', '蓝色 🪁'), item('user', '蓝色 🪁'),
    item('assistant', 'Found it.'), event('agent_message', 'Found it.')
  ])
  assert.deepEqual(parse(raw), {format: 'codex', turns: [
    turn(1, 'user', '  蓝色 🪁 ', 2), turn(2, 'assistant', 'Found it.', 4),
    turn(3, 'user', '蓝色 🪁', 6), turn(4, 'assistant', 'Found it.', 8)
  ], skipped: 5, warnings: ['codex_mirrors']})
})

test('Codex counts same-source repetitions, including one unmatched copy', () => {
  const r = parse(lines([event('user_message', 'go'), event('user_message', 'go'), item('user', 'go'),
    item('assistant', 'done'), item('assistant', 'done')]))
  assert.deepEqual(r.turns.map(t => t.line), [1, 2, 4, 5])
  assert.equal(r.skipped, 1)
})

test('Codex task boundaries split runs even when the speaker never changes', () => {
  const result = parse(lines([item('user', 'again'), event('turn_aborted', ''),
    event('task_started', ''), event('user_message', 'again')]))
  assert.deepEqual(result.turns, [turn(1, 'user', 'again', 1), turn(2, 'user', 'again', 4)])
  assert.equal(result.skipped, 2)
})

test('Codex omits tools, environment, injected instructions, reasoning and metadata', () => {
  const r = parse(lines([
    item('system', 'meta'), item('developer', 'meta'), item('user', '<environment_context>\nmeta'),
    item('user', '# AGENTS.md instructions for a fictional project\nmeta'),
    {type: 'turn_context', payload: {message: 'meta'}},
    {type: 'response_item', payload: {type: 'function_call_output', output: 'meta'}},
    {type: 'response_item', payload: {type: 'message', role: 'assistant', channel: 'analysis', content: 'meta'}},
    event('agent_reasoning', 'meta'), event('user_message', '  I saw <environment_context> in a book.  '),
    item('assistant', 'Fine.'), {type: 'event_msg', payload: {type: 'task_complete', last_agent_message: 'Fine.'}}
  ]))
  assert.deepEqual(r.turns, [turn(1, 'user', '  I saw <environment_context> in a book.  ', 9),
    turn(2, 'assistant', 'Fine.', 10)])
  assert.equal(r.skipped, 9)
  assert.ok(!JSON.stringify(r).includes('meta'))
})

test('mixed Codex message keeps only the visible text block', () => {
  const row = item('user', 'Suggest three parks.')
  row.payload.content.unshift({type: 'input_text', text: '<environment_context>placeholder</environment_context>'})
  row.payload.content.push({type: 'input_image', image_url: 'fictional'})
  const r = parse(JSON.stringify(row))
  assert.deepEqual(r.turns, [turn(1, 'user', 'Suggest three parks.', 1)])
  assert.deepEqual(r.warnings, ['text_only'])
})

test('Claude text, tools and thinking blocks stay separated', () => {
  const r = parse(lines([
    claude('user', 'Check this drawing.'),
    claude('assistant', [{type: 'thinking', thinking: 'omit'}, {type: 'text', text: 'Two paths.'},
      {type: 'tool_use', input: {text: 'omit'}}, {type: 'text', text: '  One bridge.  '}]),
    claude('user', [{type: 'tool_result', content: [{type: 'text', text: 'omit'}]}]),
    {...claude('user', 'omit'), isMeta: true}, {...claude('assistant', 'omit'), isSidechain: true},
    {...claude('user', 'omit'), isCompactSummary: true}, {type: 'system', message: msg('user', 'omit')},
    claude('user', '<local-command-stdout>omit</local-command-stdout>'),
    claude('assistant', [{type: 'text', text: 'Ready.'}, {type: 'redacted_thinking', data: 'omit'}])
  ]))
  assert.deepEqual(r, {format: 'claude', turns: [turn(1, 'user', 'Check this drawing.', 1),
    turn(2, 'assistant', 'Two paths.\n  One bridge.  ', 2), turn(3, 'assistant', 'Ready.', 9)],
    skipped: 6, warnings: ['text_only']})
})

test('Gemini CLI uses display content, nested text parts and role mapping', () => {
  const r = parse(JSON.stringify({messages: [
    {type: 'user', content: 'expanded material', displayContent: [{text: 'Only this'}]},
    {type: 'gemini', content: [{thought: true, text: 'omit'}, {text: 'A lantern.'}, {functionCall: {name: 'omit'}}],
      thoughts: [{description: 'omit'}], toolCalls: [{name: 'omit'}]},
    {type: 'info', content: 'omit'}, {type: 'user', content: 'omit', displayContent: []},
    {type: 'gemini', content: '  雨 🌧️\n\n好。  '}
  ]}, null, 2))
  assert.deepEqual(r, {format: 'gemini', turns: [turn(1, 'user', 'Only this', 1),
    turn(2, 'assistant', 'A lantern.', 2), turn(3, 'assistant', '  雨 🌧️\n\n好。  ', 5)],
    skipped: 2, warnings: ['text_only']})
})

test('generic arrays and wrappers preserve repeated turns and original array positions', () => {
  const list = [msg('system', 'omit'), msg('user', '  ring  '), msg('user', '  ring  '),
    msg('tool', 'omit'), msg('assistant', [{type: 'output_text', text: '✓'}, {type: 'tool_call', text: 'omit'}]),
    null, msg('assistant', '   ')]
  const expected = {format: 'messages', turns: [turn(1, 'user', '  ring  ', 2), turn(2, 'user', '  ring  ', 3),
    turn(3, 'assistant', '✓', 5)], skipped: 4, warnings: ['text_only']}
  for (const value of [list, {messages: list}]) assert.deepEqual(parse(JSON.stringify(value)), expected)
})

test('generic JSONL recognizes BOM, whitespace, blank lines, CRLF and one record', () => {
  const user = JSON.stringify(msg('user', ' a \r\n  b  '))
  const asst = JSON.stringify(msg('assistant', '🌴'))
  assert.deepEqual(parse('\uFEFF \r\n' + user + '\r\n\r\n' + asst + '\r\n'), {
    format: 'messages', turns: [turn(1, 'user', ' a \r\n  b  ', 2), turn(2, 'assistant', '🌴', 4)], skipped: 0, warnings: []
  })
  assert.equal(parse('\r\n\n' + user).turns[0].line, 3)
})

test('Markdown preserves indentation, CRLF, empty lines and headings inside a code fence', () => {
  const raw = ['# Workshop', '## System', 'omit', '## User', '', '  我写了 🐦  ', '````md',
    '## Assistant', '```', '## User', '````', '  ok  ', '## Assistant', '~~~', '## User', '~~~', 'end.'].join('\r\n')
  const r = parse(raw)
  assert.deepEqual(r, {format: 'markdown', turns: [
    turn(1, 'user', '  我写了 🐦  \r\n````md\r\n## Assistant\r\n```\r\n## User\r\n````\r\n  ok  ', 4),
    turn(2, 'assistant', '~~~\r\n## User\r\n~~~\r\nend.', 13)], skipped: 1, warnings: []})
})

test('Markdown recognizes only permitted role headings and stops on hidden roles', () => {
  const raw = '## User\n\n## Assistant\n  prose  \n## Details\nkept\n## Tool\nomit\n## Developer\nomit\n## user ##\nMore.'
  assert.deepEqual(parse(raw), {format: 'markdown', turns: [
    turn(1, 'assistant', '  prose  \n## Details\nkept', 3), turn(2, 'user', 'More.', 11)
  ], skipped: 3, warnings: []})
})

test('unfinished fence keeps apparent role headings as literal text', () => {
  const result = parse('## User\n```md\n## Assistant\nstill code')
  assert.deepEqual(result.warnings, ['unclosed_fence'])
  assert.deepEqual(result.turns, [turn(1, 'user', '```md\n## Assistant\nstill code', 1)])
})

test('corrupt JSONL rejects all records with a safe one-based line number', () => {
  const raw = JSON.stringify(msg('user', 'Before')) + '\n\n{"text":"fictional-fragment"\n' + JSON.stringify(msg('assistant', 'After'))
  assert.throws(() => parse(raw), e => e.code === 'invalid_json' && e.line === 3 && !String(e).includes('fictional-fragment'))
  assert.throws(() => parse('broken first row\n' + JSON.stringify(msg('user', 'ok'))), {code: 'invalid_json', line: 1})
})

test('internal analysis in records and content parts stays out of the transcript', () => {
  const r = parse(lines([{...msg('assistant', 'omit'), channel: 'analysis'},
    msg('assistant', [{type: 'text', text: 'omit', visibility: 'hidden'}, {type: 'text', text: 'Public.'}])]))
  assert.deepEqual(r.turns, [turn(1, 'assistant', 'Public.', 2)])
  assert.equal(r.skipped, 1)
  assert.deepEqual(r.warnings, ['text_only'])
})

test('unsupported and empty sources have stable errors', () => {
  for (const [input, code] of [[null, 'input'], [' \n', 'empty'], ['plain notes', 'unsupported'], ['{}', 'unsupported'],
    ['[]', 'no_turns'], ['## User\n  ', 'no_turns'], ['[broken', 'invalid_json'],
    [JSON.stringify([msg('tool', 'omit')]), 'no_turns']]) assert.throws(() => parse(input), {code})
})

test('long transcript retains 20,000 identical user and assistant turns in order', () => {
  const input = Array.from({length: 20000}, (_, n) => msg(n % 2 ? 'assistant' : 'user', 'Repeat 🌊'))
  const r = parse(lines(input))
  assert.equal(r.turns.length, 20000)
  assert.equal(r.skipped, 0)
  assert.deepEqual(r.turns.at(-1), turn(20000, 'assistant', 'Repeat 🌊', 20000))
})
