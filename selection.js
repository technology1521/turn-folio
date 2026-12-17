// A selection belongs to one parsed document. All edits are in-memory copies.
;(function (root) {
  'use strict'

  function numbers(raw, count) {
    if (typeof raw !== 'string' || !Number.isSafeInteger(count) || count < 1) throw new RangeError('range')
    const spans = raw.replace(/[，、]/g, ',').replace(/[–—]/g, '-').split(',').map(part => {
      const found = /^\s*#?(\d+)(?:\s*-\s*#?(\d+))?\s*$/.exec(part)
      if (!found) throw new RangeError('range')
      const first = Number(found[1])
      const last = Number(found[2] || found[1])
      if (first < 1 || first > last || last > count) throw new RangeError('range')
      return [first, last]
    })
    // Overlapping ranges cost at most one visit per message.
    const ids = []
    let next = 1
    for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) {
      for (let i = Math.max(a, next); i <= b; i++) ids.push(i)
      next = Math.max(next, b + 1)
    }
    return ids
  }

  function create(turns) {
    if (!Array.isArray(turns) || !turns.length ||
        turns.some((t, i) => t.id !== i + 1 || typeof t.text !== 'string' ||
          (t.role !== 'user' && t.role !== 'assistant'))) throw new TypeError('turns')
    const picked = new Set()
    const edits = new Map()
    function source(id) {
      if (!Number.isSafeInteger(id) || id < 1 || id > turns.length) throw new RangeError('id')
      return turns[id - 1]
    }
    function get(id) {
      const t = source(id)
      return { id, role: t.role, text: edits.get(id) ?? t.text }
    }
    function edit(id, text) {
      if (typeof text !== 'string' || !text.trim()) throw new TypeError('empty')
      if (source(id).text === text) edits.delete(id)
      else edits.set(id, text)
    }
    function mark(ids, on) {
      const unique = new Set(ids)
      for (const id of unique) source(id)
      for (const id of unique) {
        if (on) picked.add(id)
        else picked.delete(id)
      }
    }
    function search(query = '', filter = 'all') {
      const needle = query.trim().toLowerCase()
      const result = []
      for (const { id, role, text } of turns) {
        const body = edits.get(id) ?? text
        if (filter === 'picked' && !picked.has(id)) continue
        if (filter === 'edited' && !edits.has(id)) continue
        if ((filter === 'user' || filter === 'assistant') && role !== filter) continue
        if (filter === 'code' && !/^ {0,3}(?:`{3,}|~{3,})/m.test(body)) continue
        if (needle && !body.toLowerCase().includes(needle)) continue
        result.push(id)
      }
      return result
    }
    function selected() {
      return [...picked].sort((a, b) => a - b).map(get)
    }
    return Object.freeze({
      get, edit, mark, search, selected,
      original: id => source(id).text,
      has: id => picked.has(id), edited: id => edits.has(id),
      reset: id => edits.delete(id), clear: () => picked.clear(),
      get size() { return picked.size },
      get changed() { return edits.size },
      get count() { return turns.length }
    })
  }

  const api = Object.freeze({ numbers, create })
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.TurnSelection = api
})(globalThis)
