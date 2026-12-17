'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {numbers, create} = require('../selection.js')
const {parse} = require('../parse.js')
const render = require('../render.js')
const rows = parse(JSON.stringify(require('../examples/save-en.json'))).turns

test('number ranges combine, sort and deduplicate before changing a selection', () => {
  assert.deepEqual(numbers(' #8， 3 – #4, 4, 3-5 ', 8), [3,4,5,8])
  for (const bad of ['0','2-1','2-10','2,,3','1.2','2e1','-1','1,','1-','']) {
    assert.throws(() => numbers(bad, 8), RangeError)
  }
  const draft = create(rows)
  draft.mark([2], true)
  assert.throws(() => draft.mark([1, 9], true))
  assert.deepEqual(draft.selected(), [{id:2, role:'assistant', text:rows[1].text}])
})

test('selection follows original order even under filters and after edits', () => {
  const draft = create(rows)
  assert.equal(draft.size, 0)
  draft.mark([8,4,3], true)
  assert.deepEqual(draft.search('BUTTON', 'picked'), [3,4,8])
  assert.deepEqual(draft.search('', 'code'), [4])
  assert.deepEqual(draft.search('juniper', 'picked'), [])
  draft.edit(3, 'Recover after a failure.')
  assert.deepEqual(draft.search('button', 'picked'), [4,8])
  assert.deepEqual(draft.search('', 'edited'), [3])
  assert.equal(draft.original(3), rows[2].text)
  assert.throws(() => draft.edit(3, '  \n'))
  assert.equal(draft.get(3).text, 'Recover after a failure.')
  draft.mark([3], false)
  draft.mark([3], true)
  for (const format of ['html', 'text', 'markdown']) {
    const exported = render[format](draft.selected())
    assert.match(exported, /Recover after a failure\./)
    assert.ok(!exported.includes(rows[2].text))
    assert.doesNotMatch(exported, /Juniper|#5\b/)
    assert.ok(exported.indexOf('#3') < exported.indexOf('#4') && exported.indexOf('#4') < exported.indexOf('#8'))
  }
  draft.clear()
  assert.equal(draft.size, 0)
  assert.equal(draft.changed, 1)
  draft.reset(3)
  assert.equal(draft.get(3).text, rows[2].text)
})

test('a sparse handoff from a long thread carries no source metadata', () => {
  const turns = Array.from({length: 35000}, (_, i) => ({
    id:i+1, role:i%2?'assistant':'user', text:'line '+(i+1), extra:'omit'
  }))
  const draft = create(turns)
  draft.mark(numbers('34998–35000, 1', turns.length), true)
  assert.deepEqual(draft.search('35000', 'assistant'), [35000])
  assert.deepEqual(draft.selected().map(t => t.id), [1,34998,34999,35000])
  assert.ok(!JSON.stringify(draft.selected()).includes('omit'))
})
