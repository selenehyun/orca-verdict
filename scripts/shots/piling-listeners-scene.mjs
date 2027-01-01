import assert from 'node:assert/strict'

// Each redraw keeps the threads and their boxes, and must not listen to them once more.
export async function scene({ ev, cdp, key, sleep, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const parts = { thread: ".diff .gh-thread:has(textarea.gh-input)", box: '.diff .gh-thread textarea.gh-input' }
  const listeners = async (selector) => {
    const { result } = await cdp('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(selector)})` })
    const { listeners } = await cdp('DOMDebugger.getEventListeners', { objectId: result.objectId })
    return listeners.map((x) => x.type).sort().join()
  }
  await until(`!!document.querySelector(${JSON.stringify(parts.box)}) && !!document.querySelector('.diff .view-line')`)
  await sleep(1000)
  const before = { thread: await listeners(parts.thread), box: await listeners(parts.box) }
  await ev(`window.was = [${Object.values(parts).map((x) => `document.querySelector(${JSON.stringify(x)})`)}]; window.draws = window.__verdict.renders`)
  for (let i = 0; i < 4; i++) {
    await key('s', 'KeyS')
    await until(`window.__verdict.renders > window.draws + ${i}`)
    await sleep(400)
  }
  assert.ok(await ev(`[${Object.values(parts).map((x) => `document.querySelector(${JSON.stringify(x)})`)}].every((x, i) => x === window.was[i])`), 'the redraws kept both elements')
  const after = { thread: await listeners(parts.thread), box: await listeners(parts.box) }
  console.log(JSON.stringify({ before, after }))
  assert.match(before.thread, /mouseenter/)
  assert.match(before.box, /scroll/)
  assert.deepEqual(after, before)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS piling-listeners')
}
