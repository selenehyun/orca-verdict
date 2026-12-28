import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REVIEW_EXT } from '../../src/build.mjs'

export async function scene({ ev, cdp, key, sleep, OUT }) {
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
  const number = '.top .review-numbers'
  const action = 'button[data-anchor="header.status"]'
  const label = async (selector) => ev(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`)
  const boxes = (selector) => ev(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => {
    const { x, y } = el.getBoundingClientRect();
    return [x, y].map(Math.round);
  })`)
  const openGroups = async () => {
    const group = '.review-order-disclosure[aria-expanded="false"]'
    for (let i = 0; i < 10 && await ev(`!!document.querySelector('${group}')`); i++) await click(group)
  }

  if (process.argv[6] === 'local') {
    await wait("!!document.querySelector('#tab-files')")
    await click('#tab-files')
    await openGroups()
    const row = '.frow:not(.mute) .fname'
    const name = await ev(`document.querySelector('${row}').closest('.frow').dataset.anchor`)
    const file = `[data-anchor="${name}"] .fname`
    assert.equal(await ev(`document.querySelector('${file}').ariaDescription`), 'Unseen')
    const seen = await ev("document.querySelectorAll('.frow.mute').length")
    const total = await ev("document.querySelectorAll('.frow').length")
    await click(file)
    await wait(`document.querySelector('${file}').ariaDescription === 'Seen'`)
    assert.equal(await label(`${coverage} .tx`), `Seen files ${seen + 1}/${total}`)
    await shot('local-seen')
    console.log('PASS local file coverage')
    return
  }

  const isKo = process.env.LOC === 'ko'
  const waiter = isKo ? '에이전트 답변 대기 1' : '1 waiting for the agent'
  const openFiles = isKo ? '파일 열기.' : 'Open Files.'
  await wait("!!window.__gh && !!document.querySelector('#tab-conversation')")
  const initial = await ev('JSON.parse(window.__ackBuffer())')
  const seeded = JSON.parse(readFileSync(new URL(`./sandbox-pr1-finding${REVIEW_EXT}`, import.meta.url), 'utf8')).findings[0]
  const open = { ...seeded, title: 'A discount can produce a negative total' }
  const accepted = { id: 'empty-cart', file: 'src/checkout.ts', line: 4, severity: open.severity, title: 'Handle an empty cart',
    message: 'Skip checkout when the cart is empty.', thread: [], decision: { state: 'accepted', at: '2026-12-18T09:00:00Z' } }
  const replace = (findings, extra = {}) => ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...initial, ...extra, findings }))})`)
  const view = async (paths) => {
    await ev(`Object.assign(window.__gh.viewed, ${JSON.stringify(paths)}); true`)
    await click('[data-anchor="btn.ghRefresh"]')
  }
  const noCost = () => ev("!document.querySelector('.bar .cost')")
  const cost = (usage) => ({ agentUsage: { review: { model: 'fixture-model', ...usage } } })

  await replace([])
  await click('#tab-findings')
  await wait("!document.querySelector('[data-anchor=\"row.negative-total\"]')")
  assert.deepEqual(await ev(`[
    !!document.querySelector('.top [role="progressbar"]'),
    /0/.test(document.querySelector('#tab-findings').textContent),
    !!document.querySelector('[data-anchor="panel.count"]'),
    !!document.querySelector('.bar .st')
  ]`), [false, false, false, false], 'no empty review summaries')
  assert.ok(await noCost())
  await shot('none')

  const tabs = () => boxes('.tabs button')
  const tabAt = await tabs()
  const nine = Array.from({ length: 9 }, (_, i) => ({ ...open, id: `discount-${i}`, title: `Check discount ${i}` }))
  for (const count of [9, 10, 9]) {
    await replace(count === 9 ? nine : [...nine, open])
    await wait(`document.querySelector('#tab-findings').innerText.endsWith(' ${count}')`)
    assert.deepEqual(await tabs(), tabAt, 'tab buttons stay put across a change in digits')
    assert.doesNotMatch(await label(number), /0\/\d+/, 'no zero decided count')
    if (count === 10) await shot('ten')
  }

  const tracked = ['src/cart.ts', 'src/checkout.ts', 'src/text.ts']
  await view(Object.fromEntries(tracked.map((path) => [path, 'VIEWED'])))
  await wait(`document.querySelector('${coverage} .tx').innerText.includes('3/5')`)
  await replace([open, accepted], cost({ inputTokens: 12 }))
  await wait(`document.querySelector('${number}')?.innerText.includes('1/2')`)
  assert.ok(await noCost(), 'tokens alone do not create a cost')
  const coverageName = await ev(`document.querySelector('${coverage}').ariaLabel`)
  assert.ok(coverageName.startsWith(openFiles) && coverageName.includes('3/5'), coverageName)
  await shot('partial')
  await ev("document.querySelector('#tab-findings').focus()")
  for (let i = 0; i < 30 && !await ev(`document.activeElement.matches('${coverage}')`); i++) await key('Tab', 'Tab')
  assert.ok(await ev(`document.activeElement.matches('${coverage}')`), 'Tab reaches file coverage')
  for (const type of ['keyDown', 'keyUp']) {
    await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  }
  await wait("document.querySelector('#tab-files').ariaSelected === 'true'")
  await openGroups()
  assert.deepEqual(await ev("[...document.querySelectorAll('.frow input')].map((f) => f.checked).sort()"), [false, false, true, true, true])

  const absent = '[data-anchor="file.assets/logo.png"]'
  await click(`${absent} .fname`)
  await ev(`(() => {
    for (const name of ['gh.load', 'gh.reload']) {
      const read = window.__handlers[name];
      window.__handlers[name] = async (input) => {
        const data = await read(input);
        data.first.viewed.items = data.first.viewed.items.filter(([path]) => path !== 'assets/logo.png');
        return data;
      };
    }
  })()`)
  await view({})
  await wait(`!!document.querySelector('${absent} .fname')?.ariaDescription`)
  assert.equal(await ev(`document.querySelector('${absent}').classList.contains('mute')`), false)
  assert.match(await label(`${coverage} .tx`), /3\/5/, 'opening a PR file without a GitHub mark does not count')
  const bar = await boxes(`${coverage} .covbar`)
  await view(Object.fromEntries(tracked.map((path) => [path, 'UNVIEWED'])))
  const zero = isKo ? '확인' : 'Viewed'
  await wait(`document.querySelector('${coverage} .tx').innerText.trim() === '${zero}'`)
  assert.deepEqual(await boxes(`${coverage} .covbar`), bar, 'no Viewed number leaves the progress bar in place')
  await shot('zero-viewed')

  await click('[data-anchor="header.list"]')
  await wait("document.body.classList.contains('list-collapsed')")
  const waiting = { ...open, explain: { steps: [], requests: [{ kind: 'question', id: 'ask-discount', text: 'Can it go below zero?', at: new Date().toISOString(), agent: true }] } }
  const handoff = { at: '2026-12-18T09:00:00Z', path: 'live', agent: 'claude', terminalId: 'fixture', workspace: 'fixture', key: 'v6;' }
  const resend = { handoff, ...cost({ costUsd: 0 }) }
  await replace([open, accepted], resend)
  await wait(`!!document.querySelector('${action}') && !!document.querySelector('.bar .cost')`)
  assert.match(await label('.bar .cost'), /\$0\.000/, 'an explicit zero is still shown')
  assert.match(await label(action), isKo ? /다시 보내기/ : /Resend/)
  const sentIdle = await label(number)
  const footerAt = await boxes('.bar .send')
  const headerAt = await boxes('.top button')
  const waitingText = `document.querySelector('${number}')?.innerText.includes(${JSON.stringify(waiter)})`
  await replace([waiting, accepted], resend)
  await wait(waitingText)
  assert.deepEqual((await label(number)).split(' · ').at(-1), waiter)
  assert.deepEqual(await boxes('.top button'), headerAt, 'the waiting count leaves sent-state buttons in place')
  assert.deepEqual(await boxes('.bar .send'), footerAt)
  await shot('resend-waiting')

  const answered = { ...waiting, explain: { ...waiting.explain, requests: waiting.explain.requests.map((q) => ({ ...q, answeredAt: new Date().toISOString() })) } }
  await replace([answered, accepted], resend)
  await wait(`document.querySelector('${number}')?.innerText === ${JSON.stringify(sentIdle)}`)
  assert.deepEqual(await boxes('.top button'), headerAt, 'buttons stay in place once the answer arrives')
  assert.deepEqual(await boxes('.bar .send'), footerAt)

  await replace([{ ...waiting, decision: accepted.decision }, accepted])
  await wait(`!!document.querySelector('${action}') && ${waitingText}`)
  assert.match(await label(number), /2\/2/)
  assert.match(await label(action), isKo ? /리뷰 완료/ : /Finish review/)
  await shot('done-waiting')
  console.log('PASS review-numbers')
}
