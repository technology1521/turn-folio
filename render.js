;(function (root) {
  'use strict'

  const labels = {
    en: { title: 'Conversation', note: 'Handoff note', user: 'User', assistant: 'Assistant' },
    zh: { title: '对话记录', note: '交接说明', user: '用户', assistant: '助手' }
  }
  const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

  // Snapshot only the visible fields. Never spread or serialize a source record.
  function select(turns, options = {}) {
    if (!Array.isArray(turns)) throw new TypeError('Expected an array of messages.')
    const { lang = 'en', title = '', note = '' } = options
    if (lang !== 'en' && lang !== 'zh') throw new RangeError('Expected en or zh.')
    if (typeof title !== 'string' || typeof note !== 'string') throw new TypeError('Expected a text title and note.')
    const words = labels[lang]
    const rows = []
    for (let i = 0; i < turns.length; i++) {
      const { id, role, text } = turns[i]
      if (!Number.isSafeInteger(id) || id < 1) throw new RangeError('Expected a positive message number.')
      if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string') {
        throw new TypeError('Invalid message role or text.')
      }
      rows.push({ id, role, text, label: words[role] })
    }
    const name = title.replace(/[\r\n\u2028\u2029]+/g, ' ').trim() || words.title
    return { name, lang, words, note: note.trim() ? note : '', rows }
  }

  // Keep syntax highlighting hints. Other hints can invoke diagrams or plug-ins.
  const languages = new Set((
    'bash c c# c++ clojure cpp cs css csv dart diff go graphql html ini java javascript js json jsx ' +
    'kotlin lua markdown md php plain plaintext ps1 py python r rb rs ruby rust scala sh shell sql ' +
    'swift text toml ts tsx txt typescript xml yaml yml zsh'
  ).split(' '))

  // One pass per message. Four backticks can surround a literal triple fence.
  function blocks(text) {
    const parts = []
    const rows = text.split(/\r\n?|\n/)
    let start = 0
    for (let i = 0; i < rows.length; i++) {
      const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(rows[i])
      if (!open || (open[1][0] === '`' && open[2].includes('`'))) continue
      if (i > start) parts.push({ body: rows.slice(start, i).join('\n') })
      const marker = open[1]
      const info = open[2].trim()
      const language = info.length <= 32 && languages.has(info.toLowerCase()) ? info : ''
      start = ++i
      for (; i < rows.length; i++) {
        const close = /^ {0,3}(`+|~+)[\t ]*$/.exec(rows[i])
        if (close && close[1][0] === marker[0] && close[1].length >= marker.length) break
      }
      parts.push({ marker, language, body: rows.slice(start, i).join('\n') })
      start = i + 1
    }
    if (start < rows.length) parts.push({ body: rows.slice(start).join('\n') })
    return parts
  }

  const css = `
:root{color-scheme:light;--ink:#142940;--rust:#ad3823;--muted:#536272;--line:#c6cace}
*{box-sizing:border-box}
body{margin:0;background:#efefe9;color:var(--ink);font:17px/1.72 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
main{max-width:52rem;margin:2rem auto;padding:clamp(1.3rem,6vw,4.6rem);background:#fffdf6;box-shadow:0 3px 24px #1324390b}
header{border-top:5px solid var(--ink);padding:1.15rem 0 1.75rem}
h1,h2,p,pre{margin:0}
h1{font:700 clamp(2rem,5vw,3.2rem)/1.19 Georgia,"Songti SC",serif;letter-spacing:-.02em}
:lang(zh) h1{letter-spacing:.02em}
header small{display:block;margin-top:.85rem;color:var(--muted);font-size:.85rem}
aside{border-left:4px solid var(--rust);padding:.2rem 0 .2rem 1.1rem;margin:.2rem 0 2.1rem}
article{border-top:1px solid var(--line);padding:1.5rem 0 1.8rem}
article:last-child{padding-bottom:0}
h2{font-size:1rem;line-height:1.4;margin-bottom:.7rem;font-weight:750}
h2 span{font:700 .95rem/1.5 ui-monospace,Consolas,monospace;color:var(--rust);margin-right:.8rem}
aside h2,.user h2{color:var(--rust)}
p,pre{white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4}
pre{font:.92rem/1.6 ui-monospace,Consolas,monospace;border:1px solid var(--line);border-radius:.3rem;background:#f1f2ed;padding:1rem}
code{font:inherit}
pre small{display:block;color:var(--muted);font:600 .77rem/1.4 system-ui,sans-serif;letter-spacing:.04em;margin-bottom:.6rem}
p+pre,pre+pre,pre+p{margin-top:.85rem}
@page{margin:17mm 16mm}
@media print{
  body,main{background:white}
  main{margin:0;padding:0;max-width:none;box-shadow:none}
  body{font-size:11pt;line-height:1.55}
  h1{font-size:23pt}
  header{padding:10pt 0 15pt}
  article{padding:12pt 0}
  header,h2,pre small{break-after:avoid;page-break-after:avoid}
  article,aside,pre{break-inside:auto}
  article.compact{break-inside:avoid;page-break-inside:avoid}
  p,pre{widows:2;orphans:2}
  pre{font-size:9pt;padding:8pt;background:white}
}`

  function formatted(text) {
    return blocks(text).map(({ body, marker, language }) => {
      if (!marker) return '<p dir="auto">' + escape(body) + '</p>'
      const caption = language ? '<small>' + escape(language) + '</small>' : ''
      return '<pre dir="ltr">' + caption + '<code>' + escape(body) + '</code></pre>'
    }).join('\n')
  }

  function html(turns, options) {
    const { name, lang, words, note, rows } = select(turns, options)
    const count = rows.length
    const tally = count + (lang === 'zh' ? ' 条消息' : count === 1 ? ' message' : ' messages')
    const heading = escape(name)
    const out = [
      '<!doctype html>',
      '<html lang="' + (lang === 'zh' ? 'zh-CN' : 'en') + '"><head>',
      '<meta charset="utf-8">',
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
      '<meta name="viewport" content="width=device-width,initial-scale=1">',
      '<title>' + heading + '</title><style>' + css + '</style></head>',
      '<body><main><header><h1 dir="auto">' + heading + '</h1><small>' + tally + '</small></header>'
    ]
    if (note) out.push('<aside><h2>' + words.note + '</h2><p dir="auto">' + escape(note) + '</p></aside>')
    for (const row of rows) {
      // Keeping a long listing together would waste the rest of its first page.
      const compact = row.text.length <= 320 && row.text.split(/\r\n?|\n/, 7).length <= 6
      out.push('<article class="' + row.role + (compact ? ' compact' : '') + '"><h2><span>#' + row.id + '</span>' +
        row.label + '</h2>', formatted(row.text), '</article>')
    }
    out.push('</main></body></html>', '')
    return out.join('\n')
  }

  // Encode link delimiters in prose, including reference images and wiki embeds.
  // Numeric entities keep the characters readable without enabling image syntax.
  function prose(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/\[/g, '&#91;').replace(/\]/g, '&#93;')
  }

  function markdownBody(value) {
    return blocks(value).map(({ body, marker, language }) => {
      if (!marker) return prose(body)
      return marker + language + '\n' + body + '\n' + marker
    }).join('\n')
  }

  function markdown(turns, options) {
    const { name, words, note, rows } = select(turns, options)
    const out = ['# ' + prose(name)]
    if (note) out.push('## ' + words.note, markdownBody(note))
    for (const row of rows) out.push('## #' + row.id + ' · ' + row.label, markdownBody(row.text))
    return out.join('\n\n') + '\n'
  }

  function text(turns, options) {
    const { name, words, note, rows } = select(turns, options)
    const out = [name]
    if (note) out.push(words.note + '\n' + note)
    for (const row of rows) out.push('#' + row.id + ' · ' + row.label + '\n' + row.text)
    return out.join('\n\n') + '\n'
  }

  const api = Object.freeze({ html, markdown, text })
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.TurnRender = api
})(globalThis)
