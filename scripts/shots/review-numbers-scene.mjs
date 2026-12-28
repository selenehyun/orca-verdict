import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REVIEW_EXT } from '../../src/build.mjs'

export async function scene({ ev, cdp, sleep, OUT }) {
  const before = process.env.NUMBERS_CAPTURE_BEFORE === '1'
  const shot = async (state) => {
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, `numbers-${state}-${process.env.THEME ?? 'dark'}-${process.env.LOC ?? 'ko'}.png`), Buffer.from(data, 'base64'))
  }
  const wait = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(expr + ': ' + await ev('document.body.innerText.slice(0, 1200)'))
  }
  const click = (selector) => ev(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const coverage = '[data-anchor="panel.progress"]'
  const status = 'header [data-anchor="header.status"]'
  await wait("!!window.__gh && !!document.querySelector('#tab-conversation')")
  const initial = await ev('JSON.parse(window.__ackBuffer())')
  const seeded = JSON.parse(readFileSync(new URL(`./sandbox-pr1-finding${REVIEW_EXT}`, import.meta.url), 'utf8')).findings[0]
  const open = { ...seeded, title: 'A discount can produce a negative total' }
  const accepted = { id: 'empty-cart', file: 'src/checkout.ts', line: 4, severity: open.severity, title: 'Handle an empty cart',
    message: 'Skip checkout when the cart is empty.', thread: [], decision: { state: 'accepted', at: '2026-12-18T09:00:00Z' } }
  const replace = (findings, extra = {}) => ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...initial, ...extra, findings }))})`)
  await ev(`Object.assign(window.__gh.viewed, { 'src/cart.ts': 'VIEWED', 'src/checkout.ts': 'VIEWED', 'src/text.ts': 'VIEWED' }); true`)
  await click('[data-anchor="btn.ghRefresh"]')
  await wait(`!!document.querySelector('.file[aria-label="src/text.ts"] .gh-viewed input:checked')`)
  await replace([])
  await click('#tab-findings')
  await wait("!document.querySelector('[data-anchor=\"row.negative-total\"]')")
  await shot('none')
  const empty = await ev(`[
    !!document.querySelector('${status}')?.textContent,
    !!document.querySelector('.top [role="progressbar"]'),
    /0/.test(document.querySelector('#tab-findings').textContent),
    !!document.querySelector('[data-anchor="panel.count"]'),
    !!document.querySelector('[data-anchor="bar.cost"]'),
    !!document.querySelector('.bar .st')
  ]`)
  if (!before) assert.deepEqual(empty, [false, false, false, false, false, false], 'no empty summaries or cost')
  const footer = () => ev("document.querySelector('.bar .send').getBoundingClientRect().x")
  const finishAt = await footer()
  const headerButtons = () => ev("[...document.querySelectorAll('.top .gh-pr button')].map((b) => b.getBoundingClientRect().x)")
  const positions = await headerButtons()
  const fileTab = () => ev("Math.round(document.querySelector('#tab-files').getBoundingClientRect().x)")
  const tabAt = await fileTab()
  await replace([open, accepted])
  await wait(`document.querySelector('${status}')?.textContent.includes('1/2')`)
  await shot('partial')
  if (!before) {
    assert.match(await ev(`document.querySelector('${coverage}').textContent`), /3\/5/, 'two files with findings count as Viewed')
    assert.equal(await footer(), finishAt, 'the finish control stays in place when progress appears')
    assert.deepEqual(await headerButtons(), positions, 'PR controls stay in place when progress appears')
    assert.equal(await fileTab(), tabAt, 'showing the first finding count leaves the Files tab in place')
    await click(coverage)
    await wait("document.querySelector('#tab-files').ariaSelected === 'true'")
    await ev(`[...document.querySelectorAll('.review-order-disclosure[aria-expanded="false"]')].forEach((box) => box.click()); true`)
    assert.deepEqual(await ev("[...document.querySelectorAll('.frow input')].map((f) => f.checked).sort()"), [false, false, true, true, true])
    await click('#tab-findings')
  }
  await click('[data-anchor="header.list"]')
  await wait("document.body.classList.contains('list-collapsed')")
  await shot('folded')
  if (!before) {
    const foldedPositions = await headerButtons()
    const waiting = { ...open, explain: { steps: [], requests: [{ kind: 'question', id: 'ask-discount', text: 'Can it go below zero?', at: new Date().toISOString(), agent: true }] } }
    const text = () => ev(`document.querySelector('${status}').textContent`)
    const idle = await text()
    assert.match(idle, /1\/2/)
    await replace([waiting, accepted], { agentUsage: { review: { model: 'fixture-model', costUsd: 0 } } })
    await wait(`document.querySelector('${status}').textContent !== ${JSON.stringify(idle)} && !!document.querySelector('.bar .cost')`)
    assert.deepEqual(await headerButtons(), foldedPositions, 'the waiting count leaves PR controls in place')
    assert.equal(await footer(), finishAt, 'a newly recorded cost leaves the finish control in place')
    assert.ok(await ev(`(() => {
      const item = document.querySelector('${status}'), box = item.getBoundingClientRect();
      return box.width > 0 && box.right <= innerWidth && item.scrollWidth <= item.clientWidth + 1;
    })()`), 'the header still fits with the list folded and a waiting count')
  }
  console.log('PASS review-numbers', JSON.stringify(empty))
}
