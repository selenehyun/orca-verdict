// A file folds under its title and comes out again, and the files below slide along (GH=remote LOCAL=fold-slide, thread-scroll).
// The motions stand still and are put at a time by hand, so no machine is too slow to see the frame in between.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, click, key, sleep, OUT }) {
  const wait = async (expr) => {
    for (let i = 0; i < 200; i++) { const got = await ev(expr); if (got) return got; await sleep(50) }
    assert.fail(`Timed out: ${expr}`)
  }
  const file = (n) => `document.querySelector('.file[aria-label="src/widget-0${n}.tsx"]')`
  const title = (n) => `${file(n)}.querySelector('.file-head .name')`
  const box = (n) => `${file(n)}.querySelector('.gh-viewed input')`
  const frame = () => ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
  const press = async (el) => { await click(...await ev(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(${el}.getBoundingClientRect())`)); await frame() }
  const top = (n) => ev(`${file(n)}.getBoundingClientRect().top`)
  const tops = () => ev(`[...document.querySelectorAll('.diff > .file')].map((x) => Math.round(x.getBoundingClientRect().top))`)
  const open = (n) => ev(`${title(n)}.ariaExpanded === 'true'`)
  const moving = () => ev('__slides.filter((x) => x.playState === "paused").length')
  /** Where the rolled part ends now, on screen. */
  const cut = (n) => ev(`(() => { const el = ${file(n)}.querySelector('.fold-picture') ?? ${file(n)}; return el.getBoundingClientRect().bottom - parseFloat(getComputedStyle(el).clipPath.split(' ')[2]) - 2 })()`)
  const at = (ms) => ev(`__slides.filter((x) => x.playState === 'paused').forEach((x) => { x.currentTime = ${ms} }); true`)
  const finish = async () => { await ev(`__slides.filter((x) => x.playState === 'paused').forEach((x) => x.finish()); true`); await frame() }
  const shot = async (name) => writeFileSync(join(OUT, `fold-slide-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const clean = async (why) => assert.deepEqual(await ev(`[document.querySelectorAll('.fold-picture').length, document.querySelectorAll('.file[style*="position"]').length, document.getAnimations().filter((x) => __slides.includes(x)).length]`), [0, 0, 0], `${why}: nothing of the motion is left`)
  const between = (now, a, b, why) => assert.ok(now > Math.min(a, b) + 2 && now < Math.max(a, b) - 2, `${why}: ${now} is not between ${a} and ${b}`)
  const near = (a, b, why, by = 1) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a}, not ${b}`)

  const pane = `document.querySelector('.diff')`
  const range = () => ev(`[${pane}.scrollHeight, ${pane}.scrollTop]`)
  /** Every case starts from a fresh page, so that one that fails does not hide the next. */
  const load = async (sizes) => {
    await ev(`sessionStorage.setItem('seed', JSON.stringify(${JSON.stringify({ sizes })})); window.__old = true`)
    await cdp('Page.reload')
    // Picked by hand, so that a late finding does not turn to its own tab, which folds the other files.
    await wait(`!window.__old && document.querySelector('[data-anchor="tab.files"]')`)
    await press(`document.querySelector('[data-anchor="tab.files"]')`)
    await wait(`${box(0)} && !${box(0)}.disabled && ${file(0)}.querySelector('.view-line') && ${file(1)}.querySelector('.view-line')`)
    await sleep(500)
    await ev(`(() => {
      window.__slides = []
      const animate = Element.prototype.animate
      Element.prototype.animate = function (frames, options) {
        const run = animate.call(this, frames, options)
        if (this.matches('.file, .fold-picture')) { run.pause(); run.currentTime = 0; __slides.push(run) }
        return run
      }
      return true
    })()`)
    // Whether a file is folded at first depends on the size of the page and of the code.
    for (let n = await ev(`document.querySelectorAll('.diff > .file').length`) - 1; n >= 0; n--) if (!await open(n)) { await ev(`${title(n)}.click(); true`); await frame(); await finish() }
    await ev(`${pane}.scrollTop = 0; true`)
    await sleep(300)
    assert.equal(await ev(`[...document.querySelectorAll('.diff > .file .name')].every((x) => x.ariaExpanded === 'true') && !!${file(0)}.querySelector('.view-line')`), true, 'all files are open')
    await ev('__slides.length = 0; true')
  }
  const failed = []
  const test = async (title, run, sizes) => {
    if (process.env.CASE && !title.includes(process.env.CASE)) return
    try { await load(sizes); await run(); console.log('PASS', title) } catch (e) { failed.push(title); console.log('FAIL', title + ':', e.message.split('\n').slice(0, 9).join(' ')) }
  }
  /** What someone else writes into the review: a finding on a file. */
  const agentWrites = () => ev(`(() => { const r = JSON.parse(window.__text); r.findings.push({ id: 'late', file: 'src/widget-00.tsx', line: 3, severity: 'minor', title: 'A late finding', message: 'Seeded.', thread: [] }); window.__replace(JSON.stringify(r)); return true })()`)
  const [here, next, after, long] = [0, 1, 2, 3]

  await test('the title folds and opens the file, also on the way', async () => {
    const start = await tops()
    await press(title(here))
    assert.equal(await open(here), false)
    assert.equal(await ev(`document.activeElement === ${title(here)}`), true)
    near(await top(next), start[1], 'the file below starts where it was')
    await at(60)
    const half = await top(next)
    near((await top(after)) - half, start[2] - start[1], 'all below go together')
    near(half - await cut(here), 24, 'the code is cut where the next file comes')
    await shot('fold')
    await finish()
    await clean('folded')
    const folded = await tops()
    assert.equal(folded[0], start[0], 'the title stays')
    between(half, start[1], folded[1], 'a frame in between')

    await press(title(here))
    near(await top(next), folded[1], 'opening starts from the folded place')
    await at(60)
    await shot('open')
    const way = await top(next)
    between(way, start[1], folded[1], 'on its way')
    near(way - await cut(here), 24, 'the code is cut where the next file is')
    await press(title(here))
    assert.equal(await open(here), false, 'the second press counts at once')
    near(await top(next), start[1], 'and slides from the open place')
    await at(60)
    await press(title(here))
    await finish()
    assert.deepEqual(await tops(), start, 'open again, everything is where it was')
    await clean('opened')
  })

  /** Whatever ended it: nothing moves, nothing is left, and all is where it stays. */
  const ended = async (why) => {
    const was = [await tops(), await range()]
    assert.equal(await moving(), 0, `${why}: nothing slides`)
    await clean(why)
    await sleep(300)
    assert.deepEqual([await tops(), await range()], was, `${why}: all is at its place`)
  }
  await test('a redraw on the way ends it, before anything is measured', async () => {
    const place = async () => [(await range())[1], await top(here)]
    const was = await place()
    await press(title(here))
    await finish()
    await press(title(here))
    await at(60)
    assert.ok(await moving(), 'it slides first')
    await agentWrites()
    await wait(`${file(here)}.querySelector('.card')`)
    await ended('a finding in it')
    assert.deepEqual(await place(), was, 'the title stays')
    // The files below it go: a picture left in the folded one would make the diff longer.
    await press(title(here))
    await at(60)
    assert.ok(await moving(), 'it slides again')
    await ev(`(() => { const r = JSON.parse(window.__text); r.files.splice(1); r.findings = []; window.__replace(JSON.stringify(r)); return true })()`)
    await wait(`document.querySelectorAll('.diff > .file').length === 1`)
    await ended('files gone')
  })

  await test('a press whose redraw waits slides nothing later', async () => {
    await ev(`document.querySelector('[data-anchor="comment-file:src/widget-01.tsx"]').click(); true`)
    await wait(`${file(1)}.querySelector('.gh-compose textarea')`)
    // The press takes the focus, which ends the composition, and only then the page is drawn.
    assert.equal(await ev(`(() => { const box = ${file(1)}.querySelector('.gh-compose textarea'); box.focus(); box.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); ${title(here)}.click(); return ${title(here)}.ariaExpanded })()`), 'true', 'it waits for the composed text')
    await wait(`${title(here)}.ariaExpanded === 'false'`)
    await frame()
    assert.equal(await ev('__slides.length'), 0)
  })

  await test('in a small change files slide within the diff, unless hardly any of the way is left', async () => {
    for (const n of [0, 1, 2]) for (const way of ['folds', 'opens']) {
      await ev(`${title(n)}.scrollIntoView({ block: 'nearest', behavior: 'instant' }); true`)
      await sleep(200)
      await press(title(n))
      assert.equal(await open(n), way === 'opens', `file ${n} ${way}`)
      // The first one could fold only the last 17% of its way.
      const slides = n > 0 || way === 'opens'
      assert.equal(!!await moving(), slides, `file ${n} ${way}`)
      const seen = await range()
      if (n < 2 && slides) near((await top(n + 1)) - await cut(n), 24, `file ${n} ${way}: the code is cut where the next file is`)
      await finish()
      assert.deepEqual(seen, await range(), `file ${n} ${way}: the diff is as long as it ends up`)
      await clean(`file ${n} ${way}`)
    }
  }, [20, 20, 20])

  await test('nothing that stands out of a file below makes the diff longer', async () => {
    // A pane of 240px, 90px of code, and below it a file with 6px more in it than its box is high.
    await ev(`(() => { ${pane}.style.height = '240px'; ${file(1)}.insertAdjacentHTML('beforeend', '<div style="height: 0"><div style="height: 6px"></div></div>'); return true })()`)
    await sleep(300)
    await press(title(here))
    assert.equal(await open(here), false, 'it folds')
    assert.ok(await moving(), 'it slides')
    const seen = await range()
    await finish()
    assert.deepEqual(seen, await range())
  }, [5, 2])

  await test('Viewed slides, by the box in the head, the one in the list and V', async () => {
    const start = await tops()
    for (const [how, go] of [['head', () => press(box(here))], ['list', () => press(`document.querySelector('[data-anchor="file.viewed.src/widget-00.tsx"]')`)], ['V', async () => { await ev('document.activeElement.blur()'); await key('v', 'KeyV') }]]) {
      const was = await open(here)
      await go()
      await frame()
      assert.equal(await open(here), !was, how)
      await at(60)
      assert.ok(await moving(), 'it slides')
      assert.ok(await top(next) < start[1])
      await finish()
      await clean('Viewed')
    }
  })

  await test('only what was pressed slides', async () => {
    const still = async (why) => { await frame(); assert.equal(await ev('__slides.length'), 0, why) }
    await ev(`(() => { const send = window.__handlers['gh.mutate']; window.__handlers['gh.mutate'] = async (input) => { await new Promise((done) => { window.__refuse = done }); window.__handlers['gh.mutate'] = send; throw new Error('\u2063i18n:gh.err.graphql{"detail":"Seeded refusal"}') } })()`.replace('\u2063', '\\u2063'))
    await press(box(here))
    await finish()
    await wait('!!window.__refuse')
    await ev('__slides.length = 0; __refuse(); true')
    await wait(`${title(here)}.ariaExpanded === 'true'`)
    await still('a refused Viewed is back at once')
    // All files, with one of them left to turn.
    await press(title(here))
    await finish()
    await ev(`__slides.length = 0; document.querySelector('[data-anchor="file-fold-all"]').click(); true`)
    assert.equal(await open(here), true)
    await still('all files, though one turns')
    await ev(`document.querySelector('[data-anchor="file-fold-all"]').click(); true`)
    assert.deepEqual(await ev(`[...document.querySelectorAll('.diff > .file .name')].map((x) => x.ariaExpanded)`), Array(7).fill('false'))
    await still('all files')
    // Marked as viewed on another page, and read with the next answer.
    await ev(`document.querySelector('[data-anchor="file-fold-all"]').click(); window.__gh.viewed['src/widget-00.tsx'] = 'VIEWED'; document.querySelector('[data-anchor="btn.ghRefresh"]').click(); true`)
    await wait(`${title(here)}.ariaExpanded === 'false'`)
    await still('what GitHub says later')
  })

  await test('a draft in the folded file is known to be off the screen', async () => {
    await ev(`document.querySelector('[data-anchor="comment-file:src/widget-00.tsx"]').click(); true`)
    await wait(`${file(here)}.querySelector('.gh-compose textarea')`)
    await ev(`${file(here)}.querySelector('.gh-compose textarea').focus()`)
    await cdp('Input.insertText', { text: 'Half a thought' })
    await sleep(300)
    await press(title(here))
    assert.equal(await ev(`${file(here)}.querySelector('.fold-picture textarea').value`), 'Half a thought', 'its picture shows it')
    assert.deepEqual(await ev(`[...new Set([...${file(here)}.querySelectorAll('.fold-picture, .fold-picture *')].flatMap((x) => x.getAttributeNames()).filter((x) => /^(id|name|data-(?!md-|slot|suggestion|side|align))/.test(x)))]`), [], 'the picture is not found as the box')
    assert.equal(await ev(`[...${file(here)}.querySelector('.fold-picture').children].every((x) => x.inert && x.ariaHidden === 'true')`), true)
    assert.match(await ev(`document.querySelector('#gh-away')?.textContent ?? ''`), /보내지 않은 글 1개/, 'the line of unsent texts names it')
  })

  await test('the diff is never longer than it ends up, also at its end', async () => {
    // The last one with less than a screen below it, so that the files that come from under the screen would reach past the end.
    for (const [n, where, folds = []] of [[here, 0], [5, 1e6], [6, 1e6], [long, 40000, [4, 5, 6]]]) {
      for (const x of folds) if (await open(x)) { await ev(`${title(x)}.click(); true`); await frame(); await finish() }
      await ev(`${pane}.scrollTop = ${where}; true`)
      await sleep(400)
      for (const way of ['folds', 'opens']) {
        await press(title(n))
        const seen = [await range()]
        await at(60)
        seen.push(await range())
        await finish()
        const last = await range()
        assert.deepEqual(seen, [last, last], `file ${n} ${way}`)
        await clean(`file ${n} ${way}`)
      }
    }
  })

  await test('a scroll, another size or a hidden page ends it', async () => {
    const wheel = async () => {
      const [x, y] = await ev(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(${pane}.getBoundingClientRect())`)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 40 })
    }
    await ev(`${file(6)}.style.width = '3000px'; true`) // room to scroll to the side
    for (const [why, act] of [
      ['a wheel', wheel],
      ['a scroll by code', () => ev(`${pane}.scrollTop += 30; true`)],
      ['a scroll to the side', () => ev(`${pane}.scrollLeft = 40; true`)],
      ['a lower pane', () => ev(`${pane}.style.marginBottom = '100px'; true`)],
      ['another size', () => cdp('Emulation.setDeviceMetricsOverride', { width: 1300, height: 860, deviceScaleFactor: 1, mobile: false })],
      ['a hidden page', () => ev(`document.body.style.display = 'none'; true`)],
      ['a key', () => key('Shift', 'ShiftLeft')]
    ]) {
      await press(title(here))
      await at(60)
      assert.ok(await moving(), `${why}: it slides first`)
      await act()
      await sleep(200)
      await clean(why)
      await ev(`document.body.style.display = ${pane}.style.marginBottom = ''; ${pane}.scrollTo(0, 0); true`)
      await sleep(200)
    }
  })

  await test('a press reaches the title that slides under it', async () => {
    const mouse = (type, [x, y]) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
    const middle = () => ev(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(${title(next)}.getBoundingClientRect())`)
    await press(title(here))
    await at(36)
    const on = await middle()
    await mouse('mousePressed', on)
    const held = await middle()
    await mouse('mouseReleased', on)
    assert.equal(await open(next), false, 'the click folds it')
    held.forEach((x, i) => near(x, on[i], 'it is held under the pointer', 0.01))
    await finish()
    await clean('pressed')
    // Whatever another pointer does meanwhile, it is not the one that pressed. Once a pen has clicked, Chrome itself sends no click of the mouse.
    const pen = (type, [x, y], buttons) => cdp('Input.dispatchMouseEvent', { type, x, y, button: buttons || type === 'mouseReleased' ? 'left' : 'none', buttons, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'pen' })
    const finger = (type, on) => cdp('Input.dispatchTouchEvent', { type: type === 'mousePressed' ? 'touchStart' : 'touchEnd', touchPoints: type === 'mousePressed' ? [{ x: on[0], y: on[1] }] : [] })
    const code = () => ev(`(({ x, y, height }) => [x + 40, y + height / 2])(${file(after)}.querySelector('.modified .view-line').getBoundingClientRect())`)
    for (const [what, holds, clicks, ...acts] of [
      ['a pen above the title', mouse, true, (on) => pen('mouseMoved', on, 0)],
      ['a pen dragged off the title', mouse, false, (on) => pen('mousePressed', on, 1), () => pen('mouseMoved', [5, 5], 1), () => pen('mouseReleased', [5, 5], 0)],
      ['a pen pressed in the code', mouse, false, async () => pen('mousePressed', await code(), 1), async () => pen('mouseReleased', await code(), 0)],
      ['the mouse pressed in the code, under a finger', finger, true, async () => mouse('mousePressed', await code()), async () => mouse('mouseReleased', await code())]
    ]) {
      const was = await open(next)
      await press(title(here))
      await at(36)
      const under = await middle()
      await holds('mousePressed', under)
      for (const act of acts) {
        await act(under)
        await frame()
        for (const [i, x] of (await middle()).entries()) near(x, under[i], `${what} lets nothing go`, 0.01)
      }
      await holds('mouseReleased', under)
      if (clicks) await wait(`${title(next)}.ariaExpanded === '${!was}'`)
      else { await frame(); assert.equal(await open(next), was, `${what}: no click`) }
      await finish()
      await clean(what)
    }
    // Let go somewhere else: no click, and nothing stays on its way.
    await press(title(here))
    await at(36)
    await mouse('mousePressed', await middle())
    await mouse('mouseMoved', [5, 5])
    await mouse('mouseReleased', [5, 5])
    await frame()
    await clean('let go elsewhere')
    assert.equal(await open(next), false)
    // Another window takes the release: the page only sees the pointer come back, or that it is left.
    for (const [what, act] of [
      ['a pointer that comes back', () => cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'none', buttons: 0 })],
      ['another window', () => ev("dispatchEvent(new Event('blur')); true")]
    ]) {
      await press(title(here))
      await at(36)
      await mouse('mousePressed', await middle())
      await act()
      await frame()
      await clean(what)
      await mouse('mouseReleased', [5, 5])
    }
    // In code all is in its place at once, for a selection or a drag.
    await press(title(here))
    await at(36)
    await mouse('mousePressed', await code())
    await clean('pressed in code')
    await mouse('mouseReleased', [5, 5])
  })

  /** The motion goes on, but so slowly that it is not over before the press comes, however late that is. */
  const running = `(async () => {
    for (const x of __slides) { x.currentTime = 40; x.playbackRate = 0.001; x.play() }
    await Promise.all(__slides.map((x) => x.ready))
    await new Promise((done) => setTimeout(done)) // between two frames, as a real press comes
  })()`

  await test('a press holds what was painted last', async () => {
    await press(title(here))
    const [painted, held, touched, released] = await ev(`(async () => {
      const place = () => ${title(next)}.getBoundingClientRect().top, frame = () => new Promise(requestAnimationFrame)
      const send = async (type, buttons) => {
        ${title(next)}.dispatchEvent(new PointerEvent(type, { bubbles: true, button: type === 'pointermove' ? -1 : 0, buttons, pointerId: 7, pointerType: 'touch' }))
        await frame()
        await frame()
        return place()
      }
      await ${running}
      const painted = place() // in the task of the press: no frame comes between them
      const held = await send('pointerdown', 1), touched = await send('pointermove', 0) // a finger has no hover
      send('pointerup', 0)
      await new Promise((done) => setTimeout(done, 10)) // the click of a finger comes this much later, on its own
      return [painted, held, touched, place()]
    })()`)
    assert.deepEqual([held, touched, released], [painted, painted, painted])
    await wait('!document.querySelector(".fold-picture")') // no click comes
    await clean('let go')
  })

  /** A finger on a title that slides: each step is an event, its `pointerId` and how long to wait after it. Is the title where it was painted last? */
  const touches = async (...steps) => {
    await press(title(here))
    return ev(`(async () => {
      const el = ${title(next)}, place = () => el.getBoundingClientRect().top, wait = (ms) => new Promise((done) => setTimeout(done, ms))
      await ${running}
      const painted = place() // in the task of the first step: no frame comes between them
      for (const [type, pointerId, ms] of ${JSON.stringify(steps)}) {
        el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, buttons: type === 'pointerdown' ? 1 : 0, pointerId, pointerType: 'touch' }))
        await wait(ms)
      }
      return place() === painted
    })()`)
  }
  for (const type of ['pointercancel', 'contextmenu']) await test(`no click comes after ${type}: it lets go at once`, async () => {
    assert.equal(await touches(['pointerdown', 7, 0], [type, 7, 10]), false)
    await clean(type)
  })
  for (const [what, id] of [['the same', 7], ['another', 8]]) await test(`a second press with ${what} pointerId is held past the first release`, async () => {
    assert.equal(await touches(['pointerdown', 7, 0], ['pointerup', 7, 10], ['pointerdown', id, 320]), true)
    await ev(`${title(next)}.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: ${id}, pointerType: 'touch' })); true`)
    await wait('!document.querySelector(".fold-picture")')
    await clean('let go again')
  })

  await test('5,000 lines with the title stuck at the top', async () => {
    await ev(`${pane}.scrollTop += ${file(long)}.getBoundingClientRect().top + 20000; true`)
    await sleep(500)
    const stuck = await ev(`${title(long)}.getBoundingClientRect().top`)
    const view = await ev(`${pane}.getBoundingClientRect().bottom`)
    await press(title(long))
    near(await ev(`${title(long)}.getBoundingClientRect().top`), stuck, 'the title stays')
    near(await top(long + 1), view + 24, 'the next file comes from the end of the screen')
    assert.match(await ev(`${file(long)}.querySelector('.fold-picture').textContent`), /const.widget1\d\d\d\b/, 'the lines that were read roll up')
    await at(60)
    await shot('long')
    await finish()
    await clean('a long file')
    near(await ev(`${title(long)}.getBoundingClientRect().top`), stuck, 'and after it')
    await press(title(long))
    await at(60)
    assert.ok(await cut(long) < view, 'it rolls out')
    await finish()
    await clean('a long file opened')
  })

  await test('with reduced motion it is there at once', async () => {
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await press(title(here))
    assert.equal(await open(here), false)
    assert.equal(await ev('__slides.length'), 0)
  })
  assert.deepEqual(failed, [])
  console.log('PASS fold-slide')
}
