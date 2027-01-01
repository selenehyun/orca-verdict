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
    assert.equal(await ev(`document.querySelector('${file}').ariaDescription`), 'Not opened')
    const seen = await ev("document.querySelectorAll('.frow.mute').length")
    const total = await ev("document.querySelectorAll('.frow').length")
    await click(file)
    await wait(`document.querySelector('${file}').ariaDescription === 'Opened'`)
    assert.equal(await label(`${coverage} .tx`), `Opened files ${seen + 1}/${total}`)
    await shot('local-seen')
    console.log('PASS local file coverage')
    return
  }

  const isKo = process.env.LOC === 'ko'
  const waiter = isKo ? '에이전트 답변 대기 1' : '1 waiting for the agent'
  const openFiles = isKo ? '파일 탭 열기.' : 'Open the Files tab.'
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
  const viewedText = isKo ? '확인함' : 'Viewed'
  assert.equal(coverageName, `${openFiles} ${viewedText} 3/5`)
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

  const absent = '[data-anchor="file.src/legacy.ts"]'
  await click(`${absent} .fname`)
  await ev(`(() => {
    for (const name of ['gh.load', 'gh.reload']) {
      const read = window.__handlers[name];
      window.__handlers[name] = async (input) => {
        const data = await read(input);
        data.first.viewed.items = data.first.viewed.items.filter(([path]) => !window.__noViewed && path !== 'src/legacy.ts');
        return data;
      };
    }
  })()`)
  await view({})
  await wait(`!!document.querySelector('${absent} .fname')?.ariaDescription`)
  assert.equal(await ev(`document.querySelector('${absent} .fname').ariaDescription`), isKo ? 'GitHub 확인 상태를 알 수 없음' : 'Viewed status unavailable')
  assert.equal(await label(`${absent} .g`), '')
  assert.equal(await ev(`document.querySelector('${absent}').classList.contains('mute')`), false)
  assert.match(await label(`${coverage} .tx`), /3\/5/, 'opening a PR file without a GitHub mark does not count')
  const foot = await boxes('.pfoot')
  await view(Object.fromEntries(tracked.map((path) => [path, 'UNVIEWED'])))
  await wait(`!document.querySelector('${coverage}')`)
  assert.deepEqual(await boxes('.pfoot'), foot)
  await click('#tab-findings')
  await ev("document.querySelector('#tab-findings').focus()")
  await key('ArrowRight', 'ArrowRight')
  assert.ok(await ev("document.activeElement.id === 'tab-files' && document.activeElement.ariaSelected === 'true'"), 'Files opens from Findings with the arrow key')
  for (let i = 0; i < 30; i++) {
    await key('Tab', 'Tab')
    assert.ok(await ev(`!document.activeElement.matches('${coverage}')`))
    if (await ev("document.activeElement.matches('.panel .resize')")) break
  }
  assert.ok(await ev("document.activeElement.matches('.panel .resize')"), 'the list reaches the resize handle without a coverage tab stop')
  await shot('zero-viewed')
  await view({ 'src/text.ts': 'VIEWED' })
  await wait(`document.querySelector('${coverage}')?.ariaLabel === ${JSON.stringify(`${openFiles} ${viewedText} 1/5`)}`)
  assert.deepEqual(await boxes('.pfoot'), foot)
  await shot('one-viewed')
  await ev('window.__noViewed = true')
  await view({})
  await wait(`!document.querySelector('${coverage}')`)
  assert.deepEqual(await boxes('.pfoot'), foot)

  await click('[data-anchor="header.list"]')
  await wait("document.body.classList.contains('list-collapsed')")
  const handoff = { at: '2026-12-18T09:00:00Z', path: 'live', agent: 'claude', terminalId: 'fixture', workspace: 'fixture', key: 'v6;', send: 'fixture-send' }
  const resend = { handoff, status: 'submitted', ...cost({ costUsd: 0 }) }
  await replace([open, accepted], resend)
  await wait(`!!document.querySelector('${action}')`)
  assert.ok(await noCost(), 'a zero estimate stays hidden')
  assert.match(await label(action), isKo ? /다시 보내기/ : /Resend/)
  await ev('document.activeElement.blur()')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: Number(process.env.DSF ?? 1), mobile: false })
  await wait("innerWidth === 320")
  const decidedOne = isKo ? '판정 1/2' : '1/2 decided'
  const blockingOne = isKo ? 'blocking 1개 남음' : 'blocking 1 left'
  const shownCount = (kind) => ev(`(() => {
    const e = document.querySelector('${number} .${kind}');
    return e?.checkVisibility() ? e.innerText : '';
  })()`)
  assert.equal(await shownCount('decided'), decidedOne)
  assert.equal(await shownCount('blocking'), blockingOne)
  const footerAt = await boxes('.bar .send')
  const headerAt = await boxes('.top button')
  const waitingText = `document.querySelector('${number}')?.innerText.includes(${JSON.stringify(waiter)})`
  const at = await ev('new Date().toISOString()')
  const waiting = { ...open, explain: { steps: [], requests: [{ kind: 'question', id: 'ask-discount', text: 'Can it go below zero?', at, agent: true }] } }
  await replace([waiting, accepted], resend)
  await wait(waitingText)
  assert.equal(await label(number), waiter)
  assert.ok(await ev(`(() => {
    const e = document.querySelector('${number} .waiting');
    return e.getBoundingClientRect().right <= innerWidth && e.parentElement.scrollWidth <= e.parentElement.clientWidth + 1;
  })()`), 'the full waiting count is readable at 320px')
  assert.deepEqual(await boxes('.top button'), headerAt, 'the waiting count leaves sent-state buttons in place')
  assert.deepEqual(await boxes('.bar .send'), footerAt)
  await shot('resend-320')

  const answeredAt = await ev('new Date().toISOString()')
  const answered = { ...waiting, explain: { ...waiting.explain, requests: waiting.explain.requests.map((q) => ({ ...q, answeredAt })) } }
  await replace([answered, accepted], resend)
  await wait(`!document.querySelector('${number} .waiting')`)
  assert.equal(await shownCount('decided'), decidedOne)
  assert.equal(await shownCount('blocking'), blockingOne)
  assert.deepEqual(await boxes('.top button'), headerAt, 'buttons stay in place once the answer arrives')
  assert.deepEqual(await boxes('.bar .send'), footerAt)

  await replace([open])
  assert.equal(await shownCount('blocking'), blockingOne, 'a lone blocking count fits at 320px')
  await replace([{ ...open, decision: accepted.decision }, accepted])
  assert.equal(await shownCount('decided'), isKo ? '판정 2/2' : '2/2 decided', 'the completed count fits at 320px')

  await cdp('Emulation.setDeviceMetricsOverride', { width: Number(process.env.W ?? 1400), height: 900, deviceScaleFactor: Number(process.env.DSF ?? 1), mobile: false })
  const decided = [{ ...waiting, decision: accepted.decision }, accepted]
  await replace(decided)
  await wait(`!!document.querySelector('${action}') && ${waitingText}`)
  assert.match(await label(number), /2\/2/)
  assert.match(await label(action), isKo ? /리뷰 완료/ : /Finish review/)
  const sent = { handoff: { ...handoff, key: 'v6;empty-cart:accepted,negative-total:accepted' }, status: 'submitted' }
  await replace(decided, sent)
  await wait(`!!document.querySelector('.top .progress[data-anchor="header.status"]') && ${waitingText}`)
  assert.match(await label(number), /2\/2/)
  assert.equal(await label(`${number} .waiting`), waiter)
  await replace([{ ...answered, decision: accepted.decision }, accepted], sent)
  await wait(`!(${waitingText}) && !!document.querySelector('.top .progress[data-anchor="header.status"]')`)
  console.log('PASS review-numbers')
}
