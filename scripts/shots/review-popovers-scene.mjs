import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// What opens over the review without covering it: the agent picker, the ways to merge, View settings, a tooltip and the card at the end of a
// line. Its look, names, focus and place, over redraws and on closing. `picture` stops after the looks.
export async function scene({ ev, cdp, click, key, sleep, OUT, logs, mode }) {
  const theme = process.env.THEME ?? 'dark', W = Number(process.env.W ?? 1400)
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      const value = await ev(expr)
      if (value) return value
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${await ev('document.activeElement.outerHTML.slice(0, 200)')}\n${logs.join('\n')}`)
  }
  const move = (x, y) => cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  const middle = (el) => ev(`(() => { const b = ${el}.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
  const find = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const enter = async (selector) => {
    await until(`!!${find(selector)}?.getBoundingClientRect().width && !${find(selector)}.disabled`)
    await ev(`${find(selector)}.focus(); true`)
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await until(`!!${find('[data-anchor="btn.ghMergeMenu"]')}`)
  await ev(`(() => {
    const names = ['Opus', 'Sonnet', 'Haiku', ...Array.from({ length: 16 }, (_, i) => 'Sample ' + i)]
    window.__handlers['agent.picker'] = async () => ({ choice: { id: 'codex' }, agents: [{ id: 'codex', name: 'Codex', default: true }] })
    window.__handlers['agent.models'] = async () => ({ models: names.map((label) => ({ id: label, label, efforts: [] })) })
    window.__handlers['history.line'] = async ({ path }) => ({ row: { sha: '1f'.repeat(20), author: 'Mina Park', date: '2026-11-18T09:12:00Z', subject: 'Move the flat rate into billing', path,
      hunks: [{ header: '@@ -1 +1 @@', lines: [{ type: 'del', oldNo: 1, text: 'const tax = 0.1' }, { type: 'add', newNo: 1, text: 'const tax = flatTax(total)' }] }] } })
    window.__came = 0
    const { animate } = Element.prototype
    Element.prototype.animate = function (...args) { if (this.matches('.agent-picker, .gh-merge-menu, .ac-menu')) window.__came++; return animate.apply(this, args) }
    return true
  })()`)
  await sleep(1500)

  const looks = {}
  const look = async (name, box) => {
    await sleep(500)
    looks[name] = { box: await ev(`(() => { const { x, y, width, height } = ${find(box)}.getBoundingClientRect(); return [x, y, width, height] })()`), focus: await ev('document.activeElement.className'),
      ax: (await cdp('Accessibility.getFullAXTree')).nodes.filter((n) => !n.ignored && (n.name?.value || n.description?.value))
        .map((n) => [n.role.value, n.name?.value, n.description?.value, n.properties?.find((p) => p.name === 'keyshortcuts')?.value.value]) }
    await ev(`document.head.insertAdjacentHTML('beforeend', '<style id="still">* { caret-color: transparent !important }</style>'); true`)
    writeFileSync(join(OUT, `review-popovers-${name}-${theme}-${W}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    await ev(`document.getElementById('still').remove(); true`)
  }
  const flip = `const page = document.documentElement; const dark = page.classList.toggle('dark'); page.style.setProperty('--orca-background', dark ? '#1e1e1e' : '#ffffff')`
  const redraws = [
    ['an outside write', `const r = JSON.parse(window.__text); r.summary += ' again'; window.__replace(JSON.stringify(r))`],
    ['another language', `orca.locale = 'ko'; window.__on.theme.forEach((fn) => fn())`],
    ['another theme', `${flip}; window.__on.theme.forEach((fn) => fn())`],
    ['back', `${flip}; orca.locale = 'en'; window.__on.theme.forEach((fn) => fn())`],
    ['its agent pressed again', `document.querySelector('.agent-picker-rail button')?.click()`] // draws the picker itself again
  ]
  for (const [name, opener, box, focus, open] of [
    ['picker', '.agent-picker-toggle', '.agent-picker', 'input[type=search]', ':popover-open'],
    ['merge', '[data-anchor="btn.ghMergeMenu"]', '.gh-merge-menu', '[aria-checked="true"]', ':popover-open'],
    ['settings', '[data-anchor="header.settings"]', '.ac-menu', '[aria-checked="true"]', ':not([hidden])']
  ]) {
    const shown = `!!${find(box + open)}`
    const behind = await ev(`document.querySelector('.diff').scrollTop`)
    await ev('window.__came = 0; true')
    await enter(opener)
    await until(`${shown} && document.activeElement.matches('${box} ${focus}')`)
    if (name === 'picker') {
      await ev(`${find('.agent-picker [data-pick="retry"]')}?.click(); ${find('.agent-picker input')}.focus(); true`) // the first read was before the sample agents
      await until(`document.querySelectorAll('.agent-picker-row').length > 10`)
      await cdp('Input.insertText', { text: 'Sample' })
      await until(`document.querySelectorAll('.agent-picker-row').length === 16`)
      await ev('document.activeElement.setSelectionRange(2, 4); true')
    }
    await look(name, box)
    assert.equal(await ev(`${find(opener)}.getAttribute('aria-expanded')`), 'true', `${name}: its button says it is open`)
    if (mode !== 'picture') {
      const rows = name === 'picker' && '.agent-picker-rows'
      // A row whole at the top, far from both ends. With one cut in half there, the browser keeps its letters in place, not the row: in Korean on Linux they are 2 px higher.
      if (rows) await ev(`window.__rows = ${find(rows)}; __rows.scrollTop += document.querySelectorAll('.agent-picker-row')[4].getBoundingClientRect().top - __rows.getBoundingClientRect().top; true`)
      const topRow = `(() => { const { top } = ${find(rows)}.getBoundingClientRect(); const row = [...document.querySelectorAll('.agent-picker-row')].find((x) => x.getBoundingClientRect().bottom - top >= 1); return row.textContent + ' ' + Math.round(row.getBoundingClientRect().top - top) + (__rows === ${find(rows)} ? '' : ', a new list') })()`
      const sizes = () => rows && ev(`(() => { const list = ${find(rows)}, row = document.querySelectorAll('.agent-picker-row')[4], text = document.createRange(); text.selectNodeContents(row.firstElementChild); return JSON.stringify({ scrollTop: list.scrollTop, scrollHeight: list.scrollHeight, clientHeight: list.clientHeight, name: document.querySelector('.agent-picker-name').offsetHeight, row: row.offsetHeight, letters: text.getBoundingClientRect().height }) })()`)
      const state = () => ev(`(() => { const now = document.activeElement; return [${shown}, now.matches('${box} ${focus}'), now.value ?? null, now.selectionStart ?? null, now.selectionEnd ?? null, ${rows ? topRow : 0}, document.querySelector('.diff').scrollTop] })()`)
      const first = await state(), before = await sizes()
      assert.deepEqual([first[0], first[1], first[6]], [true, true, behind], `${name}: open, with the focus, and the page behind stands still`)
      await ev(`window.__box = ${find(box)}; true`)
      for (const [why, change] of redraws) {
        await ev(`(() => { ${change}; return true })()`)
        await sleep(300)
        assert.deepEqual(await state(), first, `${name}, ${why}: open, with its focus, text and scroll${rows ? `\n${before}\n${await sizes()}` : ''}`)
        assert.equal(await ev(`${find(box)} === window.__box`), true, `${name}, ${why}: the same element`)
      }
      assert.deepEqual(await ev(`(() => { const { x, y, width, height } = ${find(box)}.getBoundingClientRect(); return [x, y, width, height] })()`), looks[name].box, `${name}: where it was`)
      assert.equal(await ev('window.__came'), 1, `${name}: it comes in once`)
    }
    await key('Escape', 'Escape')
    await until(`!${shown} && document.activeElement === ${find(opener)}`)
    await until(`${find(opener)}.getAttribute('aria-expanded') === 'false'`)
    if (mode === 'picture') continue
    await enter(opener)
    await until(shown)
    const [x, y] = await middle(find('.diff'))
    await click(x, y)
    await until(`!${shown}`) // a press elsewhere
    if (name !== 'settings') await until(`!${find(box)}`) // closed, it leaves the page
  }

  if (W > 600) {
    const text = '.line-note', card = '.line-card'
    for (const [x, y] of await until(`(() => { const at = [...document.querySelectorAll('.editor.modified .view-line')].map((e) => e.querySelector('span')?.getBoundingClientRect()).filter((b) => b?.width > 40 && b.top > 200 && b.bottom < innerHeight - 100).map((b) => [b.x + 30, b.y + b.height / 2]); return at.length && at })()`)) {
      if (await ev(`!!${find(text)}?.checkVisibility({ visibilityProperty: true })`)) break
      await click(x, y)
      await sleep(400)
    }
    await until(`${find(text)}?.checkVisibility({ visibilityProperty: true })`)
    await move(...await middle(find(text)))
    await until(`!!${find(`${card}:popover-open mark, ${card}:popover-open .lh-diff`)}`)
    await look('card', card)
    assert.equal(await ev(`${find(text)}.getAttribute('aria-expanded')`), 'true')
    await move(5, 300)
    await until(`!${find(`${card}:popover-open`)}`)
    assert.equal(await ev(`${find(text)}.getAttribute('aria-expanded')`), 'false')
  }

  const refresh = '[data-anchor="btn.ghRefresh"]', tip = '[data-slot="tooltip-content"]'
  await move(...await middle(find(refresh)))
  await until(`!!${find(tip)}`)
  await look('tip', tip)
  await key('Escape', 'Escape')
  await until(`!${find(tip)}`)
  await move(5, 300)

  if (mode !== 'picture') {
    await ev(`(() => {
      const make = document.createElement
      document.createElement = function (tag, ...args) {
        if (tag === 'input') throw new Error('seeded picker failure')
        return make.call(this, tag, ...args)
      }
      window.__mend = () => { document.createElement = make }
      window.__title = document.querySelector('.top h1')
      return true
    })()`)
    await enter('.agent-picker-toggle')
    await sleep(300)
    assert.deepEqual(await ev(`[!!${find('.agent-picker input')}, document.querySelector('.top h1') === window.__title, !!${find('[data-anchor="bar.send"]')}]`), [false, true, true], 'a picker that throws leaves the rest in place')
    assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [], 'the failure is caught')
    await ev('window.__mend(); true')
    await enter('[data-anchor="header.settings"]')
    await until(`!!${find('.ac-menu:not([hidden])')}`)
    await key('Escape', 'Escape')
    await ev(`${find('.agent-picker')}?.hidePopover(); true`)
    await until(`!${find('.agent-picker')}`)
    await enter('.agent-picker-toggle')
    await until(`!!${find('.agent-picker input')}`) // it opens again
  }
  writeFileSync(join(OUT, `review-popovers-${theme}-${W}.json`), JSON.stringify(looks, null, 2))
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log(`PASS review-popovers ${theme}`)
}
