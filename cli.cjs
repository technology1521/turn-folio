#!/usr/bin/env node
'use strict'
const fs = require('node:fs')
const {parseArgs, TextDecoder} = require('node:util')
const {parse} = require('./parse.js')
const {numbers} = require('./selection.js')
const render = require('./render.js')

const limit = 20 * 1024 * 1024
const formats = new Map([['html', render.html], ['md', render.markdown], ['txt', render.text]])
const options = {
  help: {type: 'boolean', short: 'h'}, list: {type: 'boolean'},
  select: {type: 'string'}, format: {type: 'string'}, lang: {type: 'string'},
  title: {type: 'string'}, note: {type: 'string'}
}
const usage = [
  'node cli.cjs FILE --list [--lang en|zh]',
  'node cli.cjs FILE --select "3-4,8" [--format html|md|txt] [--lang en|zh]',
  '                  [--title TITLE] [--note NOTE]'
].join('\n')

class CliError extends Error {}
function fail(message) {
  throw new CliError(message)
}

function args(argv) {
  let parsed
  try {
    parsed = parseArgs({args: argv, options, allowPositionals: true, tokens: true})
  } catch {
    fail('Invalid option or missing value. Run node cli.cjs --help.')
  }
  const {values: v, positionals, tokens} = parsed
  if (tokens.filter(t => t.kind === 'option').length !== Object.keys(v).length) fail('Use each option once.')
  const lang = v.lang ?? 'en'
  if (!['en','zh'].includes(lang)) fail('Choose --lang en or zh.')
  if (v.help && !positionals.length && Object.keys(v).every(k => k === 'help' || k === 'lang')) {
    return {help: true, lang}
  }
  const modes = Number(v.list === true) + Number(v.select !== undefined)
  if (v.help || positionals.length !== 1 || !positionals[0] || modes !== 1) {
    fail('Supply one FILE or - and choose --list or --select.\n' + usage)
  }
  if (v.list && [v.format,v.title,v.note].some(x => x !== undefined)) fail('Use export options with --select.')
  if (!formats.has(v.format ?? 'html')) fail('Choose --format html, md or txt.')
  if (v.title?.length > 200) fail('Keep the title within 200 characters.')
  if (v.select !== undefined && !v.select.trim()) fail('Supply message numbers after --select.')
  return {...v, lang, file: positionals[0]}
}

async function read(file) {
  if (file !== '-') {
    const stat = fs.statSync(file)
    if (!stat.isFile()) fail('Choose one regular file or use - for stdin.')
    if (stat.size > limit) fail('Input exceeds 20 MiB.')
  }
  const chunks = []
  let total = 0
  const stream = file === '-' ? process.stdin : fs.createReadStream(file)
  for await (const chunk of stream) {
    total += chunk.length
    if (total > limit) fail('Input exceeds 20 MiB.')
    chunks.push(chunk)
  }
  let source
  try {
    source = new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks, total))
  } catch {
    fail('Expected UTF-8 input.')
  }
  if (source.includes('\0')) fail('Expected UTF-8 text without NUL bytes.')
  return source
}

function preview(text) {
  // Bound the work for long messages and keep each preview on one terminal line.
  const snippet = text.slice(0, 240).replace(/[\s\p{Cc}\p{Bidi_Control}]+/gu, ' ').trim()
  const chars = Array.from(snippet)
  return chars.slice(0, 80).join('') + (chars.length > 80 || text.length > 240 ? '…' : '')
}

async function main() {
  const v = args(process.argv.slice(2))
  const zh = v.lang === 'zh'
  if (v.help) {
    const hint = zh ? '用 - 读取标准输入。限 20 MiB UTF-8。默认导出英文 HTML。列表包含消息摘录。'
      : 'Use - for stdin. UTF-8 up to 20 MiB. Defaults to English HTML. Lists include message excerpts.'
    return usage + '\n' + hint + '\n'
  }
  const raw = await read(v.file)
  let turns
  try {
    turns = parse(raw).turns
  } catch (err) {
    const at = Number.isSafeInteger(err.line) ? ' on line ' + err.line : ''
    if (err.code === 'invalid_json') fail('Invalid JSON' + at + '.')
    if (err.code === 'empty' || err.code === 'no_turns') fail('No readable messages.')
    fail('Unrecognized transcript. See FORMATS.md.')
  }
  if (v.list) {
    const roles = zh ? {user:'用户', assistant:'助手'} : {user:'User', assistant:'Assistant'}
    return turns.map(t => '#' + t.id + '\t' + roles[t.role] + '\t' + preview(t.text) + '\n').join('')
  }
  let ids
  try {
    ids = numbers(v.select, turns.length)
  } catch {
    fail('Choose message numbers from 1 to ' + turns.length + ', using ascending ranges.')
  }
  return formats.get(v.format ?? 'html')(ids.map(id => turns[id - 1]), v)
}

// Native errors may carry input fragments or local paths. Only show fixed diagnostics.
process.stdout.on('error', () => { process.exitCode = 1 })
main().then(output => process.stdout.write(output, 'utf8')).catch(error => {
  const message = error instanceof CliError ? error.message : 'Could not read or process the input.'
  process.stderr.write('Turn Folio · ' + message + '\n')
  process.exitCode = 1
})
