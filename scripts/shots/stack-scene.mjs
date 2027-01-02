import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function assertStackContained(ev, container) {
  assert.equal(await ev(`(() => {
    const list = document.querySelector(${JSON.stringify(container)}).querySelector('.stack-entries')
    const end = list.getBoundingClientRect().right
    return [...list.querySelectorAll('.stack-entry, .stack-entry-body, b, small')].every(el => el.getBoundingClientRect().right <= end)
      && [...list.querySelectorAll('b, small:has(code)')].some(el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis')
  })()`), true)
}

export async function assertCurrentRowAtRest(ev, container) {
  assert.equal(await ev(`(() => {
    const rows = [...document.querySelectorAll(${JSON.stringify(container + ' .stack-entry')})]
    const current = rows.find(row => row.hasAttribute('data-current'))
    if (!current || rows.length < 2) return false
    const plain = getComputedStyle(rows.find(row => row !== current)).backgroundColor
    return rows.every(row => {
      current.removeAttribute('data-current')
      row.setAttribute('data-current', 'true')
      const style = getComputedStyle(row)
      const corners = [['Top', 'Left'], ['Top', 'Right'], ['Bottom', 'Left'], ['Bottom', 'Right']]
      const rect = row.getBoundingClientRect()
      const square = corners.every(([vertical, horizontal]) => {
        if (parseFloat(style['border' + vertical + horizontal + 'Radius'])) return false
        for (let parent = row.parentElement; parent; parent = parent.parentElement) {
          const css = getComputedStyle(parent)
          const radius = parseFloat(css['border' + vertical + horizontal + 'Radius'])
          if (!radius || css.overflow === 'visible') continue
          const frame = parent.getBoundingClientRect()
          const y = vertical.toLowerCase(), x = horizontal.toLowerCase()
          if (Math.abs(rect[y] - frame[y]) < radius && Math.abs(rect[x] - frame[x]) < radius) return false
        }
        return true
      })
      const highlighted = style.backgroundColor !== plain && style.boxShadow !== 'none'
      row.removeAttribute('data-current')
      current.setAttribute('data-current', 'true')
      return square && highlighted
    })
  })()`), true)
}

export async function scene({ ev, cdp, conversation, sleep, OUT, mode }) {
  const until = async (expression) => {
    for (let i = 0; i < 400; i++) {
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
  if (process.env.STACK_VARIANT === 'wide-titles') {
    await until(has('[data-anchor="btn.ghMerge"]'))
    if (await ev('document.body.classList.contains("list-collapsed")')) await press('[data-anchor="header.list"]')
    await conversation()
    const card = '.stack-merge-box'
    const checks = []
    for (const [layer, name] of ['bottom', 'middle', 'top'].entries()) {
      await ev(`(() => {
        const current = window.__gh.pr
        const entries = [
          { number: 71, title: '카탈로그탐색순서와동기화대상선택규칙'.repeat(8) },
          { number: 72, title: '상품 분류 화면에서 기존 필터를 복원하는 흐름을 정리하고 목록을 다시 불러오는 조건을 조정' },
          { number: 73, title: '가격과 재고를 함께 편집할 때 이전 선택과 검색 조건이 유지되도록 목록의 갱신 순서를 조정' }
        ].map((row, index) => ({
          ...row, number: index === ${layer} ? current.number : row.number,
          head: current.headSha, state: 'OPEN', branch: 'catalog/' + 'inventory-selection-and-filter-restoration-'.repeat(5) + index
        }))
        const stack = { number: 1, base: 'main', target: 'catalog', readOnly: false, queued: false,
          methods: ['SQUASH'], method: 'SQUASH', entries }
        window.__handlers['gh.stack'] = async () => ({ stack })
        window.__handlers['gh.mutate'] = async (input) => {
          window.__stackWrite = input
          return {}
        }
      })()`)
      await press('[data-anchor="btn.ghRefresh"]')
      await until(`document.querySelector('${card} [data-anchor="stack.merge"]')?.textContent.startsWith('PR ${layer + 1}개')`)
      for (const width of [370, 300, 480]) {
        await ev(`document.querySelector('.body').style.gridTemplateColumns = '${width}px minmax(0, 1fr)'; document.querySelector('${card}').scrollIntoView({ block: 'end' })`)
        if (width === 370) await shot(name)
        const layout = await ev(`(() => {
          const pane = document.querySelector('#list-panel'), box = pane.querySelector('${card}')
          const rect = box.getBoundingClientRect()
          const rows = [...box.querySelectorAll('.stack-entry')]
          const bounds = [...box.querySelectorAll('.stack-entries, .stack-entry, .stack-entry-body, .stack-entry-body b, .stack-entry-body small, .stack-base')]
          return {
            width: Math.round(pane.closest('.panel').getBoundingClientRect().width),
            fits: bounds.every(el => {const b = el.getBoundingClientRect(); return b.left >= rect.left && b.right <= rect.right}),
            scrolls: pane.scrollWidth !== pane.clientWidth,
            rows: rows.map(row => Number(/^#(\\d+)/.exec(row.querySelector('small').textContent)[1])),
            clipped: rows.every(row => [...row.querySelectorAll('b, small:has(code)')].every(el => el.scrollWidth > el.clientWidth && el.title && getComputedStyle(el).textOverflow === 'ellipsis')),
            above: rows.filter(row => row.hasAttribute('data-outside-merge')).length
          }
        })()`)
        const numbers = [71, 72, 73]
        numbers[layer] = 1
        checks.push({ label: `${name}/${width}`, actual: layout,
          expected: { width, fits: true, scrolls: false, rows: numbers.reverse(), clipped: true, above: 2 - layer } })
      }
      if (layer === 0) {
        await press('[data-anchor="stack.position"]')
        await until(has('#stack-list:popover-open'))
        await assertStackContained(ev, '#stack-list')
        await press('#stack-list [aria-current="true"]')
      }
      await ev('delete window.__stackWrite')
      await press('[data-anchor="stack.merge"]')
      await until('!!window.__stackWrite')
      const numbers = [71, 72, 73]
      numbers[layer] = 1
      assert.deepEqual(await ev(`(() => {
        const { expectedHead, mutation } = window.__stackWrite
        return { op: mutation.op, method: mutation.method, numbers: mutation.stack.entries.map(row => row.number),
          currentHead: mutation.stack.entries.find(row => row.number === window.__gh.pr.number).head === expectedHead }
      })()`), { op: 'mergeStack', method: 'SQUASH', numbers, currentHead: true })
    }
    assert.deepEqual(checks.map(({ label, actual }) => [label, actual]), checks.map(({ label, expected }) => [label, expected]))
    await ev(`window.__openStack = window.__handlers['gh.stack']`)
    for (const [name, states, queued, readOnly, count] of [
      ['merged-below', ['MERGED', 'OPEN', 'OPEN'], false, false, 1],
      ['closed-above', ['OPEN', 'OPEN', 'CLOSED'], false, false, 2],
      ['queued', ['MERGED', 'OPEN', 'OPEN'], true, false, 1],
      ['read-only', ['OPEN', 'OPEN', 'CLOSED'], false, true, 2]
    ]) {
      await ev(`(() => {
        window.__handlers['gh.stack'] = async () => {
          const { stack } = await window.__openStack()
          const entries = stack.entries.map((entry, index) => ({
            ...entry, number: [71, window.__gh.pr.number, 73][index], state: ${JSON.stringify(states)}[index]
          }))
          return { stack: { ...stack, entries, queued: ${queued}, readOnly: ${readOnly} } }
        }
        document.querySelector('.body').style.gridTemplateColumns = '300px minmax(0, 1fr)'
      })()`)
      await press('[data-anchor="btn.ghRefresh"]')
      await until(`document.querySelector('${card} [data-anchor="stack.merge"]')?.textContent.startsWith('PR ${count}개')`)
      await until(`!!document.querySelector('${card} [data-anchor="stack.merge"]')?.hasAttribute('aria-disabled') === ${queued || readOnly}`)
      const labels = await ev(`[...document.querySelectorAll('${card} .stack-entry')].map(row => {
        const line = row.querySelector('.stack-reason')
        return [line?.textContent ?? '', line?.title ?? '', !line || getComputedStyle(line).whiteSpace === 'nowrap' && getComputedStyle(line).textOverflow === 'ellipsis']
      })`)
      const excluded = '이번 병합에 포함되지 않아요.'
      const upper = states[2] === 'CLOSED' ? '닫힌 PR · ' + excluded : excluded
      const lower = states[0] === 'MERGED' ? '병합됨 · ' + excluded : ''
      assert.deepEqual(labels, [upper, '', lower].map(label => [label, label, true]), name)
      if (!queued && !readOnly) {
        await ev(`document.querySelector('.body').style.gridTemplateColumns = '370px minmax(0, 1fr)'; document.querySelector('${card}').scrollIntoView({ block: 'end' })`)
        await shot(name)
      }
    }
    return
  }
  await until(has('[data-anchor="btn.ghMerge"]'))
  await shot('before')
  const variant = process.env.STACK_VARIANT ?? 'method'
  if (variant === 'method') {
    await ev(`window.__handlers['gh.stack'] = async () => { throw new Error('network') }`)
    await press('[data-anchor="btn.ghRefresh"]')
    await until('document.querySelector("#gh-merge-why")?.textContent.includes("스택을 읽지 못했어요")')
    assert.equal(await ev(`!!document.querySelector('[data-anchor="btn.ghMerge"]')`), false)
  }
  await ev(`(() => {
    const pr = window.__gh.pr
    const stack = { number: 1, base: 'main', target: 'cart/subtotal', readOnly: false, queued: false, method: 'SQUASH', methods: ['SQUASH', 'REBASE'],
      entries: [
        { number: 70, title: '장바구니 항목 정리', branch: 'cart/items', head: 'a'.repeat(40), state: 'OPEN' },
        { number: 71, title: '장바구니 소계 계산 분리', branch: 'cart/subtotal', head: 'a'.repeat(40), state: 'OPEN' },
        { number: pr.number, title: '주문에 할인 적용', branch: 'cart/discounts', head: pr.headSha, state: 'OPEN' },
        { number: 73, title: '장바구니에 할인 금액 표시', branch: 'cart/discount-label', head: 'b'.repeat(40), state: 'OPEN' }
      ] }
    if (${JSON.stringify(variant)} === 'first') stack.entries.push(stack.entries.splice(2, 1)[0])
    if (${JSON.stringify(variant)} === 'blocked') {
      stack.entries[0].reason = 'checks'
      stack.block = { pr: 71, reason: 'checks' }
    }
    if (${JSON.stringify(variant)} === 'queue') stack.queue = true
    window.__handlers['gh.stack'] = async () => window.__unstacked ? {} : ({ stack: { ...stack, queued: !!window.__queued } })
    sessionStorage.setItem('stack-fixture', JSON.stringify(stack))
    window.__handlers['gh.openPr'] = async ({ url }) => (window.__openedStackPr = url, { file: '' })
    const mutate = window.__handlers['gh.mutate']
    window.__handlers['gh.mutate'] = async (input) => {
      if (input.mutation.op !== 'mergeStack') return mutate(input)
      window.__stackSent = (window.__stackSent ?? 0) + 1
      if (window.__nextStackResult) return { stackResult: window.__nextStackResult }
      const pending = { status: 'pending', uuid: '630b9d5e-3f2a-4f7e-8b0c-2d5f9a8c1e42' }
      window.__handlers['gh.stackPoll'] = async () => { window.__pendingReads = (window.__pendingReads ?? 0) + 1; return window.__stackResult ?? pending }
      return { stackResult: pending }
    }
  })()`)
  await press('[data-anchor="btn.ghRefresh"]')
  await until(has('[data-anchor="stack.position"]'))
  assert.equal(await ev('!!document.querySelector(\'[data-anchor="btn.ghMerge"]\')'), false, 'a stacked PR never shows ordinary merge')
  await press('[data-anchor="stack.position"]')
  await until(has('#stack-list:popover-open'))
  await assertCurrentRowAtRest(ev, "#stack-list")
  await shot('list')
  await ev(`window.__openPr = window.__handlers['gh.openPr']; window.__handlers['gh.openPr'] = async () => { throw new Error('Seeded open failure') }; true`)
  await press('#stack-list li:not([data-current]) button')
  await until(`document.querySelector('.workspace-toast')?.textContent.includes('Seeded open failure')`)
  await ev(`window.__handlers['gh.openPr'] = window.__openPr; document.querySelector('.workspace-toast .icon-btn').click()`)
  if (!await ev(has('#stack-list:popover-open'))) await press('[data-anchor="stack.position"]')
  await until(has('#stack-list:popover-open'))
  await press('#stack-list li:not([data-current]) button')
  await until('window.__openedStackPr?.endsWith("#73")')
  if (await ev('document.body.classList.contains("list-collapsed")')) await press('[data-anchor="header.list"]')
  await conversation()
  await until(has('[data-anchor="tab.conversation"][aria-selected="true"]'))
  await until(has('[data-anchor="stack.merge"]'))
  const note = 'document.querySelector("#stack-merge-note")?.textContent.includes("병합됨")'
  if (variant === 'blocked') await until(has('.stack-merge-box .stack-reason'))
  if (variant === 'queue') await until(`document.querySelector('[data-anchor="stack.merge"]').textContent.includes("대기열")`)
  await ev(`document.querySelector('.stack-merge-box').scrollIntoView({ block: 'end' })`)
  await assertCurrentRowAtRest(ev, '.stack-merge-box')
  await shot(variant)
  if (variant !== 'method') return
  const stackEnabled = `document.querySelector('[data-anchor="stack.merge"]')?.getAttribute('aria-disabled') === null`
  await ev(`(() => {
    const api = window.__handlers
    const stack = api['gh.stack'], reload = api['gh.reload']
    window.__heldStack = []
    api['gh.stack'] = async (input) => {
      if (window.__holdStack) await new Promise((done) => window.__heldStack.push(done))
      return stack(input)
    }
    api['gh.reload'] = async (input) => {
      if (window.__failReload) { window.__reloadFailed = true; throw new Error('PR read failed') }
      return reload(input)
    }
    window.__nextStackResult = { status: 'enqueued' }
    window.__holdStack = window.__failReload = true
  })()`)
  await press('[data-anchor="stack.merge"]')
  await until('window.__reloadFailed')
  await sleep(150)
  await press('[data-anchor="stack.merge"]')
  assert.equal(await ev('window.__stackSent'), 1, 'a failed PR read cannot reopen merge')
  await ev(`window.__holdStack = window.__failReload = false; window.__heldStack.splice(0).forEach(done => done())`)
  await until(stackEnabled)

  await ev(`window.__holdStack = true`)
  await press('[data-anchor="stack.merge"]')
  await until('window.__stackSent === 2 && window.__heldStack.length > 0')
  await sleep(250)
  await ev(`window.__olderStack = window.__heldStack.splice(0); document.dispatchEvent(new Event('visibilitychange'))`)
  await until('window.__heldStack.length > 0')
  await ev(`window.__olderStack.forEach(done => done())`)
  await sleep(150)
  await press('[data-anchor="stack.merge"]')
  assert.equal(await ev('window.__stackSent'), 2, 'the overtaken read cannot reopen merge')
  await ev(`window.__holdStack = false; window.__heldStack.splice(0).forEach(done => done()); window.__stackSent = 0`)
  await until(stackEnabled)

  await press('[data-anchor="stack.merge"]')
  await until('window.__stackSent === 1')
  await until(stackEnabled)
  await ev(`window.__queued = true`)
  await press('[data-anchor="btn.ghRefresh"]')
  await until(`document.querySelector('[data-anchor="stack.merge"]')?.getAttribute('aria-disabled') === 'true'`)
  await ev(`window.__queued = false`)
  await press('[data-anchor="btn.ghRefresh"]')
  await until(stackEnabled)

  await ev(`window.__nextStackResult = { status: 'failed', message: 'The stack changed' }`)
  await press('[data-anchor="stack.merge"]')
  await until('document.querySelector("#stack-merge-note")?.textContent.includes("The stack changed")')
  await ev(`window.__unstacked = true`)
  await press('[data-anchor="btn.ghRefresh"]')
  await until(has('[data-anchor="btn.ghMerge"]'))
  await ev(`window.__unstacked = false; window.__nextStackResult = undefined; window.__stackSent = 0`)
  await press('[data-anchor="btn.ghRefresh"]')
  await until(stackEnabled)

  await press('[data-anchor="stack.merge"]')
  await until('window.__stackSent === 1')
  await press('[data-anchor="stack.merge"]')
  assert.equal(await ev('window.__stackSent'), 1)
  await until('window.__pendingReads > 0')
  await sleep(150)
  await ev(`Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange'))`)
  await ev(`window.__stackResult = { status: 'merged' }; const read = window.__handlers['gh.stack']; window.__handlers['gh.stack'] = async () => { const answer = await read(); answer.stack.entries.find(row => row.number === window.__gh.pr.number).state = 'MERGED'; return answer }`)
  await sleep(5200)
  assert.equal(await ev(note), false)
  await until('window.__pendingReads > 0')
  await sleep(150)
  await ev(`Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange'))`)
  await until(note)
  assert.equal(await ev('window.__gh.writes.some((write) => write.op === "merge")'), false)

  // A new frame reads the stack but does not inherit its old merge request.
  await ev('window.__previousStackFrame = true')
  await cdp('Page.reload')
  await until('!window.__previousStackFrame && !!window.__handlers && !!window.__gh')
  await ev(`(() => {
    window.__handlers['gh.stack'] = async () => ({ stack: JSON.parse(sessionStorage.getItem('stack-fixture')) })
    window.__handlers['gh.stackPoll'] = async () => { window.__failedPolls = (window.__failedPolls ?? 0) + 1; throw new Error('offline') }
    window.__handlers['gh.mutate'] = async () => ({ stackResult: { status: 'pending', uuid: '630b9d5e-3f2a-4f7e-8b0c-2d5f9a8c1e42', existing: true } })
  })()`)
  await press('[data-anchor="btn.ghRefresh"]')
  await until(has('[data-anchor="stack.position"]'))
  if (await ev('document.body.classList.contains("list-collapsed")')) await press('[data-anchor="header.list"]')
  await conversation()
  await until(`document.querySelector('[data-anchor="stack.merge"]')?.getBoundingClientRect().width > 0`)
  assert.equal(await ev(`document.querySelector('[data-anchor="stack.merge"]').getAttribute('aria-disabled')`), null)
  assert.equal(await ev('!window.__failedPolls'), true)
  await press('[data-anchor="stack.merge"]')
  for (const count of [1, 2, 3]) {
    await until(`window.__failedPolls === ${count}`)
    await sleep(100)
    if (count < 3) await ev(`document.dispatchEvent(new Event('visibilitychange'))`)
  }
  await until('document.querySelector("#stack-merge-note")?.textContent.includes("결과를 확인하지 못했어요")')
  await ev(`document.dispatchEvent(new Event('visibilitychange'))`)
  await sleep(150)
  assert.equal(await ev('window.__failedPolls'), 3)
  assert.equal(await ev('document.querySelector(".stack-merge-box .link")?.textContent'), 'GitHub에서 새로고침')
  assert.equal(await ev('window.__gh.writes.length'), 0)
}
