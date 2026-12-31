// Moved code on the real screen (node scripts/shots/real.mjs off moved unified|split moved): invented code in the review `moved`, where one function
// went to another file with one line changed on the way, one to another place of its file, and one from a deleted file into a new one.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, click, key, sleep, OUT, mode, name, logs }) {
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(100)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `moved-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const names = async (stage, selector) => {
    const labels = await ev(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((b) => b.ariaLabel).filter(Boolean)`)
    const { nodes } = await cdp('Accessibility.getFullAXTree')
    writeFileSync(join(OUT, `moved-${name}-${stage}.json`), JSON.stringify(nodes.filter((n) => !n.ignored && n.role.value === 'button' && labels.includes(n.name?.value)).map((n) => [n.role.value, n.name.value, n.description?.value])))
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  if (await ev('innerWidth < 600')) await wait(`(() => { const list = document.querySelector('header .icon-btn[aria-expanded]'); if (list?.ariaExpanded === 'true') list.click(); return list?.ariaExpanded === 'false' })()`)
  /** The title of one end: on screen, its place in the box, not hidden from a screen reader, and what a press there meets. */
  const title = (side, place) => `(() => {
    const b = document.querySelector('[data-anchor="moved.${side}.${place}"]')
    if (!b?.checkVisibility({ visibilityProperty: true })) return
    const row = b.closest('.moved-title'), go = row.querySelector('.moved-go')
    const [at, end, all, host] = [b, go.checkVisibility() ? go : b, row, b.closest('.host')].map((x) => x.getBoundingClientRect())
    const [x, y] = [at.left + at.width / 2, at.top + at.height / 2]
    if (!b.contains(document.elementFromPoint(x, y))) return
    const seen = (q) => { const el = row.querySelector(q); return el?.checkVisibility() ? el.textContent : null }
    return { text: [seen('b'), seen('.moved-what'), b.textContent, [...row.querySelectorAll('.moved-count > span')].filter((x) => x.checkVisibility()).map((x) => x.textContent).join('|'), seen('.moved-go > span')], name: b.ariaLabel, x, y, go: { x: end.left + end.width / 2, y: end.top + end.height / 2 }, top: all.top, height: all.height,
      inside: b.lastChild.getBoundingClientRect().right <= at.right && at.width >= 24 && end.width >= 24 && end.right <= host.right + 1 && [...row.children].every((x, i, list) => !x.checkVisibility() || x.getBoundingClientRect().height <= 24.5 && (!i || !list[i - 1].checkVisibility() || x.getBoundingClientRect().left >= list[i - 1].getBoundingClientRect().right)),
      read: !b.closest('[aria-hidden="true"]'), focused: b === document.activeElement }
  })()`
  /** The colours a person sees on a line of code: at the bar, beside the numbers (twice, as Unified has two columns) and at the line's end. \`text\`: a part of it. */
  const line = async (path, text, side) => {
    await wait(`!document.querySelector('.shown-line')`) // it lies over the colours for a moment after a jump
    const at = await ev(`(() => {
      const file = [...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}')
      const seen = [...file.querySelectorAll('.view-line')].filter((x) => x.checkVisibility() && x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}) && !!x.closest('.line-delete, .editor.original') === ${side === 'old'})
      const row = seen.find((x) => x.closest('.line-delete')) ?? seen[0]
      if (!row) return
      const pane = document.querySelector('.side-by-side') && !file.matches('.one-sided') ? row.closest('.editor') : file.querySelector('.host')
      const [box, all, code] = [row, pane, row.closest('.view-lines, .view-zones')].map((x) => x.getBoundingClientRect())
      return { y: box.top + 2, xs: [all.left + 2, all.left + 7, code.left - 12, all.right - 16] }
    })()`)
    if (!at) return
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    return ev(`(async () => {
      const image = new Image()
      image.src = 'data:image/png;base64,${data}'
      await image.decode()
      const to = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')
      to.drawImage(image, 0, 0)
      return ${JSON.stringify(at.xs)}.map((x) => {
        const [r, g, b] = to.getImageData(Math.round(x), Math.round(${at.y}), 1, 1).data
        return b - r > 8 && b >= g ? 'blue' : r - g > 1 && r - b > 1 ? 'red' : g - r > 1 && g - b > 1 ? 'green' : 'plain'
      })
    })()`)
  }
  const edge = (side) => side === 'old' ? 'red' : 'green'
  const blue = (side) => [edge(side), 'blue', 'blue', 'blue'], changed = (color, side) => [edge(side), 'plain', 'plain', color], other = (color) => ['plain', 'plain', 'plain', color]
  const total = 'src/checkout/total.ts:10', rates = 'src/shipping/rates.ts:12'

  /** A block that lost a line on its way into a new file, then new code, then a second block, as a person met it: the title spoke of the old place's
   *  lines and nothing at the new place showed the one that went. And a block with an edited, a removed and two added lines. */
  const dropped = async () => {
    const sum = Array.from({ length: 8 }, (_, i) => `  const part${i} = readPart(order, ${i})`)
    const first = ['export function openForm(order, user) {', ...sum, '  const guard = checkOwner(order, user, { strict: true, reason: "only the owner may change an order that was already paid", retry: false })', '  return showForm(order, guard, part0)', '}']
    const second = ['export function closeForm(order, user) {', '  const saved = saveDraft(order, user)', '  report(saved, order.id)', '  return leavePage(saved, user)', '}']
    const third = ['export function sendForm(order, user) {', '  const draft = readDraft(order, user)', '  const checked = checkDraft(draft, 250)', '  lockForm(order.id)', '  track(order.id)', '  const sent = await post(draft, checked)', '  report(sent, order.id)', '  return leavePage(sent, user)', '}']
    const file = (path, status, old, now, parts) => {
      const lines = parts.flatMap(([type, texts]) => texts.map((text) => ({ type, ...(type === 'add' ? {} : { oldNo: old++ }), ...(type === 'del' ? {} : { newNo: now++ }), text })))
      return { path, status, hunks: [{ header: `@@ -${lines.find((l) => l.oldNo)?.oldNo ?? 0},${lines.filter((l) => l.oldNo).length} +${lines.find((l) => l.newNo)?.newNo ?? 0},${lines.filter((l) => l.newNo).length} @@`, lines }] }
    }
    const [from, to, sent] = ['src/orders/index.ts', 'src/orders/EditOrder.ts', 'src/orders/send.ts']
    const went = '  const part4 = readPart(order, 4)', came = ['', ...Array.from({ length: 7 }, (_, i) => `export const step${i} = startStep(${i})`)]
    const files = [
      file(from, 'modified', 1, 1, [['del', [...first, '', ...second, '', ...third]], ['ctx', ['export const LIMIT = 9']]]),
      file(to, 'added', 0, 1, [['add', [...first.filter((x) => x !== went), ...came, ...second]]]),
      file(sent, 'modified', 40, 40, [['ctx', ['export const TRIES = 3', '']], ['add', third.flatMap((x) => (x.includes('250') ? [x.replace('250', '500')] : x.includes('track') ? [] : x.includes('sent =') ? [x, '  log(checked)', '  count(checked)'] : [x]))], ['ctx', ['', 'export const LAST = 1']]])
    ]
    await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...JSON.parse(await ev('window.__text')), findings: [], files }))})`)
    const at = (side, path, line, part = '') => `document.querySelector('[data-anchor="moved.${side}.${path}:${line}${part}"]')`
    await wait(`${at('new', to, 1)} && ${at('new', to, 20)}`)
    await sleep(700)
    const show = async (path) => {
      const top = `Math.round(document.querySelector('.file[aria-label="${path}"]').getBoundingClientRect().top)`
      let was
      for (let same = 0; same < 4;) {
        await ev(`document.querySelector('.file[aria-label="${path}"]').scrollIntoView(); true`)
        await sleep(150)
        const now = await ev(top)
        same = now === was ? same + 1 : 0
        was = now
      }
    }
    /** The title of an end: its range, what changed in words or signs, and what a screen reader hears of that. */
    const says = (side, path, line) => ev(`(() => { const row = ${at(side, path, line)}.closest('.moved-title'), count = row.querySelector('.moved-count'), range = row.querySelector('.moved-range'); return [range.checkVisibility() ? range.textContent : null, [...count.children].filter((x) => x.checkVisibility()).map((x) => x.textContent).join('|'), count.ariaLabel, count.scrollWidth <= count.clientWidth + 1 && count.getBoundingClientRect().right <= row.getBoundingClientRect().right] })()`)
    const told = (range, long, short, name = long) => [wide ? range : null, wide ? long : short, name, true]
    /** The rows of a file's code from top to bottom, as they look: the text, its colour and whether it has a sign. */
    const rows = async (path, texts) => {
      const out = []
      for (const text of texts) for (const side of ['new', 'old']) if (await line(path, text, side)) out.push([side, await rowOf(path, text, side), (await line(path, text, side))[3], text])
      return out.sort((a, b) => a[1] - b[1]).map(([side, , colour, text]) => `${side} ${colour} ${text}`)
    }
    await show(to)
    await capture('dropped')
    assert.deepEqual([await says('new', to, 1), await says('new', to, 20)], [told('Lines 1–12', '1 removed', '−1'), told('Lines 20–24', 'No lines changed', 'Unchanged', null)], 'the title says the lines of this file and what happened to them')
    assert.deepEqual(await rows(to, ['const part3', 'const part4', 'const part5', 'const step0', 'const step6', 'function closeForm']),
      ['new blue const part3', 'old red const part4', 'new blue const part5', 'new green const step0', 'new green const step6', 'new blue function closeForm'], 'the removed line shows where it was, and the new code is outside')
    // It is no line of this file: a selection goes across it, copied code and a question leave it out, and the find has no more lines to look in.
    const row = (path, text) => ev(`(() => { const x = [...document.querySelectorAll('.file[aria-label="${path}"] .editor.modified .view-lines:not(.line-delete) > .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})).getBoundingClientRect(); return { x: x.left + 3, y: x.top + x.height / 2 } })()`)
    const start = await row(to, 'const part3')
    await click(start.x, start.y)
    await key('Home', 'Home')
    const press = async (key, code, windowsVirtualKeyCode, more = {}) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, ...more }) }
    for (let i = 0; i < 2; i++) await press('ArrowDown', 'ArrowDown', 40, { modifiers: 8 })
    const copied = async () => {
      await ev(`window.__copied = undefined; addEventListener('copy', (e) => { window.__copied = e.clipboardData.getData('text/plain') }, { once: true })`)
      await press('c', 'KeyC', 67, { modifiers: process.platform === 'darwin' ? 4 : 2, commands: ['copy'] })
      return wait('[window.__copied].filter((x) => x !== undefined)[0] ?? (window.__copied === undefined ? 0 : "(nothing)")')
    }
    assert.equal((await copied()).replaceAll('\r', '').split('\n').map((x) => x.trim()).filter(Boolean).join('|'), 'const part3 = readPart(order, 3)|const part5 = readPart(order, 5)', 'copied across it, it is left out')
    // Every row of a line that wraps is blue from end to end, beside the numbers too.
    if (!split && process.env.WRAP === 'on') for (const [path, side] of [[from, 'old'], [to, 'new']]) {
      await show(path)
      await capture(`wrapped-${side}`)
      for (const text of ['const guard', 'only the owner', 'already paid', 'retry: false', 'return showForm']) assert.deepEqual(await line(path, text, side), blue(side), `${path}: ${text}`)
    }
    // The other end, and one with all three: the words go to the first line that changed, and on to the next.
    await show(from)
    await capture('dropped-from')
    assert.deepEqual([await says('old', from, 1), await says('old', from, 20)], [told('Lines 1–13', '1 removed', '−1'), told('Lines 20–28', '1 removed · 2 added · 1 edited', '−1 +2 ~1')], 'the old place says its own lines, and the same about the way')
    assert.deepEqual(await rows(from, ['const part3', 'const part4', 'const part5']), ['old blue const part3', 'old red const part4', 'old blue const part5'], 'the old place has its red line once, as before')
    await show(sent)
    await capture('dropped-edited')
    if (split) {
      const gone = await ev(`(() => { const x = [...document.querySelectorAll('.file[aria-label="${sent}"] .editor.original .view-line')].find((x) => x.textContent.includes('track')).getBoundingClientRect(); return { x: x.left + 60, y: x.top + x.height / 2 } })()`)
      await click(gone.x, gone.y)
      await press('a', 'KeyA', 65, { modifiers: process.platform === 'darwin' ? 4 : 2, commands: ['selectAll'] })
      assert.equal(await copied(), '@@ -40,4 +40,14 @@\nexport const TRIES = 3\n\n\nexport const LAST = 1', 'nor in what is copied of the old side')
    }
    const three = '1 removed · 2 added · 1 edited'
    assert.deepEqual(await says('new', sent, 42), told('Lines 42–51', three, '−1 +2 ~1'))
    const edited = ['lockForm', 'checkDraft(draft, 250)', 'checkDraft(draft, 500)', 'track(order.id)', 'const sent', 'log(checked)']
    assert.deepEqual(await rows(sent, edited), ['old red checkDraft(draft, 250)', 'new green checkDraft(draft, 500)', 'new blue lockForm', 'old red track(order.id)', 'new blue const sent', 'new green log(checked)'])
    const words = (side, path, line) => at(side, path, line, '.changes')
    await ev(`${words('new', sent, 42)}.focus(); true`)
    for (const [line, text, side] of [[44, 'checkDraft(draft, 500)', 'new'], [46, 'track(order.id)', 'old'], [47, 'log(checked)', 'new'], [44, 'checkDraft(draft, 500)', 'new']]) {
      await press('Enter', 'Enter', 13, { text: '\r' })
      await wait(`document.querySelector('.symbols-said').textContent.includes('${sent}:${line}')`)
      await sleep(900)
      const [top, end] = await ev(`(() => { const d = document.querySelector('main.diff').getBoundingClientRect(); return [d.top, d.bottom] })()`)
      const y = await rowOf(sent, text, side)
      assert.ok(y > top && y < end - 20, `the press goes on to ${text}: ${y} in ${top} to ${end}`)
      assert.ok(await ev(`${words('new', sent, 42)} === document.activeElement`), 'the keyboard stays there for the next one')
    }
    // From the old place the next is its removed line, and then the added ones, which only the new place has.
    await show(from)
    await ev(`${words('old', from, 20)}.focus(); true`)
    await press('Enter', 'Enter', 13, { text: '\r' })
    await wait(`document.querySelector('.symbols-said').textContent.includes('${from}:24') && ${words('old', from, 20)} === document.activeElement`)
    await sleep(900)
    await press('Enter', 'Enter', 13, { text: '\r' })
    await wait(`document.querySelector('.symbols-said').textContent.includes('${sent}:47') && ${words('new', sent, 42)} === document.activeElement`)
    await sleep(900)
    await (process.platform === 'darwin' ? key('-', 'Minus', 2) : key('ArrowLeft', 'ArrowLeft', 1))
    await wait(`${words('old', from, 20)} === document.activeElement`)
  }

  /** The way to the other end is seen: a short last part from the side the place lies on, then a mark there for a moment. It went over the whole file
   *  in the same time, or was there at once, and nothing told where it had stopped. */
  const travelled = async () => {
    const block = (name) => [`export function ${name}(order, user) {`, '  const saved = saveDraft(order, user)', '  report(saved, order.id)', `  track('${name}', saved.id)`, '  return leavePage(saved, user)', '}']
    const plain = (n) => Array.from({ length: n }, (_, i) => ['ctx', `export const value${i} = readValue(${i})`])
    const as = (type, texts) => texts.map((text) => [type, text])
    const file = (path, parts) => {
      let [old, now] = [1, 1]
      const lines = parts.map(([type, text]) => ({ type, ...(type === 'add' ? {} : { oldNo: old++ }), ...(type === 'del' ? {} : { newNo: now++ }), text }))
      return { path, status: 'modified', hunks: [{ header: `@@ -1,${old - 1} +1,${now - 1} @@`, lines }] }
    }
    const [one, two] = ['src/far/one.ts', 'src/far/two.ts']
    const files = [file(one, [...plain(60), ...as('del', [...block('nearHome'), '', ...block('farAway')]), ...plain(500), ...as('add', block('nearHome')), ...plain(60)]),
      file(two, [...plain(300), ...as('add', block('farAway')), ...plain(60)])]
    await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...JSON.parse(await ev('window.__text')), findings: [], files }))})`)
    const at = (side, path, line) => `document.querySelector('[data-anchor="moved.${side}.${path}:${line}"]')`
    const D = `document.querySelector('main.diff')`
    await wait(`${D}.scrollTop = 1200, ${at('old', one, 61)}`)
    await sleep(700)
    /** Where the page stood at each frame of what `act` does, till it rests with the keyboard at `to`. `onWay`: run once it has begun its last part. */
    const way = async (act, to, onWay = '') => {
      await ev(`(() => { const d = ${D}, at = window.__way = [d.scrollTop], id = window.__wayId = (window.__wayId ?? 0) + 1
        window.__tookWay = false
        const step = () => { if (id !== window.__wayId) return; if (d.scrollTop !== at.at(-1)) { at.push(d.scrollTop); if (!window.__tookWay && (document.querySelector('.moved-flight') || at.length >= 3)) { window.__tookWay = true; ${onWay} } } requestAnimationFrame(step) }
        requestAnimationFrame(step) })()`)
      await act()
      if (to) await wait(`${to} === document.activeElement`)
      await sleep(900)
      return ev('window.__way')
    }
    const height = await ev(`${D}.clientHeight`)
    /** From `from` the page comes near in one step and goes the rest one way, never past the place and back. */
    const seen = ([from, ...rest], down, what) => {
      const end = rest.at(-1)
      assert.ok(rest.length, `${what}: the destination is reached`)
      assert.ok(down ? end > from : end < from, `${what}: ${from} to ${end}`)
      assert.ok(rest.every((x, i) => !i || (down ? x > rest[i - 1] : x < rest[i - 1])), `${what}: one way to the end: ${rest}`)
      if (rest.length > 2) assert.ok(Math.abs(end - rest[0]) > 60 && Math.abs(end - rest[0]) <= height, `${what}: only the last part: ${from}, ${rest}`)
    }
    /** The marks on the page, how far the one on the title reaches, and whether the title is on screen. */
    const lit = (label) => ev(`(() => { const all = [...document.querySelectorAll('.shown-line')], row = ${label}.closest('.moved-title'), b = row.getBoundingClientRect(), d = ${D}.getBoundingClientRect(); return [all.length, all[0] === row && getComputedStyle(row, '::after').height, b.top > d.top && b.bottom < d.bottom] })()`)
    const [home, away, second, other] = [at('old', one, 61), at('new', one, 561), at('old', one, 68), at('new', two, 301)]
    const mark = [1, `${await ev(`${home}.closest('.moved-title').offsetHeight`) * 7}px`, true]
    const enter = async () => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) }) }
    const back = () => (process.platform === 'darwin' ? key('-', 'Minus', 2) : key('ArrowLeft', 'ArrowLeft', 1))
    const start = async (label) => {
      await wait(`${label} || (${D}.scrollTop = 1200, false)`)
      // Not scrollIntoView: it scrolls the editor's own box too.
      await ev(`${D}.scrollTop += ${label}.getBoundingClientRect().top - innerHeight / 2; true`)
      await sleep(500)
      await ev(`${label}.focus({ preventScroll: true }); true`)
      return ev(`${D}.scrollTop`)
    }
    const from = await start(home)
    seen(await way(enter, away), true, 'down in one file')
    await capture('travelled')
    const returned = await way(back, home)
    seen(returned, false, 'back up')
    assert.equal(returned.at(-1), from, 'back at the same place')
    assert.deepEqual(await lit(home), mark, 'and so is the place it goes back to')
    await wait(`!document.querySelector('.shown-line')`)
    await start(second)
    seen(await way(enter, other), true, 'down to another file')
    seen(await way(enter, second), false, 'up to another file')
    // Whoever takes the wheel or a key on the way has the page.
    for (const event of [`new WheelEvent('wheel', { bubbles: true })`, `new KeyboardEvent('keydown', { key: 'Shift', bubbles: true })`]) {
      await start(home)
      await way(enter, away, `d.dispatchEvent(${event})`)
      assert.equal(await ev('!!document.querySelector(".moved-flight")'), false, `${event} ends the travel`)
    }
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await start(home)
    assert.equal((await way(enter, away)).length, 2, 'with reduced motion it is there in one step')
    assert.deepEqual(await lit(away), mark, 'and marked')
    await cdp('Emulation.setEmulatedMedia', { features: [] })
  }

  /** What a file with dropped lines must never show: no diff at all, or a change that did not happen. And the light on a removed line. */
  const inParts = async () => {
    const outer = (gap) => ['function outer(order, user) {', '  const saved = saveDraft(order, user)', '  report(saved, order.id)', '  const first = firstOf(saved, order)', '  const next = nextOf(first, user)', '  const third = thirdOf(next, first)', ...gap, '  const left = leaveDesk(order, saved)', '  const more = countMore(left, user)', '  return leavePage(saved, more)', '}']
    const inner = (limit) => ['  const alpha = readFirst(order, 1)', '  const beta = readSecond(order, 2)', `  const gamma = compute(alpha, ${limit})`, '  const delta = readThird(beta, gamma)']
    const second = ['function second(order, user) {', '  const kept = keepDraft(order, user)', '  tell(kept, order.id)', '  const rest = restOf(kept, user)', '  return closePage(kept, rest)', '}']
    const file = (path, parts) => {
      let [old, now] = [1, 1]
      const lines = parts.flatMap(([type, texts]) => texts.map((text) => ({ type, ...(type === 'add' ? {} : { oldNo: old++ }), ...(type === 'del' ? {} : { newNo: now++ }), text })))
      return { path, status: 'modified', hunks: [{ header: `@@ -1,${old - 1} +1,${now - 1} @@`, lines }] }
    }
    const put = async (files) => {
      await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...JSON.parse(await ev('window.__text')), findings: [], files }))})`)
      await wait(`document.querySelector('.file[aria-label="${files[0].path}"] .moved-title')`)
      await ev(`document.querySelector('main.diff').scrollTop = 0`)
    }
    /** The removed and the new rows of a file, without those that moved. */
    const changed = (path) => ev(`(() => {
      const file = document.querySelector('.file[aria-label="${path}"]'), text = (x) => x.textContent.replaceAll('\\u00a0', ' ').trim()
      const gone = [...file.querySelectorAll('${split ? '.editor.original .view-line' : '.view-zones > .line-delete > .view-line'}')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      return [${split} ? gone.map(text).filter((x) => !x.startsWith('@@')) : gone.map(text), [...file.querySelectorAll('.editor.modified .line-insert')].length]
    })()`)
    const lost = ['top()', 'gone(9)', 'oldWay(saved)', 'const gamma = compute(alpha, 250)', 'end()']
    const nested = (name) => [file(`src/${name}/b.ts`, [['ctx', ['top()']], ['del', ['gone(9)']], ['add', outer(inner(500))], ['ctx', ['end()']]]), file(`src/${name}/a.ts`, [['del', outer(['  oldWay(saved)'])], ['ctx', ['keep()']]]), file(`src/${name}/c.ts`, [['del', inner(250)], ['ctx', ['keep()']]])]
    const shows = async (path, texts) => {
      const want = JSON.stringify(split ? texts : texts.filter((x) => !['top()', 'end()', ''].includes(x)))
      for (let i = 0; i < 60; i++) {
        const [gone, came] = await changed(path)
        if (came && JSON.stringify(gone) === want) break
        await sleep(100)
      }
      assert.equal(JSON.stringify((await changed(path))[0]), want, `the removed lines of ${path}`)
      assert.ok((await changed(path))[1] > 0, `the new lines of ${path}`)
    }
    await put(nested('gap'))
    await shows('src/gap/b.ts', lost)
    await capture('in-gap')
    // Monaco fails once in the worker: the plain comparison is shown, and the next file has its parts again.
    await ev(`import('/vendor/monaco/monaco.js').then(({ editor }) => { window.__fails = 0; window.__failing = editor.onDidCreateModel((m) => { if (m.getValue() === 'gone(9)') { __fails++; m.dispose() } }) })`)
    await put(nested('failed'))
    await wait('window.__fails')
    await sleep(1200)
    await capture('failed')
    const plain = (await changed('src/failed/b.ts'))[0]
    assert.deepEqual([...plain].filter((x) => !['top()', 'end()'].includes(x)).sort(), ['const gamma = compute(alpha, 250)', 'gone(9)', 'oldWay(saved)'], 'a comparison in parts that fails leaves no line out')
    await ev('window.__failing.dispose()')
    await put(nested('again'))
    await shows('src/again/b.ts', lost)
    // An empty line that stayed, at the end of the file and between two blocks.
    const from = (name) => file(`src/${name}/a.ts`, [['del', outer(['  oldWay(saved)'])], ['ctx', ['keep()']], ['del', second], ['ctx', ['last()']]])
    await put([file('src/end/b.ts', [['ctx', ['top()']], ['add', outer([])], ['ctx', ['']]]), from('end')])
    await shows('src/end/b.ts', ['top()', 'oldWay(saved)', ''])
    assert.equal(await ev(`document.querySelectorAll('.file[aria-label="src/end/b.ts"] .line-insert').length`), 11, 'the empty last line is not new')
    await put([file('src/between/b.ts', [['ctx', ['top()']], ['add', outer([])], ['ctx', ['']], ['add', second], ['ctx', ['end()']]]), from('between')])
    await shows('src/between/b.ts', ['top()', 'oldWay(saved)', '', 'end()'])
    // The light on the line a press leads to: over the row itself, not only its number.
    for (const [side, path, line] of [['new', 'src/between/b.ts', 2], ['old', 'src/between/a.ts', 1]]) {
      await ev(`document.querySelector('[data-anchor="moved.${side}.${path}:${line}.changes"]').click(); true`)
      const row = await wait(`(() => { const x = [...document.querySelectorAll('.file[aria-label="${path}"] .shown-line')].find((x) => !x.matches('.moved-title')); if (!x) return
        const [b, e] = [x, x.closest('.editor')].map((x) => x.getBoundingClientRect()), left = Math.max(b.left, e.left), right = Math.min(b.right, e.right)
        const text = [...document.querySelectorAll('.file[aria-label="${path}"] .view-line')].find((x) => x.textContent.includes('oldWay') && x.checkVisibility()).getBoundingClientRect()
        return { width: right - left, off: Math.abs(b.top - text.top) } })()`)
      assert.ok(row.width > (wide ? 300 : 100) && row.off < 2, `${side}: the dropped line is lit: ${JSON.stringify(row)}`)
      if (!wide && side === 'new') assert.equal(await ev(`(() => {
        const text = [...document.querySelectorAll('.file[aria-label="${path}"] .view-line')].find(x => x.textContent.includes('oldWay(saved)') && x.checkVisibility())
        if (!text) return null
        const animations = text.getAnimations()
        for (const a of animations) { a.pause(); a.currentTime = 2990 }
        const opacity = getComputedStyle(text).opacity
        for (const a of animations) a.play()
        return opacity
      })()`), '1', 'the removed code stays readable when the mark ends')
      await sleep(700)
      await capture(`lit-${side}`)
      if (side === 'new') await wait(`!document.querySelector('.shown-line')`)
    }
    // Its file leaves the review with the light on: nothing breaks when that goes out (the errors of the page are read at the end).
    await put(nested('gone'))
    await sleep(3000)
    assert.deepEqual(logs.filter((x) => x.startsWith('EXC')), [], 'the light of a file that is gone')
  }

  await wait(`(() => { const tab = document.querySelector('[data-anchor="tab.files"]'); tab?.click(); return tab })()`) // every file open
  await sleep(700)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await wait(title('old', total))
  await sleep(500)
  const [wide, split] = [await ev('innerWidth > 600'), name.includes('split')]
  // What gives way in half a window is the text of the button, and in a narrow one the words, for an arrow. Never the name or the count.
  const words = (what, name, place, count, go, short = 'Unchanged', half = split) => [name, wide ? what : null, place, wide ? count : short, wide && !half ? go : null]
  const out = await ev(title('old', total))
  assert.deepEqual([out.text, out.name, out.inside, out.read], [words('Moved to another file', 'shippingCost', 'src/shipping/rates.ts:12', '1 edited', 'View new place', '~1'), 'Moved to src/shipping/rates.ts:12', true, true])
  assert.ok(await ev(`(() => { const at = document.querySelector('[data-anchor="moved.old.${total}"]'), b = at.closest('.moved-title').querySelector('b'); return b.scrollWidth <= b.clientWidth || at.offsetWidth < 66 })()`), 'the place gives way before the name')
  await capture('from')
  const lines = (kept, side, path, changedLine, color) => async () => {
    for (const text of kept) assert.deepEqual(await line(path, text, side), blue(side), `a moved line is blue from end to end: ${text}`)
    if (changedLine) assert.deepEqual(await line(path, changedLine, side), changed(color, side), 'a line changed on the way keeps its colour, beside the bar')
  }
  const body = ['What a parcel costs', 'function shippingCost', 'const weight = lines', 'const rate = REGION', 'if (weight === 0)', 'const cost = rate', 'return roundTo']
  await lines(body, 'old', 'src/checkout/total.ts', 'Math.ceil(weight / 500)', 'red')()
  assert.deepEqual(await line('src/checkout/total.ts', 'const FREE_FROM = 50', 'old'), other('red'), 'another removed line has no bar')
  // The row is as high as a line of the code and stands right above the block, so both sides stay level.
  const rowOf = (path, text, side) => ev(`(() => { const x = [...[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}').querySelectorAll('.view-line')].find((x) => x.checkVisibility() && x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}) && !!x.closest('.line-delete, .editor.original') === ${side === 'old'}); return Math.round(x?.getBoundingClientRect().top) })()`)
  assert.equal(await rowOf('src/checkout/total.ts', 'What a parcel costs', 'old') - Math.round(out.top), Math.round(out.height), 'right above its block')
  if (split) assert.equal(await rowOf('src/checkout/total.ts', 'function total', 'old'), await rowOf('src/checkout/total.ts', 'function total', 'new'), 'both sides are level below it')

  // There and back, by pointer and by key. The row itself is no button.
  const top = await ev(`document.querySelector('main.diff').scrollTop`)
  const focused = async (side, place) => {
    await wait(`${title(side, place)}?.focused`)
    await sleep(700) // the last of the way there
    return wait(title(side, place))
  }
  await click(out.x, out.y)
  const there = await focused('new', rates)
  assert.deepEqual([there.text, there.inside], [words('Moved from another file', 'shippingCost', 'src/checkout/total.ts:10', '1 edited', 'View old place', '~1'), true])
  await sleep(500)
  await capture('to')
  await lines(body, 'new', 'src/shipping/rates.ts', 'Math.ceil(weight / 1000)', 'green')()
  // A selection that takes the title in is one of the lines around it, for a comment, a question and the clipboard.
  const from = await ev(`(() => { const x = [...[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/shipping/rates.ts').querySelectorAll('.editor.modified .view-line')].find((x) => x.checkVisibility() && x.textContent.trim() === '}').getBoundingClientRect(); return { x: x.left + 40, y: x.top + 10 } })()`)
  await click(from.x, from.y)
  for (let i = 0; i < 4; i++) for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40, modifiers: 8 })
  await wait(`document.querySelector('.gh-sel')?.checkVisibility() && !document.querySelector('.gh-sel-why')`)
  await capture('selected')
  await names('selected', '.moved-title button, .gh-sel button')
  for (const [type, letter, code] of [['copy', 'c', 67], ['cut', 'x', 88]]) {
    await ev(`window.__copied = undefined; addEventListener('${type}', (e) => { window.__copied = [e.clipboardData.getData('text/plain'), e.clipboardData.getData('text/html')] }, { once: true })`)
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: letter, code: `Key${letter.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers: process.platform === 'darwin' ? 4 : 2, commands: [type] })
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: letter, code: `Key${letter.toUpperCase()}`, windowsVirtualKeyCode: code })
    await wait('window.__copied')
    assert.deepEqual(await ev('__copied'), ['\n\n/** What a parcel costs, by its weight and where it goes. */\ne', ''], `the title is no code for ${type}, in the text with colours either`)
  }
  const back = () => (process.platform === 'darwin' ? key('-', 'Minus', 2) : key('ArrowLeft', 'ArrowLeft', 1))
  await back()
  await focused('old', total)
  assert.equal(await ev(`document.querySelector('main.diff').scrollTop`), top, 'back at the same place')
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
  await focused('new', rates)
  await back()
  const again = await focused('old', total)
  await click(again.go.x, again.go.y)
  await focused('new', rates)

  // In one file, and from a deleted file into a new one, with another indentation.
  const go = async (side, place, text) => {
    await ev(`[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${place.split(':')[0]}').scrollIntoView(); true`)
    const at = await wait(title(side, place))
    assert.deepEqual([at.text, at.inside], [text, true])
    await sleep(300)
    const now = await wait(title(side, place))
    await click(now.x, now.y)
  }
  await go('old', 'src/checkout/cart.ts:4', words('Moved to another place in this file', 'mergeLines', 'L32', 'No lines changed', 'View new place'))
  assert.deepEqual((await focused('new', 'src/checkout/cart.ts:32')).text, words('Moved from another place in this file', 'mergeLines', 'L4', 'No lines changed', 'View old place'))
  await capture('one-file')
  // Read further down, the code stays where it is when code above it stops being a move and when it is one again.
  const text = await ev('window.__text')
  const other2 = JSON.parse(text)
  const hunk = other2.files.find((f) => f.path === 'src/shipping/rates.ts').hunks[1]
  hunk.lines = hunk.lines.map((l) => (l.type === 'add' ? { ...l, text: l.text && `// ${l.text}` } : l))
  // A title takes a line of its file. Far from the screen that is all there is of it.
  const height = `document.querySelector('.file[aria-label="src/checkout/total.ts"]').offsetHeight`
  const tall = await ev(height)
  await sleep(900) // the jump has come to rest
  for (const [file, code] of [['src/checkout/cart.ts', 'const byId = new Map'], ['src/checkout/total.ts', 'const goods = subtotal']]) {
    const reading = () => rowOf(file, code, 'new')
    // In the file with the title, just below its block, which is over the top of the screen.
    if (file.includes('total')) {
      await ev(`document.querySelector('.file[aria-label="${file}"]').scrollIntoView()`)
      await sleep(400)
      await ev(`(() => { const d = document.querySelector('.diff'); d.scrollTop += ${await reading()} - d.getBoundingClientRect().top - 70 })()`)
      await sleep(400)
    }
    const was = await reading()
    for (const [next, titles] of [[JSON.stringify(other2), 0], [text, 1]]) {
      await ev(`window.__replace(${JSON.stringify(next)})`)
      await wait(titles ? `${height} === ${tall}` : `${height} < ${tall}`)
      await sleep(900)
      assert.equal(await reading(), was, `the code being read in ${file} stands still, moves above: ${titles}`)
    }
  }
  await go('old', 'src/legacy/money.ts:4', words('Moved to another file', null, 'src/format/money.ts:7', 'No lines changed', 'View new place', 'Unchanged', false))
  await focused('new', 'src/format/money.ts:7')
  await sleep(500)
  await capture('new-file')
  // A finding on moved lines keeps its tint: it is painted last there.
  assert.deepEqual(await ev(`(() => {
    const file = [...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === 'src/format/money.ts')
    const row = [...file.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes('const sign = SIGNS') && !x.closest('.line-delete')).getBoundingClientRect(), y = row.top + row.height / 2
    const over = [...file.querySelectorAll('.editor.modified .view-overlays > div > div')].filter((x) => { const b = x.getBoundingClientRect(); return b.top < y && b.bottom > y && b.width && !/, 0\\)$| 0\\)$/.test(getComputedStyle(x).backgroundColor) })
    return over.map((x) => ['moved-line', 'hot-line'].find((c) => x.classList.contains(c)) ?? x.className)
  })()`), ['moved-line', 'hot-line'])
  if (wide) assert.deepEqual(await line('src/format/money.ts', 'const grouped', 'new'), blue('new'))
  if (wide) assert.deepEqual(await line('src/format/money.ts', 'class Money', 'new'), other('green'))
  assert.deepEqual(await ev(`[...document.querySelectorAll('.file-head')].map((x) => x.querySelector('.plus').textContent + x.querySelector('.minus').textContent)`),
    ['+3−12', '+13−0', '+9−9', '+0−8', '+12−0'], 'the counts stay')

  await dropped()
  await travelled()
  await inParts()

  // Two blocks between the same two files, one with a long name, at lines of four digits.
  const blocks = [['formatShippingAddressForLabel', ['const country = parts.country.toUpperCase()', "const street = [parts.street, parts.number].join(' ')", 'return [parts.name, street, country]']],
    ['splitLabelIntoLines', ['const words = label.trim().split(/ +/)', 'const middle = Math.ceil(words.length / 2)', "return [words.slice(0, middle), words.slice(middle)]"]]]
  const labels = (path, moved) => {
    let [oldNo, newNo] = [1008, 1008]
    const ctx = (text) => ({ type: 'ctx', oldNo: oldNo++, newNo: newNo++, text })
    const lines = blocks.flatMap(([name, body], i) => [ctx(`export const ${path.includes('old') ? 'WAS' : 'NOW'}_${i} = ${i + 40}`), ctx(''),
      ...[`export function ${name}(parts, label) {`, ...body.map((x) => `  ${x}`), '}'].map((text) => (moved === 'del' ? { type: 'del', oldNo: oldNo++, text } : { type: 'add', newNo: newNo++, text })), ctx('')])
    return { path, hunks: [{ header: `@@ -1008,${oldNo - 1008} +1008,${newNo - 1008} @@`, lines }] }
  }
  const [was, now] = ['src/old/labels.ts', 'src/new/shippingLabels.ts']
  await ev(`window.__handlers['history.find'] = async () => ({ rows: [{ sha: 'abcdef1234567890', subject: 'Split long labels', author: 'Ann', at: '2026-12-01T09:00:00Z', path: ${JSON.stringify(now)}, lines: [[1010, 1012]], hunks: [] }] })`)
  await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...JSON.parse(text), findings: [], files: [labels(was, 'del'), labels(now, 'add')] }))})`)
  const place = (side, path, line) => `document.querySelector('[data-anchor="moved.${side}.${path}:${line}"]')`
  await wait(`${place('old', was, 1010)} && ${place('new', now, 1018)}`)
  await sleep(700)
  /** The place says its file and its line, and lies under nothing. */
  const told = (side, path, line) => ev(`(() => {
    const b = ${place(side, path, line)}, [dir, file, no] = [...b.children].map((x) => x.getBoundingClientRect()), row = b.closest('.moved-title')
    const next = [...row.querySelectorAll('.moved-count > span')].find((x) => x.checkVisibility()).getBoundingClientRect()
    const words = row.querySelector('.moved-what > span'), at = words.getBoundingClientRect(), shows = words.checkVisibility() && at.top < row.getBoundingClientRect().bottom - 2
    return { way: row.querySelector('.moved-way').checkVisibility() || shows && words.scrollWidth <= words.clientWidth, words: !shows || at.width >= 47, file: file.width >= 28, no: no.right <= b.getBoundingClientRect().right && b.getBoundingClientRect().right <= next.left, count: next.right <= row.getBoundingClientRect().right }
  })()`)
  for (const locale of ['en', 'fr']) {
    await ev(`orca.locale = '${locale}'; dispatchEvent(new Event('focus'))`)
    await wait(`${place('new', now, 1010)}?.ariaLabel.startsWith('${locale === 'en' ? 'Moved from' : 'Déplacé'}')`)
    await sleep(300)
    await capture(`labels-${locale}`)
    for (const at of [['old', was, 1010], ['old', was, 1018], ['new', now, 1010], ['new', now, 1018]]) if (await ev(`!!${place(...at)}`)) assert.deepEqual(await told(...at), { way: true, words: true, file: true, no: true, count: true }, `${locale}: ${at}`)
  }
  await ev(`orca.locale = 'en'; dispatchEvent(new Event('focus'))`)
  await wait(`${place('new', now, 1018)}?.ariaLabel.startsWith('Moved from')`)
  // A selection that ends on the title of the second block has its buttons on the line before, and the lines' history goes back there.
  await ev(`document.querySelector('.file[aria-label="${now}"]').scrollIntoView()`)
  await sleep(500)
  const from1 = await ev(`(() => { const x = [...document.querySelectorAll('.file[aria-label="${now}"] .editor.modified .view-line')].find((x) => x.checkVisibility() && x.textContent.includes('NOW_1')).getBoundingClientRect(); return { x: x.left + 2, y: x.top + x.height / 2 } })()`)
  await click(from1.x, from1.y)
  await key('Home', 'Home')
  for (let i = 0; i < 3; i++) for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40, modifiers: 8 })
  // Monaco puts them in their place a frame later.
  await wait(`(() => { const all = [...document.querySelectorAll('.gh-sel button')].filter((x) => x.checkVisibility()); return all.length && all.every((x) => { const b = x.getBoundingClientRect(); return x.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)) && ![...document.querySelectorAll('.moved-title')].some((t) => { const r = t.getBoundingClientRect(); return t.checkVisibility({ visibilityProperty: true }) && r.top < b.top + b.height / 2 && r.bottom > b.top + b.height / 2 }) }) })()`)
  await capture('ends-on-title')
  await names('ends-on-title', '.moved-title button, .gh-sel button')
  const selected = () => ev(`[...document.querySelectorAll('.file[aria-label="${now}"] .editor.modified .selected-text')].map((x) => Math.round(x.getBoundingClientRect().top)).sort((a, b) => a - b)`)
  const before = await selected()
  await key('t', 'KeyT')
  await wait(`document.querySelector('.line-history')`)
  await sleep(700)
  await capture('history')
  await key('Escape', 'Escape')
  await wait(`!document.querySelector('.line-history')`)
  await sleep(700)
  assert.deepEqual(await selected(), before, 'the same lines are selected again')
  // Who last changed a line stands at the end of the one right above a title, and never on the title: that is no line of the file.
  if (wide) {
    await ev(`window.__lines = []; window.__handlers['history.line'] = async (input) => (__lines.push(input.line), { row: { sha: 'abcdef1234567890', subject: 'Split long labels', author: 'Ann', date: '2026-12-01T09:00:00Z', path: ${JSON.stringify(was)}, hunks: [] } })`)
    await ev(`document.querySelector('.file[aria-label="${was}"]').scrollIntoView()`)
    await sleep(500)
    const free = await ev(`(() => { const b = ${place('old', was, 1010)}.closest('.moved-title').querySelector('.moved-count').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
    await click(free.x, free.y)
    await sleep(700)
    assert.deepEqual(await ev(`[__lines, document.querySelectorAll('.line-note').length]`), [[], 0], 'a title is no line to ask about')
    await click(free.x, free.y - 20)
    const seen = await wait(`(() => { const x = document.querySelector('.line-note'); return x?.checkVisibility({ visibilityProperty: true }) && x.getBoundingClientRect().bottom })()`)
    assert.ok(seen <= await ev(`${place('old', was, 1010)}.closest('.moved-title').getBoundingClientRect().top + 1`), 'above the title')
    await capture('note')
  }
  // The menu beside the removed lines of Unified writes to the clipboard by itself.
  if (!split) {
    await ev(`document.querySelector('.file[aria-label="${was}"]').scrollIntoView(); window.__wrote = []; navigator.clipboard.writeText = async (text) => void __wrote.push(text)`)
    await sleep(500)
    const zone = await ev(`(() => { const x = [...document.querySelectorAll('.file[aria-label="${was}"] .line-delete .view-line')].find((x) => x.textContent.includes('formatShipping')).getBoundingClientRect(); return { x: x.left, y: x.top + x.height / 2 } })()`)
    for (const x of [zone.x + 40, zone.x - 30]) await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: zone.y })
    const bulb = await wait(`(() => { const x = [...document.querySelectorAll('.lightbulb-glyph')].find((x) => x.checkVisibility({ visibilityProperty: true })); const b = x?.getBoundingClientRect(); return b && { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
    await click(bulb.x, bulb.y)
    const item = await wait(`(() => { const all = (root) => [...root.querySelectorAll('*')].flatMap((x) => [x, ...(x.shadowRoot ? all(x.shadowRoot) : [])]); const x = all(document).find((x) => x.matches('.action-label') && x.textContent === 'Copy deleted lines'); const b = x?.getBoundingClientRect(); return b?.width && { x: b.left + 20, y: b.top + b.height / 2 } })()`)
    await sleep(300)
    await click(item.x, item.y)
    await wait('__wrote.length')
    assert.deepEqual(await ev('__wrote'), [labels(was, 'del').hunks[0].lines.filter((l) => l.type === 'del').slice(0, 5).map((l) => l.text).join('\n') + '\n'], 'nor in what the menu copies')
    // Those lines are text of the page, which can be dragged out.
    const dragged = await ev(`(() => { const s = getSelection(); s.selectAllChildren(document.querySelector('.file[aria-label="${was}"] .view-zones > .line-delete')); const text = s.toString(); s.removeAllRanges(); return text })()`)
    assert.deepEqual([dragged.includes('toUpperCase'), dragged.includes('⇄')], [true, false])
  }
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC')), [])
  if (!process.env.TRACE) {
    const firstTitle = place('new', now, 1010), secondTitle = place('new', now, 1018)
    await ev(`(() => {
      window.__oldMoved = ${firstTitle}.closest('.moved-layer')
      const set = Element.prototype.setAttribute
      Element.prototype.setAttribute = function (key, value) {
        if (key === 'data-anchor' && value === 'moved.new.${now}:1010') throw new Error('seeded title failure')
        return set.call(this, key, value)
      }
      window.__restoreTitle = () => { Element.prototype.setAttribute = set }
      orca.locale = 'fr'
      dispatchEvent(new Event('focus'))
    })()`)
    await wait(`${secondTitle}?.ariaLabel.startsWith('Déplacé')`)
    assert.equal(await ev(`!${firstTitle} && !window.__oldMoved.isConnected && !window.__oldMoved.firstChild`), true, 'only the failed title is empty, and the old layer is released')
    await ev(`window.__restoreTitle(); window.__on.theme.forEach(fn => fn())`)
    await wait(`${firstTitle}?.ariaLabel.startsWith('Déplacé')`)
    await ev(`(() => {
      window.__lastMoved = ${secondTitle}.closest('.moved-layer')
      const review = JSON.parse(window.__text)
      review.files = review.files.filter((f) => f.path !== '${now}')
      window.__replace(JSON.stringify(review))
    })()`)
    await wait(`!document.querySelector('.file[aria-label="${now}"]')`)
    assert.equal(await ev('!window.__lastMoved.firstChild'), true, 'the layer of a removed file is released')
  }
  console.log(`PASS moved ${name}`)
  process.exit(0)
}
