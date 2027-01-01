import assert from 'node:assert/strict'

export async function scene({ ev, cdp, key, sleep }) {
  const box = "document.querySelector('.diff .gh-thread textarea.gh-input')"
  const ready = async (condition) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(condition)) return
      await sleep(50)
    }
    assert.fail(condition)
  }
  await ready(`${box}?.clientHeight && !!document.querySelector('.diff .view-line')`)
  const types = async (expression) => {
    const { result } = await cdp('Runtime.evaluate', { expression })
    const { listeners } = await cdp('DOMDebugger.getEventListeners', { objectId: result.objectId })
    await cdp('Runtime.releaseObject', { objectId: result.objectId })
    return listeners.map(({ type }) => type).sort()
  }
  await ev(`window.reply = ${box}; window.thread = window.reply.closest('.gh-thread')`)
  const before = [await types('window.thread'), await types('window.reply')]
  assert.ok(before[0].includes('mouseenter') && before[1].includes('scroll'))
  const redraws = await ev('window.__verdict.renders')
  await key('s', 'KeyS')
  await ready(`window.__verdict.renders > ${redraws}`)
  assert.ok(await ev(`${box} === window.reply && window.reply.closest('.gh-thread') === window.thread`))
  assert.deepEqual([await types('window.thread'), await types('window.reply')], before)
  console.log('PASS piling-listeners')
}
