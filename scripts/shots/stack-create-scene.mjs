import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertCurrentRowAtRest, assertStackContained } from './stack-scene.mjs'

export async function scene({ ev, cdp, conversation, key, sleep, OUT, mode }) {
  const until = async (expression) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expression)) return
      await sleep(50)
    }
    throw new Error(`Timed out: ${expression}`)
  }
  const anchor = (name) => `[data-anchor="${name}"]`
  const has = (selector) => `!!document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect().width`
  const press = async (selector) => {
    await until(has(selector))
    await ev(`document.querySelector(${JSON.stringify(selector)}).click()`)
  }
  const shot = async (name) => {
    await sleep(350)
    const data = (await cdp('Page.captureScreenshot')).data
    writeFileSync(join(OUT, `stack-create-${name}-${mode}-${process.env.W ?? 1400}.png`), Buffer.from(data, 'base64'))
  }
  await until(has(anchor('btn.ghMerge')))
  await shot('before')
  await ev(`(() => {
    const pr = window.__gh.pr
    const offer = { base: 'main', entries: [
      { number: 71, title: '장바구니 소계 계산 분리', branch: 'cart/subtotal', head: 'a'.repeat(40), state: 'OPEN' },
      { number: pr.number, title: '주문에 할인 적용', branch: 'cart/discounts', head: pr.headSha, state: 'OPEN' },
      { number: 73, title: '장바구니에할인금액과적용내역표시'.repeat(8), branch: 'cart/' + 'show-discount-breakdown-'.repeat(6), head: 'b'.repeat(40), state: 'OPEN' }
    ] }
    if (${JSON.stringify(process.env.STACK_VARIANT)} === 'first') offer.entries.push(offer.entries.splice(1, 1)[0])
    window.__handlers['gh.stackOffer'] = async () => ({ offer })
    const mutate = window.__handlers['gh.mutate']
    window.__handlers['gh.mutate'] = async (input) => {
      if (input.mutation.op !== 'createStack') return mutate(input)
      window.__createAttempts = (window.__createAttempts ?? 0) + 1
      if (window.__refuseStack) throw new Error('\u2063i18n:gh.err.invalid' + JSON.stringify({ detail: 'GitHub refused the stack' }))
      if (window.__loseStack) {
        window.__handlers['gh.stackOffer'] = async () => ({})
        throw new Error('\u2063i18n:gh.err.unknownOutcome' + JSON.stringify({ detail: 'create stack' }))
      }
      window.__createdThrough = input.mutation.through
      const stack = { ...offer, number: 1, entries: offer.entries.slice(0, 2), target: 'cart/subtotal', readOnly: false, queued: false }
      window.__handlers['gh.stack'] = async () => ({ stack })
      return { stackChanged: stack }
    }
  })()`)
  await press(anchor('btn.ghRefresh'))
  if (await ev('document.body.classList.contains("list-collapsed")')) await press(anchor('header.list'))
  await conversation()
  await until(has(`${anchor('tab.conversation')}[aria-selected="true"]`))
  await until(has(anchor('btn.ghMerge')))
  await press(anchor('stack.offer'))
  await until(has('.stack-dialog'))
  const bounds = await ev(`(() => {
    const el = document.querySelector('.stack-dialog'), r = el.getBoundingClientRect()
    return r.left >= 0 && r.right <= innerWidth && el.scrollWidth <= el.clientWidth
  })()`)
  assert.equal(bounds, true)
  assert.equal(await ev('document.querySelector("#stack-effects").textContent'), '병합에는 main의 규칙이 적용되고, main의 검사가 스택의 모든 PR에서 실행돼요.')
  await assertCurrentRowAtRest(ev, '.stack-dialog')
  await assertStackContained(ev, '.stack-dialog')
  assert.equal(await ev(`(() => {
    const preview = getComputedStyle(document.querySelector('[data-anchor="stack.create"]'))
    const ordinary = getComputedStyle(document.querySelector('[data-anchor="btn.ghMerge"]'))
    return preview.backgroundColor === ordinary.backgroundColor && preview.color === ordinary.color
  })()`), true)
  await shot('preview')
  if (process.env.STACK_VARIANT === 'first') return
  await key('Escape', 'Escape')
  await until(`!${has('.stack-dialog')}`)
  await until(`document.activeElement?.dataset.anchor === 'stack.offer'`)
  await press(anchor('stack.offer'))
  await press(anchor('stack.exclude'))
  await until('document.querySelectorAll(".stack-dialog .stack-entry").length === 2')
  await ev('window.__refuseStack = true')
  await press(anchor('stack.create'))
  await until('document.querySelector(".stack-dialog [role=alert]")?.textContent.includes("GitHub refused the stack")')
  assert.equal(await ev('window.__createAttempts'), 1)
  await ev('window.__refuseStack = false; window.__loseStack = true')
  await press(anchor('stack.create'))
  await until(`!${has('.stack-dialog')} && !${has(anchor('stack.offer'))}`)
  assert.equal(await ev('window.__createAttempts'), 2)
}
