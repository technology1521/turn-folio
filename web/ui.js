;(function () {
  'use strict'
  const $ = id => document.getElementById(id)
  const query = new URLSearchParams(location.search).get('lang')
  let lang = ['en', 'zh'].includes(query) ? query : /^zh\b/i.test(navigator.language) ? 'zh' : 'en'
  const t = (key, args = {}) => TurnText[key][Number(lang === 'zh')].replace(/\{([a-z]+)\}/g, (_, k) => args[k])
  const number = n => n.toLocaleString(lang)
  const perPage = 60
  const limit = 20 * 1024 * 1024
  const suffix = {html:'html', text:'txt', markdown:'md'}
  const mime = {html:'text/html', text:'text/plain', markdown:'text/markdown'}
  let doc, draft, origin, title, note, matches, page, shown, editing, dirty, pending
  let readId = 0, timer, searchTimer
  const el = (tag, cls, value) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (value !== undefined) node.textContent = value
    return node
  }
  function button(id, name, label) {
    const b = el('button', 'bare icon')
    b.title = label
    b.setAttribute('aria-label', label)
    b.dataset[name] = id
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const use = document.createElementNS(svg.namespaceURI, 'use')
    use.setAttribute('href', name === 'edit' ? '#edit' : '#x')
    svg.setAttribute('aria-hidden', true)
    svg.append(use)
    b.append(svg)
    return b
  }
  function announce(msg) {
    clearTimeout(timer)
    $('status').textContent = msg
    timer = setTimeout(() => { $('status').textContent = '' }, 2800)
  }
  function errorText(err) {
    const message = t(Object.hasOwn(TurnText, err.code) ? err.code : 'input')
    return err.line ? message + ' ' + t('badLine', {n:err.line}) : message
  }
  function message(id, body = '') {
    $(id).textContent = body
    $(id).hidden = !body
  }
  function originInfo() {
    const names = {codex:'Codex', claude:'Claude Code', gemini:'Gemini CLI', messages:'JSON', markdown:'Markdown'}
    $('origin').textContent = t(origin) + ' · ' + names[doc.format] + ' · ' + t('rows', {n:number(draft.count)})
    $('origin').classList.toggle('sample', origin === 'demo')
    $('sample').textContent = t(origin === 'demo' ? 'sample' : 'sampleNew')
    const info = doc.warnings.map(key => t(key))
    if (doc.skipped) info.unshift(t('skipped', {n:number(doc.skipped)}))
    message('notice', info.join(' '))
  }
  function translate() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.title = t('docTitle')
    document.querySelectorAll('[data-t]').forEach(n => { n.textContent = t(n.dataset.t) })
    document.querySelectorAll('[data-label]').forEach(n => n.setAttribute('aria-label', t(n.dataset.label)))
    document.querySelectorAll('[data-placeholder]').forEach(n => {
      n.placeholder = t(n.dataset.placeholder)
      n.setAttribute('aria-label', n.placeholder)
    })
    $('lang').textContent = lang === 'zh' ? 'EN' : '中文'
    $('lang').lang = lang === 'zh' ? 'en' : 'zh'
    $('status').textContent = ''
    if (doc) {
      originInfo()
      renderRows()
      renderDraft()
    }
  }
  function refresh(reset = false) {
    clearTimeout(searchTimer)
    matches = draft.search($('query').value, $('filter').value)
    if (reset) {
      page = 0
      $('rows').scrollTop = 0
    }
    page = Math.min(page, Math.max(0, Math.ceil(matches.length / perPage) - 1))
    renderRows()
    renderDraft()
  }
  function renderRows() {
    const rows = $('rows')
    const offset = rows.scrollTop
    const fragment = new DocumentFragment()
    const start = page * perPage
    for (const id of matches.slice(start, start + perPage)) {
      const {role, text} = draft.get(id)
      const row = el('div', 'row' + (draft.has(id) ? ' chosen' : ''))
      const label = el('label')
      const check = el('input')
      check.type = 'checkbox'
      check.checked = draft.has(id)
      check.dataset.pick = id
      check.id = 'pick-' + id
      const content = el('span', 'summary')
      const header = el('span', 'who')
      header.append(el('b', 'mono', '#' + id), el('strong', role, t(role)))
      if (draft.edited(id)) header.append(el('small', 'changed', t('changed')))
      const snippet = el('span', 'short', text.slice(0, 230).replace(/^ {0,3}(?:`{3,}|~{3,})[^\n\r]*/gm, ' ').replace(/\s+/g, ' ').trim() + (text.length > 230 ? '…' : ''))
      snippet.dir = 'auto'
      content.append(header, snippet)
      label.append(check, content)
      row.append(label, button(id, 'edit', t('edit', {n:id})))
      fragment.append(row)
    }
    if (!matches.length) fragment.append(el('div', 'none', t('noMatches')))
    rows.replaceChildren(fragment)
    rows.scrollTop = offset
    $('match').textContent = number(matches.length) + ' / ' + number(draft.count)
    $('addMatches').textContent = t(matches.length === draft.count ? 'addAll' : 'addMatches', {n:number(matches.length)})
    $('addMatches').disabled = !matches.length || matches.every(id => draft.has(id))
    $('clear').disabled = draft.size === 0
    $('pages').hidden = matches.length <= perPage
    $('page').textContent = (page + 1) + ' / ' + Math.ceil(matches.length / perPage)
    $('prev').disabled = page === 0
    $('next').disabled = start + perPage >= matches.length
  }
  function renderDraft() {
    const n = number(draft.size)
    $('count').textContent = t('count', {n, all:number(draft.count)})
    $('showDraft').textContent = t('draft') + ' (' + n + ')'
    $('save').disabled = $('preview').disabled = draft.size === 0
    $('docTitle').textContent = title.trim() || t('untitled')
    message('docNote', note.trim() ? note : '')
    const cards = $('cards')
    const fragment = new DocumentFragment()
    const selection = draft.selected()
    let budget = 64000
    let visible = 0
    for (const {id, role, text} of selection.slice(0, shown)) {
      const article = el('article', role)
      const header = el('header', 'who')
      header.append(el('b', 'mono', '#' + id), el('strong', role, t(role)))
      if (draft.edited(id)) header.append(el('small', 'changed', t('changed')))
      header.append(button(id, 'edit', t('edit', {n:id})), button(id, 'remove', t('remove', {n:id})))
      article.append(header)
      const max = Math.min(1800, Math.max(180, budget))
      const sample = text.slice(0, max)
      budget -= sample.length
      const lines = sample.split(/\r\n?|\n/)
      let pre, marker
      let prose = []
      const flush = () => {
        if (!prose.length) return
        const p = el('p', null, prose.join('\n'))
        p.dir = 'auto'
        article.append(p)
        prose = []
      }
      for (const line of lines) {
        if (pre) {
          const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)
          if (close && close[1][0] === marker[0] && close[1].length >= marker.length) {
            pre = null
          } else pre.append(document.createTextNode(line + '\n'))
          continue
        }
        const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
        if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
          flush()
          marker = open[1]
          pre = el('pre')
          article.append(pre)
        } else prose.push(line)
      }
      flush()
      if (text.length > max) {
        const full = el('button', 'bare', t('readAll') + ' ↗')
        full.dataset.edit = id
        article.append(full)
      }
      fragment.append(article)
      visible++
    }
    if (!draft.size) {
      const empty = el('div', 'empty')
      empty.append(el('h4', '', t('emptyDraft')), el('p', '', t('emptyHint')))
      fragment.append(empty)
    }
    cards.replaceChildren(fragment)
    $('more').hidden = visible >= draft.size
    $('more').textContent = t('more', {n:Math.min(perPage, draft.size - visible)})
    const length = selection.reduce((sum, row) => sum + row.text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '_').length, 0)
    $('total').textContent = draft.size ? t('chars', {n:number(length)}) : t('nothing')
  }
  function showDraft(value) {
    $('desk').classList.toggle('right', value)
    $('showDraft').setAttribute('aria-pressed', String(value))
    $('showSource').setAttribute('aria-pressed', String(!value))
  }
  function install(data, from) {
    doc = data
    draft = TurnSelection.create(doc.turns)
    origin = from
    dirty = false
    shown = perPage
    const demo = from === 'demo'
    title = demo ? t('sampleTitle') : ''
    note = demo ? t('sampleNote') : ''
    if (demo) draft.mark([3,4,8], true)
    $('filter').value = 'all'
    $('query').value = ''
    $('format').value = 'html'
    document.querySelector('.paperWrap').scrollTop = 0
    originInfo()
    showDraft(false)
    refresh(true)
    if (!demo) announce(t('read', {n:number(draft.count)}))
  }
  function use(data, from) {
    if (dirty) {
      pending = {data, from}
      $('replace').showModal()
    } else install(data, from)
  }
  function parse(raw) {
    if (raw.length > limit || new Blob([raw]).size > limit) throw {code:'oversize'}
    if (raw.includes('\0')) throw {code:'input'}
    return TurnParse.parse(raw)
  }
  async function openFiles(files) {
    const ticket = ++readId
    if (files.length !== 1) return message('notice', t('tooMany'))
    const file = files[0]
    if (file.size > limit) return message('notice', t('oversize'))
    message('notice', t('loading'))
    try {
      const bytes = await file.arrayBuffer()
      if (ticket !== readId) return
      if (document.querySelector('dialog[open]')) {
        originInfo()
        return
      }
      const raw = new TextDecoder('utf-8', {fatal:true}).decode(bytes)
      const data = parse(raw)
      originInfo()
      use(data, 'local')
    } catch (err) {
      if (ticket === readId) message('notice', errorText(err))
    }
  }
  function applySelection(ids, on) {
    draft.mark(ids, on)
    dirty = true
    refresh()
  }
  function result() {
    const fmt = $('format').value
    const value = TurnRender[fmt](draft.selected(), {title, note, lang})
    return {fmt, value}
  }
  function preview() {
    try {
      const {fmt, value} = result()
      $('reviewTitle').textContent = t('previewTitle', {fmt:$('format').selectedOptions[0].text, n:number(draft.size)})
      $('sheet').hidden = fmt !== 'html'
      $('plain').hidden = fmt === 'html'
      if (fmt === 'html') {
        $('sheet').title = $('reviewTitle').textContent
        $('sheet').srcdoc = value
      } else {
        $('plain').textContent = value
        $('plain').scrollTop = 0
      }
      $('review').showModal()
    } catch {
      message('notice', t('exportBig'))
    }
  }
  function save() {
    const {fmt, value} = result()
    const link = el('a')
    const url = URL.createObjectURL(new Blob([value], {type:mime[fmt] + ';charset=utf-8'}))
    link.href = url
    link.download = 'turn-folio.' + suffix[fmt]
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    if ($('review').open) $('review').close()
    announce(t('saved'))
  }
  function edit(id) {
    const row = draft.get(id)
    editing = id
    $('editorTitle').textContent = '#' + id + ' · ' + t(row.role)
    $('body').value = row.text
    $('restore').disabled = !draft.edited(id)
    message('editError')
    $('editor').showModal()
    $('body').focus()
    $('body').setSelectionRange(0, 0)
    $('body').scrollTop = 0
  }
  $('body').oninput = () => { $('restore').disabled = false }
  $('restore').onclick = () => {
    $('body').value = draft.original(editing)
    $('restore').disabled = true
    message('editError')
  }
  $('apply').onclick = () => {
    const value = $('body').value
    if (!value.trim()) return message('editError', t('empty'))
    const plain = text => text.replace(/\r\n?/g, '\n')
    if (plain(draft.get(editing).text) !== value) {
      if (plain(draft.original(editing)) === value) draft.reset(editing)
      else draft.edit(editing, value)
      dirty = true
    }
    $('editor').close()
    refresh()
  }
  $('meta').onclick = () => {
    $('titleInput').value = title
    $('noteInput').value = note
    $('headerForm').showModal()
  }
  $('applyMeta').onclick = () => {
    title = $('titleInput').value
    note = $('noteInput').value
    dirty = true
    $('headerForm').close()
    renderDraft()
  }
  $('review').onclose = () => {
    $('sheet').removeAttribute('srcdoc')
    $('plain').textContent = ''
  }
  $('editor').onclose = () => { $('body').value = '' }
  $('headerForm').onclose = () => { $('titleInput').value = $('noteInput').value = '' }
  $('importer').onclose = () => { $('raw').value = '' }
  $('replace').onclose = () => { pending = null }
  $('replaceYes').onclick = () => {
    const next = pending
    $('replace').close()
    install(next.data, next.from)
  }
  $('preview').onclick = preview
  $('confirmSave').onclick = $('save').onclick = save
  $('showSource').onclick = () => showDraft(false)
  $('showDraft').onclick = () => showDraft(true)
  $('more').onclick = () => {
    shown += perPage
    renderDraft()
  }
  $('open').onclick = () => $('file').click()
  $('file').onchange = () => {
    const files = Array.from($('file').files)
    $('file').value = ''
    if (files.length) openFiles(files)
  }
  $('pasteBtn').onclick = () => {
    readId++
    originInfo()
    message('importError')
    $('importer').showModal()
    $('raw').focus()
  }
  $('load').onclick = () => {
    let next
    try { next = parse($('raw').value) }
    catch (err) { return message('importError', errorText(err)) }
    $('importer').close()
    use(next, 'pasted')
  }
  $('sample').onclick = () => {
    readId++
    use(parse(TurnExamples[lang]), 'demo')
  }
  $('help').onclick = () => $('guide').showModal()
  $('lang').onclick = () => {
    lang = lang === 'zh' ? 'en' : 'zh'
    if (origin === 'demo' && !dirty && !$('query').value && $('filter').value === 'all') {
      const fmt = $('format').value
      const mobile = $('desk').classList.contains('right')
      install(parse(TurnExamples[lang]), 'demo')
      $('format').value = fmt
      showDraft(mobile)
    }
    translate()
  }
  $('query').oninput = () => {
    clearTimeout(searchTimer)
    if (draft.count < 500) refresh(true)
    else searchTimer = setTimeout(() => refresh(true), 120)
  }
  $('filter').onchange = () => refresh(true)
  $('prev').onclick = () => { page--; $('rows').scrollTop = 0; renderRows() }
  $('next').onclick = () => { page++; $('rows').scrollTop = 0; renderRows() }
  $('clear').onclick = () => {
    draft.clear()
    shown = perPage
    dirty = true
    refresh()
  }
  $('addMatches').onclick = () => {
    refresh(true)
    applySelection(matches, true)
  }
  $('rangeBtn').onclick = () => {
    $('range').value = ''
    const example = draft.count >= 8 ? '3-4, 8' : draft.count > 2 ? '1-2, 3' : '1'
    $('range').placeholder = example
    $('rangeHint').textContent = t('rangeHint', {n:draft.count, example})
    message('rangeError')
    $('ranger').showModal()
    $('range').focus()
  }
  $('range').onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return
    e.preventDefault()
    $('addRange').click()
  }
  $('addRange').onclick = () => {
    let ids
    try { ids = TurnSelection.numbers($('range').value, draft.count) }
    catch { return message('rangeError', t('rangeError', {n:draft.count})) }
    applySelection(ids, true)
    $('ranger').close()
  }
  $('rows').onchange = e => {
    const check = e.target
    if (!check.dataset.pick) return
    const next = check.id
    applySelection([Number(check.dataset.pick)], check.checked)
    $(next)?.focus({preventScroll:true})
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.hasAttribute('data-close')) b.closest('dialog').close()
    else if (b.dataset.edit) edit(Number(b.dataset.edit))
    else if (b.dataset.remove) applySelection([Number(b.dataset.remove)], false)
  })
  document.addEventListener('dragover', e => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    if (!document.querySelector('dialog[open]')) $('drop').hidden = false
  })
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true })
  document.addEventListener('drop', e => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    $('drop').hidden = true
    if (!document.querySelector('dialog[open]')) openFiles(Array.from(e.dataTransfer.files))
  })
  translate()
  install(parse(TurnExamples[lang]), 'demo')
})()
