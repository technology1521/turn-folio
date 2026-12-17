'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')

const home = pathToFileURL(path.join(__dirname, '../docs/index.html')).href
const channel = process.env.BROWSER_CHANNEL || 'chrome'
let downloads = 0

async function download(page, control, suffix) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(control)])
  assert.equal(file.suggestedFilename(), 'turn-folio.' + suffix)
  const data = fs.readFileSync(await file.path(), 'utf8')
  assert.ok(data.length > 0)
  downloads++
  return data
}
async function fits(p) {
  const widths = await p.evaluate(() => [
    document.documentElement.clientWidth, document.body.scrollWidth,
    ...[...document.querySelectorAll('section,dialog[open],.actions,.buttons,article,pre')]
      .filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className || n.nodeName)
  ])
  assert.deepEqual(widths, [widths[0],widths[0]])
}
async function handoff(p, lang, width) {
  await p.setViewportSize({width,height:820})
  await p.goto(home + '?lang=' + lang)
  assert.equal(await p.locator('html').getAttribute('lang'), lang === 'zh' ? 'zh-CN' : 'en')
  const ids = () => p.locator('#cards article b').allTextContents()
  assert.deepEqual(await ids(), ['#3','#4','#8'])
  assert.equal(await p.locator('#rows input:checked').count(), 3)
  await fits(p)
  await p.click('#pick-5')
  assert.deepEqual(await ids(), ['#3','#4','#5','#8'])
  await p.click('#pick-5')
  await p.selectOption('#filter','code')
  assert.equal(await p.locator('.row').count(), 1)
  assert.deepEqual(await ids(), ['#3','#4','#8'])
  await p.selectOption('#filter','all')
  if (width < 806) await p.click('#showDraft')
  await fits(p)
  for (const [format,ext] of [['html','html'],['markdown','md'],['text','txt']]) {
    await p.selectOption('#format',format)
    await p.click('#preview')
    await fits(p)
    if (format === 'html') {
      const f = p.frameLocator('#sheet')
      await f.locator('article').first().waitFor()
      assert.equal(await f.locator('article').count(), 3)
      assert.equal(await f.locator('script,img,video,a').count(), 0)
      assert.equal(await f.locator('pre').count(),1)
      assert.ok(await f.locator('article').last().innerText().then(t => t.includes('80')))
    }
    const preview = await p.locator('#plain').textContent()
    const data = await download(p,'#confirmSave',ext)
    if (format !== 'html') assert.equal(data, preview)
    for (const keep of ['#3','#4','#8','writeDraft()','80']) assert.ok(data.includes(keep))
    assert.doesNotMatch(data, /Juniper|杜松|#5\b|rehearsal|排练室/)
  }
}
async function paste(p, text) {
  await p.click('#pasteBtn')
  await p.fill('#raw',text)
  await p.click('#load')
}
async function imports(p) {
  await p.setViewportSize({width:1200,height:800})
  await p.goto(home + '?lang=en')
  await paste(p,'{"role":"user","content":"a"}\n{"role":')
  assert.match(await p.locator('#importError').innerText(), /line 2/)
  await p.keyboard.press('Escape')
  assert.equal(await p.locator('#cards article').count(),3)
  const source = [
    {type:'session_meta',payload:{id:'metadata-omitted'}},
    {type:'event_msg',payload:{type:'user_message',message:'Fictional place'}},
    {type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text:'Fictional place'}]}},
    {type:'event_msg',payload:{type:'agent_message',message:'A diagram <img src="https://example.invalid/chart"> & text'}},
    {type:'response_item',payload:{type:'message',role:'assistant',content:[{type:'output_text',text:'Result ready.'}]}}
  ].map(row => JSON.stringify(row)).join('\n')
  await p.setInputFiles('#file', {name:'fictional-path.jsonl',mimeType:'text/plain',buffer:Buffer.from(source)})
  await p.getByText('Your file · Codex · 3 messages').waitFor()
  assert.ok(await p.locator('#save').isDisabled())
  assert.equal(await p.locator('#rows img').count(),0)
  await p.click('#rangeBtn')
  await p.fill('#range','1,4')
  await p.click('#addRange')
  assert.ok(await p.locator('#rangeError').isVisible())
  assert.equal(await p.locator('#cards article').count(),0)
  await p.fill('#range','3, 1-2')
  await p.press('#range','Enter')
  assert.equal(await p.locator('#ranger').isVisible(),false)
  assert.equal(await p.locator('#cards article').count(),3)
  await p.click('#rows [data-edit="1"]')
  await p.fill('#body','   ')
  await p.click('#apply')
  assert.ok(await p.locator('#editError').isVisible())
  await p.fill('#body','Approved wording')
  await p.click('#apply')
  await p.click('#meta')
  await p.fill('#titleInput','Test handoff')
  await p.fill('#noteInput','Review this version.')
  await p.click('#applyMeta')
  await p.click('#lang')
  assert.equal(await p.locator('#docTitle').innerText(),'Test handoff')
  await p.fill('#query','approved')
  assert.equal(await p.locator('.row').count(),1)
  assert.equal(await p.locator('#cards article').count(),3)
  await p.click('#sample')
  await p.locator('#replace [data-close]').click()
  await p.click('#preview')
  const frame = p.frameLocator('#sheet')
  await frame.locator('article').first().waitFor()
  assert.equal(await frame.locator('img').count(),0)
  assert.match(await frame.locator('body').innerText(), /<img src=/)
  const html = await download(p,'#confirmSave','html')
  assert.doesNotMatch(html,/Fictional place|fictional-path|metadata-omitted|<img |<script/i)
  for (const keep of ['Approved wording','Test handoff','Review this version.','Result ready.']) assert.ok(html.includes(keep))
  await p.click('#rows [data-edit="1"]')
  await p.click('#restore')
  await p.click('#apply')
  assert.match(await p.locator('#cards').innerText(),/Fictional place/)
  await paste(p,'## User\nQuestion\n## Assistant\nAnswer')
  await p.click('#replaceYes')
  assert.ok(await p.locator('#save').isDisabled())
  assert.equal(await p.locator('#docNote').innerText(),'')
  assert.equal(await p.locator('#query').inputValue(),'')
  await p.click('#addMatches')
  const mdChat = await download(p,'#save','html')
  assert.doesNotMatch(mdChat,/Test handoff|Fictional|diagram|Review this version/)
  assert.match(mdChat,/Answer/)
}
async function longThread(p) {
  await p.goto(home + '?lang=en')
  const tail = 'Z'.repeat(18000) + 'all the way to the end'
  const rows = Array.from({length:12001},(_,i) => ({
    role:i%2 ? 'assistant' : 'user',content:i === 12000 ? tail : 'item-' + i
  }))
  await p.setInputFiles('#file',{name:'large.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(rows))})
  await p.locator('#pages').waitFor()
  assert.equal(await p.locator('.row').count(),60)
  await p.click('#next')
  assert.ok(await p.locator('#pick-61').isVisible())
  await p.fill('#query','all the way')
  await p.locator('#pick-12001').check()
  await p.locator('#cards [data-edit="12001"]').last().click()
  assert.equal(await p.locator('#body').inputValue(),tail)
  await p.keyboard.press('Escape')
  await p.selectOption('#format','text')
  const text = await download(p,'#save','txt')
  assert.ok(text.includes(tail))
  assert.doesNotMatch(text,/item-/)
  await fits(p)
}
async function run() {
  const browser = await chromium.launch({channel})
  const problems = []
  try {
    const context = await browser.newContext({offline:true,locale:'en-US',acceptDownloads:true})
    const p = await context.newPage()
    p.setDefaultTimeout(5500)
    p.on('request',r => { if (/^https?:/.test(r.url())) problems.push(r.url()) })
    p.on('pageerror',e => problems.push(e.message))
    p.on('console',m => { if (m.type() === 'error') problems.push(m.text()) })
    for (const lang of ['en','zh']) for (const width of [1280,320]) await handoff(p,lang,width)
    await imports(p)
    await longThread(p)
    assert.deepEqual(problems,[])
    assert.equal(downloads,15)
    console.log(channel, downloads, 'offline downloads, 12,001 messages, no external requests')
  } finally { await browser.close() }
}
run().catch(err => { console.error(err); process.exitCode = 1 })
