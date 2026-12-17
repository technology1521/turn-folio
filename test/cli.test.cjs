'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')
const {join} = require('node:path')
const {readFileSync} = require('node:fs')
const root = join(__dirname, '..')
const en = 'examples/save-en.json'
const zh = 'examples/save-zh.json'

function run(args, input = '', success = true) {
  const child = spawnSync(process.execPath, ['cli.cjs', ...args], {
    input, cwd:root, windowsHide:true, timeout:15000
  })
  assert.ifError(child.error)
  assert.equal(child.status, success ? 0 : 1, child.stderr.toString())
  if (success) {
    assert.equal(child.stderr.length, 0)
    return new TextDecoder('utf-8', {fatal:true}).decode(child.stdout)
  }
  assert.equal(child.stdout.length, 0)
  assert.doesNotMatch(child.stderr.toString(), /PRIVATE|Juniper|杜松|node:internal|cli\.cjs:\d+/)
  return child.stderr.toString()
}

test('help and invalid command lines never fall back to reading or printing a chat', () => {
  assert.match(run(['--help']), /--select/)
  assert.match(run(['--lang','zh','-h']), /标准输入/)
  for (const args of [
    [], [en], ['-'], ['--list'], [en, zh, '--list'], [en,'--list','--select','1'],
    [en,'--select',''], [en,'--list','--note','PRIVATE'], [en,'--select','2','--select','3'],
    [en,'--select','2','--format','PRIVATE'], [en,'--list','--lang','PRIVATE'],
    [en,'--select','1','--title','a'.repeat(201)], ['PRIVATE.json','--list'], ['.','--list']
  ]) assert.match(run(args, '## User\nPRIVATE', false), /Turn Folio/)
})

test('list shows one numbered row per message and a bounded Unicode preview', () => {
  const rows = run([en,'--list']).trimEnd().split('\n')
  assert.equal(rows.length,8)
  assert.match(rows[2], /^#3\tUser\tAllow one save/)
  assert.match(rows[4], /^#5\tUser\t.*Juniper/)
  const input = JSON.stringify([{role:'assistant', content:'\x1b\n\t' + '🌙'.repeat(81) + '\u202ePRIVATE'}])
  assert.equal(run(['-','--list','--lang','zh'],input),'#1\t助手\t'+'🌙'.repeat(80)+'…\n')
})

test('the demo exports a sparse handoff with the decision, code and test in order', () => {
  for (const fmt of ['html','md','txt']) {
    const out = run([en,'--select','8, 3-4, #4','--format',fmt,'--title','Fix Save','--note','Test retries.'])
    const heading = fmt === 'html' ? /<h2><span>(#\d+)<\/span>/g : /^(?:## )?(#\d+) · /gm
    assert.deepEqual(Array.from(out.matchAll(heading), m => m[1]), ['#3','#4','#8'])
    assert.match(out,/Fix Save[\s\S]*Test retries\.[\s\S]*Allow one save[\s\S]*if \(saving\) return[\s\S]*produced one write/)
    assert.doesNotMatch(out,/Juniper|rehearsal|Can you reproduce|save-en\.json/)
    if (fmt === 'html') assert.match(out,/<pre[^>]*><small>js<\/small><code>/)
    if (fmt === 'md') assert.match(out,/^## #4 · Assistant$/m)
    if (fmt === 'txt') assert.match(out,/^#8 · Assistant\nTwo clicks/m)
  }
})

test('file and stdin agree for Chinese and a UTF-8 BOM, including escaped title and note', () => {
  const args = ['--select','3–4，8','--lang','zh','--title','保存 <修复>','--note','A & B']
  const file = run([zh,...args])
  const stdin = run([...args,'-'],Buffer.concat([Buffer.from('\uFEFF'),readFileSync(join(root,zh))]))
  assert.equal(file,stdin)
  assert.match(file,/<html lang="zh-CN">/)
  assert.match(file,/保存 &lt;修复&gt;[\s\S]*A &amp; B[\s\S]*同一时间只允许保存一次[\s\S]*只写入了一次/)
  assert.doesNotMatch(file,/杜松/)
})

test('Codex duplicates and skipped records do not consume visible numbers', () => {
  const input = [
    {type:'session_meta',payload:{name:'PRIVATE'}},
    {type:'event_msg',payload:{type:'user_message',message:'First?'}},
    {type:'response_item',payload:{type:'message',role:'user',content:'First?'}},
    {type:'event_msg',payload:{type:'agent_message',message:'Second.'}}
  ].map(row => JSON.stringify(row)).join('\n')
  assert.equal(run(['-','--select','2','--format','txt'],input),'Conversation\n\n#2 · Assistant\nSecond.\n')
})

test('reject the whole input or selection on errors without echoing records', () => {
  const cmd = ['-','--select','1']
  const row = '{"role":"user","content":"PRIVATE"}'
  assert.match(run(cmd,row+'\n{"content":"PRIVATE"',false), /line 2/)
  assert.match(run(cmd,Buffer.concat([Buffer.from(row),Buffer.from([0xff])]),false),/UTF-8/)
  assert.match(run(cmd,'## User\nPRIVATE\0',false),/NUL/)
  assert.match(run(cmd,' ',false),/No readable/)
  for (const invalid of ['1,9','1-0','1,,2','PRIVATE']) {
    assert.match(run([en,'--select',invalid], '',false), /1 to 8/)
  }
})

test('measure the 20 MiB stdin boundary in bytes, including multibyte text', () => {
  const limit = 20*1024*1024
  const head = Buffer.from('## User\n🌙\n## Assistant\n')
  const input = Buffer.alloc(limit+1,97)
  head.copy(input)
  const args = ['-','--select','1','--format','txt']
  assert.equal(run(args,input.subarray(0,limit)),'Conversation\n\n#1 · User\n🌙\n')
  assert.match(run(args,input,false), /20 MiB/)
})
