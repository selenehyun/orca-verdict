import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function scene({ ev, cdp, key, sleep, OUT }) {
  const baseline = process.env.FAR_BASELINE
  const row = (n) => `[data-anchor="row.move-${n}"]`
  const diff = "document.querySelector('.diff')"
  const wait = async (condition) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(condition)) return
      await sleep(40)
    }
    assert.fail(condition)
  }
  const press = (where) => ev(`document.querySelector(${JSON.stringify(where)}).click(); true`)
  /** `first`: pressed just before, in the same moment. */
  const pressGlide = async (where, first) => {
    const landed = await ev(`new Promise(done => {
      const pane = ${diff};
      ${first ? `document.querySelector(${JSON.stringify(first)}).click();` : ''}
      document.querySelector(${JSON.stringify(where)}).click();
      let began = false;
      const until = performance.now() + 5000;
      const observe = () => {
        if (pane.style.overflowAnchor === 'none') began = true;
        else if (began) return done(true);
        if (performance.now() >= until) return done(false);
        requestAnimationFrame(observe);
      };
      observe();
    })`)
    assert.ok(landed, where)
  }
  const top = () => ev(`${diff}.scrollTop`)
  const start = async (y) => {
    const actual = await ev(`(() => { const pane = ${diff}; pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); return pane.scrollTop = ${y} })()`)
    await sleep(220)
    assert.equal(await top(), actual)
  }
  const shot = async (stage) => {
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, `far-${process.env.THEME ?? 'dark'}-${process.env.LOC ?? 'ko'}-${stage}.png`), Buffer.from(data, 'base64'))
  }
  await wait(`document.querySelector('${row(0)}')?.ariaCurrent === 'true' && !!document.querySelector('#card-move-0')`)
  await sleep(1700)
  if (!baseline) {
    const first = '[data-anchor="row.first-far"]'
    await start(0)
    await shot('first-start')
    const trace = await ev(`(async () => {
      const pane = ${diff};
      const scroll = pane.scrollTo;
      const corrections = [];
      pane.scrollTo = function(options) {
        if (options.behavior === 'auto') corrections.push(new Error().stack);
        return scroll.call(this, options);
      };
      try {
        document.querySelector('${first}').click();
        const began = pane.style.overflowAnchor === 'none';
        while (pane.style.overflowAnchor === 'none') await new Promise(requestAnimationFrame);
        return { began, corrections, top: pane.scrollTop, marked: !!document.querySelector('.file[aria-label="src/widget-12.tsx"] .shown-line') };
      } finally {
        delete pane.scrollTo;
      }
    })()`)
    assert.ok(trace.began && trace.marked && !trace.corrections.length && trace.top > 1200, JSON.stringify(trace))
    await shot('first-landed')
    await press(row(0))
    await wait(`document.querySelector('${row(0)}')?.ariaCurrent === 'true' && ${diff}.style.overflowAnchor === ''`)
    await wait(`!document.querySelector('.shown-line')`)
  }
  await press(row(0))
  await sleep(650)
  const end = await top()
  assert.ok(end > 1200, end)
  const travel = async (kind, from) => {
    await start(from)
    await shot(kind + '-start')
    await ev(`(() => {
      const pane = ${diff};
      const row = document.querySelector('${row(0)}');
      window.__far = [];
      row.addEventListener('click', () => {
        const since = performance.now();
        const capture = () => {
          const time = performance.now() - since;
          window.__far.push([time, pane.scrollTop, !!pane.querySelector('.shown-line')]);
          if (time < 1550) requestAnimationFrame(capture);
        };
        requestAnimationFrame(capture);
      }, { capture:true, once:true });
      return true;
    })()`)
    if (!baseline && kind === 'far') await pressGlide(row(0))
    else await press(row(0))
    await sleep(1600)
    const frames = await ev('window.__far')
    const landing = frames.find(([, y]) => Math.abs(y - end) <= 2)
    assert.ok(landing, JSON.stringify(frames.slice(-6)))
    assert.equal(frames.some(([, , marked]) => marked), !baseline && kind === 'far')
    if (!baseline && kind === 'far') {
      const moved = frames.find(([, y]) => Math.abs(y - from) > 2)
      assert.ok(Math.abs(moved[1] - end) < await ev(`${diff}.clientHeight`), JSON.stringify(moved))
    }
    console.log(kind, JSON.stringify({ from, end, ms: Math.round(landing[0]) }))
    await shot(kind + '-landed')
  }
  await travel('near', end - 160)
  await travel('far', 0)
  if (baseline) return

  await sleep(1700)
  await start(0)
  await ev(`new Promise((done) => {
    const pane = ${diff};
    document.querySelector('${row(0)}').click();
    const observe = () => {
      if (pane.style.overflowAnchor !== 'none') return done(false);
      if (!pane.scrollTop) return requestAnimationFrame(observe);
      pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -160 }));
      done(true);
    };
    requestAnimationFrame(observe);
  })`).then(hit => assert.ok(hit, 'the wheel reaches an active glide'))
  await wait(`${diff}.style.overflowAnchor === ''`)
  await sleep(500)
  assert.ok(await top() < end - 80, 'the wheel ends the glide before it lands')

  await start(0)
  assert.ok(await ev(`(() => {
    const pane = ${diff};
    document.querySelector('${row(0)}').click();
    if (pane.style.overflowAnchor !== 'none' || pane.scrollTop !== 0) return false;
    pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -160 }));
    return pane.style.overflowAnchor === 'none';
  })()`), 'the first wheel reaches a glide that has not begun and leaves it running')
  await wait(`${diff}.style.overflowAnchor === '' && Math.abs(${diff}.scrollTop - ${end}) <= 2`)

  await start(0)
  assert.ok(await ev(`(() => {
    document.querySelector('${row(0)}').click();
    if (${diff}.style.overflowAnchor !== 'none') return false;
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', bubbles: true }));
    return true;
  })()`), 'B reaches an active glide')
  await wait(`document.body.classList.contains('list-collapsed') && ${diff}.style.overflowAnchor === ''`)
  await wait(`document.querySelector('#card-move-0')?.getBoundingClientRect().top < ${diff}.getBoundingClientRect().bottom`)
  await key('b', 'KeyB')
  await wait(`!document.body.classList.contains('list-collapsed')`)

  await start(0)
  await ev(`document.querySelector('${row(0)}').click(); document.documentElement.style.display = 'none'; true`)
  await ev(`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`)
  assert.equal(await ev(`${diff}.style.overflowAnchor`), 'none')
  await ev(`document.documentElement.style.display = ''; true`)
  await wait(`${diff}.style.overflowAnchor === '' && Math.abs(${diff}.scrollTop - ${end}) <= 2`)

  await start(0)
  assert.ok(await ev(`(() => {
    document.querySelector('${row(0)}').click();
    if (${diff}.style.overflowAnchor !== 'none') return false;
    for (let i = 0; i < 3; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', bubbles: true }));
    return true;
  })()`), 'J reaches an active glide')
  await wait(`document.querySelector('${row(3)}')?.ariaCurrent === 'true'`)
  assert.equal(await ev(`${diff}.style.overflowAnchor`), '')
  await sleep(600)

  // Reduced motion uses the same direct scroll branch as before.
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await start(0)
  await press(row(0))
  await wait(`${diff}.scrollTop > 1200`)
  assert.equal(await ev(`${diff}.style.overflowAnchor`), '')
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await sleep(500)

  const linkedLine = '#list-panel a[href$="#L175"]'
  await press('#tab-conversation')
  await wait(`!!document.querySelector('${linkedLine}')`)
  await start(0)
  await pressGlide(linkedLine)
  await wait(`!!document.querySelector('.file[aria-label="src/widget-24.tsx"] .shown-line')`)
  await shot('line-landed')

  await wait(`!document.querySelector('.shown-line')`)
  await start(0)
  await pressGlide('#list-panel a[href$="L157"]')
  assert.ok(await top() > 1200, 'the removed line still has a destination')
  assert.equal(await ev("!!document.querySelector('.shown-line')"), false, 'a removed row in Unified must not mark its anchor')
  await shot('deleted-landed')

  const otherLine = '#list-panel a[href$="#L120"]'
  const thread = '[data-anchor="ghrow.seed-thread"]'
  await start(0)
  assert.ok(await ev(`new Promise(done => {
    const pane = ${diff};
    document.querySelector('${otherLine}').click();
    const until = performance.now() + 5000;
    const observe = () => {
      if (pane.style.overflowAnchor === 'none') {
        document.querySelector('${thread}').click();
        return done(true);
      }
      if (performance.now() >= until) return done(false);
      requestAnimationFrame(observe);
    };
    observe();
  })`), 'the thread is chosen as soon as the cited line starts to glide')
  const withinDiff = (where) => `(() => {
    const el = document.querySelector(${JSON.stringify(where)});
    if (!el) return false;
    const box = el.getBoundingClientRect(), pane = ${diff}.getBoundingClientRect();
    return box.height > 0 && box.top >= pane.top - 1 && box.bottom <= pane.bottom + 1;
  })()`
  await wait(`${diff}.style.overflowAnchor === ''`)
  assert.ok(await ev(withinDiff('#ght-seed-thread .gh-th-head')), 'the thread wins over the earlier jump to a different file')

  await press('#tab-files')
  const fileRow = '[data-anchor="file.src/widget-01.tsx"] .fname'
  for (let i = 0; i < 10 && !await ev(`!!document.querySelector('${fileRow}')`); i++) {
    await press('.review-order-disclosure[aria-expanded="false"]')
  }
  await wait(`!!document.querySelector('${fileRow}')`)
  await pressGlide(fileRow)
  assert.ok(await ev(`document.querySelector('.file[aria-label="src/widget-01.tsx"] .file-head').getAnimations().length > 0`))
  await shot('file-landed')

  const fileHead = '.file[aria-label="src/widget-01.tsx"] .file-head'
  const farFile = '[data-anchor="file.src/widget-24.tsx"] .fname'
  const fileTop = await top()
  await start(fileTop + 160)
  assert.deepEqual(await ev(`(() => {
    const pane = ${diff};
    document.querySelector('${farFile}').click();
    const began = pane.style.overflowAnchor === 'none';
    document.querySelector('${fileRow}').click();
    return [began, pane.style.overflowAnchor];
  })()`), [true, ''], 'the nearby file cancels the preceding far file before taking over')
  await wait(`Math.abs(${diff}.scrollTop - ${fileTop}) <= 2 && ${withinDiff(fileHead)}`)

  // A box shows itself a moment after it opens: it must not end the move to a far file that began since.
  await pressGlide(farFile, '[data-anchor="ask-file:src/widget-01.tsx"]')
  await sleep(300)
  assert.ok(await ev(`!!document.querySelector('.file[aria-label="src/widget-01.tsx"] .gh-compose')`), 'the box is open')
  assert.ok(await ev(withinDiff('.file[aria-label="src/widget-24.tsx"] .file-head')), 'the file chosen after the box wins')
  await shot('file-after-box')

  // Nor may it take back a scroll of the person's own.
  const own = await ev(`(() => {
    const pane = ${diff};
    document.querySelector('[data-anchor="ask-file:src/widget-24.tsx"]').click();
    pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -160 }));
    return pane.scrollTop = 0;
  })()`)
  await sleep(400)
  assert.ok(await ev(`!!document.querySelector('.file[aria-label="src/widget-24.tsx"] .gh-compose')`), 'the second box is open')
  assert.equal(await top(), own, 'the place the person scrolled to stays')

  // What moves nothing leaves the box to come: a caret key and a space in it, and Focus view with no finding to go to.
  assert.ok(await ev(`(() => {
    document.querySelector('[data-anchor="ask-file:src/widget-01.tsx"]').click();
    const box = document.querySelector('.file[aria-label="src/widget-01.tsx"] .gh-compose textarea');
    for (const key of ['ArrowUp', ' ']) box?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    return !!box;
  })()`), 'the box takes the keys')
  await sleep(400)
  assert.ok(await ev(withinDiff('.gh-compose')), 'the box is shown after keys in it')

  // Nor does input that is no new scroll of the diff: a tap, the press that opened the box (it takes up room above the screen), and the rest of a wheel.
  const tap = `head.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }))`
  for (const [n, what, input] of [
    ['24', 'a tap', `ask.click(); ${tap}`],
    ['01', 'the Space that opened it', `ask.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); ask.click()`],
    ['24', 'the rest of a wheel', `ask.click(); pane.dispatchEvent(rest); pane.scrollTop += 10`],
    ['01', 'the tap that opened it', `${tap}; ask.click()`]
  ]) {
    await ev(`(() => {
      const pane = ${diff}, ask = document.querySelector('[data-anchor="ask-file:src/widget-${n}.tsx"]'), head = ask.closest('.file-head');
      const [wheel, rest] = [120, 60].map((deltaY) => new WheelEvent('wheel', { bubbles: true, deltaY }));
      pane.dispatchEvent(wheel);
      ask.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      ${input};
      return true;
    })()`)
    await sleep(400)
    assert.ok(await ev(withinDiff('.gh-compose')), 'the box is shown after ' + what)
  }
  await start(0)
  for (const n of ['24', '01']) {
    const focused = await ev(`${diff}.classList.contains('focus')`)
    await ev(`(() => {
      document.querySelector('[data-anchor="ask-file:src/widget-${n}.tsx"]').click();
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); // leaves the box, so F is no text
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true }));
      return true;
    })()`)
    await wait(`${diff}.classList.contains('focus') !== ${focused}`)
    await sleep(400)
    assert.ok(await ev(withinDiff('.gh-compose')), 'the box is shown after Focus view with nowhere to go')
  }

  const failures = []
  const openLast = `document.querySelector('[data-anchor="ask-file:src/widget-24.tsx"]').click()`
  for (const [name, input] of [
    ['a press released in place', `for (const type of ['pointerdown', 'pointerup']) pane.dispatchEvent(new PointerEvent(type, { bubbles: true }))`],
    ['a touch which did not scroll the diff', `for (const type of ['touchmove', 'touchend']) pane.dispatchEvent(new TouchEvent(type, { bubbles: true }))`],
    ['a wheel in an inner box', `
      const inner = document.createElement('div');
      inner.style.cssText = 'height: 24px; overflow: auto';
      const content = document.createElement('div');
      content.style.height = '120px';
      inner.append(content);
      spacer.append(inner);
      inner.scrollTop = 60;
      inner.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -120 }));
      inner.scrollTop = 20;
    `]
  ]) {
    await start(1200)
    const clamped = await ev(`(async () => {
      const pane = ${diff}, spacer = document.createElement('div');
      spacer.style.height = '2000px';
      pane.append(spacer);
      pane.scrollTop = pane.scrollHeight;
      await new Promise(requestAnimationFrame);
      ${input};
      await new Promise(done => setTimeout(done, 600));
      document.querySelector('[data-anchor="ask-file:src/widget-01.tsx"]').click();
      const before = pane.scrollTop;
      spacer.remove();
      return before - pane.scrollTop;
    })()`)
    assert.ok(clamped > 500, 'removing only layout clamps the diff scroll')
    await sleep(400)
    if (!await ev(withinDiff('.gh-compose'))) failures.push(name)
  }

  for (const [name, input] of [
    ['a separate wheel after a wheel outside the diff', `wheel(document.querySelector('#list-panel'), 120)`],
    ['equal wheel notches', `for (let i = 0; i < 3; i++) { wheel(pane, 100); pane.scrollTop += 100 }`]
  ]) {
    await start(1200)
    const own = await ev(`(() => {
      const pane = ${diff};
      const wheel = (target, deltaY) => target.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY }));
      ${input};
      ${openLast};
      wheel(pane, 100);
      return pane.scrollTop += 100;
    })()`)
    await sleep(400)
    if (await top() !== own) failures.push(name)
  }
  await start(1200)
  const released = await ev(`(() => {
    const pane = ${diff};
    ${openLast};
    pane.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    pane.scrollTop += 100;
    pane.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    return pane.scrollTop;
  })()`)
  await sleep(400)
  if (await top() !== released) failures.push('a scroll whose event arrives after release')
  assert.deepEqual(failures, [], 'only a new scroll of the diff interrupts a waiting box')
  console.log('PASS far-targets')
}
