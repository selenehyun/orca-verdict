import assert from 'node:assert/strict'

// The agent's cursor and the list: it points at a row that shows. A row of the closed list is no target, and the agent is not told that it is on screen.
export async function scene({ ev, cdp, sleep, click, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 200; i++) {
      const now = typeof expr === 'string' ? await ev(expr) : await expr()
      if (now) return now
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.slice(-20).join('\n')}`)
  }
  const closed = `document.body.classList.contains('list-collapsed')`
  const press = async () => {
    await click(...await ev(`(() => { const r = document.querySelector('[data-anchor="header.list"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`))
  }
  const visibility = `getComputedStyle(document.querySelector('.panel')).visibility`
  const label = (text) => `[...document.querySelectorAll('.ac')].some((e) => e.textContent.includes('${text}') && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }))`
  await until(`!!document.querySelector('article.card .msg, article.card p') && !!document.querySelector('.diff .view-line') && !!document.querySelector('.plist .row[data-anchor]')`)
  await ev(`{
    window.__asked = []
    window.__handlers['director.plan'] = async ({ screen }) => {
      if (screen.event.kind !== 'select') return { cues: [], dropped: [], source: 'director', ms: 5 }
      const row = [...document.querySelectorAll('.plist .row[data-anchor]')].at(-1).dataset.anchor
      const id = window.__aim?.() ?? row
      const text = 'Seeded ' + (window.__asked.push({ row, anchors: screen.anchors }))
      return { cues: [{ id: text, form: 'label', target: { kind: 'element', id }, text, durationMs: 60000, priority: 90 }], dropped: [], source: 'director', ms: 5 }
    }
  }; true`)
  /** Selects the first `words` words of the open finding's text with the pointer, which asks the agent. */
  const select = async (words) => {
    const asked = await ev('getSelection().removeAllRanges(), window.__asked.length') // a press on selected text would drag it
    const [x1, x2, y] = await ev(`(() => {
      const walk = document.createTreeWalker(document.querySelector('article.card .msg, article.card p'), NodeFilter.SHOW_TEXT), text = walk.nextNode(), range = document.createRange()
      range.setStart(text, 0)
      range.setEnd(text, text.data.split(' ').slice(0, ${words}).join(' ').length)
      const r = range.getClientRects()[0]
      return [r.left + 1, r.right - 1, r.top + r.height / 2]
    })()`)
    const mouse = (type, x, buttons) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 })
    await mouse('mousePressed', x1, 1)
    for (const part of [0.3, 0.6, 1]) await mouse('mouseMoved', x1 + (x2 - x1) * part, 1)
    await mouse('mouseReleased', x2, 0)
    await until(`window.__asked.length === ${asked + 1}`)
    return ev('window.__asked.at(-1)')
  }
  const inList = (anchors) => anchors.filter((x) => /^(row|group|section|tab|panel|list)\b/.test(x))

  // In the narrowest window the open list leaves the finding no room: there only the closed one.
  if (await ev('innerWidth > 520')) {
    if (await ev(closed)) await press()
    await until(`${visibility} === 'visible' && !document.querySelector('.panel').inert`)
    const open = await select(1)
    assert.ok(open.anchors.includes(open.row), 'a row in the open list is on screen')
    await until(label('Seeded 1'))
    await press()
    await until(`${visibility} === 'hidden'`)
    await until(`!(${label('Seeded 1')})`) // its row went
  }
  await until(`${closed} && ${visibility} === 'hidden'`)

  const shut = await select(3)
  assert.deepEqual(inList(shut.anchors), [], 'nothing of the closed list is told as on screen')
  assert.ok(shut.anchors.includes('header.list') && shut.anchors.includes('card'), 'what shows still is')
  const end = () => until(async () => {
    const text = `Seeded ${await ev('window.__asked.length')}`
    return await ev(label(text)) ? 'shown' : logs.some((line) => line.includes('is not on screen') && line.includes(text)) && 'dropped'
  })
  assert.equal(await end(), 'dropped', 'a cue for a row of the closed list goes like one whose target is gone')
  // An editor that waits for its turn to be drawn (diff.ts) shows in a moment: what stands in it is still a place to point at.
  await ev(`window.__aim = () => (document.querySelector('article.card').closest('.host').classList.add('waits'), 'card'); true`)
  await select(1)
  assert.equal(await end(), 'shown', 'a cue for what is in a waiting editor stays')
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS cursor-hidden')
}
