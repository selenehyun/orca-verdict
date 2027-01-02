import assert from 'node:assert/strict'

// The list is opened and closed with a slow press of its button or B: what is read stays where it is on screen, both times, and no empty room is
// left below the files. A row pressed in the list is where the page stays once the list is closed.
export async function scene({ ev, cdp, sleep, key, click, logs, mode }) {
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`Timed out: ${expr}\n${logs.join('\n')}`)
  }
  const width = await ev('innerWidth')
  const pane = `document.querySelector('main.diff')`
  const open = `!document.body.classList.contains('list-collapsed')`
  /** The page stood still for 30 frames: longer than the product holds a line after the last change. */
  const settled = () => ev(`(async () => {
    const d = ${pane}
    for (let same = 0, was = ''; same < 30;) {
      await new Promise(requestAnimationFrame)
      const now = [d.scrollTop, d.scrollHeight, d.clientWidth].join()
      same = now === was ? same + 1 : 0
      was = now
    }
    return true
  })()`)
  await until(`!!document.querySelector('.view-line') && !!document.querySelector('.panel .row')`)
  // Lines of several lengths, so each width wraps them in another way, and a card with much to read.
  await ev(`(() => {
    const r = JSON.parse(window.__text), [file] = r.files, f = r.findings.find((x) => x.id === 'post-not-idempotent')
    const lines = Array.from({ length: 70 }, (_, i) => ({ type: 'add', newNo: i + 1, text: 'const value' + i + " = '" + 'some words that wrap '.repeat(12).slice(0, 30 + i * 37 % 150) + "'" }))
    const files = [1, 2, 3].map((n) => ({ ...file, path: 'src/place' + n + '.ts', status: 'added', hunks: [{ header: '@@ -0,0 +1,70 @@', lines }] }))
    const at = (id, path, line) => ({ ...f, id, title: 'The ' + id + ' finding', file: path, line, endLine: undefined, message: 'A sentence that wraps in a narrow card. '.repeat(6) })
    window.__replace(JSON.stringify({ ...r, files, findings: [at('first', files[1].path, 30), at('second', files[2].path, 50)], notes: [] }))
  })()`)
  await until(`document.querySelectorAll('.file').length === 3 && !!document.getElementById('card-first')`)
  await settled()
  /** Each line number and card that is drawn, and each file, by where it is on screen; and what is read: the first of them that is whole. */
  const look = () => ev(`(() => {
    const d = ${pane}, box = d.getBoundingClientRect(), all = {}, edges = {}, whole = []
    const add = (id, el, edge) => {
      const { top, height } = el.getBoundingClientRect()
      if (!height) return
      all[id] = top
      edges[id] = edge
      if (top >= edge - 1 && top < box.bottom - 20) whole.push([top, id])
    }
    for (const file of d.querySelectorAll('.file')) {
      const edge = Math.max(box.top, file.querySelector('.file-head').getBoundingClientRect().bottom)
      if (file.getBoundingClientRect().bottom < box.top) continue
      add(file.ariaLabel, file, box.top)
      for (const n of file.querySelectorAll('.editor.modified .line-numbers')) if (n.textContent.trim()) add(file.ariaLabel + ':' + n.textContent.trim(), n, edge)
      for (const card of file.querySelectorAll('.card')) add(card.id, card, edge)
    }
    return { all, edges, read: whole.sort((a, b) => a[0] - b[0])[0]?.[1], below: d.scrollHeight - d.scrollTop - ([...d.querySelectorAll('.file')].at(-1).getBoundingClientRect().bottom - box.top) }
  })()`)
  const toggle = async (byKey) => {
    const was = await ev(open)
    if (byKey) await key('b', 'KeyB')
    else await click(...await ev(`(() => { const r = document.querySelector('[data-anchor="header.list"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`))
    await until(`${open} === ${!was}`)
    await settled()
  }
  const same = (now, before, what, read = before.read) => {
    // The head of its file can wrap in the narrower diff: then it goes down by what that would cover. A card has 8 px of room above.
    const room = read.startsWith('card-') ? 8 : 0
    const place = before.all[read] + Math.max(0, now.edges[read] - Math.max(before.all[read] - room, before.edges[read]))
    assert.ok(Math.abs(now.all[read] - place) <= 1, `${what}: ${read} was at ${before.all[read]}, belongs at ${place}, now ${now.all[read]}`)
  }
  if (width > 520) {
    /** The card's top goes `by` pixels behind the head of its file. */
    const behind = async (by) => {
      await ev(`document.getElementById('card-first').scrollIntoView(); true`)
      await settled()
      await ev(`{ const d = ${pane}, card = document.getElementById('card-first'); d.scrollTop += card.getBoundingClientRect().top - card.closest('.file').querySelector('.file-head').getBoundingClientRect().bottom + ${by} }; true`)
      await settled()
      return look()
    }
    const card = (at) => at.all['card-first']
    let before, after
    // A small scroll between the presses is kept, by a script or the wheel. From 66 px the card's own line gets whole above it in the other width.
    for (const [listOpen, gap, by, wheel] of [[false, 12, 1, false], [false, 12, 1, true], [true, 66, 1, false], [true, 66, 10, true]]) {
      if (await ev(open) !== listOpen) await toggle(false)
      before = await behind(-gap)
      await toggle(false)
      const top = await ev(`${pane}.scrollTop`)
      if (wheel) {
        const [x, y] = await ev(`(() => { const r = ${pane}.getBoundingClientRect(); return [r.right - 30, r.top + r.height / 2] })()`)
        await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: by })
      } else await ev(`${pane}.scrollTop += ${by}; true`)
      await until(`${pane}.scrollTop === ${top + by}`)
      await settled()
      const { edges } = await look()
      await toggle(false)
      after = await look()
      // Less of it is kept only where the head of the file wraps again and would cover the line above.
      const off = card(after) - card(before) + by
      assert.ok(Math.abs(off) <= 0.5 || (off > 0 && off <= by && before.edges['card-first'] > edges['card-first']), `a ${wheel ? 'wheel' : 'scroll by a script'} of ${by} px is kept, the list ${listOpen ? 'open' : 'closed'} at first: the card was at ${card(before)}, now ${card(after)}`)
    }
    // A small scroll in either width, where the head of the file wraps in one of them: the card does not go behind it, and two more presses bring it back.
    for (const [listOpen, by] of [[true, 15], [false, -6]]) {
      if (await ev(open) !== listOpen) await toggle(false)
      await behind(-12)
      await toggle(false)
      await ev(`${pane}.scrollTop += ${by}; true`)
      await settled()
      before = await look()
      await toggle(false)
      after = await look()
      assert.ok(card(before) < before.edges['card-first'] || card(after) >= after.edges['card-first'] - 1, `after a scroll of ${by} px the card was whole at ${card(before)}, now at ${card(after)} behind the head that ends at ${after.edges['card-first']}`)
      await toggle(false)
      after = await look()
      assert.ok(Math.abs(card(after) - card(before)) <= 1, `after a scroll of ${by} px and two presses the card was at ${card(before)}, now ${card(after)}`)
    }
    // Once the reading place was left by a row, scrolling partway back must not revive the list's old anchor.
    if (!await ev(open)) await toggle(false)
    await behind(-66)
    await toggle(false)
    for (const by of [8, 8, 8, -22]) {
      await ev(`${pane}.scrollTop += ${by}; true`)
      await settled()
    }
    before = await look()
    assert.notEqual(before.read, 'card-first', 'a line above the card is what is read before reopening')
    await toggle(false)
    same(await look(), before, 'after scrolling a row away and partway back')
    if (await ev(open)) await toggle(false)
    // A card that mostly shows stays, and with only its end on screen the code after it does, also right after a card was held.
    for (const most of [true, false]) {
      before = await behind(most ? 12 : await ev(`document.getElementById('card-first').offsetHeight - 24`))
      assert.ok(most || before.read !== 'card-first')
      for (const turn of ['other', 'first']) {
        await toggle(false)
        after = await look()
        same(after, before, `the card ${most ? 'mostly' : 'hardly'} on screen, in the ${turn} width`, most ? 'card-first' : before.read)
      }
    }
  }
  // At the card, then along the page to its end.
  const places = [`d.scrollTop += document.getElementById('card-first').getBoundingClientRect().top - document.querySelectorAll('.file-head')[1].getBoundingClientRect().bottom - 12`,
    ...[0.15, 0.4, 0.75, 1].map((part) => `d.scrollTop = (d.scrollHeight - d.clientHeight) * ${part}`)]
  for (const [i, place] of places.entries()) {
    if (!i) {
      await ev(`document.getElementById('card-first').scrollIntoView(); true`)
      await settled()
    }
    await ev(`{ const d = ${pane}; ${place} }; true`)
    await settled()
    const before = await look()
    assert.ok(before.read, `place ${i} has something to read`)
    if (!i) assert.equal(before.read, 'card-first')
    for (const turn of ['first', 'second']) {
      await toggle(i % 2)
      const there = await look()
      // The open list leaves no code to read in the narrowest window.
      if (width > 520) same(there, before, `place ${i}, ${turn} time, in the other width`)
      await toggle(i % 2)
      const after = await look()
      same(after, before, `place ${i}, ${turn} time, and back`)
      assert.ok(Math.abs(after.below - before.below) <= 1, `place ${i}: no empty room below the files: ${before.below}, now ${after.below}`)
    }
  }
  // To the top, the list open, a row pressed: the page goes there, and stays there when the list closes.
  await ev(`${pane}.scrollTop = 0; true`)
  await settled()
  if (!await ev(open)) await toggle(false)
  await ev(`document.querySelector('[data-anchor="tab.findings"]').click(); true`)
  await until(`!!document.querySelector('[data-anchor="row.second"]')`)
  await click(...await ev(`(() => { const r = document.querySelector('[data-anchor="row.second"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`))
  const shown = `(() => { const d = ${pane}.getBoundingClientRect(), y = document.getElementById('card-second')?.getBoundingClientRect().top; return y >= d.top && y < d.bottom - 60 })()`
  await until(`!!document.getElementById('card-second')`)
  await settled()
  if (width <= 520) {
    assert.ok(!await ev(open), 'activating a finding closes the list in a tiny window')
    assert.equal(await ev("document.activeElement.ariaLabel"), 'src/place3.ts', 'focus follows the finding')
  }
  else await toggle(false)
  assert.ok(await ev(shown), 'the finding pressed in the list is on screen once the list is closed')
  if (width > 520) {
    // A small scroll while the list is closed can make the taller header cover the line on reopening.
    if (!await ev(open)) await toggle(false)
    await ev(`${pane}.scrollTop = 450; true`)
    await settled()
    const initial = await look()
    const id = initial.read
    await ev(`${pane}.scrollTop += ${initial.all[id] - initial.edges[id] - 3}; true`)
    await settled()
    const start = await look()
    await toggle(false)
    await ev(`${pane}.scrollTop += 8; true`)
    await settled()
    const closed = await look()
    await toggle(false)
    const reopened = await look()
    // The same width may wrap on Linux and fit on a Mac.
    if (start.edges[id] > closed.edges[id]) {
      assert.equal(closed.read, id, 'the same line is still read after a small scroll')
      assert.equal(reopened.read, id, 'the taller header must leave the held code line visible')
    }
    await toggle(false)
    // Changed lines: the deleted ones, or the room beside them, wrap in another way than the line after them, which is what is read.
    await ev(`(() => {
      const r = JSON.parse(window.__text), [file] = r.files, [f] = r.findings
      const text = (length) => "const v = '" + 'some words that wrap '.repeat(14).slice(0, length) + "'"
      const lines = Array.from({ length: 40 }, (_, i) => [
        { type: 'del', oldNo: i * 2 + 1, text: text(60 + i * 37 % 200) },
        { type: 'add', newNo: i * 2 + 1, text: text(5 + i * 23 % 60) },
        { type: 'ctx', oldNo: i * 2 + 2, newNo: i * 2 + 2, text: 'const c = ' + i }]).flat()
      const path = 'src/changed.ts'
      window.__replace(JSON.stringify({ ...r, files: [{ ...file, path, status: 'modified', hunks: [{ header: '@@ -1,80 +1,80 @@', lines }] }], findings: [{ ...f, id: 'changed', file: path, line: 78, endLine: undefined }], notes: [] }))
    })()`)
    await until(`document.querySelector('.file')?.ariaLabel === 'src/changed.ts' && !!document.querySelector('.view-line')`)
    await settled()
    for (const gap of [24, 44, 64]) {
      await ev(`${pane}.scrollTop = 450; true`)
      await settled()
      const { all, read } = await look()
      await ev(`{ const d = ${pane}; d.scrollTop += ${all[read]} - d.querySelector('.file-head').getBoundingClientRect().bottom - ${gap} }; true`)
      await settled()
      const before = await look()
      for (const turn of ['other', 'first']) {
        await toggle(false)
        same(await look(), before, `changed lines, ${gap} px below the head, in the ${turn} width`)
      }
    }
  }
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log(`PASS list-place ${mode} ${width}`)
}
