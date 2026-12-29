import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, conversation, sleep, OUT, mode }) {
  const until = async (expression) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expression)) return
      await sleep(50)
    }
    throw new Error(`Timed out: ${expression}`)
  }
  const has = (selector) => `!!document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect().width`
  const press = async (selector) => {
    await until(has(selector))
    await ev(`document.querySelector(${JSON.stringify(selector)}).click()`)
  }
  const shot = async (name) => {
    const data = (await cdp('Page.captureScreenshot')).data
    writeFileSync(join(OUT, `stack-${name}-${mode}-${process.env.W ?? 1400}.png`), Buffer.from(data, 'base64'))
  }
  await until(has('[data-anchor="btn.ghMerge"]'))
  await shot('before')
  await ev(`(() => {
    const pr = window.__gh.pr
    const stack = { number: 1, base: 'main', target: 'cart/subtotal', readOnly: false, queued: false, method: 'SQUASH',
      entries: [
        { number: 71, title: '장바구니 소계 계산 분리', branch: 'cart/subtotal', head: 'a'.repeat(40), state: 'OPEN' },
        { number: pr.number, title: '주문에 할인 적용', branch: 'cart/discounts', head: pr.headSha, state: 'OPEN' },
        { number: 73, title: '장바구니에 할인 금액 표시', branch: 'cart/discount-label', head: 'b'.repeat(40), state: 'OPEN' }
      ] }
    window.__handlers['gh.stack'] = async () => ({ stack })
    window.__handlers['gh.openPr'] = async ({ url }) => (window.__openedStackPr = url, { file: '' })
    const mutate = window.__handlers['gh.mutate']
    window.__handlers['gh.mutate'] = async (input) => {
      if (input.mutation.op !== 'mergeStack') return mutate(input)
      window.__sentStack = input.mutation.stack
      window.__handlers['gh.stack'] = async () => ({ stack, result: { status: 'enqueued' } })
      return { stackResult: { status: 'enqueued' } }
    }
  })()`)
  await press('[data-anchor="btn.ghRefresh"]')
  await until(has('[data-anchor="stack.position"]'))
  assert.equal(await ev('!!document.querySelector(\'[data-anchor="btn.ghMerge"]\')'), false, 'a stacked PR never shows ordinary merge')
  await press('[data-anchor="stack.position"]')
  await until(has('#stack-list:popover-open'))
  assert.equal(await ev('document.querySelectorAll("#stack-list li[data-current]").length'), 1)
  await shot('list')
  await press('#stack-list li:first-child button')
  await until('window.__openedStackPr?.endsWith("#73")')
  if (await ev('document.body.classList.contains("list-collapsed")')) await press('[data-anchor="header.list"]')
  await conversation()
  await until(has('[data-anchor="tab.conversation"][aria-selected="true"]'))
  await until(has('[data-anchor="stack.merge"]'))
  assert.equal(await ev('document.querySelector(\'[data-anchor="stack.merge"]\').textContent'), 'PR 2개 병합')
  await shot('merge')
  await press('[data-anchor="stack.merge"]')
  await until('window.__sentStack?.entries.length === 3')
  await until('document.querySelector("#stack-merge-note")?.textContent.includes("대기열")')
  assert.equal(await ev('window.__gh.writes.some((write) => write.op === "merge")'), false)
}
