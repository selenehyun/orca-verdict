import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MCP_NAME } from '../../src/build.mjs'

export async function scene({ flow, flowPath, flowStart, root, site, ev, cdp, click, key, sleep, logs, tab }) {
  const progress = process.env.VERDICT_FLOW_PROGRESS === '1'
  const strip = join(root, '.shots', progress ? `question-progress-${process.env.THEME ?? 'dark'}` : 'flow')
  mkdirSync(strip, { recursive: true })
  const rows = [], frames = []
  const failure = /EXC |handoff\.notThisFile|disk file differs|review file changed on disk|review file on disk is not the text/i
  const line = (s) => String(s).replaceAll('|', '/').replaceAll('\n', ' ')
  async function step(name, fn) {
    const logAt = logs.length, hostAt = flow.logs.length
    let result = 'PASS', detail = ''
    try {
      result = await fn() ?? 'PASS'
      const issues = await ev(`document.body?.innerText.split('\\n').filter(s => /review file changed on disk|review file on disk is not the text|answer was recorded but could not be shown/i.test(s)).concat([...document.querySelectorAll('.question-response')].filter(row => /^• New answer$/.test((row.lastChild?.textContent ?? '').trim())).map(row => 'Empty answer row for ' + row.dataset.question))`)
      assert.ok(!issues?.length, issues?.join('\n'))
      assert.ok(![...logs.slice(logAt), ...flow.logs.slice(hostAt)].some((s) => failure.test(s)), 'frame error or disk refusal')
    } catch (e) {
      result = 'FAIL'
      detail = [e.message, ...logs.slice(logAt).filter((s) => failure.test(s)), ...flow.logs.slice(hostAt).filter((s) => /failed|refused|handoff\.|notification/.test(s))].join(' / ')
    }
    const { data } = await cdp('Page.captureScreenshot')
    const image = String(rows.length + 1).padStart(2, '0') + '-' + name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-') + '.png'
    writeFileSync(join(strip, image), Buffer.from(data, 'base64'))
    frames.push(`<figure><img width="560" src="${image}"><figcaption>${name} — ${result}</figcaption></figure>`)
    rows.push([name, result, detail])
    return result
  }
  const until = async (fn, message, ms = 6000) => {
    const end = performance.now() + ms
    do {
      const value = await fn()
      if (value) return value
      await sleep(100)
    } while (performance.now() < end)
    throw new Error(message)
  }
  const query = (s) => `document.querySelector(${JSON.stringify(s)})`
  const press = async (s, withinCard = false) => {
    const b = await until(() => ev(`(() => {
      const el = ${query(s)}
      if (!el || el.disabled) return
      const card = ${withinCard} && el.closest('.card-body')
      if (card) {
        // Monaco owns its scroll position. Scroll the card without moving the editor's DOM viewport.
        const target = el.getBoundingClientRect(), box = card.getBoundingClientRect()
        card.scrollTop += target.top + target.height / 2 - box.top - box.height / 2
      } else el.scrollIntoView({ block: 'center' })
      const b = el.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2
      if (card) {
        const diff = card.closest('.diff')
        const viewport = diff.getBoundingClientRect()
        if (y < viewport.top || y >= viewport.bottom) {
          diff.scrollTop += y - viewport.top - viewport.height / 2
          return
        }
      }
      return b.width && b.height && el.contains(document.elementFromPoint(x, y)) && [x, y]
    })()`), 'button unavailable: ' + s)
    await click(...b)
  }
  const keyboardFocus = async (selector) => ev(`(() => {
    const el = ${query(selector)}
    if (!el || el.disabled) return false
    el.focus()
    return document.activeElement === el
  })()`)
  async function typeIn(selector, text, replace = false) {
    await until(async () => {
      if (await ev(`${query(selector)}?.value === ${JSON.stringify(text)}`)) return true
      if (await keyboardFocus(selector)) {
        if (replace) await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', commands: ['selectAll'] })
        await cdp('Input.insertText', { text })
      }
    }, 'typed text did not reach ' + selector)
  }
  async function open(panel) {
    await flow.open()
    const appearance = progress ? `locale=ko&theme=${process.env.THEME ?? 'dark'}` : 'locale=en'
    await cdp('Page.navigate', { url: `${site}/index.html?flow=${panel}&gh=checkout&${appearance}&level=normal&director=off#${flowPath}` })
    await until(() => ev('window.__review?.()?.id'), 'seeded review is missing')
    await showFindings()
    await until(() => flow.reported(panel), 'review frame did not report its status: ' + panel)
  }
  async function reopen() {
    await cdp('Page.navigate', { url: 'about:blank' })
    await until(() => ev("location.href === 'about:blank'"), 'old frame did not close')
    await open('reopened')
  }
  async function showFindings() {
    const tab = '[data-anchor="tab.findings"]'
    await until(async () => {
      const selected = await ev(`${query(tab)}?.getAttribute('aria-selected')`)
      if (selected === 'true') return true
      if (selected === 'false') await press(tab)
    }, 'Findings tab did not open')
  }
  async function unfoldDecided() {
    await showFindings()
    const fold = '[data-anchor="fold.decided"] button'
    await until(async () => {
      const expanded = await ev(`${query(fold)}?.getAttribute('aria-expanded')`)
      if (expanded !== 'false') return true
      await press(fold)
    }, 'decided findings did not expand')
  }
  const focus = async (id) => {
    await unfoldDecided()
    await press(`[data-anchor="row.${id}"]`)
    await until(() => ev(`!!${query(`[data-anchor="row.${id}"][aria-current="true"]`)}`), 'finding did not focus: ' + id)
  }
  let traceSelector
  async function ask(phase, question, panel = 'initial') {
    flow.phase(phase)
    await until(() => ev(`${query('[data-anchor="header.agent"]')}?.innerText.toLowerCase().includes('codex')`), 'Codex session did not attach')
    const last = await ev('window.__review().findings[0].explain?.requests.at(-1)?.id')
    await focus('negative-total')
    await ev('document.activeElement.blur()')
    await key('?', 'Slash', 8)
    if (phase === 'trace') {
      await until(() => keyboardFocus('.ask-more textarea'), 'trace question box did not open')
      await key('2', 'Digit2')
    } else {
      await typeIn('.ask-more textarea', question)
      await keyboardFocus('.ask-more textarea')
      await key('Enter', 'Enter', process.platform === 'darwin' ? 4 : 2)
    }
    await until(() => !!flow.job(), 'worker never delivered the question', 7000)
    const answer = await flow.job()
    if (answer.unavailable) return 'not run: ' + answer.unavailable
    assert.ok(!answer.error, answer.error)
    const id = await until(async () => {
      const current = await ev('window.__review().findings[0].explain?.requests.at(-1)?.id')
      return current !== last && current
    }, 'the tab did not record a new question')
    const tool = phase === 'trace' ? 'review_add_explain_steps' : 'review_answer'
    assert.ok(answer.tools.includes(tool), 'agent did not answer through ' + tool + (answer.rejected?.length ? ' (failed MCP calls: ' + answer.rejected.join(', ') + ')' : ''))
    const finding = flow.read(panel).findings[0]
    const request = finding.explain?.requests.find((q) => q.id === id)
    const trace = phase === 'trace'
    const expected = trace
      ? finding.explain?.steps.find((s) => s.kind === 'trace' && request?.stepIds?.includes(s.id))?.hops[0]?.note
      : finding.thread.findLast((m) => m.from === 'agent' && m.requestId === id)?.text
    assert.ok(expected?.trim(), 'the agent did not save a nonempty answer for ' + id)
    const row = '.question-response[data-question=' + JSON.stringify(id) + ']'
    await until(() => ev(`${query(row + (trace ? ' .answer-text > div' : ' .answer-text'))}?.textContent.includes(${JSON.stringify(expected)})`), 'the saved answer was not drawn on its question row')
    if (trace) traceSelector = row
  }
  const expected = [null, null, null]
  const ids = ['negative-total', 'checkout', 'format']
  const screen = () => ev(`window.__review().findings.map(f => f.decision?.state ?? null)`)
  const save = () => ev('window.__save().then(() => true).catch(e => ({ error: e.message }))')
  async function sameDecisions() {
    assert.deepEqual(await screen(), expected, 'tab decisions')
    assert.deepEqual(flow.decide(), expected, 'disk decisions')
    await unfoldDecided()
    assert.deepEqual(await ev(`${JSON.stringify(ids)}.map(id => !!document.querySelector('[data-anchor="row.' + id + '"].mute'))`), expected.map(Boolean), 'screen decision marks')
  }
  async function persist() { assert.equal(await save(), true, 'host save failed'); await sameDecisions() }

  if (progress) {
    await open('initial')
    await focus('negative-total')
    await until(() => ev(`${query('[data-anchor="header.agent"]')}?.innerText.toLowerCase().includes('codex')`), 'attached agent is missing')
    for (const [name, selector] of [['finding', '.card'], ['walkthrough', '.walk:not([hidden])']]) {
      const reduced = name === 'walkthrough'
      await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] })
      await ev('document.activeElement.blur()')
      if (name === 'walkthrough') {
        await key('e', 'KeyE')
        await until(() => ev(`!!${query('.walk:not([hidden]) .walk-note')}`), 'walkthrough did not open')
        await ev('document.activeElement.blur()')
      }
      if (reduced) await ev(`(() => {
        const bubble = ${query('.ac-question')}
        if (!bubble) return
        const observer = new MutationObserver(() => {
          if (bubble.hidden) return
          window.__questionStartWidth = [bubble.offsetWidth, bubble.parentElement.getBoundingClientRect().width]
          observer.disconnect()
        })
        observer.observe(bubble, { attributeFilter: ['hidden'] })
      })()`)
      await key('?', 'Slash', 8)
      if (name === 'walkthrough') {
        await until(() => keyboardFocus(`${selector} .ask-more textarea`), 'walkthrough question box did not open')
        await key('2', 'Digit2')
      } else {
        await typeIn(`${selector} .ask-more textarea`, '할인을 적용하는 이유가 무엇인가요?')
        await key('Enter', 'Enter', process.platform === 'darwin' ? 4 : 2)
      }
      const status = async (row, text) => ev(`(() => {
        const el = ${query(row)}
        if (!el?.textContent.includes(${JSON.stringify(text)})) return false
        const { x, y, width, height } = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(x + width / 2, y + Math.min(10, height / 2)))
      })()`)
      const scope = `${selector} .question-response`
      const before = `${scope}:last-child .question-progress`
      if (await step(`${name} sending`, async () => {
        await until(() => status(before, '에이전트에게 전달하는 중'), 'sending status is not visible')
      }) !== 'PASS') break
      await step(`${name} cursor waiting`, async () => {
        await until(() => ev(`(() => {
          const dots = ${query('.ac-question.waiting .ac-question-dots')}
          if (!dots || dots.children.length !== 3) return false
          const { x, y, width, height } = dots.getBoundingClientRect()
          return dots.closest('.ac').contains(document.elementFromPoint(x + width / 2, y + height / 2))
        })()`), 'the waiting cursor is not visible')
      })
      if (!reduced) await step('Waiting cursor pins to the editor edge', async () => {
        const start = await ev(`${query('.diff')}.scrollTop`)
        try {
          await ev(`${query('.diff')}.scrollTop = ${start} + 400`)
          await until(() => ev(`(() => {
            const cursor = ${query('.ac-question.waiting:not([hidden])')}?.parentElement
            const viewport = ${query('.diff')}
            return cursor && Math.abs(cursor.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 8) < 2
          })()`), 'waiting cursor did not pin above the editor')
        } finally {
          await ev(`${query('.diff')}.scrollTop = ${start}`)
        }
      })
      if (reduced) await step('Reduced motion waiting snaps', async () => {
        assert.ok(await ev(`(() => {
          const bubble = ${query('.ac-question.waiting:not([hidden])')}
          const [width, cursorWidth] = window.__questionStartWidth ?? []
          return bubble && width > 0 && width === cursorWidth
            && getComputedStyle(bubble.querySelector('i')).animationName === 'none'
        })()`), 'reduced motion should show a static waiting bubble')
      })
      flow.holdReload(name === 'walkthrough')
      await until(flow.releaseSend, 'the worker did not dispatch the question')
      const request = flow.read('initial').findings[0].explain.requests.at(-1)
      if (name === 'walkthrough') assert.ok(request.walkStop, 'the worker did not save the question at its step')
      const row = `${scope}[data-question="${request.id}"]`
      if (await step(`${name} waiting`, async () => {
        await until(() => status(`${row} .question-progress`, '답변 대기'), 'waiting status vanished after terminal acceptance')
        const elapsed = `${query(`${row} .question-elapsed`)}?.textContent`
        const first = await ev(elapsed)
        assert.match(first, /^\d+:\d{2}$/)
        await until(async () => {
          const next = await ev(elapsed)
          return /^\d+:\d{2}$/.test(next) && next !== first
        }, 'waiting timer did not advance')
      }) !== 'PASS') break
      await until(flow.reloadHeld, 'the acknowledgement reload did not start')
      // The walkthrough's question stays in sight; the card's is scrolled away, so its answer opens at the cursor.
      if (reduced) await ev(`(() => {
        window.__answerPlace = { landed: false, bubble: false }
        new MutationObserver(() => {
          if (${query(row + '.question-landed')}) window.__answerPlace.landed = true
          if (${query('.ac-question:not([hidden]):not(.waiting)')}) window.__answerPlace.bubble = true
        }).observe(document.body, { subtree: true, childList: true, attributeFilter: ['class', 'hidden'] })
      })()`)
      else {
        await ev(`${query('.diff')}.scrollTop = 1e6`)
        await until(() => ev(`!(${query(row)}?.getBoundingClientRect().bottom > ${query('.diff')}.getBoundingClientRect().top)`), 'the card is still on screen')
      }
      if (name === 'finding') flow.saveOtherTab()
      const notices = await ev('window.__answerNotices ?? 0')
      const reloads = await ev('window.__flowReloads ?? 0')
      await until(flow.releaseAnswer, 'fake agent did not read the question over MCP')
      assert.ok(!(await flow.job())?.error, (await flow.job())?.error)
      try {
        if (name === 'finding') {
          await until(() => ev(`(window.__answerNotices ?? 0) > ${notices}`), 'answer notification did not arrive during the earlier reload', 9000)
        } else {
          flow.wakeWatcher()
          await until(() => ev(`window.__review().findings[0].explain.requests.find(q => q.id === ${JSON.stringify(request.id)})?.answeredAt`), 'file watcher did not deliver the newer answer')
        }
      } finally { flow.releaseReload() }
      const arrived = () => step(`${name} arrived`, async () => {
        await until(() => ev(`(window.__flowReloads ?? 0) > ${reloads}`), 'earlier reload did not finish')
        if (name === 'walkthrough') assert.ok(await ev(`window.__review().findings[0].explain.requests.find(q => q.id === ${JSON.stringify(request.id)})?.answeredAt`), 'the earlier reload replaced the newer answer in the buffer')
        await until(() => status(`${row} .answer-text`, '음수 합계가 결제에 전달되지 않도록 막습니다.'), 'MCP answer is not visible at its question')
        if (name === 'finding') assert.equal(await ev('window.__review().summary'), 'A separate tab saved this review.')
        if (name === 'walkthrough') assert.ok(await ev(`${query(`${row} button`)}?.textContent.includes('따라가기')`), 'trace answer lost its Follow action')
      })
      if (reduced) {
        if (await arrived() !== 'PASS') break
        await step(`${name} answer only at its step`, async () => {
          assert.deepEqual(await ev('window.__answerPlace'), { landed: true, bubble: false })
        })
      } else {
        await step(`${name} cursor answer`, async () => {
          const bubble = `.ac-question[data-question="${request.id}"]:not([hidden]):not(.waiting)`
          await until(() => ev(`(() => {
            const answer = ${query(bubble)}
            return answer?.textContent.includes('검토가 끝났습니다.')
              && Math.abs(answer.parentElement.getBoundingClientRect().width - answer.offsetWidth) < 1
          })()`), 'the cursor did not open the full answer')
          assert.equal(await ev(`${query(bubble + ' strong')}?.textContent`), '검증 순서')
          await until(() => ev(`!!${query(bubble + ' .diagram-image:not([hidden]) svg')}`), 'the answer did not render the Mermaid diagram')
        })
        await step(`${name} cursor closed`, async () => {
          await until(() => ev(`!!${query('.ac-question:not([hidden]) .ac-question-close')}`), 'the answer has no close button', 1000)
          const closeState = await ev(`(() => {
            const button = ${query('.ac-question-close')}
            const cursor = button.closest('.ac')
            button.click()
            return { flying: cursor.getAnimations().length > 0, highlighted: !!${query(row + '.question-landed')} }
          })()`)
          assert.deepEqual(closeState, { flying: true, highlighted: false })
          await until(() => ev(`!!${query(row + '.question-landed')} && !${query('.ac-question:not([hidden])')}`), 'the matching answer row was not highlighted')
        })
        if (await arrived() !== 'PASS') break
      }
    }
    await step('Finish after closing and reopening', async () => {
      await reopen()
      await flow.finish()
      await until(() => ev(`!!${query('.summary .send-review')}`), 'finish dialog did not open in the reopened review')
    })
    for (const row of rows) console.log(row.join(' | '))
    return rows.length === 14 && rows.every((row) => row[1] === 'PASS') ? 0 : 1
  }

  await step('Open latest', async () => {
    const origin = new URL(site).origin
    const unauthorized = await fetch(origin + '/flow', {
      method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ panel: 'initial', name: 'host.read' })
    })
    assert.equal(unauthorized.status, 403, 'flow RPC accepted a request without its token')
    await open('initial')
    await sameDecisions()
  })
  await step('Plain question over 4096 context', async () => {
    assert.ok(await ev('window.__review().findings[0].message.length > 4096'))
    return ask('plain', 'Why does VIP need a clamp?')
  })
  const trace = await step('Trace question and summary', () => ask('trace'))
  for (const [name, path, motion] of [['Open walkthrough', 'src/cart.ts:10', ''], ['Same-file step', 'src/cart.ts:11', 'sweep'], ['Cross-file step', 'src/checkout.ts:5', 'cross']]) {
    await step(name, async () => {
      if (trace !== 'PASS') return 'not run: trace answer unavailable'
      await ev(`(() => {
        window.__motions = []
        if (window.__motionProbe) return
        window.__motionProbe = true
        addEventListener('animationstart', e => { if (e.animationName === 'walk-sweep') window.__motions.push('sweep') })
        const animate = Element.prototype.animate
        Element.prototype.animate = function (...args) {
          if (this.matches('.walk-host') && args[1]?.id !== 'walk-trail') window.__motions.push(args[1]?.id === 'walk-sweep' ? 'sweep' : 'cross')
          return animate.apply(this, args)
        }
      })()`)
      if (!motion) await press(traceSelector + ' button', true)
      else await press('[data-anchor="walk.next"]')
      await until(() => ev(`${query('.walk-location')}?.innerText.includes('${path}') && !!${query('.walk-note:not(.unverified)')}`), 'walkthrough did not reach verified ' + path)
      const snippet = flow.steps.find((s) => s.path + ':' + s.line === path).snippet.trim()
      await until(() => ev(`[...document.querySelectorAll('.walk-host .view-line')].some(e => e.innerText.replaceAll('\\u00a0', ' ').trim() === ${JSON.stringify(snippet)})`), 'walkthrough code is missing: ' + path)
      await sleep(1100)
      assert.ok(await ev(`!!${query('.walk-note:not(.unverified)')}`), 'unverified walkthrough hop: ' + path)
      assert.deepEqual(await ev('window.__motions'), motion ? [motion] : [], 'walkthrough motion starts')
    })
  }
  if (await ev(`!!${query('.walk-location')}`)) await key('Escape', 'Escape')
  for (const [i, decision] of ['accepted', 'dismissed', 'accepted'].entries()) {
    await step(`${decision} ${ids[i]}`, async () => {
      await focus(ids[i])
      await ev('document.activeElement.blur()')
      if (decision === 'dismissed') {
        await key('d', 'KeyD')
        await until(() => ev(`!!${query('.card [aria-keyshortcuts="1"]')}`), 'dismiss reasons did not open')
        await key('1', 'Digit1')
      } else await key('a', 'KeyA')
      await until(async () => (await screen())?.[i] === decision, 'decision did not reach the tab: ' + ids[i])
      expected[i] = decision
      await persist()
    })
  }
  await step('Ask again', () => ask('again', 'Does the mapping also cover HALF?'))
  await step('Save', persist)
  await step('Close and open latest', async () => {
    await reopen()
    await sameDecisions()
  })
  await step('Finish and agent reads handoff', async () => {
    flow.phase('handoff')
    await flow.finish()
    await press('.summary .send-review')
    await until(() => !!flow.job(), 'worker never delivered the handoff')
    const answer = await flow.job()
    if (answer.unavailable) return 'not run: ' + answer.unavailable
    assert.ok(!answer.error, answer.error)
    assert.ok(answer.tools.includes('review_get_decisions'), 'agent did not read the decisions through MCP')
    assert.ok(Array.isArray(answer.decisions?.findings), `${MCP_NAME} MCP did not return structured findings`)
    assert.deepEqual(answer.decisions.findings.map((f) => f.decision?.state ?? null), expected, 'agent read different decisions')
    await until(() => { const r = flow.read('reopened'); return r.handoff && !r.delivering }, 'the worker did not persist handoff completion')
    await sameDecisions()
  })
  await step('Open self-review and PR tabs', async () => {
    flow.seedTabs()
    const url = (panel) => `${site}/index.html?flow=${panel}&gh=${panel === 'pr' ? 'remote' : 'checkout'}&locale=en&level=normal&director=off#${flowPath}`
    await cdp('Page.navigate', { url: url('self') })
    await until(() => ev("window.__review?.()?.id === 'flow-self'"), 'self-review did not open')
    await tab('pr')
    await cdp('Page.navigate', { url: url('pr') })
    await until(() => ev("window.__review?.()?.id === 'flow-pr'"), 'PR review did not open')
    await tab('self')
  })
  await step('Ask in self-review tab', async () => {
    const result = await ask('plain', 'What does the self-review say about VIP?', 'self')
    if (result) return result
    assert.ok(flow.read('self').findings[0].thread.some((m) => m.from === 'agent'), 'self-review file did not receive the answer')
    assert.equal(flow.read('pr').findings[0].thread.length, 0, 'self-review answer reached the PR file')
  })
  await step('Draft a PR line comment', async () => {
    await tab('pr')
    await focus('negative-total')
    await until(async () => {
      if (await ev(`!!${query('.gh-compose textarea')}`)) return true
      await press('[data-anchor="btn.toPr"]')
    }, 'the PR line composer did not open')
    await typeIn('.gh-compose textarea', 'Check the VIP discount in this draft.', true)
    await keyboardFocus('.gh-compose textarea')
    await key('Enter', 'Enter', process.platform === 'darwin' ? 4 : 2)
    await until(() => ev("window.__gh.threads().some(t => t.path === 'src/cart.ts' && t.line === 10 && t.diffSide === 'RIGHT' && t.comments.some(c => c.state === 'PENDING' && c.body === 'Check the VIP discount in this draft.'))"), 'the PR stub did not receive a RIGHT-side draft for src/cart.ts:10')
    assert.equal(flow.read('pr').findings[0].thread.length, 0, 'the PR line draft modified the Verdict thread')
  })
  await step('Ask in PR tab', async () => {
    const selfThread = flow.read('self').findings[0].thread
    const result = await ask('plain', 'What does the PR say about HALF?', 'pr')
    if (result) return result
    assert.ok(flow.read('pr').findings[0].thread.some((m) => m.from === 'agent'), 'PR review file did not receive the answer')
    assert.deepEqual(flow.read('self').findings[0].thread, selfThread, 'PR answer reached the self-review file')
  })
  rows.push(['Native Orca tab and terminal', 'not automated: headless host bridges the document and terminal APIs', ''])
  writeFileSync(join(strip, 'index.html'), '<meta charset="utf-8"><title>Verdict flow</title><main style="display:flex;flex-wrap:wrap">' + frames.join('') + '</main>')
  console.log('Step | Result | Failing log lines')
  for (const row of rows) console.log(row.map(line).join(' | '))
  console.log(`Frame strip: ${join(strip, 'index.html')}`)
  console.log(`Elapsed: ${((performance.now() - flowStart) / 1000).toFixed(1)} s; Codex token usage: ${JSON.stringify(flow.usage)}`)
  return rows.some(([, result]) => result === 'FAIL' || result.startsWith('not run:')) || logs.some((s) => s.startsWith('EXC ')) ? 1 : 0
}
