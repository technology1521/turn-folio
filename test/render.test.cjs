'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const render = require('../render.js')

function turn(id, text, role = 'user') {
  return { id, role, text, line: 12000 + id }
}

const chosen = Object.freeze([
  Object.freeze(turn(3, 'Where does the path turn?')),
  Object.freeze(turn(9, 'At the old lighthouse.\n\nFollow the coast.', 'assistant'))
])
const options = Object.freeze({ title: 'Trail notes', note: 'Check the tide.', lang: 'en' })

test('exports have the same behavior in Node and a bare browser global', () => {
  const browser = Object.create(null)
  vm.runInNewContext(fs.readFileSync(require.resolve('../render.js'), 'utf8'), browser)
  assert.deepEqual(Object.keys(browser), ['TurnRender'])
  assert.deepEqual(Object.keys(render).sort(), ['html', 'markdown', 'text'])
  for (const key of Object.keys(render)) {
    const doc = render[key](chosen, options)
    assert.equal(typeof doc, 'string')
    assert.equal(browser.TurnRender[key](chosen, options), doc)
    assert.equal(render[key](chosen, options), doc)
  }
})

test('preserves the supplied order, identifiers and paragraphs in every format', () => {
  for (const output of Object.values(render)) {
    const doc = output(chosen, options)
    assert.match(doc, /Trail notes/)
    assert.match(doc, /Handoff note[\s\S]+Check the tide\./)
    assert.match(doc, /#3[\s\S]*User[\s\S]+Where does the path turn\?[\s\S]*#9[\s\S]*Assistant/)
    assert.ok(doc.includes('At the old lighthouse.\n\nFollow the coast.'))
    const reversed = output([chosen[1], chosen[0]], options)
    assert.ok(reversed.indexOf('#9') < reversed.indexOf('#3'))
  }
  assert.equal((render.html(chosen, options).match(/<article /g) || []).length, 2)
})

test('Chinese labels, an empty document and optional notes', () => {
  for (const output of Object.values(render)) {
    const doc = output(chosen, { title: '  岸边\n笔记  ', note: '复核退潮时间。', lang: 'zh' })
    assert.match(doc, /岸边 笔记/)
    assert.match(doc, /交接说明[\s\S]*复核退潮时间。/)
    assert.match(doc, /#3[\s\S]*用户[\s\S]*#9[\s\S]*助手/)
    assert.match(output([], { lang: 'zh', note: ' \t ' }), /对话记录/)
    assert.doesNotMatch(output([], { lang: 'zh', note: ' \t ' }), /交接说明|#1(?: ·|<\/span>)/)
    assert.doesNotMatch(output([]), /<article|Handoff note|undefined/)
  }
  assert.ok(render.html(chosen, { lang: 'zh' }).includes('lang="zh-CN"'))
})

test('does not inspect or serialize any field outside the export contract', () => {
  const entry = { ...turn(29, 'Chosen excerpt.'), source: 'discarded-attachment',
    archive: [{ text: 'unselected-line' }], local: 'unused-folder' }
  for (const key of ['line', 'history', 'messages', 'path', 'toJSON']) {
    Object.defineProperty(entry, key, { enumerable: true, get() { throw Error('read ' + key) } })
  }
  const config = { ...options, folder: 'unused-folder', messages: ['unselected-line'] }
  for (const output of Object.values(render)) {
    const doc = output([entry], config)
    assert.equal(doc, output([turn(29, entry.text)], options))
    assert.doesNotMatch(doc, /discarded-|unselected-|12029|unused-folder/)
  }
})

test('standalone HTML escapes title, note, prose and code in their entirety', () => {
  const unsafe = '</title><script>noop()</script><img src="https://example.invalid/p"><i> & \''
  const doc = render.html([turn(6, unsafe + '\n~~~html\n' + unsafe + '\n~~~')], {
    title: unsafe, note: unsafe
  })
  assert.match(doc, /^<!doctype html>/)
  assert.match(doc, /<style>[\s\S]*@media print/)
  assert.match(doc, /default-src 'none'/)
  assert.match(doc, /overflow-wrap:anywhere/)
  assert.doesNotMatch(doc, /<(?:script|link|img|iframe|video|embed|source|object|a|svg)\b|@import|url\s*\(/i)
  const entity = '&lt;/title&gt;&lt;script&gt;noop()&lt;/script&gt;&lt;img src=&quot;https://example.invalid/p&quot;&gt;&lt;i&gt; &amp; &#39;'
  assert.equal(doc.split(entity).length - 1, 5)
})

test('fenced code retains indentation, tabs, blank lines and trailing spaces', () => {
  const block = '\n\tif (x < 1) {\n    return a[0] && b[1]  \n\t}\n'
  const raw = 'First.\n\n````js\n' + block + '\n```\n````\nLast.'
  const sample = [turn(2, raw, 'assistant')]
  const html = render.html(sample)
  assert.ok(html.includes('<code>' + block.replace('<', '&lt;').replace('&&', '&amp;&amp;') + '\n```</code>'))
  assert.ok(html.indexOf('Last.') > html.indexOf('</pre>'))
  assert.ok(render.markdown(sample).includes(raw))
  assert.ok(render.text(sample).includes(raw))
})

test('a missing closing fence is confined to one message or note', () => {
  for (const marker of ['```', '~~~~', '`````']) {
    const rows = [turn(4, marker + 'txt\n  line\n~~~' + (marker[0] === '~' ? 'x' : '')), turn(7, 'Next.', 'assistant')]
    const md = render.markdown(rows, { note: marker + '\nRead first' })
    assert.ok(md.includes('Read first\n' + marker + '\n\n## #4'))
    assert.ok(md.includes('\n' + marker + '\n\n## #7 · Assistant\n\nNext.'))
    const html = render.html(rows)
    assert.ok(html.indexOf('</pre>') < html.indexOf('#7'))
    assert.equal(html.match(/<article /g).length, 2)
    assert.ok(render.text(rows).includes(rows[0].text))
  }
})

test('prose cannot embed a remote image in Markdown, including reference and wiki syntax', () => {
  const cases = ['![map](https://example.invalid/map)', '![map][ref]\n[ref]: /map.png',
    '![[map.png]]', '<img src="https://example.invalid/map">', '<picture><source srcset="map"></picture>']
  for (const raw of cases) {
    const doc = render.markdown([turn(1, raw)], { title: raw, note: raw })
    assert.doesNotMatch(doc, /!\[|<img|<picture|<source|\[ref\]:/)
    assert.ok(doc.includes('map'))
  }
  const literal = '![map](https://example.invalid/map)'
  assert.ok(render.markdown([turn(1, '~~~md\n' + literal + '\n~~~')]).includes(literal))
})

test('plain text preserves original line endings, literal Markdown and Unicode', () => {
  const raw = '🌊\r\n\r\n    字符\t尾部   \n~~~\n  work()'
  assert.equal(render.text([turn(90, raw)], { title: '海边', lang: 'zh' }), '海边\n\n#90 · 用户\n' + raw + '\n')
  const long = '🌊'.repeat(40000)
  for (const output of Object.values(render)) assert.ok(output([turn(8, long)]).includes(long))
})

test('print keeps brief replies together and lets long text and code span pages', () => {
  const doc = render.html([
    turn(4, 'Last observation after the unfinished code.'),
    turn(7, '核对草图上的位置。', 'assistant'),
    turn(8, 'Tide'.repeat(400)),
    turn(9, '~~~txt\r' + 'x\r'.repeat(90) + '~~~', 'assistant')
  ])
  const groups = Array.from(doc.matchAll(/<article class="([^"]+)">/g), m => m[1])
  assert.deepEqual(groups, ['user compact', 'assistant compact', 'user', 'assistant'])
  assert.match(doc, /@media print[\s\S]*\.compact\{[^}]*break-inside:avoid/)
})

test('a long code listing can flow through page breaks without an inner scroll area', () => {
  const long = Array.from({ length: 850 }, (_, i) => '    record(' + i + ')  ').join('\n')
  const doc = render.html([turn(10, '~~~js\n' + long + '\n~~~'), turn(20, 'After the listing.')])
  assert.ok(doc.includes('<code>' + long + '</code>'))
  assert.ok(doc.indexOf('After the listing.') > doc.indexOf('</code>'))
  assert.doesNotMatch(doc, /overflow(?:-x|-y)?:\s*(scroll|hidden|auto)|max-height\s*:/)
})

test('unsafe fence hints do not become raw attributes or diagram instructions', () => {
  const marks = ['~~~mermaid', '~~~html"><img src="file.png">', '~~~some folder/name.js']
  for (const mark of marks) {
    const rows = [turn(2, mark + '\n  const source = 2\n~~~')]
    assert.ok(render.markdown(rows).includes('~~~\n  const source = 2\n~~~'))
    assert.doesNotMatch(render.html(rows), /<img\b|folder\/|mermaid/)
  }
})

test('separates prose after an invalid opening line from a generated fence', () => {
  const raw = '```bad`hint\nUnfenced\n```js\nconsole.log(1)\n```'
  const doc = render.markdown([turn(2, raw), turn(7, 'Next section.')])
  assert.ok(doc.includes('```js\nconsole.log(1)\n```'))
  assert.ok(doc.includes('## #7 · User\n\nNext section.'))
})

test('rejects unsupported roles, unsafe numbers and non-text values', () => {
  for (const output of Object.values(render)) {
    for (const bad of [null, {}, [turn(0, 'invalid')], [turn(2.5, 'invalid')], [turn(1, {}, 'user')],
      [turn(1, 'invalid', 'system')], [turn(1, 'invalid', 'assistant" class="other')], new Array(1)]) {
      assert.throws(() => output(bad))
    }
    assert.throws(() => output(chosen, { lang: 'fr' }))
    assert.throws(() => output(chosen, { note: 1 }))
    assert.throws(() => output(chosen, { title: [] }))
  }
})
